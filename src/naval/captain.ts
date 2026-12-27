// The computer at sea (#379), a first simple one: each squadron looks for a prey, goes out to its side and turns in on it. It gives
// the same orders a player can give. A better one comes with boarding and missiles.
import { cos, sin } from '../sim/dmath';
import type { Rng } from '../sim/rng';
import type { SeaBattle } from './battle';
import { away, circle, rows } from './sailing';
import type { Point, Side } from './types';

/** Seconds between two looks of one squadron. */
const LOOKS = 9;
export function captain(b: SeaBattle, side: Side, rng: Rng): void {
  const mine = b.squads.filter(q => q.side === side);
  mine.forEach((q, i) => {
    // They do not all look at the same moment.
    if ((b.tick + i * 37) % (LOOKS * 30) !== 1) return;
    const lead = b.afloat(q.id)[0];
    if (!lead || (q.target !== null && !q.course.length)) return; // it is going in
    let best: { id: number; score: number } | null = null;
    for (const x of b.squads) {
      const foe = x.side === side ? undefined : b.afloat(x.id)[0];
      if (!foe) continue;
      // One that only drifts can wait.
      const score = away(lead, [foe.x, foe.z]) + 170 * mine.filter(m => m !== q && m.target === x.id).length + (rows(foe) ? 0 : 500) + rng.range(0, 60);
      if (!best || score < best.score) best = { id: x.id, score };
    }
    if (!best) return;
    const foe = b.afloat(best.id)[0]!, r = circle(q.navy), t = Math.min(30, away(lead, [foe.x, foe.z]) / 9), x = foe.x + sin(foe.heading) * foe.speed * t, z = foe.z + cos(foe.heading) * foe.speed * t;
    // Out to the side it is going to, or else the one it is on, far enough to turn in.
    const [px, pz] = q.target === best.id && q.course.length ? q.course[q.course.length - 1]! : [lead.x, lead.z], flank = (px - x) * cos(foe.heading) - (pz - z) * sin(foe.heading) > 0 ? 1 : -1, out: Point = [x + cos(foe.heading) * flank * r * 1.9, z - sin(foe.heading) * flank * r * 1.9];
    b.order({ kind: 'course', squad: q.id, points: away(lead, [foe.x, foe.z]) < r * 1.6 ? [] : [out], target: best.id }, false);
  });
}
