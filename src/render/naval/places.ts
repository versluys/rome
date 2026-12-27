// Where the marines stand (#379): on their own deck, on the way over, and on the deck they fight for. Numbers only, so it is tested headless.
import { CRAFT, type Navy, type Vessel } from '../../naval';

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
/** Where he stands in the fight on the deck of `navy`. `side`: the half of her deck his ship lies at, 1 right. `at`: how far along her. */
export function stand(navy: Navy, i: number, side: 1 | -1, at: number): Spot {
  const d = DECKS[navy], reach = Math.min(4.5, (d.to - d.from) / 2), z = Math.max(d.from + reach, Math.min(d.to - reach, at)), row = i % 5, back = Math.floor(i / 5);
  return [side * (d.wide * 0.22 + back * d.wide * 0.6), d.y, z + ((row % 2 ? 1 : -1) * Math.ceil(row / 2)) * reach / 2.2];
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
type Held = Pick<Vessel, 'id' | 'x' | 'z' | 'heading' | 'grip' | 'hull' | 'navy'>;
/** On which sides of a ship another lies that it holds, or that holds it. A ship that holds with its bridge lies bow on, and keeps its own oars out. */
export function alongside(ships: readonly Held[], s: Held): { readonly right: boolean; readonly left: boolean } {
  let right = false, left = false;
  for (const o of ships) {
    if (o.hull <= 0 || !(o.grip === s.id || (s.grip === o.id && s.navy !== 'span'))) continue;
    // The bow of a ship with a bridge is what lies at her.
    const l = o.navy === 'span' && o.grip === s.id ? CRAFT.span.length / 2 : 0;
    if ((o.x + Math.sin(o.heading) * l - s.x) * Math.cos(s.heading) - (o.z + Math.cos(o.heading) * l - s.z) * Math.sin(s.heading) > 0) right = true; else left = true;
  }
  return { right, left };
}
