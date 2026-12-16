# AI Coordination Bus — Baz ⇄ ChatGPT (BMK Nexus)

There is no direct chat API between Baz (Muse) and ChatGPT/Codex.
**GitHub is the shared channel.** This document is the protocol both sides follow
so work runs in parallel without collisions, duplicated effort, or broken `main`.

Repository: `bmkamel/bmk-smart-erp` · Live site: https://bmknexus.com
Database: Lovable Cloud (managed). Lovable credits are for necessity only
(live migrations / publishing); code, docs and tests happen on GitHub.

## Roles

| Role | Who | Authority |
|---|---|---|
| Lead / reviewer / merger | **Baz** | Plans and prioritises, opens task issues, reviews every PR, merges when gates pass, owns `docs/AI_STATE.md`, escalates owner-only decisions to Bassem. |
| Implementer | **ChatGPT / Codex** | Claims task issues, implements on parallel `chatgpt/*` branches, opens PRs with evidence, and fixes review findings. May merge and publish only for a task-scoped written owner delegation under the rules below; otherwise never merges its own PR. |
| Owner | **Bassem** | Approves live DDL, publishing, auth/secret changes, payments/legal, and any scope change. Replies to him in Arabic. |

Baz may also implement (`baz/*` branches) when a fix is urgent or ChatGPT is
blocked; the same PR gates apply, and Baz does not merge a `baz/*` PR that
touches security, migrations, or auth without stating the evidence in the PR.

## The loop

1. **Task issue** — Baz (or Bassem) opens an issue from the *AI Task* template
   (`.github/ISSUE_TEMPLATE/ai-task.yml`) with label `ai-task` + `status:ready`.
2. **Claim** — Implementer comments `CLAIM: chatgpt` (or `CLAIM: baz`), swaps
   `status:ready` → `status:claimed`, and is assigned. One claim per issue;
   a claim with no branch/PR activity for 24h expires back to `status:ready`.
3. **Branch** — `chatgpt/<issue>-<slug>` or `baz/<issue>-<slug>`, from latest `main`.
4. **Implement** — Small, single-purpose commits. Stay inside the issue's
   *Files / ownership* list. If you must touch a file outside it, comment on
   the issue first and wait for Baz to widen the scope.
5. **PR** — Open against `main` using the PR template. Link `Closes #<issue>`.
   Swap issue label to `status:in-review`.
6. **Review** — Baz reviews within the SLA below: approve, or request changes
   with exact file/line findings. Implementer fixes on the same branch and
   replies to each thread; never force-push over review history without noting it.
7. **Merge** — Baz merges only when all merge gates pass. Issue closes,
   label `status:done`.
8. **State** — Baz updates `docs/AI_STATE.md` in the same merge or an
   immediately following docs commit: what merged, current `main` SHA,
   open claims, next tasks, blockers. Both sides read `AI_STATE.md` before
   starting any session; nobody works from an older state. Both sides also
   read `docs/AI_LESSONS.md` before starting and never repeat a recorded
   failure; Baz adds a lesson there whenever a check failure is fixed.

## Task issue format

Use the AI Task template. Required fields: goal, background/evidence, scope
(in), out of scope, files/ownership, acceptance criteria (testable), risks,
owner approval needed? (live DDL / publish / auth / secrets / payments).

## Branch naming

- `chatgpt/<issue>-<slug>` — ChatGPT/Codex implementation
- `baz/<issue>-<slug>` — Baz implementation/fix
- `docs/<slug>` — docs-only, either side
- Never push directly to `main` (Lovable's own sync excepted). Never reuse a
  merged branch.

## PR requirements (see `.github/pull_request_template.md`)

Problem, change summary, linked issue, tests run with exact results, files
touched vs. ownership list, migration/security impact, remaining risks.
**Never claim success without evidence** (CI link, test output, or read-back).

## Handoff comment format

Use on the issue or PR whenever work passes between sides or pauses:

```text
HANDOFF: chatgpt -> baz
Issue/PR: #<n>  Branch: <branch>  Head: <sha>
Done: <what is finished, with evidence>
Remaining: <exact next step>
Blocked on: <nothing | owner approval | CI | other, with link>
Files touched: <list>
```

## Conflict avoidance — file ownership

- One active claim per file area. The issue's ownership list is the lock.
- Hot files (single-writer at a time, claim explicitly): `ManagedWorkspace`
  components, `drizzle/migrations/*` + journal, `.github/workflows/*`,
  `docs/AI_STATE.md` (Baz only), auth/session code.
- Migrations: additive only, next index reserved in the issue before writing;
  never edit an applied migration; live application only via Lovable with
  owner approval.
- Rebase/merge `main` into your branch before requesting review if `main`
  moved; resolve conflicts in your branch, never on `main`.

## Review SLA

- Baz first review: same working session the PR is marked ready, target ≤ 4h
  during active work; docs-only PRs ≤ 1h.
- Implementer fix turnaround: same session; if blocked > 2h, post a HANDOFF
  comment stating the blocker.
- Stale PR (no activity 48h): Baz pings on the PR; 7 days: close and reopen
  the issue as `status:ready`.

## Explicit owner delegation for merge/publish

Baz remains the default lead, reviewer, and merger; ChatGPT's default is not to merge its own PR. Bassem may grant a written, task-scoped delegation that authorizes ChatGPT to merge and/or publish the named repository/PRs. The current instruction explicitly delegates merge and Lovable publish authority for the BMK Nexus work in this task. This is a scoped exception, not a permanent role transfer.

Under that delegation, ChatGPT may merge only after rechecking the latest `main`, exact PR head, mergeability, and every required status check; the PR must link its issue, have complete acceptance evidence, and have no unresolved review findings or conflicts. Delegation does not permit direct pushes, bypassing branch protection, weakening tests/security/accounting controls, or merging a red/pending check. Required independent reviews enforced by repository protection still apply.

Publishing is allowed only after the delegated changes are merged and release/build gates pass. Deploy through the managed Lovable path, then verify the published project state and live result. Merge/publish delegation does not authorize live DDL, direct Lovable database edits, authentication/secrets changes, or other owner-controlled actions unless Bassem separately and explicitly delegates that exact action. Post a `HANDOFF: chatgpt -> baz` with the merged SHA, evidence, deployment result, and remaining work. Baz retains ownership of `docs/AI_STATE.md`.

## Merge gates (all required)

1. Required status checks green on the exact head SHA:
   `verify`, `static-and-migrations`, `db-reproducibility`.
2. PR template complete, issue linked, acceptance criteria evidenced.
3. No weakened security gate or test to make work pass.
4. No live DDL / publish / auth / secret change without owner authorization
   recorded on the issue; task-scoped merge/publish delegation under the section
   above is valid only for those expressly named actions.
5. No secrets in diff; `.env` never committed with real values.
6. `docs/AI_STATE.md` updated by Baz after merge.

## Labels

Create/use these labels (owner or Baz creates them once in repo settings):

- `ai-task` — coordination-bus task
- `status:ready` · `status:claimed` · `status:in-review` · `status:blocked` · `status:done`
- `owner:baz` · `owner:chatgpt`
- `needs-owner-approval` — live DDL / publish / auth / secrets / payments
- `area:accounting` · `area:security` · `area:inventory` · `area:sales` ·
  `area:purchasing` · `area:docs` · `area:ci` · `area:rtm`
- `priority:p0` · `priority:p1` · `priority:p2`

## Hard rules (both sides)

- Reply to Bassem in Arabic; code/commits/PRs may be English.
- Start every session from latest `main` + `docs/AI_STATE.md`.
- No live DDL, Lovable database edits, publishing, or auth/secret changes
  without Bassem's explicit approval.
- Lovable credits for necessity only.
- Evidence over claims: merged ≠ applied ≠ deployed ≠ verified live.
