-- SariStone, Batch 6: helpers (cashiers) and the offline sales queue.
-- Helpers belong to one store, sign in with a username (no email reset),
-- and are managed by the store owner. Sales gain an optional client key
-- so a sale sent twice (for example after going back online) is only
-- recorded once.

CREATE TABLE helpers (
  id                   SERIAL PRIMARY KEY,
  store_id             INTEGER NOT NULL REFERENCES stores (id) ON DELETE CASCADE,
  full_name            TEXT NOT NULL,
  username             TEXT NOT NULL,
  password_hash        TEXT NOT NULL,
  is_active            BOOLEAN NOT NULL DEFAULT TRUE,
  must_change_password BOOLEAN NOT NULL DEFAULT TRUE,
  failed_attempts      INTEGER NOT NULL DEFAULT 0,
  locked_until         TIMESTAMPTZ,
  token_version        INTEGER NOT NULL DEFAULT 0,
  last_login_at        TIMESTAMPTZ,
  created_at           TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at           TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- A username is unique within its store, case-insensitively, so two
-- helpers of the same store cannot sign in as each other.
CREATE UNIQUE INDEX helpers_store_username_key ON helpers (store_id, LOWER(username));
CREATE INDEX helpers_store_id_idx ON helpers (store_id);

-- The key the phone generates for a sale, so sending the same sale
-- again returns the sale that already exists instead of selling twice.
-- Only keyed sales are unique: unkeyed sales keep working as before.
ALTER TABLE sales ADD COLUMN client_sale_key TEXT;
CREATE UNIQUE INDEX sales_store_client_key ON sales (store_id, client_sale_key) WHERE client_sale_key IS NOT NULL;
