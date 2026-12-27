// Marching through the fog: a sighting never ends a march, and never turns it into an attack.
import { describe, expect, it } from 'vitest';
import { createCampaign } from '../../src/campaign';
import { apart } from '../../src/campaign/land';
import { SIGHT_ARMY } from '../../src/campaign/rules';
import type { CampaignArmy, CampaignState } from '../../src/shared/campaign';
import { count, Game, mainOnly, put, reload, row, sent, small, type Small } from './world';

/** Tallas plays. The first capital's faction owns all the land except the other capitals' own hexes. Summer: a step costs 1. */
const game = (o: Small): Game => { const api = createCampaign(small(o)); return new Game(api, { ...mainOnly(api.newGame({ seed: 9, faction: 'basin' })), turn: 2 }); };
/** A lane of 60 hexes owned by Aquilar. Tallas starts at one end and Morivik stands somewhere along it. */
const lane = (at: number, o: Partial<Small> = {}): Game => game({ hexes: row(60), seats: { valley: '59,0', basin: '0,0', cascadia: `${at},0` }, ...o });
const span = (a: number, b: number, r = 0): string[] => Array.from({ length: b - a + 1 }, (_, i) => `${a + i},${r}`);
const few = (s: CampaignState, id: number, men: number): CampaignState => { const a = s.armies.find(x => x.id === id)!; return put(s, id, { units: [{ ...a.units[1]!, t: 'warband', men }] }); };
const kinds = (g: Game): string[] => g.events.map(e => e.kind);

describe('an army that comes into sight on the march', () => {
  it('does not end it: the army walks on, and the sighting is told where it happens', () => {
    // Beside the lane, not on it.
    const g = lane(20, { hexes: [...row(60), '20,3'], seats: { valley: '59,0', basin: '0,0', cascadia: '20,3' }, rules: { allowance: 30 } }), id = g.army('basin').id, foe = g.army('cascadia').id, first = row(60).findIndex(h => apart(h, '20,3') <= SIGHT_ARMY);
    g.do({ kind: 'march', army: id, to: '40,0' });
    expect(g.army('basin')).toMatchObject({ hex: '30,0', left: 0, goal: '40,0' });
    expect(g.events).toEqual([
      { kind: 'marched', hex: `${first},0`, army: id, path: span(0, first), text: '' },
      { kind: 'spotted', hex: '20,3', army: foe, text: 'The Morivik army of General Torvald comes into sight at Seat cascadia: several hundred men.' },
      { kind: 'marched', hex: '30,0', army: id, path: span(first, 30), text: 'The army of General Theron is on the march in the Seat valley region.' },
    ]);
  });

  it('holding the goal, is not attacked: the army stops in the hex before, and a second order is the attack', () => {
    const g = lane(20, { rules: { allowance: 40 } }), id = g.army('basin').id, foe = g.army('cascadia').id, rng = g.s.rng;
    expect(g.api.plan(g.s, id, '30,0')!.hexes).toHaveLength(31); // nothing gives him away before
    expect(g.api.reach(g.s, id).has('25,0')).toBe(true);
    g.do({ kind: 'march', army: id, to: '20,0' });
    expect(g.army('basin')).toMatchObject({ hex: '19,0', left: 2100 });
    expect(g.army('basin')).not.toHaveProperty('goal');
    expect(g.s.battle).toBeUndefined();
    expect(g.s.rng).toBe(rng);
    expect(g.events.map(e => [e.kind, e.path?.[0], e.hex, e.text])).toEqual([
      ['marched', '0,0', '8,0', ''],
      ['spotted', undefined, '20,0', 'The Morivik army of General Torvald comes into sight at Seat cascadia: several hundred men.'],
      ['marched', '8,0', '19,0', 'The army of General Theron stops in the Seat valley region. The Morivik army of General Torvald is in its way.'],
    ]);
    g.do({ kind: 'march', army: id, to: '20,0' });
    expect(kinds(g)).toEqual(['met']);
    expect(g.s.battle).toMatchObject({ attacker: id, defender: foe });
  });

  it('is gone round, with what is left of the march, when there is a way', () => {
    // Three lanes. He holds two of them where he stands.
    const o: Small = { hexes: [...row(60), ...span(-1, 59, 1), ...span(-2, 59, 2)], seats: { valley: '59,0', basin: '0,0', cascadia: '20,0' }, rules: { allowance: 30 } }, g = game(o), id = g.army('basin').id;
    g.do({ kind: 'march', army: id, to: '26,0' });
    const path = g.events.filter(e => e.kind === 'marched').flatMap((e, i) => e.path!.slice(i ? 1 : 0));
    expect(g.army('basin').hex).toBe('26,0');
    path.forEach((h, i) => { expect(apart(h, '20,0')).toBeGreaterThan(1); if (i) expect(apart(path[i - 1]!, h)).toBe(1); });
    expect(path.length).toBe(29); // two steps more than straight through
    expect(g.army('basin').left).toBe(3000 - 2800);
    // Seen from the start, he is gone round at the same price.
    const known = game(o);
    known.s = put(known.s, id, { hex: '8,0', left: 2200 });
    expect(known.do({ kind: 'march', army: id, to: '26,0' }).army('basin').left).toBe(200);
  });

  it('with no way round, stops the army in the hex before, wherever it was going', () => {
    const g = lane(20, { rules: { allowance: 40 } }), id = g.army('basin').id;
    g.do({ kind: 'march', army: id, to: '35,0' });
    expect(g.army('basin')).toMatchObject({ hex: '19,0', left: 2100 });
    expect(g.army('basin')).not.toHaveProperty('goal');
    expect(g.s.battle).toBeUndefined();
    // It does not go for him by itself the turn after either.
    g.do({ kind: 'endTurn' });
    expect(g.army('basin').hex).toBe('19,0');
    expect(g.s.battle).toBeUndefined();
  });

  it('does not make it give up an attack it was sent to make, but does when he bars the way', () => {
    // Morivik at 10,0 was in sight. Aquilar beyond comes into sight on the way.
    const g = game({ hexes: row(60), seats: { southland: '59,0', basin: '0,0', cascadia: '10,0', valley: '18,0' }, rules: { allowance: 30 } }), id = g.army('basin').id;
    g.do({ kind: 'march', army: id, to: '10,0' });
    expect(kinds(g)).toEqual(['marched', 'spotted', 'marched', 'met']);
    expect(g.s.battle).toMatchObject({ defender: g.army('cascadia').id });
    // Sent at Morivik 20 hexes off, seen by a second army of his. Aquilar stands between, unseen: he is not attacked, and Morivik neither.
    const two = game({ hexes: [...row(60), '30,1'], seats: { southland: '59,0', basin: '0,0', cascadia: '20,0', valley: '14,0' }, rules: { allowance: 30 } }), me = two.army('basin');
    two.s = { ...two.s, armies: [...two.s.armies, { ...me, id: 70, hex: '30,1', units: me.units.map((u, i) => ({ ...u, id: 71 + i })) }], nextId: 99 };
    expect([...two.api.sight(two.s).keys()]).toEqual([me.id, two.army('cascadia').id, 70]);
    two.do({ kind: 'march', army: me.id, to: '20,0' });
    expect(two.army('basin').hex).toBe('13,0');
    expect(two.s.battle).toBeUndefined();
  });

  it('is not driven off either when he is far smaller: nobody was sent at him', () => {
    const g = lane(58, { rules: { allowance: 40 } }), id = g.army('basin').id, foe = g.army('cascadia').id;
    g.s = few(put(g.s, foe, { hex: '20,0' }), foe, 35);
    g.do({ kind: 'march', army: id, to: '20,0' });
    expect([g.army('basin').hex, g.army('cascadia').hex]).toEqual(['19,0', '20,0']);
    g.do({ kind: 'march', army: id, to: '20,0' });
    expect(kinds(g)).toEqual(['slipped', 'marched']);
    expect(count(g.army('cascadia'))).toBe(35);
  });

  it('is told before an attack that makes another one slip away', () => {
    const g = game({ hexes: row(60), seats: { southland: '59,0', basin: '0,0', cascadia: '58,0', valley: '30,0' }, rules: { allowance: 30 } }), id = g.army('basin').id;
    g.s = few(put(put(g.s, g.army('valley').id, { hex: '19,0' }), g.army('cascadia').id, { hex: '10,0' }), g.army('cascadia').id, 35);
    g.do({ kind: 'march', army: id, to: '10,0' });
    expect(g.events.map(e => [e.kind, e.path?.[0], e.hex])).toEqual([['marched', '0,0', '7,0'], ['spotted', undefined, '19,0'], ['slipped', '10,0', '18,0'], ['marched', '7,0', '10,0']]);
    expect(g.events[0]!.text).toBe('');
    expect(g.events.at(-1)!.text).toBe('The army of General Theron arrives in the Seat southland region.');
  });
});

describe('a goal several turns away', () => {
  it('is kept when somebody comes into sight away from the way', () => {
    const g = game({ hexes: [...row(60), '16,3'], seats: { valley: '59,0', basin: '0,0', cascadia: '16,3' }, rules: { allowance: 10 } }), id = g.army('basin').id;
    g.do({ kind: 'march', army: id, to: '30,0' });
    expect(g.army('basin')).toMatchObject({ hex: '10,0', goal: '30,0' });
    g.do({ kind: 'endTurn' });
    expect(g.army('basin')).toMatchObject({ hex: '20,0', goal: '30,0' });
  });

  it('where an enemy turns out to stand moves to the hex before; one past him stays; no turn ends in an attack nobody ordered', () => {
    const start = lane(16, { rules: { allowance: 6 } }), id = start.army('basin').id, foe = start.army('cascadia').id;
    for (const [goal, now] of [['16,0', '15,0'], ['30,0', '30,0']] as const) {
      const g = new Game(start.api, start.s).do({ kind: 'march', army: id, to: goal });
      expect(g.army('basin')).toMatchObject({ hex: '6,0', left: 0, goal: now });
      if (goal === now) expect(kinds(g)).toEqual(['marched', 'spotted', 'marched']);
      else expect(g.events.at(-1)).toEqual({ kind: 'spotted', faction: 'basin', hex: '16,0', army: foe, text: 'The Morivik army of General Torvald is in the way of the army of General Theron, which will stop before it.' });
      g.do({ kind: 'endTurn' }); // autumn
      expect(g.events.some(e => e.kind === 'spotted')).toBe(false); // said once is enough
      g.s = reload(g.s);
      g.do({ kind: 'endTurn' });
      expect(g.army('basin').hex).toBe('15,0');
      expect(g.army('basin')).not.toHaveProperty('goal');
      expect(g.s.battle).toBeUndefined();
    }
  });

  it('that was an attack from the start stays one', () => {
    const g = lane(11), id = g.army('basin').id;
    g.do({ kind: 'march', army: id, to: '11,0' }).do({ kind: 'endTurn' });
    expect(g.army('basin')).toMatchObject({ hex: '8,0', goal: '11,0' });
    g.do({ kind: 'endTurn' }).do({ kind: 'endTurn' }); // two steps in winter, then spring
    expect(g.s.battle).toMatchObject({ attacker: id });
  });

  it('is not an attack on somebody who marches into the way while the turn ends', () => {
    // Aquilar marches first and comes to stand on the lane. Tallas's army was to walk on after it.
    const g = game({ hexes: row(60), seats: { cascadia: '59,0', basin: '0,0', valley: '17,0' } }), id = g.army('basin').id, foe = g.army('valley').id;
    g.do({ kind: 'march', army: id, to: '4,0' });
    g.s = { ...g.s, nextId: 2000 };
    // Aquilar goes for Tallas's seat, strong enough not to give it up.
    g.s = sent(put(put(g.s, id, { goal: '30,0' }), foe, { units: [0, 900].flatMap(n => g.army('valley').units.map(u => ({ ...u, id: n + u.id }))) }), foe, 'capital:r-basin');
    expect(g.api.sight(g.s).has(foe)).toBe(false);
    g.do({ kind: 'endTurn' });
    expect(g.army('basin')).toMatchObject({ hex: '8,0', left: 0, goal: '30,0' });
    expect(g.s.battle).toBeUndefined();
    expect(kinds(g)).toEqual(['turn', 'spotted', 'marched', 'marched']);
    // Right in front of it, it goes no farther.
    const by = new Game(g.api, sent(put(put(g.s, id, { hex: '8,0', goal: '30,0' }), foe, { hex: '13,0' }), foe, 'capital:r-basin'));
    by.s = { ...by.s, turn: 1, garrisons: { 'capital:r-valley': g.army('valley').units.slice(0, 10).map((u, i) => ({ ...u, id: 1500 + i })) } }; // his seat is safe
    by.do({ kind: 'endTurn' });
    expect(by.army('basin').hex).toBe('8,0');
    expect(by.army('basin')).not.toHaveProperty('goal');
    expect(by.events.at(-1)!.text).toBe('The army of General Theron stops on its way to the Seat cascadia region. The Aquilar army of General Aurelio bars the way in the Seat cascadia region. Attack it, or march another way.');
  });

  it('of a second army ends before him too when the first one meets its enemy', () => {
    const g = game({ hexes: [...row(60), ...row(60, 9)], seats: { southland: '59,0', basin: '0,0', cascadia: '3,0', valley: '40,9' }, towns: [{ id: 'there', name: 'There', hex: '20,9' }], rules: { allowance: 8 } }), me = g.army('basin'), foe = g.army('valley').id;
    const second: CampaignArmy = { ...me, id: 70, name: 'army of Captain Nikandros', hex: '10,9', goal: '20,9', units: me.units.map((u, i) => ({ ...u, id: 71 + i })) };
    g.s = put({ ...g.s, armies: [...g.s.armies, second], nextId: 99 }, me.id, { goal: '3,0' });
    g.s = sent(put(g.s, foe, { hex: '26,9' }), foe, 'town:there'); // comes into sight before the battle stops the walking
    g.do({ kind: 'endTurn' });
    expect(g.s.battle).toMatchObject({ attacker: me.id });
    // He stands in its goal now, and it had not seen him there when the turn was ended.
    expect(g.s.armies.find(a => a.id === 70)).toMatchObject({ hex: '10,9', goal: '19,9' });
    g.fight(0, [0.9, 0.6]);
    expect(g.s.battle).toBeUndefined();
    expect(g.s.armies.find(a => a.id === 70)!.hex).toBe('18,9');
  });
});
