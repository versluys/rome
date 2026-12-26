// Load: every save the store knows, newest first, in the order the store gives them.
import type { SaveMeta } from '../shared/campaign';
import { h } from '../ui/aar/dom';
import { button, explained, type Page } from './page';
import { dateText, recordText, saveTitle, seasonText, whoText } from './words';

export type Listed = SaveMeta & { readonly waiting: boolean; readonly note?: string };

export function loadPage(saves: readonly Listed[], backLabel: string, savesStayHere: boolean, on: { load(m: SaveMeta): void; remove(m: SaveMeta): void }): Page {
  const row = (m: Listed): HTMLElement => h('li', { class: 'panel save' },
    h('div', {},
      h('h2', { text: saveTitle(m) }),
      h('p', { text: `${whoText(m.summary)}. ${seasonText(m.summary.turn)}. ${recordText(m.summary)}.` }),
      h('p', { class: 'quiet', text: `Saved ${dateText(m.savedAt)}` }),
      m.waiting && (m.note ? h('p', { class: 'flag', text: `Only on this device so far. ${m.note}` }) : explained(h('p', { class: 'flag', text: 'Only on this device so far.' }), 'It is sent when there is a signal.'))),
    h('div', { class: 'row' },
      h('button', { type: 'button', class: 'main', 'aria-label': `Load ${saveTitle(m)}`, text: 'Load', onclick: () => on.load(m) }),
      h('button', { type: 'button', class: 'danger', 'aria-label': `Delete ${saveTitle(m)}`, text: 'Delete', onclick: () => on.remove(m) })));
  return {
    title: 'Load', backLabel,
    body: [
      ...(savesStayHere ? [h('p', { class: 'quiet', text: 'Saves stay in this browser.' })] : []),
      saves.length ? h('ul', { class: 'saves' }, ...saves.map(row)) : explained(h('p', { text: 'There are no saves yet.' }), 'The game saves by itself when a campaign begins, after your orders and at the end of every turn.'),
    ],
  };
}
