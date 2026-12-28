// Metal in a treaty, and trade between two who are at war (#378): who promises what, what breaking it costs, and how thin trade runs.
import { describe, expect, it } from 'vitest';
import { createCampaign } from '../../src/campaign';
import { caravansOf, offers, promised, sells, smuggled, smugglersIn } from '../../src/campaign/caravans';
import { stanceOf } from '../../src/campaign/peace';
import { SMUGGLERS } from '../../src/campaign/rules';
import type { CampaignState, Relation, Term } from '../../src/shared/campaign';
import type { FactionCode } from '../../src/shared/hexmap';
import { land } from './tin';
import { Game, realWorld, reload } from './world';

const real = createCampaign(realWorld()), fresh = (faction: FactionCode = 'basin'): Game => new Game(real, real.newGame({ seed: 7, faction, peace: true, ...(faction === 'valley' && { heir: 'livara' as const }) }));
const rel = (s: CampaignState, a: FactionCode, b: FactionCode, r: Relation): CampaignState => ({ ...s, relations: { ...s.relations, [a < b ? `${a}|${b}` : `${b}|${a}`]: r } });
const war = (s: CampaignState, a: FactionCode, b: FactionCode): CampaignState => rel(s, a, b, { stance: 'war', since: s.turn });
const seat = (f: FactionCode) => land.places.find(p => p.seat && p.home === f)!;
/** An envoy of the player in their seat makes this offer. */
const offer = (g: Game, f: FactionCode, terms: readonly Term[]): string => {
  const id = g.s.nextId;
  g.s = { ...g.s, nextId: id + 1, envoys: [{ id, faction: g.s.player, name: 'envoy', hex: seat(f).hex, goal: seat(f).id, to: f, way: [] }] };
  const r = g.api.apply(g.s, { kind: 'offer', envoy: id, terms });
  if (!r.ok) return r.reason;
  g.s = r.state;
  return r.events.find(e => e.kind === 'treaty')!.text;
};
/** What lies in the stores without any bronze, so that whoever needs it sends for metal. */
const noBronze = (s: CampaignState) => Object.fromEntries(Object.entries(s.economy!.stores ?? {}).map(([k, { bronze: _, ...v }]) => [k, v] as const).filter(([, v]) => Object.keys(v).length));
const metal = (by: FactionCode, not?: FactionCode, turns = 8): Term => ({ t: 'metal', by, turns, ...(not && { not }) });
const truce: Term = { t: 'truce', turns: 8 };

describe('metal in a treaty', () => {
  it('opens what they closed because he holds a place of theirs', () => {
    const g = fresh(), town = land.places.find(p => p.kind === 'town' && p.home === 'southland')!;
    g.s = { ...g.s, towns: { ...g.s.towns, [town.key]: 'basin' } };
    expect(sells(land, g.s, 'southland', 'basin')).toBe(false);
    g.s = { ...g.s, pacts: [{ by: 'southland', to: 'basin', metal: true, until: g.s.turn + 1 }] };
    expect(sells(land, g.s, 'southland', 'basin')).toBe(true);
    expect(sells(land, { ...g.s, turn: g.s.turn + 2 }, 'southland', 'basin')).toBe(false); // it has run out
  });
  it('is written down when both agree, read in the window, and comes through a save', () => {
    const g = fresh();
    expect(offer(g, 'southland', [truce, metal('southland')])).toBe('Almadena agrees. A truce of 8 turns and they sell you metal for 8 turns.');
    expect(promised(g.s, 'southland', 'basin')).toMatchObject({ until: g.s.turn + 7 });
    const now = g.api.diplomacy!.relations(reload(g.s)).find(r => r.faction === 'southland')!;
    expect(now.pacts).toEqual([{ mine: false, turns: 8, words: 'They sell you metal' }]);
    expect(offer(g, 'southland', [metal('southland')])).toBe('Almadena promised to sell you metal for longer than that already.');
  });
  it('sells them metal again when he had stopped, and they pay for that', () => {
    const g = fresh('southland');
    g.do({ kind: 'trade', to: 'basin', open: false });
    expect(sells(land, g.s, 'southland', 'basin')).toBe(false);
    expect(offer(g, 'basin', [metal('southland'), { t: 'coin', by: 'basin', coin: 300 }])).toContain('Tallas agrees.');
    expect(sells(land, g.s, 'southland', 'basin')).toBe(true);
    expect(g.api.trade!.partners(g.s).find(p => p.faction === 'basin')!.word).toBe('You promised Tallas to sell them metal, for 8 more turns.');
  });
  it('keeps metal from a third, but not between those who live by it', () => {
    const g = fresh('cascadia');
    g.s = war(g.s, 'valley', 'southland');
    expect(offer(g, 'southland', [truce, metal('southland', 'basin'), { t: 'coin', by: 'cascadia', coin: 300 }])).toContain('They live by their trade with Tallas.');
    expect(offer(g, 'southland', [truce, metal('southland', 'valley')])).toContain('Almadena agrees.');
    expect([sells(land, g.s, 'southland', 'valley'), sells(land, g.s, 'southland', 'basin')]).toEqual([false, true]);
  });
  it('is his word: he may go back on it, and everybody remembers', () => {
    const g = fresh('southland');
    expect(offer(g, 'basin', [truce, metal('southland')])).toContain('Tallas agrees.');
    g.do({ kind: 'trade', to: 'basin', open: false });
    expect(g.events.map(e => e.text)).toContain('You break your word to Tallas: you promised to sell them metal. That treaty is over.');
    expect(g.s.broken).toEqual([{ by: 'southland', to: 'basin', turn: g.s.turn }]);
    expect([g.s.pacts, sells(land, g.s, 'southland', 'basin')]).toEqual([undefined, false]);
    g.do({ kind: 'endTurn' });
    expect(stanceOf(g.s, 'southland', 'basin')).not.toBe('truce');
  });
  it('to a third is broken by selling to it all the same', () => {
    const g = fresh('southland');
    g.s = { ...g.s, pacts: [{ by: 'southland', to: 'cascadia', metal: true, not: 'valley', until: 9 }] };
    expect(g.api.trade!.partners(g.s).find(p => p.faction === 'valley')).toMatchObject({ sells: false, word: 'You promised Morivik to sell Aquilar no metal, for 9 more turns.' });
    g.do({ kind: 'trade', to: 'valley', open: true });
    expect([sells(land, g.s, 'southland', 'valley'), g.s.broken?.length]).toEqual([true, 1]);
  });
  it('is refused when it says nothing or two things at once', () => {
    const g = fresh();
    expect(offer(g, 'cascadia', [metal('basin', undefined, 2)])).toBe('Metal is for 4 to 20 turns.');
    expect(offer(g, 'cascadia', [metal('basin', 'cascadia')])).toBe('Pick one of the other factions.');
    expect(offer(g, 'cascadia', [metal('basin'), metal('basin')])).toBe('The same thing is in this offer twice.');
    g.s = { ...g.s, pacts: [{ by: 'basin', to: 'valley', metal: true, not: 'cascadia', until: 9 }] };
    expect(offer(g, 'cascadia', [metal('basin')])).toBe('You promised somebody else to sell Morivik none.');
  });
  it('that they sell is no delivery: he reads before he pays, and while it lasts, why none comes', () => {
    const g = fresh('southland'), view = () => g.api.diplomacy!.relations(g.s).find(r => r.faction === 'valley')!, sold = () => view().metal!.find(m => !m.mine && !m.not)!.note;
    expect(sold()).toBeUndefined(); // nobody is there to ask for it
    const envoy = { id: g.s.nextId, faction: 'southland' as const, name: 'envoy', hex: seat('valley').hex, goal: seat('valley').id, to: 'valley' as const, way: [] };
    g.s = { ...g.s, nextId: g.s.nextId + 1, envoys: [envoy] };
    expect(sold()).toBe('Aquilar sells to you already. A promise only keeps it from stopping. No load would come now. Your cities buy where it costs least, and that is copper from Morivik now, not from Aquilar.');
    expect(view().metal!.filter(m => m.note)).toHaveLength(1);
    const buys = (open: boolean): CampaignState => ({ ...g.s, economy: { ...g.s.economy!, shut: open ? {} : { southland: ['southland'] } } }), s0 = g.s;
    g.s = buys(false); expect(sold()).toContain('You have told your cities to buy no metal.'); g.s = s0;
    g.s = { ...g.s, pacts: [{ by: 'valley', to: 'southland', metal: true, until: g.s.turn + 7 }] };
    let quiet = 0, came = 0;
    for (let i = 0; i < 7; i++) {
      const { note } = view().pacts!.find(p => p.words === 'They sell you metal')!, had = new Set(caravansOf(g.s).map(c => c.id)), was = caravansOf(g.s).some(c => c.from === 'valley' && c.to === 'southland');
      g.do({ kind: 'endTurn' }); if (g.s.battle) g.do(g.api.settling!(g.s)!.order);
      const sent = caravansOf(g.s).some(c => !had.has(c.id) && c.from === 'valley' && c.to === 'southland');
      if (note) { quiet++; expect(sent).toBe(false); } else { came++; expect(sent || was).toBe(true); }
      if (!view().pacts) break;
    }
    expect(quiet).toBeGreaterThan(0); expect(quiet + came).toBeGreaterThan(3);
  });
  it('has no such words when their load does set out', () => {
    const g = fresh('basin'), envoy = { id: g.s.nextId, faction: 'basin' as const, name: 'envoy', hex: seat('southland').hex, goal: seat('southland').id, to: 'southland' as const, way: [] };
    g.s = { ...g.s, nextId: g.s.nextId + 1, envoys: [envoy], economy: { ...g.s.economy!, stores: noBronze(g.s), treasury: { ...g.s.economy!.treasury, basin: { coin: 9000, grain: 5000 } } } };
    expect(g.api.diplomacy!.relations(g.s).find(r => r.faction === 'southland')!.metal![0]!.note).toBe('Almadena sells to you already. A promise only keeps it from stopping.');
    g.s = { ...g.s, pacts: [{ by: 'southland', to: 'basin', metal: true, until: g.s.turn + 7 }] };
    expect(g.api.diplomacy!.relations(g.s).find(r => r.faction === 'southland')!.pacts![0]!.note).toBeUndefined();
  });
  it('ends with a war between the two, and says so when its time is over', () => {
    const g = fresh();
    g.s = { ...g.s, pacts: [{ by: 'southland', to: 'basin', metal: true, until: g.s.turn }] };
    g.do({ kind: 'endTurn' });
    expect(g.events.map(e => e.text)).toContain('The promise of Almadena to sell you metal is over.');
    g.s = { ...g.s, pacts: [{ by: 'southland', to: 'basin', metal: true, until: 20 }] };
    g.do({ kind: 'declare', on: 'southland' }); g.do({ kind: 'endTurn' });
    expect(g.s.pacts).toBeUndefined();
  });
});

describe('trade in a war', () => {
  const pair = { from: 'southland', to: 'basin' } as const;
  it('goes every fifth turn only, with a small load, at one and a half times the price', () => {
    const g = fresh(), peace = offers(land, g.s, 'basin', 'tin', SMUGGLERS.load).find(d => d.from === 'southland')!;
    const at = (turn: number) => offers(land, war({ ...g.s, turn }, 'southland', 'basin'), 'basin', 'tin', 4).find(d => d.from === 'southland');
    const all = Array.from({ length: 20 }, (_, i) => at(i + 1)), goes = all.filter(d => d !== undefined);
    expect(goes).toHaveLength(20 / SMUGGLERS.turns); // five years, and every season once
    expect(goes.every(d => d.batches === SMUGGLERS.load)).toBe(true);
    expect(offers(land, war(g.s, 'southland', 'basin'), 'basin', 'tin', 4, true).find(d => d.from === 'southland')!.price).toBe(Math.ceil((peace.price * SMUGGLERS.price) / 100));
    expect(peace.batches).toBe(SMUGGLERS.load); // the same load, so that the prices can be compared
  });
  it('is as ever between two at peace, inside a faction, and in a campaign from before treaties', () => {
    const g = fresh(), { relations: _, ...old } = war(g.s, 'southland', 'basin');
    expect([smuggled(g.s, pair), smuggled(war(g.s, 'southland', 'basin'), pair), smuggled(war(g.s, 'southland', 'basin'), { from: 'basin', to: 'basin' }), smuggled(old as CampaignState, pair)]).toEqual([false, true, false, false]);
  });
  it('is told as what it is: smugglers buy, and smugglers bring', () => {
    for (const [me, set, there] of [['southland', /^Tallas buys \d+ tin in \w+ through smugglers\. They set out for /, /^Tallas has its \d+ tin from the smugglers, and pays \d+ coin\.$/], ['basin', /^Smugglers with \d+ tin set out from .* for \w+\. They cost \d+ coin\./, /^Smugglers bring \d+ tin to \w+\.$/]] as const) {
      const g = fresh(me), said: string[] = [];
      for (let i = 0; i < 14; i++) {
        g.s = war({ ...g.s, armies: g.s.armies.filter(a => a.faction === me), economy: { ...g.s.economy!, stores: noBronze(g.s), treasury: { ...g.s.economy!.treasury, basin: { coin: 9000, grain: 5000 } } } }, 'southland', 'basin');
        g.do({ kind: 'endTurn' }); said.push(...g.events.filter(e => e.kind === 'caravan').map(e => e.text)); if (g.s.battle) g.do(g.api.settling!(g.s)!.order);
      }
      expect(said.some(t => set.test(t)), said.join(' | ')).toBe(true); expect(said.some(t => there.test(t)), said.join(' | ')).toBe(true);
    }
  });
  it('tells him when they go, and why nothing comes before that', () => {
    const g = fresh();
    for (let turn = 1; turn <= 5; turn++) {
      const s = war({ ...g.s, turn }, 'southland', 'basin'), wait = smugglersIn(s, pair), p = g.api.trade!.partners(s).find(x => x.faction === 'southland')!;
      expect(p.smugglers).toBe(wait);
      expect(p.prices.tin).toBeGreaterThan(0); // he can read the price in any turn
    }
    expect(g.api.trade!.partners(g.s).every(p => p.smugglers === undefined)).toBe(true);
  });
  it('is said in the metals window, and so is a promise', () => {
    const g = fresh(), gap = (s: CampaignState) => g.api.trade!.chain!(s).gaps.map(x => `${x.text} ${x.mend ?? ''}`).join(' | ');
    expect(gap(war(g.s, 'southland', 'basin'))).toContain('All your tin comes from Almadena, and only by smugglers while you are at war. Make a truce, and the caravans come again.');
    expect(gap({ ...g.s, pacts: [{ by: 'southland', to: 'basin', metal: true, until: g.s.turn + 7 }] })).toContain('Almadena promised it to you for 8 more turns.');
  });
  it('brings about a third of the metal over six years', () => {
    const metalOf = (at: boolean): number => {
      let s = fresh().s, all = 0; const seen = new Set<number>();
      for (let i = 0; i < 24; i++) {
        // Bronze is used up every turn here, so that he wants a load in each.
        s = { ...s, armies: s.armies.filter(a => a.faction === 'basin'), economy: { ...s.economy!, stores: Object.fromEntries(Object.entries(s.economy!.stores ?? {}).map(([k, v]) => [k, { ...v, bronze: 0 }])), treasury: { ...s.economy!.treasury, basin: { coin: 9000, grain: 5000 } } } };
        if (at) s = war(s, 'southland', 'basin');
        const r = real.apply(s, { kind: 'endTurn' }); if (!r.ok) throw new Error(r.reason);
        s = { ...r.state, battle: undefined };
        for (const c of caravansOf(s)) if (c.from === 'southland' && c.to === 'basin' && !seen.has(c.id)) { seen.add(c.id); for (const n of Object.values(c.load)) all += n; }
      }
      return all;
    };
    const peace = metalOf(false), thin = metalOf(true);
    expect(peace).toBeGreaterThan(20);
    expect(thin / peace).toBeGreaterThan(0.2); expect(thin / peace).toBeLessThan(0.45);
  }, 30_000);
});
