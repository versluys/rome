// Who carries the general's banner (#43, #44): drives the Rally button and the general's marker.
import { describe, expect, it } from 'vitest';
import { bannerHolder, type UnitView } from './sim-view';

const rider = (o: { alive?: boolean; isCap?: boolean; officer?: string }) => ({ alive: true, isCap: false, officer: '', ...o });
const guard = (capSoldier: unknown, cls = 'cap'): UnitView => ({ T: { cls }, capSoldier } as unknown as UnitView);

describe('bannerHolder', () => {
  it('is the general while he lives', () => {
    expect(bannerHolder(guard(rider({ isCap: true })))?.rank).toBe('general');
  });
  it('is nobody while the banner lies on the ground', () => {
    expect(bannerHolder(guard(rider({ isCap: true, alive: false })))).toBeNull();
  });
  it('is the officer once he takes it up, and nobody after he falls', () => {
    const h = bannerHolder(guard(rider({ officer: 'Captain Fremont' })));
    expect(h?.rank).toBe('officer');
    expect(h?.soldier.officer).toBe('Captain Fremont');
    expect(bannerHolder(guard(rider({ officer: 'Captain Fremont', alive: false })))).toBeNull();
  });
  it('is the captain in any unit of an army without a general, and nobody in the others', () => {
    expect(bannerHolder(guard(rider({ isCap: false }), 'cav'))?.rank).toBe('officer');
    expect(bannerHolder(guard(null, 'cav'))).toBeNull();
    expect(bannerHolder(guard(null))).toBeNull();
  });
});
