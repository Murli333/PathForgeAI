"""Request schemas for the Job Hunter agent."""

from __future__ import annotations

from typing import Literal

from pydantic import BaseModel, Field

ProfileId = Field(min_length=8, max_length=64, pattern=r"^[A-Za-z0-9-]+$",
                  description="Random id kept in the browser; it only separates one browser profile from another.")
JobKey = Field(min_length=3, max_length=200)


class HunterBase(BaseModel):
    profile_id: str = ProfileId
    permissions: list[str] = Field(default_factory=list, max_length=10)


class FindRequest(HunterBase):
    target_role: str | None = Field(default=None, max_length=200)
    current_skills: list[str] = Field(default_factory=list, max_length=300)
    skill_evidence: dict[str, str] = Field(default_factory=dict)


class PrepareRequest(FindRequest):
    job_keys: list[str] = Field(min_length=1, max_length=10)


class ApprovalItem(BaseModel):
    job_key: str = JobKey
    package_hash: str = Field(min_length=64, max_length=64)


class ApproveRequest(BaseModel):
    profile_id: str = ProfileId
    items: list[ApprovalItem] = Field(min_length=1, max_length=10)
    confirmed: bool = Field(description="Must be true: the user's explicit yes.")


class ApplyRequest(HunterBase):
    approval_id: str = Field(min_length=8, max_length=64)


class ApplicationAction(BaseModel):
    profile_id: str = ProfileId
    job_key: str = JobKey


class ProfileOnly(BaseModel):
    profile_id: str = ProfileId


class AccountRequest(BaseModel):
    """The user's answer for the employer behind a job. There is no password field, by design."""

    profile_id: str = ProfileId
    job_key: str = JobKey
    has_account: bool
    check: Literal["passed", "compromised"] | None = Field(
        default=None, description="Outcome of the in-browser breach check for this employer's password.")


class ForgetAccountRequest(BaseModel):
    profile_id: str = ProfileId
    employer: str = Field(min_length=1, max_length=200)


class PwnedRangeRequest(BaseModel):
    prefix: str = Field(pattern=r"^[0-9A-Fa-f]{5}$",
                        description="First 5 hex characters of the SHA-1 hash, computed in the browser.")
