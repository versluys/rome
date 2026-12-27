// A city with a shut gate (issue #373): the gate and the axes, the hole in the wall and its rubble. Owned by the Sim agent.
//
// battle.ts calls this file from a few places, and only in a battle with `BattleConfig.siege`. Without one nothing here runs and no
// random number is drawn, so every other battle stays the same to the last bit. What the computer does with it is in siege-ai.ts.
import type { BreachView, EngineView, GateState, GateView, SiegeSpec, SiegeTarget, SiegeWork, Side, TunnelView, UnitType, Wall } from '../shared/battle';
import { atan2, cos, hypot, PI, sin } from './dmath';
import { blocked, clip, gateDepth, gateSide, nearWall, pieceAt, route, siegeNav, walk, WALL_CLEAR, without, type Gate, type Nav } from './walls';

// Every number in this file is a guess from docs/units/siege-options.md, or was tuned from there by measuring (docs/sim-spec.md, "Sieges").

/** Axes wear down CUT_RATE of the gate's strength a second with CUT_MEN men at it, and fewer men in proportion. More do not find room. They work within CUT_DEEP metres of it. */
export const CUT_RATE = 2.5, CUT_MEN = 40, CUT_DEEP = 5.5;
/** From the gate's line to the front rank of the unit that cuts it (metres). */
export const CUT_FRONT = 2;
/** Once the unit at the gate is down to this share of its men, or wavers, the next one that was sent there takes its place. */
export const CUT_WORN = 0.5;
/**
 * Units sent beyond a shut gate wait WAIT_FAR metres before it, where few arrows from inside reach them, and come up at a run to WAIT_BACK metres, out of reach of the stones,
 * WAIT_SOON seconds before it falls or when the unit with the axes is down to WAIT_WORN of its men. Those inside wait WAIT_BACK metres behind it.
 */
export const WAIT_BACK = 28, WAIT_FAR = 80, WAIT_SOON = 22, WAIT_WORN = 0.65;
/** Beside each other and behind each other (metres). The middle row stands one row further back, so that the way to the gate stays free. */
export const WAIT_SIDE = 32, WAIT_ROW = 18;
/** Men climb over the rubble of a fallen wall at this share of their pace, and nobody charges there. It lies this far to each side of the wall's line (metres). */
export const RUBBLE_PACE = 0.5, RUBBLE_DEEP = 4;
/** Whoever stands this near to a wall when it falls may die under it (metres), with this chance. */
export const FALL_NEAR = 5, FALL_KILLS = 0.35;

/**
 * The watch above the gate drops stones on enemies within STONE_DEEP metres of it, one every STONE_EVERY seconds on average, STONE_FALL seconds in the air. A stone
 * kills the man it comes down on with STONE_KILLS, half as often under the shields of a testudo.
 */
export const STONE_DEEP = 9, STONE_EVERY = 2.4, STONE_FALL = 1, STONE_KILLS = 0.5;
/**
 * In the lee of a shut gate arrows from the other side have to clear the wall and hit LEE times as often: within LEE_DEEP metres of it outside, and LEE_IN inside, where
 * they come from farther away. An arrow shot from 110 m comes down so flat that a wall of 6 m covers 16 m behind it.
 */
export const LEE_DEEP = 12, LEE = 0.5, LEE_IN = 16;
/** Arrows and javelins sent at the watch keep its heads down: each counts for up to 1, less from far away, and fades over PIN_FADE seconds. From PIN_DOWN on nobody up there throws a stone. */
export const PIN_DOWN = 15, PIN_FADE = 5, PIN_FAR = 250;
/**
 * Those who were sent to shoot at the watch stand this share of their range away. They shoot at it only while their own men are at the gate, and only until it is pinned
 * PIN_ENOUGH times over. For the rest they shoot at the enemies they can reach, and keep SHOOT_KEEP of their arrows for the watch until the gate is down.
 */
export const SHOOT_FROM = 0.72, PIN_ENOUGH = 1.5, SHOOT_KEEP = 0.5;
/** Height of the walk above the gate (metres). */
export const WATCH_HEIGHT = 7;
/** A jar of fire: seconds in the air, seconds until the next, the ground it sets on fire (radius, metres), how long that burns, and the chance a second that a man in it dies. */
export const JAR_FALL = 1, JAR_NEXT = 6, BLAZE_WIDE = 3.5, BLAZE_TIME = 8, BLAZE_KILLS = 0.06;
/**
 * The door for a sally shuts this long after the last friend is through (seconds), and never on anybody who stands within DOOR_CLEAR metres of its line. That is the doorway
 * and no more: with 3 m the garrison's own men behind it and the crew of the ram before it kept it open for minutes.
 */
export const DOOR_WAIT = 10, DOOR_CLEAR = WALL_CLEAR + 0.1;
/** The door opens for a unit that is this near to it (metres). */
export const DOOR_NEAR = 26;
/** With a ram at work before the gate the garrison is quicker: the door opens only for men this near to it (metres), and shuts so long after the last of them (seconds). */
export const DOOR_NEAR_RAM = 10, DOOR_WAIT_RAM = 2;
/** The attacker goes in by the small door only with at least two units, worth this many times the enemies within so many metres of it. */
export const DOOR_ODDS = 1.3, DOOR_ROUND = 45;
/** A sally looks for enemies this far round the gate or the engine it goes for (metres). */
export const SALLY_NEAR = 35;
/**
 * It does not go farther out than it can come back from: for an engine farther than SALLY_FAR metres from the gate it waits behind the door until that is nearer. It turns back
 * when it is down to SALLY_LOST of its men and the enemies round it (SALLY_ROUND metres) are stronger, or to SALLY_BLED and they are worth SALLY_ODD times as much. Not when the engine
 * it goes for is down to SALLY_NEARLY of its strength: then they finish it.
 */
export const SALLY_NEARLY = 0.6, SALLY_FAR = 60, SALLY_LOST = 0.5, SALLY_ROUND = 40, SALLY_BLED = 0.65, SALLY_ODD = 2.5;
/** It forms up this far before the door (metres), and goes on when four men in five are out, or after so many seconds. */
export const SALLY_FORM = 6, SALLY_TIME = 15;

/** The ram takes RAM_RATE of the gate's strength a second with a full crew of CREW men, and fewer in proportion. Under CREW_LEAST nothing moves. CREW_ROLL men roll it at full pace. */
export const RAM_RATE = 10, CREW = 24, CREW_LEAST = 8, CREW_ROLL = 16;
/** Strength of the ram and of the sappers' roof, how fast they roll (metres a second) and turn (radians a second). */
export const ENGINE_FULL = 500, ENGINE_PACE = 1.1, ENGINE_TURN = 0.35;
/** From the gate's line to the middle of the ram at work, and from the middle of an engine to the front rank of the unit behind it (metres). It turns onto the road to the gate RAM_ROAD metres before it. */
export const RAM_AT = 5.5, ENGINE_AHEAD = 7, RAM_ROAD = 30;
/** Where the crew stands under the roof: four files and six ranks, metres from its middle. */
const CREW_FILES = [-0.9, 0.9, -1.75, 1.75], CREW_RANK = 1.25;
/** Under the roof an arrow or a jar of fire kills this share of the men it would kill in the open. */
export const ROOF_COVER = 0.2;
/** Of the stones that come down on the roof this share does it harm, and how much. As rarely a man under it dies. */
export const ROOF_HIT = 0.25, ROOF_HURT = 20, ROOF_MAN = 0.12;
/** An engine on fire loses BURN of its strength a second. DOWSE_MEN men beside it put the fire out in DOWSE_TIME seconds, fewer take longer; they do not work meanwhile. */
export const BURN = 8, DOWSE_MEN = 12, DOWSE_TIME = 10;
/** Men of a sally at an engine: this many, twice as many as its own men there, set it on fire after TORCH_TIME seconds. Each of them hacks HACK of its strength away a second. */
export const TORCH_MEN = 5, TORCH_TIME = 3, HACK = 0.15;

/**
 * The sappers. Their roof stops ROOF_AT metres before the wall, at most ROOF_ASIDE metres to the side of the piece it was sent to, and they dig from there to the middle
 * of the piece: DIG_RATE metres a second with a full crew. Once the props burn the wall falls after PROPS seconds.
 */
export const ROOF_AT = 40, ROOF_ASIDE = 30, DIG_RATE = 0.15, PROPS = 60;
/** From half of the tunnel on (HEAR_FROM) a unit of the holder's foot that stands within HEAR_NEAR metres of its end for HEAR_TIME seconds hears them. While it stays they dig at DIG_AGAINST of their pace. */
export const HEAR_FROM = 0.5, HEAR_NEAR = 15, HEAR_TIME = 20, DIG_AGAINST = 0.5;
/** The attacker is told that they dig against his sappers, and again when they had stopped for longer than this (seconds). */
export const AGAINST_AGAIN = 30;
/** Nobody walks through an engine: a body with round ends, this long and wide from its middle (metres). A man is pushed out of it by at most ENGINE_PUSH metres a tick, and one who wants to the other side goes round the nearer end. */
export const ENGINE_LONG = 4.2, ENGINE_WIDE = 2.1, ENGINE_PUSH = 0.25;
/** When the gate falls, the units that worked at it go in, to this far behind it (metres), side by side with this much room. */
export const GO_IN = 25, GO_IN_SIDE = 30;
/**
 * Inside the walls a player's unit that has nothing to do goes at an enemy who is in there too: one that the player set in its place when he comes within ANSWER metres, any
 * other within ANSWER_FAR, as the computer's garrison does. Not one that was told to halt or to guard, and not the general.
 */
export const ANSWER = 45, ANSWER_FAR = 140;
/** Within this far from the gate a player's foot raises its shield wall by itself when it is about to fall (metres). */
export const BRACE = 80;
/** Skirmishers of the garrison whom nobody placed come to throw over the heads of the men who hold the broken gate, from this far behind it and to its side (metres). */
export const THROW_BACK = 30, THROW_SIDE = 16;
/** Once there is a way in, foot that is sent at an enemy inside runs from this far before the gate (metres). At a walk the units came to the gate one after the other. */
export const RUSH = 110;
/**
 * A siege in which nothing happens is not left like that: the computer's garrison marches out by itself. "Nothing" is less than CALM_LEAST in CALM_TIME seconds, counted in
 * shares: of all men killed, of the gate's strength, of a tunnel, and of CALM_ROLL metres that an engine rolls. If it is the weaker army it waits CALM_WEAK seconds.
 */
export const CALM_LEAST = 0.04, CALM_TIME = 240, CALM_WEAK = 360, CALM_ROLL = 200;
/** The last eight of the crew carry earth from the roof to a heap this far to its right (metres), CARRY seconds each way. */
export const HEAP = 8, CARRY = 7;

/** The ram or the sappers' roof: what the contract shows, and what this file remembers. */
export interface Engine extends Open<EngineView> {
  /** The unit that has it. */ u: Sq | null; /** How far the fire is put out, 0 to 1, and how long torches have been held to it. */ dowse: number; torch: number; /** It has been on fire before. */ burnt?: boolean;
  /** It stands where it works. */ there: boolean; /** The roof: where it stops, and the middle of the piece of wall it digs to. */ goal?: { x: number; z: number; tx: number; tz: number; face: number };
  tunnel?: Open<TunnelView>; /** How long somebody has listened at the right place (seconds), and when they last dug against it. */ hear: number; against?: number;
}

/** Something that falls from the gate, for Render: from (x, z) to (tx, tz), thrown at `t` and down at `land`. It stays in the list for 2 seconds after that. */
export interface Falling { readonly kind: 'stone' | 'jar'; readonly x: number; readonly z: number; readonly tx: number; readonly tz: number; readonly t: number; readonly land: number; down: boolean }
/** Ground that burns, for Render. */
export interface Blaze { readonly x: number; readonly z: number; readonly r: number; readonly until: number }

/** One man, as this file needs him. battle.ts makes him. */
export interface Man {
  readonly u: Sq; readonly side: Side; alive: boolean; state: string; x: number; z: number; a: number; vx: number; vz: number; readonly rad: number; hp: number;
  ammo: number; mcd: number; lunge: number; chg: number; fleeX: number; rank: number; file: number;
  /** Where a man in flight runs who cannot get home, and until when that holds. */ away?: { x: number; z: number; t: number } | null;
  /** His place at an engine. */ job?: { e: Engine; i: number } | null;
}
/** What a unit was told to do. `siege`: work at a gate or an engine. */
export interface Order { kind: string; x?: number; z?: number; target?: Sq; fa?: number; does?: SiegeWork['does']; auto?: boolean; /** The engine it is about. */ e?: Engine; /** A sally: when its men began to stream out, how many they were, and whether they are out. */ t?: number; n?: number; past?: boolean; /** A march home from a sally: it goes on until it is inside, whoever is at its heels. */ home?: boolean; disengage?: number; resume?: Order }
/** One unit, as this file needs it. */
export interface Sq {
  readonly id: number; readonly side: Side; readonly name: string; readonly T: UnitType; readonly K: { readonly val: number }; state: string; mlabel: string; morale: number;
  n: number; readonly start: number; killed: number; cx: number; cz: number; mx: number; mz: number; a: number; ta: number; readonly soldiers: Man[];
  order: Order; engaged: boolean; /** Seconds of a fight in which nobody can reach anybody. */ stale: number; moving: boolean; running: boolean; charged: boolean; runToggle: boolean; waverT: number; files: number; curFiles: number; depth: number;
  /** The player told it to keep its place (`guard`), or to halt. */ readonly guard: boolean; readonly halted: boolean; skirmish: boolean; /** The last order of the player set it in its place. */ readonly placed?: boolean; /** It has raised its shield wall by itself. */ braced?: boolean;
  homeX: number; homeZ: number; fire: number; form: string; readonly F: { readonly speed: number }; told: number; /** The engine it has. */ tow?: Engine | null; fireAtWill: boolean;
  /** Set by the computer (siege-ai.ts): the tick it dealt with this unit, the way into the city it uses or holds, and whether it saves its arrows for the watch. */ minded?: number; way?: number; saves?: boolean; gate: { k: number } | null; pContactN: number;
  /** Its place before a shut gate, while it waits there. */ wait?: { tick: number; col: number; row: number; sgn: number } | null;
}
/** The battle, as this file needs it. */
export interface Field {
  readonly t: number; readonly tick: number; readonly started: boolean; readonly over: boolean; readonly units: Sq[]; readonly soldiers: Man[]; readonly proj: object[]; walls: readonly Wall[]; nav: Nav | null;
  readonly aiSides: readonly boolean[]; siege?: Siege;
}
/** What the computer has in mind for one side (`S.ai`), or for one of the ways into the city it holds. */
export interface Plan { engage: boolean; engageT: number; hold?: boolean; sally?: boolean; manned?: boolean; key?: string; held?: { k: number; dir: number } | null; /** The way it holds (siege-ai.ts). */ way?: number }
/** What battle.ts lends to this file. */
export interface Host {
  S(): Field; half(): number; rnd(): number; H(x: number, z: number): number;
  event(side: number, text: string, kind?: string): void; kill(e: Man, by: Sq | null): void;
  halt(u: Sq): void; told(us: readonly Sq[], halted: boolean): void; moveAnchor(u: Sq, x: number, z: number, dt: number, attack: boolean): void; holdLine(u: Sq, dt: number, speed: number): void;
  moveTo(u: Sq, x: number, z: number, fa: number | undefined, run: boolean, extra?: object): void; unitWidth(u: Sq): number; orderAttack(us: readonly Sq[], target: Sq): void;
  /** The computer's standing army at one gate (battle.ts). */ standing(side: Side, me: readonly Sq[], foes: readonly Sq[], A: Plan): boolean; giveCharge(u: Sq, seconds: number): void; clampXY(v: number): number;
  /** What the ground leaves of a pace, on the way (dx, dz) from (x, z). */ ground(x: number, z: number, dx: number, dz: number): number; /** The next point on the way of something that rolls. */ way(e: object, x: number, z: number, tx: number, tz: number): [number, number];
  /** The enemy that unit u would shoot at by itself, and the order to its men to do it. */ shotAt(u: Sq): Sq | null; shootAt(u: Sq, target: Sq): void; /** Into its special formation. */ special(u: Sq): void; /** At him, without an order of the player. */ goAt(u: Sq, target: Sq): void;
  halfDepth(u: Sq): number; fitGate(u: Sq, g: Gate): void; unitAmmo(u: Sq): number; query(x: number, z: number, r: number, fn: (o: Man) => void): void;
}

type Open<T> = { -readonly [K in keyof T]: T[K] };
export interface SiegeGate extends Open<Omit<GateView, 'cutter'>> { state: GateState; /** The unit whose turn it is to cut. */ cutter: Sq | null; /** Strength it loses a second just now, and the men with axes at it. */ rate: number; axes: number; /** How hard the watch is shot at (PIN_DOWN). */ pin: number; /** Seconds until the next stone, and the times of the last jar and of the last friend at the door. */ stoneT: number; jarT: number; doorT: number }
/** `S.siege`: what the contract shows of it, and what this file remembers. */
export interface Siege {
  /** Whether the attacker may go in by the small door, and when that was looked at. */ press?: { tick: number; on: boolean };
  readonly gate: SiegeGate; engines: Engine[]; breaches: BreachView[]; readonly spec: SiegeSpec; /** The computer's garrison marches out by the door. */ march?: boolean; falling: Falling[]; blazes: Blaze[];
  /** The side of the gate's line where the attacker stands: +1 where its normal points, else -1. */ readonly out: number;
  /** How far the siege had come when something last happened (CALM_LEAST), when that was, how far engines have rolled, and how many orders the attacker has given. */ readonly calm: { sum: number; t: number; rolled: number; told: number };
}

export function siegeRules(B: Host) {
  const ready = (u: Sq) => u.state === 'ready', foot = (u: Sq) => !u.T.mounted;
  const the = (): Siege => B.S().siege!;
  /** The gate as the ways through the walls know it. */
  const way = (): Gate => B.S().nav!.gates[0]!;
  /** How far outside the gate's line a point lies (metres), below 0 inside, and how far to the side of its middle. */
  const out = (x: number, z: number) => gateDepth(way(), x, z) * the().out, side = (x: number, z: number) => gateSide(way(), x, z);
  /** The point so far outside the gate and to its side, and the way to face there: `into` the city or out of it. */
  const before = (d: number, k: number): [number, number] => { const g = way(), o = the().out; return [g.x + g.nx * d * o + g.tx * k, g.z + g.nz * d * o + g.tz * k]; };
  const facing = (into: boolean) => { const g = way(), o = the().out * (into ? -1 : 1); return atan2(g.nx * o, g.nz * o); };

  /** Which side of way k's line lies inside the city: +1 where its normal points, else -1. */
  function inward(k: number): number {
    const S = B.S(), N = S.nav!, g = N.gates[k]!, a = N.gates[0]!; if (!k) return -the().out;
    const o = the().out, x = g.x + g.nx * 8, z = g.z + g.nz * 8; // the walls are a ring: a little to one side of the hole one stands outside, and can walk to the ground before the gate
    return walk(N, x, z, a.x + a.nx * 10 * o, a.z + a.nz * 10 * o) <= walk(N, g.x - g.nx * 8, g.z - g.nz * 8, a.x + a.nx * 10 * o, a.z + a.nz * 10 * o) ? -1 : 1;
  }

  /** At the start of the battle, once the ways through the walls are known. Undefined when they leave no gap: then there is no gate to shut. */
  function make(spec: SiegeSpec | undefined): Siege | undefined {
    const S = B.S(), g = S.nav?.gates[0];
    if (!spec || !g) return undefined;
    // the gate that lies nearest to the middle of the field is the city's, if a list ever has more than one
    const gates = S.nav!.gates.slice().sort((a, b) => hypot(a.x, a.z) - hypot(b.x, b.z)), G = gates[0]!, full = Math.max(1, spec.gate);
    S.nav = siegeNav(S.walls, B.half(), gates, 'shut');
    return {
      gate: { x: G.x, z: G.z, width: G.width, state: 'shut', strength: full, full, eta: null, watch: true, jars: spec.jars ?? 2, cutter: null, rate: 0, axes: 0, pin: 0, stoneT: 0, jarT: -99, doorT: -99 },
      engines: [], breaches: [], spec, falling: [], blazes: [], calm: { sum: 0, t: 0, rolled: 0, told: 0 }, out: gateDepth(G, 0, -B.half()) > 0 ? 1 : -1, // side 0 comes from the south, as ever
    };
  }
  /** After the units are placed: the ram and the roof stand before a unit of foot each, the ram's nearest to the middle, the roof's next to it. */
  function engines(): void {
    const S = B.S(), Z = the(), g = Z.gate, mine = S.units.filter(u => u.side === 0 && u.n > 0 && foot(u)), inf = mine.filter(u => u.T.cls === 'inf');
    const line = (inf.length ? inf : mine).sort((a, b) => Math.abs(side(a.cx, a.cz)) - Math.abs(side(b.cx, b.cz)) || a.id - b.id);
    const kinds: EngineView['kind'][] = []; if (Z.spec.ram) kinds.push('ram'); if (Z.spec.roof) kinds.push('roof');
    kinds.forEach((kind, i) => {
      const u = line[i] ?? line[0] ?? null, free = u && !u.tow ? u : null;
      const e: Engine = { id: i, kind, x: g.x + (i ? 12 : -12), z: g.z, facing: facing(true), state: 'idle', unit: null, crew: 0, strength: ENGINE_FULL, full: ENGINE_FULL, fire: 0, eta: null, u: null, dowse: 0, torch: 0, there: false, hear: 0 };
      if (!free) { const [x, z] = before(160, i * 20); e.x = x; e.z = z; }
      Z.engines.push(e); if (free) { give(e, free); placed(free); }
    });
  }
  /** Before the start: its engine stands before unit u wherever it is put, crew and all. */
  function placed(u: Sq): void {
    const e = u.tow; if (!e || B.S().started) return;
    const k = B.halfDepth(u) + ENGINE_AHEAD; e.x = u.cx + sin(u.a) * k; e.z = u.cz + cos(u.a) * k; e.facing = u.a;
    man(e); for (const s of u.soldiers) if (s.job) { const [x, z] = place(s); s.x = x; s.z = z; }
  }

  /** The ways through the walls have changed. */
  function ways(): void {
    const S = B.S(); S.nav = siegeNav(S.walls, B.half(), S.nav!.gates, the().gate.state);
    for (const u of S.units) if (u.gate && S.nav!.gates[u.gate.k]?.shut) u.gate = null;
  }

  // ---------- the gate ----------
  function gateFalls(): void {
    const g = the().gate; g.strength = 0; g.rate = 0; g.eta = null; g.state = 'down'; g.cutter = null; g.watch = false;
    ways(); B.event(0, 'The gate is down!', 'gate');
    const into: Sq[] = [];
    for (const e of the().engines) if (e.kind === 'ram' && !over(e)) { const u = e.u; if (u && ready(u) && u.order.kind === 'siege') into.push(u); if (e.there) e.state = 'done'; leave(e); }
    for (const u of B.S().units) if (u.side === 0 && u.order.kind === 'move' && u.wait && u.wait.tick >= B.S().tick - 1 ) { // whoever waited for this goes in, at a run
      if (u.form !== 'phalanx') u.running = true;
      if (atDoor(u.order.x!, u.order.z!)) { const k = (u.wait.col || 0) * GO_IN_SIDE, [x, z] = before(-(GO_IN + B.halfDepth(u)), k); u.order.x = x; u.order.z = z; }
    }
    for (const u of B.S().units) if (u.order.kind === 'siege' && (!u.order.e || u.order.does === 'sally') && ready(u)) { if (u.order.does === 'cut') into.push(u); else if (u.order.does === 'sally') goHome(u); else B.halt(u); }
    goIn(into);
  }
  /**
   * Those who were sent to break the gate go in when it is down, the nearest in the middle, if another unit goes with them: one that worked there too, or was sent beyond the
   * gate and waits. Nobody storms a city alone: a single unit stops where it stands. Whoever was sent beyond the gate goes on by himself, and nobody else moves.
   */
  function goIn(us: Sq[]): void {
    const S = B.S(), g = the().gate, with_ = S.units.some(u => u.side === 0 && ready(u) && !us.includes(u) && (u.order.kind === 'move' || u.order.kind === 'attack') && u.wait && u.wait.tick >= S.tick - 1);
    if (S.aiSides[0] || (us.length < 2 && !with_)) { for (const u of us) B.halt(u); return; } // the computer sends its men in by itself within a second, the fresh ones first
    const d = (u: Sq) => hypot(u.mx - g.x, u.mz - g.z);
    us.sort((a, b) => d(a) - d(b) || a.id - b.id).forEach((u, i) => { const [x, z] = before(-(GO_IN + B.halfDepth(u)), (i % 2 ? 1 : -1) * Math.ceil(i / 2) * GO_IN_SIDE); B.moveTo(u, x, z, facing(true), true); });
  }
  /** Men with axes at the gate: in the ranks of a unit that cuts, close to it, and not in a fight. */
  function countAxes(): number {
    const g = the().gate; let k = 0;
    const u = g.cutter; if (!u || u.engaged) return 0;
    for (const s of u.soldiers) if (s.alive && s.state === 'form') { const d = out(s.x, s.z); if (d > 0 && d < CUT_DEEP && Math.abs(side(s.x, s.z)) < g.width / 2) { k++; if ((B.S().tick + s.file * 13 + s.rank * 29) % 60 < 10) s.lunge = 1; } }
    return Math.min(CUT_MEN, k);
  }
  // ---------- the watch above it ----------
  /** Enemies of the holder who stand under the gate. */
  const under = (): Man[] => { const g = the().gate; return B.S().soldiers.filter(s => { if (!s.alive || s.side !== 0 || s.state === 'rout') return false; const d = out(s.x, s.z); return d > 0 && d < STONE_DEEP && Math.abs(side(s.x, s.z)) < g.width / 2 + 3; }); };
  function drop(kind: Falling['kind'], x: number, z: number, fall: number): void {
    const S = B.S(), [fx, fz] = before(0.5, Math.max(-the().gate.width / 2, Math.min(the().gate.width / 2, side(x, z))));
    the().falling.push({ kind, x: fx, z: fz, tx: x, tz: z, t: S.t, land: S.t + fall, down: false });
  }
  function watchStep(dt: number): void {
    const S = B.S(), Z = the(), g = Z.gate;
    if (g.pin > 0) g.pin *= Math.max(0, 1 - dt / PIN_FADE);
    g.watch = g.state !== 'down' && g.pin < PIN_DOWN;
    if (g.watch && (g.stoneT -= dt) <= 0) {
      const men = under(); g.stoneT = STONE_EVERY * (0.5 + B.rnd());
      if (men.length) { const m = men[Math.floor(B.rnd() * men.length)]!; drop('stone', m.x + (B.rnd() - 0.5) * 0.8, m.z + (B.rnd() - 0.5) * 0.8, STONE_FALL); }
    }
    for (const f of Z.falling) if (!f.down && S.t >= f.land) { f.down = true; if (f.kind === 'stone') stoneLands(f); else jarLands(f); }
    if (Z.falling.length && S.t > Z.falling[0]!.land + 2) Z.falling.shift();
    if (Z.blazes.length && S.tick % 10 === 0) {
      Z.blazes = Z.blazes.filter(b => S.t < b.until);
      for (const b of Z.blazes) B.query(b.x, b.z, b.r, s => { if (s.alive && hypot(s.x - b.x, s.z - b.z) < b.r) { if (B.rnd() < BLAZE_KILLS / 3 * cover(s)) B.kill(s, null); else s.u.fire += 0.05; } });
    }
  }
  function stoneLands(f: Falling): void {
    let hit = null as Man | null, hd = 0.8;
    B.query(f.tx, f.tz, 1, s => { const d = hypot(s.x - f.tx, s.z - f.tz); if (s.alive && d < hd) { hd = d; hit = s; } });
    if (!hit) return;
    const m: Man = hit; m.u.fire += 1;
    if (cover(m) < 1) { if (B.rnd() < ROOF_HIT) hurt(m.job!.e, ROOF_HURT); else if (B.rnd() < ROOF_MAN) B.kill(m, null); return; }
    if (B.rnd() < STONE_KILLS * (m.u.form === 'testudo' ? 0.5 : 1)) B.kill(m, null);
  }
  function jarLands(f: Falling): void { for (const e of the().engines) if (hypot(e.x - f.tx, e.z - f.tz) < BLAZE_WIDE + 2) ignite(e); the().blazes.push({ x: f.tx, z: f.tz, r: BLAZE_WIDE, until: B.S().t + BLAZE_TIME }); }
  /** Where a jar would come down now: where the enemies under the gate stand thickest. Null when nobody is there. */
  function jarAt(): [number, number] | null {
    for (const e of the().engines) if (!over(e) && e.fire <= 0 && out(e.x, e.z) < STONE_DEEP + 3 && Math.abs(side(e.x, e.z)) < the().gate.width / 2 + 3) return [e.x, e.z];
    const men = under(); let best: [number, number] | null = null, bn = 0;
    for (let i = 0; i < men.length; i += Math.max(1, Math.floor(men.length / 12))) { const m = men[i]!, k = men.filter(o => hypot(o.x - m.x, o.z - m.z) < BLAZE_WIDE).length; if (k > bn) { bn = k; best = [m.x, m.z]; } }
    return best;
  }
  function mayFire(sd: Side): true | 'none' | 'wait' | 'empty' | 'down' {
    const S = B.S(), g = S.siege?.gate; if (!g || sd !== 1 || !S.started || S.over || g.state === 'down') return 'down';
    return g.jars < 1 ? 'none' : S.t - g.jarT < JAR_NEXT ? 'wait' : jarAt() ? true : 'empty';
  }
  function orderFire(sd: Side): void {
    if (mayFire(sd) !== true) return;
    const S = B.S(), g = S.siege!.gate, p = jarAt()!;
    g.jars--; g.jarT = S.t; drop('jar', p[0], p[1], JAR_FALL);
  }
  /** Do men of the attacker work at the gate, so that the watch has to be kept down? */
  const busy = (): boolean => { const Z = the(), c = Z.gate.cutter; return (!!c && out(c.mx, c.mz) < 25) || Z.engines.some(e => e.kind === 'ram' && !over(e) && !!e.u && out(e.x, e.z) < 14); };
  /** Men of unit u send what they have at the watch. */
  function shootWatch(u: Sq, dt: number): void {
    const S = B.S(), g = the().gate, M = u.T.mis!;
    for (const s of u.soldiers) {
      if (!s.alive || s.state !== 'form' || s.ammo <= 0 || (s.mcd -= dt) > 0 || g.pin > PIN_DOWN * PIN_ENOUGH) continue;
      const [x, z] = before(0, (B.rnd() - 0.5) * g.width), dx = x - s.x, dz = z - s.z, d = hypot(dx, dz) || 1, tf = d / M.hs, sy = B.H(s.x, s.z) + 1.5, ty = B.H(x, z) + WATCH_HEIGHT + (B.rnd() - 0.5) * 2;
      S.proj.push({ x: s.x, y: sy, z: s.z, vx: dx / tf, vy: (ty - sy + 0.5 * 9.81 * tf * tf) / tf, vz: dz / tf, kind: M.kind, u, atk: M.atk, ap: M.ap, tested: false, life: tf + 2 });
      s.ammo--; s.mcd = M.reload * (0.75 + B.rnd() * 0.5); s.a = atan2(dx, dz);
      g.pin += Math.max(0.3, 1 - d / PIN_FAR);
    }
  }

  // ---------- the ram, and the roof of the sappers ----------
  /** Nobody works at it or can harm it any more. */
  const over = (e: Engine) => e.state === 'burned' || e.state === 'done' || e.state === 'lit';
  function give(e: Engine, u: Sq): void { if (e.u) leave(e); if (u.tow) leave(u.tow); e.u = u; e.unit = u.id; u.tow = e; man(e); }
  /** Its unit lets go of it. */
  function leave(e: Engine): void {
    const u = e.u; if (!u) return;
    for (const s of u.soldiers) s.job = null;
    u.tow = null; e.u = null; e.unit = null; e.crew = 0;
    if (u.order.kind === 'siege' && u.order.does === 'bring' && ready(u)) B.halt(u);
  }
  /** Fills the places of its crew with the men of its unit who are nearest. */
  function man(e: Engine): void {
    const u = e.u!, used = new Set<number>(), free: Man[] = [];
    for (const s of u.soldiers) { if (!s.alive || s.state === 'rout') { s.job = null; continue; } if (s.job) used.add(s.job.i); else free.push(s); }
    if (used.size >= CREW || !free.length) return;
    const far = (s: Man) => hypot(s.x - e.x, s.z - e.z); free.sort((a, b) => far(a) - far(b));
    for (let i = 0, k = 0; i < CREW && k < free.length; i++) if (!used.has(i)) free[k++]!.job = { e, i };
  }
  /** Where a man of the crew has his place. */
  function place(s: Man): [number, number] {
    const { e, i } = s.job!;
    if (e.tunnel && e.state === 'working' && i >= CREW - 8 && Math.floor((B.S().t + i * 2.3) / CARRY) % 2) return [e.x + cos(e.facing) * HEAP - sin(e.facing) * (i % 4 - 1.5), e.z - sin(e.facing) * HEAP - cos(e.facing) * (i % 4 - 1.5)];
    const lx = CREW_FILES[i % 4]!, lz = (Math.floor(i / 4) - 2.5) * CREW_RANK, c = cos(e.facing), n = sin(e.facing);
    return [e.x + lx * c + lz * n, e.z - lx * n + lz * c];
  }
  /** Is he at his place, and not in a fight? */
  const atWork = (s: Man): boolean => { if (!s.job || !s.alive || s.state !== 'form') return false; const [x, z] = place(s); return hypot(s.x - x, s.z - z) < (s.job.e.tunnel ? HEAP + 3 : 3); };
  /** What a roof over his head leaves of the chance that an arrow or fire kills him. */
  /** What an arrow that comes down on this man is worth: under a roof, or in the lee of the shut gate. */
  function lee(s: Man): number {
    if (s.job) { const c = cover(s); if (c < 1) return c; }
    if (the().gate.state === 'down') return 1;
    const d = s.side ? -out(s.x, s.z) : out(s.x, s.z); return d > 0 && d < (s.side ? LEE_IN : LEE_DEEP) && Math.abs(side(s.x, s.z)) < the().gate.width ? LEE : 1;
  }
  const cover = (s: Man): number => (s.job && s.job.e.state !== 'burned' && hypot(s.x - s.job.e.x, s.z - s.job.e.z) < 5 ? ROOF_COVER : 1);
  function ignite(e: Engine): void { if (e.fire <= 0 && !over(e)) { e.fire = e.strength / BURN; e.dowse = 0; e.torch = 0; B.event(0, `${named(e)} is on fire${e.burnt ? ' again' : ''}!`, 'fire'); e.burnt = true; } }
  const named = (e: Engine) => (e.kind === 'ram' ? 'The ram' : "The sappers' roof");
  function hurt(e: Engine, by: number): void {
    if (over(e)) return;
    e.strength -= by; if (e.strength > 0) return;
    e.strength = 0; e.state = 'burned'; e.fire = 0; e.eta = null; delete e.tunnel; leave(e); B.event(0, `${named(e)} is lost`, 'engine');
  }
  /** Rolls e toward (x, z) as fast as its crew can. True once it stands there. */
  function roll(e: Engine, x: number, z: number, face: number | null, dt: number): boolean {
    const d = hypot(x - e.x, z - e.z);
    if (d < 0.3) { if (face !== null) e.facing = turned(e.facing, face, dt); return face === null || Math.abs(diff(e.facing, face)) < 0.1; }
    const [wx, wz] = B.way(e, e.x, e.z, x, z), dx = wx - e.x, dz = wz - e.z, l = hypot(dx, dz) || 1, want = d < 6 && face !== null ? face : atan2(dx, dz);
    e.facing = turned(e.facing, want, dt); e.state = 'rolling';
    if (e.crew < CREW_LEAST || (Math.abs(diff(e.facing, atan2(dx, dz))) > 0.6 && d > 3)) { e.eta = null; return false; }
    const v = ENGINE_PACE * Math.min(1, e.crew / CREW_ROLL) * B.ground(e.x, e.z, dx / l, dz / l), st = Math.min(l, v * dt);
    e.x += dx / l * st; e.z += dz / l * st; the().calm.rolled += st;
    const o = e.u!.order, far = o.kind === 'move' ? Math.max(0, walk(B.S().nav!, e.x, e.z, o.x!, o.z!) - B.halfDepth(e.u!) - ENGINE_AHEAD) : walk(B.S().nav!, e.x, e.z, x, z); // to where its unit was sent, not to the next step
    e.eta = far < Infinity ? far / Math.max(0.1, v) : null;
    return false;
  }
  const diff = (a: number, b: number) => { let d = b - a; while (d > PI) d -= 2 * PI; while (d < -PI) d += 2 * PI; return d; };
  const turned = (a: number, b: number, dt: number) => a + Math.max(-ENGINE_TURN * dt, Math.min(ENGINE_TURN * dt, diff(a, b)));
  function engineStep(e: Engine, dt: number): void {
    const S = B.S(), slow = (S.tick + e.id * 5) % 10 === 0;
    if (e.state === 'lit') { props(e, dt); return; }
    if (over(e)) { if (e.u) leave(e); return; }
    // its unit is gone, or was told to fight or to do something else: the engine stands where it is
    const u = e.u; if (u && (!ready(u) || u.order.kind === 'attack' || (u.order.kind === 'siege' && u.order.does !== 'bring') || (e.tunnel && u.order.kind === 'move'))) leave(e);
    if (e.u && slow) { man(e); let k = 0; for (const s of e.u.soldiers) if (atWork(s)) k++; e.crew = k; }
    if (!e.u && e.state !== 'ready') { e.state = 'idle'; e.eta = null; }
    if (slow) heat(e, dt * 10);
    if (e.fire > 0) { hurt(e, BURN * dt); if (over(e)) return; e.fire = e.strength / BURN; }
    if (e.tunnel) listen(e, dt);
    if (!e.u) return;
    const o = e.u.order;
    if (o.kind === 'siege' || e.tunnel) { if (!e.u.engaged || e.there) (e.kind === 'ram' ? ram : roof)(e, dt); }
    else if (!e.tunnel) { // it goes where its unit goes, a little ahead of it
      const k = B.halfDepth(e.u) + ENGINE_AHEAD, x = e.u.cx + sin(e.u.a) * k, z = e.u.cz + cos(e.u.a) * k;
      clip(S.nav!, e.u.cx, e.u.cz, x, z, RAM_AT); e.there = false;
      if (e.u.moving || hypot(S.nav!.x - e.x, S.nav!.z - e.z) > 4) roll(e, S.nav!.x, S.nav!.z, e.u.a, dt); else { e.state = 'idle'; e.eta = null; }
    }
  }
  /** Fire and torches at an engine, three times a second. */
  function heat(e: Engine, dt: number): void {
    let own = 0, foes = 0;
    B.query(e.x, e.z, 6, s => { if (!s.alive || s.state === 'rout' || hypot(s.x - e.x, s.z - e.z) > 6) return; if (s.side === 0) { if (s.state === 'form') own++; } else if (s.u.order.e === e) foes++; });
    if (foes) { hurt(e, HACK * Math.min(CREW, foes) * dt); if (foes >= TORCH_MEN && foes > 2 * own) { e.torch += dt; if (e.torch >= TORCH_TIME) ignite(e); } } else e.torch = 0;
    if (e.fire > 0 && own && foes <= own) { e.dowse += dt * Math.min(1, own / DOWSE_MEN) / DOWSE_TIME; if (e.dowse >= 1) { e.fire = 0; e.dowse = 0; B.event(0, `${named(e)}: the fire is out`, 'doused'); } }
  }
  /** Its men at work, less those who fight a fire. */
  const hands = (e: Engine) => (e.crew < CREW_LEAST ? 0 : Math.max(0, e.crew - (e.fire > 0 ? DOWSE_MEN : 0)));
  function ram(e: Engine, dt: number): void {
    const g = the().gate; if (g.state === 'down') { e.state = 'done'; e.eta = null; leave(e); return; }
    if (!e.there) {
      const d = out(e.x, e.z), k = side(e.x, e.z), [rx, rz] = before(RAM_ROAD, 0), [x, z] = before(RAM_AT, 0);
      if (d > RAM_ROAD + 1 || (Math.abs(k) > 2 && d > RAM_AT + 1)) { roll(e, rx, rz, null, dt); if (e.eta !== null) e.eta += RAM_ROAD / ENGINE_PACE; }
      else e.there = roll(e, x, z, facing(true), dt);
      return;
    }
    e.state = 'working'; e.eta = g.eta;
    if (hands(e)) for (const s of e.u!.soldiers) if (s.job && s.alive && (B.S().tick + s.job.i) % 75 < 4) s.lunge = 1;
  }
  function roof(e: Engine, dt: number): void {
    const p = e.goal; if (!p) { e.state = 'idle'; e.eta = null; return; }
    if (!e.there) { e.there = roll(e, p.x, p.z, p.face, dt); if (e.there) e.tunnel = { x: e.x, z: e.z, tx: p.tx, tz: p.tz, dug: 0, heard: false, countered: false, falls: null }; return; }
    const T = e.tunnel!; if (T.dug >= 1) { e.state = 'ready'; e.eta = null; return; }
    const v = DIG_RATE * hands(e) / CREW * (T.countered ? DIG_AGAINST : 1) / hypot(T.tx - T.x, T.tz - T.z);
    e.state = 'working'; T.dug = Math.min(1, T.dug + v * dt); e.eta = v > 0 ? (1 - T.dug) / v : null;
  }
  /** The holder's foot near the end of the tunnel hears them, and digs against them while it stays. Three times a second. */
  function listen(e: Engine, dt: number): void {
    const S = B.S(), T = e.tunnel!; if ((S.tick + e.id * 5) % 10) return;
    const at = T.dug >= HEAR_FROM && T.dug < 1 && S.units.some(u => u.side === 1 && foot(u) && ready(u) && !u.engaged && hypot(u.mx - T.tx, u.mz - T.tz) < HEAR_NEAR);
    if (!T.heard) { e.hear = at ? e.hear + dt * 10 : 0; if (e.hear >= HEAR_TIME) { T.heard = true; B.event(1, 'Digging can be heard under the wall', 'heard'); } }
    T.countered = T.heard && at;
    if (T.countered) { if (S.t - (e.against ?? -99) > AGAINST_AGAIN) B.event(0, 'They dig against the sappers', 'heard'); e.against = S.t; }
  }
  /** The props burn. Nothing stops it. */
  function props(e: Engine, dt: number): void {
    const T = e.tunnel!; T.countered = false; T.falls = Math.max(0, T.falls! - dt); e.eta = T.falls;
    if (T.falls > 0) return;
    e.state = 'done'; e.eta = null; T.falls = null; breach(T.tx, T.tz, 'sappers');
  }
  function orderLight(id: number): void {
    const S = B.S(), e = S.siege?.engines.find(k => k.id === id); if (!e || S.over || e.state !== 'ready' || !e.u || !e.crew || !e.tunnel) return;
    e.state = 'lit'; e.fire = 0; e.tunnel.falls = PROPS; leave(e); B.event(0, 'Smoke comes out of the ground before the wall', 'smoke');
  }
  /** Where the roof stops for a piece of wall: straight ahead of it, but not too far to the side, on the outside. Null when it cannot get there. */
  function digFrom(e: Engine, p: Wall): Engine['goal'] | null {
    const N = B.S().nav!, w = hypot(p.x2 - p.x1, p.z2 - p.z1), ux = (p.x2 - p.x1) / w, uz = (p.z2 - p.z1) / w, tx = (p.x1 + p.x2) / 2, tz = (p.z1 + p.z2) / 2, [fx, fz] = before(20, 0);
    let nx = -uz, nz = ux; const far = (x: number, z: number) => walk(N, x, z, fx, fz);
    if (far(tx - nx * 8, tz - nz * 8) < far(tx + nx * 8, tz + nz * 8)) { nx = -nx; nz = -nz; }
    const k = Math.max(-ROOF_ASIDE, Math.min(ROOF_ASIDE, (e.x - tx) * ux + (e.z - tz) * uz)), lim = B.half() - 30;
    for (const a of [k, k / 2, 0]) { const x = tx + nx * ROOF_AT + ux * a, z = tz + nz * ROOF_AT + uz * a; if (Math.abs(x) < lim && Math.abs(z) < lim && far(x, z) < Infinity && !nearWall(N, x, z, 20)) return { x, z, tx, tz, face: atan2(-nx, -nz) }; }
    return null;
  }
  /** The unit behind an engine: it follows, and stands a little back while the crew works. */
  function follow(u: Sq, e: Engine, dt: number): void {
    const k = B.halfDepth(u) + ENGINE_AHEAD, x = e.x - sin(e.facing) * k, z = e.z - cos(e.facing) * k, far = hypot(x - u.cx, z - u.cz);
    if (far > 1.5 || u.moving) B.moveAnchor(u, x, z, dt, true); else u.moving = false;
    u.ta = far > 15 ? atan2(x - u.cx, z - u.cz) : e.facing;
  }

  // ---------- the door ----------
  /** The door opens for a unit of the holder that wants out for a sally, or back in, and shuts behind it, but on nobody. */
  function doorStep(): void {
    const S = B.S(), g = the().gate; if (g.state === 'down' || S.tick % 10) return;
    let want = false; const rammed = the().engines.some(e => e.kind === 'ram' && e.there && e.u && e.state === 'working'), NEAR = rammed ? DOOR_NEAR_RAM : DOOR_NEAR;
    for (const u of S.units) {
      if (u.side !== 1 || !ready(u) || hypot(u.mx - g.x, u.mz - g.z) > 60) continue;
      let near = false, ins = 0, outs = 0; // of its men close by
      for (const s of u.soldiers) if (s.alive && hypot(s.x - g.x, s.z - g.z) < NEAR) { near = true; if (out(s.x, s.z) > 0) outs++; else ins++; }
      if (!near) continue;
      const sally = u.order.kind === 'siege' && u.order.does === 'sally' && !tooFar(u), home = !!u.wait && u.wait.tick >= S.tick - 1 && (u.wait.sgn > 0 || !!the().march);
      if ((sally && ins > 0) || home || (g.state === 'door' && ins > 0 && outs > 0)) want = true;
    }
    if (want) g.doorT = S.t;
    if (want && g.state === 'shut') { g.state = 'door'; ways(); }
    else if (g.state === 'door' && S.t - g.doorT > (rammed ? DOOR_WAIT_RAM : DOOR_WAIT) && !S.soldiers.some(s => s.alive && Math.abs(out(s.x, s.z)) < DOOR_CLEAR && Math.abs(side(s.x, s.z)) < g.width / 2)) { g.state = 'shut'; ways(); }
  }

  /** May this unit be the one at the gate? */
  const fit = (u: Sq) => ready(u) && u.order.kind === 'siege' && u.order.does === 'cut' && u.waverT <= 0;
  function gateStep(dt: number): void {
    const S = B.S(), g = the().gate; if (g.state === 'down') return;
    if (S.tick % 10 === 0) {
      const all = S.units.filter(fit), at = (u: Sq) => hypot(u.mx - g.x, u.mz - g.z);
      if (g.cutter && (!all.includes(g.cutter) || (g.cutter.n < g.cutter.start * CUT_WORN && all.some(u => u.n / u.start > g.cutter!.n / g.cutter!.start + 0.1)))) g.cutter = null;
      if (!g.cutter && all.length) g.cutter = all.reduce((a, b) => (worn(b) - worn(a) || at(b) - at(a)) < 0 ? b : a);
      g.axes = countAxes(); g.rate = CUT_RATE * g.axes / CUT_MEN;
      for (const e of the().engines) if (e.kind === 'ram' && e.there && e.state === 'working' && e.u) g.rate += RAM_RATE * hands(e) / CREW;
      g.eta = g.rate > 0 ? g.strength / g.rate : null;
    }
    g.strength -= g.rate * dt; if (g.eta !== null) g.eta = Math.max(0, g.eta - dt);
    if (g.strength <= 0) gateFalls();
  }
  const worn = (u: Sq) => (u.n < u.start * CUT_WORN ? 1 : 0);

  /**
   * Where u stands before the shut gate when it was sent beyond it: the free place nearest to it, in rows three abreast, on its own side of the gate.
   * It keeps the place until the gate opens or it is sent elsewhere. Also the way it faces there. Used by gateWay in battle.ts and by those who wait to cut.
   */
  function waitPlace(u: Sq): [number, number] {
    const S = B.S(), sgn = out(u.cx, u.cz) >= 0 ? 1 : -1;
    if (u.side === 1 && (sgn > 0 || the().march)) { u.wait = { tick: S.tick, col: 0, row: 0, sgn }; return before(sgn * (B.halfDepth(u) + 5), 0); } // back from a sally, or on its way out: right to the door
    if (!u.wait || u.wait.tick < S.tick - 1 || u.wait.sgn !== sgn) {
      const taken = S.units.filter(o => o !== u && o.side === u.side && o.wait && o.wait.tick >= S.tick - 1 && o.wait.sgn === sgn).map(o => o.wait!);
      let best = { tick: S.tick, col: 0, row: 0, sgn }, bd = 1e9;
      for (let row = 0; row < 8; row++) for (const col of [-1, 1, 0]) {
        if (taken.some(w => w.col === col && w.row === row)) continue;
        const [x, z] = spotOf(u, col, row, sgn), d = hypot(x - u.cx, z - u.cz) + row * WAIT_ROW * 2;
        if (d < bd && !nearWall(S.nav!, x, z, 6)) { bd = d; best = { tick: S.tick, col, row, sgn }; }
      }
      u.wait = best;
    }
    u.wait.tick = S.tick;
    return spotOf(u, u.wait.col, u.wait.row, sgn);
  }
  /** The gate falls soon, or the unit with the axes needs the next one: time to come up. */
  const soon = (): boolean => { const g = the().gate; return g.state === 'down' || (g.eta !== null && g.eta < WAIT_SOON) || (!!g.cutter && g.cutter.n < g.cutter.start * WAIT_WORN); };
  const spotOf = (u: Sq, col: number, row: number, sgn: number): [number, number] => before(sgn * ((sgn > 0 && u.side === 0 && !soon() ? WAIT_FAR : WAIT_BACK) + B.halfDepth(u) + (row + (col ? 0 : 1)) * WAIT_ROW), col * WAIT_SIDE);
  /**
   * May an attacker go in by the small door in the gate, which stands open for a sally? Not one unit alone, and not into a stronger enemy: at least two of them stand near it,
   * worth DOOR_ODDS times the enemies there who fight hand to hand. Otherwise the way to a place inside is shut for them, and they wait before the gate.
   */
  function pressing(): boolean {
    const S = B.S(), Z = the(); if (Z.press && S.tick - Z.press.tick < 15 && S.tick >= Z.press.tick) return Z.press.on;
    let own = 0, foes = 0, n = 0; const g = Z.gate;
    for (const u of S.units) if (ready(u) && !(u.T.mis && B.unitAmmo(u) > 0) && hypot(u.mx - g.x, u.mz - g.z) < DOOR_ROUND) { if (u.side === 0) { own += u.n * u.K.val; n++; } else foes += u.n * u.K.val; }
    Z.press = { tick: S.tick, on: n > 1 && own > DOOR_ODDS * foes }; return Z.press.on;
  }
  /** Is the way of u to (x, z) shut, though the small door in the gate is open? `gate`: the way through the walls it would take first. */
  const barred = (u: Sq, gate: number): boolean => u.side === 0 && the().gate.state !== 'down' && out(u.cx, u.cz) > 0 && ((gate === 0 && the().gate.state === 'door' && !pressing()) || (u.order.kind === 'move' && !u.tow && atDoor(u.order.x!, u.order.z!)));
  /** Right before the shut gate, under the stones: whoever is sent there wants in, and nobody waits there. */
  const atDoor = (x: number, z: number): boolean => { const d = out(x, z); return d > -4 && d < STONE_DEEP + 3 && Math.abs(side(x, z)) < the().gate.width / 2 + 2; };
  /** No way leads where u is sent: the next point on its way to its place before the gate, and it faces the gate there. */
  function wait(u: Sq): [number, number] {
    if (u.tow?.kind === 'ram' && u.order.kind === 'move') { u.order = { kind: 'siege', does: 'bring', e: u.tow }; return [u.cx, u.cz]; } // sent through the gate with the ram: it brings it there
    const [x, z] = waitPlace(u); if (u.side === 0 && soon() && hypot(x - u.cx, z - u.cz) > 6 && u.form !== 'phalanx') u.running = true;
    const h = route(B.S().nav!, u.cx, u.cz, x, z), px = h ? h.x : x, pz = h ? h.z : z;
    u.ta = hypot(x - u.cx, z - u.cz) < 25 ? facing(out(u.cx, u.cz) >= 0) : atan2(px - u.cx, pz - u.cz);
    return [px, pz];
  }

  // ---------- a hole in the wall ----------
  /** Does this point lie on the rubble of a hole? */
  function rubble(x: number, z: number): boolean {
    for (const b of the().breaches) {
      if (Math.abs(x - b.x) > b.width || Math.abs(z - b.z) > b.width) continue;
      const g = B.S().nav!.gates.find(k => hypot(k.x - b.x, k.z - b.z) < 1);
      if (g && Math.abs(gateDepth(g, x, z)) < RUBBLE_DEEP && Math.abs(gateSide(g, x, z)) < g.width / 2) return true;
    }
    return false;
  }
  /** What the ground and its load leave of a unit's pace. */
  const pace = (u: Sq) => (rubble(u.cx, u.cz) ? RUBBLE_PACE : 1) * (u.tow && u.order.kind !== 'siege' ? Math.min(1, ENGINE_PACE / ((u.running ? u.T.run : u.T.walk) * u.F.speed)) : 1);
  const wallPiece = (x: number, z: number): Wall | null => (B.S()?.siege && Number.isFinite(x) && Number.isFinite(z) ? pieceAt(B.S().walls, x, z, B.half())?.piece ?? null : null);
  /** The piece of wall at this point falls. */
  function breach(x: number, z: number, by: BreachView['by']): boolean {
    const S = B.S(), p = pieceAt(S.walls, x, z, B.half()); if (!p) return false;
    const { x1, z1, x2, z2 } = p.piece, mx = (x1 + x2) / 2, mz = (z1 + z2) / 2, w = hypot(x2 - x1, z2 - z1), ux = (x2 - x1) / w, uz = (z2 - z1) / w;
    S.walls = without(S.walls, p.wall, p.piece); ways();
    the().breaches.push({ x: mx, z: mz, width: w, t: S.t, by });
    for (const s of S.soldiers) {
      if (!s.alive || Math.abs((s.x - mx) * uz - (s.z - mz) * ux) > FALL_NEAR || Math.abs((s.x - mx) * ux + (s.z - mz) * uz) > w / 2) continue;
      if (B.rnd() < FALL_KILLS) { s.hp = 1; B.kill(s, null); }
    }
    B.event(0, 'The wall comes down!', 'wall');
    return true;
  }

  // ---------- men in flight ----------
  /** Where a man in flight runs when a shut gate keeps him from home: off the field at the nearest edge he can reach. Null when the usual way is free. */
  function flee(s: Man, x: number, z: number): { x: number; z: number } | null {
    const S = B.S(), N = S.nav!, H = B.half() + 25;
    if (s.away === undefined || (s.away && S.t > s.away.t) || (!s.away && (S.tick + s.file) % 30 === 0)) {
      s.away = null;
      if (blocked(N, s.x, s.z, x, z) && !route(N, s.x, s.z, x, z)) {
        let bd = 1e9;
        for (const [ex, ez] of [[H, s.z], [-H, s.z], [s.x, H], [s.x, -H]] as const) { const d = hypot(ex - s.x, ez - s.z); if (d < bd && !blocked(N, s.x, s.z, ex, ez)) { bd = d; s.away = { x: ex, z: ez, t: S.t + 8 }; } }
      }
    }
    return s.away ?? null;
  }

  // ---------- orders ----------
  /** Can u get from where it stands to the outside of the gate without going through it? */
  const reaches = (u: Sq, x: number, z: number) => walk(B.S().nav!, u.mx, u.mz, x, z) < Infinity;
  const secondsTo = (u: Sq, x: number, z: number) => walk(B.S().nav!, u.mx, u.mz, x, z) / u.T.walk;
  /** Nobody on foot is left on u's side: then riders get off their horses and take the axes, or the battle would never end. */
  const noFoot = (u: Sq) => !B.S().units.some(o => o.side === u.side && ready(o) && foot(o));
  function siegeWork(u: Sq, at: SiegeTarget): SiegeWork | null {
    const S = B.S(), Z = S.siege; if (!Z || !u || !ready(u) || S.over || !at) return null;
    const g = Z.gate;
    if (at.kind === 'gate') {
      if (g.state === 'down') return null;
      if (u.side === 1) return out(u.cx, u.cz) < 0 && prey(u) ? { does: 'sally', eta: null } : null;
      if (u.tow?.kind === 'ram') return { does: 'bring', eta: timeOf(u.tow) };
      if (u.T.mis && B.unitAmmo(u) > 0) return { does: 'shoot', eta: null };
      const [x, z] = before(4, 0); if (!reaches(u, x, z)) return null;
      if (foot(u) || noFoot(u)) return { does: 'cut', eta: secondsTo(u, x, z) + g.strength / (CUT_RATE * Math.min(1, u.n / CUT_MEN)) };
    }
    if (at.kind === 'engine') {
      const e = Z.engines.find(k => k.id === at.id); if (!e || over(e)) return null;
      if (u.side === 0) return e.u === u || !foot(u) || !reaches(u, e.x, e.z) ? null : { does: 'take', eta: secondsTo(u, e.x, e.z) };
      return { does: reaches(u, e.x, e.z) ? 'wreck' : 'sally', eta: null };
    }
    if (at.kind === 'wall') {
      const e = u.tow, p = e?.kind === 'roof' && !e.tunnel ? wallPiece(at.x, at.z) : null, to = p && digFrom(e!, p); if (!to) return null;
      return { does: 'bring', eta: hypot(to.x - e!.x, to.z - e!.z) / ENGINE_PACE + hypot(to.x - to.tx, to.z - to.tz) / DIG_RATE * CREW / Math.max(1, Math.min(CREW, u.n)) + PROPS };
    }
    return null;
  }
  /** Seconds until the ram that u has breaks the gate. */
  const timeOf = (e: Engine) => (e.there ? 0 : hypot(e.x - the().gate.x, e.z - the().gate.z) / ENGINE_PACE) + the().gate.strength / RAM_RATE;
  /** The nearest enemy unit outside for a sally at the gate, or at engine `e`. */
  function prey(u: Sq, e?: Engine): Sq | null {
    const S = B.S(), g = e ?? the().gate; let best: Sq | null = null, bd = 1e9;
    for (const o of S.units) { if (o.side === u.side || !ready(o) || out(o.mx, o.mz) < 0 || hypot(o.mx - g.x, o.mz - g.z) > SALLY_NEAR) continue; const d = hypot(o.mx - u.cx, o.mz - u.cz); if (d < bd) { bd = d; best = o; } }
    return best;
  }
  /** Go for unit f, and charge it from 12 m, as an attack order does. */
  function goAt(u: Sq, f: Sq, dt: number): void {
    let n: Man | null = null, bd = 1e9; for (const s of f.soldiers) if (s.alive) { const d = hypot(s.x - u.cx, s.z - u.cz); if (d < bd) { bd = d; n = s; } }
    if (!n) return;
    const dx = n.x - u.cx, dz = n.z - u.cz, shut = blocked(B.S().nav!, u.cx, u.cz, n.x, n.z), stand = shut ? 0 : B.halfDepth(u) + u.T.reach * 0.6, d = bd || 1;
    u.running = u.form !== 'phalanx'; if (!shut) u.ta = atan2(dx, dz);
    B.moveAnchor(u, n.x - dx / d * stand, n.z - dz / d * stand, dt, true);
    if (!shut && bd - B.halfDepth(u) < 12 && !u.charged && u.running) { u.charged = true; B.giveCharge(u, u.T.mounted ? 4 : 2.5); }
  }
  /**
   * A sally: up to the door, out, at the enemy, and home when there is nobody left to go for. In a column the riders would be 60 m long at a door this
   * narrow, and the first enemy would stop all of them in it. So the unit forms up outside and its men stream through to their places, each for himself.
   */
  function sally(u: Sq, dt: number): void {
    const g = the().gate, o = u.order, d = B.halfDepth(u);
    if (!o.past && out(u.cx, u.cz) > 0 && !u.engaged && o.t === undefined) o.past = true; // it stands outside already
    if (!o.past) {
      if (o.t === undefined) {
        const [x, z] = before(-(d + 4), 0); u.running = u.form === 'normal'; B.moveAnchor(u, x, z, dt, true); u.ta = facing(false);
        if (o.e ? over(o.e) : !prey(u)) { goHome(u); return; }
        if (tooFar(u)) return; // it is too far out: they wait for it behind the door
        if (g.state === 'shut' || hypot(u.cx - x, u.cz - z) > 6) return;
        o.t = B.S().t; o.n = u.n;
      }
      const p = before(d + SALLY_FORM, 0); u.cx = p[0]; u.cz = p[1]; u.ta = u.a = facing(false); u.moving = true; u.running = true;
      let n = 0; for (const s of u.soldiers) if (s.alive && out(s.x, s.z) > 1) n++;
      if (n < u.n * 0.8 && B.S().t - o.t < SALLY_TIME) return;
      o.past = true; u.charged = false;
    }
    if ((o.e && over(o.e)) || losing(u)) { goHome(u); return; } // it is done, whoever still fights there, or they are being cut down
    if (u.engaged) { u.moving = false; B.holdLine(u, dt, 0.6); return; }
    wreck(u, dt);
  }
  /** The engine it goes for is still too far out. */
  const tooFar = (u: Sq): boolean => !u.order.past && u.order.t === undefined && !!u.order.e && out(u.order.e.x, u.order.e.z) > SALLY_FAR;
  /** A sally that had better come home, looked at three times a second. */
  function losing(u: Sq): boolean {
    if ((B.S().tick + u.id) % 10 || the().march) return false;
    const e = u.order.e; if (e && e.strength < e.full * SALLY_NEARLY) return false;
    let foes = 0; for (const o of B.S().units) if (o.side !== u.side && ready(o) && !(o.T.mis && B.unitAmmo(o) > 0) && hypot(o.mx - u.mx, o.mz - u.mz) < SALLY_ROUND) foes += o.n * o.K.val;
    const own = u.n * u.K.val, left = u.n / (u.order.n ?? u.start); return (left < SALLY_LOST && foes > own) || (left < SALLY_BLED && foes > SALLY_ODD * own);
  }
  /** Outside: at the enemy who guards the engine, then with torches at the engine until it is gone. */
  function wreck(u: Sq, dt: number): void {
    const e = u.order.e, f = prey(u, e);
    if (!e) { if (f) goAt(u, f, dt); else goHome(u); return; }
    if (over(e)) { goHome(u); return; }
    const d = hypot(e.x - u.cx, e.z - u.cz), guard = f && hypot(f.mx - e.x, f.mz - e.z) < SALLY_NEAR / 2 + 6;
    if (guard && e.fire <= 0) { goAt(u, f, dt); return; }
    if (d > 1.5) { u.running = true; u.ta = atan2(e.x - u.cx, e.z - u.cz); B.moveAnchor(u, e.x, e.z, dt, true); } else u.moving = false;
  }
  function goHome(u: Sq): void { B.moveTo(u, u.homeX, u.homeZ, facing(false), true, { home: true }); }
  /**
   * Whoever goes home from a sally goes on until he is inside. Without this the first enemy who came near on the way made him stop and stand there for good, just out of
   * reach, with the door open behind him. Only in the door itself he turns and fights, and goes on when nobody can reach anybody any more.
   */
  function homeward(u: Sq): void {
    const o = u.order; if (!ready(u) || u.side !== 1) return;
    if (o.kind === 'hold' && o.resume?.home && u.stale > 3) { u.order = { ...o.resume, disengage: B.S().t + 1 }; return; }
    if (o.kind === 'move' && o.home && out(u.cx, u.cz) > -B.halfDepth(u)) o.disengage = B.S().t + 1;
  }
  function orderSiege(us: readonly Sq[], at: SiegeTarget): void {
    if (!B.S().siege || !Array.isArray(us)) return;
    const aim = at?.kind === 'engine' ? B.S().siege!.engines.find(k => k.id === at.id) : undefined;
    if (aim && us.length > 1 && us[0]!.side === 0) { const k = aim, d = (u: Sq) => hypot(u.mx - k.x, u.mz - k.z); us = us.filter(u => siegeWork(u, at)).sort((a, b) => d(a) - d(b) || a.id - b.id).slice(0, 1); } // one unit takes it, the nearest
    for (const u of us) {
      const w = siegeWork(u, at); if (!w) continue;
      let e = aim; // of this unit alone: whoever is ordered in the same breath as the ram's unit does not bring the ram
      if (w.does === 'bring') { e = u.tow!; if (at.kind === 'wall') { e.goal = digFrom(e, wallPiece(at.x, at.z)!)!; e.there = false; } }
      B.told([u], false); if (u.order.kind !== 'siege') B.halt(u);
      u.order = { kind: 'siege', does: w.does, ...(e && { e }) }; u.running = u.runToggle; u.wait = null;
    }
  }
  function orderDrop(us: readonly Sq[]): void { if (B.S().siege && Array.isArray(us)) for (const u of us) if (u.tow) { const e = u.tow; B.told([u], false); leave(e); } }
  function orderBreach(x: number, z: number): void { const S = B.S(); if (S.siege?.spec.trial && !S.over && Number.isFinite(x) && Number.isFinite(z)) breach(x, z, 'trial'); }

  /** One tick of a unit whose order is work at the gate. */
  function work(u: Sq, dt: number): void {
    const Z = the(), g = Z.gate, o = u.order;
    if (o.does === 'sally') { sally(u, dt); return; }
    if (o.does === 'bring' && o.e) { if (u.engaged && !(u.n <= CREW)) { u.moving = false; B.holdLine(u, dt, 0.6); } else follow(u, o.e, dt); return; }
    if (u.engaged) { u.moving = false; B.holdLine(u, dt, 0.6); return; }
    if (o.does === 'shoot') {
      if (g.state === 'down' || B.unitAmmo(u) <= 0) { B.halt(u); return; }
      const d = hypot(u.cx - g.x, u.cz - g.z), R = u.T.mis!.range, dx = g.x - u.cx, dz = g.z - u.cz;
      if (d > R * 0.9 || (u.moving && d > R * SHOOT_FROM + 1)) { const k = (d - R * SHOOT_FROM) / d; B.moveAnchor(u, u.cx + dx * k, u.cz + dz * k, dt, true); } else u.moving = false;
      u.ta = atan2(dx, dz); if (u.moving) return;
      const all = u.soldiers.length * u.T.mis!.ammo, foe = u.fireAtWill && B.unitAmmo(u) > all * SHOOT_KEEP && (!busy() || g.pin > PIN_DOWN * PIN_ENOUGH) ? B.shotAt(u) : null;
      if (foe) B.shootAt(u, foe); else if (busy()) shootWatch(u, dt);
      return;
    }
    if (o.does === 'wreck') { wreck(u, dt); return; }
    if (o.does === 'take') {
      const e = o.e!; if (over(e)) { B.halt(u); return; }
      const near = hypot(u.mx - e.x, u.mz - e.z) < B.halfDepth(u) + ENGINE_AHEAD + 5;
      if (near) { const fresh = e.kind === 'ram' ? the().gate.state !== 'down' : !!e.goal; give(e, u); if (fresh) u.order = { kind: 'siege', does: 'bring', e }; else B.halt(u); return; }
      u.ta = atan2(e.x - u.cx, e.z - u.cz); B.moveAnchor(u, e.x, e.z, dt, true); return;
    }
    if (o.does === 'cut') {
      if (g.state === 'down') { B.halt(u); return; }
      if (g.cutter !== u) { const [x, z] = wait(u); B.moveAnchor(u, x, z, dt, true); return; }
      const [x, z] = before(CUT_FRONT + B.halfDepth(u), 0), d = hypot(x - u.cx, z - u.cz);
      if (d < 60) B.fitGate(u, { ...way(), half: g.width / 2 - WALL_CLEAR });
      B.moveAnchor(u, x, z, dt, true);
      if (d < 30) u.ta = facing(true); else u.ta = atan2(x - u.cx, z - u.cz);
    }
  }

  // ---------- the engines are in the way ----------
  /**
   * After all moving and pushing in a tick: nobody stands in the ram but its crew, and no enemy in the sappers' roof. Its own side may walk through that one: it stands on
   * the way of the units that come up from the side, and men who hung behind it slowed them all. A burned engine is a heap that one walks over.
   */
  function block(): void {
    const long = ENGINE_LONG - ENGINE_WIDE;
    for (const e of the().engines) {
      if (e.state === 'burned') continue;
      const c = cos(e.facing), n = sin(e.facing);
      B.query(e.x, e.z, ENGINE_LONG + 1, s => {
        if (!s.alive || s.job?.e === e || (e.kind === 'roof' && s.side === 0)) return;
        const dx = s.x - e.x, dz = s.z - e.z, lx = dx * c - dz * n, lz = dx * n + dz * c, k = Math.max(-long, Math.min(long, lz)), r = ENGINE_WIDE + s.rad, d = hypot(lx, lz - k);
        if (d >= r) return;
        const sd = lx < 0 || (lx === 0 && s.file % 2) ? -1 : 1, ux = d > 0.01 ? lx / d : sd, uz = d > 0.01 ? (lz - k) / d : 0, st = Math.min(ENGINE_PUSH, r - d);
        let px = ux * st, pz = uz * st; // out of it, and round it if he wants to the other side
        if (s.state !== 'fight') { const vx = s.vx * c - s.vz * n, vz = s.vx * n + s.vz * c, on = -(vx * ux + vz * uz); if (on > 0.2) { const w = Math.min(0.05, on / 30); if (Math.abs(lz) <= long) pz += (Math.abs(vz) > 0.3 ? Math.sign(vz) : lz < 0 ? -1 : 1) * w; else px += sd * w; } }
        s.x += px * c + pz * n; s.z += pz * c - px * n;
      });
    }
  }

  // ---------- an enemy inside the walls ----------
  /**
   * Foot of a player's garrison that knows the shield wall raises it by itself, once, when the enemy is about to come in, as the computer's does. Only a unit that stands in the
   * city without anything to do, and never again: what the player does with it afterwards stays.
   */
  function brace(): void {
    const S = B.S(); if (S.tick % 15 || S.aiSides[1] || !(soon() || the().breaches.length)) return;
    for (const u of S.units) if (u.side === 1 && !u.braced && ready(u) && u.T.special === 'wall' && u.form === 'normal' && !u.engaged && u.order.kind === 'hold' && out(u.mx, u.mz) < 0 && hypot(u.mx - the().gate.x, u.mz - the().gate.z) < BRACE) { u.braced = true; B.special(u); }
  }
  /** Twice a second, for the units of a player: the computer sees to its own. Those who are sent in run, and those who stand idle inside the walls go at the enemies in there. */
  function answer(): void {
    const S = B.S(), N = S.nav!; if (S.tick % 15 || (the().gate.state !== 'down' && !the().breaches.length)) return;
    for (const u of S.units) {
      if (S.aiSides[u.side] || !ready(u) || u.engaged) continue;
      const d0 = out(u.mx, u.mz), o = u.order, shots = u.T.mis && B.unitAmmo(u) > 0;
      if (u.side === 0 && d0 > 0) { if (o.kind === 'attack' && !shots && !u.T.mounted && u.form === 'normal' && d0 < RUSH && out(o.target!.mx, o.target!.mz) < 0) u.running = true; continue; }
      if (u.side === 1 && shots && u.T.cls === 'skirm' && the().gate.state === 'down' && o.kind === 'hold' && !u.placed && !u.halted && !u.guard && u.fireAtWill && hypot(u.mx - the().gate.x, u.mz - the().gate.z) > 55) {
        const [x, z] = before(-THROW_BACK, (side(u.mx, u.mz) < 0 ? -1 : 1) * THROW_SIDE); u.skirmish = false; B.moveTo(u, x, z, facing(false), true); continue; // without running back, as the computer's do
      }
      if (d0 > 0 || o.kind !== 'hold' || o.resume || u.guard || u.halted || u.gate || u.tow || u.T.cls === 'cap' || (shots ? !u.fireAtWill || B.shotAt(u) : u.T.cls === 'archer')) continue;
      let f: Sq | null = null, fd = u.placed ? ANSWER : ANSWER_FAR;
      for (const k of S.units) if (k.side !== u.side && ready(k) && !(shots && k.engaged) && out(k.mx, k.mz) < (k.engaged ? 4 : 0)) { const d = hypot(k.mx - u.mx, k.mz - u.mz); if (d < fd && !blocked(N, u.mx, u.mz, k.mx, k.mz)) { fd = d; f = k; } }
      if (f) B.goAt(u, f);
    }
  }

  // ---------- a siege that stands still ----------
  /** Once a second: does anything happen (CALM_LEAST)? */
  function watchCalm(): void {
    const S = B.S(), Z = the(), C = Z.calm; let dead = 0, men = 0, told = 0;
    for (const u of S.units) { dead += u.killed; men += u.start; if (u.side === 0) told += u.told; }
    const sum = dead / Math.max(1, men) + 1 - Z.gate.strength / Z.gate.full + C.rolled / CALM_ROLL + Z.engines.reduce((n, e) => n + (e.tunnel?.dug ?? 0), 0) + Z.breaches.length;
    if (sum - C.sum >= CALM_LEAST || sum < C.sum || (!S.aiSides[0] && told !== C.told) || Z.engines.some(e => e.state === 'lit')) { C.sum = sum; C.t = S.t; }
    C.told = told;
  }
  /** Has nothing happened for so long that the garrison comes out? */
  const stands = (weaker: boolean): boolean => B.S().t - the().calm.t > (weaker ? CALM_WEAK : CALM_TIME);

  /** Every tick of a battle with a siege, before the units move. */
  function step(dt: number): void { if (B.S().tick % 30 === 0) watchCalm(); for (const u of B.S().units) homeward(u); for (const e of the().engines) engineStep(e, dt); watchStep(dt); doorStep(); gateStep(dt); brace(); answer(); }
  /** What a replay has to get right as well. */
  function sum(num: (v: number) => void): void { const Z = the(); num(Z.gate.strength); num(Z.gate.jars); num(Z.gate.pin); num(Z.breaches.length); for (const b of Z.breaches) num(b.x); for (const e of Z.engines) { num(e.x); num(e.z); num(e.strength); num(e.unit ?? -1); num(e.tunnel?.dug ?? -1); } }

  return { barred, make, block, stands, engines, placed, place, cover, lee, over, atWork, inward, step, work, wait, pace, rubble, flee, siegeWork, orderSiege, orderBreach, orderFire, mayFire, orderDrop, orderLight, under, prey, goHome, wallPiece, sum, before, out, side, facing, breach };
}
export type SiegeRules = ReturnType<typeof siegeRules>;
