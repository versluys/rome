// The buildings of a city (#352): what stands, what goes up, what could, and how much room is left. Every number and
// sentence comes from the engine. A desktop shows all of them at once. A phone shows a tile for each, and the one he taps under them.
// The stone wall of a capital (#202) is one of them, but it goes round the city and takes no room in it.
import { BUILDINGS, type Building, type BuildingView, type CityView } from '../shared/campaign';
import { h } from '../ui/aar/dom';
import { joinTips, term } from '../ui/tip';
import { BUILDING_ICON } from './building-icons';
import { growingRow, growthRow, stepsOf, type Garden } from './growth';
import { heading, many, num } from './household';
import { button, explained, keyed } from './page';
import { goodsOf, smithLines, type Smith } from './smiths';

export interface Yard {
  /** The one he looks at. Null: none picked, so the first one he can build shows. */
  readonly picked: Building | null;
  pick(b: Building): void;
  erect(b: Building): void;
  /** Stop what goes up, or stop growing. */
  abandon(): void;
  /** Growing takes the same one work of a place. */
  readonly garden: Garden;
  /** To the whole supply chain, from a smithy that stands still. Missing while the map does not tell of it. */
  readonly arsenal?: () => void;
  /** Smithies here that make nothing because the city is full of what they make. That is well. */
  readonly full?: ReadonlySet<Building>;
  /** What the elite still needs here: which building, and a line for its card. */
  readonly elite?: { readonly building: Building; line(): HTMLElement };
}

export const buildingName = (b: Building): string => (b === 'wall' ? 'Stone wall' : b.charAt(0).toUpperCase() + b.slice(1));
export const picture = (b: Building): HTMLElement => h('span', { class: 'pic site-pic', 'aria-hidden': 'true', style: BUILDING_ICON[b] });

const TIPS: Readonly<Record<Building, string>> = {
  wall: 'An enemy who attacks finds the gate shut. He has to break it down with axes or a ram, or dig under the wall until a piece of it falls. Your men and the towers shoot at him meanwhile. Everybody can see that a city has one.\nRoom\tIt goes round the city, so it takes none.',
  barracks: 'Foot soldiers train here. The best of them need level 2, and only a capital can build that.',
  range: 'Men who shoot and throw train here.',
  stables: 'Horsemen train here.',
  foundry: 'Bronze is for the arms of your best men, and for armor. It takes copper and tin that lie in its own city first, and then from the nearest of your cities that your own land joins to this one.',
  forge: 'Arms let men hit harder, and armor keeps more of them alive. You give them to your men in your cities. It takes iron that lies in its own city first, and then from the nearest of your cities that your own land joins to this one.\nLevel 2\tIt makes armor too, which takes bronze besides.',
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
  const { buildings: all, room, work, growth } = c, grows = !!growth?.now, busy = !!work || grows;
  if (!all || !room) return false;
  const up = work ? all.find(b => b.building === work.building) : undefined, waits = all.filter(b => b.next && b !== up);
  // One reason for all of them stands once, over the list.
  // The wall takes no room, so a city that is full may still build it: its reason counts for itself.
  const inside = waits.filter(b => b.building !== 'wall'), [first] = inside.length ? inside : waits, why = first?.next!.ok, shared = typeof why === 'string' && (inside.length > 1 || busy) && inside.every(b => b.next!.ok === why) ? why : '';
  const shown = y.picked ?? (busy ? null : all.find(b => b.next?.ok === true)?.building ?? null), free = room.most - room.used, rising = work && work.building !== 'wall' ? 1 : 0;

  const stones = h('span', { class: 'stones', 'aria-hidden': 'true' }, ...Array.from({ length: room.most }, (_, n) => h('i', { class: n < room.used - rising ? 'full' : n < room.used ? 'up' : '' })));
  const head = explained(h('div', { class: 'headline' }, heading('Buildings', 'building'), h('span', { class: 'fits' }, stones, h('span', {}, h('b', { text: num(room.used) }), ` of ${num(room.most)}`))), PANEL_TIP);

  const total = up?.next?.turns ?? 0;
  const going = work && h('div', { class: 'going' }, picture(work.building), h('div', {}, h('b', { text: work.building === 'wall' ? buildingName('wall') : `${buildingName(work.building)}, level ${work.level}` }), h('small', { text: `Ready in ${many(work.turnsLeft, 'turn')}` }),
    total > 0 && stepsOf(total, work.turnsLeft)),
  (() => { const b = keyed(button('Stop', () => y.abandon()), 'building:stop'); b.setAttribute('aria-label', `Stop building the ${work.building}`); return b; })());

  const smith = (b: BuildingView): Smith | undefined => c.smiths?.find(s => s.building === b.building), full = (b: BuildingView): boolean => !!y.full?.has(b.building), lit = (b: BuildingView): string | false => { const s = smith(b); return !!s && (goodsOf(s.makes).length ? 'works' : full(b) ? 'full' : 'still'); };
  const state = (b: BuildingView): string => [b === up ? 'up' : b.level ? 'stands' : 'bare', lit(b), b.next?.ok === true && 'ready', b.building === shown && 'on'].filter(Boolean).join(' ');
  const tile = (b: BuildingView): HTMLElement => {
    const t = keyed(button('', () => y.pick(b.building), `tile ${b.building === 'wall' ? 'round ' : ''}${state(b)}`), `building:tile:${b.building}`);
    t.setAttribute('aria-pressed', String(b.building === shown));
    t.append(picture(b.building), h('span', {}, buildingName(b.building)), pips(b, b === up));
    const now = lit(b);
    if (now === 'still' || now === 'full') t.setAttribute('aria-label', `${buildingName(b.building)}, level ${b.level}, ${now === 'full' ? 'its stores are full' : 'stands still'}`);
    return t;
  };
  const card = (b: BuildingView): HTMLElement => {
    const { next } = b, name = buildingName(b.building), s = smith(b);
    let build: HTMLElement | false = false;
    if (next && b !== up) {
      const go = keyed(button('Build', () => y.erect(b.building), next.ok === true ? 'main' : ''), `building:erect:${b.building}`);
      go.append(h('small', { text: many(next.coin, 'coin', 'coin') }), h('small', { text: many(next.turns, 'turn') }));
      go.setAttribute('aria-label', `Build ${b.building}, level ${next.level}. ${many(next.coin, 'coin', 'coin')}, ${many(next.turns, 'turn')}`);
      go.disabled = next.ok !== true;
      build = go;
    }
    return h('li', { class: `site ${state(b)}`, 'data-k': `building:${b.building}`, tabindex: '-1' }, picture(b.building),
      h('div', { class: 'tells' }, h('div', { class: 'name' }, h('h3', {}, term(name, joinTips(TIPS[b.building]), true)), pips(b, b === up)), b.does && h('p', { text: b.does }), ...smithLines(s, full(b)),
        next ? h('p', { class: 'then' }, b.building !== 'wall' && h('b', { text: `Level ${next.level}` }), ` ${next.does}`) : h('p', { class: 'quiet', text: b.end ?? 'It goes no higher.' }), y.elite?.building === b.building && y.elite.line(),
        next && next.ok !== true && next.ok !== shared && b !== up && h('p', { class: 'why', text: next.ok }),
        s?.why && !full(b) && y.arsenal && keyed(button('See your arsenal', y.arsenal, 'way'), `building:arsenal:${b.building}`)), build);
  };
  return h('section', { class: 'panel build' }, head,
    going, growth && growingRow(growth, () => y.abandon()), shared ? h('p', { class: busy ? 'why busy' : 'why', text: shared }) : free > 0 && !busy && inside.length > 0 && h('p', { class: 'why spare', text: `Room for ${num(free)} more. What you build stays.` }),
    h('div', { class: 'tiles' }, growthRow(c, y.garden), ...all.map(tile)), h('ul', { class: 'sites' }, ...all.map(card)));
}
