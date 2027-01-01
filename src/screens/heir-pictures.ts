// Eric's paintings of the three heirs. The painting that stands for Aquilar is of Livara.
import aquilar from '../../assets/paintings/aquilar.webp';
import cassor from '../../assets/paintings/cassor.webp';
import tavian from '../../assets/paintings/tavian.webp';
import type { HeirId } from '../shared/campaign';

export const HEIR_PICTURES: Readonly<Record<HeirId, string>> = { tavian, livara: aquilar, cassor };
