# BMK Smart ERP

Name this new independent project BMK Smart ERP. Build one low-credit reviewable preview for Release 1 Platform Foundation. This is a greenfield Lovable working copy. The source of truth is the connected GitHub repository https://github.com/bmkamel/bmk-smart-erp (branch `main`); the unrelated Enterprise Career Simulation Platform is outside the edit scope.

Business model: tenant → group → company → branch. System, Group and Company Admin roles will eventually be enforced by the server and database. The existing architecture direction for later integration is GitHub source, Supabase PostgreSQL/Auth/RLS and a Cloudflare Worker API. Build the first frontend slice using Lovable's defaults and reusable components: responsive bilingual Arabic RTL and English LTR sign-in entry, workspace with permitted company and branch selectors, active scope, sign-out, empty access and expired session states. Use clearly identified synthetic demo sessions and organizations, with an explicit “Demo preview” indicator and no collection of real credentials. Keep fixture data behind a small replaceable session interface. Demonstrate company/branch reset when changing scope and that only assigned options appear in the demo. Do not claim production authentication or server/database isolation. No placeholder financial KPIs or dead navigation. Keep Arabic with mixed English codes readable.

For this run, use one compact build and one verification pass. No provisioned database, paid service, AI provider, image generation, publishing, Git sync, or changes outside this project. Leave Financial Core and subsequent operations/consolidation for later batches. Run the project's available build and type checks and verify the basic demo journey if possible. Report the exact checks, what is simulated, and any blocker in a short handoff. Stop after the preview.

This project was built with [Lovable](https://lovable.dev).

## Build with Lovable

Continue developing this project in the [Lovable editor](https://lovable.dev/projects/39ea86b7-4dbf-430d-a36d-917b09637853).

- **Ship faster**: describe what you want to build and Lovable handles the code.
- **Stay in sync**: every change made in Lovable is committed straight to this repository.
- **Full ownership**: this code is yours. Push to `main` on GitHub and your changes sync back into Lovable, ready for your next prompt.

## Development

Prefer working locally? You need Node.js and npm — [install with nvm](https://github.com/nvm-sh/nvm#installing-and-updating).

```sh
git clone <this-repository-url>
cd <repository-name>
npm i
npm run dev
```
