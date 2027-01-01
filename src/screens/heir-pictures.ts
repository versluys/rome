// Eric's paintings of the three heirs.
import cassor from '../../assets/paintings/cassor.webp';
import livara from '../../assets/paintings/livara.webp';
import tavian from '../../assets/paintings/tavian.webp';
import type { HeirId } from '../shared/campaign';

export const HEIR_PICTURES: Readonly<Record<HeirId, string>> = { tavian, livara, cassor };
