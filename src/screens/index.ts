// The game at the root: title, new game, load, settings, players, and the menu over the campaign map.
// Owner: Interface (issue #251). src/main.ts calls startGame().
//   app.ts      the way between the screens      play.ts    the open campaign and its saves
//   seams.ts    where Server and Render plug in  access.ts  who is offered what
//   words.ts    what the screens say             look.ts    colors, from docs/screens/design-guide.md
import { h } from '../ui/aar/dom';
import { App, brokenNodes } from './app';
import { dress } from './look';
import { findStore } from './seams';
import './screens.css';
import '../ui/fire.css';
import './firelight.css';
import './arsenal.css';

export async function startGame(): Promise<void> {
  // The battle's buttons are in index.html, behind this page. Until Render moves them (#253) they must not
  // take the keyboard or be read aloud.
  for (const el of document.body.children) if (el instanceof HTMLElement) el.inert = true;
  const root = h('div', { class: 'sierra' });
  dress(root);
  // Safari on the iPhone shows a pressed button only on a page that listens for touches.
  root.addEventListener('touchstart', () => undefined, { passive: true });
  document.body.append(root);
  try {
    await new App(root, await findStore()).title();
  } catch (e) {
    root.replaceChildren(h('div', { class: 'sheet' }, ...brokenNodes(e)));
  }
}
