import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import type { RegionsFile, RoadsFile } from '../../shared/hexmap';
import { pieceOf, roadLines, walked } from './road-lines';

const read = <T>(f: string): T => JSON.parse(readFileSync(new URL(`../../../data/hex/${f}`, import.meta.url), 'utf8')) as T;
const roads = read<RoadsFile>('roads-10mi.json'), { regions } = read<RegionsFile>('regions-10mi.json'), RADIUS_M = 9291.5519;

describe('which drawn lines make up a road (#306)', () => {
  const lines = roadLines(roads, regions, RADIUS_M);
  it('finds every road, from capital to capital, about as long as the file says', () => {
    expect(lines.size).toBe(roads.roads.length);
    for (const r of roads.roads) {
      const { line } = lines.get(r.id)!, km = walked(line), at = (id: string) => regions.find(x => x.id === id)!.xy.map(v => v / 1000);
      expect(line[0], r.id).toEqual(at(r.from));
      expect(line[line.length - 1], r.id).toEqual(at(r.to));
      const miles = km[km.length - 1]! / 1.609344;
      expect(miles, r.id).toBeGreaterThan(r.miles * 0.9);
      expect(miles, r.id).toBeLessThan(r.miles * 1.02);
    }
  });
  it('leaves no line that belongs to no road', () => {
    expect(new Set([...lines.values()].flatMap(l => l.tracks)).size).toBe(roads.tracks.length);
  });
  it('cuts a piece out of a line', () => {
    const line = [[0, 0], [10, 0], [10, 10]] as const;
    expect(pieceOf(line, 5, 15)).toEqual([[5, 0], [10, 0], [10, 5]]);
    expect(pieceOf(line, 0, 20)).toEqual(line);
    expect(pieceOf(line, 4, 4)).toEqual([]);
  });
});
