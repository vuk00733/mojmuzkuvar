// Uses a real Postgres when DATABASE_URL is set; otherwise an embedded Postgres (PGlite)
// stored in ./.data so the app runs locally with no setup.
let dbPromise;

async function connect() {
  let db;
  if (process.env.DATABASE_URL) {
    const { default: pg } = await import('pg');
    db = new pg.Pool({ connectionString: process.env.DATABASE_URL });
  } else if (process.env.VERCEL) {
    // Hosted without a database: the local file database can't work there, so say what's missing.
    throw new Error('DATABASE_URL is not set: connect a Postgres database (Neon) to the Vercel project.');
  } else {
    const { PGlite } = await import('@electric-sql/pglite');
    const { mkdirSync } = await import('node:fs');
    mkdirSync('./.data', { recursive: true });
    db = new PGlite('./.data/pglite');
  }
  await db.query(`CREATE TABLE IF NOT EXISTS applications (
    id SERIAL PRIMARY KEY,
    full_name TEXT NOT NULL,
    email TEXT NOT NULL,
    phone TEXT NOT NULL,
    heard_about TEXT NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
  )`);
  await db.query(`ALTER TABLE applications ADD COLUMN IF NOT EXISTS email_sent_at TIMESTAMPTZ`);
  await db.query(`ALTER TABLE applications ALTER COLUMN phone DROP NOT NULL`);
  await db.query(`ALTER TABLE applications ALTER COLUMN heard_about DROP NOT NULL`);
  // Names of the other people coming with the contact person.
  await db.query(`ALTER TABLE applications ADD COLUMN IF NOT EXISTS guests TEXT[] NOT NULL DEFAULT '{}'`);
  await db.query(`CREATE UNIQUE INDEX IF NOT EXISTS applications_email_unique ON applications (lower(email))`);
  // Invitation status: prijavljen (applied) → ceka (queued, or a send failed) → poslat (invite sent, at email_sent_at).
  await db.query(`ALTER TABLE applications ADD COLUMN IF NOT EXISTS status TEXT NOT NULL DEFAULT 'prijavljen'`);
  await db.query(`ALTER TABLE applications ADD COLUMN IF NOT EXISTS last_error TEXT`);
  await db.query(`UPDATE applications SET status = 'poslat' WHERE email_sent_at IS NOT NULL AND status = 'prijavljen'`);
  await db.query(`CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY, value JSONB NOT NULL)`);
  // Rate-limit events (failed logins, form submissions) per IP.
  await db.query(`CREATE TABLE IF NOT EXISTS rate_events (
    id SERIAL PRIMARY KEY,
    kind TEXT NOT NULL,
    key TEXT NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
  )`);
  await db.query(`CREATE INDEX IF NOT EXISTS rate_events_lookup ON rate_events (kind, key, created_at)`);
  return db;
}

export function getDb() {
  dbPromise ??= connect().catch((e) => { dbPromise = undefined; throw e; });
  return dbPromise;
}
