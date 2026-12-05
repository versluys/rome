// Lists files changed between the PR base and HEAD. Owned by the Lead.
import { execSync } from 'node:child_process';
export function changedFiles(base = process.env.BASE_SHA || 'origin/main') {
  return execSync(`git diff --name-only ${base}...HEAD`).toString().split('\n').filter(Boolean);
}
const starts = (f, p) => p === '*' || (p.endsWith('/') ? f.startsWith(p) : f === p);
export const matchAny = (f, list = []) => list.some(p => starts(f, p));
