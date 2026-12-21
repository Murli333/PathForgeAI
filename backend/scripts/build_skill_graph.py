"""
Rebuild the role and demand datasets from jobs_tech_master.csv.

Writes three files to data/:
  job_skills.csv       skills found in each posting (job_id, title, skills)
  skill_demand.csv     share of postings asking for each skill
  req_skill_graph.csv  role -> skill requirements for roles with 5+ postings

The method is notebook 07's, step for step (same column, same "valid job"
rule, same percentages, same 5-posting minimum, same requirement-level
cut-offs, same file layout). Only the extractor changed: it is now
extract_skills_from_job_text, which
  * no longer counts 'c' inside 'c++' / 'c#' or 'go' inside 'go-to-market',
  * maps aliases ('AWS' -> 'amazon web services', 'k8s' -> 'kubernetes'),
  * only counts words like C, R, Go, Excel, Swift as skills in a list or
    with a qualifier ('C programming').

Exact re-posts (same description; same title + description for per-role
counts) are counted once. notebook 07 counted every copy, so one employer
posting the same ad in 30 cities could dominate a role.

The previous files are kept in data/legacy_v1/ for comparison.

Run from the backend folder:
    python scripts/build_skill_graph.py
"""

from __future__ import annotations

import re
import sys
import time
from collections import Counter, defaultdict
from pathlib import Path

import pandas as pd

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from core import config  # noqa: E402
from services.skill_extraction import SKILL_TAXONOMY, extract_skills_from_job_text  # noqa: E402

MIN_ROLE_JOBS = 5  # notebook 07


def requirement_level(pct: float) -> str:
    """Notebook 07 cut-offs on the share of a role's postings asking for the skill."""
    if pct >= 50:
        return "Core"
    if pct >= 20:
        return "Common"
    if pct >= 5:
        return "Supporting"
    return "Rare"


def normalise_description(text) -> str:
    return re.sub(r"\s+", " ", str(text).casefold()).strip()


def duplicate_flags(jobs: pd.DataFrame) -> tuple[pd.Series, pd.Series]:
    """
    Exact re-posts (the same ad published once per city, etc.).
      duplicate_text    - an earlier row has the same description (used for global statistics)
      duplicate_in_role - an earlier row has the same title AND description (used for per-role statistics)
    The first occurrence is always kept.
    """
    desc = jobs["description"].map(normalise_description)
    title = jobs["title"].astype(str).str.strip().str.casefold()
    empty = desc == "nan"
    return (desc.duplicated() & ~empty), (pd.DataFrame({"t": title, "d": desc}).duplicated() & ~empty)


def main(extract=extract_skills_from_job_text, dedupe: bool = True) -> None:
    start = time.time()
    jobs = pd.read_csv(config.JOBS_PATH, usecols=["job_id", "title", "description"])
    job_skills = [extract(t) for t in jobs["description"]]
    titles = jobs["title"].astype(str).str.strip()
    if dedupe:
        dup_text, dup_role = duplicate_flags(jobs)
    else:
        dup_text = dup_role = pd.Series(False, index=jobs.index)

    # One row per posting, aligned with jobs_tech_master.csv and the FAISS index.
    pd.DataFrame({
        "job_id": jobs["job_id"],
        "title": titles,
        "skills": ["|".join(s) for s in job_skills],
        "duplicate_text": dup_text,
        "duplicate_in_role": dup_role,
    }).to_csv(config.JOB_SKILLS_PATH, index=False)

    # Only postings with at least one skill count (notebook 07 "valid jobs").
    has_skills = pd.Series([bool(s) for s in job_skills], index=jobs.index)
    global_rows = jobs.index[has_skills & ~dup_text]
    role_rows = jobs.index[has_skills & ~dup_role]

    # --- skill_demand.csv
    frequency = Counter(skill for i in global_rows for skill in set(job_skills[i]))
    skill_demand = pd.DataFrame(frequency.items(), columns=["skill", "job_count"])
    skill_demand["demand_pct"] = skill_demand["job_count"] / len(global_rows) * 100
    skill_demand = skill_demand.sort_values("job_count", ascending=False).reset_index(drop=True)
    # notebook 07 built this map with plain assignment, so the last category wins
    skill_to_category = {s: c for c, skills in SKILL_TAXONOMY.items() for s in skills}
    skill_demand["category"] = skill_demand["skill"].map(skill_to_category)
    skill_demand.to_csv(config.SKILL_DEMAND_PATH)

    # --- req_skill_graph.csv
    role_job_counts: Counter = Counter()
    role_skill_counts: dict[str, Counter] = defaultdict(Counter)
    for i in role_rows:
        role_job_counts[titles[i]] += 1
        role_skill_counts[titles[i]].update(set(job_skills[i]))

    rows = [
        {"role": role, "skill": skill, "job_count": count,
         "role_job_count": role_job_counts[role],
         "skill_demand_pct": count / role_job_counts[role] * 100}
        for role, counts in role_skill_counts.items()
        for skill, count in counts.items()
    ]
    role_skill_df = (pd.DataFrame(rows)
                     .sort_values(["role", "skill_demand_pct"], ascending=[True, False])
                     .reset_index(drop=True))
    reliable = role_skill_df[role_skill_df["role_job_count"] >= MIN_ROLE_JOBS].copy()
    reliable["requirement_level"] = reliable["skill_demand_pct"].apply(requirement_level)
    reliable.to_csv(config.ROLE_SKILL_PATH)

    print(f"Postings: {len(jobs)}, with skills: {int(has_skills.sum())}, "
          f"re-posts removed: {int((has_skills & dup_text).sum())} (global) / {int((has_skills & dup_role).sum())} (per role)")
    print(f"skill_demand.csv: {len(skill_demand)} skills from {len(global_rows)} unique postings")
    print(f"req_skill_graph.csv: {reliable['role'].nunique()} roles, {len(reliable)} role-skill rows")
    print(f"Done in {time.time() - start:.1f}s")


if __name__ == "__main__":
    main()
