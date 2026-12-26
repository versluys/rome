// Spiral 1 of the sound phase (#272): charges, breaks, missiles, the wounded, hooves and wind, measured
// where the player hears them. The engine is the real one; only the browser under it is a stand-in, and
// its files have the lengths and loudness the Sound Designer was asked for.
import { beforeAll, describe, expect, it } from 'vitest';
import { SIM } from '../../src/sim';
import { viewOf, type BattleStateView, type SoldierView, type UnitView } from '../../src/render/sim-view';
import { earOf, LIMITS } from '../../src/audio/battle';
import { BattleListener } from '../../src/audio/battle-listener';
import { SoundEngine, type Moment, type PlayOptions, type SoundOut } from '../../src/audio/engine';
import { BIG, BOW, BREAK, CROWD, FEET, FLIGHT, HIT, HOOVES, JAVELIN, LAND, LOOPS, MURMUR, NEAR, PAIN, PASS, ROAR, SORTS, WIND, type Ear } from '../../src/audio/mix';
import { SoundSettings } from '../../src/audio/settings';
import { FakeContext, settle } from './fakes';

/** Seconds of the longest files asked for in #272, and of the ones that are there. */
const LONG: Record<string, number> = { [HIT]: 1.6, [BREAK]: 3, [ROAR]: 3, [BOW]: 0.9, [JAVELIN]: 0.7, [PASS]: 0.7, [LAND]: 0.6, [PAIN]: 1.2, [NEAR]: 0.7, [CROWD]: 14, [FEET]: 16, [MURMUR]: 16, [HOOVES]: 16, [FLIGHT]: 16, [WIND]: 30 };
const CUES = Object.fromEntries(Object.keys(SORTS).map(c => [c, [`${c}.mp3`]]));
async function rig(limits: { readonly cap: number; readonly blows: number }, cues: Record<string, string[]> = CUES) {
  const ctx = new FakeContext('size');
  const engine = new SoundEngine(cues, new SoundSettings(null), limits.cap, LOOPS, { open: () => ctx as unknown as AudioContext, resolve: p => p, fetchBytes: url => Promise.resolve(new ArrayBuffer(Math.round(10 * LONG[url.replace('.mp3', '')]!))) });
  engine.wake(); await settle();
  return { ctx, engine, listener: new BattleListener(engine, limits.blows) };
}
type Rig = Awaited<ReturnType<typeof rig>>;

const drone = (x: number, z: number, radius: number, beta = 1.12): Ear => earOf({ cam: { target: { x, z }, radius, alpha: -Math.PI / 2, beta } });
const middle = (us: readonly UnitView[]): [number, number] => { let n = 0, x = 0, z = 0; for (const u of us) { n += u.n; x += u.mx * u.n; z += u.mz * u.n; } return n ? [x / n, z / n] : [0, 0]; };
/** The four places the player listens from. All look north. */
const VIEWS: Record<string, (S: BattleStateView) => Ear> = {
  opening: () => drone(0, -95, 115),
  'close up': S => { const f = S.units.filter(u => u.engaged); const [x, z] = middle(f.length ? f : S.units.filter(u => u.side === 0 && u.n > 0)); return drone(x, z, 35); },
  'first person': S => { const u = S.units.find(o => o.T.key === 'heavy' && o.state === 'ready' && o.n > 0) ?? S.units.find(o => o.n > 0)!, m = u.soldiers.find(s => s.alive); return { x: m?.x ?? 0, y: 1.1, z: (m?.z ?? 0) - 1, fx: 0, fz: 1, h: 2 }; },
  highest: () => drone(0, -95, 520, 1.12),
};
const right = (e: Ear, x: number, z: number): number => (x - e.x) * e.fz - (z - e.z) * e.fx;
const mid = (l: readonly number[]): number => [...l].sort((a, b) => a - b)[l.length >> 1] ?? NaN;
const low = (l: readonly number[]): number => Math.min(...l);
const n1 = (v: number): string => (Number.isFinite(v) ? v.toFixed(1) : '-');

describe('whole battles, heard from four places', () => {
  type Heard = Moment & { seed: number; t: number; right: number; off: number };
  const got: Record<string, { moments: Heard[]; loops: Record<string, number[]>; rig: Rig }> = {};
  const truth = { breaks: 0, charges: 0 };

  beforeAll(async () => {
    for (const v of Object.keys(VIEWS)) got[v] = { moments: [], loops: {}, rig: await rig(LIMITS.desktop) };
    for (const seed of [3, 7, 11]) {
      const S = viewOf(SIM.init({ seed })); SIM.setAI(0, true); SIM.setAI(1, true); SIM.start();
      const state = S.units.map(u => u.state as string), surge = new Map<SoldierView, number>();
      for (let f = 0; !S.over && f < 400 * 30; f++) {
        SIM.step(SIM.DT);
        const broke = S.units.filter((u, i) => { const b = u.state === 'routing' && state[i] === 'ready'; state[i] = u.state; return b; });
        const struck = S.units.filter(u => u.T.mounted).flatMap(u => u.soldiers).filter(s => { const b = s.surge > 0 && !((surge.get(s) ?? 0) > 0); surge.set(s, s.surge); return b; });
        truth.breaks += broke.length; truth.charges += struck.length;
        for (const [name, at] of Object.entries(VIEWS)) {
          const g = got[name]!, r = g.rig, ear = at(S), last = r.engine.moments.at(-1);
          r.listener.frame(S, ear, SIM.DT, true); r.ctx.pass(SIM.DT);
          for (const m of r.engine.moments.slice(last ? r.engine.moments.indexOf(last) + 1 : 0)) {
            const from = m.cue === BREAK ? broke.map(u => right(ear, u.mx, u.mz)) : m.cue === HIT ? struck.map(s => right(ear, s.x, s.z)) : [];
            // the side it came from, of those that happened in this very tick
            const side = from.length ? from.reduce((a, b) => (Math.abs(a - m.pan * 100) < Math.abs(b - m.pan * 100) ? a : b)) : NaN;
            g.moments.push({ ...m, seed, t: S.t, right: side, off: from.length });
          }
          if (f % 15 === 0) { const h = r.engine.heard(); for (const [c, l] of Object.entries(h)) (g.loops[c] ??= []).push(l); }
        }
        S.dead.length = 0; S.newStuck.length = 0;
      }
    }
  }, 120000);

  it('a charge and a break stand clearly over what is already playing, from everywhere', () => {
    const lines: string[] = [];
    for (const [name, g] of Object.entries(got)) for (const cue of [HIT, BREAK, ROAR]) {
      const ms = g.moments.filter(m => m.cue === cue), over = ms.map(m => m.over);
      lines.push(`${name.padEnd(12)} ${cue.padEnd(12)} ${String(ms.length).padStart(3)} times, heard ${n1(mid(ms.map(m => m.lufs)))} LUFS (${n1(low(ms.map(m => m.lufs)))} to ${n1(-low(ms.map(m => -m.lufs)))}), over the rest: ${n1(mid(over))} usual, ${n1(low(over))} least`);
      if (cue === ROAR) continue;
      expect(ms.length, `${name} ${cue}`).toBeGreaterThan(30);
      expect(mid(over), `${name} ${cue}`).toBeGreaterThan(5); // 6 is clearly louder
      expect(low(over), `${name} ${cue}`).toBeGreaterThan(-3); // the last ragged few of a beaten army
    }
    for (const [name, g] of Object.entries(got)) lines.push(`${name.padEnd(12)} usual/loudest: ${Object.entries(g.loops).sort((a, b) => mid(b[1]) - mid(a[1])).map(([c, l]) => `${c} ${n1(mid(l))}/${n1(-low(l.map(v => -v)))}`).join(', ')}`);
    console.info(`[sound] ${truth.charges} riders struck home, ${truth.breaks} times a unit broke\n${lines.join('\n')}`);
  });

  it('they come from the side where they happen', () => {
    let seen = 0;
    for (const [name, g] of Object.entries(got)) for (const m of g.moments) {
      if (!m.off || Math.abs(m.right) < 15) continue;
      seen++; expect(Math.sign(m.pan), `${name} ${m.cue} at ${m.t.toFixed(1)} s, ${m.right.toFixed(0)} m to the right`).toBe(Math.sign(m.right));
      if (name === 'opening' && Math.abs(m.right) > 60) expect(Math.abs(m.pan)).toBeGreaterThan(0.3); // clearly off the middle
    }
    expect(seen).toBeGreaterThan(150);
  });
});

// ---------- small scenes ----------
type Man = { alive: boolean; state: string; x: number; z: number; vx: number; vz: number; lunge: number; surge: number; down: number; mcd: number; phase: number; fled: boolean; u: unknown };
interface Fake { side: 0 | 1; T: Record<string, unknown>; state: string; order: { kind: string }; engaged: boolean; n: number; mx: number; mz: number; files: number; curFiles: number; soldiers: Man[] }
const FOOT = { cls: 'inf', walk: 2.1, run: 4.3, rk: 1.3 }, HORSE = { cls: 'cav', mounted: true, walk: 3, run: 8, rk: 3.2 }, ARCHER = { cls: 'archer', walk: 2.1, run: 4.3, rk: 1.3, mis: { kind: 0, reload: 5.2 } };
function unit(side: 0 | 1, T: Record<string, unknown>, n: number, x: number, z: number, vz = 0, order = 'hold'): Fake {
  const u: Fake = { side, T, state: 'ready', order: { kind: order }, engaged: false, n, mx: x, mz: z, files: 10, curFiles: 10, soldiers: [] };
  for (let i = 0; i < n; i++) u.soldiers.push({ alive: true, state: 'form', x: x + (i % 10) - 4.5, z, vx: 0, vz, lunge: 0, surge: 0, down: 0, mcd: 1, phase: (i * 0.37) % 6.28, fled: false, u });
  return u;
}
class Scene {
  readonly S: { t: number; units: Fake[]; soldiers: Man[]; dead: Man[]; newStuck: object[]; proj: object[]; aiSides: [boolean, boolean]; started: boolean };
  readonly calls: { cue: string; at: number; o: PlayOptions }[] = []; readonly beds: Record<string, number> = {};
  readonly out: SoundOut = { play: (cue, o) => { this.calls.push({ cue, at: this.S.t, o }); return true; }, bed: (c, g) => { this.beds[c] = g; }, silence: () => { for (const c of Object.keys(this.beds)) this.beds[c] = 0; } };
  readonly listener = new BattleListener(this.out, 14);
  constructor(units: Fake[], readonly ear: Ear = { x: 0, y: 1.7, z: 0, fx: 0, fz: 1 }) { this.S = { t: 0, units, soldiers: units.flatMap(u => u.soldiers), dead: [], newStuck: [], proj: [], aiSides: [false, true], started: true }; }
  /** Real seconds, the speed of the battle, and what happens before each frame. */
  run(seconds: number, each: (t: number) => void = () => undefined, speed = 1, live = true, out = this.listener): this {
    for (let k = Math.round(seconds * 30); k > 0; k--) {
      if (live) { this.S.t += speed / 30; for (const s of this.S.soldiers) { s.x += s.vx * speed / 30; s.z += s.vz * speed / 30; s.lunge = Math.max(0, s.lunge - speed / 12); } for (const u of this.S.units) { u.mz += (u.soldiers[0]?.vz ?? 0) * speed / 30; } }
      each(this.S.t); out.frame(this.S as unknown as BattleStateView, this.ear, 1 / 30, live); this.S.dead.length = this.S.newStuck.length = 0;
    }
    return this;
  }
  count(cue: string): number { return this.calls.filter(c => c.cue === cue).length; }
}

describe('a charge', () => {
  it('roars once, the hooves swell as it comes, and it goes home in one heavy blow', () => {
    const riders = unit(0, HORSE, 40, 0, -100, 8, 'attack'), foot = unit(1, FOOT, 80, 0, 60), s = new Scene([riders, foot], { x: 0, y: 51, z: -198, fx: 0, fz: 1 });
    const alone = new Scene([unit(0, HORSE, 40, 0, -100, 8)], s.ear); // the same ride with nobody there
    s.run(4); alone.run(4); expect(s.count(ROAR)).toBe(0); expect(s.beds[HOOVES]).toBeCloseTo(alone.beds[HOOVES]!, 5);
    s.run(14.2); alone.run(14.2); expect(s.count(ROAR)).toBe(1); expect(s.count(HIT)).toBe(0);
    expect(20 * Math.log10(s.beds[HOOVES]! / alone.beds[HOOVES]!)).toBeGreaterThan(2);
    // the riders strike one after another over two seconds, as they do in a battle
    s.run(2, t => { const i = Math.floor((t * 20) % 40); riders.engaged = true; Object.assign(riders.soldiers[i]!, { surge: 5, lunge: 1 }); for (const m of riders.soldiers.slice(0, 20)) m.vz = 2; });
    expect(s.count(HIT)).toBe(1); expect(s.calls.find(c => c.cue === HIT)!.o.stepBack).toBeGreaterThan(8);
  });
  it('is louder the more riders drive in, and a pair of riders is no charge', () => {
    const gain = (n: number): number => { const u = unit(0, HORSE, n, 0, 100, 8), s = new Scene([u]); s.run(0.5); s.run(0.2, () => { u.soldiers[0]!.surge = 5; }); return s.calls.find(c => c.cue === HIT)?.o.gain ?? 0; };
    expect(gain(2)).toBe(0); expect(gain(40)).toBeGreaterThan(gain(12) * 1.3);
  });
  it('horses that walk are not a gallop, and one that has only just struck does not count again', () => {
    const u = unit(0, HORSE, 40, 0, 30, 3), s = new Scene([u]); s.run(2); expect(s.beds[HOOVES]).toBe(0); expect(s.beds[FEET]).toBeGreaterThan(0);
    for (const m of u.soldiers) m.vz = 8;
    s.run(5); expect(s.beds[HOOVES]).toBeGreaterThan(0.3); expect(s.beds[FEET]).toBeLessThan(0.05);
  });
  it('foot shout when they start to run at the enemy, not when they walk', () => {
    const a = unit(0, FOOT, 80, 0, 0, 2.1, 'attack'), b = unit(1, FOOT, 80, 0, 40), s = new Scene([a, b]);
    s.run(5); expect(s.count(ROAR)).toBe(0);
    for (const m of a.soldiers) m.vz = 4.3;
    s.run(3); expect(s.count(ROAR)).toBe(1);
  });
});

describe('a break', () => {
  const field = (n = 1) => { const us = Array.from({ length: n }, (_, i) => unit(0, FOOT, 60, i % 2 ? 90 : -90, 0)); return { us, s: new Scene(us, { x: 0, y: 51, z: -198, fx: 0, fz: 1 }) }; };
  const breaks = (u: Fake): void => { u.state = 'routing'; for (const m of u.soldiers) { m.state = 'rout'; m.vz = -4; } };
  it('sounds once, from its side, and the men who run are heard after it', () => {
    const { us, s } = field(2); s.run(1); breaks(us[1]!); s.run(1 / 30); expect(s.count(BREAK)).toBe(1); expect(s.calls.at(-1)!.o.pan).toBeGreaterThan(0.3);
    s.run(3); expect(s.count(BREAK)).toBe(1); expect(s.beds[FLIGHT]).toBeGreaterThan(0);
  });
  it('is louder on his own side, and a unit that breaks again at once was never back', () => {
    const { us, s } = field(2); us[1]!.side = 1; s.run(1); breaks(us[0]!); s.run(4); breaks(us[1]!); s.run(1);
    const [own, theirs] = s.calls.filter(c => c.cue === BREAK); expect(own!.o.gain).toBeGreaterThan(theirs!.o.gain * 1.1);
    us[0]!.state = 'ready'; s.run(1); us[0]!.state = 'routing'; s.run(1); expect(s.count(BREAK)).toBe(2);
    us[0]!.state = 'ready'; s.run(12); us[0]!.state = 'routing'; s.run(1); expect(s.count(BREAK)).toBe(3);
  });
  it('a whole army breaking at once is a few breaks, one after another', () => {
    const { us, s } = field(10); s.run(1); us.forEach(breaks); s.run(1);
    expect(s.count(BREAK)).toBeGreaterThanOrEqual(3); expect(s.count(BREAK)).toBeLessThanOrEqual(5);
    const d = s.calls.filter(c => c.cue === BREAK).map(c => c.o.delay!); for (let i = 1; i < d.length; i++) expect(d[i]! - d[i - 1]!).toBeGreaterThan(0.5);
  });
  it('is not heard for what happened before he joined, or while the battle did not run', () => {
    const { us, s } = field(3); breaks(us[0]!); s.run(1); expect(s.count(BREAK)).toBe(0);
    s.run(0.2, undefined, 1, false); breaks(us[1]!); s.run(0.2, undefined, 1, false); s.run(1); expect(s.count(BREAK)).toBe(0);
    breaks(us[2]!); s.run(1); expect(s.count(BREAK)).toBe(1);
  });
});

describe('missiles and the wounded', () => {
  it('a volley of one unit is one sound, louder with more men, and fast speed adds none', () => {
    const count = (speed: number): number => { const u = unit(0, ARCHER, 40, 0, 20), s = new Scene([u]); s.run(8, t => { for (const [i, m] of u.soldiers.entries()) { m.mcd -= speed / 30; if (m.mcd <= 0) m.mcd = 4 + (i % 10) / 4; } void t; }, speed); return s.count(BOW); };
    const once = new Scene([unit(0, ARCHER, 40, 0, 20)]); once.run(0.5); for (const m of once.S.soldiers) m.mcd = 5; once.run(1); expect(once.count(BOW)).toBe(1);
    expect(count(1)).toBeGreaterThan(1); expect(count(4)).toBeLessThanOrEqual(12);
  });
  it('an arrow is heard once as it goes by his head, and not when it passes far off', () => {
    const s = new Scene([unit(0, FOOT, 1, 50, 0)]), near = { x: 2, y: 2, z: -40, vx: 0, vy: 0, vz: 38, kind: 0 }, far = { ...near, x: 20 };
    s.S.proj.push(near, far); s.run(3, () => { near.z += 38 / 30; far.z += 38 / 30; });
    expect(s.count(PASS)).toBe(1); expect(s.calls.find(c => c.cue === PASS)!.o.pan).toBeGreaterThan(0);
  });
  it('arrows are heard where they land near him, each once even if the list is not emptied', () => {
    const s = new Scene([unit(0, FOOT, 1, 50, 0)]); s.run(1); const list = s.S as { newStuck: object[] };
    s.run(1 / 30, () => { list.newStuck.push({ x: 5, y: 0, z: 5, kind: 0 }, { x: 300, y: 0, z: 5, kind: 0 }); }); expect(s.count(LAND)).toBe(1);
    const kept = [{ x: 5, y: 0, z: 5, kind: 0 }]; for (let i = 0; i < 30; i++) { list.newStuck = [...kept]; s.listener.frame(s.S as unknown as BattleStateView, s.ear, 1 / 30, true); }
    expect(s.count(LAND)).toBeLessThanOrEqual(2);
  });
  it('some of the men who fall near him cry out, never all, and a massacre is no chorus', () => {
    const u = unit(0, FOOT, 400, 0, 0), s = new Scene([u], { x: 0, y: 1.7, z: -5, fx: 0, fz: 1 }); u.soldiers.forEach((m, i) => { m.x = (i * 7) % 40 - 20; });
    let next = 0; s.run(20, () => { for (let k = 0; k < (next < 400 ? 1 : 0); k++) { const m = u.soldiers[next++]!; m.alive = false; s.S.dead.push(m); } });
    const cries = s.calls.filter(c => c.cue === PAIN); expect(cries.length).toBeGreaterThan(3); expect(cries.length).toBeLessThan(26);
    expect(mid(cries.slice(-4).map(c => c.o.gain))).toBeLessThan(mid(cries.slice(0, 4).map(c => c.o.gain)));
    const two = new Scene([unit(0, FOOT, 40, 0, 3)]); two.run(1); two.run(1 / 30, () => { two.S.dead.push(...two.S.soldiers); }); expect(two.count(PAIN)).toBe(1); // all from one spot
    const fled = new Scene([unit(0, FOOT, 40, 0, 3)]); fled.run(1); for (const m of fled.S.soldiers) m.fled = true; fled.run(1 / 30, () => { fled.S.dead.push(...fled.S.soldiers); }); expect(fled.count(PAIN)).toBe(0);
  });
});

describe('the order of the mix', () => {
  it('at the opening view: a charge, a break, the clash, hooves, the march, the wind', async () => {
    const at = { x: 0, y: 51, z: -198, fx: 0, fz: 1 };
    const heard = async (units: Fake[], seconds: number, then?: (s: Scene) => void) => {
      const { ctx, engine, listener } = await rig(LIMITS.desktop), s = new Scene(units, at); s.run(seconds, () => ctx.pass(1 / 30), 1, true, listener); then?.(s); s.run(1 / 30, undefined, 1, true, listener); ctx.pass(0.05); return { ...engine.heard(), moments: engine.moments } as Record<string, number> & { moments: Moment[] };
    };
    const fight = (n: number): Fake => { const u = unit(1, FOOT, n, 0, 5); u.engaged = true; for (const m of u.soldiers) m.state = 'fight'; return u; };
    const order: [string, number][] = [
      ['charge', (await heard([unit(0, HORSE, 40, 0, 5, 8), fight(150)], 20, s => { for (const m of s.S.units[0]!.soldiers) { m.z = 5; } s.S.units[0]!.soldiers[0]!.surge = 5; })).moments.at(-1)!.lufs],
      ['break', (await heard([unit(0, FOOT, 60, 0, 5), fight(150)], 20, s => { s.S.units[0]!.state = 'routing'; })).moments.at(-1)!.lufs],
      ['clash, 150 men', (await heard([fight(150)], 25))[CROWD]!],
      ['hooves, 40 riders', (await heard([{ ...unit(0, HORSE, 40, 0, -11.5, 8) }], 2))[HOOVES]!],
      ['march, 500 men', (await heard([unit(0, FOOT, 500, 0, -65, 2.1)], 5))[FEET]!],
      ['wind', (await heard([unit(0, FOOT, 1, 0, 300)], 5))[WIND]!],
    ];
    console.info(`[sound] opening view, LUFS heard: ${order.map(([n, l]) => `${n} ${l.toFixed(1)}`).join(', ')}`);
    for (let i = 1; i < order.length; i++) expect(order[i - 1]![1], order[i]![0]).toBeGreaterThan(order[i]![1] + 0.9);
  });
  it('the wind is always there, a little more from higher up, and sinks when the battle is loud', () => {
    const wind = (y: number, men: number): number => { const u = unit(0, FOOT, Math.max(1, men), 0, 0); if (men) for (const m of u.soldiers) m.state = 'fight'; return new Scene([u], { x: 0, y, z: -30, fx: 0, fz: 1 }).run(8).beds[WIND]!; };
    expect(wind(2, 0)).toBeGreaterThan(0); expect(wind(220, 0)).toBeGreaterThan(wind(2, 0) * 1.2); expect(wind(2, 200)).toBeLessThan(wind(2, 0) * 0.6); expect(wind(2, 200)).toBeGreaterThan(0);
  });
});

describe('who gives way', () => {
  it('a charge and a break always get a place, on a phone too, and never more than the limit sound at once', async () => {
    const { ctx, engine } = await rig(LIMITS.phone), o = { gain: 1, pan: 0 };
    for (const c of LOOPS) engine.bed(c, 0.5, 0);
    while (engine.play(LAND, o)) { /* fill every place */ }
    expect(engine.playing).toBe(14);
    expect(engine.play(LAND, o)).toBe(false); expect(engine.play(HIT, o)).toBe(true); expect(engine.play(BREAK, o)).toBe(true); expect(engine.play(PAIN, o)).toBe(true);
    for (let i = 0; i < 10; i++) ctx.pass(0.01);
    expect(engine.playing).toBeLessThanOrEqual(14); expect(ctx.most).toBeLessThanOrEqual(14); expect(Object.keys(engine.heard())).toEqual(expect.arrayContaining([HIT, BREAK, PAIN, ...LOOPS]));
  });
  it('in a full battle at 1x and 4x on a phone none is turned away, and 4x is no denser', async () => {
    for (const speed of [1, 4]) {
      const { ctx, engine, listener } = await rig(LIMITS.phone), S = viewOf(SIM.init({ seed: 3 })), play = engine.play.bind(engine); let lost = 0, big = 0, all = 0, frames = 0;
      engine.play = (c, o) => { const ok = play(c, o); if (ok) all++; if (SORTS[c]!.rank >= BIG) { big++; if (!ok) lost++; } return ok; };
      SIM.setAI(0, true); SIM.setAI(1, true); SIM.start();
      while (!S.over) { for (let k = 0; k < speed; k++) SIM.step(SIM.DT); listener.frame(S, VIEWS['first person']!(S), 1 / 30, true); ctx.pass(1 / 30); frames++; S.dead.length = 0; S.newStuck.length = 0; }
      console.info(`[sound] phone, first person, ${speed}x: ${big} big moments, ${lost} lost, ${(all / frames * 30).toFixed(1)} sounds a second, at most ${ctx.most} at once`);
      expect(lost).toBe(0); expect(ctx.most).toBeLessThanOrEqual(LIMITS.phone.cap); expect(all / frames * 30).toBeLessThan(20);
    }
  }, 30000);
  it('nothing steps back for a sound that is not there', async () => {
    const { [HIT]: _hit, [HOOVES]: _hooves, ...rest } = CUES, { ctx, engine } = await rig(LIMITS.desktop, rest);
    engine.bed(CROWD, 1, 0); ctx.pass(0.2); const before = engine.heard()[CROWD]!;
    expect(engine.play(HIT, { gain: 1, pan: 0, stepBack: 11 })).toBe(false); expect(() => engine.bed(HOOVES, 1, 0)).not.toThrow();
    ctx.pass(0.1); expect(engine.heard()[CROWD]).toBe(before); expect(engine.skipped).toEqual([]);
    expect(engine.play(BREAK, { gain: 1, pan: 0, stepBack: 9 })).toBe(true); ctx.pass(0.1); expect(engine.heard()[CROWD]!).toBeLessThan(before - 8); expect(engine.heard()[CROWD]!).toBeGreaterThan(before - 9.1);
    ctx.pass(3); expect(engine.heard()[CROWD]!).toBeGreaterThan(before - 0.2);
  });
});
