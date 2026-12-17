#!/usr/bin/env python3
"""Guard: required-check workflows must never path-filter at the trigger.

A workflow with `paths-ignore: docs/**, **/*.md` never reports on docs-only
PRs, so branch protection deadlocks merge forever (2026-12-17 incident).
Filter inside the job instead and always report success for docs-only.
"""
import pathlib, sys
bad = []
for wf in sorted(pathlib.Path(".github/workflows").glob("*.yml")):
    text = wf.read_text()
    if "    paths-ignore:" in text and ("docs/" in text or ".md" in text):
        bad.append(str(wf))
if bad:
    print("Required-check deadlock risk (trigger paths-ignore on docs):", *bad, sep="\n  ")
    sys.exit(1)
print("OK: no docs paths-ignore on workflow triggers")
