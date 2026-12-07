// The post-battle replay (issue #71) must end on exactly the live battle's state, and a battle
// continued after a replay ("Keep watching") must go on exactly as the live one would have.
// Also checks the battle clock text (issue #74).
import { describe, expect, it } from 'vitest';
import { SIM } from '../sim';
import type { Unit } from '../shared/battle';
import { fmtTime, tickSeconds } from './hud/hud';
import type { BattleActions } from './input/actions';
import { recordBattle, Replayer } from './replay';
import { ACTION_KIND, lockOrdersDuringReplay } from './replay-mode';

const CONFIG = { seed: 7 };
const END = 900, MORE = 300;

/** A live battle with player orders of every argument shape: unit lists, one unit, numbers, flags. */
function playLive(): void {
  SIM.init(CONFIG);
  SIM.setAI(0, false); SIM.start();
  const mine = (): Unit[] => SIM.S.units.filter(u => u.side === 0 && u.state === 'ready');
  const foe = (): Unit => SIM.S.units.find(u => u.side === 1 && u.state === 'ready')!;
  const plan: Record<number, () => void> = {
    30: () => SIM.orderMove(mine(), 0, -20, false),
    90: () => SIM.setRun(mine().slice(0, 2), true),
    150: () => SIM.setWidth(mine().slice(0, 1), 4),
    200: () => { SIM.setGroup(mine().slice(1, 3)); },
    260: () => SIM.turnUnits(mine().slice(3, 4), Math.PI / 4),
    320: () => SIM.orderAttack(mine().slice(0, 3), foe()),
    400: () => SIM.setFire(mine().filter(u => u.T.mis), true),
    600: () => SIM.setAI(0, true),
  };
  while (SIM.S.tick < END) { plan[SIM.S.tick]?.(); SIM.step(SIM.DT); }
  // An order after the last step: it has the last tick and must still be in the final state.
  SIM.orderHalt(mine().slice(4, 5));
}

describe('post-battle replay', () => {
  it('ends on the live hash and continues identically', () => {
    playLive();
    const rec = recordBattle(CONFIG);
    expect(rec.endTick).toBe(END);
    expect(rec.log.length).toBeGreaterThan(8);
    for (let i = 0; i < MORE; i++) SIM.step(SIM.DT);
    const liveLater = SIM.hash();

    // The sim's own replay agrees with the live battle.
    SIM.replay(rec.config, rec.log, rec.endTick);
    expect(SIM.hash()).toBe(rec.hash);

    // The tick-by-tick replay the view uses ends on the same hash and logs the same orders.
    const r = new Replayer(rec);
    expect(r.S.tick).toBe(0);
    let n = 0;
    while (r.step()) n++;
    expect(n).toBe(END);
    expect(r.done).toBe(true);
    expect(r.progress).toBe(1);
    expect(r.matches()).toBe(true);
    expect(SIM.hash()).toBe(rec.hash);
    expect(JSON.stringify(r.S.orderLog)).toBe(JSON.stringify(rec.log));

    // Keep watching after the replay: same battle as if the replay had never happened.
    for (let i = 0; i < MORE; i++) SIM.step(SIM.DT);
    expect(SIM.hash()).toBe(liveLater);
  });

  it('a replay left half way runs on to the same end (the background catch-up)', () => {
    playLive();
    const rec = recordBattle(CONFIG);
    const r = new Replayer(rec);
    for (let i = 0; i < END / 3; i++) r.step();
    expect(r.done).toBe(false);
    expect(r.progress).toBeCloseTo(1 / 3, 5);
    while (r.step()) { /* the catch-up loop in Session.stepCatchUp */ }
    expect(r.matches()).toBe(true);
  });

  it('stops when something else restarts the sim', () => {
    SIM.init(CONFIG); SIM.start();
    for (let i = 0; i < 10; i++) SIM.step(SIM.DT);
    const r = new Replayer(recordBattle(CONFIG));
    SIM.init(CONFIG);
    expect(r.done).toBe(true);
    expect(r.step()).toBe(false);
  });
});

describe('orders are locked during a replay', () => {
  it('blocks every order action and passes every view action', () => {
    const calls: string[] = [];
    const fake = Object.fromEntries(Object.keys(ACTION_KIND).map(k => [k, () => { calls.push(k); }])) as unknown as BattleActions;
    const session = { replaying: true };
    const locked = lockOrdersDuringReplay(fake, session) as unknown as Record<string, () => void>;
    for (const k of Object.keys(ACTION_KIND)) locked[k]!();
    const views = Object.keys(ACTION_KIND).filter(k => ACTION_KIND[k as keyof BattleActions] === 'view');
    expect(calls).toEqual(views);
    for (const k of ['move', 'attack', 'deploy', 'halt', 'rally', 'toggleAuto', 'toggleSpecial', 'applyFormation', 'begin'])
      expect(ACTION_KIND[k as keyof BattleActions]).toBe('order');
    calls.length = 0; session.replaying = false;
    for (const k of Object.keys(ACTION_KIND)) locked[k]!();
    expect(calls.length).toBe(Object.keys(ACTION_KIND).length);
  });
});

describe('battle clock (issue #74)', () => {
  it('reads whole seconds from the tick count', () => {
    let t = 0; for (let i = 0; i < 1800; i++) t += SIM.DT;
    expect(t).toBeLessThan(60); // the float sum the sim keeps in S.t
    expect(fmtTime(tickSeconds(1800))).toBe('1:00');
    expect(fmtTime(tickSeconds(1799))).toBe('0:59');
    expect(fmtTime(tickSeconds(600))).toBe('0:20');
    expect(fmtTime(tickSeconds(10800))).toBe('6:00');
    expect(fmtTime(tickSeconds(30 * 3599 + 29))).toBe('59:59');
    for (let k = 0; k <= 7200; k++) expect(fmtTime(tickSeconds(k))).toBe(`${Math.floor(k / 1800)}:${String(Math.floor(k / 30) % 60).padStart(2, '0')}`);
  });
});
