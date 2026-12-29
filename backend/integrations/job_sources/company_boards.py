"""
Real openings straight from employers' own career pages.

Many companies publish their openings through a public job-board API run by their hiring
software (Greenhouse, Lever, Ashby, SmartRecruiters). These APIs are made for showing a
company's jobs on other sites: no key, read-only, and every job links back to the
company's own application page, which is where the user applies.

EMPLOYERS lists companies with offices in India whose boards were checked to carry
India-based roles. Add one with its platform and board name (the part of its jobs URL,
e.g. jobs.lever.co/<board>). Boards are read at most once an hour; job descriptions are
fetched only for jobs that match a search, so ranking can compare skills.
"""

from __future__ import annotations

import html
import logging
import re
import time
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timezone

from core import config
from integrations.job_sources.base import JobPosting, JobSourceError, clean_html, clean_label, now_iso
from integrations.job_sources.boards import _get_json, title_matches

logger = logging.getLogger("pathforge.jobs.companies")

# (company, platform, board)  Checked December 2026: each listed jobs in India.
EMPLOYERS: list[tuple[str, str, str]] = [
    # India-founded
    ("Razorpay", "greenhouse", "razorpaysoftwareprivatelimited"),
    ("Paytm", "lever", "paytm"),
    ("Meesho", "lever", "meesho"),
    ("CRED", "lever", "cred"),
    ("Zeta", "lever", "zeta"),
    ("Groww", "greenhouse", "groww"),
    ("InMobi", "greenhouse", "inmobi"),
    ("HighRadius", "greenhouse", "highradius"),
    ("Hevo Data", "lever", "hevodata"),
    ("Mindtickle", "lever", "mindtickle"),
    ("Acceldata", "lever", "acceldata"),
    ("Sarvam AI", "ashby", "sarvam"),
    ("Atlan", "ashby", "atlan"),
    ("DevRev", "greenhouse", "devrev"),
    ("Druva", "greenhouse", "druva"),
    ("HackerRank", "greenhouse", "hackerrank"),
    ("Freshworks", "smartrecruiters", "Freshworks"),
    ("Observe.AI", "greenhouse", "observeai"),
    ("Nium", "lever", "nium"),
    # Global companies hiring in India
    ("MongoDB", "greenhouse", "mongodb"),
    ("Okta", "greenhouse", "okta"),
    ("Zscaler", "greenhouse", "zscaler"),
    ("Databricks", "greenhouse", "databricks"),
    ("Stripe", "greenhouse", "stripe"),
    ("Rubrik", "greenhouse", "rubrik"),
    ("GitLab", "greenhouse", "gitlab"),
    ("Twilio", "greenhouse", "twilio"),
    ("Harness", "greenhouse", "harnessinc"),
    ("Elastic", "greenhouse", "elastic"),
    ("Datadog", "greenhouse", "datadog"),
    ("Toast", "greenhouse", "toast"),
    ("Samsara", "greenhouse", "samsara"),
    ("Coinbase", "greenhouse", "coinbase"),
    ("Snowflake", "ashby", "snowflake"),
    ("Airwallex", "ashby", "airwallex"),
    ("OpenAI", "ashby", "openai"),
    ("Anthropic", "greenhouse", "anthropic"),
    ("Experian", "smartrecruiters", "Experian"),
    ("Bosch", "smartrecruiters", "BoschGroup"),
]

INDIA_RE = re.compile(
    r"\b(india|bengaluru|bangalore|mumbai|hyderabad|pune|chennai|gurugram|gurgaon|noida|new delhi|delhi|"
    r"kolkata|ahmedabad|jaipur|kochi|coimbatore|chandigarh|indore|thiruvananthapuram|trivandrum|mysuru|mysore)\b",
    re.I,
)
PER_QUERY = 20  # jobs returned per role searched; each gets its description so skills can be compared

BOARD_URL = {
    "greenhouse": "https://boards.greenhouse.io/{b}",
    "lever": "https://jobs.lever.co/{b}",
    "ashby": "https://jobs.ashbyhq.com/{b}",
    "smartrecruiters": "https://careers.smartrecruiters.com/{b}",
}


def _iso_ms(ms) -> str | None:
    try:
        return datetime.fromtimestamp(int(ms) / 1000, tz=timezone.utc).isoformat(timespec="seconds")
    except (TypeError, ValueError, OSError):
        return None


def _place(text) -> str:
    """'coimbatore, , India' -> 'Coimbatore, India'"""
    parts = [p.strip() for p in str(text or "").split(",") if p.strip()]
    return ", ".join(p[:1].upper() + p[1:] for p in dict.fromkeys(parts))


def _https(url) -> str:
    url = str(url or "")
    return url if url.startswith("https://") else ""


class CompanyBoardsSource:
    name = "company_boards"
    display_name = "Company career pages"
    site_url = ""
    markets = {"india", "abroad"}
    accepts_region = True  # filters by region itself, so India roles aren't crowded out

    def __init__(self, employers: list[tuple[str, str, str]] | None = None, workers: int = 12):
        self.employers = employers if employers is not None else EMPLOYERS
        self.workers = workers
        self._boards: dict[str, tuple[float, list[dict]]] = {}
        self._details: dict[str, str] = {}

    # ------------------------------------------------------------ boards
    def _fetch_board(self, company: str, platform: str, board: str) -> list[dict]:
        """One employer's open jobs, normalised to {id, title, location, url, posted, remote, raw}."""
        if platform == "greenhouse":
            data = _get_json(f"https://boards-api.greenhouse.io/v1/boards/{board}/jobs")
            return [{"id": str(j.get("id")), "title": j.get("title"), "location": (j.get("location") or {}).get("name"),
                     "url": _https(j.get("absolute_url")), "posted": j.get("first_published") or j.get("updated_at"),
                     "workplace": "unknown", "description": None} for j in data.get("jobs") or []]
        if platform == "lever":
            data = _get_json(f"https://api.lever.co/v0/postings/{board}", {"mode": "json"})
            out = []
            for j in data if isinstance(data, list) else []:
                cats = j.get("categories") or {}
                locations = cats.get("allLocations") or [cats.get("location")]
                location = ", ".join(str(l) for l in locations if l and str(l).lower() != "multiple")
                if str(j.get("country") or "").upper() == "IN" and not INDIA_RE.search(location):
                    location = f"{location}, India" if location else "India"
                lists = " ".join(f"{x.get('text', '')} {x.get('content', '')}" for x in j.get("lists") or [])
                out.append({"id": str(j.get("id")), "title": j.get("text"), "location": location,
                            "url": _https(j.get("hostedUrl")), "posted": _iso_ms(j.get("createdAt")),
                            "workplace": j.get("workplaceType") or "unknown", "employment": cats.get("commitment"),
                            "description": f"{j.get('descriptionPlain') or ''}\n{clean_html(lists)}\n{j.get('additionalPlain') or ''}"})
            return out
        if platform == "ashby":
            data = _get_json(f"https://api.ashbyhq.com/posting-api/job-board/{board}")
            out = []
            for j in data.get("jobs") or []:
                if j.get("isListed") is False:
                    continue
                extra = [s.get("location") for s in j.get("secondaryLocations") or [] if isinstance(s, dict)]
                out.append({"id": str(j.get("id")), "title": j.get("title"),
                            "location": ", ".join(x for x in [j.get("location"), *extra] if x),
                            "url": _https(j.get("jobUrl")), "posted": j.get("publishedAt"),
                            "workplace": "remote" if j.get("isRemote") else (j.get("workplaceType") or "unknown").lower(),
                            "employment": j.get("employmentType"), "description": j.get("descriptionPlain") or ""})
            return out
        if platform == "smartrecruiters":
            return []  # searched per query instead (see _smartrecruiters): these boards are large
        raise JobSourceError(f"Unknown platform {platform}")

    def _smartrecruiters(self, board: str, query: str, region: str) -> list[dict]:
        """SmartRecruiters boards are large, so ask them for the role (and India) directly."""
        key = f"smartrecruiters:{board}:{query.casefold()}:{region}"
        cached = self._boards.get(key)
        if cached and time.time() - cached[0] < config.JOB_SEARCH_CACHE_SECONDS:
            return cached[1]
        params = {"limit": 50, "q": query}
        if region == "india":
            params["country"] = "in"
        try:
            data = _get_json(f"https://api.smartrecruiters.com/v1/companies/{board}/postings", params)
            out = []
            for j in data.get("content") or []:
                loc = j.get("location") or {}
                out.append({"id": str(j.get("id")), "title": j.get("name"),
                            "location": loc.get("fullLocation") or ", ".join(x for x in (loc.get("city"), loc.get("country")) if x),
                            "country": loc.get("country"),
                            "url": f"https://jobs.smartrecruiters.com/{board}/{j.get('id')}",
                            "posted": j.get("releasedDate"), "workplace": "remote" if loc.get("remote") else "unknown",
                            "employment": (j.get("typeOfEmployment") or {}).get("label"), "description": None})
        except JobSourceError as exc:
            logger.warning("Board %s unavailable: %s", key, exc)
            out = cached[1] if cached else []
        self._boards[key] = (time.time(), out)
        return out

    def _board(self, employer: tuple[str, str, str]) -> list[dict]:
        company, platform, board = employer
        key = f"{platform}:{board}"
        cached = self._boards.get(key)
        if cached and time.time() - cached[0] < config.JOB_SEARCH_CACHE_SECONDS:
            return cached[1]
        try:
            jobs = self._fetch_board(company, platform, board)
        except JobSourceError as exc:
            logger.warning("Board %s unavailable: %s", key, exc)
            jobs = cached[1] if cached else []
        self._boards[key] = (time.time(), jobs)
        return jobs

    def warm(self) -> None:
        """Load every board ahead of the first search (called in the background at start-up)."""
        employers = [e for e in self.employers if e[1] != "smartrecruiters"]
        with ThreadPoolExecutor(max_workers=self.workers) as pool:
            list(pool.map(self._board, employers))

    def _all_boards(self, query: str, region: str) -> list[tuple[tuple[str, str, str], list[dict]]]:
        def load(employer):
            _, platform, board = employer
            return self._smartrecruiters(board, query, region) if platform == "smartrecruiters" else self._board(employer)

        with ThreadPoolExecutor(max_workers=self.workers) as pool:
            return list(zip(self.employers, pool.map(load, self.employers)))

    # ------------------------------------------------------------ details
    def _description(self, platform: str, board: str, job: dict) -> str:
        if job.get("description"):
            return job["description"]
        key = f"{platform}:{board}:{job['id']}"
        if key in self._details:
            return self._details[key]
        text = ""
        try:
            if platform == "greenhouse":
                d = _get_json(f"https://boards-api.greenhouse.io/v1/boards/{board}/jobs/{job['id']}")
                text = clean_html(html.unescape(d.get("content") or ""))
            elif platform == "smartrecruiters":
                d = _get_json(f"https://api.smartrecruiters.com/v1/companies/{board}/postings/{job['id']}")
                sections = ((d.get("jobAd") or {}).get("sections") or {})
                text = clean_html(" ".join((sections.get(k) or {}).get("text") or "" for k in
                                           ("jobDescription", "qualifications", "additionalInformation")))
                job["url"] = _https(d.get("postingUrl")) or job["url"]
        except JobSourceError:
            text = ""
        self._details[key] = text
        return text

    # ------------------------------------------------------------- search
    def search(self, query: str, limit: int, region: str = "both") -> list[JobPosting]:
        matches = []
        for (company, platform, board), jobs in self._all_boards(query, region):
            for job in jobs:
                if not job.get("title") or not job.get("url") or not title_matches(query, str(job["title"])):
                    continue
                location = str(job.get("location") or "")
                market = "india" if (INDIA_RE.search(location) or str(job.get("country") or "").lower() == "in") else "abroad"
                if region != "both" and market != region:
                    continue
                matches.append((company, platform, board, job, market))
        # Newest first, then the details (descriptions) for the ones that will be shown.
        matches.sort(key=lambda m: str(m[3].get("posted") or ""), reverse=True)
        matches = matches[: max(1, min(limit, PER_QUERY))]
        def describe(item):
            i, (_, platform, board, job, _) = item
            return self._description(platform, board, job)

        with ThreadPoolExecutor(max_workers=self.workers) as pool:
            descriptions = list(pool.map(describe, enumerate(matches)))
        retrieved = now_iso()
        out = []
        for (company, platform, board, job, market), description in zip(matches, descriptions):
            out.append(JobPosting(
                job_key=f"{platform}:{board}:{job['id']}",
                source=self.name, source_name=f"{company} careers", source_url=BOARD_URL[platform].format(b=board),
                external_id=str(job["id"]),
                title=clean_label(job["title"]),
                company=company,
                location=_place(clean_label(job.get("location"))) or ("India" if market == "india" else None),
                workplace_type=str(job.get("workplace") or "unknown").lower(),
                employment_type=clean_label(job.get("employment")) or None,
                description=description,
                application_url=job["url"],
                posted_at=job.get("posted"),
                expires_at=None,
                retrieved_at=retrieved,
                market=market,
            ))
        return out
