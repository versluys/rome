// Writes src/tour/campaign.json: the campaign the highlight reel opens (#441). Aquilar in the summer of the sixth year, played by the
// game's own stewards, with two things set by hand: General Livara's army stands near home, and a small Tallas army has come over the border.
// Run it again when the rules have changed so much that the saved campaign looks wrong: npx tsx scripts/tour/campaign.ts
import { readFileSync, writeFileSync } from 'node:fs';
import { createCampaign } from '../../src/campaign';
import { apart } from '../../src/campaign/land';
import type { CampaignState, CampaignWorld } from '../../src/shared/campaign';
import { neighbours } from '../../src/shared/march';

const NAMES = ['grid', 'terrain', 'regions', 'roads', 'rivers', 'movement', 'settlements', 'resources'], SEED = 11, TURN = 22;
const world = Object.fromEntries(NAMES.map(n => [n, JSON.parse(readFileSync(`data/hex/${n}-10mi.json`, 'utf8'))])) as unknown as CampaignWorld, api = createCampaign(world);
const after = (r: ReturnType<typeof api.apply>): CampaignState => { if (!r.ok) throw new Error(r.reason); return r.state; };

// Tallas is "the player" while it runs and gives no orders, so a steward leads Aquilar.
let s: CampaignState = { ...api.newGame({ seed: SEED, faction: 'valley', heir: 'livara', peace: true }), player: 'basin' };
while (s.turn < TURN || s.battle || s.seaBattle) s = after(api.apply(s, s.battle ? api.settling!(s)!.order : s.seaBattle ? api.sea!.settling!(s)!.order : { kind: 'endTurn' }));

const { explored: _, log: __, ...bare } = s as CampaignState & { log?: unknown }, hers = s.armies.filter(a => a.faction === 'valley' && /Livara/.test(a.name))[0]!, theirs = s.armies.find(a => a.faction === 'basin' && /Nikandros/.test(a.name))!;
/** Her army stands beside Yuba. The enemy stands in the farthest open hex that she can reach from there this turn, so one order is a battle. */
const yuba = world.regions.regions.find(r => r.id === 'yuba')!.hex, HERS = neighbours(yuba)[0]!;
const ready: CampaignState = { ...bare, player: 'valley', armies: s.armies.filter(a => a.id !== theirs.id).map(a => (a.id === hers.id ? { ...a, hex: HERS, left: 2400, goal: undefined } : a)) }, places = new Set([...api.places(ready).values()].map(p => p.hex));
const THEIRS = [...api.reach(ready, hers.id).keys()].filter(h => !places.has(h) && apart(h, HERS) === 2).sort()[0]!;
const scene: CampaignState = { ...bare, player: 'valley', won: 0, lost: 0, armies: s.armies.map(a => (a.id === hers.id ? { ...a, hex: HERS, left: 2400, goal: undefined } : a.id === theirs.id ? { ...a, hex: THEIRS, goal: undefined } : a)) };
// As a save is written and read: what is undefined is gone.
const clean = JSON.parse(JSON.stringify(scene)) as CampaignState;
writeFileSync('src/tour/campaign.json', JSON.stringify(clean));
const near = api.canAttack(clean, hers.id, theirs.id), plan = api.plan(clean, hers.id, THEIRS);
console.log('turn', clean.turn, 'hers', hers.units.reduce((n, u) => n + u.men, 0), 'attack', near, 'steps', plan?.stops, plan?.hexes.length, 'from', HERS, 'to', THEIRS, 'reach', api.reach(clean, hers.id).size, 'others', s.armies.filter(a => a.faction === 'valley').map(a => [a.name, a.hex]), 'caravans', [...api.trade!.caravans(clean).values()].map(c => [c.hex, c.load]), 'bytes', JSON.stringify(clean).length);
