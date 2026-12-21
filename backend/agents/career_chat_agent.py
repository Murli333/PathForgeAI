"""
Career Copilot: a conversational career-guidance agent.

How a turn works:
  1. The frontend sends the new message, the recent conversation and the
     user's context (target role, skills). The backend keeps no chat state.
  2. The LLM reads the conversation and decides which PathForge tools to
     call (skill gap, roadmap, role requirements, comparisons, skill
     insights, role matching). Our code runs those tools and returns the
     results; the LLM may call more tools (bounded) and then answers.
  3. Grounding check: every number in the answer must appear in the tool
     results, the user's context or the conversation. If not, the model is
     asked once to rewrite using only tool numbers; if it still fails, a
     data-driven fallback answer is used.
  4. The model proposes three follow-up questions that fit the conversation.

Without an LLM (no key, provider error) the agent still answers from the
tools with a deterministic, question-aware fallback and says so.
"""

from __future__ import annotations

import json
import logging
import math
import re
import time

from core import data_store
from core.exceptions import ServiceUnavailableError
from integrations.llm.client import LLMClient
from services.skill_extraction import CANONICAL_SKILLS, SKILL_ALIASES, normalise_skill
from tools.career_tools import TOOL_SPECS, ChatContext, execute_tool, resolve_role

logger = logging.getLogger("pathforge.agents.chat")

MAX_TOOL_STEPS = 4
MAX_TOOL_CALLS = 8
CHAT_TEMPERATURE = 0.6  # a little variety in wording; numbers are grounded separately

SYSTEM_TEMPLATE = """You are PathForge Copilot, a friendly, sharp career coach for people moving into tech roles.

User context:
- Target role: {target_role}
- Skills on record: {skills}

How to work:
- Talk like a thoughtful mentor, not a report. Answer the actual question first, in your own words, then add the one or two facts that matter. Vary your phrasing; never reuse a fixed template.
- Use the tools whenever a question depends on data (readiness, gaps, roadmap, role requirements, comparisons, skill demand, AI exposure, which roles fit). Call several tools if needed. Do not ask permission to look something up; just do it.
- Every number you state must come from a tool result or the user's own messages. Never invent numbers, salaries, job openings, companies, course names or durations. If data is missing, say so plainly.
- Readiness and match scores measure overlap with skills in job postings (an April 2024 snapshot); they are not chances of being hired. Resilience = 100 x (0.40 x market demand + 0.30 x transferability + 0.30 x (1 - AI task exposure)), a provisional heuristic.
- Learning phases reflect importance for the role, not verified prerequisites.
- If the question is vague, give your best useful answer and ask one short clarifying question. If it is unrelated to careers, skills or jobs, say briefly that you focus on careers and offer a related angle.
- Keep it short: usually 60-160 words. Plain text only: no markdown bold, no headings, no tables. Short paragraphs; "- " bullets only for lists.
- Finish with one final line exactly in this form, three short questions the user might ask next, specific to this conversation:
FOLLOW_UPS: question one | question two | question three"""

PLAIN_RULE = """
- The user prefers plain words. Do NOT use digits, percentages or scores unless they explicitly ask for exact figures.
  Say most / many / some / a few jobs (requirement levels Core / Common / Supporting / Rare), and use the fit_label,
  outlook_label and ai_label words from tool results."""

REWRITE_SYSTEM = """You rewrite a career coach's draft answer so it only uses numbers present in the TOOL RESULTS or USER CONTEXT.
Remove or replace any other number. Keep the tone, meaning and length. Plain text, no markdown.
End with the same final FOLLOW_UPS line as the draft."""

FOLLOW_UPS_RE = re.compile(r"^\s*FOLLOW[_ ]?UPS?\s*:\s*(.+)$", re.I | re.M)
NUMBER_RE = re.compile(r"(?<![\w.])\d+(?:[.,]\d+)?")
# Numbers the copilot may use without a tool: formula weights, the data year, small counts.
ALWAYS_ALLOWED = {"0.40", "0.30", "0.4", "0.3", "100", "2024", "50", "20", "5", "0", "1"} | {str(i) for i in range(1, 11)}


def _numbers(text: str) -> set[str]:
    out = set()
    for raw in NUMBER_RE.findall(text):
        n = raw.replace(",", "")
        out.add(n)
        if "." in n:
            value = float(n)
            # honest roundings: 53.57 may be said as 54, "over 53" or "about 53.6"
            out.update({str(round(value)), str(math.floor(value)), str(math.ceil(value))})
            out.add(f"{float(n):.1f}".rstrip("0").rstrip("."))
            out.add(n.rstrip("0").rstrip("."))
    return out


def split_follow_ups(text: str) -> tuple[str, list[str]]:
    matches = list(FOLLOW_UPS_RE.finditer(text))
    if not matches:
        return text.strip(), []
    last = matches[-1]
    follow_ups = [q.strip(" -•\"'") for q in last.group(1).split("|") if q.strip(" -•\"'")]
    body = (text[:last.start()] + text[last.end():]).strip()
    return body, follow_ups[:3]


def clean_reply(text: str) -> str:
    text = text.replace("**", "").replace("__", "")
    text = re.sub(r"^\s*#{1,6}\s*", "", text, flags=re.M)
    text = re.sub(r"^\s*[*•]\s+", "- ", text, flags=re.M)
    return re.sub(r"\n{3,}", "\n\n", text).strip()


class CareerChatAgent:
    def __init__(self, llm: LLMClient | None = None):
        self.llm = llm

    # -------------------------------------------------------------- public
    def chat(self, message: str, history: list[dict], context: ChatContext, plain_language: bool = False) -> dict:
        self._plain = plain_language
        start = time.perf_counter()
        messages = [m for m in history[-12:] if m.get("content")] + [{"role": "user", "content": message}]
        tool_log: list[dict] = []
        tool_results: list[dict] = []

        def executor(name: str, args: dict):
            if len(tool_log) >= MAX_TOOL_CALLS:
                return {"error": "Tool-call limit reached for this turn; answer with what you have."}
            result = execute_tool(context, name, args)
            tool_log.append({"name": name, "args": args})
            tool_results.append({"tool": name, "result": result})
            return result

        if self.llm is None:
            return self._fallback(message, context, "No LLM configured (set GEMINI_API_KEY); answered from PathForge data.", start)

        system = SYSTEM_TEMPLATE.format(
            target_role=context.target_role or "not set",
            skills=", ".join(context.skills()) or "none yet",
        ) + (PLAIN_RULE if plain_language else "")
        try:
            run = self.llm.run_tools(system, messages, TOOL_SPECS, executor,
                                     max_steps=MAX_TOOL_STEPS, temperature=CHAT_TEMPERATURE)
        except ServiceUnavailableError as exc:
            return self._fallback(message, context, f"LLM unavailable ({exc.message}); answered from PathForge data.", start)

        allowed = self._allowed_numbers(context, messages, tool_results)
        text, note = run.text, None
        unsupported = self._unsupported(text, allowed)
        if unsupported:
            logger.info("Copilot draft had unsupported numbers %s; rewriting.", sorted(unsupported)[:5])
            try:
                text = self.llm.generate(REWRITE_SYSTEM, json.dumps({
                    "draft": text, "unsupported_numbers": sorted(unsupported),
                    "user_context": {"target_role": context.target_role, "skills": context.skills()},
                    "tool_results": tool_results,
                }, default=str))
                note = "Answer rewritten to remove numbers that were not in PathForge data."
            except ServiceUnavailableError:
                text = ""
            if not text or self._unsupported(text, allowed):
                return self._fallback(message, context,
                                      "The AI answer contained numbers not found in PathForge data, so a data-only answer is shown.",
                                      start, tool_log)

        body, follow_ups = split_follow_ups(text)
        return {
            "reply": clean_reply(body),
            "follow_ups": follow_ups or self._default_follow_ups(context),
            "tool_calls": run.calls or [{**c, "status": "ok", "duration_ms": None} for c in tool_log],
            "source": getattr(self.llm, "name", "llm"),
            "note": note,
            "duration_ms": round((time.perf_counter() - start) * 1000, 1),
        }

    # ----------------------------------------------------------- grounding
    @staticmethod
    def _allowed_numbers(context: ChatContext, messages: list[dict], tool_results: list[dict]) -> set[str]:
        allowed = set(ALWAYS_ALLOWED)
        allowed |= _numbers(json.dumps(tool_results, default=str))
        allowed |= _numbers(" ".join(m["content"] for m in messages))
        allowed |= _numbers(" ".join(context.skills()) + " " + (context.target_role or ""))
        return allowed

    @staticmethod
    def _unsupported(text: str, allowed: set[str]) -> set[str]:
        body, _ = split_follow_ups(text)
        return {n for n in NUMBER_RE.findall(body) if n.replace(",", "") not in allowed}

    # ------------------------------------------------------------ fallback
    @staticmethod
    def _mentioned_skills(text: str) -> list[str]:
        lowered = f" {text.casefold()} "
        found = []
        for term in sorted(CANONICAL_SKILLS | set(k for k, v in SKILL_ALIASES.items() if v), key=len, reverse=True):
            if len(term) > 2 and re.search(rf"(?<![\w.+#]){re.escape(term)}(?![\w+#])", lowered):
                skill = normalise_skill(term)
                if skill and skill not in found:
                    found.append(skill)
        return found[:3]

    @staticmethod
    def _mentioned_roles(text: str) -> list[str]:
        lowered = data_store.normalise_text_key(text)
        roles = sorted(data_store.list_roles(), key=len, reverse=True)
        found = []
        for role in roles:
            key = data_store.normalise_text_key(role)
            if re.search(rf"(?<!\w){re.escape(key)}(?!\w)", lowered) and not any(key in f.casefold() for f in found):
                found.append(role)
        return found[:2]

    def _fallback(self, message: str, context: ChatContext, note: str, start: float, tool_log=None) -> dict:
        """Question-aware answer built only from tool results (no LLM)."""
        lower = message.casefold()
        log = list(tool_log or [])
        plain = getattr(self, "_plain", False)

        def call(name, **args):
            log.append({"name": name, "args": args})
            return execute_tool(context, name, args)

        skills = self._mentioned_skills(message)
        roles = self._mentioned_roles(message)
        other = [r for r in roles if data_store.normalise_text_key(r) != data_store.normalise_text_key(context.target_role or "")]
        if other and (context.target_role or len(roles) >= 2):
            a = context.target_role if context.target_role else roles[0]
            b = other[0] if other[0] != a else other[1]
            data = call("compare_roles", role_a=a, role_b=b)
            if "error" in data:
                reply = data["error"]
            else:
                names = [k for k in data if isinstance(data[k], dict)]
                lines = [f"- {n}: readiness {data[n]['your_readiness_pct']}%, core covered {data[n]['core_skills_covered']}, "
                         f"top gaps {', '.join(data[n]['top_missing'][:3])}" for n in names]
                easier = max(names, key=lambda n: data[n]["your_readiness_pct"])
                if plain:
                    lines = [f"- {n}: still to learn {', '.join(data[n]['top_missing'][:3])}" for n in names]
                reply = (f"Based on skill coverage, {easier} is the closer fit right now:\n" + "\n".join(lines)
                         + f"\nShared key skills: {', '.join(data['shared_core_and_common_skills'][:6]) or 'few'}.")
        elif skills:
            data = call("get_skill_insights", skills=skills)
            lines = []
            for s in data.get("skills", []):
                if not s.get("in_dataset"):
                    lines.append(f"{s['skill']}: not in the PathForge job dataset.")
                    continue
                part = (f"{s['skill']}: asked for in {s['share_of_all_tech_postings_pct']}% of tech postings and in "
                        f"{s['roles_requiring_it']} roles; AI exposure: {s['ai_exposure']}.")
                if s.get("resilience_score") is not None:
                    part += f" Resilience score {s['resilience_score']}."
                if plain:
                    part = f"{s['skill']}: {s.get('outlook_label') or 'not rated yet'}. " + (s.get("ai_label") or "AI effect not rated yet") + "."
                lines.append(part + (" You already have it." if s["user_has_it"] else ""))
            reply = "\n".join(lines)
        elif any(w in lower for w in ("start", "first", "learn", "roadmap", "next", "plan")):
            data = call("get_learning_roadmap")
            if "error" in data:
                reply = data["error"]
            elif data["start_here"]:
                reply = (f"For {data['role']} you are at the {data['stage']} stage ({data['readiness_pct']}% readiness). "
                         f"Start with {data['start_here']['skill']}: {data['start_here']['why']}\n"
                         f"After that: {', '.join(s['skill'] for s in data['steps'][1:5])}.")
                if plain:
                    reply = (f"For {data['role']} you are at the {data['stage']} stage. "
                             f"Start with {data['start_here']['skill']}. {data['start_here']['why_plain']}\n"
                             f"After that: {', '.join(s['skill'] for s in data['steps'][1:5])}.")
            else:
                reply = f"You already cover every skill seen in {data['role']} postings."
        elif any(w in lower for w in ("fit", "match", "suit", "which role", "roles for me", "switch")):
            data = call("find_matching_roles")
            reply = data.get("error") or "Roles that best fit your skills:\n" + "\n".join(
                (f"- {r['role']}: {r['fit_label']}" if plain else
                 f"- {r['role']}: match {r['match_score']}, core covered {r['core_covered']}") for r in data["roles"])
        else:
            data = call("get_skill_gap")
            reply = data.get("error") or (
                f"For {data['role']} you cover {data['readiness_pct']}% of the weighted requirements "
                f"({data['core_skills_covered']} core skills). Biggest gaps: "
                + ", ".join(m["skill"] for m in data["top_missing"][:5]) + ".")
            if plain and "error" not in data:
                reply = (f"For {data['role']}, the biggest gaps are: "
                         + ", ".join(m["skill"] for m in data["top_missing"][:5]) + ".")
        return {
            "reply": reply,
            "follow_ups": self._default_follow_ups(context),
            "tool_calls": [{**c, "status": "ok", "duration_ms": None} for c in log],
            "source": "fallback",
            "note": note,
            "duration_ms": round((time.perf_counter() - start) * 1000, 1),
        }

    @staticmethod
    def _default_follow_ups(context: ChatContext) -> list[str]:
        role = context.target_role or "my target role"
        try:
            role = resolve_role(context.target_role, context)[0]
        except Exception:
            pass
        return [
            f"Where should I start for {role}?",
            "Which roles fit my current skills best?",
            "How exposed to AI are the skills I'm missing?",
        ]
