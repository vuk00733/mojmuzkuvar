import { createHmac, timingSafeEqual } from 'node:crypto';

const COOKIE = 'admin_session';
const MAX_AGE = 60 * 60 * 8; // 8 hours

function secret() {
  const s = process.env.ADMIN_SESSION_SECRET;
  if (!s || s.length < 16) throw new Error('ADMIN_SESSION_SECRET must be set (16+ chars)');
  return s;
}

function safeEqual(a, b) {
  const ha = createHmac('sha256', 'cmp').update(String(a)).digest();
  const hb = createHmac('sha256', 'cmp').update(String(b)).digest();
  return timingSafeEqual(ha, hb);
}

export function checkCredentials(username, password) {
  const u = process.env.ADMIN_USERNAME, p = process.env.ADMIN_PASSWORD;
  if (!u || !p) throw new Error('ADMIN_USERNAME and ADMIN_PASSWORD must be set');
  // Evaluate both so timing doesn't reveal which one was wrong.
  const okU = safeEqual(username, u), okP = safeEqual(password, p);
  return okU && okP;
}

const sign = (payload) => createHmac('sha256', secret()).update(payload).digest('base64url');

export function sessionCookie() {
  const exp = String(Date.now() + MAX_AGE * 1000);
  const secure = process.env.NODE_ENV === 'production' ? '; Secure' : '';
  return `${COOKIE}=${exp}.${sign(exp)}; HttpOnly; SameSite=Strict; Path=/; Max-Age=${MAX_AGE}${secure}`;
}

export const clearCookie = () => `${COOKIE}=; HttpOnly; SameSite=Strict; Path=/; Max-Age=0`;

export function isAuthenticated(headers) {
  const raw = (headers.cookie || '').split(';').map((c) => c.trim()).find((c) => c.startsWith(COOKIE + '='));
  if (!raw) return false;
  const [exp, sig] = raw.slice(COOKIE.length + 1).split('.');
  if (!exp || !sig || !safeEqual(sig, sign(exp))) return false;
  return Number(exp) > Date.now();
}
