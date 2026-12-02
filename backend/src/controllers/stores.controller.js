// Stores: list, create, view, edit, restrict / unrestrict, reset password.
const db = require('../db');
const { hashPassword, generateTemporaryPassword } = require('../utils/passwords');
const { logActivity } = require('../utils/activity');
const { notFound, badRequest, conflict } = require('../utils/httpError');
const billing = require('../utils/billing');
const { findActivePlan } = require('./subscriptions.controller');

// Columns that are safe to send to the browser. The password hash is never included.
const STORE_COLUMNS = `
  st.id, st.store_name, st.owner_name, st.email, st.mobile, st.address, st.username,
  st.must_change_password, st.is_restricted, st.restriction_reason, st.restricted_at,
  rb.full_name AS restricted_by_name, cb.full_name AS created_by_name,
  st.created_at, st.updated_at,
  latest.id AS subscription_id, latest.plan_name, latest.price AS plan_price, latest.status AS subscription_status,
  latest.current_period_end AS subscription_period_end`;

const STORE_JOINS = `
  FROM stores st
  LEFT JOIN admins rb ON rb.id = st.restricted_by
  LEFT JOIN admins cb ON cb.id = st.created_by
  -- The store's current subscription, or the latest one when none is current.
  LEFT JOIN LATERAL (
    SELECT sub.id, sub.plan_name, sub.price, sub.status, sub.current_period_end
      FROM subscriptions sub
     WHERE sub.store_id = st.id
     ORDER BY (sub.status IN ('trial', 'active', 'past_due')) DESC, sub.created_at DESC, sub.id DESC
     LIMIT 1
  ) latest ON TRUE`;

const displayName = (store) => `${store.store_name} (${store.owner_name})`;

async function findStore(id, client = db) {
  const result = await client.query(`SELECT ${STORE_COLUMNS} ${STORE_JOINS} WHERE st.id = $1`, [id]);
  if (result.rowCount === 0) throw notFound('Store not found.');
  return result.rows[0];
}

// GET /api/stores?search=&status=&page=&page_size=
async function listStores(req, res) {
  await billing.ensureBillingUpToDate();
  const { search, status, page, page_size } = req.valid.query;

  const where = [];
  const params = [];
  if (search) {
    params.push(`%${search}%`);
    where.push(`(st.store_name ILIKE $${params.length}
                 OR st.owner_name ILIKE $${params.length}
                 OR st.email ILIKE $${params.length}
                 OR st.username ILIKE $${params.length}
                 OR st.mobile ILIKE $${params.length})`);
  }
  if (status === 'active') where.push('st.is_restricted = FALSE');
  if (status === 'restricted') where.push('st.is_restricted = TRUE');
  const whereSql = where.length > 0 ? `WHERE ${where.join(' AND ')}` : '';

  const total = await db.query(`SELECT COUNT(*)::int AS count ${STORE_JOINS} ${whereSql}`, params);
  const rows = await db.query(
    `SELECT ${STORE_COLUMNS} ${STORE_JOINS} ${whereSql}
      ORDER BY st.store_name, st.id
      LIMIT $${params.length + 1} OFFSET $${params.length + 2}`,
    [...params, page_size, (page - 1) * page_size]
  );

  res.json({ items: rows.rows, total: total.rows[0].count, page, page_size });
}

// GET /api/stores/:id
async function getStore(req, res) {
  await billing.ensureBillingUpToDate();
  res.json({ store: await findStore(req.valid.params.id) });
}

// POST /api/stores
async function createStore(req, res) {
  const body = req.valid.body;

  // An optional plan starts the store's first subscription in the same step.
  const plan = body.plan_id ? await findActivePlan(body.plan_id) : null;
  const passwordHash = await hashPassword(body.temporary_password);

  const store = await db.withTransaction(async (client) => {
    const inserted = await client.query(
      `INSERT INTO stores (store_name, owner_name, email, mobile, address, username, password_hash, created_by)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8) RETURNING id`,
      [body.store_name, body.owner_name, body.email, body.mobile, body.address, body.username, passwordHash, req.admin.id]
    );
    const storeId = inserted.rows[0].id;
    await logActivity(
      req,
      { action: 'store.create', entityType: 'store', entityId: storeId, description: `Created store ${body.store_name} (${body.username})` },
      client
    );

    if (plan) {
      const subscription = await billing.createSubscription(client, { storeId, plan, withTrial: body.with_trial, adminId: req.admin.id });
      await logActivity(
        req,
        {
          action: 'subscription.create',
          entityType: 'subscription',
          entityId: subscription.id,
          description: `Added a ${plan.name} subscription for ${body.store_name} by hand${subscription.status === 'trial' ? ', starting with a trial' : ''}`,
        },
        client
      );
    }
    return findStore(storeId, client);
  });

  res.status(201).json({ store });
}

// PATCH /api/stores/:id
async function updateStore(req, res) {
  const { id } = req.valid.params;
  const body = req.valid.body;
  await findStore(id);

  await db.query(
    `UPDATE stores
        SET store_name = $1, owner_name = $2, email = $3, mobile = $4, address = $5,
            username = $6, updated_at = NOW()
      WHERE id = $7`,
    [body.store_name, body.owner_name, body.email, body.mobile, body.address, body.username, id]
  );
  const store = await findStore(id);

  await logActivity(req, { action: 'store.update', entityType: 'store', entityId: id, description: `Edited store ${displayName(store)} (${store.username})` });
  res.json({ store });
}

// POST /api/stores/:id/restrict   { reason }
async function restrictStore(req, res) {
  const { id } = req.valid.params;
  const { reason } = req.valid.body;
  const before = await findStore(id);
  if (before.is_restricted) throw conflict('This store is already restricted.');

  await db.query(
    `UPDATE stores
        SET is_restricted = TRUE, restriction_reason = $1, restricted_at = NOW(), restricted_by = $2, updated_at = NOW()
      WHERE id = $3`,
    [reason, req.admin.id, id]
  );
  const store = await findStore(id);

  await logActivity(req, { action: 'store.restrict', entityType: 'store', entityId: id, description: `Restricted store ${displayName(store)}. Reason: ${reason}` });
  res.json({ store });
}

// POST /api/stores/:id/unrestrict
async function unrestrictStore(req, res) {
  const { id } = req.valid.params;
  const before = await findStore(id);
  if (!before.is_restricted) throw conflict('This store is not restricted.');

  await db.query(
    `UPDATE stores
        SET is_restricted = FALSE, restriction_reason = NULL, restricted_at = NULL, restricted_by = NULL, updated_at = NOW()
      WHERE id = $1`,
    [id]
  );
  const store = await findStore(id);

  await logActivity(req, { action: 'store.unrestrict', entityType: 'store', entityId: id, description: `Removed the restriction on store ${displayName(store)}` });
  res.json({ store });
}

// POST /api/stores/:id/reset-password
async function resetStorePassword(req, res) {
  const { id } = req.valid.params;
  const store = await findStore(id);
  const temporaryPassword = generateTemporaryPassword();

  await db.query('UPDATE stores SET password_hash = $1, must_change_password = TRUE, updated_at = NOW() WHERE id = $2', [
    await hashPassword(temporaryPassword),
    id,
  ]);

  await logActivity(req, { action: 'store.reset_password', entityType: 'store', entityId: id, description: `Reset the password of store ${displayName(store)}` });

  // Shown once to the admin. Only the hash is stored.
  res.json({ temporary_password: temporaryPassword });
}

module.exports = { listStores, getStore, createStore, updateStore, restrictStore, unrestrictStore, resetStorePassword, findStore };
