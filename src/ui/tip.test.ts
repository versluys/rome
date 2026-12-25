// The one tooltip (#300), on a page that is only a tree of boxes: when it opens, what closes it, what hears of
// the press that closed it, and where it goes. How it looks is checked in a real browser, with screenshots.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { joinTips, markHtml, placeTip, termHtml, Tips, type Box } from './tip';

class El {
  parentNode: El | null = null; kids: (El | string)[] = []; dataset: Record<string, string> = {}; hidden = false; id = '';
  style: Record<string, string> = {}; rect = { left: 0, top: 0, width: 0, height: 0 };
  private attrs = new Map<string, string>(); private names = new Set<string>();
  readonly classList = { contains: (c: string) => this.names.has(c), add: (c: string) => void this.names.add(c), remove: (c: string) => void this.names.delete(c), toggle: (c: string, on: boolean) => void (on ? this.names.add(c) : this.names.delete(c)) };
  constructor(readonly tag: string, cls = '', tip?: string, rect?: readonly [number, number, number, number]) { if (cls) this.names.add(cls); if (tip) this.dataset.tip = tip; if (cls === 'tipm') this.attrs.set('role', 'button'); if (rect) this.rect = { left: rect[0], top: rect[1], width: rect[2], height: rect[3] }; }
  setAttribute(k: string, v: string): void { this.attrs.set(k, v); } removeAttribute(k: string): void { this.attrs.delete(k); } hasAttribute(k: string): boolean { return this.attrs.has(k); } attr(k: string): string | undefined { return this.attrs.get(k); }
  append(...n: (El | string)[]): void { for (const e of n) { if (e instanceof El) { e.remove(); e.parentNode = this; } this.kids.push(e); } }
  remove(): void { const p = this.parentNode; if (p) p.kids = p.kids.filter(e => e !== this); this.parentNode = null; }
  replaceChildren(...n: El[]): void { this.kids = []; this.append(...n); }
  get text(): string { return this.kids.map(k => (typeof k === 'string' ? k : k.text)).join(this.id === 'tip' ? '\n' : ''); } set textContent(t: string) { this.kids = [t]; }
  get isConnected(): boolean { return this === body || !!this.parentNode?.isConnected; }
  getClientRects(): unknown[] { return this.isConnected && !this.hidden ? [1] : []; }
  getBoundingClientRect() { return { ...this.rect, right: this.rect.left + this.rect.width, bottom: this.rect.top + this.rect.height }; }
  contains(o: El | null): boolean { for (let e = o; e; e = e.parentNode) if (e === this) return true; return false; }
  closest(sel: string): El | null {
    const hit = (e: El) => sel.split(',').some(s => { if (s.startsWith('.')) return e.names.has(s.slice(1)); const m = /^(\w*)(?:\[([\w-]+)(?:=(\w+))?\])?$/.exec(s)!; return (!m[1] || m[1] === e.tag) && (!m[2] || (m[2] === 'data-tip' ? 'tip' in e.dataset : m[3] ? e.attrs.get(m[2]) === m[3] : e.attrs.has(m[2]))); });
    for (let e: El | null = this; e; e = e.parentNode) if (hit(e)) return e;
    return null;
  }
}
let body: El, heard: Map<string, ((e: unknown) => void)[]>, frames: (() => void)[], under: El | null, tips: Tips;
const SIZE = { width: 300, height: 60 };
/** What the page's own listeners would have heard. */
let passed: string[];
function fire(type: string, target: El, more: object = {}): void {
  let stopped = false;
  const e = { target, type, key: '', pointerType: 'mouse', pointerId: 1, buttons: 0, clientX: 0, clientY: 0, relatedTarget: body, preventDefault: () => undefined, stopImmediatePropagation: () => { stopped = true; }, ...more };
  for (const f of heard.get(type) ?? []) if (!stopped) f(e);
  if (!stopped) passed.push(type);
}
const tip = (): El | undefined => body.closest('body')!.kids.concat(body.kids.flatMap(k => (k instanceof El ? k.kids : []))).find((k): k is El => k instanceof El && k.id === 'tip');
const shown = (): string | null => { const t = tip(); return t && !t.hidden ? t.text : null; };
const point = (el: El, ms = 0): void => { fire('pointermove', el); vi.advanceTimersByTime(ms); };
const tap = (el: El): void => { passed = []; for (const t of ['pointerdown', 'pointerup', 'click']) fire(t, el, { pointerType: 'touch', detail: 1 }); };
const frame = (): void => { const f = frames; frames = []; for (const g of f) g(); };

let button: El, other: El, mark: El, map: El, dotted: El;
beforeEach(() => {
  vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'performance'] });
  body = new El('body'); heard = new Map(); frames = []; passed = []; under = null;
  const doc = { body, head: new El('head'), createElement: (t: string) => { const e = new El(t); if (t === 'div') e.rect = { left: 0, top: 0, ...SIZE }; return e; }, elementFromPoint: () => under };
  const win = { addEventListener: (t: string, f: (e: unknown) => void) => { heard.set(t, [...(heard.get(t) ?? []), f]); }, setTimeout: (f: () => void, ms: number) => setTimeout(f, ms), performance, requestAnimationFrame: (f: () => void) => frames.push(f), cancelAnimationFrame: () => { frames = []; }, innerWidth: 844, innerHeight: 390, getComputedStyle: () => ({ scrollMarginLeft: '8px', scrollMarginTop: '8px', scrollMarginRight: '8px', scrollMarginBottom: '8px' }) };
  tips = new Tips(doc as unknown as Document, win as never);
  button = new El('button', '', 'Hold the line.', [400, 300, 80, 44]); other = new El('button', '', 'Run.', [490, 300, 80, 44]); mark = new El('span', 'tipm', 'Tap a hex.', [300, 310, 20, 20]); dotted = new El('span', 'tipt', 'Slowed by hills.', [100, 310, 60, 16]); map = new El('canvas');
  body.append(map, button, other, mark, dotted);
});
afterEach(() => { vi.useRealTimers(); });

describe('with a mouse', () => {
  it('opens after a short rest and closes soon after the mouse has left', () => {
    point(button, 200);
    expect(shown()).toBeNull();
    point(button, 250); // still the same rest: moving along on it does not start it again
    expect(shown()).toBe('Hold the line.');
    expect(button.attr('aria-describedby')).toBe('tip');
    point(map); expect(shown()).toBe('Hold the line.');
    vi.advanceTimersByTime(150);
    expect(shown()).toBeNull();
    expect(button.attr('aria-describedby')).toBeUndefined();
  });
  it('does not blink on the way from one thing to the next', () => {
    point(button, 500);
    point(map, 50); point(other);
    expect(shown()).toBe('Run.');
    vi.advanceTimersByTime(1000);
    expect(shown()).toBe('Run.');
  });
  it('opens nothing when the mouse only passes, or when the page changes under a mouse at rest', () => {
    point(button, 100); point(map, 1000);
    expect(shown()).toBeNull();
    fire('pointerover', other); vi.advanceTimersByTime(1000);
    expect(shown()).toBeNull();
  });
  it('is quiet about a button that was pressed until the mouse has been elsewhere, and keeps the press', () => {
    point(button, 500);
    passed = [];
    fire('pointerdown', button); fire('click', button); point(button, 1000);
    expect(shown()).toBeNull();
    expect(passed).toEqual(['pointerdown', 'click', 'pointermove']);
    point(map, 600); point(button, 500);
    expect(shown()).toBe('Hold the line.');
  });
  it('stays with a panel that is drawn again, and follows its words', () => {
    point(button, 500);
    const again = new El('button', '', 'Hold the line.', [400, 280, 80, 44]);
    button.remove(); body.append(again); under = again; frame();
    expect(shown()).toBe('Hold the line.');
    again.dataset.tip = 'Hold it still.'; frame();
    expect(shown()).toBe('Hold it still.');
    again.remove(); under = map; frame();
    expect(shown()).toBeNull();
  });
  it('opens at a spot on the map only when the mouse rests there', () => {
    const spot = new El('div', '', 'Slowed by hills.', [200, 100, 44, 44]);
    body.append(spot);
    const at = spot as unknown as HTMLElement;
    for (let i = 0; i < 20; i++) { point(map, 100); tips.rest(at); }
    expect(shown()).toBeNull();
    vi.advanceTimersByTime(800);
    expect(shown()).toBe('Slowed by hills.');
    point(map, 300); tips.rest(at); // on along the same hex
    expect(shown()).toBe('Slowed by hills.');
    tips.rest(null);
    expect(shown()).toBeNull();
  });
});

describe('with the keyboard', () => {
  it('opens at once when Tab reaches it, and closes when the focus goes on', () => {
    fire('keydown', body, { key: 'Tab' }); fire('focusin', button);
    expect(shown()).toBe('Hold the line.');
    fire('focusout', button);
    expect(shown()).toBeNull();
  });
  it('does not open when the page moves the focus itself, but the words are there to be read', () => {
    fire('focusin', button); vi.advanceTimersByTime(1000);
    expect(shown()).toBeNull();
    expect(button.attr('aria-describedby')).toBe('tip');
    expect(tip()!.text).toBe('Hold the line.');
  });
  it('closes on Escape, which then does nothing else, and the next one does', () => {
    point(button, 500); passed = [];
    fire('keydown', body, { key: 'Escape' });
    expect([shown(), passed]).toEqual([null, []]);
    point(button, 1000);
    expect(shown()).toBeNull();
    passed = []; fire('keydown', body, { key: 'Escape' });
    expect(passed).toEqual(['keydown']);
  });
  it('opens and closes a mark with Enter and Space, which do not reach the game', () => {
    passed = [];
    fire('keydown', mark, { key: ' ' }); expect(shown()).toBe('Tap a hex.');
    fire('keydown', mark, { key: 'Enter' }); expect(shown()).toBeNull();
    expect(passed).toEqual([]);
  });
});

describe('with a finger', () => {
  it('opens on a tap on a mark or a dotted word, and a tap anywhere closes it without touching the map', () => {
    for (const el of [mark, dotted]) {
      tap(el);
      expect(shown()).toBe(el.dataset.tip);
      tap(map);
      expect([shown(), passed]).toEqual([null, []]);
      tap(map);
      expect(passed).toEqual(['pointerdown', 'pointerup', 'click']);
    }
  });
  it('closes on a second tap on the mark, and on a tap on itself', () => {
    tap(mark); tap(mark); expect(shown()).toBeNull();
    tap(mark); tap(tip()!); expect([shown(), passed]).toEqual([null, []]);
  });
  it('lets a button do its work and says nothing about it, open or not', () => {
    tap(button);
    expect([shown(), passed]).toEqual([null, ['pointerdown', 'pointerup', 'click']]);
    tap(mark); tap(button);
    expect([shown(), passed]).toEqual([null, ['pointerdown', 'pointerup', 'click']]);
  });
  it('takes no later click for the one it swallowed', () => {
    tap(mark);
    for (const t of ['pointerdown', 'pointerup']) fire(t, map, { pointerType: 'touch' }); // a canvas that stops the click
    passed = [];
    fire('click', button, { detail: 0 }); // Enter on it
    expect(passed).toEqual(['click']);
  });
  it('keeps off the panel its mark stands in, when there is room beyond it', () => {
    const panel = new El('div', 'panel', undefined, [10, 250, 500, 130]);
    mark.remove(); panel.append(mark); body.append(panel); tap(mark);
    expect(tip()!.style.top).toBe(`${250 - 8 - SIZE.height}px`);
  });
  it('goes from one mark to another in one tap', () => {
    const two = new El('span', 'tipm', 'Another.', [600, 20, 20, 20]);
    body.append(two); tap(mark); tap(two);
    expect(shown()).toBe('Another.');
  });
  it('never opens by itself: no tap on a mark, no tip', () => {
    fire('pointermove', button, { pointerType: 'touch' }); fire('focusin', button); vi.advanceTimersByTime(5000);
    expect(shown()).toBeNull();
  });
});

it('lies over an open question, not under it', () => {
  const ask = new El('dialog'), in_ = new El('span', 'tipm', 'What is lost.', [300, 200, 20, 20]);
  ask.setAttribute('open', ''); ask.append(in_); body.append(ask);
  tap(in_);
  expect(ask.kids.some(k => k instanceof El && k.id === 'tip')).toBe(true);
});

describe('its place', () => {
  const covers = (a: Box, b: Box): boolean => a.x < b.x + b.w && b.x < a.x + a.w && a.y < b.y + b.h && b.y < a.y + a.h;
  it('is inside the window and beside what it explains, wherever that is and however much it says', () => {
    const sides = new Set<string>();
    for (const [w, h] of [[844, 390], [1440, 900]] as const) for (const [tw, th] of [[120, 36], [360, 90], [360, 220], [600, 300]] as const) {
      const win = { x: 50, y: 8, w: w - 100, h: h - 16 }; // a phone's notch on both sides
      for (let x = 50; x <= w - 94; x += 25) for (let y = 8; y <= h - 52; y += 19) {
        const at = { x, y, w: 44, h: 44 }, p = placeTip(at, { w: tw, h: th }, win), box = { x: p.x, y: p.y, w: tw, h: p.h };
        sides.add(p.side);
        expect(covers(at, box), `${p.side} ${x},${y}`).toBe(false);
        expect(box.x >= win.x && box.y >= win.y && box.x + box.w <= win.x + win.w && box.y + box.h <= win.y + win.h, `${p.side} ${x},${y} ${JSON.stringify(box)}`).toBe(true);
        expect(p.h).toBeGreaterThanOrEqual(Math.min(th, 100));
      }
    }
    expect([...sides].sort()).toEqual(['above', 'below', 'left', 'right']);
  });
  it('covers least of what else he looks at', () => {
    const win = { x: 8, y: 8, w: 828, h: 374 }, tip = { w: 300, h: 60 };
    expect(placeTip({ x: 400, y: 200, w: 80, h: 44 }, tip, win, [{ x: 300, y: 100, w: 200, h: 90 }])).toEqual({ side: 'below', x: 290, y: 252, h: 60 });
    expect(placeTip({ x: 400, y: 200, w: 80, h: 44 }, tip, win, [{ x: 300, y: 100, w: 200, h: 90 }, { x: 380, y: 250, w: 120, h: 60 }]).side).toBe('right');
    expect(placeTip({ x: 400, y: 200, w: 80, h: 44 }, tip, win, [{ x: 0, y: 0, w: 5, h: 5 }]).side).toBe('above');
  });
  it('is over it when there is room', () => { expect(placeTip({ x: 400, y: 300, w: 80, h: 44 }, { w: 300, h: 60 }, { x: 8, y: 8, w: 828, h: 374 })).toEqual({ side: 'above', x: 290, y: 232, h: 60 }); });
});

it('keeps what a name or a save says as text', () => {
  expect(markHtml('<img src=x>"\n')).not.toMatch(/<img|"\n/);
  expect(termHtml('<b>', undefined)).toBe('&#60;b&#62;');
  expect([markHtml(''), joinTips('a', undefined, 'b\na', '')]).toEqual(['', 'a\nb']);
});
