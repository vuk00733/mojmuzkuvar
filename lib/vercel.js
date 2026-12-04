import { routes, runRoute } from './routes.js';
import { clientIp } from './security.js';

// Adapts a route to a Vercel Node function (used only when deployed).
export const vercelHandler = (path) => async (req, res) => {
  const out = await runRoute(routes[path], {
    method: req.method,
    body: req.body,
    headers: req.headers,
    ip: clientIp(req.headers, req.socket?.remoteAddress),
  });
  for (const [k, v] of Object.entries(out.headers || {})) res.setHeader(k, v);
  res.status(out.status).json(out.json);
};
