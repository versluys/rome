// How a campaign ends (#344): winning by regions or by the goal, losing, and a faction that is eliminated.
import type { SideId } from '../../src/shared/campaign';
import { describe, expect, it } from 'vitest';
import { createCampaign } from '../../src/campaign';
import { goalOf } from '../../src/campaign/aims';
import { seatOf } from '../../src/campaign/sides';
import { isGeneral } from '../../src/campaign/armies';
import { isOut } from '../../src/campaign/ending';
import { garrisonOf, holderOf } from '../../src/campaign/places';
import { WIN } from '../../src/campaign/rules';
import { FACTIONS, type CampaignEvent, type CampaignState } from '../../src/shared/campaign';
import type { FactionCode } from '../../src/shared/hexmap';
import { land } from './tin';
import { realWorld, reload } from './world';

const api = createCampaign(realWorld());
const fresh = (faction: FactionCode): CampaignState => api.newGame({ seed: 7, faction, ...(faction === 'valley' && { heir: 'livara' as const }) });
const seat = (f: SideId) => seatOf(land, fresh('basin'), f)!;
/** The faction holds exactly `n` regions, its own first. What is over goes to `to`. */
function holding(s: CampaignState, f: SideId, n: number, to: SideId): CampaignState {
  const ids = Object.keys(s.regions).sort((a, b) => Number(s.regions[b] === f) - Number(s.regions[a] === f) || (a < b ? -1 : 1)), own = [seat(f).key, ...ids.filter(r => r !== seat(f).key)], keep = FACTIONS.filter(x => x !== f).map(x => seat(x).key);
  const mine = new Set(own.filter(r => !keep.includes(r)).slice(0, n));
  return { ...s, regions: Object.fromEntries(Object.entries(s.regions).map(([r, x]) => [r, mine.has(r) ? f : x === f ? to : x])) };
}
const give = (s: CampaignState, region: string, f: SideId): CampaignState => ({ ...s, regions: { ...s.regions, [region]: f } });
const noGenerals = (s: CampaignState, f: SideId): CampaignState => ({ ...s, armies: s.armies.map(a => (a.faction === f ? { ...a, units: a.units.filter(u => !isGeneral(u)) } : a)).filter(a => a.units.length) });
const noArmies = (s: CampaignState, f: SideId): CampaignState => ({ ...s, armies: s.armies.filter(a => a.faction !== f) });
/** An order that changes nothing of this. */
function look(s: CampaignState): { s: CampaignState; events: readonly CampaignEvent[]; ends: (string | undefined)[] } {
  const r = api.apply(s, { kind: 'tax', level: s.economy!.taxes[s.player] === 'low' ? 'normal' : 'low' });
  if (!r.ok) throw new Error(r.reason);
  return { s: r.state, events: r.events, ends: r.events.filter(e => e.kind === 'end').map(e => e.end) };
}
/** A state in which `f` is out already. */
const without = (s: CampaignState, f: SideId, by: SideId): CampaignState => look(noGenerals(give(s, seat(f).key, by), f)).s;

describe('eliminating a faction', () => {
  it('takes its seat and every general in the field, not one of the two', () => {
    const s = fresh('valley'), seatOnly = look(give(s, seat('cascadia').key, 'valley')), generalsOnly = look(noGenerals(s, 'cascadia')), both = look(noGenerals(give(s, seat('cascadia').key, 'valley'), 'cascadia'));
    expect(isOut(seatOnly.s, 'cascadia')).toBe(false);
    expect(isOut(generalsOnly.s, 'cascadia')).toBe(false);
    expect(both.s.out).toEqual({ cascadia: 1 });
    expect(both.events.find(e => e.end === 'out')?.text).toMatch(/^Morivik is eliminated: .+ has fallen, and no general is left in the field\. \d+ cities still hold out alone\.$/);
  });
  it('counts a general at sea, and not one inside a city', () => {
    const s = give(fresh('valley'), seat('cascadia').key, 'valley'), led = s.armies.find(a => a.faction === 'cascadia' && a.units.some(isGeneral))!, bare = noGenerals(s, 'cascadia');
    const afloat: CampaignState = { ...bare, armies: bare.armies.filter(a => a.id !== led.id), fleets: [{ id: 9001, faction: 'cascadia', name: 'x', hex: land.water.ports[0]!.hex, left: 0, ships: [{ id: 9002, t: 'fin', name: 'y', hull: 3 }], army: led } as never] };
    expect(isOut(look(afloat).s, 'cascadia')).toBe(false);
    const home = land.places.find(p => p.kind === 'capital' && p.home === 'cascadia' && !p.seat)!, inside: CampaignState = { ...bare, garrisons: { ...bare.garrisons, [home.id]: [...garrisonOf(bare, home.id), led.units.find(isGeneral)!] } };
    expect(isOut(look(inside).s, 'cascadia')).toBe(true);
  });
  it('leaves its cities with their garrisons, and nothing that moves', () => {
    const before = noGenerals(give(fresh('valley'), seat('cascadia').key, 'valley'), 'cascadia'), s = look(before).s;
    expect(s.armies.some(a => a.faction === 'cascadia')).toBe(false);
    expect(s.aims?.cascadia).toBeUndefined();
    const home = (x: CampaignState) => land.places.filter(p => p.kind === 'capital' && holderOf(x, p) === 'cascadia');
    expect(home(s).length).toBe(home(before).length);
    for (const p of home(s)) expect(garrisonOf(s, p.id).length).toBeGreaterThanOrEqual(garrisonOf(before, p.id).length);
  });
  it('stays so: for years it sends nobody out, builds nothing, and gets no general', () => {
    let s = without(fresh('valley'), 'cascadia', 'valley');
    const coin = s.economy!.treasury.cascadia;
    for (let i = 0; i < 12 && !s.battle; i++) { const r = api.apply(s, { kind: 'endTurn' }); if (!r.ok) throw new Error(r.reason); s = r.state; }
    expect(s.turn).toBeGreaterThan(3);
    expect([...s.armies, ...(s.fleets ?? [])].some(x => x.faction === 'cascadia')).toBe(false);
    expect(s.economy!.treasury.cascadia).toEqual(coin);
    expect(s.economy!.caravans?.some(c => c.from === 'cascadia' || c.to === 'cascadia') ?? false).toBe(false);
  });
});

describe('winning', () => {
  it('takes enough regions, the seat and a faction that is out', () => {
    const s = without(fresh('valley'), 'cascadia', 'basin'), enough = holding(s, 'valley', WIN.regions, 'southland');
    expect(look(holding(s, 'valley', WIN.regions - 1, 'southland')).s.victory).toBeUndefined();
    expect(look(holding(fresh('valley'), 'valley', WIN.regions, 'southland')).s.victory).toBeUndefined();
    expect(look(give(enough, seat('valley').key, 'basin')).s.victory).toBeUndefined();
    const done = look(enough);
    expect(done.s.victory).toEqual({ how: 'regions', turn: 1 });
    expect(done.ends).toEqual(['won']);
  });
  it('is said once, and he may play on', () => {
    const won = look(holding(without(fresh('valley'), 'cascadia', 'basin'), 'valley', WIN.regions, 'southland')).s, on = api.apply(won, { kind: 'endTurn' });
    expect(on.ok && on.events.some(e => e.end === 'won')).toBe(false);
    expect(on.ok && on.state.victory).toEqual(won.victory);
    expect(api.summary(won).ended).toBe('won');
  });
  it('by the goal is for Tallas: the port, the seat and its regions, with nobody out', () => {
    const goal = goalOf(land, fresh('basin'), 'basin')!, port = (s: CampaignState, f: SideId): CampaignState => (goal.town ? { ...s, towns: { ...s.towns, [goal.town.key]: f } } : give(s, goal.region, f));
    const s = holding(fresh('basin'), 'basin', WIN.withGoal, 'southland');
    expect(look(port(s, 'cascadia')).s.victory).toBeUndefined();
    expect(look(port(holding(fresh('basin'), 'basin', WIN.withGoal - 1, 'southland'), 'basin')).s.victory).toBeUndefined();
    expect(look(give(port(s, 'basin'), seat('basin').key, 'valley')).s.victory).toBeUndefined();
    expect(look(port(s, 'basin')).s.victory).toEqual({ how: 'goal', turn: 1 });
    for (const f of FACTIONS) expect(!!api.standing!(fresh(f)).goal).toBe(f === 'basin');
  });
  it('for an heir is Gabriel, his seat and the land Aquilar had, and there is no other way (Eric, Jan 1)', () => {
    const s = api.newGame({ seed: 7, faction: 'valley', heir: 'tavian', story: true }), mine = Object.keys(s.regions).filter(r => s.regions[r] === 'tavian'), others = Object.keys(s.regions).filter(r => s.regions[r] !== 'tavian' && r !== 'gabriel');
    const own = (n: number, gabriel = true): CampaignState => { const all = new Set([...mine, ...(gabriel ? ['gabriel'] : []), ...others].slice(0, n)); return { ...s, regions: Object.fromEntries(Object.entries(s.regions).map(([r, f]) => [r, all.has(r) ? 'tavian' as const : f])) }; };
    expect(api.standing!(s).goal).toMatchObject({ name: 'Gabriel', holder: 'council', need: WIN.withGoal, only: true });
    expect(look(own(WIN.withGoal - 1)).s.victory).toBeUndefined();
    const won = look(own(WIN.withGoal)); expect(won.s.victory).toEqual({ how: 'goal', turn: 1 });
    expect(look(give(own(WIN.withGoal + 1), 'yuba', 'livara')).s.victory).toBeUndefined(); // without his seat
    expect(look({ ...own(WIN.regions + 3, false), out: { southland: 1 } }).s.victory).toBeUndefined(); // the old way, without Gabriel
    expect(look({ ...own(WIN.withGoal), yielded: { tavian: 'livara' } }).s.victory).toBeUndefined();
  });
  it('is not for the others', () => {
    const s = holding(without(fresh('valley'), 'cascadia', 'basin'), 'basin', 30, 'southland');
    expect(look(s).s.victory).toBeUndefined();
  });
});

describe('losing', () => {
  const bare = (s: CampaignState, f: SideId, to: SideId): CampaignState => ({ ...s, regions: Object.fromEntries(Object.entries(s.regions).map(([r, x]) => [r, x === f ? to : x])), towns: Object.fromEntries(Object.entries(s.towns).map(([t, x]) => [t, x === f ? to : x])) });
  it('takes no capital and no army. The seat alone does not do it', () => {
    const s = fresh('valley'), noSeat = look(give(s, seat('valley').key, 'basin'));
    expect(isOut(noSeat.s, 'valley')).toBe(false);
    expect(look(noArmies(s, 'valley')).ends).toEqual([]);
    expect(isOut(look(bare(s, 'valley', 'basin')).s, 'valley')).toBe(false);
    const lost = look(noArmies(bare(s, 'valley', 'basin'), 'valley'));
    expect(lost.ends).toEqual(['lost']);
    expect(lost.s.out).toEqual({ valley: 1 });
    expect(api.summary(lost.s).ended).toBe('lost');
    const more = api.apply(lost.s, { kind: 'endTurn' });
    expect(!more.ok && more.reason).toBe('This campaign is lost. Load an earlier save, or begin a new one.');
  });
  it('waits while his men stand in a town of his', () => {
    const s = noArmies(bare(fresh('valley'), 'valley', 'basin'), 'valley'), town = land.places.find(p => p.kind === 'town')!, men = fresh('valley').armies.find(a => a.faction === 'valley')!.units;
    expect(isOut(look({ ...s, towns: { ...s.towns, [town.key]: 'valley' }, garrisons: { ...s.garrisons, [town.id]: men } }).s, 'valley')).toBe(false);
  });
});

describe('what he is shown', () => {
  it('knows how near he is', () => {
    const s = fresh('basin'), x = api.standing!(s);
    expect(x.regions).toEqual({ now: Object.values(s.regions).filter(f => f === 'basin').length, need: 27, of: 54 });
    expect(x.goal?.need).toBe(14);
    expect(x.seat.holder).toBe('basin');
    expect(x.rivals.map(r => r.faction)).toEqual(FACTIONS.filter(f => f !== 'basin'));
    expect(api.standing!(without(s, 'cascadia', 'valley')).rivals.find(r => r.faction === 'cascadia')?.out).toBe(1);
  });
  it('is the same after a save, and an older save has none of it', () => {
    const s = without(fresh('valley'), 'cascadia', 'basin');
    expect(api.standing!(reload(s))).toEqual(api.standing!(s));
    expect(fresh('valley')).not.toHaveProperty('out');
    expect(fresh('valley')).not.toHaveProperty('victory');
  });
});
