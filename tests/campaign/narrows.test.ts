// The two narrow passes (#229): which hexes they are, who holds the gap, where his men stand, and what the pass is worth when a battle is settled.
import { beforeAll, describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import { howWith } from '../../src/campaign/aims';
import { holdNarrows } from '../../src/campaign/deploy';
import { battleSite } from '../../src/campaign/fields';
import { chances } from '../../src/campaign/settle';
import { readLand, type Land } from '../../src/campaign/land';
import { PASS_SUPPLY, START_LIST } from '../../src/campaign/rules';
import { NARROW_PASS } from '../../src/render/land/made';
import type { CampaignArmy, CampaignState, CampaignUnit } from '../../src/shared/campaign';
import { NARROW_PASSES, type BattlefieldsFile, type BattleTagsFile, type HexTerrain } from '../../src/shared/hexmap';
import { neighbours } from '../../src/shared/march';
import { SIM } from '../../src/sim';
import { api, met, type Case } from './settling/battles';
import { narrows } from './settling/narrows';
import { realWorld } from './world';

const read = <T>(f: string): T => JSON.parse(readFileSync(`data/hex/${f}.json`, 'utf8')) as T;
const tags = read<BattleTagsFile>('battle-tags-10mi'), fields = read<BattlefieldsFile>('battlefields/index'), land = read<{ hexes: (HexTerrain & { id: string })[] }>('terrain-10mi').hexes;
const at = (from: string, hex: string, more: object = {}): CampaignState => ({ armies: [{ id: 7, hex: from }], battle: { attacker: 7, defender: 8, hex, seed: 1, ...more } }) as unknown as CampaignState;
const list = (f: 'valley' | 'basin' | 'southland' | 'cascadia') => START_LIST[f].units.map(u => ({ t: u.t, men: (SIM.TYPES as Record<string, { men: number }>)[u.t]!.men }));
const battle: Case = { id: 'x', kind: 'x', how: 'narrows', a: list('cascadia'), d: list('valley'), seed: 5 };

describe('the narrow passes', () => {
  it('are Sonora and Tioga, each in the hex that has its name, and no other pass is one', () => {
    expect(Object.values(NARROW_PASSES)).toEqual(['Sonora', 'Tioga']);
    for (const h of land.filter(x => x.passes?.length)) {
      const site = battleSite({ tags, fields }, at(neighbours(h.id)[0]!, h.id)), name = NARROW_PASSES[h.id];
      if (name) { expect(h.passes).toContain(name); expect(h.impassable).toBe(false); }
      expect(site?.field === NARROW_PASS.id, h.id).toBe(!!name);
    }
  });
  it('are told apart from the road below them in the news', () => {
    const l = readLand(realWorld());
    expect(['-8,18', '-10,16'].map(h => l.name(h, false).join(' '))).toEqual(['on Tioga Pass', 'on Sonora Pass']);
    for (const h of l.map.snow.keys()) if (['Sonora', 'Tioga'].includes(l.map.snow.get(h)!) && !(h in NARROW_PASSES)) expect(l.name(h, false).join(' '), h).toMatch(/^below (Sonora|Tioga) Pass$/);
  });
  it('give the gap to whoever is attacked, from wherever the attacker comes', () => {
    for (const [hex, name] of Object.entries(NARROW_PASSES)) for (const from of neighbours(hex)) expect(battleSite({ tags, fields }, at(from, hex))).toEqual({ field: NARROW_PASS.id, box: { ...NARROW_PASS.box, facing: 180 }, map: 'mountain-pass', name: `${name} Pass`, made: true });
  });
});

describe('who holds a narrow pass', () => {
  it('makes a stand there without an order, and nobody does elsewhere', () => {
    expect(api.battleArmies(met(battle))![1].stand).toBe(true); expect(api.battleArmies(met({ ...battle, how: 'open' }))![1].stand).toBeUndefined();
    expect(api.battleArmies(met(battle))![0]).toEqual(api.battleArmies(met({ ...battle, how: 'open' }))![0]); // the attacker is as ever
  });
  it('has his missile troops on the ledges, with more to shoot, and nobody else', () => {
    const [, d] = api.battleArmies(met(battle))!;
    for (const u of d.units) { const c = (SIM.TYPES as Record<string, { cls: string }>)[u.t]!.cls, high = c === 'archer' || c === 'skirm'; expect(u.supply, u.n).toBe(high ? PASS_SUPPLY : undefined); if (high) expect(Math.abs(u.x!)).toBe(40); }
  });
  describe('on the ground', () => {
    beforeAll(() => { SIM.init({ seed: 5, ground: narrows(), armies: api.battleArmies(met(battle))! }); });
    it('is out of the rock with every man, and so is the attacker, for any army of the campaign', () => {
      for (const f of ['valley', 'basin', 'southland', 'cascadia'] as const) for (const twice of [1, 2]) {
        const d = Array.from({ length: twice }, () => list(f)).flat().slice(0, 20);
        SIM.init({ seed: 5, ground: narrows(), armies: api.battleArmies(met({ ...battle, d }))! });
        const L = (SIM.S as unknown as { land: { shut: Uint8Array; n: number } }).land;
        for (const u of SIM.S.units) for (const s of u.soldiers) expect(L.shut[Math.round((s.z + 320) / 5) * L.n + Math.round((s.x + 320) / 5)], `${f} ${twice} ${u.side} ${u.name}`).toBe(0);
      }
    });
  });
  it('keeps every unit on the field, however many he has', () => {
    for (const n of [1, 5, 12, 20, 40]) { const spots = holdNarrows(Array.from({ length: n }, (_, i) => battle.d[i % battle.d.length]!)); expect(spots).toHaveLength(n); for (const p of spots) { expect(p.z).toBeGreaterThan(90); expect(p.z).toBeLessThanOrEqual(290); } }
  });
});

describe('what a narrow pass is worth', () => {
  const units = (us: Case['a']): CampaignUnit[] => us.map((u, i) => ({ ...u, id: i, name: '' }));
  it('leaves the bigger army more hope of a hold and the smaller one more hope of a win than any other ground', () => {
    // At 2 times the strength the defenders of the gap won about 4 battles in 10 of the measured ones.
    const men = (n: number): CampaignUnit[] => units(Array.from({ length: n }, () => ({ t: 'heavy', men: 80 })));
    expect(chances(men(8), men(4), 'narrows').chance).toBeGreaterThan(5000); expect(chances(men(8), men(4), 'narrows').chance).toBeLessThan(7000); expect(chances(men(8), men(4), 'stand').chance).toBeGreaterThan(9900);
    expect(chances(men(4), men(4), 'narrows').chance).toBeLessThan(700);
  });
  it('counts for more than a stand, in settling and for the generals of the computer', () => {
    const a = units(battle.a), d = units(battle.d);
    expect(chances(a, d, 'narrows').chance).toBeLessThan(chances(a, d, 'stand').chance);
    const s = { armies: [] } as unknown as CampaignState, l = { placeAt: new Map() } as unknown as Land, x = (hex: string): CampaignArmy => ({ id: 1, faction: 'valley', name: '', hex, left: 0, units: d });
    expect(howWith(l, s, x('-8,18'))).toBe('narrows'); expect(howWith(l, s, x('-12,18'))).toBe('open');
  });
});
