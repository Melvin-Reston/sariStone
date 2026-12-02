// Reports: income, subscriptions and stores. Every figure comes from the database.
// Each report takes ?from=YYYY-MM-DD&to=YYYY-MM-DD and can be downloaded with ?format=csv.
const db = require('../db');
const { config } = require('../config');
const { sendCsv } = require('../utils/csv');
const billing = require('../utils/billing');

const TZ = config.timezone;
const MAX_ROWS = 10000;

const BILLING_CYCLE_LABELS = { monthly: 'Monthly', yearly: 'Yearly', one_time: 'One time' };
const STATUS_LABELS = { trial: 'Trial', active: 'Active', past_due: 'Past due', expired: 'Expired', cancelled: 'Cancelled' };

// Without dates, a report covers this month so far.
async function resolveRange(query) {
  const result = await db.query(
    `SELECT date_trunc('month', NOW() AT TIME ZONE $1)::date::text AS month_start, (NOW() AT TIME ZONE $1)::date::text AS today`,
    [TZ]
  );
  return { from: query.from || result.rows[0].month_start, to: query.to || result.rows[0].today };
}

const dateOnly = (value) => (value instanceof Date ? value.toLocaleDateString('en-CA', { timeZone: TZ }) : String(value || '').slice(0, 10));

// GET /api/reports/income
async function incomeReport(req, res) {
  const range = await resolveRange(req.valid.query);

  const rows = await db.query(
    `SELECT p.id, p.paid_on::text AS paid_on, i.invoice_number, i.plan_name, p.reference_number, p.source, p.amount,
            st.store_name, st.owner_name, st.username
       FROM payments p
       JOIN invoices i ON i.id = p.invoice_id
       JOIN stores st ON st.id = p.store_id
      WHERE p.status = 'confirmed' AND p.paid_on BETWEEN $1::date AND $2::date
      ORDER BY p.paid_on DESC, p.id DESC
      LIMIT ${MAX_ROWS}`,
    [range.from, range.to]
  );

  if (req.valid.query.format === 'csv') {
    return sendCsv(res, `income_${range.from}_to_${range.to}.csv`, [
      { header: 'Date paid', value: (row) => row.paid_on },
      { header: 'Invoice', value: (row) => row.invoice_number },
      { header: 'Store', value: (row) => row.store_name },
      { header: 'Owner', value: (row) => row.owner_name },
      { header: 'Username', value: (row) => row.username },
      { header: 'Plan', value: (row) => row.plan_name },
      { header: 'Reference number', value: (row) => row.reference_number },
      { header: 'Recorded by', value: (row) => (row.source === 'store' ? 'Store (QR payment)' : 'Admin (by hand)') },
      { header: 'Amount (PHP)', value: (row) => row.amount },
    ], rows.rows);
  }

  const summary = await db.query(
    `SELECT COALESCE(SUM(amount), 0)::numeric(12,2) AS total, COUNT(*)::int AS payment_count
       FROM payments WHERE status = 'confirmed' AND paid_on BETWEEN $1::date AND $2::date`,
    [range.from, range.to]
  );
  const byPlan = await db.query(
    `SELECT i.plan_name, COUNT(*)::int AS payment_count, SUM(p.amount)::numeric(12,2) AS total
       FROM payments p JOIN invoices i ON i.id = p.invoice_id
      WHERE p.status = 'confirmed' AND p.paid_on BETWEEN $1::date AND $2::date
      GROUP BY i.plan_name ORDER BY total DESC, i.plan_name`,
    [range.from, range.to]
  );

  res.json({ ...range, summary: summary.rows[0], by_plan: byPlan.rows, items: rows.rows });
}

// GET /api/reports/subscriptions  (subscriptions that started in the date range)
async function subscriptionsReport(req, res) {
  await billing.ensureBillingUpToDate();
  const range = await resolveRange(req.valid.query);
  const inRange = `(sub.started_at AT TIME ZONE '${TZ}')::date BETWEEN $1::date AND $2::date`;

  const rows = await db.query(
    `SELECT sub.id, sub.plan_name, sub.price, sub.billing_cycle, sub.status, sub.started_at, sub.current_period_end, sub.ended_at,
            st.store_name, st.owner_name, st.username
       FROM subscriptions sub
       JOIN stores st ON st.id = sub.store_id
      WHERE ${inRange}
      ORDER BY sub.started_at DESC, sub.id DESC
      LIMIT ${MAX_ROWS}`,
    [range.from, range.to]
  );

  if (req.valid.query.format === 'csv') {
    return sendCsv(res, `subscriptions_${range.from}_to_${range.to}.csv`, [
      { header: 'Started', value: (row) => dateOnly(row.started_at) },
      { header: 'Store', value: (row) => row.store_name },
      { header: 'Owner', value: (row) => row.owner_name },
      { header: 'Username', value: (row) => row.username },
      { header: 'Plan', value: (row) => row.plan_name },
      { header: 'Price (PHP)', value: (row) => row.price },
      { header: 'Billing cycle', value: (row) => BILLING_CYCLE_LABELS[row.billing_cycle] },
      { header: 'Status', value: (row) => STATUS_LABELS[row.status] },
      { header: 'Current period ends', value: (row) => dateOnly(row.current_period_end) },
      { header: 'Ended', value: (row) => (row.ended_at ? dateOnly(row.ended_at) : '') },
    ], rows.rows);
  }

  const summary = await db.query(
    `SELECT COUNT(*)::int AS total,
            COUNT(*) FILTER (WHERE sub.status = 'trial')::int     AS trial,
            COUNT(*) FILTER (WHERE sub.status = 'active')::int    AS active,
            COUNT(*) FILTER (WHERE sub.status = 'past_due')::int  AS past_due,
            COUNT(*) FILTER (WHERE sub.status = 'expired')::int   AS expired,
            COUNT(*) FILTER (WHERE sub.status = 'cancelled')::int AS cancelled
       FROM subscriptions sub WHERE ${inRange}`,
    [range.from, range.to]
  );
  const byPlan = await db.query(
    `SELECT sub.plan_name, COUNT(*)::int AS subscription_count
       FROM subscriptions sub WHERE ${inRange}
      GROUP BY sub.plan_name ORDER BY subscription_count DESC, sub.plan_name`,
    [range.from, range.to]
  );

  res.json({ ...range, summary: summary.rows[0], by_plan: byPlan.rows, items: rows.rows });
}

// GET /api/reports/stores  (every store; "added" counts stores created in the date range)
async function storesReport(req, res) {
  await billing.ensureBillingUpToDate();
  const range = await resolveRange(req.valid.query);

  const rows = await db.query(
    `SELECT st.id, st.store_name, st.owner_name, st.email, st.mobile, st.address, st.is_restricted, st.created_at,
            COUNT(sub.id) FILTER (WHERE sub.status IN ('trial', 'active', 'past_due'))::int AS current_subscription_count,
            COUNT(sub.id) FILTER (WHERE sub.status IN ('trial', 'active', 'past_due') AND sub.price > 0)::int AS paid_plan_count
       FROM stores st
       LEFT JOIN subscriptions sub ON sub.store_id = st.id
      GROUP BY st.id
      ORDER BY st.store_name, st.id
      LIMIT ${MAX_ROWS}`
  );

  if (req.valid.query.format === 'csv') {
    return sendCsv(res, `stores_${range.from}_to_${range.to}.csv`, [
      { header: 'Store', value: (row) => row.store_name },
      { header: 'Owner', value: (row) => row.owner_name },
      { header: 'Email', value: (row) => row.email },
      { header: 'Mobile', value: (row) => row.mobile },
      { header: 'Address', value: (row) => row.address },
      { header: 'Created', value: (row) => dateOnly(row.created_at) },
      { header: 'Restricted', value: (row) => (row.is_restricted ? 'Yes' : 'No') },
      { header: 'Current subscriptions', value: (row) => row.current_subscription_count },
      { header: 'On a paid plan', value: (row) => row.paid_plan_count },
    ], rows.rows);
  }

  const added = await db.query(
    `SELECT COUNT(*)::int AS added_in_range FROM stores WHERE (created_at AT TIME ZONE $1)::date BETWEEN $2::date AND $3::date`,
    [TZ, range.from, range.to]
  );

  res.json({
    ...range,
    summary: {
      store_count: rows.rows.length,
      added_in_range: added.rows[0].added_in_range,
      restricted_count: rows.rows.filter((row) => row.is_restricted).length,
      paid_plan_count: rows.rows.reduce((total, row) => total + Number(row.paid_plan_count), 0),
    },
    items: rows.rows,
  });
}

module.exports = { incomeReport, subscriptionsReport, storesReport };
