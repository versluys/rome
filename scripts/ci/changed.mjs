// Lists files changed by the PR itself. Owned by the Lead.
// Diffs against the PR's head commit (HEAD_SHA), not HEAD: on pull_request events HEAD is
// GitHub's test merge commit, which also contains any main commits newer than the recorded
// base.sha (base.sha goes stale when main moves). Diffing base...HEAD then blamed PR #16 for
// CLAUDE.md changes that came from PR #10. The three-dot diff base...head starts from the
// merge base, so it lists only the PR's own files however stale base.sha is.
import { execSync } from 'node:child_process';
export function changedFiles(base = process.env.BASE_SHA || 'origin/main', head = process.env.HEAD_SHA || 'HEAD') {
  return execSync(`git diff --name-only ${base}...${head}`).toString().split('\n').filter(Boolean);
}
const starts = (f, p) => p === '*' || (p.endsWith('/') ? f.startsWith(p) : f === p);
export const matchAny = (f, list = []) => list.some(p => starts(f, p));
