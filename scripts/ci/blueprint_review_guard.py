"""Guard: architectural agreement files must exist (BLUEPRINT_REVIEW/AI_DECISION_LOG)."""
import pathlib,sys
missing=[p for p in ("BLUEPRINT_REVIEW.md","AI_DECISION_LOG.md") if not pathlib.Path(p).exists()]
print("missing:",missing) if missing else print("blueprint agreement files present")
sys.exit(1 if missing else 0)
