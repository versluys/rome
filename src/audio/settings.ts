// Volumes and mute, remembered in this browser. Also whether sound should play with the phone's silent
// switch on (see device.ts): off unless the player turns it on, in the battle's sound panel or by
// answering the phone check on the listening page. Both pages share this one setting.

export type Bus = 'fx' | 'music' | 'voice';
export const BUSES: readonly Bus[] = ['fx', 'music', 'voice'];

const KEY = 'rome.sound';

interface Stored { fx: number; music: number; voice: number; mute: boolean; overSilent: boolean }
const DEFAULTS: Stored = { fx: 0.8, music: 0.7, voice: 0.8, mute: false, overSilent: false };

type Store = Pick<Storage, 'getItem' | 'setItem'>;
function browserStore(): Store | null { try { return typeof localStorage === 'undefined' ? null : localStorage; } catch { return null; } }

/** What the effects slider lets through where it starts. */
export const DEFAULT_FX = DEFAULTS.fx ** 2;
/** The same for the music slider. */
export const DEFAULT_MUSIC = DEFAULTS.music ** 2;
/** And for the voices slider. */
export const DEFAULT_VOICE = DEFAULTS.voice ** 2;

export class SoundSettings {
  private s: Stored = { ...DEFAULTS };
  private readonly listeners: (() => void)[] = [];

  constructor(private readonly store: Store | null = browserStore()) {
    this.read();
    if (typeof window === 'undefined') return;
    // Changed on the other page: open in another tab, or shown again by the Back button without loading.
    window.addEventListener('storage', e => { if (e.key === KEY) this.reload(); });
    window.addEventListener('pageshow', e => { if (e.persisted) this.reload(); });
  }

  /** Take over what the other page has saved. */
  reload(): void { this.read(); for (const f of [...this.listeners]) f(); }

  private read(): void {
    try {
      const raw = JSON.parse(this.store?.getItem(KEY) ?? '{}') as Partial<Stored> | null;
      for (const b of BUSES) { const v = raw?.[b]; if (typeof v === 'number' && v >= 0 && v <= 1) this.s[b] = v; }
      this.s.mute = raw?.mute === true; this.s.overSilent = raw?.overSilent === true;
    } catch { /* unreadable: keep what we have, which starts as the defaults */ }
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
  /** Returns what stops it. */
  onChange(f: () => void): () => void { this.listeners.push(f); return () => { const i = this.listeners.indexOf(f); if (i >= 0) this.listeners.splice(i, 1); }; }

  private save(patch: Partial<Stored>): void {
    this.s = { ...this.s, ...patch };
    try { this.store?.setItem(KEY, JSON.stringify(this.s)); } catch { /* private mode: keep it for this visit */ }
    for (const f of [...this.listeners]) f();
  }
}
