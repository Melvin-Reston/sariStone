// Helper (cashier) sign-in, and the store owner's management of helpers.
// Helpers have no email and no password reset of their own: a new or
// replacement password is set by the store owner only.
const db = require('../db');
const { config } = require('../config');
const { signHelperToken } = require('../middleware/helperAuth');
const { hashPassword, verifyPassword } = require('../utils/passwords');
const { badRequest, unauthorized, forbidden, notFound, HttpError } = require('../utils/httpError');
const { publicStore } = require('./storeAuth.controller');

function minutesLeft(date) {
  return Math.max(1, Math.ceil((new Date(date).getTime() - Date.now()) / 60000));
}

// The helper details that are safe to send to the browser (never the hash).
function publicHelper(helper) {
  return {
    id: helper.id,
    store_id: helper.store_id,
    full_name: helper.full_name,
    username: helper.username,
    is_active: helper.is_active,
    must_change_password: Boolean(helper.must_change_password),
    last_login_at: helper.last_login_at || null,
    created_at: helper.created_at || null,
  };
}

// POST /api/helper-auth/login  { username, password }
// The username is unique within a store, not across stores, so more
// than one store may have a helper with the same username. Every
// matching row is tried: the one whose password matches is the helper
// signing in. When passwords also match in two stores, the earliest
// helper row wins; giving helpers different passwords avoids that.
async function login(req, res) {
  const { username, password } = req.valid.body;
  const wrong = 'Incorrect username or password.';

  const result = await db.query(
    `SELECT h.id, h.store_id, h.full_name, h.username, h.password_hash, h.is_active,
            h.must_change_password, h.failed_attempts, h.locked_until, h.token_version,
            st.store_name, st.is_restricted, st.restriction_reason
       FROM helpers h JOIN stores st ON st.id = h.store_id
      WHERE LOWER(h.username) = LOWER($1)
      ORDER BY h.id`,
    [username]
  );
  if (result.rowCount === 0) throw unauthorized(wrong, { code: 'INVALID_CREDENTIALS' });

  // With one matching helper the lockout rule below applies exactly.
  // With several, the password decides which helper is signing in.
  let helper = null;
  if (result.rows.length === 1) {
    helper = result.rows[0];
    if (helper.locked_until && new Date(helper.locked_until) > new Date()) {
      const minutes = minutesLeft(helper.locked_until);
      throw new HttpError(423, `Too many wrong attempts. This account is locked. Try again in ${minutes} minute${minutes === 1 ? '' : 's'}.`, {
        code: 'ACCOUNT_LOCKED',
        locked_until: helper.locked_until,
      });
    }
    if (!(await verifyPassword(password, helper.password_hash))) {
      helper = null;
    }
  } else {
    for (const row of result.rows) {
      if (row.locked_until && new Date(row.locked_until) > new Date()) continue;
      if (await verifyPassword(password, row.password_hash)) {
        helper = row;
        break;
      }
    }
  }

  if (!helper) {
    // Wrong password: count it on the matching rows. A single helper
    // locks after 5 wrong attempts for 15 minutes, as store owners do.
    if (result.rows.length === 1) {
      const single = result.rows[0];
      const attempts = single.failed_attempts + 1;
      if (attempts >= config.maxFailedAttempts) {
        const locked = await db.query(
          `UPDATE helpers SET failed_attempts = 0, locked_until = NOW() + ($1 || ' minutes')::interval
            WHERE id = $2 RETURNING locked_until`,
          [String(config.lockMinutes), single.id]
        );
        throw new HttpError(423, `Too many wrong attempts. This account is locked for ${config.lockMinutes} minutes.`, {
          code: 'ACCOUNT_LOCKED',
          locked_until: locked.rows[0].locked_until,
        });
      }
      await db.query('UPDATE helpers SET failed_attempts = $1 WHERE id = $2', [attempts, single.id]);
      const left = config.maxFailedAttempts - attempts;
      throw unauthorized(`${wrong} ${left} attempt${left === 1 ? '' : 's'} left before the account is locked.`, {
        code: 'INVALID_CREDENTIALS',
        attempts_left: left,
      });
    }
    await db.query('UPDATE helpers SET failed_attempts = failed_attempts + 1 WHERE LOWER(username) = LOWER($1)', [username]);
    throw unauthorized(wrong, { code: 'INVALID_CREDENTIALS' });
  }

  if (!helper.is_active) {
    throw forbidden('Your helper account is deactivated. Ask the store owner.', { code: 'HELPER_INACTIVE' });
  }
  if (helper.is_restricted) {
    throw forbidden('Your account is restricted. Please contact the administrator.', {
      code: 'ACCOUNT_RESTRICTED',
      reason: helper.restriction_reason,
    });
  }

  const updated = await db.query(
    `UPDATE helpers SET failed_attempts = 0, locked_until = NULL, last_login_at = NOW()
      WHERE id = $1 RETURNING *`,
    [helper.id]
  );
  const signedIn = updated.rows[0];

  const storeRow = await db.query('SELECT * FROM stores WHERE id = $1', [signedIn.store_id]);
  res.json({
    message: 'Sign-in details are correct.',
    token: signHelperToken(signedIn),
    helper: publicHelper(signedIn),
    store: publicStore(storeRow.rows[0]),
  });
}

// GET /api/helper/me — the signed-in helper and its store.
async function getMe(req, res) {
  const helperRow = await db.query('SELECT * FROM helpers WHERE id = $1', [req.helper.id]);
  const storeRow = await db.query('SELECT * FROM stores WHERE id = $1', [req.store.id]);
  res.json({ helper: publicHelper(helperRow.rows[0]), store: publicStore(storeRow.rows[0]) });
}

// POST /api/helper/change-password — a helper changes its own password.
// The owner-only reset (below) is the only other way a helper password changes.
async function changePassword(req, res) {
  const { current_password, new_password } = req.valid.body;
  const result = await db.query('SELECT password_hash FROM helpers WHERE id = $1', [req.helper.id]);
  const matches = await verifyPassword(current_password, result.rows[0].password_hash);
  if (!matches) {
    throw badRequest('Current password is incorrect.', { errors: { current_password: 'Current password is incorrect.' } });
  }
  if (current_password === new_password) {
    throw badRequest('Choose a new password that is different from the current one.', {
      errors: { new_password: 'Choose a password that is different from the current one.' },
    });
  }
  const updated = await db.query(
    `UPDATE helpers SET password_hash = $1, must_change_password = FALSE, token_version = token_version + 1, updated_at = NOW()
      WHERE id = $2 RETURNING *`,
    [await hashPassword(new_password), req.helper.id]
  );
  const helper = updated.rows[0];
  const storeRow = await db.query('SELECT * FROM stores WHERE id = $1', [req.store.id]);
  res.json({ message: 'Password changed.', token: signHelperToken(helper), helper: publicHelper(helper), store: publicStore(storeRow.rows[0]) });
}

// ---------- Owner management (store routes, req.store is the owner) ----------

async function findHelper(id, storeId, client = db) {
  const result = await client.query('SELECT * FROM helpers WHERE id = $1 AND store_id = $2', [id, storeId]);
  if (result.rowCount === 0) throw notFound('Helper not found.');
  return result.rows[0];
}

// GET /api/store/helpers
async function listHelpers(req, res) {
  const result = await db.query(
    'SELECT * FROM helpers WHERE store_id = $1 ORDER BY full_name, id',
    [req.store.id]
  );
  res.json({ items: result.rows.map(publicHelper) });
}

// GET /api/store/helpers/:id
async function getHelper(req, res) {
  res.json({ helper: publicHelper(await findHelper(req.valid.params.id, req.store.id)) });
}

// POST /api/store/helpers — the owner creates a helper with a temporary password.
async function createHelper(req, res) {
  const body = req.valid.body;
  const inserted = await db.query(
    `INSERT INTO helpers (store_id, full_name, username, password_hash, must_change_password)
     VALUES ($1, $2, $3, $4, TRUE) RETURNING *`,
    [req.store.id, body.full_name, body.username.toLowerCase(), await hashPassword(body.temporary_password)]
  );
  res.status(201).json({ helper: publicHelper(inserted.rows[0]) });
}

// PATCH /api/store/helpers/:id — deactivate or reactivate. Deactivating
// signs the helper out everywhere (token_version + 1).
async function updateHelper(req, res) {
  const { id } = req.valid.params;
  await findHelper(id, req.store.id);
  const updated = await db.query(
    `UPDATE helpers SET is_active = $1, token_version = token_version + 1, updated_at = NOW()
      WHERE id = $2 AND store_id = $3 RETURNING *`,
    [req.valid.body.is_active, id, req.store.id]
  );
  res.json({ helper: publicHelper(updated.rows[0]) });
}

// POST /api/store/helpers/:id/reset-password — owner-only reset. The
// helper must change it on next sign-in flow via its own password change,
// and every existing helper session ends (token_version + 1).
async function resetHelperPassword(req, res) {
  const { id } = req.valid.params;
  await findHelper(id, req.store.id);
  const updated = await db.query(
    `UPDATE helpers
        SET password_hash = $1, must_change_password = TRUE, failed_attempts = 0, locked_until = NULL,
            token_version = token_version + 1, updated_at = NOW()
      WHERE id = $2 AND store_id = $3 RETURNING *`,
    [await hashPassword(req.valid.body.temporary_password), id, req.store.id]
  );
  res.json({ helper: publicHelper(updated.rows[0]), message: 'Helper password reset.' });
}

module.exports = {
  publicHelper,
  login,
  getMe,
  changePassword,
  listHelpers,
  getHelper,
  createHelper,
  updateHelper,
  resetHelperPassword,
};
