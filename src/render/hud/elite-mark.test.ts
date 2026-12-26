import { NullEngine } from '@babylonjs/core/Engines/nullEngine';
import { Scene } from '@babylonjs/core/scene';
import { describe, expect, it } from 'vitest';
import { TYPES } from '../../data/units';
import type { UnitType } from '../../shared/battle';
import { drawEliteSign, ELITE_ICON } from '../style/elite-sign';
import { cardTips, rosterHtml } from '../campaign/roster';
import { unitsOf } from '../campaign/seen';
import type { CampaignUnit } from '../../shared/campaign';
import { eliteHtml, eliteWords } from './elite-mark';

describe('the wreath of an elite (#359)', () => {
  it('stands on the four elites and on nobody else', () => {
    const marked = (Object.values(TYPES) as UnitType[]).filter(T => eliteHtml(T)).map(T => T.key).sort();
    expect(marked).toEqual(['al_sealed', 'hc_mourned', 'rr_bolts', 'ta_whistle']); expect(eliteWords(TYPES.heavy as UnitType)).toBe('');
    const html = eliteHtml(TYPES.al_sealed).replace(/&quot;/g, '"'); expect(html).toContain(ELITE_ICON); expect(html).toContain('aria-label="Elite"'); expect(html).toContain('data-tip="Elite&#9;');
  });
  it('is on the card of a unit on the map, once, with its meaning in the tooltip and in the help of the panel', () => {
    const units = unitsOf({ units: [{ id: 1, t: 'al_sealed', name: 'Coronado Sealed Men', men: 38 }, { id: 2, t: 'al_palm', name: 'Palm Shields I', men: 75 }] as unknown as CampaignUnit[] });
    const cards = rosterHtml({ faction: 'southland', name: 'army', size: '', mine: true, detail: 'full', units })!.split('<li').slice(1);
    expect(cards[0]!.match(/class="kt el"/g)).toHaveLength(1); expect(cards[0]!.match(/data-tip=/g)).toHaveLength(1); expect(cards[0]).toContain('Elite&#9;The best soldiers');
    expect(cards[1]).not.toContain('Elite'); expect(cardTips(units)).toContain('Wreath\tAn elite unit.'); expect(cardTips(units.slice(1))).toBe('');
  });
  it('is the same drawing on a flag, and stays inside its circle', () => {
    const at: [number, number][] = []; let s = 1, x = 0, y = 0;
    const put = (a: number, b: number): void => { at.push([x + a * s, y + b * s]); }, none = (): void => undefined;
    drawEliteSign({ save: none, restore: none, translate: (a, b) => { x += a * s; y += b * s; }, scale: k => { s *= k; }, beginPath: none, moveTo: put, quadraticCurveTo: (_a, _b, c, d) => put(c, d), closePath: none, fill: none, arc: none, stroke: none, fillStyle: '', strokeStyle: '', lineWidth: 1 }, 64, 40, 47);
    expect(at.length).toBeGreaterThan(20); for (const [a, b] of at) expect(Math.hypot(a - 64, b - 40)).toBeLessThan(47 + 5);
  });
});
