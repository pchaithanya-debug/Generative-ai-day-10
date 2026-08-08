# AnswerIQ — AI Chatbot with TF-IDF Retrieval + Gemini

> **Production-quality AI chatbot that answers like a real AI assistant. It ranks FAQ knowledge
> using TF-IDF + cosine similarity and grounds answers on the best matches; with a Gemini key it
> answers every question conversationally, using the knowledge base as context.**

AnswerIQ is a full-stack, deployment-ready AI chatbot built as a professional SaaS product.
It demonstrates a real, transparent information-retrieval pipeline combined with an
LLM-powered conversational layer — retrieval-augmented generation (RAG) done from first
principles.

![Stack](https://img.shields.io/badge/Backend-FastAPI%20%7C%20scikit--learn-0891b2)
![Stack](https://img.shields.io/badge/Frontend-React%20%7C%20Vite%20%7C%20Tailwind-6366f1)
![Stack](https://img.shields.io/badge/Retrieval-TF--IDF%20%2B%20Cosine%20Similarity-10b981)
![Stack](https://img.shields.io/badge/AI-Gemini%20(optional)-a855f7)
![Tests](https://img.shields.io/badge/tests-41%20passing-success)

---

## Table of contents

1. [Problem statement](#problem-statement)
2. [Solution](#solution)
3. [Architecture](#architecture)
4. [Technology stack](#technology-stack)
5. [Features](#features)
6. [The retrieval engine](#the-retrieval-engine)
7. [The similarity threshold](#the-similarity-threshold)
8. [Gemini integration](#gemini-integration)
9. [Why not just send everything to Gemini?](#why-not-just-send-everything-to-gemini)
10. [Folder structure](#folder-structure)
11. [Installation](#installation)
12. [Environment variables](#environment-variables)
13. [Running the backend](#running-the-backend)
14. [Running the frontend](#running-the-frontend)
15. [Testing](#testing)
16. [Sample questions to try](#sample-questions-to-try)
17. [Deployment readiness](#deployment-readiness)
18. [Security](#security)
19. [Limitations](#limitations)
20. [Future improvements](#future-improvements)

---

## Problem statement

Support teams answer the **same questions over and over**. A human is needed even when a
question is a near-exact duplicate of something already documented in the FAQ.

A naive approach — sending every user question to a large language model (LLM) — has serious
problems:

- **Cost & latency** for every request, even trivial ones.
- **Hallucination** — the model may confidently answer questions that are *not* in your
  knowledge base.
- **No provenance** — you cannot show the user *which* documented answer was used.
- **No feedback loop** — you never learn which questions are missing from your knowledge base.

## Solution

AnswerIQ is a **retrieval-augmented generation (RAG)** chatbot:

1. FAQ documents are converted into **TF-IDF vectors** once, and indexed in memory.
2. Each user question is vectorized with the **same** vectorizer and compared against every
   FAQ using **cosine similarity**, producing a ranked list of the **top-K** closest FAQs.
3. **With a Gemini API key**, Gemini answers **every** question conversationally — like a real
   AI chatbot. The top-K FAQs are passed as grounding context that Gemini uses *only when it
   actually answers the question*; otherwise it answers from general knowledge. Strong matches
   (above the threshold) are shown with their source and score, transparently.
4. **Without a Gemini key**, the bot is retrieval-only: matches above the threshold return the
   stored answer, and low-confidence questions return a safe fallback and are stored for an
   administrator to review (the unanswered-questions feedback loop).
5. Gemini is resilient — a retired model, bad key, or rate limit gracefully falls back to a
   working model, or to retrieval-only mode.

This is the same RAG philosophy used in production enterprise systems, implemented from first
principles with scikit-learn.

## Architecture

```mermaid
flowchart LR
    subgraph Frontend["Frontend (React + Vite + Tailwind)"]
        UI[Chat UI / Dashboard]
        UI --> API
    end

    subgraph Backend["Backend (FastAPI)"]
        API[FastAPI Routers]
        API --> AUTH[Auth / JWT]
        API --> CHAT[Chat Service]
        CHAT --> RET[TF-IDF Retriever]
        RET --> KB[(SQLite/PostgreSQL<br/>FAQs)]
        RET --> VEC[scikit-learn<br/>TfidfVectorizer<br/>cosine_similarity]
        CHAT --> GEM[(Gemini API<br/>conversational layer)]
    end

    KB --> RET
```

### Retrieval pipeline (per user question)

```mermaid
flowchart TD
    Q[User question] --> P[Text preprocessing<br/>lowercase · stopwords · stem · synonyms]
    P --> TF[TfidfVectorizer.transform]
    TF --> CS[cosine_similarity<br/>query vs. document matrix]
    CS --> C[Top-K candidate FAQs<br/>+ similarity scores]
    C --> G{Gemini enabled?}
    G -- Yes --> R[Gemini answers conversationally<br/>grounded on top-K context]
    R --> U1[User]
    G -- No --> T{Best score >= threshold?}
    T -- Yes --> S1[Raw knowledge-base answer]
    T -- No --> FB[Safe fallback: I couldn't find a reliable answer...]
    FB --> U[(Stored as unanswered question<br/>for admin review)]
    S1 --> U1
```

## Technology stack

| Layer | Technology |
|---|---|
| Frontend | React 19, Vite 6, TypeScript, Tailwind CSS 4, Lucide React, Recharts |
| Backend | Python 3.12, FastAPI, SQLAlchemy 2, Pydantic v2 |
| Retrieval / ML | scikit-learn (`TfidfVectorizer`, `cosine_similarity`), NumPy |
| AI | Google Gemini API (`google-genai` SDK) |
| Database | SQLite (local) — PostgreSQL-ready via `DATABASE_URL` |
| Auth | JWT (PyJWT) + bcrypt password hashing |
| Testing | Pytest (backend) |

## Features

- **Real TF-IDF retrieval** with an in-memory, reusable index (never re-fitted per request).
- **Cosine similarity** scoring with a **configurable similarity threshold**.
- **Top-K retrieval** (configurable, default `TOP_K=3`).
- **Real AI chatbot mode** — with a Gemini key, every question gets a conversational answer,
  grounded on the top knowledge-base matches.
- **Safe no-match behavior** — without a key, the bot refuses to guess, never hallucinates.
- **Unanswered-question feedback loop** — in retrieval-only mode, low-confidence questions are
  stored, reviewed, and convertible into FAQs by an admin.
- **Knowledge base management** — CRUD, search, CSV/JSON import with validation, CSV export,
  and a **Rebuild index** button with live index stats.
- **Retrieval transparency** — similarity %, matched FAQ, and source shown per answer
  (toggleable in settings).
- **Conversational Gemini layer** with automatic model fallback (retired models fail over to
  current ones).
- **Conversations** — history, rename, delete, search, auto-titling, streaming responses (SSE).
- **JWT authentication** — register, login, logout, protected routes, role-based admin.
- **Analytics dashboard** — answer rate, avg similarity, questions over time, similarity
  distribution, top categories, top/lowest-confidence FAQs.
- **Premium, responsive UI** — light/dark/system themes, glass surfaces, subtle animations,
  mobile drawer navigation, ⌘K global search.
- **41 automated backend tests** covering the entire pipeline.

## The retrieval engine

Everything lives in [`backend/app/services/retriever.py`](backend/app/services/retriever.py).

### Why TF-IDF?

**TF-IDF (Term Frequency–Inverse Document Frequency)** weighs words by two intuitions:

- **Term frequency** — the more often a word appears in a question, the more important it is.
- **Inverse document frequency** — words appearing in *many* documents (e.g. "how", "do")
  are less discriminative and are down-weighted; rare, specific words ("refund", "password")
  carry more signal.

A question is converted into a sparse vector where each dimension corresponds to a
vocabulary term. This gives a cheap, transparent, fully deterministic representation of text
that is perfect for small-to-medium FAQ corpora. No model training, no GPU, no API cost.

### Why cosine similarity?

Once both the query and every FAQ question are vectors, we need a way to say "how similar are
they?". **Cosine similarity** measures the angle between two vectors:

```
cosine_similarity(a, b) = (a · b) / (‖a‖ × ‖b‖)
```

Values range from **0** (no shared meaning) to **1** (identical direction). Because it uses
the *angle* rather than raw magnitude, it naturally handles questions of different lengths.
scikit-learn's `cosine_similarity` computes this for the query against the whole document
matrix in a single vectorized operation.

### Why is the index reusable?

`RetrieverService` fits `TfidfVectorizer` **once** over the whole corpus at startup and keeps
the fitted vectorizer + document-term matrix in memory (module-level singleton). Every request
reuses that precomputed index — it only calls `transform`, which is O(vocabulary) per query.
The index is rebuilt *only* when the knowledge base changes (FAQ CRUD, import, or the
**Rebuild index** button).

### Text preprocessing

[`backend/app/services/preprocessing.py`](backend/app/services/preprocessing.py) documents every
decision:

- **Lowercasing** — collapses "Password" / "password".
- **Whitespace normalization** — collapses runs of whitespace.
- **Punctuation removal** — strips non-alphanumeric characters (digits are kept: "4k", "v2").
- **Stop-word removal** — English function words ("how", "the", "do") are removed; they add no
  discriminative power and otherwise cause false positives.
- **Light suffix-stripping stemmer** — collapses inflected forms ("receipts" → "receipt",
  "contacting" → "contact") so queries and documents share one vocabulary, without an nltk
  dependency.
- **Targeted synonym expansion** — everyday phrasing is mapped onto knowledge-base terms
  ("money" → "refund", "unsubscribe" → "cancel", "receipt" ↔ "invoice", "reach/touch" →
  "contact"), applied to both documents and queries.
- **Curated tags** — each FAQ's `tags` column is appended to its indexed text, acting as a
  free synonym lookup table.

## The similarity threshold

`SIMILARITY_THRESHOLD` (default **0.5**) is the minimum cosine similarity required to treat a
FAQ as a **KB-grounded source** (shown in the UI as "Matched: <FAQ>"). In retrieval-only mode
it is also the gate for returning a stored answer instead of the safe fallback:

| Example input | Best cosine | ≥ 0.5? | Result |
|---|---|---|---|
| "What should I do if I forgot my password?" | 1.00 | ✅ | KB-grounded answer |
| "I want my money back" | 0.89 | ✅ | KB-grounded refund answer |
| "How do I get in touch with you?" | 0.64 | ✅ | KB-grounded contact answer |
| "Can you explain quantum computers?" | 0.00 | ❌ | Gemini answers from knowledge (key mode) / safe fallback (no key) |

The threshold is read from the environment and can be tuned after inspecting the analytics
similarity distribution. Raising it shows fewer KB sources; lowering it makes the bot treat
more questions as knowledge-base answers.

## Gemini integration

Gemini turns AnswerIQ into a **real AI chatbot**. With `GEMINI_API_KEY` set in the backend
`.env`, Gemini answers **every** question conversationally:

```
User → FastAPI → TF-IDF retriever → top-K candidate FAQs
                                       │
            top-K FAQ context + question → Gemini → conversational answer
```

The prompt instructs Gemini to:

- use the provided knowledge-base context **when it answers the question**,
- otherwise answer from general knowledge (so it never just refuses),
- say so honestly if it genuinely does not know.

Without a key, the bot is retrieval-only: high-confidence matches return the stored answer,
and low-confidence questions return a safe fallback (recorded as unanswered for admins).
If Gemini is disabled, or the key is invalid/rate-limited/offline, the backend **gracefully
falls back** — trying newer model names automatically, then to retrieval-only mode — and
logs the failure. The app never breaks because Gemini is down.

## Why RAG (and not "everything to Gemini")?

Even though Gemini can answer anything, AnswerIQ still retrieves first:

1. **Grounding** — for questions the knowledge base covers, the answer is anchored to a
   documented FAQ (with source + score shown in the UI), reducing hallucination.
2. **Transparency** — the UI can show "Matched FAQ" + "Similarity: 82%", which is impossible
   with a black-box model call.
3. **Cost & speed** — with no key, the app is a free, offline, instant FAQ bot.
4. **Feedback loop** — in retrieval-only mode, unanswered questions flow into the admin
   dashboard, growing the knowledge base over time.
5. **Safety** — in retrieval-only mode the bot refuses instead of guessing, the professional
   behavior a production support product needs.

## Folder structure

```
.
├── backend/
│   ├── app/
│   │   ├── main.py                  # FastAPI app, CORS, lifespan index build
│   │   ├── config.py                # pydantic-settings (reads .env)
│   │   ├── database.py              # engine / session / Base
│   │   ├── models/
│   │   │   ├── user.py              # users
│   │   │   ├── conversation.py      # conversations
│   │   │   ├── message.py           # messages (+ retrieval metadata)
│   │   │   └── faq.py               # faqs, unanswered_questions
│   │   ├── schemas/                 # Pydantic request/response models
│   │   ├── routers/
│   │   │   ├── auth.py              # /api/auth/*
│   │   │   ├── chat.py              # /api/chat, /api/chat/stream (SSE)
│   │   │   ├── conversations.py     # /api/conversations/*
│   │   │   ├── knowledge_base.py    # /api/faqs/*, import/export, index, unanswered
│   │   │   └── analytics.py         # /api/analytics/*
│   │   ├── services/
│   │   │   ├── preprocessing.py     # documented text pipeline
│   │   │   ├── retriever.py         # TF-IDF + cosine similarity engine
│   │   │   ├── gemini_service.py    # optional natural-language layer
│   │   │   └── analytics.py         # analytics aggregations
│   │   ├── middleware/
│   │   │   └── rate_limit.py        # in-memory rate limiter for chat
│   │   └── utils/
│   │       ├── security.py          # bcrypt + JWT
│   │       ├── dependencies.py      # auth/admin guards
│   │       └── seed.py              # load data/faqs.csv into the DB
│   ├── tests/
│   │   ├── conftest.py              # isolated DB + test client
│   │   ├── test_retrieval.py        # TF-IDF, cosine, threshold, top-K, no-match
│   │   └── test_api.py              # auth, chat, FAQ CRUD, import, analytics
│   ├── requirements.txt
│   └── .env.example
├── frontend/
│   └── src/
│       ├── components/
│       │   ├── chat/                # Composer, MessageBubble, WelcomeScreen
│       │   ├── sidebar/             # Sidebar, SearchDialog (⌘K)
│       │   ├── knowledge-base/      # (page-level components)
│       │   ├── analytics/
│       │   ├── settings/
│       │   ├── auth/
│       │   ├── layout/              # AppLayout (protected shell)
│       │   └── ui/                  # Button, Input, Modal, Badge, Logo, …
│       ├── pages/                   # Chat, Analytics, Settings, KB, Unanswered, Auth
│       ├── hooks/                   # (see contexts for shared state)
│       ├── services/api.ts          # typed API client + SSE streaming
│       ├── contexts/                # Auth, Settings/Theme, Toast
│       ├── types/                   # shared TS interfaces
│       ├── utils/                   # format, markdown, constants
│       ├── App.tsx                  # routes + guards
│       └── main.tsx
│   ├── package.json
│   └── vite.config.ts
├── data/
│   └── faqs.csv                     # 49 realistic sample FAQs
├── .gitignore
└── README.md
```

## Installation

### Prerequisites

- Python 3.11+
- Node.js 20+

### 1. Clone & prepare the backend

```bash
cd backend
python -m venv venv
venv\Scripts\activate          # Windows
source venv/bin/activate       # macOS / Linux

pip install -r requirements.txt
cp .env.example .env           # Windows: copy .env.example .env
```

Generate a secret key and put it in `.env`:

```bash
python -c "import secrets; print(secrets.token_hex(32))"
```

### 2. Seed the sample knowledge base

```bash
python -m app.utils.seed
# Seeded 49 FAQs. Index rebuilt.
```

## Environment variables

Create `backend/.env` from `.env.example`:

| Variable | Description | Default |
|---|---|---|
| `SECRET_KEY` | JWT signing secret (generate a random one!) | *(required)* |
| `DATABASE_URL` | SQLite local; use a PostgreSQL URL in production | `sqlite:///./answeriq.db` |
| `SIMILARITY_THRESHOLD` | Min cosine similarity for a KB-grounded answer | `0.5` |
| `TOP_K` | Candidate matches retrieved per question | `3` |
| `GEMINI_API_KEY` | Optional Gemini key (free tier: https://aistudio.google.com/apikey) | *(empty)* |
| `GEMINI_MODEL` | Model name | `gemini-3.6-flash` |
| `GEMINI_TEMPERATURE` | Sampling temperature for Gemini | `0.3` |
| `CORS_ORIGINS` | Comma-separated allowed frontend origins | `http://localhost:5173,…` |

> **Security:** the real `.env` is git-ignored and must never be committed. The API key is
> only ever read server-side. `VITE_*` variables contain no secrets.

## Running the backend

```bash
cd backend
venv\Scripts\activate          # if not already active
uvicorn app.main:app --reload --port 8000
```

Interactive API docs: http://localhost:8000/docs

Health check: `GET /api/health` → `{"status":"ok","index":{"documents_indexed":49,…}}`

## Running the frontend

```bash
cd frontend
npm install
npm run dev
```

Open http://localhost:5173 — the Vite dev server proxies `/api/*` to the backend on port 8000.

The **first account you register becomes the administrator** (and can manage the knowledge
base and unanswered questions). Register additional accounts for standard users.

### Production build

```bash
cd frontend
npm run build          # outputs to frontend/dist
npm run preview        # serve the production build locally
```

## Testing

```bash
cd backend
venv\Scripts\activate
pytest tests -q
```

41 tests cover: TF-IDF vectorization, cosine similarity, identical-match (score ≈ 1.0),
paraphrase ranking, top-K ordering, threshold accept/reject, **no-match on unrelated
questions** (e.g. quantum mechanics), empty knowledge base, auth, authorization, chat
fallback behavior, unanswered-question recording, FAQ CRUD, CSV/JSON import validation,
duplicate detection, index rebuilding, analytics, and conversation ownership.

## Sample questions to try

With a Gemini key, **every** question gets a conversational answer; KB-grounded ones show a
"Matched: <FAQ>" source card:

- "How do I reset my password?"
- "I want my money back" *(grounded on the refund FAQ)*
- "Where are my invoices or receipts?"
- "I can't log in to my account"
- "How do I stop paying for this?" *(grounded on the cancel-subscription FAQ)*
- "Can you explain how quantum computers work?" *(answered by Gemini from general knowledge)*
- "Tell me a fun fact about space" *(answered by Gemini from general knowledge)*

Without a key, matched questions are answered from the KB and unrelated ones (e.g. quantum
mechanics, "write a poem") return the safe fallback and are recorded as unanswered.

The retrieval metadata card on every answer shows the **matched FAQ** and **similarity %**
(when "Show retrieval details" is on in Settings).

## Deployment readiness

The project is **deployment-ready but intentionally not deployed**. Recommended target:

- **Frontend** → Vercel (build command `npm run build`, output `dist`)
- **Backend** → Render / Railway (start command `uvicorn app.main:app --host 0.0.0.0 --port $PORT`)
- **Database** → PostgreSQL (set `DATABASE_URL`)

Steps for production:

1. Create tables once: `python -m app.utils.seed` (or run Alembic migrations if you add them).
2. Set production env vars: strong `SECRET_KEY`, `DATABASE_URL=postgresql://…`,
   `CORS_ORIGINS=https://your-frontend.vercel.app`, optional `GEMINI_API_KEY`.
3. Set `ENV=production` and consider the in-memory rate limiter's Redis upgrade (see
   [Limitations](#limitations)).
4. Build the frontend and point `VITE_API_BASE` at the backend URL for non-proxied deploys.

The same codebase runs locally with zero cloud dependencies.

## Security

- **Passwords** hashed with **bcrypt**; never stored or logged in plaintext.
- **JWT** auth with a 7-day expiry; protected routes on both frontend and backend.
- **Role-based authorization** — FAQ edits, imports, unanswered management, and index rebuilds
  are admin-only (`403` otherwise).
- **Gemini API key** exists only in the backend `.env`; never in the frontend, Vite public
  vars, or any client bundle.
- **CORS** restricted to configured origins.
- **Input validation** via Pydantic (lengths, types, whitespace-only rejection).
- **SQL injection** prevented by SQLAlchemy ORM parameterization.
- **File validation** on import — only `.csv`/`.json`, encoding checks, schema checks,
  duplicate detection, capped error reporting.
- **Rate limiting** on `/api/chat` (30 req/min per client, in-memory).
- **Safe rendering** — assistant content is escaped and rendered with a minimal inline
  formatter; no raw HTML from the backend is injected into the DOM.
- **Generic error responses** — stack traces are logged server-side, users see friendly
  messages only.
- `.gitignore` excludes `.env`, databases, `node_modules`, build artifacts, and logs.

## Limitations

- **Lexical matching** — TF-IDF is word-overlap based. Paraphrases using entirely different
  vocabulary may miss (e.g. "get my money back" vs "refund"). This is intentional and is
  precisely why the unanswered-question feedback loop exists.
- **In-memory index** — the TF-IDF index lives in process memory. Large corpora require a
  shared/durable index (e.g. embedding stores or a vector DB).
- **In-memory rate limiter** — per-process; for multi-instance deployments use Redis.
- **No email delivery** — the forgot-password flow is simulated (generic response) to avoid
  requiring an SMTP provider.
- **Gemini free tier** — subject to provider rate limits; the app degrades gracefully.
- **Frontend deprecation note** — `react-router-dom@7` reports an advisory that only affects
  its RSC mode; this app uses classic SPA `BrowserRouter`, which is unaffected. Upgrade to v8
  if you adopt React Server Components.

## Future improvements

- Semantic search with embeddings (sentence-transformers) alongside TF-IDF.
- Hybrid scoring (lexical + dense) with reranking.
- Multi-language FAQs and queries.
- Real email-based password reset with secure tokens.
- Question auto-tagging and category suggestions on unanswered review.
- Vector-based persistence (pgvector) and background index rebuilds.
- Export analytics as CSV, and a user-facing "contact support" action hook.
- Redis-backed rate limiting and session blacklisting for multi-instance scaling.

---

Built as a capstone demonstration of production-grade full-stack AI engineering.
Retrieval: scikit-learn TF-IDF + cosine similarity. Generation: Google Gemini (optional).
