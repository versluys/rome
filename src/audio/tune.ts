// One piece of music on its way to the speaker (#340), and the step back it shares with the effects:
//
//   piece -> its volume -> aside -> music volume -> master -> speaker
//
// It does not pass the trim and the limiter of the effects, so neither ever moves it, and it takes no place from them.
import { ASIDE, volume } from './mix';

/** A volume that steps down for a moment and comes back. It knows its level at any time, so sound can say how loud things are. */
export class StepBack {
  private at = 0; private end = 0; private from = 1; private to = 1;
  constructor(private readonly p: AudioParam, private readonly down: number, private readonly back: number) {}
  /** 1 is not stepped back at all. */
  level(t: number): number {
    const { at, end, from, to } = this, low = (x: number): number => to + (from - to) * Math.exp(-(x - at) / this.down);
    return t < at ? from : t < end ? low(t) : 1 + (low(end) - 1) * Math.exp(-(t - end) / this.back);
  }
  /** Down to this volume at a moment, and up again from `end`. */
  go(to: number, at: number, end: number, now: number): void {
    const from = this.level(at);
    if (at < this.end) { to = Math.min(to, this.to); end = Math.max(end, this.end); } // never up in the middle of a deeper or longer one
    Object.assign(this, { at, end, from, to });
    this.p.cancelScheduledValues(now); this.p.setTargetAtTime(to, at, this.down); this.p.setTargetAtTime(1, end, this.back);
  }
}

interface Piece { readonly cue: string; readonly src: AudioBufferSourceNode; readonly gain: GainNode; g: number }

export class Tune {
  private on: Piece | null = null;
  /** All that can still be heard: the piece that is on, and the last notes of the one before. */
  private readonly all = new Set<Piece>();
  /** Until when something of it can be heard, also while it fades. */
  private until = 0;
  private readonly aside: GainNode;
  private readonly step: StepBack;
  constructor(private readonly ctx: AudioContext, to: AudioNode) {
    this.aside = ctx.createGain(); this.aside.connect(to); this.step = new StepBack(this.aside.gain, ASIDE.down, ASIDE.back);
  }

  /** What is playing. Null once it has ended or begun to fade out. */
  get cue(): string | null { return this.on && this.left > 0 ? this.on.cue : null; }
  /** Seconds until the last of it is gone. */
  get left(): number { return Math.max(0, this.until - this.ctx.currentTime); }
  /** Its volume at a time, its step back counted in. */
  gainAt(t: number): number { return this.on ? this.on.g * this.step.level(t) : 0; }

  /** Whether any of this piece can still be heard, its last notes too. */
  sounds(cue: string): boolean { return [...this.all].some(p => p.cue === cue); }

  /** gone: it has ended, by itself or after a fade. One that is still on plays its last notes under it. wait: seconds from now. rounds: so often without a gap. */
  begin(cue: string, buf: AudioBuffer, g: number, gone: () => void, wait = 0, rounds = 1): void {
    const { ctx } = this, src = ctx.createBufferSource(), gain = ctx.createGain();
    src.buffer = buf; gain.gain.value = g; src.connect(gain).connect(this.aside);
    const piece: Piece = { cue, src, gain, g };
    src.onended = () => { this.all.delete(piece); if (this.on === piece) this.on = null; gain.disconnect(); if (!this.all.size) this.until = 0; gone(); };
    this.on = piece; this.all.add(piece); this.until = ctx.currentTime + wait + rounds * buf.duration;
    src.loop = rounds > 1; src.start(ctx.currentTime + wait); if (src.loop) src.stop(this.until);
  }
  level(g: number): void {
    if (!this.on || Math.abs(this.on.g - g) < 0.002) return;
    this.on.g = g; this.on.gain.gain.cancelScheduledValues(this.ctx.currentTime); this.on.gain.gain.setTargetAtTime(g, this.ctx.currentTime, 0.4);
  }
  /** A call sounds between these two moments: the music makes room for it. */
  stepAside(from: number, until: number, by: number = ASIDE.by): void { const at = Math.max(this.ctx.currentTime, from - ASIDE.lead); this.step.go(volume(-by), at, Math.max(at + 0.5, until - ASIDE.early), this.ctx.currentTime); }
  /** Fade out and stop: evenly to the ear, some 40 dB in this many seconds. wait: it begins so many seconds from now. */
  end(seconds: number, wait = 0): void {
    const { on, ctx } = this, at = ctx.currentTime + wait; if (!on) return;
    this.on = null; this.until = Math.min(this.until, at + seconds);
    for (const { gain, src } of this.all) { gain.gain.cancelScheduledValues(ctx.currentTime); gain.gain.setTargetAtTime(0, at, seconds / 4.6); src.stop(at + seconds); }
  }
}
