// QA balance report. Owned by the QA agent.
// Runs many seeded AI-vs-AI battles and writes a markdown summary to reports/balance/<label>.md.
// Usage: npm run qa:balance -- [label] [battles]
//
// Battles run in parallel, one worker process per CPU core (set QA_WORKERS to change that;
// QA_WORKERS=1 runs them all in this process). Each battle depends only on its seed, so the report
// is the same however many workers run it. Workers are this same script started with --seeds=i/n,
// which runs every n-th seed starting at seed i+1 and prints those rows as JSON instead of writing
// a report. Dealing seeds out in turn keeps the workers busy evenly when slow battles bunch together.
import { execFile } from 'node:child_process';
import { mkdirSync, writeFileSync } from 'node:fs';
import { availableParallelism } from 'node:os';
import { fileURLToPath } from 'node:url';
import type { Side } from '../../src/shared/battle';
import { runBattle, SIM } from '../../tests/gates/harness';

const seedsArg = process.argv.find((a) => a.startsWith('--seeds='));
const pos = process.argv.slice(2).filter((a) => !a.startsWith('--'));
const label = pos[0] || 'local';
const N = Number(pos[1] || 100);

type Pair = [number, number];
interface Row { seed: number; winner: number; over: boolean; t: number; msPerStep: number; dead: Pair; fled: Pair; broken: Pair }

const perSide = (f: (sd: Side) => number): Pair => [f(0), f(1)];

function runSeeds(seeds: number[]): Row[] {
  const out: Row[] = [];
  for (const seed of seeds) {
    const { S, msPerStep } = runBattle(seed);
    const units = (sd: Side) => S.units.filter((u) => u.side === sd);
    out.push({
      seed, winner: S.winner, over: S.over, t: S.t, msPerStep,
      dead: perSide((sd) => S.soldiers.filter((s) => s.side === sd && !s.alive).length),
      fled: perSide((sd) => units(sd).reduce((a, u) => a + (u.fled || 0), 0)),
      broken: perSide((sd) => units(sd).filter((u) => u.state === 'routing' || u.state === 'gone').length),
    });
  }
  return out;
}

/** Seeds 1 to N dealt out in turn: worker i of n gets seeds i+1, i+1+n, i+1+2n, ... */
const share = (i: number, n: number) => Array.from({ length: N }, (_, k) => k + 1).filter((seed) => (seed - 1) % n === i);

if (seedsArg) {
  // Worker mode: run this worker's share of the seeds and hand the rows back to the parent as JSON.
  const [i, n] = seedsArg.slice('--seeds='.length).split('/').map(Number);
  process.stdout.write(JSON.stringify(runSeeds(share(i!, n!))));
  process.exit(0);
}

function runWorker(i: number, n: number): Promise<Row[]> {
  const self = fileURLToPath(import.meta.url);
  return new Promise((resolve, reject) => {
    execFile(process.execPath, [...process.execArgv, self, label, String(N), `--seeds=${i}/${n}`],
      { maxBuffer: 64 * 1024 * 1024 },
      (err, stdout) => (err ? reject(err) : resolve(JSON.parse(stdout) as Row[])));
  });
}

const workers = Math.max(1, Math.min(N, Number(process.env.QA_WORKERS) || availableParallelism()));
let rows: Row[];
if (workers === 1) {
  rows = runSeeds(share(0, 1));
} else {
  const jobs: Promise<Row[]>[] = [];
  for (let i = 0; i < workers; i++) jobs.push(runWorker(i, workers));
  rows = (await Promise.all(jobs)).flat().sort((a, b) => a.seed - b.seed);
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

${N} seeded AI-vs-AI battles (seeds 1 to ${N}), both sides AI-controlled, run on ${workers} worker${workers === 1 ? '' : 's'}.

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

