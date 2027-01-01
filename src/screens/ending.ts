// How a campaign ends (#344): how near he is, on the page of his realm, and the page that tells him it is won or lost.
import type { FactionCode } from '../shared/hexmap';
import almadena from '../../assets/paintings/almadena.webp';
import aquilar from '../../assets/paintings/aquilar.webp';
import morivik from '../../assets/paintings/morivik.webp';
import tallas from '../../assets/paintings/tallas.webp';
import { FACTION_NAMES, type CampaignState, type Standing, type SideId, peopleOf } from '../shared/campaign';
import { h } from '../ui/aar/dom';
import { heading, num } from './household';
import { button, explained, type Page } from './page';
import { listed } from './smiths';
import { seasonText } from './words';

const PICTURES: Readonly<Record<FactionCode, string>> = { valley: aquilar, basin: tallas, southland: almadena, cascadia: morivik };

/** One thing it takes: what, how it stands, and whether it is so. */
const need = (what: string, how: string, done: boolean, share?: number): HTMLElement => h('li', { class: done ? 'done' : '' },
  h('span', { class: 'what', text: what }), h('b', { text: how }), h('i', { class: 'tick', role: 'img', 'aria-label': done ? 'done' : 'not yet' }),
  share !== undefined && h('span', { class: 'bar', 'aria-hidden': 'true' }, h('i', { style: `width:${Math.round(Math.min(1, share) * 100)}%` })));

/** What it takes to win, and how far he is. */
export function endSection(x: Standing, player: SideId): HTMLElement {
  const { seat, regions, goal } = x, out = x.rivals.filter(r => r.out !== undefined && peopleOf(r.faction) !== peopleOf(player)), held = (by: SideId): string => (by === player ? 'Yours' : `Held by ${FACTION_NAMES[by]}`);
  const land = (n: number): HTMLElement => need('Regions', `${num(regions.now)} of ${num(n)}${regions.allies ? `, ${num(regions.allies)} of them your allies'` : ''}`, regions.now >= n, regions.now / n), own = (): HTMLElement => need(`${seat.name}, your seat`, held(seat.holder), seat.holder === player);
  const tip = [
    `Regions\tWin with ${num(regions.need)} of the ${num(regions.of)}, your own seat among them, once another faction is eliminated.`,
    ...(goal ? [`Your goal\tOr win with ${goal.name}, your seat and ${num(goal.need)} regions, all at the same time. Nobody has to be eliminated for it.`] : []),
    'Eliminated\tA faction is out when its seat is taken and no general of theirs is left in the field. A general behind the walls of a city does not count. Its cities then stand alone, and anybody can take them.',
    'Losing\tYou lose when you hold no capital and have no army left. Losing your seat does not end the campaign, but without it you cannot win.',
    'After a win you may play on. The other factions cannot win before you.',
  ].join('\n');
  const said = x.victory ? `Won, ${seasonText(x.victory.turn).toLowerCase()}` : x.lost !== undefined ? 'Lost' : '';
  return h('section', { class: 'panel ending' }, explained(h('div', { class: 'headline' }, heading('Victory', 'victory'), said && h('b', { class: x.victory ? 'good' : 'trouble', text: said })), tip),
    x.yielded && h('p', { class: 'trouble', text: `You gave up the throne for ${FACTION_NAMES[x.yielded]}. You cannot win until you claim it again, under Treaties${x.claim ? ` or by taking ${x.claim.name}` : ''}.` }),
    x.lastArmy && h('p', { class: 'trouble', text: 'You hold no capital. With your last army the campaign is lost.' }),
    h('ul', {}, land(regions.need), own(), need('Eliminated', out.length ? listed(out.map(r => FACTION_NAMES[r.faction])) : 'Nobody yet', out.length > 0)),
    goal && h('h3', { text: 'Or your own goal' }),
    goal && h('ul', {}, need(goal.name, held(goal.holder), goal.holder === player), land(goal.need), own()));
}

export interface EndUi { map(): void; load(): void; title(): void }

/** Shown once, over the map: the campaign is won, or it is lost. */
export function endPage(how: 'won' | 'lost', s: CampaignState, x: Standing | undefined, on: EndUi): Page {
  const won = how === 'won', me = FACTION_NAMES[s.player], turn = won ? s.victory?.turn : s.out?.[s.player], out = x?.rivals.filter(r => r.out !== undefined).map(r => FACTION_NAMES[r.faction]) ?? [];
  const fact = (what: string, is: string): HTMLElement => h('li', {}, what, h('b', { text: is }));
  const line = !won ? `${me} holds no capital and has no army left.` : s.victory?.how === 'goal' && x?.goal ? `${me} holds ${x.goal.name}, its seat and ${num(x.regions.now)} regions.` : `${me} holds ${num(x?.regions.now ?? 0)} of ${num(x?.regions.of ?? 0)} regions.`;
  return {
    title: won ? 'Victory' : 'Defeat', backLabel: won ? 'Play on' : 'Look at the map', cls: 'theend',
    body: [h('div', { class: 'endcard', style: `--lead:var(--${s.player}-lead);--trim:var(--${s.player}-trim)` },
      s.player === 'tavian' || s.player === 'cassor' ? h('span', { class: 'pic cloth' }) : h('img', { class: 'pic', src: PICTURES[peopleOf(s.player)], alt: '' }), // the republic's painting is of their sister
      h('section', { class: 'panel' }, h('h2', { text: won ? `${me} has won` : `${me} has fallen` }), h('p', { text: line }),
        h('ul', { class: 'facts' }, fact('When', seasonText(turn ?? s.turn)), won && fact('Regions', num(x?.regions.now ?? 0)), fact('Battles won', num(s.won)), fact('Battles lost', num(s.lost)), out.length > 0 && fact('Eliminated', listed(out))),
        h('div', { class: 'stack' }, won ? button('Play on', on.map, 'main') : button('Load an earlier save', on.load, 'main'), won ? null : button('Look at the map', on.map), button('Back to title', on.title))))],
  };
}
