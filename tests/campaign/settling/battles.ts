// Battles for measuring the rule in src/campaign/settle.ts: armies as the campaign makes them, placed as it places them,
// fought in the real battle rules with the computer on both sides. run.ts says how to use them.
import { createCampaign } from '../../../src/campaign';
import { roll } from '../../../src/campaign/rng';
import { ARMY_UNITS, GARRISON_KINDS, SECOND_ARMY, SIEGE, START_LIST } from '../../../src/campaign/rules';
import { type Fair as Circumstance } from '../../../src/campaign/settle';
import { type Shut } from '../../../src/campaign/sieges';
import { TYPES } from '../../../src/data/units';
import { resultOf } from '../../../src/render/campaign/outcome';
import type { Ground, Kit, UnitType } from '../../../src/shared/battle';
import { FACTION_NAMES, type CampaignState } from '../../../src/shared/campaign';
import type { FactionCode } from '../../../src/shared/hexmap';
import { SIM } from '../../../src/sim';
import { row, small } from '../world';

export interface Men { readonly t: string; readonly men: number; readonly kit?: Kit }
export type Army = readonly Men[];
/** `a` attacks `d`. */
export interface Case { readonly id: string; readonly kind: string; readonly how: Circumstance; readonly a: Army; readonly d: Army; readonly seed: number; /** At a gate that is shut, what the attacker breaks it with (sieges.ts here). */ readonly shut?: Shut; /** How strong that gate is, else what the campaign gives it. */ readonly gate?: number }
/** How it ended: for each side and unit the killed `k` and the fled `f`. A battle nobody has won after an hour is not `over`. */
export interface Fought extends Case { readonly winner: 0 | 1 | -1; readonly over: boolean; readonly t: number; readonly k: readonly (readonly number[])[]; readonly f: readonly (readonly number[])[] }

const T = TYPES as Readonly<Record<string, UnitType>>, LIMIT = 3600, SOME: readonly FactionCode[] = ['valley', 'basin', 'southland', 'cascadia'];
export const clsOf = (u: Men): UnitType['cls'] => T[u.t]!.cls;
export const typeIn = (t: string): UnitType => T[t]!;
export const count = (us: Army): number => us.reduce((n, u) => n + u.men, 0);
const worth = (us: Army): number => us.reduce((n, u) => n + u.men * T[u.t]!.val, 0);
const isCap = (u: Men): boolean => clsOf(u) === 'cap', full = (t: string): Men => ({ t, men: T[t]!.men });

// ---- Armies ----
const types = (f: FactionCode): string[] => START_LIST[f].units.map(u => u.t), roster = (f: FactionCode): string[] => [...new Set(types(f))].filter(t => T[t]!.cls !== 'cap');
const guard = (f: FactionCode): string => types(f).find(t => T[t]!.cls === 'cap')!;
const main = (f: FactionCode): Men[] => { const us = types(f).map(full); return [...us.filter(isCap), ...us.filter(u => !isCap(u))]; };
const second = (f: FactionCode): Men[] => { const left = types(f); return SECOND_ARMY.flatMap(k => { const i = left.findIndex(t => T[t]!.cls === k); return i < 0 ? [] : [full(left.splice(i, 1)[0]!)]; }); };
const garrison = (f: FactionCode, n: number): Men[] => GARRISON_KINDS.slice(0, n).map(k => full(types(f).find(t => T[t]!.cls === k)!));
const cut = (us: Army, percent: number): Men[] => us.map(u => ({ t: u.t, men: Math.max(1, Math.round((u.men * percent) / 100)) }));

class Dice {
  constructor(private s: number) { this.s = s >>> 0; for (let i = 0; i < 3; i++) this.next(); }
  next(): number { const r = roll(this.s); this.s = r.rng; return r.value / 4294967296; }
  int(a: number, b: number): number { return a + Math.floor(this.next() * (b - a + 1)); }
  of<X>(l: readonly X[]): X { return l[this.int(0, l.length - 1)]!; }
}
/** An army the player could raise: any units of the faction, some kinds more than others. */
function mixed(f: FactionCode, r: Dice, n: number, general: boolean): Men[] {
  const ts = roster(f), w = ts.map(() => { const x = r.next(); return 0.1 + x * x; }), all = w.reduce((a, b) => a + b, 0), out = general ? [full(guard(f))] : [];
  while (out.length < n) { let x = r.next() * all, i = 0; while (i < ts.length - 1 && (x -= w[i]!) > 0) i++; out.push(full(ts[i]!)); }
  return out;
}
/** Worn down to about `to` men: some units are gone, and the others have each lost a share of their own. */
function worn(us: Men[], to: number, r: Dice): Men[] {
  if (count(us) <= to) return us;
  let out = us;
  while (r.next() < 0.5 && out.length > 2 && count(out) > to * 1.3) { const i = r.int(0, out.length - 1); out = out.filter((_, j) => j !== i); }
  let w = out.map(() => 0.5 + r.next());
  for (let k = 0; k < 6; k++) { const g = to / out.reduce((n, u, i) => n + u.men * Math.min(1, w[i]!), 0); if (Math.abs(g - 1) < 0.01) break; w = w.map(x => x * g); }
  return out.map((u, i) => ({ t: u.t, men: Math.max(1, Math.round(u.men * Math.min(1, w[i]!))) }));
}

// ---- The sets ----
/** Nobody attacks an enemy three times his size, and in the open whoever is so much smaller runs. */
const meets = (c: Case): boolean => count(c.d) < 3 * count(c.a) && (c.how !== 'open' || count(c.a) <= 3.6 * count(c.d));

/** Battle `i` of those the numbers are read off: starting armies, second armies, garrisons and mixed ones, most of them worn, most of them close. */
function drawn(i: number): Case {
  const r = new Dice(i * 7919 + 7), fa = r.of(SOME), fd = r.of(SOME), x = r.next(), how = x < 0.45 ? 'open' : x < 0.65 ? 'stand' : 'gate';
  const make = (f: FactionCode, inside: boolean): [string, Men[]] => {
    const y = r.next();
    if (inside && y < 0.3) return ['garrison', garrison(f, r.int(1, 4))];
    if (y < 0.4) return ['main', main(f)];
    if (y < 0.5) return ['second', second(f)];
    if (inside && y < 0.6) return ['main+garrison', [...main(f), ...garrison(f, r.int(1, 4))]];
    return ['mixed', mixed(f, r, r.int(3, r.next() < 0.25 ? ARMY_UNITS : 12), r.next() < 0.7)];
  };
  let [ka, a] = make(fa, false), [kd, d] = make(fd, how === 'gate');
  const middle = how === 'open' ? 0 : how === 'stand' ? 0.25 : 0.45, u = ((r.next() + r.next() + r.next()) / 3) * 2 - 1, ratio = Math.exp(Math.max(-1.05, Math.min(1.08, middle + u * 1.3)));
  if (r.next() < 0.7) { if (count(a) / count(d) > ratio) a = worn(a, Math.round(count(d) * ratio), r); else d = worn(d, Math.round(count(a) / ratio), r); }
  else { const share = 0.6 + 0.4 * r.next(); if (r.next() < 0.5) a = worn(a, Math.round(count(a) * share), r); else d = worn(d, Math.round(count(d) * share), r); }
  return { id: `r${i}`, kind: `${ka}>${kd}`, how, a, d, seed: (i * 2654435761 + 7) >>> 0 };
}

/** The battles a player meets most, by name. Never used for the numbers, only to compare. `group` is what they are added up by. */
const KNOWN = SOME.flatMap((f, i): { group: string; kind: string; how: Circumstance; a: Army; d: Army }[] => {
  const g = SOME[(i + 1) % 4]!, h = SOME[(i + 2) % 4]!, n = (x: FactionCode): string => FACTION_NAMES[x];
  const known = (group: string, a: string, x: FactionCode, d: string, how: Circumstance, mine: Army, his: Army) => ({ group, kind: `${n(f)} ${a} > ${n(x)} ${d}`, how, a: mine, d: his });
  return [
    ...SOME.filter(x => x !== f).map(x => known('two starting armies, open', 'main', x, 'main', 'open', main(f), main(x))),
    known('two starting armies, stand', 'main', g, 'main, stand', 'stand', main(f), main(g)),
    known('starting army against 70% of one, stand', 'main', g, 'main at 70%, stand', 'stand', main(f), cut(main(g), 70)),
    known('starting army against 70% of one, gate', 'main', h, 'main at 70%, gate', 'gate', main(f), cut(main(h), 70)),
    known('starting army against 50% of one, gate', 'main', h, 'main at 50%, gate', 'gate', main(f), cut(main(h), 50)),
    known('starting army against second army and garrison, gate', 'main', g, 'second and garrison of 2, gate', 'gate', main(f), [...second(g), ...garrison(g, 2)]),
    known('second army against a garrison of 2, gate', 'second', h, 'garrison of 2, gate', 'gate', second(f), garrison(h, 2)),
    known('70% of a starting army against a whole one, open', 'main at 70%', h, 'main', 'open', cut(main(f), 70), main(h)),
    known('starting army against second army, open', 'main', h, 'second', 'open', main(f), second(h)),
    known('two second armies, open', 'second', g, 'second', 'open', second(f), second(g)),
  ];
});
export const groupOf = new Map(KNOWN.map(k => [k.kind, k.group]));
const named = (i: number): Case => { const k = KNOWN[i % KNOWN.length]!, s = Math.floor(i / KNOWN.length) + 1; return { id: `${k.kind}#${s}`, kind: k.kind, how: k.how, a: k.a, d: k.d, seed: (s * 40503 + 77 * (i + 1)) >>> 0 }; };

/** Lopsided armies, one or two kinds of unit, as somebody might mass them. The first 400 are for one number, how little an army of nothing but shooters is worth. Up to 4.5 times the other's worth. */
function lopsided(i: number): Case {
  const r = new Dice(i * 104729 + 11), fa = r.of(SOME), fd = r.of(SOME), ts = roster(fa), x = r.of(ts), y = r.next() < 0.5 ? x : r.of(ts), n = r.int(3, 14);
  let odd = Array.from({ length: n }, (_, k) => full(k % 2 ? y : x));
  if (r.next() < 0.5) odd = [full(guard(fa)), ...odd];
  const k = r.next();
  let foe = k < 0.4 ? main(fd) : k < 0.6 ? second(fd) : mixed(fd, r, r.int(3, 10), r.next() < 0.7);
  const ratio = Math.exp(r.next() * 1.5) * (i % 4 === 0 ? 1 / 1.6 : 1);
  if (worth(odd) / worth(foe) > ratio) odd = worn(odd, Math.max(20, Math.round((count(odd) * ratio * worth(foe)) / worth(odd))), r); else foe = worn(foe, Math.max(20, Math.round((count(foe) * worth(odd)) / worth(foe) / ratio)), r);
  const swap = r.next() < 0.35, how = r.of(['open', 'stand', 'gate'] as const), [a, d] = swap ? [foe, odd] : [odd, foe];
  return { id: `o${i}`, kind: `${swap ? 'x>odd' : 'odd>x'} ${x}+${y}`, how, a, d, seed: (i * 2246822519 + 5) >>> 0 };
}
/** Drawn like the first set, but other battles, and never used for the numbers. */
const again = (i: number): Case => ({ ...drawn(i + 100_000), id: `b${i}` });
export const SETS = { drawn, named, lopsided, again };
/** Small armies: 2 to 6 units a side, two in three with whole units. They take a few seconds each. Whoever fits numbers to them has to leave out the named pairs, which can come up by chance. */
export function little(i: number): Case {
  const r = new Dice(i * 15485863 + 77), fa = r.of(SOME), fd = r.of(SOME), x = r.next(), how = x < 0.5 ? 'open' : x < 0.6 ? 'stand' : 'gate';
  const make = (f: FactionCode): Men[] => { const us = mixed(f, r, r.int(2, 6), r.next() < 0.3); return r.next() < 0.35 ? worn(us, Math.round(count(us) * (0.4 + 0.5 * r.next())), r) : us; };
  return { id: `s${i}`, kind: `${fa}>${fd}`, how, a: make(fa), d: make(fd), seed: (i * 2654435761 + 13) >>> 0 };
}
/** The first `n` of a set, and `n` for each kind of the named ones, without those that would not be fought. */
export const cases = (set: keyof typeof SETS, n: number): Case[] => Array.from({ length: set === 'named' ? n * KNOWN.length : n }, (_, i) => SETS[set](i)).filter(c => count(c.a) > 0 && count(c.d) > 0 && meets(c));

// ---- Fighting one ----
const HOOD = 'capital:r-Hood';
export const api = createCampaign(small({ hexes: row(60), seats: { valley: '59,0', basin: '0,0', cascadia: '40,0' }, more: [{ name: 'Hood', faction: 'cascadia', hex: '8,0', hexes: ['7,0', '9,0', '10,0'] }] }));
const fresh = api.newGame({ seed: 1, faction: 'basin' });
/** The campaign at the moment these two have met. */
export function met(c: Case): CampaignState {
  let id = 1000;
  const gate = c.how === 'gate', at = gate ? '8,0' : '20,0', units = (us: Army) => us.map(u => { id++; return { id, t: u.t, name: isCap(u) ? `General ${id}` : `Unit ${id}`, men: u.men, ...(u.kit && { kit: u.kit }) }; });
  const armies = [{ id: 1, faction: 'basin' as const, name: '', hex: gate ? '7,0' : '19,0', left: 0, units: units(c.a) }, { id: 2, faction: 'cascadia' as const, name: '', hex: at, left: 0, units: units(c.d), ...(c.how === 'stand' && { stand: true }) }];
  return api.open!({ ...fresh, armies, garrisons: {}, nextId: 5000, battle: { attacker: 1, defender: 2, hex: at, seed: c.seed, ...(gate && { place: HOOD }), ...(c.shut && { siege: { gate: c.gate ?? SIEGE.gate, ...(c.shut !== 'axes' && { [c.shut]: true }) } }) } });
}
/** `ground`: real ground to fight it on, else the open field. */
export function fight(c: Case, ground?: Ground): Fought {
  const s = met(c), walls = api.battleWalls(s);
  SIM.init({ seed: c.seed, armies: api.battleArmies(s)!, ...(walls.length && { walls }), ...(s.battle!.siege && { siege: s.battle!.siege }), ...(ground && { ground }) });
  SIM.setAI(0, true); SIM.setAI(1, true); SIM.start();
  while (!SIM.S.over && SIM.S.t < LIMIT) SIM.step();
  const { over } = SIM.S, winner = over ? SIM.S.winner : -1, { units } = resultOf(SIM.S.units, winner);
  return { ...c, winner, over, t: Math.round(SIM.S.t), k: units.map(us => us.map(u => u.killed)), f: units.map(us => us.map(u => u.fled)) };
}
