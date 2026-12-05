// Unit roster and army lists. Owned by the Unit Designer agent.
// Field meanings are documented on UnitType in src/shared/battle.ts.
// The Sim agent owns the combat rules that use these numbers; changing a number here is a
// design change and needs Eric's approval like any other change to how the game plays.
import type { ArmySpec, UnitType } from '../shared/battle';

export const TYPES = {
  heavy:   { key: 'heavy', label: 'Heavy Infantry', cls: 'inf', men: 80, files: 20, sp: 1.15, rk: 1.35, walk: 2.1, run: 4.3, atk: 10, dsk: 6, arm: 6, shd: 4, chg: 5, mor: 13, val: 1.25, rad: 0.4, reach: 1.15, special: 'testudo' },
  warband: { key: 'warband', label: 'Warband', cls: 'inf', men: 110, files: 26, sp: 1.1, rk: 1.3, walk: 2.3, run: 4.8, atk: 12, dsk: 4, arm: 2, shd: 3, chg: 10, mor: 11, val: 1.0, rad: 0.4, reach: 1.15, special: 'wall' },
  archer:  { key: 'archer', label: 'Archers', cls: 'archer', men: 60, files: 20, sp: 1.5, rk: 1.7, walk: 2.1, run: 4.3, atk: 3, dsk: 2, arm: 1, shd: 0, chg: 1, mor: 8, val: 0.7, rad: 0.4, reach: 1.15,
    mis: { atk: 6, ap: false, range: 150, ammo: 30, reload: 5.2, hs: 38, kind: 0 } },
  skirm:   { key: 'skirm', label: 'Skirmishers', cls: 'skirm', men: 40, files: 20, sp: 2.3, rk: 2.6, walk: 2.5, run: 5.4, atk: 4, dsk: 2, arm: 1, shd: 2, chg: 2, mor: 8, val: 0.6, rad: 0.4, reach: 1.15,
    mis: { atk: 10, ap: true, range: 55, ammo: 6, reload: 3.5, hs: 20, kind: 1 } },
  captain: { key: 'captain', label: 'Captain and Guard', cls: 'cap', mounted: true, men: 16, files: 8, sp: 2.4, rk: 3.2, walk: 3.0, run: 8.5, atk: 12, dsk: 6, arm: 7, shd: 3, chg: 14, mor: 16, val: 3, rad: 0.95, reach: 1.9 },
} satisfies Record<string, UnitType>;

export const ARMIES: readonly [ArmySpec, ArmySpec] = [
  { name: 'River Republic', captain: 'Legate Cassian', units: [
    { t: 'captain', n: 'Legate Cassian', x: 0, z: -168 },
    { t: 'skirm', n: 'Javelins I', x: -78, z: -80 }, { t: 'skirm', n: 'Javelins II', x: 78, z: -80 },
    { t: 'heavy', n: 'Legion I', x: -52, z: -110 }, { t: 'heavy', n: 'Legion II', x: 0, z: -110 }, { t: 'heavy', n: 'Legion III', x: 52, z: -110 },
    { t: 'archer', n: 'Bowmen I', x: -34, z: -140 }, { t: 'archer', n: 'Bowmen II', x: 34, z: -140 } ] },
  { name: 'Highland Clans', captain: 'Chief Brannoc', units: [
    { t: 'captain', n: 'Chief Brannoc', x: 0, z: 168 },
    { t: 'skirm', n: 'Clan Javelins I', x: -80, z: 80 }, { t: 'skirm', n: 'Clan Javelins II', x: 80, z: 80 },
    { t: 'warband', n: 'Bear Warband', x: -62, z: 110 }, { t: 'warband', n: 'Wolf Warband', x: 0, z: 110 }, { t: 'warband', n: 'Elk Warband', x: 62, z: 110 },
    { t: 'archer', n: 'Clan Archers I', x: -36, z: 140 }, { t: 'archer', n: 'Clan Archers II', x: 36, z: 140 } ] },
];
