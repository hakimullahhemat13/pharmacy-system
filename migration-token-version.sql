-- Session invalidation on password change (2026-11-23).
-- Run BEFORE restarting the backend:
--   cd ~\pharmacy-system
--   mysql -u root -p pharmacy_db -e "SOURCE migration-token-version.sql"
-- Every login token now carries the user's token_version, and the
-- server rejects a token whose version no longer matches the database
-- row. Changing your own password, or an admin resetting a password,
-- bumps token_version, so every existing session of that user stops
-- working at once and they must log in again with the new password.
-- Tokens issued before this change carry no token_version and are
-- treated as version 0, so existing logins keep working until the
-- next password change. Fresh installs already have the column in
-- database/schema.sql; this file is only for existing databases.
-- Safe to run twice: the column is added only if it is not there yet.
USE pharmacy_db;

SET @col_exists := (
  SELECT COUNT(*)
  FROM INFORMATION_SCHEMA.COLUMNS
  WHERE TABLE_SCHEMA = 'pharmacy_db'
    AND TABLE_NAME = 'users'
    AND COLUMN_NAME = 'token_version'
);
SET @ddl := IF(@col_exists = 0,
  'ALTER TABLE users ADD COLUMN token_version INT NOT NULL DEFAULT 0',
  'SELECT 1'
);
PREPARE stmt FROM @ddl;
EXECUTE stmt;
DEALLOCATE PREPARE stmt;
