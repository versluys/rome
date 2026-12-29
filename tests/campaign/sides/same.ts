// npx tsx tests/campaign/sides/same.ts write|check <file> [seeds] [turns] [workers]
// Shows that a change to the code changes no campaign (#327). `write` plays whole campaigns and old saves and keeps a mark of the state after
// every turn; `check` plays them again, on changed code, and names the first turn that differs. Write with the code of `main`, check with yours.
import { spawn } from 'node:child_process';
import { createHash } from 'node:crypto';
import { readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { createCampaign } from '../../../src/campaign';
import { FACTIONS, type CampaignState, type SaveFile } from '../../../src/shared/campaign';
import { play, type Kind } from '../wars/play';
import { realWorld } from '../world';

const [what, file, seeds = '2', turns = '40', workers = '6', part] = process.argv.slice(2);
if ((what !== 'write' && what !== 'check') || !file) throw new Error('Say write or check, and a file.');
/** The state as text, with the keys in order, so that only what is in it counts. */
const text = (x: unknown): string => (Array.isArray(x) ? `[${x.map(text).join()}]` : x && typeof x === 'object' ? `{${Object.entries(x).filter(([, v]) => v !== undefined).sort(([a], [b]) => (a < b ? -1 : 1)).map(([k, v]) => `${k}:${text(v)}`).join()}}` : JSON.stringify(x) ?? 'null');
const mark = (s: CampaignState): string => createHash('sha256').update(text(s)).digest('hex').slice(0, 12);

const KINDS: readonly Kind[] = ['idle', 'average', 'navy'], SAVES = ['tests/saves/old/format-1.json', 'tests/campaign/old/before-walls.json', 'tests/campaign/old/caravans.json'];
// The four that begin a campaign today, by name: a longer list of sides must not add to what is compared.
const FOUR = FACTIONS.slice(0, 4);
const jobs: [string, () => string[]][] = [
  // At war from the first turn, and at peace, as the game begins.
  ...['middle', 'middle-peace'].flatMap(level => FOUR.flatMap(f => KINDS.flatMap(kind => Array.from({ length: +seeds }, (_, seed): [string, () => string[]] => [`${level} ${f} ${kind} ${seed + 1}`, () => {
    const all: string[] = []; play(level, f, kind, seed + 1, +turns, (s, was) => { if (s.turn !== was.turn) all.push(mark(s)); }); return all;
  }])))),
  ...SAVES.map((path): [string, () => string[]] => [path, () => {
    const x = JSON.parse(readFileSync(path, 'utf8')) as SaveFile | CampaignState, api = createCampaign(realWorld()), all: string[] = []; let s = 'state' in x ? x.state : x;
    for (let i = 0; i < +turns; i++) { const r = api.apply(s, { kind: 'endTurn' }); if (!r.ok) { all.push(`refused: ${r.reason}`); break; } all.push(mark(s = r.state)); }
    return all;
  }]),
];

if (part !== undefined) for (const [i, [name, run]] of jobs.entries()) { if (i % +workers === +part) console.log(JSON.stringify([name, run()])); }
else {
  const out = await Promise.all(Array.from({ length: +workers }, (_, i) => new Promise<string>((ok, no) => {
    const p = spawn(process.execPath, ['--import', 'tsx', fileURLToPath(import.meta.url), what, file, seeds, turns, workers, String(i)], { stdio: ['ignore', 'pipe', 'inherit'] }); let all = '';
    p.stdout.on('data', d => { all += d; }); p.on('exit', code => (code ? no(new Error(`part ${i} stopped with ${code}`)) : ok(all)));
  })));
  const now = Object.fromEntries(out.flatMap(x => x.split('\n').filter(Boolean).map(l => JSON.parse(l) as [string, string[]])).sort(([a], [b]) => (a < b ? -1 : 1)));
  const count = Object.values(now).reduce((n, x) => n + x.length, 0);
  if (what === 'write') { writeFileSync(file, JSON.stringify(now, null, 1)); console.log(`${Object.keys(now).length} campaigns, ${count} turns, written to ${file}`); }
  else {
    const was = JSON.parse(readFileSync(file, 'utf8')) as Record<string, string[]>, names = [...new Set([...Object.keys(was), ...Object.keys(now)])];
    const off = names.flatMap(n => { const a = was[n] ?? [], b = now[n] ?? [], at = Array.from({ length: Math.max(a.length, b.length) }, (_, i) => i).find(i => a[i] !== b[i]); return at === undefined ? [] : [`${n}: differs from end of turn ${at + 1} on`]; });
    console.log(off.length ? `${off.length} of ${names.length} campaigns differ\n${off.join('\n')}` : `The same: ${names.length} campaigns, ${count} turns`);
    if (off.length) process.exitCode = 1;
  }
}
