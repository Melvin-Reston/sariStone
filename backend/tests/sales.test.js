// Run with: npm test
const { test, describe, before, after } = require('node:test');
const assert = require('node:assert/strict');
const { api, pool, resetDatabase, signIn, bearer, ADMIN } = require('./helpers');

let adminToken;
let uniq = 0;

before(async () => {
  await resetDatabase();
  adminToken = await signIn(ADMIN);
});

after(async () => {
  await pool.end();
});

async function createStore(overrides = {}) {
  uniq += 1;
  const response = await api()
    .post('/api/stores')
    .set(bearer(adminToken))
    .send({
      store_name: `Batch 2 Store ${uniq}`,
      owner_name: 'Batch Owner',
      email: `batch2-${uniq}@test.local`,
      mobile: '09171234567',
      address: '',
      username: `batch2store${uniq}`,
      temporary_password: 'StorePass123',
      ...overrides,
    });
  assert.equal(response.status, 201, JSON.stringify(response.body));
  return response.body.store;
}

async function storeTokenFor(store) {
  const response = await api().post('/api/store-auth/login').send({ login: store.email, password: 'StorePass123' });
  assert.equal(response.status, 200, JSON.stringify(response.body));
  return response.body.token;
}

async function newStore() {
  const store = await createStore();
  const token = await storeTokenFor(store);
  return { store, token };
}

async function createProduct(token, overrides = {}) {
  uniq += 1;
  const response = await api()
    .post('/api/store/products')
    .set(bearer(token))
    .send({ name: `Product ${uniq}`, category: 'Food', cost: 10, price: 15, stock: 10, unit: 'pc', low_stock_level: 2, ...overrides });
  assert.equal(response.status, 201, JSON.stringify(response.body));
  return response.body.product;
}

async function manilaToday() {
  const result = await pool.query("SELECT (NOW() AT TIME ZONE 'Asia/Manila')::date::text AS today");
  return result.rows[0].today;
}

function offsetDate(base, days) {
  const date = new Date(`${base}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

async function movementsFor(storeId, productId) {
  const result = await pool.query('SELECT * FROM stock_movements WHERE store_id = $1 AND product_id = $2 ORDER BY id', [storeId, productId]);
  return result.rows;
}

describe('Products', () => {
  test('create returns the product and writes an initial movement when stock is above 0', async () => {
    const { store, token } = await newStore();
    const product = await createProduct(token, { stock: 7 });
    assert.equal(product.stock, 7);
    assert.equal(product.price, '15.00');
    assert.equal(product.is_active, true);
    const movements = await movementsFor(store.id, product.id);
    assert.equal(movements.length, 1);
    assert.equal(movements[0].reason, 'initial');
    assert.equal(movements[0].change, 7);
    assert.equal(movements[0].stock_after, 7);
  });

  test('create with no stock writes no movement', async () => {
    const { store, token } = await newStore();
    const product = await createProduct(token, { stock: 0 });
    assert.deepEqual(await movementsFor(store.id, product.id), []);
  });

  test('create refuses a zero price and a negative cost', async () => {
    const { token } = await newStore();
    const zeroPrice = await api().post('/api/store/products').set(bearer(token)).send({ name: 'Bad', cost: 1, price: 0, stock: 0 });
    assert.equal(zeroPrice.status, 400);
    const negativeCost = await api().post('/api/store/products').set(bearer(token)).send({ name: 'Bad', cost: -1, price: 5, stock: 0 });
    assert.equal(negativeCost.status, 400);
  });

  test('list search finds by name and by barcode, and category filter works', async () => {
    const { token } = await newStore();
    await createProduct(token, { name: 'Lucky Me Pancit', category: 'Food', barcode: '111' });
    await createProduct(token, { name: 'Colgate', category: 'Toiletries', barcode: '222' });
    const byName = await api().get('/api/store/products?search=pancit').set(bearer(token));
    assert.equal(byName.body.total, 1);
    assert.equal(byName.body.items[0].name, 'Lucky Me Pancit');
    const byBarcode = await api().get('/api/store/products?search=222').set(bearer(token));
    assert.equal(byBarcode.body.total, 1);
    assert.equal(byBarcode.body.items[0].name, 'Colgate');
    const byCategory = await api().get('/api/store/products?category=Toiletries').set(bearer(token));
    assert.equal(byCategory.body.total, 1);
    assert.deepEqual(byCategory.body.categories, ['Food', 'Toiletries']);
  });

  test('low-stock filter shows only products at or below their level', async () => {
    const { token } = await newStore();
    await createProduct(token, { name: 'Low One', stock: 2, low_stock_level: 5 });
    await createProduct(token, { name: 'Fine One', stock: 20, low_stock_level: 5 });
    await createProduct(token, { name: 'No Level', stock: 0, low_stock_level: 0 });
    const filtered = await api().get('/api/store/products?low_stock=true').set(bearer(token));
    assert.deepEqual(filtered.body.items.map((item) => item.name), ['Low One']);
    const all = await api().get('/api/store/products').set(bearer(token));
    const low = all.body.items.find((item) => item.name === 'Low One');
    assert.equal(low.is_low_stock, true);
  });

  test('list carries a store-wide running-low count, including out-of-stock products with no level set', async () => {
    const { token } = await newStore();
    await createProduct(token, { name: 'Low One', stock: 2, low_stock_level: 5 });
    await createProduct(token, { name: 'Fine One', stock: 20, low_stock_level: 5 });
    await createProduct(token, { name: 'No Level', stock: 0, low_stock_level: 0 });
    const list = await api().get('/api/store/products').set(bearer(token));
    assert.equal(list.body.total, 3);
    assert.equal(list.body.low_stock_count, 2);
    // The count is store-wide: it does not shrink when the list is filtered.
    const filtered = await api().get('/api/store/products?search=Fine').set(bearer(token));
    assert.equal(filtered.body.low_stock_count, 2);
  });

  test('a product from another store is 404 for get, update and delete', async () => {
    const { token } = await newStore();
    const product = await createProduct(token);
    const other = await newStore();
    for (const [method, path, body] of [
      ['get', `/api/store/products/${product.id}`, undefined],
      ['patch', `/api/store/products/${product.id}`, { name: 'Hacked' }],
      ['delete', `/api/store/products/${product.id}`, undefined],
    ]) {
      const response = await api()[method](path).set(bearer(other.token)).send(body);
      assert.equal(response.status, 404, `${method} ${path} -> ${response.status}`);
    }
    const stillThere = await api().get(`/api/store/products/${product.id}`).set(bearer(token));
    assert.equal(stillThere.status, 200);
  });

  test('update changes details but never stock, and a blank barcode keeps the existing one', async () => {
    const { token } = await newStore();
    const product = await createProduct(token, { stock: 9, barcode: '999' });
    const updated = await api()
      .patch(`/api/store/products/${product.id}`)
      .set(bearer(token))
      .send({ name: 'Renamed', price: 20, stock: 99, barcode: '' });
    assert.equal(updated.status, 200, JSON.stringify(updated.body));
    assert.equal(updated.body.product.name, 'Renamed');
    assert.equal(updated.body.product.price, '20.00');
    assert.equal(updated.body.product.stock, 9);
    assert.equal(updated.body.product.barcode, '999');
    const replaced = await api()
      .patch(`/api/store/products/${product.id}`)
      .set(bearer(token))
      .send({ barcode: '1000' });
    assert.equal(replaced.body.product.barcode, '1000');
  });

  test('creating without a barcode generates a unique valid EAN-13, and a typed barcode is kept', async () => {
    const { token } = await newStore();
    const checkDigit = (twelve) => {
      let sum = 0;
      for (let i = 0; i < 12; i += 1) sum += Number(twelve[i]) * (i % 2 === 0 ? 1 : 3);
      return String((10 - (sum % 10)) % 10);
    };
    const first = await createProduct(token, { stock: 0 });
    const second = await createProduct(token, { stock: 0 });
    for (const product of [first, second]) {
      assert.match(product.barcode, /^2\d{12}$/);
      assert.equal(product.barcode[12], checkDigit(product.barcode.slice(0, 12)));
    }
    assert.notEqual(first.barcode, second.barcode);
    const typed = await createProduct(token, { stock: 0, barcode: '480014100214' });
    assert.equal(typed.barcode, '480014100214');
  });

  test('the new-barcode endpoint returns fresh valid EAN-13 numbers', async () => {
    const { token } = await newStore();
    const one = await api().get('/api/store/products/new-barcode').set(bearer(token));
    const two = await api().get('/api/store/products/new-barcode').set(bearer(token));
    assert.equal(one.status, 200, JSON.stringify(one.body));
    assert.match(one.body.barcode, /^2\d{12}$/);
    assert.match(two.body.barcode, /^2\d{12}$/);
    assert.notEqual(one.body.barcode, two.body.barcode);
  });

  test('a duplicate barcode in the same store is refused, but the same barcode in another store is fine', async () => {
    const { token } = await newStore();
    await createProduct(token, { barcode: 'DUP1' });
    const duplicate = await api().post('/api/store/products').set(bearer(token)).send({ name: 'Other', cost: 1, price: 2, stock: 0, barcode: 'DUP1' });
    assert.equal(duplicate.status, 409);
    assert.match(duplicate.body.message, /barcode/i);
    const other = await newStore();
    const ok = await api().post('/api/store/products').set(bearer(other.token)).send({ name: 'Other', cost: 1, price: 2, stock: 0, barcode: 'DUP1' });
    assert.equal(ok.status, 201, JSON.stringify(ok.body));
  });

  test('delete hard-deletes a never-used product', async () => {
    const { token } = await newStore();
    const product = await createProduct(token, { stock: 0 });
    const deleted = await api().delete(`/api/store/products/${product.id}`).set(bearer(token));
    assert.equal(deleted.status, 200);
    assert.equal(deleted.body.deactivated, undefined);
    const gone = await api().get(`/api/store/products/${product.id}`).set(bearer(token));
    assert.equal(gone.status, 404);
  });

  test('delete deactivates a product with movements and hides it from the list', async () => {
    const { token } = await newStore();
    const product = await createProduct(token, { stock: 4 });
    const deleted = await api().delete(`/api/store/products/${product.id}`).set(bearer(token));
    assert.equal(deleted.status, 200);
    assert.equal(deleted.body.deactivated, true);
    assert.equal(deleted.body.product.is_active, false);
    const list = await api().get('/api/store/products').set(bearer(token));
    assert.equal(list.body.total, 0);
    const fetched = await api().get(`/api/store/products/${product.id}`).set(bearer(token));
    assert.equal(fetched.body.product.is_active, false);
  });

  test('an inactive product cannot be sold', async () => {
    const { token } = await newStore();
    const product = await createProduct(token, { stock: 4 });
    await api().delete(`/api/store/products/${product.id}`).set(bearer(token));
    const sale = await api().post('/api/store/sales').set(bearer(token)).send({ items: [{ product_id: product.id, quantity: 1 }], payment_method: 'gcash' });
    assert.equal(sale.status, 404);
  });
});

describe('Sales', () => {
  test('a sale decrements stock, snapshots price and cost, and writes sale movements', async () => {
    const { store, token } = await newStore();
    const product = await createProduct(token, { cost: 8, price: 20, stock: 10 });
    const sale = await api()
      .post('/api/store/sales')
      .set(bearer(token))
      .send({ items: [{ product_id: product.id, quantity: 3 }], payment_method: 'gcash' });
    assert.equal(sale.status, 201, JSON.stringify(sale.body));
    assert.equal(sale.body.sale.total, '60.00');
    assert.equal(sale.body.sale.items[0].price, '20.00');
    assert.equal(sale.body.sale.items[0].cost, '8.00');
    assert.equal(sale.body.sale.items[0].product_name, product.name);
    const after = await api().get(`/api/store/products/${product.id}`).set(bearer(token));
    assert.equal(after.body.product.stock, 7);
    const movements = await movementsFor(store.id, product.id);
    assert.equal(movements.length, 2);
    assert.equal(movements[1].reason, 'sale');
    assert.equal(movements[1].change, -3);
    assert.equal(movements[1].stock_after, 7);
  });

  test('a sale uses the current product price, not a price sent by the client', async () => {
    const { token } = await newStore();
    const product = await createProduct(token, { price: 20, stock: 5 });
    await api().patch(`/api/store/products/${product.id}`).set(bearer(token)).send({ price: 25 });
    const sale = await api()
      .post('/api/store/sales')
      .set(bearer(token))
      .send({ items: [{ product_id: product.id, quantity: 2, price: 1 }], payment_method: 'gcash' });
    assert.equal(sale.status, 201, JSON.stringify(sale.body));
    assert.equal(sale.body.sale.total, '50.00');
  });

  test('insufficient stock refuses the sale naming the product and changes nothing', async () => {
    const { store, token } = await newStore();
    const product = await createProduct(token, { name: 'Only Three', stock: 3, price: 10 });
    const refused = await api()
      .post('/api/store/sales')
      .set(bearer(token))
      .send({ items: [{ product_id: product.id, quantity: 4 }], payment_method: 'cash', amount_tendered: 100 });
    assert.equal(refused.status, 400, JSON.stringify(refused.body));
    assert.equal(refused.body.code, 'INSUFFICIENT_STOCK');
    assert.match(refused.body.message, /Only Three/);
    const after = await api().get(`/api/store/products/${product.id}`).set(bearer(token));
    assert.equal(after.body.product.stock, 3);
    const sales = await api().get('/api/store/sales').set(bearer(token));
    assert.equal(sales.body.total, 0);
    assert.equal((await movementsFor(store.id, product.id)).length, 1);
  });

  test('a sale with no items or a zero quantity is refused', async () => {
    const { token } = await newStore();
    const product = await createProduct(token);
    const empty = await api().post('/api/store/sales').set(bearer(token)).send({ items: [], payment_method: 'gcash' });
    assert.equal(empty.status, 400);
    const zero = await api().post('/api/store/sales').set(bearer(token)).send({ items: [{ product_id: product.id, quantity: 0 }], payment_method: 'gcash' });
    assert.equal(zero.status, 400);
  });

  test('cash change is tendered minus total, and tendered below the total is refused', async () => {
    const { token } = await newStore();
    const product = await createProduct(token, { price: 40, stock: 5 });
    const sale = await api()
      .post('/api/store/sales')
      .set(bearer(token))
      .send({ items: [{ product_id: product.id, quantity: 2 }], payment_method: 'cash', amount_tendered: 150 });
    assert.equal(sale.status, 201, JSON.stringify(sale.body));
    assert.equal(sale.body.sale.total, '80.00');
    assert.equal(sale.body.sale.amount_tendered, '150.00');
    assert.equal(sale.body.sale.change_due, '70.00');
    const short = await api()
      .post('/api/store/sales')
      .set(bearer(token))
      .send({ items: [{ product_id: product.id, quantity: 1 }], payment_method: 'cash', amount_tendered: 10 });
    assert.equal(short.status, 400);
    assert.equal(short.body.code, 'TENDERED_TOO_LOW');
    const after = await api().get(`/api/store/products/${product.id}`).set(bearer(token));
    assert.equal(after.body.product.stock, 3);
  });

  test('cash without an amount tendered is refused', async () => {
    const { token } = await newStore();
    const product = await createProduct(token, { stock: 5 });
    const refused = await api().post('/api/store/sales').set(bearer(token)).send({ items: [{ product_id: product.id, quantity: 1 }], payment_method: 'cash' });
    assert.equal(refused.status, 400);
    assert.equal(refused.body.code, 'TENDERED_REQUIRED');
  });

  test('GCash and Maya sales have no tendered amount and no change', async () => {
    const { token } = await newStore();
    const product = await createProduct(token, { price: 15, stock: 5 });
    for (const method of ['gcash', 'maya']) {
      const sale = await api()
        .post('/api/store/sales')
        .set(bearer(token))
        .send({ items: [{ product_id: product.id, quantity: 1 }], payment_method: method });
      assert.equal(sale.status, 201, JSON.stringify(sale.body));
      assert.equal(sale.body.sale.amount_tendered, null);
      assert.equal(sale.body.sale.change_due, '0.00');
    }
  });

  test('sale detail and list return the sale, and another store gets 404', async () => {
    const { token } = await newStore();
    const product = await createProduct(token, { stock: 5 });
    const created = await api().post('/api/store/sales').set(bearer(token)).send({ items: [{ product_id: product.id, quantity: 1 }], payment_method: 'maya' });
    const saleId = created.body.sale.id;
    const detail = await api().get(`/api/store/sales/${saleId}`).set(bearer(token));
    assert.equal(detail.status, 200);
    assert.equal(detail.body.sale.items.length, 1);
    const list = await api().get('/api/store/sales').set(bearer(token));
    assert.equal(list.body.total, 1);
    const other = await newStore();
    assert.equal((await api().get(`/api/store/sales/${saleId}`).set(bearer(other.token))).status, 404);
    assert.equal((await api().post(`/api/store/sales/${saleId}/void`).set(bearer(other.token)).send({ reason: 'Not mine' })).status, 404);
  });

  test('void restores stock with void movements, and a second void is refused', async () => {
    const { store, token } = await newStore();
    const a = await createProduct(token, { name: 'A', stock: 10, price: 10 });
    const b = await createProduct(token, { name: 'B', stock: 6, price: 5 });
    const created = await api()
      .post('/api/store/sales')
      .set(bearer(token))
      .send({ items: [{ product_id: a.id, quantity: 2 }, { product_id: b.id, quantity: 3 }], payment_method: 'gcash' });
    const saleId = created.body.sale.id;
    const noReason = await api().post(`/api/store/sales/${saleId}/void`).set(bearer(token)).send({ reason: 'x' });
    assert.equal(noReason.status, 400);
    const voided = await api().post(`/api/store/sales/${saleId}/void`).set(bearer(token)).send({ reason: 'Wrong item scanned' });
    assert.equal(voided.status, 200, JSON.stringify(voided.body));
    assert.equal(voided.body.sale.status, 'voided');
    assert.equal(voided.body.sale.void_reason, 'Wrong item scanned');
    assert.ok(voided.body.sale.voided_at);
    assert.equal((await api().get(`/api/store/products/${a.id}`).set(bearer(token))).body.product.stock, 10);
    assert.equal((await api().get(`/api/store/products/${b.id}`).set(bearer(token))).body.product.stock, 6);
    const movementsA = await movementsFor(store.id, a.id);
    assert.equal(movementsA.at(-1).reason, 'void');
    assert.equal(movementsA.at(-1).change, 2);
    const again = await api().post(`/api/store/sales/${saleId}/void`).set(bearer(token)).send({ reason: 'Try again here' });
    assert.equal(again.status, 409);
    assert.equal(again.body.code, 'SALE_ALREADY_VOIDED');
    assert.equal((await api().get(`/api/store/products/${a.id}`).set(bearer(token))).body.product.stock, 10);
  });

  test('delete deactivates a product that has sale items', async () => {
    const { token } = await newStore();
    const product = await createProduct(token, { stock: 5 });
    await api().post('/api/store/sales').set(bearer(token)).send({ items: [{ product_id: product.id, quantity: 1 }], payment_method: 'gcash' });
    const deleted = await api().delete(`/api/store/products/${product.id}`).set(bearer(token));
    assert.equal(deleted.body.deactivated, true);
    const row = await pool.query('SELECT COUNT(*)::int AS count FROM products WHERE id = $1', [product.id]);
    assert.equal(row.rows[0].count, 1);
  });
});

describe('Inventory adjustments', () => {
  test('restock increases stock and damaged decreases it, each with a movement', async () => {
    const { store, token } = await newStore();
    const product = await createProduct(token, { stock: 5 });
    const restocked = await api()
      .post('/api/store/inventory/adjustments')
      .set(bearer(token))
      .send({ product_id: product.id, delta: 10, reason: 'restock', note: 'Weekly delivery' });
    assert.equal(restocked.status, 201, JSON.stringify(restocked.body));
    assert.equal(restocked.body.product.stock, 15);
    assert.equal(restocked.body.movement.reason, 'restock');
    assert.equal(restocked.body.movement.note, 'Weekly delivery');
    const damaged = await api()
      .post('/api/store/inventory/adjustments')
      .set(bearer(token))
      .send({ product_id: product.id, delta: -3, reason: 'damaged' });
    assert.equal(damaged.body.product.stock, 12);
    assert.equal((await movementsFor(store.id, product.id)).length, 3);
  });

  test('an adjustment that would take stock below 0 is refused and changes nothing', async () => {
    const { store, token } = await newStore();
    const product = await createProduct(token, { stock: 2 });
    const refused = await api()
      .post('/api/store/inventory/adjustments')
      .set(bearer(token))
      .send({ product_id: product.id, delta: -5, reason: 'expired' });
    assert.equal(refused.status, 400, JSON.stringify(refused.body));
    assert.equal(refused.body.code, 'STOCK_BELOW_ZERO');
    assert.equal((await api().get(`/api/store/products/${product.id}`).set(bearer(token))).body.product.stock, 2);
    assert.equal((await movementsFor(store.id, product.id)).length, 1);
  });

  test('a zero delta and an unknown reason are refused', async () => {
    const { token } = await newStore();
    const product = await createProduct(token, { stock: 2 });
    assert.equal((await api().post('/api/store/inventory/adjustments').set(bearer(token)).send({ product_id: product.id, delta: 0, reason: 'restock' })).status, 400);
    assert.equal((await api().post('/api/store/inventory/adjustments').set(bearer(token)).send({ product_id: product.id, delta: 1, reason: 'shrinkage' })).status, 400);
  });

  test('inventory history is store-scoped and filters by product', async () => {
    const { token } = await newStore();
    const product = await createProduct(token, { stock: 5 });
    await api().post('/api/store/inventory/adjustments').set(bearer(token)).send({ product_id: product.id, delta: 2, reason: 'restock' });
    const all = await api().get('/api/store/inventory').set(bearer(token));
    assert.equal(all.body.total, 2);
    assert.equal(all.body.items[0].product_name, product.name);
    const filtered = await api().get(`/api/store/inventory?product_id=${product.id}`).set(bearer(token));
    assert.equal(filtered.body.total, 2);
    const other = await newStore();
    const theirs = await api().get('/api/store/inventory').set(bearer(other.token));
    assert.equal(theirs.body.total, 0);
    assert.equal((await api().post('/api/store/inventory/adjustments').set(bearer(other.token)).send({ product_id: product.id, delta: 1, reason: 'restock' })).status, 404);
  });
});

describe('Dashboard (Batch 2)', () => {
  test('today sales, count and profit are real and voided sales are excluded', async () => {
    const { token } = await newStore();
    const product = await createProduct(token, { cost: 10, price: 30, stock: 20 });
    await api().post('/api/store/sales').set(bearer(token)).send({ items: [{ product_id: product.id, quantity: 2 }], payment_method: 'cash', amount_tendered: 100 });
    const voided = await api().post('/api/store/sales').set(bearer(token)).send({ items: [{ product_id: product.id, quantity: 1 }], payment_method: 'gcash' });
    await api().post(`/api/store/sales/${voided.body.sale.id}/void`).set(bearer(token)).send({ reason: 'Customer changed mind' });
    const dashboard = await api().get('/api/store/dashboard').set(bearer(token));
    assert.equal(dashboard.status, 200);
    assert.equal(dashboard.body.today_sales_total, '60.00');
    assert.equal(dashboard.body.today_sales_count, 1);
    assert.equal(dashboard.body.today_profit, '40.00');
    assert.equal(dashboard.body.product_count, 1);
    assert.equal(dashboard.body.products_available, true);
    assert.equal(dashboard.body.recent_sales.length, 2);
    assert.equal(dashboard.body.recent_sales[0].status, 'voided');
  });

  test('low, out-of-stock, near-expiry and expired counts are real', async () => {
    const { token } = await newStore();
    const today = await manilaToday();
    await createProduct(token, { name: 'Low', stock: 2, low_stock_level: 5 });
    await createProduct(token, { name: 'Out', stock: 0, low_stock_level: 5 });
    await createProduct(token, { name: 'Near', stock: 5, expiry_date: offsetDate(today, 10) });
    await createProduct(token, { name: 'Far', stock: 5, expiry_date: offsetDate(today, 31) });
    await createProduct(token, { name: 'Old', stock: 5, expiry_date: offsetDate(today, -1) });
    await createProduct(token, { name: 'Edge', stock: 5, expiry_date: offsetDate(today, 30) });
    const dashboard = await api().get('/api/store/dashboard').set(bearer(token));
    assert.equal(dashboard.body.low_stock_count, 2);
    assert.equal(dashboard.body.out_of_stock_count, 1);
    assert.equal(dashboard.body.near_expiry_count, 2);
    assert.equal(dashboard.body.expired_count, 1);
    assert.equal(dashboard.body.product_count, 6);
  });

  test('best sellers cover the last 30 days ordered by quantity, with recent sales latest first', async () => {
    const { token } = await newStore();
    const top = await createProduct(token, { name: 'Top Seller', price: 10, stock: 50 });
    const second = await createProduct(token, { name: 'Second', price: 10, stock: 50 });
    await api().post('/api/store/sales').set(bearer(token)).send({ items: [{ product_id: top.id, quantity: 5 }], payment_method: 'gcash' });
    await api().post('/api/store/sales').set(bearer(token)).send({ items: [{ product_id: second.id, quantity: 2 }], payment_method: 'gcash' });
    await api().post('/api/store/sales').set(bearer(token)).send({ items: [{ product_id: top.id, quantity: 1 }], payment_method: 'cash', amount_tendered: 10 });
    const dashboard = await api().get('/api/store/dashboard').set(bearer(token));
    assert.equal(dashboard.body.best_sellers.length, 2);
    assert.equal(dashboard.body.best_sellers[0].name, 'Top Seller');
    assert.equal(dashboard.body.best_sellers[0].quantity, 6);
    assert.equal(dashboard.body.best_sellers[0].amount, '60.00');
    assert.equal(dashboard.body.best_sellers[1].quantity, 2);
    assert.equal(dashboard.body.recent_sales.length, 3);
    assert.equal(dashboard.body.today_sales_count, 3);
  });

  test('a fresh store has zero counts and products_available is false', async () => {
    const { token } = await newStore();
    const dashboard = await api().get('/api/store/dashboard').set(bearer(token));
    assert.equal(dashboard.body.product_count, 0);
    assert.equal(dashboard.body.products_available, false);
    assert.equal(dashboard.body.today_sales_total, '0.00');
    assert.equal(dashboard.body.today_profit, '0.00');
    assert.equal(dashboard.body.low_stock_count, 0);
    assert.equal(dashboard.body.out_of_stock_count, 0);
    assert.equal(dashboard.body.near_expiry_count, 0);
    assert.equal(dashboard.body.expired_count, 0);
    assert.deepEqual(dashboard.body.best_sellers, []);
    assert.deepEqual(dashboard.body.recent_sales, []);
  });

  test('dashboard keeps the Batch 1 subscription, invoice and announcement fields', async () => {
    const { token } = await newStore();
    const dashboard = await api().get('/api/store/dashboard').set(bearer(token));
    assert.ok('store' in dashboard.body);
    assert.ok('subscription' in dashboard.body);
    assert.ok('next_invoice' in dashboard.body);
    assert.ok('announcements' in dashboard.body);
    assert.equal(dashboard.body.subscription, null);
  });
});
