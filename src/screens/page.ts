// What every screen under the title is made of: a way back, a heading, the content, and a bar at the bottom.
import { h } from '../ui/aar/dom';
import { mark } from '../ui/tip';

export interface Page {
  readonly title: string;
  /** Where the Back button leads, in words. */
  readonly backLabel: string;
  readonly body: readonly Node[];
  /** For a panel over the map: its own class, which also keeps the way back in sight while it scrolls. */
  readonly cls?: string;
  /** A few words under the heading. */
  readonly under?: string;
  /** At the right end of the top bar. */
  readonly tools?: readonly Node[];
  /** Why the last order was refused. Under the bar, always in sight. */
  readonly wrong?: string;
  /** Stays in sight at the bottom while the rest scrolls. */
  readonly foot?: Node;
}

export type Button = HTMLButtonElement;
export const button = (label: string, onclick: () => void, look = ''): Button => h('button', { type: 'button', class: look, text: label, onclick });
/** A button the keyboard finds again after the page is drawn anew (App.again). The part of `key` before the first colon names its section. */
export function keyed(b: Button, key: string, tip?: string): Button { b.setAttribute('data-k', key); if (tip) b.setAttribute('data-tip', tip); return b; }
/** Something with a mark beside it that explains it (#300). The screen says what is, never how it works. Outside a label or a heading, so that neither is read with it. */
export const explained = (what: Node, tip: string | undefined, cls = ''): Node => (tip ? h('div', { class: `about ${cls}`.trim() }, what, mark(tip)) : what);
/** A line that says what is wrong. Read aloud when it fills. */
export const trouble = (): HTMLElement => h('p', { class: 'trouble', role: 'alert' });

export function pageNodes(p: Page, back: () => void): Node[] {
  return [
    h('header', { class: `top ${p.cls ?? ''}`.trim() }, keyed(button(p.backLabel, back, 'back'), 'back'), h('h1', { tabindex: '-1' }, p.title, p.under && h('small', { text: p.under })), ...(p.tools ?? []), p.wrong && h('p', { class: 'trouble', role: 'alert', text: p.wrong })),
    h('main', { class: p.cls }, ...p.body),
    ...(p.foot ? [p.foot] : []),
  ];
}
