// The contract between the simulation and everything that draws or controls it.
// Owned by the Lead. Render / UI code imports from here, never from src/sim/ directly.
// Change this file in its own PR, before any Sim or Render work that depends on the change.
//
// Public surface (see docs/sim-spec.md for behavior):
//   SIM.init({ seed? })            -> new battle state S. Same seed + same orders = same battle.
//   SIM.step(dt)                   -> advance one fixed tick (dt = SIM.DT, 1/30 s)
//   SIM.S                          -> current state: units, soldiers, proj, events, over, winner, str
//   SIM.H(x, z)                    -> terrain height in metres
//   SIM.DT, SIM.HALF, SIM.TYPES, SIM.ARMIES
//   Orders: orderMove, orderAttack, orderHalt, setRun, setFire, setSkirm, setGuard,
//           setLoose, setSpecial, setWidth, turnUnits, setGroup, applyPreset, captainRally
//   Queries: unitAmmo(u), active(u)
//
// Rule: callers may READ anything on SIM.S but must only CHANGE it through the order functions.

export { SIM } from '../sim/sim.js';
