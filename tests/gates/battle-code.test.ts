// CI runs the balance batch and the matchup matrix only for a PR that changes what this bundles (scripts/ci/battle.mjs).
import { cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, expect, it } from 'vitest';
import { battleCode } from '../../scripts/ci/battle.mjs';

let dir = '', was = '';
beforeAll(async () => {
  dir = mkdtempSync(join(tmpdir(), 'battle-code-'));
  for (const f of ['src/sim', 'src/data', 'src/shared', 'scripts/qa', 'tests/gates']) cpSync(f, join(dir, f), { recursive: true });
  was = await battleCode(dir);
});
afterAll(() => rmSync(dir, { recursive: true, force: true }));
/** Whether the battles would run after this change to a file. */
async function runs(file: string, change: (s: string) => string): Promise<boolean> {
  const path = join(dir, file), old = readFileSync(path, 'utf8'), now = change(old);
  expect(now).not.toBe(old);
  writeFileSync(path, now);
  try { return (await battleCode(dir)) !== was; } finally { writeFileSync(path, old); }
}
it('is the same for the same code in another folder', async () => { expect(await battleCode('.')).toBe(was); });
it('sees a change to a unit, to a rule of battle and to the scripts', async () => {
  expect(await runs('src/data/units.ts', s => s.replace(/\bmen: (\d+)/, (_, n) => `men: ${+n + 1}`))).toBe(true);
  expect(await runs('src/sim/index.ts', s => `${s}\n(globalThis as { x?: number }).x = 1;`)).toBe(true);
  expect(await runs('scripts/qa/matchups.ts', s => `${s}\nconsole.log('more');`)).toBe(true);
});
it('lets a type of the campaign, a comment and a word nobody in a battle uses pass', async () => {
  expect(await runs('src/shared/campaign.ts', s => `${s}\nexport interface Another { readonly x: number }\nexport const ANOTHER = 1;`)).toBe(false);
  expect(await runs('src/sim/index.ts', s => `// A comment.\n${s}`)).toBe(false);
});
