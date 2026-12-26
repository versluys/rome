// Meeting an enemy, the battle's result, giving ground, and where units stand.
import { OFFICERS } from '../../src/data/officers';
import { describe, expect, it } from 'vitest';
import { createCampaign } from '../../src/campaign';
import { deploy, frontOf, widthOf } from '../../src/campaign/deploy';
import { apart } from '../../src/campaign/land';
import { FLED_BACK_PERCENT, SLIP_LEAST, SLIP_MOST, UNIT_GAP } from '../../src/campaign/rules';
import { ARMIES, TYPES } from '../../src/data/units';
import type { FactionCode } from '../../src/shared/hexmap';
import { neighbours } from '../../src/shared/march';
import { resultOf } from '../../src/render/campaign/outcome';
import { SIM } from '../../src/sim';
import { startFiles } from '../../src/sim/battle';
import { armyOf, count, Game, put, reload, row, sent, small, type Small } from './world';

/** A round patch of flat land. */
const disc = (n: number): string[] => { const out: string[] = []; for (let q = -n; q <= n; q++) for (let r = -n; r <= n; r++) if (Math.abs(q + r) <= n) out.push(`${q},${r}`); return out; };
const game = (o: Small, faction: FactionCode = 'basin', turn = 2) => { const api = createCampaign(small(o)); return new Game(api, { ...api.newGame({ seed: 9, faction, ...(faction === 'valley' && { heir: 'cassor' as const }) }), turn }); };
/** Tallas at -2,0 and Morivik at 0,0 on open ground. */
const meeting = (n = 4) => { const g = game({ hexes: disc(n), seats: { basin: '-2,0', cascadia: '0,0' } }); return g.do({ kind: 'march', army: g.army('basin').id, to: '0,0' }); };

describe('meeting an enemy', () => {
  it('ends the march in the hex before him, with a battle to settle first', () => {
    const g = meeting(), a = g.army('basin'), d = g.army('cascadia');
    expect(a).toMatchObject({ hex: '-1,0', left: 0 });
    expect(a).not.toHaveProperty('goal');
    expect(g.s.battle).toMatchObject({ attacker: a.id, defender: d.id, hex: '0,0' });
    expect(g.events.map(e => e.kind)).toEqual(['marched', 'met']);
    expect(g.text).toContain('The army of General Theron meets the Morivik army of General Torvald at Seat cascadia.');
    for (const o of [{ kind: 'endTurn' }, { kind: 'halt', army: a.id }, { kind: 'march', army: a.id, to: '1,1' }] as const) expect(g.no(o)).toBe('Two armies have met. Settle that battle first.');
  });

  it('gives every battle its own seed, the same one after a save', () => {
    const g = meeting(), first = g.s.battle!.seed, again = (s: typeof g.s) => new Game(g.api, s).do({ kind: 'endTurn' }).do({ kind: 'march', army: g.army('basin').id, to: '0,0' }).s.battle!.seed;
    g.fight(-1, [0.9, 0.9]);
    const second = again(g.s);
    expect(second).not.toBe(first);
    expect(again(reload(g.s))).toBe(second);
    expect(second).toBeLessThan(2 ** 32);
  });

  it('goes round an enemy it was not sent against, and says it can reach his hex but not past him', () => {
    const open = game({ hexes: disc(4), seats: { basin: '-2,0', cascadia: '0,0' } }), id = open.army('basin').id, p = open.api.plan(open.s, id, '2,0')!;
    expect(p.hexes).not.toContain('0,0');
    open.do({ kind: 'march', army: id, to: '2,0' });
    expect(open.s.battle).toBeUndefined();

    const lane = game({ hexes: row(6), seats: { basin: '0,0', cascadia: '2,0' } });
    expect([...lane.api.reach(lane.s, id).keys()].sort()).toEqual(['0,0', '1,0', '2,0']);
    // He stands right before him, so past him there is no way but through.
    expect(lane.api.plan(lane.s, id, '4,0')).toEqual({ hexes: row(2), stops: [1], blockedBy: lane.army('cascadia').id });
    lane.do({ kind: 'march', army: id, to: '4,0' });
    expect(lane.s.battle).toBeUndefined();
    expect(lane.army('basin')).toMatchObject({ hex: '1,0', left: 300 });
    lane.do({ kind: 'march', army: id, to: '2,0' });
    expect(lane.s.battle).toMatchObject({ hex: '2,0' });
  });

  it('fights the largest of several enemies in one hex, and stays outside while another holds it', () => {
    const g = game({ hexes: disc(4), seats: { basin: '-1,0', cascadia: '3,0' } }), big = { ...g.army('cascadia'), hex: '0,0' };
    // Big enough to hold the hex alone.
    g.s = { ...g.s, armies: [...g.s.armies.map(a => (a.id === big.id ? { ...big, name: 'Little army', units: big.units.slice(1, 5) } : a)), { ...big, id: 100, units: big.units.map((u, i) => ({ ...u, id: 101 + i })) }], nextId: 200 };
    g.do({ kind: 'march', army: g.army('basin').id, to: '0,0' });
    expect(g.s.battle!.defender).toBe(100);
    const little = g.s.armies.find(a => a.id === big.id)!;
    g.fight(0, [0.9, 0.5]);
    expect(g.army('basin').hex).toBe('-1,0');
    expect(g.s.armies.find(a => a.id === big.id)).toEqual(little);
    expect(apart(g.s.armies.find(a => a.id === 100)!.hex, '0,0')).toBe(4); // as far as there is ground
  });
});

describe('the result', () => {
  it('takes losses off in order, brings back a share of those who fled, and drops empty units', () => {
    const g = meeting(), before = g.army('basin'), sides = g.api.battleArmies(g.s)!;
    expect(sides.map(x => x.officers)).toContain(OFFICERS.basin);
    expect(sides[0].units.map(u => [u.t, u.n, u.men])).toEqual(before.units.map((u, i) => [u.t, u.name, u.men]));
    // Beaten in its own land, it runs to its capital. Its men are the garrison there.
    const mine = before.units.map((u, i) => (i === 0 ? { left: 0, killed: u.men, fled: 0 } : i === 1 ? { left: 0, killed: u.men - 7, fled: 7 } : { left: u.men - 1, killed: 1, fled: 0 }));
    const his = g.army('cascadia').units.map(u => ({ left: u.men, killed: 0, fled: 0 }));
    g.do({ kind: 'battle', winner: 1, units: [mine, his] });
    const units = g.s.garrisons!['capital:r-basin']!;
    expect(units.map(u => u.id)).toEqual(before.units.slice(1).map(u => u.id));
    expect(units[0]!.men).toBe(Math.floor((7 * FLED_BACK_PERCENT) / 100));
    expect(units[1]!.men).toBe(before.units[2]!.men - 1);
    expect(g.text).toContain(`beats back the army of General Theron at Seat cascadia. The army of General Theron loses ${count(before) - count({ ...before, units })} men, the Morivik army of General Torvald 0 men.`);
    // Leaderless from now on, and it can still fight.
    g.do({ kind: 'muster', place: 'capital:r-basin', units: units.map(u => u.id) }).do({ kind: 'endTurn' }).do({ kind: 'march', army: g.army('basin').id, to: '0,0' });
    expect(g.api.battleArmies(g.s)![0]).toMatchObject({ captain: '' });
  });

  it('a beaten defender runs and the winner takes the ground, however close it was', () => {
    for (const share of [0.79, 0.4, 0.1]) {
      const g = meeting(14).fight(0, [0.8, share]), d = g.army('cascadia');
      expect(apart(d.hex, '0,0')).toBeGreaterThanOrEqual(SLIP_LEAST);
      expect(apart(d.hex, '0,0')).toBeLessThanOrEqual(SLIP_MOST);
      expect(g.army('basin')).toMatchObject({ hex: '0,0', left: 0 });
      expect(g.events.map(e => [e.kind, e.army])).toEqual([['battle', 1], ['slipped', 2], ['marched', 1], ['taken', 1]]);
      expect(g.events[1]).toMatchObject({ hex: d.hex, text: 'The Morivik army of General Torvald runs and stands in the Seat basin region.' });
      expect([g.events[1]!.path![0], g.events[1]!.path!.at(-1), g.events[2]!.path]).toEqual(['0,0', d.hex, ['-1,0', '0,0']]);
      expect([g.s.won, g.s.lost, g.s.battle]).toEqual([1, 0, undefined]);
    }
  });

  it('a beaten attacker runs too, and the winner stays; a draw moves nobody; neither starts again by itself', () => {
    // Abroad, on Morivik's land.
    const abroad = (winner: 1 | -1) => { const g = game({ hexes: disc(14), seats: { cascadia: '0,0', basin: '-14,0' } }); g.s = { ...g.s, armies: g.s.armies.map(a => (a.faction === 'basin' ? { ...a, hex: '-2,0' } : a)) }; return g.do({ kind: 'march', army: g.army('basin').id, to: '0,0' }).fight(winner, [0.5, 0.5]); };
    const lost = abroad(1), draw = abroad(-1);
    expect(apart(lost.army('basin').hex, '-1,0')).toBeGreaterThanOrEqual(SLIP_LEAST);
    expect(apart(lost.army('basin').hex, '-14,0')).toBeLessThan(5); // toward home
    expect(lost.army('cascadia').hex).toBe('0,0');
    expect(lost.events.map(e => e.kind)).toEqual(['battle', 'slipped']);
    expect([lost.s.won, lost.s.lost]).toEqual([0, 1]);
    expect([draw.army('basin').hex, draw.army('cascadia').hex]).toEqual(['-1,0', '0,0']);
    expect([draw.s.won, draw.s.lost]).toEqual([0, 0]);
    // At home, to the capital.
    const home = meeting().fight(1, [0.5, 0.5]);
    expect(home.army('basin')).toBeUndefined();
    expect(home.s.garrisons!['capital:r-basin']).toHaveLength(10);
    expect(home.events.at(-1)).toMatchObject({ kind: 'sheltered', army: 1, place: 'capital:r-basin', path: ['-1,0', '-2,0'], text: 'The army of General Theron flees to Seat basin and joins the garrison.' });
  });

  it('a beaten defender can march away in his own turn before he is caught again', () => {
    const g = game({ hexes: disc(9), seats: { basin: '0,0', cascadia: '-2,0' } }), foe = g.army('cascadia').id;
    // A steward gives up an aim when the odds are against him or his seat is left open (#342), and this one has to attack.
    g.s = { ...g.s, garrisons: { 'capital:r-cascadia': g.army('cascadia').units.map((u, i) => ({ ...u, id: 900 + i })) }, nextId: 1000 };
    g.s = sent(put(g.s, foe, { units: [0, 800].flatMap(n => g.army('cascadia').units.map(u => ({ ...u, id: n + u.id }))) }), foe, 'capital:r-basin');
    g.do({ kind: 'endTurn' });
    expect(g.s.battle).toMatchObject({ attacker: foe, defender: g.army('basin').id });
    g.fight(0, [0.8, 0.6]);
    const at = g.army('basin');
    expect(apart(at.hex, '0,0')).toBeGreaterThanOrEqual(SLIP_LEAST);
    expect(at.left).toBe(400);
    const to = [...g.api.reach(g.s, at.id)].find(([, c]) => c === 4)![0];
    expect(g.do({ kind: 'march', army: at.id, to }).army('basin').hex).toBe(to);
  });

  it('scatters when every way is shut', () => {
    const shut = game({ hexes: row(2), seats: { basin: '0,0', cascadia: '1,0' } });
    shut.do({ kind: 'march', army: shut.army('basin').id, to: '1,0' }).fight(0, [1, 0.5]);
    expect(shut.army('cascadia')).toBeUndefined();
    expect(shut.text).toContain('The Morivik army of General Torvald has nowhere to run and scatters.');
    expect(shut.army('basin').hex).toBe('1,0');
  });

  it('an army with nobody left is gone, on either side, whoever won', () => {
    const g = meeting().fight(0, [0.5, 0]);
    expect(g.s.armies.map(a => a.faction)).toEqual(['basin']);
    expect(g.text).toContain('The Morivik army of General Torvald is destroyed.');
    const both = meeting().fight(0, [0, 0]);
    expect(both.s.armies).toEqual([]);
    both.do({ kind: 'endTurn' });
    const pyrrhic = meeting().fight(0, [0, 0.5]);
    expect(pyrrhic.army('cascadia').hex).toBe('0,0');
  });

  it('tells the two generals apart in the battle, and leaves a real name alone', () => {
    const g = meeting(), [a, d] = g.api.battleArmies(g.s)!;
    expect([a.captain, d.captain]).toEqual(['General Theron', 'General Torvald']);
    // The Sim takes a guard called like its general for the man himself.
    expect([a.units[0]!.n, d.units[0]!.n]).toEqual([a.captain, d.captain]);
    const army = g.army('basin');
    g.s = put(g.s, army.id, { units: army.units.map((u, i) => (i ? u : { ...u, name: 'Somebody' })) });
    expect(g.api.battleArmies(g.s)![0]).toMatchObject({ captain: 'Somebody' });
    expect(army.units[0]!.name).toBe('General Theron');
  });

  it('an old save with more men than a unit type allows can still be fought and settled', () => {
    const g = meeting(), full = g.army('basin').units.map(u => u.men);
    g.s = { ...g.s, armies: g.s.armies.map(a => ({ ...a, units: a.units.map(u => ({ ...u, men: u.men + 9 })) })) };
    const sides = g.api.battleArmies(g.s)!;
    expect(sides[0].units.map(u => u.men)).toEqual(full);
    // The men the Sim really puts on the field.
    SIM.init({ seed: 1, armies: sides });
    const out = (n: 0 | 1) => SIM.S.units.filter(u => u.side === n).map(u => ({ left: u.n, killed: 0, fled: 0 }));
    g.do({ kind: 'battle', winner: -1, units: [out(0), out(1)] });
    expect(g.army('basin').units.map(u => u.men)).toEqual(full);
    expect(g.text).toContain('The army of General Theron loses 0 men');
  });

  it('refuses a result that does not add up, and keeps the battle', () => {
    const g = meeting(), sides = g.api.battleArmies(g.s)!, full = (i: 0 | 1) => sides[i].units.map(u => ({ left: u.men!, killed: 0, fled: 0 }));
    const why = 'The result does not match the men who fought. The battle still has to be settled.';
    expect(g.no({ kind: 'battle', winner: 0, units: [full(0).slice(1), full(1)] })).toBe(why);
    expect(g.no({ kind: 'battle', winner: 0, units: [full(0), full(1).map((o, i) => (i ? o : { ...o, killed: 1 }))] })).toBe(why);
    expect(g.no({ kind: 'battle', winner: 0, units: [full(0), full(1).map((o, i) => (i ? o : { left: o.left - 0.5, killed: 0.5, fled: 0 }))] })).toBe(why);
    expect(g.s.battle).toBeDefined();
  });
});

describe('walking on at the end of the turn', () => {
  it('stops for a battle, and the armies still waiting go on once it is settled, saved or not', () => {
    const run = (save: boolean) => {
      const g = game({ hexes: [...row(12), ...row(12, 5)], seats: { basin: '0,0', cascadia: '7,0' } }), first = g.army('basin');
      // A second army of the same faction, on the other lane.
      g.s = { ...g.s, armies: [...g.s.armies, { ...first, id: 50, name: 'army of Captain Nikandros', hex: '0,5', units: first.units.slice(1).map((u, i) => ({ ...u, id: 51 + i })) }], nextId: 90 };
      g.do({ kind: 'march', army: first.id, to: '7,0' }).do({ kind: 'march', army: 50, to: '10,5' }).do({ kind: 'endTurn' });
      expect(g.s.turn).toBe(3);
      expect(g.s.battle).toMatchObject({ attacker: first.id, hex: '7,0' });
      expect(g.s.armies.find(a => a.id === 50)).toMatchObject({ hex: '4,5', left: 400, goal: '10,5' });
      if (save) g.s = reload(g.s);
      g.fight(0, [0.9, 0.5]);
      expect(g.s.armies.find(a => a.id === 50)).toMatchObject({ hex: '8,5', left: 0, goal: '10,5' });
      expect(g.text).toContain('The army of Captain Nikandros is on the march');
      return g.api.hash(g.s);
    };
    expect(run(true)).toBe(run(false));
  });

  it('battles always come to an end: an army attacks once a turn, the stewards\' armies too', () => {
    const g = game({ hexes: disc(4), seats: { basin: '-1,0', cascadia: '0,0', valley: '1,0', southland: '0,1' } }), id = g.army('basin').id;
    let fought = 0;
    for (let t = 0; t < 12; t++) {
      const attacked: number[] = [], settle = () => { while (g.s.battle) { attacked.push(g.s.battle.attacker); fought++; g.fight(0, [1, 0.9]); } };
      const foe = g.s.armies.find(a => a.faction !== 'basin' && g.api.reach(g.s, id).has(a.hex));
      if (foe) g.do({ kind: 'march', army: id, to: foe.hex });
      settle();
      g.do({ kind: 'endTurn' });
      settle();
      expect(new Set(attacked).size).toBe(attacked.length);
    }
    expect(fought).toBeGreaterThan(3);
  });
});

describe('men still running when a battle is decided', () => {
  it('have fled on the beaten side and are back in the ranks on the winning one; after a draw all have fled', () => {
    const units = ([0, 1] as const).map(side => ({ side, n: 6, killed: 3, fled: 1 })), stay = { left: 6, killed: 3, fled: 1 }, ran = { left: 0, killed: 3, fled: 7 };
    expect(resultOf(units, 0).units).toEqual([[stay], [ran]]);
    expect(resultOf(units, 1).units).toEqual([[ran], [stay]]);
    expect(resultOf(units, -1).units).toEqual([[ran], [ran]]);
  });
});

describe('where units stand', () => {
  it('a worn unit gets the room it really takes, by the Sim\'s own rule', () => {
    for (const [t, T] of Object.entries(TYPES)) for (let men = 1; men <= T.men; men++) expect(frontOf(t, men), `${t} ${men}`).toBe(startFiles(T, men));
  });

  it('a worn army closes its line: the same open ground between units, full or worn', () => {
    const line = (share: number) => {
      const units = Array.from({ length: 5 }, () => ({ t: 'heavy', men: Math.round(TYPES.heavy.men * share) })), at = deploy(units, 0).map(p => p.x).sort((a, b) => a - b);
      return { gaps: at.slice(1).map((x, i) => x - at[i]! - widthOf('heavy', units[0]!.men)), wide: at[4]! - at[0]! };
    };
    for (const share of [1, 0.5, 0.2]) for (const gap of line(share).gaps) expect(Math.abs(gap - UNIT_GAP)).toBeLessThanOrEqual(1);
    expect(line(0.2).wide).toBeLessThan(line(1).wide * 0.8);
  });

  it('any army fits on the field, nobody overlaps, and side 1 is side 0 turned about', () => {
    const kinds = Object.keys(TYPES).filter(k => k !== 'captain'), foot = kinds.filter(k => TYPES[k as keyof typeof TYPES].cls !== 'cap');
    let n = 1;
    const next = (m: number) => { n = (Math.imul(n, 1103515245) + 12345) & 0x7fffffff; return (n >> 8) % m; };
    for (let trial = 0; trial < 300; trial++) {
      const units = [...(next(4) ? [{ t: 'rr_legate' }] : []), ...Array.from({ length: 1 + next(20) }, () => ({ t: foot[next(foot.length)]! }))];
      const south = deploy(units, 0), north = deploy(units, 1);
      expect(north).toEqual(south.map(p => ({ x: 0 - p.x, z: 0 - p.z })));
      south.forEach((p, i) => {
        expect(Number.isInteger(p.x) && Number.isInteger(p.z)).toBe(true);
        expect(p.z).toBeLessThanOrEqual(-80);
        expect(p.z).toBeGreaterThanOrEqual(-290);
        expect(Math.abs(p.x) + widthOf(units[i]!.t) / 2).toBeLessThanOrEqual(290);
        for (let j = 0; j < i; j++) if (Math.abs(south[j]!.z - p.z) < 10) expect(Math.abs(south[j]!.x - p.x)).toBeGreaterThan((widthOf(units[i]!.t) + widthOf(units[j]!.t)) / 2);
      });
    }
  });

  it('puts the starting army in the shape of the one Eric has played', () => {
    for (const side of [0, 1] as const) {
      const units = ARMIES[side].units, at = deploy(units, side), away = side ? 1 : -1;
      units.forEach((u, i) => expect(Math.abs(at[i]!.z - u.z), u.n).toBeLessThanOrEqual(5));
      expect(at[0]).toEqual({ x: 0, z: away * 170 });
      const horse = units.findIndex(u => TYPES[u.t as keyof typeof TYPES].cls === 'cav');
      expect(Math.sign(at[horse]!.x)).toBe(Math.sign(units[horse]!.x));
    }
  });

  it('a real 3D battle takes the armies, with or without a general, and its result settles the campaign', () => {
    for (const general of [true, false]) {
      const g = game({ hexes: disc(4), seats: { basin: '-1,0', cascadia: '0,0' } }), a = g.army('basin'), d = g.army('cascadia');
      // Four units a side keep the fight short.
      g.s = put(put(g.s, a.id, { units: general ? a.units.slice(0, 4) : a.units.slice(1, 5) }), d.id, { units: d.units.slice(0, 4) });
      g.do({ kind: 'march', army: a.id, to: '0,0' });
      SIM.init({ seed: g.s.battle!.seed, armies: g.api.battleArmies(g.s)!, walls: g.api.battleWalls(g.s) });
      SIM.setAI(0, true); SIM.start();
      for (let i = 0; i < 30 * 60 * 20 && !SIM.S.over; i++) SIM.step();
      expect(SIM.S.over).toBe(true);
      const side = (n: 0 | 1) => SIM.S.units.filter(u => u.side === n).map(u => ({ left: u.n, killed: u.killed, fled: u.fled }));
      g.do({ kind: 'battle', winner: SIM.S.winner, units: [side(0), side(1)] });
      expect(g.s.battle).toBeUndefined();
      console.log(`battle ${general ? 'with' : 'without'} a general, ${Math.round(SIM.S.t)} s: ${g.text}`);
    }
  });
});

it('neighbours still come round in a circle, which giving ground relies on', () => {
  const round = neighbours('0,0');
  round.forEach((h, i) => expect(neighbours(h)).toContain(round[(i + 1) % 6]));
});
