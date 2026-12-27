// The player's side, the result of a battle, and two real battles with worn units fought by the sim.
import { describe, expect, it } from 'vitest';
import { createCampaign } from '../../campaign';
import { SIM } from '../../sim';
import type { CampaignState } from '../../shared/campaign';
import type { FactionCode } from '../../shared/hexmap';
import { Game, put, row, small } from '../../../tests/campaign/world';
import { aimAt, cityWords } from './aim';
import { battleTitle, meeting, settleTip, settleWords, setupOf } from './fight';
import { cityOf, look, lookPlaces, menOf, type OwnArmy } from './seen';
import { resultOf } from './outcome';
import { recordBattle, Replayer } from '../replay';

const api = createCampaign(small({ hexes: row(14), seats: { basin: '0,0', valley: '3,0' } }));
const on = { menu: () => undefined, decided: () => undefined, leave: () => undefined };
/** Tallas has marched at Aquilar in the open, with Aquilar's city empty behind it; `player` commands one of the two. Units are worn when `men` cuts them. */
function met(player: FactionCode, men = (n: number) => n, at = '4,0'): Game {
  const g = new Game(api, api.newGame({ seed: 11, faction: 'basin' }));
  g.s = put(put(g.s, g.army('valley').id, { hex: at }), g.army('basin').id, { hex: at === '4,0' ? '5,0' : '0,0' });
  g.s = { ...g.s, armies: g.s.armies.map(a => ({ ...a, units: a.units.map(u => ({ ...u, men: men(u.men) })) })) };
  g.do({ kind: 'march', army: g.army('basin').id, to: at });
  g.s = api.open!({ ...g.s, player, ...(player === 'valley' && { heir: 'livara' as const }) } as CampaignState);
  return g;
}
const names = (o: ReturnType<typeof setupOf>) => o.campaign!.sides.map(x => x.who.map(w => w.name));

describe('the pending battle', () => {
  it('puts the player on his own side, attacker or defender', () => {
    for (const [player, me] of [['basin', 0], ['valley', 1]] as const) {
      const g = met(player), o = setupOf(api, g.s, 'Yuba', on);
      expect(meeting(api, g.s)!.me).toBe(me);
      expect(o.me).toBe(me);
      expect(o.factions).toEqual(['basin', 'valley']);
      expect(o.names).toEqual(['Tallas', 'Aquilar']);
      expect(o.config()).toEqual({ seed: g.s.battle!.seed, armies: api.battleArmies(g.s) });
      expect(names(o)).toEqual(me ? [['Tallas army of General Theron'], ['Army of General Aurelio']] : [['Army of General Theron'], ['Aquilar army of General Aurelio']]);
      expect(o.config()).not.toHaveProperty('walls');
      expect(o.campaign!.help).not.toContain('a stand');
      expect(o.campaign!.sides.map(x => x.stand)).toEqual(me ? ['Attacks from the south.', 'Holds the north. Yours.'] : ['Attacks from the south. Yours.', 'Holds the north.']);
      expect(o.campaign!.title).toBe('Battle at Yuba');
    }
    expect(battleTitle('Yuba region')).toBe('Battle in the Yuba region');
  });
  it('hands the real ground of the place to the battle, and none where the campaign names none (#229)', () => {
    const g = met('basin'), site = { field: 'cahuenga', box: { x: 0, y: 0, sizeM: 1500, facing: 0 }, map: 'mountain-pass' as const };
    expect(setupOf(api, g.s, 'Yuba', on)).not.toHaveProperty('site');
    expect(setupOf({ ...api, battleSite: () => null }, g.s, 'Yuba', on)).not.toHaveProperty('site');
    expect(setupOf({ ...api, battleSite: () => site }, g.s, 'Yuba', on).site).toBe(site);
    // The card says where they stand by the same compass that is on the map.
    const words = (facing: number): string[] => setupOf({ ...api, battleSite: () => ({ ...site, box: { ...site.box, facing } }) }, g.s, 'Yuba', on).campaign!.sides.map(x => x.stand.replace(' Yours.', ''));
    expect(words(0)).toEqual(['Attacks from the south.', 'Holds the north.']); expect(words(330)).toEqual(['Attacks from the south-east.', 'Holds the north-west.']); expect(words(90)).toEqual(['Attacks from the west.', 'Holds the east.']);
  });
  it('counts men still running: fled on the beaten side, back in the ranks on the winning one', () => {
    const units = [{ side: 0 as const, n: 5, killed: 3, fled: 2 }, { side: 1 as const, n: 4, killed: 6, fled: 0 }];
    expect(resultOf(units, 0).units).toEqual([[{ left: 5, killed: 3, fled: 2 }], [{ left: 0, killed: 6, fled: 4 }]]);
    expect(resultOf(units, 1).units).toEqual([[{ left: 0, killed: 3, fled: 7 }], [{ left: 4, killed: 6, fled: 0 }]]);
    expect(resultOf(units, -1).units).toEqual([[{ left: 0, killed: 3, fled: 7 }], [{ left: 0, killed: 6, fled: 4 }]]);
  });
});

/** Tallas's army beside Seat valley, which has a garrison and no army before it, and the order to march in. */
function siege(player: FactionCode, share = 1): Game {
  const s0 = api.newGame({ seed: 11, faction: 'basin' }), away = s0.armies.filter(a => a.faction !== 'valley'), units = s0.armies.find(a => a.faction === 'valley')!.units.filter(u => u.t !== 'rr_legate').slice(0, 3).map(u => ({ ...u, men: Math.max(1, Math.round(u.men * share)) }));
  const g = new Game(api, { ...s0, armies: away, garrisons: { 'capital:r-valley': units } });
  g.do({ kind: 'march', army: g.army('basin').id, to: '3,0' });
  g.s = api.open!({ ...g.s, player, ...(player === 'valley' && { heir: 'livara' as const }) } as CampaignState);
  return g;
}

describe('a battle against a garrison (#297)', () => {
  it('opens with the garrison on side 1, whichever side is his', () => {
    for (const [player, me] of [['basin', 0], ['valley', 1]] as const) {
      const g = siege(player), m = meeting(api, g.s)!, o = setupOf(api, g.s, 'Seat valley', on);
      expect(g.s.battle).toMatchObject({ defender: 0, place: 'capital:r-valley' });
      expect(m.me).toBe(me);
      expect(m.armies[1]).toMatchObject({ name: 'garrison of Seat valley', faction: 'valley', detail: 'full', mine: me === 1 });
      expect(o.names).toEqual(['Tallas', 'Aquilar']);
      expect(o.config().armies![1].units).toHaveLength(3);
      expect(o.campaign!.title).toBe('Battle at Seat valley');
      expect(names(o)[1]).toEqual(['Garrison of Seat valley']);
      expect(o.campaign!.sides[1].stand).toBe(me ? 'Holds the gate in the north. Yours.' : 'Holds the gate in the north.');
      expect(o.config().walls).toEqual(api.battleWalls(g.s));
      expect(o.config().walls!.length).toBeGreaterThan(1);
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

describe('a battle for a city with an army in it (#301)', () => {
  /** Two Aquilar armies and a garrison in Seat valley, and Tallas at the gate. */
  const city = (player: FactionCode): Game => {
    const g = new Game(api, api.newGame({ seed: 11, faction: 'basin' })), home = g.army('valley'), cut = (u: typeof home.units, id: number) => u.map((x, i) => ({ ...x, id: id + i }));
    const second = { ...home, id: 900, name: 'Second Aquilar army', units: cut(home.units.slice(1, 3), 910) };
    g.s = { ...g.s, nextId: 1000, armies: [...g.s.armies.filter(a => a.id !== home.id), { ...home, hex: '3,0', units: home.units.slice(0, 4) }, { ...second, hex: '3,0' }].sort((a, b) => a.id - b.id), garrisons: { 'capital:r-valley': cut(home.units.slice(3, 5), 920) } };
    g.do({ kind: 'march', army: g.army('basin').id, to: '3,0' });
    g.s = api.open!({ ...g.s, player, ...(player === 'valley' && { heir: 'livara' as const }) } as CampaignState);
    return g;
  };
  it('shows everybody on the defenders\' side, in the order they fight in', () => {
    for (const [player, me] of [['basin', 0], ['valley', 1]] as const) {
      const g = city(player), m = meeting(api, g.s)!, o = setupOf(api, g.s, 'Seat valley', on), foes = o.config().armies![1];
      expect(g.s.battle).toMatchObject({ defender: g.army('valley').id, place: 'capital:r-valley' });
      expect(m).toMatchObject({ me, stand: true });
      expect(names(o)[1]).toEqual([...['General Aurelio', 'Captain Valerio'].map(n => (g.s.player === 'valley' ? `Army of ${n}` : `Aquilar army of ${n}`)), 'Garrison of Seat valley']);
      const [, d] = m.armies;
      if (d.detail !== 'full') throw new Error('not counted');
      expect(d.units.map(u => u.men)).toEqual(foes.units.map(u => u.men)); expect(d.units).toHaveLength(8);
      expect(o.campaign!.warning).toBe(me ? 'If they lose, Seat valley and its region are lost.' : '');
      expect(o.campaign!.help.includes('Beat them all and Seat valley and its region are yours.')).toBe(!me);
      expect(o.campaign!.help).toContain(me ? 'Your men make a stand' : 'The defenders make a stand');
      expect(o.config().walls).toHaveLength(6); expect(foes.stand).toBe(true);
    }
  });
  it('falls at once when they lose', () => {
    const g = city('basin');
    g.fight(0, [0.6, 0], [0, 0.4]);
    expect(g.s.battle).toBeUndefined();
    expect(api.places(g.s).get('capital:r-valley')!.faction).toBe('basin');
  });
  it('is never said to be a chase: nobody runs from his own city, however few he is', () => {
    const g = new Game(api, api.newGame({ seed: 11, faction: 'basin' })), foe = g.army('valley'), few = foe.units.slice(0, 1).map(u => ({ ...u, men: 10 }));
    const aim = (hex: string, from: string) => {
      const s = put(put(g.s, foe.id, { hex, units: few }), g.army('basin').id, { hex: from }), seen = look(api, s), own = seen.find(a => a.mine) as OwnArmy, x = seen.find(a => a.id === foe.id)!, at = [...lookPlaces(api, s).values()].find(p => p.hex === hex), c = cityOf(x, at), a = aimAt(api, s, own, x, c);
      return { kind: a.kind, words: c && cityWords(own, x, c, seen) };
    };
    expect(aim('5,0', '6,0')).toEqual({ kind: 'flees', words: undefined }); // in the open
    for (const from of ['2,0', '0,0']) {
      const { kind, words } = aim('3,0', from);
      expect(kind).toBe('fights');
      expect(words!.title).toBe('Attack Seat valley'); expect(words!.go).toBe('Attack');
      expect(words!.facts.map(f => f.text)).toContain('Will fight'); expect(JSON.stringify(words)).not.toMatch(/flee|slip/i);
      expect(words!.facts[1]!.tip).toContain('In its own city nobody runs. Beat it and Seat valley and its region are yours.');
    }
  });
  it('plays again behind the same walls', () => {
    const o = setupOf(api, siege('basin').s, 'Seat valley', on), config = o.config();
    SIM.init(config); SIM.setAI(0, true); SIM.start();
    for (let i = 0; i < 30 * 45; i++) SIM.step(SIM.DT);
    const r = new Replayer(recordBattle(config));
    expect(r.S.walls).toEqual(config.walls); expect(r.S.stand).toEqual([false, true]);
    while (r.step()) { /* to its end */ }
    expect(r.matches()).toBe(true);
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

describe('what the card says about settling', () => {
  const order = { kind: 'battle', winner: 0, units: [[], []] } as const, losses = [{ least: 25, most: 95 }, { least: 76, most: 90 }] as const;
  it('tells each side how often it wins, when both could', () => {
    const byWinner = [[{ least: 25, most: 60 }, { least: 80, most: 90 }], [{ least: 70, most: 95 }, { least: 76, most: 79 }]] as const;
    expect(settleWords({ order, losses, byWinner, odds: 70 }, 0)).toEqual(['If settled: you win 7 times in 10', 'If you win: you lose 25 to 60 men, they lose 80 to 90 men', 'If you lose: you lose 70 to 95 men, they lose 76 to 79 men']);
    expect(settleWords({ order, losses, byWinner, odds: 90 }, 1)).toEqual(['If settled: you win once in 10', 'If you win: you lose 76 to 79 men, they lose 70 to 95 men', 'If you lose: you lose 80 to 90 men, they lose 25 to 60 men']);
    expect(settleWords({ order, losses, odds: 70 }, 0)).toEqual(['If settled: you win 7 times in 10', 'You lose 25 to 95 men, they lose 76 to 90 men']);
    expect(settleTip({ order, losses, odds: 70 }, 0)).toContain('Either side can win.');
  });
  it('gives a close battle at a gate its number in the tooltip only, and any other battle there its tens', () => {
    const first = (odds: number, me: 0 | 1, gate: boolean) => settleWords({ order, losses, odds }, me, gate)[0];
    for (const odds of [20, 50, 80]) for (const me of [0, 1] as const) expect(first(odds, me, true)).toBe('If settled: either side can win');
    expect(first(90, 0, true)).toBe('If settled: you win 9 times in 10');
    expect(first(10, 0, true)).toBe('If settled: you win once in 10');
    expect(first(50, 0, false)).toBe('If settled: you win 5 times in 10');
    expect(settleTip({ order, losses, odds: 70 }, 1, true)).toContain('At a gate nobody can tell from the numbers alone. Of ten battles like this one you win about 3.');
    expect(settleTip({ order, losses, odds: 50 }, 0)).not.toContain('At a gate');
  });
  it('says first and plainly who wins when one side cannot, attacking or defending', () => {
    for (const odds of [undefined, 0, 100]) {
      // Without odds the engine settles only sure battles, and its order says who wins: side 0 here.
      const o = { order, losses, ...(odds !== undefined && { odds }) }, first = (me: 0 | 1) => settleWords(o, me)[0], wins = odds === 0 ? 1 : 0;
      expect(first(wins)).toBe('If settled: you are sure to win the battle');
      expect(first(wins ? 0 : 1)).toBe('If settled: you are sure to lose the battle');
      expect(settleWords(o, 0).slice(1)).toEqual(['You lose 25 to 95 men, they lose 76 to 90 men']);
      expect(settleWords(o, 1).slice(1)).toEqual(['You lose 76 to 90 men, they lose 25 to 95 men']);
      expect(settleTip(o, 0)).toContain('one side cannot win');
    }
  });
});
