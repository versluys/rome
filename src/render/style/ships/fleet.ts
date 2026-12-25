// The warships, one per navy (#316). Owned by the Art agent. No Babylon imports here, so the
// budgets can be tested headless. build.ts models them, load.ts hands them to the engine.
import type { FactionId } from '../types';

export type ShipId = 'span_galley' | 'sunbeak' | 'fin_boat';
/** The pieces of a ship that move on their own. Every piece is one mesh, so a fleet costs one draw call a piece. */
export const SHIP_PARTS = ['hull', 'oarsR', 'oarsL', 'sail', 'bridge'] as const;
export type ShipPart = (typeof SHIP_PARTS)[number];

export interface Ship {
  readonly name: string; readonly faction: FactionId;
  /** Metres from stern to bow, ram and all, and from the water to the masthead. The bow points to +z and the waterline is y = 0. */ readonly length: number; readonly height: number;
  /** Half the width at the oar ports, and their height over the water: the line the oars turn on. */ readonly port: readonly [number, number];
  /** Oar strokes a second at full speed. */ readonly beat: number;
  /** Where the boarding bridge is hinged: height, and distance ahead of the middle. */ readonly hinge?: readonly [number, number];
  /** How the hull moves on the water: roll and pitch in radians, and seconds for one roll. */ readonly sway: readonly [number, number, number];
}

export const SHIPS: Readonly<Record<ShipId, Ship>> = {
  span_galley: { name: 'Span Galley', faction: 'valley', length: 24, height: 12.2, port: [2.75, 1.25], beat: 0.42, hinge: [4.0, 7.0], sway: [0.022, 0.012, 5.2] },
  sunbeak: { name: 'Sunbeak', faction: 'southland', length: 34, height: 13, port: [3.0, 1.35], beat: 0.40, sway: [0.016, 0.010, 6.4] },
  fin_boat: { name: 'Fin Boat', faction: 'cascadia', length: 16.5, height: 9.8, port: [1.5, 0.95], beat: 0.62, sway: [0.045, 0.026, 3.4] },
};
export const SHIP_IDS = Object.keys(SHIPS) as ShipId[];

/** A navy's ship. Talassa has none at the start of the game. */
export function shipFor(faction: FactionId): ShipId | null { return SHIP_IDS.find(id => SHIPS[id].faction === faction) ?? null; }

/**
 * Most triangles in a whole ship, all pieces together, at the near, middle and far level. The far level is for
 * the campaign map: forty ships at once are then 26,000 triangles, about what two soldiers cost close up.
 */
export const SHIP_TRIS = [8000, 3000, 650] as const;

/** Where a ship is and what it is doing. */
export interface Sailing {
  x: number; y: number; z: number; /** Radians from +z toward +x. */ heading: number; /** World units per metre of ship. */ scale: number;
  /** Seconds, for the oars and the swell. Add a different number for every ship, or a fleet rows as one. */ time: number;
  /** 0 lies still with the oars out of the water, 1 rows at full speed. */ speed: number;
  /** 0 the boarding bridge stands up, 1 it lies on the enemy's deck. Only Span Galleys have one. */ bridge?: number;
}

type M = number[]; // 3 by 4, row by row
const mul = (a: M, b: M): M => { const r: M = []; for (let i = 0; i < 3; i++) for (let j = 0; j < 4; j++) r.push(a[i * 4]! * b[j]! + a[i * 4 + 1]! * b[4 + j]! + a[i * 4 + 2]! * b[8 + j]! + (j === 3 ? a[i * 4 + 3]! : 0)); return r; };
const move = (x: number, y: number, z: number): M => [1, 0, 0, x, 0, 1, 0, y, 0, 0, 1, z];
const turnX = (a: number): M => { const c = Math.cos(a), s = Math.sin(a); return [1, 0, 0, 0, 0, c, -s, 0, 0, s, c, 0]; };
const turnY = (a: number): M => { const c = Math.cos(a), s = Math.sin(a); return [c, 0, s, 0, 0, 1, 0, 0, -s, 0, c, 0]; };
const turnZ = (a: number): M => { const c = Math.cos(a), s = Math.sin(a); return [c, -s, 0, 0, s, c, 0, 0, 0, 0, 1, 0]; };
const TAU = Math.PI * 2;

/**
 * The matrix of every piece of a ship, in the order of SHIP_PARTS, sixteen numbers each, ready for
 * thin instances. A bank of oars moves as one: it slides fore and aft in its ports and turns about
 * the line of the ports, so the blades go round while the looms stay in the hull.
 */
export function shipPose(id: ShipId, s: Sailing, out: Float32Array, at = 0): Float32Array {
  const d = SHIPS[id], [roll, pitch, T] = d.sway, w = (s.time / T) * TAU, k = s.scale, v = Math.max(0, Math.min(1, s.speed));
  const c = Math.cos(s.heading) * k, n = Math.sin(s.heading) * k, world: M = [c, 0, n, s.x, 0, k, 0, s.y, -n, 0, c, s.z];
  const hull = mul(world, mul(move(0, 0.07 * Math.sin(w * 1.3), 0), mul(turnZ(roll * Math.sin(w)), turnX(pitch * Math.sin(w * 0.77 + 1)))));
  const stroke = s.time * d.beat * TAU, [px, py] = d.port, sweep = 0.62 * v * Math.cos(stroke), dip = 0.13 * (1 - v) + 0.15 * v * Math.sin(stroke) + 0.05 * v;
  const bank = (e: 1 | -1): M => mul(hull, mul(move(e * px, py, sweep), mul(turnZ(e * dip), move(-e * px, -py, 0))));
  const parts: Record<ShipPart, M> = {
    hull, oarsR: bank(1), oarsL: bank(-1), bridge: hull,
    // the sail breathes: it fills and slackens along the way it bellies out
    sail: id === 'span_galley' ? mul(hull, mul(move(0, 0, SAIL_Z), mul([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0.55 + 0.4 * v + 0.07 * Math.sin(w * 2.1), 0], move(0, 0, -SAIL_Z)))) : mul(hull, turnY(0.035 * Math.sin(w * 1.7))),
  };
  if (d.hinge) { const [y, z] = d.hinge; parts.bridge = mul(hull, mul(move(0, y, z), mul(turnX(BRIDGE_UP * -(1 - (s.bridge ?? 0)) + BRIDGE_DOWN * (s.bridge ?? 0)), move(0, -y, -z)))); }
  SHIP_PARTS.forEach((p, i) => { const m = parts[p], o = at + i * 16; for (let j = 0; j < 4; j++) { out[o + j * 4] = m[j]!; out[o + j * 4 + 1] = m[4 + j]!; out[o + j * 4 + 2] = m[8 + j]!; out[o + j * 4 + 3] = j === 3 ? 1 : 0; } });
  return out;
}
/** Where the Span Galley's sail hangs, ahead of the middle. */
export const SAIL_Z = -2.6;
/** The bridge stands at this angle from level, and drops a little below it. */
const BRIDGE_UP = 1.12, BRIDGE_DOWN = 0.05;
