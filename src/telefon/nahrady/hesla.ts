import { h } from '../most';
import type { DruhHesla } from '../../main/hesla';

/** Podoba `src/main/hesla.ts` pro telefon: hesla leží v klíčence. */
const klic = (druh: DruhHesla, kdo: string) => (druh === 'posta' ? `mail-pass-${kdo}` : `ig-token-${kdo}`);

export const precti = (druh: DruhHesla, kdo: string, _sloupec?: string | null): string => h.tajneCti(klic(druh, kdo));

export function doSloupce(druh: DruhHesla, kdo: string, heslo: string): string {
  if (heslo) h.tajneUloz(klic(druh, kdo), heslo);
  return 'keychain';
}
