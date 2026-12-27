// QA matchup matrix. Owned by the QA agent.
// Every unit type fights every other one on one, both AI-controlled, over many seeds.
// If the Unit Designer has written docs/units/counters.json, each cell is checked against
// the intended result. A cell is flagged only when it disagrees by more than the margin of error
// (issue #45); cells that miss the intent but sit inside the margin are listed as "close".
//
// Usage: npm run qa:matchups -- [label] [battles per pair] [--battles=N] [--only=<key>,<key>,...]
//                                [--max-seconds=S] [--cost-equal | --manpower-equal] [--budget=N]
//
// Default: units fight at their recruited size, 20 battles per cell, every unit against every unit.
// --battles=N:      battles per cell (default 20). Same as the second positional argument, which still works.
// --only=a,b,...:   run only the cells whose row and column units are both in the list. Keys are the unit
//                   keys in src/data/units.ts (heavy, rr_marine, hc_torc, ...); an unknown key is an error.
//                   Example: npm run qa:matchups -- t --only=rr_marine,hc_torc --battles=10
//                   In the scaled modes the budget is still worked out over every unit, so a cell
//                   is the same here as in the full run.
// --max-seconds=S:  time limit per fight in sim seconds (default 600, issue #133). A fight still going
//                   at the limit is a draw, and the report counts those per cell.
// --cost-equal:     every unit is resized so it costs the same coin (issue #34).
// --manpower-equal: every unit is resized so it draws the same manpower.
// --budget=N:       the coin or manpower each unit gets; defaults to the dearest unit's price,
//                   so no unit is scaled below its recruited size.
// --part=i/n:       run only part i of n and write its cells to reports/matchups/<label>.part-i.json. CI shares
//                   the matrix over several machines this way.
// --join=<dir>:     fight nothing: write the report from the parts in that folder. It fails if a cell is missing.
//
// The cells run in parallel, one worker process per CPU core (QA_WORKERS sets the count; QA_WORKERS=1
// runs everything in this process). Each cell depends only on its two units and the seeds, so the
// report is the same however many workers run it. A worker is this script started with the same
// arguments plus --worker=i/n: it runs every n-th cell and prints the results as JSON.
import { execFile } from 'node:child_process';
import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { availableParallelism } from 'node:os';
import { fileURLToPath } from 'node:url';
import type { ArmySpec, UnitType } from '../../src/shared/battle';
import { SIM } from '../../tests/gates/harness';
import { pool, PIECES } from './pool';

const args = process.argv.slice(2);
const pos = args.filter((a) => !a.startsWith('--'));
const flags = args.filter((a) => a.startsWith('--'));
const label = pos[0] || 'local';
let N = 20;
let nSet: string | undefined;
let MAX_SECONDS = 600;
let only: string[] | undefined;
let worker: [number, number] | undefined;
let part: [number, number] | undefined;
let joinDir: string | undefined;
const setBattles = (v: string, from: string) => {
  const n = Number(v);
  if (!Number.isInteger(n) || n < 1) throw new Error(`Bad battle count: ${from}`);
  if (nSet !== undefined && n !== N) throw new Error(`Two different battle counts: ${nSet} and ${from}.`);
  N = n;
  nSet = from;
};
if (pos[1] !== undefined) setBattles(pos[1], pos[1]);
if (pos.length > 2) throw new Error(`Too many positional arguments: ${pos.join(' ')}. Usage: [label] [battles per pair] [--flags]`);

type Mode = 'recruited' | 'coin' | 'manpower';
let mode: Mode = 'recruited';
let budgetArg: number | undefined;
for (const f of flags) {
  if (f === '--cost-equal' || f === '--manpower-equal') {
    const m: Mode = f === '--cost-equal' ? 'coin' : 'manpower';
    if (mode !== 'recruited' && mode !== m) throw new Error('Use either --cost-equal or --manpower-equal, not both.');
    mode = m;
  } else if (f.startsWith('--battles=')) {
    setBattles(f.slice('--battles='.length), f);
  } else if (f.startsWith('--max-seconds=')) {
    MAX_SECONDS = Number(f.slice('--max-seconds='.length));
    if (!(MAX_SECONDS > 0)) throw new Error(`Bad time limit: ${f}`);
  } else if (f.startsWith('--only=')) {
    only = [...new Set(f.slice('--only='.length).split(',').map((k) => k.trim()).filter(Boolean))];
  } else if (f.startsWith('--worker=')) {
    const [i, n] = f.slice('--worker='.length).split('/').map(Number);
    worker = [i!, n!];
  } else if (f.startsWith('--part=')) {
    const m = /^(\d+)\/(\d+)$/.exec(f.slice('--part='.length));
    part = m ? [Number(m[1]), Number(m[2])] : undefined;
    if (!part || part[0] < 1 || part[0] > part[1]) throw new Error(`Bad part: ${f}. Use --part=1/4 to --part=4/4.`);
  } else if (f.startsWith('--join=')) {
    joinDir = f.slice('--join='.length);
  } else if (f.startsWith('--budget=')) {
    budgetArg = Number(f.slice('--budget='.length));
    if (!(budgetArg > 0)) throw new Error(`Bad budget: ${f}`);
  } else {
    throw new Error(`Unknown flag ${f}. Known: --battles=N, --only=<key>,<key>,..., --max-seconds=S, --cost-equal, --manpower-equal, --budget=N, --part=i/n, --join=<dir>`);
  }
}
if (part && joinDir !== undefined) throw new Error('Use either --part or --join, not both.');
if (budgetArg !== undefined && mode === 'recruited') throw new Error('--budget needs --cost-equal or --manpower-equal.');

type Intent = 'win' | 'lose' | 'even';
/** counters.json shape: { "expect": { "<row type>": { "<column type>": "win" | "lose" | "even" } } } */
const intents: Record<string, Record<string, Intent>> = existsSync('docs/units/counters.json')
  ? (JSON.parse(readFileSync('docs/units/counters.json', 'utf8')).expect ?? {})
  : {};

// ---------------------------------------------------------------------------------------------
// Prices and unit sizes for the scaled modes.

/** Where a unit's price came from, and the number used. */
interface Price { value: number | null; source: string; note: string }

/**
 * A row of a markdown price table in docs/units/. Only rows whose label and men both match a unit
 * in the sim count, so a doc price is used only if it maps cleanly to an existing unit key.
 */
interface DocRow { file: string; section: string; label: string; men: number; coin: string; manpower: string }

function docPriceRows(file: string): DocRow[] {
  if (!existsSync(file)) return [];
  const lines = readFileSync(file, 'utf8').split('\n');
  const cells = (l: string) => l.trim().replace(/^\|/, '').replace(/\|$/, '').split('|').map((c) => c.trim());
  const rows: DocRow[] = [];
  let section = '';
  for (let i = 0; i < lines.length; i++) {
    const l = lines[i]!;
    if (/^#{2,}\s/.test(l)) section = l.replace(/^#+\s*/, '').trim();
    if (!l.trim().startsWith('|') || !/^\s*\|\s*-/.test(lines[i + 1] ?? '')) continue;
    const head = cells(l).map((c) => c.toLowerCase());
    const col = (name: string) => head.indexOf(name);
    const [cu, cm, cc, cp] = [col('unit'), col('men'), col('coin'), col('manpower')];
    if (cu < 0 || cm < 0 || (cc < 0 && cp < 0)) continue;
    for (let j = i + 2; j < lines.length && lines[j]!.trim().startsWith('|'); j++) {
      const r = cells(lines[j]!);
      rows.push({ file, section, label: (r[cu] ?? '').replace(/\*/g, '').trim(), men: Number(r[cm]),
        coin: cc >= 0 ? (r[cc] ?? '') : '', manpower: cp >= 0 ? (r[cp] ?? '') : '' });
    }
  }
  return rows;
}

const DOC_FILES = ['docs/units/costs.md', 'docs/units/roster.md'];

function priceFor(T: UnitType, m: 'coin' | 'manpower'): Price {
  if (T.cost) return { value: T.cost[m] > 0 ? T.cost[m] : null, source: '`src/data/units.ts`', note: T.cost[m] > 0 ? '' : `${m} is 0` };
  const rows = DOC_FILES.flatMap(docPriceRows).filter((r) => r.label === T.label && r.men === T.men && (m === 'coin' ? r.coin : r.manpower));
  const first = rows[0];
  if (!first) return { value: null, source: 'none', note: `no ${m} in \`src/data/units.ts\` and no doc price matching label "${T.label}" with ${T.men} men` };
  const cell = m === 'coin' ? first.coin : first.manpower;
  const listed = Number(/^\d+/.exec(cell)?.[0] ?? NaN);
  const formula = Number(/formula:\s*(\d+)/.exec(cell)?.[1] ?? NaN);
  const source = `\`${first.file}\`, table under "${first.section}"`;
  const others = rows.slice(1).filter((r) => (m === 'coin' ? r.coin : r.manpower) !== cell);
  const conflict = others.length ? ` Other doc tables disagree (${others.map((r) => `"${m === 'coin' ? r.coin : r.manpower}" in ${r.file}`).join(', ')}).` : '';
  if (listed > 0) return { value: listed, source, note: conflict.trim() };
  if (m === 'coin' && formula > 0) {
    return { value: formula, source, note: `Listed price is 0 (free with a general); the formula price ${formula} is used instead, so this shows what the unit is worth at its formula price.${conflict}` };
  }
  return { value: null, source, note: `listed ${m} is ${cell || 'empty'}, so the unit cannot be scaled to equal ${m} and is left out.${conflict}` };
}

/** A scaled unit never goes below half its recruited size (and never below 8 men), nor above four times it. */
const floorMen = (men: number) => Math.max(8, Math.ceil(men / 2));
const capMen = (men: number) => men * 4;

interface Size { men: number; files: number; price: number | null; perMan: number; target: number; clamped: boolean; src: Price }

const allKeys = Object.keys(SIM.TYPES);
if (only) {
  const unknown = only.filter((k) => !allKeys.includes(k));
  if (unknown.length) throw new Error(`Unknown unit key${unknown.length > 1 ? 's' : ''} in --only: ${unknown.join(', ')}. Known: ${allKeys.join(', ')}`);
  if (only.length < 2) throw new Error('--only needs at least two unit keys.');
}
const sizes: Record<string, Size> = {};
let budget = 0;
if (mode !== 'recruited') {
  for (const k of allKeys) {
    const T = SIM.TYPES[k]!;
    const src = priceFor(T, mode);
    sizes[k] = { men: T.men, files: T.files, price: src.value, perMan: src.value ? src.value / T.men : 0, target: T.men, clamped: false, src };
  }
  const priced = allKeys.filter((k) => sizes[k]!.price);
  if (priced.length < 2) throw new Error(`Fewer than two units have a ${mode} price; nothing to compare.`);
  budget = budgetArg ?? Math.max(...priced.map((k) => sizes[k]!.price!));
  for (const k of priced) {
    const T = SIM.TYPES[k]!, z = sizes[k]!;
    z.target = budget / z.perMan;
    const men = Math.min(capMen(T.men), Math.max(floorMen(T.men), Math.round(z.target)));
    z.clamped = men !== Math.round(z.target);
    z.men = men;
    // Width and depth both grow by the square root of the size change, so the block keeps its shape.
    z.files = men === T.men ? T.files : Math.max(4, Math.min(men, Math.round(T.files * Math.sqrt(men / T.men))));
  }
}
const inOnly = (k: string) => !only || only.includes(k);
const keys = (mode === 'recruited' ? allKeys : allKeys.filter((k) => sizes[k]!.price)).filter(inOnly);
if (only && keys.length < 2) throw new Error(`Fewer than two of the --only units can be run in this mode (left: ${keys.join(', ') || 'none'}).`);
const menOf = (k: string) => (mode === 'recruited' ? SIM.TYPES[k]!.men : sizes[k]!.men);

// ---------------------------------------------------------------------------------------------
// Battles.

const army = (t: string, z: number): ArmySpec => ({ name: t, captain: '', units: [{ t, n: SIM.TYPES[t]!.label, x: 0, z }] });

/** The longest fight that ended before the time limit, in sim seconds: shows how much headroom the limit has. */
let longest = 0;
/** draw counts every battle with no winner; timeout counts the draws that were still fighting at the time limit. */
interface Cell { win: number; lose: number; draw: number; timeout: number; deadA: number; deadB: number }

function fight(a: string, b: string): Cell {
  let win = 0, lose = 0, draw = 0, timeout = 0, lostA = 0, lostB = 0;
  for (let seed = 1; seed <= N; seed++) {
    SIM.init({ seed, armies: [army(a, -60), army(b, 60)], matchup: true });
    SIM.setAI(0, true);
    SIM.setAI(1, true);
    SIM.start();
    while (!SIM.S.over && SIM.S.t < MAX_SECONDS) SIM.step(SIM.DT);
    const S = SIM.S;
    if (!S.over) timeout++; else longest = Math.max(longest, S.t);
    if (!S.over || S.winner === -1) draw++; else if (S.winner === 0) win++; else lose++;
    // Share of each unit killed by the end.
    const dead = (side: 0 | 1, men: number) => S.soldiers.filter((s) => s.side === side && !s.alive).length / men;
    lostA += dead(0, menOf(a));
    lostB += dead(1, menOf(b));
  }
  return { win, lose, draw, timeout, deadA: lostA / N, deadB: lostB / N };
}

const verdict = (c: Cell): Intent => (c.win / N >= 0.6 ? 'win' : c.lose / N >= 0.6 ? 'lose' : 'even');

/**
 * 95% Wilson score interval for a rate of k out of n. Unlike the plain "p ± 1.96 standard errors"
 * interval it stays sensible at 0 and 100%, where most cells of this matrix sit.
 */
function wilson(k: number, n: number): [number, number] {
  const z = 1.96, p = k / n, z2 = z * z;
  const centre = (p + z2 / (2 * n)) / (1 + z2 / n);
  const half = (z / (1 + z2 / n)) * Math.sqrt((p * (1 - p)) / n + z2 / (4 * n * n));
  return [Math.max(0, centre - half), Math.min(1, centre + half)];
}

type Status = 'holds' | 'close' | 'disagrees';
/**
 * The rule (issue #45). "Holds" uses the same 60% verdict as before. A cell that misses it is flagged
 * only if the 95% range rules out the intent; otherwise it is "close". Draws count as a win for neither side.
 * - Intended win: flagged if the row unit's 95% range for its win rate lies entirely below 50%.
 * - Intended lose: flagged if the row unit's 95% range for its loss rate lies entirely below 50%.
 * - Intended even: flagged if either side's 95% range for its win rate lies entirely above 50%.
 */
function status(c: Cell, want: Intent): Status {
  if (verdict(c) === want) return 'holds';
  const [winLo, winHi] = wilson(c.win, N);
  const [loseLo, loseHi] = wilson(c.lose, N);
  const off = want === 'win' ? winHi < 0.5 : want === 'lose' ? loseHi < 0.5 : winLo > 0.5 || loseLo > 0.5;
  return off ? 'disagrees' : 'close';
}

const pctRange = (k: number) => wilson(k, N).map((x) => `${Math.round(100 * x)}%`).join(' to ');
/** The numbers behind a status, in plain words. */
function why(c: Cell, want: Intent): string {
  if (want === 'win') return `row win rate ${Math.round((100 * c.win) / N)}%, 95% range ${pctRange(c.win)}`;
  if (want === 'lose') return `row loss rate ${Math.round((100 * c.lose) / N)}%, 95% range ${pctRange(c.lose)}`;
  return `row win rate 95% range ${pctRange(c.win)}, loss rate 95% range ${pctRange(c.lose)}`;
}

// The sim reads men and files from the unit type when it builds a unit (makeUnit in src/sim/battle.ts).
// In a scaled mode this QA process resizes the types for its own run and puts them back afterwards.
// Nothing is written to src/data/.
type Mutable = { -readonly [K in keyof UnitType]: UnitType[K] };
const saved = new Map<string, { men: number; files: number }>();
if (mode !== 'recruited') {
  for (const k of keys) {
    const T = SIM.TYPES[k] as Mutable;
    saved.set(k, { men: T.men, files: T.files });
    T.men = sizes[k]!.men;
    T.files = sizes[k]!.files;
  }
}

// Every ordered pair of different units, in report order. Cells are dealt out to workers in turn.
const cellKeys = keys.flatMap((a) => keys.filter((b) => b !== a).map((b) => `${a}|${b}`));
const fightKey = (k: string) => { const [a, b] = k.split('|'); return fight(a!, b!); };

if (worker) {
  const [i, n] = worker;
  const cells: Record<string, Cell> = {};
  cellKeys.forEach((k, idx) => { if (idx % n === i) cells[k] = fightKey(k); });
  process.stdout.write(JSON.stringify({ cells, longest }));
  process.exit(0);
}

function runWorker(i: number, n: number): Promise<{ cells: Record<string, Cell>; longest: number }> {
  const self = fileURLToPath(import.meta.url);
  return new Promise((resolve, reject) => {
    execFile(process.execPath, [...process.execArgv, self, ...args, `--worker=${i}/${n}`],
      { maxBuffer: 64 * 1024 * 1024 },
      (err, stdout) => (err ? reject(err) : resolve(JSON.parse(stdout))));
  });
}

const workers = Math.max(1, Math.min(cellKeys.length, Number(process.env.QA_WORKERS) || availableParallelism()));
let done: Record<string, Cell> | undefined;
/** What the parts of a shared run must agree on, so that no report is joined from two different runs. */
const run = JSON.stringify({ N, MAX_SECONDS, mode, budget, cells: cellKeys });
if (part) {
  // Part i of n on this machine: its share of the cells, dealt out over its cores.
  const [i, n] = part;
  const pieces = workers * PIECES, shares = await pool(pieces, workers, (w) => runWorker(i - 1 + w * n, pieces * n));
  mkdirSync('reports/matchups', { recursive: true });
  const cells: Record<string, Cell> = Object.assign({}, ...shares.map((s) => s.cells));
  writeFileSync(`reports/matchups/${label}.part-${i}.json`, JSON.stringify({ run, cells, longest: Math.max(0, ...shares.map((s) => s.longest)) }));
  console.log(`Part ${i} of ${n}: ${Object.keys(cells).length} of ${cellKeys.length} cells.`);
  process.exit(0);
}
if (joinDir !== undefined) {
  done = {};
  for (const f of readdirSync(joinDir).filter((x) => x.startsWith(`${label}.part-`) && x.endsWith('.json'))) {
    const p = JSON.parse(readFileSync(`${joinDir}/${f}`, 'utf8')) as { run: string; cells: Record<string, Cell>; longest: number };
    if (p.run !== run) throw new Error(`${f} is from another run: its units, battles or limits differ.`);
    Object.assign(done, p.cells);
    longest = Math.max(longest, p.longest);
  }
  const missing = cellKeys.filter((k) => !done![k]);
  if (missing.length) throw new Error(`${missing.length} of ${cellKeys.length} cells are missing: a part did not finish.`);
} else if (workers > 1) {
  done = {};
  const pieces = workers * PIECES, parts = await pool(pieces, workers, (i) => runWorker(i, pieces));
  for (const part of parts) { Object.assign(done, part.cells); longest = Math.max(longest, part.longest); }
}

const grid: Record<string, Record<string, Cell>> = {};
const mismatches: string[] = [];
const closeCalls: string[] = [];
try {
  for (const a of keys) {
    grid[a] = {};
    for (const b of keys) {
      if (a === b) continue;
      const c = done ? done[`${a}|${b}`]! : fight(a, b);
      grid[a]![b] = c;
      const want = intents[a]?.[b];
      if (!want) continue;
      const st = status(c, want);
      const line = `- **${SIM.TYPES[a]!.label} vs ${SIM.TYPES[b]!.label}:** intended ${want}, got ${verdict(c)} (${c.win}-${c.lose}-${c.draw}); ${why(c, want)}`;
      if (st === 'disagrees') mismatches.push(line);
      else if (st === 'close') closeCalls.push(line);
    }
  }
} finally {
  for (const [k, v] of saved) Object.assign(SIM.TYPES[k] as Mutable, v);
}

// ---------------------------------------------------------------------------------------------
// Report.

const name = (k: string) => SIM.TYPES[k]!.label;
const cellText = (a: string, b: string) => {
  if (a === b) return '·';
  const c = grid[a]![b]!;
  const want = intents[a]?.[b];
  const flag = want && status(c, want) === 'disagrees' ? ' ⚠' : '';
  const drew = c.draw ? ` d${c.draw}` : '';
  return `${Math.round((100 * c.win) / N)}% (${Math.round(100 * c.deadA)}/${Math.round(100 * c.deadB)})${drew}${flag}`;
};
const rowDraws = (a: string) => keys.reduce((s, b) => s + (a === b ? 0 : grid[a]![b]!.draw), 0);

// Time limit, draws and the unit subset, in plain words for both report modes.
const pairs = keys.length * (keys.length - 1);
const totalDraws = keys.reduce((s, a) => s + rowDraws(a), 0);
const totalTimeouts = keys.reduce((s, a) => s + keys.reduce((t, b) => t + (a === b ? 0 : grid[a]![b]!.timeout), 0), 0);
const limitText = `**Time limit.** Each fight stops after ${MAX_SECONDS} sim seconds. A fight still going then is a draw.
\`dN\` in a cell means N of its ${N} battles were draws; the Draws column is the row total.
Draws in this run: ${totalDraws} of ${pairs * N} battles, ${totalTimeouts} of them stopped by the time limit.
The longest fight that ended on its own took ${Math.round(longest)} s.${totalTimeouts > 0.05 * pairs * N ? `
**More than 5% of battles hit the time limit,** so slow pairs are being scored as draws. Raise it with \`--max-seconds=S\`.` : ''}`;
const subsetText = only
  ? `**Units included (\`--only\`):** ${keys.map((k) => `${name(k)} (\`${k}\`)`).join(', ')}. Only cells between these units were run.\n`
  : '';

/** Margin of error for a rate near 50% from n battles, in points (95%). */
const moe = (n: number) => Math.round(196 * Math.sqrt(0.25 / n));
const hasIntents = Object.keys(intents).length > 0;
const ruleText = `**When a cell is flagged.** A cell holds when it matches the intended counter in \`docs/units/counters.json\`
(a win means the row unit wins at least 60% of its ${N} battles, a loss means it loses at least 60%, anything between is even).
${N} battles cannot pin a win rate down exactly, so each rate has a 95% range: the span of true rates that could plausibly
give this result (Wilson score interval). A cell that misses the intent gets ⚠ only when that range rules the intent out:
an intended win whose win rate range lies entirely below 50%, an intended loss whose loss rate range lies entirely below 50%,
or an intended even where either side's win rate range lies entirely above 50%. A cell that misses the intent but is not ruled
out is listed under "Close" and has no mark. Draws count as a win for neither side.`;

const designSections = !hasIntents
  ? '_No `docs/units/counters.json` yet, so nothing is checked against a design._'
  : [
      mismatches.length ? `## Disagrees with the design\n\n${mismatches.join('\n')}` : closeCalls.length ? '## No intended counter fails by more than the margin of error.' : '',
      closeCalls.length ? `## Close: misses the intent, but inside the margin of error\n\nNot flagged. More battles (\`npm run qa:matchups -- <label> --battles=100\`, with \`--only=\` to run just these units) would settle these.\n\n${closeCalls.join('\n')}` : '',
      !mismatches.length && !closeCalls.length ? '## Every intended counter holds.' : '',
    ].filter(Boolean).join('\n\n');

let md: string;
if (mode === 'recruited') {
  md = `# Matchup matrix: ${label}

Each cell: how often the **row** unit beats the **column** unit one on one, over ${N} seeded battles,
and in brackets the average share of each unit killed (row / column). A win with few deaths on either side means the loser broke and ran.
Units fight at their recruited size (they are not cost-equal yet). ⚠ marks a cell that disagrees
with the intended counter in \`docs/units/counters.json\` by more than the margin of error.

${subsetText}
${limitText}

${hasIntents ? ruleText + '\n' : ''}
| Row beats column | ${keys.map(name).join(' | ')} | Draws |
|---|${keys.map(() => '---').join('|')}|---|
${keys.map((a) => `| **${name(a)}** | ${keys.map((b) => cellText(a, b)).join(' | ')} | ${rowDraws(a)} |`).join('\n')}

${designSections}

A ${N}-battle cell is uncertain by up to about ±${moe(N)} points; that is the margin of error, and the ⚠ rule above already allows for it.

Battles run in matchup mode, which switches off the "last unit on the field" morale penalty (otherwise
every one-on-one fight would start with both units near breaking). Units are AI-controlled, so missile
units skirmish and infantry charge, as they would in a full battle.
`;
} else {
  const unitWord = mode === 'coin' ? 'coin' : 'manpower';
  const title = mode === 'coin' ? 'cost-equal (equal coin)' : 'manpower-equal';
  const cols = keys.length - 1;
  const fmt = (x: number) => (Number.isInteger(x) ? String(x) : x.toFixed(2));

  const sizeRows = allKeys.filter(inOnly).map((k) => {
    const T = SIM.TYPES[k]!, z = sizes[k]!;
    if (!z.price) return `| ${T.label} | ${T.men} | none | ${z.src.source} | | left out | | ${z.src.note} |`;
    const spent = Math.round(z.men * z.perMan);
    const note = [z.clamped ? `Clamped from ${Math.round(z.target)} men by the size limits.` : '', z.src.note].filter(Boolean).join(' ');
    return `| ${T.label} | ${T.men} | ${z.price} | ${z.src.source} | ${fmt(Math.round(z.perMan * 100) / 100)} | ${z.men} (${z.files} wide) | ${spent} | ${note} |`;
  }).join('\n');

  // Score: wins plus half the draws, over every battle in the row.
  const score = (a: string) => {
    let w = 0, d = 0;
    for (const b of keys) if (a !== b) { w += grid[a]![b]!.win; d += grid[a]![b]!.draw; }
    return (w + d / 2) / (N * cols);
  };
  const rowMoe = moe(N * cols);
  const scoreRows = keys.map((a) => {
    const s = Math.round(100 * score(a));
    const read = s > 50 + rowMoe ? `wins more than its ${unitWord} says: looks underpriced`
      : s < 50 - rowMoe ? `wins less than its ${unitWord} says: looks overpriced` : 'within the margin of error of fair';
    return `| ${name(a)} | ${s}% | ${read} |`;
  }).join('\n');

  const evens: string[] = [];
  for (const a of keys) for (const b of keys) {
    if (a < b && intents[a]?.[b] === 'even') {
      const c = grid[a]![b]!;
      const p = Math.round((100 * c.win) / N);
      const st = status(c, 'even');
      const read = st === 'holds' ? 'holds: neither side wins 60% or more'
        : st === 'close' ? 'close: one side wins 60% or more, but inside the margin of error'
        : 'disagrees: one side wins by more than the margin of error';
      evens.push(`- **${name(a)} vs ${name(b)}:** ${p}% (${c.win}-${c.lose}-${c.draw}); ${read} (${why(c, 'even')}).`);
    }
  }

  md = `# Matchup matrix: ${label}, ${title}

Each cell: how often the **row** unit beats the **column** unit one on one, over ${N} seeded battles,
and in brackets the average share of each unit killed (row / column). A win with few deaths on either side means the loser broke and ran.

**${mode === 'coin' ? 'Cost-equal' : 'Manpower-equal'} mode.** Every unit is resized so it ${mode === 'coin' ? 'costs the same coin' : 'draws the same manpower'}: ${budget} ${unitWord} each.
A unit is not a fixed size here; it is as many men as that ${unitWord} buys.

${subsetText}
${limitText}

${hasIntents ? ruleText + `\nThe intents are written for recruited size, so a ⚠ here is evidence about ${unitWord} prices for the Unit Designer, not necessarily a bug.\n` : ''}
**Scaling rule.**
- ${unitWord[0]!.toUpperCase() + unitWord.slice(1)} per man = the unit's ${unitWord} price / its recruited men. The price is treated as linear in men${mode === 'coin' ? ', so the 40-coin fixed cost per unit in the `docs/units/costs.md` formula is spread over the men rather than charged once' : ''}.
- Men in this matrix = ${budget} / ${unitWord} per man, rounded to the nearest whole man. ${budgetArg === undefined ? `The budget is the dearest unit's price, so no unit is scaled below its recruited size.` : `The budget was set with \`--budget=${budget}\`.`}
- Limits: never below half the recruited size or 8 men, whichever is more, and never above four times the recruited size. A clamped unit is noted in the table below, with the ${unitWord} it actually fights with.
- The front rank widens (and the block deepens) by the square root of the size change, so the unit keeps its shape. A unit that stays at its recruited size keeps its recruited width.
- A general's unit still has one general (4 hit points); scaling adds or removes guards only.
- Units with no usable ${unitWord} price are left out.

| Unit | Recruited men | ${unitWord[0]!.toUpperCase() + unitWord.slice(1)} price | Price source | Per man | Men in this matrix | ${unitWord[0]!.toUpperCase() + unitWord.slice(1)} at that size | Note |
|---|---|---|---|---|---|---|---|
${sizeRows}

${mode === 'coin' ? '`src/data/units.ts` has no `cost` field on any unit yet (prices arrive with the roster build, #31), so a price is taken from `docs/units/` only when a table row there has the same label and the same number of men as a unit in the sim.\n\n' : ''}| Row beats column | ${keys.map((k) => `${name(k)} (${menOf(k)})`).join(' | ')} | Draws |
|---|${keys.map(() => '---').join('|')}|---|
${keys.map((a) => `| **${name(a)}** (${menOf(a)}) | ${keys.map((b) => cellText(a, b)).join(' | ')} | ${rowDraws(a)} |`).join('\n')}

## Value for ${unitWord}

Score: wins plus half the draws, over the unit's whole row (${N * cols} battles). 50% means the unit fights exactly as well as its ${unitWord}
buys against this roster. With ${N * cols} battles a row score is uncertain by up to about ±${rowMoe} points.

| Unit | Score | Reading |
|---|---|---|
${scoreRows}

One-on-one fights cannot price what a unit does in a full battle: skirmishers screen, archers wear units down before melee,
and a general inspires and rallies. Those units will look overpriced here by design. Read this as evidence for the Unit Designer, not a verdict.

## Pairs \`counters.json\` marks even

\`docs/units/costs.md\` asks for these to land between 40% and 60% at equal ${unitWord} once the formula is calibrated.
Read with the same rule as the matrix.
${evens.length ? evens.join('\n') : '_No pair of units in the sim is marked even._'}

${designSections}

A ${N}-battle cell is uncertain by up to about ±${moe(N)} points; that is the margin of error, and the ⚠ rule above already allows for it.

Battles run in matchup mode, which switches off the "last unit on the field" morale penalty (otherwise
every one-on-one fight would start with both units near breaking). Units are AI-controlled, so missile
units skirmish and infantry charge, as they would in a full battle.
`;
}

mkdirSync('reports/matchups', { recursive: true });
writeFileSync(`reports/matchups/${label}.md`, md);
console.log(md);
