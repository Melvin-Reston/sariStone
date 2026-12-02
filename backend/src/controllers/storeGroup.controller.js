// Multiple stores (Batch 6). One store can own one level of extra stores;
// billing is unchanged — every store still has its own subscription.
// Switching stores returns a fresh store token for the target store.
const db = require('../db');
const { hashPassword } = require('../utils/passwords');
const { logSystemActivity } = require('../utils/activity');
const { signStoreToken } = require('../middleware/storeAuth');
const { publicStore } = require('./storeAuth.controller');
const { forbidden, notFound, badRequest } = require('../utils/httpError');

// The root of a group: the store itself when it has no parent, else its parent.
async function groupRootId(storeId, client = db) {
  const result = await client.query('SELECT parent_store_id FROM stores WHERE id = $1', [storeId]);
  if (result.rowCount === 0) throw notFound('Store not found.');
  return result.rows[0].parent_store_id || storeId;
}

// Every store in the group: the root and all of its children.
async function groupStores(storeId, client = db) {
  const rootId = await groupRootId(storeId, client);
  const result = await client.query(
    `SELECT st.id, st.store_name, st.owner_name, st.email, st.mobile, st.address, st.username,
            st.must_change_password, st.is_restricted, st.restriction_reason, st.created_at,
            st.receipt_header, st.default_low_stock_level, st.trial_ends_at, st.parent_store_id,
            sub.plan_name, sub.status AS subscription_status
       FROM stores st
       LEFT JOIN LATERAL (
         SELECT sub.plan_name, sub.status
           FROM subscriptions sub
          WHERE sub.store_id = st.id
          ORDER BY (sub.status IN ('trial', 'active', 'past_due')) DESC, sub.created_at DESC, sub.id DESC
          LIMIT 1
       ) sub ON TRUE
      WHERE st.id = $1 OR st.parent_store_id = $1
      ORDER BY st.id = $1 DESC, st.store_name, st.id`,
    [rootId]
  );
  return { rootId, stores: result.rows };
}

// GET /api/store/my-stores — the stores in this store's group.
async function listMyStores(req, res) {
  const { stores } = await groupStores(req.store.id);
  res.json({
    items: stores.map((row) => ({
      ...publicStore(row),
      parent_store_id: row.parent_store_id,
      plan_name: row.plan_name || null,
      subscription_status: row.subscription_status || null,
      is_current: row.id === req.store.id,
    })),
  });
}

// POST /api/store/my-stores — add another store. Only a store with no
// parent can add one (one level only); the new store's parent is this store.
async function createAdditionalStore(req, res) {
  const body = req.valid.body;

  const current = await db.query('SELECT parent_store_id FROM stores WHERE id = $1', [req.store.id]);
  if (current.rows[0].parent_store_id) {
    throw forbidden('A store added by another store cannot add stores of its own.', { code: 'CHILD_CANNOT_ADD_STORE' });
  }

  const store = await db.withTransaction(async (client) => {
    const inserted = await client.query(
      `INSERT INTO stores (store_name, owner_name, email, mobile, address, username, password_hash, must_change_password, parent_store_id)
       VALUES ($1, $2, $3, $4, $5, $6, $7, FALSE, $8) RETURNING id`,
      [body.store_name, body.owner_name, body.email, body.mobile, body.address, body.username, await hashPassword(body.password), req.store.id]
    );
    const storeId = inserted.rows[0].id;
    await logSystemActivity(
      {
        action: 'store.register',
        entityType: 'store',
        entityId: storeId,
        description: `Store ${body.store_name} (${body.username}) added by store ${req.store.store_name}`,
      },
      client
    );
    const found = await client.query('SELECT * FROM stores WHERE id = $1', [storeId]);
    return found.rows[0];
  });

  res.status(201).json({ store: { ...publicStore(store), parent_store_id: store.parent_store_id } });
}

// POST /api/store/switch-store { store_id } — allowed only within the
// same group. Returns a fresh token for the target store, so the
// switched-to store's subscription, plans and payments follow it exactly
// as if the owner had signed in to it directly.
async function switchStore(req, res) {
  const { store_id } = req.valid.body;
  const { stores } = await groupStores(req.store.id);
  const target = stores.find((row) => row.id === store_id);
  if (!target) {
    throw badRequest('That store is not in this group of stores.', { code: 'STORE_NOT_IN_GROUP' });
  }
  if (target.is_restricted) {
    throw forbidden('That store is restricted. Please contact the administrator.', {
      code: 'ACCOUNT_RESTRICTED',
      reason: target.restriction_reason,
    });
  }
  const full = await db.query('SELECT * FROM stores WHERE id = $1', [store_id]);
  const store = full.rows[0];
  res.json({ token: signStoreToken(store), store: { ...publicStore(store), parent_store_id: store.parent_store_id } });
}

module.exports = { listMyStores, createAdditionalStore, switchStore, groupStores };
