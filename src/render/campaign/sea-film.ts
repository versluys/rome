// The film of a sea battle (#319): who does what, when and where. The engine has settled the battle already and tells the
// hulls after each round (`SeaFilm`). This makes ships' work of it: both lines row at each other, Sunbeaks ram, Span
// Galleys drop their bridge and board, Fin Boats dart in and out, hulls sink or strike their sail, and the beaten row away.
// Everything is a function of the time, so a frame can be skipped or asked for twice. No 3D in here and no dice, so it is
// tested by itself; layers/sea-fight.ts draws it.
//
// Lengths are in the metres of the map's figures, as long as layers/ship-size.ts says.
// x runs from side 0, on the left, to side 1; z is away from him who looks. layers/sea-fight.ts turns and scales it.
import type { SeaFilm } from '../../shared/campaign';
import { LONG as LENGTHS } from '../map/layers/ship-size';

export type Kind = 'span' | 'sunbeak' | 'fin';
export type Side = 0 | 1;
/** How long each is drawn, as on the map, and half its width at the water. */
const LONG: Readonly<Record<Kind, number>> = { span: LENGTHS.span_galley, sunbeak: LENGTHS.sunbeak, fin: LENGTHS.fin_boat };
const HALF: Readonly<Record<Kind, number>> = { span: 0.42, sunbeak: 0.38, fin: 0.3 };
/** More squadrons than this on one side are not drawn. Those to whom something happens come first. */
export const MOST = 12;
/** Seconds: rowing at each other, one bout, the end, and the time a ship takes to sink. */
export const APPROACH_S = 2, BOUT_S = 2.3, END_S = 2.3, SINK_S = 2.4;
/** After the end the winner lies still for the camera, and the beaten are still rowing off, seconds. */
export const REST_S = 2.4;
/** Bouts after the charge. More rounds than that are shown together. */
const BOUTS = 2;
/** When in a bout the ram hits, as a share of it, and when the ship backs out again. */
const HIT = 0.5, BACK = 0.8;
/** Farther than this no ship rows for a blow, and those who only join in not even that far. Radians a second she turns at most. */
const FAR = 8.5, JOIN = 7, TURN = 4.5;

export interface Ship {
  readonly side: Side; readonly kind: Kind;
  /** Its number in the film. */ readonly index: number;
  /** When it goes down, or strikes its sail. */ readonly sinks?: number; readonly strikes?: number;
}
/** Where one ship is and how it does, at a moment. */
export interface Now {
  x: number; z: number; /** Radians from +z toward +x. */ heading: number; /** 0 lies still, 1 rows hard, and less than 0 backs water. */ speed: number;
  hull: number; /** 0 afloat, 1 gone. */ sink: number; /** 0 sail set, 1 taken. */ strike: number; /** 0 the bridge is up, 1 on the enemy's deck. */ bridge: number;
  /** Its men are over there. */ away: boolean; /** Thrown about by a hit, 0 to 1. */ jolt: number; lean: 1 | -1;
}
/** Something that throws up water: a ram that strikes, or a hull that goes under. */
export interface Splash { readonly t: number; readonly x: number; readonly z: number; readonly size: number; /** Wood flies too. */ readonly wood: boolean; /** The way the blow goes. */ readonly heading: number }
/** Men that go over a bridge: from ship to ship, by number in `ships`. */
export interface Boarding { readonly from: number; readonly to: number; readonly t: number; readonly end: number }
export interface Fight {
  readonly ships: readonly Ship[];
  readonly length: number;
  /** Half of what the fight takes up, along and across. */ readonly half: readonly [x: number, z: number];
  readonly splashes: readonly Splash[]; readonly boardings: readonly Boarding[];
  at(ship: number, t: number, out: Now): Now;
  /** The hull of every squadron of a side, those too that are not drawn, for the count beside the film: 0 is lost. */
  hulls(side: Side, t: number): readonly number[];
}

/** From one place to another, and what it does on the way. */
interface Leg { from: number; to: number; x0: number; z0: number; h0: number; x1: number; z1: number; h1: number; /** Goes backward, the bow where it was. */ back?: true; /** Rows hard to the end, for a ram. */ hard?: true }

const clamp = (x: number): number => Math.max(0, Math.min(1, x));
const ease = (x: number): number => { const t = clamp(x); return t * t * (3 - 2 * t); };
const turn = (a: number): number => { let d = a % (2 * Math.PI); if (d > Math.PI) d -= 2 * Math.PI; if (d < -Math.PI) d += 2 * Math.PI; return d; };
/** Always the same number from 0 to 1 for the same ship and use, so that a film never differs from itself. */
const some = (a: number, b: number): number => { const x = Math.sin(a * 91.7 + b * 47.3 + 5.1) * 43758.5453; return x - Math.floor(x); };
const kindOf = (t: string): Kind => (t === 'sunbeak' || t === 'fin' ? t : 'span');

/** Which rounds are shown in one bout: the charge by itself, and the rest in a few bouts of about as many each. */
export function bouts(rounds: number): number[] {
  if (rounds <= 0) return [];
  const rest = rounds - 1, n = Math.min(BOUTS, rest), out = [1];
  for (let k = 1; k <= n; k++) out.push(1 + Math.round((rest * k) / n));
  return out;
}

/** Along a leg: a curve that leaves by the bow and comes in by the bow, so that a ship turns as she rows. Hard: she gathers way to the end. */
function curve(l: Leg, u: number, out: { x: number; z: number }): void {
  const e = l.hard ? 0.6 * u + 0.4 * u * u : u * (1.5 - 0.5 * u * u), m = Math.hypot(l.x1 - l.x0, l.z1 - l.z0) * 0.9, a = 2 * e ** 3 - 3 * e ** 2 + 1, b = (e ** 3 - 2 * e ** 2 + e) * m, c = 1 - a, f = (e ** 3 - e ** 2) * m;
  out.x = a * l.x0 + b * Math.sin(l.h0) + c * l.x1 + f * Math.sin(l.h1); out.z = a * l.z0 + b * Math.cos(l.h0) + c * l.z1 + f * Math.cos(l.h1);
}
/** Where her bow points along a leg, in even steps. It follows her way, but no faster than a ship turns; where the curve doubles back she backs water; and she comes in as she is meant to lie. */
const STEPS = 32;
function bow(l: Leg): number[] {
  const out = [l.h0], a = { x: 0, z: 0 }, b = { x: 0, z: 0 }, most = (TURN * (l.to - l.from)) / STEPS;
  if (l.back) return out;
  for (let k = 1; k <= STEPS; k++) {
    curve(l, (k - 1) / STEPS, a); curve(l, k / STEPS, b);
    const was = out[k - 1]!, d = Math.hypot(b.x - a.x, b.z - a.z) > 0.004 ? turn(Math.atan2(b.x - a.x, b.z - a.z) - was) : 0;
    out.push(was + (Math.abs(d) > 2.1 ? 0 : Math.max(-most, Math.min(most, d))));
  }
  const left = turn(l.h1 - out[STEPS]!);
  return out.map((h, k) => h + left * ease((k / STEPS - 0.35) / 0.65));
}

export function seaFight(film: SeaFilm, winner: Side | -1): Fight {
  const last = film.hulls.length - 1, ends = bouts(last), lost = (s: Side, i: number): boolean => film.hulls[last]![s][i] === 0, isTaken = (s: Side, i: number): boolean => film.taken.some(([a, b]) => a === s && b === i);
  const drawn = ([0, 1] as const).map(s => film.ships[s].map((_, i) => i).sort((a, b) => Number(lost(s, b)) - Number(lost(s, a)) || film.hulls[last]![s][a]! - film.hulls[last]![s][b]! || a - b).slice(0, MOST).sort((a, b) => a - b));
  // Two or more ranks when a side has many, so that no line is longer than the window is high.
  const most = Math.max(...drawn.map(d => d.length), 1), perRank = most <= 5 ? 5 : most <= 8 ? 4 : 5, lane = most <= 2 ? 3.6 : 3.1, GAP = 7.6;
  const ships: { side: Side; kind: Kind; index: number; sinks?: number; strikes?: number }[] = [], legs: Leg[][] = [], blows: { t: number; to: number }[][] = [], spans: { t: number; end: number; /** Her men stay over there, and she beside them. */ keeps?: true }[][] = [];
  const start = (s: Side, k: number, n: number): [number, number] => { const rank = Math.floor(k / perRank), here = Math.min(perRank, n - rank * perRank); return [(s ? 1 : -1) * (GAP + rank * 3.9 + 0.5 * some(k, s)), (k % perRank - (here - 1) / 2) * lane + (rank % 2) * lane * 0.35 + 0.3 * (some(k, s + 7) - 0.5)]; };
  for (const s of [0, 1] as const) drawn[s]!.forEach((i, k) => {
    const [x, z] = start(s, k, drawn[s]!.length), h = s ? -Math.PI / 2 : Math.PI / 2;
    ships.push({ side: s, kind: kindOf(film.ships[s][i]!), index: i });
    // Both lines are in the window from the first moment, and row at each other.
    legs.push([{ from: 0, to: APPROACH_S, x0: x * 1.22, z0: z, h0: h, x1: x * 0.44, z1: z, h1: h }]);
    blows.push([]); spans.push([]);
  });
  const splashes: Splash[] = [], boardings: Boarding[] = [];
  const place = (n: number): { x: number; z: number; h: number } => { const l = legs[n]![legs[n]!.length - 1]!; return { x: l.x1, z: l.z1, h: l.h1 }; };
  const go = (n: number, from: number, to: number, x: number, z: number, h: number, how: { back?: true; hard?: true } = {}): void => { const p = place(n); legs[n]!.push({ from, to, x0: p.x, z0: p.z, h0: p.h, x1: x, z1: z, h1: h, ...how }); };
  const hullAt = (round: number, n: number): number => film.hulls[round]![ships[n]!.side][ships[n]!.index]!;
  const alive = new Set(ships.map((_, n) => n));

  ends.forEach((round, b) => {
    const before = b ? ends[b - 1]! : 0, t0 = APPROACH_S + b * BOUT_S, hit = t0 + BOUT_S * HIT, back = t0 + BOUT_S * BACK, t1 = t0 + BOUT_S;
    const live = [...alive], falls = new Map(live.map(n => [n, hullAt(before, n) - hullAt(round, n)])), dies = (n: number): boolean => hullAt(round, n) === 0;
    // Who is struck, the lost ones first, and by whom: the nearest of the other side that lives through it.
    const struck = live.filter(n => falls.get(n)! > 0).sort((x, y) => Number(dies(y)) - Number(dies(x)) || falls.get(y)! - falls.get(x)! || x - y), role = new Map<number, 'strikes' | 'struck'>(), pairs: { by: number; to: number }[] = [];
    const nearest = (n: number, of: readonly number[]): number | undefined => { const p = place(n), d = (m: number): number => { const q = place(m); return Math.hypot(q.x - p.x, q.z - p.z) + (dies(m) ? 6 : 0); }; return [...of].sort((x, y) => d(x) - d(y) || x - y)[0]; };
    const foes = (n: number): number[] => live.filter(m => ships[m]!.side !== ships[n]!.side);
    for (const n of struck) {
      if (role.has(n)) continue;
      const free = foes(n).filter(m => !role.has(m)), taken = dies(n) && isTaken(ships[n]!.side, ships[n]!.index), able = taken ? free.filter(m => ships[m]!.kind === 'span') : [], by = nearest(n, able.length ? able : free);
      if (by === undefined || Math.hypot(place(by).x - place(n).x, place(by).z - place(n).z) > FAR) continue;
      role.set(n, 'struck'); role.set(by, 'strikes'); pairs.push({ by, to: n });
    }
    // The others join in, two or three on one ship, and what is too many circles about.
    for (const n of live) {
      if (role.has(n)) continue;
      const open = foes(n).filter(m => role.get(m) !== 'strikes' && pairs.filter(p => p.to === m).length < 3), to = nearest(n, open);
      if (to === undefined) continue;
      const p = place(n), q = place(to), d = Math.hypot(q.x - p.x, q.z - p.z);
      if (d > JOIN) { // too far off for this bout: she rows nearer
        const h = Math.atan2(q.x - p.x, q.z - p.z), k = Math.min(3, d - 4) / d;
        role.set(n, 'strikes'); go(n, t0, t1, p.x + (q.x - p.x) * k, p.z + (q.z - p.z) * k, h);
        continue;
      }
      if (!role.has(to)) role.set(to, 'struck');
      role.set(n, 'strikes'); pairs.push({ by: n, to });
    }
    const slot = new Map<number, number>(), many = new Map<number, number>(); for (const p of pairs) many.set(p.to, (many.get(p.to) ?? 0) + 1);
    for (const n of live) if (role.get(n) === 'struck') {
      // She swings her side to those who come, bow up or down the window, so that they strike it square and every pair keeps to its lane.
      const p = place(n), up = Math.abs(p.h) < Math.PI / 2 - 0.01 ? true : Math.abs(p.h) > Math.PI / 2 + 0.01 ? false : some(n, 3) < 0.5, h = (up ? 0 : Math.PI) + (some(n, b) - 0.5) * 0.5;
      go(n, t0, hit, p.x * 0.7 + 0.3 * (some(n, b + 5) - 0.5), p.z, h);
    }
    for (const { by, to } of pairs) {
      const me = ships[by]!, he = ships[to]!, q = place(to), p = place(by), k = slot.get(to) ?? 0; slot.set(to, k + 1);
      // To the side of her that he comes from, square on. Two lie beside each other there, and a third goes round to the other.
      const n = many.get(to)!, cross = Math.cos(q.h) * (p.x - q.x) - Math.sin(q.h) * (p.z - q.z), hand = (cross >= 0 ? 1 : -1) * (k === 2 ? -1 : 1), along = (n > 1 && k < 2 ? (k ? -0.27 : 0.27) : 0.1 * (some(by, to) - 0.5)) * LONG[he.kind];
      const out = [Math.cos(q.h) * hand, -Math.sin(q.h) * hand] as const, fore = [Math.sin(q.h), Math.cos(q.h)] as const, square = Math.atan2(-out[0], -out[1]), away = HALF[he.kind] + LONG[me.kind] / 2;
      const at = (gap: number, slide = 0): [number, number] => [q.x + out[0] * gap + fore[0] * (along + slide), q.z + out[1] * gap + fore[1] * (along + slide)];
      const hurts = falls.get(to)! > 0, takes = me.kind === 'span' && dies(to) && isTaken(he.side, he.index), late = k * 0.12 + 0.26 * some(by, b + 17);
      if (me.kind === 'span') {
        // The bridge falls on her deck, so she stops a little short of the hull.
        const [x, z] = at(away + 0.18); go(by, t0, hit - 0.12 + late, x, z, square);
        spans[by]!.push({ t: hit - 0.12 + late, end: takes ? back + 0.5 : back + 0.12, ...(takes && { keeps: true as const }) }); boardings.push({ from: by, to, t: hit + 0.1 + late, end: takes ? Infinity : back });
        if (!takes) { const [u, w] = at(away + 1.1); go(by, back + 0.15, t1, u, w, square, { back: true }); }
      } else if (me.kind === 'sunbeak') {
        const [x, z] = at(away - 0.24); go(by, t0, hit + late, x, z, square, { hard: true });
        if (hurts) splashes.push({ t: hit + late, x: q.x + out[0] * HALF[he.kind], z: q.z + out[1] * HALF[he.kind], size: 1.25, wood: true, heading: square });
        const [u, w] = at(away + 1.5); go(by, back, t1, u, w, square, { back: true });
      } else {
        // Past her bow or stern, close by, and out on the far side.
        const [x, z] = at(HALF[he.kind] + HALF.fin + 0.25, -0.2 * LONG[he.kind]), run = q.h + (some(by, b + 3) < 0.5 ? 0 : Math.PI);
        go(by, t0, hit + late, x, z, run, { hard: true });
        if (hurts) splashes.push({ t: hit + late, x: q.x + out[0] * HALF[he.kind], z: q.z + out[1] * HALF[he.kind], size: 0.7, wood: true, heading: square });
        go(by, hit + late, t1, x + Math.sin(run) * 2.3 + out[0] * 1.7, z + Math.cos(run) * 2.3 + out[1] * 1.7, run + hand * 0.9 * (Math.cos(run - q.h) > 0 ? 1 : -1), { hard: true });
      }
      if (hurts) blows[to]!.push({ t: hit + (me.kind === 'span' ? 0.1 : late), to: hullAt(round, to) });
    }
    for (const n of live) {
      const left = hullAt(round, n);
      if (falls.get(n)! > 0 && !blows[n]!.some(x => x.t >= t0)) blows[n]!.push({ t: hit + 0.12, to: left }); // he struck, and was struck by somebody all the same
      if (left > 0) continue;
      alive.delete(n);
      const p = place(n), s = ships[n]!;
      if (isTaken(s.side, s.index)) s.strikes = hit + 0.45;
      else { s.sinks = hit + 0.3 + 0.35 * some(n, b + 11); legs[n] = legs[n]!.filter(l => l.from < s.sinks!); const q = place(n); splashes.push({ t: s.sinks + SINK_S * 0.55, x: q.x, z: q.z, size: 1.5, wood: false, heading: p.h }); }
    }
  });

  // The end: the beaten who are left turn about and row off, and the winners let them go. After a draw both draw back.
  const end = APPROACH_S + ends.length * BOUT_S, length = end + END_S;
  for (const n of alive) {
    const p = place(n), s = ships[n]!.side, home = s ? 1 : -1, runs = winner === -1 || winner !== s;
    for (const x of spans[n]!) if (runs) x.end = Math.min(x.end, end);
    if (runs) { const far = winner === -1 ? 4.5 : 10; go(n, end, length, p.x + home * far, p.z * 1.25, home * Math.PI / 2, { hard: true }); go(n, length, length + REST_S, p.x + home * far * 2, p.z * 1.25, home * Math.PI / 2); }
    else if (!spans[n]!.some(x => x.keeps)) go(n, end, length, p.x - home * 1.1, p.z * 0.97, p.h + turn(-home * Math.PI / 2 - p.h) * 0.5);
  }

  const hullOf = (n: number, t: number): number => { let h = hullAt(0, n); for (const x of blows[n]!) if (t >= x.t) h = Math.min(h, x.to); return h; };
  const rank = Math.ceil(most / perRank);
  const bows = legs.map(all => all.map(bow));
  return {
    ships, length, splashes: splashes.sort((a, b) => a.t - b.t), boardings, half: [8.4 + (rank - 1) * 2.2, Math.max(5.2, ((Math.min(most, perRank) - 1) / 2) * lane + 2.6)],
    at: (n, t, out) => {
      const all = legs[n]!, s = ships[n]!; let i = 0;
      for (let j = 0; j < all.length; j++) if (all[j]!.from <= t) i = j;
      const l = all[i]!, u = clamp((t - l.from) / (l.to - l.from)), dx = l.x1 - l.x0, dz = l.z1 - l.z0, d = Math.hypot(dx, dz), still = t >= l.to;
      if (l.back) { const e = ease(u); out.x = l.x0 + dx * e; out.z = l.z0 + dz * e; out.heading = l.h0; out.speed = still ? 0 : -0.7; }
      else {
        curve(l, u, out);
        const at = u * STEPS, k = Math.min(STEPS - 1, Math.floor(at)), h = bows[n]![i]!;
        out.heading = h[k]! + (h[k + 1]! - h[k]!) * (at - k);
        const e = l.hard ? u : 0.5;
        out.speed = still ? 0.12 : clamp((d / (l.to - l.from)) * (l.hard ? 0.5 + 0.6 * e : 1.25 - 0.8 * e) * 0.3);
      }
      out.hull = hullOf(n, t); out.lean = some(n, 21) < 0.5 ? -1 : 1;
      out.jolt = 0; for (const x of blows[n]!) if (t >= x.t) out.jolt = Math.max(out.jolt, Math.exp(-(t - x.t) * 3.2));
      out.sink = s.sinks !== undefined ? clamp((t - s.sinks) / SINK_S) : 0;
      out.strike = s.strikes !== undefined ? ease((t - s.strikes) / 0.7) : 0;
      if (s.strikes !== undefined) out.hull = Math.max(30, out.hull); // she floats: they mean to keep her
      if (out.sink > 0 || out.strike > 0) out.speed = 0;
      out.bridge = 0; out.away = false;
      for (const x of spans[n]!) { out.bridge = Math.max(out.bridge, Math.min(ease((t - x.t) / 0.28) ** 2, 1 - ease((t - x.end) / 0.3))); if (t > x.t + 0.55 && (x.keeps || t < x.end)) out.away = true; }
      return out;
    },
    hulls: (side, t) => film.hulls[0]![side].map((h0, i) => { const n = ships.findIndex(x => x.side === side && x.index === i); if (n >= 0) return hullOf(n, t); let k = 0; while (k < ends.length && t >= APPROACH_S + (k + HIT) * BOUT_S) k++; return k ? film.hulls[ends[k - 1]!]![side][i]! : h0; }),
  };
}

/** Where on the map the film is shown: its middle, how far it is turned (radians, x toward z), and km for each metre of the figures. */
export interface Ground { readonly x: number; readonly z: number; readonly turn: number; readonly scale: number }
/** From the film's own water to the map: km. */
export const onMap = (g: Ground, x: number, z: number): [number, number] => { const c = Math.cos(g.turn) * g.scale, s = Math.sin(g.turn) * g.scale; return [g.x + x * c - z * s, g.z + x * s + z * c]; };
/**
 * The place near the battle with the most water under the ships. Side 0 comes from where it sailed from, and the lines stay
 * more or less across the window, because it is wide and low. `reach`: how far from the battle the middle may be, km.
 */
export function berth(at: readonly [number, number], from: readonly [number, number], half: Fight['half'], scale: number, wet: (x: number, z: number) => boolean, reach = 24): Ground {
  const base = at[0] >= from[0] ? 0 : Math.PI;
  let best: Ground = { x: at[0], z: at[1], turn: base, scale }, most = -Infinity;
  for (let r = 0; r <= reach; r += 6) for (let k = 0; k < (r ? 12 : 1); k++) for (const lean of [0, 0.3, -0.3, 0.6, -0.6]) {
    const x = at[0] + r * Math.cos((k * Math.PI) / 6), z = at[1] + r * Math.sin((k * Math.PI) / 6), turn = base + lean, c = Math.cos(turn), s = Math.sin(turn);
    let n = 0;
    for (let i = -3; i <= 3; i++) for (let j = -2; j <= 2; j++) { const u = (i / 3) * half[0] * 0.75 * scale, v = (j / 2) * half[1] * 0.8 * scale; if (wet(x + u * c - v * s, z + u * s + v * c)) n++; }
    const score = n / 35 - r * 0.006 - Math.abs(lean) * 0.05;
    if (score > most + 1e-9) { most = score; best = { x, z, turn, scale }; }
  }
  return best;
}
