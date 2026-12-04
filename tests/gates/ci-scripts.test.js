// Gate: the merge-gate classifier sorts paths the way CLAUDE.md says.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';

const gate = files => execFileSync('node', ['scripts/ci/gate.mjs', ...files], { stdio: ['ignore', 'pipe', 'ignore'] }).toString().trim();

test('docs and CI only', () => assert.equal(gate(['docs/sim-spec.md', '.github/workflows/ci.yml']), 'ci-only'));
test('sim change needs Eric', () => assert.equal(gate(['src/sim/sim.js']), 'needs-eric'));
test('camera code needs Eric', () => assert.equal(gate(['src/render/battle-view.js']), 'needs-eric'));
test('mixed PR needs Eric', () => assert.equal(gate(['docs/x.md', 'assets/banner.png']), 'needs-eric'));
test('unlisted path needs Eric', () => assert.equal(gate(['mystery/file.js']), 'needs-eric'));
