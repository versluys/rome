// The two parts other agents build. Each is used as soon as its file exists, and a stand-in until then, so
// nothing here changes when they arrive. Then src/screens/standin/ can be deleted.
//   src/saves/index.ts            createSaveStore(): SaveStore      Server, #250
//   src/render/campaign/index.ts  openCampaign: OpenCampaign        Render, #253
import type { OpenCampaign, SaveStore } from '../shared/campaign';

const saves = Object.values(import.meta.glob<{ createSaveStore(): SaveStore }>('../saves/index.ts'))[0];
const map = Object.values(import.meta.glob<{ openCampaign: OpenCampaign }>('../render/campaign/index.ts'))[0];

/** Until #250 every save stays in this browser, whoever is signed in. */
export const SAVES_STAY_HERE = !saves;

export const findStore = async (): Promise<SaveStore> => (saves ? (await saves()).createSaveStore() : new (await import('./standin/store')).BrowserStore());
export const findMap = async (): Promise<OpenCampaign> => (map ? (await map()).openCampaign : (await import('./standin/map')).openCampaign);
