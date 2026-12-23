// Unit banners, drawn on a 2D canvas. Owned by the Art agent.
// Faction is told by shape as well as color, so it survives color blindness:
//   Valley (River Republic): square blue cloth, a wavy red river band along the foot, white fringe.
//   Cascadia (Highland Clans): gold swallow-tailed pennant with a row of fir-green peaks along the foot.
// Every banner has a thin border in the faction trim. The unit type icon sits in the middle in the
// emblem ink. All emblems here are original.
import type { StyleOption } from './types';
import { ROUT } from './palettes';

export interface BannerState {
  readonly side: 0 | 1;
  /** Unit class: 'inf', 'archer', 'skirm', 'cav', 'cap'. */
  readonly cls: string;
  readonly routing?: boolean;
  readonly selected?: boolean;
}

type Ctx = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;

/** Unit-type icon, stroked in the current strokeStyle. (x, y) is the centre, s the half size. */
export function drawUnitIcon(ctx: Ctx, cls: string, x: number, y: number, s: number): void {
  ctx.beginPath();
  if (cls === 'inf') {
    // two crossed short swords
    ctx.moveTo(x - s, y - s); ctx.lineTo(x + s * 0.8, y + s * 0.8); ctx.moveTo(x + s, y - s); ctx.lineTo(x - s * 0.8, y + s * 0.8);
    ctx.moveTo(x - s * 0.95, y + s * 0.25); ctx.lineTo(x - s * 0.25, y + s * 0.95); ctx.moveTo(x + s * 0.95, y + s * 0.25); ctx.lineTo(x + s * 0.25, y + s * 0.95);
  } else if (cls === 'archer') {
    // bow seen side on, string drawn back, arrow nocked and pointing right
    ctx.moveTo(x - s * 0.1, y - s * 1.1); ctx.quadraticCurveTo(x + s * 1.2, y, x - s * 0.1, y + s * 1.1);
    ctx.moveTo(x - s * 0.1, y - s * 1.1); ctx.lineTo(x - s * 0.7, y); ctx.lineTo(x - s * 0.1, y + s * 1.1);
    ctx.moveTo(x - s * 0.7, y); ctx.lineTo(x + s * 1.15, y); ctx.moveTo(x + s * 0.8, y - s * 0.32); ctx.lineTo(x + s * 1.15, y); ctx.lineTo(x + s * 0.8, y + s * 0.32);
  } else if (cls === 'cap') {
    // five-pointed star: the general, matching the star on his unit card
    for (let i = 0; i <= 10; i++) {
      const r = i % 2 ? s * 0.45 : s * 1.15, an = -Math.PI / 2 + i * Math.PI / 5;
      const px = x + Math.cos(an) * r, py = y + Math.sin(an) * r;
      i ? ctx.lineTo(px, py) : ctx.moveTo(px, py);
    }
  } else if (cls === 'cav') {
    // horse head over a bar: line cavalry
    ctx.moveTo(x - s * 0.6, y + s); ctx.lineTo(x - s * 0.4, y - s * 0.2); ctx.lineTo(x + s * 0.1, y - s); ctx.lineTo(x + s * 0.4, y - s * 0.7);
    ctx.lineTo(x + s, y - s * 0.1); ctx.lineTo(x + s * 0.7, y + s * 0.15); ctx.lineTo(x + s * 0.25, y - s * 0.15); ctx.lineTo(x + s * 0.35, y + s);
    ctx.moveTo(x - s, y + s); ctx.lineTo(x + s, y + s);
  } else {
    // three javelins fanned out
    for (const a of [-0.45, 0, 0.45]) { const dx = Math.sin(a) * s * 1.1, dy = Math.cos(a) * s * 1.1; ctx.moveTo(x - dx * 0.8, y + dy * 0.8); ctx.lineTo(x + dx, y - dy); }
    ctx.moveTo(x - s * 0.5, y + s * 0.35); ctx.lineTo(x + s * 0.5, y + s * 0.35);
  }
  ctx.stroke();
}

/**
 * Draw a unit banner into a w x h canvas (the sandbox uses 128 x 92). Transparent outside the cloth.
 */
export function drawBanner(ctx: Ctx, w: number, h: number, style: StyleOption, b: BannerState): void {
  const pal = style.factions[b.side].banner, routing = !!b.routing;
  ctx.clearRect(0, 0, w, h);
  const field = routing ? ROUT.cloth : pal.field, ink = routing ? ROUT.ink : pal.ink, trim = routing ? ROUT.ink : pal.trim;
  const x0 = w * 0.04, x1 = w * 0.96, y0 = h * 0.05, y1 = h * 0.92;
  const outline = () => {
    ctx.beginPath();
    if (pal.shape === 'swallowtail') { ctx.moveTo(x0, y0); ctx.lineTo(x1, y0); ctx.lineTo(x1, y1); ctx.lineTo(w / 2, y1 - h * 0.24); ctx.lineTo(x0, y1); }
    else if (pal.shape === 'plain') { ctx.moveTo(x0, y0); ctx.lineTo(x1, y0); ctx.lineTo(x1, h * 0.76); ctx.lineTo(w / 2, h * 0.96); ctx.lineTo(x0, h * 0.76); }
    else { ctx.moveTo(x0, y0); ctx.lineTo(x1, y0); ctx.lineTo(x1, y1 - h * 0.1); ctx.lineTo(x0, y1 - h * 0.1); }
    ctx.closePath();
  };
  outline();
  ctx.fillStyle = field; ctx.fill();
  ctx.save(); ctx.clip();
  // trim border just inside the edge
  ctx.lineWidth = w * 0.06; ctx.strokeStyle = trim; outline(); ctx.stroke();
  // faction band along the foot of the cloth
  ctx.fillStyle = trim; ctx.strokeStyle = trim;
  if (pal.shape === 'swallowtail') {
    const by = y1 - h * 0.3; ctx.beginPath(); ctx.moveTo(x0, by + h * 0.12);
    const peaks = 4; for (let i = 0; i <= peaks * 2; i++) ctx.lineTo(x0 + (x1 - x0) * i / (peaks * 2), i % 2 ? by - h * 0.04 : by + h * 0.12);
    ctx.lineTo(x1, h); ctx.lineTo(x0, h); ctx.closePath(); ctx.fill();
  } else if (pal.shape === 'square') {
    ctx.lineWidth = h * 0.07; ctx.beginPath();
    const by = y1 - h * 0.24;
    for (let i = 0; i <= 24; i++) { const px = x0 + (x1 - x0) * i / 24, py = by + Math.sin(i / 24 * Math.PI * 4) * h * 0.035; i ? ctx.lineTo(px, py) : ctx.moveTo(px, py); }
    ctx.stroke();
  }
  ctx.restore();
  if (pal.shape === 'square') { // fringe
    ctx.fillStyle = ink; for (let i = 0; i < 9; i++) ctx.fillRect(x0 + (x1 - x0) * (i + 0.3) / 9, y1 - h * 0.1, w * 0.035, h * 0.08);
  }
  ctx.lineWidth = b.selected ? w * 0.06 : w * 0.025; ctx.strokeStyle = b.selected ? '#ffd970' : pal.edge;
  outline(); ctx.stroke();
  ctx.lineWidth = w * 0.05; ctx.lineCap = 'round'; ctx.lineJoin = 'round'; ctx.strokeStyle = ink;
  drawUnitIcon(ctx, b.cls, w / 2, pal.shape === 'plain' ? h * 0.43 : h * 0.36, h * 0.2);
}
