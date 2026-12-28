// The second part of the naval battle (#379): boarding, arrows and machines, tired rowers, and squadrons that flee.
import { describe, expect, it } from 'vitest';
import { reaches } from '../../src/naval/boarding';
import type { Ship } from '../../src/naval/battle';
import { ARROWS, BOLT, CRAFT, DT, FIRE, fit, HABIT, hauls, holders, NAVIES, replay, SEA, SeaBattle, type How, type Navy, type SeaEvent, type SeaSetup, type Wind } from '../../src/naval';

const CALM: Wind = { to: 0, force: 0 }, six = (n: Navy): Navy[] => Array<Navy>(6).fill(n);
/** One ship a side: the first rows north at the origin, the other lies across its way. The rest are off the map's count. */
function meet(a: Navy, b: Navy, how: How, seed = 1, z = 60): SeaBattle {
  const g = new SeaBattle({ seed, fleets: [[a], [b]], wind: CALM });
  for (const s of g.ships) if (s.id % 3) { s.hull = 0; s.sink = 1; s.x = 5000 + 100 * s.id; }
  Object.assign(g.ships[0]!, { x: 0, z: 0, heading: 0, speed: 3 }); Object.assign(g.ships[3]!, { x: 0, z, heading: Math.PI / 2, speed: 0 });
  expect(g.order({ kind: 'course', squad: 0, points: [], target: 1, how })).toBeNull();
  return g;
}
const run = (g: SeaBattle, seconds: number, until: (e: SeaEvent) => boolean = () => false): SeaEvent[] => { const out: SeaEvent[] = []; for (let i = 0; i < seconds / DT; i++) { g.step(); const e = g.events(); out.push(...e); if (e.some(until)) break; } return out; };
const kinds = (e: readonly SeaEvent[]): string[] => e.map(x => x.kind);

describe('boarding', () => {
  it('is what a navy does by habit, and the order can say otherwise', () => {
    const g = meet('span', 'sunbeak', 'ram'), q = g.squads[0]!; expect(q.how).toBe('ram');
    g.order({ kind: 'course', squad: 0, points: [], target: 1 }); expect(q.how).toBe(HABIT.span); expect(HABIT.span).toBe('board'); expect(HABIT.sunbeak).toBe('ram');
  });
  it('holds the two together, and ends with a prize or with the attackers thrown off', () => {
    const ends = { taken: 0, thrown: 0 };
    for (let seed = 1; seed <= 12; seed++) {
      const g = meet('span', 'sunbeak', 'board', seed), [a, x] = [g.ships[0]!, g.ships[3]!], e = run(g, 60, y => y.kind === 'boards');
      expect(e.find(y => y.kind === 'boards')).toMatchObject({ by: 0, ship: 3 }); expect(kinds(e)).not.toContain('ram'); expect(x.hull).toBeGreaterThan(90);
      expect([a.grip, holders(g, x).map(s => s.id)]).toEqual([3, [0]]);
      const at = [x.x, x.z]; run(g, 5); expect(Math.hypot(x.x - at[0]!, x.z - at[1]!)).toBeLessThan(4);
      for (const y of kinds(run(g, 240, z => z.kind === 'taken' || z.kind === 'thrown'))) if (y === 'taken' || y === 'thrown') ends[y]++;
      expect(a.grip).toBeNull(); if (x.taken !== null) { expect([x.taken, x.men, fit(x)]).toEqual([0, 0, false]); expect(x.hull).toBeGreaterThan(0); }
    }
    // A Sunbeak stands high: one Span Galley alone is thrown off (Eric, Dec 28: stronger at the same price). Two take her.
    expect(ends.taken + ends.thrown).toBe(12); expect(ends.thrown).toBeGreaterThan(8);
  });
  it('two Span Galleys together take a Sunbeak', () => {
    let taken = 0;
    for (let seed = 1; seed <= 12; seed++) {
      const g = new SeaBattle({ seed, fleets: [['span'], ['sunbeak']], sizes: [[2], [1]], wind: CALM }), x = g.ships[2]!;
      Object.assign(g.ships[0]!, { x: -8, z: -50, heading: 0, speed: 3 }); Object.assign(g.ships[1]!, { x: 8, z: -50, heading: 0, speed: 3 }); Object.assign(x, { x: 0, z: 0, heading: Math.PI / 2, speed: 0 });
      g.order({ kind: 'course', squad: 0, points: [], target: 1 }); run(g, 240, e => e.kind === 'taken'); if (x.taken === 0) taken++;
    }
    expect(taken).toBeGreaterThan(8);
  });
  it('takes about half a minute to a minute where the sides are equal', () => {
    const lens: number[] = [];
    for (let seed = 1; seed <= 15; seed++) { const g = meet('sunbeak', 'sunbeak', 'board', seed, 40); run(g, 60, y => y.kind === 'boards'); const t = g.tick; expect(g.ships[0]!.grip).toBe(3); run(g, 300, y => y.kind === 'taken' || y.kind === 'thrown'); lens.push((g.tick - t) * DT); }
    lens.sort((p, q) => p - q); expect(lens[7]).toBeGreaterThan(25); expect(lens[7]).toBeLessThan(75);
  });
  it('ends when the marines are called back: they need a moment, the enemy strikes at them meanwhile, and then the ship is free', () => {
    for (const n of ['span', 'sunbeak'] as const) {
      const g = meet(n, 'sunbeak', 'board', 1, 45), a = g.ships[0]!; expect(g.order({ kind: 'recall', squad: 0 })).toBe('Nobody of this squadron is on another deck.');
      run(g, 60, e => e.kind === 'boards'); a.men = g.ships[3]!.men = 40; run(g, 8); expect(a.grip).toBe(3); expect(g.order({ kind: 'recall', squad: 0 })).toBeNull();
      const men = g.ships[3]!.men, from = g.tick; expect([a.grip, a.leaves > 0, g.squads[0]!.target]).toEqual([3, true, null]);
      const e = run(g, 10, y => y.kind === 'recalled'); expect(e.find(y => y.kind === 'recalled')).toMatchObject({ kind: 'recalled', by: 0, ship: 3 }); expect((g.tick - from) * DT).toBeGreaterThan(2); expect((g.tick - from) * DT).toBeLessThan(3);
      expect([a.grip, g.ships[3]!.men, g.ships[3]!.taken]).toEqual([null, men, null]); run(g, 20); expect(a.grip).toBeNull(); expect(Math.hypot(a.x - g.ships[3]!.x, a.z - g.ships[3]!.z)).toBeGreaterThan(12);
    }
  });
  it('with hooks draws the ships together until they lie side by side', () => {
    for (const at of [0.3, 1.2, 2, -0.7]) {
      const g = meet('sunbeak', 'sunbeak', 'board', 2, 40), [a, x] = [g.ships[0]!, g.ships[3]!]; x.heading = at; run(g, 60, y => y.kind === 'boards'); a.men = x.men = 40; run(g, 14);
      const [n, c] = [Math.sin(x.heading), Math.cos(x.heading)], dx = a.x - x.x, dz = a.z - x.z; expect(a.grip, `${at}`).toBe(3);
      expect(Math.abs(Math.sin(a.heading - x.heading)), `${at} side by side`).toBeLessThan(0.05); expect(Math.abs(dx * c - dz * n), `${at} apart`).toBeLessThan(2 * CRAFT.sunbeak.beam + 0.8); expect(Math.abs(dx * c - dz * n)).toBeGreaterThan(2 * CRAFT.sunbeak.beam - 0.3);
    }
  });
  it('with hooks sends nobody over before the two lie side by side, and moves the lighter ship more', () => {
    for (const [a, b] of [['sunbeak', 'fin'], ['fin', 'sunbeak'], ['sunbeak', 'span'], ['fin', 'fin']] as const) for (const at of [0.1, 1.57, 3, 4.4]) {
      const g = meet(a, b, 'board', 3, 40), [s, x] = [g.ships[0]!, g.ships[3]!], name = `${a} ${b} ${at}`; x.heading = at;
      expect(kinds(run(g, 60, y => y.kind === 'hooks')), name).toContain('hooks'); s.cut = 0; expect([hauls(s), s.held], name).toEqual([true, 0]);
      const men = [s.men, x.men], from = [s.x, s.z, x.x, x.z], t = g.tick;
      while (hauls(s) && (g.tick - t) * DT < 30) { g.step(); expect([s.men, x.men], name).toEqual(men); }
      expect(kinds(g.events()), name).toContain('boards'); expect((g.tick - t) * DT, name).toBeLessThan(14); expect(Math.abs(Math.sin(s.heading - x.heading)), `${name} side by side`).toBeLessThan(0.13);
      const [n, c] = [Math.sin(x.heading), Math.cos(x.heading)]; expect(Math.abs((s.x - x.x) * c - (s.z - x.z) * n), `${name} no water between`).toBeLessThan(CRAFT[a].beam + CRAFT[b].beam + 1.2);
      expect(Math.abs((s.x - x.x) * n + (s.z - x.z) * c), `${name} beside her`).toBeLessThan((CRAFT[a].length + CRAFT[b].length) * 0.18);
      const way = [Math.hypot(s.x - from[0]!, s.z - from[1]!), Math.hypot(x.x - from[2]!, x.z - from[3]!)]; if (a !== b) expect(way[0]! < way[1]!, `${name} ${way}`).toBe(CRAFT[a].length > CRAFT[b].length);
    }
  });
  it('with hooks is cut off about one time in four, and one in two by a Fin Boat. Nobody cuts a bridge', () => {
    for (const [a, b, share] of [['sunbeak', 'span', 0.25], ['fin', 'sunbeak', 0.25], ['sunbeak', 'fin', 0.5], ['span', 'fin', 0]] as const) {
      let cuts = 0; const all = 160;
      for (let seed = 1; seed <= all; seed++) {
        const g = meet(a, b, 'board', seed, 30), s = g.ships[0]!, e = run(g, 60, y => y.kind === 'boards' || y.kind === 'cut'), end = e.find(y => y.kind === 'boards' || y.kind === 'cut');
        expect(end, `${a} ${b} ${seed}`).toBeDefined(); if (end!.kind !== 'cut') continue;
        cuts++; expect(kinds(e)).toContain('hooks'); expect([s.grip, s.hooked, s.cut]).toEqual([null, 0, 0]); if (cuts === 1) { const d = Math.hypot(s.x - g.ships[3]!.x, s.z - g.ships[3]!.z); run(g, 6); expect(Math.hypot(s.x - g.ships[3]!.x, s.z - g.ships[3]!.z)).toBeGreaterThan(d); }
      }
      expect(cuts / all, `${a} on ${b}`).toBeGreaterThanOrEqual(share * 0.65); expect(cuts / all, `${a} on ${b}`).toBeLessThanOrEqual(share * 1.35);
    }
  });
  it('with hooks needs a free side: a second ship does not throw where another lies already', () => {
    const g = new SeaBattle({ seed: 2, fleets: [['sunbeak', 'sunbeak'], ['sunbeak']], sizes: [[1, 1], [1]], wind: CALM }), [a, b, x] = g.ships as [Ship, Ship, Ship]; Object.assign(x, { x: 0, z: 0, heading: 0, speed: 0 }); a.grip = 2; a.held = 5; a.men = x.men = 90;
    for (const [side, may] of [[-1, false], [1, true]] as const) { Object.assign(a, { x: -6.35, z: 0, heading: 0 }); Object.assign(b, { x: side * 14, z: 0, heading: 0, speed: 0 }); g.order({ kind: 'course', squad: 1, points: [], target: 2, how: 'board' }); if (!may) { b.x = -11; b.z = 14; } expect(reaches(g, b, x, 3), `${side}`).toBe(may); }
  });
  it('is broken off by a new order, and the ship is free again', () => {
    const g = meet('span', 'sunbeak', 'board'); run(g, 60, e => e.kind === 'boards'); run(g, 3); const men = g.ships[3]!.men;
    // The same order again changes nothing.
    g.order({ kind: 'course', squad: 0, points: [], target: 1, how: 'board' }); expect(g.ships[0]!.grip).toBe(3);
    g.order({ kind: 'course', squad: 0, points: [[-200, 0]] }); run(g, 3); expect(g.ships[0]!.grip).toBeNull();
    expect(kinds(run(g, 20)).filter(k => k === 'taken' || k === 'boards')).toEqual([]); expect(g.ships[3]!.men).toBeGreaterThan(men - 3);
  });
  it('never has a crew fight on two decks: whoever is boarded calls its marines home, and they are home before the first enemy is over', () => {
    for (const n of NAVIES) {
      const g = new SeaBattle({ seed: 2, fleets: [['sunbeak', 'sunbeak'], [n]], wind: CALM }), [y, z, x] = [g.ships[0]!, g.ships[3]!, g.ships[6]!]; // n boards y, and z comes to help
      for (const s of g.ships) if (s.id % 3) { s.hull = 0; s.sink = 1; s.x = 5000 + 100 * s.id; }
      Object.assign(x, { x: 0, z: 0, heading: 0, speed: 3 }); Object.assign(y, { x: 0, z: 45, heading: Math.PI / 2, speed: 0 }); const e = n === 'span' ? 1 : -1; Object.assign(z, { x: 60 * e, z: 0, heading: -Math.PI / 2 * e, speed: 0 }); // from the side where nobody lies
      g.order({ kind: 'course', squad: 2, points: [], target: 0, how: 'board' }); run(g, 60, e => e.kind === 'boards'); y.men = x.men = 40; run(g, 6); expect(x.grip, n).toBe(0);
      g.order({ kind: 'course', squad: 1, points: [], target: 2, how: 'board' }); expect(run(g, 60, e => e.kind === 'hooks').at(-1), n).toMatchObject({ by: 3, ship: 6 }); z.cut = 0;
      expect(x.leaves, n).toBeGreaterThan(0); expect(g.order({ kind: 'course', squad: 2, points: [], target: 0, how: 'board' })).toBeNull(); expect(x.leaves, `${n} is not kept there by an order`).toBeGreaterThan(0);
      const men = x.men; run(g, 3); expect([x.grip, holders(g, x).map(s => s.id)], n).toEqual([null, [3]]); expect(x.men, `${n} is home in time`).toBeGreaterThan(men - 3); expect(z.men).toBe(CRAFT.sunbeak.men);
      expect(kinds(run(g, 20, e => e.kind === 'boards')), n).toContain('boards'); run(g, 14); expect(z.men, `${n} strikes back`).toBeLessThan(CRAFT.sunbeak.men);
    }
  });
  it('of two who both want to board only one goes over, and the other fights on its own deck', () => {
    const over = [0, 0];
    for (let seed = 1; seed <= 20; seed++) {
      const g = meet('sunbeak', 'sunbeak', 'board', seed, 40), [a, x] = [g.ships[0]!, g.ships[3]!]; g.order({ kind: 'course', squad: 1, points: [], target: 0, how: 'board' });
      run(g, 60, e => e.kind === 'boards'); over[a.grip === null ? 1 : 0]!++;
      for (let i = 0; i < 40 / DT; i++) { g.step(); expect(a.grip !== null && x.grip !== null).toBe(false); }
    }
    expect(Math.min(...over)).toBeGreaterThan(3);
  });
  it('is over at once when a handful is left against a whole crew: they give up', () => {
    for (const [mine, theirs, gives] of [[18, 2, true], [18, 3, true], [18, 8, false]] as const) {
      const g = meet('span', 'sunbeak', 'board', 1, 45), [a, x] = [g.ships[0]!, g.ships[3]!]; run(g, 60, y => y.kind === 'boards'); a.men = mine; x.men = theirs;
      const from = g.tick, e = run(g, 6), t = e.find(y => y.kind === 'taken'); expect(!!t, `${theirs}`).toBe(gives); if (gives) { expect(t).toMatchObject({ by: 0, ship: 3, gave: theirs }); expect((t!.tick - from) * DT).toBeLessThan(4.2); expect([x.men, x.taken, a.men]).toEqual([0, 0, mine]); }
    }
  });
  it('leaves the held ship open to a ram', () => {
    const g = new SeaBattle({ seed: 2, fleets: [['span', 'sunbeak'], ['sunbeak']], wind: CALM });
    for (const s of g.ships) if (s.id % 3) { s.hull = 0; s.sink = 1; s.x = 5000 + 100 * s.id; }
    Object.assign(g.ships[0]!, { x: 0, z: 0, heading: 0, speed: 3 }); Object.assign(g.ships[6]!, { x: 0, z: 40, heading: Math.PI / 2, speed: 0, hull: 40 }); Object.assign(g.ships[3]!, { x: 0, z: 170, heading: Math.PI, speed: 5 });
    g.order({ kind: 'course', squad: 0, points: [], target: 2 }); g.order({ kind: 'course', squad: 1, points: [], target: 2, how: 'ram' });
    const e = run(g, 60, y => y.kind === 'sinks'); expect(kinds(e)).toContain('boards'); expect(e.find(y => y.kind === 'ram')).toMatchObject({ by: 3, ship: 6 });
    run(g, 1); expect(g.ships[0]!.grip).toBeNull(); expect(g.ships[0]!.taken).toBeNull();
  });
  it('is foretold with the marines of both sides', () => {
    const g = meet('span', 'fin', 'board'), s = g.foretell(0, [], 1, 'board').strike!; expect(s.part).toBe('board'); expect(s.men).toEqual([CRAFT.span.men, CRAFT.fin.men]);
    expect(g.foretell(0, [], 1, 'ram').strike!.part).toBe('side');
  });
});

describe('arrows and machines', () => {
  const lie = (a: Navy, d: number): SeaEvent[] => { const g = meet(a, 'span', 'ram', 3, d); g.order({ kind: 'halt', squad: 0 }); g.ships[0]!.speed = 0; return run(g, 45); };
  it('fly by themselves, at close range from every ship and from afar from the largest', () => {
    for (const n of NAVIES) { expect(kinds(lie(n, ARROWS.range - 15)), n).toContain('arrows'); expect(kinds(lie(n, BOLT.range + 40)), n).toEqual([]); expect(kinds(lie(n, BOLT.range - 30)).includes('bolt'), n).toBe(n === BOLT.navy); }
  });
  it('cost marines, half or so of a crew that lies still before a Sunbeak for two minutes, and sink nobody', () => {
    let lost = 0;
    for (let seed = 1; seed <= 12; seed++) {
      const g = meet('sunbeak', 'span', 'ram', seed, 50), x = g.ships[3]!; g.order({ kind: 'halt', squad: 0 }); g.ships[0]!.speed = 0; let fell = 0;
      for (const e of run(g, 120)) if ((e.kind === 'arrows' || e.kind === 'bolt') && e.ship === 3) fell += e.fell;
      expect(CRAFT.span.men - x.men).toBe(fell); expect(x.hull).toBeGreaterThan(50); lost += fell / 12;
    }
    expect(lost).toBeGreaterThan(3); expect(lost).toBeLessThan(CRAFT.span.men * 0.65);
  });
});

describe('fire', () => {
  const burning = (fire: number): SeaBattle => { const g = meet('sunbeak', 'span', 'ram', 3, 300); g.order({ kind: 'halt', squad: 0 }); g.ships[0]!.speed = 0; g.ships[3]!.fire = fire; return g; };
  it('is put out by a crew that has its hands free, at the cost of some hull', () => {
    const g = burning(0.3), x = g.ships[3]!, e = run(g, 40, y => y.kind === 'out'); expect(kinds(e)).toContain('out'); expect(x.fire).toBe(0); expect(x.hull).toBeGreaterThan(90); expect(x.hull).toBeLessThan(100);
  });
  it('burns a ship away once it has gone too far', () => {
    const g = burning(FIRE.lost + 0.01), e = run(g, 200, y => y.kind === 'sinks'); expect(e.at(-1)).toMatchObject({ kind: 'sinks', ship: 3 }); expect(g.ships[3]!.men).toBeLessThan(CRAFT.span.men); run(g, 12); expect(g.ships[3]!.fire).toBe(0);
  });
  it('grows while they fight on her deck, and can go over to the ship that holds her', () => {
    let leapt = 0;
    for (let seed = 1; seed <= 20; seed++) { const g = meet('span', 'sunbeak', 'board', seed), [a, x] = [g.ships[0]!, g.ships[3]!]; run(g, 60, y => y.kind === 'boards'); x.fire = 0.4; a.men = x.men = 60; run(g, 12); expect(x.fire).toBeGreaterThan(0.6); if (a.fire > 0) leapt++; }
    expect(leapt).toBeGreaterThan(0); expect(leapt).toBeLessThan(12);
  });
});

describe('the rowers', () => {
  const chase = (fresh: number): SeaBattle => { const g = new SeaBattle({ seed: 1, fleets: [['fin'], ['span']], wind: CALM }); for (const s of g.ships.slice(0, 3)) s.fresh = fresh; g.order({ kind: 'course', squad: 0, points: [], target: 1 }); return g; };
  it('tire in a chase and rest when they wait', () => {
    const g = chase(1), s = g.ships[0]!; run(g, 30); const tired = s.fresh; expect(tired).toBeLessThan(0.95);
    g.order({ kind: 'halt', squad: 0 }); run(g, 30); expect(s.fresh).toBeGreaterThan(tired);
  });
  it('are slower without breath', () => {
    const far = (fresh: number): number => { const g = chase(fresh), z = g.ships[0]!.z; run(g, 25); return Math.abs(g.ships[0]!.z - z); };
    expect(far(0)).toBeLessThan(far(1) * 0.85); expect(far(0)).toBeGreaterThan(far(1) * 0.4);
  });
});

describe('a beaten squadron', () => {
  it('flees with its last ship to its own edge, takes no orders and is gone there', () => {
    const g = new SeaBattle({ seed: 1, fleets: [['fin', 'fin'], ['span']], wind: CALM }), s = g.ships[0]!; g.ships[1]!.hull = g.ships[2]!.hull = 0; s.hull = 30;
    expect(kinds(run(g, 1))).toContain('flees'); expect(g.order({ kind: 'halt', squad: 0 })).toBe('This squadron flees and takes no orders.');
    const e = run(g, 150, y => y.kind === 'escapes'); expect(e.at(-1)).toMatchObject({ kind: 'escapes', ship: 0 }); expect(s.z).toBeLessThan(-SEA[1] + 15); expect([s.gone, fit(s)]).toEqual([true, false]); expect(g.afloat(0)).toEqual([]);
  });
});

describe('fleets of any size', () => {
  it('have squadrons of one, two or three, of mixed kinds, and fight to an end', () => {
    for (const [sizes, fleets] of [[[[1], [1]], [['fin'], ['span']]], [[[3, 2, 1], [3, 3, 3, 1]], [['span', 'sunbeak', 'fin'], ['fin', 'fin', 'fin', 'sunbeak']]]] as const) {
      const g = new SeaBattle({ seed: 5, fleets, sizes, computer: [true, true] }); expect(g.squads.map(q => q.ships.length)).toEqual(sizes.flat()); expect(g.ships.map(s => s.id)).toEqual(g.ships.map((_, i) => i));
      while (g.winner === null && g.tick < 1200 / DT) g.step(); expect(g.winner).not.toBeNull();
    }
  });
  it('flee by the ships they had: the last of four against two is beaten, the last of one is not', () => {
    const end = (mine: number[], left: number): boolean => { const g = new SeaBattle({ seed: 5, fleets: [mine.map(() => 'fin' as const), ['span']], sizes: [mine, [2]], wind: CALM }); g.ships.filter(s => s.side === 0).slice(left).forEach(s => { s.hull = 0; }); g.step(); return g.winner === 1; };
    expect([end([3, 1], 1), end([1], 1), end([3], 1), end([3, 1], 2)]).toEqual([true, false, false, false]);
  });
});

describe('whole battles', () => {
  // One test for each pair: together they are nine battles, too many for one time limit on a busy computer.
  const seen = new Set<string>();
  for (const a of NAVIES) for (const b of NAVIES) it(`end, ${a} against ${b}, and prizes and ships that fled are not counted as afloat`, () => {
      const g = new SeaBattle({ seed: 7, fleets: [six(a), six(b)], computer: [true, true] });
      while (g.winner === null && g.tick < 1200 / DT) { g.step(); for (const e of g.events()) seen.add(e.kind); }
      expect(g.winner, `${a} ${b}`).not.toBeNull();
      for (const s of g.ships) { expect(s.men).toBeGreaterThanOrEqual(0); expect(s.men).toBeLessThanOrEqual(CRAFT[s.navy].men); expect(s.fresh).toBeGreaterThanOrEqual(0); expect(s.fresh).toBeLessThanOrEqual(1); if (s.grip !== null) expect(fit(s)).toBe(true); if (!fit(s)) expect(g.afloat(s.squad)).not.toContain(s); }
  });
  it('have everything in them that can happen', () => {
    for (const k of ['hooks', 'cut', 'boards', 'taken', 'thrown', 'arrows', 'bolt', 'flees', 'ram', 'burns', 'out']) expect(seen, k).toContain(k);
  });
  it('are fought again from their orders, boardings too', () => {
    const setup: SeaSetup = { seed: 11, fleets: [six('span'), six('sunbeak')], computer: [false, true] }, g = new SeaBattle(setup);
    for (let i = 0; i < 6; i++) g.order({ kind: 'course', squad: i, points: [], target: 11 - i, how: i % 2 ? 'ram' : 'board' });
    const e = run(g, 120); expect(kinds(e)).toContain('boards'); g.order({ kind: 'halt', squad: 0 }); run(g, 10);
    expect(replay(setup, g.log, g.tick).hash()).toBe(g.hash());
  });
});
