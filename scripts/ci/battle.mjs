// Says whether a PR can change a battle, so that the balance batch and the matchup matrix run only then (Eric, Dec 27:
// "We don't need the battle matrix on campaign UI or docs PR's"). It bundles all the code the two scripts run, once
// as main has it and once with the PR, and compares. The same code and the same seeds give the same battles. Types,
// comments and code that no battle uses are not in the bundle, so they do not count. Owned by the Lead.
// node scripts/ci/battle.mjs <folder with main> <folder with the PR>: prints true or false.
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { build } from 'esbuild';

export async function battleCode(dir) {
  const made = await build({ absWorkingDir: resolve(dir), entryPoints: ['scripts/qa/balance.ts', 'scripts/qa/matchups.ts'], outdir: 'out', bundle: true, write: false, minify: true, format: 'esm', platform: 'node', packages: 'external', logLevel: 'silent' });
  return made.outputFiles.map((f) => f.text).join('\n');
}
if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [was, now] = await Promise.all(process.argv.slice(2, 4).map(battleCode));
  console.log(was !== now);
}
