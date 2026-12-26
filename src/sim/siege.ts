// A city with a shut gate (issue #373): the gate and the axes, the hole in the wall and its rubble. Owned by the Sim agent.
//
// battle.ts calls this file from a few places, and only in a battle with `BattleConfig.siege`. Without one nothing here runs and no
// random number is drawn, so every other battle stays the same to the last bit. What the computer does with it is in siege-ai.ts.
import type { BreachView, GateState, GateView, SiegeSpec, SiegeTarget, SiegeWork, Side, UnitType, Wall } from '../shared/battle';
import { atan2, hypot } from './dmath';
import { blocked, gateDepth, gateSide, nearWall, pieceAt, route, siegeNav, walk, WALL_CLEAR, without, type Gate, type Nav } from './walls';

// Every number in this file is a guess from docs/units/siege-options.md, or was tuned from there by measuring (docs/sim-spec.md, "Sieges").

/** Axes wear down CUT_RATE of the gate's strength a second with CUT_MEN men at it, and fewer men in proportion. More do not find room. They work within CUT_DEEP metres of it. */
export const CUT_RATE = 2.5, CUT_MEN = 40, CUT_DEEP = 5.5;
/** From the gate's line to the front rank of the unit that cuts it (metres). */
export const CUT_FRONT = 2;
/** Once the unit at the gate is down to this share of its men, or wavers, the next one that was sent there takes its place. */
export const CUT_WORN = 0.5;
/** Units sent beyond a shut gate stand this far before it, out of reach of the stones (metres). They go on when it falls. */
export const WAIT_BACK = 28;
/** Beside each other and behind each other (metres). The middle row stands one row further back, so that the way to the gate stays free. */
export const WAIT_SIDE = 32, WAIT_ROW = 18;
/** Men climb over the rubble of a fallen wall at this share of their pace, and nobody charges there. It lies this far to each side of the wall's line (metres). */
export const RUBBLE_PACE = 0.5, RUBBLE_DEEP = 4;
/** Whoever stands this near to a wall when it falls may die under it (metres), with this chance. */
export const FALL_NEAR = 5, FALL_KILLS = 0.35;

/** One man, as this file needs him. battle.ts makes him. */
export interface Man {
  readonly u: Sq; readonly side: Side; alive: boolean; state: string; x: number; z: number; a: number; vx: number; vz: number; readonly rad: number; hp: number;
  ammo: number; mcd: number; lunge: number; chg: number; fleeX: number; rank: number; file: number;
  /** Where a man in flight runs who cannot get home, and until when that holds. */ away?: { x: number; z: number; t: number } | null;
}
/** What a unit was told to do. `siege`: work at a gate or an engine. */
export interface Order { kind: string; x?: number; z?: number; target?: Sq; fa?: number; does?: SiegeWork['does']; auto?: boolean }
/** One unit, as this file needs it. */
export interface Sq {
  readonly id: number; readonly side: Side; readonly name: string; readonly T: UnitType; readonly K: { readonly val: number }; state: string; mlabel: string; morale: number;
  n: number; readonly start: number; killed: number; cx: number; cz: number; mx: number; mz: number; a: number; ta: number; readonly soldiers: Man[];
  order: Order; engaged: boolean; moving: boolean; running: boolean; runToggle: boolean; waverT: number; files: number; curFiles: number; depth: number;
  homeX: number; homeZ: number; fire: number; form: string; told: number; gate: { k: number } | null; pContactN: number;
  /** Its place before a shut gate, while it waits there. */ wait?: { tick: number; col: number; row: number; sgn: number } | null;
}
/** The battle, as this file needs it. */
export interface Field {
  readonly t: number; readonly tick: number; readonly started: boolean; readonly over: boolean; readonly units: Sq[]; readonly soldiers: Man[]; walls: readonly Wall[]; nav: Nav | null;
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
  halfDepth(u: Sq): number; fitGate(u: Sq, g: Gate): void; unitAmmo(u: Sq): number; query(x: number, z: number, r: number, fn: (o: Man) => void): void;
}

type Open<T> = { -readonly [K in keyof T]: T[K] };
export interface SiegeGate extends Open<GateView> { state: GateState; /** The unit whose turn it is to cut. */ cutter: Sq | null; /** Strength it loses a second just now, and the men with axes at it. */ rate: number; axes: number }
/** `S.siege`: what the contract shows of it, and what this file remembers. */
export interface Siege {
  readonly gate: SiegeGate; engines: never[]; breaches: BreachView[]; readonly spec: SiegeSpec;
  /** The side of the gate's line where the attacker stands: +1 where its normal points, else -1. */ readonly out: number;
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
      gate: { x: G.x, z: G.z, width: G.width, state: 'shut', strength: full, full, eta: null, watch: true, jars: spec.jars ?? 2, cutter: null, rate: 0, axes: 0 },
      engines: [], breaches: [], spec, out: gateDepth(G, 0, -B.half()) > 0 ? 1 : -1, // side 0 comes from the south, as ever
    };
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
    for (const u of B.S().units) if (u.order.kind === 'siege' && ready(u)) B.halt(u);
  }
  /** Men with axes at the gate: in the ranks of a unit that cuts, close to it, and not in a fight. */
  function countAxes(): number {
    const g = the().gate; let k = 0;
    const u = g.cutter; if (!u || u.engaged) return 0;
    for (const s of u.soldiers) if (s.alive && s.state === 'form') { const d = out(s.x, s.z); if (d > 0 && d < CUT_DEEP && Math.abs(side(s.x, s.z)) < g.width / 2) { k++; if ((B.S().tick + s.file * 13 + s.rank * 29) % 60 < 10) s.lunge = 1; } }
    return Math.min(CUT_MEN, k);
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
  const spotOf = (u: Sq, col: number, row: number, sgn: number): [number, number] => before(sgn * (WAIT_BACK + B.halfDepth(u) + (row + (col ? 0 : 1)) * WAIT_ROW), col * WAIT_SIDE);
  /** No way leads where u is sent: the next point on its way to its place before the gate, and it faces the gate there. */
  function wait(u: Sq): [number, number] {
    const [x, z] = waitPlace(u), h = route(B.S().nav!, u.cx, u.cz, x, z), px = h ? h.x : x, pz = h ? h.z : z;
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
  const pace = (u: Sq) => (rubble(u.cx, u.cz) ? RUBBLE_PACE : 1);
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
      if (g.state === 'down' || u.side !== 0) return null;
      const [x, z] = before(4, 0); if (!reaches(u, x, z)) return null;
      if (foot(u) || noFoot(u)) return { does: 'cut', eta: secondsTo(u, x, z) + g.strength / (CUT_RATE * Math.min(1, u.n / CUT_MEN)) };
    }
    return null;
  }
  function orderSiege(us: readonly Sq[], at: SiegeTarget): void {
    if (!B.S().siege || !Array.isArray(us)) return;
    for (const u of us) {
      const w = siegeWork(u, at); if (!w) continue;
      B.told([u], false); if (u.order.kind !== 'siege') B.halt(u);
      u.order = { kind: 'siege', does: w.does }; u.running = u.runToggle; u.wait = null;
    }
  }
  function orderBreach(x: number, z: number): void { const S = B.S(); if (S.siege?.spec.trial && !S.over && Number.isFinite(x) && Number.isFinite(z)) breach(x, z, 'trial'); }

  /** One tick of a unit whose order is work at the gate. */
  function work(u: Sq, dt: number): void {
    const Z = the(), g = Z.gate, o = u.order;
    if (u.engaged) { u.moving = false; B.holdLine(u, dt, 0.6); return; }
    if (o.does === 'cut') {
      if (g.state === 'down') { B.halt(u); return; }
      if (g.cutter !== u) { const [x, z] = wait(u); B.moveAnchor(u, x, z, dt, true); return; }
      const [x, z] = before(CUT_FRONT + B.halfDepth(u), 0), d = hypot(x - u.cx, z - u.cz);
      if (d < 60) B.fitGate(u, { ...way(), half: g.width / 2 - WALL_CLEAR });
      B.moveAnchor(u, x, z, dt, true);
      if (d < 30) u.ta = facing(true); else u.ta = atan2(x - u.cx, z - u.cz);
    }
  }

  /** Every tick of a battle with a siege, before the units move. */
  function step(dt: number): void { gateStep(dt); }
  /** What a replay has to get right as well. */
  function sum(num: (v: number) => void): void { const Z = the(); num(Z.gate.strength); num(Z.breaches.length); for (const b of Z.breaches) num(b.x); }

  return { make, inward, step, work, wait, pace, rubble, flee, siegeWork, orderSiege, orderBreach, wallPiece, sum, before, out, side, facing, breach };
}
export type SiegeRules = ReturnType<typeof siegeRules>;
