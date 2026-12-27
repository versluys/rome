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
/** He goes in when the friend is losing, asks for help or has a fifth of its units wavering, and also once the friend has fought for SUPPORT_IN seconds without winning and no enemy army nobody fights is within LOOM metres. */
export const SUPPORT_IN = 30;
/** Relief in the open field: a unit in the fight that is shaken, wavering or has lost WORN of its men makes room for one that has FRESHER more of its men left. The new one attacks first; the old one leaves once he is RELIEF_NEAR metres away, or in the fight, or after RELIEF_WAIT seconds, and rests RELIEF_BACK metres further back for REST seconds at least. */
export const WORN = 0.25, FRESHER = 0.12, RELIEF_NEAR = 16, RELIEF_WAIT = 14, RELIEF_BACK = 45, REST = 30;
/** On his way round an enemy army he stays FEAR metres from its men if he can, FEAR_SHOT from its missile troops, and FEAR_BUSY from those who are in a fight already. He strikes from FLANK_OFF metres beside the end of its line; with less than FLANK_ROOM metres between that and the edge of the field the way is closed. */
export const FEAR = 130, FEAR_SHOT = 170, FEAR_BUSY = 65, FLANK_OFF = 70, FLANK_ROOM = 35;
/** Out of a fight he cannot go round: with more than TIED of its foot in it or on the last TIED_IN metres to it, or an enemy who fights nobody within TIED_NEAR metres, the way is closed. Else the few who do fight break off, and for TIED_AWAY seconds he does not turn on enemies further away than that. */
export const TIED = 0.25, TIED_NEAR = 40, TIED_AWAY = 15, TIED_IN = 60;
/**
 * What stops a whole army. A few men who chase somebody do not: he is in a fight when more than TIED of his foot is, or when enemies are close who are worth more than SMALL of his own army.
 * On his way to an enemy army further than PASS metres away only those count who fight nobody else. When none of his foot has struck for FIGHT_QUIET seconds he does not say that he fights.
 */
export const SMALL = 0.15, PASS = 130, FIGHT_QUIET = 15;
/** What is left of a broken army within CLEAR metres of his place is run down from there, by up to CLEAR_ON units for each of theirs and no more than half his foot, when no other enemy is within CLEAR_SAFE metres and they are worth less than CLEAR_IF of his army. His riders go for those the foot cannot catch. They all come back after it. */
export const CLEAR = 150, CLEAR_ON = 3, CLEAR_SAFE = 200, CLEAR_IF = 0.5;
/** Falling back with the enemy near (THREAT metres): one line walks STEP_BACK metres behind the other while that one faces him, then they change, at the latest after STEP_TIME seconds. */
export const THREAT = 130, STEP_BACK = 45, STEP_TIME = 26;
/**
 * Going round he turns in on the enemy once he is past BESIDE of the way from the middle to the end of his line, and within 100 metres of a unit that is in a fight and shows its side.
 * His foot has TURN_IN seconds after the first of it has met somebody to find a side, and TURN_MOST in all. Then he has only found a front.
 * An enemy unit that fights somebody else is hit in the side by anyone more than about 40 degrees off its front (CORNER, a cosine).
 * For the time (`arrives`): the column needs FORM seconds to form and goes at COLUMN of its pace, he turns in about TURN_AT metres from the end of the line, once that is not straight ahead of the enemy any more (TURN_SHUT, a cosine), and TURN_RUN seconds later they strike.
 * An enemy who is in a fight still comes on until his middle is PRESS metres from the middle of the army he fights, at PRESS_PACE metres a second.
 */
export const BESIDE = 0.7, TURN_IN = 20, TURN_MOST = 60, CORNER = 0.75, FORM = 8, COLUMN = 0.85, TURN_AT = 170, TURN_SHUT = 0.9, TURN_RUN = 12, PRESS = 75, PRESS_PACE = 2.1;
/** When both of them come on, they strike this much sooner after the first javelins than when the enemy stands (seconds). */
export const BOTH = 10;
/** On his way round the men jog: this share of the pace of the slowest unit at a run. */
export const JOG = 0.9;
/** The second line joins the fight after COMMIT seconds. As long as another enemy army that nobody fights is within LOOM metres, half of it waits for him. */
export const COMMIT = 40, LOOM = 260;
/** The computer's commander (setAI): see `chief`. He counts an enemy army within CHIEF_NEAR metres as coming for him, and sends nobody round a flank who needs more than CHIEF_ROUND seconds, or CHIEF_WIDE before the fight has begun. */
export const CHIEF_EVERY = 90, CHIEF_WAIT = 30, CHIEF_NEAR = 170, CHIEF_ROUND = 110, CHIEF_WIDE = 240;
/** Two armies that both hold can stand so close that each counts as fighting, while nobody strikes or only one unit at a time. Once its foot has struck nobody for CHIEF_QUIET seconds, or no more than CHIEF_BUSY of it has for CHIEF_SLOW seconds, he counts his as idle and sends it. */
export const CHIEF_QUIET = 15, CHIEF_BUSY = 0.2, CHIEF_SLOW = 90;
/** An army that asks for help and is down to SAVE of its men goes SAVE_BACK metres back by itself, once in a battle. */
export const SAVE = 0.5, SAVE_BACK = 140;
/**
 * What makes an order worth giving (`hearts`), in points of morale. An army that has stood in its place for SET_TIME seconds and holds it is set: its foot there gets SET.
 * An army with a friend in support within BACK_R metres is backed: all of it gets BACKED.
 * An army that goes round an enemy (`round`) and comes into his side with its foot strikes him, if he has been in a fight with somebody else for STRUCK_AFTER seconds:
 * his units within STRUCK_R metres of the hit lose STRUCK, and get it back evenly over STRUCK_TIME seconds.
 */
export const SET = 3, SET_TIME = 10, BACKED = 3, BACK_R = 160, STRUCK = 10, STRUCK_R = 100, STRUCK_TIME = 60, STRUCK_AFTER = 20;
/** Men who have just been struck run on: nobody rallies them, and they do not rally themselves, while the blow still costs them more than this. */
export const NO_RALLY = -3;
/** He asks for units back that the player has left standing for LEFT_TIME seconds when an enemy is within LEFT_NEAR metres of them. */
export const LEFT_TIME = 15, LEFT_NEAR = 80;
/** `done`: this share of the foot is within DONE_NEAR metres of its place, and no enemy is within DONE_CLEAR metres, for DONE_TIME seconds. */
export const DONE_SHARE = 0.6, DONE_NEAR = 15, DONE_CLEAR = 75, DONE_TIME = 5;
/** States by the strength of the army and its friends in a fight against that of the enemies in it: losing under LOSE, help under HELP or with this share of its units wavering, winning over WIN; each lasts STATE_TIME seconds before he believes it. */
export const LOSE = 0.8, HELP = 0.65, HELP_WAVER = 1 / 3, WIN = 1.4, STATE_TIME = 10;
/**
 * An army with less than BROKEN of its men on their feet and fighting is broken, but its general says so only when it will not come back: when even with all who run
 * and may still rally it would have less than RALLIED, or when it has been that low for BROKEN_TIME seconds. That is longer than the men of a blow run on (NO_RALLY):
 * at 20 seconds one army in eleven still came back above 40 percent, at 45 none of 66. Then it is final: he says it once, and those of his men who run do not rally any more.
 */
export const BROKEN = 0.25, BROKEN_TIME = 45, RALLIED = 0.4;
/**
 * The end (`finish`): every army of a side is broken, and what is left of it has less than LAST_SHARE of the enemy's strength. Then it gives up the field: its units turn
 * and run one after another, first those near the army that broke last, for the news runs along the line at NEWS metres a second. With more than that left it goes for the enemy once more.
 * If that has not turned the battle after LAST_TIME seconds, it gives up the field with less than the enemy's whole strength too.
 */
export const LAST_SHARE = 0.5, LAST_TIME = 120, NEWS = 25;
/** A general speaks at most every SAY_GAP seconds; only a cry for help, a broken army, a blow into his side and a retreat of his own break in. The same cry waits SAY_AGAIN seconds. What he could not say for SAY_OLD seconds he does not say any more. */
export const SAY_GAP = 15, SAY_AGAIN = 60, SAY_OLD = 30;
/** The way of an army is looked up on squares of this size (metres). It costs more near the enemy, and through an army of its own side. */
const SQUARE = 20;

type Order = { kind: string; target?: Troop; x?: number; z?: number; auto?: boolean; maxSp?: number; disengage?: number; cavRide?: boolean };
interface Man { alive: boolean; x: number; z: number; ammo: number }
/** A unit as battle.ts keeps it: the fields read or set here. */
interface Troop {
  id: number; side: Side; host: number; army?: number; inHand?: boolean; T: UnitType; K: { val: number }; F: { run: boolean; speed: number };
  state: string; mlabel: string; morale: number; n: number; start: number; mx: number; mz: number; cx: number; cz: number; a: number; ta: number;
  homeX: number; homeZ: number; order: Order; engaged: boolean; moving: boolean; running: boolean; runToggle: boolean; fire: number; rallies: number; meleeT: number; waverT: number; told: number; halted: boolean;
  form: string; loose: boolean; guard: boolean; skirmish: boolean; fireAtWill: boolean; fireTarget: Troop | null; lastContact: number;
  post: { x: number; z: number; fa: number; slack: number } | null; soldiers: Man[];
  /** Points of morale its army's place in the battle gives it or costs it, and when it was last struck in the side by a fresh army (`hearts`). */
  heart?: number; struckT?: number;
  /** Its army is broken: once it runs it does not rally any more. And when it turns and leaves the field with the rest of its side (`finish`). */
  gaveUp?: boolean; leaveT?: number;
}
interface Mind { engage: boolean; engageT: number; hold?: boolean; eager?: boolean; wing?: ((u: Troop) => void) | null }
/** Whose banner a unit follows: a side's, or that of one of its armies. */
interface Host { side: Side; army: number; spec: CommandSpec | null }
interface State {
  t: number; tick: number; started: boolean; over: boolean; str: [number, number]; units: Troop[]; armies: readonly { name: string; commands?: readonly CommandSpec[]; stand?: boolean }[]; hosts: Host[];
  stand: boolean[]; ai: Mind[]; aiSides: boolean[]; captain: (Troop | null)[]; capDead: boolean[]; rallyCd: number[]; bannerT: number[]; bannerX: number[]; bannerZ: number[];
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
  rally(host: number): number; rout(u: Troop): void; event(side: Side, text: string, kind: string): void; bannerHolder(host: number): Man | null; command(host: number): number[];
  facingDot(f: Troop, x: number, z: number): number; rangeTo(u: Troop, f: Troop): number;
}

interface Spot { x: number; z: number; a: number }
/** What he means to do: where the army will stand, the stops on the way, and in how narrow a column. */
interface Plan extends Spot { path: [number, number][]; narrow: boolean; /** Going round: the way from the enemy's middle to the end he goes for. It stays what it was when the order came, or he would follow a turning enemy in circles. */ axis?: [number, number]; /** Going round: metres from the enemy's middle to the end of his foot. */ wide?: number; /** Seconds from the end of the way until his men strike. */ meets?: number; foe?: number; refused?: NonNullable<OrderPreview['refused']> }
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
  /** Reliefs under way, and units that rest after one. */
  swaps: { out: Troop; by: Troop; t: number }[]; rest: Map<Troop, number>;
  /** Seconds it has had less than BROKEN of its men; and the enemy army he attacks was broken already when the order came, so he goes on until nobody of it is left. */
  lowT: number; mop: boolean;
  /** On his way round: since when he has passed enemies without turning on them. */
  awayT: number;
  /** When any of its foot was last in a fight, and more than CHIEF_BUSY of it. */
  blowT: number; busyT: number;
  /** Going round: when his foot first met somebody after he turned in (0: not yet). */
  metT: number;
  /** When it broke. */
  brokenT: number;
  /** The enemy army his foot fought last, until he has said that it is broken. */
  faced: number | null;
  /** Since when he has stood in the place he holds (0: he does not). */
  setT: number;
  /** His last order is done or has come to nothing; when the computer's commander last gave him one; and whether he has gone back by himself already. */
  over: boolean; toldT: number; saved: boolean;
  /** Units in the player's hand: how many orders each had, and since when it has had no new one. */
  left: Map<Troop, [number, number]>;
  /** In support: he has gone in. On the way back: the line that covers, and since when. */
  inside: boolean; cover: Set<Troop> | null; coverT: number;
  state: ArmyState; mood: ArmyState; moodT: number; balance: number; foe: number | null; eta: number | null; helper: number | null;
  wants: { kind: ArmyReport['kind']; other?: number; t: number }[]; said: Map<string, number>; saidT: number; placed: boolean;
  view: Writable<CommandView>;
}
type Writable<T> = { -readonly [K in keyof T]: T[K] };

const angDiff = (a: number, b: number): number => { let d = b - a; while (d > PI) d -= 2 * PI; while (d < -PI) d += 2 * PI; return d; };
const LOUD: readonly string[] = ['broken', 'help', 'fellBack', 'struck'];
/** What is said first when there are several things to say. */
const FIRST: readonly string[] = ['broken', 'help', 'struck', 'fellBack', 'cannot', 'relieves', 'done', 'met', 'losing', 'winning', 'free', 'asksBack', 'inPlace'];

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
    alone[0] = alone[1] = 0; flight[0] = flight[1] = false; for (const w of walked) w.x = w.z = w.vx = w.vz = 0;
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
        sent: new Map(), swaps: [], rest: new Map(), lowT: 0, mop: false, awayT: 0, blowT: 0, busyT: 0, metT: 0, brokenT: 0, faced: null, setT: 0, over: false, toldT: -99, saved: false, left: new Map(), inside: false, cover: null, coverT: 0, state: 'waiting', mood: 'even', moodT: 0, balance: 0.5, foe: null, eta: null, helper: null, wants: [], said: new Map(), saidT: -99, placed: false,
        view: { general: h.spec.general, units: units.map(u => u.id), order: { kind: 'hold', x: 0, z: 0 }, state: 'waiting', men: 0, start: 0, x: 0, z: 0, facing: a, balance: 0.5, foe: null, eta: null, helper: null, set: false, backed: false, struck: 0 } };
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
        const fx = sin(C.a), fz = cos(C.a), off = (o: Army): number => Math.abs((o.x - C.x) * fz - (o.z - C.z) * fx);
        const ahead = E.S.generals.filter(o => o !== C && o.side === C.side && (o.x - C.x) * fx + (o.z - C.z) * fz > 60 && off(o) < 150).sort((p, q) => off(p) - off(q))[0]; // also behind the gap between two friends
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
  const pace = (us: readonly Troop[], jog = false): number => us.reduce((s, u) => Math.min(s, (jog && u.F.run ? Math.max(u.T.walk, u.T.run * JOG) : u.T.walk) * u.F.speed), 9);
  /** All of them walk to their places round `g` together. Those who are behind walk at their own pace, or run. */
  function walkTo(C: Army, us: readonly Troop[], g: Spot, narrow: boolean): void {
    const P = places(C, us, narrow), to = new Map([...P].map(([u, p]) => [u, at(p, g)])), far = (u: Troop): number => hypot(to.get(u)!.x - u.mx, to.get(u)!.z - u.mz);
    const all = [...to.keys()].map(far).sort((a, b) => a - b), mid = all[all.length >> 1] ?? 0, jog = C.order.kind === 'round', sp = pace(us, jog);
    for (const [u, p] of to) {
      if (u.engaged && jog && u.T.cls === 'inf') { if (!(u.order.kind === 'move' && E.S.t < (u.order.disengage ?? 0))) { C.sent.set(u, { ...p }); E.moveTo(u, p.x, p.z, p.a, true, {}); } continue; } // the few who are still in a fight break off
      if (u.engaged || (u.T.cls === 'cav' || u.T.cls === 'cap') || (u.order.kind === 'move' && u.order.auto)) continue;
      const late = far(u) - mid; u.post = null; u.guard = false; go(C, u, p, late > 15 ? undefined : sp, jog || late > 40);
    }
    horse(C, us, to, sp, jog);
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
  /** The enemies who can stop an army on its way round: those who fight nobody, and not for their bows. He is there to pass the others. */
  const stops = (f: Troop): boolean => !f.engaged && melee(f);
  /** The share of his foot that fights somebody who fights back. Those who run down men in flight are free. */
  const inMelee = (foot: readonly Troop[]): number => foot.filter(u => { const f = u.engaged ? E.meleeFoe(u) : null; return !!f && ready(f); }).length / Math.max(1, foot.length);
  /** Is he still on his way to the army he goes for? Then he does not stop for a fight that others have. */
  function onWay(C: Army): boolean {
    const o = C.order; if (o.kind === 'round') return !C.charge; if (o.kind !== 'attack') return false;
    const us = foeArmies(C.side)[o.foe] ?? []; return us.length > 0 && !foesNear(footOf(led(C)), C.side).some(([f, d]) => (f.army ?? 0) === o.foe && d < PASS && !E.kiting(f));
  }
  /** Is he so deep in a fight that he cannot leave it for the way round? */
  function tied(C: Army): boolean {
    const foot = footOf(led(C)), goes = foot.filter(u => { const f = u.order.kind === 'attack' ? u.order.target : null; return u.engaged || (!!f && ready(f) && dist(u, f) < TIED_IN); });
    return inMelee(foot) > TIED || goes.length > foot.length * TIED || foesNear(foot, C.side).some(([f, d]) => d < TIED_NEAR && stops(f) && !E.kiting(f));
  }
  /** What an order comes to. Reads the battle and changes nothing. */
  function planFor(C: Army, o: ArmyOrder, axis?: [number, number], own = false): Plan {
    const no = (refused: NonNullable<Plan['refused']>): Plan => ({ x: C.x, z: C.z, a: C.a, path: [], narrow: false, refused });
    if (C.state === 'broken' && !own) return no('broken');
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
    if (o.kind === 'round' && !own && tied(C)) return no('busy');
    if (o.kind === 'round') return aside(C, o.foe, o.hand === 'right' ? 1 : -1, foes, m, no, axis);
    const d = hypot(m[0] - C.x, m[1] - C.z) || 1, ux = (m[0] - C.x) / d, uz = (m[1] - C.z) / d, us = led(C);
    // his front as seen from here
    const front = foes.reduce((b, f) => (E.kiting(f) ? b : Math.max(b, (m[0] - f.mx) * ux + (m[1] - f.mz) * uz)), 0), stop = Math.min(d, front + STANDOFF - 8 + lead(C, us));
    return { ...to(m[0] - ux * stop, m[1] - uz * stop, atan2(ux, uz), f => (f.army ?? 0) === o.foe ? 0 : 100), meets: us.some(u => u.T.mis) ? 24 : 14, foe: o.foe };
  }
  /** The place beside the end of an enemy's line, and the wide way there. `s`: 1 for his end on the right as seen from here, -1 for the one on the left. */
  function aside(C: Army, k: number, s: number, foes: readonly Troop[], m: readonly [number, number], no: (r: 'closed') => Plan, axis?: [number, number]): Plan {
    const d = hypot(m[0] - C.x, m[1] - C.z) || 1, rx = (m[1] - C.z) / d, rz = -(m[0] - C.x) / d;
    let fx = 0, fz = 0; for (const f of footOf(foes)) { fx += sin(f.a) * f.n; fz += cos(f.a) * f.n; }
    const fl = hypot(fx, fz) || 1, turned = (fz * rx - fx * rz) / fl; // the axis of his line against what is right from here
    let ax = rx * s, az = rz * s; if (Math.abs(turned) > 0.35) { const g = turned > 0 ? s : -s; ax = fz / fl * g; az = -fx / fl * g; }
    if (axis) [ax, az] = axis;
    const wide = foes.reduce((w, f) => (E.kiting(f) ? w : Math.max(w, (f.mx - m[0]) * ax + (f.mz - m[1]) * az + E.unitWidth(f) / 2)), 0);
    const x = inside(m[0] + ax * (wide + FLANK_OFF)), z = inside(m[1] + az * (wide + FLANK_OFF)), L = E.S.land;
    if ((x - m[0]) * ax + (z - m[1]) * az - wide < FLANK_ROOM || (L && steepAt(L, x, z))) return no('closed');
    if (E.S.units.some(f => f.side !== C.side && ready(f) && (f.army ?? 0) !== k && !E.kiting(f) && hypot(f.mx - x, f.mz - z) < 60)) return no('closed');
    // not round the other end of him: from his middle out that way it is shut
    const shut = (px: number, pz: number): boolean => { const along = (px - m[0]) * ax + (pz - m[1]) * az, off = Math.abs((px - m[0]) * az - (pz - m[1]) * ax); return along < 0 && off < 16; };
    const path = way(C, C.x, C.z, x, z, f => (f.engaged ? FEAR_BUSY : f.T.mis ? FEAR_SHOT : FEAR), shut(C.x, C.z) ? undefined : shut);
    return path ? { x, z, a: atan2(-ax, -az), path, narrow: true, axis: [ax, az], wide: footOf(foes).reduce((w, f) => Math.max(w, (f.mx - m[0]) * ax + (f.mz - m[1]) * az + E.unitWidth(f) / 2), 0), meets: 14, foe: k } : no('closed');
  }
  /** Seconds until he is there; for `attack` and `round` until his men strike. */
  function etaOf(C: Army, p: Plan, from = 0): number {
    const pts = p.path.slice(from), d = along([[C.x, C.z], ...pts.slice(from ? 0 : 1)]), L = E.S.land, v = Math.max(0.5, pace(led(C), !!p.axis)); let climb = 0;
    if (L) for (let i = 1; i < p.path.length; i++) climb += Math.max(0, E.H(...p.path[i]!) - E.H(...p.path[i - 1]!));
    if (p.axis) { const t = arrives(C, p, pts.slice(from ? 0 : 1), v * COLUMN * d / Math.max(1, d + climb * 3.5)); if (t !== null) return Math.round(t + (from ? Math.max(0, FORM - (E.S.t - C.since)) : FORM)); }
    if (p.meets !== undefined) { const t = encounter(C, p, pts.slice(from ? 0 : 1), v * d / Math.max(1, d + climb * 3.5)); if (t !== null) return Math.round(t); }
    return Math.round(Math.max(0, d + climb * 3.5 - DONE_NEAR + 3) / v + (d > 10 ? DONE_TIME : 0) + (p.meets ?? 0));
  }
  /** Where enemy army k is, and the stops on its way if it is on the march: its general's, or straight on as it went in the last seconds. Null when it stands or fights. */
  function comes(side: Side, k: number): { x: number; z: number; way: [number, number][]; v: number; at: number | null } | null {
    const S = E.S, G = general(1 - side, k);
    if (!G) { const w = walked[1 - side]!, v = hypot(w.vx, w.vz); return v > 0.4 && !alone[1 - side] ? { x: w.x, z: w.z, way: [[w.x + w.vx * 600, w.z + w.vz * 600]], v, at: null } : null; }
    if (G.hot || G.state === 'broken' || G.order.kind === 'hold' || G.order.kind === 'fallBack' || !led(G).length) return null;
    const p = G.plan ?? planFor(G, G.order); if (p.refused || (S.started && G.state === 'inPlace')) return null;
    return { x: G.x, z: G.z, way: p.path.slice(G.plan ? Math.max(1, G.leg) : 1), v: pace(led(G), G.order.kind === 'round'), at: 'foe' in G.order ? G.order.foe : null };
  }
  /**
   * Seconds until C strikes when the enemy walks too. He follows his way, and from the last stop but one he makes for where that enemy is by then.
   * On an attack another enemy who comes across his way is met just the same. Null when none of them is on the march: then the way alone counts.
   */
  function encounter(C: Army, p: Plan, stops: readonly [number, number][], v: number): number | null {
    const foe = comes(C.side, p.foe!), m = middle(foeArmies(C.side)[p.foe!] ?? []); if (!m) return null;
    const others = p.axis ? [] : E.S.commands[1 - C.side]!.map((_, k) => (k === p.foe ? null : comes(C.side, k))).filter(f => !!f); if (!foe && !others.length) return null;
    const him: [number, number] = foe ? [foe.x, foe.z] : m, off = p.axis ? [p.x - him[0], p.z - him[1]] : [0, 0], near = p.axis ? DONE_NEAR : hypot(p.x - him[0], p.z - him[1]) + 1;
    const walk = (q: [number, number], to: readonly number[], by: number): boolean => { const dx = to[0]! - q[0], dz = to[1]! - q[1], d = hypot(dx, dz); if (d <= by) { q[0] = to[0]!; q[1] = to[1]!; return true; } q[0] += dx / d * by; q[1] += dz / d * by; return false; };
    const me: [number, number] = [C.x, C.z], way = stops.slice(0, -1), all = [...(foe ? [{ f: foe, at: him, way: foe.way.slice() }] : []), ...others.map(f => ({ f, at: [f.x, f.z] as [number, number], way: f.way.slice() }))];
    for (let t = 0; t < 900; t++) {
      if (hypot(him[0] + off[0]! - me[0], him[1] + off[1]! - me[1]) <= near) return t + p.meets! - (foe?.at === C.i ? BOTH : 0);
      if (all.some(o => o.f !== foe && hypot(o.at[0] - me[0], o.at[1] - me[1]) <= near)) return t + p.meets!;
      for (const o of all) if (o.way.length && hypot(o.at[0] - me[0], o.at[1] - me[1]) > near && walk(o.at, o.way[0]!, o.f.v)) o.way.shift();
      if (way.length) { if (walk(me, way[0]!, v)) way.shift(); } else walk(me, [him[0] + off[0]!, him[1] + off[1]!], v);
    }
    return null;
  }

  /**
   * Seconds until C strikes the side of an enemy who is in a fight or on his way to one. He does not walk to the end of his way: he turns in as soon as he is beside the end of
   * the enemy's line, and that line comes on meanwhile. Null when the enemy just stands there, or he would not get beside him: then the way alone counts.
   */
  function arrives(C: Army, p: Plan, stops: readonly [number, number][], v: number): number | null {
    const G = general(1 - C.side, p.foe!), foe = comes(C.side, p.foe!), m = middle(footOf(foeArmies(C.side)[p.foe!] ?? [])); if (!m || (!foe && !(G ? G.hot : alone[1 - C.side]))) return null;
    const F = G && G.hot && G.foe !== null && G.order.kind !== 'hold' && G.order.kind !== 'fallBack' ? general(C.side, G.foe) : null, [ax, az] = p.axis!, him: [number, number] = [m[0], m[1]], me: [number, number] = [C.x, C.z], way = stops.slice(), his = foe ? foe.way.slice() : [];
    let fx = 0, fz = 0; for (const f of footOf(foeArmies(C.side)[p.foe!]!)) { fx += sin(f.a) * f.n; fz += cos(f.a) * f.n; } const fl = hypot(fx, fz) || 1; // his front
    const step = (q: [number, number], x: number, z: number, by: number): boolean => { const dx = x - q[0], dz = z - q[1], d = hypot(dx, dz); if (d <= by) { q[0] = x; q[1] = z; return true; } q[0] += dx / d * by; q[1] += dz / d * by; return false; };
    for (let t = 0; t < 600; t++) {
      const x = him[0] + ax * p.wide!, z = him[1] + az * p.wide!;
      const dx = me[0] - x, dz = me[1] - z, d = hypot(dx, dz) || 1;
      if ((me[0] - him[0]) * ax + (me[1] - him[1]) * az > p.wide! * BESIDE && d < TURN_AT && (dx * fx + dz * fz) / fl / d < TURN_SHUT) return t + TURN_RUN;
      if (!way.length) return null;
      if (step(me, way[0]![0], way[0]![1], v)) way.shift();
      if (F && F !== C) { if (hypot(F.x - him[0], F.z - him[1]) > PRESS) step(him, F.x, F.z, PRESS_PACE); }
      else if (his.length && step(him, his[0]![0], his[0]![1], foe!.v)) his.shift();
    }
    return null;
  }

  // ---------- orders ----------
  function orderArmy(side: Side, army: number, order: ArmyOrder): void {
    const C = general(side, army); if (!C || !order || E.S.over) return;
    const plan = planFor(C, order);
    if (plan.refused) { say(C, 'cannot'); speak(C); return; }
    give(C, order, plan); C.given = true; show(C);
  }
  function give(C: Army, order: ArmyOrder, plan: Plan | null): void {
    C.order = { ...order }; C.since = E.S.t; C.plan = plan; C.leg = 1; C.planT = C.awayT = E.S.t; C.standT = 0; C.placed = false; C.charge = false; C.volleyT = 0; C.calm = 0; C.metT = 0; C.inside = false; C.cover = null; C.over = false; C.mop = 'foe' in order && gone(C.side, order.foe);
    if (C.hot && (order.kind === 'round' || onWay(C)) && !tied(C)) C.hot = false; // he leaves the fight he stands beside
    if (E.S.started && C.state !== 'broken') {
      if (!C.hot) C.state = order.kind === 'hold' && plan && inPlace(C, plan) >= DONE_SHARE ? 'inPlace' : 'marching'; // at once, not when he next thinks
      C.eta = plan && C.state === 'marching' ? etaOf(C, plan) : null;
    }
    for (const u of led(C)) { u.guard = false; u.post = null; }
  }
  /** The share of his foot that stands in its place round `g`. */
  function inPlace(C: Army, g: Spot): number {
    const us = led(C), P = places(C, us), foot = footOf(us); return foot.filter(u => { const p = at(P.get(u) ?? [0, 0], g); return hypot(u.mx - p.x, u.mz - p.z) < DONE_NEAR; }).length / Math.max(1, foot.length);
  }
  /** The order is carried out or has come to nothing, and he goes over to another by himself. He says so. */
  function goOver(C: Army, order: ArmyOrder, kind: 'done' | 'cannot' | 'fellBack'): void {
    if (kind === 'done' && 'foe' in C.order && C.order.foe === C.faced && gone(C.side, C.faced)) C.faced = null; // that is what he says now
    say(C, kind); const plan = order.kind === 'hold' ? { x: order.x, z: order.z, a: C.a, path: [[C.x, C.z], [order.x, order.z]] as [number, number][], narrow: false } : planFor(C, order);
    give(C, order, plan.refused ? null : plan); C.over = order.kind === 'hold';
  }
  function previewArmy(side: Side, army: number, order: ArmyOrder): OrderPreview {
    const C = E.S && general(side, army); if (!C) return { eta: null, path: [], refused: 'broken' };
    const p = planFor(C, order); if (p.refused) return { eta: null, path: [], refused: p.refused };
    const foot = led(C).filter(u => u.T.cls === 'inf'); // out of the middle of a fight he cannot say when
    return { eta: C.hot && foot.filter(u => u.engaged).length > foot.length / 2 ? null : etaOf(C, p), path: p.path };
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
  /** Can a unit that runs still come back: by itself, or called by whoever holds the banner of its army? As in battle.ts. */
  const mayRally = (C: Army, u: Troop): boolean => u.state === 'routing' && !u.gaveUp && ((u.rallies < 2 && u.n >= u.start * 0.3) || (u.n >= u.start * 0.25 && !!E.bannerHolder(C.slot)));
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
    if (was === 'broken') return;
    C.lowT = C.men < C.start * BROKEN ? C.lowT + 1 : 0;
    if (C.lowT && (C.lowT >= BROKEN_TIME || C.units.reduce((n, u) => n + (mayRally(C, u) ? u.n : 0), C.men) < C.start * RALLIED)) { C.brokenT = S.t; for (const u of C.units) u.gaveUp = true; C.state = 'broken'; C.eta = null; say(C, 'broken'); C.order = { kind: 'hold', x: C.x, z: C.z }; C.plan = null; return; }
    const fights = C.hot && S.t - C.blowT < FIGHT_QUIET, waver = all.filter(u => u.waverT > 0).length, bad = fights && (ratio < HELP || waver >= Math.max(2, all.length * HELP_WAVER));
    const mood: ArmyState = !fights ? 'even' : bad ? 'help' : ratio < LOSE ? 'losing' : ratio > WIN && S.t - C.hotT > 20 ? 'winning' : 'even';
    if (mood !== C.mood) { C.mood = mood; C.moodT = S.t; }
    if (C.hot && !fights) C.state = C.order.kind === 'hold' || C.order.kind === 'support' ? 'inPlace' : 'marching';
    else if (C.hot) {
      const calm = was === 'waiting' || was === 'marching' || was === 'inPlace';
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
    if (C.state === 'broken') C.wants = C.wants.filter(w => w.kind === 'broken');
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
    Object.assign(C.view, { order: C.order, state: C.state, men: C.men, start: C.start, x: C.x, z: C.z, facing: C.a, balance: C.balance, foe: C.foe, eta: C.eta, helper: C.helper,
      set: C.state !== 'broken' && !!C.setT && E.S.t - C.setT >= SET_TIME, backed: isBacked(C), struck: Math.max(0, ...C.units.map(u => (u.n > 0 ? blow(u) / STRUCK : 0))) }); // those who run from it count too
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
      if (f.engaged && melee(f) && E.facingDot(f, u.mx, u.mz) < 0.1) sc *= 0.6; // he is busy and shows his side
      if (sc < bs && friendBetween(u, f)) sc *= 1.6;
      if (E.S.nav && !open(E.S.nav, u.mx, u.mz, f.mx, f.mz)) sc += 60;
      if (sc < bs) { bs = sc; best = f; }
    }
    return best;
  }
  function attack(u: Troop, f: Troop, T: Map<Troop, number>, run = false): void { u.guard = false; u.post = null; E.orderAttack([u], f); if (run) u.running = u.F.run; T.set(f, (T.get(f) ?? 0) + 1); }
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
  const worn = (u: Troop): boolean => u.waverT > 0 || u.morale < 5 || u.n <= u.start * (1 - WORN);
  /** Fresh units take the place of worn ones. `pool`: who can go in; `line`: whose fight it is, his own army's or that of the friend he supports. */
  function relieve(C: Army, pool: readonly Troop[], line: readonly Troop[], T: Map<Troop, number>): void {
    const S = E.S, busy = new Set(C.swaps.flatMap(w => [w.out, w.by])), fresh = pool.filter(u => !u.engaged && !busy.has(u) && !C.rest.has(u) && u.waverT <= 0 && u.morale >= 5);
    for (const u of [...line].filter(o => o.T.cls === 'inf' && E.fighting(o) && worn(o) && !busy.has(o)).sort((a, b) => a.n / a.start - b.n / b.start || a.id - b.id)) {
      const f = E.meleeFoe(u); if (!f || !ready(f)) continue;
      const by = fresh.filter(o => o.n / o.start >= u.n / u.start + FRESHER && dist(o, u) < 90).sort((a, b) => dist(a, u) - dist(b, u) || a.id - b.id)[0]; if (!by) continue;
      fresh.splice(fresh.indexOf(by), 1); attack(by, f, T); by.running = by.F.run; C.swaps.push({ out: u, by, t: S.t });
    }
  }
  /** He who is relieved goes once the other is there. */
  function change(C: Army): void {
    C.swaps = C.swaps.filter(({ out, by, t }) => {
      if (!ready(out) || !ready(by) || out.inHand || by.inHand) return false;
      if (!by.engaged && dist(out, by) > RELIEF_NEAR && E.S.t - t < RELIEF_WAIT) return true;
      if (!by.engaged && dist(out, by) > 40) return false; // he never came
      const D = E.S.generals.find(o => o.slot === out.host)!; for (const l of D.lines) if (l.includes(out)) l.splice(l.indexOf(out), 1);
      if (D.lines.length < 2) D.lines.push([]); D.lines[D.lines.length - 1]!.push(out); D.rest.set(out, E.S.t + REST);
      if (D === C) { for (const l of C.lines) if (l.includes(by)) l.splice(l.indexOf(by), 1); C.lines[0]!.push(by); C.lat.set(by, C.lat.get(out)!); }
      const x = out.mx - sin(D.a) * RELIEF_BACK, z = out.mz - cos(D.a) * RELIEF_BACK; out.guard = false; out.post = null;
      D.sent.set(out, { x, z, a: D.a }); E.moveTo(out, x, z, D.a, true, {}); return false;
    });
    for (const [u, t] of C.rest) if (!ready(u) || !C.hot || (E.S.t > t && !(u.waverT > 0 || u.morale < 5))) C.rest.delete(u);
  }
  /** Is there an enemy army close by that nobody fights? */
  function looms(C: Army): boolean {
    return foeArmies(C.side).some((us, k) => { if (k === C.foe) return false; const f = us.filter(u => u.T.cls === 'inf'), m = middle(f); return !!m && hypot(m[0] - C.x, m[1] - C.z) < LOOM && f.filter(u => u.engaged).length < f.length * 0.2; });
  }
  function fight(C: Army, us: readonly Troop[], foes: readonly Troop[], near: readonly [Troop, number][]): void {
    const T = taken(C.side), to = battleOrder(C, us, foes), first = new Set(C.lines[0]);
    relieve(C, us.filter(u => u.T.cls === 'inf' && !first.has(u)), us, T);
    // those behind join in when the first line has been at it for a while
    const late = E.S.t - C.hotT > COMMIT, spare = us.filter(u => u.T.cls === 'inf' && !first.has(u) && !C.rest.has(u) && !u.engaged && u.order.kind !== 'attack').length;
    let free = !late ? 0 : looms(C) ? spare - Math.ceil(spare / 2) : spare; const rush = C.inside || C.charge && C.order.kind === 'round';
    for (const u of us) {
      if (u.T.cls !== 'inf') continue;
      u.guard = false; u.post = null;
      if (u.form === 'testudo' || u.loose) E.applyLoose(u, 'normal', false);
      if (u.T.special && u.T.special !== 'testudo') E.formUp(u, foes as Troop[]);
      if (E.fighting(u)) continue;
      if (keeps(u)) { const d = dist(u, u.order.target!); if (d < 45 || !foes.some(f => !T.get(f) && !f.engaged && melee(f) && !f.T.mounted && dist(u, f) < d * 0.6)) continue; } // unless another comes at him first
      if (first.has(u)) { const f = pick(u, foes, T); if (f) { attack(u, f, T, rush); continue; } }
      else {
        if (C.rest.has(u)) continue;
        const f = pick(u, foes.filter(o => !T.get(o) && !o.engaged && melee(o) && o.order.kind === 'attack'), T, 80) ?? (free-- > 0 ? pick(u, foes, T) : null); if (f) { attack(u, f, T, rush); first.add(u); C.lines[0]!.push(u); continue; }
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
  function horse(C: Army, us: readonly Troop[], to: Map<Troop, Spot>, sp?: number, jog = false, clear = false): void {
    const S = E.S, A = S.ai[C.slot]!; A.engage = C.hot || clear; if (C.hot && !A.engageT) A.engageT = S.t; A.hold = !clear && C.order.kind !== 'attack' && C.order.kind !== 'round' && !flight[1 - C.side]; // riders hunt an enemy who gives up the field
    const reach = A.engage ? 170 : 130, foes = foesNear(us.filter(u => !u.T.mounted), C.side).filter(([, d]) => d < reach || !us.some(u => !u.T.mounted)).map(([f]) => f);
    A.wing = u => { const p = to.get(u); if (p && !(u.order.kind === 'move' && u.order.cavRide)) go(C, u, p, sp, jog || (!sp && hypot(p.x - u.mx, p.z - u.mz) > 40)); };
    for (const u of us) {
      if (u.order.kind === 'move' && u.order.auto) continue;
      if (u.T.cls === 'cav') E.cavThink(u, us as Troop[], [...foes], A); else if (u.T.cls === 'cap') guard(C, u, us, foes, to.get(u), sp, jog);
    }
  }
  /** The general rides behind his first line, where his men see him. He charges only with a guard that is strong enough, into an enemy who is busy, and pulls out again. */
  function guard(C: Army, u: Troop, us: readonly Troop[], foes: readonly Troop[], p: Spot | undefined, sp?: number, jog = false): void {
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
    if (p) go(C, u, p, sp, jog || (!sp && hypot(p.x - u.mx, p.z - u.mz) > 50));
  }
  /** The army stands on its ground: units keep their places, go for an enemy who comes right up, and come back. */
  function standFast(C: Army, us: readonly Troop[], near: readonly [Troop, number][]): void {
    const P = places(C, us), g = C.plan!, to = new Map([...P].map(([u, p]) => [u, at(p, g)])), T = taken(C.side), first = new Set(C.lines[0]), foes = near.filter(([, d]) => d < 200).map(([f]) => f);
    const left = foes.filter(f => gone(C.side, f.army ?? 0) && !E.kiting(f)), all = foeArmies(C.side), safe = left.length > 0 && [...new Set(left.map(f => f.army ?? 0))].reduce((n, k) => n + worth(all[k]!), 0) < worth(us) * CLEAR_IF && !near.some(([f, d]) => d < CLEAR_SAFE && !left.includes(f) && !E.kiting(f)), clear = safe ? left.filter(f => !f.T.mounted) : [], half = Math.ceil(us.filter(u => u.T.cls === 'inf').length / 2);
    let out = clear.length ? us.filter(u => u.T.cls === 'inf' && u.order.kind === 'attack').length : 0;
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
      const cur = u.order.kind === 'attack' ? u.order.target! : null, leash = cur && clear.includes(cur) ? CLEAR + 15 : first.has(u) ? HOLD_LEASH : HOLD_BACK + 20;
      if (cur && ready(cur) && hypot(cur.mx - p.x, cur.mz - p.z) < leash) continue;
      const run = out < half ? pick(u, clear.filter(o => hypot(o.mx - p.x, o.mz - p.z) < CLEAR && (T.get(o) ?? 0) < CLEAR_ON), T) : null; if (run) { attack(u, run, T); out++; continue; }
      const f = pick(u, first.has(u) ? foes.filter(o => hypot(o.mx - p.x, o.mz - p.z) < HOLD_REACH && (o.engaged || !!o.T.mis)) : foes.filter(o => !T.get(o) && !o.engaged && !E.kiting(o) && dist(u, o) < HOLD_BACK && near.some(([k, m]) => k === o && m < 60)), T);
      if (f) { attack(u, f, T); continue; }
      go(C, u, p, undefined, C.hot && hypot(p.x - u.mx, p.z - u.mz) > 20);
    }
    horse(C, us, to, undefined, false, safe);
  }

  // ---------- the computer in the commander's place ----------
  /** A commander looks round every CHIEF_EVERY ticks. He gives the same six orders a player gives, and leaves an army alone for CHIEF_WAIT seconds after an order, unless its general is through with it or an enemy comes round. */
  function chief(side: Side): void {
    const S = E.S, mine = S.generals.filter(C => C.side === side && C.state !== 'broken' && led(C).length), foes = foeArmies(side);
    const him = foes.map((us, k) => { const foot = footOf(us), m = middle(foot); return { k, us, x: m ? m[0] : 0, z: m ? m[1] : 0, busy: foot.filter(u => u.engaged).length > foot.length * 0.2, up: !!m && !gone(side, k) }; }).filter((f, i, l) => f.up || (!l.some(o => o.up) && f.us.length > 0)); // the remains of broken armies only when nobody else is left
    if (!him.length) return;
    const goal = (C: Army): number | null => (C.order.kind === 'attack' || C.order.kind === 'round' ? C.order.foe : C.hot ? C.foe : null), on = (k: number): number => mine.filter(C => goal(C) === k).length;
    const far = (C: Army, f: { x: number; z: number }): number => hypot(f.x - C.x, f.z - C.z);
    /** Nothing to do: he is through with his order, or he stands in reserve. */
    const idle = (C: Army): boolean => C.order.kind === 'hold' && (C.hot ? S.t - C.blowT > CHIEF_QUIET || S.t - C.busyT > CHIEF_SLOW : C.state === 'inPlace' || C.over), reserve = (C: Army): boolean => C.order.kind === 'support' && !C.inside && !C.hot;
    const tell = (C: Army, o: ArmyOrder): boolean => { const p = planFor(C, o); if (p.refused) return false; give(C, o, p); C.toldT = S.t; show(C); return true; };
    const may = (C: Army): boolean => S.t - C.toldT >= CHIEF_WAIT;
    /** Round the nearer open end of army k, if he can be there in good time. */
    const strike = (C: Army, k: number, most: number): boolean => {
      const ways = (['left', 'right'] as const).map(hand => ({ hand, p: planFor(C, { kind: 'round', foe: k, hand }) })).filter(w => !w.p.refused).map(w => ({ ...w, t: etaOf(C, w.p) })).sort((a, b) => a.t - b.t)[0];
      return !!ways && ways.t <= most && tell(C, { kind: 'round', foe: k, hand: ways.hand });
    };
    // 0. an enemy who only stands and waits is not just run into from the front: the nearest of his goes for one army, and another goes round its open end meanwhile.
    // Not when one of the enemy's armies is on the move or in reserve: he would be weaker everywhere while his own walks
    const stands = (k: number): boolean => { const G = general(1 - side, k); return !!G && !!G.setT && S.t - G.setT >= SET_TIME; };
    if (him.every(f => stands(f.k)) && !mine.some(C => C.hot || C.order.kind === 'round')) {
      const free = mine.filter(C => may(C) && C.order.kind !== 'fallBack'); let best: { C: Army; D: Army; k: number; hand: 'left' | 'right' } | null = null, bt = CHIEF_WIDE;
      if (free.length > 1) for (const f of him) {
        const D = free.reduce((a, b) => (far(b, f) < far(a, f) ? b : a));
        for (const C of free) if (C !== D) for (const hand of ['left', 'right'] as const) { const p = planFor(C, { kind: 'round', foe: f.k, hand }), t = p.refused ? 1e9 : etaOf(C, p); if (t < bt) { bt = t; best = { C, D, k: f.k, hand }; } }
      }
      if (best && tell(best.C, { kind: 'round', foe: best.k, hand: best.hand })) { if (goal(best.D) !== best.k) tell(best.D, { kind: 'attack', foe: best.k }); else best.D.toldT = S.t; }
    }
    // 1. an enemy army nobody looks after comes up to one of his: the reserve meets it, or else an army that stands idle, or the nearest that is not in a fight yet
    for (const f of him) {
      if (on(f.k) || !mine.some(C => far(C, f) < CHIEF_NEAR)) continue;
      const free = mine.filter(C => !C.hot && (reserve(C) || idle(C) || (may(C) && C.order.kind !== 'fallBack' && (goal(C) === null || on(goal(C)!) > 1)))).sort((a, b) => far(a, f) - (reserve(a) ? 200 : 0) - far(b, f) + (reserve(b) ? 200 : 0))[0];
      if (free) tell(free, { kind: 'attack', foe: f.k });
    }
    // 2. an army that has won or stands idle helps the friend who needs it most: from the side where that is quick, else straight on
    for (const C of mine) {
      if (!(idle(C) && may(C)) && !(C.over && !C.hot)) continue;
      const need = mine.filter(o => o !== C && o.hot && o.foe !== null && him.some(f => f.k === o.foe)).sort((a, b) => a.balance - b.balance)[0], k = need ? need.foe! : him.reduce((a, b) => (far(C, b) + on(b.k) * 150 < far(C, a) + on(a.k) * 150 ? b : a)).k;
      if (!(need && strike(C, k, CHIEF_ROUND))) tell(C, { kind: 'attack', foe: k });
    }
    // 3. the reserve strikes a flank as soon as the enemy has nobody left who is not in a fight
    if (him.every(f => f.busy)) for (const C of mine) {
      if (!reserve(C) || !may(C)) continue;
      const hot = mine.filter(o => o !== C && o.hot && o.foe !== null && S.t - o.hotT > 10).sort((a, b) => a.balance - b.balance);
      for (const o of hot) if (strike(C, o.foe!, CHIEF_ROUND)) break;
    }
  }
  /** Is enemy army k broken? */
  function gone(side: Side, k: number): boolean {
    const G = general(1 - side, k); if (G) return G.state === 'broken';
    let n = 0, all = 0; for (const u of E.S.units) if (u.side !== side && (u.army ?? 0) === k) { all += u.start; if (ready(u)) n += u.n; }
    return n < all * BROKEN;
  }

  /**
   * Once a second for each side with generals: is it finished? Every one of its armies must be broken. Then nobody of it takes an order any more, and what is left would stand
   * there until the other side had run down every man. So it gives up the field, unless it still has LAST_SHARE of the enemy's strength: then it is not beaten yet and goes for him.
   */
  const flight = [false, false];
  function finish(side: Side): void {
    const S = E.S, mine = S.generals.filter(C => C.side === side), units = S.units.filter(u => u.side === side && ready(u));
    if (!mine.length || !units.length || mine.some(C => C.state !== 'broken')) return;
    if (flight[side]) { for (const u of units) if (S.t >= u.leaveT!) E.rout(u); return; }
    const from = mine.reduce((a, b) => (b.brokenT > a.brokenT ? b : a));
    if (S.str[side] < S.str[1 - side]! * (S.t - from.brokenT > LAST_TIME ? 1 : LAST_SHARE)) {
      flight[side] = true;
      for (const u of units) u.leaveT = S.t + 1 + hypot(u.mx - from.x, u.mz - from.z) / NEWS;
      E.event(side, `What is left of ${S.armies[side]!.name} leaves the field`, 'flight'); return;
    }
    for (const C of mine) {
      if (!led(C).length || C.order.kind === 'attack') continue;
      const near = foeArmies(side).map((us, k) => ({ k, m: middle(us) })).filter(f => f.m).sort((a, b) => hypot(a.m![0] - C.x, a.m![1] - C.z) - hypot(b.m![0] - C.x, b.m![1] - C.z))[0]; if (!near) continue;
      const o: ArmyOrder = { kind: 'attack', foe: near.k }, p = planFor(C, o, undefined, true); if (!p.refused) { give(C, o, p); C.mop = true; }
    }
  }

  // ---------- set and struck ----------
  /** Since when the foot of a side without generals has been in a fight (0: it is not). */
  const alone = [0, 0];
  /** Where the middle of such a side is and how fast it has walked in the last seconds. */
  const walked = [{ x: 0, z: 0, vx: 0, vz: 0 }, { x: 0, z: 0, vx: 0, vz: 0 }];
  /** What is left of a blow into its side, in points of morale. */
  const blow = (u: Troop): number => (u.struckT === undefined ? 0 : STRUCK * Math.max(0, 1 - (E.S.t - u.struckT) / STRUCK_TIME));
  /** C comes into the side of enemy army k at f. If that army has been busy with somebody else for a while, the blow goes through it. */
  function strikes(C: Army, k: number, f: Troop): void {
    const S = E.S, G = general(1 - C.side, k), was = G && Math.max(...G.units.map(u => u.struckT ?? -1)), long = G ? G.hot && S.t - G.hotT > STRUCK_AFTER : !!alone[1 - C.side] && S.t - alone[1 - C.side]! > STRUCK_AFTER;
    if (long && S.units.some(o => o.side === C.side && o.host !== C.slot && ready(o) && o.engaged && (E.meleeFoe(o)?.army ?? 0) === k)) for (const o of S.units) if (o.side !== C.side && (o.army ?? 0) === k && dist(o, f) < STRUCK_R) o.struckT = S.t;
    if (G && Math.max(...G.units.map(u => u.struckT ?? -1)) !== was) { say(G, 'struck', C.i); show(G); }
  }
  /** Once a second for each army: is it set or backed, and what is left of a blow? */
  const isBacked = (C: Army): boolean => E.S.generals.some(o => C.state !== 'broken' && o.side === C.side && o !== C && o.order.kind === 'support' && o.order.friend === C.i && o.state !== 'broken' && hypot(o.x - C.x, o.z - C.z) < BACK_R);
  function hearts(C: Army): void {
    const S = E.S, set = C.order.kind === 'hold' && C.placed && C.state !== 'broken'; C.setT = set ? C.setT || S.t : 0;
    const back = isBacked(C) ? BACKED : 0;
    const P = C.setT && S.t - C.setT >= SET_TIME ? places(C, led(C)) : null;
    for (const u of C.units) { const p = P && u.T.cls === 'inf' && P.get(u), q = p && at(p, C.plan!); u.heart = back + (q && hypot(u.mx - q.x, u.mz - q.z) < HOLD_LEASH ? SET : 0) - blow(u); }
  }

  // ---------- the general thinks ----------
  function think(C: Army): void {
    const S = E.S, us = led(C), all = C.units.filter(ready), near = foesNear(all, C.side), foot = footOf(us);
    // is he in a fight?
    // on his way round he does not stop for enemies who are busy, or for bows: he is there to pass them
    const passes = onWay(C), share = inMelee(foot), front = foesNear(foot, C.side).filter(([f, d]) => !passes || (stops(f) && (d < TIED_NEAR || S.t - C.awayT > TIED_AWAY))), gap = front.reduce((m, [f, d]) => (E.kiting(f) ? m : Math.min(m, d)), 1e9);
    /** Are the enemies this near to his foot enough to stop the army? Those he goes for always are. */
    const enough = (r: number): boolean => { const by = front.filter(([f, d]) => d < r && !E.kiting(f)).map(([f]) => f); return by.some(f => 'foe' in C.order && (f.army ?? 0) === C.order.foe) || (by.length > 0 && worth(by) >= SMALL * worth(all)); };
    const touch = share > TIED;
    if (!C.hot && (touch || enough(MEET))) {
      meet(C, front);
    } else if (C.hot) {
      if (touch || enough(MEET_OVER)) C.calm = 0; else if (++C.calm >= MEET_CALM) { C.hot = false; C.charge = false; C.volleyT = 0; if (C.state !== 'broken') C.state = 'marching'; C.planT = -99; C.placed = false; }
    }
    if (!C.hot || share > 0) C.blowT = S.t; if (!C.hot || share > CHIEF_BUSY) C.busyT = S.t;
    judge(C, near); freed(C, foot, share); C.helper = helper(C); change(C);
    if (E.bannerHolder(C.slot) && S.rallyCd[C.slot]! <= 0) {
      const b = E.bannerHolder(C.slot)!, r = E.command(C.slot)[2]!;
      if (S.units.some(u => u.side === C.side && u.state === 'routing' && !u.gaveUp && u.n / u.start >= 0.25 && hypot(u.mx - b.x, u.mz - b.z) < r)) E.rally(C.slot);
    }
    for (const u of all) {
      if (!u.inHand) { C.left.delete(u); continue; }
      const l = C.left.get(u); if (!l || l[0] !== u.told || u.engaged || u.order.kind !== 'hold') { C.left.set(u, [u.told, S.t]); continue; }
      if (S.t - l[1] >= LEFT_TIME && near.some(([f, d]) => d < LEFT_NEAR && dist(u, f) < LEFT_NEAR)) say(C, 'asksBack');
    }
    if (C.hot && C.state === 'help' && C.men < C.start * SAVE && !C.saved && C.order.kind !== 'fallBack' && !S.stand[C.slot] && us.length) {
      const e = middle(near.filter(([, d]) => d < 90).map(([f]) => f)), d = e ? hypot(C.x - e[0], C.z - e[1]) || 1 : 0; C.saved = true;
      if (e) { const x = inside(C.x + (C.x - e[0]) / d * SAVE_BACK), z = inside(C.z + (C.z - e[1]) / d * SAVE_BACK), p = planFor(C, { kind: 'fallBack', x, z }); if (!p.refused && hypot(x - C.x, z - C.z) > 60) goOver(C, { kind: 'fallBack', x, z }, 'fellBack'); }
    }
    if (!us.length) { C.eta = null; hearts(C); speak(C); show(C); return; }
    closeUp(C, us);
    if (!C.hot && C.state !== 'broken' && C.key) fill(C);
    act(C, us, near, gap); hearts(C);
    speak(C); show(C);
  }
  /** The enemy army he fought is broken, and nobody else is near: he says once that he can be used elsewhere. */
  function freed(C: Army, foot: readonly Troop[], share: number): void {
    if (share > 0 && C.foe !== null) C.faced = C.foe;
    if (C.faced === null || C.state === 'broken' || share > 0 || (C.order.kind !== 'hold' && C.order.kind !== 'support') || C.inside || !gone(C.side, C.faced)) return;
    if (foesNear(foot, C.side).some(([f, d]) => !E.kiting(f) && d < (gone(C.side, f.army ?? 0) ? CLEAR : CLEAR_SAFE))) return;
    say(C, 'free', C.faced); C.faced = null;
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
      const p = planFor(C, o, C.plan?.axis, true); C.planT = S.t;
      if (p.refused) {
        if ((o.kind === 'attack' || o.kind === 'round') && p.refused === 'broken') { goOver(C, { kind: 'hold', x: C.x, z: C.z }, 'done'); return; }
        if (o.kind === 'round' && C.leg < (C.plan?.path.length ?? 9) - 1) { goOver(C, near.some(([f, d]) => (f.army ?? 0) === o.foe && d < 150) ? { kind: 'attack', foe: o.foe } : { kind: 'hold', x: C.x, z: C.z }, 'cannot'); return; }
        if (o.kind === 'support') { goOver(C, { kind: 'hold', x: C.x, z: C.z }, 'cannot'); return; }
        if (!C.plan) C.plan = { x: C.x, z: C.z, a: C.a, path: [[C.x, C.z]], narrow: false };
      } else if (!C.plan || hypot(p.x - C.plan.x, p.z - C.plan.z) > 15) { C.plan = p; C.leg = 1; }
    }
    if (o.kind === 'hold' || (C.placed && o.kind !== 'attack')) { hold(C, us, near); return; }
    if (o.kind === 'attack' || o.kind === 'round') {
      const foes = foeArmies(C.side)[o.foe]!;
      if (!foes.length || (!C.mop && gone(C.side, o.foe))) { goOver(C, { kind: 'hold', x: C.x, z: C.z }, 'done'); return; }
      if (o.kind === 'round') {
        const m = middle(footOf(us))!, p = C.plan!, M = middle(footOf(foes))!, beside = !p.axis || (m[0] - M[0]) * p.axis![0] + (m[1] - M[1]) * p.axis![1] > p.wide! * BESIDE;
        if (!C.charge && C.leg >= p.path.length - 1 && (hypot(m[0] - p.x, m[1] - p.z) < 45 || gap < STANDOFF)
          || !C.charge && beside && near.some(([f, d]) => d < 100 && (f.army ?? 0) === o.foe && f.engaged && f.T.cls === 'inf' && E.facingDot(f, m[0], m[1]) < 0.1)) { C.charge = true; C.hotT = S.t; }
        if (!C.charge) {
          if (!C.hot) { march(C, us); return; }
          const his = close(60).some(f => (f.army ?? 0) === o.foe); C.eta = null; // met on the way
          if (S.t - C.hotT > 12 && !tied(C)) { C.hot = false; C.calm = 0; C.awayT = S.t; march(C, us); return; } // they only stand near his way: he goes on
          if (his && S.t - C.hotT > 12) { goOver(C, { kind: 'attack', foe: o.foe }, 'cannot'); C.charge = true; }
          fight(C, us, close(130), near); return;
        }
        // a side is a side; and he who fights somebody else already is hit in it by anyone who does not come straight at him
        const hit = footOf(us).map(u => (u.engaged ? E.meleeFoe(u) : null)).find((f, i) => { if (!f || (f.army ?? 0) !== o.foe) return false; const u = footOf(us)[i]!, on = E.meleeFoe(f), to = f.order.kind === 'attack' ? f.order.target : null; return E.facingDot(f, u.mx, u.mz) < ((on && on.host !== C.slot) || (to && to.host !== C.slot && to.engaged && dist(f, to) < 30) ? CORNER : 0.3); }), struck = !!hit;
        if (hit) strikes(C, o.foe, hit);
        if (!C.metT && inMelee(footOf(us)) > 0) C.metT = S.t;
        if (struck || (C.metT && S.t - C.metT > TURN_IN) || S.t - C.hotT > TURN_MOST) { goOver(C, { kind: 'attack', foe: o.foe }, struck ? 'done' : 'cannot'); C.charge = true; }
      }
      const shots = us.some(u => u.T.mis && E.unitAmmo(u) > 0);
      const there = S.t - C.since > 5 && gap < STANDOFF + 40 && !footOf(us).some(u => u.moving || u.order.kind === 'move'); // they came to a stop a step too early
      if (!C.charge && gap >= STANDOFF + 40) C.volleyT = 0; // he has gone: after him
      if (!C.charge && (gap < STANDOFF || there)) { C.volleyT++; if (!shots || C.volleyT > VOLLEYS || gap < 55 || us.some(u => u.engaged)) C.charge = true; }
      if (C.charge || C.hot) { C.eta = null; if (!C.hot) meet(C, near); const his = near.filter(([f, d]) => (f.army ?? 0) === o.foe && d < 200).map(([f]) => f), by = close(90).filter(f => !his.includes(f)); fight(C, us, [...his, ...by], near); return; }
      if (C.volleyT) { if (C.state !== 'broken') C.state = 'even'; C.eta = VOLLEYS - C.volleyT; const to = battleOrder(C, us, foes); for (const u of us) if (u.T.cls === 'inf' && u.order.kind === 'move') E.halt(u); shooters(C, us, near.map(([f]) => f), to); horse(C, us, to); return; }
    } else if (o.kind === 'support' && backUp(C, us, general(C.side, o.friend)!, near)) return;
    else if (o.kind === 'fallBack' && stepBack(C, us, near)) return;
    else if (C.hot) { C.eta = null; fight(C, us, close(130), near); return; }
    march(C, us);
    if (o.kind === 'advance' || o.kind === 'fallBack') settled(C, us, gap, () => goOver(C, { kind: 'hold', x: C.plan!.x, z: C.plan!.z }, 'done'));
    else if (o.kind === 'support') settled(C, us, gap, () => { if (!C.said.has(`in${C.since}`)) { C.said.set(`in${C.since}`, S.t); say(C, 'inPlace'); } C.state = 'inPlace'; });
  }
  /** The reserve: he sends fresh units into the friend's fight for worn ones, and goes in with all his men when the friend is in trouble. */
  function backUp(C: Army, us: readonly Troop[], F: Army, near: readonly [Troop, number][]): boolean {
    const his = F.units.filter(ready), wave = his.filter(u => u.waverT > 0).length;
    if (!C.inside && F.hot && (F.state === 'losing' || F.state === 'help' || wave >= Math.max(2, his.length * 0.2) || (F.state !== 'winning' && E.S.t - F.hotT > SUPPORT_IN && !looms(C)))) { C.inside = true; if (!C.hot) { C.hot = true; C.hotT = E.S.t; C.calm = 0; } say(C, 'relieves', F.i); }
    if (C.inside && !F.hot && !C.hot) C.inside = false;
    if (C.inside) { C.eta = null; C.calm = 0; if (!F.hot) C.inside = false; const foes = foesNear(his.concat(us), C.side).filter(([, d]) => d < 120).map(([f]) => f); fight(C, us, foes, near); return true; }
    if (F.hot && !C.hot && !F.lines.slice(1).some(l => l.some(u => ready(u) && !worn(u)))) relieve(C, us.filter(u => u.T.cls === 'inf'), his.filter(u => !u.inHand), taken(C.side));
    return false;
  }
  /** Back in steps while the enemy is near: true as long as that is what he does. */
  function stepBack(C: Army, us: readonly Troop[], near: readonly [Troop, number][]): boolean {
    const S = E.S, g = C.plan!, foot = us.filter(u => u.T.cls === 'inf'), danger = worth(near.filter(([f, d]) => d < THREAT && melee(f)).map(([f]) => f)) >= worth(us) * SMALL, P = places(C, us);
    if (!foot.length || !near.length || (!danger && !C.hot)) { C.cover = null; return false; } // `near` is empty once no enemy is left who fights
    if (!C.cover) {
      // the line that covers is the one nearest to him; with one line, every other unit of it
      const free = foot.filter(u => !u.engaged);
      if (!free.length || foot.length < 2) { if (!C.said.has(`stuck${C.since}`)) { C.said.set(`stuck${C.since}`, S.t); say(C, 'cannot'); } return false; }
      const front = foot.filter(u => C.lines[0]!.includes(u)); C.cover = new Set(front.length < foot.length ? front : foot.filter((u, i) => u.engaged || (i % 2 === 0 && free.length > 1))); C.coverT = S.t;
      if (C.cover.size >= foot.length) C.cover.delete(free[0]!);
    }
    const cover = foot.filter(u => C.cover!.has(u)), walk = foot.filter(u => !C.cover!.has(u)), m = middle(cover.length ? cover : foot)!, e = near.reduce((a, b) => (b[1] < a[1] ? b : a))[0];
    const dx = g.x - m[0], dz = g.z - m[1], d = hypot(dx, dz) || 1, k = Math.min(1, STEP_BACK / d), a = atan2(e.mx - g.x, e.mz - g.z); C.a = a; g.a = a;
    const spot = (u: Troop): Spot => at([(P.get(u) ?? [0, 0])[0], 0], { x: m[0] + dx * k, z: m[1] + dz * k, a }), hurry = near.some(([, q]) => q < 70);
    C.eta = Math.round(d / (hurry ? 2.2 : 1.2)); if (!C.hot) C.state = 'marching';
    for (const u of cover) { u.guard = true; if (!u.engaged && u.order.kind !== 'hold') E.halt(u); if (!u.engaged) u.ta = atan2(e.mx - u.mx, e.mz - u.mz); }
    for (const u of walk) { u.guard = false; u.post = null; const p = spot(u); if (u.engaged && u.order.kind === 'move' && S.t < (u.order.disengage ?? 0)) continue; if (u.engaged) { C.sent.set(u, { ...p }); E.moveTo(u, p.x, p.z, a, true, {}); } else go(C, u, p, undefined, hurry); }
    const to = new Map(us.map(u => [u, at(P.get(u) ?? [0, -40], { x: m[0] + dx * k, z: m[1] + dz * k, a })]));
    for (const u of us) if (u.T.mis && !u.engaged && !(u.order.kind === 'move' && u.order.auto)) go(C, u, to.get(u)!, undefined, hurry);
    horse(C, us, to);
    const there = walk.filter(u => { const p = spot(u); return hypot(u.mx - p.x, u.mz - p.z) < 14; }).length;
    if (there >= walk.length * 0.7 || S.t - C.coverT > STEP_TIME) {
      if (d < STEP_BACK + 5) { // the last ones come in, and the army stands
        goOver(C, { kind: 'hold', x: g.x, z: g.z }, 'done'); return true;
      }
      C.cover = new Set(walk); C.coverT = S.t;
    }
    return true;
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
    C.a = a; if (C.state !== 'broken') { C.state = 'marching'; C.eta = etaOf(C, p, C.leg); }
    walkTo(C, us, { x, z, a }, p.narrow && !end);
  }
  function hold(C: Army, us: readonly Troop[], near: readonly [Troop, number][]): void {
    const P = places(C, us), foot = footOf(us), g = C.plan!, there = foot.filter(u => { const p = at(P.get(u) ?? [0, 0], g); return hypot(u.mx - p.x, u.mz - p.z) < DONE_NEAR; }).length;
    if (!C.hot) {
      const a = towards(C, g.x, g.z); if (Math.abs(angDiff(g.a, a)) > 0.6) g.a = a; // the enemy comes from somewhere else
      if (there >= foot.length * DONE_SHARE) { if (!C.placed) { C.placed = true; if (C.state !== 'broken') say(C, 'inPlace'); } if (C.state !== 'broken') C.state = 'inPlace'; C.eta = null; } else if (!C.placed) { march(C, us); return; }
    } else C.eta = null;
    C.a = g.a; standFast(C, us, near);
  }
  /** The battle starts: every army sets out at once, and says so. */
  function begin(): void {
    for (const C of E.S.generals) { const p = planFor(C, C.order); if (!p.refused) give(C, C.order, p); }
    for (const C of E.S.generals) show(C);
  }
  /** Every tick of a battle with generals. */
  function step(): void {
    const S = E.S; if (!S.generals.length || S.over) return;
    S.generals.forEach((C, k) => {
      if (S.tick % 30 === (k * 7) % 30) think(C); else if ((S.tick + k) % 6 === 0) show(C);
    });
    if (S.tick % 30 === 0) for (const sd of [0, 1] as const) if (!S.commands[sd].length) { // an enemy without generals
      let busy = false; for (const u of S.units) if (u.side === sd) { busy ||= u.engaged && u.T.cls === 'inf' && ready(u); if (u.struckT !== undefined) u.heart = -blow(u); }
      alone[sd] = busy ? alone[sd] || S.t : 0;
      const m = middle(S.units.filter(u => u.side === sd && ready(u))), w = walked[sd]!; if (m) { if (S.tick > 30) { w.vx += (m[0] - w.x - w.vx) * 0.4; w.vz += (m[1] - w.z - w.vz) * 0.4; } else w.vx = w.vz = 0; w.x = m[0]; w.z = m[1]; }
    }
    if (S.tick % 30 === 15) for (const sd of [0, 1] as const) finish(sd);
    for (const sd of [0, 1] as const) if (S.aiSides[sd] && S.commands[sd].length && S.tick % CHIEF_EVERY === 11 + sd * 40) chief(sd);
  }

  return { hosts, hostOf, setup, begin, step, orderArmy, previewArmy, takeUnits, giveBack, placeArmy };
}
