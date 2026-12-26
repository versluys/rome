// The naval battle (#379): how ships move, what a ram does, and that the same orders always give the same battle.
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { circle, CRAFT, DT, favor, NAVIES, replay, SeaBattle, type Navy, type SeaSetup, type Wind } from '../../src/naval';
import { row, type Hull } from '../../src/naval/sailing';
import { SHIPS } from '../../src/render/style/ships/fleet';

const CALM: Wind = { to: 0, force: 0 }, six = (n: Navy): Navy[] => Array<Navy>(6).fill(n);
const duel = (a: Navy = 'sunbeak', b: Navy = 'span', more: Partial<SeaSetup> = {}): SeaBattle => new SeaBattle({ seed: 3, fleets: [[a], [b]], wind: CALM, ...more });
const run = (b: SeaBattle, seconds: number): void => { for (let i = 0; i < seconds / DT; i++) b.step(); };
/** Leaves one ship a side: the first at the origin with this heading and speed, the other where it is put. */
function pair(a: Navy, b: Navy, at: { x: number; z: number; heading: number; speed?: number }): SeaBattle {
  const g = duel(a, b), foe = g.ships[3]!, me = g.ships[0]!;
  for (const s of g.ships) if (s.id % 3) { s.hull = 0; s.sink = 1; s.x = 5000 + 100 * s.id; }
  Object.assign(me, { x: 0, z: 0, heading: 0, speed: CRAFT[a].speed }); Object.assign(foe, { speed: 0, ...at });
  g.order({ kind: 'course', squad: 0, points: [[0, 600]] });
  return g;
}
const hits = (g: SeaBattle, seconds = 20) => { const out = []; for (let i = 0; i < seconds / DT; i++) { g.step(); out.push(...g.events()); } return out; };

describe('the same battle everywhere', () => {
  it('gives one hash for one seed, and another for another', () => {
    const fight = (seed: number): number => { const g = new SeaBattle({ seed, fleets: [six('fin'), six('sunbeak')], computer: [true, true] }); run(g, 120); return g.hash(); };
    expect(fight(5)).toBe(fight(5));
    expect(fight(5)).not.toBe(fight(6));
  });
  it('is fought again from its orders', () => {
    const setup: SeaSetup = { seed: 9, fleets: [six('sunbeak'), six('span')], computer: [false, true] }, g = new SeaBattle(setup);
    for (let t = 0; t < 90 / DT; t++) {
      if (t === 30) g.order({ kind: 'course', squad: 0, points: [[-300, 0], [0, 100]], target: 7 });
      if (t === 400) g.order({ kind: 'course', squad: 1, points: [[200, 50]] });
      if (t === 900) g.order({ kind: 'halt', squad: 1 });
      g.step();
    }
    expect(g.log).toHaveLength(3);
    expect(replay(setup, g.log, g.tick).hash()).toBe(g.hash());
  });
  it('is not changed by looking ahead', () => {
    const a = duel(), b = duel();
    for (const g of [a, b]) g.order({ kind: 'course', squad: 0, points: [[200, 0], [0, 200]], target: 1 });
    for (let i = 0; i < 900; i++) { a.step(); b.step(); if (i % 90 === 0) { a.foretell(0, [[100, 100]], 1); a.crossings(0); } }
    expect(a.hash()).toBe(b.hash());
  });
  it('uses no math that differs between engines, and no clock', () => {
    const dir = join(__dirname, '../../src/naval'), banned = /Math\.random|Date\.now|performance\.now|Math\.(sin|cos|tan|atan2?|exp|log|pow|hypot)\b|\*\* ?\d/;
    for (const f of readdirSync(dir)) expect(banned.test(readFileSync(join(dir, f), 'utf8')), f).toBe(false);
  });
});

describe('a ship', () => {
  const hull = (navy: Navy): Hull => ({ x: 0, z: 0, heading: 0, speed: 0, navy, hull: 100, oars: [1, 1] });
  const pace = (heading: number, w: Wind): number => { const s = { ...hull('span'), heading }; for (let i = 0; i < 40 / DT; i++) row(s, null, 1, w, DT); return s.speed; };
  it('is as long as its model', () => {
    const model = { span: 'span_galley', sunbeak: 'sunbeak', fin: 'fin_boat' } as const;
    for (const n of NAVIES) expect(CRAFT[n].length).toBe(SHIPS[model[n]].length);
  });
  it('is fast before the wind and slow against it', () => {
    const w: Wind = { to: 0, force: 1 };
    expect(favor(0, w)).toBeCloseTo(1.6); expect(favor(Math.PI, w)).toBeCloseTo(0.4);
    expect(pace(0, w)).toBeGreaterThan(3 * pace(Math.PI, w));
    expect(pace(0, CALM)).toBeCloseTo(pace(2, CALM));
  });
  it('turns in an arc, a Fin Boat in the tightest', () => {
    const wide = (navy: Navy): number => { const s = hull(navy); s.speed = CRAFT[navy].speed; let x = 0; for (let i = 0; i < 60 / DT && Math.abs(s.heading) < 3; i++) { row(s, s.heading + 1, 1, CALM, DT); x = Math.max(x, s.x); } return x; };
    expect(wide('span')).toBeGreaterThan(1.7 * circle('span'));
    expect(wide('fin')).toBeLessThan(wide('span')); expect(wide('span')).toBeLessThan(wide('sunbeak'));
  });
  it('pulls to the side where it has lost oars', () => {
    const turned = (oars: [number, number], to: number): number => { const s = { ...hull('span'), oars }; for (let i = 0; i < 5 / DT; i++) row(s, to, 1, CALM, DT); return Math.abs(s.heading); };
    expect(turned([0.5, 1], 1.5)).toBeGreaterThan(turned([0.5, 1], -1.5));
  });
});

describe('a course', () => {
  it('is followed to its end by the whole squadron, which then stops', () => {
    const g = duel();
    g.order({ kind: 'course', squad: 0, points: [[150, -150], [150, 50], [0, 150]] });
    run(g, 200);
    for (const s of g.afloat(0)) { expect(Math.hypot(s.x, s.z - 150)).toBeLessThan(75); expect(Math.abs(s.speed)).toBeLessThan(1); }
    expect(g.squads[0]!.course).toEqual([]);
  });
  it('is rowed as it was foretold', () => {
    const g = duel(), points = [[180, -100], [100, 120]] as const, told = g.foretell(0, points).track;
    g.order({ kind: 'course', squad: 0, points });
    run(g, 40);
    const at = told.find(m => m.t >= 40)!, lead = g.afloat(0)[0]!;
    expect(Math.hypot(at.x - lead.x, at.z - lead.z)).toBeLessThan(8);
  });
  it('foretells the angle of the ram, and shows where the wind holds it back', () => {
    const g = pair('sunbeak', 'span', { x: 0, z: 200, heading: Math.PI / 2 }), side = g.foretell(0, [], 1).strike!;
    expect(side.part).toBe('side'); expect(side.square).toBeGreaterThan(0.9); expect(side.harm).toBeGreaterThanOrEqual(100);
    const bow = pair('sunbeak', 'span', { x: 0, z: 200, heading: Math.PI }).foretell(0, [], 1).strike!;
    expect(bow.part).toBe('bow'); expect(bow.harm).toBeLessThan(side.harm / 4);
    const windy = duel('span', 'span', { wind: { to: Math.PI, force: 0.8 } }).foretell(0, [[0, 200]]).track;
    expect(windy[10]!.pace).toBeLessThan(0.6);
  });
  it('marks two squadrons that would meet, and not two that pass at different times', () => {
    const g = new SeaBattle({ seed: 1, fleets: [['span', 'span'], ['span']], wind: CALM }), [a, b] = [g.afloat(0)[0]!, g.afloat(1)[0]!];
    g.order({ kind: 'course', squad: 0, points: [[b.x, b.z + 300]] });
    expect(g.crossings(0, { squad: 1, points: [[a.x, a.z + 300]] })).toHaveLength(1);
    expect(g.crossings(0, { squad: 1, points: [[b.x, b.z + 60], [b.x + 300, b.z + 60]] })).toEqual([]);
  });
  it('is refused with a reason', () => {
    const g = duel();
    expect(g.order({ kind: 'course', squad: 9, points: [[0, 0]] })).toBe('There is no such squadron.');
    expect(g.order({ kind: 'course', squad: 0, points: [] })).toBe('This course goes nowhere.');
    expect(g.order({ kind: 'course', squad: 0, points: [[NaN, 0]] })).toBe('This course cannot be read.');
    expect(g.order({ kind: 'course', squad: 0, points: [], target: 0 })).toBe('It can only ram an enemy.');
    expect(g.log).toEqual([]);
  });
});

describe('a ram', () => {
  it('into the side sinks a Span Galley', () => {
    const g = pair('sunbeak', 'span', { x: 0, z: 80, heading: Math.PI / 2 }), e = hits(g);
    expect(e.find(x => x.kind === 'ram')).toMatchObject({ by: 0, ship: 3 });
    expect(e.some(x => x.kind === 'sinks' && x.ship === 3)).toBe(true);
    run(g, 25); expect(g.ships[3]!.sink).toBe(1);
  });
  it('bow to bow does little', () => {
    const g = pair('sunbeak', 'span', { x: 0, z: 90, heading: Math.PI });
    hits(g); expect(g.ships[3]!.hull).toBeGreaterThan(60);
  });
  it('does more the faster it comes, and nothing at a walk', () => {
    const hull = (speed: number): number => { const g = pair('fin', 'sunbeak', { x: 0, z: 25, heading: Math.PI / 2 }); g.ships[0]!.speed = speed; g.order({ kind: 'halt', squad: 0 }); hits(g, 5); return g.ships[3]!.hull; };
    expect(hull(8)).toBeLessThan(hull(6)); expect(hull(1)).toBe(100);
  });
  it('leaves the rammer stuck, and then it backs out', () => {
    const g = pair('sunbeak', 'sunbeak', { x: 0, z: 80, heading: Math.PI / 2 });
    while (!g.events().some(e => e.kind === 'ram')) g.step();
    const z = g.ships[0]!.z; run(g, 6);
    expect(g.ships[0]!.z).toBeLessThan(z - 4);
  });
  it('is never driven into a friend', () => {
    const g = new SeaBattle({ seed: 1, fleets: [['fin', 'fin'], ['span']], wind: CALM }), [a, b] = [g.afloat(0)[0]!, g.afloat(1)[0]!];
    g.order({ kind: 'course', squad: 0, points: [[b.x, b.z]] }); g.order({ kind: 'course', squad: 1, points: [[a.x, a.z]] });
    expect(hits(g, 60).filter(e => e.kind === 'ram')).toEqual([]);
  });
});

describe('two hulls side by side', () => {
  it('break the oars between them, and only those', () => {
    const g = pair('span', 'span', { x: 7.5, z: 60, heading: Math.PI }), e = hits(g, 25), [a, b] = [g.ships[0]!, g.ships[3]!];
    expect(e.filter(x => x.kind === 'scrape')).toHaveLength(1);
    expect(a.oars[0]).toBeLessThan(1); expect(a.oars[1]).toBe(1);
    expect(b.oars[0]).toBeLessThan(1); expect(b.oars[1]).toBe(1);
  });
});

describe('the computer', () => {
  it('fights a battle to its end', () => {
    const g = new SeaBattle({ seed: 2, fleets: [six('fin'), six('span')], computer: [true, true] });
    while (g.winner === null && g.tick < 15 * 60 / DT) g.step();
    expect(g.winner).not.toBeNull();
    for (const s of g.ships) expect(Number.isFinite(s.x + s.z + s.heading + s.speed)).toBe(true);
    expect(g.order({ kind: 'halt', squad: 0 })).toBe('The battle is over.');
  });
});
