// The blows of a sea battle as poses (#319): the Sunbeak rams, the Span Galley boards, the Fin Boat turns. Owned by the
// Art agent. Each is driven by one number from 0 to 1, so whoever shows it decides when, how fast, and whether it is
// skipped. Nothing here decides anything: it only says where the ships are. No Babylon imports, so it can be tested headless.
import { marineSpots, SHIPS, shipPose, SHIP_PARTS } from './fleet';
import type { Sailing, ShipId } from './fleet';

const clamp = (x: number): number => Math.max(0, Math.min(1, x));
const mix = (a: number, b: number, t: number): number => a + (b - a) * t;
const ease = (a: number, b: number, x: number): number => { const t = clamp((x - a) / (b - a)); return t * t * (3 - 2 * t); };
/** What a blow lands on: half the width at the water and at the rail, the height of the rail and of the deck, where along the ship the hole will be, and the deck the marines spread over. */
const TARGET: Readonly<Record<ShipId, { water: number; side: number; rail: number; deck: number; at: number; bite: number; from: number; to: number; wide: number }>> = {
  span_galley: { water: 2.2, side: 3.05, rail: 3.1, deck: 2.35, at: 0.2, bite: 2.7, from: -6.2, to: 5.2, wide: 1.7 },
  sunbeak: { water: 2.4, side: 3.25, rail: 3.62, deck: 3.0, at: -0.8, bite: 2.7, from: -6.6, to: 7.5, wide: 1.8 },
  fin_boat: { water: 1.15, side: 1.6, rail: 1.42, deck: 0.78, at: 0.7, bite: 2.0, from: -3.8, to: 3.8, wide: 0.7 },
};
/** The place `out` metres off a side of a ship and `along` it from the middle, and the heading that looks at her from there. */
function abeam(s: Sailing, side: 1 | -1, out: number, along: number): { x: number; z: number; heading: number } {
  const c = Math.cos(s.heading), n = Math.sin(s.heading), k = s.scale;
  return { x: s.x + (side * out * c + along * n) * k, z: s.z + (-side * out * n + along * c) * k, heading: Math.atan2(-side * c, side * n) };
}
const matrices = (id: ShipId, s: Sailing): Float32Array => shipPose(id, s, new Float32Array(16 * SHIP_PARTS.length));
type P = [number, number, number];
const put = (m: Float32Array, o: number, p: P): P => [0, 1, 2].map(k => m[o + k]! * p[0] + m[o + 4 + k]! * p[1] + m[o + 8 + k]! * p[2] + m[o + 12 + k]!) as P;

/** When the beak strikes, as a share of ramming(). */
export const RAM_HIT = 0.45;
/**
 * A Sunbeak rams `victim` on one side (1 her right, -1 her left). `victim` is where she lies before the blow, and stays the same for
 * the whole run of k. 0: the Sunbeak is a length and a half off, at full stroke. RAM_HIT: the beak goes in. Then it sticks while both
 * swing, and from 0.7 it backs out. Returns both ships: she is pushed away and heels, so go on from where `victim` is at 1.
 * Change her hull at RAM_HIT: the hole in her side is where the beak goes in.
 */
export function ramming(id: ShipId, victim: Sailing, side: 1 | -1, k: number): { beak: Sailing; victim: Sailing } {
  const t = TARGET[id], after = clamp((k - RAM_HIT) / (1 - RAM_HIT)), inn = ease(RAM_HIT - 0.01, RAM_HIT + 0.06, k), out = ease(0.70, 1.02, k), push = 2.6 * (1 - Math.pow(1 - after, 3));
  const run = clamp(k / RAM_HIT), off = SHIPS.sunbeak.length * 1.5 * (1 - Math.pow(run, 1.35)) - t.bite * inn + (t.bite + 9) * out;
  const she = abeam(victim, side, -push, 0), swing = Math.sin(after * Math.PI * 2.6) * Math.exp(-2.4 * after), hit = after > 0 ? Math.sin(Math.min(1, after * 4) * Math.PI) : 0;
  const v: Sailing = { ...victim, x: she.x, z: she.z, lean: side, heel: (victim.heel ?? 0) - side * 0.30 * swing, speed: victim.speed * (1 - inn) };
  const place = abeam(v, side, 17.4 + t.water + off, t.at), pull = k < RAM_HIT ? 1 : k < 0.70 ? 0.12 : -0.8 * ease(0.70, 0.78, k);
  return { victim: v, beak: { ...place, y: victim.y, scale: victim.scale, time: victim.time + 0.7, speed: k < RAM_HIT ? 1 : 0.2, oars: [pull, pull], dip: 0.065 * hit - 0.02 * run * (1 - inn), heel: 0.03 * swing * side } };
}

/** When the bridge begins to fall, and when it lands, as shares of boarding(). */
export const BRIDGE_FALLS = 0.28, BRIDGE_LANDS = 0.42;
/**
 * A Span Galley boards `victim` on one side. 0: she comes in bow first, half a length off. BRIDGE_FALLS: she lies there and lets the
 * bridge go. BRIDGE_LANDS: its spike is in the other deck and both ships shake. Then the marines run over; `over` is their own number,
 * for marinesOver(). Draw the galley with shipMeshes(..., { marines: false }) from BRIDGE_LANDS on, or her marines are there twice.
 */
export function boarding(id: ShipId, victim: Sailing, side: 1 | -1, k: number, galley: Pick<Sailing, 'hull' | 'lean'> = {}): { galley: Sailing; victim: Sailing; over: number } {
  const t = TARGET[id], near = ease(-0.30, BRIDGE_FALLS - 0.02, k), fall = clamp((k - BRIDGE_FALLS) / (BRIDGE_LANDS - BRIDGE_FALLS)), after = clamp((k - BRIDGE_LANDS) / 0.25), shake = after > 0 ? Math.sin(after * Math.PI * 3) * Math.exp(-3 * after) : 0;
  const v: Sailing = { ...victim, speed: victim.speed * (1 - near), heel: (victim.heel ?? 0) + side * 0.07 * shake };
  const place = abeam(v, side, 14.4 + t.side - 1.5 + SHIPS.span_galley.length * 0.9 * (1 - near), t.at), way = k < BRIDGE_FALLS ? mix(0.9, 0, ease(0.10, 0.24, k)) : 0;
  const g: Sailing = { ...galley, ...place, y: victim.y, scale: victim.scale, time: victim.time + 0.4, speed: way, dip: 0.035 * shake };
  // the bridge lies on her rail, high or low
  const hinge = SHIPS.span_galley.hinge!, from = put(matrices('span_galley', g), 0, [0, hinge[0], hinge[1]])[1], rail = put(matrices(id, v), 0, [side * t.side, t.rail, t.at])[1];
  g.rest = Math.asin(Math.max(-0.3, Math.min(0.62, (from - rail) / g.scale / 5.9 - 0.02))); g.bridge = fall * fall + 0.05 * Math.max(0, Math.sin(after * Math.PI * 2)) * (after - 1) * (after > 0 ? 1 : 0);
  return { galley: g, victim: v, over: clamp((k - BRIDGE_LANDS - 0.03) / (1 - BRIDGE_LANDS - 0.03)) };
}
/** How many marines a galley has to send over, at a level of detail and with the hull she has: as many as stand on her deck. */
export const marinesOf = (level: 0 | 1 | 2, hull = 100): number => marineSpots(level, hull <= 50 ? 2 : hull < 90 ? 1 : 0).length;
/**
 * The matrices of the marines, sixteen numbers each, marinesOf() of them, for the one mesh of marineMesh(). At over = 0 they stand where
 * they stand on the galley's own deck; then they run up the step, over the bridge and down on the other deck, one behind the other, and
 * spread over it. `galley` and `victim` are what boarding() gave for the same moment.
 */
export function marinesOver(id: ShipId, galley: Sailing, victim: Sailing, side: 1 | -1, over: number, level: 0 | 1 | 2, out: Float32Array, at = 0): Float32Array {
  const hull = galley.hull ?? 100, spots = marineSpots(level, hull <= 50 ? 2 : hull < 90 ? 1 : 0), n = spots.length, t = TARGET[id], a = matrices('span_galley', galley), b = matrices(id, victim), deck = 2.35, [hy, hz] = SHIPS.span_galley.hinge!, B = SHIP_PARTS.indexOf('bridge') * 16;
  spots.forEach(([x, z, yaw], i) => {
    const file = x < 0 ? -0.45 : 0.45, along = n > 1 ? ((i * 5 + 2) % n) / (n - 1) : 0.5, end: P = [side * t.wide * (((i * 2) % 3) - 1), t.deck, mix(t.from, t.to, along)];
    // the way, as points on whichever ship carries them
    const way: P[] = [put(a, 0, [x, deck, z]), put(a, 0, [file * 1.5, deck, 5.5]), put(a, 0, [file * 1.3, deck + 0.6, 6.1]), put(a, 0, [file, hy + 0.08, hz + 0.1]), put(a, B, [file, hy + 0.08, hz + 6.9]), put(b, 0, [side * (t.side - 1.9), t.deck, t.at - side * file]), put(b, 0, end)];
    const len = way.map((p, j) => (j ? Math.hypot(...p.map((q, m) => q - way[j - 1]![m]!)) : 0)), all = len.reduce((s, l) => s + l, 0);
    const wait = 0.42 * (i / Math.max(1, n - 1)), run = clamp((over - wait) / 0.58); let left = run * all, j = 1; while (j < way.length - 1 && left > len[j]!) left -= len[j++]!;
    const f = clamp(left / (len[j]! || 1)), p = [0, 1, 2].map(m => mix(way[j - 1]![m]!, way[j]![m]!, f)) as P, s = galley.scale, moving = run > 0 && run < 1;
    if (moving) p[1] += s * (0.16 * Math.abs(Math.sin((run * all / s) * 2.1)) + (j === 5 ? 1.0 * Math.sin(f * Math.PI) * 0.5 : 0)); // a run, and a jump down from the end of the bridge
    const big = level === 2 ? 1 + 0.6 * Math.min(1, run * 8) : 1; // on the map a man is a speck: once he runs he is drawn larger than he is
    const face = (q: number): number => Math.atan2(way[q]![0]! - way[q - 1]![0]!, way[q]![2]! - way[q - 1]![2]!), on = j >= 5 ? b : a, turn = Math.min(1, run * 12), stand = galley.heading + yaw;
    let to = face(j); if (j < way.length - 1) { const g = face(j + 1), h = ease(0.6, 1, f) * 0.5; to += Math.atan2(Math.sin(g - to), Math.cos(g - to)) * h; }
    const world = stand + Math.atan2(Math.sin(to - stand), Math.cos(to - stand)) * turn, local = world - (j >= 5 ? victim.heading : galley.heading), c = Math.cos(local), d = Math.sin(local), o = at + i * 16;
    for (let m = 0; m < 3; m++) { const X = on[m]!, Y = on[4 + m]!, Z = on[8 + m]!, lean = moving ? 0.16 : 0, fz = X * d + Z * c; out[o + m] = (X * c - Z * d) * big; out[o + 4 + m] = (Y + fz * lean) * big; out[o + 8 + m] = (fz - Y * lean) * big; out[o + 12 + m] = p[m]!; }
    out[o + 3] = out[o + 7] = out[o + 11] = 0; out[o + 15] = 1;
  });
  return out;
}

/**
 * The Fin Boat goes about: from where `from` is, through `by` radians (more than 0 to the right), in a circle little wider than she is
 * long. One side pulls, the other backs, and she lies over into the turn. Go on from where she is at 1.
 */
export function finTurn(from: Sailing, by: number, k: number): Sailing {
  const t = clamp(k), R = SHIPS.fin_boat.length * 0.62, turned = (q: number): number => by * ease(0, 1, q), arc = Math.abs(by) * R * from.scale, STEPS = 32; let x = from.x, z = from.z;
  for (let i = 0; i < STEPS; i++) { const h = from.heading + turned((t * (i + 0.5)) / STEPS); x += (Math.sin(h) * arc * t) / STEPS; z += (Math.cos(h) * arc * t) / STEPS; } // she moves the way she points
  const hard = Math.sin(Math.PI * t), e = by > 0 ? 1 : -1, inner = mix(from.speed, -0.9, Math.min(1, hard * 1.6)), outer = mix(from.speed, 1, Math.min(1, hard * 1.6));
  return { ...from, x, z, heading: from.heading + turned(t), heel: (from.heel ?? 0) + e * 0.34 * Math.pow(hard, 0.8), dip: (from.dip ?? 0) - 0.04 * hard, oars: e > 0 ? [inner, outer] : [outer, inner] };
}
