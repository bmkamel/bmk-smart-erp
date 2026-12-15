-- Companion no-op migration. Its only purpose is to run the pending, owner-reviewed
-- migration 0060_p0_finance_security_hardening in recorded order. It changes nothing itself.
SELECT 1;