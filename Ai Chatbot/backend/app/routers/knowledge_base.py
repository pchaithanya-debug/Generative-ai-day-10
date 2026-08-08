"""Knowledge base management: FAQ CRUD, import/export, index rebuild,
and the unanswered-questions feedback loop."""

import csv
import io
import json
import logging

from fastapi import APIRouter, Depends, File, HTTPException, UploadFile
from fastapi.responses import StreamingResponse
from sqlalchemy.orm import Session

from ..database import get_db
from ..models import FAQ, UnansweredQuestion, User
from ..schemas import (
    FAQCreate,
    FAQOut,
    FAQUpdate,
    ImportResult,
    IndexStatus,
    UnansweredOut,
    UnansweredUpdate,
)
from ..services.retriever import retriever
from ..utils.dependencies import get_current_user, require_admin

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/api", tags=["knowledge-base"])

REQUIRED_COLUMNS = ["question", "answer"]


def _rebuild_from_db(db: Session) -> IndexStatus:
    faqs = db.query(FAQ).all()
    meta = retriever.rebuild(faqs)
    return IndexStatus(
        documents_indexed=meta.documents,
        vocabulary_size=meta.vocabulary,
        last_indexed_at=meta.last_indexed,
        duration_ms=meta.duration_ms,
    )


# ----------------------------------------------------------------------
# FAQ CRUD
# ----------------------------------------------------------------------
@router.get("/faqs", response_model=list[FAQOut])
def list_faqs(
    q: str | None = None,
    category: str | None = None,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    query = db.query(FAQ)
    if category:
        query = query.filter(FAQ.category == category)
    if q:
        like = f"%{q.strip()}%"
        query = query.filter(FAQ.question.ilike(like) | FAQ.answer.ilike(like))
    return query.order_by(FAQ.category.asc(), FAQ.question.asc()).all()


@router.get("/faqs/categories", response_model=list[str])
def list_categories(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    cats = {f.category for f in db.query(FAQ).all()}
    return sorted(cats)


@router.post("/faqs", response_model=FAQOut, status_code=201)
def create_faq(
    payload: FAQCreate,
    _: User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    question = payload.question.strip()
    dup = db.query(FAQ).filter(FAQ.question == question).first()
    if dup:
        raise HTTPException(status_code=409, detail="A FAQ with this question already exists")
    faq = FAQ(
        question=question,
        answer=payload.answer.strip(),
        category=payload.category.strip() or "General",
        tags=payload.tags.strip(),
    )
    db.add(faq)
    db.commit()
    db.refresh(faq)
    _rebuild_from_db(db)
    return faq


@router.patch("/faqs/{faq_id}", response_model=FAQOut)
def update_faq(
    faq_id: int,
    payload: FAQUpdate,
    _: User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    faq = db.get(FAQ, faq_id)
    if faq is None:
        raise HTTPException(status_code=404, detail="FAQ not found")
    data = payload.model_dump(exclude_unset=True)
    for field, value in data.items():
        if value is not None:
            setattr(faq, field, value.strip() if isinstance(value, str) else value)
    db.commit()
    db.refresh(faq)
    _rebuild_from_db(db)
    return faq


@router.delete("/faqs/{faq_id}", status_code=204)
def delete_faq(
    faq_id: int,
    _: User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    faq = db.get(FAQ, faq_id)
    if faq is None:
        raise HTTPException(status_code=404, detail="FAQ not found")
    db.delete(faq)
    db.commit()
    _rebuild_from_db(db)
    return None


# ----------------------------------------------------------------------
# Import / Export
# ----------------------------------------------------------------------
@router.post("/faqs/import", response_model=ImportResult)
async def import_faqs(
    file: UploadFile = File(...),
    _: User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    filename = (file.filename or "").lower()
    raw = await file.read()

    if filename.endswith(".csv"):
        try:
            decoded = raw.decode("utf-8-sig")
        except UnicodeDecodeError:
            try:
                decoded = raw.decode("latin-1")
            except Exception as exc:
                raise HTTPException(status_code=400, detail="Invalid file encoding") from exc
        try:
            reader = csv.DictReader(io.StringIO(decoded))
            rows = list(reader)
        except Exception as exc:
            raise HTTPException(status_code=400, detail="Invalid CSV file") from exc
    elif filename.endswith(".json"):
        try:
            data = json.loads(raw.decode("utf-8-sig"))
        except (UnicodeDecodeError, json.JSONDecodeError) as exc:
            raise HTTPException(status_code=400, detail="Invalid JSON file") from exc
        rows = data if isinstance(data, list) else data.get("faqs", [])
    else:
        raise HTTPException(
            status_code=400, detail="Unsupported file type. Please upload a .csv or .json file."
        )

    existing = {f.question for f in db.query(FAQ).all()}
    imported = skipped = duplicates = invalid = 0
    errors: list[str] = []

    for i, row in enumerate(rows):
        if not isinstance(row, dict):
            invalid += 1
            errors.append(f"Row {i + 1}: not a valid object")
            continue
        question = (row.get("question") or "").strip()
        answer = (row.get("answer") or "").strip()
        if not question or not answer:
            invalid += 1
            errors.append(f"Row {i + 1}: missing required field 'question' or 'answer'")
            continue
        if question in existing:
            duplicates += 1
            continue
        db.add(
            FAQ(
                question=question,
                answer=answer,
                category=(row.get("category") or "General").strip(),
                tags=(row.get("tags") or "").strip(),
            )
        )
        existing.add(question)
        imported += 1

    skipped = len(rows) - imported - duplicates - invalid
    db.commit()
    _rebuild_from_db(db)

    return ImportResult(
        total=len(rows),
        imported=imported,
        skipped=skipped,
        duplicates=duplicates,
        invalid=invalid,
        errors=errors[:20],
    )


@router.get("/faqs/export")
def export_faqs(user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    faqs = db.query(FAQ).order_by(FAQ.category.asc()).all()
    buf = io.StringIO()
    writer = csv.writer(buf)
    writer.writerow(["question", "answer", "category", "tags"])
    for f in faqs:
        writer.writerow([f.question, f.answer, f.category, f.tags])
    buf.seek(0)
    return StreamingResponse(
        iter([buf.getvalue()]),
        media_type="text/csv",
        headers={"Content-Disposition": "attachment; filename=answeriq_faqs.csv"},
    )


# ----------------------------------------------------------------------
# Index management
# ----------------------------------------------------------------------
@router.get("/index/status", response_model=IndexStatus)
def index_status(user: User = Depends(get_current_user)):
    status = retriever.status()
    return IndexStatus(
        documents_indexed=status["documents_indexed"],
        vocabulary_size=status["vocabulary_size"],
        last_indexed_at=status["last_indexed_at"],
        duration_ms=status["duration_ms"],
    )


@router.post("/faqs/rebuild-index", response_model=IndexStatus)
def rebuild_index(
    _: User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    return _rebuild_from_db(db)


# ----------------------------------------------------------------------
# Unanswered questions (feedback loop)
# ----------------------------------------------------------------------
@router.get("/unanswered", response_model=list[UnansweredOut])
def list_unanswered(
    status: str | None = None,
    _: User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    query = db.query(UnansweredQuestion)
    if status:
        query = query.filter(UnansweredQuestion.status == status)
    return query.order_by(UnansweredQuestion.created_at.desc()).all()


@router.patch("/unanswered/{unanswered_id}", response_model=UnansweredOut)
def update_unanswered(
    unanswered_id: int,
    payload: UnansweredUpdate,
    _: User = Depends(require_admin),
    db: Session = Depends(get_db),
):
    item = db.get(UnansweredQuestion, unanswered_id)
    if item is None:
        raise HTTPException(status_code=404, detail="Unanswered question not found")

    if payload.status:
        item.status = payload.status

    # Convert to FAQ: create a new FAQ entry and link it.
    if payload.answer:
        faq = FAQ(
            question=item.question,
            answer=payload.answer.strip(),
            category=(payload.category or "General").strip(),
            tags=(payload.tags or "").strip(),
        )
        db.add(faq)
        db.flush()
        item.status = "answered"
        item.resolved_faq_id = faq.id
        _rebuild_from_db(db)

    db.commit()
    db.refresh(item)
    return item
