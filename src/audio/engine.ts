// Plays the cues in the manifest. Uses the browser's own Web Audio rather than Babylon's sound engine:
// we need a hard cap on sounds at once, our own mix by distance, and a listening page that loads no
// 3D code, and Babylon's engine is a layer over the same browser calls that gives none of the three.
//
//   cue -> its own volume and left/right -> under -> trim -> limiter -> effects volume -> master -> speaker
//   piece of music -> its own volume -> aside -> music volume -> master (tune.ts)
//   officer -> its own volume -> voices volume -> master
//
// `under` steps back for a moment when something big lands (a charge going home, a unit breaking). The
// big sounds themselves go straight to the trim. Which sounds are big, and which gives way when every
// place is taken, is in mix.ts.
//
// Everything here fails quietly: a file that is missing or will not play is skipped with one console
// warning, and a browser that refuses sound leaves the battle silent.
import { spoken } from './battle-cues';
import { openContext, type OpenContext } from './device';
import { loopBuffer } from './loop';
import { urlOf } from './manifest';
import { asideOf, BIG, db, LOOP, lufsOf, NOTED, OUT, rankOf as rankIn, STEP, together, volume } from './mix';
import { BUSES, type Bus, type SoundSettings } from './settings';
import { StepBack, Tune } from './tune';

/**
 * The limiter catches the peaks when many blows land at once. A browser's limiter also makes everything
 * it passes louder (`lift`, measured in Chrome; the formula is in the Web Audio standard). The trim ahead
 * of it takes the same amount away, so a cue's volume is what the player gets.
 */
export const LIMITER = { threshold: -6, knee: 3, ratio: 20, attack: 0.003, release: 0.12, lift: 2.9 } as const;

export interface PlayOptions { /** 1 is as recorded. */ gain: number; /** -1 left to 1 right. */ pan: number; /** Seconds from now. */ delay?: number; /** 1 is as recorded. */ rate?: number; /** Everything smaller steps back this much, dB, while it lands. Give it a delay of at least STEP.lead (mix.ts). */ stepBack?: number }
/** What the battle listener needs. Tests put a fake here. */
export interface SoundOut {
  /** Play a cue once. False if it was not played: no such cue, not loaded yet, or every place is taken by something as important. */
  play(cue: string, o: PlayOptions): boolean;
  /** Hold a cue that loops (a crowd) at this loudness. 0 is silent. rate: 1 is as recorded. */
  bed(cue: string, gain: number, pan: number, rate?: number): void;
  /** Fade out everything that is sounding, now. */
  silence(): void;
}
/** What the map's listener needs besides: it holds few loops of many, and only for as long as they are heard. */
export interface MapOut extends SoundOut {
  /** Whether a cue can be played now ('yes'), once it has loaded ('soon'), or never ('no'). load: it is wanted, so a loop that is not there yet starts to load. */
  has(cue: string, load?: boolean): 'yes' | 'soon' | 'no';
  /** Take a loop that is silent by now off at once, so that it holds no place. */
  rest(cue: string): void;
}

/** What music needs of the engine: one piece at a time, but for the last notes of the one before. */
export interface MusicOut {
  has(cue: string, load?: boolean): 'yes' | 'soon' | 'no';
  /** Sound is on, not muted, and the music slider is not at the bottom. */
  readonly hears: boolean;
  /** A season or a piece of news sounds now. */
  readonly calling: boolean;
  /** The piece that is on. */
  readonly tune: string | null;
  /** Seconds until the last of it is gone. */
  readonly tuneLeft: number;
  /** over: it may begin so many seconds before the one that is on ends. wait: it begins so many seconds from now. rounds: it plays so often without a gap. */
  beginTune(cue: string, gain: number, over?: number, wait?: number, rounds?: number): boolean;
  levelTune(gain: number): void;
  /** Fade out over so many seconds, after a wait. */
  endTune(seconds: number, wait?: number): void;
  /** A piece that was loaded and does not play is not wanted after all. */
  letGo(): void;
}

interface Voice { readonly src: AudioBufferSourceNode; readonly gain: GainNode }
interface Shot extends Voice { readonly cue: string; readonly g: number; readonly from: number; readonly until: number }
interface Bed extends Voice { readonly pan: StereoPannerNode; g: number; p: number; r: number; /** Since when it has been silent. */ idle: number }

/** A loop that has been silent this long gives up its place, seconds. */
const IDLE = 4;
/** A lazy engine lets go of a loop's sound this long after it was last heard, seconds. A stereo loop of 25 s takes 10 MB. */
const KEEP = 20;
/** A sound that gives way fades out over this long, and the one that takes its place starts after it, seconds. */
const GIVE_WAY = 0.02;

/** What a big moment did, for QA: how loud it was heard, and how far above the crowd, the blows and all else that is smaller, dB. */
export interface Moment { readonly cue: string; /** Seconds since sound began. */ readonly at: number; readonly lufs: number; readonly over: number; readonly pan: number }

export interface EngineDeps { /** Cues that load only when `has(cue, true)` asks for them, and then stay. */ later?: readonly string[]; /** Hold at most so many ways to say a line, chosen by chance. A phone has little memory. */ ways?: number; open?: OpenContext; fetchBytes?: (url: string) => Promise<ArrayBuffer>; resolve?: (path: string) => string | undefined; /** Unpack a loop only when it is first asked for, and drop it when it has not been heard for a while. For the map, which has many and plays few. */ lazy?: boolean; /** Pieces of music. They take no place and are loaded only when asked for. One is unpacked at a time, and the next one for the last seconds of it. */ music?: readonly string[] }

const fetchFile = async (url: string): Promise<ArrayBuffer> => { const r = await fetch(url); if (!r.ok) throw new Error(`HTTP ${r.status}`); return r.arrayBuffer(); };

export class SoundEngine implements MapOut, MusicOut {
  private ctx: AudioContext | null = null;
  private refused = false;
  private bus: Record<Bus, GainNode> | null = null;
  private master: GainNode | null = null;
  private sum: AudioNode | null = null;
  private under: GainNode | null = null;
  private step: StepBack | null = null;
  private music: Tune | null = null;
  /** The pieces of music that are wanted: playing, and the next one, loading or unpacked. */
  private readonly pieces = new Set<string>();
  private readonly bytes = new Map<string, Promise<ArrayBuffer | null>>();
  private readonly decoded = new Map<string, Promise<AudioBuffer | null>>();
  /** The files of a cue that are used here (see EngineDeps.ways), and which recording of a spoken line came last. */
  private readonly chosen = new Map<string, readonly string[]>(); private readonly lastSaid = new Map<string, AudioBuffer>();
  /** Decoded recordings per cue, filled as they load. */
  private readonly ready = new Map<string, AudioBuffer[]>();
  private readonly voices = new Set<Shot>();
  private readonly beds = new Map<string, Bed>();
  /** Lazy sounds that are being unpacked, and when each loop that is ready was last wanted. */
  private readonly asked = new Set<string>(); private readonly wanted = new Map<string, number>();
  private closed = false;
  private readonly forget: () => void;
  /** Files that did not load or that this browser cannot play, as named in the manifest. */
  readonly skipped: string[] = [];
  /** Called when a file joins that list. */
  onSkip: () => void = () => undefined;
  /** Most sounds at once since the page loaded. */
  peak = 0;
  /** The last big moments, newest last. */
  readonly moments: Moment[] = [];

  /**
   * cap: sounds at once, the looping crowds included. loops: cues that repeat without a gap.
   */
  constructor(private readonly cues: Readonly<Record<string, readonly string[]>>, private readonly settings: SoundSettings, private readonly cap: number,
    private readonly loops: readonly string[] = [], private readonly deps: EngineDeps = {}) {
    this.forget = settings.onChange(() => this.applyVolumes());
  }

  /** 'waiting' until the first tap, 'none' if the browser refused. */
  get state(): 'waiting' | 'on' | 'none' { return this.refused ? 'none' : this.ctx?.state === 'running' ? 'on' : 'waiting'; }
  /** The volume a looping cue is set to now. */
  levelOf(cue: string): number { return this.beds.get(cue)?.g ?? 0; }
  /** Files named by the cues. */
  get total(): number { return Object.values(this.cues).flat().length; }
  get playing(): number { return this.voices.size + this.beds.size; }
  /** Sounds unpacked in memory now, MB. */
  get held(): number { const all = new Set([...this.ready.values()].flat()); let n = 0; for (const b of all) n += b.length * b.numberOfChannels * 4; return n / 1e6; }

  private rank(cue: string): number { return this.loops.includes(cue) ? LOOP : rankIn(cue); }

  /**
   * How loud each cue is heard at a moment (now, unless told), LUFS, from the loudness of its files and
   * the volumes in force. It does not count what the limiter takes off.
   */
  heard(t = this.ctx?.currentTime ?? 0): Record<string, number> {
    const all: Record<string, number[]> = {}, under = this.step?.level(t) ?? 1, { tune } = this, music = this.settings.mute ? 0 : this.settings.gain('music') * (this.music?.gainAt(t) ?? 0);
    const add = (cue: string, own: number): void => { const g = this.settings.mute ? 0 : own * this.through(cue); if (g > 1e-4) (all[cue] ??= []).push(lufsOf(cue) + db(g * (this.rank(cue) < BIG ? under : 1))); };
    for (const [cue, b] of this.beds) add(cue, b.g);
    for (const v of this.voices) if (v.from <= t && t < v.until) add(v.cue, v.g);
    if (tune && music > 1e-4) all[tune] = [lufsOf(tune) + db(music)];
    return Object.fromEntries(Object.entries(all).map(([cue, l]) => [cue, together(l)]));
  }

  /** What the slider of a sound lets through. */
  private through(cue: string): number { return this.settings.gain(spoken(cue) ? 'voice' : 'fx'); }

  /** A place for a sound of this rank: 0 if one is free, a moment's wait if a lesser sound had to go, -1 if there is none. */
  private place(rank: number): number {
    if (this.playing < this.cap) return 0;
    let v: Shot | null = null; // the least important, and of those the one nearest its end
    for (const o of this.voices) if (this.rank(o.cue) < rank && (!v || this.rank(o.cue) < this.rank(v.cue) || (this.rank(o.cue) === this.rank(v.cue) && o.until < v.until))) v = o;
    if (!v) return -1;
    const now = this.ctx!.currentTime;
    this.voices.delete(v); glide(v.gain.gain, 0, now, GIVE_WAY / 5); v.src.stop(now + GIVE_WAY);
    return GIVE_WAY;
  }

  /** Fetch the files ahead of the first tap, so the first blow can already be heard. */
  preload(): void { for (const cue of Object.keys(this.cues)) if (!this.isMusic(cue) && !this.deps.later?.includes(cue)) for (const f of this.files(cue)) void this.fetch(f); }

  /** The files of a cue. Of a spoken line with many ways to say it, those that this engine holds. */
  private files(cue: string): readonly string[] {
    const all = this.cues[cue] ?? [], { ways } = this.deps; if (!ways || !spoken(cue) || all.length <= ways) return all;
    let some = this.chosen.get(cue);
    if (!some) { const left = [...all]; some = Array.from({ length: ways }, () => left.splice(Math.floor(Math.random() * left.length), 1)[0]!); this.chosen.set(cue, some); }
    return some;
  }

  /** Call from a tap, click or key: browsers allow sound only from there. Safe to call every time. */
  wake(): void {
    if (this.refused || this.closed) return;
    if (!this.ctx) {
      this.ctx = (this.deps.open ?? openContext)();
      if (!this.ctx) { this.refused = true; return; }
      try { this.wire(this.ctx); } catch (e) { console.warn('[sound] this browser refused sound', e); this.refused = true; this.ctx = null; return; }
      for (const cue of Object.keys(this.cues)) if (!this.lazy(cue)) void this.decode(this.ctx, cue);
    }
    if (this.ctx.state !== 'running') void this.ctx.resume().catch(() => undefined);
  }

  /** The page went to the background, or came back. */
  sleep(): void { void this.ctx?.suspend().catch(() => undefined); }
  resume(): void { void this.ctx?.resume().catch(() => undefined); }

  play(cue: string, o: PlayOptions): boolean {
    const ctx = this.ctx, bufs = this.ready.get(cue);
    if (!ctx || ctx.state !== 'running' || !bufs?.length || this.settings.mute || (spoken(cue) && !this.through(cue))) return false;
    const rank = this.rank(cue), wait = this.place(rank); if (wait < 0) return false;
    // Math.random, never the sim's own random numbers: sound must not change the battle.
    const src = ctx.createBufferSource(), gain = ctx.createGain(), pan = ctx.createStereoPanner();
    const last = this.lastSaid.get(cue), pool = last && bufs.length > 1 ? bufs.filter(b => b !== last) : bufs; // he does not say it the same way twice running
    src.buffer = pool[Math.floor(Math.random() * pool.length)]!; if (spoken(cue)) this.lastSaid.set(cue, src.buffer);
    src.playbackRate.value = o.rate ?? 1;
    gain.gain.value = o.gain; pan.pan.value = o.pan;
    src.connect(gain).connect(pan).connect(spoken(cue) ? this.bus!.voice : rank < BIG ? this.under! : this.sum!);
    const from = ctx.currentTime + Math.max(wait, o.delay ?? 0);
    const v: Shot = { src, gain, cue, g: o.gain, from, until: from + src.buffer.duration / (o.rate ?? 1) };
    src.onended = () => { this.voices.delete(v); pan.disconnect(); };
    this.voices.add(v); this.peak = Math.max(this.peak, this.playing);
    src.start(from);
    if (o.stepBack) this.stepBack(volume(-o.stepBack), Math.max(ctx.currentTime, from - STEP.lead), spoken(cue) ? v.until - from : STEP.hold);
    if (rank >= BIG) this.music?.stepAside(from, v.until, asideOf(cue));
    if (rank >= BIG || NOTED.has(cue)) this.note(v, o.pan);
    return true;
  }

  /** Everything smaller goes down to this volume at a moment, holds, and comes back. */
  private stepBack(to: number, at: number, hold: number): void {
    this.step!.go(to, at, at + hold, this.ctx!.currentTime);
  }

  private note(v: Shot, pan: number): void {
    const t = v.from + 0.1, own = lufsOf(v.cue) + db(v.g * this.through(v.cue) || 1e-4), all = this.heard(t);
    const rest = Object.entries(all).filter(([c]) => c !== v.cue && this.rank(c) < BIG).map(([, l]) => l);
    this.moments.push({ cue: v.cue, at: v.from, lufs: own, over: own - Math.max(-60, together(rest)), pan });
    if (this.moments.length > 40) this.moments.shift();
  }

  private isMusic(cue: string): boolean { return this.deps.music?.includes(cue) === true; }
  /** Unpacked only when it is asked for. */
  private lazy(cue: string): boolean { return this.isMusic(cue) || this.deps.later?.includes(cue) === true || (!!this.deps.lazy && this.loops.includes(cue)); }

  has(cue: string, load = false): 'yes' | 'soon' | 'no' {
    const files = this.files(cue), ctx = this.ctx;
    if (this.closed || this.refused || !files.length || files.every(f => this.skipped.includes(f))) return 'no';
    if (this.ready.get(cue)?.length) return 'yes';
    if (load && this.isMusic(cue) && !this.pieces.has(cue)) { this.letGo(); this.pieces.add(cue); } // the one that plays, and this one
    if (load && ctx && this.lazy(cue) && !this.asked.has(cue)) { this.asked.add(cue); void this.decode(ctx, cue).finally(() => this.asked.delete(cue)); }
    return 'soon';
  }

  rest(cue: string): void {
    const b = this.beds.get(cue); if (!b) return;
    b.src.stop(this.ctx!.currentTime + 0.1); this.beds.delete(cue);
  }

  /** Drop the lazy loops nobody has wanted for a while. Their packed files stay, so they are soon back. */
  private tidy(now: number): void {
    for (const [cue, at] of this.wanted) if (!this.beds.has(cue) && now - at > KEEP) { this.wanted.delete(cue); this.ready.delete(cue); for (const f of this.cues[cue]!) this.decoded.delete(f); }
  }

  bed(cue: string, gain: number, pan: number, rate = 1): void {
    const ctx = this.ctx, buf = this.ready.get(cue)?.[0];
    if (!ctx) return;
    if (this.deps.lazy) { if (gain > 0) { this.wanted.set(cue, ctx.currentTime); if (!buf) this.has(cue, true); } this.tidy(ctx.currentTime); }
    if (!buf) return;
    let b = this.beds.get(cue);
    if (!b) {
      const wait = gain > 0 ? this.place(this.rank(cue)) : -1; if (wait < 0) return;
      const src = ctx.createBufferSource(), g = ctx.createGain(), p = ctx.createStereoPanner();
      src.buffer = buf; src.loop = true; src.playbackRate.value = rate; g.gain.value = 0;
      src.connect(g).connect(p).connect(this.under!); src.start(ctx.currentTime + wait, Math.random() * buf.duration);
      b = { src, gain: g, pan: p, g: 0, p: 0, r: rate, idle: ctx.currentTime }; this.beds.set(cue, b); this.peak = Math.max(this.peak, this.playing);
    }
    if (gain > 0) b.idle = ctx.currentTime;
    else if (b.g === 0 && ctx.currentTime - b.idle > IDLE) { b.src.stop(); b.pan.disconnect(); this.beds.delete(cue); return; }
    if (Math.abs(b.g - gain) > 0.004 || (gain === 0 && b.g !== 0)) { b.g = gain; glide(b.gain.gain, gain, ctx.currentTime, 0.15); }
    if (Math.abs(b.p - pan) > 0.02) { b.p = pan; glide(b.pan.pan, pan, ctx.currentTime, 0.15); }
    if (Math.abs(b.r - rate) > 0.004) { b.r = rate; glide(b.src.playbackRate, rate, ctx.currentTime, 0.4); }
  }

  // ---- music ----

  get hears(): boolean { return !this.closed && this.state === 'on' && !this.settings.mute && this.settings.gain('music') > 0; }
  get calling(): boolean { for (const v of this.voices) if (this.rank(v.cue) >= BIG) return true; return false; }
  get tune(): string | null { return this.music?.cue ?? null; }
  get tuneLeft(): number { return this.music?.left ?? 0; }
  beginTune(cue: string, gain: number, over = 0, wait = 0, rounds = 1): boolean {
    const buf = this.ready.get(cue)?.[0];
    if (!buf || !this.music || this.music.left > over || !this.hears) return false;
    this.music.begin(cue, buf, gain, () => this.drop(cue), wait, rounds);
    return true;
  }
  levelTune(gain: number): void { this.music?.level(gain); }
  endTune(seconds: number, wait = 0): void { this.music?.end(seconds, wait); }
  letGo(): void { for (const cue of [...this.pieces]) this.drop(cue); }
  /** Nothing holds the unpacked piece any longer, unless it plays. Its packed file stays, half a megabyte. */
  private drop(cue: string): void { if (this.music?.sounds(cue) || !this.pieces.delete(cue)) return; this.ready.delete(cue); for (const f of this.cues[cue] ?? []) this.decoded.delete(f); }

  /** Everything but the music, which goes its own way (map-music.ts). */
  silence(): void {
    const now = this.ctx?.currentTime ?? 0;
    for (const v of this.voices) { glide(v.gain.gain, 0, now, 0.02); v.src.stop(now + 0.12); }
    for (const b of this.beds.values()) if (b.g !== 0) { b.g = 0; glide(b.gain.gain, 0, now, 0.03); }
  }

  /** Fade out, stop everything and let go of every sound. It cannot be opened again. Music takes longer to fade, over whatever comes next. */
  close(): void {
    if (this.closed) return;
    this.closed = true; this.onSkip = () => undefined;
    const { ctx, master, music } = this; let left = 0;
    // The volumes and the mute hold until the last of it is gone.
    const gone = (): void => { this.forget(); master?.disconnect(); this.ctx = this.music = null; };
    try { this.silence(); if (ctx) for (const b of this.beds.values()) b.src.stop(ctx.currentTime + 0.2); music?.end(OUT); left = music?.left ?? 0; } finally {
      this.voices.clear(); this.beds.clear(); this.ready.clear(); this.decoded.clear(); this.bytes.clear(); this.wanted.clear(); this.pieces.clear(); this.lastSaid.clear();
      if (master) setTimeout(gone, 300 + left * 1000); else gone();
    }
  }

  private wire(ctx: AudioContext): void {
    this.master = ctx.createGain(); this.master.connect(ctx.destination);
    this.bus = { fx: ctx.createGain(), music: ctx.createGain(), voice: ctx.createGain() };
    for (const b of BUSES) this.bus[b].connect(this.master);
    const lim = ctx.createDynamicsCompressor(), trim = ctx.createGain();
    for (const k of ['threshold', 'knee', 'ratio', 'attack', 'release'] as const) lim[k].value = LIMITER[k];
    trim.gain.value = 10 ** (-LIMITER.lift / 20);
    trim.connect(lim).connect(this.bus.fx); this.sum = trim;
    this.under = ctx.createGain(); this.under.connect(trim); this.step = new StepBack(this.under.gain, STEP.down, STEP.back);
    if (this.deps.music) this.music = new Tune(ctx, this.bus.music);
    this.applyVolumes();
  }

  private applyVolumes(): void {
    if (!this.ctx || !this.bus || !this.master) return;
    for (const b of BUSES) glide(this.bus[b].gain, this.settings.gain(b), this.ctx.currentTime, 0.03);
    glide(this.master.gain, this.settings.mute ? 0 : 1, this.ctx.currentTime, 0.03);
  }

  private skip(file: string, why: string, e: unknown): null { if (this.closed) return null; console.warn(`[sound] skipping ${file}: ${why}`, e); this.skipped.push(file); this.onSkip(); return null; }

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
      // Unpacking uses the packed bytes up. A loop of the map or a piece of music may be wanted again, so it gives away a copy.
      const again = Object.keys(this.cues).some(c => this.lazy(c) && this.cues[c]!.includes(file));
      p = this.fetch(file).then(raw => (raw && !this.closed ? ctx.decodeAudioData(again ? raw.slice(0) : raw) : null)).catch(e => this.skip(file, 'this browser cannot play it', e))
        .finally(() => { if (!again) this.bytes.delete(file); }); // the packed bytes are no longer needed
      this.decoded.set(file, p);
    }
    return p;
  }

  private async decode(ctx: AudioContext, cue: string): Promise<void> {
    const loop = this.loops.includes(cue);
    await Promise.all(this.files(cue).map(async file => {
      const buf = await this.decodeFile(ctx, file); if (!buf || this.closed || (this.isMusic(cue) && !this.pieces.has(cue))) return; // let go while it was loading
      const at = this.ready.get(cue) ?? [];
      at.push(loop ? loopBuffer(ctx, buf, file) : buf); this.ready.set(cue, at);
      if (loop && this.isMusic(cue)) this.decoded.delete(file); // the loop is a copy, so do not hold the piece twice
    }));
  }
}

/** Move a volume or position smoothly, so it never clicks. */
export function glide(p: AudioParam, v: number, now: number, seconds: number): void { p.cancelScheduledValues(now); p.setTargetAtTime(v, now, seconds); }
