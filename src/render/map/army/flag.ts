// The cloth of a map banner (#219), painted on a canvas: the faction's field and trim, and the device
// from its shields. The devices are Art's (src/render/style/hero/textures.ts); only the cloth is made here.
import { colorsOf, dyeOf } from '../../style/palettes';
import { peopleOf, type SideId } from '../../../shared/campaign';
import { DEVICE, deviceOf, type Device } from './flag-device';
import type { FactionCode } from '../../../shared/hexmap';

/** Cloth size in metres, on a man of 1.8 m. */
export const CLOTH: Record<FactionCode, { w: number; h: number; tail: number }> = {
  valley: { w: 1.22, h: 1.22, tail: 0 }, cascadia: { w: 1.5, h: 1.2, tail: 0.24 }, southland: { w: 1.22, h: 1.22, tail: 0 }, basin: { w: 1.5, h: 1.2, tail: 0.24 },
};

/** Each faction's device, once it has been made: it is work for a third of a second on a slow phone, so it is done away from the page and once only (#319). */
const made = new Map<FactionCode, Promise<Device>>(), there = new Map<FactionCode, HTMLCanvasElement>();
let helper: Worker | null = null;
/** Off the page's own thread. Where that cannot be had, on it. */
function away(code: FactionCode): Promise<Device> {
  const here = async (): Promise<Device> => { await new Promise(r => setTimeout(r)); return deviceOf(code); };
  if (typeof Worker === 'undefined') return here();
  return new Promise<Device>((done, fail) => {
    const w = helper ??= new Worker(new URL('./flag-worker.ts', import.meta.url), { type: 'module' });
    const off = (): void => { w.removeEventListener('message', heard); w.removeEventListener('error', broke); }, heard = (e: MessageEvent<Device & { code: FactionCode }>): void => { if (e.data.code === code) { off(); done(e.data); } }, broke = (): void => { off(); fail(new Error('no helper')); };
    w.addEventListener('message', heard); w.addEventListener('error', broke);
    w.postMessage(code);
  }).catch(here);
}
/** Comes back when the flag of a faction can be painted with its device on it. */
export async function flagReady(code: FactionCode): Promise<void> {
  if (there.has(code)) return;
  let p = made.get(code);
  if (!p) made.set(code, p = away(code));
  const { w, h, data } = await p;
  if (there.has(code)) return;
  const c = document.createElement('canvas'), g = c.getContext('2d')!, img = g.createImageData(w, h);
  c.width = w; c.height = h; img.data.set(data); g.putImageData(img, 0, 0);
  there.set(code, c); made.delete(code);
  if (there.size === FLAGS.length) { helper?.terminate(); helper = null; }
}
export const FLAGS = Object.keys(CLOTH) as readonly FactionCode[];

/** An heir's eagle is the republic's in the ink of his own cloth (#419). */
function inked(own: HTMLCanvasElement, ink: string): HTMLCanvasElement {
  const c = document.createElement('canvas'), g = c.getContext('2d')!;
  c.width = own.width; c.height = own.height; g.drawImage(own, 0, 0); g.globalCompositeOperation = 'source-in'; g.fillStyle = ink; g.fillRect(0, 0, c.width, c.height);
  return c;
}
/** The whole cloth. Until its device is there (`flagReady`), only the colors. */
export function paintFlag(side: SideId, px: number): HTMLCanvasElement {
  const code = peopleOf(side), { w, h, tail } = CLOTH[code], c = document.createElement('canvas'), g = c.getContext('2d')!, W = px, H = Math.round((px * h) / w), l = colorsOf(side);
  c.width = W; c.height = H;
  g.fillStyle = l.field; g.fillRect(0, 0, W, H);
  const edge = H * 0.085, notch = W * tail;
  const cloth = (m: number) => { // the outline, `m` in from the edge
    const k = tail ? m * 1.5 : 0;
    g.beginPath(); g.moveTo(m, m); g.lineTo(W - m - k, m);
    if (tail) g.lineTo(W - notch - m, H / 2);
    g.lineTo(W - m - k, H - m); g.lineTo(m, H - m); g.closePath();
  };
  g.lineJoin = 'miter';
  cloth(edge / 2); g.lineWidth = edge; g.strokeStyle = l.trim; g.stroke();
  cloth(edge * 1.45); g.lineWidth = H * 0.016; g.strokeStyle = l.ink; g.stroke();
  // the device, standing on the pole side of a swallowtail
  const d = DEVICE[code], room = H - edge * 3.6, ratio = ((d.box[2] - d.box[0]) / (d.box[3] - d.box[1])) / d.aspect, dh = room, dw = dh * ratio;
  g.imageSmoothingQuality = 'high';
  const own = there.get(code);
  if (own) g.drawImage(dyeOf(side) ? inked(own, l.ink) : own, (W - notch * 0.9) / 2 - dw / 2 + edge * 0.2, H / 2 - dh / 2, dw, dh);
  // weave and a little weather
  g.globalAlpha = 0.05; g.fillStyle = '#000';
  for (let y = 0; y < H; y += 3) g.fillRect(0, y, W, 1);
  g.globalAlpha = 1;
  return c;
}
