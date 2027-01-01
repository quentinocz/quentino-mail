/**
 * Jedna objednávka jednou.
 *
 * Tabulka objednávek má klíč kód + trh a tatáž objednávka bývá ve feedu
 * dvou trhů — tedy ve dvou řádcích. Kdo bere objednávky podle kódu, dostane
 * ji dvakrát: dva řádky v Balení, dvě faktury v PDF a hlavně **dvě zásilky
 * u dopravce**. Každé takové místo proto prochází tudy.
 *
 * Platí řádek s novějším stavem, při shodě ten s víc údaji o položkách.
 */
const t = (x: unknown) => String(x ?? '');
const kdy = (r: any) => t(r.updated_at ?? r.updatedAt) || t(r.created_at ?? r.createdAt);
const obsah = (r: any) => (typeof r.items_json === 'string' ? r.items_json.length : JSON.stringify(r.items ?? []).length);
const kod = (r: any) => t(r.code).replace(/^0+/, '');

export function jednou<T>(rows: T[]): T[] {
  const nej = new Map<string, T>();
  for (const r of rows) {
    const k = kod(r);
    const ma = k ? nej.get(k) : undefined;
    if (!k || !ma) { nej.set(k || `bez-${nej.size}`, r); continue; }
    if (kdy(r) > kdy(ma) || (kdy(r) === kdy(ma) && obsah(r) > obsah(ma))) nej.set(k, r);
  }
  return [...nej.values()];
}

/**
 * Čísla, pod kterými jsou dvě **různé** objednávky (jiný zákazník). Takové
 * číslo se dopravci samo nepošle — balík by mohl jet někomu jinému.
 */
export function sporne(rows: any[]): Set<string> {
  const kdo = new Map<string, string>();
  const out = new Set<string>();
  for (const r of rows) {
    const osoba = (t(r.email) || t(r.name)).trim().toLowerCase();
    const bylo = kdo.get(kod(r));
    if (bylo === undefined || !bylo) kdo.set(kod(r), osoba);
    else if (osoba && bylo !== osoba) out.add(t(r.code));
  }
  return out;
}
export const SPORNE = 'pod tímhle číslem jsou dvě různé objednávky — podej ji ručně u dopravce';
