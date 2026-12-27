// The computer at sea (#379): each squadron looks for a prey, goes out to its side and turns in on it. It boards where its marines
// are enough and rams where they are not, comes to the help of friends who are boarded, leaves a prize to the friends who are taking
// it, and rests tired rowers while nobody is near. It gives the same orders a player can give.
import { cos, sin } from '../sim/dmath';
import type { Rng } from '../sim/rng';
import type { SeaBattle } from './battle';
import { holders } from './boarding';
import { away, circle, rows } from './sailing';
import type { How, Point, Side } from './types';

/** Seconds between two looks of one squadron. */
const LOOKS = 9;
/** With less breath than this it rests, as long as no enemy is within so many metres. */
const TIRED = 0.3, QUIET = 260;
/** It boards with so many times their marines. Span Galleys, who have a bridge, dare it with fewer. */
const SURE = 1.6, BOLD = 0.7;
/** It calls its marines back from a ship that burns more than this. */
const LEAVE = 0.5;
export function captain(b: SeaBattle, side: Side, rng: Rng): void {
  const mine = b.squads.filter(q => q.side === side);
  // Nobody fights on for a ship that burns away under his men.
  if (b.tick % 30 === 1) for (const q of mine) if (!q.flees && b.afloat(q.id).some(s => s.grip !== null && !s.leaves && b.ships[s.grip]!.fire > LEAVE)) b.order({ kind: 'recall', squad: q.id }, false);
  mine.forEach((q, i) => {
    // They do not all look at the same moment.
    if ((b.tick + i * 37) % (LOOKS * 30) !== 1) return;
    const lead = b.afloat(q.id)[0];
    if (!lead || q.flees || b.afloat(q.id).some(s => s.grip !== null) || (q.target !== null && !q.course.length)) return; // it is going in, or its marines are over there
    if (lead.fresh < TIRED && !b.ships.some(x => x.side !== side && x.hull > 0 && x.taken === null && !x.gone && away(lead, [x.x, x.z]) < QUIET)) { if (q.course.length) b.order({ kind: 'halt', squad: q.id }, false); return; }
    let best: { id: number; score: number } | null = null;
    for (const x of b.squads) {
      const all = x.side === side ? [] : b.afloat(x.id), foe = all[0];
      if (!foe) continue;
      // Friends who are boarded need help. An enemy whose deck friends fight on is theirs. A squadron that flees is let go.
      const help = all.some(f => f.grip !== null) ? -220 : 0, theirs = all.every(f => holders(b, f).length) ? 300 : 0;
      // One that only drifts can wait.
      const score = away(lead, [foe.x, foe.z]) + 170 * mine.filter(m => m !== q && m.target === x.id).length + (rows(foe) ? 0 : 500) + (x.flees ? 700 : 0) + help + theirs + rng.range(0, 60);
      if (!best || score < best.score) best = { id: x.id, score };
    }
    if (!best) return;
    const foe = b.afloat(best.id)[0]!, r = circle(q.navy), t = Math.min(30, away(lead, [foe.x, foe.z]) / 9), x = foe.x + sin(foe.heading) * foe.speed * t, z = foe.z + cos(foe.heading) * foe.speed * t;
    // Out to the side it is going to, or else the one it is on, far enough to turn in.
    const [px, pz] = q.target === best.id && q.course.length ? q.course[q.course.length - 1]! : [lead.x, lead.z], flank = (px - x) * cos(foe.heading) - (pz - z) * sin(foe.heading) > 0 ? 1 : -1, out: Point = [x + cos(foe.heading) * flank * r * 1.9, z - sin(foe.heading) * flank * r * 1.9];
    const how: How = lead.men > foe.men * (q.navy === 'span' ? BOLD : SURE) ? 'board' : 'ram';
    // To board it goes straight in: any side will do.
    b.order({ kind: 'course', squad: q.id, points: away(lead, [foe.x, foe.z]) < r * 1.6 || (how === 'board' && q.navy === 'span') ? [] : [out], target: best.id, how }, false);
  });
}
