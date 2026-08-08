from datetime import datetime

from pydantic import BaseModel, ConfigDict, Field, field_validator


class MessageOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    conversation_id: int
    role: str
    content: str
    matched_faq_id: int | None = None
    matched_faq_question: str | None = None
    similarity: float | None = None
    used_gemini: bool = False
    is_fallback: bool = False
    created_at: datetime


class ChatRequest(BaseModel):
    message: str = Field(min_length=1, max_length=4000)
    conversation_id: int | None = None

    @field_validator("message")
    @classmethod
    def message_not_blank(cls, v: str) -> str:
        if not v.strip():
            raise ValueError("message must not be blank")
        return v


class ChatResponse(BaseModel):
    answer: str
    conversation_id: int
    message_id: int
    matched_faq_id: int | None = None
    matched_faq_question: str | None = None
    similarity: float | None = None
    used_gemini: bool = False
    is_fallback: bool = False
