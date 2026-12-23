// "Play on silent": the phone's silent switch is respected unless the player says otherwise.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { followOverSilent, offerOverSilent } from '../../src/audio/device';
import { SoundSettings } from '../../src/audio/settings';

afterEach(() => vi.unstubAllGlobals());

/** What the browser remembers between pages. */
function store() { const m = new Map<string, string>(); return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => { m.set(k, v); } }; }
/** A browser with or without the phone's sound setting, on a phone, a small window or a computer. */
function browser(o: { session: boolean; small: boolean; touch: boolean }) {
  const audioSession = { type: 'auto' };
  vi.stubGlobal('navigator', o.session ? { audioSession } : {});
  vi.stubGlobal('matchMedia', (q: string) => ({ matches: q.includes('coarse') ? o.touch : o.small }));
  return audioSession;
}
const PHONE = { session: true, small: true, touch: true };

describe('Play on silent', () => {
  it('is off by default and leaves the phone alone', () => {
    const phone = browser(PHONE), s = new SoundSettings(store());
    followOverSilent(s);
    expect(s.overSilent).toBe(false); expect(phone.type).toBe('ambient');
    s.setMute(true); s.setLevel('fx', 0.2); expect(phone.type).toBe('ambient');
  });

  it('a change takes effect at once, both ways, and only on a change', () => {
    const phone = browser(PHONE), s = new SoundSettings(store()), changed = vi.fn();
    followOverSilent(s, changed);
    s.setOverSilent(true); expect(phone.type).toBe('playback');
    s.setLevel('fx', 0.2); expect(changed).toHaveBeenCalledTimes(1);
    s.setOverSilent(false); expect(phone.type).toBe('ambient'); expect(changed).toHaveBeenCalledTimes(2);
  });

  it('is remembered on the next visit, beside the other settings', () => {
    const phone = browser(PHONE), kept = store(), first = new SoundSettings(kept);
    first.setLevel('music', 0.25); first.setOverSilent(true);
    phone.type = 'auto'; // a new visit starts fresh
    const next = new SoundSettings(kept); followOverSilent(next);
    expect(next.overSilent).toBe(true); expect(next.level('music')).toBe(0.25); expect(phone.type).toBe('playback');
    next.setOverSilent(false); expect(new SoundSettings(kept).overSilent).toBe(false);
  });

  it('stays in step with the listening page, whichever page changes it', () => {
    const phone = browser(PHONE), kept = store(), heard = new Map<string, (e: object) => void>();
    vi.stubGlobal('window', { addEventListener: (k: string, f: (e: object) => void) => heard.set(k, f) });
    const battle = new SoundSettings(kept); followOverSilent(battle);
    const [storage, pageshow] = [heard.get('storage')!, heard.get('pageshow')!];
    const listen = new SoundSettings(kept);
    listen.setOverSilent(true); storage({ key: 'something else' }); expect(phone.type).toBe('ambient');
    storage({ key: 'rome.sound' }); expect(battle.overSilent).toBe(true); expect(phone.type).toBe('playback');
    battle.setLevel('fx', 0.5); expect(new SoundSettings(kept).overSilent).toBe(true); // not undone by a volume change
    listen.setOverSilent(false); pageshow({ persisted: true }); expect(battle.overSilent).toBe(false); expect(phone.type).toBe('ambient');
  });

  it('is offered only on a phone whose browser can do it', () => {
    browser(PHONE); expect(offerOverSilent()).toBe(true);
    for (const o of [{ session: false }, { small: false }, { touch: false }]) { browser({ ...PHONE, ...o }); expect(offerOverSilent()).toBe(false); }
    const s = new SoundSettings(store()); browser({ ...PHONE, session: false });
    followOverSilent(s); expect(() => s.setOverSilent(true)).not.toThrow();
  });
});
