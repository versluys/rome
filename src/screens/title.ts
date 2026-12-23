// The title: the name, the campaign, and the pages open to everyone.
import { GAME_NAME, GAME_SUBTITLE, type SaveMeta } from '../shared/campaign';
import { h } from '../ui/aar/dom';
import { choices, mayPlay, says, type Choice, type Who } from './access';
import { seasonText, whoText } from './words';

export const SIGN_IN = `/api/signin?back=${encodeURIComponent('/play')}`;
/** Their own pages, outside /play, with no sign-in (Eric, Dec 22). */
export const OPEN_PAGES: readonly { readonly href: string; readonly label: string; readonly says: string }[] = [
  { href: '/', label: 'Sandbox battle', says: 'Fight one battle' },
  { href: '/?view=field', label: 'Battlefields', says: 'Look around nine places to fight' },
  { href: '/?view=map', label: 'The map', says: 'Look around the five states' },
];

const LABELS: Readonly<Record<Choice, string>> = {
  continue: 'Continue', new: 'New game', load: 'Load', signin: 'Sign in with Google', again: 'Check again', players: 'Players', settings: 'Settings', signout: 'Sign out',
};

export interface TitleView {
  readonly who: Who;
  /** The save Continue opens: the first the store lists. */
  readonly latest?: SaveMeta;
  /** Said once, for example after a campaign was left. */
  readonly notice?: string;
  readonly savesStayHere: boolean;
  pick(c: Exclude<Choice, 'signin'>): void;
}

export function titleNodes(v: TitleView): Node[] {
  const lines = [...says(v.who), ...(v.savesStayHere && mayPlay(v.who) && v.who.status !== 'test' ? ['Saves stay in this browser for now. They do not follow you to another device yet.'] : [])];
  const offer = choices(v.who, !!v.latest).map((c, i) => {
    if (c === 'signin') return h('a', { class: 'btn main', href: SIGN_IN, text: LABELS[c] });
    return h('button', { type: 'button', class: i === 0 && c !== 'settings' ? 'main' : '', onclick: () => v.pick(c) }, LABELS[c],
      c === 'continue' && v.latest && h('small', { text: `${whoText(v.latest.summary)}. ${seasonText(v.latest.summary.turn)}` }));
  });
  return [h('main', { class: 'title' },
    h('div', { class: 'name' }, h('h1', { tabindex: '-1', text: GAME_NAME }), h('p', { text: GAME_SUBTITLE })),
    h('div', { class: 'ways' },
      v.notice && h('p', { class: 'notice', role: 'status', text: v.notice }),
      h('section', { class: 'panel', 'aria-label': 'Campaign' }, ...lines.map((text, i) => h('p', { class: i || v.who.status === 'player' || v.who.status === 'admin' || v.who.status === 'test' ? 'quiet' : '', text })), h('div', { class: 'stack' }, ...offer)),
      h('section', { class: 'panel', 'aria-labelledby': 'sgOpen' }, h('h2', { id: 'sgOpen', text: 'Open to everyone' }),
        h('div', { class: 'stack' }, ...OPEN_PAGES.map(p => h('a', { class: 'btn', href: p.href }, p.label, h('small', { text: p.says })))),
        h('p', { class: 'quiet', text: 'These have pages of their own. Your browser\'s Back button brings you back here.' }))))];
}
