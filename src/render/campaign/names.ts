// Names of towns he has not found (#287). The engine's sentences call a hex by the town in it, also when he
// sent an army there without knowing that there is one. Such a name gives the town away, so on the page it
// becomes the region's, which he knows. The words about armies stay as they are.
import type { RegionsFile, SettlementsFile } from '../../shared/hexmap';
import type { Known } from '../map/holdings';

const IN: Readonly<Record<string, string>> = { at: 'in' };

/** Returns `veil(text, known)`. */
export function veiler(towns: SettlementsFile['towns'], regions: RegionsFile['regions']): (text: string, known: Known) => string {
  const region = new Map(regions.map(r => [r.id, r.name]));
  // "at Saltair", "toward Saltair", but never "at Saltair Bay".
  const all = towns.map(t => ({ hex: t.hex, at: new RegExp(`\\b(at|to|toward|for) ${t.name}\\b(?! [A-Z])`, 'g'), as: region.get(t.region) }));
  return (text, known) => all.reduce((s, t) => (!t.as || known(t.hex) ? s : s.replace(t.at, (_, word: string) => `${IN[word] ?? word} the ${t.as} region`)), text)
    .replace(/marches toward the (.+?) region and stops in the \1 region/, 'is on the march in the $1 region');
}
