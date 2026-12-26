// The desktop mouse scheme as plain functions (issue #62, Eric's scheme of Dec 11 on PR #88), so it
// can be tested without a browser. desktop-profile.ts turns DOM events into these calls and carries
// out what they return.
//
//   Left click     your unit: select it (Shift or Ctrl adds or removes). Ground: move there.
//                  Enemy: attack it. With nothing selected, an enemy click shows its card.
//   Left drag      a selection box.
//   Double left    ground: run there. Enemy: charge it. Your unit: fly the camera to it.
//   Right drag     with units selected: the line they form up on. With nothing selected: turn the view.
//   Right click    the selected units turn to face the spot (or the unit) under the cursor, where they stand.
//                  With nothing selected, a unit's card.
//   Middle drag    move the map. The wheel zooms toward the cursor; Q and E turn the view.
//   Before the battle, while he sets up his army (#124), a left drag on a unit of his moves it.
//   Alt drag (any button) or Ctrl + left drag turns and tilts the view.

/** What is under the cursor when a button is let go. x and z are the ground spot (for a unit
 * picked by its banner, the unit's centre). */
export type Hit =
  | { readonly kind: 'own' | 'enemy'; readonly id: number; readonly x: number; readonly z: number }
  | { readonly kind: 'ground'; readonly x: number; readonly z: number }
  | { readonly kind: 'none' };

/** What a click does. The profile carries it out through BattleActions. */
export type ClickIntent =
  | { readonly do: 'select' | 'toggle' | 'focus' | 'inspect'; readonly id: number }
  | { readonly do: 'move'; readonly x: number; readonly z: number; readonly run: boolean }
  | { readonly do: 'attack'; readonly id: number; readonly charge: boolean }
  | { readonly do: 'face'; readonly x: number; readonly z: number }
  | { readonly do: 'none' };

/** The last click, to tell a double click from two single ones. */
export interface ClickRecord {
  readonly button: number; readonly x: number; readonly y: number; readonly t: number; readonly hit: Hit;
  /** 1 for a single click, 2 for the second click of a double, 3 and up for more quick clicks. */ readonly chain: number;
}

/** Milliseconds and pixels within which a second click counts as a double click. */
export const DBL_MS = 350, DBL_PX = 8;

/** The same target: the same unit, or both on the ground (the second click reuses the first point). */
function sameTarget(a: Hit, b: Hit): boolean {
  if (a.kind !== b.kind) return false;
  if (a.kind === 'own' || a.kind === 'enemy') return b.kind === a.kind && a.id === b.id;
  return true;
}

/**
 * Record a click and count it into a double click if it follows the last one closely on the same
 * target. A double click on the ground keeps the first click's point, so the run order goes to
 * exactly where the walk order went.
 */
export function nextClick(prev: ClickRecord | null, button: number, x: number, y: number, t: number, hit: Hit): ClickRecord {
  const dbl = !!prev && prev.button === button && t - prev.t < DBL_MS && Math.hypot(x - prev.x, y - prev.y) < DBL_PX && sameTarget(prev.hit, hit);
  if (!dbl) return { button, x, y, t, hit, chain: 1 };
  return { button, x, y, t, hit: prev.hit, chain: prev.chain + 1 };
}

export interface ClickContext {
  /** Shift, Ctrl or Cmd was held. */ readonly add: boolean;
  /** Some selected unit can take orders. */ readonly canOrder: boolean;
}

/**
 * What a click does. Only the first and second click of a chain give orders: a third quick click
 * repeats nothing, so the log holds exactly a walk (or attack) followed by its run (or charge).
 */
export function clickIntent(c: ClickRecord, ctx: ClickContext): ClickIntent {
  const h = c.hit, dbl = c.chain >= 2;
  if (c.button === 0) {
    if (h.kind === 'own') {
      if (dbl) return { do: 'focus', id: h.id };
      return { do: ctx.add ? 'toggle' : 'select', id: h.id };
    }
    if (!ctx.canOrder) return h.kind === 'enemy' && !dbl ? { do: 'inspect', id: h.id } : { do: 'none' };
    if (c.chain > 2) return { do: 'none' };
    if (h.kind === 'enemy') return { do: 'attack', id: h.id, charge: dbl };
    if (h.kind === 'ground') return { do: 'move', x: h.x, z: h.z, run: dbl };
    return { do: 'none' };
  }
  if (c.button === 2) {
    if (!ctx.canOrder) return (h.kind === 'own' || h.kind === 'enemy') && !dbl ? { do: 'inspect', id: h.id } : { do: 'none' };
    // On a unit too: they face the spot under the cursor, so a right click on an enemy turns toward it.
    if (h.kind !== 'none') return { do: 'face', x: h.x, z: h.z };
    return { do: 'none' };
  }
  return { do: 'none' };
}

/** What a held button does once the mouse has moved far enough to count as a drag. */
export type DragMode = 'box' | 'line' | 'place' | 'rotate' | 'pan';

export interface DragContext {
  /** Alt was held when the button went down. */ readonly alt: boolean;
  /** Ctrl or Cmd was held when the button went down or is held now. */ readonly ctrl: boolean;
  /** The battle has begun: orders and selection work. */ readonly live: boolean;
  /** Units that can take orders are selected and the press started on the ground. */ readonly canLine: boolean;
  /** In first person: a left drag turns the view, since there is no box to draw from inside a unit (#227). */ readonly look?: boolean;
  /** Setting up the army (#124), and the press began on a unit of his. */ readonly own?: boolean;
}

/** The mode a press starts in: middle and Alt presses drag the view at once, others wait to see. */
export function pressMode(button: number, ctx: Pick<DragContext, 'alt' | 'ctrl'>): DragMode | 'press' {
  if (button === 1) return ctx.alt || ctx.ctrl ? 'rotate' : 'pan';
  if (ctx.alt) return 'rotate';
  return 'press';
}

/** The mode a press becomes when the mouse moves past the drag threshold. */
export function dragMode(button: number, ctx: DragContext): DragMode {
  if (button === 0) return ctx.ctrl ? 'rotate' : ctx.own ? 'place' : ctx.live && !ctx.look ? 'box' : 'pan';
  if (button === 2) return ctx.canLine ? 'line' : 'rotate';
  return ctx.alt || ctx.ctrl ? 'rotate' : 'pan';
}
