-- Sale price set at purchase time (v16): the buyer can set a new sale price
-- when a medicine is re-bought at a different rate (old stock sold out, new
-- batch at a higher or lower rate). Stored per purchase item so a pending
-- (child-branch) purchase applies it only when the Main Branch approves it.
-- NULL means "no change" (old purchases, or the buyer left the price alone).
ALTER TABLE purchase_items ADD COLUMN sale_price DECIMAL(12,2) NULL;
