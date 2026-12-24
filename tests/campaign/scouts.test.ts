// STAND-IN SCOUTS (#286): one small army near the player's capital, for him to chase. Goes when spiral 2 brings recruiting.
import { describe, expect, it } from 'vitest';
import { createCampaign } from '../../src/campaign';
import { apart, readLand } from '../../src/campaign/land';
import { FAR_BIGGER, SCOUTS_OF, SLIP_LEAST, SLIP_MOST } from '../../src/campaign/rules';
import { TYPES } from '../../src/data/units';
import { FACTIONS, type CampaignState } from '../../src/shared/campaign';
import type { FactionCode } from '../../src/shared/hexmap';
import { armyOf, count, fed, Game, mainOnly, realWorld } from './world';

const world = realWorld(), api = createCampaign(world), land = readLand(world);
const fresh = (faction: FactionCode): CampaignState => api.newGame({ seed: 1, faction, ...(faction === 'valley' && { heir: 'tavian' as const }) });

describe('the scouting party', () => {
  it('is one small army of another faction, with no general, that every starting army can chase after losing men', () => {
    const smallest = Math.min(...mainOnly(fresh('basin')).armies.map(count));
    for (const faction of FACTIONS) {
      const s = fresh(faction), extra = s.armies.filter(a => /scouting party$/.test(a.name)), [x] = extra;
      expect(extra).toHaveLength(1);
      expect(x).toMatchObject(faction === 'cascadia' ? { faction: 'valley', name: 'Aquilar scouting party' } : { faction: 'cascadia', name: 'Morivik scouting party' });
      expect(count(x!)).toBeGreaterThanOrEqual(140);
      expect(count(x!)).toBeLessThanOrEqual(160);
      expect(count(x!) * FAR_BIGGER).toBeLessThan(smallest * 0.82);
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
      expect(g.s.armies.find(a => a.id === x.id)).toMatchObject({ hex: x.hex });
    }
  });

  it('runs toward home each time it is caught, never fights, and a chase in its own land ends in a capital', () => {
    for (const faction of FACTIONS) {
      // Without the others, who would come for his army.
      const s = fresh(faction), foe = s.armies.at(-1)!.id, g = new Game(api, { ...s, armies: s.armies.filter(a => a.faction === faction || a.id === foe) }), me = armyOf(g.s, faction).id, told: string[] = [], at = () => g.s.armies.find(a => a.id === foe);
      for (let caught = 0; at(); caught++) {
        expect(caught).toBeLessThan(12);
        const from = at()!.hex, theirs = g.s.regions[land.regionOf.get(from)!] === armyOf(s, SCOUTS_OF[faction]).faction, inside = g.s.garrisons!;
        for (let k = 0; at()?.hex === from; k++) {
          expect(k).toBeLessThan(40);
          const hold = g.api.holds(g.s, me).size, r = api.apply(g.s, { kind: 'march', army: me, to: from });
          if (r.ok) g.do({ kind: 'march', army: me, to: from });
          else expect(r.reason, `${hold}`).toMatch(/Snow/); // a pass between them; he waits for spring
          if (g.s.battle) g.fight(0, [1, 0.5]); // a garrison on his way there
          if (at()?.hex === from) { g.s = fed(g.s); g.do({ kind: 'endTurn' }); const { battle: _, ...rest } = g.s; g.s = { ...rest, armies: g.s.armies.filter(a => a.faction === faction || a.id === foe) }; } // whom the stewards have raised since is not in this scene
        }
        const now = at();
        expect(!now).toBe(theirs);
        if (now) { expect(apart(from, now.hex)).toBeGreaterThanOrEqual(SLIP_LEAST); expect(apart(from, now.hex)).toBeLessThanOrEqual(SLIP_MOST); told.push(`${land.name(now.hex, true)[1]} (turn ${g.s.turn}, ${apart(from, now.hex)})`); }
        else {
          const men = (us: readonly { readonly men: number }[] = []) => us.reduce((n, u) => n + u.men, 0), more = (p: string) => men(g.s.garrisons![p]) - men(inside[p]), place = Object.keys(g.s.garrisons!).reduce((a, b) => (more(b) > more(a) ? b : a));
          expect(more(place)).toBeGreaterThan(100); // that capital is harder to take now
          told.push(`into ${place} (turn ${g.s.turn})`);
        }
      }
      console.log(`${faction} chases it to ${told.join(', ')}`);
    }
  }, 60_000);

  it('is left out where the map has no room for it', () => {
    const seat = armyOf(fresh('basin'), 'basin').hex, few = { ...world, movement: { ...world.movement, hexes: world.movement.hexes.map(h => (seat === h.id ? h : { ...h, parts: undefined })) } } as typeof world;
    expect(createCampaign(few).newGame({ seed: 1, faction: 'basin' }).armies.some(a => /scouting party$/.test(a.name))).toBe(false);
  });
});
