// Armies of very different size do not fight: the far smaller one may not attack, and slips away when attacked.
import { describe, expect, it } from 'vitest';
import { createCampaign } from '../../src/campaign';
import { isGeneral } from '../../src/campaign/armies';
import { apart } from '../../src/campaign/land';
import { FAR_BIGGER, SLIP_LEAST, SLIP_MOST } from '../../src/campaign/rules';
import { FACTIONS, type CampaignArmy, type CampaignState } from '../../src/shared/campaign';
import type { FactionCode } from '../../src/shared/hexmap';
import { stepCost } from '../../src/shared/march';
import { readLand } from '../../src/campaign/land';
import { armyOf, count, fed, Game, mainOnly, put, realWorld, reload, row, small, type Small } from './world';

const disc = (n: number): string[] => { const out: string[] = []; for (let q = -n; q <= n; q++) for (let r = -n; r <= n; r++) if (Math.abs(q + r) <= n) out.push(`${q},${r}`); return out; };
const game = (o: Small, faction: FactionCode = 'basin'): Game => { const api = createCampaign(small(o)); return new Game(api, { ...mainOnly(api.newGame({ seed: 9, faction, ...(faction === 'valley' && { heir: 'cassor' as const }) })), turn: 2 }); };
/** So many men in units no larger than a Warband. */
const band = <T extends { readonly id: number }>(u: T, men: number) => Array.from({ length: Math.ceil(men / 80) }, (_, i) => ({ ...u, id: u.id + i * 5000, t: 'warband', men: Math.min(80, men - i * 80) }));
/** Cut an army down to this many men. */
const cut = (s: CampaignState, id: number, men: number): CampaignState => { const a = s.armies.find(x => x.id === id)!; return put({ ...s, nextId: Math.max(s.nextId, 9000) }, id, { units: band(a.units[1]!, men) }); };
/** The same with a general at its head. Without one in the field its faction would be eliminated as soon as somebody walks into its empty capital (#344). */
const led = (s: CampaignState, id: number, men: number): CampaignState => { const a = s.armies.find(x => x.id === id)!; const guard = Math.min(men, 16), rest = men - guard; return put({ ...s, nextId: Math.max(s.nextId, 9000) }, id, { units: [{ ...a.units.find(isGeneral)!, men: guard }, ...band(a.units.find(u => !isGeneral(u))!, rest)] }); };
/** Morivik's army in the open at 0,0, with its empty capital beside it: in the capital it would never run (#301). Or everybody in his capital, with other seats. */
const field = (o: Partial<Small> = {}): Game => { const g = game({ hexes: disc(14), seats: { valley: '14,0', basin: '-2,0', cascadia: '0,-1' }, ...o }); if (!o.seats) g.s = put(g.s, g.army('cascadia').id, { hex: '0,0' }); return g; };
/** The same army somewhere else. */
const camp = (g: Game, f: FactionCode, hex: string): Game => { g.s = put(g.s, g.army(f).id, { hex }); return g; };

describe('an army far smaller than its foe', () => {
  it('may not attack him, and three to one is where that starts', () => {
    const g = field(), id = g.army('basin').id, foe = g.army('cascadia').id, ask = (mine: number, his: number) => g.api.canAttack(cut(cut(g.s, id, mine), foe, his), id, foe);
    expect(ask(35, 105)).toBe('The Morivik army of Captain Brennic has 105 men. The army of Captain Nikandros has 35, far too few to attack it.');
    expect(ask(35, 104)).toBe(true);
    expect(ask(35, 35)).toBe(true); // two small armies may fight each other
    expect(ask(1, FAR_BIGGER)).toMatch(/far too few/);
    expect(ask(110, 35)).toBe(true); // nothing wrong with attacking a small one: it will slip away
  });

  it('is told no more of him than he sees', () => {
    const g = field({ hexes: row(40), seats: { valley: '39,0', basin: '0,0', cascadia: '3,0' } }), id = g.army('basin').id, foe = g.army('cascadia').id;
    const at = (hex: string) => { const s = put(cut(g.s, id, 35), foe, { hex }), r = g.api.apply(s, { kind: 'march', army: id, to: hex }); return [g.api.canAttack(s, id, foe), r.ok || r.reason]; };
    expect(at('3,0')).toEqual(Array(2).fill(`The Morivik army of General Torvald has ${count(g.army('cascadia'))} men. The army of Captain Nikandros has 35, far too few to attack it.`));
    expect(at('4,0')).toEqual(Array(2).fill('The army of Captain Nikandros is far too small to attack a host the size of the Morivik army of General Torvald.'));
    expect(at('20,0')).toEqual(['That army is no more.', true]);
    expect(g.api.canAttack(g.s, id, 99)).toBe('That army is no more.');
    expect(g.api.canAttack(g.s, 99, id)).toBe('That army is no more.');
    expect(g.api.canAttack(g.s, foe, id)).toBe('The Morivik army of General Torvald is not yours to command. You lead Tallas.');
    expect(g.api.canAttack(g.s, id, id)).toBe('The army of General Theron is one of your own.');
  });

  it('is refused a march at him, and neither reach nor plan offers it', () => {
    const g = field(), id = g.army('basin').id;
    expect(g.api.reach(g.s, id).has('0,0')).toBe(true);
    g.s = cut(g.s, id, 35);
    expect(g.api.reach(g.s, id).has('0,0')).toBe(false);
    expect(g.api.plan(g.s, id, '0,0')).toBeNull();
    g.no({ kind: 'march', army: id, to: '0,0' });
    g.do({ kind: 'march', army: id, to: '1,0' }); // round him is still a way
    expect(g.s.battle).toBeUndefined();
  });

  it('sent at him through the fog, stops in the hex before him and can then not go on', () => {
    const g = game({ hexes: row(40), seats: { valley: '39,0', basin: '0,0', cascadia: '20,0' }, rules: { allowance: 30 } }), id = g.army('basin').id;
    g.s = cut(g.s, id, 35);
    g.do({ kind: 'march', army: id, to: '20,0' });
    expect(g.army('basin')).toMatchObject({ hex: '19,0', left: 1100 });
    expect(g.events.map(e => e.kind)).toEqual(['marched', 'spotted', 'marched']);
    const why = `The Morivik army of General Torvald has ${count(g.army('cascadia'))} men. The army of Captain Nikandros has 35, far too few to attack it.`;
    expect(g.no({ kind: 'march', army: id, to: '20,0' })).toBe(why);
    expect(g.no({ kind: 'march', army: id, to: '30,0' })).toBe(`The Morivik army of General Torvald bars the way at Seat cascadia. ${why}`);
  });

  it('stops for good when he bars the way to a far goal', () => {
    const g = game({ hexes: row(20), seats: { valley: '19,0', basin: '0,0', cascadia: '4,0' } }), id = g.army('basin').id, foe = g.army('cascadia').id;
    // Sent past him it goes as far as the ground he holds. Sent at him, or from beside him, it stays where it is.
    for (const [from, goal, end, why] of [['0,0', '8,0', '3,0', /stops .*The Morivik army of General Torvald is in its way\.$/], ['0,0', '4,0', '0,0', /stops on its way to .* far too small to attack a host the size of the Morivik army of General Torvald\.$/], ['3,0', '8,0', '3,0', /stops on its way to .*The Morivik army of General Torvald bars the way .* far too few to attack it\.$/]] as const) {
      const t = new Game(g.api, put(cut(g.s, id, 35), id, { goal, hex: from })).do({ kind: 'endTurn' });
      expect(t.army('basin').hex).toBe(end);
      expect(t.army('basin')).not.toHaveProperty('goal');
      expect(t.events.at(-1)!.text).toMatch(why);
      if (end === from) expect(t.events.at(-1)).toMatchObject({ kind: 'spotted', army: foe, hex: '4,0' });
    }
  });

  it('of another faction does not attack the player either', () => {
    const g = field(), foe = g.army('cascadia').id;
    g.s = cut(put(g.s, foe, { goal: g.army('basin').hex }), foe, 60);
    g.do({ kind: 'endTurn' });
    expect(g.s.battle).toBeUndefined();
    expect(g.army('cascadia').hex).toBe('0,-1'); // back to his post
  });
});

describe('an army attacked by one far bigger', () => {
  it('slips 8 to 10 hexes away, toward its own land, and the attacker takes the hex with the march it has left', () => {
    // Its land is one hex to the south-west, on the far side of the attacker.
    const g = field({ seats: { valley: '14,0', basin: '0,0', cascadia: '-12,6' } }), id = g.army('basin').id, foe = g.army('cascadia').id, rng = g.s.rng;
    g.s = cut(put({ ...g.s, armies: g.s.armies.filter(a => a.faction !== 'valley') }, foe, { hex: '2,0' }), foe, 35);
    g.do({ kind: 'march', army: id, to: '2,0' });
    expect(g.s.battle).toBeUndefined();
    expect(g.s.rng).toBe(rng);
    const d = g.army('cascadia');
    expect(apart(d.hex, '2,0')).toBeGreaterThanOrEqual(SLIP_LEAST);
    expect(apart(d.hex, '2,0')).toBeLessThanOrEqual(SLIP_MOST);
    expect(apart(d.hex, '-12,6')).toBe(apart('2,0', '-12,6') - SLIP_MOST);
    expect(count(d)).toBe(35);
    expect(g.army('basin')).toMatchObject({ hex: '2,0', left: 200 });
    expect([g.s.won, g.s.lost]).toEqual([0, 0]);
    expect(g.events.map(e => [e.kind, e.army])).toEqual([['slipped', foe], ['marched', id]]);
    expect(g.events[0]!.text).toBe('The Morivik army of Captain Brennic is far outnumbered by the army of General Theron. It slips away and stands in the Seat valley region.');
    expect(g.events[0]!.path![0]).toBe('2,0');
    expect(g.events[0]!.path!.at(-1)).toBe(d.hex);
  });

  it('does the same for the player\'s army, which drops its goal and keeps its march, so nobody can pin it', () => {
    const g = field(), id = g.army('basin').id, foe = g.army('cascadia').id;
    // He stands in Morivik's land, and its army comes for him.
    g.s = cut(put({ ...g.s, regions: { ...g.s.regions, 'r-valley': 'cascadia' } }, id, { hex: '-2,1' }), id, 35);
    g.do({ kind: 'endTurn' });
    expect(g.s.battle).toBeUndefined();
    expect(g.army('basin')).toMatchObject({ left: 400 });
    expect(apart(g.army('basin').hex, '-2,1')).toBeGreaterThanOrEqual(SLIP_LEAST);
    expect(g.army('cascadia').hex).toBe('-2,1');
    expect(g.events.map(e => e.kind)).toEqual(['turn', 'slipped', 'marched']);
    expect(g.text).toContain('The army of Captain Nikandros is far outnumbered by the Morivik army of General Torvald. It slips away and stands');
    g.do({ kind: 'march', army: id, to: '0,0' });
  });

  it('caught again in the same turn it slips away again, and is never destroyed', () => {
    const g = field({ rules: { allowance: 60 } }), id = g.army('basin').id, foe = g.army('cascadia').id;
    g.s = led(g.s, foe, 1);
    let caught = 0;
    for (let turn = 0; turn < 4; turn++) {
      while (!g.s.battle && g.api.reach(g.s, id).has(g.army('cascadia').hex)) { g.do({ kind: 'march', army: id, to: g.army('cascadia').hex }); caught++; expect(count(g.army('cascadia'))).toBe(1); }
      if (g.s.battle) g.fight(-1, [1, 1]); // shut in, it stands and fights
      g.s = fed(g.s); // it has no land to eat from
      g.do({ kind: 'endTurn' });
      if (g.s.battle) g.fight(-1, [1, 1]);
    }
    expect(caught).toBeGreaterThan(8);
  });

  it('goes as far as it can when there is less ground than that', () => {
    for (const [n, end] of [[9, '8,0'], [4, '3,0']] as const) {
      const g = camp(game({ hexes: row(n), seats: { basin: '0,0', cascadia: '1,0' } }), 'cascadia', '2,0');
      g.s = led(g.s, g.army('cascadia').id, 35);
      g.do({ kind: 'march', army: g.army('basin').id, to: '2,0' });
      expect(g.army('cascadia').hex).toBe(end);
    }
  });

  it('slips past the attacker when there is no other way, and stands and fights only when that is shut too', () => {
    // At the closed end of a lane.
    const g = camp(game({ hexes: row(20), seats: { basin: '17,0', cascadia: '18,0' } }), 'cascadia', '19,0'), id = g.army('basin').id, foe = g.army('cascadia').id;
    g.s = led(g.s, foe, 35);
    g.do({ kind: 'march', army: id, to: '19,0' });
    expect(g.army('cascadia').hex).toBe('11,0'); // 8 hexes, no farther from its own land than it must
    expect(g.army('basin').hex).toBe('19,0');
    // The same with Aquilar right behind the attacker.
    const shut = camp(game({ hexes: row(4), seats: { basin: '2,0', cascadia: '0,0', valley: '1,0' } }), 'cascadia', '3,0');
    shut.s = led(shut.s, shut.army('cascadia').id, 35);
    shut.do({ kind: 'march', army: shut.army('basin').id, to: '3,0' });
    expect(shut.army('basin')).toMatchObject({ hex: '2,0', left: 0 });
    expect(shut.s.battle).toMatchObject({ attacker: shut.army('basin').id, defender: shut.army('cascadia').id });
  });

  it('several of them in one hex slip away each to its own hex; a big one among them comes out to fight', () => {
    const g = field(), foe = g.army('cascadia'), id = g.army('basin').id;
    const two = { ...foe, id: 50, name: 'Morivik army of Captain Brennic', units: [{ ...foe.units[1]!, id: 51, men: 40 }] } satisfies CampaignArmy;
    const both = { ...g.s, armies: [...g.s.armies, two], nextId: 90 };
    g.s = cut(both, foe.id, 60);
    g.do({ kind: 'march', army: id, to: '0,0' });
    const at = g.s.armies.filter(a => a.faction === 'cascadia').map(a => a.hex);
    expect(new Set([...at, '0,0']).size).toBe(3);
    expect(at.every(h => apart(h, '0,0') >= SLIP_LEAST)).toBe(true);
    expect(g.army('basin').hex).toBe('0,0');

    const big = new Game(g.api, both).do({ kind: 'march', army: id, to: '0,0' });
    expect(big.s.battle).toMatchObject({ defender: foe.id });
    big.fight(0, [0.9, 0.5]);
    // The beaten one runs; the small one cannot hold the ground alone, so the winner takes it.
    expect(apart(big.s.armies.find(a => a.id === foe.id)!.hex, '0,0')).toBeGreaterThanOrEqual(SLIP_LEAST);
    expect(apart(big.s.armies.find(a => a.id === 50)!.hex, '0,0')).toBeGreaterThanOrEqual(SLIP_LEAST);
    expect(big.army('basin').hex).toBe('0,0');
  });

  it('a chase in land that is not its own does not end while it has no home, and it loses no men by it', () => {
    const g = field({ rules: { allowance: 12 } }), id = g.army('basin').id;
    g.s = { ...g.s, armies: g.s.armies.filter(a => a.faction !== 'valley'), regions: { ...g.s.regions, 'r-cascadia': 'southland' }, garrisons: { 'capital:r-cascadia': [{ id: 80, t: 'heavy', name: 'Guard', men: 80 }, { id: 81, t: 'heavy', name: 'Guard 2', men: 80 }, { id: 82, t: 'heavy', name: 'Guard 3', men: 80 }] }, nextId: 90 }; // it has no capital to go to, and cannot take its own back (#326)
    g.s = led(g.s, g.army('cascadia').id, 110);
    let battles = 0, caught = 0;
    for (let turn = 0; turn < 12; turn++) {
      const foe = g.army('cascadia').hex;
      if (g.api.plan(g.s, id, foe)) g.do({ kind: 'march', army: id, to: foe });
      if (g.s.battle) { battles++; g.fight(0, [0.85, 0.5]); } else if (g.events.some(e => e.kind === 'slipped')) caught++;
      g.s = fed(g.s); // it has no land to eat from
      g.do({ kind: 'endTurn' });
      if (g.s.battle) { battles++; g.fight(1, [0.5, 0.85]); }
    }
    expect(battles).toBe(0);
    expect(caught).toBeGreaterThan(2);
    expect(count(g.army('cascadia'))).toBe(110);
  });

  it('does not stop beside a third enemy when there is anywhere else, and may beside one it did not know of', () => {
    const g = field(), id = g.army('basin').id, foe = g.army('cascadia').id, valley = g.army('valley').id;
    g.s = led(g.s, foe, 35);
    const free = new Game(g.api, g.s).do({ kind: 'march', army: id, to: '0,0' }).army('cascadia').hex, [q, r] = free.split(',').map(Number) as [number, number];
    // Aquilar beside the hex it would have picked.
    const third = new Game(g.api, put(g.s, valley, { hex: `${q},${r - 1}` })).do({ kind: 'march', army: id, to: '0,0' }).army('cascadia').hex;
    expect(third).not.toBe(free);
    expect(apart(third, `${q},${r - 1}`)).toBeGreaterThan(1);
    expect(apart(third, '0,0')).toBeGreaterThanOrEqual(SLIP_LEAST);
    // On a lane there is nowhere else: it stops beside him, and nothing happens until somebody marches.
    const lane = camp(game({ hexes: row(20), seats: { basin: '0,0', cascadia: '1,0', valley: '7,0' } }), 'cascadia', '2,0');
    lane.s = led(lane.s, lane.army('cascadia').id, 35);
    lane.do({ kind: 'march', army: lane.army('basin').id, to: '2,0' });
    expect(lane.army('cascadia').hex).toBe('6,0');
    expect(lane.s.battle).toBeUndefined();
    lane.s = fed(lane.s);
    lane.do({ kind: 'endTurn' });
    expect(count(lane.army('cascadia'))).toBe(35);
    // The player's own army runs through the fog: a hidden army does not change its way, unless it stands on it.
    const mine = camp(game({ hexes: disc(30), seats: { valley: '-30,0', basin: '0,-1', cascadia: '-3,0' } }), 'basin', '0,0'), me = mine.army('basin').id;
    mine.s = led(put(put(mine.s, mine.army('cascadia').id, { goal: '0,0' }), mine.army('valley').id, { hex: '-30,30' }), me, 35);
    const alone = new Game(mine.api, mine.s).do({ kind: 'endTurn' }).army('basin').hex, [x, y] = alone.split(',').map(Number) as [number, number];
    const near = new Game(mine.api, put(mine.s, mine.army('valley').id, { hex: `${x + 3},${y}` }));
    expect(near.api.sight(near.s).has(near.army('valley').id)).toBe(apart('0,0', `${x + 3},${y}`) <= 12);
    if (apart('0,0', `${x + 3},${y}`) > 12) { near.do({ kind: 'endTurn' }); expect(near.army('basin').hex).toBe(alone); expect(near.events.some(e => e.kind === 'spotted')).toBe(true); }
  });

  it('blocks the road however few they are: he has to be attacked, and then the march goes on with what is left', () => {
    const g = camp(game({ hexes: row(30), seats: { valley: '28,0', basin: '0,0', cascadia: '29,0' }, rules: { allowance: 9 } }), 'cascadia', '2,0'), id = g.army('basin').id;
    g.s = cut(g.s, g.army('cascadia').id, 5);
    expect(g.api.plan(g.s, id, '9,0')).toMatchObject({ hexes: ['0,0', '1,0'], blockedBy: g.army('cascadia').id });
    g.do({ kind: 'march', army: id, to: '9,0' });
    expect(g.army('basin')).toMatchObject({ hex: '1,0', left: 800 });
    expect(g.army('basin')).not.toHaveProperty('goal');
    expect(g.no({ kind: 'march', army: id, to: '9,0' })).toBe('The Morivik army of Captain Brennic bars the way in the Seat valley region. Attack it, or march another way.');
    g.do({ kind: 'march', army: id, to: '2,0' });
    expect(g.army('basin')).toMatchObject({ hex: '2,0', left: 700 });
    g.do({ kind: 'march', army: id, to: '8,0' });
    expect(g.army('basin')).toMatchObject({ hex: '8,0', left: 100 });
  });

  it('a save made at a battle that would not start today is still fought, and two tiny armies may fight', () => {
    const g = field().do({ kind: 'march', army: 2, to: '0,0' });
    g.s = reload(cut(cut(g.s, 2, 35), g.army('cascadia').id, 5));
    g.fight(0, [0.9, 0.5]);
    expect(g.s.battle).toBeUndefined();
    expect(count(g.army('cascadia'))).toBe(2);
    const tiny = field();
    tiny.s = cut(cut(tiny.s, 2, 35), tiny.army('cascadia').id, 35);
    expect(tiny.do({ kind: 'march', army: 2, to: '0,0' }).s.battle).toBeDefined();
  });
});

it('on the real map a small army caught anywhere gets away over ground it can march, to a hex of its own', () => {
  const world = realWorld(), api = createCampaign(world), land = readLand(world), hexes = [...land.map.parts.keys()], far: number[] = [];
  let slowest = 0, short = 0, home = 0;
  for (let i = 0; i < hexes.length; i += 41) {
    const s0 = { ...mainOnly(api.newGame({ seed: 1, faction: 'basin' })), turn: 1 + (i % 4) }, me = armyOf(s0, 'basin'), f = FACTIONS.filter(x => x !== 'basin')[i % 3]!, hex = hexes[i]!;
    const from = [...land.map.parts.keys()].find(h => apart(h, hex) === 1 && Number.isFinite(stepCost(land.map, h, hex, { season: 'summer', faction: 'basin' })) && !land.map.snow.has(hex));
    if (!from || land.placeAt.get(hex)?.home === f) continue; // in its own city it would not run (#301)
    const g = new Game(api, cut(put(put(s0, me.id, { hex: from }), armyOf(s0, f).id, { hex }), armyOf(s0, f).id, 35)), t = performance.now();
    g.do({ kind: 'march', army: me.id, to: hex });
    slowest = Math.max(slowest, performance.now() - t);
    const e = g.events.find(x => x.kind === 'slipped' || x.kind === 'sheltered')!, d = g.army(f), walks = () => e.path?.forEach((h, k) => { if (k) expect(Number.isFinite(stepCost(land.map, e.path![k - 1]!, h, { season: (['spring', 'summer', 'autumn', 'winter'] as const)[(g.s.turn - 1) % 4]!, faction: f }))).toBe(true); });
    expect(g.s.battle).toBeUndefined();
    walks();
    // At home it goes to a capital, else 8 to 10 hexes.
    expect(!d).toBe(s0.regions[land.regionOf.get(hex)!] === f);
    if (!d) { home++; const inside = Object.entries(g.s.garrisons!); expect(inside).toHaveLength(1); expect(count({ units: inside[0]![1] } as CampaignArmy)).toBe(35); continue; }
    expect(count(d)).toBe(35);
    far.push(apart(d.hex, hex));
    if (apart(d.hex, hex) < SLIP_LEAST) short++;
    expect(apart(d.hex, hex)).toBeLessThanOrEqual(SLIP_MOST);
  }
  far.sort((a, b) => a - b);
  console.log(`caught in ${far.length} places: slipped ${far[0]} to ${far.at(-1)} hexes, median ${far[far.length >> 1]}, under ${SLIP_LEAST} in ${short}; ${home} more went to a capital; slowest ${slowest.toFixed(0)} ms`);
  expect(short / far.length).toBeLessThan(0.1);
}, 60_000);
