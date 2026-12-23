// What the browser and phone need before they play anything: a tap to start, a restart after a call
// or a trip to another app, and the iPhone's silent switch.

import type { SoundSettings } from './settings';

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

/** The device is a phone, not a computer with a small window. */
function onPhone(): boolean { return isPhone() && matchMedia('(pointer: coarse)').matches; }

/** What the page has told the phone its sound is for. */
export function audioSessionType(): string { return session()?.type ?? 'not offered'; }

/** This browser lets a page say what its sound is for (Safari 16.4 and later). */
export function canAskOverSilent(): boolean { return !!session(); }
/** Offer "Play on silent" in the battle: only a phone has the switch, and only some browsers can ask. */
export function offerOverSilent(): boolean { return canAskOverSilent() && onPhone(); }
/**
 * Ask the phone to treat our sound like a music player's, which plays with the silent switch on, or like
 * a game's, where the switch mutes us. "ambient" is asked for by name because "auto" lets the phone
 * decide, and Eric's played on with the switch on (Dec 22, 2026).
 */
export function askOverSilent(on: boolean): void {
  const s = session(); if (!s) return;
  try { s.type = on ? 'playback' : 'ambient'; } catch { /* the browser said no: stay as we were */ }
}

/** Keep the phone in step with the player's choice, now and whenever it changes. changed: called after a change. */
export function followOverSilent(settings: Pick<SoundSettings, 'overSilent' | 'onChange'>, changed: () => void = () => undefined): void {
  let on = settings.overSilent;
  askOverSilent(on);
  settings.onChange(() => { if (settings.overSilent !== on) { on = settings.overSilent; askOverSilent(on); changed(); } });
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
