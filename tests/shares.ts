// Shares the test files out over GitHub's machines so that all finish at about the same time. vitest's own way
// goes by the names of the files, and one machine took ten minutes while another took one and a half.
// Only who runs what is decided here: every file goes to exactly one machine.
import { relative } from 'node:path';
import { BaseSequencer, type TestSpecification } from 'vitest/node';

/** Seconds a file took on GitHub on Dec 26, 2026, for those over ten. A file that is not listed counts as REST. These need no care: a wrong number makes one machine finish later, nothing else. */
const SECONDS: Readonly<Record<string, number>> = {
  'tests/sim/ground.test.ts': 222,
  'tests/sim/water.test.ts': 172,
  'src/render/style/hero/hero.test.ts': 131,
  'tests/sim/pass.test.ts': 127,
  'tests/sim/next-wave.test.ts': 124,
  'tests/sim/walls.test.ts': 104,
  'tests/sim/kit.test.ts': 90,
  'tests/audio/effects.test.ts': 82,
  'tests/sim/worn-units.test.ts': 63,
  'tests/screens/house.test.ts': 60,
  'tests/campaign/kits.test.ts': 58,
  'tests/gates/determinism.test.ts': 57,
  'src/render/campaign/fog.test.ts': 55,
  'tests/audio/battle-sound.test.ts': 54,
  'tests/sim/phalanx.test.ts': 54,
  'tests/gates/campaign.test.ts': 50,
  'tests/screens/trade.test.ts': 49,
  'tests/screens/arsenal.test.ts': 48,
  'tests/campaign/elites.test.ts': 47,
  'tests/sim/cavalry.test.ts': 47,
  'tests/campaign/wars.test.ts': 45,
  'tests/campaign/fog.test.ts': 43,
  'tests/sim/elites.test.ts': 43,
  'tests/sim/horse-archers.test.ts': 42,
  'src/render/on-screen.test.ts': 39,
  'tests/sim/formed-melee.test.ts': 34,
  'tests/campaign/ships.test.ts': 31,
  'tests/naval/battle.test.ts': 31,
  'tests/campaign/places.test.ts': 30,
  'tests/sim/placement.test.ts': 29,
  'tests/sim/mounted-combat.test.ts': 28,
  'tests/campaign/chain.test.ts': 25,
  'tests/campaign/growth.test.ts': 24,
  'tests/campaign/tin.test.ts': 24,
  'tests/sim/charge-surge.test.ts': 24,
  'tests/campaign/aims.test.ts': 23,
  'tests/gates/smoke.test.ts': 23,
  'src/render/campaign/fight.test.ts': 17,
  'tests/gates/perf.test.ts': 17,
  'tests/saves/store.test.ts': 17,
  'tests/campaign/battle.test.ts': 16,
  'tests/campaign/buildings.test.ts': 16,
  'tests/sim/wide-field.test.ts': 16,
  'tests/campaign/stewards.test.ts': 15,
  'tests/sim/stand.test.ts': 15,
  'src/render/camera/viewpoint.test.ts': 13,
  'tests/campaign/economy.test.ts': 13,
  'tests/sim/succession.test.ts': 11,
  'tests/sim/morale.test.ts': 10,
  'tests/worker/access.test.ts': 10,
};
const REST = 3;
export interface File { readonly path: string; readonly alone: boolean }
const seconds = (f: File): number => SECONDS[f.path] ?? REST;
/** What a file costs its machine: one that runs alone holds up both workers. */
const cost = (f: File): number => seconds(f) * (f.alone ? 1 : 0.5);
const heavyFirst = (a: File, b: File): number => cost(b) - cost(a) || (a.path < b.path ? -1 : a.path > b.path ? 1 : 0);

/** The files for each of `count` machines: the longest first, each to the machine with the least to do. */
export function shares<T extends File>(files: readonly T[], count: number): T[][] {
  const out = Array.from({ length: count }, () => ({ load: 0, files: [] as T[] }));
  for (const f of [...files].sort(heavyFirst)) { const to = out.reduce((a, b) => (b.load < a.load ? b : a)); to.files.push(f); to.load += cost(f); }
  return out.map((m) => m.files);
}

export default class Shares extends BaseSequencer {
  private files(specs: TestSpecification[]): (File & { spec: TestSpecification })[] {
    return specs.map((spec) => ({ spec, path: relative(this.ctx.config.root, spec.moduleId).replaceAll('\\', '/'), alone: spec.project.name === 'timed' }));
  }
  override async shard(specs: TestSpecification[]): Promise<TestSpecification[]> {
    const { index, count } = this.ctx.config.shard!;
    return shares(this.files(specs), count)[index - 1]!.map((f) => f.spec);
  }
  /** The longest first, so that no worker starts one when the other has nothing left. */
  override async sort(specs: TestSpecification[]): Promise<TestSpecification[]> { return this.files(specs).sort(heavyFirst).map((f) => f.spec); }
}
