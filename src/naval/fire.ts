// Fire on the ships (#379): a bolt with burning tow or a lamp knocked over in a fight sets it, the crew puts it out when nobody keeps
// them from it, and it goes over to a ship that is held fast to the burning one. So a prize that burns is one to leave.
import type { Rng } from '../sim/rng';
import { fit, holders } from './boarding';
import { FIRE } from './ships';
import type { SeaBattle, Ship } from './battle';
import type { SeaEvent } from './types';

/** It catches fire, unless it burns already or lies too low in the water for it. */
export function ignite(b: SeaBattle, s: Ship, tell: (e: SeaEvent) => void): void {
  if (s.fire > 0 || s.hull <= 0 || s.gone) return;
  s.fire = FIRE.starts; tell({ kind: 'burns', tick: b.tick, ship: s.id });
}

/** One step of every fire. `sinks`: what becomes of a ship whose hull it has eaten. */
export function flames(b: SeaBattle, rng: Rng, dt: number, tell: (e: SeaEvent) => void, sinks: (s: Ship) => void): void {
  // Lamps and braziers go over where men fight.
  for (const a of b.ships) if (a.grip !== null && a.held > FIRE.after && rng.next() < FIRE.fights * dt) ignite(b, b.ships[a.grip]!, tell);
  for (const s of b.ships.filter(x => x.fire > 0)) {
    if (s.hull <= 0 || s.gone) { s.fire = Math.max(0, s.fire - dt / FIRE.drowns); continue; }
    const on = holders(b, s), busy = on.length > 0 || s.grip !== null;
    // Past a point nobody can put it out any more. While they fight nobody tries.
    s.fire = Math.min(1, s.fire + dt / (busy || s.fire >= FIRE.lost ? FIRE.grows : -FIRE.dies));
    if (s.fire <= 0) { s.fire = 0; tell({ kind: 'out', tick: b.tick, ship: s.id }); continue; }
    s.hull = Math.max(0, s.hull - FIRE.eats * s.fire * dt);
    if (s.fire > 0.4) for (const x of [s, ...on]) if (fit(x) && x.men > 0 && rng.next() < FIRE.kills * s.fire * dt) x.men--;
    for (const x of s.grip === null ? on : [...on, b.ships[s.grip]!]) if (rng.next() < FIRE.leaps * s.fire * dt) ignite(b, x, tell);
    if (s.hull <= 0) sinks(s);
  }
}
