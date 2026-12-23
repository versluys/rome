// The officers who take up the banner when a general dies, by faction, in the order they do it. The
// lists are the Lead's draft in the cultural blends Eric set on Dec 21, and his to edit: Aquilar is Latin
// and Spanish, Talassa is Greek and Mongol, Almadena is Persian, Arabian and Spanish, Morivik is Gaulish
// and Norse. Nobody here carries the name of a real Native people or person.
import type { FactionCode } from '../shared/hexmap';

export const OFFICERS: Readonly<Record<FactionCode, readonly string[]>> = {
  valley: ['Captain Valerio', 'Captain Serrano', 'Decurion Lucan', 'Decurion Galvan', 'Decurion Severo', 'Decurion Tacio'],
  basin: ['Captain Nikandros', 'Captain Temur', 'Hipparch Altan', 'Hipparch Menandros', 'Hipparch Sorkan', 'Hipparch Kleitos'],
  southland: ['Captain Farid', 'Captain Zamora', 'Warden Kaveh', 'Warden Salim', 'Warden Alvaro', 'Warden Darian'],
  cascadia: ['Captain Brennic', 'Captain Halvar', 'Champion Orgetan', 'Champion Ulfrik', 'Champion Skarn', 'Champion Vercan'],
};
