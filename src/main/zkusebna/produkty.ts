import { nativeImage, type NativeImage } from 'electron';
import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import os from 'os';
import { execFileSync } from 'child_process';
import { ask } from '../ai';
import { getSetting, setSetting } from '../db';
import { listProducts } from '../products';
import { getDb } from '../db';
import {
  ZkProdukt, ZkVek, ZkVrstvaTyp, ZK_VRSTVY, sablonaPro, variantaPodleRozmeru, vrstvaDef, vekyVyrobku,
  type ZkDvojiceVek, type ZkExtra, type ZkDruhExtra,
} from '../../shared/zkusebna';
import { getField, productParameters } from '../ptrans/xml';
import { Obraz, nacti, novyObraz, uloz } from './png';
import { barvaProduktu, prevzorkuj, zmensi } from './pixely';
import { barvaZNazvu, barvaZNazvuPodlePoradi, barvyZNazvu, kapesnicekVedle, najdiLatku, prumerHex, rgbNaHex } from './latka';
import { kapesnicekZRohu } from './kapesnicek';
import * as store from './store';

/**
 * Co z katalogu patří na model a jakou to má barvu.
 *
 * ## Proč se to netřídí jen podle kategorie
 *
 * Kategorie v e-shopu jsou pro zákazníka, ne pro kabinu: „Svatební"
 * obsahuje sako, vestu, kravatu i kapesníček. Třídí se proto podle slov
 * v názvu a kategorii naráz, a co z toho nevyjde jednoznačně, dotřídí
 * model — a nakonec to **vidí člověk**, protože špatně zařazený produkt
 * se v kabině projeví tak, že si zákazník obleče kravatu místo pásku.
 *
 * ## Proč se barva počítá z fotky a nebere z názvu
 *
 * V názvu je „modrá", jenže modrých je dvacet a zákazník si v kabině
 * vybírá **přesný odstín**. Z fotky se proto vezme nejčastější barva
 * látky: pozadí se doplní od kraje (ne podle bílé — u bílé košile by se
 * umazala košile) a z toho, co zbude, se vybere nejhustší shluk barev.
 * Průměr by nešel: průměr šedého saka s bílou košilí a černou kravatou
 * je mdlá šedohnědá, která nesedí na nic.
 *
 * Ručně přepsaná barva se už nikdy nepřepočítá. Kdo barvu opravil, má
 * k tomu důvod, který z fotky vidět není.
 */

/* ----------------------------------------------------------- zařazení */

/** Bez diakritiky a malými písmeny — ať „Kšandy" a „ksandy" sedí na totéž. */
function bezDiakritiky(text: string): string {
  return String(text || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
}

export interface Zarazeni {
  typ: ZkVrstvaTyp | '';
  varianta: string;
  /** Jak jistě — podle toho se pozná, co má dotřídit model. */
  jiste: boolean;
  /** Další kusy sady podle názvu (kšandy **s motýlkem**). */
  casti?: { typ: ZkVrstvaTyp; varianta: string }[];
  /** Proč to musí před kabinou vidět člověk. */
  kontrola?: string;
}

/** Rozměr výrobku z katalogu — šířka kravaty a kšand, rozměr motýlka. */
export interface Rozmer {
  sirkaCm?: number;
  vyskaCm?: number;
}

const cislo = (text: string) => Number.parseFloat(text.replace(',', '.'));

/**
 * Rozměr z parametrů a popisu výrobku.
 *
 * Na e-shopu je to takhle (zjištěno 23. 11. na quentino.cz):
 *  - kravaty a kšandy mají parametr „Šířka" („7cm", „2,5cm"),
 *  - motýlek parametr nemá, rozměr je jen v popisu („Rozměry: 12 × 5,5 cm"),
 *  - kravata má šířku i v popisu („Šířka kravaty: 7 cm").
 * Parametr má přednost, popis je záloha.
 */
export function rozmerZTextu(parametry: { nazev: string; hodnota: string }[], popis: string): Rozmer {
  const out: Rozmer = {};
  for (const one of parametry) {
    const nazev = bezDiakritiky(one.nazev);
    const m = /(\d+(?:[.,]\d+)?)\s*cm/i.exec(one.hodnota) ?? /^(\d+(?:[.,]\d+)?)$/.exec(one.hodnota.trim());
    if (!m) continue;
    if (/^sir(k|e)/.test(nazev)) out.sirkaCm = cislo(m[1]);
  }
  const text = bezDiakritiky(popis.replace(/<[^>]+>/g, ' ').replace(/&nbsp;/g, ' '));
  /*
   * Mezi slovem a čísly bývají až tři slova: „Rozměry motýlku: 12 × 5,5 cm",
   * „Rozměry motýlku jsou 9 × 4,5 cm", „rozměry uvázaného motýlku
   * přibližně 12 × 6 cm" (feed 18. 11.) — dřív se chytlo jen „Rozměry: …".
   */
  const rozmery = /rozmer\w*(?:\s+[a-z]+){0,3}?\s*:?\s*(\d+(?:[.,]\d+)?)\s*(?:x|×|\*)\s*(\d+(?:[.,]\d+)?)\s*cm/i.exec(
    popis.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/<[^>]+>/g, ' ').replace(/&nbsp;|\u00a0/g, ' ')
  );
  if (rozmery) {
    const a = cislo(rozmery[1]);
    const b = cislo(rozmery[2]);
    if (!out.sirkaCm) out.sirkaCm = Math.max(a, b);
    out.vyskaCm = Math.min(a, b);
  }
  if (!out.sirkaCm) {
    const sirka = /sir(?:k|e)a?\s*(?:kravaty|ksand|sli)?\s*:?\s*(\d+(?:[.,]\d+)?)\s*cm/.exec(text);
    if (sirka) out.sirkaCm = cislo(sirka[1]);
  }
  return out;
}

/**
 * Rozměr výrobku z databáze překladů, kde je celý blok z feedu.
 *
 * Katalog aplikace si z feedu bere jen to, co potřebuje pošta (název,
 * cena, sklad); parametry a popis má celé jen modul Překlady. Když tam
 * výrobek není, rozměr se nezjistí a zařazení se řídí názvem.
 */
/** Český název výrobku z katalogu (prázdný, když tam není). */
export function nazevProduktu(kod: string): string {
  try {
    const row = getDb().prepare('SELECT title_cz FROM products WHERE code = ?').get(kod) as { title_cz?: string } | undefined;
    return String(row?.title_cz ?? '');
  } catch {
    return '';
  }
}

/**
 * Nadpis popisu výrobku z feedu (první h1–h4 nebo tučný první odstavec)
 * — „Bílá svatební kravata se stříbrnými ornamenty – regata s kapesníčkem".
 */
export function nadpisProduktu(kod: string): string {
  try {
    const row = getDb().prepare('SELECT raw_xml FROM ptrans_products WHERE code = ?').get(kod) as { raw_xml?: string } | undefined;
    return nadpisZPopisu(getField(row?.raw_xml ?? '', 'cz', 'long') ?? '');
  } catch {
    return '';
  }
}

/**
 * Co sada obsahuje, podle seznamu v popisu („Set obsahuje: • Tmavě hnědé
 * kšandy – … • Pánský motýlek – … • Kapesníček do saka – …"). Dárkové
 * sady SLDN mají v názvu jen „a doplňky" — kapesníček a barvu kšand
 * (tmavě hnědé, ne béžové jako kravata z názvu) říká až tenhle seznam
 * (Patrik, 5. 12.: SLDN06 měla kšandy světle šedé).
 */
export function polozkySady(kod: string): string[] {
  try {
    const row = getDb().prepare('SELECT raw_xml FROM ptrans_products WHERE code = ?').get(kod) as { raw_xml?: string } | undefined;
    return polozkyZPopisu(getField(row?.raw_xml ?? '', 'cz', 'long') ?? '');
  } catch {
    return [];
  }
}

export function polozkyZPopisu(popis: string): string[] {
  const text = String(popis ?? '');
  const m = /(obsahuje|obsah balení|v balení najdete|součástí (?:setu|sady) (?:je|jsou))/i.exec(text);
  if (!m) return [];
  const dal = text.slice(m.index + m[0].length, m.index + m[0].length + 2500);
  let polozky = Array.from(dal.matchAll(/<li[^>]*>([\s\S]*?)<\/li>/gi)).map(one => one[1]);
  if (!polozky.length) polozky = dal.replace(/<[^>]+>/g, ' ').split('•').slice(1);
  return polozky.slice(0, 8)
    .map(one => one.replace(/<[^>]+>/g, ' ').replace(/&nbsp;/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 140))
    .filter(Boolean);
}

/** Text e-shopu, podle kterého se pozná složení: nadpis popisu a seznam „obsahuje". */
export function textSady(kod: string): string {
  return [nadpisProduktu(kod), ...polozkySady(kod)].filter(Boolean).join(' · ');
}

/** Položka seznamu „obsahuje", která mluví o daném kusu (kvůli barvě kusu sady). */
export function popisKusuSady(kod: string, typ: ZkVrstvaTyp, varianta = ''): string {
  const re = typ === 'ksandy' ? /ksand|\bsle\b|traky/ : typ === 'kapesnicek' ? /kapesn|vreckov/
    : varianta.startsWith('motylek') ? /motyl/ : varianta === 'regata' ? /regat/ : /kravat/;
  return polozkySady(kod).find(one => re.test(bezDiakritiky(one))) ?? '';
}

export function nadpisZPopisu(popis: string): string {
  const m = /<h[1-4][^>]*>([\s\S]*?)<\/h[1-4]>|<p>\s*<strong>([\s\S]*?)<\/strong>/i.exec(String(popis ?? ''));
  if (!m) return '';
  return (m[1] ?? m[2] ?? '').replace(/<[^>]+>/g, ' ').replace(/&nbsp;/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 200);
}

/**
 * Složení výrobků podle názvu **a nadpisu popisu** — jednou po aktualizaci.
 *
 * Dřív se sada poznala jen z názvu: regaty („svatební kravata") se kreslily
 * jako obyčejná kravata bez kapesníčku, motýlky „včetně kapesníčku" bez něj.
 * A rozpoznání z fotky přidávalo kusy, které na fotce „viděla" AI (u bavlněného
 * motýlku kapesníček z krabičky). Tady se složení srovná s textem e-shopu;
 * co se změnilo, jde znovu ke kontrole a vykreslí se znovu.
 */
export function opravSlozeniSad(): number {
  if (getSetting('zkSlozeniV2', '') === '1') return 0;
  let zmeneno = 0;
  try {
    for (const row of store.produktyRows()) {
      if (!row.typ) continue;
      const p = getDb().prepare('SELECT title_cz, category FROM products WHERE code = ?').get(row.kod) as { title_cz?: string; category?: string } | undefined;
      if (!p?.title_cz) continue;
      const nalez = zarad(p.title_cz, p.category ?? '', rozmerProduktu(row.kod), textSady(row.kod));
      if (nalez.typ !== row.typ) continue;
      const chci = nalez.casti ?? [];
      const mam = row.casti ?? [];
      const varianta = !row.variantaRucne && nalez.varianta === 'regata' ? 'regata' : row.varianta;
      const stejne = chci.length === mam.length && chci.every((c, i) => c.typ === mam[i].typ);
      if (stejne && varianta === row.varianta) continue;
      const casti = chci.map(c => mam.find(one => one.typ === c.typ) ?? { ...c, hex: row.hex, vzorek: '' });
      store.zapisProdukt({
        ...row, varianta, casti,
        kontrola: nalez.kontrola || (casti.length ? row.kontrola || 'Sada — zkontroluj kusy.' : ''),
        schvaleno: false,
        /* Rozpoznání mluví o kusech podle pořadí — se změnou složení neplatí */
        ai: undefined
      });
      store.smazVykresleni(row.kod);
      zmeneno += 1;
    }
  } catch { /* bez katalogu (zkoušky) nic */ }
  setSetting('zkSlozeniV2', '1');
  return zmeneno;
}

export function rozmerProduktu(kod: string): Rozmer {
  try {
    const row = getDb().prepare('SELECT raw_xml FROM ptrans_products WHERE code = ?').get(kod) as { raw_xml?: string } | undefined;
    const blok = row?.raw_xml ?? '';
    if (!blok) return {};
    const parametry = productParameters(blok).map(one => ({
      nazev: (/<NAME language="cz"[^>]*>([\s\S]*?)<\/NAME>/.exec(one)?.[1] ?? '').replace(/<!\[CDATA\[|\]\]>/g, '').trim(),
      hodnota: (/<VALUE language="cz"[^>]*>([\s\S]*?)<\/VALUE>/.exec(one)?.[1] ?? '').replace(/<!\[CDATA\[|\]\]>/g, '').trim()
    }));
    const popis = `${getField(blok, 'cz', 'short') ?? ''} ${getField(blok, 'cz', 'long') ?? ''}`;
    return rozmerZTextu(parametry, popis);
  } catch {
    return {};
  }
}

/**
 * Zařazení podle slov a rozměru.
 *
 * Varianta tu není kosmetika: podle ní se vybere **šablona**, a ta má
 * šířku výrobku. Sedmička je nejčastější kravata (190 ze 251), takže
 * bez rozměru se bere ona; dětská kravata je vždy šestka (všech 53 na
 * e-shopu), dětský motýlek a „MINI" mají vlastní menší šablonu.
 */
export function zarad(nazev: string, kategorie: string, rozmer: Rozmer = {}, nadpis = ''): Zarazeni {
  const text = `${bezDiakritiky(nazev)} ${bezDiakritiky(kategorie)}`;
  const jmeno = bezDiakritiky(nazev);
  /*
   * Nadpis popisu doplňuje, co v názvu chybí (Patrik, 5. 12.: svatební
   * kravaty jsou regaty s kapesníčkem, „vázací motýlek" si kapesníček
   * vymyslel). Na e-shopu ho mají všechny regaty („… – regata
   * s kapesníčkem"), motýlky „včetně kapesníčku" i sety s dřevěným
   * motýlkem; v celém katalogu přidal jen kusy, které v balení opravdu jsou.
   */
  const sNadpisem = nadpis ? `${jmeno} ${bezDiakritiky(nadpis)}` : jmeno;
  const nalezy: { typ: ZkVrstvaTyp; delka: number }[] = [];
  /*
   * Hledá se jen mezi **zbožím**. Oblek a košile jsou v kabině kulisa,
   * kterou si zákazník nastavuje barvou — přiřadit k nim produkt nemá
   * kam, a kdyby se to zkusilo, „Kravata k obleku" by se stala sakem.
   */
  for (const def of ZK_VRSTVY) {
    if (!def.zbozi) continue;
    for (const slovo of def.slova) {
      const hledane = bezDiakritiky(slovo);
      /*
       * Název váží víc než kategorie a **dřív zmíněný kus víc než
       * pozdější**: v sadě „motýlek s kapesníčkem" nebo „regata
       * s kapesníčkem" je hlavní kus první, kapesníček je přídavek.
       */
      const kde = hledane ? jmeno.indexOf(hledane) : -1;
      if (kde >= 0) nalezy.push({ typ: def.typ, delka: 1000 - kde * 4 + hledane.length });
      else if (hledane && text.includes(hledane)) nalezy.push({ typ: def.typ, delka: hledane.length });
    }
  }
  if (nalezy.length === 0) return { typ: '', varianta: '', jiste: false };
  /*
   * Delší slovo vyhrává. „Oblek" je v názvu „Pásek k obleku" taky, ale
   * „pasek" je přesnější shoda než „oblek" — a bez tohohle pravidla by
   * se každý doplněk s obleky v názvu stal sakem.
   */
  nalezy.sort((a, b) => b.delka - a.delka);
  /*
   * Sada „motýlek a kapesníček" nebo „regata s kapesníčkem": na model
   * jde ten hlavní kus — v názvu je první, kapesníček je „s"/„a" navíc.
   */
  const typ = nalezy[0].typ;
  /* Jisté, když jiný typ nemá stejně silnou shodu (dvě slova téhož typu nevadí) */
  const jiny = nalezy.find(one => one.typ !== typ);
  const jiste = !jiny || nalezy[0].delka > jiny.delka;
  let varianta = variantaHlavniho(typ, jmeno, text, rozmer);
  /* „Svatební kravata – regata s kapesníčkem": regata má jiný uzel i tvar (REGBS) */
  if (typ === 'kravata' && !/^motylek/.test(varianta) && /regat/.test(sNadpisem)) varianta = 'regata';
  const { casti, kontrola } = sada(sNadpisem, typ);
  return { typ, varianta, jiste, ...(casti.length ? { casti } : {}), ...(kontrola ? { kontrola } : {}) };
}

/**
 * Hlavní kus sady má variantu podle **svého** slova. „Kšandy s motýlkem"
 * jsou kšandy, a kdyby se varianta brala z celého názvu, vyšly by
 * z motýlka. Totéž u „kravaty s kapesníčkem".
 */
function variantaHlavniho(typ: ZkVrstvaTyp, jmeno: string, text: string, rozmer: Rozmer): string {
  if (typ !== 'kravata') return variantaZbozi(typ, text, rozmer);
  const prvni = KUS_SLOVA.map(one => ({ ...one, kde: jmeno.search(one.re) }))
    .filter(one => one.typ === 'kravata' && one.kde >= 0)
    .sort((a, b) => a.kde - b.kde)[0];
  if (!prvni) return variantaZbozi(typ, text, rozmer);
  /* Zbytek názvu za hlavním slovem do varianty nepatří — jen hlavní slovo a přívlastky */
  const omezeny = `${jmeno.slice(0, prvni.kde)}${jmeno.slice(prvni.kde).split(/\s(?:s|a|se|i|vcetne|plus|\+)\s/)[0]}`;
  return variantaZbozi(typ, omezeny, rozmer);
}

/** Slova, podle kterých se v názvu pozná kus — v pořadí, v jakém v názvu stojí. */
const KUS_SLOVA: { re: RegExp; typ: ZkVrstvaTyp; varianta: (detske: boolean, mini: boolean) => string }[] = [
  { re: /motyl/, typ: 'kravata', varianta: (d, m) => (m ? 'motylek-mini' : d ? 'motylek-detsky' : 'motylek') },
  { re: /regat/, typ: 'kravata', varianta: () => 'regata' },
  { re: /kravat/, typ: 'kravata', varianta: d => (d ? 'kravata-6' : 'kravata') },
  { re: /ksand|\bsle\b/, typ: 'ksandy', varianta: d => (d ? 'uzke' : 'siroke') },
  { re: /kapesn|vreckov/, typ: 'kapesnicek', varianta: () => 'spicka' }
];

/**
 * Je to sada? Co dalšího je na modelu a proč to má vidět člověk.
 *
 * Patrik (23. 11.): u „kšand s motýlkem" se na modelu ukázaly jen
 * kšandy, u „kravaty s kapesníčkem" se produkt zařadil jako kapesníček
 * a u dárkové sady se na kravatu dláždila fotka šesti věcí. Sada proto
 * dostane další kusy a **musí ji zkontrolovat člověk** — každý kus
 * potřebuje vlastní látku, a ta se z jedné fotky celé sady nedá
 * spolehlivě vystřihnout.
 */
export function sada(jmeno: string, hlavni: ZkVrstvaTyp | ''): { casti: { typ: ZkVrstvaTyp; varianta: string }[]; kontrola: string } {
  const detske = /detsk|deti|kids|junior/.test(jmeno);
  const mini = /\bmini\b/.test(jmeno);
  const casti: { typ: ZkVrstvaTyp; varianta: string }[] = [];
  const videne = new Set<string>(hlavni ? [hlavni] : []);
  const nalezene = KUS_SLOVA.map(one => ({ ...one, kde: jmeno.search(one.re) }))
    .filter(one => one.kde >= 0)
    .sort((a, b) => a.kde - b.kde);
  for (const one of nalezene) {
    if (videne.has(one.typ)) continue;
    videne.add(one.typ);
    casti.push({ typ: one.typ, varianta: one.varianta(detske, mini) });
  }
  let kontrola = '';
  if (/\bsada\b|\bset\b|darkov|baleni|\(\d+ ?ks\)|\d+ ?ks\b/.test(jmeno)) kontrola = 'Sada více kusů — na fotce je víc věcí, látku je potřeba zadat ke každému kusu.';
  else if (casti.length) kontrola = 'Sada — každý kus potřebuje vlastní látku (nahraj fotku nebo vyber barvu).';
  return { casti, kontrola };
}

export function variantaZbozi(typ: ZkVrstvaTyp, text: string, rozmer: Rozmer = {}): string {
  const detske = /detsk|deti|kids|junior|chlapec/.test(text);
  if (typ === 'kravata') {
    if (/motyl|bow/.test(text)) {
      if (/\bmini\b/.test(text)) return 'motylek-mini';
      const podle = variantaPodleRozmeru('kravata', 'motylek', rozmer);
      if (podle && rozmer.sirkaCm) return podle;
      return detske ? 'motylek-detsky' : 'motylek';
    }
    if (/regat|ascot/.test(text)) return 'regata';
    if (/pleten|knit/.test(text)) return 'pletena';
    const podle = variantaPodleRozmeru('kravata', 'kravata', rozmer);
    if (podle) return podle;
    if (detske) return 'kravata-6';
    if (/\buzk|slim|skinny/.test(text)) return 'kravata-5';
    return 'kravata';
  }
  if (typ === 'ksandy') {
    const podle = variantaPodleRozmeru('ksandy', 'ksandy', rozmer);
    if (podle) return podle;
    if (detske || /\buzk/.test(text)) return 'uzke';
    /* Široké (3,5 cm) jsou na e-shopu nejčastější: 89 ze 126 */
    return 'siroke';
  }
  return vrstvaDef(typ).varianty[0]?.id ?? '';
}

/** Sedí uložená varianta k rodině? Jinak se přepočítá (motýlek nesmí zůstat jako kravata 7 cm). */
export function sjednotVariantu(typ: ZkVrstvaTyp, varianta: string): string {
  const def = vrstvaDef(typ);
  if (def.varianty.some(one => one.id === varianta)) return varianta;
  return def.varianty[0]?.id ?? '';
}
/* -------------------------------------------------------------- barva */

/**
 * Rozbalí obrázek na body.
 *
 * PNG si aplikace čte sama; fotky z e-shopu jsou ale JPEG a ten umí
 * rozbalit Electron. Předvynásobená průhlednost, kvůli které se
 * `nativeImage` u vrstev nepoužívá, tady nevadí: fotka produktu je
 * neprůhledná a jde jen o odhad barvy.
 */
export function dekoduj(data: Buffer): Obraz {
  try { return nacti(data); } catch { /* není PNG, zkusí se JPEG */ }
  let img = nativeImage.createFromBuffer(data);
  if (!img.getSize().width) img = jinyFormat(data);
  const velikost = img.getSize();
  if (!velikost.width || !velikost.height) throw new Error('Obrázek se nepodařilo přečíst.');
  const bgra = Buffer.from(img.getBitmap() as unknown as Uint8Array);
  const body = new Uint8Array(velikost.width * velikost.height * 4);
  for (let i = 0; i < body.length; i += 4) {
    body[i] = bgra[i + 2];
    body[i + 1] = bgra[i + 1];
    body[i + 2] = bgra[i];
    body[i + 3] = bgra[i + 3];
  }
  return { sirka: velikost.width, vyska: velikost.height, body };
}

/**
 * WebP (a jiné formáty), které `createFromBuffer` neumí — jen PNG a JPEG.
 *
 * Patrik (26. 11.): kravatu s buldočky (PKT23) „to nechce vykreslit
 * vůbec" — „Produkt nemá fotku". Fotky má, ale novější jsou na CDN jako
 * .webp. Na Macu je přečte NSImage přes soubor (createFromPath), jinde
 * se převedou přes `sips` (Mac) nebo ffmpeg, když v počítači je.
 */
function jinyFormat(data: Buffer): NativeImage {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'qkb-'));
  const vstup = path.join(dir, 'fotka.webp');
  const vystup = path.join(dir, 'fotka.png');
  try {
    fs.writeFileSync(vstup, data);
    let img = nativeImage.createFromPath(vstup);
    if (!img.isEmpty()) return img;
    const prevod: [string, string[]][] = process.platform === 'darwin'
      ? [['/usr/bin/sips', ['-s', 'format', 'png', vstup, '--out', vystup]]]
      : [];
    for (const cesta of ['/opt/homebrew/bin/ffmpeg', '/usr/local/bin/ffmpeg', '/usr/bin/ffmpeg', 'ffmpeg']) prevod.push([cesta, ['-y', '-loglevel', 'error', '-i', vstup, vystup]]);
    for (const [prikaz, argy] of prevod) {
      try {
        execFileSync(prikaz, argy, { timeout: 15000, stdio: 'ignore' });
        img = nativeImage.createFromPath(vystup);
        if (!img.isEmpty()) return img;
      } catch { /* další způsob */ }
    }
    return nativeImage.createEmpty();
  } finally {
    try { fs.rmSync(dir, { recursive: true, force: true }); } catch { /* dočasná složka */ }
  }
}

/**
 * Barva **a vzorek** produktu z jeho fotky.
 *
 * Obojí z jednoho stažení: fotky je přes čtyři stovky a stahovat je
 * dvakrát by znamenalo dvakrát tak dlouhé projití katalogu.
 */
/**
 * Kus ze složeného názvu sady.
 *
 * „Pánská dárková sada – levandulově fialová kravata, kapesníček a ponožky
 * s puntíky" → pro kravatu „levandulově fialová kravata". Barva se pak
 * hledá podle té části, ne podle celého názvu: dřív KPK24 („vínově
 * červená kravata, bílý kapesníček…") dostala bílou kravatu a světle
 * modrá kravata v KPK04 se kreslila černá — vzorek se vzal z ponožek
 * (kontrola kabiny 5. 12.).
 */
export function castNazvu(nazev: string, typ: ZkVrstvaTyp | '', varianta = ''): string {
  const re = typ === 'ksandy' ? /ksand|traky/ : typ === 'kapesnicek' ? /kapesn|vreckov/
    : varianta.startsWith('motylek') ? /motyl/ : /kravat|regat/;
  const pomlcka = String(nazev ?? '').split(/\s[–—-]\s/);
  const za = pomlcka[pomlcka.length - 1];
  const kusy = za.split(/,|\s+a\s+|\s+\+\s+/).map(one => one.trim()).filter(Boolean);
  if (kusy.length < 2) return nazev;
  return kusy.find(one => re.test(bezDiakritiky(one))) ?? nazev;
}

/**
 * Kus sady, který se prodává i samostatně.
 *
 * Patrik (5. 12.): „v sadách často bývají produkty, které jsou i samostatně,
 * a mohlo by to pomoct s generováním". Prověřeno na celém katalogu: kód
 * nese látku (BA03 = bavlna s kvítky č. 3, 39M = cihlová matná, V89…),
 * ale jen v některých řadách. Spolehlivé jsou tyhle — u ostatních shoda
 * čísla nic neznamená (KAPV17 a PMKV17 jsou úplně jiné látky):
 *
 *  - kšandy s bavlněným motýlkem PST120BA03 / DST70BA03 → PMVZBA03, PMBA03 /
 *    DMBA03, MINIBA03; kapesníček PKSBA03,
 *  - jednobarevné (satén, mat): PMSK39M, PMKV19L, PST120K70L, PST120M39,
 *    DST70L05 → PIOMJ / PIODJ + číslo a lesk; kapesníček KKDS,
 *  - kšandy s motýlkem Q01 → PMQ01 / DMQ01,
 *  - sety kšandy + motýlek + kapesníček LXS120V89 → PMKV89, LXS120VL08 →
 *    PMVL08, LXS120J04 → PMKJ04 a KAPJ04.
 *
 * Samostatný výrobek má čistou fotku jen té jedné věci — motýlek z ní jde
 * vyříznout celý a ve skutečném tvaru. Ze sady se vyřezává těžko (leží na
 * páscích, kapesníček je pod ním). Vrací kód a díl (−1 = hlavní kus).
 */
const RADY_SAMOSTATNYCH = /^((PST120|DST70)BA\d+R?|(PMSK|PMKV)N?\d+[ML]|PST120KN?\d+[ML]|(PST120|DST70)[MLQ]\d+|LXS120(VL|V|J)\d+)$/;
let radkyNaChvili: { kdy: number; mapa: Map<string, store.ZkProduktRow> } | null = null;
function radekVyrobku(kod: string): store.ZkProduktRow | undefined {
  /* Okno se ptá za každý výrobek — celou tabulku stačí načíst jednou za pár vteřin */
  if (!radkyNaChvili || Date.now() - radkyNaChvili.kdy > 3000) {
    radkyNaChvili = { kdy: Date.now(), mapa: new Map(store.produktyRows().map(one => [one.kod, one])) };
  }
  return radkyNaChvili.mapa.get(kod);
}

/** Po zápisu výrobků (testy, katalog) — ať se nečte stará tabulka. */
export function zapomenRadkySamostatnych(): void { radkyNaChvili = null; setyNaChvili = null; }

export function samostatnyKus(kod: string, cast: number): { kod: string; cast: number } | null {
  const row = radekVyrobku(kod);
  if (!row || !row.typ) return null;
  const kus = cast < 0 ? { typ: row.typ, varianta: row.varianta } : row.casti?.[cast];
  if (!kus) return null;
  const motylek = kus.typ === 'kravata' && String(kus.varianta).startsWith('motylek');
  const kapesnicek = kus.typ === 'kapesnicek';
  if (!motylek && !kapesnicek) return null;
  /*
   * Nejdřív podle složení sady ve feedu (SETS). Patrik (21. 12.): u setu
   * starorůžových kšand s motýlkem (PST120M14 → TASKM14) byl motýlek
   * vyříznutý z fotky sady i s kousky pásků — samostatný PMJL14 má čistou
   * fotku, jen ho kód (PIOMJ…) nenašel.
   */
  if ((row.casti?.length ?? 0) > 0) {
    for (const k of slozeniSad().mapa.get(kod) ?? []) {
      const r = radekVyrobku(k);
      if (!r || !r.typ || k === kod) continue;
      if (motylek && r.typ === 'kravata' && r.varianta === kus.varianta) return { kod: k, cast: -1 };
      if (kapesnicek && r.typ === 'kapesnicek') return { kod: k, cast: -1 };
    }
  }
  if (!RADY_SAMOSTATNYCH.test(String(kod).toUpperCase())) return null;
  const K = String(kod).toUpperCase();
  let mot: string[] = [];
  let kap: string[] = [];
  let m: RegExpExecArray | null;
  if ((m = /^(PST120|DST70)BA(\d+R?)$/.exec(K))) {
    /* Pánský: nejdřív hotový motýlek (PMBA) — vázací (PMVZBA) je na fotce uvázaný rukou a nepravidelný */
    mot = m[1] === 'DST70' ? [`DMBA${m[2]}`, `MINIBA${m[2]}`] : [`PMBA${m[2]}`, `PMVZBA${m[2]}`];
    kap = [`PKSBA${m[2]}`];
  } else if ((m = /^(?:PMSK|PMKV)(N?\d+[ML])$/.exec(K)) || (m = /^PST120K(N?\d+[ML])$/.exec(K))) {
    mot = [`PIOMJ${m[1]}`];
    kap = [`KKDS${m[1]}`];
  } else if ((m = /^(PST120|DST70)([ML])(\d+)$/.exec(K))) {
    mot = [`${m[1] === 'DST70' ? 'PIODJ' : 'PIOMJ'}${m[3]}${m[2]}`];
  } else if ((m = /^(PST120|DST70)Q(\d+)$/.exec(K))) {
    mot = [`${m[1] === 'DST70' ? 'DMQ' : 'PMQ'}${m[2]}`];
  } else if ((m = /^LXS120(VL|V|J)(\d+)$/.exec(K))) {
    mot = [`${m[1] === 'VL' ? 'PMVL' : m[1] === 'V' ? 'PMKV' : 'PMKJ'}${m[2]}`];
    kap = m[1] === 'J' ? [`KAPJ${m[2]}`] : [];
  }
  for (const k of motylek ? mot : kap) {
    const r = radekVyrobku(k);
    if (!r || !r.typ) continue;
    if (motylek && r.typ === 'kravata' && r.varianta === kus.varianta) return { kod: k, cast: -1 };
    if (kapesnicek) {
      if (r.typ === 'kapesnicek') return { kod: k, cast: -1 };
      const i = (r.casti ?? []).findIndex(c => c.typ === 'kapesnicek');
      if (i >= 0) return { kod: k, cast: i };
    }
  }
  return null;
}

/**
 * Set „pro tátu a syna" (TASKMBA03) = pánský set (PST120BA03) a dětský
 * (DST70BA03) v jednom balení. Patrik (6. 12.): „sety pro tátu a syna by
 * mohly použít již vykreslené sety pro muže a pro chlapce… a založit dva
 * vzhledy dospělý/dětský". Na dospělém modelu se kreslí jako pánský, na
 * dětském jako dětský — oba se prodávají i samostatně a mají čisté fotky.
 * Null, když protějšky v katalogu nejsou (nebo nejsou zařazené).
 */
/*
 * Složení sad z feedu (SETS): kód → kódy kusů. Čte se jen kousek surového
 * XML a drží se pár vteřin — dvojiceSady se ptá za každý výrobek.
 */
let setyNaChvili: { kdy: number; mapa: Map<string, string[]>; dvojice: Map<string, { dospely: string; dite: string } | null> } | null = null;
function slozeniSad(): NonNullable<typeof setyNaChvili> {
  if (!setyNaChvili || Date.now() - setyNaChvili.kdy > 10000) {
    const mapa = new Map<string, string[]>();
    try {
      const rows = getDb().prepare(
        "SELECT code, substr(raw_xml, instr(raw_xml, '<SETS>'), 2000) AS s FROM ptrans_products WHERE instr(raw_xml, '<SETS>') > 0"
      ).all() as { code: string; s: string }[];
      for (const r of rows) {
        const blok = /<SETS>([\s\S]*?)<\/SETS>/.exec(r.s ?? '')?.[1] ?? '';
        const kody = [...blok.matchAll(/<CODE[^>]*>([^<]+)<\/CODE>/g)].map(one => one[1].trim()).filter(Boolean);
        if (kody.length) mapa.set(r.code, kody);
      }
    } catch { /* bez feedu jen podle kódu */ }
    setyNaChvili = { kdy: Date.now(), mapa, dvojice: new Map() };
  }
  return setyNaChvili;
}

/**
 * Protějšky setu pro tátu a syna podle složení ve feedu. Patrik (21. 12.):
 * TASKMBA05 (starorůžový) se kreslil šedě — podle čísla se vzal PST120BA05
 * (světle šedé kšandy), ale ten správný je PST120BA05R; TASKMBA06 dětský
 * protějšek nenašel vůbec (jmenuje se P00589). A sety kravat pro tátu
 * a syna (TASVL01 = PKVL01 + DKVL01L) se jako dvojice nepoznaly.
 *
 * Protějšek je výrobek, který se skládá jen z kusů této sady (pánské kšandy
 * s motýlkem PS120SRS + PMBA05), nebo kus sám (kravata PKVL01). Pro koho
 * je, se pozná z názvu; bere se ten, který pokryje nejvíc kusů.
 */
function dvojiceZeSlozeni(kod: string): { dospely: string; dite: string } | null {
  const sady = slozeniSad().mapa;
  const moje = sady.get(kod);
  if (!moje || moje.length < 2) return null;
  const kusy = new Set(moje);
  const kandidati: { kod: string; pokryva: number }[] = [];
  for (const [k, slozeni] of sady) {
    if (k === kod || !slozeni.length || !slozeni.every(one => kusy.has(one))) continue;
    kandidati.push({ kod: k, pokryva: slozeni.length });
  }
  for (const k of moje) kandidati.push({ kod: k, pokryva: 1 });
  let dospely: { kod: string; pokryva: number } | null = null;
  let dite: { kod: string; pokryva: number } | null = null;
  for (const c of kandidati) {
    if (!radekVyrobku(c.kod)?.typ) continue;
    const veky = proVek(nazevProduktu(c.kod), '') ?? [];
    const proDite = veky.includes('dite') && !veky.includes('dospely');
    const proDospeleho = veky.includes('dospely') && !veky.includes('dite');
    if (proDospeleho && (!dospely || c.pokryva > dospely.pokryva)) dospely = c;
    if (proDite && (!dite || c.pokryva > dite.pokryva)) dite = c;
  }
  return dospely && dite ? { dospely: dospely.kod, dite: dite.kod } : null;
}

export function dvojiceSady(kod: string): { dospely: string; dite: string } | null {
  const K = String(kod || '').toUpperCase();
  const cache = slozeniSad();
  if (cache.dvojice.has(K)) return cache.dvojice.get(K)!;
  let out: { dospely: string; dite: string } | null = null;
  /* Set pro tátu a syna (kód TAS…, nebo název) podle složení ve feedu, jinak postaru podle kódu */
  if (/^TAS/.test(K) || /pro tatu a syna|pre otca a syna|father (and|&) son/.test(bezDiakritiky(nazevProduktu(kod)))) out = dvojiceZeSlozeni(kod);
  if (!out) out = dvojiceZKodu(K);
  cache.dvojice.set(K, out);
  return out;
}

function dvojiceZKodu(K: string): { dospely: string; dite: string } | null {
  const m = /^TASKM(BA|L|Q|)(\d+)(R?)$/.exec(K);
  if (!m) return null;
  const rada = m[1] || 'M';
  /* TASKM02 ↔ PST120M2, TASKMBA05 ↔ PST120BA05R — zkouší se i bez nuly a s R */
  const cisla = [...new Set([m[2], String(Number(m[2]))])];
  const kandidati = (zaklad: string) => {
    const out: string[] = [];
    for (const n of cisla) out.push(`${zaklad}${rada}${n}${m[3]}`, `${zaklad}${rada}${n}R`);
    return out;
  };
  const najdi = (zaklad: string) => kandidati(zaklad).find(k => !!radekVyrobku(k)?.typ) ?? null;
  const dospely = najdi('PST120');
  const dite = najdi('DST70');
  return dospely && dite ? { dospely, dite } : null;
}

/** Kus protějšku, který odpovídá kusu setu (podle druhu, ne pořadí). */
export function kusDvojice(kodProtejsku: string, typ: ZkVrstvaTyp | '', cast: number, typHlavniho: ZkVrstvaTyp | ''): number | null {
  const r = radekVyrobku(kodProtejsku);
  if (!r || !r.typ) return null;
  const hledany = cast < 0 ? typHlavniho : typ;
  if (r.typ === hledany && cast < 0) return -1;
  const i = (r.casti ?? []).findIndex(c => c.typ === hledany);
  if (i >= 0) return i;
  return r.typ === hledany ? -1 : null;
}

/**
 * Set pro tátu a syna převezme zařazení, látky a schválení od pánského
 * setu (dětský má stejné kusy, jen menší). Ukáže se v kabině, až jsou
 * oba protějšky k vidění. Vrací, kolik setů se změnilo.
 */
export function prevezmiDvojice(): number {
  zapomenRadkySamostatnych();
  let zmeneno = 0;
  for (const row of store.produktyRows()) {
    const d = dvojiceSady(row.kod);
    if (!d) continue;
    const a = radekVyrobku(d.dospely);
    const b = radekVyrobku(d.dite);
    if (!a?.typ || !b?.typ) continue;
    const ok = (r: store.ZkProduktRow) => !r.kontrola || r.schvaleno;
    const kontrola = ok(a) && ok(b) ? '' : `Set pro tátu a syna — ukáže se, až budou schválené ${d.dospely} a ${d.dite}.`;
    const novy: store.ZkProduktRow = {
      ...row, typ: a.typ, varianta: a.varianta, hex: a.hex, vzorek: a.vzorek, vzorekCm: a.vzorekCm,
      casti: (a.casti ?? []).map(c => ({ ...c })), meritko: a.meritko ?? 1, kontrola,
      schvaleno: !!(a.schvaleno && b.schvaleno), variantaRucne: false
    };
    if (JSON.stringify(novy) === JSON.stringify(row)) continue;
    store.zapisProdukt(novy);
    zmeneno += 1;
  }
  zapomenRadkySamostatnych();
  return zmeneno;
}

export async function zFotky(
  urls: string | string[],
  typ: ZkVrstvaTyp | '' = '',
  varianta = '',
  nazev = '',
  casti: { typ: ZkVrstvaTyp; varianta: string }[] = []
): Promise<{ hex: string; vzorek: string; vzorekCm: number; casti: { hex: string; vzorek: string; vzorekCm: number }[]; bezVzorku?: boolean }> {
  const nic = { hex: '', vzorek: '', vzorekCm: 0, casti: [] };
  const adresy = (Array.isArray(urls) ? urls : [urls]).filter(Boolean);
  if (!adresy.length) return nic;
  /*
   * Kolik fotek: u kšand a sad všechny (do tří) — první fotka kšand je
   * detail spony, pásek je až na dalších. U ostatního stačí první, a
   * další se stáhne, jen když na první nic rozumného není.
   */
  const vic = typ === 'ksandy' || casti.length > 0;
  const fotky: Obraz[] = [];
  const stahni = async (url: string) => {
    try {
      const odpoved = await fetch(url);
      if (!odpoved.ok) return;
      fotky.push(dekoduj(Buffer.from(await odpoved.arrayBuffer())));
    } catch { /* fotka, která se nestáhne, nevadí — zkusí se další */ }
  };
  /* Kšandy: až šest fotek — první bývá detail spony, celý pásek je na dalších */
  for (const url of adresy.slice(0, typ === 'ksandy' ? 6 : vic ? 3 : 1)) await stahni(url);
  if (!fotky.length) return nic;
  const naData = (o: Obraz) => `data:image/png;base64,${uloz(o).toString('base64')}`;
  try {
    let hlavni: { obraz: Obraz; cm: number; roh?: boolean } | null = null;
    let hex = '';
    /* Kus sady, u kterého se na fotce nenašla látka barvy z názvu: starý vzorek pryč (byl z ponožek) */
    let bezVzorku = false;
    if (typ === 'kapesnicek') {
      hlavni = vzorekZFotky(fotky[0], typ, varianta, nazev);
    } else {
      const nazevKusu = castNazvu(nazev, typ, varianta);
      const prisne = nazevKusu !== nazev;
      const barvaKusu = prisne ? { barva: barvaZNazvu(nazevKusu, true) } : {};
      let latka = najdiLatku(fotky, typ, varianta, nazevKusu, casti.length && typ === 'ksandy' ? { jenKus: 'pasek', prisne, ...barvaKusu } : { prisne, ...barvaKusu });
      if ((!latka || latka.jistota < 0.3) && !vic && adresy.length > 1) {
        for (const url of adresy.slice(1, 3)) await stahni(url);
        latka = najdiLatku(fotky, typ, varianta, nazevKusu) ?? latka;
      }
      if (latka) { hlavni = { obraz: latka.obraz, cm: latka.cm }; if (latka.jistota >= 0.25) hex = latka.hex; }
      /* Nejistý výřez u sady, ale název kusu barvu říká — barva z názvu, ne z fotky plné ponožek */
      const zNazvu = prisne ? barvaZNazvu(nazevKusu, true) : null;
      if (!hex && zNazvu) hex = rgbNaHex(zNazvu);
      if (prisne && !latka && zNazvu) bezVzorku = true;
    }
    if (!hex) {
      const mensi = zmensi(fotky[0], Math.max(1, Math.round(fotky[0].sirka / 300)));
      hex = barvaProduktu(mensi).hex;
    }
    /*
     * Kusy sady: motýlek u kšand se hledá jako křídlo mezi pásky. Barva
     * z názvu („Cihlové kšandy s motýlkem") platí i pro něj, jen když
     * název neříká, že má vzor („…s květovaným motýlkem").
     */
    const vzorVNazvu = /kvet|vzor|kostk|ornament|paisley|pruh|puntik|barevn|kar[oa]/.test(bezDiakritiky(nazev));
    const vysledkyCasti = casti.map(c => {
      const jenKus = c.typ === 'kravata' && c.varianta.startsWith('motylek') ? 'motylek' as const : undefined;
      if (!jenKus) return { hex: '', vzorek: '', vzorekCm: 0 };
      const l = najdiLatku(fotky, c.typ, c.varianta, nazev, vzorVNazvu ? { jenKus, barva: null } : { jenKus });
      return l ? { hex: l.hex, vzorek: naData(l.obraz), vzorekCm: l.cm } : { hex: '', vzorek: '', vzorekCm: 0 };
    });
    /*
     * Kapesníček sady je skoro vždy z látky motýlku („set s květinovým
     * vzorem – kšandy, motýlek a kapesníček"). Bez toho zůstal šedý
     * (LXS120V17, Patrik 2. 12.: „ta poslední sada je mimo úplně").
     * „Jednobarevný kapesníček" dostane barvu výrobku, „bílý" bílou.
     */
    const n = bezDiakritiky(nazev);
    const motylek = vysledkyCasti.find((v, i) => casti[i].typ === 'kravata' && v.vzorek);
    casti.forEach((c, i) => {
      if (c.typ !== 'kapesnicek' || vysledkyCasti[i].vzorek) return;
      const nazevKap = castNazvu(nazev, 'kapesnicek');
      const barvaKap = nazevKap !== nazev ? barvaZNazvu(nazevKap, true) : null;
      /* Na fotce je kapesníček vidět a má jinou barvu než hlavní kus (krémový pod puntíkovaným motýlkem, PMKV92) */
      const vedle = hex && typ === 'kravata' && varianta.startsWith('motylek') && !/drev/.test(n)
        ? kapesnicekVedle(fotky[0], hex, hlavni && !hlavni.roh ? prumerHex(hlavni.obraz) : '') : null;
      if (/bil\S* kapesn/.test(n)) vysledkyCasti[i] = { hex: '#f1ede3', vzorek: '', vzorekCm: 0 };
      else if (barvaKap) vysledkyCasti[i] = { hex: rgbNaHex(barvaKap), vzorek: '', vzorekCm: 0 };
      else if (vedle) vysledkyCasti[i] = { hex: vedle.hex, vzorek: '', vzorekCm: 0 };
      /*
       * „Motýlek … včetně kapesníčku", „kravata … s kapesníčkem": kapesníček
       * je z téže látky. Dřív dostal jen barvu (často skoro černou) — na
       * modelu byl k modrému květovanému motýlku černý (PMKV06, PMKV05).
       */
      else if (hlavni && typ === 'kravata' && !/sada|\bset\b|jednobarevn/.test(n)
        && /(vcetne|s|se|a) kapesn/.test(n)) {
        vysledkyCasti[i] = { hex, vzorek: naData(hlavni.obraz), vzorekCm: hlavni.cm };
      }
      else if (/jednobarevn\S* kapesn/.test(n) || !motylek) vysledkyCasti[i] = { hex, vzorek: '', vzorekCm: 0 };
      else vysledkyCasti[i] = { ...motylek };
    });
    return {
      hex,
      vzorek: hlavni ? naData(hlavni.obraz) : '',
      vzorekCm: hlavni?.cm ?? 0,
      casti: vysledkyCasti,
      ...(bezVzorku ? { bezVzorku } : {})
    };
  } catch {
    return nic;
  }
}

/** Adresy fotek produktu z katalogu — hlavní a pár dalších. */
export function fotkyProduktu(kod: string, kolik = 3): string[] {
  /* Vlastní fotky pro kabinu napřed — člověk je nahrál právě proto, že fotky z e-shopu nestačí */
  const vlastni = vlastniFotky(kod).map(one => one.url);
  try {
    const row = getDb().prepare('SELECT image, images FROM products WHERE code = ?').get(kod) as { image?: string; images?: string } | undefined;
    const vse = [row?.image ?? '', ...String(row?.images ?? '').split('\n')].map(one => one.trim()).filter(Boolean);
    return [...new Set([...vlastni, ...vse])].slice(0, Math.max(kolik, vlastni.length + 1));
  } catch { return vlastni.slice(0, kolik); }
}

/* ------------------------------------------------- vlastní fotky pro kabinu */

/**
 * Fotka výrobku pro kabinu, kterou nahrál člověk (Patrik, 5. 12.: „přidej
 * i možnost dodat další foto jen k vytvoření vzoru pro kabinu, kdyby
 * použité foto z eshopu nějak nedostačovalo"). Leží na disku u kabiny,
 * na e-shop nejde; ve všem čtení fotek (rozpoznání, výřez, vzor, koncovky
 * kšand, kontrola AI) je první.
 */
const VLASTNI = 'vlastni:';

function slozkaVlastnich(kod: string): string {
  return path.join(store.zkDir(), 'vlastni-fotky', String(kod).replace(/[^\w.-]+/g, '_'));
}

export function vlastniFotky(kod: string): { id: string; url: string; soubor: string }[] {
  try {
    const dir = slozkaVlastnich(kod);
    if (!fs.existsSync(dir)) return [];
    return fs.readdirSync(dir).filter(one => /\.(png|jpe?g|webp)$/i.test(one)).sort()
      .map(one => ({ id: one, url: `${VLASTNI}${kod}/${one}`, soubor: path.join(dir, one) }));
  } catch { return []; }
}

export function pridejVlastniFotku(kod: string, data: Buffer): string {
  const obraz = dekoduj(data);
  if (obraz.sirka < 80 || obraz.vyska < 80) throw new Error('Fotka je moc malá — nahraj aspoň 300 × 300 bodů.');
  const dir = slozkaVlastnich(kod);
  fs.mkdirSync(dir, { recursive: true });
  /* Uloží se jako PNG (čte se bez Electronu i ve zkouškách), zmenšená na rozumnou velikost */
  const k = Math.min(1, 1600 / Math.max(obraz.sirka, obraz.vyska));
  const mensi = k < 1 ? prevzorkuj(obraz, Math.round(obraz.sirka * k), Math.round(obraz.vyska * k)) : obraz;
  const id = `${Date.now()}.png`;
  fs.writeFileSync(path.join(dir, id), uloz(mensi));
  return id;
}

export function smazVlastniFotku(kod: string, id: string): void {
  const f = vlastniFotky(kod).find(one => one.id === id);
  if (f) fs.unlinkSync(f.soubor);
}

/**
 * Fotka produktu — stažená jednou, pak z disku.
 *
 * Rozpoznání, vykreslení i „znovu" sahají na tytéž fotky; každé stažení
 * z CDN je půl vteřiny až vteřina a u šesti fotek a tří kroků se to
 * u pěti set produktů sčítá na hodiny čekání. Uloží se původní bajty
 * (JPEG je malý), dekóduje se při použití.
 */
const fotkyVPameti = new Map<string, Obraz>();
export async function stahniFotku(url: string): Promise<Obraz | null> {
  if (url.startsWith(VLASTNI)) {
    const [kod, id] = url.slice(VLASTNI.length).split('/');
    const f = vlastniFotky(kod).find(one => one.id === id);
    try { return f ? dekoduj(fs.readFileSync(f.soubor)) : null; } catch { return null; }
  }
  const mam = fotkyVPameti.get(url);
  if (mam) return mam;
  const soubor = path.join(store.zkDir(), 'fotky', crypto.createHash('sha1').update(url).digest('hex'));
  let data: Buffer | null = null;
  try { if (fs.existsSync(soubor)) data = fs.readFileSync(soubor); } catch { /* stáhne se znovu */ }
  if (!data) {
    try {
      const odpoved = await fetch(url);
      if (!odpoved.ok) return null;
      data = Buffer.from(await odpoved.arrayBuffer());
      fs.mkdirSync(path.dirname(soubor), { recursive: true });
      fs.writeFileSync(soubor, data);
    } catch { return null; }
  }
  try {
    const o = dekoduj(data);
    /* Pár posledních v paměti — schvalování skáče mezi sousedními produkty */
    fotkyVPameti.set(url, o);
    if (fotkyVPameti.size > 24) fotkyVPameti.delete(fotkyVPameti.keys().next().value as string);
    return o;
  } catch { return null; }
}

/**
 * Kousek látky z fotky — větší, bez švů a se známou velikostí.
 *
 * Patrik (23. 11.): textura kravaty na modelu „nevypadá vůbec jak by
 * měla". Tři důvody, každý viditelný:
 *
 *  1. **měřítko** — vzorek se dláždil bod na bod, takže 2,5 cm látky
 *     z fotky vyšlo na modelu přes osm centimetrů a z drobných kytek
 *     byly talíře, ze kterých se na úzkou kravatu vešel jen kus;
 *  2. **švy** — čtvereček dlážděný vedle sebe má na každém kraji hranu
 *     a na kravatě se z toho dělají pruhy;
 *  3. **rozlišení** — vzorek se bral z fotky zmenšené na 300 bodů.
 *
 * Teď se bere z fotky zmenšené na 600 bodů, co největší kus, který je
 * celý na výrobku, a zrcadlí se do dlaždice 2 × 2 (navazuje na všech
 * stranách). K němu se odhadne, **kolik centimetrů látky ukazuje**:
 * u motýlka z jeho šířky na fotce (známe ji z katalogu), u ostatních
 * z obvyklého záběru fotek na e-shopu. Kabina ho podle toho zmenší.
 */
export function vzorekZFotky(
  obraz: Obraz,
  typ: ZkVrstvaTyp | '' = '',
  varianta = '',
  nazev = ''
): { obraz: Obraz; cm: number; roh?: boolean } | null {
  const sirka = 600;
  const vetsi = zmensi(obraz, Math.max(1, Math.round(obraz.sirka / sirka)));
  /*
   * Kapesníček: z kapsy kouká špička. Bílý kapesníček s barevným lemem
   * se dřív vydláždil jako „průměrná" látka a na modelu byl celý
   * barevný (Patrik, 23. 11.). Fotky na e-shopu ho ukazují jako
   * kosočtverec — horní roh fotky je přesně ta špička i s lemem, a ten
   * se na šablonu položí celý, ne po dlaždicích.
   */
  if (typ === 'kapesnicek') {
    /* Plná fotka (ne zmenšená) — špička se bere ve skutečné velikosti jako při vykreslení */
    const roh = rohVyrobku(obraz, /\blem(em|y|u)?\b/i.test(nazev));
    /* Záporné „cm" = roh, kreslí se přes celý tvar (a nečte se znovu jako starý vzorek) */
    if (roh) return { obraz: roh, cm: -1, roh: true };
  }
  /*
   * Revize (24. 11.): výběr místa, vyrovnání světla a dlaždice bez švů
   * jsou v latka.ts — viz tam, proč (spona místo pásku, kaleidoskop).
   */
  const latka = najdiLatku([obraz], typ, varianta, nazev);
  if (latka) return { obraz: latka.obraz, cm: latka.cm };
  return null;
}

/**
 * Horní roh výrobku na fotce (kapesníček jako kosočtverec) — špička i s lemem.
 *
 * Roh se **přetáhne na tvar šablony**: trojúhelník špičky z fotky se
 * afinně namapuje na trojúhelník, který z kapsy kouká v kabině (špička
 * kousek vpravo od středu, základna u kapsy). Hrany kosočtverce tak
 * padnou na hrany šablony a lem bílého kapesníčku je vidět tam, kde má
 * být — po obou horních hranách, ne jako barevná skvrna uprostřed.
 * Kabina obrázek natáhne přes obdélník vrstvy, takže na velikosti
 * (pánský, dětský) nezáleží.
 */
export const ROH_SABLONY = { apex: [0.62, 0], levy: [0, 1], pravy: [1, 0.92] } as const;

function rohVyrobku(obraz: Obraz, sLemem = false): Obraz | null {
  /*
   * Patrik (3. 12.): lem v náhledu „stále nějaký zkreslený". Dřív se roh
   * přetahoval trojúhelníkem bez ohledu na pohled shora a složení na
   * čtvrtinu — teď stejně jako při vykreslení (kapesnicekZRohu): pomocná
   * šablona ve tvaru ROH_SABLONY o šířce 8,5 cm.
   */
  const W = 340; const H = Math.round(W * 84 / 160);
  const A = { x: ROH_SABLONY.apex[0] * W, y: ROH_SABLONY.apex[1] * H };
  const L = { x: ROH_SABLONY.levy[0] * W, y: ROH_SABLONY.levy[1] * H };
  const R = { x: ROH_SABLONY.pravy[0] * W, y: ROH_SABLONY.pravy[1] * H };
  const tvar = novyObraz(W, H);
  const strana = (p: { x: number; y: number }, q: { x: number; y: number }, x: number, y: number) => (q.x - p.x) * (y - p.y) - (q.y - p.y) * (x - p.x);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const px0 = x + 0.5; const py0 = y + 0.5;
    const s1 = strana(A, L, px0, py0); const s2 = strana(L, R, px0, py0); const s3 = strana(R, A, px0, py0);
    if ((s1 >= 0 && s2 >= 0 && s3 >= 0) || (s1 <= 0 && s2 <= 0 && s3 <= 0)) {
      const i = (y * W + x) * 4; tvar.body[i] = 128; tvar.body[i + 1] = 128; tvar.body[i + 2] = 128; tvar.body[i + 3] = 255;
    }
  }
  const v = kapesnicekZRohu(tvar, [obraz], W / 8.5, 23, sLemem);
  if (!v) return null;
  /* Mimo trojúhelník barva z nejbližšího řádku, ať náhled nemá černé rohy */
  const o = v.obraz;
  for (let y = 0; y < H; y++) {
    let posl = -1;
    for (let x = 0; x < W; x++) { const i = (y * W + x) * 4; if (o.body[i + 3]) posl = i; }
    for (let x = 0; x < W; x++) {
      const i = (y * W + x) * 4;
      if (!o.body[i + 3] && posl >= 0) { o.body[i] = o.body[posl]; o.body[i + 1] = o.body[posl + 1]; o.body[i + 2] = o.body[posl + 2]; }
      o.body[i + 3] = 255;
    }
  }
  return o;
}

/** Dlaždice 2 × 2 ze zrcadlených kopií — navazuje na všech stranách, bez švů. */
export function zrcadli(o: Obraz): Obraz {
  const out = novyObraz(o.sirka * 2, o.vyska * 2);
  for (let y = 0; y < out.vyska; y++) {
    const zy = y < o.vyska ? y : 2 * o.vyska - 1 - y;
    for (let x = 0; x < out.sirka; x++) {
      const zx = x < o.sirka ? x : 2 * o.sirka - 1 - x;
      const z = (zy * o.sirka + zx) * 4;
      const k = (y * out.sirka + x) * 4;
      out.body[k] = o.body[z]; out.body[k + 1] = o.body[z + 1];
      out.body[k + 2] = o.body[z + 2]; out.body[k + 3] = 255;
    }
  }
  return out;
}

/** Verze způsobu, jakým se vzorek z fotky bere. Změna = při projití katalogu znovu. */
/* 6 (3. 12.): kapesníček — špička ve skutečné velikosti jako při vykreslení */
/* 7 (8. 12.): dlaždice podle raportu látky (raport.ts) — bez švů a dvojníků */
const VERZE_VZORKU = '7';
/* 3. 12.: znovu i sady — kapesníček sady dostane látku motýlku (byl šedý); 5. 12.: kus sady podle části názvu, kapesníček „včetně“ z látky výrobku */
const VERZE_KSAND = '2026-12-05';
/*
 * 5. 12.: barva z názvu podle první zmínky a u sad podle části názvu
 * (KPK24 bílá kravata, PKHVB24 černá, bordó kšandy s černou kůží černé).
 * Znovu se přečtou jen výrobky, kterých se změna týká.
 */
const VERZE_NAZVU = '2026-12-05';
/*
 * Regaty (7. 12.): látka se brala z uzlu (věžička skladů) nebo z košile
 * a na modelu byla „cihlová zeď". Teď z listu pod uzlem — přečtou se znovu.
 */
const VERZE_REGAT = '2026-12-07';

/** Mění se u výrobku barva podle názvu s novým čtením? Pak se vzorek přečte znovu. */
export function dotceNazvem(nazev: string): boolean {
  const n = String(nazev ?? '');
  if (!n) return false;
  const stara = JSON.stringify(barvaZNazvuPodlePoradi(n));
  if (stara !== JSON.stringify(barvaZNazvu(n))) return true;
  return (['kravata', 'ksandy', 'kapesnicek'] as const).some(typ => castNazvu(n, typ) !== n);
}

/** Látky nahrané ručně — `kod` pro hlavní kus, `kod~1` pro část sady. Projití katalogu je nepřepíše. */
export function nahraneLatky(): Set<string> {
  try {
    const seznam = JSON.parse(getSetting('zkNahraneLatky', '[]') || '[]');
    return new Set(Array.isArray(seznam) ? seznam.map(String) : []);
  } catch { return new Set(); }
}

/**
 * Látka z nahrané fotky — pro hlavní kus (`cast` = -1) nebo část sady.
 *
 * Patrik (23. 11.): u sad je na fotce víc věcí a z jedné fotky se látka
 * každého kusu spolehlivě vystřihnout nedá. Fotka jednotlivého kusu
 * (nebo detail látky) to vyřeší — a jde použít i tam, kde se vzorek
 * z fotky e-shopu nepovedl.
 */
export function latkaZFotky(kod: string, cast: number, data: Buffer): { hex: string; vzorek: string } {
  const row = store.produktyRows().find(one => one.kod === kod);
  if (!row || !row.typ) throw new Error('Produkt v kabině není zařazený.');
  const obraz = dekoduj(data);
  const mensi = zmensi(obraz, Math.max(1, Math.round(obraz.sirka / 300)));
  const hex = barvaProduktu(mensi).hex;
  const kus = cast >= 0 ? row.casti?.[cast] : null;
  if (cast >= 0 && !kus) throw new Error('Tahle část sady neexistuje.');
  const typ = (kus ? kus.typ : row.typ) as ZkVrstvaTyp;
  const varianta = kus ? kus.varianta : row.varianta;
  const latka = vzorekZFotky(obraz, typ, varianta);
  const vzorek = latka ? `data:image/png;base64,${uloz(latka.obraz).toString('base64')}` : '';
  if (!vzorek && !hex) throw new Error('Z fotky se látka nedala přečíst — zkus fotku s výrobkem na světlém pozadí.');
  if (kus) {
    const casti = [...(row.casti ?? [])];
    casti[cast] = { ...kus, hex: hex || kus.hex, vzorek: vzorek || kus.vzorek, vzorekCm: latka?.cm ?? kus.vzorekCm };
    store.zapisProdukt({ ...row, casti });
  } else {
    store.zapisProdukt({ ...row, hex: hex || row.hex, vzorek: vzorek || row.vzorek, vzorekCm: latka?.cm ?? row.vzorekCm });
  }
  const nahrane = nahraneLatky();
  nahrane.add(cast >= 0 ? `${kod}~${cast}` : kod);
  setSetting('zkNahraneLatky', JSON.stringify([...nahrane]));
  return { hex, vzorek };
}

/* ---------------------------------------------------------- dotřídění */

const SYSTEM = `Třídíš doplňky k obleku do kategorií pro zkušební kabinu e-shopu.

Dostaneš seznam produktů (kód, název, kategorie). U každého řekni, na které
místo na modelu patří. Možnosti:
${ZK_VRSTVY.filter(one => one.zbozi)
    .map(one => `- ${one.typ} (${one.nazev}) — varianty: ${one.varianty.map(v => v.id).join(', ')}`)
    .join('\n')}

Obleky, saka, košile ani kalhoty v seznamu nejsou schválně: ty se neprodávají
a v kabině jsou jen kulisa, kterou si zákazník nastaví barvou. Když produkt na
model nepatří (dárkový poukaz, čisticí sada, obal), vrať prázdný typ. Nehádej: radši prázdný typ než špatné zařazení — špatně
zařazený produkt zákazníkovi v kabině obleče kravatu místo pásku.

Vrať JEN JSON bez komentářů:
{"produkty":[{"kod":"...","typ":"sako","varianta":"jednoradove"}]}`;

/**
 * Nechá model dotřídit, co se podle slov zařadit nedalo.
 *
 * Posílá se po dávkách a jen kód, název a kategorie — fotky ani ceny
 * model k rozhodnutí nepotřebuje a byl by to zbytečně drahý dotaz.
 */
export async function dotridAi(produkty: { kod: string; nazev: string; kategorie: string }[]): Promise<Map<string, Zarazeni>> {
  const out = new Map<string, Zarazeni>();
  if (produkty.length === 0) return out;
  const model = getSetting('fastModel', 'claude-haiku-4-5-20251001')!;
  const davka = 60;
  for (let i = 0; i < produkty.length; i += davka) {
    const kus = produkty.slice(i, i + davka);
    const seznam = kus.map(one => `${one.kod} | ${one.nazev} | ${one.kategorie}`).join('\n');
    const odpoved = await ask(model, SYSTEM, seznam, 4000);
    try {
      const json = JSON.parse(odpoved.slice(odpoved.indexOf('{'), odpoved.lastIndexOf('}') + 1));
      for (const row of json.produkty ?? []) {
        if (!row?.kod || !row?.typ) continue;
        if (!ZK_VRSTVY.some(one => one.typ === row.typ && one.zbozi)) continue;
        out.set(String(row.kod), {
          typ: row.typ,
          varianta: String(row.varianta || vrstvaDef(row.typ).varianty[0]?.id || ''),
          jiste: false
        });
      }
    } catch { /* nečitelná dávka se prostě nezařadí a zůstane na člověku */ }
  }
  return out;
}

/* ------------------------------------------------------------ průchod */

export interface Prubeh { hotovo: number; celkem: number; co: string }

/**
 * Projde katalog a doplní, co kam patří a jakou to má barvu.
 *
 * Ručně opravené produkty zůstávají, jak jsou — i když se jejich fotka
 * mezitím změnila.
 */
export async function projdiKatalog(
  options: { sAi?: boolean; sBarvami?: boolean; hlas?: (p: Prubeh) => void } = {}
): Promise<{ zarazeno: number; obarveno: number; nezarazeno: number }> {
  const zname = new Map(store.produktyRows().map(one => [one.kod, one]));
  const strankaPrvni = listProducts({ limit: 1 });
  const celkem = strankaPrvni.total;
  const krok = 200;

  let zarazeno = 0;
  let obarveno = 0;
  const kAi: { kod: string; nazev: string; kategorie: string }[] = [];
  const kBarve: { kod: string; url: string }[] = [];
  /* Názvy kvůli barvě („Béžové kšandy" nejsou černé, i když je na fotce černá spona) */
  const nazvy = new Map<string, string>();
  /*
   * Vzorky se čtou znovu, když se změnil způsob, jakým se z fotky berou
   * (kapesníček teď bere roh s lemem). Ručně nahrané látky zůstávají.
   */
  const verzeVzorku = getSetting('zkVzorkyVerze', '') === VERZE_VZORKU;
  /* Kšandy (2. 12.): vzorek byl často spona nebo kůže — přečtou se znovu, i když jiné ne */
  const verzeKsand = getSetting('zkVzorkyKsandy', '') === VERZE_KSAND;
  const verzeNazvu = getSetting('zkVzorkyNazvu', '') === VERZE_NAZVU;
  const verzeRegat = getSetting('zkVzorkyRegaty', '') === VERZE_REGAT;
  const nahrane = nahraneLatky();

  for (let offset = 0; offset < celkem; offset += krok) {
    const strana = listProducts({ limit: krok, offset });
    if (strana.items.length === 0) break;
    options.hlas?.({ hotovo: offset, celkem, co: 'Třídím podle názvu' });
    for (const produkt of strana.items) {
      nazvy.set(produkt.code, produkt.title?.cz ?? '');
      const stare = zname.get(produkt.code);
      /*
       * Vzorek z dřívějška je malý (56 bodů z fotky zmenšené na 300) a neví
       * se, kolik centimetrů látky ukazuje — na modelu pak kytky vyšly
       * jako talíře. Takový se přečte znovu, i u schváleného produktu.
       */
      const staryVzorek = (!stare?.vzorekCm || !verzeVzorku || (!verzeKsand && (stare?.typ === 'ksandy' || !!stare?.casti?.length))
        || (!verzeNazvu && dotceNazvem(produkt.title?.cz ?? ''))
        || (!verzeRegat && stare?.typ === 'kravata' && stare.varianta === 'regata')) && !nahrane.has(produkt.code);
      if (stare?.schvaleno) {
        /*
         * Schválený produkt si nechá typ i barvu, ale **varianta se
         * přepočítá**, pokud ji nevybral člověk: dřív byla jen „kravata"
         * a „motýlek", a dětská kravata tak na modelu vyšla jako sedmička.
         */
        if (stare.typ && !stare.variantaRucne) {
          const nalez = zarad(produkt.title?.cz ?? '', produkt.category ?? '', rozmerProduktu(produkt.code), textSady(produkt.code));
          const novaSada = !!nalez.typ && (!!nalez.casti?.length || !!nalez.kontrola)
            && !stare.casti?.length && !stare.kontrola;
          if (novaSada) {
            /*
             * Schválená sada z doby, kdy aplikace sady neznala: na modelu
             * byl jen první kus (nebo dokonce ten špatný). Zařadí se
             * znovu a čeká na kontrolu — schválení se zruší.
             */
            store.zapisProdukt({
              ...stare, typ: nalez.typ as ZkVrstvaTyp, varianta: nalez.varianta,
              casti: (nalez.casti ?? []).map(c => ({ ...c, hex: stare.hex, vzorek: '' })),
              kontrola: nalez.kontrola || '', schvaleno: false
            });
            zarazeno += 1;
          } else if (nalez.typ === stare.typ && nalez.varianta && nalez.varianta !== stare.varianta) {
            store.zapisProdukt({ ...stare, varianta: nalez.varianta });
            zarazeno += 1;
          }
        }
        if (staryVzorek && produkt.image) kBarve.push({ kod: produkt.code, url: produkt.image });
        continue;
      }
      const nalez = zarad(produkt.title?.cz ?? '', produkt.category ?? '', rozmerProduktu(produkt.code), textSady(produkt.code));
      if (!nalez.typ) {
        kAi.push({ kod: produkt.code, nazev: produkt.title?.cz ?? '', kategorie: produkt.category ?? '' });
        continue;
      }
      /* Části sady si nechají látku, kterou už mají (třeba ručně nahranou) */
      const casti = (nalez.casti ?? []).map(c => {
        const mela = stare?.casti?.find(one => one.typ === c.typ);
        return mela ? { ...mela, varianta: mela.varianta || c.varianta } : { ...c, hex: stare?.hex ?? '', vzorek: '' };
      });
      store.zapisProdukt({
        kod: produkt.code,
        typ: nalez.typ,
        varianta: stare?.variantaRucne && stare.typ === nalez.typ ? stare.varianta : nalez.varianta,
        hex: stare?.rucne ? stare.hex : (stare?.hex ?? ''),
        vzorek: stare?.vzorek ?? '',
        vzorekCm: stare?.vzorekCm ?? 0,
        rucne: !!stare?.rucne,
        variantaRucne: !!stare?.variantaRucne && stare.typ === nalez.typ,
        casti,
        kontrola: nalez.kontrola ?? '',
        meritko: stare?.meritko ?? 1,
        velikosti: (produkt.variants?.length ?? 0) > 0,
        schvaleno: false
      });
      zarazeno += 1;
      if ((!stare?.hex || staryVzorek) && produkt.image && !/^TASKM/i.test(produkt.code)) {
        kBarve.push({ kod: produkt.code, url: produkt.image });
      }
    }
  }

  if (options.sAi !== false && kAi.length) {
    options.hlas?.({ hotovo: celkem, celkem, co: `Dotřiďuji ${kAi.length} produktů` });
    const dotridene = await dotridAi(kAi);
    for (const [kod, nalez] of dotridene) {
      if (!nalez.typ) continue;
      store.zapisProdukt({
        kod, typ: nalez.typ, varianta: nalez.varianta, hex: '', vzorek: '',
        rucne: false, velikosti: false, schvaleno: false
      });
      zarazeno += 1;
    }
  }

  if (options.sBarvami !== false) {
    for (let i = 0; i < kBarve.length; i++) {
      options.hlas?.({ hotovo: i, celkem: kBarve.length, co: 'Čtu barvy a vzory z fotek' });
      const row0 = store.produktyRows().find(one => one.kod === kBarve[i].kod);
      if (!row0) continue;
      const fotky = fotkyProduktu(kBarve[i].kod, row0.typ === 'ksandy' ? 6 : 3);
      const nazev = nazvy.get(kBarve[i].kod) ?? '';
      const nalez = await zFotky(fotky.length ? fotky : [kBarve[i].url], row0.typ as ZkVrstvaTyp, row0.varianta, nazev,
        (row0.casti ?? []).map(c => ({ typ: c.typ, varianta: c.varianta })));
      if (!nalez.hex && !nalez.vzorek) continue;
      const row = store.produktyRows().find(one => one.kod === kBarve[i].kod);
      if (!row) continue;
      /* Ručně opravená barva zůstane; vzorek látky se ale přečte i tak */
      const hex = row.rucne ? row.hex : (nalez.hex || row.hex);
      /* Kšandy: starý vzorek se nenechává, když nový nevyšel — byl to často kus spony (kreslí se úplet) */
      const ksand = row.typ === 'ksandy';
      store.zapisProdukt({
        ...row,
        hex,
        vzorek: nalez.vzorek || (ksand || nalez.bezVzorku ? '' : row.vzorek),
        vzorekCm: nalez.vzorek ? nalez.vzorekCm : ksand || nalez.bezVzorku ? 0 : row.vzorekCm,
        /*
         * Kusy sady: látka z fotky, kde ji jde najít (motýlek mezi pásky),
         * jinak aspoň barva. Ručně nahranou nebo od AI nepřepisuje — a
         * kontrolu to nenahrazuje.
         */
        casti: (row.casti ?? []).map((c, ci) => {
          const n = nalez.casti[ci];
          if (nahrane.has(`${row.kod}~${ci}`) || (row.ai && c.vzorek)) return c;
          /* Kus prodávaný i samostatně: látka z jeho čisté fotky, ne ze sady */
          const dvojce = samostatnyKus(row.kod, ci);
          const jeho = dvojce ? store.produktyRows().find(one => one.kod === dvojce.kod) : undefined;
          const jehoKus = jeho ? (dvojce!.cast < 0 ? jeho : jeho.casti?.[dvojce!.cast]) : undefined;
          if (jehoKus?.vzorek) return { ...c, hex: jehoKus.hex || c.hex, vzorek: jehoKus.vzorek, vzorekCm: jehoKus.vzorekCm };
          if (n?.vzorek) return { ...c, hex: n.hex || c.hex, vzorek: n.vzorek, vzorekCm: n.vzorekCm };
          if (n?.hex && !c.vzorek && !c.hex) return { ...c, hex: n.hex };
          return c.vzorek || c.hex ? c : { ...c, hex };
        })
      });
      obarveno += 1;
    }
    setSetting('zkVzorkyVerze', VERZE_VZORKU);
    setSetting('zkVzorkyKsandy', VERZE_KSAND);
    setSetting('zkVzorkyNazvu', VERZE_NAZVU);
    setSetting('zkVzorkyRegaty', VERZE_REGAT);
  }
  /* Sety pro tátu a syna až nakonec — berou z pánského setu, který právě dostal látky */
  zarazeno += prevezmiDvojice();

  return { zarazeno, obarveno, nezarazeno: Math.max(0, kAi.length - zarazeno) };
}

/* ------------------------------------------------- produkty pro kabinu */

/**
 * Cena jako číslo.
 *
 * Z feedu chodí cena jako text („1 790 Kč", „1.790,00 Kč") — kabina z ní
 * ale počítá součet celého vzhledu. Mezery i nedělitelné mezery pryč,
 * čárka je desetinná tečka, tečka mezi trojicemi je oddělovač tisíců.
 */
export function cenaNaCislo(text: string): number {
  const cisty = String(text || '')
    .replace(/[\s\u00a0\u202f]/g, '')
    .replace(/[^0-9,.]/g, '')
    .replace(/\.(?=\d{3}\b)/g, '')
    .replace(',', '.');
  const cislo = Number.parseFloat(cisty);
  return Number.isFinite(cislo) ? cislo : 0;
}

/** Produkty, jak je potřebuje kabina — jen ty zařazené a s adresou. */
/**
 * Komu je produkt určený, pokud to z názvu nebo kategorie plyne.
 *
 * Dětský motýlek na dospělém modelu je nabídka, která nemá co udělat —
 * a dospělé kšandy na dítěti radí velikost, která nikdy nesedne. Co se
 * nepozná, platí pro všechny: hádat tady znamená schovat zboží.
 */
export function proVek(nazev: string, kategorie: string): ZkVek[] | undefined {
  const t = bezDiakritiky(`${nazev} ${kategorie}`);
  const jmeno = bezDiakritiky(nazev);
  if (/kojenec|miminko|baby|newborn/.test(t)) return ['kojenec', 'dite'];
  /* MINI motýlek je pro nejmenší — na kojence spíš než na školáka */
  if (/\bmini\b/.test(jmeno) && /detsk/.test(jmeno)) return ['kojenec', 'dite'];
  /* Set pro tátu a syna: na dospělém i dětském modelu (dvojiceSady) */
  if (/pro tatu a syna|pre otca a syna|otec a syn|father (and|&) son/.test(jmeno)) return ['dospely', 'dite'];
  if (/detsk|deti|pro deti|kids|child|junior/.test(jmeno)) return ['dite', 'kojenec'];
  /*
   * Co není dětské, je pro dospělého. Dřív to „platilo pro všechny"
   * a pánská kravata zůstala viset na dětském modelu (Patrik, 23. 11.).
   * Kategorie se tu nebere: „Kravaty pro tátu a syna" obsahují oboje.
   */
  return ['dospely'];
}

/**
 * Do kabiny jen schválené produkty? Při postupném schvalování katalogu
 * (Patrik, 25. 11.) se dá zapnout, ať zákazník nevidí kus, na který se
 * ještě nikdo nepodíval. Vypnuto = jako dosud (schválit musí jen sady).
 */
/*
 * Pro koho výrobek je, určené ručně (Patrik, 20. 12.: „musí aplikace
 * vědět, které doplňky jsou pro dospělého, které pro děti — šle pro dítě
 * i kojence —, které jen pro větší dítě a které jen pro kojence").
 * Automaticky to plyne z varianty a názvu (vekyVyrobku); kde se to
 * netrefí, nastaví se u výrobku. Nastavení jde s ostatními přes trezor.
 */
const VEKY_RUCNE = 'zkVekyRucne';
export const VOLBY_VEKU: Record<string, ZkVek[]> = {
  dospely: ['dospely'], dite: ['dite'], kojenec: ['kojenec'], 'dite+kojenec': ['dite', 'kojenec'], 'dospely+dite': ['dospely', 'dite']
};
export function vekyRucne(): Record<string, string> {
  try { return JSON.parse(getSetting(VEKY_RUCNE, '{}') || '{}') || {}; } catch { return {}; }
}
export function ulozVekyRucne(kod: string, volba: string): string {
  const vse = vekyRucne();
  if (VOLBY_VEKU[volba]) vse[kod] = volba; else delete vse[kod];
  setSetting(VEKY_RUCNE, JSON.stringify(vse));
  return vse[kod] ?? '';
}

export function jenSchvalene(): boolean {
  return getSetting('zkJenSchvalene', '0') === '1';
}

/**
 * `iVyprodane` — i to, co zrovna není skladem (s `vyprodano: true`). Pro
 * okno aplikace: Patrik (30. 11.) klikl na „Vykreslit AI" u vyprodaného
 * motýlku a dostal „Vykresleno 0." bez vysvětlení. Nakreslit ho jde —
 * do kabiny na e-shopu půjde, až bude zase skladem.
 */
export function proKabinu(limit = 400, vcetneKontroly = false, iVyprodane = false): ZkProdukt[] {
  /* Jen zboží, které kabina zná — pásek z dřívějška tu už místo nemá */
  /*
   * Sada a jiný produkt, který potřebuje kontrolu, se ukáže až schválený.
   * Patrik (23. 11.): dárková sada se na kravatu dláždila z fotky šesti
   * věcí — „nedovolit je bez kontroly". Zákazník, který na takový produkt
   * klikne, dostane slušnou zprávu a podobné kusy (to dělá kabina).
   */
  const jenSchvalene_ = jenSchvalene();
  const rucne = vekyRucne();
  const zarazene = store.produktyRows().filter(one => one.typ
    && ZK_VRSTVY.some(d => d.typ === one.typ && d.zbozi)
    && (vcetneKontroly || ((!one.kontrola || one.schvaleno) && (!jenSchvalene_ || one.schvaleno))));
  if (zarazene.length === 0) return [];
  const mapa = new Map(zarazene.map(one => [one.kod, one]));
  const out: ZkProdukt[] = [];
  const krok = 200;
  const celkem = listProducts({ limit: 1 }).total;
  for (let offset = 0; offset < celkem && out.length < limit; offset += krok) {
    const strana = listProducts({ limit: krok, offset });
    if (strana.items.length === 0) break;
    for (const produkt of strana.items) {
      const row = mapa.get(produkt.code);
      if (!row?.typ) continue;
      /* Co není skladem, se do kabiny nedává: zklamání na jedno kliknutí */
      const vyprodano = produkt.stock != null && produkt.stock <= 0;
      if (vyprodano && !iVyprodane) continue;
      /*
       * Varianty se posílají i se zásobou, protože kabina na nich staví
       * dvě věci naráz: radu „na výšku 120 cm vychází tahle" a vložení
       * do košíku s tou velikostí. Vyprodaná velikost se neskrývá —
       * rada, která mlčí o tom, že zrovna tahle není, je horší než rada
       * s poznámkou „není skladem".
       */
      const velikostiSeznam = (produkt.variants ?? []).map(one => ({
        kod: one.code,
        popis: one.label,
        skladem: one.stock == null || one.stock > 0
      }));
      /*
       * Ostatní jazykové verze se posílají jen tam, kde se opravdu liší:
       * seznam se stahuje zákazníkovi do mobilu a trojnásobek názvů
       * a adres u čtyř set produktů je čtvrt megabajtu navíc.
       */
      const trhy: ZkProdukt['trhy'] = {};
      for (const trh of ['sk', 'en'] as const) {
        const url = produkt.url?.[trh] ?? '';
        if (!url || url === (produkt.url?.cz ?? '')) continue;
        trhy[trh] = {
          nazev: produkt.title?.[trh] ?? '',
          url,
          cena: produkt.price?.[trh] ?? '',
          cenaCislo: cenaNaCislo(produkt.price?.[trh] ?? '')
        };
      }
      const dvojice = dvojiceProKabinu(produkt.code, row);
      out.push({
        kod: produkt.code,
        nazev: produkt.title?.cz ?? '',
        url: produkt.url?.cz ?? '',
        cena: produkt.price?.cz ?? '',
        cenaCislo: cenaNaCislo(produkt.price?.cz ?? ''),
        obrazek: produkt.image ?? '',
        typ: row.typ as ZkVrstvaTyp,
        varianta: sjednotVariantu(row.typ as ZkVrstvaTyp, row.varianta),
        hex: row.hex,
        vzorek: row.vzorek,
        /* Starý vzorek (56 bodů z fotky na 300) ukazuje zhruba 2,8 cm látky; ruční doladění násobí */
        vzorekCm: row.vzorek && (row.vzorekCm ?? 0) >= 0 ? (row.vzorekCm || 2.8) * (row.meritko || 1) : undefined,
        vzorekRoh: (row.vzorekCm ?? 0) < 0 || undefined,
        casti: row.casti?.length
          ? row.casti.map(c => ({
            ...c,
            vzorekCm: c.vzorek && (c.vzorekCm ?? 0) >= 0 ? (c.vzorekCm || 2.8) * (row.meritko || 1) : undefined,
            vzorekRoh: (c.vzorekCm ?? 0) < 0 || undefined
          }))
          : undefined,
        velikosti: row.velikosti || velikostiSeznam.length > 1,
        skladem: produkt.stock == null || produkt.stock > 0,
        velikostiSeznam: velikostiSeznam.length > 1 ? velikostiSeznam : undefined,
        proVek: rucne[produkt.code] && VOLBY_VEKU[rucne[produkt.code]] ? VOLBY_VEKU[rucne[produkt.code]]
          : dvojice ? ['dospely', 'dite']
            : vekyVyrobku(row.typ, sjednotVariantu(row.typ as ZkVrstvaTyp, row.varianta), (row.casti ?? []).map(c => ({ typ: c.typ, varianta: c.varianta })),
              proVek(produkt.title?.cz ?? '', produkt.category ?? '')),
        ...(rucne[produkt.code] && VOLBY_VEKU[rucne[produkt.code]] ? { vekRucne: true } : {}),
        ...(dvojice ? { dvojice } : {}),
        ...(vyprodano ? { vyprodano: true } : {}),
        ...(kolekceZKategorii(produkt.categories).length ? { kolekce: kolekceZKategorii(produkt.categories) } : {}),
        /* Barvy z názvu (podklad i vzor) — kabina podle nich radí, co ladí */
        ...(() => { const b = barvyZNazvu(produkt.title?.cz ?? ''); return b.length ? { barvy: b } : {}; })(),
        trhy: Object.keys(trhy).length > 0 ? trhy : undefined
      });
      if (out.length >= limit) break;
    }
  }
  return out;
}

/**
 * Související produkty z feedu (RELATED_PRODUCTS), jak je e-shop k výrobku
 * přiřadil. Kabina je bere jako jeden z důvodů doporučení — jen to, co na
 * modelu ještě není. Čte se jen kousek surového XML u každého výrobku.
 */
export function souvisejiciZFeedu(): Map<string, string[]> {
  const out = new Map<string, string[]>();
  try {
    const rows = getDb().prepare(
      "SELECT code, substr(raw_xml, instr(raw_xml, '<RELATED_PRODUCTS>'), 3000) AS rel FROM ptrans_products WHERE instr(raw_xml, '<RELATED_PRODUCTS>') > 0"
    ).all() as { code: string; rel: string }[];
    for (const r of rows) {
      const blok = /<RELATED_PRODUCTS>([\s\S]*?)<\/RELATED_PRODUCTS>/.exec(r.rel ?? '')?.[1] ?? '';
      const kody = [...blok.matchAll(/<CODE>([^<]+)<\/CODE>/g)].map(m => m[1].trim()).filter(Boolean);
      if (kody.length) out.set(r.code, [...new Set(kody)]);
    }
  } catch { /* bez tabulky feedu nic */ }
  return out;
}

/** Svatební kolekce z kategorií e-shopu („Noční modrá svatba", „Smaragdová elegance svatby"). */
export function kolekceZKategorii(kategorie: string[] | undefined): string[] {
  return [...new Set((kategorie ?? []).map(one => one.trim()).filter(one => /svatb/i.test(one)))];
}

/** Druh doplňku mimo model podle kategorie a názvu; null = do kabiny nepatří. */
export function druhExtra(nazev: string, kategorie: string[]): ZkDruhExtra | null {
  const k = kategorie.join('\n');
  /* Sady (kravata, kapesníček a knoflíčky) jsou celý outfit, ne doplněk k němu */
  if (/\bsad[ay]\b|\bset\b|dárkov/i.test(nazev) || /Dárkové Sety/i.test(k)) return null;
  if (/manžetov/i.test(nazev) || /Manžetové knoflíčky/i.test(k)) return 'manzetove';
  if (/\bstuh/i.test(nazev) || /^Stuhy$/im.test(k)) return 'stuha';
  if (/klop|brož|jehlic/i.test(nazev)) return 'klopa';
  if (/ponož/i.test(nazev) || /^Ponožky$/im.test(k)) return 'ponozky';
  return null;
}

/**
 * Doplňky mimo model pro kabinu: manžetové knoflíčky, stuhy, ozdoby do
 * klopy, ponožky — skladem, bez sad a bez zboží, které se kreslí na model.
 */
export function extraProKabinu(limit = 400): ZkExtra[] {
  const naModelu = new Set(store.produktyRows().filter(one => one.typ).map(one => one.kod));
  const out: ZkExtra[] = [];
  const krok = 200;
  const celkem = listProducts({ limit: 1 }).total;
  for (let offset = 0; offset < celkem && out.length < limit; offset += krok) {
    const strana = listProducts({ limit: krok, offset });
    if (strana.items.length === 0) break;
    for (const produkt of strana.items) {
      if (naModelu.has(produkt.code)) continue;
      const nazev = produkt.title?.cz ?? '';
      const druh = druhExtra(nazev, produkt.categories ?? []);
      if (!druh || !produkt.url?.cz) continue;
      if (produkt.stock != null && produkt.stock <= 0) continue;
      const trhy: ZkExtra['trhy'] = {};
      for (const trh of ['sk', 'en'] as const) {
        const url = produkt.url?.[trh] ?? '';
        if (!url || url === (produkt.url?.cz ?? '')) continue;
        trhy[trh] = { nazev: produkt.title?.[trh] ?? '', url, cena: produkt.price?.[trh] ?? '', cenaCislo: cenaNaCislo(produkt.price?.[trh] ?? '') };
      }
      const barva = barvaZNazvu(nazev);
      const kolekce = kolekceZKategorii(produkt.categories);
      out.push({
        kod: produkt.code, nazev, url: produkt.url.cz, cena: produkt.price?.cz ?? '', cenaCislo: cenaNaCislo(produkt.price?.cz ?? ''),
        obrazek: produkt.image ?? '', druh, skladem: true,
        ...(barva ? { hex: rgbNaHex(barva) } : {}),
        ...(kolekce.length ? { kolekce } : {}),
        ...(Object.keys(trhy).length ? { trhy } : {})
      });
      if (out.length >= limit) break;
    }
  }
  return out;
}

/**
 * Jak set pro tátu a syna vypadá na kterém věku: varianty a látky
 * protějšků (dětský motýlek je menší varianta). Kresby na modelu má set
 * vlastní (převzaté), tady jsou jen pro kreslení bez nich.
 */
function dvojiceProKabinu(kod: string, row: store.ZkProduktRow): ZkProdukt['dvojice'] | undefined {
  const d = dvojiceSady(kod);
  if (!d) return undefined;
  const vek = (k: string): ZkDvojiceVek | null => {
    const r = radekVyrobku(k);
    if (!r?.typ) return null;
    const cm = (v: string, c?: number) => (v && (c ?? 0) >= 0 ? (c || 2.8) * (r.meritko || 1) : undefined);
    /*
     * Hlavní kus podle druhu, ne podle pořadí: set „motýlek + kšandy"
     * má hlavní motýlek, kdežto pánský set hlavní kšandy. Dřív motýlek
     * dostal variantu kšand („úzké"), na modelu se nenakreslil a v
     * seznamu se jmenoval Kravata (Patrik, 21. 12.: „dalo jim to jen
     * kšandy bez motýlka").
     */
    const jh = kusDvojice(k, row.typ as ZkVrstvaTyp, -1, row.typ as ZkVrstvaTyp);
    const h = jh == null ? null : jh < 0 ? r : r.casti?.[jh];
    if (!h) return null;
    return {
      kod: k,
      varianta: sjednotVariantu(row.typ as ZkVrstvaTyp, h.varianta || row.varianta), hex: h.hex, vzorek: h.vzorek, vzorekCm: cm(h.vzorek, h.vzorekCm),
      casti: (row.casti ?? []).map((c, i) => {
        const j = kusDvojice(k, c.typ, i, row.typ);
        const z = j == null ? null : j < 0 ? r : r.casti?.[j];
        return z ? { varianta: z.varianta || c.varianta, hex: z.hex, vzorek: z.vzorek, vzorekCm: cm(z.vzorek, z.vzorekCm) } : { varianta: c.varianta, hex: c.hex, vzorek: '' };
      })
    };
  };
  const a = vek(d.dospely);
  const b = vek(d.dite);
  return a && b ? { dospely: a, dite: b } : undefined;
}

export const __test = { zarad, bezDiakritiky, cenaNaCislo, rozmerZTextu, variantaZbozi, vzorekZFotky, zrcadli, rohVyrobku, dvojiceProKabinu };
