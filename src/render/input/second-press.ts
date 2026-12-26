// The second half of a double tap or double click on a button that changes the screen (#124). Begin battle closes the setup
// bar or the first card, so a quick second press at the same spot would land on whatever has taken the button's place: the
// 2x button, a unit, or the ground, which is an order. Such a press does nothing at all.
import { whileOpen } from '../page';

/** How soon after the first press, and how near to it, a press still belongs to it: milliseconds and pixels. */
export const AGAIN_MS = 500, AGAIN_PX = 40;

export class SecondPress {
  private last: { readonly x: number; readonly y: number; readonly t: number } | null = null;
  /** A button that changes the screen was pressed here. */
  pressed(x: number, y: number, t: number): void { this.last = { x, y, t }; }
  /** Whether a new press belongs to that one. It does not start the wait again, so tapping on is never locked out for long. */
  again(x: number, y: number, t: number): boolean {
    const p = this.last;
    return !!p && t - p.t < AGAIN_MS && Math.hypot(x - p.x, y - p.y) <= AGAIN_PX;
  }
}

/**
 * Keep the second press of a double from everything on the page. Returns what the buttons that change the screen call with
 * their click. Times are the events' own, so a slow frame between the two presses does not let the second one through.
 */
export function guardSecondPress(): (e: MouseEvent) => void {
  const guard = new SecondPress(), eaten = new Set<number>(), early = (): AddEventListenerOptions => whileOpen({ capture: true });
  let clicks = false;
  const stop = (e: Event): void => { e.stopImmediatePropagation(); if (e.cancelable) e.preventDefault(); };
  window.addEventListener('pointerdown', e => {
    clicks = guard.again(e.clientX, e.clientY, e.timeStamp);
    if (clicks) { eaten.add(e.pointerId); stop(e); } else eaten.delete(e.pointerId);
  }, early());
  window.addEventListener('pointermove', e => { if (eaten.has(e.pointerId)) stop(e); }, early());
  for (const end of ['pointerup', 'pointercancel'] as const) window.addEventListener(end, e => { if (eaten.delete(e.pointerId)) stop(e); }, early());
  // The mouse events that follow the press. A click with no count comes from the keyboard.
  for (const late of ['mousedown', 'mouseup', 'click', 'dblclick'] as const) window.addEventListener(late, e => { if (clicks && e.detail > 0) stop(e); }, early());
  return e => { if (e.detail > 0) guard.pressed(e.clientX, e.clientY, e.timeStamp); };
}
