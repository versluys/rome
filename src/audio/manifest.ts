// The list of sounds: assets/audio/manifest.json, written by the Sound Designer (format in issue #240).
//
// How the files reach the browser: Vite finds every MP3, M4A and FLAC under assets/audio/ at build
// time, copies it into the build and gives us its address. `urlOf` turns a path from the manifest
// ("cues/clash-near-1.mp3") into that address. With no assets/audio/ folder the list is simply empty.
// Other formats are left out on purpose: raw recordings kept beside the finished files must not ship.
// Vite needs the pattern below written out, so EXTENSIONS repeats it; tests/audio checks they agree.
export const EXTENSIONS = ['mp3', 'm4a', 'flac'] as const;
const FILES = import.meta.glob('../../assets/audio/**/*.{mp3,m4a,flac}', { query: '?url', import: 'default', eager: true }) as Record<string, string>;
const MANIFEST = import.meta.glob('../../assets/audio/manifest.json', { query: '?url', import: 'default', eager: true }) as Record<string, string>;
const ROOT = '../../assets/audio/';

export interface Version { readonly id: string; readonly label: string; readonly how: string; readonly file: string; readonly loop: boolean }
export interface Group { readonly id: string; readonly title: string; readonly about: string; readonly versions: readonly Version[] }
export interface Manifest { readonly listen: readonly Group[]; readonly cues: Readonly<Record<string, readonly string[]>> }

export const EMPTY: Manifest = { listen: [], cues: {} };

/** Address of a file named in the manifest, or undefined if it is not in the build. */
export function urlOf(path: string, files: Record<string, string> = FILES): string | undefined { return files[ROOT + path]; }

const obj = (v: unknown): Record<string, unknown> => (v && typeof v === 'object' ? v as Record<string, unknown> : {});
const list = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);
const str = (v: unknown): string => (typeof v === 'string' ? v : '');

/** Read a manifest and drop whatever is not usable, so one bad entry never loses the rest. */
export function parseManifest(raw: unknown): Manifest {
  const m = obj(raw), cues: Record<string, string[]> = {};
  if (m.version !== 1) return EMPTY;
  for (const [cue, files] of Object.entries(obj(m.cues))) {
    const ok = list(files).map(str).filter(Boolean);
    if (ok.length) cues[cue] = ok;
  }
  const listen = list(m.listen).map(obj).map((g): Group => ({
    id: str(g.id), title: str(g.title) || str(g.id), about: str(g.about),
    versions: list(g.versions).map(obj).map((v): Version => ({ id: str(v.id), label: str(v.label) || str(v.id).toUpperCase(), how: str(v.how), file: str(v.file), loop: v.loop === true })).filter(v => v.id && v.file),
  })).filter(g => g.id && g.versions.length);
  return { listen, cues };
}

/** Load the manifest. Missing or broken means no sounds, never an error. */
export async function loadManifest(): Promise<Manifest> {
  const url = Object.values(MANIFEST)[0];
  if (!url) return EMPTY;
  try { return parseManifest(await (await fetch(url)).json()); } catch (e) { console.warn('[sound] the sound list could not be read', e); return EMPTY; }
}
