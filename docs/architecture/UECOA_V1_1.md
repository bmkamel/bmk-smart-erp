# UECOA V1.1 — reference candidate

Workbook: BMK_NEXUS_UECOA_V1.1.xlsx (separate deliverable; binary not stored by this commit).

- 396 accounts, 262 proposed postable accounts, 22 master columns.
- Move account 710000000 from 700000000 to 400000000; retain original code and template UUID. Rename 700000000 to Other Expenses, Finance Costs and Taxes / المصروفات الأخرى وتكاليف التمويل والضرائب.
- Explicit parent relation is authoritative; never infer hierarchy or category from code prefix.
- Workbook static checks confirmed all 396 unique codes and same-category parent edges with consecutive levels, 262 postable flags, unchanged codes and template UUIDs.
- This is a draft reference, not production approval. Historical balances must not be redistributed automatically. Reporting and tax hints require professional review. Existing sequential CSV RPC path is not an atomic bilingual importer.
- Next: lossless typed parser of all workbook columns, preview, scoped atomic server import candidate and isolated integration tests. No managed DDL or live writes under AI_COLLABORATION.md. Full application tests and deployment remain unverified.
