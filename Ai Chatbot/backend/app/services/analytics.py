"""Analytics service — aggregates chat/retrieval statistics from the database."""

from datetime import datetime, timedelta

from sqlalchemy import func
from sqlalchemy.orm import Session

from ..models import Conversation, FAQ, Message, UnansweredQuestion, User


def _user_messages(db: Session) -> list[Message]:
    return db.query(Message).filter(Message.role == "user").all()


def overview(db: Session) -> dict:
    total_questions = db.query(Message).filter(Message.role == "user").count()
    answered = (
        db.query(Message)
        .filter(Message.role == "bot", Message.is_fallback == False)  # noqa: E712
        .count()
    )
    unanswered_fallback = (
        db.query(Message).filter(Message.role == "bot", Message.is_fallback == True).count()  # noqa: E712
    )

    sim_values = [
        row[0]
        for row in db.query(Message.similarity)
        .filter(Message.role == "bot", Message.similarity.isnot(None))
        .all()
    ]
    avg_similarity = round(sum(sim_values) / len(sim_values), 4) if sim_values else None

    faq_count = db.query(FAQ).count()
    conversation_count = db.query(Conversation).count()
    user_count = db.query(User).count()

    answer_rate = round(answered / total_questions, 4) if total_questions else 0.0

    return {
        "total_questions": total_questions,
        "answered_questions": answered,
        "unanswered_questions": unanswered_fallback,
        "answer_rate": answer_rate,
        "avg_similarity": avg_similarity,
        "faq_count": faq_count,
        "conversation_count": conversation_count,
        "user_count": user_count,
    }


def questions_over_time(db: Session, days: int = 14) -> list[dict]:
    """Count of user questions per day for the last `days` days."""
    since = datetime.utcnow() - timedelta(days=days)
    rows = (
        db.query(func.date(Message.created_at).label("day"), func.count(Message.id))
        .filter(Message.role == "user", Message.created_at >= since)
        .group_by(func.date(Message.created_at))
        .all()
    )
    counts = {str(day): cnt for day, cnt in rows}
    out = []
    for i in range(days - 1, -1, -1):
        day = (datetime.utcnow() - timedelta(days=i)).strftime("%Y-%m-%d")
        out.append({"label": day, "value": counts.get(day, 0)})
    return out


def answered_vs_unanswered(db: Session) -> list[dict]:
    answered = db.query(Message).filter(Message.role == "bot", Message.is_fallback == False).count()  # noqa: E712
    unanswered = db.query(Message).filter(Message.role == "bot", Message.is_fallback == True).count()  # noqa: E712
    return [
        {"label": "Answered", "value": answered},
        {"label": "Unanswered", "value": unanswered},
    ]


def similarity_distribution(db: Session, buckets: list[tuple[str, float, float]] | None = None) -> list[dict]:
    buckets = buckets or [
        ("0.0 - 0.2", 0.0, 0.2),
        ("0.2 - 0.4", 0.2, 0.4),
        ("0.4 - 0.6", 0.4, 0.6),
        ("0.6 - 0.8", 0.6, 0.8),
        ("0.8 - 1.0", 0.8, 1.0),
    ]
    rows = (
        db.query(Message.similarity)
        .filter(Message.role == "bot", Message.similarity.isnot(None))
        .all()
    )
    values = [r[0] for r in rows]
    out = []
    for label, lo, hi in buckets:
        count = sum(1 for v in values if lo <= v < hi)
        out.append({"label": label, "value": count})
    return out


def top_categories(db: Session, limit: int = 8) -> list[dict]:
    rows = (
        db.query(FAQ.category, func.count(FAQ.id))
        .group_by(FAQ.category)
        .order_by(func.count(FAQ.id).desc())
        .limit(limit)
        .all()
    )
    return [{"label": cat or "General", "value": cnt} for cat, cnt in rows]


def top_asked_faqs(db: Session, limit: int = 10) -> list[dict]:
    rows = (
        db.query(Message.matched_faq_id, func.count(Message.id))
        .filter(Message.matched_faq_id.isnot(None))
        .group_by(Message.matched_faq_id)
        .order_by(func.count(Message.id).desc())
        .limit(limit)
        .all()
    )
    out = []
    for faq_id, count in rows:
        faq = db.get(FAQ, faq_id)
        if faq:
            out.append(
                {"id": faq.id, "question": faq.question, "category": faq.category, "count": count}
            )
    return out


def lowest_similarity(db: Session, limit: int = 10) -> list[dict]:
    rows = (
        db.query(Message)
        .filter(Message.role == "bot", Message.similarity.isnot(None))
        .order_by(Message.similarity.asc())
        .limit(limit)
        .all()
    )
    out = []
    for m in rows:
        # Show the user's question that preceded this low-confidence reply,
        # not the bot's answer text.
        question_row = (
            db.query(Message.content)
            .filter(
                Message.conversation_id == m.conversation_id,
                Message.role == "user",
                Message.id < m.id,
            )
            .order_by(Message.id.desc())
            .first()
        )
        out.append(
            {
                "question": question_row[0] if question_row else "(unknown question)",
                "similarity": m.similarity,
                "answered_at": m.created_at,
            }
        )
    return out
