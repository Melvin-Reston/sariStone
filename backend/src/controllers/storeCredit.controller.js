// Store-facing customers and utang, suppliers and restock purchases
// (Batch 3). Every query is scoped to the signed-in store: a record from
// another store is answered with 404, never with the other store's data.
// Customer balances are derived, never stored: utang sale totals minus
// utang payments, counting only completed sales.
const db = require('../db');
const { config } = require('../config');
const { badRequest, notFound } = require('../utils/httpError');
const { TODAY } = require('./invoices.controller');

// Balance of one customer, as a NUMERIC string with two decimals.
async function customerBalance(customerId, storeId, client = db) {
  const result = await client.query(
    `SELECT (COALESCE((SELECT SUM(total) FROM sales
                         WHERE store_id = $2 AND customer_id = $1 AND status = 'completed'), 0)
             - COALESCE((SELECT SUM(amount) FROM utang_payments
                          WHERE store_id = $2 AND customer_id = $1), 0))::numeric(10,2) AS balance`,
    [customerId, storeId]
  );
  return result.rows[0].balance;
}

// The same balance, for many customers at once, keyed by customer id.
// Subqueries (not joins) so sales and payments never multiply each other.
async function balancesByCustomer(storeId, client = db) {
  const result = await client.query(
    `SELECT c.id,
            (COALESCE((SELECT SUM(total) FROM sales s WHERE s.store_id = c.store_id AND s.customer_id = c.id AND s.status = 'completed'), 0)
             - COALESCE((SELECT SUM(amount) FROM utang_payments p WHERE p.store_id = c.store_id AND p.customer_id = c.id), 0))::numeric(10,2) AS balance
       FROM customers c
      WHERE c.store_id = $1`,
    [storeId]
  );
  const balances = new Map();
  for (const row of result.rows) balances.set(row.id, row.balance);
  return balances;
}

const CUSTOMER_COLUMNS = `c.id, c.store_id, c.name, c.mobile, c.note, c.is_active, c.created_at, c.updated_at`;

async function findCustomer(id, storeId, client = db) {
  const result = await client.query(`SELECT ${CUSTOMER_COLUMNS} FROM customers c WHERE c.id = $1 AND c.store_id = $2`, [id, storeId]);
  if (result.rowCount === 0) throw notFound('Customer not found.');
  const customer = result.rows[0];
  customer.balance = await customerBalance(id, storeId, client);
  return customer;
}

// ---------- Customers ----------

// GET /api/store/customers?search=&include_inactive=true&page=&page_size=
// Inactive customers are hidden unless include_inactive is set.
async function listCustomers(req, res) {
  const { search, include_inactive, page, page_size } = req.valid.query;
  const where = ['c.store_id = $1'];
  const params = [req.store.id];
  if (include_inactive !== 'true' && include_inactive !== '1') where.push('c.is_active');
  if (search) {
    params.push(`%${search}%`);
    where.push(`(c.name ILIKE $${params.length} OR COALESCE(c.mobile, '') ILIKE $${params.length})`);
  }
  const whereSql = `WHERE ${where.join(' AND ')}`;
  const total = await db.query(`SELECT COUNT(*)::int AS count FROM customers c ${whereSql}`, params);
  const rows = await db.query(
    `SELECT ${CUSTOMER_COLUMNS},
            (COALESCE((SELECT SUM(total) FROM sales s WHERE s.store_id = c.store_id AND s.customer_id = c.id AND s.status = 'completed'), 0)
             - COALESCE((SELECT SUM(amount) FROM utang_payments p WHERE p.store_id = c.store_id AND p.customer_id = c.id), 0))::numeric(10,2) AS balance
       FROM customers c ${whereSql}
      ORDER BY c.name ASC, c.id ASC
      LIMIT $${params.length + 1} OFFSET $${params.length + 2}`,
    [...params, page_size, (page - 1) * page_size]
  );
  res.json({ items: rows.rows, total: total.rows[0].count, page, page_size });
}

// POST /api/store/customers
async function createCustomer(req, res) {
  const body = req.valid.body;
  const inserted = await db.query(
    `INSERT INTO customers (store_id, name, mobile, note) VALUES ($1, $2, $3, $4) RETURNING id`,
    [req.store.id, body.name, body.mobile ?? null, body.note]
  );
  res.status(201).json({ customer: await findCustomer(inserted.rows[0].id, req.store.id) });
}

// GET /api/store/customers/:id — the customer, its balance and its
// chronological ledger: utang sales (money owed) and payments (money paid).
async function getCustomer(req, res) {
  const { id } = req.valid.params;
  const customer = await findCustomer(id, req.store.id);
  const sales = await db.query(
    `SELECT id, total, payment_method, sold_at, status
       FROM sales WHERE store_id = $1 AND customer_id = $2 ORDER BY sold_at ASC, id ASC`,
    [req.store.id, id]
  );
  const payments = await db.query(
    `SELECT id, amount, payment_method, paid_on::text AS paid_on, note, created_at
       FROM utang_payments WHERE store_id = $1 AND customer_id = $2 ORDER BY paid_on ASC, created_at ASC, id ASC`,
    [req.store.id, id]
  );
  const entries = [];
  for (const sale of sales.rows) {
    entries.push({
      kind: 'sale',
      id: sale.id,
      date: sale.sold_at,
      amount: sale.total,
      payment_method: sale.payment_method,
      status: sale.status,
      note: '',
    });
  }
  for (const payment of payments.rows) {
    entries.push({
      kind: 'payment',
      id: payment.id,
      date: payment.paid_on,
      amount: payment.amount,
      payment_method: payment.payment_method,
      status: null,
      note: payment.note,
      created_at: payment.created_at,
    });
  }
  // Chronological by date: a sale and a payment on the same date keep
  // the sale first (the debt comes before the payment against it).
  const dateKey = (entry) =>
    entry.kind === 'sale'
      ? new Date(entry.date).toLocaleDateString('en-CA', { timeZone: config.timezone })
      : String(entry.date).slice(0, 10);
  entries.sort((a, b) => {
    const byDate = dateKey(a) < dateKey(b) ? -1 : dateKey(a) > dateKey(b) ? 1 : 0;
    if (byDate !== 0) return byDate;
    if (a.kind !== b.kind) return a.kind === 'sale' ? -1 : 1;
    return a.id - b.id;
  });
  let running = 0;
  for (const entry of entries) {
    if (entry.kind === 'sale' && entry.status === 'completed') running += Number(entry.amount);
    if (entry.kind === 'payment') running -= Number(entry.amount);
    entry.balance_after = running.toFixed(2);
  }
  res.json({ customer, ledger: entries });
}

// PATCH /api/store/customers/:id
async function updateCustomer(req, res) {
  const { id } = req.valid.params;
  const body = req.valid.body;
  const fields = ['name', 'mobile', 'note'];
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
      `UPDATE customers SET ${sets.join(', ')}, updated_at = NOW() WHERE id = $${params.length - 1} AND store_id = $${params.length} RETURNING id`,
      params
    );
    if (result.rowCount === 0) throw notFound('Customer not found.');
  } else {
    await findCustomer(id, req.store.id);
  }
  res.json({ customer: await findCustomer(id, req.store.id) });
}

// DELETE /api/store/customers/:id
// A customer with any sale or payment is deactivated instead of deleted,
// so past sales keep their records. Only a never-used customer is deleted.
async function deleteCustomer(req, res) {
  const { id } = req.valid.params;
  const result = await db.withTransaction(async (client) => {
    const customer = await findCustomer(id, req.store.id, client);
    const used = await client.query(
      `SELECT 1 FROM sales WHERE customer_id = $1
        UNION ALL
       SELECT 1 FROM utang_payments WHERE customer_id = $1 LIMIT 1`,
      [id]
    );
    if (used.rowCount > 0) {
      await client.query('UPDATE customers SET is_active = FALSE, updated_at = NOW() WHERE id = $1', [id]);
      return { customer: await findCustomer(id, req.store.id, client), deactivated: true };
    }
    await client.query('DELETE FROM customers WHERE id = $1', [id]);
    return { customer, deactivated: false };
  });
  if (result.deactivated) {
    res.json({ customer: result.customer, deactivated: true, message: 'Customer deactivated. Past sales and payments are unchanged.' });
  } else {
    res.json({ message: 'Customer deleted.' });
  }
}

// POST /api/store/customers/:id/payments
// A payment larger than the customer's balance is refused.
async function recordUtangPayment(req, res) {
  const { id } = req.valid.params;
  const body = req.valid.body;
  const payment = await db.withTransaction(async (client) => {
    const customer = await findCustomer(id, req.store.id, client);
    if (!customer.is_active) throw notFound('Customer not found.');
    const balance = Number(await customerBalance(id, req.store.id, client));
    if (Number(body.amount) > balance) {
      throw badRequest(`This payment is more than the balance of ₱${balance.toFixed(2)}.`, {
        code: 'PAYMENT_EXCEEDS_BALANCE',
        errors: { amount: `This payment is more than the balance of ₱${balance.toFixed(2)}.` },
      });
    }
    const paidOn = body.paid_on
      ? body.paid_on
      : (await client.query(`SELECT ${TODAY}::text AS today`)).rows[0].today;
    const inserted = await client.query(
      `INSERT INTO utang_payments (store_id, customer_id, amount, payment_method, paid_on, note)
       VALUES ($1, $2, $3, $4, $5, $6)
       RETURNING id, store_id, customer_id, amount, payment_method, paid_on::text AS paid_on, note, created_at`,
      [req.store.id, id, body.amount, body.payment_method, paidOn, body.note]
    );
    return inserted.rows[0];
  });
  res.status(201).json({ payment, customer: await findCustomer(id, req.store.id) });
}

// GET /api/store/utang — totals and every customer who still owes.
async function getUtangSummary(req, res) {
  const balances = await balancesByCustomer(req.store.id);
  const customers = await db.query(
    `SELECT ${CUSTOMER_COLUMNS} FROM customers c WHERE c.store_id = $1 ORDER BY c.name ASC, c.id ASC`,
    [req.store.id]
  );
  const owing = customers.rows
    .map((customer) => ({ ...customer, balance: balances.get(customer.id) || '0.00' }))
    .filter((customer) => Number(customer.balance) > 0)
    .sort((a, b) => Number(b.balance) - Number(a.balance));
  const totalOwed = owing.reduce((sum, customer) => sum + Number(customer.balance), 0);
  res.json({ total_owed: totalOwed.toFixed(2), customer_count: owing.length, customers: owing });
}

// ---------- Suppliers ----------

const SUPPLIER_COLUMNS = `sp.id, sp.store_id, sp.name, sp.contact, sp.address, sp.note, sp.is_active, sp.created_at, sp.updated_at`;

async function findSupplier(id, storeId, client = db) {
  const result = await client.query(`SELECT ${SUPPLIER_COLUMNS} FROM suppliers sp WHERE sp.id = $1 AND sp.store_id = $2`, [id, storeId]);
  if (result.rowCount === 0) throw notFound('Supplier not found.');
  return result.rows[0];
}

async function listSuppliers(req, res) {
  const { search, include_inactive, page, page_size } = req.valid.query;
  const where = ['sp.store_id = $1'];
  const params = [req.store.id];
  if (include_inactive !== 'true' && include_inactive !== '1') where.push('sp.is_active');
  if (search) {
    params.push(`%${search}%`);
    where.push(`(sp.name ILIKE $${params.length} OR COALESCE(sp.contact, '') ILIKE $${params.length})`);
  }
  const whereSql = `WHERE ${where.join(' AND ')}`;
  const total = await db.query(`SELECT COUNT(*)::int AS count FROM suppliers sp ${whereSql}`, params);
  const rows = await db.query(
    `SELECT ${SUPPLIER_COLUMNS},
            (SELECT COUNT(*)::int FROM purchases pu WHERE pu.supplier_id = sp.id) AS purchase_count
       FROM suppliers sp ${whereSql}
      ORDER BY sp.name ASC, sp.id ASC
      LIMIT $${params.length + 1} OFFSET $${params.length + 2}`,
    [...params, page_size, (page - 1) * page_size]
  );
  res.json({ items: rows.rows, total: total.rows[0].count, page, page_size });
}

async function createSupplier(req, res) {
  const body = req.valid.body;
  const inserted = await db.query(
    `INSERT INTO suppliers (store_id, name, contact, address, note) VALUES ($1, $2, $3, $4, $5) RETURNING id`,
    [req.store.id, body.name, body.contact ?? null, body.address, body.note]
  );
  res.status(201).json({ supplier: await findSupplier(inserted.rows[0].id, req.store.id) });
}

// GET /api/store/suppliers/:id — the supplier and its purchase history.
async function getSupplier(req, res) {
  const { id } = req.valid.params;
  const supplier = await findSupplier(id, req.store.id);
  const purchases = await db.query(
    `SELECT pu.id, pu.store_id, pu.supplier_id, pu.purchased_on::text AS purchased_on, pu.note, pu.total, pu.created_at,
            (SELECT COUNT(*)::int FROM purchase_items pi WHERE pi.purchase_id = pu.id) AS item_count
       FROM purchases pu WHERE pu.store_id = $1 AND pu.supplier_id = $2
      ORDER BY pu.purchased_on DESC, pu.id DESC`,
    [req.store.id, id]
  );
  res.json({ supplier, purchases: purchases.rows });
}

async function updateSupplier(req, res) {
  const { id } = req.valid.params;
  const body = req.valid.body;
  const fields = ['name', 'contact', 'address', 'note'];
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
      `UPDATE suppliers SET ${sets.join(', ')}, updated_at = NOW() WHERE id = $${params.length - 1} AND store_id = $${params.length} RETURNING id`,
      params
    );
    if (result.rowCount === 0) throw notFound('Supplier not found.');
  } else {
    await findSupplier(id, req.store.id);
  }
  res.json({ supplier: await findSupplier(id, req.store.id) });
}

// DELETE /api/store/suppliers/:id — same rule as customers: a supplier
// with any purchase is deactivated; only a never-used one is deleted.
async function deleteSupplier(req, res) {
  const { id } = req.valid.params;
  const result = await db.withTransaction(async (client) => {
    const supplier = await findSupplier(id, req.store.id, client);
    const used = await client.query('SELECT 1 FROM purchases WHERE supplier_id = $1 LIMIT 1', [id]);
    if (used.rowCount > 0) {
      await client.query('UPDATE suppliers SET is_active = FALSE, updated_at = NOW() WHERE id = $1', [id]);
      return { supplier: await findSupplier(id, req.store.id, client), deactivated: true };
    }
    await client.query('DELETE FROM suppliers WHERE id = $1', [id]);
    return { supplier, deactivated: false };
  });
  if (result.deactivated) {
    res.json({ supplier: result.supplier, deactivated: true, message: 'Supplier deactivated. Past purchases are unchanged.' });
  } else {
    res.json({ message: 'Supplier deleted.' });
  }
}

// ---------- Purchases (restock) ----------

const PURCHASE_COLUMNS = `pu.id, pu.store_id, pu.supplier_id, pu.purchased_on::text AS purchased_on, pu.note, pu.total, pu.created_at, pu.updated_at,
  sp.name AS supplier_name`;

async function findPurchase(id, storeId, client = db) {
  const result = await client.query(
    `SELECT ${PURCHASE_COLUMNS} FROM purchases pu LEFT JOIN suppliers sp ON sp.id = pu.supplier_id
      WHERE pu.id = $1 AND pu.store_id = $2`,
    [id, storeId]
  );
  if (result.rowCount === 0) throw notFound('Purchase not found.');
  const purchase = result.rows[0];
  const items = await client.query(
    `SELECT id, purchase_id, product_id, product_name, unit, quantity, unit_cost, line_total
       FROM purchase_items WHERE purchase_id = $1 ORDER BY id`,
    [id]
  );
  return { ...purchase, items: items.rows };
}

function toCents(value) {
  return Math.round(Number(value) * 100);
}

function fromCents(cents) {
  return (cents / 100).toFixed(2);
}

// POST /api/store/purchases
// One transaction: the purchase and its items, a stock increase and a
// restock movement per item, and each product's cost set to the latest
// unit cost. An empty purchase and non-positive quantities are refused
// by the schema; unknown products and suppliers are 404.
async function createPurchase(req, res) {
  const body = req.valid.body;
  const merged = new Map();
  for (const item of body.items) {
    const existing = merged.get(item.product_id);
    if (existing) {
      if (String(existing.unit_cost) !== String(item.unit_cost)) {
        throw badRequest('Use one unit cost per product in a purchase.', {
          code: 'VALIDATION_ERROR',
          errors: { items: 'Use one unit cost per product in a purchase.' },
        });
      }
      existing.quantity += item.quantity;
    } else {
      merged.set(item.product_id, { ...item });
    }
  }
  const lines = [...merged.values()];

  const purchase = await db.withTransaction(async (client) => {
    let supplier = null;
    if (body.supplier_id !== null && body.supplier_id !== undefined) {
      const found = await client.query(
        'SELECT id FROM suppliers WHERE id = $1 AND store_id = $2 AND is_active FOR UPDATE',
        [body.supplier_id, req.store.id]
      );
      if (found.rowCount === 0) throw notFound('Supplier not found.');
      supplier = found.rows[0];
    }
    const ids = lines.map((line) => line.product_id);
    const locked = await client.query(
      `SELECT id, name, unit, cost, stock FROM products
        WHERE store_id = $1 AND id = ANY($2) AND is_active
        ORDER BY id FOR UPDATE`,
      [req.store.id, ids]
    );
    const byId = new Map(locked.rows.map((row) => [row.id, row]));
    for (const line of lines) {
      if (!byId.get(line.product_id)) throw notFound('Product not found.');
    }

    let totalCents = 0;
    const purchaseLines = lines.map((line) => {
      const product = byId.get(line.product_id);
      const lineCents = toCents(line.unit_cost) * line.quantity;
      totalCents += lineCents;
      return { ...line, product, lineCents };
    });

    const purchasedOn = body.purchased_on
      ? body.purchased_on
      : (await client.query(`SELECT ${TODAY}::text AS today`)).rows[0].today;
    const inserted = await client.query(
      `INSERT INTO purchases (store_id, supplier_id, purchased_on, note, total)
       VALUES ($1, $2, $3, $4, $5) RETURNING id`,
      [req.store.id, supplier ? supplier.id : null, purchasedOn, body.note, fromCents(totalCents)]
    );
    const purchaseId = inserted.rows[0].id;

    for (const line of purchaseLines) {
      await client.query(
        `INSERT INTO purchase_items (purchase_id, product_id, product_name, unit, quantity, unit_cost, line_total)
         VALUES ($1, $2, $3, $4, $5, $6, $7)`,
        [purchaseId, line.product_id, line.product.name, line.product.unit, line.quantity, line.unit_cost, fromCents(line.lineCents)]
      );
      const newStock = line.product.stock + line.quantity;
      await client.query(
        'UPDATE products SET stock = $1, cost = $2, updated_at = NOW() WHERE id = $3',
        [newStock, line.unit_cost, line.product_id]
      );
      await client.query(
        `INSERT INTO stock_movements (store_id, product_id, change, stock_after, reason, note)
         VALUES ($1, $2, $3, $4, 'restock', $5)`,
        [req.store.id, line.product_id, line.quantity, newStock, body.note]
      );
    }

    return findPurchase(purchaseId, req.store.id, client);
  });

  res.status(201).json({ purchase });
}

// GET /api/store/purchases?supplier_id=&page=&page_size=
async function listPurchases(req, res) {
  const { supplier_id, page, page_size } = req.valid.query;
  const where = ['pu.store_id = $1'];
  const params = [req.store.id];
  if (supplier_id) {
    params.push(supplier_id);
    where.push(`pu.supplier_id = $${params.length}`);
  }
  const whereSql = `WHERE ${where.join(' AND ')}`;
  const total = await db.query(`SELECT COUNT(*)::int AS count FROM purchases pu ${whereSql}`, params);
  const rows = await db.query(
    `SELECT ${PURCHASE_COLUMNS},
            (SELECT COUNT(*)::int FROM purchase_items pi WHERE pi.purchase_id = pu.id) AS item_count
       FROM purchases pu LEFT JOIN suppliers sp ON sp.id = pu.supplier_id
       ${whereSql}
      ORDER BY pu.purchased_on DESC, pu.id DESC
      LIMIT $${params.length + 1} OFFSET $${params.length + 2}`,
    [...params, page_size, (page - 1) * page_size]
  );
  res.json({ items: rows.rows, total: total.rows[0].count, page, page_size });
}

// GET /api/store/purchases/:id
async function getPurchase(req, res) {
  res.json({ purchase: await findPurchase(req.valid.params.id, req.store.id) });
}

module.exports = {
  listCustomers,
  createCustomer,
  getCustomer,
  updateCustomer,
  deleteCustomer,
  recordUtangPayment,
  getUtangSummary,
  listSuppliers,
  createSupplier,
  getSupplier,
  updateSupplier,
  deleteSupplier,
  createPurchase,
  listPurchases,
  getPurchase,
  customerBalance,
  balancesByCustomer,
};
