// Plays the cues in the manifest. Uses the browser's own Web Audio rather than Babylon's sound engine:
// we need a hard cap on sounds at once, our own mix by distance, and a listening page that loads no
// 3D code, and Babylon's engine is a layer over the same browser calls that gives none of the three.
//
//   cue -> its own volume and left/right -> trim -> limiter -> effects volume -> master -> speaker
//
// Everything here fails quietly: a file that is missing or will not play is skipped with one console
// warning, and a browser that refuses sound leaves the battle silent.
import { openContext, type OpenContext } from './device';
import { loopBuffer } from './loop';
import { urlOf } from './manifest';
import { BUSES, type Bus, type SoundSettings } from './settings';

/**
 * The limiter catches the peaks when many blows land at once. A browser's limiter also makes everything
 * it passes louder (`lift`, measured in Chrome; the formula is in the Web Audio standard). The trim ahead
 * of it takes the same amount away, so a cue's volume is what the player gets.
 */
export const LIMITER = { threshold: -6, knee: 3, ratio: 20, attack: 0.003, release: 0.12, lift: 2.9 } as const;

export interface PlayOptions { /** 1 is as recorded. */ gain: number; /** -1 left to 1 right. */ pan: number; /** Seconds from now. */ delay?: number; /** 1 is as recorded. */ rate?: number }
/** What the battle listener needs. Tests put a fake here. */
export interface SoundOut {
  /** Play a cue once. False if it was not played: no such cue, not loaded yet, or the cap is reached. */
  play(cue: string, o: PlayOptions): boolean;
  /** Hold a cue that loops (a crowd) at this loudness. 0 is silent. */
  bed(cue: string, gain: number, pan: number): void;
  /** Fade out everything that is sounding, now. */
  silence(): void;
}

interface Voice { readonly src: AudioBufferSourceNode; readonly gain: GainNode }
interface Bed extends Voice { readonly pan: StereoPannerNode; g: number; p: number }

export interface EngineDeps { open?: OpenContext; fetchBytes?: (url: string) => Promise<ArrayBuffer>; resolve?: (path: string) => string | undefined }

const fetchFile = async (url: string): Promise<ArrayBuffer> => { const r = await fetch(url); if (!r.ok) throw new Error(`HTTP ${r.status}`); return r.arrayBuffer(); };

export class SoundEngine implements SoundOut {
  private ctx: AudioContext | null = null;
  private refused = false;
  private bus: Record<Bus, GainNode> | null = null;
  private master: GainNode | null = null;
  private sum: AudioNode | null = null;
  private readonly bytes = new Map<string, Promise<ArrayBuffer | null>>();
  private readonly decoded = new Map<string, Promise<AudioBuffer | null>>();
  /** Decoded recordings per cue, filled as they load. */
  private readonly ready = new Map<string, AudioBuffer[]>();
  private readonly voices = new Set<Voice>();
  private readonly beds = new Map<string, Bed>();
  /** Files that did not load or that this browser cannot play, as named in the manifest. */
  readonly skipped: string[] = [];
  /** Called when a file joins that list. */
  onSkip: () => void = () => undefined;
  /** Most sounds at once since the page loaded. */
  peak = 0;

  /**
   * cap: sounds at once, the looping crowds included. loops: cues that repeat without a gap.
   */
  constructor(private readonly cues: Readonly<Record<string, readonly string[]>>, private readonly settings: SoundSettings, private readonly cap: number,
    private readonly loops: readonly string[] = [], private readonly deps: EngineDeps = {}) {
    settings.onChange(() => this.applyVolumes());
  }

  /** 'waiting' until the first tap, 'none' if the browser refused. */
  get state(): 'waiting' | 'on' | 'none' { return this.refused ? 'none' : this.ctx?.state === 'running' ? 'on' : 'waiting'; }
  /** The volume a looping cue is set to now. */
  levelOf(cue: string): number { return this.beds.get(cue)?.g ?? 0; }
  /** Files named by the cues. */
  get total(): number { return Object.values(this.cues).flat().length; }
  get playing(): number { return this.voices.size + this.beds.size; }

  /** What single sounds may fill: the cap, less a place kept for each looping crowd that has not started yet. */
  private get room(): number { return this.cap - this.loops.filter(c => this.ready.has(c) && !this.beds.has(c)).length; }

  /** Fetch the files ahead of the first tap, so the first blow can already be heard. */
  preload(): void { for (const files of Object.values(this.cues)) for (const f of files) void this.fetch(f); }

  /** Call from a tap, click or key: browsers allow sound only from there. Safe to call every time. */
  wake(): void {
    if (this.refused) return;
    if (!this.ctx) {
      this.ctx = (this.deps.open ?? openContext)();
      if (!this.ctx) { this.refused = true; return; }
      try { this.wire(this.ctx); } catch (e) { console.warn('[sound] this browser refused sound', e); this.refused = true; this.ctx = null; return; }
      for (const cue of Object.keys(this.cues)) void this.decode(this.ctx, cue);
    }
    if (this.ctx.state !== 'running') void this.ctx.resume().catch(() => undefined);
  }

  /** The page went to the background, or came back. */
  sleep(): void { void this.ctx?.suspend().catch(() => undefined); }
  resume(): void { void this.ctx?.resume().catch(() => undefined); }

  play(cue: string, o: PlayOptions): boolean {
    const ctx = this.ctx, bufs = this.ready.get(cue);
    if (!ctx || ctx.state !== 'running' || !bufs?.length || this.playing >= this.room || this.settings.mute) return false;
    // Math.random, never the sim's own random numbers: sound must not change the battle.
    const src = ctx.createBufferSource(), gain = ctx.createGain(), pan = ctx.createStereoPanner();
    src.buffer = bufs[Math.floor(Math.random() * bufs.length)]!; src.playbackRate.value = o.rate ?? 1;
    gain.gain.value = o.gain; pan.pan.value = o.pan;
    src.connect(gain).connect(pan).connect(this.sum!);
    const v: Voice = { src, gain };
    src.onended = () => { this.voices.delete(v); pan.disconnect(); };
    this.voices.add(v); this.peak = Math.max(this.peak, this.playing);
    src.start(ctx.currentTime + (o.delay ?? 0));
    return true;
  }

  bed(cue: string, gain: number, pan: number): void {
    const ctx = this.ctx, buf = this.ready.get(cue)?.[0];
    if (!ctx || !buf) return;
    let b = this.beds.get(cue);
    if (!b) {
      if (gain <= 0 || this.playing >= this.cap) return;
      const src = ctx.createBufferSource(), g = ctx.createGain(), p = ctx.createStereoPanner();
      src.buffer = buf; src.loop = true; g.gain.value = 0;
      src.connect(g).connect(p).connect(this.sum!); src.start(0, Math.random() * buf.duration);
      b = { src, gain: g, pan: p, g: 0, p: 0 }; this.beds.set(cue, b); this.peak = Math.max(this.peak, this.playing);
    }
    if (Math.abs(b.g - gain) > 0.004 || (gain === 0 && b.g !== 0)) { b.g = gain; glide(b.gain.gain, gain, ctx.currentTime, 0.15); }
    if (Math.abs(b.p - pan) > 0.02) { b.p = pan; glide(b.pan.pan, pan, ctx.currentTime, 0.15); }
  }

  silence(): void {
    const now = this.ctx?.currentTime ?? 0;
    for (const v of this.voices) { glide(v.gain.gain, 0, now, 0.02); v.src.stop(now + 0.12); }
    for (const b of this.beds.values()) if (b.g !== 0) { b.g = 0; glide(b.gain.gain, 0, now, 0.03); }
  }

  private wire(ctx: AudioContext): void {
    this.master = ctx.createGain(); this.master.connect(ctx.destination);
    this.bus = { fx: ctx.createGain(), music: ctx.createGain(), voice: ctx.createGain() };
    for (const b of BUSES) this.bus[b].connect(this.master);
    const lim = ctx.createDynamicsCompressor(), trim = ctx.createGain();
    for (const k of ['threshold', 'knee', 'ratio', 'attack', 'release'] as const) lim[k].value = LIMITER[k];
    trim.gain.value = 10 ** (-LIMITER.lift / 20);
    trim.connect(lim).connect(this.bus.fx); this.sum = trim;
    this.applyVolumes();
  }

  private applyVolumes(): void {
    if (!this.ctx || !this.bus || !this.master) return;
    for (const b of BUSES) glide(this.bus[b].gain, this.settings.gain(b), this.ctx.currentTime, 0.03);
    glide(this.master.gain, this.settings.mute ? 0 : 1, this.ctx.currentTime, 0.03);
  }

  private skip(file: string, why: string, e: unknown): null { console.warn(`[sound] skipping ${file}: ${why}`, e); this.skipped.push(file); this.onSkip(); return null; }

  private fetch(file: string): Promise<ArrayBuffer | null> {
    let p = this.bytes.get(file);
    if (!p) {
      const url = (this.deps.resolve ?? urlOf)(file);
      p = (url ? (this.deps.fetchBytes ?? fetchFile)(url) : Promise.reject(new Error('not in this build'))).catch(e => this.skip(file, 'it did not load', e));
      this.bytes.set(file, p);
    }
    return p;
  }

  private decodeFile(ctx: AudioContext, file: string): Promise<AudioBuffer | null> {
    let p = this.decoded.get(file);
    if (!p) {
      p = this.fetch(file).then(raw => raw && ctx.decodeAudioData(raw)).catch(e => this.skip(file, 'this browser cannot play it', e))
        .finally(() => this.bytes.delete(file)); // the packed bytes are no longer needed
      this.decoded.set(file, p);
    }
    return p;
  }

  private async decode(ctx: AudioContext, cue: string): Promise<void> {
    const loop = this.loops.includes(cue);
    await Promise.all(this.cues[cue]!.map(async file => {
      const buf = await this.decodeFile(ctx, file); if (!buf) return;
      const at = this.ready.get(cue) ?? [];
      at.push(loop ? loopBuffer(ctx, buf, file) : buf); this.ready.set(cue, at);
    }));
  }
}

/** Move a volume or position smoothly, so it never clicks. */
export function glide(p: AudioParam, v: number, now: number, seconds: number): void { p.cancelScheduledValues(now); p.setTargetAtTime(v, now, seconds); }
