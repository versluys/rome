// The shapes of the shut gate (#373). Owned by the Art agent. render/siege/props.ts says where each timber stands, how it breaks and
// where it falls; this file says what it looks like. Each timber is a piece of its own with its middle at the origin: x along the gate,
// y up, z into the city. The outside, which the ram strikes, is -z.
import { rnd, Solid, STUFF, tint, type V } from './solid';

/** What a timber is: it decides its shape. */
export type Make = 'plank' | 'leaf' | 'tooth' | 'post' | 'beam' | 'band' | 'hinge' | 'plate' | 'ring' | 'bar' | 'deck' | 'boss';
export interface GateTimber { readonly make: Make; readonly w: number; readonly h: number; readonly d: number; /** Where its middle stands, for the light on it. */ readonly x: number; readonly y: number; /** How dark or bright it is by nature. */ readonly tone: number; /** Its lower and its upper end are broken wood, that fits the piece beyond it. */ readonly low: number; readonly high: number; readonly ends?: 'left' | 'right' }

/** The splinters where a plank is broken: how far its end reaches at each place across it. The same number gives both sides of the break. */
const break_ = (seed: number, deep: number) => (k: number): number => { const i = k * 5, a = Math.floor(i), t = i - a, q = (j: number): number => (rnd(seed, j) - 0.5) * 2 * deep * (j % 2 ? 1 : -0.7); return q(a) + (q(a + 1) - q(a)) * t; };

export function gateSolid(all: readonly GateTimber[]): Solid {
  const g = new Solid();
  all.forEach((t, i) => {
    g.piece = i; const { w, h, d } = t, r = (k: number): number => rnd(i, k), X = w / 2, Y = h / 2, Z = d / 2;
    // darker low down where the mud splashes, and just under what juts out above
    g.shade = (p, n) => { const y = t.y + p[1]; return 1.3 * t.tone * (y < 0.9 ? 0.66 + 0.38 * Math.max(0, y) / 0.9 : 1) * (0.95 + 0.07 * n[1]) * (n[2] > 0.5 ? 0.88 : 1); };
    const low = t.low ? break_(t.low, 0.17) : null, high = t.high ? break_(t.high, 0.17) : null;
    switch (t.make) {
      case 'plank': g.plank([0, 0, 0], w, h, d, r(1) < 0.25 ? STUFF.grey : STUFF.oak, low, high); break;
      case 'leaf': g.plank([0, 0, 0], w, h, d, STUFF.red, low, high); break;
      case 'tooth': { // two boards together, cut to a slope, so that arrows glance off
        const cut = (k: number): number => 0.16 * (1 - Math.abs(k * 2 - 1)); g.plank([-X / 2, 0, 0], X - 0.01, h, d, STUFF.oak, null, k => cut(k / 2), 2).plank([X / 2, 0, 0], X - 0.01, h, d, STUFF.oak, null, k => cut(0.5 + k / 2), 2);
        g.timber([-X, Y - 0.24, -Z - 0.03], [X, Y - 0.24, -Z - 0.03], 0.07, 0.12, STUFF.dark); break;
      }
      case 'post': g.timber([0, -Y, 0], [0, Y, 0], w, d, STUFF.dark, { edge: 0.05 }); if (h > 6.5) g.timber([0, Y - 0.14, 0], [0, Y + 0.06, 0], w + 0.16, d + 0.16, STUFF.iron, { edge: 0.02 }).timber([0, Y + 0.06, 0], [0, Y + 0.42, 0], w + 0.06, d + 0.06, STUFF.bronze, { taper: 0.92, cut: STUFF.bronze }); if (w > 0.45) for (const y of [-Y + 0.65, -Y + 2.6, -Y + 4.5]) if (y < Y - 0.2) g.turned([0, y - 0.09, 0], [0, y + 0.09, 0], [[0, X * 1.36], [0.18, X * 1.36]], STUFF.iron, 4, false); break;
      case 'beam': g.timber([-X, 0, 0], [X, 0, 0], d, h, STUFF.dark, { edge: 0.035 }); if (h > 0.2 && d > 0.2 && w > 1) for (let k = 0; k < Math.round(w / 1.3); k++) g.stud([-X + (k + 0.5) * (w / Math.round(w / 1.3)), 0, -Z], [0, 0, -1], 0.065); break;
      case 'deck': { const n = Math.max(1, Math.round(w / 0.42)); for (let k = 0; k < n; k++) g.timber([-X + (k + 0.5) * (w / n), 0, -Z - 0.08 * r(k)], [-X + (k + 0.5) * (w / n), 0, Z + 0.1 * r(k + 20)], w / n - 0.02, h, tint(STUFF.grey, 0.8 + 0.3 * r(k + 9)), { edge: 0.012 }); break; }
      case 'bar': g.timber([-X, 0, 0], [X, 0, 0], d, h, STUFF.pale, { edge: 0.04, cut: STUFF.fresh }); for (let k = 0; k < 6; k++) { const s = t.ends === 'left' ? -1 : 1, y = (rnd(i, k) - 0.5) * h * 0.8, z = (rnd(i, k + 7) - 0.5) * d * 0.8; g.timber([s * (X - 0.05), y, z], [s * (X + 0.12 + 0.3 * rnd(i, k + 3)), y * 1.1, z * 1.1], 0.08, 0.07, STUFF.pale, { taper: 0.8, cut: STUFF.fresh }); } break;
      // iron across a leaf, with a row of nails with great heads
      case 'band': g.timber([-X, 0, 0], [X, 0, 0], d, h, STUFF.iron, { edge: 0.012, cut: STUFF.iron }); for (let k = 0, n = Math.max(1, Math.round(w / 0.5)); k < n; k++) g.stud([-X + ((k + 0.5) * w) / n, 0, -Z], [0, 0, -1], 0.082, STUFF.bronze, 7); break;
      case 'hinge': { // a strap that runs out in a leaf's point, and the pin it turns on
        const s = Math.sign(t.x), at = (k: number): V => [s * (X - k * w), 0, 0]; g.timber(at(0), at(0.8), d, h, STUFF.iron, { edge: 0.012, cut: STUFF.iron }).timber(at(0.78), at(1), d, h * 1.7, STUFF.iron, { edge: 0.012, taper: 0.9, cut: STUFF.iron }); for (const k of [0.15, 0.4, 0.65]) g.stud([at(k)[0], 0, -Z], [0, 0, -1], 0.07, STUFF.bronze, 7);
        g.pole([s * (X + 0.03), -0.3, 0], [s * (X + 0.03), 0.3, 0], 0.1, 0.1, STUFF.iron, 8, STUFF.iron); break;
      }
      // a plate where the leaves meet, with a face of nails
      case 'plate': g.timber([0, -Y, 0], [0, Y, 0], w, d, STUFF.iron, { edge: 0.012, cut: STUFF.iron }); for (let y = -Y + 0.2; y < Y; y += 0.42) g.stud([0, y, -Z], [0, 0, -1], 0.06, STUFF.bronze, 6); break;
      case 'ring': g.turned([0, 0, 0], [0, 0, -0.16], [[0, 0.26], [0.05, 0.26], [0.09, 0.14], [0.16, 0.06], [0.16, 0]], STUFF.bronze, 14); for (let k = 0; k < 12; k++) { const a = (q: number): V => { const e = (q / 12) * Math.PI * 2; return [Math.sin(e) * 0.27, -0.27 + Math.cos(e) * 0.27 + 0.02, -0.15 - 0.03 * Math.cos(e)]; }; g.pole(a(k), a(k + 1), 0.035, 0.035, STUFF.bronze, 5, null); } break;
      case 'boss': g.turned([0, 0, Z], [0, 0, -Z], [[0, 0], [0, X], [d * 0.35, X], [d * 0.35, X * 0.8], [d * 0.6, X * 0.55], [d, 0]], STUFF.bronze, 18); break;
    }
  });
  g.shade = null; return g;
}
