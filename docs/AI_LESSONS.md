# AI Lessons

Lessons from failed checks, recorded so no agent repeats them. Read before
starting work, together with `docs/AI_COORDINATION.md` and `docs/AI_STATE.md`.

## 2026-12-16 — PR #217: duplicate status message + unformatted code

- Error: `static-and-migrations` failed on 16 `prettier/prettier` lint errors;
  `verify` failed 3 tests with `TestingLibraryElementError: Found multiple
  elements with the text: Draft saved...`.
- Root cause: the same `saveMessage` status paragraph was rendered in three
  places at once (saved-proposals panel, review section, form), so
  `findByText` matched multiple elements; changed files were also pushed
  without running the formatter/linter.
- Fix: render the status message once per visible state (removed the
  saved-proposals copy; review and form copies are mutually exclusive) and
  run `eslint --fix` on changed files.
- Prevention: before opening a PR, run `bun run lint`, `bunx tsc --noEmit`,
  and `bun run test` locally (or state explicitly that they were not run and
  why). Never render the same status text in multiple simultaneously visible
  regions; query tests by role when duplicates are intentional.

## 2026-12-17 — Docker Hub pull failure blocked db-reproducibility (PRs #237/#238/#240)

- Error: `db-reproducibility` and candidate guards failed at Initialize
  containers pulling `postgres:16` (Docker Hub 429 / authentication
  required), before any test code ran.
- Root cause: transient registry rate-limit/auth failure, not code.
- Fix: re-ran the failed jobs only after the pull recovered; all three PRs
  then passed 7/7 on their exact heads and merged. No SQL or test edits.
- Prevention: when a check fails at container/image pull, do not edit code
  or merge red; record it as infra, re-run failed jobs once after recovery,
  and merge only on green required checks on the exact head.

## 2026-12-17 — Untracking .env broke the Lovable publish (PR #226)

- Error: after free Publish, bmknexus.com showed only "The workspace is
  unavailable until its database connection is configured."
- Root cause: PR #226 untracked `.env`; Lovable rejects `VITE_` values in
  Secrets ("build-time browser values ... defined in .env files") and
  reserves the `SUPABASE_` secret prefix, so the publish build lost
  `VITE_SUPABASE_URL` / `VITE_SUPABASE_PUBLISHABLE_KEY` and
  `managedWorkspaceEnabled` became false. Editor preview still worked,
  masking the break.
- Fix: restore `.env` with publishable-only Lovable Cloud values (public
  `sb_publishable_` key, no service/secret keys) and exempt it in
  `.gitignore` with an explicit warning; republish free and verify live.
- Prevention: never untrack `.env` on a Lovable project without first
  proving the publish build still receives `VITE_` values; always verify
  the live site after publish, not only the editor preview.
- Docs-only required-check deadlock (2026-12-17): a required check whose workflow trigger uses `paths-ignore: docs/**, **/*.md` never reports on docs-only PRs, so branch protection blocks merge forever (ai-workplace #95, bmk-smart-erp #280). Never path-filter a required workflow at the trigger. Always trigger, detect docs-only inside the job, skip heavy steps, and report success. Do not bypass rules to merge around it.
