import { useCallback, useEffect, useMemo, useState } from 'react';
import { plural } from '../lib/plural.js';
import { api, fmtDate } from './api.js';
import InviteModal from './InviteModal.jsx';

export const STATUS_LABEL = { prijavljen: 'Prijavljen', ceka: 'Čeka slanje', poslat: 'Poziv poslat' };

const FILTERS = [
  { key: 'sve', label: 'Sve' },
  { key: 'prijavljen', label: 'Prijavljeni' },
  { key: 'ceka', label: 'Čeka slanje' },
  { key: 'poslat', label: 'Poziv poslat' },
];

const people = (r) => 1 + r.guests.length;
const osoba = (n) => `${n} ${plural(n, 'osoba', 'osobe', 'osoba')}`;
const prijava = (n) => `${n} ${plural(n, 'prijava', 'prijave', 'prijava')}`;

export default function Admin() {
  const [auth, setAuth] = useState(null); // null = checking

  useEffect(() => {
    api('/api/admin/session').then((r) => setAuth(!!r.json.authenticated));
  }, []);

  if (auth === null) return <main className="card"><p>Učitavanje…</p></main>;
  return auth ? <Applications onLogout={() => setAuth(false)} /> : <Login onLogin={() => setAuth(true)} />;
}

function Login({ onLogin }) {
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  async function submit(e) {
    e.preventDefault();
    setBusy(true);
    setError('');
    const r = await api('/api/admin/login', { method: 'POST', body: { username, password } });
    setBusy(false);
    if (r.ok) onLogin();
    else setError(r.json.error || 'Prijava nije uspela.');
  }

  return (
    <main className="card">
      <h1>Admin prijava</h1>
      <p className="lead">Prijavite se da biste videli prijave.</p>
      <form onSubmit={submit}>
        <label className="field">
          <span>Korisničko ime</span>
          <input value={username} onChange={(e) => setUsername(e.target.value)} autoComplete="username" autoFocus />
        </label>
        <label className="field">
          <span>Lozinka</span>
          <input type="password" value={password} onChange={(e) => setPassword(e.target.value)} autoComplete="current-password" />
        </label>
        {error && <p className="error banner">{error}</p>}
        <button type="submit" disabled={busy}>{busy ? 'Prijavljivanje…' : 'Prijavi se'}</button>
      </form>
    </main>
  );
}

function StatusBadge({ row }) {
  const failed = row.status === 'ceka' && row.last_error;
  return (
    <div className="status-cell">
      <span className={`status status-${failed ? 'greska' : row.status}`}>
        {failed ? 'Slanje nije uspelo' : STATUS_LABEL[row.status]}
      </span>
      {row.status === 'poslat' && row.email_sent_at && <small>{fmtDate(row.email_sent_at)}</small>}
      {failed && <small className="status-error" title={row.last_error}>{row.last_error}</small>}
    </div>
  );
}

function Applications({ onLogout }) {
  const [rows, setRows] = useState(null);
  const [error, setError] = useState('');
  const [filter, setFilter] = useState('sve');
  const [selected, setSelected] = useState(() => new Set());
  const [busy, setBusy] = useState(false);
  const [mailMode, setMailMode] = useState(null);
  const [modal, setModal] = useState(null); // null | 'edit' | 'send'
  const [notice, setNotice] = useState('');

  const load = useCallback(async () => {
    const r = await api('/api/admin/applications');
    if (r.status === 401) return onLogout();
    if (r.ok) setRows(r.json.applications);
    else setError(r.json.error || 'Prijave nisu učitane.');
  }, [onLogout]);

  useEffect(() => {
    load();
    api('/api/admin/template').then((r) => r.ok && setMailMode(r.json.mailMode));
  }, [load]);

  const counts = useMemo(() => {
    const c = { sve: rows?.length || 0, prijavljen: 0, ceka: 0, poslat: 0 };
    for (const r of rows || []) c[r.status]++;
    return c;
  }, [rows]);

  const visible = useMemo(
    () => (rows || []).filter((r) => filter === 'sve' || r.status === filter),
    [rows, filter]
  );
  const selectedRows = (rows || []).filter((r) => selected.has(r.id));
  const selectedPeople = selectedRows.reduce((n, r) => n + people(r), 0);
  const allVisibleSelected = visible.length > 0 && visible.every((r) => selected.has(r.id));

  function changeFilter(key) {
    setFilter(key);
    setSelected(new Set()); // never act on rows that are hidden
  }

  function toggle(id) {
    setSelected((s) => {
      const next = new Set(s);
      next.has(id) ? next.delete(id) : next.add(id);
      return next;
    });
  }

  function toggleAll() {
    setSelected(allVisibleSelected ? new Set() : new Set(visible.map((r) => r.id)));
  }

  function onRowClick(e, id) {
    if (e.target.closest('a, input, button, label')) return;
    toggle(id);
  }

  async function setStatus(status) {
    setBusy(true);
    setNotice('');
    const ids = [...selected];
    const r = await api('/api/admin/applications', { method: 'PATCH', body: { ids, status } });
    setBusy(false);
    if (r.status === 401) return onLogout();
    if (!r.ok) return setError(r.json.error || 'Promena nije sačuvana.');
    const updated = new Map(r.json.applications.map((a) => [a.id, a]));
    setRows((rs) => rs.map((x) => updated.get(x.id) || x));
    setSelected(new Set());
    setNotice(`${prijava(ids.length)}: status je sada „${STATUS_LABEL[status]}“.`);
  }

  async function remove() {
    const names = selectedRows.map((r) => r.full_name);
    const list = names.length > 5 ? `${names.slice(0, 5).join(', ')} i još ${names.length - 5}` : names.join(', ');
    const n = names.length;
    if (!window.confirm(`Trajno obrisati ${n} ${plural(n, 'prijavu', 'prijave', 'prijava')} (${list})?\n\nOvo ne može da se poništi.`)) return;
    setBusy(true);
    setNotice('');
    const r = await api('/api/admin/applications', { method: 'DELETE', body: { ids: [...selected] } });
    setBusy(false);
    if (r.status === 401) return onLogout();
    if (!r.ok) return setError(r.json.error || 'Brisanje nije uspelo.');
    const gone = new Set(r.json.deleted);
    setRows((rs) => rs.filter((x) => !gone.has(x.id)));
    setSelected(new Set());
    setNotice(`Obrisano prijava: ${gone.size}.`);
  }

  async function onSent(result) {
    await load();
    setSelected(new Set());
    const parts = [`Poziv je poslat za ${prijava(result.sent)}.`];
    if (result.failed.length) parts.push(`Nije uspelo za ${prijava(result.failed.length)}; ostale su u „Čeka slanje“.`);
    setNotice(parts.join(' '));
  }

  async function logout() {
    await api('/api/admin/logout', { method: 'POST' });
    onLogout();
  }

  const totalPeople = rows?.reduce((n, r) => n + people(r), 0) ?? 0;
  const allHave = (status) => selectedRows.length > 0 && selectedRows.every((r) => r.status === status);

  return (
    <main className="card wide admin">
      <div className="admin-head">
        <div>
          <h1>Prijave</h1>
          {rows && (
            <p className="lead">
              {prijava(rows.length)}, ukupno {osoba(totalPeople)}.
            </p>
          )}
        </div>
        <div className="admin-head-actions">
          <button className="secondary" onClick={() => setModal('edit')}>Šablon poziva</button>
          <button className="secondary" onClick={logout}>Odjavi se</button>
        </div>
      </div>

      {mailMode === 'missing' && (
        <p className="mode-banner" role="alert">
          <strong>Slanje mejlova nije podešeno.</strong> Pozivi ne mogu da se pošalju dok se u podešavanjima
          hostinga ne dodaju SMTP podaci (SMTP_HOST, SMTP_USER, SMTP_PASS, MAIL_FROM).
        </p>
      )}
      {mailMode === 'outbox' && (
        <p className="mode-banner">
          <strong>Test režim.</strong> Mejlovi se ne šalju stvarno, već se čuvaju u folderu <code>.data/outbox</code>.
          Za pravo slanje dodajte SMTP podešavanja u <code>.env.local</code>.
        </p>
      )}

      <div className="filters" role="group" aria-label="Filter po statusu">
        {FILTERS.map((f) => (
          <button
            key={f.key}
            className={`filter${filter === f.key ? ' is-active' : ''}`}
            aria-pressed={filter === f.key}
            onClick={() => changeFilter(f.key)}
          >
            {f.label} <span className="filter-count">{counts[f.key]}</span>
          </button>
        ))}
      </div>

      {error && <p className="error banner" role="alert">{error}</p>}
      {notice && <p className="notice" role="status">{notice}</p>}

      {!rows ? <p>Učitavanje…</p> : visible.length === 0 ? (
        <p className="empty">{rows.length === 0 ? 'Još nema prijava.' : 'Nema prijava sa ovim statusom.'}</p>
      ) : (
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th className="col-check">
                  <input
                    type="checkbox"
                    aria-label="Izaberi sve prikazane"
                    checked={allVisibleSelected}
                    ref={(el) => el && (el.indeterminate = !allVisibleSelected && visible.some((r) => selected.has(r.id)))}
                    onChange={toggleAll}
                  />
                </th>
                <th>Kontakt</th><th>Grupa</th><th>Čuli preko</th><th>Datum prijave</th><th>Status</th>
              </tr>
            </thead>
            <tbody>
              {visible.map((r) => (
                <tr
                  key={r.id}
                  className={selected.has(r.id) ? 'is-selected' : ''}
                  onClick={(e) => onRowClick(e, r.id)}
                >
                  <td className="col-check">
                    <input
                      type="checkbox"
                      aria-label={`Izaberi: ${r.full_name}`}
                      checked={selected.has(r.id)}
                      onChange={() => toggle(r.id)}
                    />
                  </td>
                  <td>
                    <div className="contact">
                      <strong>{r.full_name}</strong>
                      <a href={`mailto:${r.email}`}>{r.email}</a>
                      {r.phone && <span>{r.phone}</span>}
                    </div>
                  </td>
                  <td className="group">
                    {r.guests.length === 0 ? (
                      <span className="muted">1 osoba</span>
                    ) : (
                      <>
                        <strong>{osoba(people(r))}</strong>
                        <ul>{r.guests.map((g, i) => <li key={i}>{g}</li>)}</ul>
                      </>
                    )}
                  </td>
                  <td>{r.heard_about || <span className="muted">Nije uneto</span>}</td>
                  <td>{fmtDate(r.created_at)}</td>
                  <td><StatusBadge row={r} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {selected.size > 0 && (
        <div className="action-bar" role="region" aria-label="Akcije za izabrane">
          <p>
            Izabrano: <strong>{prijava(selected.size)}</strong> ({osoba(selectedPeople)})
          </p>
          <div className="action-buttons">
            <button className="ghost" onClick={() => setSelected(new Set())}>Poništi izbor</button>
            <button className="danger" disabled={busy} onClick={remove}>Obriši</button>
            <button className="secondary" disabled={busy || allHave('prijavljen')} onClick={() => setStatus('prijavljen')}>
              Vrati na prijavljen
            </button>
            <button className="secondary" disabled={busy || allHave('ceka')} onClick={() => setStatus('ceka')}>
              Stavi na čekanje
            </button>
            <button className="secondary" disabled={busy || allHave('poslat')} onClick={() => setStatus('poslat')}>
              Označi kao poslato
            </button>
            <button className="primary" disabled={busy} onClick={() => setModal('send')}>
              Pregledaj i pošalji poziv
            </button>
          </div>
        </div>
      )}

      {modal && (
        <InviteModal
          recipients={modal === 'send' ? selectedRows : []}
          mailMode={mailMode}
          onClose={() => setModal(null)}
          onSent={onSent}
          onUnauthorized={onLogout}
        />
      )}
    </main>
  );
}
