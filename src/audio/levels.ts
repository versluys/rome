// For the Lead and QA: the loudness of the battle or the map in numbers, on top of it. Open the page with
// `?sound=levels` in the address. Nothing of it is made without that.
import type { SoundEngine } from './engine';
import { together } from './mix';

/** The address asks for the numbers. */
export function watchLevels(): boolean { return typeof location !== 'undefined' && new URLSearchParams(location.search).get('sound') === 'levels'; }

const CSS = 'position:fixed;left:8px;bottom:8px;z-index:2000;margin:0;padding:6px 8px;background:#000b;color:#fff;font:11px/14px ui-monospace,Menlo,monospace;pointer-events:none;white-space:pre';
const one = (v: number): string => v.toFixed(1).padStart(6);

export class Levels {
  private readonly box = document.createElement('pre');
  private t = 0;
  constructor(private readonly engine: SoundEngine, private readonly cap: number) { this.box.id = 'sndLevels'; this.box.style.cssText = CSS; document.body.append(this.box); }

  close(): void { this.box.remove(); }

  /** dt in real seconds. what: a line about the moment. */
  frame(dt: number, what: string): void {
    if ((this.t -= dt) > 0) return; this.t = 0.25;
    const e = this.engine, heard = Object.entries(e.heard()).sort((a, b) => b[1] - a[1]);
    this.box.textContent = [`LUFS heard, ${what}, ${e.playing} of ${this.cap} sounds, sound ${e.state}`, ...heard.map(([c, l]) => `${one(l)} ${c}`), `${one(heard.length ? together(heard.map(h => h[1])) : -99)} together`,
      '', 'last moments: LUFS, dB over the rest, left/right', ...e.moments.slice(-5).map(m => `${one(m.lufs)} ${one(m.over)} ${one(m.pan)} ${m.cue}`)].join('\n');
  }
}
