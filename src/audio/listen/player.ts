// Plays one version at a time on the listening page and swaps between versions without a dip: the new
// one is loaded and running before the old one fades. Long recordings keep their place, so a swap in
// the middle of the music goes on from the same moment.
//
// Short files are decoded into memory. Long ones play through an <audio> element, which unpacks them
// as it goes: a decoded stereo minute would hold about 23 MB on a phone. The file is handed over as a
// blob because Safari's <audio> needs a server that sends files in parts.
import { isLossless, loopBuffer } from '../loop';

/** Packed files above this size are streamed: about 15 seconds of MP3. A FLAC loop never is, because <audio> leaves a gap where it repeats. */
const STREAM_OVER = 240_000;
/** What to call each format when handing it to <audio>. */
const MIME: Record<string, string> = { mp3: 'audio/mpeg', m4a: 'audio/mp4', flac: 'audio/flac' };
/** Seconds of cross-fade, and how long a version must be to keep its place on a swap. */
const FADE = 0.15, KEEP_PLACE = 8;
/** Seconds the old version holds before the cross-fade, so a slow start of the new one is not heard. */
const HOLD = 0.06;
/** Curves whose two loudnesses always add up to the same, so a swap has no dip in the middle. */
const RISE = Float32Array.from({ length: 33 }, (_, i) => Math.sin((i / 32) * Math.PI / 2)), FALL = Float32Array.from(RISE).reverse();

export interface Item { readonly key: string; readonly group: string; /** Path in the manifest. */ readonly file: string; readonly url: string; readonly loop: boolean }
/** up and down: the fade in and the fade out, one after the other, so a quick second swap cannot make them clash. */
interface Track { readonly item: Item; readonly up: GainNode; readonly down: GainNode; at(): number; readonly length: number; stop(): void }

export class Player {
  private now: Track | null = null;
  /** Counts requests: a slow load that has been overtaken is dropped. */
  private ask = 0;
  private readonly files = new Map<string, Promise<ArrayBuffer>>();

  /** onChange: the key of the version now playing, or null. onFail: a version that would not play. */
  constructor(private readonly context: () => AudioContext | null, private readonly onChange: (key: string | null) => void, private readonly onFail: (key: string) => void) {}

  private get ctx(): AudioContext { const c = this.context(); if (!c) throw new Error('no sound in this browser'); return c; }

  async play(item: Item): Promise<void> {
    const ask = ++this.ask;
    let t: Track;
    try { t = await this.open(item, () => ask === this.ask); } catch (e) {
      console.warn(`[sound] ${item.key} will not play`, e);
      if (ask === this.ask) { this.fadeOut(); this.onChange(null); this.onFail(item.key); }
      return;
    }
    if (ask !== this.ask) { t.stop(); return; }
    const c = this.ctx.currentTime;
    this.fadeOut();
    if (t.up.gain.value < 1) t.up.gain.setValueCurveAtTime(RISE, c + HOLD, FADE);
    this.now = t; this.onChange(item.key);
  }

  /** Fetch a file ahead of the tap: iPhones allow <audio> to start only very soon after one. */
  preload(url: string): void { void this.fetch(url).catch(() => undefined); }

  stop(): void { this.ask++; this.fadeOut(); this.onChange(null); }

  private fadeOut(): void {
    const t = this.now; if (!t) return;
    this.now = null;
    t.down.gain.setValueCurveAtTime(FALL, this.ctx.currentTime + HOLD, FADE);
    setTimeout(() => t.stop(), (HOLD + FADE) * 1000 + 100);
  }

  private fetch(url: string): Promise<ArrayBuffer> {
    let p = this.files.get(url);
    if (!p) { p = fetch(url).then(r => { if (!r.ok) throw new Error(`HTTP ${r.status}`); return r.arrayBuffer(); }); p.catch(() => this.files.delete(url)); this.files.set(url, p); }
    return p;
  }

  /** Where the new version should start: where the old one is, if both belong together and are long. */
  private place(item: Item, length: number): number {
    const t = this.now;
    return t && t.item.group === item.group && t.length >= KEEP_PLACE && length >= KEEP_PLACE ? t.at() % length : 0;
  }

  private ended(up: GainNode): void { if (this.now?.up === up) { this.now.stop(); this.now = null; this.onChange(null); } }

  private async open(item: Item, wanted: () => boolean): Promise<Track> {
    const ctx = this.ctx, bytes = await this.fetch(item.url), up = ctx.createGain(), down = ctx.createGain();
    up.connect(down).connect(ctx.destination);
    if (bytes.byteLength <= STREAM_OVER || (item.loop && isLossless(item.file))) {
      const raw = await ctx.decodeAudioData(bytes.slice(0)), buf = item.loop ? loopBuffer(ctx, raw, item.file) : raw, src = ctx.createBufferSource();
      if (!wanted()) return { item, up, down, at: () => 0, length: 0, stop: () => down.disconnect() };
      const from = this.place(item, buf.duration), t0 = ctx.currentTime;
      up.gain.value = from ? 0 : 1; // from the start: no fade, or the first hit of a clash would be lost
      src.buffer = buf; src.loop = item.loop; src.connect(up); src.start(0, from); src.onended = () => this.ended(up);
      return { item, up, down, length: buf.duration, at: () => from + ctx.currentTime - t0, stop: () => { src.onended = null; src.stop(); down.disconnect(); } };
    }
    const el = new Audio(), url = URL.createObjectURL(new Blob([bytes], { type: MIME[item.file.split('.').pop()!.toLowerCase()] ?? '' })), src = ctx.createMediaElementSource(el);
    const stop = (): void => { el.onended = null; el.pause(); el.removeAttribute('src'); el.load(); URL.revokeObjectURL(url); src.disconnect(); down.disconnect(); };
    try {
      src.connect(up); el.loop = item.loop; el.src = url;
      await new Promise<void>((ok, no) => { el.onloadedmetadata = () => ok(); el.onerror = () => no(new Error(el.error?.message || 'unknown format')); });
      const from = this.place(item, el.duration);
      up.gain.value = from ? 0 : 1; el.currentTime = from;
      await el.play();
    } catch (e) { el.onerror = null; stop(); throw e; }
    el.onended = () => this.ended(up);
    return { item, up, down, length: el.duration, at: () => el.currentTime, stop };
  }
}
