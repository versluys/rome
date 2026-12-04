// QA balance report. Owned by the QA agent.
// Runs many seeded AI-vs-AI battles and writes a markdown summary to reports/balance/<label>.md.
// Usage: npm run qa:balance -- [label] [battles]
import { mkdirSync, writeFileSync } from 'node:fs';
import { runBattle, SIM } from '../../tests/gates/harness.js';

const label = process.argv[2] || 'local';
const N = +(process.argv[3] || 40);

const rows = [];
for (let seed = 1; seed <= N; seed++) {
  const { S, msPerStep } = runBattle(seed);
  const side = sd => S.units.filter(u => u.side === sd);
  const sum = (us, f) => us.reduce((a, u) => a + f(u), 0);
  rows.push({
    seed, winner: S.winner, over: S.over, t: S.t, msPerStep,
    dead: [0, 1].map(sd => S.soldiers.filter(s => s.side === sd && !s.alive).length),
    fled: [0, 1].map(sd => sum(side(sd), u => u.fled || 0)),
    routed: [0, 1].map(sd => side(sd).filter(u => u.state === 'routing' || u.state === 'gone').length),
  });
}

const pct = x => (100 * x / N).toFixed(0) + '%';
const avg = f => rows.reduce((a, r) => a + f(r), 0) / N;
const times = rows.map(r => r.t).sort((a, b) => a - b);
const q = p => times[Math.min(N - 1, Math.floor(p * N))];
const names = SIM.ARMIES.map(a => a.name);
const mmss = s => `${Math.floor(s / 60)}:${String(Math.round(s % 60)).padStart(2, '0')}`;

const md = `# Balance report: ${label}

${N} seeded AI-vs-AI battles (seeds 1 to ${N}), both sides AI-controlled.

| Measure | ${names[0]} | ${names[1]} |
|---|---|---|
| Wins | ${pct(rows.filter(r => r.winner === 0).length)} | ${pct(rows.filter(r => r.winner === 1).length)} |
| Avg men killed | ${avg(r => r.dead[0]).toFixed(0)} | ${avg(r => r.dead[1]).toFixed(0)} |
| Avg men fled | ${avg(r => r.fled[0]).toFixed(0)} | ${avg(r => r.fled[1]).toFixed(0)} |
| Avg units broken at end | ${avg(r => r.routed[0]).toFixed(1)} | ${avg(r => r.routed[1]).toFixed(1)} |

- Unfinished after 15 min: ${rows.filter(r => !r.over).length}
- Battle length: median ${mmss(q(0.5))}, shortest ${mmss(times[0])}, longest ${mmss(times[N - 1])}
- Sim cost: ${avg(r => r.msPerStep).toFixed(3)} ms per step on this machine

**Reading this:** a win split far from 50/50 means one roster is stronger, not that the AI is better.
These numbers show balance on paper. They cannot show whether a battle feels right; that is Eric's call.
`;

mkdirSync('reports/balance', { recursive: true });
writeFileSync(`reports/balance/${label}.md`, md);
console.log(md);
