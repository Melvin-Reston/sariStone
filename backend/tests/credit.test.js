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
      store_name: `Credit Store ${uniq}`,
      owner_name: 'Credit Owner',
      email: `credit-${uniq}@test.local`,
      mobile: '09171234567',
      address: '',
      username: `creditstore${uniq}`,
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

async function createCustomer(token, overrides = {}) {
  uniq += 1;
  const response = await api()
    .post('/api/store/customers')
    .set(bearer(token))
    .send({ name: `Customer ${uniq}`, mobile: '09171234567', note: '', ...overrides });
  assert.equal(response.status, 201, JSON.stringify(response.body));
  return response.body.customer;
}

async function createSupplier(token, overrides = {}) {
  uniq += 1;
  const response = await api()
    .post('/api/store/suppliers')
    .set(bearer(token))
    .send({ name: `Supplier ${uniq}`, contact: '09171234567', address: '', note: '', ...overrides });
  assert.equal(response.status, 201, JSON.stringify(response.body));
  return response.body.supplier;
}

async function movementsFor(storeId, productId) {
  const result = await pool.query('SELECT * FROM stock_movements WHERE store_id = $1 AND product_id = $2 ORDER BY id', [storeId, productId]);
  return result.rows;
}

describe('Customers', () => {
  test('create returns the customer with a zero balance', async () => {
    const { token } = await newStore();
    const customer = await createCustomer(token, { name: 'Maria Santos' });
    assert.equal(customer.name, 'Maria Santos');
    assert.equal(customer.balance, '0.00');
    assert.equal(customer.is_active, true);
  });

  test('create refuses an empty name', async () => {
    const { token } = await newStore();
    const response = await api().post('/api/store/customers').set(bearer(token)).send({ name: '' });
    assert.equal(response.status, 400);
  });

  test('list hides inactive customers unless asked', async () => {
    const { token } = await newStore();
    const used = await createCustomer(token, { name: 'Used One' });
    const fresh = await createCustomer(token, { name: 'Fresh One' });
    // Deactivate the used one by deleting it after a sale is tested below;
    // here deactivate via a sale then delete, then check the lists.
    const product = await createProduct(token);
    const sale = await api().post('/api/store/sales').set(bearer(token)).send({
      items: [{ product_id: product.id, quantity: 1 }],
      payment_method: 'utang',
      customer_id: used.id,
    });
    assert.equal(sale.status, 201, JSON.stringify(sale.body));
    const deleted = await api().delete(`/api/store/customers/${used.id}`).set(bearer(token));
    assert.equal(deleted.body.deactivated, true);
    const hidden = await api().get('/api/store/customers').set(bearer(token));
    assert.deepEqual(hidden.body.items.map((item) => item.name), ['Fresh One']);
    const shown = await api().get('/api/store/customers?include_inactive=true').set(bearer(token));
    assert.equal(shown.body.total, 2);
    assert.equal(fresh.name, 'Fresh One');
  });

  test('update edits name and note', async () => {
    const { token } = await newStore();
    const customer = await createCustomer(token);
    const response = await api().patch(`/api/store/customers/${customer.id}`).set(bearer(token)).send({ name: 'Renamed', note: 'Good payer' });
    assert.equal(response.status, 200, JSON.stringify(response.body));
    assert.equal(response.body.customer.name, 'Renamed');
    assert.equal(response.body.customer.note, 'Good payer');
  });

  test('delete removes a never-used customer', async () => {
    const { token } = await newStore();
    const customer = await createCustomer(token);
    const response = await api().delete(`/api/store/customers/${customer.id}`).set(bearer(token));
    assert.equal(response.status, 200);
    assert.equal(response.body.message, 'Customer deleted.');
    const gone = await api().get(`/api/store/customers/${customer.id}`).set(bearer(token));
    assert.equal(gone.status, 404);
  });

  test('a customer from another store is 404', async () => {
    const first = await newStore();
    const second = await newStore();
    const customer = await createCustomer(first.token);
    for (const [method, url] of [['get', `/api/store/customers/${customer.id}`], ['patch', `/api/store/customers/${customer.id}`], ['delete', `/api/store/customers/${customer.id}`]]) {
      const response = await api()[method](url).set(bearer(second.token)).send({ name: 'X' });
      assert.equal(response.status, 404, `${method} ${url} -> ${response.status}`);
    }
    const payment = await api().post(`/api/store/customers/${customer.id}/payments`).set(bearer(second.token)).send({ amount: 10, payment_method: 'cash' });
    assert.equal(payment.status, 404);
  });

  test('detail returns an empty ledger for a new customer', async () => {
    const { token } = await newStore();
    const customer = await createCustomer(token);
    const response = await api().get(`/api/store/customers/${customer.id}`).set(bearer(token));
    assert.equal(response.status, 200);
    assert.equal(response.body.customer.balance, '0.00');
    assert.deepEqual(response.body.ledger, []);
  });
});

describe('Utang sales and payments', () => {
  test('an utang sale needs a customer', async () => {
    const { token } = await newStore();
    const product = await createProduct(token);
    const response = await api().post('/api/store/sales').set(bearer(token)).send({
      items: [{ product_id: product.id, quantity: 1 }],
      payment_method: 'utang',
    });
    assert.equal(response.status, 400);
    assert.match(response.body.message, /customer/i);
  });

  test('a non-utang sale refuses a customer', async () => {
    const { token } = await newStore();
    const product = await createProduct(token);
    const customer = await createCustomer(token);
    const response = await api().post('/api/store/sales').set(bearer(token)).send({
      items: [{ product_id: product.id, quantity: 1 }],
      payment_method: 'cash',
      amount_tendered: 15,
      customer_id: customer.id,
    });
    assert.equal(response.status, 400);
  });

  test('an utang sale refuses an unknown customer', async () => {
    const { token } = await newStore();
    const product = await createProduct(token);
    const response = await api().post('/api/store/sales').set(bearer(token)).send({
      items: [{ product_id: product.id, quantity: 1 }],
      payment_method: 'utang',
      customer_id: 999999,
    });
    assert.equal(response.status, 404);
  });

  test('an utang sale refuses a customer from another store', async () => {
    const first = await newStore();
    const second = await newStore();
    const customer = await createCustomer(first.token);
    const product = await createProduct(second.token);
    const response = await api().post('/api/store/sales').set(bearer(second.token)).send({
      items: [{ product_id: product.id, quantity: 1 }],
      payment_method: 'utang',
      customer_id: customer.id,
    });
    assert.equal(response.status, 404);
  });

  test('an utang sale decrements stock and sets the balance', async () => {
    const { store, token } = await newStore();
    const product = await createProduct(token, { stock: 5 });
    const customer = await createCustomer(token);
    const sale = await api().post('/api/store/sales').set(bearer(token)).send({
      items: [{ product_id: product.id, quantity: 2 }],
      payment_method: 'utang',
      customer_id: customer.id,
    });
    assert.equal(sale.status, 201, JSON.stringify(sale.body));
    assert.equal(sale.body.sale.total, '30.00');
    assert.equal(sale.body.sale.amount_tendered, null);
    assert.equal(sale.body.sale.change_due, '0.00');
    assert.equal(sale.body.sale.customer_id, customer.id);
    const after = await api().get(`/api/store/products/${product.id}`).set(bearer(token));
    assert.equal(after.body.product.stock, 3);
    const detail = await api().get(`/api/store/customers/${customer.id}`).set(bearer(token));
    assert.equal(detail.body.customer.balance, '30.00');
    const summary = await api().get('/api/store/utang').set(bearer(token));
    assert.equal(summary.body.total_owed, '30.00');
    assert.equal(summary.body.customer_count, 1);
    assert.equal(summary.body.customers[0].name, customer.name);
    assert.equal(store.id > 0, true);
  });

  test('an utang sale refuses insufficient stock', async () => {
    const { token } = await newStore();
    const product = await createProduct(token, { stock: 1 });
    const customer = await createCustomer(token);
    const response = await api().post('/api/store/sales').set(bearer(token)).send({
      items: [{ product_id: product.id, quantity: 2 }],
      payment_method: 'utang',
      customer_id: customer.id,
    });
    assert.equal(response.status, 400);
    assert.match(response.body.message, /only 1/);
  });

  test('a partial payment lowers the balance and appears in the ledger', async () => {
    const { token } = await newStore();
    const product = await createProduct(token);
    const customer = await createCustomer(token);
    await api().post('/api/store/sales').set(bearer(token)).send({
      items: [{ product_id: product.id, quantity: 2 }],
      payment_method: 'utang',
      customer_id: customer.id,
    });
    const payment = await api().post(`/api/store/customers/${customer.id}/payments`).set(bearer(token)).send({
      amount: 10, payment_method: 'gcash', note: 'Part paid',
    });
    assert.equal(payment.status, 201, JSON.stringify(payment.body));
    assert.equal(payment.body.payment.amount, '10.00');
    const detail = await api().get(`/api/store/customers/${customer.id}`).set(bearer(token));
    assert.equal(detail.body.customer.balance, '20.00');
    assert.equal(detail.body.ledger.length, 2);
    assert.equal(detail.body.ledger[0].kind, 'sale');
    assert.equal(detail.body.ledger[0].balance_after, '30.00');
    assert.equal(detail.body.ledger[1].kind, 'payment');
    assert.equal(detail.body.ledger[1].balance_after, '20.00');
  });

  test('a full payment clears the balance and the utang totals', async () => {
    const { token } = await newStore();
    const product = await createProduct(token);
    const customer = await createCustomer(token);
    await api().post('/api/store/sales').set(bearer(token)).send({
      items: [{ product_id: product.id, quantity: 1 }],
      payment_method: 'utang',
      customer_id: customer.id,
    });
    const payment = await api().post(`/api/store/customers/${customer.id}/payments`).set(bearer(token)).send({
      amount: 15, payment_method: 'cash',
    });
    assert.equal(payment.status, 201);
    const summary = await api().get('/api/store/utang').set(bearer(token));
    assert.equal(summary.body.total_owed, '0.00');
    assert.equal(summary.body.customer_count, 0);
    assert.deepEqual(summary.body.customers, []);
  });

  test('a payment larger than the balance is refused', async () => {
    const { token } = await newStore();
    const product = await createProduct(token);
    const customer = await createCustomer(token);
    await api().post('/api/store/sales').set(bearer(token)).send({
      items: [{ product_id: product.id, quantity: 1 }],
      payment_method: 'utang',
      customer_id: customer.id,
    });
    const response = await api().post(`/api/store/customers/${customer.id}/payments`).set(bearer(token)).send({
      amount: 15.01, payment_method: 'cash',
    });
    assert.equal(response.status, 400);
    assert.match(response.body.message, /more than the balance/);
    const detail = await api().get(`/api/store/customers/${customer.id}`).set(bearer(token));
    assert.equal(detail.body.customer.balance, '15.00');
  });

  test('a payment refuses a zero amount and a bad method', async () => {
    const { token } = await newStore();
    const customer = await createCustomer(token);
    const zero = await api().post(`/api/store/customers/${customer.id}/payments`).set(bearer(token)).send({ amount: 0, payment_method: 'cash' });
    assert.equal(zero.status, 400);
    const badMethod = await api().post(`/api/store/customers/${customer.id}/payments`).set(bearer(token)).send({ amount: 10, payment_method: 'utang' });
    assert.equal(badMethod.status, 400);
  });

  test('a voided utang sale no longer counts in the balance', async () => {
    const { token } = await newStore();
    const product = await createProduct(token);
    const customer = await createCustomer(token);
    const sale = await api().post('/api/store/sales').set(bearer(token)).send({
      items: [{ product_id: product.id, quantity: 1 }],
      payment_method: 'utang',
      customer_id: customer.id,
    });
    const voided = await api().post(`/api/store/sales/${sale.body.sale.id}/void`).set(bearer(token)).send({ reason: 'Wrong customer' });
    assert.equal(voided.status, 200);
    const detail = await api().get(`/api/store/customers/${customer.id}`).set(bearer(token));
    assert.equal(detail.body.customer.balance, '0.00');
  });

  test('a payment to an inactive customer is refused', async () => {
    const { token } = await newStore();
    const product = await createProduct(token);
    const customer = await createCustomer(token);
    await api().post('/api/store/sales').set(bearer(token)).send({
      items: [{ product_id: product.id, quantity: 1 }],
      payment_method: 'utang',
      customer_id: customer.id,
    });
    await api().delete(`/api/store/customers/${customer.id}`).set(bearer(token));
    const response = await api().post(`/api/store/customers/${customer.id}/payments`).set(bearer(token)).send({ amount: 5, payment_method: 'cash' });
    assert.equal(response.status, 404);
  });
});

describe('Suppliers and purchases', () => {
  test('create and list suppliers', async () => {
    const { token } = await newStore();
    const supplier = await createSupplier(token, { name: 'Puregold Supplier' });
    assert.equal(supplier.name, 'Puregold Supplier');
    assert.equal(supplier.is_active, true);
    const list = await api().get('/api/store/suppliers').set(bearer(token));
    assert.equal(list.body.total, 1);
    const search = await api().get('/api/store/suppliers?search=puregold').set(bearer(token));
    assert.equal(search.body.total, 1);
  });

  test('delete removes a never-used supplier', async () => {
    const { token } = await newStore();
    const supplier = await createSupplier(token);
    const response = await api().delete(`/api/store/suppliers/${supplier.id}`).set(bearer(token));
    assert.equal(response.body.message, 'Supplier deleted.');
    const gone = await api().get(`/api/store/suppliers/${supplier.id}`).set(bearer(token));
    assert.equal(gone.status, 404);
  });

  test('a supplier from another store is 404', async () => {
    const first = await newStore();
    const second = await newStore();
    const supplier = await createSupplier(first.token);
    const response = await api().get(`/api/store/suppliers/${supplier.id}`).set(bearer(second.token));
    assert.equal(response.status, 404);
  });

  test('a restock purchase raises stock, updates cost and writes a movement', async () => {
    const { store, token } = await newStore();
    const product = await createProduct(token, { stock: 3, cost: 10 });
    const supplier = await createSupplier(token);
    const purchase = await api().post('/api/store/purchases').set(bearer(token)).send({
      supplier_id: supplier.id,
      note: 'Weekly restock',
      items: [{ product_id: product.id, quantity: 7, unit_cost: 12 }],
    });
    assert.equal(purchase.status, 201, JSON.stringify(purchase.body));
    assert.equal(purchase.body.purchase.total, '84.00');
    assert.equal(purchase.body.purchase.items[0].line_total, '84.00');
    const after = await api().get(`/api/store/products/${product.id}`).set(bearer(token));
    assert.equal(after.body.product.stock, 10);
    assert.equal(after.body.product.cost, '12.00');
    const movements = await movementsFor(store.id, product.id);
    const restock = movements.find((movement) => movement.reason === 'restock');
    assert.ok(restock);
    assert.equal(restock.change, 7);
    assert.equal(restock.stock_after, 10);
  });

  test('a purchase without a supplier works and its total is computed', async () => {
    const { token } = await newStore();
    const first = await createProduct(token, { stock: 0, cost: 5, price: 9 });
    const second = await createProduct(token, { stock: 0, cost: 20, price: 30 });
    const purchase = await api().post('/api/store/purchases').set(bearer(token)).send({
      items: [
        { product_id: first.id, quantity: 2, unit_cost: 6 },
        { product_id: second.id, quantity: 3, unit_cost: 18 },
      ],
    });
    assert.equal(purchase.status, 201, JSON.stringify(purchase.body));
    assert.equal(purchase.body.purchase.total, '66.00');
    assert.equal(purchase.body.purchase.supplier_id, null);
    const detail = await api().get(`/api/store/purchases/${purchase.body.purchase.id}`).set(bearer(token));
    assert.equal(detail.body.purchase.items.length, 2);
    const list = await api().get('/api/store/purchases').set(bearer(token));
    assert.equal(list.body.total, 1);
  });

  test('a purchase refuses empty items and non-positive quantities', async () => {
    const { token } = await newStore();
    const product = await createProduct(token);
    const empty = await api().post('/api/store/purchases').set(bearer(token)).send({ items: [] });
    assert.equal(empty.status, 400);
    const zero = await api().post('/api/store/purchases').set(bearer(token)).send({
      items: [{ product_id: product.id, quantity: 0, unit_cost: 5 }],
    });
    assert.equal(zero.status, 400);
    const negativeCost = await api().post('/api/store/purchases').set(bearer(token)).send({
      items: [{ product_id: product.id, quantity: 1, unit_cost: -1 }],
    });
    assert.equal(negativeCost.status, 400);
  });

  test('a purchase refuses an unknown product and an unknown supplier', async () => {
    const { token } = await newStore();
    const badProduct = await api().post('/api/store/purchases').set(bearer(token)).send({
      items: [{ product_id: 999999, quantity: 1, unit_cost: 5 }],
    });
    assert.equal(badProduct.status, 404);
    const product = await createProduct(token);
    const badSupplier = await api().post('/api/store/purchases').set(bearer(token)).send({
      supplier_id: 999999,
      items: [{ product_id: product.id, quantity: 1, unit_cost: 5 }],
    });
    assert.equal(badSupplier.status, 404);
  });

  test('a used supplier is deactivated instead of deleted, with purchase history', async () => {
    const { token } = await newStore();
    const product = await createProduct(token, { stock: 0 });
    const supplier = await createSupplier(token);
    await api().post('/api/store/purchases').set(bearer(token)).send({
      supplier_id: supplier.id,
      items: [{ product_id: product.id, quantity: 4, unit_cost: 8 }],
    });
    const deleted = await api().delete(`/api/store/suppliers/${supplier.id}`).set(bearer(token));
    assert.equal(deleted.body.deactivated, true);
    const detail = await api().get(`/api/store/suppliers/${supplier.id}?include_inactive=true`).set(bearer(token));
    // Detail does not need the flag: it still returns the supplier and history.
    assert.equal(detail.status, 200);
    assert.equal(detail.body.purchases.length, 1);
    assert.equal(detail.body.purchases[0].total, '32.00');
    const hidden = await api().get('/api/store/suppliers').set(bearer(token));
    assert.equal(hidden.body.total, 0);
  });
});
