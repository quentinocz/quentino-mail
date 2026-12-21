import fs from 'fs';
import { prodejProKabinu } from '../kabina/prodej';
import { getSetting, setSetting } from '../db';
import { encrypt } from '../secure';
import {
  ZkFrontaRadek, ZkNahled, ZkPrehled, ZkProduktRadek, ZkVrstva, ZkVrstvaProOkno, ZkVrstvaTyp, ZK_KSANDY_DIL, ZK_VRSTVY,
  vrstvaDef, vekyVyrobku, vzhledDoTextu, vzhledZTextu, type ZkKotvy, type ZkZivaVrstva, type ZkOrezCara
} from '../../shared/zkusebna';
import { nacti, uloz } from './png';
import { prevzorkuj, zalepDiryVrstvy, zmensi } from './pixely';
import * as kontrola from './kontrola';
import * as store from './store';
import * as vrstvy from './vrstvy';
import * as obrazky from './obrazky';
import * as ukazka from './ukazka';
import * as rozpoznani from './rozpoznani';
export * as revize from './revize';
export * as vykresleni from './vykresleni';
import * as vykresleniModul from './vykresleni';
export * as realisticke from './realisticke';
import * as realisticke from './realisticke';
import * as produkty from './produkty';
import { kabina, velikost } from './manifest';
import { vystavKabinu, zavadecTed, VystavPrubeh } from '../kabina/vystav';
import { KabinaVyber } from '../kabina/loader';
import { jmenoVrstvy, stashKabinu, KABINA_SCHEME } from './nahled';
import { zadaniKusuTed, zadaniPostavyTed } from './zadani';
import * as sablony from './sablony';
import * as synchronizace from './synchronizace';

/**
 * Zkušební kabina — co z ní vidí okno aplikace.
 *
 * Jedno místo, kam sahá rozhraní: generování vrstev, jejich schvalování,
 * zařazení produktů a náhled kabiny tak, jak ji uvidí zákazník.
 */

export function prehled(): ZkPrehled {
  const vse = store.vrstvy();
  const rows = store.produktyRows();
  return {
    postavy: store.postavy().map(p => {
      const moje = vse.filter(one => one.postava === p.id);
      return {
        id: p.id, vek: p.vek, telo: p.telo,
        nazev: `${p.vek}-${p.telo}`,
        hotovo: p.hotovo,
        vrstev: moje.filter(one => one.stav === 'hotovo' || one.stav === 'schvaleno').length,
        /* Všechny vrstvy včetně šablon a kulisy z obrázku postavy */
        chystanych: ZK_VRSTVY.filter(def => !def.nePro?.includes(p.vek))
          .reduce((n, def) => n + def.varianty.length, 0),
        /* Kolik obrázků od modelu stojí základ: postava, vesta, sako */
        zakladnich: vrstvy.plan(p.id, false, 'zakladni').length + 1,
        zastarala: p.hotovo && vrstvy.postupPostavy(p.id) < vrstvy.POSTUP,
        nesedi: moje.filter(one => one.stav === 'nesedi').length,
        upozorneni: moje.filter(one => one.stav !== 'nesedi' && !!one.potiz).length,
        schvalenych: moje.filter(one => one.stav === 'schvaleno').length
      };
    }),
    maKlic: obrazky.maKlic(),
    model: obrazky.model().id,
    kvalita: getSetting('obrazkyKvalita', 'high')!,
    modely: obrazky.MODELY,
    utrata: obrazky.utrata(),
    produkty: {
      zarazenych: rows.filter(one => one.typ).length,
      sBarvou: rows.filter(one => one.hex).length,
      schvalenych: rows.filter(one => one.schvaleno).length
    },
    ukazkove: vse.some(one => one.zadani === 'ukázková kresba'),
    posledniChyba: posledniChyba(),
    bezPruhlednosti: !obrazky.umiPruhlednost()
  };
}

/* ------------------------------------------------------------- vrstvy */

/**
 * Vrstvy jedné postavy i s náhledem.
 *
 * Náhled je zmenšený a vložený rovnou do odpovědi. Vrstva má přes megabajt
 * a posílat dvacet megabajtů do okna pokaždé, když se na postavu podívám,
 * by znamenalo čekat vteřiny na obrázky, které mají být palcové.
 */
/**
 * Jednorázová oprava vrstev uložených dřív: knoflíky saka byly díry,
 * kterými prosvítala košile (Patrik, 25. 11.). Nové vrstvy je mají
 * zalepené už při vystřižení; tady se zalepí ty stávající, bez modelu.
 */
export function opravDiryVrstev(): number {
  if (getSetting('zkDiryV1', '') === '1') return 0;
  let opraveno = 0;
  for (const v of store.vrstvy()) {
    if (!['sako', 'vesta', 'kosile', 'kalhoty'].includes(v.typ) || !v.soubor || !fs.existsSync(v.soubor)) continue;
    try {
      const o = nacti(fs.readFileSync(v.soubor));
      if (zalepDiryVrstvy(o, Math.round(o.sirka * o.vyska * 0.0006)) > 0) {
        fs.writeFileSync(v.soubor, uloz(o));
        opraveno += 1;
      }
    } catch { /* poškozený soubor nechat být */ }
  }
  setSetting('zkDiryV1', '1');
  return opraveno;
}

/**
 * Šablony motýlků v rozměrech z e-shopu — jednou po aktualizaci.
 *
 * Patrik (26. 11.): „šablona je o dost větší než motýlek v reálu".
 * Dětský a MINI motýlek dostaly menší rozměr (ZK_SABLONY), ale už
 * nakreslené šablony v sobě mají ten starý. Překreslí se a hotová AI
 * vykreslení se k nim sama přizpůsobí (naZmenuSablony).
 */
export function prekresliMotylky(): number {
  if (getSetting('zkMotylkyV2', '') === '1') return 0;
  let hotovo = 0;
  for (const p of store.postavy().filter(one => one.hotovo)) {
    for (const varianta of ['motylek-detsky', 'motylek-mini']) {
      if (!store.vrstvy(p.id).some(one => one.typ === 'kravata' && one.varianta === varianta)) continue;
      try { hotovo += sablony.vygenerujSablony(p.id, { typ: 'kravata', varianta }).length; } catch { /* postava bez měření se přeskočí */ }
    }
  }
  setSetting('zkMotylkyV2', '1');
  return hotovo;
}

/**
 * Šablona kapesníčku větší (3. 12.): špička 8,5 × 4,4 cm místo 7 × 3,6
 * a až tři čtvrtiny kapsy — lem z fotky v ní pak má skutečný poměr.
 */
export function prekresliKapesnicky(): number {
  if (getSetting('zkKapesnickyV2', '') === '1') return 0;
  let hotovo = 0;
  for (const p of store.postavy().filter(one => one.hotovo)) {
    if (!store.vrstvy(p.id).some(one => one.typ === 'kapesnicek')) continue;
    try { hotovo += sablony.vygenerujSablony(p.id, { typ: 'kapesnicek', varianta: 'spicka' }).length; } catch { /* postava bez měření se přeskočí */ }
  }
  setSetting('zkKapesnickyV2', '1');
  return hotovo;
}

/**
 * Regata podle fotek (5. 12.): uzel jako věžička čtyř skladů, krček
 * a vějířovitý list. Šablona se po aktualizaci jednou překreslí.
 */
export function prekresliRegaty(): number {
  if (getSetting('zkRegataV2', '') === '1') return 0;
  let hotovo = 0;
  for (const p of store.postavy().filter(one => one.hotovo)) {
    if (!store.vrstvy(p.id).some(one => one.typ === 'kravata' && one.varianta === 'regata')) continue;
    try { hotovo += sablony.vygenerujSablony(p.id, { typ: 'kravata', varianta: 'regata' }).length; } catch { /* postava bez měření se přeskočí */ }
  }
  setSetting('zkRegataV2', '1');
  return hotovo;
}

export function vrstvyPostavy(postavaId: string, sirkaNahledu = 150): ZkVrstvaProOkno[] {
  opravDiryVrstev();
  prekresliMotylky();
  prekresliKapesnicky();
  prekresliRegaty();
  vykresleniModul.ocistiKresby();
  vykresleniModul.oznacVelikostVzoru();
  const chci = new Map<string, ZkVrstva>();
  for (const one of store.vrstvy(postavaId)) chci.set(`${one.typ}:${one.varianta}`, one);
  const out: ZkVrstvaProOkno[] = [];
  const p = store.postava(postavaId);
  for (const def of ZK_VRSTVY) {
    if (p && def.nePro?.includes(p.vek)) continue;
    for (const varianta of def.varianty) {
      const mam = chci.get(`${def.typ}:${varianta.id}`);
      out.push({
        postava: postavaId,
        typ: def.typ,
        varianta: varianta.id,
        soubor: mam?.soubor ?? '',
        url: mam?.url ?? '',
        sirka: mam?.sirka ?? 0,
        vyska: mam?.vyska ?? 0,
        podil: mam?.podil ?? 0,
        okraje: mam?.okraje ?? { x: 0, y: 0, w: 0, h: 0 },
        stav: mam?.stav ?? 'ceka',
        potiz: mam?.potiz ?? '',
        zadani: mam?.zadani ?? (def.typ === 'postava'
          ? (p ? zadaniPostavyTed(p.vek, p.telo) : '')
          : zadaniKusuTed(def.typ, varianta.id)),
        kdy: mam?.kdy ?? '',
        nazev: def.nazev,
        variantaNazev: varianta.nazev,
        barvitelna: def.barvitelna,
        nahled: mam?.soubor ? maly(mam.soubor, sirkaNahledu) : '',
        ...(def.sablona ? {
          realisticka: !!mam?.zadani.startsWith(sablony.AI_SABLONA),
          navrhAi: realisticke.navrh(postavaId, def.typ, varianta.id)
        } : {})
      });
    }
  }
  return out;
}

/**
 * Zmenšený obrázek jako adresa `data:`.
 *
 * Mapa světla je šedá a po zmenšení z ní nepoznat, jestli sedí — proto se
 * na náhled podkládá šachovnice: na ní je vidět, kde vrstva končí.
 */
function maly(soubor: string, sirka: number): string {
  try {
    const obraz = nacti(fs.readFileSync(soubor));
    const kolikrat = Math.max(1, Math.round(obraz.sirka / Math.max(40, sirka)));
    const mensi = zmensi(obraz, kolikrat);
    for (let y = 0; y < mensi.vyska; y++) {
      for (let x = 0; x < mensi.sirka; x++) {
        const i = (y * mensi.sirka + x) * 4;
        const a = mensi.body[i + 3] / 255;
        if (a >= 0.99) continue;
        const sach = ((x >> 3) + (y >> 3)) % 2 ? 228 : 250;
        mensi.body[i] = Math.round(mensi.body[i] * a + sach * (1 - a));
        mensi.body[i + 1] = Math.round(mensi.body[i + 1] * a + sach * (1 - a));
        mensi.body[i + 2] = Math.round(mensi.body[i + 2] * a + sach * (1 - a));
        mensi.body[i + 3] = 255;
      }
    }
    return `data:image/png;base64,${uloz(mensi).toString('base64')}`;
  } catch {
    return '';
  }
}

/** Kroky oblékání — na nich je vidět, co model udělal. */
export function krokyPostavy(postavaId: string): { poradi: number; typ: string; nahled: string }[] {
  return store.kroky(postavaId).map(one => ({
    poradi: one.poradi,
    typ: one.typ,
    nahled: one.soubor ? maly(one.soubor, 150) : ''
  }));
}

/**
 * Poslední chyba generování — zůstane v okně, dokud se něco nepovede.
 *
 * Patrik (23. 11.): „stále tam nefunguje generování". Chyba se dřív
 * ukázala jen v bublině na pár vteřin, a když běh trval minuty, nebyl
 * u toho nikdo, kdo by si ji přečetl. Bez jejího znění se pak nedá
 * poznat, jestli jde o klíč, ověření organizace, kredit, nebo model.
 */
export function posledniChyba(): { kdy: string; text: string; model: string } | null {
  try {
    const ulozena = JSON.parse(getSetting('zkPosledniChyba', '') || 'null');
    return ulozena?.text ? ulozena : null;
  } catch { return null; }
}

async function sHlidanim<T>(prace: () => Promise<T>): Promise<T> {
  try {
    const vysledek = await prace();
    setSetting('zkPosledniChyba', '');
    return vysledek;
  } catch (e: any) {
    setSetting('zkPosledniChyba', JSON.stringify({
      kdy: new Date().toISOString(), text: String(e?.message ?? e), model: obrazky.model().id
    }));
    throw e;
  }
}

export async function generujPostavu(postavaId: string) {
  return sHlidanim(() => vrstvy.vygenerujPostavu(postavaId));
}

export async function generujVrstvu(postavaId: string, typ: ZkVrstvaTyp, varianta: string) {
  const { vrstva } = await sHlidanim(() => vrstvy.vygenerujVrstvu(postavaId, typ, varianta));
  return { ...vrstva, nahled: vrstva.soubor ? maly(vrstva.soubor, 150) : '' };
}

export async function generujVse(
  postavaId: string,
  jenChybejici = true,
  rozsah: 'zakladni' | 'vse' = 'zakladni'
) {
  return sHlidanim(() => vrstvy.vygenerujVse(postavaId, jenChybejici, rozsah));
}

/** Jeden levný obrázek na ověření klíče, modelu a průhlednosti. */
export async function vyzkousejModel() {
  const vysledek = await obrazky.vyzkousej();
  if (vysledek.ok) setSetting('zkPosledniChyba', '');
  else setSetting('zkPosledniChyba', JSON.stringify({
    kdy: new Date().toISOString(), text: vysledek.chyba, model: vysledek.model
  }));
  return vysledek;
}

export function postavUkazku(postavaId: string) {
  return ukazka.postavUkazku(postavaId);
}

/** Ukázka pro všechny postavy naráz — ať je co zkoušet hned. */
export function postavUkazkuVse(): { hotovo: number; nesedi: string[] } {
  let hotovo = 0;
  const nesedi: string[] = [];
  for (const p of store.postavy()) {
    const vysledek = ukazka.postavUkazku(p.id);
    hotovo += vysledek.hotovo;
    nesedi.push(...vysledek.nesedi);
  }
  return { hotovo, nesedi };
}

/**
 * Schválení vrstvy — a u nepovedené i přijetí jejího kroku.
 *
 * Kontrola je mez, ne soud: vlasy i s kotletami vyjdou na jedenáct
 * procent postavy, mez je deset, a na obrázku je přitom vidět, že jsou
 * to vlasy. Když člověk takovou vrstvu přesto přijme, musí se přijmout
 * i **krok, který z ní vznikl** — jinak by se další kus oblékal na
 * postavu bez ní (sako rovnou na tričko místo na košili).
 */
export function schval(postavaId: string, typ: ZkVrstvaTyp, varianta: string, ano: boolean) {
  store.schval(postavaId, typ, varianta, ano);
  if (!ano) return;
  const def = vrstvaDef(typ);
  if (def.varianty[0]?.id !== varianta) return;
  const poradi = ZK_VRSTVY.findIndex(one => one.typ === typ);
  const krok = store.cestaKroku(postavaId, poradi, `${typ}-${varianta}`);
  if (fs.existsSync(krok)) store.zapisKrok(postavaId, poradi, typ, krok);
}

/* --------------------------------------------------- body pro šablony */

/**
 * Výřez velkého editoru bodů (Patrik, 25. 11.: „obrázek je moc malý na
 * přesun myší, nemůžu se trefit, nevidím, co dělám"): jen hlava až boky
 * v plném rozlišení místo celé postavy zmenšené na polovinu. Počítá se
 * z uložených bodů — při tahu se nesmí hýbat.
 */
function vyrezEditoru(postavaId: string, velky: boolean): { x: number; y: number; w: number; h: number } | undefined {
  if (!velky) return undefined;
  const mereni = sablony.kotvyPostavy(postavaId);
  const p = store.postava(postavaId);
  if (!mereni || !p) return undefined;
  const { kotvy: k0, postava } = mereni;
  const h0 = Math.max(1, (p.podrazka || postava.vyska) - (p.temeno || 0));
  const y = Math.max(0, Math.round((p.temeno || 0) + h0 * 0.06));
  const y2 = Math.min(postava.vyska, Math.round(k0.pas + h0 * 0.1));
  const h = Math.max(50, y2 - y);
  const w = Math.min(postava.sirka, Math.round(h * 0.78));
  const x = Math.max(0, Math.min(postava.sirka - w, Math.round(k0.limec.x - w / 2)));
  return { x, y, w, h };
}

/** Náhled šablon na postavě a body, ze kterých se kreslí. */
export function kotvy(postavaId: string, velky = false): ZkKotvy | null {
  const vyrez = vyrezEditoru(postavaId, velky);
  const nahled = sablony.nahledSablon(postavaId, velky ? 1 : 2, vyrez);
  if (!nahled) return null;
  const { kotvy: k, sirka, vyska } = nahled;
  const dil = (b: { x: number; y: number }) => [b.x / sirka, b.y / vyska] as [number, number];
  /* Výrobky nakreslené na téhle postavě — dají se v editoru ukázat místo šablony */
  const druh = (typ: string, varianta: string) => typ === 'kapesnicek' ? 'Kapesníčky'
    : typ === 'ksandy' ? 'Kšandy' : varianta.startsWith('motylek') ? 'Motýlky' : 'Kravaty';
  const vyrobky = new Map<string, { kod: string; nazev: string; druh: string }>();
  for (const v of store.vykresleni()) {
    if (v.postava !== postavaId || (v.stav !== 'hotovo' && v.stav !== 'schvaleno') || !v.soubor) continue;
    if (vyrobky.has(v.kod) && v.typ !== 'kapesnicek') continue;
    vyrobky.set(v.kod, { kod: v.kod, nazev: produkty.nazevProduktu(v.kod) || v.kod, druh: druh(v.typ, v.varianta) });
  }
  return {
    pozadiBez: nahled.pozadiBez,
    pozadiSe: nahled.pozadiSe,
    vrstvy: nahled.vrstvy,
    orezKapesnicku: sablony.orezKapesnicku(postavaId),
    orezNavrh: sablony.navrhOrezu(k, sirka, vyska),
    vyrobky: [...vyrobky.values()].sort((a, b) => a.druh.localeCompare(b.druh, 'cs') || a.nazev.localeCompare(b.nazev, 'cs')),
    sirka, vyska,
    vyrez: vyrez ? { x: vyrez.x / sirka, y: vyrez.y / vyska, w: vyrez.w / sirka, h: vyrez.h / vyska } : { x: 0, y: 0, w: 1, h: 1 },
    rucneBody: sablony.rucneKotvy(postavaId),
    limec: dil(k.limec),
    pas: k.pas / vyska,
    kapsa: dil(k.kapsa),
    ramena: (k.ramenoR.x - k.limec.x) / sirka,
    ramenoY: k.ramenoR.y / vyska,
    spony: (k.sponaR.x - k.limec.x) / sirka,
    rucne: Object.keys(sablony.rucneKotvy(postavaId)).length > 0
  };
}

/**
 * Živý náhled při tahu bodu: doplňky nakreslené s body, které ještě
 * nejsou uložené. Nic se neukládá a šablony se nepřepisují.
 */
export function kotvyZive(postavaId: string, docasne: sablony.KotvyRucne, velky = false): ZkZivaVrstva[] {
  const vyrez = vyrezEditoru(postavaId, velky);
  const nahled = sablony.nahledSablon(postavaId, velky ? 1 : 2, vyrez, docasne ?? {}, true);
  return nahled?.vrstvy ?? [];
}

/**
 * Výrobek na postavě místo šablony — jak ho opravdu nakreslil. Hlavně
 * velké kapesníčky na kartonku, u kterých se ladí čára ořezu.
 */
export function vyrobekVEditoru(postavaId: string, kod: string, velky = false): ZkZivaVrstva[] {
  const p = store.postava(postavaId);
  if (!p) return [];
  const vyrez = vyrezEditoru(postavaId, velky) ?? { x: 0, y: 0, w: p.sirka, h: p.vyska };
  const out: ZkZivaVrstva[] = [];
  for (const v of store.vykresleni(kod)) {
    if (v.postava !== postavaId || (v.stav !== 'hotovo' && v.stav !== 'schvaleno') || !v.soubor || !fs.existsSync(v.soubor)) continue;
    const motylek = v.typ === 'kravata' && String(v.varianta).startsWith('motylek');
    const co: ZkZivaVrstva['co'] = v.typ === 'kapesnicek' ? 'kapesnicek' : v.typ === 'ksandy' ? 'ksandy' : motylek ? 'motylek' : 'kravata';
    out.push({
      obr: co === 'kapesnicek' || co === 'motylek' ? 1 : 0, co,
      src: `data:image/png;base64,${fs.readFileSync(v.soubor).toString('base64')}`,
      l: (v.x - vyrez.x) / vyrez.w, t: (v.y - vyrez.y) / vyrez.h, w: v.w / vyrez.w, h: v.h / vyrez.h
    });
  }
  return out;
}

/** Čára ořezu kapesníčku pro postavu (null = bez ořezu). */
export function ulozOrezKapesnicku(postavaId: string, cara: ZkOrezCara | null): ZkOrezCara | null {
  return sablony.ulozOrezKapesnicku(postavaId, cara);
}

/**
 * Uloží ručně posunuté body a šablony podle nich překreslí.
 * Null = zapomenout ruční body a měřit znovu z obrázku.
 */
export function ulozKotvy(postavaId: string, rucne: sablony.KotvyRucne | null, velky = false) {
  sablony.ulozRucneKotvy(postavaId, rucne);
  sablony.vygenerujSablony(postavaId);
  return kotvy(postavaId, velky);
}

/* ------------------------------------------------------------- zadání */

export function ulozZadani(klic: string, text: string): void {
  setSetting(`zkZadani:${klic}`, text);
}

export function zadaniZpet(klic: string): void {
  setSetting(`zkZadani:${klic}`, '');
}

/* ----------------------------------------------------------- nastavení */

export function nastav(co: {
  klic?: string; model?: string; strop?: number; kvalita?: string; maska?: boolean;
  kategorie?: Record<string, Record<string, string>>; ksandyDil?: number;
  vyber?: Partial<KabinaVyber>; kontrolaAi?: boolean;
}): void {
  if (co.kontrolaAi !== undefined) setSetting('zkAiKontrola', co.kontrolaAi ? '1' : '0');
  if (co.klic !== undefined) setSetting('openaiApiKey', co.klic ? encrypt(co.klic) : '');
  if (co.model !== undefined) {
    setSetting('obrazkovyModel', co.model);
    /* Chyba patřila předchozímu modelu — u nového by jen mátla */
    setSetting('zkPosledniChyba', '');
  }
  if (co.strop !== undefined) setSetting('obrazkyStrop', String(Math.max(0, co.strop)));
  if (co.kvalita !== undefined) setSetting('obrazkyKvalita', co.kvalita);
  if (co.maska !== undefined) setSetting('zkMaska', co.maska ? '1' : '0');
  if (co.kategorie !== undefined) ulozKategorie(co.kategorie);
  if (co.vyber !== undefined) ulozVyber(co.vyber);
  if (co.ksandyDil !== undefined) {
    const dil = Number(co.ksandyDil);
    if (dil > 0.2 && dil < 1.2) setSetting('zkKsandyDil', String(Math.round(dil * 1000) / 1000));
  }
}

export function nastaveni() {
  return {
    maKlic: obrazky.maKlic(),
    model: obrazky.model().id,
    kvalita: getSetting('obrazkyKvalita', 'high')!,
    maska: getSetting('zkMaska', '1') === '1',
    strop: Number(getSetting('obrazkyStrop', '40')) || 40,
    kontrolaAi: kontrola.zapnuta(),
    kontakt: kontakt(),
    kategorie: kategorie(),
    ksandyDil: ksandyDil(),
    vyber: vyberNaWebu(),
    vystaveno: zavadec()
  };
}

/**
 * Odkazy na kategorie e-shopu pro pobídky z modelu.
 *
 * Když zákazník klikne na prázdné místo v klopě, kabina mu nabídne
 * kapesníčky — a kdo chce vidět celou nabídku, má jít do kategorie.
 * Adresy se ale nedají uhodnout: slug je v každé jazykové verzi jiný a
 * mění se podle toho, jak si je kdo v administraci pojmenuje. Proto se
 * zadávají, a když zadané nejsou, kabina zůstane u hledání v sobě —
 * což je mimochodem rychlejší, jen z e-shopu neodvede.
 */
export function kategorie(): Record<string, Record<string, string>> {
  try {
    const ulozene = JSON.parse(getSetting('zkKabinaKategorie', '{}')!);
    return ulozene && typeof ulozene === 'object' ? ulozene : {};
  } catch { return {}; }
}

export function ulozKategorie(co: Record<string, Record<string, string>>): void {
  setSetting('zkKabinaKategorie', JSON.stringify(co ?? {}));
}

/** Poměr délky kšand k výšce člověka — kvůli radě s velikostí. */
export function ksandyDil(): number {
  const ulozeny = Number(getSetting('zkKsandyDil', String(ZK_KSANDY_DIL)));
  return ulozeny > 0.2 && ulozeny < 1.2 ? ulozeny : ZK_KSANDY_DIL;
}

/** Kontakt „rádi poradíme osobně" — ukazuje se v kabině pořád. */
export function kontakt(): { text: string; telefon: string; mail: string } {
  return {
    text: getSetting('zkKontaktText', 'Nevíte si rady? Rádi poradíme osobně.')!,
    telefon: getSetting('zkKontaktTelefon', '')!,
    mail: getSetting('zkKontaktMail', '')!
  };
}

export function ulozKontakt(co: { text: string; telefon: string; mail: string }): void {
  setSetting('zkKontaktText', co.text ?? '');
  setSetting('zkKontaktTelefon', co.telefon ?? '');
  setSetting('zkKontaktMail', co.mail ?? '');
}

/* ------------------------------------------------------------ produkty */

export async function projdiKatalog(sAi: boolean, sBarvami: boolean, hlas?: (p: { hotovo: number; celkem: number; co: string }) => void) {
  const vysledek = await produkty.projdiKatalog({ sAi, sBarvami, hlas });
  /*
   * Rozpoznání fotek AI se tu dřív pouštělo u sad. Patrik (25. 11.):
   * „přípravu a strojové poznání textury bych celé zrušil" — kus teď
   * kreslí AI rovnou z fotek výrobku (vykreslení), takže se tu už nic
   * nerozpoznává a nic se za to neplatí.
   */
  const rozpoznano = 0;
  const chybaRozpoznani = '';
  void sAi;
  return { ...vysledek, rozpoznano, chybaRozpoznani };
}

/** AI rozpozná fotky jednoho produktu a doplní látku každému kusu. */
export async function rozpoznejProdukt(kod: string) {
  return rozpoznani.rozpoznej(kod);
}

export async function rozpoznejProdukty(
  rozsah: 'nove' | 'sady' | 'vse',
  hlas?: (p: { hotovo: number; celkem: number; co: string; kod?: string }) => void,
  kody?: string[]
) {
  return rozpoznani.rozpoznejVse(rozsah, hlas, kody);
}

/** Kolik produktů čeká na přípravu AI (rozpoznání s měřením vzoru). */
export function kPriprave(): number {
  return rozpoznani.kRozpoznani('nove').length;
}

function radekProduktu(row: store.ZkProduktRow, p: { nazev: string; obrazek?: string; cena?: string; vyprodano?: boolean } | undefined): ZkProduktRadek {
  return {
    kod: row.kod, typ: row.typ, varianta: row.varianta, hex: row.hex, vzorek: row.vzorek,
    rucne: row.rucne, velikosti: row.velikosti, schvaleno: row.schvaleno,
    kontrola: row.kontrola || '',
    meritko: row.meritko || 1,
    casti: (row.casti ?? []).map((c, i) => ({
      typ: c.typ, varianta: c.varianta, hex: c.hex, vzorek: c.vzorek,
      ...(() => { const d = produkty.samostatnyKus(row.kod, i); return d ? { samostatne: d.kod } : {}; })()
    })),
    ...(() => { const d = (row.casti?.length ?? 0) > 0 ? produkty.samostatnyKus(row.kod, -1) : null; return d ? { samostatne: d.kod } : {}; })(),
    ...(() => { const d = produkty.dvojiceSady(row.kod); return d ? { dvojice: d } : {}; })(),
    ai: row.ai ?? null,
    nazev: p?.nazev ?? row.kod,
    obrazek: p?.obrazek ?? '',
    cena: p?.cena ?? '',
    vKabine: !!p && !p.vyprodano && (!row.kontrola || row.schvaleno) && (!produkty.jenSchvalene() || row.schvaleno)
  };
}

export function produktyPrehled(limit = 300): ZkProduktRadek[] {
  const rows = store.produktyRows();
  /* I neschválené sady — v okně se mají ukázat i s názvem, právě je je potřeba zkontrolovat */
  const vKabine = produkty.proKabinu(limit, true);
  const mapa = new Map(vKabine.map(one => [one.kod, one]));
  /* Co ke kontrole, napřed: na sadu, která čeká, se v seznamu čtyř set kusů jinak nenarazí */
  const serazene = [...rows].sort((a, b) => Number(!!b.kontrola && !b.schvaleno) - Number(!!a.kontrola && !a.schvaleno));
  return serazene.slice(0, limit).map(row => radekProduktu(row, mapa.get(row.kod)));
}

/**
 * Fronta ke schválení — celý katalog, ale jen to, co je potřeba na seznam.
 *
 * Celé řádky mají vzorky a kontrolní obrázky jako `data:` adresy; pět set
 * produktů by bylo desítky megabajtů do okna při každém obnovení. Fronta
 * nese kód, název, fotku a stav; detail jednoho produktu se načte zvlášť.
 */
export function fronta(): ZkFrontaRadek[] {
  prekresliMotylky();
  prekresliKapesnicky();
  prekresliRegaty();
  vykresleniModul.ocistiKresby();
  vykresleniModul.oznacVelikostVzoru();
  produkty.opravSlozeniSad();
  const vKabine = new Map(produkty.proKabinu(5000, true, true).map(one => [one.kod, one]));
  const vykreslene = new Set(vykresleniModul.doKabiny().keys());
  const rozpracovane = new Map(vykresleniModul.rozpracovane().map(one => [one.kod, one.od]));
  try { vykresleniModul.prizpusobPrenesene(); } catch { /* zůstane k ručnímu přizpůsobení */ }
  try { sablony.obnovSablonyKapesnicku(); } catch { /* zůstane stará šablona */ }
  try { vykresleniModul.prekresliPreneseneZdarma(); } catch { /* zůstane přenesená */ }
  const poSablone = vykresleniModul.poZmeneSablony();
  return store.produktyRows().filter(one => one.typ).map(row => {
    const p = vKabine.get(row.kod);
    return {
      kod: row.kod, nazev: p?.nazev ?? row.kod, obrazek: p?.obrazek ?? '', typ: row.typ, varianta: row.varianta,
      schvaleno: row.schvaleno, kontrola: row.kontrola || '',
      ...(() => { const k = vykresleniModul.stavKresby(row.kod, p?.proVek); return { kresba: k.stav, potiz: k.potiz, zFotky: k.zFotky, zdroj: k.zdroj }; })(),
      kresliSe: rozpracovane.get(row.kod) ?? '',
      skladem: !!p && !p.vyprodano,
      vykresleno: vykreslene.has(row.kod),
      sada: (row.casti?.length ?? 0) > 0,
      kontrolaAi: (() => { const k = kontrola.platnaKontrola(row.kod); return k ? { sedi: k.sedi, skore: k.skore, problemy: k.problemy } : null; })(),
      poSablone: poSablone.has(row.kod)
    };
  });
}

/**
 * Fotka pro kabinu od člověka. Rozpoznání se zahodí (počítalo s jinými
 * fotkami) a látka kusů se přečte znovu i z ní — příští vykreslení ji
 * použije jako první.
 */
export async function pridejFotku(kod: string, data: string): Promise<{ id: string; obraz: string }[]> {
  const surova = String(data || '').replace(/^data:[^,]*,/, '');
  if (!surova) throw new Error('Fotka je prázdná.');
  produkty.pridejVlastniFotku(kod, Buffer.from(surova, 'base64'));
  await poZmeneFotek(kod);
  return vlastniFotkyProOkno(kod);
}

export async function smazFotku(kod: string, id: string): Promise<{ id: string; obraz: string }[]> {
  produkty.smazVlastniFotku(kod, id);
  await poZmeneFotek(kod);
  return vlastniFotkyProOkno(kod);
}

async function poZmeneFotek(kod: string): Promise<void> {
  const row = store.produktyRows().find(one => one.kod === kod);
  if (!row || !row.typ) return;
  try {
    const n = await produkty.zFotky(produkty.fotkyProduktu(kod, 6), row.typ, row.varianta, produkty.nazevProduktu(kod),
      (row.casti ?? []).map(c => ({ typ: c.typ, varianta: c.varianta })));
    const nahrane = produkty.nahraneLatky();
    store.zapisProdukt({
      ...row,
      hex: row.rucne ? row.hex : (n.hex || row.hex),
      vzorek: nahrane.has(kod) ? row.vzorek : (n.vzorek || (n.bezVzorku ? '' : row.vzorek)),
      vzorekCm: nahrane.has(kod) ? row.vzorekCm : (n.vzorek ? n.vzorekCm : n.bezVzorku ? 0 : row.vzorekCm),
      casti: (row.casti ?? []).map((c, i) => {
        const x = n.casti[i];
        return x && x.vzorek && !nahrane.has(`${kod}~${i}`) ? { ...c, hex: x.hex || c.hex, vzorek: x.vzorek, vzorekCm: x.vzorekCm } : c;
      }),
      ai: null
    });
  } catch {
    store.zapisProdukt({ ...row, ai: null });
  }
}

function vlastniFotkyProOkno(kod: string): { id: string; obraz: string }[] {
  return produkty.vlastniFotky(kod).map(one => {
    try {
      const o = produkty.dekoduj(fs.readFileSync(one.soubor));
      const k = Math.min(1, 240 / Math.max(o.sirka, o.vyska));
      const m = k < 1 ? prevzorkuj(o, Math.max(1, Math.round(o.sirka * k)), Math.max(1, Math.round(o.vyska * k))) : o;
      return { id: one.id, obraz: `data:image/png;base64,${uloz(m).toString('base64')}` };
    } catch { return { id: one.id, obraz: '' }; }
  });
}

/** Kontrola AI u už vykreslených výrobků (bez nového kreslení) — pro to, co se kreslilo před kontrolou. */
export async function zkontrolujAi(kody: string[], hlas?: (p: { hotovo: number; celkem: number; co: string }) => void) {
  return vykresleniModul.zkontrolujVykreslene(kody, hlas);
}

export function produktDetail(kod: string): ZkProduktRadek | null {
  const row = store.produktyRows().find(one => one.kod === kod);
  if (!row) return null;
  return {
    ...radekProduktu(row, produkty.proKabinu(5000, true, true).find(one => one.kod === kod)),
    fotky: produkty.fotkyProduktu(kod, 6).filter(url => !url.startsWith('vlastni:')),
    vlastniFotky: vlastniFotkyProOkno(kod),
    poznamka: store.poznamka(kod),
    zpusob: store.zpusob(kod, -1),
    zpusobAuto: row.typ ? vykresleniModul.zpusobAutomaticky(kod, -1, vykresleniModul.druhKusu(row.typ, row.varianta), !!row.vzorek) : 'ai',
    vekyRucne: produkty.vekyRucne()[kod] ?? '',
    vekyAuto: (() => {
      const p = produkty.proKabinu(5000, true, true).find(one => one.kod === kod);
      if (!row.typ) return undefined;
      return vekyVyrobku(row.typ, row.varianta, (row.casti ?? []).map(c => ({ typ: c.typ, varianta: c.varianta })),
        produkty.proVek(p?.nazev ?? produkty.nazevProduktu(kod), ''));
    })()
  };
}

/** Pro koho výrobek je ('' = automaticky podle varianty a názvu). */
export function ulozVeky(kod: string, volba: string): string {
  return produkty.ulozVekyRucne(kod, volba);
}

/** Jak se výrobek kreslí ('' = automaticky podle druhu). */
export function ulozZpusob(kod: string, z: string): string {
  store.ulozZpusob(kod, -1, z === 'fotka' || z === 'vzorek' || z === 'lem' || z === 'ai' ? z : '');
  return store.zpusob(kod, -1);
}

/** Poznámka pro AI k výrobku — co z fotek není poznat. */
export function ulozPoznamku(kod: string, text: string): string {
  store.ulozPoznamku(kod, text);
  return store.poznamka(kod);
}

/**
 * Schválení produktu ve mřížce: produkt i všechny jeho kresby naráz.
 * Zamítnutí: kresby pryč z kabiny, produkt neschválený.
 */
export function schvalProdukt(kod: string, co: 'schvalit' | 'zrusit' | 'zamitnout'): void {
  const row = store.produktyRows().find(one => one.kod === kod);
  if (!row) return;
  store.zapisProdukt({ ...row, schvaleno: co === 'schvalit' });
  vykresleniModul.nastavStavProduktu(kod, co === 'schvalit' ? 'schvaleno' : co === 'zamitnout' ? 'zamitnuto' : 'hotovo');
}

export function jenSchvalene(hodnota?: boolean): boolean {
  if (typeof hodnota === 'boolean') setSetting('zkJenSchvalene', hodnota ? '1' : '0');
  return produkty.jenSchvalene();
}

/**
 * Látka z fotky, kterou nahrál člověk — pro sadu, kde je na fotce
 * produktu víc věcí (Patrik, 23. 11.: „co u sad dát možnost nahrát fotky
 * jednotlivých produktů?"). `cast` −1 je hlavní kus, jinak pořadí v sadě.
 */
export function nahrajLatku(kod: string, cast: number, data: string): { hex: string; vzorek: string } {
  const surova = String(data || '').replace(/^data:[^,]*,/, '');
  if (!surova) throw new Error('Fotka je prázdná.');
  return produkty.latkaZFotky(kod, Number.isFinite(cast) ? cast : -1, Buffer.from(surova, 'base64'));
}

export function upravProdukt(kod: string, co: { typ?: ZkVrstvaTyp | ''; varianta?: string; hex?: string; schvaleno?: boolean; meritko?: number }) {
  const row = store.produktyRows().find(one => one.kod === kod)
    ?? { kod, typ: '' as const, varianta: '', hex: '', vzorek: '', rucne: false, velikosti: false, schvaleno: false };
  store.zapisProdukt({
    ...row,
    typ: co.typ !== undefined ? co.typ : row.typ,
    varianta: co.varianta !== undefined ? co.varianta : row.varianta,
    hex: co.hex !== undefined ? co.hex : row.hex,
    /* Ručně opravená barva se už nikdy nepřepočítá z fotky */
    rucne: co.hex !== undefined ? true : row.rucne,
    /* Ručně vybraná varianta (šířka, velikost motýlka) se při projití katalogu nepřepíše */
    variantaRucne: co.varianta !== undefined && co.typ === undefined ? true : (co.typ !== undefined ? false : row.variantaRucne),
    schvaleno: co.schvaleno !== undefined ? co.schvaleno : row.schvaleno,
    /* Ruční doladění velikosti vzoru — odhad z fotky se může splést o polovinu */
    meritko: co.meritko !== undefined ? Math.max(0.3, Math.min(3, Number(co.meritko) || 1)) : row.meritko
  });
}

/* -------------------------------------------------------------- náhled */

/**
 * Adresa náhledu kabiny pro rámeček v okně.
 *
 * Běží na **tomtéž skriptu**, který se vkládá do e-shopu — liší se jen
 * tím, odkud si bere vrstvy.
 */
export function nahledKabiny(): ZkNahled {
  opravDiryVrstev();
  prekresliMotylky();
  prekresliKapesnicky();
  prekresliRegaty();
  vykresleniModul.ocistiKresby();
  vykresleniModul.oznacVelikostVzoru();
  const hotove = store.vrstvy().filter(one => one.stav === 'hotovo' || one.stav === 'schvaleno');
  const klicovac = new Map(hotove.map(one => [`${one.postava}:${one.typ}:${one.varianta}`, one]));
  const { url, data } = stashKabinu(
    (klic, adresaProduktu, adresaVzorku, adresaVykresleni) => kabina((v, kov) => {
      const mam = klicovac.get(`${v.postava}:${v.typ}:${v.varianta}`);
      if (kov) return mam?.kov ? `${KABINA_SCHEME}://nahled/${klic}/vrstva/${jmenoVrstvy(v, true)}` : '';
      return mam?.soubor ? `${KABINA_SCHEME}://nahled/${klic}/vrstva/${jmenoVrstvy(v)}` : '';
    }, 400, {
      kategorie: kategorie(), ksandyDil: ksandyDil(), kontakt: kontakt(), prodej: prodejProKabinu(),
      url: adresaProduktu, vzorek: adresaVzorku,
      vykresleni: (soubor, kdo) => `${KABINA_SCHEME}://nahled${adresaVykresleni(soubor, kdo)}`
    }),
    hotove
  );
  const chybi: NonNullable<ZkNahled['chybi']> = [];
  for (const p of store.postavy().filter(one => one.hotovo)) {
    for (const typ of ['sako', 'vesta'] as const) {
      const vsechny = store.vrstvy(p.id).filter(one => one.typ === typ);
      if (vsechny.some(one => one.stav === 'hotovo' || one.stav === 'schvaleno')) continue;
      const posledni = vsechny[0];
      chybi.push({
        postava: p.id, vek: p.vek, telo: p.telo, typ,
        stav: posledni ? posledni.stav : 'chybi', potiz: posledni?.potiz ?? ''
      });
    }
  }
  return { url, velikost: velikost(data), chybi };
}

/* ------------------------------------------------------------- vystavení */

/**
 * Kde na stránkách e-shopu se tlačítka hledají.
 *
 * Výchozí hodnoty sedí na dnešní šablonu quentino.cz. Jsou tu k přepsání
 * proto, že šablona se mění bez nás: kdyby se karta produktu přestala
 * jmenovat `card-item`, tlačítko by zmizelo a jediná oprava by byla nové
 * vydání aplikace.
 */
export function vyberNaWebu(): Partial<KabinaVyber> {
  try {
    const ulozene = JSON.parse(getSetting('zkKabinaVyber', '{}')!);
    return ulozene && typeof ulozene === 'object' ? ulozene : {};
  } catch { return {}; }
}

export function ulozVyber(co: Partial<KabinaVyber>): void {
  setSetting('zkKabinaVyber', JSON.stringify(co ?? {}));
}

/** Vystaví kabinu na web a vrátí kód zavaděče do šablony. */
export async function vystav(hlas?: (p: VystavPrubeh) => void) {
  vykresleniModul.ocistiKresby();
  vykresleniModul.oznacVelikostVzoru();
  return vystavKabinu(
    /* Celý katalog: se stropem 400 se do kabiny na e-shopu nedostala víc než polovina zboží (6. 12.) */
    (adresa, vzorek, vykresleni) => kabina(adresa, 3000, {
      kategorie: kategorie(), ksandyDil: ksandyDil(), kontakt: kontakt(), prodej: prodejProKabinu(), vzorek, vykresleni
    }),
    { vyber: vyberNaWebu(), hlas, slozkaWebp: `${store.zkDir()}/webp` }
  );
}

/* ------------------------------------------------ synchronizace mezi Macy */

/**
 * Synchronizace kabiny s ostatními počítači (synchronizace.ts). Po
 * stažení změn se okna dozví „zk:synchronizovano" a načtou si data znovu.
 */
export async function synchronizuj(emit: (kanal: string, data: unknown) => void, rucne = false) {
  if (!rucne && !synchronizace.syncZapnuta()) return null;
  try {
    const v = await synchronizace.synchronizuj(co => emit('zk:sync-krok', { co }));
    setSetting('zkSyncChyba', '');
    emit('zk:synchronizovano', v);
    return v;
  } catch (e) {
    setSetting('zkSyncChyba', (e as Error).message);
    emit('zk:synchronizovano', { chyba: (e as Error).message });
    if (rucne) throw e;
    return null;
  }
}

export function syncStav() {
  return synchronizace.syncStav();
}

export function zapniSync(zapnout: boolean) {
  synchronizace.zapniSync(zapnout);
  return synchronizace.syncStav();
}

let syncCasovac: ReturnType<typeof setInterval> | null = null;
/** Na pozadí: chvíli po startu a pak každých deset minut (jen když je zapnutá). */
export function spustSynchronizaci(emit: (kanal: string, data: unknown) => void): void {
  if (syncCasovac) return;
  setTimeout(() => { void synchronizuj(emit); }, 20_000);
  syncCasovac = setInterval(() => { void synchronizuj(emit); }, 10 * 60_000);
}

/** Co se vkládá do šablony — i bez vystavení, ať je vidět co a kam. */
export function zavadec() {
  return zavadecTed(vyberNaWebu());
}

/* -------------------------------------------------------------- vzhledy */

export function vzhledy() {
  return store.vzhledy();
}

export function ulozVzhled(id: string, nazev: string, text: string): void {
  store.zapisVzhled(id || String(Date.now()), nazev, text);
}

export function smazVzhled(id: string): void {
  store.smazVzhled(id);
}

export const __test = { maly, vrstvaDef, vzhledDoTextu, vzhledZTextu };
