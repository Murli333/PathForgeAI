import io
import os
import sys
import zipfile
from pathlib import Path

import pytest

BACKEND_DIR = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(BACKEND_DIR))

# Never call a real LLM from tests.
os.environ["LLM_PROVIDER"] = "none"
os.environ.setdefault("HF_HUB_OFFLINE", "1")


class FakeLLM:
    """Returns a canned explanation; records the prompt it was given."""

    name = "fake-llm"

    def __init__(self, reply: str = "Where you stand\nGood progress.\nStart here\nKeep going.", error=None):
        self.reply = reply
        self.error = error
        self.prompts: list[str] = []

    def generate(self, system_instruction: str, prompt: str) -> str:
        self.prompts.append(prompt)
        if self.error:
            raise self.error
        return self.reply


class FakeToolLLM:
    """Scripted tool-calling model: calls the given tools in order, then returns `reply`."""

    name = "fake-tool-llm"

    def __init__(self, plan, reply, rewrite=None, error=None):
        self.plan, self.reply, self.rewrite, self.error = plan, reply, rewrite, error
        self.seen_messages = None
        self.tool_results = []

    def run_tools(self, system_instruction, messages, tools, executor, max_steps=4, temperature=None):
        from integrations.llm.client import ToolRun

        if self.error:
            raise self.error
        self.system, self.seen_messages = system_instruction, messages
        calls = []
        for name, args in self.plan:
            result = executor(name, args)
            self.tool_results.append(result)
            calls.append({"name": name, "args": args, "status": "error" if "error" in result else "ok", "duration_ms": 1.0})
        return ToolRun(text=self.reply, calls=calls)

    def generate(self, system_instruction, prompt):
        return self.rewrite or self.reply


@pytest.fixture
def fake_llm():
    return FakeLLM()


@pytest.fixture(scope="session")
def client():
    from fastapi.testclient import TestClient

    from main import app

    return TestClient(app)


SAMPLE_RESUME = """Asha Rao | asha@example.com | github.com/asha
SUMMARY
Final-year computer science student. No experience with Kubernetes yet.
Technical Skills: Python, SQL, Pandas, NumPy, sklearn, Git, Power BI, C, C++
PROJECTS
Sales forecasting: built an XGBoost model in Python with feature engineering, improving MAPE by 12%
Dashboard: Tableau dashboard over PostgreSQL data
EXPERIENCE
Data Analyst Intern - automated weekly reporting with Python and SQL, saving 6 hours per week
EDUCATION
B.Tech Computer Science
"""


def make_docx(text: str) -> bytes:
    """Minimal valid DOCX containing one paragraph per line."""
    paras = "".join(
        f'<w:p><w:r><w:t xml:space="preserve">{line}</w:t></w:r></w:p>' for line in text.splitlines()
    )
    document = (
        '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
        '<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">'
        f"<w:body>{paras}</w:body></w:document>"
    )
    buf = io.BytesIO()
    with zipfile.ZipFile(buf, "w") as zf:
        zf.writestr("[Content_Types].xml", "<Types/>")
        zf.writestr("word/document.xml", document)
    return buf.getvalue()


def make_pdf(text: str) -> bytes:
    import fitz

    doc = fitz.open()
    page = doc.new_page()
    page.insert_text((50, 60), text, fontsize=9)
    data = doc.tobytes()
    doc.close()
    return data
