// Eric's paintings of who leads the three other peoples, cut small: on their cards under Treaties. Aquilar has its heirs.
import cyran from '../../assets/paintings/cyran-face.webp';
import sengorix from '../../assets/paintings/sengorix-face.webp';
import temukles from '../../assets/paintings/temukles-face.webp';
import type { SideId } from '../shared/campaign';

export const LEADERS: Readonly<Partial<Record<SideId, string>>> = { basin: temukles, southland: cyran, cascadia: sengorix };
