"""
Provider-independent job search.

Every job board has its own response format. Each adapter turns its board's
response into the same JobPosting shape, so the rest of the backend
(matching, the Job Hunter agent, the UI) never cares where a job came from.

Rules every adapter follows:
  * official public APIs only (no scraping), with a timeout;
  * the posting's own URL is kept as application_url, so "apply" always goes
    to the original listing (both boards require this);
  * unknown fields stay None; nothing is invented;
  * a posting is "listed" (the board returned it just now), never "verified open".
"""

from __future__ import annotations

import html
import re
from dataclasses import asdict, dataclass
from datetime import datetime, timezone
from typing import Protocol

USER_AGENT = "PathForgeAI/0.4 (career assistant; job search)"
MARKETS = ("india", "abroad")

_TAG_RE = re.compile(r"<[^>]+>")
_BLOCK_RE = re.compile(r"</(p|div|li|h[1-6]|ul|ol|tr)>|<br\s*/?>", re.I)


def clean_html(raw: str | None) -> str:
    """HTML description -> plain text with line breaks kept between blocks."""
    if not raw:
        return ""
    text = _BLOCK_RE.sub("\n", str(raw))
    text = html.unescape(_TAG_RE.sub(" ", text))
    lines = [re.sub(r"[ \t\xa0]+", " ", line).strip() for line in text.splitlines()]
    return "\n".join(line for line in lines if line)


def clean_label(raw: str | None, max_len: int = 120) -> str:
    """Single-line label (title, company): unescaped, no control characters, bounded."""
    text = html.unescape(str(raw or ""))
    text = re.sub(r"[\x00-\x1f\x7f]+", " ", text)
    return re.sub(r"\s+", " ", text).strip()[:max_len]


def now_iso() -> str:
    return datetime.now(timezone.utc).isoformat(timespec="seconds")


@dataclass
class JobPosting:
    job_key: str                 # "<source>:<external id>", stable across searches
    source: str                  # adapter id, e.g. "jobicy"
    source_name: str             # shown as credit, e.g. "Jobicy"
    source_url: str              # the board's site (credit link)
    external_id: str
    title: str
    company: str
    location: str | None
    workplace_type: str          # "remote" | "onsite" | "unknown"
    employment_type: str | None
    description: str             # plain text (used for skill matching; only an excerpt is shown)
    application_url: str         # the original listing; applying always happens there
    posted_at: str | None
    expires_at: str | None
    retrieved_at: str
    job_status: str = "listed"   # "listed" | "expired"
    market: str = "abroad"       # "india" (located in or open to India) | "abroad"

    def to_dict(self) -> dict:
        return asdict(self)

    def is_expired(self, now: datetime | None = None) -> bool:
        if not self.expires_at:
            return False
        try:
            expires = datetime.fromisoformat(self.expires_at.replace("Z", "+00:00"))
        except ValueError:
            return False
        if expires.tzinfo is None:
            expires = expires.replace(tzinfo=timezone.utc)
        return expires < (now or datetime.now(timezone.utc))


class JobSourceError(Exception):
    """A board could not be reached or returned something unexpected."""


class JobSource(Protocol):
    name: str          # adapter id
    display_name: str
    site_url: str
    markets: set[str]  # which of MARKETS this board covers

    def search(self, query: str, limit: int) -> list[JobPosting]: ...
