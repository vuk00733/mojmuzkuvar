# Application form

- `/` – application form (full name, email, phone, how you heard about us)
- `/admin` – password-protected list of applicants with an "Email sent" checkbox

## Run locally
```
npm install
npm run dev        # http://localhost:5173  and  http://localhost:5173/admin
```
Data is stored in an embedded Postgres in `.data/` (delete the folder to reset).
Admin login comes from `.env.local`: `ADMIN_USERNAME`, `ADMIN_PASSWORD`, `ADMIN_SESSION_SECRET`.

## Layout
- `src/App.jsx` form, `src/Admin.jsx` admin page
- `lib/routes.js` API logic, `lib/db.js` database, `lib/auth.js` login sessions, `lib/validate.js` shared validation
- `vite.config.js` serves the API locally; `api/*.js` are the same routes as Vercel functions for later

## Deploying later
Set `DATABASE_URL` (any Postgres, e.g. Neon) plus the three `ADMIN_*` variables in Vercel; the app then uses that database instead of `.data/`.

## Invitation emails (admin → "Pregledaj i pošalji poziv")
Without SMTP settings the app runs in test mode: emails are saved as HTML files in `.data/outbox/` and nobody receives them.
To really send, add to `.env.local` and restart:
```
SMTP_HOST=smtp.gmail.com
SMTP_PORT=587
SMTP_USER=you@gmail.com
SMTP_PASS=your-app-password
MAIL_FROM="Radionica paste <you@gmail.com>"
```
Statuses: `prijavljen` (applied) → `ceka` (queued, or a send failed) → `poslat` (invitation sent).

## Photos
`public/images/kolaz-*.jpg` are the collage images next to the story (chosen by the site owner).
To swap one, replace the file keeping its name.

## Hosting (Vercel)

Copy the values from `.env.production.local` (git-ignored, has fresh production admin credentials)
into Vercel → Settings → Environment Variables. On Vercel there is no test mode for email: without
`SMTP_*` settings, sending invitations is refused with a message in the admin.

| Variable | Purpose |
|---|---|
| `ADMIN_USERNAME`, `ADMIN_PASSWORD`, `ADMIN_SESSION_SECRET` | Admin login |
| `DATABASE_URL` | Postgres (set automatically when Neon is connected in Vercel) |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, `MAIL_FROM` | Sending email (Resend: `smtp.resend.com`, `465`, `resend`, API key) |
| `MAIL_REPLY_TO` | Where replies to invitations go (your own inbox) |
| `VITE_TURNSTILE_SITE_KEY`, `TURNSTILE_SECRET_KEY` | Cloudflare Turnstile on the form. Set both or neither. |

## Spam protection

- Hidden honeypot field: bots that fill it in get a fake success, nothing is stored.
- Forms sent less than 1.5 s after the page opened are refused.
- At most 10 applications per IP per hour (`rate_events` table).
- Admin login: after 5 wrong passwords from one IP, login is blocked for 15 minutes.
- Cloudflare Turnstile, when its keys are set (otherwise skipped, e.g. locally).
