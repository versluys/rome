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

/** A navy's ship. Tallas has none at the start of the game. */
export function shipFor(faction: FactionId): ShipId | null { return SHIP_IDS.find(id => SHIPS[id].faction === faction) ?? null; }

/**
 * Most triangles in a whole ship, all pieces together, at the near, middle and far level. The far level is for
 * the campaign map: forty ships at once are then 26,000 triangles, about what two soldiers cost close up.
 */
export const SHIP_TRIS = [8000, 3000, 650] as const;

/** How hurt a ship is, in the words of the campaign: damaged under 90 of its hull in a hundred, wrecked at 50 or less (#319). */
export const WEARS = ['whole', 'damaged', 'wrecked'] as const;
export type Wear = (typeof WEARS)[number];
export const wearOf = (hull: number): Wear => (hull <= 50 ? 'wrecked' : hull < 90 ? 'damaged' : 'whole');
/** Where the River Marines stand on a Span Galley's deck: across, along, and the way each faces. The first ones are the first over the bridge. */
export function marineSpots(level: 0 | 1 | 2, hurt: 0 | 1 | 2 = 0): (readonly [x: number, z: number, yaw: number])[] {
  const files = level === 2 ? [-1.1, 1.1] : [-1.55, -0.5, 0.55, 1.6], ranks = [4, 3, 2][level]!, out: [number, number, number][] = [];
  for (let r = 0; r < ranks; r++) for (const [i, x] of files.entries()) out.push([x + 0.06 * ((r * 7 + i * 3) % 3 - 1), 5.2 - r * (level === 2 ? 2.4 : 1.25), 0.08 * ((r + i) % 3 - 1)]);
  return hurt ? out.filter((_s, i) => (hurt === 1 ? i % 4 !== 2 : i % 4 === 1)) : out;
}

/** Where a ship is and what it is doing. */
export interface Sailing {
  x: number; y: number; z: number; /** Radians from +z toward +x. */ heading: number; /** World units per metre of ship. */ scale: number;
  /** Seconds, for the oars and the swell. Add a different number for every ship, or a fleet rows as one. */ time: number;
  /** 0 lies still with the oars out of the water, 1 rows at full speed. */ speed: number;
  /** 0 the boarding bridge stands up, 1 it lies on the enemy's deck. Only Span Galleys have one. */ bridge?: number;
  /** Hull in a hundred. Under 90 the ship lies lower and leans, more and more as it falls. Left out, she is whole. */ hull?: number;
  /** The side a hurt ship leans to: 1 right, -1 left. */ lean?: 1 | -1;
  /** She goes down: 0 afloat, 1 gone. Every navy's ship has its own way to sink. */ sink?: number;
  /** She has given up: 0 her sail is set, 1 it lies on the deck. */ strike?: number;
  // The rest is for film.ts, which works it out for the blows.
  /** Radians she is thrown to the right, and radians her bow is thrown down, on top of all else. */ heel?: number; dip?: number;
  /** How hard each side rows, right and left, -1 to 1: less than 0 backs water. Left out, both row as `speed` says. */ oars?: readonly [number, number];
  /** Radians below level at which the boarding bridge comes to rest. */ rest?: number;
}
/**
 * How a hull lies when it is all but lost: metres lower in the water, radians of lean, and radians the bow is down.
 * Then how it sinks: radians the bow goes down (less than 0, the stern goes first), radians it rolls, metres it has sunk when it is gone, where the oars go that nobody holds, and how low it lies when it has rolled.
 */
const DOWN: Readonly<Record<ShipId, { low: number; list: number; trim: number; dive: number; roll: number; deep: number; oars: number; float: number }>> = {
  span_galley: { low: 1.15, list: 0.20, trim: 0.05, dive: 0.95, roll: 0.45, deep: 15, oars: -0.7, float: 1.15 }, // the bridge pulls her bow under
  sunbeak: { low: 1.25, list: 0.17, trim: -0.05, dive: -1.05, roll: 0.35, deep: 20, oars: -0.7, float: 1.25 }, // she stands on her stern, the beak in the air
  fin_boat: { low: 0.55, list: 0.30, trim: 0.04, dive: -0.16, roll: 2.45, deep: 6, oars: 0.9, float: -0.5 }, // she fills and turns over
};
/** How much of all that a hull has taken: nothing at 90, all of it near 10. */
const settled = (hull: number): number => Math.pow(Math.max(0, Math.min(1, (90 - hull) / 80)), 0.42);
const mix = (a: number, b: number, t: number): number => a + (b - a) * t;
const ease = (a: number, b: number, x: number): number => { const t = Math.max(0, Math.min(1, (x - a) / (b - a))); return t * t * (3 - 2 * t); };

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
  const D = DOWN[id], took = settled(s.hull ?? 100), lean = s.lean ?? 1, sink = Math.max(0, Math.min(1, s.sink ?? 0)), fill = ease(0, 0.4, sink), over = ease(0.12, 0.8, sink), gone = Math.pow(Math.max(0, (sink - 0.3) / 0.7), 2.2);
  const heel = s.heel ?? 0, low = mix(D.low * Math.max(took, fill), D.float, over), list = lean * (D.list * Math.max(took, fill) + D.roll * over), trim = D.trim * took + D.dive * over;
  const hull = mul(world, mul(move(0, 0.07 * Math.sin(w * 1.3) - low - D.deep * gone, 0), mul(turnZ(roll * Math.sin(w) - list - heel), turnX(pitch * Math.sin(w * 0.77 + 1) + trim + (s.dip ?? 0)))));
  const stroke = s.time * d.beat * TAU, [px, py] = d.port;
  // the men lift their oars as she settles, so that the blades still meet the water
  const lift = (e: 1 | -1): number => (took || fill ? mix(0.85 * (low + e * lean * D.list * Math.max(took, fill) * (px + 3.5)) / 3.6, D.oars, over) : 0) + e * heel * 1.2;
  const bank = (e: 1 | -1): M => { const q = s.oars ? s.oars[e > 0 ? 0 : 1] : v, a = Math.min(1, Math.abs(q)), sweep = 0.62 * a * Math.cos(stroke), dip = 0.13 * (1 - a) + 0.15 * a * Math.sin(stroke) * (q < 0 ? -1 : 1) + 0.05 * a; return mul(hull, mul(move(e * px, py, sweep), mul(turnZ(e * (dip + lift(e))), move(-e * px, -py, 0)))); };
  const breath = id === 'span_galley' ? mul(move(0, 0, SAIL_Z), mul([1, 0, 0, 0, 0, 1, 0, 0, 0, 0, 0.55 + 0.4 * v + 0.07 * Math.sin(w * 2.1), 0], move(0, 0, -SAIL_Z))) : turnY(0.035 * Math.sin(w * 1.7));
  const down = Math.min(1, s.strike ?? 0), [foot, deck] = LOWERED[id], q = 1 - 0.95 * down, fall: M | null = down > 0 ? [1, 0, 0, 0, 0, q, 0, foot + (deck - foot) * down - q * foot, 0, 0, 1, 0] : null;
  const parts: Record<ShipPart, M> = {
    hull, oarsR: bank(1), oarsL: bank(-1), bridge: hull,
    // the sail breathes: it fills and slackens along the way it bellies out
    sail: mul(hull, fall ? mul(fall, breath) : breath),
  };
  if (d.hinge) { const [y, z] = d.hinge; parts.bridge = mul(hull, mul(move(0, y, z), mul(turnX(BRIDGE_UP * -(1 - (s.bridge ?? 0)) + (s.rest ?? BRIDGE_DOWN) * (s.bridge ?? 0)), move(0, -y, -z)))); }
  SHIP_PARTS.forEach((p, i) => { const m = parts[p], o = at + i * 16; for (let j = 0; j < 4; j++) { out[o + j * 4] = m[j]!; out[o + j * 4 + 1] = m[4 + j]!; out[o + j * 4 + 2] = m[8 + j]!; out[o + j * 4 + 3] = j === 3 ? 1 : 0; } });
  return out;
}
/** The foot of the sail, and the deck it falls on when it is struck. */
const LOWERED: Readonly<Record<ShipId, readonly [number, number]>> = { span_galley: [4.9, 2.75], sunbeak: [3.9, 3.35], fin_boat: [1.95, 1.35] };
/** Length and height of the flag on a ship that is taken, in metres of ship. */
export const FLAG = [7.6, 5.4] as const;
/** The top of the mast by wear: the flag goes up there. */
const MASTHEAD: Readonly<Record<ShipId, Readonly<Record<Wear, readonly [y: number, z: number]>>>> = {
  span_galley: { whole: [12.2, -2.85], damaged: [12.2, -2.85], wrecked: [9.7, -3.2] },
  sunbeak: { whole: [12.0, 2.9], damaged: [12.0, 2.9], wrecked: [9.6, 2.6] },
  fin_boat: { whole: [10.2, -1.7], damaged: [10.2, -1.7], wrecked: [8.0, -0.8] },
};
/**
 * The matrix of a prize's flag: k is 0 on the deck, where it is too small to see, and 1 at the masthead. It streams toward `wind`,
 * in radians from +z toward +x, whichever way the ship lies; left out, it streams along +x, east on the map, like the banners there.
 */
export function flagPose(id: ShipId, s: Sailing, k: number, out: Float32Array, at = 0, wind = Math.PI / 2): Float32Array {
  const all = shipPose(id, s, new Float32Array(16 * SHIP_PARTS.length)), t = Math.max(0, Math.min(1, k)), [top, z] = MASTHEAD[id][wearOf(s.hull ?? 100)], y = 3 + (top - 3) * t, size = s.scale * ease(0, 0.35, t);
  const p = [0, 1, 2].map(i => all[4 + i]! * y + all[8 + i]! * z + all[12 + i]!), flap = 0.10 * Math.sin(s.time * 2.3), c = Math.cos(wind - Math.PI / 2 + flap) * size, n = Math.sin(wind - Math.PI / 2 + flap) * size;
  out.set([c, 0, -n, 0, 0, size, 0, 0, n, 0, c, 0, p[0]!, p[1]!, p[2]!, 1], at); return out;
}
/** Where the Span Galley's sail hangs, ahead of the middle. */
export const SAIL_Z = -2.6;
/** The bridge stands at this angle from level, and drops a little below it. */
const BRIDGE_UP = 1.12, BRIDGE_DOWN = 0.05;
