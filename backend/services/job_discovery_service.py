"""
Job discovery: ask every configured board, normalise, de-duplicate, drop
expired postings, and remember what was found.

Results are cached per (board, query) for an hour so repeated searches do
not hammer free public APIs. If one board fails, the others still answer
and the failure is reported, never hidden.

Region: "india" (default) asks only boards covering India, "abroad" only the
others, "both" all of them, India boards first.
"""

from __future__ import annotations

import logging
import re
import time

from core import config
from integrations.job_sources.base import MARKETS, JobPosting, JobSource, JobSourceError
from integrations.job_sources.boards import default_sources

logger = logging.getLogger("pathforge.jobs")
REGIONS = ("india", "abroad", "both")


def _covers(source: JobSource, region: str) -> bool:
    markets = getattr(source, "markets", set(MARKETS))
    return region == "both" or region in markets


def _dedupe_key(job: JobPosting) -> str:
    """Same company + same title = the same job, even across boards."""
    return re.sub(r"[^a-z0-9]+", " ", f"{job.company} {job.title}".casefold()).strip()


class JobDiscoveryService:
    def __init__(self, sources: list[JobSource] | None = None):
        self.sources = sources if sources is not None else default_sources()
        self._cache: dict[tuple[str, str, str], tuple[float, list[JobPosting]]] = {}

    def _search_source(self, source: JobSource, query: str, limit: int, region: str) -> list[JobPosting]:
        regional = getattr(source, "accepts_region", False)
        key = (source.name, query.casefold(), region if regional else "")
        cached = self._cache.get(key)
        if cached and time.time() - cached[0] < config.JOB_SEARCH_CACHE_SECONDS:
            return cached[1]
        jobs = source.search(query, limit, region=region) if regional else source.search(query, limit)
        self._cache[key] = (time.time(), jobs)
        return jobs

    def search(self, queries: list[str], limit: int = config.JOB_SEARCH_MAX_RESULTS, region: str = "india") -> dict:
        """queries: role names / keywords only. Returns {'jobs': [JobPosting], 'sources': [status]}."""
        if region not in REGIONS:
            raise ValueError(f"Unknown region: {region}")
        queries = [q.strip() for q in queries if q and q.strip()][:3]
        found: dict[str, JobPosting] = {}
        seen: set[str] = set()
        statuses = []
        for source in (s for s in self.sources if _covers(s, region)):
            count, error = 0, None
            for query in queries:
                try:
                    results = self._search_source(source, query, limit, region)
                except JobSourceError as exc:
                    error = str(exc)
                    logger.warning("Job source %s failed: %s", source.name, error)
                    break
                for job in results:
                    dedupe = _dedupe_key(job)
                    if job.job_key in found or dedupe in seen or not job.title or not job.application_url:
                        continue
                    if job.is_expired() or (region != "both" and job.market != region):
                        continue
                    found[job.job_key] = job
                    seen.add(dedupe)
                    count += 1
            statuses.append({
                "source": source.name,
                "name": source.display_name,
                "site_url": source.site_url,
                "status": "unavailable" if error else "ok",
                "jobs_found": count,
                "market": "india" if "india" in getattr(source, "markets", set()) else "abroad",
            })
        return {"jobs": list(found.values()), "sources": statuses}
