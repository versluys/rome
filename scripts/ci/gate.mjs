// CI: classify a PR as needs-eric, stats or ci-only from the paths it touches. Owned by the Lead.
// stats: every path that is not ci-only sits under leadStats (unit numbers and costs in src/data/).
// The Lead may approve those on CI's sims with lead-approved (Eric, Dec 20). Prints the class on
// stdout and the reasons on stderr.
import { readFileSync } from 'node:fs';
import { changedFiles, matchAny } from './changed.mjs';

const cfg = JSON.parse(readFileSync('.github/merge-gate.json', 'utf8'));
const files = process.argv.length > 2 ? process.argv.slice(2) : changedFiles();
const needs = files.filter(f => matchAny(f, cfg.needsEric) || !matchAny(f, cfg.ciOnly));
const stats = needs.length > 0 && needs.every(f => matchAny(f, cfg.leadStats));
console.error(!needs.length ? `All ${files.length} changed files are ci-only.`
  : stats ? `Unit numbers only (Lead may approve on the sims):\n  ${needs.join('\n  ')}`
  : `Needs Eric because of:\n  ${needs.join('\n  ')}`);
console.log(!needs.length ? 'ci-only' : stats ? 'stats' : 'needs-eric');
