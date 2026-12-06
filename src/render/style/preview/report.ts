// Prints the color-vision table for every style. Owned by the Art agent.
// Usage: npx tsx src/render/style/preview/report.ts
import { STYLES, STYLE_IDS } from '../styles';
import { VISIONS, checkStyle, deltaE, grassColor, simulate } from '../colorblind';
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
