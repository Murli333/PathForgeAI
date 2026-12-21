"""
Roadmap Agent: turns a resume / skill list into "where you stand, where to
start, what to learn next, and which roles fit".

Design (why it is built this way):
  * The agent is an orchestrator over narrow, deterministic tools
    (role matching, gap analysis, resilience, job co-occurrence). Every number
    in the response comes from those tools, never from the LLM.
  * The LLM step is optional. It receives only the structured facts (skill
    names from our taxonomy, role names, scores), never the raw resume text,
    so instructions hidden in a resume cannot steer it. Its answer is checked:
    if it contains a number that is not in the facts, it is discarded and a
    deterministic template is used instead.
  * Each tool call is recorded in `trace` (name, status, duration) so the
    workflow is observable and debuggable.
"""

from __future__ import annotations

import json
import logging
import re
import time
from typing import Callable

import numpy as np

from core import config, data_store
from core.exceptions import InvalidInputError, PathForgeError, ServiceUnavailableError
from integrations.llm.client import LLMClient
from services import analysis_services, resilience_service, role_matching_service
from services.roadmap_services import ROADMAP_NOTE, phase_for_level
from services.skill_extraction import SKILL_TO_CATEGORY, display_skill, normalise_skill_list

logger = logging.getLogger("pathforge.agents.roadmap")

BUILDS_ON_MIN_SHARE = 0.20   # show "builds on X" only when X appears in >= 20% of postings asking for the skill
QUICK_WIN_MIN_SHARE = 0.40   # a "connected" next skill: strongly co-requested with something you have

SYSTEM_INSTRUCTION = """You are the PathForge roadmap explainer.
Explain a learning roadmap to a job seeker using ONLY the JSON facts provided.
Rules:
- Do not invent numbers, percentages, skills, courses, durations, salaries, companies or job availability.
- Only quote numbers exactly as they appear in the facts.
- Phases are ordered by how important skills are for the role, not by verified prerequisites; do not claim prerequisites.
- Readiness and match scores are coverage measures, not chances of being hired.
- Be encouraging, specific and brief: 150-250 words, plain text, British English.
Use these headings on their own lines: Where you stand / Start here / Next steps / Keep in mind"""


PLAIN_SYSTEM_INSTRUCTION = """You are the PathForge guide. In 3 short sentences (under 60 words), tell a job seeker
where they stand and what to do first, using ONLY the JSON facts. Warm and direct, second person, British English.
Use no digits, percentages or scores at all. Do not invent skills, courses, durations, salaries or job openings.
Plain text, no headings, no lists."""


class RoadmapAgent:
    def __init__(self, llm: LLMClient | None = None, use_semantic: bool = True):
        self.llm = llm
        self.use_semantic = use_semantic

    # ------------------------------------------------------------------ tools
    def _timed(self, trace: list, name: str, fn: Callable, *args, **kwargs):
        start = time.perf_counter()
        try:
            result = fn(*args, **kwargs)
            trace.append({"step": name, "status": "ok", "duration_ms": round((time.perf_counter() - start) * 1000, 1)})
            return result
        except PathForgeError as exc:
            trace.append({"step": name, "status": "failed", "detail": exc.message,
                          "duration_ms": round((time.perf_counter() - start) * 1000, 1)})
            raise

    @staticmethod
    def co_requested_with(skill: str, user_skills: list[str]) -> list[dict] | None:
        """
        Of the postings that ask for `skill`, the share that also ask for each
        of the user's technical skills (job_skills.csv). None if unavailable.
        """
        loaded = data_store.load_job_skill_matrix()
        if loaded is None:
            return None
        skills, matrix = loaded
        position = {s: i for i, s in enumerate(skills)}
        if skill not in position:
            return []
        has_skill = matrix[:, position[skill]].astype(bool)
        n = int(has_skill.sum())
        if n == 0:
            return []
        out = []
        for u in user_skills:
            if u in position and u != skill and SKILL_TO_CATEGORY.get(u) != "Soft Skills":
                both = int(matrix[has_skill, position[u]].sum())
                out.append({"skill": u, "share_pct": round(both / n * 100, 1), "postings": both})
        out.sort(key=lambda d: (-d["share_pct"], d["skill"]))
        return out[:3]

    # ------------------------------------------------------------- planning
    @staticmethod
    def readiness_stage(readiness_pct: float) -> dict:
        total = len(config.READINESS_STAGES)
        for position, (lower, stage, guidance) in enumerate(config.READINESS_STAGES):
            if readiness_pct >= lower or position == total - 1:
                # stage_index: 1 = Foundation ... 4 = Job-ready (for a simple progress display)
                return {"stage": stage, "guidance": guidance, "threshold_pct": lower,
                        "stage_index": total - position, "stage_count": total}

    def _plan_item(self, step: int, gap: dict, role_name: str, role_jobs: int, user_skills: list[str]) -> dict:
        skill = gap["skill"]
        res = resilience_service.skill_resilience(skill)
        builds_on = self.co_requested_with(skill, user_skills)
        connected = [b for b in (builds_on or []) if b["share_pct"] >= BUILDS_ON_MIN_SHARE * 100]

        reason = (
            f"{gap['requirement_level']} requirement: asked for in {gap['role_demand_pct']}% of "
            f"{role_name} postings ({role_jobs} postings analysed)."
        )
        if connected:
            top = connected[0]
            reason += (f" {top['share_pct']}% of postings asking for {skill} also ask for "
                       f"{top['skill']}, which you already have.")
        if res["ai_exposure_classification"]:
            reason += f" Typical tasks are classed as {res['ai_exposure_classification']}."

        level = gap["requirement_level"]
        plain_reason = f"{config.FREQUENCY_WORDS.get(level, 'A few')} {role_name} jobs ask for it."
        if connected:
            plain_reason += f" It often goes hand in hand with {display_skill(connected[0]['skill'])}, which you already know."

        return {
            "step": step,
            "skill": skill,
            "importance_label": config.IMPORTANCE_LABELS.get(level, "Rarely asked"),
            "plain_reason": plain_reason,
            "category": res["category"],
            "phase": phase_for_level(gap["requirement_level"]),
            "requirement_level": gap["requirement_level"],
            "role_demand_pct": gap["role_demand_pct"],
            "priority_score": gap["priority_score"],
            "market_demand_pct": res["market_demand_pct"],
            "transferability_pct": res["transferability_pct"],
            "roles_requiring_skill": res["role_count"],
            "ai_exposure_classification": res["ai_exposure_classification"],
            "ai_exposure_score": res["ai_exposure_score"],
            "exposure_status": res["exposure_status"],
            "resilience_score": res["resilience_score"],
            "builds_on": connected,
            "reason": reason,
            # Only filled when a real recommendation source exists.
            "estimated_duration": None,
            "learning_resources": [],
        }

    # ------------------------------------------------------------ narrative
    @staticmethod
    def _numbers(text: str) -> set[str]:
        return {n.rstrip(".").lstrip("0") or "0" for n in re.findall(r"\d+(?:\.\d+)?", text)}

    def _validate_narrative(self, narrative: str, facts: dict) -> bool:
        allowed = self._numbers(json.dumps(facts)) | {str(i) for i in range(1, 11)}
        # also allow whole-number roundings of decimals present in the facts
        for n in list(allowed):
            if "." in n:
                allowed.add(str(round(float(n))))
        unknown = self._numbers(narrative) - allowed
        if unknown:
            logger.info("Narrative rejected; unsupported numbers: %s", sorted(unknown)[:5])
            return False
        return True

    @staticmethod
    def _template_narrative(facts: dict) -> str:
        stand = facts["where_you_stand"]
        start = facts["start_here"]
        lines = [
            "Where you stand",
            f"For {facts['target_role']} you cover {stand['readiness_pct']}% of the role's weighted requirements "
            f"({stand['core_matched_count']} of {stand['core_skill_count']} core skills). Stage: {stand['stage']}. {stand['guidance']}",
            "",
            "Start here",
        ]
        if start:
            lines.append(f"{start['skill']}: {start['reason']}")
        else:
            lines.append("You already have every skill this role's postings ask for. Focus on portfolio evidence.")
        if facts["next_steps"]:
            lines += ["", "Next steps", ", ".join(s["skill"] for s in facts["next_steps"]) + "."]
        lines += ["", "Keep in mind",
                  "Phases follow how often each skill is required for the role, not verified prerequisites. "
                  "Scores come from an April 2024 job-posting snapshot."]
        return "\n".join(lines)

    @staticmethod
    def _plain_narrative(facts: dict) -> str:
        """Number-free summary for the at-a-glance UI."""
        stand, start = facts["where_you_stand"], facts["start_here"]
        core = {"all": "You already have every must-have skill.",
                "some": "You have some of the must-have skills.",
                "none": "The must-have skills are still ahead of you.",
                "none_required": ""}[stand["core_status"]]
        parts = [f"For {facts['target_role']}, you are at the {stand['stage']} stage. {core}".strip()]
        if start:
            parts.append(f"Start with {display_skill(start['skill'])}. {start['plain_reason']}")
        else:
            parts.append("You already cover the skills this role asks for. Build proof with projects.")
        if facts["next_steps"]:
            parts.append("After that: " + ", ".join(display_skill(s["skill"]) for s in facts["next_steps"][:4]) + ".")
        return "\n\n".join(parts)

    def _narrate(self, facts: dict, use_llm: bool, trace: list, plain: bool = False) -> tuple[str, str, str | None]:
        template = self._plain_narrative if plain else self._template_narrative
        if not use_llm:
            return template(facts), "template", "LLM disabled for this request."
        if self.llm is None:
            return template(facts), "template", "No LLM configured (set GEMINI_API_KEY)."
        if plain:
            return self._narrate_plain(facts, trace)
        prompt = "FACTS (JSON):\n" + json.dumps(facts, ensure_ascii=False, indent=1)
        start = time.perf_counter()
        try:
            text = self.llm.generate(SYSTEM_INSTRUCTION, prompt)
        except ServiceUnavailableError as exc:
            trace.append({"step": "llm_narrative", "status": "failed", "detail": exc.message,
                          "duration_ms": round((time.perf_counter() - start) * 1000, 1)})
            return self._template_narrative(facts), "template", f"LLM unavailable: {exc.message}"
        trace.append({"step": "llm_narrative", "status": "ok",
                      "duration_ms": round((time.perf_counter() - start) * 1000, 1)})
        if not self._validate_narrative(text, facts):
            return (self._template_narrative(facts), "template",
                    "LLM explanation discarded: it contained numbers not present in the analysis.")
        return text, getattr(self.llm, "name", "llm"), None

    def _narrate_plain(self, facts: dict, trace: list) -> tuple[str, str, str | None]:
        """LLM summary without any numbers: the facts it sees contain words only."""
        wordy = {
            "target_role": facts["target_role"],
            "stage": facts["where_you_stand"]["stage"],
            "must_have_skills": facts["where_you_stand"]["core_status"],
            "strengths": facts["strengths"],
            "start_here": facts["start_here"] and {k: facts["start_here"][k] for k in ("skill", "plain_reason")},
            "next_steps": [s["skill"] for s in facts["next_steps"][:4]],
            "best_fitting_roles": [r["role"] for r in facts["top_matching_roles"][:3]],
        }
        start = time.perf_counter()
        try:
            text = self.llm.generate(PLAIN_SYSTEM_INSTRUCTION, "FACTS (JSON):\n" + json.dumps(wordy, ensure_ascii=False))
        except ServiceUnavailableError as exc:
            trace.append({"step": "llm_narrative", "status": "failed", "detail": exc.message,
                          "duration_ms": round((time.perf_counter() - start) * 1000, 1)})
            return self._plain_narrative(facts), "template", f"LLM unavailable: {exc.message}"
        trace.append({"step": "llm_narrative", "status": "ok",
                      "duration_ms": round((time.perf_counter() - start) * 1000, 1)})
        text = text.replace("**", "").strip()
        if re.search(r"\d", text):
            return (self._plain_narrative(facts), "template",
                    "LLM explanation discarded: it contained numbers.")
        return text, getattr(self.llm, "name", "llm"), None

    # ------------------------------------------------------------------ run
    def run(
        self,
        current_skills: list[str] | None = None,
        target_role: str | None = None,
        resume_profile: dict | None = None,
        max_skills: int = 15,
        top_roles: int = 5,
        use_llm: bool = True,
        plain_language: bool = False,
    ) -> dict:
        trace: list[dict] = []

        # 1. Profile: resume skills (with evidence) + any skills typed by the user.
        evidence = {s["skill"]: s["evidence_strength"] for s in (resume_profile or {}).get("skills", [])}
        skills = normalise_skill_list(list(evidence) + list(current_skills or []))
        if not skills:
            raise InvalidInputError("Provide a resume or at least one skill.")
        resume_text = (resume_profile or {}).get("_text")

        # 2. Relevant roles (matchmaking).
        matches = self._timed(
            trace, "match_roles", role_matching_service.match_roles,
            skills, resume_text=resume_text, top_k=top_roles, use_semantic=self.use_semantic,
            skill_evidence=evidence or None,
        )

        # 3. Target role: the user's choice, otherwise the best match.
        if target_role and target_role.strip():
            role_source = "user"
        else:
            if not matches["roles"]:
                raise InvalidInputError("No roles could be matched; please choose a target role.")
            target_role = matches["roles"][0]["role"]
            role_source = "best_match"

        # 4. Skill gap for the target role.
        gap = self._timed(trace, "analyze_skill_gap", analysis_services.analyze_skills, target_role, skills)
        role_name = gap["target_role"]
        role_jobs = gap["role_job_count"]

        # 5. Ordered plan: requirement level first, then priority (same order as /roadmap).
        ordered_gaps = sorted(
            gap["missing_skills"],
            key=lambda g: (-config.REQUIREMENT_WEIGHTS.get(g["requirement_level"], config.DEFAULT_REQUIREMENT_WEIGHT),
                           -g["priority_score"]),
        )[:max_skills]
        cooc_available = data_store.load_job_skill_matrix() is not None
        plan = self._timed(
            trace, "build_plan",
            lambda: [self._plan_item(i, g, role_name, role_jobs, skills) for i, g in enumerate(ordered_gaps, start=1)],
        )

        phases: dict[str, list[str]] = {}
        for item in plan:
            phases.setdefault(item["phase"], []).append(item["skill"])

        # 6. Where to start.
        stage = self.readiness_stage(gap["readiness_pct"])
        if gap["core_skill_count"] and gap["core_matched_count"] == gap["core_skill_count"]:
            stage["guidance"] = ("You already have every must-have skill. Work through the often-asked skills "
                                 "next, and show your must-haves in projects.")
        start_here = plan[0] if plan else None
        first_phase = start_here["phase"] if start_here else None
        quick_wins = [
            {"skill": p["skill"], "builds_on": p["builds_on"][0]}
            for p in plan
            if p["phase"] == first_phase and p is not start_here and p["builds_on"]
            and p["builds_on"][0]["share_pct"] >= QUICK_WIN_MIN_SHARE * 100
        ][:3]

        strengths = [
            {**m, "evidence_strength": evidence.get(m["skill"], "self_reported")}
            for m in gap["matched_skills"]
            if m["requirement_level"] in ("Core", "Common")
        ]
        evidence_gaps = [s["skill"] for s in strengths if s["evidence_strength"] in ("listed", "mentioned")]

        # 7. Resilience of what the user already has.
        current_resilience = self._timed(trace, "profile_resilience", resilience_service.profile_resilience, skills)

        core_total, core_have = gap["core_skill_count"], gap["core_matched_count"]
        where_you_stand = {
            "core_status": ("none_required" if not core_total else "all" if core_have == core_total
                            else "some" if core_have else "none"),
            "readiness_pct": gap["readiness_pct"],
            "core_coverage_pct": gap["core_coverage_pct"],
            "core_matched_count": gap["core_matched_count"],
            "core_skill_count": gap["core_skill_count"],
            "matched_skill_count": gap["matched_skill_count"],
            "required_skill_count": gap["required_skill_count"],
            **stage,
        }

        # 8. Explanation (LLM optional, grounded in these facts only).
        facts = {
            "target_role": role_name,
            "target_role_source": role_source,
            "where_you_stand": where_you_stand,
            "strengths": [s["skill"] for s in strengths[:8]],
            "strengths_needing_evidence": evidence_gaps[:6],
            "start_here": None if not start_here else {
                k: start_here[k] for k in ("skill", "phase", "requirement_level", "role_demand_pct", "reason",
                                           "plain_reason")
            },
            "quick_wins": quick_wins,
            "next_steps": [{"skill": p["skill"], "phase": p["phase"], "role_demand_pct": p["role_demand_pct"]}
                           for p in plan[1:6]],
            "top_matching_roles": [{"role": r["role"], "match_score": r["match_score"]} for r in matches["roles"]],
        }
        narrative, narrative_source, narrative_note = self._narrate(facts, use_llm, trace, plain=plain_language)

        return {
            "target_role": role_name,
            "target_role_source": role_source,
            "profile_skills": skills,
            "where_you_stand": where_you_stand,
            "start_here": start_here,
            "quick_wins": quick_wins,
            "strengths": strengths,
            "strengths_needing_evidence": evidence_gaps,
            "roadmap_steps": len(plan),
            "roadmap": plan,
            "phases": [{"phase": p, "skills": s} for p, s in phases.items()],
            "relevant_roles": matches,
            "current_skill_resilience": current_resilience,
            "narrative": narrative,
            "narrative_source": narrative_source,
            "narrative_note": narrative_note,
            "trace": trace,
            "limitations": [
                ROADMAP_NOTE,
                "Market data is an April 2024 job-posting snapshot, not live demand.",
                "AI exposure is available for about 60 skills; others are marked pending.",
                *([] if cooc_available else
                  ["Skill co-occurrence data not built (run backend/scripts/build_skill_graph.py)."]),
            ],
        }
