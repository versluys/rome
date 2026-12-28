// The styles of a large screen (#63), and the word on the page that turns them on. The battle's page puts them there from its
// first moment, so that the cover has that look too.
import ridge from '../../../../assets/paintings/ridge.webp?url';
import stone from '../../../screens/stone.svg?url';
import css from './desk.css?raw';
import { WIDE } from './fit';
import { SIGNS } from './signs';

export const isWide = (): boolean => typeof matchMedia === 'function' && matchMedia(WIDE).matches;

const picture = (d: string): string => `url("data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 32 32" fill="none" stroke="#000" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="${d}"/></svg>`)}")`;

export function dressWide(root: HTMLElement, gone: AbortSignal): void {
  const style = document.createElement('style'), set = (): void => { document.body.classList.toggle('wide', isWide()); };
  style.textContent = css; root.prepend(style);
  root.style.setProperty('--grain', `url("${stone}")`); root.style.setProperty('--ridge', `url("${ridge}")`);
  for (const [id, d] of Object.entries(SIGNS)) for (const b of root.querySelectorAll<HTMLElement>(`#${id},[data-pre="${id}"]`)) b.style.setProperty('--sign', picture(d));
  set(); matchMedia(WIDE).addEventListener('change', set, { signal: gone });
}
