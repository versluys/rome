import { afterEach, describe, expect, it, vi } from 'vitest';
import { diskFetch } from './baked';

/** A page that has loaded nothing yet. */
const fresh = async (): Promise<typeof import('./load')> => { vi.resetModules(); return import('./load'); };

describe('loading only the figures that are drawn (#319)', () => {
  afterEach(() => vi.unstubAllGlobals());
  it('fetches the figures it is asked for, and the one whose shape they share', async () => {
    const { loadTroops } = await fresh(), disk = diskFetch(); vi.stubGlobal('fetch', disk.fetch);
    expect(await loadTroops(['ta_hinge', 'ta_archer', 'al_archer'])).toBe(true);
    expect(disk.asked.sort()).toEqual(['al_archer', 'rr_archer', 'ta_archer', 'ta_hinge']);
  });
  it('fetches nothing twice, not for a second battle and not while the first is still coming', async () => {
    const { loadTroops } = await fresh(), disk = diskFetch(); vi.stubGlobal('fetch', disk.fetch);
    expect(await Promise.all([loadTroops(['heavy', 'rr_archer']), loadTroops(['heavy', 'ta_archer'])])).toEqual([true, true]);
    expect(await loadTroops(['ta_archer', 'heavy', 'warband'])).toBe(true);
    expect(disk.asked.sort()).toEqual(['heavy', 'rr_archer', 'ta_archer', 'warband']);
  });
  it('tries a file again, says so when it stays away, and gets it the next time', async () => {
    const { loadTroops } = await fresh(), disk = diskFetch(), warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined); let lost = 1;
    const patchy = async (url: string) => { if (url.includes('rr_archer') && lost-- > 0) throw new Error('offline'); return disk.fetch(url); };
    vi.stubGlobal('fetch', patchy);
    expect(await loadTroops(['ta_archer'])).toBe(true); expect(warn).not.toHaveBeenCalled();
    const again = await fresh(); lost = 2;
    expect(await again.loadTroops(['ta_archer', 'heavy'])).toBe(false); expect(warn).toHaveBeenCalled(); // it has no shape without the other one
    expect(await again.loadTroops(['ta_archer', 'heavy'])).toBe(true); warn.mockRestore();
  });
});
