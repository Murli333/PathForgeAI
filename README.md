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
| **Job Hunter** | A separate agent that finds openings in India first (abroad on request) and keeps an apply queue, asking before every step (see below). |
| **Profile page** | Your record: progress at a glance, a full activity history (learning, job search, assistant) grouped by day, skills learned, every application, and "clear my data". |

The web app is responsive and installable: on a phone it uses a bottom tab bar and can be added
to the home screen.

### Job Hunter

1. **Choose:** you decide whether it may search the web and keep an apply queue, and where to look: **India** (the default), **India and abroad**, or **abroad only**. If you say no to both, you still get job-site links.
2. **Openings:** it searches public job APIs (only the role name is sent) and ranks openings against your skills.
   - **Company career pages:** real openings from 39 employers hiring in India (for example Razorpay, Paytm, Meesho, CRED, Freshworks, MongoDB, Okta, Zscaler, Databricks and Bosch), read from their public job boards on Greenhouse, Lever, Ashby and SmartRecruiters. Every job links to the company's own application page.
   - **India:** also remote roles open to India from Jobicy, and jobs located in India from Adzuna if you add a free key.
   - **Job sites:** one-tap searches on LinkedIn, Naukri, Unstop, Indeed India, Foundit, Internshala and Wellfound. These sites have no public job API, so Job Hunter only builds the link; it never fetches their pages.
   - **Abroad (on request):** Jobicy worldwide and Arbeitnow, plus LinkedIn, Indeed and Google Jobs links.
3. **Confirm:** you mark the jobs you want, and it asks once: **"Apply to these jobs?"** A yes adds them to your apply queue.
4. **Apply queue:** one job at a time, it asks **"Open the application page for this role?"** and opens that job's own site in a new tab. You fill in the application there yourself.
5. **Record:** you tell it when you've applied. It refuses a role you've already queued or applied for, then asks **"Start preparing for this role?"** and opens My plan.

Job Hunter never asks for a password, never creates accounts, never fills in or submits forms, and never sees what you type on a job site.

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
| `ADZUNA_APP_ID`, `ADZUNA_APP_KEY` | none | Optional free key from [developer.adzuna.com](https://developer.adzuna.com) for jobs located in India. |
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

## Putting it online

PathForge has two parts, hosted separately.

**Frontend (Netlify).** `netlify.toml` builds `frontend/` and publishes only `frontend/dist`.
Without a backend address the site still loads, and says that its analysis server isn't connected.

**Backend (any host that runs Python or Docker).** The `Dockerfile` at the repository root packages
`backend/` with `data/` and the embedding model. It needs about 2 GB of memory (PyTorch), so a free
Hugging Face Space (Docker, 16 GB) suits it better than small free tiers.

1. Deploy the backend from this repository (Hugging Face Spaces: create a Docker Space and push this repo;
   Render or Railway: create a web service from the repo, Docker runtime).
2. On the backend host, set:
   - `FRONTEND_ORIGIN` = `https://pathforgebymurli.netlify.app` (otherwise browsers block the requests);
   - `GEMINI_API_KEY` for the assistant (optional `ADZUNA_APP_ID`, `ADZUNA_APP_KEY`);
   - `PORT` if the host doesn't set it (Hugging Face Spaces: `7860`).
3. In Netlify, set `VITE_API_BASE_URL` to the backend's `https://` address and redeploy (the value is
   built into the app).

Saved progress lives in `data/app_state/pathforge.db`; on hosts without persistent storage it resets
when the backend restarts.

## Privacy and guardrails

- The resume file is read once and never stored, and resume text is never sent to the language model.
- Saved per browser: skill names, goal, progress, applications and an activity history (what you did and when). Never your resume file, your questions to the assistant, passwords, or anything you type on a job site.
- Job Hunter needs your permission for each ability, a clear yes before queueing, and asks again before opening each job's site. It never fills in forms or claims an application was sent.
- "Start over and clear my data" on the Profile page removes everything saved for your browser.

## Limitations

- Market data is from 2024 tech job postings. Live listings come from the employers and public APIs above; the job-site links cover the rest of the market.
- Fit and outlook labels compare skills; they are not a prediction of being hired.
- There is no Android APK yet: the web app can be added to a phone's home screen instead.
