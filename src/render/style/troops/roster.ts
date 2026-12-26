// Every figure the two armies field, by figure key (North Star troops, #201). Owned by the Art agent.
// River Republic (blue, red trim): drilled, matching kit. Highland Clans (gold, fir green trim): each
// man in his own clothes, plaid and bare arms. Tallas (obsidian black, turquoise, the horse): linen
// armour, manes and felt hats. Almadena (linen white, sun yellow, the sun): steel, cones and head cloths. The Legionary and the Torcbearer are Art's hero soldiers
// (../hero) in a fighting stance, and so are the Ward Shield and the Sun Axe (#284); the rest of the
// roster is designed here to stand beside them. figureFor() maps a unit type and faction to a figure.
import { Fig } from './fig';
import { horse, horseTail } from './horse';
import type { HorseOpts } from './horse';
import { man } from './men';
import type { ManOpts } from './men';
import { translate } from './shapes';
import type { FactionId } from '../types';

export type Side = 0 | 1;
interface Troop {
  /** Which of the first two armies he was painted for (soldiers/livery.ts goes by it). Tallas and Almadena stand at 0: none of their colors is one livery.ts would swap. */ readonly side: Side;
  readonly faction: FactionId; readonly man: ManOpts;
  readonly horse?: HorseOpts & { readonly coat: 'bay' | 'dark' | 'grey' | 'dun' | 'black' | 'white' | 'sand' | 'sorrel'; /** Mane and tail, if not the color of the legs. */ readonly mane?: string };
  /** The same model as this figure in other colors: the file stores only the colors (#284). */ readonly like?: string;
  /** Built anew for each level of detail, thicker and plainer far off, instead of simplified from one model (the elites, #359). */ readonly levels?: boolean;
  /** Triangles he may have, as a share of the common budget: a man and a machine in one. */ readonly rich?: number;
  /** His armor is burnished like a mirror (load.ts). */ readonly mirror?: boolean;
  /** Metres he may stand and run away from his place in the ranks. Only drawn: the battle knows nothing of it. */ readonly loose?: number;
}
/** The shared archers and skirmishers, one model in three liveries. */
const ARCHER = { stance: 'bow', helmet: 'felt', hair: 'short', armour: 'none', legs: 'bare', hem: 0.60, weapon: 'bow', quiver: true } as const satisfies ManOpts;
const SKIRM = { stance: 'throw', helmet: 'band', hair: 'short', armour: 'none', legs: 'bare', hem: 0.68, shield: 'small', weapon: 'javelins' } as const satisfies ManOpts;

export const TROOPS = {
  heavy: { side: 0, faction: 'valley', man: { stance: 'line', helmet: 'crest', armour: 'scale', legs: 'greaves', apron: true, scarf: true, shield: 'tall', weapon: 'javelin', scabbard: true } },
  heavyT: { side: 0, faction: 'valley', man: { stance: 'roof', helmet: 'crest', armour: 'scale', legs: 'greaves', apron: true, scarf: true, shield: 'tall', weapon: 'javelin', scabbard: true } },
  rr_marine: { side: 0, faction: 'valley', man: { stance: 'sword', helmet: 'pot', armour: 'none', legs: 'bare', hem: 0.66, sash: true, shield: 'round', weapon: 'sword' } },
  rr_archer: { side: 0, faction: 'valley', man: ARCHER },
  /** Elite (#359): one man, one machine. */
  rr_bolts: { side: 0, faction: 'valley', man: { stance: 'bolt', helmet: 'pot', armour: 'mail', doublers: false, legs: 'bare', hem: 0.62, scarf: true, arms: 'bracers', machine: true }, levels: true, rich: 1.22 },
  rr_skirm: { side: 0, faction: 'valley', man: SKIRM },
  rr_horse: { side: 0, faction: 'valley', man: { stance: 'ride', helmet: 'pot', armour: 'mail', doublers: false, legs: 'bare', scarf: true, cloak: 'short', shield: 'round', weapon: 'spear' }, horse: { coat: 'bay', cloth: { z0: -0.40, z1: 0.17, drop: 1.05 } } },
  rr_legate: { side: 0, faction: 'valley', man: { stance: 'rideLance', helmet: 'plume', armour: 'scale', legs: 'bare', cloak: 'long', scabbard: true, weapon: 'lance' }, horse: { coat: 'grey', cloth: { z0: -0.55, z1: 0.17, drop: 1.35 } } },

  hc_torc: { side: 1, faction: 'cascadia', man: { stance: 'sword', helmet: 'knob', hair: 'wild', beard: 'full', armour: 'mail', doublers: false, legs: 'trousers', torc: true, cloak: 'long', fur: true, warPaint: true, shield: 'oval', weapon: 'sword' } },
  warband: { side: 1, faction: 'cascadia', man: { stance: 'spear', helmet: 'none', hair: 'wild', beard: 'full', warPaint: true, armour: 'none', chest: 'tunic', hem: 0.72, legs: 'trousers', shield: 'round', weapon: 'spear' } },
  hc_archer: { side: 1, faction: 'cascadia', man: { stance: 'bow', helmet: 'hood', beard: 'full', armour: 'none', hem: 0.70, legs: 'trousers', weapon: 'bow', quiver: true } },
  hc_skirm: { side: 1, faction: 'cascadia', man: { stance: 'throw', helmet: 'none', hair: 'wild', beard: 'moustache', warPaint: true, armour: 'none', chest: 'bare', hem: 0.72, legs: 'trousers', shield: 'small', weapon: 'javelins' } },
  hc_riders: { side: 1, faction: 'cascadia', man: { stance: 'ride', helmet: 'none', hair: 'wild', beard: 'moustache', armour: 'none', legs: 'trousers', cloak: 'short', shield: 'round', weapon: 'spear' }, horse: { coat: 'dun', pony: true, cloth: { z0: -0.30, z1: 0.15, drop: 0.75 }, breast: false } },
  hc_hearth: { side: 1, faction: 'cascadia', man: { stance: 'rideLance', helmet: 'knob', hair: 'braids', beard: 'full', armour: 'mail', legs: 'trousers', torc: true, cloak: 'long', scabbard: true, weapon: 'lance' }, horse: { coat: 'dark', cloth: { z0: -0.48, z1: 0.17, drop: 1.2 } } },
  /** Elite (#359): painted for the funeral they have had already. */
  hc_mourned: { side: 1, faction: 'cascadia', man: { stance: 'maul', helmet: 'limed', armour: 'none', chest: 'bare', hem: 0.70, legs: 'bare', sash: true, mourned: true, weapon: 'beakClub' }, levels: true, loose: 0.62 },

  // Tallas (#284)
  cl_ward: { side: 0, faction: 'basin', man: { stance: 'spear', helmet: 'mane', beard: 'full', armour: 'lino', legs: 'greaves', hem: 0.62, arms: 'bracers', scabbard: true, shield: 'ward', weapon: 'pike' } },
  cl_lance: { side: 0, faction: 'basin', man: { stance: 'rideLance', helmet: 'mane', beard: 'moustache', armour: 'lino', legs: 'bare', arms: 'bracers', scabbard: true, weapon: 'longLance' }, horse: { coat: 'sorrel', cloth: { z0: -0.52, z1: 0.17, drop: 1.15 } } },
  ta_hinge: { side: 0, faction: 'basin', man: { stance: 'sword', helmet: 'peak', beard: 'moustache', armour: 'lino', legs: 'bare', hem: 0.64, arms: 'bracers', cloak: 'short', shield: 'mid', weapon: 'shortSword' } },
  ta_levy: { side: 0, faction: 'basin', man: { stance: 'spear', helmet: 'hat', hair: 'short', beard: 'full', armour: 'none', legs: 'bare', hem: 0.62, sash: true, shield: 'hide', weapon: 'spear' } },
  ta_dust: { side: 0, faction: 'basin', man: { stance: 'ride', helmet: 'riderHat', hair: 'short', faceCloth: true, armour: 'none', legs: 'trousers', sash: true, shield: 'small', weapon: 'spear' }, horse: { coat: 'dun', pony: true, cloth: { z0: -0.30, z1: 0.15, drop: 0.70 }, breast: false } },
  ta_manes: { side: 0, faction: 'basin', man: { stance: 'rideLance', helmet: 'mane', beard: 'full', armour: 'lino', legs: 'greaves', arms: 'bracers', cloak: 'long', scabbard: true, pennon: true, weapon: 'lance' }, horse: { coat: 'black', mane: '#eeeae0', cloth: { z0: -0.55, z1: 0.17, drop: 1.3 } } },
  /** Elite (#359): archers who never get off their horses. */
  ta_whistle: { side: 0, faction: 'basin', man: { stance: 'rideBow', helmet: 'tail', beard: 'moustache', armour: 'none', legs: 'trousers', sash: true, arms: 'bracers', weapon: 'hornBow' }, horse: { coat: 'dark', cloth: { z0: -0.50, z1: 0.17, drop: 0.95 } }, levels: true },
  ta_archer: { side: 0, faction: 'basin', man: ARCHER, like: 'rr_archer' },
  ta_skirm: { side: 0, faction: 'basin', man: SKIRM, like: 'rr_skirm' },

  // Almadena (#284)
  al_axe: { side: 0, faction: 'southland', man: { stance: 'axe', helmet: 'cone', beard: 'full', armour: 'lamellar', arms: 'hoops', hem: 0.48, legs: 'plated', sash: true, cloak: 'long', shield: 'sun', weapon: 'axe' } },
  al_palm: { side: 0, faction: 'southland', man: { stance: 'spear', helmet: 'steelCap', beard: 'full', armour: 'quilt', hem: 0.52, legs: 'trousers', sash: true, shield: 'palm', weapon: 'spear' } },
  al_quarry: { side: 0, faction: 'southland', man: { stance: 'sword', helmet: 'turban', beard: 'full', chest: 'tunic', armour: 'harness', hem: 0.70, legs: 'bare', arms: 'bracers', sash: true, shield: 'buckler', weapon: 'chopper' } },
  al_shade: { side: 0, faction: 'southland', man: { stance: 'bow', helmet: 'cloth', beard: 'moustache', armour: 'none', hem: 0.36, legs: 'trousers', sash: true, arms: 'bracers', quiver: true, weapon: 'bow' } },
  al_kiln: { side: 0, faction: 'southland', man: { stance: 'rideLance', helmet: 'mask', armour: 'lamellar', arms: 'hoops', legs: 'plated', weapon: 'lance' }, horse: { coat: 'bay', bard: 'full', breast: false } },
  al_noon: { side: 0, faction: 'southland', man: { stance: 'rideLance', helmet: 'sun', beard: 'full', armour: 'lamellar', arms: 'hoops', legs: 'plated', cloak: 'long', scabbard: true, pennon: true, weapon: 'lance' }, horse: { coat: 'white', bard: 'front', breast: false, cloth: { z0: -0.62, z1: 0.17, drop: 1.4 } } },
  /** Elite (#359): shut in iron from head to foot. */
  al_sealed: { side: 0, faction: 'southland', man: { stance: 'pillar', helmet: 'none', armour: 'sealed', legs: 'plated', weapon: 'cleaver' }, levels: true, mirror: true },
  al_archer: { side: 0, faction: 'southland', man: ARCHER, like: 'rr_archer' },
  al_skirm: { side: 0, faction: 'southland', man: SKIRM, like: 'rr_skirm' },
} as const satisfies Record<string, Troop>;
export type FigureId = keyof typeof TROOPS;
export const FIGURES = Object.keys(TROOPS) as FigureId[];
export const troop = (id: FigureId): Troop => TROOPS[id];

type ByClass = Readonly<Record<'inf' | 'archer' | 'skirm' | 'cav' | 'cap', FigureId>>;
/** Each faction's figure per class, for unit types that have none of their own. */
const FALLBACK: Readonly<Record<FactionId, ByClass>> = {
  valley: { inf: 'heavy', archer: 'rr_archer', skirm: 'rr_skirm', cav: 'rr_horse', cap: 'rr_legate' },
  cascadia: { inf: 'warband', archer: 'hc_archer', skirm: 'hc_skirm', cav: 'hc_riders', cap: 'hc_hearth' },
  basin: { inf: 'ta_hinge', archer: 'ta_archer', skirm: 'ta_skirm', cav: 'cl_lance', cap: 'ta_manes' },
  southland: { inf: 'al_quarry', archer: 'al_archer', skirm: 'al_skirm', cav: 'al_kiln', cap: 'al_noon' },
};
/** Units of the first two rosters in the hands of Tallas or Almadena, so that two types still look like two types. */
const BORROWED: Partial<Record<FactionId, Readonly<Record<string, FigureId>>>> = {
  // horse archers are Tallas's own; the others ride what they have
  valley: { ta_whistle: 'rr_horse' }, cascadia: { ta_whistle: 'hc_riders' },
  basin: { heavy: 'cl_ward', hc_torc: 'cl_ward', warband: 'ta_levy', rr_marine: 'ta_hinge', rr_horse: 'cl_lance', hc_riders: 'ta_dust' },
  southland: { ta_whistle: 'al_kiln', heavy: 'al_palm', hc_torc: 'al_axe', warband: 'al_palm', rr_marine: 'al_quarry', rr_horse: 'al_kiln', hc_riders: 'al_kiln' },
};
const SIDE_FACTION: readonly [FactionId, FactionId] = ['valley', 'cascadia'];

/**
 * The figure for a unit type key and class. With a faction, that faction's own man, whichever side of the
 * field he stands on. Without one it goes by side, as before #284: 0 the Republic's figures, 1 the Clans'.
 * Unknown types fall back by class, like the box figures.
 */
export function figureFor(tk: string, cls: string, side: Side, faction: FactionId = SIDE_FACTION[side]): FigureId {
  if (Object.hasOwn(TROOPS, tk) && TROOPS[tk as FigureId].faction === faction) return tk as FigureId;
  const f = FALLBACK[faction], b = BORROWED[faction];
  return (b && Object.hasOwn(b, tk) ? b[tk] : undefined) ?? f[cls as keyof ByClass] ?? f.inf;
}

/** Build a figure's full-detail geometry. Facing +z, feet or hooves on y = 0. */
/** The tail of his horse, on its own and in its place. */
export function buildTail(id: FigureId, lod: number): Fig {
  const o = troop(id).horse!, t = new Fig(1), out = new Fig(1), k = o.pony ? 0.93 : 1; horseTail(t, o, lod); out.add(t, [k, 0, 0, 0, 0, k, 0, 0, 0, 0, k, 0]); return out;
}
export function buildFigure(id: FigureId, detail = 1, lod = 0): Fig {
  const t = troop(id), out = new Fig(detail);
  if (!t.horse) { man(out, t.man, lod); return out; }
  const h = new Fig(detail), r = new Fig(detail), k = t.horse.pony ? 0.93 : 1;
  horse(h, t.horse); man(r, t.man, lod);
  out.add(h, [k, 0, 0, 0, 0, k, 0, 0, 0, 0, k, 0]);
  // hips are at 0.94 in the man's own space; seat them just above the horse's back
  out.add(r, translate(0, 1.44 * k - 0.86, -0.06));
  return out;
}
