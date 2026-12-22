// Volumes and mute, remembered in this browser. Also whether the player's phone check showed that
// sound should play with the silent switch on (see device.ts).

export type Bus = 'fx' | 'music' | 'voice';
export const BUSES: readonly Bus[] = ['fx', 'music', 'voice'];

const KEY = 'rome.sound';

interface Stored { fx: number; music: number; voice: number; mute: boolean; overSilent: boolean }
const DEFAULTS: Stored = { fx: 0.8, music: 0.7, voice: 0.8, mute: false, overSilent: false };

type Store = Pick<Storage, 'getItem' | 'setItem'>;
function browserStore(): Store | null { try { return typeof localStorage === 'undefined' ? null : localStorage; } catch { return null; } }

export class SoundSettings {
  private s: Stored = { ...DEFAULTS };
  private readonly listeners: (() => void)[] = [];

  constructor(private readonly store: Store | null = browserStore()) {
    try {
      const raw = JSON.parse(store?.getItem(KEY) ?? '{}') as Partial<Stored> | null;
      for (const b of BUSES) { const v = raw?.[b]; if (typeof v === 'number' && v >= 0 && v <= 1) this.s[b] = v; }
      this.s.mute = raw?.mute === true; this.s.overSilent = raw?.overSilent === true;
    } catch { /* unreadable: start from the defaults */ }
  }

  /** Slider position, 0 to 1. */
  level(b: Bus): number { return this.s[b]; }
  /** How much the bus lets through. Squared, because loudness follows the slider more evenly that way. */
  gain(b: Bus): number { return this.s[b] ** 2; }
  get mute(): boolean { return this.s.mute; }
  /** The player asked for sound even with the phone's silent switch on. */
  get overSilent(): boolean { return this.s.overSilent; }

  setLevel(b: Bus, v: number): void { this.save({ [b]: Math.max(0, Math.min(1, v)) }); }
  setMute(on: boolean): void { this.save({ mute: on }); }
  setOverSilent(on: boolean): void { this.save({ overSilent: on }); }
  onChange(f: () => void): void { this.listeners.push(f); }

  private save(patch: Partial<Stored>): void {
    this.s = { ...this.s, ...patch };
    try { this.store?.setItem(KEY, JSON.stringify(this.s)); } catch { /* private mode: keep it for this visit */ }
    for (const f of this.listeners) f();
  }
}
