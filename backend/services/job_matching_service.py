"""
Match live job postings to a user's skills (deterministic, explainable).

For each posting:
  skill_coverage  = technical skills in the posting that the user has
                    / technical skills in the posting
  title_alignment = words of the target role found in the posting title
                    / words of the target role
  score           = 0.70 * skill_coverage + 0.30 * title_alignment
                    (for scoring, a posting naming fewer than 3 skills is treated as
                     naming 3, so "1 of 1" cannot look like a perfect match)

Soft skills are left out of coverage: almost every posting lists
"communication", and a resume rarely proves it, so counting them would
punish everyone equally. A posting with no recognisable technical skills
gets no score ("Not enough detail") rather than a free 100%.

The score orders the list; the UI shows the fit label, not the number.
It is an overlap measure, not a chance of getting the job.
"""

from __future__ import annotations

from core import config
from integrations.job_sources.base import JobPosting
from integrations.job_sources.boards import query_tokens
from services.skill_extraction import SKILL_TO_CATEGORY, extract_skills_from_job_text, normalise_skill_list


def fit_label(score: float | None) -> str:
    if score is None:
        return "Not enough detail"
    for threshold, label in config.JOB_FIT_BANDS:
        if score >= threshold:
            return label
    return config.JOB_FIT_BANDS[-1][1]


def title_alignment(title: str, target_role: str | None) -> float:
    role_tokens = query_tokens(target_role or "")
    if not role_tokens:
        return 0.0
    title_tokens = set(query_tokens(title))
    return sum(1 for t in role_tokens if t in title_tokens) / len(role_tokens)


def match_job(job: JobPosting, user_skills: set[str], target_role: str | None) -> dict:
    job_skills = [
        s for s in extract_skills_from_job_text(job.description)
        if SKILL_TO_CATEGORY.get(s) != "Soft Skills"
    ]
    matched = [s for s in job_skills if s in user_skills]
    missing = [s for s in job_skills if s not in user_skills]
    alignment = title_alignment(job.title, target_role)

    if job_skills:
        coverage = len(matched) / len(job_skills)
        # thin postings (one or two skills named) cannot earn full coverage
        cautious = len(matched) / max(len(job_skills), config.JOB_MIN_SKILLS_FOR_FULL_COVERAGE)
        w = config.JOB_MATCH_WEIGHTS
        score = w["skill_coverage"] * cautious + w["title_alignment"] * alignment
    else:
        coverage, score = None, None

    reasons = []
    if matched:
        reasons.append("Asks for skills you have: " + ", ".join(matched[:5]) + ".")
    if missing:
        reasons.append("Also asks for: " + ", ".join(missing[:4]) + ".")
    if not job_skills:
        reasons.append("The posting does not name specific technical skills.")
    if alignment >= 0.99 and target_role:
        reasons.append(f"The title matches your target role, {target_role}.")

    return {
        "fit_label": fit_label(score),
        "match_score": None if score is None else round(score * 100, 1),
        "skill_coverage_pct": None if coverage is None else round(coverage * 100, 1),
        "title_alignment_pct": round(alignment * 100, 1),
        "matched_skills": matched,
        "missing_skills": missing[:8],
        "reasons": reasons,
    }


def rank_jobs(jobs: list[JobPosting], current_skills: list[str], target_role: str | None) -> list[dict]:
    """Best match first; unscored postings last; newer postings break ties."""
    skills = set(normalise_skill_list(current_skills))
    ranked = []
    for job in jobs:
        ranked.append({"job": job, "match": match_job(job, skills, target_role)})
    ranked.sort(key=lambda r: (
        r["match"]["match_score"] is None,
        -(r["match"]["match_score"] or 0),
        -(_timestamp(r["job"].posted_at)),
        r["job"].job_key,
    ))
    return ranked


def _timestamp(iso: str | None) -> float:
    from datetime import datetime

    if not iso:
        return 0.0
    try:
        return datetime.fromisoformat(iso.replace("Z", "+00:00")).timestamp()
    except ValueError:
        return 0.0
