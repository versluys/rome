// Sea battles for measuring `clash` in src/campaign/seabattle.ts (#379): the same fleets fought in src/naval with the computer on
// both sides, and settled. docs/campaign-spec.md, "Settling at sea: the measured battles", says what came of it.
//
//   npx tsx tests/campaign/settling/sea.ts fight <folder> <fit|kept> <battles for each case> <seconds> [part] [parts]
//   npx tsx tests/campaign/settling/sea.ts score <folder> <fit|kept> [all]
//   npx tsx tests/campaign/settling/sea.ts pair 4 span 4 sunbeak <battles>
//
// The rows go into the folder as they come, and a run that was stopped goes on where it was. Which cases are kept back was
// settled before the first battle, by `keep` below. Never look at the kept ones while the numbers are being chosen.
import { appendFileSync, existsSync, mkdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { roll } from '../../../src/campaign/rng';
import { clash, readPlayed } from '../../../src/campaign/seabattle';
import { SHIP_LIST, worthOf } from '../../../src/campaign/ships';
import { fromCampaign, SeaBattle, toCampaign } from '../../../src/naval';
import { FACTIONS, type Ship } from '../../../src/shared/campaign';
import type { FactionCode } from '../../../src/shared/hexmap';
import type { SeaBattleSetup } from '../../../src/shared/naval';

/** A squadron is its kind and its hull. */
export type Lot = readonly (readonly [t: string, hull: number])[];
export interface Case { readonly id: string; readonly kind: 'one' | 'worn' | 'mixed'; readonly a: Lot; readonly b: Lot; readonly keep: boolean }
/** One battle: who won, and for each side the squadrons it lost (those the enemy kept too), those the enemy kept, and the hull of all it has left, added up. */
export type Ended = readonly [winner: number, lostA: number, lostB: number, tookA: number, tookB: number, hullA: number, hullB: number];

const KINDS = ['fin', 'span', 'sunbeak'] as const, LIMIT = 60_000;
export const ships = (l: Lot, from: number): Ship[] => l.map(([t, hull], i) => ({ id: from + i, t, name: `${t} ${i + 1}`, hull }));

/** Fleets of one kind, whole; of one kind, worn; and of several kinds, worn or whole. The first two in fixed sizes, the rest by dice with a seed of their own. */
export function cases(): Case[] {
  let rng = 1229;
  const dice = (n: number): number => { const r = roll(rng); rng = r.rng; return r.value % n; };
  const out: Case[] = [], lot = (t: string, n: number, hull = 100): Lot => Array.from({ length: n }, () => [t, hull] as const);
  const add = (kind: Case['kind'], a: Lot, b: Lot, keep: boolean): void => { out.push({ id: `${kind} ${out.length}`, kind, a, b, keep }); };
  // Kept back: the sizes below and a third of all the others. Chosen on Dec 28 for the third set of battles (seed 1229), before the first of them was fought; earlier sets kept other sizes.
  const KEPT = ['2 2', '6 6', '4 3', '5 3', '8 6', '8 4'];
  for (const a of KINDS) for (const b of KINDS) for (const [n, m] of [[1, 1], [2, 2], [4, 4], [6, 6], [8, 8], [2, 1], [3, 2], [4, 3], [6, 4], [4, 2], [5, 3], [7, 5], [8, 6], [8, 4], [3, 3], [7, 7], [5, 4], [7, 4], [8, 5], [6, 3]] as const) {
    if (n === m && a >= b) continue;
    add('one', lot(a, n), lot(b, m), KEPT.includes(`${n} ${m}`));
  }
  const near = (a: Lot, b: Lot): boolean => { const x = worthOf({ ships: ships(a, 1) }), y = worthOf({ ships: ships(b, 1) }); return x * 5 > y * 2 && y * 5 > x * 2; };
  const draw = (kind: 'worn' | 'mixed', n: number): void => {
    for (let k = 0; k < n;) {
      const side = (): Lot => { const t = KINDS[dice(3)]!, whole = kind === 'mixed' && dice(3) === 0; return Array.from({ length: 1 + dice(8) }, () => [kind === 'mixed' ? KINDS[dice(3)]! : t, whole ? 100 : 20 + dice(81)] as const); };
      const a = side(), b = side();
      if (near(a, b)) { add(kind, a, b, k % 3 === 2); k++; }
    }
  };
  draw('worn', 45); draw('mixed', 60);
  return out;
}

/** The faction only paints the sails. */
const leads = (l: Lot): FactionCode => FACTIONS.find(f => SHIP_LIST[f].includes(l[0]![0]))!;
const ended = (e: { winner: number; fleets: readonly [readonly Ship[], readonly Ship[]]; prizes: readonly Ship[] }, a: Lot, b: Lot): Ended => {
  const hull = (l: readonly Ship[]): number => l.reduce((n, x) => n + x.hull, 0);
  return [e.winner, a.length - e.fleets[0].length, b.length - e.fleets[1].length, e.winner === 1 ? e.prizes.length : 0, e.winner === 0 ? e.prizes.length : 0, hull(e.fleets[0]), hull(e.fleets[1])];
};
export const settled = (c: Pick<Case, 'a' | 'b'>, seed: number): Ended => ended(clash({ ships: ships(c.a, 1) }, { ships: ships(c.b, 101) }, seed), c.a, c.b);

/** The computer leads both. Every second battle the two change places, so that neither has the better end of the water. Null: nobody had won after 50 minutes. */
export function fought(c: Pick<Case, 'a' | 'b'>, k: number): Ended | null {
  const flip = k % 2 === 1, [x, y] = [ships(c.a, 1), ships(c.b, 101)], force = (l: Lot, s: Ship[], other: Lot): SeaBattleSetup['sides'][0] => ({ faction: leads(l) === leads(other) && l === c.b ? 'basin' : leads(l), name: 'Fleet', squadrons: s.map(z => ({ ...z, ships: 3 })) });
  const A = force(c.a, x, c.b), B = force(c.b, y, c.a), setup: SeaBattleSetup = { seed: 7 + k * 7919, sides: flip ? [B, A] : [A, B], player: 0, where: '' }, g = new SeaBattle({ ...fromCampaign(setup), computer: [true, true] });
  for (let n = 0; g.winner === null && n < LIMIT; n++) g.step();
  if (g.winner === null) return null;
  const r = readPlayed(flip ? [{ ships: y }, { ships: x }] : [{ ships: x }, { ships: y }], toCampaign(setup, g));
  if (typeof r === 'string') throw new Error(r);
  return ended(flip ? { winner: r.winner === -1 ? -1 : 1 - r.winner, fleets: [r.fleets[1], r.fleets[0]], prizes: r.prizes } : r, c.a, c.b);
}

interface Row { readonly id: string; readonly from: number; readonly all: readonly (Ended | null)[] }
export function rows(folder: string, set: string): Map<string, (Ended | null)[]> {
  const file = join(folder, `sea-${set}.jsonl`), out = new Map<string, (Ended | null)[]>();
  if (existsSync(file)) for (const line of readFileSync(file, 'utf8').split('\n')) if (line) { const r = JSON.parse(line) as Row, l = out.get(r.id) ?? []; r.all.forEach((e, k) => { l[r.from + k] = e; }); out.set(r.id, l); }
  return out;
}
/** What a hundred battles come to: won by the first and by the second, and the means of the rest of `Ended`. */
export interface Mean { readonly n: number; readonly won: readonly [number, number]; readonly lost: readonly [number, number]; readonly took: readonly [number, number]; readonly hull: readonly [number, number] }
export function mean(all: readonly (Ended | null)[]): Mean {
  const l = all.filter((e): e is Ended => !!e), of = (f: (e: Ended) => number): number => l.reduce((n, e) => n + f(e), 0) / l.length;
  return { n: l.length, won: [100 * of(e => +(e[0] === 0)), 100 * of(e => +(e[0] === 1))], lost: [of(e => e[1]), of(e => e[2])], took: [of(e => e[3]), of(e => e[4])], hull: [of(e => e[5]), of(e => e[6])] };
}

if (process.argv[1] === fileURLToPath(import.meta.url) && process.argv[2] === 'pair') {
  const [n, a, m, b, battles = '100'] = process.argv.slice(3), lot = (k: string, t: string): Lot => Array.from({ length: +k }, () => [t, 100] as const), c = { a: lot(n!, a!), b: lot(m!, b!) }, say = (x: Mean): string => `${x.won.map(y => y.toFixed(0)).join('/')}, squadrons lost ${x.lost.map(y => y.toFixed(1)).join(' and ')}`;
  console.log(`${n} ${a} against ${m} ${b}: fought ${say(mean(Array.from({ length: +battles }, (_, k) => fought(c, k))))}; settled ${say(mean(Array.from({ length: 2000 }, (_, k) => settled(c, Math.imul(k + 1, 2654435761) >>> 0))))}`);
} else if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const [what, folder, set, n = '40', seconds = '50', part = '0', parts = '1'] = process.argv.slice(2);
  if (!what || !folder || (set !== 'fit' && set !== 'kept')) throw new Error('Say fight or score, a folder of your own, and fit or kept.');
  mkdirSync(folder, { recursive: true });
  const mine = cases().filter(c => c.keep === (set === 'kept')), have = rows(folder, set), t0 = performance.now(), STEP = 10;
  if (what === 'fight') {
    // In passes, so that a run that stops has fought every case about as often.
    for (let from = 0; from < +n; from += STEP) for (const [i, c] of mine.entries()) if (i % +parts === +part && (have.get(c.id)?.length ?? 0) <= from) {
      if (performance.now() - t0 > +seconds * 1000) { console.log(`stopped at ${from} of ${n}, ${c.id}`); process.exit(0); }
      appendFileSync(join(folder, `sea-${set}.jsonl`), `${JSON.stringify({ id: c.id, from, all: Array.from({ length: STEP }, (_, k) => fought(c, from + k)) } satisfies Row)}\n`);
    }
    console.log('done');
  } else {
    const wide = n === 'all', by = new Map<string, number[][]>(), one = (x: number): string => x.toFixed(1), text = (l: Lot): string => [...new Set(l.map(x => x[0]))].map(t => `${l.filter(x => x[0] === t).length} ${t}`).join(' ') + (l.some(x => x[1] < 100) ? ` (${Math.round(l.reduce((k, x) => k + x[1], 0) / l.length)})` : '');
    for (const c of mine) {
      const all = have.get(c.id);
      if (!all) continue;
      const f = mean(all), s = mean(Array.from({ length: 400 }, (_, k) => settled(c, Math.imul(k + 1, 2654435761) >>> 0)));
      const gap = Math.abs(f.won[0] - s.won[0]), wrong = Math.abs(f.won[0] - f.won[1]) >= 20 && (f.won[0] - f.won[1]) * (s.won[0] - s.won[1]) <= 0 ? 1 : 0;
      const off = (k: 'lost' | 'took' | 'hull'): number => (Math.abs(f[k][0] - s[k][0]) + Math.abs(f[k][1] - s[k][1])) / 2;
      // Sure of a side that the fought battles lost in more than 3 of 100.
      const sure = ([0, 1] as const).some(i => s.won[i] > 99.5 && f.won[i] < 97) ? 1 : 0;
      for (const k of ['all', c.kind]) by.set(k, [...(by.get(k) ?? []), [gap, wrong, sure, off('lost'), off('took'), off('hull') / 100, f.won[0] - s.won[0]]]);
      if (wide) console.log(`${c.id.padEnd(10)} ${text(c.a).padEnd(26)} ${text(c.b).padEnd(26)} n ${f.n} fought ${f.won.map(x => x.toFixed(0)).join('/')} settled ${s.won.map(x => x.toFixed(0)).join('/')}${wrong ? ' WRONG' : ''}${sure ? ' SURE' : ''} | lost ${f.lost.map(one).join(' ')} : ${s.lost.map(one).join(' ')} | took ${f.took.map(one).join(' ')} : ${s.took.map(one).join(' ')} | hull ${f.hull.map(x => one(x / 100)).join(' ')} : ${s.hull.map(x => one(x / 100)).join(' ')}`);
    }
    for (const [k, l] of by) { const m = (i: number): number => l.reduce((t, x) => t + x[i]!, 0) / l.length; console.log(`${k}: ${l.length} cases, mean gap ${one(m(0))}, largest ${one(Math.max(...l.map(x => x[0]!)))}, wrong winner ${l.filter(x => x[1]).length}, too sure ${l.filter(x => x[2]).length}, squadrons lost off by ${m(3).toFixed(2)}, captured ${m(4).toFixed(2)}, whole hulls left ${m(5).toFixed(2)}`); }
  }
}
