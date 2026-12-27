// The sign of an elite unit (#359): a laurel wreath, one for all four of them. It is drawn once here, as a mask for
// the cards (struck in the color of the text, like the sword and breastplate of KIT_ICON in src/screens/building-icons.ts)
// and as a path for the flag over a unit. Few leaves and thick ones: on a card it is 14 pixels wide.
const TAU = Math.PI * 2;
/** Four leaves a side, from the foot up, on a grid of 48: where a leaf starts, on a ring round the middle, and which way it points, degrees clockwise from up. They splay outward, or they melt into a horseshoe. */
const RING = 14, LEAVES = [-150, -114, -78, -42].map((a, i) => ({ x: 24 + Math.sin(a * TAU / 360) * RING, y: 25 - Math.cos(a * TAU / 360) * RING, turn: a + 90 - [30, 28, 24, 12][i]!, long: 14, wide: 4.6 }));
type Curve = readonly [x0: number, y0: number, cx1: number, cy1: number, x1: number, y1: number, cx2: number, cy2: number];
/** One leaf: two bowed edges from its foot to its point. `side` -1 is the left half of the wreath, 1 the right. */
function leaf(l: (typeof LEAVES)[number], side: 1 | -1): Curve {
  const a = l.turn * TAU / 360, dx = Math.sin(a), dy = -Math.cos(a), x0 = l.x, y0 = l.y, at = (k: number, w: number): [number, number] => [x0 + dx * l.long * k - dy * w, y0 + dy * l.long * k + dx * w], m = (x: number): number => (side < 0 ? x : 48 - x), [cx1, cy1] = at(0.45, l.wide * 1.25), [x1, y1] = at(1, 0), [cx2, cy2] = at(0.45, -l.wide * 1.25);
  return [m(x0), y0, m(cx1), cy1, m(x1), y1, m(cx2), cy2];
}
const HALF = (side: 1 | -1): readonly Curve[] => LEAVES.map(l => leaf(l, side));
const LEFT = HALF(-1), RIGHT = HALF(1);
const f = (x: number): string => String(+x.toFixed(1)), path = (c: Curve): string => `M${f(c[0])} ${f(c[1])}Q${f(c[2])} ${f(c[3])} ${f(c[4])} ${f(c[5])}Q${f(c[6])} ${f(c[7])} ${f(c[0])} ${f(c[1])}z`;
/** The stems the leaves grow on: open at the top, 34 degrees each side of it. */
const GAP = 34 * TAU / 360, STEM = `M${f(24 - Math.sin(GAP) * RING)} ${f(25 - Math.cos(GAP) * RING)}A${RING} ${RING} 0 1 0 ${f(24 + Math.sin(GAP) * RING)} ${f(25 - Math.cos(GAP) * RING)}`;
/** For the `style` of an `<i class="kp">`, as the marks for better arms and armor are used. */
export const ELITE_ICON = `--i:url("data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 48 48"><path d="${LEFT.map(path).join('')}"/><path d="${RIGHT.map(path).join('')}" opacity=".72"/><path d="${STEM}" fill="none" stroke="#000" stroke-width="2.6"/></svg>`)}")`;
/** The words behind the sign. */
export const ELITE_WORDS = 'Elite';
/** The wreath round the middle (x, y), filled with the current fill color and `r` from its middle to its rim: on a flag, round the picture of the unit's class. */
export function drawEliteSign(ctx: Pick<CanvasRenderingContext2D, 'save' | 'restore' | 'translate' | 'scale' | 'beginPath' | 'moveTo' | 'quadraticCurveTo' | 'closePath' | 'fill' | 'arc' | 'stroke' | 'fillStyle' | 'strokeStyle' | 'lineWidth'>, x: number, y: number, r: number): void {
  ctx.save(); ctx.translate(x, y); ctx.scale(r / 23, r / 23); ctx.translate(-24, -24); ctx.beginPath();
  for (const c of [...LEFT, ...RIGHT]) { ctx.moveTo(c[0], c[1]); ctx.quadraticCurveTo(c[2], c[3], c[4], c[5]); ctx.quadraticCurveTo(c[6], c[7], c[0], c[1]); ctx.closePath(); }
  ctx.fill(); ctx.beginPath(); ctx.arc(24, 25, RING, GAP - TAU / 4, TAU * 0.75 - GAP); ctx.strokeStyle = ctx.fillStyle; ctx.lineWidth = 2.6; ctx.stroke(); ctx.restore();
}
