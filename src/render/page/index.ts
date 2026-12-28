// The battle's page furniture: every button and panel the battle view uses (#253). It used to be in
// index.html, where it loaded behind the map and the campaign too. It goes on the page when a battle
// opens and comes off when it closes, with every listener the battle put on the window.
//   battle.html  the elements       battle.css  their styles
// Loaded as text, so what the browser reads is what is written here.
import { dressWide } from '../hud/desk/wide';
import css from './battle.css?raw';
import html from './battle.html?raw';

export interface BattlePage {
  /** Holds everything the battle puts on the page. */ readonly root: HTMLElement;
  /** Ends when the page is taken away. Give it to every listener on the window or the document. */ readonly gone: AbortSignal;
}

let page: BattlePage | null = null, end = new AbortController();

/** Put the battle's elements on the page, starting with the "Mustering" cover. Does nothing when they are there. */
export function mountBattlePage(): BattlePage {
  if (page) return page;
  const root = document.createElement('div'), style = document.createElement('style');
  end = new AbortController();
  root.id = 'battle';
  root.innerHTML = html;
  style.textContent = css;
  dressWide(root, end.signal);
  root.prepend(style);
  document.body.append(root);
  return page = { root, gone: end.signal };
}

export function closeBattlePage(): void {
  if (!page) return;
  const p = page;
  page = null;
  end.abort();
  p.root.remove();
  document.body.classList.remove('desk', 'wide', 'fpv', 'replaying', 'placing');
}

/** The open battle page. */
export function battlePage(): BattlePage {
  if (!page) throw new Error('no battle page is open');
  return page;
}
/** For listeners on the window or the document: they stop when the battle closes. */
export const whileOpen = (o: AddEventListenerOptions = {}): AddEventListenerOptions => ({ ...o, signal: battlePage().gone });
