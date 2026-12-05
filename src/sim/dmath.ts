// Deterministic math for the simulation.
// Built only from + - * / and sqrt, which IEEE 754 requires to be exactly rounded, so every
// JavaScript engine (Safari on iPhone, Chrome on a laptop) returns bit-identical results.
// The built-in transcendental functions are allowed to differ between engines, which would
// make two players' copies of the same battle drift apart. Accuracy here is about 1e-14.

export const PI = 3.141592653589793;
export const TAU = 6.283185307179586;
const HALF_PI = 1.5707963267948966;
const LN2 = 0.6931471805599453;

export const sq = (x: number): number => x * x;
export const hypot = (x: number, y: number): number => Math.sqrt(x * x + y * y);

// Taylor series on |y| <= pi/4: terms up to y^17 keep the error far below float precision.
function sinCore(y: number): number {
  const y2 = y * y;
  let t = y, s = y;
  for (let k = 1; k <= 8; k++) { t *= -y2 / ((2 * k) * (2 * k + 1)); s += t; }
  return s;
}
function cosCore(y: number): number {
  const y2 = y * y;
  let t = 1, s = 1;
  for (let k = 1; k <= 8; k++) { t *= -y2 / ((2 * k - 1) * (2 * k)); s += t; }
  return s;
}

// Reduce x to y in [-pi/4, pi/4] plus a quarter-turn count q, so x = y + q * pi/2.
function quarter(x: number): [number, number] {
  const q = Math.round(x / HALF_PI);
  // Two-part constant keeps the reduction accurate for the angles a battle produces.
  const y = (x - q * 1.5707963267341256) - q * 6.077100506506192e-11;
  return [y, ((q % 4) + 4) % 4];
}

export function sin(x: number): number {
  const [y, q] = quarter(x);
  return q === 0 ? sinCore(y) : q === 1 ? cosCore(y) : q === 2 ? -sinCore(y) : -cosCore(y);
}

export function cos(x: number): number {
  const [y, q] = quarter(x);
  return q === 0 ? cosCore(y) : q === 1 ? -sinCore(y) : q === 2 ? -cosCore(y) : sinCore(y);
}

// Arctangent for |x| <= 1: halve the angle twice, then a short series converges fast.
function atanSmall(x: number): number {
  let a = x;
  for (let i = 0; i < 2; i++) a = a / (1 + Math.sqrt(1 + a * a));
  const a2 = a * a;
  let t = a, s = a;
  for (let k = 1; k <= 12; k++) { t *= -a2; s += t / (2 * k + 1); }
  return 4 * s;
}

export function atan(x: number): number {
  if (x > 1) return HALF_PI - atanSmall(1 / x);
  if (x < -1) return -HALF_PI - atanSmall(1 / x);
  return atanSmall(x);
}

export function atan2(y: number, x: number): number {
  if (x > 0) return atan(y / x);
  if (x < 0) return y >= 0 ? atan(y / x) + PI : atan(y / x) - PI;
  if (y > 0) return HALF_PI;
  if (y < 0) return -HALF_PI;
  return 0;
}

export function exp(x: number): number {
  if (x < -708) return 0;
  if (x > 709) return Infinity;
  const k = Math.round(x / LN2);
  const r = (x - k * 0.6931471803691238) - k * 1.9082149292705877e-10;
  let t = 1, s = 1;
  for (let i = 1; i <= 16; i++) { t *= r / i; s += t; }
  // Scale by 2^k with exact doublings or halvings.
  let p = 1;
  const base = k >= 0 ? 2 : 0.5;
  for (let i = 0, n = k >= 0 ? k : -k; i < n; i++) p *= base;
  return s * p;
}

export function log(x: number): number {
  if (!(x > 0)) return x === 0 ? -Infinity : NaN;
  // Write x = m * 2^e with m in [1, 2), using exact halvings and doublings.
  let m = x, e = 0;
  while (m >= 2) { m /= 2; e++; }
  while (m < 1) { m *= 2; e--; }
  // ln(m) = 2 * atanh(z) with z = (m - 1) / (m + 1), and |z| < 1/3.
  const z = (m - 1) / (m + 1), z2 = z * z;
  let t = z, s = z;
  for (let k = 1; k <= 20; k++) { t *= z2; s += t / (2 * k + 1); }
  return 2 * s + e * LN2;
}
