// How a city grows (#352): how big it is, what it waits for, how many good turns it has, and what the next size brings. The
// sister of buildings.ts, with the same rule: every number and every reason comes from the engine. A desktop shows it as a band
// over the columns. A phone has one row of it among the buildings, and that leads to the whole of it under them.
import type { CityView, GrowthView, Want } from '../shared/campaign';
import { h } from '../ui/aar/dom';
import { FLAME, TOWN, WANT_ICON } from './building-icons';
import { heading, many, num } from './household';
import { button, explained, keyed } from './page';
import { skyline } from './skyline';

export interface Garden {
  readonly kind: 'capital' | 'town';
  grow(): void;
  /** To the whole of it, from its row among the buildings. */
  jump(): void;
  /** To the taxes of the realm. Missing when they are as low as they go. */
  readonly taxes?: () => void;
}

/** What a want says while it goes well. While it does not, the engine says what is wrong. Of peace only that no enemy is near: there may still be war. */
const WELL: Readonly<Record<Want['want'], string>> = { men: 'Enough men', bread: 'All are fed', peace: 'No enemy near' };

const tipOf = (g: GrowthView, kind: Garden['kind']): string => [
  g.good.of > 0 ? `Good turns\tA turn is good when it ends with men enough in the region, everybody fed and no enemy there. After ${g.good.of} of them in a row every place of the region can grow. One bad turn starts the count again.`
    : 'Bread and peace\tSomebody else holds the capital of this region, so this town needs no men and no good turns. It can grow while your people are fed and no enemy is near.',
  g.good.of > 0 && 'Men\tLow taxes help: fewer men are enough then, and more grow up. It counts what the taxes are when a turn ends.',
  'Grow\tYou pay at once. Nothing can be built there until it has grown. An enemy in the region holds it up.',
  'Stop\tIn the turn it began the coin comes back. Later it does not.',
  `If the ${kind === 'capital' ? 'city' : 'town'} falls\tIt keeps its size. If it was growing, that is lost, and its coin.`].filter(Boolean).join('\n');

const picture = (g: GrowthView): HTMLElement => h('span', { class: 'sky', 'aria-hidden': 'true', style: skyline({ size: g.size, next: g.now ? 'burns' : g.next && (g.good.of ? g.good.turns / g.good.of : 1) }) });
/** One flame for each good turn. They smoke when the turn that runs now would end the count. */
const flames = ({ good, wants }: GrowthView): HTMLElement | false => good.of > 0 && h('span', { class: `flames${wants.some(w => w.ok !== true) ? ' dying' : ''}`, 'aria-hidden': 'true' }, ...Array.from({ length: good.of }, (_, n) => h('i', { class: n < good.turns ? 'full' : '', style: FLAME })));
const sign = (w: Want): HTMLElement => h('span', { class: `pic want-pic${w.ok === true ? ' well' : ''}`, 'aria-hidden': 'true', style: WANT_ICON[w.want] });

const does = (lines: readonly string[]): HTMLElement => h('ul', { class: 'does' }, ...lines.map(text => h('li', { text })));

/** The whole of it, or nothing when the engine does not tell of it. */
export function growthOf(c: CityView, y: Garden): HTMLElement | false {
  const g = c.growth;
  if (!g) return false;
  const { next, now, good, wants } = g, wrong = wants.filter(w => w.ok !== true);
  const scene = h('div', { class: 'scene' }, explained(h('div', { class: 'headline' }, heading('Growth', 'growth'), h('b', { class: 'size', text: `Size ${g.size}` })), next ? tipOf(g, y.kind) : undefined), picture(g));
  if (!next) return h('section', { class: 'panel grow whole' }, scene, h('p', { class: 'quiet', text: y.kind === 'capital' ? 'No city grows larger than this.' : 'No town grows larger than this.' }));

  const row = (w: Want): HTMLElement => {
    const tax = w.want === 'men' && w.ok !== true && y.taxes && keyed(button('Taxes', y.taxes, 'way'), 'growth:taxes');
    return h('li', { class: w.ok === true ? 'well' : 'bad' }, sign(w), h('span', { text: w.ok === true ? WELL[w.want] : w.ok }), tax);
  };
  // How long it takes and Stop are over the buildings, where whatever goes up stands.
  if (now) return h('section', { class: 'panel grow burning' }, scene, h('div', {}, h('b', { class: 'size', text: `Growing to size ${now.size}` }), does(next.does)));
  const needs = h('div', { class: 'needs' },
    good.of > 0 && h('div', { class: 'count' }, flames(g), h('span', {}, h('b', { text: num(good.turns) }), ` of ${num(good.of)} good turns in a row`)),
    h('ul', { class: 'wants' }, ...[...wrong, ...wants.filter(w => w.ok === true)].map(row)),
    wrong.length > 0 && good.turns > 0 && h('p', { class: 'trouble', text: 'If the turn ends like this, the count starts again.' }));

  // What the wants and the count say already is not said twice.
  const why = next.ok !== true && !wrong.some(w => w.ok === next.ok) && (c.work || good.turns >= good.of) ? next.ok : '';
  const go = keyed(button('Grow', () => y.grow(), next.ok === true ? 'main' : ''), 'growth:grow');
  go.append(h('small', { text: many(next.coin, 'coin', 'coin') }), h('small', { text: many(next.turns, 'turn') }));
  go.setAttribute('aria-label', `Grow to size ${next.size}. ${many(next.coin, 'coin', 'coin')}, ${many(next.turns, 'turn')}${next.ok === true ? '' : `. ${next.ok}`}`);
  go.disabled = next.ok !== true;
  return h('section', { class: `panel grow${next.ok === true ? ' ready' : ''}` }, scene, needs,
    h('div', { class: 'larger' }, h('div', {}, h('b', { class: 'size', text: `Size ${next.size}` }), does(next.does), why && h('p', { class: 'why', text: why })), go));
}

/** A piece of the bar for each turn: those that are done, and the one that runs. */
export const stepsOf = (total: number, left: number): HTMLElement => h('span', { class: 'steps', 'aria-hidden': 'true' }, ...Array.from({ length: total }, (_, n) => h('i', { class: n < total - left ? 'full' : n === total - left ? 'up' : '' })));

/** Its row among the buildings of a phone: the city, the good turns, and which of the three is missing. Not while something goes up: that stands there then, and nothing can be begun. */
export function growthRow(c: CityView, y: Garden): HTMLElement | false {
  const g = c.growth, next = g?.next;
  if (!g || !next || g.now || c.work) return false;
  const can = next.ok === true, b = keyed(button('', y.jump, `tile town${can ? ' ready' : ''}`), 'building:growth');
  b.append(h('span', { class: 'sky small', 'aria-hidden': 'true', style: skyline({ size: g.size, next: null, near: true }) }), h('span', { class: 'says' }, can ? 'Can grow' : 'Growth', flames(g)), h('span', { class: 'signs' }, ...g.wants.map(sign)));
  b.setAttribute('aria-label', `Growth. ${can ? 'It can grow now.' : next.ok}`);
  return b;
}
/** The city that grows, over the buildings, where what goes up stands. An enemy holds it up from the second turn on, and only he does. */
export const growingRow = ({ now, next, wants }: GrowthView, stop: () => void): HTMLElement | false => {
  if (!now) return false;
  const b = keyed(button('Stop', stop), 'building:stop'), foe = next && now.turnsLeft < next.turns ? wants.find(w => w.want === 'peace' && w.ok !== true) : undefined;
  b.setAttribute('aria-label', 'Stop growing');
  return h('div', { class: 'going' }, h('span', { class: 'pic site-pic', 'aria-hidden': 'true', style: TOWN }), h('div', {}, h('b', { text: `Growing to size ${now.size}` }), h('small', { text: `Ready in ${many(now.turnsLeft, 'turn')}` }), next && stepsOf(next.turns, now.turnsLeft),
    foe && h('small', { class: 'trouble', text: `${String(foe.ok)} Until they leave, nothing grows.` })), b);
};
