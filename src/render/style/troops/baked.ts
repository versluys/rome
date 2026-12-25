// The baked figures read from disk, for the tests. The game loads them with load.ts.
import { readFileSync } from 'node:fs';
import { decode, type LodMesh } from './format';
import { FIGURES } from './roster';

const file = (path: string): ArrayBuffer => { const f = readFileSync(path); return f.buffer.slice(f.byteOffset, f.byteOffset + f.byteLength) as ArrayBuffer; };
/** Every figure. The roster has the owner of a shape before those who share it. */
export function readBaked(): Record<string, LodMesh[]> {
  const out: Record<string, LodMesh[]> = {};
  for (const id of FIGURES) out[id] = decode(file(`assets/troops/troop-${id}.bin`), k => out[k])[id]!;
  return out;
}
/** Stands in for the browser's fetch: the same address on disk. Counts what was asked for. */
export function diskFetch(): { fetch(url: string): Promise<Pick<Response, 'ok' | 'arrayBuffer'>>; readonly asked: string[] } {
  const asked: string[] = [];
  return { asked, fetch: async url => { asked.push(url.replace(/^.*troop-|\.bin.*$/g, '')); const f = file(`.${url}`); return { ok: true, arrayBuffer: async () => f }; } };
}
