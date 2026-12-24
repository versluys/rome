// What the panel of a city and that of the realm share (#306): numbers in words, his places in one order, the
// purse, and the account lines. Every number comes from the engine; nothing here knows a rule.
import { TYPES } from '../data/units';
import type { AccountLine, CampaignView, CityView, PlaceId, PlaceView, RealmView } from '../shared/campaign';
import type { FactionCode } from '../shared/hexmap';
import { h } from '../ui/aar/dom';
import { term } from '../ui/tip';
import { button, keyed } from './page';

/** 1,298 */
export const num = (n: number): string => Math.abs(n).toLocaleString('en-US');
/** +1,298, with a real minus sign, and 0 as it is. */
export const signed = (n: number): string => `${n < 0 ? '\u2212' : n ? '+' : ''}${num(n)}`;
export const many = (n: number, one: string, more = `${one}s`): string => `${num(n)} ${n === 1 ? one : more}`;
export const sum = (lines: readonly AccountLine[]): number => lines.reduce((n, l) => n + l.amount, 0);

const types: Readonly<Record<string, { readonly label: string; readonly men: number } | undefined>> = TYPES;
/** "Heavy Infantry". */
export const unitLabel = (t: string): string => types[t]?.label ?? t;
/** How many men it has when nobody is missing. */
export const fullMen = (t: string): number => types[t]?.men ?? 0;

/** A section's heading, where the keyboard goes when the button it was on is gone. */
export const heading = (text: string, key: string): HTMLElement => h('h2', { 'data-k': key, tabindex: '-1', text });

// ---- his places ----

export interface Holding { readonly at: PlaceView; readonly city: CityView; /** Units it could start now. */ readonly can: number; readonly free: number }

export function holding(view: CampaignView, at: PlaceView): Holding | null {
  const city = view.books.city(at.id);
  return city && { at, city, can: city.training.length < city.slots ? city.offers.filter(o => o.ok === true).length : 0, free: Math.max(0, city.slots - city.training.length) };
}
/** Capitals first, the biggest at the top, then the towns. It is the same all through a turn, so Next never jumps about. */
export function holdings(view: CampaignView, player: FactionCode): Holding[] {
  return [...view.books.places().values()].filter(p => p.faction === player).flatMap(p => holding(view, p) ?? [])
    .sort((a, b) => Number(a.at.kind === 'town') - Number(b.at.kind === 'town') || b.city.slots - a.city.slots || (a.at.name < b.at.name ? -1 : 1));
}
/** The neighbours in that order, round and round, and the next one that can train somebody now. */
export function around(all: readonly Holding[], id: PlaceId): { readonly before?: Holding; readonly after?: Holding; readonly free?: Holding } {
  const i = all.findIndex(x => x.at.id === id), rest = [...all.slice(i + 1), ...all.slice(0, i)];
  return { before: rest[rest.length - 1], after: rest[0], free: rest.find(x => x.can > 0) };
}

// ---- coin and grain ----

/** Grain that is not there at the end of the turn. The contract has no such number yet, only a line of the account with this name. */
export const missing = (r: RealmView): number => r.grain.find(l => l.label === 'Missing')?.amount ?? 0;
/** What he has and what the end of the turn adds or takes, as on the map's bar. When grain runs out it is what he would need, not what there is. `open`: it leads to his realm. */
export function purse(r: RealmView, open?: () => void): HTMLElement {
  const part = (n: number, name: string, change: number, low = false) => h('span', { class: low ? 'low' : '' }, h('b', { text: num(n) }), ` ${name} `, h('i', { text: signed(change) }));
  const parts = [part(r.treasury.coin, 'coin', sum(r.coin)), part(r.treasury.grain, 'grain', sum(r.grain) - missing(r), r.starving > 0)];
  if (!open) return h('div', { class: 'purse' }, ...parts);
  const b = keyed(button('', open, 'purse'), 'purse', 'What you have, and what the end of this turn adds or takes. Press it for your taxes, grain and all your cities.');
  b.append(...parts);
  return b;
}

/** An account: the change, then every line with its meaning behind the word. */
const account = (title: string, lines: readonly AccountLine[]): HTMLElement => h('div', { class: 'account' },
  h('h3', {}, title, h('b', { text: signed(sum(lines)) })),
  h('ul', {}, ...lines.map(l => h('li', {}, l.tip ? term(l.label, l.tip, true) : l.label, h('span', { text: signed(l.amount) })))));

export const accounts = (coin: readonly AccountLine[], grain: readonly AccountLine[]): HTMLElement => h('section', { class: 'panel' }, h('h2', { text: 'Next turn' }), h('div', { class: 'two' }, account('Coin', coin), account('Grain', grain)));

/**
 * How much more grain the granaries take. The contract has no such number yet, so this asks the engine for more
 * than any granary holds and reads the answer, which changes nothing. `words` is that answer. If the wording ever
 * changes, `room` is missing and the panel offers only the fixed amounts (tests/screens/household.test.ts).
 */
export function askRoom(view: CampaignView): { readonly room?: number; readonly words: string } {
  const words = view.keep({ kind: 'buyGrain', grain: 10_000_000 });
  if (words === true) return { words: '' };
  const room = /room for (\d+)/.exec(words)?.[1];
  return { words, ...(room ? { room: Number(room) } : {}) };
}
