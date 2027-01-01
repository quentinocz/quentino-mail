/**
 * Most mezi společným jádrem a Swiftem.
 *
 * `Jadro.swift` vloží do JavaScriptu objekt `host` s pár jednoduchými
 * funkcemi (databáze, klíčenka, soubory, šifry). Co trvá, se volá přes
 * `cekej` a odpověď přijde zpátky funkcí `__hotovo`.
 *
 * Všechno chodí jako text — převod objektů mezi Swiftem a JavaScriptem má
 * u čísel a prázdných hodnot nepříjemná překvapení, JSON ne.
 */
export interface Host {
  sqlAll(sql: string, params: string): string;
  sqlRun(sql: string, params: string): string;
  sqlExec(sql: string): boolean;
  tajneCti(klic: string): string;
  tajneUloz(klic: string, hodnota: string): void;
  tajneKlice(): string;
  soubor(akce: string, cesta: string, data: string): string;
  slozka(): string;
  sifra(akce: string, vstup: string): string;
  zarizeni(): string;
  udalost(kanal: string, data: string): void;
  zapis(text: string): void;
  casovac(id: number, ms: number): void;
  volej(id: number, co: string, args: string): void;
  vysledek(id: number, json: string): void;
}

declare const host: Host;
export const h: Host = host;

let citac = 0;
const cekajici = new Map<number, { ok: (v: any) => void; ne: (e: Error) => void; kousek?: (v: any) => void }>();

/** Dlouhá práce ve Swiftu (síť, okno, AI…) */
export function cekej<T = any>(co: string, ...args: any[]): Promise<T> {
  return new Promise<T>((ok, ne) => {
    const id = ++citac;
    cekajici.set(id, { ok, ne });
    h.volej(id, co, JSON.stringify(args));
  });
}

/** Totéž pro odpověď, která chodí po kouscích: `kousek` dostane vždy celý dosavadní text. */
export function cekejPrubezne<T = any>(co: string, kousek: (v: any) => void, ...args: any[]): Promise<T> {
  return new Promise<T>((ok, ne) => {
    const id = ++citac;
    cekajici.set(id, { ok, ne, kousek });
    h.volej(id, co, JSON.stringify(args));
  });
}

/** Vstup volá Swift: dosavadní část odpovědi na `cekejPrubezne` */
export function kousek(id: number, json: string): void {
  try { cekajici.get(id)?.kousek?.(JSON.parse(json).data); } catch { /* celek dorazí na konci */ }
}

/** Vstup volá Swift: odpověď na `cekej` */
export function hotovo(id: number, json: string): void {
  const one = cekajici.get(id);
  if (!one) return;
  cekajici.delete(id);
  const v = JSON.parse(json);
  if (v.chyba !== undefined) one.ne(new Error(v.chyba)); else one.ok(v.data);
}

/** Rychlá odpověď s možnou chybou uvnitř */
export function rozbal(text: string): any {
  const v = JSON.parse(text);
  if (v.chyba !== undefined) throw new Error(v.chyba);
  return v.data;
}
