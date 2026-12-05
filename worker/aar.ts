// Playtest survey (AAR) logic for the Worker: payload validation, Cloudflare Access check,
// and GitHub issue formatting. Payload format: docs/playtest/README.md. Owned by the Lead.

export const MAX_BODY_BYTES = 512 * 1024;
/** GitHub rejects issue and comment bodies over 65,536 characters. Stay well under. */
export const MAX_GITHUB_BODY = 60_000;

export interface Answer { id: string; q: string; a: string | number }
export interface SideCasualties { start: number; killed: number; fled: number }
export interface AarPayload {
  v: 1;
  pr: number | null;
  sha: string | null;
  result: 'win' | 'loss' | 'draw';
  playerSide: 0 | 1;
  battle: {
    seed: number; ticks: number; durationS: number; winner: 0 | 1 | -1;
    armies: unknown[]; casualties: SideCasualties[]; orderLog: unknown[];
  };
  device: { ua: string; w: number; h: number; dpr: number };
  briefing: { changed: string[]; watch: string[] } | null;
  answers: Answer[];
  skipped: boolean;
}

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const isNum = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const isStrs = (v: unknown): v is string[] => Array.isArray(v) && v.every(s => typeof s === 'string');

/** Returns the payload, or a short reason it is invalid. */
export function validate(body: unknown): { ok: true; value: AarPayload } | { ok: false; error: string } {
  const bad = (error: string) => ({ ok: false as const, error });
  if (!isObj(body)) return bad('body must be a JSON object');
  if (body.v !== 1) return bad('v must be 1');
  if (!(body.pr === null || (Number.isInteger(body.pr) && (body.pr as number) > 0))) return bad('pr must be a PR number or null');
  if (!(body.sha === null || (typeof body.sha === 'string' && /^[0-9a-f]{7,40}$/.test(body.sha)))) return bad('sha must be a commit hash or null');
  if (!['win', 'loss', 'draw'].includes(body.result as string)) return bad('result must be win, loss or draw');
  if (body.playerSide !== 0 && body.playerSide !== 1) return bad('playerSide must be 0 or 1');
  const b = body.battle;
  if (!isObj(b)) return bad('battle missing');
  if (!isNum(b.seed) || !isNum(b.ticks) || !isNum(b.durationS)) return bad('battle.seed, ticks and durationS must be numbers');
  if (![0, 1, -1].includes(b.winner as number)) return bad('battle.winner must be 0, 1 or -1');
  if (!Array.isArray(b.armies) || b.armies.length !== 2) return bad('battle.armies must have 2 entries');
  if (!Array.isArray(b.casualties) || b.casualties.length !== 2 ||
      !b.casualties.every(c => isObj(c) && isNum(c.start) && isNum(c.killed) && isNum(c.fled)))
    return bad('battle.casualties must be 2 entries of { start, killed, fled }');
  if (!Array.isArray(b.orderLog) || !b.orderLog.every(o => isObj(o) && Number.isInteger(o.tick) && typeof o.kind === 'string' && Array.isArray(o.args)))
    return bad('battle.orderLog must be a list of { tick, kind, args }');
  const d = body.device;
  if (!isObj(d) || typeof d.ua !== 'string' || !isNum(d.w) || !isNum(d.h) || !isNum(d.dpr)) return bad('device must be { ua, w, h, dpr }');
  const br = body.briefing;
  if (!(br === null || (isObj(br) && isStrs(br.changed) && isStrs(br.watch)))) return bad('briefing must be { changed, watch } or null');
  if (!Array.isArray(body.answers) || body.answers.length > 12 ||
      !body.answers.every(a => isObj(a) && typeof a.id === 'string' && typeof a.q === 'string' &&
        (typeof a.a === 'string' ? a.a.length <= 2000 : isNum(a.a))))
    return bad('answers must be up to 12 entries of { id, q, a }');
  if (typeof body.skipped !== 'boolean') return bad('skipped must be true or false');
  return { ok: true, value: body as unknown as AarPayload };
}

// ---------- Cloudflare Access ----------

interface Jwk { kid: string; kty: string; n: string; e: string; alg?: string }
export type CertFetcher = (url: string) => Promise<{ keys: Jwk[] }>;

const b64url = (s: string) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((s.length + 3) % 4)), c => c.charCodeAt(0));
const keyCache = new Map<string, CryptoKey>();

/**
 * Verifies the Cloudflare Access token (header Cf-Access-Jwt-Assertion) against the team's
 * signing keys and returns the signed-in email, or null. Checks signature (RS256), expiry,
 * issuer and, when set, the application audience tag.
 */
export async function accessEmail(token: string | null, team: string, aud: string | undefined, certs: CertFetcher, nowS: number): Promise<string | null> {
  if (!token) return null;
  const parts = token.split('.');
  if (parts.length !== 3) return null;
  const [h, p, sig] = parts as [string, string, string];
  let header: { kid?: string; alg?: string }, claims: { email?: string; exp?: number; nbf?: number; iss?: string; aud?: string | string[] };
  try {
    header = JSON.parse(new TextDecoder().decode(b64url(h)));
    claims = JSON.parse(new TextDecoder().decode(b64url(p)));
  } catch { return null; }
  if (header.alg !== 'RS256' || !header.kid) return null;
  const iss = `https://${team}`;
  let key = keyCache.get(`${team}/${header.kid}`);
  if (!key) {
    const { keys } = await certs(`${iss}/cdn-cgi/access/certs`);
    const jwk = keys.find(k => k.kid === header.kid);
    if (!jwk) return null;
    key = await crypto.subtle.importKey('jwk', { kty: jwk.kty, n: jwk.n, e: jwk.e, alg: 'RS256', ext: true },
      { name: 'RSASSA-PKCS1-v1_5', hash: 'SHA-256' }, false, ['verify']);
    keyCache.set(`${team}/${header.kid}`, key);
  }
  const ok = await crypto.subtle.verify('RSASSA-PKCS1-v1_5', key, b64url(sig), new TextEncoder().encode(`${h}.${p}`));
  if (!ok) return null;
  if (claims.iss !== iss) return null;
  if (typeof claims.exp !== 'number' || claims.exp < nowS) return null;
  if (typeof claims.nbf === 'number' && claims.nbf > nowS + 60) return null;
  if (aud) {
    const auds = Array.isArray(claims.aud) ? claims.aud : [claims.aud];
    if (!auds.includes(aud)) return null;
  }
  return typeof claims.email === 'string' ? claims.email : null;
}

export function clearKeyCache(): void { keyCache.clear(); }

// ---------- GitHub issue ----------

const cell = (s: unknown) => String(s).replace(/\|/g, '\\|').replace(/\r?\n/g, ' ');
const quote = (s: string) => s.split(/\r?\n/).map(l => `> ${l}`).join('\n');

export function issueTitle(p: AarPayload, date: string): string {
  return `AAR: ${p.pr ? `PR #${p.pr}` : 'production'}, ${date}, ${p.result}`;
}

/** The issue body, plus any order-log parts that did not fit and go into follow-up comments. */
export function issueBody(p: AarPayload): { body: string; logComments: string[] } {
  const lines: string[] = [];
  lines.push(p.pr ? `Playtest survey from Eric on the preview of PR #${p.pr}.` : 'Playtest survey from Eric on a production build.', '');
  lines.push('## Briefing shown', '');
  if (p.briefing) {
    lines.push('**What changed**', ...p.briefing.changed.map(s => `- ${s}`), '', '**Watch for**', ...p.briefing.watch.map(s => `- ${s}`), '');
  } else lines.push('No briefing for this build (no player-visible change listed).', '');
  lines.push('## Answers', '');
  if (p.skipped) lines.push('Eric skipped the questions.', '');
  else if (!p.answers.length) lines.push('No answers.', '');
  else for (const a of p.answers) lines.push(`**${a.q}**`, '', quote(String(a.a)), '');
  const side = (i: 0 | 1) => (i === p.playerSide ? 'Eric' : 'Computer');
  const c = p.battle.casualties;
  lines.push('## Battle facts (recorded automatically)', '', '| | |', '|---|---|');
  lines.push(`| Result | ${p.result} (winner: ${p.battle.winner === -1 ? 'none' : side(p.battle.winner)}) |`);
  lines.push(`| Build | ${p.pr ? `PR #${p.pr}` : 'production'}, commit ${p.sha ? `\`${p.sha.slice(0, 12)}\`` : 'unknown'} |`);
  lines.push(`| Seed | ${p.battle.seed} |`);
  lines.push(`| Length | ${Math.floor(p.battle.durationS / 60)}:${String(Math.round(p.battle.durationS % 60)).padStart(2, '0')} (${p.battle.ticks} ticks) |`);
  for (const i of [0, 1] as const) {
    const a = p.battle.armies[i];
    lines.push(`| Side ${i} (${side(i)}) | ${cell(typeof a === 'string' ? a : JSON.stringify(a))}: ${c[i]!.killed} killed, ${c[i]!.fled} fled, of ${c[i]!.start} |`);
  }
  lines.push(`| Device | ${p.device.w} x ${p.device.h} at ${p.device.dpr}x, ${cell(p.device.ua)} |`, '');
  lines.push(`Replay: \`SIM.replay({ seed: ${p.battle.seed}${typeof p.battle.armies[0] === 'string' ? '' : ', armies'} }, orderLog, ${p.battle.ticks})\` with the order log below.`, '');

  const head = lines.join('\n');
  const log = JSON.stringify(p.battle.orderLog);
  const block = (s: string, label: string) => `<details><summary>${label}</summary>\n\n\`\`\`json\n${s}\n\`\`\`\n\n</details>\n`;
  const whole = block(log, `Order log (${p.battle.orderLog.length} orders)`);
  if (head.length + whole.length <= MAX_GITHUB_BODY) return { body: head + '\n' + whole, logComments: [] };

  // Too long for one body: split the JSON text into chunks, one per comment. Join the chunks in order to rebuild it.
  const size = MAX_GITHUB_BODY - 500;
  const chunks: string[] = [];
  for (let i = 0; i < log.length; i += size) chunks.push(log.slice(i, i + size));
  const n = chunks.length;
  return {
    body: head + `\nThe order log (${p.battle.orderLog.length} orders) is too long for this body; it follows in ${n} comments. Join the parts in order to rebuild the JSON.\n`,
    logComments: chunks.map((s, i) => block(s, `Order log part ${i + 1} of ${n}`)),
  };
}
