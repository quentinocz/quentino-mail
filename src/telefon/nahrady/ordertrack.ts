import { cekej } from '../most';
import type { CarrierId, ShipmentEvent } from '../../shared/types';
/** Stránky ostatních dopravců čte Swift (OrderTrack.swift) — nejdřív prosté stažení, pak i s JavaScriptem */
export const readShipmentStatus = (id: CarrierId, cislo: string, url: string, sJs = false, _znovu = false): Promise<ShipmentEvent | null> =>
  (sJs ? cekej('zasilka', id, cislo, url) : Promise.resolve(null));
