// Saves from older versions of the game (#250). One stored save of every format there has ever been.
import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { createCampaign } from '../../src/campaign';
import { BROKEN, TOO_NEW, UPGRADES, upgrade } from '../../src/saves/format';
import { SAVE_BYTES_MAX } from '../../src/saves/wire';
import { FACTIONS, SAVE_FORMAT, type CampaignState, type SaveFile } from '../../src/shared/campaign';
import { realWorld } from '../campaign/world';

const path = (v: number) => `tests/saves/old/format-${v}.json`;
const old = (v: number): SaveFile => JSON.parse(readFileSync(path(v), 'utf8')) as SaveFile;
const formats = Array.from({ length: SAVE_FORMAT }, (_, i) => i + 1);
const api = createCampaign(realWorld());

describe('a save of every format', () => {
  it('is stored, and has a step to the next one', () => {
    for (const v of formats) {
      expect(existsSync(path(v)), `Keep a save of format ${v} as ${path(v)}`).toBe(true);
      if (v < SAVE_FORMAT) expect(UPGRADES[v], `src/saves/format.ts needs UPGRADES[${v}]`).toBeTypeOf('function');
    }
    expect(existsSync(path(SAVE_FORMAT + 1))).toBe(false);
  });

  it.each(formats)('format %i opens, and the campaign plays on', v => {
    const file = old(v);
    expect(file.format).toBe(v);
    const { format, state } = upgrade(file);
    expect(format).toBe(SAVE_FORMAT);
    expect(api.summary(state)).toEqual(file.summary);
    expect(api.ground(state).known.size).toBeGreaterThan(0);
    const r = api.apply(state, { kind: 'endTurn' });
    expect(r.ok && r.state.turn).toBe(file.summary.turn + 1);
  });

  it('format 1 from before the fog had a memory, without `explored`, opens too', () => {
    const { explored: _, ...state } = old(1).state, r = api.apply(upgrade({ ...old(1), state }).state, { kind: 'endTurn' });
    expect(r.ok && r.state.explored!.length).toBeGreaterThan(0);
  });
});

it('a save from before Talassa became Tallas shows the new name, and nothing else in it changes', () => {
  const file = old(1), before = JSON.stringify(file), names = (s: CampaignState) => s.armies.map(a => a.name);
  expect(names(file.state)).toContain('Talassa army');
  const { state } = upgrade(file);
  expect(names(state)).toEqual(names(file.state).map(n => n.replace('Talassa', 'Tallas')));
  expect({ ...state, armies: null }).toEqual({ ...file.state, armies: null });
  expect(JSON.stringify(file)).toBe(before);
});

describe('the steps', () => {
  const save = { ...old(1), state: { turn: 1, gold: 5 } as unknown as CampaignState };
  const steps = { 1: (s: Record<string, unknown>) => ({ ...s, gold: undefined, coin: s.gold }), 2: (s: Record<string, unknown>) => ({ ...s, coin: Number(s.coin) * 100 }) };

  it('are taken one after the other, and the stored save is not changed', () => {
    const before = JSON.stringify(save);
    expect(upgrade(save, 3, steps)).toMatchObject({ format: 3, state: { turn: 1, coin: 500 } });
    expect(JSON.stringify(save)).toBe(before);
  });
  it('are not taken for a new optional field, which comes through as it is', () => {
    const state = { ...save.state, garrisons: { r1: 3 } } as unknown as CampaignState;
    expect(upgrade({ ...save, format: SAVE_FORMAT, state }).state).toEqual(state);
  });
  it('a newer save, a missing step and a damaged save are refused in plain words', () => {
    expect(() => upgrade({ ...save, format: SAVE_FORMAT + 1 })).toThrow(TOO_NEW);
    expect(() => upgrade(save, 2, {})).toThrow(BROKEN);
    for (const o of [{ format: 0 }, { format: '1' }, { state: null }, { state: 'x' }]) expect(() => upgrade({ ...save, ...o } as never)).toThrow(BROKEN);
  });
});

describe('the size of a save', () => {
  /** The whole map explored, in the most broken-up way there is: every other hex. */
  const rows = new Map<number, number[]>();
  for (const { id } of realWorld().grid.hexes) { const [q, r] = id.split(',').map(Number) as [number, number]; rows.set(r, [...(rows.get(r) ?? []), q]); }
  const explored = [...rows].flatMap(([r, qs]) => qs.sort((a, b) => a - b).filter((_, i) => i % 2 === 0).map(q => `${r},${q},${q}`));
  const bytes = (state: CampaignState) => new TextEncoder().encode(JSON.stringify({ ...old(1), state })).length;

  it('has room to spare under the server\'s limit, even with 80 armies of 20 units', () => {
    for (const faction of FACTIONS) {
      const s = api.newGame({ seed: 4e9, faction, ...(faction === 'valley' && { heir: 'livara' as const }) }), a = s.armies[0]!, u = a.units[0]!;
      expect(bytes(s)).toBeLessThan(20_000); // about 13 KB since every capital has a garrison (#293)
      const armies = Array.from({ length: 80 }, (_, i) => ({ ...a, id: 9000 + i * 30, goal: '-100,100', units: Array.from({ length: 20 }, (_, k) => ({ ...u, id: 9001 + i * 30 + k })) }));
      expect(bytes({ ...s, explored, armies })).toBeLessThan(SAVE_BYTES_MAX / 2);
    }
  });
});
