// Where a battle is fought (#229): real battlefields, average maps, and the same ground for the same step.
import { describe, expect, it } from 'vitest';
import { battleSite } from '../../src/campaign/fields';
import type { CampaignState, CampaignWorld } from '../../src/shared/campaign';
import type { BattleMap, BattlefieldsFile, BattleTagsFile } from '../../src/shared/hexmap';
import { neighbours } from '../../src/shared/march';
import { readFileSync } from 'node:fs';

const read = <T>(f: string): T => JSON.parse(readFileSync(`data/hex/${f}.json`, 'utf8')) as T;
const box = (x: number) => ({ x, y: 0, sizeM: 1500, facing: 0 }), two = (field: string) => [1, 2].map(x => ({ field, box: box(x) }));
const real = read<BattlefieldsFile>('battlefields/index');
const made = (maps: BattleMap[], averages: BattlefieldsFile['averages']): Pick<CampaignWorld, 'tags' | 'fields'> => ({
  tags: { hexes: [{ id: '0,0', maps }] } as unknown as BattleTagsFile, fields: { ...real, averages } as BattlefieldsFile });
const at = (from: string, hex: string, more: object = {}): CampaignState => ({ armies: [{ id: 7, hex: from }], battle: { attacker: 7, defender: 8, hex, seed: 1, ...more } }) as unknown as CampaignState;
const round = neighbours('0,0');

describe('the ground of a battle', () => {
  const w = made(['open-plain', 'marsh'], { 'open-plain': two('kern-bend'), marsh: two('sutter-buttes') });
  it('is the same for the same step, whatever the seed', () => {
    for (const from of round) expect(battleSite(w, at(from, '0,0', { seed: 99 }))).toEqual(battleSite(w, at(from, '0,0')));
  });
  it('differs with the side he comes from', () => { expect(new Set(round.map(f => JSON.stringify(battleSite(w, at(f, '0,0'))))).size).toBeGreaterThan(1); });
  it('is always a pass in a pass', () => {
    const p = made(['mountain-pass', 'open-plain'], { 'mountain-pass': two('grapevine'), 'open-plain': two('kern-bend') });
    for (const from of round) expect(battleSite(p, at(from, '0,0'))?.map).toBe('mountain-pass');
  });
  it('takes the next kind where the first has no map, and the open field where none has', () => {
    for (const from of round) expect(battleSite(made(['coast', 'marsh'], { marsh: two('sutter-buttes') }), at(from, '0,0'))?.map).toBe('marsh');
    expect(battleSite(made(['coast'], {}), at('1,0', '0,0'))).toBeNull();
    expect(battleSite(made(['coast'], undefined), at('1,0', '0,0'))).toBeNull();
  });
  it('is the level field at a city, and without the files', () => {
    expect(battleSite(w, at('1,0', '0,0', { place: 'capital:x' }))).toBeNull();
    expect(battleSite({}, at('1,0', '0,0'))).toBeNull();
  });
  it('is the real battlefield in each hex that has one', () => {
    const tags = read<BattleTagsFile>('battle-tags-10mi');
    expect(real.fields).toHaveLength(11);
    for (const f of real.fields) expect(battleSite({ tags, fields: real }, at(neighbours(f.hex)[0]!, f.hex))).toMatchObject({ field: f.id, box: f.box, name: f.name });
  });
});
