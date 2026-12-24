// Cloudflare Worker for rome.versluys.us and its PR previews. Everything except /api/* is served
// straight from dist/ (wrangler.toml run_worker_first), so the sandbox battle, the battlefield viewer
// and the map never run through this code and need no sign-in. Routes and rules: docs/server.md.
import type { SignedMe } from '../src/saves/wire';
import { postSurvey } from './aar';
import { json, page, readObject, redirect } from './http';
import { letIn, listPlayers, setStatus, whoIsAsking, type Player } from './players';
import { deleteAllSaves, deleteSave, listSaves, loadSave, storeSave, wrongPlayer } from './saves';
import { normalEmail, setup, type Deps, type Env, type Live } from './setup';
import { CALLBACK, beginSignIn, finishSignIn, safeBack, signOut } from './signin';

export type { Deps, Env } from './setup';

/** `in`: anyone let in, player or admin. `playtester`: the admin whose email is ADMIN_EMAIL. */
export type Who = 'in' | 'admin' | 'playtester';
interface Ask { readonly req: Request; readonly url: URL; readonly live: Live; readonly deps: Deps; readonly id: string }

interface Base {
  readonly method: 'GET' | 'POST' | 'PUT' | 'DELETE';
  /** `:id` stands for one part of the path. */
  readonly path: string;
  /** Opened by a person, not by the game's code: refusals are pages, and signed out leads to the sign-in. */
  readonly page?: true;
  /** Something this route needs that the rest can do without. Returns what is missing. */
  readonly needs?: (live: Live) => string | null;
}
/** Anyone may call it. The handler is told who is asking, if anybody. */
interface OpenRoute extends Base { readonly who: 'anyone'; handle(a: Ask, p: Player | null): Promise<Response> }
/** Refused before the handler runs unless the player list allows it. */
interface GuardedRoute extends Base { readonly who: Who; handle(a: Ask, p: Player): Promise<Response> }
export type Route = OpenRoute | GuardedRoute;

const surveyNeeds = (l: Live) => (l.githubToken ? null : 'The survey route is not set up yet (missing GITHUB_TOKEN).');

/** The number goes only to those let in: the browser keeps each player's saves apart by it (src/saves/). */
const meOf = (p: Player | null): SignedMe => (p ? { status: p.status, ...(p.name && { name: p.name }), ...(isIn(p) && { id: p.id }) } : { status: 'out' });

/** Every route there is. `who` is required, so a route cannot be added without saying who may call it. */
export const ROUTES: readonly Route[] = [
  { method: 'GET', path: '/api/me', who: 'anyone', handle: async (_a, p) => json(200, meOf(p)) },
  { method: 'GET', path: '/api/signin', who: 'anyone', page: true, handle: a => beginSignIn(a.url, a.live, a.deps) },
  { method: 'GET', path: CALLBACK, who: 'anyone', page: true, handle: a => finishSignIn(a.req, a.url, a.live, a.deps) },
  { method: 'POST', path: '/api/signout', who: 'anyone', handle: a => signOut(a.req, a.live) },

  // Always the player who is signed in: no address names another one.
  { method: 'GET', path: '/api/saves', who: 'in', handle: async (a, p) => wrongPlayer(a.req, p) ?? listSaves(a.live.db, p) },
  { method: 'GET', path: '/api/saves/:id', who: 'in', handle: async (a, p) => wrongPlayer(a.req, p) ?? loadSave(a.live.db, p, a.id) },
  { method: 'PUT', path: '/api/saves/:id', who: 'in', handle: async (a, p) => wrongPlayer(a.req, p) ?? storeSave(a.req, a.live.db, p, a.id, a.deps.now().getTime()) },
  { method: 'DELETE', path: '/api/saves/:id', who: 'in', handle: async (a, p) => wrongPlayer(a.req, p) ?? deleteSave(a.live.db, p, a.id, a.url.searchParams.get('rev')) },

  { method: 'GET', path: '/api/admin/players', who: 'admin', handle: async a => json(200, await listPlayers(a.live.db)) },
  {
    method: 'POST', path: '/api/admin/players', who: 'admin', handle: async a => {
      const email = (await readObject(a.req))?.email;
      const clean = typeof email === 'string' ? normalEmail(email) : '';
      if (clean.length > 254 || !/^[^\s@<>"]+@[^\s@<>"]+\.[^\s@<>"]+$/.test(clean)) return json(400, { error: 'That is not an email address.' });
      const row = await letIn(a.live.db, clean, nowS(a.deps));
      return row ? json(200, row) : json(409, { error: 'The list changed at the same moment. Try again.' });
    },
  },
  {
    method: 'PUT', path: '/api/admin/players/:id', who: 'admin', handle: async a => {
      const status = (await readObject(a.req))?.status;
      if (status !== 'player' && status !== 'admin' && status !== 'removed') return json(400, { error: 'status must be player, admin or removed.' });
      const r = await setStatus(a.live.db, a.id, status);
      return r.ok ? json(200, r.row) : json(r.status, { error: r.error });
    },
  },
  { method: 'DELETE', path: '/api/admin/players/:id/saves', who: 'admin', handle: a => deleteAllSaves(a.live.db, a.id) },

  { method: 'GET', path: '/api/aar', who: 'playtester', page: true, needs: surveyNeeds, handle: async () => page(200, "You're signed in", 'Go back to the game; your survey will send.') },
  { method: 'POST', path: '/api/aar', who: 'playtester', needs: surveyNeeds, handle: a => postSurvey(a.req, a.live, a.deps) },
];

const nowS = (deps: Deps) => Math.floor(deps.now().getTime() / 1000);

function matchPath(pattern: string, path: string): { id: string } | null {
  const want = pattern.split('/'), got = path.split('/');
  if (want.length !== got.length) return null;
  let id = '';
  for (let i = 0; i < want.length; i++) {
    if (want[i] === ':id') {
      if (!/^[A-Za-z0-9_-]{1,64}$/.test(got[i]!)) return null;
      id = got[i]!;
    } else if (want[i] !== got[i]) return null;
  }
  return { id };
}

const isIn = (p: Player) => p.status === 'player' || p.status === 'admin';

function allowed(who: Who, p: Player, live: Live): boolean {
  switch (who) {
    case 'in': return isIn(p);
    case 'admin': return p.status === 'admin';
    case 'playtester': return p.status === 'admin' && p.email === live.adminEmail;
  }
}

/** Previews and local dev. Nothing here can touch a database or Google: test mode is given neither. */
function testAnswer(route: Route, url: URL): Response {
  if (route.path === '/api/me') return json(200, { status: 'test', name: 'Test player' } satisfies SignedMe);
  if (route.path === '/api/signin') return redirect(safeBack(url.searchParams.get('back'), url.origin));
  const text = route.path === '/api/aar' ? 'Surveys cannot be sent from a preview.' : 'This is a preview: there is no sign-in and no player data here.';
  // 503 keeps the survey waiting in the browser instead of dropping it (src/ui/aar/send.ts).
  return refuse(route, route.path === '/api/aar' ? 503 : 403, text);
}

const refuse = (route: Route, status: number, error: string) => (route.page ? page(status, 'Not available', error, { href: '/', label: 'Back to the game' }) : json(status, { error }));

export async function handleApi(req: Request, env: Env, deps: Deps): Promise<Response> {
  const url = new URL(req.url);
  const here = ROUTES.map(route => ({ route, m: matchPath(route.path, url.pathname) })).filter(x => x.m);
  if (!here.length) return json(404, { error: 'No such route.' });
  const hit = here.find(x => x.route.method === req.method);
  if (!hit) return json(405, { error: 'Wrong method.' }, { Allow: here.map(x => x.route.method).join(', ') });
  const { route } = hit;

  const live = setup(env, url);
  if (live.mode === 'off') return refuse(route, 503, live.error);
  if (live.mode === 'test') return testAnswer(route, url);

  // The live site has one address. Its workers.dev addresses reach the same database, so they get nothing.
  if (url.origin !== live.origin) return refuse(route, 403, `Sign-in works only at ${live.origin}.`);
  // Another site can make a browser send a request here, but cannot fake this header or leave it out.
  if (route.method !== 'GET' && req.headers.get('Origin') !== live.origin) return json(403, { error: 'This request did not come from the game.' });
  const missing = route.needs?.(live);
  if (missing) return refuse(route, 503, missing);

  try {
    const ask: Ask = { req, url, live, deps, id: hit.m!.id };
    const player = await whoIsAsking(req, live.db, nowS(deps));
    if (route.who === 'anyone') return await route.handle(ask, player);
    if (!player) return route.page ? redirect(`${live.origin}/api/signin?back=${encodeURIComponent(url.pathname)}`) : json(401, { error: 'Not signed in.' });
    if (!allowed(route.who, player, live)) return refuse(route, 403, 'Your account may not do this.');
    return await route.handle(ask, player);
  } catch (e) {
    // Only the route and the kind of error: a message could hold an email address.
    console.error('api', route.method, route.path, e instanceof Error ? e.name : 'error');
    return refuse(route, 500, 'Something went wrong on the server. Try again.');
  }
}

export default {
  async fetch(req: Request, env: Env): Promise<Response> {
    const path = new URL(req.url).pathname;
    if (path === '/api' || path.startsWith('/api/')) return handleApi(req, env, { fetch: (...a) => fetch(...a), now: () => new Date() });
    return env.ASSETS.fetch(req);
  },
};
