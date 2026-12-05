// Tiny DOM helper for the survey screens. Owned by the Render / UI agent.

type Child = Node | string | null | undefined | false;
type Props = Record<string, string | boolean | number | ((e: Event) => void) | undefined>;

/** Creates an element. Props starting with "on" become listeners; text is always set as text, never HTML. */
export function h<K extends keyof HTMLElementTagNameMap>(tag: K, props: Props = {}, ...children: Child[]): HTMLElementTagNameMap[K] {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (v === undefined || v === false) continue;
    if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2), v);
    else if (k === 'class') el.className = String(v);
    else if (k === 'text') el.textContent = String(v);
    else if (v === true) el.setAttribute(k, '');
    else el.setAttribute(k, String(v));
  }
  for (const c of children) if (c !== null && c !== undefined && c !== false) el.append(c);
  return el;
}

export const byId = <T extends HTMLElement = HTMLElement>(id: string): T | null => document.getElementById(id) as T | null;

/** Calls `fn(visible)` now and whenever the element's "hide" class changes. */
export function watchShown(el: HTMLElement, fn: (visible: boolean) => void): void {
  let last = !el.classList.contains('hide');
  fn(last);
  new MutationObserver(() => {
    const now = !el.classList.contains('hide');
    if (now !== last) { last = now; fn(now); }
  }).observe(el, { attributes: true, attributeFilter: ['class'] });
}
