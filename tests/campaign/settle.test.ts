// Settling a battle without playing it (Eric, Dec 24; every battle since #326): the odds, what it costs, that it
// repeats, and that everything after it is what follows a played battle. How near the rule comes to real battles is
// measured by settling/run.ts, not here.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { createCampaign } from '../../src/campaign';
import { siteKey } from '../../src/campaign/fields';
import { SETTLE_GATE, SETTLE_GROUND, SETTLE_SURE, SETTLE_WORN } from '../../src/campaign/rules';
import { chances, holds, strength, type Circumstance } from '../../src/campaign/settle';
import { TYPES } from '../../src/data/units';
import type { CampaignState, CampaignUnit, SettleOffer } from '../../src/shared/campaign';
import type { BattlefieldsFile, BattleSquare, BattleTagsFile, FactionCode } from '../../src/shared/hexmap';
import { SIM } from '../../src/sim';
import { count, Game, mainOnly, put, reload, row, small } from './world';

const HOOD = 'capital:r-Hood';
const api = createCampaign(small({
  hexes: row(60), seats: { valley: '59,0', basin: '0,0', cascadia: '40,0' }, rules: { allowance: 30 },
  more: [{ name: 'Hood', faction: 'cascadia', hex: '8,0', hexes: ['7,0', '9,0', '10,0'] }],
}));
const units = (t: keyof typeof TYPES, men: number, id: number): CampaignUnit[] => Array.from({ length: Math.ceil(men / TYPES[t].men) }, (_, i) => ({ id: id + i, t, name: `${t} ${i + 1}`, men: Math.min(TYPES[t].men, men - i * TYPES[t].men) }));
interface Scene { men: number; how?: 'gate' | 'stand' | 'open'; player?: FactionCode; seed?: number; army?: CampaignUnit[]; foot?: keyof typeof TYPES }
/** Tallas's main army has marched at `men` foot of Morivik: the garrison of Hood, or an army in the open with an order to stand or without. */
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

describe('settling a battle', () => {
  it('is offered for a garrison, a stand and an army shut in, whichever side is his', () => {
    for (const how of ['gate', 'stand', 'open'] as const) for (const player of ['basin', 'cascadia'] as const) {
      const o = offer(met({ men: 100, how, player }))!;
      expect(o.order).toMatchObject({ kind: 'battle', winner: 0 });
      for (const l of o.losses) { expect(l.least).toBeGreaterThan(0); expect(l.most).toBeGreaterThan(l.least); }
    }
  });

  it('is offered for every battle that waits, and for none that does not', () => {
    const g = met({ men: 100 });
    expect(offer(new Game(api, g.fight(0, [0.9, 0.1]).s))).toBeNull();
    for (const how of ['gate', 'stand', 'open'] as const) for (const men of [250, 400, 700, 1200]) expect(offer(met({ men, how })), `${how} ${men}`).not.toBeNull();
  });

  it('says 0 or 100 only when one side cannot win: what the men are worth decides, not how many they are', () => {
    // 400 Archers against 100 Heavy Infantry can lose, 700 cannot be stopped.
    const worth = (n: number): number => (100 * n * TYPES.archer.val) / (100 * TYPES.heavy.val);
    expect([worth(400) < SETTLE_SURE, worth(700) > SETTLE_SURE]).toEqual([true, true]);
    const odds = (o: Scene): number => offer(met({ how: 'open', ...o }))!.odds!;
    expect(odds({ men: 100, army: units('archer', 400, 1000) })).toBe(90);
    expect(odds({ men: 100, army: units('archer', 700, 1000) })).toBe(100);
    expect(odds({ men: 100, foot: 'ta_levy', army: units('rr_horse', 280, 1000) })).toBe(100);
    expect(odds({ men: 700, army: units('archer', 240, 1000) })).toBe(0);
  });

  it('counts something for the men a unit has lost, and more of it in the field than at a gate', () => {
    const half = units('heavy', TYPES.heavy.men, 1).map(u => ({ ...u, men: TYPES.heavy.men / 2 })), whole = units('heavy', TYPES.heavy.men, 1), share = (how: 'open' | 'stand' | 'gate'): number => strength(half, how) / strength(whole, how);
    for (const [how, n] of [['open', SETTLE_WORN.field], ['stand', SETTLE_WORN.field], ['gate', SETTLE_WORN.gate]] as const) expect(share(how), how).toBeCloseTo(0.5 + n / 200, 3);
    expect(share('open')).toBeGreaterThan(share('gate'));
  });

  it('reckons a gate harder to storm when very many men meet there, and in the open and at a shut gate it makes no difference', () => {
    const at = (how: Circumstance): number[] => [1, 400, 1000, 1350, 1700, 2400, 9000].map(men => holds(how, men)), [few, many] = [SETTLE_GATE[0][1], SETTLE_GATE[1][1]];
    expect([SETTLE_GATE[0][0], SETTLE_GATE[1][0]]).toEqual([1000, 2400]);
    expect(at('gate')).toEqual([few, few, few, few + (many - few) / 4, (few + many) / 2, many, many]);
    for (const how of ['open', 'stand', 'ram', 'roof', 'axes'] as const) expect(new Set(at(how)).size, how).toBe(1);
    // However many come, an open gate is never harder than one that has to be broken first, and more men are never worse for either side.
    expect(Math.max(...at('gate'))).toBeLessThanOrEqual(holds('ram', 1));
    for (const side of [0, 1] as const) for (let n = 1, was = side ? 1e9 : 0; n <= 20; n++) {
      const more = units('heavy', 80 * n, 1), other = units('heavy', 400, 500), { ratio } = side ? chances(other, more, 'gate') : chances(more, other, 'gate');
      if (side) expect(ratio).toBeLessThan(was); else expect(ratio).toBeGreaterThan(was);
      was = ratio;
    }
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

  it('stays inside what he was told in close battles too, whoever wins, and wins about as often as the odds say', () => {
    for (const how of ['gate', 'stand', 'open'] as const) for (const men of [240, 400, 520, 640, 900, 1300]) {
      const g = met({ men, how }), won = Array.from({ length: 200 }, (_, seed) => {
        const o = offer({ ...g, s: { ...g.s, battle: { ...g.s.battle!, seed } } } as Game)!, [a, d] = api.battleArmies(g.s)!;
        for (const k of [0, 1] as const) {
          const told = o.byWinner![o.order.winner as 0 | 1]![k];
          expect(lost(o, k), `${how} ${men} ${seed}`).toBeGreaterThanOrEqual(told.least); expect(lost(o, k)).toBeLessThanOrEqual(told.most);
          expect(o.losses[k].least).toBeLessThanOrEqual(told.least); expect(o.losses[k].most).toBeGreaterThanOrEqual(told.most);
          expect([o.byWinner![0] === null, o.byWinner![1] === null]).toEqual([o.odds === 0, o.odds === 100]);
          o.order.units[k].forEach((u, i) => expect(u.left + u.killed + u.fled).toBe((k ? d : a).units[i]!.men));
          expect(o.order.units[k].some(u => u.left > 0)).toBe(o.order.winner === k);
        }
        // Whoever wins keeps his general.
        if (o.order.winner === 0) expect(o.order.units[0][0]!.left).toBeGreaterThan(0);
        return { o, first: o.order.winner === 0 };
      }), share = won.filter(x => x.first).length / 2, { odds } = won[0]!.o;
      expect(won.every(x => x.o.odds === odds)).toBe(true);
      expect(odds! % 10).toBe(0);
      if (odds === 100 || odds === 0) expect(share).toBe(odds); else expect(Math.abs(share - odds!), `${how} ${men}: ${share} for ${odds}`).toBeLessThan(15);
    }
  });

  it('keeps every man in his place for the smallest armies too', () => {
    const few = (sizes: readonly number[], t: keyof typeof TYPES, id: number): CampaignUnit[] => sizes.map((men, i) => ({ id: id + i, t, name: `${t} ${i}`, men }));
    for (const how of ['gate', 'stand', 'open'] as const) for (const mine of [[1], [2], [3], [16], [4, 1]]) for (const his of [[1], [2], [5], [16], [1, 1, 1]]) for (const guards of [true, false]) {
      const g = met({ men: 60, how }), foe = few(his, guards ? 'hc_hearth' : 'archer', 900), s: CampaignState = { ...g.s, garrisons: how === 'gate' ? { [HOOD]: foe } : {}, armies: g.s.armies.map(a => (a.id === 2 ? { ...a, units: few(mine, guards ? 'rr_legate' : 'heavy', 1000) } : a.id === 3 ? { ...a, units: foe } : a)) };
      for (let seed = 0; seed < 60; seed++) {
        const at = { ...s, battle: { ...s.battle!, seed } }, o = api.settling!(at)!;
        for (const k of [0, 1] as const) { expect(lost(o, k), `${how} ${mine} ${his} ${seed}`).toBeGreaterThanOrEqual(o.losses[k].least); expect(lost(o, k)).toBeLessThanOrEqual(o.losses[k].most); }
        expect(o.order.units[o.order.winner as 0 | 1].some(u => u.left > 0)).toBe(true);
        expect(api.apply(at, o.order).ok).toBe(true);
      }
    }
  });

  it('gives the better odds to the stronger side, to a general, to a stand and to a wall', () => {
    const foot = units('heavy', 400, 1), more = units('heavy', 480, 1), guard = units('rr_legate', 16, 90);
    expect(Math.abs(chances(foot, foot, 'open').chance - 5000)).toBeLessThan(500);
    expect(chances(more, foot, 'open').chance).toBeGreaterThan(6500);
    expect(strength([...guard, ...foot])).toBeGreaterThan(strength(foot));
    // His guard counts for its horsemen only when nobody else is there.
    expect(strength([...units('rr_legate', 5, 90), ...foot])).toBe(strength([...guard, ...foot]));
    expect(strength(guard)).toBeGreaterThan(strength(units('rr_legate', 5, 90)));
    for (const how of ['stand', 'gate'] as const) expect(chances(foot, foot, how).chance).toBeLessThan(3500);
    // Two thin units are worth more than one whole one with as many men, and archers less when nobody stands before them.
    const [whole] = units('heavy', 80, 1);
    expect(strength([{ ...whole!, men: 40 }, { ...whole!, id: 2, men: 40 }])).toBeGreaterThan(strength([whole!]));
    const bows = units('archer', 600, 50);
    expect(strength([...bows, ...foot]) - strength(foot)).toBeGreaterThan(strength(bows));
    expect(strength([...bows, ...units('archer', 60, 80)])).toBeGreaterThan(strength(bows));
  });

  it('never makes a side weaker for more men in a unit or for one more unit, whatever the armies and the place', () => {
    // Splitting a unit in two is another matter: thin units fight better man for man, so the parts count for up to a tenth more. No order splits a unit.
    let x = 7;
    const r = (n: number): number => { x = (Math.imul(x, 1103515245) + 12345) >>> 0; return Math.floor((x / 4294967296) * n); }, kinds = (Object.keys(TYPES) as (keyof typeof TYPES)[]).filter(t => TYPES[t].val > 0);
    const any = (id: number): CampaignUnit => { const t = kinds[r(kinds.length)]!, { men } = TYPES[t]; return { id, t, name: '', men: r(2) ? men : 1 + r(men) }; }, army = (id: number): CampaignUnit[] => Array.from({ length: 1 + r(12) }, (_, i) => any(id + i));
    for (let i = 0; i < 6000; i++) {
      const a = army(1), d = army(50), how = (['open', 'stand', 'gate', 'ram', 'axes'] as const)[r(5)]!, k = r(a.length), was = chances(a, d, how).ratio - 1e-6;
      const fuller = a.map((u, j) => (j === k ? { ...u, men: Math.min(TYPES[u.t as keyof typeof TYPES].men, u.men + 1 + r(80)) } : u)), told = `${how}: ${[...a, ...d].map(u => `${u.men} ${u.t}`).join(', ')}`;
      expect(chances(fuller, d, how).ratio, told).toBeGreaterThanOrEqual(was); expect(chances([...a, any(99)], d, how).ratio, told).toBeGreaterThanOrEqual(was);
    }
    const thin = units('heavy', 320, 1).flatMap(u => [{ ...u, men: 40 }, { ...u, id: u.id + 50, men: 40 }]), full = units('heavy', 320, 1);
    for (const [how, n] of [['open', SETTLE_WORN.field], ['gate', SETTLE_WORN.gate]] as const) expect(strength(thin, how) / strength(full, how), how).toBeCloseTo(1 + n / 100, 3);
  });

  it('counts horse for less at a gate, on both sides, and foot the same', () => {
    const horse = units('rr_horse', 200, 1), foot = units('heavy', 400, 1);
    expect(strength(horse, 'gate')).toBeLessThan(strength(horse, 'open') * 0.8);
    expect(strength(horse, 'stand')).toBe(strength(horse, 'open'));
    expect(strength(foot, 'gate')).toBe(strength(foot, 'open'));
    // The same defenders, and riders in place of foot worth the same in the open.
    expect(chances([...horse, ...foot], foot, 'gate').ratio / chances([...horse, ...foot], foot, 'stand').ratio).toBeLessThan(chances(foot, foot, 'gate').ratio / chances(foot, foot, 'stand').ratio);
    expect(chances(foot, [...horse, ...foot], 'gate').ratio / chances(foot, [...horse, ...foot], 'stand').ratio).toBeGreaterThan(chances(foot, foot, 'gate').ratio / chances(foot, foot, 'stand').ratio);
  });

  describe('on real ground (#229; Eric, Dec 25)', () => {
    const file = JSON.parse(readFileSync('data/hex/battlefields/index.json', 'utf8')) as BattlefieldsFile;
    const squares: BattleSquare[] = [...file.fields.map(f => ({ field: f.id, box: f.box })), ...Object.values(file.averages ?? {}).flat()], by = [...squares].sort((a, b) => SETTLE_GROUND[siteKey(a)]! - SETTLE_GROUND[siteKey(b)]!);
    /** The same armies, with every hex of the kind of country that this one square stands for. */
    const on = (q: BattleSquare | null, how: 'stand' | 'open' | 'gate', men: number): SettleOffer => {
      const g = met({ men, how }), world = small({ hexes: row(60), seats: { valley: '59,0', basin: '0,0', cascadia: '40,0' }, rules: { allowance: 30 }, more: [{ name: 'Hood', faction: 'cascadia', hex: '8,0', hexes: ['7,0', '9,0', '10,0'] }] });
      const tags = { hexes: row(60).map(id => ({ id, maps: ['open-plain'] })) } as unknown as BattleTagsFile, fields = { ...file, fields: [], averages: { 'open-plain': q ? [q] : [] } } as BattlefieldsFile;
      return createCampaign({ ...world, tags, fields }).settling!(g.s)!;
    };
    it('has a number for every ground a battle can be fought on, and for no other', () => {
      // A new field or square has to be measured: tests/campaign/settling/ground.ts says how.
      expect(Object.keys(SETTLE_GROUND).sort()).toEqual([...new Set(squares.map(siteKey))].sort());
      for (const n of Object.values(SETTLE_GROUND)) { expect(n).toBeGreaterThan(70); expect(n).toBeLessThan(145); }
    });
    it('gives the defenders better odds on ground that helps them, and nobody any on the open field or at a gate', () => {
      const best = by.at(-1)!, worst = by[0]!, sum = (q: BattleSquare | null, how: 'stand' | 'open' | 'gate'): number => Array.from({ length: 25 }, (_, i) => 360 + 20 * i).reduce((n, men) => n + on(q, how, men).odds!, 0);
      for (const how of ['open', 'stand'] as const) { expect(sum(best, how)).toBeLessThan(sum(null, how)); expect(sum(worst, how)).toBeGreaterThan(sum(null, how)); }
      expect(on(best, 'gate', 400)).toEqual(on(null, 'gate', 400));
      expect(on(null, 'open', 480)).toEqual(offer(met({ men: 480, how: 'open' })));
    });
    it('counts for as much as so many more men of the same kind', () => {
      const foot = units('heavy', 800, 1), more = units('heavy', 960, 1);
      expect(chances(foot, foot, 'open', 120).chance).toBeCloseTo(chances(foot, more, 'open').chance, -2);
      expect(chances(foot, foot, 'open', 100)).toEqual(chances(foot, foot, 'open'));
    });
  });

  it('lets a beaten general fall now and then, more often when his guard was thin before', () => {
    const fallen = (men: number): number => {
      const g = met({ men: 300, how: 'open' }), s = { ...g.s, armies: g.s.armies.map(a => (a.id === 3 ? { ...a, units: [{ ...units('hc_hearth', 16, 950)[0]!, men }, ...a.units] } : a)) };
      return Array.from({ length: 400 }, (_, seed) => api.settling!({ ...s, battle: { ...s.battle!, seed } })!.order).filter(o => o.winner === 0 && Math.floor(o.units[1][0]!.fled / 2) === 0).length / 4;
    };
    const [whole, thin] = [fallen(16), fallen(6)];
    expect(whole).toBeGreaterThan(0); expect(whole).toBeLessThan(8);
    expect(thin).toBeGreaterThan(12); expect(thin).toBeLessThan(35);
  });

  it('a gate costs more than a stand, and a stand more than the open field: on average and at most', () => {
    const [gate, stand, open] = (['gate', 'stand', 'open'] as const).map(how => { const g = met({ men: 130, how }), os = Array.from({ length: 300 }, (_, seed) => api.settling!({ ...g.s, battle: { ...g.s.battle!, seed } })!); return { most: os[0]!.losses[0].most, mean: os.reduce((n, o) => n + lost(o, 0), 0) / os.length }; }) as [{ most: number; mean: number }, { most: number; mean: number }, { most: number; mean: number }];
    expect(gate.mean).toBeGreaterThan(stand.mean); expect(stand.mean).toBeGreaterThan(open.mean);
    expect(gate.most).toBeGreaterThan(stand.most); expect(stand.most).toBeGreaterThan(open.most);
  });

  it('takes the city as a played battle does, with the losses in the news', () => {
    for (const player of ['basin', 'cascadia'] as const) {
      const g = met({ men: 130, player }), o = offer(g)!, before = count(g.army('basin'));
      g.do(o.order);
      expect(g.s.battle).toBeUndefined();
      expect([g.s.won, g.s.lost]).toEqual(player === 'basin' ? [1, 0] : [0, 1]);
      expect(before - count(g.army('basin'))).toBe(lost(o, 0));
      expect(g.text).toContain(`The ${player === 'basin' ? '' : 'Tallas '}army of General Theron loses ${lost(o, 0)} men, the garrison of Hood ${lost(o, 1)} men.`);
      // Another faction only takes back what was its own. The garrison is out either way, and those who got away are in the next capital.
      if (player === 'basin') expect(g.s.regions['r-Hood']).toBe('basin');
      expect(g.s.garrisons).not.toHaveProperty([HOOD]);
      expect(g.s.garrisons!['capital:r-cascadia']!.reduce((n, u) => n + u.men, 0)).toBe(130 - lost(o, 1));
      expect(g.army('basin').units[0]!.t).toBe('ta_manes');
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
    expect(SIM.S.winner).toBe(o.order.winner);
    // One battle in five is outside the range by design, so this only catches a price that has gone far wrong.
    expect(dead).toBeGreaterThan(o.losses[0].least / 3); expect(dead).toBeLessThan(o.losses[0].most * 2);
  }
});
