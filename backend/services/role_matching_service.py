"""
Role matchmaking: rank the reliable roles (5+ unique postings) for a user's profile.

Two explainable signals:

1. skill_coverage (always available)
   For each role, the share of the role's total priority score that the user
   covers, where priority_score = (skill_demand_pct / 100) * requirement_weight
   (the same formula as /analyze and /roadmap, so the numbers agree).

2. semantic_similarity (only when resume text is supplied)
   Cosine similarity between the resume embedding and the role centroid (mean
   embedding of that role's postings in the FAISS index), clipped to [0, 1].
   It captures context the skill list misses (domain, seniority wording).

match_score = weighted mean of the available signals using
config.ROLE_MATCH_WEIGHTS; if semantic similarity is unavailable the weights
are renormalised over skill coverage alone and the response says so.

These are similarity/coverage scores, not probabilities of being hired.
"""

from __future__ import annotations

import logging

import numpy as np

from core import config, data_store
from core.exceptions import ServiceUnavailableError
from services.skill_extraction import normalise_skill, normalise_skill_list

logger = logging.getLogger("pathforge.role_matching")


def _role_rows():
    df = data_store.load_role_skills()
    return df.groupby("role", sort=True)


def score_skill_coverage(
    current_skills: set[str], min_role_jobs: int = 0, skill_weights: dict[str, float] | None = None
) -> list[dict]:
    """
    skill_weights: optional per-skill credit in [0, 1] (evidence weighting).
    Skills without an entry get full credit.
    """
    results = []
    for role, role_df in _role_rows():
        if int(role_df["role_job_count"].iloc[0]) < min_role_jobs:
            continue
        total = float(role_df["priority_score"].sum())
        matched_mask = role_df["skill"].isin(current_skills)
        coverage = float(role_df.loc[matched_mask, "priority_score"].sum()) / total if total else 0.0
        if skill_weights:
            credit = role_df["skill"].map(lambda s: skill_weights.get(s, 1.0)) * matched_mask
            weighted = float((role_df["priority_score"] * credit).sum()) / total if total else 0.0
        else:
            weighted = coverage

        core = role_df[role_df["requirement_level"] == "Core"]
        core_matched = int(core["skill"].isin(current_skills).sum())

        ordered = role_df.sort_values("priority_score", ascending=False)
        matched = ordered[ordered["skill"].isin(current_skills)]
        missing_core = ordered[(~ordered["skill"].isin(current_skills)) & (ordered["requirement_level"] == "Core")]

        results.append({
            "role": role,
            "skill_coverage": coverage,
            "evidence_weighted_coverage": weighted,
            "core_skill_count": len(core),
            "core_matched_count": core_matched,
            "matched_skills": matched["skill"].head(8).tolist(),
            "matched_skill_count": int(matched_mask.sum()),
            "required_skill_count": int(len(role_df)),
            "missing_core_skills": missing_core["skill"].head(5).tolist(),
            "role_job_count": int(role_df["role_job_count"].iloc[0]),
        })
    return results


def score_semantic(resume_text: str) -> dict[str, float]:
    from services import embedding_service

    centroids = embedding_service.get_role_centroids()
    resume_vec = embedding_service.embed_document(resume_text)
    roles = list(centroids)
    matrix = np.vstack([centroids[r] for r in roles])
    sims = matrix @ resume_vec
    return {role: float(max(0.0, min(1.0, s))) for role, s in zip(roles, sims)}


def role_fit_label(match_score: float, core_coverage_pct: float | None) -> str:
    """Words instead of a score. Roles without Core skills are judged on the score alone."""
    core = 100.0 if core_coverage_pct is None else core_coverage_pct
    for min_core, min_score, label in config.ROLE_FIT_RULES:
        if core >= min_core and match_score >= min_score:
            return label
    return config.ROLE_FIT_DEFAULT


def _explain(item: dict) -> list[str]:
    reasons = []
    if item["matched_skills"]:
        reasons.append(
            f"You have {item['matched_skill_count']} of the {item['required_skill_count']} skills seen in "
            f"{item['role']} postings, including {', '.join(item['matched_skills'][:4])}."
        )
    if item["evidence_weighted_coverage_pct"] < item["skill_coverage_pct"]:
        reasons.append(
            f"Some matching skills are only listed on your resume, so coverage counts as "
            f"{item['evidence_weighted_coverage_pct']}% instead of {item['skill_coverage_pct']}%."
        )
    if item["core_skill_count"]:
        reasons.append(f"Core requirements covered: {item['core_matched_count']} of {item['core_skill_count']}.")
    if item.get("semantic_similarity_pct") is not None:
        reasons.append(f"Resume text similarity to this role's postings: {item['semantic_similarity_pct']}%.")
    return reasons


def match_roles(
    current_skills: list[str],
    resume_text: str | None = None,
    top_k: int = 10,
    use_semantic: bool = True,
    min_role_jobs: int = config.LOW_SAMPLE_ROLE_JOBS,
    skill_evidence: dict[str, str] | None = None,
) -> dict:
    """
    min_role_jobs: roles built from fewer postings have only a handful of skills,
    which makes coverage look artificially high, so by default they are left out.
    Pass 5 (the dataset minimum) to include every role; those are flagged low_sample.

    skill_evidence: {skill: evidence_strength} from the resume parser. When given,
    the match score uses evidence-weighted coverage (config.EVIDENCE_WEIGHTS), so a
    skill that is only listed counts less than one shown in a project or job.
    skill_coverage_pct stays unweighted so it agrees with /analyze.
    """
    current = set(normalise_skill_list(current_skills))
    weights_by_skill: dict[str, float] = {}
    for raw_skill, strength in (skill_evidence or {}).items():
        canonical = normalise_skill(raw_skill)
        if canonical:
            weights_by_skill[canonical] = config.EVIDENCE_WEIGHTS.get(strength, 1.0)
    items = score_skill_coverage(current, min_role_jobs=min_role_jobs, skill_weights=weights_by_skill or None)

    semantic: dict[str, float] | None = None
    semantic_note = None
    if use_semantic and resume_text and resume_text.strip():
        try:
            semantic = score_semantic(resume_text)
        except ServiceUnavailableError as exc:
            semantic_note = f"Semantic similarity unavailable: {exc.message}"
            logger.warning(semantic_note)
    elif use_semantic:
        semantic_note = "Semantic similarity needs resume text; ranking uses skill coverage only."
    else:
        semantic_note = "Semantic similarity disabled for this request."

    w = config.ROLE_MATCH_WEIGHTS
    for item in items:
        sim = semantic.get(item["role"]) if semantic else None
        coverage = item["evidence_weighted_coverage"]
        if sim is None:
            score = coverage
        else:
            score = (w["skill_coverage"] * coverage + w["semantic_similarity"] * sim) / (
                w["skill_coverage"] + w["semantic_similarity"]
            )
        item["match_score"] = round(score * 100, 2)
        item["skill_coverage_pct"] = round(item.pop("skill_coverage") * 100, 2)
        item["evidence_weighted_coverage_pct"] = round(item.pop("evidence_weighted_coverage") * 100, 2)
        item["semantic_similarity_pct"] = None if sim is None else round(sim * 100, 2)
        item["core_coverage_pct"] = (
            round(item["core_matched_count"] / item["core_skill_count"] * 100, 2) if item["core_skill_count"] else None
        )
        item["fit_label"] = role_fit_label(item["match_score"], item["core_coverage_pct"])
        item["low_sample"] = item["role_job_count"] < config.LOW_SAMPLE_ROLE_JOBS
        item["match_reasons"] = _explain(item)

    # Stable ranking: score, then coverage, then role name.
    items.sort(key=lambda d: (-d["match_score"], -d["skill_coverage_pct"], d["role"]))
    ranked = [{"rank": i, **item} for i, item in enumerate(items[:top_k], start=1)]

    return {
        "current_skill_count": len(current),
        "roles_evaluated": len(items),
        "min_role_jobs": min_role_jobs,
        "semantic_used": semantic is not None,
        "evidence_weighting_used": bool(weights_by_skill),
        "evidence_weights": dict(config.EVIDENCE_WEIGHTS) if weights_by_skill else None,
        "weights": dict(w) if semantic is not None else {"skill_coverage": 1.0},
        "note": semantic_note,
        "roles": ranked,
        "caveat": (
            "Scores measure overlap with skills seen in an April 2024 job-posting snapshot "
            f"(roles with {max(min_role_jobs, 5)}+ postings). They are not hiring probabilities."
        ),
    }
