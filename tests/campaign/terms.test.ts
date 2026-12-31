// What is in a treaty besides a truce (#378): coin, passage for ships, the price they name, and envoys who come to the player.
import type { SideId } from '../../src/shared/campaign';
import { describe, expect, it } from 'vitest';
import { createCampaign } from '../../src/campaign';
import { nearWin } from '../../src/campaign/aims';
import { stanceOf } from '../../src/campaign/peace';
import { TREATY, WIN } from '../../src/campaign/rules';
import { offerWords } from '../../src/campaign/terms';
import { mayEnter, mayPass } from '../../src/campaign/water';
import { FACTIONS, type CampaignState, type Envoy, type Relation, type Term } from '../../src/shared/campaign';
import type { FactionCode } from '../../src/shared/hexmap';
import { land } from './tin';
import { fed, Game, realWorld, reload, warlike } from './world';

const real = createCampaign(realWorld()), COLUMBIA = 'columbia-mouth', mouth = land.water.passages.find(p => p.port.id === COLUMBIA)!;
const fresh = (faction: FactionCode = 'basin'): Game => new Game(real, real.newGame({ seed: 7, faction, peace: true, ...(faction === 'valley' && { heir: 'livara' as const }) }));
const rel = (s: CampaignState, a: SideId, b: SideId, r: Relation): CampaignState => ({ ...s, relations: { ...s.relations, [a < b ? `${a}|${b}` : `${b}|${a}`]: r } });
const rich = (s: CampaignState, f: SideId, coin: number): CampaignState => ({ ...s, economy: { ...s.economy!, treasury: { ...s.economy!.treasury, [f]: { ...s.economy!.treasury[f], coin } } } });
const coin = (g: Game, f: SideId): number => g.s.economy!.treasury[f]!.coin;
const seat = (f: SideId) => land.places.find(p => p.seat && p.home === f)!;
const told = (g: Game) => g.events.filter(e => e.kind === 'treaty');
const view = (g: Game, f: SideId) => g.api.diplomacy!.relations(g.s).find(r => r.faction === f)!;
/** An envoy of the player who stands in the seat of that faction. */
const there = (g: Game, f: SideId): number => { const id = g.s.nextId; g.s = { ...g.s, nextId: id + 1, envoys: [...(g.s.envoys ?? []), { id, faction: g.s.player, name: `envoy to ${f}`, hex: seat(f).hex, goal: seat(f).id, to: f, way: [] }] }; return id; };
/** One of theirs who waits in the player's seat with these terms. */
const comes = (g: Game, f: SideId, brings: readonly Term[]): number => { const id = g.s.nextId, at = seat(g.s.player), e: Envoy = { id, faction: f, name: 'envoy', hex: at.hex, goal: at.id, to: g.s.player, way: [], brings, there: g.s.turn }; g.s = { ...g.s, nextId: id + 1, envoys: [...(g.s.envoys ?? []), e] }; return id; };
const pass = (turns = 8): Term => ({ t: 'passage', by: 'cascadia', harbor: COLUMBIA, turns });

describe('coin in an offer', () => {
  it('paid at once changes hands with the yes', () => {
    const g = fresh();
    g.s = rich(g.s, 'basin', 5000);
    const was = coin(g, 'cascadia');
    g.do({ kind: 'offer', envoy: there(g, 'cascadia'), terms: [{ t: 'truce', turns: 8 }, { t: 'coin', by: 'basin', coin: 700 }] });
    expect(told(g)[0]).toMatchObject({ treaty: 'yes', text: 'Morivik agrees. A truce of 8 turns and you pay 700 coin.' });
    expect([coin(g, 'basin'), coin(g, 'cascadia') - was, stanceOf(g.s, 'basin', 'cascadia')]).toEqual([4300, 700, 'truce']);
  });
  it('for so many turns is paid at the end of each, stands in the accounts, and then stops', () => {
    warlike('never');
    const run = (terms: readonly Term[]): number[] => { const g = fresh(); g.s = rich(g.s, 'basin', 6000); if (terms.length) g.do({ kind: 'offer', envoy: there(g, 'cascadia'), terms }); const all: number[] = []; for (let i = 0; i < 6; i++) { all.push(real.realm!(g.s).coin.find(x => x.label === 'Treaties')?.amount ?? 0); g.do({ kind: 'endTurn' }); } return all; };
    expect(run([{ t: 'truce', turns: 8 }, { t: 'coin', by: 'basin', coin: 100, turns: 4 }])).toEqual([-100, -100, -100, -100, 0, 0]);
    warlike('middle');
  });
  it('he does not have cannot be offered, and coin goes one way', () => {
    const g = fresh(), id = there(g, 'cascadia');
    expect(g.no({ kind: 'offer', envoy: id, terms: [{ t: 'coin', by: 'basin', coin: 99999 }] })).toBe('You do not have 99,999 coin.');
    expect(g.no({ kind: 'offer', envoy: id, terms: [{ t: 'coin', by: 'basin', coin: 10 }, { t: 'coin', by: 'cascadia', coin: 10 }] })).toBe('Coin goes one way only.');
    expect(g.no({ kind: 'offer', envoy: id, terms: [{ t: 'coin', by: 'basin', coin: -5 }] })).toBe('Say how much coin.');
  });
  it('that is not paid breaks his word and ends the truce', () => {
    const g = fresh();
    g.s = rich({ ...rel(g.s, 'basin', 'cascadia', { stance: 'truce', since: 1, until: 9 }), pacts: [{ by: 'basin', to: 'cascadia', coin: 90000, until: 6 }] }, 'basin', 100);
    g.do({ kind: 'endTurn' });
    expect(told(g).map(e => e.treaty)).toContain('unpaid');
    expect(g.s.broken).toEqual([{ by: 'basin', to: 'cascadia', turn: 1 }]);
    expect([g.s.pacts, stanceOf(g.s, 'basin', 'cascadia')]).toEqual([undefined, 'peace']);
  });
  it('does not buy everything: not a truce from those who fear he wins', () => {
    const g = fresh();
    let n = Object.values(g.s.regions).filter(f => f === 'basin').length;
    g.s = rich({ ...g.s, regions: Object.fromEntries(Object.entries(g.s.regions).map(([r, f]) => [r, f === 'southland' && n < WIN.regions - TREATY.near ? (n++, 'basin' as const) : f])) }, 'basin', 90000);
    expect(nearWin(land, g.s)).toBe(true);
    const id = there(g, 'cascadia');
    g.do({ kind: 'offer', envoy: id, terms: [{ t: 'truce', turns: 8 }, { t: 'coin', by: 'basin', coin: 80000 }] });
    expect(told(g)[0]!.text).toBe('Morivik refuses. You are close to winning.');
    expect(g.s.envoys![0]!.home).toBe(true); // no price is named
  });
});

describe('passage at a mouth', () => {
  it('has a price: they name it, and he can take it', () => {
    const g = fresh();
    g.s = rich(g.s, 'basin', 9000);
    expect(view(g, 'cascadia').mouths).toEqual([{ harbor: COLUMBIA, name: 'the mouth of the Columbia', mine: false }]);
    expect(view(g, 'southland').mouths).toBeUndefined();
    const id = there(g, 'cascadia');
    g.do({ kind: 'offer', envoy: id, terms: [pass()] });
    expect(told(g)[0]!.text).toMatch(/^Morivik refuses\. They do not like to open the mouth of the Columbia\. They would agree to this: Your ships may pass the mouth of the Columbia for 8 turns and you pay [\d,]+ coin\.$/);
    const { asks } = g.api.diplomacy!.envoys(g.s).get(id)!, price = (asks!.terms.find(x => x.t === 'coin') as Extract<Term, { t: 'coin' }>).coin;
    expect(price).toBeGreaterThan(1000);
    g.do({ kind: 'offer', envoy: id, terms: asks!.terms });
    expect(told(g)[0]!.treaty).toBe('yes');
    expect([coin(g, 'basin'), mayEnter(land.water, g.s, 'basin', mouth.hex), mayEnter(land.water, g.s, 'southland', mouth.hex)]).toEqual([9000 - price, true, false]);
    expect(view(g, 'cascadia').pacts).toEqual([{ mine: false, turns: 8, words: 'Your ships may pass the mouth of the Columbia' }]);
    expect(reload(g.s)).toEqual(g.s);
  });
  it('is refused for good the second time', () => {
    const g = fresh(), id = there(g, 'cascadia');
    g.do({ kind: 'offer', envoy: id, terms: [pass()] });
    g.do({ kind: 'offer', envoy: id, terms: [pass()] });
    expect([told(g)[0]!.treaty, g.s.envoys![0]!.home, g.s.envoys![0]!.asks]).toEqual(['no', true, undefined]);
  });
  it('runs out: those inside have some turns to leave, nobody new comes in', () => {
    const g = fresh(), out = land.water.steps.get(mouth.hex)!.find(x => !mouth.inside.has(x.to))!.to, inside = [...mouth.inside][0]!;
    g.s = { ...g.s, pacts: [{ by: 'cascadia', to: 'basin', harbor: COLUMBIA, until: g.s.turn }] };
    const at = (hex: string): boolean => mayPass(land.water, g.s, { faction: 'basin', hex }, mouth.hex);
    expect([at(inside), at(out)]).toEqual([true, true]);
    g.do({ kind: 'endTurn' });
    expect(told(g).find(e => e.treaty === 'over')!.text).toBe('Your ships may no longer pass the mouth of the Columbia. Those inside have 2 turns to leave.');
    expect([at(inside), at(out), view(g, 'cascadia').pacts]).toEqual([true, false, undefined]);
    for (let i = 0; i < TREATY.leave; i++) g.do({ kind: 'endTurn' });
    expect([at(inside), g.s.pacts]).toEqual([false, undefined]);
  });
  it('ends with a war, and with the mouth in other hands', () => {
    const began = (): Game => { const g = fresh(); g.s = { ...g.s, pacts: [{ by: 'cascadia', to: 'basin', harbor: COLUMBIA, until: 9 }] }; return g; }, war = began();
    war.do({ kind: 'declare', on: 'cascadia' });
    expect(told(war)[0]!.treaty).toBe('declared'); // it was their promise, not his
    war.do({ kind: 'endTurn' });
    expect(war.s.pacts).toBeUndefined();
    const lost = began();
    lost.s = { ...lost.s, towns: { ...lost.s.towns, ...(mouth.port.town && { [mouth.port.town.key]: 'southland' as const }) }, regions: { ...lost.s.regions, [mouth.port.region]: 'southland' } };
    expect(mayEnter(land.water, lost.s, 'basin', mouth.hex)).toBe(false);
    lost.do({ kind: 'endTurn' });
    expect(lost.s.pacts).toBeUndefined();
  });
  it('that he sold and then ends by a war is a broken word', () => {
    const g = fresh('cascadia');
    g.s = { ...g.s, pacts: [{ by: 'cascadia', to: 'basin', harbor: COLUMBIA, until: 9 }] };
    expect(view(g, 'basin').bound).toBe(true);
    g.do({ kind: 'declare', on: 'basin' });
    expect([told(g)[0]!.treaty, g.s.broken]).toEqual(['broken', [{ by: 'cascadia', to: 'basin', turn: 1 }]]);
    expect(told(g)[0]!.text).toContain('a treaty still held');
  });
  it('is not to be had in a war without a truce', () => {
    const g = fresh();
    g.s = rel({ ...g.s, turn: 12 }, 'basin', 'cascadia', { stance: 'war', since: 2 });
    expect(g.no({ kind: 'offer', envoy: there(g, 'cascadia'), terms: [pass()] })).toBe('You are at war. A truce has to be part of the offer.');
    expect(g.no({ kind: 'offer', envoy: there(g, 'southland'), terms: [{ t: 'passage', by: 'southland', harbor: COLUMBIA, turns: 8 }] })).toBe('Almadena does not hold the mouth of the Columbia.');
  });
});

describe('an envoy who comes to him', () => {
  it('waits for an answer, and yes makes the treaty', () => {
    const g = fresh('cascadia'), id = comes(g, 'basin', [{ t: 'passage', by: 'cascadia', harbor: COLUMBIA, turns: 8 }, { t: 'coin', by: 'basin', coin: 200, turns: 8 }]);
    expect(view(g, 'basin').brings).toMatchObject({ envoy: id, turns: TREATY.waits, may: true, words: ['For 8 turns: their ships may pass the mouth of the Columbia and they pay 200 coin a turn.'] });
    g.do({ kind: 'answer', envoy: id, yes: true });
    expect(mayEnter(land.water, g.s, 'basin', mouth.hex)).toBe(true);
    expect(real.realm!(g.s).coin.find(x => x.label === 'Treaties')?.amount).toBe(200);
    expect([g.s.envoys![0]!.home, g.s.envoys![0]!.brings, view(g, 'basin').brings]).toEqual([true, undefined, undefined]);
    expect(g.no({ kind: 'answer', envoy: id, yes: true })).toBe('That envoy is no longer here.');
  });
  it('goes home after no, or when nobody answers', () => {
    const no = fresh(), a = comes(no, 'cascadia', [{ t: 'truce', turns: 8 }]);
    no.do({ kind: 'answer', envoy: a, yes: false });
    expect([stanceOf(no.s, 'basin', 'cascadia'), no.s.envoys![0]!.home]).toEqual(['peace', true]);
    const g = fresh();
    comes(g, 'cascadia', [{ t: 'truce', turns: 8 }]);
    for (let i = 1; i <= TREATY.waits; i++) { expect(view(g, 'cascadia').brings!.turns).toBe(TREATY.waits - i + 1); g.do({ kind: 'endTurn' }); }
    expect(told(g).some(e => /leaves .* without an answer\.$/.test(e.text))).toBe(true);
    expect(g.s.envoys?.every(e => e.home) ?? true).toBe(true);
  });
  it('from Tallas offers coin for the Columbia before it goes to war for it, and drops the plan when he agrees', () => {
    let asked = 0;
    for (const seed of [1, 2, 3, 4, 5, 6]) {
      const g = new Game(real, real.newGame({ seed, faction: 'cascadia', peace: true }));
      for (let i = 0; i < 12 && !g.s.battle; i++) {
        g.s = fed(g.s); g.do({ kind: 'endTurn' });
        const b = view(g, 'basin').brings;
        if (g.s.battle || !b?.words.some(w => /may pass the mouth of the Columbia/.test(w))) continue;
        asked++;
        g.do({ kind: 'answer', envoy: b.envoy, yes: true });
        expect(mayEnter(land.water, g.s, 'basin', mouth.hex)).toBe(true);
        const aim = g.s.aims?.basin;
        expect(aim && (g.s.regions[land.placeById.get(aim.place)!.region] === 'cascadia')).toBeFalsy();
        break;
      }
    }
    expect(asked).toBeGreaterThan(1);
  });
  it('comes from those who are at war on another side or need something, and never when he is close to winning', () => {
    const seen: string[] = [];
    for (const [seed, faction] of [[1, 'cascadia'], [2, 'cascadia'], [3, 'basin'], [4, 'southland']] as const) {
      const g = new Game(real, real.newGame({ seed, faction, peace: true }));
      for (let i = 0; i < 24 && !g.s.battle; i++) {
        g.s = fed(g.s); g.do({ kind: 'endTurn' });
        for (const e of told(g)) if (e.treaty === 'offer') { seen.push(e.faction!); const r = view(g, e.faction!); expect(r.brings!.may).toBe(true); expect(r.war).toBeUndefined(); if (!g.s.battle) g.do({ kind: 'answer', envoy: r.brings!.envoy, yes: true }); }
      }
      expect(reload(g.s)).toEqual(g.s);
    }
    expect(seen.length).toBeGreaterThan(1);
  });
});

describe('when he is close to winning', () => {
  it('the others end their own wars', () => {
    const g = fresh();
    let n = Object.values(g.s.regions).filter(f => f === 'basin').length;
    g.s = rel(rel({ ...g.s, regions: Object.fromEntries(Object.entries(g.s.regions).map(([r, f]) => [r, f === 'southland' && n < WIN.regions - TREATY.near ? (n++, 'basin' as const) : f])) }, 'cascadia', 'valley', { stance: 'war', since: 1 }), 'basin', 'cascadia', { stance: 'war', since: 1 });
    g.do({ kind: 'endTurn' });
    expect(stanceOf(g.s, 'cascadia', 'valley')).toBe('truce');
    expect(told(g).some(e => e.text.endsWith('make a truce, to stop you from winning.'))).toBe(true);
    expect(FACTIONS.filter(f => g.s.envoys?.some(e => e.faction === f && e.brings))).toEqual([]);
  });
  it('say how long a treaty runs once, not for each part of it (#427)', () => {
    const s = createCampaign(realWorld()).newGame({ seed: 1, faction: 'basin' }), say = (...terms: Term[]) => offerWords(land, s, terms), truce: Term = { t: 'truce', turns: 12 }, metal: Term = { t: 'metal', by: 'southland', turns: 12 }, coin = { t: 'coin', by: 'basin', coin: 100 } as const;
    expect(say(truce, { ...coin, turns: 12 }, metal)).toBe('For 12 turns: a truce, you pay 100 coin a turn and they sell you metal.');
    expect(say(truce, metal, coin)).toBe('For 12 turns: a truce and they sell you metal. You pay 100 coin at once.');
    expect(say(truce)).toBe('A truce of 12 turns.'); expect(say(truce, coin)).toBe('A truce of 12 turns and you pay 100 coin.');
    expect(say(truce, { ...coin, turns: 8 })).toBe('A truce of 12 turns and you pay 100 coin a turn, for 8 turns.'); // two lengths, as an offer in an old save can have
  });
});
