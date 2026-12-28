// Eric's choices on the listening page, and the plain text the "Copy my picks" button makes from them.
import type { Group } from '../manifest';

/** Group id to version id, or 'none' for "none of these". */
export type Picks = Record<string, string>;
/** Group id to what Eric would change about it, typed on the page. */
export type Notes = Record<string, string>;
export type Heard = 'yes' | 'no';
export interface Check { readonly id: string; readonly short: string; readonly answer?: Heard }

export function picksText(groups: readonly Group[], picks: Picks, notes: Notes, checks: readonly Check[], build: string, browser: string): string {
  const pick = (g: Group): string => { const p = picks[g.id]; return p === 'none' ? 'none of these' : g.versions.find(v => v.id === p)?.label ?? 'not picked'; };
  return ['Sound picks', ...groups.flatMap(g => { const n = notes[g.id]?.replace(/\s+/g, ' ').trim(); return [`- ${g.title}: ${pick(g)}`, ...(n ? [`  Note: ${n}`] : [])]; }), 'Phone check',
    ...checks.map(c => `- ${c.short}: ${c.answer === 'yes' ? 'heard' : c.answer === 'no' ? 'not heard' : 'not tried'}`),
    `Build: ${build}`, `Browser: ${browser}`].join('\n');
}
