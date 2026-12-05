// CI: classify a PR as needs-eric or ci-only from the paths it touches. Owned by the Lead.
// Prints the class on stdout and the reasons on stderr.
import { readFileSync } from 'node:fs';
import { changedFiles, matchAny } from './changed.mjs';

const cfg = JSON.parse(readFileSync('.github/merge-gate.json', 'utf8'));
const files = process.argv.length > 2 ? process.argv.slice(2) : changedFiles();
const needs = files.filter(f => matchAny(f, cfg.needsEric) || !matchAny(f, cfg.ciOnly));
console.error(needs.length ? `Needs Eric because of:\n  ${needs.join('\n  ')}` : `All ${files.length} changed files are ci-only.`);
console.log(needs.length ? 'needs-eric' : 'ci-only');
