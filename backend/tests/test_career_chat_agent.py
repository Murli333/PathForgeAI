from agents.career_chat_agent import CareerChatAgent, split_follow_ups
from conftest import FakeToolLLM
from core.exceptions import ServiceUnavailableError
from tools.career_tools import ChatContext, execute_tool, resolve_role

CTX = ChatContext(target_role="Data Architect", current_skills=["python", "sql", "git"])


def test_tools_return_grounded_data():
    gap = execute_tool(CTX, "get_skill_gap", {})
    assert gap["role"] == "Data Architect" and 0 <= gap["readiness_pct"] <= 100
    roadmap = execute_tool(CTX, "get_learning_roadmap", {"max_steps": 5})
    assert len(roadmap["steps"]) == 5 and roadmap["start_here"]["skill"] == roadmap["steps"][0]["skill"]
    insight = execute_tool(CTX, "get_skill_insights", {"skills": ["SQL", "AWS"]})
    assert [s["skill"] for s in insight["skills"]] == ["sql", "amazon web services"]
    assert insight["skills"][0]["user_has_it"] is True


def test_tool_errors_are_returned_not_raised():
    assert "error" in execute_tool(CTX, "no_such_tool", {})
    assert "error" in execute_tool(CTX, "get_role_requirements", {"role": "Underwater Basket Weaver"})
    # unexpected arguments are dropped, not passed through
    assert "error" not in execute_tool(CTX, "get_skill_gap", {"role": "Data Engineer", "drop_table": "x"})


def test_role_resolution_is_forgiving():
    assert resolve_role("data engineer", CTX)[0] == "Data Engineer"
    role, note = resolve_role("Data Enginer", CTX)
    assert role == "Data Engineer" and "interpreted" in note


def test_grounded_reply_with_follow_ups():
    gap = execute_tool(CTX, "get_skill_gap", {})
    reply = (f"You cover {gap['readiness_pct']}% of what Data Architect postings ask for. Start with ETL.\n"
             "FOLLOW_UPS: Why ETL first? | How about Azure? | Which roles fit me?")
    llm = FakeToolLLM(plan=[("get_skill_gap", {})], reply=reply)
    out = CareerChatAgent(llm).chat("where do I start?", [{"role": "user", "content": "hi"}, {"role": "assistant", "content": "hello"}], CTX)
    assert out["source"] == "fake-tool-llm" and out["note"] is None
    assert "FOLLOW_UPS" not in out["reply"]
    assert out["follow_ups"] == ["Why ETL first?", "How about Azure?", "Which roles fit me?"]
    assert out["tool_calls"][0]["name"] == "get_skill_gap"
    assert llm.seen_messages[-1] == {"role": "user", "content": "where do I start?"}   # history passed through
    assert "Data Architect" in llm.system and "python" in llm.system                   # context in system prompt


def test_invented_numbers_are_rewritten_or_replaced():
    bad = "You will earn 145000 dollars and get hired in 3 weeks with 87% certainty."
    fixed = "Focus on ETL first; it builds on the SQL you already have."
    out = CareerChatAgent(FakeToolLLM(plan=[], reply=bad, rewrite=fixed)).chat("salary?", [], CTX)
    assert out["reply"] == fixed and "rewritten" in out["note"]
    out = CareerChatAgent(FakeToolLLM(plan=[], reply=bad)).chat("salary?", [], CTX)
    assert out["source"] == "fallback" and "145000" not in out["reply"]


def test_numbers_from_user_message_are_allowed():
    out = CareerChatAgent(FakeToolLLM(plan=[], reply="With 12 hours a week you can make steady progress.")).chat(
        "I have 12 hours a week", [], CTX)
    assert out["source"] == "fake-tool-llm"


def test_markdown_is_stripped():
    out = CareerChatAgent(FakeToolLLM(plan=[], reply="**ETL** first.\n### Why\n* it matters")).chat("hi", [], CTX)
    assert "**" not in out["reply"] and "###" not in out["reply"] and "- it matters" in out["reply"]


def test_provider_failure_uses_question_aware_fallback():
    llm = FakeToolLLM(plan=[], reply="", error=ServiceUnavailableError("timeout"))
    compare = CareerChatAgent(llm).chat("Is data engineer easier than data architect for me?", [], CTX)
    assert compare["source"] == "fallback" and "Data Engineer" in compare["reply"]
    skill = CareerChatAgent(llm).chat("Will AI replace SQL?", [], CTX)
    assert skill["tool_calls"][0]["name"] == "get_skill_insights"
    start = CareerChatAgent(None).chat("what should I learn first", [], CTX)
    assert "Start with" in start["reply"] and "No LLM configured" in start["note"]


def test_split_follow_ups_handles_missing_line():
    assert split_follow_ups("Just an answer.") == ("Just an answer.", [])


def test_chat_endpoint(client):
    from main import app
    from routers.agents import get_chat_agent

    app.dependency_overrides[get_chat_agent] = lambda: CareerChatAgent(
        FakeToolLLM(plan=[("find_matching_roles", {"top_k": 3})], reply="Data roles suit you.\nFOLLOW_UPS: a | b | c"))
    try:
        resp = client.post("/agents/chat", json={
            "message": "which roles fit me?", "target_role": "Data Architect", "current_skills": ["python", "sql"],
            "history": [{"role": "assistant", "content": "Hi!"}]})
        assert resp.status_code == 200, resp.text
        assert resp.json()["follow_ups"] == ["a", "b", "c"]
        assert client.post("/agents/chat", json={"message": ""}).status_code == 422
    finally:
        app.dependency_overrides.clear()


def test_rounded_numbers_are_allowed():
    gap = execute_tool(CTX, "get_skill_gap", {})
    pct = gap["readiness_pct"]
    import math
    reply = f"You cover over {math.floor(pct)}% (about {round(pct)}%) of the requirements."
    out = CareerChatAgent(FakeToolLLM(plan=[("get_skill_gap", {})], reply=reply)).chat("how ready am I?", [], CTX)
    assert out["note"] is None
