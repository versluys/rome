// The player's side, the result of a battle, and two real battles with worn units fought by the sim.
import { describe, expect, it } from 'vitest';
import { createCampaign } from '../../campaign';
import { SIM } from '../../sim';
import type { CampaignState } from '../../shared/campaign';
import type { FactionCode } from '../../shared/hexmap';
import { Game, row, small } from '../../../tests/campaign/world';
import { battleTitle, meeting, setupOf } from './fight';
import { menOf } from './seen';
import { resultOf } from './outcome';

const api = createCampaign(small({ hexes: row(14), seats: { basin: '0,0', valley: '3,0' } }));
const on = { menu: () => undefined, decided: () => undefined, leave: () => undefined };
/** Talassa has marched at Aquilar; `player` commands one of the two. Units are worn when `men` cuts them. */
function met(player: FactionCode, men = (n: number) => n): Game {
  const g = new Game(api, api.newGame({ seed: 11, faction: 'basin' }));
  g.s = { ...g.s, armies: g.s.armies.map(a => ({ ...a, units: a.units.map(u => ({ ...u, men: men(u.men) })) })) };
  g.do({ kind: 'march', army: g.army('basin').id, to: '3,0' });
  g.s = { ...g.s, player, ...(player === 'valley' && { heir: 'livara' as const }) } as CampaignState;
  return g;
}

describe('the pending battle', () => {
  it('puts the player on his own side, attacker or defender', () => {
    for (const [player, me] of [['basin', 0], ['valley', 1]] as const) {
      const g = met(player), o = setupOf(api, g.s, 'Yuba', on);
      expect(meeting(api, g.s)!.me).toBe(me);
      expect(o.me).toBe(me);
      expect(o.factions).toEqual(['basin', 'valley']);
      expect(o.names).toEqual(['Talassa', 'Aquilar']);
      expect(o.config()).toEqual({ seed: g.s.battle!.seed, armies: api.battleArmies(g.s) });
      expect(o.campaign!.lines[0]).toContain(`You command the ${me ? 'Aquilar' : 'Talassa'} army`);
      expect(o.campaign!.title).toBe('Battle at Yuba');
    }
    expect(battleTitle('Yuba region')).toBe('Battle in the Yuba region');
  });
  it('counts men still running: fled on the beaten side, back in the ranks on the winning one', () => {
    const units = [{ side: 0 as const, n: 5, killed: 3, fled: 2 }, { side: 1 as const, n: 4, killed: 6, fled: 0 }];
    expect(resultOf(units, 0).units).toEqual([[{ left: 5, killed: 3, fled: 2 }], [{ left: 0, killed: 6, fled: 4 }]]);
    expect(resultOf(units, 1).units).toEqual([[{ left: 0, killed: 3, fled: 7 }], [{ left: 4, killed: 6, fled: 0 }]]);
    expect(resultOf(units, -1).units).toEqual([[{ left: 0, killed: 3, fled: 7 }], [{ left: 0, killed: 6, fled: 4 }]]);
  });
});

describe('a battle fought to its end', () => {
  it('accounts for every man of worn armies, and the engine takes the result, whichever side the AI has', () => {
    for (const player of ['basin', 'valley'] as const) {
      const g = met(player, n => Math.max(1, Math.round(n * 0.55))), o = setupOf(api, g.s, 'Yuba', on), before = meeting(api, g.s)!.armies.map(x => g.s.armies.find(a => a.id === x.id)!);
      const S = SIM.init(o.config());
      SIM.setAI(0, true); SIM.setAI(1, true); SIM.start();
      for (let i = 0; i < 30 * 60 * 20 && !S.over; i++) SIM.step(SIM.DT);
      expect(S.over).toBe(true);
      const r = resultOf(S.units, S.winner);
      before.forEach((a, side) => a.units.forEach((u, k) => { const x = r.units[side as 0 | 1][k]!; expect(x.left + x.killed + x.fled).toBe(u.men); }));
      // On the beaten side nobody was in the fight any more.
      if (S.winner !== -1) expect(S.units.filter(u => u.side !== S.winner).every(u => u.state !== 'ready')).toBe(true);
      const men = before.map(menOf);
      g.do({ kind: 'battle', ...r });
      expect(g.s.battle).toBeUndefined();
      expect(g.s.won + g.s.lost).toBe(S.winner === -1 ? 0 : 1);
      expect(g.s.won).toBe(S.winner === o.me ? 1 : 0);
      expect(g.s.armies.reduce((n, a) => n + menOf(a), 0)).toBeLessThan(men[0]! + men[1]!);
    }
  });
});
