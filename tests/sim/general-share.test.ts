// A general goes by the share of his army that fights (#369): a few who chase somebody do not hold the rest, he says that he fights only while he does,
// and what is left of a broken enemy army close by is run down before he says that he is free.
import { describe, expect, it } from 'vitest';
import type { Side, Unit } from '../../src/shared/battle';
import { SIM } from '../../src/sim';
import { ABREAST, armies, begin, config, holding, run, said, unitsOf, view, type Mids } from './generals-kit';

type Inner = Unit & { engaged: boolean; gaveUp?: boolean; soldiers: { alive: boolean }[]; order: { kind: string; target?: Unit } };
const generals = () => (SIM.S as unknown as { generals: { side: Side; i: number; state: string; brokenT: number }[] }).generals;
const inner = (sd: Side, i: number) => unitsOf(sd, i) as unknown as Inner[];
const foot = (sd: Side, i: number) => inner(sd, i).filter(u => u.T.cls === 'inf' && u.state === 'ready');
const kill = (u: Inner, keep: number) => { for (const s of u.soldiers) if (s.alive && u.n > keep) { s.alive = false; (u as { n: number }).n--; } };
/** An army that has just broken, with this many men left of each of its first units and none of the others. */
const breakUp = (sd: Side, i: number, left: number[]) => {
  inner(sd, i).filter(u => u.T.cls === 'inf').concat(inner(sd, i).filter(u => u.T.cls !== 'inf')).forEach((u, k) => { kill(u, left[k] ?? 0); if (!u.n) (u as { state: string }).state = 'dead'; u.gaveUp = true; });
  const G = generals().find(g => g.side === sd && g.i === i)!; G.state = 'broken'; G.brokenT = SIM.S.t;
};

describe('an order to attack goes by the share of the army that fights', () => {
  it('his riders in a chase do not hold the whole army', () => {
    // two enemy armies: one close by, of which a single unit is left, and the one he is sent against, far off
    const near: Mids = [[-190, 110]], two: Mids = [[-190, 60], [230, 200]];
    begin(config(1, armies(0, near, holding(0, near)), armies(1, two, holding(1, two)))); run(2); breakUp(1, 0, [40]);
    const horse = inner(0, 0).filter(u => u.T.mounted), prey = foot(1, 0)[0]!, x = view(0, 0).x; SIM.takeUnits!(horse as unknown as Unit[]); SIM.orderAttack(horse as unknown as Unit[], prey as unknown as Unit);
    run(40, () => horse.some(u => u.engaged)); expect(horse.some(u => u.engaged)).toBe(true);
    SIM.orderArmy!(0, 0, { kind: 'attack', foe: 1 }); const t = SIM.S.t, seen = new Set<string>(); let held = 0;
    // the riders stay in it as long as there is anybody to fight
    run(t + 60, () => { if (SIM.S.tick % 30) return; for (const s of prey.soldiers) if (!s.alive && prey.n < 20) { s.alive = true; (prey as { n: number }).n++; } if (horse.some(u => u.engaged)) held++; if (SIM.S.t > t + 2) seen.add(view(0, 0).state); });
    expect(held).toBeGreaterThan(20); expect([...seen]).toEqual(['marching']); expect(view(0, 0).x - x).toBeGreaterThan(60);
  });
});

describe('what he says of a fight', () => {
  it('two armies that stand close and do not strike do not say that they fight', () => {
    const close: Mids = [[0, 31]], men = [-34, 0, 34].map(x => ['heavy', x, 0, 40] as const); begin(config(1, armies(0, close, [{ kind: 'hold', x: 0, z: -31 }], {}, men), armies(1, close, [{ kind: 'hold', x: 0, z: 31 }], {}, men))); let calm = 0, wrong = 0, quiet = 0;
    run(90, () => { if (SIM.S.tick % 30) return; quiet = foot(0, 0).some(u => u.engaged) ? 0 : quiet + 1; if (quiet < 18) return; calm++; if (['even', 'winning', 'losing', 'help'].includes(view(0, 0).state)) wrong++; });
    expect(calm).toBeGreaterThan(20); expect(wrong).toBe(0);
  });
  it('a broken army is neither set nor backed', () => {
    begin(config(1, armies(0, ABREAST, [holding(0)[0], { kind: 'support', friend: 0 }, holding(0)[2]]), armies(1, ABREAST, holding(1)))); run(60, () => view(0, 0).backed); expect(view(0, 0).backed).toBe(true);
    breakUp(0, 0, [30]); let seen = 0, wrong = 0; run(SIM.S.t + 6, () => { if (view(0, 0).state === 'broken') { seen++; if (view(0, 0).backed || view(0, 0).set) wrong++; } }); expect(seen).toBeGreaterThan(100); expect(wrong).toBe(0);
  });
});

describe('what is left of a broken army', () => {
  const mine: Mids = [[0, 110]], his: Mids = [[0, 0], [330, 260]];
  const start = (left: number[]) => { begin(config(2, armies(0, mine, holding(0, mine)), armies(1, his, holding(1, his)))); run(30, () => foot(0, 0).some(u => u.engaged) || view(0, 0).state === 'inPlace'); run(SIM.S.t + 3); breakUp(1, 0, left); };
  it('close to an army that holds is finished by more than one unit at a time, and they come back', () => {
    start([25, 25]); const at = new Map(foot(0, 0).map(u => [u, [u.mx, u.mz] as const])); let most = 0, away = 0;
    run(SIM.S.t + 220, () => { most = Math.max(most, foot(0, 0).filter(u => u.order.kind === 'attack').length); away = Math.max(away, foot(0, 0).filter(u => u.order.kind === 'attack').length / foot(0, 0).length); });
    expect(most).toBeGreaterThan(1); expect(away).toBeLessThanOrEqual(0.6); expect(inner(1, 0).reduce((n, u) => n + (u.state === 'ready' ? u.n : 0), 0)).toBeLessThan(5);
    expect(view(0, 0).order.kind).toBe('hold'); expect(foot(0, 0).filter(u => Math.hypot(u.mx - at.get(u)![0], u.mz - at.get(u)![1]) < 25).length).toBeGreaterThanOrEqual(foot(0, 0).length - 1);
  });
  it('gone, he says once that he is free, and does not march off by himself', () => {
    start([25, 25]); run(SIM.S.t + 240); const free = said(0, 0, 'free');
    expect(free.map(r => r.other)).toEqual([0]); expect(view(0, 0).order.kind).toBe('hold'); expect(view(0, 0).state).toBe('inPlace');
  });
  it('does not make an army go back step by step: it walks there and stands', () => {
    start([20]); SIM.orderArmy!(0, 0, { kind: 'fallBack', x: 150, z: -110 }); const t = SIM.S.t; run(t + 95, () => view(0, 0).order.kind === 'hold');
    expect(view(0, 0).order.kind).toBe('hold'); expect(said(0, 0, 'done').length).toBe(1);
  });
});
