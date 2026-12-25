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
  const hud = new CampaignHud({ root: root as unknown as HTMLElement, small: false, touch: false, menu() {}, realm() {}, goTo: hex => { went.push(hex); } });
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
