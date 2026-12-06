// Typed lookups for the page shell in index.html. Every id the battle view uses must exist there;
// a missing one is a bug in the page, so it throws instead of returning null.

export function $(id: string): HTMLElement {
  const el = document.getElementById(id);
  if (!el) throw new Error(`index.html has no element #${id}`);
  return el;
}

export function $button(id: string): HTMLButtonElement { return $(id) as HTMLButtonElement; }
export function $canvas(id: string): HTMLCanvasElement { return $(id) as HTMLCanvasElement; }

/** Show or hide an element with the hidden attribute. */
export function show(id: string, on: boolean): void { $(id).hidden = !on; }
