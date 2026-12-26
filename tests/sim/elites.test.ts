// The elites (#359): Sealed Men, the Mourned and Long Bolts. What holds whatever numbers the Designer gives them.
import { afterEach, describe, expect, it } from 'vitest';
import type { ArmySlot, ArmySpec, BattleConfig, Kit, MissileStats, Unit, UnitType, Wall } from '../../src/shared/battle';
import { FACTION_LISTS } from '../../src/data/units';
import { SIM } from '../../src/sim';
import { BOLT_PACK, BOLT_SET, BOLT_STAND, BOLT_WAIT, IRON_UP, SURGE_DOWN, SURGE_DOWN_RND, WEARY_DEF, WEARY_FREE, WEARY_GROW, inIron, machine, oneCharge, outfit, wearyLoss } from '../../src/sim/battle';

interface Inner extends Unit { rested: number; masked: boolean; weary: number; kills: number; moving: boolean; engaged: boolean; form: Unit['form']; order: { kind: string; target?: Inner } }
const T = SIM.TYPES as Record<string, UnitType>, BOTH: Kit = { arms: true, armor: true };
const units = () => SIM.S.units as unknown as Inner[];
const at = (t: string, x: number, z: number, kit?: Kit): ArmySlot => ({ t, n: t, x, z, ...(kit && { kit }) });
const army = (...us: ArmySlot[]): ArmySpec => ({ name: 'army', captain: '', units: us });
const begin = (cfg: BattleConfig, ai0 = false, ai1 = ai0) => { SIM.init(cfg); SIM.setAI(0, ai0); SIM.setAI(1, ai1); SIM.start(); };
const run = (until: number, each?: () => void) => { while (!SIM.S.over && SIM.S.t < until) { SIM.step(); each?.(); } };
const north = (A: ArmySpec): ArmySpec => ({ ...A, units: A.units.map(u => ({ ...u, x: -u.x, z: -u.z })) });
const swap = (A: ArmySpec, from: string, to: string): ArmySpec => { let done = false; return { ...A, units: A.units.map(u => (!done && u.t === from ? (done = true, { ...u, t: to }) : u)) }; };
/** Bolts with fixed numbers, so that these tests do not follow every change of the Designer's. */
const real = T.rr_bolts!;
const bolts = (mis: Partial<MissileStats> = {}) => { T.rr_bolts = { ...real, mis: { atk: 8, ap: true, range: 210, ammo: 20, reload: 8, hs: 60, kind: 2, ...mis } }; };
afterEach(() => { T.rr_bolts = real; });

describe('an elite takes no kit (#359)', () => {
  it('better arms and armor change nothing for it, and Render is not told of any', () => {
    for (const t of Object.values(T).filter(t => t.elite)) expect(outfit(t, BOTH)).toEqual(outfit(t));
    const go = (kit?: Kit) => { begin({ seed: 3, matchup: true, armies: [army(at('al_sealed', 0, -40, kit)), army(at('hc_mourned', 0, 40, kit))] }, true); run(90); return [SIM.hash(), units()[0]!.kit, units()[1]!.kit]; };
    expect(go(BOTH)).toEqual(go()); expect(go(BOTH)[1]).toBeUndefined();
  });
});

describe('Sealed Men: a fight with men in iron ends (#359)', () => {
  it('is only about them', () => {
    expect(Object.keys(T).filter(t => inIron(T[t]!))).toEqual(['al_sealed']); expect(Object.keys(T).filter(t => oneCharge(T[t]!))).toEqual(['hc_mourned']);
    expect(wearyLoss(0)).toBe(0); expect(wearyLoss(WEARY_FREE)).toBe(0); expect(wearyLoss(WEARY_FREE + WEARY_GROW / 2)).toBeCloseTo(WEARY_DEF / 2); expect(wearyLoss(1e4)).toBe(WEARY_DEF);
  });
  it('against a Legion, Palm Shields and each other within eight minutes', () => {
    const out: string[] = [];
    for (const foe of ['heavy', 'al_palm', 'al_sealed']) for (const seed of [1, 2, 3, 4]) {
      begin({ seed, matchup: true, armies: [army(at('al_sealed', 0, -60)), army(at(foe, 0, 60))] }, true); run(480);
      out.push(`${foe} ${SIM.S.t.toFixed(0)} s, ${SIM.S.winner}`); expect(SIM.S.over, `${foe}, seed ${seed}`).toBe(true);
    }
    console.log('Sealed Men on side 0 against', out.join('; '));
  }, 60_000);
  it('tires the men in iron and not who fights them, and rest brings the guard back', () => {
    begin({ seed: 5, matchup: true, armies: [army(at('al_sealed', 0, -12)), army(at('heavy', 0, 12))] });
    const [iron, foe] = units() as [Inner, Inner]; SIM.orderAttack([iron], foe); SIM.orderAttack([foe], iron); run(100);
    expect(iron.weary).toBeGreaterThan(WEARY_FREE); expect(foe.weary).toBe(0);
    const was = iron.weary; for (const s of foe.soldiers as unknown as { alive: boolean }[]) s.alive = false; run(120); expect(iron.weary).toBeLessThan(was - 20);
  });
  it('nobody else tires', () => {
    begin({ seed: 5, armies: [FACTION_LISTS.basin, north(FACTION_LISTS.southland)] }, true); run(200, () => { if (SIM.S.tick % 30 === 0) for (const u of units()) expect(u.weary).toBe(0); });
  }, 30_000);
  it('heavy horse of the computer rides at them first', () => {
    begin({ seed: 2, armies: [army(at('cl_lance', 60, -60), at('ta_hinge', 0, -60)), army(at('al_sealed', 40, 40), at('al_quarry', -10, 40))] }, true, false);
    let hit = false; run(110, () => { hit ||= units()[0]!.order.target === units()[2]; }); expect(hit).toBe(true);
  });
});

describe('small remnants with an elite (#359)', () => {
  it('every pair ends: three men of each elite against three of every type', () => {
    for (const e of Object.keys(T).filter(t => T[t]!.elite)) for (const f of Object.keys(T)) { begin({ seed: 1, armies: [army({ ...at(e, 0, -60), men: 3 }), army({ ...at(f, 0, 60), men: 3 })] }, true); run(900); expect(SIM.S.over, `${e} against ${f}`).toBe(true); }
  }, 60_000);
});
it('the last of the Mourned does not walk round a Legion for ever (#359)', () => {
  for (const seed of [7000, 7001, 7002, 7003]) { begin({ seed, matchup: true, armies: [army({ ...at('hc_mourned', 17, -60), men: 8 }), army(at('heavy', 17, 60), at('archer', -17, 60))] }, true); run(500); expect(SIM.S.over, `seed ${seed}`).toBe(true); }
}, 30_000);
describe('heavy horse is the plain answer to Sealed Men (#359)', () => {
  it('whom heavy horse rides down in his iron lies three times as long as another man', () => {
    const lies = (foe: string, by = 'cl_lance') => { const out: number[] = [], last = new Map<object, number>(); for (const seed of [1, 2]) { begin({ seed, matchup: true, armies: [army(at(by, 0, -60)), army(at(foe, 0, 30))] }); SIM.orderAttack([units()[0]!], units()[1]!); run(40, () => { for (const s of units()[1]!.soldiers as unknown as { alive: boolean; down: number }[]) { const d = s.alive ? s.down : 0; if (d > (last.get(s) ?? 0)) out.push(d); last.set(s, d); } }); } return out; };
    const iron = lies('al_sealed'), plain = lies('ta_hinge'), dt = SIM.DT;
    expect(iron.length).toBeGreaterThan(5); expect(plain.length).toBeGreaterThan(5);
    expect(Math.min(...iron)).toBeGreaterThan(SURGE_DOWN * IRON_UP - 2 * dt); expect(Math.max(...iron)).toBeLessThanOrEqual((SURGE_DOWN + SURGE_DOWN_RND) * IRON_UP);
    for (const other of [plain, lies('al_sealed', 'rr_horse')]) { expect(Math.min(...other)).toBeGreaterThan(SURGE_DOWN - 2 * dt); expect(Math.max(...other)).toBeLessThanOrEqual(SURGE_DOWN + SURGE_DOWN_RND); }
  }, 30_000);
  it('Cornel Lances and Kiln Riders beat them more often than not', () => {
    const won = (foe: string) => { let n = 0; for (let s = 1; s <= 10; s++) { const k = s % 2, p = [army(at('al_sealed', 0, k ? 60 : -60)), army(at(foe, 0, k ? -60 : 60))]; if (k) p.reverse(); begin({ seed: s, matchup: true, armies: [p[0]!, p[1]!] }, true); run(600); if (SIM.S.winner === (k ? 0 : 1)) n++; } return n; };
    expect(won('cl_lance') + won('al_kiln')).toBeGreaterThan(10);
  }, 60_000);
});

describe('the Mourned: the computer keeps their one charge (#359)', () => {
  it('they stay behind the line until it has met the enemy, or one comes near them, and then they go', () => {
    let met = 0, first = 0;
    begin({ seed: 6, armies: [swap(north(SIM.ARMIES[1]!), 'hc_torc', 'hc_mourned'), north(FACTION_LISTS.southland)] }, true);
    const me = units().filter(u => u.side === 0), m = me.find(u => u.T.key === 'hc_mourned')!;
    run(300, () => { if (!met && (me.some(u => u !== m && u.engaged && u.T.cls === 'inf') || units().some(f => f.side === 1 && !f.T.mis && f.n > 0 && Math.hypot(f.mx - m.mx, f.mz - m.mz) < 45))) met = SIM.S.t; if (!first && m.engaged) first = SIM.S.t; });
    console.log(`the line met the enemy, or one came near them, at ${met.toFixed(0)} s, the Mourned at ${first.toFixed(0)} s, and killed ${m.kills}`);
    expect(met).toBeGreaterThan(0); expect(first).toBeGreaterThan(met); expect(m.kills).toBeGreaterThan(5);
  }, 30_000);
  it('they rather break good armor than run onto the points of a phalanx', () => {
    begin({ seed: 1, armies: [army(at('hc_mourned', 0, -50)), army(at('cl_ward', -20, 40), at('heavy', 26, 46))] }, true, false);
    run(60); expect(units()[0]!.order.target?.T.key).toBe('heavy');
  });
});

describe('a bolt flies flat (#359)', () => {
  it('a fast one hits at least as often as a slow one: it is judged all along its way', () => {
    const share = (hs: number, kind: 1 | 2) => { bolts({ hs, kind }); let shot = 0, hit = 0; for (const seed of [1, 2, 3, 4]) { begin({ seed, matchup: true, armies: [army(at('rr_bolts', 0, -60)), army(at('ta_levy', 0, 60))] }); run(25); const [u, e] = units() as [Inner, Inner]; shot += 48 * T.rr_bolts!.mis!.ammo - SIM.unitAmmo(u); hit += e.killed; } return hit / shot; };
    const [slow, fast, before] = [share(30, 2), share(60, 2), share(60, 1)];
    console.log(`killed for each shot at 120 m: a bolt at 30 m/s ${slow.toFixed(2)}, at 60 m/s ${fast.toFixed(2)}; judged like a javelin at 60 m/s ${before.toFixed(2)}`);
    expect(fast).toBeGreaterThan(slow * 0.9); expect(fast).toBeGreaterThan(before * 2);
  });
  it('no friend stands in its way: over their heads from afar, not at all through them close by', () => {
    bolts();
    const go = (foeZ: number) => { begin({ seed: 2, matchup: true, armies: [army(at('rr_bolts', 0, -40), at('heavy', 0, -28)), army(at('ta_levy', 0, foeZ))] }); let masked = 0; run(30, () => { if (units()[0]!.masked) masked++; }); return { masked: masked / SIM.S.tick, friends: units()[1]!.killed, foes: units()[2]!.killed, shot: 48 * 20 - SIM.unitAmmo(units()[0]!) }; };
    const far = go(150), close = go(10);
    console.log('over the heads of a Legion at 190 m', far, 'through it at 50 m', close);
    expect(far.masked).toBeLessThan(0.1); expect(far.shot).toBeGreaterThan(100); expect(far.foes).toBeGreaterThan(10); expect(far.friends).toBeLessThanOrEqual(1);
    expect(close.masked).toBeGreaterThan(0.6); expect(close.shot).toBeLessThan(far.shot / 4); expect(close.friends).toBe(0);
  });
  it('a wall stops it for those who stand close behind', () => {
    bolts(); const walls: Wall[] = [{ x1: -320, z1: 60, x2: 320, z2: 60 }];
    const go = (z: number) => { begin({ seed: 2, matchup: true, walls, armies: [army(at('rr_bolts', 0, -40)), army(at('ta_levy', 0, z))] }); run(30); return units()[1]!.killed; };
    expect(go(68)).toBe(0); expect(go(140)).toBeGreaterThan(5);
  });
});

describe('Long Bolts rest their machines (#359)', () => {
  it('pack up before they walk, and set up before they shoot', () => {
    bolts(); begin({ seed: 1, matchup: true, armies: [army(at('rr_bolts', 0, -100)), army(at('heavy', 0, 290))] });
    const u = units()[0]!, all = SIM.unitAmmo(u); expect(machine(u.T)).toBe(true); expect(u.rested).toBe(1);
    SIM.orderMove([u], 0, 85, true); const from = SIM.S.t, z = u.mz;
    run(from + BOLT_PACK - 0.2); expect(u.mz).toBeLessThan(z + 0.5); expect(u.rested).toBeGreaterThan(0);
    run(from + BOLT_PACK + 4); expect(u.mz).toBeGreaterThan(z + 5); expect(u.rested).toBe(0);
    let stood = 0, shot = 0; run(from + 120, () => { if (!stood && u.order.kind === 'hold') stood = SIM.S.t; if (!shot && SIM.unitAmmo(u) < all) shot = SIM.S.t; });
    expect(stood).toBeGreaterThan(0); expect(shot).toBeGreaterThanOrEqual(stood + BOLT_SET - 0.1); expect(shot).toBeLessThan(stood + BOLT_SET + 6);
  });
  it('and the computer keeps its own behind its foot', () => {
    bolts(); begin({ seed: 3, armies: [swap(SIM.ARMIES[0]!, 'archer', 'rr_bolts'), north(FACTION_LISTS.southland)] }, true);
    const me = units().filter(u => u.side === 0), b = me.find(u => machine(u.T))!, foot = me.filter(u => u.T.cls === 'inf'); let ahead = 0, n = 0;
    run(90, () => { if (SIM.S.tick % 30) return; const up = foot.filter(u => u.state === 'ready'); n++; if (up.length && b.mz > up.reduce((s, u) => s + u.mz, 0) / up.length) ahead++; });
    expect(b.kills).toBeGreaterThan(5); expect(ahead / n).toBeLessThan(0.05);
  }, 30_000);
});

describe('nobody stands still under bolts (#359)', () => {
  it('a computer army that cannot answer them attacks at once', () => {
    bolts(); begin({ seed: 1, armies: [army(at('rr_bolts', 0, -100), at('heavy', 0, -80)), army(at('ta_hinge', 0, 90), at('ta_levy', -50, 90))] }, false, true);
    let went = 0; run(60, () => { if (!went && units()[2]!.order.kind === 'attack') went = SIM.S.t; });
    expect(went).toBeGreaterThan(BOLT_WAIT); expect(went).toBeLessThan(BOLT_WAIT + 12);
  });
  it('and one that makes a stand in the open leaves its place', () => {
    bolts(); begin({ seed: 1, armies: [army(at('rr_bolts', 0, -100), at('heavy', 0, -80)), { ...army(at('ta_hinge', 0, 90), at('ta_levy', -50, 90)), stand: true }] }, false, true);
    let went = 0; run(100, () => { if (!went && units()[2]!.order.kind === 'attack') went = SIM.S.t; });
    expect(went).toBeGreaterThan(BOLT_STAND); expect(went).toBeLessThan(BOLT_STAND + 15);
  });
  it('a battle with elites repeats from its order log', () => {
    const cfg: BattleConfig = { seed: 9, armies: [swap(SIM.ARMIES[0]!, 'archer', 'rr_bolts'), north(swap(FACTION_LISTS.southland, 'al_axe', 'al_sealed'))] };
    begin(cfg, true); run(100); const hash = SIM.hash(), ticks = SIM.S.tick, log = JSON.parse(JSON.stringify(SIM.S.orderLog)) as typeof SIM.S.orderLog;
    SIM.replay(cfg, log, ticks); expect(SIM.hash()).toBe(hash);
  }, 30_000);
});
