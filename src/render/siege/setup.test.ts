import { describe, expect, it } from 'vitest';
import { battleWalls } from '../../campaign/battles';
import type { CampaignState } from '../../shared/campaign';
import { SIM } from '../../sim';
import { SANDBOX } from '../setup';
import { CITY_WALLS, siegeAsked, siegeSearch, siegeSetup, specOf } from './setup';

describe('the address of a siege', () => {
  it('names what was built and the side', () => {
    expect(siegeAsked('?siege=ram,roof,trial&side=0')).toEqual({ side: 0, ram: true, roof: true, trial: true });
    expect(siegeAsked('?siege=axes&side=1')).toEqual({ side: 1, ram: false, roof: false, trial: false });
    expect(siegeAsked('?siege')).toEqual({ side: 0, ram: false, roof: false, trial: false }); expect(siegeAsked('?seed=3')).toBeNull(); expect(siegeAsked('?siege=off')).toBeNull(); expect(siegeAsked('?siege=ram&map=river-crossing')).toBeNull();
  });
  it('comes back the same, and leaves the rest of the address alone', () => {
    for (let i = 0; i < 16; i++) { const c = { side: (i & 1) as 0 | 1, ram: !!(i & 2), roof: !!(i & 4), trial: !!(i & 8) }; expect(siegeAsked(siegeSearch('?seed=7&field=x', c))).toEqual(c); expect(siegeSearch('?seed=7&field=x', c)).toMatch(/^\?seed=7&siege=/); }
    expect(siegeSearch('?siege=ram&side=1', null)).toBe(''); expect(siegeSearch('?seed=7&siege=ram', null)).toBe('?seed=7');
  });
});
describe('the battle it makes', () => {
  it('stands before the campaign\'s wall', () => { expect(CITY_WALLS).toEqual(battleWalls({ battle: { place: 'capital:x' } } as unknown as CampaignState)); });
  it('is the sandbox\'s own without the address', () => { expect(siegeSetup(SANDBOX, '?seed=1')).toBe(SANDBOX); });
  it('has a shut gate and what was asked for', () => {
    const s = siegeSetup(SANDBOX, '?siege=ram,trial&side=1'), S = SIM.init({ ...s.config(), seed: 1 }); expect(s.me).toBe(1);
    expect(S.siege!.gate).toMatchObject({ state: 'shut', strength: 600 }); expect(S.siege!.engines.map(e => e.kind)).toEqual(['ram']); expect(specOf({ side: 0, ram: false, roof: true, trial: false })).toEqual({ gate: 600, roof: true });
  });
});
