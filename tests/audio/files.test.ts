// The files the manifest names must reach the browser. A sound that does not is silent in the game with
// nothing on screen to say so, so these tests are where it shows.
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { createServer } from 'vite';
import { expect, it } from 'vitest';
import * as real from '../../src/audio/manifest';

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
