#!/usr/bin/env python3
"""Validate the RTM and report evidence-based counts (no external dependencies)."""
import argparse
import collections
from datetime import date
import json
import pathlib
import re
import sys
from urllib.parse import urlparse

ROOT = pathlib.Path(__file__).resolve().parents[2]
DEFAULT = ROOT / "docs/rtm/requirements.json"
ENUMS = {
    "priority": {"P0", "P1", "P2", "P3", "P4"},
    "scope": {"R1", "Expansion", "Separate"},
    "owner": {"ChatGPT", "Codex", "Lovable", "Claude", "Owner"},
    "code": {"unknown", "catalog", "partial", "implemented"},
    "tests": {"unknown", "reported", "verified", "failed", "na"},
    "ui": {"unknown", "absent", "generic", "partial", "verified", "na"},
    "live": {"unknown", "absent", "partial", "verified", "na"},
}
TEXT_FIELDS = ("id", "domain", "source", "evidence", "acceptance")

def _is_https_url(value):
    if not isinstance(value, str):
        return False
    try:
        parsed = urlparse(value)
        hostname = parsed.hostname
    except ValueError:
        return False
    return parsed.scheme == "https" and bool(parsed.netloc) and bool(hostname) and parsed.username is None and parsed.password is None

def _is_reproducible_transcript(value):
    if not isinstance(value, str) or not value.startswith("transcript:"):
        return False
    transcript = value[len("transcript:"):]
    return bool(re.search(r"(?im)^command:\s*\S", transcript)) and bool(
        re.search(r"(?im)^output:\s*\S", transcript)
    )

def validate(doc):
    errors = []
    if doc.get("schema_version") != 1:
        errors.append("Unsupported schema_version")
    if not re.fullmatch(r"[0-9a-f]{40}", str(doc.get("source_commit", ""))):
        errors.append("Missing source commit SHA")
    rows = doc.get("requirements")
    if not isinstance(rows, list) or not rows:
        return errors + ["Requirements must be a nonempty array"]
    ids = set()
    for i, row in enumerate(rows):
        if not isinstance(row, dict):
            errors.append(f"Row {i}: expected object")
            continue
        rid = row.get("id", f"row {i}")
        if not isinstance(rid, str) or not re.fullmatch(r"[A-Z]+-[0-9]{3}", rid):
            errors.append(f"Row {i}: invalid ID")
            continue
        if rid in ids:
            errors.append(f"{rid}: duplicate ID")
        ids.add(rid)
        for field in TEXT_FIELDS:
            if not isinstance(row.get(field), str) or not row[field].strip():
                errors.append(f"{rid}: missing {field}")
        for field, allowed in ENUMS.items():
            if not isinstance(row.get(field), str) or row[field] not in allowed:
                errors.append(f"{rid}: invalid {field}")
        if not isinstance(row.get("accepted"), bool):
            errors.append(f"{rid}: accepted must be boolean")
        if "pkg001_id" not in row or "acceptance_evidence" not in row:
            errors.append(f"{rid}: missing traceability or evidence field")
        if row.get("accepted") is True:
            evidence = row.get("acceptance_evidence")
            if not isinstance(evidence, dict):
                errors.append(f"{rid}: accepted without evidence object")
                continue
            for field in ("commit", "review", "test_result", "deployment_or_na", "date"):
                if not isinstance(evidence.get(field), str) or not evidence[field].strip():
                    errors.append(f"{rid}: acceptance evidence missing {field}")
            if not re.fullmatch(r"[0-9a-f]{40}", str(evidence.get("commit", ""))):
                errors.append(f"{rid}: acceptance SHA invalid")
            if not _is_https_url(evidence.get("review")):
                errors.append(f"{rid}: acceptance review must be an HTTPS URL")
            if not (
                _is_https_url(evidence.get("test_result"))
                or _is_reproducible_transcript(evidence.get("test_result"))
            ):
                errors.append(
                    f"{rid}: acceptance test_result must be an HTTPS URL or a reproducible transcript with command and output"
                )
            evidence_date = evidence.get("date")
            try:
                if (
                    not isinstance(evidence_date, str)
                    or not re.fullmatch(r"\d{4}-\d{2}-\d{2}", evidence_date)
                ):
                    raise ValueError
                date.fromisoformat(evidence_date)
            except ValueError:
                errors.append(f"{rid}: acceptance evidence date must be a valid YYYY-MM-DD date")
            if row.get("code") != "implemented" or row.get("tests") != "verified":
                errors.append(f"{rid}: accepted without verified implementation/tests")
            if row.get("ui") not in ("verified", "na") or row.get("live") not in ("verified", "na"):
                errors.append(f"{rid}: accepted without applicable UI/live verification")
    return errors

def report(rows):
    print("Equal-count acceptance coverage, not effort-weighted completion.")
    for name, cohort in [
        ("ERP R1 candidate", [r for r in rows if r["scope"] == "R1"]),
        ("ERP expansion", [r for r in rows if r["scope"] == "Expansion"]),
        ("ERP total", [r for r in rows if r["scope"] != "Separate"]),
        ("Separate BADP", [r for r in rows if r["scope"] == "Separate"]),
    ]:
        accepted = sum(r["accepted"] for r in cohort)
        pct = 100 * accepted / len(cohort) if cohort else 0
        print(f"{name}: {accepted}/{len(cohort)} accepted ({pct:.1f}%)")
    for field in ("code", "tests", "ui", "live", "priority", "owner"):
        print(f"{field}: {dict(sorted(collections.Counter(r[field] for r in rows).items()))}")
    print("Unmapped PKG-001 rows:", sum(r["pkg001_id"] is None for r in rows))
    print("Open P0:", ", ".join(r["id"] for r in rows if r["priority"] == "P0" and not r["accepted"]))

def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--file", type=pathlib.Path, default=DEFAULT)
    parser.add_argument("--release-gate", action="store_true", help="Fail unless all candidate R1 requirements are accepted and mapped to PKG-001.")
    args = parser.parse_args()
    try:
        doc = json.loads(args.file.read_text(encoding="utf-8"))
        errors = validate(doc)
    except (OSError, ValueError, AttributeError) as exc:
        print(f"RTM error: {exc}", file=sys.stderr)
        return 1
    if errors:
        print("\n".join(errors), file=sys.stderr)
        return 1
    report(doc["requirements"])
    if args.release_gate:
        blocked = [r["id"] for r in doc["requirements"] if r["scope"] == "R1" and (not r["accepted"] or not r["pkg001_id"])]
        if blocked:
            print("R1 gate blocked:", ", ".join(blocked), file=sys.stderr)
            return 2
    return 0

if __name__ == "__main__":
    sys.exit(main())
