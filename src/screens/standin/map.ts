// TEMPORARY. Stands where the campaign map will be, until src/render/campaign/ exists (#253, Render). Delete
// this file then. The turns are real: it runs the engine in src/campaign/ on the files in data/hex/.
import { createCampaign } from '../../campaign';
import { FACTION_NAMES, type CampaignApi, type CampaignState, type CampaignWorld, type OpenCampaign } from '../../shared/campaign';
import { h } from '../../ui/aar/dom';
import type { TradeBook } from '../trade';
import { recordText, seasonText } from '../words';
import grid from '../../../data/hex/grid-10mi.json?url';
import movement from '../../../data/hex/movement-10mi.json?url';
import regions from '../../../data/hex/regions-10mi.json?url';
import resources from '../../../data/hex/resources-10mi.json?url';
import rivers from '../../../data/hex/rivers-10mi.json?url';
import roads from '../../../data/hex/roads-10mi.json?url';
import settlements from '../../../data/hex/settlements-10mi.json?url';
import terrain from '../../../data/hex/terrain-10mi.json?url';

let engine: Promise<CampaignApi> | null = null;
async function load(): Promise<CampaignApi> {
  const files = Object.entries({ grid, movement, regions, resources, rivers, roads, settlements, terrain });
  const read = async ([name, url]: [string, string]): Promise<[string, unknown]> => {
    const r = await fetch(url);
    if (!r.ok) throw new Error('The map files could not be loaded. Check the signal and try again.');
    return [name, await r.json()];
  };
  return createCampaign(Object.fromEntries(await Promise.all(files.map(read))) as unknown as CampaignWorld);
}

export const openCampaign: OpenCampaign = async (root, start, host) => {
  const api = await (engine ??= load().catch((e: unknown) => { engine = null; throw e; }));
  let s: CampaignState = 'turn' in start ? start : api.newGame(start), busy = false;
  const turn = h('h1'), record = h('p'), news = h('ul', { 'aria-live': 'polite' });
  const draw = (): void => {
    turn.textContent = seasonText(s.turn);
    record.textContent = `${FACTION_NAMES[s.player]}: ${recordText(api.summary(s))}`;
  };
  const end = async (): Promise<void> => {
    if (busy) return;
    busy = true;
    try {
      const r = api.apply(s, { kind: 'endTurn' });
      if (!r.ok) { news.replaceChildren(h('li', { text: r.reason })); return; }
      s = r.state;
      news.replaceChildren(...r.events.map(e => h('li', { text: e.text })));
      draw();
      host.changed(s, r.events);
      await host.save(s, 'auto');
    } finally { busy = false; }
  };
  root.append(h('div', { class: 'standin' }, turn, record,
    h('p', { class: 'quiet', text: 'The campaign map goes here. Until it is built, this page only ends turns, so that saving, loading and leaving can be tried.' }),
    h('div', { class: 'row' }, h('button', { type: 'button', class: 'main', text: 'End turn', onclick: () => void end() }), h('button', { type: 'button', text: 'Menu', onclick: () => host.menu() })),
    news));
  draw();
  const t = api.trade!, trade: TradeBook = { caravans: () => t.caravans(s), roads: () => t.roads(s), buying: () => t.buying(s), idle: () => t.idle(s), partners: () => t.partners(s) }, books = { realm: () => api.realm(s), city: (p: string) => api.city(s, p), places: () => api.places(s), trade };
  return { state: () => s, canSave: () => true, books, keep: o => { const r = api.apply(s, o); if (!r.ok) return r.reason; s = r.state; draw(); host.changed(s, r.events); return true; }, pause: () => undefined, close: () => root.replaceChildren() };
};
