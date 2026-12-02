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
      store_name: `Report Store ${uniq}`,
      owner_name: 'Report Owner',
      email: `report-${uniq}@test.local`,
      mobile: '09171234567',
      address: '',
      username: `reportstore${uniq}`,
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

async function makeSale(token, product, quantity, method = 'cash') {
  const body = {
    items: [{ product_id: product.id, quantity }],
    payment_method: method,
  };
  if (method === 'cash') body.amount_tendered = 1000;
  const response = await api().post('/api/store/sales').set(bearer(token)).send(body);
  assert.equal(response.status, 201, JSON.stringify(response.body));
  return response.body.sale;
}

async function createExpense(token, overrides = {}) {
  const today = await manilaToday();
  const response = await api()
    .post('/api/store/expenses')
    .set(bearer(token))
    .send({ category: 'Rent', amount: 50, expense_date: today, note: '', ...overrides });
  assert.equal(response.status, 201, JSON.stringify(response.body));
  return response.body.expense;
}

describe('Expenses', () => {
  test('create and list expenses with a month total', async () => {
    const { token } = await newStore();
    const today = await manilaToday();
    const expense = await createExpense(token, { category: 'Electricity', amount: 120 });
    assert.equal(expense.category, 'Electricity');
    assert.equal(expense.amount, '120.00');
    assert.equal(expense.expense_date, today);
    const list = await api().get('/api/store/expenses').set(bearer(token));
    assert.equal(list.body.total, 1);
    assert.equal(list.body.month_total, '120.00');
    assert.equal(list.body.filtered_total, '120.00');
    assert.deepEqual(list.body.categories, ['Electricity']);
  });

  test('list filters by category and date range', async () => {
    const { token } = await newStore();
    const today = await manilaToday();
    await createExpense(token, { category: 'Rent', amount: 100, expense_date: today });
    await createExpense(token, { category: 'Supplies', amount: 25, expense_date: '2026-01-05' });
    const byCategory = await api().get('/api/store/expenses?category=rent').set(bearer(token));
    assert.equal(byCategory.body.total, 1);
    assert.equal(byCategory.body.filtered_total, '100.00');
    const byDate = await api().get('/api/store/expenses?from=2026-01-01&to=2026-01-31').set(bearer(token));
    assert.equal(byDate.body.total, 1);
    assert.equal(byDate.body.items[0].category, 'Supplies');
  });

  test('update and delete an expense', async () => {
    const { token } = await newStore();
    const expense = await createExpense(token, { amount: 40 });
    const updated = await api().patch(`/api/store/expenses/${expense.id}`).set(bearer(token)).send({ amount: 55, note: 'Updated' });
    assert.equal(updated.status, 200, JSON.stringify(updated.body));
    assert.equal(updated.body.expense.amount, '55.00');
    const deleted = await api().delete(`/api/store/expenses/${expense.id}`).set(bearer(token));
    assert.equal(deleted.status, 200);
    const list = await api().get('/api/store/expenses').set(bearer(token));
    assert.equal(list.body.total, 0);
  });

  test('an expense from another store is 404', async () => {
    const first = await newStore();
    const second = await newStore();
    const expense = await createExpense(first.token);
    for (const [method, url] of [['patch', `/api/store/expenses/${expense.id}`], ['delete', `/api/store/expenses/${expense.id}`]]) {
      const response = await api()[method](url).set(bearer(second.token)).send({ amount: 1 });
      assert.equal(response.status, 404, `${method} -> ${response.status}`);
    }
  });

  test('create refuses a zero amount, an empty category and a bad date', async () => {
    const { token } = await newStore();
    const today = await manilaToday();
    const zero = await api().post('/api/store/expenses').set(bearer(token)).send({ category: 'Rent', amount: 0, expense_date: today });
    assert.equal(zero.status, 400);
    const empty = await api().post('/api/store/expenses').set(bearer(token)).send({ category: '', amount: 10, expense_date: today });
    assert.equal(empty.status, 400);
    const badDate = await api().post('/api/store/expenses').set(bearer(token)).send({ category: 'Rent', amount: 10, expense_date: '2026-02-31' });
    assert.equal(badDate.status, 400);
  });
});

describe('Reports', () => {
  test('summary profit is sales profit minus expenses', async () => {
    const { token } = await newStore();
    const product = await createProduct(token, { cost: 10, price: 15, stock: 10 });
    await makeSale(token, product, 2); // profit (15-10)*2 = 10, sales 30
    await createExpense(token, { amount: 4 });
    const summary = await api().get('/api/store/reports/summary').set(bearer(token));
    assert.equal(summary.status, 200, JSON.stringify(summary.body));
    assert.equal(summary.body.sales_total, '30.00');
    assert.equal(summary.body.sales_count, 1);
    assert.equal(summary.body.sales_profit, '10.00');
    assert.equal(summary.body.expenses_total, '4.00');
    assert.equal(summary.body.profit, '6.00');
  });

  test('summary daily_sales covers the range, zero-fills empty days, and excludes voided sales', async () => {
    const { token } = await newStore();
    const today = await manilaToday();
    const product = await createProduct(token, { cost: 10, price: 15, stock: 10 });
    await makeSale(token, product, 2); // 30.00 today
    const summary = await api().get(`/api/store/reports/summary?from=${today}&to=${today}`).set(bearer(token));
    assert.equal(summary.status, 200, JSON.stringify(summary.body));
    assert.deepEqual(summary.body.daily_sales, [{ date: today, total: '30.00' }]);
    const voided = await makeSale(token, product, 1);
    await api().post(`/api/store/sales/${voided.id}/void`).set(bearer(token)).send({ reason: 'Wrong items' });
    const afterVoid = await api().get(`/api/store/reports/summary?from=${today}&to=${today}`).set(bearer(token));
    assert.equal(afterVoid.body.sales_total, '30.00');
    assert.deepEqual(afterVoid.body.daily_sales, [{ date: today, total: '30.00' }]);
  });

  test('summary with a date range only counts that range', async () => {
    const { token } = await newStore();
    const product = await createProduct(token);
    await makeSale(token, product, 1);
    const empty = await api().get('/api/store/reports/summary?from=2020-01-01&to=2020-01-31').set(bearer(token));
    assert.equal(empty.body.sales_total, '0.00');
    assert.equal(empty.body.sales_count, 0);
    assert.equal(empty.body.profit, '0.00');
    const bad = await api().get('/api/store/reports/summary?from=not-a-date').set(bearer(token));
    assert.equal(bad.status, 400);
  });

  test('voided sales are excluded from the summary and the sales report', async () => {
    const { token } = await newStore();
    const product = await createProduct(token, { cost: 10, price: 15, stock: 10 });
    const sale = await makeSale(token, product, 2);
    const voided = await api().post(`/api/store/sales/${sale.id}/void`).set(bearer(token)).send({ reason: 'Wrong items' });
    assert.equal(voided.status, 200);
    const summary = await api().get('/api/store/reports/summary').set(bearer(token));
    assert.equal(summary.body.sales_total, '0.00');
    assert.equal(summary.body.sales_profit, '0.00');
    const sales = await api().get('/api/store/reports/sales').set(bearer(token));
    assert.equal(sales.body.items.length, 0);
    assert.equal(sales.body.summary.sales_total, '0.00');
  });

  test('summary lists best sellers, low stock and utang owed', async () => {
    const { token } = await newStore();
    const best = await createProduct(token, { name: 'Best Product', stock: 20 });
    const low = await createProduct(token, { name: 'Low Product', stock: 1, low_stock_level: 5 });
    await makeSale(token, best, 3);
    const customerResponse = await api().post('/api/store/customers').set(bearer(token)).send({ name: 'Utang Customer' });
    const customer = customerResponse.body.customer;
    await api().post('/api/store/sales').set(bearer(token)).send({
      items: [{ product_id: low.id, quantity: 1 }],
      payment_method: 'utang',
      customer_id: customer.id,
    });
    const summary = await api().get('/api/store/reports/summary').set(bearer(token));
    assert.equal(summary.body.best_sellers.length, 2);
    assert.equal(summary.body.best_sellers[0].name, 'Best Product');
    assert.equal(summary.body.best_sellers[0].quantity, 3);
    assert.equal(summary.body.low_stock.length, 1);
    assert.equal(summary.body.low_stock[0].name, 'Low Product');
    assert.equal(summary.body.utang_total_owed, '15.00');
  });

  test('sales CSV contains rows and excludes voided sales', async () => {
    const { token } = await newStore();
    const product = await createProduct(token);
    const sale = await makeSale(token, product, 1);
    await api().post(`/api/store/sales/${sale.id}/void`).set(bearer(token)).send({ reason: 'Mistake here' });
    await makeSale(token, product, 2);
    const response = await api().get('/api/store/reports/sales?format=csv').set(bearer(token));
    assert.equal(response.status, 200);
    assert.match(response.headers['content-type'], /text\/csv/);
    assert.match(response.text, /Date,Sale,Payment,Customer,Items,Total/);
    assert.match(response.text, /30\.00/);
    assert.doesNotMatch(response.text, /15\.00/);
  });

  test('utang CSV lists customers who owe', async () => {
    const { token } = await newStore();
    const product = await createProduct(token);
    const customerResponse = await api().post('/api/store/customers').set(bearer(token)).send({ name: 'Owing Customer', mobile: '09170000000' });
    await api().post('/api/store/sales').set(bearer(token)).send({
      items: [{ product_id: product.id, quantity: 2 }],
      payment_method: 'utang',
      customer_id: customerResponse.body.customer.id,
    });
    const response = await api().get('/api/store/reports/utang?format=csv').set(bearer(token));
    assert.equal(response.status, 200);
    assert.match(response.text, /Customer,Mobile,Balance/);
    assert.match(response.text, /Owing Customer/);
    assert.match(response.text, /30\.00/);
    const json = await api().get('/api/store/reports/utang').set(bearer(token));
    assert.equal(json.body.total_owed, '30.00');
    assert.equal(json.body.customer_count, 1);
  });

  test('stock CSV lists products with stock values', async () => {
    const { token } = await newStore();
    await createProduct(token, { name: 'Stock Product', cost: 10, stock: 4, price: 15 });
    const response = await api().get('/api/store/reports/stock?format=csv').set(bearer(token));
    assert.equal(response.status, 200);
    assert.match(response.text, /Product,Category,Stock,Unit,Cost/);
    assert.match(response.text, /Stock Product/);
    assert.match(response.text, /40\.00/);
    const json = await api().get('/api/store/reports/stock').set(bearer(token));
    assert.equal(json.body.summary.product_count, 1);
    assert.equal(json.body.summary.stock_value, '40.00');
  });

  test('reports from another store see nothing', async () => {
    const first = await newStore();
    const second = await newStore();
    const product = await createProduct(first.token);
    await makeSale(first.token, product, 1);
    const summary = await api().get('/api/store/reports/summary').set(bearer(second.token));
    assert.equal(summary.body.sales_total, '0.00');
    assert.equal(summary.body.sales_count, 0);
  });
});

describe('Store settings and dashboard', () => {
  test('receipt header and default low-stock level are saved on the store', async () => {
    const { token } = await newStore();
    const today = await manilaToday();
    void today;
    const updated = await api()
      .patch('/api/store/me')
      .set(bearer(token))
      .send({
        store_name: 'Settings Store',
        owner_name: 'Settings Owner',
        email: 'settings-owner@test.local',
        mobile: '09171234567',
        address: '',
        receipt_header: 'Thank you for shopping!',
        default_low_stock_level: 4,
      });
    assert.equal(updated.status, 200, JSON.stringify(updated.body));
    assert.equal(updated.body.store.receipt_header, 'Thank you for shopping!');
    assert.equal(updated.body.store.default_low_stock_level, 4);
    const me = await api().get('/api/store/me').set(bearer(token));
    assert.equal(me.body.store.receipt_header, 'Thank you for shopping!');
    assert.equal(me.body.store.default_low_stock_level, 4);
  });

  test('a new product without a level inherits the store default, an explicit level wins', async () => {
    const { token } = await newStore();
    const me = await api().get('/api/store/me').set(bearer(token));
    await api()
      .patch('/api/store/me')
      .set(bearer(token))
      .send({
        store_name: me.body.store.store_name,
        owner_name: me.body.store.owner_name,
        email: me.body.store.email,
        mobile: me.body.store.mobile,
        address: me.body.store.address,
        default_low_stock_level: 6,
      });
    const inherited = await createProduct(token, { name: 'Inherited Level' });
    // createProduct helper sends low_stock_level 2 by default; use a direct call without it.
    void inherited;
    const direct = await api().post('/api/store/products').set(bearer(token)).send({
      name: 'No Level Named', cost: 5, price: 9, stock: 10, unit: 'pc',
    });
    assert.equal(direct.status, 201, JSON.stringify(direct.body));
    assert.equal(direct.body.product.low_stock_level, 6);
    const explicit = await api().post('/api/store/products').set(bearer(token)).send({
      name: 'Explicit Level', cost: 5, price: 9, stock: 10, unit: 'pc', low_stock_level: 1,
    });
    assert.equal(explicit.body.product.low_stock_level, 1);
  });

  test('the receipt header appears in the sale detail response', async () => {
    const { token } = await newStore();
    const me = await api().get('/api/store/me').set(bearer(token));
    await api()
      .patch('/api/store/me')
      .set(bearer(token))
      .send({
        store_name: me.body.store.store_name,
        owner_name: me.body.store.owner_name,
        email: me.body.store.email,
        mobile: me.body.store.mobile,
        address: me.body.store.address,
        receipt_header: 'Visit us again!',
      });
    const product = await createProduct(token);
    const sale = await makeSale(token, product, 1);
    const detail = await api().get(`/api/store/sales/${sale.id}`).set(bearer(token));
    assert.equal(detail.body.sale.receipt_header, 'Visit us again!');
  });

  test('dashboard shows utang owed and this-month profit', async () => {
    const { token } = await newStore();
    const product = await createProduct(token, { cost: 10, price: 15, stock: 10 });
    await makeSale(token, product, 2); // profit 10
    await createExpense(token, { amount: 3 });
    const customerResponse = await api().post('/api/store/customers').set(bearer(token)).send({ name: 'Dashboard Owing' });
    await api().post('/api/store/sales').set(bearer(token)).send({
      items: [{ product_id: product.id, quantity: 1 }],
      payment_method: 'utang',
      customer_id: customerResponse.body.customer.id,
    });
    const dashboard = await api().get('/api/store/dashboard').set(bearer(token));
    assert.equal(dashboard.status, 200, JSON.stringify(dashboard.body));
    assert.equal(dashboard.body.total_owed, '15.00');
    assert.equal(dashboard.body.customers_owing, 1);
    // Month profit: sales profit (3 items x 5 = 15) minus expense 3 = 12.
    assert.equal(dashboard.body.month_profit, '12.00');
    // A partial payment lowers the dashboard's total owed, not just the ledger.
    const paid = await api().post(`/api/store/customers/${customerResponse.body.customer.id}/payments`).set(bearer(token)).send({ amount: 5, payment_method: 'cash' });
    assert.equal(paid.status, 201, JSON.stringify(paid.body));
    const afterPayment = await api().get('/api/store/dashboard').set(bearer(token));
    assert.equal(afterPayment.body.total_owed, '10.00');
    assert.equal(afterPayment.body.customers_owing, 1);
  });

  test('dashboard carries yesterday, prior-week and running-low figures from real data', async () => {
    const { token } = await newStore();
    // At/below its reorder level, and one out of stock with no level set:
    // both count once each in the running-low list and count.
    const low = await createProduct(token, { name: 'Running Low', stock: 2, low_stock_level: 5 });
    const out = await createProduct(token, { name: 'Out No Level', stock: 0, low_stock_level: 0 });
    const fine = await createProduct(token, { name: 'Fine Stock', stock: 20, low_stock_level: 5 });
    assert.ok(low.id && out.id && fine.id);
    await makeSale(token, fine, 2); // 30.00 today, nothing yesterday or earlier
    const dashboard = await api().get('/api/store/dashboard').set(bearer(token));
    assert.equal(dashboard.status, 200, JSON.stringify(dashboard.body));
    assert.equal(dashboard.body.yesterday_sales_total, '0.00');
    assert.equal(dashboard.body.prior_7_days_total, '0.00');
    assert.equal(dashboard.body.running_low_count, 2);
    assert.equal(dashboard.body.low_stock_products.length, 2);
    assert.equal(dashboard.body.low_stock_products[0].name, 'Out No Level');
    assert.equal(dashboard.body.low_stock_products[1].name, 'Running Low');
    assert.equal(dashboard.body.low_stock_products[1].low_stock_level, 5);
  });

  test('dashboard daily_sales covers the last 7 Manila days and excludes voided sales', async () => {
    const { token } = await newStore();
    const today = await manilaToday();
    const product = await createProduct(token, { cost: 10, price: 15, stock: 10 });
    const sale = await makeSale(token, product, 2); // 30.00 today
    const dashboard = await api().get('/api/store/dashboard').set(bearer(token));
    assert.equal(dashboard.status, 200, JSON.stringify(dashboard.body));
    assert.equal(dashboard.body.daily_sales.length, 7);
    assert.equal(dashboard.body.daily_sales[6].date, today);
    assert.equal(dashboard.body.daily_sales[6].total, '30.00');
    assert.ok(dashboard.body.daily_sales.every((day) => day.date <= today));
    assert.deepEqual(
      dashboard.body.daily_sales.map((day) => day.date),
      [...dashboard.body.daily_sales.map((day) => day.date)].sort()
    );
    // Voiding the sale takes today back to zero; the 7 days stay.
    await api().post(`/api/store/sales/${sale.id}/void`).set(bearer(token)).send({ reason: 'Wrong items' });
    const afterVoid = await api().get('/api/store/dashboard').set(bearer(token));
    assert.equal(afterVoid.body.daily_sales.length, 7);
    assert.equal(afterVoid.body.daily_sales[6].total, '0.00');
  });

  test('PATCH /me still refuses forbidden keys', async () => {
    const { token } = await newStore();
    const me = await api().get('/api/store/me').set(bearer(token));
    const response = await api()
      .patch('/api/store/me')
      .set(bearer(token))
      .send({
        store_name: me.body.store.store_name,
        owner_name: me.body.store.owner_name,
        email: me.body.store.email,
        mobile: me.body.store.mobile,
        address: me.body.store.address,
        username: 'newname',
      });
    assert.equal(response.status, 400);
  });
});
