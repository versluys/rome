// Gate: the merge-gate classifier sorts paths the way CLAUDE.md says.
import { execFileSync } from 'node:child_process';
import { expect, it } from 'vitest';

const gate = (files: string[]) =>
  execFileSync('node', ['scripts/ci/gate.mjs', ...files], { stdio: ['ignore', 'pipe', 'ignore'] }).toString().trim();

it('docs and CI only', () => expect(gate(['docs/sim-spec.md', '.github/workflows/ci.yml'])).toBe('ci-only'));
it('sim change needs Eric', () => expect(gate(['src/sim/battle.ts'])).toBe('needs-eric'));
it('camera and render code needs Eric', () => expect(gate(['src/render/battle-view.ts'])).toBe('needs-eric'));
it('mixed PR needs Eric', () => expect(gate(['docs/x.md', 'assets/banner.png'])).toBe('needs-eric'));
it('unlisted path needs Eric', () => expect(gate(['mystery/file.ts'])).toBe('needs-eric'));
