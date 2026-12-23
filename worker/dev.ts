// Lets `npm run dev` and `vite preview` answer /api/* the way a PR preview does: test mode, no database,
// no Google. The Lead adds devApi() to the plugins in vite.config.ts. Never part of the Worker.
import type { IncomingMessage, ServerResponse } from 'node:http';
import type { Plugin } from 'vite';
import { handleApi } from './index';

async function answer(req: IncomingMessage, res: ServerResponse, next: () => void): Promise<void> {
  if (!req.url?.startsWith('/api/')) return next();
  req.resume(); // No test route reads a body.
  const r = await handleApi(
    new Request(`http://localhost${req.url}`, { method: req.method }),
    { ROME_MODE: 'test', ASSETS: { fetch: async () => new Response(null, { status: 404 }) } },
    { fetch: () => Promise.reject(new Error('no network in test mode')), now: () => new Date() });
  res.statusCode = r.status;
  // Back to a path: the page may be open under another name for this machine, for example on a phone.
  r.headers.forEach((v, k) => res.setHeader(k, k === 'location' ? v.replace(/^http:\/\/localhost\/+/, '/') : v));
  res.end(await r.text());
}

export const devApi = (): Plugin => ({
  name: 'rome-dev-api',
  configureServer: s => void s.middlewares.use((q, r, n) => void answer(q, r, n)),
  configurePreviewServer: s => void s.middlewares.use((q, r, n) => void answer(q, r, n)),
});
