// The film of a sea battle (#319), without 3D: it has to tell exactly what the engine says happened, by the end of it, and
// nothing in it may jump. The battles are the engine's own.
import { describe, expect, it } from 'vitest';
import { clash } from '../../campaign/seabattle';
import type { SeaFilm } from '../../shared/campaign';
import { berth, bouts, MOST, seaFight, SINK_S, type Fight, type Now, type Side } from './sea-film';

const fleet = (t: string, n: number, hull = 100) => Array.from({ length: n }, (_, i) => ({ id: i + 1, t, name: `${t} ${i}`, hull }));
const blank = (): Now => ({ x: 0, z: 0, heading: 0, speed: 0, hull: 0, sink: 0, strike: 0, bridge: 0, away: false, jolt: 0, lean: 1 });
const battles: { film: SeaFilm; winner: Side | -1; name: string }[] = [];
for (const [a, n, b, m] of [['span', 4, 'sunbeak', 3], ['fin', 6, 'span', 3], ['sunbeak', 5, 'fin', 5], ['span', 1, 'span', 1], ['span', 9, 'sunbeak', 11], ['fin', 1, 'sunbeak', 4]] as const) for (let seed = 1; seed <= 12; seed++) { const c = clash({ ships: fleet(a, n) }, { ships: fleet(b, m) }, seed * 7919); battles.push({ film: c.film, winner: c.winner, name: `${n} ${a} against ${m} ${b}, ${seed}` }); }
const at = (f: Fight, n: number, t: number): Now => f.at(n, t, blank());

describe('what the film tells', () => {
  it('ends with the hulls the engine left, each ship sunk or taken as it says, and nobody else', () => {
    for (const { film, winner, name } of battles) {
      const f = seaFight(film, winner), last = film.hulls[film.hulls.length - 1]!;
      expect(f.ships.length, name).toBe(film.ships[0].length + film.ships[1].length);
      for (const s of [0, 1] as const) expect(f.hulls(s, f.length), name).toEqual(last[s]);
      f.ships.forEach((x, n) => {
        const lost = last[x.side][x.index] === 0, taken = film.taken.some(([a, b]) => a === x.side && b === x.index), end = at(f, n, f.length);
        expect([x.sinks !== undefined, x.strikes !== undefined], name).toEqual([lost && !taken, taken]);
        if (x.sinks !== undefined) { expect(x.sinks + SINK_S, name).toBeLessThanOrEqual(f.length + 0.4); expect(end.sink, name).toBeGreaterThan(0.8); } else expect(end.sink).toBe(0);
        expect(end.strike, name).toBe(taken ? 1 : 0);
      });
    }
  });
  it('never mends a hull, and shows no loss before the first blow', () => {
    for (const { film, winner } of battles) {
      const f = seaFight(film, winner);
      for (const s of [0, 1] as const) { let was = f.hulls(s, 0); expect(was).toEqual(film.hulls[0]![s]); for (let t = 0; t <= f.length; t += 0.1) { const now = f.hulls(s, t); now.forEach((h, i) => expect(h).toBeLessThanOrEqual(was[i]!)); was = now; } }
    }
  });
  it('is over in about ten seconds, however long the battle was', () => { for (const { film, winner } of battles) expect(seaFight(film, winner).length).toBeLessThan(11.5); expect(bouts(20)).toEqual([1, 7, 14, 20]); expect(bouts(1)).toEqual([1]); expect(bouts(0)).toEqual([]); });
  it('boards only from Span Galleys, and only a ship that is taken keeps their men', () => {
    let kept = 0;
    for (const { film, winner } of battles) { const f = seaFight(film, winner); for (const b of f.boardings) { expect(f.ships[b.from]!.kind).toBe('span'); expect(f.ships[b.to]!.side).not.toBe(f.ships[b.from]!.side); if (b.end === Infinity) { kept++; expect(f.ships[b.to]!.strikes).toBeDefined(); } } }
    expect(kept).toBeGreaterThan(0);
  });
  it('lets the beaten row off, and the winners stay', () => {
    for (const { film, winner } of battles) if (winner !== -1) { const f = seaFight(film, winner); f.ships.forEach((x, n) => { if (x.sinks !== undefined || x.strikes !== undefined) return; const from = Math.abs(at(f, n, f.length - 2.1).x - at(f, n, f.length).x); if (x.side === winner) expect(from).toBeLessThan(5); else expect(from).toBeGreaterThan(5); }); }
  });
});

describe('how the ships move', () => {
  it('nothing jumps, and no bow spins', () => {
    let step = 0, spin = 0;
    for (const { film, winner } of battles) { const f = seaFight(film, winner); f.ships.forEach((x, n) => { let was = at(f, n, 0); for (let t = 0.05; t <= f.length; t += 0.05) { const now = at(f, n, t); if (now.sink > 0.4) break; step = Math.max(step, Math.hypot(now.x - was.x, now.z - was.z)); let d = Math.abs(now.heading - was.heading) % (2 * Math.PI); if (d > Math.PI) d = 2 * Math.PI - d; spin = Math.max(spin, d); was = now; } }); }
    expect(step).toBeLessThan(1); // metres of the figures in a twentieth of a second: a ship is about 3 long
    expect(spin).toBeLessThan(0.75);
  });
  it('is the same film each time it is asked for', () => { const { film, winner } = battles[3]!; const a = seaFight(film, winner), b = seaFight(film, winner); for (const t of [5, 1, 9.3, 3.3]) a.ships.forEach((_, n) => expect(at(a, n, t)).toEqual(at(b, n, t))); });
  it('draws no more than fits, those first to whom something happens, and still counts all', () => {
    const c = clash({ ships: fleet('span', 20) }, { ships: fleet('span', 16) }, 11), f = seaFight(c.film, c.winner), last = c.film.hulls[c.film.hulls.length - 1]!;
    for (const s of [0, 1] as const) { const drawn = f.ships.filter(x => x.side === s); expect(drawn).toHaveLength(MOST); const lost = last[s].filter(h => h === 0).length; expect(drawn.filter(x => last[s][x.index] === 0)).toHaveLength(Math.min(MOST, lost)); expect(f.hulls(s, f.length)).toEqual(last[s]); }
  });
});

describe('where it is shown', () => {
  it('beside a coast it moves out over the water, and side 0 comes from where it sailed from', () => {
    const wet = (x: number): boolean => x < 0, g = berth([-6, 0], [-60, 0], [8.4, 5.2], 4, wet);
    expect(g.x).toBeLessThan(-15);
    expect(Math.abs(g.turn)).toBeLessThan(Math.PI / 2);
    expect(Math.abs(berth([-6, 0], [60, 0], [8.4, 5.2], 4, wet).turn)).toBeGreaterThan(Math.PI / 2);
    expect(berth([0, 0], [-1, 0], [8.4, 5.2], 4, () => true)).toMatchObject({ x: 0, z: 0, turn: 0 });
  });
});
