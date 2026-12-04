CREATE TABLE IF NOT EXISTS applications (
  id          SERIAL PRIMARY KEY,
  full_name   TEXT NOT NULL,
  email       TEXT NOT NULL,
  phone       TEXT,
  heard_about TEXT,
  guests      TEXT[] NOT NULL DEFAULT '{}',
  email_sent_at TIMESTAMPTZ,
  created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Email is unique, case-insensitive. This also rules out any repeat email+phone pair.
CREATE UNIQUE INDEX IF NOT EXISTS applications_email_unique ON applications (lower(email));
