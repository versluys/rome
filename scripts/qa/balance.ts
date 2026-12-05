// QA balance report. Owned by the QA agent.
// Runs many seeded AI-vs-AI battles and writes a markdown summary to reports/balance/<label>.md.
// Usage: npm run qa:balance -- [label] [battles]
import { mkdirSync, writeFileSync } from 'node:fs';
import type { Side } from '../../src/shared/battle';
import { runBattle, SIM } from '../../tests/gates/harness';

const label = process.argv[2] || 'local';
const N = Number(process.argv[3] || 100);

type Pair = [number, number];
interface Row { seed: number; winner: number; over: boolean; t: number; msPerStep: number; dead: Pair; fled: Pair; broken: Pair }

const perSide = (f: (sd: Side) => number): Pair => [f(0), f(1)];

const rows: Row[] = [];
for (let seed = 1; seed <= N; seed++) {
  const { S, msPerStep } = runBattle(seed);
  const units = (sd: Side) => S.units.filter((u) => u.side === sd);
  rows.push({
    seed, winner: S.winner, over: S.over, t: S.t, msPerStep,
    dead: perSide((sd) => S.soldiers.filter((s) => s.side === sd && !s.alive).length),
    fled: perSide((sd) => units(sd).reduce((a, u) => a + (u.fled || 0), 0)),
    broken: perSide((sd) => units(sd).filter((u) => u.state === 'routing' || u.state === 'gone').length),
  });
}

const pct = (x: number) => `${((100 * x) / N).toFixed(0)}%`;
const avg = (f: (r: Row) => number) => rows.reduce((a, r) => a + f(r), 0) / N;
const times = rows.map((r) => r.t).sort((a, b) => a - b);
const at = (i: number) => times[Math.max(0, Math.min(N - 1, i))] ?? 0;
const mmss = (s: number) => `${Math.floor(s / 60)}:${String(Math.round(s % 60)).padStart(2, '0')}`;
const names = SIM.ARMIES.map((a) => a.name);
const wins = (sd: number) => rows.filter((r) => r.winner === sd).length;
// 95% margin of error on a win rate from N battles, in percentage points.
const moe = (sd: number) => { const p = wins(sd) / N; return (196 * Math.sqrt((p * (1 - p)) / N)).toFixed(0); };

const md = `# Balance report: ${label}

${N} seeded AI-vs-AI battles (seeds 1 to ${N}), both sides AI-controlled.

| Measure | ${names[0]} | ${names[1]} |
|---|---|---|
| Wins | ${pct(wins(0))} ± ${moe(0)} | ${pct(wins(1))} ± ${moe(1)} |
| Avg men killed | ${avg((r) => r.dead[0]).toFixed(0)} | ${avg((r) => r.dead[1]).toFixed(0)} |
| Avg men fled | ${avg((r) => r.fled[0]).toFixed(0)} | ${avg((r) => r.fled[1]).toFixed(0)} |
| Avg units broken at end | ${avg((r) => r.broken[0]).toFixed(1)} | ${avg((r) => r.broken[1]).toFixed(1)} |

- Unfinished after 15 min: ${rows.filter((r) => !r.over).length}
- Battle length: median ${mmss(at(Math.floor(N / 2)))}, shortest ${mmss(at(0))}, longest ${mmss(at(N - 1))}
- Sim cost: ${avg((r) => r.msPerStep).toFixed(3)} ms per step on this machine

**Reading this:** the ± is the 95% margin of error from running only ${N} battles; differences smaller than that are noise. A win split far from 50/50 means one roster is stronger, not that the AI is better.
These numbers show balance on paper. They cannot show whether a battle feels right; that is Eric's call.
`;

mkdirSync('reports/balance', { recursive: true });
writeFileSync(`reports/balance/${label}.md`, md);
console.log(md);

