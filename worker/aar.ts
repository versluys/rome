// Playtest survey (AAR) for the Worker: payload validation, GitHub issue formatting and the route itself.
// Payload format: docs/playtest/README.md. Who may post is decided in worker/index.ts, before this runs.
import { json } from './http';
import type { Deps, Live } from './setup';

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

// ---------- Route ----------

async function github(live: Live, deps: Deps, path: string, body: unknown): Promise<Response> {
  return deps.fetch(`https://api.github.com/repos/${live.repo}${path}`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${live.githubToken}`,
      Accept: 'application/vnd.github+json',
      'X-GitHub-Api-Version': '2022-11-28',
      'User-Agent': 'rome-aar-worker',
      'Content-Type': 'application/json',
    },
    body: JSON.stringify(body),
  });
}

export async function postSurvey(req: Request, live: Live, deps: Deps): Promise<Response> {
  const text = await req.text();
  if (new TextEncoder().encode(text).length > MAX_BODY_BYTES) return json(400, { error: 'Body is over 512 KB.' });
  let parsed: unknown;
  try { parsed = JSON.parse(text); } catch { return json(400, { error: 'Body is not valid JSON.' }); }
  const v = validate(parsed);
  if (!v.ok) return json(400, { error: v.error });

  const date = deps.now().toISOString().slice(0, 10);
  const { body, logComments } = issueBody(v.value);
  const r = await github(live, deps, '/issues', { title: issueTitle(v.value, date), body, labels: ['playtest'] });
  if (!r.ok) return json(502, { error: `GitHub refused the issue (HTTP ${r.status}).` });
  const issue = (await r.json()) as { number: number; html_url: string };
  for (const c of logComments) {
    const rc = await github(live, deps, `/issues/${issue.number}/comments`, { body: c });
    if (!rc.ok) return json(201, { issue: issue.number, url: issue.html_url, warning: `Order log part failed (HTTP ${rc.status}).` });
  }
  return json(201, { issue: issue.number, url: issue.html_url });
}
