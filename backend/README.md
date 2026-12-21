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

## Scoring (all weights in `core/config.py`)

- **Gap priority** (unchanged): `skill_demand_pct / 100 * requirement_weight` (Core 1.0, Common 0.75, Supporting 0.5, Rare 0.25).
- **Readiness / skill coverage**: sum of priority of skills you have / sum over all role skills.
- **Role match**: `0.6 * skill_coverage + 0.4 * semantic_similarity`. With a resume, skill coverage is
  evidence-weighted (`EVIDENCE_WEIGHTS`: demonstrated/certified 1.0, listed/mentioned 0.5, heuristic);
  `skill_coverage_pct` stays unweighted to agree with `/analyze`. (semantic only when resume text is given; otherwise coverage alone). Roles from fewer than 10 postings are excluded by default (`min_role_jobs`).
- **Resilience** (provisional): `100 * (0.40*D + 0.30*T + 0.30*(1 - E))`; `None` when AI exposure is pending.
- **Start here**: first step of the roadmap (highest priority in the earliest phase); `quick_wins` are other first-phase skills that 40%+ of postings request together with a skill you already have.

None of these are hiring probabilities. Market data is an April 2024 posting snapshot.
