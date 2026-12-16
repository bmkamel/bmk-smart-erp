# AI State — BMK Nexus (single source of truth for Baz ⇄ ChatGPT)

Updated by Baz after every merge. Read this before starting any session.
Protocol: `docs/AI_COORDINATION.md`.

- **Last updated:** 2026-12-16 (Asia/Dubai)
- **main at last update:** see latest commit on `main`; coordination bus added
  on branch `baz/ai-coordination-bus`.
- **Lovable:** project BMK Nexus, published, bmknexus.com. Database on
  Lovable Cloud. Credits for necessity only.
- **Sync:** Lovable ⇄ GitHub in sync; Lovable app has ruleset bypass for
  direct pushes; force-push/deletion of `main` blocked for everyone.

## Verified state

- Migrations 0060 + 0061 applied and registered live (registry 62 rows);
  P0 exposures closed (legacy write RPCs revoked, journal tables SELECT-only
  for authenticated, `lease_posting_requests` RLS on).
- 24 PRs merged 2026-12-16 (accounting/security/tests evidence); no open PRs
  at bus creation.
- Commercial readiness ~45–50/100; RTM formal acceptance still the gap;
  payments/legal/SEO not yet done.

## Open claims

- #215 docs drift — claimed by Codex.
- #216 setup draft persistence — PR #217 (migration 0064 code only, not
  applied live; owner approval required for Lovable Cloud application).
- #213/#214 — Baz, `status:ready`.

## Next tasks (in order)

1. Fix drifted docs (README / project description / PROJECT_STATE) to match
   current implementation, record 0060/0061 closure.
2. Close P0 RTM requirements one by one with acceptance evidence + tests.
3. `.env` hygiene, security headers (CSP/frame-ancestors), MFA for admins.
4. Legal pages + payments + SEO before any commercial push.

## Blockers / owner decisions pending

- Legal entity/country for BMK Nexus: unconfirmed.
- Live DDL / publishing / auth / secrets: Bassem approval required, always.

## Do not redo / do not break

- Do not re-apply or edit migrations 0060/0061; do not reopen legacy write
  paths; do not weaken required checks (`verify`, `static-and-migrations`,
  `db-reproducibility`); do not work from a state older than this file.
