import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import type { StampedOrder } from "../../src/shared/battle";
import { SIM_HZ } from "../../src/shared/battle";
import { createBattle, replay } from "../../src/sim";

const ORDERS: StampedOrder[] = [
  { tick: 40, order: { kind: "halt", unitId: 3 } },
  { tick: 120, order: { kind: "move", unitId: 0, x: -150, z: 0 } },
  { tick: 200, order: { kind: "move", unitId: 12, x: 40, z: 30 } },
];
const TICKS = 120 * SIM_HZ; // two minutes of battle

describe("determinism gate", () => {
  it("same seed and same orders produce the same final state hash", () => {
    const a = replay({ seed: 42 }, ORDERS, TICKS);
    const b = replay({ seed: 42 }, ORDERS, TICKS);
    expect(a.hash()).toBe(b.hash());
  });

  it("a different seed produces a different battle", () => {
    const a = replay({ seed: 42 }, ORDERS, TICKS);
    const b = replay({ seed: 43 }, ORDERS, TICKS);
    expect(a.hash()).not.toBe(b.hash());
  });

  it("a live battle and its replayed order log end identically", () => {
    const live = createBattle({ seed: 7 });
    for (let t = 0; t < TICKS; t++) {
      if (t === 60) live.issue({ kind: "move", unitId: 9, x: 10, z: -20 });
      if (t === 300) live.issue({ kind: "halt", unitId: 2 });
      live.step();
    }
    const replayed = replay({ seed: 7 }, live.orderLog, TICKS);
    expect(replayed.hash()).toBe(live.hash());
  });

  it("sim source avoids nondeterministic calls", () => {
    const dir = join(__dirname, "../../src/sim");
    const banned = /Math\.random|Date\.now|performance\.now|Math\.(sin|cos|tan|atan2?|exp|log|pow)\b/;
    for (const file of readdirSync(dir)) {
      const src = readFileSync(join(dir, file), "utf8");
      expect(banned.test(src), `${file} uses a banned call`).toBe(false);
    }
  });
});

describe("walking skeleton behavior", () => {
  it("armies advance and halt at contact without passing through each other", () => {
    const battle = createBattle({ seed: 1 });
    for (let t = 0; t < TICKS; t++) battle.step();
    for (const unit of battle.units) expect(unit.status).toBe("holding");
    // Units meet at different points along the line because their march speeds vary,
    // so check each unit against the enemy unit directly opposite it.
    for (const unit of battle.units.filter((u) => u.side === 0)) {
      const opposite = battle.units.find((e) => e.side === 1 && Math.abs(e.x - unit.x) < 1)!;
      const gap = opposite.z - unit.z;
      expect(gap).toBeGreaterThanOrEqual(1);
      expect(gap).toBeLessThan(3);
    }
  });
});
