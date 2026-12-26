// The player's saves, kept in this browser and on the server (#250). Owner: Server. docs/server.md has every
// rule in plain words. The screens use only createSaveStore().
//   store.ts   what is kept where, sending, and two devices that moved on separately
//   shelf.ts   the saves in this browser
//   server.ts  the save routes
//   format.ts  saves from older versions of the game
//   bring.ts   saves from before this store existed
//   wire.ts    what the browser and the Worker agree on
import type { SaveStore } from '../shared/campaign';
import type { Disk } from './shelf';
import { Saves } from './store';

function disk(): Disk | null { try { return localStorage; } catch { return null; } }

export function createSaveStore(): SaveStore {
  const store = new Saves({
    disk: disk(), fetch: (u, i) => fetch(u, i), nowMs: () => Date.now(),
    later: (what, ms) => { const t = setTimeout(what, ms); return () => clearTimeout(t); },
  });
  addEventListener('online', () => store.wake());
  // On the window, so that the open campaign, which listens on the document and before it, has kept its orders by then.
  addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') store.leaving(); });
  addEventListener('pagehide', () => store.leaving());
  addEventListener('pageshow', e => { if (e.persisted) store.wake(); });
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') store.wake(); });
  return store;
}
