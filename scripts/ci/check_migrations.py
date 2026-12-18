#!/usr/bin/env python3
"""Migration integrity guard (CI, no DB needed).

Enforces, for drizzle/migrations:
  1. Every journal tag has a matching <tag>.sql file, and every .sql file is in the journal.
  2. Journal idx values are unique and strictly increasing.
  3. Snapshot chain: every meta/*_snapshot.json (after the first, in name order)
     has prevId equal to the previous snapshot's id, and snapshot ids are unique.
  4. Additive-only policy: no destructive table ops (DROP TABLE / TRUNCATE / DROP SCHEMA /
     DROP COLUMN / ALTER COLUMN ... DROP) in any migration. DROP of FUNCTION/TRIGGER/POLICY
     with IF EXISTS is allowed (idempotent redefinition).

Exit non-zero with a clear message on any violation. Run from repo root.
"""
import json, os, re, sys

MIG_DIR = "drizzle/migrations"
JOURNAL = os.path.join(MIG_DIR, "meta", "_journal.json")

DOLLAR_BLOCK = re.compile(r"\$([A-Za-z_]*)\$.*?\$\1\$", re.S)   # strip $fn$ ... $fn$ bodies
SQUOTE = re.compile(r"'(?:[^']|'')*'", re.S)                      # strip single-quoted strings
LINE_COMMENT = re.compile(r"--[^\n]*")

FORBIDDEN = [
    (re.compile(r"\bDROP\s+TABLE\b", re.I), "DROP TABLE"),
    (re.compile(r"\bDROP\s+SCHEMA\b", re.I), "DROP SCHEMA"),
    (re.compile(r"\bDROP\s+COLUMN\b", re.I), "DROP COLUMN"),
    (re.compile(r"\bALTER\s+COLUMN\b[\s\S]*?\bDROP\b", re.I), "ALTER COLUMN ... DROP"),
]
# TRUNCATE handled specially: a real statement, not a BEFORE/AFTER/OR TRUNCATE trigger event.
TRUNCATE_RX = re.compile(r"\bTRUNCATE\b", re.I)
TRIGGER_EVENT_PREFIX = re.compile(r"(BEFORE|AFTER|OR)\s*$", re.I)


def scrub(text):
    text = DOLLAR_BLOCK.sub(" ", text)
    text = LINE_COMMENT.sub(" ", text)
    text = SQUOTE.sub("''", text)
    return text


def fail(msg):
    print(f"::error::migration-guard: {msg}")
    sys.exit(1)


def main():
    if not os.path.isfile(JOURNAL):
        fail(f"missing {JOURNAL}")
    journal = json.load(open(JOURNAL))
    entries = journal.get("entries", [])
    tags = [e["tag"] for e in entries]

    # (1) file<->journal correspondence
    sql_files = sorted(f[:-4] for f in os.listdir(MIG_DIR) if f.endswith(".sql"))
    missing_files = [t for t in tags if not os.path.isfile(os.path.join(MIG_DIR, t + ".sql"))]
    if missing_files:
        fail(f"journal tags with no .sql file: {missing_files}")
    orphan_files = [f for f in sql_files if f not in tags]
    if orphan_files:
        fail(f".sql files not registered in journal: {orphan_files}")

    # (2) idx monotonic + unique
    idxs = [e.get("idx") for e in entries]
    if len(set(idxs)) != len(idxs):
        fail(f"duplicate idx values in journal: {idxs}")
    if idxs != sorted(idxs):
        fail(f"journal idx not strictly increasing: {idxs}")

    # (3) snapshot chain integrity (prevId -> previous snapshot id)
    meta_dir = os.path.join(MIG_DIR, "meta")
    snapshots = sorted(f for f in os.listdir(meta_dir) if f.endswith("_snapshot.json"))
    seen_ids = {}
    prev_name = prev_id = None
    for name in snapshots:
        snap = json.load(open(os.path.join(meta_dir, name)))
        snap_id, snap_prev = snap.get("id"), snap.get("prevId")
        if not snap_id:
            fail(f"snapshot {name} has no id")
        if snap_id in seen_ids:
            fail(f"duplicate snapshot id {snap_id} in {seen_ids[snap_id]} and {name}")
        seen_ids[snap_id] = name
        if prev_id is not None and snap_prev != prev_id:
            fail(f"snapshot chain broken: {name} prevId {snap_prev} != {prev_name} id {prev_id}")
        prev_name, prev_id = name, snap_id

    # (4) additive-only scan
    violations = []
    for f in sql_files:
        path = os.path.join(MIG_DIR, f + ".sql")
        text = scrub(open(path, encoding="utf-8").read())
        for rx, label in FORBIDDEN:
            if rx.search(text):
                violations.append(f"{f}.sql: {label}")
        for m in TRUNCATE_RX.finditer(text):
            if not TRIGGER_EVENT_PREFIX.search(text[:m.start()]):
                violations.append(f"{f}.sql: TRUNCATE statement")
    if violations:
        fail("destructive statements found (migrations must be additive):\n  " + "\n  ".join(violations))

    print(f"migration-guard OK: {len(tags)} migrations, files and journal consistent, additive-only.")


if __name__ == "__main__":
    main()
