// Framework-agnostic API: each route takes { method, body, headers } and returns { status, json, headers? }.
// Wired up by the Vite dev server (vite.config.js) locally and by api/*.js on Vercel.
import { getDb } from './db.js';
import { normalize, validate } from './validate.js';
import { DEFAULT_TEMPLATE, LIMITS, renderInvite } from './emailTemplate.js';
import { MAIL_NOT_CONFIGURED, mailMode, sendMail } from './mailer.js';
import { clearEvents, recordEvent, tooMany, turnstileEnabled, verifyTurnstile } from './security.js';
import { checkCredentials, sessionCookie, clearCookie, isAuthenticated } from './auth.js';

const methodNotAllowed = { status: 405, json: { error: 'Metoda nije dozvoljena' } };
const unauthorized = { status: 401, json: { error: 'Niste prijavljeni' } };

// Spam protection limits.
const APPLY_LIMIT = { max: 10, minutes: 60 };      // applications per IP per hour
const LOGIN_LIMIT = { max: 5, minutes: 15 };       // failed admin logins per IP
const MIN_FILL_MS = 1500;                          // faster than this is a bot

async function apply({ method, body, ip = 'unknown' }) {
  if (method !== 'POST') return methodNotAllowed;

  // Honeypot: a field people never see. Bots fill it in; pretend it worked and store nothing.
  if (typeof body?.website === 'string' && body.website.trim()) return { status: 201, json: { id: 0 } };

  // Filled in impossibly fast (or sent without the form at all).
  const elapsed = Number(body?.elapsedMs);
  if (!Number.isFinite(elapsed) || elapsed < MIN_FILL_MS)
    return { status: 400, json: { errors: { form: 'Prijava je poslata prebrzo. Sačekaj trenutak i pokušaj ponovo.' } } };

  const data = normalize(body);
  const errors = validate(data);
  if (Object.keys(errors).length) return { status: 400, json: { errors } };

  if (turnstileEnabled() && !(await verifyTurnstile(body?.turnstileToken, ip)))
    return { status: 400, json: { errors: { form: 'Provera da nisi robot nije uspela. Osveži stranicu i pokušaj ponovo.' }, turnstileFailed: true } };

  const db = await getDb();
  if (await tooMany(db, 'apply', ip, APPLY_LIMIT.max, APPLY_LIMIT.minutes))
    return { status: 429, json: { errors: { form: 'Previše prijava sa ove mreže. Pokušaj ponovo za sat vremena.' } } };
  await recordEvent(db, 'apply', ip);
  const { rows } = await db.query(
    `INSERT INTO applications (full_name, email, phone, heard_about, guests)
     VALUES ($1, $2, $3, $4, $5::text[]) ON CONFLICT DO NOTHING RETURNING id`,
    [data.fullName, data.email, data.phone || null, data.heardAbout || null, data.guests]
  );
  if (rows.length === 0)
    return { status: 409, json: { errors: { email: 'Prijava sa ovom email adresom je već zabeležena.' } } };
  return { status: 201, json: { id: rows[0].id } };
}

async function login({ method, body, ip = 'unknown' }) {
  if (method !== 'POST') return methodNotAllowed;
  const db = await getDb();
  if (await tooMany(db, 'login_fail', ip, LOGIN_LIMIT.max, LOGIN_LIMIT.minutes))
    return { status: 429, json: { error: 'Previše neuspešnih pokušaja. Pokušaj ponovo za 15 minuta.' } };
  if (!checkCredentials(body?.username ?? '', body?.password ?? '')) {
    await recordEvent(db, 'login_fail', ip);
    return { status: 401, json: { error: 'Pogrešno korisničko ime ili lozinka.' } };
  }
  await clearEvents(db, 'login_fail', ip);
  return { status: 200, json: { ok: true }, headers: { 'Set-Cookie': sessionCookie() } };
}

async function logout({ method }) {
  if (method !== 'POST') return methodNotAllowed;
  return { status: 200, json: { ok: true }, headers: { 'Set-Cookie': clearCookie() } };
}

async function session({ headers }) {
  return { status: 200, json: { authenticated: isAuthenticated(headers) } };
}

export const STATUSES = ['prijavljen', 'ceka', 'poslat'];

const idList = (ids) =>
  Array.isArray(ids) && ids.length > 0 && ids.length <= 1000 && ids.every((n) => Number.isInteger(n)) ? ids : null;

const APP_COLUMNS = `id, full_name, email, phone, heard_about, guests, created_at, email_sent_at, status, last_error`;

async function applications({ method, body, headers }) {
  if (!isAuthenticated(headers)) return unauthorized;
  const db = await getDb();
  if (method === 'GET') {
    const { rows } = await db.query(`SELECT ${APP_COLUMNS} FROM applications ORDER BY created_at DESC`);
    return { status: 200, json: { applications: rows } };
  }
  // Manual status change for several applications at once.
  if (method === 'PATCH') {
    const ids = idList(body?.ids);
    if (!ids || !STATUSES.includes(body?.status))
      return { status: 400, json: { error: 'Očekuje se { ids, status }' } };
    const { rows } = await db.query(
      `UPDATE applications
       SET status = $2,
           email_sent_at = CASE WHEN $2 = 'poslat' THEN COALESCE(email_sent_at, now()) ELSE NULL END,
           last_error = NULL
       WHERE id = ANY($1::int[]) RETURNING ${APP_COLUMNS}`,
      [ids, body.status]
    );
    return { status: 200, json: { applications: rows } };
  }
  // Permanent delete (spam, duplicates, test entries).
  if (method === 'DELETE') {
    const ids = idList(body?.ids);
    if (!ids) return { status: 400, json: { error: 'Niste izabrali nijednu prijavu.' } };
    const { rows } = await db.query(`DELETE FROM applications WHERE id = ANY($1::int[]) RETURNING id`, [ids]);
    return { status: 200, json: { deleted: rows.map((r) => r.id) } };
  }
  return methodNotAllowed;
}

async function loadTemplate(db) {
  const { rows } = await db.query(`SELECT value FROM settings WHERE key = 'invite_template'`);
  return rows[0]?.value || DEFAULT_TEMPLATE;
}

function cleanTemplate(t) {
  const subject = String(t?.subject ?? '').trim();
  const body = String(t?.body ?? '').replace(/\r\n/g, '\n').trim();
  if (!subject || subject.length > LIMITS.subject) return { error: 'Naslov mejla je obavezan (do 200 znakova).' };
  if (!body || body.length > LIMITS.body) return { error: 'Tekst mejla je obavezan (do 10.000 znakova).' };
  return { template: { subject, body } };
}

async function saveTemplate(db, template) {
  await db.query(
    `INSERT INTO settings (key, value) VALUES ('invite_template', $1::jsonb)
     ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value`,
    [JSON.stringify(template)]
  );
}

async function template({ method, body, headers }) {
  if (!isAuthenticated(headers)) return unauthorized;
  const db = await getDb();
  if (method === 'GET')
    return { status: 200, json: { template: await loadTemplate(db), defaultTemplate: DEFAULT_TEMPLATE, mailMode: mailMode() } };
  if (method === 'PUT') {
    const { template: t, error } = cleanTemplate(body);
    if (error) return { status: 400, json: { error } };
    await saveTemplate(db, t);
    return { status: 200, json: { template: t } };
  }
  return methodNotAllowed;
}

// Sends the invitation to every selected application. Each one is queued first ("ceka"),
// then moves to "poslat" on success; a failure stays queued with the error, ready to retry.
async function invitations({ method, body, headers }) {
  if (!isAuthenticated(headers)) return unauthorized;
  if (method !== 'POST') return methodNotAllowed;
  const ids = idList(body?.ids);
  if (!ids) return { status: 400, json: { error: 'Niste izabrali nijednu prijavu.' } };
  const { template: t, error } = cleanTemplate(body?.template);
  if (error) return { status: 400, json: { error } };
  if (mailMode() === 'missing') return { status: 503, json: { error: MAIL_NOT_CONFIGURED } };

  const db = await getDb();
  await saveTemplate(db, t);
  const { rows } = await db.query(
    `UPDATE applications SET status = 'ceka', last_error = NULL WHERE id = ANY($1::int[]) RETURNING ${APP_COLUMNS}`,
    [ids]
  );

  const sent = [], failed = [];
  for (const app of rows) {
    const mail = renderInvite(t, app);
    try {
      await sendMail({ to: app.email, ...mail });
      await db.query(`UPDATE applications SET status = 'poslat', email_sent_at = now(), last_error = NULL WHERE id = $1`, [app.id]);
      sent.push(app.id);
    } catch (err) {
      const message = String(err?.message || err).slice(0, 300);
      console.error('Invite failed for', app.email, message);
      await db.query(`UPDATE applications SET last_error = $2 WHERE id = $1`, [app.id, message]);
      failed.push({ id: app.id, email: app.email, error: message });
    }
  }
  return { status: 200, json: { sent: sent.length, failed, mailMode: mailMode() } };
}

export const routes = {
  '/api/apply': apply,
  '/api/admin/login': login,
  '/api/admin/logout': logout,
  '/api/admin/session': session,
  '/api/admin/applications': applications,
  '/api/admin/template': template,
  '/api/admin/invitations': invitations,
};

export async function runRoute(route, req) {
  try {
    return await route(req);
  } catch (err) {
    console.error('API error', err);
    return { status: 500, json: { error: 'Nešto nije u redu. Pokušaj ponovo.' } };
  }
}
