/** The pages of the site. `src/main.ts` loads one of them. */
export type PageName = 'menu' | 'battle' | 'map' | 'field' | 'listen';

const VIEWS: Readonly<Record<string, PageName>> = { map: 'map', field: 'field', listen: 'listen' };
/** What only the sandbox battle reads. Until Dec 26 it lived at the root, so a link with one of these still opens it there. */
const OF_A_BATTLE = ['seed', 'big', 'field', 'map', 'n', 'input', 'style'];

/** Which page an address opens. The root is the main menu (Eric, Dec 26), and `/play`, where it was before, opens it too. The sandbox battle is at `/battle`. */
export function pageAt(path: string, search: string): PageName {
  const at = path.replace(/\/+$/, ''), q = new URLSearchParams(search);
  if (at === '/play') return 'menu';
  const view = VIEWS[q.get('view') ?? ''];
  if (view) return view;
  return at === '/battle' || OF_A_BATTLE.some(k => q.has(k)) ? 'battle' : 'menu';
}
