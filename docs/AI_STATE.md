# AI State — BMK Nexus (single source of truth for Baz ⇄ ChatGPT)

Updated by Baz after every merge. Read this before starting any session.
Protocol: `docs/AI_COORDINATION.md`.

- **Last updated:** 2026-12-16 (Asia/Dubai)
- **main at last update:** `bf4acecb936b1caaf5139577fcea45e444e06cc8`
  (merge of PR #222).
- **Lovable:** project BMK Nexus, published, bmknexus.com. Database on
  Lovable Cloud. Credits for necessity only.
- **Sync:** Lovable ⇄ GitHub in sync; Lovable app has ruleset bypass for
  direct pushes; force-push/deletion of `main` blocked for everyone.

## Verified state

- Migrations 0060 + 0061 applied and registered live (registry 62 rows);
  P0 exposures closed (legacy write RPCs revoked, journal tables SELECT-only
  for authenticated, `lease_posting_requests` RLS on).
- PR #212 (docs checkpoint), PR #217 (setup draft persistence, merge
  `ae1b78e`), PR #218 (GOV-002 evidence gap, merge `2336336`, closes #214)
  PR #220 (Maker/Checker reject + reversal, merge `c47c5df`, closes
  #213) and PR #222 (README/PROJECT_STATE checkpoint, merge `bf4acec`,
  closes #215) merged 2026-12-16. Repository journal now includes 0062–0065;
  only through 0061 is applied/registered live. Migrations 0062–0065 are
  code only; Lovable Cloud application requires owner approval.
- GOV-002 remains partial / not accepted; RTM 0/106.
- Commercial readiness ~45–50/100; RTM formal acceptance still the gap;
  payments/legal/SEO not yet done.

## Open claims

- None. #213, #214, #215, #216 — done (PRs #220, #218, #222, #217).
  No open `ai-task` issues and no open PRs at this update.

## Next tasks (in order)

1. Fix drifted docs (README / project description / PROJECT_STATE) to match
   current implementation, record 0060/0061 closure.
2. Close P0 RTM requirements one by one with acceptance evidence + tests.
3. `.env` hygiene, security headers (CSP/frame-ancestors), MFA for admins.
4. Legal pages + payments + SEO before any commercial push.

## Blockers / owner decisions pending

- Legal entity/country for BMK Nexus: unconfirmed.
- Live DDL / publishing / auth / secrets: Bassem approval required, always.
- Live application of migrations 0062–0065: owner approval required.

## Do not redo / do not break

- Do not re-apply or edit migrations 0060/0061; do not reopen legacy write
  paths; do not weaken required checks (`verify`, `static-and-migrations`,
  `db-reproducibility`); do not work from a state older than this file.
