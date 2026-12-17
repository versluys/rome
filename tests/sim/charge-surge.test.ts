// Cavalry charge surge and flank charges (issue #87). Eric, on PR #84: riders "stop right at the
// front rank", and riders hitting the flank of an infantry formation "are getting slaughtered. Even
// when only facing a few guys from the side."
//
// The rules under test: a line cavalry rider who lands his charge strike on foot drives on into the
// target (the surge), knocking down the men in his path; riders who overlap the flank they charged
// fold round onto its side and rear; and strikes on riders count as flank or rear only when the
// striker's unit stands on the riders' flank or rear, not because a man the riders rode past is now
// behind one of them. The cases use the real roster cavalry, Citizen Horse and Clan Riders, against
// Heavy Infantry.
import { describe, expect, it } from 'vitest';
import type { ArmySlot, ArmySpec, Unit } from '../../src/shared/battle';
import { SIM } from '../../src/sim';
import { chargeSurge } from '../../src/sim/battle';

describe('surge rules', () => {
  const at = (dot: number, form = 'normal', guard = false, soft = false, mounted = false) => chargeSurge(dot, form, guard, soft, mounted);
  it('drives deepest from the rear, less from the side, short into a formed front, little into a braced one', () => {
    const rear = at(-0.9), side = at(0), front = at(0.9), guard = at(0.9, 'normal', true), wall = at(0.9, 'wall');
    expect(rear[0]).toBeGreaterThan(side[0]);
    expect(side[0]).toBeGreaterThan(front[0]);
    expect(front[0]).toBeGreaterThan(guard[0]);
    expect(guard[0]).toBeGreaterThan(wall[0]);
    // and knocks men down more readily in the same order
    expect(rear[1]).toBeGreaterThan(side[1]);
    expect(side[1]).toBeGreaterThan(front[1]);
    expect(front[1]).toBeGreaterThan(guard[1]);
    expect(guard[1]).toBeGreaterThan(wall[1]);
  });
  it('stops dead on a phalanx front, does not happen rider against rider, and rides over light troops', () => {
    expect(at(0.9, 'phalanx')).toEqual([0, 0]);
    expect(at(-0.9, 'phalanx')[0]).toBeGreaterThan(0); // no spear points at the back
    expect(at(-0.9, 'normal', false, false, true)).toEqual([0, 0]);
    expect(at(0.9, 'normal', false, true)[0]).toBeGreaterThan(at(0.9)[0]);
  });
});

interface SoldierIn { alive: boolean; x: number; z: number; down: number; state: string }
interface Inner { a: number; mx: number; mz: number; n: number; killed: number; kills: number; engaged: boolean; state: string; soldiers: SoldierIn[] }
const inner = (u: Unit) => u as unknown as Inner;
const byName = (n: string) => SIM.S.units.find((u) => u.name === n) as Unit;
function run(seconds: number, each?: (t: number) => void) {
  const end = SIM.S.t + seconds;
  while (!SIM.S.over && SIM.S.t < end) { SIM.step(SIM.DT); each?.(SIM.S.t); }
}

type Case = 'side-fresh' | 'side-locked' | 'rear-locked' | 'front-fresh' | 'front-guard';
interface Result { kills: number; lost: number; broke: '' | 'foot' | 'cav'; quick: boolean; inside: number; downed: number }

/** Riders inside the footprint of unit b's formation (its files and ranks, less 1 m at each edge). */
function ridersInside(c: Inner, b: Inner): number {
  const fx = Math.sin(b.a), fz = Math.cos(b.a), rx = Math.cos(b.a), rz = -Math.sin(b.a);
  let x0 = 1e9, x1 = -1e9, z0 = 1e9, z1 = -1e9;
  for (const s of b.soldiers) {
    if (!s.alive || s.state === 'rout') continue;
    const lx = (s.x - b.mx) * rx + (s.z - b.mz) * rz, lz = (s.x - b.mx) * fx + (s.z - b.mz) * fz;
    x0 = Math.min(x0, lx); x1 = Math.max(x1, lx); z0 = Math.min(z0, lz); z1 = Math.max(z1, lz);
  }
  let n = 0;
  for (const s of c.soldiers) {
    if (!s.alive) continue;
    const lx = (s.x - b.mx) * rx + (s.z - b.mz) * rz, lz = (s.x - b.mx) * fx + (s.z - b.mz) * fz;
    if (lx > x0 + 1 && lx < x1 - 1 && lz > z0 + 1 && lz < z1 - 1) n++;
  }
  return n;
}

/**
 * Cavalry C charges Heavy Infantry B (facing south, AI off, so nobody pulls out). In the locked cases
 * B has been fighting heavy infantry A to its front for 12 s first. Kills and losses count the first
 * 10 s after C makes contact; `broke` is whichever of B and C routs first within 180 s (120 s before
 * #123 slowed the frontal melee), and `quick` is true if B routed within 30 s.
 */
function stage(seed: number, cav: string, how: Case): Result {
  const locked = how.endsWith('locked');
  const a: ArmySlot[] = locked ? [{ t: 'heavy', n: 'A', x: 0, z: -20 }] : [];
  const pos = how.startsWith('side') ? { x: 110, z: 20 } : how.startsWith('rear') ? { x: 0, z: 140 } : { x: 0, z: -100 };
  a.push({ t: cav, n: 'C', ...pos });
  SIM.init({ seed, matchup: true, armies: [{ name: 'a', captain: '', units: a }, { name: 'b', captain: '', units: [{ t: 'heavy', n: 'B', x: 0, z: 20 }] }] });
  SIM.setAI(0, false); SIM.setAI(1, false); SIM.start();
  if (how === 'front-guard') SIM.setGuard([byName('B')], true);
  if (locked) { SIM.orderAttack([byName('A')], byName('B')); SIM.orderAttack([byName('B')], byName('A')); run(12); }
  SIM.orderAttack([byName('C')], byName('B'));
  const C = inner(byName('C')), B = inner(byName('B'));
  const r: Result = { kills: 0, lost: 0, broke: '', quick: false, inside: 0, downed: 0 };
  let t0 = -1, k0 = 0, l0 = 0;
  run(200, (t) => {
    if (t0 < 0 && C.engaged) { t0 = t; k0 = C.kills; l0 = C.killed; }
    if (t0 < 0) return;
    if (t - t0 <= 10) { r.kills = C.kills - k0; r.lost = C.killed - l0; }
    if (t - t0 <= 5) {
      r.inside = Math.max(r.inside, ridersInside(C, B));
      r.downed = Math.max(r.downed, B.soldiers.filter((s) => s.alive && s.down > 0).length);
    }
    if (!r.broke && t - t0 <= 180) r.broke = C.state === 'routing' ? 'cav' : B.state === 'routing' ? 'foot' : '';
    if (t - t0 <= 30 && B.state === 'routing') r.quick = true;
  });
  return r;
}

const SEEDS = [1, 2, 3, 4, 5, 6];
const CAVS = ['rr_horse', 'hc_riders'];
const mean = (v: number[]) => v.reduce((x, y) => x + y, 0) / v.length;
const results = new Map<string, Result[]>();
function get(cav: string, how: Case): Result[] {
  const k = `${cav} ${how}`;
  if (!results.has(k)) {
    const rs = SEEDS.map((s) => stage(s, cav, how));
    results.set(k, rs);
    const n = (b: string) => rs.filter((x) => x.broke === b).length;
    console.log(`${k.padEnd(22)} first 10 s: foot killed ${mean(rs.map((x) => x.kills)).toFixed(1)}, riders lost ${mean(rs.map((x) => x.lost)).toFixed(1)}`
      + ` | riders inside the formation ${mean(rs.map((x) => x.inside)).toFixed(1)}, men down at once ${mean(rs.map((x) => x.downed)).toFixed(1)}`
      + ` | broke: foot ${n('foot')} (${rs.filter((x) => x.quick).length} within 30 s), cav ${n('cav')} of ${rs.length}`);
  }
  return results.get(k)!;
}
const kills = (rs: Result[]) => mean(rs.map((x) => x.kills));
const lost = (rs: Result[]) => mean(rs.map((x) => x.lost));
const broke = (rs: Result[], who: string) => rs.filter((x) => x.broke === who).length;

describe.each(CAVS)('%s charging heavy infantry', (cav) => {
  it('wins the exchange clearly when it charges the side of a formed unit that is not engaged', () => {
    const rs = get(cav, 'side-fresh');
    expect(kills(rs), 'foot killed against riders lost, first 10 s').toBeGreaterThan(1.5 * lost(rs));
  });
  it('wins clearly and breaks the unit when it charges the side of a unit locked in melee', () => {
    const rs = get(cav, 'side-locked');
    expect(kills(rs)).toBeGreaterThan(2 * lost(rs));
    expect(broke(rs, 'foot'), 'the locked unit breaks').toBeGreaterThanOrEqual(5);
    expect(broke(rs, 'cav'), 'the riders break first').toBeLessThanOrEqual(1);
    // #123: before it, every locked unit broke within 25 s. Now it wavers first (10 to 19 s), and the
    // charge breaks 2 of 6 (Citizen Horse) and 5 of 6 (Clan Riders) within 30 s; the rest steady just
    // above the Wavering line and give way later to the riders left in their flank
    expect(rs.filter((x) => x.quick).length, 'the locked unit breaks within 30 s of the charge').toBeGreaterThanOrEqual(2);
  });
  it('wins overwhelmingly when it charges the rear of a unit locked in melee', () => {
    const rs = get(cav, 'rear-locked');
    expect(kills(rs)).toBeGreaterThan(3 * lost(rs));
    expect(broke(rs, 'foot')).toBe(SEEDS.length);
    expect(rs.filter((x) => x.quick).length, 'the locked unit breaks within 30 s of the charge').toBe(SEEDS.length);
  });
  it('still loses a frontal charge into formed heavy infantry, braced or not (counters.json)', () => {
    const front = get(cav, 'front-fresh'), guard = get(cav, 'front-guard');
    expect(broke(front, 'cav'), 'riders break charging a formed front').toBeGreaterThanOrEqual(5);
    expect(broke(front, 'foot')).toBe(0);
    expect(broke(guard, 'cav')).toBeGreaterThanOrEqual(5);
    expect(lost(guard), 'riders lost against foot killed, braced front, first 10 s').toBeGreaterThan(1.3 * kills(guard));
  });
  it('surges into the formation and knocks men down, most from the rear and least into a braced front', () => {
    const rear = get(cav, 'rear-locked'), side = get(cav, 'side-locked'), guard = get(cav, 'front-guard');
    const inside = (rs: Result[]) => mean(rs.map((x) => x.inside)), down = (rs: Result[]) => mean(rs.map((x) => x.downed));
    expect(inside(rear), 'riders inside the formation, rear charge').toBeGreaterThan(5);
    expect(inside(side), 'riders inside the formation, side charge').toBeGreaterThan(3);
    expect(inside(guard)).toBeLessThan(inside(rear) / 3);
    expect(down(rear), 'men down at once, rear charge').toBeGreaterThan(8);
    expect(down(guard)).toBeLessThan(down(rear) / 3);
  });
});

describe('replay', () => {
  it('replays a battle with charge surges exactly', () => {
    const armies: [ArmySpec, ArmySpec] = [
      { name: 'a', captain: '', units: [{ t: 'heavy', n: 'A', x: 0, z: -20 }, { t: 'rr_horse', n: 'C', x: 110, z: 20 }] },
      { name: 'b', captain: '', units: [{ t: 'heavy', n: 'B', x: 0, z: 20 }, { t: 'hc_riders', n: 'D', x: 0, z: 140 }] }];
    const go = () => {
      SIM.init({ seed: 11, matchup: true, armies });
      SIM.setAI(0, false); SIM.setAI(1, false); SIM.start();
      SIM.orderAttack([byName('A')], byName('B')); SIM.orderAttack([byName('B')], byName('A'));
      run(10);
      SIM.orderAttack([byName('C')], byName('B')); SIM.orderAttack([byName('D')], byName('A'));
      run(30);
    };
    go();
    const h = SIM.hash(), log = SIM.S.orderLog.slice(), ticks = SIM.S.tick;
    expect(SIM.S.soldiers.some((s) => (s as unknown as SoldierIn).down > 0) || inner(byName('B')).killed > 0).toBe(true);
    SIM.replay({ seed: 11, matchup: true, armies }, log, ticks);
    expect(SIM.hash()).toBe(h);
  });
});
