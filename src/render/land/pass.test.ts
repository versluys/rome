// The battle for the narrow pass (pass.ts) and its ground (made.ts), without drawing.
import { beforeAll, describe, expect, it } from 'vitest';
import type { Ground } from '../../shared/battle';
import { SIM } from '../../sim';
import { SANDBOX } from '../setup';
import { siegeAsked, siegeSearch } from '../siege/setup';
import { files, list } from './fixture';
import { NARROW_PASS, passHeight } from './made';
import { ODDS, passArmies, passAsked, passSearch, passSetup } from './pass';
import { openGround } from './site';
import { groundWords } from './words';

let ground: Ground;
beforeAll(async () => { ground = (await openGround(passSetup(SANDBOX, '?pass=hold').site!, files()))!.ground; });

describe('the address of the pass', () => {
  it('names who holds it and how many come, and takes the place of a siege or a ground', () => {
    for (const hold of [true, false]) for (const odds of ODDS) { const s = passSearch('?seed=7&siege=ram&side=1&field=x', { hold, odds }); expect(passAsked(s)).toEqual({ hold, odds }); expect(s).toMatch(/^\?seed=7&pass=/); expect(siegeAsked(s)).toBeNull(); expect(siegeSearch(s, null)).toBe('?seed=7'); }
    expect(passAsked('?pass')).toEqual({ hold: true, odds: 1.5 }); expect(passAsked('?pass=hold&foe=40')).toEqual({ hold: true, odds: 1.5 }); for (const s of ['', '?pass=off', '?siege=ram']) expect(passAsked(s)).toBeNull();
  });
  it('makes the battle, and leaves the sandbox alone without it', () => {
    expect(passSetup(SANDBOX, '?seed=1')).toBe(SANDBOX); expect([passSetup(SANDBOX, '?pass=hold').me, passSetup(SANDBOX, '?pass=storm').me]).toEqual([0, 1]);
    expect(groundWords(passSetup(SANDBOX, '?pass=hold').site!)).toEqual({ place: 'The Narrow Pass', tip: 'Rock closes in on both sides, so a few men can hold many.' });
  });
});
describe('the ground of the pass', () => {
  it('is no real place: the list of the fields does not have it', () => { expect(list.fields.map(f => f.id)).not.toContain(NARROW_PASS.id); });
  it('has one gap 25 m wide, and the ledges beside it are reached from the south only', () => {
    SIM.init({ seed: 1, ground, armies: passArmies(1) }); const S = SIM.S as unknown as { land: { shut: Uint8Array; n: number; half: number; limit: number } }, L = S.land, shut = (x: number, z: number): boolean => L.shut[((z + L.half) / 5) * L.n + (x + L.half) / 5] === 1;
    expect(L.limit).toBe(20); // the steepest a formation walks did not have to be raised to let them meet
    const open = (z: number, from = -300, to = 300): number[] => { const out: number[] = []; for (let x = from; x <= to; x += 5) if (!shut(x, z)) out.push(x); return out; };
    for (let z = -40; z >= -180; z -= 10) expect(open(z, -20, 20), String(z)).toEqual([-10, -5, 0, 5, 10]);
    expect(open(-30)).toEqual(expect.arrayContaining([0])); for (const x of open(-30)) expect(Math.abs(x)).toBeLessThan(25); // the only way from the north
    for (const s of [-1, 1]) for (const z of [-50, -80, -110, -140, -170, -200, -230]) expect(shut(40 * s, z), `${40 * s},${z}`).toBe(false);
    expect(passHeight(40, -70) - passHeight(0, -70)).toBeGreaterThan(9);
  });
});
describe('the battle for the pass', () => {
  it('missile troops stay on their ledges without an order, and shoot at the men who are stuck in the gap', () => {
    SIM.init({ seed: 4, ground, armies: passArmies(1.25) }); SIM.setAI(0, false); SIM.setAI(1, true); SIM.start(); const mine = (SIM.S.units as unknown as (typeof SIM.S.units[number] & { kills: number; fireTarget: { engaged: boolean } | null })[]).filter(u => u.side === 0 && u.T.mis), from = mine.map(u => [u.mx, u.mz] as const); let stuck = 0;
    while (SIM.S.t < 200 && !SIM.S.over) { SIM.step(); for (const u of mine) if (u.fireTarget?.engaged) stuck++; if (SIM.S.tick % 30 === 0) mine.forEach((u, i) => { if (u.state === 'ready') expect(Math.hypot(u.mx - from[i]![0], u.mz - from[i]![1]), `${u.name} at ${SIM.S.t}`).toBeLessThan(8); }); }
    expect(stuck).toBeGreaterThan(0); const all = SIM.S.units.filter(u => u.side === 1).reduce((n, u) => n + u.killed, 0), shot = mine.reduce((n, u) => n + u.kills, 0); console.log(`${shot} of ${all} killed by missiles`); expect(shot).toBeGreaterThan(all / 2);
  }, 60000);
  it('the computer keeps its missile troops on the ledges too', () => {
    SIM.init({ seed: 4, ground, armies: passArmies(1.5) }); SIM.setAI(0, true); SIM.setAI(1, true); SIM.start(); while (SIM.S.t < 90) SIM.step();
    for (const u of SIM.S.units.filter(u => u.side === 0 && u.T.mis && u.state === 'ready')) { expect(Math.abs(u.mx), u.name).toBeGreaterThan(30); expect(u.mz, u.name).toBeGreaterThan(-175); }
  }, 60000);
});
describe('the armies at the pass', () => {
  it('stand where they were put, nobody on the rock, and the clans bring as many as asked', () => {
    const men: number[] = [];
    for (const odds of ODDS) {
      const armies = passArmies(odds); SIM.init({ seed: 1, ground, armies }); const L = (SIM.S as unknown as { land: { shut: Uint8Array; n: number } }).land;
      for (const u of SIM.S.units) for (const s of u.soldiers) expect(L.shut[Math.round((s.z + 320) / 5) * L.n + Math.round((s.x + 320) / 5)], u.name).toBe(0);
      for (const [i, u] of SIM.S.units.filter(u => u.side === 0).entries()) expect(Math.hypot(u.mx - armies[0].units[i]!.x!, u.mz - armies[0].units[i]!.z!), u.name).toBeLessThan(3);
      const names = armies[1].units.map(u => u.n); expect(new Set(names).size).toBe(names.length); men.push(SIM.S.units.filter(u => u.side === 1).reduce((n, u) => n + u.n, 0));
    }
    men.forEach((n, i) => expect(Math.abs(n / men[0]! - ODDS[i]!)).toBeLessThan(0.1));
  });
});
