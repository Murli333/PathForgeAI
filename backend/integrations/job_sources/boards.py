"""
Adapters for public job APIs, grouped by market (India first, abroad on request).

Jobicy     https://jobicy.com/api/jobs      remote jobs, keyword search via ?tag=, ?geo=india
           narrows to roles open to people in India.
           Terms: credit Jobicy with a link; apply buttons must go to the original job URL.
Arbeitnow  https://www.arbeitnow.com/api/job-board-api   mostly Europe, no keyword search
           Terms: free public API, do not abuse, link back. Updated hourly.
Adzuna     https://api.adzuna.com/v1/api/jobs/in/search/1   jobs located in India.
           Optional: only used when ADZUNA_APP_ID and ADZUNA_APP_KEY are set (free key at
           developer.adzuna.com). Terms: label each listing "Adzuna" with a link to the local site.

Company boards  Greenhouse, Lever, Ashby and SmartRecruiters public job-board APIs for a list
           of employers with offices in India (company_boards.py). These APIs are published for
           showing a company's openings elsewhere; applying always happens on the company's page.

LinkedIn, Naukri, Unstop, Indeed, Foundit, Internshala and Wellfound offer no public job API
(and forbid scraping), so Job Hunter only builds search links to them (see
JobHunterAgent.search_links); it never fetches their pages.

Only the search keywords (a role name) are sent. No resume data ever leaves the backend.
"""

from __future__ import annotations

import re
import time
from datetime import datetime, timezone
from urllib.parse import urlparse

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


# Job titles say the same thing many ways: "BI Engineer" and "Business Intelligence
# Developer" are one role. Both sides are rewritten to one vocabulary before comparing.
_PHRASES = [
    (r"business intelligence", "bi"), (r"machine learning", "ml"), (r"artificial intelligence", "ai"),
    (r"front[\s-]?end", "frontend"), (r"back[\s-]?end", "backend"), (r"full[\s-]?stack", "fullstack"),
    (r"dev[\s-]?ops", "devops"), (r"quality assurance", "qa"), (r"site reliability", "sre"),
    (r"user experience", "ux"), (r"user interface", "ui"), (r"data warehouse", "dwh"),
]
_SYNONYMS = {"developer": "engineer", "programmer": "engineer", "dev": "engineer", "swe": "engineer",
             "analytics": "analyst", "scientists": "scientist", "engineers": "engineer"}


def _canonical(text: str) -> list[str]:
    text = text.casefold()
    for pattern, short in _PHRASES:
        text = re.sub(pattern, short, text)
    return [_SYNONYMS.get(t, t) for t in query_tokens(text)]


def title_matches(query: str, title: str) -> bool:
    """
    True when a job title is the role being searched for. Every word of the role must
    appear; for roles of three or more words one may be missing, but never the last
    (the job itself: engineer, analyst, designer ...).
    """
    want, have = _canonical(query), set(_canonical(title))
    if not want:
        return False
    hits = sum(1 for t in want if t in have)
    return hits == len(want) or (len(want) >= 3 and hits >= len(want) - 1 and want[-1] in have)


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
    """Remote jobs. With geo="india", only roles open to people based in India."""

    display_name = "Jobicy"
    site_url = "https://jobicy.com"
    endpoint = "https://jobicy.com/api/jobs"

    def __init__(self, geo: str | None = None):
        self.geo = geo
        self.name = "jobicy_india" if geo == "india" else "jobicy"
        self.markets = {"india"} if geo == "india" else {"abroad"}

    def search(self, query: str, limit: int) -> list[JobPosting]:
        params = {"count": max(1, min(limit, 50)), "tag": query}
        if self.geo:
            params["geo"] = self.geo
        data = _get_json(self.endpoint, params)
        retrieved = now_iso()
        jobs = []
        for item in data.get("jobs") or []:
            url = str(item.get("url") or "")
            if not url.startswith("https://jobicy.com/"):
                continue  # only link to the board's own listing pages
            types = item.get("jobType") or []
            geo = clean_label(item.get("jobGeo")) or None
            jobs.append(JobPosting(
                job_key=f"jobicy:{item.get('id')}",
                source=self.name, source_name=self.display_name, source_url=self.site_url,
                external_id=str(item.get("id")),
                title=clean_label(item.get("jobTitle")),
                company=clean_label(item.get("companyName")),
                location=("Remote, open to India" if self.geo == "india" else geo),
                workplace_type="remote",
                employment_type=clean_label(types[0]) if isinstance(types, list) and types else None,
                description=clean_html(item.get("jobDescription") or item.get("jobExcerpt")),
                application_url=url,
                posted_at=item.get("pubDate") or None,
                expires_at=item.get("expiryDate") or None,
                retrieved_at=retrieved,
                market="india" if self.geo == "india" else "abroad",
            ))
        return jobs


class ArbeitnowSource:
    """The API has no keyword search, so the latest page is fetched (cached) and filtered by title."""

    name = "arbeitnow"
    display_name = "Arbeitnow"
    site_url = "https://www.arbeitnow.com"
    endpoint = "https://www.arbeitnow.com/api/job-board-api"
    markets = {"abroad"}

    def __init__(self):
        self._page: list[dict] | None = None
        self._fetched_at = 0.0

    def _latest(self) -> list[dict]:
        if self._page is None or time.time() - self._fetched_at > config.JOB_SEARCH_CACHE_SECONDS:
            self._page = _get_json(self.endpoint).get("data") or []
            self._fetched_at = time.time()
        return self._page

    def search(self, query: str, limit: int) -> list[JobPosting]:
        if not query_tokens(query):
            return []
        retrieved = now_iso()
        jobs = []
        for item in self._latest():
            title = clean_label(item.get("title"))
            if not title_matches(query, title):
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
                market="abroad",
            ))
            if len(jobs) >= limit:
                break
        return jobs


class AdzunaSource:
    """Jobs located in India (Adzuna's official API). Needs a free app id and key."""

    name = "adzuna_india"
    display_name = "Adzuna"
    site_url = "https://www.adzuna.in"
    endpoint = "https://api.adzuna.com/v1/api/jobs/in/search/1"
    markets = {"india"}

    def __init__(self, app_id: str, app_key: str):
        self.app_id, self.app_key = app_id, app_key

    def search(self, query: str, limit: int) -> list[JobPosting]:
        data = _get_json(self.endpoint, {
            "app_id": self.app_id, "app_key": self.app_key, "what": query,
            "results_per_page": max(1, min(limit, 50)), "content-type": "application/json",
        })
        retrieved = now_iso()
        jobs = []
        for item in data.get("results") or []:
            url = str(item.get("redirect_url") or "")
            host = urlparse(url).netloc.lower()
            if not url.startswith("https://") or "adzuna." not in host:
                continue  # apply through Adzuna's own link to the original listing
            company = item.get("company") or {}
            location = item.get("location") or {}
            contract = str(item.get("contract_time") or "").replace("_", " ").strip()
            jobs.append(JobPosting(
                job_key=f"adzuna:{item.get('id')}",
                source=self.name, source_name=self.display_name, source_url=self.site_url,
                external_id=str(item.get("id")),
                title=clean_label(item.get("title")),
                company=clean_label(company.get("display_name") if isinstance(company, dict) else None),
                location=clean_label(location.get("display_name") if isinstance(location, dict) else None) or "India",
                workplace_type="unknown",
                employment_type=contract.capitalize() or None,
                description=clean_html(item.get("description")),
                application_url=url,
                posted_at=item.get("created") or None,
                expires_at=None,
                retrieved_at=retrieved,
                market="india",
            ))
        return jobs


def default_sources() -> list:
    """India first. Adzuna joins only when its key is configured."""
    from integrations.job_sources.company_boards import CompanyBoardsSource

    sources: list = [CompanyBoardsSource(), JobicySource(geo="india")]
    if config.ADZUNA_APP_ID and config.ADZUNA_APP_KEY:
        sources.append(AdzunaSource(config.ADZUNA_APP_ID, config.ADZUNA_APP_KEY))
    sources += [JobicySource(), ArbeitnowSource()]
    return sources
