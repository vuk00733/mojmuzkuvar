import { useEffect, useRef } from 'react';

// Cloudflare Turnstile: a check that the visitor isn't a bot. Most people never see it;
// only suspicious visitors are asked to tick a box. It is off unless VITE_TURNSTILE_SITE_KEY is set.
export const TURNSTILE_SITE_KEY = import.meta.env.VITE_TURNSTILE_SITE_KEY || '';

const SCRIPT_SRC = 'https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit';
let scriptPromise;

function loadScript() {
  if (window.turnstile) return Promise.resolve(window.turnstile);
  scriptPromise ??= new Promise((resolve, reject) => {
    const s = document.createElement('script');
    s.src = SCRIPT_SRC;
    s.async = true;
    s.onload = () => resolve(window.turnstile);
    s.onerror = () => { scriptPromise = undefined; reject(new Error('Turnstile se nije učitao')); };
    document.head.appendChild(s);
  });
  return scriptPromise;
}

// Calls onToken(token) when the check passes and onToken('') when the token expires or fails.
// `resetKey` changes whenever the form needs a fresh token (each token works only once).
export default function Turnstile({ onToken, resetKey }) {
  const box = useRef(null);
  const widget = useRef(null);
  const onTokenRef = useRef(onToken);
  onTokenRef.current = onToken;

  useEffect(() => {
    if (!TURNSTILE_SITE_KEY) return;
    let cancelled = false;
    loadScript()
      .then((ts) => {
        if (cancelled || !box.current || widget.current !== null) return;
        widget.current = ts.render(box.current, {
          sitekey: TURNSTILE_SITE_KEY,
          appearance: 'interaction-only',
          language: 'sr',
          'refresh-expired': 'auto',
          callback: (t) => onTokenRef.current(t),
          'expired-callback': () => onTokenRef.current(''),
          'error-callback': () => onTokenRef.current(''),
        });
      })
      .catch(() => onTokenRef.current(''));
    return () => {
      cancelled = true;
      if (widget.current !== null) window.turnstile?.remove(widget.current);
      widget.current = null;
    };
  }, []);

  useEffect(() => {
    if (resetKey && widget.current !== null) {
      onTokenRef.current('');
      window.turnstile?.reset(widget.current);
    }
  }, [resetKey]);

  if (!TURNSTILE_SITE_KEY) return null;
  return <div className="turnstile" ref={box} />;
}
