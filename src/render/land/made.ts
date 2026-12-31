// The Narrow Pass, a battlefield that is made up (Eric, Dec 28): a gap 25 m wide in a wall of rock, and beside it two ledges for missile troops.
// Whoever holds it stands south of the rock, where a ramp leads up to each ledge. From the north nobody gets up there. The sandbox
// has it (pass.ts), and in the campaign Sonora and Tioga are fought on it (`NARROW_PASSES`; Eric, Dec 31). It is no real place, so it is not among the
// files in data/hex/battlefields/.
//
// Only + - * / and whole-number hashes, so that every browser makes the same ground and a battle on it can be replayed.
import type { BattlefieldRecord, FieldCover } from '../../shared/hexmap';
import { noise, type FieldGround } from '../field/ground';

/** Metres of the field in one metre of the battle: a battle square of 1,500 m is fought over at 640 m, as on real ground. */
const SCALE = 1500 / 640, N = 400, CELL = 10, STEP = 0.05;
/**
 * In metres of the battle: half the gap, how wide the rock beside it is, how far from the gap the ledges reach, from where to where they go, their
 * height at the rim and how much it rises for each metre back from it, so that the men behind can shoot over it, and the foot of the ramps. All of it lies on the holder's half of the field, so that he can set his men up in it before the battle.
 */
const GAP = 16, ROCK = 8, LEDGE = 62, FRONT = -34, BACK = -176, HIGH = 11, RISE = 0.09, RAMP = -240;

const part = (v: number, from: number, to: number): number => Math.max(0, Math.min(1, (v - from) / (to - from)));
const soft = (t: number): number => t * t * (3 - 2 * t);
/** Height in metres at (x, z) of the battle, seen by the side that holds the pass: it stands at z below 0 and looks to the enemy above 0. */
export function passHeight(x: number, z: number): number {
  const a = Math.max(x, -x), far = part(a, 300, 850), out = part(Math.max(z, -z), 120, 700);
  const wander = (noise(x, 0, 90, 41) - 0.5) * 26 * part(a, LEDGE, 160), top = 34 + 16 * noise(x, z, 70, 42) + 9 * noise(x, z, 21, 43) + 45 * far;
  const rock = top * soft(Math.min(part(z - wander, BACK - 36, BACK + 4), part(wander - z, 2, 40)));
  const land = 1.6 * noise(x, z, 75, 44) + (10 + 26 * noise(x, z, 260, 45)) * out;
  const back = (LEDGE - GAP - ROCK) * part(a, GAP + ROCK, LEDGE);
  const ledge = (HIGH + RISE * back) * Math.min(part(z, RAMP, BACK), 1 - part(z, FRONT, FRONT + 14)), beside = ledge * part(a, GAP, GAP + ROCK);
  return land + (a < LEDGE ? beside : ledge + (rock - ledge) * part(a, LEDGE, LEDGE + 16));
}

/** In the form of the real fields. It has no files and lies in no hex. */
export const NARROW_PASS: BattlefieldRecord = { id: 'narrow-pass', name: 'The Narrow Pass', area: 'cajon', at: [0, 0], xy: [0, 0], hex: '', sizeM: N * CELL, cellM: CELL, height: '', heightStepM: STEP, elevMinM: 0, elevMaxM: 200, coverMap: '', box: { x: 0, y: 0, sizeM: 1500, facing: 0 }, why: 'A gap one unit wide, with a ledge on each side for missile troops.', changes: [] };

export function madeGround(covers: readonly FieldCover[]): FieldGround {
  const raw = new Uint16Array(N * N), h = new Float32Array(N * N), cover = new Uint8Array(N * N), code = (c: FieldCover): number => Math.max(0, covers.indexOf(c)), [grass, scrub, forest, bare] = (['grass', 'scrub', 'forest', 'bare'] as const).map(code) as [number, number, number, number];
  for (let j = 0; j < N; j++) for (let i = 0; i < N; i++) {
    const x = ((i - (N - 1) / 2) * CELL) / SCALE, z = (((N - 1) / 2 - j) * CELL) / SCALE, k = j * N + i, v = passHeight(x, z), a = Math.max(x, -x);
    raw[k] = Math.round((v * SCALE) / STEP); h[k] = raw[k]! * STEP;
    const dx = passHeight(x + 4, z) - passHeight(x - 4, z), dz = passHeight(x, z + 4) - passHeight(x, z - 4), steep = dx * dx + dz * dz > 14; // about 25 degrees
    cover[k] = steep || (a < GAP && z > -130 && z < 0) ? bare : v > 26 ? (noise(x, z, 40, 46) > 0.45 ? forest : scrub) : noise(x, z, 60, 47) > 0.62 ? scrub : grass;
  }
  return { n: N, cell: CELL, half: (N * CELL) / 2, base: 0, h, cover, raw, step: STEP };
}
