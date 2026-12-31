// The heirs in person (#427): who leads the main army, and what becomes of an heir whose army is lost.
import { describe, expect, it } from 'vitest';
import { createCampaign } from '../../src/campaign';
import { HEIR_GUARD } from '../../src/campaign/rules';
import { HEIR_NAMES, type CampaignOrder, type CampaignState, type HeirId, type SideId } from '../../src/shared/campaign';
import { neighbours } from '../../src/shared/march';
import { put, realWorld } from './world';

const api = createCampaign(realWorld()), HEIRS = Object.keys(HEIR_NAMES) as HeirId[];
const main = (s: CampaignState, f: SideId) => s.armies.filter(a => a.faction === f).reduce((a, b) => (a.units.length >= b.units.length ? a : b));
const story = (heir: HeirId): CampaignState => api.newGame({ seed: 3, faction: 'valley', heir, story: true });
/** The heir's main army beside the city it began in, attacked there by somebody, with every man of it killed. */
function lost(s: CampaignState, f: SideId, by: SideId) {
  const his = main(s, f), foe = main(s, by), taken = new Set(s.armies.map(a => a.hex)), places = new Set([...api.places(s).values()].map(p => p.hex)), hex = neighbours(his.hex).find(h => !taken.has(h) && !places.has(h))!, from = neighbours(hex).find(h => h !== his.hex && !taken.has(h) && !places.has(h))!;
  const met: CampaignState = { ...put(put(s, his.id, { hex }), foe.id, { hex: from }), battle: { attacker: foe.id, defender: his.id, hex, seed: 1 } };
  const units = [foe.units.map(u => ({ left: u.men, killed: 0, fled: 0 })), his.units.map(u => ({ left: 0, killed: u.men, fled: 0 }))];
  const r = api.apply(met, { kind: 'battle', winner: 0, units } as unknown as CampaignOrder);
  if (!r.ok) throw new Error(r.reason);
  return { s: r.state, told: r.events.map(e => e.text), id: his.id };
}
const inside = (s: CampaignState, name: string) => Object.entries(s.garrisons!).flatMap(([id, us]) => us.filter(u => u.name === name).map(u => ({ place: id, men: u.men })));

describe('the heirs in person', () => {
  it('lead their main armies in the civil war, each once, and the army is called after them', () => {
    for (const heir of HEIRS) {
      const s = story(heir);
      for (const h of HEIRS) { expect(main(s, h).name).toBe(`army of General ${HEIR_NAMES[h]}`); expect(s.armies.flatMap(a => a.units).filter(u => u.name === `General ${HEIR_NAMES[h]}`)).toHaveLength(1); }
    }
  });
  it('lead the main army of an undivided Aquilar when the player has picked one, and nobody else has an heir', () => {
    const s = api.newGame({ seed: 3, faction: 'valley', heir: 'livara' });
    expect(main(s, 'valley').name).toBe('army of General Livara'); expect(main(s, 'basin').name).toBe('Tallas army of General Theron');
    expect(main(api.newGame({ seed: 3, faction: 'basin' }), 'valley').name).toBe('Aquilar army of General Aurelio');
  });
  it('get away to a city of their own when the army is lost, and he is told where', () => {
    const { s, told, id } = lost(story('tavian'), 'tavian', 'southland');
    expect(s.armies.some(a => a.id === id)).toBe(false);
    expect(inside(s, 'General Tavian')).toEqual([{ place: 'capital:yuba', men: HEIR_GUARD }]);
    expect(told).toContain('General Tavian gets away.'); expect(told).toContain('General Tavian is in Yuba with what is left of the guard.'); expect(told.join()).not.toContain('dead');
    const next = api.apply(s, { kind: 'endTurn' }); expect(next.ok && inside(next.state, 'General Tavian')).toHaveLength(1);
  });
  it('get away from the player too, and he is not told where to', () => {
    const { s, told } = lost(story('tavian'), 'livara', 'tavian');
    expect(inside(s, 'General Livara')).toHaveLength(1); expect(told).toContain('General Livara gets away.'); expect(told.join()).not.toMatch(/General Livara is in/);
  });
  it('are alone in that: any other general dies', () => {
    const { s, told } = lost(story('tavian'), 'southland', 'tavian');
    expect(inside(s, 'General Bahram')).toEqual([]); expect(told.join()).not.toContain('gets away');
  });
  it('change nothing in a save from before, whose main army has a general of another name', () => {
    const s = story('tavian'), a = main(s, 'tavian'), old = put(s, a.id, { units: a.units.map(u => (u.name === 'General Tavian' ? { ...u, name: 'General Aurelio' } : u)) });
    const { s: after, told } = lost(old, 'tavian', 'southland');
    expect(inside(after, 'General Tavian')).toEqual([]); expect(told.join()).not.toContain('gets away');
  });
});
