// Color-vision checks for faction palettes. Owned by the Art agent. No Babylon, runs in Node.
// Simulation: Machado, Oliveira and Fernandes (2009), full-severity matrices, applied in linear RGB.
// Distance: CIEDE2000. As a rule of thumb, under 10 is easy to confuse at a glance, over 20 is clear.
import type { Rgb, StyleOption } from './types';

export type Vision = 'normal' | 'protanopia' | 'deuteranopia' | 'tritanopia';
export const VISIONS: readonly Vision[] = ['normal', 'protanopia', 'deuteranopia', 'tritanopia'];

/** Row-major 3x3 matrices, linear RGB in, linear RGB out. Also used by the preview's SVG filter. */
export const CVD_MATRIX: Readonly<Record<Exclude<Vision, 'normal'>, readonly number[]>> = {
  protanopia: [0.152286, 1.052583, -0.204868, 0.114503, 0.786281, 0.099216, -0.003882, -0.048116, 1.051998],
  deuteranopia: [0.367322, 0.860646, -0.227968, 0.280085, 0.672501, 0.047413, -0.01182, 0.04294, 0.968881],
  tritanopia: [1.255528, -0.076749, -0.178779, -0.078411, 0.930809, 0.147602, 0.004733, 0.691367, 0.3039],
};

const lin = (c: number) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
const gam = (c: number) => { c = Math.min(1, Math.max(0, c)); return c <= 0.0031308 ? c * 12.92 : 1.055 * c ** (1 / 2.4) - 0.055; };

export function simulate(c: Rgb, v: Vision): Rgb {
  if (v === 'normal') return c;
  const m = CVD_MATRIX[v], l = c.map(lin);
  return [0, 1, 2].map(r => gam(m[r * 3]! * l[0]! + m[r * 3 + 1]! * l[1]! + m[r * 3 + 2]! * l[2]!)) as unknown as Rgb;
}

function lab(c: Rgb): [number, number, number] {
  const [r, g, b] = c.map(lin) as [number, number, number];
  const X = (0.4124 * r + 0.3576 * g + 0.1805 * b) / 0.95047, Y = 0.2126 * r + 0.7152 * g + 0.0722 * b, Z = (0.0193 * r + 0.1192 * g + 0.9505 * b) / 1.08883;
  const f = (t: number) => (t > 0.008856 ? Math.cbrt(t) : 7.787 * t + 16 / 116);
  return [116 * f(Y) - 16, 500 * (f(X) - f(Y)), 200 * (f(Y) - f(Z))];
}

/** CIEDE2000 color difference between two sRGB colors. */
export function deltaE(c1: Rgb, c2: Rgb): number {
  const [L1, a1, b1] = lab(c1), [L2, a2, b2] = lab(c2), rad = Math.PI / 180;
  const C1 = Math.hypot(a1, b1), C2 = Math.hypot(a2, b2), Cb = (C1 + C2) / 2;
  const G = 0.5 * (1 - Math.sqrt(Cb ** 7 / (Cb ** 7 + 25 ** 7)));
  const ap1 = a1 * (1 + G), ap2 = a2 * (1 + G), Cp1 = Math.hypot(ap1, b1), Cp2 = Math.hypot(ap2, b2);
  const hue = (x: number, y: number) => { const t = Math.atan2(y, x) / rad; return t < 0 ? t + 360 : t; };
  const hp1 = hue(ap1, b1), hp2 = hue(ap2, b2);
  const dL = L2 - L1, dC = Cp2 - Cp1;
  let dh = hp2 - hp1; if (Cp1 * Cp2 === 0) dh = 0; else if (dh > 180) dh -= 360; else if (dh < -180) dh += 360;
  const dH = 2 * Math.sqrt(Cp1 * Cp2) * Math.sin(dh * rad / 2);
  const Lb = (L1 + L2) / 2, Cpb = (Cp1 + Cp2) / 2;
  let hb = hp1 + hp2; if (Cp1 * Cp2 !== 0) { hb = Math.abs(hp1 - hp2) > 180 ? (hp1 + hp2 + 360) / 2 : (hp1 + hp2) / 2; if (hb >= 360) hb -= 360; }
  const T = 1 - 0.17 * Math.cos((hb - 30) * rad) + 0.24 * Math.cos(2 * hb * rad) + 0.32 * Math.cos((3 * hb + 6) * rad) - 0.2 * Math.cos((4 * hb - 63) * rad);
  const dt = 30 * Math.exp(-(((hb - 275) / 25) ** 2)), RC = 2 * Math.sqrt(Cpb ** 7 / (Cpb ** 7 + 25 ** 7));
  const SL = 1 + 0.015 * (Lb - 50) ** 2 / Math.sqrt(20 + (Lb - 50) ** 2), SC = 1 + 0.045 * Cpb, SH = 1 + 0.015 * Cpb * T, RT = -Math.sin(2 * dt * rad) * RC;
  return Math.sqrt((dL / SL) ** 2 + (dC / SC) ** 2 + (dH / SH) ** 2 + RT * (dC / SC) * (dH / SH));
}

export interface PaletteCheck { readonly vision: Vision; readonly riverVsClans: number; readonly riverVsGrass: number; readonly clansVsGrass: number }

/** Average grass color of a style (noise and dryness at their mean, height 5 m). */
export function grassColor(style: StyleOption): Rgb {
  const T = style.terrain;
  return [0, 1, 2].map(i => T.base[i]! + T.variation[i]! * 0.5 + T.dry[i]! * 0.1 + T.heightTint[i]! * 5) as unknown as Rgb;
}

/** Faction signal colors against each other and against the grass, for each kind of color vision. */
export function checkStyle(style: StyleOption): PaletteCheck[] {
  const r = style.factions[0].roles.primary, c = style.factions[1].roles.primary, g = grassColor(style);
  return VISIONS.map(v => {
    const R = simulate(r, v), C = simulate(c, v), G = simulate(g, v);
    return { vision: v, riverVsClans: deltaE(R, C), riverVsGrass: deltaE(R, G), clansVsGrass: deltaE(C, G) };
  });
}
