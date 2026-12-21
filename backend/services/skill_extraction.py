"""
Skill taxonomy, normalisation and evidence-based extraction.

The taxonomy is the 21-category dictionary from notebooks 04-10. The role
datasets (req_skill_graph.csv, skill_demand.csv) were built with these exact
lowercase names, so every skill we extract is mapped onto one of them;
otherwise a resume skill could never match a role requirement.

What is new compared with the notebook extractor:
  * aliases ("AWS" -> "amazon web services", "sklearn" -> "scikit-learn"),
  * boundaries that work for "c++", "c#", "node.js", "ci/cd",
  * ambiguous one-word skills ("C", "R", "Go", "Swift"...) only count when
    they appear as a standalone list item or in the skills section,
  * simple negation ("no experience with Docker") is excluded,
  * every skill carries evidence: which resume sections mention it and a snippet.

Evidence strength is categorical on purpose. We do not invent a numeric
confidence that no model has calibrated.
"""

from __future__ import annotations

import re
from dataclasses import dataclass, field

SKILL_TAXONOMY: dict[str, list[str]] = {
    "Programming Languages": [
        "python", "java", "c", "c++", "c#", "javascript", "typescript", "go",
        "rust", "ruby", "php", "swift", "kotlin", "scala", "r", "matlab",
        "perl", "dart", "lua", "haskell", "julia", "objective-c", "sql",
        "bash", "shell scripting", "powershell", "assembly", "cobol",
        "fortran", "visual basic",
    ],
    "Web Development - Frontend": [
        "html", "css", "sass", "less", "react", "angular", "vue.js",
        "svelte", "next.js", "nuxt.js", "jquery", "bootstrap",
        "tailwind css", "webpack", "redux", "ember.js", "backbone.js",
    ],
    "Web Development - Backend": [
        "node.js", "express.js", "django", "flask", "fastapi",
        "spring boot", "ruby on rails", "laravel", "asp.net", "nestjs",
        "graphql", "rest api", "soap", "microservices", "grpc",
    ],
    "Databases": [
        "mysql", "postgresql", "sqlite", "mongodb", "redis", "cassandra",
        "oracle", "microsoft sql server", "dynamodb", "elasticsearch",
        "neo4j", "firebase", "mariadb", "couchdb", "snowflake", "bigquery",
    ],
    "Data Science & Machine Learning": [
        "machine learning", "deep learning", "artificial intelligence",
        "natural language processing", "computer vision", "tensorflow",
        "pytorch", "keras", "scikit-learn", "pandas", "numpy",
        "matplotlib", "seaborn", "opencv", "xgboost", "lightgbm", "nltk",
        "spacy", "hugging face transformers", "reinforcement learning",
        "statistics", "data visualization", "feature engineering",
        "model deployment", "mlops",
    ],
    "Data Engineering & Big Data": [
        "apache spark", "hadoop", "kafka", "airflow", "etl",
        "data warehousing", "data pipelines", "dbt", "hive", "flink",
        "presto", "databricks",
    ],
    "Cloud Platforms": [
        "amazon web services", "microsoft azure", "google cloud platform",
        "ibm cloud", "oracle cloud", "heroku", "digitalocean", "cloudflare",
    ],
    "DevOps & CI/CD": [
        "docker", "kubernetes", "jenkins", "github actions",
        "gitlab ci/cd", "terraform", "ansible", "puppet", "chef",
        "ci/cd", "infrastructure as code", "prometheus", "grafana",
        "nginx", "apache",
    ],
    "Mobile Development": [
        "android development", "ios development", "react native",
        "flutter", "xamarin", "ionic",
    ],
    "Testing & QA": [
        "unit testing", "integration testing", "selenium", "pytest",
        "junit", "test-driven development", "cypress", "postman",
        "load testing", "manual testing", "automation testing",
        "qa methodologies",
    ],
    "Version Control & Collaboration": [
        "git", "github", "gitlab", "bitbucket", "svn", "jira",
        "confluence", "trello", "slack", "asana",
    ],
    "Operating Systems": [
        "linux", "windows", "macos", "unix", "ubuntu", "red hat",
    ],
    "Cybersecurity": [
        "network security", "penetration testing", "ethical hacking",
        "encryption", "siem", "firewalls", "vulnerability assessment",
        "owasp", "iso 27001", "security auditing",
    ],
    "Networking": [
        "tcp/ip", "dns", "vpn", "load balancing", "network administration",
        "routing and switching", "http/https",
    ],
    "Design & UI/UX": [
        "figma", "adobe xd", "sketch", "photoshop", "illustrator",
        "ui design", "ux research", "wireframing", "prototyping",
        "user testing",
    ],
    "Project Management & Methodologies": [
        "agile", "scrum", "kanban", "waterfall", "project planning",
        "risk management", "pmp", "six sigma", "product management",
    ],
    "Business & Analytics Tools": [
        "excel", "power bi", "tableau", "google analytics", "sap",
        "salesforce", "looker", "sql server reporting services",
    ],
    "Game Development": [
        "unity", "unreal engine", "game design", "3d modeling", "blender",
        "opengl", "directx",
    ],
    "Embedded Systems & Hardware": [
        "embedded c", "microcontrollers", "arduino", "raspberry pi",
        "rtos", "fpga", "vhdl", "verilog", "iot",
    ],
    "API & Architecture": [
        "rest api", "graphql", "microservices architecture",
        "system design", "design patterns",
        "object-oriented programming", "data structures and algorithms",
    ],
    "Soft Skills": [
        "communication", "teamwork", "leadership", "problem solving",
        "critical thinking", "time management", "adaptability",
        "collaboration", "conflict resolution", "mentoring",
        "presentation skills", "decision making",
    ],
}

# First category wins for skills listed twice (rest api, graphql).
SKILL_TO_CATEGORY: dict[str, str] = {}
for _category, _skills in SKILL_TAXONOMY.items():
    for _skill in _skills:
        SKILL_TO_CATEGORY.setdefault(_skill, _category)

CANONICAL_SKILLS: frozenset[str] = frozenset(SKILL_TO_CATEGORY)

# alias (lowercase) -> canonical taxonomy name
SKILL_ALIASES: dict[str, str] = {
    "aws": "amazon web services",
    "amazon aws": "amazon web services",
    "azure": "microsoft azure",
    "gcp": "google cloud platform",
    "google cloud": "google cloud platform",
    "sklearn": "scikit-learn",
    "scikit learn": "scikit-learn",
    "scikitlearn": "scikit-learn",
    "js": "javascript",
    "ts": "typescript",
    "golang": "go",
    "node": "node.js",
    "nodejs": "node.js",
    "node js": "node.js",
    "express": "express.js",
    "expressjs": "express.js",
    "reactjs": "react",
    "react.js": "react",
    "react js": "react",
    "vue": "vue.js",
    "vuejs": "vue.js",
    "nextjs": "next.js",
    "angularjs": "angular",
    "tailwind": "tailwind css",
    "tailwindcss": "tailwind css",
    "html5": "html",
    "css3": "css",
    "postgres": "postgresql",
    "mongo": "mongodb",
    "ms sql": "microsoft sql server",
    "mssql": "microsoft sql server",
    "sql server": "microsoft sql server",
    "spark": "apache spark",
    "pyspark": "apache spark",
    "apache kafka": "kafka",
    "apache airflow": "airflow",
    "k8s": "kubernetes",
    "ci cd": "ci/cd",
    "cicd": "ci/cd",
    "iac": "infrastructure as code",
    "ml": "machine learning",
    "dl": "deep learning",
    "ai": "artificial intelligence",
    "nlp": "natural language processing",
    "cv": None,  # too ambiguous (curriculum vitae) - explicitly ignored
    "hugging face": "hugging face transformers",
    "huggingface": "hugging face transformers",
    "transformers": "hugging face transformers",
    "rest": "rest api",
    "restful": "rest api",
    "rest apis": "rest api",
    "restful api": "rest api",
    "restful apis": "rest api",
    "oop": "object-oriented programming",
    "oops": "object-oriented programming",
    "object oriented programming": "object-oriented programming",
    "dsa": "data structures and algorithms",
    "data structures": "data structures and algorithms",
    "tdd": "test-driven development",
    "test driven development": "test-driven development",
    "powerbi": "power bi",
    "ms excel": "excel",
    "microsoft excel": "excel",
    "github action": "github actions",
    "gitlab ci": "gitlab ci/cd",
    "dotnet": "asp.net",
    "asp.net core": "asp.net",
    "springboot": "spring boot",
    "rails": "ruby on rails",
    "objective c": "objective-c",
    "shell": "shell scripting",
    "data visualisation": "data visualization",
    "data pipeline": "data pipelines",
    "etl pipelines": "etl",
    "ios": "ios development",
    "android": "android development",
    "unreal": "unreal engine",
    "team work": "teamwork",
    "problem-solving": "problem solving",
    "time-management": "time management",
}

# One-word skills that are also ordinary English words or initials.
AMBIGUOUS_SKILLS: frozenset[str] = frozenset({
    "c", "r", "go", "less", "swift", "chef", "puppet", "sketch", "unity",
    "apache", "windows", "rust", "dart", "slack", "excel", "oracle",
    "hive", "flink", "ionic", "sap", "dns", "vpn", "assembly", "julia",
    "ai", "ml", "dl", "js", "ts", "node", "rest", "express", "shell",
    "transformers", "spark", "android", "ios", "rails", "vue", "mongo",
    "communication", "leadership", "teamwork", "collaboration", "adaptability",
})
# Soft skills are in the ambiguous set because "strong communication" in a
# summary is a claim, not evidence; they still count when listed or demonstrated.

NEGATION_RE = re.compile(r"\b(no|not|without|lack(?:ing|s)?|never|unfamiliar)\b[^.;\n]{0,40}$", re.I)

# Resume section headings -> canonical section name.
SECTION_HEADINGS: dict[str, str] = {
    "summary": "summary", "professional summary": "summary", "profile": "summary",
    "about me": "summary", "objective": "summary", "career objective": "summary",
    "skills": "skills", "technical skills": "skills", "key skills": "skills",
    "core competencies": "skills", "competencies": "skills", "tech stack": "skills",
    "technologies": "skills", "tools": "skills", "tools and technologies": "skills",
    "tools & technologies": "skills", "skills and tools": "skills",
    "programming languages": "skills", "skill set": "skills", "skillset": "skills",
    "experience": "experience", "work experience": "experience",
    "professional experience": "experience", "employment": "experience",
    "employment history": "experience", "work history": "experience",
    "internship": "experience", "internships": "experience",
    "internship experience": "experience", "relevant experience": "experience",
    "projects": "projects", "project": "projects", "key projects": "projects",
    "academic projects": "projects", "personal projects": "projects",
    "project experience": "projects", "selected projects": "projects",
    "education": "education", "academic background": "education",
    "qualifications": "education", "academic qualifications": "education",
    "certifications": "certifications", "certification": "certifications",
    "certificates": "certifications", "licenses and certifications": "certifications",
    "courses": "certifications", "courses and certifications": "certifications",
    "achievements": "achievements", "awards": "achievements",
    "accomplishments": "achievements", "honors and awards": "achievements",
    "extracurricular activities": "other", "activities": "other",
    "publications": "other", "languages": "other", "interests": "other",
    "hobbies": "other", "volunteering": "other", "positions of responsibility": "other",
}

# evidence strength, strongest first
EVIDENCE_BY_SECTION = {
    "experience": "demonstrated",
    "projects": "demonstrated",
    "certifications": "certified",
    "skills": "listed",
}
EVIDENCE_RANK = {"demonstrated": 3, "certified": 2, "listed": 1, "mentioned": 0}

_LIST_SPLIT_RE = re.compile(r"[,|;•·●▪◦/\t()\[\]]|\s{2,}|\s-\s|\.\s")
_LABEL_RE = re.compile(r"^[^:]{1,40}:\s*")


def _term_pattern(term: str) -> str:
    """
    Boundaries that behave for 'c++', 'c#', 'node.js', 'ci/cd':
    not preceded by a word char or one of . + #, not followed by a word char,
    + or #, and not followed by '.<letter>' (so 'vue' does not match inside 'vue.js').
    """
    body = r"[\s\-]+".join(re.escape(part) for part in term.split(" "))
    return rf"(?<![\w.+#]){body}(?![\w+#])(?!\.\w)"


def _build_term_index() -> list[tuple[str, str, re.Pattern]]:
    """(surface term, canonical skill, compiled pattern), longest terms first."""
    terms: dict[str, str] = {skill: skill for skill in CANONICAL_SKILLS}
    for alias, canonical in SKILL_ALIASES.items():
        if canonical:
            terms[alias] = canonical
    ordered = sorted(terms.items(), key=lambda kv: (-len(kv[0]), kv[0]))
    return [(term, canonical, re.compile(_term_pattern(term), re.I)) for term, canonical in ordered]


_TERM_INDEX = _build_term_index()


def normalise_skill(name: str) -> str | None:
    """
    Map a user-supplied skill name onto the taxonomy.
    Returns the canonical name, or the cleaned lowercase input when it is not
    in the taxonomy (so unknown skills are kept, not silently dropped).
    Returns None for empty input or explicitly ignored aliases.
    """
    cleaned = " ".join(str(name).strip().casefold().split())
    if not cleaned:
        return None
    if cleaned in CANONICAL_SKILLS:
        return cleaned
    if cleaned in SKILL_ALIASES:
        return SKILL_ALIASES[cleaned]
    return cleaned


def normalise_skill_list(skills: list[str]) -> list[str]:
    """Normalise and de-duplicate while preserving first-seen order."""
    seen: dict[str, None] = {}
    for s in skills:
        canonical = normalise_skill(s)
        if canonical:
            seen.setdefault(canonical, None)
    return list(seen)


@dataclass
class SkillEvidence:
    skill: str
    category: str
    evidence_strength: str = "mentioned"
    sections: set[str] = field(default_factory=set)
    mention_count: int = 0
    surface_forms: set[str] = field(default_factory=set)
    evidence: list[str] = field(default_factory=list)

    def to_dict(self) -> dict:
        return {
            "skill": self.skill,
            "category": self.category,
            "evidence_strength": self.evidence_strength,
            "sections": sorted(self.sections),
            "mention_count": self.mention_count,
            "surface_forms": sorted(self.surface_forms),
            "evidence": self.evidence,
        }


def heading_for_line(line: str) -> tuple[str | None, str]:
    """
    If the line is a section heading return (section, remainder-on-same-line).
    Handles 'SKILLS', 'Technical Skills:', and 'Skills: Python, SQL'.
    """
    stripped = line.strip().strip("#*_=-•:| ").strip()
    if not stripped:
        return None, line
    if len(stripped) <= 60:
        key = " ".join(stripped.casefold().replace("&", "and").split())
        key_amp = " ".join(stripped.casefold().split())
        for candidate in (key, key_amp):
            if candidate in SECTION_HEADINGS:
                return SECTION_HEADINGS[candidate], ""
    # 'Skills: Python, SQL' (heading and content on one line)
    if ":" in line:
        head, rest = line.split(":", 1)
        head_key = " ".join(head.strip().strip("#*_•| ").casefold().split())
        if head_key in SECTION_HEADINGS and len(head_key) <= 40:
            return SECTION_HEADINGS[head_key], rest
    return None, line


def split_sections(text: str) -> list[tuple[str, str]]:
    """Return [(section, line)] for every non-empty line; text before any heading is 'header'."""
    current = "header"
    out: list[tuple[str, str]] = []
    for raw in text.splitlines():
        if not raw.strip():
            continue
        section, remainder = heading_for_line(raw)
        if section and remainder.strip() and current in ("experience", "projects"):
            # 'Tech stack: React, Node' inside a project describes that project;
            # it must not switch the rest of the project into the skills section.
            out.append((current, remainder.strip()))
            continue
        if section:
            current = section
            if remainder.strip():
                out.append((current, remainder.strip()))
            continue
        out.append((current, raw.strip()))
    return out


def _is_list_item(line: str, start: int, end: int) -> bool:
    """True when the match is a whole item of a separated list, e.g. 'C, C++, Python'."""
    body = _LABEL_RE.sub("", line) if ":" in line[:start] else line
    offset = len(line) - len(body)
    if start < offset:
        return False
    target = line[start:end].casefold()
    for segment in _LIST_SPLIT_RE.split(body):
        item = _LIST_CONNECTOR_RE.sub("", segment.strip(" .-*:").casefold())
        if item == target:
            return True
    return False


_LIST_CONNECTOR_RE = re.compile(r"^(?:and|or|and/or|&)\s+")
# 'C programming', 'Go developer', 'R language' - the next word makes the meaning clear.
_LANGUAGE_CONTEXT_RE = re.compile(r"^\s*(?:programming|language|lang\b|coding|developer|development|scripting)", re.I)


def _coordination_regexes() -> tuple[re.Pattern, re.Pattern]:
    """'C/C++', 'C and C++', 'Python or R': an ambiguous word joined to another known skill."""
    terms = sorted({t for t, _, _ in _TERM_INDEX}, key=len, reverse=True)
    alt = "|".join(r"[\s\-]+".join(re.escape(w) for w in t.split(" ")) for t in terms)
    joiner = r"\s*(?:/|,|&|\band/or\b|\band\b|\bor\b)\s*"
    after = re.compile(rf"^{joiner}(?:{alt})(?![\w+#])", re.I)
    before = re.compile(rf"(?<![\w.+#])(?:{alt}){joiner}$", re.I)
    return after, before


def _ambiguous_ok(line: str, start: int, end: int) -> bool:
    if _is_list_item(line, start, end) or _LANGUAGE_CONTEXT_RE.match(line[end:]):
        return True
    after, before = _COORDINATION
    return bool(after.match(line[end:end + 60]) or before.search(line[max(0, start - 60):start]))


def _snippet(line: str, start: int, end: int, width: int = 160) -> str:
    if len(line) <= width:
        return line
    left = max(0, start - width // 2)
    right = min(len(line), left + width)
    return ("…" if left else "") + line[left:right].strip() + ("…" if right < len(line) else "")


def extract_skills_with_evidence(text: str) -> tuple[list[dict], list[dict]]:
    """
    Extract taxonomy skills from resume text.

    Returns (skills, excluded):
      skills   - one entry per canonical skill with sections, evidence strength and snippets
      excluded - mentions we deliberately did not count (negated, or ambiguous out of context)
    """
    found: dict[str, SkillEvidence] = {}
    excluded: list[dict] = []

    for section, line in split_sections(text):
        taken: list[tuple[int, int]] = []  # spans already claimed by a longer term
        for term, canonical, pattern in _TERM_INDEX:
            for match in pattern.finditer(line):
                start, end = match.span()
                if any(start < e and end > s for s, e in taken):
                    continue
                surface = match.group(0)

                if NEGATION_RE.search(line[:start]):
                    excluded.append({"skill": canonical, "section": section, "reason": "negated",
                                     "evidence": _snippet(line, start, end)})
                    taken.append((start, end))
                    continue

                if term in AMBIGUOUS_SKILLS and section != "skills" and not _ambiguous_ok(line, start, end):
                    # e.g. 'go' in 'go-to-market', 'C' as an initial, 'excel' as a verb
                    taken.append((start, end))
                    continue

                taken.append((start, end))
                item = found.setdefault(
                    canonical, SkillEvidence(skill=canonical, category=SKILL_TO_CATEGORY.get(canonical, "Other"))
                )
                item.sections.add(section)
                item.mention_count += 1
                item.surface_forms.add(surface.strip())
                strength = EVIDENCE_BY_SECTION.get(section, "mentioned")
                if EVIDENCE_RANK[strength] > EVIDENCE_RANK[item.evidence_strength]:
                    item.evidence_strength = strength
                if len(item.evidence) < 2:
                    snip = _snippet(line, start, end)
                    if snip not in item.evidence:
                        item.evidence.append(snip)

    # Drop negation records for skills that are also positively evidenced elsewhere.
    excluded = [e for e in excluded if e["skill"] not in found]
    skills = sorted(
        (s.to_dict() for s in found.values()),
        key=lambda d: (-EVIDENCE_RANK[d["evidence_strength"]], -d["mention_count"], d["skill"]),
    )
    return skills, excluded


# Soft skills in a job posting ("strong communication skills") are genuine
# requirements, so in job mode only words with a non-skill meaning stay ambiguous.
JOB_AMBIGUOUS_SKILLS: frozenset[str] = AMBIGUOUS_SKILLS - {
    "communication", "leadership", "teamwork", "collaboration", "adaptability",
}


def extract_skills_from_job_text(text) -> list[str]:
    """
    Skills required by a job posting (used to build the role and demand datasets).

    Same term index, aliases and boundaries as the resume extractor, so job and
    resume skills share one vocabulary. Differences from resume mode: no
    sections or evidence, no negation check, and soft skills are not ambiguous.
    """
    if not isinstance(text, str) or not text.strip():
        return []
    found: set[str] = set()
    for line in text.splitlines():
        lowered = line.casefold()
        taken: list[tuple[int, int]] = []
        for term, canonical, pattern in _TERM_INDEX:
            if _FIRST_WORD[term] not in lowered:  # cheap prefilter before the regex
                continue
            for match in pattern.finditer(line):
                start, end = match.span()
                if any(start < e and end > s for s, e in taken):
                    continue
                taken.append((start, end))
                if term in JOB_AMBIGUOUS_SKILLS and not _ambiguous_ok(line, start, end):
                    continue
                found.add(canonical)
    return sorted(found)


_FIRST_WORD = {term: term.split(" ")[0] for term, _, _ in _TERM_INDEX}
_COORDINATION = _coordination_regexes()


def extract_skills_legacy(text: str) -> list[str]:
    """
    The original notebook-07 extractor (lowercase text, \\b + re.escape(skill) + \\b,
    no aliases). It wrongly matches 'c' inside 'c++'/'c#' and 'go' in 'go-to-market'.
    Kept only so old and rebuilt datasets can be compared; do not use for new data.
    """
    if text is None:
        return []
    lowered = str(text).lower()
    return [
        skill
        for skill in _LEGACY_PATTERNS
        if _LEGACY_PATTERNS[skill].search(lowered)
    ]


_LEGACY_PATTERNS: dict[str, re.Pattern] = {
    skill: re.compile(r"\b" + re.escape(skill) + r"\b")
    for skills in SKILL_TAXONOMY.values()
    for skill in skills
}


# How skills are written in sentences shown to users.
_DISPLAY = {"sql": "SQL", "etl": "ETL", "html": "HTML", "css": "CSS", "php": "PHP", "c": "C", "r": "R",
            "mlops": "MLOps", "ci/cd": "CI/CD", "iot": "IoT", "nltk": "NLTK", "dbt": "dbt", "sap": "SAP",
            "javascript": "JavaScript", "typescript": "TypeScript", "postgresql": "PostgreSQL", "mysql": "MySQL",
            "mongodb": "MongoDB", "pytorch": "PyTorch", "tensorflow": "TensorFlow", "fastapi": "FastAPI",
            "numpy": "NumPy", "github": "GitHub", "graphql": "GraphQL", "power bi": "Power BI", "xgboost": "XGBoost",
            "rest api": "REST APIs", "c++": "C++", "c#": "C#", "amazon web services": "AWS", "microsoft azure": "Azure", "google cloud platform": "Google Cloud", "microsoft sql server": "SQL Server", "natural language processing": "NLP", "node.js": "Node.js", "asp.net": "ASP.NET", "opencv": "OpenCV"}


def display_skill(skill: str) -> str:
    return _DISPLAY.get(skill) or (skill[:1].upper() + skill[1:])
