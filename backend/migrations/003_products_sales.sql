-- SariStone, Batch 2: products, sales, sale items, and stock movements.
-- All money is stored as NUMERIC(10,2) in Philippine pesos.
-- Every table is store-scoped: store_id references stores ON DELETE CASCADE
-- and every query filters by the signed-in store.

CREATE TABLE products (
  id               SERIAL PRIMARY KEY,
  store_id         INTEGER NOT NULL REFERENCES stores (id) ON DELETE CASCADE,
  name             TEXT NOT NULL,
  category         TEXT NOT NULL DEFAULT '',
  cost             NUMERIC(10,2) NOT NULL CHECK (cost >= 0),
  price            NUMERIC(10,2) NOT NULL CHECK (price > 0),
  stock            INTEGER NOT NULL DEFAULT 0 CHECK (stock >= 0),
  unit             TEXT NOT NULL DEFAULT 'pc',
  low_stock_level  INTEGER NOT NULL DEFAULT 0 CHECK (low_stock_level >= 0),
  barcode          TEXT,
  expiry_date      DATE,
  is_active        BOOLEAN NOT NULL DEFAULT TRUE,
  created_at       TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at       TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- A barcode is unique per store when it is set; blank barcodes are NULL.
CREATE UNIQUE INDEX products_store_barcode_key ON products (store_id, barcode) WHERE barcode IS NOT NULL;
CREATE INDEX products_store_id_idx ON products (store_id);
CREATE INDEX products_store_name_idx ON products (store_id, name);

CREATE TABLE sales (
  id              SERIAL PRIMARY KEY,
  store_id        INTEGER NOT NULL REFERENCES stores (id) ON DELETE CASCADE,
  total           NUMERIC(10,2) NOT NULL CHECK (total > 0),
  payment_method  TEXT NOT NULL CHECK (payment_method IN ('cash', 'gcash', 'maya')),
  amount_tendered NUMERIC(10,2) CHECK (amount_tendered IS NULL OR amount_tendered >= 0),
  change_due      NUMERIC(10,2) NOT NULL DEFAULT 0 CHECK (change_due >= 0),
  status          TEXT NOT NULL DEFAULT 'completed' CHECK (status IN ('completed', 'voided')),
  void_reason     TEXT,
  voided_at       TIMESTAMPTZ,
  sold_at         TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  created_at      TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX sales_store_id_idx ON sales (store_id);
CREATE INDEX sales_store_sold_at_idx ON sales (store_id, sold_at DESC);

-- Sale items snapshot the product name, unit, price and cost at sale time,
-- so changing a product later never changes a sale that already happened.
CREATE TABLE sale_items (
  id           SERIAL PRIMARY KEY,
  sale_id      INTEGER NOT NULL REFERENCES sales (id) ON DELETE CASCADE,
  product_id   INTEGER NOT NULL REFERENCES products (id) ON DELETE RESTRICT,
  product_name TEXT NOT NULL,
  unit         TEXT NOT NULL,
  price        NUMERIC(10,2) NOT NULL CHECK (price > 0),
  cost         NUMERIC(10,2) NOT NULL CHECK (cost >= 0),
  quantity     INTEGER NOT NULL CHECK (quantity > 0),
  line_total   NUMERIC(10,2) NOT NULL CHECK (line_total > 0)
);

CREATE INDEX sale_items_sale_id_idx ON sale_items (sale_id);
CREATE INDEX sale_items_product_id_idx ON sale_items (product_id);

-- Every stock change is recorded: sales, voids, adjustments, damage,
-- expiry and restocks, plus the opening stock when a product is created.
CREATE TABLE stock_movements (
  id          SERIAL PRIMARY KEY,
  store_id    INTEGER NOT NULL REFERENCES stores (id) ON DELETE CASCADE,
  product_id  INTEGER NOT NULL REFERENCES products (id) ON DELETE CASCADE,
  change      INTEGER NOT NULL CHECK (change <> 0),
  stock_after INTEGER NOT NULL CHECK (stock_after >= 0),
  reason      TEXT NOT NULL CHECK (reason IN ('sale', 'void', 'adjustment', 'damaged', 'expired', 'restock', 'initial')),
  note        TEXT NOT NULL DEFAULT '',
  created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX stock_movements_store_id_idx ON stock_movements (store_id);
CREATE INDEX stock_movements_product_id_idx ON stock_movements (product_id);
CREATE INDEX stock_movements_created_at_idx ON stock_movements (store_id, created_at DESC);
