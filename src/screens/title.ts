// The title: the name, the campaign, and the pages open to everyone.
import { GAME_NAME, GAME_SUBTITLE, type SaveMeta } from '../shared/campaign';
import { h } from '../ui/aar/dom';
import { joinTips } from '../ui/tip';
import { choices, mayPlay, says, type Choice, type Who } from './access';
import { explained } from './page';
import { seasonText, whoText } from './words';

export const SIGN_IN = `/api/signin?back=${encodeURIComponent('/')}`;
/** Their own pages, outside the menu, with no sign-in (Eric, Dec 22). */
export const OPEN_PAGES: readonly { readonly href: string; readonly label: string; readonly says: string }[] = [
  { href: '/battle', label: 'Sandbox battle', says: 'One battle, with no campaign around it.' },
  { href: '/?view=field', label: 'Battlefields', says: 'The nine places where battles will be fought.' },
  { href: '/?view=map', label: 'The map', says: 'The five states, to look at.' },
];

const LABELS: Readonly<Record<Choice, string>> = {
  continue: 'Continue', new: 'New game', load: 'Load', signin: 'Sign in with Google', again: 'Check again', players: 'Players', settings: 'Settings', signout: 'Sign out',
};

/** Where the three fires burn in the painting behind the title. */
const FIRES = ['left:16.9%;top:45.5%', 'left:30.9%;top:42.5%', 'left:43.9%;top:49%'], FOURTH = 'left:53.1%;top:51.5%';

export interface TitleView {
  readonly who: Who;
  /** The save Continue opens: the first the store lists. */
  readonly latest?: SaveMeta;
  /** He has won a campaign, so the fourth fire burns too. */
  readonly lit?: boolean;
  /** Said once, for example after a campaign was left. */
  readonly notice?: string;
  readonly savesStayHere: boolean;
  pick(c: Exclude<Choice, 'signin'>): void;
}

export function titleNodes(v: TitleView): Node[] {
  const said = says(v.who), alone = v.savesStayHere && mayPlay(v.who) && v.who.status !== 'test', quiet = v.who.status !== 'waiting' && v.who.status !== 'removed' && v.who.status !== 'unavailable';
  const offer = choices(v.who, !!v.latest).map((c, i) => {
    if (c === 'signin') return h('a', { class: 'btn main', href: SIGN_IN, text: LABELS[c] });
    return h('button', { type: 'button', class: i === 0 && c !== 'settings' ? 'main' : '', onclick: () => v.pick(c) }, LABELS[c],
      c === 'continue' && v.latest && h('small', { text: `${whoText(v.latest.summary)}. ${seasonText(v.latest.summary.turn)}` }));
  });
  return [h('main', { class: 'title' },
    h('div', { class: v.lit ? 'dusk lit' : 'dusk', 'aria-hidden': 'true' }, ...(v.lit ? [...FIRES, FOURTH] : FIRES).map(at => h('i', { style: at }))),
    h('div', { class: 'name' }, h('h1', { tabindex: '-1', text: GAME_NAME }), h('p', { text: GAME_SUBTITLE })),
    h('div', { class: 'ways' },
      v.notice && h('p', { class: 'notice', role: 'status', text: v.notice }),
      h('section', { class: 'panel', 'aria-label': 'Campaign' }, explained(h('p', { class: quiet ? 'quiet' : '', text: said.text }), said.tip), alone && explained(h('p', { class: 'quiet', text: 'Saves stay in this browser.' }), 'They do not follow you to another device yet.'), h('div', { class: 'stack' }, ...offer)),
      h('section', { class: 'panel', 'aria-labelledby': 'sgOpen' }, explained(h('h2', { id: 'sgOpen', text: 'Open to everyone' }), joinTips(...OPEN_PAGES.map(p => `${p.label}\t${p.says}`), 'These have pages of their own. Your browser\'s Back button brings you back here.')),
        h('div', { class: 'stack open' }, ...OPEN_PAGES.map(p => h('a', { class: 'btn', href: p.href, 'data-tip': p.says }, p.label))))))];
}
