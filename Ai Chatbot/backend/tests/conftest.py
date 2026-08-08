"""Shared pytest fixtures: isolated SQLite DB + FastAPI test client."""

import os
import tempfile

os.environ["DATABASE_URL"] = "sqlite:///" + os.path.join(
    tempfile.gettempdir(), "answeriq_test.db"
)
os.environ["SECRET_KEY"] = "test-secret-key"
os.environ["SIMILARITY_THRESHOLD"] = "0.35"
os.environ["GEMINI_API_KEY"] = ""

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker

from app.config import get_settings
from app.database import Base, get_db
from app.main import app
from app.models import FAQ, User
from app.services.retriever import retriever
from app.utils.security import hash_password

settings = get_settings()

TEST_FAQS = [
    {"question": "How do I reset my password?", "answer": "Go to Settings then Security then Reset Password.", "category": "Account", "tags": "password, reset"},
    {"question": "What are your working hours?", "answer": "Monday to Friday, 9 AM to 6 PM.", "category": "General", "tags": "hours"},
    {"question": "How can I contact support?", "answer": "Email support@example.com or use live chat.", "category": "General", "tags": "contact"},
    {"question": "What is your refund policy?", "answer": "Full refunds within 30 days.", "category": "Refunds", "tags": "refund"},
    {"question": "How do I enable two-factor authentication?", "answer": "Go to Settings then Security then 2FA.", "category": "Security", "tags": "2fa, security"},
    {"question": "How do I cancel my subscription?", "answer": "Go to Settings then Billing then Cancel.", "category": "Billing", "tags": "cancel, billing"},
    {"question": "How do I track my order?", "answer": "Go to My Orders to see tracking.", "category": "Orders", "tags": "order, track"},
]


@pytest.fixture(scope="session", autouse=True)
def _setup_db():
    engine = create_engine(settings.DATABASE_URL, connect_args={"check_same_thread": False})
    Base.metadata.drop_all(bind=engine)
    Base.metadata.create_all(bind=engine)

    TestingSession = sessionmaker(autocommit=False, autoflush=False, bind=engine)

    def override_get_db():
        db = TestingSession()
        try:
            yield db
        finally:
            db.close()

    app.dependency_overrides[get_db] = override_get_db

    with TestingSession() as db:
        for f in TEST_FAQS:
            db.add(FAQ(**f))
        admin = User(
            email="admin@test.com",
            full_name="Admin",
            hashed_password=hash_password("password123"),
            is_admin=True,
        )
        user = User(
            email="user@test.com",
            full_name="Normal User",
            hashed_password=hash_password("password123"),
            is_admin=False,
        )
        db.add(admin)
        db.add(user)
        db.commit()
        retriever.rebuild(db.query(FAQ).all())

    yield


@pytest.fixture(scope="session")
def client():
    with TestClient(app) as c:
        yield c


@pytest.fixture
def admin_token(client):
    resp = client.post("/api/auth/login", json={"email": "admin@test.com", "password": "password123"})
    assert resp.status_code == 200, resp.text
    return resp.json()["access_token"]


@pytest.fixture
def user_token(client):
    resp = client.post("/api/auth/login", json={"email": "user@test.com", "password": "password123"})
    assert resp.status_code == 200, resp.text
    return resp.json()["access_token"]


@pytest.fixture
def auth_headers(user_token):
    return {"Authorization": f"Bearer {user_token}"}


@pytest.fixture
def admin_headers(admin_token):
    return {"Authorization": f"Bearer {admin_token}"}
