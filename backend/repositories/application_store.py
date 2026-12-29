"""
SQLite store for the Job Hunter's state: jobs it found and the user's apply queue.

Analytical data stays in CSV; things that change per user need a real database so that:
  * a job the user queues is always one Job Hunter discovered itself,
  * the same role can never be queued or applied to twice (UNIQUE constraint),
  * the queue survives a reload and is worked through one job at a time.

Nothing personal is kept here: no resume text, no passwords, no form contents.
Job Hunter never fills in forms; the user does that on each job's own site.

The file lives in data/app_state/ (git-ignored). A new connection per call keeps
this safe across FastAPI's worker threads.
"""

from __future__ import annotations

import json
import sqlite3
from contextlib import contextmanager
from datetime import datetime, timezone

from core import config

SCHEMA = """
CREATE TABLE IF NOT EXISTS jobs (
    job_key      TEXT PRIMARY KEY,
    payload      TEXT NOT NULL,
    retrieved_at TEXT NOT NULL
);
CREATE TABLE IF NOT EXISTS applications (
    id            INTEGER PRIMARY KEY AUTOINCREMENT,
    profile_id    TEXT NOT NULL,
    job_key       TEXT NOT NULL,
    title         TEXT NOT NULL,
    company       TEXT NOT NULL,
    source_name   TEXT NOT NULL,
    application_url TEXT NOT NULL,
    status        TEXT NOT NULL,
    package_hash  TEXT NOT NULL,
    note          TEXT NOT NULL,
    created_at    TEXT NOT NULL,
    updated_at    TEXT NOT NULL,
    UNIQUE (profile_id, job_key)
);
-- Removed features: employer accounts (password checks) and drafted-note approvals.
-- Dropping the tables deletes anything they held.
DROP TABLE IF EXISTS employer_accounts;
DROP TABLE IF EXISTS approvals;
"""

# Application states: queued -> handed_off (site opened) -> applied, or cancelled.
# "prepared" is a state from an earlier version; it counts as inactive.
QUEUED, HANDED_OFF, APPLIED, CANCELLED, PREPARED = "queued", "handed_off", "applied", "cancelled", "prepared"
ACTIVE_STATES = (QUEUED, HANDED_OFF, APPLIED)  # states that stop a role being added again


def _now() -> str:
    # Microseconds keep the queue order exact when several jobs are added in one second.
    return datetime.now(timezone.utc).isoformat(timespec="microseconds")


class ApplicationStore:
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

    # ------------------------------------------------------------------ jobs
    def save_jobs(self, jobs: list[dict]) -> None:
        with self._connect() as con:
            con.executemany(
                "INSERT INTO jobs (job_key, payload, retrieved_at) VALUES (?, ?, ?) "
                "ON CONFLICT(job_key) DO UPDATE SET payload = excluded.payload, retrieved_at = excluded.retrieved_at",
                [(j["job_key"], json.dumps(j), j["retrieved_at"]) for j in jobs],
            )

    def get_job(self, job_key: str) -> dict | None:
        with self._connect() as con:
            row = con.execute("SELECT payload FROM jobs WHERE job_key = ?", (job_key,)).fetchone()
        return json.loads(row["payload"]) if row else None

    # ---------------------------------------------------------- applications
    def get_application(self, profile_id: str, job_key: str) -> dict | None:
        with self._connect() as con:
            row = con.execute(
                "SELECT * FROM applications WHERE profile_id = ? AND job_key = ?", (profile_id, job_key)
            ).fetchone()
        return dict(row) if row else None

    def list_applications(self, profile_id: str) -> list[dict]:
        """Active entries: the queue first (in order), then opened, then applied (newest first)."""
        marks = ",".join("?" * len(ACTIVE_STATES))
        with self._connect() as con:
            rows = con.execute(
                f"SELECT * FROM applications WHERE profile_id = ? AND status IN ({marks}) "
                "ORDER BY CASE status WHEN ? THEN 0 WHEN ? THEN 1 ELSE 2 END, "
                "CASE status WHEN ? THEN updated_at END ASC, updated_at DESC, id ASC",
                (profile_id, *ACTIVE_STATES, QUEUED, HANDED_OFF, QUEUED),
            ).fetchall()
        return [dict(r) for r in rows]

    def queue(self, profile_id: str) -> list[dict]:
        return [a for a in self.list_applications(profile_id) if a["status"] == QUEUED]

    def active_job_keys(self, profile_id: str) -> dict[str, str]:
        return {a["job_key"]: a["status"] for a in self.list_applications(profile_id)}

    def add_to_queue(self, profile_id: str, job: dict) -> bool:
        """Queue a job. A removed one can come back; an active one is never touched. True if queued."""
        now = _now()
        with self._connect() as con:
            cur = con.execute(
                "INSERT INTO applications (profile_id, job_key, title, company, source_name, application_url, "
                "status, package_hash, note, created_at, updated_at) VALUES (?,?,?,?,?,?,?,'','',?,?) "
                "ON CONFLICT(profile_id, job_key) DO UPDATE SET status = excluded.status, "
                "updated_at = excluded.updated_at, application_url = excluded.application_url "
                "WHERE applications.status IN (?, ?)",
                (profile_id, job["job_key"], job["title"], job["company"], job["source_name"],
                 job["application_url"], QUEUED, now, now, CANCELLED, PREPARED),
            )
            return cur.rowcount == 1

    def set_status(self, profile_id: str, job_key: str, status: str, only_from: tuple[str, ...]) -> bool:
        """Move to `status` only if the current status is one of `only_from`. Returns True if it moved."""
        marks = ",".join("?" * len(only_from))
        with self._connect() as con:
            cur = con.execute(
                f"UPDATE applications SET status = ?, updated_at = ? "
                f"WHERE profile_id = ? AND job_key = ? AND status IN ({marks})",
                (status, _now(), profile_id, job_key, *only_from),
            )
            return cur.rowcount == 1

    def move_to_back(self, profile_id: str, job_key: str) -> bool:
        """'Skip for now': the job stays queued, behind the others."""
        return self.set_status(profile_id, job_key, QUEUED, only_from=(QUEUED,))

    def delete_profile(self, profile_id: str) -> int:
        with self._connect() as con:
            return con.execute("DELETE FROM applications WHERE profile_id = ?", (profile_id,)).rowcount
