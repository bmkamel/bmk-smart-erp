# BMK Nexus

BMK Nexus is a bilingual, multi-tenant ERP project in active development. Its canonical database is the Lovable Cloud-managed, Supabase-backed PostgreSQL `bmk` schema; application business operations use scoped `public.bmk_* ` RPCs.

[Live site](https://bmknexus.com) · [Lovable project](https://lovable.dev/projects/39ea86b7-4dbf-430d-a36d-917b09637853)

## Current verified status — 2026-12-15

- GitHub `main` and the Lovable source are synchronized at `3d75379dca493d897a0706903467655335a2e819`.
- The live migration registry contains 62 entries through migration 0061. Migrations 0060 and 0061 are applied.
- The P0 legacy-write exposures are closed: the seven legacy write RPCs are revoked from `anon` and `authenticated`; authenticated access to `public.journal_entries` and `public.journal_lines` is SELECT-only; `bmk.lease_posting_requests` has row-level security enabled.
- CI passed for PR #179 at head `6204f7648d464c83f5f21a5fc783c28dbdf7745c`: Claude CI run 49627592305 and Release 1 verification run 49627592399.
- The current commercial-readiness estimate is 45–50/100. The RTM maps 106 requirements; **0 are formally accepted**.

These are status facts, not a release or requirement-acceptance claim. CI success, migration application and source synchronization do not by themselves prove end-to-end production acceptance. The RTM and its evidence criteria remain authoritative.

## Product and architecture

The current codebase includes bilingual onboarding and enterprise setup, organization and application-subscription workflows, an implementation center, and finance and commercial workspaces. The project is still completing security, accounting, workflow and end-to-end acceptance gates; not every planned module is complete or accepted.

Lovable Cloud is the system of record. Do not treat a separate Supabase project as canonical. Runtime operations must preserve server-side authorization, tenant/company scope and accounting controls. Database changes follow the owner-approved Lovable migration workflow.

## Development

Requires Node.js and npm.

```sh
npm install
npm run dev
```

Useful checks:

```sh
npm test
npm run lint
npm run build
```

Work on a separate branch and submit a PR. Do not push directly to `main`. Never commit secrets or generated files. See [AGENTS.md](AGENTS.md), [PROJECT_VISION.md](PROJECT_VISION.md), [PROJECT_STATE.md](PROJECT_STATE.md), [AI_COLLABORATION.md](AI_COLLABORATION.md), and the [RTM](docs/rtm/requirements.json) for governance, current evidence and acceptance criteria.
