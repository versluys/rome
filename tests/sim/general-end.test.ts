// How a grand battle ends (#369): what "broken" means, and that a side whose armies are all broken gives up the field by itself.
import { describe, expect, it } from 'vitest';
import type { ArmyOrder, Unit } from '../../src/shared/battle';
import { SIM } from '../../src/sim';
import { LAST_TIME } from '../../src/sim/generals';
import { ABREAST, armies, begin, config, holding, run, said, unitsOf, view } from './generals-kit';

interface General { side: number; i: number; state: string; hot: boolean; brokenT: number }
const generals = () => (SIM.S as unknown as { generals: General[] }).generals;
const state = (u: Unit) => u as unknown as { state: string; leaveT?: number };
const at = (foe: number): ArmyOrder[] => ABREAST.map(() => ({ kind: 'attack', foe }));
const flight = () => SIM.S.events.filter(e => e.kind === 'flight');

describe('broken', () => {
  it('is said of an army with less than a quarter of its men, and it never has more again', () => {
    let gone = 0;
    for (const seed of [2, 3]) {
      begin(config(seed)); const least = new Map<string, number>();
      run(500, () => { if (SIM.S.tick % 30) return; for (const sd of [0, 1] as const) for (const i of [0, 1, 2]) { const v = view(sd, i), k = `${sd}${i}`; if (v.state !== 'broken') continue; if (!least.has(k)) { gone++; expect(v.men).toBeLessThan(v.start * 0.25); least.set(k, v.men); } expect(v.men).toBeLessThanOrEqual(least.get(k)!); least.set(k, v.men); } });
    }
    expect(gone).toBeGreaterThan(1);
  });
  it('is not said while enough of his men who run may still come back', () => {
    begin(config(1, armies(0, ABREAST, holding(0)), armies(1, ABREAST, holding(1)))); run(2);
    // a blow into the side makes all but one of his units run: they run on for a while, then they rally, and his army is whole again
    const us = unitsOf(1, 1).filter(u => u.T.cls !== 'cap') as unknown as { state: string; routT: number; struckT: number; heart: number; soldiers: { state: string; fleeX: number; x: number }[] }[];
    for (const u of us) { u.state = 'routing'; u.routT = 0; u.struckT = SIM.S.t; u.heart = -10; for (const s of u.soldiers) { s.state = 'rout'; s.fleeX = s.x; } }
    let low = 1; run(80, () => { low = Math.min(low, view(1, 1).men / view(1, 1).start); });
    expect(low).toBeLessThan(0.25); expect(said(1, 1, 'broken')).toEqual([]); expect(view(1, 1).men).toBeGreaterThan(view(1, 1).start * 0.9);
  });
});

describe('the end of the battle', () => {
  it('a side whose armies are all broken leaves the field, and nobody has to chase it', () => {
    let seen = 0;
    for (const seed of [1, 2, 3]) {
      begin(config(seed, armies(0, ABREAST, at(0)), armies(1, [[0, 110]], [{ kind: 'hold', x: 0, z: 124 }]))); let broken = 0, stood = 0;
      run(600, () => { if (!broken && view(1, 0).state === 'broken') { broken = SIM.S.t; stood = view(1, 0).men; for (const i of [0, 1, 2]) SIM.orderArmy!(0, i, { kind: 'fallBack', x: view(0, i).x, z: -300 }); } });
      expect(SIM.S.over).toBe(true); expect(SIM.S.winner).toBe(0); // all of them may have run before he could say it
      if (broken && stood) { seen++; expect(SIM.S.t - broken).toBeLessThan(45); expect(flight().map(e => e.side)).toEqual([1]); }
    }
    expect(seen).toBeGreaterThan(0);
  });
  it('the same orders give the same end', () => {
    const cfg = config(1, armies(0, ABREAST, at(0)), armies(1, [[0, 110]], [{ kind: 'hold', x: 0, z: 124 }])); begin(cfg); run(600); expect(SIM.S.over).toBe(true);
    const end = SIM.hash(), log = JSON.parse(JSON.stringify(SIM.S.orderLog)), ticks = SIM.S.tick; SIM.replay(cfg, log, ticks); expect(SIM.hash()).toBe(end); expect(SIM.S.over).toBe(true);
  });
  it('its units go one after another, not all at once', () => {
    begin(config(2, armies(0, ABREAST, holding(0)), armies(1, ABREAST, holding(1)))); run(2);
    for (const G of generals()) if (G.side === 1) { G.state = 'broken'; for (const i of [0, 1, 2]) for (const u of unitsOf(1, i)) (u as unknown as { gaveUp: boolean }).gaveUp = true; }
    for (const i of [0, 1, 2]) for (const u of unitsOf(1, i).slice(3)) for (const s of (u as unknown as { soldiers: { alive: boolean }[]; n: number }).soldiers) if (s.alive) { s.alive = false; (u as { n: number }).n--; } // a third of them is left
    const left = SIM.S.units.filter(u => u.side === 1 && u.state === 'ready' && u.n > 0), went = new Map<number, number>(); let rose = 0;
    run(60, () => { for (const u of left) { if (u.state === 'routing' && !went.has(u.id)) went.set(u.id, SIM.S.t); if (u.state === 'ready' && went.has(u.id)) rose++; } });
    expect(went.size).toBe(left.length); expect(rose).toBe(0); expect(Math.max(...went.values()) - Math.min(...went.values())).toBeGreaterThan(5); expect(Math.max(...went.values())).toBeLessThan(35); expect(SIM.S.winner).toBe(0);
  });
  it('a side that has an army left, or half the strength of the other one, does not', () => {
    begin(config(1, armies(0, ABREAST, holding(0)), armies(1, ABREAST, holding(1)))); run(2);
    for (const G of generals()) if (G.side === 1 && G.i) G.state = 'broken';
    run(40); expect(flight()).toEqual([]); expect(SIM.S.units.some(u => state(u).leaveT !== undefined)).toBe(false);
    // the last one breaks too, but they are as strong as he is: they go for him once more
    for (const G of generals()) if (G.side === 1) { G.state = 'broken'; G.brokenT = SIM.S.t; }
    run(45); expect(flight()).toEqual([]); expect([0, 1, 2].map(i => view(1, i).order.kind)).toEqual(['attack', 'attack', 'attack']); expect([0, 1, 2].map(i => view(1, i).state)).toEqual(['broken', 'broken', 'broken']);
    let met = false; run(200, () => (met ||= SIM.S.units.some(u => u.side === 1 && (u as unknown as { engaged: boolean }).engaged))); expect(met).toBe(true);
  });
  it('and when its last effort has not turned the battle, the weaker side goes, and never the stronger one', () => {
    for (const weaker of [true, false]) {
      begin(config(1, armies(0, ABREAST, holding(0)), armies(1, ABREAST, holding(1)))); run(2); const t = SIM.S.t;
      for (const G of generals()) if (G.side === 1) { G.state = 'broken'; G.brokenT = t; }
      const few = unitsOf(weaker ? 1 : 0, 0).find(u => u.T.cls === 'inf')! as unknown as { soldiers: { alive: boolean }[]; n: number }; for (const s of few.soldiers) if (s.alive) { s.alive = false; few.n--; }
      run(t + 2); let least = 1e9; run(t + LAST_TIME - 3, () => { least = Math.min(least, SIM.S.str[0] - SIM.S.str[1]); }); expect(flight()).toEqual([]);
      if (weaker) { expect(least).toBeGreaterThan(0); run(t + LAST_TIME + 4); expect(flight().length).toBe(1); } else { run(t + LAST_TIME + 4, () => SIM.S.str[1] < SIM.S.str[0]); if (SIM.S.str[1] >= SIM.S.str[0]) expect(flight()).toEqual([]); }
    }
  });
  it('a general who goes back while the last enemies run does not stop the battle', () => {
    begin(config(1, armies(0, [[0, 110]]), armies(1, [[0, 110]]))); run(120, () => view(0, 0).foe === 0 && generals()[0]!.hot); SIM.orderArmy!(0, 0, { kind: 'fallBack', x: 0, z: -300 });
    for (const u of unitsOf(1, 0)) state(u).state = 'routing';
    expect(() => run(SIM.S.t + 2)).not.toThrow();
  });
});
