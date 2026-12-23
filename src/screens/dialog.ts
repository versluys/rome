// A question over the page. The browser's own <dialog> keeps the keyboard inside it and gives the focus back.
import { h } from '../ui/aar/dom';

export interface Question<T extends string> {
  readonly title: string;
  readonly body?: readonly (Node | string)[];
  readonly buttons: readonly { readonly value: T; readonly label: string; readonly look?: 'main' | 'danger' }[];
  /** No way out except by one of the buttons. */
  readonly must?: boolean;
}

/** The button picked, or null when the player backed out. */
export function ask<T extends string>(host: HTMLElement, q: Question<T>): Promise<T | null> {
  return new Promise(done => {
    let picked: T | null = null;
    const heading = h('h2', { id: 'sgAsk', text: q.title });
    const box = h('dialog', { 'aria-labelledby': 'sgAsk', class: q.must ? 'must' : '' }, heading,
      ...(q.body ?? []).map(b => (typeof b === 'string' ? h('p', { text: b }) : b)),
      h('div', { class: 'row end' }, ...q.buttons.map(b => h('button', { type: 'button', class: b.look ?? '', text: b.label, onclick: () => { picked = b.value; box.close(); } })),
        !q.must && h('button', { type: 'button', text: 'Cancel', autofocus: q.buttons.some(b => b.look === 'danger'), onclick: () => box.close() })));
    box.addEventListener('cancel', e => { if (q.must) e.preventDefault(); });
    box.addEventListener('close', () => { box.remove(); done(picked); });
    host.append(box);
    box.showModal();
  });
}

export const dialogOpen = (host: HTMLElement): boolean => host.querySelector('dialog[open]') !== null;
