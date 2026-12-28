// The naval battle (#379): how ships move, what a ram does, and that the same orders always give the same battle.
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { circle, CRAFT, DT, favor, fit, LAST, NAVIES, replay, SEA, SeaBattle, type Navy, type SeaSetup, type Wind } from '../../src/naval';
import { round, row, type Hull } from '../../src/naval/sailing';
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
    expect(g.order({ kind: 'course', squad: 0, points: [], target: 0 })).toBe('It can only attack an enemy.');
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

// Eric on the first preview (#385): "Ship routes tend to not stick with their targets but go into some very sinuous routes and
// sometimes end as a straight line off the map."
describe('a squadron that is after another', () => {
  const NAVY_PAIRS = NAVIES.flatMap(a => NAVIES.map(b => [a, b] as const));
  it.each(NAVY_PAIRS)('%s after %s: every line stays on the map, ends in a ram and does not wander', (a, b) => {
    let lines = 0, open = 0, turns = 0;
    for (const seed of [1, 2, 3, 4, 5, 6]) {
      const g = new SeaBattle({ seed, fleets: [six(a), six(b)], computer: [false, true] });
      for (let i = 0; i < 6; i++) g.order({ kind: 'course', squad: i, points: [], target: 11 - i });
      while (g.winner === null && g.tick < 180 / DT) {
        g.step();
        if (g.tick % 300) continue;
        for (const q of g.squads) {
          if (q.side !== 0 || q.target === null || !g.afloat(q.id).length) continue;
          const { track, strike } = g.foretell(q.id, q.course, q.target); lines++;
          if (!strike) open++;
          for (const m of track) if (Math.abs(m.x) > SEA[0] || Math.abs(m.z) > SEA[1]) throw new Error(`squadron ${q.id} is led off the map at ${m.x}, ${m.z}`);
          let was: number | null = null;
          for (let i = 1; i < track.length; i++) {
            const [p, r] = [track[i - 1]!, track[i]!]; if (Math.hypot(r.x - p.x, r.z - p.z) < 0.3) continue;
            const h = Math.atan2(r.x - p.x, r.z - p.z); if (was !== null) turns += Math.abs(round(h - was)) / (2 * Math.PI); was = h;
          }
        }
      }
    }
    expect(lines).toBeGreaterThan(20);
    expect(open / lines).toBeLessThan(0.04);
    expect(turns / lines).toBeLessThan(0.6);
  });
  it('stays with one ship until that is out of the fight', () => {
    const g = new SeaBattle({ seed: 4, fleets: [six('sunbeak'), six('sunbeak')], computer: [false, true] });
    for (let i = 0; i < 6; i++) g.order({ kind: 'course', squad: i, points: [], target: 11 - i });
    const prey = new Map<number, number>(); let changes = 0;
    while (g.winner === null && g.tick < 180 / DT) {
      const target = g.squads.map(q => q.target); g.step();
      for (const s of g.ships) {
        if (s.side !== 0 || s.hull <= 0 || s.prey === null) continue;
        const had = prey.get(s.id);
        if (had !== undefined && had !== s.prey && target[s.squad] === g.squads[s.squad]!.target) { changes++; expect(fit(g.ships[had]!)).toBe(false); }
        prey.set(s.id, s.prey);
      }
    }
    expect(prey.size).toBeGreaterThan(12); expect(changes).toBeGreaterThan(0);
  });
  it('takes its drawn line along with an enemy who moves', () => {
    const g = new SeaBattle({ seed: 1, fleets: [['fin'], ['span']], wind: CALM }), me = g.ships[0]!, foe = g.ships[3]!;
    g.order({ kind: 'course', squad: 1, points: [[SEA[0], foe.z]] });
    g.order({ kind: 'course', squad: 0, points: [[me.x - 120, (me.z + foe.z) / 2], [foe.x, foe.z - LAST - 60]], target: 1 });
    const x = foe.x, last = (): number => g.squads[0]!.course.at(-1)![0];
    const from = last(); run(g, 18);
    expect(foe.x - x).toBeGreaterThan(20); expect(last() - from).toBeGreaterThan((foe.x - x) * 0.4);
    expect(g.squads[0]!.target).toBe(1); expect(g.foretell(0, g.squads[0]!.course, 1).strike).not.toBeNull();
  });
  it('drawn round to the side of an enemy who moves, nearly always promises a ram and keeps to its place', () => {
    let lines = 0, open = 0, jump = 0, jumps = 0, gap = 0;
    for (const seed of [1, 2, 3]) {
      const g = new SeaBattle({ seed, fleets: [six('sunbeak'), six('fin')], computer: [false, true] }), end = new Map<number, readonly [number, number]>();
      for (let i = 0; i < 6; i++) {
        const s = g.afloat(i)[0]!, e = g.afloat(11 - i)[0]!, side = i % 2 ? 140 : -140;
        g.order({ kind: 'course', squad: i, target: 11 - i, points: Array.from({ length: 11 }, (_, j) => { const u = (j + 1) / 15; return [s.x + (e.x - s.x) * u + side * Math.sin(Math.PI * u), s.z + (e.z - s.z) * u] as const; }) });
      }
      while (g.winner === null && g.tick < 90 / DT) {
        g.step(); if (g.tick % 90) continue;
        for (let i = 0; i < 6; i++) {
          if (g.squads[i]!.target === null || !g.afloat(i).length) continue;
          const f = g.foretell(i, g.squads[i]!.course, g.squads[i]!.target!), m = f.track.at(-1)!, was = end.get(i); lines++; if (!f.strike) open++;
          gap = Math.max(gap, Math.min(...g.afloat(g.squads[i]!.target!).map(e => Math.hypot(m.x - e.x, m.z - e.z))));
          if (was) { jump += Math.hypot(m.x - was[0], m.z - was[1]); jumps++; } end.set(i, [m.x, m.z]);
        }
      }
    }
    expect(lines).toBeGreaterThan(100); expect(open / lines).toBeLessThan(0.05); expect(jump / jumps).toBeLessThan(40); expect(gap).toBeLessThan(75);
  });
  it('waits where it is when its enemy has sunk before the line was rowed', () => {
    const g = duel('sunbeak', 'span'); g.order({ kind: 'course', squad: 0, points: [[200, 0], [0, 100]], target: 1 }); run(g, 2);
    for (const s of g.afloat(1)) s.hull = 0;
    g.step(); expect([g.squads[0]!.target, g.squads[0]!.course]).toEqual([null, []]);
  });
  it('turns back at the edge of the map when it chases a ship along it', () => {
    const g = pair('fin', 'span', { x: 60, z: SEA[1] - 25, heading: 0.3, speed: 5 });
    Object.assign(g.ships[0]!, { x: 0, z: SEA[1] - 60 }); g.order({ kind: 'course', squad: 0, points: [], target: 1 });
    for (let i = 0; i < 60 / DT; i++) { g.step(); expect(Math.abs(g.ships[0]!.z)).toBeLessThanOrEqual(SEA[1]); }
  });
});

// What QA found on #385: points inside the turning circle were rowed round for ever, and an attacker could row away from its enemy for minutes.
describe('no squadron rows in circles', () => {
  it.each(NAVIES)('%s reach every point round them, from rest and under way, without a full turn more than needed', navy => {
    for (const speed of [0, 0.9]) for (const wind of [CALM, { to: 2, force: 0.9 }]) for (const d of [30, 50, 70, 120, 220]) for (let k = 0; k < 8; k++) {
      const g = new SeaBattle({ seed: 1, fleets: [[navy], ['span']], wind }), s = g.ships[0]!;
      for (const f of g.afloat(1)) { f.x = 880; f.z = 630; }
      g.afloat(0).forEach((m, i) => Object.assign(m, { x: [0, 30, -30][i], z: i ? -13.5 : 0, speed: CRAFT[navy].speed * speed }));
      g.order({ kind: 'course', squad: 0, points: [[d * Math.sin(k * Math.PI / 4), d * Math.cos(k * Math.PI / 4)]] });
      let turned = 0, h = s.heading;
      while (g.squads[0]!.course.length && g.tick < 150 / DT) { g.step(); turned += Math.abs(round(s.heading - h)); h = s.heading; }
      expect(g.squads[0]!.course, `${d} m at ${k * 45} degrees`).toEqual([]); expect(turned).toBeLessThan(3 * Math.PI);
    }
  });
  it('and none that is near its enemy goes long without a ram', () => {
    let near = 0, long = 0;
    for (const theirs of ['fin', 'sunbeak'] as const) for (const seed of [5, 18, 20]) {
      const g = new SeaBattle({ seed, fleets: [six('sunbeak'), six(theirs)], computer: [false, true] }), since = new Map<number, number>(), dry = new Map<number, number>();
      for (let i = 0; i < 6; i++) g.order({ kind: 'course', squad: i, points: [], target: 11 - i });
      while (g.winner === null && g.tick < 300 / DT) {
        g.step(); const rams = g.events().filter(e => e.kind === 'ram');
        for (let i = 0; i < 6; i++) {
          const s = g.afloat(i)[0], t = g.squads[i]!.target; if (!s || t === null || !g.afloat(t).length) continue;
          if (!since.has(i) && g.afloat(t).some(e => Math.hypot(e.x - s.x, e.z - s.z) < 150)) since.set(i, g.tick);
          if (rams.some(e => e.kind === 'ram' && g.ships[e.by]!.squad === i && g.ships[e.ship]!.squad === t)) since.set(i, g.tick);
          if (since.has(i)) dry.set(i, Math.max(dry.get(i) ?? 0, (g.tick - since.get(i)!) * DT));
        }
      }
      near += dry.size; long += [...dry.values()].filter(d => d > 120).length;
    }
    expect(near).toBeGreaterThan(30); expect(long / near).toBeLessThan(0.1);
  });
  it('without an order it turns its bow to an enemy who comes near, and stays', () => {
    const g = pair('sunbeak', 'span', { x: 100, z: 0, heading: 0 }), s = g.ships[0]!; g.order({ kind: 'halt', squad: 0 }); s.speed = 0; run(g, 60);
    expect(Math.abs(round(s.heading - Math.PI / 2))).toBeLessThan(0.15); expect(Math.hypot(s.x, s.z)).toBeLessThan(25);
  });
  it('and no ram or shove pushes a ship off the map', () => {
    const g = pair('sunbeak', 'fin', { x: 0, z: SEA[1] - 3, heading: Math.PI / 2 }); g.ships[0]!.z = SEA[1] - 120; g.order({ kind: 'course', squad: 0, points: [], target: 1 });
    for (let i = 0; i < 60 / DT; i++) { g.step(); for (const s of [g.ships[0]!, g.ships[3]!]) expect(Math.abs(s.z)).toBeLessThanOrEqual(SEA[1]); }
  });
});

// Eric on #385: "It's frustrating to be controlling squadrons of 3 when they end up scattered."
describe('a squadron stays together', () => {
  /** How often its ships are more than 100 m apart, when every squadron that waits is sent at the nearest enemy. */
  const torn = (mine: Navy, theirs: Navy, seeds: readonly number[]): number => {
    let looks = 0, far = 0;
    for (const seed of seeds) {
      const g = new SeaBattle({ seed, fleets: [six(mine), six(theirs)], computer: [false, true] });
      while (g.winner === null && g.tick < 300 / DT) {
        if (g.tick % 60 === 0) for (const q of g.squads) {
          const s = g.afloat(q.id)[0]; if (q.side !== 0 || q.target !== null || !s) continue;
          const foe = g.squads.filter(x => x.side === 1 && g.afloat(x.id).length).map(x => ({ id: x.id, d: Math.hypot(g.afloat(x.id)[0]!.x - s.x, g.afloat(x.id)[0]!.z - s.z) })).sort((a, b) => a.d - b.d || a.id - b.id)[0];
          if (foe) g.order({ kind: 'course', squad: q.id, points: [], target: foe.id });
        }
        g.step(); if (g.tick % 30) continue;
        for (const q of g.squads) { const s = g.afloat(q.id); if (q.side !== 0 || s.length < 2) continue; looks++; if (s.some(a => s.some(b => Math.hypot(a.x - b.x, a.z - b.z) > 100))) far++; }
      }
    }
    return far / looks;
  };
  it.each([['sunbeak', 'fin'], ['sunbeak', 'span'], ['fin', 'sunbeak'], ['fin', 'fin']] as const)('%s against %s, through a whole battle', (a, b) => { expect(torn(a, b, [1, 2, 3, 4, 5, 6, 7, 8])).toBeLessThan(0.07); }, 60000);
  it('and closes up on the way to an enemy when it begins apart', () => {
    const g = new SeaBattle({ seed: 1, fleets: [['sunbeak'], ['span']], wind: CALM }), [a, b, c] = [g.ships[0]!, g.ships[1]!, g.ships[2]!];
    b.x += 110; c.x -= 90; g.order({ kind: 'course', squad: 0, points: [], target: 1 });
    while (Math.hypot(a.x - g.ships[3]!.x, a.z - g.ships[3]!.z) > 140 && g.tick < 200 / DT) g.step();
    for (const m of [b, c]) expect(Math.hypot(m.x - a.x, m.z - a.z)).toBeLessThan(60);
  });
});

// Eric on #385: "Squadrons on the attack in tight formation should not break oars on each other. And there should be a case to lose
// all rowing and be adrift or just sailing by the wind."
describe('oars', () => {
  const WEST: Wind = { to: -Math.PI / 2, force: 0.8 };
  const lame = (hull: number, wind: Wind): SeaBattle => { const g = new SeaBattle({ seed: 1, fleets: [['span'], ['span']], wind }); for (const s of g.ships.slice(0, 3)) { s.oars = [0, 0]; s.hull = hull; } return g; };
  const run = (g: SeaBattle, seconds: number): void => { for (let i = 0; i < seconds / DT; i++) g.step(); };
  it('of friends never break on each other, through whole battles', () => {
    let enemies = 0;
    for (const [seed, a, b] of [[1, 'fin', 'fin'], [2, 'sunbeak', 'span'], [3, 'fin', 'sunbeak']] as const) {
      const g = new SeaBattle({ seed, fleets: [six(a), six(b)], computer: [true, true] });
      while (g.winner === null && g.tick < 300 / DT) { g.step(); for (const e of g.events()) if (e.kind === 'scrape') { expect(g.ships[e.by]!.side).not.toBe(g.ships[e.ship]!.side); enemies++; } }
    }
    expect(enemies).toBeGreaterThan(0);
  });
  it('can all be lost, and it is said once', () => {
    let lost = 0;
    for (const seed of [1, 2, 3, 4, 5, 6, 7, 8]) {
      const g = new SeaBattle({ seed, fleets: [six('span'), six('span')], computer: [true, true] }), told = new Set<number>();
      while (g.winner === null && g.tick < 1800 / DT) { g.step(); for (const e of g.events()) if (e.kind === 'adrift') { expect(told.has(e.ship)).toBe(false); told.add(e.ship); expect(g.ships[e.ship]!.oars).toEqual([0, 0]); } }
      expect(g.winner).not.toBeNull(); lost += told.size;
    }
    expect(lost).toBeGreaterThan(0);
  });
  it('gone, the mast still stands: it sails before the wind, and not against it', () => {
    const g = lame(100, WEST), s = g.ships[0]!, x = s.x; expect(g.order({ kind: 'course', squad: 0, points: [[-380, s.z]] })).toBeNull(); run(g, 60); expect(s.x).toBeLessThan(x - 60);
    const b = lame(100, WEST), t = b.ships[0]!, y = t.x; b.order({ kind: 'course', squad: 0, points: [[380, t.z]] }); run(b, 60); expect(t.x).toBeLessThan(y + 5);
  });
  it('gone, and the mast too or no wind: it only drifts and takes no order', () => {
    const g = lame(30, WEST), s = g.ships[0]!, at = [s.x, s.z, s.heading]; expect(g.order({ kind: 'course', squad: 0, points: [[0, 0]] })).toMatch(/no oars/); run(g, 30);
    expect(s.x).toBeLessThan(at[0]!); expect(s.x).toBeGreaterThan(at[0]! - 30); expect(s.heading).toBe(at[2]);
    const c = lame(100, CALM), t = c.ships[0]!, z = [t.x, t.z]; expect(c.order({ kind: 'course', squad: 0, points: [[0, 0]] })).toMatch(/no oars/); run(c, 30); expect([t.x, t.z]).toEqual(z);
  });
  it('gone on the leader: the next ship that can row leads', () => {
    const g = new SeaBattle({ seed: 1, fleets: [['span'], ['span']], wind: CALM }); g.ships[0]!.oars = [0, 0];
    expect(g.afloat(0).map(s => s.id)).toEqual([1, 2, 0]);
  });
  it('gone on every ship of one side: that side has lost', () => {
    const g = lame(100, WEST); g.step(); expect(g.winner).toBe(1);
  });
});
