import type { SledovanaZasilka } from './types';

/** Kolik dní smí zásilka ležet na výdejně a být na cestě, než je to na zavolání */
export const LEZI_DNI = 4;
export const CESTA_DNI = 7;

/** Čas z hlášky dopravce: ISO, nebo česky „29. 12. 2026 14:05". Nula = nečitelný. */
export function casStavu(text: string): number {
  const cz = String(text ?? '').match(/(\d{1,2})\.\s*(\d{1,2})\.\s*(\d{4})(?:\D+(\d{1,2}):(\d{2}))?/);
  if (cz) return new Date(Number(cz[3]), Number(cz[2]) - 1, Number(cz[1]), Number(cz[4] ?? 12), Number(cz[5] ?? 0)).getTime();
  const t = Date.parse(String(text ?? ''));
  return Number.isFinite(t) ? t : 0;
}

/** Proč se má zákazníkovi zavolat — nebo prázdno, když je zásilka v pořádku. */
export function potrebujeZavolat(z: Pick<SledovanaZasilka, 'faze' | 'stavKdy' | 'vytvoreno'>, ted = Date.now()): string {
  const dni = (od: number) => (od > 0 ? Math.floor((ted - od) / 86_400_000) : 0);
  if (z.faze === 'problem') return 'vrací se nebo má problém';
  if (z.faze === 'ready') {
    const n = dni(casStavu(z.stavKdy));
    return n >= LEZI_DNI ? `leží na výdejně ${n} dní` : '';
  }
  if (z.faze === 'transit') {
    const n = dni(casStavu(z.vytvoreno));
    return n >= CESTA_DNI ? `na cestě už ${n} dní` : '';
  }
  return '';
}
