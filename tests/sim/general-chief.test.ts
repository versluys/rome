// The computer in the commander's place (#369): he gives the same six orders a player gives.
import { describe, expect, it } from 'vitest';
import type { BattleConfig } from '../../src/shared/battle';
import { SIM } from '../../src/sim';
import { ABREAST, armies, config, holding, run, view, type Mids } from './generals-kit';

/** Side 0 fights without a commander, side 1 with one. */
const against = (cfg: BattleConfig): void => { SIM.init(cfg); SIM.setAI(0, false); SIM.setAI(1, true); SIM.start(); };
const BACK: Mids = [[-120, 110], [120, 110], [0, 220]];

describe('the computer as commander', () => {
  it('keeps his reserve back until the lines meet, then uses it, and does not change his mind every few seconds', () => {
    against(config(1, armies(0), armies(1, BACK))); const last = ['', '', ''], times: number[][] = [[], [], []]; let used = -1;
    run(300, () => { for (const i of [0, 1, 2]) { const v = view(1, i), o = JSON.stringify(v.order); if (o !== last[i]) { if (last[i]) times[i]!.push(SIM.S.t); last[i] = o; } if (i === 2 && used < 0 && (v.order.kind === 'attack' || v.order.kind === 'round' || v.foe !== null)) used = SIM.S.t; } });
    expect(used).toBeGreaterThan(15); expect(used).toBeLessThan(200); for (const t of times) expect(t.length).toBeLessThan(10);
  });
  it('sends somebody to meet an army that comes round his flank', () => {
    const mine: Mids = [[-300, 60], [0, 200], [120, 200]]; against(config(2, armies(0, mine, [{ kind: 'attack', foe: 0 }, holding(0, mine)[1]!, holding(0, mine)[2]!]), armies(1, BACK, [...holding(1, BACK).slice(0, 2), { kind: 'support', friend: 0 }])));
    let met = false; run(120, () => { met ||= [0, 1, 2].some(i => { const o = view(1, i).order; return 'foe' in o && o.foe === 0; }); return met; }); expect(met).toBe(true);
  });
  it('does not only run into an enemy who stands and waits: one goes for an army of his, another round its open end', () => {
    against(config(1, armies(0, ABREAST, holding(0)), armies(1))); run(30); const os = [0, 1, 2].map(i => view(1, i).order), way = os.find(o => o.kind === 'round');
    expect(way).toBeDefined(); expect(os.some(o => o.kind === 'attack' && o.foe === (way as { foe: number }).foe)).toBe(true);
  });
  it('keeps his line together against an enemy who has an army on the move or in reserve', () => {
    against(config(1, armies(0, ABREAST, [holding(0)[0]!, { kind: 'support', friend: 0 }, holding(0)[2]!]), armies(1))); run(45); expect([0, 1, 2].every(i => view(1, i).order.kind === 'attack')).toBe(true);
  });
  it('goes for an enemy who stands close by and does not come, or two armies would face each other for ever', () => {
    const close: Mids = [[0, 31]], foot = [['heavy', -34, 0, 40], ['heavy', 0, 0, 40], ['heavy', 34, 0, 40], ['rr_legate', 0, 42, 16]] as const, still = (sd: 0 | 1) => armies(sd, close, [{ kind: 'hold', x: 0, z: (sd ? 1 : -1) * 37 }], {}, foot);
    against(config(1, still(0), still(1))); let hot = 0; run(150, () => { if (view(1, 0).foe !== null) hot++; return SIM.S.units.some(u => u.T.cls === 'inf' && (u as unknown as { engaged: boolean }).engaged); });
    expect(hot).toBeGreaterThan(0); expect(view(1, 0).order).toEqual({ kind: 'attack', foe: 0 }); expect(SIM.S.t).toBeLessThan(100);
  });
  it('gives no orders when the player leads the side', () => {
    const cfg = config(1, armies(0), armies(1, BACK, holding(1, BACK))); SIM.init(cfg); SIM.setAI(0, false); SIM.setAI(1, false); SIM.start(); run(60);
    expect(view(1, 2).order.kind).toBe('hold'); against(cfg); run(60); expect(view(1, 2).order.kind).not.toBe('hold');
  });
});
