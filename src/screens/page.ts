// What every screen under the title is made of: a way back, a heading, the content, and a bar at the bottom.
import { h } from '../ui/aar/dom';
import { mark } from '../ui/tip';

export interface Page {
  readonly title: string;
  /** Where the Back button leads, in words. */
  readonly backLabel: string;
  readonly body: readonly Node[];
  /** Stays in sight at the bottom while the rest scrolls. */
  readonly foot?: Node;
}

export type Button = HTMLButtonElement;
export const button = (label: string, onclick: () => void, look = ''): Button => h('button', { type: 'button', class: look, text: label, onclick });
/** Something with a mark beside it that explains it (#300). The screen says what is, never how it works. Outside a label or a heading, so that neither is read with it. */
export const explained = (what: Node, tip: string | undefined, cls = ''): Node => (tip ? h('div', { class: `about ${cls}`.trim() }, what, mark(tip)) : what);
/** A line that says what is wrong. Read aloud when it fills. */
export const trouble = (): HTMLElement => h('p', { class: 'trouble', role: 'alert' });

export function pageNodes(p: Page, back: () => void): Node[] {
  return [
    h('header', { class: 'top' }, button(p.backLabel, back, 'back'), h('h1', { tabindex: '-1', text: p.title })),
    h('main', {}, ...p.body),
    ...(p.foot ? [p.foot] : []),
  ];
}
