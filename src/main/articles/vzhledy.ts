import fs from 'fs';
import os from 'os';
import path from 'path';
import crypto from 'crypto';
import { BrowserWindow } from 'electron';
import type { ArticleLook, ArticleLookKontrola } from '../../shared/types';
import type { ZkProdukt, ZkExtra, ZkVek } from '../../shared/zkusebna';
import { ZK_PORADI, ZK_VEKY, vekyVyrobku, vychoziVzhled } from '../../shared/zkusebna';

/**
 * Vzhledy ze zkušební kabiny v článcích (Patrik, 30. 12.).
 *
 * „Kromě pouhého vložení produktu jako obrázku s odkazem by se z vložených
 * produktů mohly skládat vzhledy v kabině — chytře, možnost seskupit
 * produkty do více vzhledů (jeden i do více), náhled a sestavení… AI by
 * do článku hezky vložila tlačítko k zobrazení vzhledu přímo v kabině."
 *
 * ## Jak se vzhled dostane z článku do kabiny
 *
 * Vzhled se zapíše **stejným zápisem, jakým ho kabina sdílí** (hlavička
 * modelu, kusy `typ:varianta:barva:kód`, sada `KÓD~n`, doplněk `+KÓD`).
 * Karta v článku má dvě cesty a obě umí kabina, která už na e-shopu je —
 * nic se nemusí znovu vkládat do šablony:
 *
 *  - `data-quentino-kabina` + `data-quentino-vzhled`: zavaděč v šabloně
 *    klik chytí a otevře kabinu s tím vzhledem rovnou nad článkem;
 *  - `href` na `?kabina=…&kabina_nahled=1`: kdyby editor e-shopu atributy
 *    `data-` zahodil (nebo se článek četl jinde), odkaz otevře náhled
 *    vzhledu s „Přidat do košíku" a „Upravit v kabině".
 *
 * ## Co je „chytře"
 *
 * Návrh vzhledů (`navrhni`) jde stejnou logikou jako doporučení v kabině:
 * na model patří od každého místa jeden kus (kravata/motýlek/regata,
 * kšandy, kapesníček), dětský kus na dětský model, a k sobě se dávají
 * kusy ze stejné látky, související z feedu a ladící barvou. Kšandy
 * k motýlku, kapesníček ke kravatě. Kus, kterého je v článku méně, než je
 * vzhledů, se použije ve více vzhledech.
 */

/* ---------- produkt očima kabiny ---------- */

/** Co z produktu potřebuje vzhled (výřez ZkProdukt / ZkExtra) */
export interface KabinaKus {
  kod: string;
  nazev: string;
  obrazek: string;
  typ: string;
  varianta: string;
  hex: string;
  casti: { typ: string; varianta: string; hex: string }[];
  dvojice?: ZkProdukt['dvojice'];
  /** Pro které modely (undefined = pro všechny) */
  veky?: ZkVek[];
  sou?: string[];
  /** Doplněk mimo model (manžetové knoflíčky…) */
  extra?: boolean;
  vyprodano?: boolean;
}

const NAZVY_DRUHU: Record<string, string> = {
  kravata: 'Kravata', motylek: 'Motýlek', regata: 'Regata', ksandy: 'Kšandy', kapesnicek: 'Kapesníček', vesta: 'Vesta',
  manzetove: 'Manžetové knoflíčky', stuha: 'Stuha', klopa: 'Ozdoba do klopy', ponozky: 'Ponožky'
};

export function druhKusu(k: Pick<KabinaKus, 'typ' | 'varianta' | 'casti' | 'extra'>): string {
  if (k.casti.length) return `Sada (${[k.typ, ...k.casti.map(c => c.typ)].map(t => (NAZVY_DRUHU[t] ?? t).toLowerCase()).join(' + ')})`;
  if (k.typ === 'kravata' && /^motylek/.test(k.varianta)) return 'Motýlek';
  if (k.typ === 'kravata' && k.varianta === 'regata') return 'Regata';
  return NAZVY_DRUHU[k.typ] ?? k.typ;
}

/** Místa na modelu, která kus zabere (sada víc míst, doplněk mimo model žádné) */
export function mistaKusu(k: Pick<KabinaKus, 'typ' | 'casti' | 'extra'>): string[] {
  return k.extra ? [] : [k.typ, ...k.casti.map(c => c.typ)];
}

/** Z produktu kabiny (proKabinu) */
export function kusZProduktu(p: ZkProdukt): KabinaKus {
  const casti = (p.casti ?? []).map(c => ({ typ: c.typ, varianta: c.varianta, hex: c.hex }));
  /* Stejně jako vekyProduktu v kabině: ručně určené platí, set pro tátu a syna je pro oba */
  const veky = p.vekRucne && p.proVek?.length ? p.proVek
    : p.dvojice ? ['dospely', 'dite'] as ZkVek[]
      : vekyVyrobku(p.typ, p.varianta, casti, p.proVek);
  return {
    kod: p.kod, nazev: p.nazev, obrazek: p.obrazek, typ: p.typ, varianta: p.varianta, hex: p.hex, casti,
    dvojice: p.dvojice, veky, sou: p.sou, vyprodano: !!p.vyprodano
  };
}

/** Z doplňku mimo model (extraProKabinu) */
export function kusZExtra(e: ZkExtra): KabinaKus {
  return {
    kod: e.kod, nazev: e.nazev, obrazek: e.obrazek, typ: e.druh, varianta: '', hex: e.hex ?? '', casti: [],
    /* Stuhy nosí i děti, ostatní doplňky jen dospělý (kabina je nabízí stejně) */
    veky: e.druh === 'stuha' ? undefined : ['dospely'], extra: true, vyprodano: !e.skladem
  };
}

const VSECHNY_VEKY: ZkVek[] = ['dospely', 'dite', 'kojenec'];
const vekyK = (k: KabinaKus): ZkVek[] => (k.veky?.length ? k.veky : VSECHNY_VEKY);

/* ---------- barvy a látky (stejně jako kabina) ---------- */

function naRgb(hex: string): { r: number; g: number; b: number } | null {
  const m = /^#?([0-9a-f]{6})$/i.exec(String(hex || '').trim());
  if (!m) return null;
  const n = parseInt(m[1], 16);
  return { r: (n >> 16) & 255, g: (n >> 8) & 255, b: n & 255 };
}

export function rozdilBarev(a: string, b: string): number {
  const x = naRgb(a);
  const y = naRgb(b);
  if (!x || !y) return 1;
  return Math.min(1, Math.hypot(x.r - y.r, x.g - y.g, x.b - y.b) / 441.67);
}

/** Bílá, černá, šedá, tmavě modrá — ladí skoro ke všemu */
function neutralni(hex: string): boolean {
  const c = naRgb(hex);
  if (!c) return false;
  const max = Math.max(c.r, c.g, c.b);
  const min = Math.min(c.r, c.g, c.b);
  const l = (max + min) / 510;
  const sat = max === min ? 0 : (max - min) / (255 - Math.abs(max + min - 255));
  return sat < 0.18 || l > 0.9 || l < 0.12;
}

function klicLatky(kod: string): string {
  const m = /([A-Z])(\d{2,3})([A-Z]{0,2})$/.exec(String(kod || '').split('~')[0].toUpperCase());
  return m ? m[1] + m[2] + m[3] : '';
}

const NE_LATKA = new Set(['pansk', 'detsk', 'min', 'motyl', 'krava', 'kapes', 'vazac', 'predv', 'sak', 'tat', 'syn', 'bavln', 'hedva',
  'lem', 'lemem', 'vzor', 'vzore', 'sad', 'set', 'regat', 'ksand', 'pleten', 'jemn', 'jemny', 'manze', 'knofl', 'uzlik', 'stuh', 'dams',
  'ponoz', 'klop', 'prodl', 'vysk']);

function slovaLatky(nazev: string): Set<string> {
  const out = new Set<string>();
  const slova = String(nazev || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/\([^)]*\)/g, ' ').split(/[^a-z]+/);
  for (const s of slova) {
    if (s.length < 3) continue;
    const k = s.replace(/(ymi|ych|ym|eho|emu|ou|em|om|[aeiouy])+$/, '').slice(0, 5);
    if (k.length >= 3 && !NE_LATKA.has(k)) out.add(k);
  }
  return out;
}

/** Stejná látka — kód látky na konci kódu produktu a potvrzení názvem (nebo barvou) */
export function stejnaLatka(a: KabinaKus, b: KabinaKus): boolean {
  if (a.kod === b.kod) return false;
  const ka = klicLatky(a.kod);
  if (!ka || ka !== klicLatky(b.kod)) return false;
  const la = slovaLatky(a.nazev);
  const lb = slovaLatky(b.nazev);
  if (!la.size || !lb.size) return rozdilBarev(a.hex, b.hex) < 0.12;
  let spolecne = 0;
  for (const k of la) if (lb.has(k)) spolecne++;
  return spolecne > 0 && spolecne / Math.min(la.size, lb.size) >= 0.6;
}

const jeMotylek = (k: KabinaKus) => k.typ === 'kravata' && /^motylek/.test(k.varianta);
const jeKravata = (k: KabinaKus) => k.typ === 'kravata' && !/^motylek/.test(k.varianta);

/** Jak dobře k sobě dva kusy jdou (vyšší = lépe; záporné = radši ne) */
export function ladi(a: KabinaKus, b: KabinaKus): number {
  let s = 0;
  if (stejnaLatka(a, b)) s += 6;
  if (a.sou?.includes(b.kod) || b.sou?.includes(a.kod)) s += 2.5;
  const d = rozdilBarev(a.hex, b.hex);
  if (a.hex && b.hex) {
    if (d < 0.12) s += 3;
    else if (d < 0.25) s += 2;
    else if (neutralni(a.hex) || neutralni(b.hex)) s += 1;
    else if (d > 0.5) s -= 2;
  }
  /* Co obleku chybí: k motýlku kšandy, ke kravatě kapesníček */
  if ((jeMotylek(a) && b.typ === 'ksandy') || (jeMotylek(b) && a.typ === 'ksandy')) s += 2;
  if ((jeKravata(a) && b.typ === 'kapesnicek') || (jeKravata(b) && a.typ === 'kapesnicek')) s += 1;
  return s;
}

/* ---------- návrh vzhledů ---------- */

/** Jméno vzhledu z hlavního kusu — kabina ho ukáže nad modelem (nejvýš 24 znaků) */
export function jmenoZNazvu(nazev: string): string {
  let t = String(nazev || '').replace(/\([^)]*\)/g, ' ').replace(/\s+/g, ' ').trim()
    .replace(/^(pánsk[ýáé]|dětsk[ýáé]|dámsk[ýáé])\s+/i, '');
  t = t.charAt(0).toUpperCase() + t.slice(1);
  if (t.length <= 24) return t;
  const slova = t.split(' ');
  let out = '';
  for (const s of slova) {
    if ((out ? `${out} ${s}` : s).length > 24) break;
    out = out ? `${out} ${s}` : s;
  }
  return out || t.slice(0, 24);
}

const novyId = (i: number) => `v${Date.now().toString(36)}${i.toString(36)}${Math.random().toString(36).slice(2, 5)}`;

/**
 * Návrh vzhledů z produktů článku.
 *
 * 1. Kusy se rozdělí podle modelu (dospělý, dítě, kojenec) — dětský motýlek
 *    na dospělém kabina neukáže.
 * 2. Každý kus na krk (kravata, motýlek, regata, sada s nimi) založí vzhled
 *    — na modelu může být jen jeden.
 * 3. Do každého vzhledu se z ostatních kusů přidá na každé volné místo ten,
 *    který k hlavnímu kusu ladí nejlíp (látka, související, barva). Kus
 *    smí být ve více vzhledech — kšandy k třem motýlkům.
 * 4. Co se nikam nedostalo, dostane vlastní vzhled; doplňky mimo model
 *    (manžetové knoflíčky) jdou k vzhledu, ke kterému barvou ladí.
 */
export function navrhni(kusy: KabinaKus[], nejvic = 8): ArticleLook[] {
  const naModel = kusy.filter(k => !k.extra);
  const doplnky = kusy.filter(k => k.extra);
  const prvni = (k: KabinaKus): ZkVek => {
    const v = vekyK(k);
    return v.includes('dospely') ? 'dospely' : v.includes('dite') ? 'dite' : 'kojenec';
  };
  type Rozpracovany = { vek: ZkVek; hlavni: KabinaKus; kusy: KabinaKus[]; mista: Set<string> };
  const vzhledy: Rozpracovany[] = [];

  for (const vek of ['dospely', 'dite', 'kojenec'] as ZkVek[]) {
    const vlastni = naModel.filter(k => prvni(k) === vek);
    if (!vlastni.length) continue;
    /* Kusy, které se na tenhle model hodí (i ty, co jsou primárně pro jiný) */
    const pouzitelne = naModel.filter(k => vekyK(k).includes(vek));
    const kotvy = vlastni.filter(k => mistaKusu(k).includes('kravata'));
    const zalozit = (k: KabinaKus) => vzhledy.push({ vek, hlavni: k, kusy: [k], mista: new Set(mistaKusu(k)) });
    const doplnit = (v: Rozpracovany) => {
      for (const misto of ['ksandy', 'kapesnicek', 'vesta', 'kravata']) {
        if (v.mista.has(misto)) continue;
        let nej: { k: KabinaKus; s: number } | null = null;
        for (const k of pouzitelne) {
          if (v.kusy.includes(k)) continue;
          const m = mistaKusu(k);
          if (!m.includes(misto) || m.some(x => v.mista.has(x))) continue;
          const s = v.kusy.reduce((n, x) => n + ladi(x, k), 0) / v.kusy.length;
          if (s > -1.5 && (!nej || s > nej.s)) nej = { k, s };
        }
        if (nej) { v.kusy.push(nej.k); for (const m of mistaKusu(nej.k)) v.mista.add(m); }
      }
    };
    if (kotvy.length) {
      for (const k of kotvy) zalozit(k);
    } else {
      /* Bez kusu na krk: první kus založí vzhled a ostatní se přidají */
      zalozit(vlastni[0]);
    }
    for (const v of vzhledy.filter(x => x.vek === vek)) doplnit(v);
    /* Co se nikam nedostalo: vlastní vzhled (a doplní se k němu) */
    for (const k of vlastni) {
      if (vzhledy.some(v => v.kusy.includes(k))) continue;
      const kam = vzhledy.filter(v => v.vek === vek && !mistaKusu(k).some(m => v.mista.has(m)));
      if (kam.length) {
        const nej = kam.reduce((a, b) => (ladi(a.hlavni, k) >= ladi(b.hlavni, k) ? a : b));
        nej.kusy.push(k);
        for (const m of mistaKusu(k)) nej.mista.add(m);
      } else {
        zalozit(k);
        doplnit(vzhledy[vzhledy.length - 1]);
      }
    }
  }

  /* Doplňky mimo model k vzhledu, ke kterému ladí (jen k modelu, pro který jsou) */
  for (const d of doplnky) {
    const kam = vzhledy.filter(v => vekyK(d).includes(v.vek));
    if (!kam.length) continue;
    const nej = kam.reduce((a, b) => (ladi(a.hlavni, d) >= ladi(b.hlavni, d) ? a : b));
    nej.kusy.push(d);
  }

  return vzhledy.slice(0, nejvic).map((v, i) => ({
    id: novyId(i),
    nazev: jmenoZNazvu(v.hlavni.nazev),
    kody: v.kusy.map(k => k.kod),
    vek: 'auto' as const,
    popis: ''
  }));
}

/* ---------- kontrola vzhledu ---------- */

export type KontrolaVzhledu = ArticleLookKontrola;

export function vekVzhledu(look: ArticleLook, kusy: Map<string, KabinaKus>): ZkVek {
  if (look.vek !== 'auto') return look.vek;
  const naModelu = look.kody.map(k => kusy.get(k)).filter((k): k is KabinaKus => !!k && !k.extra);
  for (const vek of ['dospely', 'dite', 'kojenec'] as ZkVek[]) {
    if (naModelu.length && naModelu.every(k => vekyK(k).includes(vek))) return vek;
  }
  /* Neshodnou se: podle prvního kusu na modelu */
  const k = naModelu[0];
  return k ? (vekyK(k).includes('dospely') ? 'dospely' : vekyK(k)[0]) : 'dospely';
}

export function zkontroluj(look: ArticleLook, kusy: Map<string, KabinaKus>): KontrolaVzhledu {
  const vek = vekVzhledu(look, kusy);
  const mista = new Map<string, string[]>();
  const out: KontrolaVzhledu = { vek, kolize: [], spatnyVek: [], mimoKabinu: [], vyprodane: [] };
  for (const kod of look.kody) {
    const k = kusy.get(kod);
    if (!k) { out.mimoKabinu.push(kod); continue; }
    if (k.vyprodano) out.vyprodane.push(kod);
    if (!vekyK(k).includes(vek)) { out.spatnyVek.push(kod); continue; }
    for (const m of mistaKusu(k)) mista.set(m, [...(mista.get(m) ?? []), kod]);
  }
  for (const [misto, kody] of mista) if (kody.length > 1) out.kolize.push({ misto, kody });
  return out;
}

/* ---------- zápis vzhledu pro kabinu ---------- */

/** Jméno do hlavičky zápisu — stejně jako kabina (doTextu): dvojtečka ani svislítko ho nerozbijí */
function jmenoDoZapisu(nazev: string): string {
  const t = String(nazev || '').slice(0, 24);
  return t ? encodeURIComponent(t).replace(/[!'()*~^]/g, z => `%${z.charCodeAt(0).toString(16).toUpperCase()}`) : '-';
}

/**
 * Vzhled zapsaný tak, jak ho čte kabina (`zTextu` ve skriptu kabiny).
 *
 * Kulisa (kalhoty, košile, sako, boty) je výchozí pro daný model — bez ní
 * by kabina ukázala model jen v těle. Kus produktu: varianta a barva
 * podle modelu (set pro tátu a syna má dětskou polovinu jinou), sada
 * dostane další kusy `KÓD~n` s počtem 0 (kupují se s hlavním produktem).
 * Kusy na stejném místě: na modelu první, ostatní schované (`_typ`), jak to
 * dělá kabina, když zákazník přidá druhý kus stejného druhu. Kusy na jiný
 * model se vynechají — kabina by je stejně neukázala.
 */
export function zapisVzhledu(look: ArticleLook, kusy: Map<string, KabinaKus>): string {
  const vek = vekVzhledu(look, kusy);
  const v = vychoziVzhled(vek);
  const naModelu: Record<string, string> = {};
  const skryte: Record<string, string> = {};
  const extra: string[] = [];
  const kus = (typ: string, varianta: string, hex: string, produkt: string, pocet: number) =>
    [typ, varianta, String(hex || '#808080').replace('#', ''), produkt, String(pocet)].join(':');
  for (const kod of look.kody) {
    const k = kusy.get(kod);
    if (!k || !vekyK(k).includes(vek)) continue;
    if (k.extra) { if (!extra.includes(kod)) extra.push(kod); continue; }
    const pul = k.dvojice ? k.dvojice[vek === 'dospely' ? 'dospely' : 'dite'] : undefined;
    const radky: [string, string][] = [[k.typ, kus(k.typ, pul?.varianta || k.varianta, pul?.hex || k.hex, k.kod, 1)]];
    k.casti.forEach((c, i) => {
      const cp = pul?.casti?.[i];
      radky.push([c.typ, kus(c.typ, cp?.varianta || c.varianta, cp?.hex || c.hex, `${k.kod}~${i}`, 0)]);
    });
    /* Sada se nerozdělí: buď celá na model, nebo celá stranou */
    const volno = radky.every(([typ]) => !naModelu[typ]);
    for (const [typ, radek] of radky) {
      if (volno) naModelu[typ] = radek;
      else if (!skryte[typ]) skryte[typ] = radek;
    }
  }
  const hlava = [v.vek, v.telo, String(v.vyskaCm), jmenoDoZapisu(look.nazev), '-', '-', v.sako ?? 'auto'].join(':');
  const casti = [hlava];
  for (const typ of ZK_PORADI) {
    if (typ === 'postava') continue;
    if (naModelu[typ]) { casti.push(naModelu[typ]); continue; }
    const kulisa = v.kusy[typ];
    if (kulisa) casti.push([typ, kulisa.varianta, kulisa.hex.replace('#', '')].join(':'));
  }
  for (const typ of ZK_PORADI) if (skryte[typ]) casti.push(`_${skryte[typ]}`);
  for (const kod of extra) casti.push(`+${kod}:1`);
  return casti.join('|');
}

/** Odkaz na vzhled — náhled s „Přidat do košíku" a „Upravit v kabině" */
export function odkazVzhledu(zapis: string, domena: string): string {
  return `${String(domena || 'https://www.quentino.cz').replace(/\/+$/, '')}/?kabina=${encodeURIComponent(zapis)}&kabina_nahled=1`;
}

/* ---------- karta v článku ---------- */

const SLOVA: Record<string, { stitek: string; tlacitko: string; alt: string }> = {
  cz: { stitek: 'Vzhled na modelu', tlacitko: 'Zobrazit vzhled v kabině', alt: 'Vzhled {n} na modelu' },
  sk: { stitek: 'Vzhľad na modeli', tlacitko: 'Zobraziť vzhľad v kabínke', alt: 'Vzhľad {n} na modeli' },
  en: { stitek: 'The look on a model', tlacitko: 'See the look in the fitting room', alt: 'The {n} look on a model' }
};
export const slovaVzhledu = (lang: string) => SLOVA[lang] ?? (lang === 'cs' ? SLOVA.cz : SLOVA.en);

const esc = (s: unknown) => String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

export interface KartaVstup {
  look: ArticleLook;
  zapis: string;
  lang: string;
  domena: string;
  /** Produkty vzhledu v jazyce článku (název a adresa) */
  produkty: { code: string; title: string; url: string }[];
  /** Obrázek vzhledu na e-shopu (prázdné = karta bez obrázku) */
  obrazek: string;
  /** Jméno vzhledu v jazyce článku (z překladu); jinak look.nazev */
  jmeno?: string;
}

/**
 * Karta vzhledu do článku — obrázek modelu, jméno, kusy s odkazy a tlačítko.
 *
 * Jen inline styly (editor e-shopu třídy ze stylů nezná, styly u prvků
 * nechává). Obal je ohraničený komentáři `<!--qvzhled:ID-->`: podle nich
 * aplikace kartu po napsání i po překladu najde a postaví znovu správně
 * pro trh (odkaz, tlačítko, názvy produktů). Jméno v `qv-nazev` smí model
 * přeložit — to se z textu převezme.
 */
export function kartaVzhledu(v: KartaVstup): string {
  const s = slovaVzhledu(v.lang);
  const jmeno = (v.jmeno || v.look.nazev || '').trim() || s.stitek;
  const odkaz = odkazVzhledu(v.zapis, v.domena);
  const kabina = `data-quentino-kabina="" data-quentino-vzhled="${esc(v.zapis)}"`;
  const kusy = v.produkty
    .filter(p => p.title)
    .map(p => (p.url ? `<a href="${esc(p.url)}" style="color:#111111;text-decoration:underline;text-underline-offset:2px">${esc(p.title)}</a>` : esc(p.title)))
    .join('<span style="color:#b4b4bd"> · </span>');
  const obraz = v.obrazek
    ? `<a href="${esc(odkaz)}" ${kabina} style="flex:0 0 170px;max-width:170px;display:block;margin:0 auto">`
      + `<img src="${esc(v.obrazek)}" alt="${esc(s.alt.replace('{n}', jmeno))}" loading="lazy" style="width:100%;height:auto;display:block;border-radius:14px;background:#f4f4f5"></a>`
    : '';
  return `<!--qvzhled:${v.look.id}-->`
    + `<div class="quentino-vzhled" data-qv="${esc(v.look.id)}" style="display:flex;flex-wrap:wrap;align-items:center;gap:18px 22px;margin:1.8em 0;padding:16px 18px;border:1px solid #e9e9ee;border-radius:20px;background:#fafafb">`
    + obraz
    + `<div style="flex:1 1 230px;min-width:0">`
    + `<div style="font-size:0.72em;font-weight:600;letter-spacing:0.09em;text-transform:uppercase;color:#8b8b96;margin:0 0 4px">${esc(s.stitek)}</div>`
    + `<strong class="qv-nazev" style="display:block;font-size:1.2em;line-height:1.3;color:#111111;margin:0 0 8px">${esc(jmeno)}</strong>`
    + (kusy ? `<div style="font-size:0.92em;line-height:1.55;color:#444444;margin:0 0 14px">${kusy}</div>` : '')
    + `<a href="${esc(odkaz)}" ${kabina} style="display:inline-block;background:#111111;color:#ffffff;text-decoration:none;font-weight:600;font-size:0.95em;line-height:1.2;padding:12px 20px;border-radius:12px">${esc(s.tlacitko)} &rarr;</a>`
    + `</div></div>`
    + `<!--/qvzhled-->`;
}

/* ---------- karty po napsání a po překladu ---------- */

/** Konec bloku `<div …>` od `od` (počítá vnořené divy); -1 = neuzavřený */
function konecDivu(html: string, od: number): number {
  const re = /<div\b|<\/div>/gi;
  re.lastIndex = od;
  let hloubka = 0;
  let m: RegExpExecArray | null;
  while ((m = re.exec(html))) {
    hloubka += m[0].toLowerCase() === '</div>' ? -1 : 1;
    if (hloubka === 0) return m.index + m[0].length;
  }
  return -1;
}

const textZHtml = (h: string) => h.replace(/<[^>]+>/g, '').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/\s+/g, ' ').trim();

/**
 * Karty vzhledů v hotovém textu postaví znovu pro daný jazyk.
 *
 * Model kartu vloží doslova, ale v překladu (a u psaní každého jazyka
 * zvlášť) by měl odkaz na kabinu českou doménu a tlačítko česky — a
 * převod odkazů z odkazu `/?kabina=…` udělá jen úvodní stránku. Proto se
 * karta najde (komentáře, nebo `data-qv`, kdyby je model vynechal),
 * přeložené jméno se z ní převezme a karta se postaví znovu.
 *
 * Karta smazaného vzhledu zmizí. Vzhled, který model do textu nedal,
 * se vloží před časté otázky (nebo na konec) — o vzhledy z kabiny se
 * nemá přijít jen proto, že je model přeskočil.
 */
export function dorovnejVzhledy(html: string, looks: ArticleLook[], karta: (look: ArticleLook, jmeno?: string) => string,
  vlozitChybejici = true): string {
  let out = String(html ?? '');
  const podleId = new Map(looks.map(l => [l.id, l]));
  const hotove = new Set<string>();
  const nahrad = (blok: string, id: string): string => {
    const look = podleId.get(id);
    if (!look || hotove.has(id)) return '';
    hotove.add(id);
    const jm = /class="qv-nazev"[^>]*>([\s\S]*?)<\/strong>/i.exec(blok);
    const jmeno = jm ? textZHtml(jm[1]).slice(0, 40) : '';
    return karta(look, jmeno || undefined);
  };
  /* 1. Ohraničené komentáři */
  out = out.replace(/<!--qvzhled:([\w-]+)-->([\s\S]*?)<!--\/qvzhled-->/g, (_m, id: string, blok: string) => nahrad(blok, id));
  /* 2. Karta bez komentářů (model je vynechal) — podle data-qv */
  const re = /<div\b[^>]*\bdata-qv="([\w-]+)"[^>]*>/gi;
  let m: RegExpExecArray | null;
  let hledat = 0;
  while ((re.lastIndex = hledat, m = re.exec(out))) {
    const id = m[1];
    const konec = konecDivu(out, m.index);
    if (konec < 0) break;
    if (out.slice(Math.max(0, m.index - 30), m.index).includes(`<!--qvzhled:${id}-->`)) { hledat = konec; continue; }
    const nove = nahrad(out.slice(m.index, konec), id);
    out = out.slice(0, m.index) + nove + out.slice(konec);
    hledat = m.index + nove.length;
  }
  /* 3. Chybějící vzhledy */
  if (vlozitChybejici) {
    const chybi = looks.filter(l => !hotove.has(l.id) && l.kody.length);
    if (chybi.length) {
      const bloky = chybi.map(l => karta(l)).join('');
      const faq = /<h2[^>]*>[^<]*(časté otázky|často kladené|faq|časté otázky|frequently|časté)/i.exec(out);
      const jsonLd = out.search(/<script[^>]+application\/ld\+json/i);
      const kam = faq ? faq.index : jsonLd >= 0 ? jsonLd : out.length;
      out = out.slice(0, kam) + bloky + out.slice(kam);
    }
  }
  return out;
}

/* ---------- pokyn pro model ---------- */

export function pokynVzhledy(polozky: { look: ArticleLook; karta: string; kusy: string[] }[], prekladJmena: boolean): string {
  if (!polozky.length) return '';
  const radky = polozky.map(p => `- „${p.look.nazev}" — ${p.kusy.join(' + ')}${p.look.popis?.trim() ? ` | k čemu se hodí: ${p.look.popis.trim()}` : ''}\n`
    + `  POVINNÝ KÓD (vlož DOSLOVA i s komentáři na začátku a na konci, na samostatné místo za odstavec, kde tuhle kombinaci doporučuješ):\n  ${p.karta}`);
  return '\nVZHLEDY V KABINĚ (sestavy produktů — čtenář si je jedním klikem otevře na modelu ve zkušební kabině e-shopu):\n'
    + `${radky.join('\n\n')}\n`
    + 'Každý vzhled uveď vlastní větou (proč ty kusy ladí, kam se hodí) a jeho kartu vlož právě jednou. Karty dej každou jinam, ne všechny za sebe.'
    + (prekladJmena ? ' Ve kartě smíš přeložit jen jméno vzhledu v <strong class="qv-nazev"> — zbytek karty nech beze změny.' : ' Kartu neměň.');
}

/* ---------- obrázek vzhledu (skrytý náhled kabiny v aplikaci) ---------- */

const pametObrazku = new Map<string, string>();

/**
 * Obrázky vzhledů — kreslí je kabina sama, v náhledu v aplikaci.
 *
 * Kabina skládá vrstvy v prohlížeči a obrázek modelu umí jen ona (stejný
 * výřez jako pro e-mail se vzhledem). Proto se náhled kabiny otevře ve
 * skrytém okně (s vlastní pamětí, `kabina_obrazek=1` — rozpracované
 * vzhledy ve Zkušebně se nepřepíšou) a pro každý zápis si řekne o JPEG.
 */
export async function vykresliVzhledy(zapisy: string[], vyska = 900, nahledUrl?: () => string): Promise<Map<string, string>> {
  const out = new Map<string, string>();
  const chybi = [...new Set(zapisy.filter(z => z && !pametObrazku.has(`${vyska}|${z}`)))];
  for (const z of zapisy) if (pametObrazku.has(`${vyska}|${z}`)) out.set(z, pametObrazku.get(`${vyska}|${z}`)!);
  if (!chybi.length) return out;
  const url = nahledUrl ? nahledUrl() : (await import('../zkusebna/index')).nahledKabiny().url;
  const win = new BrowserWindow({
    show: false, width: 1100, height: 900,
    webPreferences: { sandbox: true, backgroundThrottling: false }
  });
  try {
    await win.loadURL(`${url}/index.html?kabina=${encodeURIComponent(chybi[0])}&kabina_obrazek=1`);
    for (const z of chybi) {
      const data = await win.webContents.executeJavaScript(`(async () => {
        for (let i = 0; i < 150 && !(window.quentinoKabina && window.quentinoKabina.obrazek); i++) await new Promise(r => setTimeout(r, 100));
        if (!(window.quentinoKabina && window.quentinoKabina.obrazek)) return '';
        try { return await window.quentinoKabina.obrazek(${JSON.stringify(z)}, ${Math.round(vyska)}); } catch (e) { return ''; }
      })()`, true).catch(() => '');
      if (typeof data === 'string' && data.startsWith('data:image/')) {
        pametObrazku.set(`${vyska}|${z}`, data);
        out.set(z, data);
      }
    }
  } finally {
    if (!win.isDestroyed()) win.destroy();
  }
  return out;
}

/** Obrázek z data: adresy do dočasného souboru (k nahrání na e-shop) */
export function obrazekDoSouboru(data: string, jmeno: string): string {
  const m = /^data:image\/(jpeg|png|webp);base64,(.+)$/.exec(data);
  if (!m) throw new Error('Obrázek vzhledu se nepodařilo nakreslit.');
  const buf = Buffer.from(m[2], 'base64');
  const otisk = crypto.createHash('sha1').update(buf).digest('hex').slice(0, 10);
  const dir = path.join(os.tmpdir(), 'quentino-vzhledy');
  fs.mkdirSync(dir, { recursive: true });
  const soubor = path.join(dir, `vzhled-${jmeno.replace(/[^\w-]+/g, '-').slice(0, 40) || 'kabina'}-${otisk}.${m[1] === 'jpeg' ? 'jpg' : m[1]}`);
  fs.writeFileSync(soubor, buf);
  return soubor;
}

export const __test = { klicLatky, slovaLatky, neutralni, konecDivu, VSECHNY_VEKY, ZK_VEKY };
