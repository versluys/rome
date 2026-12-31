// Faction color checks (issue #121). Owned by the Art agent.
// Eric picked option A on #113. Every faction's lead color must stay at least 20 CIEDE2000 units
// from the grass of every art style and from every other faction's lead color, under normal vision,
// deuteranopia and protanopia. CIEDE2000 is the standard measure of how different two colors look:
// under 10 is easy to confuse at a glance, over 20 reads clearly.
import { describe, expect, it } from 'vitest';
import { deltaE, grassColor, simulate, type Vision } from './colorblind';
import type { SideId } from '../../shared/campaign';
import { ARMY_FACTION, colorsOf, dyed, dyeOf, FACTION_COLORS, FACTION_IDS, FACTION_PALETTES, hex, ROUT, toHex } from './palettes';
import { STYLES, STYLE_IDS } from './styles';
import type { Role } from './types';

const MIN = 20;
const CHECKED: readonly Vision[] = ['normal', 'deuteranopia', 'protanopia'];
const ROLES: readonly Role[] = ['primary', 'primaryDark', 'secondary', 'accent', 'legs', 'skin', 'hair', 'metal', 'bronze', 'wood', 'leather', 'horse', 'horseDark', 'pony', 'base', 'baseRim'];
const pairs = FACTION_IDS.flatMap((a, i) => FACTION_IDS.slice(i + 1).map(b => [a, b] as const));
const HEX = /^#[0-9a-f]{6}$/;

describe('faction colors, option A (#121)', () => {
  it('keeps the colors Eric picked', () => {
    expect(FACTION_COLORS).toMatchObject({
      valley: { lead: '#2650c8', trim: '#c8202a', field: '#2650c8', ink: '#f6f3ea' },
      cascadia: { lead: '#ffc83c', trim: '#1e5a34', field: '#ffc83c', ink: '#14402a' },
      southland: { lead: '#f5f0dc', trim: '#f2c230', field: '#f5f0dc', ink: '#d9a20e' },
      basin: { lead: '#24242a', trim: '#2aa39a', field: '#24242a', ink: '#3fc2b6' },
    });
    for (const f of FACTION_IDS) {
      const p = FACTION_PALETTES[f].flat;
      expect(p.banner).toMatchObject({ field: FACTION_COLORS[f].field, ink: FACTION_COLORS[f].ink, trim: FACTION_COLORS[f].trim });
    }
  });

  it('dresses the River Republic in Valley colors and the Highland Clans in Cascadia colors, in every style', () => {
    expect(ARMY_FACTION).toEqual(['valley', 'cascadia']);
    for (const id of STYLE_IDS) {
      expect(STYLES[id].factions[0]).toBe(FACTION_PALETTES.valley[id]);
      expect(STYLES[id].factions[1]).toBe(FACTION_PALETTES.cascadia[id]);
      expect(STYLES[id].factions[0].name).toBe('River Republic');
      expect(STYLES[id].factions[1].name).toBe('Highland Clans');
    }
  });

  it('fills every role, banner and HUD color for all four factions in every style', () => {
    for (const f of FACTION_IDS) for (const id of STYLE_IDS) {
      const p = FACTION_PALETTES[f][id];
      for (const r of ROLES) {
        const c = p.roles[r];
        expect(c, `${f} ${id} ${r}`).toHaveLength(3);
        for (const v of c) expect(v >= 0 && v <= 1, `${f} ${id} ${r}`).toBe(true);
      }
      for (const k of ['field', 'ink', 'trim'] as const) expect(p.banner[k], `${f} ${id} banner ${k}`).toMatch(HEX);
      for (const k of ['main', 'light', 'dot'] as const) expect(p.ui[k], `${f} ${id} ui ${k}`).toMatch(HEX);
    }
  });

  it('keeps every lead color at least 20 from the grass of every style', () => {
    for (const id of STYLE_IDS) {
      const g = grassColor(STYLES[id]);
      for (const v of CHECKED) for (const f of FACTION_IDS) {
        // the color as Eric picked it, and as the style draws it
        for (const [what, c] of [['picked', hex(FACTION_COLORS[f].lead)], ['styled', FACTION_PALETTES[f][id].roles.primary]] as const) {
          const d = deltaE(simulate(c, v), simulate(g, v));
          expect(d, `${f} (${what}) vs ${id} grass, ${v}: ${d.toFixed(1)}`).toBeGreaterThanOrEqual(MIN);
        }
      }
    }
  });

  it('keeps every pair of lead colors at least 20 apart in every style', () => {
    for (const id of STYLE_IDS) for (const v of CHECKED) for (const [a, b] of pairs) {
      const d = deltaE(simulate(FACTION_PALETTES[a][id].roles.primary, v), simulate(FACTION_PALETTES[b][id].roles.primary, v));
      expect(d, `${a} vs ${b} in ${id}, ${v}: ${d.toFixed(1)}`).toBeGreaterThanOrEqual(MIN);
    }
  });

  it('keeps the routing banner at least 20 from every faction\'s cloth and from the grass (Eric, Dec 23)', () => {
    for (const id of STYLE_IDS) for (const v of CHECKED) {
      const rout = simulate(hex(ROUT.cloth), v);
      for (const f of FACTION_IDS) expect(deltaE(rout, simulate(hex(FACTION_PALETTES[f][id].banner.field), v)), `${f} ${id} ${v}`).toBeGreaterThanOrEqual(MIN);
      expect(deltaE(rout, simulate(grassColor(STYLES[id]), v)), `grass ${id} ${v}`).toBeGreaterThanOrEqual(MIN);
    }
  });
});

// The sides of a divided Aquilar (#419). Whoever marches keeps to the rule above. The council never does: its purple is 19 from the
// black of Tallas for a color-blind player, and only ever seen on the garrison of Gabriel.
describe('the banners of the heirs (#419)', () => {
  const lead = (s: SideId): string => colorsOf(s).lead, far = (a: string, b: string): number => Math.min(...CHECKED.map(v => deltaE(simulate(hex(a), v), simulate(hex(b), v))));
  const heirs = ['tavian', 'livara', 'cassor'] as const, others = ['cascadia', 'southland', 'basin'] as const;

  it('keeps every heir at least 20 from the others, the factions, the grass and routing cloth', () => {
    for (const [i, h] of heirs.entries()) {
      for (const o of [...heirs.slice(i + 1), ...others]) expect(far(lead(h), lead(o)), `${h} ${o}`).toBeGreaterThanOrEqual(MIN);
      expect(far(lead(h), ROUT.cloth), `${h} rout`).toBeGreaterThanOrEqual(MIN);
      expect(far(lead(h), toHex(grassColor(STYLES.sandbox))), `${h} grass`).toBeGreaterThanOrEqual(MIN);
    }
    for (const o of [...heirs, ...others]) expect(far(lead('council'), lead(o)), `council ${o}`).toBeGreaterThanOrEqual(18);
  });

  it('dyes the blue of the republic and nothing else, and leaves Tavian as he is', () => {
    expect(dyeOf('tavian')).toBeNull(); expect(dyeOf('basin')).toBeNull();
    const [r, g, b] = hex('#2650c8'), skin = [0.86, 0.68, 0.52, 1], out = [...dyed([r, g, b, 1, ...skin], dyeOf('cassor')!)];
    hex(lead('cassor')).forEach((v, i) => expect(out[i]).toBeCloseTo(v, 3));
    skin.forEach((v, i) => expect(out[4 + i]).toBeCloseTo(v, 5));
  });
});
