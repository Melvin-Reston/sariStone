-- SariStone, Batch 1: admin accounts, stores (owners), activity log,
-- settings, and images that must survive a redeploy (the payment QR code).
-- All money is stored as NUMERIC(10,2) in Philippine pesos.

CREATE TABLE admins (
  id                   SERIAL PRIMARY KEY,
  role                 TEXT NOT NULL UNIQUE CHECK (role IN ('super_user', 'admin')),
  full_name            TEXT NOT NULL,
  email                TEXT NOT NULL UNIQUE,
  password_hash        TEXT NOT NULL,
  is_active            BOOLEAN NOT NULL DEFAULT TRUE,
  must_change_password BOOLEAN NOT NULL DEFAULT FALSE,
  failed_attempts      INTEGER NOT NULL DEFAULT 0,
  locked_until         TIMESTAMPTZ,
  token_version        INTEGER NOT NULL DEFAULT 0,
  last_login_at        TIMESTAMPTZ,
  created_at           TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at           TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE password_reset_tokens (
  id         SERIAL PRIMARY KEY,
  admin_id   INTEGER NOT NULL REFERENCES admins (id) ON DELETE CASCADE,
  token_hash TEXT NOT NULL UNIQUE,
  expires_at TIMESTAMPTZ NOT NULL,
  used_at    TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- One row per store. The owner signs in with the store account; the store
-- is the subscriber. Products, sales and the rest arrive in later batches.
CREATE TABLE stores (
  id                   SERIAL PRIMARY KEY,
  store_name           TEXT NOT NULL,
  owner_name           TEXT NOT NULL,
  email                TEXT NOT NULL UNIQUE,
  mobile               TEXT NOT NULL,
  address              TEXT NOT NULL DEFAULT '',
  username             TEXT NOT NULL UNIQUE,
  password_hash        TEXT NOT NULL,
  must_change_password BOOLEAN NOT NULL DEFAULT TRUE,
  is_restricted        BOOLEAN NOT NULL DEFAULT FALSE,
  restriction_reason   TEXT,
  restricted_at        TIMESTAMPTZ,
  restricted_by        INTEGER REFERENCES admins (id) ON DELETE SET NULL,
  created_by           INTEGER REFERENCES admins (id) ON DELETE SET NULL,
  failed_attempts      INTEGER NOT NULL DEFAULT 0,
  locked_until         TIMESTAMPTZ,
  token_version        INTEGER NOT NULL DEFAULT 0,
  last_login_at        TIMESTAMPTZ,
  trial_ends_at        TIMESTAMPTZ,
  created_at           TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at           TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX stores_created_at_idx ON stores (created_at);

CREATE TABLE store_password_reset_tokens (
  id         SERIAL PRIMARY KEY,
  store_id   INTEGER NOT NULL REFERENCES stores (id) ON DELETE CASCADE,
  token_hash TEXT NOT NULL UNIQUE,
  expires_at TIMESTAMPTZ NOT NULL,
  used_at    TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE activity_log (
  id          BIGSERIAL PRIMARY KEY,
  admin_id    INTEGER REFERENCES admins (id) ON DELETE SET NULL,
  admin_name  TEXT NOT NULL,
  admin_role  TEXT NOT NULL,
  action      TEXT NOT NULL,
  entity_type TEXT,
  entity_id   INTEGER,
  description TEXT NOT NULL,
  ip_address  TEXT,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX activity_log_created_at_idx ON activity_log (created_at DESC);
CREATE INDEX activity_log_action_idx ON activity_log (action);

CREATE TABLE settings (
  key        TEXT PRIMARY KEY,
  value      TEXT NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Images stored as bytes so a redeploy cannot wipe them.
CREATE TABLE branding_images (
  key        TEXT PRIMARY KEY,
  data       BYTEA NOT NULL,
  mime       TEXT NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
