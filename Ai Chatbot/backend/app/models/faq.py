from datetime import datetime

from sqlalchemy import DateTime, Float, ForeignKey, Integer, String, Text
from sqlalchemy.orm import Mapped, mapped_column

from ..database import Base


class FAQ(Base):
    __tablename__ = "faqs"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    question: Mapped[str] = mapped_column(String(500), nullable=False)
    answer: Mapped[str] = mapped_column(Text, nullable=False)
    category: Mapped[str] = mapped_column(String(100), default="General", index=True)
    tags: Mapped[str] = mapped_column(String(300), default="")  # comma-separated
    created_at: Mapped[datetime] = mapped_column(DateTime, default=datetime.utcnow)
    updated_at: Mapped[datetime] = mapped_column(
        DateTime, default=datetime.utcnow, onupdate=datetime.utcnow
    )

    def __repr__(self) -> str:  # pragma: no cover
        return f"<FAQ {self.id} - {self.question[:40]}>"


class UnansweredQuestion(Base):
    """Low-confidence user questions stored for the admin feedback loop."""

    __tablename__ = "unanswered_questions"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, index=True)
    question: Mapped[str] = mapped_column(String(500), nullable=False)
    # Highest similarity observed, so admins can see how close it was.
    best_similarity: Mapped[float | None] = mapped_column(Float, nullable=True)
    status: Mapped[str] = mapped_column(String(30), default="open")  # open | answered | dismissed
    created_at: Mapped[datetime] = mapped_column(DateTime, default=datetime.utcnow)

    # When an admin converts this into an FAQ, record the link.
    resolved_faq_id: Mapped[int | None] = mapped_column(
        ForeignKey("faqs.id", ondelete="SET NULL"), nullable=True
    )

    def __repr__(self) -> str:  # pragma: no cover
        return f"<Unanswered {self.id} - {self.question[:40]}>"
