import { storedTree } from '../ptrans/categories';
import { getDb } from '../db';

/**
 * Zařazení článku při importu do Upgates.
 *
 * Patrik (23. 12.): „aby se v souboru k importu článku automaticky
 * nastavilo zobrazení v obou kategoriích — na hlavní stránce i na
 * stránce článků". Import páruje kategorie podle **kódu**. Hlavní stránka
 * (Homepage) ale v exportu článku z Upgates kód nemá, jen název — proto se
 * kód hledá:
 *  1. v exportu kategorií (stránka typu `homepage`, případně podle názvu),
 *  2. v článcích převzatých z e-shopu (jejich `<CATEGORY>` u stejného názvu).
 * Když se nenajde, jde kategorie tak, jak ji vyváží sám e-shop (jen název
 * „Homepage"), a export to řekne.
 */
export interface Zarazeni { code?: string; name: string; primary?: boolean; position?: number }

const HOMEPAGE = /^(homepage|hlavn[ií] str[aá]nka|[uú]vodn[ií] str[aá]nka|home)$/i;

function slozeny(text: string): string {
  return String(text ?? '').trim().toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
}

/** Kód kategorie ze stromu kategorií e-shopu. */
function kodZeStromu(name: string): string {
  const tree = storedTree();
  if (!tree) return '';
  if (HOMEPAGE.test(name.trim())) {
    const home = tree.items.find(one => /homepage/i.test(String(one.type ?? '')) && one.code);
    if (home) return home.code;
  }
  const hledany = slozeny(name);
  const shoda = tree.items.find(one => one.code && Object.values(one.names).some(n => slozeny(n) === hledany));
  return shoda?.code ?? '';
}

/** Kód kategorie z článků převzatých z e-shopu (jejich původní XML). */
function kodZClanku(name: string): string {
  const hledany = slozeny(name);
  const rows = getDb().prepare("SELECT raw_xml FROM art_articles WHERE raw_xml IS NOT NULL AND raw_xml LIKE '%<CATEGORY>%'")
    .all() as { raw_xml: string }[];
  for (const row of rows) {
    for (const kus of row.raw_xml.split('<CATEGORY>').slice(1)) {
      const blok = kus.split('</CATEGORY>')[0];
      const code = /<CODE>([^<]*)<\/CODE>/.exec(blok)?.[1]?.trim() ?? '';
      const nazev = /<NAME>(?:<!\[CDATA\[)?([\s\S]*?)(?:\]\]>)?<\/NAME>/.exec(blok)?.[1] ?? '';
      if (code && slozeny(nazev) === hledany) return code;
    }
  }
  return '';
}

/**
 * Kategorie pro `<CATEGORIES>`: doplněný kód, kde se dá zjistit, a název
 * hlavní stránky tak, jak ho píše e-shop („Homepage").
 */
export function zarazeniProImport(list: Zarazeni[]): { kategorie: Zarazeni[]; bezKodu: string[] } {
  const bezKodu: string[] = [];
  const kategorie = list
    .filter(cat => String(cat?.name ?? '').trim() || String(cat?.code ?? '').trim())
    .map(cat => {
      const name = String(cat.name ?? '').trim();
      let code = String(cat.code ?? '').trim();
      if (!code && name) {
        try { code = kodZeStromu(name) || kodZClanku(name); } catch { code = ''; }
      }
      if (!code) bezKodu.push(name);
      return { ...cat, code, name: HOMEPAGE.test(name) ? 'Homepage' : name };
    });
  return { kategorie, bezKodu };
}

export const __test = { HOMEPAGE };
