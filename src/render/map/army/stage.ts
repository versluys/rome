// Standing and walking figures on the map (#219), whoever moves them: the open map's own armies
// (control.ts) or a campaign's (src/render/campaign/armies.ts). Their size on the screen, which one is
// under a finger, their pace along a line, and how often they are drawn. No orders and no rules here.
import type { MapCamera } from '../camera';
import type { ArmyFigure } from '../layers/armies';
import type { MapContext } from '../layers/layer';
import type { Berth } from '../layers/settlements';
import { berths } from './berths';
import { facingAt, onFerry, pointAt, type Pt, type Route } from './route';

/** The man's height on the map, km, `NEAR_KM` at `NEAR_DIST` from the camera; he grows with the square root of the distance. */
const NEAR_KM = 13, NEAR_DIST = 64, GROW = 0.5;
const MAN_M = 1.8;
/** Room between two armies side by side, metres of the figure: a man and his banner. */
const APART_M = 2.1;
/** From the middle of a man to the edge of his shield, metres of the figure. */
const HALF_M = 0.5;
/** Standing, he turns three-quarters to the camera, his shield to the side: radians from north toward east. */
export const AT_EASE = Math.PI * 0.84;
/** Pace on the map, metres a second of the figure: a brisk walk, up to a jog so a turn's march takes about `MARCH_S` seconds. */
const WALK = 1.9, JOG = 3.6, MARCH_S = 11;
/** Frames a second for the banner of an army that stands still, and how long it goes on after the last touch on a phone. */
const WAVE_FPS = 15, WAVE_FPS_SMALL = 9, WAVE_REST_S = 25;

/** In a film a ship of the map is drawn as finely as those of the film, not finer: as for a man of this size on the screen. */
export const FILM_PX = 180;
/** A fleet is drawn at this share of the size of an army's figure (Eric, Dec 25: the ships were huge, "shrink .5"). The film of a battle has its own size. */
export const SHIP_SIZE = 0.5;
/** From the middle of a ship to its stern, in halves of the room it takes: nothing is written on its hull. */
const LONG = 1.5;

export interface Figure {
  readonly hex: string;
  readonly walking: boolean;
  pos: Pt;
  facing: number;
  /** The line he walks, and how far along it he stands. */
  route: Route | null; s: number;
  /** Km a second. */
  speed: number;
  fig?: ArmyFigure;
  /** Half the width of a ship, metres of the figure. Missing for a man. */
  readonly beam?: number;
  /** Drawn at this share of an army's size, while there is something to see around it. Else a man is 1 and a ship `SHIP_SIZE`. */
  size?: number;
  /** A storm shakes it: 1 at its worst, 0 when it is over. */
  rough?: number;
  /** It is not drawn for now: a battle at sea is shown where it stands. */
  aside?: boolean;
  /** How far it has gone down: 0 afloat, 1 under the water. */
  sunk?: number;
  /** In the film of a battle: where one of its ships is, and how much it is there and not at its place on the map, 0 to 1. `scale`: km for each metre. `rise`: how far its banner is up. */
  glide?: { x: number; z: number; scale: number; facing: number; share: number; rise: number };
  /** How it stands when it stands still, instead of a man's `AT_EASE`. */
  readonly ease?: number;
}

export interface StageInput {
  ctx: MapContext; camera: MapCamera; root: HTMLElement; small: boolean;
  /** Where to draw an army that is at a point: beside a town instead of on it. */
  beside: (x: number, z: number, man?: Berth) => Pt;
  /** Armies in neighbouring hexes stand a little apart, so that both can be seen and picked: these men are far bigger than a hex. */
  apart?: boolean;
  /** Where ships can be drawn. Two that lie together keep off the land. */
  wet?: (x: number, z: number) => boolean;
}

export class Stage<U extends Figure> {
  visible = true;
  private sinceWave = 0; private idle = 0;
  /** How long the frame after a banner frame took: a slow device waves less often. */
  private cost = 0; private waved = false;
  private turning = 0;

  constructor(private readonly i: StageInput, private readonly units: () => readonly U[]) {}

  /** The player did something: banners wave on. */
  touched(): void { this.idle = 0; }

  /** km drawn per metre of the figure, at the camera's distance. */
  scale(): number { return ((NEAR_KM * (this.i.small ? 1.25 : 1)) / MAN_M) * (this.i.camera.dist / NEAR_DIST) ** GROW; }
  /** How tall a man of an army is on the screen, device pixels. */
  manPx(): number { const c = this.i.camera; return (this.scale() * MAN_M * this.i.root.clientHeight * 0.9) / (2 * c.dist * Math.tan(c.cam.fov / 2)) * Math.min(2, window.devicePixelRatio || 1); }
  /** The same for a ship, which is drawn smaller: which of its shapes are wanted goes by this. */
  shipPx(): number { return this.manPx() * SHIP_SIZE; }
  /** The pace for a march of `km`. */
  pace(km: number): number { return Math.min(JOG, Math.max(WALK, km / (this.scale() * MARCH_S))); }

  /** Where he is drawn: beside a town he stands in, so his hex and his line stay as they are. */
  at(u: U): Pt { const p = this.own(u), g = u.glide; return g ? [p[0] + (g.x - p[0]) * g.share, p[1] + (g.z - p[1]) * g.share] : p; }
  private share(u: U): number { return u.size ?? (u.beam ? SHIP_SIZE : 1); }
  /** Km for each metre of this one. */
  private size(u: U): number { const k = this.scale() * this.share(u), g = u.glide; return g ? k + (g.scale - k) * g.share : k; }
  private own(u: U): Pt {
    const p = this.foot(u);
    if (!this.i.apart) return p;
    if (u.beam && this.i.wet) { const o = this.lain.get(u); return o ? [p[0] + o[0], p[1] + o[1]] : p; }
    const k = this.scale();
    let dx = 0;
    for (const o of this.units()) {
      if (o === u) continue;
      const [x, z] = this.foot(o), gap = p[0] - x, far = Math.abs(p[1] - z), room = (APART_M + Math.max(0, ((u.beam ?? 0) + (o.beam ?? 0)) * SHIP_SIZE - 0.4)) * k;
      if (Math.abs(gap) >= room || far >= room) continue;
      const east = gap ? Math.sign(gap) : this.units().indexOf(u) > this.units().indexOf(o) ? 1 : -1;
      dx += (east * (room - Math.abs(gap)) * (1 - far / room)) / 2;
    }
    return [p[0] + dx, p[1]];
  }

  /** How far from its place each ship is drawn now, km, and where that is to be. */
  private readonly lain = new Map<U, Pt>(); private aims = new Map<U, Pt>(); private aimed = '';
  /** Ships at rest that lie together make room for each other. True while one is still on its way there. */
  private lay(dt: number): boolean {
    const { wet } = this.i, k = this.scale();
    if (!wet || !this.i.apart) return false;
    // The camera's distance goes by steps of a tenth, so that they do not wander while he zooms.
    const step = Math.round(Math.log(k) * 10), big = Math.exp(step / 10), still = this.units().filter(u => u.beam && !u.walking && !u.aside), key = `${step}|${still.map(u => `${u.pos[0].toFixed(1)},${u.pos[1].toFixed(1)}`).join()}`;
    if (key !== this.aimed) {
      this.aimed = key; this.aims = new Map();
      const room = (a: U, b: U): number => (APART_M + a.beam! + b.beam! - 0.4) * SHIP_SIZE * big, left = new Set(still);
      for (const u of still) {
        if (!left.delete(u)) continue;
        const crowd = [u];
        for (let i = 0; i < crowd.length; i++) for (const o of left) if (Math.hypot(o.pos[0] - crowd[i]!.pos[0], o.pos[1] - crowd[i]!.pos[1]) < room(crowd[i]!, o)) { left.delete(o); crowd.push(o); }
        if (crowd.length < 2) continue;
        berths(crowd.map(x => ({ at: x.pos, facing: x.ease ?? x.facing })), room(u, u), LONG * u.beam! * 0.95 * SHIP_SIZE * big, wet).forEach((p, i) => { const x = crowd[i]!; this.aims.set(x, [p[0] - x.pos[0], p[1] - x.pos[1]]); });
      }
    }
    let moving = false;
    for (const u of this.lain.keys()) if (!this.units().includes(u)) this.lain.delete(u);
    const f = 1 - Math.exp(-dt * 5);
    for (const u of this.units()) {
      if (!u.beam) continue;
      const to = this.aims.get(u) ?? [0, 0], o = this.lain.get(u);
      // One that was not there before is at its place at once.
      if (!o) { this.lain.set(u, [...to]); continue; }
      const dx = to[0] - o[0], dz = to[1] - o[1];
      if (Math.hypot(dx, dz) < 0.05 * k) { o[0] = to[0]; o[1] = to[1]; continue; }
      o[0] += dx * f; o[1] += dz * f; moving = true;
    }
    return moving;
  }

  /** A ship lies on the water, which is where its hex's harbor puts it. */
  private foot(u: U): Pt {
    if (u.beam) return u.pos;
    const k = this.scale(), b = this.berth.get(u), at = (n: number): Pt => this.i.beside(...u.pos, { half: HALF_M * k, room: APART_M * k, side: n % 2 ? -1 : 1, rank: n >> 1 });
    if (!b || b.t >= 1) return at(b?.to ?? 0);
    const p = at(b.from), q = at(b.to), t = b.t * b.t * (3 - 2 * b.t);
    return [p[0] + (q[0] - p[0]) * t, p[1] + (q[1] - p[1]) * t];
  }
  /** Which place each army has beside a town, should it stand in one: 0 the nearest to the east, 1 to the west, then farther out by turns. It walks over to another one, `t` from 0 to 1. */
  private readonly berth = new Map<U, { from: number; to: number; t: number }>();
  /** Give them their places. Where somebody of the next hex stands close on one side, they take the other. True while one walks over. */
  private post(dt: number): boolean {
    const men = this.units().filter(u => !u.beam), room = APART_M * this.scale(), by = new Map<string, U[]>();
    for (const u of men) { const l = by.get(u.hex); if (l) l.push(u); else by.set(u.hex, [u]); }
    for (const u of this.berth.keys()) if (!men.includes(u)) this.berth.delete(u);
    let moving = false;
    for (const [hex, l] of by) {
      const near = (side: 1 | -1): boolean => men.some(o => { const dx = (o.pos[0] - l[0]!.pos[0]) * side; return o.hex !== hex && !o.walking && dx > 2 && dx < room * 1.5 && Math.abs(o.pos[1] - l[0]!.pos[1]) < room * 0.7; }), west = near(1) && !near(-1) ? 1 : 0;
      l.forEach((u, i) => {
        const to = i ^ west, b = this.berth.get(u);
        if (!b) { this.berth.set(u, { from: to, to, t: 1 }); return; }
        if (b.to !== to) { b.from = b.t > 0.5 ? b.to : b.from; b.to = to; b.t = 0; }
        if (b.t < 1) { b.t = Math.min(1, b.t + dt / 0.6); moving = true; }
      });
    }
    return moving;
  }

  /** The army drawn under a screen point. A finger gets more room than a mouse; the selected army only its body, so its flag does not cover hexes. */
  hit(px: number, py: number, touch: boolean, selected: U | null): U | null {
    if (!this.visible) return null;
    let best: U | null = null, d = Infinity;
    for (const u of this.units()) {
      const box = this.frame(u);
      if (!box) continue;
      const { foot, m, top } = box, held = u.beam !== undefined && u === selected; // a picked ship is wider than its hex: beside its middle he means the water there
      const pad = held ? 0 : touch ? 16 : 5, half = Math.max(touch ? 24 : 12, m * (held ? 0.55 : u.beam ?? 0.55)) + pad;
      const man = Math.abs(px - foot.x) < half && py < foot.y + pad + 6 && py > foot.y - 1.9 * m - pad;
      const flag = u !== selected && px > foot.x - pad - 0.3 * m && px < foot.x + 1.4 * m + pad && py > top.y - pad && py < foot.y - 1.9 * m + pad;
      if (!man && !flag) continue;
      const e = Math.hypot(px - foot.x, py - (foot.y - m));
      if (e < d) { d = e; best = u; }
    }
    return best;
  }

  /** One frame of his march toward `end` km along his line. True when he is there. */
  step(u: U, end: number, pace: number, dt: number): boolean {
    const k = this.scale(), wet = onFerry(u.route!, u.s), full = pace * k * (wet ? 0.55 : 1);
    // Up to pace in half a second, and slowing over the last steps.
    const want = Math.min(full, Math.max(full * 0.3, (end - u.s) * 2.2));
    u.speed += Math.max(-full * dt * 5, Math.min(full * dt * 2.5, want - u.speed));
    u.s = Math.min(end, u.s + u.speed * dt);
    u.pos = pointAt(u.route!, u.s);
    u.facing = facingAt(u.route!, Math.min(u.s, u.route!.cum[u.route!.cum.length - 1]! - 1), Math.max(1.2, k * 0.55));
    return u.s >= end - 1e-6;
  }

  /** He has arrived: he turns about to the camera and settles. */
  rest(u: U): void { u.speed = 0; u.facing = u.ease ?? AT_EASE; this.turning = 1; u.pos = pointAt(u.route!, u.s); }

  /** Keep an army that marches near the middle of the window. With another that runs from it, the middle between them. */
  follow(u: U, dt: number, prey?: U | null): void {
    const c = this.i.camera, [x, z] = prey ? [(u.pos[0] + prey.pos[0]) / 2, (u.pos[1] + prey.pos[1]) / 2] : u.pos, f = 1 - Math.exp(-dt * 1.6), dx = x - c.tx, dz = z - c.tz;
    if (Math.hypot(dx, dz) > c.dist * 0.004) c.panBy(dx * f, dz * f);
  }

  /** The time of a frame passes, before anything moves. */
  tick(dt: number): void {
    this.idle += dt; this.sinceWave += dt;
    if (this.waved) { this.cost = dt; this.waved = false; }
  }

  /** Says what must be drawn: all of it when something moved, or only the banners, or nothing. */
  draw(moved: boolean, dt: number): 'move' | 'wave' | null {
    if (this.lay(dt)) moved = true;
    if (this.post(dt)) moved = true;
    this.turning -= dt; // a second for him to turn about and settle
    if (moved || this.turning > 0) { this.pose(dt); return 'move'; }
    // Standing still, only the banner moves, a few times a second, and only where it can be seen.
    if (!this.units()[0]?.fig || document.hidden || this.sinceWave < Math.max(1 / (this.i.small ? WAVE_FPS_SMALL : WAVE_FPS), this.cost * 3) || (this.i.small && this.idle > WAVE_REST_S) || !this.units().some(u => this.onScreen(u))) return null;
    this.pose(0);
    this.waved = true;
    return 'wave';
  }

  /** Whether a point on the map is in the window. */
  inWindow([x, z]: Pt): boolean { const s = this.i.camera.toScreen(x, this.i.ctx.groundY(x, z), z); return !!s && s.x > 0 && s.x < this.i.root.clientWidth && s.y > 0 && s.y < this.i.root.clientHeight; }
  private onScreen(u: U): boolean {
    const c = this.i.camera, w = this.i.root.clientWidth, h = this.i.root.clientHeight, [x, z] = this.at(u), s = c.toScreen(x, this.i.ctx.groundY(x, z), z);
    return !!s && s.x > -w * 0.15 && s.x < w * 1.1 && s.y > -10 && s.y < h * 1.5;
  }

  /** Stand every figure in its place at the size the camera asks for. Called again whenever the camera moves. */
  pose(dt: number): void {
    const k = this.scale(), px = this.manPx();
    // Frames may be far apart when only the banner moves, so the wind gets the time that has really passed.
    const wind = Math.max(dt, Math.min(0.12, this.sinceWave));
    this.sinceWave = 0;
    for (const u of this.units()) { if (u.aside) continue; const [x, z] = this.at(u); u.fig?.update({ x, y: this.i.ctx.groundY(x, z), z, scale: this.size(u), facing: u.glide && u.glide.share > 0.35 ? u.glide.facing : u.facing, speed: u.speed, ferry: !!u.route && u.walking && onFerry(u.route, u.s), px: u.glide ? Math.min(px * this.size(u) / k, FILM_PX) : px * this.share(u), ...(u.rough && { rough: u.rough }), ...(u.sunk && { sunk: u.sunk }), ...(u.glide && { rise: u.glide.rise }) }, wind); }
  }

  /** Hexes with an army in them: how much room its man takes beside his feet and where they are, CSS px. Capital names there step aside for him. */
  standing(): Map<string, { room: number; x: number }> {
    const out = new Map<string, { room: number; x: number }>();
    if (!this.visible) return out;
    const px = (this.scale() * this.i.root.clientHeight) / (2 * this.i.camera.dist * Math.tan(this.i.camera.cam.fov / 2));
    for (const u of this.units()) if (!u.walking && !u.aside) out.set(u.hex, { room: Math.max(14, px * Math.max(0.75, (u.beam ?? 0) * LONG) * this.share(u)), x: this.frame(u)?.foot.x ?? 0 });
    return out;
  }

  /** His feet and the top of his banner on the screen, and how many CSS px one metre of him takes. */
  private frame(u: U): { foot: { x: number; y: number }; top: { x: number; y: number }; m: number } | null {
    if (u.aside) return null;
    const c = this.i.camera, [x, z] = this.at(u), g = this.i.ctx.groundY(x, z), foot = c.toScreen(x, g, z), top = c.toScreen(x, g + 3.6 * this.size(u), z);
    return foot && top && { foot, top, m: (foot.y - top.y) / 3.6 };
  }

  /** From his feet to the top of his banner on the screen, px. */
  tall(u: U): number { const b = this.frame(u); return b ? b.foot.y - b.top.y : 0; }

  /** Where the men and their banners are on the screen: left, top, right, bottom. */
  boxes(): [number, number, number, number][] {
    if (!this.visible) return [];
    const out: [number, number, number, number][] = [];
    for (const u of this.units()) {
      const box = this.frame(u);
      if (!box) continue;
      const { foot, top, m } = box;
      if (u.fig?.hasMan || u.beam) { const w = u.beam ? u.beam * LONG : 0.5; out.push([foot.x - w * m, foot.y - 1.9 * m, foot.x + w * m, foot.y]); }
      out.push([foot.x - 0.6 * m, top.y, foot.x + 1.4 * m, foot.y - 1.9 * m]);
    }
    return out;
  }
}
