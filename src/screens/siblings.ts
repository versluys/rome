// What stands between him and a brother or sister, on their card in the Treaties window (#420): the talk after a battle he
// has won, his promise to them, and their letters. What may be done, and why not, is the engine's. What they say is in
// letter-words.ts. Everything here is missing where the engine tells nothing of it, in every campaign but the story.
//
// How they feel is told by how they write and by one word, never by a number, a bar, a color or a tooltip (Eric, Dec 28).
import { FACTION_NAMES, HEIR_NAMES, type HeirId, type HouseOrder, type PlaceId, type RelationView } from '../shared/campaign';
import { h } from '../ui/aar/dom';
import { many } from './household';
import { capital, pronouns, readLetter, toneWords, VOWS } from './letter-words';
import { button, keyed } from './page';
import { seasonText } from './words';

export interface SiblingsInput {
  /** The heir he plays. */
  readonly to: HeirId;
  order(o: HouseOrder): void;
  /** The name of a place. Undefined when he does not know it. */
  place(p: PlaceId): string | undefined;
  /** Whether he has unfolded the earlier letters of this one. */
  readonly earlier: boolean;
  fold(): void;
  readonly show?: (hex: string) => void;
  /** The place for the face of whoever writes, beside their newest letter. Nothing stands there until somebody gives one. */
  readonly face?: (who: HeirId) => Node | null;
}
type Nodes = (Node | false)[];
const line = (text: string, cls = ''): HTMLElement => h('p', { class: cls, text });
export const isHeir = (f: string): f is HeirId => f in HEIR_NAMES;

/** More of "How it works", only where there is something of it. */
export const SIBLING_TIP = [
  'Spare\tThey and their men go, and you ask for nothing.',
  'Terms\tThey give up the throne for you, and you owe them what you promised.',
  'Promise\tYou keep it yourself, with the button on their card, once it can be done. Where turns are shown, it is broken when they run out.',
  `A treaty with ${FACTION_NAMES.southland}\tWar on ${FACTION_NAMES.southland} breaks that promise, and so does taking one of its cities, also after you have kept it.`,
].join('\n');

function parley(f: HeirId, p: NonNullable<RelationView['parley']>, i: SiblingsInput): HTMLElement {
  const { he, him } = pronouns(f), terms = keyed(button('Offer these terms', () => i.order({ kind: 'parley', heir: f, say: 'join' }), 'main'), `${f}:join`);
  if (p.join !== true) terms.disabled = true;
  return h('div', { class: 'parley' }, h('h3', { text: `You have beaten ${HEIR_NAMES[f]}` }),
    line(`You can speak to ${him} on the field, ${p.turns === 1 ? 'this turn only' : `for ${many(p.turns, 'turn')}`}.`, 'quiet'),
    h('div', { class: 'terms' }, line(`${capital(he)} gives up the throne.`), line(`You promise to ${VOWS[p.vow]}.`)),
    p.join !== true && line(p.join),
    h('div', { class: 'acts' }, terms, keyed(button(`Let ${him} go`, () => i.order({ kind: 'parley', heir: f, say: 'spare' })), `${f}:spare`), !!i.show && keyed(button('Show on the map', () => i.show!(p.hex)), `${f}:field`)));
}

function promise(f: HeirId, p: NonNullable<RelationView['promise']>, i: SiblingsInput): HTMLElement {
  const open = p.state === 'open', keep = open && keyed(button('Keep your promise', () => i.order({ kind: 'honor', heir: f }), 'main'), `${f}:honor`);
  if (keep && p.may !== true) keep.disabled = true;
  return h('div', { class: `vow ${p.state}` },
    h('div', { class: 'state' }, h('h3', { text: `Your promise to ${pronouns(f).him}` }), !open && h('b', { class: p.state === 'kept' ? 'good' : 'trouble', text: p.state === 'kept' ? 'Kept' : 'Broken' })),
    line(`You promised to ${VOWS[p.vow]}.`),
    open && p.turns !== undefined && line(p.turns === 1 ? 'This is the last turn for it.' : `${many(p.turns, 'turn')} left.`, 'quiet'),
    open && p.may !== true && line(p.may),
    keep && h('div', { class: 'acts' }, keep));
}

function letters(f: HeirId, r: RelationView, i: SiblingsInput): HTMLElement {
  const [last, ...older] = r.letters ?? [], face = last ? i.face?.(f) : null;
  const one = (x: NonNullable<typeof last>, pic?: Node | null): HTMLElement => {
    const said = readLetter(x, i.to, x.place && i.place(x.place));
    return h('article', { class: said.hail ? 'letter' : 'letter wordless' }, pic && h('div', { class: 'face' }, pic),
      h('p', { class: 'quiet', text: [seasonText(x.turn), said.about].filter(Boolean).join('. ') + '.' }), !!said.hail && line(said.hail), line(said.body), !!said.name && line(said.name, 'name'));
  };
  const more = older.length > 0 && keyed(button(i.earlier ? 'Hide earlier letters' : 'Earlier letters', () => i.fold()), `${f}:earlier`);
  if (more) more.setAttribute('aria-expanded', String(i.earlier));
  return h('div', { class: 'letters' }, h('h3', { text: `Letters from ${HEIR_NAMES[f]}` }), !!r.tone && line(toneWords(f, r.tone)),
    last ? one(last, face) : r.tone !== 'silent' && line('No letter yet.', 'quiet'), ...(i.earlier ? older.map(x => one(x)) : []), more && h('div', { class: 'acts' }, more));
}

/** For their card, under its headline. Nothing for a side that is no heir, or when the engine tells nothing of this. */
export function siblingNodes(r: RelationView, i: SiblingsInput): Nodes {
  const f = r.faction;
  if (!isHeir(f)) return [];
  return [!!r.parley && parley(f, r.parley, i), !!r.promise && promise(f, r.promise, i), !!(r.tone || r.letters?.length) && letters(f, r, i)];
}
