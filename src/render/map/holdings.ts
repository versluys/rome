// Who holds which mine and harbor, and what the hex card says about it (issue #238). Data in, words out.
import type { Harbor, MovementFile, OreSite, RegionRecord, RegionsFile, ResourcesFile, SettlementsFile, TownRecord } from '../../shared/hexmap';

type Row = [string, string];
export const hexSteps = (a: string, b: string): number => { const [q, r] = a.split(',').map(Number) as [number, number], [s, t] = b.split(',').map(Number) as [number, number]; return Math.max(Math.abs(q - s), Math.abs(r - t), Math.abs(q + r - s - t)); };

/** The town that holds a mine or harbor. */
export const holderOf = (kind: 'ore' | 'harbor', id: string, towns: readonly TownRecord[]): TownRecord | undefined => towns.find(t => t.holds.some(h => h.kind === kind && h.id === id));
/** The capital a site belongs to when no town holds it: one in its hex or the next (pipeline/README.md, "Settlements"), its own region's first. */
export function capitalNear(hex: string, regions: readonly RegionRecord[]): RegionRecord | undefined {
  const near = regions.filter(r => hexSteps(r.hex, hex) <= 1);
  return near.find(r => r.hexes.includes(hex)) ?? near.sort((a, b) => hexSteps(a.hex, hex) - hexSteps(b.hex, hex))[0];
}

/** 'Bingham copper mine, major'. A name that already ends in its ore does not say it twice. */
export const mineWords = (o: OreSite): string => `${o.name}${o.name.toLowerCase().endsWith(` ${o.ore}`) ? '' : ` ${o.ore}`} mine${o.size === 'major' ? ', major' : ''}`;
/** 'Drakes Bay harbor, good'. */
export const harborWords = (h: Harbor): string => `${h.name}${/ harbor$/i.test(h.name) ? '' : ' harbor'}, ${h.quality}`;
const capital = (s: string) => s[0]!.toUpperCase() + s.slice(1);
const whose = (n: string) => `${n}${n.endsWith('s') ? "'" : "'s"}`;

export interface HoldingFiles { resources?: ResourcesFile; movement?: MovementFile; settlements?: SettlementsFile; regions?: RegionsFile }

/** Lines for a hex: its town and what that town is worth, what its capital holds, and the mines and harbors in it. */
export function holdingRows(f: HoldingFiles): (id: string) => Row[] {
  const towns = f.settlements?.towns ?? [], regions = f.regions?.regions ?? [], ores = f.resources?.ores ?? [], harbors = f.movement?.harbors ?? [];
  const ore = new Map(ores.map(o => [o.id, o])), harbor = new Map(harbors.map(h => [h.id, h])), region = new Map(regions.map(r => [r.id, r])), of = new Map(regions.flatMap(r => r.hexes.map(h => [h, r] as const)));
  const holder = (kind: 'ore' | 'harbor', s: { id: string; hex: string }): string => {
    if (!f.settlements || !f.regions) return '';
    const by = holderOf(kind, s.id, towns) ?? capitalNear(s.hex, regions), r = of.get(s.hex);
    return by ? `. Held by ${by.name}` : r ? `. Comes with the ${r.name} region` : '';
  };
  return id => {
    const rows: Row[] = [];
    for (const t of towns.filter(q => q.hex === id)) {
      const words = t.holds.map(h => {
        const o = h.kind === 'ore' && h.id ? ore.get(h.id) : undefined, b = h.kind === 'harbor' && h.id ? harbor.get(h.id) : undefined;
        return h.kind === 'ore' ? (o ? mineWords(o) : 'A mine') : h.kind === 'harbor' ? (b ? harborWords(b) : 'A harbor') : h.kind === 'crossroads' ? 'A road junction' : 'Farmland';
      });
      const mines = t.holds.filter(h => h.kind === 'ore').length, ports = t.holds.filter(h => h.kind === 'harbor').length;
      const extra = [...(mines ? [mines > 1 ? 'the mines' : 'the mine'] : []), ...(ports ? [ports > 1 ? 'the harbors' : 'the harbor'] : [])].join(' and '), pct = Math.round(t.share * 100);
      // The share counts grain, timber, cattle and wine only: ore and harbor income comes with the site.
      const farm = `${pct < 1 ? (t.share > 0 ? 'Under 1%' : 'None') : `${pct}%`} of ${whose(region.get(t.region)?.name ?? 'the region')} farm income`;
      rows.push(['Town', t.name], ['Holds', words.map((w, i) => (i && /^(A|Farmland)\b/.test(w) ? w[0]!.toLowerCase() + w.slice(1) : w)).join('; ')], ['Worth', `${farm}${extra ? `, plus ${extra}` : ''}`]);
    }
    const cap = regions.find(r => r.hex === id);
    if (cap && f.settlements) {
      const mine = (kind: 'ore' | 'harbor') => (s: { id: string; hex: string }) => !holderOf(kind, s.id, towns) && capitalNear(s.hex, regions) === cap;
      const words = [...ores.filter(mine('ore')).map(mineWords), ...harbors.filter(mine('harbor')).map(harborWords)];
      if (words.length) rows.push(['Holds', words.join('; ')]);
    }
    for (const o of ores) if (o.hex === id) rows.push([capital(o.ore), `${o.name}${o.size === 'major' ? ', major' : ''}${holder('ore', o)}`]);
    for (const h of harbors) if (h.hex === id) rows.push(['Harbor', `${h.name}, ${h.quality}${holder('harbor', h)}`]);
    return rows;
  };
}
