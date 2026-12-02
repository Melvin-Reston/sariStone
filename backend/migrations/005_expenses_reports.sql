-- SariStone, Batch 4: expenses, and store settings on the store row.
-- All money is stored as NUMERIC(10,2) in Philippine pesos.
-- Reports read sales, expenses and utang balances; nothing is stored twice.

CREATE TABLE expenses (
  id           SERIAL PRIMARY KEY,
  store_id     INTEGER NOT NULL REFERENCES stores (id) ON DELETE CASCADE,
  category     TEXT NOT NULL,
  amount       NUMERIC(10,2) NOT NULL CHECK (amount > 0),
  expense_date DATE NOT NULL,
  note         TEXT NOT NULL DEFAULT '',
  created_at   TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at   TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX expenses_store_id_idx ON expenses (store_id);
CREATE INDEX expenses_store_date_idx ON expenses (store_id, expense_date DESC);

-- The receipt header prints on sale receipts, and the default low-stock
-- level is used when a new product does not name its own level.
ALTER TABLE stores ADD COLUMN receipt_header TEXT NOT NULL DEFAULT '';
ALTER TABLE stores ADD COLUMN default_low_stock_level INTEGER NOT NULL DEFAULT 0 CHECK (default_low_stock_level >= 0);
