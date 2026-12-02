-- SariStone, Batch 3: customers and utang, suppliers and restock purchases.
-- All money is stored as NUMERIC(10,2) in Philippine pesos.
-- Every table is store-scoped: store_id references stores ON DELETE CASCADE
-- and every query filters by the signed-in store.
-- Customer balances are never stored: balance = utang sale totals - utang payments.

CREATE TABLE customers (
  id         SERIAL PRIMARY KEY,
  store_id   INTEGER NOT NULL REFERENCES stores (id) ON DELETE CASCADE,
  name       TEXT NOT NULL,
  mobile     TEXT,
  note       TEXT NOT NULL DEFAULT '',
  is_active  BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX customers_store_id_idx ON customers (store_id);
CREATE INDEX customers_store_name_idx ON customers (store_id, name);

-- Utang sales live in sales (payment_method 'utang', customer_id set).
-- The payment method list gains 'utang', and an utang sale must always
-- name a customer while no other sale may.
ALTER TABLE sales ADD COLUMN customer_id INTEGER REFERENCES customers (id) ON DELETE RESTRICT;
ALTER TABLE sales DROP CONSTRAINT IF EXISTS sales_payment_method_check;
ALTER TABLE sales ADD CONSTRAINT sales_payment_method_check
  CHECK (payment_method IN ('cash', 'gcash', 'maya', 'utang'));
ALTER TABLE sales ADD CONSTRAINT sales_utang_customer_check
  CHECK ((payment_method = 'utang') = (customer_id IS NOT NULL));
CREATE INDEX sales_store_customer_idx ON sales (store_id, customer_id);

CREATE TABLE utang_payments (
  id             SERIAL PRIMARY KEY,
  store_id       INTEGER NOT NULL REFERENCES stores (id) ON DELETE CASCADE,
  customer_id    INTEGER NOT NULL REFERENCES customers (id) ON DELETE CASCADE,
  amount         NUMERIC(10,2) NOT NULL CHECK (amount > 0),
  payment_method TEXT NOT NULL CHECK (payment_method IN ('cash', 'gcash', 'maya')),
  paid_on        DATE NOT NULL,
  note           TEXT NOT NULL DEFAULT '',
  created_at     TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX utang_payments_store_id_idx ON utang_payments (store_id);
CREATE INDEX utang_payments_customer_id_idx ON utang_payments (customer_id);

CREATE TABLE suppliers (
  id         SERIAL PRIMARY KEY,
  store_id   INTEGER NOT NULL REFERENCES stores (id) ON DELETE CASCADE,
  name       TEXT NOT NULL,
  contact    TEXT,
  address    TEXT NOT NULL DEFAULT '',
  note       TEXT NOT NULL DEFAULT '',
  is_active  BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX suppliers_store_id_idx ON suppliers (store_id);
CREATE INDEX suppliers_store_name_idx ON suppliers (store_id, name);

CREATE TABLE purchases (
  id           SERIAL PRIMARY KEY,
  store_id     INTEGER NOT NULL REFERENCES stores (id) ON DELETE CASCADE,
  supplier_id  INTEGER REFERENCES suppliers (id) ON DELETE RESTRICT,
  purchased_on DATE NOT NULL,
  note         TEXT NOT NULL DEFAULT '',
  total        NUMERIC(10,2) NOT NULL CHECK (total >= 0),
  created_at   TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at   TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX purchases_store_id_idx ON purchases (store_id);
CREATE INDEX purchases_supplier_id_idx ON purchases (supplier_id);

CREATE TABLE purchase_items (
  id         SERIAL PRIMARY KEY,
  purchase_id INTEGER NOT NULL REFERENCES purchases (id) ON DELETE CASCADE,
  product_id INTEGER NOT NULL REFERENCES products (id) ON DELETE RESTRICT,
  product_name TEXT NOT NULL,
  unit       TEXT NOT NULL,
  quantity   INTEGER NOT NULL CHECK (quantity > 0),
  unit_cost  NUMERIC(10,2) NOT NULL CHECK (unit_cost >= 0),
  line_total NUMERIC(10,2) NOT NULL CHECK (line_total >= 0)
);

CREATE INDEX purchase_items_purchase_id_idx ON purchase_items (purchase_id);
CREATE INDEX purchase_items_product_id_idx ON purchase_items (product_id);
