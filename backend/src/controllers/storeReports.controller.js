// Store-facing expenses and reports (Batch 4). Every query is scoped
// to the signed-in store. Reports follow the admin reports pattern:
// ?from=YYYY-MM-DD&to=YYYY-MM-DD, defaulting to this month in
// Asia/Manila, with ?format=csv for a download. Voided sales are
// excluded from every sales total and profit figure.
const db = require('../db');
const { config } = require('../config');
const { notFound } = require('../utils/httpError');
const { sendCsv } = require('../utils/csv');
const { TODAY } = require('./invoices.controller');
const { balancesByCustomer } = require('./storeCredit.controller');

const TZ = config.timezone;
const MAX_ROWS = 10000;

// Without dates, a report covers this month so far (Manila dates).
async function resolveRange(query) {
  const result = await db.query(
    `SELECT date_trunc('month', NOW() AT TIME ZONE $1)::date::text AS month_start, (NOW() AT TIME ZONE $1)::date::text AS today`,
    [TZ]
  );
  return { from: query.from || result.rows[0].month_start, to: query.to || result.rows[0].today };
}


// ---------- Expenses ----------

const EXPENSE_COLUMNS = `e.id, e.store_id, e.category, e.amount, e.expense_date::text AS expense_date, e.note, e.created_at, e.updated_at`;

async function findExpense(id, storeId, client = db) {
  const result = await client.query(`SELECT ${EXPENSE_COLUMNS} FROM expenses e WHERE e.id = $1 AND e.store_id = $2`, [id, storeId]);
  if (result.rowCount === 0) throw notFound('Expense not found.');
  return result.rows[0];
}

// GET /api/store/expenses?category=&from=&to=&page=&page_size=
// month_total is this Manila month's expenses, whatever the filters are.
async function listExpenses(req, res) {
  const { category, from, to, page, page_size } = req.valid.query;
  const where = ['e.store_id = $1'];
  const params = [req.store.id];
  if (category) {
    params.push(`%${category}%`);
    where.push(`e.category ILIKE $${params.length}`);
  }
  if (from) {
    params.push(from);
    where.push(`e.expense_date >= $${params.length}::date`);
  }
  if (to) {
    params.push(to);
    where.push(`e.expense_date <= $${params.length}::date`);
  }
  const whereSql = `WHERE ${where.join(' AND ')}`;
  const total = await db.query(`SELECT COUNT(*)::int AS count FROM expenses e ${whereSql}`, params);
  const filtered = await db.query(`SELECT COALESCE(SUM(amount), 0)::numeric(10,2) AS total FROM expenses e ${whereSql}`, params);
  const month = await db.query(
    `SELECT COALESCE(SUM(amount), 0)::numeric(10,2) AS total FROM expenses
      WHERE store_id = $1 AND expense_date >= date_trunc('month', NOW() AT TIME ZONE $2)::date AND expense_date <= ${TODAY}`,
    [req.store.id, TZ]
  );
  const rows = await db.query(
    `SELECT ${EXPENSE_COLUMNS} FROM expenses e ${whereSql}
      ORDER BY e.expense_date DESC, e.id DESC
      LIMIT $${params.length + 1} OFFSET $${params.length + 2}`,
    [...params, page_size, (page - 1) * page_size]
  );
  const categories = await db.query(
    'SELECT DISTINCT category FROM expenses WHERE store_id = $1 ORDER BY category',
    [req.store.id]
  );
  res.json({
    items: rows.rows,
    total: total.rows[0].count,
    page,
    page_size,
    filtered_total: filtered.rows[0].total,
    month_total: month.rows[0].total,
    categories: categories.rows.map((row) => row.category),
  });
}

async function createExpense(req, res) {
  const body = req.valid.body;
  const inserted = await db.query(
    `INSERT INTO expenses (store_id, category, amount, expense_date, note) VALUES ($1, $2, $3, $4, $5) RETURNING id`,
    [req.store.id, body.category, body.amount, body.expense_date, body.note]
  );
  res.status(201).json({ expense: await findExpense(inserted.rows[0].id, req.store.id) });
}

async function updateExpense(req, res) {
  const { id } = req.valid.params;
  const body = req.valid.body;
  const fields = ['category', 'amount', 'expense_date', 'note'];
  const sets = [];
  const params = [];
  for (const field of fields) {
    if (body[field] !== undefined) {
      params.push(body[field]);
      sets.push(`${field} = $${params.length}`);
    }
  }
  if (sets.length > 0) {
    params.push(id, req.store.id);
    const result = await db.query(
      `UPDATE expenses SET ${sets.join(', ')}, updated_at = NOW() WHERE id = $${params.length - 1} AND store_id = $${params.length} RETURNING id`,
      params
    );
    if (result.rowCount === 0) throw notFound('Expense not found.');
  } else {
    await findExpense(id, req.store.id);
  }
  res.json({ expense: await findExpense(id, req.store.id) });
}

async function deleteExpense(req, res) {
  const { id } = req.valid.params;
  const result = await db.query('DELETE FROM expenses WHERE id = $1 AND store_id = $2 RETURNING id', [id, req.store.id]);
  if (result.rowCount === 0) throw notFound('Expense not found.');
  res.json({ message: 'Expense deleted.' });
}

// ---------- Reports ----------

// GET /api/store/reports/summary?from=&to=
// Utang owed is a point-in-time total, not limited to the date range.
async function summaryReport(req, res) {
  const range = await resolveRange(req.valid.query);
  const salesRows = await db.query(
    `SELECT COALESCE(SUM(total), 0)::numeric(10,2) AS sales_total, COUNT(*)::int AS sales_count
       FROM sales
      WHERE store_id = $1 AND status = 'completed'
        AND (sold_at AT TIME ZONE '${TZ}')::date BETWEEN $2::date AND $3::date`,
    [req.store.id, range.from, range.to]
  );
  const profitRows = await db.query(
    `SELECT COALESCE(SUM((si.price - si.cost) * si.quantity), 0)::numeric(10,2) AS sales_profit
       FROM sale_items si JOIN sales s ON s.id = si.sale_id
      WHERE s.store_id = $1 AND s.status = 'completed'
        AND (s.sold_at AT TIME ZONE '${TZ}')::date BETWEEN $2::date AND $3::date`,
    [req.store.id, range.from, range.to]
  );
  const expenseRows = await db.query(
    `SELECT COALESCE(SUM(amount), 0)::numeric(10,2) AS expenses_total
       FROM expenses WHERE store_id = $1 AND expense_date BETWEEN $2::date AND $3::date`,
    [req.store.id, range.from, range.to]
  );
  const bestSellers = await db.query(
    `SELECT si.product_id, si.product_name AS name,
            SUM(si.quantity)::int AS quantity,
            COALESCE(SUM(si.line_total), 0)::numeric(10,2) AS amount
       FROM sale_items si JOIN sales s ON s.id = si.sale_id
      WHERE s.store_id = $1 AND s.status = 'completed'
        AND (s.sold_at AT TIME ZONE '${TZ}')::date BETWEEN $2::date AND $3::date
      GROUP BY si.product_id, si.product_name
      ORDER BY quantity DESC, amount DESC, name ASC
      LIMIT 5`,
    [req.store.id, range.from, range.to]
  );
  const lowStock = await db.query(
    `SELECT id, name, category, stock, unit, low_stock_level, price, cost, expiry_date::text AS expiry_date
       FROM products
      WHERE store_id = $1 AND is_active AND low_stock_level > 0 AND stock <= low_stock_level
      ORDER BY name ASC, id ASC`,
    [req.store.id]
  );
  const balances = await balancesByCustomer(req.store.id);
  let totalOwed = 0;
  for (const balance of balances.values()) totalOwed += Number(balance);

  // Daily sales across the chosen range, zero-filled: one entry per
  // Manila date from `from` to `to`, voided sales excluded, so the
  // chart and the totals can never disagree.
  const dailySales = await db.query(
    `SELECT d.day::date::text AS date,
            COALESCE(SUM(s.total), 0)::numeric(10,2) AS total
       FROM generate_series($2::date, $3::date, INTERVAL '1 day') AS d(day)
       LEFT JOIN sales s ON s.store_id = $1 AND s.status = 'completed'
         AND (s.sold_at AT TIME ZONE '${TZ}')::date = d.day
      GROUP BY d.day
      ORDER BY d.day ASC`,
    [req.store.id, range.from, range.to]
  );

  const salesTotal = salesRows.rows[0].sales_total;
  const salesProfit = profitRows.rows[0].sales_profit;
  const expensesTotal = expenseRows.rows[0].expenses_total;
  res.json({
    ...range,
    sales_total: salesTotal,
    sales_count: salesRows.rows[0].sales_count,
    sales_profit: salesProfit,
    expenses_total: expensesTotal,
    profit: (Number(salesProfit) - Number(expensesTotal)).toFixed(2),
    utang_total_owed: totalOwed.toFixed(2),
    daily_sales: dailySales.rows,
    best_sellers: bestSellers.rows,
    low_stock: lowStock.rows,
  });
}

// GET /api/store/reports/sales?from=&to=[&format=csv]
async function salesReport(req, res) {
  const range = await resolveRange(req.valid.query);
  const rows = await db.query(
    `SELECT s.id, (s.sold_at AT TIME ZONE '${TZ}')::date::text AS sale_date, s.total, s.payment_method,
            s.status, c.name AS customer_name,
            (SELECT COUNT(*)::int FROM sale_items si WHERE si.sale_id = s.id) AS item_count
       FROM sales s LEFT JOIN customers c ON c.id = s.customer_id
      WHERE s.store_id = $1 AND s.status = 'completed'
        AND (s.sold_at AT TIME ZONE '${TZ}')::date BETWEEN $2::date AND $3::date
      ORDER BY s.sold_at DESC, s.id DESC
      LIMIT ${MAX_ROWS}`,
    [req.store.id, range.from, range.to]
  );
  if (req.valid.query.format === 'csv') {
    return sendCsv(res, `sales_${range.from}_to_${range.to}.csv`, [
      { header: 'Date', value: (row) => row.sale_date },
      { header: 'Sale', value: (row) => row.id },
      { header: 'Payment', value: (row) => row.payment_method },
      { header: 'Customer', value: (row) => row.customer_name || '' },
      { header: 'Items', value: (row) => row.item_count },
      { header: 'Total (PHP)', value: (row) => row.total },
    ], rows.rows);
  }
  const summary = await db.query(
    `SELECT COALESCE(SUM(total), 0)::numeric(10,2) AS sales_total, COUNT(*)::int AS sales_count
       FROM sales
      WHERE store_id = $1 AND status = 'completed'
        AND (sold_at AT TIME ZONE '${TZ}')::date BETWEEN $2::date AND $3::date`,
    [req.store.id, range.from, range.to]
  );
  res.json({ ...range, summary: summary.rows[0], items: rows.rows });
}

// GET /api/store/reports/utang[?format=csv] — every customer who owes, and their balance.
async function utangReport(req, res) {
  const balances = await balancesByCustomer(req.store.id);
  const customers = await db.query(
    `SELECT id, name, mobile, note, is_active FROM customers WHERE store_id = $1 ORDER BY name ASC, id ASC`,
    [req.store.id]
  );
  const items = customers.rows
    .map((customer) => ({ ...customer, balance: balances.get(customer.id) || '0.00' }))
    .filter((customer) => Number(customer.balance) > 0)
    .sort((a, b) => Number(b.balance) - Number(a.balance));
  if (req.valid.query.format === 'csv') {
    const range = await resolveRange(req.valid.query);
    return sendCsv(res, `utang_${range.from}_to_${range.to}.csv`, [
      { header: 'Customer', value: (row) => row.name },
      { header: 'Mobile', value: (row) => row.mobile || '' },
      { header: 'Balance (PHP)', value: (row) => row.balance },
    ], items);
  }
  const totalOwed = items.reduce((sum, item) => sum + Number(item.balance), 0);
  res.json({ total_owed: totalOwed.toFixed(2), customer_count: items.length, items });
}

// GET /api/store/reports/stock[?format=csv] — every active product, its stock and its stock value.
async function stockReport(req, res) {
  const rows = await db.query(
    `SELECT id, name, category, stock, unit, cost, price, low_stock_level,
            (stock * cost)::numeric(10,2) AS stock_value,
            (low_stock_level > 0 AND stock <= low_stock_level) AS is_low_stock,
            (stock = 0) AS is_out_of_stock,
            expiry_date::text AS expiry_date
       FROM products WHERE store_id = $1 AND is_active
      ORDER BY name ASC, id ASC
      LIMIT ${MAX_ROWS}`,
    [req.store.id]
  );
  if (req.valid.query.format === 'csv') {
    const range = await resolveRange(req.valid.query);
    return sendCsv(res, `stock_${range.from}_to_${range.to}.csv`, [
      { header: 'Product', value: (row) => row.name },
      { header: 'Category', value: (row) => row.category },
      { header: 'Stock', value: (row) => row.stock },
      { header: 'Unit', value: (row) => row.unit },
      { header: 'Cost (PHP)', value: (row) => row.cost },
      { header: 'Price (PHP)', value: (row) => row.price },
      { header: 'Stock value (PHP)', value: (row) => row.stock_value },
      { header: 'Low stock level', value: (row) => row.low_stock_level },
    ], rows.rows);
  }
  const summary = await db.query(
    `SELECT COUNT(*)::int AS product_count,
            COALESCE(SUM(stock * cost), 0)::numeric(10,2) AS stock_value,
            COUNT(*) FILTER (WHERE low_stock_level > 0 AND stock <= low_stock_level)::int AS low_stock_count,
            COUNT(*) FILTER (WHERE stock = 0)::int AS out_of_stock_count
       FROM products WHERE store_id = $1 AND is_active`,
    [req.store.id]
  );
  res.json({ summary: summary.rows[0], items: rows.rows });
}

module.exports = {
  listExpenses,
  createExpense,
  updateExpense,
  deleteExpense,
  summaryReport,
  salesReport,
  utangReport,
  stockReport,
};
