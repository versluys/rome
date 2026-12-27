// The window with the news of the whole campaign (#382): season by season, the newest on top, each line with the colors of
// whom it is about. The lines are the engine's, as he was told them. A press on one shows the place on the map.
import { FACTION_COLORS } from '../render/style/palettes';
import { FACTION_NAMES, FACTIONS, type LogLine } from '../shared/campaign';
import type { FactionCode } from '../shared/hexmap';
import { h } from '../ui/aar/dom';
import { many } from './household';
import { button, keyed, type Page } from './page';
import { seasonText } from './words';

export type About = LogLine['about'];
export interface ChronicleInput {
  readonly log: readonly LogLine[];
  /** What he picked to read. Null: everything. */
  readonly about: About | null; readonly by: FactionCode | null;
  /** How many lines he has unfolded. */
  readonly shown: number;
  pick(about: About | null, by: FactionCode | null): void;
  more(): void;
  /** Close the window and show it on the map. Missing when the map cannot. */
  readonly show?: (hex: string) => void;
}

/** So many lines at first, and with every press on Earlier news. */
export const LINES = 120;
const KINDS: readonly (readonly [About, string])[] = [['war', 'War'], ['move', 'Movements'], ['treaty', 'Treaties'], ['realm', 'Cities'], ['trade', 'Trade']];
const flag = (f: FactionCode, said: boolean): HTMLElement => h('i', { class: 'swatch', style: `--lead:${FACTION_COLORS[f].lead};--trim:${FACTION_COLORS[f].trim}`, ...(said ? { role: 'img', 'aria-label': FACTION_NAMES[f] } : { 'aria-hidden': 'true' }) });

export function chroniclePage(i: ChronicleInput): Page {
  const chip = (key: string, on: boolean, press: () => void, ...what: (Node | string)[]): HTMLElement => { const b = keyed(button('', press, on ? 'picked' : ''), key); b.setAttribute('aria-pressed', String(on)); b.append(...what); return b; };
  const all = i.log.filter(x => (!i.about || x.about === i.about) && (!i.by || x.by === i.by)).reverse(), lines = all.slice(0, i.shown);
  const seasons = new Map<number, LogLine[]>();
  for (const x of lines) seasons.set(x.turn, [...(seasons.get(x.turn) ?? []), x]);
  const line = (x: LogLine): HTMLElement => {
    const { hex } = x, b = hex && i.show ? h('button', { type: 'button', class: 'said', 'data-tip': 'Shows it on the map.', text: x.text, onclick: () => i.show!(hex) }) : h('span', { text: x.text });
    return h('li', x.refused ? { class: 'refused' } : {}, flag(x.by, true), b);
  };
  // Within a season in the order it happened, as he was told it.
  const body = [...seasons].map(([turn, xs]) => h('section', { class: 'season' }, h('h2', { text: seasonText(turn) }), h('ul', {}, ...xs.reverse().map(line))));
  return {
    title: 'News', backLabel: 'Back to map', cls: 'house',
    body: [h('div', { class: 'picks' },
      h('div', { role: 'group', 'aria-label': 'What it is about' }, chip('about:all', !i.about, () => i.pick(null, i.by), 'All'), ...KINDS.map(([k, name]) => chip(`about:${k}`, i.about === k, () => i.pick(k, i.by), name))),
      h('div', { role: 'group', 'aria-label': 'Whom it is about' }, ...FACTIONS.map(f => chip(`by:${f}`, i.by === f, () => i.pick(i.about, i.by === f ? null : f), flag(f, false), FACTION_NAMES[f])))),
    h('div', { class: 'panel chronicle' }, ...(body.length ? body : [h('p', { class: 'quiet', text: i.log.length ? 'No news of this kind.' : 'No news yet.' })]),
      all.length > lines.length && keyed(button(`Earlier news, ${many(all.length - lines.length, 'line')}`, () => i.more()), 'more'))],
  };
}
