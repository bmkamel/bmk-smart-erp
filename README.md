> **© 2026 Bassem (BMK — Business and Management Knowledge). All rights reserved.**
> Proprietary software and content. Public visibility grants **no license** to copy, modify, distribute, host, sell, or create derivative works. Unauthorized use is prohibited — see [LICENSE](LICENSE) and [COPYRIGHT.md](COPYRIGHT.md).
>
> **جميع الحقوق محفوظة.** برمجيات ومحتوى مملوكان ملكية خاصة؛ إتاحة المستودع علناً لا تمنح أي ترخيص بالنسخ أو التعديل أو التوزيع أو الاستضافة أو البيع أو إنشاء أعمال مشتقة. الاستخدام غير المصرح به محظور.

# BMK Nexus

BMK Nexus is a bilingual, multi-tenant ERP project in active development. Its canonical database is the Lovable Cloud-managed, Supabase-backed PostgreSQL `bmk` schema; application business operations use scoped `public.bmk_*` RPCs.

[Live site](https://bmknexus.com) · [Lovable project](https://lovable.dev/projects/39ea86b7-4dbf-430d-a36d-917b09637853)

## Current verified status — 2026-12-16 14:28 UTC (GitHub read-back)

- **Repository main:** `b1c738cebf5f37909d516797e5006c342f101a6f`, merge of PR #221.
- **PR #220 — Maker/Checker reject and reversal:** merged by Baz at `c47c5dfdff1ada5e4ca55caf49585db6618c2be1`; exact tested head `97b69fa7c50a7ddd8575334afce33fc2c33206fa`. Its 10 checks passed, including required `verify`, `static-and-migrations`, and `db-reproducibility`. The PR registers repository migration 0065; merge did not apply live DDL.
- **PR #221 — AI state checkpoint:** merged at `b1c738cebf5f37909d516797e5006c342f101a6f`; exact head `206ab13592e0c74986561a4c4bcdfb40c4cfbed9`; all seven check runs passed. It updates Baz-owned `docs/AI_STATE.md`.
- **Open PRs at this read-back:** #222 (`docs: reconcile README and project state checkpoint`) was the only open PR and targets `main`. This checkpoint was read while #222 was open; its current base is this main.
- **Repository vs live migrations:** the Drizzle journal has 66 entries, latest index 65 / migration 0065. A read-only Lovable Cloud query returned 62 registry rows; latest id 62 corresponds to migration 0061 (record timestamp `1797361704692`, UTC `2026-12-15T19:08:24.692Z`). Migrations 0060 and 0061 are registered live. The registry read-back does not show 0062–0065 applied; no live DDL was run.
- **Lovable project metadata:** `latest_commit_sha` matches `b1c738cebf5f37909d516797e5006c342f101a6f`; status was `ready` and `is_published=true`. These metadata fields confirm source synchronization and published status only; no independent production-site verification was performed.
- **P0 security baseline supplied by the owner:** seven legacy write RPCs are revoked from `anon` and `authenticated`, authenticated journal-table access is SELECT-only, and `bmk.lease_posting_requests` has RLS enabled. ACLs were not re-queried in this documentation run.
- **RTM:** 106 requirements, **0 formally accepted** (file `as_of: 2026-12-14`, source commit `43972c3edcc9c7ae31658057c5306f15a21fa31c`). No acceptance or completion percentage is inferred.
- **Main rulesets:** the active `main` ruleset requires a pull request and `verify`, `static-and-migrations`, `db-reproducibility`; an Integration bypass actor is configured. A second active ruleset blocks main deletion and non-fast-forward updates. Repo coordination assigns review and merge to Baz.

These are dated read-back facts, not a claim of release acceptance or independent production deployment verification. The RTM remains authoritative.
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
