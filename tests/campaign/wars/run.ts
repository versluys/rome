// npx tsx tests/campaign/wars/run.ts <folder> [seeds] [workers] [levels] [kinds] [turns] [seconds]
// Plays 40 turns for each player faction, each level in WARLIKE and each kind of player, and prints what the wars did, what
// became of the war aims and how the player was attacked. The rows go into <folder> as they come, and a run that was stopped, or
// stopped by itself after so many seconds, goes on where it was. watch.ts plays one campaign as text.
import { spawn } from 'node:child_process';
import { appendFileSync, existsSync, mkdirSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { FACTION_NAMES, FACTIONS } from '../../../src/shared/campaign';
import { play, type By, type Kind, type Row } from './play';

const [folder, seeds = '12', workers = '4', levels = 'quiet,middle,fierce', kinds = 'idle,average', turns = '40', seconds = '100000', part] = process.argv.slice(2);
if (!folder) throw new Error('Give an empty folder of your own.');
mkdirSync(folder, { recursive: true });
const rows = (): Row[] => readdirSync(folder).filter(f => f.endsWith('.jsonl')).flatMap(f => readFileSync(join(folder, f), 'utf8').split('\n').filter(Boolean).map(x => JSON.parse(x) as Row));
const id = (r: Pick<Row, 'level' | 'player' | 'kind' | 'seed'>): string => `${r.level} ${r.player} ${r.kind} ${r.seed}`;

if (part !== undefined) {
  const from = performance.now(), done = new Set(rows().map(id)), all = levels.split(',').flatMap(level => kinds.split(',').flatMap(kind => Array.from({ length: +seeds }, (_, i) => FACTIONS.map(player => ({ level, kind: kind as Kind, player, seed: i + 1 }))).flat()));
  for (const [i, x] of all.entries()) if (i % +workers === +part && !done.has(id(x)) && performance.now() - from < +seconds * 1000) appendFileSync(join(folder, `part-${part}.jsonl`), `${JSON.stringify(play(x.level, x.player, x.kind, x.seed, +turns))}\n`);
} else {
  await Promise.all(Array.from({ length: +workers }, (_, i) => new Promise<void>((ok, no) => { const p = spawn(process.execPath, ['--import', 'tsx', fileURLToPath(import.meta.url), folder, seeds, workers, levels, kinds, turns, seconds, String(i)], { stdio: 'inherit' }); p.on('exit', c => (c ? no(new Error(`worker ${i} stopped with ${c}`)) : ok())); })));
  const mean = (ns: readonly number[]): string => (ns.reduce((a, b) => a + b, 0) / Math.max(1, ns.length)).toFixed(1), by = (rs: Row[], f: (r: Row) => By): string => FACTIONS.map(x => mean(rs.map(r => f(r)[x]))).join(', ');
  const all = rows();
  console.log(`Factions in the order ${FACTIONS.map(f => FACTION_NAMES[f]).join(', ')}. Means of a campaign of ${turns} turns.`);
  for (const kind of kinds.split(',')) for (const level of levels.split(',')) {
    const rs = all.filter(r => r.kind === kind && r.level === level), at = (t: number) => (r: Row): By => r.land[Math.min(t, r.land.length - 1)]!, end = at(1e9);
    if (!rs.length) continue;
    console.log(`\n${kind} player, ${level}: ${rs.length} campaigns\n  land at the start ${by(rs, at(0))} | after 5 years ${by(rs, at(20))} | after 10 ${by(rs, at(40))} | at the end ${by(rs, end)}`);
    console.log(`  least land at the end ${FACTIONS.map(f => Math.min(...rs.map(r => end(r)[f]))).join(', ')}, most ${FACTIONS.map(f => Math.max(...rs.map(r => end(r)[f]))).join(', ')}; seat held at the end, in 100: ${FACTIONS.map(f => Math.round((100 * rs.filter(r => r.seats.at(-1)![f]).length) / rs.length)).join(', ')}`);
    console.log(`  battles between others a turn ${mean(rs.map(r => r.others / (r.land.length - 1)))}, places taken ${mean(rs.map(r => r.taken))} (by each ${by(rs, r => r.gains)}); men lost ${by(rs, r => r.men)}; generals ${by(rs, r => r.generals)}`);
    for (const f of FACTIONS) { const x = rs.filter(r => r.player === f); if (x.length) console.log(`  he plays ${FACTION_NAMES[f]}: attacked ${mean(x.map(r => r.attacked))} times (${Math.min(...x.map(r => r.attacked))} to ${Math.max(...x.map(r => r.attacked))}), places lost ${mean(x.map(r => r.lost))}, battles ${mean(x.map(r => r.fought))}, land after 5 and 10 years and at the end ${mean(x.map(r => at(20)(r)[f]))}, ${mean(x.map(r => at(40)(r)[f]))}, ${mean(x.map(r => end(r)[f]))} (least ${Math.min(...x.map(r => end(r)[f]))})`); }
    console.log(`  tin sent to ${FACTION_NAMES.basin} ${mean(rs.map(r => r.tin))} (least ${Math.min(...rs.map(r => r.tin))}), a road open in ${mean(rs.map(r => r.open))} turns (least ${Math.min(...rs.map(r => r.open))}), short of bronze in ${mean(rs.map(r => r.short))}; from others than Almadena ${mean(rs.map(r => r.stray))}; least turns open by who plays: ${FACTIONS.map(f => Math.min(...rs.filter(r => r.player === f).map(r => r.open))).join(', ')}`);
    console.log(`  news a turn ${mean(rs.map(r => r.lines / (r.land.length - 1)))} lines, the most ${Math.max(...rs.map(r => r.most))}, of wars ${mean(rs.map(r => r.wars / (r.land.length - 1)))}; a turn ${mean(rs.map(r => r.ms / (r.land.length - 1)))} ms, the longest ${Math.round(Math.max(...rs.map(r => r.worst)))}`);
    // Attacks on the player and war aims (#342).
    const hits = rs.flatMap(r => r.hits), turnsOf = (r: Row): number => r.land.length - 1, pct = (n: number, of: number): string => (of ? `${Math.round((100 * n) / of)}%` : 'none'), mid = (ns: number[]): number => [...ns].sort((a, b) => a - b)[Math.floor(ns.length / 2)] ?? 0;
    const years = Math.ceil(Math.max(...rs.map(turnsOf)) / 4), quiet = (r: Row): number => { let last = 1, most = 0; for (const t of [...r.hits.map(h => h.turn), turnsOf(r) + 1]) { most = Math.max(most, t - last); last = t; } return most; };
    console.log(`  attacks on the player by year, each a campaign: ${Array.from({ length: years }, (_, y) => (hits.filter(h => Math.floor((h.turn - 1) / 4) === y).length / rs.length).toFixed(1)).join(' ')}`);
    console.log(`  of ${hits.length} attacks ${pct(hits.filter(h => h.won).length, hits.length)} won, on places ${pct(hits.filter(h => h.place).length, hits.length)}, on his seat ${hits.filter(h => h.seat).length}; attackers ${mid(hits.map(h => h.men))} men in ${mid(hits.map(h => h.units))} units against ${mid(hits.map(h => h.foe))} (middle ones); in the field ${mid(hits.filter(h => !h.place).map(h => h.men))} against ${mid(hits.filter(h => !h.place).map(h => h.foe))}`);
    console.log(`  longest quiet stretch, turns: middle ${mid(rs.map(quiet))}, longest ${Math.max(...rs.map(quiet))}; campaigns without any attack on him ${rs.filter(r => !r.hits.length).length}; turns a steward's seat stood empty ${rs.reduce((n, r) => n + r.bare, 0)}`);
    const all0 = rs.flatMap(r => r.aims.map(a => ({ ...a, him: a.on === r.player }))), aims = all0.filter(a => a.how !== 'running');
    if (all0.length) for (const [who, xs] of [['all', aims], ['on the player', aims.filter(a => a.him)], ...FACTIONS.map(f => [`of ${FACTION_NAMES[f]}`, aims.filter(a => a.by === f)] as const)] as const) console.log(`  aims ${who}: ${(xs.length / rs.length).toFixed(1)} a campaign, taken ${pct(xs.filter(a => a.how === 'taken').length, xs.length)}, dropped ${pct(xs.filter(a => a.how === 'dropped').length, xs.length)}, too slow ${pct(xs.filter(a => a.how === 'late').length, xs.length)}, marched ${pct(xs.filter(a => a.marched).length, xs.length)}, lasted ${mean(xs.map(a => a.to - a.from))} turns; most wanted: ${Object.entries(xs.reduce<Record<string, number>>((m, a) => ({ ...m, [a.place]: (m[a.place] ?? 0) + 1 }), {})).sort((a, b) => b[1] - a[1]).slice(0, 5).map(([p, n]) => `${p} ${n}`).join(', ')}`);
    // What the Columbia mouth gives Tallas's steward (#316). Rows from before that have no loads.
    const his = rs.filter(r => r.player !== 'basin' && r.loads), had = (r: Row): number => r.mouth.filter(Boolean).length, tin = (r: Row, f: (x: Row['loads'][number]) => boolean): number => r.loads.filter(f).reduce((n, x) => n + x.tin, 0);
    if (his.length) for (const [who, xs] of [['never', his.filter(r => !had(r))], ['for 1 to 9 turns', his.filter(r => had(r) > 0 && had(r) < 10)], ['for 10 turns or more', his.filter(r => had(r) >= 10)]] as const) if (xs.length) {
      const last = (r: Row): By => r.force.at(-1)!;
      console.log(`  Tallas's steward held the mouth ${who}: ${xs.length} campaigns, ${mean(xs.map(had))} turns; tin sent by sea ${mean(xs.map(r => tin(r, x => x.sea)))} (in ${xs.filter(r => tin(r, x => x.sea)).length} campaigns, most ${Math.max(...xs.map(r => tin(r, x => x.sea)))}), by road ${mean(xs.map(r => tin(r, x => !x.sea)))}; of all by sea from ${FACTIONS.map(f => `${FACTION_NAMES[f]} ${xs.reduce((n, r) => n + tin(r, x => x.sea && x.from === f), 0)}`).join(', ')}; land at the end ${by([...xs], end)}, men in armies ${by([...xs], last)}; Tallas the largest in ${xs.filter(r => FACTIONS.every(f => f === 'basin' || end(r).basin > end(r)[f])).length}, most land ${Math.max(...xs.map(r => end(r).basin))}`);
    }
    // War and peace (#378). Only campaigns that began at peace have these.
    const deals = rs.flatMap(r => (r.treaties ?? []).map(t => ({ ...t, r }))), wars = deals.filter(t => t.what === 'war'), onHim = rs.map(r => r.treaties?.find(t => t.what === 'war' && t.on === r.player)?.turn);
    if (rs.some(r => r.atWar)) console.log(`  wars declared a campaign ${mean(rs.map(r => wars.filter(t => t.r === r).length))} (by each ${FACTIONS.map(f => (wars.filter(t => t.by === f).length / rs.length).toFixed(1)).join(', ')}), on the player ${mean(rs.map(r => wars.filter(t => t.r === r && t.on === r.player).length))}, the first on him in turn ${mid(onHim.filter(t => t !== undefined))} and never in ${onHim.filter(t => t === undefined).length} campaigns; first war of all in turn ${mid(rs.flatMap(r => r.treaties?.find(t => t.what === 'war')?.turn ?? []))}; truces ${mean(rs.map(r => deals.filter(t => t.r === r && t.what === 'truce').length))}; pairs at war of 6: ${mean(rs.flatMap(r => r.atWar ?? []))}`);
    // How it ended (#344). A campaign that is lost is shorter than the others.
    const outs = rs.flatMap(r => FACTIONS.flatMap(f => (r.out?.[f] === undefined ? [] : [{ f, turn: r.out[f]! }]))), ends = rs.flatMap(r => r.end ?? []), turnsAt = (xs: { turn: number }[]): string => (xs.length ? `, turn ${mid(xs.map(x => x.turn))} in the middle, first ${Math.min(...xs.map(x => x.turn))}` : '');
    console.log(`  eliminated: ${outs.length} factions in ${rs.filter(r => Object.keys(r.out ?? {}).length).length} campaigns (${FACTIONS.map(f => outs.filter(x => x.f === f).length).join(', ')})${turnsAt(outs)}; the player lost ${ends.filter(e => e.how === 'lost').length}${turnsAt(ends.filter(e => e.how === 'lost'))}; won by regions ${ends.filter(e => e.how === 'regions').length}, by the goal ${ends.filter(e => e.how === 'goal').length}${turnsAt(ends.filter(e => e.how !== 'lost'))}`);
    console.log(`  his own regions at the end: middle ${mid(rs.map(r => end(r)[r.player]))}, most ${Math.max(...rs.map(r => end(r)[r.player]))}`);
    for (const t of [20, 40, 60]) if (Math.max(...rs.map(turnsOf)) >= t) {
      const most = rs.map(r => { const n = Math.max(...FACTIONS.map(f => at(t)(r)[f])); return { n, f: FACTIONS.find(f => at(t)(r)[f] === n)!, own: r.seats[Math.min(t, r.seats.length - 1)]!, r }; }).sort((a, b) => a.n - b.n), q = (x: number): number => most[Math.min(most.length - 1, Math.floor(x * most.length))]!.n;
      console.log(`  regions of the largest faction after ${t / 4} years: least ${q(0)}, a tenth ${q(0.1)}, a quarter ${q(0.25)}, half ${q(0.5)}, three quarters ${q(0.75)}, nine tenths ${q(0.9)}, most ${most.at(-1)!.n}; it is ${FACTIONS.map(f => `${FACTION_NAMES[f]} ${most.filter(x => x.f === f).length}`).join(', ')}; the player ${most.filter(x => x.f === x.r.player).length}; seats lost by then ${most.reduce((n, x) => n + FACTIONS.filter(f => !x.own[f]).length, 0)}; under 5 regions ${most.reduce((n, x) => n + FACTIONS.filter(f => at(t)(x.r)[f] < 5).length, 0)}`);
    }
  }
}
