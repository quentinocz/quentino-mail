import { encrypt, decrypt } from './secure';

/**
 * Hesla ke schránkám a přístupy k Instagramu — kde a jak leží.
 *
 * Na Macu jsou zašifrovaná přímo ve sloupci tabulky. Na iPhonu leží
 * v systémové klíčence a ve sloupci je jen značka. Záloha i trezor
 * běží na obou zařízeních tentýž kód, proto se k heslům chodí výhradně
 * tudy; telefon má místo tohohle souboru svou podobu
 * (`src/telefon/nahrady/hesla.ts`).
 */
export type DruhHesla = 'posta' | 'ig';

/** Čitelné heslo; prázdno, když není nebo nejde rozšifrovat. */
export function precti(_druh: DruhHesla, _kdo: string, sloupec: string | null | undefined): string {
  if (!sloupec) return '';
  try { return decrypt(sloupec); } catch { return ''; }
}

/** Uloží heslo a vrátí, co patří do sloupce. Prázdné heslo je prázdný sloupec. */
export function doSloupce(druh: DruhHesla, _kdo: string, heslo: string): string {
  // U pošty se i prázdné heslo šifruje, ať sloupec nese vždy stejný tvar
  if (!heslo) return druh === 'posta' ? encrypt('') : '';
  return encrypt(heslo);
}
