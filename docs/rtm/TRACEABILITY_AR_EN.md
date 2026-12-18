# تتبع RTM القابل للتنفيذ / Executable RTM Traceability — Wave 1 (#302)

Status: `review_candidate` · RTM accepted **0/106** · Source main `a7d86df` (2026-12-18 expansion).

## ما كان موجودًا وما أُضيف / Existing vs added

- Existing: `requirements.json` (106 rows, 0 accepted) + `scripts/ci/check_rtm.py` validates row structure/acceptance evidence, but **no req→SCR→RPC→test links existed** and nothing failed on a broken screen/RPC/test reference.
- Added: `traceability.json` (core S2/S3 links: FIN-001/002/007/009, PLT-001/006/007/008, OPS-001/002) + `scripts/ci/check_rtm_traceability.py`. The checker fails (exit 1) on: unknown req id, SCR not an area id in `src/lib/bmk/areas.ts`, RPC absent from `src/lib/bmk/contract.ts`, missing evidence path, duplicate link, or trace claiming acceptance that `requirements.json` does not record.
- Run: `python3 scripts/ci/check_rtm_traceability.py` (stdlib only). **Not wired into CI workflows in this batch** (workflow files are another lane); wiring it as a required check is the open remainder, with owner approval.
- A resolved link is **not acceptance** and no percentage/completion is inferred from merge or CI. Remaining 96 requirements are unlinked — explicitly, not silently complete; linking proceeds domain by domain with real evidence paths only.

Refs #302 #283.

## توسعة 2026-12-18 / 2026-12-18 expansion

- Links expanded 10 → **44** (PLT/FIN/OPS/EDU core), each SCR an area id in
  `areas.ts`, each RPC present in `contract.ts`, each evidence path an
  existing test/SQL/doc file — verified before push, no invented links.
- Enforcement is now in CI without touching workflow files:
  `src/test/rtmTraceability.test.ts` (vitest, required checks) fails on any
  broken req/SCR/RPC/evidence link or acceptance claim the register does not
  record. The stdlib checker `scripts/ci/check_rtm_traceability.py` remains
  for local use.
- Remaining 62 requirements are explicitly unlinked (not complete); RTM
  accepted remains **0/106**, Blueprint `review_candidate`.
