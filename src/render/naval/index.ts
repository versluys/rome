// The naval test battle (#379), at /naval: two fleets on open water. Press a squadron and draw the way it shall row. It is a sandbox:
// nothing of it reaches the campaign yet. ?mine=, ?theirs= (span, sunbeak, fin), ?seed= and ?wind=0..1 choose without the panel.
import { ArcRotateCamera } from '@babylonjs/core/Cameras/arcRotateCamera';
import { Matrix, Vector3 } from '@babylonjs/core/Maths/math.vector';
import { h } from '../../ui/aar/dom';
import { mark } from '../../ui/tip';
import { DT, NAVIES, rows, sails, SEA, SeaBattle, type Crossing, type Foretold, type Navy, type Point } from '../../naval';
import { createEngine, createLights, createScene } from '../scene/scene';
import { SHIPS as TYPES } from '../../campaign/ships';
import { Chart, colorsOf, MINE, THEIRS, type Drawn, type Look } from './chart';
import css from './naval.css?raw';
import { createSea } from './sea';
import { Fleet, type Seen } from './ships';
import { thin, untilNear, windWords } from './trace';

const SQUADS = 6, NAMES = (n: Navy): string => TYPES[n]!.label;
const TIPS: Readonly<Record<Navy, string>> = {
  span: 'Sturdy and slow, with a weak ram. They live by boarding, and that is not built yet.',
  sunbeak: 'Heavy, with a bronze ram. Into the side it sinks almost anything, but they turn wide.',
  fin: 'Light and fast. They turn in a tight circle and sink from one good ram.',
};
const HOW = 'Draw a course\tPress one of your squadrons and draw the way it shall row. Draw again at any time.\nRam\tEnd the line on an enemy. A ram into the side sinks. Into the bow it does little, but a light ship can break even there.\nOars\tA scrape along an enemy and a ram into the side break oars. With too few left a ship only sails before the wind. In a calm, or with its mast gone, it drifts.\nWind\tGreen stretches run with the wind, red ones against it. The ripples and the arrow show where it blows to.\nQuick order\tWith a squadron picked, tap the water or an enemy.\nLook around\tDrag the water to move, turn the wheel or pinch to come closer. The right mouse button turns the view.\nKeys\tSpace pauses, 1 to 6 pick a squadron, H halts it, Escape lets go.';

interface Choice { mine: Navy; theirs: Navy; wind: number | null; seed: number }
export async function startNavalView(): Promise<void> {
  const q = new URLSearchParams(location.search), navy = (k: string, d: Navy): Navy => NAVIES.find(n => n === q.get(k)) ?? d;
  document.title = 'Sierra: Naval battle'; document.body.classList.add('navalview');
  document.head.append(h('style', { text: css }));
  const canvas = h('canvas', { 'aria-label': 'The sea' }), over = h('canvas', { class: 'chart', 'aria-hidden': 'true' }), ui = h('div', { class: 'nui' }), root = h('div', { id: 'navalRoot' }, canvas, over, ui);
  document.body.append(root);
  const choice: Choice = { mine: navy('mine', 'sunbeak'), theirs: navy('theirs', 'fin'), wind: q.has('wind') ? Math.max(0, Math.min(1, Number(q.get('wind')) || 0)) : null, seed: Number(q.get('seed')) || 0 };
  const engine = createEngine(canvas);
  let game: Game | null = null;
  const begin = (): void => { game?.close(); game = new Game(engine, canvas, over, ui, { ...choice, seed: choice.seed || 1 + Math.floor(Math.random() * 1e6) }, setup); };
  const setup = (): void => {
    game?.close(); game = null;
    const pick = (key: 'mine' | 'theirs', title: string): HTMLElement => h('fieldset', {}, h('legend', { text: title }), ...NAVIES.map(n => { const { lead, trim } = colorsOf(n), b = h('button', { type: 'button', class: choice[key] === n ? 'on' : '', 'aria-pressed': String(choice[key] === n), 'data-tip': TIPS[n], onclick: () => { choice[key] = n; setup(); } }, h('i', { style: `--lead:${lead};--trim:${trim}` }), NAMES(n)); return b; }));
    const winds: readonly (readonly [number | null, string])[] = [[null, 'Any'], [0, 'Calm'], [0.35, 'Light'], [0.85, 'Strong']];
    ui.replaceChildren(h('div', { class: 'nset panel', role: 'dialog', 'aria-label': 'Naval battle' }, h('header', {}, h('h1', { text: 'Naval battle' }), mark(HOW)), h('p', { text: `${SQUADS} squadrons a side, 3 ships each, on open water.` }), pick('mine', 'You'), pick('theirs', 'Enemy'),
      h('fieldset', {}, h('legend', { text: 'Wind' }), ...winds.map(([w, t]) => h('button', { type: 'button', class: choice.wind === w ? 'on' : '', 'aria-pressed': String(choice.wind === w), text: t, onclick: () => { choice.wind = w; setup(); } }))),
      h('div', { class: 'foot' }, h('a', { href: '/', text: 'Main menu' }), h('button', { type: 'button', class: 'on go', text: 'Begin', onclick: begin }))));
  };
  if (q.has('mine') || q.has('theirs') || q.has('seed')) begin(); else setup();
}

class Game {
  private readonly battle: SeaBattle; private readonly scene; private readonly cam: ArcRotateCamera; private readonly fleet: Fleet; private readonly chart: Chart; private readonly waves: (s: number) => void;
  private readonly seen: Seen[]; private readonly was: Seen[];
  private picked: number | null = null; private drawn: Drawn | null = null;
  private courses = new Map<number, Foretold>(); private crossings: Crossing[] = []; private calls: { x: number; z: number; text: string; color: string; ago: number }[] = [];
  private pace = 1; private paused = false; private owed = 0; private time = 0; private look = 0; private told = false;
  private readonly off = new AbortController(); private readonly small = Math.min(innerWidth, innerHeight) < 500;
  private readonly cards = new Map<number, HTMLButtonElement>(); private readonly say = h('p', { class: 'nsay', role: 'status' }); private readonly speed: HTMLButtonElement; private readonly hold: HTMLButtonElement; private readonly rose: HTMLElement; private readonly bar: HTMLElement; private readonly count: HTMLElement;
  private readonly fingers = new Map<number, Point>(); private grab: { mode: 'draw' | 'pan' | 'turn' | 'pinch'; at: Point; from: Point; moved: boolean; line: Point[]; squad: number } | null = null; private sayUntil = 0;

  constructor(private readonly engine: ReturnType<typeof createEngine>, private readonly canvas: HTMLCanvasElement, over: HTMLCanvasElement, private readonly ui: HTMLElement, choice: Choice, private readonly again: () => void) {
    const six = (n: Navy): Navy[] => Array<Navy>(SQUADS).fill(n), to = (choice.seed * 2.399) % (Math.PI * 2);
    this.battle = new SeaBattle({ seed: choice.seed, fleets: [six(choice.mine), six(choice.theirs)], computer: [false, true], ...(choice.wind !== null && { wind: { to, force: choice.wind } }) });
    const scene = this.scene = createScene(engine, 1.6), w = this.battle.wind;
    createLights(scene);
    this.cam = new ArcRotateCamera('c', -Math.PI / 2, this.small ? 0.55 : 0.74, this.small ? 1080 : 900, new Vector3(0, 0, this.small ? -10 : -50), scene); this.cam.minZ = 2; this.cam.maxZ = 6000; this.cam.fov = 0.72;
    this.waves = createSea(scene, w); this.fleet = new Fleet(scene, this.battle.ships, 1); this.chart = new Chart(over, scene);
    this.seen = this.battle.ships.map(s => ({ x: s.x, z: s.z, heading: s.heading })); this.was = this.seen.map(s => ({ ...s }));
    const { lead, trim } = colorsOf(choice.mine);
    this.battle.squads.filter(x => x.side === 0).forEach((x, i) => this.cards.set(x.id, h('button', { type: 'button', class: 'ncard', 'aria-label': `Squadron ${i + 1}, ${NAMES(x.navy)}`, onclick: () => this.pick(this.picked === x.id ? null : x.id, true) }, h('b', { text: String(i + 1) }), h('i', { style: `--lead:${lead};--trim:${trim}` }), h('span', { class: 'pips' }, ...x.ships.map(() => h('u'))), h('small'))));
    this.rose = h('div', { class: 'rose', 'data-tip': 'Where the wind blows to. With it ships are fast, against it slow.' }, ...(w.force < 0.1 ? [] : [h('i')]), h('span', { text: windWords(w.force) }));
    this.speed = h('button', { type: 'button', text: '1×', 'aria-label': 'Speed', onclick: () => { this.pace = this.pace === 4 ? 1 : this.pace * 2; this.speed.textContent = `${this.pace}×`; } }); this.hold = h('button', { type: 'button', text: 'Pause', onclick: () => this.pause() }); this.count = h('span', { class: 'ncount' });
    this.bar = h('div', { class: 'nbar panel' }, h('button', { type: 'button', text: 'New battle', onclick: again }), this.count, this.hold, this.speed, mark(HOW));
    ui.replaceChildren(this.bar, this.rose, this.say, h('div', { class: 'ncards' }, ...this.cards.values()));
    this.tell('Press a squadron and draw its course.', 9);
    this.listen(); this.size();
    // For the QA scripts, as the other pages have it.
    (window as unknown as { __naval: unknown }).__naval = { battle: this.battle, cam: this.cam, at: (x: number, z: number) => this.chart.at(x, z), fps: () => engine.getFps(), draws: () => scene.getActiveIndices() / 3 };
    engine.runRenderLoop(this.frame);
  }
  close(): void { this.off.abort(); this.engine.stopRenderLoop(this.frame); this.scene.dispose(); this.ui.replaceChildren(); }

  private readonly frame = (): void => {
    const dt = Math.min(0.1, this.engine.getDeltaTime() / 1000);
    if (!this.paused && !(this.told && this.battle.winner === null)) {
      this.time += dt * this.pace; this.owed += dt * this.pace;
      while (this.owed >= DT) { this.owed -= DT; this.battle.ships.forEach((s, i) => { const w = this.was[i]!; w.x = s.x; w.z = s.z; w.heading = s.heading; }); this.battle.step(); this.hear(); }
    }
    const k = this.owed / DT, turn = Math.PI * 2;
    this.battle.ships.forEach((s, i) => { const a = this.was[i]!, o = this.seen[i]!, d = s.heading - a.heading; o.x = a.x + (s.x - a.x) * k; o.z = a.z + (s.z - a.z) * k; o.heading = a.heading + (d - turn * Math.round(d / turn)) * k; });
    for (const c of this.calls) c.ago += dt; this.calls = this.calls.filter(c => c.ago < 2.6);
    if ((this.look -= dt) <= 0) { this.look = 0.25; this.ahead(); this.board(); }
    if (this.sayUntil && performance.now() > this.sayUntil) { this.sayUntil = 0; this.say.textContent = ''; }
    this.waves(this.time); this.fleet.draw(this.battle.ships, this.seen, this.time, this.battle.wind);
    this.scene.render();
    const look: Look = { battle: this.battle, seen: this.seen, picked: this.picked, drawn: this.drawn, courses: this.courses, crossings: this.crossings, calls: this.calls, top: this.bar.offsetTop + this.bar.offsetHeight };
    this.chart.draw(look);
  };
  /** Where his squadrons will be, a few times a second. */
  private ahead(): void {
    this.courses = new Map(this.battle.squads.filter(q => q.side === 0 && (q.course.length || q.target !== null) && this.battle.afloat(q.id).length).map(q => [q.id, this.battle.foretell(q.id, q.course, q.target ?? undefined)] as const));
    if (this.drawn) this.drawn = this.chartOf(this.drawn.squad, this.drawn.line);
    this.crossings = this.battle.crossings(0, this.drawn ? { squad: this.drawn.squad, points: thin(this.drawn.line) } : undefined);
  }
  private board(): void {
    for (const [id, el] of this.cards) {
      const q = this.battle.squads[id]!, all = q.ships.map(i => this.battle.ships[i]!), on = all.filter(s => s.hull > 0);
      [...el.querySelectorAll('u')].forEach((u, i) => { u.style.setProperty('--h', `${all[i]!.hull}%`); u.classList.toggle('lame', all[i]!.hull > 0 && !rows(all[i]!)); });
      const lame = on.length > 0 && !on.some(rows), wind = this.battle.wind;
      el.querySelector('small')!.textContent = !on.length ? 'Lost' : lame ? (on.some(s => sails(s, wind)) ? 'Under sail' : 'Adrift') : on[0]!.backs > 0 || on[0]!.room > 0 ? 'Backs off' : q.target !== null ? 'Attacks' : q.course.length ? 'Rows' : 'Waits';
      el.classList.toggle('on', id === this.picked); el.disabled = !on.length; el.setAttribute('aria-pressed', String(id === this.picked));
    }
    const left = [0, 1].map(side => this.battle.ships.filter(s => s.side === side && s.hull > 0).length);
    this.count.textContent = `${left[0]} : ${left[1]} ships`;
    const arrow = this.rose.querySelector('i'); if (arrow) arrow.style.transform = `rotate(${this.battle.wind.to + this.cam.alpha + Math.PI / 2}rad)`;
  }
  private hear(): void {
    for (const e of this.battle.events()) {
      if (e.kind === 'over') { this.end(e.winner); continue; }
      const s = this.battle.ships[e.ship]!, mine = s.side === 0;
      if (e.kind === 'ram') this.calls.push({ x: s.x, z: s.z, text: e.harm >= 1 ? `−${Math.round(Math.min(100, e.harm))}` : 'Glances off', color: mine ? THEIRS : MINE, ago: 0 });
      else if (e.kind === 'sinks') this.calls.push({ x: s.x, z: s.z + 12, text: 'Sinks', color: mine ? THEIRS : MINE, ago: -0.6 });
      else if (e.kind === 'adrift') this.calls.push({ x: s.x, z: s.z - 12, text: 'No oars left', color: mine ? THEIRS : MINE, ago: -0.6 });
      else this.calls.push({ x: s.x, z: s.z, text: 'Oars break', color: '#fff', ago: 0.6 });
    }
  }
  private end(w: 0 | 1 | -1): void {
    this.told = true;
    const lost = [0, 1].map(side => this.battle.ships.filter(s => s.side === side && s.hull <= 0).length), t = Math.round(this.battle.tick * DT);
    this.ui.append(h('div', { class: 'nset panel', role: 'dialog', 'aria-label': 'The battle is over' }, h('h1', { text: w === 0 ? 'Victory' : w === 1 ? 'Defeat' : 'Nobody is left' }), h('p', { text: `You lost ${lost[0]} ships, the enemy ${lost[1]}. The battle took ${Math.floor(t / 60)} min ${t % 60} s.` }), h('div', { class: 'foot' }, h('a', { href: '/', text: 'Main menu' }), h('button', { type: 'button', class: 'on go', text: 'New battle', onclick: this.again }))));
  }
  private tell(text: string, seconds = 4): void { this.say.textContent = text; this.sayUntil = performance.now() + seconds * 1000; }
  private pause(): void { this.paused = !this.paused; this.hold.textContent = this.paused ? 'Go on' : 'Pause'; this.hold.classList.toggle('on', this.paused); }
  private pick(id: number | null, go = false): void {
    this.picked = id !== null && this.battle.afloat(id).length ? id : null; this.look = 0;
    if (go && this.picked !== null) { const s = this.battle.afloat(this.picked)[0]!, p = this.chart.at(s.x, s.z); if (!p || p[0] < 60 || p[1] < 70 || p[0] > innerWidth - 60 || p[1] > innerHeight - 110) this.cam.target.set(s.x, 0, s.z); }
  }

  /** The place on the water under a point of the screen. Null over the horizon. */
  private water(px: number, py: number): Point | null {
    const inv = Matrix.Invert(this.scene.getTransformMatrix()), nx = px / this.canvas.clientWidth * 2 - 1, ny = 1 - py / this.canvas.clientHeight * 2;
    const a = Vector3.TransformCoordinates(new Vector3(nx, ny, this.engine.isNDCHalfZRange ? 0 : -1), inv), b = Vector3.TransformCoordinates(new Vector3(nx, ny, 1), inv), t = a.y / (a.y - b.y);
    return t > 0 && t <= 1 ? [a.x + (b.x - a.x) * t, a.z + (b.z - a.z) * t] : null;
  }
  /** The squadron of a side at a place, with as much room round it as a finger needs. */
  private squadAt(px: number, py: number, side: 0 | 1): number | null {
    let best: { id: number; d: number } | null = null; const room = this.small ? 38 : 28;
    for (const s of this.battle.ships) { if (s.side !== side || s.hull <= 0) continue; for (const y of [0, 17]) { const p = this.chart.at(s.x, s.z, y), d = p ? Math.hypot(p[0] - px, p[1] - py) : Infinity; if (d < room && (!best || d < best.d)) best = { id: s.squad, d }; } }
    return best?.id ?? null;
  }
  private chartOf(squad: number, line: readonly Point[]): Drawn {
    const end = line[line.length - 1]!, p = this.chart.at(end[0], end[1]), target = p && line.length > 1 ? this.squadAt(p[0], p[1], 1) : null, foe = target === null ? undefined : this.battle.afloat(target)[0], points = thin(line);
    return { squad, line, target, told: this.battle.foretell(squad, foe ? untilNear(points, [foe.x, foe.z]) : points, target ?? undefined) };
  }
  private send(squad: number, line: readonly Point[], target: number | null): void {
    const foe = target === null ? undefined : this.battle.afloat(target)[0], points = thin(line), wrong = this.battle.order({ kind: 'course', squad, points: foe ? untilNear(points, [foe.x, foe.z]) : points, ...(target !== null && { target }) });
    if (wrong) this.tell(wrong); this.look = 0;
  }
  private move(dx: number, dy: number): void {
    const k = this.cam.radius * Math.tan(this.cam.fov / 2) * 2 / this.canvas.clientHeight, a = this.cam.alpha + Math.PI / 2, x = -dx * k, z = dy * k / Math.max(0.35, Math.cos(this.cam.beta)), t = this.cam.target;
    t.set(Math.max(-SEA[0], Math.min(SEA[0], t.x + x * Math.cos(a) - z * Math.sin(a))), 0, Math.max(-SEA[1], Math.min(SEA[1], t.z + x * Math.sin(a) + z * Math.cos(a))));
  }
  private zoom(by: number): void { this.cam.radius = Math.max(70, Math.min(1500, this.cam.radius * by)); }
  private listen(): void {
    const on = <K extends keyof HTMLElementEventMap>(el: HTMLElement | Window, t: K, f: (e: HTMLElementEventMap[K]) => void, more: AddEventListenerOptions = {}): void => el.addEventListener(t, f as EventListener, { signal: this.off.signal, ...more });
    const c = this.canvas, two = (): [Point, number] => { const [a, b] = [...this.fingers.values()] as [Point, Point]; return [[(a[0] + b[0]) / 2, (a[1] + b[1]) / 2], Math.hypot(a[0] - b[0], a[1] - b[1])]; };
    let apart = 1;
    on(c, 'pointerdown', e => {
      c.setPointerCapture(e.pointerId); const p: Point = [e.clientX, e.clientY]; this.fingers.set(e.pointerId, p);
      if (this.fingers.size === 2) { const [m, d] = two(); apart = d; this.drawn = null; this.grab = { mode: 'pinch', at: m, from: m, moved: true, line: [], squad: -1 }; return; }
      if (this.fingers.size > 2) return;
      const mine = e.button === 0 ? this.squadAt(p[0], p[1], 0) : null, w = this.water(p[0], p[1]);
      if (mine !== null && w && this.battle.winner === null) { this.pick(mine); this.grab = { mode: 'draw', at: p, from: p, moved: false, line: [w], squad: mine }; } else this.grab = { mode: e.button === 2 ? 'turn' : 'pan', at: p, from: p, moved: false, line: [], squad: -1 };
    });
    on(c, 'pointermove', e => {
      if (!this.fingers.has(e.pointerId)) return;
      const p: Point = [e.clientX, e.clientY]; this.fingers.set(e.pointerId, p); const g = this.grab; if (!g) return;
      if (g.mode === 'pinch') { if (this.fingers.size < 2) return; const [m, d] = two(); this.zoom(apart / Math.max(1, d)); apart = d; this.move(m[0] - g.at[0], m[1] - g.at[1]); g.at = m; return; }
      if (!g.moved && Math.hypot(p[0] - g.from[0], p[1] - g.from[1]) < 9) return;
      if (!g.moved && g.mode === 'draw') { this.sayUntil = 0; this.say.textContent = ''; }
      g.moved = true;
      if (g.mode === 'draw') { const w = this.water(p[0], p[1]); if (w) { g.line.push(w); this.drawn = this.chartOf(g.squad, g.line); } }
      else if (g.mode === 'pan') this.move(p[0] - g.at[0], p[1] - g.at[1]);
      else { this.cam.alpha -= (p[0] - g.at[0]) * 0.006; this.cam.beta = Math.max(0.15, Math.min(1.35, this.cam.beta - (p[1] - g.at[1]) * 0.005)); }
      g.at = p;
    });
    const up = (e: PointerEvent, kept: boolean): void => {
      if (!this.fingers.delete(e.pointerId)) return;
      const g = this.grab; if (g?.mode === 'pinch') { if (!this.fingers.size) this.grab = null; return; }
      this.grab = null; if (!g) return;
      const d = this.drawn; this.drawn = null;
      if (!kept) return;
      if (g.mode === 'draw') { if (g.moved && d) this.send(g.squad, d.line, d.target); return; }
      if (g.moved || this.picked === null || g.mode !== 'pan') return;
      const w = this.water(g.from[0], g.from[1]), foe = this.squadAt(g.from[0], g.from[1], 1);
      if (foe !== null) this.send(this.picked, [], foe); else if (w) this.send(this.picked, [w], null);
    };
    on(c, 'pointerup', e => up(e, true)); on(c, 'pointercancel', e => up(e, false)); on(c, 'contextmenu', e => e.preventDefault());
    on(c, 'wheel', e => { e.preventDefault(); this.zoom(Math.exp(Math.max(-100, Math.min(100, e.deltaY)) * 0.0016)); }, { passive: false });
    on(window, 'resize', () => this.size());
    on(window, 'keydown', e => {
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      const n = Number(e.key), pan: Record<string, Point> = { ArrowLeft: [40, 0], ArrowRight: [-40, 0], ArrowUp: [0, 40], ArrowDown: [0, -40] };
      if (e.key === ' ') { if (!(e.target instanceof HTMLButtonElement)) { e.preventDefault(); this.pause(); } } else if (n >= 1 && n <= SQUADS) this.pick(n - 1, true); else if (e.key === 'Escape') { this.pick(null); this.drawn = null; this.grab = null; } else if (e.key === 'h' && this.picked !== null) { this.battle.order({ kind: 'halt', squad: this.picked }); this.look = 0; } else if (pan[e.key]) this.move(...pan[e.key]!);
    });
  }
  private size(): void { this.engine.resize(); this.chart.resize(); }
}
