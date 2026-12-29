from conftest import SAMPLE_RESUME, make_docx


def test_health_and_roles(client):
    assert client.get("/health").json() == {"status": "healthy"}
    roles = client.get("/roles").json()
    from core import data_store

    assert roles["count"] == len(data_store.list_roles()) > 100
    assert "Data Architect" in roles["roles"]


def test_analyze_and_errors(client):
    ok = client.post("/analyze", json={"target_role": "Data Architect", "current_skills": ["Python", "SQL"]})
    assert ok.status_code == 200
    assert client.post("/analyze", json={"target_role": "Nope", "current_skills": []}).status_code == 404
    assert client.post("/analyze", json={"target_role": ""}).status_code == 422


def test_roadmap_contract(client):
    body = client.post("/roadmap", json={"target_role": "Data Architect", "current_skills": [], "max_skills": 5}).json()
    assert set(body) == {"target_role", "roadmap_steps", "roadmap", "note"}
    assert set(body["roadmap"][0]) == {"step", "skill", "phase", "requirement_level", "role_demand_pct", "priority_score"}
    assert client.post("/roadmap", json={"target_role": "x", "max_skills": 0}).status_code == 422


def test_roles_match_and_resilience(client):
    body = client.post("/roles/match", json={"current_skills": ["python", "sql"], "use_semantic": False, "top_k": 3}).json()
    assert len(body["roles"]) == 3 and body["roles"][0]["rank"] == 1
    res = client.post("/resilience", json={"skills": ["python", "AWS"]}).json()
    assert res["skills"][1]["skill"] == "amazon web services"


def test_resume_parse_endpoint(client):
    docx = make_docx(SAMPLE_RESUME)
    mime = "application/vnd.openxmlformats-officedocument.wordprocessingml.document"
    resp = client.post("/resume/parse", files={"file": ("cv.docx", docx, mime)})
    assert resp.status_code == 200
    body = resp.json()
    assert "_text" not in body and body["skill_count"] > 0
    bad = client.post("/resume/parse", files={"file": ("cv.exe", b"MZ", "application/octet-stream")})
    assert bad.status_code == 415


def test_cors_for_vite_dev_server(client):
    resp = client.options("/analyze", headers={
        "Origin": "http://localhost:5173", "Access-Control-Request-Method": "POST"})
    assert resp.headers.get("access-control-allow-origin") == "http://localhost:5173"


def test_trending_skills_are_real_and_technical(client):
    body = client.get("/skills/trending", params={"limit": 10}).json()
    names = [s["name"] for s in body["skills"]]
    assert len(names) == 10 and names[0] == "Python"            # most asked-for technical skill in the data
    assert "Communication" not in names                          # soft skills are left out
    assert all(s["outlook_label"] for s in body["skills"][:3])
    assert client.get("/skills/trending", params={"limit": 999}).status_code == 422
