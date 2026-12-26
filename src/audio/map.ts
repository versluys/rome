// Connects sound to the campaign map (#340). The campaign calls startMapSound when its map is on the screen and
// close() when it goes; what else it tells, and the exact lines, are in CONNECT.md. Sound keeps its own time, ten
// looks a second, so nothing of it runs inside a drawn frame. Nothing here can stop the game: after an unexpected
// error the map goes on in silence.
import type { CampaignEvent } from '../shared/campaign';
import { theDesk, type Seat } from './desk';
import { isPhone } from './device';
import { ofMap, ORDER, PLACES, OARS, TUNES, WAGONS } from './map-cues';
import { MapListener, type Books, type Heard, type MapView } from './map-listener';
import { gainFor, SAID } from './map-mix';
import { MapMusic, type Played } from './map-music';
import { FEET } from './mix';

/** Sounds at once: two of the place, three of what moves, and the single ones. Fewer than in a battle. */
export const MAP_LIMITS = { desktop: 12, phone: 8 } as const;
export const MAP_LOOPS: readonly string[] = [...PLACES, OARS, WAGONS, FEET];
/** Sound looks at the map this often, seconds. A look after a long pause counts for no more than LONG. */
const LOOK = 0.1, LONG = 0.3;

export interface MapSound {
  /** An order was carried out, or a battle settled. Call it before its news is shown. */
  ordered(events: readonly CampaignEvent[], after: Books): void;
  /** The player is told of an event now. */
  told(e: CampaignEvent): void;
  /** An order was refused. */
  refused(): void;
  /** Something covers the map (true), or no longer. */
  quiet(on: boolean): void;
  /** The map is closed, or a battle opens. Every sound is let go, also those still loading. */
  close(): void;
}

/** These two outlive the map, which closes for every battle. */
const heard: Heard = { turn: '', good: false, bad: false }, played: Played = { next: 0, free: 0 };
const SILENT: MapSound = { ordered: () => undefined, told: () => undefined, refused: () => undefined, quiet: () => undefined, close: () => undefined };

/** `bar`: where the sound button goes, after what is in it. `start`: the campaign as the map shows it now. */
export function startMapSound(view: MapView, start: Books, bar?: HTMLElement): MapSound {
  let seat: Seat | null = null, timer: ReturnType<typeof setInterval> | undefined, listener: MapListener | null = null, music: MapMusic | null = null, off = false, covered = false, last = performance.now();
  const end = new AbortController();
  const close = (): void => { off = true; clearInterval(timer); end.abort(); music?.close(); listener = music = null; seat?.leave(); };
  /** Everything goes through here, so that no error of sound's gets into the map. */
  const safe = (what: () => void): void => { if (off) return; try { what(); } catch (e) { console.warn('[sound] turned off after an error; the map goes on', e); try { close(); } catch { /* already failing */ } } };
  try {
    const cap = isPhone() ? MAP_LIMITS.phone : MAP_LIMITS.desktop;
    let books = start;
    seat = theDesk().sit({
      name: 'map', uses: c => ofMap(c) || c === FEET, loops: MAP_LOOPS, music: TUNES, cap, lazy: true, ...(bar && { bar }),
      test: e => { e.play(ORDER, { gain: gainFor(ORDER, SAID[ORDER]!), pan: 0 }); },
      ready: e => { listener = new MapListener(e, view, books, heard); music = new MapMusic(e, view, played); if (covered) listener.quiet(true); },
    });
    timer = setInterval(() => safe(() => {
      const now = performance.now(), dt = Math.min(LONG, (now - last) / 1000); last = now;
      listener?.frame(dt);
      music?.frame(dt, covered, listener?.waiting ?? false);
      seat?.levels(dt, () => `map, ${view.camera.dist.toFixed(0)} km up`);
    }), LOOK * 1000);
    // Any button on the page is a tap, and nothing of it is asked of the map. It is answered when the button has done
    // its work: when that was an order, the order is the answer.
    window.addEventListener('click', e => { if ((e.target as Element | null)?.closest?.('button')) setTimeout(() => safe(() => listener?.tapped())); }, { capture: true, passive: true, signal: end.signal });
    return {
      ordered: (events, after) => safe(() => { books = after; listener?.ordered(events, after); }),
      told: e => safe(() => listener?.told(e)),
      refused: () => safe(() => listener?.refused()),
      quiet: on => safe(() => { covered = on; listener?.quiet(on); }),
      close,
    };
  } catch (e) { console.warn('[sound] turned off after an error; the map goes on', e); try { close(); } catch { /* already failing */ } return SILENT; }
}
