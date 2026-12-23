// Makes any recording loop without a click. MP3 and M4A files carry a few hundredths of a second of
// silence at each end, which a plain loop would play as a stutter. Cut that off, then fold the end of
// the recording into its start so the last sample runs straight on into the first.
//
// FLAC keeps every sample as it was made, so a FLAC loop joins as its maker left it. It is played
// untouched: cutting or folding it could only spoil a clean join.

/** The format gives back exactly the samples that went in, so a loop needs no repair. */
export function isLossless(file: string): boolean { return /\.flac$/i.test(file); }

const QUIET = 1e-3;
/** scripts/audio/march.py times its steps to FOLD: change both together, or the march stumbles where it repeats. */
/** Most silence to cut from one end, and how much of the end is folded into the start, seconds. */
const MAX_TRIM = 0.12, FOLD = 0.25;

export function loopChannels(chs: readonly Float32Array[], rate: number): Float32Array<ArrayBuffer>[] {
  const n = chs[0]?.length ?? 0, cap = Math.floor(Math.min(MAX_TRIM * rate, n / 4));
  const quiet = (i: number): boolean => chs.every(c => Math.abs(c[i]!) < QUIET);
  let a = 0, b = n;
  while (a < cap && quiet(a)) a++;
  while (n - b < cap && quiet(b - 1)) b--;
  const f = Math.floor(Math.min(FOLD * rate, (b - a) / 3)), len = b - a - f;
  return chs.map(c => {
    const out = new Float32Array(c.subarray(a, a + len));
    for (let i = 0; i < f; i++) { const k = (i / f) * Math.PI / 2; out[i] = c[a + i]! * Math.sin(k) + c[a + len + i]! * Math.cos(k); }
    return out;
  });
}

/** The recording ready to loop. file is its path in the manifest, which tells the format. */
export function loopBuffer(ctx: BaseAudioContext, buf: AudioBuffer, file: string): AudioBuffer {
  if (isLossless(file)) return buf;
  const chs = loopChannels(Array.from({ length: buf.numberOfChannels }, (_, c) => buf.getChannelData(c)), buf.sampleRate);
  if (!chs[0]?.length) return buf;
  const out = ctx.createBuffer(chs.length, chs[0].length, buf.sampleRate);
  chs.forEach((c, i) => out.copyToChannel(c, i));
  return out;
}
