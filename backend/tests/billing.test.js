// Run with: npm test
const { test, describe, before, after } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const { api, pool, resetDatabase, signIn, bearer, ADMIN } = require('./helpers');
const billing = require('../src/utils/billing');

let adminToken;
let freePlan;
let proPlan;

const tinyPng = path.join(__dirname, 'tiny.png');

before(async () => {
  await resetDatabase();
  adminToken = await signIn(ADMIN);
  const plans = await api().get('/api/plans').set(bearer(adminToken));
  freePlan = plans.body.items.find((plan) => plan.name === 'Store Free');
  proPlan = plans.body.items.find((plan) => plan.name === 'Store Pro');
  if (!fs.existsSync(tinyPng)) {
    fs.writeFileSync(tinyPng, Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==', 'base64'));
  }
});

after(async () => {
  await pool.end();
});

async function createStore(overrides = {}) {
  const response = await api()
    .post('/api/stores')
    .set(bearer(adminToken))
    .send({
      store_name: 'Billing Store',
      owner_name: 'Billing Owner',
      email: `billing-${Date.now()}-${Math.random().toString(36).slice(2, 6)}@test.local`,
      mobile: '09171234567',
      address: '',
      username: `billing${Date.now().toString().slice(-6)}${Math.floor(Math.random() * 90 + 10)}`,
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

async function addSubscription(storeId, planId, withTrial = false) {
  const response = await api()
    .post('/api/subscriptions')
    .set(bearer(adminToken))
    .send({ store_id: storeId, plan_id: planId, with_trial: withTrial });
  assert.equal(response.status, 201, JSON.stringify(response.body));
  return response.body.subscription;
}

describe('Trial window and Free-once rule', () => {
  test('Store Free is the first subscription and runs to the end of the 30-day window', async () => {
    const store = await createStore();
    const subscription = await addSubscription(store.id, freePlan.id, false);
    assert.equal(subscription.status, 'active');
    assert.equal(subscription.plan_name, 'Store Free');
    const window = await pool.query('SELECT trial_ends_at FROM stores WHERE id = $1', [store.id]);
    assert.ok(window.rows[0].trial_ends_at);
    assert.equal(new Date(subscription.current_period_end).getTime(), new Date(window.rows[0].trial_ends_at).getTime());
    // No invoice is ever issued for a free plan.
    const invoices = await api().get(`/api/invoices?store_id=${store.id}`).set(bearer(adminToken));
    assert.equal(invoices.body.total, 0);
  });

  test('Store Free is refused once the store has any prior subscription', async () => {
    const store = await createStore();
    await addSubscription(store.id, proPlan.id, true);
    const refused = await api()
      .post('/api/subscriptions')
      .set(bearer(adminToken))
      .send({ store_id: store.id, plan_id: freePlan.id, with_trial: false });
    // The current subscription must be cancelled first; cancelling then
    // choosing Free must still be refused because Free is once ever.
    assert.equal(refused.status, 409);
    const list = await api().get(`/api/subscriptions?store_id=${store.id}`).set(bearer(adminToken));
    const current = list.body.items.find((item) => ['trial', 'active', 'past_due'].includes(item.status));
    await api().post(`/api/subscriptions/${current.id}/cancel`).set(bearer(adminToken)).send({ reason: 'test' });
    const refusedAgain = await api()
      .post('/api/subscriptions')
      .set(bearer(adminToken))
      .send({ store_id: store.id, plan_id: freePlan.id, with_trial: false });
    assert.equal(refusedAgain.status, 400);
    assert.equal(refusedAgain.body.code, 'FREE_ALREADY_USED');
  });

  test('a store owner cannot choose Store Free again after any subscription, including from the store side', async () => {
    const store = await createStore();
    const token = await storeTokenFor(store);
    const chosen = await api().post('/api/store/subscription').set(bearer(token)).send({ plan_id: proPlan.id });
    assert.equal(chosen.status, 201, JSON.stringify(chosen.body));
    const current = await api().get('/api/store/subscription').set(bearer(token));
    assert.equal(current.body.subscription.status, 'trial');
    // Change plan to Free: the old subscription ends, then Free must be refused.
    const changed = await api().post('/api/store/subscription/change-plan').set(bearer(token)).send({ plan_id: freePlan.id });
    assert.equal(changed.status, 400);
    assert.equal(changed.body.code, 'FREE_ALREADY_USED');
  });

  test('switching from Free to Pro only continues the same window', async () => {
    const store = await createStore();
    const first = await addSubscription(store.id, freePlan.id, false);
    const windowEnd = new Date(first.current_period_end);
    const list = await api().get(`/api/subscriptions?store_id=${store.id}`).set(bearer(adminToken));
    const current = list.body.items.find((item) => ['trial', 'active', 'past_due'].includes(item.status));
    const changed = await api()
      .post(`/api/subscriptions/${current.id}/change-plan`)
      .set(bearer(adminToken))
      .send({ plan_id: proPlan.id, with_trial: true });
    assert.equal(changed.status, 201, JSON.stringify(changed.body));
    assert.equal(changed.body.subscription.status, 'trial');
    assert.equal(new Date(changed.body.subscription.trial_ends_at).getTime(), windowEnd.getTime());
  });

  test('a paid plan after the window ends is payable straight away with an invoice due in 7 days', async () => {
    const store = await createStore();
    // Start the window in the past: give the store a Free subscription, then
    // move its window 40 days back so the window has ended.
    const first = await addSubscription(store.id, freePlan.id, false);
    await pool.query("UPDATE stores SET trial_ends_at = NOW() - INTERVAL '40 days' WHERE id = $1", [store.id]);
    await pool.query("UPDATE subscriptions SET current_period_end = NOW() - INTERVAL '10 days' WHERE id = $1", [first.id]);
    await billing.runBillingCycle(new Date());
    const list = await api().get(`/api/subscriptions?store_id=${store.id}`).set(bearer(adminToken));
    const expired = list.body.items.find((item) => item.id === first.id);
    assert.equal(expired.status, 'expired');
    const subscription = await addSubscription(store.id, proPlan.id, true);
    assert.equal(subscription.status, 'past_due');
    const invoices = await api().get(`/api/invoices?store_id=${store.id}`).set(bearer(adminToken));
    assert.equal(invoices.body.total, 1);
    assert.equal(invoices.body.items[0].amount, '100.00');
    const due = new Date(invoices.body.items[0].due_date);
    const issued = new Date(invoices.body.items[0].issued_at);
    // Due dates are counted in Asia/Manila, so the issue date must be read
    // in Manila time too: near midnight the UTC date is a day behind.
    const issuedManila = issued.toLocaleDateString('en-CA', { timeZone: 'Asia/Manila' });
    assert.equal(Math.round((due - new Date(issuedManila)) / 86400000), 7);
  });

  test('trial ending makes the subscription payable and unpaid invoices expire after the due date', async () => {
    const store = await createStore();
    const subscription = await addSubscription(store.id, proPlan.id, true);
    assert.equal(subscription.status, 'trial');
    // Move the trial end into the past and run the billing cycle.
    await billing.runBillingCycle(new Date(Date.now() + 31 * 24 * 60 * 60 * 1000));
    const after = await api().get(`/api/subscriptions/${subscription.id}`).set(bearer(adminToken));
    assert.equal(after.body.subscription.status, 'past_due');
    assert.equal(after.body.invoices.length, 1);
    // Move past the due date with no payment waiting: the subscription expires.
    await billing.runBillingCycle(new Date(Date.now() + 45 * 24 * 60 * 60 * 1000));
    const expired = await api().get(`/api/subscriptions/${subscription.id}`).set(bearer(adminToken));
    assert.equal(expired.body.subscription.status, 'expired');
  });
});

describe('Invoices and QR payments', () => {
  test('owner submits a QR payment, admin confirms it, and the subscription becomes active', async () => {
    const store = await createStore();
    const subscription = await addSubscription(store.id, proPlan.id, false);
    assert.equal(subscription.status, 'past_due');
    const token = await storeTokenFor(store);
    const invoices = await api().get('/api/store/invoices').set(bearer(token));
    assert.equal(invoices.body.items.length, 1);
    const invoice = invoices.body.items[0];

    // The QR code is not set yet, so payment-info says so plainly.
    const info = await api().get('/api/store/payment-info').set(bearer(token));
    assert.equal(info.body.has_qr, false);

    // A payment without a screenshot is refused.
    const noScreenshot = await api()
      .post(`/api/store/invoices/${invoice.id}/payments`)
      .set(bearer(token))
      .field('reference_number', 'REF123');
    assert.equal(noScreenshot.status, 400);

    const sent = await api()
      .post(`/api/store/invoices/${invoice.id}/payments`)
      .set(bearer(token))
      .field('reference_number', 'REF123')
      .field('paid_on', new Date().toISOString().slice(0, 10))
      .attach('screenshot', tinyPng, 'shot.png');
    assert.equal(sent.status, 201, JSON.stringify(sent.body));
    assert.equal(sent.body.payment.status, 'pending');

    // A second payment while one waits is refused.
    const second = await api()
      .post(`/api/store/invoices/${invoice.id}/payments`)
      .set(bearer(token))
      .field('reference_number', 'REF124')
      .attach('screenshot', tinyPng, 'shot.png');
    assert.equal(second.status, 409);

    // The receipt shows waiting for confirmation.
    const receipt = await api().get(`/api/store/invoices/${invoice.id}`).set(bearer(token));
    assert.equal(receipt.body.invoice.latest_payment_status, 'pending');

    const payments = await api().get('/api/payments?status=pending').set(bearer(adminToken));
    const payment = payments.body.items.find((item) => item.invoice_id === invoice.id);
    assert.ok(payment);
    const confirmed = await api().post(`/api/payments/${payment.id}/confirm`).set(bearer(adminToken)).send({});
    assert.equal(confirmed.status, 200);
    const after = await api().get(`/api/subscriptions/${subscription.id}`).set(bearer(adminToken));
    assert.equal(after.body.subscription.status, 'active');
    const paidInvoice = await api().get(`/api/invoices/${invoice.id}`).set(bearer(adminToken));
    assert.equal(paidInvoice.body.invoice.status, 'paid');
  });

  test('admin rejects a payment with a reason, and the owner can send a new one', async () => {
    const store = await createStore();
    await addSubscription(store.id, proPlan.id, false);
    const token = await storeTokenFor(store);
    const invoices = await api().get('/api/store/invoices').set(bearer(token));
    const invoice = invoices.body.items[0];
    await api()
      .post(`/api/store/invoices/${invoice.id}/payments`)
      .set(bearer(token))
      .field('reference_number', 'REF200')
      .attach('screenshot', tinyPng, 'shot.png');
    const payments = await api().get('/api/payments?status=pending').set(bearer(adminToken));
    const payment = payments.body.items.find((item) => item.invoice_id === invoice.id);
    const rejected = await api().post(`/api/payments/${payment.id}/reject`).set(bearer(adminToken)).send({ reason: 'The screenshot is not readable.' });
    assert.equal(rejected.status, 200);
    assert.equal(rejected.body.payment.status, 'rejected');
    const resent = await api()
      .post(`/api/store/invoices/${invoice.id}/payments`)
      .set(bearer(token))
      .field('reference_number', 'REF201')
      .attach('screenshot', tinyPng, 'shot.png');
    assert.equal(resent.status, 201, JSON.stringify(resent.body));
  });

  test('admin records a payment by hand and the invoice is paid at once', async () => {
    const store = await createStore();
    await addSubscription(store.id, proPlan.id, false);
    const invoices = await api().get(`/api/invoices?store_id=${store.id}`).set(bearer(adminToken));
    const invoice = invoices.body.items[0];
    const recorded = await api()
      .post(`/api/invoices/${invoice.id}/payments`)
      .set(bearer(adminToken))
      .field('reference_number', 'CASH001')
      .field('paid_on', new Date().toISOString().slice(0, 10))
      .attach('screenshot', tinyPng, 'shot.png');
    assert.equal(recorded.status, 201, JSON.stringify(recorded.body));
    assert.equal(recorded.body.payment.status, 'confirmed');
    assert.equal(recorded.body.invoice.status, 'paid');
  });

  test('only full payments are possible: the payment amount is always the invoice amount', async () => {
    const store = await createStore();
    await addSubscription(store.id, proPlan.id, false);
    const token = await storeTokenFor(store);
    const invoices = await api().get('/api/store/invoices').set(bearer(token));
    const invoice = invoices.body.items[0];
    const sent = await api()
      .post(`/api/store/invoices/${invoice.id}/payments`)
      .set(bearer(token))
      .field('reference_number', 'REF300')
      .attach('screenshot', tinyPng, 'shot.png');
    assert.equal(sent.body.payment.amount, '100.00');
  });

  test('extend adds months without payment and voids the unpaid invoice', async () => {
    const store = await createStore();
    const subscription = await addSubscription(store.id, proPlan.id, false);
    const extended = await api().post(`/api/subscriptions/${subscription.id}/extend`).set(bearer(adminToken)).send({ months: 2 });
    assert.equal(extended.status, 200, JSON.stringify(extended.body));
    assert.equal(extended.body.subscription.status, 'active');
    const invoices = await api().get(`/api/invoices?store_id=${store.id}`).set(bearer(adminToken));
    assert.equal(invoices.body.items[0].status, 'void');
  });

  test('a store cannot pay another store invoice', async () => {
    const storeA = await createStore();
    const storeB = await createStore();
    await addSubscription(storeA.id, proPlan.id, false);
    const tokenB = await storeTokenFor(storeB);
    const invoices = await api().get(`/api/invoices?store_id=${storeA.id}`).set(bearer(adminToken));
    const invoice = invoices.body.items[0];
    const attempt = await api()
      .post(`/api/store/invoices/${invoice.id}/payments`)
      .set(bearer(tokenB))
      .field('reference_number', 'REF400')
      .attach('screenshot', tinyPng, 'shot.png');
    assert.equal(attempt.status, 404);
  });
});
