// Run with: npm test — Batch 6: helpers, multiple stores, offline idempotency,
// plus barcode search and sale-detail receipt fields (Batch 5 backend).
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
      store_name: `Team Store ${uniq}`,
      owner_name: 'Team Owner',
      email: `team-${uniq}@test.local`,
      mobile: '09171234567',
      address: '',
      username: `teamstore${uniq}`,
      temporary_password: 'StorePass123',
      ...overrides,
    });
  assert.equal(response.status, 201, JSON.stringify(response.body));
  return response.body.store;
}

async function storeTokenFor(store, password = 'StorePass123') {
  const response = await api().post('/api/store-auth/login').send({ login: store.email, password });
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
    .send({ name: `Team Product ${uniq}`, category: 'Food', cost: 10, price: 15, stock: 10, unit: 'pc', low_stock_level: 2, ...overrides });
  assert.equal(response.status, 201, JSON.stringify(response.body));
  return response.body.product;
}

async function createHelper(token, overrides = {}) {
  uniq += 1;
  const response = await api()
    .post('/api/store/helpers')
    .set(bearer(token))
    .send({ full_name: `Helper ${uniq}`, username: `helper${uniq}`, temporary_password: 'HelperPass123', ...overrides });
  assert.equal(response.status, 201, JSON.stringify(response.body));
  return response.body.helper;
}

async function helperLogin(username, password = 'HelperPass123') {
  return api().post('/api/helper-auth/login').send({ username, password });
}

async function helperTokenFor(username, password = 'HelperPass123') {
  const response = await helperLogin(username, password);
  assert.equal(response.status, 200, JSON.stringify(response.body));
  return response.body.token;
}

describe('Helpers: management', () => {
  test('owner creates a helper; the response carries no password hash', async () => {
    const { token } = await newStore();
    const helper = await createHelper(token, { full_name: 'Ana Santos', username: 'ana' });
    assert.equal(helper.full_name, 'Ana Santos');
    assert.equal(helper.username, 'ana');
    assert.equal(helper.is_active, true);
    assert.equal(helper.must_change_password, true);
    assert.equal(helper.password_hash, undefined);
  });

  test('a weak temporary password is refused', async () => {
    const { token } = await newStore();
    const response = await api().post('/api/store/helpers').set(bearer(token)).send({ full_name: 'Weak', username: 'weakone', temporary_password: 'short' });
    assert.equal(response.status, 400, JSON.stringify(response.body));
  });

  test('a duplicate username in the same store is refused, case-insensitively', async () => {
    const { token } = await newStore();
    await createHelper(token, { username: 'ana' });
    const duplicate = await api().post('/api/store/helpers').set(bearer(token)).send({ full_name: 'Other Ana', username: 'ANA', temporary_password: 'HelperPass123' });
    assert.equal(duplicate.status, 409, JSON.stringify(duplicate.body));
    assert.match(duplicate.body.message, /username/i);
  });

  test('the same username in another store is fine', async () => {
    const first = await newStore();
    const second = await newStore();
    await createHelper(first.token, { username: 'shared' });
    const ok = await api().post('/api/store/helpers').set(bearer(second.token)).send({ full_name: 'Shared Two', username: 'shared', temporary_password: 'OtherPass123' });
    assert.equal(ok.status, 201, JSON.stringify(ok.body));
  });

  test('owner lists helpers store-scoped; another store sees none', async () => {
    const { token } = await newStore();
    await createHelper(token, { full_name: 'Listed Helper' });
    const list = await api().get('/api/store/helpers').set(bearer(token));
    assert.equal(list.status, 200);
    assert.equal(list.body.items.length, 1);
    assert.equal(list.body.items[0].full_name, 'Listed Helper');
    const other = await newStore();
    assert.deepEqual((await api().get('/api/store/helpers').set(bearer(other.token))).body.items, []);
  });

  test('helpers of another store are 404 for get, patch and reset', async () => {
    const { token } = await newStore();
    const helper = await createHelper(token);
    const other = await newStore();
    assert.equal((await api().get(`/api/store/helpers/${helper.id}`).set(bearer(other.token))).status, 404);
    assert.equal((await api().patch(`/api/store/helpers/${helper.id}`).set(bearer(other.token)).send({ is_active: false })).status, 404);
    assert.equal((await api().post(`/api/store/helpers/${helper.id}/reset-password`).set(bearer(other.token)).send({ temporary_password: 'NewPass123' })).status, 404);
  });

  test('helper login with the same username in two stores signs into the store whose password matches', async () => {
    const first = await newStore();
    const second = await newStore();
    await createHelper(first.token, { username: 'sharedlogin', temporary_password: 'FirstPass123' });
    await createHelper(second.token, { username: 'sharedlogin', temporary_password: 'SecondPass123' });
    const firstLogin = await helperLogin('sharedlogin', 'FirstPass123');
    assert.equal(firstLogin.status, 200, JSON.stringify(firstLogin.body));
    assert.equal(firstLogin.body.store.id, first.store.id);
    const secondLogin = await helperLogin('sharedlogin', 'SecondPass123');
    assert.equal(secondLogin.status, 200, JSON.stringify(secondLogin.body));
    assert.equal(secondLogin.body.store.id, second.store.id);
  });
});

describe('Helpers: sign-in and lockout', () => {
  test('helper login returns a helper token and the store', async () => {
    const { store, token } = await newStore();
    const helper = await createHelper(token, { username: 'loginhelper' });
    const response = await helperLogin('loginhelper');
    assert.equal(response.status, 200, JSON.stringify(response.body));
    assert.equal(response.body.helper.id, helper.id);
    assert.equal(response.body.helper.username, 'loginhelper');
    assert.equal(response.body.store.id, store.id);
    assert.ok(response.body.token);
  });

  test('a wrong password is refused and five wrong attempts lock the account for 15 minutes', async () => {
    const { token } = await newStore();
    await createHelper(token, { username: 'lockhelper' });
    for (let attempt = 1; attempt <= 4; attempt += 1) {
      const response = await helperLogin('lockhelper', 'WrongPass123');
      assert.equal(response.status, 401, JSON.stringify(response.body));
      assert.equal(response.body.attempts_left, 5 - attempt);
    }
    const locked = await helperLogin('lockhelper', 'WrongPass123');
    assert.equal(locked.status, 423, JSON.stringify(locked.body));
    assert.equal(locked.body.code, 'ACCOUNT_LOCKED');
    const stillLocked = await helperLogin('lockhelper', 'HelperPass123');
    assert.equal(stillLocked.status, 423);
  });

  test('an unknown username is refused without saying why', async () => {
    const response = await helperLogin('nobodyhere', 'Whatever123');
    assert.equal(response.status, 401);
    assert.equal(response.body.code, 'INVALID_CREDENTIALS');
  });

  test('a deactivated helper cannot sign in', async () => {
    const { token } = await newStore();
    const helper = await createHelper(token, { username: 'offhelper' });
    await api().patch(`/api/store/helpers/${helper.id}`).set(bearer(token)).send({ is_active: false });
    const response = await helperLogin('offhelper');
    assert.equal(response.status, 403, JSON.stringify(response.body));
    assert.equal(response.body.code, 'HELPER_INACTIVE');
  });

  test('deactivating ends the helper session; reactivating lets the helper sign in again', async () => {
    const { token } = await newStore();
    const helper = await createHelper(token, { username: 'togglehelper' });
    const helperToken = await helperTokenFor('togglehelper');
    assert.equal((await api().get('/api/helper/dashboard').set(bearer(helperToken))).status, 200);
    await api().patch(`/api/store/helpers/${helper.id}`).set(bearer(token)).send({ is_active: false });
    const refused = await api().get('/api/helper/dashboard').set(bearer(helperToken));
    assert.ok([401, 403].includes(refused.status), JSON.stringify(refused.body));
    await api().patch(`/api/store/helpers/${helper.id}`).set(bearer(token)).send({ is_active: true });
    const fresh = await helperTokenFor('togglehelper');
    assert.equal((await api().get('/api/helper/dashboard').set(bearer(fresh))).status, 200);
  });

  test('owner password reset ends helper sessions and only the new password works', async () => {
    const { token } = await newStore();
    const helper = await createHelper(token, { username: 'resethelper' });
    const helperToken = await helperTokenFor('resethelper');
    assert.equal((await api().get('/api/helper/dashboard').set(bearer(helperToken))).status, 200);
    const reset = await api().post(`/api/store/helpers/${helper.id}/reset-password`).set(bearer(token)).send({ temporary_password: 'BrandNew123' });
    assert.equal(reset.status, 200, JSON.stringify(reset.body));
    assert.equal(reset.body.helper.must_change_password, true);
    assert.equal((await api().get('/api/helper/dashboard').set(bearer(helperToken))).status, 401);
    assert.equal((await helperLogin('resethelper', 'HelperPass123')).status, 401);
    assert.equal((await helperLogin('resethelper', 'BrandNew123')).status, 200);
  });

  test('helper change-password ends other sessions and only the new password works', async () => {
    const { token } = await newStore();
    await createHelper(token, { username: 'changehelper' });
    const helperToken = await helperTokenFor('changehelper');
    const changed = await api().post('/api/helper/change-password').set(bearer(helperToken)).send({ current_password: 'HelperPass123', new_password: 'ChangedPass123' });
    assert.equal(changed.status, 200, JSON.stringify(changed.body));
    assert.equal(changed.body.helper.must_change_password, false);
    assert.equal((await api().get('/api/helper/dashboard').set(bearer(helperToken))).status, 401);
    assert.equal((await api().get('/api/helper/dashboard').set(bearer(changed.body.token))).status, 200);
    assert.equal((await helperLogin('changehelper', 'ChangedPass123')).status, 200);
  });
});

describe('Helpers: what a helper can and cannot do', () => {
  test('a helper sees the dashboard summary, products and customers', async () => {
    const { token } = await newStore();
    const product = await createProduct(token, { name: 'Helper View Product' });
    await createHelper(token, { username: 'viewer' });
    const helperToken = await helperTokenFor('viewer');
    const dashboard = await api().get('/api/helper/dashboard').set(bearer(helperToken));
    assert.equal(dashboard.status, 200, JSON.stringify(dashboard.body));
    assert.equal(dashboard.body.product_count, 1);
    const products = await api().get('/api/helper/products').set(bearer(helperToken));
    assert.equal(products.body.total, 1);
    assert.equal(products.body.items[0].name, 'Helper View Product');
    assert.equal((await api().get(`/api/helper/products/${product.id}`).set(bearer(helperToken))).status, 200);
    const customers = await api().get('/api/helper/customers').set(bearer(helperToken));
    assert.equal(customers.status, 200);
    assert.deepEqual(customers.body.items, []);
  });

  test('a helper can sell, including an utang sale, and see sale history', async () => {
    const { store, token } = await newStore();
    const product = await createProduct(token, { stock: 5, price: 20 });
    const customer = await api().post('/api/store/customers').set(bearer(token)).send({ name: 'Utang Customer' });
    assert.equal(customer.status, 201, JSON.stringify(customer.body));
    await createHelper(token, { username: 'seller' });
    const helperToken = await helperTokenFor('seller');
    const sale = await api().post('/api/helper/sales').set(bearer(helperToken)).send({ items: [{ product_id: product.id, quantity: 2 }], payment_method: 'gcash' });
    assert.equal(sale.status, 201, JSON.stringify(sale.body));
    assert.equal(sale.body.sale.total, '40.00');
    assert.equal((await api().get(`/api/store/products/${product.id}`).set(bearer(token))).body.product.stock, 3);
    const utang = await api().post('/api/helper/sales').set(bearer(helperToken)).send({ items: [{ product_id: product.id, quantity: 1 }], payment_method: 'utang', customer_id: customer.body.customer.id });
    assert.equal(utang.status, 201, JSON.stringify(utang.body));
    assert.equal(utang.body.sale.customer_name, 'Utang Customer');
    const list = await api().get('/api/helper/sales').set(bearer(helperToken));
    assert.equal(list.body.total, 2);
    assert.equal((await api().get(`/api/helper/sales/${sale.body.sale.id}`).set(bearer(helperToken))).status, 200);
    const otherStore = await newStore();
    assert.equal((await api().get(`/api/helper/sales/${sale.body.sale.id}`).set(bearer(otherStore.token))).status, 401);
    void store;
  });

  test('a helper cannot void, adjust, manage products, record utang payments, or open owner pages (404)', async () => {
    const { token } = await newStore();
    const product = await createProduct(token, { stock: 5 });
    const sale = await api().post('/api/store/sales').set(bearer(token)).send({ items: [{ product_id: product.id, quantity: 1 }], payment_method: 'gcash' });
    const customer = await api().post('/api/store/customers').set(bearer(token)).send({ name: 'Pay Customer' });
    await createHelper(token, { username: 'limited' });
    const helperToken = await helperTokenFor('limited');
    const refused = [
      ['post', `/api/helper/sales/${sale.body.sale.id}/void`, { reason: 'Changed mind here' }],
      ['post', '/api/helper/inventory/adjustments', { product_id: product.id, delta: 1, reason: 'restock' }],
      ['post', '/api/helper/products', { name: 'New', cost: 1, price: 2, stock: 0 }],
      ['patch', `/api/helper/products/${product.id}`, { name: 'Renamed' }],
      ['delete', `/api/helper/products/${product.id}`, undefined],
      ['post', `/api/helper/customers/${customer.body.customer.id}/payments`, { amount: 10, payment_method: 'cash' }],
      ['get', '/api/helper/suppliers', undefined],
      ['get', '/api/helper/expenses', undefined],
      ['get', '/api/helper/reports/summary', undefined],
      ['get', '/api/helper/invoices', undefined],
      ['get', '/api/helper/helpers', undefined],
      ['get', '/api/helper/utang', undefined],
    ];
    for (const [method, path, body] of refused) {
      const response = await api()[method](path).set(bearer(helperToken)).send(body);
      assert.equal(response.status, 404, `${method} ${path} -> ${response.status} ${JSON.stringify(response.body)}`);
    }
  });

  test('a helper token is refused on store routes and a store token is refused on helper routes', async () => {
    const { token } = await newStore();
    await createHelper(token, { username: 'kindcheck' });
    const helperToken = await helperTokenFor('kindcheck');
    assert.equal((await api().get('/api/store/dashboard').set(bearer(helperToken))).status, 401);
    assert.equal((await api().get('/api/store/me').set(bearer(helperToken))).status, 401);
    assert.equal((await api().get('/api/store/products').set(bearer(helperToken))).status, 401);
    assert.equal((await api().get('/api/helper/dashboard').set(bearer(token))).status, 401);
    assert.equal((await api().get('/api/helper/me').set(bearer(token))).status, 401);
    assert.equal((await api().get('/api/helper/products').set(bearer(token))).status, 401);
    assert.equal((await api().get('/api/helper/dashboard')).status, 401);
    assert.equal((await api().get('/api/store/dashboard')).status, 401);
  });

  test('a helper from another store cannot see this store through helper routes', async () => {
    const { token } = await newStore();
    const product = await createProduct(token);
    const sale = await api().post('/api/store/sales').set(bearer(token)).send({ items: [{ product_id: product.id, quantity: 1 }], payment_method: 'gcash' });
    const other = await newStore();
    await createHelper(other.token, { username: 'outsider' });
    const outsider = await helperTokenFor('outsider');
    assert.equal((await api().get(`/api/helper/products/${product.id}`).set(bearer(outsider))).status, 404);
    assert.equal((await api().get(`/api/helper/sales/${sale.body.sale.id}`).set(bearer(outsider))).status, 404);
  });
});

describe('Multiple stores', () => {
  test('an owner adds another store; the child carries the parent id', async () => {
    const { store, token } = await newStore();
    const response = await api().post('/api/store/my-stores').set(bearer(token)).send({
      store_name: 'Second Branch', owner_name: 'Team Owner', email: 'branch@test.local',
      mobile: '09171234567', address: '', username: 'branchstore', password: 'BranchPass123',
    });
    assert.equal(response.status, 201, JSON.stringify(response.body));
    assert.equal(response.body.store.parent_store_id, store.id);
    assert.equal(response.body.store.store_name, 'Second Branch');
  });

  test('an additional store email or username already used anywhere is refused', async () => {
    const { store, token } = await newStore();
    const taken = await api().post('/api/store/my-stores').set(bearer(token)).send({
      store_name: 'Copy', owner_name: 'Team Owner', email: store.email,
      mobile: '09171234567', address: '', username: 'freshname', password: 'BranchPass123',
    });
    assert.equal(taken.status, 409, JSON.stringify(taken.body));
    const takenUser = await api().post('/api/store/my-stores').set(bearer(token)).send({
      store_name: 'Copy', owner_name: 'Team Owner', email: 'other@test.local',
      mobile: '09171234567', address: '', username: store.username, password: 'BranchPass123',
    });
    assert.equal(takenUser.status, 409, JSON.stringify(takenUser.body));
  });

  test('a child store cannot add a store of its own', async () => {
    const { token } = await newStore();
    const child = await api().post('/api/store/my-stores').set(bearer(token)).send({
      store_name: 'Child Store', owner_name: 'Team Owner', email: 'child@test.local',
      mobile: '09171234567', address: '', username: 'childstore', password: 'ChildPass123',
    });
    assert.equal(child.status, 201, JSON.stringify(child.body));
    const childToken = await storeTokenFor(child.body.store, 'ChildPass123');
    const grandchild = await api().post('/api/store/my-stores').set(bearer(childToken)).send({
      store_name: 'Grandchild', owner_name: 'Team Owner', email: 'grandchild@test.local',
      mobile: '09171234567', address: '', username: 'grandchild', password: 'GrandPass123',
    });
    assert.equal(grandchild.status, 403, JSON.stringify(grandchild.body));
    assert.equal(grandchild.body.code, 'CHILD_CANNOT_ADD_STORE');
  });

  test('my-stores lists the group with the current store marked', async () => {
    const { store, token } = await newStore();
    await api().post('/api/store/my-stores').set(bearer(token)).send({
      store_name: 'Branch A', owner_name: 'Team Owner', email: 'brancha@test.local',
      mobile: '09171234567', address: '', username: 'brancha', password: 'BranchPass123',
    });
    const list = await api().get('/api/store/my-stores').set(bearer(token));
    assert.equal(list.status, 200);
    assert.equal(list.body.items.length, 2);
    assert.deepEqual(list.body.items.map((item) => item.store_name).sort(), ['Branch A', store.store_name].sort());
    const current = list.body.items.find((item) => item.id === store.id);
    assert.equal(current.is_current, true);
    assert.equal(current.parent_store_id, null);
  });

  test('switching moves between stores in the same group and the new token works', async () => {
    const { store, token } = await newStore();
    const child = await api().post('/api/store/my-stores').set(bearer(token)).send({
      store_name: 'Switch Branch', owner_name: 'Team Owner', email: 'switch@test.local',
      mobile: '09171234567', address: '', username: 'switchbranch', password: 'BranchPass123',
    });
    const switched = await api().post('/api/store/switch-store').set(bearer(token)).send({ store_id: child.body.store.id });
    assert.equal(switched.status, 200, JSON.stringify(switched.body));
    assert.equal(switched.body.store.store_name, 'Switch Branch');
    const me = await api().get('/api/store/me').set(bearer(switched.body.token));
    assert.equal(me.body.store.id, child.body.store.id);
    const back = await api().post('/api/store/switch-store').set(bearer(switched.body.token)).send({ store_id: store.id });
    assert.equal(back.status, 200, JSON.stringify(back.body));
    assert.equal(back.body.store.id, store.id);
  });

  test('a child can switch to its parent and to a sibling, but not to an unrelated store', async () => {
    const { store, token } = await newStore();
    const childA = await api().post('/api/store/my-stores').set(bearer(token)).send({
      store_name: 'Child A', owner_name: 'Team Owner', email: 'childa@test.local',
      mobile: '09171234567', address: '', username: 'childa', password: 'ChildPass123',
    });
    const childB = await api().post('/api/store/my-stores').set(bearer(token)).send({
      store_name: 'Child B', owner_name: 'Team Owner', email: 'childb@test.local',
      mobile: '09171234567', address: '', username: 'childb', password: 'ChildPass123',
    });
    const childAToken = await storeTokenFor(childA.body.store, 'ChildPass123');
    const toSibling = await api().post('/api/store/switch-store').set(bearer(childAToken)).send({ store_id: childB.body.store.id });
    assert.equal(toSibling.status, 200, JSON.stringify(toSibling.body));
    const toParent = await api().post('/api/store/switch-store').set(bearer(toSibling.body.token)).send({ store_id: store.id });
    assert.equal(toParent.status, 200, JSON.stringify(toParent.body));
    const unrelated = await newStore();
    const refused = await api().post('/api/store/switch-store').set(bearer(childAToken)).send({ store_id: unrelated.store.id });
    assert.equal(refused.status, 400, JSON.stringify(refused.body));
    assert.equal(refused.body.code, 'STORE_NOT_IN_GROUP');
  });

  test('switching to a restricted store in the group is refused', async () => {
    const { token } = await newStore();
    const child = await api().post('/api/store/my-stores').set(bearer(token)).send({
      store_name: 'Restricted Branch', owner_name: 'Team Owner', email: 'restricted-branch@test.local',
      mobile: '09171234567', address: '', username: 'restrictedbranch', password: 'BranchPass123',
    });
    const restricted = await api().post(`/api/stores/${child.body.store.id}/restrict`).set(bearer(adminToken)).send({ reason: 'Test restriction' });
    assert.equal(restricted.status, 200, JSON.stringify(restricted.body));
    const refused = await api().post('/api/store/switch-store').set(bearer(token)).send({ store_id: child.body.store.id });
    assert.equal(refused.status, 403, JSON.stringify(refused.body));
  });

  test('each store in a group keeps its own products', async () => {
    const { token } = await newStore();
    await createProduct(token, { name: 'Parent Only' });
    const child = await api().post('/api/store/my-stores').set(bearer(token)).send({
      store_name: 'Separate Stock', owner_name: 'Team Owner', email: 'separate@test.local',
      mobile: '09171234567', address: '', username: 'separatestock', password: 'BranchPass123',
    });
    const switched = await api().post('/api/store/switch-store').set(bearer(token)).send({ store_id: child.body.store.id });
    const childProducts = await api().get('/api/store/products').set(bearer(switched.body.token));
    assert.equal(childProducts.body.total, 0);
  });
});

describe('Offline sales queue: idempotent replay', () => {
  test('the same client_sale_key twice records one sale and decrements stock once; the second answers 200 with the same sale', async () => {
    const { token } = await newStore();
    const product = await createProduct(token, { stock: 10, price: 15 });
    const body = { items: [{ product_id: product.id, quantity: 3 }], payment_method: 'gcash', client_sale_key: 'offline-key-1' };
    const first = await api().post('/api/store/sales').set(bearer(token)).send(body);
    assert.equal(first.status, 201, JSON.stringify(first.body));
    const second = await api().post('/api/store/sales').set(bearer(token)).send(body);
    assert.equal(second.status, 200, JSON.stringify(second.body));
    assert.equal(second.body.sale.id, first.body.sale.id);
    assert.equal(second.body.sale.total, '45.00');
    assert.equal((await api().get(`/api/store/products/${product.id}`).set(bearer(token))).body.product.stock, 7);
    assert.equal((await api().get('/api/store/sales').set(bearer(token))).body.total, 1);
  });

  test('different keys record two sales and decrement stock twice', async () => {
    const { token } = await newStore();
    const product = await createProduct(token, { stock: 10, price: 15 });
    for (const key of ['key-a', 'key-b']) {
      const sale = await api().post('/api/store/sales').set(bearer(token)).send({ items: [{ product_id: product.id, quantity: 2 }], payment_method: 'gcash', client_sale_key: key });
      assert.equal(sale.status, 201, JSON.stringify(sale.body));
    }
    assert.equal((await api().get(`/api/store/products/${product.id}`).set(bearer(token))).body.product.stock, 6);
    assert.equal((await api().get('/api/store/sales').set(bearer(token))).body.total, 2);
  });

  test('the same key in another store records a separate sale', async () => {
    const first = await newStore();
    const second = await newStore();
    const productA = await createProduct(first.token, { stock: 5 });
    const productB = await createProduct(second.token, { stock: 5 });
    const bodyA = { items: [{ product_id: productA.id, quantity: 1 }], payment_method: 'gcash', client_sale_key: 'shared-key' };
    const bodyB = { items: [{ product_id: productB.id, quantity: 1 }], payment_method: 'gcash', client_sale_key: 'shared-key' };
    assert.equal((await api().post('/api/store/sales').set(bearer(first.token)).send(bodyA)).status, 201);
    assert.equal((await api().post('/api/store/sales').set(bearer(second.token)).send(bodyB)).status, 201);
  });

  test('a replay returns the original sale even when the payload would now fail on stock', async () => {
    const { token } = await newStore();
    const product = await createProduct(token, { stock: 3, price: 10 });
    const body = { items: [{ product_id: product.id, quantity: 3 }], payment_method: 'gcash', client_sale_key: 'replay-stock-key' };
    const first = await api().post('/api/store/sales').set(bearer(token)).send(body);
    assert.equal(first.status, 201, JSON.stringify(first.body));
    // Stock is now 0: a fresh sale would be refused, but the replay is the original sale.
    const replay = await api().post('/api/store/sales').set(bearer(token)).send(body);
    assert.equal(replay.status, 200, JSON.stringify(replay.body));
    assert.equal(replay.body.sale.id, first.body.sale.id);
    assert.equal((await api().get(`/api/store/products/${product.id}`).set(bearer(token))).body.product.stock, 0);
  });

  test('a key longer than 64 characters is refused', async () => {
    const { token } = await newStore();
    const product = await createProduct(token);
    const response = await api().post('/api/store/sales').set(bearer(token)).send({ items: [{ product_id: product.id, quantity: 1 }], payment_method: 'gcash', client_sale_key: 'k'.repeat(65) });
    assert.equal(response.status, 400, JSON.stringify(response.body));
  });

  test('helper sales replay the same way', async () => {
    const { token } = await newStore();
    const product = await createProduct(token, { stock: 6, price: 10 });
    await createHelper(token, { username: 'offlinehelper' });
    const helperToken = await helperTokenFor('offlinehelper');
    const body = { items: [{ product_id: product.id, quantity: 2 }], payment_method: 'cash', amount_tendered: 50, client_sale_key: 'helper-key-1' };
    const first = await api().post('/api/helper/sales').set(bearer(helperToken)).send(body);
    assert.equal(first.status, 201, JSON.stringify(first.body));
    const second = await api().post('/api/helper/sales').set(bearer(helperToken)).send(body);
    assert.equal(second.status, 200, JSON.stringify(second.body));
    assert.equal(second.body.sale.id, first.body.sale.id);
    assert.equal((await api().get(`/api/store/products/${product.id}`).set(bearer(token))).body.product.stock, 4);
  });
});

describe('Batch 5 backend: barcode search and receipt detail', () => {
  test('product search matches part of a barcode', async () => {
    const { token } = await newStore();
    await createProduct(token, { name: 'Barcoded Soap', barcode: '4800123456789' });
    await createProduct(token, { name: 'Plain Soap', barcode: '999888777' });
    const partial = await api().get('/api/store/products?search=123456').set(bearer(token));
    assert.equal(partial.body.total, 1);
    assert.equal(partial.body.items[0].name, 'Barcoded Soap');
    const exact = await api().get('/api/store/products?search=4800123456789').set(bearer(token));
    assert.equal(exact.body.total, 1);
  });

  test('sale detail carries the receipt header, store name and customer name', async () => {
    const { token } = await newStore();
    const saved = await api().patch('/api/store/me').set(bearer(token)).send({
      store_name: 'Receipt Store', owner_name: 'Team Owner', email: 'receipt@test.local',
      mobile: '09171234567', address: '', receipt_header: 'Thank you\nVisit again',
    });
    assert.equal(saved.status, 200, JSON.stringify(saved.body));
    const product = await createProduct(token, { stock: 5, price: 25 });
    const customer = await api().post('/api/store/customers').set(bearer(token)).send({ name: 'Receipt Customer' });
    const sale = await api().post('/api/store/sales').set(bearer(token)).send({ items: [{ product_id: product.id, quantity: 2 }], payment_method: 'utang', customer_id: customer.body.customer.id });
    assert.equal(sale.status, 201, JSON.stringify(sale.body));
    const detail = await api().get(`/api/store/sales/${sale.body.sale.id}`).set(bearer(token));
    assert.equal(detail.body.sale.receipt_header, 'Thank you\nVisit again');
    assert.equal(detail.body.sale.receipt_store_name, 'Receipt Store');
    assert.equal(detail.body.sale.customer_name, 'Receipt Customer');
    assert.equal(detail.body.sale.client_sale_key, null);
  });
});
