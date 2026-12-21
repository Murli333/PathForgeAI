"""Resume upload and parsing (processed in memory, never stored)."""

from fastapi import APIRouter, File, UploadFile

from core import config
from core.exceptions import FileTooLargeError
from schemas.resume import ResumeProfile
from services.resume_service import parse_resume, public_profile

router = APIRouter(prefix="/resume", tags=["resume"])


def read_upload(file: UploadFile) -> bytes:
    """Read at most the size limit + 1 byte, so an oversized upload is rejected without loading it all."""
    limit = int(config.MAX_RESUME_SIZE_MB * 1024 * 1024)
    data = file.file.read(limit + 1)
    if len(data) > limit:
        raise FileTooLargeError(f"Resume exceeds the {config.MAX_RESUME_SIZE_MB:g} MB limit.")
    return data


@router.post("/parse", response_model=ResumeProfile)
def parse_resume_endpoint(file: UploadFile = File(..., description="PDF or DOCX resume")):
    profile = parse_resume(file.filename, file.content_type, read_upload(file))
    return public_profile(profile)
