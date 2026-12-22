// Selecting, planning and marching armies on the map (#219). It joins the rules (march.ts here and in
// src/shared), the drawing (layers/armies.ts, layers/march.ts) and the panel. The map page passes it
// clicks, taps and hovers, and asks it every frame what has moved.
import { reach, stepKey } from '../../../shared/march';
import type { FactionCode, HexRecord, Season } from '../../../shared/hexmap';
import type { MapCamera } from '../camera';
import type { MapContext } from '../layers/layer';
import { MarchLayer } from '../layers/march';
import type { ArmyFigure } from '../layers/armies';
import { ArmyPanel, type PanelState, type Tag } from './panel';
import { Marches, type Army, type Plan } from './march';
import { buildRoute, facingAt, onFerry, pointAt, type Pt, type RoadNet, type Route } from './route';
import { MarchWords, passName, SEASON_WORDS } from './words';

/** The man's height on the map, km, `NEAR_KM` at `NEAR_DIST` from the camera; he grows with the square root of the distance. */
const NEAR_KM = 13, NEAR_DIST = 64, GROW = 0.5;
const MAN_M = 1.8;
/** Standing, he turns three-quarters to the camera, his shield to the side: radians from north toward east. */
const AT_EASE = Math.PI * 0.84;
/** Pace on the map, metres a second of the figure: a brisk walk, up to a jog so a turn's march takes about `MARCH_S` seconds. */
const WALK = 1.9, JOG = 3.6, MARCH_S = 11;
/** Frames a second for the banner of an army that stands still, and how long it goes on after the last touch on a phone. */
const WAVE_FPS = 15, WAVE_FPS_SMALL = 9, WAVE_REST_S = 25;

interface Unit {
  army: Army;
  pos: Pt;
  facing: number;
  /** The line of the army's own plan, and how far along it he stands. */
  route: Route | null; s: number;
  walk: { plan: Plan; end: number; keep: boolean; pace: number } | null;
  fig?: ArmyFigure;
  speed: number;
}

export interface ControlInput {
  ctx: MapContext; camera: MapCamera; root: HTMLElement; touch: boolean; small: boolean;
  marches: Marches; words: MarchWords; net: RoadNet; radiusM: number;
  crossing: (a: string, b: string) => { at: Pt; ferry: boolean } | undefined;
  /** Dry ground in a hex, near its middle. */
  spot: (hex: string) => Pt;
  colors: Record<FactionCode, string>;
  /** What a hex with no ground for an army is. */
  water: (hex: string) => { sea: boolean; lake?: string };
  /** Where to draw an army that is at a point: beside a town instead of on it. */
  beside: (x: number, z: number) => Pt;
  /** Outline a hex as the goal. */
  mark: (hex: string | undefined) => void;
  /** The season has changed. */
  onSeason: (s: Season) => void;
}

export class ArmyControl {
  private readonly units: Unit[];
  private readonly layer: MarchLayer;
  readonly panel: ArmyPanel;
  private sel: Unit | null = null;
  /** The way being looked at, before he is told to go. */
  private look: { goal: string; plan: Plan | null; route: Route | null; why?: string } | null = null;
  private visible = true;
  private changed = true;
  private sinceWave = 0; private idle = 0;
  /** How long the frame after a banner frame took: a slow device waves less often. */
  private cost = 0; private waved = false;
  private follow: Unit | null = null;
  private turning = 0;
  private held = false;

  constructor(private readonly i: ControlInput) {
    this.layer = new MarchLayer(i.ctx, i.radiusM);
    this.panel = new ArmyPanel(i.root);
    this.units = i.marches.armies.map(army => {
      const n = i.net.nearest(army.at, i.spot(army.at));
      this.panel.addTag(army.code, army.name, i.colors[army.code]);
      return { army, pos: n >= 0 ? i.net.pts[n]! : i.spot(army.at), facing: AT_EASE, route: null, s: 0, walk: null, speed: 0 };
    });
    this.panel.onMarch = () => this.go();
    this.panel.onStop = () => this.halt();
    this.panel.onClose = () => this.select(null);
    this.panel.onEndTurn = () => this.endTurn();
    window.addEventListener('keydown', e => { if (e.key === 'Escape' && this.sel) this.select(null); });
    this.refresh();
  }

  /** Fetch the figures and flags; set by startArmies. */
  load: () => Promise<void> = async () => {};

  /** The figures have loaded. */
  setFigures(f: ReadonlyMap<FactionCode, ArmyFigure>): void { for (const u of this.units) { u.fig = f.get(u.army.code); u.fig?.setVisible(this.visible); } this.changed = true; }

  /** Armies belong to the campaign's hex size, so other sizes hide them. */
  setVisible(on: boolean): void {
    if (!on) this.select(null);
    this.visible = on;
    for (const u of this.units) u.fig?.setVisible(on);
    this.changed = true;
  }

  get selected(): Army | null { return this.sel?.army ?? null; }

  // ---- what the pointer does ----

  /** The army drawn under a screen point. A finger gets more room than a mouse; the selected army only its body, so its flag does not cover hexes. */
  private hit(px: number, py: number, touch: boolean): Unit | null {
    if (!this.visible) return null;
    let best: Unit | null = null, d = Infinity;
    for (const u of this.units) {
      const box = this.frame(u);
      if (!box) continue;
      const { foot, m, top } = box, pad = touch ? 16 : 5, half = Math.max(touch ? 24 : 12, m * 0.55) + pad;
      const man = Math.abs(px - foot.x) < half && py < foot.y + pad + 6 && py > foot.y - 1.9 * m - pad;
      const flag = u !== this.sel && px > foot.x - pad - 0.3 * m && px < foot.x + 1.4 * m + pad && py > top.y - pad && py < foot.y - 1.9 * m + pad;
      if (!man && !flag) continue;
      const e = Math.hypot(px - foot.x, py - (foot.y - m));
      if (e < d) { d = e; best = u; }
    }
    return best;
  }

  /** A click or tap. Returns true when it was for an army, so the map must not pin the hex. */
  tap(px: number, py: number, hex: HexRecord | undefined, touch: boolean): boolean {
    this.idle = 0;
    if (!this.visible) return false;
    const u = this.hit(px, py, touch);
    if (this.sel?.walk) { if (u && u !== this.sel) this.select(u); else this.halt(); return true; }
    if (u) { this.select(u === this.sel ? null : u); return true; }
    if (!this.sel) return false;
    if (!hex) return true;
    if (hex.id === this.sel.army.at) { this.select(null); return true; }
    const goal = this.look?.goal ?? this.planGoal(this.sel);
    if (!touch) { this.preview(hex.id); this.go(); } // the way was on show while he pointed
    else if (goal === hex.id && (this.look?.plan || !this.look)) this.go();
    else this.preview(hex.id);
    return true;
  }

  /** The mouse moved over a hex, or off the map. Returns true when it is over an army. */
  hover(px: number, py: number, hex: HexRecord | undefined): boolean {
    this.idle = 0;
    const u = this.hit(px, py, false);
    if (this.sel && !this.sel.walk) this.preview(u ? undefined : hex?.id);
    return !!u;
  }
  hoverEnd(): void { if (this.sel && !this.sel.walk) this.preview(undefined); }

  /** The player moved the map himself: stop following. */
  released(): void { this.follow = null; this.idle = 0; }

  // ---- orders ----

  select(u: Unit | null): void {
    if (u === this.sel) return;
    if (this.sel?.fig) this.sel.fig.selected = false;
    this.sel = u; this.look = null; this.follow = null;
    if (u?.fig) u.fig.selected = true;
    if (u?.walk) this.follow = u;
    this.i.mark(undefined);
    this.refresh();
  }

  /** Look at the way to a hex. */
  preview(hex: string | undefined): void {
    const u = this.sel;
    if (!u || u.walk || this.look?.goal === hex) return;
    if (!hex || hex === u.army.at) { if (!this.look) return; this.look = null; }
    else {
      const plan = this.i.marches.planTo(u.army, hex);
      this.look = plan ? { goal: hex, plan, route: this.line(u, plan) } : { goal: hex, plan: null, route: null, why: this.i.words.whyNot(hex, u.army.at, this.i.marches.who(u.army), this.i.water(hex)) };
    }
    if (this.i.touch) this.i.mark(this.look?.goal);
    this.refresh();
  }

  /** Take the way on show and walk what this turn allows. */
  go(): void {
    const u = this.sel;
    if (!u || u.walk) return;
    if (this.look) {
      if (!this.look.plan) return;
      u.army.plan = this.look.plan; u.route = this.look.route; u.s = 0;
      this.look = null;
    }
    this.i.mark(undefined);
    this.start(u);
    if (u.walk) this.follow = u;
    this.refresh();
  }

  private start(u: Unit): void {
    const p = u.army.plan;
    if (!p || u.walk) return;
    const end = this.i.marches.thisTurn(u.army, p);
    if (!end) return;
    if (!u.route) { u.route = this.line(u, p); u.s = 0; }
    // The plan starts where he stands, but its line may have begun turns ago.
    const km = this.mark(u, p, end) - u.s;
    u.walk = { plan: p, end, keep: true, pace: Math.min(JOG, Math.max(WALK, km / (this.scale() * MARCH_S))) };
  }

  /** Stop at the next hex. */
  halt(): void {
    const u = this.sel, w = u?.walk;
    if (!u || !w) return;
    let k = 1;
    while (k < w.end && this.mark(u, w.plan, k) <= u.s + 0.3) k++;
    w.end = k; w.keep = false;
    this.refresh();
  }

  endTurn(): void {
    this.idle = 0;
    for (const u of this.units) if (u.walk) { u.s = this.mark(u, u.walk.plan, u.walk.end); this.arrive(u); }
    this.i.marches.endTurn();
    this.i.onSeason(this.i.marches.season);
    this.look = null;
    for (const u of this.units) { u.route = null; u.s = 0; if (u.army.plan) this.start(u); }
    if (this.sel?.walk) this.follow = this.sel;
    this.refresh();
  }

  // ---- lines ----

  private line(u: Unit, p: Plan): Route {
    const { marches, net, spot, crossing } = this.i;
    return buildRoute(net, { hexes: p.path.hexes, start: u.pos, spot, crossing, onRoad: (a, b) => marches.map.road.has(stepKey(a, b)) });
  }

  /** Distance along the unit's line at which he stands in hex `k` of a plan. The plan can be the tail of the line. */
  private mark(u: Unit, p: Plan, k: number): number { const m = u.route!.marks; return m[m.length - p.path.hexes.length + k]!; }
  private planGoal(u: Unit): string | undefined { const h = u.army.plan?.path.hexes; return h?.[h.length - 1]; }

  private arrive(u: Unit): void {
    const w = u.walk!;
    this.i.marches.arrive(u.army, w.plan, w.end, w.keep);
    u.walk = null; u.speed = 0;
    u.facing = AT_EASE; this.turning = 1;
    u.pos = pointAt(u.route!, u.s);
    if (!u.army.plan) { u.route = null; u.s = 0; }
    if (this.follow === u) this.follow = null;
  }

  // ---- drawing ----

  /** km drawn per metre of the figure, at the camera's distance. */
  private scale(): number { return ((NEAR_KM * (this.i.small ? 1.25 : 1)) / MAN_M) * (this.i.camera.dist / NEAR_DIST) ** GROW; }

  /** Rebuild the lit hexes, the way, its flags and the panel. */
  private refresh(): void {
    const { marches, words, ctx } = this.i, u = this.sel;
    this.changed = true;
    this.panel.setTurn(SEASON_WORDS[marches.season], marches.turn);
    if (!u) { this.layer.setReach(null); this.layer.setWay(null); this.panel.setFlags([]); this.panel.show(null); this.lit = ''; return; }
    const a = u.army, who = marches.who(a), allowance = marches.map.rules.allowance;
    const key = u.walk ? '' : `${a.code}|${a.at}|${a.left}|${who.season}`;
    if (key !== this.lit) { this.lit = key; this.layer.setReach(key ? reach(marches.map, a.at, a.left, who).keys() : null); }

    const plan = this.look ? this.look.plan : u.walk?.plan ?? a.plan, route = this.look ? this.look.route : (u.route ??= a.plan ? this.line(u, a.plan) : null);
    const flags: { p: [number, number, number]; goal: boolean }[] = [];
    if (plan && route) {
      const m = route.marks, off = m.length - plan.path.hexes.length, end = marches.thisTurn(a, plan), from = this.look ? 0 : u.s;
      this.layer.setWay(route, from, m[off + (u.walk?.end ?? end)]!);
      if (!u.walk || u.walk.keep) plan.stops.forEach((s, k) => {
        const [x, z] = pointAt(route, m[off + s]!);
        flags.push({ p: [x, ctx.groundY(x, z), z], goal: k === plan.stops.length - 1 });
      });
    } else this.layer.setWay(null);
    this.panel.setFlags(flags);

    const s: PanelState = { name: a.name, left: a.left, allowance, lines: [] };
    const tapWord = this.i.touch ? 'Tap' : 'Click';
    if (u.walk) {
      s.title = u.walk.keep ? `Marching ${words.describe(plan!.path, 1, a.left, who, who.season).title.replace(/^T/, 't')}` : 'Stopping at the next hex';
      if (u.walk.keep) { s.lines.push(`${tapWord} anywhere to stop at the next hex.`); s.stop = true; }
    } else if (this.look && !this.look.plan) { s.title = 'No way there'; s.lines.push(this.look.why!); s.blocked = true; }
    else if (plan) {
      const turns = plan.stops.length, d = words.describe(plan.path, turns, a.left, who, marches.seasonIn(turns - 1)), moves = marches.thisTurn(a, plan) > 0, detour = words.detour(plan.path, who);
      s.title = d.title;
      s.lines.push(`${d.cost.split(',')[0]}. ${d.when}.`, `${d.road}. ${d.slow}.`);
      if (detour) s.lines.push(detour);
      if (!moves) s.small = `Not enough movement left for the next step. ${this.look ? 'He can be sent now and will set out next turn.' : 'He sets out next turn.'}`;
      if (this.look ? this.i.touch : moves) s.march = moves ? 'March' : 'Send';
      if (this.look && !this.i.touch && moves) s.small = 'Click to march.';
      if (!this.look && !moves) s.small = 'He goes on when you end the turn.';
    } else {
      const spent = a.left < 0.4;
      s.lines.push(spent ? 'No movement left. End the turn to rest him.' : `${tapWord} a hex to ${this.i.touch ? 'see the way, then tap it again to march' : 'march there'}.`);
      if (!spent) s.small = 'The pale area is as far as he gets this turn.';
    }
    if (a.caught && !this.look) s.lines.unshift(`Winter caught him on ${passName(a.caught)}. He lost ${Math.round(100 * (marches.map.rules.snowLoss ?? 0))}% of his men and can march out.`);
    if (!u.walk && !s.blocked) {
      const stand = plan && marches.thisTurn(a, plan) ? plan.path.hexes[marches.thisTurn(a, plan)]! : a.at, warn = who.season === 'winter' ? null : words.beforeWinter(stand, marches.seasonIn(1));
      if (warn) s.lines.push(warn);
    }
    if ((a.strength ?? 1) < 0.995) s.name = `${a.name}, ${Math.round(100 * a.strength!)}% of its men`;
    if (u.walk) s.left = this.leftNow(u);
    this.shown = s;
    this.panel.show(s);
  }
  private lit = '';
  private shown: PanelState | null = null;

  /** Move everything by `dt` seconds. Says what must be drawn: all of it, or only the banners, or nothing. */
  update(dt: number): 'move' | 'wave' | null {
    if (this.held) return this.changed ? (this.changed = false, 'move') : null;
    if (!this.visible) { const c = this.changed; this.changed = false; if (c) this.panel.update(this.i.camera, new Map(), 1, false); return c ? 'move' : null; }
    this.idle += dt; this.sinceWave += dt;
    if (this.waved) { this.cost = dt; this.waved = false; }
    const k = this.scale();
    let moving = false;
    for (const u of this.units) {
      const w = u.walk;
      if (!w || !u.route) { u.speed = 0; continue; }
      moving = true;
      const end = this.mark(u, w.plan, w.end), wet = onFerry(u.route, u.s), full = w.pace * k * (wet ? 0.55 : 1);
      // Up to pace in half a second, and slowing over the last steps.
      const want = Math.min(full, Math.max(full * 0.3, (end - u.s) * 2.2));
      u.speed += Math.max(-full * dt * 5, Math.min(full * dt * 2.5, want - u.speed));
      u.s = Math.min(end, u.s + u.speed * dt);
      u.pos = pointAt(u.route, u.s);
      u.facing = facingAt(u.route, Math.min(u.s, u.route.cum[u.route.cum.length - 1]! - 1), Math.max(1.2, k * 0.55));
      if (u === this.sel) {
        this.layer.walked(u.s);
        const left = this.leftNow(u);
        if (this.shown && this.shown.left !== left) { this.shown.left = left; this.panel.show(this.shown); }
      }
      if (u.s >= end - 1e-6) { this.arrive(u); this.refresh(); }
    }
    if (this.follow?.walk) {
      const c = this.i.camera, [x, z] = this.follow.pos, f = 1 - Math.exp(-dt * 1.6), dx = x - c.tx, dz = z - c.tz;
      if (Math.hypot(dx, dz) > c.dist * 0.004) c.panBy(dx * f, dz * f);
    }
    this.turning -= dt; // a second for him to turn about and settle
    if (moving || this.changed || this.turning > 0) { this.changed = false; this.pose(dt); return 'move'; }
    // Standing still, only the banner moves, a few times a second, and only where it can be seen.
    if (!this.units[0]?.fig || document.hidden || this.sinceWave < Math.max(1 / (this.i.small ? WAVE_FPS_SMALL : WAVE_FPS), this.cost * 3) || (this.i.small && this.idle > WAVE_REST_S) || !this.units.some(u => this.onScreen(u))) return null;
    this.pose(0);
    this.waved = true;
    return 'wave';
  }

  /** Where he is drawn: beside a town he stands in, so his hex and his line stay as they are. */
  private at(u: Unit): Pt { return this.i.beside(...u.pos); }

  private onScreen(u: Unit): boolean {
    const c = this.i.camera, w = this.i.root.clientWidth, h = this.i.root.clientHeight, [x, z] = this.at(u), s = c.toScreen(x, this.i.ctx.groundY(x, z), z);
    return !!s && s.x > -w * 0.15 && s.x < w * 1.1 && s.y > -10 && s.y < h * 1.5;
  }

  /** Stand every figure in its place at the size the camera asks for. Called again whenever the camera moves. */
  pose(dt: number): void {
    const k = this.scale(), c = this.i.camera, px = (k * MAN_M * this.i.root.clientHeight * 0.9) / (2 * c.dist * Math.tan(c.cam.fov / 2)) * Math.min(2, window.devicePixelRatio || 1);
    // Frames may be far apart when only the banner moves, so the wind gets the time that has really passed.
    const wind = Math.max(dt, Math.min(0.12, this.sinceWave));
    this.sinceWave = 0;
    for (const u of this.units) { const [x, z] = this.at(u); u.fig?.update({ x, y: this.i.ctx.groundY(x, z), z, scale: k, facing: u.facing, speed: u.speed, ferry: !!u.route && !!u.walk && onFerry(u.route, u.s), px }, wind); }
    this.layer.setZoom(c.dist);
  }

  /** Hexes with an army in them: how much room its man takes beside his feet and where they are, CSS px. Capital names there step aside for him. */
  standing(): Map<string, { room: number; x: number }> {
    const out = new Map<string, { room: number; x: number }>();
    if (!this.visible) return out;
    const px = (this.scale() * this.i.root.clientHeight) / (2 * this.i.camera.dist * Math.tan(this.i.camera.cam.fov / 2));
    for (const u of this.units) if (!u.walk) out.set(u.army.at, { room: Math.max(14, px * 0.75), x: this.frame(u)?.foot.x ?? 0 });
    return out;
  }

  /** His feet and the top of his banner on the screen, and how many CSS px one metre of him takes. */
  private frame(u: Unit): { foot: { x: number; y: number }; top: { x: number; y: number }; m: number } | null {
    const c = this.i.camera, [x, z] = this.at(u), g = this.i.ctx.groundY(x, z), foot = c.toScreen(x, g, z), top = c.toScreen(x, g + 3.6 * this.scale(), z);
    return foot && top && { foot, top, m: (foot.y - top.y) / 3.6 };
  }

  /** Where the men and their banners are on the screen: left, top, right, bottom. */
  boxes(): [number, number, number, number][] {
    if (!this.visible) return [];
    const out: [number, number, number, number][] = [];
    for (const u of this.units) {
      const box = this.frame(u);
      if (!box) continue;
      const { foot, top, m } = box;
      if (u.fig?.hasMan) out.push([foot.x - 0.5 * m, foot.y - 1.9 * m, foot.x + 0.5 * m, foot.y]);
      out.push([foot.x - 0.6 * m, top.y, foot.x + 1.4 * m, foot.y - 1.9 * m]);
    }
    return out;
  }

  /** Name tags and flags, after each redraw. */
  overlay(): void {
    const t = new Map<string, Tag>();
    for (const u of this.units) { const [x, z] = this.at(u); t.set(u.army.code, { x, y: this.i.ctx.groundY(x, z), z, left: this.leftNow(u), selected: u === this.sel }); }
    this.panel.update(this.i.camera, t, this.i.marches.map.rules.allowance, this.visible);
  }
  /** Movement left, counting the hexes already crossed on the march under way. */
  private leftNow(u: Unit): number { const w = u.walk; if (!w) return u.army.left; let k = 0; while (k < w.end && this.mark(u, w.plan, k + 1) <= u.s) k++; return Math.max(0, u.army.left - w.plan.path.costs[k]!); }

  /** For the QA scripts. */
  readonly qa = {
    select: (code: FactionCode | null) => this.select(code ? this.units.find(u => u.army.code === code) ?? null : null),
    plan: (hex: string) => { this.preview(hex); return this.look && { why: this.look.why, path: this.look.plan?.path, stops: this.look.plan?.stops, wet: this.look.route?.wet, km: this.look.route?.cum[this.look.route.cum.length - 1] }; },
    /** Freeze everything, for a picture. */ hold: (on: boolean) => { this.held = on; this.changed = true; },
    march: () => this.go(), stop: () => this.halt(), endTurn: () => this.endTurn(),
    /** Jump ahead on the march under way, km. */ skip: (km: number) => { const u = this.sel; if (u?.walk) u.s = Math.min(this.mark(u, u.walk.plan, u.walk.end), u.s + km); },
    state: () => ({ turn: this.i.marches.turn, season: this.i.marches.season, selected: this.sel?.army.code ?? null, look: this.look?.goal ?? null, following: !!this.follow, figures: this.units.map(u => u.fig?.hasMan ?? null), armies: this.units.map(u => ({ code: u.army.code, at: u.army.at, left: u.army.left, strength: u.army.strength ?? 1, caught: u.army.caught, goal: this.planGoal(u) ?? null, walking: !!u.walk, ferry: !!u.route && onFerry(u.route, u.s), pos: u.pos, s: u.s })) }),
  };
}
