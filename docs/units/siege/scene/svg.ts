import { chromium } from 'playwright'; import { readFileSync } from 'node:fs';
const [from, to, w, h] = process.argv.slice(2); const b = await chromium.launch({ executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome' }); const p = await b.newPage({ viewport: { width: Number(w), height: Number(h) } });
await p.setContent(`<body style="margin:0">${readFileSync(from!, 'utf8')}`); await p.screenshot({ path: to! }); await b.close();
