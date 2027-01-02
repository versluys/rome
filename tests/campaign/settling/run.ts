// Measures settled battles against real ones, and works out the numbers of the rule. One command:
//   npx tsx tests/campaign/settling/run.ts <folder> [random] [each] [lopsided] [again] [workers] [write]
// It fights so many random battles, so many of each named kind, so many lopsided ones and so many more random ones, and
// writes each to a file in the folder as it ends. Battles that are in the folder already are not fought again, so a stopped run
// goes on, and 0 0 0 0 only reads. After a change to the units or the battle rules use an empty folder. Then it works out the
// numbers for src/campaign/rules.ts, read off the first random battles and, for one of them, the first lopsided ones, and prints how
// the rule does on all of them, those held back too. With `write` at the end it puts the numbers into rules.ts first, a few times
// over, because some rest on others. Types that are in none of these battles (the elites) and the narrow pass keep what they have. Compare what it
// wrote with the numbers that were kept on purpose: "Settling: after the charge on foot" in docs/campaign-spec.md. It leaves
// SETTLE_BLEEDS, SETTLE_GENERAL_FALLS and SETTLE_MOST to be compared by eye with what it prints.
// With only a folder it fights 8 in a few seconds, to show that it works. The numbers in rules.ts came from
//   npx tsx tests/campaign/settling/run.ts <folder> 1700 25 800 600 4 write
// About an hour and a half with 4 workers.
import { spawn, spawnSync } from 'node:child_process';
import { appendFileSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { chances, covered, holds, strength, type Fair as Circumstance } from '../../../src/campaign/settle';
import * as rules from '../../../src/campaign/rules';
import type { UnitClass } from '../../../src/shared/battle';
import { api, cases, clsOf, count, fight, groupOf, met, SETS, typeIn, type Fought } from './battles';

const write = process.argv.at(-1) === 'write', [folder, ...given] = process.argv.slice(2, write ? -1 : undefined), [random = 8, each = 0, lopsided = 0, again = 0, workers = 4] = given.map(Number), part = process.env.SETTLING_PART;
if (!folder) throw new Error('Say in which folder the battles go.');
mkdirSync(folder, { recursive: true });
const HOWS: readonly Circumstance[] = ['open', 'stand', 'gate'], KINDS: readonly UnitClass[] = ['inf', 'cav', 'cap', 'skirm', 'archer'];
const read = (): Map<string, Fought> => new Map(readdirSync(folder).filter(f => f.endsWith('.jsonl')).flatMap(f => readFileSync(join(folder, f), 'utf8').split('\n').filter(Boolean).map(x => JSON.parse(x) as Fought)).map(b => [b.id, b]));

// ---- What the battles say ----
const mean = (xs: readonly number[]): number => xs.reduce((a, b) => a + b, 0) / Math.max(1, xs.length), pct = (x: number): number => Math.round(100 * x);
const at = (xs: readonly number[], q: number): number => { const s = [...xs].sort((a, b) => a - b); return s.length ? s[Math.round(q * (s.length - 1))]! : 0; };
/** So many lopsided battles are for the number of the shooters, the others are held back. */
const ODD = 400;
/** Men of side `k` who were killed, and who are lost for good: the killed, and half of those who fled. */
function killed(b: Fought, k: number): number { return b.k[k]!.reduce((x, y) => x + y, 0); }
function gone(b: Fought, k: number): number { return b.k[k]!.reduce((n, x, i) => n + x + b.f[k]![i]! - Math.floor((b.f[k]![i]! * rules.FLED_BACK_PERCENT) / 100), 0); }

/** Nobody of a general's guard comes back. */
const falls = (b: Fought, k: 0 | 1, i: number): boolean => (k === b.winner ? (k ? b.d : b.a)[i]!.men - b.k[k]![i]! - b.f[k]![i]! : 0) + Math.floor(b.f[k]![i]! / 2) === 0;

type Fits = [readonly Fought[], readonly Fought[]];
const setOf = (all: readonly Fought[], c: string): Fought[] => all.filter(b => (groupOf.has(b.kind) ? 'n' : b.id[0]) === c), first = (b: Fought): boolean => Number(b.id.slice(1)) < ODD, decided = (b: Fought): boolean => b.winner !== -1;
/** The battles the numbers are read off: the random ones, and the first lopsided ones. */
const forNumbers = (all: readonly Fought[]): Fits => [setOf(all, 'r').filter(decided), setOf(all, 'o').filter(b => first(b) && decided(b))];
function report(all: readonly Fought[]): void {
  console.log(`${all.length} battles: ${all.filter(b => b.winner === -1).length} drawn, ${all.filter(b => !b.over).length} still going after an hour, the longest that ended ${Math.max(0, ...all.filter(b => b.over).map(b => b.t))} s, the middle one ${at(all.map(b => b.t), 0.5)} s.`);
  numbers(...forNumbers(all));
  const odd = setOf(all, 'o');
  for (const [name, bs] of [['random battles, the ones the numbers come from', setOf(all, 'r')], ['other battles of the same sort, held back', setOf(all, 'b')], ['named battles, held back', setOf(all, 'n')], ['lopsided battles that one number comes from', odd.filter(first)], ['lopsided battles, held back', odd.filter(b => !first(b))]] as const) compare(name, bs.filter(decided));
}

/** What goes into rules.ts, by the name of the number. */
const found: Record<string, string> = {};
/** The best numbers for rules.ts by the battles `bs`. */
function numbers(bs: readonly Fought[], odd: readonly Fought[]): void {
  if (bs.length < 200) { console.log('Too few random battles to read numbers off them.'); return; }
  const raw = bs.map(b => ({ b, a: b.a.map(u => ({ ...u, id: 0, name: '' })), d: b.d.map(u => ({ ...u, id: 0, name: '' })) }));
  // The likeliest numbers, one after the other, until none moves. `KEEP` holds a type near its `val` until enough battles say otherwise.
  const KEEP = 0.003, types = [...new Set(raw.flatMap(x => [...x.a, ...x.d]).map(u => u.t))].filter(t => typeIn(t).cls !== 'cap').sort();
  const shoots = (t: string): boolean => ['archer', 'skirm'].includes(typeIn(t).cls);
  const parts = (us: Fought['a'], rest: number = rules.SETTLE_SHOOTERS.rest) => {
    const line = us.filter(u => typeIn(u.t).cls !== 'cap'), keep = covered(count(line.filter(u => shoots(u.t))), count(line.filter(u => !shoots(u.t))), rest);
    const sum = (of: (u: Fought['a'][0]) => number): number[] => types.map(t => us.filter(u => u.t === t).reduce((n, u) => n + of(u) * typeIn(t).val * (shoots(t) ? keep : 1), 0));
    return { men: sum(u => u.men), lacks: sum(u => typeIn(u.t).men - u.men), general: us.some(u => clsOf(u) === 'cap') };
  };
  const sides = (bs: readonly Fought[], rest?: number) => bs.map(b => ({ a: parts(b.a, rest), d: parts(b.d, rest), how: b.how, all: count(b.a) + count(b.d), won: b.winner === 0 })).filter(x => x.a.men.some(Boolean) && x.d.men.some(Boolean));
  const bare = sides(bs);
  /** What a gate is worth with many men on the field is not read off: too few of these battles are so large. */
  const gate = (p: readonly number[]): typeof rules.SETTLE_GATE => [[rules.SETTLE_GATE[0][0], p[4]!], rules.SETTLE_GATE[1]];
  const off = (p: readonly number[], xs = bare): number => {
    const force = (x: ReturnType<typeof parts>, how: Circumstance): number => { let n = 0; for (let i = 0; i < types.length; i++) n += (x.men[i]! + (x.lacks[i]! * (how === 'gate' ? p[6]! : p[5]!)) / 100) * p[i + 8]! * (how === 'gate' && typeIn(types[i]!).cls === 'cav' ? p[7]! / 100 : 1); return n * (x.general ? p[1]! : 100); };
    const wrong = xs.reduce((n, x) => { const z = p[0]! * Math.log((force(x.a, x.how) * 100) / (force(x.d, x.how) * (x.how === 'gate' ? holds('gate', x.all, gate(p)) : p[2 + HOWS.indexOf(x.how)]!))); return n + Math.log(1 + Math.exp(x.won ? -z : z)); }, 0) / xs.length;
    return wrong + KEEP * types.reduce((n, _, i) => { const x = Math.log(p[i + 8]! / 100); return n + x * x; }, 0);
  };
  let p: number[] = [rules.SETTLE_POWER, rules.SETTLE_GENERAL, rules.SETTLE_HOLDS.open, rules.SETTLE_HOLDS.stand, rules.SETTLE_GATE[0][1], rules.SETTLE_WORN.field, rules.SETTLE_WORN.gate, rules.SETTLE_GATE_HORSE, ...types.map(t => rules.SETTLE_WORTH[t] ?? 100)], best = off(p);
  for (let moved = true; moved;) { moved = false; for (let i = 0; i < p.length; i++) for (const by of [-1, 1]) for (;;) { const q = p.map((x, k) => (k === i ? x + by : x)), x = q[i]! > 0 ? off(q) : Infinity; if (x >= best - 1e-9) break; p = q; best = x; moved = true; } }
  console.log(`\nSETTLE_POWER ${p[0]}, SETTLE_GENERAL ${p[1]}, SETTLE_HOLDS { open: ${p[2]}, stand: ${p[3]} }, SETTLE_GATE ${JSON.stringify(gate(p))}, SETTLE_WORN { field: ${p[5]}, gate: ${p[6]} }, SETTLE_GATE_HORSE ${p[7]}, SETTLE_WORTH { ${types.map((t, i) => `${t}: ${p[i + 8]}`).join(', ')} }.\nThe lines below go by the numbers in rules.ts now: put these in first, then read them.`);
  Object.assign(found, { SETTLE_POWER: `${p[0]}`, SETTLE_GENERAL: `${p[1]}`, SETTLE_HOLDS: `{ open: ${p[2]}, stand: ${p[3]}, narrows: ${rules.SETTLE_HOLDS.narrows} }`, SETTLE_WORN: `{ field: ${p[5]}, gate: ${p[6]} } as const`, SETTLE_GATE_HORSE: `${p[7]}`, SETTLE_GATE: JSON.stringify(gate(p)).replaceAll(',', ', '), SETTLE_WORTH: `{\n  ${[...types.map((t, i) => `${t}: ${p[i + 8]}`), ...Object.entries(rules.SETTLE_WORTH).filter(([t]) => !types.includes(t)).map(([t, n]) => `${t}: ${n}`)].join(', ').replace(/(.{120,}?), /g, '$1,\n  ')},\n}` });
  // The random armies have hardly any with nothing but shooters. How little those count comes from the lopsided ones.
  const rests = Array.from({ length: 61 }, (_, i) => 40 + i).map(rest => ({ rest, off: off(p, sides(odd, rest)) }));
  const { rest } = rests.reduce((a, b) => (b.off < a.off ? b : a));
  if (odd.length > 100) found.SETTLE_SHOOTERS = `{ each: ${rules.SETTLE_SHOOTERS.each}, rest: ${rest} } as const`;
  if (odd.length > 100) console.log(`SETTLE_SHOOTERS rest ${rest}, read off the first ${ODD} lopsided battles.`);
  const lost = [...raw.map(x => ({ ...x, r: chances(x.a, x.d, x.b.how).ratio }))].map(x => (x.r >= 100 ? { r: x.r, upset: x.b.winner === 1 } : { r: 10000 / x.r, upset: x.b.winner === 0 }));
  console.log(`The stronger side lost, by how much stronger it was: ${[100, 125, 150, 175, 200, 250, 300, 350].map((from, i, all) => { const xs = lost.filter(x => x.r >= from && x.r < (all[i + 1] ?? Infinity)); return `${from}+: ${xs.filter(x => x.upset).length} of ${xs.length}`; }).join(', ')}.`);
  const ranges: Record<'price' | 'dead', string[][]> = { price: [], dead: [] };
  for (const how of HOWS) for (const w of [0, 1] as const) {
    const xs = raw.filter(x => x.b.how === how && x.b.winner === w).map(({ b, a, d }) => { const [won, lose] = w ? [d, a] : [a, d]; return { price: (gone(b, w) * strength(won, how)) / (count(won) * strength(lose, how)), dead: killed(b, 1 - w) / count(lose) }; });
    for (const k of ['price', 'dead'] as const) (ranges[k][HOWS.indexOf(how)] ??= []).push(`[${pct(at(xs.map(x => x[k]), 0.1))}, ${pct(at(xs.map(x => x[k]), 0.9))}]`);
    console.log(`${how}, ${w ? 'defenders' : 'attackers'} win (${xs.length}): SETTLE_PRICE [${pct(at(xs.map(x => x.price), 0.1))}, ${pct(at(xs.map(x => x.price), 0.9))}] mean ${pct(mean(xs.map(x => x.price)))}, SETTLE_KILLED [${pct(at(xs.map(x => x.dead), 0.1))}, ${pct(at(xs.map(x => x.dead), 0.9))}] mean ${pct(mean(xs.map(x => x.dead)))}`);
  }
  for (const [name, k] of [['SETTLE_PRICE', 'price'], ['SETTLE_KILLED', 'dead']] as const) found[name] = `{ ${HOWS.map((h, i) => `${h}: [${ranges[k][i]!.join(', ')}]`).join(', ')}, narrows: ${JSON.stringify(rules[name].narrows).replaceAll(',', ', ')} }`;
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
/** Shares lost for good by kind of unit, real and settled, and how many units they are of. */
type ByKind = Map<string, [number, number, number]>;
interface Row { n: number; won: number; settled: number; real: [number, number]; ours: [number, number]; inside: number; generals: [number, number] }
/** Each battle is settled with 40 other seeds. */
function settledOf(b: Fought, kinds: ByKind): Omit<Row, 'n' | 'won' | 'real'> & { odds: number } {
  const s = met(b), n = 40, ours: [number, number] = [0, 0], cap = [b.a, b.d].map(us => us.findIndex(u => clsOf(u) === 'cap'));
  const same: (typeof offer)[] = [];
  let settled = 0, fell = 0, offer = api.settling!(s)!;
  const inside = ([0, 1] as const).filter(k => gone(b, k) >= offer.losses[k].least && gone(b, k) <= offer.losses[k].most).length / 2;
  for (let i = 0; i < n; i++) {
    offer = api.settling!({ ...s, battle: { ...s.battle!, seed: (b.seed + i * 7919) >>> 0 } })!;
    settled += +(offer.order.winner === 0) / n;
    // Unit by unit only when the same side has won, or victory and defeat would be mixed.
    if (offer.order.winner === b.winner) same.push(offer);
    ([0, 1] as const).forEach(k => { ours[k] += offer.order.units[k].reduce((x, u) => x + u.killed + u.fled - Math.floor((u.fled * rules.FLED_BACK_PERCENT) / 100), 0) / n; const g = offer.order.units[k][cap[k]!]; if (g && g.left + Math.floor(g.fled / 2) === 0) fell += 1 / n; });
  }
  for (const k of [0, 1] as const) (k ? b.d : b.a).forEach((u, i) => {
    if (!same.length) return;
    const back = (x: { killed: number; fled: number }): number => (x.killed + x.fled - Math.floor((x.fled * rules.FLED_BACK_PERCENT) / 100)) / u.men, key = `${k === b.winner ? 'winner' : 'beaten'} ${clsOf(u)}`, was = kinds.get(key) ?? [0, 0, 0];
    kinds.set(key, [was[0] + back({ killed: b.k[k]![i]!, fled: b.f[k]![i]! }), was[1] + mean(same.map(o => back(o.order.units[k][i]!))), was[2] + 1]);
  });
  return { settled, ours, inside, generals: [([0, 1] as const).filter(k => { const i = cap[k]!; return i >= 0 && falls(b, k, i); }).length, fell], odds: offer.odds! };
}
function compare(name: string, bs: readonly Fought[]): void {
  if (!bs.length) return;
  console.log(`\n${name}: ${bs.length}`);
  const byKind: ByKind = new Map(), rows = new Map<string, Row>(), by = (key: string, b: Fought, x: ReturnType<typeof settledOf>): void => {
    const r = rows.get(key) ?? { n: 0, won: 0, settled: 0, real: [0, 0], ours: [0, 0], inside: 0, generals: [0, 0] };
    r.n++; r.won += +(b.winner === 0); r.settled += x.settled; r.inside += x.inside;
    for (const k of [0, 1] as const) { r.real[k] += gone(b, k) / count(k ? b.d : b.a); r.ours[k] += x.ours[k] / count(k ? b.d : b.a); r.generals[k] += x.generals[k]!; }
    rows.set(key, r);
  };
  const kinds = groupOf.has(bs[0]!.kind);
  for (const b of bs) { const x = settledOf(b, byKind); by('all', b, x); by(b.how, b, x); by(`told ${String(x.odds).padStart(3)}`, b, x); if (kinds) { by(`* ${groupOf.get(b.kind)!}`, b, x); by(`  ${b.kind}`, b, x); } }
  console.log(`By kind of unit, lost for good, real and settled, when the same side wins: ${[...byKind].sort(([a], [b]) => (a < b ? 1 : -1)).map(([k, [real, ours, n]]) => `${k} ${pct(real / n)}% ${pct(ours / n)}%`).join(', ')}.`);
  console.log('| Battles | Number | Attackers win, real | settled | Attackers lose, real | settled | Defenders lose, real | settled | Losses inside what he is told | Generals fallen, real | settled |\n|---|---|---|---|---|---|---|---|---|---|---|');
  for (const [k, r] of [...rows].sort(([a], [b]) => (a < b ? -1 : 1))) { const p = (x: number): string => `${pct(x / r.n)}%`; console.log(`| ${[k, r.n, p(r.won), p(r.settled), p(r.real[0]), p(r.ours[0]), p(r.real[1]), p(r.ours[1]), p(r.inside), Math.round(r.generals[0]), Math.round(r.generals[1])].join(' | ')} |`); }
}

// ---- Go ----
const sizes = { drawn: random, named: each, lopsided, again };
if (part !== undefined) {
  const out = join(folder, `battles-${part}.jsonl`), done = read();
  (Object.keys(SETS) as (keyof typeof SETS)[]).flatMap(k => cases(k, sizes[k])).forEach((c, i) => { if (i % workers === +part && !done.has(c.id)) appendFileSync(out, JSON.stringify(fight(c)) + '\n'); });
} else {
  const wanted = random + each + lopsided + again;
  if (wanted) await Promise.all(Array.from({ length: workers }, (_, k) => new Promise<void>((yes, no) => spawn(process.execPath, [...process.execArgv, process.argv[1]!, folder, ...[random, each, lopsided, again, workers].map(String)], { env: { ...process.env, SETTLING_PART: String(k) }, stdio: 'inherit' }).on('exit', code => (code ? no(new Error(`part ${k} stopped`)) : yes())))));
  // Each pass starts again, because rules.ts has changed.
  if (write && !process.env.SETTLING_PASS) for (let pass = 1; pass < 8; pass++) if (spawnSync(process.execPath, [...process.execArgv, process.argv[1]!, folder, '0', '0', '0', '0', '1', 'write'], { env: { ...process.env, SETTLING_PASS: String(pass) } }).status !== 3) break;
  if (process.env.SETTLING_PASS) {
    const log = console.log, file = new URL('../../../src/campaign/rules.ts', import.meta.url), text = readFileSync(file, 'utf8');
    console.log = () => undefined; numbers(...forNumbers([...read().values()])); console.log = log;
    const next = Object.entries(found).reduce((t, [name, value]) => t.replace(new RegExp(`(export const ${name}\\b[^=]*= )(\\{\\n[^]*?\\n\\}|[^;]*);`), (_, head: string) => `${head}${value};`), text);
    if (next !== text) { writeFileSync(file, next); process.exit(3); }
    process.exit(0);
  }
  if (write) { spawnSync(process.execPath, [...process.execArgv, process.argv[1]!, folder, '0', '0', '0', '0'], { stdio: 'inherit' }); process.exit(0); }
  report([...read().values()]);
}
