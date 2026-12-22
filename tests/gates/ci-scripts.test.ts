// Gate: the merge-gate classifier sorts paths the way CLAUDE.md says.
import { execFileSync } from 'node:child_process';
import { expect, it } from 'vitest';

const gate = (files: string[]) =>
  execFileSync('node', ['scripts/ci/gate.mjs', ...files], { stdio: ['ignore', 'pipe', 'ignore'] }).toString().trim();

it('docs and CI only', () => expect(gate(['docs/sim-spec.md', '.github/workflows/ci.yml'])).toBe('ci-only'));
it('sim change needs Eric', () => expect(gate(['src/sim/battle.ts'])).toBe('needs-eric'));
it('camera and render code needs Eric', () => expect(gate(['src/render/battle-view.ts'])).toBe('needs-eric'));
it('mixed PR needs Eric', () => expect(gate(['docs/x.md', 'assets/banner.png'])).toBe('needs-eric'));
it('campaign rules, screens and saves need Eric', () => {
  for (const f of ['src/campaign/turn.ts', 'src/screens/title.ts', 'src/saves/sync.ts']) expect(gate([f])).toBe('needs-eric');
});
it('unlisted path needs Eric', () => expect(gate(['mystery/file.ts'])).toBe('needs-eric'));
it('unit numbers only: the Lead may approve on the sims', () => expect(gate(['src/data/units.ts', 'docs/units/roster.md'])).toBe('stats'));
it('unit numbers plus a rule change still need Eric', () => expect(gate(['src/data/units.ts', 'src/sim/battle.ts'])).toBe('needs-eric'));
