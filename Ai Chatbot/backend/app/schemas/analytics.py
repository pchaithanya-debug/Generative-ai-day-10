from datetime import datetime

from pydantic import BaseModel


class OverviewPoint(BaseModel):
    label: str
    value: float | int


class Overview(BaseModel):
    total_questions: int
    answered_questions: int
    unanswered_questions: int
    answer_rate: float
    avg_similarity: float | None
    faq_count: int
    conversation_count: int
    user_count: int


class QuestionsOverTime(BaseModel):
    period: list[OverviewPoint]


class TopFAQ(BaseModel):
    id: int
    question: str
    category: str
    count: int


class LowestSimilarity(BaseModel):
    question: str
    similarity: float
    answered_at: datetime
