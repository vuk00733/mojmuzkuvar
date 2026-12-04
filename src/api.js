export async function api(path, options = {}) {
  try {
    const res = await fetch(path, {
      ...options,
      headers: { 'Content-Type': 'application/json', ...options.headers },
      body: options.body ? JSON.stringify(options.body) : undefined,
    });
    const json = await res.json().catch(() => ({}));
    return { ok: res.ok, status: res.status, json };
  } catch {
    return { ok: false, status: 0, json: { error: 'Nema veze sa serverom.' } };
  }
}

export const fmtDate = (d) =>
  d ? new Date(d).toLocaleString('sr-Latn-RS', { dateStyle: 'medium', timeStyle: 'short' }) : '';
