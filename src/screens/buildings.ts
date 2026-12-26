// The buildings of a city (#352): what stands, what goes up, what could, and how much room is left. Every number and
// sentence comes from the engine. A desktop shows all six at once. A phone shows six tiles, and the one he taps under them.
import { BUILDINGS, type Building, type BuildingView, type CityView } from '../shared/campaign';
import { h } from '../ui/aar/dom';
import { joinTips, term } from '../ui/tip';
import { BUILDING_ICON } from './building-icons';
import { heading, many, num } from './household';
import { button, explained, keyed } from './page';

export interface Yard {
  /** The one he looks at. Null: none picked, so the first one he can build shows. */
  readonly picked: Building | null;
  pick(b: Building): void;
  erect(b: Building): void;
  abandon(): void;
}

export const buildingName = (b: Building): string => b.charAt(0).toUpperCase() + b.slice(1);
export const picture = (b: Building): HTMLElement => h('span', { class: 'pic site-pic', 'aria-hidden': 'true', style: BUILDING_ICON[b] });
/** The building a refusal names. The engine writes all six in small letters, and the names of places never are. A test asks it of every refusal there is. */
export const buildingIn = (why: true | string): Building | null => (why === true ? null : BUILDINGS.find(b => new RegExp(`\\b${b}\\b`).test(why)) ?? null);

const TIPS: Readonly<Record<Building, string>> = {
  barracks: 'Foot soldiers train here. The best of them need level 2, and only a capital can build that.',
  range: 'Men who shoot and throw train here.',
  stables: 'Horsemen train here.',
  market: 'It adds a share to all the coin this place brings, so it is worth most where a city is rich.',
  granary: 'Grain over what your granaries hold rots at the end of a turn. With more room you can save for a bad year.',
  shipyard: 'You lay down ships on the map, in the harbor itself.',
};
const PANEL_TIP = 'A round mark is a level: full when it stands, hollow when it can still be built.\nRoom\tEach level takes one place. A bigger city has more of them. Nothing can be taken down again.\nBuild\tYou pay at once, and one thing goes up at a time.\nStop\tIn the turn it began the coin comes back. Later it does not.\nIf the city falls\tThe enemy finds every building one level lower, and what was going up is lost. The same is true of a city you take.';

/** Full for each level that stands, hollow for the one that can follow, burning while it goes up. */
const pips = (b: BuildingView, up: boolean): HTMLElement => h('span', { class: 'pips', role: 'img', 'aria-label': b.level ? `Level ${b.level}` : 'Not built' },
  ...Array.from({ length: b.level }, () => h('i', { class: 'full' })), b.next && h('i', { class: up ? 'up' : '' }));

/** The panel, or nothing when the engine does not tell of buildings. */
export function buildingsOf(c: CityView, y: Yard): HTMLElement | false {
  const { buildings: all, room, work } = c;
  if (!all || !room) return false;
  const up = work ? all.find(b => b.building === work.building) : undefined, waits = all.filter(b => b.next && b !== up);
  // One reason for all of them stands once, over the list.
  const [first] = waits, why = first?.next!.ok, shared = typeof why === 'string' && (waits.length > 1 || !!work) && waits.every(b => b.next!.ok === why) ? why : '';
  const shown = y.picked ?? (work ? null : all.find(b => b.next?.ok === true)?.building ?? null), free = room.most - room.used;

  const stones = h('span', { class: 'stones', 'aria-hidden': 'true' }, ...Array.from({ length: room.most }, (_, n) => h('i', { class: n < room.used - (work ? 1 : 0) ? 'full' : n < room.used ? 'up' : '' })));
  const head = explained(h('div', { class: 'headline' }, heading('Buildings', 'building'), h('span', { class: 'fits' }, stones, h('span', {}, h('b', { text: num(room.used) }), ` of ${num(room.most)}`))), PANEL_TIP);

  const total = up?.next?.turns ?? 0;
  const going = work && h('div', { class: 'going' }, picture(work.building), h('div', {}, h('b', { text: `${buildingName(work.building)}, level ${work.level}` }), h('small', { text: `Ready in ${many(work.turnsLeft, 'turn')}` }),
    total > 0 && h('span', { class: 'steps', 'aria-hidden': 'true' }, ...Array.from({ length: total }, (_, n) => h('i', { class: n < total - work.turnsLeft ? 'full' : n === total - work.turnsLeft ? 'up' : '' })))),
  (() => { const b = keyed(button('Stop', () => y.abandon()), 'building:stop'); b.setAttribute('aria-label', `Stop building the ${work.building}`); return b; })());

  const state = (b: BuildingView): string => [b === up ? 'up' : b.level ? 'stands' : 'bare', b.next?.ok === true && 'ready', b.building === shown && 'on'].filter(Boolean).join(' ');
  const tile = (b: BuildingView): HTMLElement => {
    const t = keyed(button('', () => y.pick(b.building), `tile ${state(b)}`), `building:tile:${b.building}`);
    t.setAttribute('aria-pressed', String(b.building === shown));
    t.append(picture(b.building), h('span', {}, buildingName(b.building), pips(b, b === up)));
    return t;
  };
  const card = (b: BuildingView): HTMLElement => {
    const { next } = b, name = buildingName(b.building);
    let build: HTMLElement | false = false;
    if (next && b !== up) {
      const go = keyed(button('Build', () => y.erect(b.building), next.ok === true ? 'main' : ''), `building:erect:${b.building}`);
      go.append(h('small', { text: many(next.coin, 'coin', 'coin') }), h('small', { text: many(next.turns, 'turn') }));
      go.setAttribute('aria-label', `Build ${b.building}, level ${next.level}. ${many(next.coin, 'coin', 'coin')}, ${many(next.turns, 'turn')}`);
      go.disabled = next.ok !== true;
      build = go;
    }
    return h('li', { class: `site ${state(b)}`, 'data-k': `building:${b.building}`, tabindex: '-1' }, picture(b.building),
      h('div', { class: 'tells' }, h('div', { class: 'name' }, h('h3', {}, term(name, joinTips(TIPS[b.building]), true)), pips(b, b === up)), b.does && h('p', { text: b.does }),
        next ? h('p', { class: 'then' }, h('b', { text: `Level ${next.level}` }), ` ${next.does}`) : h('p', { class: 'quiet', text: b.level ? 'It goes no higher here.' : 'It cannot be built here.' }),
        next && next.ok !== true && next.ok !== shared && b !== up && h('p', { class: 'why', text: next.ok })), build);
  };
  return h('section', { class: 'panel build' }, head,
    going, shared ? h('p', { class: work ? 'why busy' : 'why', text: shared }) : free > 0 && !work && waits.length > 0 && h('p', { class: 'why', text: `Room for ${num(free)} more. What you build stays.` }),
    h('div', { class: 'tiles' }, ...all.map(tile)), h('ul', { class: 'sites' }, ...all.map(card)));
}
