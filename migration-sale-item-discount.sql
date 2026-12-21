-- Per-item discount percent on a sales bill (v36): each medicine line can
-- carry its own Dis% (e.g. Paracetamol 60 with Dis% 10 sells at 54).
-- list_price keeps the price before that line's Dis% for the printed bill;
-- unit_price stays the price actually charged, so reports, returns and
-- profit keep working unchanged. Old rows: list_price NULL, Dis% 0.
-- Run BEFORE restarting the backend:
--   cd ~\pharmacy-system
--   mysql -u root -p pharmacy_db -e "SOURCE migration-sale-item-discount.sql"
-- Safe to run twice: each column is added only if it is not there yet.
-- Fresh installs already have the columns in database/schema.sql.
USE pharmacy_db;

SET @col_exists := (
  SELECT COUNT(*) FROM INFORMATION_SCHEMA.COLUMNS
  WHERE TABLE_SCHEMA = 'pharmacy_db' AND TABLE_NAME = 'sale_items' AND COLUMN_NAME = 'list_price'
);
SET @ddl := IF(@col_exists = 0,
  'ALTER TABLE sale_items ADD COLUMN list_price DECIMAL(12,2) NULL',
  'SELECT 1'
);
PREPARE stmt FROM @ddl;
EXECUTE stmt;
DEALLOCATE PREPARE stmt;

SET @col_exists := (
  SELECT COUNT(*) FROM INFORMATION_SCHEMA.COLUMNS
  WHERE TABLE_SCHEMA = 'pharmacy_db' AND TABLE_NAME = 'sale_items' AND COLUMN_NAME = 'discount_percent'
);
SET @ddl := IF(@col_exists = 0,
  'ALTER TABLE sale_items ADD COLUMN discount_percent DECIMAL(5,2) NOT NULL DEFAULT 0',
  'SELECT 1'
);
PREPARE stmt FROM @ddl;
EXECUTE stmt;
DEALLOCATE PREPARE stmt;
