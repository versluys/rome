// Settling a battle that one side cannot win, without playing it (Eric, Dec 24): when it is offered, what it costs,
// and that everything after it is what follows a played battle.
import { describe, expect, it } from 'vitest';
import { createCampaign } from '../../src/campaign';
import { SETTLE_WORTH_PERCENT } from '../../src/campaign/rules';
import { TYPES } from '../../src/data/units';
import type { CampaignState, CampaignUnit, SettleOffer } from '../../src/shared/campaign';
import type { FactionCode } from '../../src/shared/hexmap';
import { SIM } from '../../src/sim';
import { count, Game, mainOnly, put, reload, row, small } from './world';

const HOOD = 'capital:r-Hood';
const api = createCampaign(small({
  hexes: row(60), seats: { valley: '59,0', basin: '0,0', cascadia: '40,0' }, rules: { allowance: 30 },
  more: [{ name: 'Hood', faction: 'cascadia', hex: '8,0', hexes: ['7,0', '9,0', '10,0'] }],
}));
const units = (t: keyof typeof TYPES, men: number, id: number): CampaignUnit[] => Array.from({ length: Math.ceil(men / TYPES[t].men) }, (_, i) => ({ id: id + i, t, name: `${t} ${i + 1}`, men: Math.min(TYPES[t].men, men - i * TYPES[t].men) }));
interface Scene { men: number; how?: 'gate' | 'stand' | 'open'; player?: FactionCode; seed?: number; army?: CampaignUnit[]; foot?: keyof typeof TYPES }
/** Talassa's main army has marched at `men` foot of Morivik: the garrison of Hood, or an army in the open with an order to stand or without. */
function met({ men, how = 'gate', player = 'basin', seed = 9, army, foot = 'heavy' }: Scene): Game {
  const s = mainOnly(api.newGame({ seed, faction: 'basin' })), guard = units(foot, men, 900), at = how === 'gate' ? '8,0' : '20,0';
  const g = new Game(api, put({ ...s, armies: s.armies.filter(a => a.faction !== 'valley'), nextId: 2000, garrisons: how === 'gate' ? { [HOOD]: guard } : {} }, 2, army ? { units: army } : {}));
  if (how !== 'gate') g.s = put(g.s, 3, { hex: at, units: guard });
  // An army that was told nothing would run, so the battle in the open is set by hand, as when it is shut in.
  if (how === 'open') g.s = { ...put(g.s, 2, { hex: '19,0' }), battle: { attacker: 2, defender: 3, hex: at, seed } };
  else { if (how === 'stand') g.s = put(g.s, 3, { stand: true }); g.s = put(g.s, 2, { hex: how === 'stand' ? '19,0' : '6,0' }); g.do({ kind: 'march', army: 2, to: at }); }
  g.s = { ...g.s, player } as CampaignState;
  if (!g.s.battle) throw new Error('no battle');
  return g;
}
const offer = (g: Game): SettleOffer | null => g.api.settling!(g.s);
const lost = (o: SettleOffer, k: 0 | 1): number => o.order.units[k].reduce((n, u) => n + u.killed + u.fled - Math.floor(u.fled / 2), 0);

describe('settling a hopeless battle', () => {
  it('is offered for a garrison, a stand and an army shut in, whichever side is his', () => {
    for (const how of ['gate', 'stand', 'open'] as const) for (const player of ['basin', 'cascadia'] as const) {
      const o = offer(met({ men: 100, how, player }))!;
      expect(o.order).toMatchObject({ kind: 'battle', winner: 0 });
      for (const l of o.losses) { expect(l.least).toBeGreaterThan(0); expect(l.most).toBeGreaterThan(l.least); }
    }
  });

  it('is not offered when no battle waits, or when both sides could win', () => {
    const g = met({ men: 100 });
    expect(offer(new Game(api, g.fight(0, [0.9, 0.1]).s))).toBeNull();
    for (const how of ['gate', 'stand', 'open'] as const) expect(offer(met({ men: 250, how }))).toBeNull();
  });

  it('asks for more than three to one in men: what they are worth counts too', () => {
    // 400 Archers against 100 Heavy Infantry can lose, 700 cannot be stopped.
    const worth = (n: number): number => (100 * n * TYPES.archer.val) / (100 * TYPES.heavy.val);
    expect([worth(400) < SETTLE_WORTH_PERCENT, worth(700) > SETTLE_WORTH_PERCENT]).toEqual([true, true]);
    expect(offer(met({ men: 100, army: units('archer', 400, 1000) }))).toBeNull();
    expect(offer(met({ men: 100, army: units('archer', 700, 1000) }))).not.toBeNull();
    // Worth enough, but not three to one in men.
    expect(offer(met({ men: 100, foot: 'ta_levy', army: units('rr_horse', 280, 1000) }))).toBeNull();
  });

  it('costs what he was told, and is the same each time he asks, also after a reload', () => {
    const seen = new Set<string>();
    for (const how of ['gate', 'stand', 'open'] as const) for (let seed = 1; seed <= 60; seed++) for (const men of [1, 7, 60, 130]) {
      const g = met({ men, how, seed }), before = api.hash(g.s), o = offer(g)!;
      expect(offer(new Game(api, reload(g.s)))).toEqual(o);
      expect(api.hash(g.s)).toBe(before);
      for (const k of [0, 1] as const) { expect(lost(o, k), `${how} ${seed} ${men}`).toBeGreaterThanOrEqual(o.losses[k].least); expect(lost(o, k)).toBeLessThanOrEqual(o.losses[k].most); }
      // Every unit of the winner is still there with half of its men, his general among them, and nobody of the beaten holds his ground.
      const [a] = api.battleArmies(g.s)!;
      o.order.units[0].forEach((u, i) => expect(u.left * 2).toBeGreaterThanOrEqual(a.units[i]!.men!));
      expect(o.order.units[1].every(u => u.left === 0)).toBe(true);
      if (men === 130) seen.add(`${how} ${lost(o, 0)}`);
    }
    expect(seen.size).toBeGreaterThan(40);
  });

  it('a gate costs more than a stand, and a stand more than the open field', () => {
    const [gate, stand, open] = (['gate', 'stand', 'open'] as const).map(how => offer(met({ men: 130, how }))!.losses[0]) as [SettleOffer['losses'][0], SettleOffer['losses'][0], SettleOffer['losses'][0]];
    expect(gate.least).toBeGreaterThan(stand.least); expect(stand.least).toBeGreaterThan(open.least);
    expect(gate.most).toBeGreaterThan(stand.most); expect(stand.most).toBeGreaterThan(open.most);
  });

  it('takes the city as a played battle does, with the losses in the news', () => {
    for (const player of ['basin', 'cascadia'] as const) {
      const g = met({ men: 130, player }), o = offer(g)!, before = count(g.army('basin'));
      g.do(o.order);
      expect(g.s.battle).toBeUndefined();
      expect([g.s.won, g.s.lost]).toEqual(player === 'basin' ? [1, 0] : [0, 1]);
      expect(before - count(g.army('basin'))).toBe(lost(o, 0));
      expect(g.text).toContain(`The Talassa army loses ${lost(o, 0)} men, the garrison of Hood ${lost(o, 1)} men.`);
      // Another faction only takes back what was its own. The garrison is out either way, and those who got away are in the next capital.
      if (player === 'basin') expect(g.s.regions['r-Hood']).toBe('basin');
      expect(g.s.garrisons).not.toHaveProperty([HOOD]);
      expect(g.s.garrisons!['capital:r-cascadia']!.reduce((n, u) => n + u.men, 0)).toBe(130 - lost(o, 1));
      expect(g.army('basin').units[0]!.t).toBe('rr_legate');
    }
  });
});

it('a real battle that could be settled is won by the same side, and costs about what he would be told', () => {
  for (const how of ['gate', 'stand'] as const) {
    const g = met({ men: 120, how, seed: 4 }), o = offer(g)!;
    SIM.init({ seed: g.s.battle!.seed, armies: api.battleArmies(g.s)!, walls: api.battleWalls(g.s) });
    SIM.setAI(0, true); SIM.setAI(1, true); SIM.start();
    for (let i = 0; i < 30 * 60 * 20 && !SIM.S.over; i++) SIM.step();
    const dead = SIM.S.units.filter(u => u.side === 0).reduce((n, u) => n + u.killed, 0);
    console.log(`${how}: ${dead} attackers killed in a real battle, ${o.losses[0].least} to ${o.losses[0].most} offered`);
    expect(SIM.S.winner).toBe(o.order.winner);
    // One battle in five is outside the range by design, so this only catches a price that has gone far wrong.
    expect(dead).toBeGreaterThan(o.losses[0].least / 3); expect(dead).toBeLessThan(o.losses[0].most * 2);
  }
});
