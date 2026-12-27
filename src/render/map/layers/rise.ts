// How a place changes before his eyes (#352): what was there before and is no more sinks, and what is new comes up out of works,
// the quarters nearest to the middle first, the wall last and from the back round to the front gate. Times in seconds from the
// start. No Babylon here, so it is tested by itself; settlements.ts draws it.
import type { FactionCode } from '../../../shared/hexmap';
import { isCraft } from '../settlements/crafts';
import { keyOf } from '../settlements/grown';
import type { AnyPart } from '../settlements/kit';
import type { Item } from '../settlements/layout';

/** One building on its way up or down. */
export interface Riser {
  readonly item: Item; readonly style: FactionCode;
  /** Its height at a moment, 1 for the whole of it. 0 is not there. */ readonly height: (t: number) => number;
  /** Its breadth at a moment. */ readonly width: (t: number) => number;
  /** Its numbers for the graphics card, kept by the layer. */ at?: { readonly m: Float32Array; readonly c: Float32Array };
}
const HOME: ReadonlySet<AnyPart> = new Set(['hut', 'house', 'house2']), RING: ReadonlySet<AnyPart> = new Set(['wall', 'tower', 'gate', 'course', 'rampart', 'bastion', 'portal']), GREAT: ReadonlySet<AnyPart> = new Set(['landmark', 'second', 'hall', 'market']);
/** Parts that lie over another on the same spot. */
const OVER: ReadonlySet<AnyPart> = new Set(['cover', 'band', 'flag']);
const FRAME: ReadonlySet<AnyPart> = new Set(['plot', 'bones', 'shell', 'cover', 'scaffold']);

const clamp = (v: number): number => Math.min(1, Math.max(0, v));
const smooth = (v: number): number => { const t = clamp(v); return t * t * (3 - 2 * t); };
/** Up a little too far and back, as if set down. */
const settle = (v: number): number => { const t = clamp(v) - 1; return 1 + 2.1 * t * t * t + 1.1 * t * t; };
const up = (a: number, s: number, bounce = false) => (t: number): number => (t <= a ? 0 : (bounce ? settle : smooth)((t - a) / s));
const down = (a: number, s: number) => (t: number): number => 1 - smooth((t - a) / s);
const one = (): number => 1;

export function rise(before: readonly Item[], after: readonly Item[], at: { readonly x: number; readonly z: number }, style: FactionCode): { kept: Item[]; risers: Riser[]; end: number } {
  const had = new Set(before.map(keyOf)), has = new Set(after.map(keyOf)), kept = after.filter(i => had.has(keyOf(i))), come = after.filter(i => !had.has(keyOf(i))), gone = before.filter(i => !has.has(keyOf(i)));
  const risers: Riser[] = [], starts: { x: number; z: number; t: number }[] = [];
  if (!come.length && !gone.length) return { kept, risers, end: 0 };
  const mid = (i: Item): [number, number] => (i.to ? [(i.x + i.to[0]) / 2, (i.z + i.to[1]) / 2] : [i.x, i.z]), off = (i: Item): number => { const [x, z] = mid(i); return Math.hypot(x - at.x, z - at.z); };
  const plain = come.filter(i => !RING.has(i.part)), far = Math.max(0.1, ...plain.map(off)), span = Math.min(3, 0.05 * plain.length + 0.2);
  /** 0 behind the place, 1 before it, for a wall that closes at the front gate. */
  const round = (i: Item): number => { const [x, z] = mid(i); return 1 - Math.abs(Math.atan2(at.x - x, at.z - z)) / Math.PI; };
  const ring = come.some(i => i.part === 'wall' || i.part === 'rampart' || i.part === 'course') ? 2.2 : 0, after_ = plain.length ? span * 0.45 : 0;
  const add = (item: Item, height: Riser['height'], width: Riser['width'] = one): void => { risers.push({ item, style, height, width }); };
  /** What was at this spot before, such as the frame of the house that stands there now. */
  const was = (i: Item): Item | undefined => gone.find(g => FRAME.has(g.part) && !g.to && Math.hypot(g.x - i.x, g.z - i.z) < 0.4 * i.scale);
  let end = 0;
  for (const i of come) {
    let t0 = RING.has(i.part) ? after_ + round(i) * ring : (off(i) / far) * span, over = 0.7;
    if (HOME.has(i.part)) {
      const frame = was(i);
      if (!frame) { const b: Item = { ...i, part: 'bones', scale: i.scale * (i.part === 'hut' ? 0.8 : 1) }, rises = up(t0, 0.35), falls = down(t0 + 1, 0.3); add(b, t => Math.min(rises(t), falls(t))); t0 += 0.35; }
      add(i, up(t0 + 0.1, 0.7, true)); over = 1.1;
    } else if (GREAT.has(i.part) || isCraft(i.part)) {
      const more = i.part.endsWith('2');
      if (!was(i) && !more) { const b: Item = { ...i, part: 'scaffold', turn: i.turn }, rises = up(t0, 0.5), falls = down(t0 + 1.9, 0.4); add(b, t => Math.min(rises(t), falls(t))); }
      const d: Item = { ...i, part: 'dust', scale: i.scale * 1.7 }, puffs = (t: number): number => smooth((t - t0 - 0.4) / 0.5) * (1 - smooth((t - t0 - 1.3) / 0.7));
      add(d, puffs, t => 0.5 + 0.5 * puffs(t));
      t0 += 0.6; add(i, up(t0, 1.2)); over = 2;
    } else add(i, up(t0, OVER.has(i.part) ? 0.45 : 0.5, !OVER.has(i.part)));
    const [x, z] = mid(i); starts.push({ x, z, t: t0 }); end = Math.max(end, t0 + over);
  }
  const wide = Math.max(0.1, ...gone.map(off));
  for (const i of gone) {
    const [x, z] = mid(i);
    let t = i.to || RING.has(i.part) ? round(i) * 1.6 : (off(i) / wide) * Math.min(1, span), near = 0.9 * i.scale;
    for (const s of starts) { const d = Math.hypot(s.x - x, s.z - z); if (d < near) { near = d; t = FRAME.has(i.part) ? s.t + 0.35 : Math.max(0, s.t - 0.25); } }
    add(i, down(t, 0.5)); end = Math.max(end, t + 0.5);
  }
  return { kept, risers, end: end + 0.05 };
}
