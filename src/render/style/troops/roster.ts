// Every figure the two armies field, by figure key (North Star troops, #201). Owned by the Art agent.
// River Republic (blue, red trim): drilled, matching kit. Highland Clans (gold, fir green trim): each
// man in his own clothes, plaid and bare arms. The Legionary and the Torcbearer are Art's hero soldiers
// (../hero) in a fighting stance; the rest of the roster is designed here to stand beside them. figureFor() maps a unit type and side to a figure.
import { Fig } from './fig';
import { horse } from './horse';
import type { HorseOpts } from './horse';
import { man } from './men';
import type { ManOpts } from './men';
import { translate } from './shapes';

export type Side = 0 | 1;
interface Troop { readonly side: Side; readonly man: ManOpts; readonly horse?: HorseOpts & { readonly coat: 'bay' | 'dark' | 'grey' | 'dun' } }

export const TROOPS = {
  heavy: { side: 0, man: { stance: 'line', helmet: 'crest', armour: 'scale', legs: 'greaves', apron: true, scarf: true, shield: 'tall', weapon: 'javelin', scabbard: true } },
  heavyT: { side: 0, man: { stance: 'roof', helmet: 'crest', armour: 'scale', legs: 'greaves', apron: true, scarf: true, shield: 'tall', weapon: 'javelin', scabbard: true } },
  rr_marine: { side: 0, man: { stance: 'sword', helmet: 'pot', armour: 'none', legs: 'bare', hem: 0.66, sash: true, shield: 'round', weapon: 'sword' } },
  rr_archer: { side: 0, man: { stance: 'bow', helmet: 'felt', hair: 'short', armour: 'none', legs: 'bare', hem: 0.60, weapon: 'bow', quiver: true } },
  rr_skirm: { side: 0, man: { stance: 'throw', helmet: 'band', hair: 'short', armour: 'none', legs: 'bare', hem: 0.68, shield: 'small', weapon: 'javelins' } },
  rr_horse: { side: 0, man: { stance: 'ride', helmet: 'pot', armour: 'mail', doublers: false, legs: 'bare', scarf: true, cloak: 'short', shield: 'round', weapon: 'spear' }, horse: { coat: 'bay', cloth: { z0: -0.40, z1: 0.17, drop: 1.05 } } },
  rr_legate: { side: 0, man: { stance: 'rideLance', helmet: 'plume', armour: 'scale', legs: 'bare', cloak: 'long', scabbard: true, weapon: 'lance' }, horse: { coat: 'grey', cloth: { z0: -0.55, z1: 0.17, drop: 1.35 } } },

  hc_torc: { side: 1, man: { stance: 'sword', helmet: 'knob', hair: 'wild', beard: 'full', armour: 'mail', doublers: false, legs: 'trousers', torc: true, cloak: 'long', fur: true, warPaint: true, shield: 'oval', weapon: 'sword' } },
  warband: { side: 1, man: { stance: 'spear', helmet: 'none', hair: 'wild', beard: 'full', warPaint: true, armour: 'none', chest: 'tunic', hem: 0.72, legs: 'trousers', shield: 'round', weapon: 'spear' } },
  hc_archer: { side: 1, man: { stance: 'bow', helmet: 'hood', beard: 'full', armour: 'none', hem: 0.70, legs: 'trousers', weapon: 'bow', quiver: true } },
  hc_skirm: { side: 1, man: { stance: 'throw', helmet: 'none', hair: 'wild', beard: 'moustache', warPaint: true, armour: 'none', chest: 'bare', hem: 0.72, legs: 'trousers', shield: 'small', weapon: 'javelins' } },
  hc_riders: { side: 1, man: { stance: 'ride', helmet: 'none', hair: 'wild', beard: 'moustache', armour: 'none', legs: 'trousers', cloak: 'short', shield: 'round', weapon: 'spear' }, horse: { coat: 'dun', pony: true, cloth: { z0: -0.30, z1: 0.15, drop: 0.75 }, breast: false } },
  hc_hearth: { side: 1, man: { stance: 'rideLance', helmet: 'knob', hair: 'braids', beard: 'full', armour: 'mail', legs: 'trousers', torc: true, cloak: 'long', scabbard: true, weapon: 'lance' }, horse: { coat: 'dark', cloth: { z0: -0.48, z1: 0.17, drop: 1.2 } } },
} as const satisfies Record<string, Troop>;
export type FigureId = keyof typeof TROOPS;
export const FIGURES = Object.keys(TROOPS) as FigureId[];
export const troop = (id: FigureId): Troop => TROOPS[id];

/** The figure for a unit type key and class. Unknown types fall back by class, like the box figures. */
export function figureFor(tk: string, cls: string, side: Side): FigureId {
  const own = (['heavy', 'rr_marine', 'rr_horse', 'rr_legate', 'hc_torc', 'warband', 'hc_riders', 'hc_hearth'] as const).find(k => k === tk);
  if (own && TROOPS[own].side === side) return own;
  const f = side === 0 ? { inf: 'heavy', archer: 'rr_archer', skirm: 'rr_skirm', cav: 'rr_horse', cap: 'rr_legate' } as const : { inf: 'warband', archer: 'hc_archer', skirm: 'hc_skirm', cav: 'hc_riders', cap: 'hc_hearth' } as const;
  return f[cls as keyof typeof f] ?? f.inf;
}

/** Build a figure's full-detail geometry. Facing +z, feet or hooves on y = 0. */
export function buildFigure(id: FigureId, detail = 1): Fig {
  const t = troop(id), out = new Fig(detail);
  if (!t.horse) { man(out, t.man); return out; }
  const h = new Fig(detail), r = new Fig(detail), k = t.horse.pony ? 0.93 : 1;
  horse(h, t.horse); man(r, t.man);
  out.add(h, [k, 0, 0, 0, 0, k, 0, 0, 0, 0, k, 0]);
  // hips are at 0.94 in the man's own space; seat them just above the horse's back
  out.add(r, translate(0, 1.44 * k - 0.86, -0.06));
  return out;
}
