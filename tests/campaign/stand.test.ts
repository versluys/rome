// The last stand (#301): the order to hold, a garrison and the armies in its city as one side, and the wall round them.
import { describe, expect, it } from 'vitest';
import { createCampaign } from '../../src/campaign';
import { deploy, frontOf, widthOf } from '../../src/campaign/deploy';
import { apart } from '../../src/campaign/land';
import { CITY_WALL, SLIP_LEAST } from '../../src/campaign/rules';
import { TYPES } from '../../src/data/units';
import type { ArmySlot } from '../../src/shared/battle';
import type { CampaignArmy, CampaignState, CampaignUnit } from '../../src/shared/campaign';
import { SIM } from '../../src/sim';
import { count, Game, mainOnly, put, realWorld, reload, row, small, type Small } from './world';

const HOOD = 'capital:r-Hood', ROGUE = 'capital:r-Rogue', FORT = 'capital:r-Fort';
let next = 200;
const foot = (men: number, name = 'Foot'): CampaignUnit[] => Array.from({ length: Math.ceil(men / 80) }, (_, i) => ({ id: next++, t: 'heavy', name: `${name} ${i + 1}`, men: Math.min(80, men - i * 80) }));
/** Tallas (army 2) at 0,0, its Fort at 3,0; Morivik's Hood at 8,0 and Rogue at 14,0. Morivik's army stands at `foe`. Summer: a step costs 1. */
const spot = (foe = '8,0', o: Partial<Small> = {}): Game => {
  next = 200;
  const api = createCampaign(small({
    hexes: row(60), seats: { valley: '59,0', basin: '0,0', cascadia: '40,0' }, rules: { allowance: 30 },
    more: [{ name: 'Fort', faction: 'basin', hex: '3,0', hexes: ['4,0', '5,0'] }, { name: 'Hood', faction: 'cascadia', hex: '8,0', hexes: ['7,0', '9,0', '10,0'] }, { name: 'Rogue', faction: 'cascadia', hex: '14,0', hexes: ['13,0', '15,0', '16,0'] }],
    towns: [{ id: 'inn', name: 'Inn', hex: '10,0', region: 'r-Hood' }], ...o,
  })), s = { ...mainOnly(api.newGame({ seed: 9, faction: 'basin' })), turn: 2 };
  return new Game(api, put({ ...s, armies: s.armies.filter(a => a.faction !== 'valley'), nextId: 500 }, 3, { hex: foe }));
};
const inside = (g: Game, place: string, n: number): void => { g.s = { ...g.s, garrisons: { ...g.s.garrisons, [place]: foot(n, 'Guard') } }; };
const size = (g: Game, id: number, n: number): void => { g.s = put(g.s, id, { units: foot(n, `Army ${id}`) }); };
const twin = (g: Game, of: number, men: number, id = 490): CampaignArmy => { const a = { ...g.s.armies.find(x => x.id === of)!, id, name: `Second ${g.s.armies.find(x => x.id === of)!.name}`, units: foot(men, 'Twin') }; g.s = { ...g.s, armies: [...g.s.armies, a] }; return a; };
const attack = (g: Game, to = '8,0'): Game => g.do({ kind: 'march', army: 2, to });
/** Morivik's army marches at the end of the turn, whatever its steward thinks of it. */
const attacked = (g: Game, at: string): Game => { g.s = put(g.s, 3, { name: 'Morivik scouting party', goal: at }); return g.do({ kind: 'endTurn' }); };
const men = (s: CampaignState, place: string): number => (s.garrisons?.[place] ?? []).reduce((n, u) => n + u.men, 0);

describe('the order to make a stand', () => {
  it('is set and taken back, drops a far goal, and is refused when there is nothing to change', () => {
    const g = spot('40,0');
    g.s = put(g.s, 2, { goal: '5,0' });
    expect(g.no({ kind: 'stand', army: 2, on: false })).toBe('The army of General Theron was not told to hold its ground.');
    const before = JSON.stringify(put(g.s, 2, { goal: undefined }).armies);
    g.do({ kind: 'stand', army: 2, on: true });
    expect(g.army('basin')).toMatchObject({ stand: true, hex: '0,0' });
    expect(g.army('basin')).not.toHaveProperty('goal');
    expect(g.no({ kind: 'stand', army: 2, on: true })).toBe('The army of General Theron is holding its ground already.');
    expect(g.no({ kind: 'stand', army: 3, on: true })).toBe('That army is no more.'); // out of his sight
    g.do({ kind: 'endTurn' });
    expect(g.army('basin').stand).toBe(true);
    g.s = { ...g.s, turn: 2 };
    expect(g.do({ kind: 'stand', army: 2, on: false }).army('basin')).not.toHaveProperty('stand');
    expect(JSON.stringify(g.s.armies)).toBe(before);
  });

  it('ends with the first step of a march, and not before', () => {
    const g = spot('40,0').do({ kind: 'stand', army: 2, on: true });
    expect(new Game(g.api, g.s).do({ kind: 'march', army: 2, to: '1,0' }).army('basin')).not.toHaveProperty('stand');
    // Too tired for a step: it sets out next turn, and holds until then.
    g.s = put(g.s, 2, { left: 10 });
    expect(g.do({ kind: 'march', army: 2, to: '5,0' }).army('basin')).toMatchObject({ stand: true, goal: '5,0', hex: '0,0' });
    expect(g.do({ kind: 'endTurn' }).army('basin')).toMatchObject({ hex: '5,0' });
    expect(g.army('basin')).not.toHaveProperty('stand');
  });

  it('ends when it attacks, also from right beside the enemy', () => {
    const g = spot('6,0');
    g.s = put(g.s, 2, { hex: '5,0', stand: true });
    attack(g, '6,0');
    expect(g.s.battle).toBeDefined();
    expect(g.army('basin')).toMatchObject({ hex: '5,0' });
    expect(g.army('basin')).not.toHaveProperty('stand');
  });

  it('goes the way of a goal: the old army keeps it in a split, the joined one gives its own', () => {
    const g = spot('40,0').do({ kind: 'stand', army: 2, on: true }), us = g.army('basin').units;
    g.do({ kind: 'split', army: 2, units: us.slice(5).map(u => u.id) });
    const two = g.s.armies.at(-1)!;
    expect(g.army('basin').stand).toBe(true);
    expect(two).not.toHaveProperty('stand');
    expect(new Game(g.api, g.s).do({ kind: 'join', army: two.id, into: 2 }).army('basin').stand).toBe(true);
    expect(new Game(g.api, g.s).do({ kind: 'join', army: 2, into: two.id }).army('basin')).not.toHaveProperty('stand');
    g.do({ kind: 'garrison', army: 2, units: [us[1]!.id] });
    expect(g.army('basin').stand).toBe(true);
    g.do({ kind: 'muster', place: 'capital:r-basin', units: [us[1]!.id] });
    expect(g.s.armies.at(-1)).not.toHaveProperty('stand');
  });
});

describe('an army ordered to stand, in the open', () => {
  it('fights an army far bigger where another would run', () => {
    for (const stand of [false, true]) {
      const g = spot('9,0');
      g.s = put(g.s, 2, { hex: '5,0', units: foot(80), ...(stand && { stand }) });
      attacked(g, '5,0');
      if (!stand) { expect(g.s.battle).toBeUndefined(); expect(g.events.some(e => e.kind === 'sheltered')).toBe(true); continue; }
      expect(g.s.battle).toMatchObject({ attacker: 3, defender: 2, hex: '5,0' });
      expect(g.s.battle).not.toHaveProperty('place');
      expect(g.api.battleWalls(g.s)).toEqual([]);
      const [a, d] = g.api.battleArmies(g.s)!;
      expect(a).not.toHaveProperty('stand');
      expect(d.stand).toBe(true);
      // It holds on after a battle it won or drew, and no longer when it lost.
      for (const winner of [1, -1] as const) expect(new Game(g.api, g.s).fight(winner, [0.5, 0.5]).army('basin')).toMatchObject({ hex: '5,0', stand: true });
      const lost = new Game(g.api, g.s).fight(0, [0.9, 0.5]);
      expect(men(lost.s, FORT)).toBe(40); // at home, so into a capital
      const abroad = new Game(g.api, { ...g.s, regions: Object.fromEntries(Object.keys(g.s.regions).map(r => [r, 'valley'])) }).fight(0, [0.9, 0.5]).army('basin');
      expect(abroad).not.toHaveProperty('stand');
      expect(abroad.hex).not.toBe('5,0');
    }
  });

  it('does not run after the battle of a bigger army beside it either: it has to be fought next', () => {
    const g = spot('12,0', { hexes: [...row(60), ...row(60, 1)] });
    const little = { ...twin(g, 3, 80), stand: true };
    g.s = put(g.s, little.id, { stand: true });
    attack(g, '12,0');
    expect(g.s.battle!.defender).toBe(3);
    g.fight(0, [1, 0.5]);
    expect(g.s.armies.find(a => a.id === little.id)).toMatchObject({ hex: '12,0', stand: true });
    expect(g.army('basin').hex).not.toBe('12,0');
    g.s = put(g.s, 2, { left: 3000 });
    attack(g, '12,0');
    expect(g.s.battle).toMatchObject({ defender: little.id });
  });

  it('is not said of an army that was not told to, on either side', () => {
    const g = spot('9,0');
    attack(g, '9,0');
    for (const a of g.api.battleArmies(g.s)!) expect(a).not.toHaveProperty('stand');
  });
});

describe('a garrison', () => {
  it('makes a stand behind the wall, whoever it belongs to, and the attacker does not', () => {
    const his = spot('40,0'), mine = spot('9,0');
    inside(his, HOOD, 160);
    attack(his);
    inside(mine, FORT, 80);
    mine.s = { ...mine.s, regions: { ...mine.s.regions, 'r-basin': 'cascadia' } };
    mine.s = put(mine.s, 2, { hex: '30,0' });
    attacked(mine, '3,0'); // his scouts are told to, against every habit of theirs
    if (mine.s.battle) expect(mine.s.battle).toMatchObject({ defender: 0, place: FORT });
    for (const g of [his, ...(mine.s.battle ? [mine] : [])]) {
      expect(g.api.battleArmies(g.s)![0]).not.toHaveProperty('stand');
      expect(g.api.battleArmies(g.s)![1].stand).toBe(true);
      expect(g.api.battleWalls(g.s)).toHaveLength(6);
    }
    expect(mine.s.battle).toBeDefined();
  });
});

describe('an army and the garrison of its city', () => {
  it('fight together: one battle, the army first, and the losses go back to the right units', () => {
    const g = spot();
    size(g, 3, 240); inside(g, HOOD, 160);
    const army = g.army('cascadia').units, guard = g.s.garrisons![HOOD]!;
    attack(g);
    expect(g.s.battle).toMatchObject({ attacker: 2, defender: 3, place: HOOD, hex: '8,0' });
    expect(g.events.at(-1)).toMatchObject({ kind: 'met', place: HOOD, text: 'The army of General Theron attacks the Morivik army of Captain Brennic and the garrison of Hood.' });
    expect(g.no({ kind: 'endTurn' })).toBe('Two armies have met. Settle that battle first.');
    expect(g.api.sight(g.s).get(3)!.detail).toBe('full');
    expect(g.api.places(g.s).get(HOOD)!.garrison!.detail).toBe('full');
    const [a, d] = g.api.battleArmies(g.s)!;
    expect(a).not.toHaveProperty('stand');
    expect(d).toMatchObject({ name: 'Morivik', captain: '', stand: true });
    expect(d.units.map(u => [u.n, u.men])).toEqual([...army, ...guard].map(u => [u.name, u.men]));
    // They win: everybody stays, and the garrison is a garrison.
    const win = new Game(g.api, reload(g.s)).do({ kind: 'battle', winner: 1, units: [a.units.map(u => ({ left: u.men!, killed: 0, fled: 0 })), d.units.map((u, i) => ({ left: u.men! - i, killed: i, fled: 0 }))] });
    expect(win.army('cascadia')).toMatchObject({ hex: '8,0' });
    expect(win.army('cascadia').units.map(u => [u.id, u.men])).toEqual(army.map((u, i) => [u.id, u.men - i]));
    expect(win.s.garrisons![HOOD]!.map(u => [u.id, u.men])).toEqual(guard.map((u, i) => [u.id, u.men - 3 - i]));
    expect(win.s.regions['r-Hood']).toBe('cascadia');
    expect(win.text).toContain('The Morivik army of Captain Brennic and the garrison of Hood beat back the army of General Theron. The army of General Theron loses 0 men, the Morivik army of Captain Brennic and the garrison of Hood 10 men.');
    // They lose: the city falls in one battle, and what is left of both runs to the next capital.
    g.fight(0, [0.9, 0.5]);
    expect(g.army('basin').hex).toBe('8,0');
    expect(g.s.regions['r-Hood']).toBe('basin');
    expect(g.army('cascadia')).toBeUndefined();
    expect(g.s.garrisons![HOOD]).toBeUndefined();
    expect(men(g.s, ROGUE)).toBe(200);
    expect(g.events.map(e => e.kind)).toEqual(['battle', 'sheltered', 'sheltered', 'marched', 'taken']);
    expect(g.s.won).toBe(1);
  });

  it('a unit list that does not fit the whole side is refused', () => {
    const g = spot();
    size(g, 3, 240); inside(g, HOOD, 160);
    attack(g);
    const full = (i: 0 | 1) => g.api.battleArmies(g.s)![i].units.map(u => ({ left: u.men!, killed: 0, fled: 0 }));
    expect(g.no({ kind: 'battle', winner: 1, units: [full(0), full(1).slice(0, 3)] })).toMatch(/does not match/);
  });

  it('so do several armies in one city: the biggest first, then the others by id, then the garrison', () => {
    const g = spot();
    size(g, 3, 80); inside(g, HOOD, 80);
    const big = twin(g, 3, 240), third = twin(g, 3, 80, 491);
    attack(g);
    expect(g.s.battle).toMatchObject({ defender: big.id, place: HOOD });
    expect(g.text).toContain('attacks the Morivik army of Captain Halvar, the Morivik army of Captain Brennic, the Morivik army of Captain Orgetan and the garrison of Hood.');
    expect(g.api.battleArmies(g.s)![1].units.map(u => u.men)).toEqual([...big.units, ...foot(80), ...third.units, ...foot(80)].map(u => u.men));
    for (const a of [3, big.id, third.id]) expect(g.api.sight(g.s).get(a)!.detail).toBe('full');
    const held = new Game(g.api, g.s).fight(1, [0.5, 0.5]);
    expect(held.s.armies.filter(a => a.faction === 'cascadia').map(a => [a.id, a.hex, count(a)])).toEqual([[3, '8,0', 40], [big.id, '8,0', 120], [third.id, '8,0', 40]]);
    g.fight(0, [0.9, 0.5]);
    expect(g.s.armies.map(a => a.faction)).toEqual(['basin']);
    expect(men(g.s, ROGUE)).toBe(240);
  });

  it('an army alone in its city does not run however few it is, and fights at the gate', () => {
    for (const g of [spot(), spot('10,0')]) {
      const at = g.army('cascadia').hex, place = at === '8,0' ? HOOD : 'town:inn';
      size(g, 3, 20);
      attack(g, at);
      expect(g.s.battle).toMatchObject({ defender: 3, place });
      expect(g.text).toContain(`The army of General Theron meets the Morivik army of Captain Brennic at ${at === '8,0' ? 'Hood' : 'Inn'}.`);
      expect(g.api.battleArmies(g.s)![1].stand).toBe(true);
      expect(g.api.battleWalls(g.s)).toHaveLength(6);
      g.fight(0, [1, 0.5]);
      expect(g.api.places(g.s).get(place)!.faction).toBe('basin');
      expect(g.army('basin').hex).toBe(at);
    }
    // The player's own men do the same.
    const mine = spot('9,0');
    size(mine, 2, 20);
    mine.s = put(mine.s, 2, { hex: '3,0' });
    attacked(mine, '3,0');
    expect(mine.s.battle).toMatchObject({ attacker: 3, defender: 2, place: FORT });
    expect(mine.api.battleArmies(mine.s)![1].stand).toBe(true);
  });

  it('in the city of somebody else it is in the open, and runs', () => {
    const g = spot('8,0');
    g.s = { ...g.s, regions: { ...g.s.regions, 'r-Hood': 'valley' } };
    size(g, 3, 20);
    attack(g);
    expect(g.s.battle).toBeUndefined();
    expect(apart(g.army('cascadia').hex, '8,0')).toBeGreaterThanOrEqual(SLIP_LEAST);
  });

  it('count together for three to one, in every answer, and the words name them all', () => {
    const g = spot(), all = ['The Morivik army of Captain Brennic and the garrison of Hood have 400 men. The army of Captain Nikandros has 133, far too few to attack it.', 'The army of Captain Nikandros is far too small to attack a host the size of the Morivik army of Captain Brennic and the garrison of Hood.'];
    size(g, 3, 240); inside(g, HOOD, 160);
    for (const [hex, why] of [['6,0', all[0]], ['0,0', all[1]]] as const) {
      size(g, 2, 133);
      const s = put(g.s, 2, { hex });
      expect(g.api.canAttack(s, 2, 3)).toBe(why);
      expect(g.api.canTake(s, 2, HOOD)).toBe(why);
      expect(g.api.apply(s, { kind: 'march', army: 2, to: '8,0' })).toEqual({ ok: false, reason: why });
      expect(g.api.reach(s, 2).has('8,0')).toBe(false);
      expect(g.api.plan(s, 2, '8,0')).toBeNull();
    }
    size(g, 2, 134);
    expect([g.api.canAttack(g.s, 2, 3), g.api.canTake(g.s, 2, HOOD), g.api.reach(g.s, 2).has('8,0')]).toEqual([true, true, true]);
    expect(attack(g).s.battle).toBeDefined();
  });

  it('a steward counts the garrison too before he goes for an army in its city', () => {
    const run = (guard: number): string => {
      const g = spot('9,0');
      g.s = { ...put(g.s, 2, { hex: '8,0' }), regions: { ...g.s.regions, 'r-Hood': 'basin' } };
      size(g, 2, 160); size(g, 3, 240);
      if (guard) inside(g, HOOD, guard);
      g.do({ kind: 'endTurn' });
      return g.s.battle ? 'fights' : 'keeps away';
    };
    expect(run(0)).toBe('fights');
    expect(run(80)).toBe('keeps away');
  });
});

describe('a save from before', () => {
  it('at a battle with an army in its city is fought as it was met: that army alone, in the open', () => {
    const g = spot();
    inside(g, HOOD, 80);
    g.s = reload({ ...g.s, armies: g.s.armies.map(a => (a.id === 2 ? { ...a, hex: '7,0', left: 0 } : a)), battle: { attacker: 2, defender: 3, hex: '8,0', seed: 5 } });
    expect(g.api.battleWalls(g.s)).toEqual([]);
    expect(g.api.battleArmies(g.s)![1].units).toHaveLength(g.army('cascadia').units.length);
    expect(g.api.battleArmies(g.s)![1]).not.toHaveProperty('stand');
    g.fight(0, [0.9, 0.5]);
    expect(g.army('basin').hex).toBe('7,0'); // the garrison is still inside
    expect(men(g.s, HOOD)).toBe(80);
  });

  it('plays on exactly as if the player had never left', () => {
    const play = (save: boolean): string => {
      const g = spot();
      size(g, 3, 240); inside(g, HOOD, 160);
      const keep = () => { if (save) g.s = reload(g.s); };
      g.do({ kind: 'stand', army: 2, on: true }); keep();
      attack(g); keep();
      g.fight(1, [0.5, 0.5], [0.1, 0.1]); keep();
      g.do({ kind: 'endTurn' }); keep();
      if (g.s.battle) g.fight(0, [0.9, 0.4]);
      return g.api.hash(g.do({ kind: 'endTurn' }).s);
    };
    expect(play(true)).toBe(play(false));
  });
});

describe('the wall of a city', () => {
  const g = spot();
  size(g, 3, 240);
  attack(g);
  const walls = g.api.battleWalls(g.s);

  it('is closed all round but for one gate 30 m wide toward the attacker', () => {
    walls.slice(1).forEach((w, i) => { const v = walls[i]!; if (w.x1 === 15) expect([v.x2, v.z2, w.z1]).toEqual([-15, 66, 66]); else expect([v.x2, v.z2]).toEqual([w.x1, w.z1]); });
    expect(walls.filter((w, i) => i && walls[i - 1]!.x2 !== w.x1)).toHaveLength(1);
    expect([walls[0]!.z1, walls.at(-1)!.z2]).toEqual([SIM.HALF, SIM.HALF]);
    for (const w of walls) for (const n of Object.values(w)) expect(Number.isInteger(n)).toBe(true);
  });

  /** Whether a spot is behind the wall, by the corners of CITY_WALL. */
  const within = (x: number, z: number): boolean => {
    const ax = Math.abs(x);
    if (ax >= CITY_WALL.at(-1)![0]) return false;
    const i = CITY_WALL.findIndex(([wx]) => wx > ax), [x1, z1] = CITY_WALL[Math.max(0, i - 1)]!, [x2, z2] = CITY_WALL[Math.max(1, i)]!;
    return z > (x2 === x1 ? z1 : z1 + ((z2 - z1) * Math.max(0, ax - x1)) / (x2 - x1));
  };

  it('has every defender inside and every attacker outside, for sides of up to 28 units, and nobody overlaps', () => {
    const kinds = Object.keys(TYPES).filter(k => TYPES[k as keyof typeof TYPES].cls !== 'cap');
    let n = 7, deepest = 0;
    const roll = (m: number): number => { n = (Math.imul(n, 1103515245) + 12345) & 0x7fffffff; return (n >> 8) % m; };
    for (let trial = 0; trial < 300; trial++) {
      const units = [...(roll(4) ? [{ t: 'rr_legate' }] : []), ...Array.from({ length: 1 + roll(27) }, () => ({ t: kinds[roll(kinds.length)]! }))], at = deploy(units, 1, true), out = deploy(units, 0);
      out.forEach(p => expect(p.z).toBeLessThanOrEqual(-80));
      at.forEach((p, i) => {
        const T = TYPES[units[i]!.t as keyof typeof TYPES], half = widthOf(units[i]!.t) / 2, deep = (Math.ceil(T.men / frontOf(units[i]!.t, T.men)) * T.rk) / 2;
        for (const x of [p.x - half, p.x + half]) expect(within(x, p.z - deep - 3), `${units.length} units, ${x},${p.z}`).toBe(true);
        expect(p.z).toBeLessThanOrEqual(290);
        deepest = Math.max(deepest, p.z);
        for (let j = 0; j < i; j++) if (Math.abs(at[j]!.z - p.z) < 10) expect(Math.abs(at[j]!.x - p.x)).toBeGreaterThan(half + widthOf(units[j]!.t) / 2);
      });
    }
    expect(deepest).toBeGreaterThan(200);
  });

  it('the Sim puts every man of a full army and a full garrison inside, and every attacker outside', () => {
    const api = createCampaign(realWorld()), s = api.newGame({ seed: 1, faction: 'cascadia' }), a = s.armies.find(x => x.faction === 'cascadia')!, big = s.armies.find(x => x.faction === 'valley')!;
    const seat = Object.entries(s.garrisons!).filter(([id]) => s.regions[id.slice(8)] === 'valley').sort((x, y) => y[1].length - x[1].length)[0]!, hex = api.places(s).get(seat[0])!.hex;
    const at: CampaignState = { ...s, armies: s.armies.map(x => (x === big ? { ...x, hex } : x)), battle: { attacker: a.id, defender: big.id, place: seat[0], hex, seed: 1 } }, sides = api.battleArmies(at)!;
    expect(sides[1].units.length).toBe(big.units.length + seat[1].length);
    expect(sides[1].units.length).toBeGreaterThanOrEqual(14);
    SIM.init({ seed: 1, armies: sides, walls: api.battleWalls(at) });
    for (const m of SIM.S.soldiers) expect(within(m.x, m.z), `${m.u.name} at ${m.x.toFixed(0)},${m.z.toFixed(0)}`).toBe(m.side === 1);
    const spots = (u: readonly ArmySlot[]) => u.map(x => `${x.x},${x.z}`);
    expect(new Set(spots(sides[1].units)).size).toBe(sides[1].units.length);
  });
});
