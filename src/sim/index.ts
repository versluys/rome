// Public API of the battle simulation. Render, UI and tests import from here only.
// battle.ts is still untyped (ported from the Battle Sandbox), so the cast below is the
// single place where its shape is asserted to match the contract in src/shared/battle.ts.
import type { SimApi } from '../shared/battle';
import { SIM as impl } from './battle';

export const SIM = impl as unknown as SimApi;

/** Cuts `BattleConfig.ground` out of a battlefield file. The battle's field is 2 * SIM.HALF metres across. */
export { cutGround } from './ground';
export type { FieldBox, FieldGrid } from './ground';
/** Whether a unit's name is a plural, or that of one man, for the verb after it. */
export { oneMan, plural } from './names';
