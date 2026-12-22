// The game at /play: title, new game, load, settings, panels. Owner: Interface (issue #251).
// Placeholder from the contract, so the address exists. The Interface agent replaces this file.
import { GAME_NAME, GAME_SUBTITLE } from '../shared/campaign';

export async function startGame(): Promise<void> {
  document.title = GAME_NAME;
  const p = document.createElement('p');
  p.textContent = `${GAME_NAME}: ${GAME_SUBTITLE}. The campaign is being built.`;
  p.style.cssText = 'position:fixed;inset:0;margin:0;display:grid;place-items:center;background:#1c1a17;color:#efe6d2;font:20px Georgia,serif;z-index:1000';
  document.body.append(p);
}
