# UECOA owner installation gates

Preflight only: run `python3 scripts/ci/uecoa_owner_install_preflight.py` to emit read-only SQL using the repository reference. Run the output against Lovable as the owner. No candidate guard is removed. No production DDL is included.

Acceptance: each existing company has 396 exact matched account codes, zero mismatches, 396 reservations, 107 ranges and no extra accounts. Any change requires renewed review. The reference digest is printed for traceability. This does not certify deleted historical codes.

Remaining gates: real independent maker/checker approval of the central template; choose a subscription-safe provisioning policy (current candidate rejects signup without GL atomically); separately reviewed owner SQL for installation and adoption; validate actual authenticated client and close old writers before activation. Never simulate authentication in production. Existing reference and release candidates remain disposable only.


The chart workspace now requires the scoped server response to contain `management_enabled: true`. Missing or false is read-only; a build environment variable cannot activate writes. The owner-side cutover must add this capability only after the new RPC grant, legacy RPC revocation, and scoped actor checks. No such production change is implied by this PR.
