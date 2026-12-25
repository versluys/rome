// Stand-ins for the browser's sound system, so the engine can be tested without one. The fake counts
// every recording that is started and not yet finished, and its clock moves only when a test says so.

type Any = Record<string, unknown>;
const param = (v = 0) => ({ value: v, cancelScheduledValues() { return this; }, setTargetAtTime(x: number) { this.value = x; return this; }, setValueAtTime(x: number) { this.value = x; return this; }, linearRampToValueAtTime(x: number) { this.value = x; return this; } });
const node = (o: Any = {}): Any => ({ connect: (d: unknown) => d, disconnect() { /* nothing to cut */ }, ...o });

export interface FakeSource { buffer: { duration: number } | null; loop: boolean; onended: (() => void) | null; from: number; until: number; gain: { gain: { value: number } } | null }

export class FakeContext {
  state = 'suspended'; currentTime = 0; destination = node();
  /** Started and not finished. */
  readonly live = new Set<FakeSource>();
  started = 0; most = 0;
  /** Seconds each decoded recording lasts; 'size' gives each file a tenth of a second for every byte; null makes decoding fail. */
  constructor(private readonly seconds: number | 'size' | null = 1.2) {}
  /** Recordings whose time has come: one that starts later does not sound yet. */
  private count() { let n = 0; for (const s of this.live) if (s.from <= this.currentTime && s.until > this.currentTime) n++; this.most = Math.max(this.most, n); }
  resume() { this.state = 'running'; return Promise.resolve(); }
  suspend() { this.state = 'suspended'; return Promise.resolve(); }
  createGain() { return node({ gain: param(1) }); }
  createStereoPanner() { return node({ pan: param() }); }
  createDynamicsCompressor() { return node({ threshold: param(), knee: param(), ratio: param(), attack: param(), release: param() }); }
  createBuffer(channels: number, length: number, rate: number) { return { numberOfChannels: channels, length, sampleRate: rate, duration: length / rate, getChannelData: () => new Float32Array(length).fill(0.1), copyToChannel() { /* not listened to */ } }; }
  decodeAudioData(raw?: ArrayBuffer) { return this.seconds === null ? Promise.reject(new Error('unknown format')) : Promise.resolve(this.createBuffer(1, Math.round((this.seconds === 'size' ? (raw?.byteLength ?? 1) / 10 : this.seconds) * 1000), 1000)); }
  createBufferSource() {
    const src: FakeSource & Any = { buffer: null, loop: false, onended: null, from: 0, until: Infinity, gain: null, playbackRate: param(1),
      connect: (d: unknown) => { src.gain = d as FakeSource['gain']; return d; }, disconnect() { /* nothing to cut */ },
      start: (at = 0) => { src.from = Math.max(at, this.currentTime); src.until = src.loop ? Infinity : src.from + (src.buffer?.duration ?? 0); this.live.add(src); this.started++; this.count(); },
      stop: (at = 0) => { src.until = Math.min(src.until, Math.max(at, this.currentTime)); } };
    return src;
  }
  /** Let time pass and end what has finished. */
  pass(dt: number) { if (this.state !== 'running') return; this.currentTime += dt; for (const s of this.live) if (s.until <= this.currentTime) { this.live.delete(s); s.onended?.(); } this.count(); }
  /** Recordings a player could hear now. */
  audible() { return [...this.live].filter(s => (s.gain?.gain.value ?? 1) > 0).length; }
}

/** Wait for the promises behind a load. */
export const settle = () => new Promise(r => setTimeout(r, 5));

/** The state, with every write anywhere inside it an error. Reading works as normal. */
export function readOnly<T extends object>(o: T): T {
  const seen = new WeakMap<object, object>();
  const no = (what: string) => (_: object, k: PropertyKey): never => { throw new Error(`sound tried to ${what} ${String(k)} in the battle state`); };
  const wrap = (v: unknown): unknown => {
    if (!v || typeof v !== 'object') return v;
    let p = seen.get(v);
    if (!p) {
      p = new Proxy(v, { get: (t, k) => wrap(Reflect.get(t, k, t)), set: no('set'), deleteProperty: no('delete'), defineProperty: no('define') });
      seen.set(v, p);
    }
    return p;
  };
  return wrap(o) as T;
}
