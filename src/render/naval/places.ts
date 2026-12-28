// Where the marines stand (#379): on their own deck, on the way over, and on the deck they fight for. Numbers only, so it is tested headless.
import { CRAFT, flank, type Navy, type Vessel } from '../../naval';

/** The decks of the models: height, from where to where along the ship, and how far to each side a man can stand. */
export const DECKS: Readonly<Record<Navy, { readonly y: number; readonly from: number; readonly to: number; readonly wide: number }>> = {
  span: { y: 2.35, from: -6.2, to: 5.2, wide: 1.7 }, sunbeak: { y: 3, from: -6.6, to: 7.5, wide: 1.8 }, fin: { y: 0.78, from: -3.8, to: 3.8, wide: 0.7 },
};
export type Spot = readonly [x: number, y: number, z: number];
/** Seconds after the ships touch when the first man goes, seconds between two men, seconds one takes, and men who are over at the most. */
export const GO = { first: 2.2, each: 0.35, takes: 1.8, most: 10 } as const;

/** Where man `i` of a full crew stands on his own deck: two files, from the bow back. */
export function post(navy: Navy, i: number): Spot {
  const d = DECKS[navy], rows = Math.ceil(CRAFT[navy].men / 2), k = rows > 1 ? Math.floor(i / 2) / (rows - 1) : 0;
  return [d.wide * (i % 2 ? 0.75 : -0.75), d.y, d.to - (d.to - d.from) * k];
}
/** One man of a fight on a deck. `foe`: the number of the enemy he strikes at, or null while nobody is within his reach. `face`: from the bow, more than 0 to the right. */
export interface Fighter { readonly at: Spot; readonly face: number; readonly foe: number | null }
/** Metres between two who fight, between two men in a line, and from which an enemy is out of reach. */
export const APART = 0.95, ELBOW = 1.05, REACH = 1.6;
/**
 * How a fight on the deck of `navy` stands: `n` attackers who came from the `side` of her (1 right) at `along`, and `d` defenders. The lines
 * meet man against man. Attackers who are left over come round the ends, up to three to one man. Whoever finds nobody waits behind with his
 * shield up, and strikes at nothing. `half`: others fight on the far half of the deck, so there is only this one.
 */
export function melee(navy: Navy, side: 1 | -1, along: number, n: number, d: number, half = false): { readonly attackers: readonly Fighter[]; readonly defenders: readonly Fighter[] } {
  const k = DECKS[navy], wide = k.wide, most = Math.max(2, Math.min(5, Math.floor((k.to - k.from) / ELBOW))), front = Math.min(n, d, most), few = d < most && n > d, gap = few ? ELBOW * 1.7 : ELBOW, reach = (front - 1) * gap / 2;
  const mid = Math.max(k.from + reach, Math.min(k.to - reach, along)), out = half ? wide * 0.3 : -Math.min(APART / 2, wide * 0.5), row = (i: number): number => mid + (i - (front - 1) / 2) * gap, clampX = (x: number): number => Math.max(-wide, Math.min(wide, x)), clampZ = (z: number): number => Math.max(k.from, Math.min(k.to, z));
  const attackers: Fighter[] = [], defenders: Fighter[] = [], face = (a: Spot, b: Spot): number => Math.atan2(b[0] - a[0], b[2] - a[2]);
  const held: Spot[] = Array.from({ length: front }, (_, i) => [clampX(side * out), k.y, row(i)]);
  for (let i = 0; i < n; i++) {
    const j = front ? i % front : 0, turn = front ? Math.floor(i / front) : 3, man = held[j];
    if (man && turn < 3 && (turn === 0 || few)) {
      const a = [0, 1, -1][turn]! * 1.05, x = clampX(man[0] + side * Math.cos(a) * APART), short = Math.max(0, APART * Math.cos(a) - Math.abs(x - man[0])), at: Spot = [x, k.y, clampZ(man[2] + Math.sin(a) * APART + (turn === 2 ? -1 : 1) * short * 0.6)];
      if (Math.hypot(at[0] - man[0], at[2] - man[2]) > 0.45) { attackers.push({ at, face: face(at, man), foe: j }); continue; }
    }
    const w = attackers.filter(f => f.foe === null).length, back = Math.floor(w / most), at: Spot = [clampX(side * (Math.abs(out) + APART + 0.55 + back * 0.6)), k.y, clampZ(mid + ((w % most) - (most - 1) / 2) * ELBOW + (back % 2 ? 0.5 : 0.25))];
    attackers.push({ at, face: -side * Math.PI / 2, foe: null });
  }
  for (let i = 0; i < d; i++) {
    if (i < front) { const foe = attackers[i]!; defenders.push({ at: held[i]!, face: face(held[i]!, foe.at), foe: i }); continue; }
    const w = i - front, back = Math.floor(w / most); defenders.push({ at: [clampX(side * (out - 0.75 - back * 0.6)), k.y, clampZ(mid + ((w % most) - (most - 1) / 2) * ELBOW + (back % 2 ? 0.5 : 0.25))], face: side * Math.PI / 2, foe: null });
  }
  return { attackers, defenders };
}
/** How far over man `i` is, from 0 to 1, when the ships have held each other for so many seconds. `leaves`: seconds until all are back who were called back. */
export function over(i: number, held: number, leaves = 0): number {
  const there = i >= GO.most ? 0 : Math.max(0, Math.min(1, (held - GO.first - i * GO.each) / GO.takes));
  // The last to come over is the first to go back.
  return leaves > 0 ? Math.min(there, Math.max(0, Math.min(1, (leaves - 0.3 - (GO.most - 1 - i) * 0.09) / 1.2))) : there;
}
/** The way over at a share `k` of it: along his own deck to the bow, where a bridge lies, and from there across. Hooks hold the ships side by side, so there he jumps. */
export function cross(post: Spot, bow: Spot, there: Spot, k: number, bridge: boolean): Spot {
  if (!bridge) return flight(post, there, k, 1.1);
  return k < 0.5 ? flight(post, bow, k * 2, 0) : flight(bow, there, k * 2 - 1, 0.3);
}
/** The way of a throw at a share `k` of its flight: straight ahead, and up and down again by `high` metres. */
export const flight = (a: Spot, b: Spot, k: number, high: number): Spot => [a[0] + (b[0] - a[0]) * k, a[1] + (b[1] - a[1]) * k + high * 4 * k * (1 - k), a[2] + (b[2] - a[2]) * k];
type Lies = Pick<Vessel, 'x' | 'z' | 'heading'>;
/** The side of `a` on which the ship it hauls in will lie, once the two are side by side: 1 right, -1 left. It is the same the whole way, however `a` came. */
export const berth = (a: Lies, x: Lies): 1 | -1 => (Math.cos(a.heading - x.heading) >= 0 ? (flank(x, a) === 1 ? -1 : 1) : flank(x, a));
type Held = Pick<Vessel, 'id' | 'x' | 'z' | 'heading' | 'grip' | 'hull' | 'navy'>;
/** On which sides of a ship another lies that it holds, or that holds it. A ship that holds with its bridge lies bow on, and keeps its own oars out. */
export function alongside(ships: readonly Held[], s: Held): { readonly right: boolean; readonly left: boolean } {
  let right = false, left = false;
  for (const o of ships) {
    if (o.hull <= 0 || !(o.grip === s.id || (s.grip === o.id && s.navy !== 'span'))) continue;
    // The bow of a ship with a bridge is what lies at her. A ship that is hauled in takes its oars in where the other will lie.
    const l = o.navy === 'span' && o.grip === s.id ? CRAFT.span.length / 2 : 0, side = s.grip === o.id ? berth(s, o) : flank(s, { x: o.x + Math.sin(o.heading) * l, z: o.z + Math.cos(o.heading) * l, heading: 0 });
    if (side > 0) right = true; else left = true;
  }
  return { right, left };
}
