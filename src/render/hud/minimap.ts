// Minimap and full map: shaded terrain, every soldier as a dot, icons for mounted units, the
// battlefield edge and the camera's view. Drawing only; taps are handled in src/render/input/.
import { SIM } from '../../sim';
import type { Placement } from '../input/formation-drag';
import type { Outline } from '../input/placing';
import { $, $canvas } from '../dom';
import type { Selection } from '../selection';
import { bannerHolder, type BattleStateView } from '../sim-view';
import { HORSE_D, STAR_D } from './icons';
import { MAP_SELECTED, SIDE } from './faction-colors';
import { drawRose, northOn } from './rose';

/** Half-width of the area the map shows, metres: the field and a little more. Not every battle's field is as wide (#369). */
let ME = SIM.HALF + 20;
const toMap = (x: number, z: number, W: number): [number, number] => [(x + ME) / (2 * ME) * W, (ME - z) / (2 * ME) * W];

export class Minimap {
  private readonly tCache = new Map<number, HTMLCanvasElement>();
  private foot: [number, number][] | null = null;
  private glyphs: { cap: Path2D; cav: Path2D } | null = null;
  private mmT = 0;

  /** Real ground (#229): its color at a spot, 0 to 1, before sun and shade. Null draws the open field. */
  private paint: ((x: number, z: number) => readonly [number, number, number]) | null = null;
  /** Which way the top of the map faces, degrees clockwise from north. Null on the open field, which has no north. */
  private facing: number | null = null;
  setPaint(p: Minimap['paint'], facing: number | null): void {
    this.paint = p; this.facing = facing; this.tCache.clear();
    $('mmBigC').setAttribute('aria-label', `Full map, tap to move the camera${facing === null ? '' : `. North is ${northOn(facing)}`}`);
  }

  constructor(private readonly state: () => BattleStateView, private readonly sel: Selection, private readonly footprint: () => [number, number][]) { ME = SIM.HALF + 20; }

  /** Where the player may set up his army, while he does (#124). */
  zone: Outline | null = null;
  /** Where the units he is dragging will stand: on a small screen the spot itself can lie behind a panel. */
  ghosts: readonly Placement[] = [];

  /** What a siege draws over the walls and under the men (#373). */
  overlay: ((g: CanvasRenderingContext2D, W: number, to: (x: number, z: number) => [number, number]) => void) | null = null;

  private terrainImg(n: number): HTMLCanvasElement {
    const hit = this.tCache.get(n); if (hit) return hit;
    const H = SIM.H, paint = this.paint, c = document.createElement('canvas'); c.width = c.height = n;
    const g = c.getContext('2d')!, img = g.createImageData(n, n), d = img.data;
    for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) {
      const x = -ME + (i + 0.5) / n * 2 * ME, z = ME - (j + 0.5) / n * 2 * ME, h = H(x, z);
      const sh = Math.max(0.62, Math.min(1.35, 1 + ((H(x - 3, z) - H(x + 3, z)) + (H(x, z + 3) - H(x, z - 3))) * 0.09));
      const o = (j * n + i) * 4;
      if (paint) { const c = paint(x, z), k = 235 * Math.max(0.5, Math.min(1.25, 1 + ((H(x - 4, z) - H(x + 4, z)) + (H(x, z + 4) - H(x, z - 4))) * 0.14)); d[o] = c[0] * k; d[o + 1] = c[1] * k; d[o + 2] = c[2] * k; d[o + 3] = 255; continue; }
      d[o] = (78 + h * 2.2) * sh; d[o + 1] = (112 + h * 3) * sh; d[o + 2] = (58 + h) * sh; d[o + 3] = 255;
    }
    g.putImageData(img, 0, 0); this.tCache.set(n, c); return c;
  }

  draw(cv: HTMLCanvasElement): void {
    const S = this.state(), dpr = Math.min(window.devicePixelRatio || 1, 2), W = Math.round(cv.clientWidth * dpr);
    if (!W) return;
    if (cv.width !== W) { cv.width = W; cv.height = W; }
    const g = cv.getContext('2d')!;
    g.drawImage(this.terrainImg(Math.min(512, W)), 0, 0, W, W);
    const [ex0, ez0] = toMap(-SIM.HALF, SIM.HALF, W), [ex1, ez1] = toMap(SIM.HALF, -SIM.HALF, W);
    g.strokeStyle = 'rgba(20,16,10,.45)'; g.lineWidth = Math.max(1, W / 200); g.setLineDash([W / 60, W / 80]); g.strokeRect(ex0, ez0, ex1 - ex0, ez1 - ez0); g.setLineDash([]);
    if (this.zone) {
      g.beginPath(); for (const [x, z] of this.zone) g.lineTo(...toMap(x, z, W)); g.closePath();
      g.fillStyle = 'rgba(255,212,115,.16)'; g.fill(); g.strokeStyle = '#ffd473'; g.lineWidth = Math.max(1.4, W / 110); g.stroke();
    }
    // The compass lies on the ground, under the men, in the corner where the fewest of them come.
    if (this.facing !== null) { const full = cv.id === 'mmBigC', r = full ? Math.min(W * 0.075, 34 * dpr) : W * 0.095, at = r * 1.62 + (full ? W * 0.035 : W * 0.03); drawRose(g, at, W - at, r, this.facing, full); }
    // A city's wall (#301): a clay line with a dark edge, a color no army has. Its ends are cut square, so that the gate stays a gap.
    if (S.walls.length) {
      g.beginPath(); for (const w of S.walls) { g.moveTo(...toMap(w.x1, w.z1, W)); g.lineTo(...toMap(w.x2, w.z2, W)); }
      g.lineCap = 'butt'; g.strokeStyle = 'rgba(20,16,10,.85)'; g.lineWidth = Math.max(3.4, W / 58); g.stroke(); g.strokeStyle = '#d08a4e'; g.lineWidth = Math.max(1.7, W / 115); g.stroke();
    }
    this.overlay?.(g, W, (x, z) => toMap(x, z, W));
    const k = Math.max(1.2, W / 170); let ink = '';
    for (const s of S.soldiers) {
      if (!s.alive) continue;
      const [px, py] = toMap(s.x, s.z, W);
      const col = this.sel.has(s.u) ? MAP_SELECTED : s.state === 'rout' ? SIDE[s.side].rout : SIDE[s.side].dot; if (col !== ink) g.fillStyle = ink = col;
      g.fillRect(px - k / 2, py - k / 2, k, k);
    }
    if (this.foot) {
      g.beginPath(); this.foot.forEach(([x, z], i) => { const [px, py] = toMap(x, z, W); if (i) g.lineTo(px, py); else g.moveTo(px, py); }); g.closePath();
      g.fillStyle = 'rgba(255,255,255,.12)'; g.fill(); g.strokeStyle = 'rgba(255,255,255,.95)'; g.lineWidth = Math.max(1.2, W / 140); g.stroke();
    }
    this.drawGlyphs(g, W);
    for (const p of this.ghosts) {
      const [x, y] = toMap(p.x, p.z, W), w = Math.max(p.width / (2 * ME) * W, W / 26), d = Math.max(p.depth / (2 * ME) * W, W / 36);
      g.save(); g.translate(x, y); g.rotate(p.face); g.fillStyle = '#ffd473'; g.strokeStyle = 'rgba(20,16,10,.9)'; g.lineWidth = Math.max(1, W / 160); g.fillRect(-w / 2, -d / 2, w, d); g.strokeRect(-w / 2, -d / 2, w, d); g.restore();
    }
  }

  // Mounted units get an icon on the map so the general (star) and line cavalry (horse head) can be
  // found at a glance: light fill in the side's tint, dark halo, white when selected.
  // The star sits on whoever carries the general's banner (#43, #44): filled for the general, hollow
  // and smaller for an officer who took it up. While nobody holds it (the 3 s it lies on the ground,
  // or for good once nobody is left to take it) the guard shows as plain riders, a horse head.
  private drawGlyphs(g: CanvasRenderingContext2D, W: number): void {
    if (!this.glyphs) this.glyphs = { cap: new Path2D(STAR_D), cav: new Path2D(HORSE_D) };
    const glyphs = this.glyphs, S = this.state();
    const sc = Math.min(1.1, Math.max(0.6, W / 330)); // about 8 CSS px on the phone minimap, 12 on the full map
    g.lineJoin = 'round'; g.lineCap = 'round';
    for (const u of S.units) {
      const cls = u.T.cls, holder = bannerHolder(u);
      if ((cls !== 'cap' && cls !== 'cav' && !holder) || !SIM.active(u) || u.n <= 0) continue;
      const officer = holder?.rank === 'officer';
      const p = holder ? glyphs.cap : glyphs.cav, at = holder ? holder.soldier : null;
      const [px, py] = toMap(at ? at.x : u.mx, at ? at.z : u.mz, W), col = this.sel.has(u) ? MAP_SELECTED : SIDE[u.side].light;
      const k = officer ? sc * 0.8 : sc;
      g.save(); g.translate(px, py); g.scale(k, k); g.translate(-16, -16);
      g.strokeStyle = 'rgba(20,16,10,.9)'; g.lineWidth = officer ? 7 : 6; g.stroke(p);
      if (officer) { g.strokeStyle = col; g.lineWidth = 3; g.stroke(p); }
      else { g.fillStyle = col; g.fill(p); g.strokeStyle = col; g.lineWidth = 2.2; g.stroke(p); }
      g.restore();
    }
  }

  /** World point (x, z) under a client pixel on a map canvas, clamped to the battlefield. */
  toWorld(cv: HTMLCanvasElement, clientX: number, clientY: number): [number, number] {
    const r = cv.getBoundingClientRect(), x = -ME + (clientX - r.left) / r.width * 2 * ME, z = ME - (clientY - r.top) / r.height * 2 * ME;
    return [Math.max(-SIM.HALF, Math.min(SIM.HALF, x)), Math.max(-SIM.HALF, Math.min(SIM.HALF, z))];
  }

  fullOpen(): boolean { return !$('mmOv').classList.contains('hide'); }
  openFull(): void { $('mmOv').classList.remove('hide'); this.draw($canvas('mmBigC')); }
  closeFull(): void { $('mmOv').classList.add('hide'); }
  toggleFull(): void { $('mmOv').classList.toggle('hide'); }

  /** Keep the minimap just above the bottom bar, whatever its height. */
  /** Over the bottom bar. On a large screen it has the corner to itself. */
  place(): void { $('mm').style.bottom = document.body.classList.contains('wide') ? '' : ($('bottom').offsetHeight + 6) + 'px'; }

  /** Per frame: redraw about eight times a second. */
  frame(dt: number): void {
    this.mmT -= dt; if (this.mmT > 0) return; this.mmT = 0.12;
    this.foot = this.footprint(); this.draw($canvas('mmc'));
    if (this.fullOpen()) this.draw($canvas('mmBigC'));
  }
}
