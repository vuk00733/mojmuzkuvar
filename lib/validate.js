export const HEARD_OPTIONS = ['TikTok', 'Instagram', 'Od prijatelja'];
export const MAX_GUESTS = 9; // plus the contact person = 10 people per application

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const PHONE_RE = /^\+?[0-9\s\-()]+$/;

export const cleanName = (s) => String(s ?? '').trim().replace(/\s+/g, ' ');

// Returns an error message for a person's name, or '' if it's fine.
export function nameError(name) {
  if (name.length < 2 || name.length > 100 || !name.includes(' ')) return 'Unesi ime i prezime.';
  return '';
}

export function normalize(input = {}) {
  return {
    fullName: cleanName(input.fullName),
    email: String(input.email ?? '').trim().toLowerCase(),
    phone: String(input.phone ?? '').trim(),
    heardAbout: String(input.heardAbout ?? '').trim(),
    guests: (Array.isArray(input.guests) ? input.guests : []).slice(0, MAX_GUESTS + 1).map(cleanName),
  };
}

// Returns { field: message } for every invalid field; empty object means valid.
export function validate(data) {
  const errors = {};
  const fullNameError = nameError(data.fullName);
  if (fullNameError) errors.fullName = fullNameError;
  if (!EMAIL_RE.test(data.email) || data.email.length > 254)
    errors.email = 'Unesi ispravnu email adresu.';
  // Phone is optional, but if given it must look like a phone number.
  const digits = data.phone.replace(/\D/g, '');
  if (data.phone && (!PHONE_RE.test(data.phone) || digits.length < 7 || digits.length > 15))
    errors.phone = 'Unesi ispravan broj telefona (7–15 cifara).';
  if (data.guests.length > MAX_GUESTS)
    errors.guests = `Možeš dodati najviše ${MAX_GUESTS} osoba.`;
  else if (data.guests.some((g) => nameError(g)))
    errors.guests = 'Za svaku osobu unesi ime i prezime.';
  // Optional, but if given it must be one of the options.
  if (data.heardAbout && !HEARD_OPTIONS.includes(data.heardAbout))
    errors.heardAbout = 'Izaberi jednu od ponuđenih opcija.';
  return errors;
}
