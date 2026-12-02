// Run with: npm test
const { test, describe, before, after } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { api, pool, resetDatabase, signIn, bearer, SUPER, ADMIN } = require('./helpers');
const { testOutbox } = require('../src/utils/mailer');
const { hashPassword } = require('../src/utils/passwords');

let superToken;
let adminToken;

before(async () => {
  await resetDatabase();
  superToken = await signIn(SUPER);
  adminToken = await signIn(ADMIN);
});

after(async () => {
  await pool.end();
});

let uniqCounter = 0;
const storePayload = (overrides = {}) => {
  uniqCounter += 1;
  return {
    store_name: 'Tindahan ni Aling Nena',
    owner_name: 'Nena Cruz',
    email: `nena-${uniqCounter}@test.local`,
    mobile: '09171234567',
    address: 'Poblacion',
    username: `alingnena${uniqCounter}`,
    temporary_password: 'StorePass123',
    ...overrides,
  };
};

async function createStore(overrides) {
  const response = await api().post('/api/stores').set(bearer(adminToken)).send(storePayload(overrides));
  assert.equal(response.status, 201, JSON.stringify(response.body));
  return response.body.store;
}

async function signUpStore(overrides = {}) {
  uniqCounter += 1;
  const response = await api()
    .post('/api/store-auth/register')
    .send({
      store_name: 'Tindahan ni Mang Jose',
      owner_name: 'Jose Ramos',
      email: `jose-${uniqCounter}@test.local`,
      mobile: '09181234567',
      address: 'Barangay 1',
      password: 'OwnerPass123',
      ...overrides,
    });
  assert.equal(response.status, 201, JSON.stringify(response.body));
  return response.body;
}

async function signInStore(email, password) {
  const response = await api().post('/api/store-auth/login').send({ login: email, password });
  assert.equal(response.status, 200, JSON.stringify(response.body));
  return response.body;
}

describe('Health and access', () => {
  test('health check works without signing in', async () => {
    const response = await api().get('/api/health');
    assert.equal(response.status, 200);
    assert.equal(response.body.status, 'ok');
  });

  test('protected routes need a token', async () => {
    for (const path of ['/api/overview', '/api/stores', '/api/plans', '/api/activity', '/api/settings', '/api/auth/me', '/api/store/me']) {
      const response = await api().get(path);
      assert.equal(response.status, 401, path);
    }
  });

  test('a store token is not accepted on admin routes and an admin token is not accepted on store routes', async () => {
    const signedUp = await signUpStore();
    const denied = await api().get('/api/overview').set(bearer(signedUp.token));
    assert.equal(denied.status, 401);
    const deniedStore = await api().get('/api/store/me').set(bearer(adminToken));
    assert.equal(deniedStore.status, 401);
  });

  test('there is no admin sign-up route', async () => {
    for (const path of ['/api/auth/register', '/api/auth/signup', '/api/admins']) {
      const response = await api().post(path).send({ email: 'new@test.local', password: 'Whatever123' });
      assert.ok([401, 404].includes(response.status), `${path} -> ${response.status}`);
    }
    const count = await pool.query('SELECT COUNT(*)::int AS count FROM admins');
    assert.equal(count.rows[0].count, 2);
  });
});

describe('Admin sign-in and lockout', () => {
  test('correct details return a token and never the password hash', async () => {
    const response = await api().post('/api/auth/login').send({ email: SUPER.email, password: SUPER.password });
    assert.equal(response.status, 200);
    assert.ok(response.body.token);
    assert.equal(response.body.admin.password_hash, undefined);
  });

  test('wrong passwords count down and then lock the account', async () => {
    for (let attempt = 1; attempt <= 4; attempt += 1) {
      const response = await api().post('/api/auth/login').send({ email: ADMIN.email, password: 'WrongPass123' });
      assert.equal(response.status, 401);
      assert.equal(response.body.attempts_left, 5 - attempt);
    }
    const locked = await api().post('/api/auth/login').send({ email: ADMIN.email, password: 'WrongPass123' });
    assert.equal(locked.status, 423);
    assert.equal(locked.body.code, 'ACCOUNT_LOCKED');
    // Even the right password is refused while locked.
    const stillLocked = await api().post('/api/auth/login').send({ email: ADMIN.email, password: ADMIN.password });
    assert.equal(stillLocked.status, 423);
    // The Super User unlocks the Admin account.
    const unlock = await api().post('/api/admin-account/unlock').set(bearer(superToken)).send({});
    assert.equal(unlock.status, 200);
    const signedIn = await api().post('/api/auth/login').send({ email: ADMIN.email, password: ADMIN.password });
    assert.equal(signedIn.status, 200);
  });

  test('only the Super User can manage the Admin account', async () => {
    const response = await api().get('/api/admin-account').set(bearer(adminToken));
    assert.equal(response.status, 403);
    const ok = await api().get('/api/admin-account').set(bearer(superToken));
    assert.equal(ok.status, 200);
    assert.equal(ok.body.admin.email, ADMIN.email);
  });

  test('forgot and reset password works through the test outbox', async () => {
    testOutbox.length = 0;
    const forgot = await api().post('/api/auth/forgot-password').send({ email: ADMIN.email });
    assert.equal(forgot.status, 200);
    assert.equal(testOutbox.length, 1);
    const token = testOutbox[0].text.match(/token=([a-f0-9]+)/)[1];
    const reset = await api().post('/api/auth/reset-password').send({ token, new_password: 'NewAdminPass123' });
    assert.equal(reset.status, 200);
    const signedIn = await api().post('/api/auth/login').send({ email: ADMIN.email, password: 'NewAdminPass123' });
    assert.equal(signedIn.status, 200);
    // The same link cannot be used twice.
    const reuse = await api().post('/api/auth/reset-password').send({ token, new_password: 'AnotherPass123' });
    assert.equal(reuse.status, 400);
    // Restore the original password (and the token version the reset
    // bumped) so the token obtained in before() stays valid.
    await pool.query('UPDATE admins SET password_hash = $1, token_version = token_version - 1 WHERE email = $2', [
      await hashPassword(ADMIN.password),
      ADMIN.email,
    ]);
  });
});

describe('Stores (admin side)', () => {
  test('create, view, edit, restrict, unrestrict and reset password', async () => {
    const store = await createStore();
    assert.equal(store.must_change_password, true);
    assert.equal(store.password_hash, undefined);

    const fetched = await api().get(`/api/stores/${store.id}`).set(bearer(adminToken));
    assert.equal(fetched.status, 200);
    assert.equal(fetched.body.store.store_name, 'Tindahan ni Aling Nena');

    const edited = await api()
      .patch(`/api/stores/${store.id}`)
      .set(bearer(adminToken))
      .send({ store_name: 'Tindahan ni Aling Nena 2', owner_name: store.owner_name, email: store.email, mobile: store.mobile, address: store.address, username: store.username });
    assert.equal(edited.status, 200);
    assert.equal(edited.body.store.store_name, 'Tindahan ni Aling Nena 2');

    const restricted = await api().post(`/api/stores/${store.id}/restrict`).set(bearer(adminToken)).send({ reason: 'Unpaid for two months' });
    assert.equal(restricted.status, 200);
    assert.equal(restricted.body.store.is_restricted, true);

    // A restricted store cannot sign in.
    const denied = await api().post('/api/store-auth/login').send({ login: store.email, password: 'StorePass123' });
    assert.equal(denied.status, 403);
    assert.equal(denied.body.code, 'ACCOUNT_RESTRICTED');
    assert.equal(denied.body.reason, 'Unpaid for two months');

    const unrestrict = await api().post(`/api/stores/${store.id}/unrestrict`).set(bearer(adminToken)).send({});
    assert.equal(unrestrict.status, 200);
    assert.equal(unrestrict.body.store.is_restricted, false);

    const reset = await api().post(`/api/stores/${store.id}/reset-password`).set(bearer(adminToken)).send({});
    assert.equal(reset.status, 200);
    assert.ok(reset.body.temporary_password);
    const signedIn = await api().post('/api/store-auth/login').send({ login: store.email, password: reset.body.temporary_password });
    assert.equal(signedIn.status, 200);
  });

  test('duplicate email and username are refused', async () => {
    const payload = { email: 'dup-store@test.local', username: 'dupstore' };
    await createStore(payload);
    const duplicate = await api().post('/api/stores').set(bearer(adminToken)).send(storePayload(payload));
    assert.equal(duplicate.status, 409);
  });

  test('store list search and restricted filter work', async () => {
    await createStore();
    const other = await createStore({ store_name: 'Sari-Sari ni Pedro', owner_name: 'Pedro Lim', email: 'pedro@test.local', username: 'pedrostore', mobile: '09191234567' });
    await api().post(`/api/stores/${other.id}/restrict`).set(bearer(adminToken)).send({ reason: 'Test restriction' });
    const searched = await api().get('/api/stores?search=Pedro').set(bearer(adminToken));
    assert.equal(searched.body.total, 1);
    const restricted = await api().get('/api/stores?status=restricted').set(bearer(adminToken));
    assert.ok(restricted.body.items.every((item) => item.is_restricted));
    assert.ok(restricted.body.total >= 1);
  });
});

describe('Store sign-up and sign-in', () => {
  test('sign-up derives a username, signs in, and the dashboard has no faked products', async () => {
    const signedUp = await signUpStore();
    assert.equal(signedUp.store.username, signedUp.store.email.split('@')[0]);
    const dashboard = await api().get('/api/store/dashboard').set(bearer(signedUp.token));
    assert.equal(dashboard.status, 200);
    assert.equal(dashboard.body.products_available, false);
    assert.equal(dashboard.body.product_count, 0);
    assert.equal(dashboard.body.subscription, null);
    assert.deepEqual(dashboard.body.announcements, []);
  });

  test('wrong store passwords lock the store account', async () => {
    const signedUp = await signUpStore();
    for (let attempt = 1; attempt <= 4; attempt += 1) {
      const response = await api().post('/api/store-auth/login').send({ login: signedUp.store.email, password: 'WrongPass123' });
      assert.equal(response.status, 401);
    }
    const locked = await api().post('/api/store-auth/login').send({ login: signedUp.store.email, password: 'WrongPass123' });
    assert.equal(locked.status, 423);
  });

  test('store profile only allows safe fields and change password needs the current one', async () => {
    const signedUp = await signUpStore();
    const forbidden = await api()
      .patch('/api/store/me')
      .set(bearer(signedUp.token))
      .send({ store_name: 'New Name', owner_name: 'Jose Ramos', email: signedUp.store.email, mobile: '09181234567', address: '', username: 'hacker' });
    assert.equal(forbidden.status, 400);
    const ok = await api()
      .patch('/api/store/me')
      .set(bearer(signedUp.token))
      .send({ store_name: 'Tindahan ni Mang Jose 2', owner_name: 'Jose Ramos', email: signedUp.store.email, mobile: '09181234567', address: 'Barangay 1' });
    assert.equal(ok.status, 200);
    assert.equal(ok.body.store.store_name, 'Tindahan ni Mang Jose 2');
    const wrongCurrent = await api()
      .post('/api/store/change-password')
      .set(bearer(signedUp.token))
      .send({ current_password: 'NotThePassword1', new_password: 'NewOwnerPass123' });
    assert.equal(wrongCurrent.status, 400);
    const changed = await api()
      .post('/api/store/change-password')
      .set(bearer(signedUp.token))
      .send({ current_password: 'OwnerPass123', new_password: 'NewOwnerPass123' });
    assert.equal(changed.status, 200);
    assert.ok(changed.body.token);
  });

  test('store forgot and reset password works through the test outbox', async () => {
    const signedUp = await signUpStore();
    testOutbox.length = 0;
    const forgot = await api().post('/api/store-auth/forgot-password').send({ email: signedUp.store.email });
    assert.equal(forgot.status, 200);
    assert.equal(testOutbox.length, 1);
    const token = testOutbox[0].text.match(/token=([a-f0-9]+)/)[1];
    const reset = await api().post('/api/store-auth/reset-password').send({ token, new_password: 'ResetOwnerPass123' });
    assert.equal(reset.status, 200);
    const signedIn = await signInStore(signedUp.store.email, 'ResetOwnerPass123');
    assert.ok(signedIn.token);
  });
});

describe('Plans, announcements, reports and settings', () => {
  test('seeded plans are Store Free and Store Pro, and the public list shows them', async () => {
    const all = await api().get('/api/plans').set(bearer(adminToken));
    assert.equal(all.status, 200);
    assert.deepEqual(
      all.body.items.map((plan) => plan.name),
      ['Store Free', 'Store Pro']
    );
    assert.equal(all.body.items[1].price, '100.00');
    const pub = await api().get('/api/plans/active');
    assert.equal(pub.status, 200);
    assert.equal(pub.body.items.length, 2);
  });

  test('admin can create, edit and deactivate a plan', async () => {
    const created = await api()
      .post('/api/plans')
      .set(bearer(adminToken))
      .send({ name: 'Store Plus', price: 150, billing_cycle: 'monthly', duration_months: 1, trial_days: 0, features: ['Reports'], is_popular: false, sort_order: 3 });
    assert.equal(created.status, 201, JSON.stringify(created.body));
    const deactivated = await api().post(`/api/plans/${created.body.plan.id}/deactivate`).set(bearer(adminToken)).send({});
    assert.equal(deactivated.status, 200);
    assert.equal(deactivated.body.plan.is_active, false);
    const pub = await api().get('/api/plans/active');
    assert.ok(!pub.body.items.some((plan) => plan.name === 'Store Plus'));
  });

  test('announcements are created and shown to stores by audience', async () => {
    const created = await api()
      .post('/api/announcements')
      .set(bearer(adminToken))
      .send({ title: 'Welcome', body: 'Welcome to the app.', audience: 'all', ends_on: '2099-01-01' });
    assert.equal(created.status, 201, JSON.stringify(created.body));
    const signedUp = await signUpStore();
    const mine = await api().get('/api/store/announcements').set(bearer(signedUp.token));
    assert.equal(mine.body.items.length, 1);
    assert.equal(mine.body.items[0].title, 'Welcome');
    const proOnly = await api()
      .post('/api/announcements')
      .set(bearer(adminToken))
      .send({ title: 'Pro only', body: 'For paid stores.', audience: 'pro', ends_on: '2099-01-01' });
    assert.equal(proOnly.status, 201);
    const mineAgain = await api().get('/api/store/announcements').set(bearer(signedUp.token));
    assert.equal(mineAgain.body.items.length, 1);
  });

  test('overview counts and reports respond with real numbers', async () => {
    await createStore();
    const overview = await api().get('/api/overview').set(bearer(adminToken));
    assert.equal(overview.status, 200);
    assert.ok(overview.body.counts.total_stores >= 1);
    const income = await api().get('/api/reports/income').set(bearer(adminToken));
    assert.equal(income.status, 200);
    assert.equal(income.body.summary.total, '0.00');
    const csv = await api().get('/api/reports/income?format=csv').set(bearer(adminToken));
    assert.equal(csv.status, 200);
    assert.match(csv.headers['content-type'], /text\/csv/);
    const storesReport = await api().get('/api/reports/stores').set(bearer(adminToken));
    assert.ok(storesReport.body.summary.store_count >= 1);
  });

  test('payment settings save details and a QR image stored in the database', async () => {
    const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64');
    const saved = await api()
      .put('/api/settings/payment')
      .set(bearer(adminToken))
      .field('label', 'GCash')
      .field('account_name', 'Nena Cruz')
      .field('instructions', 'Scan and pay the exact amount.')
      .attach('qr_image', png, 'qr.png');
    assert.equal(saved.status, 200, JSON.stringify(saved.body));
    assert.equal(saved.body.payment.has_qr, true);
    const image = await api().get('/api/settings/payment/qr').set(bearer(adminToken));
    assert.equal(image.status, 200);
    assert.match(image.headers['content-type'], /image\/png/);
    const store = await createStore({ email: 'qrstore@test.local', username: 'qrstore', mobile: '09172234567', store_name: 'QR Store', owner_name: 'QR Owner' });
    void store;
    const storeSignedIn = await api().post('/api/store-auth/login').send({ login: 'qrstore@test.local', password: 'StorePass123' });
    assert.equal(storeSignedIn.status, 200, JSON.stringify(storeSignedIn.body));
    const info = await api().get('/api/store/payment-info').set(bearer(storeSignedIn.body.token));
    assert.equal(info.status, 200);
    assert.equal(info.body.has_qr, true);
    assert.equal(info.body.account_name, 'Nena Cruz');
    const qr = await api().get('/api/store/payment-info/qr').set(bearer(storeSignedIn.body.token));
    assert.equal(qr.status, 200);
  });

  test('activity log records admin actions', async () => {
    await createStore();
    const log = await api().get('/api/activity').set(bearer(adminToken));
    assert.equal(log.status, 200);
    assert.ok(log.body.items.some((item) => item.action === 'store.create'));
  });
});
