<!-- LOVABLE:BEGIN -->
> [!IMPORTANT]
> This project is connected to [Lovable](https://lovable.dev). Avoid rewriting
> published git history — force pushing, or rebasing/amending/squashing commits
> that are already pushed — as it rewrites history on Lovable's side and the
> user will likely lose their project history.
>
> Commits you push to the connected branch sync back to Lovable and show up in
> the editor, so keep the branch in a working state.

## What Lovable manages

Rules outside this block are the project's own. Change the pieces below in
Lovable, not by hand. With the [Lovable MCP](https://mcp.lovable.dev)
connected, `send_message` asks Lovable to do it; otherwise ask the user to
use the editor.

- **Database.** Do not add or edit managed database migration files under `drizzle/` or other provider-specific migration directories.
  Ask Lovable to change the schema.
- **Generated files.** Do not edit a file whose header says it is automatically
  generated.
- **AI gateway.** Keep model calls on Lovable's gateway, and keep
  `LOVABLE_API_KEY` out of browser code.
- **Connectors.** Lovable provides native connectors. `list_connectors` shows
  which are enabled; `add_connector` only returns the dashboard link. When a
  connector is enabled, calls go through the connector gateway and need
  `LOVABLE_API_KEY`. When Lovable does not provide one, users can bring their
  own key and store it in Secrets.
- **Secrets.** Lovable manages them. Do not put secret values in the repo.
<!-- LOVABLE:END -->

## Project rules
- Auth/scope goes through the `SessionProvider` interface in src/lib/session/types.ts; the demo adapter is fixture-only so it can be swapped for Lovable-managed authentication + the approved `bmk_*` API without UI changes.
- Scope rules (permitted companies/branches, branch reset on company change) live as pure functions in src/lib/session/scope.ts and are unit-tested; the UI never filters orgs itself.
- Client-side scope filtering is presentation only; real isolation must be enforced by server and RLS later.
- All UI text comes from src/lib/i18n.ts (en/ar); document dir switches to rtl for Arabic; Latin codes render in <bdi dir="ltr">.
- Ledger rules (balanced entry, >=2 lines, single-sided lines, cent math, TB/statements) are pure functions in src/lib/ledger/engine.ts, unit-tested; the DB posting trigger enforces the same rules server-side.
- Database: posted journal entries are immutable (reversal only), closed periods reject entries, and all ledger tables write to audit_log via triggers; access is scoped by user_company_ids().
- The Financial Core UI uses in-tab demo books until real sign-in replaces the demo SessionProvider; then it must read/write the Cloud ledger tables.
- New ERP screens call public.bmk_* RPCs only through src/lib/bmk/rpc.ts; src/lib/bmk/contract.ts mirrors the live RPC signatures (regenerate it from pg_proc when the backend changes) so forms are driven by the contract, not by duplicated logic.
- Module areas (src/lib/bmk/areas.ts) are shown only when bmk_my_entitlements lists their module code; denied (42501/401/403) responses are shown, never bypassed.

- All appearance presets override the same semantic CSS tokens; stable IDs and the shared ThemePicker persist presentation locally without changing account scope or business logic.
- Keep reference-image interface text out of app imagery; BrandPanel uses only a globe crop and live HTML so authentication remains accessible and bilingual.
- Login scenery uses separate decorative media layers beneath live controls; scope its styles to signed-out presentation so ERP workflows remain unchanged.

- Owner-approved appearance policy (updated 2026-12-14): preserve all 25 presets, the `bmk` main-theme default (owner, 2026-12-18; `nexus-future-login` is a selectable preview only, not the default until the owner promotes it) and `bmk-appearance` local storage key. The reference login is the default visual layout, not a forced theme; `bmk` remains selectable. Keep ThemePicker available before and after authentication; never reset a valid saved choice on session, language, company or branch changes. Use semantic theme tokens for all new UI and verify light/dark, RTL and mobile contrast/legibility. No theme-dependent business logic. See PROJECT_VISION.md.

## Mandatory shared reference workflow (2026-12-11)
At session start read `docs/references/README.md` and `docs/references/GLOBAL_REFERENCE_REGISTRY.json` alongside `PROJECT_VISION.md` and `PROJECT_STATE.md`. The canonical private repository is bmkamel/bmk-smart-erp, main branch. Use pinned source revisions for relevant business capabilities and verify licenses before reuse. SAP/Oracle/Microsoft references provide enterprise behavior; open ERP references provide implementation evidence. Inspect existing BMK code and record reference, gap and acceptance evidence in RTM; implement tested business workflows, not documentation alone. Read public upstream directly when no fork exists. Never import third-party runtime code wholesale or transmit confidential uploads. Existing accounting/security/appearance rules and no-unapproved-cost policy remain binding.
- Both / and /command-center render ManagedWorkspace inside EnterpriseWorkspaceShell; only existing entitlement-authorized screens are navigable, with no synthetic financial indicators. Why: the enterprise design must be the real workspace, not a separate demo.
- Open workspace panels stay mounted only within the exact session/company/branch key and current entitlements; local tab state is never persisted. Why: retain in-progress forms without leaking prior-scope records or privileges.
- Enterprise themes (clean-slate, midnight-executive, warm-redwood) are appended after the original 21 presets in src/lib/themes.ts and share the same storage key. Why: preserves every saved appearance choice.

- Migration governance (canonical): reviewed additive migration files may be authored in GitHub, but merging never applies them live. Live database change is only via the owner-approved Lovable managed migration path after backup and registry verification; no manual SQL or direct DDL. Required CI workflows always trigger and report on docs paths; workflow-file changes are never classified as docs-only.
