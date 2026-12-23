// The admin's page: who may play, and a summary of what each has done. It never opens a save.
import type { PlayerRow } from '../shared/campaign';
import { h } from '../ui/aar/dom';
import type { AdminApi } from './admin-api';
import type { Question } from './dialog';
import { button, trouble, type Page } from './page';
import { STATUS_TEXT, dateText, errorText, recordText, seasonText, whoText } from './words';

export interface Action { readonly label: string; readonly do: 'player' | 'admin' | 'removed' | 'deleteSaves'; readonly look?: 'main' | 'danger'; /** Asked first, in these words. */ readonly sure?: string }

const REMOVE = 'From the next request on this player is refused. The saves are kept until you delete them.';
/** What the admin can do to a row. The server has the last word. */
export function actions(p: PlayerRow): readonly Action[] {
  switch (p.status) {
    case 'waiting': return [{ label: 'Approve', do: 'player', look: 'main' }, { label: 'Refuse', do: 'removed', look: 'danger' }];
    case 'player': return [{ label: 'Make admin', do: 'admin', sure: 'An admin can approve and remove everyone, you included.' }, { label: 'Remove', do: 'removed', look: 'danger', sure: REMOVE }];
    case 'admin': return [{ label: 'Remove', do: 'removed', look: 'danger', sure: `This player is an admin. ${REMOVE}` }];
    case 'removed': return [{ label: 'Let in', do: 'player' }, ...(p.summary ? [{ label: 'Delete saves', do: 'deleteSaves', look: 'danger', sure: 'Every save of this player is deleted for good. This cannot be undone.' } as const] : [])];
  }
}

const nameOf = (p: PlayerRow): string => p.name || p.email;

export function playersPage(api: Pick<AdminApi, 'players' | 'add' | 'set' | 'deleteSaves'>, ask: (q: Question<'yes'>) => Promise<'yes' | null>): Page {
  const wrong = trouble(), done = h('p', { role: 'status', class: 'good' }), list = h('div', { class: 'players' }, h('p', { text: 'Fetching the list.' }));
  let busy = false;
  /** Every change is followed by a fresh list, so the page shows what the server has and not what was asked for. */
  async function change(what: () => Promise<unknown>, said: string): Promise<boolean> {
    if (busy) return false;
    busy = true;
    wrong.textContent = done.textContent = '';
    let ok = false;
    try { await what(); ok = true; done.textContent = said; } catch (e) { wrong.textContent = errorText(e); }
    busy = false;
    await fill();
    return ok;
  }
  async function act(p: PlayerRow, a: Action): Promise<void> {
    if (a.sure && (await ask({ title: `${a.label}: ${nameOf(p)}?`, body: [a.sure], buttons: [{ value: 'yes', label: a.label, look: a.look ?? 'main' }] })) !== 'yes') return;
    await change(() => (a.do === 'deleteSaves' ? api.deleteSaves(p.id) : api.set(p.id, a.do)), `${a.label}: done for ${nameOf(p)}.`);
  }
  const row = (p: PlayerRow): HTMLElement => h('li', { class: `panel player ${p.status}` },
    h('div', { class: 'who' }, h('h2', { text: nameOf(p) }), p.name && h('p', { text: p.email }), h('p', { class: 'status', text: STATUS_TEXT[p.status] ?? 'Unknown' })),
    h('div', { class: 'did' },
      ...(p.summary ? [h('p', { text: `${whoText(p.summary)}. ${seasonText(p.summary.turn)}.` }), h('p', { text: `${recordText(p.summary)}.` })] : [h('p', { class: 'quiet', text: 'No campaign saved yet.' })]),
      p.lastPlayed && h('p', { class: 'quiet', text: `Last played ${dateText(p.lastPlayed)}` })),
    h('div', { class: 'row' }, ...actions(p).map(a => h('button', { type: 'button', class: a.look ?? '', 'aria-label': `${a.label}: ${nameOf(p)}`, text: a.label, onclick: () => void act(p, a) }))));
  async function fill(): Promise<void> {
    try {
      const rows = await api.players();
      list.replaceChildren(rows.length ? h('ul', { class: 'saves' }, ...rows.map(row)) : h('p', { text: 'Nobody is on the list yet.' }));
    } catch (e) {
      list.replaceChildren(h('p', { class: 'trouble', role: 'alert', text: errorText(e) }), button('Try again', () => void fill()));
    }
  }
  const box = h('input', { type: 'email', id: 'sgEmail', autocomplete: 'off', required: true });
  const add = h('form', { class: 'panel', onsubmit: e => { e.preventDefault(); const email = box.value.trim(); void change(() => api.add(email), `${email} may play.`).then(ok => { if (ok) box.value = ''; }); } },
    h('label', { for: 'sgEmail', text: 'Let someone in by email' }), h('div', { class: 'row' }, box, h('button', { type: 'submit', class: 'main', text: 'Add' })),
    h('p', { class: 'quiet', text: 'This works before the person has ever signed in. The address must be the one of a Google account.' }));
  void fill();
  return { title: 'Players', backLabel: 'Back to title', body: [add, wrong, done, list] };
}
