// npx tsx tests/campaign/plans/run.ts <folder> [seeds] [plans] [factions] [turns] [seconds]
// Plays every plan for every faction and seed with two workers, and prints what it brought. The rows go into <folder> as they
// come, and it stops after so many seconds: run it again and it goes on where it was.
import { spawn } from 'node:child_process';
import { appendFileSync, existsSync, mkdirSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { FACTION_NAMES, FACTIONS } from '../../../src/shared/campaign';
import type { FactionCode } from '../../../src/shared/hexmap';
import { PLANS, play, type Plan, type Row } from './play';

const [folder, seeds = '8', plans = PLANS.join(), factions = FACTIONS.join(), turns = '40', seconds = '60', part] = process.argv.slice(2);
if (!folder) throw new Error('Give an empty folder of your own.');
mkdirSync(folder, { recursive: true });
const rows = (): Row[] => readdirSync(folder).filter(f => f.endsWith('.jsonl')).flatMap(f => readFileSync(join(folder, f), 'utf8').split('\n').filter(Boolean).map(x => JSON.parse(x) as Row));
const all = Array.from({ length: +seeds }, (_, i) => factions.split(',').flatMap(player => plans.split(',').map(plan => ({ plan: plan as Plan, player: player as FactionCode, seed: i + 1 })))).flat(), id = (r: { plan: string; player: string; seed: number }): string => `${r.plan} ${r.player} ${r.seed}`;

if (part !== undefined) {
  const done = new Set(rows().map(id)), from = performance.now();
  for (const [i, x] of all.entries()) if (i % 2 === +part && !done.has(id(x)) && performance.now() - from < +seconds * 1000 && !existsSync(join(folder, 'stop'))) appendFileSync(join(folder, `part-${part}.jsonl`), `${JSON.stringify(play(x.plan, x.player, x.seed, +turns))}\n`);
} else {
  await Promise.all([0, 1].map(i => new Promise<void>((ok, no) => { const p = spawn(process.execPath, ['--import', 'tsx', fileURLToPath(import.meta.url), folder, seeds, plans, factions, turns, seconds, String(i)], { stdio: 'inherit' }); p.on('exit', c => (c ? no(new Error(`worker ${i} stopped with ${c}`)) : ok())); })));
  const has = rows(), left = all.filter(x => !has.some(r => id(r) === id(x))).length, mean = (ns: readonly number[]): number => ns.reduce((a, b) => a + b, 0) / Math.max(1, ns.length), half = Math.floor(+turns / 2);
  const span = (ns: readonly number[]): string => `${mean(ns).toFixed(1)} (${Math.min(...ns)}-${Math.max(...ns)})`;
  console.log(`${has.length} campaigns of ${turns} turns, ${left} left. Regions at half and at the end (least to most), coin a turn at the end, worth of all men at half and at the end, spent on buildings, regions lost.`);
  for (const f of factions.split(',') as FactionCode[]) for (const plan of plans.split(',') as Plan[]) {
    const rs = has.filter(r => r.player === f && r.plan === plan);
    if (!rs.length) continue;
    console.log(`${FACTION_NAMES[f].padEnd(9)} ${plan.padEnd(8)} n${rs.length}  land ${span(rs.map(r => r.land[half]!))} | ${span(rs.map(r => r.land.at(-1)!))}  coin ${mean(rs.map(r => r.coin.at(-1)!)).toFixed(0)}  army ${mean(rs.map(r => r.army[half]!)).toFixed(0)} | ${mean(rs.map(r => r.army.at(-1)!)).toFixed(0)}  spent ${mean(rs.map(r => r.spent)).toFixed(0)}  lost ${mean(rs.map(r => r.lost)).toFixed(1)}  hungry ${mean(rs.map(r => r.hungry)).toFixed(1)}  turn ${mean(rs.map(r => r.ms / +turns)).toFixed(0)} ms, longest ${Math.max(...rs.map(r => r.worst)).toFixed(0)}`);
    // How far each has armed its men (#359): the player with this plan, and the three the computer runs.
    const at = (g: FactionCode, t: number): string => { const x = rs.map(r => r.armed[g][Math.min(t, +turns)]!); return `${mean(x.map(y => y[0])).toFixed(1)} ${mean(x.map(y => y[1])).toFixed(1)} of ${mean(x.map(y => y[2])).toFixed(0)}`; };
    const all = [f, ...FACTIONS.filter(g => g !== f)].map(g => { const m = rs.map(r => r.marches[g]).filter(Boolean); return `${FACTION_NAMES[g]} from turn ${m.length ? span(m) : 'never'} in ${m.length}, ${at(g, 20)}, ${at(g, 40)}`; });
    console.log(`          units with arms, armor, in turn 20 and 40: ${all.join('; ')}. Fitting ${mean(rs.map(r => r.fitted)).toFixed(0)} coin. Bought ${['copper', 'tin', 'iron', 'arms', 'armor'].map(k => `${mean(rs.map(r => r.bought[k as 'tin'] ?? 0)).toFixed(0)} ${k}`).join(', ')}`);
    const by = (t: number, town: boolean): string => span(rs.map(r => r.grew.filter(g => g[0] <= t && g[1] === town).length)), first = rs.map(r => r.grew[0]?.[0] ?? Infinity);
    if (rs.some(r => r.grew.length)) console.log(`          grew: the first in turn ${Math.min(...first)}-${Math.max(...first)}, capitals by year 5, 10, 20 ${[20, 40, 80].filter(t => t <= +turns).map(t => by(t, false)).join(' | ')}, towns ${[20, 40, 80].filter(t => t <= +turns).map(t => by(t, true)).join(' | ')}. Capitals of size 3, 4, 5 at the end ${[0, 1, 2].map(i => mean(rs.map(r => r.sizes[i]!)).toFixed(1)).join(', ')}`);
  }
}
