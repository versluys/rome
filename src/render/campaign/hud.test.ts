// The news on the map: what stays in the list when an army is told of more than once (#326).
import { afterAll, beforeAll, expect, it } from 'vitest';
import type { CampaignEvent } from '../../shared/campaign';
import { FakeEl, fakePage } from '../../../tests/screens/fake-page';
import { CampaignHud } from './hud';

let undo: () => void;
beforeAll(() => { undo = fakePage(); });
afterAll(() => undo());

it('keeps the last of the same line about an army that walks, and every other line', () => {
  const root = new FakeEl('div'), went: string[] = [];
  const hud = new CampaignHud({ root: root as unknown as HTMLElement, small: false, touch: false, menu() {}, realm() {}, goTo: e => { went.push(e.hex); } });
  const news = (): string[] => root.all('li').map(x => x.textContent), say = (kind: CampaignEvent['kind'], text: string, army: number | undefined, hex: string): void => hud.tell({ kind, text, hex, ...(army !== undefined && { army }) });
  say('marched', 'An army of Tallas is on the march.', 4, '1,1'); say('taken', 'Tallas takes Hood.', 4, '1,2');
  say('marched', 'An army of Tallas is on the march.', 4, '1,3'); say('marched', 'An army of Tallas is on the march.', 5, '9,9');
  say('trained', 'Heavy Infantry is ready in Sutter.', undefined, '2,2'); say('trained', 'Heavy Infantry is ready in Sutter.', undefined, '2,2');
  expect(news()).toEqual(['Tallas takes Hood.', 'An army of Tallas is on the march.', 'An army of Tallas is on the march.', 'Heavy Infantry is ready in Sutter.', 'Heavy Infantry is ready in Sutter.']);
  root.all('li')[1]!.all('button')[0]!.fire('click');
  expect(went).toEqual(['1,3']);
  // A new order starts a new list.
  hud.clear(); say('marched', 'An army of Tallas is on the march.', 4, '1,4');
  expect(news()).toHaveLength(1);
});

it('tells once more what was told before a battle, under what the battle brought, and lets go of it with the next order', () => {
  const root = new FakeEl('div'), went: CampaignEvent[] = [];
  const hud = new CampaignHud({ root: root as unknown as HTMLElement, small: false, touch: false, menu() {}, realm() {}, goTo: e => { went.push(e); } });
  const news = (): string[] => root.all('li').map(x => x.textContent), grown: CampaignEvent = { kind: 'works', works: 'grown', place: 'capital:carmel', hex: '1,1', text: 'Carmel has grown to size 4.' };
  hud.tell(grown); hud.clear(); hud.recall([grown]);
  hud.tell({ kind: 'battle', text: 'The garrison holds.' }); hud.tell({ kind: 'taken', text: 'Tallas takes Hood.', hex: '2,2' });
  expect(news()).toEqual(['The garrison holds.', 'Tallas takes Hood.', 'Before the battle, 1 line', 'Carmel has grown to size 4.']);
  root.all('li')[3]!.all('button')[0]!.fire('click');
  expect(went).toEqual([grown]);
  hud.clear(); hud.tell({ kind: 'turn', text: 'Summer begins.' });
  expect(news()).toEqual(['Summer begins.']);
});

it('has the button for all his armies only when there is a window for it', () => {
  let asked = 0;
  const bar = (armies?: () => void): FakeEl => { const root = new FakeEl('div'); new CampaignHud({ root: root as unknown as HTMLElement, small: true, touch: true, menu() {}, realm() {}, goTo() {}, ...(armies && { armies }) }); return root; };
  expect(bar().all('button').some(b => b.textContent === 'Armies')).toBe(false);
  bar(() => { asked++; }).button('Armies').fire('click');
  expect(asked).toBe(1);
});
