// The generals of a grand battle (#369): a side with `ArmySpec.commands` fights as several armies, and each of them has a general
// who carries out one broad order. Owned by the Sim agent. The rules for units and men are in battle.ts; this file only tells units
// where to go and whom to attack, with the same orders a player gives. A battle without `commands` never gets past the first line of `step`.
//
// A general thinks once a second, each at another tick. Nothing here draws a random number.
import type { ArmyOrder, ArmyReport, ArmyState, CommandSpec, CommandView, OrderPreview, Side, UnitType } from '../shared/battle';
import { PI, atan2, cos, hypot, sin } from './dmath';
import { overWater, steepAt, type Land } from './ground';
import { WALL_CLEAR, clip, open, type Nav } from './walls';

/** Lines of foot stand this far behind each other, skirmishers this far ahead of the first and archers as far behind the last, and the general behind the first (metres). */
export const LINE_DEEP = 30, SKIRM_AHEAD = 28, GUARD_BACK = 45;
/** An enemy this near to its foot stops an army on its way: it fights him. Once nobody is within MEET_OVER for MEET_CALM seconds it goes on (metres). */
export const MEET = 65, MEET_OVER = 95, MEET_CALM = 4;
/** An army that attacks stops this far from him (metres) and lets its javelins and bows work for at most VOLLEYS seconds. Then the whole line goes. */
export const STANDOFF = 78, VOLLEYS = 12;
/** An army that holds its ground goes for an enemy this near to a unit's place, and lets go of him further away than HOLD_LEASH. Its second line looks HOLD_BACK metres round for an enemy nobody fights. */
export const HOLD_REACH = 35, HOLD_LEASH = 55, HOLD_BACK = 110;
/** An army that supports another stands with its middle this far behind the middle of the other (metres). */
export const SUPPORT_BACK = 95;
/** `done`: this share of the foot is within DONE_NEAR metres of its place, and no enemy is within DONE_CLEAR metres, for DONE_TIME seconds. */
export const DONE_SHARE = 0.6, DONE_NEAR = 15, DONE_CLEAR = 75, DONE_TIME = 5;
/** States by the strength of the army and its friends in a fight against that of the enemies in it: losing under LOSE, help under HELP or with this share of its units wavering, winning over WIN; each lasts STATE_TIME seconds before he believes it. */
export const LOSE = 0.8, HELP = 0.65, HELP_WAVER = 1 / 3, WIN = 1.4, STATE_TIME = 10;
/** An army with less than this share of its men on their feet and fighting is broken. */
export const BROKEN = 0.25;
/** A broken army whose men rally counts again once this share of them stands. */
export const RALLIED = 0.4;
/** A general speaks at most every SAY_GAP seconds; only a cry for help, a broken army and a retreat of his own break in. The same cry waits SAY_AGAIN seconds. What he could not say for SAY_OLD seconds he does not say any more. */
export const SAY_GAP = 15, SAY_AGAIN = 60, SAY_OLD = 30;
/** The way of an army is looked up on squares of this size (metres). It costs more near the enemy, and through an army of its own side. */
const SQUARE = 20;

type Order = { kind: string; target?: Troop; x?: number; z?: number; auto?: boolean; maxSp?: number; disengage?: number; cavRide?: boolean };
interface Man { alive: boolean; x: number; z: number; ammo: number }
/** A unit as battle.ts keeps it: the fields read or set here. */
interface Troop {
  id: number; side: Side; host: number; army?: number; inHand?: boolean; T: UnitType; K: { val: number }; F: { run: boolean; speed: number };
  state: string; mlabel: string; morale: number; n: number; start: number; mx: number; mz: number; cx: number; cz: number; a: number; ta: number;
  homeX: number; homeZ: number; order: Order; engaged: boolean; moving: boolean; running: boolean; runToggle: boolean; fire: number; meleeT: number; waverT: number; told: number; halted: boolean;
  form: string; loose: boolean; guard: boolean; skirmish: boolean; fireAtWill: boolean; fireTarget: Troop | null; lastContact: number;
  post: { x: number; z: number; fa: number; slack: number } | null; soldiers: Man[];
}
interface Mind { engage: boolean; engageT: number; hold?: boolean; eager?: boolean; wing?: ((u: Troop) => void) | null }
/** Whose banner a unit follows: a side's, or that of one of its armies. */
interface Host { side: Side; army: number; spec: CommandSpec | null }
interface State {
  t: number; tick: number; started: boolean; over: boolean; units: Troop[]; armies: readonly { commands?: readonly CommandSpec[]; stand?: boolean }[]; hosts: Host[];
  ai: Mind[]; aiSides: boolean[]; captain: (Troop | null)[]; capDead: boolean[]; rallyCd: number[]; bannerT: number[]; bannerX: number[]; bannerZ: number[];
  commands: [CommandView[], CommandView[]]; reports: ArmyReport[]; generals: Army[]; nav: Nav | null; land: Land | null; zones: { x1: number; z1: number; x2: number; z2: number }[];
}
/** What battle.ts lends to the generals. */
interface Engine {
  readonly S: State; readonly HALF: number;
  H(x: number, z: number): number;
  moveTo(u: Troop, x: number, z: number, fa: number | undefined, run: boolean, extra?: object): void;
  halt(u: Troop): void; orderAttack(us: Troop[], f: Troop): void; orderPlace(u: Troop, x: number, z: number): void;
  applyLoose(u: Troop, form: string, loose: boolean): void;
  unitAmmo(u: Troop): number; unitWidth(u: Troop): number; halfDepth(u: Troop): number; nearestOf(u: Troop, x: number, z: number): Man | null; meleeFoe(u: Troop): Troop | null;
  kiting(u: Troop): boolean; fighting(u: Troop): boolean; formUp(u: Troop, foes: Troop[]): void; evade(u: Troop, toFriends: boolean): void;
  cavThink(u: Troop, me: Troop[], foes: Troop[], A: Mind): void; cavRideClear(u: Troop, ox: number, oz: number, dx: number, dz: number, dist: number): void;
  rally(host: number): number; bannerHolder(host: number): Man | null; command(host: number): number[];
  facingDot(f: Troop, x: number, z: number): number; rangeTo(u: Troop, f: Troop): number;
}

interface Spot { x: number; z: number; a: number }
/** What he means to do: where the army will stand, the stops on the way, and in how narrow a column. */
interface Plan extends Spot { path: [number, number][]; narrow: boolean; refused?: 'closed' | 'broken' | 'itself' }
/** One army and what its general has in mind. */
interface Army {
  slot: number; side: Side; i: number; units: Troop[]; start: number;
  /** Its foot in lines, the first line first, each from left to right; and how many stood side by side at the start, how far apart. */
  lines: Troop[][]; across: number; pitch: number; lat: Map<Troop, number>; key: string;
  order: ArmyOrder; given: boolean; since: number; plan: Plan | null; leg: number; planT: number;
  /** Fighting now, since when, and when an enemy was last near. */
  hot: boolean; hotT: number; calm: number; volleyT: number; charge: boolean; standT: number;
  x: number; z: number; a: number; men: number;
  /** The places units were last sent to. */
  sent: Map<Troop, Spot>;
  state: ArmyState; mood: ArmyState; moodT: number; balance: number; foe: number | null; eta: number | null; helper: number | null;
  wants: { kind: ArmyReport['kind']; other?: number; t: number }[]; said: Map<string, number>; saidT: number; placed: boolean;
  view: Writable<CommandView>;
}
type Writable<T> = { -readonly [K in keyof T]: T[K] };

const angDiff = (a: number, b: number): number => { let d = b - a; while (d > PI) d -= 2 * PI; while (d < -PI) d += 2 * PI; return d; };
const LOUD: readonly string[] = ['broken', 'help', 'fellBack'];
/** What is said first when there are several things to say. */
const FIRST: readonly string[] = ['broken', 'help', 'fellBack', 'cannot', 'relieves', 'done', 'met', 'losing', 'winning', 'asksBack', 'inPlace'];

export function makeGenerals(E: Engine) {
  const ready = (u: Troop): boolean => u.state === 'ready';
  const dist = (a: Troop, b: Troop): number => hypot(a.mx - b.mx, a.mz - b.mz);
  const melee = (u: Troop): boolean => !(u.T.mis && E.unitAmmo(u) > 0);
  const worth = (us: readonly Troop[]): number => us.reduce((s, u) => s + u.n * u.K.val * (u.waverT > 0 ? 0.6 : 1), 0);
  const inside = (v: number): number => Math.max(-E.HALF + 30, Math.min(E.HALF - 30, v));
  const middle = (us: readonly Troop[]): [number, number] | null => { let x = 0, z = 0, n = 0; for (const u of us) { x += u.mx * u.n; z += u.mz * u.n; n += u.n; } return n ? [x / n, z / n] : null; };
  const footOf = (us: readonly Troop[]): readonly Troop[] => { const f = us.filter(u => u.T.cls === 'inf'); return f.length ? f : us; };

  // ---------- who belongs to whom ----------
  /** Before the units are made: a banner for each side, or for each army of a side with `commands`. The first army of a side has the side's own place in the lists. */
  function hosts(): void {
    const S = E.S;
    S.hosts = [{ side: 0, army: 0, spec: null }, { side: 1, army: 0, spec: null }]; S.commands = [[], []]; S.reports = []; S.generals = [];
    S.armies.forEach((A, sd) => A.commands?.forEach((spec, i) => {
      const k = i ? S.hosts.length : sd; S.hosts[k] = { side: sd as Side, army: i, spec };
      if (i) { S.captain[k] = null; S.capDead[k] = false; S.rallyCd[k] = S.bannerT[k] = S.bannerX[k] = S.bannerZ[k] = 0; S.ai[k] = { engage: false, engageT: 0 }; }
    }));
  }
  /** The host of the unit in place `i` of a side's list. One that no army claims goes with the first. */
  function hostOf(side: number, i: number): number {
    const S = E.S, k = S.hosts.findIndex(h => h.side === side && !!h.spec && h.spec.units.includes(i));
    return k < 0 ? side : k;
  }
  /** After the units are made: the armies, how they stand, and their first orders. */
  function setup(): void {
    const S = E.S;
    S.hosts.forEach((h, slot) => {
      if (!h.spec) return;
      const units = S.units.filter(u => u.host === slot), a = h.side ? PI : 0;
      for (const u of units) { u.army = h.army; u.inHand = false; }
      const C: Army = { slot, side: h.side, i: h.army, units, start: units.reduce((n, u) => n + u.start, 0), lines: [], across: 1, pitch: 0, lat: new Map(), key: '',
        order: { kind: 'hold', x: 0, z: 0 }, given: false, since: 0, plan: null, leg: 0, planT: -99, hot: false, hotT: 0, calm: 0, volleyT: 0, charge: false, standT: 0, x: 0, z: 0, a, men: 0,
        sent: new Map(), state: 'waiting', mood: 'even', moodT: 0, balance: 0.5, foe: null, eta: null, helper: null, wants: [], said: new Map(), saidT: -99, placed: false,
        view: { general: h.spec.general, units: units.map(u => u.id), order: { kind: 'hold', x: 0, z: 0 }, state: 'waiting', men: 0, start: 0, x: 0, z: 0, facing: a, balance: 0.5, foe: null, eta: null, helper: null } };
      const m = middle(units.filter(ready)) ?? [0, 0]; [C.x, C.z] = m;
      S.generals.push(C); drawUp(C); S.commands[h.side][h.army] = C.view;
    });
    for (const C of S.generals) { const first = S.hosts[C.slot]!.spec!.first; if (first) { C.order = { ...first }; C.given = true; } }
    firstOrders();
  }
  /** Until somebody has told him otherwise: he supports the friend he stands behind, else he attacks the enemy opposite. */
  function firstOrders(): void {
    for (const C of E.S.generals) {
      if (!C.given) {
        const fx = sin(C.a), fz = cos(C.a), ahead = E.S.generals.find(o => o !== C && o.side === C.side && (o.x - C.x) * fx + (o.z - C.z) * fz > 60 && Math.abs((o.x - C.x) * fz - (o.z - C.z) * fx) < 80);
        const foe = foeArmies(C.side).reduce((b, us, i) => { const m = middle(us); if (!m) return b; const d = hypot(m[0] - C.x, m[1] - C.z); return d < b[1] ? [i, d] as [number, number] : b; }, [0, 1e9] as [number, number]);
        C.order = ahead ? { kind: 'support', friend: ahead.i } : { kind: 'attack', foe: foe[0] };
      }
      C.state = 'waiting'; show(C);
    }
  }
  /** The enemy's armies as lists of units that still fight. An enemy without `commands` is one army. */
  function foeArmies(side: Side): Troop[][] {
    const S = E.S, out: Troop[][] = S.hosts.filter(h => h.side !== side).map(() => []);
    for (const u of S.units) if (u.side !== side && ready(u)) out[u.army ?? 0]!.push(u);
    return out;
  }
  const general = (side: number, army: number): Army | undefined => E.S.generals.find(C => C.side === side && C.i === army);
  const led = (C: Army): Troop[] => C.units.filter(u => ready(u) && !u.inHand);

  // ---------- battle order ----------
  /** Read the lines the army stands in from where its foot started. */
  function drawUp(C: Army): void {
    const fx = sin(C.a), fz = cos(C.a), foot = C.units.filter(u => u.T.cls === 'inf' && ready(u)), ahead = (u: Troop): number => u.mx * fx + u.mz * fz, side = (u: Troop): number => u.mx * fz - u.mz * fx;
    C.lines = []; C.lat.clear();
    for (const u of [...foot].sort((a, b) => ahead(b) - ahead(a) || a.id - b.id)) { const row = C.lines[C.lines.length - 1]; if (row && ahead(row[0]!) - ahead(u) < 12) row.push(u); else C.lines.push([u]); }
    for (const u of C.units) C.lat.set(u, side(u) - (C.x * fz - C.z * fx));
    C.across = Math.max(1, ...C.lines.map(l => l.length));
    let w = 0, gap = 0, k = 0;
    for (const l of C.lines) { l.sort((a, b) => C.lat.get(a)! - C.lat.get(b)!); for (let i = 1; i < l.length; i++) { gap += C.lat.get(l[i]!)! - C.lat.get(l[i - 1]!)!; k++; } }
    for (const u of foot) w += E.unitWidth(u) / foot.length;
    C.pitch = Math.max(5, Math.min(30, k ? gap / k - w : 6));
  }
  /** Units lost, given back or taken in hand: the lines close up from behind. Not while they fight. */
  function closeUp(C: Army, us: readonly Troop[]): void {
    const key = us.map(u => u.id).join(); if (key === C.key) return;
    C.key = key;
    C.lines = C.lines.map(l => l.filter(u => us.includes(u))); if (!C.lines.length) C.lines.push([]);
    for (const u of us) if (u.T.cls === 'inf' && !C.lines.some(l => l.includes(u))) { C.lat.set(u, (u.mx - C.x) * cos(C.a) - (u.mz - C.z) * sin(C.a)); C.lines[C.lines.length - 1]!.push(u); }
    if (C.hot) { C.lines = C.lines.filter((l, i) => !i || l.length); return; }
    fill(C);
  }
  /** Each line as full as it was at the start, from the one behind it. */
  function fill(C: Army): void {
    for (let i = 0; i < C.lines.length; i++) for (let j = i + 1; j < C.lines.length && C.lines[i]!.length < C.across;) {
      const l = C.lines[i]!, from = C.lines[j]!; if (!from.length) { j++; continue; }
      const mid = l.length ? l.reduce((s, u) => s + C.lat.get(u)!, 0) / l.length : 0;
      const u = from.reduce((a, b) => (Math.abs(C.lat.get(b)! - mid) > Math.abs(C.lat.get(a)! - mid) ? b : a)); // the ends are where a gap hurts
      from.splice(from.indexOf(u), 1); l.push(u);
    }
    C.lines = C.lines.filter((l, i) => !i || l.length);
    for (const l of C.lines) l.sort((a, b) => C.lat.get(a)! - C.lat.get(b)! || a.id - b.id);
  }
  /** Where each unit stands in battle order: metres to the right of the middle of the army and ahead of it. `narrow`: in a column, for a long way round. */
  function places(C: Army, us: readonly Troop[], narrow = false): Map<Troop, [number, number]> {
    const out = new Map<Troop, [number, number]>(), gap = narrow ? 5 : C.pitch, lat = (u: Troop): number => C.lat.get(u) ?? 0;
    let lines = C.lines.map(l => l.filter(u => us.includes(u))).filter(l => l.length);
    if (narrow && C.across > 3) { const all = lines.flat(); lines = []; while (all.length) lines.push(all.splice(0, 3).sort((a, b) => lat(a) - lat(b))); }
    let wide = 0;
    const row = (list: readonly Troop[], f: number, g: number): void => {
      const w = list.reduce((s, u) => s + E.unitWidth(u), 0) + g * (list.length - 1); let c = -w / 2;
      for (const u of list) { const k = E.unitWidth(u); out.set(u, [c + k / 2, f]); c += k + g; }
    };
    lines.forEach((l, i) => { row(l, -i * LINE_DEEP, gap); wide = Math.max(wide, l.reduce((s, u) => s + E.unitWidth(u) + gap, -gap)); });
    const of = (c: string): Troop[] => us.filter(u => u.T.cls === c).sort((a, b) => lat(a) - lat(b) || a.id - b.id);
    const spread = (list: Troop[], f: number, deep: number): void => { // as many in a row as the foot is wide
      const w = list.length ? Math.max(...list.map(E.unitWidth)) + 6 : 1, per = Math.max(1, Math.floor((Math.max(wide, 60) + 6) / w));
      for (let i = 0; list.length; i++) { const r = list.splice(0, per); row(r, f + i * deep, Math.max(6, Math.min(gap, (wide - r.reduce((s, u) => s + E.unitWidth(u), 0)) / r.length))); }
    };
    spread(of('skirm'), SKIRM_AHEAD, 18); spread(of('archer'), -Math.max(1, lines.length) * LINE_DEEP, -18);
    const horse = of('cav'), left = horse.splice(0, horse.length >> 1);
    left.reverse().forEach((u, i) => out.set(u, [-(wide / 2 + 14 + E.unitWidth(u) / 2), -8 - i * 40])); horse.reverse().forEach((u, i) => out.set(u, [wide / 2 + 14 + E.unitWidth(u) / 2, -8 - i * 40]));
    of('cap').forEach((u, i) => out.set(u, [i * 25, lines.length > 1 ? -GUARD_BACK : -GUARD_BACK + 5]));
    let x = 0, z = 0, n = 0; for (const [u, p] of out) { x += p[0] * u.n; z += p[1] * u.n; n += u.n; }
    if (n) for (const p of out.values()) { p[0] -= x / n; p[1] -= z / n; }
    return out;
  }
  const at = (p: readonly [number, number], g: Spot): Spot => ({ x: g.x + p[0] * cos(g.a) + p[1] * sin(g.a), z: g.z - p[0] * sin(g.a) + p[1] * cos(g.a), a: g.a });
  /** Send u to a place, unless it is there or on its way there already. */
  function go(C: Army, u: Troop, p: Spot, speed?: number, run = false): void {
    const was = C.sent.get(u), o = u.order, near = !!was && hypot(was.x - p.x, was.z - p.z) < 4;
    if (near && o.kind === 'move' && !o.auto && !o.cavRide) { o.maxSp = speed; u.running = run && u.F.run; if (Math.abs(angDiff(was!.a, p.a)) > 0.1) { was!.a = p.a; u.ta = p.a; } return; }
    if (o.kind === 'hold' && (hypot(u.mx - p.x, u.mz - p.z) < 4 || (near && hypot(u.mx - was!.x, u.mz - was!.z) < 14))) { if (!u.fireTarget && !u.engaged) u.ta = p.a; return; }
    let { x, z } = p;
    if (E.S.nav) { clip(E.S.nav, C.plan ? inside(C.plan.x) : C.x, C.plan ? inside(C.plan.z) : C.z, inside(x), inside(z), WALL_CLEAR + 3); x = E.S.nav.x; z = E.S.nav.z; } // on the same side of a wall as the middle of the army
    C.sent.set(u, { ...p }); E.moveTo(u, x, z, p.a, run, { maxSp: speed });
  }
  /** The pace of the whole army: that of its slowest unit. */
  const pace = (us: readonly Troop[]): number => us.reduce((s, u) => Math.min(s, u.T.walk * u.F.speed), 9);
  /** All of them walk to their places round `g` together. Those who are behind walk at their own pace, or run. */
  function walkTo(C: Army, us: readonly Troop[], g: Spot, narrow: boolean): void {
    const P = places(C, us, narrow), to = new Map([...P].map(([u, p]) => [u, at(p, g)])), far = (u: Troop): number => hypot(to.get(u)!.x - u.mx, to.get(u)!.z - u.mz);
    const all = [...to.keys()].map(far).sort((a, b) => a - b), mid = all[all.length >> 1] ?? 0, sp = pace(us);
    for (const [u, p] of to) {
      if (u.engaged || (u.T.cls === 'cav' || u.T.cls === 'cap') || (u.order.kind === 'move' && u.order.auto)) continue;
      const late = far(u) - mid; u.post = null; u.guard = false; go(C, u, p, late > 15 ? undefined : sp, late > 40);
    }
    horse(C, us, to, sp);
  }

  // ---------- the way there ----------
  const along = (p: readonly (readonly [number, number])[]): number => p.reduce((d, q, i) => (i ? d + hypot(q[0] - p[i - 1]![0], q[1] - p[i - 1]![1]) : 0), 0);
  /**
   * The way of an army from a to b: straight if nothing is in the way, else round steep ground, round the armies of its own side and as far from the enemy as pays.
   * `fear`: how far it wants to stay from which enemies (metres). A* search over squares: it tries the squares that look nearest to the goal first. Null when there is no way.
   */
  function way(C: Army, ax: number, az: number, bx: number, bz: number, fear: (f: Troop) => number, bar?: (x: number, z: number) => boolean): [number, number][] | null {
    const S = E.S, L = S.land, n = Math.ceil(2 * E.HALF / SQUARE), half = E.HALF, cost = new Float64Array(n * n), mid = (i: number): number => (i + 0.5) * SQUARE - half;
    if (S.nav) return [[ax, az], [bx, bz]]; // with walls each unit finds its own way through the gates (battle.ts)
    const stamp = (x: number, z: number, r: number, most: number): void => {
      if (r <= 0) return;
      for (let j = Math.max(0, Math.floor((z - r + half) / SQUARE)); j <= Math.min(n - 1, Math.floor((z + r + half) / SQUARE)); j++) for (let i = Math.max(0, Math.floor((x - r + half) / SQUARE)); i <= Math.min(n - 1, Math.floor((x + r + half) / SQUARE)); i++) {
        const d = hypot(mid(i) - x, mid(j) - z), k = j * n + i; if (d < r) cost[k] = Math.max(cost[k]!, most * (1 - d / r));
      }
    };
    for (const u of S.units) {
      if (!ready(u) || u.host === C.slot) continue;
      if (u.side !== C.side) stamp(u.mx, u.mz, fear(u), 12); else if (hypot(u.mx - bx, u.mz - bz) > 50) stamp(u.mx, u.mz, 50, 5);
    }
    const shut = (k: number): boolean => { const x = mid(k % n), z = mid((k - k % n) / n); return (!!L && steepAt(L, x, z)) || (!!bar && bar(x, z)); };
    const cell = (x: number, z: number): number => Math.max(0, Math.min(n - 1, Math.floor((z + half) / SQUARE))) * n + Math.max(0, Math.min(n - 1, Math.floor((x + half) / SQUARE)));
    /** What a metre costs here. */
    const price = (k: number, up: number): number => 1 + cost[k]! + (L ? 4 * Math.max(0, up) + (L.wet && overWater(L, mid(k % n), mid((k - k % n) / n), mid(k % n), mid((k - k % n) / n), 1) ? 1.5 : 0) : 0);
    const line = (x: number, z: number, tx: number, tz: number): number => { // the straight way, or more than anything when it is shut
      const d = hypot(tx - x, tz - z), m = Math.max(1, Math.ceil(d / 10)); let c = 0;
      for (let i = 1; i <= m; i++) { const px = x + (tx - x) * i / m, pz = z + (tz - z) * i / m, k = cell(px, pz); if (i < m && shut(k)) return 1e12; c += d / m * price(k, L ? (E.H(px, pz) - E.H(px - (tx - x) / m, pz - (tz - z) / m)) / (d / m || 1) : 0); }
      return c;
    };
    const a = cell(ax, az), b = cell(bx, bz), g = new Float64Array(n * n).fill(1e12), from = new Int32Array(n * n).fill(-1), done = new Uint8Array(n * n), straight = line(ax, az, bx, bz);
    if (straight < hypot(bx - ax, bz - az) * 1.05) return [[ax, az], [bx, bz]];
    const heap: number[] = [], key: number[] = [], bi = b % n, bj = (b - bi) / n;
    const push = (k: number, f: number): void => { let i = heap.length; while (i > 0) { const p = (i - 1) >> 1; if (key[p]! <= f) break; heap[i] = heap[p]!; key[i] = key[p]!; i = p; } heap[i] = k; key[i] = f; };
    const pop = (): number => {
      const top = heap[0]!, k = heap.pop()!, f = key.pop()!, m = heap.length;
      if (m) { let i = 0; for (;;) { let c = 2 * i + 1; if (c >= m) break; if (c + 1 < m && key[c + 1]! < key[c]!) c++; if (key[c]! >= f) break; heap[i] = heap[c]!; key[i] = key[c]!; i = c; } heap[i] = k; key[i] = f; }
      return top;
    };
    g[a] = 0; push(a, 0);
    while (heap.length) {
      const k = pop(); if (k === b) break; if (done[k]) continue; done[k] = 1;
      const i = k % n, j = (k - i) / n;
      for (let dj = -1; dj <= 1; dj++) for (let di = -1; di <= 1; di++) {
        const x = i + di, z = j + dj, o = z * n + x; if ((!di && !dj) || x < 0 || z < 0 || x >= n || z >= n || done[o] || (o !== b && shut(o)) || (di && dj && (shut(j * n + x) || shut(z * n + i)))) continue;
        const len = di && dj ? Math.SQRT2 * SQUARE : SQUARE, c = g[k]! + len * price(o, L ? (E.H(mid(x), mid(z)) - E.H(mid(i), mid(j))) / len : 0) + (x < 2 || z < 2 || x > n - 3 || z > n - 3 ? 3 : 0);
        if (c < g[o]!) { g[o] = c; from[o] = k; push(o, c + SQUARE * (Math.max(Math.abs(x - bi), Math.abs(z - bj)) + 0.41 * Math.min(Math.abs(x - bi), Math.abs(z - bj)))); }
      }
    }
    if (a !== b && from[b]! < 0) return null;
    const pts: [number, number][] = [[bx, bz]], sum: number[] = [g[b]!];
    for (let k = from[b]!; k >= 0 && k !== a; k = from[k]!) { pts.push([mid(k % n), mid((k - k % n) / n)]); sum.push(g[k]!); }
    pts.push([ax, az]); sum.push(0); pts.reverse(); sum.reverse();
    const out: [number, number][] = [pts[0]!]; // pull it straight where that costs no more
    for (let i = 0; i < pts.length - 1;) { let j = pts.length - 1; while (j > i + 1 && line(pts[i]![0], pts[i]![1], pts[j]![0], pts[j]![1]) > (sum[j]! - sum[i]!) * 1.03 + 4) j--; out.push(pts[j]!); i = j; }
    return out;
  }
  /** The middle of the enemy army whose middle is nearest to (x, z), that still fights. */
  function nearestArmy(side: Side, x: number, z: number): [number, number] | null {
    let b: [number, number] | null = null, bd = 1e9;
    for (const us of foeArmies(side)) { const m = middle(us); if (m) { const d = hypot(m[0] - x, m[1] - z); if (d < bd) { bd = d; b = m; } } }
    return b;
  }
  const towards = (C: Army, x: number, z: number): number => { const e = nearestArmy(C.side, x, z); return e && hypot(e[0] - x, e[1] - z) > 1 ? atan2(e[0] - x, e[1] - z) : C.a; };
  /** The best ground near (x, z) to stand on and face `a`: up to 40 m from it, where his line stands highest above what is in front of it. */
  function goodGround(C: Army, x: number, z: number, a: number): [number, number] {
    const fx = sin(a), fz = cos(a), L = E.S.land; let best: [number, number] = [x, z], bs = -1e9;
    for (const [i, j] of [[0, 0], [1, 0], [-1, 0], [0, 1], [0, -1], [2, 0], [-2, 0], [0, 2], [0, -2], [1, 1], [1, -1], [-1, 1], [-1, -1]] as const) {
      const px = x + i * SQUARE, pz = z + j * SQUARE; let sc = -0.03 * hypot(i, j) * SQUARE;
      if (px !== inside(px) || pz !== inside(pz) || (L && (steepAt(L, px, pz) || overWater(L, x, z, px, pz, 1))) || (E.S.nav && !open(E.S.nav, x, z, px, pz))) continue;
      for (const k of [-40, 0, 40]) sc += (E.H(px + fz * k, pz - fx * k) - E.H(px + fz * k + fx * 30, pz - fx * k + fz * 30)) / 3;
      if (sc > bs) { bs = sc; best = [px, pz]; }
    }
    return best;
  }
  /** How far ahead of the middle of the army its first line stands. */
  const lead = (C: Army, us: readonly Troop[]): number => { const P = places(C, us), u = C.lines[0]?.find(o => P.has(o)); return u ? P.get(u)![1] : 0; };
  /** What an order comes to. Reads the battle and changes nothing. */
  function planFor(C: Army, o: ArmyOrder): Plan {
    const no = (refused: 'closed' | 'broken' | 'itself'): Plan => ({ x: C.x, z: C.z, a: C.a, path: [], narrow: false, refused });
    if (C.state === 'broken') return no('broken');
    const to = (x: number, z: number, a: number, fear: (f: Troop) => number, narrow = false): Plan => { const path = way(C, C.x, C.z, x, z, fear); return path ? { x, z, a, path, narrow } : no('closed'); };
    if ('x' in o) {
      let x = inside(o.x), z = inside(o.z); const L = E.S.land;
      if (L && steepAt(L, x, z)) return no('closed');
      const a = towards(C, x, z);
      if (o.kind === 'hold') [x, z] = goodGround(C, x, z, a);
      return to(x, z, a, () => (o.kind === 'fallBack' ? 90 : 0));
    }
    if ('friend' in o) {
      const f = general(C.side, o.friend); if (!f || f === C) return no('itself');
      if (f.state === 'broken') return no('broken');
      return to(inside(f.x - sin(f.a) * SUPPORT_BACK), inside(f.z - cos(f.a) * SUPPORT_BACK), f.a, u => (u.T.mis ? 150 : 110));
    }
    const foes = foeArmies(C.side)[o.foe], m = foes && middle(footOf(foes)); if (!m) return no('broken');
    const d = hypot(m[0] - C.x, m[1] - C.z) || 1, ux = (m[0] - C.x) / d, uz = (m[1] - C.z) / d, us = led(C);
    // his front as seen from here
    const front = foes.reduce((b, f) => (E.kiting(f) ? b : Math.max(b, (m[0] - f.mx) * ux + (m[1] - f.mz) * uz)), 0), stop = Math.min(d, front + STANDOFF - 8 + lead(C, us));
    return to(m[0] - ux * stop, m[1] - uz * stop, atan2(ux, uz), f => (f.army ?? 0) === o.foe ? 0 : 100);
  }
  /** Seconds until he is there. */
  function etaOf(C: Army, p: Plan, from = 0): number {
    const pts = p.path.slice(from), d = along([[C.x, C.z], ...pts.slice(from ? 0 : 1)]), L = E.S.land; let climb = 0;
    if (L) for (let i = 1; i < p.path.length; i++) climb += Math.max(0, E.H(...p.path[i]!) - E.H(...p.path[i - 1]!));
    return Math.round((d + climb * 3.5) / Math.max(0.5, pace(led(C)) * 0.95) + (d > 10 ? 6 : 0));
  }

  // ---------- orders ----------
  function orderArmy(side: Side, army: number, order: ArmyOrder): void {
    const C = general(side, army); if (!C || !order || E.S.over) return;
    const plan = planFor(C, order);
    if (plan.refused) { say(C, 'cannot'); speak(C); return; }
    give(C, order, plan); C.given = true; show(C);
  }
  function give(C: Army, order: ArmyOrder, plan: Plan | null): void {
    C.order = { ...order }; C.since = E.S.t; C.plan = plan; C.leg = 1; C.planT = E.S.t; C.standT = 0; C.placed = false; C.charge = false; C.volleyT = 0; C.calm = 0;
    if (E.S.started) { C.state = C.hot ? C.state : 'marching'; C.eta = plan && !C.hot ? etaOf(C, plan) : null; }
    for (const u of led(C)) { u.guard = false; u.post = null; }
  }
  /** The order is carried out or has come to nothing, and he goes over to another by himself. He says so. */
  function goOver(C: Army, order: ArmyOrder, kind: 'done' | 'cannot'): void { say(C, kind); give(C, order, planFor(C, order)); }
  function previewArmy(side: Side, army: number, order: ArmyOrder): OrderPreview {
    const C = E.S && general(side, army); if (!C) return { eta: null, path: [], refused: 'broken' };
    const p = planFor(C, order); if (p.refused) return { eta: null, path: [], refused: p.refused };
    return { eta: etaOf(C, p), path: p.path };
  }
  function takeUnits(us: readonly Troop[]): void {
    for (const u of us) if (u && u.army !== undefined && !u.inHand) { u.inHand = true; u.told++; u.guard = false; u.post = null; }
  }
  function giveBack(us: readonly Troop[]): void {
    for (const u of us) if (u && u.inHand) {
      u.inHand = false; u.told++; u.halted = false; u.guard = u.runToggle = false; u.fireAtWill = true; u.skirmish = u.T.cls === 'skirm';
      E.S.generals[E.S.generals.findIndex(C => C.slot === u.host)]?.sent.delete(u);
    }
  }
  /** Before the start: the whole army as it stands. Where another army of its side stands there is no room, nor outside the zone. */
  function placeArmy(side: Side, army: number, x: number, z: number): void {
    const C = general(side, army), S = E.S; if (!C || S.started || !Number.isFinite(x) || !Number.isFinite(z)) return;
    const box = (us: readonly Troop[]): [number, number, number, number] => us.reduce((b, u) => { const w = E.unitWidth(u) / 2; return [Math.min(b[0], u.mx - w), Math.max(b[1], u.mx + w), Math.min(b[2], u.mz - 6), Math.max(b[3], u.mz + 6)]; }, [1e9, -1e9, 1e9, -1e9]);
    const us = C.units.filter(ready), Z = S.zones[side]!, mine = box(us), others = S.generals.filter(o => o !== C && o.side === side).map(o => box(o.units.filter(ready)));
    const fit = (lo: number, hi: number, a: number, b: number, d: number): number => (hi - lo > b - a ? (a + b - lo - hi) / 2 : Math.max(a - lo, Math.min(b - hi, d)));
    let best: [number, number] | null = null, bd = 1e12;
    for (let i = -30; i <= 30; i++) for (let j = -30; j <= 30; j++) {
      const dx = fit(mine[0], mine[1], Z.x1, Z.x2, x + i * SQUARE - C.x), dz = fit(mine[2], mine[3], Z.z1, Z.z2, z + j * SQUARE - C.z);
      let over = 0; for (const o of others) over += Math.max(0, Math.min(mine[1] + dx, o[1]) - Math.max(mine[0] + dx, o[0])) * Math.max(0, Math.min(mine[3] + dz, o[3]) - Math.max(mine[2] + dz, o[2]));
      const d = hypot(C.x + dx - x, C.z + dz - z) + over * 10; if (d < bd - 1e-6) { bd = d; best = [dx, dz]; }
    }
    if (!best) return;
    for (const u of us) E.orderPlace(u, u.mx + best[0], u.mz + best[1]);
    C.sent.clear(); [C.x, C.z] = middle(us) ?? [C.x, C.z];
    firstOrders();
  }

  // ---------- what he sees ----------
  /** Enemies who still fight and how far each is from the nearest of these units. */
  function foesNear(us: readonly Troop[], side: Side): [Troop, number][] {
    const out: [Troop, number][] = [];
    for (const f of E.S.units) if (f.side !== side && ready(f)) { let d = 1e9; for (const u of us) d = Math.min(d, dist(u, f)); out.push([f, d]); }
    return out;
  }
  function judge(C: Army, near: readonly [Troop, number][]): void {
    const S = E.S, all = C.units.filter(ready); C.men = all.reduce((n, u) => n + u.n, 0);
    const met = near.filter(([, d]) => d < 90).map(([f]) => f), was = C.state;
    let ratio = 1; C.foe = null;
    if (met.length) {
      const armies = new Set(met.map(f => f.army ?? 0)), foes = foeArmies(C.side); let bs = 0, theirs = 0, ours = worth(all);
      for (const k of armies) { theirs += worth(foes[k]!); const w = worth(met.filter(f => (f.army ?? 0) === k)); if (w > bs) { bs = w; C.foe = k; } }
      for (const o of S.generals) if (o !== C && o.side === C.side) { const us = o.units.filter(ready); if (us.some(u => met.some(f => dist(u, f) < 90))) ours += worth(us); }
      ratio = ours / Math.max(1, theirs); C.balance = ours / Math.max(1, ours + theirs);
    } else C.balance = 0.5;
    if (C.men < C.start * (was === 'broken' ? RALLIED : BROKEN)) { if (was !== 'broken') { C.state = 'broken'; say(C, 'broken'); } return; }
    const waver = all.filter(u => u.waverT > 0).length, bad = C.hot && (ratio < HELP || waver >= Math.max(2, all.length * HELP_WAVER));
    const mood: ArmyState = !C.hot ? 'even' : bad ? 'help' : ratio < LOSE ? 'losing' : ratio > WIN && S.t - C.hotT > 20 ? 'winning' : 'even';
    if (mood !== C.mood) { C.mood = mood; C.moodT = S.t; }
    if (C.hot) {
      const calm = was === 'broken' || was === 'waiting' || was === 'marching' || was === 'inPlace';
      if (calm) C.state = 'even';
      if (S.t - C.moodT >= STATE_TIME && C.state !== mood) { C.state = mood; if (mood !== 'even') say(C, mood as 'winning' | 'losing' | 'help'); }
    }
  }
  /** Which own army could best come: one that stands idle and near before one that marches, and none that is in trouble itself. */
  function helper(C: Army): number | null {
    let best: Army | null = null, bs = 1e9;
    for (const o of E.S.generals) {
      if (o === C || o.side !== C.side || o.state === 'broken' || o.state === 'help' || o.state === 'losing') continue;
      const s = hypot(o.x - C.x, o.z - C.z) + (o.hot ? 400 : 0) + (o.state === 'marching' ? 100 : 0) - (o.order.kind === 'support' ? 150 : 0); if (s < bs) { bs = s; best = o; }
    }
    return best && best.i;
  }
  function say(C: Army, kind: ArmyReport['kind'], other?: number): void { C.wants = C.wants.filter(w => w.kind !== kind); C.wants.push({ kind, t: E.S.t, ...(other !== undefined && { other }) }); }
  /** One thing at a time, and not too often. */
  function speak(C: Army): void {
    const S = E.S;
    C.wants = C.wants.filter(w => S.t - w.t < SAY_OLD && !(['winning', 'losing', 'help'].includes(w.kind) && C.state !== w.kind));
    const id = (w: { kind: string; other?: number }): string => (w.kind === 'met' ? `met${w.other}` : w.kind);
    const may = C.wants.filter(w => (LOUD.includes(w.kind) || S.t - C.saidT >= SAY_GAP) && S.t - (C.said.get(id(w)) ?? -999) >= (['done', 'inPlace', 'cannot', 'relieves'].includes(w.kind) ? SAY_GAP : SAY_AGAIN));
    if (!may.length) return;
    const w = may.reduce((a, b) => (FIRST.indexOf(b.kind) < FIRST.indexOf(a.kind) ? b : a));
    C.wants.splice(C.wants.indexOf(w), 1); C.said.set(id(w), S.t); C.saidT = S.t;
    S.reports.push({ side: C.side, army: C.i, t: S.t, kind: w.kind, ...(w.other !== undefined && { other: w.other }) });
  }
  function show(C: Army): void {
    const all = C.units.filter(ready), m = middle(all); C.men = all.reduce((n, u) => n + u.n, 0); if (m) [C.x, C.z] = m;
    Object.assign(C.view, { order: C.order, state: C.state, men: C.men, start: C.start, x: C.x, z: C.z, facing: C.a, balance: C.balance, foe: C.foe, eta: C.eta, helper: C.helper });
  }

  // ---------- fighting ----------
  /** The enemies he fights: how many of the whole side's foot go for each of them already, so that generals who fight side by side share them out. */
  function taken(side: Side): Map<Troop, number> {
    const m = new Map<Troop, number>();
    for (const u of E.S.units) if (u.side === side && ready(u) && u.T.cls === 'inf' && u.order.kind === 'attack' && u.order.target) m.set(u.order.target, (m.get(u.order.target) ?? 0) + 1);
    return m;
  }
  /** Does a friend's fight stand between u and f? */
  function friendBetween(u: Troop, f: Troop): boolean {
    const dx = f.mx - u.mx, dz = f.mz - u.mz, d = hypot(dx, dz) || 1;
    return E.S.units.some(o => { if (o.side !== u.side || o === u || !o.engaged || o.T.mounted || !ready(o)) return false; const k = ((o.mx - u.mx) * dx + (o.mz - u.mz) * dz) / d; return k > 8 && k < d - 4 && Math.abs((o.mx - u.mx) * dz - (o.mz - u.mz) * dx) / d < 14; });
  }
  function pick(u: Troop, foes: readonly Troop[], T: Map<Troop, number>, most = 1e9): Troop | null {
    let best: Troop | null = null, bs = 1e9;
    for (const f of foes) {
      const d = dist(u, f); if (d > most) continue;
      let sc = d + 15; if (E.kiting(f)) sc *= 2.5; else if (f.T.mis) sc *= 0.85;
      if (f.mlabel === 'Wavering') sc *= 0.8; if (f.T.cls === 'cap') sc *= 1.3; if (f.T.cls === 'cav' && !f.engaged) sc *= 2.5;
      const n = T.get(f) ?? 0; sc *= 1 + n * 0.35 + (n > 2 ? n - 2 : 0);
      if (sc < bs && friendBetween(u, f)) sc *= 1.6;
      if (E.S.nav && !open(E.S.nav, u.mx, u.mz, f.mx, f.mz)) sc += 60;
      if (sc < bs) { bs = sc; best = f; }
    }
    return best;
  }
  function attack(u: Troop, f: Troop, T: Map<Troop, number>): void { u.guard = false; u.post = null; E.orderAttack([u], f); T.set(f, (T.get(f) ?? 0) + 1); }
  /** Does u keep the enemy it goes for? Not riders or skirmishers who have got away. */
  function keeps(u: Troop): boolean { const f = u.order.kind === 'attack' ? u.order.target : null; return !!f && ready(f) && !((f.T.cls === 'cav' || E.kiting(f)) && !f.engaged && dist(u, f) > (f.T.cls === 'cav' ? 40 : 30)); }
  /** Where the army stands while it fights: its places, measured from its first line, facing the enemy. */
  function battleOrder(C: Army, us: readonly Troop[], foes: readonly Troop[]): Map<Troop, Spot> {
    const P = places(C, us), first = (C.lines[0] ?? []).filter(u => P.has(u)), m = middle(first) ?? [C.x, C.z], e = middle(footOf(foes));
    const busy = first.some(u => u.engaged);
    if (e && hypot(e[0] - m[0], e[1] - m[1]) > (busy ? 45 : 15)) { const a = atan2(e[0] - m[0], e[1] - m[1]); if (Math.abs(angDiff(C.a, a)) > (busy ? 1 : 0.15)) C.a = a; }
    const f = first.length ? P.get(first[0]!)![1] : 0, g = { x: m[0] - sin(C.a) * f, z: m[1] - cos(C.a) * f, a: C.a };
    return new Map([...P].map(([u, p]) => [u, at(p, g)]));
  }
  function fight(C: Army, us: readonly Troop[], foes: readonly Troop[], near: readonly [Troop, number][]): void {
    const T = taken(C.side), to = battleOrder(C, us, foes), first = new Set(C.lines[0]);
    for (const u of us) {
      if (u.T.cls !== 'inf') continue;
      u.guard = false; u.post = null;
      if (u.form === 'testudo' || u.loose) E.applyLoose(u, 'normal', false);
      if (u.T.special && u.T.special !== 'testudo') E.formUp(u, foes as Troop[]);
      if (E.fighting(u) || keeps(u)) continue;
      if (first.has(u)) { const f = pick(u, foes, T); if (f) { attack(u, f, T); continue; } }
      else {
        const f = pick(u, foes.filter(o => !T.get(o) && !o.engaged && melee(o)), T, 80) ; if (f) { attack(u, f, T); first.add(u); C.lines[0]!.push(u); continue; }
      }
      const p = to.get(u); if (p) go(C, u, p, undefined, hypot(p.x - u.mx, p.z - u.mz) > 35);
    }
    for (let i = 1; i < C.lines.length; i++) C.lines[i] = C.lines[i]!.filter(u => !first.has(u));
    shooters(C, us, near.map(([f]) => f), to);
    horse(C, us, to);
  }
  /** Skirmishers and archers go to where they reach the enemy, archers no further than just behind the first line. */
  function shooters(C: Army, us: readonly Troop[], foes: readonly Troop[], to: Map<Troop, Spot>): void {
    for (const u of us) {
      if (!u.T.mis || (u.order.kind === 'move' && u.order.auto) || u.engaged) continue;
      u.guard = false; u.post = null; const p = to.get(u);
      if (E.unitAmmo(u) <= 0) {
        if (keeps(u)) continue;
        const f = foes.filter(o => o.T.mis && !E.kiting(o) && dist(u, o) < 60).sort((a, b) => dist(u, a) - dist(u, b))[0]; if (f && C.hot) E.orderAttack([u], f); else if (p) go(C, u, p); continue;
      }
      let f: Troop | null = null, d = 1e9; for (const o of foes) if (!o.engaged) { const k = dist(u, o); if (k < d) { d = k; f = o; } }
      if (!f) { if (p) go(C, u, p); continue; }
      const R = E.rangeTo(u, f);
      if (d <= R * 0.95) { if (u.order.kind !== 'hold') E.halt(u); continue; }
      const k = (d - R * 0.8) / d; let x = u.mx + (f.mx - u.mx) * k, z = u.mz + (f.mz - u.mz) * k;
      if (u.T.cls === 'archer' && p) { const m = middle(C.lines[0]!.filter(ready)); if (m) { const over = (x - m[0]) * sin(C.a) + (z - m[1]) * cos(C.a) + 14; if (over > 0) { x -= sin(C.a) * over; z -= cos(C.a) * over; } } }
      if (hypot(x - u.mx, z - u.mz) > 6) go(C, u, { x, z, a: C.a });
    }
  }
  /** Riders and the general's guard. `to`: their places in the battle order; `sp`: the pace of the army on the march. */
  function horse(C: Army, us: readonly Troop[], to: Map<Troop, Spot>, sp?: number): void {
    const S = E.S, A = S.ai[C.slot]!; A.engage = C.hot; if (C.hot && !A.engageT) A.engageT = S.t; A.hold = C.order.kind !== 'attack' && C.order.kind !== 'round';
    const reach = C.hot ? 170 : 130, foes = foesNear(us.filter(u => !u.T.mounted), C.side).filter(([, d]) => d < reach || !us.some(u => !u.T.mounted)).map(([f]) => f);
    A.wing = u => { const p = to.get(u); if (p && !(u.order.kind === 'move' && u.order.cavRide)) go(C, u, p, sp, !sp && hypot(p.x - u.mx, p.z - u.mz) > 40); };
    for (const u of us) {
      if (u.order.kind === 'move' && u.order.auto) continue;
      if (u.T.cls === 'cav') E.cavThink(u, us as Troop[], [...foes], A); else if (u.T.cls === 'cap') guard(C, u, us, foes, to.get(u), sp);
    }
  }
  /** The general rides behind his first line, where his men see him. He charges only with a guard that is strong enough, into an enemy who is busy, and pulls out again. */
  function guard(C: Army, u: Troop, us: readonly Troop[], foes: readonly Troop[], p: Spot | undefined, sp?: number): void {
    const S = E.S, alone = us.length === 1;
    if ((u.n < 7 || (u.engaged && u.order.kind !== 'attack')) && !alone) { const o = u.order; E.evade(u, true); if (u.order !== o) return; }
    if (u.engaged && u.order.kind === 'attack') {
      const f = E.meleeFoe(u);
      if (f && u.meleeT > 6 && ready(f) && f.mlabel !== 'Wavering' && !f.T.mis && (!f.T.mounted || u.n * u.K.val < f.n * f.K.val * 0.8)) E.cavRideClear(u, f.mx, f.mz, u.mx - f.mx, u.mz - f.mz, 55);
      return;
    }
    if (u.engaged || (u.order.kind === 'attack' && u.order.target && ready(u.order.target))) return;
    if (u.n >= 8 && C.hot && S.t - C.hotT > 25 && C.state !== 'help') {
      const f = foes.filter(o => o.engaged && o.T.cls !== 'cap' && dist(u, o) < 130).sort((a, b) => dist(u, a) - dist(u, b))[0];
      if (f && !(S.nav && !open(S.nav, u.mx, u.mz, f.mx, f.mz))) {
        if (E.facingDot(f, u.mx, u.mz) > -0.3) {
          const rx = cos(f.a), rz = -sin(f.a), s = (u.mx - f.mx) * rx + (u.mz - f.mz) * rz >= 0 ? 1 : -1, off = E.unitWidth(f) / 2 + 18, x = f.mx + rx * s * off - sin(f.a) * 15, z = f.mz + rz * s * off - cos(f.a) * 15;
          if (hypot(x - u.mx, z - u.mz) > 10 && !(S.land && steepAt(S.land, x, z))) { E.moveTo(u, x, z, undefined, true, { auto: true }); return; }
        }
        E.orderAttack([u], f); return;
      }
    }
    if (p) go(C, u, p, sp, !sp && hypot(p.x - u.mx, p.z - u.mz) > 50);
  }
  /** The army stands on its ground: units keep their places, go for an enemy who comes right up, and come back. */
  function standFast(C: Army, us: readonly Troop[], near: readonly [Troop, number][]): void {
    const S = E.S, P = places(C, us), g = C.plan!, to = new Map([...P].map(([u, p]) => [u, at(p, g)])), T = taken(C.side), first = new Set(C.lines[0]), foes = near.filter(([, d]) => d < 200).map(([f]) => f);
    for (const u of us) {
      const p = to.get(u); if (!p || u.T.mounted || (u.order.kind === 'move' && u.order.auto)) continue;
      const there = hypot(u.mx - p.x, u.mz - p.z) < 20; u.post = there ? { x: p.x, z: p.z, fa: p.a, slack: 6 } : null;
      if (u.T.mis) { if (there && u.order.kind !== 'attack') { if (hypot(u.mx - p.x, u.mz - p.z) > 8 && !u.fireTarget) go(C, u, p); } else if (!u.engaged) go(C, u, p); continue; }
      u.guard = there; const d = foes.reduce((m, f) => (melee(f) ? Math.min(m, dist(u, f)) : m), 1e9);
      if (!u.engaged) {
        const shot = !u.moving && d > HOLD_LEASH && (u.fire > 2 || (u.fire > 0.5 && (u.loose || u.form === 'testudo'))), form = shot ? (u.T.special === 'testudo' ? 'testudo' : 'normal') : u.T.special === 'wall' ? (d < 45 ? 'wall' : 'normal') : u.T.special === 'phalanx' && d < (u.form === 'phalanx' ? 60 : 45) ? 'phalanx' : 'normal';
        if (u.form !== form || u.loose !== (shot && form === 'normal')) E.applyLoose(u, form, shot && form === 'normal');
      }
      if (E.fighting(u)) continue;
      const cur = u.order.kind === 'attack' ? u.order.target! : null, leash = first.has(u) ? HOLD_LEASH : HOLD_BACK + 20;
      if (cur && ready(cur) && hypot(cur.mx - p.x, cur.mz - p.z) < leash) continue;
      const f = pick(u, first.has(u) ? foes.filter(o => hypot(o.mx - p.x, o.mz - p.z) < HOLD_REACH && (o.engaged || !!o.T.mis)) : foes.filter(o => !T.get(o) && !o.engaged && !E.kiting(o) && dist(u, o) < HOLD_BACK && near.some(([k, m]) => k === o && m < 60)), T);
      if (f) { attack(u, f, T); continue; }
      go(C, u, p, undefined, C.hot && hypot(p.x - u.mx, p.z - u.mz) > 20);
    }
    horse(C, us, to); void S;
  }

  // ---------- the general thinks ----------
  function think(C: Army): void {
    const S = E.S, us = led(C), all = C.units.filter(ready), near = foesNear(all, C.side), foot = footOf(us);
    // is he in a fight?
    const front = foesNear(foot, C.side), gap = front.reduce((m, [f, d]) => (E.kiting(f) ? m : Math.min(m, d)), 1e9), touch = all.some(u => u.engaged);
    if (!C.hot && (touch || gap < MEET)) {
      meet(C, front);
    } else if (C.hot) {
      if (touch || gap < MEET_OVER) C.calm = 0; else if (++C.calm >= MEET_CALM) { C.hot = false; C.charge = false; C.volleyT = 0; C.state = 'marching'; C.planT = -99; C.placed = false; }
    }
    judge(C, near); C.helper = helper(C);
    if (E.bannerHolder(C.slot) && S.rallyCd[C.slot]! <= 0) {
      const b = E.bannerHolder(C.slot)!, r = E.command(C.slot)[2]!;
      if (S.units.some(u => u.side === C.side && u.state === 'routing' && u.n / u.start >= 0.25 && hypot(u.mx - b.x, u.mz - b.z) < r)) E.rally(C.slot);
    }
    if (!us.length) { C.eta = null; speak(C); show(C); return; }
    closeUp(C, us);
    if (!C.hot && C.state !== 'broken' && C.key) fill(C);
    act(C, us, near, gap);
    speak(C); show(C);
  }
  /** The fight begins. */
  function meet(C: Army, front: readonly [Troop, number][]): void {
    C.hot = true; C.hotT = E.S.t; C.calm = 0; C.mood = 'even'; C.moodT = E.S.t;
    if (front.length) say(C, 'met', front.reduce((a, b) => (b[1] < a[1] ? b : a))[0].army ?? 0);
  }
  function act(C: Army, us: Troop[], near: [Troop, number][], gap: number): void {
    const S = E.S, o = C.order, close = (r: number): Troop[] => near.filter(([f, d]) => d < r && !(E.kiting(f) && d > 30)).map(([f]) => f);
    // look the way up again: the other army moves
    const every = o.kind === 'attack' || o.kind === 'round' || o.kind === 'support' ? 4 : 1e9;
    if (!C.plan || (S.t - C.planT > every && !C.hot)) {
      const p = planFor(C, o); C.planT = S.t;
      if (p.refused) {
        if ((o.kind === 'attack' || o.kind === 'round') && p.refused === 'broken') { goOver(C, { kind: 'hold', x: C.x, z: C.z }, 'done'); return; }
        if (o.kind === 'support') { goOver(C, { kind: 'hold', x: C.x, z: C.z }, 'cannot'); return; }
        if (!C.plan) C.plan = { x: C.x, z: C.z, a: C.a, path: [[C.x, C.z]], narrow: false };
      } else if (!C.plan || hypot(p.x - C.plan.x, p.z - C.plan.z) > 15) { C.plan = p; C.leg = 1; }
    }
    if (o.kind === 'hold' || (C.placed && o.kind !== 'attack')) { hold(C, us, near); return; }
    if (o.kind === 'attack' || o.kind === 'round') {
      const foes = foeArmies(C.side)[o.foe]!;
      if (foes.reduce((n, u) => n + u.n, 0) < S.units.reduce((n, u) => (u.side !== C.side && (u.army ?? 0) === o.foe ? n + u.start : n), 0) * BROKEN) { goOver(C, { kind: 'hold', x: C.x, z: C.z }, 'done'); return; }
      const shots = us.some(u => u.T.mis && E.unitAmmo(u) > 0);
      if (!C.charge && gap < STANDOFF) { C.volleyT++; if (!shots || C.volleyT > VOLLEYS || gap < 55 || us.some(u => u.engaged)) C.charge = true; }
      if (C.charge || C.hot) { C.eta = null; if (!C.hot) meet(C, near); const his = near.filter(([f, d]) => (f.army ?? 0) === o.foe && d < 200).map(([f]) => f), by = close(90).filter(f => !his.includes(f)); fight(C, us, [...his, ...by], near); return; }
      if (C.volleyT) { C.state = 'even'; C.eta = VOLLEYS - C.volleyT; const to = battleOrder(C, us, foes); for (const u of us) if (u.T.cls === 'inf' && u.order.kind === 'move') E.halt(u); shooters(C, us, near.map(([f]) => f), to); horse(C, us, to); return; }
    } else if (C.hot) { C.eta = null; fight(C, us, close(130), near); return; }
    march(C, us);
    if (o.kind === 'advance' || o.kind === 'fallBack') settled(C, us, gap, () => goOver(C, { kind: 'hold', x: C.plan!.x, z: C.plan!.z }, 'done'));
    else if (o.kind === 'support') settled(C, us, gap, () => { if (!C.said.has(`in${C.since}`)) { C.said.set(`in${C.since}`, S.t); say(C, 'inPlace'); } C.state = 'inPlace'; });
  }
  /** Is the line at its place, with nobody close? */
  function settled(C: Army, us: readonly Troop[], gap: number, then: () => void): void {
    const P = places(C, us), foot = footOf(us), there = foot.filter(u => { const p = at(P.get(u) ?? [0, 0], C.plan!); return hypot(u.mx - p.x, u.mz - p.z) < DONE_NEAR; }).length;
    if (C.leg >= C.plan!.path.length - 1 && there >= foot.length * DONE_SHARE && gap > DONE_CLEAR) { if (++C.standT >= DONE_TIME) then(); } else C.standT = 0;
  }
  /** On the way: from stop to stop in battle order. */
  function march(C: Army, us: readonly Troop[]): void {
    const p = C.plan!, last = p.path.length - 1, m = middle(footOf(us))!; C.leg = Math.max(1, Math.min(C.leg, last));
    while (C.leg < last && hypot(p.path[C.leg]![0] - m[0], p.path[C.leg]![1] - m[1]) < 30) C.leg++;
    const [x, z] = p.path[C.leg] ?? [p.x, p.z], end = C.leg >= last, was = p.path[C.leg - 1] ?? [C.x, C.z], dir = atan2(x - was[0], z - was[1]);
    // he turns the line only for a real change of direction
    const a = end || Math.abs(angDiff(dir, p.a)) < 1 ? p.a : dir;
    C.a = a; C.state = 'marching'; C.eta = etaOf(C, p, C.leg);
    walkTo(C, us, { x, z, a }, p.narrow && !end);
  }
  function hold(C: Army, us: readonly Troop[], near: readonly [Troop, number][]): void {
    const P = places(C, us), foot = footOf(us), g = C.plan!, there = foot.filter(u => { const p = at(P.get(u) ?? [0, 0], g); return hypot(u.mx - p.x, u.mz - p.z) < DONE_NEAR; }).length;
    if (!C.hot) {
      const a = towards(C, g.x, g.z); if (Math.abs(angDiff(g.a, a)) > 0.6) g.a = a; // the enemy comes from somewhere else
      if (there >= foot.length * DONE_SHARE) { if (!C.placed) { C.placed = true; say(C, 'inPlace'); } C.state = 'inPlace'; C.eta = null; } else if (!C.placed) { march(C, us); return; }
    } else C.eta = null;
    C.a = g.a; standFast(C, us, near);
  }
  /** Every tick of a battle with generals. */
  function step(): void {
    const S = E.S; if (!S.generals.length || S.over) return;
    S.generals.forEach((C, k) => {
      if (!C.plan && S.tick === 1) { const p = planFor(C, C.order); if (!p.refused) give(C, C.order, p); }
      if (S.tick % 30 === (k * 7) % 30) think(C); else if ((S.tick + k) % 6 === 0) show(C);
    });
  }

  return { hosts, hostOf, setup, step, orderArmy, previewArmy, takeUnits, giveBack, placeArmy };
}
