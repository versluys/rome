// npx tsx tests/campaign/wars/run.ts <folder> [seeds] [workers] [levels] [kinds] [turns]
// Plays 40 turns for each player faction, each level in WARLIKE and each kind of player, and prints what the wars did. The rows go
// into <folder> as they come, and a run that was stopped goes on where it was.
import { spawn } from 'node:child_process';
import { appendFileSync, existsSync, mkdirSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { FACTION_NAMES, FACTIONS } from '../../../src/shared/campaign';
import { play, type By, type Kind, type Row } from './play';

const [folder, seeds = '12', workers = '4', levels = 'quiet,middle,fierce', kinds = 'idle,average', turns = '40', part] = process.argv.slice(2);
if (!folder) throw new Error('Give an empty folder of your own.');
mkdirSync(folder, { recursive: true });
const rows = (): Row[] => readdirSync(folder).filter(f => f.endsWith('.jsonl')).flatMap(f => readFileSync(join(folder, f), 'utf8').split('\n').filter(Boolean).map(x => JSON.parse(x) as Row));
const id = (r: Pick<Row, 'level' | 'player' | 'kind' | 'seed'>): string => `${r.level} ${r.player} ${r.kind} ${r.seed}`;

if (part !== undefined) {
  const done = new Set(rows().map(id)), all = levels.split(',').flatMap(level => kinds.split(',').flatMap(kind => Array.from({ length: +seeds }, (_, i) => FACTIONS.map(player => ({ level, kind: kind as Kind, player, seed: i + 1 }))).flat()));
  for (const [i, x] of all.entries()) if (i % +workers === +part && !done.has(id(x))) appendFileSync(join(folder, `part-${part}.jsonl`), `${JSON.stringify(play(x.level, x.player, x.kind, x.seed, +turns))}\n`);
} else {
  await Promise.all(Array.from({ length: +workers }, (_, i) => new Promise<void>((ok, no) => { const p = spawn(process.execPath, ['--import', 'tsx', fileURLToPath(import.meta.url), folder, seeds, workers, levels, kinds, turns, String(i)], { stdio: 'inherit' }); p.on('exit', c => (c ? no(new Error(`worker ${i} stopped with ${c}`)) : ok())); })));
  const mean = (ns: readonly number[]): string => (ns.reduce((a, b) => a + b, 0) / Math.max(1, ns.length)).toFixed(1), by = (rs: Row[], f: (r: Row) => By): string => FACTIONS.map(x => mean(rs.map(r => f(r)[x]))).join(', ');
  const all = rows();
  console.log(`Factions in the order ${FACTIONS.map(f => FACTION_NAMES[f]).join(', ')}. Means of a campaign of ${turns} turns.`);
  for (const kind of kinds.split(',')) for (const level of levels.split(',')) {
    const rs = all.filter(r => r.kind === kind && r.level === level), at = (t: number) => (r: Row): By => r.land[Math.min(t, r.land.length - 1)]!, end = at(1e9);
    if (!rs.length) continue;
    console.log(`\n${kind} player, ${level}: ${rs.length} campaigns\n  land at the start ${by(rs, at(0))} | after 5 years ${by(rs, at(20))} | after 10 ${by(rs, end)}`);
    console.log(`  least land after 10 years ${FACTIONS.map(f => Math.min(...rs.map(r => end(r)[f]))).join(', ')}, most ${FACTIONS.map(f => Math.max(...rs.map(r => end(r)[f]))).join(', ')}; seat held at the end, in 100: ${FACTIONS.map(f => Math.round((100 * rs.filter(r => r.seats.at(-1)![f]).length) / rs.length)).join(', ')}`);
    console.log(`  battles between others a turn ${mean(rs.map(r => r.others / (r.land.length - 1)))}, places taken ${mean(rs.map(r => r.taken))} (by each ${by(rs, r => r.gains)}); men lost ${by(rs, r => r.men)}; generals ${by(rs, r => r.generals)}`);
    for (const f of FACTIONS) { const x = rs.filter(r => r.player === f); if (x.length) console.log(`  he plays ${FACTION_NAMES[f]}: attacked ${mean(x.map(r => r.attacked))} times (${Math.min(...x.map(r => r.attacked))} to ${Math.max(...x.map(r => r.attacked))}), places lost ${mean(x.map(r => r.lost))}, battles ${mean(x.map(r => r.fought))}, land after 5 and 10 years ${mean(x.map(r => at(20)(r)[f]))}, ${mean(x.map(r => end(r)[f]))} (least ${Math.min(...x.map(r => end(r)[f]))})`); }
    console.log(`  tin sent to ${FACTION_NAMES.basin} ${mean(rs.map(r => r.tin))} (least ${Math.min(...rs.map(r => r.tin))}), a road open in ${mean(rs.map(r => r.open))} turns (least ${Math.min(...rs.map(r => r.open))}), short of bronze in ${mean(rs.map(r => r.short))}; from others than Almadena ${mean(rs.map(r => r.stray))}; least turns open by who plays: ${FACTIONS.map(f => Math.min(...rs.filter(r => r.player === f).map(r => r.open))).join(', ')}`);
    console.log(`  news a turn ${mean(rs.map(r => r.lines / (r.land.length - 1)))} lines, the most ${Math.max(...rs.map(r => r.most))}, of wars ${mean(rs.map(r => r.wars / (r.land.length - 1)))}; a turn ${mean(rs.map(r => r.ms / (r.land.length - 1)))} ms, the longest ${Math.round(Math.max(...rs.map(r => r.worst)))}`);
  }
}
