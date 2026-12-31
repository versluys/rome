// npx tsx tests/campaign/wars/watch.ts <player> <seed> [kind] [turns] [level]
// One campaign as text, turn by turn: what each faction holds and has in coin, where its armies stand and go, its war aim, and
// every battle and every place that changed hands. To read whether what the stewards do makes sense (#342).
import { FACTION_NAMES, FACTIONS, seasonOf, yearOf, type CampaignState } from '../../../src/shared/campaign';
import type { FactionCode } from '../../../src/shared/hexmap';
import { menOf } from '../../../src/campaign/armies';
import { holderOf } from '../../../src/campaign/places';
import { land } from '../tin';
import { play, type Kind } from './play';

const [player = 'valley', seed = '1', kind = 'idle', turns = '40', level = 'middle'] = process.argv.slice(2);
const at = (hex: string): string => land.placeAt.get(hex)?.name ?? `${land.placeById.get(`capital:${land.regionOf.get(hex)}`)?.name ?? '?'} land`, name = (id: string): string => land.placeById.get(id)?.name ?? id;
const armies = (s: CampaignState, f: FactionCode): string => s.armies.filter(a => a.faction === f).map(a => `#${a.id} ${at(a.hex)} ${a.units.length}u/${menOf(a)}${a.goal ? ` to ${at(a.goal)}` : ''}`).join('; ');

play(level, player as FactionCode, kind as Kind, +seed, +turns, (s, was, o) => {
  if (o.kind === 'endTurn') console.log(`\n== ${seasonOf(s.turn)} of year ${yearOf(s.turn)} (turn ${s.turn})`);
  for (const p of land.places) if (holderOf(s, p) !== holderOf(was, p) && (p.kind === 'capital' || s.regions[p.region] === was.regions[p.region])) console.log(`  ${FACTION_NAMES[holderOf(s, p)]} takes ${p.name}${p.seat ? ' (a seat)' : ''}${p.kind === 'town' ? ' (a town)' : ''} from ${FACTION_NAMES[holderOf(was, p)]}`);
  if (s.battle) { const a = s.armies.find(x => x.id === s.battle!.attacker)!; console.log(`  BATTLE with the player: ${FACTION_NAMES[a.faction]} #${a.id} ${a.units.length}u/${menOf(a)} attacks at ${at(s.battle.hex)}`); }
  if (s.seaBattle) console.log(`  BATTLE AT SEA with the player: ${[[s.seaBattle.attacker], s.seaBattle.defenders].map(side => { const all = s.fleets!.filter(f => side.includes(f.id)); return `${FACTION_NAMES[all[0]!.faction]} ${all.reduce((n, f) => n + f.ships.length, 0)} squadrons`; }).join(' attacks ')}`);
  if (o.kind !== 'endTurn') return;
  for (const f of FACTIONS) {
    const aim = s.aims?.[f], inside = land.places.filter(p => holderOf(s, p) === f).reduce((n, p) => n + menOf({ units: s.garrisons?.[p.id] ?? [] }), 0), t = s.economy!.treasury[f]!;
    console.log(`  ${FACTION_NAMES[f]}${f === s.player ? ' (player)' : ''}: ${Object.values(s.regions).filter(x => x === f).length} regions, ${t.coin} coin, ${t.grain} grain, ${inside} inside, ${s.economy!.training.filter(x => holderOf(s, land.placeById.get(x.place)!) === f).length} training | ${armies(s, f)}${aim ? ` | AIM ${name(aim.place)} of ${FACTION_NAMES[holderOf(s, land.placeById.get(aim.place)!)]} since ${aim.since}, ${aim.stage}, muster ${at(aim.muster)}, armies ${aim.armies.join(' ')}` : ''}`);
  }
});
