/**
 * Místo, kde se tisk na telefonu liší od počítače.
 *
 * Na Macu je prázdné (`null`). V jádru pro iPhone ho `telefon-bundle.mjs`
 * vymění za `src/telefon/nahrady/tiskTelefon.ts` — AirPrint, Bluetooth
 * a vykreslení PDF v rozhraní místo skrytého okna a `lp`.
 */
export interface TiskTelefon {
  /** Přípona nastavení, která na telefonu platí zvlášť (tiskárny, načatý arch, historie) */
  pripona: string;
  /** Funkce tiskového procesu (`rastr`, `rozdel`, `bleTiskni`) */
  zavolej<T>(fn: string, ...args: unknown[]): Promise<T>;
  tiskarny(): { nazev: string; popis: string; vychozi: boolean; stitkova: boolean }[];
  /** PDF na tiskárnu; bez `tiskarna` ukáže tiskový dialog. `false` = člověk tisk zrušil */
  tiskniPdf(pdf: Buffer, o: { tiskarna: string; kopie: number; oboustranne?: boolean; nazev: string }): Promise<boolean>;
  /** Uložit nebo poslat dál (systémová nabídka sdílení) */
  sdilej(pdf: Buffer, nazev: string): Promise<boolean>;
  bleHledej(): Promise<{ id: string; nazev: string; sluzba: string } | null>;
  bleVyber(id: string): void;
  /** Faktura z administrace v přihlášeném okně */
  stahni(url: string): Promise<{ status: number; type: string; body: Buffer }>;
  /** Štítek nebo faktura, kterou už má Mac (sdílená složka) */
  zeSdilene(druh: 'stitky' | 'faktury', jmeno: string): Buffer | null;
}

export const telefon = null as TiskTelefon | null;
