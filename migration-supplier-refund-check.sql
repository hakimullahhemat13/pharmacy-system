-- Allow negative supplier_payments rows: a refund received from a
-- supplier who owes the pharmacy is stored as a negative payment.
-- Run once before restarting the backend. Safe to run again: if the
-- constraint is already gone/changed, MySQL reports an error and
-- nothing changes.
ALTER TABLE supplier_payments DROP CHECK chk_supplier_payments_amount;
ALTER TABLE supplier_payments ADD CONSTRAINT chk_supplier_payments_amount CHECK (amount <> 0);
