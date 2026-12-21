import pytest

from conftest import SAMPLE_RESUME, make_docx, make_pdf
from core import config
from core.exceptions import FileTooLargeError, InvalidInputError, UnsupportedFileError
from services.resume_service import build_resume_profile, parse_resume, public_profile, validate_upload

DOCX_MIME = "application/vnd.openxmlformats-officedocument.wordprocessingml.document"


def test_docx_parsing_extracts_skills():
    profile = parse_resume("cv.docx", DOCX_MIME, make_docx(SAMPLE_RESUME))
    skills = {s["skill"]: s for s in profile["skills"]}
    assert profile["file_type"] == "docx"
    assert skills["python"]["evidence_strength"] == "demonstrated"
    assert skills["scikit-learn"]["evidence_strength"] == "listed"
    assert "kubernetes" not in skills
    assert {"skills", "projects", "experience", "education"} <= set(profile["sections_found"])


def test_pdf_parsing_extracts_skills():
    profile = parse_resume("cv.pdf", "application/pdf", make_pdf(SAMPLE_RESUME))
    assert "python" in {s["skill"] for s in profile["skills"]}


def test_public_profile_hides_text_and_contact_values():
    profile = public_profile(build_resume_profile(SAMPLE_RESUME))
    assert "_text" not in profile
    assert profile["contact_details_present"]["email"] is True
    assert "asha@example.com" not in str(profile["contact_details_present"])


def test_feedback_flags_listed_only_skills():
    profile = build_resume_profile(SAMPLE_RESUME)
    unsupported = next(f for f in profile["feedback"] if f["check"] == "unsupported_skills")
    assert "power bi" in unsupported["skills"]
    assert "python" not in unsupported["skills"]


@pytest.mark.parametrize("name,mime,data,error", [
    ("cv.txt", "text/plain", b"hello", UnsupportedFileError),
    ("cv.pdf", "application/pdf", b"", InvalidInputError),
    ("cv.pdf", "application/pdf", b"PK\x03\x04 not a pdf", UnsupportedFileError),
    ("cv.docx", "image/png", b"PK\x03\x04", UnsupportedFileError),
])
def test_validation_rejects_bad_uploads(name, mime, data, error):
    with pytest.raises(error):
        validate_upload(name, mime, data)


def test_size_limit(monkeypatch):
    monkeypatch.setattr(config, "MAX_RESUME_SIZE_MB", 0.0001)
    with pytest.raises(FileTooLargeError):
        validate_upload("cv.pdf", "application/pdf", b"%PDF" + b"0" * 500)


def test_corrupted_pdf():
    with pytest.raises(InvalidInputError):
        parse_resume("cv.pdf", "application/pdf", b"%PDF-1.7 garbage")


def test_image_only_resume_gets_feedback():
    profile = build_resume_profile("John Smith")
    assert any(f["check"] == "text_extraction" for f in profile["feedback"])
