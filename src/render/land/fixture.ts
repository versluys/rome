// A real field read from the repo's files, for the tests beside it. Not used by the game.
import { readFileSync } from 'node:fs';
import type { BattlefieldsFile } from '../../shared/hexmap';
import { fieldGround, type FieldGround } from '../field/ground';
import { decodeGreyPng } from '../map/png16';
import type { Files } from './site';

const DIR = 'data/hex/battlefields/', png = (n: string) => { const b = readFileSync(DIR + n); return decodeGreyPng(b.buffer.slice(b.byteOffset, b.byteOffset + b.length) as ArrayBuffer); };
export const list = JSON.parse(readFileSync(`${DIR}index.json`, 'utf8')) as BattlefieldsFile;
export const files = (count = { grounds: 0 }): Files => ({ fields: async () => list, ground: async (f, step): Promise<FieldGround> => { count.grounds++; return fieldGround(f, await png(f.height), await png(f.coverMap), step); } });
