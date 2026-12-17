# BMK Nexus — enterprise product recovery (2026-12-11)

## Source of truth
Original November master dossier §1–7, Record Linkage and Gate 0–7; roadmap; December PROJECT_VISION.md; RTM (106 provisional groups). Preserve independent core, canonical bmk, 90-day trial, group/company entitlements, company-specific tax/currency, >=5-level COA, opening through prior-year close, business partner roles, module settings, three education packages, Arabic/English, 24 themes and separate BADP. Historical infrastructure IDs are not current. The original dossier already required global research; correction is to make research operational before feature design, not to replace the approved vision.

## Definition of deliverable
Each vertical slice starts with actual user work (role, settings, input, validation, exception handling, approval, posting, report, drilldown). Trace relevant source and RTM IDs; inspect existing code; reuse; independently implement; demonstrate in browser with synthetic data, reconcile GL, test authorization and regression. No release claim based on table counts. No new catalog placeholders unless needed for a real workflow. Reference-only licenses do not become runtime dependencies.

## Priority sequence (parallelize only independent safe slices)
| Slice | Deliverable | Acceptance |
|---|---|---|
| S0 | Environment, reproducible CI and deployment manifest; reconcile 0048–0054 with live, backups/restore, scoped entitlements | Two synthetic tenants, role matrix, isolated restore, independent acceptance before live DDL |
| S1 | Real role-based Nexus Launchpad, company module activation, master data/configuration, navigable workspaces | Company-specific entitlements, no stale scope; user can locate tasks/settings/reports; 24 themes, EN/AR |
| S2 | Record-to-report: COA, posting rules/events, journals, opening, close, reversal, TB/GL/financial statements | exact decimal, approved balanced atomic posting, closed period, no duplicated balances, source drilldown |
| S3 | AR/AP and cash: invoices/credit notes/allocations, aging, statements, bank rec, FX | control accounts reconcile; partial/overpayment/duplicate/rate cases; user-facing forms |
| S4 | Source-to-pay and order-to-cash: requisition, RFQ, PO, receipt, matching, invoice, settlement; quote/order/delivery/return | document linkage, quantity/value/tax/currency mismatch and exception handling; GL/stock tie |
| S5 | Inventory/WMS, valuation, lots, serials, transfers, counts, landed cost | stock and value reconciliation, reservation/concurrency |
| S6 | Enterprise finance: parallel ledgers, intercompany, consolidation, ownership/NCI, assets/leases, budgeting/costing | ledger isolation and group reconciliation; independent specialist review |
| S7 | Education: separate EDU-SCH/UNI/ACM, SIS, academic operations, fees and portals | privacy, timetable conflicts, publish controls, shared AR |
| S8 | HCM/payroll, manufacturing, CRM, projects, enterprise and industry packs | shared services; real business workflows; regional compliance reviewed |
| S9 | Enterprise AI, integrations, analytics, global localization and scale; BADP separate | bounded tools/approval, cost/security/DR/load evidence |
Order is a recommended execution queue, not a redefinition of original gates or promise of delivery dates. P0 blockers must be closed before release, but safe independent frontend work can proceed.

## First research-to-code crosswalk
- Oracle SLA 26D: separate event, line/account rules and ledger output. BMK: extend canonical posting engine and account determination, not direct posting in modules (FIN-003/PLT-013); finance migration work needs separate reviewed DB batch.
- SAP account determination: explicit configurable accounts; BMK settings must be real company-scoped mappings (PLT-013).
- Microsoft source-to-pay + ERPNext buying: purchase commitments, receipt, invoice and payment each distinct; BMK procurement already exists, extend matching and traceability rather than recreate (OPS-001/010).
- Odoo purchase order source and ERPNext invoice source: stage-specific actions and validation of predecessor documents; implement typed task-oriented interfaces and test exception states (PLT-016/OPS-001).
- Frappe HR salary slip: calculation and approval lifecycle, not a salary field; later ENT-001.
- Vision SaaS rule: fix company-module activation from actual company state (PLT-008) and preserve existing choices; never infer authorization from UI alone. First implementation branch uses existing RPCs; server-side missing authorization remains a separate P0.
- Save references as pinned links and independently written findings, not copied proprietary books. License evidence in sources.json; full archives are not downloaded yet. See scripts/research/fetch_references.py --destination /path/outside/repo (dry-run by default).

## Economy and release policy
Use current GitHub/CI quota only if available; no new paid services, no Lovable AI calls. One coherent batch with actual tests and PR evidence. Never force-push, bypass independent acceptance, or use real customer data. Do not alter Lovable-managed migration files until ownership conflict is resolved. Keep PKG-001 mapping provisional until authoritative catalog is recovered. No claimed competitor parity or savings without evidence.
