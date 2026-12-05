// QA matchup matrix. Owned by the QA agent.
// Every unit type fights every other one on one, both AI-controlled, over many seeds.
// If the Unit Designer has written docs/units/counters.json, each cell is checked against
// the intended result and mismatches are flagged.
// Usage: npm run qa:matchups -- [label] [battles per pair]
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import type { ArmySpec } from '../../src/shared/battle';
import { SIM } from '../../tests/gates/harness';

const label = process.argv[2] || 'local';
const N = Number(process.argv[3] || 20);
const MAX_SECONDS = 300;

type Intent = 'win' | 'lose' | 'even';
/** counters.json shape: { "expect": { "<row type>": { "<column type>": "win" | "lose" | "even" } } } */
const intents: Record<string, Record<string, Intent>> = existsSync('docs/units/counters.json')
  ? (JSON.parse(readFileSync('docs/units/counters.json', 'utf8')).expect ?? {})
  : {};

const keys = Object.keys(SIM.TYPES);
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
    lostA += dead(0, SIM.TYPES[a]!.men);
    lostB += dead(1, SIM.TYPES[b]!.men);
  }
  return { win, lose, draw, deadA: lostA / N, deadB: lostB / N };
}

const verdict = (c: Cell): Intent => (c.win / N >= 0.6 ? 'win' : c.lose / N >= 0.6 ? 'lose' : 'even');

const grid: Record<string, Record<string, Cell>> = {};
const mismatches: string[] = [];
for (const a of keys) {
  grid[a] = {};
  for (const b of keys) {
    if (a === b) continue;
    const c = fight(a, b);
    grid[a]![b] = c;
    const want = intents[a]?.[b];
    if (want && want !== verdict(c)) {
      mismatches.push(`- **${SIM.TYPES[a]!.label} vs ${SIM.TYPES[b]!.label}:** intended ${want}, got ${verdict(c)} (${c.win}-${c.lose}-${c.draw})`);
    }
  }
}

const name = (k: string) => SIM.TYPES[k]!.label;
const cellText = (a: string, b: string) => {
  if (a === b) return '·';
  const c = grid[a]![b]!;
  const want = intents[a]?.[b];
  const flag = want && want !== verdict(c) ? ' ⚠' : '';
  return `${Math.round((100 * c.win) / N)}% (${Math.round(100 * c.deadA)}/${Math.round(100 * c.deadB)})${flag}`;
};

const md = `# Matchup matrix: ${label}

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

mkdirSync('reports/matchups', { recursive: true });
writeFileSync(`reports/matchups/${label}.md`, md);
console.log(md);
