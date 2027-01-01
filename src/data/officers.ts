// The officers who take up the banner when a general dies, by faction, in the order they do it. The
// lists are the Lead's draft in the cultural blends Eric set on Dec 21, and his to edit: Aquilar is Latin
// and Spanish, Tallas is Greek and Mongol, Almadena is Persian, Arabian and Spanish, Morivik is Gaulish
// and Norse. Nobody here carries the name of a real Native people or person.
import type { FactionCode } from '../shared/hexmap';

export const OFFICERS: Readonly<Record<FactionCode, readonly string[]>> = {
  valley: ['Captain Valerio', 'Captain Serrano', 'Decurion Lucan', 'Decurion Galvan', 'Decurion Severo', 'Decurion Tacio'],
  basin: ['Captain Nikandros', 'Captain Temur', 'Hipparch Altan', 'Hipparch Menandros', 'Hipparch Sorkan', 'Hipparch Kleitos'],
  southland: ['Captain Farid', 'Captain Zamora', 'Warden Kaveh', 'Warden Salim', 'Warden Alvaro', 'Warden Darian'],
  cascadia: ['Captain Brennic', 'Captain Halvar', 'Champion Orgetan', 'Champion Ulfrik', 'Champion Skarn', 'Champion Vercan'],
};

/**
 * Who leads the armies on the campaign map (#321). A general takes the next name of its faction and keeps it for
 * life, so no name comes back while the list lasts. Also the Lead's draft in the same blends, and Eric's to edit.
 * The first three of each have a painting (src/ui/faces.ts). Men and women both lead (Eric, Jan 1, from his portraits).
 * New names go at the end: a save counts how many of its list are taken.
 */
export const GENERALS: Readonly<Record<FactionCode, readonly string[]>> = {
  valley: ['Aurelio', 'Marcelo', 'Lucia', 'Silvano', 'Fabiano', 'Leandro', 'Horacio', 'Adriano', 'Renato', 'Caetano', 'Emilio', 'Valentin',
    'Octavio', 'Camila', 'Bruno', 'Ignacio', 'Flavia', 'Rodrigo', 'Esteban', 'Claudia', 'Justo', 'Beatriz', 'Maximo', 'Tulio'],
  basin: ['Theron', 'Saran', 'Kallias', 'Bayar', 'Xanthos', 'Erden', 'Philon', 'Tomor', 'Aristion', 'Chuluun', 'Androkles', 'Naran',
    'Ganzorig', 'Ianthe', 'Batu', 'Nikias', 'Oyuna', 'Lysander', 'Temulen', 'Demetrios', 'Chagan', 'Kleio', 'Jochi', 'Zenon'],
  southland: ['Bahram', 'Leonor', 'Soraya', 'Behzad', 'Ximeno', 'Navid', 'Rashid', 'Ibarra', 'Arash', 'Faris', 'Omid', 'Nasir',
    'Sandoval', 'Idris', 'Laleh', 'Farhad', 'Mencia', 'Tariq', 'Roxana', 'Gaspar', 'Mahsa', 'Rostam', 'Elvira', 'Khalid'],
  cascadia: ['Torvald', 'Segomar', 'Sigrun', 'Catumar', 'Steinar', 'Litavic', 'Asmund', 'Viridmar', 'Gunnar', 'Cavarin', 'Arnvid', 'Toutomar',
    'Hakon', 'Astrid', 'Cingetor', 'Ragnar', 'Veleda', 'Halfdan', 'Ingrid', 'Vindorix', 'Leif', 'Solveig', 'Sedullo', 'Thora'],
};
/** Captains after the six officers above, for a faction with many armies. */
export const MORE_CAPTAINS: Readonly<Record<FactionCode, readonly string[]>> = {
  valley: ['Moreno', 'Celso', 'Navarro', 'Ovidio', 'Salazar', 'Tiberio', 'Quintana', 'Marcio'],
  basin: ['Stratos', 'Sukhe', 'Phaidon', 'Tarkan', 'Lykos', 'Mergen', 'Damon', 'Dorzhi'],
  southland: ['Parviz', 'Medina', 'Hamid', 'Olmedo', 'Siavash', 'Yusuf', 'Vidal', 'Jamal'],
  cascadia: ['Drustan', 'Ketil', 'Senovir', 'Eyvind', 'Matugen', 'Styrkar', 'Belenor', 'Sverre'],
};
