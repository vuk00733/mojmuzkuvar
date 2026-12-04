import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';
import { routes, runRoute } from './lib/routes.js';
import { clientIp } from './lib/security.js';

// Serves the /api routes from the Vite dev server so everything runs locally with `npm run dev`.
function localApi() {
  const handle = async (req, res, next) => {
    const path = req.url.split('?')[0];
    const route = routes[path];
    if (!route) return next();
    let raw = '';
    for await (const chunk of req) raw += chunk;
    let body;
    try { body = raw ? JSON.parse(raw) : undefined; } catch { body = undefined; }
    // Locally only the socket address counts: forwarded headers could be faked by anyone.
    const ip = clientIp({}, req.socket?.remoteAddress);
    const out = await runRoute(route, { method: req.method, body, headers: req.headers, ip });
    res.statusCode = out.status;
    res.setHeader('Content-Type', 'application/json');
    for (const [k, v] of Object.entries(out.headers || {})) res.setHeader(k, v);
    res.end(JSON.stringify(out.json));
  };
  return {
    name: 'local-api',
    configureServer: (server) => { server.middlewares.use(handle); },
    configurePreviewServer: (server) => { server.middlewares.use(handle); },
  };
}

export default defineConfig(({ mode }) => {
  Object.assign(process.env, loadEnv(mode, process.cwd(), ''));
  return { plugins: [react(), localApi()] };
});
