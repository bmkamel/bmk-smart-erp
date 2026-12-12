# UECOA V1.1 — reference candidate

Workbook: BMK_NEXUS_UECOA_V1.1.xlsx (separate deliverable; binary not stored by this commit).

- 396 accounts, 262 proposed postable accounts, 22 master columns.
- Move account 710000000 from 700000000 to 400000000; retain original code and template UUID. Rename 700000000 to Other Expenses, Finance Costs and Taxes / المصروفات الأخرى وتكاليف التمويل والضرائب.
- Explicit parent relation is authoritative; never infer hierarchy or category from code prefix.
- Workbook static checks confirmed all 396 unique codes and same-category parent edges with consecutive levels, 262 postable flags, unchanged codes and template UUIDs.
- This is a draft reference, not production approval. Historical balances must not be redistributed automatically. Reporting and tax hints require professional review. Existing sequential CSV RPC path is not an atomic bilingual importer.
- Next: lossless typed parser of all workbook columns, preview, scoped atomic server import candidate and isolated integration tests. No managed DDL or live writes under AI_COLLABORATION.md. Full application tests and deployment remain unverified.

## Owner directive — account deletion
Authorized company/group administrators within their actual scope or users explicitly granted coa.delete may hard-delete only unused, unreferenced accounts. No admin bypass. Server must reject deletion if any current or historical transaction exists (including drafts, reversals, zero-net history), any module/configuration/posting-rule/report mapping or other system dependency exists, or child accounts exist. Historical usage evidence must survive transaction lifecycle; lack of evidence is not proof of non-use. Deactivate instead for used accounts, preserving reporting and historical identity. Separate coa.read/create/update/delete/deactivate/reactivate/import/export/configure/approve permissions are proposed, not yet implemented. Require server-side dependency checks and restrictive foreign keys, transactional concurrency protection shared with all reference writers, scoped authorization and durable deletion audit. No cascading deletion of financial records; reject unknown dependency coverage. Tests must cover unauthorized/cross-scope access, all reference classes, concurrent referencing, zero balance with history, safe unused deletion and audit. No production change or migration authorization implied.
