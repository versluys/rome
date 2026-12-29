// The naval test battle (#379), at /naval: two fleets on open water. Press a squadron and draw the way it shall row. It is a sandbox:
// nothing of it reaches a campaign. A campaign opens the same battle with `startSeaBattle` (campaign.ts). ?mine=, ?theirs= (span, sunbeak, fin), ?me=, ?foe= (a faction), ?seed= and ?wind=0..1 choose without the panel.
import { ArcRotateCamera } from '@babylonjs/core/Cameras/arcRotateCamera';
import { Matrix, Vector3 } from '@babylonjs/core/Maths/math.vector';
import { h } from '../../ui/aar/dom';
import { mark } from '../../ui/tip';
import { DT, fit, HABIT, hauls, holders, NAVIES, rows, sails, SEA, SeaBattle, type Crossing, type Foretold, type How, type Navy, type Point, type SeaSetup } from '../../naval';
import { createEngine, createScene } from '../scene/scene';
import { SHIPS as TYPES } from '../../campaign/ships';
import { FACTION_NAMES } from '../../shared/campaign';
import { FACTION_IDS } from '../style/palettes';
import type { FactionId } from '../style/types';
import { Chart, MINE, THEIRS, type Drawn, type Look } from './chart';
import { Blaze } from './blaze';
import { Crew } from './crew';
import { Day } from './day';
import { Foam } from './foam';
import { Oars } from './oars';
import { alongside } from './places';
import { Rigging } from './rigging';
import css from './naval.css?raw';
import type { Owners } from './models';
import { sign } from './signs';
import { FULL, lead, MOST, NONE, owners, read, squadrons, step, total, type Count } from './choice';
import { endCount, endReason, endTitle } from './ending';
import { createSea } from './sea';
import { Fleet, type Seen } from './ships';
import { thin, untilNear, windWords } from './trace';

export const NAMES = (n: Navy): string => TYPES[n]!.label;
const TIPS: Readonly<Record<Navy, string>> = {
  span: 'Sturdy and slow, with a weak ram. A bridge falls from the bow on the enemy, and 18 marines go over.',
  sunbeak: 'Heavy, with a bronze ram. Into the side it sinks almost anything, but they turn wide. 16 marines, and a machine on deck that shoots far.',
  fin: 'Light and fast. They turn in a tight circle and sink from one good ram. Only 6 marines, but half the time they cut the ropes of a boarder. Keep off a bridge.',
};
export const HOW = 'Draw a course\tPress one of your squadrons and draw the way it shall row. Draw again at any time.\nRam\tEnd the line on an enemy. A ram into the side sinks. Into the bow it does little, but a light ship can break even there.\nBoard\tA Span Galley drops the bridge at its bow, and nobody can cut that. Fin Boats and Sunbeaks throw hooks and haul the two ships side by side, which takes 5 to 10 seconds. Until then the crew can cut the ropes: one time in four, and a Fin Boat one time in two. Then the marines fight on the enemy\u2019s deck, for half a minute to a minute. The numbers over the deck are yours and theirs. Neither ship can row, so a third can ram them. Press Call them back, or give a new order, and your marines come back.\nSunbeaks\tTheir deck stands high, so only about half as many boarders can fight there at once. Board one with two ships. Their hulls are strong too. A ram into the side still breaks their oars.\nBoarded\tIf a ship is boarded while its own marines are away, they run home and fight on their own deck. A crew with five enemies on deck for each man left gives up at once. The winner\u2019s flag goes up on a captured ship.\nFire\tBolts and fights on deck can set a ship on fire. The crew puts it out, but not while they fight, and past a point nobody can. It eats the hull and can go over to a ship that is held fast to it, so leave a prize that burns.\nArrows\tEvery ship throws by itself at an enemy who is near. That costs marines before a boarding.\nBreath\tThe blue bar under the flag. A full pull tires the rowers, most of all against the wind. At rest they recover.\nFlight\tThe last ship of a beaten squadron flees to its own edge of the map. A fleet flees, and has lost, with less than a third of its ships left against twice as many. So does one that has only Span Galleys left, with less than a third of its marines and fewer than the enemy.\nDraw\tWhen nobody has lost anything for four minutes, the fleets part and nobody has won.\nOars\tA scrape along an enemy and a ram into the side break oars. With too few left a ship only sails before the wind. In a calm, or with its mast gone, it drifts.\nWind\tGreen stretches run with the wind, red ones against it. The ripples and the arrow show where it blows to.\nQuick order\tWith a squadron picked, tap the water or an enemy.\nColors\tShips, sails and marines wear the colors of the faction that leads them, whoever built the ships. The sign on a flag shows the kind: a raised bridge, a slanted sail over a ram, or two curled ends.\nLook around\tDrag the water to move, turn the wheel or pinch to come closer. The right mouse button turns the view.\nKeys\tSpace pauses, 1 to 8 pick a squadron, H halts it, R rams, B boards, C calls the marines back, Escape lets go.';

const FIRST = 'Press a squadron and draw its course.';

/** Does it once for a press, and again and again while the button is held down. */
function held(b: HTMLButtonElement, does: () => void): void {
  let timer = 0, ran = false; const stop = (): void => { clearTimeout(timer); timer = 0; };
  const again = (): void => { ran = true; does(); timer = b.disabled || !b.isConnected ? 0 : window.setTimeout(again, 90); };
  b.addEventListener('pointerdown', e => { if (e.button === 0) { stop(); ran = false; timer = window.setTimeout(again, 420); } });
  for (const t of ['pointerup', 'pointerleave', 'pointercancel']) b.addEventListener(t, stop);
  b.addEventListener('contextmenu', e => e.preventDefault()); b.addEventListener('click', () => { if (ran) ran = false; else does(); });
}
/** The sea on the page: its style, two canvases and the panels over them. It comes off the page with everything on it. */
export function openPage(): { readonly root: HTMLElement; readonly canvas: HTMLCanvasElement; readonly over: HTMLCanvasElement; readonly ui: HTMLElement } {
  const canvas = h('canvas', { 'aria-label': 'The sea' }), over = h('canvas', { class: 'chart', 'aria-hidden': 'true' }), ui = h('div', { class: 'nui' }), root = h('div', { id: 'navalRoot' }, h('style', { text: css }), canvas, over, ui);
  document.body.append(root); return { root, canvas, over, ui };
}
/** What a battle is fought with, and what the page that opened it adds. */
export interface Plan {
  readonly setup: SeaSetup; readonly owners: Owners;
  /** The first button of the bar. */ readonly first: readonly [text: string, does: () => void];
  /** Under the results. */ readonly last: () => readonly HTMLElement[];
  /** A card to read first. The battle waits until `begin`. */ readonly card?: (begin: () => void) => HTMLElement;
  /** Names of his squadrons, by number. */ readonly names?: readonly string[];
  /** In the very step in which the battle is decided. */ readonly decided?: (b: SeaBattle) => void;
  /** Escape, when he has let go of everything. */ readonly menu?: () => void;
}
interface Choice { mine: Count; theirs: Count; owners: Owners; wind: number | null; seed: number }
export async function startNavalView(): Promise<void> {
  const q = new URLSearchParams(location.search);
  document.title = 'Sierra: Naval battle'; document.body.classList.add('navalview');
  const { canvas, over, ui } = openPage();
  const mine = read(q.get('mine'), { ...NONE, sunbeak: FULL }), theirs = read(q.get('theirs'), { ...NONE, fin: FULL });
  const choice: Choice = { mine, theirs, owners: owners(q.get('me'), q.get('foe'), mine, theirs), wind: q.has('wind') ? Math.max(0, Math.min(1, Number(q.get('wind')) || 0)) : null, seed: Number(q.get('seed')) || 0 };
  const engine = createEngine(canvas);
  let game: Game | null = null;
  const begin = (): void => { game?.close(); game = new Game(engine, canvas, over, ui, planOf({ ...choice, seed: choice.seed || 1 + Math.floor(Math.random() * 1e6) }, setup)); };
  const setup = (): void => {
    game?.close(); game = null;
    const winds: readonly (readonly [number | null, string])[] = [[null, 'Any'], [0, 'Calm'], [0.35, 'Light'], [0.85, 'Strong']], shows: (() => void)[] = [], show = (): void => { for (const f of shows) f(); };
    const go = h('button', { type: 'button', class: 'on go', text: 'Begin', onclick: begin });
    shows.push(() => { go.disabled = !total(choice.mine) || !total(choice.theirs); });
    const side = (key: 'mine' | 'theirs', title: string): HTMLElement => {
      const at = key === 'mine' ? 0 : 1, who = h('select', { 'aria-label': `${title}: faction`, onchange: () => { choice.owners = lead(choice.owners, at, who.value as FactionId); show(); } }, ...FACTION_IDS.map(f => h('option', { value: f, text: FACTION_NAMES[f] })));
      shows.push(() => { who.value = choice.owners[at]; });
      const count = h('small'), kinds = NAVIES.map(n => {
        const flag = h('span', { class: 'flag' }), much = h('output', { 'aria-live': 'polite' }), by = (d: 1 | -1): HTMLButtonElement => { const b = h('button', { type: 'button', text: d > 0 ? '+' : '\u2212', 'aria-label': `${title}: ${d > 0 ? 'more' : 'fewer'} ${NAMES(n)}` }); held(b, () => { choice[key] = step(choice[key], n, d); show(); }); shows.push(() => { b.disabled = step(choice[key], n, d) === choice[key]; }); return b; };
        shows.push(() => { much.textContent = String(choice[key][n]); flag.replaceChildren(sign(n, choice.owners[at])); });
        return h('div', { class: 'kind' }, h('span', { 'data-tip': TIPS[n] }, flag, NAMES(n)), h('div', {}, by(-1), much, by(1)));
      });
      shows.push(() => { const n = total(choice[key]); count.textContent = n === 1 ? '1 ship' : `${n} ships`; });
      return h('div', { class: 'fleet', role: 'group', 'aria-label': title }, h('div', { class: 'who' }, h('div', {}, h('b', { text: title }), count), who), ...kinds);
    };
    ui.replaceChildren(h('div', { class: 'nset panel', role: 'dialog', 'aria-label': 'Naval battle' }, h('header', {}, h('h1', { text: 'Naval battle' }), mark(HOW)), h('p', { text: `Up to ${MOST} ships a side. Three of a kind row as one squadron.` }), side('mine', 'You'), side('theirs', 'Enemy'),
      h('fieldset', {}, h('legend', { text: 'Wind' }), ...winds.map(([w, t]) => { const b = h('button', { type: 'button', text: t, onclick: () => { choice.wind = w; show(); } }); shows.push(() => { b.classList.toggle('on', choice.wind === w); b.setAttribute('aria-pressed', String(choice.wind === w)); }); return b; })),
      h('div', { class: 'foot' }, h('a', { href: '/', text: 'Main menu' }), go))); show();
  };
  if (q.has('mine') || q.has('theirs') || q.has('seed')) begin(); else setup();
}

/** The test battle: the fleets he chose, and a way back to choose others. */
function planOf(c: Choice, again: () => void): Plan {
  const [mine, theirs] = [squadrons(c.mine), squadrons(c.theirs)], to = (c.seed * 2.399) % (Math.PI * 2);
  return { setup: { seed: c.seed, fleets: [mine.navies, theirs.navies], sizes: [mine.sizes, theirs.sizes], computer: [false, true], ...(c.wind !== null && { wind: { to, force: c.wind } }) }, owners: c.owners, first: ['New battle', again],
    last: () => [h('a', { href: '/', text: 'Main menu' }), h('button', { type: 'button', class: 'on go', text: 'New battle', onclick: again })] };
}

export class Game {
  private readonly battle: SeaBattle; private readonly scene; private readonly cam: ArcRotateCamera; private readonly fleet: Fleet; private readonly chart: Chart; private readonly crew: Crew; private readonly rigs: Rigging; private readonly blaze: Blaze; private readonly waves: (s: number, x: number, z: number) => void; private readonly day: Day; private readonly foam: Foam; private readonly oars: Oars;
  private readonly seen: Seen[]; private readonly was: Seen[];
  private picked: number | null = null; private drawn: Drawn | null = null;
  private courses = new Map<number, Foretold>(); private crossings: Crossing[] = []; private calls: { x: number; z: number; text: string; color: string; ago: number }[] = [];
  private pace = 1; private paused = false; /** He has read the first card. */ private begun: boolean; /** A menu covers the battle. */ private covered = false; private owed = 0; private time = 0; private look = 0; private told = false;
  private readonly off = new AbortController(); private readonly small = Math.min(innerWidth, innerHeight) < 500;
  private readonly cards = new Map<number, HTMLButtonElement>(); private readonly say = h('p', { class: 'nsay', role: 'status' }); private readonly speed: HTMLButtonElement; private readonly hold: HTMLButtonElement; private readonly rose: HTMLElement; private readonly bar: HTMLElement; private readonly count: HTMLElement;
  private readonly fingers = new Map<number, Point>(); private grab: { mode: 'draw' | 'pan' | 'turn' | 'pinch'; at: Point; from: Point; moved: boolean; line: Point[]; squad: number } | null = null; private sayUntil = 0;
  /** What he wants each squadron to do at the end of a line. */ private readonly how = new Map<number, How>(); private readonly acts = h('div', { class: 'nacts' }); private acted = ''; private watched: number | null = null; private back: { x: number; z: number; radius: number; beta: number } | null = null;

  constructor(private readonly engine: ReturnType<typeof createEngine>, private readonly canvas: HTMLCanvasElement, over: HTMLCanvasElement, private readonly ui: HTMLElement, private readonly plan: Plan) {
    const { setup, owners } = plan, [mine, theirs] = setup.fleets; this.begun = !plan.card;
    this.battle = new SeaBattle(setup);
    const scene = this.scene = createScene(engine), w = this.battle.wind, size = this.small ? 256 : 512, ships = this.battle.ships;
    this.day = new Day(scene, this.small);
    this.cam = new ArcRotateCamera('c', -Math.PI / 2, this.small ? 0.55 : 0.74, (this.small ? 1080 : 900) * Math.max(this.small ? 1 : 0.6, Math.max(mine.length, theirs.length) / 6), new Vector3(0, 0, this.small ? -10 : -50), scene); this.cam.minZ = 2; this.cam.maxZ = 6000; this.cam.fov = 0.72;
    scene.activeCamera = this.cam;
    this.foam = new Foam(scene, ships, this.small ? 512 : 1024); this.waves = createSea(scene, w, this.foam, this.small); this.fleet = new Fleet(scene, ships, owners, size, this.small ? 0.6 : 1); this.oars = new Oars(scene, ships, owners, size); this.rigs = new Rigging(scene, this.battle, owners, size); this.blaze = new Blaze(scene, this.battle.ships.length); this.chart = new Chart(over, scene, owners); this.crew = new Crew(scene, this.battle, [MINE, THEIRS], owners);
    this.day.cast(...this.fleet.meshes, ...this.oars.meshes, ...this.rigs.meshes, ...this.crew.meshes);
    this.seen = this.battle.ships.map(s => ({ x: s.x, z: s.z, heading: s.heading })); this.was = this.seen.map(s => ({ ...s }));
    this.battle.squads.filter(x => x.side === 0).forEach((x, i) => { this.cards.set(x.id, h('button', { type: 'button', class: 'ncard', 'aria-label': `Squadron ${i + 1}, ${plan.names?.[i] ?? NAMES(x.navy)}`, onclick: () => this.pick(this.picked === x.id ? null : x.id, true) }, h('b', { text: String(i + 1) }), sign(x.navy, owners[0]), h('span', { class: 'pips' }, ...x.ships.map(() => h('u'))), h('s', {}, h('b')), h('small'), h('em'))); });
    this.rose = h('div', { class: 'rose', 'data-tip': 'Where the wind blows to. With it ships are fast, against it slow.' }, ...(w.force < 0.1 ? [] : [h('i')]), h('span', { text: windWords(w.force) }));
    this.speed = h('button', { type: 'button', text: '1×', 'aria-label': 'Speed', onclick: () => { this.pace = this.pace === 4 ? 1 : this.pace * 2; this.speed.textContent = `${this.pace}×`; } }); this.hold = h('button', { type: 'button', text: 'Pause', onclick: () => this.pause() }); this.count = h('span', { class: 'ncount' });
    this.bar = h('div', { class: 'nbar panel' }, h('button', { type: 'button', text: plan.first[0], onclick: plan.first[1] }), this.count, this.hold, this.speed, mark(HOW));
    ui.replaceChildren(this.bar, this.rose, this.say, this.acts, h('div', { class: 'ncards' }, ...this.cards.values()));
    if (plan.card) { const card = plan.card(() => { if (this.begun) return; this.begun = true; card.remove(); this.tell(FIRST, 9); }); ui.append(card); } else this.tell(FIRST, 9);
    this.listen(); this.size();
    // For the QA scripts, as the other pages have it.
    (window as unknown as { __naval: unknown }).__naval = { battle: this.battle, cam: this.cam, at: (x: number, z: number) => this.chart.at(x, z), fps: () => engine.getFps(), draws: () => scene.getActiveIndices() / 3 };
    engine.runRenderLoop(this.frame);
  }
  /** Stops drawing, the battle and the keys while a menu covers it. */
  cover(on: boolean): void {
    if (on === this.covered || this.off.signal.aborted) return; this.covered = on; this.fingers.clear(); this.grab = null; this.drawn = null;
    if (on) this.engine.stopRenderLoop(this.frame); else { this.size(); this.engine.runRenderLoop(this.frame); }
  }
  close(): void { this.off.abort(); this.engine.stopRenderLoop(this.frame); this.scene.dispose(); this.ui.replaceChildren(); }

  private readonly frame = (): void => {
    const dt = Math.min(0.1, this.engine.getDeltaTime() / 1000);
    if (this.begun && !this.paused && !(this.told && this.battle.winner === null)) {
      this.time += dt * this.pace; this.owed += dt * this.pace;
      while (this.owed >= DT) { this.owed -= DT; this.battle.ships.forEach((s, i) => { const w = this.was[i]!; w.x = s.x; w.z = s.z; w.heading = s.heading; }); this.battle.step(); this.hear(); }
    }
    const k = this.owed / DT, turn = Math.PI * 2;
    this.battle.ships.forEach((s, i) => { const a = this.was[i]!, o = this.seen[i]!, d = s.heading - a.heading; o.x = a.x + (s.x - a.x) * k; o.z = a.z + (s.z - a.z) * k; o.heading = a.heading + (d - turn * Math.round(d / turn)) * k; });
    for (const c of this.calls) c.ago += dt; this.calls = this.calls.filter(c => c.ago < 2.6);
    if ((this.look -= dt) <= 0) { this.look = 0.25; this.ahead(); this.board(); this.choices(); }
    if (this.sayUntil && performance.now() > this.sayUntil) { this.sayUntil = 0; this.say.textContent = ''; }
    const w = this.battle.wind, gone = this.paused ? 0 : dt * this.pace, eye = this.cam.globalPosition, f = this.fleet, v = this.cam.getViewMatrix().m;
    this.battle.ships.forEach((s, i) => { f.heel[i] = this.rigs.trims[i]!.reduce((n, t) => n + 0.05 * w.force * t.set * Math.sin(w.to - s.heading), 0) / this.rigs.trims[i]!.length; });
    const t = this.cam.target, ships = this.battle.ships; this.waves(this.time, t.x, t.z); this.day.aim(t.x, t.z, this.cam.radius); this.foam.draw(ships, this.seen, this.time, t.x, t.z, this.cam.radius); f.draw(ships, this.seen, this.time, w, dt, eye); this.oars.draw(ships, f.hulls, f.near, this.time, gone, s => alongside(ships, s)); this.rigs.draw(f.hulls, f.near, this.time, w, gone); this.crew.draw(f.hulls, f.near, this.time, gone, id => this.rigs.busy(id), this.oars.strokes);
    this.blaze.draw(this.battle, f.hulls, this.time, w, [v[0]!, v[4]!, v[8]!], [v[1]!, v[5]!, v[9]!]);
    this.scene.render();
    const look: Look = { battle: this.battle, seen: this.seen, picked: this.picked, drawn: this.drawn, courses: this.courses, crossings: this.crossings, calls: this.calls, close: this.cam.radius < 100, top: this.bar.offsetTop + this.bar.offsetHeight };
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
      const q = this.battle.squads[id]!, all = q.ships.map(i => this.battle.ships[i]!), on = all.filter(fit);
      [...el.querySelectorAll('u')].forEach((u, i) => { u.style.setProperty('--h', `${all[i]!.taken === null && !all[i]!.gone ? all[i]!.hull : 0}%`); u.classList.toggle('lame', fit(all[i]!) && !rows(all[i]!)); });
      const men = on.reduce((n, s) => n + s.men, 0); el.querySelector('em')!.textContent = on.length ? String(men) : ''; el.querySelector<HTMLElement>('s b')!.style.width = `${on.length ? 100 * on.reduce((n, s) => n + s.fresh, 0) / on.length : 0}%`;
      el.dataset.tip = `${this.plan.names?.[id] ? `Squadron\t${this.plan.names[id]}\n` : ''}Bars\tThe hull of each of its ships.\nBlue line\tThe breath of the rowers.\n${men}\tMarines who can fight.`;
      const lame = on.length > 0 && !on.some(rows), wind = this.battle.wind;
      el.querySelector('small')!.textContent = !on.length ? (all.some(s => s.gone) ? 'Fled' : 'Lost') : q.flees ? 'Flees' : on.some(s => s.leaves > 0) ? 'Comes back' : on.some(hauls) ? 'Hauls in' : on.some(s => s.grip !== null) ? 'Boards' : on.some(s => holders(this.battle, s).length) ? (on.some(s => holders(this.battle, s).some(x => !hauls(x))) ? 'Boarded' : 'Hooked') : on.some(s => s.fire > 0) ? 'On fire' : lame ? (on.some(s => sails(s, wind)) ? 'Under sail' : 'Adrift') : on[0]!.backs > 0 || on[0]!.room > 0 ? 'Backs off' : q.target !== null ? (q.how === 'board' ? 'To board' : 'Attacks') : q.course.length ? 'Rows' : 'Waits';
      el.classList.toggle('on', id === this.picked); el.disabled = !on.length; el.setAttribute('aria-pressed', String(id === this.picked));
    }
    const left = [0, 1].map(side => this.battle.ships.filter(s => s.side === side && fit(s)).length);
    this.count.textContent = `${left[0]} : ${left[1]} ships`;
    const arrow = this.rose.querySelector('i'); if (arrow) arrow.style.transform = `rotate(${this.battle.wind.to + this.cam.alpha + Math.PI / 2}rad)`;
  }
  /** Ram or board for the picked squadron, and a way to a deck that is fought for. */
  private choices(): void {
    const q = this.picked === null || !this.battle.afloat(this.picked).length ? null : this.battle.squads[this.picked]!, how = q && this.howOf(q.id), back = this.overThere(), fight = this.battle.ships.find(s => s.grip !== null && (s.side === 0 || this.battle.ships[s.grip]!.side === 0)), key = `${q?.id} ${how} ${q?.flees} ${!!fight} ${!!this.back} ${back}`;
    if (key === this.acted) return; this.acted = key;
    const act = (h_: How, text: string, tip: string): HTMLElement => h('button', { type: 'button', class: how === h_ ? 'on' : '', 'aria-pressed': String(how === h_), 'data-tip': tip, text, onclick: () => this.choose(h_) });
    this.acts.replaceChildren(...(q && !q.flees ? [act('ram', 'Ram', 'At the end of the line it drives the ram in.'), act('board', 'Board', q.navy === 'span' ? 'At the end of the line it drops its bridge on the enemy and sends its marines over.' : 'At the end of the line it throws hooks, hauls the enemy alongside and sends its marines over.')] : []),
      ...(back !== null ? [h('button', { type: 'button', class: 'recall', text: 'Call them back', 'data-tip': `Your marines of squadron ${back + 1} come back aboard and cut the ropes. That takes them a moment, and the enemy strikes at them meanwhile.`, onclick: () => this.callBack() })] : []),
      ...(this.back ? [h('button', { type: 'button', text: 'Back to the fleet', onclick: () => { const b = this.back!; this.cam.target.set(b.x, 0, b.z); this.cam.radius = b.radius; this.cam.beta = b.beta; this.back = null; this.look = 0; } })] : fight ? [h('button', { type: 'button', text: 'Watch the boarding', onclick: () => this.watch() })] : []));
  }
  /** The squadron whose marines he can call back: the picked one, or the one he watches, or else the first that is over there. */
  private overThere(): number | null {
    const out = this.battle.squads.filter(q => q.side === 0 && !q.flees && this.battle.afloat(q.id).some(s => s.grip !== null && !s.leaves)).map(q => q.id);
    return out.find(id => id === this.picked) ?? out.find(id => id === this.watched) ?? out[0] ?? null;
  }
  private callBack(): void { const id = this.overThere(); if (id === null) return; const wrong = this.battle.order({ kind: 'recall', squad: id }); this.tell(wrong ?? `Squadron ${id + 1} calls its marines back.`); this.look = 0; }
  private howOf(squad: number): How { return this.how.get(squad) ?? HABIT[this.battle.squads[squad]!.navy]; }
  private choose(how: How): void {
    if (this.picked === null) return; const q = this.battle.squads[this.picked]!; this.how.set(q.id, how); this.look = 0;
    // One that is already on its way does it the new way.
    if (q.target !== null && q.how !== how) { const wrong = this.battle.order({ kind: 'course', squad: q.id, points: q.course, target: q.target, how }); if (wrong) this.tell(wrong); }
  }
  private watch(): void {
    const s = [...this.battle.ships].filter(x => x.grip !== null).sort((a, b) => a.held - b.held)[0]; if (!s) return;
    this.back ??= { x: this.cam.target.x, z: this.cam.target.z, radius: this.cam.radius, beta: this.cam.beta }; const x = this.battle.ships[s.grip!]!; this.watched = s.side === 0 ? s.squad : x.squad;
    this.cam.target.set((s.x + x.x) / 2, 3, (s.z + x.z) / 2); this.cam.radius = this.small ? 50 : 58; this.cam.beta = 1.08; this.look = 0;
  }
  private hear(): void {
    for (const e of this.battle.events()) {
      if (e.kind === 'over') { this.end(); continue; }
      this.crew.hear(e); this.fleet.hear(e, this.battle.ships); if (e.kind === 'arrows' || e.kind === 'bolt') continue;
      const s = this.battle.ships[e.ship]!, mine = s.side === 0;
      if (e.kind === 'ram') this.calls.push({ x: s.x, z: s.z, text: e.harm >= 1 ? `−${Math.round(Math.min(100, e.harm))}` : 'Glances off', color: mine ? THEIRS : MINE, ago: 0 });
      else if (e.kind === 'sinks') this.calls.push({ x: s.x, z: s.z + 12, text: 'Sinks', color: mine ? THEIRS : MINE, ago: -0.6 });
      else if (e.kind === 'adrift') this.calls.push({ x: s.x, z: s.z - 12, text: 'No oars left', color: mine ? THEIRS : MINE, ago: -0.6 });
      else if (e.kind === 'boards') { this.calls.push({ x: s.x, z: s.z, text: 'Boarded', color: mine ? THEIRS : MINE, ago: 0 }); this.look = 0; }
      else if (e.kind === 'hooks') { this.calls.push({ x: s.x, z: s.z, text: 'Hooked', color: mine ? THEIRS : MINE, ago: 0 }); this.look = 0; }
      else if (e.kind === 'cut') this.calls.push({ x: s.x, z: s.z, text: 'Ropes cut', color: mine ? MINE : THEIRS, ago: 0 });
      else if (e.kind === 'letsgo') this.calls.push({ x: s.x, z: s.z, text: 'Lets go', color: this.battle.ships[e.by]!.side === 0 ? MINE : THEIRS, ago: 0 });
      else if (e.kind === 'taken') this.calls.push({ x: s.x, z: s.z, text: e.gave ? 'Gives up' : 'Taken', color: mine ? THEIRS : MINE, ago: -1 });
      else if (e.kind === 'recalled') this.calls.push({ x: s.x, z: s.z, text: 'Marines called back', color: this.battle.ships[e.by]!.side === 0 ? MINE : THEIRS, ago: 0 });
      else if (e.kind === 'burns') this.calls.push({ x: s.x, z: s.z, text: 'Fire!', color: mine ? THEIRS : MINE, ago: -0.6 });
      else if (e.kind === 'out') this.calls.push({ x: s.x, z: s.z, text: 'Fire is out', color: mine ? MINE : THEIRS, ago: 0 });
      else if (e.kind === 'thrown') this.calls.push({ x: s.x, z: s.z, text: 'Thrown back', color: mine ? MINE : THEIRS, ago: -0.6 });
      else if (e.kind === 'flees' || e.kind === 'escapes') this.calls.push({ x: s.x, z: s.z, text: e.kind === 'flees' ? 'Flees' : 'Escapes', color: mine ? THEIRS : MINE, ago: -0.6 });
      else this.calls.push({ x: s.x, z: s.z, text: 'Oars break', color: '#fff', ago: 0.6 });
    }
  }
  private end(): void {
    this.told = true; this.plan.decided?.(this.battle);
    const t = Math.round(this.battle.tick * DT), why = endReason(this.battle);
    this.ui.append(h('div', { class: 'nset panel', role: 'dialog', 'aria-label': 'The battle is over' }, h('h1', { text: endTitle(this.battle) }), h('p', { text: `${why ? `${why} ` : ''}Your ships: ${endCount(this.battle, 0)}. The enemy\u2019s: ${endCount(this.battle, 1)}. The battle took ${Math.floor(t / 60)} min ${t % 60} s.` }), h('div', { class: 'foot' }, ...this.plan.last())));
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
    for (const s of this.battle.ships) { if (s.side !== side || !fit(s)) continue; for (const y of [0, 17]) { const p = this.chart.at(s.x, s.z, y), d = p ? Math.hypot(p[0] - px, p[1] - py) : Infinity; if (d < room && (!best || d < best.d)) best = { id: s.squad, d }; } }
    return best?.id ?? null;
  }
  private chartOf(squad: number, line: readonly Point[]): Drawn {
    const end = line[line.length - 1]!, p = this.chart.at(end[0], end[1]), target = p && line.length > 1 ? this.squadAt(p[0], p[1], 1) : null, foe = target === null ? undefined : this.battle.afloat(target)[0], points = thin(line);
    return { squad, line, target, told: this.battle.foretell(squad, foe ? untilNear(points, [foe.x, foe.z]) : points, target ?? undefined, this.howOf(squad)) };
  }
  private send(squad: number, line: readonly Point[], target: number | null): void {
    const foe = target === null ? undefined : this.battle.afloat(target)[0], points = thin(line), wrong = this.battle.order({ kind: 'course', squad, points: foe ? untilNear(points, [foe.x, foe.z]) : points, ...(target !== null && { target, how: this.howOf(squad) }) });
    if (wrong) this.tell(wrong); this.look = 0;
  }
  private move(dx: number, dy: number): void {
    const k = this.cam.radius * Math.tan(this.cam.fov / 2) * 2 / this.canvas.clientHeight, a = this.cam.alpha + Math.PI / 2, x = -dx * k, z = dy * k / Math.max(0.35, Math.cos(this.cam.beta)), t = this.cam.target;
    t.set(Math.max(-SEA[0], Math.min(SEA[0], t.x + x * Math.cos(a) - z * Math.sin(a))), 0, Math.max(-SEA[1], Math.min(SEA[1], t.z + x * Math.sin(a) + z * Math.cos(a))));
  }
  private zoom(by: number): void { this.cam.radius = Math.max(30, Math.min(1500, this.cam.radius * by)); }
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
      if (this.covered || !this.begun || e.ctrlKey || e.metaKey || e.altKey) return;
      const n = Number(e.key), pan: Record<string, Point> = { ArrowLeft: [40, 0], ArrowRight: [-40, 0], ArrowUp: [0, 40], ArrowDown: [0, -40] };
      if (e.key === ' ') { if (!(e.target instanceof HTMLButtonElement)) { e.preventDefault(); this.pause(); } } else if (n >= 1 && n <= this.cards.size) this.pick(n - 1, true); else if (e.key === 'Escape') { if (this.picked === null && !this.grab) this.plan.menu?.(); this.pick(null); this.drawn = null; this.grab = null; } else if (e.key === 'c') this.callBack(); else if (e.key === 'h' && this.picked !== null) { this.battle.order({ kind: 'halt', squad: this.picked }); this.look = 0; } else if ((e.key === 'r' || e.key === 'b') && this.picked !== null) this.choose(e.key === 'r' ? 'ram' : 'board'); else if (pan[e.key]) this.move(...pan[e.key]!);
    });
  }
  private size(): void { this.engine.resize(); this.chart.resize(); }
}
