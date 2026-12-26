// The look of the screens, firelight (#327). How it looks is checked in a real browser. Here: that nothing of it
// reaches the map, and that the words can be read.
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { contrast } from '../../src/render/hud/faction-colors';
import { LOOK } from '../../src/screens/look';

const file = (f: string): string => readFileSync(`src/screens/${f}`, 'utf8'), css = file('firelight.css').replace(/\/\*[\s\S]*?\*\//g, '');
/** The variables every screen has, then the look's own. */
const all: Readonly<Record<string, string>> = { ...LOOK, ...Object.fromEntries([...css.matchAll(/--([\w-]+):([^;}]+)/g)].map(m => [m[1]!, m[2]!])) };
/** Every solid color in a value, with the variables filled in. Colors that let the ground through are left to the browser check. */
function solid(v: string): string[] {
  const full = v.replace(/var\(--([\w-]+)[^)]*\)/g, (_, k: string) => all[k] ?? '');
  return full.match(/#[0-9a-f]{6}\b/gi) ?? [];
}

describe('firelight', () => {
  it('never reaches the map or the battle', () => {
    const rules = css.replace(/@keyframes[^{]*\{(?:[^{}]*\{[^}]*\})*\}/g, '').replace(/@media[^{]*\{/g, '').split('}').map(r => r.split('{')[0]!.trim()).filter(Boolean);
    expect(rules.length).toBeGreaterThan(60);
    for (const sel of rules) for (const one of sel.split(/,(?![^(]*\))/)) expect(one.trim(), one).toMatch(/^\.sierra\.sierra>(:not\(\.room\)|\.sheet|\.note|\.wait|dialog|:is\(dialog,\.note\))/);
  });

  it('brings no font, no address elsewhere and no big picture', () => {
    for (const [f, most] of [['firelight.css', 24_000], ['ridge.svg', 16_000], ['stone.svg', 16_000]] as const) {
      expect(file(f).length, f).toBeLessThan(most);
      expect(file(f).replace('http://www.w3.org/2000/svg', '')).not.toMatch(/https?:|@import|@font-face/);
    }
  });

  it('loads paintings that are small enough for a phone', () => {
    const all = readdirSync('assets/paintings'); expect(all.length).toBeGreaterThan(0);
    for (const f of all) expect(statSync(`assets/paintings/${f}`).size, f).toBeLessThan(f === 'ridge.webp' ? 130_000 : 30_000);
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
