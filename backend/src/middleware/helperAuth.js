// Sign-in token for helpers (cashiers). Used only by the helper-facing
// routes (/api/helper/...). A store-owner token is not accepted here,
// and a helper token is not accepted on the store routes.
const jwt = require('jsonwebtoken');
const db = require('../db');
const { config } = require('../config');
const { unauthorized, forbidden } = require('../utils/httpError');

function signHelperToken(helper, expiresIn = config.jwtExpiresIn) {
  return jwt.sign({ sub: String(helper.id), kind: 'helper', tv: helper.token_version || 0 }, config.jwtSecret, { expiresIn });
}

// Requires "Authorization: Bearer <helper token>" and loads the helper
// into req.helper and its store into req.store, so the same controller
// functions used by store owners work unchanged.
async function requireHelper(req, res, next) {
  const header = req.headers.authorization || '';
  const token = header.startsWith('Bearer ') ? header.slice(7) : '';
  if (!token) throw unauthorized('Please sign in.', { code: 'NOT_SIGNED_IN' });

  let payload;
  try {
    payload = jwt.verify(token, config.jwtSecret);
  } catch {
    throw unauthorized('Your session has expired. Please sign in again.', { code: 'SESSION_EXPIRED' });
  }
  if (payload.kind !== 'helper') throw unauthorized('Please sign in as a helper.', { code: 'NOT_SIGNED_IN' });

  const result = await db.query(
    `SELECT h.id, h.store_id, h.full_name, h.username, h.is_active, h.must_change_password, h.token_version,
            st.id AS store_id, st.store_name, st.owner_name, st.email, st.username AS store_username,
            st.is_restricted, st.restriction_reason, st.token_version AS store_token_version,
            st.receipt_header, st.default_low_stock_level, st.trial_ends_at, st.parent_store_id
       FROM helpers h JOIN stores st ON st.id = h.store_id
      WHERE h.id = $1`,
    [Number(payload.sub)]
  );
  const row = result.rows[0];
  if (!row) throw unauthorized('Your session has ended. Please sign in again.', { code: 'SESSION_EXPIRED' });
  if (payload.tv !== undefined && payload.tv !== row.token_version) {
    throw unauthorized('Your session has ended. Please sign in again.', { code: 'SESSION_EXPIRED' });
  }
  if (!row.is_active) {
    throw forbidden('Your helper account is deactivated. Ask the store owner.', { code: 'HELPER_INACTIVE' });
  }
  if (row.is_restricted) {
    throw forbidden('Your account is restricted. Please contact the administrator.', {
      code: 'ACCOUNT_RESTRICTED',
      reason: row.restriction_reason,
    });
  }

  req.helper = {
    id: row.id,
    store_id: row.store_id,
    full_name: row.full_name,
    username: row.username,
    is_active: row.is_active,
    must_change_password: row.must_change_password,
  };
  req.store = {
    id: row.store_id,
    store_name: row.store_name,
    owner_name: row.owner_name,
    email: row.email,
    username: row.store_username,
    is_restricted: row.is_restricted,
    restriction_reason: row.restriction_reason,
    token_version: row.store_token_version,
    receipt_header: row.receipt_header,
    default_low_stock_level: row.default_low_stock_level,
    trial_ends_at: row.trial_ends_at,
    parent_store_id: row.parent_store_id,
  };
  next();
}

module.exports = { signHelperToken, requireHelper };
