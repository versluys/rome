// The battlefield files the pipeline writes (data/hex/battlefields/): the list, and the two pictures of a field.
// Only their addresses are in the bundle, also of the small ones (no-inline). The list is fetched once. A field's pictures are fetched when they are
// asked for: when a battle there opens, or in the viewer.
import type { BattlefieldRecord, BattlefieldsFile } from '../../shared/hexmap';
import { decodeGreyPng } from '../map/png16';
import { fieldGround, type FieldGround } from './ground';

const urls = import.meta.glob('../../../data/hex/battlefields/*.{png,json}', { query: '?url&no-inline', import: 'default', eager: true }) as Record<string, string>;
const fetched = async (name: string): Promise<Response> => {
  const k = Object.keys(urls).find(u => u.endsWith(`/${name}`));
  if (!k) throw new Error(`field: no file ${name}`);
  const r = await fetch(urls[k]!);
  if (!r.ok) throw new Error(`field: ${name} returned ${r.status}`);
  return r;
};

let list: Promise<BattlefieldsFile> | null = null;
/** The list of fields. One that failed is asked for again the next time. */
export function loadFields(): Promise<BattlefieldsFile> {
  return list ??= fetched('index.json').then(r => r.json() as Promise<BattlefieldsFile>).then(f => {
    if (f.meta?.format !== 'rome-battlefields/1') throw new Error('field: unknown format');
    return f;
  }).catch((e: unknown) => { list = null; throw e; });
}
/** Heights and cover of one field. */
export async function loadFieldGround(f: BattlefieldRecord, codeStep: number): Promise<FieldGround> {
  const [h, c] = await Promise.all([f.height, f.coverMap].map(async n => decodeGreyPng(await (await fetched(n)).arrayBuffer())));
  return fieldGround(f, h!, c!, codeStep);
}
