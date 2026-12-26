// The siege on the small map and the full map (#373): the shut gate, the engines, the holes, and the tunnel for whoever may know of it.
import type { Side, SiegeState } from '../../shared/battle';
import { seesTunnel } from './words';

type ToMap = (x: number, z: number) => [number, number];
export function drawSiege(g: CanvasRenderingContext2D, W: number, to: ToMap, Z: SiegeState, me: Side, inward: number): void {
  const thick = Math.max(3.4, W / 52), G = Z.gate, c = Math.cos(inward), s = Math.sin(inward), h = G.width / 2; g.save(); g.lineCap = 'butt';
  if (G.state !== 'down') { // dark wood with a light edge, so that it is not the wall's clay; a sally leaves a gap in the middle
    const seg = (a: number, b: number): void => { g.beginPath(); g.moveTo(...to(G.x + c * a, G.z - s * a)); g.lineTo(...to(G.x + c * b, G.z - s * b)); g.strokeStyle = '#f2dfae'; g.lineWidth = thick * 1.25; g.stroke(); g.strokeStyle = '#4a2f18'; g.lineWidth = thick * 0.7; g.stroke(); };
    if (G.state === 'door') { seg(-h, -4.5); seg(4.5, h); } else seg(-h, h);
  }
  for (const b of Z.breaches) { const [x, y] = to(b.x, b.z), r = Math.max(1.4, W / 110); g.fillStyle = '#e9d3ab'; for (const k of [-1, 0, 1]) g.fillRect(x + k * r * 1.9 - r / 2, y - r / 2 + (k ? r * 0.6 : -r * 0.4), r, r); }
  for (const e of Z.engines) {
    const T = e.tunnel;
    if (T && e.state !== 'done' && seesTunnel(me, e)) { const [x, y] = to(T.tx, T.tz), hot = T.falls !== null ? '#ff6a3c' : '#ffd473'; g.setLineDash([W / 60, W / 90]); g.strokeStyle = hot; g.lineWidth = Math.max(1.3, W / 130); g.beginPath(); g.moveTo(...to(T.x, T.z)); g.lineTo(x, y); g.stroke(); g.setLineDash([]); g.beginPath(); g.arc(x, y, Math.max(3.5, W / 40), 0, 7); g.stroke(); }
    if (e.state === 'done' && e.kind === 'roof') continue;
    const [x, y] = to(e.x, e.z), k = Math.max(3, W / 48); g.save(); g.translate(x, y); g.rotate(e.facing); g.fillStyle = e.state === 'burned' ? '#1c1815' : e.fire > 0 ? '#ff7a2e' : '#8a5a2e'; g.strokeStyle = 'rgba(20,16,10,.95)'; g.lineWidth = Math.max(1, W / 170);
    g.beginPath(); g.moveTo(0, -k * 1.35); g.lineTo(k * 0.75, -k * 0.6); g.lineTo(k * 0.75, k); g.lineTo(-k * 0.75, k); g.lineTo(-k * 0.75, -k * 0.6); g.closePath(); g.fill(); g.stroke(); g.restore();
  }
  g.restore();
}
