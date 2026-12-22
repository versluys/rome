// Shape helpers for the troop figures: the hero kit's surfaces, re-exported with one addition.
import { surface } from '../hero/geom';
import type { Geo, V3 } from '../hero/geom';
export * from '../hero/geom';
/** A band closed in u (belts, girths). */
export function strapless(g: Geo, nu: number, nv: number, f: (u: number, v: number) => V3, size: [number, number]): Geo { return surface(g, nu, nv, f, { closedU: true, size }); }
