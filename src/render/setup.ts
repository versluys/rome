// What a battle is fought with: the armies and seed, the side the player commands, and how each side
// looks. The sandbox at `/` uses SANDBOX. The campaign makes its own (src/render/campaign/fight.ts, #253).
import { SIM } from '../sim';
import type { BattleConfig, Side } from '../shared/battle';
import type { BattleSite, SideId } from '../shared/campaign';
import type { BattleResult } from './campaign/outcome';
import { ARMY_FACTION } from './style/palettes';
import type { FactionId } from './style';
import { siegeSetup } from './siege/setup';
import { passSetup } from './land/pass';
import { bigArmies, bigAsked, type BigConfig } from './big';
import { ELITE, eliteArmies, elitesAsked } from './elite-trial';

export interface BattleSetup {
  /** The side the player commands. The other side is the AI's. */
  readonly me: Side;
  /** The faction each side fights for, which gives it its men and its colors. */
  readonly factions: readonly [FactionId, FactionId];
  /** Whose colors they wear, where that is not their people's: the heirs of Aquilar (#419). */
  readonly banners?: readonly [SideId, SideId];
  /** Each army's name on the results screen and in the legend. */
  readonly names: readonly [string, string];
  /** Armies and seed of the next battle. The sandbox takes a fresh seed each time. */
  config(): BattleConfig;
  /** The real ground it is fought on (#229). Missing or null means the open field, and so does ground that will not load. */
  readonly site?: BattleSite | null;
  /** A grand battle, for testing (#369): men a side. Begin battle then hands the player's army to the AI too, until he takes it back. */
  readonly grand?: number;
  /** The elite each side leads, in the battle to try them in (#359). */
  readonly elites?: readonly [string, string];
  /** The battle for a narrow pass (src/render/land/pass.ts). */
  readonly pass?: true;
  /** Only in a campaign battle. */
  readonly campaign?: CampaignBattle;
}

/** One side on the first card, in facts: "Second Aquilar army", "260 men", "Attacks from the south. Yours." In a city `who` may be several. */
export interface BattleSideWords { readonly who: readonly { readonly name: string; readonly men: string }[]; readonly stand: string }

export interface CampaignBattle {
  /** Heading of the first card: "Battle at Yuba". */
  readonly title: string;
  /** The two armies, side 0 first. */
  readonly sides: readonly [BattleSideWords, BattleSideWords];
  /** What he loses if he is beaten, or nothing. */
  readonly warning: string;
  /** What the battle decides and what Begin battle does, for the tooltip of the card's mark. */
  readonly help: string;
  /** The Menu button, and Escape when there is nothing left to close. */
  menu(): void;
  /** The battle is decided. Called once, on the very tick, before anything more can happen on the field. */
  decided(result: BattleResult): void;
  /** The player has read the results. */
  leave(): void;
}

// ?seed=123 replays a specific battle; otherwise each battle gets a fresh seed.
const urlSeed = typeof location === 'undefined' ? 0 : Number(new URLSearchParams(location.search).get('seed'));
const newSeed = (): number => urlSeed || ((Math.random() * 4294967296) >>> 0);

export const SANDBOX: BattleSetup = {
  me: 0, factions: ARMY_FACTION, names: [SIM.ARMIES[0]!.name, SIM.ARMIES[1]!.name],
  config: () => ({ seed: newSeed() }),
};

/** The sandbox's battle, or with `?big=5000` a grand battle of its two armies (#369), or with `?elite=aquilar,tallas` one with an elite on each side (#359). */
export function sandboxSetup(): BattleSetup {
  const men = bigAsked(location.search);
  if (!men) {
    const who = elitesAsked(location.search); if (!who) return passSetup(siegeSetup(SANDBOX, location.search), location.search);
    const armies = eliteArmies(who);
    return { ...SANDBOX, factions: who, names: [armies[0].name, armies[1].name], elites: [ELITE[who[0]][0], ELITE[who[1]][0]], config: () => ({ ...SANDBOX.config(), armies }) };
  }
  // As wide a field as they need, if the sim can make one. Otherwise they stand closer together on the one it has.
  const want = bigArmies(SIM.ARMIES, SIM.TYPES, men, SIM.HALF).half; SIM.init({ half: want } as BigConfig);
  const { armies, half } = bigArmies(SIM.ARMIES, SIM.TYPES, men, SIM.HALF, SIM.HALF);
  return { ...SANDBOX, grand: men, config: (): BigConfig => ({ ...SANDBOX.config(), armies, half }) };
}
