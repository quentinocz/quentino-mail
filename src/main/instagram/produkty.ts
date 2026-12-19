/**
 * Příspěvky z produktů a obrázky k nim.
 *
 * Patrik (19. 12.): „využít produktových dat a fotek, například navrhnout
 * příspěvek pro daný produkt nebo skupinu produktů, k nim pomocí GPT
 * vygenerovat i obrázek za využití produktových fotek, případně mít
 * možnost přidat i samotné produktové fotografie".
 *
 * Tři zdroje fotek k produktu, v pořadí, v jakém se hodí:
 *  - **knihovna** fotek produktů — upravené a převedené pro web (plná kvalita),
 *  - **e-shop** — hlavní fotka z feedu (stáhne se, až když se vybere),
 *  - **kabina** — vykreslené vrstvy výrobku (výrobek bez pozadí).
 */
import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import { app, BrowserWindow, nativeImage } from 'electron';
import * as store from './store';
import * as media from './media';
import { proposeOne, acceptOne } from './planner';
import { listProducts, productDetail } from '../products';
import { digestFacts } from '../digest';
import type { IgObrazekVysledek, IgProduktFotka, IgSkupina } from '../../shared/types';

function cacheDir(...cast: string[]): string {
  const dir = path.join(app.getPath('userData'), 'ig-produkty', ...cast);
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}

const kodBezpecny = (kod: string) => String(kod ?? '').trim().replace(/[^\w.-]+/g, '_');

/* ---------- fotky k produktu ---------- */

/** Fotky k produktům — z knihovny, z e-shopu a z kabiny. */
export async function fotkyProduktu(kody: string[]): Promise<IgProduktFotka[]> {
  const out: IgProduktFotka[] = [];
  for (const raw of [...new Set((kody ?? []).map(k => String(k).trim()).filter(Boolean))].slice(0, 12)) {
    const kod = raw.toUpperCase();
    /* Knihovna: nejdřív co je pro web, pak upravené */
    try {
      const fotky = await import('../fotky');
      const d = fotky.detail(kod);
      for (const f of [...d.fotky.web, ...d.fotky.upravene].slice(0, 8)) {
        out.push({ kod, zdroj: 'knihovna', soubor: f.soubor, url: '', nazev: f.nazev, hlavni: !!f.hlavni });
      }
    } catch { /* knihovna nemusí být nastavená */ }
    /* E-shop: hlavní fotka z feedu */
    const p = productDetail(kod);
    if (p?.image) out.push({ kod, zdroj: 'eshop', soubor: '', url: p.image, nazev: p.title?.cz || kod, hlavni: false });
    /* Kabina: vykreslený výrobek bez pozadí */
    try {
      const zk = await import('../zkusebna/store');
      for (const v of zk.vykresleni(kod).filter(r => r.soubor && fs.existsSync(r.soubor) && r.stav !== 'zamitnuto').slice(0, 2)) {
        out.push({ kod, zdroj: 'kabina', soubor: v.soubor, url: '', nazev: `${kod} · kabina`, hlavni: false });
      }
    } catch { /* kabina nemusí mít nic */ }
  }
  return out;
}

/** Fotka jako soubor na disku — z e-shopu se stáhne do mezipaměti. */
export async function mistni(f: IgProduktFotka): Promise<string> {
  if (f.soubor) {
    if (!fs.existsSync(f.soubor)) throw new Error(`Soubor ${path.basename(f.soubor)} už neexistuje.`);
    return f.soubor;
  }
  if (!/^https?:\/\//.test(f.url)) throw new Error('Fotka nemá adresu.');
  const pripona = (/\.(jpe?g|png|webp)(\?|$)/i.exec(f.url)?.[1] ?? 'jpg').toLowerCase();
  const cil = path.join(cacheDir(kodBezpecny(f.kod)),
    `${crypto.createHash('sha1').update(f.url).digest('hex').slice(0, 10)}.${pripona}`);
  if (!fs.existsSync(cil)) fs.writeFileSync(cil, await media.download(f.url));
  return cil;
}

/**
 * Soubor, který Instagram vezme: JPEG nebo PNG. Knihovna má fotky pro web
 * ve WebP — ty se převedou do JPEG vedle do mezipaměti.
 */
function proInstagram(soubor: string, kod: string): string {
  if (/\.(jpe?g|png)$/i.test(soubor)) return soubor;
  const img = nativeImage.createFromPath(soubor);
  if (img.isEmpty()) return soubor;
  const cil = path.join(cacheDir(kodBezpecny(kod)), `${path.basename(soubor).replace(/\.[^.]+$/, '')}.jpg`);
  fs.writeFileSync(cil, img.toJPEG(92));
  return cil;
}

/** Vybrané fotky jako soubory pro příspěvek (JPEG/PNG na disku). */
export async function pripravFotky(polozky: IgProduktFotka[]): Promise<string[]> {
  const out: string[] = [];
  for (const f of (polozky ?? []).slice(0, 10)) out.push(proInstagram(await mistni(f), f.kod));
  return out;
}

/* ---------- příspěvek z produktů ---------- */

/** Produkty skupiny — novinky, nejprodávanější, ležáky, kategorie. */
export function produktySkupiny(skupina: IgSkupina, kategorie = '', kolik = 6): string[] {
  if (skupina === 'bestsellery') {
    const facts = digestFacts(new Date(), 60) as any;
    return (facts?.products ?? []).slice(0, kolik).map((one: any) => String(one.code));
  }
  if (skupina === 'lezaky') {
    const facts = digestFacts(new Date(), 60) as any;
    const prodane = new Set((facts?.products ?? []).map((one: any) => String(one.code)));
    return listProducts({ inStockOnly: true, limit: 120, sort: 'stock' }).items
      .filter(one => !prodane.has(String(one.code))).slice(0, kolik).map(one => one.code);
  }
  if (skupina === 'novinky') {
    /*
     * Novinky: co se naposled založilo v aplikaci (Nový produkt) a už je
     * na e-shopu; když takových není dost, poslední řádky katalogu.
     */
    const out: string[] = [];
    try {
      // eslint-disable-next-line @typescript-eslint/no-var-requires
      const np = require('../ptrans/newproduct/draft');
      const zalozene = (np.listDrafts() as any[]).filter(d => d.state === 'exported' && d.code)
        .sort((a, b) => String(b.exportedAt ?? '').localeCompare(String(a.exportedAt ?? '')));
      for (const d of zalozene) if (productDetail(d.code) && out.length < kolik) out.push(String(d.code));
    } catch { /* bez rozdělaných */ }
    try {
      // eslint-disable-next-line @typescript-eslint/no-var-requires
      const { getDb } = require('../db');
      const rows = getDb().prepare('SELECT code FROM products ORDER BY rowid DESC LIMIT ?').all(kolik * 2) as any[];
      for (const r of rows) if (out.length < kolik && !out.includes(String(r.code))) out.push(String(r.code));
    } catch { /* prázdný katalog */ }
    return out;
  }
  if (skupina === 'kategorie' && kategorie) {
    return listProducts({ category: kategorie, inStockOnly: true, limit: kolik, sort: 'stock' }).items.map(one => one.code);
  }
  return [];
}

function popisProduktu(kod: string): string {
  const p = productDetail(kod);
  if (!p) return `- ${kod}`;
  let kratky = '';
  try {
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    const { fieldValue } = require('../ptrans/store');
    kratky = String(fieldValue(kod, 'cz', 'short') ?? '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 220);
  } catch { /* bez překladů */ }
  return `- ${p.title?.cz || kod} (${kod}), ${p.price?.cz || ''}${p.stock != null ? `, skladem ${p.stock}` : ''}${kratky ? ` — ${kratky}` : ''}`;
}

const NAZVY_SKUPIN: Record<string, string> = {
  novinky: 'novinky', bestsellery: 'to, co se teď nejvíc prodává', lezaky: 'kusy, které leží skladem a nikdo o nich neví',
  kategorie: 'jednu kategorii', vyber: 'vybrané produkty'
};

/**
 * Navrhne příspěvek o produktu nebo skupině a založí ho.
 *
 * Do příspěvku se rovnou dají fotky z knihovny (titulní první), aby
 * nevznikl další „chybí fotka". Vrací číslo příspěvku.
 */
export async function prispevekZProduktu(q: { kody?: string[]; skupina?: IgSkupina; kategorie?: string; prani?: string }):
  Promise<number> {
  const skupina = (q.skupina ?? 'vyber') as IgSkupina;
  const kody = (q.kody?.length ? q.kody : produktySkupiny(skupina, q.kategorie ?? ''))
    .map(k => String(k).trim().toUpperCase()).filter(Boolean).slice(0, 8);
  if (!kody.length) throw new Error('Ve skupině teď nejsou žádné produkty.');
  const prani = [
    kody.length === 1
      ? 'Příspěvek o jednom produktu:'
      : `Příspěvek o skupině produktů (${NAZVY_SKUPIN[skupina] ?? 'výběr'}) — jedno sdělení, které je spojuje:`,
    ...kody.map(popisProduktu),
    q.prani ? `Přání: ${String(q.prani).slice(0, 200)}` : ''
  ].filter(Boolean).join('\n');
  const navrh = await proposeOne(prani);
  const id = acceptOne({ ...navrh, code: kody.join(',') });
  /* Fotky z knihovny rovnou k příspěvku — u skupiny titulní z každého */
  try {
    const fotky = (await fotkyProduktu(kody)).filter(f => f.zdroj === 'knihovna');
    const vyber = kody.length === 1
      ? fotky.slice(0, 6)
      : kody.map(k => fotky.find(f => f.kod === k && f.hlavni) ?? fotky.find(f => f.kod === k)).filter((f): f is IgProduktFotka => !!f);
    if (vyber.length) {
      const soubory = await pripravFotky(vyber);
      store.setPostMedia(id, soubory.map(f => ({ path: f, mime: media.mimeFor(f), isVideo: false })));
    }
  } catch { /* příspěvek je i bez fotek */ }
  emit();
  return id;
}

/**
 * Příspěvkům bez fotek, které se váží k produktu, přidá fotky z knihovny.
 *
 * Volá se po přijetí návrhu plánu: návrh zná kód produktu, a když je
 * produkt v knihovně nafocený, nemá smysl, aby příspěvek hlásil „chybí
 * fotka". Vrací, kolika příspěvkům fotky přibyly.
 */
export async function doplnFotkyZKnihovny(): Promise<number> {
  const { listDrafts } = await import('./index');
  let kolik = 0;
  for (const p of listDrafts()) {
    if (p.media.length || !p.planCode.trim()) continue;
    const kody = p.planCode.split(',').map(k => k.trim().toUpperCase()).filter(Boolean);
    try {
      const fotky = (await fotkyProduktu(kody)).filter(f => f.zdroj === 'knihovna');
      if (!fotky.length) continue;
      const vyber = [...fotky.filter(f => f.hlavni), ...fotky.filter(f => !f.hlavni)].slice(0, 4);
      const soubory = await pripravFotky(vyber);
      store.setPostMedia(p.id, soubory.map(f => ({ path: f, mime: media.mimeFor(f), isVideo: false })));
      kolik++;
    } catch { /* další příspěvek */ }
  }
  if (kolik) emit();
  return kolik;
}

/* ---------- obrázek přes GPT ---------- */

const FORMATY: Record<string, { sirka: number; vyska: number; orez?: number }> = {
  /* 4:5 je pro Instagram nejlepší na výšku; model kreslí 2:3 a ořízne se */
  '4:5': { sirka: 1024, vyska: 1536, orez: 1280 },
  '1:1': { sirka: 1024, vyska: 1024 },
  '9:16': { sirka: 1024, vyska: 1536 }
};

/**
 * Tři varianty obrázku z fotek výrobku.
 *
 * Výrobek se má z fotek **přenést věrně** (vzor, barva, lem) — nové je
 * prostředí, světlo a kompozice. Varianty se liší scénou, ať je z čeho
 * vybírat. Platí se ze stropu pro sociální sítě.
 */
export async function vytvorObrazky(q: {
  postId?: number | null; fotky: IgProduktFotka[]; zadani?: string; pocet?: number; format?: string; kvalita?: string;
}): Promise<IgObrazekVysledek> {
  const obrazky = await import('../zkusebna/obrazky');
  if (!obrazky.maKlic()) throw new Error('Chybí klíč k OpenAI — nastav ho v Nastavení → Vizuály na modelu.');
  const pocet = Math.max(1, Math.min(4, Number(q.pocet) || 3));
  const cena = obrazky.cenaObrazku(q.kvalita);
  const zbyva = obrazky.zbyvaDoStropu('social');
  if (zbyva < cena) {
    throw new Error(`Na obrázky pro sociální sítě zbývá ${zbyva.toFixed(2)} $ (strop ${obrazky.utrata('social').strop} $). Zvedni strop, nebo počkej do dalšího měsíce.`);
  }
  const fmt = FORMATY[q.format ?? '4:5'] ?? FORMATY['4:5'];
  const reference: { data: Buffer; typ: string }[] = [];
  for (const f of (q.fotky ?? []).slice(0, 4)) {
    try {
      const soubor = await mistni(f);
      reference.push({ data: fs.readFileSync(soubor), typ: media.mimeFor(soubor) });
    } catch { /* jedna fotka chybí, zbytek stačí */ }
  }
  const post = q.postId ? store.getPost(Number(q.postId)) : null;
  const brand = store.getBrand();
  const tema = String(q.zadani ?? '').trim() || post?.planIdea || post?.brief?.split('\n')[0] || '';
  const SCENY = [
    'stylový detail na textuře (dřevo, len, kámen), měkké denní světlo od okna',
    'na postavě — pánský outfit (oblek, košile), výřez od brady k hrudi, přirozené světlo',
    'zátiší s doplňky (hodinky, manžetové knoflíčky, kožená peněženka), pohled shora',
    'svatební nebo slavnostní atmosféra, rozostřené pozadí, teplé tóny'
  ];
  const hotove: string[] = [];
  const chyby: string[] = [];
  const dir = cacheDir('obrazky', String(q.postId ?? 'novy'));
  for (let i = 0; i < pocet; i++) {
    if (obrazky.zbyvaDoStropu('social') < cena) { chyby.push('strop vyčerpán'); break; }
    const zadani = [
      'Fotorealistická reklamní fotografie pro Instagram e-shopu s pánskými doplňky (Quentino).',
      reference.length
        ? 'Výrobek z přiložených fotek přenes PŘESNĚ: stejný střih, vzor, barvy, lem a proporce. Neměň ho, nevymýšlej jiný vzor.'
        : '',
      tema ? `Téma příspěvku: ${tema.slice(0, 300)}.` : '',
      `Scéna: ${SCENY[i % SCENY.length]}.`,
      brand.context ? `O značce: ${String(brand.context).slice(0, 300)}` : '',
      'Bez textu, bez loga, bez vodoznaku. Výrobek je hlavní a ostrý, kompozice s prostorem nahoře.'
    ].filter(Boolean).join('\n');
    try {
      let obraz = await obrazky.kresliZFotek(zadani, reference, { sirka: fmt.sirka, vyska: fmt.vyska }, q.kvalita);
      if (fmt.orez && obraz.vyska > fmt.orez * (obraz.sirka / fmt.sirka)) obraz = orezNaVysku(obraz, Math.round(fmt.orez * (obraz.sirka / fmt.sirka)));
      const png = (await import('../zkusebna/png')).uloz(obraz);
      const img = nativeImage.createFromBuffer(png);
      const cil = path.join(dir, `obrazek-${Date.now()}-${i + 1}.jpg`);
      fs.writeFileSync(cil, img.isEmpty() ? png : img.toJPEG(92));
      hotove.push(cil);
      krok({ hotovo: i + 1, celkem: pocet });
    } catch (e: any) {
      chyby.push(String(e?.message ?? e));
      if (/strop|klíč/i.test(String(e?.message))) break;
    }
  }
  const u = obrazky.utrata('social');
  return { soubory: hotove, chyby, utraceno: Math.round(hotove.length * cena * 100) / 100, mesic: u.usd, strop: u.strop };
}

function orezNaVysku(o: { sirka: number; vyska: number; body: Uint8Array }, vyska: number) {
  const od = Math.max(0, Math.round((o.vyska - vyska) / 2));
  return { sirka: o.sirka, vyska, body: o.body.slice(od * o.sirka * 4, (od + vyska) * o.sirka * 4) };
}

/** Stav útraty za obrázky pro sociální sítě a cena jednoho */
export async function stavObrazku(): Promise<{ usd: number; strop: number; kusu: number; cena: number; klic: boolean }> {
  const obrazky = await import('../zkusebna/obrazky');
  const u = obrazky.utrata('social');
  return { usd: Math.round(u.usd * 100) / 100, strop: u.strop, kusu: u.kusu, cena: obrazky.cenaObrazku(), klic: obrazky.maKlic() };
}

export async function nastavStrop(usd: number) {
  const obrazky = await import('../zkusebna/obrazky');
  obrazky.nastavStrop(usd, 'social');
  return stavObrazku();
}

function emit() {
  for (const w of BrowserWindow.getAllWindows()) w.webContents.send('ig:changed', {});
}
function krok(payload: unknown) {
  for (const w of BrowserWindow.getAllWindows()) w.webContents.send('ig:obrazekKrok', payload);
}

export const __test = { orezNaVysku, popisProduktu };
