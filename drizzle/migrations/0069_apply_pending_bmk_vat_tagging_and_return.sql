-- Companion no-op migration. Its only purpose is to carry the pending, reviewed
-- migration 0068_bmk_vat_tagging_and_return (main 2b90446, PR #310 + #311) through the
-- managed migration path in recorded order. It changes nothing itself.
SELECT 1;