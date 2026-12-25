// Makes the devices of the banners away from the page (flag.ts), so that no frame waits for them.
import type { FactionCode } from '../../../shared/hexmap';
import { deviceOf } from './flag-device';

const page = globalThis as unknown as { onmessage: ((e: MessageEvent<FactionCode>) => void) | null; postMessage(m: unknown, move: Transferable[]): void };
page.onmessage = e => { const d = deviceOf(e.data); page.postMessage({ ...d, code: e.data }, [d.data.buffer as ArrayBuffer]); };
