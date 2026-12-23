// Faction color checks (issue #121). Owned by the Art agent.
// Eric picked option A on #113. Every faction's lead color must stay at least 20 CIEDE2000 units
// from the grass of every art style and from every other faction's lead color, under normal vision,
// deuteranopia and protanopia. CIEDE2000 is the standard measure of how different two colors look:
// under 10 is easy to confuse at a glance, over 20 reads clearly.
import { describe, expect, it } from 'vitest';
import { deltaE, grassColor, simulate, type Vision } from './colorblind';
import { ARMY_FACTION, FACTION_COLORS, FACTION_IDS, FACTION_PALETTES, hex, ROUT } from './palettes';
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
