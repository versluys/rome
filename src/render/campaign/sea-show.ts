// Shows a battle at sea on the campaign map (#319). The fleets on the map open out into their ships, the ships fight
// (sea-film.ts says what they do, map/layers/sea-fight.ts draws them), and the camera follows (sea-camera.ts). At the end it goes to a
// ship of the winner, whose banner goes up on her. By then she is the figure of the fleet on the map again, so when the
// camera goes back out nothing changes places: the other ships come in to her, and she sails to where the fleet lies.
//
// Who asks for less motion in his system's settings gets one still view of the whole fight, one of the winner, and the map.
import { type CampaignEvent, type CampaignState, peopleOf } from '../../shared/campaign';
import type { ArmiesInput } from '../map/army';
import type { Pt } from '../map/army/route';
import { FILM_PX, type Figure, type Stage } from '../map/army/stage';
import type { FigureMaker } from '../map/layers/armies';
import type { Fold, SeaFight } from '../map/layers/sea-fight';
import { LONG, LOOKS } from '../map/layers/ship-size';
import type { Sailor } from './fleets';
import { fleetsOf } from './film';
import { kindOf } from './sea';
import { fly, frame, type Free, type Key, type Lens, type Point, type Shot } from './sea-camera';
import { SeaCaption } from './sea-caption';
import { APPROACH_S, berth, BOUT_S, END_S, onMap, REST_S, seaFight, type Fight, type Ground, type Now, type Side } from './sea-film';

/** Seconds: the fleets open out, the winner lies before the camera, and everybody goes back to his place on the map. */
const IN_S = 0.9, HOLD_S = 1.7, OUT_S = 0.9;
/** The camera's way to the winner: seconds after the end has begun, and before the winner's banner goes up. */
const LEAVES_S = 0.7;
/** The film comes this much nearer than the player can, and the winner's ship may do so too. */
const NEAREST = 0.42;
/** The top of a mast and of a banner over the water, metres of the figures. */
const MAST = 1.3, BANNER = 3.35;
/** In the last picture the banner stands this high, so that the ship under it is seen large. On the map it goes up all the way. */
const HOIST = 0.74;
/** While the film runs the page is only the fight: no buttons, no names (hud.ts keeps Skip). */
export const SHOW_CSS = `
#mapRoot.play .cbar,#mapRoot.play .news,#mapRoot.play .minfo,#mapRoot.play .mmarch,#mapRoot.play .mnext,#mapRoot.play .mturn,#mapRoot.play .mturn div,#mapRoot .mlabels,#mapRoot .aover,#mapRoot .hmarks{transition:opacity .35s,visibility .35s}
#mapRoot.play.film .cbar,#mapRoot.play.film .mbar,#mapRoot.play.film .news,#mapRoot.play.film .minfo,#mapRoot.play.film .mlegend,#mapRoot.play.film .mmarch,#mapRoot.play.film .mnext,#mapRoot.play.film .mturn div,#mapRoot.film .mlabels,#mapRoot.film .aover,#mapRoot.film .hmarks{opacity:0;visibility:hidden;pointer-events:none}
#mapRoot.play.film .mturn::before,#mapRoot.play.film .mturn::after{display:none}
@media (prefers-reduced-motion:reduce){#mapRoot.play *{transition:none!important}}
`;

export interface ShowDeck {
  readonly i: ArmiesInput; readonly stage: Stage<Figure>;
  readonly wet: (x: number, z: number) => boolean;
  stand(hex: string): Pt;
  unit(id: number): Sailor | undefined;
  /** Everybody on the map, armies too. */ figures(): readonly Figure[];
  make(): FigureMaker | null;
  drop(id: number): void;
  /** The figure of a fleet as it is after the battle: its kind of ship may be another. */ dress(u: Sailor, after: CampaignState): void;
  /** The badges of the harbors. */ marks(on: boolean): void;
}
/** A figure of the map and the ship of the film that it is. */
interface Pair { readonly u: Sailor; readonly ship: number }
interface Running {
  readonly fight: Fight; readonly scene: SeaFight; readonly event: CampaignEvent; readonly after: CampaignState; readonly gone: readonly number[];
  stage: 'ready' | 'in' | 'fight' | 'hold' | 'out';
  /** Seconds in this stage, and of the film. */ clock: number; t: number;
  ground: Ground; caption: SeaCaption | null; /** Side 0 is on the right in the window. */ turned: boolean;
  open: readonly Pair[]; close: Pair[]; hero: number; /** What is still to be made ready for the end, one thing a frame. */ todo: (() => void)[];
  others: readonly Figure[]; frames: number;
  /** The camera's way, and what of it is still to be worked out, one shot a frame. */ keys: Key[]; plan: (() => Key)[]; from: Shot; home: Shot; /** Where this left the camera, or null once he has moved it himself. */ cam: Shot | null;
  done: (() => void) | null;
}
const ease = (x: number): number => { const t = Math.max(0, Math.min(1, x)); return t * t * (3 - 2 * t); };
const blank = (): Now => ({ x: 0, z: 0, heading: 0, speed: 0, hull: 0, sink: 0, strike: 0, bridge: 0, away: false, jolt: 0, lean: 1 });

export class SeaShow {
  private on: Running | null = null;
  /** The next battle, made ready while the fleets still sail to it. */
  private next: { event: CampaignEvent; fight: Fight; scene: Promise<SeaFight | null>; made: SeaFight | null; more: boolean; scale: number; frames: number } | null = null;
  /** One that is to come, not begun yet: the frame of the order has enough to do. */
  private later: { event: CampaignEvent; frames: number } | null = null;
  /** What is left of old ones, to be thrown away. */
  private spent: (() => void)[] = [];
  private readonly calm = typeof matchMedia === 'function' && matchMedia('(prefers-reduced-motion: reduce)').matches;
  /** For the QA scripts: the film stands still at this second. */
  still: number | null = null;
  constructor(private readonly d: ShowDeck) {}

  /** How far the film is, or null. */
  get filming(): { t: number; length: number; stage: string } | null { const f = this.on; return f && f.stage !== 'ready' ? { t: f.t, length: f.fight.length, stage: f.stage } : null; }
  /** How much the window belongs to the film: 0 the map, 1 the film. */
  get share(): number { const f = this.on; return !f || f.stage === 'ready' ? 0 : f.stage === 'in' ? Math.min(1, f.clock / IN_S) : f.stage === 'out' ? 1 - Math.min(1, f.clock / OUT_S) : 1; }
  /** Something is still in motion: the card of the battle waits for it. */
  get busy(): boolean { return !!this.on; }

  /** A battle is coming: make its ships ready. Null: none is, and what was made for one goes. */
  expect(e: CampaignEvent | null): void {
    const old = this.next; this.next = null;
    if (old) void old.scene.then(x => { if (x) this.spent.push(...x.leave()); });
    this.later = e && { event: e, frames: 8 };
  }
  private build(e: CampaignEvent): void {
    this.later = null;
    const b = e?.sea, make = this.d.make(), { i } = this.d, c = i.camera;
    if (!b?.film || !make?.fight) return;
    const fight = seaFight(b.film, b.winner), W = i.root.clientWidth, H = i.root.clientHeight;
    const px = H / (2 * c.minDist * 1.15 * Math.tan(c.cam.fov / 2)), scale = Math.min((W * 0.46) / (fight.half[0] * px), (H * 0.4) / (fight.half[1] * px * Math.cos((65 * Math.PI) / 180)), 5.2);
    const scene = make.fight(fight, [peopleOf(b.sides[0].faction), peopleOf(b.sides[1].faction)], 2.9 * scale * px * Math.min(2, window.devicePixelRatio || 1)).catch(x => { console.warn('map: the battle could not be shown', x); return null; });
    const mine = this.next = { event: e, fight, scene, made: null as SeaFight | null, more: true, scale, frames: 0 };
    void scene.then(x => { mine.made = x; });
  }

  /** Shows it. Comes back when he has seen who won; the way back to the map goes on after that. False when it cannot be shown. */
  async film(e: CampaignEvent, gone: readonly number[], after: CampaignState, skip: () => boolean): Promise<boolean> {
    const { i } = this.d;
    this.finish();
    if (this.next?.event !== e) { this.expect(null); this.build(e); }
    const r = this.next, scene = await r?.scene;
    if (!r || !scene) { this.next = null; return false; }
    if (skip() || i.gone.aborted) { this.expect(null); return true; }
    const nil: Shot = { x: 0, z: 0, dist: 0 };
    await new Promise<void>(done => { this.on = { fight: r.fight, scene, event: e, after, gone, stage: 'ready', clock: 0, t: 0, ground: { x: 0, z: 0, turn: 0, scale: r.scale }, caption: null, turned: false, open: [], close: [], hero: -1, todo: [], others: [], frames: 0, keys: [], plan: [], from: nil, home: nil, cam: null, done }; });
    return true;
  }

  // ---- the beginning ----

  private begin(f: Running): void {
    this.next = null; // it is this one now
    const { i, stage } = this.d, c = i.camera, b = f.event.sea!, at = this.d.stand(b.hex), one = this.d.unit(b.sides[0].fleet);
    const from = one && Math.hypot(one.pos[0] - at[0], one.pos[1] - at[1]) > 1 ? one.pos : [at[0] - 1, at[1]] as const;
    f.ground = berth(at, from, f.fight.half, f.ground.scale, this.d.wet); f.turned = Math.abs(f.ground.turn) > Math.PI / 2;
    // Too far off to go there: he is there at once, as with any news from another place.
    if (!stage.inWindow([f.ground.x, f.ground.z])) { c.tx = f.ground.x; c.tz = f.ground.z; c.apply(); }
    f.home = { x: c.tx, z: c.tz, dist: Math.max(c.dist, c.minDist) };
    f.scene.settle(f.ground);
    f.open = this.pairs(f, 0); f.close = this.pairs(f, f.fight.length); f.hero = this.winner(f);
    f.todo = f.close.flatMap(({ u, ship }) => { const { hull } = f.scene.stand(ship, f.fight.length), px = stage.shipPx(); return [() => this.d.dress(u, f.after), () => u.fig?.warm(FILM_PX, hull), () => u.fig?.warm(px, hull), () => u.fig?.warm(px, u.fig.wear)]; });
    for (const { u, ship } of f.open) f.scene.wind(ship, u.fig?.clock ?? ship * 3.7);
    // Whoever else stands there makes room for the fight.
    const wide = f.fight.half[0] * f.ground.scale * 1.35, deep = f.fight.half[1] * f.ground.scale * 1.5, fights = new Set<Figure>(f.open.map(p => p.u));
    f.others = this.d.figures().filter(u => { if (fights.has(u)) return false; const [x, z] = stage.at(u); return Math.abs(x - f.ground.x) < wide && Math.abs(z - f.ground.z) < deep; });
    this.d.marks(false);
    i.root.classList.add('film');
    const s = b.sides, hulls = b.film!.hulls[0]!, name = (k: Side) => ({ name: s[k].name, faction: s[k].faction });
    f.caption = new SeaCaption(i.root, f.turned ? [name(1), name(0)] : [name(0), name(1)], f.turned ? [hulls[1], hulls[0]] : [hulls[0], hulls[1]]);
    f.plan = this.way(f); f.keys = [f.plan.shift()!()];
    f.stage = 'in'; f.clock = 0;
    f.from = f.cam = { x: c.tx, z: c.tz, dist: c.dist };
  }
  /** Which ship of the film stands for each fleet of the map at a moment: one of its own kind, afloat, and as hurt as the figure will be. */
  private pairs(f: Running, t: number): Pair[] {
    const out: Pair[] = [], taken = new Set<number>(), end = t > 0, all = f.fight.ships.map((_, n) => f.fight.at(n, t, blank()));
    f.event.sea!.sides.forEach((side, k) => {
      for (const id of fleetsOf(side)) {
        const u = this.d.unit(id), later = f.after.fleets?.find(x => x.id === id); if (!u?.fig || (end && f.gone.includes(id))) continue;
        const kind = end && later ? kindOf({ ...u.fleet, ships: later.ships } as Sailor['fleet']) : kindOf(u.fleet);
        // At the end not one with her bridge on another, and rather one in front, with the others behind her.
        const lie = all.map(o => onMap({ ...f.ground, scale: 1 }, o.x, o.z)[1]), front = Math.min(...lie.filter((_, n) => f.fight.ships[n]!.side === k && all[n]!.sink < 1));
        const score = (n: number): number => { const q = all[n]!, room = Math.min(3, ...all.map((o, m) => (m === n || o.sink >= 1 ? 3 : Math.hypot(o.x - q.x, o.z - q.z)))); return (f.fight.ships[n]!.kind === kind ? 0 : 100) + Math.abs(q.z) * (end ? 0 : 3) + (end ? 100 - q.hull : Math.abs(q.x)) * 0.1 + (end ? (lie[n]! - front) * 2 + this.before(f, n).length * 9 - room * 2 : 0) + q.bridge * 60; };
        const ship = f.fight.ships.map((x, n) => (x.side === k && !taken.has(n) && (!end || (x.sinks === undefined && x.strikes === undefined)) ? n : -1)).filter(n => n >= 0).sort((a, b) => score(a) - score(b))[0];
        if (ship === undefined) continue;
        taken.add(ship); out.push({ u, ship });
      }
    });
    return out;
  }
  /** Who lies between a ship and the camera at the end. */
  private before(f: Running, n: number): number[] {
    const flat = { ...f.ground, scale: 1 }, at = f.fight.ships.map((_, m) => { const q = f.fight.at(m, f.fight.length, blank()), [x, z] = onMap(flat, q.x, q.z); return { x, z, on: q.sink < 1 }; }), me = at[n]!;
    return at.flatMap((p, m) => (m !== n && p.on && me.z - p.z > 0.2 && me.z - p.z < 5 && Math.abs(p.x - me.x) < 4.5 ? [m] : []));
  }
  /** The ship that has the last picture: the winner's, or after a draw his own. */
  private winner(f: Running): number {
    const b = f.event.sea!, w = b.winner === -1 ? Math.max(0, b.sides.findIndex(s => s.faction === f.after.player)) : b.winner, own = f.close.find(p => f.fight.ships[p.ship]!.side === w);
    if (own) return own.ship;
    const left = (k: number): number => f.fight.ships.findIndex(x => x.side === k && x.sinks === undefined && x.strikes === undefined);
    return left(w) >= 0 ? left(w) : left(1 - w);
  }

  // ---- the camera ----

  /** The part of the window that nothing lies over, px. */
  private free(): Free {
    const { root } = this.d.i, top = root.getBoundingClientRect().top, W = root.clientWidth, H = root.clientHeight, small = this.d.i.small;
    const low = Math.min(...['.seastrip', '.mturn button'].map(q => root.querySelector(q)?.getBoundingClientRect()).map(r => (r?.height ? r.top - top : H)));
    return [W * 0.03, H * 0.03, W * 0.97, low - (small ? 6 : 14)];
  }
  private lens(): Lens { const { camera: c, root } = this.d.i; return { w: root.clientWidth, h: root.clientHeight, fov: c.cam.fov, tilt: d => c.tiltAt(d) }; }
  private way(f: Running): (() => Key)[] {
    const { fight, ground } = f, c = this.d.i.camera, lens = this.lens(), free = this.free(), { length } = fight, end = length - END_S, near = c.minDist * NEAREST, q = blank();
    const hull = (n: number, t: number, high: number): Point[] => {
      fight.at(n, t, q);
      const l = (LONG[LOOKS[fight.ships[n]!.kind]!] / 2) * 1.05, s = Math.sin(q.heading) * l, o = Math.cos(q.heading) * l, y = high * ground.scale;
      return [[...onMap(ground, q.x + s, q.z + o), 0], [...onMap(ground, q.x - s, q.z - o), 0], [...onMap(ground, q.x, q.z), y]];
    };
    /** Everybody who is afloat at these times, and still in the fight. */
    const all = (...ts: number[]): Shot => {
      const out: Point[] = [];
      for (const t of ts) fight.ships.forEach((x, n) => { if (x.sinks !== undefined && t > x.sinks + 1.2) return; if (t > end + 1 && f.event.sea!.winner !== -1 && x.side !== f.event.sea!.winner && x.strikes === undefined) return; out.push(...hull(n, t, MAST)); });
      return out.length ? frame(out, lens, free, near, c.maxDist) : { x: ground.x, z: ground.z, dist: c.minDist };
    };
    const times = (a: number, b: number): number[] => { const out: number[] = []; for (let t = a; t < b; t += 0.35) out.push(t); return [...out, b]; };
    // The winner's ship, with whoever lies between it and the camera, so that nobody is cut in two there.
    const hero = (): Shot => f.hero < 0 ? all(length) : frame([...hull(f.hero, length, BANNER), ...this.before(f, f.hero).slice(0, 2).flatMap(n => hull(n, length, 0))], lens, [lens.w * 0.2, lens.h * 0.07, lens.w * 0.8, Math.min(free[3] - lens.h * 0.05, lens.h * 0.84)], near, c.maxDist);
    if (this.calm) {
      // Reduced motion: three still pictures, the fleets coming on, the fight, the winner.
      const wide = all(...times(0, APPROACH_S + 0.3)), near = all(...times(APPROACH_S * 0.8, end)), t = APPROACH_S * 0.8;
      return [() => ({ t: 0, shot: wide }), () => ({ t: t - 0.001, shot: wide }), () => ({ t, shot: near }), () => ({ t: length - 0.001, shot: near }), () => ({ t: length, shot: hero() })];
    }
    const keys: (() => Key)[] = [() => ({ t: 0, shot: all(0, 0.3) }), () => ({ t: APPROACH_S * 0.6, shot: all(...times(APPROACH_S * 0.45, APPROACH_S + 0.3)) })], step = BOUT_S / 2;
    // Each shot has in it what happens from the one before it to the one after it, so nobody leaves the picture on the way.
    for (let t = APPROACH_S + 0.3; t < end; t += step) keys.push(() => ({ t, shot: all(...times(Math.max(APPROACH_S * 0.8, t - step), t + step)) }));
    let last: Shot | null = null;
    keys.push(() => ({ t: end + LEAVES_S, shot: all(end, end + 0.5, end + 0.9) }), () => ({ t: length + 0.25, shot: last = hero() }), () => ({ t: length + HOLD_S, shot: { ...last!, dist: last!.dist * 0.94 } }));
    return keys;
  }
  /** Puts the camera there, unless he has moved it himself. */
  private aim(f: Running, s: Shot): void {
    const c = this.d.i.camera;
    if (f.cam && Math.abs(c.tx - f.cam.x) + Math.abs(c.tz - f.cam.z) + Math.abs(c.dist - f.cam.dist) > 1e-6) { f.cam = null; c.nearest = Math.min(c.dist, c.minDist); }
    if (!f.cam) return;
    c.nearest = c.minDist * NEAREST; c.tx = s.x; c.tz = s.z; c.dist = s.dist; c.apply();
    f.cam = { x: c.tx, z: c.tz, dist: c.dist };
  }

  // ---- frame by frame ----

  /** One frame. True while something moves. */
  step(dt: number): boolean {
    if (this.later && !--this.later.frames) this.build(this.later.event);
    const r = this.next, f = this.on;
    if (r?.made && r.more && (f || ++r.frames % 3 === 0)) r.more = r.made.prepare();
    else if (!f || f.stage === 'fight') for (let n = 0; n < 2; n++) this.spent.shift()?.();
    if (!f) return false;
    if (f.stage === 'ready') { if (r?.more) return false; this.begin(f); }
    f.clock += dt;
    if (f.stage === 'in') this.open(f);
    else if (f.stage === 'fight') this.fight(f, dt);
    else if (f.stage === 'hold') this.hold(f);
    else this.out(f);
    return true;
  }
  private tilt(): number { const c = this.d.i.camera; return (c.tiltDeg * Math.PI) / 180; }
  /** A figure on its way between the map and the film. `share`: how much it is in the film. */
  private glide(f: Running, p: Pair, share: number, rise: number): void { const s = f.scene.stand(p.ship, f.t); p.u.glide = { x: s.x, z: s.z, facing: s.facing, scale: f.ground.scale, share, rise }; }
  private folds(f: Running, pairs: readonly Pair[], share: number): readonly [Fold, Fold] {
    return [0, 1].map(k => { const p = pairs.find(x => f.fight.ships[x.ship]!.side === k); return { share, at: p ? this.d.stage.at(p.u) : null }; }) as unknown as [Fold, Fold];
  }
  private open(f: Running): void {
    for (let n = this.calm || f.clock >= IN_S ? f.plan.length : 1; n && f.plan.length; n--) f.keys.push(f.plan.shift()!());
    const u = this.calm ? 1 : Math.min(1, f.clock / IN_S), k = ease(u), first = f.keys[0]!.shot;
    if (u < 1) {
      for (const p of f.open) { this.glide(f, p, k, 1 - ease(u * 1.8)); f.scene.hidden.add(p.ship); }
      for (const x of f.others) this.shrink(x, 1 - ease(u * 2));
      f.scene.draw(0, this.tilt(), this.folds(f, f.open, 1 - ease(u * 1.25 - 0.25)));
    } else {
      f.scene.hidden.clear();
      for (const { u: x } of f.open) { delete x.glide; this.away(x); }
      for (const x of f.others) { delete x.glide; this.away(x); }
      // A fleet that fights but has no ship in the film, because there are too many.
      f.stage = 'fight'; f.clock = 0;
      f.scene.draw(0, this.tilt());
    }
    this.aim(f, { x: f.from.x + (first.x - f.from.x) * k, z: f.from.z + (first.z - f.from.z) * k, dist: f.from.dist * (first.dist / f.from.dist) ** k });
  }
  private away(x: Figure): void { x.aside = true; x.fig?.setVisible(false); }
  private backAgain(x: Figure): void { if (!x.aside) return; delete x.aside; x.fig?.setVisible(this.d.stage.visible); }
  /** Somebody who only stands there: 0 he is gone, 1 he is there. */
  private shrink(x: Figure, share: number): void { const [a, b] = x.glide ? [x.glide.x, x.glide.z] : this.d.stage.at(x); x.glide = { x: a, z: b, facing: x.facing, scale: 0, share: 1 - share, rise: 1 }; }

  private fight(f: Running, dt: number): void {
    f.t = this.still ?? Math.min(f.fight.length, f.t + dt);
    if (f.t > 0.4 && ++f.frames % 6 === 0) f.todo.shift()?.();
    this.aim(f, fly(f.keys, f.t));
    f.scene.draw(f.t, this.tilt());
    const [a, b] = [f.fight.hulls(0, f.t), f.fight.hulls(1, f.t)];
    f.caption!.set(f.turned ? [b, a] : [a, b]);
    if (f.t < f.fight.length) return;
    f.stage = 'hold'; f.clock = 0;
    const p = f.close.find(x => x.ship === f.hero);
    if (p) this.appear(f, p, this.calm ? HOIST : 0);
  }
  /** The figure of the map takes the place of its ship. */
  private appear(f: Running, p: Pair, rise: number): void {
    const s = f.scene.stand(p.ship, f.t);
    this.backAgain(p.u); f.scene.hidden.add(p.ship);
    if (p.u.fig) { p.u.fig.clock = s.clock; p.u.fig.wear = s.hull; }
    this.glide(f, p, 1, rise);
  }
  /** The picture he is left with: a ship of the winner, close by, and her banner goes up. */
  private hold(f: Running): void {
    const p = f.close.find(x => x.ship === f.hero);
    if (this.still === null) f.t = f.fight.length + Math.min(REST_S, f.clock); else f.clock = 0;
    if (p) this.glide(f, p, 1, this.calm ? HOIST : HOIST * ease((f.clock - 0.1) / 0.7));
    this.aim(f, fly(f.keys, f.t));
    f.scene.draw(f.t, this.tilt());
    if (f.clock < HOLD_S) return;
    f.stage = 'out'; f.clock = 0;
    f.caption?.gone(); f.caption = null;
    const c = this.d.i.camera, at = p ? this.d.stage.at({ ...p.u, glide: undefined } as unknown as Figure) : this.d.stand(f.event.sea!.hex);
    f.from = { x: c.tx, z: c.tz, dist: c.dist };
    // He gets his own view back, with the fleet in the middle of what the panel leaves free.
    f.home = { ...f.home, x: at[0], z: at[1] - f.home.dist * 0.05 };
    for (const x of f.close) if (x !== p) this.appear(f, x, 0);
    for (const x of f.others) { this.shrink(x, 0); this.backAgain(x); }
    this.d.i.root.classList.remove('film'); this.d.marks(this.d.stage.visible);
    for (const id of f.gone) this.d.drop(id);
    f.done?.(); f.done = null;
  }
  private out(f: Running): void {
    const u = this.calm ? 1 : Math.min(1, f.clock / OUT_S), k = ease(u);
    for (const p of f.close) this.glide(f, p, 1 - k, p.ship === f.hero ? HOIST + (1 - HOIST) * k : ease(u * 2));
    for (const x of f.others) if (x.glide) this.shrink(x, k);
    f.scene.draw(f.t, this.tilt(), this.folds(f, f.close, ease(u * 1.35)));
    this.aim(f, { x: f.from.x + (f.home.x - f.from.x) * k, z: f.from.z + (f.home.z - f.from.z) * k, dist: f.from.dist * (f.home.dist / f.from.dist) ** k });
    if (u >= 1) this.finish();
  }

  /** The map as it was, at once: he has pressed Skip, or it is over. */
  finish(): void {
    const f = this.on, c = this.d.i.camera;
    if (!f) return;
    this.on = null;
    for (const p of [...f.open, ...f.close]) { delete p.u.glide; this.backAgain(p.u); }
    for (const x of f.others) { delete x.glide; this.backAgain(x); }
    f.caption?.gone();
    this.d.i.root.classList.remove('film'); this.d.marks(this.d.stage.visible);
    if (f.stage !== 'ready') {
      if (f.cam && Math.abs(c.dist - f.cam.dist) < 1e-6) { c.tx = f.home.x; c.tz = f.home.z; c.dist = f.home.dist; }
      c.nearest = null; c.apply();
    }
    if (this.next?.event === f.event) this.next = null;
    this.spent.push(...f.scene.leave(), ...[...f.open, ...f.close].map(({ u }) => () => u.fig?.trim()));
    if (f.done) { for (const id of f.gone) this.d.drop(id); f.done(); }
  }
}
