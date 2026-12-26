// Public entry points for the battle view and the campaign map. The listening page is src/audio/listen/, loaded on its own.
export { startBattleSound, type BattleSound } from './battle';
export { startMapSound, type MapSound } from './map';
export type { Books, Cover, MapView, Mover } from './map-listener';
