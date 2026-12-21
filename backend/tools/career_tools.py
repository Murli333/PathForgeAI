"""
Tools the Career Copilot (chat agent) may call.

Each tool is a narrow, read-only function over the deterministic services.
The LLM only chooses which tool to call and with which arguments; it never
touches data directly. Arguments are validated here, results are compact
JSON-ready dicts, and every number the copilot may quote comes from them.
"""

from __future__ import annotations

import difflib
import json
from dataclasses import dataclass, field

from core import config, data_store
from core.exceptions import InvalidInputError, NotFoundError, PathForgeError
from integrations.llm.client import ToolSpec
from services import analysis_services, resilience_service, role_matching_service
from services.skill_extraction import normalise_skill, normalise_skill_list

MAX_LIST = 12


@dataclass
class ChatContext:
    """What the copilot knows about the user (sent by the frontend each turn)."""

    target_role: str | None = None
    current_skills: list[str] = field(default_factory=list)

    def skills(self) -> list[str]:
        return normalise_skill_list(self.current_skills)


class ToolError(PathForgeError):
    status_code = 400


# ---------------------------------------------------------------- helpers
def resolve_role(name: str | None, context: ChatContext) -> tuple[str, str | None]:
    """Map a free-text role name onto a dataset role. Returns (role, note)."""
    name = (name or context.target_role or "").strip()
    if not name:
        raise ToolError("No role given and the user has no target role set.")
    roles = data_store.list_roles()
    by_key = {data_store.normalise_text_key(r): r for r in roles}
    key = data_store.normalise_text_key(name)
    if key in by_key:
        return by_key[key], None
    contains = [r for r in roles if key in data_store.normalise_text_key(r)]
    close = contains or difflib.get_close_matches(name, roles, n=3, cutoff=0.55)
    if len(close) >= 1:
        return close[0], f"'{name}' interpreted as '{close[0]}'."
    raise ToolError(f"Role '{name}' is not in the dataset. Use search_roles to find the closest roles.")


def _round(value, digits=1):
    return None if value is None else round(float(value), digits)


# ---------------------------------------------------------------- tools
def get_skill_gap(context: ChatContext, role: str | None = None) -> dict:
    target, note = resolve_role(role, context)
    gap = analysis_services.analyze_skills(target, context.skills())
    return {
        "role": target,
        "note": note,
        "postings_analysed": gap["role_job_count"],
        "readiness_pct": gap["readiness_pct"],
        "core_skills_covered": f"{gap['core_matched_count']} of {gap['core_skill_count']}",
        "skills_matched": [m["skill"] for m in gap["matched_skills"]][:MAX_LIST],
        "top_missing": [
            {"skill": m["skill"], "level": m["requirement_level"], "share_of_postings_pct": m["role_demand_pct"]}
            for m in gap["missing_skills"][:MAX_LIST]
        ],
        "missing_count": gap["missing_skill_count"],
    }


def get_learning_roadmap(context: ChatContext, role: str | None = None, max_steps: int = 8) -> dict:
    from agents.roadmap_agent import RoadmapAgent  # local import: agents depend on tools, not the reverse

    target, note = resolve_role(role, context)
    if not context.skills():
        raise ToolError("The user has no skills on record yet; ask them to add skills or upload a resume.")
    max_steps = max(1, min(int(max_steps or 8), 15))
    plan = RoadmapAgent(llm=None, use_semantic=False).run(
        current_skills=context.skills(), target_role=target, max_skills=max_steps, top_roles=3, use_llm=False)
    return {
        "role": plan["target_role"],
        "note": note,
        "stage": plan["where_you_stand"]["stage"],
        "readiness_pct": plan["where_you_stand"]["readiness_pct"],
        "start_here": None if not plan["start_here"] else {
            "skill": plan["start_here"]["skill"], "why": plan["start_here"]["reason"],
            "why_plain": plan["start_here"]["plain_reason"]},
        "quick_wins": [q["skill"] for q in plan["quick_wins"]],
        "steps": [
            {"step": p["step"], "skill": p["skill"], "phase": p["phase"],
             "share_of_postings_pct": p["role_demand_pct"],
             "builds_on": p["builds_on"][0]["skill"] if p["builds_on"] else None}
            for p in plan["roadmap"]
        ],
        "strengths_needing_evidence": plan["strengths_needing_evidence"],
        "caveat": "Phases follow importance for the role, not verified prerequisites.",
    }


def get_role_requirements(context: ChatContext, role: str, top_n: int = 12) -> dict:
    target, note = resolve_role(role, context)
    _, df = analysis_services.get_role_requirements(target)
    top_n = max(1, min(int(top_n or 12), 25))
    df = df.sort_values("priority_score", ascending=False).head(top_n)
    mine = set(context.skills())
    return {
        "role": target,
        "note": note,
        "postings_analysed": int(df["role_job_count"].iloc[0]),
        "requirements": [
            {"skill": r.skill, "level": r.requirement_level,
             "share_of_postings_pct": round(float(r.skill_demand_pct), 1), "user_has_it": r.skill in mine}
            for r in df.itertuples()
        ],
    }


def compare_roles(context: ChatContext, role_a: str, role_b: str) -> dict:
    a, note_a = resolve_role(role_a, context)
    b, note_b = resolve_role(role_b, context)
    out = {"notes": [n for n in (note_a, note_b) if n]}
    sets = {}
    for role in (a, b):
        gap = analysis_services.analyze_skills(role, context.skills())
        _, df = analysis_services.get_role_requirements(role)
        sets[role] = set(df[df["requirement_level"].isin(["Core", "Common"])]["skill"])
        out[role] = {
            "postings_analysed": gap["role_job_count"],
            "your_readiness_pct": gap["readiness_pct"],
            "core_skills_covered": f"{gap['core_matched_count']} of {gap['core_skill_count']}",
            "top_missing": [m["skill"] for m in gap["missing_skills"][:6]],
        }
    out["shared_core_and_common_skills"] = sorted(sets[a] & sets[b])[:MAX_LIST]
    out[f"only_{a}"] = sorted(sets[a] - sets[b])[:8]
    out[f"only_{b}"] = sorted(sets[b] - sets[a])[:8]
    return out


def get_skill_insights(context: ChatContext, skills: list[str]) -> dict:
    if not skills:
        raise ToolError("Give at least one skill.")
    exposure = data_store.load_ai_exposure().set_index("skill")
    roles = data_store.load_role_skills()
    mine = set(context.skills())
    results = []
    for raw in list(skills)[:5]:
        skill = normalise_skill(raw)
        if not skill:
            continue
        r = resilience_service.skill_resilience(skill)
        core_roles = roles[(roles["skill"] == skill) & (roles["requirement_level"] == "Core")] \
            .sort_values("skill_demand_pct", ascending=False)["role"].head(5).tolist()
        item = {
            "skill": skill,
            "user_has_it": skill in mine,
            "in_dataset": r["in_dataset"],
            "share_of_all_tech_postings_pct": r["market_demand_pct"],
            "roles_requiring_it": r["role_count"],
            "transferability_pct": r["transferability_pct"],
            "core_skill_for_roles": core_roles,
            "ai_exposure": r["ai_exposure_classification"] or r["exposure_status"],
            "ai_exposure_score_0_to_1": r["ai_exposure_score"],
            "resilience_score": r["resilience_score"],
            "outlook_label": r["outlook_label"],
            "ai_label": r["ai_label"],
        }
        if skill in exposure.index:
            row = exposure.loc[skill]
            item["ai_exposure_summary"] = str(row["summary"])[:400]
            item["example_tasks"] = [
                {"task": t.get("task"), "classification": t.get("classification")} for t in row["task_list"][:4]
            ]
        results.append(item)
    return {"skills": results, "method": resilience_service.METHODOLOGY["formula"]}


def find_matching_roles(context: ChatContext, top_k: int = 5) -> dict:
    if not context.skills():
        raise ToolError("The user has no skills on record yet.")
    top_k = max(1, min(int(top_k or 5), 10))
    result = role_matching_service.match_roles(context.skills(), top_k=top_k, use_semantic=False)
    return {
        "based_on": "skill coverage of roles with 10+ unique postings",
        "roles": [
            {"role": r["role"], "fit_label": r["fit_label"], "match_score": r["match_score"], "core_covered": f"{r['core_matched_count']} of {r['core_skill_count']}",
             "missing_core": r["missing_core_skills"][:4]}
            for r in result["roles"]
        ],
    }


def search_roles(context: ChatContext, query: str) -> dict:
    key = data_store.normalise_text_key(query or "")
    roles = data_store.list_roles()
    hits = [r for r in roles if key and key in data_store.normalise_text_key(r)]
    hits += [r for r in difflib.get_close_matches(query or "", roles, n=5, cutoff=0.4) if r not in hits]
    return {"query": query, "roles": hits[:10], "total_roles": len(roles)}


# ---------------------------------------------------------------- registry
TOOL_FUNCTIONS = {
    "get_skill_gap": get_skill_gap,
    "get_learning_roadmap": get_learning_roadmap,
    "get_role_requirements": get_role_requirements,
    "compare_roles": compare_roles,
    "get_skill_insights": get_skill_insights,
    "find_matching_roles": find_matching_roles,
    "search_roles": search_roles,
}

_ROLE = {"type": "string", "description": "Job role name, e.g. 'Data Engineer'. Omit to use the user's target role."}

TOOL_SPECS = [
    ToolSpec("get_skill_gap",
             "The user's readiness for a role: matched skills, top missing skills, core coverage.",
             {"type": "object", "properties": {"role": _ROLE}}),
    ToolSpec("get_learning_roadmap",
             "Ordered learning plan for the user and a role: where to start, quick wins, next steps.",
             {"type": "object", "properties": {"role": _ROLE, "max_steps": {"type": "integer", "minimum": 1, "maximum": 15}}}),
    ToolSpec("get_role_requirements",
             "What a role's job postings ask for most, and which of those the user already has.",
             {"type": "object", "properties": {"role": {"type": "string"}, "top_n": {"type": "integer", "minimum": 1, "maximum": 25}},
              "required": ["role"]}),
    ToolSpec("compare_roles",
             "Compare two roles for this user: readiness for each, shared and distinct key skills.",
             {"type": "object", "properties": {"role_a": {"type": "string"}, "role_b": {"type": "string"}},
              "required": ["role_a", "role_b"]}),
    ToolSpec("get_skill_insights",
             "Facts about up to 5 skills: market demand, transferability, AI task exposure with example tasks, "
             "resilience score, roles where it is core.",
             {"type": "object", "properties": {"skills": {"type": "array", "items": {"type": "string"}, "maxItems": 5}},
              "required": ["skills"]}),
    ToolSpec("find_matching_roles",
             "Roles that best fit the user's current skills, ranked by skill coverage.",
             {"type": "object", "properties": {"top_k": {"type": "integer", "minimum": 1, "maximum": 10}}}),
    ToolSpec("search_roles",
             "Find role names in the dataset matching a phrase (use when a role name is unclear).",
             {"type": "object", "properties": {"query": {"type": "string"}}, "required": ["query"]}),
]


def execute_tool(context: ChatContext, name: str, args: dict) -> dict:
    """Run one tool safely. Errors become {'error': ...} so the model can recover."""
    fn = TOOL_FUNCTIONS.get(name)
    if fn is None:
        return {"error": f"Unknown tool '{name}'."}
    allowed = set(next(s for s in TOOL_SPECS if s.name == name).parameters.get("properties", {}))
    clean = {k: v for k, v in (args or {}).items() if k in allowed}
    try:
        result = fn(context, **clean)
    except (ToolError, NotFoundError, InvalidInputError) as exc:
        return {"error": exc.message}
    except TypeError as exc:
        return {"error": f"Bad arguments for {name}: {exc}"}
    # Round-trip through JSON so only plain data reaches the model.
    return json.loads(json.dumps(result, default=str))
