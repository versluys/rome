// Captain succession (issue #43). When the general falls, the army takes his death shock once, and
// a few seconds later the nearest surviving rider of his guard takes up the banner as a lesser
// officer: a smaller inspire aura over a shorter range, a weaker rally that comes round less often.
// If the guard is gone by then, nobody takes over. Render (#44) reads it as: S.capDead[side], the
// guard unit is ready and its capSoldier is alive; and from the 'cap' and 'handoff' events.
import { describe, expect, it } from 'vitest';
import type { ArmySlot, ArmySpec, BattleEvent, Unit } from '../../src/shared/battle';
import { OFFICERS } from '../../src/data/officers';
import { SIM } from '../../src/sim';
import {
  BANNER_PICKUP, CAP_INSPIRE, CAP_INSPIRE_R, CAP_RALLY_BONUS, CAP_RALLY_CD, CAP_RALLY_R, OFFICER_HP, OFFICER_INSPIRE,
  OFFICER_INSPIRE_R, OFFICER_RALLY_BONUS, OFFICER_RALLY_CD, OFFICER_RALLY_R,
} from '../../src/sim/battle';

// Internal fields the sim keeps (battle.ts is still untyped).
interface Man { alive: boolean; state: string; x: number; z: number; hp: number; isCap: boolean; officer: string; u: Inner }
interface Inner { name: string; side: 0 | 1; state: string; n: number; mx: number; mz: number; morale: number; inspired: boolean;
  capShock: number; rallyBonus: number; shake: number; soldiers: Man[]; capSoldier: Man }
interface Inside { captain: [Inner | null, Inner | null]; capDead: [boolean, boolean]; rallyCd: [number, number];
  kMissile: number; proj: unknown[] }
const S = () => SIM.S as unknown as Inside & { t: number; events: BattleEvent[]; units: Unit[] };
const I = (n: string) => SIM.S.units.find((u) => u.name === n) as unknown as Inner;

const GENERAL = 'Legate Cassian';
function setup(seed: number, a: readonly ArmySlot[], b: readonly ArmySlot[]) {
  const armies: [ArmySpec, ArmySpec] = [{ name: 'a', captain: GENERAL, units: a }, { name: 'b', captain: 'Chief Brannoc', units: b }];
  SIM.init({ seed, matchup: true, armies });
  SIM.setAI(0, false);
  SIM.setAI(1, false);
  SIM.start();
}
const run = (seconds: number) => { const end = SIM.S.t + seconds; while (SIM.S.t < end - 1e-9) SIM.step(SIM.DT); };
/** Morale is re-checked every 0.5 s; run past the next check. */
const nextCheck = () => run(0.55);
const eventsSince = (t0: number) => S().events.filter((e) => e.t >= t0);

/**
 * Kill soldier s through the sim's own kill path: drop an arrow straight onto him with a hit chance
 * that cannot miss, and step once. He is set to one hit point first, so one arrow does it.
 */
function snipe(s: Man) {
  const by = SIM.S.units.find((u) => u.side !== s.u.side)!;
  const st = S(), k0 = st.kMissile;
  s.hp = 1; st.kMissile = 1000;
  st.proj.push({ x: s.x, y: SIM.H(s.x, s.z) + 1.0, z: s.z, vx: 0, vy: -1, vz: 0, kind: 0, u: by, atk: 10, ap: false, tested: false, life: 1 });
  SIM.step(SIM.DT);
  st.kMissile = k0;
  expect(s.alive).toBe(false);
}

// Side 0: the general's guard, a friendly unit 30 m from its centre and one 60 m from it (the general
// rides at the left end of the front rank, about 8 m left of the centre). Side 1: two units
// far off, so nobody fights and only the banner moves morale.
const GUARD: ArmySlot = { t: 'rr_legate', n: GENERAL, x: 0, z: -100 };
const NEAR: ArmySlot = { t: 'heavy', n: 'Near', x: 30, z: -100 };
const FAR: ArmySlot = { t: 'heavy', n: 'Far', x: -60, z: -100 };
const FOES: ArmySlot[] = [{ t: 'heavy', n: 'X', x: -30, z: 250 }, { t: 'heavy', n: 'Y', x: 30, z: 250 }];
const standard = (seed = 1) => { setup(seed, [GUARD, NEAR, FAR], FOES); run(1); };
const guard = () => S().captain[0]!; // by reference: the guard is renamed when the general dies (#97)
const general = () => guard().soldiers.find((s) => s.isCap)!;
const holderAlive = (side: 0 | 1) => { const g = S().captain[side]; return !!(g && g.state === 'ready' && g.capSoldier.alive); };

describe('captain succession (#43)', () => {
  it('the officer is weaker than the general on every count', () => {
    expect(OFFICER_INSPIRE).toBeLessThan(CAP_INSPIRE);
    expect(OFFICER_INSPIRE_R).toBeLessThan(CAP_INSPIRE_R);
    expect(OFFICER_RALLY_R).toBeLessThan(CAP_RALLY_R);
    expect(OFFICER_RALLY_BONUS).toBeLessThan(CAP_RALLY_BONUS);
    expect(OFFICER_RALLY_CD).toBeGreaterThan(CAP_RALLY_CD);
    expect(OFFICER_HP).toBeLessThan(4); // the general has 4 hit points
    expect(CAP_INSPIRE).toBe(2); expect(CAP_INSPIRE_R).toBe(70); // the general is unchanged
  });

  it('takes the officers from the army list when it brings them (Eric, Dec 23)', () => {
    standard();
    (SIM.S as unknown as { armies: { officers?: readonly string[] }[] }).armies[0] = { ...(SIM.S as unknown as { armies: object[] }).armies[0], officers: OFFICERS.southland };
    snipe(general());
    run(BANNER_PICKUP + 0.3);
    expect(guard().capSoldier.officer).toBe('Captain Farid');
  });

  it('announces the general by name and, after a pause, hands the banner to the nearest rider', () => {
    standard();
    const g = guard(), gen = general(), t0 = SIM.S.t, fx = gen.x, fz = gen.z;
    expect(S().capDead[0]).toBe(false);
    snipe(gen);
    expect(S().capDead[0]).toBe(true);
    const dead = eventsSince(t0);
    expect(dead.map((e) => [e.side, e.kind, e.text])).toEqual([[0, 'cap', `${GENERAL} is dead`]]);
    // the banner is on the ground: nobody holds it, nobody is inspired
    run(BANNER_PICKUP - 0.2);
    expect(holderAlive(0)).toBe(false);
    expect(eventsSince(t0).some((e) => e.kind === 'handoff')).toBe(false);
    expect(I('Near').inspired).toBe(false);
    // then the nearest surviving rider takes it up
    const nearest = g.soldiers.filter((s) => s.alive).sort((a, b) => Math.hypot(a.x - fx, a.z - fz) - Math.hypot(b.x - fx, b.z - fz))[0]!;
    run(0.4);
    const hand = eventsSince(t0).filter((e) => e.kind === 'handoff');
    expect(hand.map((e) => [e.side, e.text])).toEqual([[0, `${OFFICERS.valley[0]} takes command`]]);
    expect(hand[0]!.t - dead[0]!.t).toBeGreaterThan(BANNER_PICKUP - 0.1);
    expect(hand[0]!.t - dead[0]!.t).toBeLessThan(BANNER_PICKUP + 0.1);
    expect(S().captain[0]).toBe(g); // still the guard unit
    expect(g.capSoldier).toBe(nearest);
    expect(g.capSoldier.alive).toBe(true);
    expect(g.capSoldier.isCap).toBe(false); // isCap stays the general's
    expect(g.capSoldier.officer).toBe(OFFICERS.valley[0]);
    expect(g.capSoldier.hp).toBe(OFFICER_HP);
    expect(holderAlive(0)).toBe(true);
    expect(S().capDead[0]).toBe(true);
  });

  it("uses the guard unit's name when the army list has no general's name", () => {
    SIM.init({ seed: 1, matchup: true, armies: [{ name: 'a', captain: '', units: [{ ...GUARD, n: 'Guard' }, NEAR] }, { name: 'b', captain: '', units: FOES }] });
    SIM.start(); run(1);
    const t0 = SIM.S.t;
    snipe(I('Guard').soldiers.find((s) => s.isCap)!);
    expect(eventsSince(t0)[0]!.text).toBe('Guard is dead');
  });

  it('the death shock fires once: an officer who falls is announced, shocks nobody, and the next rider takes over', () => {
    standard();
    snipe(general());
    for (const u of SIM.S.units as unknown as Inner[]) expect(u.capShock).toBeCloseTo(u.side === 0 ? 6 : 0, 2);
    run(BANNER_PICKUP + 0.2);
    run(5);
    const officer = guard().capSoldier, shock0 = I('Near').capShock, t1 = SIM.S.t;
    expect(shock0).toBeLessThan(6);
    snipe(officer);
    expect(I('Near').capShock).toBeLessThanOrEqual(shock0); // no second shock
    run(BANNER_PICKUP + 0.2);
    const ev = eventsSince(t1).map((e) => [e.kind, e.text]);
    expect(ev).toEqual([['cap', `${OFFICERS.valley[0]} is dead`], ['handoff', `${OFFICERS.valley[1]} takes command`]]);
    for (const u of SIM.S.units as unknown as Inner[]) if (u.side === 0) expect(u.capShock).toBeLessThan(6);
    expect(S().events.filter((e) => e.text === `${GENERAL} is dead`).length).toBe(1);
    expect(holderAlive(0)).toBe(true);
  });

  it('nobody takes over when the guard is wiped out before the banner is taken up', () => {
    standard();
    const t0 = SIM.S.t;
    snipe(general());
    for (const s of guard().soldiers) if (s.alive) snipe(s); // 15 steps, half a second
    expect(guard().n).toBe(0);
    run(BANNER_PICKUP + 2);
    expect(eventsSince(t0).some((e) => e.kind === 'handoff')).toBe(false);
    expect(holderAlive(0)).toBe(false);
    expect(guard().state).toBe('destroyed');
    expect(I('Near').inspired).toBe(false);
  });

  it('nobody takes over when the general is the last man of his guard', () => {
    standard();
    const t0 = SIM.S.t;
    for (const s of guard().soldiers) if (s.alive && !s.isCap) snipe(s);
    snipe(general());
    run(BANNER_PICKUP + 2);
    expect(eventsSince(t0).filter((e) => e.kind === 'cap').map((e) => e.text)).toEqual([`${GENERAL} is dead`]);
    expect(eventsSince(t0).some((e) => e.kind === 'handoff')).toBe(false);
  });

  it("the officer's aura is smaller and shorter than the general's", () => {
    standard();
    const dist = (u: Inner, s: Man) => Math.hypot(u.mx - s.x, u.mz - s.z);
    // the general inspires both units: 40 m and 60 m away, inside his 70 m
    nextCheck();
    expect(dist(I('Near'), general())).toBeLessThan(OFFICER_INSPIRE_R);
    expect(dist(I('Far'), general())).toBeGreaterThan(OFFICER_INSPIRE_R);
    expect(dist(I('Far'), general())).toBeLessThan(CAP_INSPIRE_R);
    expect(I('Near').inspired).toBe(true);
    expect(I('Far').inspired).toBe(true);
    // his death takes away his +2 and adds the shock of 6
    const before = I('Near').morale;
    snipe(general()); nextCheck();
    expect(before - I('Near').morale).toBeCloseTo(CAP_INSPIRE + 6, 1);
    // the officer inspires only the near unit, and by less
    run(BANNER_PICKUP); nextCheck();
    const off = guard().capSoldier;
    expect(dist(I('Near'), off)).toBeLessThan(OFFICER_INSPIRE_R);
    expect(dist(I('Far'), off)).toBeGreaterThan(OFFICER_INSPIRE_R);
    expect(I('Near').inspired).toBe(true);
    expect(I('Far').inspired).toBe(false);
    // dropping his banner again costs the near unit exactly his bonus (the shock fades by a hair in 0.5 s)
    const withOfficer = I('Near').morale;
    snipe(off); nextCheck();
    expect(withOfficer - I('Near').morale).toBeCloseTo(OFFICER_INSPIRE, 1);
  });

  // Routing friends about 48 m and 67 m from the general: inside his 90 m rally, only the first
  // inside the officer's 60 m.
  function rallySetup() {
    setup(1, [GUARD, { t: 'heavy', n: 'R50', x: 40, z: -100 }, { t: 'heavy', n: 'R75', x: -75, z: -100 }], FOES);
    run(1);
  }
  function breakUnits() { for (const n of ['R50', 'R75']) I(n).shake = 100; nextCheck(); for (const n of ['R50', 'R75']) expect(I(n).state).toBe('routing'); }

  it('the general rallies routing units within 90 m with a bonus of 6, then waits 50 s', () => {
    rallySetup(); breakUnits();
    SIM.captainRally(0);
    expect(I('R50').state).toBe('ready'); expect(I('R50').rallyBonus).toBe(CAP_RALLY_BONUS);
    expect(I('R75').state).toBe('ready');
    expect(S().rallyCd[0]).toBe(CAP_RALLY_CD);
    expect(S().events.at(-1)!.text).toBe(`${GENERAL} rallies 2 units!`);
  });

  it('the officer rallies less far, lifts less and waits longer', () => {
    rallySetup();
    snipe(general());
    run(BANNER_PICKUP + 0.2);
    expect(holderAlive(0)).toBe(true);
    run(5); // the general's death shock and the routs it may cause settle
    for (const n of ['R50', 'R75']) { I(n).rallyBonus = 0; }
    breakUnits();
    const off = guard().capSoldier;
    expect(Math.hypot(I('R50').mx - off.x, I('R50').mz - off.z)).toBeLessThan(OFFICER_RALLY_R);
    expect(Math.hypot(I('R75').mx - off.x, I('R75').mz - off.z)).toBeGreaterThan(OFFICER_RALLY_R);
    SIM.captainRally(0);
    expect(I('R50').state).toBe('ready'); expect(I('R50').rallyBonus).toBe(OFFICER_RALLY_BONUS);
    expect(I('R75').state).toBe('routing');
    expect(S().rallyCd[0]).toBe(OFFICER_RALLY_CD);
    expect(S().events.at(-1)!.text).toBe(`${OFFICERS.valley[0]} rallies 1 unit!`);
  });

  it('nobody rallies while the banner is on the ground', () => {
    rallySetup();
    snipe(general());
    breakUnits();
    expect(SIM.captainRally(0) as unknown).toBe(0);
    expect(I('R50').state).toBe('routing');
  });

  // #97: the guard carries the general's name while he lives and a name for his guard once he is dead.
  const breakGuard = (side: 0 | 1) => { S().captain[side]!.shake = 100; nextCheck(); expect(S().captain[side]!.state).toBe('routing'); };
  const HEARTH: ArmySlot = { t: 'hc_hearth', n: 'Chief Brannoc', x: 0, z: 100 };

  it("the guard keeps the general's name while he lives, and both sides' guard lines take the singular verb", () => {
    setup(1, [GUARD, NEAR], [HEARTH, ...FOES]);
    run(1);
    expect(guard().name).toBe(GENERAL);
    expect(S().captain[1]!.name).toBe('Chief Brannoc');
    const t0 = SIM.S.t;
    breakGuard(0); breakGuard(1);
    const lines = eventsSince(t0).map((e) => e.text);
    expect(lines).toContain(`${GENERAL} is routing!`);
    expect(lines).toContain('Chief Brannoc is routing!');
    expect(lines.some((l) => / are routing!$/.test(l) && /Brannoc/.test(l))).toBe(false);
  });

  it("other side 1 units keep their plural verb (\"Bear Warband are routing!\")", () => {
    setup(1, [GUARD], [HEARTH, { t: 'warband', n: 'Bear Warband', x: 60, z: 100 }]);
    run(1);
    const t0 = SIM.S.t;
    I('Bear Warband').shake = 100; nextCheck();
    expect(eventsSince(t0).map((e) => e.text)).toContain('Bear Warband are routing!');
  });

  it('side 0 units have the verb that goes with their name ("Marines are routing!", "Legion I is routing!")', () => {
    setup(1, [GUARD, { t: 'rr_marine', n: 'Marines', x: 60, z: -100 }, { t: 'heavy', n: 'Legion I', x: -60, z: -100 }], [HEARTH, ...FOES]);
    run(1);
    const t0 = SIM.S.t;
    I('Marines').shake = I('Legion I').shake = 100; nextCheck();
    const lines = eventsSince(t0).map((e) => e.text);
    expect(lines).toContain('Marines are routing!'); expect(lines).toContain('Legion I is routing!');
  });

  it("after the general's death the guard is \"<general>'s Guard\" in u.name and in every later line", () => {
    setup(1, [GUARD, NEAR], [HEARTH, ...FOES]);
    run(1);
    snipe(general());
    expect(guard().name).toBe(`${GENERAL}'s Guard`);
    expect(S().events.at(-1)!.text).toBe(`${GENERAL} is dead`); // the death line still names him
    run(BANNER_PICKUP + 0.2);
    const t1 = SIM.S.t;
    breakGuard(0);
    expect(eventsSince(t1).map((e) => e.text)).toContain(`${GENERAL}'s Guard is routing!`);
    // side 1 the same way, with the singular verb
    snipe(S().captain[1]!.soldiers.find((s) => s.isCap)!);
    expect(S().captain[1]!.name).toBe("Chief Brannoc's Guard");
    run(BANNER_PICKUP + 0.2);
    const t2 = SIM.S.t;
    breakGuard(1);
    expect(eventsSince(t2).map((e) => e.text)).toContain("Chief Brannoc's Guard is routing!");
    // the name stays put when an officer falls in turn
    snipe(guard().capSoldier);
    expect(guard().name).toBe(`${GENERAL}'s Guard`);
  });

  it("keeps the guard's own name when it is not named after the general", () => {
    setup(1, [{ ...GUARD, n: "Legate's Horse" }, NEAR], FOES);
    run(1);
    snipe(general());
    expect(guard().name).toBe("Legate's Horse");
    expect(S().events.at(-1)!.text).toBe(`${GENERAL} is dead`);
  });

  // The last two tests need a general to fall in a real fight, which no single seed promises: any
  // change to unit numbers reshuffles who dies when. So they bring their own armies (not the default
  // list) and search a bounded run of seeds for one where the general falls, then assert in full on it.
  // Side 0: the general's guard and one line unit. Side 1: the enemy general with two warbands in
  // front of him. At 1 s the guard is ordered at the enemy general and has to cut through the warbands.
  const CHARGE: [ArmySpec, ArmySpec] = [
    { name: 'a', captain: GENERAL, units: [GUARD, { t: 'heavy', n: 'Near', x: 60, z: -100 }] },
    { name: 'b', captain: 'Chief Brannoc', units: [HEARTH, { t: 'warband', n: 'Bear Warband', x: -40, z: 60 }, { t: 'warband', n: 'Wolf Warband', x: 40, z: 60 }] },
  ];
  const SEEDS = 20;
  /** Run the guard charge until `done` says so, the battle ends, or six minutes pass. */
  function guardCharge(seed: number, ai0: boolean, done: () => boolean) {
    SIM.init({ seed, matchup: true, armies: CHARGE }); SIM.setAI(0, ai0); SIM.setAI(1, true); SIM.start();
    const st = S();
    for (let tick = 0; !SIM.S.over && tick < 30 * 60 * 6 && !done(); tick++) {
      if (tick === 30) SIM.orderAttack([st.captain[0] as unknown as Unit], st.captain[1] as unknown as Unit);
      SIM.step(SIM.DT);
    }
  }
  const deathAt = () => S().events.findIndex((e) => e.text === `${GENERAL} is dead`);

  it('the guard sent at the enemy general: no line after his death speaks of him as alive (#97)', () => {
    // Search for a seed where he falls and his guard is heard from afterwards (it routs, often rallies
    // and routs again); give it 90 s after his death to speak.
    let found = -1;
    for (let seed = 1; seed <= SEEDS && found < 0; seed++) {
      guardCharge(seed, false, () => { const d = deathAt(); return d >= 0 && SIM.S.t > S().events[d]!.t + 90; });
      const d = deathAt();
      if (d >= 0 && S().events.slice(d + 1).some((e) => e.text.includes(GENERAL))) found = seed;
    }
    expect(found, `no seed in 1..${SEEDS} where ${GENERAL} falls and his guard speaks after`).toBeGreaterThan(0);
    const st = S(), death = deathAt();
    expect(death).toBeGreaterThanOrEqual(0);
    const after = st.events.slice(death + 1).map((e) => e.text).filter((t) => t.includes(GENERAL));
    expect(after.length).toBeGreaterThan(0); // the guard is still heard from after the hand-off
    for (const t of after) expect(t.startsWith(`${GENERAL}'s Guard `)).toBe(true);
    expect(guard().name).toBe(`${GENERAL}'s Guard`);
  });

  it('a battle with a hand-off replays exactly', () => {
    // Both sides on AI, plus the logged attack order. Search for a seed where a banner is handed on,
    // stop 10 s after the hand-off, and replay the whole battle from its config and order log.
    // A hand-off is rare in this staged fight, so the search is long (#70).
    let cfg: { seed: number; matchup: boolean; armies: [ArmySpec, ArmySpec] } | null = null;
    const handoff = () => S().events.find((e) => e.kind === 'handoff');
    for (let seed = 1; seed <= 80 && !cfg; seed++) {
      guardCharge(seed, true, () => { const h = handoff(); return !!h && SIM.S.t > h.t + 10; });
      if (handoff()) cfg = { seed, matchup: true, armies: CHARGE };
    }
    expect(cfg, `no seed in 1..80 with a hand-off`).not.toBeNull();
    expect(S().events.some((e) => e.kind === 'handoff')).toBe(true);
    const h = SIM.hash(), log = [...SIM.S.orderLog], ticks = SIM.S.tick;
    SIM.replay(cfg!, log, ticks);
    expect(SIM.hash()).toBe(h);
  });
});

describe('an army without a general is led by a captain (Eric, Dec 24)', () => {
  const men: ArmySlot[] = [{ t: 'archer', n: 'Bows', x: 0, z: -80 }, { t: 'heavy', n: 'Foot', x: 0, z: -40 }];
  const lead = (led?: 'captain') => {
    SIM.init({ seed: 3, matchup: true, armies: [{ name: 'a', captain: '', officers: ['Captain Lucan', 'Captain Serrano'], units: men, ...(led && { led }) }, { name: 'b', captain: '', units: [{ t: 'heavy', n: 'Foe', x: 0, z: 250 }] }] });
    SIM.setAI(0, false); SIM.setAI(1, false); SIM.start();
  };
  it('he stands in the strongest foot and rallies like an officer, not like a general', () => {
    lead('captain');
    const foot = I('Foot'), c = foot.capSoldier;
    expect(S().captain[0]).toBe(foot);
    expect([c.officer, c.isCap, c.hp]).toEqual(['Captain Lucan', false, OFFICER_HP]);
    const bows = SIM.S.units.find(u => u.name === 'Bows') as unknown as { state: string };
    bows.state = 'routing';
    expect(SIM.captainRally(0)).toBe(1);
    expect(S().rallyCd[0]).toBe(OFFICER_RALLY_CD);
    expect(OFFICER_RALLY_BONUS).toBeLessThan(CAP_RALLY_BONUS);
  });
  it('his death shocks nobody, and the next officer takes over', () => {
    lead('captain');
    const foot = I('Foot');
    snipe(foot.capSoldier);
    expect(foot.capShock).toBe(0);
    run(BANNER_PICKUP + 0.2);
    expect(foot.capSoldier.officer).toBe('Captain Serrano');
  });
  it('without `led` nobody leads, as before', () => { lead(); expect(S().captain[0]).toBeNull(); });
});
