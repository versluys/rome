// QA matchup matrix. Owned by the QA agent.
// Every unit type fights every other one on one, both AI-controlled, over many seeds.
// If the Unit Designer has written docs/units/counters.json, each cell is checked against
// the intended result and mismatches are flagged.
//
// Usage: npm run qa:matchups -- [label] [battles per pair] [--cost-equal | --manpower-equal] [--budget=N]
//
// Default: units fight at their recruited size.
// --cost-equal:     every unit is resized so it costs the same coin (issue #34).
// --manpower-equal: every unit is resized so it draws the same manpower.
// --budget=N:       the coin or manpower each unit gets; defaults to the dearest unit's price,
//                   so no unit is scaled below its recruited size.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import type { ArmySpec, UnitType } from '../../src/shared/battle';
import { SIM } from '../../tests/gates/harness';

const args = process.argv.slice(2);
const pos = args.filter((a) => !a.startsWith('--'));
const flags = args.filter((a) => a.startsWith('--'));
const label = pos[0] || 'local';
const N = Number(pos[1] || 20);
const MAX_SECONDS = 300;

type Mode = 'recruited' | 'coin' | 'manpower';
let mode: Mode = 'recruited';
let budgetArg: number | undefined;
for (const f of flags) {
  if (f === '--cost-equal' || f === '--manpower-equal') {
    const m: Mode = f === '--cost-equal' ? 'coin' : 'manpower';
    if (mode !== 'recruited' && mode !== m) throw new Error('Use either --cost-equal or --manpower-equal, not both.');
    mode = m;
  } else if (f.startsWith('--budget=')) {
    budgetArg = Number(f.slice('--budget='.length));
    if (!(budgetArg > 0)) throw new Error(`Bad budget: ${f}`);
  } else {
    throw new Error(`Unknown flag ${f}. Known: --cost-equal, --manpower-equal, --budget=N`);
  }
}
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
const keys = mode === 'recruited' ? allKeys : allKeys.filter((k) => sizes[k]!.price);
const menOf = (k: string) => (mode === 'recruited' ? SIM.TYPES[k]!.men : sizes[k]!.men);

// ---------------------------------------------------------------------------------------------
// Battles.

const army = (t: string, z: number): ArmySpec => ({ name: t, captain: '', units: [{ t, n: SIM.TYPES[t]!.label, x: 0, z }] });

interface Cell { win: number; lose: number; draw: number; deadA: number; deadB: number }

function fight(a: string, b: string): Cell {
  let win = 0, lose = 0, draw = 0, lostA = 0, lostB = 0;
  for (let seed = 1; seed <= N; seed++) {
    SIM.init({ seed, armies: [army(a, -60), army(b, 60)], matchup: true });
    SIM.setAI(0, true);
    SIM.setAI(1, true);
    SIM.start();
    while (!SIM.S.over && SIM.S.t < MAX_SECONDS) SIM.step(SIM.DT);
    const S = SIM.S;
    if (!S.over || S.winner === -1) draw++; else if (S.winner === 0) win++; else lose++;
    // Share of each unit killed by the end.
    const dead = (side: 0 | 1, men: number) => S.soldiers.filter((s) => s.side === side && !s.alive).length / men;
    lostA += dead(0, menOf(a));
    lostB += dead(1, menOf(b));
  }
  return { win, lose, draw, deadA: lostA / N, deadB: lostB / N };
}

const verdict = (c: Cell): Intent => (c.win / N >= 0.6 ? 'win' : c.lose / N >= 0.6 ? 'lose' : 'even');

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

const grid: Record<string, Record<string, Cell>> = {};
const mismatches: string[] = [];
try {
  for (const a of keys) {
    grid[a] = {};
    for (const b of keys) {
      if (a === b) continue;
      const c = fight(a, b);
      grid[a]![b] = c;
      const want = intents[a]?.[b];
      if (mode === 'recruited' && want && want !== verdict(c)) {
        mismatches.push(`- **${SIM.TYPES[a]!.label} vs ${SIM.TYPES[b]!.label}:** intended ${want}, got ${verdict(c)} (${c.win}-${c.lose}-${c.draw})`);
      }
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
  const flag = mode === 'recruited' && want && want !== verdict(c) ? ' ⚠' : '';
  return `${Math.round((100 * c.win) / N)}% (${Math.round(100 * c.deadA)}/${Math.round(100 * c.deadB)})${flag}`;
};

let md: string;
if (mode === 'recruited') {
  md = `# Matchup matrix: ${label}

Each cell: how often the **row** unit beats the **column** unit one on one, over ${N} seeded battles,
and in brackets the average share of each unit killed (row / column). A win with few deaths on either side means the loser broke and ran.
Units fight at their recruited size (they are not cost-equal yet). ⚠ marks a cell that disagrees
with the intended counter in \`docs/units/counters.json\`.

| Row beats column | ${keys.map(name).join(' | ')} |
|---|${keys.map(() => '---').join('|')}|
${keys.map((a) => `| **${name(a)}** | ${keys.map((b) => cellText(a, b)).join(' | ')} |`).join('\n')}

${Object.keys(intents).length ? (mismatches.length ? `## Disagrees with the design\n\n${mismatches.join('\n')}` : '## Every intended counter holds.') : '_No `docs/units/counters.json` yet, so nothing is checked against a design._'}

A 20-battle cell is uncertain by up to about ±22 points; treat close calls as even.

Battles run in matchup mode, which switches off the "last unit on the field" morale penalty (otherwise
every one-on-one fight would start with both units near breaking). Units are AI-controlled, so missile
units skirmish and infantry charge, as they would in a full battle.
`;
} else {
  const unitWord = mode === 'coin' ? 'coin' : 'manpower';
  const title = mode === 'coin' ? 'cost-equal (equal coin)' : 'manpower-equal';
  const moe = (n: number) => Math.round(196 * Math.sqrt(0.25 / n));
  const cols = keys.length - 1;
  const fmt = (x: number) => (Number.isInteger(x) ? String(x) : x.toFixed(2));

  const sizeRows = allKeys.map((k) => {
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
      evens.push(`- **${name(a)} vs ${name(b)}:** ${p}% (${c.win}-${c.lose}-${c.draw}); ${p >= 40 && p <= 60 ? 'inside' : 'outside'} 40 to 60%.`);
    }
  }

  md = `# Matchup matrix: ${label}, ${title}

Each cell: how often the **row** unit beats the **column** unit one on one, over ${N} seeded battles,
and in brackets the average share of each unit killed (row / column). A win with few deaths on either side means the loser broke and ran.

**${mode === 'coin' ? 'Cost-equal' : 'Manpower-equal'} mode.** Every unit is resized so it ${mode === 'coin' ? 'costs the same coin' : 'draws the same manpower'}: ${budget} ${unitWord} each.
A unit is not a fixed size here; it is as many men as that ${unitWord} buys.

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

${mode === 'coin' ? '`src/data/units.ts` has no `cost` field on any unit yet (prices arrive with the roster build, #31), so a price is taken from `docs/units/` only when a table row there has the same label and the same number of men as a unit in the sim.\n\n' : ''}| Row beats column | ${keys.map((k) => `${name(k)} (${menOf(k)})`).join(' | ')} |
|---|${keys.map(() => '---').join('|')}|
${keys.map((a) => `| **${name(a)}** (${menOf(a)}) | ${keys.map((b) => cellText(a, b)).join(' | ')} |`).join('\n')}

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
${evens.length ? evens.join('\n') : '_No pair of units in the sim is marked even._'}

The intents in \`docs/units/counters.json\` are written for recruited size, so cells here are not marked ⚠.

A ${N}-battle cell is uncertain by up to about ±${moe(N)} points; treat close calls as even.

Battles run in matchup mode, which switches off the "last unit on the field" morale penalty (otherwise
every one-on-one fight would start with both units near breaking). Units are AI-controlled, so missile
units skirmish and infantry charge, as they would in a full battle.
`;
}

mkdirSync('reports/matchups', { recursive: true });
writeFileSync(`reports/matchups/${label}.md`, md);
console.log(md);
