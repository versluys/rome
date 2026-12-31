// Gate: the campaign repeats exactly (Phase 3, #248). Owned by the Lead.
// The checks run on a small stub, to prove they catch a broken engine, and on src/campaign/ once it exists.
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { FACTION_NAMES, FACTIONS, seasonOf, yearOf, type CampaignApi, type CampaignOrder, type CampaignState, type CampaignWorld, type CreateCampaign, type NewCampaign, peopleOf } from '../../src/shared/campaign';

const DIR = 'src/campaign';
const TURNS = 20;
const copy = (s: CampaignState): CampaignState => JSON.parse(JSON.stringify(s)) as CampaignState;

function freeze<T>(o: T): T {
  if (o && typeof o === 'object' && !Object.isFrozen(o)) { Object.freeze(o); Object.values(o).forEach(freeze); }
  return o;
}

/** Every number is whole and safe, and nothing is lost by writing it down. */
function assertPlain(s: CampaignState): void {
  const walk = (v: unknown, at: string): void => {
    if (typeof v === 'number') { if (!Number.isSafeInteger(v)) throw new Error(`${at} is ${v}, not a whole number`); }
    else if (v && typeof v === 'object') { if (!Array.isArray(v) && Object.getPrototypeOf(v) !== Object.prototype) throw new Error(`${at} is not plain JSON`); for (const [k, x] of Object.entries(v)) walk(x, `${at}.${k}`); }
    else if (!['string', 'boolean'].includes(typeof v)) throw new Error(`${at} is ${String(v)}, not plain JSON`);
  };
  walk(s, 'state');
}

/** Plays a fixed way: the player's armies head for the farthest hex in reach, a met army is fought to a set result, the turn ends. */
function play(api: CampaignApi, start: CampaignState, turns: number, reload: boolean): CampaignState {
  let s = freeze(start);
  const go = (o: CampaignOrder): void => {
    const r = api.apply(s, o);
    if (!r.ok) throw new Error(`${o.kind} refused: ${r.reason}`);
    s = freeze(reload ? copy(r.state) : r.state);
    assertPlain(s);
  };
  const settle = (): void => {
    for (let n = 0; s.battle; n++) {
      if (n > 50) throw new Error('battles never end');
      const sides = api.battleArmies(s);
      if (!sides) throw new Error('a battle is pending but has no armies');
      const cut = (keep: number) => (u: { men?: number }) => { const m = u.men; if (!m) throw new Error('a unit in a battle has no head count'); const left = Math.floor(m * keep); return { left, killed: m - left, fled: 0 }; };
      go({ kind: 'battle', winner: 0, units: [sides[0].units.map(cut(0.8)), sides[1].units.map(cut(0.4))] });
    }
  };
  for (let t = 0; t < turns; t++) {
    for (const { id } of s.armies.filter(a => a.faction === s.player)) {
      if (!s.armies.some(a => a.id === id)) continue;
      const far = [...api.reach(s, id)].sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1))[0];
      const at = s.armies.find(a => a.id === id)!.hex;
      if (far && far[0] !== at) go({ kind: 'march', army: id, to: far[0] });
      settle();
    }
    const turn = s.turn;
    go({ kind: 'endTurn' });
    settle();
    if (s.turn !== turn + 1) throw new Error(`end of turn ${turn} led to turn ${s.turn}`);
  }
  return s;
}

function check(create: CreateCampaign, world: CampaignWorld): void {
  const starts: NewCampaign[] = FACTIONS.map(faction => (faction === 'valley' ? { seed: 7, faction, heir: 'tavian' } : { seed: 7, faction }));
  for (const o of starts) {
    const api = create(world), again = create(world), s0 = api.newGame(o);
    assertPlain(s0);
    if (s0.turn !== 1 || s0.player !== o.faction) throw new Error('a new game does not start at turn 1 with the faction picked');
    const a = api.hash(play(api, s0, TURNS, false));
    if (a !== again.hash(play(again, again.newGame(o), TURNS, false))) throw new Error(`${o.faction}: same seed and orders, different campaign`);
    if (a !== again.hash(play(again, again.newGame(o), TURNS, true))) throw new Error(`${o.faction}: a loaded save plays on differently`);
  }
}

/** The least that satisfies the contract: one army a side on a row of hexes, no enemies met. */
const stub = (fault?: 'random' | 'hidden' | 'fraction'): CreateCampaign => () => {
  let hidden = 0;
  const roll = (s: CampaignState): number => (fault === 'random' ? Math.floor(Math.random() * 1e9) : fault === 'hidden' ? s.rng + ++hidden : (Math.imul(s.rng, 1103515245) + 12345) >>> 0);
  const api: CampaignApi = {
    newGame: o => ({ seed: o.seed, rng: o.seed, turn: 1, player: o.faction, ...(o.heir && { heir: o.heir }), regions: {}, towns: {}, armies: FACTIONS.map((faction, i) => ({ id: i + 1, faction, name: 'Army', hex: `${i * 100},0`, left: 100, units: [] })), nextId: 5, won: 0, lost: 0 }),
    apply(s, o) {
      if (o.kind === 'endTurn') return { ok: true, events: [], state: { ...s, turn: s.turn + 1, rng: roll(s), armies: s.armies.map(a => ({ ...a, left: 100 })) } };
      if (o.kind === 'march') return { ok: true, events: [], state: { ...s, armies: s.armies.map(a => (a.id === o.army ? { ...a, hex: o.to, left: fault === 'fraction' ? 0.5 : 0 } : a)) } };
      return { ok: false, reason: 'Not in the stub.' };
    },
    reach(s, id) { const [q] = s.armies.find(a => a.id === id)!.hex.split(',').map(Number) as [number]; return new Map([[`${q},0`, 0], [`${q + 1},0`, 1]]); },
    plan: () => null,
    sight: s => new Map(s.armies.map(a => [a.id, { detail: 'full', size: 'an army' }])),
    ground: () => ({ sight: new Set(), known: new Set() }),
    groundFrom: () => ({ sight: new Set(), known: new Set() }),
    canAttack: () => true,
    canTake: () => true,
    places: () => new Map(),
    holds: () => new Map(),
    battleArmies: () => null,
    battleWalls: () => [],
    leader: () => 'General',
    realm: () => ({ treasury: { coin: 0, grain: 0 }, tax: 'normal', taxes: { low: { coin: 0, men: 0 }, normal: { coin: 0, men: 0 }, high: { coin: 0, men: 0 } }, coin: [], grain: [], starving: 0, missing: 0, room: 0, price: { coin: 1, grain: 1 } }),
    city: () => null,
    summary: s => ({ faction: peopleOf(s.player), turn: s.turn, regions: 0, won: s.won, lost: s.lost }),
    hash: s => JSON.stringify(s),
  };
  return api;
};

describe('campaign gate', () => {
  it('seasons and years follow the turn, and every faction has a name', () => {
    expect([1, 2, 3, 4, 5].map(seasonOf)).toEqual(['spring', 'summer', 'autumn', 'winter', 'spring']);
    expect([1, 4, 5].map(yearOf)).toEqual([1, 1, 2]);
    expect(new Set(FACTIONS.map(f => FACTION_NAMES[f])).size).toBe(4);
  });

  it('the checks pass a sound engine and catch a broken one', () => {
    const none = {} as CampaignWorld;
    expect(() => check(stub(), none)).not.toThrow();
    expect(() => check(stub('random'), none)).toThrow(/different campaign/);
    expect(() => check(stub('hidden'), none)).toThrow(/different campaign|plays on differently/);
    expect(() => check(stub('fraction'), none)).toThrow(/whole number/);
  });

  const engine = Object.values(import.meta.glob<{ createCampaign: CreateCampaign }>('../../src/campaign/index.ts'))[0];
  it.skipIf(!engine)(`src/campaign repeats exactly over ${TURNS} turns, for every faction, saved and loaded`, async () => {
    const read = <T>(f: string): T => JSON.parse(readFileSync(`data/hex/${f}-10mi.json`, 'utf8')) as T;
    check((await engine!()).createCampaign, {
      grid: read('grid'), terrain: read('terrain'), regions: read('regions'), roads: read('roads'),
      rivers: read('rivers'), movement: read('movement'), settlements: read('settlements'), resources: read('resources'),
    });
  });

  it.skipIf(!existsSync(DIR))('src/campaign avoids calls that differ between engines, and imports no drawing', () => {
    const banned = /Math\.random|Date\.now|new Date\b|performance\.now|toLocale|localeCompare|Intl\.|Math\.(sin|cos|tan|atan2?|exp|log|pow|hypot)\b|\*\* ?\d/;
    const drawing = /from ['"][^'"]*(\/render\/|\/screens\/|\/ui\/|\/audio\/|@babylonjs)/;
    for (const f of readdirSync(DIR, { recursive: true, encoding: 'utf8' }).filter(f => f.endsWith('.ts') && !f.endsWith('.test.ts'))) {
      const src = readFileSync(join(DIR, f), 'utf8');
      expect(banned.test(src), `${f} uses a banned call`).toBe(false);
      expect(drawing.test(src), `${f} imports drawing code`).toBe(false);
    }
  });
});
