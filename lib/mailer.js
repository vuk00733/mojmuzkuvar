// Sends email over SMTP when SMTP_HOST is set.
// Locally without SMTP it runs in test mode: nothing leaves the computer, each email is saved
// as an .html file in .data/outbox. When hosted (Vercel or NODE_ENV=production) there is no
// test mode: without SMTP settings sending is refused with a clear message.
import { mkdir, writeFile } from 'node:fs/promises';

let transport;

const isHosted = () => Boolean(process.env.VERCEL) || process.env.NODE_ENV === 'production';

// smtp: real sending; outbox: local test mode; missing: hosted but SMTP not configured.
export const mailMode = () => (process.env.SMTP_HOST ? 'smtp' : isHosted() ? 'missing' : 'outbox');

export const MAIL_NOT_CONFIGURED = 'Slanje mejlova nije podešeno: dodaj SMTP podešavanja (SMTP_HOST, SMTP_USER, SMTP_PASS, MAIL_FROM).';

async function smtp() {
  if (!transport) {
    const { default: nodemailer } = await import('nodemailer');
    const port = Number(process.env.SMTP_PORT || 587);
    transport = nodemailer.createTransport({
      host: process.env.SMTP_HOST,
      port,
      secure: port === 465,
      auth: process.env.SMTP_USER ? { user: process.env.SMTP_USER, pass: process.env.SMTP_PASS } : undefined,
    });
  }
  return transport;
}

export async function sendMail({ to, subject, html, text }) {
  const mode = mailMode();
  if (mode === 'smtp') {
    const from = process.env.MAIL_FROM || process.env.SMTP_USER;
    const replyTo = process.env.MAIL_REPLY_TO || undefined; // replies go to your own inbox
    await (await smtp()).sendMail({ from, to, replyTo, subject, html, text });
    return;
  }
  if (mode === 'missing') throw new Error(MAIL_NOT_CONFIGURED);
  const dir = './.data/outbox';
  await mkdir(dir, { recursive: true });
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  const safeTo = to.replace(/[^a-z0-9@._-]/gi, '_');
  const header = `<!--\nTo: ${to}\nReply-To: ${process.env.MAIL_REPLY_TO || '-'}\nSubject: ${subject}\n-->\n`;
  await writeFile(`${dir}/${stamp}-${safeTo}.html`, header + html);
}
