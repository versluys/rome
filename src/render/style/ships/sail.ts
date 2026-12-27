// The picture on a warship's sail (#316): the faction's cloth with the device from its own shields
// (hero/textures.ts), and a strip of border color down the right side for the hem. Raw pixels, so it
// needs no canvas and can be tested headless.
import { hexc, shieldEagle, shieldHorse, shieldOrca } from '../hero/textures';
import type { C3, Tex } from '../hero/textures';
import { FACTION_COLORS } from '../palettes';
import { SHIPS } from './fleet';
import type { ShipId } from './fleet';
import type { FactionId } from '../types';

/** Color of the device at a point of the cloth (0 to 1 from the top left), or null for bare cloth. */
type Device = (x: number, y: number) => C3 | null;
/** A shield's device without the shield: `field` is what it stands on, `inks` its colors, `box` the part of the shield that holds it. */
interface Lift { readonly tex: Tex; readonly field: string; readonly inks: readonly string[]; readonly box: readonly [number, number, number, number]; readonly aspect: number; readonly fill?: (x: number, y: number) => string | null; readonly keep: (x: number, y: number) => boolean }

/** Chipped paint and sword cuts belong on a shield, not on a sail: they take the color of the paint round them. */
const WEAR = ['#99876b', '#3a2a18', '#b89a6a'].map(hexc);
function lift(d: Lift): Device {
  const { size, data } = d.tex, cols = [hexc(d.field), ...d.inks.map(hexc), ...WEAR], known = 1 + d.inks.length, id = new Int8Array(size * size);
  const nearest = (r: number, g: number, b: number): number => { let best = 0, at = 9; cols.forEach((c, i) => { const m = Math.hypot(r - c[0], g - c[1], b - c[2]); if (m < at) { at = m; best = i; } }); return best < known ? best : -1; };
  for (let i = 0; i < id.length; i++) id[i] = nearest(data[i * 4]! / 255, data[i * 4 + 1]! / 255, data[i * 4 + 2]! / 255);
  for (let pass = 0; pass < 24; pass++) { // grow the good paint over the worn spots
    const was = id.slice(); let left = 0;
    for (let y = 1; y < size - 1; y++) for (let x = 1; x < size - 1; x++) { const o = y * size + x; if (was[o]! >= 0) continue; left++; const n = new Array<number>(known).fill(0); for (const q of [o - 1, o + 1, o - size, o + size, o - size - 1, o - size + 1, o + size - 1, o + size + 1]) if (was[q]! >= 0) n[was[q]!]!++; const top = Math.max(...n); if (top) id[o] = n.indexOf(top); }
    if (!left) break;
  }
  const [x0, y0, x1, y1] = d.box, w = Math.min(0.92, (0.88 * (x1 - x0)) / ((y1 - y0) * d.aspect)), h = 0.88;
  return (px, py) => {
    const u = (px - 0.5) / w + 0.5, v = (py - 0.5) / h + 0.5; if (u < 0 || u >= 1 || v < 0 || v >= 1 || !d.keep(u, v)) return null;
    const sx = x0 + u * (x1 - x0), sy = y0 + v * (y1 - y0), k = id[Math.floor(sy * size) * size + Math.floor(sx * size)]!;
    if (k > 0) return cols[k]!; const f = d.fill?.(sx, sy); return f ? hexc(f) : null;
  };
}
/** Almadena's sixteen-rayed sun, drawn whole: on the shield the boss covers its middle. */
const sun: Device = (x, y) => {
  const dx = x - 0.5, dy = y - 0.5, r = Math.hypot(dx, dy), k = Math.PI / 8, a = Math.atan2(dx, -dy) / k, i = Math.round(a), off = Math.abs(a - i) * k * r, long = i % 2 ? 0.34 : 0.45, half = 0.058 * (1 - (r - 0.17) / (long - 0.17));
  const gold = hexc('#eab021'), deep = hexc('#a8720e');
  if (r < 0.185) return r > 0.170 || (r > 0.118 && r < 0.130) ? deep : gold;
  return r < long && off < half ? gold : r < long * 1.04 && off < half + 0.009 ? deep : null;
};
const DEVICE: Readonly<Record<FactionId, () => Device>> = {
  // the shield's boss sits on the eagle's breast; on the sail the breast is white
  valley: () => lift({ tex: shieldEagle(384, 0.64, 1.09, 59).albedo, field: '#2348b4', inks: ['#f1ebdc', '#d0a04a', '#152c74'], box: [0.12, 0.13, 0.88, 0.84], aspect: 1.09 / 0.64, keep: () => true, fill: (x, y) => (Math.hypot((x - 0.5) * 0.64, (y - 0.5) * 1.09) < 0.122 ? '#f1ebdc' : null) }),
  southland: () => sun,
  cascadia: () => lift({ tex: shieldOrca(384, 0.58, 1.12, 61).albedo, field: '#f0b226', inks: ['#10301f', '#f1e8cf'], box: [0.1, 0.07, 0.92, 0.93], aspect: 1.12 / 0.58, keep: (x, y) => Math.hypot((x - 0.5) / 0.49, (y - 0.5) / 0.52) < 0.95 }),
  // Tallas builds none, but sails those it has taken, or has built where others live
  basin: () => lift({ tex: shieldHorse(384, 71).albedo, field: '#1d1d22', inks: ['#2aa39a', '#c9c6bb'], box: [0.16, 0.16, 0.84, 0.84], aspect: 1, keep: (x, y) => Math.hypot(x - 0.5, y - 0.5) < 0.6 }),
};
/** Share of the width that is cloth and device; the rest is the hem's color. */
const CLOTH = 0.94;

/** `faction`: whose ship it is. Left out, that of the people who build her. */
export function sailPicture(id: ShipId, size = 256, faction: FactionId = SHIPS[id].faction): Tex {
  const device = DEVICE[faction](), col = FACTION_COLORS[faction], field = hexc(col.field), trim = hexc(faction === 'valley' ? '#f1ebdc' : col.trim), data = new Uint8Array(size * size * 4), S = [0.25, 0.75];
  for (let y = 0; y < size; y++) for (let x = 0; x < size; x++) {
    const o = (y * size + x) * 4, c: C3 = [0, 0, 0], weave = 0.985 + 0.015 * Math.sin(y * 1.9) * Math.sin(x * 1.9);
    for (const a of S) for (const b of S) { const px = (x + a) / size / CLOTH, q = px > 1 ? trim : device(px, (y + b) / size) ?? field; for (let j = 0; j < 3; j++) c[j]! += q[j]! / 4; }
    for (let j = 0; j < 3; j++) data[o + j] = Math.min(255, c[j]! * 255 * weave);
    data[o + 3] = 255;
  }
  return { size, data };
}
