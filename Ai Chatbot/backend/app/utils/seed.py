"""Seed the knowledge base from data/faqs.csv and create the index.

Run:  python -m app.utils.seed
"""

import csv
import logging
import sys
from pathlib import Path

from ..database import Base, SessionLocal, engine
from ..models import FAQ

logger = logging.getLogger(__name__)

DATA_FILE = Path(__file__).resolve().parents[3] / "data" / "faqs.csv"


def load_faqs_from_csv(path: Path) -> list[dict]:
    if not path.exists():
        raise FileNotFoundError(f"FAQ data file not found: {path}")
    faqs = []
    with open(path, "r", encoding="utf-8-sig", newline="") as f:
        reader = csv.DictReader(f)
        for row in reader:
            question = (row.get("question") or "").strip()
            answer = (row.get("answer") or "").strip()
            if not question or not answer:
                continue
            faqs.append(
                {
                    "question": question,
                    "answer": answer,
                    "category": (row.get("category") or "General").strip(),
                    "tags": (row.get("tags") or "").strip(),
                }
            )
    return faqs


def seed(path: Path = DATA_FILE, reset: bool = False) -> int:
    Base.metadata.create_all(bind=engine)
    db = SessionLocal()
    try:
        if reset:
            db.query(FAQ).delete()
            db.commit()

        faqs = load_faqs_from_csv(path)
        existing = {f.question for f in db.query(FAQ).all()}
        added = 0
        for item in faqs:
            if item["question"] in existing:
                continue
            db.add(FAQ(**item))
            existing.add(item["question"])
            added += 1
        db.commit()

        from ..services.retriever import retriever

        retriever.rebuild(db.query(FAQ).all())
        logger.info("Seeded %d new FAQs (total %d). Index rebuilt.", added, len(existing))
        return added
    finally:
        db.close()


if __name__ == "__main__":
    logging.basicConfig(level=logging.INFO)
    reset_arg = "--reset" in sys.argv
    count = seed(reset=reset_arg)
    print(f"Seed complete. Added {count} FAQs.")
