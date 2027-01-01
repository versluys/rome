// The look of the screens and of the panels over the campaign map, firelight (#327, #397). How it looks is checked in a real
// browser. Here: that what is the screens' own stays there, that what they share with the map reaches nothing else, and that the words can be read.
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { contrast } from '../../src/render/hud/faction-colors';
import { LOOK } from '../../src/screens/look';

const file = (f: string): string => readFileSync(`src/screens/${f}`, 'utf8'), bare = (t: string): string => t.replace(/\/\*[\s\S]*?\*\//g, ''), css = bare(file('firelight.css'));
/** The colors, the stone and the buttons, which the map's panels have too. */
const shared = bare(readFileSync('src/ui/fire.css', 'utf8'));
const selectors = (t: string): string[] => t.replace(/@keyframes[^{]*\{(?:[^{}]*\{[^}]*\})*\}/g, '').replace(/@media[^{]*\{/g, '').split('}').map(r => r.split('{')[0]!.trim()).filter(Boolean).flatMap(r => r.split(/,(?![^(]*\))/)).map(s => s.trim());
/** The variables every screen has, then the look's own. */
const all: Readonly<Record<string, string>> = { ...LOOK, ...Object.fromEntries([...(shared + css).matchAll(/--([\w-]+):([^;}]+)/g)].map(m => [m[1]!, m[2]!])) };
/** Every solid color in a value, with the variables filled in. Colors that let the ground through are left to the browser check. */
function solid(v: string): string[] {
  const full = v.replace(/var\(--([\w-]+)[^)]*\)/g, (_, k: string) => all[k] ?? '');
  return full.match(/#[0-9a-f]{6}\b/gi) ?? [];
}

describe('firelight', () => {
  it('never reaches the map or the battle', () => {
    const rules = selectors(css);
    expect(rules.length).toBeGreaterThan(60);
    for (const one of rules) expect(one, one).toMatch(/^\.sierra\.sierra>(:not\(\.room\)|\.sheet|\.note|\.wait|dialog|:is\(dialog,\.note\))/);
  });

  it('shares with the panels over the map of a campaign, and with no battle and no other page', () => {
    const rules = selectors(shared), both = ':where(.sierra>:not(.room) *,#mapRoot.play *)';
    expect(rules.length).toBeGreaterThan(18);
    for (const one of rules) if (!one.includes(both)) expect(['.sierra.sierra>:not(.room)', '.sierra #mapRoot.play', '#tip.fire', '.sierra.sierra>.wait', '.sierra.sierra .room>.wait']).toContain(one);
    // One source: a color or a state that both have is written down once.
    for (const m of shared.slice(0, shared.indexOf('}')).matchAll(/--[\w-]+:[^;}]{12,}/g)) expect(css, m[0]).not.toContain(m[0]);
  });

  it('brings no font, no address elsewhere and no big picture', () => {
    for (const [f, most] of [['firelight.css', 24_000], ['ridge.svg', 16_000], ['stone.svg', 16_000]] as const) {
      expect(file(f).length, f).toBeLessThan(most);
      expect(file(f).replace('http://www.w3.org/2000/svg', '')).not.toMatch(/https?:|@import|@font-face/);
    }
  });

  it('loads paintings that are small enough for a phone', () => {
    const all = readdirSync('assets/paintings'); expect(all.length).toBeGreaterThan(0);
    // These fill a whole page, and a page loads one of them.
    const pages = ['ridge.webp', 'ridge-lit.webp', 'hearth-cold.webp', 'hearth-lit.webp'];
    for (const f of all) expect(statSync(`assets/paintings/${f}`).size, f).toBeLessThan(pages.includes(f) ? 130_000 : 30_000);
  });

  it('can be read: 4.5 to 1 for every pair of solid colors', () => {
    const pairs: [string, string][] = [];
    for (const ground of [all.coin!, all.panel!]) for (const ink of [all.text!, all.quiet!, all.gold!, all.light!, all.warn!]) pairs.push([ink, ground]);
    for (const [fill, ink] of [['m-fill', 'm-ink'], ['mh-fill', 'm-ink'], ['mp-fill', 'm-ink'], ['dh-fill', 'dh-ink'], ['d-fill', 'd-ink'], ['b-fill', 'b-ink'], ['bh-fill', 'bh-ink'], ['bp-fill', 'bp-ink'], ['s-fill', 's-ink']] as const)
      for (const f of solid(all[fill]!)) for (const i of solid(all[ink]!)) pairs.push([i, f]);
    expect(pairs.length).toBeGreaterThan(12);
    for (const [ink, ground] of pairs) expect(contrast(ink, ground), `${ink} on ${ground}`).toBeGreaterThanOrEqual(4.5);
  });
});
