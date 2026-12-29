// The files the manifest names must reach the browser. A sound that does not is silent in the game with
// nothing on screen to say so, so these tests are where it shows.
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { createServer } from 'vite';
import { expect, it } from 'vitest';
import { ANSWER, CRIES, CRY_CUES, VOICES, WAR_CRY } from '../../src/audio/battle-cues';
import * as real from '../../src/audio/manifest';
import { lasts } from '../../src/audio/voices';

const ROOT = join(__dirname, '../..'), MANIFEST = join(ROOT, 'assets/audio/manifest.json');

it('every extension the manifest may use resolves, and raw formats do not', async () => {
  // a small copy of the project with one stand-in file per format, read by Vite itself
  const dir = mkdtempSync(join(tmpdir(), 'rome-audio-'));
  const put = (path: string, text: string) => { mkdirSync(dirname(join(dir, path)), { recursive: true }); writeFileSync(join(dir, path), text); };
  mkdirSync(join(dir, 'src/audio'), { recursive: true }); copyFileSync(join(ROOT, 'src/audio/manifest.ts'), join(dir, 'src/audio/manifest.ts'));
  for (const x of [...real.EXTENSIONS, 'wav']) put(`assets/audio/cues/test.${x}`, 'stand-in');
  const vite = await createServer({ root: dir, configFile: false, logLevel: 'silent', server: { middlewareMode: true, watch: null, ws: false }, optimizeDeps: { noDiscovery: true } });
  try {
    const m = await vite.ssrLoadModule('/src/audio/manifest.ts') as typeof real;
    expect(m.EXTENSIONS).toContain('flac');
    for (const x of m.EXTENSIONS) expect(m.urlOf(`cues/test.${x}`), x).toContain(`test.${x}`);
    expect(m.urlOf('cues/test.wav')).toBeUndefined();
  } finally { await vite.close(); rmSync(dir, { recursive: true, force: true }); }
});

it.skipIf(!existsSync(MANIFEST))('every file named in assets/audio/manifest.json is in the build', () => {
  const raw = JSON.parse(readFileSync(MANIFEST, 'utf8')) as { listen?: { versions: { file: string }[] }[]; cues?: Record<string, string[]> };
  const named = [...(raw.listen ?? []).flatMap(g => g.versions.map(v => v.file)), ...Object.values(raw.cues ?? {}).flat()];
  expect(named.filter(f => !real.urlOf(f))).toEqual([]);
  // and the reader keeps every entry: one it drops would be silent too
  const m = real.parseManifest(raw);
  expect([...m.listen.flatMap(g => g.versions.map(v => v.file)), ...Object.values(m.cues).flat()]).toEqual(named);
});

/** Seconds of an mp3 with one bit rate throughout, which is how ffmpeg writes ours: its size over that rate. Up to 0.1 s of that is the silence an mp3 is padded with. */
function seconds(file: string): number {
  const b = readFileSync(join(ROOT, 'assets/audio', file)); let i = b.toString('latin1', 0, 3) === 'ID3' ? 10 + ((b[6]! << 21) | (b[7]! << 14) | (b[8]! << 7) | b[9]!) : 0;
  while (!(b[i] === 0xff && (b[i + 1]! & 0xe0) === 0xe0)) i++;
  const v1 = (b[i + 1]! & 0x18) === 0x18, rate = (v1 ? [0, 32, 40, 48, 56, 64, 80, 96, 112, 128, 160, 192, 224, 256, 320] : [0, 8, 16, 24, 32, 40, 48, 56, 64, 80, 96, 112, 128, 144, 160])[b[i + 2]! >> 4]!;
  return (b.length - i) * 8 / (rate * 1000);
}

it.skipIf(!existsSync(MANIFEST))('the officer: every cue has its own files, and the code knows how long they last', () => {
  const { cues } = JSON.parse(readFileSync(MANIFEST, 'utf8')) as { cues: Record<string, string[]> };
  for (const cue of VOICES) {
    const files = cues[cue] ?? []; expect(files.length, cue).toBeGreaterThan(0);
    const longest = Math.max(...files.map(seconds));
    // Too short, and the ranks or the next line come in while he speaks. Too long, and the ranks answer late.
    expect(lasts(cue), cue).toBeGreaterThanOrEqual(longest - 0.1); expect(lasts(cue), cue).toBeLessThan(longest + 0.6);
  }
  // A cry is one recording in the tongue of one army. A cue that also held another army's would send him into battle in the wrong one.
  for (const cue of CRY_CUES) expect(cues[cue], cue).toEqual([`cues/${cue.replace(/\./g, '-')}.mp3`]);
  for (const [army, all] of Object.entries(CRIES)) for (const { call, answer } of all) for (const c of [call, answer]) expect(c === WAR_CRY || c === ANSWER ? 'aquilar' : c.split('.')[2]!.split('-')[0], c).toBe(army);
});
