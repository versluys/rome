// The three looks behind ?look= (#327). How they look is checked in a real browser. Here: which address picks which,
// that nothing reaches the map, and that the words can be read.
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { contrast } from '../../src/render/hud/faction-colors';
import { LOOK } from '../../src/screens/look';
import { lookOf, type LookId } from '../../src/screens/looks';

const DIR = 'src/screens/looks', css = (f: string): string => readFileSync(join(DIR, `${f}.css`), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
const IDS: readonly LookId[] = ['a', 'b', 'c'];

/** The variables of a look: those every screen has, then the shared file's, then its own. */
function vars(id: LookId): Record<string, string> {
  const all: Record<string, string> = { ...LOOK };
  for (const f of ['base', id]) for (const [, k, v] of css(f).matchAll(/--([\w-]+):([^;}]+)/g)) all[k!] = v!;
  return all;
}
/** Every solid color in a value, with the variables filled in. Colors that let the ground through are left to the browser check. */
function solid(v: string, all: Record<string, string>): string[] {
  const full = v.replace(/var\(--([\w-]+)[^)]*\)/g, (_, k: string) => all[k] ?? '');
  return full.match(/#[0-9a-f]{6}\b/gi) ?? [];
}

describe('the looks', () => {
  it('are picked by the address, and by nothing else', () => {
    expect(IDS.map(i => lookOf(`?look=${i}`))).toEqual(['a', 'b', 'c']);
    for (const s of ['', '?', '?look=', '?look=d', '?look=A', '?view=map', '?look=constructor']) expect(lookOf(s), s).toBeNull();
  });

  it('never reach the map or the battle', () => {
    for (const f of ['base', ...IDS]) {
      const rules = css(f).replace(/@keyframes[^{]*\{(?:[^{}]*\{[^}]*\})*\}/g, '').replace(/@media[^{]*\{/g, '').split('}').map(r => r.split('{')[0]!.trim()).filter(Boolean);
      expect(rules.length).toBeGreaterThan(20);
      for (const sel of rules) for (const one of sel.split(/,(?![^(]*\))/)) expect(one.trim(), `${f}: ${one}`).toMatch(/^\.sierra\[data-look(=[abc])?\]>(:not\(\.room\)|\.sheet|\.note|\.wait|dialog|:is\(dialog,\.note\))/);
    }
  });

  it('bring no font, no address elsewhere and no big picture', () => {
    for (const f of readdirSync(DIR)) {
      const t = readFileSync(join(DIR, f), 'utf8');
      expect(t.length, f).toBeLessThan(16_000);
      expect(t.replace('http://www.w3.org/2000/svg', '')).not.toMatch(/https?:|@import|@font-face/);
    }
  });

  it.each(IDS)('look %s can be read: 4.5 to 1 for every pair of solid colors', id => {
    const v = vars(id), pairs: [string, string][] = [];
    for (const ground of [v.coin!, v.panel!]) for (const ink of [v.text!, v.quiet!, v.gold!, v.light!, v.warn!]) pairs.push([ink, ground]);
    for (const [fill, ink] of [['m-fill', 'm-ink'], ['mh-fill', 'm-ink'], ['mp-fill', 'm-ink'], ['dh-fill', 'dh-ink'], ['d-fill', 'd-ink'], ['b-fill', 'b-ink'], ['bh-fill', 'bh-ink'], ['bp-fill', 'bp-ink'], ['s-fill', 's-ink']] as const)
      for (const f of solid(v[fill]!, v)) for (const i of solid(v[ink]!, v)) pairs.push([i, f]);
    expect(pairs.length).toBeGreaterThan(12);
    for (const [ink, ground] of pairs) expect(contrast(ink, ground), `${ink} on ${ground}`).toBeGreaterThanOrEqual(4.5);
  });
});
