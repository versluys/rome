// Siege orders (#373), as everywhere in the battle: pick a unit, then tap its target. The target is the gate, an engine or, for the
// sappers, a piece of wall. A panel under the clock says how things stand, and what the units he picked would do and how long that takes,
// so he reads it before he gives the order. A tap on a line of the panel gives the same order as a tap on the thing itself.
import type { Scene } from '@babylonjs/core/scene';
import type { EngineView, Side, SiegeState, SiegeTarget, Wall } from '../../shared/battle';
import { plural, SIM } from '../../sim';
import { h } from '../../ui/aar/dom';
import { mark } from '../../ui/tip';
import type { BattleCamera } from '../camera/camera';
import { $ } from '../dom';
import type { Hud } from '../hud/hud';
import { pickAt } from '../input/pick';
import { battlePage } from '../page';
import type { Selection } from '../selection';
import type { Session } from '../session';
import type { UnitView } from '../sim-view';
import type { SiegeScene } from './scene';
import { engineRow, gateRow, GENERAL, helpFor, NO_FIRE, offer, raised, said, SHIELDS, SOON, STILL, summed, whyNot, type Plan } from './words';
import { siegeStyles } from './css';

/** Half of the 44 px a finger needs. */
const FINGER = 22;
export type Spot = readonly [number, number, number];
export interface Hit { readonly at: SiegeTarget; /** Its middle, for the marker and the camera. */ readonly x: number; readonly z: number; readonly piece?: Wall }

/** How near a point of the page lies to a row of points as they are drawn, px. */
export function nearestPx(x: number, y: number, pts: readonly (readonly [number, number] | null)[]): number {
  let best = Infinity; for (const p of pts) if (p) best = Math.min(best, Math.hypot(p[0] - x, p[1] - y)); return best;
}
/** Inside the outline of what is drawn, or within `reach` px of it. */
export function touchesPx(x: number, y: number, box: readonly (readonly [number, number] | null)[], reach: number): boolean {
  const p = box.filter((q): q is readonly [number, number] => q !== null); if (p.length < 3) return nearestPx(x, y, p) <= reach;
  const xs = p.map(q => q[0]), ys = p.map(q => q[1]); if (x < Math.min(...xs) - reach || x > Math.max(...xs) + reach || y < Math.min(...ys) - reach || y > Math.max(...ys) + reach) return false;
  // the outline round the points, and the distance to its edges
  const s = [...p].sort((a, b) => a[0] - b[0] || a[1] - b[1]), turn = (o: readonly [number, number], a: readonly [number, number], b: readonly [number, number]): number => (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0]);
  const half = (l: typeof s): typeof s => { const r: typeof s = []; for (const q of l) { while (r.length > 1 && turn(r[r.length - 2]!, r[r.length - 1]!, q) <= 0) r.pop(); r.push(q); } r.pop(); return r; };
  const hull = [...half(s), ...half([...s].reverse())]; let inside = hull.length > 2, near = Infinity;
  hull.forEach((a, i) => { const b = hull[(i + 1) % hull.length]!, dx = b[0] - a[0], dy = b[1] - a[1], k = Math.max(0, Math.min(1, ((x - a[0]) * dx + (y - a[1]) * dy) / (dx * dx + dy * dy || 1))); near = Math.min(near, Math.hypot(a[0] + dx * k - x, a[1] + dy * k - y)); if (dx * (y - a[1]) - dy * (x - a[0]) < 0) inside = false; });
  return inside || near <= reach;
}

export interface SiegeOrdersDeps { readonly scene: Scene; readonly camera: BattleCamera; readonly session: Session; readonly sel: Selection; readonly hud: Hud; readonly H: (x: number, z: number) => number; readonly shown: () => SiegeScene; select(u: UnitView): void; coarse(): boolean }

interface Line { readonly el: HTMLElement; readonly main: HTMLButtonElement; readonly name: HTMLElement; readonly note: HTMLElement; readonly act: HTMLElement; readonly bar: HTMLElement; readonly fill: HTMLElement; readonly side: HTMLElement; readonly extra: HTMLButtonElement; press: () => void; more: () => void }
const put = (el: HTMLElement, t: string): void => { if (el.textContent !== t) el.textContent = t; };
const hide = (el: HTMLElement, on: boolean): void => { if (el.hidden !== on) el.hidden = on; };

export class SiegeOrders {
  private readonly el: HTMLElement; private readonly rows: HTMLElement; private readonly drop: HTMLButtonElement; private lines = new Map<string, Line>(); private wait = 0;
  /** The piece of wall the sappers would dig to. */ private piece: Wall | null = null;
  private readonly ended = new Map<string, number>();
  /** Where he sent them. */ private sent: Hit | null = null;
  /** "Drop a wall" is on: the next tap on the wall drops it. */ private dropping = false; private over: Hit | null = null; private flash: { hit: Hit; left: number } | null = null;

  constructor(private readonly d: SiegeOrdersDeps) {
    const { gone } = battlePage();
    this.rows = h('div', { class: 'srows' });
    this.el = h('div', { id: 'siege', class: 'panel', hidden: true }, h('div', { class: 'shead' }, h('b', { text: 'Siege' }), mark(helpFor(this.me, this.tapWord.toLowerCase()), 'About the siege')), this.rows);
    this.drop = h('button', { id: 'siegeDrop', type: 'button', hidden: true, 'data-tip': 'For testing: the piece of wall you choose next falls at once' }, 'Drop a wall');
    this.drop.addEventListener('click', () => { this.dropping = !this.dropping; this.wait = 0; if (this.dropping) this.d.hud.toast(`${this.tapWord} the piece of wall that should fall`); });
    // Under the cards and the first card, which come later on the page.
    siegeStyles(); $('bottom').before(this.el, this.drop);
    window.addEventListener('keydown', e => { if (e.key === 'Escape' && this.dropping) { this.dropping = false; this.wait = 0; e.stopImmediatePropagation(); } }, { signal: gone, capture: true });
  }
  /** What he does with a finger, or with a mouse. */ private get tapWord(): 'Tap' | 'Click' { return this.d.coarse() ? 'Tap' : 'Click'; }
  private get me(): Side { return this.d.session.me; }
  private get Z(): SiegeState | undefined { return this.d.session.S.siege; }
  private get live(): boolean { const s = this.d.session; return s.S.started && !s.S.over && !s.replaying && s.atLiveEnd; }
  /** A new battle: nothing stays marked. */
  reset(): void { this.dropping = false; this.piece = null; this.sent = null; this.over = null; this.flash = null; this.wait = 0; this.lines.clear(); this.ended.clear(); this.rows.replaceChildren(); }

  // ---------- what lies under a finger ----------
  private px(p: Spot): [number, number] | null { return this.d.camera.project(p[0], this.d.H(p[0], p[2]) + p[1], p[2]); }
  private gateHit(x: number, y: number, reach: number): boolean {
    const Z = this.Z!, w = Z.gate.width / 2, S = this.d.shown(); return Z.gate.state !== 'down' && touchesPx(x, y, [-w, 0, w].flatMap(k => [0, 6].map(up => { const [px, pz] = S.at(k, 0); return this.px([px, up, pz]); })), reach);
  }
  private engineHit(e: EngineView, x: number, y: number, reach: number): boolean {
    if (e.state === 'burned' || e.state === 'done' || e.state === 'lit') return false;
    const c = Math.cos(e.facing), s = Math.sin(e.facing); return touchesPx(x, y, [-1, 1].flatMap(i => [-1, 1].flatMap(j => [0, 3.6].map(up => this.px([e.x + i * 2.6 * c + j * 4 * s, up, e.z - i * 2.6 * s + j * 4 * c])))), reach);
  }
  /** The piece of wall that is drawn there, whichever of its faces one sees. */
  private wallHit(x: number, y: number, reach: number): Wall | null {
    let best = reach + 6, at: readonly [number, number] | null = null;
    for (const w of this.d.session.S.walls) { const l = Math.hypot(w.x2 - w.x1, w.z2 - w.z1), n = Math.max(1, Math.round(l / 2.5)); for (let i = 0; i <= n; i++) { const px = w.x1 + (w.x2 - w.x1) * i / n, pz = w.z1 + (w.z2 - w.z1) * i / n, a = this.px([px, 0, pz]), b = this.px([px, 5.4, pz]); if (!a || !b) continue; const k = Math.max(0, Math.min(1, ((x - a[0]) * (b[0] - a[0]) + (y - a[1]) * (b[1] - a[1])) / (Math.hypot(b[0] - a[0], b[1] - a[1]) ** 2 || 1))), d = Math.hypot(a[0] + (b[0] - a[0]) * k - x, a[1] + (b[1] - a[1]) * k - y); if (d < best) { best = d; at = [px, pz]; } } }
    return at && SIM.wallPiece!(at[0], at[1]);
  }
  /** What of the siege is there: an engine before the gate, because it stands before it, and the gate before the wall. */
  private hitAt(x: number, y: number): Hit | null {
    const Z = this.Z; if (!Z) return null; const reach = this.d.coarse() ? FINGER : 8;
    if (this.dropping) { if (this.gateHit(x, y, 0)) return null; const w = this.wallHit(x, y, reach); return w && this.wallTarget(w); }
    for (const r of [0, reach]) { for (const e of Z.engines) if (this.engineHit(e, x, y, r)) return { at: { kind: 'engine', id: e.id }, x: e.x, z: e.z }; if (this.gateHit(x, y, r)) return { at: { kind: 'gate' }, x: Z.gate.x, z: Z.gate.z }; }
    if (this.digger()) { const w = this.wallHit(x, y, reach); if (w) return this.wallTarget(w); }
    return null;
  }
  private wallTarget(w: Wall): Hit { const x = (w.x1 + w.x2) / 2, z = (w.z1 + w.z2) / 2; return { at: { kind: 'wall', x, z }, x, z, piece: w }; }

  // ---------- what the units he picked would do ----------
  private plans(at: SiegeTarget): Plan[] {
    if (!this.live) return []; const all = this.d.sel.ready().flatMap(u => { const w = SIM.siegeWork!(u, at); return w ? [{ u, w }] : []; }), rest = all.filter(p => !(p.w.does === 'cut' && p.u.tow));
    return rest; // those under the sappers' roof stay with it until he says so
  }
  /** A unit he picked that has the sappers' roof and has not begun to dig. */
  private digger(): UnitView | undefined { return this.live ? this.d.sel.ready().find(u => u.tow?.kind === 'roof' && !u.tow.tunnel) : undefined; }
  /** The piece the sappers dig to if he does not choose another: near the roof, away from the gate. */
  private aimed(): Hit | null {
    const u = this.digger(), e = u?.tow; if (!u || !e) return null;
    const ok = (w: Wall | null): w is Wall => !!w && SIM.siegeWork!(u, this.wallTarget(w).at) !== null;
    if (!ok(this.piece)) { this.piece = null; const g = this.Z!.gate, s = e.x < g.x ? -1 : 1; for (const [a, b] of [[52, 0], [-52, 0], [80, 0], [-80, 0]] as const) { const [x, z] = this.d.shown().at(a * s, b), w = SIM.wallPiece!(x, z); if (ok(w)) { this.piece = w; break; } } }
    return this.piece && this.wallTarget(this.piece);
  }
  private give(hit: Hit): boolean {
    const p = this.plans(hit.at); if (!p.length) return false;
    SIM.orderSiege!(p.map(q => q.u), hit.at); this.d.hud.toast(said(p, hit.at.kind)); if (hit.piece) this.sent = hit; this.flash = { hit, left: 1.4 }; this.wait = 0;
    return true;
  }

  // ---------- tap, click and hover ----------
  private unitAt(x: number, y: number): { u: UnitView | null; banner: boolean } {
    const rc = this.d.scene.getEngine().getInputElement()?.getBoundingClientRect(), px = x - (rc?.left ?? 0), py = y - (rc?.top ?? 0), md: unknown = this.d.scene.pick(px, py, m => m.isPickable && m.isEnabled())?.pickedMesh?.metadata;
    return { u: pickAt(this.d.scene, this.d.camera.cam, this.d.session.S, px, py, this.d.camera.eyeLevel).unit ?? null, banner: !!md && typeof md === 'object' && 'unit' in md };
  }
  /**
   * Is it the unit there that he means, and not the gate or the wall? His own men, except those who are to go there. An enemy's
   * banner always, and enemies seen over the gate once there is another way in: until then they cannot be got at.
   */
  private first({ u, banner }: { u: UnitView | null; banner: boolean }, hit: Hit): boolean {
    if (!u) return false; if (u.side === this.me) return !(this.d.sel.has(u) && this.plans(hit.at).length > 0);
    return banner || (this.me === 0 && hit.at.kind !== 'engine' && this.Z!.breaches.length > 0);
  }
  /** A tap on the field. True when it was meant for the siege. */
  tap(x: number, y: number): boolean {
    if (!this.live) return false;
    if (this.dropping) { const w = this.hitAt(x, y); if (!w) { this.d.hud.toast(`${this.tapWord} a piece of the wall, away from its corners and the gate`); return true; } this.dropping = false; this.wait = 0; SIM.orderBreach!(w.x, w.z); return true; }
    const us = this.d.sel.ready(); if (!us.length) return false;
    const hit = this.hitAt(x, y); if (!hit) return false;
    const u = this.unitAt(x, y); if (this.first(u, hit)) return false;
    if (hit.piece && this.d.coarse()) { const now = this.aimed(); if (!now || Math.hypot(now.x - hit.x, now.z - hit.z) > 0.5) { if (this.plans(hit.at).length) { this.piece = hit.piece; this.wait = 0; this.d.hud.toast('Tap it again to dig there'); return true; } return false; } } // a finger cannot point first: one tap marks, the next one orders
    if (hit.piece) this.piece = hit.piece;
    if (this.give(hit)) return true;
    const e = hit.at.kind === 'engine' ? this.Z!.engines[hit.at.id] : undefined, why = u.u && u.u.side !== this.me ? null : whyNot(us, hit.at, e); if (why) this.d.hud.toast(why);
    return !!why && us.every(k => k.tow?.kind === 'roof'); // for them the tap is not the ground either: a march would end the digging
  }
  /** Under the mouse: what the click would do, for the card beside it. */
  hover(x: number, y: number): readonly [string, string] | null {
    this.over = null; if (!this.live) return null; const hit = this.hitAt(x, y); if (!hit) return null;
    if (this.dropping) { this.over = hit; return ['Drop this piece of wall', 'It falls at once']; }
    const o = offer(this.plans(hit.at), hit.at.kind, this.kindOf(hit.at)); if (!o || this.first(this.unitAt(x, y), hit)) return null; this.over = hit;
    return [o.verb, o.takes];
  }
  leave(): void { this.over = null; }
  private kindOf(at: SiegeTarget): EngineView['kind'] | undefined { return at.kind === 'engine' ? this.Z?.engines[at.id]?.kind : undefined; }

  // ---------- every frame ----------
  frame(dt: number): void {
    if (this.flash && (this.flash.left -= dt) <= 0) this.flash = null;
    const mark = this.over ?? this.flash?.hit ?? (this.live ? this.aimed() : null), e = mark?.at.kind === 'engine' ? this.Z!.engines[mark.at.id] : undefined;
    this.d.shown().aim = !mark ? null : mark.piece ? { kind: 'wall', piece: mark.piece, drop: this.dropping } : e ? { kind: 'engine', e } : { kind: 'gate' };
    if ((this.wait -= dt) > 0) return; this.wait = 0.2; this.draw();
  }
  private line(key: string, name: string): Line {
    const old = this.lines.get(key); if (old) return old;
    const nm = h('b', { text: name }), note = h('span', { class: 'note' }), act = h('span', { class: 'act2' }), fill = h('i'), bar = h('span', { class: 'sbar' }, fill), main = h('button', { type: 'button', class: 'smain' }, h('span', { class: 'top2' }, nm, note), act, bar), extra = h('button', { type: 'button', class: 'sextra', hidden: true }), side = h('span', { class: 'sside' }, extra), el = h('div', { class: 'sline', 'data-line': key }, main, side);
    const l: Line = { el, main, name: nm, note, act, bar, fill, side, extra, press: () => undefined, more: () => undefined }; main.addEventListener('click', () => l.press()); extra.addEventListener('click', () => l.more());
    this.lines.set(key, l); this.rows.append(el); return l;
  }
  /** Look at it, and take the unit that has it. */
  private look(x: number, z: number, u?: UnitView): void { if (u && u.side === this.me && SIM.active(u)) this.d.select(u); this.d.camera.flyTo(x, z); }
  private draw(): void {
    const Z = this.Z, S = this.d.session.S; hide(this.el, !Z || !S.started); hide(this.drop, !this.live || !this.d.session.config.siege?.trial);
    this.drop.classList.toggle('on', this.dropping); put(this.drop, this.dropping ? `${this.tapWord} the wall` : 'Drop a wall'); if (!Z) return;
    /** Work that is over leaves the panel after a while. */
    const old = (key: string, over: boolean, stays = 15): boolean => { if (!over) { this.ended.delete(key); return false; } const t = this.ended.get(key) ?? S.t; this.ended.set(key, t); return S.t - t > stays; };
    const fill = (l: Line, r: { note: string; bar: number | null; mood: string }, hit: Hit | null, look: () => void): void => {
      const p = hit ? this.plans(hit.at) : [], s = summed(p), o = hit && offer(p, hit.at.kind, this.kindOf(hit.at)), ordered = !!hit && !!s && this.d.sel.ready().every(u => this.busy(u, hit));
      put(l.note, r.note); l.el.dataset.mood = r.mood; hide(l.bar, r.bar === null); if (r.bar !== null) l.fill.style.width = `${Math.round(r.bar * 100)}%`;
      const can = !!s && !ordered; l.el.classList.toggle('can', can); hide(l.act, !can); if (can) { put(l.act, o!.verb); l.act.dataset.t = o!.takes; l.act.dataset.s = (s!.does === 'sally' && !s!.waits) || s!.does === 'wreck' || !o!.takes ? r.note : o!.takes; }
      l.press = can ? () => { this.give(hit!); } : look;
      l.main.setAttribute('aria-label', can ? `${l.act.textContent}. ${l.act.dataset.t}` : `${l.name.textContent}: ${r.note}`);
    };
    const g = Z.gate, gl = this.line('gate', 'Gate'); fill(gl, gateRow(g, this.me), g.state === 'down' ? null : { at: { kind: 'gate' }, x: g.x, z: g.z }, () => { const why = g.state !== 'down' && this.live ? whyNot(this.d.sel.ready(), { kind: 'gate' }) : null; if (why) this.d.hud.toast(why); this.look(g.x, g.z); });
    hide(gl.el, old('gate', g.state === 'down'));
    // fire is the holder's, and only while there is a gate to throw it from
    const fire = this.me === 1 && g.state !== 'down' && this.live; hide(gl.extra, !fire);
    if (fire) { const may = SIM.mayFire!(1); put(gl.extra, `Throw fire (${g.jars})`); gl.extra.setAttribute('aria-disabled', String(may !== true)); gl.extra.dataset.tip = may === true ? 'Throw a jar of fire on whoever stands under the gate' : NO_FIRE[may]; gl.more = () => { const k = SIM.mayFire!(1); if (k === true) SIM.orderFire!(1); else this.d.hud.toast(NO_FIRE[k]); this.wait = 0; }; }
    for (const e of Z.engines) {
      const l = this.line(`e${e.id}`, e.kind === 'ram' ? 'Ram' : 'Sappers'), u = e.unit === null ? undefined : S.units[e.unit] as UnitView, own = !!u && u.side === this.me;
      const work = e.kind === 'roof' && u && this.d.sel.has(u) && !e.tunnel ? this.aimed() : { at: { kind: 'engine', id: e.id } as const, x: e.x, z: e.z };
      fill(l, engineRow(e, this.me, u?.name ?? null, this.waiter(e)), ['burned', 'done', 'lit'].includes(e.state) || (work?.at.kind === 'engine' && own && e.crew >= 8) ? null : work, () => this.look(e.x, e.z, own ? u : undefined));
      hide(l.el, old(`e${e.id}`, e.state === 'burned' || e.state === 'done'));
      const light = this.me === 0 && e.state === 'ready' && own && e.crew > 0 && this.live, drop = !light && own && this.live && this.d.sel.has(u!); hide(l.extra, !light && !drop); l.extra.classList.toggle('hot', light);
      if (light) { put(l.extra, 'Light the props'); l.extra.dataset.tip = 'The timber that holds up the wall burns for a minute, and then the wall falls. Nothing stops it any more.'; l.more = () => { SIM.orderLight!(e.id); this.d.hud.toast('The props burn. The wall falls in a minute'); this.wait = 0; }; }
      else if (drop) { put(l.extra, 'Leave it'); l.extra.dataset.tip = e.kind === 'ram' ? 'The unit lets go of the ram. Another one can take it up.' : 'The unit comes out. The tunnel stays, and another unit can take it over.'; l.more = () => { SIM.orderDrop!([u!]); this.d.hud.toast(`${u!.name} ${plural(u!.name) ? 'leave' : 'leaves'} the ${e.kind === 'ram' ? 'ram' : 'digging'}`); this.wait = 0; }; }
    }
    this.advice(g.state === 'down' ? !old('advice', true, STILL) : !old('advice', false) && g.eta !== null && g.eta < SOON);
    if ([...this.lines.values()].every(l => l.el.hidden)) hide(this.el, true);
    // the cards of units that have an engine
    for (const c of $('cards').children) { const u = this.d.hud.unitOfCard(c), k = this.me === 0 ? u?.tow?.kind : undefined, was = (c as HTMLElement).dataset.tow; if (was !== k) { if (k) (c as HTMLElement).dataset.tow = k; else delete (c as HTMLElement).dataset.tow; } }
  }
  /** The unit of his that waits behind the door for this engine. */
  private waiter(e: EngineView): string | null {
    if (this.me !== 1) return null;
    return this.d.session.S.units.find(u => { const o = u.order as { kind: string; does?: string; e?: unknown }; return u.side === 1 && o.kind === 'siege' && o.does === 'sally' && o.e === e && !!SIM.siegeWork!(u, { kind: 'engine', id: e.id })?.waits; })?.name ?? null;
  }
  /** When the gate is about to fall, and for a while after: the one thing that decides the fight behind it, which nothing else on the page tells him. */
  private advice(on: boolean): void {
    const S = this.d.session.S, g = this.Z!.gate, near = (u: UnitView): boolean => Math.hypot(u.mx - g.x, u.mz - g.z) < 90;
    const us = !on || !this.live ? [] : S.units.filter(u => u.side === this.me && SIM.active(u) && (this.me === 1 ? u.T.special === 'wall' && near(u) : u.T.cls === 'cap')) as UnitView[], had = this.lines.get('advice');
    if (!us.length) { if (had) hide(had.el, true); return; }
    const l = had ?? this.line('advice', this.me === 1 ? SHIELDS.name : GENERAL.name), low = this.me === 1 ? us.filter(u => u.form !== 'wall') : [], can = low.length > 0; hide(l.el, false); hide(l.bar, true);
    put(l.note, this.me === 1 ? SHIELDS.note : GENERAL.note); l.el.dataset.mood = 'good'; l.el.classList.toggle('can', can); hide(l.act, !can);
    if (can) { put(l.act, SHIELDS.verb); l.act.dataset.t = l.act.dataset.s = SHIELDS.takes; put(l.note, `${low.length} ${low.length === 1 ? 'unit' : 'units'} near the gate`); }
    l.press = can ? () => { SIM.setSpecial(low, true); this.d.hud.toast(raised(low.map(u => u.name))); this.wait = 0; } : () => { const u = us[0]!; this.look(u.mx, u.mz, u); };
    l.main.setAttribute('aria-label', can ? `${SHIELDS.verb}. ${SHIELDS.takes}` : `${l.name.textContent}: ${l.note.textContent}`);
  }
  /** It already does this, so there is nothing to offer. */
  private busy(u: UnitView, hit: Hit): boolean {
    const o = u.order as { kind: string; does?: string; e?: unknown }; if (o.kind !== 'siege') return false;
    if (hit.at.kind === 'engine') return o.e === this.Z!.engines[hit.at.id];
    if (hit.at.kind === 'wall') return o.does === 'bring' && !!this.sent && Math.hypot(this.sent.x - hit.x, this.sent.z - hit.z) < 0.5;
    return o.does === 'cut' || o.does === 'shoot' || (o.does === 'bring' && u.tow?.kind === 'ram') || (o.does === 'sally' && !o.e);
  }
}
