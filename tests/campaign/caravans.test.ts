// Caravans on a made-up road (#257): how they travel, who takes one, what an escort does, and what the player is told.
import { describe, expect, it, vi } from 'vitest';
import { withBronze, withLances } from './bronze';
vi.mock('../../src/data/units', async orig => withBronze(await orig()));
vi.mock('../../src/campaign/rules', async orig => withLances(await orig()));
import { createCampaign } from '../../src/campaign';
import { BATCH, BATCH_COIN, FREIGHT_PER_COIN, LOAD, METAL_RESERVE } from '../../src/campaign/rules';
import type { CampaignState, CampaignWorld, Economy } from '../../src/shared/campaign';
import type { FactionCode } from '../../src/shared/hexmap';
import { armyOf, fed, Game, mainOnly, put, row, small } from './world';

const END = 40, FREIGHT = 52;
/** A road from Almadena's tin at 0,0 to Tallas's copper at 40,0, all through Almadena's land. Others have a hex far away. */
const world = (): CampaignWorld => {
  const w = small({ hexes: [...row(END + 1), ...row(END + 1, 1), ...row(END + 1, 2), '0,30', '40,30'], seats: { southland: '0,0', basin: `${END},0`, valley: '0,30', cascadia: '40,30' } }) as unknown as Record<string, any>;
  w.movement.meta.supply = { land: FREIGHT };
  w.roads.roads = [{ id: 'r', surface: 'dirt', hexes: row(END + 1) }];
  w.resources.ores = [{ id: 'sn', ore: 'tin', size: 'major', name: 'Tin Hill', hex: '0,0' }, { id: 'cu', ore: 'copper', size: 'major', name: 'Copper Hill', hex: `${END},0` }];
  for (const r of w.resources.regions) r.ores = r.id === 'r-southland' ? ['sn'] : r.id === 'r-basin' ? ['cu'] : [];
  return w as unknown as CampaignWorld;
};
const api = createCampaign(world());
const eco = (s: CampaignState, c: Partial<Economy>): CampaignState => ({ ...s, economy: { ...s.economy!, ...c } });
/** Turn 2 is a summer: a step on the road costs 0.6 and an army walks 4, so a caravan makes 6 hexes a turn. */
const game = (faction: FactionCode): Game => {
  let s: CampaignState = { ...mainOnly(api.newGame({ seed: 5, faction, ...(faction === 'valley' && { heir: 'tavian' as const }) })), turn: 2, generals: { valley: 999, basin: 999, southland: 999, cascadia: 999 } };
  s = eco(fed(s), { treasury: Object.fromEntries(Object.entries(fed(s).economy!.treasury).map(([f, t]) => [f, { ...t, coin: 3000 }])) as unknown as Economy['treasury'], stores: { 'capital:r-southland': { tin: 20 }, 'capital:r-basin': { copper: 30 } } });
  return new Game(api, s);
};
const on = (g: Game) => g.s.economy!.caravans ?? [], coin = (g: Game, f: FactionCode) => g.s.economy!.treasury[f].coin, tin = (g: Game, id: string) => g.s.economy!.stores?.[id]?.tin ?? 0;
const said = (g: Game) => g.events.filter(e => e.kind === 'caravan').map(e => e.text);
const end = { kind: 'endTurn' } as const;
/** Only Tallas's caravans, not what Almadena sends for. */
const noCopper = (g: Game): Game => { g.s = eco(g.s, { shut: { basin: ['southland'], ...(g.s.economy!.shut) } }); return g; };

describe('a caravan', () => {
  it('sets out when Tallas is short of bronze, costs its metal and its freight, and walks the road hex by hex', () => {
    const g = noCopper(game('basin')), before = coin(g, 'basin'), price = LOAD[1] * BATCH_COIN + Math.ceil((LOAD[1] * BATCH.tin * END * 0.6 * FREIGHT) / FREIGHT_PER_COIN);
    expect(api.trade!.partners(g.s).find(p => p.faction === 'southland')).toEqual({ faction: 'southland', sells: false, buys: true, prices: { tin: price } });
    const lines = api.realm(g.s).coin, sum = lines.reduce((n, l) => n + l.amount, 0);
    expect(lines.find(l => l.label === 'Metal bought')!.amount).toBe(-price);
    g.do(end);
    expect(on(g)).toMatchObject([{ from: 'southland', to: 'basin', load: { tin: LOAD[1] }, hex: '0,0', paid: price }]);
    expect(said(g)).toEqual([`A caravan with 4 tin sets out from Seat southland for Seat basin. It costs ${price} coin.`]);
    expect(coin(g, 'basin')).toBe(before + sum);
    expect(api.trade!.caravans(g.s).get(on(g)[0]!.id)).toMatchObject({ mine: true, hex: '0,0', load: { tin: 4 }, turns: 7 });
    expect(api.city(g.s, 'capital:r-basin')!.stores).toContainEqual({ good: 'tin', now: 0, change: 0, coming: 4 });
    // Autumn: 0.65 a step, so 6 hexes again. Winter: 0.95, so 4.
    g.do(end); expect(on(g)[0]!.hex).toBe('6,0');
    g.do(end); expect(on(g)[0]!.hex).toBe('10,0');
    const id = on(g)[0]!.id, sold = coin(g, 'southland');
    for (let i = 0; i < 9 && on(g).some(c => c.id === id); i++) g.do(end);
    expect(said(g)).toContain('A caravan brings 4 tin to Seat basin.');
    expect(g.s.economy!.stores!['capital:r-basin']!.bronze).toBeGreaterThanOrEqual(LOAD[1] * BATCH.bronze);
    expect(coin(g, 'southland')).toBeGreaterThanOrEqual(sold + LOAD[1] * BATCH_COIN);
  });
  it('is dearer in winter, and nobody sends for one with his last coin', () => {
    const g = noCopper(game('basin')), price = (turn: number) => api.trade!.partners({ ...g.s, turn }).find(p => p.faction === 'southland')!.prices.tin!;
    expect(price(4)).toBeGreaterThan(price(2));
    g.s = eco(g.s, { treasury: { ...g.s.economy!.treasury, basin: { coin: METAL_RESERVE, grain: 100_000 } } });
    g.do(end);
    expect(on(g)).toEqual([]);
  });
});

describe('an army in the way', () => {
  /** A caravan at 12,0, on its way to 40,0, and an army of the player beside the road. */
  const scene = (faction: FactionCode, at: string): Game => {
    const g = noCopper(game(faction));
    g.do(end).do(end).do(end);
    g.s = { ...put(g.s, armyOf(g.s, faction).id, { hex: at }), turn: 2 };
    return g;
  };
  it('takes the caravan that comes into the ground it holds, and the load goes to its nearest city', () => {
    const g = scene('valley', '14,1'), at = on(g)[0]!, had = tin(g, 'capital:r-valley');
    expect(at.hex).toBe('10,0');
    expect(api.trade!.caravans(g.s).get(at.id)).toMatchObject({ mine: false, hex: '10,0' });
    g.do(end);
    expect(on(g).some(c => c.id === at.id)).toBe(false);
    expect(said(g)[0]).toBe(`The ${g.army('valley').name} takes a caravan of Tallas in the Seat southland region. Its 4 tin goes to Seat valley.`);
    expect(tin(g, 'capital:r-valley')).toBe(had + 4);
    expect(tin(g, 'capital:r-basin')).toBe(0);
  });
  it('lets it pass when it stands two hexes off, or when an escort holds the same ground', () => {
    const off = scene('valley', '14,2'), id = on(off)[0]!.id;
    off.do(end);
    expect(on(off).find(c => c.id === id)!.hex).toBe('16,0');
    // The foe at 14,1 holds 14,0 and 15,0. An army of Almadena at 16,0 holds only 15,0, so 14,0 is still his. One at 14,0 covers both.
    const by = (hex: string): boolean => { const g = scene('valley', '14,1'); g.s = put(g.s, armyOf(g.s, 'southland').id, { hex }); g.do(end); return on(g).some(c => c.id === id); };
    expect(by('16,0')).toBe(false);
    expect(by('14,0')).toBe(true);
  });
  it('is gone round by the next one, and with no other road none sets out', () => {
    const g = noCopper(game('valley'));
    g.s = put(g.s, armyOf(g.s, 'valley').id, { hex: '14,1' });
    g.do(end);
    expect(on(g)).toEqual([]);
  });
  it('never takes metal its own faction buys or sells', () => {
    const g = scene('southland', '14,1'), id = on(g)[0]!.id;
    g.do(end);
    expect(on(g).some(c => c.id === id)).toBe(true);
  });
  it('that the player does not see gives itself away only when it takes his caravan, and then not by name', () => {
    const g = scene('basin', `${END},0`), foe = armyOf(g.s, 'cascadia'), hidden = put(g.s, foe.id, { hex: '14,1' }), id = on(g)[0]!.id;
    const all = (s: CampaignState) => [api.trade!.partners(s), api.trade!.roads(s), [...api.trade!.caravans(s)], api.realm(s), api.city(s, 'capital:r-basin'), [...api.sight(s)]];
    expect(api.sight(hidden).has(foe.id)).toBe(false);
    expect(all(hidden)).toEqual(all(g.s));
    const r = new Game(api, hidden).do(end);
    expect(on(r).some(c => c.id === id)).toBe(false);
    expect(said(r)[0]).toBe('The caravan with 4 tin for Seat basin is taken in the Seat southland region.');
  });
});

describe('caravans of others', () => {
  it('two states that differ only in one he cannot see give the same answers, and nothing is said of it', () => {
    const g = noCopper(game('cascadia')).do(end), without = { ...eco(g.s, { caravans: [] }) };
    delete (without.economy as { caravans?: unknown }).caravans;
    expect(on(g)).toHaveLength(1);
    expect(api.trade!.caravans(g.s).size).toBe(0);
    for (const ask of [api.trade!.partners, api.trade!.roads, api.realm] as ((s: CampaignState) => unknown)[]) expect(ask(g.s)).toEqual(ask(without));
    expect(api.apply(g.s, end)).toMatchObject({ ok: true, events: (api.apply(without, end) as { events: unknown }).events });
    expect(said(g)).toEqual([]);
  });
  it('are seen as armies are: the load only from close by', () => {
    const g = noCopper(game('valley')).do(end).do(end), see = (hex: string) => api.trade!.caravans(put(g.s, armyOf(g.s, 'valley').id, { hex })).get(on(g)[0]!.id);
    expect(see('8,1')).toMatchObject({ load: { tin: 4 }, mine: false }); expect(see('8,1')).not.toHaveProperty('way');
    expect(see('14,1')).not.toHaveProperty('load');
    expect(see('30,1')).toBeUndefined();
  });
});

describe('whom he sells to', () => {
  it('is an order, caravans on the road go on, and Tallas gets no more', () => {
    const g = noCopper(game('southland')).do(end), id = on(g)[0]!.id;
    expect(g.no({ kind: 'trade', to: 'basin', open: true })).toBe('You sell to Tallas already.');
    g.do({ kind: 'trade', to: 'basin', open: false });
    expect(api.trade!.partners(g.s).find(p => p.faction === 'basin')!.sells).toBe(false);
    for (let i = 0; i < 12; i++) { g.do(end); expect(on(g).every(c => c.id === id)).toBe(true); }
    expect(on(g)).toEqual([]);
    g.do({ kind: 'trade', to: 'basin', open: true });
    expect(api.trade!.partners(g.s).find(p => p.faction === 'basin')!.sells).toBe(true);
  });
  it('he can stop buying, and start again', () => {
    const g = noCopper(game('basin'));
    expect(g.no({ kind: 'trade', to: 'basin', open: true })).toBe('Your cities buy metal already.');
    g.do({ kind: 'trade', to: 'basin', open: false });
    expect(api.trade!.buying(g.s)).toBe(false);
    expect(api.realm(g.s).coin.find(l => l.label === 'Metal bought')).toBeUndefined();
    g.do(end); expect(on(g)).toEqual([]);
    g.do({ kind: 'trade', to: 'basin', open: true }).do(end);
    expect(api.trade!.buying(g.s)).toBe(true); expect(on(g)).toHaveLength(1);
  });
  it('he is told why no caravan will set out, and a road is in use only while somebody buys', () => {
    const g = noCopper(game('basin')), t = api.trade!, live = () => t.roads(g.s).some(r => r.used), start = g.s;
    expect(t.idle(g.s)).toBeUndefined(); expect(live()).toBe(true);
    g.do({ kind: 'trade', to: 'basin', open: false });
    expect(t.idle(g.s)).toBe('You have told your cities to buy none.'); expect(live()).toBe(false);
    g.s = eco(start, { treasury: { ...start.economy!.treasury, basin: { coin: METAL_RESERVE, grain: 900 } } });
    expect(t.idle(g.s)).toMatch(/^The next load costs \d+ coin\. Your cities send for it once that leaves 300 in your treasury\.$/);
    g.do(end); expect(on(g)).toEqual([]);
    g.s = eco(start, { stores: { ...start.economy!.stores, 'capital:r-basin': { bronze: 40 } } });
    expect(t.idle(g.s)).toBe('Your cities have bronze enough.');
    expect(t.idle(game('valley').s)).toBeUndefined();
  });
  it('a steward sells nothing to a player who holds a place that was his', () => {
    const g = game('basin');
    expect(api.trade!.partners({ ...g.s, regions: { ...g.s.regions, 'r-southland': 'basin' } }).find(p => p.faction === 'southland')).toMatchObject({ buys: false, why: 'Almadena sells you nothing.' });
  });
});

it('when its road is closed for good a caravan turns back, and the buyer has his coin again', () => {
  const g = noCopper(game('basin')).do(end).do(end), c = on(g)[0]!, has = tin(g, 'capital:r-southland');
  g.s = { ...g.s, regions: { ...g.s.regions, 'r-basin': 'valley' } };
  const before = coin(g, 'basin');
  g.do(end);
  expect(on(g)).toEqual([]);
  expect(said(g)[0]).toBe(`The caravan with 4 tin finds no open road in the Seat southland region and turns back. You have your ${c.paid} coin again.`);
  expect(coin(g, 'basin')).toBeGreaterThanOrEqual(before + c.paid!);
  expect(tin(g, 'capital:r-southland')).toBeGreaterThan(has);
});
