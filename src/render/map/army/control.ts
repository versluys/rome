// Selecting, planning and marching armies on the map (#219). It joins the rules (march.ts here and in
// src/shared), the drawing (layers/armies.ts, layers/march.ts) and the panel. The map page passes it
// clicks, taps and hovers, and asks it every frame what has moved.
import { reach, stepKey } from '../../../shared/march';
import type { FactionCode, HexRecord, Season } from '../../../shared/hexmap';
import type { MapCamera } from '../camera';
import type { MapContext } from '../layers/layer';
import type { Berth } from '../layers/settlements';
import { MarchLayer } from '../layers/march';
import type { ArmyFigure } from '../layers/armies';
import { AT_EASE, Stage, type Figure } from './stage';
import type { MapArmies } from './index';
import { ArmyPanel, restTips, type PanelFact, type PanelState, type Tag } from './panel';
import { Marches, type Army, type Plan } from './march';
import { buildRoute, onFerry, pointAt, type Pt, type RoadNet, type Route } from './route';
import { MarchWords, passName, SEASON_WORDS } from './words';

/** `route` is the line of the army's own plan. */
interface Unit extends Figure {
  army: Army;
  walk: { plan: Plan; end: number; keep: boolean; pace: number } | null;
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
  beside: (x: number, z: number, man?: Berth) => Pt;
  /** Outline a hex as the goal. */
  mark: (hex: string | undefined) => void;
  /** The season has changed. */
  onSeason: (s: Season) => void;
  /** Ends when the map closes. */
  gone: AbortSignal;
}

export class ArmyControl implements MapArmies {
  private readonly stage: Stage<Unit>;
  private readonly units: Unit[];
  private readonly layer: MarchLayer;
  readonly panel: ArmyPanel;
  private sel: Unit | null = null;
  /** The way being looked at, before he is told to go. */
  private look: { goal: string; plan: Plan | null; route: Route | null; why?: string } | null = null;
  private changed = true;
  private follow: Unit | null = null;
  private held = false;

  constructor(private readonly i: ControlInput) {
    this.layer = new MarchLayer(i.ctx, i.radiusM);
    this.panel = new ArmyPanel(i.root); this.panel.touch = i.touch;
    this.panel.setButton('End turn', 'The season passes. The armies get their movement back, and those on their way march on.');
    this.units = i.marches.armies.map(army => {
      const n = i.net.nearest(army.at, i.spot(army.at));
      this.panel.addTag(army.code, army.name, i.colors[army.code]);
      return { army, pos: n >= 0 ? i.net.pts[n]! : i.spot(army.at), facing: AT_EASE, route: null, s: 0, walk: null, speed: 0, get hex() { return army.at; }, get walking() { return !!this.walk; } };
    });
    this.stage = new Stage(i, () => this.units);
    this.panel.onMarch = () => this.go();
    this.panel.onStop = () => this.halt();
    this.panel.onClose = () => this.select(null);
    this.panel.onEndTurn = () => this.endTurn();
    window.addEventListener('keydown', e => { if (e.key === 'Escape' && this.sel) this.select(null); }, { signal: i.gone });
    this.refresh();
  }

  /** Fetch the figures and flags; set by startArmies. */
  load: () => Promise<void> = async () => {};

  /** The figures have loaded. */
  setFigures(f: ReadonlyMap<FactionCode, ArmyFigure>): void { for (const u of this.units) { u.fig = f.get(u.army.code); u.fig?.setVisible(this.stage.visible); } this.changed = true; }

  /** Armies belong to the campaign's hex size, so other sizes hide them. */
  setVisible(on: boolean): void {
    if (!on) this.select(null);
    this.stage.visible = on;
    for (const u of this.units) u.fig?.setVisible(on);
    this.changed = true;
  }

  get selected(): Army | null { return this.sel?.army ?? null; }

  // ---- what the pointer does ----

  /** A click or tap. Returns true when it was for an army, so the map must not pin the hex. */
  tap(px: number, py: number, hex: HexRecord | undefined, touch: boolean): boolean {
    this.stage.touched();
    if (!this.stage.visible) return false;
    const u = this.stage.hit(px, py, touch, this.sel);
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
    this.stage.touched();
    const u = this.stage.hit(px, py, false, this.sel);
    if (this.sel && !this.sel.walk) { const was = this.look?.goal; this.preview(u ? undefined : hex?.id); this.panel.rest(this.said ? { ...(this.look?.goal === was && this.resting ? this.resting : (this.resting = { x: px, y: py })), text: this.said } : null); }
    return !!u;
  }
  hoverEnd(): void { this.panel.rest(null); if (this.sel && !this.sel.walk) this.preview(undefined); }

  /** The player moved the map himself: stop following. */
  released(): void { this.follow = null; this.stage.touched(); }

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
    u.walk = { plan: p, end, keep: true, pace: this.stage.pace(this.mark(u, p, end) - u.s) };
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
    this.stage.touched();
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
    u.walk = null;
    this.stage.rest(u);
    if (!u.army.plan) { u.route = null; u.s = 0; }
    if (this.follow === u) this.follow = null;
  }

  // ---- drawing ----

  /** Rebuild the lit hexes, the way, its flags and the panel. */
  private refresh(): void {
    const { marches, words, ctx } = this.i, u = this.sel;
    this.changed = true;
    this.panel.setTurn(SEASON_WORDS[marches.season], `Turn ${marches.turn}`);
    if (!u) { this.layer.setReach(null); this.layer.setWay(null); this.panel.setFlags([]); this.panel.show(null); this.panel.rest(null); this.lit = ''; return; }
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

    const s: PanelState = { name: a.name, left: a.left, allowance, lines: [] }, facts: PanelFact[] = [];
    const tapWord = this.i.touch ? 'Tap' : 'Click';
    if (u.walk) {
      s.title = u.walk.keep ? `Marching ${words.describe(plan!.path, 1, who, who.season).title.replace(/^T/, 't')}` : 'Stopping at the next hex';
      if (u.walk.keep) { s.help = `${tapWord} anywhere to stop at the next hex.`; s.stop = true; }
    } else if (this.look && !this.look.plan) { s.title = 'No way there'; s.lines.push(this.look.why!); s.blocked = true; }
    else if (plan) {
      const turns = plan.stops.length, d = words.describe(plan.path, turns, who, marches.seasonIn(turns - 1)), moves = marches.thisTurn(a, plan) > 0, detour = words.detour(plan.path, who);
      s.title = d.title;
      facts.push({ text: `${d.when}, ${d.cost}`, tip: `${d.road}. ${d.slow}.` });
      if (detour) facts.push({ text: 'Goes round', tip: detour });
      if (!moves) facts.push({ text: 'Sets out next turn', tip: 'He has too little movement left for the next step.' });
      if (this.look ? this.i.touch : moves) s.march = moves ? 'March' : 'Send';
      s.help = !this.look ? 'He goes on by himself when you end the turn.' : this.i.touch ? 'Tap the same hex again, or the button, to give the order.' : `Click to ${moves ? 'march' : 'send him'}.`;
    } else s.help = a.left < 0.4 ? 'He has no movement left. End the turn to rest him.' : `${tapWord} a hex to ${this.i.touch ? 'see the way, then tap it again to march' : 'march there'}. The pale area is as far as he gets this turn.`;
    s.facts = facts; s.passing = !!this.look && !this.i.touch;
    if (a.caught && !this.look) s.lines.unshift(`Winter caught him on ${passName(a.caught)}. He lost ${Math.round(100 * (marches.map.rules.snowLoss ?? 0))}% of his men and can march out.`);
    if (!u.walk && !s.blocked) {
      const stand = plan && marches.thisTurn(a, plan) ? plan.path.hexes[marches.thisTurn(a, plan)]! : a.at, warn = who.season === 'winter' ? null : words.beforeWinter(stand, marches.seasonIn(1));
      if (warn) s.lines.push(warn);
    }
    if ((a.strength ?? 1) < 0.995) s.name = `${a.name}, ${Math.round(100 * a.strength!)}% of its men`;
    if (u.walk) s.left = this.leftNow(u);
    this.shown = s;
    this.panel.show(s);
    this.said = s.passing ? restTips(s) : '';
    if (!this.said) this.panel.rest(null);
  }
  private lit = '';
  /** What the tooltip at the mouse says while it rests on the hex he points at, and where it rests. */
  private said = ''; private resting: { x: number; y: number } | null = null;
  private shown: PanelState | null = null;

  /** Move everything by `dt` seconds. Says what must be drawn: all of it, or only the banners, or nothing. */
  update(dt: number): 'move' | 'wave' | null {
    if (this.held) return this.changed ? (this.changed = false, 'move') : null;
    if (!this.stage.visible) { const c = this.changed; this.changed = false; if (c) this.panel.update(this.i.camera, new Map(), 1, false); return c ? 'move' : null; }
    this.stage.tick(dt);
    let moving = false;
    for (const u of this.units) {
      const w = u.walk;
      if (!w || !u.route) { u.speed = 0; continue; }
      moving = true;
      const there = this.stage.step(u, this.mark(u, w.plan, w.end), w.pace, dt);
      if (u === this.sel) {
        this.layer.walked(u.s);
        const left = this.leftNow(u);
        if (this.shown && this.shown.left !== left) { this.shown.left = left; this.panel.show(this.shown); }
      }
      if (there) { this.arrive(u); this.refresh(); }
    }
    if (this.follow?.walk) this.stage.follow(this.follow, dt);
    const drawn = this.stage.draw(moving || this.changed, dt);
    this.changed = false;
    if (drawn) this.layer.setZoom(this.i.camera.dist);
    return drawn;
  }

  pose(dt: number): void { this.stage.pose(dt); this.layer.setZoom(this.i.camera.dist); }
  standing(): Map<string, { room: number; x: number }> { return this.stage.standing(); }
  boxes(): [number, number, number, number][] { return this.stage.boxes(); }

  /** Name tags and flags, after each redraw. */
  overlay(): void {
    const t = new Map<string, Tag>();
    for (const u of this.units) { const [x, z] = this.stage.at(u); t.set(u.army.code, { x, y: this.i.ctx.groundY(x, z), z, left: this.leftNow(u), selected: u === this.sel }); }
    this.panel.update(this.i.camera, t, this.i.marches.map.rules.allowance, this.stage.visible);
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
