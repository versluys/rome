// Arrows, javelins and the machines on deck (#379). Every ship throws by itself at the nearest enemy it can reach. They thin out the
// marines before a boarding. They sink nobody.
import { cos, hypot, sin } from '../sim/dmath';
import type { Rng } from '../sim/rng';
import { fit } from './boarding';
import { ignite } from './fire';
import { ARROWS, BOLT, FIRE } from './ships';
import type { SeaBattle, Ship } from './battle';
import type { SeaEvent } from './types';

/** One step. `breaks` takes oars from a side of a ship: 0 the right, 1 the left. */
export function missiles(b: SeaBattle, rng: Rng, dt: number, tell: (e: SeaEvent) => void, breaks: (s: Ship, side: 0 | 1, share: number) => void): void {
  const on = b.ships.filter(fit), busy = new Set(on.flatMap(s => (s.grip === null ? [] : [s.id, s.grip]))), after: (() => void)[] = [];
  for (const s of on) {
    s.arrows -= dt; if (s.navy === BOLT.navy) s.bolt -= dt;
    // Nobody throws from a deck that is fought over, or into one.
    if (busy.has(s.id) || !s.men || (s.arrows > 0 && (s.navy !== BOLT.navy || s.bolt > 0))) continue;
    let foe: Ship | null = null, d: number = BOLT.range;
    for (const x of on) { const r = x.side === s.side || busy.has(x.id) ? Infinity : hypot(x.x - s.x, x.z - s.z); if (r < d) { d = r; foe = x; } }
    if (!foe) continue;
    const x = foe;
    if (s.arrows <= 0 && d < ARROWS.range) {
      s.arrows = ARROWS.every;
      const shots = Math.min(s.men, ARROWS.most); let fell = 0;
      for (let i = 0; i < shots; i++) if (rng.next() * 100 < ARROWS.hits) fell++;
      fell = Math.min(fell, x.men); after.push(() => { x.men = Math.max(0, x.men - fell); }); tell({ kind: 'arrows', tick: b.tick, by: s.id, ship: x.id, shots, fell, hit: fell > 0 });
    }
    if (s.navy === BOLT.navy && s.bolt <= 0) {
      s.bolt = BOLT.every;
      const hit = rng.next() * 100 < BOLT.hits, fell = hit && x.men > 0 ? 1 : 0, burns = hit && rng.next() * 100 < FIRE.bolt;
      // It strikes the side it comes from.
      if (hit) after.push(() => { x.men = Math.max(0, x.men - fell); x.hull = Math.max(1, x.hull - BOLT.hull); breaks(x, (s.x - x.x) * cos(x.heading) - (s.z - x.z) * sin(x.heading) > 0 ? 0 : 1, BOLT.oars); });
      tell({ kind: 'bolt', tick: b.tick, by: s.id, ship: x.id, shots: 1, fell, hit });
      if (burns) after.push(() => ignite(b, x, tell));
    }
  }
  for (const f of after) f();
}
