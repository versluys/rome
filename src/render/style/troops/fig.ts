// One troop figure while it is being modelled: geometry per material slot (North Star troops).
// It is a hero Model, so the hero's body, hands, helmets and garments build straight into it. The
// extra material slots (horse coat, trim cloth) are plain names; paint.ts gives each its color.
import { Model } from '../hero/model';
import type { MatKey } from '../hero/model';
import type { Geo, Xf } from '../hero/geom';

export class Fig extends Model {
  /** Buffer for a material slot. */
  p(slot: string): Geo { return this.g('root', slot as MatKey); }
  /** Segment count at this figure's detail. */
  k(n: number): number { return this.n(n, 4); }
  /** Copy another figure into this one through a transform (a rider onto his horse). */
  add(o: Model, m: Xf): void { for (const part of o.parts.values()) this.g(part.bone, part.mat).append(part.geo, m); }
}
