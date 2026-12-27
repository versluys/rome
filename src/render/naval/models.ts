// Which model each navy sails (#379).
import type { Navy } from '../../naval';
import type { ShipId } from '../style/ships/fleet';
export const MODEL: Readonly<Record<Navy, ShipId>> = { span: 'span_galley', sunbeak: 'sunbeak', fin: 'fin_boat' };
