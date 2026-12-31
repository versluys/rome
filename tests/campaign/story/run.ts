// npx tsx tests/campaign/story/run.ts [seeds] [turns] [workers] [kinds] [heirs]
// Plays the civil war as each heir and prints how even it is (#419): whether anybody falls in the first year, what each heir comes to, and how long a turn takes.
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { type SideId, FACTION_NAMES } from '../../../src/shared/campaign';
import { HEIRS, play, type Kind, type Row, type Who } from './play';

const [seeds = '8', turns = '40', workers = '6', kinds = 'idle,average', whos = HEIRS.join(), part] = process.argv.slice(2);
const WHO = whos.split(',') as Who[];
const jobs = kinds.split(',').flatMap(kind => Array.from({ length: +seeds }, (_, i) => WHO.map(heir => ({ heir, kind: kind as Kind, seed: i + 1 })))).flat();
if (part !== undefined) for (const [i, j] of jobs.entries()) { if (i % +workers === +part) console.log(JSON.stringify(play(j.heir, j.kind, j.seed, +turns))); }
else {
  const out = await Promise.all(Array.from({ length: +workers }, (_, i) => new Promise<string>((ok, no) => {
    const p = spawn(process.execPath, ['--import', 'tsx', fileURLToPath(import.meta.url), seeds, turns, workers, kinds, whos, String(i)], { stdio: ['ignore', 'pipe', 'inherit'] }); let all = '';
    p.stdout.on('data', d => { all += d; }); p.on('exit', code => (code ? no(new Error(`part ${i} stopped with ${code}`)) : ok(all)));
  })));
  const rows = out.flatMap(x => x.split('\n').filter(Boolean).map(l => JSON.parse(l) as Row)), SIDES = [...new Set(rows.flatMap(r => Object.keys(r.land[0]!)))] as SideId[];
  const mean = (ns: number[]): string => (ns.reduce((a, b) => a + b, 0) / Math.max(1, ns.length)).toFixed(1), at = (r: Row, t: number) => r.land[Math.min(t, r.land.length - 1)]!;
  console.log(`Regions of ${SIDES.map(f => FACTION_NAMES[f]).join(', ')}`);
  for (const kind of kinds.split(',')) for (const heir of WHO) {
    const rs = rows.filter(r => r.kind === kind && r.heir === heir);
    console.log(`\n${kind} ${heir}, ${rs.length} campaigns`);
    for (const t of [0, 4, 12, 20, +turns]) if (t <= +turns) console.log(`  turn ${t + 1}: ${SIDES.map(f => mean(rs.map(r => at(r, t)[f] ?? 0))).join('  ')}`);
    const me = (r: Row): SideId => (r.heir === 'aquilar' ? 'valley' : r.heir);
    console.log(`  his own at the end: ${rs.map(r => at(r, 1e9)[me(r)]).sort((a, b) => a! - b!).join(' ')}; ended ${rs.flatMap(r => (r.end ? [`${r.end.how} ${r.end.turn}`] : [])).join(', ') || 'none'}`);
    console.log(`  his men at turns 1, 5, 13, 21 and the last: ${[0, 4, 12, 20, 1e9].map(t => mean(rs.map(r => r.men[Math.min(t, r.men.length - 1)]![me(r)] ?? 0))).join('  ')}`);
    for (const f of HEIRS) if (f !== me(rs[0]!) && heir !== 'aquilar') console.log(`  men of ${FACTION_NAMES[f]}, led by the computer: ${[0, 4, 12, 20, 1e9].map(t => mean(rs.map(r => r.men[Math.min(t, r.men.length - 1)]![f] ?? 0))).join('  ')}`);
    console.log(`  fell: ${SIDES.flatMap(f => { const x = rs.flatMap(r => r.out[f] ?? []); return x.length ? [`${FACTION_NAMES[f]} ${x.length} (${x.sort((a, b) => a - b).join(' ')})`] : []; }).join(', ') || 'nobody'}`);
    console.log(`  attacked by ${SIDES.flatMap(f => { const x = rs.flatMap(r => r.attacks.filter(a => a.by === f)); return x.length ? [`${FACTION_NAMES[f]} ${(x.length / rs.length).toFixed(1)}`] : []; }).join(', ')}; in the first year ${mean(rs.map(r => r.attacks.filter(a => a.turn <= 4).length))}`);
    console.log(`  Gabriel first taken by ${rs.map(r => (r.gabriel[0] ? `${r.gabriel[0].by} ${r.gabriel[0].turn}` : 'nobody')).join(', ')}`);
  }
  const ms = rows.flatMap(r => r.ms).sort((a, b) => a - b);
  console.log(`\nA turn: middle ${ms[ms.length >> 1]!.toFixed(0)} ms, 99 of 100 under ${ms[Math.floor(ms.length * 0.99)]!.toFixed(0)}, longest ${ms.at(-1)!.toFixed(0)}, with ${workers} at once`);
}
