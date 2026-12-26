// The supply chain of the realm at a glance (#359): what it counts, the gaps it names and whether they are true, that what it
// advises can be done and closes the gap, and that it gives away nothing the fog hides. On the real map.
import { describe, expect, it } from 'vitest';
import { createCampaign } from '../../src/campaign';
import { isGeneral } from '../../src/campaign/armies';
import { levelOf } from '../../src/campaign/built';
import { readLand, type Place } from '../../src/campaign/land';
import { mined, pitsOf, storeOf } from '../../src/campaign/metal';
import { holderOf } from '../../src/campaign/places';
import { START_MINED } from '../../src/campaign/rules';
import { FACTIONS, type Built, type CampaignState, type CampaignUnit, type Economy, type Goods, type SupplyGap, type SupplyView } from '../../src/shared/campaign';
import type { FactionCode } from '../../src/shared/hexmap';
import { Game, put, realWorld, reload, warlike } from './world';

warlike('never');
const world = realWorld(), api = createCampaign(world), land = readLand(world), end = { kind: 'endTurn' } as const, places = land.places;
const start = (faction: FactionCode, seed = 1): CampaignState => api.newGame({ seed, faction, ...(faction === 'valley' && { heir: 'tavian' as const }) });
const eco = (s: CampaignState, e: Partial<Economy>): CampaignState => ({ ...s, economy: { ...s.economy!, ...e } });
const rich = (s: CampaignState, coin = 9000): CampaignState => eco(s, { treasury: { ...s.economy!.treasury, [s.player]: { coin, grain: 900 } } });
const named = (name: string): Place => places.find(p => p.name === name)!, region = (s: CampaignState, name: string, f: FactionCode): CampaignState => ({ ...s, regions: { ...s.regions, [named(name).region]: f } });
const chain = (s: CampaignState): SupplyView => api.trade!.chain!(s), says = (s: CampaignState): string[] => chain(s).gaps.map(g => `${g.text} ${g.mend}`);
const built = (s: CampaignState, b: Record<string, Built>): CampaignState => eco(s, { built: { ...s.economy!.built, ...b } }), stores = (s: CampaignState, b: Record<string, Goods>): CampaignState => eco(s, { stores: { ...s.economy!.stores, ...b } });
const mine = (s: CampaignState): Place[] => places.filter(p => holderOf(s, p) === s.player);
/** Does what a gap advises, as far as it is an order. */
function follow(g: Game, gap: SupplyGap): boolean {
  const b = /^(?:Build a|Raise the) (foundry|forge) in .* for (\d+) coin\.$/.exec(gap.mend), arms = /^Give (\d+) (arms|armor) to the (.*) for (\d+) coin\.$/.exec(gap.mend), had = g.s.economy!.treasury[g.s.player].coin;
  if (b) g.do({ kind: 'erect', place: gap.place!, building: b[1] as 'forge' });
  else if (arms) { const p = land.placeById.get(gap.place!)!, u = [...(g.s.garrisons?.[p.id] ?? []), ...g.s.armies.filter(a => a.faction === g.s.player && a.hex === p.hex).flatMap(a => a.units)].find(x => x.name === arms[3] && !x.kit?.[gap.good as 'arms'])!; g.do({ kind: 'equip', place: p.id, units: [u.id], kit: { [gap.good]: true } }); }
  else return false;
  expect(had - g.s.economy!.treasury[g.s.player].coin).toBe(Number(b ? b[2] : arms![4]));
  return true;
}
/** What has to be true of every chain. */
function check(s: CampaignState, v: SupplyView): void {
  expect(v.gaps.length).toBeLessThanOrEqual(6);
  for (const g of v.gaps) { for (const t of [g.text, g.mend]) expect(t).toMatch(/^[A-Z0-9][^\u2014]*\.$/); expect(`${g.text} ${g.mend}`).not.toMatch(/undefined|NaN|\b0 /); if (g.place) expect(land.placeById.has(g.place)).toBe(true); }
  expect(new Set(v.gaps.map(g => g.text)).size).toBe(v.gaps.length);
  expect(v.goods.map(g => g.good)).toEqual(['copper', 'tin', 'iron', 'bronze', 'arms', 'armor']);
  for (const g of v.goods) {
    expect(g.now).toBe(mine(s).reduce((n, p) => n + (storeOf(s, p.id)[g.good] ?? 0), 0));
    if (g.good !== 'bronze' && g.good !== 'arms' && g.good !== 'armor') expect(g.mined).toBe(mine(s).reduce((n, p) => n + mined(land, s, p, g.good as 'iron'), 0));
    expect(g.lasts).toBe(g.used ? Math.floor(g.now / g.used) : undefined);
  }
  for (const w of v.works) expect(levelOf(s, land.placeById.get(w.place)!, w.building)).toBe(w.level);
  const units = [...s.armies.filter(a => a.faction === s.player).flatMap(a => a.units), ...mine(s).flatMap(p => s.garrisons?.[p.id] ?? [])].filter(u => !isGeneral(u));
  expect(v.men).toEqual({ units: units.length, arms: units.filter(u => u.kit?.arms).length, armor: units.filter(u => u.kit?.armor).length });
}

describe('the first turn', () => {
  it('tells each faction what matters to its army, and nothing else', () => {
    expect(says(start('valley'))).toEqual(['You dig 6 iron a turn and have no forge to make arms of it. Build a forge in Gabriel for 400 coin.']);
    expect(says(start('cascadia'))).toEqual(['You dig 2 iron a turn and have no forge to make arms of it. Build a forge in Adriatica for 400 coin.']);
    expect(says(start('southland'))).toEqual(['You dig 16 iron a turn, and your forge works up only 6. Raise the forge in Coronado to level 2 for 600 coin.']);
    expect(says(start('basin'))).toEqual([
      'You dig 14 iron a turn and have no forge to make arms of it. Build a forge in Payette for 400 coin.',
      "All your tin comes from Almadena, by the Mojave road or the Owens road. Take none of Almadena's places, or it sells you nothing more.",
    ]);
    for (const f of FACTIONS) check(start(f), chain(start(f)));
  });
  it('counts what the mines and smiths will do, as the end of the turn does it', () => {
    const s = start('southland'), v = chain(s), iron = v.goods[2]!;
    expect(iron).toMatchObject({ good: 'iron', now: 16 * START_MINED, mined: 16, used: 6 });
    expect(v.goods[4]).toMatchObject({ good: 'arms', now: 0, made: 6 });
    const g = new Game(api, s).do(end), after = chain(g.s);
    expect(after.goods[2]!.now).toBe(iron.now + iron.mined - iron.used);
    expect(after.goods[4]!.now).toBe(6);
  });
});

describe('the gaps', () => {
  it('Aquilar is told of tin only once it wants armor', () => {
    const s = start('valley'), G = named('Gabriel').id;
    expect(chain(built(s, { [G]: { barracks: 2, forge: 1 } })).gaps.filter(g => g.good === 'tin' || g.good === 'bronze')).toEqual([]);
    const armor = chain(built(s, { [G]: { barracks: 2, forge: 2 } })).gaps;
    expect(armor.find(g => g.kind === 'works')).toMatchObject({ good: 'bronze', text: 'You have no foundry to make bronze for your armor.' });
    expect(armor.find(g => g.good === 'tin')).toMatchObject({ kind: 'thread' });
  });
  it('one road cut leaves a thread, and both cut leave no tin: what it says to take opens the road', () => {
    let s = region(start('basin'), 'Vegas', 'valley');
    expect(says(s)).toContain('All your tin comes by the Owens road, and the Mojave road is cut. Take Vegas from Aquilar to open the Mojave road.');
    expect(chain(s).gaps.find(g => g.good === 'tin')).toMatchObject({ kind: 'thread', place: named('Vegas').id });
    s = region(s, 'Inyo', 'valley');
    const shut = chain(s).gaps[0]!;
    expect(shut).toMatchObject({ kind: 'source', good: 'tin', text: 'You mine no tin, and every road for it is cut.' });
    const p = land.placeById.get(shut.place!)!;
    expect(shut.mend).toBe(`Take ${p.name} from Aquilar to open ${p.name === 'Vegas' ? 'the Mojave road' : 'the Owens road'}.`);
    expect(chain({ ...s, regions: { ...s.regions, [p.region]: 'basin' } }).gaps.filter(g => g.kind === 'source')).toEqual([]);
  });
  it('names the order that shuts him out, and a seller he has robbed', () => {
    const s = start('basin'), no = api.apply(s, { kind: 'trade', to: 'basin', open: false });
    expect(no.ok && says(no.state)[0]).toBe('You mine no tin, and your cities buy none. Let your cities buy metal again.');
    const text = chain(region(s, 'Mojave', 'basin')).gaps[0]!;
    expect(text.text).toBe('You mine no tin, and Almadena sells you none while you hold Mojave.');
  });
  it('a foundry no caravan can reach is a gap, and the way by sea has its own name', () => {
    const at = (name: string): CampaignState => { const A = named('Adriatica').id; return built(start('cascadia'), named(name).id === A ? { [A]: { forge: 2, foundry: 1 } } : { [A]: { forge: 2 }, [named(name).id]: { foundry: 1 } }); }, bad = chain(at('Skarvik')).gaps.find(g => g.good === 'tin')!;
    expect(bad).toMatchObject({ kind: 'works', text: 'No caravan with tin can reach your foundry in Skarvik.', mend: 'Build a foundry in Adriatica for 300 coin.' });
    expect(chain(at('Adriatica')).gaps.find(g => g.good === 'tin')!.text).toMatch(/^All your tin comes from Almadena, by the sea way between .* and Adriatica\.$/);
  });
  it('all iron from one mine is a thread when nobody sells any', () => {
    const s = eco(built(start('cascadia'), { [named('Adriatica').id]: { forge: 1 } }), { shut: Object.fromEntries(FACTIONS.map(f => [f, ['cascadia' as const]])) });
    const g = chain(s).gaps.find(x => x.good === 'iron')!;
    expect(g).toMatchObject({ kind: 'thread', text: 'All your iron comes from one mine in Multnomah, 2 a turn.', place: named('Multnomah').id });
  });
  it('a forge that waits for coin stands still, and one whose iron is on the way does not', () => {
    const A = named('Adriatica').id, poor = eco(built(start('cascadia'), { [A]: { forge: 1 } }), { stores: { [named('Eagle').id]: { iron: 40 } }, treasury: { ...start('cascadia').economy!.treasury, cascadia: { coin: 310, grain: 900 } } }), dry = region(poor, 'Multnomah', 'valley');
    const g = chain(dry).gaps.find(x => x.kind === 'idle')!;
    expect(g.text).toBe('The forge in Adriatica stands still for want of metal, and you have 310 coin.');
    expect(g.mend).toMatch(/^Save up: the next load costs \d+ coin, and your cities leave 300 in the treasury\.$/);
    const on = new Game(api, rich(dry)).do(end);
    expect(chain(on.s).goods[2]!.coming).toBeGreaterThan(0);
    expect(chain(on.s).gaps.filter(x => x.kind === 'idle')).toEqual([]);
  });
  it('men in the field are sent to the nearest city with arms for them', () => {
    const s0 = start('valley'), G = named('Gabriel'), a = s0.armies.find(x => x.faction === 'valley')!, field = [...land.regionOf].find(([h, r]) => r === G.region && !land.placeAt.has(h) && !land.noGround(h) && !s0.armies.some(x => x.hex === h))![0];
    const s = stores(built({ ...put(s0, a.id, { hex: field }), garrisons: {}, armies: put(s0, a.id, { hex: field }).armies.filter(x => x.id === a.id || x.faction !== 'valley') }, { [G.id]: { forge: 1 } }), { [G.id]: { arms: 12 } }), n = a.units.filter(u => !isGeneral(u)).length;
    expect(chain(s).gaps.find(g => g.kind === 'men')).toMatchObject({ text: `12 arms lie ready, and ${n} units of the ${a.name} have none.`, mend: expect.stringMatching(/^March it to .* and arm it there\.$/), hex: field });
  });
  it('whoever does what it says for ten years has a chain that works, and it stays true all the way', () => {
    for (const f of FACTIONS) {
      const g = new Game(api, start(f)); let done = 0;
      for (let t = 0; t < 40; t++) {
        const v = chain(g.s); check(g.s, v);
        for (let i = 0; i < 12; i++) { const next = chain(g.s).gaps.find(x => x.kind === 'works' || x.kind === 'men'); if (!next || !follow(g, next)) break; done++; expect(chain(g.s).gaps.some(x => x.text === next.text && x.mend === next.mend)).toBe(false); }
        if (t % 8 === 7) expect(chain(reload(g.s))).toEqual(chain(g.s));
        g.do(end);
        while (g.s.battle) g.do(api.settling!(g.s)!.order);
      }
      const v = chain(g.s); check(g.s, v);
      expect(done, f).toBeGreaterThan(1);
      expect(v.men.arms + v.works.length, f).toBeGreaterThan(0);
    }
  }, 120_000);
});

describe('the fog', () => {
  it('nothing in it changes with what others have built, stored, armed or hidden', () => {
    for (const f of FACTIONS) {
      const s = start(f), theirs = places.filter(p => holderOf(s, p) !== f), seen = api.sight(s), lift = (us: readonly CampaignUnit[]): CampaignUnit[] => us.map(u => ({ ...u, kit: { arms: true as const } }));
      const other = {
        ...stores(built(s, Object.fromEntries(theirs.map(p => [p.id, { forge: 2, foundry: 2 }]))), Object.fromEntries(theirs.map(p => [p.id, { iron: 1, arms: 39 }]))),
        armies: s.armies.map(a => (a.faction === f || seen.has(a.id) ? a : { ...a, units: lift(a.units) })), garrisons: Object.fromEntries(Object.entries(s.garrisons!).map(([id, us]) => [id, holderOf(s, land.placeById.get(id)!) === f ? us : lift(us)])),
      };
      expect(chain(other), f).toEqual(chain(s));
    }
  });
  it('mines of others show where he has seen the land, and nothing of what they give', () => {
    for (const f of FACTIONS) {
      const s = start(f), { known } = api.ground(s), v = chain(s);
      const others = v.mines.filter(m => m.by !== f);
      expect(v.mines.filter(m => m.by === f).map(m => m.site).sort()).toEqual(pitsOf(land).filter(m => m.capital.home === f).map(m => m.site.id).sort());
      for (const m of others) { expect(known.has(m.hex)).toBe(true); expect(m).not.toHaveProperty('to'); expect(m).not.toHaveProperty('gives'); }
      expect(others.length).toBe(pitsOf(land).filter(m => m.capital.home !== f && known.has(m.site.hex)).length);
      expect(others.length).toBeLessThan(pitsOf(land).filter(m => m.capital.home !== f).length);
    }
  });
});
