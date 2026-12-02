// Sign-in token for store owners. Used only by the store-facing routes (/api/store/...).
const jwt = require('jsonwebtoken');
const db = require('../db');
const { config } = require('../config');
const { unauthorized, forbidden } = require('../utils/httpError');

function signStoreToken(store, expiresIn = config.jwtExpiresIn) {
  return jwt.sign({ sub: String(store.id), kind: 'store', tv: store.token_version || 0 }, config.jwtSecret, { expiresIn });
}

// Requires "Authorization: Bearer <store token>" and loads the store into req.store.
async function requireStore(req, res, next) {
  const header = req.headers.authorization || '';
  const token = header.startsWith('Bearer ') ? header.slice(7) : '';
  if (!token) throw unauthorized('Please sign in.', { code: 'NOT_SIGNED_IN' });

  let payload;
  try {
    payload = jwt.verify(token, config.jwtSecret);
  } catch {
    throw unauthorized('Your session has expired. Please sign in again.', { code: 'SESSION_EXPIRED' });
  }
  // An admin token is not accepted here.
  if (payload.kind !== 'store') throw unauthorized('Please sign in as a store owner.', { code: 'NOT_SIGNED_IN' });

  const result = await db.query(
    'SELECT id, store_name, owner_name, email, username, is_restricted, restriction_reason, token_version FROM stores WHERE id = $1',
    [Number(payload.sub)]
  );
  const store = result.rows[0];
  if (!store) throw unauthorized('Your session has ended. Please sign in again.', { code: 'SESSION_EXPIRED' });
  if (payload.tv !== undefined && payload.tv !== store.token_version) {
    throw unauthorized('Your session has ended. Please sign in again.', { code: 'SESSION_EXPIRED' });
  }
  if (store.is_restricted) {
    throw forbidden('Your account is restricted. Please contact the administrator.', {
      code: 'ACCOUNT_RESTRICTED',
      reason: store.restriction_reason,
    });
  }

  req.store = store;
  next();
}

module.exports = { signStoreToken, requireStore };
