// Riders of the computer who have nothing to do before a wall wait out of reach of the shooters behind it (#397),
// and come when there is work.
import { describe, expect, it } from 'vitest';
import type { ArmySpec, BattleConfig, Side, Unit, Wall } from '../../src/shared/battle';
import { SIM } from '../../src/sim';
import { buildNav, open } from '../../src/sim/walls';

interface Inner extends Unit { engaged: boolean; order: { kind: string; target?: Unit } }
const units = () => SIM.S.units as unknown as Inner[];
const at = (t: string, x: number, z: number, men?: number) => ({ t, n: t, x, z, ...(men !== undefined && { men }) });
const army = (us: ReturnType<typeof at>[], stand = false): ArmySpec => ({ name: 'A', captain: '', stand, units: us });
/** The city wall of the campaign: a half ring with a gate of 30 m to the south. */
const EAST = [[15, 66], [130, 66], [200, 136], [200, 320]] as const;
const RING: Wall[] = EAST.slice(1).flatMap(([x, z], i) => { const [a, b] = EAST[i]!; return [{ x1: a, z1: b, x2: x, z2: z }, { x1: -x, z1: z, x2: -a, z2: b }]; });
const NAV = buildNav(RING, 320)!;
const begin = (cfg: BattleConfig, ai: readonly Side[]) => { SIM.init(cfg); SIM.setAI(0, ai.includes(0)); SIM.setAI(1, ai.includes(1)); SIM.start(); };
const riders = (side: Side) => units().filter(u => u.side === side && u.T.cls === 'cav');
/** Can an enemy who has arrows left reach u over the wall or through the gate? */
const inShot = (u: Unit) => units().some(f => f.side !== u.side && f.state === 'ready' && f.T.mis && SIM.unitAmmo(f) > 0 && Math.hypot(f.mx - u.mx, f.mz - u.mz) < f.T.mis.range && !open(NAV, u.mx, u.mz, f.mx, f.mz));
/** Plays on and counts the seconds in which riders of `side` stand idle in bowshot. */
function idle(side: Side, seconds: number, until = () => false) {
  let sum = 0;
  while (!SIM.S.over && SIM.S.t < seconds && !until()) { SIM.step(); for (const u of riders(side)) if (u.state === 'ready' && u.order.kind === 'hold' && !u.engaged && inShot(u)) sum += SIM.DT; }
  return sum;
}
const GARRISON = [at('al_shade', -20, 160), at('al_shade', 20, 160), at('al_palm', -20, 120), at('al_palm', 20, 120)];
const FOOT = [at('cl_ward', -40, -130), at('cl_ward', 0, -130), at('cl_ward', 40, -130)];

describe('riders before a wall', () => {
  it.each([3, 4])('do not stand and wait in bowshot while the foot storms an open gate (seed %i)', seed => {
    begin({ seed, armies: [army([...FOOT, at('ta_dust', -90, -140), at('ta_dust', 90, -140)]), army(GARRISON, true)], walls: RING }, [0, 1]);
    expect(idle(0, 420)).toBeLessThan(15);
    expect(units().some(u => u.side === 0 && u.T.cls === 'inf' && u.killed > 0)).toBe(true); // there was a fight
  });
  it('nor before a shut gate, also when the shooters reach further than most', () => {
    begin({ seed: 5, armies: [army([...FOOT, at('ta_dust', -90, -140), at('ta_dust', 90, -140)]), army([at('rr_bolts', 0, 130), at('heavy', -20, 160), at('heavy', 20, 160)], true)], walls: RING, siege: { gate: 600 } }, [0, 1]);
    expect(idle(0, 240)).toBeLessThan(15);
  });
  it('stay where they were when nobody can shoot at them', () => {
    begin({ seed: 3, armies: [army([...FOOT, at('ta_dust', 90, -140)]), army(GARRISON.slice(2), true)], walls: RING }, [0, 1]);
    let near = 0;
    while (!SIM.S.over && SIM.S.t < 300) { SIM.step(); near = Math.max(near, riders(0)[0]!.mz); }
    expect(near).toBeGreaterThan(20);
  });
});

describe('riders come when there is work', () => {
  const men = () => [...FOOT, at('ta_dust', 90, -140)];
  it('ride down shooters who come out', () => {
    begin({ seed: 6, armies: [army(men()), army([...GARRISON, at('skirm', 90, 20)], true)], walls: RING }, [0]);
    const prey = units().find(u => u.T.cls === 'skirm')!;
    idle(0, 200, () => riders(0)[0]!.order.target === prey);
    expect(riders(0)[0]!.order.target).toBe(prey);
  });
  it('meet horse that rides at the line', () => {
    begin({ seed: 7, armies: [army(men()), army([...GARRISON, at('ta_dust', 0, 90)], true)], walls: RING }, [0]);
    const horse = units().find(u => u.side === 1 && u.T.cls === 'cav')!, line = units().filter(u => u.side === 0 && u.T.cls === 'inf');
    SIM.orderMove([horse], 0, 20, true);
    let met = false; idle(0, 200, () => (met ||= riders(0)[0]!.order.target === horse));
    expect(met).toBe(true); expect(line.length).toBe(3);
  });
  it('go in once the gate is free, and the battle ends', () => {
    begin({ seed: 8, armies: [army([...FOOT, at('cl_ward', -80, -130), at('cl_ward', 80, -130), at('ta_dust', 90, -140)]), army([at('al_shade', 0, 160), at('al_palm', 0, 120, 40)], true)], walls: RING }, [0, 1]);
    let inside = false; idle(0, 1500, () => { inside ||= riders(0)[0]!.mz > 75; return false; });
    expect(SIM.S.over).toBe(true); expect(SIM.S.winner).toBe(0); expect(inside).toBe(true);
  });
});
