// Store-facing products, sales and stock (Batch 2). Every query is
// scoped to the signed-in store: a product, sale or movement from
// another store is answered with 404, never with the other store's data.
const { randomInt } = require('node:crypto');
const db = require('../db');
const { config } = require('../config');
const { badRequest, notFound, conflict } = require('../utils/httpError');
const { TODAY } = require('./invoices.controller');

// "Today" and expiry windows are all counted in Asia/Manila, the same
// rule Batch 1 uses for invoices and announcements (see TODAY above).
const PRODUCT_COLUMNS = `
  p.id, p.store_id, p.name, p.category, p.cost, p.price, p.stock, p.unit,
  p.low_stock_level, p.barcode, p.expiry_date::text AS expiry_date, p.is_active,
  p.created_at, p.updated_at,
  (p.is_active AND p.low_stock_level > 0 AND p.stock <= p.low_stock_level) AS is_low_stock,
  (p.stock = 0) AS is_out_of_stock,
  (p.expiry_date IS NOT NULL AND p.expiry_date >= ${TODAY} AND p.expiry_date <= (${TODAY} + 30) AND p.stock > 0) AS is_near_expiry,
  (p.expiry_date IS NOT NULL AND p.expiry_date < ${TODAY}) AS is_expired`;

async function findProduct(id, storeId, client = db, activeOnly = false) {
  const result = await client.query(
    `SELECT ${PRODUCT_COLUMNS} FROM products p WHERE p.id = $1 AND p.store_id = $2${activeOnly ? ' AND p.is_active' : ''}`,
    [id, storeId]
  );
  if (result.rowCount === 0) throw notFound('Product not found.');
  return result.rows[0];
}

async function recordMovement(client, storeId, productId, change, stockAfter, reason, note = '') {
  await client.query(
    `INSERT INTO stock_movements (store_id, product_id, change, stock_after, reason, note)
     VALUES ($1, $2, $3, $4, $5, $6)`,
    [storeId, productId, change, stockAfter, reason, note]
  );
}

// ---------- Products ----------

// GET /api/store/products?search=&category=&low_stock=true&page=&page_size=
// Only active products are listed: a deactivated product is hidden here and in Sell.
async function listProducts(req, res) {
  const { search, category, low_stock, page, page_size } = req.valid.query;
  const where = ['p.store_id = $1', 'p.is_active'];
  const params = [req.store.id];
  if (search) {
    params.push(`%${search}%`);
    where.push(`(p.name ILIKE $${params.length} OR p.barcode ILIKE $${params.length})`);
  }
  if (category) {
    params.push(category);
    where.push(`LOWER(p.category) = LOWER($${params.length})`);
  }
  if (low_stock === 'true' || low_stock === '1') {
    where.push('p.low_stock_level > 0 AND p.stock <= p.low_stock_level');
  }
  const whereSql = `WHERE ${where.join(' AND ')}`;

  const total = await db.query(`SELECT COUNT(*)::int AS count FROM products p ${whereSql}`, params);
  const rows = await db.query(
    `SELECT ${PRODUCT_COLUMNS} FROM products p ${whereSql}
      ORDER BY p.name ASC, p.id ASC
      LIMIT $${params.length + 1} OFFSET $${params.length + 2}`,
    [...params, page_size, (page - 1) * page_size]
  );
  const categories = await db.query(
    `SELECT DISTINCT category FROM products WHERE store_id = $1 AND is_active AND category <> '' ORDER BY category`,
    [req.store.id]
  );
  // Store-wide running-low count for the Products subtitle, using the
  // same predicate as the dashboard's running-low list: out of stock,
  // or at/below the low-stock level when one is set.
  const lowStock = await db.query(
    `SELECT COUNT(*)::int AS count FROM products p
      WHERE p.store_id = $1 AND p.is_active
        AND (p.stock = 0 OR (p.low_stock_level > 0 AND p.stock <= p.low_stock_level))`,
    [req.store.id]
  );

  res.json({
    items: rows.rows,
    total: total.rows[0].count,
    low_stock_count: lowStock.rows[0].count,
    page,
    page_size,
    categories: categories.rows.map((row) => row.category),
  });
}

// ---------- Generated barcodes ----------

// Store-made barcodes are EAN-13 numbers starting with 2, the range
// reserved for in-store use, so they can never collide with a
// manufacturer's barcode printed on a pack. The last digit is the
// EAN-13 check digit, so any standard scanner reads them.
function ean13CheckDigit(twelveDigits) {
  let sum = 0;
  for (let i = 0; i < 12; i += 1) {
    sum += Number(twelveDigits[i]) * (i % 2 === 0 ? 1 : 3);
  }
  return String((10 - (sum % 10)) % 10);
}

function randomBarcode() {
  let twelve = '2';
  for (let i = 0; i < 11; i += 1) twelve += String(randomInt(0, 10));
  return twelve + ean13CheckDigit(twelve);
}

async function generateUniqueBarcode(storeId, client = db) {
  for (let attempt = 0; attempt < 10; attempt += 1) {
    const barcode = randomBarcode();
    const existing = await client.query('SELECT 1 FROM products WHERE store_id = $1 AND barcode = $2 LIMIT 1', [storeId, barcode]);
    if (existing.rowCount === 0) return barcode;
  }
  throw conflict('Could not assign a unique barcode. Try again.');
}

// GET /api/store/products/new-barcode
// A fresh number for the product form's Generate button. It is not
// reserved: saving still checks uniqueness, and a collision on save
// simply generates another one.
async function newBarcode(req, res) {
  res.json({ barcode: await generateUniqueBarcode(req.store.id) });
}

// GET /api/store/products/:id
async function getProduct(req, res) {
  res.json({ product: await findProduct(req.valid.params.id, req.store.id) });
}

// POST /api/store/products
// A product saved without a barcode gets a generated one, so every
// product can be scanned at Sell and printed as a label. A barcode
// typed in by hand is kept as-is, and a duplicate typed barcode is
// still refused with the usual "already used" message.
async function createProduct(req, res) {
  const body = req.valid.body;
  // When no low-stock level is named, the store's default (Batch 4) is used.
  const lowStockLevel = body.low_stock_level !== undefined ? body.low_stock_level : 0;
  const autoBarcode = body.barcode === null || body.barcode === undefined;
  for (let attempt = 0; attempt < 5; attempt += 1) {
    const barcode = autoBarcode ? await generateUniqueBarcode(req.store.id) : body.barcode;
    try {
      const product = await db.withTransaction(async (client) => {
        let level = lowStockLevel;
        if (body.low_stock_level === undefined) {
          const store = await client.query('SELECT default_low_stock_level FROM stores WHERE id = $1', [req.store.id]);
          if (store.rowCount > 0 && store.rows[0].default_low_stock_level !== null) {
            level = Number(store.rows[0].default_low_stock_level);
          }
        }
        const inserted = await client.query(
          `INSERT INTO products (store_id, name, category, cost, price, stock, unit, low_stock_level, barcode, expiry_date)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10) RETURNING id`,
          [req.store.id, body.name, body.category, body.cost, body.price, body.stock, body.unit, level, barcode, body.expiry_date || null]
        );
        const id = inserted.rows[0].id;
        if (body.stock > 0) {
          await recordMovement(client, req.store.id, id, body.stock, body.stock, 'initial');
        }
        return findProduct(id, req.store.id, client);
      });
      res.status(201).json({ product });
      return;
    } catch (error) {
      // Two saves racing for the same generated number: the unique
      // index refuses the second, so generate another and try again.
      // A typed-in duplicate is not retried — it is the owner's typo.
      if (autoBarcode && error.code === '23505' && error.constraint === 'products_store_barcode_key') {
        continue;
      }
      throw error;
    }
  }
  throw conflict('Could not assign a unique barcode. Try again.');
}

// PATCH /api/store/products/:id (stock is never changed here)
async function updateProduct(req, res) {
  const { id } = req.valid.params;
  const body = req.valid.body;
  const fields = ['name', 'category', 'cost', 'price', 'unit', 'low_stock_level', 'barcode', 'expiry_date'];
  const sets = [];
  const params = [];
  for (const field of fields) {
    // A blank barcode on edit keeps the product's existing barcode:
    // clearing the field is not a way to remove one, and a product
    // that already has a generated barcode must not lose it by
    // accident. Use the Generate button to replace it instead.
    if (field === 'barcode' && (body[field] === null || body[field] === undefined)) continue;
    if (body[field] !== undefined) {
      params.push(body[field]);
      sets.push(`${field} = $${params.length}`);
    }
  }
  if (sets.length > 0) {
    params.push(id, req.store.id);
    const result = await db.query(
      `UPDATE products SET ${sets.join(', ')}, updated_at = NOW() WHERE id = $${params.length - 1} AND store_id = $${params.length} RETURNING id`,
      params
    );
    if (result.rowCount === 0) throw notFound('Product not found.');
  } else {
    await findProduct(id, req.store.id);
  }
  res.json({ product: await findProduct(id, req.store.id) });
}

// DELETE /api/store/products/:id
// A product that was ever used (a sale item or any stock movement) is
// deactivated instead of deleted, so past sales keep their records.
// Only a product that was never used is hard-deleted.
async function deleteProduct(req, res) {
  const { id } = req.valid.params;
  const result = await db.withTransaction(async (client) => {
    const product = await findProduct(id, req.store.id, client);
    const used = await client.query(
      `SELECT 1 FROM sale_items WHERE product_id = $1
        UNION ALL
       SELECT 1 FROM stock_movements WHERE product_id = $1 LIMIT 1`,
      [id]
    );
    if (used.rowCount > 0) {
      await client.query('UPDATE products SET is_active = FALSE, updated_at = NOW() WHERE id = $1', [id]);
      return { product: await findProduct(id, req.store.id, client), deactivated: true };
    }
    await client.query('DELETE FROM products WHERE id = $1', [id]);
    return { product, deactivated: false };
  });
  if (result.deactivated) {
    res.json({ product: result.product, deactivated: true, message: 'Product deactivated. It is hidden from Products and Sell, and past sales are unchanged.' });
  } else {
    res.json({ message: 'Product deleted.' });
  }
}

// ---------- Sales ----------

const SALE_COLUMNS = `
  s.id, s.store_id, s.total, s.payment_method, s.payment_method AS method, s.amount_tendered,
  s.change_due, s.status, s.void_reason, s.voided_at, s.sold_at, s.created_at, s.customer_id, s.client_sale_key`;

async function findSale(id, storeId, client = db) {
  const result = await client.query(
    `SELECT ${SALE_COLUMNS}, c.name AS customer_name, st.receipt_header, st.store_name AS receipt_store_name
       FROM sales s
       LEFT JOIN customers c ON c.id = s.customer_id
       LEFT JOIN stores st ON st.id = s.store_id
      WHERE s.id = $1 AND s.store_id = $2`,
    [id, storeId]
  );
  if (result.rowCount === 0) throw notFound('Sale not found.');
  const sale = result.rows[0];
  const items = await client.query(
    `SELECT id, sale_id, product_id, product_name, unit, price, cost, quantity, line_total
       FROM sale_items WHERE sale_id = $1 ORDER BY id`,
    [id]
  );
  return { ...sale, items: items.rows };
}

function toCents(value) {
  return Math.round(Number(value) * 100);
}

function fromCents(cents) {
  return (cents / 100).toFixed(2);
}

// POST /api/store/sales
// Prices and costs always come from the product row at sale time; the
// request only names products and quantities. One transaction decrements
// stock, writes the sale and its items, and records a movement per item.
async function createSale(req, res) {
  const { items, payment_method, amount_tendered, customer_id, client_sale_key } = req.valid.body;

  // Utang and customer go together: an utang sale must name a customer,
  // and no other sale may. Amount tendered and change stay null/0 for utang.
  if (payment_method === 'utang') {
    if (!customer_id) {
      throw badRequest('Choose a customer for an utang sale.', {
        code: 'CUSTOMER_REQUIRED',
        errors: { customer_id: 'Choose a customer for an utang sale.' },
      });
    }
    if (amount_tendered !== null && amount_tendered !== undefined) {
      throw badRequest('An utang sale has no amount paid.', {
        code: 'VALIDATION_ERROR',
        errors: { amount_tendered: 'An utang sale has no amount paid.' },
      });
    }
  } else if (customer_id) {
    throw badRequest('A customer can only be named on an utang sale.', {
      code: 'VALIDATION_ERROR',
      errors: { customer_id: 'A customer can only be named on an utang sale.' },
    });
  }

  // Repeated lines for the same product are merged, so stock is checked once.
  const merged = new Map();
  for (const item of items) {
    const existing = merged.get(item.product_id);
    if (existing) existing.quantity += item.quantity;
    else merged.set(item.product_id, { product_id: item.product_id, quantity: item.quantity });
  }
  const lines = [...merged.values()];

  let replayed = false;
  const sale = await db.withTransaction(async (client) => {
    // Idempotent replay (Batch 6): a sale already recorded with this key
    // is returned as-is, without touching stock again. Locking the store
    // row serialises keyed sales for one store, so two copies arriving
    // at the same time cannot both pass this check.
    if (client_sale_key) {
      await client.query('SELECT id FROM stores WHERE id = $1 FOR UPDATE', [req.store.id]);
      const existing = await client.query(
        'SELECT id FROM sales WHERE store_id = $1 AND client_sale_key = $2',
        [req.store.id, client_sale_key]
      );
      if (existing.rowCount > 0) {
        replayed = true;
        return findSale(existing.rows[0].id, req.store.id, client);
      }
    }
    // An utang customer must belong to this store and be active.
    if (payment_method === 'utang') {
      const customer = await client.query(
        'SELECT id FROM customers WHERE id = $1 AND store_id = $2 AND is_active',
        [customer_id, req.store.id]
      );
      if (customer.rowCount === 0) throw notFound('Customer not found.');
    }
    const ids = lines.map((line) => line.product_id);
    const locked = await client.query(
      `SELECT id, name, unit, cost, price, stock FROM products
        WHERE store_id = $1 AND id = ANY($2) AND is_active
        ORDER BY id FOR UPDATE`,
      [req.store.id, ids]
    );
    const byId = new Map(locked.rows.map((row) => [row.id, row]));
    for (const line of lines) {
      const product = byId.get(line.product_id);
      if (!product) throw notFound('Product not found.');
      if (line.quantity > product.stock) {
        throw badRequest(`There are only ${product.stock} ${product.unit} of ${product.name} in stock.`, {
          code: 'INSUFFICIENT_STOCK',
          errors: { items: `There are only ${product.stock} ${product.unit} of ${product.name} in stock.` },
        });
      }
    }

    let totalCents = 0;
    const saleLines = lines.map((line) => {
      const product = byId.get(line.product_id);
      const lineCents = toCents(product.price) * line.quantity;
      totalCents += lineCents;
      return { ...line, product, lineCents };
    });

    let tenderedCents = null;
    let changeCents = 0;
    if (payment_method === 'cash') {
      if (amount_tendered === null || amount_tendered === undefined) {
        throw badRequest('Enter the amount the customer paid.', {
          code: 'TENDERED_REQUIRED',
          errors: { amount_tendered: 'Enter the amount the customer paid.' },
        });
      }
      tenderedCents = toCents(amount_tendered);
      if (tenderedCents < totalCents) {
        throw badRequest(`The amount paid is less than the total of ₱${fromCents(totalCents)}.`, {
          code: 'TENDERED_TOO_LOW',
          errors: { amount_tendered: 'The amount paid is less than the total.' },
        });
      }
      changeCents = tenderedCents - totalCents;
    }

    const inserted = await client.query(
      `INSERT INTO sales (store_id, total, payment_method, amount_tendered, change_due, customer_id, client_sale_key)
       VALUES ($1, $2, $3, $4, $5, $6, $7) RETURNING id`,
      [
        req.store.id,
        fromCents(totalCents),
        payment_method,
        tenderedCents === null ? null : fromCents(tenderedCents),
        fromCents(changeCents),
        payment_method === 'utang' ? customer_id : null,
        client_sale_key || null,
      ]
    );
    const saleId = inserted.rows[0].id;

    for (const line of saleLines) {
      await client.query(
        `INSERT INTO sale_items (sale_id, product_id, product_name, unit, price, cost, quantity, line_total)
         VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
        [saleId, line.product_id, line.product.name, line.product.unit, line.product.price, line.product.cost, line.quantity, fromCents(line.lineCents)]
      );
      const newStock = line.product.stock - line.quantity;
      await client.query('UPDATE products SET stock = $1, updated_at = NOW() WHERE id = $2', [newStock, line.product_id]);
      await recordMovement(client, req.store.id, line.product_id, -line.quantity, newStock, 'sale');
    }

    return findSale(saleId, req.store.id, client);
  });

  // A replayed sale is the same sale, so it answers 200, not 201.
  res.status(replayed ? 200 : 201).json({ sale });
}

// GET /api/store/sales?status=&page=&page_size=
async function listSales(req, res) {
  const { status, page, page_size } = req.valid.query;
  const where = ['s.store_id = $1'];
  const params = [req.store.id];
  if (status) {
    params.push(status);
    where.push(`s.status = $${params.length}`);
  }
  const whereSql = `WHERE ${where.join(' AND ')}`;
  const total = await db.query(`SELECT COUNT(*)::int AS count FROM sales s ${whereSql}`, params);
  const rows = await db.query(
    `SELECT ${SALE_COLUMNS} FROM sales s ${whereSql}
      ORDER BY s.sold_at DESC, s.id DESC
      LIMIT $${params.length + 1} OFFSET $${params.length + 2}`,
    [...params, page_size, (page - 1) * page_size]
  );
  res.json({ items: rows.rows, total: total.rows[0].count, page, page_size });
}

// GET /api/store/sales/:id
async function getSale(req, res) {
  res.json({ sale: await findSale(req.valid.params.id, req.store.id) });
}

// POST /api/store/sales/:id/void  { reason }
// Voiding restores every item's stock and records a void movement per
// item. A sale can only be voided once.
async function voidSale(req, res) {
  const { id } = req.valid.params;
  const { reason } = req.valid.body;

  const sale = await db.withTransaction(async (client) => {
    const locked = await client.query('SELECT * FROM sales WHERE id = $1 AND store_id = $2 FOR UPDATE', [id, req.store.id]);
    if (locked.rowCount === 0) throw notFound('Sale not found.');
    const current = locked.rows[0];
    if (current.status === 'voided') {
      throw conflict('This sale has already been voided.', { code: 'SALE_ALREADY_VOIDED' });
    }
    const items = await client.query('SELECT * FROM sale_items WHERE sale_id = $1 ORDER BY id', [id]);
    const productIds = items.rows.map((item) => item.product_id);
    const products = await client.query(
      `SELECT id, stock FROM products WHERE store_id = $1 AND id = ANY($2) ORDER BY id FOR UPDATE`,
      [req.store.id, productIds]
    );
    const stockById = new Map(products.rows.map((row) => [row.id, row.stock]));
    for (const item of items.rows) {
      const newStock = (stockById.get(item.product_id) ?? 0) + item.quantity;
      await client.query('UPDATE products SET stock = $1, updated_at = NOW() WHERE id = $2', [newStock, item.product_id]);
      await recordMovement(client, req.store.id, item.product_id, item.quantity, newStock, 'void', reason);
      stockById.set(item.product_id, newStock);
    }
    await client.query(
      `UPDATE sales SET status = 'voided', void_reason = $2, voided_at = NOW() WHERE id = $1`,
      [id, reason]
    );
    return findSale(id, req.store.id, client);
  });

  res.json({ sale });
}

// ---------- Inventory ----------

// GET /api/store/inventory?product_id=&reason=&page=&page_size=
async function listMovements(req, res) {
  const { product_id, reason, page, page_size } = req.valid.query;
  const where = ['m.store_id = $1'];
  const params = [req.store.id];
  if (product_id) {
    params.push(product_id);
    where.push(`m.product_id = $${params.length}`);
  }
  if (reason) {
    params.push(reason);
    where.push(`m.reason = $${params.length}`);
  }
  const whereSql = `WHERE ${where.join(' AND ')}`;
  const total = await db.query(`SELECT COUNT(*)::int AS count FROM stock_movements m ${whereSql}`, params);
  const rows = await db.query(
    `SELECT m.id, m.store_id, m.product_id, m.change, m.stock_after, m.reason, m.note, m.created_at,
            p.name AS product_name, p.unit AS product_unit
       FROM stock_movements m JOIN products p ON p.id = m.product_id
       ${whereSql}
      ORDER BY m.created_at DESC, m.id DESC
      LIMIT $${params.length + 1} OFFSET $${params.length + 2}`,
    [...params, page_size, (page - 1) * page_size]
  );
  res.json({ items: rows.rows, total: total.rows[0].count, page, page_size });
}

// POST /api/store/inventory/adjustments  { product_id, delta, reason, note? }
// A delta moves stock up (restock) or down (damaged, expired, adjustment).
// Stock is never allowed below 0.
async function createAdjustment(req, res) {
  const { product_id, delta, reason, note } = req.valid.body;
  const result = await db.withTransaction(async (client) => {
    const locked = await client.query(
      'SELECT id, name, stock FROM products WHERE id = $1 AND store_id = $2 AND is_active FOR UPDATE',
      [product_id, req.store.id]
    );
    if (locked.rowCount === 0) throw notFound('Product not found.');
    const product = locked.rows[0];
    const newStock = product.stock + delta;
    if (newStock < 0) {
      throw badRequest(`This would take ${product.name} below 0 in stock.`, {
        code: 'STOCK_BELOW_ZERO',
        errors: { delta: `This would take ${product.name} below 0 in stock.` },
      });
    }
    await client.query('UPDATE products SET stock = $1, updated_at = NOW() WHERE id = $2', [newStock, product_id]);
    await recordMovement(client, req.store.id, product_id, delta, newStock, reason, note);
    const movement = await client.query(
      `SELECT m.id, m.store_id, m.product_id, m.change, m.stock_after, m.reason, m.note, m.created_at,
              p.name AS product_name, p.unit AS product_unit
         FROM stock_movements m JOIN products p ON p.id = m.product_id
        WHERE m.store_id = $1 AND m.product_id = $2 ORDER BY m.id DESC LIMIT 1`,
      [req.store.id, product_id]
    );
    return { movement: movement.rows[0], product: await findProduct(product_id, req.store.id, client) };
  });
  res.status(201).json(result);
}

// ---------- Dashboard numbers (Batch 2) ----------

// Alert counts over the store's active products, today's sales and
// profit over completed sales today, best sellers over the last
// 30 days, and the latest 5 sales. All dates are Manila dates.
async function dashboardStats(storeId, client = db) {
  const counts = await client.query(
    `SELECT COUNT(*)::int AS product_count,
            COUNT(*) FILTER (WHERE low_stock_level > 0 AND stock <= low_stock_level)::int AS low_stock_count,
            COUNT(*) FILTER (WHERE stock = 0)::int AS out_of_stock_count,
            COUNT(*) FILTER (WHERE expiry_date IS NOT NULL AND expiry_date >= ${TODAY} AND expiry_date <= (${TODAY} + 30) AND stock > 0)::int AS near_expiry_count,
            COUNT(*) FILTER (WHERE expiry_date IS NOT NULL AND expiry_date < ${TODAY})::int AS expired_count
       FROM products WHERE store_id = $1 AND is_active`,
    [storeId]
  );

  const today = await client.query(
    `SELECT COALESCE(SUM(total), 0)::numeric(10,2) AS today_sales_total,
            COUNT(*)::int AS today_sales_count
       FROM sales
      WHERE store_id = $1 AND status = 'completed'
        AND (sold_at AT TIME ZONE '${config.timezone}')::date = ${TODAY}`,
    [storeId]
  );

  const profit = await client.query(
    `SELECT COALESCE(SUM((si.price - si.cost) * si.quantity), 0)::numeric(10,2) AS today_profit
       FROM sale_items si JOIN sales s ON s.id = si.sale_id
      WHERE s.store_id = $1 AND s.status = 'completed'
        AND (s.sold_at AT TIME ZONE '${config.timezone}')::date = ${TODAY}`,
    [storeId]
  );

  const bestSellers = await client.query(
    `SELECT si.product_id, si.product_name AS name,
            SUM(si.quantity)::int AS quantity,
            COALESCE(SUM(si.line_total), 0)::numeric(10,2) AS amount
       FROM sale_items si JOIN sales s ON s.id = si.sale_id
      WHERE s.store_id = $1 AND s.status = 'completed' AND s.sold_at >= NOW() - INTERVAL '30 days'
      GROUP BY si.product_id, si.product_name
      ORDER BY quantity DESC, amount DESC, name ASC
      LIMIT 5`,
    [storeId]
  );

  const recent = await client.query(
    `SELECT id, total, payment_method, payment_method AS method, status, sold_at
       FROM sales WHERE store_id = $1 ORDER BY sold_at DESC, id DESC LIMIT 5`,
    [storeId]
  );

  // Utang owed right now: completed utang sales minus utang payments,
  // and how many customers still owe. Voided utang sales do not count.
  const utang = await client.query(
    `SELECT (COALESCE((SELECT SUM(total) FROM sales WHERE store_id = $1 AND status = 'completed' AND payment_method = 'utang'), 0)
             - COALESCE((SELECT SUM(amount) FROM utang_payments WHERE store_id = $1), 0))::numeric(10,2) AS total_owed,
            (SELECT COUNT(*)::int FROM (
               SELECT c.id
                 FROM customers c
                WHERE c.store_id = $1
                  AND (COALESCE((SELECT SUM(total) FROM sales s WHERE s.store_id = c.store_id AND s.customer_id = c.id AND s.status = 'completed'), 0)
                       - COALESCE((SELECT SUM(amount) FROM utang_payments p WHERE p.store_id = c.store_id AND p.customer_id = c.id), 0)) > 0
             ) owing) AS customers_owing`,
    [storeId]
  );

  // Profit this month (Manila): sales profit over completed sales from
  // the first of the month to today, minus this month's expenses.
  const monthProfit = await client.query(
    `SELECT (COALESCE((SELECT SUM((si.price - si.cost) * si.quantity)
                         FROM sale_items si JOIN sales s ON s.id = si.sale_id
                        WHERE s.store_id = $1 AND s.status = 'completed'
                          AND (s.sold_at AT TIME ZONE '${config.timezone}')::date >= date_trunc('month', NOW() AT TIME ZONE '${config.timezone}')::date
                          AND (s.sold_at AT TIME ZONE '${config.timezone}')::date <= ${TODAY}), 0)
             - COALESCE((SELECT SUM(amount) FROM expenses
                          WHERE store_id = $1 AND expense_date >= date_trunc('month', NOW() AT TIME ZONE '${config.timezone}')::date
                            AND expense_date <= ${TODAY}), 0))::numeric(10,2) AS month_profit`,
    [storeId]
  );

  // Daily sales for the last 7 Manila dates, today included, zero-filled
  // so a day with no sales still appears in the chart. Voided sales
  // never count, the same rule as every other sales total here.
  const dailySales = await client.query(
    `SELECT d.day::date::text AS date,
            COALESCE(SUM(s.total), 0)::numeric(10,2) AS total
       FROM generate_series((${TODAY} - 6), ${TODAY}, INTERVAL '1 day') AS d(day)
       LEFT JOIN sales s ON s.store_id = $1 AND s.status = 'completed'
         AND (s.sold_at AT TIME ZONE '${config.timezone}')::date = d.day
      GROUP BY d.day
      ORDER BY d.day ASC`,
    [storeId]
  );

  // Yesterday's sales (Manila) and the 7 days before the last 7, so the
  // dashboard can show "vs yesterday" and "vs the week before" from real
  // totals instead of a comparison with nothing behind it. There is no
  // overdue-utang figure here: utang has no due date in the data, so
  // none is invented.
  const comparisons = await client.query(
    `SELECT COALESCE(SUM(total) FILTER (WHERE (sold_at AT TIME ZONE '${config.timezone}')::date = (${TODAY} - 1)), 0)::numeric(10,2) AS yesterday_sales_total,
            COALESCE(SUM(total) FILTER (WHERE (sold_at AT TIME ZONE '${config.timezone}')::date BETWEEN (${TODAY} - 13) AND (${TODAY} - 7)), 0)::numeric(10,2) AS prior_7_days_total
       FROM sales
      WHERE store_id = $1 AND status = 'completed'`,
    [storeId]
  );

  // The products actually running low, lowest stock first, for the
  // dashboard's Running low list. A product counts when it has a reorder
  // level and is at or below it, or when it is out of stock even with
  // no level set — the same products the alert counts cover, without
  // counting any product twice.
  const runningLow = await client.query(
    `SELECT id, name, category, stock, unit, low_stock_level,
            COUNT(*) OVER ()::int AS running_low_count
       FROM products
      WHERE store_id = $1 AND is_active
        AND (stock = 0 OR (low_stock_level > 0 AND stock <= low_stock_level))
      ORDER BY stock ASC, name ASC, id ASC
      LIMIT 5`,
    [storeId]
  );

  return {
    product_count: counts.rows[0].product_count,
    products_available: counts.rows[0].product_count > 0,
    low_stock_count: counts.rows[0].low_stock_count,
    out_of_stock_count: counts.rows[0].out_of_stock_count,
    near_expiry_count: counts.rows[0].near_expiry_count,
    expired_count: counts.rows[0].expired_count,
    today_sales_total: today.rows[0].today_sales_total,
    today_sales_count: today.rows[0].today_sales_count,
    today_profit: profit.rows[0].today_profit,
    yesterday_sales_total: comparisons.rows[0].yesterday_sales_total,
    prior_7_days_total: comparisons.rows[0].prior_7_days_total,
    running_low_count: runningLow.rows[0] ? runningLow.rows[0].running_low_count : 0,
    low_stock_products: runningLow.rows.map((row) => ({
      id: row.id,
      name: row.name,
      category: row.category,
      stock: row.stock,
      unit: row.unit,
      low_stock_level: row.low_stock_level,
    })),
    daily_sales: dailySales.rows,
    best_sellers: bestSellers.rows,
    recent_sales: recent.rows,
    total_owed: utang.rows[0].total_owed,
    customers_owing: utang.rows[0].customers_owing,
    month_profit: monthProfit.rows[0].month_profit,
  };
}

module.exports = {
  listProducts,
  getProduct,
  newBarcode,
  createProduct,
  updateProduct,
  deleteProduct,
  createSale,
  listSales,
  getSale,
  voidSale,
  listMovements,
  createAdjustment,
  dashboardStats,
};
