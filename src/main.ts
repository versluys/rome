import { Engine } from "@babylonjs/core/Engines/engine";
import { SIM_DT } from "./shared/battle";
import { createBattle, type Battle } from "./sim";
import { createBattleScene } from "./render/scene";
import { SoldierRenderer } from "./render/soldiers";
import { createHud } from "./ui/hud";

const MAX_STEPS_PER_FRAME = 5; // after a stall, catch up a little instead of freezing the tab

const canvas = document.getElementById("view") as HTMLCanvasElement;
const engine = new Engine(canvas, true, { stencil: false, preserveDrawingBuffer: false }, false);
// Retina phones report devicePixelRatio 3. Rendering at 2x keeps edges crisp at a third less pixel work.
engine.setHardwareScalingLevel(1 / Math.min(window.devicePixelRatio || 1, 2));

const { scene } = createBattleScene(engine, canvas);

const params = new URLSearchParams(location.search);
let seed = Number(params.get("seed")) || 1;
let battle: Battle = createBattle({ seed });
let soldiers = new SoldierRenderer(scene, battle);
let paused = false;
let accumulator = 0;
let elapsed = 0;

const hud = createHud(document.getElementById("hud")!, {
  onTogglePause() {
    paused = !paused;
    return paused;
  },
  onRestart() {
    seed += 1;
    history.replaceState(null, "", `?seed=${seed}`);
    soldiers.dispose();
    battle = createBattle({ seed });
    soldiers = new SoldierRenderer(scene, battle);
    paused = false;
    accumulator = 0;
  },
});

let hudTimer = 0;
engine.runRenderLoop(() => {
  const dt = Math.min(engine.getDeltaTime() / 1000, 0.25);
  elapsed += dt;

  if (!paused) {
    accumulator += dt;
    let steps = 0;
    while (accumulator >= SIM_DT && steps < MAX_STEPS_PER_FRAME) {
      soldiers.capturePrevious(battle);
      battle.step();
      accumulator -= SIM_DT;
      steps++;
    }
    if (steps === MAX_STEPS_PER_FRAME) accumulator = 0;
  }

  soldiers.update(battle, paused ? 1 : accumulator / SIM_DT, elapsed);
  scene.render();

  hudTimer += dt;
  if (hudTimer > 0.25) {
    hudTimer = 0;
    hud.update({
      fps: engine.getFps(),
      soldiers: battle.soldiers.count,
      seconds: battle.tick * SIM_DT,
      holding: battle.units.filter((u) => u.status === "holding").length,
      units: battle.units.length,
    });
  }
});

window.addEventListener("resize", () => engine.resize());

// Dev-only handle for screenshots and debugging in the console.
if (import.meta.env.DEV) Object.assign(window, { __rome: { scene, get battle() { return battle; } } });
