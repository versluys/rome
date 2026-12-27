// The roads of a capital (#306): where each goes, how far it is, what stone would cost and what a march on it gains. Every number
// and every reason comes from the engine, the nearest first.
import type { RoadView } from '../shared/campaign';
import { h } from '../ui/aar/dom';
import { term } from '../ui/tip';
import { ROAD } from './building-icons';
import { heading, many, num } from './household';
import { button, explained, keyed } from './page';

const TIP = 'Every road begins as dirt. On a paved one your armies get farther in a turn, and caravans arrive sooner. So do those of everybody else.\nPave\tYou pay at once, and the men begin at both ends. Both cities have to be yours until it is done.\nStop\tIn the turn it began the coin comes back. Later it does not.\nIf a city at its end falls\tThe work is lost, and its coin. A road that is paved stays paved, whoever holds the land.';

export interface Paver { pave(road: string): void; stop(r: RoadView): void }

/** "23%, not 30%": what a march from end to end uses of a turn, out of the engine's own words. Nothing when they say it in another way. */
export function gainOf(saves: string): { readonly now: string; readonly then: string } | null {
  const m = /(\d+%)[^,%]*, not (\d+%)/.exec(saves);
  return m ? { then: m[1]!, now: m[2]! } : null;
}

/** The section, or nothing for a town and for an engine that does not tell of roads. */
export function roadsOf(roads: readonly RoadView[] | undefined, y: Paver): HTMLElement | false {
  if (!roads?.length) return false;
  const row = (r: RoadView): HTMLElement => {
    const { next } = r, gain = next && gainOf(next.saves), going = r.turnsLeft !== undefined, can = next?.ok === true;
    let act: HTMLElement | false = false;
    if (going) { act = keyed(button('Stop', () => y.stop(r)), `roads:stop:${r.id}`); act.setAttribute('aria-label', `Stop paving the road to ${r.to}`); }
    else if (next) {
      const b = keyed(button('Pave', () => y.pave(r.id), can ? 'main' : ''), `roads:pave:${r.id}`);
      b.append(h('small', { text: many(next.coin, 'coin', 'coin') }), h('small', { text: many(next.turns, 'turn') }));
      b.setAttribute('aria-label', `Pave the road to ${r.to}. ${many(next.coin, 'coin', 'coin')}, ${many(next.turns, 'turn')}`);
      b.disabled = !can;
      act = b;
    }
    return h('li', { class: `road ${r.paved ? 'stands' : going ? 'going' : can ? 'can' : 'bare'}`, 'data-k': `roads:${r.id}`, tabindex: '-1' }, h('span', { class: 'pic site-pic', 'aria-hidden': 'true', style: ROAD }),
      h('div', { class: 'tells' }, h('h3', { text: r.to }), h('p', { class: 'far' }, many(r.miles, 'mile'), r.paved && h('b', { text: 'Paved' }), going && h('b', { text: `Paved in ${many(r.turnsLeft!, 'turn')}` }),
        gain && h('span', { class: 'gain' }, h('s', { text: gain.now }), h('span', { class: 'to', 'aria-hidden': 'true' }), term(`${gain.then} of a march`, next!.saves, true)), next && !gain && h('span', { text: next.saves })),
        next && !can && h('p', { class: 'why', text: String(next.ok) })), act);
  };
  const stone = roads.filter(r => r.paved).length;
  return h('section', { class: 'panel roads' }, explained(h('div', { class: 'headline' }, heading('Roads', 'roads'), h('span', {}, h('b', { text: num(stone) }), ` of ${num(roads.length)} paved`)), TIP), h('ul', { class: 'units' }, ...roads.map(row)));
}
