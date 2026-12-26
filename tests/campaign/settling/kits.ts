// Checks what settling says of arms and armor (#359) on armies out of real campaigns, which the Sim's numbers were not read off.
//   npx tsx tests/campaign/settling/kits.ts <folder> [battles] [seconds]
// It plays a few campaigns with the plan that arms its men (tests/campaign/plans/), keeps the armies that anybody has in the field, and
// lets pairs of about equal strength fight in the real battle rules, the computer on both sides: once as they are, and once more
// with all kits taken away. The second shows how far off the rule is for these armies anyway. Rows go into the folder as they come. It
// stops after so many seconds, and goes on where it was when run again. Then it compares.
import { spawn } from 'node:child_process';
import { appendFileSync, existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { isGeneral, menOf, typeOf } from '../../../src/campaign/armies';
import { roll } from '../../../src/campaign/rng';
import { chances, type Circumstance } from '../../../src/campaign/settle';
import type { Kit } from '../../../src/shared/battle';
import { FACTIONS, type CampaignUnit } from '../../../src/shared/campaign';
import { play } from '../plans/play';
import { fight, type Army, type Case } from './battles';

const [folder, battles = '240', seconds = '55', part] = process.argv.slice(2);
if (!folder) throw new Error('Give an empty folder of your own.');
mkdirSync(folder, { recursive: true });
interface Fought { id: string; bare: boolean; winner: number; k: number[] }
const file = join(folder, 'armies.json'), as = (us: Army): CampaignUnit[] => us.map((u, i) => ({ id: i, name: '', ...u })), rank = (us: Army): Army => us.filter(u => !isGeneral(u));
/** Of a hundred units, the general's guard not counted: those with both pieces, and those with any. */
const kitted = (us: Army, of: (k: Kit) => boolean): number => (100 * rank(us).filter(u => u.kit && of(u.kit)).length) / Math.max(1, rank(us).length);
const both = (us: Army): number => kitted(us, k => !!k.arms && !!k.armor), any = (us: Army): number => kitted(us, () => true), whole = (us: Army): number => menOf({ units: as(us) }) / us.reduce((n, u) => n + typeOf(u.t).men, 0);

/** Armies of 4 units and more, each faction played for two seeds, every third turn from the eighth on. */
function armies(): { f: string; us: Army }[] {
  if (existsSync(file)) return JSON.parse(readFileSync(file, 'utf8')) as { f: string; us: Army }[];
  const all: { f: string; us: Army }[] = [], seen = new Set<string>();
  for (const player of FACTIONS) for (const seed of [101, 102]) play('smithy', player, seed, 40, s => {
    if (s.turn >= 8 && s.turn % 3 === 0) for (const a of s.armies) { const us = a.units.map(({ t, men, kit }) => ({ t, men, ...(kit && { kit }) })), key = JSON.stringify(us); if (rank(us).length >= 4 && !seen.has(key)) { seen.add(key); all.push({ f: a.faction, us }); } }
  });
  writeFileSync(file, JSON.stringify(all));
  return all;
}
/** Pairs of about equal strength, at least one of them with arms or armor on some units. A third of them one with most units armed, and a third one with both pieces on half and more, as far as there are such armies. */
function pairs(n: number): Case[] {
  const all = armies(), out: Case[] = [], pools = [all.filter(a => any(a.us) >= 15 && any(a.us) < 50), all.filter(a => any(a.us) >= 50 && both(a.us) < 50), all.filter(a => both(a.us) >= 50)];
  let r = 4711;
  const next = (k: number): number => { const x = roll(r); r = x.rng; return x.value % k; };
  for (let i = 0, tries = 0; out.length < n && tries < n * 400; tries++) {
    const pool = pools[i % 3]!, x = pool[next(Math.max(1, pool.length))], y = all[next(all.length)]!;
    if (!x) { i++; continue; }
    const how: Circumstance = (['open', 'open', 'open', 'stand', 'gate'] as const)[next(5)]!, [a, d] = next(2) ? [x, y] : [y, x], { chance } = chances(as(a.us), as(d.us), how);
    if (x.f === y.f || chance < 1500 || chance > 8500) continue;
    out.push({ id: `k${out.length}`, kind: `${i % 3}`, how, a: a.us, d: d.us, seed: (out.length * 2654435761 + 11) >>> 0 }); i++;
  }
  return out;
}
const strip = (us: Army): Army => us.map(({ t, men }) => ({ t, men })), rows = (): Fought[] => readdirSync(folder).filter(f => f.endsWith('.jsonl')).flatMap(f => readFileSync(join(folder, f), 'utf8').split('\n').filter(Boolean).map(x => JSON.parse(x) as Fought)), name = (x: { id: string; bare: boolean }): string => `${x.id} ${x.bare}`;

armies();
const all = pairs(+battles), jobs = all.flatMap(c => [{ c, bare: false }, { c: { ...c, a: strip(c.a), d: strip(c.d) }, bare: true }]);
if (part !== undefined) {
  const done = new Set(rows().map(name)), from = performance.now();
  for (const [i, { c, bare }] of jobs.entries()) if (i % 2 === +part && !done.has(name({ id: c.id, bare })) && performance.now() - from < +seconds * 1000) { const b = fight(c); appendFileSync(join(folder, `part-${part}.jsonl`), `${JSON.stringify({ id: c.id, bare, winner: b.winner, k: b.k.map(us => us.reduce((x, y) => x + y, 0)) } satisfies Fought)}\n`); }
} else {
  await Promise.all([0, 1].map(i => new Promise<void>((ok, no) => { spawn(process.execPath, ['--import', 'tsx', fileURLToPath(import.meta.url), folder, battles, seconds, String(i)], { stdio: 'inherit' }).on('exit', c => (c ? no(new Error(`Part ${i} failed.`)) : ok())); })));
  const has = new Map(rows().map(r => [name(r), r]));
  console.log(`${has.size} of ${jobs.length} battles, out of ${armies().length} armies, ${jobs.length - has.size} left. Of a hundred, the side with more in arms and armor wins: really, and by the rule.`);
  const lead = (c: Case): 0 | 1 => { const w = (us: Army): number => any(us) + both(us); return w(c.a) >= w(c.d) ? 0 : 1; };
  const sorts: [string, (c: Case) => boolean][] = [['all', () => true], ['some units armed', c => c.kind === '0'], ['most armed', c => c.kind === '1'], ['both pieces on half and more', c => c.kind === '2'], ['in the open', c => c.how === 'open'], ['against a stand', c => c.how === 'stand'], ['at a gate', c => c.how === 'gate'], ['worn: under 85 in a hundred of its men', c => whole(lead(c) ? c.d : c.a) < 0.85], ['the rule says under 50', c => { const x = chances(as(c.a), as(c.d), c.how).chance; return (lead(c) ? 10000 - x : x) < 5000; }], ['the rule says 50 and more', c => { const x = chances(as(c.a), as(c.d), c.how).chance; return (lead(c) ? 10000 - x : x) >= 5000; }]];
  for (const [what, is] of sorts) {
    const line = [false, true].map(bare => {
      const bs = all.filter(is).flatMap(c => { const r = has.get(name({ id: c.id, bare })); if (!r || r.winner < 0) return []; const side = lead(c), { chance } = chances(as(bare ? strip(c.a) : c.a), as(bare ? strip(c.d) : c.d), c.how); return [{ won: r.winner === side ? 1 : 0, said: (side ? 10000 - chance : chance) / 10000 }]; });
      const n = Math.max(1, bs.length), won = bs.reduce((k, b) => k + b.won, 0) / n, said = bs.reduce((k, b) => k + b.said, 0) / n;
      return `${bare ? 'without kits' : 'as they are'} ${(100 * won).toFixed(0)} and ${(100 * said).toFixed(0)} (n ${bs.length}, give or take ${(100 * Math.sqrt(bs.reduce((k, b) => k + b.said * (1 - b.said), 0)) / n).toFixed(0)})`;
    });
    console.log(`  ${what.padEnd(40)} ${line.join('   ')}`);
  }
}
