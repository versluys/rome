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
      expect(o.campaign!.sides.map(x => x.name)).toEqual(['Talassa army', 'Aquilar army']);
      expect(o.campaign!.sides.map(x => x.stand)).toEqual(me ? ['Attacks from the south.', 'Holds the north. Yours.'] : ['Attacks from the south. Yours.', 'Holds the north.']);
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

/** Talassa's army beside Seat valley, which has a garrison and no army before it, and the order to march in. */
function siege(player: FactionCode, share = 1): Game {
  const s0 = api.newGame({ seed: 11, faction: 'basin' }), away = s0.armies.filter(a => a.faction !== 'valley'), units = s0.armies.find(a => a.faction === 'valley')!.units.filter(u => u.t !== 'rr_legate').slice(0, 3).map(u => ({ ...u, men: Math.max(1, Math.round(u.men * share)) }));
  const g = new Game(api, { ...s0, armies: away, garrisons: { 'capital:r-valley': units } });
  g.do({ kind: 'march', army: g.army('basin').id, to: '3,0' });
  g.s = { ...g.s, player, ...(player === 'valley' && { heir: 'livara' as const }) } as CampaignState;
  return g;
}

describe('a battle against a garrison (#297)', () => {
  it('opens with the garrison on side 1, whichever side is his', () => {
    for (const [player, me] of [['basin', 0], ['valley', 1]] as const) {
      const g = siege(player), m = meeting(api, g.s)!, o = setupOf(api, g.s, 'Seat valley', on);
      expect(g.s.battle).toMatchObject({ defender: 0, place: 'capital:r-valley' });
      expect(m.me).toBe(me);
      expect(m.armies[1]).toMatchObject({ name: 'garrison of Seat valley', faction: 'valley', detail: 'full', mine: me === 1 });
      expect(o.names).toEqual(['Talassa', 'Aquilar']);
      expect(o.config().armies![1].units).toHaveLength(3);
      expect(o.campaign!.title).toBe('Battle at Seat valley');
      expect(o.campaign!.sides[1].name).toBe('Garrison of Seat valley');
      // What he may lose stands on the card. What he may win is behind the mark (#300).
      expect(o.campaign!.warning).toBe(me ? 'If the garrison loses, Seat valley and its region are lost.' : '');
      expect(o.campaign!.help.includes('Beat the garrison and Seat valley and its region are yours.')).toBe(!me);
    }
  });
  it('is fought by the sim to its end, and the engine takes the result', () => {
    for (const player of ['basin', 'valley'] as const) {
      const g = siege(player, 0.4), o = setupOf(api, g.s, 'Seat valley', on), S = SIM.init(o.config());
      SIM.setAI(0, true); SIM.setAI(1, true); SIM.start();
      for (let i = 0; i < 30 * 60 * 20 && !S.over; i++) SIM.step(SIM.DT);
      expect(S.over).toBe(true);
      g.do({ kind: 'battle', ...resultOf(S.units, S.winner) });
      expect(g.s.battle).toBeUndefined();
      expect(g.s.won + g.s.lost).toBe(1);
      // Another faction only takes back what was its own, so in this scene only the player gains a place.
      if (player === 'basin') expect(api.places(g.s).get('capital:r-valley')!.faction).toBe(S.winner === 0 ? 'basin' : 'valley');
    }
  });
});

describe('a battle fought to its end', () => {
  it('accounts for every man of worn armies, and the engine takes the result, whichever side the AI has', () => {
    for (const player of ['basin', 'valley'] as const) {
      const g = met(player, n => Math.max(1, Math.round(n * 0.55))), o = setupOf(api, g.s, 'Yuba', on), before = [g.s.battle!.attacker, g.s.battle!.defender].map(id => g.s.armies.find(a => a.id === id)!);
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
