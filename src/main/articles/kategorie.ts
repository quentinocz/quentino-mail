import { categoryTree, refreshCategories, storedTree, CATEGORY_FEED_KEY } from '../ptrans/categories';
import { getSetting } from '../db';
import { getArticleSettings, domainFor } from './store';
import type { ArticleCategory } from '../../shared/types';

/**
 * Kategorie e-shopu pro odkazy z článku.
 *
 * Patrik (23. 12.): „přidat do článku i odkazy na kategorie, které by
 * aplikace mohla sama znát z feedu, ideálně ve všech jazycích, aby
 * uživatel jen vybral ze stromu kategorií". Strom je z exportu kategorií
 * (stejný jako u Nového produktu) a adresa stránky je v něm u každého
 * jazyka (`<URL>`, případně koncovka `<SEO_URL>`).
 *
 * Kódy jazyků: články mají `cz`, Upgates někde `cs` — bere se obojí.
 */

/** Typy stránek, na které se z článku odkazovat nedá nebo nemá smysl */
const NE = new Set(['url', 'contact', 'contactmenu', 'homepage']);

function klice(lang: string): string[] {
  return lang === 'cz' ? ['cz', 'cs'] : lang === 'cs' ? ['cs', 'cz'] : [lang];
}

/** Plná adresa: z exportu, jinak doména trhu + cesta nebo koncovka. */
export function adresaKategorie(
  lang: string, urls: Record<string, string> = {}, seoUrls: Record<string, string> = {},
  domena = domainFor(lang)
): string {
  const plna = (raw: string) => {
    const v = String(raw ?? '').trim();
    if (!v) return '';
    if (/^https?:\/\//i.test(v)) return v;
    if (!domena) return '';
    return `${domena.replace(/\/+$/, '')}/${v.replace(/^\/+/, '')}`;
  };
  for (const k of klice(lang)) if (urls[k]) return plna(urls[k]);
  for (const k of klice(lang)) if (seoUrls[k]) return plna(seoUrls[k]);
  return '';
}

export async function articleCategories(refresh = false): Promise<{
  items: ArticleCategory[];
  at: string;
  /** Proč strom chybí nebo je bez adres — věta pro rozhraní */
  pozor: string;
}> {
  const s = getArticleSettings();
  const zdroj = s.sourceLang || 'cz';
  const langs = s.languages.filter(l => l.enabled).map(l => l.code);
  const maAdresu = !!(getSetting(CATEGORY_FEED_KEY, '') ?? '').trim();
  let pozor = '';
  let tree = null as Awaited<ReturnType<typeof categoryTree>> | null;
  try {
    tree = refresh ? await refreshCategories(zdroj) : storedTree(zdroj);
    /*
     * Strom uložený starší verzí aplikace adresy nemá (dřív se četly jen
     * názvy) — jednou se proto stáhne znovu.
     */
    const bezAdres = !!tree && !tree.items.some(one => Object.keys(one.urls ?? {}).length
      || Object.keys(one.seoUrls ?? {}).length);
    if ((!tree || bezAdres) && !refresh && maAdresu) tree = await refreshCategories(zdroj);
  } catch (e: any) {
    pozor = e.message;
    tree = tree ?? storedTree(zdroj);
  }
  if (!tree) {
    return {
      items: [], at: '',
      pozor: pozor || (maAdresu ? 'Kategorie se nepodařilo načíst.'
        : 'Chybí adresa exportu kategorií — doplň ji v Nastavení → Produkty (stejná jako u Nového produktu).')
    };
  }
  const items: ArticleCategory[] = tree.items
    .filter(one => one.active && !NE.has(String(one.type ?? '').toLowerCase()))
    .map(one => {
      const urls: Record<string, string> = {};
      for (const lang of langs) {
        const url = adresaKategorie(lang, one.urls ?? {}, one.seoUrls ?? {}, domainFor(lang, s));
        if (url) urls[lang] = url;
      }
      const name = klice(zdroj).map(k => one.names[k]).find(Boolean)
        || Object.values(one.names)[0] || one.code;
      return {
        code: one.code, id: one.id, depth: one.depth, path: one.path, name,
        type: one.type, holdsProducts: one.holdsProducts, urls
      };
    });
  if (!pozor && items.length && !items.some(one => Object.keys(one.urls).length)) {
    pozor = 'Export kategorií neobsahuje adresy stránek — odkazy bude potřeba doplnit ručně.';
  }
  return { items, at: tree.at, pozor };
}

export const __test = { adresaKategorie, klice };
