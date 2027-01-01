// Unit roster and army lists. Owned by the Unit Designer agent.
// Field meanings are documented on UnitType in src/shared/battle.ts.
// The Sim agent owns the combat rules that use these numbers; changing a number here is a
// design change and needs Eric's approval like any other change to how the game plays.
//
// The v1 roster Eric approved on PR #16 (docs/units/roster.md), built in issue #31.
// Combat stats (men, atk, dsk, arm, shd, chg, mor, run) are the approved numbers. The shape
// fields the roster does not set (files, sp, rk, walk, rad, reach) follow today's units:
// foot like Heavy Infantry, riders like the Captain and Guard and the Sim's test cavalry.
// val is the cost formula's fighting value per man (docs/units/costs.md) scaled so Warband is 1.0;
// the four units that existed before keep their hand-set val.
// disc: discipline, 0 to 1 (#70): how long the unit keeps its ranks. Eric set Torcbearers at 0.70 on Dec 21.
// cost: coin to recruit, grain per campaign turn, manpower from the region's pool (costs.md).
import type { ArmySpec, UnitType } from '../shared/battle';

export const TYPES = {
  // ---- River Republic
  heavy:     { key: 'heavy', label: 'Heavy Infantry', cls: 'inf', men: 82, files: 20, sp: 1.15, rk: 1.35, walk: 2.1, run: 4.3, atk: 10, dsk: 6, arm: 6, shd: 4, chg: 5, mor: 13, disc: 0.85, val: 1.25, rad: 0.4, reach: 1.15, special: 'testudo',
    cost: { coin: 610, grain: 9, manpower: 82 } },
  // River Marines morale 10 to 12 and Torcbearers 56 to 53 men in #13, for the faction split (roster.md).
  rr_marine: { key: 'rr_marine', label: 'River Marines', cls: 'inf', men: 80, files: 20, sp: 1.15, rk: 1.35, walk: 2.3, run: 5.0, atk: 8, dsk: 5, arm: 3, shd: 3, chg: 4, mor: 12, disc: 0.65, val: 0.90, rad: 0.4, reach: 1.15,
    cost: { coin: 435, grain: 8, manpower: 80 } },
  rr_horse:  { key: 'rr_horse', label: 'Citizen Horse', cls: 'cav', mounted: true, men: 40, files: 10, sp: 2.4, rk: 3.2, walk: 3.0, run: 8.0, atk: 9, dsk: 5, arm: 4, shd: 3, chg: 10, mor: 11, disc: 0.7, val: 1.76, rad: 0.95, reach: 1.9,
    cost: { coin: 580, grain: 16, manpower: 120 } },
  // General's guard: free with a general (no coin, no manpower), still eats grain (Eric, PR #16).
  // Both guards lost attack and defence skill in #116 so that line cavalry beats them (roster.md, 'Retuned in #116').
  rr_legate: { key: 'rr_legate', label: "Legate's Horse", cls: 'cap', mounted: true, men: 16, files: 8, sp: 2.4, rk: 3.2, walk: 3.0, run: 8.0, atk: 8, dsk: 5, arm: 6, shd: 3, chg: 8, mor: 15, disc: 0.9, val: 2.05, rad: 0.95, reach: 1.9,
    cost: { coin: 0, grain: 7, manpower: 0 } },

  // ---- Highland Clans
  // Torcbearers lost 4 men and 2 attack, and the Warband gained 1 morale and 0.3 m/s running speed,
  // in #78 so that the three heavy foot units fight each other evenly (roster.md, 'Retuned in #78').
  // #326 proposes, for the charge on foot: Warband 88 men and attack 14 (110 and 12 before), Torcbearers 49 men, attack 13 and charge 9 (53, 12 and 10 before), Heavy Infantry 82 men (80 before). See 'Retuned for the charge on foot'.
  hc_torc:   { key: 'hc_torc', label: 'Torcbearers', cls: 'inf', men: 49, files: 15, sp: 1.15, rk: 1.35, walk: 2.1, run: 4.4, atk: 13, dsk: 7, arm: 6, shd: 4, chg: 9, mor: 15, disc: 0.7, val: 1.47, rad: 0.4, reach: 1.15,
    cost: { coin: 440, grain: 5, manpower: 98 } },
  warband:   { key: 'warband', label: 'Warband', cls: 'inf', men: 88, files: 26, sp: 1.1, rk: 1.3, walk: 2.3, run: 5.1, atk: 14, dsk: 4, arm: 2, shd: 3, chg: 10, mor: 12, disc: 0.35, val: 1.13, rad: 0.4, reach: 1.15, special: 'wall',
    cost: { coin: 530, grain: 9, manpower: 88 } },
  hc_riders: { key: 'hc_riders', label: 'Clan Riders', cls: 'cav', mounted: true, men: 48, files: 12, sp: 2.4, rk: 3.2, walk: 3.0, run: 8.5, atk: 8, dsk: 4, arm: 2, shd: 3, chg: 8, mor: 10, disc: 0.45, val: 1.50, rad: 0.95, reach: 1.9,
    cost: { coin: 615, grain: 20, manpower: 144 } },
  hc_hearth: { key: 'hc_hearth', label: "Chief's Hearth Riders", cls: 'cap', mounted: true, men: 16, files: 8, sp: 2.4, rk: 3.2, walk: 3.0, run: 8.5, atk: 9, dsk: 4, arm: 6, shd: 3, chg: 10, mor: 15, disc: 0.8, val: 2.14, rad: 0.95, reach: 1.9,
    cost: { coin: 0, grain: 7, manpower: 0 } },

  // ---- Tallas (docs/units/roster.md, "Tallas"; Eric picked the army on Dec 22, issue #256)
  // Its Archers and Skirmishers are the shared units below. Its starting list is FACTION_LISTS.basin.
  cl_ward:   { key: 'cl_ward', label: 'Ward Shields', cls: 'inf', men: 92, files: 24, sp: 1.15, rk: 1.35, walk: 2.1, run: 4.0, atk: 8, dsk: 5, arm: 4, shd: 5, chg: 3, mor: 12, disc: 0.8, val: 1.00, rad: 0.4, reach: 1.15, special: 'phalanx',
    cost: { coin: 600, grain: 10, manpower: 92, bronze: 10 } },
  // Cornel Lances were approved at 40 men and charge 15; 36 and 12 keep Torcbearers a match for them.
  // #326 proposes the numbers of Ward Shields, and smaller Hinge Guards (80 men before), Dust Riders (40) and Hide Shields (100, with a shield wall).
  cl_lance:  { key: 'cl_lance', label: 'Cornel Lances', cls: 'cav', mounted: true, weight: 'heavy', men: 36, files: 10, sp: 2.4, rk: 3.2, walk: 3.0, run: 8.5, atk: 11, dsk: 5, arm: 5, shd: 0, chg: 12, mor: 13, disc: 0.75, val: 2.12, rad: 0.95, reach: 1.9,
    cost: { coin: 555, grain: 15, manpower: 108, bronze: 8 } },
  ta_hinge:  { key: 'ta_hinge', label: 'Hinge Guards', cls: 'inf', men: 75, files: 20, sp: 1.15, rk: 1.35, walk: 2.3, run: 4.9, atk: 9, dsk: 6, arm: 3, shd: 4, chg: 5, mor: 12, disc: 0.75, val: 1.01, rad: 0.4, reach: 1.15,
    cost: { coin: 460, grain: 8, manpower: 75 } },
  ta_levy:   { key: 'ta_levy', label: 'Hide Shields', cls: 'inf', men: 95, files: 25, sp: 1.1, rk: 1.3, walk: 2.1, run: 4.6, atk: 8, dsk: 4, arm: 1, shd: 4, chg: 3, mor: 10, disc: 0.4, val: 0.73, rad: 0.4, reach: 1.15,
    cost: { coin: 425, grain: 10, manpower: 95 } },
  ta_dust:   { key: 'ta_dust', label: 'Dust Riders', cls: 'cav', mounted: true, men: 33, files: 10, sp: 2.4, rk: 3.2, walk: 3.0, run: 9.0, atk: 8, dsk: 4, arm: 1, shd: 3, chg: 8, mor: 10, disc: 0.5, val: 1.49, rad: 0.95, reach: 1.9,
    cost: { coin: 425, grain: 14, manpower: 99 } },
  ta_manes:  { key: 'ta_manes', label: 'White Manes', cls: 'cap', mounted: true, men: 16, files: 8, sp: 2.4, rk: 3.2, walk: 3.0, run: 8.5, atk: 9, dsk: 5, arm: 6, shd: 2, chg: 11, mor: 15, disc: 0.85, val: 2.16, rad: 0.95, reach: 1.9,
    cost: { coin: 0, grain: 7, manpower: 0 } },

  // ---- Almadena (docs/units/roster.md, "Almadena"; same decision). Skirmishers are the shared unit below.
  // #326 proposes Palm Shields 75 men (80 before), Shade Bows 66 (72 before) and Kiln Riders defence skill 6 (5 before).
  al_axe:    { key: 'al_axe', label: 'Sun Axes', cls: 'inf', men: 50, files: 15, sp: 1.15, rk: 1.35, walk: 2.0, run: 3.9, atk: 11, dsk: 6, arm: 9, shd: 4, chg: 5, mor: 14, disc: 0.85, val: 1.33, rad: 0.4, reach: 1.15,
    cost: { coin: 455, grain: 5, manpower: 100 } },
  al_palm:   { key: 'al_palm', label: 'Palm Shields', cls: 'inf', men: 75, files: 20, sp: 1.15, rk: 1.35, walk: 2.1, run: 4.1, atk: 7, dsk: 6, arm: 5, shd: 6, chg: 2, mor: 12, disc: 0.75, val: 0.99, rad: 0.4, reach: 1.15, special: 'wall',
    cost: { coin: 530, grain: 8, manpower: 75 } },
  al_quarry: { key: 'al_quarry', label: 'Quarry Swords', cls: 'inf', men: 72, files: 20, sp: 1.15, rk: 1.35, walk: 2.3, run: 5.0, atk: 10, dsk: 6, arm: 3, shd: 2, chg: 8, mor: 12, disc: 0.6, val: 1.02, rad: 0.4, reach: 1.15,
    cost: { coin: 410, grain: 8, manpower: 72 } },
  al_shade:  { key: 'al_shade', label: 'Shade Bows', cls: 'archer', men: 66, files: 22, sp: 1.5, rk: 1.7, walk: 2.1, run: 4.2, atk: 3, dsk: 2, arm: 3, shd: 0, chg: 1, mor: 9, disc: 0.6, val: 0.77, rad: 0.4, reach: 1.15,
    mis: { atk: 6, ap: false, range: 150, ammo: 30, reload: 5.2, hs: 38, kind: 0 },
    cost: { coin: 315, grain: 7, manpower: 66 } },
  al_kiln:   { key: 'al_kiln', label: 'Kiln Riders', cls: 'cav', mounted: true, weight: 'heavy', men: 25, files: 8, sp: 2.4, rk: 3.2, walk: 3.0, run: 6.8, atk: 9, dsk: 6, arm: 11, shd: 0, chg: 9, mor: 14, disc: 0.8, val: 2.26, rad: 0.95, reach: 1.9,
    cost: { coin: 525, grain: 10, manpower: 75, bronze: 10 } },
  al_noon:   { key: 'al_noon', label: 'Noon Guard', cls: 'cap', mounted: true, men: 16, files: 8, sp: 2.4, rk: 3.2, walk: 3.0, run: 7.4, atk: 8, dsk: 5, arm: 8, shd: 2, chg: 8, mor: 15, disc: 0.9, val: 2.05, rad: 0.95, reach: 1.9,
    cost: { coin: 0, grain: 7, manpower: 0 } },

  // ---- The elites, one for each faction (docs/units/elite-options.md; Eric, Dec 26: "All four picks: A, D, G and J, one per general").
  // Tuned in battles of whole armies, first of all with an elite on both sides, where each faction wins about as often as without them (docs/sim-spec.md). Whoever changes them reads SETTLE_WORTH again.
  // Coin follows the formula in docs/units/costs.md for the men they have now. Grain and metal are still those of the first numbers of men.
  // Metal is a guess: about 1 for 10 men on foot or 5 riders. The Mourned take 3 arms, because Morivik has hardly any iron.
  rr_bolts:   { key: 'rr_bolts', label: 'Long Bolts', cls: 'archer', elite: true, men: 48, files: 24, sp: 1.8, rk: 2.2, walk: 2.0, run: 3.6, atk: 5, dsk: 3, arm: 4, shd: 0, chg: 1, mor: 11, disc: 0.85, val: 1.06, rad: 0.4, reach: 1.15,
    mis: { atk: 1, ap: true, range: 210, ammo: 10, reload: 20, hs: 60, kind: 2 },
    cost: { coin: 305, grain: 5, manpower: 96, bronze: 4, arms: 8 } },
  ta_whistle: { key: 'ta_whistle', label: 'Whistling Bows', cls: 'archer', mounted: true, elite: true, men: 36, files: 12, sp: 2.4, rk: 3.2, walk: 3.0, run: 9.0, atk: 8, dsk: 5, arm: 4, shd: 0, chg: 8, mor: 12, disc: 0.7, val: 2.17, rad: 0.95, reach: 1.9,
    mis: { atk: 4, ap: true, range: 90, ammo: 16, reload: 3.6, hs: 27, kind: 0, riding: true },
    cost: { coin: 565, grain: 15, manpower: 108, bronze: 8 } },
  al_sealed:  { key: 'al_sealed', label: 'Sealed Men', cls: 'inf', elite: true, men: 45, files: 15, sp: 1.15, rk: 1.35, walk: 1.7, run: 2.8, atk: 11, dsk: 6, arm: 16, shd: 0, chg: 2, mor: 17, disc: 0.8, val: 1.47, rad: 0.4, reach: 1.15,
    cost: { coin: 475, grain: 4, manpower: 90, arms: 4, armor: 8 } },
  hc_mourned: { key: 'hc_mourned', label: 'The Mourned', cls: 'inf', elite: true, men: 48, files: 16, sp: 1.15, rk: 1.35, walk: 2.4, run: 5.4, atk: 18, dsk: 7, arm: 1, shd: 0, chg: 16, mor: 22, disc: 0.5, val: 1.83, rad: 0.4, reach: 1.15,
    cost: { coin: 390, grain: 6, manpower: 96, arms: 3 } },

  // ---- Shared by every faction (Almadena brings its own archers)
  archer:    { key: 'archer', label: 'Archers', cls: 'archer', men: 60, files: 20, sp: 1.5, rk: 1.7, walk: 2.1, run: 4.3, atk: 3, dsk: 2, arm: 1, shd: 0, chg: 1, mor: 8, disc: 0.45, val: 0.7, rad: 0.4, reach: 1.15,
    mis: { atk: 6, ap: false, range: 150, ammo: 30, reload: 5.2, hs: 38, kind: 0 },
    cost: { coin: 240, grain: 6, manpower: 60 } },
  skirm:     { key: 'skirm', label: 'Skirmishers', cls: 'skirm', men: 40, files: 20, sp: 2.3, rk: 2.6, walk: 2.5, run: 5.4, atk: 4, dsk: 2, arm: 1, shd: 2, chg: 2, mor: 8, disc: 0.4, val: 0.6, rad: 0.4, reach: 1.15,
    mis: { atk: 10, ap: true, range: 55, ammo: 6, reload: 3.5, hs: 20, kind: 1 },
    cost: { coin: 180, grain: 4, manpower: 40 } },

  // ---- Retired
  // The sandbox's Captain and Guard. No army fields it any more: Legate's Horse and Chief's Hearth
  // Riders replace it. It stays only because the Sim agent's tests (tests/sim/) stage fights with it;
  // remove it once those tests move to the new guards.
  captain:   { key: 'captain', label: 'Captain and Guard', cls: 'cap', mounted: true, men: 16, files: 8, sp: 2.4, rk: 3.2, walk: 3.0, run: 8.5, atk: 12, dsk: 6, arm: 7, shd: 3, chg: 14, mor: 16, disc: 0.9, val: 3, rad: 0.95, reach: 1.9,
    cost: { coin: 0, grain: 7, manpower: 0 } },
} satisfies Record<string, UnitType>;

// Default battle: each faction fields all six of its v1 slots. Infantry line in the middle,
// light or noble infantry on one wing, line cavalry on the other, archers behind, skirmishers ahead,
// the general at the back. The Republic faces north (+z), the Clans south.
export const ARMIES: readonly [ArmySpec, ArmySpec] = [
  { name: 'River Republic', captain: 'Legate Cassian', units: [
    { t: 'rr_legate', n: 'Legate Cassian', x: 0, z: -168 },
    { t: 'skirm', n: 'Javelins I', x: -78, z: -80 }, { t: 'skirm', n: 'Javelins II', x: 78, z: -80 },
    { t: 'heavy', n: 'Legion I', x: -52, z: -110 }, { t: 'heavy', n: 'Legion II', x: 0, z: -110 }, { t: 'heavy', n: 'Legion III', x: 52, z: -110 },
    { t: 'rr_marine', n: 'Marines', x: -104, z: -110 },
    { t: 'rr_horse', n: 'Citizen Horse', x: 106, z: -120 },
    { t: 'archer', n: 'Bowmen I', x: -34, z: -140 }, { t: 'archer', n: 'Bowmen II', x: 34, z: -140 } ] },
  { name: 'Highland Clans', captain: 'Chief Brannoc', units: [
    { t: 'hc_hearth', n: 'Chief Brannoc', x: 0, z: 168 },
    { t: 'skirm', n: 'Clan Javelins I', x: -80, z: 80 }, { t: 'skirm', n: 'Clan Javelins II', x: 80, z: 80 },
    { t: 'warband', n: 'Bear Warband', x: -62, z: 110 }, { t: 'warband', n: 'Wolf Warband', x: 0, z: 110 }, { t: 'warband', n: 'Elk Warband', x: 62, z: 110 },
    { t: 'hc_torc', n: 'Torcbearers', x: 110, z: 110 },
    { t: 'hc_riders', n: 'Clan Riders', x: -118, z: 120 },
    { t: 'archer', n: 'Clan Archers I', x: -36, z: 140 }, { t: 'archer', n: 'Clan Archers II', x: 36, z: 140 } ] },
];

// The starting lists of Tallas and Almadena, the ones their balance was measured with (docs/units/roster.md, "Tuned in #326").
// Kept apart from ARMIES, whose first two entries are the sandbox's default battle. The campaign reads them
// in START_LIST (src/campaign/rules.ts). Placed for the south side, facing north. Foot is listed from left to right,
// and the horse of the right wing before that of the left, because the campaign places its armies by that order.
// Tallas: Hinge Guards cover both sides of the phalanx, the Cornel Lances have open ground on the right to swing round, and
// Hide Shields and Dust Riders hold the left, where the horse of both sandbox armies comes from. All eight types are in it.
// Almadena: Palm Shields stand on the left against that horse, and the Kiln Riders ride on the right.
export const FACTION_LISTS: { readonly basin: ArmySpec; readonly southland: ArmySpec } = {
  basin: { name: 'Tallas', captain: 'General', units: [
    { t: 'ta_manes', n: 'General', x: 0, z: -168 },
    { t: 'skirm', n: 'Javelins', x: 0, z: -80 },
    { t: 'ta_levy', n: 'Hide Shields', x: -122, z: -110 },
    { t: 'ta_hinge', n: 'Hinge Guards I', x: -74, z: -110 },
    { t: 'cl_ward', n: 'Ward Shields I', x: -26, z: -110 },
    { t: 'cl_ward', n: 'Ward Shields II', x: 23, z: -110 },
    { t: 'ta_hinge', n: 'Hinge Guards II', x: 70, z: -110 },
    { t: 'cl_lance', n: 'Cornel Lances', x: 118, z: -120 },
    { t: 'ta_dust', n: 'Dust Riders', x: -168, z: -120 },
    { t: 'archer', n: 'Bowmen', x: 0, z: -140 } ] },
  southland: { name: 'Almadena', captain: 'General', units: [
    { t: 'al_noon', n: 'General', x: 0, z: -168 },
    { t: 'skirm', n: 'Javelins I', x: -37, z: -80 },
    { t: 'skirm', n: 'Javelins II', x: 37, z: -80 },
    { t: 'al_palm', n: 'Palm Shields I', x: -74, z: -110 },
    { t: 'al_axe', n: 'Sun Axes', x: -26, z: -110 },
    { t: 'al_palm', n: 'Palm Shields II', x: 23, z: -110 },
    { t: 'al_quarry', n: 'Quarry Swords', x: 74, z: -110 },
    { t: 'al_kiln', n: 'Kiln Riders', x: 123, z: -120 },
    { t: 'al_shade', n: 'Shade Bows I', x: -32, z: -140 },
    { t: 'al_shade', n: 'Shade Bows II', x: 32, z: -140 } ] },
};
