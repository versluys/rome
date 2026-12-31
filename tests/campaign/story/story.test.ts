// The start of a divided Aquilar (#419): who holds what, who is at war, who stays home, and what counts for a win.
import { describe, expect, it } from 'vitest';
import { createCampaign } from '../../../src/campaign';
import { judge } from '../../../src/campaign/ending';
import { land } from '../tin';
import { postsOf } from '../../../src/campaign/sides';
import { COUNCIL, holdsBack, HEIRS, HEIR_STARTS, STORY_SIDES } from '../../../src/campaign/story';
import { stanceOf } from '../../../src/campaign/peace';
import { FACTIONS, sidesOf, type CampaignState, type HeirId, type SideId } from '../../../src/shared/campaign';
import { realWorld } from '../world';

const api = createCampaign(realWorld()), begin = (heir: HeirId, seed = 1): CampaignState => api.newGame({ seed, faction: 'valley', heir, story: true });
const turns = (s: CampaignState, n: number): CampaignState => { for (let i = 0; i < n; i++) { for (const o of [{ kind: 'endTurn' } as const]) { const r = api.apply(s, o); if (!r.ok) throw new Error(JSON.stringify(r)); s = r.state; } if (s.battle) { const r = api.apply(s, api.settling!(s)!.order); if (r.ok) s = r.state; } if (s.seaBattle) { const r = api.apply(s, { kind: 'seaBattle' }); if (r.ok) s = r.state; } } return s; };

describe('a divided Aquilar', () => {
  it('gives each heir the regions, the seat and the army of the plan, and Gabriel to the council', () => {
    const s = begin('livara');
    expect(sidesOf(s)).toEqual(STORY_SIDES);
    expect(s.player).toBe('livara');
    for (const h of HEIRS) {
      expect(Object.keys(s.regions).filter(r => s.regions[r] === h).sort()).toEqual([...HEIR_STARTS[h].regions].sort());
      expect(s.seats?.[h]).toBe(`capital:${HEIR_STARTS[h].seat}`);
      expect(s.armies.some(a => a.faction === h)).toBe(true);
    }
    expect(Object.keys(s.regions).filter(r => s.regions[r] === 'council')).toEqual([COUNCIL.seat]);
    expect(Object.values(s.regions)).not.toContain('valley');
    expect(s.armies.some(a => a.faction === 'council')).toBe(false);
  });

  it('has the heirs at war with each other, at a truce with their backer, and everybody at peace with the council', () => {
    const s = begin('tavian'), others = FACTIONS.filter(f => f !== 'valley');
    for (const h of HEIRS) {
      for (const o of HEIRS) if (o !== h) expect(stanceOf(s, h, o), `${h} ${o}`).toBe('war');
      for (const f of others) expect(stanceOf(s, h, f) === 'war', `${h} ${f}`).toBe(f !== HEIR_STARTS[h].backer);
    }
    for (const f of STORY_SIDES) if (f !== 'council') expect(stanceOf(s, f, 'council'), f).toBe('peace');
  });

  it('is the same campaign for the same seed and orders, with seven sides', () => {
    for (const h of HEIRS) expect(JSON.stringify(turns(begin(h, 7), 6)), h).toBe(JSON.stringify(turns(begin(h, 7), 6)));
  });

  it('keeps the council at home, whatever happens round it', () => {
    let s = begin('cassor', 3);
    for (let i = 0; i < 12; i++) { s = turns(s, 1); expect(s.armies.some(a => a.faction === 'council')).toBe(false); expect(s.aims?.council).toBeUndefined(); }
  });

  it('puts each heir\'s second army at another of his cities, and never at a sibling\'s', () => {
    const s = begin('tavian');
    for (const h of HEIRS) { const posts = postsOf(land, s, h); expect(new Set(posts).size).toBe(posts.length); for (const p of posts) expect(HEIR_STARTS[h].regions).toContain(land.placeById.get(p as never)?.region ?? (p as { region?: string }).region); }
  });

  it('does not take a beaten heir or the council for the faction that has to be eliminated', () => {
    const base = begin('tavian'), mine = Object.keys(base.regions).filter((_, i) => i < 40), rich: CampaignState = { ...base, regions: { ...base.regions, ...Object.fromEntries(mine.map(r => [r, 'tavian' as SideId])) } };
    const won = (out: Partial<Record<SideId, number>>): boolean => !!judge(land, rich, { ...rich, out }, { add: () => undefined } as never).victory;
    expect(won({ livara: 1 })).toBe(false); expect(won({ council: 1 })).toBe(false); expect(won({ basin: 1 })).toBe(true);
  });

  it('spares the heirs\' seats and all of Aquilar for a year, and the council for two', () => {
    const at = (turn: number, out?: CampaignState['out']): CampaignState => ({ ...begin('tavian'), turn, ...(out && { out }) });
    expect(holdsBack(at(4), 'southland', 'tavian', 'capital:merced')).toBe(true); expect(holdsBack(at(5), 'southland', 'tavian', 'capital:merced')).toBe(false);
    expect(holdsBack(at(2), 'cassor', 'tavian', 'capital:yuba')).toBe(true); expect(holdsBack(at(2), 'cassor', 'tavian', 'capital:merced')).toBe(false);
    expect(holdsBack(at(2, { livara: 2 }), 'southland', 'tavian', 'capital:merced')).toBe(false);
    expect(holdsBack(at(8), 'cassor', 'council', 'capital:gabriel')).toBe(true); expect(holdsBack(at(9), 'cassor', 'council', 'capital:gabriel')).toBe(false);
    expect(holdsBack(api.newGame({ seed: 1, faction: 'basin' }), 'southland', 'valley', 'capital:gabriel')).toBe(false);
  });

  it('asks for an heir, and leaves a game without the story as it was', () => {
    expect(() => api.newGame({ seed: 1, faction: 'valley', story: true })).toThrow();
    const s = api.newGame({ seed: 1, faction: 'valley', heir: 'livara' });
    expect(s.sides).toBeUndefined(); expect(s.seats).toBeUndefined(); expect(s.player).toBe('valley');
  });
});
