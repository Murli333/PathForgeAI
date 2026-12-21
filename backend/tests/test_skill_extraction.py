from services.skill_extraction import (
    CANONICAL_SKILLS,
    extract_skills_from_job_text,
    SKILL_TAXONOMY,
    extract_skills_legacy,
    extract_skills_with_evidence,
    normalise_skill,
    normalise_skill_list,
)


def skills_of(text):
    found, excluded = extract_skills_with_evidence(text)
    return {s["skill"]: s for s in found}, excluded


def test_taxonomy_matches_notebooks():
    assert len(SKILL_TAXONOMY) == 21
    assert "amazon web services" in CANONICAL_SKILLS


def test_aliases_and_case():
    assert normalise_skill("AWS") == "amazon web services"
    assert normalise_skill("  Scikit Learn ") == "scikit-learn"
    assert normalise_skill("K8s") == "kubernetes"
    assert normalise_skill("PYTHON") == "python"
    assert normalise_skill("cv") is None          # ambiguous alias explicitly ignored
    assert normalise_skill("Some Niche Tool") == "some niche tool"  # unknown kept, not dropped


def test_duplicates_collapse():
    assert normalise_skill_list(["Python", "python", "AWS", "Amazon Web Services"]) == ["python", "amazon web services"]


def test_cpp_does_not_imply_c():
    found, _ = skills_of("PROJECTS\nWrote a ray tracer in C++ and a CLI in C#")
    assert "c++" in found and "c#" in found
    assert "c" not in found


def test_ambiguous_word_needs_list_context():
    found, _ = skills_of("EXPERIENCE\nLed the go-to-market plan and helped excel at onboarding")
    assert "go" not in found and "excel" not in found
    found, _ = skills_of("Skills: Go, Excel, R")
    assert {"go", "excel", "r"} <= set(found)


def test_vue_alias_not_matched_inside_vue_js():
    found, _ = skills_of("Skills: Vue.js")
    assert set(found) == {"vue.js"}


def test_negation_is_excluded():
    found, excluded = skills_of("SUMMARY\nNo experience with Docker so far.\nSkills: Python")
    assert "docker" not in found
    assert excluded[0]["skill"] == "docker" and excluded[0]["reason"] == "negated"


def test_evidence_strength_by_section():
    text = "Skills: Python, Tableau\nPROJECTS\nBuilt a forecasting model in Python"
    found, _ = skills_of(text)
    assert found["python"]["evidence_strength"] == "demonstrated"
    assert found["tableau"]["evidence_strength"] == "listed"
    assert set(found["python"]["sections"]) == {"skills", "projects"}


def test_tech_stack_line_inside_project_stays_in_project():
    found, _ = skills_of("PROJECTS\nChat app\nTech stack: React, Firebase\nRealtime messaging")
    assert found["react"]["evidence_strength"] == "demonstrated"


def test_legacy_extractor_matches_notebook_behaviour():
    # The notebook regex \bc\b matches the 'c' in 'c++'; the legacy function must keep that.
    assert "c" in extract_skills_legacy("Experience with C++ required")
    assert "python" in extract_skills_legacy("PYTHON developer")


def test_job_text_c_and_cpp():
    f = extract_skills_from_job_text
    assert f("Strong in C/C++, Linux internals") == ["c", "c++", "linux"]
    assert f("experience (C or C++)") == ["c", "c++"]
    assert f("Python or R preferred") == ["python", "r"]
    assert f("Proficient in C++ and Java") == ["c++", "java"]


def test_job_text_false_positives():
    f = extract_skills_from_job_text
    assert f("Led the go-to-market plan") == []
    assert f("A grade of C or better, R and D budget") == []
    assert f("Partner with C-level executives") == []


def test_job_text_aliases_and_soft_skills():
    assert extract_skills_from_job_text("Deploy on AWS with k8s. Strong communication skills.") == \
        ["amazon web services", "communication", "kubernetes"]
