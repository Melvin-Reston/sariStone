// Store sign-in and public sign-up. Admin accounts never use these routes.
// The store's own pages and profile live in storePortal.controller.js.
const crypto = require('crypto');
const db = require('../db');
const { config } = require('../config');
const { signStoreToken } = require('../middleware/storeAuth');
const { hashPassword, verifyPassword } = require('../utils/passwords');
const { logSystemActivity } = require('../utils/activity');
const { sendPasswordResetEmail } = require('../utils/mailer');
const { badRequest, unauthorized, forbidden, HttpError } = require('../utils/httpError');

const sha256 = (value) => crypto.createHash('sha256').update(value).digest('hex');

function minutesLeft(date) {
  return Math.max(1, Math.ceil((new Date(date).getTime() - Date.now()) / 60000));
}

// The username is derived from the email address, so a store owner never has to invent one.
// "juandelacruz@gmail.com" -> "juandelacruz". When it is taken, a number is added.
async function deriveUsername(email, client = db) {
  let base = email
    .split('@')[0]
    .toLowerCase()
    .replace(/[^a-z0-9._-]/g, '');
  if (base.length < 3) base = `store${base}`;
  if (base.length > 30) base = base.slice(0, 30);
  if (base.length === 0) base = 'store';

  let candidate = base;
  let suffix = 1;
  for (;;) {
    const taken = await client.query('SELECT 1 FROM stores WHERE username = $1', [candidate]);
    if (taken.rowCount === 0) return candidate;
    suffix += 1;
    candidate = `${base.slice(0, 30 - String(suffix).length)}${suffix}`;
  }
}

// The store details that are safe to send to the browser (never the password hash).
function publicStore(store) {
  return {
    id: store.id,
    store_name: store.store_name,
    owner_name: store.owner_name,
    email: store.email,
    username: store.username,
    mobile: store.mobile,
    address: store.address || '',
    must_change_password: Boolean(store.must_change_password),
    is_restricted: store.is_restricted,
    restriction_reason: store.restriction_reason || null,
    trial_ends_at: store.trial_ends_at || null,
    parent_store_id: store.parent_store_id ?? null,
    receipt_header: store.receipt_header || '',
    default_low_stock_level: store.default_low_stock_level === undefined || store.default_low_stock_level === null ? 0 : Number(store.default_low_stock_level),
  };
}

// POST /api/store-auth/register  (public sign-up)
// Creates the store account and signs the owner in straight away, so the next step
// (Choose Plan) already knows who they are. The plan itself is chosen afterwards.
async function register(req, res) {
  const body = req.valid.body;

  const username = await deriveUsername(body.email);
  const passwordHash = await hashPassword(body.password);

  const store = await db.withTransaction(async (client) => {
    const inserted = await client.query(
      `INSERT INTO stores (store_name, owner_name, email, mobile, address, username, password_hash, must_change_password)
       VALUES ($1, $2, $3, $4, $5, $6, $7, FALSE) RETURNING id`,
      [body.store_name, body.owner_name, body.email, body.mobile, body.address, username, passwordHash]
    );
    const storeId = inserted.rows[0].id;

    await logSystemActivity(
      {
        action: 'store.register',
        entityType: 'store',
        entityId: storeId,
        description: `Store ${body.store_name} (${username}) signed up`,
      },
      client
    );

    const found = await client.query('SELECT * FROM stores WHERE id = $1', [storeId]);
    return found.rows[0];
  });

  res.status(201).json({ store: publicStore(store), token: signStoreToken(store) });
}

// POST /api/store-auth/login   { login, password, remember_me? }
// Checks the sign-in details and returns a token for the store-facing routes (/api/store/...).
// With remember_me the token lasts 30 days instead of the usual 8 hours.
async function login(req, res) {
  const { login: loginValue, password, remember_me } = req.valid.body;
  const wrong = 'Incorrect username or password.';

  const result = await db.query(
    `SELECT id, store_name, owner_name, email, username, password_hash, must_change_password,
            is_restricted, restriction_reason, failed_attempts, locked_until, token_version
       FROM stores WHERE username = $1 OR email = $1`,
    [loginValue]
  );
  const store = result.rows[0];
  if (!store) throw unauthorized(wrong, { code: 'INVALID_CREDENTIALS' });

  if (store.locked_until && new Date(store.locked_until) > new Date()) {
    const minutes = minutesLeft(store.locked_until);
    throw new HttpError(423, `Too many wrong attempts. This account is locked. Try again in ${minutes} minute${minutes === 1 ? '' : 's'}.`, {
      code: 'ACCOUNT_LOCKED',
      locked_until: store.locked_until,
    });
  }

  const passwordIsCorrect = await verifyPassword(password, store.password_hash);

  if (!passwordIsCorrect) {
    const attempts = store.failed_attempts + 1;

    if (attempts >= config.maxFailedAttempts) {
      const locked = await db.query(
        `UPDATE stores SET failed_attempts = 0, locked_until = NOW() + ($1 || ' minutes')::interval
          WHERE id = $2 RETURNING locked_until`,
        [String(config.lockMinutes), store.id]
      );
      throw new HttpError(423, `Too many wrong attempts. This account is locked for ${config.lockMinutes} minutes.`, {
        code: 'ACCOUNT_LOCKED',
        locked_until: locked.rows[0].locked_until,
      });
    }

    await db.query('UPDATE stores SET failed_attempts = $1 WHERE id = $2', [attempts, store.id]);
    const left = config.maxFailedAttempts - attempts;
    throw unauthorized(`${wrong} ${left} attempt${left === 1 ? '' : 's'} left before the account is locked.`, {
      code: 'INVALID_CREDENTIALS',
      attempts_left: left,
    });
  }

  if (store.is_restricted) {
    throw forbidden('Your account is restricted. Please contact the administrator.', {
      code: 'ACCOUNT_RESTRICTED',
      reason: store.restriction_reason,
    });
  }

  const updated = await db.query(
    `UPDATE stores SET failed_attempts = 0, locked_until = NULL, last_login_at = NOW()
      WHERE id = $1 RETURNING *`,
    [store.id]
  );
  const signedIn = updated.rows[0];

  res.json({
    message: 'Sign-in details are correct.',
    token: signStoreToken(signedIn, remember_me ? '30d' : undefined),
    store: {
      id: signedIn.id,
      store_name: signedIn.store_name,
      owner_name: signedIn.owner_name,
      email: signedIn.email,
      username: signedIn.username,
      must_change_password: signedIn.must_change_password,
    },
  });
}

// POST /api/store-auth/forgot-password
// Always answers the same way, so nobody can use it to find out which emails have accounts.
async function forgotPassword(req, res) {
  const { email } = req.valid.body;
  const result = await db.query('SELECT * FROM stores WHERE email = $1 AND is_restricted = FALSE', [email]);
  const store = result.rows[0];

  if (store) {
    const token = crypto.randomBytes(32).toString('hex');

    // Only the hash is stored. Older unused links stop working.
    await db.query('UPDATE store_password_reset_tokens SET used_at = NOW() WHERE store_id = $1 AND used_at IS NULL', [store.id]);
    await db.query(
      `INSERT INTO store_password_reset_tokens (store_id, token_hash, expires_at)
       VALUES ($1, $2, NOW() + ($3 || ' minutes')::interval)`,
      [store.id, sha256(token), String(config.resetTokenMinutes)]
    );

    try {
      await sendPasswordResetEmail(
        { full_name: store.owner_name, email: store.email },
        `${config.frontendUrl}/store/reset-password?token=${token}`,
        'store owner'
      );
    } catch (error) {
      console.error('Could not send the password reset email:', error.message);
    }
  }

  res.json({ message: 'If that email belongs to a store account, a reset link has been sent.' });
}

// POST /api/store-auth/reset-password
async function resetPassword(req, res) {
  const { token, new_password } = req.valid.body;
  const invalid = () => badRequest('This reset link is not valid or has expired. Request a new one.', { code: 'INVALID_RESET_TOKEN' });

  const store = await db.withTransaction(async (client) => {
    // Marking the token as used and checking it happen in one step, so it can never work twice.
    const used = await client.query(
      `UPDATE store_password_reset_tokens SET used_at = NOW()
        WHERE token_hash = $1 AND used_at IS NULL AND expires_at > NOW()
        RETURNING store_id`,
      [sha256(token)]
    );
    if (used.rowCount === 0) throw invalid();

    const updated = await client.query(
      `UPDATE stores
          SET password_hash = $1, must_change_password = FALSE, failed_attempts = 0, locked_until = NULL,
              token_version = token_version + 1, updated_at = NOW()
        WHERE id = $2 AND is_restricted = FALSE
        RETURNING *`,
      [await hashPassword(new_password), used.rows[0].store_id]
    );
    if (updated.rowCount === 0) throw invalid();

    return updated.rows[0];
  });

  res.json({ message: 'Password updated. You can now sign in.', email: store.email });
}

module.exports = {
  publicStore,
  deriveUsername,
  register,
  login,
  forgotPassword,
  resetPassword,
};
