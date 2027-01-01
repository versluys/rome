// The heirs between themselves (#420): the secret grudge and how it shows, terms for a beaten heir, promises, and the two the computer leads.
import { beforeAll, describe, expect, it } from 'vitest';
import { createCampaign } from '../../src/campaign';
import { weigh } from '../../src/campaign/envoys';
import { leader, lettersOf, moved, toneOf, write } from '../../src/campaign/grudges';
import { readLand } from '../../src/campaign/land';
import { News } from '../../src/campaign/news';
import { relationOf, stanceOf, truce, withRelation } from '../../src/campaign/peace';
import { GRUDGE, LETTERS_MOST, PARLEY, PROMISE, SIBLINGS } from '../../src/campaign/rules';
import { deals, stirred } from '../../src/campaign/siblings';
import { agree } from '../../src/campaign/terms';
import { neighbours } from '../../src/shared/march';
import { VOW_OF, type CampaignState, type HeirId, type SideId } from '../../src/shared/campaign';
import { Game, realWorld, reload, warlike } from './world';

const world = realWorld(), api = createCampaign(world), LAND = readLand(world), at = (s: CampaignState) => LAND.of(s);
const story = (heir: HeirId = 'tavian'): CampaignState => api.newGame({ seed: 3, faction: 'valley', heir, story: true });
const view = (s: CampaignState, f: SideId) => api.diplomacy!.relations(s).find(r => r.faction === f)!;
const hex = (s: CampaignState, region: string): string => at(s).placeById.get(`capital:${region}`)!.hex;
const holding = (s: CampaignState, h: HeirId, n: number): CampaignState => ({ ...s, grudges: { ...s.grudges, [h]: n } });
const withLand = (s: CampaignState, by: SideId, ...ids: string[]): CampaignState => ({ ...s, regions: { ...s.regions, ...Object.fromEntries(ids.map(r => [r, by])) } });
const main = (s: CampaignState, f: SideId) => s.armies.filter(a => a.faction === f).sort((a, b) => b.units.length - a.units.length)[0]!;
const letters = (s: CampaignState, h: HeirId): string[] => lettersOf(s, h).map(x => `${x.about} ${x.tone}`);
/** What the two heirs make of a change that was made by hand. */
const after = (was: CampaignState, s: CampaignState, o: Parameters<typeof stirred>[3] = { kind: 'halt', army: 0 }): CampaignState => stirred(at(s), was, s, o, new News(at(was), was));

/** The player's main army beside that of another heir, in the open, and the battle between them. `person`: whether the heir is in it. */
function meeting(s: CampaignState, h: HeirId, person = true): Game {
  const spot = hex(s, 'joaquin'), side = neighbours(spot).filter(x => at(s).map.parts.has(x) && !at(s).placeAt.has(x)), me = s.player, mine = main(s, me), his = main(s, h);
  const two = side.find(x => neighbours(x).some(y => y !== spot && at(s).map.parts.has(y) && !at(s).placeAt.has(y)))!, one = neighbours(two).find(y => y !== spot && at(s).map.parts.has(y) && !at(s).placeAt.has(y))!;
  const units = mine.units.slice(0, his.units.length);
  return new Game(api, { ...s, armies: s.armies.filter(a => a.id === mine.id || a.id === his.id).map(a => (a.id === mine.id ? { ...a, hex: one, left: 1200, units } : { ...a, hex: two, units: person ? a.units : a.units.slice(1) })) }).do({ kind: 'march', army: mine.id, to: two });
}
const beat = (s: CampaignState, h: HeirId, person = true): Game => meeting(s, h, person).fight(0, [0.9, 0.4], [0, 0.1]);
/** One who holds nothing against him, beaten, has joined him against the promise. */
function sworn(h: HeirId, heir: HeirId = 'tavian'): Game { const g = beat(holding(story(heir), h, GRUDGE.least), h); return g.do({ kind: 'parley', heir: h, say: 'join' }); }

beforeAll(() => warlike('never'));

describe('what an heir holds against him', () => {
  it('begins with Yuba, also in a save from before it was counted', () => {
    for (const h of ['tavian', 'livara', 'cassor'] as const) for (const r of api.diplomacy!.relations(story(h))) expect(r.tone).toBe(['tavian', 'livara', 'cassor'].includes(r.faction) ? 'plain' : undefined);
    expect(story().grudges).toBeUndefined();
  });
  it('grows when he beats them in the field, more when they led the army themselves', () => {
    const g = beat(story(), 'cassor'), men = beat(story(), 'cassor', false);
    expect(g.s.grudges).toEqual({ cassor: GRUDGE.start.brothers + GRUDGE.beaten }); expect(men.s.grudges).toEqual({ cassor: GRUDGE.start.brothers + GRUDGE.skirmish });
    expect(letters(g.s, 'cassor')).toEqual(['beaten plain']); expect(view(g.s, 'cassor').tone).toBe('plain'); expect(g.text).toContain('A letter from Cassor has come.');
    expect(men.s.parleys).toBeUndefined(); expect(men.s.letters).toBeUndefined();
  });
  it('stays as it is when he loses, and after a draw', () => {
    for (const w of [1, -1] as const) { const g = meeting(story(), 'cassor').fight(w, [0.4, 0.9]); expect([g.s.grudges, g.s.parleys, g.s.letters]).toEqual([undefined, undefined, undefined]); }
  });
  it('can also be raised behind a wall, when they were there themselves, and a garrison alone counts only for its city', () => {
    const storm = (person: boolean): Game => {
      const s = story(), spot = hex(s, 'fresno'), one = neighbours(spot).find(x => at(s).map.parts.has(x) && !at(s).placeAt.has(x))!, mine = main(s, 'tavian'), hers = main(s, 'livara'), guard = { ...hers.units[0]!, id: s.nextId }, foot = { ...hers.units.find(u => u.men > 40)!, id: s.nextId + 1 };
      return new Game(api, { ...s, nextId: s.nextId + 2, armies: [{ ...mine, hex: one, left: 1200, units: mine.units.slice(0, 3) }], garrisons: { ...s.garrisons, 'capital:fresno': person ? [guard, foot] : [foot] } }).do({ kind: 'march', army: mine.id, to: spot }).fight(0, [0.9, 0.2]);
    };
    const led = storm(true), bare = storm(false); expect(led.s.regions.fresno).toBe('tavian');
    expect(led.s.grudges!.livara).toBe(GRUDGE.start.livara + GRUDGE.beaten + GRUDGE.sacked.city); expect(view(led.s, 'livara').parley).toBeDefined();
    expect(bare.s.grudges!.livara).toBe(GRUDGE.start.livara + GRUDGE.sacked.city); expect(view(bare.s, 'livara').parley).toBeUndefined();
  });
  it('grows when he takes their seat, their cities, or a city of those behind them, and nothing else', () => {
    const s = story(), took = (from: SideId, r: string): CampaignState => { const was = withLand(s, from, r); return after(was, withLand(was, 'tavian', r)); };
    expect(took('livara', 'tejon').grudges).toEqual({ livara: GRUDGE.start.livara + GRUDGE.sacked.seat });
    const city = took('livara', 'fresno'); expect(city.grudges).toEqual({ livara: GRUDGE.start.livara + GRUDGE.sacked.city }); expect(city.letters![0]).toMatchObject({ about: 'sacked', place: 'capital:fresno', tone: 'plain' });
    expect(took('southland', 'mammoth').grudges).toEqual({ livara: GRUDGE.start.livara + GRUDGE.sacked.backer });
    expect(took('cassor', 'fresno').grudges).toBeUndefined(); // it was not Cassor's, and he does not take it from Livara
    expect(took('council', 'gabriel').grudges).toBeUndefined();
  });
  it('grows when he breaks his word to them, and not when they break theirs', () => {
    const s = truce(story(), 'tavian', 'livara', 8), g = new Game(api, s).do({ kind: 'declare', on: 'livara' });
    expect(g.s.grudges).toEqual({ livara: GRUDGE.start.livara + GRUDGE.broken }); expect(letters(g.s, 'livara')).toEqual(['broken cold']);
    expect(after(s, { ...s, broken: [{ by: 'livara', to: 'tavian', turn: 1 }] }).grudges).toBeUndefined();
  });
  it('shrinks when a truce runs to its end', () => {
    const s = withRelation(story(), 'tavian', 'livara', { stance: 'truce', since: 1, until: 1 }), g = new Game(api, s).do({ kind: 'endTurn' });
    expect(g.s.grudges).toEqual({ livara: GRUDGE.start.livara + GRUDGE.truce }); expect(letters(g.s, 'livara')).toEqual(['turned warm']);
  });
  it('has an end above and below', () => {
    expect(moved(story(), 'livara', 100).grudges).toEqual({ livara: GRUDGE.most }); expect(moved(story(), 'livara', -100).grudges).toEqual({ livara: GRUDGE.least });
  });
});

describe('how it shows', () => {
  const bands: [number, number][] = [[GRUDGE.least, GRUDGE.tones.warm], [GRUDGE.tones.warm + 1, GRUDGE.tones.plain], [GRUDGE.tones.plain + 1, GRUDGE.tones.cold], [GRUDGE.tones.cold + 1, GRUDGE.most]];
  it('is four tones in order', () => {
    expect(bands.map(([a]) => toneOf(holding(story(), 'cassor', a), 'cassor'))).toEqual(['warm', 'plain', 'cold', 'silent']); expect(bands.map(([, b]) => toneOf(holding(story(), 'cassor', b), 'cassor'))).toEqual(['warm', 'plain', 'cold', 'silent']);
  });
  it('and no number: whatever it is within a tone, he sees, reads and is refused the same', () => {
    const won = beat(story(), 'cassor').s, envoy = { id: 9000, faction: 'tavian', name: 'envoy to Cassor', hex: hex(won, 'moraga'), goal: 'capital:moraga', to: 'cassor', way: [] } as const, base: CampaignState = { ...won, envoys: [envoy], nextId: 9001 };
    const seen = (n: number): string => {
      const s = holding(base, 'cassor', n), say = (o: Parameters<typeof api.apply>[1]): unknown => { const r = api.apply(s, o); return r.ok ? r.events[0] : r.reason; }; // what he does then moves the number, and the tone may change with it
      return JSON.stringify([api.diplomacy!.relations(s), [...api.diplomacy!.envoys(s)], say({ kind: 'parley', heir: 'cassor', say: 'join' }), say({ kind: 'honor', heir: 'cassor' }), say({ kind: 'offer', envoy: 9000, terms: [{ t: 'truce', turns: 8 }] }), say({ kind: 'offer', envoy: 9000, terms: [{ t: 'throne', by: 'cassor' }] })]);
    };
    const all = bands.map(([a, b]) => { const first = seen(a); for (let n = a + 1; n <= b; n++) expect(seen(n), `${n} against ${a}`).toBe(first); expect(first).not.toMatch(/grudge/i); return first; });
    expect(new Set(all).size).toBe(4);
  });
  it('weighs in every treaty, and alone it can undo one', () => {
    const s = story(), lean = (n: number): number => weigh(at(s), holding(s, 'cassor', n), 'cassor', [{ t: 'truce', turns: 8 }]).reduce((k, r) => k + r.leans, 0), plain = lean(GRUDGE.start.brothers);
    expect(bands.map(([a]) => lean(a) - plain)).toEqual([GRUDGE.leans.warm, 0, GRUDGE.leans.cold, GRUDGE.leans.silent]);
    expect(view(holding(s, 'cassor', GRUDGE.most), 'cassor').mood).toContainEqual({ leans: GRUDGE.leans.silent, text: 'They no longer answer your letters.' });
  });
  it('and who is silent writes once that nothing more will come, and sends his envoy home', () => {
    const was = holding(story(), 'cassor', GRUDGE.tones.cold), took = (x: CampaignState, r: string): CampaignState => after(x, withLand(x, 'tavian', r)), s = took(was, 'moraga'), more = took(s, 'solano');
    expect(letters(s, 'cassor')).toEqual(['turned silent']); expect(letters(more, 'cassor')).toEqual(['turned silent']);
    const near = neighbours(hex(s, 'moraga')).find(h => at(s).map.parts.has(h))!, envoy = { id: s.nextId, faction: 'tavian', name: 'envoy to Cassor', hex: near, goal: 'capital:moraga', to: 'cassor', way: [hex(s, 'moraga')] } as const;
    const go = (x: CampaignState) => new Game(api, { ...x, envoys: [envoy], nextId: x.nextId + 1 }).do({ kind: 'endTurn' });
    const shut = go(holding(story(), 'cassor', GRUDGE.most)), heard = go(story()); expect(shut.text).toContain('Cassor does not receive your envoy and sends him home'); expect(shut.s.envoys?.filter(e => e.faction === 'tavian').every(e => e.home) ?? true).toBe(true);
    expect(heard.text).toContain('waits for your offer');
  });
  it('keeps the last letters of each, and the one a promise counts from', () => {
    let s: CampaignState = { ...story(), promised: [{ to: 'cassor', vow: 'ruling', made: 1 }] };
    s = write(s, 'cassor', 'waiting', { vow: 'ruling' }); for (let i = 0; i < 2 * LETTERS_MOST; i++) s = write(write(s, 'cassor', 'sacked'), 'livara', 'sacked');
    expect(lettersOf(s, 'livara')).toHaveLength(LETTERS_MOST); expect(lettersOf(s, 'cassor')).toHaveLength(LETTERS_MOST + 1); expect(lettersOf(s, 'cassor')[0]!.about).toBe('waiting'); expect(new Set(s.letters!.map(x => x.id)).size).toBe(s.letters!.length);
    expect(view(s, 'livara').letters![0]!.id).toBeGreaterThan(view(s, 'livara').letters![1]!.id);
  });
});

describe('after the battle', () => {
  it('he can speak to the heir there, for a turn or two', () => {
    const g = beat(story(), 'cassor'); expect(view(g.s, 'cassor').parley).toMatchObject({ hex: g.s.parleys![0]!.hex, turns: PARLEY.turns, vow: 'ruling' }); expect(view(g.s, 'livara').parley).toBeUndefined();
    let s = g.s; for (let i = 0; i < PARLEY.turns; i++) s = new Game(api, { ...s, armies: s.armies.filter(a => a.faction === 'tavian') }).do({ kind: 'endTurn' }).s;
    expect(s.parleys).toBeUndefined(); expect(view(s, 'cassor').parley).toBeUndefined(); expect(new Game(api, s).no({ kind: 'parley', heir: 'cassor', say: 'spare' })).toBe('Cassor is not here to speak to you.');
  });
  it('sparing one and a free way home for the men weigh against the battle, and can be said once', () => {
    const g = beat(story(), 'cassor'), army = g.s.armies.find(a => a.faction === 'cassor')!, n = g.s.grudges!.cassor!; expect(at(g.s).regionOf.get(army.hex)).toBeDefined();
    g.do({ kind: 'parley', heir: 'cassor', say: 'spare' });
    const inside = Object.values(g.s.garrisons ?? {}).flat().some(u => u.name === 'General Cassor');
    expect(inside).toBe(g.s.regions[at(g.s).regionOf.get(army.hex)!] !== 'cassor'); expect(g.s.grudges!.cassor).toBe(n + GRUDGE.spared + (inside ? GRUDGE.home : 0));
    expect(letters(g.s, 'cassor').at(-1)).toMatch(/^spared /); expect(stanceOf(g.s, 'tavian', 'cassor')).toBe('war'); expect(g.no({ kind: 'parley', heir: 'cassor', say: 'join' })).toBe('Cassor is not here to speak to you.');
  });
  it('a beaten heir joins against the promise that is theirs', () => {
    for (const [h, heir] of [['cassor', 'tavian'], ['livara', 'tavian'], ['tavian', 'cassor']] as const) {
      const g = sworn(h, heir);
      expect(g.s.yielded).toEqual({ [h]: heir }); expect(g.s.promised).toEqual([{ to: h, vow: VOW_OF[h], made: 1 }]); expect(letters(g.s, h).at(-1)).toBe('joined warm');
      expect(view(g.s, h)).toMatchObject({ ally: { yields: 'they' }, promise: { vow: VOW_OF[h], state: 'open' } }); expect(view(g.s, h).parley).toBeUndefined(); expect(g.s.parleys).toBeUndefined();
    }
  });
  it('and refuses, with the reason, whom too much speaks against', () => {
    const g = beat(holding(story(), 'cassor', GRUDGE.most), 'cassor'), why = g.no({ kind: 'parley', heir: 'cassor', say: 'join' });
    expect(why).toBe('Cassor refuses. They no longer answer your letters.'); expect(view(g.s, 'cassor').parley!.join).toBe(why);
    const gone: CampaignState = { ...g.s, yielded: { cassor: 'livara' } }; expect(view(gone, 'cassor').parley!.join).toBe('Cassor has given up the throne already.');
    const word: CampaignState = { ...g.s, promised: [{ to: 'cassor', vow: 'ruling', made: 1, broken: 1 }] }; expect(view(word, 'cassor').parley!.join).toBe('You broke your last promise to Cassor, who takes no other.');
  });
});

describe('a promise', () => {
  it('to Cassor or Tavian waits for Gabriel, and is kept there', () => {
    for (const [h, heir] of [['cassor', 'tavian'], ['tavian', 'livara']] as const) {
      const g = sworn(h, heir), n = g.s.grudges![h]!; expect(g.no({ kind: 'honor', heir: h })).toContain('Gabriel'); expect(view(g.s, h).promise!.turns).toBeUndefined();
      g.s = after(g.s, withLand(g.s, heir, 'gabriel')); expect(letters(g.s, h).at(-1)).toBe('waiting warm'); expect(view(g.s, h).promise).toEqual({ vow: VOW_OF[h], state: 'open', may: true, turns: PROMISE.turns });
      g.do({ kind: 'honor', heir: h }); expect(view(g.s, h).promise!.state).toBe('kept'); expect(g.s.grudges![h]).toBe(Math.max(GRUDGE.least, n + GRUDGE.kept)); expect(letters(g.s, h).at(-1)).toBe('kept warm');
      expect(g.no({ kind: 'honor', heir: h })).toMatch(/already\.$/); expect(g.s.yielded).toEqual({ [h]: heir });
    }
    expect(new Game(api, story()).no({ kind: 'honor', heir: 'cassor' })).toBe('You have promised Cassor nothing.');
  });
  it('that could be kept and was not is broken after some turns, and the ally is gone', () => {
    const g = sworn('cassor'), was = withLand(g.s, 'tavian', 'gabriel'); let s = after(g.s, was);
    for (let i = 1; i <= PROMISE.turns; i++) { expect(s.promised![0]!.broken).toBeUndefined(); expect(view(s, 'cassor').promise!.turns).toBe(PROMISE.turns - i + 1); s = after(s, { ...s, turn: s.turn + 1 }, { kind: 'endTurn' }); }
    expect(s.promised![0]!.broken).toBe(1 + PROMISE.turns); expect(s.yielded).toBeUndefined(); expect(s.broken).toEqual([{ by: 'tavian', to: 'cassor', turn: s.turn }]); expect(stanceOf(s, 'tavian', 'cassor')).toBe('peace');
    expect(letters(s, 'cassor').at(-1)).toMatch(/^broken /); expect(view(s, 'cassor').promise!.state).toBe('broken'); expect(new Game(api, s).no({ kind: 'honor', heir: 'cassor' })).toBe('You have broken your promise to Cassor.');
  });
  it('counts anew when he has lost Gabriel and holds it again, and runs out for nobody who cannot keep it', () => {
    const g = sworn('cassor'); let s: CampaignState = g.s; const turn = (x: CampaignState, n: number): CampaignState => after(x, { ...x, turn: x.turn + n }, { kind: 'endTurn' });
    s = turn(s, PROMISE.reminds); expect(letters(s, 'cassor').at(-1)).toBe('promised warm'); s = turn(s, 30); expect(s.promised![0]!.broken).toBeUndefined();
    s = after(s, withLand(s, 'tavian', 'gabriel')); s = turn(s, 5); s = after(s, withLand(s, 'council', 'gabriel')); s = turn(s, 9); s = after(s, withLand(s, 'tavian', 'gabriel'));
    expect(view(s, 'cassor').promise!.turns).toBe(PROMISE.turns); expect(s.promised![0]!.broken).toBeUndefined();
  });
  it('to Livara is a treaty: kept by a truce with Almadena, broken by war on it, also later', () => {
    const g = sworn('livara'); expect(g.no({ kind: 'honor', heir: 'livara' })).toBe('You have no treaty with Almadena. Agree on a truce with them first.');
    const calm = withRelation(g.s, 'tavian', 'southland', { stance: 'peace', since: 1 }), war = new Game(api, calm).do({ kind: 'declare', on: 'southland' });
    expect(view(war.s, 'livara').promise!.state).toBe('broken'); expect(war.s.yielded).toBeUndefined(); expect(war.text).toContain('You have broken your promise to Livara. Livara is no longer your ally and claims the throne again.');
    const kept = new Game(api, truce(g.s, 'tavian', 'southland', 8)).do({ kind: 'honor', heir: 'livara' }); expect(view(kept.s, 'livara').promise!.state).toBe('kept');
    expect(view(kept.do({ kind: 'declare', on: 'southland' }).s, 'livara').promise!.state).toBe('broken');
    expect(view(new Game(api, calm).do({ kind: 'declare', on: 'council' }).s, 'livara').promise!.state).toBe('open'); // any other war is nothing to her
  });
  it('to Livara is broken by taking a city of Almadena, and not by its war on him', () => {
    const g = sworn('livara'); expect(view(after(g.s, withLand(g.s, 'tavian', 'mammoth')), 'livara').promise!.state).toBe('broken');
    const calm = withRelation(g.s, 'tavian', 'southland', { stance: 'peace', since: 1 }); expect(view(after(calm, withRelation(calm, 'tavian', 'southland', { stance: 'peace', since: 1, war: 2 })), 'livara').promise!.state).toBe('open');
  });
  it('is broken by war on the one he gave it to', () => {
    const g = sworn('cassor'), n = g.s.grudges!.cassor!; g.s = { ...g.s, armies: g.s.armies.filter(a => a.faction === 'cassor') }; g.do({ kind: 'declare', on: 'cassor' });
    expect(view(g.s, 'cassor').promise!.state).toBe('broken'); expect(g.s.broken).toHaveLength(1); expect(g.s.grudges!.cassor).toBe(n + GRUDGE.broken); expect(relationOf(g.s, 'tavian', 'cassor')!.war).toBe(2);
    expect(lettersOf(g.s, 'cassor').at(-1)).toMatchObject({ about: 'broken', vow: 'ruling' });
    const k = sworn('cassor'); k.s = { ...withLand(k.s, 'tavian', 'gabriel'), armies: k.s.armies.filter(a => a.faction === 'cassor') }; k.do({ kind: 'honor', heir: 'cassor' }).do({ kind: 'declare', on: 'cassor' }); // the promise was kept, the alliance is not
    expect(view(k.s, 'cassor').promise!.state).toBe('kept'); expect(lettersOf(k.s, 'cassor').at(-1)!.about).toBe('broken'); expect(lettersOf(k.s, 'cassor').at(-1)!.vow).toBeUndefined();
  });
});

describe('the two others', () => {
  const ahead = (s: CampaignState): CampaignState => ({ ...withLand(s, s.player, 'gabriel', 'solano', 'joaquin'), turn: 4, rng: 1 });
  it('make a truce against an heir who is well ahead, by the reasons that count for the player too', () => {
    const s = ahead(story()); expect(leader(story())).toBeUndefined(); expect(leader(s)).toBe('tavian');
    const tries = Array.from({ length: 40 }, (_, rng) => { const x = { ...s, rng: rng * 7919 }, n = new News(at(x), x), out = deals(at(x), x, n); return { out, text: n.events.map(e => e.text).join() }; }), done = tries.filter(t => stanceOf(t.out, 'livara', 'cassor') === 'truce');
    expect(done.length).toBeGreaterThan(0); expect(done.length).toBeLessThan(40); expect(done[0]!.text).toBe('Livara and Cassor make a truce against you.');
    // The same word weighs for the player when one of them is ahead.
    const his = withLand(story(), 'cassor', 'gabriel', 'merced'); expect(view(his, 'livara').mood).toContainEqual({ leans: SIBLINGS.foe, text: 'Cassor is ahead of you both.' });
  });
  it('do not without one, nor when one of them stands with him', () => {
    const even = story(), deal = (s: CampaignState) => deals(at(s), s, new News(at(s), s)); expect(deal(even)).toBe(even);
    const s = ahead(even), joined = agree(at(s), s, 'livara', [{ t: 'throne', by: 'livara' }]); expect(deal(joined)).toBe(joined);
  });
});

describe('the campaign round it', () => {
  it('comes through a save in the middle of a promise and plays on the same', () => {
    const on = (s: CampaignState): CampaignState => { const g = new Game(api, s); for (let i = 0; i < 4; i++) { g.do({ kind: 'endTurn' }); if (g.s.battle) g.do(api.settling!(g.s)!.order); } return g.s; };
    for (const s of [beat(story(), 'cassor').s, sworn('livara').s, after(sworn('cassor').s, withLand(sworn('cassor').s, 'tavian', 'gabriel'))]) { expect(reload(s)).toEqual(s); expect(api.hash(on(reload(s)))).toBe(api.hash(on(s))); }
  });
  it('has none of it without the story', () => {
    const s = api.newGame({ seed: 3, faction: 'valley', heir: 'livara', peace: true }), g = new Game(api, s); expect(g.no({ kind: 'parley', heir: 'cassor', say: 'spare' })).toBe('Cassor is not here to speak to you.'); expect(g.no({ kind: 'honor', heir: 'cassor' })).toBe('You have promised Cassor nothing.');
    for (let i = 0; i < 3; i++) g.do({ kind: 'endTurn' });
    expect([g.s.grudges, g.s.promised, g.s.parleys, g.s.letters]).toEqual([undefined, undefined, undefined, undefined]); for (const r of api.diplomacy!.relations(g.s)) expect([r.tone, r.letters, r.parley, r.promise]).toEqual([undefined, undefined, undefined, undefined]);
  });
});
