// From a finger to a course (#379): what is drawn on the water becomes a few points a squadron can row by. No Babylon here, so it is tested headless.
import { LAST, POINTS, type Point } from '../../naval';

/** Metres between two points of a course at the least. */
const STEP = 16;
const far = (a: Point, b: Point): number => Math.hypot(a[0] - b[0], a[1] - b[1]);
/** Thins a drawn line: no two points closer than STEP, never more than a course may have, and the last one always kept. */
export function thin(line: readonly Point[]): Point[] {
  for (let step = STEP; ; step *= 1.5) {
    const out: Point[] = [];
    for (const p of line) if (!out.length || far(out[out.length - 1]!, p) >= step) out.push(p);
    const end = line[line.length - 1];
    if (end && out.length > 1 && out[out.length - 1] !== end) out[out.length - 1] = end; else if (end && !out.length) out.push(end);
    if (out.length <= POINTS) return out;
  }
}
/** A course that ends on an enemy: the last stretch before him is left to the squadron, which steers to meet him wherever he has got to. */
export function untilNear(line: readonly Point[], foe: Point, near = LAST): Point[] { const out = [...line]; while (out.length && far(out[out.length - 1]!, foe) < near) out.pop(); return out; }
/** The color of a stretch by the pace the wind leaves: green with it, amber across, red against it. */
export const paceColor = (pace: number): string => (pace >= 1.05 ? '#7fd08a' : pace >= 0.8 ? '#f0cf6a' : '#f07a5a');
/** Seconds before a ram from which on its part and its force are told. Before that the enemy moves too much to promise more than the aim. */
export const SURE = 8;
/** How a ram would go, in a few words: far off only what it aims at and how long it takes, shortly before it what it will do. */
export function strikeWords(s: { readonly part: 'side' | 'bow' | 'stern' | 'board'; readonly harm: number; readonly t: number; readonly men?: readonly [number, number] }): string {
  if (s.part === 'board') return `${s.t > SURE ? `Boards, ${s.t < 95 ? `about ${Math.max(10, Math.round(s.t / 10) * 10)} s` : 'a long way'}` : 'Boards'}${s.men ? `, ${s.men[0]} marines against ${s.men[1]}` : ''}`;
  if (s.t > SURE) return `Aims at the ${s.part}, ${s.t < 95 ? `about ${Math.max(10, Math.round(s.t / 10) * 10)} s` : 'a long way'}`;
  return `Rams the ${s.part}, ${s.harm >= 100 ? 'can sink a ship' : `about ${Math.max(5, Math.round(s.harm / 5) * 5)} of 100 hull`}`;
}
/** Moves a sign up until it lies over none of the others. Null when there is no room for it within three tries. */
export type Box = readonly [left: number, top: number, right: number, bottom: number];
export function clear(b: Box, taken: readonly Box[], step = 18): Box | null {
  for (let i = 0; i < 4; i++) { const y = i * step, m: Box = [b[0], b[1] - y, b[2], b[3] - y]; if (!taken.some(o => m[0] < o[2] && o[0] < m[2] && m[1] < o[3] && o[1] < m[3])) return m; }
  return null;
}
/** The wind, by its force. */
export const windWords = (force: number): string => (force < 0.1 ? 'Calm' : force < 0.45 ? 'Light wind' : force < 0.75 ? 'Fresh wind' : 'Strong wind');
