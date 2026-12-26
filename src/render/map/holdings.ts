// Who holds which mine and harbor, and what the hex card says about it (issue #238). Data in, words out.
import type { NewTown } from './settlements/works';
import type { Harbor, MovementFile, OreSite, RegionRecord, RegionsFile, ResourcesFile, SettlementsFile, TownRecord } from '../../shared/hexmap';

/** A line of the hex card: its name, what it says, and what that means, for a tooltip. */
export type Row = [string, string, string?];
export const hexSteps = (a: string, b: string): number => { const [q, r] = a.split(',').map(Number) as [number, number], [s, t] = b.split(',').map(Number) as [number, number]; return Math.max(Math.abs(q - s), Math.abs(r - t), Math.abs(q + r - s - t)); };

/** The town that holds a mine or harbor. */
export const holderOf = <T extends Pick<TownRecord, 'holds'>>(kind: 'ore' | 'harbor', id: string, towns: readonly T[]): T | undefined => towns.find(t => t.holds.some(h => h.kind === kind && h.id === id));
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

export interface HoldingFiles { resources?: ResourcesFile; movement?: MovementFile; settlements?: SettlementsFile; regions?: RegionsFile; /** Towns founded in this campaign (#316). One that is still being built holds nothing. */ founded?: readonly NewTown[] }
/** A town as the lines need it. The share of one that was founded is not in a file. */
type Town = Pick<TownRecord, 'name' | 'hex' | 'region' | 'holds'> & { readonly share?: number };

/** Whether the player has ever seen a hex (#287). The open map shows everything. */
export type Known = (hex: string) => boolean;
export const ALL: Known = () => true;

/**
 * Lines for a hex: its town and what that town is worth, what its capital holds, and the mines and harbors in it.
 * A town, mine or harbor in a hex the player has never seen is not named in any line, on the card of its own hex
 * or of another.
 */
export function holdingRows(f: HoldingFiles): (id: string, known?: Known) => Row[] {
  const towns: readonly Town[] = [...(f.settlements?.towns ?? []), ...(f.founded ?? []).filter(t => t.turns === undefined).map((t): Town => ({ name: t.name, hex: t.hex, region: t.region, holds: [{ kind: 'harbor', id: t.id }] }))], regions = f.regions?.regions ?? [], ores = f.resources?.ores ?? [], harbors = f.movement?.harbors ?? [];
  const ore = new Map(ores.map(o => [o.id, o])), harbor = new Map(harbors.map(h => [h.id, h])), region = new Map(regions.map(r => [r.id, r])), of = new Map(regions.flatMap(r => r.hexes.map(h => [h, r] as const)));
  const holder = (kind: 'ore' | 'harbor', s: { id: string; hex: string }, known: Known): string => {
    if (!f.settlements || !f.regions) return '';
    const town = holderOf(kind, s.id, towns);
    if (town && !known(town.hex)) return '';
    const by = town ?? capitalNear(s.hex, regions), r = of.get(s.hex);
    return by ? `. Held by ${by.name}` : r ? `. Comes with the ${r.name} region` : '';
  };
  return (id, known = ALL) => {
    const rows: Row[] = [];
    if (!known(id)) return rows;
    for (const t of towns.filter(q => q.hex === id)) {
      const holds = t.holds.filter(h => { const s = h.id ? (h.kind === 'ore' ? ore : h.kind === 'harbor' ? harbor : null)?.get(h.id) : undefined; return !s || known(s.hex); });
      const words = holds.map(h => {
        const o = h.kind === 'ore' && h.id ? ore.get(h.id) : undefined, b = h.kind === 'harbor' && h.id ? harbor.get(h.id) : undefined;
        return h.kind === 'ore' ? (o ? mineWords(o) : 'A mine') : h.kind === 'harbor' ? (b ? harborWords(b) : 'A harbor') : h.kind === 'crossroads' ? 'A road junction' : 'Farmland';
      });
      const mines = holds.filter(h => h.kind === 'ore').length, ports = holds.filter(h => h.kind === 'harbor').length;
      const extra = [...(mines ? [mines > 1 ? 'the mines' : 'the mine'] : []), ...(ports ? [ports > 1 ? 'the harbors' : 'the harbor'] : [])].join(' and '), pct = Math.round((t.share ?? 0) * 100);
      // The share counts grain, timber, cattle and wine only: ore and harbor income comes with the site.
      const farm = t.share === undefined ? `A small part of ${whose(region.get(t.region)?.name ?? 'the region')} farm income` : `${pct < 1 ? (t.share > 0 ? 'Under 1%' : 'None') : `${pct}%`} of ${whose(region.get(t.region)?.name ?? 'the region')} farm income`;
      rows.push(['Town', t.name], ...(words.length ? [['Holds', words.map((w, i) => (i && /^(A|Farmland)\b/.test(w) ? w[0]!.toLowerCase() + w.slice(1) : w)).join('; ')] as Row] : []), ['Worth', `${farm}${extra ? `, plus ${extra}` : ''}`]);
    }
    const cap = regions.find(r => r.hex === id);
    if (cap && f.settlements) {
      const mine = (kind: 'ore' | 'harbor') => (s: { id: string; hex: string }) => known(s.hex) && !holderOf(kind, s.id, towns) && capitalNear(s.hex, regions) === cap;
      const words = [...ores.filter(mine('ore')).map(mineWords), ...harbors.filter(mine('harbor')).map(harborWords)];
      if (words.length) rows.push(['Holds', words.join('; ')]);
    }
    for (const o of ores) if (o.hex === id) rows.push([capital(o.ore), `${o.name}${o.size === 'major' ? ', major' : ''}${holder('ore', o, known)}`]);
    for (const h of harbors) if (h.hex === id) rows.push(['Harbor', `${h.name}, ${h.quality}${holder('harbor', h, known)}`]);
    return rows;
  };
}
