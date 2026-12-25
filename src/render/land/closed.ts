// Ground no formation can enter (#229): what to say about it, and how it and the rest of the land look on the minimap.
import { hash, noise } from '../field/ground';
import { mixC, STEEP, TONES, toneOf } from './paint';
import { around } from './shape';
import type { LandGround } from './site';

type Test = (x: number, z: number) => boolean;
export const TOO_STEEP = ['Steep ground', 'Too steep for a unit in ranks'] as const, TOO_DEEP = ['Deep water', 'Too deep to wade'] as const;
/** Why no unit in ranks can go to a spot, or null when it can. */
export const closedAt = (steep: Test, deep: Test, x: number, z: number): readonly [string, string] | null => (deep(x, z) ? TOO_DEEP : steep(x, z) ? TOO_STEEP : null);

/** The land on the minimap: its cover, dark hatched rock where it is too steep, blue water and pale fords. */
export function landPaint(g: LandGround, steep: Test, deep: Test, half: number): (x: number, z: number) => readonly [number, number, number] {
  const out = around(g.field, g.covers, g.site.box, half);
  const inFord = (x: number, z: number): boolean => { const { k, s, c, x: x0, y: y0 } = out.place, e = x0 + k * (x * c + z * s), o = y0 + k * (z * c - x * s); return g.fords.some(f => Math.hypot(e - f.x, o - f.y) < f.r); };
  return (x, z) => {
    const cover = out.cover(x, z), inside = Math.max(Math.abs(x), Math.abs(z)) < half;
    if (cover === 'water') return inFord(x, z) ? [0.62, 0.72, 0.68] : [0.16, 0.36, 0.5];
    if (inside && deep(x, z)) return [0.16, 0.36, 0.5];
    const shut = inside ? steep(x, z) : Math.hypot(out.H(x + 4, z) - out.H(x - 4, z), out.H(x, z + 4) - out.H(x, z - 4)) / 8 > STEEP;
    if (shut) return (((x + z) % 16) + 16) % 16 < 6 ? mixC(TONES.rockB, [0, 0, 0], 0.35) : TONES.rockB;
    const c = toneOf(cover, noise(x, z, 70, 96)), w = 0.94 + 0.12 * hash(Math.floor(x / 3), Math.floor(z / 3), 5);
    // trees darken the ground they stand on
    const d = cover === 'forest' ? 0.85 : cover === 'oak' ? 0.92 : 1;
    return [c[0] * w * d, c[1] * w * d, c[2] * w * d];
  };
}
