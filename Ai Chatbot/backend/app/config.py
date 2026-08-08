"""Application configuration.

Settings are loaded from environment variables (.env) via pydantic-settings.
Never hardcode secrets — everything comes from the environment.
"""

from functools import lru_cache
from typing import Annotated, List

from pydantic import field_validator
from pydantic_settings import BaseSettings, NoDecode, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=".env",
        env_file_encoding="utf-8",
        extra="ignore",
    )

    # --- Core ---
    APP_NAME: str = "AnswerIQ"
    APP_VERSION: str = "1.0.0"
    ENV: str = "development"

    # --- Security ---
    SECRET_KEY: str = "change-me-in-production"
    ALGORITHM: str = "HS256"
    ACCESS_TOKEN_EXPIRE_MINUTES: int = 60 * 24 * 7  # 7 days

    # --- Database ---
    # SQLite by default; swap via DATABASE_URL to PostgreSQL in production.
    DATABASE_URL: str = "sqlite:///./answeriq.db"

    # --- Retrieval (TF-IDF) ---
    SIMILARITY_THRESHOLD: float = 0.5
    TOP_K: int = 3

    # --- Gemini (optional) ---
    GEMINI_API_KEY: str = ""
    GEMINI_MODEL: str = "gemini-3.6-flash"
    GEMINI_TEMPERATURE: float = 0.3

    # --- CORS ---
    # Accepts either a JSON array or a comma-separated list from the environment.
    CORS_ORIGINS: Annotated[List[str], NoDecode] = [
        "http://localhost:5173",
        "http://127.0.0.1:5173",
        "http://localhost:4173",
        "http://127.0.0.1:4173",
    ]

    # --- Rate limiting ---
    RATE_LIMIT_PER_MINUTE: int = 30

    @field_validator("CORS_ORIGINS", mode="before")
    @classmethod
    def _parse_cors(cls, v):
        if isinstance(v, str):
            v = v.strip()
            if v.startswith("["):
                import json

                return json.loads(v)
            return [origin.strip() for origin in v.split(",") if origin.strip()]
        return v

    @property
    def is_gemini_enabled(self) -> bool:
        return bool(self.GEMINI_API_KEY.strip())


@lru_cache
def get_settings() -> Settings:
    return Settings()
