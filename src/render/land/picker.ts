// The sandbox's choice of ground (#229): the open field, the real battlefields by name, and the average maps by kind.
// `?field=<id>` and `?map=<kind>&n=<k>` open one directly.
import type { BattleSite } from '../../shared/campaign';
import type { BattleMap, BattlefieldsFile } from '../../shared/hexmap';
import { h } from '../../ui/aar/dom';
import { term } from '../../ui/tip';
import { $ } from '../dom';
import { loadFields } from '../field/files';
import { siteFromUrl, siteOfField } from './site';
import { groundWords, kindName, OPEN_FIELD } from './words';

export interface Choice { readonly name: string; readonly group: 'Battlefields' | 'Kinds of country'; readonly query: Readonly<Record<string, string>>; readonly site: BattleSite }
/** What the list offers after the open field. A kind with several squares counts them. */
export function choicesOf(f: BattlefieldsFile): Choice[] {
  const named = f.fields.map((r): Choice => ({ name: r.name, group: 'Battlefields', query: { field: r.id }, site: siteOfField(r) }));
  const kinds = (Object.entries(f.averages ?? {}) as [BattleMap, BattleSite[]][]).flatMap(([map, all]) => all.map((sq, i): Choice => ({ name: all.length > 1 ? `${kindName(map)} ${i + 1}` : kindName(map), group: 'Kinds of country', query: { map, n: String(i + 1) }, site: { ...sq, map } })));
  return [...named, ...kinds];
}

/** The ground the address asks for, or null. */
export async function siteAsked(): Promise<BattleSite | null> {
  const q = new URLSearchParams(location.search);
  if (!q.has('field') && !q.has('map')) return null;
  return loadFields().then(f => siteFromUrl(q, f)).catch((e: unknown) => { console.warn(e); return null; });
}

/** Puts the list on the sandbox's first card. `pick` lays the ground and says whether it could. */
export function offerGrounds(now: BattleSite | null, pick: (site: BattleSite | null) => Promise<boolean>): void {
  const select = h('select', { id: 'groundPick', 'aria-label': 'Ground' }, h('option', { value: '', text: 'Open field' })), about = h('span', { class: 'about' }), row = h('p', { class: 'where', 'data-sandbox': true }, h('label', { for: 'groundPick', text: 'Ground' }), select, about);
  const title = $('startOv').querySelector('h1')!, named = title.textContent;
  const say = (site: BattleSite | null): void => { const w = site ? groundWords(site) : OPEN_FIELD; about.replaceChildren(term('What it means', w.tip, true)); title.textContent = !site ? named : site.name ? `Battle at ${site.name.replace(/^The /, 'the ')}` : `Battle: ${kindName(site.map).toLowerCase()}`; };
  $('startOv').querySelector('.vs')!.before(row);
  say(now);
  void loadFields().then(f => {
    const all = choicesOf(f), groups = new Map<string, HTMLOptGroupElement>();
    all.forEach((c, i) => { let g = groups.get(c.group); if (!g) { g = h('optgroup', { label: c.group }); groups.set(c.group, g); select.append(g); } g.append(h('option', { value: String(i), text: c.name })); });
    const same = (a: BattleSite, b: BattleSite): boolean => a.field === b.field && a.name === b.name && JSON.stringify(a.box) === JSON.stringify(b.box) && a.map === b.map;
    let at = now ? all.findIndex(c => same(c.site, now)) : -1;
    select.value = at < 0 ? '' : String(at);
    select.addEventListener('change', () => {
      const i = select.value === '' ? -1 : Number(select.value), c = all[i];
      select.disabled = true;
      void pick(c?.site ?? null).then(done => {
        select.disabled = false;
        if (!done) { select.value = at < 0 ? '' : String(at); about.textContent = 'That ground did not load.'; return; }
        at = i; say(c?.site ?? null);
        const u = new URL(location.href); for (const k of ['field', 'map', 'n']) u.searchParams.delete(k); for (const [k, v] of Object.entries(c?.query ?? {})) u.searchParams.set(k, v);
        history.replaceState(null, '', u);
      });
    });
  }).catch(() => row.remove());
}
