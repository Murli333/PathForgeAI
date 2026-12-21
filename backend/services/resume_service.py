"""
Resume intelligence: validate an upload, extract its text, split it into
sections, extract skills with evidence and give deterministic feedback.

Pipeline:
    bytes -> validate_upload -> extract_text (PyMuPDF / DOCX XML)
          -> preprocess_text -> split_sections -> extract_skills_with_evidence
          -> build_resume_profile (profile + feedback)

Privacy: the resume is processed in memory and never written to disk or
logged. The profile returns booleans for contact details, not the details.
"""

from __future__ import annotations

import io
import re
import unicodedata
import zipfile
from pathlib import PurePath
from xml.etree import ElementTree

from core import config
from core.exceptions import FileTooLargeError, InvalidInputError, UnsupportedFileError
from services.skill_extraction import extract_skills_with_evidence, split_sections

ALLOWED_TYPES = {
    ".pdf": {"application/pdf", "application/x-pdf", "application/octet-stream", ""},
    ".docx": {
        "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
        "application/octet-stream",
        "application/zip",
        "",
    },
}
MAGIC_BYTES = {".pdf": b"%PDF", ".docx": b"PK\x03\x04"}
MAX_DOCX_XML_BYTES = 20 * 1024 * 1024  # guard against zip bombs

EMAIL_RE = re.compile(r"[\w.+-]+@[\w-]+\.[\w.-]+")
PHONE_RE = re.compile(r"(?:\+?\d[\d\s().-]{8,}\d)")
LINKEDIN_RE = re.compile(r"linkedin\.com", re.I)
GITHUB_RE = re.compile(r"github\.com", re.I)
QUANTIFIED_RE = re.compile(r"\d+(?:\.\d+)?\s?(?:%|percent|x\b|k\b|m\b|ms\b|users|customers|hours|days)|\$\s?\d", re.I)
BULLET_PREFIX_RE = re.compile(r"^[\s•·●▪◦\-*–]+")


# ---------------------------------------------------------------------------
# Stage 1: validation
# ---------------------------------------------------------------------------
def validate_upload(filename: str | None, content_type: str | None, data: bytes) -> str:
    """Return the validated extension ('.pdf' or '.docx') or raise."""
    ext = PurePath(filename or "").suffix.lower()
    if ext not in ALLOWED_TYPES:
        raise UnsupportedFileError("Only PDF and DOCX resumes are supported.")
    if (content_type or "").split(";")[0].strip().lower() not in ALLOWED_TYPES[ext]:
        raise UnsupportedFileError(f"File type {content_type!r} does not match a {ext} resume.")
    if not data:
        raise InvalidInputError("The uploaded file is empty.")
    max_bytes = int(config.MAX_RESUME_SIZE_MB * 1024 * 1024)
    if len(data) > max_bytes:
        raise FileTooLargeError(f"Resume exceeds the {config.MAX_RESUME_SIZE_MB:g} MB limit.")
    if not data.startswith(MAGIC_BYTES[ext]):
        raise UnsupportedFileError(f"File content is not a valid {ext} document.")
    return ext


# ---------------------------------------------------------------------------
# Stage 2: text extraction
# ---------------------------------------------------------------------------
def extract_text_pdf(data: bytes) -> str:
    import fitz  # PyMuPDF; imported lazily so the API starts without it

    try:
        doc = fitz.open(stream=data, filetype="pdf")
    except Exception as exc:
        raise InvalidInputError("The PDF could not be opened; it may be corrupted.") from exc
    with doc:
        if doc.needs_pass:
            raise InvalidInputError("Password-protected PDFs are not supported.")
        if doc.page_count > config.MAX_RESUME_PAGES:
            raise InvalidInputError(f"Resume has more than {config.MAX_RESUME_PAGES} pages.")
        # sort=True keeps reading order for multi-column layouts more stable
        return "\n".join(page.get_text("text", sort=True) for page in doc)


def extract_text_docx(data: bytes) -> str:
    ns = "{http://schemas.openxmlformats.org/wordprocessingml/2006/main}"
    try:
        with zipfile.ZipFile(io.BytesIO(data)) as zf:
            info = zf.getinfo("word/document.xml")
            if info.file_size > MAX_DOCX_XML_BYTES:
                raise InvalidInputError("The DOCX document is too large to process.")
            xml = zf.read(info)
    except (zipfile.BadZipFile, KeyError) as exc:
        raise InvalidInputError("The DOCX file could not be read; it may be corrupted.") from exc

    root = ElementTree.fromstring(xml)
    lines = []
    for para in root.iter(f"{ns}p"):
        parts = []
        for node in para.iter():
            if node.tag == f"{ns}t" and node.text:
                parts.append(node.text)
            elif node.tag == f"{ns}tab":
                parts.append("\t")
            elif node.tag in (f"{ns}br", f"{ns}cr"):
                parts.append("\n")
        lines.append("".join(parts))
    return "\n".join(lines)


def extract_text(ext: str, data: bytes) -> str:
    return extract_text_pdf(data) if ext == ".pdf" else extract_text_docx(data)


# ---------------------------------------------------------------------------
# Stage 3: preprocessing
# ---------------------------------------------------------------------------
def preprocess_text(text: str) -> str:
    """Normalise unicode and whitespace per line. Content and negations are kept."""
    text = unicodedata.normalize("NFKC", text).replace("\u00a0", " ")
    lines = []
    for line in text.splitlines():
        cleaned = re.sub(r"[ \t]+", " ", line).strip()
        if cleaned:
            lines.append(cleaned)
    return "\n".join(lines)


# ---------------------------------------------------------------------------
# Stage 4/5: skills + structured profile + feedback
# ---------------------------------------------------------------------------
def _feedback(sections: dict[str, list[str]], skills: list[dict], word_count: int, contact: dict) -> list[dict]:
    """Rule-based feedback. Every item cites the check that produced it."""
    items: list[dict] = []

    def add(severity: str, check: str, message: str, skills_list: list[str] | None = None):
        items.append({"severity": severity, "check": check, "message": message, "skills": skills_list or []})

    if word_count < 60:
        add("high", "text_extraction",
            "Very little text could be read. If this is a scanned or image-only PDF, export a text-based PDF; OCR is not supported yet.")
    if "skills" not in sections:
        add("medium", "skills_section", "No skills section was detected. Add a clearly titled 'Skills' section so recruiters and ATS parsers find your stack.")
    if "experience" not in sections and "projects" not in sections:
        add("high", "evidence_sections", "No experience or projects section was detected. Skills without a project or role behind them carry little weight.")

    listed_only = [s["skill"] for s in skills if s["evidence_strength"] == "listed"]
    if listed_only:
        add("medium", "unsupported_skills",
            "These skills appear only in your skills list. Show each one in a project or experience bullet, if you have actually used it.",
            listed_only)

    bullets = sections.get("experience", []) + sections.get("projects", [])
    quantified = sum(1 for line in bullets if QUANTIFIED_RE.search(line))
    if bullets and quantified < 2:
        add("medium", "quantified_impact",
            f"Only {quantified} experience/project line(s) state a measurable result. Where you have real numbers (latency, accuracy, users, time saved), add them.")

    if word_count > 1200:
        add("low", "length", f"The resume has about {word_count} words; most early-career tech resumes fit in one page (roughly 400-700 words).")
    elif 60 <= word_count < 200:
        add("low", "length", f"The resume has about {word_count} words, which may be too little to show your work.")

    if not contact["email"]:
        add("medium", "contact", "No email address was detected.")
    if not contact["github"] and any(s["category"] != "Soft Skills" for s in skills):
        add("low", "contact", "No GitHub link was detected. For technical roles a GitHub or portfolio link helps reviewers check your projects.")
    if not skills:
        add("high", "skills_found", "No skills from the PathForge skill taxonomy were found.")
    return items


def build_resume_profile(raw_text: str) -> dict:
    text = preprocess_text(raw_text)
    section_lines: dict[str, list[str]] = {}
    for section, line in split_sections(text):
        section_lines.setdefault(section, []).append(BULLET_PREFIX_RE.sub("", line))

    skills, excluded = extract_skills_with_evidence(text)
    word_count = len(text.split())
    contact = {
        "email": bool(EMAIL_RE.search(text)),
        "phone": bool(PHONE_RE.search(text)),
        "linkedin": bool(LINKEDIN_RE.search(text)),
        "github": bool(GITHUB_RE.search(text)),
    }

    by_category: dict[str, list[str]] = {}
    for s in skills:
        by_category.setdefault(s["category"], []).append(s["skill"])

    strength_counts = {k: 0 for k in ("demonstrated", "certified", "listed", "mentioned")}
    for s in skills:
        strength_counts[s["evidence_strength"]] += 1

    return {
        "word_count": word_count,
        "sections_found": sorted(k for k in section_lines if k != "header"),
        "contact_details_present": contact,
        "skill_count": len(skills),
        "skills": skills,
        "skills_by_category": dict(sorted(by_category.items())),
        "evidence_summary": strength_counts,
        "excluded_mentions": excluded,
        "feedback": _feedback(section_lines, skills, word_count, contact),
        # kept for semantic matching; callers decide whether to return it
        "_text": text,
    }


def parse_resume(filename: str | None, content_type: str | None, data: bytes) -> dict:
    ext = validate_upload(filename, content_type, data)
    raw = extract_text(ext, data)
    profile = build_resume_profile(raw)
    profile["file_type"] = ext.lstrip(".")
    return profile


def public_profile(profile: dict) -> dict:
    """Profile without internal fields (the full text is not echoed back)."""
    return {k: v for k, v in profile.items() if not k.startswith("_")}
