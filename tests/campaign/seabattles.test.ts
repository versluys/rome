// A sea battle of the player's waits for his order (#379): when it does, how a turn goes on after it, and what a played one brings.
import { describe, expect, it } from 'vitest';
import { createCampaign } from '../../src/campaign';
import { readLand } from '../../src/campaign/land';
import { News } from '../../src/campaign/news';
import { PRIZE_HULL } from '../../src/campaign/rules';
import { clash, fightAtSea, readPlayed, tens } from '../../src/campaign/seabattle';
import { fromCampaign, SeaBattle, toCampaign } from '../../src/naval';
import { FACTIONS, type CampaignFleet, type CampaignOrder, type CampaignState, type CampaignUnit, type SeaOrder, type Ship } from '../../src/shared/campaign';
import type { FactionCode, WaterKind } from '../../src/shared/hexmap';
import type { SeaBattleResult, ShipOutcome } from '../../src/shared/naval';
import { count, fed, Game, mainOnly, put, reload, row, small } from './world';

const foot = (id: number, n: number): CampaignUnit[] => Array.from({ length: Math.ceil(n / 80) }, (_, i) => ({ id: id + i, t: 'warband', name: `Foot ${i}`, men: Math.min(80, n - i * 80) }));
const ships = (id: number, t: string, n: number, hull = 100): Ship[] => Array.from({ length: n }, (_, i) => ({ id: id + i, t, name: `${t} ${id + i}`, hull }));
const fleet = (id: number, faction: FactionCode, hex: string, n: number, more: Partial<CampaignFleet> = {}, t = 'span'): CampaignFleet => ({ id, faction, name: `Fleet ${id}`, hex, left: 2400, ships: ships(id + 1, t, n), ...more });
const water = (n: number, r: number, kind: WaterKind): Record<string, WaterKind> => Object.fromEntries(row(n, r).map(h => [h, kind]));
/** A coast with two rows of sea before it: Morivik's harbor at 0,0 and Aquilar's at 39,0. */
const WORLD = small({
  hexes: [...row(40), ...row(40, 1)], seats: { cascadia: '0,0', valley: '39,0' }, water: { ...water(40, 0, 'coastal'), ...water(42, -1, 'coastal'), ...water(43, -2, 'open') },
  harbors: [{ id: 'west', hex: '0,0' }, { id: 'east', hex: '39,0' }], rules: { allowance: 24 },
});
const api = createCampaign(WORLD), l = readLand(WORLD);
/** Sea battles wait here, unlike in the other tests. */
function game(faction: FactionCode, ...all: CampaignFleet[]): Game {
  const s = fed(mainOnly(api.newGame({ seed: 5, faction, ...(faction === 'valley' && { heir: 'tavian' as const }) }))), g = new Game(api, { ...s, nextId: 5000, ...(all.length && { fleets: [...all].sort((a, b) => a.id - b.id) }) });
  g.waits = true;
  return g;
}
const ship = (g: Game, id: number): CampaignFleet | undefined => g.s.fleets?.find(f => f.id === id), SETTLE = { kind: 'seaBattle' } as const, END = { kind: 'endTurn' } as const;
const report = (g: Game) => g.events.find(e => e.kind === 'seaBattle')!.sea!;

describe('a sea battle of the player waits', () => {
  it('when he attacks: his fleet has sailed, the state says who fights, and nothing else has happened', () => {
    const g = game('cascadia', fleet(900, 'cascadia', '5,-1', 4), fleet(950, 'valley', '12,-1', 2), fleet(960, 'valley', '12,-1', 3)), was = g.s;
    g.do({ kind: 'sail', fleet: 900, to: '12,-1' });
    expect(g.s.seaBattle).toEqual({ attacker: 900, defenders: [960, 950], hex: '12,-1', seed: expect.any(Number) });
    expect('waiting' in g.s.seaBattle!).toBe(false);
    expect(ship(g, 900)!.hex).toBe('11,-1'); expect(ship(g, 900)!.left).toBeLessThan(2400);
    expect(g.s.fleets!.map(f => f.ships)).toEqual(was.fleets!.map(f => f.ships));
    expect([g.s.won, g.s.lost, g.s.battle]).toEqual([0, 0, undefined]);
    expect(g.events.some(e => e.kind === 'seaBattle')).toBe(false);
  });

  it('when somebody attacks him, and not when a fleet slips away', () => {
    const g = game('cascadia', fleet(900, 'cascadia', '30,-1', 3), fleet(950, 'valley', '39,0', 6)).do(END);
    expect(g.s.seaBattle).toMatchObject({ attacker: 950, defenders: [900], hex: '30,-1', waiting: [] });
    const ran = game('cascadia', fleet(900, 'cascadia', '30,-1', 3, {}, 'fin'), fleet(950, 'valley', '39,0', 6)).do(END);
    expect(ran.s.seaBattle).toBeUndefined(); expect(ran.text).toContain('and slips away');
    const mine = game('valley', fleet(900, 'valley', '20,-1', 6), fleet(950, 'cascadia', '22,-1', 3, {}, 'fin')).do({ kind: 'sail', fleet: 900, to: '22,-1' });
    expect(mine.s.seaBattle).toBeUndefined(); expect(ship(mine, 950)!.hex).toBe('0,0');
  });

  it('but one between two others is settled at once', () => {
    const s = { ...game('cascadia', fleet(900, 'cascadia', '11,-1', 4), fleet(950, 'valley', '12,-1', 3)).s, player: 'basin' as const }, land = l.of(s), next = fightAtSea(land, s, 900, 950, new News(land, s));
    expect(next.seaBattle).toBeUndefined(); expect(next.fleets).not.toEqual(s.fleets); expect([next.won, next.lost]).toEqual([0, 0]);
  });

  it('and every other order is refused until it is over', () => {
    const g = game('cascadia', fleet(900, 'cascadia', '11,-1', 4), fleet(950, 'valley', '12,-1', 3));
    expect(g.no(SETTLE)).toBe('No sea battle is waiting.');
    g.do({ kind: 'sail', fleet: 900, to: '12,-1' });
    const others: (CampaignOrder | SeaOrder)[] = [END, { kind: 'march', army: g.army('cascadia').id, to: '3,0' }, { kind: 'sail', fleet: 900, to: '5,-1' }, { kind: 'tax', level: 'low' }, { kind: 'build', harbor: 'west', t: 'fin' }];
    for (const o of others) expect(g.no(o)).toBe('Two fleets have met. Settle that battle first.');
    expect(g.no({ kind: 'battle', winner: 0, units: [[], []] })).toBe('The battle that waits is at sea. No armies have met.');
    const at = g.army('valley'), field = game('cascadia');
    field.s = put(put(field.s, field.army('cascadia').id, { hex: '10,1', left: 2400 }), at.id, { hex: '12,1' });
    field.do({ kind: 'march', army: field.army('cascadia').id, to: '12,1' });
    expect(field.s.battle).toBeDefined();
    expect(field.no(SETTLE)).toBe('Two armies have met. Settle that battle first.');
  });

  it('survives a save, and is settled by its own seed: the same result, report and film every time', () => {
    const g = game('cascadia', fleet(900, 'cascadia', '11,-1', 4), fleet(950, 'valley', '12,-1', 3)).do({ kind: 'sail', fleet: 900, to: '12,-1' }), before = g.s, twin = new Game(api, api.open!(reload(before)));
    expect(reload(before)).toEqual(before);
    g.do(SETTLE); twin.do(SETTLE);
    expect(api.hash(twin.s)).toBe(api.hash(g.s)); expect(twin.events).toEqual(g.events);
    const by = clash({ ships: ships(901, 'span', 4) }, { ships: ships(951, 'span', 3) }, before.seaBattle!.seed), r = report(g);
    expect(r).toMatchObject({ hex: '12,-1', seed: before.seaBattle!.seed, winner: by.winner, rounds: by.rounds, film: by.film }); expect('played' in r).toBe(false);
    expect('seaBattle' in g.s).toBe(false); expect(g.s.rng).toBe(before.rng); expect(g.s.won + g.s.lost).toBe(by.winner === -1 ? 0 : 1);
    if (ship(g, 900)) expect(ship(g, 900)!.left).toBe(0);
  });
});

describe('a turn that sea battles stop', () => {
  /** Two of Aquilar's fleets each go for one of his. Two more of his have a far goal, and his army marches on Aquilar's seat. */
  const scene = (): Game => {
    const g = game('cascadia', fleet(800, 'valley', '39,0', 6), fleet(810, 'valley', '38,-1', 5), fleet(900, 'cascadia', '33,-1', 5), fleet(910, 'cascadia', '30,-2', 4), fleet(920, 'cascadia', '2,-1', 1, { goal: '18,-2' }), fleet(930, 'cascadia', '4,-2', 1, { goal: '20,-2' }));
    g.s = put(put(g.s, g.army('cascadia').id, { hex: '36,1', goal: '39,0' }), g.army('valley').id, { hex: '39,0' });
    return g;
  };

  it('stops at two in a row and then at a battle on land, with every fleet sailing once and the armies last', () => {
    const g = scene(), sailed = new Map<number, number>(), tally = (): void => { for (const e of g.events) if (e.kind === 'sailed' && e.path && e.fleet !== undefined) sailed.set(e.fleet, (sailed.get(e.fleet) ?? 0) + 1); }, me = g.army('cascadia').id, turn = g.s.turn;
    g.do(END); tally();
    expect(g.s.turn).toBe(turn + 1);
    expect(g.s.seaBattle).toMatchObject({ attacker: 800, waiting: [810, 900, 910, 920, 930] });
    expect(ship(g, 920)!.hex).toBe('2,-1'); expect(g.s.armies.find(a => a.id === me)!.hex).toBe('36,1');
    const first = g.s.seaBattle!.defenders[0]!;
    g.s = reload(g.s);
    g.do(SETTLE); tally();
    expect(g.events.filter(e => e.kind === 'seaBattle')).toHaveLength(1);
    expect(g.s.turn).toBe(turn + 1); expect(g.events.some(e => e.kind === 'turn')).toBe(false);
    expect(g.s.seaBattle).toMatchObject({ attacker: 810, waiting: [900, 910, 920, 930] });
    expect(g.s.seaBattle!.defenders).not.toContain(first);
    expect(g.s.armies.find(a => a.id === me)!.hex).toBe('36,1'); expect(g.s.battle).toBeUndefined();
    g.do(SETTLE); tally();
    expect(g.s.seaBattle).toBeUndefined();
    expect(g.s.battle).toMatchObject({ attacker: me, defender: g.army('valley').id });
    expect([sailed.get(920), sailed.get(930)]).toEqual([1, 1]);
    for (const [id, from] of [[920, '2,-1'], [930, '4,-2']] as const) { const f = ship(g, id)!; expect(f.hex).not.toBe(from); expect(f.left).toBeLessThan(2400); }
    g.do(api.settling!(g.s)!.order);
    expect(g.s.battle).toBeUndefined(); expect(g.s.turn).toBe(turn + 1);
    expect(g.s.won + g.s.lost).toBe(3);
    g.do(END); expect(g.s.turn).toBe(turn + 2);
  });

  it('skips fleets that are gone, and goes on the same after a played battle', () => {
    const g = scene().do(END), b = g.s.seaBattle!, seed = reload(g.s);
    // His first fleet is sunk to the last ship. It stood on the list of those still to sail.
    const lost: SeaBattleResult = { winner: 0, ships: [ship(g, 800)!.ships.flatMap(x => Array(3).fill({ squadron: x.id, hull: 90 })), ship(g, b.defenders[0]!)!.ships.flatMap(x => Array(3).fill({ squadron: x.id, hull: 0 }))] };
    expect(b.waiting).toContain(b.defenders[0]);
    g.do({ kind: 'seaBattle', played: lost });
    expect(ship(g, b.defenders[0]!)).toBeUndefined();
    expect(g.s.seaBattle).toMatchObject({ attacker: 810 });
    g.do(SETTLE); expect(g.s.seaBattle).toBeUndefined(); expect(g.s.battle).toBeDefined();
    const again = new Game(api, seed).do({ kind: 'seaBattle', played: lost }); // settles the second
    expect(api.hash(again.s)).toBe(api.hash(g.s));
  });

  it('a battle by his own order sets nobody else going', () => {
    const g = scene(); g.s = { ...g.s, fleets: g.s.fleets!.filter(f => f.faction === 'cascadia' || f.id === 810) };
    g.do({ kind: 'sail', fleet: 910, to: '38,-1' }).do(SETTLE);
    expect(g.s.seaBattle).toBeUndefined(); expect(g.s.battle).toBeUndefined();
    expect(ship(g, 920)!.hex).toBe('2,-1'); expect(g.army('cascadia').hex).toBe('36,1');
  });
});

type Lot = [hull: number, how?: 'taken' | 'gone' | 'stuck'];
const out = (id: number, ...all: Lot[]): ShipOutcome[] => all.map(([hull, how]) => ({ squadron: id, hull, ...(how && { [how]: true as const }) }));
const WHOLE: Lot[] = [[100], [100], [100]];

describe('how a played battle is read', () => {
  /** What becomes of one squadron, 951, of a side that is beaten, that wins, or that fights to a draw. */
  const read = (winner: 0 | 1 | -1, ...lots: Lot[]) => { const r = readPlayed([{ ships: ships(901, 'span', 1) }, { ships: ships(951, 'fin', 1) }], { winner, ships: [out(901, ...WHOLE), out(951, ...lots)] }); if (typeof r === 'string') throw new Error(r); return { left: r.fleets[1][0]?.hull, prize: r.prizes[0]?.hull }; };

  it('the winner has all his ships that float, also those that were taken, stuck or gone', () => {
    expect(read(1, [80], [80], [80])).toEqual({ left: 80 });
    expect(read(1, [50, 'taken'], [20, 'stuck'], [0])).toEqual({ left: 24 }); // 70 over 3, rounded up
    expect(read(1, [1], [0], [0, 'taken'])).toEqual({ left: 1 });
    expect(read(1, [60, 'gone'], [0], [0])).toEqual({ left: 20 });
    expect(read(1, [0], [0], [0])).toEqual({});
  });
  it('he keeps a beaten squadron when he holds 2 of its 3 ships, and one that escaped is lost', () => {
    expect(read(0, [30, 'taken'], [20, 'stuck'], [100, 'gone'])).toEqual({ prize: 17 });
    expect(read(0, [30, 'taken'], [21, 'taken'], [0])).toEqual({ prize: 17 });
    expect(read(0, [100, 'taken'], [100, 'taken'], [100, 'stuck'])).toEqual({ prize: PRIZE_HULL });
  });
  it('with fewer, the squadron stays with the beaten, as what escaped', () => {
    expect(read(0, [100, 'taken'], [40], [50, 'gone'])).toEqual({ left: 30 });
    expect(read(0, [100, 'taken'], [0, 'taken'], [40])).toEqual({ left: 14 }); // one that burned is held by nobody
    expect(read(0, [100, 'stuck'], [0], [0])).toEqual({});
    expect(read(0, [70], [80], [90])).toEqual({ left: 80 });
    expect(read(0, [0], [0], [0])).toEqual({});
  });
  it('after a draw nobody keeps anything: what was taken is lost, and what was stuck gets away', () => {
    expect(read(-1, [100, 'taken'], [100, 'taken'], [60])).toEqual({ left: 20 });
    expect(read(-1, [40, 'stuck'], [40, 'stuck'], [40, 'gone'])).toEqual({ left: 40 });
    expect(read(-1, [100, 'taken'], [100, 'taken'], [100, 'taken'])).toEqual({});
  });

  it('refuses a result that does not fit, and the battle still waits', () => {
    const g = game('cascadia', fleet(900, 'cascadia', '11,-1', 2), fleet(950, 'valley', '12,-1', 2)).do({ kind: 'sail', fleet: 900, to: '12,-1' }), mine = [...out(901, ...WHOLE), ...out(902, ...WHOLE)], his = [...out(951, ...WHOLE), ...out(952, ...WHOLE)];
    const no = (winner: number, a: readonly ShipOutcome[], b: readonly ShipOutcome[]): string => g.no({ kind: 'seaBattle', played: { winner: winner as 0, ships: [a, b] } });
    for (const w of [2, 0.5, NaN]) expect(no(w, mine, his)).toBe('A sea battle is won by one side or ends in a draw. The battle still has to be settled.');
    for (const [a, b] of [[his, mine], [mine, [...his, ...out(999, ...WHOLE)]]] as const) expect(no(0, a, b)).toContain('a squadron that did not fight on that side');
    for (const b of [his.slice(1), [...his, his[0]!], [], out(951, ...WHOLE)]) expect(no(0, mine, b)).toContain('does not tell of 3 ships for every squadron');
    for (const hull of [-1, 101, 33.5, NaN]) expect(no(0, mine, [{ squadron: 951, hull }, ...his.slice(1)])).toContain('a whole number from 0 to 100');
    expect(g.s.seaBattle).toBeDefined();
    g.do({ kind: 'seaBattle', played: { winner: -1, ships: [mine, his] } }); expect([g.s.won, g.s.lost]).toEqual([0, 0]);
  });
});

describe('what follows a played battle', () => {
  const scene = (): Game => {
    const g = game('cascadia', fleet(950, 'valley', '12,-1', 3)), army = { ...g.army('cascadia'), units: foot(700, 300), left: 2400 };
    g.s = { ...g.s, armies: g.s.armies.filter(a => a.faction !== 'cascadia'), fleets: [fleet(900, 'cascadia', '11,-1', 3, { army }), ...g.s.fleets!] };
    return g.do({ kind: 'sail', fleet: 900, to: '12,-1' });
  };

  it('he wins: prizes join his fleet, men drown with his squadrons, the beaten run home, and the report has no film', () => {
    const g = scene();
    g.do({ kind: 'seaBattle', played: { winner: 0, ships: [
      [...out(901, [90], [90], [90]), ...out(902, [60, 'taken'], [60], [0]), ...out(903, [0], [0], [0])],
      [...out(951, [50, 'taken'], [10, 'stuck'], [80]), ...out(952, [100, 'taken'], [60], [60, 'gone']), ...out(953, [0], [0], [0])],
    ] } });
    const mine = ship(g, 900)!, his = ship(g, 950)!, r = report(g);
    expect(mine.ships.map(x => [x.id, x.hull])).toEqual([[901, 90], [902, 40], [951, 20]]);
    expect(mine).toMatchObject({ hex: '11,-1', left: 0 }); expect(count(mine.army!)).toBe(200);
    expect(his.ships.map(x => [x.id, x.hull])).toEqual([[952, 40]]); expect(his.hex).toBe('39,0');
    expect(r).toMatchObject({ rounds: 0, played: true, winner: 0, sides: [{ ships: 3, sunk: 1, prizes: 1, aboard: 300, drowned: 100 }, { ships: 3, sunk: 2 }] }); expect('film' in r).toBe(false);
    expect([g.s.won, g.s.lost]).toEqual([1, 0]); expect(g.s.seaBattle).toBeUndefined();
    expect(g.text).toContain('The Fleet 900 beats the Fleet 950'); expect(g.text).toContain('The Fleet 900 loses 1 squadron of 3, and 100 men aboard drown. The Fleet 950 loses 2 squadrons of 3. The Fleet 900 keeps 1 squadron it has taken.');
  });
  it('he loses: his fleet runs to its harbor, and the enemy has the prize', () => {
    const g = scene();
    g.do({ kind: 'seaBattle', played: { winner: 1, ships: [[...out(901, [90, 'taken'], [90, 'taken'], [90]), ...out(902, [60], [60], [0]), ...out(903, [30], [0], [0])], [...out(951, ...WHOLE), ...out(952, ...WHOLE), ...out(953, ...WHOLE)]] } });
    expect(ship(g, 900)).toMatchObject({ hex: '0,0', left: 0 }); expect(ship(g, 900)!.ships.map(x => [x.id, x.hull])).toEqual([[902, 40], [903, 10]]);
    expect(ship(g, 950)!.ships.map(x => [x.id, x.hull])).toEqual([[901, PRIZE_HULL], [951, 100], [952, 100], [953, 100]]);
    expect([g.s.won, g.s.lost]).toEqual([0, 1]);
  });
  it('a winner whose own ships are all sunk sails on in those he took', () => {
    const g = scene();
    g.do({ kind: 'seaBattle', played: { winner: 0, ships: [[901, 902, 903].flatMap(id => out(id, [0], [0], [0])), [951, 952, 953].flatMap(id => out(id, [90, 'taken'], [90, 'taken'], [0]))] } });
    expect(g.s.fleets).toHaveLength(1); expect(ship(g, 900)!.ships.map(x => x.id)).toEqual([951, 952, 953]); expect(ship(g, 900)!.army).toBeUndefined();
  });
});

describe('what the screens ask', () => {
  it('nothing while none waits', () => { const { s } = game('cascadia', fleet(900, 'cascadia', '11,-1', 1)); expect([api.sea!.battle!(s), api.sea!.settling!(s)]).toEqual([null, null]); });

  it('the battle as the naval battle wants it, whoever sailed at whom, and several fleets as one side', () => {
    const g = game('cascadia', fleet(900, 'cascadia', '11,-1', 1, { ships: ships(901, 'span', 1, 55) }), fleet(950, 'valley', '12,-1', 1), fleet(960, 'valley', '12,-1', 2)).do({ kind: 'sail', fleet: 900, to: '12,-1' }), was = JSON.stringify(g.s);
    expect(api.sea!.battle!(g.s)).toEqual({ seed: g.s.seaBattle!.seed, player: 0, where: expect.stringMatching(/^(off|at|in|on) /), sides: [
      { faction: 'cascadia', name: 'Fleet 900', squadrons: [{ id: 901, t: 'span', name: 'span 901', hull: 55, ships: 3 }] },
      { faction: 'valley', name: 'Fleet 960', squadrons: [951, 961, 962].map(id => ({ id, t: 'span', name: `span ${id}`, hull: 100, ships: 3 })) },
    ] });
    api.sea!.settling!(g.s); expect(JSON.stringify(g.s)).toBe(was);
    expect(api.sea!.battle!(game('cascadia', fleet(900, 'cascadia', '30,-1', 3), fleet(950, 'valley', '39,0', 6)).do(END).s)).toMatchObject({ player: 1, sides: [{ faction: 'valley' }, { faction: 'cascadia' }] });
  });

  it('the odds in whole tens that never promise what is not sure', () => {
    for (const [wins, draws, want] of [[[100, 0], 0, [100, 0]], [[99, 1], 0, [90, 10]], [[0, 100], 0, [0, 100]], [[55, 45], 0, [60, 40]], [[45, 55], 0, [50, 50]], [[99, 0], 1, [90, 0]], [[2, 96], 2, [10, 90]], [[40, 40], 20, [40, 40]], [[0, 0], 100, [0, 0]]] as const) expect(tens(wins, draws), `${wins} ${draws}`).toEqual(want);
    for (let a = 0; a <= 100; a++) for (let b = 0; a + b <= 100; b++) { const [x, y] = tens([a, b], 100 - a - b); expect(x % 10 + y % 10).toBe(0); expect(x + y).toBeLessThanOrEqual(100); expect([x === 0, y === 0, x === 100, y === 100]).toEqual([a === 0, b === 0, a === 100, b === 100]); if (a + b === 100) expect(x + y).toBe(100); expect(Math.max(Math.abs(x - a), Math.abs(y - b))).toBeLessThanOrEqual(15); }
  });

  it('what settling brings: always the same answer, the order that does it, and the result within it', () => {
    for (const [n, m] of [[4, 3], [3, 4], [1, 8], [8, 1]] as const) for (let seed = 1; seed < 8; seed++) {
      const g = game('cascadia', fleet(900, 'cascadia', '11,-1', n), fleet(950, 'valley', '12,-1', m)); g.s = { ...g.s, rng: seed };
      g.do({ kind: 'sail', fleet: 900, to: '12,-1' });
      const offer = api.sea!.settling!(g.s)!; expect(api.sea!.settling!(reload(g.s))).toEqual(offer); expect(offer.order).toEqual(SETTLE);
      for (const w of [0, 1] as const) expect(offer.byWinner[w] === null).toBe(offer.odds[w] === 0);
      const { sides, winner } = report(g.do(offer.order)); if (winner === -1) continue;
      sides.forEach((x, i) => { const { least, most } = offer.byWinner[winner]![i]!; expect(x.sunk).toBeGreaterThanOrEqual(least); expect(x.sunk).toBeLessThanOrEqual(most); });
      if (n === 8) expect(offer).toMatchObject({ odds: [100, 0], byWinner: [expect.anything(), null] });
    }
  });

  it('quickly, with 20 squadrons on each side', () => {
    const g = game('cascadia', fleet(900, 'cascadia', '11,-1', 20), fleet(950, 'valley', '12,-1', 20)).do({ kind: 'sail', fleet: 900, to: '12,-1' }), all = Array.from({ length: 15 }, () => { const from = performance.now(); api.sea!.settling!(g.s); return performance.now() - from; }).sort((a, b) => a - b);
    console.log(`the odds of a sea battle of 20 squadrons a side: ${all[7]!.toFixed(1)} ms, the slowest ${all[14]!.toFixed(1)}`);
    // Asked once, when the card of the battle opens. 11 ms on a free Mac, 21 to 26 on a busy one in low power mode: 60 leaves room for a slow test machine and is still not felt.
    expect(all[7]).toBeLessThan(60);
  });
});

describe('the whole way, with the real naval battle and the computer on both sides', () => {
  const fought = (g: Game): SeaBattleResult => {
    const setup = api.sea!.battle!(g.s)!, b = new SeaBattle({ ...fromCampaign(setup), computer: [true, true] });
    for (let i = 0; b.winner === null; i++) { if (i > 100_000) throw new Error('it does not end'); b.step(); }
    return toCampaign(setup, b);
  };
  it.each([['he attacks', 0], ['he is attacked', 1]] as const)('%s', (_, me) => {
    const g = me ? game('cascadia', fleet(900, 'cascadia', '30,-1', 2, { ships: [...ships(901, 'span', 1, 70), ...ships(902, 'fin', 1)] }), fleet(950, 'valley', '39,0', 3)).do(END) : game('cascadia', fleet(900, 'cascadia', '11,-1', 3), fleet(950, 'valley', '12,-1', 1)).do({ kind: 'sail', fleet: 900, to: '12,-1' });
    expect(api.sea!.battle!(g.s)!.player).toBe(me);
    const before = g.s, played = fought(g), hull = (all: readonly ShipOutcome[]): number => all.reduce((n, o) => n + o.hull, 0), was = new Map(before.fleets!.flatMap(f => f.ships).map(x => [x.id, x.hull]));
    g.do({ kind: 'seaBattle', played: JSON.parse(JSON.stringify(played)) as SeaBattleResult });
    const r = report(g), { winner } = played; expect(winner).not.toBe(-1); if (winner === -1) return;
    expect(r).toMatchObject({ played: true, rounds: 0, winner }); expect(g.s.seaBattle).toBeUndefined();
    expect([g.s.won, g.s.lost]).toEqual(winner === me ? [1, 0] : [0, 1]);
    const [w, b] = ([winner, 1 - winner] as (0 | 1)[]).map(i => g.s.fleets?.find(f => f.id === r.sides[i]!.fleet)), side = r.sides[winner], other = r.sides[1 - winner]!;
    expect(w!.ships.length).toBe(side.ships - side.sunk + (side.prizes ?? 0)); expect(b?.ships.length ?? 0).toBe(other.ships - other.sunk);
    // Nobody has gained any hull, and what the winner has of his own is what floats of it.
    for (const x of g.s.fleets!.flatMap(f => f.ships)) expect(x.hull).toBeLessThanOrEqual(was.get(x.id)!);
    const own = w!.ships.filter(x => played.ships[winner].some(o => o.squadron === x.id)); for (const x of own) expect(x.hull).toBe(Math.ceil(hull(played.ships[winner].filter(o => o.squadron === x.id)) / 3));
    expect(FACTIONS).toContain(w!.faction);
    const again = new Game(api, reload(before)); again.waits = true; expect(api.hash(again.do({ kind: 'seaBattle', played: fought(again) }).s)).toBe(api.hash(g.s));
  }, 60_000);
});

it('a state from before there were any opens as it did', () => { const { s } = game('cascadia', fleet(900, 'cascadia', '11,-1', 1)), old: CampaignState = reload(s); expect(api.open!(old)).toEqual(old); expect('seaBattle' in api.open!(old)).toBe(false); });
