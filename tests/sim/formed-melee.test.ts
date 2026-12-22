// Formed melee (issue #3): when two lines meet they fight along a front. The contact line stays
// straight, rear ranks hold their places and step up as the front falls, soldiers leave their slot
// only to fight an enemy within reach, and a flank attack breaks the shape where it lands.
import { describe, expect, it } from 'vitest';
import type { ArmySlot, Unit } from '../../src/shared/battle';
import { SIM } from '../../src/sim';
import { disorder, formationSlot } from '../../src/sim/battle';

// Internal fields the sim keeps on units and soldiers (battle.ts is still untyped).
interface Man { alive: boolean; state: string; x: number; z: number; rank: number; file: number; target: Man | null; chasing: boolean; wrap: boolean; rad: number; u: Inner }
interface Inner { name: string; a: number; cx: number; cz: number; curFiles: number; depth: number; state: string; engaged: boolean; n: number; T: { sp: number; reach: number }; F: { sp: number }; soldiers: Man[] }
const inner = (u: Unit) => u as unknown as Inner;
const byName = (n: string) => inner(SIM.S.units.find((u) => u.name === n) as Unit);
const unit = (n: string) => SIM.S.units.find((u) => u.name === n) as Unit;

function setup(seed: number, a: readonly ArmySlot[], b: readonly ArmySlot[]) {
  SIM.init({ seed, matchup: true, armies: [{ name: 'a', captain: '', units: a }, { name: 'b', captain: '', units: b }] });
  SIM.setAI(0, false);
  SIM.setAI(1, false);
  SIM.start();
}
const std = (v: number[]) => { const m = v.reduce((x, y) => x + y, 0) / v.length; return Math.sqrt(v.reduce((x, y) => x + (y - m) * (y - m), 0) / v.length); };
const mean = (v: number[]) => v.reduce((x, y) => x + y, 0) / Math.max(1, v.length);
const fighting = (u: Inner) => u.soldiers.filter((s) => s.alive && s.state !== 'rout');

/** Metres between files now: a unit whose cohesion has gone stands up to 15% wider (#70). */
const fileGap = (u: Inner) => u.T.sp * u.F.sp * (1 + 0.15 * disorder(u));

/** Unit frame: lateral (to the right of the facing) and forward offsets of a point from the anchor. */
function local(u: Inner, x: number, z: number) {
  const fx = Math.sin(u.a), fz = Math.cos(u.a);
  return { lat: (x - u.cx) * fz - (z - u.cz) * fx, fwd: (x - u.cx) * fx + (z - u.cz) * fz };
}

/**
 * Contact line straightness: split the unit's frontage into its files, take the most forward man
 * in each, and return the spread (standard deviation, metres) of those positions along the unit's
 * facing. The two files at each end are left out: that is where an overlapping line folds round a
 * flank, which is intended. Zero means a ruler-straight front.
 */
export function frontSpread(u: Inner): number {
  const sp = fileGap(u), F = u.curFiles, best = new Map<number, number>();
  for (const s of fighting(u)) {
    const p = local(u, s.x, s.z), b = Math.round(p.lat / sp + (F - 1) / 2);
    if (b < 2 || b > F - 3) continue;
    best.set(b, Math.max(best.get(b) ?? -1e9, p.fwd));
  }
  const v = [...best.values()];
  return v.length > 2 ? std(v) : 0;
}

/** Share of rear-rank men (rank 1 and back) who are out of their slot by more than 1 m. */
function rearOut(u: Inner): number {
  const rear = fighting(u).filter((s) => s.rank > 0);
  const out = rear.filter((s) => { const p = formationSlot(u, s); return Math.hypot(p[0] - s.x, p[1] - s.z) > 1; });
  return out.length / Math.max(1, rear.length);
}

/** Share of the front rank's files that have a man standing on the front line (within 0.8 m). */
function frontFilled(u: Inner): number {
  const sp = fileGap(u), F = u.curFiles;
  const slot0 = fighting(u).filter((s) => s.rank === 0);
  if (!slot0.length) return 0;
  const line = mean(slot0.map((s) => local(u, ...formationSlot(u, s)).fwd));
  const files = new Set<number>();
  for (const s of fighting(u)) {
    const p = local(u, s.x, s.z);
    if (Math.abs(p.fwd - line) < 0.8) files.add(Math.round(p.lat / sp + (F - 1) / 2));
  }
  return Math.min(1, files.size / F);
}

/** Head-on fight between two units that attack each other; samples shape every 0.5 s for 30 s from contact. */
function headOn(seed: number, ta: string, tb: string) {
  setup(seed, [{ t: ta, n: 'A', x: 0, z: -20 }], [{ t: tb, n: 'B', x: 0, z: 20 }]);
  SIM.orderAttack([unit('A')], unit('B'));
  SIM.orderAttack([unit('B')], unit('A'));
  const A = byName('A'), B = byName('B');
  let contact = -1;
  const spreads: number[] = [], rear: number[] = [], filled: number[] = [], strays: number[] = [];
  while (!SIM.S.over && SIM.S.t < 200) {
    SIM.step(SIM.DT);
    if (contact < 0 && (A.engaged || B.engaged)) contact = SIM.S.t;
    if (contact < 0 || SIM.S.tick % 15) continue;
    if (SIM.S.t - contact > 30) break;
    for (const u of [A, B]) {
      if (u.state !== 'ready') continue;
      spreads.push(frontSpread(u)); rear.push(rearOut(u)); filled.push(frontFilled(u));
      // men who have left their slot (more than 1.2 m) to go after an enemy that is not within
      // reach of them; pursuit of routers and flank-folding are allowed. Men walking back to the
      // line, or up to a new slot after the man in front fell, are not fighting and do not count.
      const out = fighting(u).filter((s) => {
        if (s.state !== 'fight' || s.chasing || s.wrap) return false;
        const p = formationSlot(u, s), off = Math.hypot(p[0] - s.x, p[1] - s.z);
        const t = s.target, reachOk = t && t.alive && Math.hypot(t.x - s.x, t.z - s.z) < u.T.reach + Math.max(0, t.rad - 0.4) + 0.3;
        return off > 1.2 && !reachOk;
      });
      strays.push(out.length / Math.max(1, u.n));
    }
  }
  return { contact, spreads, rear, filled, strays };
}

const SEEDS = [1, 2, 3, 4, 5];
const MORE_SEEDS = Array.from({ length: 15 }, (_, i) => i + 1);
const PAIRS: [string, string][] = [['heavy', 'heavy'], ['heavy', 'warband'], ['warband', 'warband']];

describe('head-on infantry melee holds a front', () => {
  for (const [ta, tb] of PAIRS) {
    it(`${ta} against ${tb}: straight contact line and steady rear ranks for 30 s`, () => {
      const all = { spreads: [] as number[], rear: [] as number[], filled: [] as number[], strays: [] as number[] };
      for (const seed of SEEDS) {
        const r = headOn(seed, ta, tb);
        expect(r.contact, 'units made contact').toBeGreaterThan(0);
        expect(r.spreads.length, 'samples over 30 s of melee').toBeGreaterThan(80);
        all.spreads.push(...r.spreads); all.rear.push(...r.rear); all.filled.push(...r.filled); all.strays.push(...r.strays);
      }
      const p95 = [...all.spreads].sort((a, b) => a - b)[Math.floor(all.spreads.length * 0.95)]!;
      console.log(`${ta} vs ${tb}: front spread mean ${mean(all.spreads).toFixed(2)} m, p95 ${p95.toFixed(2)} m; `
        + `rear ranks out of slot ${(100 * mean(all.rear)).toFixed(0)}%; front files filled ${(100 * mean(all.filled)).toFixed(0)}%; `
        + `strays ${(100 * mean(all.strays)).toFixed(1)}%`);
      expect(mean(all.spreads), 'mean contact line spread, m').toBeLessThan(0.4);
      expect(p95, '95th percentile contact line spread, m').toBeLessThan(0.75);
      expect(mean(all.rear), 'rear-rank men more than 1 m out of slot').toBeLessThan(0.1);
      expect(mean(all.filled), 'front files with a man on the line').toBeGreaterThan(0.85);
      expect(mean(all.strays), 'men out of slot with no enemy in reach').toBeLessThan(0.03);
    });
  }
});

describe('a flank attack breaks the shape where it lands', () => {
  it('only the attacked end of the line loses formation, and the flank attack still decides the fight', () => {
    // 15 seeds: fight lengths vary too much for 5 to compare them (#70)
    let nearOut = 0, farOut = 0, samples = 0, tFlank = 0, tAlone = 0, flankWins = 0;
    for (const seed of MORE_SEEDS) {
      for (const withFlank of [true, false]) {
        const b: ArmySlot[] = [{ t: 'heavy', n: 'B', x: 0, z: 20 }];
        if (withFlank) b.push({ t: 'heavy', n: 'C', x: -70, z: -24 });
        setup(seed, [{ t: 'heavy', n: 'A', x: 0, z: -20 }], b);
        SIM.orderAttack([unit('A')], unit('B'));
        SIM.orderAttack([unit('B')], unit('A'));
        const A = byName('A');
        let sent = false, hitAt = -1;
        while (!SIM.S.over && SIM.S.t < 300) {
          SIM.step(SIM.DT);
          if (withFlank && !sent && A.engaged && SIM.S.t > 8) { SIM.orderAttack([unit('C')], unit('A')); sent = true; }
          if (!withFlank || !sent || A.state !== 'ready') continue;
          if (hitAt < 0 && byName('C').engaged) hitAt = SIM.S.t;
          if (hitAt < 0 || SIM.S.t - hitAt > 15 || SIM.S.tick % 15) continue;
          // C comes in on A's left; split A's men by which half of the line their slot is in
          const half = (A.curFiles - 1) / 2;
          for (const s of fighting(A)) {
            const p = formationSlot(A, s), off = Math.hypot(p[0] - s.x, p[1] - s.z) > 1;
            if (s.file < half - 2) nearOut += off ? 1 : 0; else if (s.file > half + 2) farOut += off ? 1 : 0;
          }
          samples++;
        }
        if (withFlank) { tFlank += SIM.S.t; if (SIM.S.winner === 1) flankWins++; } else tAlone += SIM.S.t;
      }
    }
    console.log(`flank: men out of slot per sample, attacked half ${(nearOut / samples).toFixed(1)}, far half ${(farOut / samples).toFixed(1)}; `
      + `fight length with flank ${(tFlank / MORE_SEEDS.length).toFixed(0)} s, without ${(tAlone / MORE_SEEDS.length).toFixed(0)} s`);
    expect(samples).toBeGreaterThan(50);
    // floor 0.25 (0.5 before #123): with the slower melee fewer men fall, so fewer step up into new
    // slots, and both halves count fewer men out of place (1.3 and 0.2 at the old pace, 0.6 and 0.3 now)
    expect(nearOut / samples, 'attacked half loses shape').toBeGreaterThan(2 * Math.max(0.25, farOut / samples));
    expect(farOut / samples, 'far half keeps formation (men out of slot)').toBeLessThan(3);
    expect(flankWins, 'side with the flank attack wins every fight').toBe(MORE_SEEDS.length);
    expect(tFlank, 'a flank attack ends the fight sooner').toBeLessThan(tAlone * 0.75);
  });
});

describe('formed melee is deterministic', () => {
  it('replays a head-on fight exactly', () => {
    const cfg = { seed: 11, matchup: true, armies: [
      { name: 'a', captain: '', units: [{ t: 'heavy', n: 'A', x: 0, z: -20 }] },
      { name: 'b', captain: '', units: [{ t: 'warband', n: 'B', x: 0, z: 20 }] }] } as const;
    SIM.init(cfg); SIM.setAI(0, false); SIM.setAI(1, false); SIM.start();
    SIM.orderAttack([unit('A')], unit('B'));
    SIM.orderAttack([unit('B')], unit('A'));
    for (let i = 0; i < 1500; i++) SIM.step(SIM.DT);
    const h = SIM.hash(), log = SIM.S.orderLog.slice();
    SIM.replay(cfg, log, 1500);
    expect(SIM.hash()).toBe(h);
  });
});
