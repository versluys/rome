// Eric's paintings of the three heirs.
import cassorFace from '../../assets/paintings/cassor-face.webp';
import livaraFace from '../../assets/paintings/livara-face.webp';
import tavianFace from '../../assets/paintings/tavian-face.webp';
import cassor from '../../assets/paintings/cassor.webp';
import livara from '../../assets/paintings/livara.webp';
import tavian from '../../assets/paintings/tavian.webp';
import type { HeirId } from '../shared/campaign';

export const HEIR_PICTURES: Readonly<Record<HeirId, string>> = { tavian, livara, cassor };

/** Their faces, cut small: for the row under the peoples in a new game, and beside their letters. */
export const FACES: Readonly<Record<HeirId, string>> = { tavian: tavianFace, livara: livaraFace, cassor: cassorFace };
