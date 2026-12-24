// What the hex card says about towns, mines and harbors (issue #238).
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import type { MovementFile, RegionsFile, ResourcesFile, SettlementsFile } from '../../shared/hexmap';
import { holdingRows, type HoldingFiles } from './holdings';

const ore = (id: string, name: string, kind: string, size: string, hex: string) => ({ id, name, ore: kind, size, hex, at: [0, 0], xy: [0, 0], source: '' });
const files = {
  resources: { ores: [ore('b', 'Bingham', 'copper', 'major', '5,0'), ore('s', 'Shasta Iron', 'iron', 'major', '1,0'), ore('x', 'Osceola', 'gold', 'minor', '9,0')] },
  movement: { harbors: [{ id: 'd', name: 'Drakes Bay', quality: 'good', hex: '7,0' }, { id: 'c', name: 'Catalina Harbor', quality: 'good', hex: '0,1' }] },
  regions: { regions: [{ id: 'p', name: 'Portneuf', hex: '0,0', hexes: ['0,0', '1,0', '0,1', '4,0', '5,0', '6,0', '7,0', '8,0', '9,0'] }] },
  settlements: { towns: [
    { id: 't', name: 'Saltair', hex: '4,0', region: 'p', share: 0.06, holds: [{ kind: 'ore', id: 'b' }] },
    { id: 'u', name: 'Drakes', hex: '7,0', region: 'p', share: 0.1, holds: [{ kind: 'harbor', id: 'd' }, { kind: 'farmland' }] },
    { id: 'v', name: 'Fork', hex: '8,0', region: 'p', share: 0.004, holds: [{ kind: 'crossroads' }] },
  ] },
} as unknown as HoldingFiles;
const rows = holdingRows(files);

describe('hex card: towns, mines and harbors', () => {
  it('names a town, what it holds and what it is worth', () => {
    expect(rows('4,0')).toEqual([['Town', 'Saltair'], ['Holds', 'Bingham copper mine, major'], ['Worth', "6% of Portneuf's farm income, plus the mine"]]);
    expect(rows('7,0')).toEqual([['Town', 'Drakes'], ['Holds', 'Drakes Bay harbor, good; farmland'], ['Worth', "10% of Portneuf's farm income, plus the harbor"], ['Harbor', 'Drakes Bay, good. Held by Drakes']]);
    expect(rows('8,0')).toEqual([['Town', 'Fork'], ['Holds', 'A road junction'], ['Worth', "Under 1% of Portneuf's farm income"]]);
  });
  it('gives a capital the sites beside it that no town holds, without saying a word twice', () => {
    expect(rows('0,0')).toEqual([['Holds', 'Shasta Iron mine, major; Catalina Harbor, good']]);
  });
  it('says who holds a mine, or that it comes with the region', () => {
    expect(rows('5,0')).toEqual([['Copper', 'Bingham, major. Held by Saltair']]);
    expect(rows('1,0')).toEqual([['Iron', 'Shasta Iron, major. Held by Portneuf']]);
    expect(rows('9,0')).toEqual([['Gold', 'Osceola. Comes with the Portneuf region']]);
    expect(rows('3,3')).toEqual([]);
    expect(holdingRows({})('0,0')).toEqual([]);
  });
  it('has words for every town, mine and harbor in the real files', () => {
    const read = <T>(f: string) => JSON.parse(readFileSync(`data/hex/${f}-10mi.json`, 'utf8')) as T;
    const f = { resources: read<ResourcesFile>('resources'), movement: read<MovementFile>('movement'), regions: read<RegionsFile>('regions'), settlements: read<SettlementsFile>('settlements') }, at = holdingRows(f);
    for (const t of f.settlements.towns) { const r = new Map(at(t.hex).map(([k, v]) => [k, v] as const)); expect(r.get('Town')).toBe(t.name); expect(r.get('Holds'), t.name).not.toMatch(/undefined|A mine|A harbor/); }
    for (const s of [...f.resources.ores, ...f.movement.harbors]) expect(at(s.hex).some(([, v]) => v.startsWith(s.name) && /Held by|Comes with/.test(v)), s.name).toBe(true);
  });
});
