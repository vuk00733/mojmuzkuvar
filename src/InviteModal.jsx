import { useEffect, useMemo, useRef, useState } from 'react';
import { plural } from '../lib/plural.js';
import { PLACEHOLDERS, LIMITS, renderInvite, unfilledFields, unknownPlaceholders } from '../lib/emailTemplate.js';
import { api } from './api.js';

const SAMPLE = { id: 'sample', full_name: 'Jelena Petrović', email: 'jelena@primer.rs', guests: ['Marko Jovanović'] };
const prijava = (n) => `${n} ${plural(n, 'prijava', 'prijave', 'prijava')}`;
const adresa = (n) => `${n} ${plural(n, 'adresu', 'adrese', 'adresa')}`;

// recipients: the selected applications. Empty means "edit the template only" (preview uses a sample person).
export default function InviteModal({ recipients, mailMode, onClose, onSent, onUnauthorized }) {
  const dialogRef = useRef(null);
  const bodyRef = useRef(null);
  const [tpl, setTpl] = useState(null);
  const [saved, setSaved] = useState(null);
  const [defaults, setDefaults] = useState(null);
  const [previewId, setPreviewId] = useState(recipients[0]?.id ?? SAMPLE.id);
  const [step, setStep] = useState('edit'); // edit | confirm | sending | done
  const [result, setResult] = useState(null);
  const [error, setError] = useState('');
  const [savedNote, setSavedNote] = useState('');

  const sending = recipients.length > 0;

  useEffect(() => {
    dialogRef.current?.showModal();
    api('/api/admin/template').then((r) => {
      if (r.status === 401) return onUnauthorized();
      if (!r.ok) return setError(r.json.error || 'Šablon nije učitan.');
      setTpl(r.json.template);
      setSaved(r.json.template);
      setDefaults(r.json.defaultTemplate);
    });
  }, [onUnauthorized]);

  const previewPerson = recipients.find((r) => r.id === previewId) || SAMPLE;
  const preview = useMemo(() => (tpl ? renderInvite(tpl, previewPerson) : null), [tpl, previewPerson]);
  const dirty = tpl && saved && (tpl.subject !== saved.subject || tpl.body !== saved.body);

  const unfilled = tpl ? unfilledFields(`${tpl.subject}\n${tpl.body}`) : [];
  const unknown = tpl ? unknownPlaceholders(`${tpl.subject}\n${tpl.body}`) : [];
  const alreadySent = recipients.filter((r) => r.status === 'poslat');
  const invalid = !tpl?.subject.trim() || !tpl?.body.trim();

  function close() {
    if (step === 'sending') return;
    dialogRef.current?.close();
    onClose();
  }

  function insertPlaceholder(key) {
    const el = bodyRef.current;
    if (!el) return;
    const { selectionStart: a, selectionEnd: b, value } = el;
    const next = value.slice(0, a) + key + value.slice(b);
    setTpl((t) => ({ ...t, body: next }));
    requestAnimationFrame(() => {
      el.focus();
      el.setSelectionRange(a + key.length, a + key.length);
    });
  }

  async function save() {
    setError('');
    const r = await api('/api/admin/template', { method: 'PUT', body: tpl });
    if (r.status === 401) return onUnauthorized();
    if (!r.ok) return setError(r.json.error || 'Šablon nije sačuvan.');
    setSaved(r.json.template);
    setTpl(r.json.template);
    setSavedNote('Šablon je sačuvan.');
    setTimeout(() => setSavedNote(''), 2500);
  }

  async function send() {
    setError('');
    setStep('sending');
    const r = await api('/api/admin/invitations', {
      method: 'POST',
      body: { ids: recipients.map((x) => x.id), template: tpl },
    });
    if (r.status === 401) return onUnauthorized();
    if (!r.ok) {
      setStep('edit');
      return setError(r.json.error || 'Slanje nije uspelo.');
    }
    setSaved(tpl);
    setResult(r.json);
    setStep('done');
    onSent(r.json);
  }

  return (
    <dialog ref={dialogRef} className="invite-modal" onCancel={(e) => { e.preventDefault(); close(); }}>
      <header className="modal-head">
        <div>
          <h2>{sending ? 'Pošalji poziv' : 'Šablon poziva'}</h2>
          <p>
            {sending
              ? `Poziv ide na ${adresa(recipients.length)}. Svako dobija mejl sa svojim imenom i spiskom osoba iz svoje prijave.`
              : 'Ovaj tekst se koristi za svaki poziv. Izmene važe kada ih sačuvate.'}
          </p>
        </div>
        <button className="icon-button" onClick={close} aria-label="Zatvori" disabled={step === 'sending'}>×</button>
      </header>

      {!tpl ? (
        <p className="modal-loading">{error || 'Učitavanje šablona…'}</p>
      ) : step === 'done' ? (
        <div className="modal-result">
          <h3>{result.failed.length ? 'Slanje je završeno uz greške' : 'Poziv je poslat'}</h3>
          <p>Poslato: <strong>{adresa(result.sent)}</strong>.</p>
          {result.failed.length > 0 && (
            <>
              <p>Nije uspelo za ove adrese. Ostale su u statusu „Čeka slanje“ pa možete pokušati ponovo:</p>
              <ul className="fail-list">
                {result.failed.map((f) => <li key={f.id}><strong>{f.email}</strong>: {f.error}</li>)}
              </ul>
            </>
          )}
          {result.mailMode === 'outbox' && (
            <p className="mode-banner">
              <strong>Test režim:</strong> niko nije dobio mejl. Mejlovi su sačuvani u <code>.data/outbox</code>.
            </p>
          )}
          <div className="modal-actions"><button className="primary" onClick={close}>Zatvori</button></div>
        </div>
      ) : (
        <>
          <div className="modal-body">
            <section className="editor" aria-label="Tekst poziva">
              <div className="field">
                <label htmlFor="tpl-subject">Naslov mejla</label>
                <input
                  id="tpl-subject"
                  autoFocus
                  value={tpl.subject}
                  maxLength={LIMITS.subject}
                  onChange={(e) => setTpl((t) => ({ ...t, subject: e.target.value }))}
                  disabled={step !== 'edit'}
                />
              </div>
              <div className="field">
                <label htmlFor="tpl-body">Tekst mejla</label>
                <textarea
                  id="tpl-body"
                  ref={bodyRef}
                  value={tpl.body}
                  maxLength={LIMITS.body}
                  rows={16}
                  onChange={(e) => setTpl((t) => ({ ...t, body: e.target.value }))}
                  disabled={step !== 'edit'}
                />
                <small className="field-hint">Prazan red pravi novi pasus.</small>
              </div>
              <div className="placeholders">
                <p>Ubacite polje koje se samo popuni za svaku prijavu:</p>
                <ul>
                  {PLACEHOLDERS.map((p) => (
                    <li key={p.key}>
                      <button
                        type="button"
                        className="placeholder-chip"
                        onClick={() => insertPlaceholder(p.key)}
                        disabled={step !== 'edit'}
                        title={`Npr. ${p.example}`}
                      >
                        {p.key}
                      </button>
                      <span>{p.label}</span>
                    </li>
                  ))}
                </ul>
              </div>
              {defaults && step === 'edit' && (tpl.subject !== defaults.subject || tpl.body !== defaults.body) && (
                <button type="button" className="link" onClick={() => setTpl(defaults)}>
                  Vrati podrazumevani tekst
                </button>
              )}
            </section>

            <section className="preview" aria-label="Pregled mejla">
              <div className="preview-meta">
                {sending ? (
                  <label>
                    <span>Pregled za</span>
                    <select value={previewId} onChange={(e) => setPreviewId(Number(e.target.value))}>
                      {recipients.map((r) => <option key={r.id} value={r.id}>{r.full_name}</option>)}
                    </select>
                  </label>
                ) : (
                  <p className="preview-sample">Pregled sa primerom: {SAMPLE.full_name} + 1 osoba</p>
                )}
                <dl>
                  <div><dt>Za</dt><dd>{previewPerson.email}</dd></div>
                  <div><dt>Naslov</dt><dd>{preview.subject}</dd></div>
                </dl>
              </div>
              <iframe title="Pregled mejla" srcDoc={preview.html} sandbox="" />
            </section>
          </div>

          <footer className="modal-foot">
            <div className="warnings" aria-live="polite">
              {unfilled.length > 0 && (
                <p className="warning">Tekst još sadrži delove za popunjavanje: <strong>{unfilled.join(', ')}</strong>.</p>
              )}
              {unknown.length > 0 && (
                <p className="warning">Ova polja ne postoje i biće poslata kao običan tekst: <strong>{unknown.join(', ')}</strong>.</p>
              )}
              {sending && alreadySent.length > 0 && (
                <p className="warning">
                  {alreadySent.length === recipients.length
                    ? 'Svi izabrani već imaju poslat poziv i dobiće ga ponovo.'
                    : `Od izabranih, ${prijava(alreadySent.length)} već ima poslat poziv i dobiće ga ponovo.`}
                </p>
              )}
              {error && <p className="error" role="alert">{error}</p>}
              {savedNote && <p className="saved-note" role="status">{savedNote}</p>}
            </div>

            {step === 'edit' && (
              <div className="modal-actions">
                <button className="secondary" onClick={save} disabled={!dirty || invalid}>
                  {dirty ? 'Sačuvaj šablon' : 'Šablon je sačuvan'}
                </button>
                {sending && (
                  <button className="primary" onClick={() => setStep('confirm')} disabled={invalid}>
                    Pošalji na {adresa(recipients.length)}
                  </button>
                )}
              </div>
            )}

            {step === 'confirm' && (
              <div className="confirm">
                <p>
                  Šaljemo poziv na <strong>{adresa(recipients.length)}</strong>
                  {mailMode === 'outbox' ? ' (test režim, mejlovi ostaju na računaru).' : '. Poslat mejl se ne može vratiti.'}
                </p>
                <div className="modal-actions">
                  <button className="secondary" onClick={() => setStep('edit')}>Nazad</button>
                  <button className="primary" onClick={send}>Da, pošalji</button>
                </div>
              </div>
            )}

            {step === 'sending' && <p className="sending">Šaljem pozive…</p>}
          </footer>
        </>
      )}
    </dialog>
  );
}
