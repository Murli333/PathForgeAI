# PathForge backend

FastAPI service for resume parsing, skill-gap analysis, role matchmaking,
career resilience, and the Roadmap Agent.

## Run

```powershell
cd PathForgeAI\backend
..\..\career_env\Scripts\python.exe -m uvicorn main:app --reload
```

Interactive docs: http://127.0.0.1:8000/docs

Rebuild the data (already done; rerun in this order if `jobs_tech_master.csv` or
the skill extractor changes). Pre-rebuild versions are kept in `data/legacy_v1/`:

```powershell
..\..\career_env\Scripts\python.exe scripts\build_skill_graph.py       # job_skills, skill_demand, req_skill_graph
..\..\career_env\Scripts\python.exe scripts\build_example_outputs.py   # notebook-10 example: role_skill_priorities, learning_roadmap
..\..\career_env\Scripts\python.exe scripts\export_frontend_data.py    # refresh frontend/src/data/rawDatasets.json (data only)
```

`build_skill_graph.py` follows notebook 07's method with two corrections: the new
skill extractor (C vs C++, aliases such as AWS) and exact re-posts counted once
(614 copies of the same ad; 22 "roles" only reached 5 postings through re-posts).

## Test

```powershell
..\..\career_env\Scripts\python.exe -m pytest          # fast suite, no model, no LLM
..\..\career_env\Scripts\python.exe -m pytest -m slow  # also loads the embedding model
```

## Layout

| Folder | Responsibility |
|---|---|
| `core/` | config (paths, all formula weights), domain errors, cached dataset loading |
| `services/` | deterministic engines: skill extraction, resume parsing, gap analysis, roadmap, resilience, role matching, embeddings |
| `agents/` | `RoadmapAgent`: orchestrates the services and adds an optional, validated LLM explanation |
| `integrations/llm/` | provider adapter (Gemini); agents depend on the `LLMClient` protocol |
| `schemas/` | Pydantic request/response models (source for frontend TypeScript types) |
| `routers/` | HTTP only: validate, call one service/agent, return |
| `scripts/` | offline data builders |
| `tests/` | pytest suite (fake LLM, synthetic resumes) |

## Endpoints

| Method | Path | What it does |
|---|---|---|
| GET | `/health`, `/roles` | health, the roles in `req_skill_graph.csv` (113 after de-duplication) |
| POST | `/analyze` | skill gap for a target role (original contract + readiness fields) |
| POST | `/roadmap` | importance-ordered roadmap (original contract, unchanged) |
| POST | `/resilience` | per-skill demand, transferability, AI exposure, resilience |
| POST | `/roles/match` | rank roles by skill coverage (+ semantic similarity with resume text) |
| POST | `/resume/parse` | PDF/DOCX upload -> skills with evidence + feedback |
| POST | `/agents/roadmap` | Roadmap Agent from skills and/or pasted resume text |
| POST | `/agents/roadmap/upload` | Roadmap Agent from an uploaded resume |
| POST | `/agents/chat` | Career Copilot (tool-calling, grounded; `plain_language` for number-free answers) |
| GET | `/job-hunter/info` | Job Hunter: permissions, regions, steps, novelty, sources, limits |
| POST | `/job-hunter/find` | Search job boards by `region` (`india` default, `abroad`, `both`; needs `web_search`) plus job-site links |
| POST | `/job-hunter/queue` | Add marked jobs to the apply queue (needs `apply` and `confirmed: true`); refuses repeats |
| GET | `/job-hunter/queue` | The queue in order, the next job and the "Open this job's site?" question |
| POST | `/job-hunter/queue/open` | The user's yes to opening one job's site: records it, returns the URL (needs `apply`) |
| POST | `/job-hunter/queue/skip` | Move a queued job to the back |
| GET/POST | `/job-hunter/applications…` | Record: list, mark applied, remove, clear |
| POST | `/progress/profile` | Save a browser profile (skill names, evidence, learned skills, goal, stage); records what changed |
| POST | `/progress/activity` | The browser reports `resume_uploaded` or `assistant_asked` (the kind only) |
| GET | `/progress/{profile_id}` | Journey: skills learned, days in a row, this week, stage history, timeline |
| GET | `/progress/{profile_id}/activity` | Full activity record, newest first, with counts per category (`learning`, `jobs`, `assistant`) |
| DELETE | `/progress/{profile_id}` | "Start over and clear my data": profile, history and applications |

## Scoring (all weights in `core/config.py`)

- **Gap priority** (unchanged): `skill_demand_pct / 100 * requirement_weight` (Core 1.0, Common 0.75, Supporting 0.5, Rare 0.25).
- **Readiness / skill coverage**: sum of priority of skills you have / sum over all role skills.
- **Role match**: `0.6 * skill_coverage + 0.4 * semantic_similarity`. With a resume, skill coverage is
  evidence-weighted (`EVIDENCE_WEIGHTS`: demonstrated/certified 1.0, listed/mentioned 0.5, heuristic);
  `skill_coverage_pct` stays unweighted to agree with `/analyze`. (semantic only when resume text is given; otherwise coverage alone). Roles from fewer than 10 postings are excluded by default (`min_role_jobs`).
- **Resilience** (provisional): `100 * (0.40*D + 0.30*T + 0.30*(1 - E))`; `None` when AI exposure is pending.
- **Start here**: first step of the roadmap (highest priority in the earliest phase); `quick_wins` are other first-phase skills that 40%+ of postings request together with a skill you already have.

None of these are hiring probabilities. Market data is an April 2024 posting snapshot.

## Progress tracker

`repositories/progress_store.py` keeps each browser profile in the same SQLite file as the Job Hunter
(`data/app_state/pathforge.db`, git-ignored). The frontend sends the whole profile after each change;
the store compares it with the saved one and records plain events ("Learned Docker", "Set your goal").
Job Hunter adds its steps (searched, queued, opened, applied, removed) and the browser reports resume
uploads and assistant questions (the kind of event only). The Profile page shows this as an activity
history. Never stored: resume text or files, chat messages, names, contact details, passwords.

## Using it on a phone

The frontend is responsive and installable (manifest, icons, offline shell in `public/sw.js`, active
in production builds). On the same Wi-Fi, with your computer's local address in place of `<pc-ip>`:

```powershell
$env:FRONTEND_ORIGIN = "http://localhost:5173,http://<pc-ip>:5173"
uvicorn main:app --host 0.0.0.0 --port 8000   # backend, from this folder, same terminal
npm run dev:phone                             # frontend, from ../frontend
```

Open `http://<pc-ip>:5173` on the phone. The app calls the backend on the same host, port 8000.
Both commands make the servers reachable from your local network, so stop them when you are done.

## Job Hunter

A separate agent (`agents/job_hunter_agent.py`) that runs every tool through
`agents/harness.py`, a permission-checked tool runner with a call budget and a
trace. Permissions (`web_search`, `apply`) travel with every request and are
enforced in the backend, not just the UI.

- Sources by market (`integrations/job_sources/boards.py`, cached for an hour, only role names sent):
  - Company career pages (`integrations/job_sources/company_boards.py`): the public job-board APIs of
    39 employers hiring in India (Greenhouse, Lever, Ashby, SmartRecruiters). Boards are preloaded in the
    background at start-up (`WARMUP_JOB_BOARDS`) and cached for an hour; titles are matched with
    `title_matches` (so "BI Engineer" counts for "Business Intelligence Developer"), each job is tagged
    India or abroad from its location, and descriptions are fetched for the jobs shown. Add an employer
    with its platform and board name in `EMPLOYERS`.
  - India: Jobicy with `geo=india` (remote roles open to India); Adzuna India when `ADZUNA_APP_ID` and
    `ADZUNA_APP_KEY` are set.
  - Abroad: Jobicy worldwide and Arbeitnow.
  - Links only (no public API, scraping not allowed): LinkedIn, Naukri, Unstop, Indeed India, Foundit,
    Internshala, Wellfound; abroad: LinkedIn, Indeed, Google Jobs.
- Matching: `services/job_matching_service.py`, 0.70 x technical-skill coverage + 0.30 x title alignment; shown as a fit label.
- Apply queue: marked jobs are queued after an explicit yes. One at a time, the user agrees to open a
  job's own site and applies there themselves; the agent records queued -> opened -> applied.
  It never asks for passwords, never fills in or submits forms, and never writes application text.
- Record: SQLite at `data/app_state/pathforge.db` (git-ignored). A role can't be queued or applied to twice.
  Every step is also written to the user's activity history.

