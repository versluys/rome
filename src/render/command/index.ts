// The player as a general of generals (#369, docs/screens/grand-battle.md, way A). He taps one of his armies and then what
// the order is about. This file holds what he has picked and what he is told, gives the orders to the sim, and says what the
// parts beside it draw:
//   panel.ts, command.css  the panels                 labels.ts  standards and targets over the field
//   strips.ts              color under every unit     marks.ts   arrows and lines on the ground (geometry.ts)
//   words.ts               every sentence             aim.ts     which order a tap is       stands.ts  before the battle
//   struck.ts, blow.ts     the blow into a side
// It works out nothing about the battle. How an army is doing, how long an order takes and who can help all come from
// `S.commands` and `SIM.previewArmy`.
import type { Scene } from '@babylonjs/core/scene';
import { Matrix } from '@babylonjs/core/Maths/math.vector';
import '@babylonjs/core/Culling/ray';
import { SIM } from '../../sim';
import type { ArmyOrder, ArmyReport, CommandView, OrderPreview } from '../../shared/battle';
import type { BattleCamera } from '../camera/camera';
import type { View } from '../camera/over-land';
import type { Hud } from '../hud/hud';
import { fmtTime, tickSeconds } from '../hud/hud';
import { ICONS } from '../hud/icons';
import { hideStart, startShown } from '../hud/overlays';
import type { BattleActions } from '../input/actions';
import { whileOpen } from '../page';
import type { Selection } from '../selection';
import type { Session } from '../session';
import type { UnitView } from '../sim-view';
import type { Banners } from '../soldiers/banners';
import { backOf, orderFor, sameMark, type Mark } from './aim';
import { even, hull, inside, leave, len, reach, smooth, strike, together, type P } from './geometry';
import { bestView, clearest, grown, meet, shadow, size, standards, type Rect, type Room, type Stood } from './frame';
import { Labels, LIFT, type Flown } from './labels';
import { LAST, Marks, type Rgba } from './marks';
import { button, esc, face, flip, Panel, PILES, pip, sign, signFor, words, write, type Sign } from './panel';
import { markHtml } from '../../ui/tip';
import { corners, rgb, Strips } from './strips';
import { placesOf, type Stand } from './stands';
import { Struck } from './struck';
import { SIDE } from '../hud/faction-colors';
import { FIRM, firmTips, held, mood, ORDER_TIPS, orderHead, orderShort, orderWords, promise, REFUSED, saying, shaken, stateWords, targetWords, wentOver, willBe, type Names } from './words';

/** What the touch and mouse profiles ask before they do anything of their own. */
export interface FieldTaps {
  /** He commands from above, so a drag moves the map and never draws a box. */ readonly above: boolean;
  /** A tap or a click at a client pixel. True when it was for a general. */ tap(x: number, y: number): boolean;
  /** Before the battle: one of his armies lies under the finger and could be dragged. */ grab(x: number, y: number): boolean;
  drag(x: number, y: number): void; drop(keep: boolean): void;
}
export interface CommandDeps {
  readonly scene: Scene; readonly canvas: HTMLCanvasElement; readonly camera: BattleCamera; readonly session: Session; readonly sel: Selection; readonly hud: Hud; readonly banners: Banners;
  readonly act: BattleActions; readonly H: (x: number, z: number) => number; help(): void;
}

/** Seconds of real time: a message stays, an order glows on the ground, and a mark is drawn anew. */
const NEWS = 16, GLOW = 9, REDRAW = 0.6, POLL = 0.2;
/** Seconds a cry for help stays, and while he leads another army himself. */
const CRY = 30, CRY_LED = 10;
/** The least and the most a line on the ground is wide, metres to each side, whatever the height of the eye. */
const wide = (radius: number, k: number): number => Math.max(0.5, Math.min(9, radius * k));

interface Given { readonly k: number; readonly order: ArmyOrder; readonly before: ArmyOrder | null; readonly look: OrderPreview; readonly mark: Mark; t: number }
interface Said { readonly k: number; readonly text: string; readonly at: string; t: number }

/** Can this sim lead armies under generals, and does this battle have them? */
export const hasCommands = (S: Session['S'], me: 0 | 1): boolean => !!SIM.orderArmy && !!SIM.previewArmy && (S.commands?.[me].length ?? 0) > 0;

export class Command implements FieldTaps {
  private readonly panel: Panel; private readonly labels: Labels; private readonly marks: Marks; private readonly strips: Strips; private readonly struck: Struck;
  private readonly names: Names;
  private picked: number | null = null; private leading: number | null = null; private given: Given | null = null;
  /** The mouse over the field, and what it points at. */ private mouse: { x: number; y: number } | null = null; private aimed: Mark | null = null; private aimT = 0;
  private news: Said[] = []; private heard = 0; private cry: { k: number; text: string; t: number } | null = null; private was: ArmyOrder[] = []; private went: ({ from: ArmyOrder; to: ArmyOrder; t: number } | undefined)[] = [];
  private held: { k: number; from: P; at: P; shape: P[] } | null = null;
  private home: P[] = []; private stand: Stand | null = 'side';
  private hulls: P[][][] = [[], []]; private looks = new Map<string, { t: number; key: string; look: OrderPreview }>();
  private pollT = 0; private drawT = 0; private now = 0; private infoT = 0; private info: { sign: Sign; head: string; text: string } | null = null;

  constructor(private readonly d: CommandDeps) {
    const { session } = d, me = session.me, C = session.S.commands!;
    this.names = { own: C[me].map(c => c.general), foe: C[me ? 0 : 1].map(c => c.general) };
    this.panel = new Panel(this.names.own, me, w => this.hear(w));
    this.labels = new Labels(this.panel); this.marks = new Marks(d.scene, d.H); this.strips = new Strips(d.scene, d.H);
    this.struck = new Struck({ scene: d.scene, H: d.H, me, names: this.names, panel: this.panel, canvas: d.canvas, block: u => this.strips.block(u), project: (x, y, z) => d.camera.project(x, y, z) });
    const b = document.body, more = document.createElement('button'); b.classList.add('grand'); whileOpen().signal!.addEventListener('abort', () => b.classList.remove('grand', 'leads', 'more', 'ph'));
    more.textContent = 'More'; more.id = 'oMore'; more.onclick = () => b.classList.toggle('more'); const bar = document.getElementById('orders')!; bar.append(more);
    for (const e of bar.children) if (!['oHalt', 'oRun', 'oGuard', 'oMore'].includes(e.id)) e.classList.add('extra');
    const fit = (): void => { const ph = innerHeight < 520 || innerWidth < 700; flip(this.panel.root, 'ph', ph); flip(b, 'ph', ph); this.pollT = 0; };
    fit(); addEventListener('resize', () => { fit(); this.seatSound(); }, whileOpen());
    d.canvas.addEventListener('pointermove', e => { this.mouse = e.pointerType === 'mouse' && !e.buttons ? { x: e.clientX, y: e.clientY } : null; });
    d.canvas.addEventListener('pointerleave', () => { this.mouse = null; });
    const ctl = this.panel.q('.ctl'), seen = new ResizeObserver(() => this.panel.root.style.setProperty('--ctl', `${Math.ceil(ctl.offsetWidth)}px`)); seen.observe(ctl); whileOpen().signal!.addEventListener('abort', () => seen.disconnect());
    this.reset();
  }

  private get S(): Session['S'] { return this.d.session.S; }
  private get me(): 0 | 1 { return this.d.session.me; }
  private get own(): readonly CommandView[] { return this.S.commands?.[this.me] ?? []; }
  private get foe(): readonly CommandView[] { return this.S.commands?.[this.me ? 0 : 1] ?? []; }
  private get phone(): boolean { return this.panel.root.classList.contains('ph'); }
  /** The armies stand ready and he has not begun. */
  get before(): boolean { return !this.S.started && !startShown(); }
  get above(): boolean { return this.leading === null; }
  private get free(): boolean { return !this.d.session.replaying && !this.S.over && (this.S.started || this.before); }
  /** Units he may pick: those of the army he leads. */
  mayPick(u: UnitView): boolean { return this.leading !== null && u.side === this.me && u.army === this.leading; }

  /** The sound button stands beside the bar at the top, or on a phone beside the menu. */
  private seatSound(): void { const s = document.getElementById('snd'), to = this.panel.q(this.phone ? '.menu' : '.ctl'); if (s && s.parentElement !== to) to.append(s); }

  // ---------- the battle begins, starts over, or is played again ----------
  /** A new battle, or the same one from its beginning. */
  private seen: Session['S'] | null = null;
  reset(): void {
    this.seen = this.S; this.leading = null; this.sync();
    this.picked = this.leading = this.given = this.aimed = this.held = this.cry = this.info = this.verdict = this.lostAt = null; this.news = []; this.heard = 0; this.stand = 'side';
    this.marks.clear(); this.struck.clear(); this.looks.clear(); this.strips.rebuild(this.S.units); this.home = this.own.map(c => [c.x, c.z]); this.was = this.own.map(c => c.order); this.went = [];
    this.pollT = this.drawT = 0; this.high(false);
  }
  /** From the first card to the field, where the armies stand ready. */
  takeField(): void { hideStart(); this.high(false); this.pollT = this.drawT = 0; }
  /** All the armies at once, as large as fits, with their standards clear of the panels. Only when he asks: the camera never moves by itself. */
  high(fly = true): void { this.outline(); this.put = this.best(); this.d.camera.high(this.put, fly); this.staleT = 2; flip(this.panel.q('[data-do=high]'), 'stale', false); }
  private verdict: 'foe' | 'own' | null = null; private lostAt: number | null = null;
  /** He has given an order once: the line that says how is no longer needed, in the next battle either. */ private taught = false;
  private put: View | null = null;
  /** The view is still the one that `high` gave. */
  private get untouched(): boolean { const v = this.put, { cam } = this.d.camera; return !!v && Math.abs(cam.radius - v.radius) < 2 && Math.hypot(cam.target.x - v.x, cam.target.z - v.z) < 2 && Math.abs(cam.alpha - v.alpha) < 0.02; }
  /** The armies as the view has to show them: their men, and a standard over each. One that has broken no longer counts. */
  private stoodNow(): Stood[] {
    const { H } = this.d, all = ([0, 1] as const).flatMap(side => this.S.commands![side].map((c, k) => ({ c, own: side === this.me, shape: this.hulls[side]![k] ?? [] }))).filter(a => a.c.men > 0), whole = all.filter(a => a.c.state !== 'broken');
    return (whole.length ? whole : all).map(({ c, own, shape }) => ({ shape: shape.map(([x, z]) => [x, H(x, z), z] as const), at: [c.x, H(c.x, c.z), c.z] as const, ...(this.phone ? own ? c.foe === null ? { w: 108, h: 64, up: LIFT } : { w: 128, h: 36, up: LIFT } : { w: 112, h: 27, up: LIFT } : own ? { w: 126, h: 98, up: 40 } : { w: 114, h: 62, up: 40 }) }));
  }
  private room(): Room & { alpha: number; most: number } { const f = this.d.camera.frame; return { ...f, roof: this.roof, bottom: this.phone ? 126 : 176, side: this.phone ? 12 : 56 }; } // below them a strip of ground stays free, where a tap means Fall back
  private best(): View {
    const o = this.room(), armies = this.stoodNow(), { H } = this.d, look = (blocks: readonly Rect[]): View => bestView(armies, o.alpha, H, o, o.most, blocks);
    if (this.before) { const r = this.panel.q('.stands').getBoundingClientRect(); return look(r.width ? [{ l: r.left - 6, t: 0, r: o.w, b: r.bottom + 4 }] : []); }
    let v = look([]); const cry = !!this.cry && this.above, at = cry ? this.places() : [];
    if (cry) {
      // The cry goes where no standard lies under it, nor the men of the one who cries. If there is no such place, the armies make room, unless that makes them small.
      const him = this.own[this.cry!.k]!, under = (w: View): { box: Rect; weight: number }[] => { const y = H(w.x, w.z) + 1; return [...standards(w, y, armies, o).map(box => ({ box: grown(box, 3), weight: 1 })), ...armies.map(a => ({ box: shadow(w, y, a.shape, o), weight: a.at[0] === him.x && a.at[2] === him.z ? 1 : 0.2 }))]; };
      const bad = (w: View, i: number): boolean => under(w).some(f => (f.weight === 1 && meet(f.box, at[i]!)) || f.box.l < -20 || f.box.r > o.w + 20); this.seat = clearest(at, under(v)); this.seatT = this.now;
      if (bad(v, this.seat)) for (const i of [0, 1]) { const w = look([grown(at[i]!, 5)]); if (size(w) > size(v) * 0.5 && !bad(w, i)) { v = w; this.seat = i; break; } }
      return v;
    }
    // Room for what the generals say, as long as it costs next to nothing.
    const [l, t] = this.corner(), w = look([{ l, t, r: l + (this.phone ? 270 : 364), b: t + (this.phone ? 52 : 114) }]); return size(w) > size(v) * 0.9 ? w : v;
  }
  /** What lies under the bar at the top is hard to see and cannot be tapped, so no standard stands there. */
  private get roof(): number { return this.phone ? 63 : this.leading === null ? 74 : this.d.canvas.clientWidth > 1420 ? 94 : 162; }
  private staleT = 0;
  /** The High view button lights up when the armies have moved so that pressing it would show them much larger. */
  private stale(): void {
    this.staleT = 2; const { cam } = this.d.camera, r = cam.radius; if (!this.above || this.before || this.S.over || r < 215 || this.picked !== null) { flip(this.panel.q('[data-do=high]'), 'stale', false); return; }
    const o = this.room(), v = bestView(this.stoodNow(), o.alpha, this.d.H, o, o.most, [], [cam.beta]); flip(this.panel.q('[data-do=high]'), 'stale', size(v) > 1.4 * size({ ...v, radius: r }));
  }
  /** Where the armies stand. */
  private outline(): void { this.hulls = ([0, 1] as const).map(side => (this.S.commands![side]).map(c => hull(together(c.units.flatMap(i => this.strips.block(this.S.units[i]!) ?? [])).flatMap(b => corners(b)), 9))); }

  // ---------- what he picks and orders ----------
  private pick(k: number | null): void { if (k !== null && k !== this.picked) this.seatT = -9; /* the cry makes room for the targets */ this.picked = k; this.aimed = null; this.info = null; if (k !== null) this.given = null; this.drawT = this.pollT = 0; }
  /** A card or a number key: pick that army. Again at once: fly there. Again later: let go of it. */
  private last = { k: -1, t: 0 };
  card(k: number): void {
    const c = this.own[k]; if (!c || !this.free) return;
    const fast = this.last.k === k && this.now - this.last.t < 0.5; this.last = { k, t: this.now };
    if (this.leading !== null) this.stepOut();
    if (fast) { this.pick(k); this.fly(k); return; }
    this.pick(this.picked === k ? null : k);
  }
  /** Escape. True when there was something to put back. */
  back(): boolean {
    const menu = this.panel.q('.menu'); if (!menu.hidden) { menu.hidden = true; return true; }
    if (this.held) { this.drop(false); return true; }
    if (this.picked !== null) { this.pick(null); return true; }
    return false;
  }
  /** A number key. True when it stands for an army. */
  key(n: number): boolean { if (!this.own[n - 1]) return false; this.card(n - 1); return true; }

  private order(k: number, order: ArmyOrder, mark: Mark): void {
    const c = this.own[k]; if (!c || !this.free) return;
    const look = SIM.previewArmy!(this.me, k, order);
    if (look.refused) { this.say('bad', `${c.general}: ${orderHead(order, this.names)}`, REFUSED[look.refused], 4); return; }
    if (this.S.aiSides[this.me]) SIM.setAI(this.me, false); // an order of his takes command back
    this.taught = true;
    this.given = { k, order, before: c.order, look, mark, t: this.now }; SIM.orderArmy!(this.me, k, order); this.was[k] = this.own[k]!.order; this.went[k] = undefined;
    this.picked = null; this.aimed = null; this.info = null; if (this.cry?.k === k || (order.kind === 'support' && this.cry?.k === order.friend)) this.cry = null;
    this.looks.clear(); this.drawT = this.pollT = 0; this.marks.draw('order' + k, null);
  }
  private undo(): void { const g = this.given; if (g?.before && this.free) { SIM.orderArmy!(this.me, g.k, g.before); this.was[g.k] = this.own[g.k]!.order; this.given = null; this.looks.clear(); this.drawT = this.pollT = 0; } }
  private say(s: Sign, head: string, text: string, seconds: number): void { this.info = { sign: s, head, text }; this.infoT = this.now + seconds; this.pollT = 0; }

  private fly(k: number): void { const c = this.own[k]; if (c) this.d.camera.flyTo(c.x, c.z, Math.min(this.d.camera.radius, 300)); }
  /** Go down to an army and order its units himself. */
  lead(k: number): void {
    const c = this.own[k]; if (!c || !this.free || !this.S.started) return;
    this.pick(null); this.given = null; this.leading = k; if (this.cry?.k === k) this.cry = null; document.body.classList.remove('more'); this.d.sel.clear();
    const s = Math.sin(c.facing), o = Math.cos(c.facing); this.d.camera.flyTo(c.x + s * 14, c.z + o * 14, 105, Math.atan2(-o, -s), 1.13);
    this.sync();
  }
  private stepOut(): void { this.leading = null; this.d.act.selectNone(); this.sync(); }
  private sync(): void { flip(this.panel.root, 'leads', this.leading !== null); flip(document.body, 'leads', this.leading !== null); this.d.hud.refreshSel(); this.pollT = this.drawT = 0; }
  private unitsOf(k: number): UnitView[] { return (this.own[k]?.units ?? []).map(i => this.S.units[i]!); }
  private inHand(k: number): UnitView[] { return this.unitsOf(k).filter(u => u.inHand && SIM.active(u)); }
  /** Before an order to units: they are his from now on, and their general leads the others. */
  take(): void { const us = this.d.sel.ready().filter(u => !u.inHand && u.army !== undefined); if (!us.length) return; if (this.S.aiSides[this.me]) SIM.setAI(this.me, false); SIM.takeUnits?.(us); this.pollT = 0; }
  get leads(): number | null { return this.leading; }

  // ---------- the buttons ----------
  private hear(doing: string): void {
    const { act, camera } = this.d, [what, a, b] = doing.split(':') as [string, string?, string?], n = Number(a), menu = this.panel.q('.menu');
    if (what !== 'menu') menu.hidden = true;
    switch (what) {
      case 'army': this.card(n); break;
      case 'pause': act.togglePause(); break;
      case 'speed': act.setSpeed(a ? n : ({ 1: 2, 2: 4, 4: 1 } as Record<number, number>)[this.d.session.speed] ?? 1); break;
      case 'high': if (this.leading !== null) this.stepOut(); this.high(); break;
      case 'menu': menu.hidden = !menu.hidden; break;
      case 'auto': act.toggleAuto(); break;
      case 'map': act.openFullMap(); break;
      case 'keys': this.d.help(); break;
      case 'restart': act.restart(); break;
      case 'stand': this.arrange(a as Stand); break;
      case 'begin': { const same = this.untouched; this.pick(null); this.given = null; act.begin(false); if (same) this.high(); /* the panel at the right is gone */ } this.pollT = this.drawT = 0; break;
      case 'lead': this.lead(n); break;
      case 'hush': this.cry = null; this.pollT = 0; break;
      case 'send': this.order(n, { kind: 'support', friend: Number(b) }, { on: 'own', army: Number(b) }); break;
      case 'back': { const k = a === undefined ? this.picked : n, c = k === null ? undefined : this.own[k]; if (c) { const o = backOf(c, SIM.HALF); this.order(k!, o, { on: 'ground', x: 'x' in o ? o.x : 0, z: 'z' in o ? o.z : 0 }); } break; }
      case 'see': this.d.camera.flyTo(n, Number(b), Math.min(camera.radius, 300)); break;
      case 'foe': { const f = this.foe[n]; if (f) this.d.camera.flyTo(f.x, f.z, Math.max(camera.radius, 260)); break; }
      case 'fly': if (this.leading !== null && this.leading !== n) this.stepOut(); this.fly(n); break;
      case 'undo': this.undo(); break;
      case 'give': { const k = this.leading; if (k !== null) { const us = this.inHand(k); if (us.length) SIM.giveBack?.(us); this.stepOut(); } break; }
      case 'unit': { const u = this.S.units[n]; if (u && SIM.active(u)) act.toggleSelection(u); this.pollT = this.drawT = 0; break; }
      case 'pile': { const us = this.unitsOf(this.leading ?? 0).filter(u => u.T.cls === a && u.state === 'ready'), all = us.length > 0 && us.every(u => this.d.sel.has(u)); for (const u of us) if (this.d.sel.has(u) === all) act.toggleSelection(u); this.pollT = this.drawT = 0; break; }
    }
    this.pollT = 0;
  }

  /** Before the battle: one of the four ways to stand. The ones behind get the order that goes with it. */
  private arrange(kind: Stand): void {
    if (!this.before || !SIM.placeArmy) return;
    const c = this.own[0]!, back = Math.cos(c.facing) > 0 ? -1 : 1, r = reach(this.hulls[this.me]![0] ?? [], c.x, c.z, c.facing), first = this.S.commands![this.me].map((_, k) => k);
    const deep = r.ahead + r.behind, Z = this.S.zones?.[this.me], z = this.home[1]?.[1] ?? 0, up = Z ? Math.max(0, deep + r.behind - (back < 0 ? z - Z.z1 : Z.z2 - z)) : 0;
    // Twice: the first time one of them may still stand where another is to go, and give way to it.
    for (const p of [1, 2].flatMap(() => placesOf(kind, this.home, back, deep, up))) SIM.placeArmy(this.me, p.army, p.at[0], p.at[1]);
    const asked = new Map(placesOf(kind, this.home, back, 0).filter(p => p.order).map(p => [p.army, p.order!]));
    for (const k of first) SIM.orderArmy!(this.me, k, asked.get(k) ?? this.first(k));
    this.stand = kind; this.given = null; this.picked = null; this.moved(); this.high();
  }
  /** What an army does first when nothing else is asked of it: go for the enemy across from it. */
  private first(k: number): ArmyOrder {
    const c = this.own[k]!, near = this.foe.map((f, i) => [Math.hypot(f.x - c.x, f.z - c.z), i] as const).sort((p, q) => p[0] - q[0])[0];
    return near ? { kind: 'attack', foe: near[1] } : { kind: 'hold', x: c.x, z: c.z };
  }
  private moved(): void { this.looks.clear(); this.strips.rebuild(this.S.units); this.pollT = this.drawT = 0; }

  // ---------- what is under a finger ----------
  private groundAt(x: number, y: number): P | null {
    const rc = this.d.canvas.getBoundingClientRect(), r = this.d.scene.createPickingRay(x - rc.left, y - rc.top, Matrix.Identity(), this.d.camera.cam); return strike(r.origin, r.direction, this.d.H);
  }
  private markAt(x: number, y: number): Mark | null {
    const label = this.labels.hit(x, y, this.phone ? 4 : 2); if (label) return label;
    const p = this.groundAt(x, y); if (!p) return null;
    // The unit he touched says whose army it is; between its units, the ground the army covers does.
    let best: Mark | null = null, bd = 13;
    for (const u of this.S.units) { const b = this.strips.block(u); if (!b || u.army === undefined) continue; const dx = p[0] - b.x, dz = p[1] - b.z, s = Math.sin(b.a), c = Math.cos(b.a), r = Math.max(0, Math.abs(dx * c - dz * s) - b.w / 2), f = Math.max(0, Math.abs(dx * s + dz * c) - b.d / 2), d = Math.hypot(r, f); if (d < bd) { bd = d; best = { on: u.side === this.me ? 'own' : 'foe', army: u.army }; } }
    if (best) return best;
    for (const [on, side] of [['foe', this.me ? 0 : 1], ['own', this.me]] as const) { const army = this.hulls[side]!.findIndex(h => inside(h, p[0], p[1])); if (army >= 0) return { on, army }; }
    const lim = SIM.HALF - 12; return { on: 'ground', x: Math.max(-lim, Math.min(lim, p[0])), z: Math.max(-lim, Math.min(lim, p[1])) };
  }

  /** The order a tap on `m` gives. An army that is broken cannot be attacked any more, so to drive off what is left of it he takes the ground it stands on. */
  private asks(m: Mark, k: number): ArmyOrder { const f = m.on === 'foe' ? this.foe[m.army]! : null; return f?.state === 'broken' ? { kind: 'advance', x: f.x, z: f.z } : orderFor(m, k, this.own[k]!); }

  tap(x: number, y: number): boolean {
    if (this.leading !== null) return false;
    if (!this.free) return this.d.session.replaying;
    this.panel.q('.menu').hidden = true;
    const m = this.markAt(x, y), k = this.picked;
    if (k !== null) { if (m) this.order(k, this.asks(m, k), m); return true; }
    if (m?.on === 'own') this.pick(m.army);
    else if (m?.on === 'foe') { const f = this.foe[m.army]!; this.say('attack', f.general, `${f.men.toLocaleString('en-US')} men. ${stateWords(f, { own: this.names.foe, foe: this.names.own }, this.phone)}`, 5); }
    else { this.given = null; this.info = null; this.pollT = this.drawT = 0; }
    return true;
  }

  // ---------- before the battle: dragging an army ----------
  grab(x: number, y: number): boolean {
    if (!this.before || !SIM.placeArmy || this.d.session.replaying) return false;
    const m = this.markAt(x, y), p = this.groundAt(x, y); if (m?.on !== 'own' || !p) return false;
    this.held = { k: m.army, from: p, at: p, shape: this.hulls[this.me]![m.army] ?? [] }; return true;
  }
  drag(x: number, y: number): void {
    const h = this.held, p = h && this.groundAt(x, y); if (!h || !p) return; h.at = p;
    const dx = p[0] - h.from[0], dz = p[1] - h.from[1], shape = h.shape.map(q => [q[0] + dx, q[1] + dz] as const); this.marks.draw('ghost', i => i.ghost(shape, wide(this.d.camera.radius, 0.006)));
  }
  drop(keep: boolean): void {
    const h = this.held; this.held = null; this.marks.draw('ghost', null); if (!h || !keep || !this.before) return;
    const c = this.own[h.k]!, dx = h.at[0] - h.from[0], dz = h.at[1] - h.from[1]; if (Math.hypot(dx, dz) < 4) return;
    SIM.placeArmy!(this.me, h.k, c.x + dx, c.z + dz); this.stand = null; this.pick(h.k); this.moved();
  }

  // ---------- every frame ----------
  frame(dt: number): void {
    this.now += dt; const { camera, session } = this.d, S = this.S; if (S !== this.seen) this.reset();
    this.d.banners.near = Math.max(0, Math.min(1, (215 - camera.radius) / 70));
    this.strips.frame(S.units, camera.riding ? 0 : camera.radius, S.t); this.marks.frame(dt);
    if (!S.commands || startShown()) { flip(this.panel.root, 'under', true); return; }
    flip(this.panel.root, 'under', false);
    if ((this.pollT -= dt) <= 0) { this.pollT = POLL; this.poll(); }
    if ((this.aimT -= dt) <= 0) { this.aimT = 0.07; this.point(); }
    if ((this.staleT -= dt) <= 0) this.stale();
    if ((this.drawT -= dt) <= 0) { this.drawT = REDRAW; this.draw(); }
    const list = this.flown(); if (this.dressT !== this.drawn) { this.dressT = this.drawn; this.labels.dress(list); }
    const g = this.aimed?.on === 'ground' && this.mouse && this.picked !== null ? this.asks(this.aimed, this.picked) : null;
    this.labels.place(list, this.phone, this.d.canvas.clientWidth, this.roof, g && this.mouse ? { x: this.mouse.x, y: this.mouse.y, says: [signFor(g), targetWords(g, this.names, false)] } : null);
    if (session.replaying && this.leading !== null) this.stepOut();
    const told: Rect[] = this.low ? [{ l: 0, t: 0, r: this.phone ? 280 : 384, b: this.low - 4 }] : []; if (this.shown && this.cry) told.push(this.places()[this.seat]!);
    this.struck.frame(S, dt, S.started && !S.over && session.speed > 0, camera.radius, [...this.labels.all, ...told], this.roof, this.phone);
    this.away();
  }
  /** Counts the times something on a standard may have changed. */ private drawn = 0; private dressT = -1;

  /** What the mouse points at, while an army is picked. */
  private point(): void {
    const at = this.picked !== null && this.own[this.picked]!.state !== 'broken' && this.mouse && this.above && !this.held ? this.markAt(this.mouse.x, this.mouse.y) : null;
    const same = sameMark(at, this.aimed), moved = at?.on === 'ground' && this.aimed?.on === 'ground' ? Math.hypot(at.x - this.aimed.x, at.z - this.aimed.z) > 6 : !same;
    if (!moved) return; this.aimed = at; this.labels.lit = at ?? (this.given && this.now - this.given.t < 1.4 ? this.given.mark : null); this.pollT = this.drawT = 0;
  }

  /** The sim's own word on an order, asked again every few seconds. */
  private look(k: number, order: ArmyOrder, age = 2.5): OrderPreview {
    const id = `${k}${order.kind}${order.kind === 'round' ? order.foe + order.hand : ''}`, key = JSON.stringify(order), had = this.looks.get(id); if (had && had.key === key && this.now - had.t < age) return had.look;
    const look = SIM.previewArmy!(this.me, k, order); this.looks.set(id, { t: this.now + (k % 3) * 0.2, key, look }); return look;
  }

  private flown(): Flown[] {
    const { camera, H } = this.d, out: Flown[] = [], k = this.picked, mine = k === null || this.own[k]!.state === 'broken' ? null : this.own[k]!, glow = this.given && this.now - this.given.t < 1.4 ? this.given.k : null;
    const at = (x: number, z: number): [number, number] | null => camera.project(x, H(x, z), z);
    this.own.forEach((c, i) => {
      const o: ArmyOrder | null = mine ? orderFor({ on: 'own', army: i }, k!, mine) : null;
      out.push({ c, foe: false, k: i, at: at(c.x, c.z), mood: this.before ? '' : this.moodOf(c), sign: this.signOf(c), shock: c.state === 'broken' ? 0 : c.struck, pick: i === k || i === glow, means: o && (i !== k || this.phone || this.aimedAt('own', i)) && c.state !== 'broken' ? [signFor(o), targetWords(o, this.names, this.phone)] : null, hands: null, hidden: c.men <= 0 || (!this.above && camera.radius < 170 && i === this.leading) });
    });
    this.foe.forEach((c, i) => {
      const gone = c.state === 'broken', means = !!mine && !gone; let hands: Flown['hands'] = null;
      if (means) {
        const a = Math.atan2(c.x - mine.x, c.z - mine.z), r = reach(this.hulls[this.me ? 0 : 1]![i] ?? [], c.x, c.z, a), s = Math.sin(a), o = Math.cos(a), l = at(c.x - o * r.left, c.z + s * r.left), g = at(c.x + o * r.right, c.z - s * r.right); const open = (hand: 'left' | 'right'): boolean => !this.look(k!, { kind: 'round', foe: i, hand }).refused; if (l && g) hands = { left: l, right: g, ripe: held(c) && c.struck <= 0 && mood(mine) === 'quiet', open: { left: open('left'), right: open('right') } };
      }
      out.push({ c, foe: true, k: i, at: at(c.x, c.z), mood: this.moodOf(c), sign: shaken(c) ? 'blow' : mood(c) === 'quiet' ? signFor(c.order) : 'attack', shock: c.state === 'broken' ? 0 : c.struck, pick: false, means: mine && gone ? ['advance', 'Drive off'] : means ? ['attack', targetWords({ kind: 'attack', foe: i }, this.names, this.phone)] : null, hands, hidden: c.men <= 0 });
    });
    return out;
  }
  private aimedAt(on: 'own' | 'foe', army: number): boolean { return this.aimed?.on === on && this.aimed.army === army; }
  /** A fresh blow into his side is trouble, whatever his state says. */
  private moodOf(c: CommandView): 'quiet' | 'hot' | 'bad' { return shaken(c) ? 'bad' : mood(c); }
  private signOf(c: CommandView): Sign { const m = this.before ? 'quiet' : mood(c); return !this.before && shaken(c) ? 'blow' : m === 'bad' ? 'bad' : m === 'hot' ? 'attack' : signFor(c.order); }

  /** Panels: five times a second, and at once after he did something. */
  private poll(): void {
    this.seatSound(); this.drawn++; const { panel, S, me, names, phone } = this, q = (s: string): HTMLElement => panel.q(s), before = this.before, live = S.started && !this.d.session.replaying;
    // Where the armies stand.
this.outline();
    if (live) this.listen();
    // The bar at the top.
    let a = 0, b = 0, na = 0, nb = 0; for (const u of S.units) { if (u.state !== 'ready') continue; const v = u.n * u.T.val; if (u.side === me) { a += v; na += u.n; } else { b += v; nb += u.n; } } // men who run do not count, as on the cards
    words(q('[data-t=men0]'), na.toLocaleString('en-US')); words(q('[data-t=men1]'), nb.toLocaleString('en-US')); q('[data-w=str]').style.width = Math.round(a / (a + b || 1) * 100) + '%';
    words(q('[data-t=clock]'), fmtTime(tickSeconds(S.tick)));
    const speed = this.d.session.speed; for (const v of [1, 2, 4]) flip(q(`[data-do="speed:${v}"]`), 'on', speed === v); flip(q('[data-do=pause]'), 'on', !speed); if (speed) words(q('.cycle span'), speed + 'x'); flip(q('[data-do=auto]'), 'on', S.aiSides[me]);
    flip(panel.root, 'before', before); flip(panel.root, 'aims', before && this.picked !== null); for (const s of ['side', 'behind', 'left', 'right']) flip(q(`[data-do="stand:${s}"]`), 'on', this.stand === s);
    q('.stands').hidden = !SIM.placeArmy;
    // The generals.
    this.own.forEach((c, k) => {
      const e = q(`.gen[data-do="army:${k}"]`), m = before ? 'quiet' : this.moodOf(c), n = this.inHand(k).length, badge = e.querySelector<HTMLElement>('.mine')!;
      flip(e, 'sel', this.picked === k || this.given?.k === k && this.now - this.given.t < 1.4); flip(e, 'hot', m === 'hot'); flip(e, 'bad', m === 'bad'); flip(e, 'led', this.leading === k);
      words(e.querySelector('.do')!, c.state === 'broken' ? 'His men are scattered' : orderWords(c.order, names));
      write(e.querySelector('.st')!, sign(this.signOf(c)) + esc(before ? phone ? orderShort(c.order) : willBe(c.order, this.look(k, c.order).eta) : stateWords(c, names, phone || this.leading !== null)));
      write(e.querySelector('.firm')!, before ? '' : (['set', 'backed'] as const).filter(f => c[f]).map(f => `<em class="${f}">${pip(f)}<span>${FIRM[f][0]}</span></em>`).join(''));
      const w = Math.round(c.men / Math.max(1, c.start) * 100) + '%', bar = e.querySelector<HTMLElement>('.men i')!; if (bar.style.width !== w) bar.style.width = w;
      badge.hidden = !n; words(badge, String(n)); const tip = `Men\t${c.men.toLocaleString('en-US')} of ${c.start.toLocaleString('en-US')} still fight.${n ? `\nIn your hand\t${n === 1 ? 'You lead one unit' : `You lead ${n} units`} of this army.` : ''}\n${[...firmTips(c), ORDER_TIPS[c.order.kind]].join('\n')}`; if (e.dataset.tip !== tip) e.dataset.tip = tip;
    });
    this.panel.q('.rear').hidden = !phone || before || this.picked === null || !this.above || this.own[this.picked]!.state === 'broken';
    // All of one side's armies are broken: he hears it once, before what is left leaves the field.
    // When both are, the one whose men leave the field has lost it.
    const all = (cs: readonly CommandView[]): boolean => cs.every(c => c.state === 'broken'), left = live && !S.over ? S.events.filter(e => e.kind === 'flight').at(-1) : undefined;
    const lost = !live || S.over ? null : left ? left.side === this.me ? 'own' : 'foe' : all(this.foe) === all(this.own) ? null : all(this.foe) ? 'foe' : 'own';
    if (!lost) this.lostAt = null;
    if (lost && lost !== this.verdict) {
      const runs = !!left; this.lostAt ??= S.t; // the Sim decides within a moment whether they run or come once more
      if (runs || S.t - this.lostAt > 2) { this.verdict = lost; this.lostAt = null; this.struck.say(lost === 'foe', lost === 'foe' ? 'The enemy line is broken' : 'Your line is broken', runs ? 'What is left leaves the field' : 'What is left strikes once more'); }
    }
    this.slip(); this.sayings(live); this.hand();
  }

  /** The line about an order: the one he points at, the one he gave, or the one that army has. */
  private slip(): void {
    const e = this.panel.q('.slip'), { names, phone } = this; let html = '', bad = false;
    if (this.info && this.now > this.infoT) this.info = null;
    if (this.given && this.now - this.given.t > GLOW) { this.given = null; this.drawT = 0; }
    const row = (s: Sign, head: string, text: string, end = '', tip = ''): string => `<div class="in"${tip ? ` data-tip="${esc(tip)}"` : ''}>${sign(s)}<div class="tx"><b>${esc(head)}</b><span>${esc(text)}</span></div>${end}</div>`, g = this.given, k = this.picked;
    // On a phone his card is lit while he is picked, so the line has the room for the order alone.
    const says = (n: string, o: ArmyOrder): string => (phone ? orderHead(o, names).replace(/^./, c => c.toUpperCase()) : `${n}: ${orderHead(o, names)}`);
    const down = k === null || this.before ? '' : button('lead:' + k, phone ? 'Lead' : 'Lead him', { label: 'Lead him', tip: 'Go down to his men and order any unit yourself. He leads the others.' });
    if (this.leading !== null || this.d.session.replaying || this.S.over) html = '';
    else if (this.info) { html = row(this.info.sign, this.info.head, this.info.text); bad = this.info.sign === 'bad'; }
    else if (k !== null && this.aimed) {
      const o = this.asks(this.aimed, k), look = this.look(k, o, 1); bad = !!look.refused;
      html = row(bad ? 'bad' : signFor(o), says(names.own[k]!, o), look.refused ? REFUSED[look.refused] : promise(o, look.eta, names, phone, 'foe' in o ? this.foe[o.foe] : undefined, this.own[k]), down, ORDER_TIPS[o.kind]);
    } else if (k !== null) {
      const c = this.own[k]!; html = row(this.signOf(c), says(c.general, c.order), this.before ? willBe(c.order, this.look(k, c.order).eta) : stateWords(c, names, phone), (phone ? markHtml([...firmTips(c), ORDER_TIPS[c.order.kind]].join('\n')) : '') + down);
    } else if (g) html = row(signFor(g.order), `${names.own[g.k]}: ${orderHead(g.order, names)}`, promise(g.order, g.look.eta, names, phone, 'foe' in g.order ? this.foe[g.order.foe] : undefined), g.before ? button('undo', phone ? '' : 'Take back', { sign: 'undo', label: 'Take back', tip: 'He goes on with the order he had.' }) : '', ORDER_TIPS[g.order.kind]);
    if (!html && !this.taught && this.leading === null && !this.d.session.replaying && !this.S.over && this.own.every(c => c.state !== 'broken')) html = row('attack', phone ? 'Tap an army' : 'Click an army, then its target', phone ? 'Then its target, or the ground' : 'An enemy to attack, a friend to support, or the ground');
    e.hidden = !html; if (html) write(e, html); flip(e, 'no', bad);
  }

  // ---------- what the generals say ----------
  private listen(): void {
    // He may say it half a minute late, when he already does the next thing: so what he went over from is kept.
    this.own.forEach((c, k) => { const from = this.was[k]; if (from && wentOver(from, c.order)) this.went[k] = { from, to: c.order, t: this.S.t }; }); this.was = this.own.map(c => c.order);
    const all: readonly ArmyReport[] = this.S.reports ?? []; if (this.heard > all.length) this.heard = 0;
    for (; this.heard < all.length; this.heard++) {
      const r = all[this.heard]!; if (r.side !== this.me || this.S.t - r.t > 12) continue;
      const c = this.own[r.army]!, went = this.went[r.army], late = went && (r.kind === 'done' || r.kind === 'cannot') && this.S.t - went.t < 35 ? went : null, text = saying(r, late?.from ?? c.order, late?.to ?? c.order, c.foe, this.names);
      if (r.kind === 'help' && this.leading !== r.army) { if (this.cry?.k !== r.army) this.seatT = -9; this.cry = { k: r.army, text, t: this.now }; this.news = this.news.filter(n => n.k !== r.army); continue; }
      this.news.unshift({ k: r.army, text, at: fmtTime(r.t), t: this.now }); this.news.length = Math.min(this.news.length, 4);
    }
    if (this.cry && (this.own[this.cry.k]!.state !== 'help' || this.now - this.cry.t > (this.leading === null ? CRY : CRY_LED))) this.cry = null; // his card and his standard go on asking
  }
  private sayings(live: boolean): void {
    const { panel, names, phone } = this, c = live && !this.S.over ? this.cry : null;
    this.news = this.news.filter(n => this.now - n.t < NEWS); const list = live ? this.news.slice(0, phone ? (c ? 0 : this.above ? 2 : 1) : c ? 2 : 3) : [];
    let cry = '';
    if (c) {
      const free = this.own[c.k]!.helper, helper = free !== null && this.own[free]!.order.kind === 'round' ? null : free; // one who is on his way round is not called off it
      cry = `<div class="cry"><div class="in">${face(c.k)}<div class="tx"><button class="go" data-do="fly:${c.k}"><h2>${esc(names.own[c.k]!)}</h2><p>${esc(c.text)}</p></button><div class="row">${button('lead:' + c.k, 'Lead him', { cls: 'main', tip: 'Go down to his men and order any unit yourself. He leads the others.' })}${helper === null ? '' : button(`send:${helper}:${c.k}`, phone ? names.own[helper]! : `Send ${names.own[helper]}`, { sign: 'support', label: `Send ${names.own[helper]}`, tip: ORDER_TIPS.support })}${this.own[c.k]!.order.kind === 'fallBack' ? '' : button('back:' + c.k, phone ? '' : 'Fall back', { ...(phone && { sign: 'down' as const }), label: 'Fall back', tip: ORDER_TIPS.fallBack })}</div></div>${button('hush', '', { cls: 'hush', sign: 'close', label: 'Close' })}</div></div>`;
    }
    if (write(panel.q('.cries'), cry) && cry && !this.shown) this.seatT = -9; this.shown = !!cry; const seat = this.sit();
    // Each message is one element for as long as it stays, so that a new one slides in and the others only move.
    // A line that would lie over a standard, or over a target he may want, does not show, nor do the older ones below it.
    const had = new Set(([...panel.q('.news').children] as HTMLElement[]).map(e => e.dataset.id)), [left, top] = this.corner(), wide_ = phone ? 262 : 360, tall = phone ? 46 : 54, start = top + (seat && this.seat === 0 ? seat.b - seat.t + 7 : 0);
    const cut = list.findIndex((n, i) => { const r = grown({ l: left, r: left + wide_, t: start + i * (tall + 7), b: start + i * (tall + 7) + tall }, had.has(`${n.k}${n.at}${n.text}`) ? -3 : 4); return this.labels.all.some(b => meet(r, b)); }); if (cut >= 0) list.length = cut;
    const box = panel.q('.news'), want = new Set(list.map(n => `${n.k}${n.at}${n.text}`));
    for (const e of [...box.children] as HTMLElement[]) if (!want.has(e.dataset.id!)) e.remove();
    list.forEach((n, i) => {
      const id = `${n.k}${n.at}${n.text}`; let e = ([...box.children] as HTMLElement[]).find(x => x.dataset.id === id);
      if (!e) { e = document.createElement('button'); e.className = 'say'; e.dataset.id = id; e.dataset.do = 'fly:' + n.k; e.innerHTML = `<span class="in">${face(n.k)}<span class="tx"><time>${n.at}</time><b>${esc(names.own[n.k]!)}</b>${esc(n.text)}</span></span>`; }
      if (box.children[i] !== e) box.insertBefore(e, box.children[i] ?? null); flip(e, 'old', this.now - n.t > 6);
    });
    this.low = list.length ? start + list.length * (tall + 7) : seat && this.seat === 0 ? seat.b : 0;
  }
  /** Where the cry stands: at the left as long as it covers no standard there. */
  private seat = 0; private seatT = -9; private shown = false;
  /** The left top corner of what the generals say. */
  private corner(): [number, number] { const e = this.panel.q('.left'); return [e.offsetLeft, e.offsetTop]; }
  /** The places it can stand: under the bar at the left and at the right, and above the cards at the left and at the right. */
  private places(): Rect[] {
    const e = this.panel.q('.cries'), [l, t] = this.corner(), w = e.offsetWidth || (this.phone ? 318 : 446), h = e.offsetHeight || (this.phone ? 112 : 127), W = this.d.canvas.clientWidth, low = this.d.canvas.clientHeight - (this.phone ? 80 : 134), at = (x: number, y: number): Rect => ({ l: x, t: y, r: x + w, b: y + h });
    return [at(l, t), at(W - l - w, t), at(l, low - h), at(W - l - w, low - h)];
  }
  /** Puts it there. It moves only when it would hide the army that cries, and never from under his hand. */
  private sit(): Rect | null {
    const e = this.panel.q('.cries'), left = this.panel.q('.left'), c = this.cry; if (!c || !e.firstElementChild) { left.style.paddingTop = '0'; return null; }
    const places = this.places(), all = this.labels.stood.map(s => ({ box: grown(s.box, 3), weight: s.on === 'foe' ? this.picked === null ? 2 : 4 : s.army === c.k ? 10 : 3 })), slip = this.panel.q('.slip'); if (!slip.hidden) { const r = slip.getBoundingClientRect(); all.push({ box: { l: r.left, t: r.top, r: r.right, b: r.bottom }, weight: 10 }); }
    const hides = all.some(s => s.weight === 10 && meet(places[this.seat]!, s.box));
    if (!this.above) this.seat = 0; else if (this.seatT < 0 || (hides && this.now - this.seatT > 2.5 && !e.matches(':hover'))) { this.seat = clearest(places, all); this.seatT = this.now; }
    const p = places[this.seat]!; e.style.transform = `translate(${p.l}px,${p.t}px)`; left.style.paddingTop = this.seat === 0 ? p.b - p.t + 7 + 'px' : '0'; return p;
  }
  /** An arrow at the edge of the screen toward each of his armies that is out of sight: burning when it asks for help, quiet otherwise. */
  private away(): void {
    const { camera, canvas, session } = this.d, on = this.S.started && !this.S.over && !session.replaying, W = canvas.clientWidth, Hh = canvas.clientHeight, placed: Rect[] = [...this.struck.rects], cry = this.cry && this.above && this.seat ? this.places()[this.seat]! : null;
    const order = this.own.map((c, k) => ({ c, k, help: c.state === 'help' || shaken(c), foe: -1 })).sort((a, b) => Number(b.help) - Number(a.help));
    // One to the nearest enemy army, when he sees none of them.
    const at = camera.cam.target, left = this.foe.map((c, i) => ({ c, i })).filter(f => f.c.men > 0 && f.c.state !== 'broken').sort((a, b) => Math.hypot(a.c.x - at.x, a.c.z - at.z) - Math.hypot(b.c.x - at.x, b.c.z - at.z)), up = this.labels.stood, blind = left.length > 0 && !up.some(s => s.on === 'foe');
    const near = left[0] ?? { c: this.foe[0]!, i: 0 }; order.push({ c: near.c, k: this.own.length, help: false, foe: near.i });
    for (const { c, k, help, foe } of order) {
      let e = this.arrows[k]; const seen = up.some(s => s.on === 'own' && s.army === k && foe < 0 && s.box.r > 24 && s.box.l < W - 24 && s.box.t < Hh - (this.phone ? 84 : 140));
      // The quiet ones only while he looks over the field: not under his orders, and not when he leads and has the other two at the left anyway.
      if (!on || seen || (foe >= 0 && !blind) || k === this.leading || c.men <= 0 || (!help && (!this.above || this.picked !== null || c.state === 'broken'))) { if (e) e.hidden = true; continue; }
      e ??= this.arrows[k] = this.panel.mark('away', ''); e.hidden = false; flip(e, 'calm', !help); flip(e, 'them', foe >= 0); if (write(e, button(foe >= 0 ? 'foe:' + foe : 'fly:' + k, c.general, { sign: 'to' }))) e.dataset.w = String((e.firstElementChild as HTMLElement).offsetWidth);
      const cam = camera.cam.target, [fx, fz] = camera.forward(), dx = c.x - cam.x, dz = c.z - cam.z, r = dx * fz - dz * fx, f = dx * fx + dz * fz, m = Math.hypot(r, f) || 1, ux = r / m, uy = -f / m, half = Number(e.dataset.w) / 2 || 60, iw = W / 2 - half - 14, ih = Hh / 2 - (this.phone ? 104 : 160), t = Math.min(iw / Math.max(1e-3, Math.abs(ux)), ih / Math.max(1e-3, Math.abs(uy)));
      const x = W / 2 + ux * t, at = (v: number): Rect => ({ l: x - half - 4, r: x + half + 4, t: v - 26, b: v + 26 }); let y = Hh / 2 + uy * t;
      if (this.low && x < (this.phone ? 400 : 510)) y = Math.max(y, this.low + 30); // clear of what they say, of the cry, and of each other
      if (cry && meet(cry, at(y))) y = this.seat === 1 ? cry.b + 30 : cry.t - 30;
      for (const q of placed) if (meet(q, at(y))) y = q.b + 26;
      placed.push(at(y)); e.style.transform = `translate(${x.toFixed(0)}px,${y.toFixed(0)}px)`; e.style.setProperty('--turn', Math.atan2(uy, ux).toFixed(2) + 'rad');
    }
  }
  private readonly arrows: HTMLElement[] = []; /** The lower edge of what the generals say, or 0. */ private low = 0;

  // ---------- stepping in ----------
  private hand(): void {
    const k = this.leading, lead = this.panel.q('.lead'), bar = this.panel.q('.unitbar'); lead.hidden = k === null; if (k === null) { write(bar, ''); return; }
    const us = this.unitsOf(k), mine = this.inHand(k).length, rest = us.filter(u => SIM.active(u)).length - mine, { sel } = this.d, name = this.names.own[k]!;
    write(lead, `<div class="in">${face(k)}<div class="tx"><b>You lead ${esc(this.phone ? name : `${name}'s army`)}</b><span>${mine === 0 ? 'No units in your hand' : mine === 1 ? '1 unit in your hand' : `${mine} units in your hand`}${this.phone ? '' : `. He leads ${mine ? 'the other' : 'all'} ${rest}`}</span></div>${button('give', 'Give back', { cls: 'main', tip: `${name} takes your units from where they stand and goes on with his order.` })}</div>`);
    const look = (list: readonly UnitView[]): string => (list.some(u => sel.has(u)) ? ' mine' : list.some(u => u.inHand) ? ' held' : '') + (list.length && list.every(u => u.state === 'routing') ? ' run' : ''), share = (list: readonly UnitView[]): number => Math.round(list.reduce((s, u) => s + (u.state === 'ready' ? u.n : 0), 0) / Math.max(1, list.reduce((s, u) => s + u.start, 0)) * 100);
    const small = this.phone || innerWidth < us.length * 47 + 64;
    write(bar, PILES.map(([cls, title]) => {
      const all = us.filter(u => u.T.cls === cls), on = all.filter(u => SIM.active(u)); if (!all.length) return '';
      if (small) { const s = on.filter(u => sel.has(u)).length; return `<button class="big${on.length ? look(on) : ' run'}" data-do="pile:${cls}" aria-label="${title}"><span class="ic">${ICONS[cls]}${all.length > 1 ? s ? `${s}/${on.length}` : on.length : ''}</span><b>${title}</b><span class="mo"><i style="width:${share(all)}%"></i></span></button>`; }
      return `<div class="pile"><span>${title}</span><div class="r">${all.map(u => `<button class="u${look([u])}${SIM.active(u) ? '' : ' off'}" data-do="unit:${u.id}" data-tip="${esc(`${u.name}\t${u.n} of ${u.start} men. ${u.state === 'ready' ? u.mlabel : 'Routing'}`)}" aria-label="${esc(u.name)}"><span class="ic">${ICONS[cls]}</span><b>${u.n}</b><span class="mo"><i style="width:${u.state === 'ready' ? Math.max(4, Math.min(100, Math.round(u.morale / u.T.mor * 100))) : 100}%"></i></span></button>`).join('')}</div></div>`;
    }).join(''));
  }

  // ---------- on the ground ----------
  private draw(): void {
    this.drawn++; const { marks, S, me } = this, R = this.d.camera.radius, own = this.own, foe = this.foe, hide = this.d.session.replaying || S.over, w = wide(R, 0.0062), glow = this.given && this.now - this.given.t < GLOW ? this.given : null;
    if (!this.aimed && !glow) this.labels.lit = null; else if (glow && this.picked === null) this.labels.lit = this.now - glow.t < 1.4 ? glow.mark : null;
    const k = hide || !this.above ? null : this.picked ?? (glow && !S.started ? glow.k : null), shape = (side: 0 | 1, i: number): P[] => this.hulls[side]![i] ?? [];
    const p = k === null ? null : shape(me, k); marks.draw('picked', p?.length ? i => i.picked(p, w) : null);
    // One enemy army burns at the edge: the one he points at, or else the nearest.
    const at = this.aimed?.on === 'foe' || this.aimed?.on === 'round' ? this.aimed.army : null, near = this.picked === null || hide ? null : at ?? foe.map((f, i) => [f.state === 'broken' ? Infinity : Math.hypot(f.x - own[this.picked!]!.x, f.z - own[this.picked!]!.z), i] as const).sort((a, b) => a[0] - b[0])[0]?.[1] ?? null;
    const t = near === null ? null : shape(me ? 0 : 1, near); marks.draw('target', t?.length ? i => i.target(t, w) : null);
    own.forEach((c, i) => {
      const h = shape(me, i), bad = !hide && c.state === 'help' && i !== this.leading && h.length > 0; marks.draw('trouble' + i, bad ? m => m.trouble(h, w) : null);
      this.drawOrder(i, c, hide ? null : this.picked === i && this.aimed ? this.asks(this.aimed, i) : c.order, glow?.k === i || this.picked === i);
    });
    // What makes an army stand: the wall of one that is set, the arc behind one that is backed. The enemy's too: that is where not to run into him.
    for (const side of [0, 1] as const) S.commands![side].forEach((c, i) => this.drawFirm(side, i, c, hide ? null : shape(side, i), w));
    // The units in his hand.
    const l = this.leading; if (l === null || hide) { marks.draw('hand', null); return; }
    const us = this.unitsOf(l).filter(u => u.state === 'ready' && (u.inHand || this.d.sel.has(u))), sel = us.filter(u => this.d.sel.has(u)); this.drawT = 0.25;
    marks.draw('hand', us.length ? i => {
      for (const u of us) { const b = this.strips.block(u); if (b) i.ring(hull(corners(b, 1.5), 1.2), wide(R, 0.0028), this.d.sel.has(u)); }
      if (sel.length <= 6) for (const u of sel) if (u.order.kind === 'move' && u.order.x !== undefined && u.order.z !== undefined && Math.hypot(u.order.x - u.mx, u.order.z - u.mz) > 14) i.arrow([[u.mx, u.mz], [u.order.x, u.order.z]], wide(R, 0.007), 0.9);
    } : null);
  }
  private drawFirm(side: 0 | 1, k: number, c: CommandView, h: readonly P[] | null, w: number): void {
    const name = `firm${side}${k}`, { marks } = this, on = !!h?.length && c.state !== 'broken' && this.S.started && (c.set || c.backed); if (!on) { marks.draw(name, null); this.firm.delete(name); return; }
    const r = reach(h, c.x, c.z, c.facing), s = Math.sin(c.facing), f = Math.cos(c.facing), across = Math.min(r.left, r.right), key = `${c.set}${c.backed}`, grow = this.firm.get(name) !== key; this.firm.set(name, key);
    const own = side === this.me, tone: Rgba = own ? [LAST[0], LAST[1], LAST[2], 0.8] : [...rgb(SIDE[side].dot), 0.75], at = c.order.kind === 'hold' ? c.order : c, t = mood(c) === 'quiet' ? w * 0.75 : w * 0.6;
    marks.draw(name, i => {
      if (c.set) i.wall(at.x + s * (r.ahead + 7), at.z + f * (r.ahead + 7), c.facing, across * 0.92, t * 0.8, tone);
      if (c.backed) i.brace(c.x - s * (r.behind + 6), c.z - f * (r.behind + 6), c.facing, across * 0.8, t, tone);
    }, grow);
  }
  private firm = new Map<string, string>();
  private bold = new Map<number, string>();
  /** What an army is about, on the ground: bright while he deals with it, faint when it is only on its way. */
  private drawOrder(k: number, c: CommandView, o: ArmyOrder | null, bright: boolean): void {
    const name = 'order' + k, { marks, S, me } = this, R = this.d.camera.radius, before = !S.started, h = this.hulls[me]![k] ?? [], m = this.moodOf(c);
    const strong = bright || before; if (!o || !h.length || c.state === 'broken' || (this.leading !== null && !strong) || (!strong && m !== 'quiet' && o.kind !== 'support')) { marks.draw(name, null); this.bold.delete(k); return; }
    const w = wide(R, strong ? 0.0105 : 0.005), a = strong ? 1 : 0.5, key = JSON.stringify([o, bright]), grow = bright && this.bold.get(k) !== key; this.bold.set(k, key);
    const r = reach(h, c.x, c.z, c.facing), s = Math.sin(c.facing), f = Math.cos(c.facing), side = Math.min(r.left, r.right) * 0.9;
    if (o.kind === 'support') {
      const to = this.own[o.friend]; if (!to) { marks.draw(name, null); return; }
      const th = this.hulls[me]![o.friend] ?? [], line = leave([...leave([[c.x, c.z], [to.x, to.z]], h)].reverse(), th).reverse(); marks.draw(name, i => i.embers(line, w * 0.8, strong ? 1 : 0.8), grow); return;
    }
    const look = this.look(k, o, bright ? 1.2 : 2.5); if (look.refused) { marks.draw(name, null); return; }
    const fh = 'foe' in o ? this.hulls[me ? 0 : 1]![o.foe] ?? [] : [], him = 'foe' in o ? this.foe[o.foe] : undefined;
    // Round an army it bends, and turns in to the side that he strikes.
    const all = look.path.length < 2 ? [] : o.kind === 'round' && him && fh.length ? leave([...smooth([...look.path, [him.x, him.z]], 4)].reverse(), fh).reverse() : even(look.path, 4), path: P[] = all.length ? leave(all, h) : [], long = path.reduce((n, p, i) => i ? n + len(path[i - 1]!, p) : 0, 0), end = look.path[look.path.length - 1];
    if (o.kind === 'hold' && c.set && !bright) { marks.draw(name, null); return; } // his wall stands there
    if (o.kind === 'hold' || c.state === 'inPlace') { const x = end?.[0] ?? c.x, z = end?.[1] ?? c.z; marks.draw(name, i => i.front(x + s * (r.ahead + 5), z + f * (r.ahead + 5), c.facing, side, w * 0.55, a), grow); return; }
    if (long < 20) { marks.draw(name, null); return; }
    // A line of battle where he means to stand; an arrow only touches the front of an enemy.
    const cut = o.kind === 'attack' && fh.length ? leave([...path].reverse(), fh).reverse() : path;
    // Two armies close together leave little ground between them: then it starts among his own men.
    const need = Math.ceil(w * 13 / 4), last = all.length - (path.length - cut.length), tip = cut.length < need ? all.slice(Math.max(0, last - need), last) : cut;
    marks.draw(name, i => { i.arrow(tip.length > 3 ? thin(tip) : tip, w, a); if ((o.kind === 'advance' || o.kind === 'fallBack') && strong) i.front(o.x, o.z, c.facing, side, w * 0.4, 0.8); }, grow);
  }
}
/** A few points of a dense path, so that the line through them is smooth. */
function thin(p: readonly P[]): P[] { const n = Math.min(12, p.length), out: P[] = []; for (let i = 0; i < n; i++) out.push(p[Math.round(i * (p.length - 1) / (n - 1))]!); return out; }

/** Orders to units. Before each of them the units are taken from their general. */
const TO_UNITS = ['move', 'attack', 'charge', 'faceToward', 'halt', 'toggleRun', 'toggleGuard', 'toggleLoose', 'toggleTestudo', 'toggleShieldWall', 'togglePhalanx', 'toggleFireAtWill', 'toggleSkirmish', 'wider', 'deeper', 'turnLeft', 'turnRight', 'applyFormation', 'toggleGroup', 'toggleSpecial', 'deploy'] as const satisfies readonly (keyof BattleActions)[];
/** The actions of a battle with generals. `general` is null in every other battle, where nothing changes. */
export function underGenerals(a: BattleActions, session: Session, general: () => Command | null): BattleActions {
  const out = { ...a }, slots = out as unknown as Record<string, (...args: unknown[]) => void>;
  for (const k of TO_UNITS) { const f = a[k] as (...args: unknown[]) => void; slots[k] = (...args) => { if (!session.replaying) general()?.take(); f(...args); }; }
  // The button on the first card leads to the field, where the armies stand ready. Begin battle is there.
  out.begin = watch => { const g = general(); if (g && !watch && startShown()) g.takeField(); else a.begin(watch); };
  out.resetCamera = () => { const g = general(); if (g) g.high(); else a.resetCamera(); };
  out.rally = () => { const g = general(), k = g?.leads ?? null; if (k === null) a.rally(); else if (session.S.started && !session.replaying) SIM.captainRally(session.me, k); };
  return out;
}
