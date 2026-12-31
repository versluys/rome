// Who owns something and which people it belongs to (#418). A campaign of the four plays as before, which tests/campaign/sides/same.ts
// checks turn by turn. Here: what a state says about its sides, and that the rules ask the side and never its people when they differ.
import { describe, expect, it } from 'vitest';
import { createCampaign } from '../../src/campaign';
import { readLand } from '../../src/campaign/land';
import { goalOf } from '../../src/campaign/aims';
import { holderOf } from '../../src/campaign/places';
import { trades } from '../../src/campaign/partners';
import { portStartedWith, purseOf, regionStartedWith, seatOf, startedWith, taxOf } from '../../src/campaign/sides';
import { FACTION_NAMES, FACTIONS, peopleOf, sidesOf, type CampaignState, type SideId } from '../../src/shared/campaign';
import { Game, realWorld, reload } from './world';

const api = createCampaign(realWorld()), land = readLand(realWorld()), ALL = Object.keys(FACTION_NAMES) as SideId[];
const four = (): CampaignState => api.newGame({ seed: 11, faction: 'basin', peace: true });
const HEIRS = ['tavian', 'livara', 'cassor'] as const, SIX: readonly SideId[] = ['basin', 'southland', 'cascadia', ...HEIRS];

/** Aquilar's land shared out by hand among the three heirs, a region each in turn. The real start comes with #419. */
function divided(): CampaignState {
  const s = four(), own = land.places.filter(p => p.kind === 'capital' && p.home === 'valley').map(p => p.region), to = new Map<string, SideId>(own.map((r, i) => [r, HEIRS[i % 3]!]));
  const side = (region: string, was: SideId): SideId => to.get(region) ?? was, at = (hex: string, was: SideId): SideId => (was === 'valley' ? to.get(land.regionOf.get(hex) ?? '') ?? 'tavian' : was);
  const regions = Object.fromEntries(Object.entries(s.regions).map(([r, f]) => [r, side(r, f)])), towns = Object.fromEntries(land.places.filter(p => p.kind === 'town').map(p => [p.key, side(p.region, s.towns[p.key]!)]));
  const { valley: coin, ...treasury } = s.economy!.treasury, { valley: tax, ...taxes } = s.economy!.taxes;
  const seats = Object.fromEntries(HEIRS.map((h, i) => [h, `capital:${own[i]!}`]));
  return {
    ...s, sides: SIX, regions, towns, began: regions, seats,
    armies: s.armies.map(a => ({ ...a, faction: at(a.hex, a.faction) })), ...(s.fleets && { fleets: s.fleets.map(f => ({ ...f, faction: f.faction === 'valley' ? 'tavian' : f.faction })) }),
    economy: { ...s.economy!, treasury: { ...treasury, ...Object.fromEntries(HEIRS.map(h => [h, coin])) }, taxes: { ...taxes, ...Object.fromEntries(HEIRS.map(h => [h, tax])) } },
  };
}

describe('a side and its people', () => {
  it('the heirs and the council are of Aquilar, and each of the four is its own people', () => {
    for (const f of FACTIONS) expect(peopleOf(f)).toBe(f);
    for (const f of [...HEIRS, 'council'] as const) expect(peopleOf(f)).toBe('valley');
    expect(ALL).toHaveLength(8);
  });
  it('no code of a side holds the mark that parts two of them in a key', () => { for (const f of ALL) expect(f).toMatch(/^[a-z]+$/); });
});

describe('a campaign that names no sides', () => {
  it('is one of the four, and nothing about sides is written into it', () => {
    const s = four();
    expect(sidesOf(s)).toBe(FACTIONS);
    for (const k of ['sides', 'began', 'seats']) expect(k in s).toBe(false);
    expect(Object.keys(s.economy!.treasury).sort()).toEqual([...FACTIONS].sort());
  });
  it('has the map say who held a place at the start, and where the seats are', () => {
    const s = four(), taken = { ...s, regions: Object.fromEntries(Object.keys(s.regions).map(r => [r, 'basin' as const])) };
    for (const p of land.places) expect(startedWith(taken, p)).toBe(p.home);
    for (const p of land.water.ports) expect(portStartedWith(taken, p)).toBe(p.home);
    for (const f of FACTIONS) expect(seatOf(land, s, f)).toBe(land.places.find(p => p.seat && p.home === f));
    for (const f of HEIRS) expect(seatOf(land, s, f)).toBeUndefined();
    expect(regionStartedWith(land, s, 'nowhere')).toBeUndefined();
  });
  it('reads a side that is not in it as one with nothing', () => { const s = four(); expect(purseOf(s, 'livara')).toEqual({ coin: 0, grain: 0 }); expect(taxOf(s, 'livara')).toBe('normal'); });
  it('tells the start page and the save a people, never a heir', () => { for (const player of ALL) expect(FACTIONS).toContain(api.summary({ ...four(), player }).faction); });
});

describe('a campaign with sides of its own', () => {
  it('says itself who held what at the start and where the seats are', () => {
    const s = divided(), mine = land.places.filter(p => p.home === 'valley' && p.kind === 'capital');
    expect(new Set(mine.map(p => startedWith(s, p)))).toEqual(new Set(HEIRS));
    for (const p of land.places) expect(startedWith(s, p)).toBe(s.began![p.region]);
    for (const h of HEIRS) expect(seatOf(land, s, h)!.id).toBe(s.seats![h]);
    expect(seatOf(land, s, 'basin')).toBe(seatOf(land, four(), 'basin'));
    // By the same rule as for Tallas, an heir whose land lies behind the harbor of another heir has that harbor as his goal.
    for (const h of HEIRS) { const goal = goalOf(land, s, h); if (goal) expect(portStartedWith(s, goal)).not.toBe(h); }
    expect(goalOf(land, s, 'basin')).toBe(goalOf(land, four(), 'basin'));
  });
  it('has metal partners of its own, whichever campaign was asked about first', () => {
    const s = divided(), old = four(), pairs = (x: CampaignState): string => ALL.flatMap(a => ALL.filter(b => a < b && trades(land, x, a, b)).map(b => `${a} ${b}`)).join(), was = pairs(old), now = pairs(s);
    expect(was).not.toMatch(/tavian|livara|cassor/); expect(now).not.toMatch(/valley/);
    expect([pairs(old), pairs(s), pairs(reload(s))]).toEqual([was, now, now]);
  });
  it('plays two years: every side keeps its own books, no two of a people share a name, and Aquilar itself owns nothing', () => {
    const g = new Game(api, divided());
    for (let n = 0; n < 8; n++) {
      for (let k = 0; g.s.battle && k < 20; k++) g.fight(k % 2 ? 0 : 1, k % 2 ? [0.8, 0.3] : [0.3, 0.8]);
      g.do({ kind: 'endTurn' });
      const s = g.s = reload(g.s);
      const owners = new Set([...Object.values(s.regions), ...Object.values(s.towns), ...s.armies.map(a => a.faction), ...(s.fleets ?? []).map(f => f.faction), ...Object.keys(s.economy!.treasury), ...Object.keys(s.generals ?? {})]);
      for (const f of owners) expect(SIX).toContain(f);
      const names = [...s.armies.flatMap(a => a.units), ...Object.values(s.garrisons ?? {}).flat()].filter(u => u.name.startsWith('General ')).map(u => u.name);
      expect(new Set(names).size).toBe(names.length);
      const captains = s.armies.flatMap(a => (a.captain ? [`${peopleOf(a.faction)} ${a.captain}`] : []));
      expect(new Set(captains).size).toBe(captains.length);
    }
    const { s } = g;
    expect(new Set(HEIRS.map(h => purseOf(s, h).coin)).size).toBeGreaterThan(1);
    expect([...api.places(s).values()].every(p => p.faction === holderOf(s, land.placeById.get(p.id)!))).toBe(true);
  });
});
