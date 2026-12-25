// Measures settled battles against real ones, and works out the numbers of the rule. One command:
//   npx tsx tests/campaign/settling/run.ts <folder> [random] [each] [lopsided] [workers]
// It fights so many random battles, so many of each named kind and so many lopsided ones, and writes each to a file in
// the folder as it ends. Battles that are in the folder already are not fought again, so a stopped run goes on, and 0 0 0 only
// reads. After a change to the units or the battle rules use an empty folder. Then it prints the numbers for
// src/campaign/rules.ts, read off the random battles alone, and how the rule as it stands there does on the others.
// Without numbers it fights a handful in a few seconds, to show that it works. For numbers worth having: 3000 60 800 4, about two hours.
import { spawn } from 'node:child_process';
import { appendFileSync, existsSync, mkdirSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { chances, strength, type Circumstance } from '../../../src/campaign/settle';
import * as rules from '../../../src/campaign/rules';
import type { UnitClass } from '../../../src/shared/battle';
import { api, cases, clsOf, count, fight, groupOf, met, SETS, typeIn, type Fought } from './battles';

const [folder, ...given] = process.argv.slice(2), [random = 8, each = 0, lopsided = 0, workers = 4] = given.map(Number), part = process.env.SETTLING_PART;
if (!folder) throw new Error('Say in which folder the battles go.');
mkdirSync(folder, { recursive: true });
const HOWS: readonly Circumstance[] = ['open', 'stand', 'gate'], KINDS: readonly UnitClass[] = ['inf', 'cav', 'cap', 'skirm', 'archer'];
const read = (): Map<string, Fought> => new Map(readdirSync(folder).filter(f => f.endsWith('.jsonl')).flatMap(f => readFileSync(join(folder, f), 'utf8').split('\n').filter(Boolean).map(x => JSON.parse(x) as Fought)).map(b => [b.id, b]));

// ---- What the battles say ----
const mean = (xs: readonly number[]): number => xs.reduce((a, b) => a + b, 0) / Math.max(1, xs.length), pct = (x: number): number => Math.round(100 * x);
const at = (xs: readonly number[], q: number): number => { const s = [...xs].sort((a, b) => a - b); return s.length ? s[Math.round(q * (s.length - 1))]! : 0; };
/** Men of side `k` who were killed, and who are lost for good: the killed, and half of those who fled. */
function killed(b: Fought, k: number): number { return b.k[k]!.reduce((x, y) => x + y, 0); }
function gone(b: Fought, k: number): number { return b.k[k]!.reduce((n, x, i) => n + x + b.f[k]![i]! - Math.floor((b.f[k]![i]! * rules.FLED_BACK_PERCENT) / 100), 0); }

/** Nobody of a general's guard comes back. */
const falls = (b: Fought, k: 0 | 1, i: number): boolean => (k === b.winner ? (k ? b.d : b.a)[i]!.men - b.k[k]![i]! - b.f[k]![i]! : 0) + Math.floor(b.f[k]![i]! / 2) === 0;

function report(all: readonly Fought[]): void {
  const set = (c: string): Fought[] => all.filter(b => (c === 'n' ? groupOf.has(b.kind) : b.id.startsWith(c) && !groupOf.has(b.kind))), fit = set('r');
  console.log(`${all.length} battles: ${all.filter(b => b.winner === -1).length} drawn, ${all.filter(b => !b.over).length} still going after an hour, the longest that ended ${Math.max(0, ...all.filter(b => b.over).map(b => b.t))} s, the middle one ${at(all.map(b => b.t), 0.5)} s.`);
  numbers(fit.filter(b => b.winner !== -1));
  for (const [name, bs] of [['random battles, the ones the numbers come from', fit], ['named battles, held back', set('n')], ['lopsided battles, held back', set('o')]] as const) compare(name, bs.filter(b => b.winner !== -1));
}

/** The best numbers for rules.ts by the battles `bs`. */
function numbers(bs: readonly Fought[]): void {
  if (bs.length < 200) { console.log('Too few random battles to read numbers off them.'); return; }
  const raw = bs.map(b => ({ b, a: b.a.map(u => ({ ...u, id: 0, name: '' })), d: b.d.map(u => ({ ...u, id: 0, name: '' })) }));
  // The likeliest numbers, one after the other, until none moves. A side is its light foot, its heavy horse, the others, and whether it has a general.
  type Numbers = Record<'power' | 'general' | 'stand' | 'gate' | 'lightFoot' | 'heavyHorse', number>;
  const parts = (us: typeof raw[0]['a']) => { const n = { light: 0, heavy: 0, rest: 0, general: false }; for (const u of us) { const T = typeIn(u.t), w = u.men * T.val; if (T.cls === 'cap') n.general = true; else if (T.cls === 'inf' && T.arm + T.shd < rules.SETTLE_WORTH.armor) n.light += w; else if (T.weight === 'heavy') n.heavy += w; else n.rest += w; } return n; };
  const bare = raw.map(({ b, a, d }) => ({ a: parts(a), d: parts(d), how: b.how, won: b.winner === 0 })).filter(x => x.a.light + x.a.heavy + x.a.rest && x.d.light + x.d.heavy + x.d.rest);
  const off = (p: Numbers): number => {
    const force = (x: ReturnType<typeof parts>): number => (x.light * p.lightFoot + x.heavy * p.heavyHorse + x.rest * 100) * (x.general ? p.general : 100);
    return bare.reduce((n, x) => { const z = p.power * Math.log((force(x.a) * 100) / (force(x.d) * (x.how === 'open' ? 100 : p[x.how]))); return n + Math.log(1 + Math.exp(x.won ? -z : z)); }, 0) / bare.length;
  };
  let p: Numbers = { power: rules.SETTLE_POWER, general: rules.SETTLE_GENERAL, stand: rules.SETTLE_HOLDS.stand, gate: rules.SETTLE_HOLDS.gate, lightFoot: rules.SETTLE_WORTH.lightFoot, heavyHorse: rules.SETTLE_WORTH.heavyHorse };
  for (let moved = true; moved;) { moved = false; for (const k of Object.keys(p) as (keyof Numbers)[]) for (const by of [-1, 1]) for (let q = { ...p, [k]: p[k] + by }; q[k] > 0 && off(q) < off(p) - 1e-9; q = { ...q, [k]: q[k] + by }) { p = q; moved = true; } }
  console.log(`\nSETTLE_POWER ${p.power}, SETTLE_GENERAL ${p.general}, SETTLE_HOLDS stand ${p.stand}, gate ${p.gate}, SETTLE_WORTH light foot ${p.lightFoot}, heavy horse ${p.heavyHorse}. The lines below go by the numbers in rules.ts now: put these in first, then read them.`);
  const lost = [...raw.map(x => ({ ...x, r: chances(x.a, x.d, x.b.how).ratio }))].map(x => (x.r >= 100 ? { r: x.r, upset: x.b.winner === 1 } : { r: 10000 / x.r, upset: x.b.winner === 0 }));
  console.log(`The stronger side lost, by how much stronger it was: ${[100, 125, 150, 175, 200, 250, 300, 350].map((from, i, all) => { const xs = lost.filter(x => x.r >= from && x.r < (all[i + 1] ?? Infinity)); return `${from}+: ${xs.filter(x => x.upset).length} of ${xs.length}`; }).join(', ')}.`);
  for (const how of HOWS) for (const w of [0, 1] as const) {
    const xs = raw.filter(x => x.b.how === how && x.b.winner === w).map(({ b, a, d }) => { const [won, lose] = w ? [d, a] : [a, d]; return { price: (gone(b, w) * strength(won)) / (count(won) * strength(lose)), dead: killed(b, 1 - w) / count(lose) }; });
    console.log(`${how}, ${w ? 'defenders' : 'attackers'} win (${xs.length}): SETTLE_PRICE [${pct(at(xs.map(x => x.price), 0.1))}, ${pct(at(xs.map(x => x.price), 0.9))}] mean ${pct(mean(xs.map(x => x.price)))}, SETTLE_KILLED [${pct(at(xs.map(x => x.dead), 0.1))}, ${pct(at(xs.map(x => x.dead), 0.9))}] mean ${pct(mean(xs.map(x => x.dead)))}`);
  }
  for (const who of ['winner', 'beaten'] as const) {
    const side = (b: Fought): 0 | 1 => ((who === 'winner') === (b.winner === 0) ? 0 : 1), units = bs.flatMap(b => { const k = side(b), us = k ? b.d : b.a, all = killed(b, k) / count(us); return all < 0.02 ? [] : us.map((u, i) => ({ cls: clsOf(u), x: b.k[k]![i]! / u.men / all })); });
    const foot = mean(units.filter(u => u.cls === 'inf').map(u => u.x));
    const generals = bs.flatMap(b => { const k = side(b); return (k ? b.d : b.a).flatMap((u, i) => (clsOf(u) === 'cap' ? [{ lacks: typeIn(u.t).men - u.men, fell: falls(b, k, i) }] : [])); }), fell = (gs: typeof generals): string => `${gs.filter(g => g.fell).length} of ${gs.length}`;
    console.log(`SETTLE_BLEEDS ${who}: ${KINDS.map(c => { const xs = units.filter(u => u.cls === c).map(u => u.x); return `${c} ${((4 * mean(xs)) / foot).toFixed(1)} (${[0.1, 0.5, 0.9].map(q => at(xs, q).toFixed(1)).join(' ')})`; }).join(', ')}. Generals: ${fell(generals)} fell; by the men the guard lacked before: ${[[0, 0], [1, 5], [6, 9], [10, 12], [13, 15]].map(([a, z]) => `${a}-${z} ${fell(generals.filter(g => g.lacks >= a! && g.lacks <= z!))}`).join(', ')}.`);
  }
  const most = bs.map(b => gone(b, b.winner) / count(b.winner ? b.d : b.a));
  console.log(`The winner lost at most ${pct(at(most, 1))}% for good, 1 in 100 more than ${pct(at(most, 0.99))}%.`);
}

// ---- The rule against them ----
interface Row { n: number; won: number; settled: number; real: [number, number]; ours: [number, number]; inside: number; generals: [number, number] }
/** Each battle is settled with 40 other seeds. */
function settledOf(b: Fought): Omit<Row, 'n' | 'won' | 'real'> & { odds: number } {
  const s = met(b), n = 40, ours: [number, number] = [0, 0], cap = [b.a, b.d].map(us => us.findIndex(u => clsOf(u) === 'cap'));
  let settled = 0, fell = 0, offer = api.settling!(s)!;
  const inside = ([0, 1] as const).filter(k => gone(b, k) >= offer.losses[k].least && gone(b, k) <= offer.losses[k].most).length / 2;
  for (let i = 0; i < n; i++) {
    offer = api.settling!({ ...s, battle: { ...s.battle!, seed: (b.seed + i * 7919) >>> 0 } })!;
    settled += +(offer.order.winner === 0) / n;
    ([0, 1] as const).forEach(k => { ours[k] += offer.order.units[k].reduce((x, u) => x + u.killed + u.fled - Math.floor((u.fled * rules.FLED_BACK_PERCENT) / 100), 0) / n; const g = offer.order.units[k][cap[k]!]; if (g && g.left + Math.floor(g.fled / 2) === 0) fell += 1 / n; });
  }
  return { settled, ours, inside, generals: [([0, 1] as const).filter(k => { const i = cap[k]!; return i >= 0 && falls(b, k, i); }).length, fell], odds: offer.odds! };
}
function compare(name: string, bs: readonly Fought[]): void {
  if (!bs.length) return;
  console.log(`\n${name}: ${bs.length}`);
  const rows = new Map<string, Row>(), by = (key: string, b: Fought, x: ReturnType<typeof settledOf>): void => {
    const r = rows.get(key) ?? { n: 0, won: 0, settled: 0, real: [0, 0], ours: [0, 0], inside: 0, generals: [0, 0] };
    r.n++; r.won += +(b.winner === 0); r.settled += x.settled; r.inside += x.inside;
    for (const k of [0, 1] as const) { r.real[k] += gone(b, k) / count(k ? b.d : b.a); r.ours[k] += x.ours[k] / count(k ? b.d : b.a); r.generals[k] += x.generals[k]!; }
    rows.set(key, r);
  };
  const kinds = groupOf.has(bs[0]!.kind);
  for (const b of bs) { const x = settledOf(b); by('all', b, x); by(b.how, b, x); by(`told ${String(x.odds).padStart(3)}`, b, x); if (kinds) { by(`* ${groupOf.get(b.kind)!}`, b, x); by(`  ${b.kind}`, b, x); } }
  console.log('| Battles | Number | Attackers win, real | settled | Attackers lose, real | settled | Defenders lose, real | settled | Losses inside what he is told | Generals fallen, real | settled |\n|---|---|---|---|---|---|---|---|---|---|---|');
  for (const [k, r] of [...rows].sort(([a], [b]) => (a < b ? -1 : 1))) { const p = (x: number): string => `${pct(x / r.n)}%`; console.log(`| ${[k, r.n, p(r.won), p(r.settled), p(r.real[0]), p(r.ours[0]), p(r.real[1]), p(r.ours[1]), p(r.inside), Math.round(r.generals[0]), Math.round(r.generals[1])].join(' | ')} |`); }
}

// ---- Go ----
const sizes = { drawn: random, named: each, lopsided };
if (part !== undefined) {
  const out = join(folder, `battles-${part}.jsonl`), done = read();
  (Object.keys(SETS) as (keyof typeof SETS)[]).flatMap(k => cases(k, sizes[k])).forEach((c, i) => { if (i % workers === +part && !done.has(c.id)) appendFileSync(out, JSON.stringify(fight(c)) + '\n'); });
} else {
  const wanted = random + each + lopsided;
  if (wanted) await Promise.all(Array.from({ length: workers }, (_, k) => new Promise<void>((yes, no) => spawn(process.execPath, [...process.execArgv, process.argv[1]!, folder, ...[random, each, lopsided, workers].map(String)], { env: { ...process.env, SETTLING_PART: String(k) }, stdio: 'inherit' }).on('exit', code => (code ? no(new Error(`part ${k} stopped`)) : yes())))));
  report([...read().values()]);
}
