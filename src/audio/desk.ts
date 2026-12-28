// What the battle and the campaign map share, once for the life of the page: the browser's sound system, the
// volumes, the button with its panel, and the taps that wake sound. Whoever is on the screen has the seat, with an
// engine of its own that holds only its own sounds. Whoever sits down next puts the one before out, and every
// sound it held is let go.
import { audioSessionType, followOverSilent, onGesture, openContext } from './device';
import { SoundEngine } from './engine';
import { Levels, watchLevels } from './levels';
import { loadManifest, type Manifest } from './manifest';
import { SoundPanel } from './panel';
import { SoundSettings } from './settings';

export interface Guest {
  readonly name: 'battle' | 'map';
  /** Which cues of the manifest it plays, and which of them loop. */
  uses(cue: string): boolean;
  readonly loops: readonly string[];
  /** Its pieces of music. They take no place, and at most one is unpacked. */
  readonly music?: readonly string[];
  /** Sounds at once. */
  readonly cap: number;
  /** See EngineDeps.lazy. */
  readonly lazy?: boolean;
  /** See EngineDeps.later and EngineDeps.ways. */
  readonly later?: readonly string[]; readonly ways?: number;
  /** What the button "Test sound" plays. */
  test(e: SoundEngine): void;
  /** Its engine is there. The sounds may still be loading. */
  ready(e: SoundEngine): void;
  /** For `window.__sound.now`: what else it does at the moment. */
  readonly now?: () => Readonly<Record<string, unknown>>;
  /** Where on the page the sound button goes. The battle puts it in its place itself (src/render/sound.ts). */
  readonly bar?: HTMLElement;
}
export interface Seat {
  /** Still its turn. */ readonly here: boolean;
  /** The numbers of `?sound=levels`. `what`: a line about the moment. */ levels(dt: number, what: () => string): void;
  leave(): void;
}

/** The player has already pressed something on this page, so sound may start by itself: he came to the map through a menu. */
const pressed = (): boolean => (navigator as { userActivation?: { hasBeenActive: boolean } }).userActivation?.hasBeenActive === true;

export class Desk {
  private readonly settings = new SoundSettings();
  private readonly panel: SoundPanel;
  private ctx: AudioContext | null = null; private woken = false;
  private list: Promise<Manifest> | null = null;
  private seat: { readonly guest: Guest; engine: SoundEngine | null; box: Levels | null } | null = null;

  constructor() {
    this.panel = new SoundPanel(this.settings, () => { const { seat } = this; if (seat?.engine) seat.guest.test(seat.engine); });
    // The switch-over may stop sound for a moment on some phones; waking it again is harmless.
    followOverSilent(this.settings, () => { if (this.woken && !document.hidden) this.wake(); });
    onGesture(() => this.wake(), () => void this.ctx?.suspend().catch(() => undefined), () => void this.ctx?.resume().catch(() => undefined));
    this.expose();
  }

  /** The first tap opens the browser's sound system at once, even while the files are still loading: phones allow it only inside a tap. */
  private wake(): void {
    if (!this.seat) return;
    try {
      if (!this.woken) this.ctx = openContext();
      this.woken = true;
      if (this.seat.engine) this.seat.engine.wake(); else if (this.ctx && this.ctx.state !== 'running') void this.ctx.resume().catch(() => undefined);
    } catch (e) { console.warn('[sound] could not be started; the game goes on', e); }
  }

  sit(guest: Guest): Seat {
    this.up();
    const seat: NonNullable<Desk['seat']> = this.seat = { guest, engine: null, box: null }, here = (): boolean => this.seat === seat;
    this.panel.move(guest.name, guest.bar);
    if (!this.woken && pressed()) this.wake();
    void (this.list ??= loadManifest()).then(m => {
      if (!here()) return; // closed while it was loading
      const cues = Object.fromEntries(Object.entries(m.cues).filter(([c]) => guest.uses(c)));
      const e = seat.engine = new SoundEngine(cues, this.settings, guest.cap, guest.loops, { open: () => this.ctx, ...(guest.lazy && { lazy: true }), ...(guest.music && { music: guest.music }), ...(guest.later && { later: guest.later }), ...(guest.ways && { ways: guest.ways }) });
      guest.ready(e);
      e.preload();
      this.panel.ready(e, Object.keys(cues));
      if (this.woken) e.wake();
      if (watchLevels()) seat.box = new Levels(e, guest.cap);
    }).catch(e => { console.warn('[sound] turned off after an error; the game goes on', e); if (here()) this.up(); });
    return { get here() { return here(); }, levels: (dt, what) => { if (here()) seat.box?.frame(dt, what()); }, leave: () => { if (here()) this.up(); } };
  }
  /** Nobody is at the desk. */
  private up(): void {
    const { seat } = this;
    this.seat = null;
    if (!seat) return;
    seat.box?.close(); seat.engine?.close();
    this.panel.away();
  }

  /** `window.__sound`, for QA scripts, beside `__battle` and `__map`. It speaks of whoever has the seat. */
  private expose(): void {
    const e = (): SoundEngine | null => this.seat?.engine ?? null, seat = () => this.seat, ctx = () => this.ctx;
    (window as unknown as { __sound: unknown }).__sound = {
      get of() { return seat()?.guest.name ?? null; }, get playing() { return e()?.playing ?? 0; }, get peak() { return e()?.peak ?? 0; }, get state() { return e()?.state ?? 'waiting'; }, get skipped() { return [...e()?.skipped ?? []]; },
      get levels() { return Object.fromEntries((seat()?.guest.loops ?? []).map(c => [c, e()?.levelOf(c) ?? 0])); }, /** Sounds unpacked in memory, MB. */ get held() { return e()?.held ?? 0; }, /** The piece of music that is on. */ get tune() { return e()?.tune ?? null; },
      /** In a battle: the mood of the music, the side sound takes for his, and the last lines of the officer. */ get now() { return seat()?.guest.now?.() ?? {}; },
      /** Loudness of each cue where the player hears it, LUFS, and the last big moments with how far each stood above the rest, dB. */
      get heard() { return e()?.heard() ?? {}; }, get moments() { return [...e()?.moments ?? []]; }, get session() { return audioSessionType(); }, get context() { return ctx()?.state; },
    };
  }
}

let desk: Desk | null = null;
/** The one desk of the page. Throws where there is no page to put a button on. */
export const theDesk = (): Desk => (desk ??= new Desk());
