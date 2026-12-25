// Water (issue #229, rule 3; Eric): "Deep water blocks. Fords slow men and break up their formation, so a crossing under attack is dangerous."
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { decodeGreyPng } from '../../src/render/map/png16';
import type { ArmySpec, BattleConfig, Ground, Unit } from '../../src/shared/battle';
import type { BattlefieldsFile } from '../../src/shared/hexmap';
import { SIM, cutGround, type FieldBox } from '../../src/sim';
import { FORD_BREAK } from '../../src/sim/battle';
import { readGround, steepAt, wetAt, type Land } from '../../src/sim/ground';

interface Inner extends Unit { engaged: boolean; wade: number; coh: number; pContactN: number; files: number; cx: number; cz: number; order: { kind: string } }
const units = (side?: number) => (SIM.S.units as unknown as Inner[]).filter(u => side === undefined || u.side === side);
const killed = (side: number) => units(side).reduce((n, u) => n + u.killed, 0);
const depth = (x: number, z: number) => wetAt((SIM.S as unknown as { land: Land }).land, x, z);
/** Level ground with a river from edge to edge, 30 m wide with its middle at z = 0, and fords [middle, width]. */
const river = (...fords: [number, number][]): Ground => {
  const n = 129, water: number[] = [];
  for (let j = 0; j < n; j++) for (let i = 0; i < n; i++) water.push(Math.abs(320 - j * 5) > 15 ? 0 : fords.some(([x, w]) => Math.abs(i * 5 - 320 - x) <= w / 2) ? 1 : 2);
  return { n, cell: 5, height: water.map(() => 0), water };
};
const WADE = river([0, 640]), ONE = river([0, 40]), FLAT: Ground = { n: 129, cell: 5, height: WADE.height };
const army = (ts: string[], z: number, stand = false): ArmySpec => ({ name: 'army', captain: '', stand, units: ts.map((t, i) => ({ t, n: `${t} ${i}`, x: (i - (ts.length - 1) / 2) * 40, z })) });
const foot = (n: number) => Array.from({ length: n }, () => 'heavy');
const begin = (cfg: BattleConfig, ai0 = false, ai1 = false) => { SIM.init(cfg); SIM.setAI(0, ai0); SIM.setAI(1, ai1); SIM.start(); };
const run = (seconds: number, each?: () => boolean | void) => { while (!SIM.S.over && SIM.S.t < seconds) { SIM.step(); if (each?.()) return true; } return false; };
/** A march, also after the battle is over: a single man far away is soon frightened. */
const march = (seconds: number, each?: () => boolean | void) => { const end = SIM.S.t + seconds; while (SIM.S.t < end) { SIM.step(); if (each?.()) return; } };

describe('water on the ground', () => {
  const dir = join(__dirname, '../../data/hex/battlefields'), file = JSON.parse(readFileSync(join(dir, 'index.json'), 'utf8')) as BattlefieldsFile;
  const picture = (name: string) => { const b = readFileSync(join(dir, name)); return decodeGreyPng(b.buffer.slice(b.byteOffset, b.byteOffset + b.length) as ArrayBuffer); };
  /** A real field, with fords given as places of the battle: [x, z, radius]. */
  const field = async (id: string, fords?: [number, number, number][], own?: FieldBox) => {
    const f = file.fields.find(x => x.id === id)!, box = own ?? f.box, h = await picture(f.height), c = await picture(f.coverMap);
    const k = box.sizeM / 640, t = box.facing * Math.PI / 180, s = Math.sin(t), q = Math.cos(t);
    const list = fords?.map(([x, z, r]) => ({ x: box.x + (x * q + z * s) * k, y: box.y + (z * q - x * s) * k, r: r * k }));
    return cutGround({ id, n: h.width, cellM: f.cellM, heightStepM: f.heightStepM, height: h.data, cover: Array.from(c.data, v => Math.round(v / file.meta.codeStep)), ...(list && { fords: list }) }, box, SIM.HALF);
  };
  const count = (g: Ground, v: number) => (g.water ?? []).filter(w => w === v).length;
  it('is deep outside the fords of the field, and all of it can be waded where a field has no list of fords', async () => {
    const deep = await field('redding-ford', []), ford = await field('redding-ford', [[-60, -5, 25]]), any = await field('redding-ford');
    expect(count(deep, 2)).toBeGreaterThan(1000); expect(count(deep, 1)).toBe(0);
    expect(count(ford, 1)).toBeGreaterThan(30); expect(count(ford, 1)).toBeLessThan(90); // a circle of 25 m in the battle holds 79 points
    expect(count(any, 2)).toBe(0); expect(count(any, 1)).toBe(count(deep, 2));
    expect((await field('sutter-buttes', [], { ...file.fields.find(x => x.id === 'grapevine')!.box, x: 0, y: 0, sizeM: 300 })).water).toBeUndefined(); // no water, no list
  });
  it('never keeps the armies apart: with no ford at all it can be waded where the way through it is shortest, and only there', () => {
    const L = readGround(river(), 320, [[-20, -110], [60, 110]])!, fords = [...L.wet!].filter(v => v === 1).length;
    expect(fords).toBeGreaterThan(20); expect(fords).toBeLessThan(120); expect(L.limit).toBe(20);
    expect(wetAt(L, 250, 0)).toBe(2); expect(steepAt(L, 250, 0)).toBe(true);
    expect([...readGround(river(), 320, [[-20, -110], [60, -200]])!.wet!].includes(1)).toBe(false); // both on one bank: nobody has to cross
  });
  it.each([['redding-ford', [[-60, -5, 25], [150, -40, 25]], undefined], ['kern-bend', [[60, 8, 25]], undefined], ['iron-canyon', undefined, { x: -600, y: -500, sizeM: 1500, facing: 90 }], ['iron-canyon', [], { x: -600, y: -500, sizeM: 1500, facing: 90 }]] as [string, [number, number, number][] | undefined, FieldBox | undefined][])(
    '%s: a battle between two computers ends, nobody stands about, and it replays', async (id, fords, box) => {
      const ground = await field(id, fords, box); expect(ground.water!.some(w => w > 0)).toBe(true);
      begin({ seed: 1, ground }, true, true); let quiet = 0, longest = 0;
      run(1500, () => { if (SIM.S.tick % 30) return; quiet = units().some(u => u.pContactN > 0 || (u as unknown as { fireTarget: unknown }).fireTarget) ? 0 : quiet + 1; longest = Math.max(longest, quiet); });
      expect(SIM.S.over).toBe(true); expect(longest).toBeLessThan(60);
      const hash = SIM.hash(), log = [...SIM.S.orderLog], ticks = SIM.S.tick;
      SIM.replay({ seed: 1, ground: JSON.parse(JSON.stringify(ground)) as Ground }, log, ticks); expect(SIM.hash()).toBe(hash);
    }, 60_000);
});

describe('deep water blocks', () => {
  it('a unit sent over a river goes round by the ford, every man of it, and an order into the water ends on the bank', () => {
    begin({ seed: 1, ground: ONE, armies: [army(['heavy'], -60), { ...army(['archer'], 300), units: [{ t: 'archer', n: 'a', x: 300, z: 300, men: 1 }] }] });
    const u = units(0)[0]!; let deep = 0, mid = 999;
    SIM.orderMove([u], 150, 80, false);
    march(400, () => { for (const s of u.soldiers) if (depth(s.x, s.z) === 2) deep++; if (Math.abs(u.cz) < 3) mid = Math.max(Math.abs(u.cx), mid === 999 ? 0 : mid); return u.order.kind === 'hold'; });
    expect(deep).toBeLessThan(30); /* one man for one second: he who has lost his unit may swim */ expect(mid).toBeLessThan(20); expect(Math.hypot(u.mx - 150, u.mz - 80)).toBeLessThan(6);
    SIM.orderMove([u], 150, 5, false); march(120, () => u.order.kind === 'hold');
    expect(u.cz).toBeGreaterThan(17); expect(u.cz).toBeLessThan(30);
    expect(SIM.tooSteep(150, 0)).toBe(false); // it is water, not a cliff
  });
  it('a march that ends in a ford is done when the unit is there', () => {
    begin({ seed: 1, ground: ONE, armies: [army(['heavy'], -60), { ...army(['archer'], 300), units: [{ t: 'archer', n: 'a', x: 300, z: 300, men: 1 }] }] });
    const u = units(0)[0]!; SIM.orderMove([u], 0, 0, false); march(120, () => u.order.kind === 'hold');
    expect(u.order.kind).toBe('hold'); expect(Math.hypot(u.cx, u.cz)).toBeLessThan(2); // it stayed on the march for ever, and the computer gives such a unit no new order
  });
  it('men in flight swim it, so nobody is stuck on the wrong bank', () => {
    begin({ seed: 1, ground: ONE, armies: [army(['heavy', 'heavy'], -200), { ...army(foot(3), 0), units: [60, 100, 140].map((x, i) => ({ t: 'heavy', n: `h${i}`, x, z: -60 })) }] }, true, true);
    run(900); expect(SIM.S.over).toBe(true); const s = SIM.S.t, lost = units().filter(u => u.state === 'routing' && u.side === 1);
    for (let i = 0; i < 30 * 200; i++) SIM.step();
    expect(SIM.S.t).toBeGreaterThan(s); for (const u of lost) expect(u.soldiers.filter(m => m.alive && depth(m.x, m.z) === 2).length).toBe(0);
  }, 60_000);
});

describe('a ford', () => {
  it('halves the speed, loosens the ranks and breaks up a phalanx; on dry land they close again', () => {
    const cross = (ground: Ground, t: string) => {
      begin({ seed: 1, ground, armies: [army([t], -25), { ...army(['archer'], 300), units: [{ t: 'archer', n: 'a', x: 300, z: 300, men: 1 }] }] });
      const u = units(0)[0]!; let coh = 1, form = 'normal', wade = 0; if (t !== 'heavy') SIM.setSpecial([u], true); SIM.orderMove([u], 0, 25, false);
      march(200, () => { coh = Math.min(coh, u.coh); wade = Math.max(wade, u.wade); if (u.wade > FORD_BREAK) { if (t !== 'heavy') SIM.setSpecial([u], true); form = u.form; } return u.order.kind === 'hold'; });
      const t0 = SIM.S.t; march(40); return { t: t0, coh, form, wade, after: u.coh };
    };
    const dry = cross(FLAT, 'heavy'), wet = cross(WADE, 'heavy');
    expect(wet.t).toBeGreaterThan(dry.t * 1.4); expect(wet.wade).toBeGreaterThan(0.9);
    expect(dry.coh).toBeGreaterThan(0.95); expect(wet.coh).toBeLessThan(0.4); expect(wet.after).toBeGreaterThan(0.9);
    expect(cross(WADE, 'cl_ward').form).toBe('normal');
  });
  const duel = (a: string, ground: Ground, seeds: number) => {
    let lost = 0, taken = 0, wins = 0;
    for (let seed = 1; seed <= seeds; seed++) {
      begin({ seed, matchup: true, ground, armies: [army([a], -60), army(['heavy'], 20.7)] });
      SIM.orderAttack(units(0), units(1)[0]!); run(700); lost += killed(0); taken += killed(1); if (SIM.S.winner === 0) wins++;
    }
    return { lost, taken, wins };
  };
  it('makes a crossing under attack dangerous: the men on the bank win, and no charge comes out of the water', () => {
    const flat = duel('heavy', FLAT, 6), wet = duel('heavy', WADE, 6);
    expect(wet.lost / wet.taken).toBeGreaterThan(1.3 * flat.lost / flat.taken); expect(wet.wins).toBeLessThanOrEqual(1);
    expect(duel('rr_horse', WADE, 8).taken).toBeLessThan(0.75 * duel('rr_horse', FLAT, 8).taken);
  }, 120_000);
  it('the men on the bank keep their feet dry, and those in the water cannot shove them off it', () => {
    begin({ seed: 1, matchup: true, ground: WADE, armies: [army(['heavy'], -60), army(['heavy'], 20.7)] });
    const b = units(1)[0]!; SIM.orderAttack(units(0), b); let wade = 0, far = 0;
    run(130, () => { wade = Math.max(wade, b.wade); far = Math.max(far, Math.abs(b.cz - 20.7)); });
    expect(b.engaged).toBe(true); expect(wade).toBeLessThan(0.1); expect(far).toBeLessThan(3);
  });
});

describe('the computer at a river', () => {
  it('holds the bank with a standing army, right behind the water, and makes the crossing dear', () => {
    let paid = 0, open = 0;
    for (const [ground, add] of [[ONE, (n: number) => { paid += n; }], [FLAT, (n: number) => { open += n; }]] as const) for (const seed of [1, 2, 3]) {
      begin({ seed, ground, armies: [army(foot(4), -110), army(foot(2), 110, true)] }, true, true);
      if (ground === ONE) { run(60); for (const u of units(1)) { expect(u.cz).toBeGreaterThan(17); expect(u.cz).toBeLessThan(26); expect(u.wade).toBe(0); } }
      run(1200); expect(SIM.S.over).toBe(true); add(killed(0) / killed(1) / 3);
    }
    expect(paid).toBeGreaterThan(open * 1.3);
  }, 60_000);
  it('takes the ford that nobody watches, if it has one', () => {
    begin({ seed: 1, ground: river([0, 40], [130, 40]), armies: [army(foot(2), -110), army(foot(3), 110)] }, false, true);
    units(0).forEach((u, i) => SIM.orderMove([u], i * 26 - 13, -20.7, true)); let there = 0, here = 0;
    run(400, () => { for (const u of units(1)) if (u.wade > 0.5 && !units(0).some(o => o.engaged)) { if (u.mx > 80) there++; else here++; } return units(0).some(u => u.engaged); });
    expect(there).toBeGreaterThan(here);
  });
  it.each([['holds the other bank', true], ['does nothing at all', false]])('does not freeze when the player %s', (_, bank) => {
    begin({ seed: 1, ground: ONE, armies: [army(foot(3), -110), army(foot(3), 110)] }, false, true);
    if (bank) units(0).forEach((u, i) => SIM.orderMove([u], (i - 1) * 26, -20.7, true));
    expect(run(260, () => units(1).some(u => u.engaged))).toBe(true); expect(SIM.S.t).toBeGreaterThan(100); // it first waits for him to come
    run(1200); expect(SIM.S.over).toBe(true);
  }, 60_000);
});
