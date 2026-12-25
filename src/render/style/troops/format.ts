// File format of assets/troops/troop-<figure>.bin: baked soldier meshes (North Star troops, #201), one file
// for each figure since #319, so a battle loads only the men who fight in it.
// uint32 header length, a JSON header, then each mesh's arrays on 4-byte boundaries: positions as
// int16 (1/8192 m), normals as int8, colors as uint8 RGBA (alpha is gloss), three bones and their
// weights as uint8 (#207, see rig.ts), indices as uint16. A figure that is another one in new colors
// (`of` in its header entry, #284) stores only its colors; that other one has a file of its own.
export interface LodMesh { readonly pos: Float32Array; readonly nrm: Float32Array; readonly col: Float32Array; /** Four per vertex: three bone numbers and a spare. */ readonly bone: Uint8Array; /** Their weights, 0 to 255. */ readonly wgt: Uint8Array; readonly idx: Uint16Array }
/** Triangle targets for the near, middle and far level, on foot and mounted. */
export const FOOT_TRIS = [12000, 2400, 560] as const;
export const RIDER_TRIS = [17000, 3800, 960] as const;

const Q = 8192;
interface Entry { readonly v: number; readonly i: number; readonly at: number; readonly of?: string }
const pad = (n: number) => (n + 3) & ~3;
const size = (v: number, i: number) => pad(v * 6) + pad(v * 3) + v * 12 + pad(i * 2);

/** `like` names the figure whose shape a recolored figure shares; both must have the same points in the same order. */
export function encode(all: Readonly<Record<string, readonly LodMesh[]>>, like: Readonly<Record<string, string>> = {}): Uint8Array {
  const head: Record<string, Entry[]> = {}; let at = 0;
  for (const [id, lods] of Object.entries(all)) head[id] = lods.map(m => { const v = m.pos.length / 3, of = like[id], e = { v, i: m.idx.length, at, ...(of ? { of } : {}) }; at += of ? v * 4 : size(v, m.idx.length); return e; });
  let json = JSON.stringify(head); while (json.length % 4) json += ' ';
  const out = new Uint8Array(4 + json.length + at), dv = new DataView(out.buffer), base = 4 + json.length;
  dv.setUint32(0, json.length, true); for (let i = 0; i < json.length; i++) out[4 + i] = json.charCodeAt(i);
  const colors = (m: LodMesh, o: number): void => m.col.forEach((x, i) => { out[o + i] = Math.max(0, Math.min(255, Math.round(x * 255))); });
  for (const [id, lods] of Object.entries(all)) lods.forEach((m, k) => {
    const e = head[id]![k]!; let o = base + e.at;
    if (e.of) { colors(m, o); return; }
    m.pos.forEach((x, i) => dv.setInt16(o + i * 2, Math.max(-32767, Math.min(32767, Math.round(x * Q))), true)); o += pad(e.v * 6);
    m.nrm.forEach((x, i) => dv.setInt8(o + i, Math.max(-127, Math.min(127, Math.round(x * 127))))); o += pad(e.v * 3);
    colors(m, o); o += e.v * 4;
    out.set(m.bone, o); o += e.v * 4; out.set(m.wgt, o); o += e.v * 4;
    m.idx.forEach((x, i) => dv.setUint16(o + i * 2, x, true));
  });
  return out;
}

/** `base` answers with a figure that is decoded already, for one that is only new colors. */
export function decode(buf: ArrayBuffer, base: (id: string) => readonly LodMesh[] | undefined = () => undefined): Record<string, LodMesh[]> {
  const n = new DataView(buf).getUint32(0, true), head = JSON.parse(new TextDecoder().decode(new Uint8Array(buf, 4, n))) as Record<string, Entry[]>, from = 4 + n, out: Record<string, LodMesh[]> = {};
  const scaled = (a: ArrayLike<number>, by: number): Float32Array => { const f = new Float32Array(a.length); for (let i = 0; i < f.length; i++) f[i] = a[i]! / by; return f; };
  const colors = (o: number, v: number): Float32Array => scaled(new Uint8Array(buf, o, v * 4), 255);
  for (const [id, es] of Object.entries(head)) out[id] = es.map((e, k) => {
    let o = from + e.at;
    if (e.of) { const m = (out[e.of] ?? base(e.of))?.[k]; if (!m) throw new Error(`${id} needs ${e.of}, which is not loaded`); return { ...m, col: colors(o, e.v) }; }
    const pos = scaled(new Int16Array(buf, o, e.v * 3), Q); o += pad(e.v * 6);
    const nrm = scaled(new Int8Array(buf, o, e.v * 3), 127); o += pad(e.v * 3);
    const col = colors(o, e.v); o += e.v * 4;
    const bone = new Uint8Array(buf.slice(o, o + e.v * 4)); o += e.v * 4;
    const wgt = new Uint8Array(buf.slice(o, o + e.v * 4)); o += e.v * 4;
    return { pos, nrm, col, bone, wgt, idx: new Uint16Array(buf.slice(o, o + e.i * 2)) };
  });
  return out;
}
