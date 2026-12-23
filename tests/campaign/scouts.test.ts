// STAND-IN SCOUTS (#286): one small army near the player's capital, for him to chase. Goes when spiral 2 brings recruiting.
import { describe, expect, it } from 'vitest';
import { createCampaign } from '../../src/campaign';
import { apart, readLand } from '../../src/campaign/land';
import { FAR_BIGGER, SLIP_LEAST, SLIP_MOST } from '../../src/campaign/rules';
import { TYPES } from '../../src/data/units';
import { FACTIONS, type CampaignState } from '../../src/shared/campaign';
import type { FactionCode } from '../../src/shared/hexmap';
import { armyOf, count, Game, mainOnly, realWorld } from './world';

const world = realWorld(), api = createCampaign(world), land = readLand(world);
const fresh = (faction: FactionCode): CampaignState => api.newGame({ seed: 1, faction, ...(faction === 'valley' && { heir: 'tavian' as const }) });

describe('the scouting party', () => {
  it('is one small army of another faction, with no general, that every starting army can chase after losing men', () => {
    const smallest = Math.min(...mainOnly(fresh('basin')).armies.map(count));
    for (const faction of FACTIONS) {
      const s = fresh(faction), extra = s.armies.filter(a => !mainOnly(s).armies.includes(a)), [x] = extra;
      expect(extra).toHaveLength(1);
      expect(x).toMatchObject(faction === 'cascadia' ? { faction: 'valley', name: 'Aquilar scouting party' } : { faction: 'cascadia', name: 'Morivik scouting party' });
      expect(count(x!)).toBeGreaterThanOrEqual(140);
      expect(count(x!)).toBeLessThanOrEqual(160);
      expect(count(x!) * FAR_BIGGER).toBeLessThan(smallest * 0.8);
      for (const u of x!.units) { expect(TYPES[u.t as keyof typeof TYPES].cls).not.toBe('cap'); expect(armyOf(s, x!.faction).units.map(y => y.t)).toContain(u.t); }
      expect(x).not.toHaveProperty('goal');
      // Everybody else is as he was without it.
      expect(mainOnly(s).armies.map(a => a.id)).toEqual([1, 2, 3, 4]);
      expect(x!.id).toBeGreaterThan(Math.max(...mainOnly(s).armies.flatMap(a => a.units.map(u => u.id))));
    }
  });

  it('is in sight on the first turn and within its march, and does not move by itself', () => {
    for (const faction of FACTIONS) {
      const s = fresh(faction), x = s.armies.at(-1)!, me = armyOf(s, faction);
      expect(api.sight(s).get(x.id)).toEqual({ detail: 'rough', size: 'one or two hundred men' });
      expect(api.canAttack(s, me.id, x.id)).toBe(true);
      expect(api.reach(s, me.id).has(x.hex)).toBe(true);
      const g = new Game(api, s);
      for (let i = 0; i < 4; i++) g.do({ kind: 'endTurn' });
      expect(g.s.armies.at(-1)).toMatchObject({ hex: x.hex });
    }
  });

  it('caught ten times in a row it always gets away 8 to 10 hexes, never fights, and can always be reached again', () => {
    for (const faction of FACTIONS) {
      const g = new Game(api, fresh(faction)), me = armyOf(g.s, faction).id, foe = g.s.armies.at(-1)!.id, told: string[] = [], at = () => g.s.armies.find(a => a.id === foe)!;
      for (let caught = 0; caught < 10;) {
        const from = at().hex, r = api.apply(g.s, { kind: 'march', army: me, to: from });
        if (r.ok) g.do({ kind: 'march', army: me, to: from });
        else expect(r.reason).toMatch(/Snow/); // a pass between them; he waits for spring
        while (at().hex === from) { g.do({ kind: 'endTurn' }); expect(g.s.turn).toBeLessThan(30); }
        caught++;
        expect(g.s.battle).toBeUndefined();
        expect(apart(from, at().hex)).toBeGreaterThanOrEqual(SLIP_LEAST);
        expect(apart(from, at().hex)).toBeLessThanOrEqual(SLIP_MOST);
        expect(api.sight(g.s).has(foe)).toBe(true);
        told.push(`${land.place(at().hex)} (turn ${g.s.turn}, ${apart(from, at().hex)})`);
      }
      expect(count(at())).toBeLessThanOrEqual(count(fresh(faction).armies.at(-1)!)); // it loses men only to the snow
      console.log(`${faction} chases it to ${told.join(', ')}`);
    }
  }, 60_000);

  it('is left out where the map has no room for it', () => {
    const few = { ...world, movement: { ...world.movement, hexes: world.movement.hexes.map(h => (armyOf(fresh('basin'), 'basin').hex === h.id ? h : { ...h, parts: undefined })) } } as typeof world;
    expect(createCampaign(few).newGame({ seed: 1, faction: 'basin' }).armies).toHaveLength(4);
  });
});
