# Phase 1 connectivity — live `bmk` data source

**Status:** foundation wired (env-gated). The UI stays on the demo adapter until the
secrets below are present; then it switches to real sign-in automatically.

## Decision

The frontend reads ERP data exclusively from the **live `bmk` schema** in the
Supabase project `sikkyanfesooqbapvrrv`, via `supabase-js` configured with
`{ db: { schema: 'bmk' } }`. The Lovable Cloud backend (project `xazmhnpvaayybgfexxui`,
`public` schema, Drizzle) is intentionally kept **out of the ERP data path**.

- Phase 1 is **read-only** from `bmk` under RLS (`authenticated` role, SELECT-only
  policies on all 28 tables, zero write grants).
- Session bootstrap and all future writes go through the **Cloudflare Worker**
  (`/api/session`, later RPCs) — never direct table writes from the browser.

## What this change adds (no UI behavior change yet)

| Path                                   | Purpose                                                                                                                  |
| -------------------------------------- | ------------------------------------------------------------------------------------------------------------------------ |
| `src/lib/config/env.ts`                | Typed env + `isBmkConfigured` / `isWorkerConfigured` / `isRealAuthConfigured`; rejects service_role keys in the browser. |
| `src/integrations/bmk/client.ts`       | `supabase-js` client bound to schema `bmk`, publishable key only.                                                        |
| `src/integrations/bmk/types.ts`        | Provisional TS types for the 28 `bmk` tables.                                                                            |
| `src/integrations/bmk/repositories.ts` | Read-only Phase-1 queries (org, identity, finance, audit).                                                               |
| `src/lib/api/worker-client.ts`         | Worker session bootstrap; write RPCs disabled in Phase 1.                                                                |
| `src/lib/session/real-types.ts`        | Unified `AppSession` / `AsyncSessionProvider` contract.                                                                  |
| `src/lib/session/permissions.ts`       | Pure permission checks (UI gating only).                                                                                 |
| `src/lib/session/supabase-provider.ts` | Real adapter: Supabase Auth + Worker bootstrap + bmk org tree.                                                           |
| `src/lib/session/provider-select.ts`   | Demo vs. real selection from env.                                                                                        |

## Activation (owner, one-time, in Lovable)

Add these as Lovable secrets / environment variables (never commit values):

1. `VITE_BMK_SUPABASE_URL` = `https://sikkyanfesooqbapvrrv.supabase.co`
2. `VITE_BMK_SUPABASE_PUBLISHABLE_KEY` = the **publishable (anon)** key of that project
3. `VITE_WORKER_API_URL` = the Cloudflare Worker base URL

## Backend dependencies (separate repo `beshabasha-glitch/bmk-smart-erp`)

These must be true for real reads to work — they are **not** frontend changes:

- **Expose `bmk` in the Supabase Data API** (Dashboard → API → Exposed schemas).
  The catalog snapshot marks this as _unconfirmed_; PostgREST reads on `bmk` fail
  until it is exposed.
- **`/api/session`** on the Worker: validate the Supabase JWT, call
  `bmk.ensure_current_app_user`, and return `{ userId, tenantId, displayName,
role, assignments, permissions }`.
- Keep `ALLOWED_ORIGIN` / CORS set to the published frontend origin.

## Security invariants (enforced here)

- No `service_role` in the frontend (runtime guard in `env.ts`).
- No client-trusted `tenant_id` / `company_id` for isolation — RLS + Worker decide.
- No direct table writes; no schema/migration changes from this repo.

---

**ملخص بالعربية:** الواجهة تقرأ بيانات ERP حصراً من مخطط `bmk` الحي في مشروع
`sikkyanfesooqbapvrrv` عبر `supabase-js` بإعداد `{ db: { schema: 'bmk' } }` (قراءة فقط في
المرحلة 1 عبر RLS)، وتبقى خلفية Lovable/Drizzle خارج مسار البيانات. تمهيد الجلسة
والكتابات لاحقاً عبر Cloudflare Worker فقط. لتفعيل الاتصال الحقيقي يضيف المالك في
Lovable المتغيرات: `VITE_BMK_SUPABASE_URL` و`VITE_BMK_SUPABASE_PUBLISHABLE_KEY`
(المفتاح المنشور/anon فقط) و`VITE_WORKER_API_URL`. كما يلزم من جهة الخلفية كشف مخطط
`bmk` في Data API وتفعيل مسار `/api/session`. لا يوجد service_role في الواجهة ولا كتابة
مباشرة للجداول.
