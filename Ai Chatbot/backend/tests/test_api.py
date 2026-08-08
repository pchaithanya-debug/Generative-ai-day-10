"""API tests: authentication, authorization, chat pipeline, FAQ CRUD, import."""

import json

import pytest


# ---------------------------------------------------------------------------
# Authentication
# ---------------------------------------------------------------------------
def test_register_login_me_logout(client):
    resp = client.post(
        "/api/auth/register",
        json={"email": "new@test.com", "full_name": "New User", "password": "strongpass123"},
    )
    assert resp.status_code == 201, resp.text
    token = resp.json()["access_token"]

    me = client.get("/api/auth/me", headers={"Authorization": f"Bearer {token}"})
    assert me.status_code == 200
    assert me.json()["email"] == "new@test.com"

    logout = client.post("/api/auth/logout", headers={"Authorization": f"Bearer {token}"})
    assert logout.status_code == 204


def test_login_wrong_password(client):
    resp = client.post(
        "/api/auth/login", json={"email": "user@test.com", "password": "wrong-password"}
    )
    assert resp.status_code == 401


def test_register_duplicate_email(client):
    resp = client.post(
        "/api/auth/register",
        json={"email": "user@test.com", "full_name": "Dup", "password": "strongpass123"},
    )
    assert resp.status_code == 409


def test_me_requires_auth(client):
    assert client.get("/api/auth/me").status_code == 401


def test_invalid_token_rejected(client):
    resp = client.get("/api/auth/me", headers={"Authorization": "Bearer not.a.jwt"})
    assert resp.status_code == 401


# ---------------------------------------------------------------------------
# Chat pipeline
# ---------------------------------------------------------------------------
def test_chat_answers_known_question(client, auth_headers):
    resp = client.post("/api/chat", json={"message": "How do I reset my password?"}, headers=auth_headers)
    assert resp.status_code == 200, resp.text
    data = resp.json()
    assert data["is_fallback"] is False
    assert data["similarity"] >= 0.35
    assert data["matched_faq_id"] is not None
    assert "password" in data["answer"].lower() or "settings" in data["answer"].lower()


def test_chat_no_match_returns_fallback(client, auth_headers):
    """CRITICAL: unrelated question must return the safe fallback, not an answer."""
    resp = client.post("/api/chat", json={"message": "Can you explain quantum mechanics?"}, headers=auth_headers)
    assert resp.status_code == 200, resp.text
    data = resp.json()
    assert data["is_fallback"] is True
    assert data["matched_faq_id"] is None
    assert "reliable answer" in data["answer"].lower()


def test_chat_creates_conversation_and_auto_titles(client, auth_headers):
    resp = client.post("/api/chat", json={"message": "How do I track my order?"}, headers=auth_headers)
    conv_id = resp.json()["conversation_id"]
    convs = client.get("/api/conversations", headers=auth_headers).json()
    conv = next(c for c in convs if c["id"] == conv_id)
    assert conv["title"] != "New chat"
    assert conv["message_count"] == 2


def test_chat_empty_message_rejected(client, auth_headers):
    resp = client.post("/api/chat", json={"message": "   "}, headers=auth_headers)
    assert resp.status_code == 422


def test_chat_requires_auth(client):
    assert client.post("/api/chat", json={"message": "hello"}).status_code == 401


def test_unanswered_question_recorded(client, auth_headers, admin_headers):
    q = "What is the enterprise price for 10,000 users?"
    client.post("/api/chat", json={"message": q}, headers=auth_headers)
    items = client.get("/api/unanswered", headers=admin_headers).json()
    assert any(i["question"] == q for i in items)


def test_chat_stream_endpoint(client, auth_headers):
    with client.stream(
        "POST", "/api/chat/stream", json={"message": "What are your working hours?"}, headers=auth_headers
    ) as resp:
        assert resp.status_code == 200
        body = "".join(resp.iter_text())
    assert "type" in body


# ---------------------------------------------------------------------------
# Knowledge base
# ---------------------------------------------------------------------------
def test_faq_crud_admin(client, admin_headers, auth_headers):
    created = client.post(
        "/api/faqs",
        json={"question": "Test FAQ question?", "answer": "Test answer.", "category": "Test"},
        headers=admin_headers,
    )
    assert created.status_code == 201, created.text
    faq_id = created.json()["id"]

    listed = client.get("/api/faqs", headers=auth_headers).json()
    assert any(f["id"] == faq_id for f in listed)

    updated = client.patch(
        f"/api/faqs/{faq_id}",
        json={"answer": "Updated answer."},
        headers=admin_headers,
    )
    assert updated.status_code == 200
    assert updated.json()["answer"] == "Updated answer."

    deleted = client.delete(f"/api/faqs/{faq_id}", headers=admin_headers)
    assert deleted.status_code == 204

    after = client.get("/api/faqs", headers=auth_headers).json()
    assert not any(f["id"] == faq_id for f in after)


def test_non_admin_cannot_create_faq(client, auth_headers):
    resp = client.post(
        "/api/faqs",
        json={"question": "Nope?", "answer": "No."},
        headers=auth_headers,
    )
    assert resp.status_code == 403


def test_duplicate_faq_rejected(client, admin_headers):
    client.post(
        "/api/faqs",
        json={"question": "Unique duplicate test?", "answer": "Some answer text."},
        headers=admin_headers,
    )
    resp = client.post(
        "/api/faqs",
        json={"question": "Unique duplicate test?", "answer": "Another answer text."},
        headers=admin_headers,
    )
    assert resp.status_code == 409


def test_faq_search(client, auth_headers):
    resp = client.get("/api/faqs?q=password", headers=auth_headers)
    assert resp.status_code == 200
    assert any("password" in f["question"].lower() for f in resp.json())


def test_csv_import(client, admin_headers):
    csv_content = (
        "question,answer,category\n"
        '"How do I import a file?","Upload via the import page.","General"\n'
        '"","Empty question row.","General"\n'
        '"How do I reset my password?","Duplicate of existing.","Account"\n'
    )
    resp = client.post(
        "/api/faqs/import",
        files={"file": ("faqs.csv", csv_content, "text/csv")},
        headers=admin_headers,
    )
    assert resp.status_code == 200, resp.text
    data = resp.json()
    assert data["imported"] == 1
    assert data["duplicates"] == 1
    assert data["invalid"] == 1
    assert data["total"] == 3


def test_json_import_and_invalid_type(client, admin_headers):
    payload = json.dumps([{"question": "Json FAQ?", "answer": "JSON answer."}])
    resp = client.post(
        "/api/faqs/import",
        files={"file": ("faqs.json", payload, "application/json")},
        headers=admin_headers,
    )
    assert resp.status_code == 200
    assert resp.json()["imported"] == 1

    bad = client.post(
        "/api/faqs/import",
        files={"file": ("faqs.txt", b"hello", "text/plain")},
        headers=admin_headers,
    )
    assert bad.status_code == 400


def test_export_faqs(client, auth_headers):
    resp = client.get("/api/faqs/export", headers=auth_headers)
    assert resp.status_code == 200
    assert "question,answer,category" in resp.text


def test_index_rebuild(client, admin_headers):
    resp = client.post("/api/faqs/rebuild-index", headers=admin_headers)
    assert resp.status_code == 200, resp.text
    assert resp.json()["documents_indexed"] > 0
    assert resp.json()["vocabulary_size"] > 0


def test_index_status(client, auth_headers):
    resp = client.get("/api/index/status", headers=auth_headers)
    assert resp.status_code == 200
    assert "documents_indexed" in resp.json()


def test_after_adding_faq_retrieval_works(client, admin_headers, auth_headers):
    client.post(
        "/api/faqs",
        json={"question": "How do I use the dark mode?", "answer": "Toggle it in settings.", "category": "General"},
        headers=admin_headers,
    )
    resp = client.post("/api/chat", json={"message": "How do I use dark mode?"}, headers=auth_headers)
    data = resp.json()
    assert data["is_fallback"] is False
    assert "settings" in data["answer"].lower()


def test_unanswered_convert_to_faq(client, admin_headers, auth_headers):
    q = "What is the exchange rate for euros?"
    client.post("/api/chat", json={"message": q}, headers=auth_headers)
    items = client.get("/api/unanswered?status=open", headers=admin_headers).json()
    target = next(i for i in items if i["question"] == q)

    resp = client.patch(
        f"/api/unanswered/{target['id']}",
        json={"answer": "Yes, we support international bank transfers.", "category": "Billing"},
        headers=admin_headers,
    )
    assert resp.status_code == 200, resp.text
    assert resp.json()["status"] == "answered"
    assert resp.json()["resolved_faq_id"] is not None


# ---------------------------------------------------------------------------
# Analytics
# ---------------------------------------------------------------------------
def test_analytics_overview(client, auth_headers):
    resp = client.get("/api/analytics/overview", headers=auth_headers)
    assert resp.status_code == 200, resp.text
    data = resp.json()
    assert "total_questions" in data
    assert "answer_rate" in data


def test_analytics_questions_and_charts(client, auth_headers):
    assert client.get("/api/analytics/questions", headers=auth_headers).status_code == 200
    assert client.get("/api/analytics/answered-vs-unanswered", headers=auth_headers).status_code == 200
    assert client.get("/api/analytics/similarity-distribution", headers=auth_headers).status_code == 200
    assert client.get("/api/analytics/top-categories", headers=auth_headers).status_code == 200
    assert client.get("/api/analytics/top-faqs", headers=auth_headers).status_code == 200
    assert client.get("/api/analytics/lowest-similarity", headers=auth_headers).status_code == 200


# ---------------------------------------------------------------------------
# Conversations
# ---------------------------------------------------------------------------
def test_conversation_rename_delete(client, auth_headers):
    created = client.post("/api/conversations", json={"title": "Temp"}, headers=auth_headers)
    assert created.status_code == 201
    conv_id = created.json()["id"]

    renamed = client.patch(
        f"/api/conversations/{conv_id}", json={"title": "Renamed"}, headers=auth_headers
    )
    assert renamed.status_code == 200
    assert renamed.json()["title"] == "Renamed"

    detail = client.get(f"/api/conversations/{conv_id}", headers=auth_headers)
    assert detail.status_code == 200

    deleted = client.delete(f"/api/conversations/{conv_id}", headers=auth_headers)
    assert deleted.status_code == 204

    assert client.get(f"/api/conversations/{conv_id}", headers=auth_headers).status_code == 404


def test_cannot_access_others_conversation(client, auth_headers, admin_headers):
    created = client.post("/api/conversations", json={"title": "Private"}, headers=auth_headers)
    conv_id = created.json()["id"]
    # admin tries to read the normal user's conversation
    assert client.get(f"/api/conversations/{conv_id}", headers=admin_headers).status_code == 404
