// The compass rose on the map of a battle on real ground (Eric, Dec 25). That map has the first army's front at the top, as the
// camera does, and not north, so the rose is turned to where north really is. Drawing only.

const NAMES = ['north', 'north-east', 'east', 'south-east', 'south', 'south-west', 'west', 'north-west'] as const;
/** A direction in words. `deg`: clockwise from north. */
export const compassWord = (deg: number): string => NAMES[((Math.round(deg / 45) % 8) + 8) % 8]!;
const SPOTS = ['at the top', 'at the upper right', 'at the right', 'at the lower right', 'at the bottom', 'at the lower left', 'at the left', 'at the upper left'] as const;
/** Where north lies on a map that has `facing` at the top, in words, for those who cannot see the rose. */
export const northOn = (facing: number): string => SPOTS[((Math.round(-facing / 45) % 8) + 8) % 8]!;

/** Where the tip of a point lies on the map, x right and y down, for a map that has `facing` (degrees clockwise from north) at the top. */
export function pointAt(facing: number, point: number, r: number): [number, number] { const a = ((point - facing) * Math.PI) / 180; return [Math.sin(a) * r, -Math.cos(a) * r]; }

const LIGHT = '#f1e6c8', DARK = '#6b5426', NORTH = '#ff8a6b', NORTH_DARK = '#a02c1a', EDGE = 'rgba(20,16,10,.9)';
/** `r`: out to the tips of the four long points. `all`: letters for all four, else only for north. */
export function drawRose(g: CanvasRenderingContext2D, cx: number, cy: number, r: number, facing: number, all: boolean): void {
  g.save(); g.translate(cx, cy); g.lineJoin = 'round';
  const disc = r * 1.62;
  g.beginPath(); g.arc(0, 0, disc, 0, 7); g.fillStyle = 'rgba(20,18,12,.62)'; g.fill();
  g.strokeStyle = 'rgba(206,170,96,.75)'; g.lineWidth = Math.max(1, r * 0.06); g.stroke();
  if (all) { g.beginPath(); g.arc(0, 0, r * 0.6, 0, 7); g.lineWidth = Math.max(1, r * 0.045); g.stroke(); }
  // One point: two halves, the one on the left of the tip in the light.
  const point = (deg: number, long: number, wide: number, light: string, dark: string): void => {
    const tip = pointAt(facing, deg, long), left = pointAt(facing, deg - 45, wide), right = pointAt(facing, deg + 45, wide);
    for (const [side, color] of [[left, light], [right, dark]] as const) { g.beginPath(); g.moveTo(0, 0); g.lineTo(...side); g.lineTo(...tip); g.closePath(); g.fillStyle = color; g.fill(); }
    g.beginPath(); g.moveTo(0, 0); g.lineTo(...left); g.lineTo(...tip); g.lineTo(...right); g.closePath(); g.strokeStyle = EDGE; g.lineWidth = Math.max(0.6, r * 0.035); g.stroke();
  };
  if (all) for (const d of [45, 135, 225, 315]) point(d, r * 0.62, r * 0.17, LIGHT, DARK);
  // On the small one the red point is shorter, to leave room for a letter that can be read.
  for (const d of [90, 180, 270, 0]) point(d, all || d ? r : r * 0.7, r * 0.24, d ? LIGHT : NORTH, d ? DARK : NORTH_DARK);
  g.textAlign = 'center'; g.textBaseline = 'middle'; g.font = `700 ${Math.round(r * (all ? 0.5 : 1))}px Cinzel, serif`;
  for (const [d, c] of [[0, 'N'], [90, 'E'], [180, 'S'], [270, 'W']] as const) {
    if (d && !all) continue;
    const [x, y] = pointAt(facing, d, r * (all ? 1.31 : 1.2));
    g.lineWidth = Math.max(2, r * 0.14); g.strokeStyle = EDGE; g.strokeText(c, x, y); g.fillStyle = d ? LIGHT : '#ff9a7d'; g.fillText(c, x, y);
  }
  g.restore();
}
