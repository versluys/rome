// The naval battle (#379), first part: squadrons follow the course that is drawn for them, ram, scrape and sink. The same seed and
// the same orders give the same battle on every machine: only + - * / and sqrt, the numbers of dmath.ts, and one Rng.
import { cos, hypot, PI, sin } from '../sim/dmath';
import { Rng } from '../sim/rng';
import { board, callBack, fit, flank, haul, holders, locked, melee, reaches } from './boarding';
import { captain } from './captain';
import { flames } from './fire';
import { missiles } from './missiles';
import { along, away, chase, clamp, favor, follow, onMap, pace as able, passed, round, row, rows, sails, topSpeed, toward } from './sailing';
import { ARROWS, ASTERN, BACK_PACE, BACKS, BITE, BOLT, BOW_ON, BROKEN, BUMP, CRAFT, DUSK, FAST, FIGHT, FLEES, GAP, HABIT, HAUL, OARS_LEAST, PER_SQUAD, QUIET, ROOM, SCRAPE, SEA, SINKS, SMASH, SPENT_CREWS, STUCK, TOGETHER, WARY } from './ships';
import type { Crossing, Foretold, How, Mark, Navy, Point, SeaEvent, SeaOrder, SeaSetup, Side, Squad, Strike, Vessel, Wind } from './types';

export const DT = 1 / 30;
/** Points a course may have. A finger draws more: the screen thins them out. */
export const POINTS = 60;
/** Seconds a foretold line takes its prey to row on. Short, so that the line ends at the enemy and not where he might be one day. */
const HOLDS = 3;
/** Seconds it looks ahead at the most. */
const FORETOLD = 240;

export interface Ship extends Vessel {
  x: number; z: number; heading: number; speed: number; hull: number; oars: [number, number]; sink: number; lean: 1 | -1; struckAgo: number;
  /** Seconds its ram still sticks and then backs out, counted down. */ backs: number;
  /** Seconds it still rows on after a ram to have room for the next. */ room: number;
  /** The ship it is after. It keeps to this one until that is out of the fight. */ prey: number | null;
  men: number; fresh: number; grip: number | null; hooked: number; held: number; leaves: number; /** Seconds after the throw at which her crew cuts its ropes. 0: they hold. */ cut: number; fire: number; taken: Side | null; gone: boolean;
  /** Seconds until it can throw again, and until its machine is spanned. */ arrows: number; bolt: number;
}
export interface Band extends Squad { course: Point[]; target: number | null; how: How; flees: boolean }

export class SeaBattle {
  readonly ships: Ship[] = [];
  readonly squads: Band[] = [];
  readonly wind: Wind;
  readonly log: { readonly tick: number; readonly order: SeaOrder }[] = [];
  tick = 0;
  /** Null while it is being fought. -1: nobody is left, or the fleets part because nothing happens any more (`QUIET`, `DUSK`). */
  winner: Side | -1 | null = null;
  /** For two hulls that scraped, the tick from which it counts again. */
  private readonly scraped = new Map<number, number>();
  /** What both fleets have left, and the tick at which that last changed. */
  private left = -1; private since = 0;
  private news: SeaEvent[] = [];
  private readonly rng: Rng;

  constructor(readonly setup: SeaSetup) {
    const rng = this.rng = new Rng(setup.seed), to = rng.range(-PI, PI), force = rng.range(0.35, 0.9);
    this.wind = setup.wind ?? { to, force };
    setup.fleets.forEach((navies, n) => {
      const side = n as Side, heading = side ? PI : 0;
      navies.forEach((navy, i) => {
        // From each side's own left to its right, facing the other.
        const id = this.squads.length, x0 = (i - (navies.length - 1) / 2) * 150 * (side ? -1 : 1), z0 = (side ? 1 : -1) * (230 + (i % 2) * 40), mates: number[] = [];
        for (let k = 0; k < clamp(setup.sizes?.[n]?.[i] ?? PER_SQUAD, 1, PER_SQUAD); k++) {
          const s: Ship = { id: this.ships.length, squad: id, side, navy, x: x0 + slot(k)[0] * (side ? -1 : 1), z: z0 + slot(k)[1] * (side ? -1 : 1), heading, speed: 0, hull: clamp(setup.hulls?.[n]?.[i] ?? 100, 1, 100), oars: [1, 1], sink: 0, lean: 1, struckAgo: 1e9, backs: 0, room: 0, prey: null,
            men: CRAFT[navy].men, fresh: 1, grip: null, hooked: 0, held: 0, leaves: 0, cut: 0, fire: 0, taken: null, gone: false, arrows: (this.ships.length * 7 % 6) * ARROWS.every / 6, bolt: (this.ships.length * 5 % 9) * BOLT.every / 9 };
          this.ships.push(s); mates.push(s.id);
        }
        this.squads.push({ id, side, navy, ships: mates, course: [], target: null, how: HABIT[navy], flees: false });
      });
    });
  }

  /** The ships of a squadron that are still in the fight, its leader first: the first that can still row, or else the first of all. */
  afloat(squad: number): Ship[] { const on = this.squads[squad]!.ships.map(i => this.ships[i]!).filter(fit); return on.length > 1 && !rows(on[0]!) && on.some(rows) ? [...on.filter(rows), ...on.filter(s => !rows(s))] : on; }

  /** Gives an order, or says in plain words why it cannot be given. The player's orders are kept, so that the battle can be fought again. */
  order(o: SeaOrder, kept = true): string | null {
    const q = this.squads[o.squad];
    if (!q) return 'There is no such squadron.';
    if (this.winner !== null) return 'The battle is over.';
    if (!this.afloat(q.id).length) return 'This squadron is lost.';
    if (q.flees) return 'This squadron flees and takes no orders.';
    if (o.kind === 'recall' && !this.afloat(q.id).some(s => s.grip !== null)) return 'Nobody of this squadron is on another deck.';
    if (o.kind !== 'course') { q.course = []; q.target = null; } else {
      const foe = o.target === undefined ? undefined : this.squads[o.target];
      if (o.target !== undefined && (!foe || foe.side === q.side)) return 'It can only attack an enemy.';
      if (foe && !this.afloat(foe.id).length) return 'That squadron is gone.';
      if (!this.afloat(q.id).some(s => rows(s) || sails(s, this.wind))) return 'This squadron has no oars left and drifts.';
      if (!o.points.length && !foe) return 'This course goes nowhere.';
      if (o.points.length > POINTS || !o.points.every(p => Number.isFinite(p[0]) && Number.isFinite(p[1]))) return 'This course cannot be read.';
      q.course = o.points.map(([x, z]) => [clamp(x, -SEA[0], SEA[0]), clamp(z, -SEA[1], SEA[1])] as const);
      q.target = foe?.id ?? null; q.how = o.how ?? HABIT[q.navy];
    }
    // Whoever has marines on another deck calls them back, unless it is told to board that same squadron and nobody has boarded it.
    for (const s of this.afloat(q.id)) { s.room = 0; if (s.grip !== null && q.how === 'board' && q.target === this.ships[s.grip]!.squad && !holders(this, s).length) { s.leaves = 0; s.prey = s.grip; } else { callBack(s); s.prey = null; } }
    if (kept) this.log.push({ tick: this.tick, order: o });
    return null;
  }

  /** One thirtieth of a second. */
  step(): void {
    this.tick++;
    for (const side of [0, 1] as const) if (this.setup.computer?.[side] && this.winner === null) captain(this, side, this.rng);
    const tell = (e: SeaEvent): void => { this.news.push(e); };
    for (const q of this.squads) this.sail(q);
    this.touch();
    haul(this, DT, (a, x) => { const l = lay(a, x); return Math.abs(l.turn) < FAST.turn && l.gap < FAST.gap && Math.abs(l.along) < FAST.along * (CRAFT[a.navy].length + CRAFT[x.navy].length) / 2; }, tell);
    melee(this, this.rng, DT, tell);
    missiles(this, this.rng, DT, tell, (s, side, share) => this.breaks(s, side, share));
    flames(this, this.rng, DT, tell, s => { s.struckAgo = 1e9; tell({ kind: 'sinks', tick: this.tick, ship: s.id }); });
    for (const q of this.squads) this.flight(q);
    for (const s of this.ships) [s.x, s.z] = onMap([s.x, s.z], 0) as [number, number];
    for (const s of this.ships) {
      s.struckAgo += DT;
      if (s.hull <= 0 && s.sink < 1) s.sink = Math.min(1, s.sink + DT / SINKS);
    }
    if (this.winner !== null) return;
    // A ship without oars, or one that flees, no longer counts: it cannot win this for anybody.
    const [a, b] = [0, 1].map(side => this.ships.filter(s => s.side === side && fit(s) && rows(s) && !this.squads[s.squad]!.flees).length) as [number, number];
    const beaten = (mine: number, theirs: number, side: Side): boolean => !mine || (mine <= FLEES * this.ships.filter(s => s.side === side).length && theirs >= 2 * mine);
    const lost = [beaten(a, b, 0) || this.spent(0), beaten(b, a, 1) || this.spent(1)];
    const left = this.ships.reduce((n, s) => n + Math.ceil(s.hull) + s.men + (s.taken === null ? 1000 : 0) + (s.gone ? 0 : 1000), 0);
    if (left !== this.left) { this.left = left; this.since = this.tick; }
    const part = (this.tick - this.since) * DT >= QUIET || this.tick * DT >= DUSK;
    if (!lost[0] && !lost[1] && !part) return;
    this.winner = lost[0] === lost[1] ? -1 : lost[0] ? 1 : 0;
    this.news.push({ kind: 'over', tick: this.tick, winner: this.winner });
  }
  /** Whether a fleet that lives by boarding has too few marines left for it, and fewer than the enemy. */
  private spent(side: Side): boolean {
    const left = this.ships.filter(s => fit(s) && !this.squads[s.squad]!.flees), men = (of: Side): number => left.filter(s => s.side === of).reduce((n, s) => n + s.men, 0), own = men(side);
    return left.every(s => s.side !== side || HABIT[s.navy] === 'board') && own < men(side === 0 ? 1 : 0) && own < SPENT_CREWS * this.ships.filter(s => s.side === side).reduce((n, s) => n + CRAFT[s.navy].men, 0);
  }
  /** What has happened since this was last asked. */
  events(): readonly SeaEvent[] { const e = this.news; this.news = []; return e; }

  private sail(q: Band): void {
    const all = this.afloat(q.id), lead = all[0];
    for (const i of q.ships) { const s = this.ships[i]!; if (s.hull <= 0 || s.taken !== null) { s.speed *= 0.985; row(s, null, 0, this.wind, DT); } }
    if (!lead) return;
    // Two ships that hold each other lie still. Everybody else goes on.
    const lies = (s: Ship): boolean => { if (s.grip === null && !holders(this, s).length) return false; this.lie(s); return true; };
    if (q.flees) { for (const s of all) if (!lies(s)) along(s, [[s.x, (q.side ? 1 : -1) * SEA[1]]], this.wind, DT, 1); return; }
    const foes = q.target === null ? [] : this.afloat(q.target);
    // With its enemy sunk it rows no line that was drawn to him: it waits where it is for a new order.
    if (q.target !== null && !foes.length) { q.target = null; q.course = []; }
    if (foes.length && q.course.length) { const f = foes[0]!; follow(lead, q.course, f, sin(f.heading) * f.speed * DT, cos(f.heading) * f.speed * DT); }
    passed(lead, q.course);
    const courses = q.course.length > 0, prey = foes.length ? this.prey(lead, 0, foes) : null, places = all.map((_, k): Point => { const [dx, dz] = slot(k), c = cos(lead.heading), n = sin(lead.heading); return [lead.x + dx * c + dz * n, lead.z - dx * n + dz * c]; });
    // The three fight as one: until they are at the enemy the leader goes no faster than the others can close up.
    const apart = all.reduce((most, s, k) => Math.max(most, k && rows(s) ? away(s, places[k]!) : 0), 0), fight = prey !== null && away(lead, [prey.x, prey.z]) < FIGHT, share = fight ? this.closing(lead, prey!, q.how) : clamp(1.25 - apart / 80, 0.35, 0.92);
    all.forEach((s, k) => {
      if (lies(s)) return;
      if (s.backs > 0) { // its ram sticks, then it backs out
        s.backs -= DT;
        const pace = s.backs > BACKS || !rows(s) ? 0 : BACK_PACE; // without oars nobody backs it out: it lies there
        s.speed += clamp(pace - s.speed, -3 * DT, 3 * DT);
        s.x += sin(s.heading) * s.speed * DT; s.z += cos(s.heading) * s.speed * DT;
        return;
      }
      if (!k) return courses ? along(s, q.course, this.wind, DT, share) : prey ? chase(s, prey, this.wind, DT, share) : this.wait(s);
      const at = places[k]!, far = away(s, at);
      // Without oars it cannot keep up. It sails for the enemy or for its leader as far as the wind lets it.
      if (!rows(s)) return row(s, courses || prey ? toward(s, prey && away(s, [prey.x, prey.z]) < FIGHT * 2 ? [prey.x, prey.z] : at) : null, courses || prey ? 1 : 0, this.wind, DT);
      // A mate goes for its own prey only near that prey and near its leader. Else it closes up.
      if (!courses && foes.length) { const own = this.prey(s, k, foes); if (away(s, [own.x, own.z]) < FIGHT && away(s, [lead.x, lead.z]) < TOGETHER) return chase(s, own, this.wind, DT, this.closing(s, own, q.how)); s.room = 0; }
      const goes = courses || prey !== null;
      if (!goes) { const near = far < 12; return row(s, near ? Math.abs(round(lead.heading - s.heading)) > 0.1 ? lead.heading : null : toward(s, at), near ? 0.02 : Math.min(clamp(far / 60, 0.15, 0.8), able(s, at, this.wind)), this.wind, DT); }
      // It keeps its place beside the leader, on his heading: ahead of it, it rows easy, behind it, it pulls.
      const off = (at[0] - s.x) * sin(s.heading) + (at[1] - s.z) * cos(s.heading), reach = 30 + Math.abs(lead.speed) * 4, aim: Point = far > 45 ? at : [at[0] + sin(lead.heading) * reach, at[1] + cos(lead.heading) * reach];
      row(s, toward(s, aim), Math.min(clamp(share + off / 45, 0.1, 1), able(s, aim, this.wind)), this.wind, DT);
    });
  }

  /** The share of the oars for the last stretch. A ram takes all of them. To throw hooks it must be hardly faster than she is. */
  private closing(s: Ship, foe: Ship, how: How): number {
    if (how === 'ram' || s.navy === 'span' || away(s, [foe.x, foe.z]) > 60) return 1;
    return clamp((foe.speed * cos(foe.heading - s.heading) + 2.5) / Math.max(0.5, topSpeed(s, this.wind)), 0.12, 1);
  }
  /** It holds another, or is held: no oar moves, and what is left of a gap closes. */
  private lie(s: Ship): void {
    s.speed *= 0.9; row(s, null, 0, this.wind, DT);
    if (s.grip === null) return;
    const x = this.ships[s.grip]!, half = CRAFT[s.navy].length / 2;
    // A ship with a bridge swings round its bow until it lies square to her, so that the bridge lies across her deck.
    if (s.navy === 'span') {
      const [tx, tz] = tipOf(s), square = x.heading + ((s.x - x.x) * cos(x.heading) - (s.z - x.z) * sin(x.heading) > 0 ? -PI / 2 : PI / 2);
      s.heading = round(s.heading + clamp(round(square - s.heading), -0.12 * DT, 0.12 * DT)); s.x = tx - sin(s.heading) * half; s.z = tz - cos(s.heading) * half;
    }
    else {
      // Hooks draw the two round until they lie side by side, whichever way it came, and along each other until the decks meet. The lighter
      // of them moves more. A ship that is held twice, or holds a third itself, is not moved.
      const n = sin(x.heading), c = cos(x.heading), l = lay(s, x), turn = clamp(l.turn, -HAUL.turn * DT, HAUL.turn * DT), on = clamp(l.along, -HAUL.along * DT, HAUL.along * DT), mine = x.grip === null && holders(this, x).length === 1 ? weight(x) / (weight(s) + weight(x)) : 1;
      s.heading = round(s.heading + turn * mine); x.heading = round(x.heading - turn * (1 - mine));
      // Hulls that swing into each other slide apart sideways, so that they get past each other when they meet end to end.
      const m = nearest(s, x), by = clamp(l.gap - HAUL.gap, -HAUL.out * DT, HAUL.in * DT), e = flank(x, s) * -by, dx = n * on + (by < 0 ? c * e : m.x * by / m.d), dz = c * on + (by < 0 ? -n * e : m.z * by / m.d);
      s.x += dx * mine; s.z += dz * mine; x.x -= dx * (1 - mine); x.z -= dz * (1 - mine);
      return;
    }
    const m = nearest(s, x), gap = m.d - CRAFT[s.navy].beam - CRAFT[x.navy].beam - HAUL.gap;
    if (m.d > 0.01) { const by = clamp(gap, -HAUL.in * DT, HAUL.in * DT) / m.d; s.x += m.x * by; s.z += m.z * by; }
  }
  /** What is left of a beaten squadron turns for its own edge of the map, and is gone there. */
  private flight(q: Band): void {
    const on = this.afloat(q.id), s = on[0];
    if (!s) return;
    if (q.flees) { for (const x of on) if (Math.abs(x.z) > SEA[1] - 12 && (x.z > 0) === (q.side === 1) && !holders(this, x).length) { x.gone = true; this.news.push({ kind: 'escapes', tick: this.tick, ship: x.id }); } return; }
    if (on.length > 1 || q.ships.length === 1 || !rows(s) || s.grip !== null || holders(this, s).length || (s.hull >= BROKEN.hull && s.men >= CRAFT[s.navy].men * BROKEN.men)) return;
    q.flees = true; q.course = []; q.target = null; s.prey = null; this.news.push({ kind: 'flees', tick: this.tick, ship: s.id });
  }

  /** Without an order it stays where it is, but it turns its bow to an enemy who comes near: a ram into the bow does little. */
  private wait(s: Ship): void {
    let near: Ship | null = null, d = WARY;
    for (const f of this.ships) { const r = f.side === s.side || !fit(f) ? Infinity : away(s, [f.x, f.z]); if (r < d) { d = r; near = f; } }
    row(s, near && toward(s, [near.x, near.z]), near ? 0.02 : 0, this.wind, DT);
  }

  /** The ship of the target it is after: at first each takes one of its own, and when that sinks, the nearest that is left. */
  private prey(s: Ship, k: number, foes: readonly Ship[]): Ship {
    const had = foes.find(f => f.id === s.prey); if (had) return had;
    const near = [...foes].sort((a, b) => away(s, [a.x, a.z]) - away(s, [b.x, b.z]) || a.id - b.id), got = s.prey === null && k < foes.length ? foes[k]! : near[0]!;
    s.prey = got.id; return got;
  }

  /** Rams, and hulls that touch. */
  private touch(): void {
    const on = this.ships.filter(s => s.hull > 0 && !s.gone);
    for (let i = 0; i < on.length; i++) for (let j = i + 1; j < on.length; j++) {
      const a = on[i]!, b = on[j]!, A = CRAFT[a.navy], B = CRAFT[b.navy];
      if (hypot(a.x - b.x, a.z - b.z) > (A.length + B.length) / 2 + 6) continue;
      if (locked(a, b)) continue;
      if (a.side !== b.side) {
        const gap = (s: Ship, x: Ship): number => (s.navy === 'span' ? toHull(tipOf(s), x).d - CRAFT[x.navy].beam : nearest(s, x).d - A.beam - B.beam), one = reaches(this, a, b, gap(a, b)), two = reaches(this, b, a, gap(b, a));
        // When both could, chance decides who is over first.
        if (one || two) { const [s, x] = one && (!two || this.rng.next() < 0.5) ? [a, b] : [b, a]; board(s, x, this.rng); this.news.push({ kind: s.navy === 'span' ? 'boards' : 'hooks', tick: this.tick, by: s.id, ship: x.id }); continue; }
      }
      // Both blows are worked out before either is dealt, so that neither fleet strikes first.
      if (a.side !== b.side) { const first = this.blow(a, b), second = this.blow(b, a); first?.(); second?.(); if (first || second) continue; }
      if (a.hull <= 0 || b.hull <= 0) continue;
      const m = nearest(a, b), room = A.beam + B.beam;
      if (m.d >= room + 3) continue;
      // The oars of friends give way to each other: mates in a tight formation, and squadrons that pass.
      // Oars break when two pass side by side. Hulls that touch push each other off.
      const vx = sin(a.heading) * a.speed - sin(b.heading) * b.speed, vz = cos(a.heading) * a.speed - cos(b.heading) * b.speed, v = hypot(vx, vz), nx = m.d > 0.01 ? m.x / m.d : 1, nz = m.d > 0.01 ? m.z / m.d : 0;
      const pair = a.id * 1000 + b.id, again = (this.scraped.get(pair) ?? 0) > this.tick;
      if (a.side === b.side) { /* no oars break */ } else if (again) this.scraped.set(pair, this.tick + 90); // one long pass is one scrape
      else if (v > 1 && Math.abs(sin(a.heading - b.heading)) < 0.5 && Math.abs(m.x * sin(a.heading) + m.z * cos(a.heading)) < m.d * 0.7 && a.backs <= 0 && b.backs <= 0) {
        for (const [s, e] of [[a, 1], [b, -1]] as const) { const right = (cos(s.heading) * nx - sin(s.heading) * nz) * e > 0 ? 0 : 1; this.breaks(s, right, SCRAPE * v); s.speed *= 0.8; }
        this.scraped.set(pair, this.tick + 90);
        this.news.push({ kind: 'scrape', tick: this.tick, by: a.id, ship: b.id });
      }
      if (m.d < room) { const push = Math.min(room - m.d, 0.5) / 2; a.x -= nx * push; a.z -= nz * push; b.x += nx * push; b.z += nz * push; }
    }
  }
  /** Breaks oars on one side, 0 the right and 1 the left. When too few are left on both, nobody rows this ship any more. */
  private breaks(s: Ship, side: 0 | 1, share: number): void {
    if (!rows(s)) return;
    s.oars[side] = Math.max(0, s.oars[side] - share);
    if (s.oars[0] + s.oars[1] > OARS_LEAST) return;
    s.oars = [0, 0]; if (s.hull > 0) this.news.push({ kind: 'adrift', tick: this.tick, ship: s.id });
  }
  /** What the ram of `a` does to `b` now, to be dealt by calling it. Null when it does not reach. */
  private blow(a: Ship, b: Ship): (() => void) | null {
    if (a.backs > 0 || a.taken !== null || b.taken !== null || a.grip !== null || holders(this, a).length) return null;
    const c = CRAFT[a.navy], tip = tipOf(a), m = toHull(tip, b);
    if (m.d > c.beam + CRAFT[b.navy].beam) return null;
    const pace = a.speed - b.speed * cos(b.heading - a.heading);
    if (pace < 0.3) return null;
    if (pace < BUMP) return () => { a.speed = 0; a.backs = BACKS * 0.7; a.room = ROOM; };
    const { harm, square, part } = wound(a, b, m.along, pace), n = sin(a.heading), e = cos(a.heading), lean = (tip[0] - b.x) * cos(b.heading) - (tip[1] - b.z) * sin(b.heading) > 0 ? 1 : -1;
    return () => {
      b.hull = Math.max(0, b.hull - harm); b.struckAgo = 0;
      b.lean = lean;
      // It smashes the oars it goes through.
      if (part === 'side') this.breaks(b, lean > 0 ? 0 : 1, SMASH * square);
      // The blow shoves it sideways and takes its way off.
      b.x += n * pace * 0.25; b.z += e * pace * 0.25; b.speed *= 1 - 0.6 * square;
      a.speed = 0; a.backs = rows(a) ? STUCK + BACKS : STUCK; a.room = ROOM;
      this.news.push({ kind: 'ram', tick: this.tick, by: a.id, ship: b.id, harm, square });
      if (b.hull <= 0) this.news.push({ kind: 'sinks', tick: this.tick, ship: b.id });
    };
  }

  /** Where the leader would be with this course, moment by moment, and how it would strike the target if that holds its heading. */
  foretell(squad: number, points: readonly Point[], target?: number, how: How = this.squads[squad]?.how ?? 'ram'): Foretold {
    const lead = this.afloat(squad)[0], foes = target === undefined ? [] : this.afloat(target), prey = foes.find(f => f.id === lead?.prey && this.squads[squad]!.target === target) ?? foes[0];
    if (!lead) return { track: [], strike: null, ends: false };
    const s: Ship = { ...lead, oars: [...lead.oars] }, foe = prey && { ...prey, oars: [...prey.oars] as [number, number] }, course = [...points], track: Mark[] = [], dt = 0.1;
    const mark = (t: number): void => { track.push({ x: s.x, z: s.z, t, pace: favor(s.heading, this.wind) }); };
    mark(0);
    for (let i = 1; i <= FORETOLD * 10; i++) {
      const t = i * dt;
      if (foe && course.length) follow(s, course, foe, sin(foe.heading) * foe.speed * dt, cos(foe.heading) * foe.speed * dt);
      passed(s, course);
      // The prey is taken to row on for a moment and then to stay there. The line is worked out anew as it moves.
      if (foe && foe.speed) { if (t > HOLDS) foe.speed = 0; const [x, z] = onMap([foe.x + sin(foe.heading) * foe.speed * dt, foe.z + cos(foe.heading) * foe.speed * dt], 0); foe.x = x; foe.z = z; }
      if (!course.length && !foe) { mark(t); return { track, strike: null, ends: true }; }
      const near = foe && away(s, [foe.x, foe.z]) < FIGHT;
      if (s.backs > 0) s.backs -= dt;
      else if (course.length) along(s, course, this.wind, dt); else chase(s, foe!, this.wind, dt, near ? this.closing(s, foe, how) : 0.92);
      if (i % 5 === 0) mark(t);
      if (!foe || s.backs > 0) continue;
      const c = CRAFT[s.navy], m = toHull(tipOf(s), foe);
      if (how === 'board' && m.d <= c.reach + CRAFT[foe.navy].beam + (s.navy === 'span' ? 0 : c.beam)) { mark(t); return { track, strike: { part: 'board', square: 0, harm: 0, t, men: [s.men, foe.men] }, ends: true }; }
      if (m.d <= c.beam + CRAFT[foe.navy].beam) { mark(t); const v = s.speed - foe.speed * cos(foe.heading - s.heading), w = wound(s, foe, m.along, Math.max(0, v)); return { track, strike: { part: w.part, square: w.square, harm: w.harm, t }, ends: true }; }
    }
    return { track, strike: null, ends: false };
  }
  /** Squadrons of one side whose courses bring them together at the same moment. `drawn`: a course not yet given. */
  crossings(side: Side, drawn?: { readonly squad: number; readonly points: readonly Point[] }): Crossing[] {
    const all = this.squads.filter(q => q.side === side && this.afloat(q.id).length && (q.course.length || q.id === drawn?.squad)).map(q => ({ id: q.id, track: this.foretell(q.id, q.id === drawn?.squad ? drawn.points : q.course).track.filter((_, i) => i % 2 === 0) })), out: Crossing[] = [];
    for (let i = 0; i < all.length; i++) for (let j = i + 1; j < all.length; j++) {
      const a = all[i]!, b = all[j]!;
      for (let k = 1; k < Math.min(a.track.length, b.track.length); k++) { const p = a.track[k]!, q = b.track[k]!; if (hypot(p.x - q.x, p.z - q.z) < GAP * 1.4) { out.push({ a: a.id, b: b.id, x: (p.x + q.x) / 2, z: (p.z + q.z) / 2, t: p.t }); break; } }
    }
    return out;
  }

  /** One number for the whole battle: two copies that have it are the same. */
  hash(): number {
    const f = new Float64Array(1), u = new Uint32Array(f.buffer);
    let h = 2166136261;
    const add = (x: number): void => { f[0] = x; h = Math.imul(h ^ u[0]!, 16777619); h = Math.imul(h ^ u[1]!, 16777619); };
    add(this.tick);
    for (const s of this.ships) for (const x of [s.x, s.z, s.heading, s.speed, s.hull, s.oars[0], s.oars[1], s.sink, s.backs, s.men, s.fresh, s.grip ?? -1, s.taken ?? -1, s.leaves, s.fire, s.hooked, s.held, s.cut]) add(x);
    return h >>> 0;
  }
}

/** Fights a battle again from its setup and the orders that were given. */
export function replay(setup: SeaSetup, log: SeaBattle['log'], ticks: number): SeaBattle {
  const b = new SeaBattle(setup);
  let k = 0;
  while (b.tick < ticks) { while (k < log.length && log[k]!.tick === b.tick) b.order(log[k++]!.order); b.step(); }
  return b;
}

/** Where the ships of a squadron are beside their leader: across, and ahead. */
const slot = (k: number): readonly [number, number] => (k ? [GAP * (k % 2 ? 1 : -1) * Math.ceil(k / 2), -GAP * 0.45 * Math.ceil(k / 2)] : [0, 0]);
type Lies = { readonly x: number; readonly z: number; readonly heading: number; readonly navy: Navy };
/** The point of its ram. */
const tipOf = (s: Lies): Point => { const l = CRAFT[s.navy].length / 2; return [s.x + sin(s.heading) * l, s.z + cos(s.heading) * l]; };
/** How far a point is from the middle line of a hull, and where along it: 1 the bow, -1 the stern. */
function toHull(p: Point, b: Lies): { readonly d: number; readonly along: number } {
  const half = CRAFT[b.navy].length / 2, n = sin(b.heading), c = cos(b.heading), t = clamp((p[0] - b.x) * n + (p[1] - b.z) * c, -half, half);
  return { d: hypot(p[0] - b.x - n * t, p[1] - b.z - c * t), along: t / half };
}
/** The shortest way from hull `a` to hull `b`, tried at five places along each. */
function nearest(a: Lies, b: Lies): { readonly d: number; readonly x: number; readonly z: number } {
  let best = { d: Infinity, x: 0, z: 0 };
  for (const [s, o, e] of [[a, b, 1], [b, a, -1]] as const) for (let i = -2; i <= 2; i++) {
    const half = CRAFT[s.navy].length / 2, n = sin(s.heading), c = cos(s.heading), px = s.x + n * half * i / 2, pz = s.z + c * half * i / 2, on = sin(o.heading), oc = cos(o.heading), oh = CRAFT[o.navy].length / 2, t = clamp((px - o.x) * on + (pz - o.z) * oc, -oh, oh);
    const x = o.x + on * t - px, z = o.z + oc * t - pz, d = hypot(x, z);
    if (d < best.d) best = { d, x: x * e, z: z * e };
  }
  return best;
}
/** How `a` lies to `b`, whom it hauls in: the radians it still has to turn until they lie side by side, bow to bow or bow to stern, the metres it still has to go along her, and the metres of water between the hulls. */
function lay(a: Lies, b: Lies): { readonly turn: number; readonly along: number; readonly gap: number } {
  const off = round(b.heading - a.heading);
  return { turn: Math.abs(off) > PI / 2 ? round(off + PI) : off, along: (b.x - a.x) * sin(b.heading) + (b.z - a.z) * cos(b.heading), gap: nearest(a, b).d - CRAFT[a.navy].beam - CRAFT[b.navy].beam };
}
const weight = (s: Lies): number => CRAFT[s.navy].length * CRAFT[s.navy].beam * CRAFT[s.navy].beam;
/** What a ram does: by the ram and the pace, less by the hull it strikes, and by the angle. */
function wound(a: Lies, b: Lies, along: number, v: number): { harm: number; square: number; part: Strike['part'] } {
  const across = Math.abs(sin(b.heading - a.heading)), with_ = cos(b.heading - a.heading), part = across > 0.5 && along < 0.85 ? 'side' : with_ < 0 ? 'bow' : 'stern', low = with_ < 0 ? BOW_ON : ASTERN;
  const square = part === 'side' ? across : Math.min(across, 0.5);
  return { harm: BITE * CRAFT[a.navy].ram * v / CRAFT[b.navy].hull * (low + (1 - low) * square * square), square, part };
}
