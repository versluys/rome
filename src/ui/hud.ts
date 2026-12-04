export interface HudActions {
  onTogglePause(): boolean;
  onRestart(): void;
}

export interface Hud {
  update(stats: { fps: number; soldiers: number; seconds: number; holding: number; units: number }): void;
}

export function createHud(root: HTMLElement, actions: HudActions): Hud {
  const stats = document.createElement("div");
  stats.className = "stats";

  const pause = document.createElement("button");
  pause.textContent = "Pause";
  pause.addEventListener("click", () => {
    pause.textContent = actions.onTogglePause() ? "Play" : "Pause";
  });

  const restart = document.createElement("button");
  restart.textContent = "New battle";
  restart.addEventListener("click", () => {
    pause.textContent = "Pause";
    actions.onRestart();
  });

  root.append(stats, pause, restart);

  return {
    update({ fps, soldiers, seconds, holding, units }) {
      stats.textContent =
        `${fps.toFixed(0)} fps · ${soldiers.toLocaleString()} soldiers · ` +
        `${seconds.toFixed(1)} s · ${holding}/${units} units at contact`;
    },
  };
}
