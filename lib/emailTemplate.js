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

Vidimo se uskoro!`,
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

  // Table layout and inline styles, so it looks the same in Gmail, Outlook and Apple Mail.
  const html = `<!DOCTYPE html>
<html lang="sr-Latn"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>${escapeHtml(subject)}</title></head>
<body style="margin:0;padding:0;background:#f2b61f;">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f2b61f;">
<tr><td align="center" style="padding:36px 16px;">
  <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:560px;">
    <tr><td style="padding:0 6px 22px;font-family:Georgia,'Times New Roman',serif;font-style:italic;font-weight:bold;font-size:30px;line-height:1.1;color:#1f3a2a;">
      Radionica sveže paste
    </td></tr>
    <tr><td style="background:#fff4d2;border-radius:10px;padding:10px;">
      <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border:2px dotted #e3cd8c;border-radius:6px;">
        <tr><td style="padding:30px 28px 18px;font-family:'Helvetica Neue',Arial,sans-serif;font-size:16px;line-height:1.6;color:#1f3a2a;">
          ${paragraphs}
        </td></tr>
      </table>
    </td></tr>
    <tr><td style="padding:18px 6px 0;font-family:'Helvetica Neue',Arial,sans-serif;font-size:12px;line-height:1.5;color:#5c4a10;">
      ${FOOTER}
    </td></tr>
  </table>
</td></tr>
</table>
</body></html>`;

  return { subject, html, text: `${body.trim()}\n\n--\n${FOOTER}\n` };
}
