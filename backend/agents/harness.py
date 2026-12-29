"""
Agent harness: the small runtime that runs an agent's tools safely.

An agent never calls a function directly. It asks the harness to run a
named tool, and the harness:
  1. checks the tool exists (no arbitrary code);
  2. checks the user granted the permission that tool needs. If not, the
     call is refused and recorded as "denied";
  3. enforces a budget on tool calls (no runaway loops);
  4. times the call and records it in a trace the UI can show.

Permissions come from the user, per request. The backend does not remember
them, so the user is asked again each session and can change their mind.
"""

from __future__ import annotations

import time
from dataclasses import dataclass
from enum import Enum
from typing import Any, Callable

from core.exceptions import InvalidInputError, PathForgeError, PermissionDeniedError


class Permission(str, Enum):
    WEB_SEARCH = "web_search"
    APPLY = "apply"


PERMISSION_INFO: dict[Permission, dict[str, str]] = {
    Permission.WEB_SEARCH: {
        "title": "Search the web for jobs",
        "allows": "Job Hunter looks up current openings on public job boards. Only the role name is sent, never your resume.",
        "if_denied": "You get ready-made search links for your roles instead.",
    },
    Permission.APPLY: {
        "title": "Keep an apply queue",
        "allows": "Job Hunter keeps a queue of the jobs you mark and opens each job's own site only when you say so. "
                  "You fill in every application yourself, and it remembers where you applied so you never apply twice.",
        "if_denied": "You get the job links only, and apply on your own.",
    },
}


@dataclass
class Tool:
    name: str
    description: str
    permission: Permission | None
    fn: Callable[..., Any]


class AgentHarness:
    def __init__(self, tools: list[Tool], granted: set[Permission], max_calls: int = 25):
        self._tools = {t.name: t for t in tools}
        self.granted = set(granted)
        self.max_calls = max_calls
        self.trace: list[dict] = []

    def allowed(self, permission: Permission) -> bool:
        return permission in self.granted

    def call(self, name: str, **kwargs) -> Any:
        tool = self._tools.get(name)
        if tool is None:
            raise InvalidInputError(f"Unknown tool: {name}")
        if len(self.trace) >= self.max_calls:
            raise InvalidInputError("Tool-call budget for this step is used up.")
        if tool.permission is not None and tool.permission not in self.granted:
            self.trace.append({"tool": name, "status": "denied", "permission": tool.permission.value, "duration_ms": 0.0})
            raise PermissionDeniedError(
                f"'{PERMISSION_INFO[tool.permission]['title']}' has not been allowed, so Job Hunter cannot do this."
            )
        start = time.perf_counter()
        try:
            result = tool.fn(**kwargs)
        except PathForgeError as exc:
            self.trace.append({"tool": name, "status": "failed", "detail": exc.message,
                               "duration_ms": round((time.perf_counter() - start) * 1000, 1)})
            raise
        self.trace.append({"tool": name, "status": "ok",
                           "duration_ms": round((time.perf_counter() - start) * 1000, 1)})
        return result


def parse_permissions(values: list[str] | None) -> set[Permission]:
    """Unknown permission names are ignored rather than trusted."""
    known = {p.value: p for p in Permission}
    return {known[v] for v in (values or []) if v in known}
