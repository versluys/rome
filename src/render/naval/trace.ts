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
/** How a ram would go, in a few words. */
export const strikeWords = (s: { readonly part: 'side' | 'bow' | 'stern'; readonly harm: number }): string => `Ram into the ${s.part}, ${s.harm >= 100 ? 'sinks a whole ship' : `${Math.round(s.harm)} of 100 hull`}`;
/** The wind, by its force. */
export const windWords = (force: number): string => (force < 0.1 ? 'Calm' : force < 0.45 ? 'Light wind' : force < 0.75 ? 'Fresh wind' : 'Strong wind');
