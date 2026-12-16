// Prints the color-vision table for every style. Owned by the Art agent.
// Usage: npx tsx src/render/style/preview/report.ts
import { STYLES, STYLE_IDS } from '../styles';
import { VISIONS, checkStyle, deltaE, grassColor, simulate } from '../colorblind';
import { FACTION_COLORS, FACTION_IDS, FACTION_PALETTES, toHex } from '../palettes';

console.log('CIEDE2000 distance between faction signal colors and the grass. Under 10: easy to confuse. Over 20: clear.\n');
console.log('| Style | Vision | River vs Clans | River vs grass | Clans vs grass |');
console.log('|---|---|---|---|---|');
for (const id of STYLE_IDS) {
  const s = STYLES[id];
  for (const r of checkStyle(s)) {
    const f = (v: number) => (v < 10 ? `**${v.toFixed(1)}**` : v.toFixed(1));
    console.log(`| ${s.label} | ${r.vision} | ${f(r.riverVsClans)} | ${f(r.riverVsGrass)} | ${f(r.clansVsGrass)} |`);
  }
}
console.log('\nSignal colors: ' + STYLE_IDS.map(id => `${STYLES[id].label}: River ${toHex(STYLES[id].factions[0].roles.primary)}, Clans ${toHex(STYLES[id].factions[1].roles.primary)}, grass ${toHex(grassColor(STYLES[id]))}`).join('; '));

// v1 roster tells (#33) that rest on a color other than the faction signal color.
console.log('\nv1 roster tells: Torcbearer shield (Clans accent) and Clan Rider pony against the grass and against the Clans signal color.\n');
console.log('| Style | Vision | Torc shield vs grass | Torc shield vs Clans | Pony vs grass | Pony vs Clans |');
console.log('|---|---|---|---|---|---|');
for (const id of STYLE_IDS) {
  const s = STYLES[id], c = s.factions[1].roles, g = grassColor(s);
  for (const v of VISIONS) {
    const d = (a: typeof g, b: typeof g) => { const x = deltaE(simulate(a, v), simulate(b, v)); return x < 10 ? `**${x.toFixed(1)}**` : x.toFixed(1); };
    console.log(`| ${s.label} | ${v} | ${d(c.accent, g)} | ${d(c.accent, c.primary)} | ${d(c.pony, g)} | ${d(c.pony, c.primary)} |`);
  }
}

// All four factions (option A, #121): each lead color against every style's grass and against the others.
// Grass cells show the default (sandbox) grass and, in brackets, the worst case over every style.
const W: readonly (typeof VISIONS)[number][] = ['normal', 'deuteranopia', 'protanopia', 'tritanopia'];
const pairs = FACTION_IDS.flatMap((a, i) => FACTION_IDS.slice(i + 1).map(b => [a, b] as const));
const nm = (f: (typeof FACTION_IDS)[number]) => FACTION_COLORS[f].name;
console.log('\nAll four factions, as each style draws them. Pairs are the worst case over every style. Under 20 in bold.\n');
console.log('| Vision | ' + FACTION_IDS.map(f => `${nm(f)} vs grass`).join(' | ') + ' | ' + pairs.map(([a, b]) => `${nm(a)} vs ${nm(b)}`).join(' | ') + ' |');
console.log('|---|' + FACTION_IDS.map(() => '---|').join('') + pairs.map(() => '---|').join(''));
for (const v of W) {
  const d = (a: Parameters<typeof simulate>[0], b: Parameters<typeof simulate>[0]) => deltaE(simulate(a, v), simulate(b, v));
  const f = (x: number) => (x < 20 ? `**${x.toFixed(1)}**` : x.toFixed(1));
  const grass = FACTION_IDS.map(id => {
    const all = STYLE_IDS.map(s => d(FACTION_PALETTES[id][s].roles.primary, grassColor(STYLES[s])));
    return `${f(all[0]!)} (${f(Math.min(...all))})`;
  });
  const pr = pairs.map(([a, b]) => f(Math.min(...STYLE_IDS.map(s => d(FACTION_PALETTES[a][s].roles.primary, FACTION_PALETTES[b][s].roles.primary)))));
  console.log(`| ${v} | ${grass.join(' | ')} | ${pr.join(' | ')} |`);
}
