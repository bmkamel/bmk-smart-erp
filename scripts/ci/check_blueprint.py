#!/usr/bin/env python3
"""Guard: ratified Blueprint must stay present and complete (sections 44-59)."""
import pathlib, sys
p = pathlib.Path("docs/blueprint/FINAL_BLUEPRINT_AR_EN.md")
t = p.read_text(encoding="utf-8")
missing = [s for s in [f"## {n}." for n in range(44, 60)] if s not in t]
for marker in ["0/106", "مصدر حقيقة", "mockups.html"]:
    if marker not in t:
        missing.append(marker)
if missing:
    print("blueprint guard FAILED, missing:", missing); sys.exit(1)
print("blueprint guard OK: sections 44-59 present")
