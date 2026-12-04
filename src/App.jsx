import { useEffect, useRef, useState } from 'react';
import { plural } from '../lib/plural.js';
import { HEARD_OPTIONS, MAX_GUESTS, cleanName, nameError, normalize, validate } from '../lib/validate.js';
import Turnstile, { TURNSTILE_SITE_KEY } from './Turnstile.jsx';

const EMPTY = { fullName: '', email: '', phone: '', heardAbout: '' };

export default function App() {
  const [form, setForm] = useState(EMPTY);
  const [guests, setGuests] = useState([]);
  const [guestDraft, setGuestDraft] = useState('');
  const [errors, setErrors] = useState({});
  const [status, setStatus] = useState('idle'); // idle | submitting | done
  const [formError, setFormError] = useState('');
  const [submitted, setSubmitted] = useState(null);
  const guestInputRef = useRef(null);
  const formSectionRef = useRef(null);
  const [formInView, setFormInView] = useState(false);
  // Spam protection: a hidden field only bots fill in, when the form was opened, and the Turnstile token.
  const [honeypot, setHoneypot] = useState('');
  const openedAt = useRef(Date.now());
  const [turnstileToken, setTurnstileToken] = useState('');
  const [turnstileReset, setTurnstileReset] = useState(0);

  // Phones: the floating "Prijavi se" button hides once the form is on screen.
  useEffect(() => {
    const el = formSectionRef.current;
    if (!el || !('IntersectionObserver' in window)) return;
    // The form counts as on screen once it reaches the upper 60% of it.
    const io = new IntersectionObserver(([entry]) => setFormInView(entry.isIntersecting), { rootMargin: '0px 0px -40% 0px' });
    io.observe(el);
    return () => io.disconnect();
  }, [status]);

  const clearError = (field) => setErrors((errs) => (errs[field] ? { ...errs, [field]: undefined } : errs));

  const update = (field) => (e) => {
    setForm((f) => ({ ...f, [field]: e.target.value }));
    clearError(field);
  };

  // Adds the typed name to the list. Returns the new list, or null if the name isn't valid.
  function commitGuest() {
    const name = cleanName(guestDraft);
    if (!name) return guests;
    const err = nameError(name);
    if (err) {
      setErrors((errs) => ({ ...errs, guests: err }));
      return null;
    }
    const next = [...guests, name];
    setGuests(next);
    setGuestDraft('');
    clearError('guests');
    return next;
  }

  function onGuestKeyDown(e) {
    if (e.key === 'Enter') {
      e.preventDefault();
      commitGuest();
    }
  }

  function removeGuest(i) {
    setGuests((gs) => gs.filter((_, j) => j !== i));
    clearError('guests');
    guestInputRef.current?.focus();
  }

  async function onSubmit(e) {
    e.preventDefault();
    setFormError('');
    // A name typed but not yet added still counts.
    const guestList = commitGuest();
    const data = normalize({ ...form, guests: guestList ?? guests });
    const clientErrors = validate(data);
    if (guestList === null) clientErrors.guests = nameError(cleanName(guestDraft));
    if (Object.keys(clientErrors).length) return setErrors(clientErrors);
    if (TURNSTILE_SITE_KEY && !turnstileToken)
      return setFormError('Još proveravamo da nisi robot. Sačekaj trenutak pa pošalji ponovo.');

    setStatus('submitting');
    try {
      const res = await fetch('/api/apply', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...data,
          website: honeypot,
          elapsedMs: Date.now() - openedAt.current,
          turnstileToken,
        }),
      });
      const body = await res.json().catch(() => ({}));
      if (res.ok) {
        setSubmitted({ count: data.guests.length + 1 });
        setStatus('done');
        return;
      }
      // Each Turnstile token works once, so get a fresh one for the next try.
      if (TURNSTILE_SITE_KEY) setTurnstileReset((n) => n + 1);
      if (body.errors?.form) setFormError(body.errors.form);
      if (body.errors) setErrors(body.errors);
      else setFormError(body.error || 'Prijava nije poslata. Pokušaj ponovo za trenutak.');
    } catch {
      setFormError('Nema veze sa serverom. Proveri internet konekciju i pokušaj ponovo.');
    }
    setStatus('idle');
  }

  const intro = (
    <header className="intro">
      <h1>Budi deo tajnog projekta</h1>
      <div className="story">
        <p>
          <strong>Moj muž kuvar</strong> je tajni projekat za koji Mile još uvek ne zna. Mile pravi najbolju pastu
          na svetu. Ne kažem to samo zato što sam mu žena (dobro, malo i zbog toga), nego zato što je to istina.
          Od malena sanja da bude kuvar i došlo je vreme da taj san izađe iz naše kuhinje.
        </p>
        <p className="invite">Pozivam te na njegovu prvu radionicu italijanske kuhinje!</p>
        <figure className="collage" aria-label="Kolaž: poster Pasta Club i fotografija para uz pastu">
          <img className="collage-item poster club" src="/images/kolaz-pasta-club.jpg" alt="Poster „Pasta Club“ sa viljuškom punom špageta" width="700" height="1050" loading="lazy" />
          <div className="collage-item polaroid">
            <img src="/images/kolaz-par.jpg" alt="Par u restoranu: on je hrani špagetama, ona se smeje" width="700" height="1233" />
          </div>
        </figure>
        <p>
          Zavrni rukave i spremi se za malo brašna po laktovima. Zajedno ćemo mesiti testo, razvlačiti ga i od par
          jednostavnih sastojaka napraviti pastu posle koje više nećeš hteti onu iz kesice.
        </p>
        <p>Nemaš iskustva? Savršeno. Dovoljan je apetit.</p>
        <p>
          Dolaziš sam/a ili sa celim društvom? Popuni formu i javićemo ti se mejlom sa svim detaljima.
        </p>
        <p className="secret">Pssst… ni reči Miletu 🤫</p>
        <p className="follow">
          Celu avanturu, pa i trenutak kad sve sazna, prati na Instagramu:{' '}
          <a href="https://www.instagram.com/mojmuzkuvar/" target="_blank" rel="noopener noreferrer">@mojmuzkuvar</a>
        </p>
      </div>
    </header>
  );

  if (status === 'done') {
    const { count } = submitted;
    return (
      <main className="apply-layout">
        {intro}
        <section className="ravioli-shadow">
          <div className="ravioli success" role="status">
            <h2>Hvala, legendo!</h2>
            <p>
              Tvoja prijava{count > 1 ? ` za ${count} ${plural(count, 'osobu', 'osobe', 'osoba')}` : ''} je
              uspešno poslata i zabeležena je kod nas. Uskoro ćemo te kontaktirati sa sledećim koracima.
            </p>
          </div>
        </section>
      </main>
    );
  }

  const field = (name, label, props = {}) => (
    <div className="field">
      <label htmlFor={name}>{label}</label>
      <input
        id={name}
        name={name}
        value={form[name]}
        onChange={update(name)}
        aria-invalid={!!errors[name]}
        aria-describedby={errors[name] ? `${name}-err` : undefined}
        {...props}
      />
      {errors[name] && <small className="error" id={`${name}-err`}>{errors[name]}</small>}
    </div>
  );

  const busy = status === 'submitting';
  // Count a name still in the box too, since sending includes it.
  const count = guests.length + 1 + (cleanName(guestDraft) ? 1 : 0);
  const canAddMore = guests.length < MAX_GUESTS;

  return (
    <main className="apply-layout">
      {intro}
      <section className="ravioli-shadow" id="prijava" ref={formSectionRef}>
        <form className="ravioli" onSubmit={onSubmit} noValidate>
          <h2>Prijavi se na listu čekanja za prvu Miletovu radionicu</h2>

          {field('fullName', 'Ime i prezime', { autoComplete: 'name', placeholder: 'Jelena Petrović' })}
          {field('email', 'Email adresa', { type: 'email', autoComplete: 'email', placeholder: 'jelena@primer.rs' })}
          {field('phone', 'Telefon (opciono)', { type: 'tel', autoComplete: 'tel', placeholder: '+381 60 123 4567' })}

          <div className="field guests">
            <label htmlFor="guest">Da li neko dolazi sa tobom?</label>
            <small className="field-hint" id="guest-hint">
              Dodaj njihova imena i prezimena. Sve informacije šaljemo na tvoju email adresu.
            </small>

            {guests.length > 0 && (
              <ul className="chips" aria-label="Osobe koje dolaze sa tobom">
                {guests.map((g, i) => (
                  <li className="chip" key={`${g}-${i}`}>
                    <span className="chip-name">{g}</span>
                    <button type="button" className="chip-remove" aria-label={`Ukloni: ${g}`} onClick={() => removeGuest(i)}>
                      ×
                    </button>
                  </li>
                ))}
              </ul>
            )}

            {canAddMore ? (
              <div className="guest-adder">
                <input
                  id="guest"
                  ref={guestInputRef}
                  value={guestDraft}
                  onChange={(e) => { setGuestDraft(e.target.value); clearError('guests'); }}
                  onKeyDown={onGuestKeyDown}
                  placeholder="Ime i prezime"
                  autoComplete="off"
                  aria-invalid={!!errors.guests}
                  aria-describedby={`guest-hint${errors.guests ? ' guest-err' : ''}`}
                />
                <button type="button" className="guest-add" onClick={commitGuest}>Dodaj</button>
              </div>
            ) : (
              <small className="field-hint">To je najveći broj osoba za jednu prijavu.</small>
            )}
            {errors.guests && <small className="error" id="guest-err">{errors.guests}</small>}
          </div>

          <div className="field">
            <label htmlFor="heardAbout">Odakle znaš za nas? (opciono)</label>
            <select
              id="heardAbout"
              value={form.heardAbout}
              onChange={update('heardAbout')}
              aria-invalid={!!errors.heardAbout}
            >
              <option value="">Izaberi</option>
              {HEARD_OPTIONS.map((o) => <option key={o} value={o}>{o}</option>)}
            </select>
            {errors.heardAbout && <small className="error">{errors.heardAbout}</small>}
          </div>

          {/* Hidden from people (and screen readers); bots that fill every field give themselves away. */}
          <div className="hp" aria-hidden="true">
            <label htmlFor="website">Ostavi ovo polje prazno</label>
            <input id="website" name="website" tabIndex={-1} autoComplete="off" value={honeypot} onChange={(e) => setHoneypot(e.target.value)} />
          </div>
          <Turnstile onToken={setTurnstileToken} resetKey={turnstileReset} />

          {formError && <p className="error banner" role="alert">{formError}</p>}
          <button type="submit" disabled={busy}>
            {busy ? 'Šaljemo prijavu…' : count > 1 ? `Pošalji prijavu za ${count} ${plural(count, 'osobu', 'osobe', 'osoba')}` : 'Pošalji prijavu'}
          </button>
        </form>
      </section>
      <a
        href="#prijava"
        className={`mobile-cta${formInView ? ' is-hidden' : ''}`}
        aria-hidden={formInView}
        tabIndex={formInView ? -1 : 0}
      >
        Prijavi se
      </a>
    </main>
  );
}
