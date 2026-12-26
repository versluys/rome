import { describe, expect, it } from 'vitest';
import { KIT_ICON } from '../../screens/building-icons';
import { cardTips, rosterHtml } from '../campaign/roster';
import type { CampaignUnit } from '../../shared/campaign';
import { unitsOf } from '../campaign/seen';
import { RULES } from '../input/help';
import { kitCounts, kitHtml, kitTip, kitWords, signTips } from './kit-marks';

const both = { arms: true, armor: true } as const, unquote = (t: string): string => t.replace(/&quot;/g, '"');

describe('the marks for better arms and armor (#359)', () => {
  it('are the two drawings of the panels, and a plain unit has none', () => {
    const all = unquote(kitHtml(both));
    expect(all).toContain(KIT_ICON.arms); expect(all).toContain(KIT_ICON.armor);
    expect(unquote(kitHtml({ arms: true }))).not.toContain(KIT_ICON.armor);
    for (const k of [undefined, {}]) { expect(kitHtml(k)).toBe(''); expect(kitWords(k)).toBe(''); expect(kitTip(k)).toBe(''); }
    expect(kitHtml(both)).toContain('aria-label="better arms and armor"'); expect(kitWords({ armor: true })).toBe('better armor');
    expect(kitHtml(both)).not.toContain('data-tip'); expect(kitHtml(both, true)).toContain('data-tip="Better arms&#9;');
  });
  it('are on the card of a unit on the map, with their meaning in its tooltip and under the mark of the panel', () => {
    const units = unitsOf({ units: [{ id: 1, t: 'heavy', name: 'Legion I', men: 80, kit: both }, { id: 2, t: 'heavy', name: 'Legion II', men: 80 }] as unknown as CampaignUnit[] });
    const cards = rosterHtml({ faction: 'valley', name: 'army', size: '', mine: true, detail: 'full', units })!.split('<li').slice(1);
    expect(cards[0]).toContain('class="kt"'); expect(cards[0]).toMatch(/data-tip="[^"]*Better armor&#9;Fewer of them fall/);
    expect(cards[1]).not.toContain('class="kt"'); expect(cards[1]).not.toContain('Better');
    expect(cardTips(units)).toContain('Sword\tBetter arms.'); expect(cardTips(units)).toContain('Breastplate\tBetter armor.');
    expect(cardTips(units.slice(1))).toBe('');
  });
  it('are counted for the card before a battle, and not for an army that nobody can count', () => {
    const k = kitCounts([{ kit: both }, { kit: { arms: true } }, {}])!;
    expect(k.text).toBe('Better arms in 2 of 3 units. Better armor in 1 of 3 units'); expect(k.html.replace(/<[^>]+>/g, '')).toBe('2 1');
    expect(k.tip.split('\n')).toEqual(['Better arms\t2 of 3 units have them. They hit harder. They keep it until the unit is gone.', 'Better armor\t1 of 3 units has it. Fewer of them fall to blows and arrows. They keep it until the unit is gone.']);
    expect(kitCounts([{}, {}])).toBeNull();
  });
  it('are explained behind the "?" of a battle, for a finger that cannot point', () => {
    for (const line of signTips().split('\n')) expect(RULES.map(r => r.join('\t'))).toContain(line);
  });
});
