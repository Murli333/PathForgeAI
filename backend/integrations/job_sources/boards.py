"""
Adapters for two free public job APIs.

Jobicy     https://jobicy.com/api/jobs      remote jobs, keyword search via ?tag=
           Terms: credit Jobicy with a link; apply buttons must go to the original job URL.
Arbeitnow  https://www.arbeitnow.com/api/job-board-api   mostly Europe, no keyword search
           Terms: free public API, do not abuse, link back. Updated hourly.

Only the search keywords (a role name) are sent. No resume data ever leaves the backend.
"""

from __future__ import annotations

import re
import time
from datetime import datetime, timezone

import httpx

from core import config
from integrations.job_sources.base import (
    USER_AGENT,
    JobPosting,
    JobSourceError,
    clean_html,
    clean_label,
    now_iso,
)

_STOPWORDS = {"senior", "junior", "lead", "sr", "jr", "ii", "iii", "staff", "principal", "and", "of", "the", "a"}


def query_tokens(query: str) -> list[str]:
    return [t for t in re.findall(r"[a-z0-9+#.]+", query.casefold()) if t not in _STOPWORDS]


def _get_json(url: str, params: dict | None = None) -> dict:
    try:
        response = httpx.get(
            url, params=params, timeout=config.JOB_SEARCH_TIMEOUT_SECONDS,
            headers={"User-Agent": USER_AGENT, "Accept": "application/json"}, follow_redirects=True,
        )
        response.raise_for_status()
        return response.json()
    except (httpx.HTTPError, ValueError) as exc:
        raise JobSourceError(f"{type(exc).__name__}") from exc


class JobicySource:
    name = "jobicy"
    display_name = "Jobicy"
    site_url = "https://jobicy.com"
    endpoint = "https://jobicy.com/api/jobs"

    def search(self, query: str, limit: int) -> list[JobPosting]:
        data = _get_json(self.endpoint, {"count": max(1, min(limit, 50)), "tag": query})
        retrieved = now_iso()
        jobs = []
        for item in data.get("jobs") or []:
            url = str(item.get("url") or "")
            if not url.startswith("https://jobicy.com/"):
                continue  # only link to the board's own listing pages
            types = item.get("jobType") or []
            jobs.append(JobPosting(
                job_key=f"jobicy:{item.get('id')}",
                source=self.name, source_name=self.display_name, source_url=self.site_url,
                external_id=str(item.get("id")),
                title=clean_label(item.get("jobTitle")),
                company=clean_label(item.get("companyName")),
                location=clean_label(item.get("jobGeo")) or None,
                workplace_type="remote",
                employment_type=clean_label(types[0]) if isinstance(types, list) and types else None,
                description=clean_html(item.get("jobDescription") or item.get("jobExcerpt")),
                application_url=url,
                posted_at=item.get("pubDate") or None,
                expires_at=item.get("expiryDate") or None,
                retrieved_at=retrieved,
            ))
        return jobs


class ArbeitnowSource:
    """The API has no keyword search, so the latest page is fetched (cached) and filtered by title."""

    name = "arbeitnow"
    display_name = "Arbeitnow"
    site_url = "https://www.arbeitnow.com"
    endpoint = "https://www.arbeitnow.com/api/job-board-api"

    def __init__(self):
        self._page: list[dict] | None = None
        self._fetched_at = 0.0

    def _latest(self) -> list[dict]:
        if self._page is None or time.time() - self._fetched_at > config.JOB_SEARCH_CACHE_SECONDS:
            self._page = _get_json(self.endpoint).get("data") or []
            self._fetched_at = time.time()
        return self._page

    def search(self, query: str, limit: int) -> list[JobPosting]:
        tokens = query_tokens(query)
        if not tokens:
            return []
        retrieved = now_iso()
        jobs = []
        for item in self._latest():
            title = clean_label(item.get("title"))
            title_tokens = set(query_tokens(title))
            if not all(t in title_tokens for t in tokens):
                continue
            url = str(item.get("url") or "")
            if not url.startswith("https://www.arbeitnow.com/"):
                continue
            created = item.get("created_at")
            posted = (datetime.fromtimestamp(int(created), tz=timezone.utc).isoformat(timespec="seconds")
                      if str(created or "").isdigit() else None)
            types = item.get("job_types") or []
            jobs.append(JobPosting(
                job_key=f"arbeitnow:{item.get('slug')}",
                source=self.name, source_name=self.display_name, source_url=self.site_url,
                external_id=str(item.get("slug")),
                title=title,
                company=clean_label(item.get("company_name")),
                location=clean_label(item.get("location")) or None,
                workplace_type="remote" if item.get("remote") else "onsite",
                employment_type=clean_label(types[0]) if isinstance(types, list) and types else None,
                description=clean_html(item.get("description")),
                application_url=url,
                posted_at=posted,
                expires_at=None,
                retrieved_at=retrieved,
            ))
            if len(jobs) >= limit:
                break
        return jobs


def default_sources() -> list:
    return [JobicySource(), ArbeitnowSource()]
