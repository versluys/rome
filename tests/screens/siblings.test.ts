// The brothers and sisters in the Treaties window (#420): their letters, the talk after a battle, and his promise. The
// campaign fields are made by hand from the contract; the rules behind them are tested with the engine.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { House } from '../../src/screens/house';
import { LETTERS, pronouns, readLetter, SILENCE, toneWords, TREATY_BROKEN, VOWS } from '../../src/screens/letter-words';
import { pageNodes, type Page } from '../../src/screens/page';
import { EMPTY, treatiesPage, type TreatiesInput } from '../../src/screens/treaties';
import { HEIR_NAMES, VOW_OF, type HeirId, type HouseOrder, type CampaignView, type Letter, type LetterAbout, type PlaceView, type RelationView, type SideId, type Tone } from '../../src/shared/campaign';
import { FakeEl, fakePage, settle, whole } from './fake-page';

let undo: () => void;
beforeAll(() => { undo = fakePage(); });
afterAll(() => undo());

const HEIRS = Object.keys(HEIR_NAMES) as HeirId[], TONES: readonly Tone[] = ['warm', 'plain', 'cold', 'silent'];
const ABOUTS = Object.keys({ beaten: 1, spared: 1, sacked: 1, promised: 1, kept: 1, broken: 1, joined: 1, waiting: 1, turned: 1 } satisfies Record<LetterAbout, 1>) as LetterAbout[];
const rel = (x: Partial<RelationView> = {}): RelationView => ({ faction: 'livara', stance: 'war', wars: [], mood: [], bound: false, mayDeclare: 'You are at war.', ...x });
const letter = (x: Partial<Letter> = {}): Letter => ({ id: 1, from: 'livara', turn: 5, tone: 'plain', about: 'beaten', place: 'capital:fresno', ...x });
function table(r: RelationView, more: Partial<TreatiesInput> = {}) {
  const given: HouseOrder[] = [], folded: SideId[] = [], shown: string[] = [];
  const page = whole(pageNodes(treatiesPage({
    player: 'tavian', book: { relations: () => [r], envoys: () => new Map(), route: () => null, canOffer: () => true }, places: new Map([['capital:fresno', { name: 'Fresno' } as PlaceView]]), answer: null, wrong: '',
    order: o => { given.push(o); }, draft: () => EMPTY, change: () => undefined, war: () => undefined, show: x => { shown.push(x); }, fold: f => { folded.push(f); }, ...more,
  }), () => undefined));
  const tips = page.all().flatMap(e => e.attrs['data-tip'] ?? []).join('\n');
  return { page, given, folded, shown, tips, text: page.all().map(e => e.kids.filter(k => typeof k === 'string').join('')).filter(Boolean).join(' | '), labels: page.all('button').map(b => b.textContent) };
}
const everyLetter = HEIRS.flatMap(from => HEIRS.filter(to => to !== from).flatMap(to => ABOUTS.flatMap(about => TONES.flatMap(tone => [undefined, 'Fresno'].flatMap(place => [undefined, VOW_OF[from]].map(vow => ({ from, to, about, tone, place, said: readLetter({ ...letter({ from, about, tone }), ...(vow && { vow }) }, to, place) })))))));

describe('what the heirs write', () => {
  it('has words for everything, to a brother and to a sister, with the place and without', () => {
    expect(everyLetter).toHaveLength(3 * 2 * 9 * 4 * 2 * 2);
    for (const { from, to, about, tone, place, said } of everyLetter) {
      const all = [said.about, said.hail, said.body, said.name].filter(x => x !== undefined).join(' '), what = `${from} to ${to}, ${about}, ${tone}`;
      expect(said.body.length, what).toBeGreaterThan(20);
      expect(all, what).not.toMatch(/[{}]|undefined|\u2014|\u2013/);
      if (!place) expect(all, what).not.toContain('Fresno');
      if (to === 'livara') expect(`${said.hail} ${said.body}`, what).not.toMatch(/\b[Bb]rother\b(?!s)|\bSir\b/); // she is a sister
      expect(said.about === '', what).toBe(about === 'turned');
    }
  });
  it('reads differently for each of them, for what it is about and for the tone', () => {
    const bodies = HEIRS.flatMap(f => ABOUTS.flatMap(a => Object.values(LETTERS[f][a])));
    expect(new Set([...bodies, ...Object.values(SILENCE), ...HEIRS.flatMap(f => Object.values(TREATY_BROKEN[f]))]).size).toBe(3 * 9 * 3 + 3 + 9);
  });
  it('drops his name when Livara turns cold, and writes nothing when they are silent', () => {
    for (const { from, to, tone, said } of everyLetter) {
      const all = `${said.hail} ${said.body}`;
      if (from === 'livara' && tone === 'cold') expect(all).not.toContain(HEIR_NAMES[to]);
      if (from === 'livara' && tone === 'warm') expect(all).toContain(HEIR_NAMES[to]);
      if (tone === 'silent') expect([said.hail, said.name]).toEqual([undefined, undefined]);
    }
  });
  it('tells a broken promise from a broken treaty', () => {
    const broken = (x: Partial<Letter>) => readLetter(letter({ about: 'broken', ...x }), 'tavian');
    expect([broken({}).about, broken({ vow: 'treaty' }).about]).toEqual(['You broke your word to her', 'You broke your promise to her']);
    expect(broken({}).body).toContain('The treaty between us is broken'); expect(broken({ vow: 'treaty' }).body).toContain('You promised me a treaty');
  });
  it('rests on no part of the story that Eric has not settled, and never tells that anybody keeps count', () => {
    const all = [...everyLetter.map(x => `${x.said.about} ${x.said.body}`), ...Object.values(VOWS), ...HEIRS.flatMap(f => TONES.map(t => toneWords(f, t)))];
    for (const x of all) expect(x).not.toMatch(/Yuba|silver|Serrano|Donner|legion|\btin\b|grudge|score|points|\d/i);
  });
});

describe('the brothers and sisters in the Treaties window', () => {
  it('stays as it was without the new fields, for an heir and for anybody else', () => {
    const plain = table(rel());
    expect(plain.text).not.toMatch(/Letter|promise|beaten|writes/);
    expect(plain.tips).not.toMatch(/^(Spare|Terms|Promise)\t/m);
    for (const cls of ['parley', 'vow', 'letters']) expect(plain.page.all().some(e => e.className.split(' ').includes(cls))).toBe(false);
    // And nothing of it for a faction, or in a campaign where he plays no heir.
    const full: Partial<RelationView> = { tone: 'cold', letters: [letter()] };
    expect(table(rel({ ...full, faction: 'basin' })).text).toBe(table(rel({ faction: 'basin' })).text);
    expect(table(rel(full), { player: 'valley' }).text).toBe(table(rel(), { player: 'valley' }).text);
  });
  it('shows the newest letter, says in a word how they write, and folds the earlier ones', () => {
    const r = rel({ tone: 'cold', letters: [letter({ id: 2, turn: 6, tone: 'cold', about: 'sacked' }), letter()] }), t = table(r);
    expect(t.text).toContain('Letters from Livara | She writes coldly. |');
    expect(t.text).toMatch(/Your men took Fresno\. \| Sir, \| What your men did in Fresno .* \| Livara/);
    expect(t.text).not.toContain('I have the count');
    t.page.button('Earlier letters').fire('click'); expect(t.folded).toEqual(['livara']);
    const open = table(r, { earlier: new Set<SideId>(['livara']) });
    expect(open.text.indexOf('What your men did')).toBeLessThan(open.text.indexOf('I have the count'));
    expect(open.page.button('Hide earlier letters').attrs['aria-expanded']).toBe('true');
    expect(table(rel({ tone: 'plain' })).text).toContain('She writes plainly. | No letter yet.');
    expect(table(rel({ tone: 'plain', letters: [letter()] })).labels).not.toContain('Earlier letters');
  });
  it('speaks to an heir he has beaten: lets them go, or offers the terms that are theirs', () => {
    for (const [f, vow] of [['cassor', 'ruling'], ['livara', 'treaty'], ['tavian', 'boran']] as const) {
      const t = table(rel({ faction: f, parley: { hex: '4,5', turns: 2, vow, join: true } }), { player: f === 'tavian' ? 'cassor' : 'tavian' }), { him } = pronouns(f);
      expect(t.text).toContain(`You have beaten ${HEIR_NAMES[f]} | You can speak to ${him} on the field, for 2 turns.`);
      expect(t.text).toContain(`You promise to ${VOWS[vow]}.`);
      t.page.button('Offer these terms').fire('click'); t.page.button(`Let ${him} go`).fire('click'); t.page.button('Show on the map').fire('click');
      expect(t.given).toEqual([{ kind: 'parley', heir: f, say: 'join' }, { kind: 'parley', heir: f, say: 'spare' }]);
      expect(t.shown).toEqual(['4,5']);
      expect(t.tips).toMatch(/^Spare\t/m);
    }
  });
  it('says why they will not take the terms, and still lets them go', () => {
    const t = table(rel({ parley: { hex: '4,5', turns: 1, vow: 'treaty', join: 'She does not believe you.' } }));
    expect(t.text).toContain('this turn only'); expect(t.text).toContain('She does not believe you.');
    expect([t.page.button('Offer these terms').disabled, t.page.button('Let her go').disabled]).toEqual([true, false]);
  });
  it('tells of a promise whether he can keep it now, and how it ended', () => {
    const at = (x: Partial<NonNullable<RelationView['promise']>>) => table(rel({ promise: { vow: 'treaty', state: 'open', may: true, ...x } }));
    const now = at({ turns: 4 }); expect(now.text).toContain(`You promised to ${VOWS.treaty}. | 4 turns left.`);
    now.page.button('Keep your promise').fire('click'); expect(now.given).toEqual([{ kind: 'honor', heir: 'livara' }]);
    const not = at({ may: 'You are at war with them.', turns: 1 }); expect(not.text).toContain('This is the last turn for it. | You are at war with them.'); expect(not.page.button('Keep your promise').disabled).toBe(true);
    for (const [state, word] of [['kept', 'Kept'], ['broken', 'Broken']] as const) { const t = at({ state, may: 'It is over.' }); expect(t.text).toContain(`Your promise to her | ${word} |`); expect(t.text).not.toContain('It is over.'); expect(t.labels).not.toContain('Keep your promise'); }
  });
  it('looks the same whatever the tone, and no tooltip speaks of how they feel', () => {
    const classes = (tone: Tone): string[] => table(rel({ tone, letters: [letter({ tone })], promise: { vow: 'treaty', state: 'open', may: true } })).page.all().map(e => e.className);
    expect(classes('warm')).toEqual(classes('cold'));
    const t = table(rel({ tone: 'cold', letters: [letter({ tone: 'cold' })], parley: { hex: '4,5', turns: 2, vow: 'treaty', join: true } }));
    expect(t.tips).not.toMatch(/cold|warm|grudge|feel|letter|score|forgive/i);
  });
  it('keeps a place for a face beside the newest letter', () => {
    const face = () => new FakeEl('img') as unknown as Node, r = rel({ tone: 'plain', letters: [letter(), letter({ id: 0 })] });
    expect(table(r, { face, earlier: new Set<SideId>(['livara']) }).page.all().filter(e => e.className === 'face')).toHaveLength(1);
    expect(table(r).page.all().filter(e => e.className === 'face')).toHaveLength(0);
  });
});

describe('the question before a war', () => {
  /** What he is asked when he presses Declare war on `on`, with such a promise to Livara. */
  async function asked(on: SideId, promise?: RelationView['promise']): Promise<readonly string[]> {
    const relations = [rel({ ...(promise && { promise }) }), rel({ faction: on, stance: 'peace', mayDeclare: true })], questions: (readonly string[])[] = [];
    let page = null as unknown as Page;
    const view = { state: () => ({ player: 'tavian' }), books: { places: () => new Map(), diplomacy: { relations: () => relations, envoys: () => new Map(), route: () => null, canOffer: () => true } } } as unknown as CampaignView;
    const house = new House({ view: () => view, show: p => { page = p; }, again: p => { page = p; }, leave: () => undefined, ask: async q => { questions.push(q.body as readonly string[]); return null; } });
    house.treaties();
    whole(pageNodes(page, () => undefined)).button('Declare war').fire('click'); await settle();
    expect(questions).toHaveLength(1);
    return questions[0]!;
  }
  const open = { vow: 'treaty', state: 'open', may: true } as const, warning = 'You promised Livara a treaty with Almadena. This breaks it.';
  it('warns that it breaks a promise of a treaty, whether it can be kept yet or has been kept', async () => {
    expect(await asked('southland', open)).toEqual(['It begins next turn.', warning]);
    expect(await asked('southland', { ...open, may: 'You have no treaty with them.' })).toContain(warning);
    expect(await asked('southland', { ...open, state: 'kept' })).toContain(warning);
  });
  it('says nothing of it without a promise, for a broken one, for another promise, or for another target', async () => {
    for (const q of [await asked('southland'), await asked('southland', { ...open, state: 'broken' }), await asked('southland', { ...open, vow: 'boran' }), await asked('cascadia', open)]) expect(q).toEqual(['It begins next turn.']);
  });
});
