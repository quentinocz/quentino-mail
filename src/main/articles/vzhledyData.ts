import type { ArticleBrief, ArticleLook, ArticleLookProduct } from '../../shared/types';
import { getDb } from '../db';
import { proKabinu, extraProKabinu } from '../zkusebna/produkty';
import { produktyRows } from '../zkusebna/store';
import {
  type KabinaKus, druhKusu, kusZExtra, kusZProduktu, mistaKusu, navrhni, obrazekDoSouboru, vykresliVzhledy,
  zapisVzhledu, zkontroluj, type KontrolaVzhledu
} from './vzhledy';

/**
 * Napojení vzhledů z článku na kabinu a e-shop (data, obrázky, náhled).
 * Čisté skládání vzhledů je ve `vzhledy.ts`, tady je to, co sahá do
 * databáze kabiny, do náhledu a na e-shop.
 */

/** Kolik produktů kabiny se prochází — článek sahá i na kusy mimo prvních 400 */
const VSECHNY = 100_000;

/** Produkty článku očima kabiny: co jde na model, co je doplněk, co chybí a proč */
export function kabinaKusy(kody: string[]): { kusy: Map<string, KabinaKus>; info: ArticleLookProduct[] } {
  const chci = new Set(kody.filter(Boolean));
  const kusy = new Map<string, KabinaKus>();
  if (!chci.size) return { kusy, info: [] };
  for (const p of proKabinu(VSECHNY, false, true)) if (chci.has(p.kod)) kusy.set(p.kod, kusZProduktu(p));
  if ([...chci].some(k => !kusy.has(k))) {
    for (const e of extraProKabinu(VSECHNY)) if (chci.has(e.kod) && !kusy.has(e.kod)) kusy.set(e.kod, kusZExtra(e));
  }
  /* Proč kabina produkt nezná (aby se to dalo napravit ve Zkušebně) */
  const radky = new Map(produktyRows().map(r => [r.kod, r]));
  const zFeedu = new Map<string, { title: string; image: string | null; stock: number | null }>();
  try {
    const seznam = [...chci];
    const rows = getDb().prepare(`SELECT code, title, image, stock FROM ptrans_products WHERE code IN (${seznam.map(() => '?').join(',')})`)
      .all(...seznam) as any[];
    for (const r of rows) zFeedu.set(String(r.code), { title: String(r.title ?? ''), image: r.image ?? null, stock: r.stock == null ? null : Number(r.stock) });
  } catch { /* názvy jsou pro člověka, kabina je nepotřebuje */ }

  const info: ArticleLookProduct[] = kody.filter((k, i) => k && kody.indexOf(k) === i).map(kod => {
    const k = kusy.get(kod);
    const f = zFeedu.get(kod);
    if (k) {
      return {
        kod, nazev: k.nazev || f?.title || kod, obrazek: k.obrazek || f?.image || '', vKabine: true, duvod: '',
        druh: druhKusu(k), mista: mistaKusu(k), extra: !!k.extra, veky: k.veky ?? [], vyprodano: !!k.vyprodano
      };
    }
    const r = radky.get(kod);
    const duvod = !r || !r.typ ? 'není zařazený v kabině (Zkušebna → Produkty)'
      : r.kontrola && !r.schvaleno ? 'čeká na kontrolu ve Zkušebně'
        : f?.stock != null && f.stock <= 0 ? 'není skladem'
          : 'v kabině zatím není (chybí vykreslení nebo schválení)';
    return { kod, nazev: f?.title || kod, obrazek: f?.image || '', vKabine: false, duvod, druh: '', mista: [], extra: false, veky: [], vyprodano: false };
  });
  return { kusy, info };
}

export function navrhniVzhledy(kody: string[]): ArticleLook[] {
  const { kusy } = kabinaKusy(kody);
  /* V pořadí produktů článku — první zmíněný kus je první vzhled */
  return navrhni(kody.map(k => kusy.get(k)).filter((k): k is KabinaKus => !!k));
}

export function zkontrolujVzhledy(looks: ArticleLook[]): { id: string; zapis: string; kontrola: KontrolaVzhledu }[] {
  const { kusy } = kabinaKusy([...new Set(looks.flatMap(l => l.kody))]);
  return looks.map(l => ({ id: l.id, zapis: zapisVzhledu(l, kusy), kontrola: zkontroluj(l, kusy) }));
}

/* ---------- náhled v aplikaci ---------- */

let nahled: { url: string; kdy: number } | null = null;

/** Adresa náhledu kabiny v aplikaci (sestavuje se jednou za pár minut — je to celý katalog) */
async function adresaNahledu(): Promise<string> {
  if (nahled && Date.now() - nahled.kdy < 3 * 60_000) return nahled.url;
  const { nahledKabiny } = await import('../zkusebna/index');
  nahled = { url: nahledKabiny().url, kdy: Date.now() };
  return nahled.url;
}

/** Vzhled v náhledu kabiny v aplikaci (jako ho uvidí čtenář po kliknutí) */
export async function nahledVzhledu(look: ArticleLook): Promise<{ url: string; zapis: string }> {
  const { kusy } = kabinaKusy(look.kody);
  const zapis = zapisVzhledu(look, kusy);
  return { url: `${await adresaNahledu()}/index.html?kabina=${encodeURIComponent(zapis)}&kabina_nahled=1`, zapis };
}

/** Malý obrázek vzhledu pro editor (bez nahrání) */
export async function obrazekVzhledu(look: ArticleLook): Promise<{ zapis: string; data: string }> {
  const { kusy } = kabinaKusy(look.kody);
  const zapis = zapisVzhledu(look, kusy);
  const url = await adresaNahledu();
  const r = await vykresliVzhledy([zapis], 600, () => url);
  return { zapis, data: r.get(zapis) ?? '' };
}

/**
 * Obrázky vzhledů na e-shop — před psaním článku.
 *
 * Kreslí se jen vzhledy, u kterých obrázek chybí nebo patří k jinému
 * složení (`obrazek.text` ≠ dnešní zápis). Nahrává se do souborů e-shopu
 * stejně jako fotky do článku; když nahrání nejde (není naučená adresa
 * správce souborů), karta bude bez obrázku a řekne se proč.
 */
export async function pripravObrazky(brief: ArticleBrief, nahrat: (soubory: string[]) => Promise<{ url: string; note: string }[]>):
  Promise<{ looks: ArticleLook[]; zmeneno: boolean; poznamka: string }> {
  const looks = brief.looks ?? [];
  if (!looks.length || brief.includeLooks === false) return { looks, zmeneno: false, poznamka: '' };
  const { kusy } = kabinaKusy([...new Set(looks.flatMap(l => l.kody))]);
  const zapisy = new Map(looks.map(l => [l.id, zapisVzhledu(l, kusy)]));
  const chybi = looks.filter(l => l.kody.length && l.obrazek?.text !== zapisy.get(l.id));
  if (!chybi.length) return { looks, zmeneno: false, poznamka: '' };
  const url = await adresaNahledu();
  const obrazky = await vykresliVzhledy(chybi.map(l => zapisy.get(l.id)!), 900, () => url);
  const soubory: { id: string; soubor: string }[] = [];
  for (const l of chybi) {
    const data = obrazky.get(zapisy.get(l.id)!);
    if (data) soubory.push({ id: l.id, soubor: obrazekDoSouboru(data, l.nazev || l.id) });
  }
  if (!soubory.length) return { looks, zmeneno: false, poznamka: 'Obrázky vzhledů se nepodařilo nakreslit — karty budou bez obrázku.' };
  let nahrane: { url: string; note: string }[] = [];
  try {
    nahrane = await nahrat(soubory.map(s => s.soubor));
  } catch (e: any) {
    return { looks, zmeneno: false, poznamka: `Obrázky vzhledů se nenahrály na e-shop (${e?.message ?? e}) — karty budou bez obrázku.` };
  }
  const nove = looks.map(l => {
    const i = soubory.findIndex(s => s.id === l.id);
    const u = i >= 0 ? nahrane[i]?.url : '';
    return u ? { ...l, obrazek: { text: zapisy.get(l.id)!, url: u } } : l;
  });
  const bez = soubory.length - soubory.filter((_s, i) => nahrane[i]?.url).length;
  return { looks: nove, zmeneno: true, poznamka: bez ? `${bez} obrázků vzhledů se nenahrálo — ty karty budou bez obrázku.` : '' };
}
