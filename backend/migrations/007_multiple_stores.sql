-- SariStone, Batch 6: multiple stores. One store can own another store;
-- the child is one level down only (a child cannot itself add stores).
-- Billing is unchanged: one store still has one subscription of its own.

ALTER TABLE stores ADD COLUMN parent_store_id INTEGER REFERENCES stores (id) ON DELETE SET NULL;
CREATE INDEX stores_parent_store_id_idx ON stores (parent_store_id);
