// The faces of generals, cut small from Eric's paintings: in the list of generals and on the army's panel on the map.
// The key is the name without the rank. A general without a painting has none here, and keeps the star.
import aurelio from '../../assets/paintings/aurelio-face.webp';
import bahram from '../../assets/paintings/bahram-face.webp';
import cassor from '../../assets/paintings/cassor-face.webp';
import kallias from '../../assets/paintings/kallias-face.webp';
import leonor from '../../assets/paintings/leonor-face.webp';
import livara from '../../assets/paintings/livara-face.webp';
import lucia from '../../assets/paintings/lucia-face.webp';
import marcelo from '../../assets/paintings/marcelo-face.webp';
import saran from '../../assets/paintings/saran-face.webp';
import segomar from '../../assets/paintings/segomar-face.webp';
import sigrun from '../../assets/paintings/sigrun-face.webp';
import soraya from '../../assets/paintings/soraya-face.webp';
import tavian from '../../assets/paintings/tavian-face.webp';
import theron from '../../assets/paintings/theron-face.webp';
import torvald from '../../assets/paintings/torvald-face.webp';

/** The first three generals of each people (`GENERALS` in src/data/officers.ts). */
export const GENERAL_FACES: Readonly<Record<string, string>> = {
  Aurelio: aurelio, Marcelo: marcelo, Lucia: lucia,
  Theron: theron, Saran: saran, Kallias: kallias,
  Bahram: bahram, Leonor: leonor, Soraya: soraya,
  Torvald: torvald, Segomar: segomar, Sigrun: sigrun,
};
const ALL: Readonly<Record<string, string>> = { ...GENERAL_FACES, Tavian: tavian, Livara: livara, Cassor: cassor };
/** The painting of whoever has this name, "General Aurelio". Undefined for a captain, and for a general without one. */
export const faceOf = (name: string): string | undefined => { const n = /^General (\w+)$/.exec(name)?.[1]; return n !== undefined && Object.hasOwn(ALL, n) ? ALL[n] : undefined; };
