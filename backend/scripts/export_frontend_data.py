"""
Refresh frontend/src/data/rawDatasets.json from the CSVs in data/.

The frontend uses this file as offline/mock fallback data. Only the data
changes: same keys, same field names, same formatting (2-space indent, CRLF,
NaN -> null). The 'ai_exposure' section is left as it is because its source
(ai_exposure_results.csv) did not change.

Run from the backend folder after build_skill_graph.py and build_example_outputs.py:
    python scripts/export_frontend_data.py
"""

from __future__ import annotations

import json
import sys
from pathlib import Path

import pandas as pd

sys.path.insert(0, str(Path(__file__).resolve().parents[1]))

from core import config  # noqa: E402

TARGET = config.PROJECT_ROOT / "frontend" / "src" / "data" / "rawDatasets.json"


def records(df: pd.DataFrame) -> list[dict]:
    df = df.drop(columns=[c for c in df.columns if str(c).startswith("Unnamed:")])
    return json.loads(df.to_json(orient="records", double_precision=15))


def main() -> None:
    current = json.loads(TARGET.read_text(encoding="utf-8"))
    roles = pd.read_csv(config.ROLE_SKILL_PATH)

    updated = {
        "roles": sorted(roles["role"].astype(str).str.strip().unique().tolist()),
        "skill_demand": records(pd.read_csv(config.SKILL_DEMAND_PATH)),
        "ai_exposure": current["ai_exposure"],
        "role_priorities": records(pd.read_csv(config.DATA_DIR / "role_skill_priorities.csv")),
        "learning_roadmap": records(pd.read_csv(config.DATA_DIR / "learning_roadmap.csv")),
    }
    assert list(updated) == list(current), "rawDatasets.json keys changed unexpectedly"

    text = json.dumps(updated, indent=2, ensure_ascii=False).replace("\n", "\r\n")
    TARGET.write_bytes(text.encode("utf-8"))
    print(f"Wrote {TARGET.name}: {len(updated['roles'])} roles, {len(updated['skill_demand'])} skills, "
          f"{len(updated['role_priorities'])} example priorities")


if __name__ == "__main__":
    main()
