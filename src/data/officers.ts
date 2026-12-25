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
 */
export const GENERALS: Readonly<Record<FactionCode, readonly string[]>> = {
  valley: ['Aurelio', 'Marcelo', 'Octavio', 'Silvano', 'Fabiano', 'Leandro', 'Horacio', 'Adriano', 'Renato', 'Caetano', 'Emilio', 'Valentin'],
  basin: ['Theron', 'Ganzorig', 'Kallias', 'Bayar', 'Xanthos', 'Erden', 'Philon', 'Tomor', 'Aristion', 'Chuluun', 'Androkles', 'Naran'],
  southland: ['Bahram', 'Sandoval', 'Idris', 'Behzad', 'Ximeno', 'Navid', 'Rashid', 'Ibarra', 'Arash', 'Faris', 'Omid', 'Nasir'],
  cascadia: ['Torvald', 'Segomar', 'Hakon', 'Catumar', 'Steinar', 'Litavic', 'Asmund', 'Viridmar', 'Gunnar', 'Cavarin', 'Arnvid', 'Toutomar'],
};
/** Captains after the six officers above, for a faction with many armies. */
export const MORE_CAPTAINS: Readonly<Record<FactionCode, readonly string[]>> = {
  valley: ['Moreno', 'Celso', 'Navarro', 'Ovidio', 'Salazar', 'Tiberio', 'Quintana', 'Marcio'],
  basin: ['Stratos', 'Sukhe', 'Phaidon', 'Tarkan', 'Lykos', 'Mergen', 'Damon', 'Dorzhi'],
  southland: ['Parviz', 'Medina', 'Hamid', 'Olmedo', 'Siavash', 'Yusuf', 'Vidal', 'Jamal'],
  cascadia: ['Drustan', 'Ketil', 'Senovir', 'Eyvind', 'Matugen', 'Styrkar', 'Belenor', 'Sverre'],
};
