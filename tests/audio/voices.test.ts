// The officer speaks (#405): when, how rarely, and only for the player's own army.
import { describe, expect, it } from 'vitest';
import type { BattleStateView } from '../../src/render/sim-view';
import { ANSWER, CHARGE, CRIES, CRY_CUES, FLANK, GENERAL, HOLD, LAST, LEADER, LOST, PURSUE, VOICE, VOICES, VOLLEY, WAR_CRY, WON, type Army } from '../../src/audio/battle-cues';
import type { Field, Side } from '../../src/audio/battle-state';
import { SoundEngine, type PlayOptions } from '../../src/audio/engine';
import { CROWD, HIT, LOOPS, SORTS } from '../../src/audio/mix';
import { SoundSettings } from '../../src/audio/settings';
import { BETWEEN, LASTS, Officer, SAME_LINE, voiceGain } from '../../src/audio/voices';
import { FakeContext, settle } from './fakes';

type Man = { alive: boolean; state: string; x: number; z: number; vx: number; vz: number };
interface Fake { name: string; side: Side; T: Record<string, unknown>; state: string; waverT: number; engaged: boolean; order: { kind: string }; n: number; mx: number; mz: number; a: number; files: number; curFiles: number; soldiers: Man[] }
const FOOT = { cls: 'inf', sp: 1.15, rk: 1.35 }, HORSE = { cls: 'cav', mounted: true, sp: 2.4, rk: 3.2 }, BOWS = { cls: 'archer', mis: {}, sp: 1.5, rk: 1.7 };
/** Side 0 stands in the south and looks north. */
function unit(name: string, side: Side, x: number, z: number, T: Record<string, unknown> = FOOT, n = 80): Fake {
  return { name, side, T, state: 'ready', waverT: 0, engaged: true, order: { kind: 'hold' }, n, mx: x, mz: z, a: side ? Math.PI : 0, files: 20, curFiles: 20, soldiers: Array.from({ length: n }, (_, i) => ({ alive: true, state: 'form', x: x + (i % 20 - 9.5) * 1.15, z: z + (side ? 1 : -1) * (Math.floor(i / 20) - 1.5) * 1.35, vx: 0, vz: 0 })) };
}
const FAR: Field = { gap: Infinity, fighting: 0, share: 0, men: [400, 400] };

class Scene {
  readonly S: { seed?: number; t: number; over: boolean; winner: number; units: Fake[]; armies: { name: string }[]; captain: (object | null)[]; capDead: boolean[] };
  readonly heard: { cue: string; at: number; unit: string; o: PlayOptions }[] = [];
  deaf: readonly string[] = []; field: Field = FAR; t = 0;
  readonly officer = new Officer({ play: (cue, o) => { if (this.deaf.includes(cue)) return false; this.heard.push({ cue, at: this.t + (o.delay ?? 0), unit: '', o }); return true; } }, () => { this.asked++; return this.dice; });
  asked = 0;
  constructor(units: Fake[], readonly me: Side = 0, names = ['River Republic', 'Highland Clans'], public dice = 0, seed?: number) { this.S = { ...(seed !== undefined && { seed }), t: 0, over: false, winner: -1, captain: [{}, {}], capDead: [false, false], units, armies: names.map(name => ({ name })) }; this.run(1); }
  run(seconds: number, each: () => void = () => undefined, speed = 1): this { for (let k = 0; k < Math.round(seconds * 4); k++) { this.t += 0.25; this.S.t += 0.25 * speed; each(); this.officer.look(this.S as unknown as BattleStateView, this.me, this.field, 0.25); } return this; }
  get cues(): string[] { return this.heard.map(h => h.cue); }
}
/** Three units of his in a line and three of theirs before them. */
const lines = () => ({ west: unit('West', 0, -30, 0), mid: unit('Middle', 0, 0, 0), east: unit('East', 0, 30, 0), foes: [-30, 0, 30].map((x, i) => unit(`Foe ${i}`, 1, x, 6)) });
const scene = (l: ReturnType<typeof lines>, me: Side = 0, names?: string[], dice?: number) => new Scene([l.west, l.mid, l.east, ...l.foes], me, names, dice);
/** The lines close in, from 130 m to 1. */
const closing = (s: Scene): Scene => { let gap = 130; return s.run(35, () => { gap = Math.max(1, gap - 1); s.field = { ...FAR, gap }; }); };
/** A battle in which his army has its first cry: any other army's battle first, then as often as it takes. */
const latin = (l: ReturnType<typeof lines>): Scene => { scene(lines(), 0, undefined, 0.99); return scene(l, 0, undefined, 0); };
/** An enemy goes round to stand behind this unit. */
const behind = (foe: Fake, u: Fake): void => { const z = u.mz - 8 - foe.mz, x = u.mx - foe.mx; foe.mx += x; foe.mz += z; for (const s of foe.soldiers) { s.x += x; s.z += z; } };

describe('when he speaks', () => {
  it('hold: a unit in the fight begins to waver, once', () => {
    const l = lines(), s = scene(l); l.mid.waverT = 0.5; s.run(1); expect(s.cues).toEqual([HOLD]); s.run(60); expect(s.cues).toEqual([HOLD]);
    const far = lines(), t = scene(far); far.mid.engaged = false; far.mid.waverT = 0.5; t.run(5); expect(t.cues).toEqual([]); // under arrows only
  });
  it('flank: at the end of the line with the enemy beside or behind, and not in the middle or from the front', () => {
    const l = lines(), s = scene(l); behind(l.foes[2]!, l.east); l.east.waverT = 0.5; s.run(3); expect(s.cues).toEqual([FLANK]); expect(s.officer.said[0]!.unit).toBe('East');
    const m = lines(), t = scene(m); behind(m.foes[1]!, m.mid); m.mid.waverT = 0.5; t.run(3); expect(t.cues).toEqual([HOLD]);
    const f = lines(), q = scene(f); f.west.waverT = 0.5; q.run(3); expect(q.cues).toEqual([HOLD]); // only from the front
    const b = lines(), r = scene(b); behind(b.foes[0]!, b.west); b.west.state = 'routing'; r.run(3); expect(r.cues).toEqual([FLANK]);
  });
  it('pursue: an enemy unit breaks, but not when it is the last one', () => {
    const l = lines(), s = scene(l); l.foes[0]!.state = 'routing'; s.run(4); expect(s.cues).toEqual([PURSUE]);
    const m = lines(), t = scene(m); m.foes.forEach(f => { f.state = 'routing'; }); t.run(4); expect(t.cues).toEqual([]);
    const few = lines(), q = scene(few); q.field = { ...FAR, men: [60, 400] }; few.foes[0]!.state = 'routing'; q.run(4); expect(q.cues).toEqual([]); // his own army is all but gone
  });
  it('charge: his horse goes for the enemy at a canter, once for each charge', () => {
    const horse = unit('Horse', 0, 0, -90, HORSE, 40), foe = unit('Foe', 1, 0, 6), s = new Scene([horse, foe]); horse.engaged = false; horse.order.kind = 'attack'; s.run(2); expect(s.cues).toEqual([]);
    for (const m of horse.soldiers) m.vz = 7; s.run(6); expect(s.cues).toEqual([CHARGE]); s.run(60); expect(s.cues).toEqual([CHARGE]);
    for (const m of horse.soldiers) m.vz = -7; s.run(25); expect(s.cues).toEqual([CHARGE]); for (const m of horse.soldiers) m.vz = 7; s.run(3); expect(s.cues).toEqual([CHARGE, CHARGE]);
  });
  it('the war cry: once a battle, as the lines close in, one man and then the ranks', () => {
    const l = lines(), s = latin(l); let gap = 130; const near = () => { gap = Math.max(1, gap - 1); s.field = { ...FAR, gap }; };
    s.run(35, near); expect(s.cues).toEqual([WAR_CRY, ANSWER]); expect(s.heard[1]!.at - s.heard[0]!.at).toBeCloseTo(LASTS[WAR_CRY]!); expect(s.heard[1]!.o.delay).toBeLessThan(0.4); /* not planned ahead: it would undo the step back for the cry */ expect(gap).toBe(1);
    gap = 130; s.run(35, near); expect(s.cues).toEqual([WAR_CRY, ANSWER]);
    const still = scene(lines()); still.field = { ...FAR, gap: 50 }; still.run(20); expect(still.cues).toEqual([]); // they stand
  });
  it('no answer when the battle is paused or over between the cry and the ranks', () => {
    for (const end of [(s: Scene) => s.officer.still(), (s: Scene) => { s.S.over = true; }]) { const s = latin(lines()); let gap = 70; const near = () => { gap = Math.max(1, gap - 1); s.field = { ...FAR, gap }; }; while (!s.cues.length && gap > 1) s.run(0.25, near); expect(s.cues).toEqual([WAR_CRY]); end(s); s.run(10, near); expect(s.cues).toEqual([WAR_CRY]); }
  });
  it('every army has its own cries, the ranks answer in the same tongue, and no two battles running have the same', () => {
    for (const [name, army] of [['River Republic', 'aquilar'], ['Tallas', 'tallas'], ['Almadena', 'almadena'], ['Highland Clans', 'morivik'], ['Morivik', 'morivik']] as const) {
      const all = CRIES[army as Army], had = new Set<string>(); let last = '';
      for (let k = 0; k < 12; k++) {
        const s = closing(scene(lines(), 0, [name, 'Aquilar'], (k % 4) / 4)), [call, answer] = s.cues; expect(s.cues).toHaveLength(2);
        expect(all).toContainEqual({ call, answer }); expect(call).not.toBe(last); last = call!; had.add(call!);
      }
      expect(had.size, name).toBeGreaterThan(2);
    }
    expect(closing(scene(lines(), 0, ['Nobody', 'Aquilar'])).cues).toEqual([]); // an army without a cry
    for (const c of CRY_CUES) expect(VOICES).toContain(c);
  });
  it('the replay of a battle has the same cry, and the next battle another', () => {
    const fight = (seed: number, dice: number): string => { const l = lines(), S = new Scene([l.west, l.mid, l.east, ...l.foes], 0, ['Tallas', 'Aquilar'], dice, seed); return closing(S).cues[0]!; };
    const first = fight(5, 0.9); expect(fight(5, 0)).toBe(first); expect(fight(5, 0.5)).toBe(first); expect(fight(6, 0.9)).not.toBe(first);
  });
  it('the generals: his own, theirs, each once, and none for an army that a captain leads', () => {
    const s = scene(lines()); s.S.capDead[0] = true; s.run(3); expect(s.cues).toEqual([GENERAL]); s.run(60); expect(s.cues).toEqual([GENERAL]);
    const t = scene(lines()); t.S.capDead[1] = true; t.run(3); expect(t.cues).toEqual([LEADER]);
    const u = scene(lines(), 1); u.S.capDead[1] = true; u.run(3); expect(u.cues).toEqual([GENERAL]);
    const c = lines(), q = new Scene([c.west, c.mid, ...c.foes]); q.S.capDead = [true, true]; q.officer.still(); q.run(1); q.run(20); expect(q.cues).toEqual([]);
  });
  it('the last volley, in words that fit the weapon, and not for a unit that never had any', () => {
    for (const [kind, cue] of [[0, `${VOLLEY}.bow`], [1, `${VOLLEY}.throw`], [2, VOLLEY]] as const) {
      const l = lines(), bows = unit('Bows', 0, 0, -30, { ...BOWS, mis: { kind } }, 20), men = bows.soldiers as (Man & { ammo: number })[]; for (const m of men) m.ammo = 2;
      const s = new Scene([l.west, l.mid, l.east, bows, ...l.foes]); s.run(3); for (const m of men) m.ammo = 1; s.run(3); expect(s.cues).toEqual([]);
      for (const m of men) m.ammo = 0; s.run(3); expect(s.cues).toEqual([cue]); s.run(60); expect(s.cues).toEqual([cue]);
      const empty = new Scene([l.west, l.mid, bows, ...l.foes]); empty.run(5); expect(empty.cues).toEqual([]);
    }
  });
  it('the last men: one unit is left of several, and it fights', () => {
    const l = lines(), s = scene(l); s.run(2); l.west.state = l.east.state = 'gone'; l.mid.engaged = false; s.run(3); expect(s.cues).toEqual([]); l.mid.engaged = true; s.run(3); expect(s.cues).toEqual([LAST]); s.run(60); expect(s.cues).toEqual([LAST]);
    const one = new Scene([unit('Alone', 0, 0, 0), unit('Foe', 1, 0, 6)]); one.run(10); expect(one.cues).toEqual([]); // he never had more
  });
  it('the end: won or lost, once, after the noise and after whoever speaks, but without the long silence', () => {
    for (const [winner, me, cue] of [[0, 0, WON], [1, 0, LOST], [1, 1, WON]] as const) { const s = scene(lines(), me); s.S.over = true; s.S.winner = winner; s.run(1); expect(s.cues).toEqual([]); s.run(20); expect(s.cues).toEqual([cue]); }
    const l = lines(), s = scene(l); l.mid.waverT = 0.5; s.run(1); expect(s.cues).toEqual([HOLD]); s.S.over = true; s.S.winner = 0; s.run(10); expect(s.cues).toEqual([HOLD, WON]);
    expect(s.heard[1]!.at - s.heard[0]!.at).toBeGreaterThanOrEqual(LASTS[HOLD]!); expect(s.heard[1]!.at - s.heard[0]!.at).toBeLessThan(BETWEEN);
    const draw = scene(lines()); draw.S.over = true; draw.run(10); expect(draw.cues).toEqual([]);
  });
});

describe('only for his own army', () => {
  it('says nothing of an enemy who wavers, is flanked or charges, and leads the other side as well', () => {
    for (const me of [0, 1] as const) {
      const l = lines(), s = scene(l, me), theirs = me ? [l.west, l.mid, l.east] : l.foes; theirs.forEach(u => { u.waverT = 0.5; }); s.run(20); expect(s.cues).toEqual([]);
      const horse = unit('Horse', me ? 0 : 1, 0, me ? -90 : 90, HORSE, 40), t = new Scene([horse, unit('Foot', me, 0, 0)], me); horse.engaged = false; horse.order.kind = 'attack'; for (const m of horse.soldiers) m.vz = me ? 7 : -7; t.run(10); expect(t.cues).toEqual([]);
      const mine = me ? l.foes[1]! : l.mid; s.run(1, () => { theirs.forEach(u => { u.waverT = 0; }); }); mine.waverT = 0.5; s.run(3); expect(s.cues).toEqual([HOLD]);
    }
  });
});

describe('rarely, and the urgent first', () => {
  it('of all at once: flank, then hold, then pursue, each with silence between', () => {
    const l = lines(), extra = unit('Foe 3', 1, 60, 6), s = new Scene([l.west, l.mid, l.east, ...l.foes, extra]); behind(l.foes[2]!, l.east);
    l.mid.waverT = 0.5; l.east.waverT = 0.5; s.run(1.5); l.foes[0]!.state = 'routing'; s.run(30); expect(s.cues.slice(0, 2)).toEqual([FLANK, HOLD]);
    expect(s.heard[1]!.at - s.heard[0]!.at).toBeGreaterThanOrEqual(BETWEEN + LASTS[FLANK]! - 0.01);
  });
  it('pursue goes before charge', () => {
    const l = lines(), horse = unit('Horse', 0, 60, -80, HORSE, 40); horse.engaged = false; const s = new Scene([l.west, l.mid, l.east, ...l.foes, horse]);
    l.foes[0]!.state = 'routing'; s.run(1); horse.order.kind = 'attack'; for (const m of horse.soldiers) { m.vz = 7; m.vx = -3; } s.run(1); expect(s.cues).toEqual([PURSUE]);
  });
  it('8 seconds of silence at least, and the same line once in 45, at any speed of the battle', () => {
    for (const speed of [1, 4]) {
      const l = lines(), s = scene(l); let k = 0; // a unit wavers every two seconds, and an enemy breaks and rallies all the time
      s.run(300, () => { k++; l.mid.waverT = k % 8 < 4 ? 0.5 : 0; l.west.waverT = k % 12 < 6 ? 0.5 : 0; l.foes[0]!.state = k % 16 < 8 ? 'routing' : 'ready'; }, speed);
      expect(s.heard.length).toBeGreaterThan(8);
      for (let i = 1; i < s.heard.length; i++) expect(s.heard[i]!.at - s.heard[i - 1]!.at).toBeGreaterThanOrEqual(BETWEEN + LASTS[s.heard[i - 1]!.cue]! - 0.01);
      for (const c of VOICES) { const at = s.heard.filter(h => h.cue === c).map(h => h.at); for (let i = 1; i < at.length; i++) expect(at[i]! - at[i - 1]!).toBeGreaterThan(SAME_LINE - 0.01); }
    }
  });
  it('a line that is no longer true by the time he could say it is not said', () => {
    const l = lines(), s = scene(l); l.foes[0]!.state = 'routing'; s.run(1.75); expect(s.cues).toEqual([PURSUE]); l.mid.waverT = 0.5; s.run(5); l.mid.waverT = 0; s.run(20); expect(s.cues).toEqual([PURSUE]);
  });
  it('is not told what happened while the battle stood still or before he joined, nor after its end', () => {
    const l = lines(); l.mid.waverT = 0.5; const s = scene(l); s.run(5); expect(s.cues).toEqual([]);
    s.officer.still(); l.west.waverT = 0.5; s.run(5); expect(s.cues).toEqual([]);
    s.S.over = true; l.east.waverT = 0.5; s.run(5); expect(s.cues).toEqual([]);
  });
  it('bowmen are no end of the line', () => { const l = lines(), bows = unit('Bows', 0, 70, 0, BOWS), s = new Scene([l.west, l.mid, l.east, bows, ...l.foes]); behind(l.foes[2]!, bows); bows.waverT = 0.5; s.run(3); expect(s.cues).toEqual([HOLD]); });
  it('a line without its file is skipped, and the next in line is said', () => {
    const l = lines(), s = scene(l); s.deaf = [FLANK]; behind(l.foes[2]!, l.east); l.east.waverT = 0.5; s.run(3); expect(s.cues).toEqual([HOLD]);
    const c = latin(lines()); c.deaf = [WAR_CRY]; let gap = 130; c.run(35, () => { gap = Math.max(1, gap - 1); c.field = { ...FAR, gap }; }); expect(c.cues).toEqual([ANSWER]);
  });
});

describe('how he is heard', () => {
  const CUES = Object.fromEntries([...VOICES, ...Object.keys(SORTS)].map(c => [c, [`${c}.mp3`]]));
  async function rig(settings = new SoundSettings(null), cap = 14, missing = false) {
    const ctx = new FakeContext(2), engine = new SoundEngine(CUES, settings, cap, LOOPS, { open: () => ctx as unknown as AudioContext, resolve: p => (missing && p.startsWith('voice') ? undefined : p), fetchBytes: () => Promise.resolve(new ArrayBuffer(8)) });
    engine.wake(); await settle(); return { ctx, engine, settings };
  }
  const say = { gain: voiceGain(HOLD), pan: 0, stepBack: 8 };
  it('by the voices slider alone, as loud as the mix says, and the clash steps back until he is done', async () => {
    const { ctx, engine, settings } = await rig(); engine.bed(CROWD, 1, 0); ctx.pass(0.2); const was = engine.heard()[CROWD]!;
    expect(engine.play(HOLD, say)).toBe(true); ctx.pass(0.1); expect(engine.heard()[HOLD]).toBeCloseTo(VOICE, 1); expect(engine.moments.at(-1)!.cue).toBe(HOLD);
    ctx.pass(1.7); expect(engine.heard()[CROWD]!).toBeLessThan(was - 7.5); ctx.pass(2.5); expect(engine.heard()[CROWD]!).toBeGreaterThan(was - 0.3);
    engine.play(HOLD, say); ctx.pass(0.1); settings.setLevel('fx', 0); expect(engine.heard()[HOLD]).toBeCloseTo(VOICE, 1); settings.setLevel('voice', 0.4); expect(engine.heard()[HOLD]).toBeCloseTo(VOICE - 12, 1);
  });
  it('with his slider down, muted or without a file he is silent and nothing steps back for him', async () => {
    for (const [off, missing] of [[(s: SoundSettings) => s.setLevel('voice', 0), false], [(s: SoundSettings) => s.setMute(true), false], [() => undefined, true]] as const) {
      const settings = new SoundSettings(null); off(settings); const { ctx, engine } = await rig(settings, 14, missing); engine.bed(CROWD, 1, 0); ctx.pass(0.2); const was = engine.heard()[CROWD]; expect(engine.play(HOLD, say)).toBe(false); ctx.pass(0.3); expect(engine.heard()[CROWD]).toBe(was);
    }
  });
  it('gets a place when every one is taken, also from a charge', async () => { const { engine } = await rig(undefined, 4); while (engine.play(HIT, { gain: 1, pan: 0 })) { /* fill */ } expect(engine.play(HOLD, say)).toBe(true); });
  it('says it another way each time, and holds only so many ways as it is told', async () => {
    const cues = { [HOLD]: ['a', 'b', 'c', 'd'], [WAR_CRY]: ['cry'], [ANSWER]: ['crowd'] }, got: string[] = [], ctx = new FakeContext(2);
    const make = (ways: number) => new SoundEngine(cues, new SoundSettings(null), 14, [], { open: () => ctx as unknown as AudioContext, resolve: p => p, fetchBytes: p => { got.push(p); return Promise.resolve(new ArrayBuffer(8)); }, later: CRY_CUES, ways });
    const phone = make(2); phone.preload(); phone.wake(); await settle(); expect(got).toHaveLength(2); expect(new Set(got).size).toBe(2); expect(got).not.toContain('cry');
    expect(phone.play(WAR_CRY, say)).toBe(false); expect(phone.has(WAR_CRY, true)).toBe('soon'); await settle(); expect(phone.has(WAR_CRY)).toBe('yes'); expect(got).toContain('cry'); expect(got).not.toContain('crowd');
    got.length = 0; const desk = make(4); desk.preload(); desk.wake(); await settle(); expect(got).toHaveLength(4);
    const said: unknown[] = [], source = ctx.createBufferSource.bind(ctx); ctx.createBufferSource = () => { const src = source(); said.push(src); return src; };
    for (let i = 0; i < 40; i++) { desk.play(HOLD, say); ctx.pass(3); } const bufs = said.map(x => (x as { buffer: unknown }).buffer); for (let i = 1; i < bufs.length; i++) expect(bufs[i]).not.toBe(bufs[i - 1]); expect(new Set(bufs).size).toBe(4);
  });
});
