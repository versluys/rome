// New generals, and men sent out of a city under a captain (Eric, Dec 24).
import { describe, expect, it } from 'vitest';
import { createCampaign } from '../../src/campaign';
import { generalsOf } from '../../src/campaign/generals';
import { readLand } from '../../src/campaign/land';
import { GENERALS_MOST, GENERAL_TURNS } from '../../src/campaign/rules';
import { FACTIONS, type CampaignState } from '../../src/shared/campaign';
import { Game, realWorld, reload } from './world';

const world = realWorld(), api = createCampaign(world), land = readLand(world);
const start = (seed = 1): Game => new Game(api, api.newGame({ seed, faction: 'southland' }));
const SEAT = land.posts.southland[0]!;
/** Far from anybody, and well fed, so that only the calendar counts. */
const quiet = (s: CampaignState): CampaignState => ({ ...s, armies: s.armies.filter(a => a.faction === 'southland'), economy: { ...s.economy!, treasury: { valley: { coin: 0, grain: 5000 }, basin: { coin: 0, grain: 5000 }, southland: { coin: 0, grain: 5000 }, cascadia: { coin: 0, grain: 5000 } } } });

describe('new generals', () => {
  it('come of age at the seat every one to two years, for everybody, until there are enough', () => {
    const g = start(), came: number[] = [];
    for (let i = 0; i < 30; i++) {
      g.s = quiet(g.s);
      g.do({ kind: 'endTurn' });
      const said = g.events.find(e => e.kind === 'general');
      if (said) { came.push(g.s.turn); expect(said.place).toBe(SEAT.id); expect(said.text).toContain(SEAT.name); }
      for (const f of FACTIONS) expect(generalsOf(land, g.s, f)).toBeLessThanOrEqual(GENERALS_MOST);
    }
    expect(generalsOf(land, g.s, 'southland')).toBe(GENERALS_MOST);
    const gaps = came.map((t, i) => t - (came[i - 1] ?? 2));
    for (const n of gaps) { expect(n).toBeGreaterThanOrEqual(GENERAL_TURNS[0]); expect(n).toBeLessThanOrEqual(GENERAL_TURNS[1]); }
  });
  it('come again after the last one has died, and a loaded save knows the date', () => {
    const g = start();
    g.s = { ...quiet(g.s), armies: [] };
    let turns = 0;
    while (!generalsOf(land, g.s, 'southland')) { g.s = { ...reload(quiet(g.s)), armies: [] }; g.do({ kind: 'endTurn' }); expect(++turns).toBeLessThanOrEqual(GENERAL_TURNS[1] + 1); }
  });
});

describe('men sent out of a city', () => {
  it('march at once when they are rested, under a captain who stays with the army', () => {
    const g = start(), us = api.places(g.s).get(SEAT.id)!.garrison!.units!.slice(0, 2).map(u => u.id);
    g.do({ kind: 'muster', place: SEAT.id, units: us });
    const a = g.s.armies.find(x => x.units.some(u => u.id === us[0]))!, captain = api.leader(a);
    expect(a.left).toBe(land.full);
    expect(captain).toMatch(/^Captain /);
    g.do({ kind: 'endTurn' });
    expect(api.leader(g.s.armies.find(x => x.id === a.id)!)).toBe(captain);
    expect(api.leader(g.army('southland'))).toBe('General');
    const led = g.s.armies.filter(x => x.faction === 'southland').map(x => api.leader(x));
    expect(new Set(led).size).toBe(led.length); // everybody has a captain of his own
    // When it joins the army with the general, the captain steps back.
    g.do({ kind: 'join', army: a.id, into: g.army('southland').id });
    expect(g.army('southland').captain).toBeUndefined();
  });
  it('wait for the next turn when they went in this turn', () => {
    const g = start(), main = g.army('southland'), u = main.units[1]!;
    expect(main.hex).toBe(SEAT.hex);
    g.do({ kind: 'garrison', army: main.id, units: [u.id] });
    g.do({ kind: 'muster', place: SEAT.id, units: [u.id] });
    expect(g.s.armies.find(x => x.units.some(y => y.id === u.id))!.left).toBe(0);
  });
});
