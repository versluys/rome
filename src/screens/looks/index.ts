// Three looks for Eric to choose from (#327): `/play?look=a`, `b` or `c`. Without it nothing here is loaded and
// the page is as it was.
//   base.css   which part reads which variable, and the states. Shared by all three.
//   a.css      struck: what can be pressed stands proud of the metal, what is picked is struck into it
//   b.css      ledger: no boxes, only ruled lines, ink and notes in the margin
//   c.css      firelight: what can be pressed is warm, what is picked burns, what is off is cold
// When he has picked: delete the other two files, fold the one that is left into screens.css, and delete this file.
export type LookId = 'a' | 'b' | 'c';

const FILES: Readonly<Record<LookId, () => Promise<unknown>>> = { a: () => import('./a.css'), b: () => import('./b.css'), c: () => import('./c.css') };

/** The look the address asks for, or null. */
export function lookOf(search: string): LookId | null {
  const id = new URLSearchParams(search).get('look');
  return id !== null && Object.hasOwn(FILES, id) ? (id as LookId) : null;
}

/** Puts the look on the screens. The map and the battle under them keep theirs: every rule stays out of `.room`. */
export async function wear(root: HTMLElement, search: string): Promise<void> {
  const id = lookOf(search);
  if (!id) return;
  // One after the other: a look comes after the rules it changes.
  await import('./base.css');
  await FILES[id]();
  root.dataset.look = id;
  // Safari on the iPhone shows a pressed button only on a page that listens for touches.
  root.addEventListener('touchstart', () => undefined, { passive: true });
}
