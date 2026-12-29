"""
SQLite store for each user's record: their plan progress and their activity.

The browser keeps a random profile id. Every time the profile changes, the
frontend sends the whole profile here; the store compares it with what it had
and records what happened as plain events ("learned Docker", "set a goal").
Job Hunter adds its own events (searched, queued, opened, applied), and the
app adds "uploaded a resume" and "asked the assistant". That history is the
Profile page's activity log and the Home page's journey tracker.

Stored: skill names, how each skill was shown (evidence), skills learned since,
the goal role, the plan stage, and what the user did and when. Never stored:
resume text, files, chat messages, names, contact details or passwords. Same
database file as the Job Hunter (data/app_state/, git-ignored); a new
connection per call keeps it thread-safe.
"""

from __future__ import annotations

import json
import sqlite3
from contextlib import contextmanager
from datetime import date, datetime, timedelta, timezone

from core import config
from services.skill_extraction import display_skill

SCHEMA = """
CREATE TABLE IF NOT EXISTS profiles (
    profile_id  TEXT PRIMARY KEY,
    skills      TEXT NOT NULL,
    evidence    TEXT NOT NULL,
    learned     TEXT NOT NULL,
    target_role TEXT,
    stage       TEXT,
    created_at  TEXT NOT NULL,
    updated_at  TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS progress_events (
    id         INTEGER PRIMARY KEY AUTOINCREMENT,
    profile_id TEXT NOT NULL,
    kind       TEXT NOT NULL,
    detail     TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_progress_profile ON progress_events (profile_id, created_at);
"""

# Event kinds, and the plain sentence each becomes on screen.
STARTED, SKILLS_ADDED, LEARNED, UNLEARNED, GOAL_SET, GOAL_CLEARED, STAGE = (
    "started", "skills_added", "learned", "unlearned", "goal_set", "goal_cleared", "stage",
)
RESUME_UPLOADED, ASSISTANT_ASKED = "resume_uploaded", "assistant_asked"
JOBS_SEARCHED, JOBS_QUEUED, JOB_OPENED, JOB_APPLIED, JOB_REMOVED = (
    "jobs_searched", "jobs_queued", "job_opened", "job_applied", "job_removed",
)
CATEGORIES = {
    "learning": {STARTED, SKILLS_ADDED, LEARNED, UNLEARNED, GOAL_SET, GOAL_CLEARED, STAGE, RESUME_UPLOADED},
    "jobs": {JOBS_SEARCHED, JOBS_QUEUED, JOB_OPENED, JOB_APPLIED, JOB_REMOVED},
    "assistant": {ASSISTANT_ASKED},
}
CLIENT_KINDS = {RESUME_UPLOADED, ASSISTANT_ASKED}  # the only kinds the browser may report itself
TIMELINE_LIMIT = 20
ACTIVITY_LIMIT = 200


def category_of(kind: str) -> str:
    return next((c for c, kinds in CATEGORIES.items() if kind in kinds), "learning")


def _now() -> datetime:
    return datetime.now(timezone.utc)


def _iso(dt: datetime) -> str:
    return dt.isoformat(timespec="seconds")


def _clean(items) -> list[str]:
    """Trimmed, de-duplicated, order kept (case-insensitive)."""
    seen, out = set(), []
    for item in items or []:
        text = str(item).strip()
        if text and text.lower() not in seen:
            seen.add(text.lower())
            out.append(text)
    return out


def _name(skill: str) -> str:
    """'power bi' -> 'Power BI'; the same display names the rest of the app uses."""
    return display_skill(skill.strip().lower())


def describe(kind: str, detail: str) -> str:
    """One plain sentence for a timeline entry."""
    if kind == STARTED:
        return "Started your PathForge plan"
    if kind == SKILLS_ADDED:
        return f"Added {detail}" if detail else "Added skills"
    if kind == LEARNED:
        return f"Learned {_name(detail)}"
    if kind == UNLEARNED:
        return f"Moved {_name(detail)} back to your plan"
    if kind == GOAL_SET:
        return f"Set your goal: {detail}"
    if kind == GOAL_CLEARED:
        return "Let PathForge suggest a goal"
    if kind == STAGE:
        return f"Reached the {detail} stage"
    if kind == RESUME_UPLOADED:
        return "Uploaded a resume"
    if kind == ASSISTANT_ASKED:
        return "Asked the career assistant a question"
    if kind == JOBS_SEARCHED:
        data = _load(detail)
        found = data.get("found", 0)
        return f"Searched for jobs {data.get('where', '')}".rstrip() + f": {found} opening{'s' if found != 1 else ''} found"
    if kind == JOBS_QUEUED:
        roles = _load(detail).get("roles", [])
        return f"Added {roles[0]} to your apply queue" if len(roles) == 1 else f"Added {len(roles)} jobs to your apply queue"
    if kind == JOB_OPENED:
        return f"Opened the application page: {detail}"
    if kind == JOB_APPLIED:
        return f"Applied: {detail}"
    if kind == JOB_REMOVED:
        return f"Removed from your queue: {detail}"
    return detail or kind


def _load(detail: str) -> dict:
    try:
        value = json.loads(detail or "{}")
        return value if isinstance(value, dict) else {}
    except ValueError:
        return {}


def _join(names: list[str], limit: int = 3) -> str:
    """'Python, SQL and 4 more' style summary for a batch of skills."""
    names = [_name(n) for n in names]
    if len(names) <= limit:
        return names[0] if len(names) == 1 else ", ".join(names[:-1]) + " and " + names[-1]
    return ", ".join(names[:limit]) + f" and {len(names) - limit} more"


class ProgressStore:
    def __init__(self, path=None):
        self.path = path or config.APP_DB_PATH
        self.path.parent.mkdir(parents=True, exist_ok=True)
        with self._connect() as con:
            con.executescript(SCHEMA)

    @contextmanager
    def _connect(self):
        con = sqlite3.connect(str(self.path), timeout=10)
        con.row_factory = sqlite3.Row
        try:
            yield con
            con.commit()
        finally:
            con.close()

    # ---------------------------------------------------------------- profile
    def get_profile(self, profile_id: str) -> dict | None:
        with self._connect() as con:
            row = con.execute("SELECT * FROM profiles WHERE profile_id = ?", (profile_id,)).fetchone()
        if row is None:
            return None
        return {
            "profile_id": row["profile_id"],
            "skills": json.loads(row["skills"]),
            "evidence": json.loads(row["evidence"]),
            "learned": json.loads(row["learned"]),
            "target_role": row["target_role"],
            "stage": row["stage"],
            "created_at": row["created_at"],
            "updated_at": row["updated_at"],
        }

    def save_profile(
        self,
        profile_id: str,
        skills: list[str],
        evidence: dict[str, str],
        learned: list[str],
        target_role: str | None,
        stage: str | None = None,
    ) -> list[dict]:
        """Upsert the profile and record what changed. Returns the new events."""
        skills, learned = _clean(skills), _clean(learned)
        target_role = (target_role or "").strip() or None
        stage = (stage or "").strip() or None
        evidence = {str(k).strip().lower(): str(v).strip() for k, v in (evidence or {}).items() if str(k).strip()}

        old = self.get_profile(profile_id)
        events: list[tuple[str, str]] = []
        if old is None:
            events.append((STARTED, ""))
            old_skills, old_learned, old_goal, old_stage = set(), set(), None, None
        else:
            old_skills = {s.lower() for s in old["skills"]}
            old_learned = {s.lower() for s in old["learned"]}
            old_goal, old_stage = old["target_role"], old["stage"]

        added = [s for s in skills if s.lower() not in old_skills]
        if added:
            events.append((SKILLS_ADDED, _join(added)))
        for skill in learned:
            if skill.lower() not in old_learned:
                events.append((LEARNED, skill))
        new_learned = {s.lower() for s in learned}
        for skill in (old["learned"] if old else []):
            if skill.lower() not in new_learned:
                events.append((UNLEARNED, skill))
        if target_role != old_goal:  # old_goal is None for a new profile, so a first goal counts too
            events.append((GOAL_SET, target_role) if target_role else (GOAL_CLEARED, ""))
        # A missing stage means "unchanged" (the plan may still be loading), not "cleared".
        if stage is None:
            stage = old_stage
        elif stage != old_stage:
            events.append((STAGE, stage))

        now = _iso(_now())
        with self._connect() as con:
            con.execute(
                """
                INSERT INTO profiles (profile_id, skills, evidence, learned, target_role, stage, created_at, updated_at)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?)
                ON CONFLICT(profile_id) DO UPDATE SET
                    skills = excluded.skills, evidence = excluded.evidence, learned = excluded.learned,
                    target_role = excluded.target_role, stage = excluded.stage, updated_at = excluded.updated_at
                """,
                (profile_id, json.dumps(skills), json.dumps(evidence), json.dumps(learned), target_role, stage, now, now),
            )
            con.executemany(
                "INSERT INTO progress_events (profile_id, kind, detail, created_at) VALUES (?, ?, ?, ?)",
                [(profile_id, kind, detail, now) for kind, detail in events],
            )
        return [{"kind": k, "text": describe(k, d), "at": now} for k, d in events]

    def log_event(self, profile_id: str, kind: str, detail: str | dict = "") -> dict:
        """Record one thing the user did (Job Hunter steps, resume uploads, assistant questions)."""
        if kind not in set().union(*CATEGORIES.values()):
            raise ValueError(f"Unknown activity kind: {kind}")
        text = json.dumps(detail) if isinstance(detail, dict) else str(detail)
        now = _iso(_now())
        with self._connect() as con:
            con.execute(
                "INSERT INTO progress_events (profile_id, kind, detail, created_at) VALUES (?, ?, ?, ?)",
                (profile_id, kind, text[:500], now),
            )
        return {"kind": kind, "category": category_of(kind), "text": describe(kind, text), "at": now}

    def activity(self, profile_id: str, category: str | None = None, limit: int = ACTIVITY_LIMIT) -> dict:
        """The user's full record, newest first, with a count per category."""
        with self._connect() as con:
            rows = con.execute(
                "SELECT kind, detail, created_at FROM progress_events WHERE profile_id = ? ORDER BY id DESC",
                (profile_id,),
            ).fetchall()
        counts = {c: 0 for c in CATEGORIES}
        events = []
        for r in rows:
            cat = category_of(r["kind"])
            counts[cat] += 1
            if (category is None or cat == category) and len(events) < limit:
                events.append({"kind": r["kind"], "category": cat, "text": describe(r["kind"], r["detail"]),
                               "at": r["created_at"]})
        return {"events": events, "counts": counts, "total": len(rows)}

    def delete_profile(self, profile_id: str) -> bool:
        with self._connect() as con:
            n = con.execute("DELETE FROM profiles WHERE profile_id = ?", (profile_id,)).rowcount
            con.execute("DELETE FROM progress_events WHERE profile_id = ?", (profile_id,))
        return n > 0

    # ---------------------------------------------------------------- journey
    def journey(self, profile_id: str, today: date | None = None) -> dict:
        """Everything the progress tracker shows, in plain terms."""
        profile = self.get_profile(profile_id)
        with self._connect() as con:
            rows = con.execute(
                "SELECT kind, detail, created_at FROM progress_events WHERE profile_id = ? ORDER BY id",
                (profile_id,),
            ).fetchall()

        today = today or _now().date()
        active_days = {datetime.fromisoformat(r["created_at"]).date() for r in rows}
        week = [
            {"day": (today - timedelta(days=offset)).isoformat(),
             "active": (today - timedelta(days=offset)) in active_days}
            for offset in range(6, -1, -1)
        ]

        # A streak counts back from today, or from yesterday if nothing happened yet today.
        streak, cursor = 0, today if today in active_days else today - timedelta(days=1)
        while cursor in active_days:
            streak += 1
            cursor -= timedelta(days=1)

        week_start = today - timedelta(days=6)
        learned_now = {s.lower() for s in (profile["learned"] if profile else [])}
        learned_this_week = {
            r["detail"].lower() for r in rows
            if r["kind"] == LEARNED and datetime.fromisoformat(r["created_at"]).date() >= week_start
        } & learned_now

        timeline = [
            {"kind": r["kind"], "category": category_of(r["kind"]), "text": describe(r["kind"], r["detail"]),
             "at": r["created_at"]}
            for r in reversed(rows[-TIMELINE_LIMIT:])
        ]
        stages = [{"stage": r["detail"], "at": r["created_at"]} for r in rows if r["kind"] == STAGE]

        return {
            "profile": profile,
            "started_at": profile["created_at"] if profile else None,
            "learned_count": len(learned_now),
            "learned_this_week": len(learned_this_week),
            "streak_days": streak,
            "week": week,
            "goal": profile["target_role"] if profile else None,
            "stage": profile["stage"] if profile else None,
            "stage_history": stages,
            "timeline": timeline,
        }
