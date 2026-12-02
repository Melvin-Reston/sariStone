// Images that must survive a redeploy live in the database, not on disk.
// Batch 1 stores only one such image: the payment QR code shown to store
// owners when they pay.
const db = require('../db');

const PAYMENT_QR_KEY = 'payment_qr';

async function readBrandingImage(key, client = db) {
  const result = await client.query('SELECT data, mime FROM branding_images WHERE key = $1', [key]);
  if (result.rowCount === 0) return null;
  return result.rows[0];
}

async function saveBrandingImage(key, image, client = db) {
  await client.query(
    `INSERT INTO branding_images (key, data, mime) VALUES ($1, $2, $3)
     ON CONFLICT (key) DO UPDATE SET data = EXCLUDED.data, mime = EXCLUDED.mime, updated_at = NOW()`,
    [key, image.buffer, image.mime]
  );
}

async function deleteBrandingImage(key, client = db) {
  await client.query('DELETE FROM branding_images WHERE key = $1', [key]);
}

async function brandingFlags(client = db) {
  const result = await client.query('SELECT key FROM branding_images');
  const keys = new Set(result.rows.map((row) => row.key));
  return { has_qr: keys.has(PAYMENT_QR_KEY) };
}

module.exports = { PAYMENT_QR_KEY, readBrandingImage, saveBrandingImage, deleteBrandingImage, brandingFlags };
