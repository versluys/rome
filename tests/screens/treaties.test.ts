// The window with the other factions (#378): what it says of each, and that every button gives the order it names.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createCampaign } from '../../src/campaign';
import { withRelation } from '../../src/campaign/peace';
import { pageNodes } from '../../src/screens/page';
import { EMPTY, running, stanceWords, termsOf, treatiesPage, type Draft } from '../../src/screens/treaties';
import { envoyWords } from '../../src/render/campaign/envoy-marks';
import type { CampaignEvent, CampaignState, HouseOrder, RelationView } from '../../src/shared/campaign';
import { realWorld } from '../campaign/world';
import { fakePage, whole } from './fake-page';

let undo: () => void;
beforeAll(() => { undo = fakePage(); });
afterAll(() => undo());

const api = createCampaign(realWorld()), d = api.diplomacy!;
function table(start: CampaignState) {
  let s = start, answer: CampaignEvent | null = null, wrong = '';
  const asked: string[] = [], given: HouseOrder[] = [], drafts = new Map<string, Draft>();
  const order = (o: HouseOrder): void => { given.push(o); const r = api.apply(s, o); if (r.ok) { s = r.state; wrong = ''; answer = r.events.find(e => e.treaty === 'yes' || e.treaty === 'no') ?? null; } else wrong = r.reason; };
  const draw = () => whole(pageNodes(treatiesPage({ player: s.player, book: { relations: () => d.relations(s), envoys: () => d.envoys(s), route: f => d.route(s, f), canOffer: (id, t) => d.canOffer(s, id, t) }, places: api.places(s), answer, wrong, order, draft: f => drafts.get(f) ?? EMPTY, change: (f, x) => { drafts.set(f, x); }, war: r => { asked.push(r.faction); }, show: () => undefined }), () => undefined));
  const text = () => draw().all().map(e => e.kids.filter(k => typeof k === 'string').join('')).filter(Boolean).join(' | ');
  return { given, asked, text, state: () => s, set: (x: CampaignState) => { s = x; }, press: (label: RegExp) => { const b = draw().all('button').find(x => label.test(x.textContent)); if (!b) throw new Error(`no button ${label}`); b.fire('click'); }, labels: () => draw().all('button').map(b => b.textContent) };
}
const fresh = (): CampaignState => api.newGame({ seed: 7, faction: 'basin', peace: true });

describe('the window with the other factions', () => {
  it('names all three, each at peace, with an envoy to send and a war to declare', () => {
    const t = table(fresh()), all = t.text();
    for (const f of ['Aquilar', 'Almadena', 'Morivik']) expect(all).toContain(f);
    expect(all).not.toContain('Tallas');
    expect(t.labels().filter(x => /^Send an envoy/.test(x))).toHaveLength(3);
    expect(t.labels().filter(x => x === 'Declare war')).toHaveLength(3);
    t.press(/^Declare war$/);
    expect([t.asked, t.given]).toEqual([['valley'], []]); // it asks first
  });
  it('says before he pays for their metal that they sell already, and why none comes while the promise lasts', () => {
    const t = table(api.newGame({ seed: 7, faction: 'southland', peace: true }));
    t.press(/^Send an envoy/);
    const e = t.state().envoys![0]!;
    t.set({ ...t.state(), envoys: [{ ...e, hex: api.places(t.state()).get(e.goal)!.hex, way: [] }] });
    expect(t.text()).not.toContain('sells to you already');
    t.press(/^Metal to you$/);
    expect(t.text()).toMatch(/Aquilar sells to you already\. A promise only keeps it from stopping\. No load would come now\./);
    t.set({ ...t.state(), pacts: [{ by: 'valley', to: 'southland', metal: true, until: t.state().turn + 7 }] });
    expect(t.text()).toMatch(/For 8 more turns \| They sell you metal/);
    expect(t.text()).toContain('No load is on the way. Your cities buy where it costs least');
  });
  it('leads from the envoy to the offer and the answer', () => {
    const t = table(fresh());
    t.press(/^Send an envoy/);
    const e = t.state().envoys![0]!;
    expect(t.text()).toMatch(/Your envoy is \d+ turns? from /);
    t.set({ ...t.state(), envoys: [{ ...e, hex: api.places(t.state()).get(e.goal)!.hex, way: [] }] });
    t.press(/^Make this offer$/); // a truce of 8 turns is what he finds there
    expect(t.text()).toContain('Aquilar agrees to a truce of 8 turns.');
    expect(t.text()).toContain('Truce, 8 turns left');
  });
  it('puts metal into an offer: what they sell him, and what they sell a third no longer', () => {
    const t = table(fresh()), d0 = t.state(), at = [...api.places(d0).values()].find(p => p.kind === 'capital' && p.faction === 'southland')!;
    t.set({ ...d0, nextId: d0.nextId + 1, envoys: [{ id: d0.nextId, faction: 'basin', name: 'envoy', hex: at.hex, goal: at.id, to: 'southland', way: [] }] });
    expect(t.labels().filter(x => /^(Metal|None) to /.test(x))).toEqual(['Metal to you', 'None to Aquilar', 'None to Morivik', 'Metal to them', 'None to Aquilar', 'None to Morivik']);
    t.press(/^Metal to you$/);
    expect(t.text()).not.toContain('holds for');
    t.press(/^Make this offer$/);
    expect(t.given.at(-1)).toMatchObject({ kind: 'offer', terms: [{ t: 'truce', turns: 8 }, { t: 'metal', by: 'southland', turns: 8 }] });
    expect(t.text()).toMatch(/Truce, 8 turns left.*They sell you metal/);
  });
  it('puts an offer together, names the price they ask, and takes it with one press', () => {
    const t = table(fresh()), d0 = t.state(), at = [...api.places(d0).values()].find(p => p.kind === 'capital' && p.faction === 'cascadia')!;
    t.set({ ...d0, nextId: d0.nextId + 1, economy: { ...d0.economy!, treasury: { ...d0.economy!.treasury, basin: { coin: 9000, grain: 500 } } }, envoys: [{ id: d0.nextId, faction: 'basin', name: 'envoy', hex: at.hex, goal: at.id, to: 'cascadia', way: [] }] });
    expect(t.labels()).toContain('Your ships through the mouth of the Columbia');
    t.press(/^Your ships through/); t.press(/^None$/);
    expect(t.labels()).not.toContain('250'); // no coin, no sums
    t.press(/^You pay$/); t.press(/^100$/); t.press(/^Make this offer$/);
    expect(t.given.at(-1)).toMatchObject({ kind: 'offer', terms: [{ t: 'passage', by: 'cascadia', turns: 8 }, { t: 'coin', by: 'basin', coin: 100 }] });
    expect(t.text()).toMatch(/Morivik refuses\..* They would agree to this:/);
    t.press(/^Agree to that$/);
    expect(t.text()).toMatch(/Morivik agrees\..*For 8 more turns \| Your ships may pass the mouth of the Columbia/);
  });
  it('shows what an envoy of theirs brings, and gives his answer', () => {
    const t = table(fresh()), s = t.state(), at = [...api.places(s).values()].find(p => p.kind === 'capital' && p.faction === 'basin')!;
    t.set({ ...s, nextId: s.nextId + 1, envoys: [{ id: s.nextId, faction: 'valley', name: 'envoy', hex: at.hex, goal: at.id, to: 'basin', way: [], there: s.turn, brings: [{ t: 'truce', turns: 8 }, { t: 'coin', by: 'valley', coin: 300 }] }] });
    expect(t.text()).toMatch(new RegExp(`Their envoy is in ${at.name} \\| A truce of 8 turns and they pay 300 coin\\. .*He waits 3 turns\\.`));
    expect([...d.envoys(t.state()).values()].map(e => envoyWords(e, () => at.name))).toEqual([`An envoy of Aquilar is in ${at.name} with an offer.`]);
    t.press(/^Agree$/);
    expect(t.text()).toMatch(/You agree with Aquilar\..*Truce, 8 turns left|Truce, 8 turns left.*You agree with Aquilar\./);
    expect(t.labels()).not.toContain('Agree');
  });
  it('puts intel into an offer', () => {
    const t = table(fresh()), d0 = t.state(), at = [...api.places(d0).values()].find(p => p.kind === 'capital' && p.faction === 'southland')!;
    t.set({ ...d0, nextId: d0.nextId + 1, envoys: [{ id: d0.nextId, faction: 'basin', name: 'envoy', hex: at.hex, goal: at.id, to: 'southland', way: [] }] });
    t.press(/^They share$/); t.press(/^Make this offer$/); expect(t.given.at(-1)).toMatchObject({ kind: 'offer', terms: [{ t: 'truce', turns: 8 }, { t: 'intel', by: 'southland', turns: 8 }] });
  });
  it('lets an heir ask a sibling for the throne, and then names the ally a city', () => {
    const t = table(api.newGame({ seed: 3, faction: 'valley', heir: 'tavian', story: true })), s = t.state(), at = [...api.places(s).values()].find(p => p.kind === 'capital' && p.faction === 'livara')!;
    t.set({ ...s, nextId: s.nextId + 1, armies: s.armies.filter(a => a.faction !== 'livara'), economy: { ...s.economy!, treasury: { ...s.economy!.treasury, tavian: { coin: 9000, grain: 500 } } }, envoys: [{ id: s.nextId, faction: 'tavian', name: 'envoy', hex: at.hex, goal: at.id, to: 'livara', way: [] }] });
    expect(t.labels()).toEqual(expect.arrayContaining(['Truce', 'They yield', 'You yield']));
    t.press(/^They yield$/); expect(t.labels()).not.toContain('Truce'); // allies need none
    t.press(/^Make this offer$/); expect(t.given.at(-1)).toMatchObject({ kind: 'offer', terms: [{ t: 'throne', by: 'livara' }] });
    expect(t.text()).toMatch(/Livara refuses\..*They would agree to this: They give up the throne and become your ally\. You pay [\d,]+ coin\./);
    t.press(/^Agree to that$/); expect(t.text()).toMatch(/Livara \| Ally/); expect(t.text()).toContain('Their armies cannot get to any city now.');
    t.set({ ...t.state(), armies: s.armies }); expect(t.text()).toMatch(/City to take \| Cassor \| .*Carmel.* \| Almadena \| .*They would break their word to Almadena\./); t.press(/^Carmel/); expect(t.given.at(-1)).toEqual({ kind: 'call', ally: 'livara', place: 'capital:carmel' });
    expect(t.text()).toContain('Their generals look at Carmel when the turn ends.'); t.press(/^Name no city$/); expect(t.state().called).toBeUndefined();
    expect(t.labels()).toContain('End the alliance'); expect(table(fresh()).labels()).not.toContain('They yield');
  });
  it('says what it costs an heir to have given up the throne', () => {
    const s = api.newGame({ seed: 3, faction: 'valley', heir: 'tavian', story: true }), t = table({ ...withRelation(s, 'tavian', 'livara', { stance: 'peace', since: 1 }), yielded: { tavian: 'livara' }, called: { tavian: { place: 'capital:carmel', by: 'livara', since: s.turn } } });
    expect(t.text()).toContain('You gave up the throne for them. You cannot win until you claim it again, here or by taking Gabriel.'); expect(t.text()).toContain('They asked you to come to Carmel. They wait 8 more turns for you.'); expect(t.labels()).toContain('Claim the throne again');
  });
  it('makes the terms of a draft: who pays, how often, and whose mouth', () => {
    const r = { faction: 'cascadia' as const, mouths: [{ harbor: 'a', name: 'a', mine: false }, { harbor: 'b', name: 'b', mine: true }] } as unknown as RelationView;
    expect(termsOf({ turns: 8, truce: false, coin: -250, every: true, open: ['a', 'b', 'gone'], metal: [] }, 'basin', r)).toEqual([{ t: 'passage', by: 'cascadia', harbor: 'a', turns: 8 }, { t: 'passage', by: 'basin', harbor: 'b', turns: 8 }, { t: 'coin', by: 'cascadia', coin: 250, turns: 8 }]);
  });
  it('says of a declared war that it begins, and offers no second one', () => {
    const t = table(fresh()), r = api.apply(t.state(), { kind: 'declare', on: 'valley' });
    if (!r.ok) throw new Error(r.reason);
    t.set(r.state);
    expect(t.text()).toContain('War begins next turn');
    expect(t.labels().filter(x => x === 'Declare war')).toHaveLength(2);
  });
  it('has short words for how things stand', () => {
    const at = (x: Partial<RelationView>): string => stanceWords({ faction: 'valley', stance: 'peace', wars: [], mood: [], bound: false, mayDeclare: true, ...x });
    const pact = (words: string, turns: number) => ({ mine: true, words, turns }), of = (o: Partial<RelationView>) => running({ stance: 'truce', turns: 8, pacts: [pact('a', 8), pact('b', 8), pact('c', 3)], ...o } as RelationView).map(x => [x.turns, x.pacts.map(p => p.words)]);
    expect(of({})).toEqual([[undefined, ['a', 'b']], [3, ['c']]]); expect(of({ stance: 'peace' })).toEqual([[8, ['a', 'b']], [3, ['c']]]); expect(of({ pacts: [] })).toEqual([]);
    expect([at({}), at({ stance: 'war' }), at({ stance: 'truce', turns: 1 }), at({ stance: 'truce', turns: 3, war: true })]).toEqual(['Peace', 'War', 'Truce, 1 turn left', 'War begins next turn']);
    const e = { id: 1, faction: 'basin' as const, name: 'envoy', hex: '0,0', mine: true, to: 'valley' as const, goal: 'capital:r-x', turns: 2 };
    expect(envoyWords(e, () => 'Shasta')).toBe('Your envoy to Aquilar, 2 turns to Shasta.');
    expect(envoyWords({ ...e, turns: 0 }, () => 'Shasta')).toBe('Your envoy to Aquilar is in Shasta and waits for your offer.');
    expect(envoyWords({ ...e, home: true, turns: 1 }, () => 'Payette')).toBe('Your envoy to Aquilar is on the way home, 1 turn to Payette.');
  });
});
