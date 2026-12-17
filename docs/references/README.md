# BMK Nexus — shared reference library

Canonical manifest: [GLOBAL_REFERENCE_REGISTRY.json](GLOBAL_REFERENCE_REGISTRY.json).
60 verified public repositories; every entry has a pinned reviewed revision or a discovery snapshot. 10 matching repositories already listed under bmkamel at inventory time; fork ancestry is not independently verified. The remaining 50 can be read upstream immediately. No requirement to fork or download every source before development.

## Required agent workflow
Read PROJECT_VISION.md and PROJECT_STATE.md, then this manifest and docs/references/sources.json (earlier reviewed source and licensing evidence). Consult only the relevant references for each business capability, record exact revision/path, license, independently derived business rules, current implementation gap, and acceptance tests. Implement and verify a complete user-facing business slice rather than building catalogs alone. Do not import or run upstream programs automatically. Keep confidential project uploads private. Preserve all current product governance, canonical bmk schema, tenant isolation, deterministic accounting and 24 themes. No new paid resources, no Lovable AI implementation calls without owner approval.

## Source groups
- SAP: consult canonical manifest and per-group registries.
- Oracle: consult canonical manifest and per-group registries.
- ERP: consult canonical manifest and per-group registries.
- Microsoft: consult canonical manifest and per-group registries.
- Specialist: consult canonical manifest and per-group registries.

## Fork status
The current connector cannot create forks. Existing names are matched by account listing, not proof of ancestry. Upstream URLs and explicit fork links are in the manifest. Do not duplicate repositories. Use upstream directly even when fork is absent. Review licenses before reuse; default branch snapshots are not vetted production releases.

## Current engineering blueprint (2026-12-11)
Before changing runtime code, read [NEXUS_MASTER_BLUEPRINT.md](../architecture/NEXUS_MASTER_BLUEPRINT.md) and [NEXUS_CAPABILITY_MAP.json](../architecture/NEXUS_CAPABILITY_MAP.json). They distinguish the observed baseline from target architecture and map the existing 106 RTM requirements; they do not establish acceptance, replace PKG-001 or alter release scope.

## Approved benchmark expansion (2026-12-13)
See [ENTERPRISE_BENCHMARK_QUEUE.md](ENTERPRISE_BENCHMARK_QUEUE.md) for the research queue approved with the enterprise journey. Existing pinned registry counts are unchanged. Verify each relevant source and license before implementation; do not represent queued products as fully reviewed.
