// The least of a web page that the screens need, so they can be tested without a browser. It keeps text as text:
// setting HTML in any way throws. How the screens look is checked in a real browser, with screenshots.
export class FakeEl {
  readonly attrs: Record<string, string> = {};
  readonly kids: (FakeEl | string)[] = [];
  readonly heard: Record<string, ((e: unknown) => void)[]> = {};
  className = ''; value = ''; checked = false; disabled = false; hidden = false;
  readonly classList = { toggle: () => undefined };
  constructor(readonly tag: string) {}
  setAttribute(k: string, v: string): void { this.attrs[k] = v; }
  private over: FakeEl | null = null;
  append(...n: (FakeEl | string)[]): void { this.kids.push(...n); for (const k of n) if (typeof k !== 'string') k.over = this; }
  remove(): void { const at = this.over?.kids.indexOf(this) ?? -1; if (at >= 0) this.over!.kids.splice(at, 1); }
  replaceChildren(...n: (FakeEl | string)[]): void { this.kids.length = 0; this.append(...n); }
  addEventListener(t: string, f: (e: unknown) => void): void { (this.heard[t] ??= []).push(f); }
  focus(): void { /* nothing to see */ }
  /** How often the page scrolled to it. */
  scrolledTo = 0;
  scrollIntoView(): void { this.scrolledTo++; }
  fire(t: string): void { for (const f of this.heard[t] ?? []) f({ preventDefault: () => undefined }); }
  get textContent(): string { return this.kids.map(k => (typeof k === 'string' ? k : k.textContent)).join(''); }
  set textContent(t: string) { this.replaceChildren(...(t ? [t] : [])); }
  set innerHTML(_: string) { throw new Error('a screen set HTML'); }
  set outerHTML(_: string) { throw new Error('a screen set HTML'); }
  insertAdjacentHTML(): void { throw new Error('a screen set HTML'); }
  /** Itself and everything inside it. */
  all(tag?: string): FakeEl[] { return [this as FakeEl, ...this.kids.flatMap(k => (typeof k === 'string' ? [] : k.all()))].filter(e => !tag || e.tag === tag); }
  button(label: string): FakeEl { const b = this.all('button').find(x => x.textContent.startsWith(label)); if (!b) throw new Error(`no button ${label}`); return b; }
}

/** Puts the fake page in place and returns what undoes it. */
export function fakePage(): () => void {
  const g = globalThis as { document?: unknown }, old = g.document;
  g.document = { createElement: (t: string) => new FakeEl(t), createElementNS: (_: string, t: string) => new FakeEl(t) };
  return () => { g.document = old; };
}
/** A page's nodes under one roof. */
export const whole = (nodes: readonly unknown[]): FakeEl => { const e = new FakeEl('div'); e.append(...(nodes as FakeEl[])); return e; };
/** Lets every promise that is ready run on. */
export const settle = (): Promise<void> => new Promise(r => setTimeout(r, 0));
