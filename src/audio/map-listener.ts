// Decides what the campaign map sounds like from where the player looks (#340). It only listens: it reads what the
// map shows him (MapView), gives no orders, and never learns of anything he cannot see.
//
//   the place     at most two loops, chosen from the ground round the middle of the screen, the rivers and the cities
//                 near it. One fades into the next. From high up there is only wind.
//   what moves    marching feet, oars and ox carts: one loop for each kind, however many there are, from the side
//                 of the screen where they are.
//   single ones   a button, an order, a refusal, the season, a battle, good news and bad news. The last five take
//                 their turn, so that two never sound as one, and good and bad news come once a turn at most.
//                 After them comes the smaller news (map-news.ts), two of it a turn at most.
import type { CampaignEvent, CampaignState } from '../shared/campaign';
import type { FactionCode } from '../shared/hexmap';
import type { MapOut } from './engine';
import { BAD, BATTLE, FOREST, GOOD, OARS, ORDER, REFUSED, RIVER, SHORE, STORM, TAP, TOWN, TURN, WAGONS, type SeasonName } from './map-cues';
import { AIR, airOf, ALONE, BACK, BEYOND, byHeight, CROWD_MOST, DRY_RATE, EDGE, FADE, gainFor, MOVE, MOVE_DOWN, MOVE_UP, OFF, PLACE, SAID } from './map-mix';
import { ease, FEET } from './mix';
import { MINOR_ROOM, MINOR_WAITS, MinorNews, type MinorHeard, type NewsBooks } from './map-news';

/** What lies at a point: `bay` is water where no storm strikes, `snow` is above the snow line in any season. */
export type Cover = 'open' | 'forest' | 'dry' | 'snow' | 'sea' | 'bay';
export type Mover = 'army' | 'fleet' | 'caravan';
/** What the map lends, to be read again and again. Positions are in the map's kilometres, x east and z north. */
export interface MapView {
  /** The point the camera looks at, and its distance from there. */
  readonly camera: { readonly tx: number; readonly tz: number; readonly dist: number };
  /** Where a point is on the screen: from -1 to 1 across (left to right) and down, more outside of it. Null behind the camera. */
  screen(x: number, z: number): readonly [number, number] | null;
  cover(x: number, z: number): Cover;
  /** The people he leads, also as an heir (#418). */
  readonly people: FactionCode;
  /** Whose homeland a point is in, whoever holds it now. Null at sea and beyond the regions. */
  land(x: number, z: number): FactionCode | null;
  /** Km to the nearest broad river, and to the nearest city or town he has found. Infinity when there is none near. */
  river(x: number, z: number): number;
  town(x: number, z: number): number;
  /** The season on the map now. */
  season(): SeasonName;
  /** Those on the map that he sees and that are on their way now. */
  moving(): Iterable<{ readonly kind: Mover; readonly x: number; readonly z: number }>;
  /** What an order did is still being shown. */
  readonly showing: boolean;
  /** A battle at sea is on show: 1 all of the screen, 0 none of it. */
  readonly film: number;
}
/** The parts of the campaign's state that say whether news is good or bad. */
export type Books = Pick<CampaignState, 'seed' | 'turn' | 'player' | 'regions' | 'towns' | 'won' | 'lost' | 'battle' | 'seaBattle' | 'fleets' | 'shipyards'> & NewsBooks;
/** The good and the bad news of a turn that have been heard. It outlives the map, which closes for every battle. */
export interface Heard { turn: string; good: boolean; bad: boolean; minor?: MinorHeard }

/** Points round the middle, in parts of the reach: the nearer, the more they count. */
const POINTS: readonly (readonly [number, number, number])[] = [[0, 0, 2], ...[[0.35, 6, 1], [0.7, 8, 0.7], [1, 10, 0.4]].flatMap(([r, n, w]) => Array.from({ length: n! }, (_, k) => [r! * Math.cos((2 * Math.PI * k) / n!), r! * Math.sin((2 * Math.PI * k) / n!), w!] as const))];
const WHOLE = POINTS.reduce((n, p) => n + p[2], 0);
/** How far round the middle he hears, as a part of the camera's distance, km at least and at most. */
const REACH = 0.17, REACH_MIN = 9, REACH_MAX = 90;
/** What a place needs to be heard, and how much one that is heard already has in hand, so that nothing flickers at a border. */
const ENOUGH = 0.3, HELD = 0.12;
/** A place that is only just there is this much quieter, dB. */
const THIN = 5;
/** Seconds: a second tap, order or refusal is not heard sooner than this after the last, and a tap not beside an order. */
const AGAIN = { tap: 0.18, order: 0.3, refused: 0.4 } as const, BESIDE = 0.2;
/** Seconds before the next of the big sounds may begin, and how long one waits for its turn or for its file. */
const ROOM = { season: 1.7, news: 1.7, battle: 2 } as const, WAITS = 7, WAITS_SEASON = 1.2;
/** Seconds before a big sound in which the rest steps back (STEP.lead in mix.ts, and a little). */
const BREATH = 0.09;

export interface Spot { readonly cue: string; readonly score: number; readonly lufs: number; readonly rate: number }
interface Slot extends Spot { /** 0 silent to 1 all there. */ v: number; level: number; rateNow: number }
interface Due { readonly cue: string; readonly back: number; readonly room: number; readonly until: number; readonly news?: 'good' | 'bad'; /** Whatever is bigger goes before it. */ readonly minor?: true }

const clip = (v: number): number => Math.max(0, Math.min(1, v));
const CUE_OF: Readonly<Record<Mover, string>> = { army: FEET, fleet: OARS, caravan: WAGONS };

/** Everything that could be heard at the place he looks at, the strongest first. */
export function placesAt(v: MapView): Spot[] {
  const { tx, tz, dist } = v.camera, R = Math.max(REACH_MIN, Math.min(REACH_MAX, dist * REACH)), n: Record<Cover, number> = { open: 0, forest: 0, dry: 0, snow: 0, sea: 0, bay: 0 };
  for (const [x, z, w] of POINTS) n[v.cover(tx + x * R, tz + z * R)] += w / WHOLE;
  const winter = v.season() === 'winter', water = n.sea + n.bay, land = 1 - water, base = byHeight(PLACE, dist), out: Spot[] = [];
  const add = (cue: string, score: number, less = 0): void => { const s = clip(score), lufs = base - THIN * (1 - s) - less; if (s > 0 && lufs > OFF + THIN) out.push({ cue, score: s, lufs, rate: 1 }); };
  const beach = clip(5 * Math.min(water, land)), swell = 0.75 * (winter ? n.bay : water);
  add(TOWN, 1.1 * clip(1.15 - v.town(tx, tz) / (R * 0.75)));
  add(SHORE, Math.max(beach, swell), beach > swell ? 0 : 3); // out at sea in fair weather: the same water, farther off
  if (winter) add(STORM, 1.05 * n.sea);
  add(RIVER, 0.95 * clip(1.15 - v.river(tx, tz) / (R * 0.6)) * clip(land * 1.5));
  add(FOREST, 1.05 * n.forest);
  // The wind blows everywhere. It is what is left when nothing else is near, and in winter it is nearly always there,
  // so that winter sounds like winter in a city and by a river too.
  const strong = out.reduce((m, s) => Math.max(m, s.score), 0), dry = n.dry > n.open + n.forest;
  out.push({ cue: airOf(winter || n.snow > 0.5), score: 0.42 + 0.5 * (n.open + n.dry + n.snow) + (winter ? 0.35 : 0), lufs: byHeight(AIR, dist) + (strong < ENOUGH && base > OFF ? ALONE * clip((base - OFF) / 10) : 0), rate: dry && !winter ? DRY_RATE : 1 });
  return out.sort((a, b) => b.score - a.score);
}

export class MapListener {
  private clock = 0;
  private slots: Slot[] = [];
  private readonly moves = new Map<string, { v: number; pan: number; gain: number }>();
  private due: Due[] = []; private free = 0;
  private last = { tap: -9, order: -9, refused: -9 };
  /** Before the order whose news he is told, and after it. */
  private was: Books; private now: Books;
  /** Battles at sea of this order whose end he has not seen, and whether one is on show. */
  private seas: CampaignEvent[] = []; private filmed = false;
  private covered = false;
  private readonly minor: MinorNews;

  constructor(private readonly out: MapOut, private readonly view: MapView, start: Books, private readonly heard: Heard = { turn: '', good: false, bad: false }) { this.was = this.now = start; this.minor = new MinorNews(heard.minor ??= { turn: '', cues: [] }, cue => out.has(cue) === 'no'); }

  /** For QA: the loops of the place now, and what else could be heard there. */
  get places(): readonly string[] { return this.slots.filter(s => s.v > 0).map(s => s.cue); }


  /** dt in real seconds, about ten times a second. */
  frame(dt: number): void {
    this.clock += dt;
    if (!this.covered) { this.place(dt); this.motion(dt); this.film(); this.smaller(); }
    this.next();
  }

  /** Something covers the map, or no longer. Answers to a press go on; the map itself is silent. */
  quiet(on: boolean): void {
    if (on === this.covered) return;
    this.covered = on;
    if (!on) return;
    this.out.silence(); this.due = []; this.minor.drop();
    for (const cue of [...this.slots.map(s => s.cue), ...this.moves.keys()]) this.out.rest(cue);
    this.slots = []; this.moves.clear();
  }

  // ---- the place ----

  private place(dt: number): void {
    const { out, slots } = this, all = placesAt(this.view).filter(s => out.has(s.cue) !== 'no'), live = (cue: string): boolean => slots.some(s => s.cue === cue);
    const rated = all.map(s => ({ s, score: s.score + (live(s.cue) ? HELD : 0) })).filter(x => x.score >= ENOUGH).sort((a, b) => b.score - a.score), want = rated.slice(0, 2).map(x => x.s);
    // A new one comes in as soon as there is room for it. Until then, and until it can be played, what is there holds on.
    for (const s of want) if (slots.length < 2 && !live(s.cue)) slots.push({ ...s, v: 0, level: gainFor(s.cue, s.lufs), rateNow: s.rate });
    const missing = want.some(s => !live(s.cue)), fresh = slots.some(s => out.has(s.cue, true) !== 'yes');
    const goes = slots.filter(s => !want.some(w => w.cue === s.cue)).sort((a, b) => a.v * a.level - b.v * b.level);
    for (const s of [...slots]) {
      const w = want.find(x => x.cue === s.cue), stays = !!w || (goes.length === 2 && s === goes[1] && missing) || (goes.length === 1 && fresh && s === goes[0]);
      if (out.has(s.cue) !== 'yes') { if (!w) slots.splice(slots.indexOf(s), 1); continue; }
      s.v = clip(s.v + (stays ? dt : -dt) / FADE);
      if (w) { s.level = ease(s.level, gainFor(s.cue, w.lufs), dt, 0.5, 0.5); s.rateNow = ease(s.rateNow, w.rate, dt, 1.2, 1.2); }
      out.bed(s.cue, s.level * Math.sin((s.v * Math.PI) / 2), 0, s.rateNow);
      if (s.v <= 0 && !stays) { out.rest(s.cue); slots.splice(slots.indexOf(s), 1); }
    }
  }

  // ---- what moves ----

  private motion(dt: number): void {
    const { view, out, moves } = this, top = byHeight(MOVE, view.camera.dist), sum: Record<string, { p: number; x: number }> = {};
    if (top > OFF && view.film < 0.5) for (const m of view.moving()) {
      const at = view.screen(m.x, m.z); if (!at) continue;
      const far = Math.max(Math.abs(at[0]), Math.abs(at[1])); if (far >= BEYOND) continue;
      const power = 10 ** (-EDGE * far * far / 10) * clip((BEYOND - far) / (BEYOND - 1)), s = sum[CUE_OF[m.kind]] ??= { p: 0, x: 0 };
      s.p += power; s.x += power * at[0];
    }
    for (const cue of [FEET, OARS, WAGONS]) {
      const s = sum[cue]; let m = moves.get(cue);
      if (!s && !m) continue;
      if (!m) moves.set(cue, m = { v: 0, pan: 0.75 * (s!.x / s!.p), gain: 0 });
      if (s) { m.pan = ease(m.pan, 0.75 * (s.x / s.p), dt, 0.3, 0.3); m.gain = gainFor(cue, top + Math.min(CROWD_MOST, 10 * Math.log10(s.p))); }
      m.v = ease(m.v, s && out.has(cue, true) === 'yes' ? 1 : 0, dt, MOVE_UP, MOVE_DOWN);
      out.bed(cue, m.v < 0.02 ? 0 : m.v * m.gain, m.pan);
      if (!s && m.v < 0.02) { out.rest(cue); moves.delete(cue); }
    }
  }

  // ---- single sounds ----

  private once(what: 'tap' | 'order' | 'refused', cue: string): void {
    if (this.clock - this.last[what] < AGAIN[what]) return;
    if (this.out.play(cue, { gain: gainFor(cue, SAID[cue]!), pan: 0, rate: 0.96 + Math.random() * 0.08 })) this.last[what] = this.clock;
  }
  /** A button has been pressed. Call it after what the button did: when that was an order, the order is the answer. */
  tapped(): void { if (this.clock - Math.max(this.last.order, this.last.refused, this.turned) >= BESIDE) this.once('tap', TAP); }
  refused(): void { this.once('refused', REFUSED); }
  private turned = -9;

  /** An order was carried out. `after`: the campaign now. Its news is told one by one (`told`). */
  ordered(events: readonly CampaignEvent[], after: Books): void {
    const was = this.was = this.now; this.now = after;
    this.seas = events.filter(e => e.kind === 'seaBattle' && e.sea);
    this.minor.ordered(events, was, after, `${was.seed}|${was.turn}`, e => e.kind === 'met' || (e.kind !== 'seaBattle' && !!verdict(e, was, after)));
    if (after.turn > was.turn) { this.turned = this.clock; this.due = this.due.filter(d => d.news); this.say({ cue: TURN[this.view.season()], back: BACK.season, room: ROOM.season, until: this.clock + WAITS_SEASON }); } else if (!was.battle && !was.seaBattle) this.once('order', ORDER);
  }

  /** The player is told this now. */
  told(e: CampaignEvent): void {
    if (e.kind === 'met') this.battle(); else { const news = verdict(e, this.was, this.now); if (news) this.news(news); }
    this.minor.tell(e, this.covered);
  }
  /** The smaller news, once he has been told of all that comes before it. A battle at sea is told by its film. */
  private smaller(): void {
    if (this.seas.length || this.filmed) return;
    for (const cue of this.minor.take(!this.view.showing)) this.say({ cue, back: BACK.season, room: MINOR_ROOM, until: this.clock + MINOR_WAITS, minor: true });
  }
  private battle(): void { this.say({ cue: BATTLE, back: BACK.news, room: ROOM.battle, until: this.clock + WAITS }); }
  private news(news: 'good' | 'bad'): void {
    // What the end of a turn brings belongs to the turn that ends.
    const { heard } = this, turn = `${this.was.seed}|${this.was.turn}`;
    if (heard.turn !== turn) { heard.turn = turn; heard.good = heard.bad = false; }
    if (heard[news] || this.covered) return;
    heard[news] = true;
    this.say({ cue: news === 'good' ? GOOD : BAD, back: BACK.news, room: ROOM.news, until: this.clock + WAITS, news });
  }

  /** Battles at sea have no line in the news but a film: horns when it begins, and how it went when it is over. */
  private film(): void {
    const { film, showing } = this.view, on = film > 0.02;
    if (on && !this.filmed) this.battle();
    if (!on && this.filmed) this.result(this.seas.shift());
    this.filmed = on;
    if (!on && !showing && this.seas.length) for (const e of this.seas.splice(0)) this.result(e);
  }
  private result(e: CampaignEvent | undefined): void { const v = e && verdict(e, this.was, this.now); if (v) this.news(v); }

  private say(d: Due): void { if (this.covered) return; const k = d.minor ? -1 : this.due.findIndex(x => x.minor); this.due.splice(k < 0 ? this.due.length : k, 0, d); this.next(); }
  /** The big sounds take their turn. One whose file is still loading waits for it: the map opens anew after every battle, with its news. */
  private next(): void {
    while (this.due.length && this.clock > this.due[0]!.until) this.due.shift();
    const d = this.due[0]; if (!d || this.clock < this.free) return;
    if (this.out.play(d.cue, { gain: gainFor(d.cue, SAID[d.cue]!), pan: 0, delay: BREATH, stepBack: d.back })) { this.due.shift(); this.free = this.clock + d.room; } else if (this.out.has(d.cue) === 'no') this.due.shift();
  }
}

/** Squadrons of his, those on the stocks too. */
const ships = (s: Books): number => (s.fleets ?? []).reduce((n, f) => n + (f.faction === s.player ? f.ships.length : 0), 0) + (s.shipyards ?? []).filter(y => y.faction === s.player).length;
const holder = (s: Books, place: string): string | undefined => { const id = place.slice(place.indexOf(':') + 1); return place.startsWith('capital:') ? s.regions[id] : s.towns[id]; };

/** Whether an event is good or bad news for him, or neither. Read from what has changed for him, never from its words. */
export function verdict(e: CampaignEvent, was: Books, now: Books): 'good' | 'bad' | null {
  const me = now.player;
  switch (e.kind) {
    case 'taken': { if (!e.place) return null; const a = holder(was, e.place), b = holder(now, e.place); return a === b ? null : b === me ? 'good' : a === me ? 'bad' : null; }
    case 'battle': return now.lost > was.lost ? 'bad' : now.won > was.won ? 'good' : null;
    case 'ships': return (e.fleet === undefined || was.fleets?.some(f => f.id === e.fleet && f.faction === me)) && ships(now) < ships(was) ? 'bad' : null;
    case 'seaBattle': { const k = e.sea?.sides.findIndex(x => x.faction === me) ?? -1; if (k < 0) return null; return e.sea!.winner === k ? 'good' : e.sea!.winner === -1 && !e.sea!.sides[k]!.sunk ? null : 'bad'; }
    default: return null;
  }
}
