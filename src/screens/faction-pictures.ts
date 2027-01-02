// Eric's pictures of the four peoples: the land each is at home in, and its emblem.
import emblemAlmadena from '../../assets/paintings/emblem-almadena.webp';
import emblemAquilar from '../../assets/paintings/emblem-aquilar.webp';
import emblemMorivik from '../../assets/paintings/emblem-morivik.webp';
import emblemTallas from '../../assets/paintings/emblem-tallas.webp';
import landAlmadena from '../../assets/paintings/land-almadena.webp';
import landAquilar from '../../assets/paintings/land-aquilar.webp';
import landMorivik from '../../assets/paintings/land-morivik.webp';
import landTallas from '../../assets/paintings/land-tallas.webp';
import type { FactionCode } from '../shared/hexmap';

/** Wide, and calm on the left, where words can lie on it. */
export const LANDS: Readonly<Record<FactionCode, string>> = { valley: landAquilar, basin: landTallas, southland: landAlmadena, cascadia: landMorivik };
/** Round, with nothing around it. */
export const EMBLEMS: Readonly<Record<FactionCode, string>> = { valley: emblemAquilar, basin: emblemTallas, southland: emblemAlmadena, cascadia: emblemMorivik };
