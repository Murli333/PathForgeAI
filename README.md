# PathForge AI

**A career resilience assistant for people moving into tech roles.** Upload your resume and PathForge
shows where you stand, the one skill to learn next, the roles that fit you today, and live openings
you can apply for, all in plain words rather than scores.

Deterministic engines work out every number from real job-posting data. Language models only
explain those results, and every AI answer is checked so it can't invent figures.

---

## What it does

| Area | What the user gets |
|---|---|
| **Profile** (Home) | Resume upload (PDF or Word). Skills are extracted and grouped into those your work or projects prove and those that are only listed. Each skill gets an outlook tag and there are quick resume tips. |
| **My plan** | A stage (Foundation, Developing, Advancing, Job-ready), the must-have skills you already bring, and a learning path ordered by importance. Ticking off a skill moves the plan on. |
| **Roles** | Roles that fit your skills now, labelled Strong, Good or Possible fit, with what you have and what to learn for each. |
| **Ask** | A career assistant (Gemini, tool-calling) that answers from your own plan and the job data. |
| **Job Hunter** | A separate agent that finds live openings and helps you apply, asking before every step (see below). |
| **Profile page** | Your journey (skills learned, days in a row, stage history), every application, the employer accounts Job Hunter remembers, and "clear my data". |

The web app is responsive and installable: on a phone it uses a bottom tab bar and can be added
to the home screen.

### Job Hunter

1. **Choose:** you decide whether it may search the web and help you apply. If you say no, you still get ready-made search links.
2. **Openings:** it searches Jobicy and Arbeitnow (only the role name is sent) and ranks openings against your skills.
3. **Accounts:** for each employer you pick:
   - **No account (case 1):** you create one on the employer's site and choose the password there.
   - **Account (case 2):** that employer's password is checked against known data breaches in your browser, and only a 5-character piece of its hash is sent. You then sign in on their site.
   - It remembers whether you have an account and when the check passed. It never stores a password, username or email.
4. **Confirm:** "Are you sure you want to apply to these roles matched to your resume?" Your yes covers exactly what you saw and can be used once.
5. **Apply:** it opens the official page with a note built only from skills your resume shows, and records the application.
   - It never submits for you and never gets past a login or CAPTCHA.
   - It refuses a role you have already applied for.
   - It then asks **"Start preparing for this role?"** (case 3) and opens My plan.

---

## How it works

```
jobs_tech_master.csv ──► skill extraction ──► job_skills ──► skill_demand / req_skill_graph
 (job postings)          (taxonomy, aliases,    (one row per     (how often each role asks
                          evidence strength)     posting/skill)    for each skill)
                                                              │
resume ──► skills + evidence ─────────────────────────────────┤
                                                              ▼
                     role matching · readiness · roadmap · resilience · job matching
                                                              │
                              plain-language labels ◄─────────┘──► LLM explains (grounded)
```

The data comes from 6,520 tech job postings (5,638 unique with skills after removing re-posted
ads), covering 113 roles and 241 skills.

Main scores (all weights live in `backend/core/config.py`):

- **Role match:** 0.6 × evidence-weighted skill coverage + 0.4 × semantic similarity (MiniLM embeddings with a FAISS index).
- **Readiness:** sum of priorities of the role's skills you have ÷ sum of priorities of all the role's skills, where priority = demand × requirement weight.
- **Resilience:** 100 × (0.40 × demand + 0.30 × transferability + 0.30 × (1 − AI exposure)).
- **Job match:** 0.70 × technical-skill coverage + 0.30 × title alignment.

Every formula is explained with worked numbers in
[docs/PathForgeAI_Engineering_Guide.pdf](docs/PathForgeAI_Engineering_Guide.pdf).

---

## Tech stack

- **Backend:** Python 3.10, FastAPI, Pydantic v2, pandas, NumPy, sentence-transformers (`all-MiniLM-L6-v2`), FAISS, PyMuPDF, SQLite, Google Gen AI SDK (Gemini).
- **Frontend:** React 19, TypeScript, Vite, Tailwind CSS 4, lucide-react.
- **Data and research:** Jupyter notebooks (`notebooks/01` to `10`).

## Repository layout

```
PathForgeAI/
├── backend/        FastAPI app: agents, services, routers, schemas, tests (see backend/README.md)
├── frontend/       React app: pages, components, effects, API client
├── data/           job postings, skill graph and outputs; legacy_v1/ keeps pre-rebuild versions
├── docs/           engineering guide (PDF)
└── notebooks/      research pipeline: embeddings, FAISS, extraction, ATS, skill graph, AI exposure, resilience
```

---

## Getting started

### 1. Settings

Create a file called `.env` in the `PathForgeAI` folder. It must never be committed.

| Variable | Default | Purpose |
|---|---|---|
| `GEMINI_API_KEY` | none | Key for the Ask assistant and plan explanations. Without it, PathForge uses fixed templates. |
| `LLM_PROVIDER` | `gemini` | `none` turns the language model off. |
| `LLM_MODEL` | `gemini-3.1-flash-lite` | Gemini model name. |
| `FRONTEND_ORIGIN` | `http://localhost:5173,http://127.0.0.1:5173` | Browser origins allowed to call the API. |
| `DATA_DIR` | `data` | Where the datasets live. |
| `EMBEDDING_MODEL` | `sentence-transformers/all-MiniLM-L6-v2` | Model used for semantic matching. |
| `MAX_RESUME_SIZE_MB` | `5` | Largest resume upload accepted. |
| `WARMUP_MODELS` | `false` | Load the embedding model at start-up. |

### 2. Backend

```powershell
cd PathForgeAI\backend
python -m pip install -r requirements.txt
python -m uvicorn main:app --reload
```

The API docs are at http://127.0.0.1:8000/docs.

### 3. Frontend

```powershell
cd PathForgeAI\frontend
npm install
npm run dev
```

Open http://localhost:5173.

To try it on a phone on the same Wi-Fi, see "Using it on a phone" in
[backend/README.md](backend/README.md).

### Tests

```powershell
cd PathForgeAI\backend
python -m pytest -m "not slow"     # fast suite: no model download, no LLM calls
```

---

## Privacy and guardrails

- The resume file is read once and never stored, and resume text is never sent to the language model.
- Saved per browser: skill names, goal, progress, applications and which employers you have an account with. Never passwords.
- Job Hunter needs your permission for each ability, a clear yes before applying, and never claims an application was sent.
- "Start over and clear my data" on the Profile page removes everything saved for your browser.

## Limitations

- Market data is from 2024 tech job postings, and live openings come mostly from remote and European boards.
- Fit and outlook labels compare skills; they are not a prediction of being hired.
- There is no Android APK yet: the web app can be added to a phone's home screen instead.
