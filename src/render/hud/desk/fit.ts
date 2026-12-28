// How the parts of a large screen share the window (#63). Arithmetic only.

/** From this size on the battle has the layout for a large screen. Below it, and on every phone, the panels stay as they were. */
export const WIDE = '(min-width:1100px) and (min-height:620px)';

/** Pixels: the edge of the window, the frame of the roster with the buttons at its foot, and between two rows. */
const EDGE = 14, FRAME = 76, GAP = 3;
/** A row with a picture and two lines, and one with a single line. */
const TALL = [44, 54] as const, SHORT = [27, 40] as const;
/** What the messages need over the roster, and what the top bar takes when they stand beside it. */
const LOG = 178, TOP = 14;

export interface Roster { /** Height of a row. */ readonly row: number; /** Rows with a picture. */ readonly tall: boolean; /** The messages stand beside it, because it fills the whole side. */ readonly beside: boolean }
/** Every unit in sight without scrolling: rows with pictures as long as there is room for the messages over them, else one line each. A finger needs more height, so there the list may scroll. */
export function fitRoster(units: number, height: number, finger = false): Roster {
  const n = Math.max(1, units), row = (free: number): number => Math.floor(free / n - GAP), over = row(height - EDGE - FRAME - LOG);
  if (over >= TALL[0]) return { row: Math.min(TALL[1], over), tall: true, beside: false };
  if (over >= SHORT[1] - 4) return { row: Math.min(SHORT[1], over), tall: false, beside: false };
  return { row: Math.max(finger ? SHORT[1] : SHORT[0], Math.min(SHORT[1], row(height - EDGE - FRAME - TOP))), tall: false, beside: true };
}
