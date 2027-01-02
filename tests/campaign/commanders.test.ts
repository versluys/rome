// Armies are called after whoever leads them (Eric, #321: "labeled as the general or captains name. Not faction army 3").
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { createCampaign } from '../../src/campaign';
import { fitMen, isGeneral } from '../../src/campaign/armies';
import { GENERALS, MORE_CAPTAINS, OFFICERS } from '../../src/data/officers';
import { FACTIONS, FACTION_NAMES, HEIR_NAMES, type CampaignArmy, type CampaignState, type SaveFile } from '../../src/shared/campaign';
import { upgrade } from '../../src/saves/format';
import { count, Game, realWorld, small } from './world';

const api = createCampaign(realWorld()), last = (n: string) => n.replace(/^\S+ /, '');
const field = () => { const a = createCampaign(small({ hexes: Array.from({ length: 12 }, (_, q) => `${q},0`), seats: { basin: '0,0', cascadia: '7,0' } })); return new Game(a, { ...a.newGame({ seed: 1, faction: 'basin' }), turn: 2 }); };

describe('the names', () => {
  it('are of one word and all different, so nobody is taken for somebody else', () => {
    const all = FACTIONS.flatMap(f => [...GENERALS[f], ...OFFICERS[f].map(last), ...MORE_CAPTAINS[f]]);
    expect(new Set(all).size).toBe(all.length);
    for (const n of [...all]) { expect(n).toMatch(/^[A-Z][a-z]{2,10}$/); expect(Object.values(HEIR_NAMES)).not.toContain(n); }
  });
});

describe('an army', () => {
  it('has the name of its leader, and says whose it is when it is not his', () => {
    for (const player of FACTIONS) {
      const s = api.newGame({ seed: 2, faction: player, ...(player === 'valley' && { heir: 'tavian' as const }) });
      for (const a of s.armies) expect(a.name).toBe(`${a.faction === player ? '' : `${FACTION_NAMES[a.faction]} `}army of ${api.leader(a)}`);
      expect(new Set(s.armies.map(api.leader)).size).toBe(s.armies.length);
      expect(JSON.stringify(s)).not.toContain('"General"');
      expect(api.open!(s)).toBe(s); // nothing to do for a state that has its names
    }
  });

  it('is called after its next leader when the general dies, and the news says so', () => {
    const g = field(), me = g.army('basin');
    g.do({ kind: 'march', army: me.id, to: '7,0' });
    while (!g.s.battle) g.do({ kind: 'endTurn' });
    const kept = (i: 0 | 1, dies: boolean) => g.api.battleArmies(g.s)![i].units.map((u, k) => (dies && !k ? { left: 0, killed: u.men!, fled: 0 } : { left: u.men! - 1, killed: 1, fled: 0 })), i = g.s.battle!.attacker === me.id ? 0 : 1;
    g.do({ kind: 'battle', winner: -1, units: [kept(0, i === 0), kept(1, i === 1)] });
    expect(g.events.find(e => e.kind === 'general')).toMatchObject({ army: me.id, text: 'General Theron is dead. Captain Nikandros leads the army now.' });
    expect(g.army('basin').name).toBe('army of Captain Nikandros');
  });

  it('has a captain when its general leaves with some of the units, and the news says that too', () => {
    const g = field(), a = g.army('basin');
    g.do({ kind: 'split', army: a.id, units: [a.units[0]!.id, a.units[1]!.id] });
    expect(g.s.armies.filter(x => x.faction === 'basin').map(x => x.name)).toEqual(['army of Captain Nikandros', 'army of General Theron']);
    expect(g.text).toBe('General Theron leaves the army with 2 units. Captain Nikandros leads the army now.');
  });

  it('never runs out of names, however many there are', () => {
    const s = field().s, foe = s.armies.find(a => a.faction === 'cascadia')!, many = Array.from({ length: 3000 }, (_, i): CampaignArmy => { const { captain: _c, ...rest } = foe; return { ...rest, id: 5000 + i, units: foe.units.slice(1, 2) }; });
    const t = performance.now(), names = api.open!({ ...s, armies: many }).armies.map(a => a.captain!);
    expect(performance.now() - t).toBeLessThan(1000);
    expect(new Set(names).size).toBe(3000);
    expect(names[14]).toBe('Captain Brennic II');
  });
});

describe('a save from before the names', () => {
  const old = upgrade(JSON.parse(readFileSync('tests/saves/old/format-1.json', 'utf8')) as SaveFile).state;
  it('shows them as soon as it is opened, and everything else in it stays', () => {
    const s = api.open!(old); // a unit with more men than its type has today is cut to fit (#326)
    expect(s.armies.map(a => a.name)).toEqual(['army of General Aurelio', 'Tallas army of General Theron', 'Almadena army of General Bahram', 'Morivik army of General Torvald', 'Morivik scouting party']);
    const bare = (x: CampaignState) => ({ ...x, namedGenerals: null, armies: x.armies.map(a => ({ ...a, name: null, captain: null, units: a.units.map(u => ({ ...u, name: isGeneral(u) ? null : u.name })) })) });
    expect(bare(s)).toEqual({ ...bare(fitMen(old)), renamed: [] });
    expect(api.open!(s)).toBe(s);
  });
  it('plays on the same whether it was opened first or not', () => {
    const a = api.apply(old, { kind: 'endTurn' }), b = api.apply(api.open!(old), { kind: 'endTurn' });
    expect(a).toEqual(b);
  });
  it('names an army at sea and a general in a city too', () => {
    const s = api.newGame({ seed: 4, faction: 'basin' }), a = s.armies.find(x => x.faction === 'basin')!, bare = { ...a, name: 'Third Tallas army', units: a.units.map(u => (isGeneral(u) ? { ...u, name: 'General' } : u)) };
    const { namedGenerals: _, ...rest } = s, place = Object.keys(s.garrisons!).find(p => p.startsWith('capital:'))!;
    const opened = api.open!({ ...rest, armies: s.armies.filter(x => x !== a), fleets: [{ id: 900, faction: 'basin', name: 'Tallas fleet', hex: a.hex, left: 0, ships: [], army: bare }], garrisons: { ...s.garrisons, [place]: [{ ...bare.units[0]!, id: 901 }] } } as unknown as CampaignState);
    expect(opened.fleets![0]!.army!.name).toMatch(/^army of General /);
    expect(opened.garrisons![place]![0]!.name).toMatch(/^General \S+$/);
    expect(count(opened.fleets![0]!.army!)).toBe(count(a));
  });
});
