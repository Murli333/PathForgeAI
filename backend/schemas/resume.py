"""Schemas for the parsed resume profile."""

from __future__ import annotations

from typing import Literal

from pydantic import BaseModel


class ExtractedSkill(BaseModel):
    skill: str
    category: str
    evidence_strength: Literal["demonstrated", "certified", "listed", "mentioned"]
    sections: list[str]
    mention_count: int
    surface_forms: list[str]
    evidence: list[str]


class ExcludedMention(BaseModel):
    skill: str
    section: str
    reason: str
    evidence: str


class FeedbackItem(BaseModel):
    severity: Literal["high", "medium", "low"]
    check: str
    message: str
    skills: list[str]


class ResumeProfile(BaseModel):
    file_type: str | None = None
    word_count: int
    sections_found: list[str]
    contact_details_present: dict[str, bool]
    skill_count: int
    skills: list[ExtractedSkill]
    skills_by_category: dict[str, list[str]]
    evidence_summary: dict[str, int]
    excluded_mentions: list[ExcludedMention]
    feedback: list[FeedbackItem]
