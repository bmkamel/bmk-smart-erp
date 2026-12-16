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
