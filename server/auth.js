// Sesi login dan hak akses API. Aktif hanya pada backend Postgres;
// mode file JSON (pengembangan lokal) berperilaku seperti sebelumnya.
import crypto from 'crypto';
import { db, usePostgres, findUserById } from './store.js';

const TTL_MS = 12 * 60 * 60 * 1000;

const secret = () => {
  const value = process.env.SESSION_SECRET || process.env.SUPABASE_SECRET_KEY || process.env.DATABASE_URL;
  return value || (fallbackSecret ||= crypto.randomBytes(32).toString('hex'));
};
let fallbackSecret = null;

const sign = (data) => crypto.createHmac('sha256', secret()).update(data).digest('base64url');

// Potongan hash password ikut disimpan: ganti/reset password mematikan sesi lama.
const passwordVersion = (user) => sign(`pw:${user.password}`).slice(0, 16);

export function createToken(user) {
  const data = Buffer.from(
    JSON.stringify({ uid: user.id, pv: passwordVersion(user), exp: Date.now() + TTL_MS })
  ).toString('base64url');
  return `${data}.${sign(data)}`;
}

function readToken(token) {
  const [data, signature] = String(token).split('.');
  if (!data || !signature) return null;
  const expected = Buffer.from(sign(data));
  const given = Buffer.from(signature);
  if (expected.length !== given.length || !crypto.timingSafeEqual(expected, given)) return null;
  const payload = JSON.parse(Buffer.from(data, 'base64url').toString());
  return payload.exp > Date.now() ? payload : null;
}

// Selain Super Admin, hanya daftar ini yang boleh diakses.
const CUSTOMER_ROUTES = [
  ['GET', /^\/products$/],
  ['GET', /^\/orders$/],
  ['GET', /^\/orders\/[^/]+$/],
  ['POST', /^\/orders$/],
  ['GET', /^\/dashboard\/stats$/],
  ['GET', /^\/inventory$/],
  ['GET', /^\/changes$/],
  ['POST', /^\/auth\/change-password$/],
];

const SUPER_ADMIN_ONLY = [
  ['POST', /^\/users(\/|$)/],
  ['PUT', /^\/users\//],
  ['POST', /^\/system\/reset$/],
];

const matches = (rules, req) => rules.some(([method, path]) => method === req.method && path.test(req.path));

export async function authenticate(req, res, next) {
  if (!usePostgres || (req.method === 'POST' && req.path === '/auth/login')) return next();

  const payload = readToken((req.headers.authorization || '').replace(/^Bearer /, ''));
  const user = payload && (await findUserById(payload.uid));
  if (!user || !user.active || payload.pv !== passwordVersion(user)) {
    return res.status(401).json({ error: 'Sesi tidak valid. Silakan login kembali.' });
  }

  if (user.must_change_password && req.path !== '/auth/change-password') {
    return res.status(403).json({ error: 'Ganti password terlebih dahulu' });
  }
  if (user.role === 'CUSTOMER' && !matches(CUSTOMER_ROUTES, req)) {
    return res.status(403).json({ error: 'Akses ditolak' });
  }
  if (user.role !== 'SUPER_ADMIN' && matches(SUPER_ADMIN_ONLY, req)) {
    return res.status(403).json({ error: 'Hanya Super Admin' });
  }

  req.user = user;
  next();
}
