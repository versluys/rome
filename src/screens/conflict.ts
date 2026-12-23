// Two devices played on from the same save. The player sees both copies and picks. Neither is dropped
// without his word.
import type { SaveMeta } from '../shared/campaign';
import { ask } from './dialog';
import { dateText, recordText, saveTitle, seasonText, whoText } from './words';
import { h } from '../ui/aar/dom';

export type Pick = 'mine' | 'theirs' | 'both';

/** `playing`: the campaign on the map right now is this device's copy. */
export function conflictChoices(playing: boolean): readonly { readonly value: Pick; readonly label: string; readonly says: string }[] {
  return [
    { value: 'both', label: 'Keep both', says: playing ? 'You play on here. The other copy becomes a save of its own.' : 'The other copy becomes a save of its own.' },
    { value: 'mine', label: 'Keep this device\'s', says: 'The other copy is replaced.' },
    { value: 'theirs', label: 'Keep the other\'s', says: playing ? 'This copy is replaced, and you go back to the title to continue from the other.' : 'This copy is replaced.' },
  ];
}

const copy = (heading: string, m: SaveMeta): HTMLElement => h('section', { class: 'copy' },
  h('h3', { text: heading }),
  h('b', { text: seasonText(m.summary.turn) }),
  h('span', { text: whoText(m.summary) }), h('span', { text: recordText(m.summary) }),
  h('span', { class: 'quiet', text: `${saveTitle(m)}, ${dateText(m.savedAt)}` }));

export async function askConflict(host: HTMLElement, mine: SaveMeta, theirs: SaveMeta, playing: boolean): Promise<Pick> {
  const options = conflictChoices(playing);
  const pick = await ask(host, {
    title: 'Two devices played on from this save',
    body: [
      h('div', { class: 'copies' }, copy('This device', mine), copy('The other device', theirs)),
      h('ul', {}, ...options.map(o => h('li', {}, h('b', { text: `${o.label}: ` }), o.says))),
    ],
    buttons: options.map((o, i) => ({ value: o.value, label: o.label, look: i ? undefined : 'main' })),
    must: true,
  });
  return pick ?? 'both'; // Only if the browser closes the dialog itself: the answer that loses nothing.
}
