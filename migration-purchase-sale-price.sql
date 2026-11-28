-- Sale price set at purchase time (v16): the buyer can set a new sale price
-- when a medicine is re-bought at a different rate (old stock sold out, new
-- batch at a higher or lower rate). Stored per purchase item so a pending
-- (child-branch) purchase applies it only when the Main Branch approves it.
-- NULL means "no change" (old purchases, or the buyer left the price alone).
-- Run BEFORE restarting the backend:
--   cd ~\pharmacy-system
--   mysql -u root -p pharmacy_db -e "SOURCE migration-purchase-sale-price.sql"
-- Safe to run twice: the column is added only if it is not there yet.
-- Fresh installs already have the column in database/schema.sql.
USE pharmacy_db;

SET @col_exists := (
  SELECT COUNT(*)
  FROM INFORMATION_SCHEMA.COLUMNS
  WHERE TABLE_SCHEMA = 'pharmacy_db'
    AND TABLE_NAME = 'purchase_items'
    AND COLUMN_NAME = 'sale_price'
);
SET @ddl := IF(@col_exists = 0,
  'ALTER TABLE purchase_items ADD COLUMN sale_price DECIMAL(12,2) NULL',
  'SELECT 1'
);
PREPARE stmt FROM @ddl;
EXECUTE stmt;
DEALLOCATE PREPARE stmt;
