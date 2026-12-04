// Abuse protection: per-IP rate limits stored in the database (works across serverless instances)
// and optional Cloudflare Turnstile verification for the public form.

// The visitor's IP. On Vercel, x-real-ip / x-forwarded-for are set by the platform itself.
export function clientIp(headers = {}, socketIp = '') {
  const forwarded = String(headers['x-forwarded-for'] || '').split(',')[0].trim();
  return String(headers['x-real-ip'] || '').trim() || forwarded || socketIp || 'unknown';
}

// True when `key` already has `max` events of this kind within the last `minutes`.
export async function tooMany(db, kind, key, max, minutes) {
  const { rows } = await db.query(
    `SELECT count(*)::int AS n FROM rate_events
     WHERE kind = $1 AND key = $2 AND created_at > now() - make_interval(mins => $3::int)`,
    [kind, key, minutes]
  );
  return rows[0].n >= max;
}

export async function recordEvent(db, kind, key) {
  await db.query(`INSERT INTO rate_events (kind, key) VALUES ($1, $2)`, [kind, key]);
  // Keep the table small: now and then drop events older than a day.
  if (Math.random() < 0.05) await db.query(`DELETE FROM rate_events WHERE created_at < now() - interval '1 day'`);
}

export async function clearEvents(db, kind, key) {
  await db.query(`DELETE FROM rate_events WHERE kind = $1 AND key = $2`, [kind, key]);
}

export const turnstileEnabled = () => Boolean(process.env.TURNSTILE_SECRET_KEY);

// Asks Cloudflare whether the token from the form's Turnstile widget is genuine.
export async function verifyTurnstile(token, ip) {
  if (!token || typeof token !== 'string' || token.length > 2048) return false;
  const form = new URLSearchParams({ secret: process.env.TURNSTILE_SECRET_KEY, response: token });
  if (ip && ip !== 'unknown') form.set('remoteip', ip);
  try {
    const res = await fetch('https://challenges.cloudflare.com/turnstile/v0/siteverify', {
      method: 'POST',
      body: form,
      signal: AbortSignal.timeout(8000),
    });
    const data = await res.json();
    return data.success === true;
  } catch (err) {
    console.error('Turnstile verification failed to run', err?.message || err);
    return false;
  }
}
