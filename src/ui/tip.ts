// The one tooltip of the game (#300). Eric, Dec 23: "all the explanatory text needs to be in tooltips and not on
// the UI". The screen says what is; how it works is behind an element that carries `data-tip`:
//
//   <button data-tip="Hold formation. Never chase.">Guard</button>    a button: point at it, or reach it with Tab
//   term('24.0', 'What is left of this turn.')                        a word or number with dots under it
//   mark('Click a hex to march there.')                               the small round "i"
//
// Mouse: it shows after a short rest on the element, and at once when another one was just open. Keyboard: at once
// when Tab reaches the element. Finger: a tap on a mark or a dotted word, and any tap closes it. A finger cannot
// ask a button without pressing it, so each panel has one mark that also says what its buttons do.
// Escape closes it, and only it.
//
// It never opens by itself, never covers what it explains and never leaves the window (`placeTip`). The text is
// tied to its element with aria-describedby, and read aloud when it opens.
// In a text, "\n" starts a paragraph, and what stands before a tab is its bold beginning: "Split off\tThey ...".
// A tip is made from what its panel knows, so in a campaign it can tell no more than the panel (the fog of war).

/** The words of several tips under one mark. Repeats and empty ones are left out. */
export const joinTips = (...tips: readonly (string | undefined | false | null)[]): string => [...new Set(tips.filter(Boolean).flatMap(t => (t as string).split('\n')))].join('\n');

const esc = (t: string): string => t.replace(/[&<>"\n\t]/g, c => `&#${c.charCodeAt(0)};`);
/** The attribute, for a page made of strings. Nothing for no tip. */
export const tipAttr = (tip: string | undefined): string => (tip ? ` data-tip="${esc(tip)}"` : '');
export const markHtml = (tip: string | undefined): string => (tip ? `<span class="tipm" role="button" tabindex="0" aria-label="What this means"${tipAttr(tip)}></span>` : '');
/** A word or a number with its meaning behind it. `focus`: Tab stops here, for a place without a mark. */
export const termHtml = (text: string, tip: string | undefined, focus = false): string => (tip ? `<span class="tipt"${focus ? ' tabindex="0"' : ''}${tipAttr(tip)}>${esc(text)}</span>` : esc(text));

const span = (cls: string, tip: string, focus: boolean): HTMLElement => { const s = document.createElement('span'); s.className = cls; if (focus) s.setAttribute('tabindex', '0'); s.setAttribute('data-tip', tip); return s; };
export function mark(tip: string, label = 'What this means'): HTMLElement { const s = span('tipm', tip, true); s.setAttribute('role', 'button'); s.setAttribute('aria-label', label); return s; }
export function term(text: string, tip: string, focus = false): HTMLElement { const s = span('tipt', tip, focus); s.textContent = text; return s; }

// ---- where it goes ----

export interface Box { readonly x: number; readonly y: number; readonly w: number; readonly h: number }
export interface Placed { readonly side: 'above' | 'below' | 'right' | 'left'; readonly x: number; readonly y: number; /** Less than its own height when it fits on no side whole: then it scrolls. */ readonly h: number }
/** Between it and what it explains, px. */
const GAP = 8;
/** Beside `at` and inside `win`: over it if there is room, else under it, else beside it, else where there is most room. `avoid`: what he looks at as well, so of the sides with room the one that covers least of it. */
export function placeTip(at: Box, tip: { readonly w: number; readonly h: number }, win: Box, avoid: readonly Box[] = []): Placed {
  const right = win.x + win.w, foot = win.y + win.h, w = Math.min(tip.w, win.w), into = (v: number, lo: number, hi: number): number => Math.max(lo, Math.min(hi, v));
  const x = into(at.x + at.w / 2 - w / 2, win.x, right - w), above = at.y - GAP - win.y, below = foot - (at.y + at.h + GAP);
  if (avoid.length && tip.h <= win.h) {
    const mid = into(at.y + at.h / 2 - tip.h / 2, win.y, foot - tip.h), sides: Placed[] = [];
    if (tip.h <= above) sides.push({ side: 'above', x, y: at.y - GAP - tip.h, h: tip.h });
    if (tip.h <= below) sides.push({ side: 'below', x, y: at.y + at.h + GAP, h: tip.h });
    if (at.x + at.w + GAP + w <= right) sides.push({ side: 'right', x: at.x + at.w + GAP, y: mid, h: tip.h });
    if (at.x - GAP - w >= win.x) sides.push({ side: 'left', x: at.x - GAP - w, y: mid, h: tip.h });
    // Beside it, and past what lies right there.
    const near = avoid.filter(b => b.y < mid + tip.h && b.y + b.h > mid && b.x < at.x + at.w + GAP && b.x + b.w > at.x - GAP), l = Math.min(at.x, ...near.map(b => b.x)) - GAP - w, r = Math.max(at.x + at.w, ...near.map(b => b.x + b.w)) + GAP;
    if (r + w <= right) sides.push({ side: 'right', x: r, y: mid, h: tip.h });
    if (l >= win.x) sides.push({ side: 'left', x: l, y: mid, h: tip.h });
    const hides = (p: Placed): number => avoid.reduce((n, b) => n + Math.max(0, Math.min(p.x + w, b.x + b.w) - Math.max(p.x, b.x)) * Math.max(0, Math.min(p.y + p.h, b.y + b.h) - Math.max(p.y, b.y)), 0);
    if (sides.length) return sides.reduce((a, b) => (hides(b) < hides(a) ? b : a));
  }
  if (tip.h <= above) return { side: 'above', x, y: at.y - GAP - tip.h, h: tip.h };
  if (tip.h <= below) return { side: 'below', x, y: at.y + at.h + GAP, h: tip.h };
  const y = into(at.y + at.h / 2 - tip.h / 2, win.y, foot - tip.h);
  if (tip.h <= win.h) {
    if (at.x + at.w + GAP + w <= right) return { side: 'right', x: at.x + at.w + GAP, y, h: tip.h };
    if (at.x - GAP - w >= win.x) return { side: 'left', x: at.x - GAP - w, y, h: tip.h };
  }
  return above >= below ? { side: 'above', x, y: win.y, h: Math.max(0, above) } : { side: 'below', x, y: at.y + at.h + GAP, h: Math.max(0, below) };
}

// ---- when it shows ----

/** The mouse rests this long before the first one opens. The next one opens at once, for this long after. */
const REST_MS = 400, NEXT_MS = 400;
/** On the map the mouse is always over something, so it has to rest longer there. */
const SPOT_MS = 700;
/** It stays this long when the mouse leaves, so a gap between two buttons does not make it blink. */
const LINGER_MS = 100;
/** What does something of its own when it is pressed. */
const ACTS = 'button,a[href],input,select,textarea,label,summary,[role=button]';
const ID = 'tip';

const CSS = `
#tip{position:fixed;z-index:2000;left:0;top:0;width:max-content;max-width:min(360px,calc(100vw - 24px));padding:9px 13px;overflow:hidden;border:1px solid #E0A93A;border-radius:6px;background:#1A120C;color:#FFF5E0;box-shadow:0 4px 16px rgba(0,0,0,.55);font:400 16px/1.35 "Alegreya Sans",system-ui,sans-serif;text-align:left;white-space:normal;pointer-events:none;-webkit-user-select:none;user-select:none;scroll-margin:max(8px,env(safe-area-inset-top)) max(8px,env(safe-area-inset-right)) max(8px,env(safe-area-inset-bottom)) max(8px,env(safe-area-inset-left))}
#tip.wide{max-width:min(600px,calc(100vw - 24px))}
#tip.tap{pointer-events:auto;overflow-y:auto;touch-action:pan-y}
#tip[hidden]{display:none!important}
#tip p{margin:0}#tip p+p{margin-top:6px}
#tip b{font-weight:700;color:#FFD373}
.tipm{position:relative;display:inline-flex;align-items:center;justify-content:center;flex:none;box-sizing:border-box;width:20px;height:20px;border:1px solid currentColor;border-radius:50%;color:var(--quiet,#C5BABC);font:italic 700 13px/1 Georgia,serif;vertical-align:middle;cursor:help;touch-action:manipulation;-webkit-user-select:none;user-select:none}
.tipm::before{content:"i"}
.tipm::after{content:"";position:absolute;inset:-6px;border-radius:10px}
@media (pointer:coarse){.tipm::after{inset:-14px}}
.tipm:focus-visible,.tipt:focus-visible{outline:2px solid #FFD373;outline-offset:3px}
.tipm:focus-visible{border-radius:50%}
.tipt{text-decoration:underline dotted;text-decoration-thickness:1px;text-underline-offset:4px;cursor:help}
@media (hover:hover){.tipm:hover,.tipt:hover{color:#FFD373}}
@media (max-height:520px){#tip{font-size:15px;line-height:1.3;padding:8px 12px}}
`;

type How = 'mouse' | 'keys' | 'tap' | 'spot';
const isMark = (el: Element): boolean => el.classList.contains('tipm');

export class Tips {
  private box: HTMLElement | null = null;
  private on: { el: HTMLElement; text: string; how: How; was: string } | null = null;
  private opening = 0; private closing = 0; private frame = 0;
  private wentAt = -Infinity;
  /** What is about to open. */ private next: HTMLElement | null = null;
  /** What the words at the spot should not cover, on the page. */ private avoid: readonly Box[] = [];
  /** The spot on the map the mouse rests on. */ private spot: HTMLElement | null = null;
  /** Pressed or put away with Escape: it stays quiet until the mouse has been elsewhere. */
  private quiet: Element | null = null;
  private described: Element | null = null;
  private mouse = { x: -1, y: -1 };
  /** The last press was not a mouse's. */ private finger = false;
  /** Tab or an arrow key is down, so a new focus is the player's own doing. */ private tabbing = false;
  /** The finger that only closed a tip: nobody else hears of it. */ private eaten: number | null = null; private eatClick = false;

  constructor(private readonly doc: Document, private readonly win: Window & typeof globalThis) {
    const style = doc.createElement('style');
    style.textContent = CSS;
    doc.head.append(style);
    const hear = <K extends keyof WindowEventMap>(kind: K, f: (e: WindowEventMap[K]) => void): void => { win.addEventListener(kind, f, true); };
    hear('pointerout', e => { if (e.pointerType === 'mouse' && !e.relatedTarget) this.leave(); });
    // Moves, not "over": a page that is drawn anew under a mouse at rest opens nothing.
    hear('pointermove', e => { if (e.pointerId === this.eaten) this.stop(e); else if (e.pointerType === 'mouse') this.moved(e); });
    hear('pointerdown', e => this.press(e));
    for (const kind of ['pointerup', 'pointercancel'] as const) hear(kind, e => { if (e.pointerId === this.eaten) { this.eaten = null; this.stop(e); } });
    hear('click', e => this.click(e));
    hear('keydown', e => this.key(e));
    hear('keyup', () => { this.tabbing = false; });
    hear('wheel', () => { if (this.on?.how === 'spot') this.hide(); });
    hear('focusin', e => this.focused(e.target));
    hear('focusout', () => { this.undescribe(); if (this.on?.how === 'keys' || this.on?.how === 'tap') this.hide(); });
    win.addEventListener('blur', () => { this.tabbing = false; this.hide(); });
  }

  /** The element that explains itself at this point of the page. */
  private tipOf(t: EventTarget | null): HTMLElement | null { const el = (t as Element | null)?.closest?.<HTMLElement>('[data-tip]') ?? null; return el?.dataset.tip ? el : null; }
  private stop(e: Event): void { e.preventDefault(); e.stopImmediatePropagation(); }

  private moved(e: PointerEvent): void {
    this.mouse = { x: e.clientX, y: e.clientY };
    const el = this.tipOf(e.target);
    if (el !== this.quiet) this.quiet = null;
    if (!el || el === this.quiet || e.buttons) { this.leave(); return; }
    clearTimeout(this.closing);
    if (this.on?.el === el || this.next === el) return;
    this.wait();
    if (this.on || this.win.performance.now() - this.wentAt < NEXT_MS) { this.show(el, 'mouse'); return; }
    this.next = el;
    this.opening = this.win.setTimeout(() => this.show(el, 'mouse'), REST_MS);
  }
  /** Nothing is about to open any more. */
  private wait(): void { clearTimeout(this.opening); this.next = null; }
  /** The mouse rests on something that is no element, like a hex of the map. `el` stands in its place. Null: it rests no more. */
  rest(el: HTMLElement | null, avoid: readonly Box[] = []): void {
    this.avoid = avoid;
    if (this.on?.how === 'spot') { if (el === this.on.el && this.on.text === el.dataset.tip) return; this.hide(); }
    if (el || this.next === this.spot) this.wait();
    this.spot = this.next = el;
    if (el) this.opening = this.win.setTimeout(() => this.show(el, 'spot'), SPOT_MS);
  }
  private leave(): void {
    if (this.next !== this.spot) this.wait();
    if (this.on?.how !== 'mouse') return;
    clearTimeout(this.closing);
    this.closing = this.win.setTimeout(() => this.hide(), LINGER_MS);
  }

  private press(e: PointerEvent): void {
    const at = e.target as Element | null, el = this.tipOf(at), open = this.on;
    this.finger = e.pointerType !== 'mouse'; this.tabbing = false; this.eatClick = false;
    this.wait();
    if (!this.finger) { if (el && isMark(el)) return; this.quiet = el; this.hide(); return; }
    if (!open) return;
    this.hide();
    // Another mark or a button still does its work. Any other tap was for closing this, and the map must not
    // take it for a march.
    if (el !== open.el && !this.box?.contains(at) && (el || at?.closest?.(ACTS))) return;
    this.eaten = e.pointerId; this.eatClick = true;
    this.stop(e);
  }
  private click(e: MouseEvent): void {
    // The click of the tap that closed it, however late. One from the keyboard or from a program counts no presses.
    if (this.eatClick && e.detail) { this.eatClick = false; this.stop(e); return; }
    const el = this.tipOf(e.target);
    if (!el || !(isMark(el) || (this.finger && !(e.target as Element).closest(ACTS)))) return;
    this.stop(e); // a mark may stand in a label or a button
    this.show(el, this.finger ? 'tap' : 'mouse');
  }

  private key(e: KeyboardEvent): void {
    this.tabbing = e.key === 'Tab' || e.key.startsWith('Arrow');
    this.wait();
    if (e.key === 'Escape' && this.on) { this.quiet = this.on.el; this.hide(); this.stop(e); return; }
    const el = this.tipOf(e.target);
    if (!el || el !== e.target || !isMark(el) || (e.key !== 'Enter' && e.key !== ' ')) return;
    this.stop(e);
    if (e.repeat) return;
    if (this.on?.el === el) this.hide(); else this.show(el, 'keys');
  }
  private focused(t: EventTarget | null): void {
    const el = this.tipOf(t);
    if (!el || this.on?.how === 'tap') return;
    if (this.tabbing) { this.show(el, 'keys', t as Element); return; }
    // The page moved the focus itself, or a screen reader did: the text is there to be read, and nothing opens.
    if (!this.on) { this.write(el.dataset.tip!); this.describe(t as Element); }
  }

  // ---- showing it ----

  private element(): HTMLElement {
    if (this.box) return this.box;
    const box = this.box = this.doc.createElement('div');
    box.id = ID; box.hidden = true;
    box.setAttribute('role', 'tooltip'); box.setAttribute('aria-live', 'polite');
    this.doc.body.append(box);
    return box;
  }
  private write(text: string): void {
    this.element().replaceChildren(...text.split('\n').map(line => {
      const p = this.doc.createElement('p'), k = line.indexOf('\t');
      if (k > 0) { const b = this.doc.createElement('b'); b.textContent = `${line.slice(0, k)}: `; p.append(b); }
      p.append(line.slice(k + 1));
      return p;
    }));
  }
  private describe(el: Element): void { if (el === this.described) return; this.undescribe(); if (!el.hasAttribute('aria-describedby')) { el.setAttribute('aria-describedby', ID); this.described = el; } }
  private undescribe(): void { this.described?.removeAttribute('aria-describedby'); this.described = null; }

  private show(el: HTMLElement, how: How, described: Element = el): void {
    this.wait(); clearTimeout(this.closing);
    const text = el.dataset.tip, box = this.element();
    box.classList.toggle('fire', !!(el.closest('.sierra') ?? el.closest('.campaign'))); // on the screens, the campaign map and in its battles at sea it looks like the panels there (./fire.css)
    if (!text || !el.isConnected) return;
    // Over a question that is open, which lies above everything else on the page.
    const roof = el.closest('dialog[open]') ?? this.doc.body;
    if (box.parentNode !== roof) roof.append(box);
    this.write(text);
    this.on = { el, text, how, was: '' };
    this.describe(described);
    box.classList.toggle('tap', how === 'tap');
    box.hidden = false;
    this.place();
    this.win.cancelAnimationFrame(this.frame);
    this.frame = this.win.requestAnimationFrame(() => this.follow());
  }
  hide(): void {
    this.wait(); clearTimeout(this.closing);
    if (!this.on) return;
    this.on = null;
    this.wentAt = this.win.performance.now();
    this.win.cancelAnimationFrame(this.frame);
    this.undescribe();
    this.box!.hidden = true;
  }

  private place(): void {
    const box = this.box!, on = this.on!, r = on.el.getBoundingClientRect(), w = this.win.innerWidth, h = this.win.innerHeight, was = [r.left, r.top, r.width, r.height, w, h].join();
    if (was === on.was) return;
    on.was = was;
    const s = this.win.getComputedStyle(box), px = (v: string): number => parseFloat(v) || GAP, at: Box = { x: r.left, y: r.top, w: r.width, h: r.height };
    const l = px(s.scrollMarginLeft), t = px(s.scrollMarginTop), inside: Box = { x: l, y: t, w: w - l - px(s.scrollMarginRight), h: h - t - px(s.scrollMarginBottom) };
    let p: Placed;
    box.style.left = box.style.top = '0'; box.style.maxHeight = '';
    box.classList.remove('wide');
    // A mark explains its whole panel, so its words keep off the panel when there is room beyond it.
    // So do the words of a button in a panel that asks for it: they would lie on the buttons beside it (#63).
    const card = on.el.closest(isMark(on.el) ? '.panel' : '[data-tip-clear]')?.getBoundingClientRect(), clear: Box | undefined = card && { ...at, y: card.top, h: card.height };
    const fit = (): Placed => { const b = box.getBoundingClientRect(), size = { w: Math.ceil(b.width), h: Math.ceil(b.height) }, p = clear && placeTip(clear, size, inside); return p && (p.side === 'above' || p.side === 'below') && p.h === size.h ? p : placeTip(at, size, inside, on.how === 'spot' ? this.avoid : []); };
    p = fit();
    const tall = box.getBoundingClientRect().height;
    if (p.h < tall || tall > inside.h * 0.4) { box.classList.add('wide'); p = fit(); }
    box.style.maxHeight = `${p.h}px`; box.style.left = `${p.x}px`; box.style.top = `${p.y}px`;
  }
  /** Every frame while it is open: its element may move, change, or be drawn anew. */
  private follow(): void {
    const on = this.on;
    if (!on) return;
    if (!on.el.isConnected || !on.el.getClientRects().length) {
      // A panel that is drawn again has a new element in the same place.
      const again = on.how === 'mouse' ? this.tipOf(this.doc.elementFromPoint(this.mouse.x, this.mouse.y)) : null;
      if (!again) { this.hide(); return; }
      if (again.dataset.tip !== on.text) { this.show(again, 'mouse'); return; }
      on.el = again; on.was = ''; this.describe(again);
    }
    const text = on.el.dataset.tip;
    if (!text) { this.hide(); return; }
    if (text !== on.text) { this.write(text); on.text = text; on.was = ''; }
    this.place();
    this.frame = this.win.requestAnimationFrame(() => this.follow());
  }
}

let tips: Tips | null = null;
/** Once, before anything else listens to the page, so that the tap or the Escape that closes a tip does nothing more. */
export function installTips(): void { tips ??= new Tips(document, window as Window & typeof globalThis); }
/** See Tips.rest. */
export const restOn = (el: HTMLElement | null, avoid?: readonly Box[]): void => { tips?.rest(el, avoid); };
