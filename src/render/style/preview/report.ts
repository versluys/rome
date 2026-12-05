// Prints the color-vision table for every style. Owned by the Art agent.
// Usage: npx tsx src/render/style/preview/report.ts
import { STYLES, STYLE_IDS } from '../styles';
import { checkStyle, grassColor } from '../colorblind';
import { toHex } from '../palettes';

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
