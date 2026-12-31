// The throne in a treaty (#427): who may give it up, what an ally does for it, which city he names, and what it costs to go back on it.
import { describe, expect, it } from 'vitest';
import { createCampaign } from '../../src/campaign';
import { setAims } from '../../src/campaign/aims';
import { judge, standing } from '../../src/campaign/ending';
import { readLand } from '../../src/campaign/land';
import { News } from '../../src/campaign/news';
import { allied, bound, closedBy, relationOf, stanceOf, truce, withRelation } from '../../src/campaign/peace';
import { THRONE, WIN } from '../../src/campaign/rules';
import { agree, offerWords, sound, worthOf } from '../../src/campaign/terms';
import { keepOaths, mayCall, withCall } from '../../src/campaign/throne';
import type { CampaignState, HeirId, SideId, Term } from '../../src/shared/campaign';
import { Game, realWorld, reload } from './world';

const world = realWorld(), api = createCampaign(world), LAND = readLand(world);
const story = (heir: HeirId = 'tavian'): CampaignState => api.newGame({ seed: 3, faction: 'valley', heir, story: true }), at = (s: CampaignState) => LAND.of(s);
const gives = (by: SideId): Term => ({ t: 'throne', by });
/** Livara has given up the throne for Tavian, or he for her. */
const joined = (by: 'livara' | 'tavian' = 'livara', s = story()): CampaignState => agree(at(s), s, 'livara', [gives(by)]);
const told = (f: (n: News) => CampaignState, s: CampaignState): { s: CampaignState; text: string[] } => { const n = new News(at(s), s), out = f(n); return { s: out, text: n.events.map(e => e.text) }; };
const view = (s: CampaignState, f: SideId) => api.diplomacy!.relations(s).find(r => r.faction === f)!;
const city = (s: CampaignState, id: string) => at(s).placeById.get(id)!;
const no = (s: CampaignState, o: Parameters<typeof api.apply>[1]): string => { const r = api.apply(s, o); if (r.ok) throw new Error('it was done'); return r.reason; };

describe('giving up the throne', () => {
  it('can be offered between heirs only, by one of them, once, and without a truce', () => {
    const s = story(), ask = (f: SideId, ...terms: Term[]) => sound(at(s), s, f, terms);
    expect(ask('livara', gives('livara'))).toBe(true); expect(ask('cassor', gives('tavian'))).toBe(true); // they are at war, and it ends that
    expect(ask('basin', gives('basin'))).toBe('Only the heirs have a claim to the throne.');
    expect(ask('livara', gives('livara'), gives('tavian'))).toBe('One of you has to keep the claim.');
    expect(ask('livara', gives('livara'), { t: 'truce', turns: 8 })).toBe('Allies need no truce. Leave it out.');
    const j = joined();
    expect(sound(at(j), j, 'livara', [gives('livara')])).toBe('Livara has given up the throne already.');
    expect(sound(at(j), j, 'cassor', [gives('tavian')])).toBe('Livara gave up the throne for you, and you cannot give it away.');
    expect(sound(at(j), j, 'cassor', [gives('cassor')])).toBe(true); // both may stand behind him
    expect(sound(at(j), j, 'livara', [{ t: 'truce', turns: 8 }])).toBe('Livara is your ally. That needs no truce.');
    const plain = api.newGame({ seed: 3, faction: 'valley', heir: 'livara' });
    expect(sound(LAND.of(plain), plain, 'basin', [gives('valley')])).toBe('Only the heirs have a claim to the throne.');
  });
  it('is said in plain words, with the rest of the deal behind it', () => {
    const s = story();
    expect(offerWords(at(s), s, [gives('livara'), { t: 'coin', by: 'tavian', coin: 500 }])).toBe('They give up the throne and become your ally. You pay 500 coin.');
    expect(offerWords(at(s), s, [gives('tavian')])).toBe('You give up the throne and become their ally.');
  });
  it('weighs heavily for an heir, and less for one who cannot win', () => {
    const s = story(), sum = (x: CampaignState): number => worthOf(at(x), x, 'livara', [gives('livara')]).reduce((n, r) => n + r.leans, 0);
    expect(sum(s)).toBe(THRONE.gives);
    expect(sum({ ...s, regions: { ...s.regions, tejon: 'tavian' } })).toBe(THRONE.gives + THRONE.seatless);
    expect(sum({ ...s, armies: s.armies.filter(a => a.faction !== 'livara') })).toBe(THRONE.gives + THRONE.leans);
    expect(worthOf(at(s), s, 'livara', [gives('tavian')])).toEqual([{ leans: THRONE.gets, text: 'The throne would be theirs alone.' }]);
    expect(worthOf(at(s), { ...s, broken: [{ by: 'tavian', to: 'cassor', turn: 1 }] }, 'livara', [gives('tavian')])[0]!.leans).toBe(-THRONE.gets);
  });
  it('makes them allies: no war, open land, and it comes through a save', () => {
    const s = reload(joined()), l = at(s), hers = city(s, 'capital:fresno').hex;
    expect([stanceOf(s, 'tavian', 'livara'), allied(s, 'livara', 'tavian'), bound(s, 'tavian', 'livara'), bound(s, 'livara', 'tavian')]).toEqual(['peace', true, true, true]);
    expect(closedBy(l, s, 'tavian', hers)).toBeUndefined();
    expect(closedBy(l, withRelation(story(), 'tavian', 'livara', { stance: 'peace', since: 1 }), 'tavian', hers)).toBe('livara');
    expect(view(s, 'livara')).toMatchObject({ ally: { yields: 'they' } }); expect(view(s, 'livara').throne).toBeUndefined(); expect(view(s, 'cassor').throne).toBe(true);
  });
});

describe('an ally', () => {
  it('joins his wars, but keeps its own word', () => {
    const s = withRelation(joined(), 'tavian', 'council', { stance: 'war', since: 1 }), { s: next, text } = told(n => keepOaths(at(s), s, n), s);
    expect(relationOf(next, 'livara', 'council')!.war).toBe(s.turn + 1); expect(text).toEqual(['Livara declares war on Council. It begins next turn.']);
    // She has a truce with Almadena, with whom he is at war from the first turn.
    expect(stanceOf(next, 'livara', 'southland')).toBe('truce'); expect(relationOf(next, 'livara', 'southland')!.war).toBeUndefined();
  });
  it('does not make a truce of its own with an enemy of his', () => {
    const tired = (s: CampaignState): CampaignState => { const old = { ...withRelation(s, 'livara', 'cascadia', { stance: 'war', since: 1 }), turn: 12, aims: {} }; return setAims(at(old), old, new News(at(old), old)); };
    expect(stanceOf(tired(story()), 'livara', 'cascadia')).toBe('truce'); expect(stanceOf(joined(), 'tavian', 'cascadia')).toBe('war'); expect(stanceOf(tired(joined()), 'livara', 'cascadia')).toBe('war');
  });
  it('is at peace with another ally of his, and may cross its land', () => {
    const s = joined(), both = agree(at(s), s, 'cassor', [gives('cassor')]); expect(stanceOf(s, 'livara', 'cassor')).toBe('war');
    expect([stanceOf(both, 'livara', 'cassor'), allied(both, 'livara', 'cassor')]).toEqual(['peace', true]); expect(closedBy(at(both), both, 'cassor', city(both, 'capital:fresno').hex)).toBeUndefined();
    const g = new Game(api, both); g.do({ kind: 'declare', on: 'cassor' }); expect(g.s.yielded).toEqual({ livara: 'tavian' }); expect(allied(g.s, 'livara', 'cassor')).toBe(false);
  });
  it('is sent only to a city of an enemy of his, and not against its own word', () => {
    const s = joined(), l = at(s), may = (id: string) => mayCall(l, s, 'livara', 'tavian', city(s, id));
    expect(may('capital:moraga')).toBe(true);
    expect(may('capital:yuba')).toBe('Yuba is yours.'); expect(may('capital:tejon')).toBe('Livara holds Tejon.');
    expect(may('capital:gabriel')).toBe('You are at peace with Council. Declare war first.');
    expect(may('capital:mammoth')).toBe('Livara has given Almadena its word, and keeps it.');
    expect(mayCall(l, s, 'cassor', 'tavian', city(s, 'capital:mammoth'))).toBe('Cassor is not your ally.');
    expect(no(story(), { kind: 'call', ally: 'livara', place: 'capital:moraga' })).toBe('Livara is not your ally.');
    expect(no(s, { kind: 'call', ally: 'livara', place: null })).toBe('You have named no city to Livara.');
    for (const t of view(s, 'livara').ally!.targets!) expect(may(t.place)).toBe(true);
  });
  it('goes for the city he names and for no other, when its generals expect to win', () => {
    const g = new Game(api, joined()); g.do({ kind: 'call', ally: 'livara', place: 'capital:carmel' });
    expect(view(g.s, 'livara').ally!.call).toMatchObject({ place: 'capital:carmel', holder: 'cassor' });
    // With nobody to guard it they hope to win at once.
    const bare: CampaignState = { ...g.s, armies: g.s.armies.filter(a => a.faction !== 'cassor'), garrisons: { ...g.s.garrisons, 'capital:carmel': [] } }, n = new News(at(bare), bare), set = setAims(at(bare), bare, n);
    expect(set.aims!.livara).toMatchObject({ place: 'capital:carmel', stage: 'gather' });
    // Another aim is dropped for it. And against far too many they wait, but the city stays named.
    const other = setAims(at(bare), { ...bare, aims: { livara: { ...set.aims!.livara!, place: 'capital:solano' } } }, n); expect(other.aims!.livara!.place).toBe('capital:carmel');
    const many = g.s.armies.find(a => a.faction === 'cassor')!, held: CampaignState = { ...g.s, armies: g.s.armies.map(a => (a.id === many.id ? { ...a, hex: city(g.s, 'capital:carmel').hex, units: a.units.map(u => ({ ...u, men: u.men * 5 })) } : a)) }, wait = setAims(at(held), held, n);
    expect(wait.aims?.livara).toBeUndefined(); expect(wait.called!.livara!.place).toBe('capital:carmel');
  });
  it('is done with it once the city is taken, and he hears of it', () => {
    const s = withCall(joined(), 'livara', { place: 'capital:carmel', by: 'tavian', since: 1 }), won: CampaignState = { ...s, regions: { ...s.regions, carmel: 'livara' } }, { s: next, text } = told(n => keepOaths(at(won), won, n), won);
    expect(next.called).toBeUndefined(); expect(text).toContain('Livara holds Carmel now, as you asked.');
    const calm = truce(s, 'tavian', 'cassor', 8), off = told(n => keepOaths(at(calm), calm, n), calm);
    expect(off.s.called).toBeUndefined(); expect(off.text).toContain('Livara no longer goes for Carmel. You are at peace with Cassor. Declare war first.');
  });
  it('counts for his victory, and is no longer counted when it is out', () => {
    const s = joined(), seat = standing(at(s), s).regions, hers = Object.values(s.regions).filter(x => x === 'livara').length;
    expect(seat).toMatchObject({ allies: hers, now: Object.values(s.regions).filter(x => x === 'tavian').length + hers });
    const ids = Object.keys(s.regions), big = (x: CampaignState, by: SideId): CampaignState => ({ ...x, regions: { ...x.regions, ...Object.fromEntries(ids.filter(i => !['yuba', 'tejon', 'fresno', 'joaquin', 'robles'].includes(i)).slice(0, WIN.regions - 4 - 1).map(i => [i, by])), yuba: 'tavian' }, out: { cascadia: 1 } });
    const near = big(s, 'tavian'), alone = big(story(), 'tavian'), end = (x: CampaignState) => told(n => judge(at(x), x, x, n), x);
    const count = standing(at(near), near).regions.now; expect(count).toBeGreaterThanOrEqual(WIN.regions); expect(count - standing(at(near), near).regions.allies!).toBeLessThan(WIN.regions);
    expect(end(near).s.victory?.how).toBe('regions'); expect(end(alone).s.victory).toBeUndefined();
    const y = big(joined('tavian'), 'tavian'); expect(end({ ...y, regions: Object.fromEntries(ids.map(i => [i, 'tavian' as SideId])) }).s.victory).toBeUndefined(); expect(standing(at(y), y).yielded).toBe('livara');
  });
});

describe('when he gave it up', () => {
  const aim = { place: 'capital:carmel', since: 1, stage: 'gather', muster: '0,0', armies: [] } as const;
  it('they ask him to come, once for each city, and he may stay away', () => {
    let s: CampaignState = { ...joined('tavian'), aims: { livara: aim } }, r = told(n => keepOaths(at(s), s, n), s);
    expect(r.text).toContain('Livara marches on Carmel and asks you to come.'); expect(r.s.called!.tavian).toMatchObject({ place: 'capital:carmel', by: 'livara' });
    expect(view(r.s, 'livara').ally).toMatchObject({ yields: 'you', call: { name: 'Carmel' } });
    s = { ...r.s, turn: 1 + THRONE.waits }; r = told(n => keepOaths(at(s), s, n), s);
    expect(r.s.called).toBeUndefined(); expect(r.s.slighted).toEqual({ livara: s.turn }); expect(view(r.s, 'livara').mood).toContainEqual({ leans: THRONE.slight, text: 'You stayed away when they asked for help.' });
  });
  it('and nobody minds when an army of his came', () => {
    const s: CampaignState = { ...joined('tavian'), aims: { livara: aim } }, asked = keepOaths(at(s), s, new News(at(s), s)), me = asked.armies.find(a => a.faction === 'tavian')!;
    const there: CampaignState = { ...asked, armies: asked.armies.map(a => (a.id === me.id ? { ...a, hex: city(s, 'capital:carmel').hex } : a)) }, seen = keepOaths(at(s), there, new News(at(s), s)); expect(seen.called!.tavian!.came).toBe(true);
    const late = { ...seen, turn: 1 + THRONE.waits, aims: {} }, r = told(n => keepOaths(at(s), late, n), late); expect(r.s.slighted).toBeUndefined(); expect(r.s.called).toBeUndefined();
  });
});

describe('going back on it', () => {
  it('is war, breaks his word, and both claim the throne again', () => {
    const g = new Game(api, joined('tavian')), before = view(g.s, 'livara'); expect([before.bound, before.mayDeclare]).toEqual([true, true]);
    g.do({ kind: 'declare', on: 'livara' });
    expect(g.s.yielded).toBeUndefined(); expect(g.s.broken).toEqual([{ by: 'tavian', to: 'livara', turn: 1 }]);
    expect(g.events[0]!.text).toBe('You declare war on Livara. It begins next turn. You break your word: the two were allies. You claim the throne again.');
    expect(view(g.s, 'livara').ally).toBeUndefined();
    const h = new Game(api, joined()); h.do({ kind: 'call', ally: 'livara', place: 'capital:moraga' }); h.do({ kind: 'declare', on: 'livara' });
    expect(h.events[0]!.text).toContain('Livara claims the throne again.'); expect(h.s.called).toBeUndefined();
  });
  it('cannot be done while an army of his stands in their land', () => {
    const s = joined(), me = s.armies.find(a => a.faction === 'tavian')!, there: CampaignState = { ...s, armies: s.armies.map(a => (a.id === me.id ? { ...a, hex: city(s, 'capital:fresno').hex } : a)) };
    expect(no(there, { kind: 'declare', on: 'livara' })).toMatch(/still stands in the land of Livara\. It has to leave first\.$/);
  });
  it('changes nothing in a campaign without the story', () => {
    const s = api.newGame({ seed: 3, faction: 'basin', peace: true }), r = api.apply(s, { kind: 'endTurn' });
    expect(r.ok && [r.state.yielded, r.state.called, r.state.slighted]).toEqual([undefined, undefined, undefined]); expect(api.diplomacy!.relations(s).some(x => x.throne || x.ally)).toBe(false);
  });
});
