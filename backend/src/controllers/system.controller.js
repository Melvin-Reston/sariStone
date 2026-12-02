// Overview counts, activity log, and the payment QR code settings.
const db = require('../db');
const { logActivity } = require('../utils/activity');
const { notFound, badRequest } = require('../utils/httpError');
const { config } = require('../config');
const billing = require('../utils/billing');
const { readImageFile, sendBytes } = require('../utils/uploads');
const branding = require('../utils/branding');

// GET /api/overview  (every number comes straight from the database)
async function getOverview(req, res) {
  await billing.ensureBillingUpToDate();
  const counts = await db.query(
    `SELECT
      (SELECT COUNT(*)::int FROM stores)                                                     AS total_stores,
      (SELECT COUNT(*)::int FROM stores WHERE is_restricted)                                 AS restricted_stores,
      (SELECT COUNT(*)::int FROM stores WHERE created_at >= date_trunc('month', NOW()))      AS new_signups_this_month,
      (SELECT COUNT(*)::int FROM subscriptions WHERE status IN ('trial', 'active'))            AS active_subscriptions,
      (SELECT COUNT(*)::int FROM subscriptions WHERE status = 'trial')                         AS trial_subscriptions,
      (SELECT COUNT(*)::int FROM payments WHERE status = 'pending')                            AS pending_payments,
      (SELECT COALESCE(SUM(amount), 0)::numeric(12,2) FROM payments
        WHERE status = 'confirmed'
          AND paid_on >= date_trunc('month', NOW() AT TIME ZONE $1)::date
          AND paid_on <  (date_trunc('month', NOW() AT TIME ZONE $1) + INTERVAL '1 month')::date) AS income_this_month`,
    [config.timezone]
  );

  const recentStores = await db.query(`
    SELECT st.id, st.store_name, st.owner_name, st.username, st.is_restricted, st.created_at
      FROM stores st
     ORDER BY st.created_at DESC, st.id DESC LIMIT 5
  `);

  const recentActivity = await db.query(`
    SELECT id, admin_name, admin_role, action, description, created_at
      FROM activity_log ORDER BY created_at DESC, id DESC LIMIT 6
  `);

  res.json({
    counts: counts.rows[0],
    recent_stores: recentStores.rows,
    recent_activity: recentActivity.rows,
  });
}

// GET /api/activity?search=&action=&admin_id=&from=&to=&page=&page_size=
async function listActivity(req, res) {
  const { search, action, admin_id, from, to, page, page_size } = req.valid.query;

  const where = [];
  const params = [];
  if (search) {
    params.push(`%${search}%`);
    where.push(`(description ILIKE $${params.length} OR admin_name ILIKE $${params.length})`);
  }
  if (action) {
    // "store" matches store.create, store.update, ... ; "store.create" matches only that one.
    params.push(action.includes('.') ? action : `${action}.%`);
    where.push(`action LIKE $${params.length}`);
  }
  if (admin_id) {
    params.push(admin_id);
    where.push(`admin_id = $${params.length}`);
  }
  if (from) {
    params.push(from);
    where.push(`created_at >= $${params.length}::date`);
  }
  if (to) {
    params.push(to);
    where.push(`created_at < ($${params.length}::date + 1)`);
  }
  const whereSql = where.length > 0 ? `WHERE ${where.join(' AND ')}` : '';

  const total = await db.query(`SELECT COUNT(*)::int AS count FROM activity_log ${whereSql}`, params);
  const rows = await db.query(
    `SELECT id, admin_id, admin_name, admin_role, action, entity_type, entity_id, description, ip_address, created_at
       FROM activity_log ${whereSql}
      ORDER BY created_at DESC, id DESC
      LIMIT $${params.length + 1} OFFSET $${params.length + 2}`,
    [...params, page_size, (page - 1) * page_size]
  );
  const admins = await db.query('SELECT id, full_name, role FROM admins ORDER BY id');

  res.json({ items: rows.rows, total: total.rows[0].count, page, page_size, admins: admins.rows });
}

// The payment QR code settings. The QR image itself lives in the
// database (branding_images), not as a file on disk, so a redeploy
// cannot wipe it; its label and instructions live in the settings table.
const PAYMENT_SETTING_KEYS = ['payment_label', 'payment_account_name', 'payment_instructions'];

async function readPaymentSettings(client = db) {
  const result = await client.query(
    `SELECT key, value, updated_at FROM settings WHERE key IN (${PAYMENT_SETTING_KEYS.map((_, i) => `$${i + 1}`).join(', ')})`,
    PAYMENT_SETTING_KEYS
  );
  const byKey = Object.fromEntries(result.rows.map((row) => [row.key, row]));
  const value = (key) => (byKey[key] ? byKey[key].value : '');
  const updatedAt = result.rows.reduce((latest, row) => (!latest || row.updated_at > latest ? row.updated_at : latest), null);
  const flags = await branding.brandingFlags(client);

  return {
    has_qr: flags.has_qr,
    label: value('payment_label'),
    account_name: value('payment_account_name'),
    instructions: value('payment_instructions'),
    updated_at: updatedAt,
  };
}

// GET /api/settings
async function getSettings(req, res) {
  res.json({ payment: await readPaymentSettings() });
}

async function saveSetting(client, key, value) {
  await client.query(
    `INSERT INTO settings (key, value) VALUES ($1, $2)
     ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_at = NOW()`,
    [key, value]
  );
}

// PUT /api/settings/payment   (form: label, account_name, instructions, qr_image?, remove_qr?)
// Saves the one payment QR code that store owners see when they pay.
// The image is stored in the database, so it survives a redeploy.
async function updatePaymentSettings(req, res) {
  const { label, account_name, instructions, remove_qr } = req.valid.body;
  const before = await readPaymentSettings();
  const newQr = req.file ? readImageFile(req.file, 'qr_image') : null;

  await db.withTransaction(async (client) => {
    await saveSetting(client, 'payment_label', label);
    await saveSetting(client, 'payment_account_name', account_name);
    await saveSetting(client, 'payment_instructions', instructions);

    if (newQr) await branding.saveBrandingImage(branding.PAYMENT_QR_KEY, newQr, client);
    else if (remove_qr) await branding.deleteBrandingImage(branding.PAYMENT_QR_KEY, client);

    const change = newQr
      ? before.has_qr
        ? 'Replaced the payment QR code'
        : 'Uploaded the payment QR code'
      : remove_qr && before.has_qr
        ? 'Removed the payment QR code'
        : 'Updated the payment details';
    await logActivity(req, { action: 'settings.payment_qr', entityType: 'settings', description: `${change}${account_name ? ` (account name: ${account_name})` : ''}` }, client);
  });

  res.json({ payment: await readPaymentSettings() });
}

// GET /api/settings/payment/qr  (the QR code image, for signed-in admins)
async function getPaymentQrImage(req, res) {
  const image = await branding.readBrandingImage(branding.PAYMENT_QR_KEY);
  if (!image) throw notFound('No payment QR code has been set yet.');
  sendBytes(res, image.data, image.mime);
}

module.exports = {
  getOverview,
  listActivity,
  getSettings,
  readPaymentSettings,
  updatePaymentSettings,
  getPaymentQrImage,
};
