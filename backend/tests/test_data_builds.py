"""Regression checks for the offline data builders."""

from pathlib import Path

import pandas as pd
import pytest

from core import config, data_store
from scripts.build_example_outputs import TEST_RESUME, build
from scripts.build_skill_graph import duplicate_flags
from services.skill_extraction import extract_skills_legacy

LEGACY = config.DATA_DIR / "legacy_v1"


def test_duplicate_flags_keep_first_occurrence():
    jobs = pd.DataFrame({
        "title": ["Data Analyst", "Data Analyst ", "Data Engineer", "Data Analyst", "Data Analyst"],
        "description": ["Need SQL.", "need   sql.", "Need SQL.", "Need Python.", None],
    })
    dup_text, dup_role = duplicate_flags(jobs)
    assert dup_text.tolist() == [False, True, True, False, False]   # same text anywhere
    assert dup_role.tolist() == [False, True, False, False, False]  # same title + text


def test_role_graph_has_no_repost_inflation():
    js = pd.read_csv(config.JOB_SKILLS_PATH)
    assert {"duplicate_text", "duplicate_in_role"} <= set(js.columns)
    roles = data_store.load_role_skills()
    unique = js[~js["duplicate_in_role"] & js["skills"].notna()].groupby("title").size()
    for role, count in roles.groupby("role")["role_job_count"].first().items():
        assert unique[role] == count


@pytest.mark.skipif(not (LEGACY / "role_skill_priorities.csv").exists(), reason="legacy snapshot not present")
def test_example_builder_reproduces_notebook_10(tmp_path):
    for name in ("req_skill_graph.csv", "skill_demand.csv"):
        (tmp_path / name).write_bytes((LEGACY / name).read_bytes())
    (tmp_path / "ai_exposure_results.csv").write_bytes(config.AI_EXPOSURE_PATH.read_bytes())
    priorities, roadmap = build(tmp_path, set(extract_skills_legacy(TEST_RESUME)))
    pd.testing.assert_frame_equal(priorities, pd.read_csv(LEGACY / "role_skill_priorities.csv"), check_dtype=False)
    pd.testing.assert_frame_equal(roadmap, pd.read_csv(LEGACY / "learning_roadmap.csv"), check_dtype=False)
