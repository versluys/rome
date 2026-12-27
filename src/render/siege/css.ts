// The siege's styles, put on the battle page once, by whichever part of it comes first.
import { battlePage } from '../page';
import css from './siege.css?raw';

export function siegeStyles(): void {
  const { root } = battlePage(); if (root.querySelector('#siegeCss')) return;
  const s = document.createElement('style'); s.id = 'siegeCss'; s.textContent = css; root.append(s);
}
