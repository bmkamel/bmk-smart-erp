#!/usr/bin/env python3
"""Structural blueprint guard; not product acceptance or review evidence."""
import json
import pathlib
import re

root = pathlib.Path(__file__).resolve().parents[2]
doc = (root / "docs/blueprint/FINAL_BLUEPRINT_AR_EN.md").read_text(encoding="utf-8")
data = json.loads((root / "docs/blueprint/DECISION_REGISTER_V2.json").read_text(encoding="utf-8"))
expected = [f"DEC-V2-{i:03d}" for i in range(1, 191)]
rows = re.findall(r"^\| (DEC-V2-\d{3}) \| ([^|]+) \| ([^|]+) \| Approved \| Approved \| Pending \| Pending \|$", doc, re.M)
decisions = data["decisions"]
assert [row[0] for row in rows] == expected, "Missing/duplicate/out-of-order document IDs"
assert [d["id"] for d in decisions] == expected, "Registry ID mismatch"
assert data["status"] == "review_candidate", "Review status requires explicit review evidence"
for row, d in zip(rows, decisions):
    assert row[1].strip() == d["section"] and row[2].strip() == d["decision"], d["id"]
    assert d["owner_design"] == d["chatgpt_design"] == "approved_in_conversation", d["id"]
    assert d["baz_exact_revision"] == d["codex_exact_revision"] == "pending", d["id"]
    assert d["implementation_acceptance"] == "not_inferred", d["id"]
for section in ["0", *"ABCDEFGHIJK"]:
    assert re.search(r"^## " + section + r"\. ", doc, re.M), section
for marker in ["0/106", "mockups.html", "S0", "S9", "ADR-001", "ADR-007", "Not a production acceptance or three-party ratification"]:
    assert marker in doc, marker
print("blueprint guard OK: 190 sequential IDs, matching registry, 12 sections and pending independent review; structural only")
