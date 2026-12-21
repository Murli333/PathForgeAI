"""
SQLite store for the Job Hunter's transactional state.

Analytical data stays in CSV; things that change per user (jobs found,
confirmations, applications) need a real database so that:
  * a job the agent prepares or applies to is always one it discovered itself,
  * a confirmation is tied to exact content and can be used once,
  * the same role can never be applied to twice (UNIQUE constraint),
  * Job Hunter remembers which employers the user has an account with, and when
    that account's password last passed the breach check. Never the password.

The file lives in data/app_state/ (git-ignored). No resume text is stored.
A new connection per call keeps this safe across FastAPI's worker threads.
"""

from __future__ import annotations

import json
import re
import sqlite3
import uuid
from contextlib import contextmanager
from datetime import datetime, timedelta, timezone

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
CREATE TABLE IF NOT EXISTS employer_accounts (
    profile_id   TEXT NOT NULL,
    employer_key TEXT NOT NULL,
    employer     TEXT NOT NULL,
    site         TEXT NOT NULL,
    has_account  INTEGER NOT NULL,
    check_result TEXT,
    checked_at   TEXT,
    updated_at   TEXT NOT NULL,
    PRIMARY KEY (profile_id, employer_key)
);
CREATE TABLE IF NOT EXISTS approvals (
    approval_id TEXT PRIMARY KEY,
    profile_id  TEXT NOT NULL,
    items       TEXT NOT NULL,
    created_at  TEXT NOT NULL,
    expires_at  TEXT NOT NULL,
    used        INTEGER NOT NULL DEFAULT 0
);
"""

# Application states (see README): prepared -> handed_off -> applied, or cancelled.
PREPARED, HANDED_OFF, APPLIED, CANCELLED = "prepared", "handed_off", "applied", "cancelled"
ACTIVE_STATES = (HANDED_OFF, APPLIED)  # states that block a second application


CHECK_RESULTS = ("passed", "compromised")


def _now() -> datetime:
    return datetime.now(timezone.utc)


def employer_key(name: str) -> str:
    """'Acme, Inc.' and 'acme inc' are the same employer."""
    return re.sub(r"[^a-z0-9]+", " ", name.lower()).strip()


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

    def list_applications(self, profile_id: str, include_inactive: bool = False) -> list[dict]:
        states = (PREPARED, HANDED_OFF, APPLIED, CANCELLED) if include_inactive else ACTIVE_STATES
        marks = ",".join("?" * len(states))
        with self._connect() as con:
            rows = con.execute(
                f"SELECT * FROM applications WHERE profile_id = ? AND status IN ({marks}) ORDER BY updated_at DESC",
                (profile_id, *states),
            ).fetchall()
        return [dict(r) for r in rows]

    def active_job_keys(self, profile_id: str) -> dict[str, str]:
        return {a["job_key"]: a["status"] for a in self.list_applications(profile_id)}

    def save_prepared(self, profile_id: str, job: dict, package_hash: str, note: str) -> None:
        """Create or refresh a draft. Never touches an application that is already active."""
        now = _now().isoformat(timespec="seconds")
        with self._connect() as con:
            con.execute(
                "INSERT INTO applications (profile_id, job_key, title, company, source_name, application_url, "
                "status, package_hash, note, created_at, updated_at) VALUES (?,?,?,?,?,?,?,?,?,?,?) "
                "ON CONFLICT(profile_id, job_key) DO UPDATE SET status = excluded.status, "
                "package_hash = excluded.package_hash, note = excluded.note, updated_at = excluded.updated_at "
                "WHERE applications.status IN (?, ?)",
                (profile_id, job["job_key"], job["title"], job["company"], job["source_name"],
                 job["application_url"], PREPARED, package_hash, note, now, now, PREPARED, CANCELLED),
            )

    def set_status(self, profile_id: str, job_key: str, status: str, only_from: tuple[str, ...]) -> bool:
        """Move to `status` only if the current status is one of `only_from`. Returns True if it moved."""
        marks = ",".join("?" * len(only_from))
        with self._connect() as con:
            cur = con.execute(
                f"UPDATE applications SET status = ?, updated_at = ? "
                f"WHERE profile_id = ? AND job_key = ? AND status IN ({marks})",
                (status, _now().isoformat(timespec="seconds"), profile_id, job_key, *only_from),
            )
            return cur.rowcount == 1

    def delete_profile(self, profile_id: str) -> int:
        with self._connect() as con:
            n = con.execute("DELETE FROM applications WHERE profile_id = ?", (profile_id,)).rowcount
            con.execute("DELETE FROM approvals WHERE profile_id = ?", (profile_id,))
            con.execute("DELETE FROM employer_accounts WHERE profile_id = ?", (profile_id,))
        return n

    # ------------------------------------------------------ employer accounts
    def get_account(self, profile_id: str, employer: str) -> dict | None:
        with self._connect() as con:
            row = con.execute(
                "SELECT * FROM employer_accounts WHERE profile_id = ? AND employer_key = ?",
                (profile_id, employer_key(employer)),
            ).fetchone()
        return dict(row) if row else None

    def list_accounts(self, profile_id: str) -> list[dict]:
        with self._connect() as con:
            rows = con.execute(
                "SELECT * FROM employer_accounts WHERE profile_id = ? ORDER BY updated_at DESC", (profile_id,)
            ).fetchall()
        return [dict(r) for r in rows]

    def save_account(self, profile_id: str, employer: str, site: str, has_account: bool,
                     check_result: str | None = None) -> dict:
        """
        Remember whether the user has an account with this employer. A new check result
        replaces the old one; without one, the last result is kept (for an existing account).
        Saying "no account" clears any result: there is no password to vouch for.
        """
        if check_result is not None and check_result not in CHECK_RESULTS:
            raise ValueError(f"Unknown check result: {check_result}")
        now = _now().isoformat(timespec="seconds")
        old = self.get_account(profile_id, employer)
        if not has_account:
            result, checked = None, None
        elif check_result is not None:
            result, checked = check_result, now
        elif old and old["has_account"]:
            result, checked = old["check_result"], old["checked_at"]
        else:
            result, checked = None, None
        with self._connect() as con:
            con.execute(
                "INSERT INTO employer_accounts (profile_id, employer_key, employer, site, has_account, check_result, "
                "checked_at, updated_at) VALUES (?,?,?,?,?,?,?,?) ON CONFLICT(profile_id, employer_key) DO UPDATE SET "
                "employer = excluded.employer, site = excluded.site, has_account = excluded.has_account, "
                "check_result = excluded.check_result, checked_at = excluded.checked_at, updated_at = excluded.updated_at",
                (profile_id, employer_key(employer), employer, site, int(has_account), result, checked, now),
            )
        return self.get_account(profile_id, employer)

    def forget_account(self, profile_id: str, employer: str) -> bool:
        with self._connect() as con:
            return con.execute(
                "DELETE FROM employer_accounts WHERE profile_id = ? AND employer_key = ?",
                (profile_id, employer_key(employer)),
            ).rowcount > 0

    # -------------------------------------------------------------- approvals
    def create_approval(self, profile_id: str, items: list[dict]) -> dict:
        approval_id = uuid.uuid4().hex
        now = _now()
        expires = now + timedelta(seconds=config.APPROVAL_TTL_SECONDS)
        with self._connect() as con:
            con.execute(
                "INSERT INTO approvals (approval_id, profile_id, items, created_at, expires_at) VALUES (?,?,?,?,?)",
                (approval_id, profile_id, json.dumps(items), now.isoformat(timespec="seconds"),
                 expires.isoformat(timespec="seconds")),
            )
        return {"approval_id": approval_id, "expires_at": expires.isoformat(timespec="seconds")}

    def consume_approval(self, profile_id: str, approval_id: str) -> list[dict] | None:
        """Return the approved items and mark the approval used; None if invalid, expired or already used."""
        with self._connect() as con:
            row = con.execute(
                "SELECT * FROM approvals WHERE approval_id = ? AND profile_id = ?", (approval_id, profile_id)
            ).fetchone()
            if not row or row["used"] or datetime.fromisoformat(row["expires_at"]) < _now():
                return None
            con.execute("UPDATE approvals SET used = 1 WHERE approval_id = ?", (approval_id,))
        return json.loads(row["items"])
