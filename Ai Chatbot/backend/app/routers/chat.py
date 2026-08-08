"""Chat endpoints: the TF-IDF → cosine similarity → threshold → Gemini pipeline."""

import json
import logging
import re
from typing import Generator

from fastapi import APIRouter, Depends, HTTPException
from fastapi.responses import StreamingResponse
from sqlalchemy.orm import Session

from ..config import get_settings
from ..database import get_db
from ..models import Conversation, Message, UnansweredQuestion, User
from ..schemas import ChatRequest, ChatResponse
from ..services.gemini_service import GeminiError, answer_question
from ..services.retriever import retriever
from ..utils.dependencies import get_current_user

logger = logging.getLogger(__name__)
settings = get_settings()

router = APIRouter(prefix="/api", tags=["chat"])

FALLBACK_ANSWER = (
    "I couldn't find a reliable answer to that question in my knowledge base. "
    "You can try rephrasing your question, browsing the Knowledge Base, or "
    "contacting support for further assistance."
)


def _get_or_create_conversation(db: Session, user: User, conversation_id: int | None) -> Conversation:
    if conversation_id is not None:
        conv = (
            db.query(Conversation)
            .filter(Conversation.id == conversation_id, Conversation.user_id == user.id)
            .first()
        )
        if conv is None:
            raise HTTPException(status_code=404, detail="Conversation not found")
        return conv
    conv = Conversation(user_id=user.id, title="New chat")
    db.add(conv)
    db.commit()
    db.refresh(conv)
    return conv


def _auto_title(db: Session, conv: Conversation, question: str) -> None:
    """Set the conversation title from the first user message."""
    count = db.query(Message).filter(Message.conversation_id == conv.id).count()
    if count <= 1:
        title = re.sub(r"\s+", " ", question).strip()[:60]
        conv.title = title or "New chat"
        db.commit()


def _store_unanswered(db: Session, question: str, similarity: float | None) -> None:
    """Record a low-confidence question for the admin feedback loop."""
    exists = (
        db.query(UnansweredQuestion)
        .filter(UnansweredQuestion.question == question, UnansweredQuestion.status == "open")
        .first()
    )
    if not exists:
        db.add(UnansweredQuestion(question=question, best_similarity=similarity, status="open"))
        db.commit()


def _process_message(db: Session, user: User, request: ChatRequest) -> dict:
    """Run the full pipeline and persist messages. Returns response data."""
    conv = _get_or_create_conversation(db, user, request.conversation_id)

    user_msg = Message(conversation_id=conv.id, role="user", content=request.message)
    db.add(user_msg)
    db.commit()
    db.refresh(user_msg)

    # --- Retrieval: TF-IDF + cosine similarity + threshold ---
    best, candidates = retriever.decide(request.message)
    context = [(c.question, c.answer) for c in candidates[: settings.TOP_K]]
    best_score = best.score if best else (candidates[0].score if candidates else None)

    # --- Answer generation ------------------------------------------------
    content: str | None = None
    used_gemini = False
    if settings.is_gemini_enabled:
        # Real-AI chatbot mode: Gemini answers EVERY question. The closest KB
        # FAQs are passed as grounding context that Gemini uses only if it
        # actually answers the question — otherwise it answers from knowledge.
        try:
            content = answer_question(request.message, context)
            used_gemini = True
        except GeminiError as exc:
            logger.warning("Gemini skipped for question %r: %s", request.message, exc)

    if content is None:
        # Gemini disabled or failed → retrieval-only (safe) behavior.
        if best is not None:
            content = best.answer
        else:
            content = FALLBACK_ANSWER
            _store_unanswered(db, request.message, best_score)

    # --- Persist ----------------------------------------------------------
    grounded = best is not None and best.score >= settings.SIMILARITY_THRESHOLD
    bot_msg = Message(
        conversation_id=conv.id,
        role="bot",
        content=content,
        matched_faq_id=best.faq_id if grounded else None,
        matched_faq_question=best.question if grounded else None,
        similarity=best_score,
        used_gemini=used_gemini,
        is_fallback=not used_gemini and best is None,
    )
    db.add(bot_msg)
    _auto_title(db, conv, request.message)
    db.commit()
    db.refresh(bot_msg)

    return {
        "answer": content,
        "conversation_id": conv.id,
        "message_id": bot_msg.id,
        "matched_faq_id": bot_msg.matched_faq_id,
        "matched_faq_question": bot_msg.matched_faq_question,
        "similarity": best_score,
        "used_gemini": used_gemini,
        "is_fallback": bot_msg.is_fallback,
        "_candidates": candidates,
    }


@router.post("/chat", response_model=ChatResponse)
def chat(request: ChatRequest, user: User = Depends(get_current_user), db: Session = Depends(get_db)):
    if not retriever.status()["fitted"]:
        from ..models import FAQ

        retriever.rebuild(db.query(FAQ).all())
    result = _process_message(db, user, request)
    result.pop("_candidates", None)
    return ChatResponse(**result)


def _stream_result(result: dict) -> Generator[str, None, None]:
    """Yield SSE events for a processed message."""
    meta = {
        "conversation_id": result["conversation_id"],
        "message_id": result["message_id"],
        "matched_faq_id": result["matched_faq_id"],
        "matched_faq_question": result["matched_faq_question"],
        "similarity": result["similarity"],
        "used_gemini": result["used_gemini"],
        "is_fallback": result["is_fallback"],
    }
    yield f"data: {json.dumps({'type': 'meta', **meta})}\n\n"

    text = result["answer"]
    # Stream in word chunks for a natural typing effect.
    chunks = text.split(" ")
    buffer = ""
    for word in chunks:
        buffer += word + " "
        if len(buffer) >= 24 or word.endswith("."):
            yield f"data: {json.dumps({'type': 'chunk', 'text': buffer})}\n\n"
            buffer = ""
    if buffer.strip():
        yield f"data: {json.dumps({'type': 'chunk', 'text': buffer})}\n\n"
    yield "data: {\"type\": \"done\"}\n\n"


@router.post("/chat/stream")
def chat_stream(
    request: ChatRequest,
    user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    if not retriever.status()["fitted"]:
        from ..models import FAQ

        retriever.rebuild(db.query(FAQ).all())
    result = _process_message(db, user, request)
    return StreamingResponse(
        _stream_result(result),
        media_type="text/event-stream",
        headers={"Cache-Control": "no-cache", "X-Accel-Buffering": "no"},
    )
