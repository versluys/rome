// How the test files are shared out over GitHub's machines: every file once, whatever the number of machines.
import { readdirSync } from 'node:fs';
import { expect, it } from 'vitest';
import { shares, type File } from './shares';

const files: File[] = ['tests', 'src'].flatMap((dir) => readdirSync(dir, { recursive: true, encoding: 'utf8' }).filter((f) => f.endsWith('.test.ts')).map((f, i) => ({ path: `${dir}/${f}`, alone: i % 11 === 0 })));
it.each([1, 2, 6, 7, 400])('every file goes to exactly one of %i machines, and no order of the files changes that', (n) => {
  const out = shares(files, n); expect(out).toHaveLength(n);
  expect(out.flat().map((f) => f.path).sort()).toEqual(files.map((f) => f.path).sort());
  expect(shares([...files].reverse(), n)).toEqual(out);
});
