// The campaign engine (Phase 3): the rules, with nothing on screen. docs/campaign-spec.md has every rule in
// plain words. Contract: src/shared/campaign.ts. Every function is pure and keeps nothing between calls.
//   rules.ts     the numbers and the lists each faction starts with
//   land.ts      the hex files, read once: the marching map, the places and what they are called
//   start.ts     a new campaign
//   sides.ts     who owns and which people it is of: who held what at the start, seats, what a side has (#418)
//   places.ts    capitals and towns: who holds them, garrisons, taking one
//   towns.ts     founding a town, the building site, and when it stands
//   blocks.ts    the ground enemies hold against a march
//   marching.ts  reach, plans, walking, meeting an enemy
//   flight.ts    whoever loses runs: to a capital at home, 8 to 10 hexes elsewhere
//   ranks.ts     splitting, joining, garrisons
//   battles.ts   the armies of a battle, and its result
//   sieges.ts    an army camped before a walled city, and what it breaks in with
//   settle.ts    the odds and the result of a battle on land that nobody plays: the player settles it, or he is not in it
//   fields.ts    the ground a battle is fought on
//   deploy.ts    where units stand when a battle opens
//   built.ts     the buildings that stand, and what a capture leaves of them
//   buildings.ts who trains what, building, and how the others repair
//   growth.ts    how a city grows: the good turns, the order, and what the panel shows of it
//   economy.ts   coin, grain and men: what land gives, what armies eat, the accounts and closing them
//   recruit.ts   training, making up losses, sending men home, taxes, buying grain, and what a city shows
//   metal.ts     copper, tin and bronze: the mines, the stores, arming units out of them
//   caravans.ts  who sends for metal, by which road, what it costs, and what becomes of the caravan
//   cargo.ts     metal by ship: harbor to harbor, what a voyage costs, who takes a ship, winter
//   names.ts     a capital that takes a new name for good
//   roads.ts     the roads caravans can use
//   paving.ts    paving a road between two capitals
//   partners.ts  which two factions live on each other's metal
//   trade.ts     what the player sees of all that, and whom he sells to
//   season.ts    end of turn
//   peace.ts     war, peace and truces, and whose land is closed to whom
//   envoys.ts    who walks to a foreign city, what he offers, what they think of it, and who comes to the player
//   terms.ts     what is in an offer: coin, passage for ships, a truce, and what each is worth
//   log.ts       the news of the whole campaign, from the events he hears
//   ending.ts    who is out, and how the campaign is won or lost
//   generals.ts  a new general every year or two
//   heirs.ts     an heir who leads an army, and gets away when it is lost
//   throne.ts    an heir who gives up the throne, and what an ally is asked for
//   siblings.ts  the three heirs: terms for a beaten one, promises, and what the other two make of what the player does (#420)
//   grudges.ts   what an heir holds against him, which shows only in how they write
//   forces.ts    all he has under arms, for the armies window
//   stewards.ts  who moves the other factions' armies
//   aims.ts      what a faction nobody plays is at war for, and who goes
//   treasurer.ts how a steward taxes, feeds and recruits
//   ships.ts     the types of warship, as plain data
//   water.ts     where ships go, harbors, and the mouths that decide who passes
//   fleets.ts    building ships, splitting a fleet, going aboard and ashore, what the player sees of fleets
//   sailing.ts   voyages, guarded water, joining and attacking
//   seabattle.ts a sea battle: pending, settled or played, and what comes of it
//   admirals.ts  the stewards' ships
//   sight.ts     the fog of war: what the player sees, and what a faction knows
//   ground.ts    the ground he sees and has seen
//   news.ts      what he is told, cut to what he saw
import { FACTION_NAMES, type CampaignArmy, type CampaignOrder, type CampaignState, type CreateCampaign, type OrderResult, type SeaOrder, peopleOf } from '../shared/campaign';
import { armyById, enemies, farBigger, fitMen, strongest, withArmy } from './armies';
import { leaderOf, led, named } from './commanders';
import { forces } from './forces';
import { battleArmies, battleWalls, settle, withdraw, withdrawing } from './battles';
import { construct, idlePlaces } from './buildings';
import { knowWalls } from './built';
import { realm, warn, withEconomy } from './economy';
import { allShips, fleets, harbors, ownFleet, shipwork, sighted, takeOn } from './fleets';
import { battleSite } from './fields';
import { explore, ground } from './ground';
import { getAway } from './heirs';
import { grow } from './growth';
import { hashState } from './hash';
import { chain } from './chain';
import { isOut, judge, standing } from './ending';
import { answer, canOffer, envoyViews, offer, recall, relations, route, send } from './envoys';
import { atPeace, declare, mayDeclare, stanceOf } from './peace';
import { call } from './throne';
import { equip } from './kit';
import { logged, refused } from './log';
import { readLand, type Land } from './land';
import { holds, noWay, outnumbered, plan, reach, shorten, walk } from './marching';
import { rename } from './names';
import { News } from './news';
import { broken, pave } from './paving';
import { asArmy, asOne, garrisonOf, holderOf, places, sideOf } from './places';
import { misled } from './elites';
import { meetUp, ranks, tooMany } from './ranks';
import { city, raise } from './recruit';
import { planVoyage, reachBySea, refuge, setSail } from './sailing';
import { stormHere } from './weather';
import { endSeaBattle, seaSettling, setup } from './seabattle';
import { nextTurn, setOut, walkOn } from './season';
import { camp, camps, strike } from './sieges';
import { settling } from './settle';
import { honor, parley, stirred } from './siblings';
import { buysMetal, idle } from './caravans';
import { openTo, partners, tradeRoads, viewCaravans } from './trade';
import { eyes, posts, sight } from './sight';
import { newGame } from './start';
import { afloat, found, sites } from './towns';
import { holds as holdsPort } from './water';

const no = (reason: string): OrderResult => ({ ok: false, reason });

export const createCampaign: CreateCampaign = world => {
  /** The land of a state, with the towns founded in it and the sizes of its cities. `bare` has none, and is only for a new campaign. */
  const bare = readLand(world), land = bare.of;
  /** A state from an older save, with what today's rules expect of it. Any other comes back as it is. */
  const fit = (s: CampaignState): CampaignState => knowWalls(land(s), led(named(land(s), fitMen(s))));

  /** The player's army with this id, or why he cannot command it. An army he cannot see is answered as one that is not there. */
  function own(s: CampaignState, id: number): CampaignArmy | string {
    const a = armyById(s, id);
    if (!a || (a.faction !== s.player && !sight(land(s), s).has(id))) return 'That army is no more.';
    return a.faction === s.player ? a : `The ${a.name} is not yours to command. You lead ${FACTION_NAMES[s.player]}.`;
  }

  function apply(given: CampaignState, o: CampaignOrder | SeaOrder): OrderResult {
    const s = withEconomy(land(given), fit(given)), news = new News(land(s), s);
    // An older save starts from what he saw when he gave the order.
    const told = (l: Land, state: CampaignState): OrderResult => ({ ok: true, state: logged(l, s, { ...state, explored: explore(l, state, [...news.trod, ...posts(s)]) }, news.events), events: news.events });
    const yes = (ordered: CampaignState, begins = o.kind === 'endTurn'): OrderResult => {
      let l = land(ordered);
      const done = getAway(l, s, ordered, news); // first, because a sea battle may stop the order here, and the next one no longer knows of him
      // A sea battle has stopped the order halfway. All that is looked at when an order is done is looked at after the battle.
      if (done.seaBattle) {
        const halted = stirred(l, s, done, o, news);
        news.look(halted);
        sighted(l, s, halted, news);
        return told(l, halted);
      }
      const after = led(takeOn(l, meetUp(l, shorten(l, done, news), own, news), news)); // a town may stand now that did not before
      news.tidings();
      let state = strike(l, s, broken(l, judge(l, s, after, news), news), news);
      ({ l, s: state } = rename(l, state, news));
      state = stirred(l, s, state, o, news);
      const over = isOut(state, state.player);
      sighted(l, s, state, news);
      if (!state.battle && !over) warn(l, s, state, begins, news);
      return told(l, state);
    };
    if (isOut(s, s.player)) return no('This campaign is lost. Load an earlier save, or begin a new one.');
    if (s.seaBattle && o.kind !== 'seaBattle') return no(o.kind === 'battle' ? 'The battle that waits is at sea. No armies have met.' : 'Two fleets have met. Settle that battle first.');
    if (o.kind === 'battle' || o.kind === 'withdraw') {
      const done = o.kind === 'battle' ? settle(land(s), s, o, news) : withdraw(land(s), s, news);
      // The end of the turn may have stopped halfway for this battle. Whoever was still to march goes on now.
      return typeof done === 'string' ? no(done) : yes(walkOn(land(s), done, news, false));
    }
    if (s.battle) return no(!s.battle.defender ? 'A garrison is under attack. Settle that battle first.' : 'Two armies have met. Settle that battle first.');
    if (o.kind === 'seaBattle') {
      const waiting = s.seaBattle?.waiting, done = endSeaBattle(land(s), s, o, news);
      // Met while a turn began: the fleets that have not sailed go on now, and then the armies march.
      return typeof done === 'string' ? no(done) : waiting ? yes(setOut(land(s), done, news, waiting), true) : yes(done);
    }
    if (o.kind === 'endTurn') return yes(nextTurn(land(s), s, news));
    if (o.kind === 'split' || o.kind === 'join' || o.kind === 'garrison' || o.kind === 'muster') {
      const done = ranks(land(s), s, o, id => own(s, id), news);
      return typeof done === 'string' ? no(done) : yes(done);
    }

    if (o.kind === 'tax' || o.kind === 'recruit' || o.kind === 'cancel' || o.kind === 'refill' || o.kind === 'disband' || o.kind === 'buyGrain') {
      const done = raise(land(s), s, o, news);
      return typeof done === 'string' ? no(done) : yes(done);
    }

    if (o.kind === 'equip') { const done = equip(land(s), s, o, news); return typeof done === 'string' ? no(done) : yes(done); }
    if (o.kind === 'grow') { const done = grow(land(s), s, o.place, news); return typeof done === 'string' ? no(done) : yes(done); }
    if (o.kind === 'erect' || o.kind === 'abandon') { const done = construct(land(s), s, o, news); return typeof done === 'string' ? no(done) : yes(done); }
    if (o.kind === 'pave') { const done = pave(land(s), s, o.road, !!o.stop); return typeof done === 'string' ? no(done) : yes(done); }
    if (o.kind === 'build' || o.kind === 'embark' || o.kind === 'land' || o.kind === 'detach') {
      const done = shipwork(land(s), s, o, id => own(s, id), news);
      return typeof done === 'string' ? no(done) : yes(done);
    }
    if (o.kind === 'sail') {
      const f = ownFleet(land(s), s, o.fleet), done = typeof f === 'string' ? f : setSail(land(s), s, f, o.to, news);
      return typeof done === 'string' ? no(done) : yes(done);
    }

    if (o.kind === 'gather') {
      const into = own(s, o.into), all = [...new Set(o.armies)].map(id => own(s, id));
      if (typeof into === 'string') return no(into);
      const wrong = all.find((x): x is string => typeof x === 'string');
      if (wrong) return no(wrong);
      const go = (all as CampaignArmy[]).filter(x => x.id !== into.id);
      if (!go.length) return no('Pick at least one more army.');
      // Whoever is on the way there already needs room too.
      const coming = s.armies.filter(x => x.joins === into.id && !go.some(y => y.id === x.id)), all_ = [into, ...go, ...coming].flatMap(x => x.units), full = tooMany(all_.length) ?? misled(all_);
      if (full) return no(full);
      let state = withArmy(s, into.id, { joins: null }), why = '', set = 0;
      for (const { id } of go) {
        const x = armyById(state, id)!;
        if (state.battle) break; // it has met an enemy on the way: the rest wait for that battle
        const next = x.hex === into.hex ? state : walk(land(s), state, x, into.hex, news);
        if (!next) { why ||= noWay(land(s), state, x, into.hex, news); continue; }
        state = armyById(next, id) ? withArmy(next, id, { joins: into.id }) : next;
        set++;
      }
      return set ? yes(state) : no(why);
    }

    if (o.kind === 'found') {
      const a = afloat(s, o.army) ?? own(s, o.army), done = typeof a === 'string' ? a : found(land(s), s, a, o.settlers, news);
      return typeof done === 'string' ? no(done) : yes(done);
    }
    if (o.kind === 'trade') { const done = openTo(s, o.to, o.open, news); return typeof done === 'string' ? no(done) : yes(done); }
    if (o.kind === 'declare') { const ok = mayDeclare(land(s), s, o.on); return ok === true ? yes(declare(s, s.player, o.on, news)) : no(ok); }
    if (o.kind === 'call') { const done = call(land(s), s, o.ally, o.place, news); return typeof done === 'string' ? no(done) : yes(done); }
    if (o.kind === 'envoy') { const done = send(land(s), s, o.from, o.to, news); return typeof done === 'string' ? no(done) : yes(done); }
    if (o.kind === 'recall') { const done = recall(land(s), s, o.envoy); return typeof done === 'string' ? no(done) : yes(done); }
    if (o.kind === 'answer') { const done = answer(land(s), s, o.envoy, o.yes, news); return typeof done === 'string' ? no(done) : yes(done); }
    if (o.kind === 'offer') { const done = offer(land(s), s, o.envoy, o.terms, news); return typeof done === 'string' ? no(done) : yes(done); }
    if (o.kind === 'parley') { const done = parley(land(s), s, o.heir, o.say, news); return typeof done === 'string' ? no(done) : yes(done); }
    if (o.kind === 'honor') { const done = honor(land(s), s, o.heir, news); return typeof done === 'string' ? no(done) : yes(done); }
    const a = own(s, o.army);
    if (typeof a === 'string') return no(a);
    if (o.kind === 'stand') {
      if (o.on === !!a.stand) return no(o.on ? `The ${a.name} is holding its ground already.` : `The ${a.name} was not told to hold its ground.`);
      return yes(withArmy(s, a.id, o.on ? { stand: true, goal: null, joins: null } : { stand: false }));
    }
    if (o.kind === 'halt') return a.goal || a.boards !== undefined ? yes(withArmy(s, a.id, { goal: null, joins: null })) : no(`The ${a.name} has no march to stop.`);
    if (o.kind === 'camp') { const done = camp(land(s), s, a, o.place, o.builds, news); return typeof done === 'string' ? no(done) : yes(done); }
    if (o.to === a.hex) return no(`The ${a.name} already stands there.`);
    const wrong = land(s).noGround(o.to);
    if (wrong) return no(wrong);
    const next = walk(land(s), s, a, o.to, news);
    return next ? yes(withArmy(next, a.id, { joins: null })) : no(noWay(land(s), s, a, o.to, news));
  }

  return {
    newGame: o => fit(newGame(bare, o)),
    open: fit,
    apply,
    sight: s => sight(land(s), fitMen(s)),
    ground: s => ground(land(s), s),
    groundFrom: (s, army, hex) => ground(land(s), s, { army, hex }),
    canAttack(given, army, foe) {
      const s = fit(given), a = own(s, army), at = armyById(s, foe);
      if (typeof a === 'string') return a;
      if (!at || !sight(land(s), s).has(foe)) return 'That army is no more.';
      if (!enemies(a.faction, at.faction)) return `The ${at.name} is one of your own.`;
      if (atPeace(s, a.faction, at.faction)) return `You are at peace with ${FACTION_NAMES[at.faction]}. Declare war first.`;
      // Whoever comes out to fight is the largest army in that hex, or all who are in the city together.
      const side = sideOf(land(s), s, strongest(s.armies.filter(x => x.hex === at.hex))!);
      return !farBigger(asOne(side), a) || outnumbered(land(s), s, a, side);
    },
    canTake(given, army, place) {
      const s = fit(given), a = own(s, army), p = land(s).placeById.get(place);
      if (typeof a === 'string') return a;
      if (!p || (p.kind === 'town' && !ground(land(s), s).known.has(p.hex))) return 'There is no such place.';
      if (holderOf(s, p) === a.faction) return `${p.name} is yours already.`;
      if (atPeace(s, a.faction, holderOf(s, p))) return `You are at peace with ${FACTION_NAMES[holderOf(s, p)]}. Declare war first.`;
      // The armies in it and the garrison fight together. He is told of them only when he sees the place.
      const host = eyes(land(s), s)(p.hex) ? strongest(s.armies.filter(x => x.hex === p.hex && enemies(x.faction, a.faction))) ?? (garrisonOf(s, p.id).length ? asArmy(s, p) : undefined) : undefined;
      const side = host && sideOf(land(s), s, host);
      return !side || !farBigger(asOne(side), a) || outnumbered(land(s), s, a, side);
    },
    places: s => places(land(s), knowWalls(land(s), fitMen(s))),
    camps(given, army, place) { const s = fit(given), a = own(s, army), p = land(s).placeById.get(place); return typeof a === 'string' || !p ? null : camps(land(s), s, a, p); },
    paved: s => new Set(land(s).paved),
    holds: (s, army) => holds(land(s), fitMen(s), army),
    reach: (s, army) => reach(land(s), fitMen(s), army),
    plan: (s, army, to) => plan(land(s), fitMen(s), army, to),
    battleArmies: s => battleArmies(land(s), fit(s)),
    battleWalls,
    battleSite: s => battleSite(world, s),
    settling: s => settling(land(s), fitMen(s)),
    withdrawing: s => withdrawing(land(s), fit(s)),
    leader: leaderOf,
    realm(given) { const s = withEconomy(land(given), fitMen(given)); return { ...realm(land(s), s), idle: idlePlaces(land(s), s) }; },
    city: (s, place) => city(land(s), withEconomy(land(s), fitMen(s)), place),
    summary: s => ({ faction: peopleOf(s.player), ...(s.heir && { heir: s.heir }), turn: s.turn, regions: Object.values(s.regions).filter(f => f === s.player).length, won: s.won, lost: s.lost, ...((s.victory || isOut(s, s.player)) && { ended: isOut(s, s.player) ? 'lost' as const : 'won' as const }) }),
    forces: s => forces(land(s), fitMen(s)),
    standing: s => standing(land(s), s),
    sites: s => sites(land(s), withEconomy(land(s), fitMen(s)), ground(land(s), s).known),
    refused: (s, o, reason) => refused(land(s), s, o, reason),
    hash: hashState,
    sea: {
      fleets: s => fleets(land(s), s),
      reach: (s, fleet) => reachBySea(land(s), s, fleet),
      plan: (s, fleet, to) => planVoyage(land(s), s, fleet, to),
      storm: (s, fleet) => stormHere(land(s), s, fleet),
      refuge: (s, fleet) => refuge(land(s), s, fleet),
      battle: s => setup(land(s), s),
      settling: s => seaSettling(s),
      lanes: s => tradeRoads(land(s), withEconomy(land(s), s), 'lanes'),
      ships: allShips,
      harbors: s => harbors(land(s), withEconomy(land(s), s), ground(land(s), s).known),
      passages: s => land(s).water.passages.map(p => ({ id: p.id, name: p.name, hex: p.hex, holder: holdsPort(s, p.port) })),
    },
    diplomacy: { stance: (s, a, b) => stanceOf(s, a, b), relations: s => relations(land(s), fitMen(s)), envoys: s => envoyViews(land(s), s), route: (s, to) => route(land(s), s, to), canOffer: (s, envoy, terms) => canOffer(land(s), s, envoy, terms) },
    trade: { chain: s => chain(land(s), withEconomy(land(s), fitMen(s))), caravans: s => viewCaravans(land(s), withEconomy(land(s), s)), roads: s => tradeRoads(land(s), withEconomy(land(s), s)), buying: s => buysMetal(s, s.player), idle: s => idle(land(s), withEconomy(land(s), s)), partners: s => partners(land(s), withEconomy(land(s), s)) },
  };
};
