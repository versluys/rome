// Measures what each piece of real ground does to a battle, for SETTLE_GROUND in src/campaign/rules.ts (Eric, Dec 25). One command:
//   npx tsx tests/campaign/settling/ground.ts <folder> [each] [workers] [write]
// The same armies, near even by the rule that settles battles, fight on the open field and on every square a campaign battle can be
// fought on: `each` battles in the open and `each` against a stand. Battles that are in the folder are not fought again. Then it works
// out how much stronger each ground makes the defenders, and prints how the rule does with and without that. With `write` at the end
// it puts the numbers into rules.ts. After a change to the units, the battle rules or the fields use an empty folder.
import { spawn } from 'node:child_process';
import { appendFileSync, mkdirSync, readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { chances } from '../../../src/campaign/settle';
import { siteKey } from '../../../src/campaign/fields';
import { decodeGreyPng } from '../../../src/render/map/png16';
import type { Ground } from '../../../src/shared/battle';
import type { BattlefieldsFile, BattleSquare } from '../../../src/shared/hexmap';
import { cutGround, SIM } from '../../../src/sim';
import { cases, fight, type Case, type Fought } from './battles';

export const FLAT = 'open field';
export type OnGround = Fought & { readonly site: string };
const DIR = join(import.meta.dirname, '../../../data/hex/battlefields'), HOWS = ['open', 'stand'] as const;
export const file = JSON.parse(readFileSync(join(DIR, 'index.json'), 'utf8')) as BattlefieldsFile;
/** Every square a campaign battle can be fought on, once. */
export const squares: ReadonlyMap<string, BattleSquare> = new Map([...file.fields.map((f): BattleSquare => ({ field: f.id, box: f.box })), ...Object.values(file.averages ?? {}).flat()].map(q => [siteKey(q), q]));

const picture = (name: string) => { const b = readFileSync(join(DIR, name)); return decodeGreyPng(b.buffer.slice(b.byteOffset, b.byteOffset + b.length) as ArrayBuffer); };
export async function groundOf(q: BattleSquare): Promise<Ground> {
  const f = file.fields.find(x => x.id === q.field)!, [h, c] = await Promise.all([picture(f.height), picture(f.coverMap)]);
  return cutGround({ id: f.id, n: h.width, cellM: f.cellM, heightStepM: f.heightStepM, height: h.data, cover: Uint8Array.from(c.data, v => Math.round(v / file.meta.codeStep)), ...(f.fords && { fords: f.fords }) }, q.box, SIM.HALF);
}

/** The first `each` battles of a kind that either side could win on the open field. */
export const even = (how: Case['how'], each: number): Case[] => cases('drawn', each * 40).filter(c => { const { chance } = chances(c.a.map(u => ({ ...u, id: 0, name: '' })), c.d.map(u => ({ ...u, id: 0, name: '' })), how); return c.how === how && chance > 2000 && chance < 8000; }).slice(0, each);
export const read = (folder: string): OnGround[] => readdirSync(folder).filter(f => f.endsWith('.jsonl')).flatMap(f => readFileSync(join(folder, f), 'utf8').split('\n').filter(Boolean).map(x => JSON.parse(x) as OnGround));

if (process.argv[1] === import.meta.filename) {
  const write = process.argv.at(-1) === 'write', [folder, ...n] = process.argv.slice(2, write ? -1 : undefined), [each = 2, workers = 4] = n.map(Number), part = process.env.GROUND_PART;
  if (!folder) throw new Error('Say in which folder the battles go.');
  mkdirSync(folder, { recursive: true });
  if (part !== undefined) {
    const done = new Set(read(folder).map(b => `${b.site} ${b.id}`)), lists = HOWS.map(h => even(h, each)), jobs: { site: string; c: Case }[] = [];
    for (let i = 0; i < each; i++) for (const l of lists) for (const site of [FLAT, ...squares.keys()]) if (l[i]) jobs.push({ site, c: l[i]! });
    const cut = new Map<string, Ground>();
    for (const [i, { site, c }] of jobs.entries()) {
      if (i % workers !== +part || done.has(`${site} ${c.id}`)) continue;
      if (site !== FLAT && !cut.has(site)) cut.set(site, await groundOf(squares.get(site)!));
      appendFileSync(join(folder, `part-${part}.jsonl`), `${JSON.stringify({ ...fight(c, cut.get(site)), site })}\n`);
    }
  } else {
    await Promise.all(Array.from({ length: workers }, (_, i) => new Promise<void>((ok, no) => spawn(process.execPath, ['--import', 'tsx', import.meta.filename, folder, String(each), String(workers)], { stdio: 'inherit', env: { ...process.env, GROUND_PART: String(i) } }).on('exit', c => (c ? no(new Error(`part ${i} stopped`)) : ok())))));
    // Not awaited: the other file needs this one to be done loading.
    void import('./ground-fit').then(m => m.report(read(folder), write));
  }
}
