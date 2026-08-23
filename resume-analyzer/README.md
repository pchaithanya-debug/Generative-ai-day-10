# AI Resume Analyzer & ATS Optimizer

**Analyze your resume. Match it to the job. Improve your chances.**

A production-quality, portfolio-ready web application that compares your resume against a job description, produces a **fully transparent, rule-based ATS score**, runs resume health checks, and layers **Google Gemini** on top for optional AI coaching — bullet rewriting, resume review, and interview prep.

---

## Features

- **ATS Match Score (0–100)** — explainable, rule-based, weighted formula. Gemini never touches it.
- **Skill Matching** — whole-word detection against a large categorized skill database (`data/skills_db.json`).
- **Matched & Missing Skills** — badges with HIGH / MEDIUM / LOW priority based on job-description emphasis.
- **Keyword Analysis** — job-description keywords vs. your resume, with coverage chart.
- **Resume Health Checks** — length, contact info (email/phone/LinkedIn/GitHub), action verbs, quantified achievements, weak/passive phrases.
- **Section Completeness** — detects Summary, Objective, Education, Skills, Experience, Projects, Certifications, Achievements, Contact.
- **Prioritized Suggestions** — specific, actionable, rule-based recommendations.
- **AI Resume Coach (Gemini)** — optional:
  - `Get AI Review` — structured resume review against the job.
  - `Interview Questions` — role-specific questions from your resume + the job.
  - `Improve with Gemini` — per-bullet rewrites that never invent facts (missing numbers become `[X]%` placeholders).
- **Upload PDF / DOCX / TXT or paste text.** Files are processed **in memory** and never stored permanently.
- **Download Analysis Report** — print-friendly HTML report (Save as PDF from the print dialog).
- **Modern dark SaaS UI** — glass cards, gradients, Chart.js visualizations, fully responsive.

---

## Architecture

```
                 RESUME  +  JOB DESCRIPTION
                           │
                           ▼
              ┌─────────────────────────┐
              │  Rule-Based ATS Engine  │   ← score, health, keywords,
              │  (Flask, local, no AI)  │     sections, suggestions
              └────────────┬────────────┘
                           │
              ┌────────────┴────────────┐
              ▼                        ▼
         ATS Score                Missing Skills / Suggestions
              │                        │
              └────────────┬───────────┘
                           ▼
              ┌─────────────────────────┐
              │    Gemini AI Coach      │   ← optional enhancement:
              │   (backend only)        │     AI review, bullet rewrite,
              └────────────┬────────────┘     interview questions
                           ▼
                  AI Recommendations
```

Data flow: **Browser → Flask backend → (Gemini API) → Flask backend → Browser**. The Gemini API key never leaves the server.

---

## Technologies

| Layer | Stack |
|---|---|
| Frontend | HTML5, CSS3, Vanilla JS, Bootstrap 5 (CDN), Chart.js 4 (CDN), Font Awesome 6 (CDN) |
| Backend | Python 3.10+, Flask |
| AI | Official `google-genai` SDK (Gemini 3.6 Flash by default) |
| Libraries | `python-dotenv`, `PyMuPDF` (PDF text), `python-docx` (DOCX text) |
| Deployment | Backend: Render (gunicorn) · Frontend: Vercel (static) |

---

## Project Structure

```
resume-analyzer/
│
├── backend/                      # Deployed to Render
│   ├── app.py                    # Flask app: ATS engine + Gemini + API routes
│   ├── data/
│   │   └── skills_db.json        # Expandable categorized skill database
│   ├── requirements.txt          # Python dependencies (incl. gunicorn, flask-cors)
│
├── render.yaml                   # Render service config reference (paths relative to this folder;
│                                 #   Render only auto-detects blueprints from a repo ROOT)
│
├── frontend/                     # Deployed to Vercel (static site)
│   ├── index.html                # Single-page dashboard UI
│   ├── config.js                 # window.APP_CONFIG.API_BASE → Render backend URL
│   ├── vercel.json               # Static hosting config + security headers
│   ├── static/
│   │   ├── css/
│   │   │   └── style.css         # Design system / dark SaaS theme
│   │   └── js/
│   │       └── script.js         # Frontend logic, charts, AI calls
│   └── assets/                   # (optional) static assets
│
├── uploads/
│   └── .gitkeep                  # Kept for structure; files are processed in memory
│
├── .env                          # Your local secrets (gitignored)
├── .env.example                  # Template for environment variables
├── .gitignore
└── README.md
```

---

## How ATS Scoring Works

The score is **100% rule-based and explainable**. Every component is computed locally from your actual resume text and the job description.

| Component | Weight | How it is calculated |
|---|---|---|
| Skill Match | 50% | `matched skills / required skills × 100` |
| Resume Health | 20% | Length (20%) + Contact (30%) + Action verbs (25%) + Quantified results (25%) |
| Keyword Coverage | 15% | Weighted share of job-description keywords found in the resume |
| Sections | 10% | Detected sections / 9 expected sections × 100 |
| Impact Quality | 5% | Average of action-verb and quantified-results scores, minus a weak-phrase penalty |

**Example:** the job requires `Python, SQL, Machine Learning, Docker, AWS, Power BI` and your resume contains `Python, SQL, Machine Learning` → Skill Match = 3 / 6 × 100 = **50%**.

If the job description contains **no known skills**, the skill-match weight is redistributed to keyword coverage and a note is returned, so the score is never random.

Weights are configurable at the top of `backend/app.py` (`ATS_WEIGHTS`). Health thresholds are in `HEALTH_THRESHOLDS`.

---

## Skill Detection (whole-word matching)

Matching is **case-insensitive and whole-word** using regex look-arounds, not substring checks:

```python
(?<![a-z0-9])<skill>(?![a-z0-9])
```

This guarantees:

- `R` matches `R` / `R programming` but **never** `random`, `restaurant`, or `programming`.
- `C` matches `C programming` but **never** `C++` or `C#` (special patterns guard the `+` / `#`).
- `SQL` matches `SQL` but **never** `sqlite` (SQLite is its own skill).
- `Go` matches `Go` but **never** `Google`.
- Hyphenated/spaced variants are normalized: `machine-learning` ↔ `machine learning`, `Node.js` ↔ `node js`, `scikit-learn` ↔ `scikit learn`.

Each skill can have `aliases` in `data/skills_db.json` (e.g. `"Machine Learning": ["ml"]`, `"Generative AI": ["genai"]`). Add new skills to any category — no code changes needed.

---

## Resume Health Checks

- **Length** — < 200 words = too short, 200–1000 = good, > 1000 = too long (thresholds configurable).
- **Contact** — presence of email, phone, LinkedIn, GitHub. Only *whether* it exists is reported; nothing is displayed or stored.
- **Action Verbs** — counts strong verbs (Developed, Built, Led, Optimized…) and flags passive phrases like *"Responsible for developing…"* → suggests *"Developed…"*.
- **Quantified Achievements** — counts bullets containing measurable results (%, $, +, x, "by", users…). Few or none → "Add numbers to demonstrate impact."
- **Sections** — checklist for Summary, Objective, Education, Skills, Experience, Projects, Certifications, Achievements, Contact.

---

## Gemini AI Features

Gemini is an **optional enhancement layer** and is only called when you explicitly click a button:

1. **Get AI Review** — structured review: *What You're Doing Well*, *What Needs Improvement*, *Top 5 Recommendations*, *Suggested Resume Summary*, *Priority Skills to Highlight*.
2. **Improve with Gemini** — rewrites each resume bullet with a stronger, STAR-style action verb. It is **forbidden from inventing** experience, technologies, percentages, users, or revenue. Missing numbers become honest placeholders like `[X]%`.
3. **Interview Questions** — 8 questions grouped into *Role Fundamentals*, *Technical Depth*, *Behavioral*, derived from the job + your resume.

Every prompt includes the guardrail: *"Do not invent experience, skills, achievements, metrics, companies, technologies, or qualifications."* AI output is clearly separated from the rule-based score.

---

## Installation

Requires Python 3.10+.

```powershell
cd resume-analyzer
python -m venv venv
venv\Scripts\activate
pip install -r backend\requirements.txt
```

---

## Environment Variables

Create `.env` in the project root (a template already ships as `.env.example`):

```
GEMINI_API_KEY=your_actual_key
GEMINI_MODEL=gemini-3.6-flash
# Backups tried in order when the primary model is overloaded/rate-limited
GEMINI_FALLBACK_MODELS=gemini-3.5-flash,gemini-3.1-flash-lite
```

**Get a Gemini API key:**

1. Go to https://aistudio.google.com and sign in with a Google account.
2. Click **Get API key** → **Create API key** (a Google Cloud project is created for you).
3. Copy the key and paste it into `.env`.

The key is loaded server-side with `python-dotenv`. It is **never** sent to the browser, and `.env` is gitignored.

---

## Run Locally

**Important:** always use the virtual environment — running with the system Python will fail PDF/DOCX uploads because the extraction libraries are only installed in the venv.

```powershell
venv\Scripts\activate
python backend\app.py
```

Or, without activating:

```powershell
venv\Scripts\python.exe backend\app.py
```

Open http://localhost:5000

To run with a different port:

```powershell
$env:PORT = 8000; python backend\app.py
```

If the server prints `WARNING: Missing libraries: ...`, you are not using the venv — activate it and run `pip install -r requirements.txt`.

The rule-based analyzer works fully **without** a Gemini key. Only the AI Coach buttons show a "key not configured" message.

---

## Usage

1. **Upload** a PDF/DOCX/TXT resume, or switch to **paste** and paste the resume text.
2. **Paste** the complete job description.
3. Click **Analyze Resume** (enabled once both inputs are ready).
4. Review the **ATS score**, score breakdown, matched/missing skills, resume health, sections, keyword analysis, and prioritized suggestions.
5. Use the **AI Resume Coach**: *Get AI Review*, *Interview Questions*.
6. **Improve with Gemini** on individual bullet points.
7. **Download Analysis Report** for a printable version.

---

## Deployment (Render + Vercel)

The backend (Flask API) runs on **Render**; the frontend (static HTML/CSS/JS) is hosted on **Vercel**.

### 1. Push to GitHub

Create a GitHub repository and push the project (make sure `.env` is **not** committed — it is gitignored).

### 2. Deploy the backend on Render

1. Go to https://dashboard.render.com → **New** → **Web Service**.
2. Connect your GitHub repository.
3. Configure:
   - **Root Directory:** `backend`
   - **Runtime:** Python 3
   - **Build Command:** `pip install -r requirements.txt`
   - **Start Command:** `gunicorn app:app --workers 2 --threads 4 --timeout 120 --bind 0.0.0.0:$PORT`
4. Under **Environment Variables**, add:
   - `GEMINI_API_KEY` = your real key
   - `GEMINI_MODEL` = `gemini-3.6-flash`
   - `GEMINI_FALLBACK_MODELS` = `gemini-3.5-flash,gemini-3.1-flash-lite`
   - `CORS_ORIGINS` = `https://your-frontend.vercel.app` (comma-separate multiple origins; leave unset to allow all)
   - `FLASK_DEBUG` = `0`
5. Click **Deploy Web Service**. Render assigns a URL like `https://resume-analyzer-api.onrender.com`.
6. Verify: open `https://<your-render-url>/api/health` → should return `{"status": "ok"}`.

> Alternative: if `render.yaml` (Blueprint) is committed, choose **New → Blueprint** instead and Render pre-fills everything above; just paste `GEMINI_API_KEY`.

### 3. Deploy the frontend on Vercel

1. Edit `frontend/config.js` and set your backend URL:

   ```js
   window.APP_CONFIG = {
     API_BASE: "https://resume-analyzer-api.onrender.com"
   };
   ```

2. Commit and push.
3. Go to https://vercel.com → **Add New Project** → import the same repository.
4. Under **Root Directory**, select `frontend`. Vercel detects a static site (no build step needed).
5. **Deploy**. You get a URL like `https://your-project.vercel.app`.
6. Back in Render, set `CORS_ORIGINS` to that Vercel URL and redeploy so only your frontend can call the API.

### 4. Test end-to-end

1. Open the Vercel URL, upload/paste a resume + job description, click **Analyze Resume**.
2. Confirm the ATS score renders and the AI Coach buttons work.

Notes:
- The frontend talks to the API via `window.APP_CONFIG.API_BASE` in `config.js`; locally it is empty (same origin), in production it points at Render.
- CORS is enabled only for `/api/*` routes (`flask-cors`), controlled by `CORS_ORIGINS`.
- Uploaded files are read **into memory** — nothing is written to disk.
- The Gemini API key lives only in `.env` / Render environment variables — never in the frontend or GitHub.
- Free-tier Render services sleep after ~15 min of inactivity; the first request afterwards may take ~30–60 s (cold start).

---

## Security & Privacy

- Files are validated by type (`.pdf/.docx/.txt`) and size (5 MB), and processed in memory — **no permanent storage**.
- The Gemini API key lives only in `.env` / Render environment variables — never in HTML, CSS, JS, or GitHub.
- User-friendly errors for empty inputs, bad files, oversized uploads, and Gemini failures. No stack traces or internal info are exposed.
- Privacy notice shown on the page: *"Your resume is analyzed to provide feedback. Avoid uploading highly sensitive information you do not need to share."*
