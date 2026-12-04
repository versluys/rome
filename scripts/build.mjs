// Builds the static site into dist/: bundles src/main.js and copies the UI shell.
import { build } from 'esbuild';
import { mkdirSync, copyFileSync, writeFileSync } from 'node:fs';
import { execSync } from 'node:child_process';

mkdirSync('dist', { recursive: true });

await build({
  entryPoints: ['src/main.js'],
  bundle: true,
  format: 'esm',
  minify: true,
  sourcemap: false,
  target: ['es2020', 'safari15'],
  outfile: 'dist/app.js',
  logLevel: 'info',
});

copyFileSync('src/ui/index.html', 'dist/index.html');

let commit = 'local';
try { commit = execSync('git rev-parse --short HEAD').toString().trim(); } catch {}
writeFileSync('dist/version.json', JSON.stringify({ commit, built: new Date().toISOString() }) + '\n');
