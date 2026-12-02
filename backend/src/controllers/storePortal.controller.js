// Store-facing endpoints: the store's own profile, dashboard and plan
// choice, announcements, the payment QR code, the store's own invoices
// and sending a QR payment. Products, sales and stock arrived in Batch 2.
const db = require('../db');
const { config } = require('../config');
const { badRequest, notFound } = require('../utils/httpError');
const billing = require('../utils/billing');
const { dashboardStats } = require('./storeSales.controller');
const { saveImage, deleteImage, sendBytes } = require('../utils/uploads');
const branding = require('../utils/branding');
const { TODAY, resolvePaidOn, lockPayableInvoice } = require('./invoices.controller');
const { readPaymentSettings } = require('./system.controller');
const { findActivePlan, assertNoCurrentSubscription, voidUnpaidInvoices } = require('./subscriptions.controller');
const { hashPassword, verifyPassword } = require('../utils/passwords');
const { signStoreToken } = require('../middleware/storeAuth');
const { logSystemActivity } = require('../utils/activity');
const { publicStore } = require('./storeAuth.controller');

// The store's own record with its current (or latest) subscription.
async function findSelf(storeId, client = db) {
  const result = await client.query(
    `SELECT st.id, st.store_name, st.owner_name, st.email, st.mobile, st.address, st.username,
            st.must_change_password, st.is_restricted, st.restriction_reason, st.created_at,
            st.receipt_header, st.default_low_stock_level, st.parent_store_id,
            st.trial_ends_at AS window_ends_at,
            sub.id AS subscription_id, sub.plan_id, sub.plan_name, sub.price AS plan_price,
            sub.billing_cycle, sub.status AS subscription_status, sub.trial_ends_at,
            sub.current_period_start, sub.current_period_end
       FROM stores st
       LEFT JOIN LATERAL (
         SELECT sub.id, sub.plan_id, sub.plan_name, sub.price, sub.billing_cycle, sub.status,
                sub.trial_ends_at, sub.current_period_start, sub.current_period_end
           FROM subscriptions sub
          WHERE sub.store_id = st.id
          ORDER BY (sub.status IN ('trial', 'active', 'past_due')) DESC, sub.created_at DESC, sub.id DESC
          LIMIT 1
       ) sub ON TRUE
      WHERE st.id = $1`,
    [storeId]
  );
  if (result.rowCount === 0) throw notFound('Store not found.');
  return result.rows[0];
}

// The subscription part of findSelf, or null when the store never had one.
function subscriptionOf(self) {
  if (!self.subscription_id) return null;
  return {
    id: self.subscription_id,
    plan_id: self.plan_id,
    plan_name: self.plan_name,
    price: self.plan_price,
    billing_cycle: self.billing_cycle,
    status: self.subscription_status,
    trial_ends_at: self.trial_ends_at,
    // The end of the store's one free window (from its first
    // subscription), whether or not the current subscription is a trial.
    window_ends_at: self.window_ends_at || null,
    current_period_start: self.current_period_start,
    current_period_end: self.current_period_end,
  };
}

// GET /api/store/me  (the signed-in store and its subscription)
async function getMe(req, res) {
  await billing.ensureBillingUpToDate();
  const self = await findSelf(req.store.id);
  res.json({
    store: { ...publicStore(self), created_at: self.created_at },
    subscription: subscriptionOf(self),
  });
}

// PATCH /api/store/me  (only the store profile fields and the Batch 4
// store settings: name, owner, email, mobile, address, receipt header
// and default low-stock level)
// The username, restriction and subscription are never changed here.
async function updateMe(req, res) {
  const forbiddenKeys = ['username', 'password', 'password_hash', 'is_restricted', 'must_change_password', 'restriction_reason'];
  const refused = Object.keys(req.body || {}).filter((key) => forbiddenKeys.includes(key));
  if (refused.length > 0) {
    throw badRequest('Only the store name, owner name, email, mobile, address, receipt header and default low-stock level can be changed here.', {
      code: 'VALIDATION_ERROR',
      errors: { [refused[0]]: 'This cannot be changed here.' },
    });
  }

  const body = req.valid.body;
  const sets = ['store_name = $1', 'owner_name = $2', 'email = $3', 'mobile = $4', 'address = $5'];
  const params = [body.store_name, body.owner_name, body.email, body.mobile, body.address];
  if (body.receipt_header !== undefined) {
    params.push(body.receipt_header);
    sets.push(`receipt_header = $${params.length}`);
  }
  if (body.default_low_stock_level !== undefined) {
    params.push(body.default_low_stock_level);
    sets.push(`default_low_stock_level = $${params.length}`);
  }
  params.push(req.store.id);
  const result = await db.query(
    `UPDATE stores SET ${sets.join(', ')}, updated_at = NOW() WHERE id = $${params.length} RETURNING *`,
    params
  );
  res.json({ store: publicStore(result.rows[0]) });
}

// POST /api/store/change-password
async function changePassword(req, res) {
  const { current_password, new_password } = req.valid.body;

  const result = await db.query('SELECT password_hash FROM stores WHERE id = $1', [req.store.id]);
  const matches = await verifyPassword(current_password, result.rows[0].password_hash);
  if (!matches) {
    throw badRequest('Current password is incorrect.', { errors: { current_password: 'Current password is incorrect.' } });
  }
  if (current_password === new_password) {
    throw badRequest('Choose a new password that is different from the current one.', {
      errors: { new_password: 'Choose a password that is different from the current one.' },
    });
  }

  // token_version + 1 signs out every other session; a fresh token keeps this one signed in.
  const updated = await db.query(
    `UPDATE stores SET password_hash = $1, must_change_password = FALSE, token_version = token_version + 1, updated_at = NOW()
      WHERE id = $2 RETURNING *`,
    [await hashPassword(new_password), req.store.id]
  );
  const store = updated.rows[0];
  await db.query('UPDATE store_password_reset_tokens SET used_at = NOW() WHERE store_id = $1 AND used_at IS NULL', [store.id]);

  res.json({ message: 'Password changed.', token: signStoreToken(store), store: publicStore(store) });
}

// GET /api/store/dashboard
async function getDashboard(req, res) {
  await billing.ensureBillingUpToDate();
  const self = await findSelf(req.store.id);

  // The earliest invoice the store still has to pay, if any.
  const invoice = await db.query(
    `SELECT id, invoice_number, plan_name, amount, due_date::text AS due_date, issued_at,
            (status = 'unpaid' AND due_date < ${TODAY}) AS is_overdue,
            (SELECT p.status FROM payments p WHERE p.invoice_id = i.id ORDER BY p.created_at DESC, p.id DESC LIMIT 1) AS latest_payment_status
       FROM invoices i
      WHERE i.store_id = $1 AND i.status = 'unpaid'
      ORDER BY i.due_date, i.id LIMIT 1`,
    [req.store.id]
  );

  res.json({
    store: { ...publicStore(self), created_at: self.created_at },
    subscription: subscriptionOf(self),
    next_invoice: invoice.rows[0] || null,
    announcements: await fetchAnnouncements(req.store.id),
    // Real Batch 2 numbers: today's sales and profit, alert counts,
    // best sellers and recent sales. No number here is faked.
    ...(await dashboardStats(req.store.id)),
  });
}

// POST /api/store/subscription/change-plan  { plan_id }  (Change plan: ends the current
// subscription and starts a new one on the chosen plan, following the same billing rules the
// admin's change-plan uses — unpaid invoices are voided, and a payment waiting for confirmation
// blocks the change. The free window is never restarted: a trial on the new plan only runs to
// the end of the window the store's first subscription started, and Store Free can never
// be chosen again once the store has had any subscription.)
async function changeMyPlan(req, res) {
  const { plan_id } = req.valid.body;

  const subscription = await db.withTransaction(async (client) => {
    const current = await client.query(
      `SELECT * FROM subscriptions WHERE store_id = $1 AND status IN ('trial', 'active', 'past_due')
        ORDER BY created_at DESC, id DESC LIMIT 1 FOR UPDATE`,
      [req.store.id]
    );
    if (current.rowCount === 0) {
      throw badRequest('You have no current subscription. Choose a plan instead.', { code: 'NO_CURRENT_SUBSCRIPTION' });
    }
    const old = current.rows[0];
    if (old.plan_id === plan_id) {
      throw badRequest('You are already on this plan.', { code: 'VALIDATION_ERROR', errors: { plan_id: 'You are already on this plan.' } });
    }
    const plan = await findActivePlan(plan_id, client);

    await voidUnpaidInvoices(old.id, `Plan changed to ${plan.name}`, client);
    await billing.endSubscription(client, old, 'cancelled', new Date(), `Changed plan to ${plan.name}`);
    // A trial is only what is left of the store's free window; the
    // window itself (stores.trial_ends_at) is never restarted here.
    const created = await billing.createSubscription(client, {
      storeId: req.store.id,
      plan,
      withTrial: true,
    });
    await logSystemActivity(
      {
        action: 'subscription.change_plan',
        entityType: 'subscription',
        entityId: created.id,
        description: `Store ${req.store.store_name} changed its plan from ${old.plan_name} to ${plan.name}${created.status === 'trial' ? ', starting with a trial' : ''}`,
      },
      client
    );
    return created;
  });

  res.status(201).json({ subscription });
}

// GET /api/store/subscription  (the signed-in store's current or latest subscription)
async function getMySubscription(req, res) {
  await billing.ensureBillingUpToDate();
  const self = await findSelf(req.store.id);
  res.json({ subscription: subscriptionOf(self) });
}

// POST /api/store/subscription  { plan_id }  (Choose Plan: starts the store's subscription)
async function createMySubscription(req, res) {
  const { plan_id } = req.valid.body;
  const plan = await findActivePlan(plan_id);

  const subscription = await db.withTransaction(async (client) => {
    await assertNoCurrentSubscription(req.store.id, client);
    // A trial is only what is left of the store's free window; the
    // window itself (stores.trial_ends_at) is never restarted here.
    const created = await billing.createSubscription(client, {
      storeId: req.store.id,
      plan,
      withTrial: true,
    });
    await logSystemActivity(
      {
        action: 'subscription.create',
        entityType: 'subscription',
        entityId: created.id,
        description: `Store ${req.store.store_name} chose ${plan.name}${created.status === 'trial' ? ', starting with a trial' : ''}`,
      },
      client
    );
    return created;
  });

  res.status(201).json({ subscription });
}

// A store counts as "pro" while it has a current subscription on a paid plan. Everyone else is "free".
async function storeTier(storeId) {
  const result = await db.query(
    `SELECT 1 FROM subscriptions WHERE store_id = $1 AND status IN ('trial', 'active', 'past_due') AND price > 0`,
    [storeId]
  );
  return result.rowCount > 0 ? 'pro' : 'free';
}

// The announcements that are live today and meant for this store.
async function fetchAnnouncements(storeId) {
  const tier = await storeTier(storeId);
  const result = await db.query(
    `SELECT id, title, body, audience, starts_on::text AS starts_on, ends_on::text AS ends_on, created_at
       FROM announcements
      WHERE ends_on >= ${TODAY}
        AND (starts_on IS NULL OR starts_on <= ${TODAY})
        AND audience IN ('all', $1)
      ORDER BY COALESCE(starts_on, created_at::date) DESC, id DESC`,
    [tier]
  );
  return result.rows;
}

// GET /api/store/announcements  (only announcements that are live today and meant for this store)
async function listMyAnnouncements(req, res) {
  await billing.ensureBillingUpToDate();
  res.json({ items: await fetchAnnouncements(req.store.id) });
}

// GET /api/store/payment-info  (labels, account name, instructions and whether the QR code is set)
async function getPaymentInfo(req, res) {
  const settings = await readPaymentSettings();
  res.json({
    label: settings.label,
    account_name: settings.account_name,
    instructions: settings.instructions,
    has_qr: settings.has_qr,
  });
}

// GET /api/store/payment-info/qr  (the QR code image)
async function getPaymentQr(req, res) {
  const image = await branding.readBrandingImage(branding.PAYMENT_QR_KEY);
  if (!image) throw notFound('No payment QR code has been set yet.');
  sendBytes(res, image.data, image.mime);
}

// GET /api/store/invoices  (the signed-in store's own invoices)
async function listMyInvoices(req, res) {
  await billing.ensureBillingUpToDate();
  const result = await db.query(
    `SELECT i.id, i.invoice_number, i.plan_name, i.amount, i.period_start, i.period_end, i.status, i.issued_at, i.due_date::text AS due_date, i.paid_at,
            i.voided_at, i.void_reason,
            (i.status = 'unpaid' AND i.due_date < ${TODAY}) AS is_overdue,
            (SELECT p.status FROM payments p WHERE p.invoice_id = i.id ORDER BY p.created_at DESC, p.id DESC LIMIT 1) AS latest_payment_status,
            (SELECT p.rejection_reason FROM payments p WHERE p.invoice_id = i.id ORDER BY p.created_at DESC, p.id DESC LIMIT 1) AS latest_rejection_reason
       FROM invoices i
      WHERE i.store_id = $1
      ORDER BY i.issued_at DESC, i.id DESC`,
    [req.store.id]
  );
  res.json({ items: result.rows });
}

// GET /api/store/invoices/:id  (one of the store's own invoices, as a receipt, with its payment history)
async function getMyInvoice(req, res) {
  await billing.ensureBillingUpToDate();
  const { id } = req.valid.params;
  const invoice = await db.query(
    `SELECT i.id, i.invoice_number, i.plan_name, i.amount, i.period_start, i.period_end, i.status, i.issued_at, i.due_date::text AS due_date, i.paid_at,
            i.voided_at, i.void_reason,
            (i.status = 'unpaid' AND i.due_date < ${TODAY}) AS is_overdue,
            (SELECT p.status FROM payments p WHERE p.invoice_id = i.id ORDER BY p.created_at DESC, p.id DESC LIMIT 1) AS latest_payment_status,
            (SELECT p.rejection_reason FROM payments p WHERE p.invoice_id = i.id ORDER BY p.created_at DESC, p.id DESC LIMIT 1) AS latest_rejection_reason
       FROM invoices i
      WHERE i.id = $1 AND i.store_id = $2`,
    [id, req.store.id]
  );
  if (invoice.rowCount === 0) throw notFound('Invoice not found.');
  const payments = await db.query(
    `SELECT p.id, p.amount, p.reference_number, p.status, p.paid_on::text AS paid_on, p.note,
            p.rejection_reason, p.reviewed_at, p.created_at, (p.screenshot_path IS NOT NULL) AS has_screenshot
       FROM payments p WHERE p.invoice_id = $1 ORDER BY p.created_at DESC, p.id DESC`,
    [id]
  );
  res.json({ invoice: invoice.rows[0], payments: payments.rows });
}

// POST /api/store/invoices/:id/payments   (form: reference_number, screenshot, paid_on?, note?)
// The store owner paid by QR code and sends the proof. It waits for an admin to confirm or reject it.
async function submitPayment(req, res) {
  const { id } = req.valid.params;
  const { reference_number, paid_on, note } = req.valid.body;

  if (!req.file) {
    const message = 'Attach a screenshot of your payment.';
    throw badRequest(message, { code: 'VALIDATION_ERROR', errors: { screenshot: message } });
  }
  const paidOn = await resolvePaidOn(paid_on);
  const screenshotPath = await saveImage(req.file, 'payments', 'screenshot');

  let payment;
  try {
    payment = await db.withTransaction(async (client) => {
      // A store can only pay its own invoice.
      const owned = await client.query('SELECT id FROM invoices WHERE id = $1 AND store_id = $2', [id, req.store.id]);
      if (owned.rowCount === 0) throw notFound('Invoice not found.');
      const invoice = await lockPayableInvoice(id, client);

      const inserted = await client.query(
        `INSERT INTO payments (invoice_id, store_id, amount, reference_number, screenshot_path, source, status, paid_on, note)
         VALUES ($1, $2, $3, $4, $5, 'store', 'pending', $6, $7)
         RETURNING id, invoice_id, amount, reference_number, status, paid_on::text AS paid_on, note, created_at`,
        [invoice.id, req.store.id, invoice.amount, reference_number, screenshotPath, paidOn, note]
      );
      return inserted.rows[0];
    });
  } catch (error) {
    await deleteImage(screenshotPath);
    throw error;
  }

  res.status(201).json({ payment, message: 'Payment sent. It will be checked by the administrator.' });
}

module.exports = {
  storeTier,
  listMyAnnouncements,
  getPaymentInfo,
  getPaymentQr,
  listMyInvoices,
  getMyInvoice,
  submitPayment,
  getMe,
  updateMe,
  changePassword,
  getDashboard,
  getMySubscription,
  createMySubscription,
  changeMyPlan,
};
