// The saves of the highlight reel (#441): one prepared campaign, and whatever the map keeps while it is open. All of it is in memory only, so it is
// gone with the page. Nothing reaches the browser's storage or the server.
import { SAVE_FORMAT, type CampaignState, type CampaignSummary, type Me, type SaveFile, type SaveMeta, type SaveStore } from '../shared/campaign';

export const REEL = 'reel';
export const reelSave = (state: CampaignState): SaveFile => {
  const summary: CampaignSummary = { faction: 'valley', ...(state.heir && { heir: state.heir }), turn: state.turn, regions: Object.values(state.regions).filter(f => f === state.player).length, won: state.won, lost: state.lost };
  return { id: REEL, campaign: REEL, kind: 'auto', format: SAVE_FORMAT, rev: 0, savedAt: '2027-01-01T00:00:00.000Z', summary, state };
};
export class MemoryStore implements SaveStore {
  private readonly all = new Map<string, SaveFile>();
  constructor(...files: readonly SaveFile[]) { for (const f of files) this.all.set(f.id, f); }
  async me(): Promise<Me> { return { status: 'test' } as Me; }
  async list(): Promise<readonly (SaveMeta & { readonly waiting: boolean })[]> { return [...this.all.values()].map(({ state: _, ...m }) => ({ ...m, waiting: false })); }
  async load(id: string): Promise<SaveFile> { const f = this.all.get(id); if (!f) throw new Error('That save is not there any more.'); return f; }
  async save(s: Omit<SaveFile, 'rev'>): Promise<void> { this.all.set(s.id, { ...s, rev: 0 }); }
  async remove(id: string): Promise<void> { this.all.delete(id); }
  onConflict(): void { /* One page cannot disagree with itself. */ }
}
