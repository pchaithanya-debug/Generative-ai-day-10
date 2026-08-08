from datetime import datetime

from pydantic import BaseModel, ConfigDict, Field


class FAQCreate(BaseModel):
    question: str = Field(min_length=3, max_length=500)
    answer: str = Field(min_length=3)
    category: str = Field(default="General", max_length=100)
    tags: str = Field(default="", max_length=300)


class FAQUpdate(BaseModel):
    question: str | None = Field(default=None, min_length=3, max_length=500)
    answer: str | None = Field(default=None, min_length=3)
    category: str | None = Field(default=None, max_length=100)
    tags: str | None = Field(default=None, max_length=300)


class FAQOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    question: str
    answer: str
    category: str
    tags: str
    created_at: datetime
    updated_at: datetime


class ImportResult(BaseModel):
    total: int
    imported: int
    skipped: int
    duplicates: int
    invalid: int
    errors: list[str] = []


class IndexStatus(BaseModel):
    documents_indexed: int
    vocabulary_size: int
    last_indexed_at: datetime | None = None
    duration_ms: float | None = None


class UnansweredOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    question: str
    best_similarity: float | None = None
    status: str
    created_at: datetime
    resolved_faq_id: int | None = None


class UnansweredUpdate(BaseModel):
    status: str | None = Field(default=None, pattern="^(open|answered|dismissed)$")
    answer: str | None = Field(default=None, min_length=3)
    category: str | None = Field(default=None, max_length=100)
    tags: str | None = Field(default=None, max_length=300)
