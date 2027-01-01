// New game: pick a faction, and for Aquilar an heir. The seed is made when the campaign starts, not asked for.
import almadena from '../../assets/paintings/almadena.webp';
import aquilar from '../../assets/paintings/aquilar.webp';
import cassorFace from '../../assets/paintings/cassor-face.webp';
import livara from '../../assets/paintings/livara.webp';
import morivik from '../../assets/paintings/morivik.webp';
import tallas from '../../assets/paintings/tallas.webp';
import tavianFace from '../../assets/paintings/tavian-face.webp';
import { FACTION_NAMES, FACTIONS, HEIR_NAMES, type HeirId } from '../shared/campaign';
import type { FactionCode } from '../shared/hexmap';
import { h } from '../ui/aar/dom';
import { HEIR_PICTURES } from './heir-pictures';
import { button, explained, trouble, type Page } from './page';
import { FACTION_FACTS } from './words';

/** A divided Aquilar (#419) is asked for in the address, `/?story`, until it can be played to its end (Eric, Dec 31). */
export const storyAsked = (search: string): boolean => new URLSearchParams(search).has('story');
/** The start of each heir in the civil war: where, whom to thank, and what is strong and weak in it. */
export const HEIR_FACTS: Readonly<Record<HeirId, { readonly home: string; readonly strong: string; readonly weak: string }>> = {
  tavian: { home: `The north, from Yuba. ${FACTION_NAMES.basin} backs him.`, strong: 'the largest number of units', weak: 'they are not at full strength' },
  livara: { home: `The south, from Tejon. ${FACTION_NAMES.southland} backs her.`, strong: 'full units in better armor', weak: 'few of them, and no copper or iron' },
  cassor: { home: `The coast, from Moraga. ${FACTION_NAMES.cascadia} backs him.`, strong: 'the largest army, and ships', weak: 'land in two parts, and no copper or iron' },
};

export interface Picked { readonly faction?: FactionCode; readonly heir?: HeirId }
/** The numbers are in the panel of his realm, which has them from the engine (#344). */
const TO_WIN = [
  'Regions\tHold half of all regions, your own seat among them, once another faction is eliminated.',
  `${FACTION_NAMES.basin}\tCan also win by its own goal: the port at the mouth of the Columbia, its seat, and enough regions, all at the same time.`,
  'Losing\tYou lose when you hold no capital and have no army left.',
  'How near you are stands under Victory, on the page of your realm. After a win you may play on.',
].join('\n');
const STORY_WIN = [
  `Regions\tHold half of all regions, your own seat among them, once ${FACTION_NAMES.basin}, ${FACTION_NAMES.southland} or ${FACTION_NAMES.cascadia} is eliminated. A beaten heir does not count for this.`,
  'Losing\tYou lose when you hold no capital and have no army left.',
  'The council\tIt holds Gabriel and sends nobody out. Everybody begins at peace with it.',
].join('\n');
const HEIRS = Object.keys(HEIR_NAMES) as HeirId[];
/** Eric's paintings. Almadena and Morivik have no figure yet, so theirs is a piece of the ridge at dusk. */
const PICTURES: Readonly<Record<FactionCode, string>> = { valley: aquilar, basin: tallas, southland: almadena, cascadia: morivik };
/** The heirs' faces, cut small for the row under the factions. */
const FACES: Readonly<Record<HeirId, string>> = { tavian: tavianFace, livara, cassor: cassorFace };
/** Only this faction picks an heir (Eric, Dec 21). */
export const picksHeir = (f: FactionCode | undefined): boolean => f === 'valley';

/** What is still to be picked, in words, or null when the campaign can start. */
export function missing(p: Picked): string | null {
  if (!p.faction) return 'Pick a faction to begin.';
  return picksHeir(p.faction) && !p.heir ? `Pick an heir for ${FACTION_NAMES[p.faction]}.` : null;
}

export function newGamePage(start: (faction: FactionCode, heir?: HeirId) => Promise<void>): Page {
  let picked: Picked = {};
  const say = h('p', { role: 'status' }), wrong = trouble(), begin = button('Begin', () => void go(), 'main');
  const heirs = h('fieldset', { class: 'heirs' }, h('legend', { text: 'Heir' }), ...HEIRS.map(id =>
    h('label', {}, h('input', { type: 'radio', name: 'heir', value: id, onchange: () => { picked = { ...picked, heir: id }; draw(); } }), h('img', { class: 'face', src: FACES[id], alt: '' }), h('span', { text: HEIR_NAMES[id] }))));
  function draw(): void {
    const need = missing(picked);
    heirs.hidden = !picksHeir(picked.faction);
    say.textContent = need ?? '';
    begin.disabled = need !== null;
    begin.textContent = picked.faction ? `Begin as ${FACTION_NAMES[picked.faction]}` : 'Begin';
  }
  async function go(): Promise<void> {
    if (missing(picked) || !picked.faction) return;
    wrong.textContent = '';
    await start(picked.faction, picksHeir(picked.faction) ? picked.heir : undefined).catch((e: unknown) => { wrong.textContent = e instanceof Error ? e.message : 'The campaign could not start. Try again.'; });
  }
  const cards = FACTIONS.map(f => h('label', { class: 'faction', style: `--lead:var(--${f}-lead);--trim:var(--${f}-trim)` },
    h('input', { type: 'radio', name: 'faction', value: f, onchange: () => { picked = { ...picked, faction: f }; draw(); } }),
    h('img', { class: 'pic', src: PICTURES[f], alt: '' }), h('i', { class: 'swatch' }), h('span', { class: 'facts' },
      h('strong', { text: FACTION_NAMES[f] }), h('span', { class: 'quiet', text: FACTION_FACTS[f].home }),
      h('span', {}, h('b', { text: 'Strong: ' }), FACTION_FACTS[f].strong), h('span', {}, h('b', { text: 'Weak: ' }), FACTION_FACTS[f].weak))));
  draw();
  return {
    title: 'New game', backLabel: 'Back to title', tools: [explained(h('span', { text: 'How to win' }), TO_WIN, 'towin')],
    body: [h('fieldset', { class: 'factions' }, h('legend', { text: 'Which people do you lead?' }), ...cards)],
    foot: h('footer', { class: 'foot' }, heirs, wrong, say, begin),
  };
}

/** The civil war: pick an heir. His brother and sister, the council and the other peoples are the computer's. */
export function storyPage(start: (heir: HeirId) => Promise<void>): Page {
  let heir: HeirId | undefined;
  const say = h('p', { role: 'status' }), wrong = trouble(), begin = button('Begin', () => void go(), 'main');
  function draw(): void { say.textContent = heir ? '' : 'Pick an heir to begin.'; begin.disabled = !heir; begin.textContent = heir ? `Begin as ${HEIR_NAMES[heir]}` : 'Begin'; }
  async function go(): Promise<void> {
    if (!heir) return;
    wrong.textContent = '';
    await start(heir).catch((e: unknown) => { wrong.textContent = e instanceof Error ? e.message : 'The campaign could not start. Try again.'; });
  }
  const cards = HEIRS.map(id => h('label', { class: 'faction', style: `--lead:var(--${id}-lead);--trim:var(--${id}-trim)` },
    h('input', { type: 'radio', name: 'heir', value: id, onchange: () => { heir = id; draw(); } }),
    h('img', { class: 'pic', src: HEIR_PICTURES[id], alt: '' }), h('i', { class: 'swatch' }), h('span', { class: 'facts' },
      h('strong', { text: HEIR_NAMES[id] }), h('span', { class: 'quiet', text: HEIR_FACTS[id].home }),
      h('span', {}, h('b', { text: 'Strong: ' }), HEIR_FACTS[id].strong), h('span', {}, h('b', { text: 'Weak: ' }), HEIR_FACTS[id].weak))));
  draw();
  return {
    title: `A divided ${FACTION_NAMES.valley}`, backLabel: 'Back to title', tools: [explained(h('span', { text: 'How to win' }), STORY_WIN, 'towin')],
    body: [h('fieldset', { class: 'factions' }, h('legend', { text: 'Which heir do you lead?' }), ...cards)],
    foot: h('footer', { class: 'foot' }, wrong, say, begin),
  };
}
