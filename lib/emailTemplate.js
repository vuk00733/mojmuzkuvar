// The invitation email: placeholders, default text and the HTML layout.
// Shared by the admin preview (browser) and the sender (server), so the preview is exactly what is sent.
import { plural } from './plural.js';

export const PLACEHOLDERS = [
  { key: '{ime}', label: 'Ime kontakt osobe', example: 'Jelena' },
  { key: '{ime_i_prezime}', label: 'Ime i prezime kontakt osobe', example: 'Jelena Petrović' },
  { key: '{osobe}', label: 'Svi iz prijave, nabrojani', example: 'Jelena Petrović, Marko Jovanović' },
  { key: '{broj_osoba}', label: 'Broj osoba, npr. „2 osobe“', example: '2 osobe' },
];

export const DEFAULT_TEMPLATE = {
  subject: 'Pozivamo vas na radionicu sveže paste',
  body: `Zdravo {ime},

hvala vam na prijavi! Sa radošću vas pozivamo na našu radionicu pravljenja sveže paste.

Kada: [datum i vreme]
Gde: [adresa]

Poziv važi za {broj_osoba}: {osobe}.

Zajedno ćemo umesiti testo, razvući ga i oblikovati pastu. Namirnice i pribor obezbeđujemo mi, a vi ponesite dobro raspoloženje.

Ako imate pitanja, samo odgovorite na ovaj mejl.

Vidimo se uskoro!

Ksenija`,
};

export const LIMITS = { subject: 200, body: 10000 };

export function personCount(app) {
  const n = 1 + (app.guests?.length || 0);
  return `${n} ${plural(n, 'osobu', 'osobe', 'osoba')}`;
}

export function fillPlaceholders(text, app) {
  const values = {
    '{ime}': app.full_name.split(' ')[0],
    '{ime_i_prezime}': app.full_name,
    '{osobe}': [app.full_name, ...(app.guests || [])].join(', '),
    '{broj_osoba}': personCount(app),
  };
  return text.replace(/\{[a-z_]+\}/g, (m) => values[m] ?? m);
}

// Bracketed bits like [datum i vreme] that were meant to be replaced by hand.
export const unfilledFields = (text) => [...new Set(text.match(/\[[^\]\n]{1,60}\]/g) || [])];

// Placeholders that don't exist, e.g. {imee}.
export const unknownPlaceholders = (text) =>
  [...new Set(text.match(/\{[^}\n]{1,40}\}/g) || [])].filter((p) => !PLACEHOLDERS.some((k) => k.key === p));

const escapeHtml = (s) =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

const FOOTER = 'Ovaj mejl ste dobili jer ste se prijavili na radionicu sveže paste.';

export function renderInvite(template, app) {
  const subject = fillPlaceholders(template.subject, app);
  const body = fillPlaceholders(template.body, app);

  const paragraphs = body
    .trim()
    .split(/\n\s*\n/)
    .map((p) => `<p style="margin:0 0 16px;">${escapeHtml(p.trim()).replace(/\n/g, '<br>')}</p>`)
    .join('');

  // Deliberately looks like a personal letter, not a newsletter: plain white page, ordinary text,
  // no header banner or buttons. Gmail is then more likely to put it in Primary instead of Promotions.
  // Inline styles and a single table so it renders the same in Gmail, Outlook and Apple Mail.
  const html = `<!DOCTYPE html>
<html lang="sr-Latn"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${escapeHtml(subject)}</title></head>
<body style="margin:0;padding:0;background:#ffffff;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#ffffff;">
<tr><td style="padding:24px 16px;">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;border-top:3px solid #f2b61f;">
    <tr><td style="padding:22px 2px 0;font-family:Arial,Helvetica,sans-serif;font-size:15px;line-height:1.6;color:#222222;">
      ${paragraphs}
    </td></tr>
    <tr><td style="padding:14px 2px 0;font-family:Arial,Helvetica,sans-serif;font-size:12px;line-height:1.5;color:#888888;">
      ${FOOTER}
    </td></tr>
  </table>
</td></tr>
</table>
</body></html>`;

  return { subject, html, text: `${body.trim()}\n\n--\n${FOOTER}\n` };
}
