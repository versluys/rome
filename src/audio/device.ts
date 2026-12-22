// What the browser and phone need before they play anything: a tap to start, a restart after a call
// or a trip to another app, and the iPhone's silent switch.

/** Opens the browser's sound system (Web Audio), or null where there is none. */
export type OpenContext = () => AudioContext | null;
export const openContext: OpenContext = () => {
  try { return typeof AudioContext === 'undefined' ? null : new AudioContext({ latencyHint: 'interactive' }); } catch (e) { console.warn('[sound] this browser refused sound', e); return null; }
};

/** Same test as src/render/soldiers/armies.ts: a phone gets fewer sounds at once. */
export function isPhone(): boolean {
  return typeof matchMedia === 'function' && matchMedia('(orientation: landscape) and (max-height: 520px), (max-width: 600px)').matches;
}

interface AudioSession { type: string }
const session = (): AudioSession | undefined => (typeof navigator === 'undefined' ? undefined : (navigator as { audioSession?: AudioSession }).audioSession);

/** This browser lets a page say what its sound is for (Safari 16.4 and later). */
export function canAskOverSilent(): boolean { return !!session(); }
/**
 * Ask the phone to treat our sound like a music player's, which is reported to play with the silent
 * switch on, or go back to normal. Only a real iPhone can show whether it works, so the phone check
 * on the listening page tries it and the player's answer decides.
 */
export function askOverSilent(on: boolean): void {
  const s = session(); if (!s) return;
  try { s.type = on ? 'playback' : 'auto'; } catch { /* the browser said no: stay as we were */ }
}

/** The moments browsers accept as the player's go-ahead for sound. */
const GESTURES = ['pointerup', 'touchend', 'click', 'keydown'] as const;

/**
 * Call `wake` on every tap, click or key. The first one starts sound; later ones bring it back if
 * the phone stopped it (a call, Siri, another app). `away` and `back` follow the page being hidden.
 */
export function onGesture(wake: () => void, away: () => void, back: () => void): void {
  for (const g of GESTURES) window.addEventListener(g, wake, { capture: true, passive: true });
  document.addEventListener('visibilitychange', () => (document.hidden ? away() : back()));
}
