// Cloudflare Worker for rome.versluys.us and its PR previews. Everything except /api/* is
// served straight from dist/ by the assets binding (wrangler.toml run_worker_first), so the
// game itself never runs through this code. Owned by the Lead.
import { MAX_BODY_BYTES, accessEmail, issueBody, issueTitle, validate, type CertFetcher } from './aar';

export interface Env {
  ASSETS: { fetch(request: Request): Promise<Response> };
  /** Fine-grained token for versluys/rome with Issues: read and write. Worker secret. */
  GITHUB_TOKEN?: string;
  /** Eric's email; the only account allowed to post. Worker secret. */
  AAR_EMAIL?: string;
  /** Cloudflare Access team domain, for example "versluys.cloudflareaccess.com". Worker secret. */
  ACCESS_TEAM_DOMAIN?: string;
  /** Optional Access application audience (AUD) tag; checked when set. Worker secret. */
  ACCESS_AUD?: string;
  /** Repository for issues; defaults to versluys/rome. */
  AAR_REPO?: string;
}

export interface Deps { fetch: typeof fetch; now: () => Date }

const json = (status: number, body: unknown) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' } });

async function signedInEmail(req: Request, env: Env, deps: Deps): Promise<string | null> {
  if (!env.ACCESS_TEAM_DOMAIN) return null;
  const certs: CertFetcher = async url => {
    const r = await deps.fetch(url);
    if (!r.ok) throw new Error(`Access certs: HTTP ${r.status}`);
    return r.json() as Promise<{ keys: { kid: string; kty: string; n: string; e: string }[] }>;
  };
  try {
    return await accessEmail(req.headers.get('Cf-Access-Jwt-Assertion'), env.ACCESS_TEAM_DOMAIN, env.ACCESS_AUD, certs, Math.floor(deps.now().getTime() / 1000));
  } catch {
    return null;
  }
}

async function github(env: Env, deps: Deps, path: string, body: unknown): Promise<Response> {
  return deps.fetch(`https://api.github.com/repos/${env.AAR_REPO ?? 'versluys/rome'}${path}`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${env.GITHUB_TOKEN}`,
      Accept: 'application/vnd.github+json',
      'X-GitHub-Api-Version': '2022-11-28',
      'User-Agent': 'rome-aar-worker',
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(body),
  });
}

export async function handleAar(req: Request, env: Env, deps: Deps): Promise<Response> {
  if (!env.AAR_EMAIL || !env.ACCESS_TEAM_DOMAIN || !env.GITHUB_TOKEN)
    return json(503, { error: 'The survey route is not set up yet (missing GITHUB_TOKEN, AAR_EMAIL or ACCESS_TEAM_DOMAIN).' });

  const email = await signedInEmail(req, env, deps);
  const allowed = !!email && email.toLowerCase() === env.AAR_EMAIL.trim().toLowerCase();

  if (req.method === 'GET') {
    if (!allowed) return new Response('Not signed in as the playtester.', { status: email ? 403 : 401, headers: { 'Content-Type': 'text/plain; charset=utf-8' } });
    return new Response(
      '<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Signed in</title>' +
      '<body style="font:18px system-ui;padding:24px"><p>You\'re signed in. Go back to the game; your survey will send.</p></body>',
      { headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' } });
  }
  if (req.method !== 'POST') return json(405, { error: 'Use POST.' });
  if (!email) return json(401, { error: 'Not signed in. Open /api/aar to sign in.' });
  if (!allowed) return json(403, { error: 'Only the playtester can send surveys.' });

  const text = await req.text();
  if (new TextEncoder().encode(text).length > MAX_BODY_BYTES) return json(400, { error: 'Body is over 512 KB.' });
  let parsed: unknown;
  try { parsed = JSON.parse(text); } catch { return json(400, { error: 'Body is not valid JSON.' }); }
  const v = validate(parsed);
  if (!v.ok) return json(400, { error: v.error });

  const date = deps.now().toISOString().slice(0, 10);
  const { body, logComments } = issueBody(v.value);
  const r = await github(env, deps, '/issues', { title: issueTitle(v.value, date), body, labels: ['playtest'] });
  if (!r.ok) return json(502, { error: `GitHub refused the issue (HTTP ${r.status}).` });
  const issue = (await r.json()) as { number: number; html_url: string };
  for (const c of logComments) {
    const rc = await github(env, deps, `/issues/${issue.number}/comments`, { body: c });
    if (!rc.ok) return json(201, { issue: issue.number, url: issue.html_url, warning: `Order log part failed (HTTP ${rc.status}).` });
  }
  return json(201, { issue: issue.number, url: issue.html_url });
}

export default {
  async fetch(req: Request, env: Env): Promise<Response> {
    const url = new URL(req.url);
    const deps: Deps = { fetch: (...a) => fetch(...a), now: () => new Date() };
    if (url.pathname === '/api/aar') return handleAar(req, env, deps);
    if (url.pathname.startsWith('/api/')) return json(404, { error: 'No such route.' });
    return env.ASSETS.fetch(req);
  },
};
