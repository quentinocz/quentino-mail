import fs from 'fs';
import { getDb, getSetting, setSetting } from '../db';
import { konceKsand, kontrolaVzorkuPasku, kovKsand, kuzeZProduktu, kuzeZTextu, pasky, posunSpony, tkaninaPasku, vyhladSvetloPasku, Kuze } from './ksandy';
import { KoncovkaZFotky, bezLatkyPodKoncovkou, koncovkyZFotky, orizniPruh, polozKoncovky, pruhemVeVyrezu } from './ksandyfoto';
import { barvaZNazvu, bezKapesnicku, hexNaRgb, hotovaDlazdice, maVzorPodleNazvu, najdiLatku, rozdilBarev, vyrovnejSvetlo } from './latka';
import { kapesnicekNaKarte, kapesnicekZRohu } from './kapesnicek';
import { ZK_PODKLAD_HEX, ZkCast, ZkDruhFotky, ZkVrstvaTyp, ZkVek, ZkZdrojKresby, barvaPodMapu, hardLight, sablonaPro } from '../../shared/zkusebna';
import { Obraz, nacti, novyObraz, uloz } from './png';
import * as px from './pixely';
import * as store from './store';
import { naZmenuSablony, orezKapesnicku, orizniKapesnicek } from './sablony';
import { maskaVyrobku } from './meritko';
import * as obrazky from './obrazky';
import { dvojiceSady, fotkyProduktu, kusDvojice, nahraneLatky, nazevProduktu, popisKusuSady, proKabinu, rozmerProduktu, samostatnyKus, stahniFotku } from './produkty';
import { regataZFotky } from './regata';

/**
 * Produkt vykreslený na modelu — celý, ne jako dlaždice vzoru.
 *
 * ## Proč
 *
 * Patrik (24. 11.): „stále to ty vzory nezvládá… možná bude třeba do
 * šablony generovat přímo celou kravatu, tedy šablonu mít jako vodítko
 * pro AI, aby nedělalo nesmysly… kšandy stále působí jako animované".
 *
 * Dlaždice vzoru pod mapou světla má strop: vzor se opakuje, nesleduje
 * záhyby a kšandy bez skutečné pružné tkaniny, švů a spon zůstanou
 * kreslené. Kreslicí model to umí — když dostane přesné zadání.
 *
 * ## Jak je to spolehlivé
 *
 *  1. **Šablona je tvar.** Model dostane výřez modelu s šablonou na
 *     místě kusu a masku přesně ve tvaru šablony: smí kreslit **jen
 *     uvnitř** a tvar, polohu a velikost tím nemůže pokazit.
 *  2. **Fotka výrobku je předloha.** Jde s požadavkem jako další obrázek
 *     — model kreslí tenhle konkrétní kus, ne „nějakou kravatu".
 *  3. **Z výsledku se bere jen tvar šablony.** Co model nakreslí mimo,
 *     zahodí se; průhlednost je z šablony, takže hrany sedí na límec,
 *     kapsu i košili stejně jako dosud.
 *  4. **Model nezačíná z prázdna.** Na místě kusu už je skutečná látka
 *     z fotky pod mapou světla šablony — přesně to, co by kabina ukázala
 *     bez vykreslení. Model to jen „zfotorealističtí": barvy a velikost
 *     vzoru má před sebou, nemusí je hádat.
 *  5. **Kontrola paletou, ne průměrnou barvou.** Patrik (25. 11.): hned
 *     první kravata (bavlněná s květy, PKBA06) skončila „Nesedí: barvy
 *     nesedí" — barva výrobku byla #fcfdf7 (bílý podklad), ale průměr
 *     látky s květy vyšel šedohnědý. Pestrý vzor jednou barvou popsat
 *     nejde. Porovnává se proto rozložení barev uvnitř tvaru: výsledek
 *     proti látce, kterou model dostal.
 *  6. **Jeden pokus, výsledek vždy vidět.** Dřív se nepovedený kus
 *     automaticky kreslil znovu (dvojí cena) a nesedící se neuložil, takže
 *     nebylo vidět, co je špatně. Teď se platí jednou, náhled je vždy
 *     a o „Přesto použít" nebo „Nakreslit znovu" rozhoduje člověk.
 *  7. **Kontrola okem** v okně Produkty → Vykreslení: mřížka náhledů,
 *     schválit / znovu / zamítnout. Zamítnuté kabina nepoužije.
 *
 * Vykresluje se ve dvojnásobném rozlišení postavy, aby kravata byla
 * ostrá i v přiblížení.
 */

export const MERITKO = 2;

const NAZVY_PRO_MODEL: Record<string, string> = {
  kravata: 'necktie with a classic knot (four-in-hand)',
  pletena: 'knitted necktie with a small knot and a square bottom end',
  motylek: 'bow tie',
  regata: 'wedding cravat (ascot) with a tall pre-tied knot of four stacked horizontal folds, a narrow pinch under it and a wide blade fanning out in pleats',
  ksandy: 'pair of braces (suspenders): two elastic straps with their metal adjusters, loops and clips',
  kapesnicek: 'pocket square peeking out of the breast pocket'
};

export function druhKusu(typ: ZkVrstvaTyp, varianta: string): string {
  if (typ === 'kravata') {
    if (varianta.startsWith('motylek')) return 'motylek';
    if (varianta === 'regata') return 'regata';
    if (varianta === 'pletena') return 'pletena';
    return 'kravata';
  }
  return typ;
}

const DRUH_PRO_MODEL: Record<string, string> = {
  detail: 'a close-up of the product fabric',
  cely: 'the product itself',
  na_modelu: 'the product worn by a person — use it to judge how big the pattern is relative to the item',
  sada: 'the product set',
  baleni: 'the product in its box',
  jine: 'the product'
};

/**
 * Zadání pro model. Krátké a jednoznačné — každé slovo navíc je prostor pro fantazii.
 *
 * Patrik (25. 11.): „přípravu a strojové poznání textury bych celé
 * zrušil… zaměřit se na spolehlivost, rychlost, kvalitu a efektivitu
 * vykreslování". Model proto nedostává vzorek vystřižený z fotky, ale
 * jen tvar a světlo šablony; látku, barvy a velikost vzoru bere přímo
 * z fotek výrobku, které vidí celé.
 */
export function zadaniVykresleni(
  typ: ZkVrstvaTyp,
  varianta: string,
  sada: boolean,
  popis = '',
  druhyFotek: string[] = [],
  mira?: { cm: number; motivu: number | null; co: string } | null,
  /** Rozměr konkrétního výrobku (motýlek z popisu na e-shopu), jinak varianty */
  rozmer?: { sirkaCm: number; vyskaCm?: number } | null,
  /** Poznámka člověka k výrobku — co z fotek není poznat */
  poznamka = '',
  /** Barva klíčovacího pozadí a jestli je obrys pevně daný šablonou */
  moznosti: { klic?: { nazev: string; hex: string }; pevnyTvar?: boolean; ostatniVSade?: string[]; pxNaCm?: number } = {}
): string {
  const kus = NAZVY_PRO_MODEL[druhKusu(typ, varianta)] ?? 'accessory';
  const predlohy = druhyFotek.map((d, i) => `Image ${i + 2} shows ${DRUH_PRO_MODEL[d] ?? 'the product'}.`).join(' ');
  const co = !mira ? '' : /pásku/.test(mira.co) ? 'strap is' : /motýlka/.test(mira.co) ? 'bow tie is (wing tip to wing tip)'
    : /kapesníčku/.test(mira.co) ? 'pocket square edge is' : 'blade is (at its widest point)';
  const sablona = sablonaPro(typ, varianta);
  const sirka = sablona ? { ...sablona, ...(rozmer ?? {}) } : null;
  const cm = (n: number) => String(Math.round(n * 10) / 10).replace(',', '.');
  const klic = moznosti.klic ?? KLICE[0];
  return [
    'Image 1 is a flat ' + klic.nazev + ' chroma-key background (exact colour ' + klic.hex + ') with a plain placeholder of a ' + kus
      + ' seen from the front, as it is worn: the placeholder gives only the exact shape, position and the soft studio lighting'
      + ' (its shading shows the folds) — its colour is just a rough guess.',
    'Repaint the masked area as a photorealistic ' + kus + ' that is EXACTLY the product shown in the other image(s):',
    'the same fabric, colours, pattern, pattern size and texture' + (typ === 'ksandy' ? ', the same metal parts and clips' : '') + '.',
    predlohy,
    mira ? `Real size: the ${co} ${String(mira.cm).replace(',', '.')} cm`
      + (mira.motivu ? `, and the pattern motif repeats about ${mira.motivu} times across it` : '') + '.'
      /*
       * Patrik (7. 12.: PKT23 buldočci dvakrát větší): počet motivů na
       * centimetry AI nepřepočítá — dostane rovnou body v obrázku 1.
       */
      + (mira.motivu && moznosti.pxNaCm && moznosti.pxNaCm > 0
        ? ` In Image 1 that width is about ${Math.round(mira.cm * moznosti.pxNaCm)} px, so one motif repeat is only about ${Math.max(2, Math.round((mira.cm * moznosti.pxNaCm) / mira.motivu))} px`
          + ' — keep the motifs exactly that small and that densely spaced; do not enlarge them to make them more legible.'
        : '')
      : sirka && sirka.tvar !== 'kapesnicek'
        ? (sirka.tvar === 'motylek' && sirka.vyskaCm
          ? `Real size: the bow tie is ${cm(sirka.sirkaCm)} cm wide and ${cm(sirka.vyskaCm)} cm tall — exactly as big as the placeholder; `
          : `Real size: the ${sirka.tvar === 'ksandy' ? 'strap is' : 'blade is (at its widest point)'} ${cm(sirka.sirkaCm)} cm wide — `)
          + 'keep the pattern motifs at the same real size as on the product photos, relative to that size.'
        : '',
    'The pattern follows the folds and the direction of the ' + kus + '.',
    /*
     * Patrik (7. 12.): regata REGBS2 „se stříbrnými proužky" vyšla jako
     * šedá látka s mramorováním — jemné proužky se rozmazaly.
     */
    'Fine stripes or pinstripes stay clearly visible as separate stripes with the same direction, spacing and contrast as on the product photos;'
      + ' never blur them into a plain, mottled or marbled texture.',
    /*
     * Patrik (26. 11.): „bavlněné kravaty mají jen jeden pruh, ne v celé
     * délce opakující se… nebo ho dá AI na špatné místo" a kapesníček
     * s lemem nezvládá. Co se neopakuje, má zůstat jednou a na svém místě.
     */
    'Elements that appear only once on the product — a single stripe or band, a logo, a border or hem along the edge —'
      + ' stay single and in the same place relative to the ' + kus + ' as on the product photos; never turn them into a repeating pattern.',
    poznamka ? 'IMPORTANT note from the shop about this exact product (follow it): ' + poznamka.replace(/\s+/g, ' ').slice(0, 600) : '',
    popis ? 'Product description: ' + popis.replace(/\s+/g, ' ').slice(0, 300) + '.' : '',
    /*
     * Patrik (30. 11.): „sety se zadrhávají" — na kšandách byl kus
     * květovaného motýlku, který na fotce přes ně leží. Model musí vědět,
     * co dalšího na fotce je, a že kšandy mají látku po celé délce stejnou.
     */
    sada ? 'The product photo shows a set — use only the ' + kus + ' from it.'
      + (moznosti.ostatniVSade?.length ? ' The photo also shows: ' + moznosti.ostatniVSade.join(', ')
        + '. Do not paint any part of ' + (moznosti.ostatniVSade.length > 1 ? 'them' : 'it') + ', not even its fabric or pattern.' : '')
      + (typ === 'ksandy' ? ' The straps have one uniform fabric along their whole length; where another item covers them on the photo, continue the strap fabric.' : '')
      : '',
    /*
     * Patrik (26. 11.): „šablona motýlku je o dost větší než v reálu".
     * Dřív tu stálo „vyplň celou masku" — a maska je šablona rozšířená,
     * aby se vešel jiný tvar křídel. Model ji poslušně vyplnil celou.
     */
    moznosti.pevnyTvar
      ? 'Fill the placeholder shape completely and keep exactly its outline, position, size and angle.'
      : 'Keep the position, size and angle of the placeholder. The outline may follow the real product (rounder or pointed wings, a different knot),'
        + ' but never make it bigger than the placeholder.',
    /*
     * Patrik (30. 11.): „musí to být spolehlivé, přesné… nemůžeme každý
     * produkt generovat několikrát". Kus se kreslí na jednobarevné pozadí
     * a vyřízne se podle barvy — ne odhadem, co je košile a co látka.
     */
    'Everything in the editable area that is not the ' + kus + ' stays perfectly flat ' + klic.nazev + ' (' + klic.hex + '):'
      + ' no person, no shirt, no collar, no shadow, no reflection, no gradient, no other object.',
    'Real fabric with natural soft folds, depth and subtle highlights matching the soft studio light of the placeholder.',
    'Do not change anything outside the mask. Do not add any other object, text or logo.'
  ].filter(Boolean).join(' ');
}

/**
 * Předlohy pro kreslení podle toho, co AI na fotkách poznala: nejdřív
 * fotka, ze které je látka, pak další detaily a celý výrobek, nakonec
 * jedna fotka na modelu (z ní je vidět, jak velký vzor na těle je).
 * Krabice a cizí věci se neposílají. Nejvýš čtyři — víc model nepřečte
 * líp, jen pomaleji.
 */
async function predlohy(row: store.ZkProduktRow, cast: number): Promise<{ obraz: Obraz; druh: ZkDruhFotky }[]> {
  const ai = (row.ai?.fotky ?? []).filter(one => one.url);
  let poradi: { url: string; druh: ZkDruhFotky }[];
  if (ai.length) {
    const hlavni = row.ai?.kusy.find(one => one.cast === cast)?.foto;
    const vaha = (d: ZkDruhFotky) => ({ detail: 1, cely: 1, sada: 2, na_modelu: 3, jine: 8, baleni: 9 }[d] ?? 8);
    poradi = ai.map((one, i) => ({ ...one, i }))
      .filter(one => one.druh !== 'baleni' && one.druh !== 'jine')
      .sort((a, b) => (a.i === hlavni ? -1 : b.i === hlavni ? 1 : vaha(a.druh) - vaha(b.druh) || a.i - b.i));
    const modelu = poradi.filter(one => one.druh === 'na_modelu');
    poradi = [...poradi.filter(one => one.druh !== 'na_modelu').slice(0, 3), ...modelu.slice(0, 1)].slice(0, 4);
  } else {
    poradi = fotkyProduktu(row.kod, 4).map(url => ({ url, druh: 'cely' as ZkDruhFotky }));
  }
  const stazene = await Promise.all(poradi.map(one => stahniFotku(one.url)));
  return poradi.map((one, i) => ({ obraz: stazene[i]!, druh: one.druh })).filter(one => one.obraz);
}

/* --------------------------------------------------------- kreslíř */

export type Kreslir = (zadani: string, vstup: Obraz, maska: Obraz, predlohy: Obraz[]) => Promise<Obraz>;
let kreslir: Kreslir = (zadani, vstup, maska, predlohy) => obrazky.upravPodlePredlohy(zadani, vstup, maska, predlohy);

/** Pro zkoušky: fotky výrobku bez katalogu a sítě. */
let fotkyNaZkousku: ((kod: string) => Obraz[]) | null = null;
export function nastavFotky(fn: ((kod: string) => Obraz[]) | null): void { fotkyNaZkousku = fn; }

/** Pro zkoušky: kreslíř bez OpenAI. */
export function nastavKreslire(fn: Kreslir | null): void {
  kreslir = fn ?? ((zadani, vstup, maska, predlohy) => obrazky.upravPodlePredlohy(zadani, vstup, maska, predlohy));
}

/* ---------------------------------------------------------- pomůcky */

function najdiVrstvu(postava: string, typ: ZkVrstvaTyp, varianta: string) {
  return store.vrstvy(postava).find(one => one.typ === typ && one.varianta === varianta
    && (one.stav === 'hotovo' || one.stav === 'schvaleno') && one.soubor && fs.existsSync(one.soubor));
}

export function nactiVrstvu(postava: string, typ: ZkVrstvaTyp, varianta: string): Obraz | null {
  const v = najdiVrstvu(postava, typ, varianta);
  return v ? nacti(fs.readFileSync(v.soubor)) : null;
}

/** Kov ke kšandám (spony, posuvky) ve skutečné barvě — nebo nic. */
export function nactiKov(postava: string, typ: ZkVrstvaTyp, varianta: string): Obraz | null {
  const v = najdiVrstvu(postava, typ, varianta);
  return v?.kov && fs.existsSync(v.kov) ? nacti(fs.readFileSync(v.kov)) : null;
}

/**
 * Šablona pro konkrétní výrobek: u motýlka zvětšená nebo zmenšená na
 * jeho rozměr z popisu na e-shopu.
 *
 * Patrik (26. 11.): „šablona je o dost větší než motýlek v reálu".
 * Motýlky jedné varianty se liší (dětský 9 × 4,5 i 10 × 5 cm, pánský
 * 12 × 5,5 i 14 × 8,5 cm „butterfly") — AI kreslí do místa, které
 * dostane, takže místo musí mít velikost toho výrobku. Měřítko se bere
 * jen v rozumném rozpětí; nesmyslný rozměr (sada 22 × 22 cm) se ignoruje.
 */
const rozmery = new Map<string, { sx: number; sy: number } | null>();
export function meritkoKusu(kod: string, typ: ZkVrstvaTyp, varianta: string): { sx: number; sy: number } | null {
  const s = sablonaPro(typ, varianta);
  if (!s || s.tvar !== 'motylek' || !s.vyskaCm) return null;
  const klic = `${kod}|${varianta}`;
  if (rozmery.has(klic)) return rozmery.get(klic) ?? null;
  let out: { sx: number; sy: number } | null = null;
  try {
    const r = rozmerProduktu(kod);
    if (r.sirkaCm && r.vyskaCm) {
      const sx = r.sirkaCm / s.sirkaCm; const sy = r.vyskaCm / s.vyskaCm;
      const ok = (k: number) => k >= 0.7 && k <= 1.45;
      if (ok(sx) && ok(sy) && (Math.abs(sx - 1) > 0.04 || Math.abs(sy - 1) > 0.04)) out = { sx, sy };
    }
  } catch { /* bez rozměru zůstane šablona varianty */ }
  rozmery.set(klic, out);
  return out;
}

/** Zvětší obraz kolem středu jeho neprůhledné části (bilineárně). */
export function zvetsiKolemStredu(o: Obraz, sx: number, sy: number): Obraz {
  const { sirka: w, vyska: h } = o;
  const m = new Uint8Array(w * h);
  for (let i = 0; i < m.length; i++) m[i] = o.body[i * 4 + 3] > 8 ? 255 : 0;
  const kde = px.okraje(m, w, h);
  const out = novyObraz(w, h);
  if (!kde.w) return out;
  const cx = kde.x + kde.w / 2; const cy = kde.y + kde.h / 2;
  const x0 = Math.max(0, Math.floor(cx - (kde.w / 2) * sx) - 2); const x1 = Math.min(w, Math.ceil(cx + (kde.w / 2) * sx) + 2);
  const y0 = Math.max(0, Math.floor(cy - (kde.h / 2) * sy) - 2); const y1 = Math.min(h, Math.ceil(cy + (kde.h / 2) * sy) + 2);
  for (let y = y0; y < y1; y++) {
    const fy = cy + (y + 0.5 - cy) / sy - 0.5;
    const ya = Math.floor(fy); const ty = fy - ya;
    for (let x = x0; x < x1; x++) {
      const fx = cx + (x + 0.5 - cx) / sx - 0.5;
      const xa = Math.floor(fx); const tx = fx - xa;
      const k = (y * w + x) * 4;
      let a = 0; const c = [0, 0, 0];
      for (const [dx, dy, vaha] of [[0, 0, (1 - tx) * (1 - ty)], [1, 0, tx * (1 - ty)], [0, 1, (1 - tx) * ty], [1, 1, tx * ty]] as const) {
        const xx = xa + dx; const yy = ya + dy;
        if (xx < 0 || yy < 0 || xx >= w || yy >= h || vaha <= 0) continue;
        const j = (yy * w + xx) * 4;
        const aa = o.body[j + 3] * vaha;
        a += aa; c[0] += o.body[j] * aa; c[1] += o.body[j + 1] * aa; c[2] += o.body[j + 2] * aa;
      }
      if (a <= 0) continue;
      out.body[k] = Math.round(c[0] / a); out.body[k + 1] = Math.round(c[1] / a); out.body[k + 2] = Math.round(c[2] / a);
      out.body[k + 3] = Math.round(a);
    }
  }
  return out;
}

/** Šablona kusu na postavě — u motýlka v rozměru konkrétního výrobku. */
export function sablonaKusu(postava: string, typ: ZkVrstvaTyp, varianta: string, kod?: string, cast = -1): Obraz | null {
  const s = nactiVrstvu(postava, typ, varianta);
  if (!s || !kod || cast >= 0) return s;
  const k = meritkoKusu(kod, typ, varianta);
  return k ? zvetsiKolemStredu(s, k.sx, k.sy) : s;
}

function vzorekZDat(data: string | undefined): Obraz | null {
  const shoda = /^data:image\/png;base64,(.+)$/.exec(data || '');
  if (!shoda) return null;
  try { return nacti(Buffer.from(shoda[1], 'base64')); } catch { return null; }
}

/**
 * Šablona oblečená do látky výrobku — totéž, co kreslí kabina (`oblec`
 * ve skriptu): vzorek v dlaždicích ve skutečné velikosti, pod ním mapa
 * světla tvrdým světlem. U kapesníčku je vzorek roh výrobku natažený
 * přes tvar.
 *
 * Tohle dostane model jako výchozí bod. Dřív dostal tvar v jedné barvě
 * a pestrou kravatu s květy si musel vymyslet celou — a vymyslel ji
 * jinak (Patrik, 25. 11.).
 */
/** Vodorovný střed kusu na šabloně (těžiště neprůhledných bodů). */
/**
 * Světlo šablony na látce s potiskem.
 *
 * `hardLight` (sdílený s kabinou pro jednobarevné oblečení) prosvětluje
 * „screenem" — na světlé ploše šablony barvu vybělí do šedi. U kapesníčku
 * sady PMKVB (Patrik, 10. a 18. 12.) tak osvětlená půlka špičky vyšla
 * šedá, jako jiná látka. Látka na světle ve skutečnosti hlavně zjasní
 * (násobení) a jen trochu se leskne. Ve stínu (pod 128) je to totéž co
 * hardLight, šedá 128 dá přesně barvu látky.
 */
export function svetloLatky(c: number, s: number): number {
  if (s <= 128) return Math.round((c * s) / 128);
  const zdvih = (s - 128) / 127;
  const nasobek = c * (1 + 0.55 * zdvih);
  const lesk = 255 - (255 - c) * (1 - zdvih);
  return Math.max(0, Math.min(255, Math.round(nasobek * 0.75 + lesk * 0.25)));
}

function stredSablony(o: Obraz): number {
  let s = 0; let n = 0;
  for (let y = 0; y < o.vyska; y += 2) for (let x = 0; x < o.sirka; x++) {
    if (o.body[(y * o.sirka + x) * 4 + 3] > 8) { s += x; n++; }
  }
  return n ? s / n : o.sirka / 2;
}

export function oblecVzorkem(
  sablona: Obraz,
  kus: { hex: string; vzorek?: string; vzorekCm?: number },
  meritko: number,
  naCm: number
): Obraz {
  const { sirka, vyska } = sablona;
  const out = novyObraz(sirka, vyska);
  const zaklad = barvaPodMapu(kus.hex || '#808080');
  const vz = vzorekZDat(kus.vzorek);
  let roh: { obraz: Obraz; x: number; y: number; w: number; h: number } | null = null;
  let zmenseni = 1;
  if (vz && (kus.vzorekCm ?? 0) < 0) {
    const maska = new Uint8Array(sirka * vyska);
    for (let i = 0; i < maska.length; i++) maska[i] = sablona.body[i * 4 + 3] > 8 ? 255 : 0;
    const o = px.okraje(maska, sirka, vyska);
    if (o.w > 0 && o.h > 0) roh = { obraz: px.prevzorkuj(vz, o.w, o.h), x: o.x, y: o.y, w: o.w, h: o.h };
  } else if (vz) {
    const cm = (kus.vzorekCm || 2.8) * (meritko || 1);
    zmenseni = Math.max(0.05, (cm * naCm) / Math.max(1, vz.sirka));
  }
  /* Dlaždice vystředěná na kus (8. 12.): řada buldočků jde středem kravaty, ne od kraje obrázku */
  const posun = vz && !roh ? stredSablony(sablona) - (vz.sirka * zmenseni) / 2 : 0;
  for (let y = 0; y < vyska; y++) {
    for (let x = 0; x < sirka; x++) {
      const i = (y * sirka + x) * 4;
      const a = sablona.body[i + 3];
      if (!a) continue;
      let r = zaklad.r; let g = zaklad.g; let b = zaklad.b;
      if (roh) {
        const rx = x - roh.x; const ry = y - roh.y;
        if (rx >= 0 && ry >= 0 && rx < roh.w && ry < roh.h) {
          const j = (ry * roh.w + rx) * 4;
          const va = roh.obraz.body[j + 3] / 255;
          r = roh.obraz.body[j] * va + r * (1 - va);
          g = roh.obraz.body[j + 1] * va + g * (1 - va);
          b = roh.obraz.body[j + 2] * va + b * (1 - va);
        }
      } else if (vz) {
        const sx = ((Math.floor((x - posun) / zmenseni) % vz.sirka) + vz.sirka) % vz.sirka;
        const sy = Math.floor(y / zmenseni) % vz.vyska;
        const j = (sy * vz.sirka + sx) * 4;
        if (vz.body[j + 3] > 0) { r = vz.body[j]; g = vz.body[j + 1]; b = vz.body[j + 2]; }
      }
      const stin = sablona.body[i];
      /* Jednobarevná látka jako dřív (kabina ji barví stejně), vzor jemněji — ať osvětlená plocha nezšedne */
      const svetlo = vz || roh ? svetloLatky : hardLight;
      out.body[i] = svetlo(r, stin);
      out.body[i + 1] = svetlo(g, stin);
      out.body[i + 2] = svetlo(b, stin);
      out.body[i + 3] = a;
    }
  }
  return out;
}

/**
 * Šablona oblečená do vzorku z fotky — ve výřezu pro AI (vyšší
 * rozlišení), vzorek předem zmenšený na skutečnou velikost průměrováním.
 * `oblecVzorkem` bere body ze vzorku jeden po druhém v rozlišení postavy:
 * jemná pruženka kšand se tím rozpadla na hrubé pruhy (Patrik, 30. 11.:
 * „struktura je správná, ale zkreslená, že je moc velká").
 */
/**
 * Šablona bez světlého lemu (Patrik, 20. 12.: REGBS2 „regata skoro
 * dokonale, ale je kolem ní nějaké halo").
 *
 * Šablona nese světlo v barvě bodů a její okraj je poloprůhledný. Body na
 * okraji mají ale světlo od pozadí, ze kterého šablona vznikla — o dost
 * světlejší než látka hned vedle. Na tmavé vestě to dělalo bílou linku
 * kolem celé regaty. Okrajovým bodům se proto světlo převezme od
 * nejbližšího plného bodu uvnitř a průhlednost okraje se zúží, ať obrys
 * není rozmazaný.
 */
export function bezSvetlehoLemu(tvar: Obraz): Obraz {
  const { sirka: w, vyska: h } = tvar;
  const out: Obraz = { sirka: w, vyska: h, body: new Uint8Array(tvar.body) };
  const b = out.body;
  const plny = new Uint8Array(w * h);
  for (let i = 0; i < w * h; i++) plny[i] = b[i * 4 + 3] >= 245 ? 1 : 0;
  /* Po vrstvách od plných bodů ven: okraj dostane barvu souseda blíž ke středu */
  let fronta: number[] = [];
  for (let i = 0; i < w * h; i++) if (plny[i]) fronta.push(i);
  for (let krok = 0; krok < 48 && fronta.length; krok++) {
    const dalsi: number[] = [];
    const nove = new Map<number, [number, number, number, number]>();
    for (const i of fronta) {
      const x = i % w; const y = (i - x) / w;
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        if (!dx && !dy) continue;
        const nx = x + dx; const ny = y + dy;
        if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
        const j = ny * w + nx;
        if (plny[j] || !b[j * 4 + 3]) continue;
        const s2 = nove.get(j) ?? [0, 0, 0, 0];
        s2[0] += b[i * 4]; s2[1] += b[i * 4 + 1]; s2[2] += b[i * 4 + 2]; s2[3] += 1;
        nove.set(j, s2);
      }
    }
    for (const [j, s2] of nove) {
      b[j * 4] = Math.round(s2[0] / s2[3]); b[j * 4 + 1] = Math.round(s2[1] / s2[3]); b[j * 4 + 2] = Math.round(s2[2] / s2[3]);
      plny[j] = 1;
      dalsi.push(j);
    }
    fronta = dalsi;
  }
  /* Užší přechod průhlednosti: hrana zůstane hladká, ale ne rozmazaná */
  for (let i = 3; i < b.length; i += 4) {
    const a = b[i];
    if (a && a < 255) b[i] = Math.max(0, Math.min(255, Math.round(((a - 40) * 255) / 180)));
  }
  return out;
}

/**
 * Dlaždice bez osamělých tmavých teček.
 *
 * Na švu dlaždice (zrcadlení, prolnutí) občas zůstane pár skoro černých
 * bodů. Vydlážděné po celé kravatě z nich byly pravidelné černé tečky
 * (REGBS, 20. 12.). Bod o hodně tmavší než okolí se nahradí okolím;
 * skutečný tmavý vzor (proužek, motiv) má tmavé i sousedy, ten zůstane.
 */
export function bezTemnychTecek(t: Obraz, kol = 2): Obraz {
  const { sirka: w, vyska: h } = t;
  if (w < 3 || h < 3) return t;
  /* Dvakrát: po první odstraněné tečce zůstane tmavší okraj, ten zmizí ve druhém kole */
  if (kol > 1) t = bezTemnychTecek(t, kol - 1);
  const jas = (i: number) => t.body[i * 4] * 0.3 + t.body[i * 4 + 1] * 0.59 + t.body[i * 4 + 2] * 0.11;
  const out: Obraz = { sirka: w, vyska: h, body: new Uint8Array(t.body) };
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = y * w + x;
    const sousede: number[] = [];
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
      if (!dx && !dy) continue;
      sousede.push(((y + dy + h) % h) * w + ((x + dx + w) % w));
    }
    const jasy = sousede.map(jas).sort((a, b) => a - b);
    const median = (jasy[3] + jasy[4]) / 2;
    /* Tmavá tečka: o hodně tmavší než okolí a nanejvýš dva tmavé sousedé */
    if (jas(i) < median - 45 && jasy[2] > median - 35) {
      const svetle = sousede.filter(j => jas(j) >= median - 20);
      for (let k = 0; k < 3; k++) out.body[i * 4 + k] = Math.round(svetle.reduce((s2, j) => s2 + t.body[j * 4 + k], 0) / svetle.length);
    }
  }
  return out;
}

export function vzorkemVeVyrezu(
  tvarSurovy: Obraz,
  kus: { hex: string; vzorek?: string; vzorekCm?: number },
  meritko: number,
  naCm: number
): Obraz {
  const tvar = bezSvetlehoLemu(tvarSurovy);
  const vz = vzorekZDat(kus.vzorek);
  if (!vz || (kus.vzorekCm ?? 0) < 0) return oblecVzorkem(tvar, kus, meritko, naCm);
  const cm = (kus.vzorekCm || 2.8) * (meritko || 1);
  const cil = Math.max(2, cm * naCm);
  const tw = Math.max(2, Math.round(cil)); const th = Math.max(2, Math.round(cil * (vz.vyska / vz.sirka)));
  /* Tečky se čistí v původním rozlišení — zvětšené by z nich byly skvrny */
  let t = bezTemnychTecek(vz);
  while (t.sirka > tw * 2 && t.vyska > th * 2) t = px.zmensi(t, 2);
  t = bezTemnychTecek(px.prevzorkuj(t, tw, th));
  const { sirka, vyska } = tvar;
  const out = novyObraz(sirka, vyska);
  const zaklad = barvaPodMapu(kus.hex || '#808080');
  const posun = Math.round(stredSablony(tvar) - tw / 2);
  for (let y = 0; y < vyska; y++) for (let x = 0; x < sirka; x++) {
    const i = (y * sirka + x) * 4;
    const a = tvar.body[i + 3];
    if (!a) continue;
    const j = ((y % th) * tw + ((((x - posun) % tw) + tw) % tw)) * 4;
    const va = t.body[j + 3] / 255;
    /*
     * Nejhlubší stíny šablony jsou jen pár bodů (konce záhybů regaty) —
     * na látce z nich byly černé tečky. Pod 84 se stín jen zjemní.
     */
    const s0 = tvar.body[i];
    const stin = s0 < 84 ? Math.round(84 - (84 - s0) * 0.3) : s0;
    out.body[i] = svetloLatky(t.body[j] * va + zaklad.r * (1 - va), stin);
    out.body[i + 1] = svetloLatky(t.body[j + 1] * va + zaklad.g * (1 - va), stin);
    out.body[i + 2] = svetloLatky(t.body[j + 2] * va + zaklad.b * (1 - va), stin);
    out.body[i + 3] = a;
  }
  return out;
}

/**
 * Kapesníček v jedné barvě s lemem jiné barvy — bez AI.
 *
 * Patrik (30. 11.): KAPL09 (bílý s hořčicovým lemem) AI nakreslila
 * s lemem dvakrát až třikrát širším. Barvu látky a lemu i šířku lemu
 * (poměr k velikosti kapesníčku) změří z fotky výrobku; na šabloně je
 * lem podél horních hran — u špičky složené z rohu jsou to hrany
 * kapesníčku. Když fotka na „látka + úzký lem" nevypadá, vrátí null.
 */
export function kapesnicekSLemem(tvar: Obraz, fotky: Obraz[], naCm: number, stranaCm = 24): Obraz | null {
  tvar = bezSvetlehoLemu(tvar);
  let mer: { telo: number[]; lem: number[]; cm: number } | null = null;
  for (const f of fotky) {
    if (f.sirka < 100 || f.vyska < 100) continue;
    const bg = px.barvyKraje(f).barvy[0];
    if (!bg) continue;
    const { sirka: w, vyska: h, body } = f;
    const odBg = (i: number) => Math.abs(body[i * 4] - bg[0]) + Math.abs(body[i * 4 + 1] - bg[1]) + Math.abs(body[i * 4 + 2] - bg[2]);
    let fg: Uint8Array = new Uint8Array(w * h);
    for (let i = 0; i < fg.length; i++) fg[i] = odBg(i) > 45 ? 255 : 0;
    fg = px.rozsir(fg, w, h, 3);
    fg = px.zavriDiry(fg, w, h, 3);
    let oblast = px.vyplnDiry(px.jenVelke(fg, w, h, 0.99), w, h, w * h);
    oblast = px.zuz(oblast, w, h, 2);
    let n = 0;
    for (let i = 0; i < oblast.length; i++) if (oblast[i]) n += 1;
    if (n < w * h * 0.05 || n > w * h * 0.9) continue;
    /* Dvě barvy: látka a lem */
    const c = [[0, 0, 0], [0, 0, 0]];
    let nejdal = -1; let nejbliz = 1e9;
    for (let i = 0; i < oblast.length; i++) {
      if (!oblast[i]) continue;
      const d = odBg(i);
      if (d > nejdal) { nejdal = d; c[0] = [body[i * 4], body[i * 4 + 1], body[i * 4 + 2]]; }
      if (d < nejbliz) { nejbliz = d; c[1] = [body[i * 4], body[i * 4 + 1], body[i * 4 + 2]]; }
    }
    const pocet = [0, 0];
    const kam = new Uint8Array(w * h);
    for (let kolo = 0; kolo < 8; kolo++) {
      const suma = [[0, 0, 0], [0, 0, 0]]; pocet[0] = 0; pocet[1] = 0;
      for (let i = 0; i < oblast.length; i++) {
        if (!oblast[i]) continue;
        const r = body[i * 4]; const g = body[i * 4 + 1]; const b = body[i * 4 + 2];
        const d0 = Math.abs(r - c[0][0]) + Math.abs(g - c[0][1]) + Math.abs(b - c[0][2]);
        const d1 = Math.abs(r - c[1][0]) + Math.abs(g - c[1][1]) + Math.abs(b - c[1][2]);
        const k = d0 <= d1 ? 0 : 1;
        kam[i] = k; pocet[k] += 1; suma[k][0] += r; suma[k][1] += g; suma[k][2] += b;
      }
      for (const k of [0, 1]) if (pocet[k]) c[k] = suma[k].map(v => v / pocet[k]);
    }
    const lemK = pocet[0] <= pocet[1] ? 0 : 1;
    const podil = pocet[lemK] / n;
    const rozdil = Math.abs(c[0][0] - c[1][0]) + Math.abs(c[0][1] - c[1][1]) + Math.abs(c[0][2] - c[1][2]);
    if (podil < 0.02 || podil > 0.35 || rozdil < 70) continue;
    /* Lem leží u okraje: aspoň dvě třetiny jeho bodů blízko hranice oblasti */
    const uOkraje = px.rozsir(oblast.map(v => (v ? 0 : 255)), w, h, Math.max(4, Math.round(Math.sqrt(n) * 0.06)));
    let lemU = 0;
    let obvod = 0;
    for (let i = 0; i < oblast.length; i++) {
      if (!oblast[i]) continue;
      if (kam[i] === lemK && uOkraje[i]) lemU += 1;
      const x = i % w;
      if ((x > 0 && !oblast[i - 1]) || (x < w - 1 && !oblast[i + 1]) || (i >= w && !oblast[i - w]) || (i < (h - 1) * w && !oblast[i + w])) obvod += 1;
    }
    if (lemU < pocet[lemK] * 0.66 || !obvod) continue;
    const sirkaPx = pocet[lemK] / obvod;
    const cm = Math.max(0.3, Math.min(1.5, (sirkaPx / Math.sqrt(n)) * stranaCm));
    mer = { telo: c[1 - lemK], lem: c[lemK], cm };
    break;
  }
  if (!mer) return null;
  const { sirka: W, vyska: H } = tvar;
  const m = new Uint8Array(W * H);
  for (let i = 0; i < m.length; i++) m[i] = tvar.body[i * 4 + 3] > 8 ? 1 : 0;
  /* Vzdálenost od pozadí nad kusem (ne od kapsy pod ním) — chamfer 3/4 */
  const vzd = new Float32Array(W * H).fill(1e9);
  for (let x = 0; x < W; x++) {
    let y = 0;
    while (y < H && !m[y * W + x]) { vzd[y * W + x] = 0; y += 1; }
  }
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const i = y * W + x;
    if (!vzd[i]) continue;
    let v = vzd[i];
    if (x > 0) v = Math.min(v, vzd[i - 1] + 3);
    if (y > 0) v = Math.min(v, vzd[i - W] + 3);
    if (x > 0 && y > 0) v = Math.min(v, vzd[i - W - 1] + 4);
    if (x < W - 1 && y > 0) v = Math.min(v, vzd[i - W + 1] + 4);
    vzd[i] = v;
  }
  for (let y = H - 1; y >= 0; y--) for (let x = W - 1; x >= 0; x--) {
    const i = y * W + x;
    if (!vzd[i]) continue;
    let v = vzd[i];
    if (x < W - 1) v = Math.min(v, vzd[i + 1] + 3);
    if (y < H - 1) v = Math.min(v, vzd[i + W] + 3);
    if (x < W - 1 && y < H - 1) v = Math.min(v, vzd[i + W + 1] + 4);
    if (x > 0 && y < H - 1) v = Math.min(v, vzd[i + W - 1] + 4);
    vzd[i] = v;
  }
  const lemPx = Math.max(1, mer.cm * naCm);
  const out = novyObraz(W, H);
  for (let i = 0; i < m.length; i++) {
    const a = tvar.body[i * 4 + 3];
    if (!a) continue;
    const d = vzd[i] / 3;
    const t = Math.max(0, Math.min(1, d - lemPx + 0.5));
    const stin = tvar.body[i * 4];
    for (let k = 0; k < 3; k++) out.body[i * 4 + k] = hardLight(mer.lem[k] * (1 - t) + mer.telo[k] * t, stin);
    out.body[i * 4 + 3] = a;
  }
  return out;
}

/** Zadání pro AI: vystřihnout jen motýlek z fotky na bílé pozadí — kopírovat, ne vymýšlet. */
export function zadaniIzolace(ostatni: string[], poznamka = '', klic?: Klic): string {
  /*
   * Pozadí v klíčovací barvě, kterou motýlek nemá — ne bílé. Bílý motýlek
   * s kvítky na bílém se vyřízl s „okousaným" horním krajem a kusy látky
   * nad ním (PST120BA03, Patrik 2. 12.: „motýlek rozbitý").
   */
  const pozadi = klic ? `a pure flat ${klic.nazev} (${klic.hex}) chroma-key background` : 'a pure flat white (#FFFFFF) background';
  return [
    `Image 1 is an empty canvas (${klic ? `plain ${klic.nazev} ${klic.hex}` : 'pure white'}). The other image(s) show a bow tie product` + (ostatni.length ? ' together with: ' + ostatni.join(', ') : '') + '.',
    'Reproduce ONLY the bow tie, exactly as it is on the product photo — the same shape, fabric, colours, pattern and pattern size —',
    `seen straight from the front, tied, centred, horizontal, filling about 80 % of the canvas width, on ${pozadi}.`,
    'Keep the whole outline of the bow tie closed and continuous, also where the fabric is white or very light.',
    'Nothing else: no box, no other item, no strap, no neck band, no collar, no shadow, no text, no hands, no person.',
    'No drop shadow, glow, vignette or darker halo around it: the background keeps exactly the same flat colour right up to the edge of the bow tie.'
      + (ostatni.length ? ' Where another item (pocket square, strap) is under or behind the bow tie on the photo, leave that area as background.' : ''),
    poznamka ? 'IMPORTANT note from the shop about this exact product (follow it): ' + poznamka.replace(/\s+/g, ' ').slice(0, 400) : ''
  ].filter(Boolean).join(' ');
}

/* ---------------------------------------------------------- paleta */

const CHROMA = 7;
const JAS = 3;

/**
 * Rozložení barev uvnitř tvaru — odolné vůči stínům.
 *
 * Fotorealistický kus má jiné stíny než plochá šablona: záhyb je o pětinu
 * tmavší, odlesk světlejší. Obyčejný histogram RGB to bral jako jinou
 * barvu (stín o 15 % = shoda 39 %). Proto se dělí na:
 *  * **odstín** — poměr složek, který stín nemění (7 × 7 přihrádek),
 *  * **jas** — hrubě (3 přihrádky) a srovnaný na průměr kusu jen napůl,
 *    aby bílá a černá kravata zůstaly rozlišené.
 * Přihrádky jsou měkké: bod se dělí mezi sousední podle vzdálenosti.
 */
export function paleta(o: Obraz, tvar: Obraz): Float64Array {
  let suma = 0; let n = 0;
  for (let i = 0; i < tvar.body.length; i += 4) {
    if (tvar.body[i + 3] < 200) continue;
    suma += px.svetlostBodu(o.body[i], o.body[i + 1], o.body[i + 2]); n += 1;
  }
  const h = new Float64Array(CHROMA * CHROMA * JAS);
  if (!n) return h;
  const srovnani = Math.pow(128 / Math.max(8, suma / n), 0.3);
  let vaha = 0;
  for (let i = 0; i < tvar.body.length; i += 4) {
    if (tvar.body[i + 3] < 200) continue;
    const r = o.body[i]; const g = o.body[i + 1]; const b = o.body[i + 2];
    const s = r + g + b + 30;
    /* Odstín: dvě protilehlé osy (červená–zelená, žlutá–modrá) v rozsahu ±0,6 */
    const c1 = Math.max(0, Math.min(1, ((r - g) / s + 0.6) / 1.2)) * (CHROMA - 1);
    const c2 = Math.max(0, Math.min(1, (((r + g) / 2 - b) / s + 0.6) / 1.2)) * (CHROMA - 1);
    const l = Math.max(0, Math.min(1, (px.svetlostBodu(r, g, b) * srovnani) / 255)) * (JAS - 1);
    const f = [c1, c2, l];
    const N = [CHROMA, CHROMA, JAS];
    const z = f.map((v, k) => Math.min(N[k] - 2, Math.floor(v)));
    const d = f.map((v, k) => v - z[k]);
    for (let roh = 0; roh < 8; roh++) {
      const b0 = roh & 1; const b1 = (roh >> 1) & 1; const b2 = (roh >> 2) & 1;
      const w = (b0 ? d[0] : 1 - d[0]) * (b1 ? d[1] : 1 - d[1]) * (b2 ? d[2] : 1 - d[2]);
      if (w <= 0) continue;
      h[((z[0] + b0) * CHROMA + (z[1] + b1)) * JAS + (z[2] + b2)] += w;
      vaha += w;
    }
  }
  if (vaha > 0) for (let k = 0; k < h.length; k++) h[k] /= vaha;
  return h;
}

/** Shoda dvou palet 0–1 (průnik histogramů). */
export function shodaPalet(a: Float64Array, b: Float64Array): number {
  let s = 0;
  for (let k = 0; k < a.length; k++) s += Math.min(a[k], b[k]);
  return s;
}

/** Pod tuhle shodu palet s fotkami výrobku se výsledek označí „Nesedí". */
export const MEZ_SHODY = 0.35;
/** Na fotce sady je víc věcí — vykreslený kus pokryje jen část její palety. */
export const MEZ_SHODY_SADA = 0.18;

/**
 * Fotka výrobku oříznutá na výrobek: na celé fotce je výrobek často
 * malý uprostřed bílé plochy a model z ní bere málo detailu.
 */
export function oriznutaFotka(o: Obraz): Obraz {
  try {
    const pozadi = px.pozadiOdKraje(o);
    const vyrobek = new Uint8Array(pozadi.length);
    for (let i = 0; i < pozadi.length; i++) vyrobek[i] = pozadi[i] ? 0 : 255;
    const k = px.okraje(vyrobek, o.sirka, o.vyska);
    if (k.w < 20 || k.h < 20 || k.podil > 0.9) return o;
    const okraj = Math.round(0.06 * Math.max(k.w, k.h));
    const x = Math.max(0, k.x - okraj); const y = Math.max(0, k.y - okraj);
    const w = Math.min(o.sirka - x, k.w + 2 * okraj); const h = Math.min(o.vyska - y, k.h + 2 * okraj);
    return px.vyrizniObdelnik(o, { x, y, w, h });
  } catch {
    return o;
  }
}

/** Postava s kulisou v obvyklých barvách — model kreslí do známého prostředí. */
const kulisy = new Map<string, { klic: string; obraz: Obraz }>();

/**
 * Postava s kulisou v obvyklých barvách — model kreslí do známého prostředí.
 *
 * Skládá se z pěti PNG po půldruhém megabajtu; při schvalování se kulisa
 * ukazuje u každého produktu znovu, proto se drží v paměti, dokud se
 * žádná z vrstev nezmění (klíčem jsou časy souborů).
 */
export function kulisa(postavaId: string, sako: boolean, sirka: number, vyska: number): Obraz | null {
  const soubory = store.vrstvy(postavaId)
    .filter(one => ['postava', 'boty', 'kalhoty', 'kosile', 'sako'].includes(one.typ) && one.soubor && fs.existsSync(one.soubor))
    .map(one => `${one.typ}:${one.varianta}:${one.stav}:${fs.statSync(one.soubor).mtimeMs}`).join('|');
  const klic = `${postavaId}|${sako}|${sirka}x${vyska}`;
  const mam = kulisy.get(klic);
  if (mam && mam.klic === soubory) return mam.obraz;
  const obraz = slozKulisu(postavaId, sako, sirka, vyska);
  if (obraz) {
    kulisy.set(klic, { klic: soubory, obraz });
    if (kulisy.size > 12) kulisy.delete(kulisy.keys().next().value as string);
  }
  return obraz;
}

function slozKulisu(postavaId: string, sako: boolean, sirka: number, vyska: number): Obraz | null {
  const zaklad = nactiVrstvu(postavaId, 'postava', 'zaklad');
  if (!zaklad) return null;
  const kusy: { obraz: Obraz; hex?: string }[] = [{ obraz: zaklad }];
  for (const [typ, varianta] of [['boty', 'spolecenske'], ['kalhoty', 'oblekove'], ['kosile', 'klasicka']] as const) {
    const o = nactiVrstvu(postavaId, typ, varianta);
    if (o) kusy.push({ obraz: o, hex: ZK_PODKLAD_HEX[typ] });
  }
  if (sako) {
    const o = nactiVrstvu(postavaId, 'sako', 'jednoradove');
    if (o) kusy.push({ obraz: o, hex: ZK_PODKLAD_HEX.sako });
  }
  return px.slozeni(kusy, sirka, vyska);
}

/**
 * Výřez kolem kusu: okraj kolem šablony a poměr stran, který model umí.
 * Volné rozměry (novější modely) — co nejblíž tvaru; jinak tři pevné.
 */
export function vyrez(okraje: px.Okraje, sirka: number, vyska: number, naCm: number): { x: number; y: number; w: number; h: number; W: number; H: number } {
  const okraj = Math.max(3 * naCm, 0.35 * Math.max(okraje.w, okraje.h));
  let x = okraje.x - okraj; let y = okraje.y - okraj;
  let w = okraje.w + 2 * okraj; let h = okraje.h + 2 * okraj;
  const volne = obrazky.model().volneRozmery;
  let pomer = Math.max(1 / 2.5, Math.min(2.5, w / h));
  if (!volne) pomer = pomer < 0.8 ? 1024 / 1536 : pomer > 1.25 ? 1536 / 1024 : 1;
  /* Dorovnat na poměr: přidat tam, kde chybí */
  if (w / h < pomer) { const nw = h * pomer; x -= (nw - w) / 2; w = nw; } else { const nh = w / pomer; y -= (nh - h) / 2; h = nh; }
  /* Do plátna — posunout, případně zmenšit */
  w = Math.min(w, sirka); h = Math.min(h, vyska);
  x = Math.max(0, Math.min(sirka - w, x)); y = Math.max(0, Math.min(vyska - h, y));
  let W: number; let H: number;
  if (volne) {
    const bodu = Math.max(obrazky.NEJMENE_BODU, 1_050_000);
    W = Math.round(Math.sqrt(bodu * (w / h)) / 16) * 16;
    H = Math.round(Math.sqrt(bodu / (w / h)) / 16) * 16;
  } else {
    [W, H] = pomer < 0.8 ? [1024, 1536] : pomer > 1.25 ? [1536, 1024] : [1024, 1024];
  }
  return { x: Math.round(x), y: Math.round(y), w: Math.round(w), h: Math.round(h), W, H };
}

/**
 * Kontrola výsledku uvnitř tvaru šablony:
 *  * kolik se změnilo proti vstupu (nic = model jen vrátil, co dostal),
 *  * jak moc se rozložení barev liší od látky, kterou model dostal.
 *
 * Nic z toho nestojí kredit — počítá se z obrázku, který už je zaplacený.
 */
export function zkontroluj(
  vstup: Obraz,
  vysledek: Obraz,
  tvar: Obraz,
  fotky: Float64Array | null = null,
  sada = false
): { zmena: number; shoda: number; potiz: string } {
  let n = 0; let stejne = 0;
  for (let i = 0; i < tvar.body.length; i += 4) {
    if (tvar.body[i + 3] < 200) continue;
    n += 1;
    const d = Math.abs(vstup.body[i] - vysledek.body[i]) + Math.abs(vstup.body[i + 1] - vysledek.body[i + 1])
      + Math.abs(vstup.body[i + 2] - vysledek.body[i + 2]);
    if (d < 12) stejne += 1;
  }
  if (!n) return { zmena: 0, shoda: 0, potiz: 'Šablona kusu je prázdná.' };
  const zmena = 1 - stejne / n;
  if (zmena < 0.05) {
    return { zmena, shoda: 0, potiz: 'Model obrázek skoro nezměnil — kus nenakreslil.' };
  }
  /*
   * Barvy proti fotkám výrobku (bez pozadí). Na fotce sady je víc věcí,
   * takže se shoda čeká menší. Neprojde = „Nesedí" s náhledem, žádné
   * kreslení navíc — rozhodne člověk.
   */
  if (!fotky) return { zmena, shoda: 1, potiz: '' };
  const shoda = shodaPalet(fotky, paleta(vysledek, tvar));
  const mez = sada ? MEZ_SHODY_SADA : MEZ_SHODY;
  if (shoda < mez) {
    return {
      zmena, shoda,
      potiz: `Barvy se odchylují od fotky výrobku (shoda ${Math.round(shoda * 100)} %). Podívej se na náhled — když vypadá dobře, dej „Přesto použít".`
    };
  }
  return { zmena, shoda, potiz: '' };
}

/** Paleta výrobku ze všech fotek dohromady — jen body výrobku, bez pozadí. */
export function paletaFotek(fotky: Obraz[]): Float64Array | null {
  const soucet = new Float64Array(CHROMA * CHROMA * JAS);
  let pocet = 0;
  for (const f of fotky) {
    const maska = maskaVyrobku(f, px.pozadiOdKraje(f));
    let bodu = 0;
    for (let i = 0; i < maska.length; i++) if (maska[i]) bodu += 1;
    if (bodu < 200 || bodu > maska.length * 0.97) continue;
    const tvar = novyObraz(f.sirka, f.vyska);
    for (let i = 0; i < maska.length; i++) tvar.body[i * 4 + 3] = maska[i];
    const p = paleta(f, tvar);
    for (let k = 0; k < p.length; k++) soucet[k] += p[k];
    pocet += 1;
  }
  if (!pocet) return null;
  for (let k = 0; k < soucet.length; k++) soucet[k] /= pocet;
  return soucet;
}

/**
 * Klíčovací pozadí pro kreslení: kus se kreslí na jednu sytou barvu
 * a vyřízne se podle ní (jako zelené plátno ve filmu).
 *
 * Patrik (30. 11.): „pořád to není dokonalé… musí to být spolehlivé,
 * přesné, kvalitní… nemůžeme každý produkt zkoušet samostatně několikrát
 * generovat". Dřív se kus kreslil na postavu a hledal se rozdíl proti
 * čisté košili — model ale košili pokaždé překreslí trochu jinak (záhyby,
 * stín, límec) a ty změny lezly do kusu: modré skvrny, šedé klíny, čáry
 * límce. Na jednobarevném pozadí je hranice kusu jednoznačná. Barva se
 * vybere taková, kterou výrobek nemá (zelený motýlek → purpurová).
 */
export interface Klic { nazev: string; hex: string; rgb: [number, number, number]; prevaha: (r: number, g: number, b: number) => number }
export const KLICE: Klic[] = [
  { nazev: 'green', hex: '#00B140', rgb: [0, 177, 64], prevaha: (r, g, b) => g - Math.max(r, b) },
  { nazev: 'magenta', hex: '#E600E6', rgb: [230, 0, 230], prevaha: (r, g, b) => Math.min(r, b) - g },
  { nazev: 'blue', hex: '#0047FF', rgb: [0, 71, 255], prevaha: (r, g, b) => b - Math.max(r, g) }
];

/** Klíčovací barva, kterou výrobek na fotkách nemá (nejmenší podíl „převažujících" bodů). */
export function klicProKresbu(fotky: Obraz[]): Klic {
  const body: number[] = [];
  for (const f of fotky) {
    const maska = maskaVyrobku(f, px.pozadiOdKraje(f));
    let n = 0;
    for (let i = 0; i < maska.length; i++) if (maska[i]) n += 1;
    if (n < 200 || n > maska.length * 0.97) continue;
    const krok = Math.max(1, Math.floor(n / 6000));
    let j = 0;
    for (let i = 0; i < maska.length; i++) {
      if (!maska[i] || (j++ % krok)) continue;
      body.push(f.body[i * 4], f.body[i * 4 + 1], f.body[i * 4 + 2]);
    }
  }
  if (!body.length) return KLICE[0];
  /*
   * Blízko klíčovací barvy je i tmavý odstín téže barvy. Patrik (20. 12.,
   * KPK11 „tyto sady to nezvládá"): smaragdová kravata (31, 64, 58) má
   * „převahu" zelené jen 6 a kreslila se na zelené plátno — vyklíčování
   * pak světlejší místa kravaty zprůhlednilo a odbarvilo do šeda. Proto
   * i podle odstínu (do 38° od barvy plátna, sytost aspoň 0,18).
   */
  const odstin = (r: number, g: number, b: number): { h: number; s: number; v: number } => {
    const max = Math.max(r, g, b); const min = Math.min(r, g, b); const d = max - min;
    let h = 0;
    if (d > 0) {
      if (max === r) h = 60 * (((g - b) / d) % 6);
      else if (max === g) h = 60 * ((b - r) / d + 2);
      else h = 60 * ((r - g) / d + 4);
    }
    return { h: (h + 360) % 360, s: max ? d / max : 0, v: max / 255 };
  };
  let nejlepsi = KLICE[0]; let nejmene = Infinity;
  for (const k of KLICE) {
    const hk = odstin(k.rgb[0], k.rgb[1], k.rgb[2]).h;
    let blizko = 0;
    for (let i = 0; i < body.length; i += 3) {
      if (k.prevaha(body[i], body[i + 1], body[i + 2]) > 18) { blizko += 1; continue; }
      const o = odstin(body[i], body[i + 1], body[i + 2]);
      const dh = Math.min(Math.abs(o.h - hk), 360 - Math.abs(o.h - hk));
      if (o.s >= 0.18 && o.v >= 0.1 && dh <= 38) blizko += 1;
    }
    const podil = blizko / (body.length / 3);
    if (podil < 0.01) return k;
    if (podil < nejmene) { nejmene = podil; nejlepsi = k; }
  }
  return nejlepsi;
}

/**
 * Vyřízne kus z kresby na klíčovacím pozadí: průhlednost podle toho,
 * jak moc v bodě převažuje barva pozadí (i ve stínu — tmavší zelená je
 * pořád pozadí), a z poloprůhledného lemu se barva pozadí odečte, ať
 * okraj nezelená. Mimo dovolenou oblast je všechno průhledné.
 */
export function vyklicuj(kresba: Obraz, klic: Klic, dovoleno: Obraz): Obraz {
  const { sirka: w, vyska: h } = kresba;
  const out = novyObraz(w, h);
  const OD = 14; const DO = 60;
  for (let i = 0; i < w * h; i++) {
    const k = i * 4;
    if (dovoleno.body[k + 3] < 128) continue;
    let r = kresba.body[k]; let g = kresba.body[k + 1]; let b = kresba.body[k + 2];
    const p = klic.prevaha(r, g, b);
    const a = p <= OD ? 1 : p >= DO ? 0 : 1 - (p - OD) / (DO - OD);
    if (a <= 0) continue;
    /* Odbarvení lemu: převažující složka pozadí se srazí na ostatní */
    if (p > 0) {
      if (klic.nazev === 'green') g = Math.max(r, b);
      else if (klic.nazev === 'blue') b = Math.max(r, g);
      else { r -= p; b -= p; }
    }
    out.body[k] = r; out.body[k + 1] = g; out.body[k + 2] = b;
    out.body[k + 3] = Math.round(a * 255);
  }
  return out;
}

/**
 * Doplní barvu do bodů tvaru, kde model nekreslil (zůstalo pozadí) —
 * z nejbližších nakreslených sousedů, po vrstvách od okraje dovnitř.
 */
function doplnBarvu(o: Obraz, tvar: Uint8Array): void {
  const { sirka: w, vyska: h } = o;
  let chybi: number[] = [];
  for (let i = 0; i < tvar.length; i++) if (tvar[i] && o.body[i * 4 + 3] < 128) chybi.push(i);
  for (let kolo = 0; kolo < 200 && chybi.length; kolo++) {
    const dalsi: number[] = []; const hotove: [number, number, number, number][] = [];
    for (const i of chybi) {
      const x = i % w; const y = (i - x) / w;
      let n = 0; let r = 0; let g = 0; let b = 0;
      for (const j of [x > 0 ? i - 1 : -1, x < w - 1 ? i + 1 : -1, y > 0 ? i - w : -1, y < h - 1 ? i + w : -1]) {
        if (j < 0 || o.body[j * 4 + 3] < 128) continue;
        n += 1; r += o.body[j * 4]; g += o.body[j * 4 + 1]; b += o.body[j * 4 + 2];
      }
      if (n) hotove.push([i, r / n, g / n, b / n]); else dalsi.push(i);
    }
    for (const [i, r, g, b] of hotove) { o.body[i * 4] = r; o.body[i * 4 + 1] = g; o.body[i * 4 + 2] = b; o.body[i * 4 + 3] = 255; }
    if (!hotove.length) break;
    chybi = dalsi;
  }
}

/* ------------------------------------------------------------ jeden kus */

export interface VykresleniVysledek { kod: string; cast: number; postava: string; stav: string; potiz: string }

/**
 * Vykreslí jeden kus (hlavní nebo část sady) na jednu postavu — jedním
 * požadavkem, bez automatického opakování.
 *
 * `fotky` jde podvrhnout (zkoušky); jinak se stáhnou z katalogu.
 * `nahradit`: i nepovedený výsledek přepíše předchozí dobré vykreslení
 * (člověk klikl na „Nakreslit znovu" a chce vidět nový). Hromadný běh
 * dobré vykreslení nepovedeným nepřepíše.
 */
type MoznostiKresleni = {
  fotky?: Obraz[]; nahradit?: boolean; bezPrenosu?: boolean; bezAi?: boolean; opravaVzoru?: number;
  /** Co kontrola AI vytkla minulému pokusu (anglicky, pro kreslíře) */
  oprava?: string;
  /** Způsob kreslení pro tenhle pokus (kontrola: z fotky nesedí → AI) */
  zpusob?: store.ZkZpusob;
  /** Nekreslit z výrobku prodávaného samostatně (vnitřní — zabrání zacyklení) */
  bezSamostatneho?: boolean;
};

/** Kresba, kterou jde udělat znovu zdarma na každé postavě (bez AI) */
function kreslenaZdarma(model: string): boolean {
  return ZDARMA.has(model) || String(model).startsWith('samostatny:');
}

/**
 * Kus na postavě a k tomu na ostatních postavách výrobku.
 *
 * Patrik (7. 12.): „u kojence kšandy dělají divné fleky". Kresba se
 * z hlavní postavy (dítě) na ostatní (kojenec) **přetvarovala** — u kšand
 * to dalo vodorovnou šmouhu přes ramena, roztřepené konce a spony vedle
 * pásků. Co jde nakreslit zdarma (z fotky, vzorkem, úpletem), se teď na
 * každé postavě kreslí stejným postupem znovu, podle její vlastní
 * šablony. Přetvaruje se jen kresba od AI — ta stojí peníze.
 */
export async function vykresliKus(
  kod: string,
  cast: number,
  postavaId: string,
  moznosti: MoznostiKresleni = {}
): Promise<VykresleniVysledek> {
  const v = await vykresliKusNaPostave(kod, cast, postavaId, moznosti);
  if (moznosti.bezPrenosu || dvojiceSady(kod) || (v.stav !== 'hotovo' && v.stav !== 'nesedi')) return v;
  const ted = store.vykresleni(kod).find(one => one.cast === cast && one.postava === postavaId);
  if (ted && kreslenaZdarma(ted.model)) await dokresliOstatni(kod, cast, postavaId, moznosti);
  return v;
}

/** Ostatní postavy výrobku stejným (bezplatným) postupem, každá podle své šablony. */
async function dokresliOstatni(kod: string, cast: number, zPostavy: string, moznosti: MoznostiKresleni, jen?: string[]): Promise<number> {
  const proVek = proKabinu(5000, true, true).find(one => one.kod === kod)?.proVek;
  let hotovo = 0;
  for (const postava of jen ?? postavyPro(proVek)) {
    if (postava === zPostavy) continue;
    const stare = store.vykresleni(kod).find(one => one.cast === cast && one.postava === postava);
    if (stare && (stare.stav === 'schvaleno' || stare.stav === 'zamitnuto') && stare.model !== 'přenos') continue;
    try {
      /* Stejným způsobem jako na hlavní postavě (kravata látkou z fotky místo AI) */
      const hlavni = store.vykresleni(kod).find(one => one.cast === cast && one.postava === zPostavy);
      const zpusob: store.ZkZpusob | undefined = hlavni?.model === 'vzorek' ? 'vzorek' : undefined;
      const r = await vykresliKusNaPostave(kod, cast, postava, { fotky: moznosti.fotky, bezAi: true, bezPrenosu: true, nahradit: true, zpusob });
      if (r.stav === 'hotovo' || r.stav === 'nesedi') hotovo += 1;
    } catch { /* na téhle postavě nejde — kabina ukáže šablonu s látkou */ }
  }
  return hotovo;
}

async function vykresliKusNaPostave(
  kod: string,
  cast: number,
  postavaId: string,
  moznosti: MoznostiKresleni = {}
): Promise<VykresleniVysledek> {
  let row = store.produktyRows().find(one => one.kod === kod);
  if (!row || !row.typ) throw new Error('Produkt v kabině není zařazený.');
  const kusZRadku = (rr: store.ZkProduktRow) => cast < 0
    ? { typ: rr.typ as ZkVrstvaTyp, varianta: rr.varianta, hex: rr.hex, vzorek: rr.vzorek, vzorekCm: rr.vzorekCm }
    : rr.casti?.[cast];
  let kus = kusZRadku(row);
  if (!kus) throw new Error('Tahle část sady neexistuje.');
  const p = store.postava(postavaId);
  if (!p || !p.hotovo) throw new Error('Postava není nakreslená.');
  const sablona = sablonaKusu(postavaId, kus.typ, kus.varianta, kod, cast);
  if (!sablona) throw new Error(`Postava nemá šablonu ${kus.typ} ${kus.varianta} — nejdřív ji překresli ve Vizuálech.`);
  const kov = nactiKov(postavaId, kus.typ, kus.varianta);

  /*
   * Kus sady prodávaný i samostatně (PST120BA03 → motýlek PMVZBA03): kresba
   * se vezme z něj. Samostatný má čistou fotku jen té jedné věci; ze sady
   * se motýlek ležící na páscích vyřezává špatně. Jen při běžném kreslení —
   * když člověk zvolil způsob ručně nebo kontrola AI chce opravu, kreslí se
   * normálně ze sady.
   */
  /* Set pro tátu a syna: na dospělém modelu pánský set, na dětském dětský — vždycky */
  if (!moznosti.bezSamostatneho && dvojiceSady(kod)) {
    return zDvojice(kod, cast, postavaId, kus, row.typ, moznosti);
  }
  if (!moznosti.bezSamostatneho && !moznosti.zpusob && !moznosti.oprava && !moznosti.opravaVzoru) {
    const prevzato = await zeSamostatneho(kod, cast, postavaId, kus, moznosti);
    if (prevzato) return prevzato;
  }

  const naCm = (p.podrazka - p.temeno) / Math.max(40, p.vyskaCm);
  const maska0 = new Uint8Array(p.sirka * p.vyska);
  for (let i = 0; i < maska0.length; i++) maska0[i] = sablona.body[i * 4 + 3] > 8 ? 255 : 0;
  const kde = px.okraje(maska0, p.sirka, p.vyska);
  if (!kde.w) throw new Error('Šablona kusu je prázdná.');
  const r = vyrez(kde, p.sirka, p.vyska, naCm);
  const druh = druhKusu(kus.typ, kus.varianta);
  const sada = (row.casti?.length ?? 0) > 0;
  /*
   * Lesklý jednobarevný kapesníček (DRM03 se smaragdovým saténem, Patrik
   * 21. 12.: „udělalo to nějaké pruhy"): vzorek z fotky nese odlesky a
   * přehyby, v dlaždici se z nich staly pruhy. Kreslí se jen barvou,
   * světlo a záhyby dá šablona. Uložený vzorek zůstává (jen se nepoužije).
   */
  if (druh === 'kapesnicek' && kus.vzorek && !nahraneLatky().has(cast < 0 ? kod : `${kod}~${cast}`)
    && latkaBezVzoru(kus.vzorek, nazevProduktu(kod))) {
    const barva = kus.hex || px.barvaProduktu(vzorekZDat(kus.vzorek)!).hex;
    kus = { ...kus, vzorek: '', hex: barva };
  }
  /*
   * Způsob kreslení. Patrik (30. 11.): „zkus projít celý katalog,
   * vytipovat problémové typy produktů a zajistit spolehlivost". Katalog
   * (1225 výrobků): motýlků 325 samostatných a 204 v sadách, kšand 277,
   * kravat 322, kapesníčků kolem 360. AI se nespoléhá tam, kde jde líp:
   *  - motýlek: z fotky výrobku (vyříznout); když fotka nejde (sada,
   *    krabička), AI ho z fotky jen „vystřihne" na bílé a vyřízne se pak,
   *  - kšandy: šablona s látkou z fotky ve změřeném měřítku a skutečnými
   *    sponami — AI dělala spony obří a vzor pruženky dvakrát větší,
   *  - ostatní: AI do tvaru šablony.
   * Člověk to může u výrobku přepnout (Způsob v detailu).
   */
  let zpusob = moznosti.zpusob || zpusobKresleni(kod, cast, druh, !!kus.vzorek);

  /*
   * Regata z fotky (Patrik, 20. 12.: „podívej se na to ještě pořádněji,
   * aby to sedělo přesně… regata má většinou i druhou fotku, kde jde
   * vidět celá"). Celá regata se z té fotky vyřízne a posadí na model
   * podle uzlu šablony — vzor, lesk a tvar uzlu jsou skutečné. Bez AI.
   * Kde samostatná celá regata na fotkách není (jen sada na košili),
   * kreslí se látkou z fotky do šablony, jako dřív.
   */
  if (zpusob === 'fotka' && druh === 'regata') {
    const fotkyR = (await fotkyVyrobku(row, moznosti.fotky)).map(o => {
      const k = Math.min(1, 1024 / Math.max(o.sirka, o.vyska));
      return k < 1 ? px.prevzorkuj(o, Math.round(o.sirka * k), Math.round(o.vyska * k)) : o;
    });
    const tvarV = px.prevzorkuj(px.vyrizniObdelnik(sablona, r), r.W, r.H);
    const zFotky = fotkyR.length ? regataZFotky(fotkyR, tvarV) : null;
    if (zFotky) return ulozVykresleni(kod, cast, postavaId, kus, sablona, r, stinPodKusem(zFotky, 0.2), '', 'fotka', moznosti);
    /* Běžné u sad (regata jen na košili) — není to chyba, jen se kreslí vzorkem */
    zpusob = 'vzorek';
    console.info(`[kabina] ${kod}: celá regata samotná na fotkách není — kreslí se vzorkem`);
  }

  if (zpusob === 'vzorek' && druh === 'ksandy') {
    /*
     * Kšandy bez AI (Patrik, 2. 12.: „velká část vzorů je špatně, spony
     * jsou nerealistické, některé mají kožená poutka"): látka ze vzorku,
     * jen když je to opravdu látka, jinak úplet v barvě výrobku; kovové
     * díly a kožená poutka nakreslené ve skutečné velikosti.
     */
    const naCmV = naCm * (r.W / r.w);
    /* Bez vodorovné linky „zdvojeného konce" pod posuvkou — vypadala jako zlom látky */
    const tvarV = vyhladSvetloPasku(px.prevzorkuj(px.vyrizniObdelnik(sablona, r), r.W, r.H), naCmV);
    let vz = vzorekZDat(kus.vzorek);
    /*
     * Očekávaná barva pásku: z položky seznamu „obsahuje" („Tmavě hnědé
     * kšandy"), jinak z názvu — ale u kšand, které jsou jen kusem sady,
     * patří barva z názvu hlavnímu kusu („béžová kravata", SLDN06).
     */
    const popisKsand = popisKusuSady(kod, 'ksandy');
    const ocek = barvaZNazvu(popisKsand || (cast >= 0 ? '' : nazevProduktu(kod)));
    let kontrola = vz && (kus.vzorekCm ?? 0) >= 0 ? kontrolaVzorkuPasku(vz, ocek) : { ok: false, duvod: kus.vzorek ? 'nečitelný' : 'chybí' };
    if (!kontrola.ok) {
      /*
       * Uložený vzorek není látka (nebo žádný není, třeba z doby, kdy se
       * fotky .webp nečetly): látka se hledá znovu hned tady, z fotek
       * v mezipaměti, a když projde, uloží se k výrobku. Bez toho se
       * kreslil úplet v barvě z názvu — u sady LXS120V17 sytě červený
       * místo vínového (Patrik, 2. 12.).
       */
      const nova = await latkaKsandZnovu(row, cast, kus, ocek, moznosti.fotky);
      if (nova) {
        vz = nova.obraz;
        Object.assign(kus, { vzorek: nova.vzorek, vzorekCm: nova.cm, hex: nova.hex });
        kontrola = { ok: true, duvod: '' };
      }
    }
    /*
     * Koncovky a pruh látky z první fotky (Patrik, 3. 12.: kožená poutka
     * „špatně rozeznává", „složitější vzory nezvládá"): koncovka vyříznutá
     * tak, jak je — kůže, klip, otvírák, zlatá —, látka jako pruh pásku ve
     * skutečném měřítku (potisk i s motivy). Kde fotka nesedí, zůstává
     * vzorek a kreslené koncovky.
     */
    const sirkaCm = SIRKA_KSAND[kus.varianta] ?? 3.5;
    /* Koncovky z první fotky, kde jdou najít; pruh látky nejdelší z fotek (velký potisk bývá na první fotce jen kousek) */
    let kon: KoncovkaZFotky | null = null;
    for (const f of (await fotkyVyrobku(row, moznosti.fotky)).slice(0, 4)) {
      const k2 = koncovkyZFotky(f);
      if (!k2) continue;
      if (!kon) { kon = k2; continue; }
      /* Jen když je to tatáž látka (zadní strana bývá jednobarevná) */
      if (k2.pruh.vyska / k2.pruh.sirka > kon.pruh.vyska / kon.pruh.sirka * 1.3 && podobnePruhy(kon.pruh, k2.pruh) > 0.6) kon = { ...kon, pruh: k2.pruh };
    }
    if (kon) kon = { ...kon, pruh: orizniPruh(kon.pruh) };
    const pruhJde = !!kon && kon.pruh.vyska >= kon.pruh.sirka * 0.8;
    const latka = pruhJde ? pruhemVeVyrezu(tvarV, pasky(tvarV), kon!.pruh, naCmV, sirkaCm)
      : kontrola.ok ? vzorkemVeVyrezu(tvarV, kus, row.meritko ?? 1, naCmV)
        : tkaninaPasku(tvarV, barvaPaskuPro(kus.hex, ocek), naCmV);
    let kovy: Obraz;
    if (kon) {
      const polozene = polozKoncovky(tvarV, konceKsand(tvarV), kon, naCmV, sirkaCm);
      bezLatkyPodKoncovkou(latka, polozene.horni, naCmV);
      kovy = px.slozeni([{ obraz: kovKsand(tvarV, naCmV, null, false) }, { obraz: polozene.obraz }], r.W, r.H);
    } else kovy = kovKsand(tvarV, naCmV, kuzeKsand(kod));
    const hotovy = px.slozeni([{ obraz: latka }, { obraz: kovy }], r.W, r.H);
    return ulozVykresleni(kod, cast, postavaId, kus, sablona, r, hotovy, '', pruhJde || kontrola.ok ? 'vzorek' : 'uplet', moznosti);
  }
  /*
   * Výrobek bez AI přípravy kreslený vzorkem (Patrik, 8. 12.: „pořád to
   * dělá stejné chyby"): při „Vykreslit znovu" se vzorek z fotek přečte
   * znovu — jinak zůstala stará dlaždice se švy, dokud se neprošel celý
   * katalog. Zdarma, jen fotky z e-shopu. Ručně nahranou látku nechat.
   * S AI přípravou se přečte znovu příprava (levné čtení fotek). Dřív se
   * to dělo až za kreslením vzorkem, takže vzorek se nikdy neobnovil.
   */
  /*
   * Patrik, 9. 12. (PKT23 pořád se starou dlaždicí i po nové verzi):
   * podmínka „jen starší verze přípravy" nestačila — příprava mohla
   * proběhnout se starým kódem a mít už novou verzi. „Vykreslit znovu"
   * u kravaty kreslené vzorkem proto přečte látku vždycky (jedno čtení
   * fotek, haléře). A když se to nepovede, napíše se proč — dřív to
   * tiše kreslilo se starou látkou.
   */
  let varovaniLatky = '';
  if (zpusob === 'vzorek' && moznosti.nahradit && cast < 0 && !moznosti.fotky && !fotkyNaZkousku
    && row.ai && (druh === 'kravata' || druh === 'pletena' || druh === 'regata')) {
    /*
     * Patrik (20. 12., REGBS2): „předtím byl přesný vzor, teď je vzor
     * mimo". Nové čtení fotek AI dopadá pokaždé trochu jinak — a když
     * tentokrát látku nenašlo, dobrá látka se zahodila a kus kreslila AI.
     * Když nové čtení látku nemá, zůstává ta dosavadní.
     */
    const dosavadni = kus.vzorek ? { vzorek: kus.vzorek, vzorekCm: kus.vzorekCm, hex: kus.hex } : null;
    try {
      const { rozpoznej } = await import('./rozpoznani');
      await rozpoznej(kod, { dokreslit: false });
      row = store.produktyRows().find(one => one.kod === kod) ?? row;
      kus = kusZRadku(row) ?? kus;
      if (!kus.vzorek && dosavadni) {
        store.zapisProdukt({ ...row, vzorek: dosavadni.vzorek, vzorekCm: dosavadni.vzorekCm, hex: row.rucne ? row.hex : (row.hex || dosavadni.hex) });
        row = store.produktyRows().find(one => one.kod === kod) ?? row;
        kus = kusZRadku(row) ?? kus;
        varovaniLatky = 'Látku se z fotek tentokrát přečíst nepodařilo — kreslí se s dosavadní.';
      }
    } catch (e: any) {
      console.warn(`[kabina] ${kod}: příprava látky selhala — kreslí se se starou`, e?.message ?? e);
      varovaniLatky = `Látku se nepodařilo z fotek přečíst znovu (${String(e?.message ?? e).slice(0, 120)}) — kreslí se se starou.`;
    }
  }
  if (!row.ai && moznosti.nahradit && cast < 0 && zpusob === 'vzorek' && !moznosti.fotky && !fotkyNaZkousku) {
    try {
      const produkty = await import('./produkty');
      if (!produkty.nahraneLatky().has(kod) && row.typ) {
        const n = await produkty.zFotky(produkty.fotkyProduktu(kod, 6), row.typ, row.varianta, produkty.nazevProduktu(kod),
          (row.casti ?? []).map(c => ({ typ: c.typ, varianta: c.varianta })));
        if (n.vzorek) {
          store.zapisProdukt({ ...row, vzorek: n.vzorek, vzorekCm: n.vzorekCm, hex: row.rucne ? row.hex : (n.hex || row.hex) });
          row = store.produktyRows().find(one => one.kod === kod) ?? row;
          kus = kusZRadku(row) ?? kus;
        }
      }
    } catch (e: any) {
      console.warn(`[kabina] ${kod}: vzorek z fotek se nepřečetl`, e?.message ?? e);
      varovaniLatky = `Vzorek se nepodařilo z fotek přečíst znovu (${String(e?.message ?? e).slice(0, 120)}) — kreslí se se starým.`;
    }
  }
  /*
   * „Vzorek z fotky, bez AI" znamená bez AI i tehdy, když látka chybí:
   * kus se nakreslí šablonou v barvě výrobku a řekne se proč. Dřív to
   * spadlo do kreslení AI (šedá regata s černými fleky — REGBS2, 20. 12.).
   */
  if (zpusob === 'vzorek' && !kus.vzorek && druh !== 'kapesnicek') {
    const tvarV = px.prevzorkuj(px.vyrizniObdelnik(sablona, r), r.W, r.H);
    const kovV = kov ? px.prevzorkuj(px.vyrizniObdelnik(kov, r), r.W, r.H) : null;
    const barvou = vzorkemVeVyrezu(tvarV, { hex: kus.hex || '#808080' }, 1, naCm * (r.W / r.w));
    const hotovy = kovV ? px.slozeni([{ obraz: barvou }, { obraz: kovV }], r.W, r.H) : barvou;
    return ulozVykresleni(kod, cast, postavaId, kus, sablona, r, hotovy,
      [varovaniLatky, 'Látka z fotky chybí — nakresleno jen barvou výrobku. Nahraj fotku látky, nebo dej „Vykreslit znovu".'].filter(Boolean).join(' '),
      'vzorek', moznosti);
  }
  if (zpusob === 'vzorek' && kus.vzorek) {
    const tvarV = px.prevzorkuj(px.vyrizniObdelnik(sablona, r), r.W, r.H);
    const kovV = kov ? px.prevzorkuj(px.vyrizniObdelnik(kov, r), r.W, r.H) : null;
    /* Měřítko produktu patří hlavnímu kusu; kus sady má vlastní (vzorekCm) — jako v sablonouSLatkou */
    const vzorkem = vzorkemVeVyrezu(tvarV, kus, cast < 0 ? (row.meritko ?? 1) : 1, naCm * (r.W / r.w));
    const hotovy = kovV ? px.slozeni([{ obraz: vzorkem }, { obraz: kovV }], r.W, r.H) : vzorkem;
    return ulozVykresleni(kod, cast, postavaId, kus, sablona, r, hotovy, varovaniLatky, 'vzorek', moznosti);
  }

  /*
   * Patrik (5. 12.): velikost vzoru „stále neodpovídá" (buldočci, proužky),
   * u sad motýlek a kapesníček. Než se zaplatí obrázek, přečte AI fotky
   * (levné, text): kde který kus leží, kolikrát se motiv vejde napříč
   * kravatou, co dalšího je na fotce (kapesníček u motýlku). Kreslí se
   * pak s mírou vzoru a výsledek se proti ní zkontroluje.
   */
  /*
   * U sady se čte vždy, i „bez AI" (jen čtení fotek, pár haléřů, žádný
   * obrázek): bez toho se nedá poznat, která látka je motýlek a která
   * kapesníček — u PMKV92 se motýlek obarvil krémovým kapesníčkem pod ním.
   */
  /*
   * Patrik (7. 12.: PKT23 „velikost sedí, ale je to celé zkreslené"):
   * látka kravaty ze starší přípravy byla prolnutá s posunutou kopií
   * (průsvitní dvojníci buldočků). Při „Vykreslit znovu" se kravata se
   * starou přípravou přečte znovu — levné čtení fotek, žádný obrázek.
   */
  const obnovitLatku = !!row.ai && !!moznosti.nahradit && cast < 0 && !moznosti.fotky && !fotkyNaZkousku
    && (druh === 'kravata' || druh === 'pletena' || druh === 'regata');
  if ((obnovitLatku || (!row.ai && (!moznosti.bezAi || sada) && zpusob !== 'vzorek' && zpusob !== 'lem')) && !moznosti.fotky && !fotkyNaZkousku) {
    try {
      const { rozpoznej, VERZE } = await import('./rozpoznani');
      if (!row.ai || (row.ai.verze ?? 1) < VERZE) {
        await rozpoznej(kod, { dokreslit: false });
        row = store.produktyRows().find(one => one.kod === kod) ?? row;
        /* Nová látka a barva z přípravy platí už pro tohle kreslení */
        kus = kusZRadku(row) ?? kus;
      }
    } catch (e: any) {
      /* Bez rozpoznání se kreslí jako dřív — ale ať je v logu proč (8. 12.: PKT23 pořád se starou látkou) */
      console.warn(`[kabina] ${kod}: příprava látky selhala — kreslí se se starou`, e?.message ?? e);
    }
  }

  /* Fotky se stahují dřív než cokoli se zaplatí — bez fotky se nekreslí */
  const podvrzene = moznosti.fotky ?? fotkyNaZkousku?.(kod);
  const vybrane = podvrzene
    ? podvrzene.map(obraz => ({ obraz, druh: 'cely' as ZkDruhFotky }))
    : await predlohy(row, cast);
  const fotky = vybrane.filter(one => one.obraz.sirka > 20).map(one => {
    /* Na modelu se neořezává — jde o poměr vzoru k tělu a kravatě */
    const o = one.druh === 'na_modelu' ? one.obraz : oriznutaFotka(one.obraz);
    const k = Math.min(1, 1024 / Math.max(o.sirka, o.vyska));
    return { druh: one.druh, obraz: k < 1 ? px.prevzorkuj(o, Math.round(o.sirka * k), Math.round(o.vyska * k)) : o };
  });
  if (!fotky.length) {
    throw new Error(vybrane.length || fotkyProduktu(row.kod, 1).length
      ? 'Fotky výrobku se nepodařilo načíst (stažení nebo formát obrázku) — zkus to znovu, případně nahraj fotku ručně.'
      : 'Produkt nemá fotku, podle které by se dal nakreslit.');
  }

  const tvarVyrezu = px.prevzorkuj(px.vyrizniObdelnik(sablona, r), r.W, r.H);
  /* Celé fotky, ne oříznuté — ořez podle pozadí u bílého motýlku na bílém uřízl křídla */
  const cele = vybrane.filter(one => one.druh !== 'na_modelu' && one.obraz.sirka > 20).map(one => {
    const k = Math.min(1, 1024 / Math.max(one.obraz.sirka, one.obraz.vyska));
    return k < 1 ? px.prevzorkuj(one.obraz, Math.round(one.obraz.sirka * k), Math.round(one.obraz.vyska * k)) : one.obraz;
  });
  /*
   * Sada motýlek + kapesníček bez přečtení fotek AI (Patrik, 18. 12.):
   * látka z plochy kapesníčku na fotce sady (mimo motýlek) — tvar
   * šablony, žádná AI. Dřív tu kreslila AI.
   */
  let zeSady: { vzorek: string; hex: string; cm: number; strana: 'nahore' | 'dole' } | null = null;
  if (zpusob === 'fotka' && druh === 'kapesnicek' && sada && cast >= 0 && row.typ === 'kravata' && row.varianta.startsWith('motylek')
    /*
     * I když fotky přečetla AI: látka z plochy na fotce sady je změřená
     * a bez kusu pozadí. Vzorek z rozpoznání u krémového kapesníčku
     * (PMKV92, 19. 12.) chytil bílé pozadí a špička byla napůl bílá.
     */
    && !nahraneLatky().has(`${kod}~${cast}`)) {
    zeSady = latkaKapesnickuZeSady(cele, pomerSablony(postavaId, 'kravata', row.varianta), rozmerProduktu(kod).sirkaCm && rozmerProduktu(kod).sirkaCm! < 17 ? rozmerProduktu(kod).sirkaCm : 12);
    /* Lesklý jednobarevný kapesníček (DRM03, DRM01): jen barvou — odlesky z fotky by se opakovaly jako pruhy */
    /* Z plochy kapesníčku na fotce sady bývají i stíny přehybů — mez je tu volnější (DRM03: vazba a pásy stínu) */
    if (zeSady?.vzorek && latkaBezVzoru(zeSady.vzorek, nazevProduktu(kod), 20)) zeSady = { ...zeSady, vzorek: '' };
    /* Kapesníček pod motýlkem: hned. Vějíř nad motýlkem: napřed špička z fotky (skutečný přehyb), tohle až po ní */
    {
      const l = zeSady?.strana === 'nahore' ? zeSady : null;
      if (l) {
        const kusL = { ...kus, hex: l.hex, vzorek: l.vzorek, vzorekCm: l.cm };
        const tvarV = px.prevzorkuj(px.vyrizniObdelnik(sablona, r), r.W, r.H);
        const vzorkem = vzorkemVeVyrezu(tvarV, kusL, 1, naCm * (r.W / r.w));
        return ulozVykresleni(kod, cast, postavaId, kus, sablona, r, vzorkem, '', 'vzorek', moznosti);
      }
    }
  }
  /*
   * Kapesníček sady ze stejné látky jako motýlek (PMKVB „včetně
   * kapesníčku", Patrik 10. 12.: špička napůl vzorovaná, napůl šedá).
   * Na fotce sady leží složený pod motýlkem a „špička" z ní vyřezaná
   * chytila kus přehybu ve stínu. Látku známe — tvar šablony a vzorek.
   */
  if (zpusob === 'fotka' && druh === 'kapesnicek' && cast >= 0 && kus.vzorek
    && /^#[0-9a-f]{6}$/i.test(kus.hex ?? '') && /^#[0-9a-f]{6}$/i.test(row.hex ?? '')
    && rozdilBarev(hexNaRgb(kus.hex), hexNaRgb(row.hex)) < 60) {
    const tvarV = px.prevzorkuj(px.vyrizniObdelnik(sablona, r), r.W, r.H);
    const kovV = kov ? px.prevzorkuj(px.vyrizniObdelnik(kov, r), r.W, r.H) : null;
    const vzorkem = vzorkemVeVyrezu(tvarV, kus, 1, naCm * (r.W / r.w));
    const hotovy = kovV ? px.slozeni([{ obraz: vzorkem }, { obraz: kovV }], r.W, r.H) : vzorkem;
    return ulozVykresleni(kod, cast, postavaId, kus, sablona, r, hotovy, '', 'vzorek', moznosti);
  }
  if (zpusob === 'fotka' && druh === 'kapesnicek') {
    /* Složený na kartičce (KKDS): skutečný tvar z fotky; kapsa šablony ho ořízne zespodu (vrstva saka je nad ním jen u kapsy) */
    const karta = cast < 0 ? kapesnicekNaKarte(tvarVyrezu, cele) : null;
    if (karta) return ulozVykresleni(kod, cast, postavaId, kus, sablona, r, karta.obraz, '', 'fotka', moznosti);
    let roh = kapesnicekZRohu(tvarVyrezu, cele, naCm * (r.W / r.w), rozmerProduktu(kod).sirkaCm || 23, cast < 0 && /\blem(em|y|u)?\b/i.test(nazevProduktu(kod)), cast >= 0);
    if (!roh && cast >= 0) {
      /* Kapesníček v sadě: z místa, kde ho na fotce sady našla AI */
      const vyrez = await vyrezZRamu(row, cast, podvrzene);
      if (vyrez) roh = kapesnicekZRohu(tvarVyrezu, [vyrez], naCm * (r.W / r.w), rozmerProduktu(kod).sirkaCm || 23, false, true);
    }
    if (roh) {
      const kovR = kov ? px.prevzorkuj(px.vyrizniObdelnik(kov, r), r.W, r.H) : null;
      return ulozVykresleni(kod, cast, postavaId, kus, sablona, r, kovR ? px.slozeni([{ obraz: roh.obraz }, { obraz: kovR }], r.W, r.H) : roh.obraz,
        roh.jistota < 0.5 ? 'Špička z fotky — kosočtverec na fotce nebyl zřetelný, zkontroluj.' : '', 'fotka', moznosti);
    }
  }
  /*
   * Kus, který se z fotky vystřihnout nedá (motýlek ležící na kšandách,
   * kapesníček složený pod motýlkem): tvar šablony a jeho vlastní látka
   * z místa, kde ho na fotce našlo rozpoznání. Tvar tak vždycky sedí
   * a vzor je ten pravý ve skutečném měřítku — místo přeskočení nebo
   * AI, která tvar „dotvářela" (Patrik, 5. 12.: „tvar neodpovídá").
   */
  const sablonouSLatkou = (): VykresleniVysledek | null => {
    const rozp = row.ai?.kusy.find(one => one.cast === cast);
    const nahrana = nahraneLatky().has(cast < 0 ? kod : `${kod}~${cast}`);
    /* Látka z místa, kde kus našlo rozpoznání; jednobarevný kus (krémový kapesníček pod motýlkem) stačí barvou */
    const jde = kus.vzorek ? (!sada || nahrana || (!!rozp && rozp.zdroj !== 'barva'))
      /* Jen barvou jen opravdu jednobarevný kus — kytičkový motýlek jednobarevný být nesmí (DST70BA03) */
      : (!!rozp && !!kus.hex && (rozp.vzor === 'jednobarevny' || /jednobarev/i.test(rozp.popis ?? '')));
    if (!jde) return null;
    const tvarV = px.prevzorkuj(px.vyrizniObdelnik(sablona, r), r.W, r.H);
    const kovV = kov ? px.prevzorkuj(px.vyrizniObdelnik(kov, r), r.W, r.H) : null;
    const vzorkem = vzorkemVeVyrezu(tvarV, kus, cast < 0 ? (row.meritko ?? 1) : 1, naCm * (r.W / r.w));
    const hotovy = kovV ? px.slozeni([{ obraz: vzorkem }, { obraz: kovV }], r.W, r.H) : vzorkem;
    return ulozVykresleni(kod, cast, postavaId, kus, sablona, r, hotovy, '', 'vzorek', moznosti);
  };
  /* „Lem" v názvu patří ke kapesníčku jen u samotného kapesníčku — „motýlek s béžovým lemem" (PMKV92) má lem na motýlku */
  if (zpusob === 'lem' || (zpusob === 'fotka' && druh === 'kapesnicek' && cast < 0 && /\blem(em|y|u)?\b/i.test(nazevProduktu(kod)))) {
    const lem = kapesnicekSLemem(tvarVyrezu, cele, naCm * (r.W / r.w), rozmerProduktu(kod).sirkaCm || 24);
    if (lem) {
      const kovL = kov ? px.prevzorkuj(px.vyrizniObdelnik(kov, r), r.W, r.H) : null;
      return ulozVykresleni(kod, cast, postavaId, kus, sablona, r, kovL ? px.slozeni([{ obraz: lem }, { obraz: kovL }], r.W, r.H) : lem, '', 'lem', moznosti);
    }
    if (moznosti.bezAi) return sablonouSLatkou() ?? { kod, cast, postava: postavaId, stav: 'preskoceno', potiz: '' };
  }
  if (zpusob === 'fotka' && druh === 'kapesnicek') {
    if (sada || moznosti.bezAi) {
      /* Kapesníček složený pod jiným kusem — tvar šablony, látka z fotky */
      const s2 = sablonouSLatkou();
      if (s2) return s2;
    }
    /* Vějíř nad motýlkem: špička z fotky se nepovedla — tvar šablony s látkou z fotky sady */
    if (zeSady) {
      const tvarV = px.prevzorkuj(px.vyrizniObdelnik(sablona, r), r.W, r.H);
      return ulozVykresleni(kod, cast, postavaId, kus, sablona, r, vzorkemVeVyrezu(tvarV, { ...kus, hex: zeSady.hex, vzorek: zeSady.vzorek, vzorekCm: zeSady.cm }, 1, naCm * (r.W / r.w)), '', 'vzorek', moznosti);
    }
    if (moznosti.bezAi) return { kod, cast, postava: postavaId, stav: 'preskoceno', potiz: '' };
    /* Fotka kosočtverec nebyla — kreslí AI (níž) */
  } else if (zpusob === 'fotka') {
    let primo = sada ? null : motylekZFotky(cele, tvarVyrezu);
    /*
     * Sada s kšandami (LXS120V89, LXS120V17 — Patrik, 7. 12.: „stále to
     * nedokáže vyříznout motýlka"): výřez z rámečku AI vezme i pásky nad
     * a pod motýlkem a kontrola barvy je u tmavých látek nepozná. Nejdřív
     * se proto zkusí fotka s vymazanými pásky (bezPasku) a rámeček až potom.
     */
    const sKsandami = sada && (row.typ === 'ksandy' || (row.casti ?? []).some(one => one.typ === 'ksandy'));
    let bezPaskuZkuseno = false;
    if (!primo && sKsandami) {
      bezPaskuZkuseno = true;
      const ocistene = cele.map(f => bezPasku(f)).filter((one): one is Obraz => !!one);
      const zBezPasku = ocistene.length ? motylekZFotky(ocistene, tvarVyrezu) : null;
      if (zBezPasku && drsnostObrysu(zBezPasku).drsnost <= 0.012) primo = zBezPasku;
    }
    /*
     * Motýlek ležící na kapesníčku jiné barvy (PMKV92, Patrik 10. 12.:
     * krémový lem kolem křídel z výřezu AI). Kapesníček se z fotky
     * přebarví na pozadí a motýlek se vyřízne přímo — bez AI a bez lemu.
     */
    if (!primo && sada && (row.casti ?? []).some(one => one.typ === 'kapesnicek') && /^#[0-9a-f]{6}$/i.test(kus.hex ?? '')) {
      const bezKap = cele.map(f => bezKapesnicku(f, kus.hex)).filter((one): one is Obraz => !!one);
      const zBezKap = bezKap.length ? motylekZFotky(bezKap, tvarVyrezu) : null;
      if (zBezKap && drsnostObrysu(zBezKap).drsnost <= 0.012) primo = zBezKap;
    }
    /*
     * Motýlek na kapesníčku ze stejné látky, nebo před vějířem kapesníčku
     * (PMKVB, PMKV12, DRM…, PMSKV… — Patrik, 18. 12.): barvou to nejde,
     * tvarem ano — spodek motýlku je zrcadlo jeho čisté horní hrany.
     */
    if (!primo && sada && (row.casti ?? []).some(one => one.typ === 'kapesnicek')) {
      const pomer = (() => {
        const m = new Uint8Array(tvarVyrezu.sirka * tvarVyrezu.vyska);
        for (let i = 0; i < m.length; i++) m[i] = tvarVyrezu.body[i * 4 + 3] > 128 ? 255 : 0;
        const t = px.okraje(m, tvarVyrezu.sirka, tvarVyrezu.vyska);
        return t.w ? t.h / t.w : 0;
      })();
      let rozdelene = cele.map(f => rozdelSadu(f, pomer)?.motylek).filter((one): one is Obraz => !!one);
      /* Nic nešlo: fotka v černé krabičce s pozadím natřeným barvou krabičky */
      if (!rozdelene.length) {
        rozdelene = cele.map(zKrabicky).filter((one): one is Obraz => !!one)
          .map(f => rozdelSadu(f, pomer)?.motylek).filter((one): one is Obraz => !!one);
      }
      const zRozdelene = rozdelene.length ? motylekZFotky(rozdelene, tvarVyrezu) : null;
      if (zRozdelene && drsnostObrysu(zRozdelene).drsnost <= 0.012) primo = zRozdelene;
    }
    if (!primo && (sada || row.ai)) {
      /* Motýlek ze sady: výřez z místa, kde ho na fotce našla AI (sám, bez kšand a kapesníčku kolem) */
      const vyrez = await vyrezZRamu(row, cast, podvrzene);
      /*
       * U kšand jdou pásky přes celý rámeček shora dolů (motýlek je celý
       * uvnitř) — takové sloupce se z výřezu vymažou jako u celé fotky.
       */
      const vyrezBezPasku = vyrez && sKsandami ? bezPasku(vyrez, vyrez.okraj) : null;
      if (vyrez) primo = motylekZFotky([vyrezBezPasku ?? vyrez], tvarVyrezu);
      /*
       * Motýlek ležící na kšandách (LXS120V89): výřez s sebou vezme kusy
       * pásků nad a pod uzlem. Je-li v něm znát barva jiného kusu sady,
       * nebere se — nakreslí se tvarem šablony s vlastní látkou.
       */
      if (primo && sada) {
        const cizi = [{ hex: row.hex, cast: -1 }, ...(row.casti ?? []).map((c, i) => ({ hex: c.hex, cast: i }))]
          .filter(one => one.cast !== cast && /^#[0-9a-f]{6}$/i.test(one.hex ?? '') && rozdilBarev(hexNaRgb(one.hex), hexNaRgb(kus.hex || '#808080')) > 60);
        let ciziBodu = 0; let bodu = 0;
        for (let i = 0; i < primo.body.length; i += 4) {
          if (primo.body[i + 3] < 200) continue;
          bodu += 1;
          const c: [number, number, number] = [primo.body[i], primo.body[i + 1], primo.body[i + 2]];
          if (cizi.some(one => rozdilBarev(c, hexNaRgb(one.hex)) < 40)) ciziBodu += 1;
        }
        if (bodu && ciziBodu / bodu > 0.04) primo = null;
      }
      /*
       * Motýlek přes pásky kšand (LXS120V89 — Patrik, 6. 12.: „proč se
       * neořeže z fotky?"). Z fotky zůstane jen pruh s motýlkem (bezPasku)
       * a vyřízne se jako samotný motýlek. Když by ve výřezu zůstalo
       * moc barvy jiného kusu, kontrola ho zahodí jako dřív.
       */
      if (!primo && sada && !bezPaskuZkuseno) {
        /*
         * Barvou se tu nekontroluje: tmavý úplet motýlku a bordó pásek
         * jsou ve stínech stejné a kontrola by zahodila i čistý motýlek.
         * Pásky jsou pryč podle tvaru a tvar motýlku hlídá motylekZFotky.
         */
        const ocistene = cele.map(f => bezPasku(f)).filter((one): one is Obraz => !!one);
        if (ocistene.length) primo = motylekZFotky(ocistene, tvarVyrezu);
      }
    }
    /*
     * Kostrbatý obrys (Patrik, 5. 12.: bílý motýlek s kytičkami na
     * kšandách PST120BA03 — bílá látka splývá s bílým pozadím, výřez má
     * zuby a díry). U sady je pak lepší tvar šablony s látkou z fotky,
     * u samotného motýlku se obrys uhladí.
     */
    if (primo) {
      const d = drsnostObrysu(primo);
      if (sada && d.drsnost > 0.012) primo = null;
      else if (d.drsnost > 0.012) primo = px.vyhladObrys(d.uhlazeny, 1.5);
    }
    if (primo) return ulozVykresleni(kod, cast, postavaId, kus, sablona, r, stinPodKusem(primo), '', 'fotka', moznosti);
    /*
     * Motýlek ležící na jiném kusu sady. Bez AI jen tvar šablony s látkou
     * z fotky — s AI se nejdřív zkusí vystřihnout (níž). Dřív se šablona
     * použila u sady vždycky, i s AI, a „Vykreslit znovu" tak nikdy nedalo
     * skutečný motýlek (Patrik, 6. 12.: LXS120V89 „motýlek vypadá úplně jinak").
     */
    if (moznosti.bezAi) {
      const s2 = sablonouSLatkou();
      if (s2) return s2;
      return { kod, cast, postava: postavaId, stav: 'preskoceno', potiz: '' };
    }
    /*
     * Fotka sama nejde (sada, krabička, motýlek přes kapesníček): AI ho
     * z fotky jen vystřihne na bílé pozadí — kopírovat je pro ni snazší
     * než kreslit na nové místo — a vyřízne se stejně jako z fotky.
     */
    const ostatni = sada ? [{ typ: row.typ as ZkVrstvaTyp, varianta: row.varianta, cast: -1 }, ...(row.casti ?? []).map((c, i) => ({ ...c, cast: i }))]
      .filter(one => one.cast !== cast).map(one => NAZVY_PRO_MODEL[druhKusu(one.typ, one.varianta)] ?? 'accessory') : [];
    const klicIso = klicProKresbu(cele);
    const platno = novyObraz(1024, 1024);
    for (let i = 0; i < platno.body.length; i += 4) {
      platno.body[i] = klicIso.rgb[0]; platno.body[i + 1] = klicIso.rgb[1]; platno.body[i + 2] = klicIso.rgb[2]; platno.body[i + 3] = 255;
    }
    const vse = novyObraz(1024, 1024);
    const iso = await kreslir(zadaniIzolace(ostatni, store.poznamka(kod), klicIso), platno, vse, cele.slice(0, 3));
    const zIso = motylekZFotky([iso], tvarVyrezu, klicIso);
    if (zIso) return ulozVykresleni(kod, cast, postavaId, kus, sablona, r, zIso, '', 'izolace', moznosti);
    /* AI vystřihnout nedokázala — u sady aspoň tvar šablony s látkou z fotky */
    if (sada) {
      const s3 = sablonouSLatkou();
      if (s3) return s3;
    }
    /* Ani to nevyšlo — AI ho nakreslí do tvaru šablony (níž) */
  } else if (moznosti.bezAi && zpusob !== 'lem') {
    return { kod, cast, postava: postavaId, stav: 'preskoceno', potiz: '' };
  }

  /*
   * Vstup: jednobarevné klíčovací pozadí a na něm šablona — tvar a
   * světlo, v barvě výrobku jen jako nápověda. Látku model kreslí z fotek.
   */
  const klic = klicProKresbu(fotky.filter(one => one.druh !== 'na_modelu').map(one => one.obraz));
  const bila = kulisa(postavaId, kus.typ === 'kapesnicek', p.sirka, p.vyska);
  if (!bila) throw new Error('Postava nemá základ.');
  const kovVyrezu = kov ? px.prevzorkuj(px.vyrizniObdelnik(kov, r), r.W, r.H) : null;
  const pozadi = novyObraz(r.W, r.H);
  for (let i = 0; i < pozadi.body.length; i += 4) {
    pozadi.body[i] = klic.rgb[0]; pozadi.body[i + 1] = klic.rgb[1]; pozadi.body[i + 2] = klic.rgb[2]; pozadi.body[i + 3] = 255;
  }
  const vstup = px.slozeni([{ obraz: pozadi }, { obraz: tvarVyrezu, hex: kus.hex || '#8a8a8a' }, ...(kovVyrezu ? [{ obraz: kovVyrezu }] : [])],
    r.W, r.H);
  /*
   * Maska: kde smí model kreslit — přesně tvar šablony a pár bodů kolem
   * na vyhlazený okraj. Patrik (30. 11.): kus s volným tvarem dopadl jako
   * obdélník s tmavými klíny — model pozadí kolem nedodržel. Tvar proto
   * nerozhoduje model: kravata, regata, kšandy a kapesníček mají tvar
   * šablony, motýlek tvar ze své fotky (motylekZFotky).
   */
  const rozsahCm = 0.2;
  const zaklad = new Uint8Array(p.sirka * p.vyska);
  for (let i = 0; i < zaklad.length; i++) zaklad[i] = maska0[i] || (kov && kov.body[i * 4 + 3] > 64) ? 255 : 0;
  const dovoleno = px.rozsir(zaklad, p.sirka, p.vyska, Math.max(2, Math.round(rozsahCm * naCm)));
  const dovolenoObraz = novyObraz(p.sirka, p.vyska);
  for (let i = 0; i < dovoleno.length; i++) dovolenoObraz.body[i * 4 + 3] = dovoleno[i];
  const dovolenoVyrez = px.prevzorkuj(px.vyrizniObdelnik(dovolenoObraz, r), r.W, r.H);
  const maska = novyObraz(r.W, r.H);
  for (let i = 0; i < maska.body.length; i += 4) maska.body[i + 3] = dovolenoVyrez.body[i + 3] > 8 ? 0 : 255;

  const rozpoznany = row.ai?.kusy.find(one => one.cast === cast && one.typ);
  const mer = cast < 0 ? meritkoKusu(kod, kus.typ, kus.varianta) : null;
  const sab = sablonaPro(kus.typ, kus.varianta);
  const rozmer = mer && sab ? { sirkaCm: sab.sirkaCm * mer.sx, vyskaCm: (sab.vyskaCm ?? 0) * mer.sy } : null;
  /*
   * Počet motivů napříč listem: změřený na vzorku z fotky má přednost
   * před odhadem AI, když se liší o víc než čtvrtinu (PKHVB28: AI
   * napočítala polovinu puntíků a vzor vyšel dvakrát větší).
   */
  const miraAi = rozpoznany?.mira;
  const jeList = druh === 'kravata' || druh === 'pletena' || druh === 'regata';
  const sirkaListu = miraAi?.cm && miraAi.cm > 0 ? miraAi.cm : (rozmer?.sirkaCm ?? sab?.sirkaCm ?? 0);
  const zVzorku = jeList ? motivuZVzorku(kus.vzorek, kus.vzorekCm, sirkaListu) : null;
  const mira = zVzorku && zVzorku >= 1.5 && zVzorku <= 30
    && (!miraAi?.motivu || Math.max(zVzorku / miraAi.motivu, miraAi.motivu / zVzorku) > 1.25)
    ? { ...(miraAi ?? { bodu: 0, zMereni: false, co: 'šířka kravaty' }), cm: sirkaListu, motivu: Math.round(zVzorku * 2) / 2 }
    : miraAi;
  const zadani = zadaniVykresleni(kus.typ, kus.varianta, sada, rozpoznany?.popis ?? '', fotky.map(one => one.druh), mira, rozmer,
    store.poznamka(kod), {
      klic, pevnyTvar: true, pxNaCm: naCm * (r.W / r.w),
      ostatniVSade: sada ? [{ typ: row.typ as ZkVrstvaTyp, varianta: row.varianta, cast: -1 }, ...(row.casti ?? []).map((c, i) => ({ ...c, cast: i }))]
        .filter(one => one.cast !== cast).map(one => NAZVY_PRO_MODEL[druhKusu(one.typ, one.varianta)] ?? 'accessory') : []
    }) + (moznosti.opravaVzoru && mira?.motivu
      ? ` CORRECTION: in the previous attempt the pattern motifs came out ${Math.round(moznosti.opravaVzoru * 10) / 10} times too ${moznosti.opravaVzoru > 1 ? 'LARGE' : 'SMALL'}.`
        + ` Draw them ${moznosti.opravaVzoru > 1 ? 'smaller' : 'larger'}: exactly ${mira.motivu} motif repeats across the blade width (${mira.cm} cm), each repeat about ${Math.round((mira.cm / mira.motivu) * 10) / 10} cm, as on the product photo.`
      : '')
    + (moznosti.oprava ? ` REVIEW OF THE PREVIOUS ATTEMPT — it did not match the product photos, fix exactly this: ${moznosti.oprava.slice(0, 600)}` : '');
  const W = r.W; const H = r.H;
  /*
   * Motýlek: skutečná fotka výrobku, vyříznutá a srovnaná na velikost
   * šablony — bez AI. Patrik (30. 11.): „musí to být spolehlivé, přesné…
   * nemůžeme každý produkt zkoušet několikrát generovat". Produktové
   * fotky motýlků jsou zepředu na bílém pozadí — přesně pohled, jaký je
   * na modelu; tvar, vzor i barvy jsou pak ty skutečné a nic to nestojí.
   * Jen když žádná fotka tak nevypadá (krabička, šikmo, sada), kreslí AI.
   */
  const vysledek = px.prevzorkuj(await kreslir(zadani, vstup, maska, fotky.map(one => one.obraz)), r.W, r.H);
  /* Kus z kresby: vyříznutý podle klíčovací barvy */
  const kusSAlfou = vyklicuj(vysledek, klic, dovolenoVyrez);
  let plochaSablony = 0; let nakresleno = 0;
  const vSablone = new Uint8Array(W * H);
  for (let i = 0; i < vSablone.length; i++) {
    const a = Math.max(tvarVyrezu.body[i * 4 + 3], kovVyrezu ? kovVyrezu.body[i * 4 + 3] : 0);
    if (a > 128) { vSablone[i] = 255; plochaSablony += 1; if (kusSAlfou.body[i * 4 + 3] > 128) nakresleno += 1; }
  }
  let potizTvaru = '';
  {
    /* Tvar přesně podle šablony (límec, pas, spony); barva z kresby, mezery doplněné od sousedů */
    if (nakresleno < plochaSablony * 0.85) {
      potizTvaru = `Model nevyplnil celý tvar (${Math.round((nakresleno / Math.max(1, plochaSablony)) * 100)} %).`;
    }
    for (let i = 0; i < vSablone.length; i++) if (!vSablone[i]) kusSAlfou.body[i * 4 + 3] = 0;
    /*
     * Uvnitř tvaru i jen nádech barvy pozadí (stín, který model namaloval
     * „za" uzlík) není látka — po odbarvení by z něj byla hnědá šmouha
     * (PMKV92, 30. 11.). Bere se jako díra a doplní se od sousední látky.
     */
    for (let i = 0; i < vSablone.length; i++) {
      if (!vSablone[i] || kusSAlfou.body[i * 4 + 3] === 0) continue;
      if (klic.prevaha(vysledek.body[i * 4], vysledek.body[i * 4 + 1], vysledek.body[i * 4 + 2]) > 6) kusSAlfou.body[i * 4 + 3] = 0;
    }
    doplnBarvu(kusSAlfou, vSablone);
    if (druh === 'ksandy') {
      const pasky = new Uint8Array(W * H);
      for (let i = 0; i < pasky.length; i++) pasky[i] = tvarVyrezu.body[i * 4 + 3] > 128 ? 255 : 0;
      const opraveno = opravPasky(kusSAlfou, pasky);
      if (opraveno > 0.35) potizTvaru = `Na páscích byla cizí látka (${Math.round(opraveno * 100)} % délky) — zkontroluj.`;
    }
    for (let i = 0; i < vSablone.length; i++) {
      if (!vSablone[i]) continue;
      kusSAlfou.body[i * 4 + 3] = Math.max(tvarVyrezu.body[i * 4 + 3], kovVyrezu ? kovVyrezu.body[i * 4 + 3] : 0);
    }
  }
  const k = zkontroluj(vstup, vysledek, kusSAlfou, paletaFotek(fotky.filter(one => one.druh !== 'na_modelu').map(one => one.obraz)), sada);
  /*
   * Velikost vzoru proti fotce (Patrik, 5. 12.: buldočci a proužky
   * neodpovídají, „může být až zavádějící"). Kolikrát se motiv vejde
   * napříč kravatou, spočítala AI z fotky; tady se změří perioda vzoru
   * na nakreslené kravatě. Když nesedí o víc než čtvrtinu, kreslí se
   * jednou znovu s konkrétní opravou, a když ani pak, jde ke kontrole.
   */
  let potizVzoru = '';
  if (druh === 'kravata' || druh === 'pletena' || druh === 'regata') {
    /*
     * Samostatné motivy (buldočci, puntíky, kytky) se počítají na cm² proti
     * vzorku z fotky — u řídkých motivů perioda změřit nejde (PKT23, 7. 12.).
     * Jinak perioda vzoru proti počtu motivů napříč listem.
     */
    const pxNaCmKresby = naCm * (r.W / r.w);
    const vzorekObr = vzorekZDat(kus.vzorek);
    let pomer = vzorekObr && kus.vzorekCm && kus.vzorekCm > 0
      ? (pomerVelikostiMotivu(kusSAlfou, tvarVyrezu, pxNaCmKresby, vzorekObr, kus.vzorekCm) ?? 0) : 0;
    if (!pomer && mira?.motivu && mira.cm > 0) {
      const ocekavano = (mira.cm * pxNaCmKresby) / mira.motivu;
      const zmereno = periodaVzoru(kusSAlfou, tvarVyrezu) ?? periodaNaListu(kusSAlfou, tvarVyrezu);
      pomer = zmereno ? zmereno / ocekavano : 0;
    }
    if (pomer && (pomer > 1.28 || pomer < 0.78)) {
      if (!moznosti.opravaVzoru) return vykresliKus(kod, cast, postavaId, { ...moznosti, nahradit: true, opravaVzoru: pomer });
      /*
       * Ani podruhé AI velikost netrefila: kreslí se látkou z fotky ve
       * změřeném měřítku (zdarma, velikost sedí) — špatná velikost vzoru
       * je u kravaty horší než méně „fotografický" vzhled.
       */
      if (vzorekObr && !moznosti.zpusob) {
        try {
          const z = await vykresliKusNaPostave(kod, cast, postavaId, { fotky: moznosti.fotky, nahradit: true, zpusob: 'vzorek', bezPrenosu: true, bezSamostatneho: true });
          /* Způsob se zapamatuje (v okně je vidět a dá se vrátit) — příště se za AI zbytečně neplatí */
          if (z.stav === 'hotovo') { store.ulozZpusob(kod, cast, 'vzorek'); return z; }
        } catch { /* zůstane kresba od AI s upozorněním */ }
      }
      potizVzoru = `Vzor vyšel ${pomer > 1 ? 'větší' : 'menší'} než na fotce (${String(Math.round(pomer * 10) / 10).replace('.', ',')}×) — zkontroluj, případně dopiš velikost motivu do poznámky.`;
    }
  }
  const potiz = [k.potiz, potizTvaru, potizVzoru].filter(Boolean).join(' ');
  return ulozVykresleni(kod, cast, postavaId, kus, sablona, r, kusSAlfou, potiz, obrazky.model().id, moznosti);
}

/**
 * Jak se kus kreslí: co určil člověk, jinak podle druhu výrobku.
 * Motýlek z fotky, kšandy vzorkem, jednobarevný kapesníček s lemem
 * podle změřených barev; ostatní AI.
 */
export function zpusobKresleni(kod: string, cast: number, druh: string, maVzorek: boolean): store.ZkZpusob {
  if (druh === 'regata') prevedRegaty();
  return store.zpusob(kod, cast) || zpusobAutomaticky(kod, cast, druh, maVzorek);
}

/*
 * Jednou po aktualizaci (20. 12.): u regat se zapomene uložený způsob
 * „vzorek" — ukládal se i sám (oprava velikosti vzoru po AI) a bránil by
 * novému kreslení celé regaty z fotky. Kdo chce vzorek, vybere ho znovu.
 */
let regatyPrevedeny = false;
function prevedRegaty(): void {
  if (regatyPrevedeny) return;
  regatyPrevedeny = true;
  try {
    if (getSetting('zk_regaty_z_fotky') === '1') return;
    for (const row of store.produktyRows()) {
      const kusy: [number, { typ?: string; varianta?: string }][] = [[-1, row], ...(row.casti ?? []).map((c, i) => [i, c] as [number, ZkCast])];
      for (const [cast, kus] of kusy) {
        if (kus.typ !== 'kravata' || kus.varianta !== 'regata') continue;
        if (store.zpusob(row.kod, cast) === 'vzorek') store.ulozZpusob(row.kod, cast, '');
      }
    }
    setSetting('zk_regaty_z_fotky', '1');
  } catch (e: any) {
    console.warn('[kabina] převod regat na kreslení z fotky selhal', e?.message ?? e);
  }
}

export function zpusobAutomaticky(kod: string, cast: number, druh: string, maVzorek: boolean): store.ZkZpusob {
  if (druh === 'motylek') return 'fotka';
  /* Kšandy vždy bez AI: vzorek z fotky, nebo úplet v barvě výrobku; spony a kůže nakreslené */
  if (druh === 'ksandy') return 'vzorek';
  void maVzorek;
  /*
   * Kapesníček (3. 12.): špička z fotky kosočtverce ve skutečné velikosti
   * — lem, vzor i potisk přesně jako na fotce. Kde fotka kosočtverec není,
   * kreslí se lemem (podle názvu) nebo AI.
   */
  if (druh === 'kapesnicek') return 'fotka';
  /* Regata (20. 12.): celá z fotky, kde je samotná; jinak látkou z fotky do šablony — bez AI */
  if (druh === 'regata') return 'fotka';
  return 'ai';
}

/** Shoda dvou pruhů látky podle hrubého histogramu barev (0–1). */
function podobnePruhy(a: Obraz, b: Obraz): number {
  const hist = (o: Obraz) => {
    const h = new Map<number, number>(); const n = o.sirka * o.vyska;
    for (let i = 0; i < o.body.length; i += 4) { const k = ((o.body[i] >> 5) << 6) | ((o.body[i + 1] >> 5) << 3) | (o.body[i + 2] >> 5); h.set(k, (h.get(k) ?? 0) + 1 / n); }
    return h;
  };
  const ha = hist(a); const hb = hist(b);
  let s = 0;
  for (const [k, v] of ha) s += Math.min(v, hb.get(k) ?? 0);
  return s;
}

/**
 * Výřez kusu z fotky podle rámečku z rozpoznání AI, s bílým okrajem
 * (ořez podle okraje fotky by kus „uřízl"). Null, když rámeček není.
 */
async function vyrezZRamu(row: store.ZkProduktRow, cast: number, podvrzene?: Obraz[]): Promise<(Obraz & { okraj: number }) | null> {
  const k = row.ai?.kusy.find(one => one.cast === cast && Array.isArray(one.ram) && one.ram.length === 4 && one.foto !== undefined);
  if (!k || k.foto === undefined || !k.ram) return null;
  const url = row.ai?.fotky?.[k.foto]?.url;
  const f = podvrzene ? podvrzene[k.foto] : url ? await stahniFotku(url) : null;
  if (!f) return null;
  const [rx, ry, rw, rh] = k.ram;
  const x0 = Math.max(0, Math.floor((rx - rw * 0.04) * f.sirka)); const y0 = Math.max(0, Math.floor((ry - rh * 0.04) * f.vyska));
  const x1 = Math.min(f.sirka, Math.ceil((rx + rw * 1.04) * f.sirka)); const y1 = Math.min(f.vyska, Math.ceil((ry + rh * 1.04) * f.vyska));
  if (x1 - x0 < 40 || y1 - y0 < 30) return null;
  const okraj = Math.round(Math.max(x1 - x0, y1 - y0) * 0.08);
  const out = novyObraz(x1 - x0 + 2 * okraj, y1 - y0 + 2 * okraj);
  out.body.fill(255);
  for (let y = y0; y < y1; y++) out.body.set(f.body.subarray((y * f.sirka + x0) * 4, (y * f.sirka + x1) * 4), ((y - y0 + okraj) * out.sirka + okraj) * 4);
  return Object.assign(out, { okraj });
}

/**
 * Kolikrát se motiv vejde přes `cm` látky podle vzorku z fotky (dlaždice
 * se změřenými centimetry). Patrik (7. 12.: PKHVB28 „vzor je správný, ale
 * moc velký"): počet motivů napříč kravatou odhadovala jen AI z fotky
 * a kontrola po nakreslení s ním srovnávala — když AI napočítala puntíků
 * málo, prošel i dvakrát větší vzor. Vzorek je z fotky a jeho měřítko je
 * změřené, takže perioda na něm je spolehlivější. Null, když se vzor
 * neopakuje nebo vzorek není.
 */
export function motivuZVzorku(vzorek: string | undefined, vzorekCm: number | undefined, cm: number): number | null {
  if (!vzorek || !(vzorekCm && vzorekCm > 0) || !(cm > 0)) return null;
  const shoda = /^data:image\/png;base64,(.+)$/.exec(vzorek);
  if (!shoda) return null;
  let o: Obraz;
  try { o = nacti(Buffer.from(shoda[1], 'base64')); } catch { return null; }
  if (o.sirka < 24 || o.vyska < 24) return null;
  const p = periodaDlazdice(o);
  if (!p) return null;
  const cmPeriody = p * vzorekCm;
  return cm / cmPeriody;
}

/**
 * Rozteč motivu na dlaždici bez švu (podíl šířky dlaždice, 0–1): kruhová
 * autokorelace jasu ve 2D — dlaždice navazuje na všech stranách, takže
 * se počítá „dokola". Vrchol nejblíž středu (mimo samotný střed) je
 * sousední motiv, i když vzor jde šikmo (puntíky v kosočtverci, kde po
 * řádcích nic opakovat nejde). Jemná struktura tkaniny se napřed rozmaže.
 */
export function periodaDlazdice(o: Obraz, dokola = true): number | null {
  const N = 64;
  const m = px.prevzorkuj(o, N, N);
  const jas = new Float64Array(N * N);
  for (let i = 0; i < N * N; i++) jas[i] = 0.3 * m.body[i * 4] + 0.59 * m.body[i * 4 + 1] + 0.11 * m.body[i * 4 + 2];
  /* Rozmazat 3 × 3 (dokola) — vazba látky by přebila motiv */
  const r = new Float64Array(N * N);
  for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
    let s = 0;
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) s += jas[((y + dy + N) % N) * N + ((x + dx + N) % N)];
    r[y * N + x] = s / 9;
  }
  let prumer = 0;
  for (let i = 0; i < r.length; i++) prumer += r[i];
  prumer /= r.length;
  let rozptyl = 0;
  for (let i = 0; i < r.length; i++) { r[i] -= prumer; rozptyl += r[i] * r[i]; }
  if (Math.sqrt(rozptyl / r.length) < 3) return null;
  const H = N >> 1;
  const kor = (dx: number, dy: number) => {
    let c = 0;
    if (dokola) {
      for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) c += r[y * N + x] * r[((y + dy + N) % N) * N + ((x + dx + N) % N)];
      return c / rozptyl;
    }
    /* Výřez, ne dlaždice: jen překryv, normovaný na jeho velikost */
    let n0 = 0; let n1 = 0;
    for (let y = Math.max(0, -dy); y < Math.min(N, N - dy); y++) for (let x = Math.max(0, -dx); x < Math.min(N, N - dx); x++) {
      const a = r[y * N + x]; const b2 = r[(y + dy) * N + x + dx];
      c += a * b2; n0 += a * a; n1 += b2 * b2;
    }
    return n0 && n1 ? c / Math.sqrt(n0 * n1) : 0;
  };
  const K = new Float64Array(N * N);
  for (let dy = -H; dy < H; dy++) for (let dx = -H; dx < H; dx++) K[(dy + H) * N + dx + H] = kor(dx, dy);
  /* Nejbližší výrazný vrchol: místní maximum nad 0,3, dál než 3 body od středu */
  let nej = 0;
  let nejD = Infinity;
  for (let dy = -H + 1; dy < H - 1; dy++) for (let dx = -H + 1; dx < H - 1; dx++) {
    const d = Math.hypot(dx, dy);
    if (d < 3.5) continue;
    const v = K[(dy + H) * N + dx + H];
    if (v < 0.3) continue;
    let vrchol = true;
    for (let ey = -1; ey <= 1 && vrchol; ey++) for (let ex = -1; ex <= 1; ex++) {
      if ((ex || ey) && K[(dy + ey + H) * N + dx + ex + H] > v) { vrchol = false; break; }
    }
    if (vrchol && d < nejD) { nejD = d; nej = v; }
  }
  if (!nej || !Number.isFinite(nejD)) return null;
  return nejD / N;
}

/**
 * Kolik samostatných motivů (puntík, buldoček, kytka) připadá na cm²
 * látky. Patrik (7. 12.: PKT23 „už to kolik jich je na obrázku na šířku
 * kravaty a kolik jich je na modelu"): u řídkých motivů perioda nejde
 * změřit — na listu kravaty se vejdou dva buldočci a autokorelace nic
 * nenajde, takže kontrola dvakrát větší vzor pustila. Motivy na podkladu
 * jde ale spočítat: body výrazně jiné než podklad, spojené do skvrn.
 * Null, když látka samostatné motivy nemá (jednobarevná, hustý vzor).
 */
export function hustotaMotivu(o: Obraz, maska: Obraz | null, bodyNaCm: number): { naCm2: number; motivu: number } | null {
  const { sirka: W, vyska: H, body } = o;
  const uvnitr = (i: number) => body[i * 4 + 3] > 200 && (!maska || maska.body[i * 4 + 3] > 200);
  /* Podklad: medián barvy uvnitř */
  const rr: number[] = []; const gg: number[] = []; const bb: number[] = [];
  for (let i = 0; i < W * H; i += 3) if (uvnitr(i)) { rr.push(body[i * 4]); gg.push(body[i * 4 + 1]); bb.push(body[i * 4 + 2]); }
  if (rr.length < 200) return null;
  const med = (a: number[]) => { a.sort((x, y) => x - y); return a[a.length >> 1]; };
  const podklad = [med(rr), med(gg), med(bb)];
  const vzdal = (i: number) => Math.hypot(body[i * 4] - podklad[0], body[i * 4 + 1] - podklad[1], body[i * 4 + 2] - podklad[2]);
  const d: number[] = [];
  for (let i = 0; i < W * H; i += 3) if (uvnitr(i)) d.push(vzdal(i));
  d.sort((x, y) => x - y);
  /* Mez: kus nad typickým šumem podkladu (stín, vazba látky) */
  const mez = Math.max(45, d[Math.floor(d.length * 0.6)] * 3);
  const popredi = new Uint8Array(W * H);
  let plocha = 0; let pop = 0;
  for (let i = 0; i < W * H; i++) {
    if (!uvnitr(i)) continue;
    plocha += 1;
    if (vzdal(i) > mez) { popredi[i] = 1; pop += 1; }
  }
  if (!plocha || pop / plocha < 0.015 || pop / plocha > 0.45) return null;
  /* Skvrny; drobné (šum) se nepočítají, velké na kraji výřezu jako půlka */
  const minBodu = Math.max(3, Math.round(0.04 * bodyNaCm * bodyNaCm));
  const vid = new Uint8Array(W * H);
  let motivu = 0;
  for (let start = 0; start < W * H; start++) {
    if (!popredi[start] || vid[start]) continue;
    let n = 0; const fronta = [start]; vid[start] = 1;
    while (fronta.length) {
      const i = fronta.pop()!; n += 1;
      const x = i % W; const y = (i - x) / W;
      /* Spojení i přes mezeru jednoho bodu — motiv bývá skvrnitý */
      for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) {
        const xx = x + dx; const yy = y + dy;
        if (xx < 0 || yy < 0 || xx >= W || yy >= H) continue;
        const j = yy * W + xx;
        if (popredi[j] && !vid[j]) { vid[j] = 1; fronta.push(j); }
      }
    }
    if (n >= minBodu) motivu += 1;
  }
  if (motivu < 2) return null;
  return { naCm2: motivu / (plocha / (bodyNaCm * bodyNaCm)), motivu };
}

/**
 * Kolikrát je motiv na kresbě větší než na vzorku z fotky (podle hustoty
 * motivů: dvakrát větší motiv = čtyřikrát méně motivů na cm²). Null,
 * když se to spočítat nedá.
 */
export function pomerVelikostiMotivu(kresba: Obraz, tvar: Obraz, bodyNaCmKresby: number, vzorek: Obraz, vzorekCm: number): number | null {
  const v = hustotaMotivu(vzorek, null, vzorek.sirka / vzorekCm);
  if (!v || v.motivu < 4) return null;
  const k = hustotaMotivu(kresba, tvar, bodyNaCmKresby);
  if (!k) return null;
  return Math.sqrt(v.naCm2 / k.naCm2);
}

/**
 * Rozteč motivu na nakreslené kravatě (v bodech) ve 2D — pro šikmé vzory
 * (puntíky v kosočtverci), kde vodorovná perioda nevyjde. Čtverec uvnitř
 * listu ve dvou třetinách délky.
 */
export function periodaNaListu(o: Obraz, tvar: Obraz): number | null {
  const { sirka: W, vyska: H } = tvar;
  let top = H; let bot = -1;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (tvar.body[(y * W + x) * 4 + 3] > 200) { if (y < top) top = y; bot = y; break; }
  if (bot < 0) return null;
  const y = Math.round(top + (bot - top) * 0.68);
  let x0 = -1; let x1 = -1;
  for (let x = 0; x < W; x++) if (tvar.body[(y * W + x) * 4 + 3] > 200 && o.body[(y * W + x) * 4 + 3] > 200) { if (x0 < 0) x0 = x; x1 = x; }
  if (x0 < 0) return null;
  const s = Math.round((x1 - x0) * 0.8);
  if (s < 32) return null;
  const ctverec = px.vyrizniObdelnik(o, { x: Math.round((x0 + x1) / 2 - s / 2), y: Math.round(y - s / 2), w: s, h: s });
  const p = periodaDlazdice(ctverec, false);
  return p ? p * s : null;
}

/**
 * Vodorovná perioda vzoru na listu kravaty (v bodech): autokorelace jasu
 * po řádcích ve spodní části (list, ne uzel), bez okrajů. Null, když se
 * vzor neopakuje (jednobarevná, jeden pruh).
 */
export function periodaVzoru(o: Obraz, tvar: Obraz): number | null {
  const { sirka: W, vyska: H } = tvar;
  let top = H; let bot = -1;
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (tvar.body[(y * W + x) * 4 + 3] > 200) { if (y < top) top = y; bot = y; break; }
  if (bot < 0) return null;
  const radky: Float64Array[] = [];
  for (let y = Math.round(top + (bot - top) * 0.5); y < top + (bot - top) * 0.88; y += 2) {
    let x0 = -1; let x1 = -1;
    for (let x = 0; x < W; x++) if (tvar.body[(y * W + x) * 4 + 3] > 200 && o.body[(y * W + x) * 4 + 3] > 200) { if (x0 < 0) x0 = x; x1 = x; }
    if (x0 < 0) continue;
    const od = Math.round(x0 + (x1 - x0) * 0.12); const doX = Math.round(x1 - (x1 - x0) * 0.12);
    if (doX - od < 24) continue;
    const r = new Float64Array(doX - od);
    let suma = 0;
    for (let x = od; x < doX; x++) { const i = (y * W + x) * 4; r[x - od] = 0.299 * o.body[i] + 0.587 * o.body[i + 1] + 0.114 * o.body[i + 2]; suma += r[x - od]; }
    const prumer = suma / r.length;
    let rozptyl = 0;
    for (let j = 0; j < r.length; j++) { r[j] -= prumer; rozptyl += r[j] * r[j]; }
    /* Řádek bez vzoru (jednobarevná látka) se nepočítá */
    if (Math.sqrt(rozptyl / r.length) < 4) continue;
    radky.push(r);
  }
  if (radky.length < 5) return null;
  const maxLag = Math.floor(Math.min(...radky.map(r => r.length)) * 0.6);
  const kor: number[] = [];
  for (let lag = 0; lag <= maxLag; lag++) {
    let c = 0; let n0 = 0; let n1 = 0;
    for (const r of radky) for (let j = 0; j + lag < r.length; j++) { c += r[j] * r[j + lag]; n0 += r[j] * r[j]; n1 += r[j + lag] * r[j + lag]; }
    kor.push(n0 && n1 ? c / Math.sqrt(n0 * n1) : 0);
  }
  /* První výrazný vrchol za prvním poklesem */
  let lag = 2;
  while (lag < maxLag && kor[lag] > kor[lag + 1]) lag++;
  let nej = -1; let nejK = 0.2;
  for (; lag < maxLag; lag++) {
    if (kor[lag] > nejK && kor[lag] >= kor[lag - 1] && kor[lag] >= kor[lag + 1]) { nej = lag; break; }
  }
  return nej > 0 ? nej : null;
}

const SIRKA_KSAND: Record<string, number> = { uzke: 2.5, siroke: 3.5, extra: 4 };

/** Fotky výrobku: podvržené (zkoušky), nebo z mezipaměti na disku / CDN. */
async function fotkyVyrobku(row: store.ZkProduktRow, podvrzene?: Obraz[]): Promise<Obraz[]> {
  if (podvrzene) return podvrzene;
  const zk = fotkyNaZkousku?.(row.kod);
  if (zk) return zk;
  return (await Promise.all(fotkyProduktu(row.kod, 6).map(url => stahniFotku(url)))).filter((one): one is Obraz => !!one);
}

/** Látka kšand znovu z fotek výrobku (mezipaměť na disku); projde-li kontrolou, uloží se k výrobku. */
async function latkaKsandZnovu(
  row: store.ZkProduktRow, cast: number, kus: { varianta: string; hex: string },
  ocek: [number, number, number] | null, podvrzene?: Obraz[]
): Promise<{ obraz: Obraz; vzorek: string; cm: number; hex: string } | null> {
  try {
    if (nahraneLatky().has(cast < 0 ? row.kod : `${row.kod}~${cast}`)) return null;
    const fotky = podvrzene ?? fotkyNaZkousku?.(row.kod)
      ?? (await Promise.all(fotkyProduktu(row.kod, 6).map(url => stahniFotku(url)))).filter((one): one is Obraz => !!one);
    if (!fotky.length) return null;
    const l = najdiLatku(fotky, 'ksandy', kus.varianta, nazevProduktu(row.kod), row.casti?.length ? { jenKus: 'pasek' } : {});
    if (!l || l.cm <= 0 || !kontrolaVzorkuPasku(l.obraz, ocek).ok) return null;
    const vzorek = `data:image/png;base64,${uloz(l.obraz).toString('base64')}`;
    const hex = row.rucne ? kus.hex : (l.jistota >= 0.25 ? l.hex : kus.hex);
    const ted = store.produktyRows().find(one => one.kod === row.kod);
    if (ted) {
      if (cast < 0) store.zapisProdukt({ ...ted, vzorek, vzorekCm: l.cm, hex });
      else store.zapisProdukt({ ...ted, casti: (ted.casti ?? []).map((c, i) => (i === cast ? { ...c, vzorek, vzorekCm: l.cm, hex } : c)) });
    }
    return { obraz: l.obraz, vzorek, cm: l.cm, hex };
  } catch {
    return null;
  }
}

/** Barva úpletu: barva z fotky, když sedí k názvu výrobku; jinak z názvu. */
function barvaPaskuPro(hex: string, zNazvu: [number, number, number] | null): [number, number, number] {
  const m = /^#?([0-9a-f]{6})$/i.exec(String(hex ?? ''));
  const zFotky: [number, number, number] | null = m ? [0, 2, 4].map(i => parseInt(m[1].slice(i, i + 2), 16)) as [number, number, number] : null;
  if (zFotky && (!zNazvu || rozdilBarev(zFotky, zNazvu) < 150)) return zFotky;
  return zNazvu ?? zFotky ?? [80, 80, 80];
}

/** Kožená poutka kšand ze štítku „Pravá … kůže" v exportu e-shopu, jinak z názvu (popis ne — „střed z eko kůže" je na zádech). */
export function kuzeKsand(kod: string): Kuze {
  try {
    const row = getDb().prepare('SELECT raw_xml FROM ptrans_products WHERE code = ?').get(kod) as { raw_xml?: string } | undefined;
    return kuzeZProduktu(String(row?.raw_xml ?? ''), nazevProduktu(kod));
  } catch {
    return kuzeZTextu(nazevProduktu(kod));
  }
}

/** Uloží hotový kus (výřez ve velikosti pro AI) jako vykreslení, s náhledem a přenosem na další postavy. */
function ulozVykresleni(
  kod: string, cast: number, postavaId: string,
  kus: { typ: ZkVrstvaTyp; varianta: string },
  sablona: Obraz,
  r: { x: number; y: number; w: number; h: number; W: number; H: number },
  kusSAlfou: Obraz, potiz: string, model: string,
  moznosti: { nahradit?: boolean; bezPrenosu?: boolean }
): VykresleniVysledek {
  const bila = kulisa(postavaId, kus.typ === 'kapesnicek', store.postava(postavaId)!.sirka, store.postava(postavaId)!.vyska);

  const soubor = store.cestaVykresleni(postavaId, kod, cast);
  const nahled = store.cestaVykresleni(postavaId, kod, cast, true);
  /* Hromadný běh: nepovedené nové nepřepíše dobré staré */
  const stare = store.vykresleni(kod).find(one => one.cast === cast && one.postava === postavaId);
  if (potiz && !moznosti.nahradit && stare && stare.soubor && fs.existsSync(stare.soubor)
    && (stare.stav === 'hotovo' || stare.stav === 'schvaleno') && stare.varianta === kus.varianta) {
    return { kod, cast, postava: postavaId, stav: 'nesedi', potiz: `${potiz} Zůstává předchozí vykreslení.` };
  }

  /* Vrstva ve dvojnásobném rozlišení */
  const W2 = r.w * MERITKO; const H2 = r.h * MERITKO;
  const obraz = px.prevzorkuj(kusSAlfou, W2, H2);
  fs.writeFileSync(soubor, uloz(obraz));
  /* Šablona, podle které se kreslilo — kresba se pak umí přizpůsobit nové šabloně i jiné postavě */
  ulozTvarSablony(soubor, sablona, r);
  /* Náhled do okna — uloží se vždy, i u nepovedeného: člověk musí vidět, co je špatně */
  const maly = px.slozeni([...(bila ? [{ obraz: px.vyrizniObdelnik(bila, r) }] : []), { obraz: px.prevzorkuj(obraz, r.w, r.h) }], r.w, r.h);
  const zm = Math.min(1, 320 / Math.max(r.w, r.h));
  fs.writeFileSync(nahled, uloz(px.prevzorkuj(maly, Math.max(1, Math.round(r.w * zm)), Math.max(1, Math.round(r.h * zm)))));

  zapomenPoSablone(kod, cast, postavaId);
  store.zapisVykresleni({
    kod, cast, postava: postavaId, typ: kus.typ, varianta: kus.varianta, soubor, nahled,
    x: r.x, y: r.y, w: r.w, h: r.h, stav: potiz ? 'nesedi' : 'hotovo', potiz,
    model, kdy: new Date().toISOString()
  });
  /* Ostatní postavy stejného věku dostanou kresbu přetvarovanou bez AI */
  if (!moznosti.bezPrenosu) prenesNaDalsi(kod, cast, postavaId);
  return { kod, cast, postava: postavaId, stav: potiz ? 'nesedi' : 'hotovo', potiz };
}

/**
 * Jak moc je obrys výřezu zubatý: podíl bodů, které změní uzavření
 * a otevření masky (poloměr ~2 % šířky). Čisté výřezy motýlků z fotky
 * mají pod 0,8 %; zuby a díry bílé látky na bílém pozadí jsou výš.
 */
export function drsnostObrysu(o: Obraz): { drsnost: number; uhlazeny: Obraz } {
  const { sirka: w, vyska: h } = o;
  const m = new Uint8Array(w * h);
  let plocha = 0;
  for (let i = 0; i < m.length; i++) if (o.body[i * 4 + 3] > 128) { m[i] = 255; plocha += 1; }
  const ram = px.okraje(m, w, h);
  if (!plocha || !ram.w) return { drsnost: 0, uhlazeny: o };
  const r = Math.max(2, Math.round(ram.w / 50));
  const uzavrena = px.zuz(px.rozsir(m, w, h, r), w, h, r);
  const otevrena = px.rozsir(px.zuz(uzavrena, w, h, r), w, h, r);
  let jinak = 0;
  for (let i = 0; i < m.length; i++) if ((m[i] > 0) !== (otevrena[i] > 0)) jinak += 1;
  /* Uhlazený: jen ubrat výběžky a drobky; díry se nedoplňují (byla by v nich barva pozadí) */
  const out: Obraz = { sirka: w, vyska: h, body: Uint8Array.from(o.body) };
  for (let i = 0; i < m.length; i++) if (!otevrena[i]) out.body[i * 4 + 3] = 0;
  return { drsnost: jinak / plocha, uhlazeny: out };
}

/** Kolik centimetrů kolem šablony smí model kreslit — dost na jiný tvar, málo na cizí věci. */

/**
 * Pásky kšand mají po celé délce stejnou látku. Kde se kus pásku barvou
 * výrazně liší od zbytku (model do něj přenesl motýlek, který na fotce
 * sady leží přes kšandy), nahradí se řádkem z nejbližšího dobrého místa —
 * bod po bodu podle polohy napříč páskem. Vrací podíl opravených řádků.
 *
 * Patrik (30. 11.): „ještě sety se zadrhávají" (DST70BA03).
 */
export function opravPasky(o: Obraz, pasky: Uint8Array): number {
  const { sirka: w, vyska: h } = o;
  const radky: { y: number; s: [number, number]; c: [number, number, number] }[][] = [[], []];
  for (let y = 0; y < h; y++) {
    const u = useky(pasky, w, y).filter(one => one[1] - one[0] >= 2);
    if (u.length !== 2) continue;
    u.forEach((s2, k) => {
      let r = 0; let g = 0; let b = 0; let n = 0;
      for (let x = s2[0]; x <= s2[1]; x++) { const i = (y * w + x) * 4; r += o.body[i]; g += o.body[i + 1]; b += o.body[i + 2]; n += 1; }
      radky[k].push({ y, s: s2, c: [r / n, g / n, b / n] });
    });
  }
  let oprav = 0; let celkem = 0;
  for (const strana of radky) {
    if (strana.length < 10) continue;
    celkem += strana.length;
    const med = [0, 1, 2].map(ch => { const v = strana.map(one => one.c[ch]).sort((a, b) => a - b); return v[Math.floor(v.length / 2)]; });
    const dal = strana.map(one => Math.abs(one.c[0] - med[0]) + Math.abs(one.c[1] - med[1]) + Math.abs(one.c[2] - med[2]));
    const mad = [...dal].sort((a, b) => a - b)[Math.floor(dal.length / 2)];
    const mez = Math.max(60, mad * 4);
    const dobry = dal.map(d => d <= mez);
    if (dobry.filter(Boolean).length < strana.length * 0.5) continue;
    /*
     * Vadné úseky se nahradí stejně dlouhým kusem pásku nad nebo pod nimi
     * — ne pořád tím jedním řádkem, to by z látky udělalo rozmazané pruhy.
     */
    const zdroj = Uint8Array.from(o.body);
    let idx = 0;
    while (idx < strana.length) {
      if (dobry[idx]) { idx += 1; continue; }
      let konec = idx;
      while (konec + 1 < strana.length && !dobry[konec + 1]) konec += 1;
      const delka = konec - idx + 1;
      const celyDobry = (od: number) => od >= 0 && od + delka <= strana.length && dobry.slice(od, od + delka).every(Boolean);
      const posun = celyDobry(idx - delka) ? -delka : celyDobry(konec + 1) ? delka : 0;
      for (let q = idx; q <= konec; q++) {
        let j = q + posun;
        if (!posun) {
          j = -1;
          for (let d = 1; d < strana.length && j < 0; d++) {
            if (q - d >= 0 && dobry[q - d]) j = q - d;
            else if (q + d < strana.length && dobry[q + d]) j = q + d;
          }
          if (j < 0) continue;
        }
        const one = strana[q]; const vzor = strana[j];
        const sirka = one.s[1] - one.s[0]; const sirkaV = vzor.s[1] - vzor.s[0];
        for (let x = one.s[0]; x <= one.s[1]; x++) {
          const t = sirka ? (x - one.s[0]) / sirka : 0;
          const xv = Math.round(vzor.s[0] + t * sirkaV);
          const ci = (one.y * w + x) * 4; const zi = (vzor.y * w + xv) * 4;
          o.body[ci] = zdroj[zi]; o.body[ci + 1] = zdroj[zi + 1]; o.body[ci + 2] = zdroj[zi + 2];
        }
        oprav += 1;
      }
      idx = konec + 1;
    }
  }
  return celkem ? oprav / celkem : 0;
}

/**
 * Několik pokusů o vyříznutí výrobku z fotky; vybere se ten, který projde
 * kontrolou tvaru. Patrik (30. 11.): „u tohoto se nevyužilo vůbec, že je
 * to motýlek" — bílý motýlek s kvítky na bílém pozadí (PMVZBA03): běžné
 * vyříznutí podle přechodů barvy přeteklo bílou látkou do pozadí. Pozadí
 * produktových fotek je ale skoro dokonale jednobarevné, takže se zkusí
 * i zaplavení od okraje podle vzdálenosti od barvy pozadí s malou mezí.
 */
/**
 * Stín, který AI kreslí pod vystřižený kus (Patrik, 7. 12.: PMKVBM bílý
 * motýlek s tmavou šedou svatozáří, LXS120V89 hranatý tmavý rámeček).
 * Je šedý — barvu klíče nemá, takže ho mez klíče nechá. Pozná se tvarem:
 * plynulý přechod od kraje dovnitř, bez vzoru, a u světlého kusu tmavší
 * než látka. Od kraje se proto ubírá, dokud jas plyne po malých krocích
 * (hrana látky je skok), nejvýš do hloubky 7 % šířky kusu. Barevné body
 * (tmavě modrý lem) zůstanou.
 */
export function bezStinu(f: Obraz, maska: Uint8Array, kresba = false): Uint8Array {
  const { sirka: w, vyska: h, body } = f;
  const o = px.okraje(maska, w, h);
  if (!o.w || !o.h) return maska;
  /* Kresba od AI na klíči: stín bývá široký měkký přechod (až pětina šířky) */
  const D = Math.max(4, Math.round(o.w * (kresba ? 0.12 : 0.07)));
  const jas = new Float32Array(w * h);
  for (let i = 0; i < w * h; i++) jas[i] = 0.3 * body[i * 4] + 0.59 * body[i * 4 + 1] + 0.11 * body[i * 4 + 2];
  const sytost = (i: number) => Math.max(body[i * 4], body[i * 4 + 1], body[i * 4 + 2]) - Math.min(body[i * 4], body[i * 4 + 1], body[i * 4 + 2]);
  /* Zrnitost okolí 3 × 3: úplet a vzor ji mají, stín ne */
  const zrnitost = (i: number) => {
    const x = i % w; const y = (i - x) / w;
    let s = 0; let s2 = 0; let n = 0;
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
      const xx = x + dx; const yy = y + dy;
      /* Jen body kusu — skok do (vymazaného) pozadí není zrnitost látky */
      if (xx < 0 || yy < 0 || xx >= w || yy >= h || !maska[yy * w + xx]) continue;
      const v = jas[yy * w + xx]; s += v; s2 += v * v; n += 1;
    }
    return n ? Math.sqrt(Math.max(0, s2 / n - (s / n) ** 2)) : 0;
  };
  const vnitrek = px.zuz(maska, w, h, Math.max(4, Math.round(o.w * 0.07)));
  const vzorky: number[] = [];
  for (let i = 0; i < vnitrek.length; i += 7) if (vnitrek[i]) vzorky.push(jas[i]);
  if (vzorky.length < 30) return maska;
  vzorky.sort((a, b) => a - b);
  const med = vzorky[vzorky.length >> 1];
  const tmavy = med < 110;
  /* U světlého kusu jen výrazně tmavší body — stínovaný záhyb bílé látky (kolem 170–210) zůstane */
  /*
   * Jen výrazně tmavší body než látka — i na kresbě od AI. Mez 85 % jasu
   * (13. 12.) brala u matného bílého motýlku (PMSK56M) i jeho vlastní
   * stínované okraje, výřez pak neprošel kontrolou tvaru a kreslila AI
   * bez modrých pruhů. Stín od AI na klíči je tmavá zelená a ten pozná
   * už zaplavení klíčem (poměr převahy k jasu).
   */
  const mez = Math.min(med - 22, med * 0.65);
  const stin = (i: number) => sytost(i) < 35 && zrnitost(i) < 7 && (tmavy || jas[i] < mez);
  const out = Uint8Array.from(maska);
  const hloubka = new Int32Array(w * h).fill(-1);
  const fronta: number[] = [];
  /* Začíná se u bodů kusu, které sousedí s pozadím */
  for (let i = 0; i < w * h; i++) {
    if (!maska[i]) continue;
    const x = i % w;
    const uKraje = (x > 0 && !maska[i - 1]) || (x < w - 1 && !maska[i + 1]) || (i >= w && !maska[i - w]) || (i < (h - 1) * w && !maska[i + w]);
    if (uKraje && stin(i)) { hloubka[i] = 0; out[i] = 0; fronta.push(i); }
  }
  for (let q = 0; q < fronta.length; q++) {
    const i = fronta[q];
    if (hloubka[i] >= D) continue;
    const x = i % w;
    for (const j of [x > 0 ? i - 1 : -1, x < w - 1 ? i + 1 : -1, i - w, i + w]) {
      if (j < 0 || j >= w * h || !out[j] || hloubka[j] >= 0) continue;
      if (Math.abs(jas[j] - jas[i]) > 14 || !stin(j)) continue;
      hloubka[j] = hloubka[i] + 1; out[j] = 0; fronta.push(j);
    }
  }
  return out;
}

function masekMotylku(f: Obraz, klic?: Klic): Uint8Array[] {
  const out: Uint8Array[] = [];
  const dokonci = (m: Uint8Array) => {
    let v = px.jenVelke(m, f.sirka, f.vyska, 0.99);
    v = px.vyplnDiry(v, f.sirka, f.vyska, f.sirka * f.vyska);
    out.push(v);
    /*
     * Bílá látka na bílém pozadí: zaplavení od okraje ukousne kus křídla
     * (PMVZBA03, 30. 11. — motýlek s „okousanými" kraji). Zálivy užší
     * než dvacetina šířky se zavřou; pas motýlku je mnohem širší, zůstane.
     */
    const o = px.okraje(v, f.sirka, f.vyska);
    const r = Math.round(o.w * 0.05);
    if (r >= 3) out.push(px.vyplnDiry(px.zavriDiry(v, f.sirka, f.vyska, r), f.sirka, f.vyska, f.sirka * f.vyska));
    /*
     * Tenké výběžky (konce pásků kšand nad motýlkem na fotce sady —
     * PST120BA03, 2. 12.) pryč: otevření (zúžit a zase rozšířit) o 3 %
     * šířky, a jen největší kus.
     */
    const ro = Math.round(o.w * 0.03);
    if (ro >= 2) out.push(px.jenVelke(px.rozsir(px.zuz(v, f.sirka, f.vyska, ro), f.sirka, f.vyska, ro), f.sirka, f.vyska, 0.99));
  };
  if (klic) {
    /*
     * Kresba na klíčovací barvě (izolace od AI): pozadí je, co od okraje
     * souvisle „převažuje" barvou klíče — i ve stínu a v přechodu. Bílá
     * látka klíč nemá, takže zůstane celá.
     */
    const { sirka: w, vyska: h, body } = f;
    const pozadi = new Uint8Array(w * h);
    const fronta = new Int32Array(w * h);
    let hlava = 0; let konec = 0;
    const pridej = (i: number) => {
      /*
       * Mez 10, dřív 30 (Patrik, 7. 12.: bílý motýlek PMKVBM s šedozelenou
       * svatozáří). AI kreslí pod kus měkký stín — tmavší, šedavá zelená
       * s malou převahou klíče. S mezí 30 zůstal u kusu a po odbarvení
       * lemu zešedl. Látku klíč nemá (klíč se volí co nejdál od barev
       * výrobku), takže se mezí 10 neokouše.
       */
      if (pozadi[i]) return;
      const r = body[i * 4]; const g = body[i * 4 + 1]; const b = body[i * 4 + 2];
      const p = klic.prevaha(r, g, b);
      /*
       * Taky tmavý stín na klíči (13. 12.: bílé motýlky PMSK56M, PMKJ01,
       * PMVZBA03 s černošedou svatozáří): skoro černá zelená má převahu
       * jen pár bodů, ale v poměru k jasu je to pořád klíč.
       */
      if (p <= 10 && !(p > 2 && p / Math.max(1, r, g, b) > 0.3)) return;
      pozadi[i] = 1; fronta[konec++] = i;
    };
    for (let x = 0; x < w; x++) { pridej(x); pridej((h - 1) * w + x); }
    for (let y = 0; y < h; y++) { pridej(y * w); pridej(y * w + w - 1); }
    while (hlava < konec) {
      const i = fronta[hlava++]; const x = i % w;
      if (x > 0) pridej(i - 1);
      if (x < w - 1) pridej(i + 1);
      if (i >= w) pridej(i - w);
      if (i < (h - 1) * w) pridej(i + w);
    }
    const m = new Uint8Array(w * h);
    for (let i = 0; i < m.length; i++) m[i] = pozadi[i] ? 0 : 255;
    dokonci(bezStinu(f, m, true));
    /*
     * Kresba na klíči má jen masky podle klíče. Masky podle „barvy
     * pozadí" braly i stín, který AI pod kus nakreslila — a protože tvarem
     * víc připomínaly šablonu, vyhrály (černošedá svatozář, 13. 12.).
     */
    return out;
  }
  dokonci(maskaVyrobku(f, px.pozadiOdKraje(f)));
  const bg = px.barvyKraje(f).barvy[0];
  if (!bg) return out;
  for (const mez of [24, 12, 6]) {
    const { sirka: w, vyska: h, body } = f;
    const pozadi = new Uint8Array(w * h);
    const fronta = new Int32Array(w * h);
    let hlava = 0; let konec = 0;
    const blizko = (i: number) => Math.abs(body[i * 4] - bg[0]) + Math.abs(body[i * 4 + 1] - bg[1]) + Math.abs(body[i * 4 + 2] - bg[2]) <= mez;
    const pridej = (i: number) => { if (!pozadi[i] && blizko(i)) { pozadi[i] = 1; fronta[konec++] = i; } };
    for (let x = 0; x < w; x++) { pridej(x); pridej((h - 1) * w + x); }
    for (let y = 0; y < h; y++) { pridej(y * w); pridej(y * w + w - 1); }
    while (hlava < konec) {
      const i = fronta[hlava++]; const x = i % w;
      if (x > 0) pridej(i - 1);
      if (x < w - 1) pridej(i + 1);
      if (i >= w) pridej(i - w);
      if (i < (h - 1) * w) pridej(i + w);
    }
    const m = new Uint8Array(w * h);
    for (let i = 0; i < m.length; i++) m[i] = pozadi[i] ? 0 : 255;
    dokonci(px.zavriDiry(m, w, h, 2));
  }
  return out;
}

/**
 * Motýlek vyříznutý z produktové fotky a posazený do šablony.
 *
 * Fotka se bere, jen když vypadá jako motýlek zepředu na čistém pozadí:
 * jeden souvislý kus (okraje fotky se smí dotknout jen bokem), poměr stran blízko
 * šablony (0,65–1,5×) a plní 40–95 % svého obdélníku. Okraj se o bod
 * zúží (lem bílého pozadí by svítil) a změkčí. Šířka podle šablony (tedy
 * rozměru z e-shopu), výška nejvýš o čtvrtinu větší, střed na uzlíku.
 */
/**
 * Bílé pozadí, které zůstalo na okraji výřezu (Patrik, 6. 12.: „stále
 * jsou kousky bílého pozadí vidět" — PIOMJ46L, křídla uříznutá na kraji
 * fotky). Z okraje se odlupují vrstvy skoro bílých bodů, které jsou
 * výrazně světlejší než látka; bílý motýlek se tak neokouše (jeho látka
 * je stejně světlá jako pozadí a podmínkou neprojde).
 */
export function odbilOkraj(kus: Obraz): number {
  const { sirka: w, vyska: h, body } = kus;
  const jas = (i: number) => 0.3 * body[i] + 0.59 * body[i + 1] + 0.11 * body[i + 2];
  const vzorky: number[] = [];
  for (let p = 0; p < w * h; p += 5) if (body[p * 4 + 3] > 200) vzorky.push(jas(p * 4));
  if (vzorky.length < 50) return 0;
  vzorky.sort((a, b) => a - b);
  const med = vzorky[vzorky.length >> 1];
  const hloubka = Math.max(3, Math.round(w / 60));
  let celkem = 0;
  for (let kolo = 0; kolo < hloubka; kolo++) {
    const pryc: number[] = [];
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const p = y * w + x;
      if (body[p * 4 + 3] === 0) continue;
      const okraj = x === 0 || y === 0 || x === w - 1 || y === h - 1
        || body[(p - 1) * 4 + 3] === 0 || body[(p + 1) * 4 + 3] === 0 || body[(p - w) * 4 + 3] === 0 || body[(p + w) * 4 + 3] === 0;
      if (!okraj) continue;
      const i = p * 4;
      const mn = Math.min(body[i], body[i + 1], body[i + 2]);
      const mx = Math.max(body[i], body[i + 1], body[i + 2]);
      if (jas(i) > med + 26 && mn > 195 && mx - mn < 40) pryc.push(p);
    }
    if (!pryc.length) break;
    for (const p of pryc) body[p * 4 + 3] = 0;
    celkem += pryc.length;
  }
  return celkem;
}

/**
 * Fotka sady jen s pruhem, ve kterém leží motýlek. Pásky kšand jdou přes
 * celou fotku shora dolů a motýlek leží přes ně; nad ním a pod ním se
 * pásky přebarví na pozadí (barvou se odlišit nedají — tmavý úplet
 * motýlku a bordó pásek jsou ve stínech stejné). Za křídly je pásek
 * schovaný, uzlík leží mezi pásky — co zbude, je motýlek sám.
 */
export function bezPasku(f: Obraz, ramOkraj?: number): Obraz | null {
  const { sirka: w, vyska: h } = f;
  const pozadi = px.pozadiOdKraje(f, 26);
  const delky = new Int32Array(w);
  for (let x = 0; x < w; x++) {
    let ted = 0; let nej = 0;
    for (let y = 0; y < h; y++) { if (!pozadi[y * w + x]) { ted += 1; nej = Math.max(nej, ted); } else ted = 0; }
    delky[x] = nej;
  }
  /*
   * Výřez z rámečku (ramOkraj = bílý okraj kolem něj): motýlek je celý
   * uvnitř, pásek jde od horní hrany fotky po dolní. Pásek je sloupec,
   * který se dotkne obou hran; ostatní sloupce se nepočítají.
   */
  if (ramOkraj !== undefined) {
    const yH = Math.min(h - 1, ramOkraj + 2); const yD = Math.max(0, h - ramOkraj - 3);
    for (let x = 0; x < w; x++) delky[x] = !pozadi[yH * w + x] && !pozadi[yD * w + x] ? h : 0;
  }
  /* Sloupce pásku i s okrajem (vyhlazená hrana pásku má přerušený sloupec) */
  const jePasek = new Uint8Array(w);
  const k = Math.max(2, Math.round(w * 0.012));
  let pasku = 0;
  for (let x = 0; x < w; x++) {
    if (delky[x] <= h * 0.55) continue;
    pasku += 1;
    for (let d = -k; d <= k; d++) if (x + d >= 0 && x + d < w) jePasek[x + d] = 1;
  }
  /* Pásky jsou dva úzké pruhy; přes půl šířky to pásky nejsou (motýlek uříznutý rámečkem) */
  if (!pasku || pasku > w * 0.5) return null;
  const pasek = (x: number) => jePasek[x] === 1;
  const sirkaRadku = (y: number) => { let n = 0; for (let x = 0; x < w; x++) if (!pozadi[y * w + x] && !pasek(x)) n += 1; return n; };
  const sirky = new Int32Array(h);
  let nej = 0; let radek = -1;
  for (let y = 0; y < h; y++) { sirky[y] = sirkaRadku(y); if (sirky[y] > nej) { nej = sirky[y]; radek = y; } }
  if (radek < 0 || nej < w * 0.15) return null;
  let y0 = radek; let y1 = radek;
  while (y0 > 0 && sirky[y0 - 1] > nej * 0.3) y0 -= 1;
  while (y1 < h - 1 && sirky[y1 + 1] > nej * 0.3) y1 += 1;
  const okraj = Math.round(h * 0.01);
  y0 = Math.max(0, y0 - okraj); y1 = Math.min(h - 1, y1 + okraj);
  /* Barva pozadí: průměr bodů pozadí */
  const c = [0, 0, 0]; let n = 0;
  for (let i = 0; i < pozadi.length; i += 3) if (pozadi[i]) { c[0] += f.body[i * 4]; c[1] += f.body[i * 4 + 1]; c[2] += f.body[i * 4 + 2]; n += 1; }
  if (!n) return null;
  /*
   * Ve sloupcích pásku platí výška motýlku podle sousedních sloupců bez
   * pásku (horní a dolní hrana křídla) — kus pásku nad a pod křídlem
   * uvnitř pruhu taky pryč, jinak by křídla vyšla hranatá.
   */
  const horni = new Int32Array(w).fill(-1);
  const dolni = new Int32Array(w).fill(-1);
  for (let x = 0; x < w; x++) {
    if (pasek(x)) continue;
    for (let y = y0; y <= y1; y++) if (!pozadi[y * w + x]) { if (horni[x] < 0) horni[x] = y; dolni[x] = y; }
  }
  const meze = (x: number): [number, number] | null => {
    let l = x - 1; while (l >= 0 && (pasek(l) || horni[l] < 0)) l -= 1;
    let r = x + 1; while (r < w && (pasek(r) || horni[r] < 0)) r += 1;
    if (l < 0 && r >= w) return null;
    if (l < 0) return [horni[r], dolni[r]];
    if (r >= w) return [horni[l], dolni[l]];
    const t = (x - l) / (r - l);
    return [Math.round(horni[l] + (horni[r] - horni[l]) * t), Math.round(dolni[l] + (dolni[r] - dolni[l]) * t)];
  };
  const out = novyObraz(w, h);
  out.body.set(f.body);
  const smaz = (x: number, y: number) => {
    const i = (y * w + x) * 4;
    out.body[i] = c[0] / n; out.body[i + 1] = c[1] / n; out.body[i + 2] = c[2] / n; out.body[i + 3] = 255;
  };
  for (let x = 0; x < w; x++) {
    const mz = pasek(x) ? meze(x) : null;
    for (let y = 0; y < h; y++) {
      if (y < y0 || y > y1) { smaz(x, y); continue; }
      if (pasek(x) && (!mz || y < mz[0] || y > mz[1])) smaz(x, y);
    }
  }
  return out;
}

export function motylekZFotky(fotky: Obraz[], sablona: Obraz, klic?: Klic): Obraz | null {
  const { sirka: W, vyska: H } = sablona;
  const ms = new Uint8Array(W * H);
  for (let i = 0; i < ms.length; i++) ms[i] = sablona.body[i * 4 + 3] > 128 ? 255 : 0;
  const t = px.okraje(ms, W, H);
  if (!t.w || !t.h) return null;
  let nej: { f: Obraz; m: Uint8Array; o: px.Okraje; skore: number } | null = null;
  for (const f of fotky) for (const m of masekMotylku(f, klic)) {
    if (f.sirka < 120 || f.vyska < 80) continue;
    const o = px.okraje(m, f.sirka, f.vyska);
    if (!o.w || !o.h) continue;
    /*
     * Okraj fotky se smí dotknout jen špička křídla (fotka motýlku bývá
     * oříznutá na šířku — PIOMJ46L). Kus, který leží na okraji nahoře
     * nebo dole, nebo zabírá celou fotku, motýlek zepředu není.
     */
    if (o.y <= 1 || o.y + o.h >= f.vyska - 1 || (o.x <= 1 && o.x + o.w >= f.sirka - 1 && o.h > f.vyska * 0.8)) continue;
    let plocha = 0;
    for (let i = 0; i < m.length; i++) if (m[i]) plocha += 1;
    const plni = plocha / (o.w * o.h);
    const pomer = (o.w / o.h) / (t.w / t.h);
    if (plni < 0.4 || plni > 0.95 || pomer < 0.65 || pomer > 1.5) continue;
    /*
     * Tvar musí motýlek připomínat: po srovnání na obdélník šablony se
     * aspoň ze 60 % kryje se šablonou. Bílý motýlek na bílém pozadí, který
     * se vyřízne jen napůl, nebo motýlek s kapesníčkem přes sebe neprojdou.
     */
    let spolu = 0; let obe = 0;
    for (let y = 0; y < t.h; y += 2) for (let x = 0; x < t.w; x += 2) {
      const vS = ms[(t.y + y) * W + t.x + x] > 0;
      const fx = o.x + Math.floor((x / t.w) * o.w); const fy = o.y + Math.floor((y / t.h) * o.h);
      const vF = m[fy * f.sirka + fx] > 0;
      if (vS && vF) spolu += 1;
      if (vS || vF) obe += 1;
    }
    if (!obe || spolu / obe < 0.6) continue;
    /* Souměrnost: motýlek je zleva i zprava stejný; uříznuté křídlo (fotka oříznutá u okraje) neprojde */
    let zrcSpolu = 0; let zrcObe = 0;
    for (let y = o.y; y < o.y + o.h; y += 2) for (let x = o.x; x < o.x + o.w; x += 2) {
      const a = m[y * f.sirka + x] > 0; const b = m[y * f.sirka + (o.x + o.w - 1 - (x - o.x))] > 0;
      if (a && b) zrcSpolu += 1;
      if (a || b) zrcObe += 1;
    }
    if (!zrcObe || zrcSpolu / zrcObe < 0.8) continue;
    /*
     * Motýlek má uprostřed užší uzlík. Když je pod ním na fotce kapesníček
     * (PMKV92, DRM…, Patrik 3. 12.), střed je vyšší než křídla — vyřízl by
     * se i kapesníček. Takovou fotku nebrat.
     */
    const sloupec = (x: number) => { let a = -1; let b = -1; for (let y = o.y; y < o.y + o.h; y++) if (m[y * f.sirka + x]) { if (a < 0) a = y; b = y; } return { a, b }; };
    const cx = o.x + (o.w >> 1);
    const st = [cx - 2, cx, cx + 2].map(sloupec).filter(v => v.a >= 0);
    const kr = [0.18, 0.25, 0.75, 0.82].map(q => sloupec(o.x + Math.round(o.w * q))).filter(v => v.a >= 0);
    if (st.length && kr.length) {
      /* Uzlík: shora i zdola je střed níž/výš než křídla — motýlek je nahoře i dole stejný */
      const dipNahore = Math.min(...st.map(v => v.a)) - Math.min(...kr.map(v => v.a));
      const dipDole = Math.max(...kr.map(v => v.b)) - Math.max(...st.map(v => v.b));
      void dipNahore;
      /*
       * Pod uzlíkem musí být vidět zářez — u kapesníčku pod motýlkem je
       * spodek rovný. Změřeno na katalogu: motýlky 0,29–0,46 výšky,
       * s kapesníčkem pod sebou 0,05–0,06.
       */
      if (dipDole < o.h * 0.15) continue;
    }
    /* Shora dolů souměrný taky — kapesníček pod motýlkem souměrnost rozbije (DRM…, PMKJ01) */
    let svSpolu = 0; let svObe = 0;
    for (let y = o.y; y < o.y + o.h; y += 2) for (let x = o.x; x < o.x + o.w; x += 2) {
      const a = m[y * f.sirka + x] > 0; const b = m[(o.y + o.h - 1 - (y - o.y)) * f.sirka + x] > 0;
      if (a && b) svSpolu += 1;
      if (a || b) svObe += 1;
    }
    if (!svObe || svSpolu / svObe < 0.7) continue;
    const skore = Math.abs(Math.log(pomer)) + Math.abs(plni - 0.75) * 0.3 + (1 - spolu / obe) + (1 - zrcSpolu / zrcObe) * 2;
    if (!nej || skore < nej.skore) nej = { f, m, o, skore };
  }
  if (!nej) return null;
  const { f, o } = nej;
  /* Okraj o kousek víc pryč — směs látky s bílým pozadím dělala světlou linku (Patrik, 3. 12.) */
  /* Okraj fotky: krajní sloupce bývají světlé (JPEG, rámeček) — u uříznutých křídel dělaly svislou bílou linku */
  const bezRamu = Uint8Array.from(nej.m);
  const ram = 3;
  for (let y = 0; y < f.vyska; y++) for (let x = 0; x < f.sirka; x++) {
    if (x < ram || y < ram || x >= f.sirka - ram || y >= f.vyska - ram) bezRamu[y * f.sirka + x] = 0;
  }
  const m = px.zuz(bezRamu, f.sirka, f.vyska, Math.max(2, Math.round(o.w / 180)));
  const kus = novyObraz(o.w, o.h);
  for (let y = 0; y < o.h; y++) for (let x = 0; x < o.w; x++) {
    const zi = ((o.y + y) * f.sirka + o.x + x) * 4; const ci = (y * o.w + x) * 4;
    kus.body[ci] = f.body[zi]; kus.body[ci + 1] = f.body[zi + 1]; kus.body[ci + 2] = f.body[zi + 2];
    kus.body[ci + 3] = m[(o.y + y) * f.sirka + o.x + x];
    /* Klíč prosvítající do lemu se srazí (jako ve vyklicuj), ať okraj nezelená */
    const p = klic ? klic.prevaha(kus.body[ci], kus.body[ci + 1], kus.body[ci + 2]) : 0;
    /* Bod s nádechem klíče (zbytek stínu na kraji) jen napůl průhledně — po odbarvení by šedl */
    if (klic && p > 4) kus.body[ci + 3] = Math.round(kus.body[ci + 3] * Math.max(0, 1 - (p - 4) / 16));
    if (klic && p > 0) {
      if (klic.nazev === 'green') kus.body[ci + 1] = Math.max(kus.body[ci], kus.body[ci + 2]);
      else if (klic.nazev === 'blue') kus.body[ci + 2] = Math.max(kus.body[ci], kus.body[ci + 1]);
      else { kus.body[ci] = Math.max(0, kus.body[ci] - p); kus.body[ci + 2] = Math.max(0, kus.body[ci + 2] - p); }
    }
  }
  odbilOkraj(kus);
  /* Pod průhledný lem barva látky, ne bílé pozadí fotky — jinak by okraj po zmenšení světlal */
  let platna = new Uint8Array(o.w * o.h);
  for (let i = 0; i < platna.length; i++) platna[i] = kus.body[i * 4 + 3] > 0 ? 1 : 0;
  for (let kolo = 0; kolo < 3; kolo++) {
    const dalsi = Uint8Array.from(platna);
    for (let y = 0; y < o.h; y++) for (let x = 0; x < o.w; x++) {
      const p = y * o.w + x;
      if (platna[p]) continue;
      let n = 0; let r = 0; let g = 0; let b = 0;
      for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
        const xx = x + dx; const yy = y + dy;
        if (xx < 0 || yy < 0 || xx >= o.w || yy >= o.h || !platna[yy * o.w + xx]) continue;
        const j = (yy * o.w + xx) * 4;
        n += 1; r += kus.body[j]; g += kus.body[j + 1]; b += kus.body[j + 2];
      }
      if (n) { kus.body[p * 4] = r / n; kus.body[p * 4 + 1] = g / n; kus.body[p * 4 + 2] = b / n; dalsi[p] = 1; }
    }
    platna = dalsi;
  }
  let hladky = px.vyhladObrys(kus, 1.2);
  const s = Math.min(t.w / o.w, (t.h * 1.25) / o.h);
  const dw = Math.max(1, Math.round(o.w * s)); const dh = Math.max(1, Math.round(o.h * s));
  /* Zmenšuje se po polovinách s průměrem — rovnou z 700 na 200 bodů by se vzor rozzubatěl */
  while (hladky.sirka > dw * 2 && hladky.vyska > dh * 2) hladky = px.zmensi(hladky, 2);
  const mensi = px.prevzorkuj(hladky, dw, dh);
  const out = px.vlozObdelnik(novyObraz(W, H), mensi, {
    x: Math.round(t.x + t.w / 2 - dw / 2), y: Math.round(t.y + t.h / 2 - dh / 2), w: dw, h: dh
  });
  /*
   * Konce křídel: fotky motýlků bývají oříznuté okrajem, takže křídlo
   * končí rovnou svislou hranou s ostrými rohy (a v rohu zůstával kousek
   * pozadí). Vnější pětina křídel se proto ořízne tvarem šablony
   * (zaoblené rohy, mírně prohnutý konec), trochu rozšířeným, ať se
   * skutečný tvar nezmenší.
   */
  /* Jen když křídlo opravdu sahá k okraji fotky — celé křídlo (PMKV92) se tvarem šablony neořezává, vyšlo by hranaté */
  const uriznute = o.x <= ram + 2 || o.x + o.w >= f.sirka - ram - 2;
  const rozsirena = px.rozsir(ms, W, H, Math.max(1, Math.round(t.w * 0.025)));
  if (uriznute) for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const rel = Math.abs(x + 0.5 - (t.x + t.w / 2)) / (t.w / 2);
    if (rel < 0.6) continue;
    const i = y * W + x;
    if (!rozsirena[i]) out.body[i * 4 + 3] = 0;
  }
  return out;
}

/**
 * Měkký stín pod kusem vyříznutým z fotky (motýlek). Bez něj motýlek na
 * košili „visel ve vzduchu" jako nálepka — skutečný motýlek vrhá na
 * límec a košili jemný stín dolů. Zapéká se do vrstvy, kabina ho tak
 * ukáže stejně na každém pozadí.
 */
export function stinPodKusem(o: Obraz, sila = 0.3): Obraz {
  const { sirka: w, vyska: h } = o;
  const m = new Uint8Array(w * h);
  for (let i = 0; i < m.length; i++) m[i] = o.body[i * 4 + 3];
  const ok = px.okraje(Uint8Array.from(m, v => (v > 128 ? 255 : 0)), w, h);
  if (!ok.w || !ok.h) return o;
  const r = Math.max(2, Math.round(ok.w * 0.022));
  const dy = Math.max(1, Math.round(ok.h * 0.05));
  /* Rozmazání: třikrát průměr v okně (blíží se Gaussovi), napřed řádky, pak sloupce */
  let a = Float32Array.from(m, v => v / 255);
  const tmp = new Float32Array(w * h);
  for (let kolo = 0; kolo < 3; kolo++) {
    for (let y = 0; y < h; y++) {
      let sum = 0;
      for (let x = -r; x <= r; x++) sum += a[y * w + Math.max(0, Math.min(w - 1, x))];
      for (let x = 0; x < w; x++) {
        tmp[y * w + x] = sum / (2 * r + 1);
        sum += a[y * w + Math.min(w - 1, x + r + 1)] - a[y * w + Math.max(0, x - r)];
      }
    }
    for (let x = 0; x < w; x++) {
      let sum = 0;
      for (let y = -r; y <= r; y++) sum += tmp[Math.max(0, Math.min(h - 1, y)) * w + x];
      for (let y = 0; y < h; y++) {
        a[y * w + x] = sum / (2 * r + 1);
        sum += tmp[Math.min(h - 1, y + r + 1) * w + x] - tmp[Math.max(0, y - r) * w + x];
      }
    }
  }
  const out = novyObraz(w, h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = y * w + x;
    const ka = o.body[i * 4 + 3] / 255;
    const st = (y - dy >= 0 ? a[(y - dy) * w + x] : 0) * sila;
    const oa = ka + st * (1 - ka);
    if (oa <= 0) continue;
    /* Stín je skoro černý s nádechem látky — na bílé košili šedý, ne modrý */
    out.body[i * 4] = Math.round((o.body[i * 4] * ka + 20 * st * (1 - ka)) / oa);
    out.body[i * 4 + 1] = Math.round((o.body[i * 4 + 1] * ka + 20 * st * (1 - ka)) / oa);
    out.body[i * 4 + 2] = Math.round((o.body[i * 4 + 2] * ka + 24 * st * (1 - ka)) / oa);
    out.body[i * 4 + 3] = Math.round(oa * 255);
  }
  return out;
}

/** Obraz převrácený shora dolů (motýlek před vějířem kapesníčku se řeší jako motýlek na kapesníčku). */
function prevratSvisle(o: Obraz): Obraz {
  const out = novyObraz(o.sirka, o.vyska);
  const radek = o.sirka * 4;
  for (let y = 0; y < o.vyska; y++) out.body.set(o.body.subarray(y * radek, (y + 1) * radek), (o.vyska - 1 - y) * radek);
  return out;
}

/**
 * Sada „motýlek + kapesníček" na jedné fotce, kde se kusy barvou oddělit
 * nedají — kapesníček je ze stejné látky (PMKVB, PMKV12, DRM…), nebo je
 * motýlek před kapesníčkem složeným do vějíře (PMSKV…).
 *
 * Patrik (18. 12.): „výsledek je pak stále nepřesný" — motýlek se z takové
 * fotky nevyřízl a kreslila ho AI („izolace"), která látku překreslila do
 * rozmazaného dojmu. V simulaci nad katalogem šlo 59 z 80 sad motýlků
 * na AI. Motýlek je ale souměrný shora dolů: na fotce je vidět jeho čistá
 * horní hrana proti pozadí (s uzlíkem), spodní splývá s kapesníčkem.
 * Spodek se proto doplní zrcadlem horní hrany kolem středu motýlku
 * (výška podle poměru stran šablony) a z fotky se vezmou body uvnitř —
 * motýlek leží navrchu, takže jsou to jeho body, ne kapesníčku. Vějíř
 * nad motýlkem je totéž, jen převrácené.
 *
 * Vrací fotku, kde je mimo motýlek pozadí (vyřízne ji pak motylekZFotky
 * se všemi kontrolami tvaru), a masku kapesníčku (zbytek výrobku).
 */
export function rozdelSadu(f: Obraz, pomer: number): { motylek: Obraz; kapesnicek: Uint8Array; strana: 'nahore' | 'dole'; sirkaMotylku: number; pozadi: [number, number, number] } | null {
  if (f.sirka < 120 || f.vyska < 80 || !(pomer > 0.2 && pomer < 1.2)) return null;
  const pozadi = px.pozadiOdKraje(f);
  const vyrobek = px.jenVelke(maskaVyrobku(f, pozadi), f.sirka, f.vyska, 0.99);
  /*
   * Vějíř kapesníčku stojí v bílém plastovém držáku a motýlek je před ním
   * (PMSKV…): držák je součástí „výrobku" a zalije zářez pod uzlíkem.
   * Druhá maska je bez skoro bílých, nebarevných bodů (u barevného motýlku).
   */
  const bezBile = Uint8Array.from(vyrobek);
  let bilych = 0;
  /* Držák je šedobílý a nebarevný; odebírá se jen u barevné látky (šedý motýlek by přišel o sebe) */
  const sytosti: number[] = [];
  for (let i = 0; i < vyrobek.length; i += 7) if (vyrobek[i]) sytosti.push(Math.max(f.body[i * 4], f.body[i * 4 + 1], f.body[i * 4 + 2]) - Math.min(f.body[i * 4], f.body[i * 4 + 1], f.body[i * 4 + 2]));
  sytosti.sort((a, b) => a - b);
  const barevna = sytosti.length > 0 && sytosti[sytosti.length >> 1] > 35;
  for (let i = 0; i < bezBile.length; i++) {
    if (!bezBile[i]) continue;
    const r = f.body[i * 4]; const g = f.body[i * 4 + 1]; const b = f.body[i * 4 + 2];
    const syt = Math.max(r, g, b) - Math.min(r, g, b);
    if ((Math.min(r, g, b) > 185 && syt < 28) || (barevna && syt < 16 && 0.3 * r + 0.59 * g + 0.11 * b > 110)) { bezBile[i] = 0; bilych += 1; }
  }
  /* Dvojice masek: [čím se hledá obrys motýlku, z čeho se berou jeho body] */
  const masky: [Uint8Array, Uint8Array][] = [[vyrobek, vyrobek]];
  if (bilych > 0) masky.push([px.jenVelke(px.zuz(px.rozsir(bezBile, f.sirka, f.vyska, 2), f.sirka, f.vyska, 2), f.sirka, f.vyska, 0.99), vyrobek]);
  /*
   * Čistě bílé pozadí (vyříznutá produktová fotka): pozadí jsou jen body
   * s kanály ≥ 250 spojené s okrajem. Bílý motýlek na bílém kapesníčku
   * (PMKVBM, 19. 12.) má látku kolem 215–240 — běžné zaplavení podle
   * barvy kraje ho přelilo celý, tohle ho nechá a najde i mezeru pod
   * uzlíkem.
   */
  const cisteBile = cistePozadi(f);
  if (cisteBile) {
    const vyr = new Uint8Array(cisteBile.length);
    for (let i = 0; i < vyr.length; i++) vyr[i] = cisteBile[i] ? 0 : 255;
    const velke = px.jenVelke(vyr, f.sirka, f.vyska, 0.99);
    masky.push([velke, velke]);
  }
  let nej: { motylek: Obraz; kapesnicek: Uint8Array; strana: 'nahore' | 'dole'; skore: number; sirkaMotylku: number; pozadi: [number, number, number] } | null = null;
  for (const [vyrobekM, celyM] of masky) for (const strana of ['nahore', 'dole'] as const) {
    const foto = strana === 'nahore' ? f : prevratSvisle(f);
    const { sirka: w, vyska: h } = foto;
    const m = new Uint8Array(w * h);
    const bilePozadi = cisteBile ? new Uint8Array(w * h) : null;
    /* Celý výrobek (i s odlesky, které maska bez bílé vynechala) — body motýlku se berou z něj */
    const cely = new Uint8Array(w * h);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const zdrojI = (strana === 'nahore' ? y : h - 1 - y) * w + x;
      m[y * w + x] = vyrobekM[zdrojI]; cely[y * w + x] = celyM[zdrojI];
      if (bilePozadi) bilePozadi[y * w + x] = cisteBile![zdrojI];
    }
    const o = px.okraje(m, w, h);
    if (o.w < 60 || o.h < 30) continue;
    /* Horní hrana výrobku v každém sloupci */
    const horni = new Int32Array(w).fill(-1);
    for (let x = o.x; x < o.x + o.w; x++) for (let y = o.y; y < o.y + o.h; y++) if (m[y * w + x]) { horni[x] = y; break; }
    const platne = [...horni].filter(v => v >= 0).sort((a, b) => a - b);
    if (platne.length < 40) continue;
    const yT = platne[Math.floor(platne.length * 0.03)];
    /* Šířka motýlku těsně pod vrcholy křídel — kapesníček pod ním tam ještě není */
    const yR = Math.min(o.y + o.h - 1, yT + Math.max(3, Math.round(o.w * 0.06)));
    /* Od prvního do posledního bodu řádku — zářez uzlíku řádek rozdělí na dvě křídla */
    let xL = -1; let xR = -1;
    for (let x = o.x; x < o.x + o.w; x++) if (m[yR * w + x]) { if (xL < 0) xL = x; xR = x; }
    const W = xR - xL + 1;
    if (xL < 0 || W < o.w * 0.45 || W < 60) continue;
    const xc = (xL + xR) / 2;
    const med = (od: number, k: number) => {
      const v: number[] = [];
      for (let x = Math.round(od); x <= Math.round(k); x++) if (x >= xL && x <= xR && horni[x] >= 0) v.push(horni[x]);
      v.sort((a, b) => a - b);
      return v.length ? v[v.length >> 1] : -1;
    };
    /* Uzlík: uprostřed je horní hrana níž než u křídel */
    const stred = med(xc - W * 0.04, xc + W * 0.04);
    /* Křídla: nejvyšší místo horní hrany v každé vnější čtvrtině (u vějíře je spodní hrana křídel šikmá) */
    const krajni = (od: number, k: number) => { let v = Infinity; for (let x = Math.round(od); x <= Math.round(k); x++) if (horni[x] >= 0) v = Math.min(v, horni[x]); return Number.isFinite(v) ? v : -1; };
    const kridlaK = Math.min(med(xL + W * 0.15, xL + W * 0.25), med(xR - W * 0.25, xR - W * 0.15), Math.max(krajni(xL, xL + W * 0.25), krajni(xR - W * 0.25, xR)));
    const H = W * pomer;
    const zarez = stred - kridlaK;
    if (stred < 0 || kridlaK < 0 || zarez < W * 0.015 || zarez > H * 0.45) continue;
    /* Souměrnost zleva doprava */
    let odchylka = 0; let n = 0;
    for (let d = 0; d < W / 2; d++) {
      const a = horni[Math.round(xc - d)]; const b = horni[Math.round(xc + d)];
      if (a < 0 || b < 0) continue;
      odchylka += Math.abs(a - b); n += 1;
    }
    if (!n || odchylka / n > W * 0.05) continue;
    /* Bílý nebo šedý nebarevný bod u uzlíku — držák vějíře, ne látka */
    const jeDrzak = (i: number) => {
      const R = foto.body[i * 4]; const G = foto.body[i * 4 + 1]; const B = foto.body[i * 4 + 2];
      return 0.3 * R + 0.59 * G + 0.11 * B > 150 && Math.max(R, G, B) - Math.min(R, G, B) < 30;
    };
    /* Spodní hrana = zrcadlo horní kolem středu motýlku */
    let yc = yT + H / 2;
    /*
     * …ale kde je pod motýlkem vidět pozadí, končí motýlek tam. PMKVB
     * (18. 12.): motýlek leží na kapesníčku a pod uzlíkem je mezi nimi
     * bílá mezera — zrcadlo sahalo přes ni až na horní hranu kapesníčku
     * a na postavě byl pod uzlíkem bílý proužek s tmavou čárou.
     */
    const bgF = px.barvyKraje(foto).barvy[0] ?? [255, 255, 255];
    const odBg = (i: number) => Math.abs(foto.body[i * 4] - bgF[0]) + Math.abs(foto.body[i * 4 + 1] - bgF[1]) + Math.abs(foto.body[i * 4 + 2] - bgF[2]);
    /*
     * Jen když se motýlek od pozadí jasně liší — bílý nebo světlý motýlek
     * na bílém by se rozsekal. Měří se na celé látce horní půlky (medián),
     * ne na hraně: ta je i u bílého motýlku tmavší (stín, lem).
     */
    const kontrasty: number[] = [];
    for (let y = Math.max(0, yT); y < Math.min(h, Math.round(yT + H / 2)); y += 3) {
      for (let x = xL; x <= xR; x += 3) if (cely[y * w + x]) kontrasty.push(odBg(y * w + x));
    }
    kontrasty.sort((p1, p2) => p1 - p2);
    const hledatMezeru = (kontrasty.length > 50 && kontrasty[kontrasty.length >> 1] > 150) || !!bilePozadi;
    /* Bod pozadí: u čistě bílého pozadí přesně podle zaplavení, jinak podle barvy */
    const ciste = (i: number) => foto.body[i * 4] >= 250 && foto.body[i * 4 + 1] >= 250 && foto.body[i * 4 + 2] >= 250;
    /*
     * Mezera pod uzlíkem bývá uzavřená (motýlek nahoře, kapesníček dole),
     * takže ji zaplavení od okraje nenajde — u uzlíku stačí čistě bílý bod.
     */
    const jePozadi = (i: number) => (bilePozadi
      ? bilePozadi[i] > 0 || (Math.abs((i % w) - xc) < W * 0.1 && ciste(i))
      : odBg(i) < 45);
    const dolni = new Int32Array(w);
    const mezera = new Uint8Array(w);
    const spodek = (ycX: number) => {
      dolni.fill(-1); mezera.fill(0);
      for (let x = xL; x <= xR; x++) {
        const a = horni[x];
        if (a < 0 || a >= ycX) continue;
        let b = Math.min(h - 1, Math.round(2 * ycX - a));
        if (hledatMezeru) {
          const od = a + Math.max(3, Math.round((b - a) * 0.3));
          for (let y = od; y < b; y++) {
            if (y + 2 < h && jePozadi(y * w + x) && jePozadi((y + 1) * w + x) && jePozadi((y + 2) * w + x)) {
              /*
               * Čistě bílý bod u uzlíku může být i odlesk saténu (PMKVTB).
               * Mezera pod uzlíkem je ale bílá přes celý řádek kolem — odlesk
               * je úzký proužek. Bere se, když je bílá i o kus vlevo a vpravo.
               */
              if (bilePozadi && !bilePozadi[y * w + x]) {
                const d = Math.max(3, Math.round(W * 0.02));
                if (x - d < 0 || x + d >= w || !jePozadi(y * w + x - d) || !jePozadi(y * w + x + d) || !jePozadi((y + 4 < h ? y + 4 : y) * w + x)) continue;
              }
              b = y - 1; mezera[x] = 1; break;
            }
          }
        }
        dolni[x] = b;
      }
    };
    spodek(yc);
    /*
     * Pod uzlíkem je vidět jeho skutečný spodek — a tím i skutečná výška
     * motýlku (uzlík je souměrný jako celý motýlek). Poměr ze šablony
     * postavy na fotce sedět nemusí: u PMKVB je motýlek nižší a křídla
     * pak sahala přes okraj kapesníčku.
     */
    if (hledatMezeru) {
      const uzlik: number[] = [];
      let sloupcu = 0;
      for (let x = Math.round(xc - W * 0.03); x <= Math.round(xc + W * 0.03); x++) {
        if (dolni[x] < 0) continue;
        sloupcu += 1;
        if (mezera[x]) uzlik.push(dolni[x]);
      }
      if (sloupcu > 0 && uzlik.length > sloupcu * 0.6) {
        uzlik.sort((p1, p2) => p1 - p2);
        const ycU = (stred + uzlik[uzlik.length >> 1]) / 2;
        const pomerU = 2 * (ycU - yT) / W;
        if (pomerU > 0.3 && pomerU < pomer * 1.15) { yc = ycU; spodek(yc); }
      }
    }
    /* Hrana bez zubů: medián přes pár sloupců (mezera se hledá sloupec po sloupci) */
    if (hledatMezeru) {
      const r = Math.max(1, Math.round(W * 0.008));
      const puvodni = Int32Array.from(dolni);
      for (let x = xL; x <= xR; x++) {
        if (puvodni[x] < 0) continue;
        const v: number[] = [];
        for (let d = -r; d <= r; d++) if (x + d >= xL && x + d <= xR && puvodni[x + d] >= 0) v.push(puvodni[x + d]);
        v.sort((p1, p2) => p1 - p2);
        dolni[x] = v[v.length >> 1];
      }
    }
    const tvar = new Uint8Array(w * h);
    let uvnitr = 0; let naVyrobku = 0;
    for (let x = xL; x <= xR; x++) {
      const a = horni[x];
      if (a < 0 || a >= yc) continue;
      const b = dolni[x];
      for (let y = a; y <= b; y++) {
        uvnitr += 1;
        /*
         * Uprostřed (u uzlíku) jen bez bílé — prosvítá tam držák vějíře; jinde
         * i s odlesky. Jen u vějíře (motýlek dole před ním): motýlek ležící na
         * kapesníčku žádný držák nemá a světlý uzlík (PMKV25, PMKV91) se
         * jako „držák" vykrajoval — na postavě pak měl bílé díry.
         */
        const uzel = strana === 'dole' && Math.abs(x - xc) < W * 0.16;
        const i = y * w + x;
        const drzak = uzel && jeDrzak(i);
        if (!drzak && (m[i] || (!uzel && cely[i]))) { naVyrobku += 1; tvar[i] = 255; } else if (drzak) naVyrobku += 1;
      }
    }
    /* Doplněný spodek musí ležet na výrobku (na kapesníčku) — jinak je odhad výšky vedle */
    if (!uvnitr || naVyrobku / uvnitr < 0.85) continue;
    /* Drobné zákusy do obrysu (přehyby vějíře, odlesky) zacelit — jen uvnitř obrysu motýlku */
    {
      const zacelene = px.vyplnDiry(px.zavriDiry(tvar, w, h, Math.max(2, Math.round(W * 0.015))), w, h, Math.round(W * W * 0.02));
      for (let x = xL; x <= xR; x++) {
        const a = horni[x];
        if (a < 0 || a >= yc) continue;
        const b = dolni[x];
        const uzel = strana === 'dole' && Math.abs(x - xc) < W * 0.16;
        for (let y = a; y <= b; y++) {
          const i = y * w + x;
          if (zacelene[i] && (m[i] || cely[i]) && !(uzel && jeDrzak(i))) tvar[i] = 255;
        }
      }
    }
    /* Kus bílého držáku v motýlku (vějíř, tmavší látka) — radši nic než motýlek s bílou skvrnou */
    {
      let svetlych = 0; let bodu = 0; let jas = 0;
      for (let i = 0; i < tvar.length; i++) {
        if (!tvar[i]) continue;
        bodu += 1;
        jas += 0.3 * foto.body[i * 4] + 0.59 * foto.body[i * 4 + 1] + 0.11 * foto.body[i * 4 + 2];
        if (jeDrzak(i)) svetlych += 1;
      }
      if (strana === 'dole' && bodu && jas / bodu < 170 && svetlych > bodu * 0.012) continue;
    }
    let zbytek = 0;
    for (let i = 0; i < m.length; i++) if (m[i] && !tvar[i]) zbytek += 1;
    /* Bez kapesníčku kolem to není tenhle případ (obyčejný výřez to zvládne sám) */
    if (zbytek < naVyrobku * 0.12) continue;
    /*
     * Světlý motýlek se vrací na tmavém podkladu: výřez z fotky (který
     * pozadí hledá podle barvy kraje) by bílý motýlek na bílé zase přelil
     * a s ním i lem na koncích křídel (PMKVBM).
     */
    const puvodniBg = (px.barvyKraje(foto).barvy[0] ?? [255, 255, 255]) as [number, number, number];
    /* Podklad co nejdál od všech barev motýlku (i od tmavého lemu — černá by ho spolkla) */
    const kandidati: [number, number, number][] = [puvodniBg, [20, 20, 22], [255, 0, 255], [0, 200, 255]];
    const vzdal = kandidati.map(c => {
      const d: number[] = [];
      for (let i = 0; i < tvar.length; i += 5) if (tvar[i]) d.push(Math.abs(foto.body[i * 4] - c[0]) + Math.abs(foto.body[i * 4 + 1] - c[1]) + Math.abs(foto.body[i * 4 + 2] - c[2]));
      d.sort((a, b) => a - b);
      return d.length ? d[Math.floor(d.length * 0.01)] : 0;
    });
    /* Původní pozadí, dokud se od motýlku dost liší — jiná barva jen tam, kde je potřeba */
    let volba = 0;
    if (vzdal[0] < 90) for (let k = 1; k < kandidati.length; k++) if (vzdal[k] > vzdal[volba]) volba = k;
    const bg = kandidati[volba];
    const vystup = novyObraz(w, h);
    const kap = new Uint8Array(w * h);
    const okoli = px.rozsir(tvar, w, h, Math.max(2, Math.round(W * 0.03)));
    for (let i = 0; i < m.length; i++) {
      if (tvar[i]) {
        vystup.body[i * 4] = foto.body[i * 4]; vystup.body[i * 4 + 1] = foto.body[i * 4 + 1]; vystup.body[i * 4 + 2] = foto.body[i * 4 + 2];
      } else {
        vystup.body[i * 4] = bg[0]; vystup.body[i * 4 + 1] = bg[1]; vystup.body[i * 4 + 2] = bg[2];
      }
      vystup.body[i * 4 + 3] = 255;
      if (m[i] && !okoli[i]) kap[i] = 255;
    }
    /* Výraznější zářez uzlíku = spolehlivější strana (motýlek na kapesníčku má zářez nahoře, kapesníček dole rovnou hranu) */
    const skore = odchylka / n / W + Math.abs(zarez / H - 0.25) - 2 * (zarez / W);
    if (!nej || skore < nej.skore) {
      nej = {
        motylek: strana === 'nahore' ? vystup : prevratSvisle(vystup),
        kapesnicek: strana === 'nahore' ? kap : Uint8Array.from({ length: kap.length }, (_, i) => kap[(h - 1 - Math.floor(i / w)) * w + (i % w)]),
        strana, skore, sirkaMotylku: W, pozadi: bg
      };
    }
  }
  return nej ? { motylek: nej.motylek, kapesnicek: nej.kapesnicek, strana: nej.strana, sirkaMotylku: nej.sirkaMotylku, pozadi: nej.pozadi } : null;
}

/**
 * Pozadí vyříznuté produktové fotky: body s kanály ≥ 250 spojené s okrajem.
 * Jen když je okraj fotky skoro celý čistě bílý (jinak `null`).
 */
export function cistePozadi(f: Obraz): Uint8Array | null {
  const { sirka: w, vyska: h } = f;
  const bila = (i: number) => f.body[i * 4] >= 250 && f.body[i * 4 + 1] >= 250 && f.body[i * 4 + 2] >= 250;
  let kraj = 0; let bilych = 0;
  for (let x = 0; x < w; x++) for (const y of [0, h - 1]) { kraj += 1; if (bila(y * w + x)) bilych += 1; }
  for (let y = 0; y < h; y++) for (const x of [0, w - 1]) { kraj += 1; if (bila(y * w + x)) bilych += 1; }
  if (bilych < kraj * 0.95) return null;
  const out = new Uint8Array(w * h);
  const fronta = new Int32Array(w * h);
  let hlava = 0; let konec = 0;
  const pridej = (i: number) => { if (!out[i] && bila(i)) { out[i] = 255; fronta[konec++] = i; } };
  for (let x = 0; x < w; x++) { pridej(x); pridej((h - 1) * w + x); }
  for (let y = 0; y < h; y++) { pridej(y * w); pridej(y * w + w - 1); }
  while (hlava < konec) {
    const i = fronta[hlava++]; const x = i % w; const y = (i - x) / w;
    if (x > 0) pridej(i - 1);
    if (x < w - 1) pridej(i + 1);
    if (y > 0) pridej(i - w);
    if (y < h - 1) pridej(i + w);
  }
  return out;
}

/** Největší čtverec (nejvýš `max`) celý uvnitř masky — nejblíž jejímu těžišti. */
export function nejvetsiCtverec(maska: Uint8Array, w: number, h: number, max: number): { x: number; y: number; s: number } | null {
  const dp = new Int32Array(w * h);
  let nej = 0;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = y * w + x;
    if (!maska[i]) continue;
    dp[i] = x === 0 || y === 0 ? 1 : 1 + Math.min(dp[i - 1], dp[i - w], dp[i - w - 1]);
    if (dp[i] > nej) nej = dp[i];
  }
  if (!nej) return null;
  const s = Math.min(nej, Math.max(1, max));
  let sx = 0; let sy = 0; let n = 0;
  for (let i = 0; i < maska.length; i++) if (maska[i]) { sx += i % w; sy += Math.floor(i / w); n += 1; }
  const tx = sx / n; const ty = sy / n;
  let out: { x: number; y: number; s: number } | null = null; let dist = Infinity;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    if (dp[y * w + x] < s) continue;
    /* dp je pravý dolní roh čtverce */
    const cx = x - s / 2; const cy = y - s / 2;
    const d = (cx - tx) ** 2 + (cy - ty) ** 2;
    if (d < dist) { dist = d; out = { x: x - s + 1, y: y - s + 1, s }; }
  }
  return out;
}

/**
 * Fotka sady v černé krabičce → tmavé pozadí kolem.
 *
 * PMKVBM (Patrik, 19. 12.): bílý motýlek s modrým lemem leží na bílém
 * kapesníčku na bílém pozadí — z hlavní fotky se nedá vyříznout a kreslil
 * se vzorkem (bez lemu, do modra). Na fotce v černé krabičce je ale bílý
 * motýlek proti černé. Všechno mimo krabičku se natře její barvou a fotka
 * se pak dělí jako každá jiná sada — jen s tmavým pozadím.
 */
export function zKrabicky(f: Obraz): Obraz | null {
  const { sirka: w, vyska: h } = f;
  const bg = px.barvyKraje(f).barvy[0];
  if (!bg || 0.3 * bg[0] + 0.59 * bg[1] + 0.11 * bg[2] < 190) return null;
  const tmave = new Uint8Array(w * h);
  for (let i = 0; i < tmave.length; i++) {
    const r = f.body[i * 4]; const g = f.body[i * 4 + 1]; const b = f.body[i * 4 + 2];
    if (0.3 * r + 0.59 * g + 0.11 * b < 70 && Math.max(r, g, b) - Math.min(r, g, b) < 40) tmave[i] = 255;
  }
  const krabice = px.jenVelke(tmave, w, h, 0.99);
  const o = px.okraje(krabice, w, h);
  if (o.w * o.h < w * h * 0.15 || o.w < w * 0.3) return null;
  let plne = 0; let svetle = 0;
  for (let y = o.y; y < o.y + o.h; y++) for (let x = o.x; x < o.x + o.w; x++) {
    const i = y * w + x;
    if (krabice[i]) plne += 1;
    else if (0.3 * f.body[i * 4] + 0.59 * f.body[i * 4 + 1] + 0.11 * f.body[i * 4 + 2] > 120) svetle += 1;
  }
  /* Krabička: převážně tmavá, uvnitř světlý výrobek (aspoň 4 % plochy) */
  if (plne < o.w * o.h * 0.4 || svetle < o.w * o.h * 0.04) return null;
  /* Barva krabičky — medián tmavých bodů */
  const jas: number[] = [];
  for (let i = 0; i < krabice.length; i += 5) if (krabice[i]) jas.push(i);
  jas.sort((a, b) => (f.body[a * 4] + f.body[a * 4 + 1] + f.body[a * 4 + 2]) - (f.body[b * 4] + f.body[b * 4 + 1] + f.body[b * 4 + 2]));
  const m = jas[jas.length >> 1];
  const barva = [f.body[m * 4], f.body[m * 4 + 1], f.body[m * 4 + 2]];
  /* Okraj krabičky dovnitř o kousek — hrana bývá světlejší (odlesk, papír) */
  const okraj = Math.max(2, Math.round(Math.min(o.w, o.h) * 0.015));
  const out = novyObraz(w, h);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = y * w + x;
    const uvnitr = x >= o.x + okraj && x < o.x + o.w - okraj && y >= o.y + okraj && y < o.y + o.h - okraj;
    out.body[i * 4] = uvnitr ? f.body[i * 4] : barva[0];
    out.body[i * 4 + 1] = uvnitr ? f.body[i * 4 + 1] : barva[1];
    out.body[i * 4 + 2] = uvnitr ? f.body[i * 4 + 2] : barva[2];
    out.body[i * 4 + 3] = 255;
  }
  return out;
}

/** Poměr výška/šířka šablony kusu na postavě (u motýlku kolem 0,5). */
function pomerSablony(postavaId: string, typ: ZkVrstvaTyp, varianta: string): number {
  const s2 = nactiVrstvu(postavaId, typ, varianta);
  if (!s2) return 0;
  const m = new Uint8Array(s2.sirka * s2.vyska);
  for (let i = 0; i < m.length; i++) m[i] = s2.body[i * 4 + 3] > 128 ? 255 : 0;
  const t = px.okraje(m, s2.sirka, s2.vyska);
  return t.w ? t.h / t.w : 0;
}

/**
 * Látka kapesníčku ze sady, kde leží pod motýlkem (nebo za ním vějířem):
 * plocha výrobku mimo motýlek, čtverec celý na ní, velikost podle šířky
 * motýlku na fotce (motýlek má ~12 cm). Bez AI — dřív to u sad bez
 * přečtení fotek AI kreslila AI celý kapesníček.
 */
/**
 * Je látka ze vzorku ve skutečnosti jednobarevná (satén, mat)? Patrik
 * (21. 12.): lesklý kapesníček u dřevěného motýlku (DRM03, DRM01) měl na
 * modelu pruhy — vzorek z fotky nesl přehyby a odlesky a v dlaždici se
 * opakovaly. Když název vzor neslibuje a po vyrovnání světla a rozmazání
 * jemné vazby v látce nic nezbude, kreslí se jen barvou; záhyby a světlo
 * dodá šablona. Jemné vzory (drobné puntíky) mají vzor v názvu.
 */
export function latkaBezVzoru(vzorek: string | Obraz, nazev: string, mez = 12): boolean {
  if (maVzorPodleNazvu(nazev)) return false;
  const o = typeof vzorek === 'string' ? vzorekZDat(vzorek) : vzorek;
  if (!o || o.sirka < 8 || o.vyska < 8) return false;
  const v = vyrovnejSvetlo(o, 1);
  const w = v.sirka; const h = v.vyska;
  const L = new Float32Array(w * h);
  for (let i = 0; i < w * h; i++) L[i] = 0.3 * v.body[i * 4] + 0.59 * v.body[i * 4 + 1] + 0.11 * v.body[i * 4 + 2];
  const r = Math.max(2, Math.round(Math.min(w, h) / 40));
  let suma = 0; let suma2 = 0; let n = 0;
  for (let y = 0; y < h; y += 2) for (let x = 0; x < w; x += 2) {
    let s = 0; let k = 0;
    for (let dy = -r; dy <= r; dy++) for (let dx = -r; dx <= r; dx++) {
      const yy = y + dy; const xx = x + dx;
      if (yy < 0 || xx < 0 || yy >= h || xx >= w) continue;
      s += L[yy * w + xx]; k += 1;
    }
    const b = s / k; suma += b; suma2 += b * b; n += 1;
  }
  const prumer = suma / n;
  return Math.sqrt(Math.max(0, suma2 / n - prumer * prumer)) < mez;
}

export function latkaKapesnickuZeSady(fotky: Obraz[], pomer: number, motylekCm = 12): { vzorek: string; hex: string; cm: number; strana: 'nahore' | 'dole' } | null {
  for (const f of fotky) {
    const r = rozdelSadu(f, pomer);
    if (!r) continue;
    const bg = px.barvyKraje(f).barvy[0] ?? [255, 255, 255];
    const jen = novyObraz(f.sirka, f.vyska);
    let bodu = 0;
    /* Dál od přehybů a hran (světlé linky by se v dlaždici opakovaly jako pruhy) */
    const vnitrek = px.zuz(r.kapesnicek, f.sirka, f.vyska, Math.max(3, Math.round(r.sirkaMotylku * 0.03)));
    for (let i = 0; i < vnitrek.length; i++) {
      const v = vnitrek[i];
      if (v) bodu += 1;
      jen.body[i * 4] = v ? f.body[i * 4] : bg[0];
      jen.body[i * 4 + 1] = v ? f.body[i * 4 + 1] : bg[1];
      jen.body[i * 4 + 2] = v ? f.body[i * 4 + 2] : bg[2];
      jen.body[i * 4 + 3] = 255;
    }
    /*
     * Kapesníček ze stejné látky jako motýlek (PMKVB, PMKV84…): látka se
     * vezme z křídel motýlku — jsou velká a rovná. Z pruhu kapesníčku pod
     * motýlkem se do čtverce dostal přehyb a hrana a na špičce z nich
     * byly pruhy. Jiná látka (PMKV94, DRM…) z plochy kapesníčku.
     */
    const prumer = (o: Obraz, m: (i: number) => boolean) => {
      let n = 0; let rr = 0; let gg = 0; let bb = 0;
      for (let i = 0; i < o.sirka * o.vyska; i += 3) if (m(i)) { n += 1; rr += o.body[i * 4]; gg += o.body[i * 4 + 1]; bb += o.body[i * 4 + 2]; }
      return n ? [rr / n, gg / n, bb / n] as [number, number, number] : null;
    };
    const jeBg = (o: Obraz, i: number) => Math.abs(o.body[i * 4] - bg[0]) + Math.abs(o.body[i * 4 + 1] - bg[1]) + Math.abs(o.body[i * 4 + 2] - bg[2]) < 12;
    const kapB = prumer(f, i => r.kapesnicek[i] > 0);
    const jeBgMot = (o: Obraz, i: number) => Math.abs(o.body[i * 4] - r.pozadi[0]) + Math.abs(o.body[i * 4 + 1] - r.pozadi[1]) + Math.abs(o.body[i * 4 + 2] - r.pozadi[2]) < 12;
    const motB = prumer(r.motylek, i => !jeBgMot(r.motylek, i));
    const stejna = !!kapB && !!motB && rozdilBarev(kapB, motB) < 45;
    if (!stejna && bodu < r.sirkaMotylku * r.sirkaMotylku * 0.01) continue;
    const zdroj = stejna ? r.motylek : jen;
    /* Pod motýlkem bývá z kapesníčku vidět jen pruh — zkouší se menší a menší čtverec, bez kousku pozadí */
    let vz: Obraz | null = null;
    for (const dil of stejna ? [0.24, 0.17, 0.12] : [0.3, 0.2, 0.13, 0.09]) {
      vz = px.vzorekLatky(zdroj, Math.round(r.sirkaMotylku * dil), 0.01, 'prumer');
      if (vz && vz.sirka >= 24) {
        let pozadi = 0;
        for (let i = 0; i < vz.sirka * vz.vyska; i++) if (stejna ? jeBgMot(vz, i) : jeBg(vz, i)) pozadi += 1;
        if (pozadi <= vz.sirka * vz.vyska * 0.01) break;
      }
      vz = null;
    }
    /*
     * Záloha bez hledání pozadí podle barvy: největší čtverec celý uvnitř
     * masky látky. Bílý motýlek na bílém (PMKVBM) hledání podle barvy
     * kraje přelilo celý a krémový kapesníček pod motýlkem (PMKV92) je
     * jen úzký pruh — dřív se tu vzdalo a kapesníček kreslila AI nebo
     * vzorek z rozpoznání s kusem bílého pozadí.
     */
    if (!vz) {
      const w = f.sirka; const h = f.vyska;
      let maska: Uint8Array;
      if (stejna) {
        const mot = new Uint8Array(w * h);
        for (let k = 0; k < mot.length; k++) if (!jeBgMot(r.motylek, k)) mot[k] = 255;
        maska = px.zuz(mot, w, h, Math.max(3, Math.round(r.sirkaMotylku * 0.035)));
      } else {
        maska = px.zuz(r.kapesnicek, w, h, Math.max(2, Math.round(r.sirkaMotylku * 0.012)));
      }
      const ctverec = nejvetsiCtverec(maska, w, h, Math.round(r.sirkaMotylku * (stejna ? 0.24 : 0.3)));
      if (ctverec && ctverec.s >= 24) {
        vz = px.vyrizniObdelnik(f, { x: ctverec.x, y: ctverec.y, w: ctverec.s, h: ctverec.s });
      } else if (!stejna) {
        /* Úzký pruh jednobarevné látky: dlaždice v její barvě */
        const jasy: number[] = []; let rr = 0; let gg = 0; let bb = 0;
        for (let k = 0; k < maska.length; k++) if (maska[k]) {
          rr += f.body[k * 4]; gg += f.body[k * 4 + 1]; bb += f.body[k * 4 + 2];
          jasy.push(0.3 * f.body[k * 4] + 0.59 * f.body[k * 4 + 1] + 0.11 * f.body[k * 4 + 2]);
        }
        const n = jasy.length;
        if (n >= r.sirkaMotylku * 4) {
          const stred = jasy.reduce((a, b) => a + b, 0) / n;
          const rozptyl = Math.sqrt(jasy.reduce((a, b) => a + (b - stred) ** 2, 0) / n);
          if (rozptyl < 14) {
            vz = novyObraz(32, 32);
            for (let k = 0; k < 32 * 32; k++) {
              vz.body[k * 4] = Math.round(rr / n); vz.body[k * 4 + 1] = Math.round(gg / n); vz.body[k * 4 + 2] = Math.round(bb / n); vz.body[k * 4 + 3] = 255;
            }
          }
        }
      }
    }
    if (!vz) continue;
    /* Dlaždice bez švů (raport, jinak prolnutí) — jinak by se na špičce opakovaly hrany čtverce */
    try { vz = hotovaDlazdice(vz).dlazdice; } catch { /* zůstane čtverec */ }
    const hex = px.barvaProduktu(vz).hex;
    return { vzorek: `data:image/png;base64,${uloz(vz).toString('base64')}`, hex, cm: vz.sirka * (motylekCm / r.sirkaMotylku), strana: r.strana };
  }
  return null;
}


/**
 * Kus dorovnaný na skutečnou velikost (šířku šablony) a na její místo.
 *
 * Patrik (26. 11.): „motýlky stále zlobí velikostí". Model se drží
 * místa, ale velikost si občas „vylepší" — motýlek o čtvrtinu širší,
 * kapesníček nafouklý přes celou kapsu. Šablona má rozměr výrobku
 * z e-shopu, tak se nakreslený kus zvětší nebo zmenší na její šířku
 * (výšku nejvýš o čtvrtinu přes) a posune na její střed; kapesníček
 * dosedne spodkem do kapsy. Tvar zůstává ten, který model nakreslil.
 */
export function dorovnejVelikost(kus: Obraz, sablona: Obraz, druh: string): { obraz: Obraz; meritko: number } {
  const { sirka: w, vyska: h } = kus;
  const okr = (o: Obraz) => {
    const m = new Uint8Array(w * h);
    for (let i = 0; i < m.length; i++) m[i] = o.body[i * 4 + 3] > 128 ? 255 : 0;
    return px.okraje(m, w, h);
  };
  const a = okr(kus); const b = okr(sablona);
  if (!a.w || !b.w) return { obraz: kus, meritko: 1 };
  let s = Math.min(b.w / a.w, (b.h * 1.25) / a.h);
  s = Math.max(0.5, Math.min(1.6, s));
  /* Kotva: střed (motýlek), střed spodní hrany (kapesníček v kapse) */
  const dole = druh === 'kapesnicek';
  const zX = a.x + a.w / 2; const zY = dole ? a.y + a.h : a.y + a.h / 2;
  const doX = b.x + b.w / 2; const doY = dole ? b.y + b.h : b.y + b.h / 2;
  if (Math.abs(s - 1) < 0.06 && Math.abs(zX - doX) < b.w * 0.06 && Math.abs(zY - doY) < b.h * 0.08) return { obraz: kus, meritko: 1 };
  const out = novyObraz(w, h);
  for (let y = 0; y < h; y++) {
    const sy = zY + (y + 0.5 - doY) / s - 0.5;
    const y0 = Math.floor(sy); const ty = sy - y0;
    for (let x = 0; x < w; x++) {
      const sx = zX + (x + 0.5 - doX) / s - 0.5;
      const x0 = Math.floor(sx); const tx = sx - x0;
      let al = 0; let r = 0; let g = 0; let bb = 0;
      for (const [dx, dy, v] of [[0, 0, (1 - tx) * (1 - ty)], [1, 0, tx * (1 - ty)], [0, 1, (1 - tx) * ty], [1, 1, tx * ty]] as const) {
        const xx = x0 + dx; const yy = y0 + dy;
        if (xx < 0 || yy < 0 || xx >= w || yy >= h || v <= 0) continue;
        const j = (yy * w + xx) * 4; const av = kus.body[j + 3] * v;
        al += av; r += kus.body[j] * av; g += kus.body[j + 1] * av; bb += kus.body[j + 2] * av;
      }
      if (al <= 0) continue;
      const k = (y * w + x) * 4;
      out.body[k] = Math.round(r / al); out.body[k + 1] = Math.round(g / al); out.body[k + 2] = Math.round(bb / al);
      out.body[k + 3] = Math.round(al);
    }
  }
  return { obraz: out, meritko: s };
}

function cestaTvaru(soubor: string): string { return soubor.replace(/\.png$/, '-tvar.png'); }

/**
 * Kresba kusu sady převzatá z výrobku, který se prodává samostatně.
 * Když samostatný ještě nakreslený není, nakreslí se nejdřív on (a zůstane
 * mu — hodí se i jeho vlastní kartě). Vrací null, když převzít nejde.
 */
async function zeSamostatneho(
  kod: string, cast: number, postavaId: string, kus: { typ: ZkVrstvaTyp; varianta: string },
  moznosti: { nahradit?: boolean; bezPrenosu?: boolean; bezAi?: boolean }
): Promise<VykresleniVysledek | null> {
  const dvojce = samostatnyKus(kod, cast);
  if (!dvojce) return null;
  const najdi = () => store.vykresleni(dvojce.kod).find(one => one.cast === dvojce.cast && one.postava === postavaId
    && (one.stav === 'hotovo' || one.stav === 'schvaleno') && one.varianta === kus.varianta
    && !!one.soubor && fs.existsSync(one.soubor));
  let jeho = najdi();
  /*
   * „Vykreslit znovu" u sady nakreslí znovu i samostatný výrobek (když ho
   * člověk neschválil). Dřív se jen zkopírovala jeho stará kresba a sada
   * zůstávala zkreslená, ať se kreslila kolikrát chtěla (PST120BA03, 6. 12.).
   */
  /* Kresba samostatného starší než dnešní kreslení bez AI se obnoví (zdarma) — jinak by se kopírovala stará chyba */
  const zastarala = !!jeho && jeho.stav !== 'schvaleno' && ZDARMA.has(jeho.model) && jeho.model !== 'izolace' && String(jeho.kdy ?? '') < zdarmaOd();
  if (!jeho || zastarala || (moznosti.nahradit && jeho.stav !== 'schvaleno')) {
    try {
      await vykresliKus(dvojce.kod, dvojce.cast, postavaId, { bezAi: moznosti.bezAi, bezPrenosu: true, bezSamostatneho: true, nahradit: true });
    } catch { /* samostatný nejde nakreslit — kreslí se ze sady */ }
    jeho = najdi();
  }
  if (!jeho) return null;
  /*
   * Samostatný motýlek nakreslený jen tvarem šablony (fotka nešla vyříznout —
   * PMKV89 leží na kapesníčku) nemá před sadou přednost: sada se zkusí
   * vyříznout ze svých fotek (motýlek přes pásky jde, LXS120V89).
   */
  /*
   * Patrik (7. 12.): LXS120V89 „pořád to kreslí špatně" — motýlek se
   * kopíroval z PMKV89, kde ho AI vystřihla i s kusy kapesníčku a stínem
   * (hranatý obrys). Od samostatného se motýlek bere jen jako čistý výřez
   * z fotky, nebo když ho člověk schválil; jinak se sada zkusí vyříznout
   * ze svých fotek (motýlek přes pásky jde).
   */
  if (kus.typ === 'kravata' && String(kus.varianta).startsWith('motylek') && jeho.stav !== 'schvaleno' && jeho.model !== 'fotka') return null;
  const stare = store.vykresleni(kod).find(one => one.cast === cast && one.postava === postavaId);
  if (stare && stare.stav === 'schvaleno' && !moznosti.nahradit) {
    return { kod, cast, postava: postavaId, stav: 'schvaleno', potiz: '' };
  }
  const soubor = store.cestaVykresleni(postavaId, kod, cast);
  const nahled = store.cestaVykresleni(postavaId, kod, cast, true);
  fs.copyFileSync(jeho.soubor, soubor);
  if (jeho.nahled && fs.existsSync(jeho.nahled)) fs.copyFileSync(jeho.nahled, nahled);
  if (fs.existsSync(cestaTvaru(jeho.soubor))) fs.copyFileSync(cestaTvaru(jeho.soubor), cestaTvaru(soubor));
  zapomenPoSablone(kod, cast, postavaId);
  store.zapisVykresleni({
    kod, cast, postava: postavaId, typ: kus.typ, varianta: kus.varianta, soubor, nahled,
    x: jeho.x, y: jeho.y, w: jeho.w, h: jeho.h, stav: 'hotovo', potiz: '',
    model: `samostatny:${dvojce.kod}`, kdy: new Date().toISOString()
  });
  if (!moznosti.bezPrenosu) prenesNaDalsi(kod, cast, postavaId);
  return { kod, cast, postava: postavaId, stav: 'hotovo', potiz: '' };
}

/**
 * Kresba setu pro tátu a syna (TASKMBA03) převzatá z protějšku podle věku
 * postavy: dospělý ← pánský set (PST120BA03), dítě ← dětský (DST70BA03).
 * Protějšek, který ještě nakreslený není, se nakreslí (a zůstane mu).
 * Bez `bezPrenosu` se doplní i ostatní postavy, místo přenosu tvarováním
 * — dětský set není zmenšený pánský.
 */
async function zDvojice(
  kod: string, cast: number, postavaId: string, kus: { typ: ZkVrstvaTyp; varianta: string }, typHlavniho: ZkVrstvaTyp | '',
  moznosti: { nahradit?: boolean; bezPrenosu?: boolean; bezAi?: boolean }
): Promise<VykresleniVysledek> {
  const d = dvojiceSady(kod)!;
  /* Protějšek se při „Vykreslit znovu" kreslí jednou (s přenosem na další postavy), ne pro každou postavu zvlášť */
  const hotoveProtejsky = new Set<string>();
  const naPostave = async (postava: string): Promise<string> => {
    const p = store.postava(postava);
    if (!p) return 'Postava neexistuje.';
    const protejsek = p.vek === 'dospely' ? d.dospely : d.dite;
    const j = kusDvojice(protejsek, kus.typ, cast, typHlavniho);
    if (j == null) return `${protejsek} nemá ${kus.typ}.`;
    const najdi = () => store.vykresleni(protejsek).find(one => one.cast === j && one.postava === postava
      && (one.stav === 'hotovo' || one.stav === 'schvaleno') && !!one.soubor && fs.existsSync(one.soubor));
    let jeho = najdi();
    /* „Vykreslit znovu" kreslí znovu i protějšek, pokud ho člověk neschválil */
    if (!jeho || (moznosti.nahradit && jeho.stav !== 'schvaleno' && !hotoveProtejsky.has(`${protejsek}|${j}|${postava}`))) {
      try { await vykresliKus(protejsek, j, postava, { bezAi: moznosti.bezAi, nahradit: moznosti.nahradit }); } catch { /* níž se řekne proč */ }
      hotoveProtejsky.add(`${protejsek}|${j}|${postava}`);
      jeho = najdi();
    }
    if (!jeho) return `Nejdřív nakresli ${protejsek} — set pro tátu a syna se kreslí z něj.`;
    const stare = store.vykresleni(kod).find(one => one.cast === cast && one.postava === postava);
    if (stare && stare.stav === 'schvaleno' && !moznosti.nahradit && stare.model === `dvojice:${protejsek}`) return '';
    const soubor = store.cestaVykresleni(postava, kod, cast);
    const nahled = store.cestaVykresleni(postava, kod, cast, true);
    fs.copyFileSync(jeho.soubor, soubor);
    if (jeho.nahled && fs.existsSync(jeho.nahled)) fs.copyFileSync(jeho.nahled, nahled);
    if (fs.existsSync(cestaTvaru(jeho.soubor))) fs.copyFileSync(cestaTvaru(jeho.soubor), cestaTvaru(soubor));
    zapomenPoSablone(kod, cast, postava);
    store.zapisVykresleni({
      kod, cast, postava, typ: jeho.typ || kus.typ, varianta: jeho.varianta, soubor, nahled,
      x: jeho.x, y: jeho.y, w: jeho.w, h: jeho.h, stav: jeho.stav === 'schvaleno' ? 'schvaleno' : 'hotovo', potiz: '',
      model: `dvojice:${protejsek}`, kdy: new Date().toISOString()
    });
    return '';
  };
  const potiz = await naPostave(postavaId);
  if (potiz) throw new Error(potiz);
  if (!moznosti.bezPrenosu) {
    for (const jina of postavyPro(['dospely', 'dite'])) {
      if (jina !== postavaId) await naPostave(jina);
    }
  }
  return { kod, cast, postava: postavaId, stav: 'hotovo', potiz: '' };
}

/** Uloží šablonu (průhlednost) ve výřezu, podle kterého se kreslilo. */
function ulozTvarSablony(soubor: string, sablona: Obraz, r: { x: number; y: number; w: number; h: number }): void {
  try { fs.writeFileSync(cestaTvaru(soubor), uloz(px.vyrizniObdelnik(sablona, r))); } catch { /* bez tvaru se přizpůsobí podle kresby */ }
}

/**
 * Hlavní postava věkové skupiny — na ní se kreslí AI, ostatní dostanou
 * kresbu přetvarovanou. Běžná postava, když je, jinak první hotová.
 */
export function hlavniPostava(proVek?: ZkVek[]): string | null {
  const vsechny = postavyPro(proVek);
  const postavy = store.postavy().filter(one => vsechny.includes(one.id));
  return (postavy.find(one => one.telo === 'bezny') ?? postavy[0])?.id ?? null;
}

/**
 * Kresba z hlavní postavy na ostatní postavy stejného věku — bez AI.
 *
 * Patrik (25. 11.): „spolehlivost, rychlost, kvalita a efektivita
 * vykreslování". Štíhlý, běžný a silnější model mají kravatu jen jinak
 * dlouhou a širokou; kreslit ji třikrát znamená trojí cenu a trojí
 * riziko, že AI pokaždé namaluje jiný vzor. Kresba se proto přetáhne
 * ze šablony hlavní postavy na šablonu té druhé (prizpusobKresbu).
 */
export function prenesNaDalsi(kod: string, cast: number, zPostavy: string): number {
  /* Set pro tátu a syna má na každém věku vlastní kresbu (zDvojice) — přetvarovat pánskou na dítě nejde */
  if (dvojiceSady(kod)) return 0;
  const v = store.vykresleni(kod).find(one => one.cast === cast && one.postava === zPostavy);
  if (!v || !v.soubor || !fs.existsSync(v.soubor)) return 0;
  /* Zdarma nakreslené se nepřetvaruje — kreslí se na každé postavě znovu (vykresliKus, dokresliOstatni) */
  if (kreslenaZdarma(v.model)) return 0;
  const proVek = proKabinu(5000, true, true).find(one => one.kod === kod)?.proVek;
  const kresba = nacti(fs.readFileSync(v.soubor));
  const staryTvar = fs.existsSync(cestaTvaru(v.soubor)) ? nacti(fs.readFileSync(cestaTvaru(v.soubor))) : null;
  let preneseno = 0;
  for (const postava of postavyPro(proVek)) {
    if (postava === zPostavy) continue;
    const sablona = sablonaKusu(postava, v.typ as ZkVrstvaTyp, v.varianta, kod, cast);
    const p = store.postava(postava);
    if (!sablona || !p) continue;
    const stare = store.vykresleni(kod).find(one => one.cast === cast && one.postava === postava);
    /* Ručně schválené nebo zamítnuté na té postavě se nepřepisuje */
    if (stare && (stare.stav === 'schvaleno' || stare.stav === 'zamitnuto') && stare.model !== 'přenos') continue;
    const r = prizpusobKresbu(kresba, { x: v.x, y: v.y, w: v.w, h: v.h }, staryTvar, sablona, kresba.sirka / Math.max(1, v.w));
    if (!r) continue;
    const soubor = store.cestaVykresleni(postava, kod, cast);
    const nahled = store.cestaVykresleni(postava, kod, cast, true);
    fs.writeFileSync(soubor, uloz(r.obraz));
    ulozTvarSablony(soubor, sablona, r);
    ulozNahled(postava, v.typ as ZkVrstvaTyp, r, nahled);
    store.zapisVykresleni({
      kod, cast, postava, typ: v.typ, varianta: v.varianta, soubor, nahled, x: r.x, y: r.y, w: r.w, h: r.h,
      stav: v.stav === 'zamitnuto' ? 'zamitnuto' : v.stav, potiz: v.potiz, model: 'přenos', kdy: new Date().toISOString()
    });
    preneseno += 1;
  }
  return preneseno;
}

function ulozNahled(postava: string, typ: ZkVrstvaTyp, r: { obraz: Obraz; x: number; y: number; w: number; h: number }, soubor: string): void {
  const p = store.postava(postava);
  if (!p) return;
  const scena = kulisa(postava, typ === 'kapesnicek', p.sirka, p.vyska);
  if (!scena) return;
  const rr = { x: r.x, y: r.y, w: r.w, h: r.h };
  const maly = px.slozeni([{ obraz: px.vyrizniObdelnik(scena, rr) }, { obraz: px.prevzorkuj(r.obraz, r.w, r.h) }], r.w, r.h);
  const zm = Math.min(1, 320 / Math.max(r.w, r.h));
  fs.writeFileSync(soubor, uloz(px.prevzorkuj(maly, Math.max(1, Math.round(r.w * zm)), Math.max(1, Math.round(r.h * zm)))));
}

/* ------------------------------------------------- nová šablona, stará kresba */

/** Úseky masky v jednom řádku (od, do včetně). */
function useky(maska: Uint8Array, w: number, y: number): [number, number][] {
  const out: [number, number][] = [];
  let od = -1;
  for (let x = 0; x < w; x++) {
    const v = maska[y * w + x];
    if (v && od < 0) od = x;
    if (!v && od >= 0) { out.push([od, x - 1]); od = -1; }
  }
  if (od >= 0) out.push([od, w - 1]);
  return out;
}

/**
 * Kresba od AI přetvarovaná na nový tvar šablony — bez nového kreslení.
 *
 * Patrik (25. 11.): „bylo by dobré, kdyby AI vygenerované obrázky se
 * nemusely znovu generovat, kdyby se změnila šablona, ale dokázaly se
 * přizpůsobit, ideálně bez AI". Kravata se po posunu límce nebo pasu jen
 * posune, prodlouží nebo zúží; na jiné postavě je jinak dlouhá a široká.
 *
 * Přetváří se **podle šablon**, ne podle obrysu kresby: stará šablona
 * (uložená vedle kresby) a nová šablona dají pro každý řádek posun
 * a natažení — svisle podle horního a dolního okraje, vodorovně úsek na
 * úsek (list kravaty, pásek kšand). Tím se kresba přenese i s vlastním
 * tvarem od modelu (kulatá křídla motýlku), i s tím, co přesahuje
 * šablonu. Bez uložené šablony (starší kresby) poslouží obrys kresby.
 *
 * Vrací kresbu ve stejném měřítku `m` (bodů kresby na bod postavy).
 */
export function prizpusobKresbu(
  stara: Obraz,
  r: { x: number; y: number; w: number; h: number },
  staryTvar: Obraz | null,
  nova: Obraz,
  m = MERITKO
): { obraz: Obraz; x: number; y: number; w: number; h: number; shoda: number } | null {
  const W0 = stara.sirka; const H0 = stara.vyska;
  /* Stará šablona v bodech postavy ve výřezu r */
  const T0 = new Uint8Array(r.w * r.h);
  if (staryTvar && staryTvar.sirka === r.w && staryTvar.vyska === r.h) {
    for (let i = 0; i < T0.length; i++) T0[i] = staryTvar.body[i * 4 + 3] > 128 ? 255 : 0;
  } else {
    const zmenseny = px.prevzorkuj(stara, r.w, r.h);
    for (let i = 0; i < T0.length; i++) T0[i] = zmenseny.body[i * 4 + 3] > 128 ? 255 : 0;
  }
  const T1 = new Uint8Array(nova.sirka * nova.vyska);
  for (let i = 0; i < T1.length; i++) T1[i] = nova.body[i * 4 + 3] > 128 ? 255 : 0;
  const k1 = px.okraje(T1, nova.sirka, nova.vyska);
  const k0 = px.okraje(T0, r.w, r.h);
  if (!k1.w || !k0.w) return null;

  /* Shoda šablon (stejné místo, stejný tvar) — pak se nic nepřetahuje */
  let oba = 0; let jeden = 0;
  for (let gy = Math.min(r.y, k1.y); gy < Math.max(r.y + r.h, k1.y + k1.h); gy++) {
    for (let gx = Math.min(r.x, k1.x); gx < Math.max(r.x + r.w, k1.x + k1.w); gx++) {
      const lx = gx - r.x; const ly = gy - r.y;
      const a = lx >= 0 && ly >= 0 && lx < r.w && ly < r.h && T0[ly * r.w + lx] > 0;
      const b = gx >= 0 && gy >= 0 && gx < nova.sirka && gy < nova.vyska && T1[gy * nova.sirka + gx] > 0;
      if (a && b) oba += 1;
      if (a || b) jeden += 1;
    }
  }
  const shoda = jeden ? oba / jeden : 1;

  /* Nový výřez: o tolik větší než šablona, o kolik byl starý výřez větší než stará šablona */
  const sx = k1.w / k0.w; const sy = k1.h / k0.h;
  const x0 = Math.floor(k1.x - k0.x * sx); const y0 = Math.floor(k1.y - k0.y * sy);
  const x1 = Math.ceil(k1.x + k1.w + (r.w - k0.x - k0.w) * sx); const y1 = Math.ceil(k1.y + k1.h + (r.h - k0.y - k0.h) * sy);
  const r2 = {
    x: Math.max(0, x0), y: Math.max(0, y0),
    w: Math.min(nova.sirka, x1) - Math.max(0, x0), h: Math.min(nova.vyska, y1) - Math.max(0, y0)
  };
  if (r2.w < 2 || r2.h < 2) return null;

  const usekyRadku = (mm: Uint8Array, w: number, y: number, h: number) => (y >= 0 && y < h ? useky(mm, w, y) : []);
  /*
   * Kresba smí přesahovat novou šablonu jen o kousek (stín, obrys) — ne
   * pásek tam, kde nový ještě nezačíná. Kresba, která sama přesahuje
   * svou šablonu (spony kšand jsou mimo šablonu pásků), se neořezává.
   */
  const T0sir = px.rozsir(T0, r.w, r.h, 3);
  let mimo = 0; let celkem = 0;
  for (let y = 0; y < H0; y += 2) for (let x = 0; x < W0; x += 2) {
    if (stara.body[(y * W0 + x) * 4 + 3] < 128) continue;
    celkem += 1;
    const tx = Math.min(r.w - 1, Math.floor((x * r.w) / W0)); const ty = Math.min(r.h - 1, Math.floor((y * r.h) / H0));
    if (!T0sir[ty * r.w + tx]) mimo += 1;
  }
  const povoleno = celkem && mimo / celkem > 0.03
    ? null
    : px.rozsir(T1, nova.sirka, nova.vyska, Math.min(6, Math.max(3, Math.round(0.06 * Math.min(k1.w, k1.h)))));
  const W1 = r2.w * m; const H1 = r2.h * m;
  const out = novyObraz(Math.round(W1), Math.round(H1));
  const vzorek = (x: number, y: number, c: number) => {
    if (x < 0 || y < 0 || x > W0 - 1 || y > H0 - 1) return 0;
    const xa = Math.floor(x); const ya = Math.floor(y);
    const xb = Math.min(W0 - 1, xa + 1); const yb = Math.min(H0 - 1, ya + 1);
    const tx = x - xa; const ty = y - ya;
    const v = (xx: number, yy: number) => stara.body[(yy * W0 + xx) * 4 + c];
    return (v(xa, ya) * (1 - tx) + v(xb, ya) * tx) * (1 - ty) + (v(xa, yb) * (1 - tx) + v(xb, yb) * tx) * ty;
  };
  for (let Y = 0; Y < out.vyska; Y++) {
    const gy = r2.y + (Y + 0.5) / m;
    /* Svisle: poměrem k okrajům šablon (i mimo ně — přesah kresby) */
    const ly0 = k0.y + (gy - k1.y) * (k0.h / k1.h);
    const rn = Math.max(k1.y, Math.min(k1.y + k1.h - 1, Math.floor(gy)));
    const ro = Math.max(k0.y, Math.min(k0.y + k0.h - 1, Math.round(ly0)));
    const nove = usekyRadku(T1, nova.sirka, rn, nova.vyska);
    const stare = usekyRadku(T0, r.w, ro, r.h);
    /*
     * Páry úseků: stejný počet po pořadí; jinak ke každému novému úseku
     * nejbližší starý podle polohy v šabloně. Dřív se při různém počtu
     * (jeden pásek kšand začíná výš než druhý) spojil celý rozsah řádku —
     * mezera mezi pásky se natáhla z jednoho pásku a přes ramena vznikla
     * vodorovná šmouha (kojenec, 7. 12.).
     */
    let pary: [[number, number], [number, number]][];
    if (nove.length && stare.length && nove.length === stare.length) pary = nove.map((u, i) => [u, stare[i]]);
    else if (nove.length && stare.length) {
      const poloha = (u: [number, number], k: px.Okraje) => ((u[0] + u[1]) / 2 - k.x) / Math.max(1, k.w);
      pary = nove.map(u => {
        let nej = stare[0]; let d = Infinity;
        for (const st of stare) { const dd = Math.abs(poloha(st, k0) - poloha(u, k1)); if (dd < d) { d = dd; nej = st; } }
        return [u, nej] as [[number, number], [number, number]];
      });
    } else pary = [[[k1.x, k1.x + k1.w - 1], [k0.x, k0.x + k0.w - 1]]];
    const gyi = Math.floor(gy);
    for (let X = 0; X < out.sirka; X++) {
      const gx = r2.x + (X + 0.5) / m;
      const gxi = Math.floor(gx);
      if (povoleno && (gxi < 0 || gyi < 0 || gxi >= nova.sirka || gyi >= nova.vyska || !povoleno[gyi * nova.sirka + gxi])) continue;
      /* Nejbližší úsek nové šablony určí natažení i pro body vedle něj */
      let nej = pary[0]; let vzd = Infinity;
      for (const par of pary) {
        const d = gx < par[0][0] ? par[0][0] - gx : gx > par[0][1] ? gx - par[0][1] : 0;
        if (d < vzd) { vzd = d; nej = par; }
      }
      const [[a0, a1], [b0, b1]] = nej;
      const delkaN = Math.max(1, a1 - a0 + 1); const delkaS = Math.max(1, b1 - b0 + 1);
      /*
       * Mimo úsek bod za bod, ne natažením: u špičky kravaty (starý úsek
       * jeden bod, nový dvacet) se natažením celá šířka výřezu sbíhala do
       * pár bodů špičky a pod kravatou byla přes celý výřez čára (PKHVB22).
       */
      const lx = gx < a0 ? b0 - (a0 - gx) : gx > a1 + 1 ? b1 + 1 + (gx - a1 - 1) : b0 + (gx - a0) * (delkaS / delkaN);
      const i = (Y * out.sirka + X) * 4;
      const xs = lx * m - 0.5; const ys = ly0 * m - 0.5;
      const alfa = vzorek(xs, ys, 3);
      if (alfa <= 0) continue;
      out.body[i] = Math.round(vzorek(xs, ys, 0));
      out.body[i + 1] = Math.round(vzorek(xs, ys, 1));
      out.body[i + 2] = Math.round(vzorek(xs, ys, 2));
      out.body[i + 3] = Math.round(alfa);
    }
  }
  return { obraz: out, x: r2.x, y: r2.y, w: r2.w, h: r2.h, shoda };
}

/**
 * Jednorázová očista uložených kreseb (Patrik, 7. 12.): přetvarováním
 * vznikly šmouhy mimo tvar kusu — čára přes celý výřez pod špičkou
 * kravaty (PKHVB22, PKBA06), pruh přes ramena kojence mezi pásky kšand.
 * Všechno mimo šablonu kusu (s malým okrajem na obrys a stín) se
 * zprůhlední. Motýlek z fotky má vlastní tvar, ten se nechá.
 */
const VERZE_OCISTY = '2026-12-07';
export function ocistiKresby(): number {
  if (getSetting('zkOcistaKreseb', '') === VERZE_OCISTY) return 0;
  let opraveno = 0;
  for (const v of store.vykresleni()) {
    if (!v.soubor || !fs.existsSync(v.soubor) || String(v.varianta).startsWith('motylek')) continue;
    const tvarSoubor = cestaTvaru(v.soubor);
    if (!fs.existsSync(tvarSoubor)) continue;
    try {
      const tvar = nacti(fs.readFileSync(tvarSoubor));
      const kresba = nacti(fs.readFileSync(v.soubor));
      const T = new Uint8Array(tvar.sirka * tvar.vyska);
      for (let i = 0; i < T.length; i++) T[i] = tvar.body[i * 4 + 3] > 128 ? 255 : 0;
      const k = px.okraje(T, tvar.sirka, tvar.vyska);
      if (!k.w) continue;
      /* Kšandy: spony a posuvky jsou ve vrstvě kovu, ne v šabloně pásků */
      const kovVrstva = v.typ === 'ksandy' ? store.vrstvy(v.postava).find(one => one.typ === 'ksandy' && one.varianta === v.varianta)?.kov : '';
      if (kovVrstva && fs.existsSync(kovVrstva) && tvar.sirka === v.w && tvar.vyska === v.h) {
        const kov = nacti(fs.readFileSync(kovVrstva));
        for (let y = 0; y < v.h; y++) for (let x = 0; x < v.w; x++) {
          const gx = v.x + x; const gy = v.y + y;
          if (gx >= 0 && gy >= 0 && gx < kov.sirka && gy < kov.vyska && kov.body[(gy * kov.sirka + gx) * 4 + 3] > 32) T[y * v.w + x] = 255;
        }
      }
      const povoleno = px.rozsir(T, tvar.sirka, tvar.vyska, Math.min(6, Math.max(3, Math.round(0.06 * Math.min(k.w, k.h)))));
      const sx = tvar.sirka / kresba.sirka; const sy = tvar.vyska / kresba.vyska;
      let zmen = 0;
      for (let y = 0; y < kresba.vyska; y++) {
        const ty = Math.min(tvar.vyska - 1, Math.floor(y * sy));
        for (let x = 0; x < kresba.sirka; x++) {
          const i = (y * kresba.sirka + x) * 4;
          if (!kresba.body[i + 3]) continue;
          if (povoleno[ty * tvar.sirka + Math.min(tvar.sirka - 1, Math.floor(x * sx))]) continue;
          kresba.body[i + 3] = 0; zmen += 1;
        }
      }
      if (zmen > 20) { fs.writeFileSync(v.soubor, uloz(kresba)); opraveno += 1; }
    } catch { /* poškozený soubor nechat být */ }
  }
  setSetting('zkOcistaKreseb', VERZE_OCISTY);
  return opraveno;
}

/**
 * Starší kresby kravat od AI s jinou velikostí vzoru než na fotce.
 *
 * Patrik, 8. 12. (PKHVB09): „tady zase velikost vzoru nepasuje vůbec".
 * Kresba byla ze 4. 12., z doby před kontrolou velikosti vzoru — ta běží
 * jen při kreslení. Tady se jednou projdou uložené neschválené kresby
 * kravat od AI a ty, kde hustota motivů nesedí se vzorkem z fotky o víc
 * než třetinu, se označí „nesedí" s důvodem. Nic se nemaže ani nekreslí
 * (vzorek může být ještě ze staré přípravy) — „Vykreslit znovu" pak
 * přečte látku znovu, zkontroluje velikost a případně kreslí vzorkem.
 */
const VERZE_KONTROLY_VZORU = '2026-12-08';
export function oznacVelikostVzoru(): number {
  if (getSetting('zkKontrolaVzoru', '') === VERZE_KONTROLY_VZORU) return 0;
  let oznaceno = 0;
  const radky = new Map(store.produktyRows().map(one => [one.kod, one]));
  for (const v of store.vykresleni()) {
    if (v.stav !== 'hotovo' || !v.soubor || kreslenaZdarma(v.model) || v.model === 'přenos') continue;
    const druh = druhKusu(v.typ as ZkVrstvaTyp, v.varianta);
    if (druh !== 'kravata' && druh !== 'pletena' && druh !== 'regata') continue;
    const row = radky.get(v.kod);
    const kus = row ? (v.cast < 0 ? row : row.casti?.[v.cast]) : undefined;
    const vzorek = kus ? vzorekZDat(kus.vzorek) : null;
    const postava = store.postava(v.postava);
    if (!kus || !vzorek || !(kus.vzorekCm && kus.vzorekCm > 0) || !postava) continue;
    const tvarSoubor = cestaTvaru(v.soubor);
    if (!fs.existsSync(v.soubor) || !fs.existsSync(tvarSoubor)) continue;
    try {
      const kresba = nacti(fs.readFileSync(v.soubor));
      const tvar = nacti(fs.readFileSync(tvarSoubor));
      if (tvar.sirka !== kresba.sirka || tvar.vyska !== kresba.vyska || !v.w) continue;
      const naCm = (postava.podrazka - postava.temeno) / Math.max(40, postava.vyskaCm);
      const pomer = pomerVelikostiMotivu(kresba, tvar, naCm * (kresba.sirka / v.w), vzorek, kus.vzorekCm);
      if (!pomer || (pomer <= 1.35 && pomer >= 0.74)) continue;
      const kolik = pomer > 1 ? `asi ${pomer.toFixed(1).replace('.', ',')}× větší` : `asi ${(1 / pomer).toFixed(1).replace('.', ',')}× menší`;
      store.zapisVykresleni({ ...v, stav: 'nesedi', potiz: `Vzor je ${kolik} než na fotce — dej Vykreslit znovu (přečte látku a velikost zkontroluje).` });
      oznaceno += 1;
    } catch { /* poškozený soubor nechat být */ }
  }
  setSetting('zkKontrolaVzoru', VERZE_KONTROLY_VZORU);
  return oznaceno;
}

/**
 * Po změně šablony přizpůsobí všechna vykreslení té šablony na postavě.
 * Volá se samo (sablony.naZmenuSablony); vrací počet přizpůsobených.
 */
/*
 * Patrik (5. 12.): „když přegeneruju šablonu, tak to některé produkty
 * rozhodí — zajisti, že již schválených se to nedotkne, a případně až
 * možnost ručně přegenerovat". Po změně šablony:
 *  - schválená kresba zůstane, jak je, jen se zapamatuje, že šablona je
 *    jiná (v detailu výrobku pak „Přizpůsobit nové šabloně"),
 *  - neschválená kresba bez AI (z fotky, vzorkem) se nekřiví, ale
 *    nakreslí znovu — zdarma a přesně,
 *  - neschválená kresba od AI se přizpůsobí jako dřív (kreslit znovu by
 *    stálo peníze).
 */
const PO_SABLONE = 'zkPoSablone';
function poSabloneKlice(): string[] {
  try { return JSON.parse(getSetting(PO_SABLONE, '[]') || '[]'); } catch { return []; }
}
function ulozPoSablone(klice: string[]): void { setSetting(PO_SABLONE, JSON.stringify([...new Set(klice)])); }
/** Výrobky, jejichž schválená kresba je ze starší šablony. */
export function poZmeneSablony(): Set<string> {
  return new Set(poSabloneKlice().map(one => one.split('|')[0]));
}

function prizpusobJednu(v: store.ZkVykresleniRow, postavaId: string, typ: ZkVrstvaTyp, varianta: string, jenZmerit: boolean): { zmeneno: boolean; jine: boolean } {
  const sablona = sablonaKusu(postavaId, typ, varianta, v.kod, v.cast);
  if (!sablona) return { zmeneno: false, jine: false };
  const stara = nacti(fs.readFileSync(v.soubor));
  const staryTvar = fs.existsSync(cestaTvaru(v.soubor)) ? nacti(fs.readFileSync(cestaTvaru(v.soubor))) : null;
  const r = prizpusobKresbu(stara, { x: v.x, y: v.y, w: v.w, h: v.h }, staryTvar, sablona, stara.sirka / Math.max(1, v.w));
  if (!r || r.shoda > 0.985) return { zmeneno: false, jine: false };
  if (jenZmerit) return { zmeneno: false, jine: true };
  fs.writeFileSync(v.soubor, uloz(r.obraz));
  ulozTvarSablony(v.soubor, sablona, r);
  if (v.nahled) ulozNahled(postavaId, typ, r, v.nahled);
  store.zapisVykresleni({ ...v, x: r.x, y: r.y, w: r.w, h: r.h });
  return { zmeneno: true, jine: true };
}

export function prizpusobVykresleni(postavaId: string, typ: ZkVrstvaTyp, varianta: string): number {
  if (!nactiVrstvu(postavaId, typ, varianta)) return 0;
  let hotovo = 0;
  const klice = poSabloneKlice();
  const znovu: string[] = [];
  for (const v of store.vykresleni().filter(one => one.postava === postavaId && one.typ === typ && one.varianta === varianta)) {
    if (!v.soubor || !fs.existsSync(v.soubor)) continue;
    try {
      /*
       * Přenesená kresba (z hlavní postavy na další, „přenos") se šabloně
       * přizpůsobí vždycky, i schválená. Patrik (20. 12.): „špatně to
       * vykresluje u kojence, i když to mám na vizuálech nastavené
       * správně" — kojenec má skoro všechno přenesené z dítěte a schválení
       * výrobku ho drželo na staré šabloně. Přenos je jen přetvarování,
       * žádná vlastní kresba, takže se ho schválení netýká.
       */
      if (v.stav === 'schvaleno' && v.model !== 'přenos') {
        if (prizpusobJednu(v, postavaId, typ, varianta, true).jine) klice.push(`${v.kod}|${v.cast}|${v.postava}`);
        continue;
      }
      /* Přenos kusu, který se kreslí zdarma (kšandy se sponami z fotky): nakreslit znovu, nekřivit */
      if (v.model === 'přenos' && zdrojZdarma(v)) {
        if (prizpusobJednu(v, postavaId, typ, varianta, true).jine) prekresliNaPozadi([v]);
        continue;
      }
      if (ZDARMA.has(v.model) && v.model !== 'izolace' && v.stav !== 'zamitnuto') {
        if (prizpusobJednu(v, postavaId, typ, varianta, true).jine) znovu.push(v.kod);
        continue;
      }
      if (prizpusobJednu(v, postavaId, typ, varianta, false).zmeneno) hotovo += 1;
    } catch { /* poškozená kresba zůstane, jak byla */ }
  }
  ulozPoSablone(klice);
  if (znovu.length) {
    /* Na pozadí a bez kontroly AI (stála by peníze za každou změnu šablony) */
    const kody = [...new Set(znovu)];
    setTimeout(() => { vykresliVse('vse', undefined, kody, true, { bezKontroly: true }).catch(() => { /* zůstane ke kontrole */ }); }, 50);
  }
  return hotovo;
}

/** Ručně: schválenou kresbu výrobku přizpůsobit nové šabloně (bez kreslení). */
export function prizpusobProdukt(kod: string): number {
  const klice = poSabloneKlice();
  let hotovo = 0;
  for (const klic of klice.filter(one => one.startsWith(`${kod}|`))) {
    const [, cast, postava] = klic.split('|');
    const v = store.vykresleni(kod).find(one => one.cast === Number(cast) && one.postava === postava);
    if (v && v.soubor && fs.existsSync(v.soubor)) {
      try { if (prizpusobJednu(v, postava, v.typ as ZkVrstvaTyp, v.varianta, false).zmeneno) hotovo += 1; } catch { /* zůstane */ }
    }
  }
  ulozPoSablone(klice.filter(one => !one.startsWith(`${kod}|`)));
  return hotovo;
}

/**
 * Přenesené kresby, které zůstaly na starší šabloně (schválené před touhle
 * verzí), se přizpůsobí hned — bez kreslení. Volá se při načtení seznamu.
 */
export function prizpusobPrenesene(): number {
  const klice = poSabloneKlice();
  if (!klice.length) return 0;
  let hotovo = 0;
  const zustava: string[] = [];
  for (const klic of klice) {
    const [kod, cast, postava] = klic.split('|');
    const v = store.vykresleni(kod).find(one => one.cast === Number(cast) && one.postava === postava);
    if (!v || v.model !== 'přenos' || !v.soubor || !fs.existsSync(v.soubor)) { if (v && v.model !== 'přenos') zustava.push(klic); continue; }
    /* Kus kreslený zdarma se nekřiví — nakreslí se znovu (prekresliPreneseneZdarma) */
    if (zdrojZdarma(v)) continue;
    try { if (prizpusobJednu(v, postava, v.typ as ZkVrstvaTyp, v.varianta, false).zmeneno) hotovo += 1; } catch { zustava.push(klic); }
  }
  if (zustava.length !== klice.length) ulozPoSablone(zustava);
  return hotovo;
}

/** Všem výrobkům se schválenou kresbou ze starší šablony ji přizpůsobí (bez kreslení). */
export function prizpusobVse(): { produktu: number; kreseb: number } {
  const kody = [...poZmeneSablony()];
  let kreseb = 0;
  for (const kod of kody) kreseb += prizpusobProdukt(kod);
  return { produktu: kody.length, kreseb };
}

/**
 * Přenesená kresba, jejíž zdroj se kreslí zdarma (vzorek, z fotky…) —
 * vrací tu zdrojovou. Takové přenosy se nekřiví, ale kreslí znovu.
 */
function zdrojZdarma(v: store.ZkVykresleniRow): store.ZkVykresleniRow | null {
  if (v.model !== 'přenos') return null;
  return store.vykresleni(v.kod).find(one => one.cast === v.cast && one.postava !== v.postava && !!one.soubor && kreslenaZdarma(one.model)) ?? null;
}

/*
 * Kresby, které se na pozadí nakreslí znovu — zdarma, bez AI, každá
 * vlastní šablonou postavy. Schválení zůstane, když nová kresba vyjde.
 *
 * Patrik (20. 12.: „u kojence jsou rozbité klipy u kšand", „a taky to
 * dělá nějaké šmouhy"): dětské kšandy a motýlky se kojenci přenesly
 * z dítěte přetvarováním (starší kresby z doby, kdy se přenášelo
 * všechno) — spony z fotky se zkřivily a kraje motýlku rozmazaly do
 * vodorovných šmouh. „Pořád ty spony nesedí": i kšandy kreslené přímo
 * na kojenci měly sponu svisle a vedle šikmého pásku (konceKsand).
 *
 * Fronta se ukládá do nastavení, takže přežije zavření aplikace; karta
 * výrobku ukazuje, že se kreslí.
 */
const FRONTA_POZADI = 'zkPrekreslitNaPozadi';
function frontaPozadi(): string[] {
  try {
    const a = JSON.parse(getSetting(FRONTA_POZADI, '[]') || '[]');
    return Array.isArray(a) ? a.map(String) : [];
  } catch { return []; }
}
function ulozFrontuPozadi(klice: string[]): void { setSetting(FRONTA_POZADI, JSON.stringify([...new Set(klice)])); }

/** Jak kresbu nakreslit znovu zdarma; null = nejde (kresba od AI). */
function prekresleniZdarma(v: store.ZkVykresleniRow): { zpusob?: store.ZkZpusob } | null {
  if (v.model === 'přenos') {
    const h = zdrojZdarma(v);
    return h ? { zpusob: h.model === 'vzorek' ? 'vzorek' : undefined } : null;
  }
  if (v.typ === 'ksandy' && (v.model === 'vzorek' || v.model === 'uplet')) return { zpusob: 'vzorek' };
  if (v.typ === 'kapesnicek' && v.model === 'fotka') return {};
  /* Kapesníček sady kreslený látkou z fotky sady (DRM…) — zdarma stejnou cestou */
  if (v.typ === 'kapesnicek' && v.model === 'vzorek' && v.cast >= 0) return {};
  if (String(v.model).startsWith('samostatny:')) return {};
  return null;
}

let prekresluji = false;
function prekresliNaPozadi(kresby: store.ZkVykresleniRow[]): void {
  if (kresby.length) ulozFrontuPozadi([...frontaPozadi(), ...kresby.map(v => `${v.kod}|${v.cast}|${v.postava}`)]);
  if (prekresluji) return;
  prekresluji = true;
  const dalsi = async (): Promise<void> => {
    const klic = frontaPozadi()[0];
    if (!klic) { prekresluji = false; return; }
    const [kod, castText, postava] = klic.split('|');
    const cast = Number(castText);
    if (dvojiceSady(kod)) {
      /* Set pro tátu a syna: kopie kreseb protějšků na obě postavy (protějšek, který chybí, se nakreslí zdarma) */
      const ukazujiD = !kresliSe.has(kod);
      try {
        if (ukazujiD) kresliSe.set(kod, new Date().toISOString());
        await vykresliKus(kod, cast, postava, { bezAi: true });
      } catch (e: any) {
        console.warn(`[kabina] ${kod}: set pro tátu a syna se nezkopíroval`, e?.message ?? e);
      } finally {
        if (ukazujiD) kresliSe.delete(kod);
      }
      ulozFrontuPozadi(frontaPozadi().filter(one => one !== klic));
      setTimeout(() => { void dalsi(); }, 30);
      return;
    }
    const v = store.vykresleni(kod).find(one => one.cast === cast && one.postava === postava);
    /* Kresba, která na postavě ještě není (kapesníček nově i na dítě): stejně jako zdroj zdarma */
    const zdroj = v ? null : store.vykresleni(kod).find(one => one.cast === cast && one.postava !== postava && !!one.soubor && kreslenaZdarma(one.model));
    const jak = v && v.soubor ? prekresleniZdarma(v) : zdroj ? { zpusob: zdroj.model === 'vzorek' ? 'vzorek' as store.ZkZpusob : undefined } : null;
    const ukazuji = !kresliSe.has(kod);
    try {
      if (jak) {
        if (ukazuji) kresliSe.set(kod, new Date().toISOString());
        const r = await vykresliKusNaPostave(kod, cast, postava, { bezAi: true, bezPrenosu: true, nahradit: true, ...jak });
        /* Schválený výrobek zůstane schválený — kresba zdarma je na každé postavě stejná cesta */
        if (r.stav === 'hotovo' && (v ?? zdroj)?.stav === 'schvaleno') store.nastavStavVykresleni(kod, cast, postava, 'schvaleno');
      } else if (!v) {
        /* Chybí a zdroj je od AI: přenést (přetvarovat) — zdarma, stav po zdroji */
        const odAi = store.vykresleni(kod).find(one => one.cast === cast && one.postava !== postava && !!one.soubor
          && one.model !== 'přenos' && (one.stav === 'hotovo' || one.stav === 'schvaleno'));
        if (odAi) prenesNaDalsi(kod, cast, odAi.postava);
      }
    } catch (e: any) {
      console.warn(`[kabina] ${kod} na ${postava}: znovu se nenakreslilo`, e?.message ?? e);
    } finally {
      if (ukazuji) kresliSe.delete(kod);
    }
    ulozFrontuPozadi(frontaPozadi().filter(one => one !== klic));
    setTimeout(() => { void dalsi(); }, 30);
  };
  setTimeout(() => { void dalsi(); }, 50);
}

/** Kšandy kreslené před opravou spon na postavách, kde spona viditelně nesedí (kojenec). */
const VERZE_SPON = '2026-12-20';
const VERZE_KAPESNICKU = '2026-12-20';
function ksandySeStarouSponou(): store.ZkVykresleniRow[] {
  const posuny = new Map<string, number>();
  return store.vykresleni().filter(v => {
    if (v.typ !== 'ksandy' || !v.soubor || !prekresleniZdarma(v) || v.model === 'přenos') return false;
    const klic = `${v.postava}|${v.varianta}`;
    if (!posuny.has(klic)) {
      let cm = 0;
      try {
        const p = store.postava(v.postava);
        const s = nactiVrstvu(v.postava, 'ksandy', v.varianta);
        if (p && s) cm = posunSpony(s, (p.podrazka - p.temeno) / Math.max(40, p.vyskaCm));
      } catch { cm = 0; }
      posuny.set(klic, cm);
    }
    return (posuny.get(klic) ?? 0) > 0.15;
  });
}

/**
 * Jednou za spuštění (při otevření Zkušebny): přenesené kresby kusů
 * kreslených zdarma, jednou po aktualizaci kšandy se starou sponou,
 * a dokončit frontu z minula.
 */
let pozadiSpusteno = false;
export function prekresliPreneseneZdarma(): number {
  if (pozadiSpusteno) return 0;
  pozadiSpusteno = true;
  const kresby = store.vykresleni().filter(v => v.model === 'přenos' && v.soubor && zdrojZdarma(v));
  if (getSetting('zkSponyKsand', '') !== VERZE_SPON) {
    kresby.push(...ksandySeStarouSponou());
    setSetting('zkSponyKsand', VERZE_SPON);
  }
  /*
   * Kapesníčky s lemem z fotky (Patrik, 20. 12.: KAPL08 jen proužek lemu,
   * KAPL33 lem „nevýrazný a roztřepený"): kartička se už nehledá na
   * fotce, kde kapesníček přesahuje okraj, a lem se měří na všech
   * fotkách. Jednou po aktualizaci se nakreslí znovu — zdarma.
   */
  /*
   * 21. 12.: kšandy z pruhu látky bez pásů po pár centimetrech (TASKM14,
   * PSSK120PTH2) a lesklé kapesníčky sad jen barvou (DRM03, DRM01) —
   * jednou po aktualizaci znovu, zdarma, schválení zůstane.
   */
  if (getSetting('zkPruhyKsand', '') !== '2026-12-21') {
    kresby.push(...store.vykresleni().filter(v => !!v.soubor && v.model === 'vzorek' && (v.typ === 'ksandy' || (v.typ === 'kapesnicek' && v.cast >= 0))));
    setSetting('zkPruhyKsand', '2026-12-21');
  }
  if (getSetting('zkKapesnickySLemem', '') !== VERZE_KAPESNICKU) {
    kresby.push(...store.vykresleni().filter(v => v.typ === 'kapesnicek' && v.model === 'fotka' && v.cast < 0 && !!v.soubor
      && /\blem(em|y|u)?\b/i.test(nazevProduktu(v.kod))));
    setSetting('zkKapesnickySLemem', VERZE_KAPESNICKU);
  }
  /*
   * Postavy, na kterých kresba výrobku chybí, i když se na ně výrobek
   * hodí. Patrik (21. 12.): „kapesníčky můžou být i pro větší dítě… šlo by
   * automaticky přizpůsobit už vygenerovanou dospělou variantu?" Kresba
   * zdarma (z fotky, s lemem, vzorkem) se na chybějící postavě nakreslí
   * znovu její šablonou; kresba od AI se na ni přenese (přetvaruje) —
   * obojí bez AI a bez peněz.
   */
  const chybi = chybejiciNaPostavach();
  const navic: store.ZkVykresleniRow[] = [];
  /* Sety pro tátu a syna s kresbou z jiného protějšku nebo bez dítěte — zkopírují se znovu (zdarma) */
  for (const pl of plan('chybi', undefined, true)) {
    if (!dvojiceSady(pl.kod)) continue;
    navic.push({ kod: pl.kod, cast: pl.cast, postava: pl.postava, soubor: '', dvojice: true } as unknown as store.ZkVykresleniRow);
  }
  /* Na pozadí po jedné — přenos kresby od AI je práce s obrázky a okno nesmí zamrznout */
  for (const { m, postavy } of chybi) for (const pid of postavy) navic.push({ ...m, postava: pid, soubor: '' });
  prekresliNaPozadi([...kresby, ...navic]);
  return kresby.length + navic.length;
}

/** Hotová kresba na hlavní postavě a postavy výrobku, na kterých ještě není. */
function chybejiciNaPostavach(): { m: store.ZkVykresleniRow; postavy: string[] }[] {
  const out: { m: store.ZkVykresleniRow; postavy: string[] }[] = [];
  const hotove = new Map(store.vykresleni().map(one => [`${one.kod}|${one.cast}|${one.postava}`, one]));
  for (const p of proKabinu(5000, true, true)) {
    if (dvojiceSady(p.kod)) continue;
    const hlavni = hlavniPostava(p.proVek);
    if (!hlavni) continue;
    const vsechny = postavyPro(p.proVek);
    for (const cast of [-1, ...(p.casti ?? []).map((_, i) => i)]) {
      const m = hotove.get(`${p.kod}|${cast}|${hlavni}`);
      if (!m || !m.soubor || (m.stav !== 'hotovo' && m.stav !== 'schvaleno')) continue;
      const postavy = vsechny.filter(pid => pid !== hlavni && !hotove.has(`${p.kod}|${cast}|${pid}`));
      if (postavy.length) out.push({ m, postavy });
    }
  }
  return out;
}

/** Nová kresba výrobku = už není ze staré šablony. */
function zapomenPoSablone(kod: string, cast: number, postava: string): void {
  const klice = poSabloneKlice();
  const klic = `${kod}|${cast}|${postava}`;
  if (klice.includes(klic)) ulozPoSablone(klice.filter(one => one !== klic));
}

naZmenuSablony((postava, typ, varianta) => { prizpusobVykresleni(postava, typ, varianta); });

/* ------------------------------------------------------------ dávka */

/** Které postavy se ke kusu hodí: podle věku produktu, dospělý jinak. */
function postavyPro(proVek?: ZkVek[]): string[] {
  const veky = proVek?.length ? proVek : ['dospely'];
  return store.postavy().filter(one => one.hotovo && veky.includes(one.vek)).map(one => one.id);
}

export interface PlanVykresleni { kod: string; cast: number; postava: string; nazev: string }

/**
 * Co se vykreslí: `chybi` = co ještě nemá vykreslení, `vse` = i znovu
 * (kromě schválených). AI kreslí jen na hlavní postavu věkové skupiny —
 * ostatní postavy dostanou kresbu přenesenou (prenesNaDalsi).
 */
export function plan(rozsah: 'chybi' | 'vse', kody?: string[], bezAi = false): PlanVykresleni[] {
  const hotove = new Map(store.vykresleni().map(one => [`${one.kod}|${one.cast}|${one.postava}`, one]));
  const rows = bezAi ? new Map(store.produktyRows().map(one => [one.kod, one])) : null;
  const out: PlanVykresleni[] = [];
  for (const p of proKabinu(5000, true, true)) {
    if (kody && !kody.includes(p.kod)) continue;
    const hlavni = hlavniPostava(p.proVek);
    if (!hlavni) continue;
    const kusy = [{ cast: -1 }, ...(p.casti ?? []).map((_, i) => ({ cast: i }))];
    const dvojice = dvojiceSady(p.kod);
    for (const k of kusy) {
      const mam = hotove.get(`${p.kod}|${k.cast}|${hlavni}`);
      if (dvojice) {
        /*
         * Set pro tátu a syna: když na některém věku chybí, protějšek má
         * novější kresbu, nebo je kresba z jiného protějšku (21. 12.: TASKMBA05
         * měl kresbu šedého PST120BA05 místo starorůžového PST120BA05R) —
         * to i u schváleného, je to jen kopie.
         */
        const typ = k.cast < 0 ? p.typ : p.casti![k.cast].typ;
        const aktualni = (pid: string) => {
          const x = hotove.get(`${p.kod}|${k.cast}|${pid}`);
          if (!x || (x.stav !== 'hotovo' && x.stav !== 'schvaleno')) return false;
          const prot = String(x.model).startsWith('dvojice:') ? String(x.model).slice(8) : '';
          const ma = store.postava(pid)?.vek === 'dospely' ? dvojice.dospely : dvojice.dite;
          if (prot !== ma) return false;
          const j = kusDvojice(prot, typ, k.cast, p.typ);
          const y = j == null ? undefined : hotove.get(`${prot}|${j}|${pid}`);
          return !!y && String(y.kdy) <= String(x.kdy);
        };
        const vse = postavyPro(['dospely', 'dite']).every(aktualni);
        if (!kody && vse && mam && mam.stav === 'zamitnuto') continue;
        if (kody || !vse) out.push({ kod: p.kod, cast: k.cast, postava: hlavni, nazev: p.nazev });
        continue;
      }
      /* Konkrétní produkt (Nakreslit znovu) se kreslí vždy; hromadně se schválené a zamítnuté nechají být */
      if (!kody && mam && (mam.stav === 'schvaleno' || mam.stav === 'zamitnuto')) continue;
      if (rows) {
        /*
         * Bez AI: co jde zdarma — a k tomu i to, co dřív (neschválené)
         * nakreslila AI a teď jde z fotky, vzorkem nebo s lemem.
         */
        if (!jdeBezAi(rows.get(p.kod), p.kod, k.cast)) continue;
        if (mam && mam.stav === 'schvaleno') continue;
        if (mam && mam.stav === 'hotovo' && ZDARMA.has(mam.model) && !staraKsanda(rows.get(p.kod), k.cast, mam)) continue;
        if (mam && mam.stav === 'hotovo' && String(mam.model).startsWith('samostatny:') && String(mam.kdy ?? '') >= zdarmaOd()) continue;
      } else if (rozsah === 'chybi' && mam && (mam.stav === 'hotovo' || mam.stav === 'schvaleno')) continue;
      out.push({ kod: p.kod, cast: k.cast, postava: hlavni, nazev: p.nazev });
    }
  }
  return out;
}

const ZDARMA = new Set(['fotka', 'izolace', 'vzorek', 'uplet', 'lem']);

/**
 * Vykreslení bez AI starší než tahle verze kreslení se při „Bez AI"
 * nakreslí znovu (zdarma): 3. 12. přibyl kapesníček ze špičky fotky,
 * čistší výřez motýlku a koncovky kšand z fotky.
 */
const ZDARMA_OD = '2026-12-03T18:00:00.000Z';
/*
 * Verze kreslení bez AI. Při první spuštění nové verze se zapamatuje
 * čas — „Bez AI" pak neschválené kresby starší než ten čas nakreslí
 * znovu novým postupem (5. 12.: sady šablonou s látkou, kostrbaté
 * výřezy, otvíráky). Schválené se nekreslí nikdy.
 */
const VERZE_ZDARMA = '2026-12-07-2';
function zdarmaOd(): string {
  if (getSetting('zkZdarmaVerze', '') !== VERZE_ZDARMA) {
    setSetting('zkZdarmaVerze', VERZE_ZDARMA);
    setSetting('zkZdarmaOd', new Date().toISOString());
  }
  return getSetting('zkZdarmaOd', ZDARMA_OD) || ZDARMA_OD;
}
function staraKsanda(row: store.ZkProduktRow | undefined, cast: number, mam: { model: string; kdy: string }): boolean {
  void row; void cast;
  return ZDARMA.has(mam.model) && mam.model !== 'izolace' && String(mam.kdy ?? '') < zdarmaOd();
}

/** Kus, který se (nejspíš) nakreslí bez AI: kšandy vzorkem, kapesníček s lemem, samostatný motýlek z fotky. */
function jdeBezAi(row: store.ZkProduktRow | undefined, kod: string, cast: number): boolean {
  /* Kus sady prodávaný samostatně: kopie jeho kresby (ta se kreslí z jeho vlastní fotky) */
  if (samostatnyKus(kod, cast)) return true;
  /* Set pro tátu a syna je kopie protějšků — ty mají v plánu vlastní řádek */
  if (dvojiceSady(kod)) return true;
  const kus = !row ? null : cast < 0 ? row : row.casti?.[cast];
  if (!row || !kus || !kus.typ) return false;
  const z = zpusobKresleni(kod, cast, druhKusu(kus.typ as ZkVrstvaTyp, kus.varianta), !!kus.vzorek);
  return z === 'vzorek' || z === 'lem' || (z === 'fotka' && (!(row.casti?.length) || kus.typ === 'kapesnicek'));
}

export function odhad(rozsah: 'chybi' | 'vse'): { kusu: number; usd: number; zdarma: number } {
  const ukoly = plan(rozsah);
  const rows = new Map(store.produktyRows().map(one => [one.kod, one]));
  /* Co jde bez AI (motýlek z fotky, kšandy vzorkem, kapesníček s lemem), nic nestojí */
  const placene = ukoly.filter(u => !jdeBezAi(rows.get(u.kod), u.kod, u.cast)).length;
  /* Každý kus jeden požadavek — automatické opakování už není, ostatní postavy jsou zadarmo */
  return { kusu: ukoly.length, usd: Math.round(placene * obrazky.cenaObrazku() * 100) / 100, zdarma: plan(rozsah, undefined, true).length };
}

/**
 * Kolik kusů se kreslí naráz. Jeden trvá minutu i víc; čtyři naráz
 * zkrátí dávku na čtvrtinu. Strop dává OpenAI (obrázků za minutu podle
 * úrovně účtu) — při „rate limit" stačí ubrat.
 */
export function soubezne(hodnota?: number): number {
  if (typeof hodnota === 'number' && Number.isFinite(hodnota)) setSetting('zkSoubezne', String(Math.max(1, Math.min(8, Math.round(hodnota)))));
  return Math.max(1, Math.min(8, Number(getSetting('zkSoubezne', '4')) || 4));
}

/**
 * Úkoly po několika naráz. Když jeden narazí na chybu, kterou další kus
 * nespraví (strop, klíč, ověření organizace), nové se už nezačínají.
 */
export async function poSkupinach<T>(
  ukoly: T[],
  naraz: number,
  udelej: (ukol: T, poradi: number) => Promise<void>
): Promise<void> {
  let dalsi = 0;
  let stop = false;
  const pracant = async () => {
    while (!stop && dalsi < ukoly.length) {
      const poradi = dalsi++;
      try {
        await udelej(ukoly[poradi], poradi);
      } catch (e: any) {
        if (/strop|klíč|API key|credit|verif|401|403|kredit|billing/i.test(String(e?.message ?? e))) stop = true;
        throw e;
      }
    }
  };
  const vysledky = await Promise.allSettled(Array.from({ length: Math.min(naraz, ukoly.length) }, () => pracant()));
  const chyba = vysledky.find(one => one.status === 'rejected') as PromiseRejectedResult | undefined;
  if (chyba && stop) throw chyba.reason;
}

/** Co se právě kreslí — okno to ukazuje přímo na kartách (i po znovuotevření). */
const kresliSe = new Map<string, string>();
export function rozpracovane(): { kod: string; od: string }[] {
  return [...kresliSe.entries()].map(([kod, od]) => ({ kod, od }));
}

export interface KrokVykresleni {
  hotovo: number; celkem: number; co: string;
  kod?: string; faze?: 'kresli' | 'hotovo' | 'nesedi' | 'chyba'; potiz?: string;
}

export async function vykresliVse(
  rozsah: 'chybi' | 'vse',
  hlas?: (p: KrokVykresleni) => void,
  kody?: string[],
  /** Jen to, co jde bez AI (fotka, vzorek, lem) — zdarma a hned */
  bezAi = false,
  moznostiBehu: { bezKontroly?: boolean } = {}
): Promise<{ hotovo: number; nesedi: number; chyb: number; posledniChyba: string; preskoceno: number; overeno: number; neoverena: number }> {
  /* Co má kresbu na hlavní postavě a chybí jinde, se dopočítá hned a zadarmo */
  const katalog = new Map(proKabinu(5000, true, true).map(one => [one.kod, one]));
  const vsechnaVykresleni = store.vykresleni();
  let doplneno = 0;
  for (const v of vsechnaVykresleni) {
    if (kody && !kody.includes(v.kod)) continue;
    doplneno += 1;
    if (doplneno % 20 === 0) hlas?.({ hotovo: 0, celkem: 0, co: `Doplňuji ostatní postavy (${doplneno} z ${vsechnaVykresleni.length})` });
    const proVek = katalog.get(v.kod)?.proVek;
    if (v.postava === hlavniPostava(proVek) && v.model !== 'přenos') {
      const zdarma = kreslenaZdarma(v.model);
      /* Chybí — a u zdarma kreslených i staré přetvarované (kojenec se šmouhou, 7. 12.) */
      const chybi = postavyPro(proVek).filter(id => {
        if (id === v.postava) return false;
        const o = store.vykresleni(v.kod).find(one => one.cast === v.cast && one.postava === id);
        return !o || (zdarma && o.model === 'přenos' && o.stav !== 'schvaleno');
      });
      if (chybi.length && zdarma) await dokresliOstatni(v.kod, v.cast, v.postava, {}, chybi);
      else if (chybi.length) prenesNaDalsi(v.kod, v.cast, v.postava);
    }
  }
  const ukoly = plan(rozsah, kody, bezAi);
  /* Konkrétní produkt, který nejde nakreslit, má dostat důvod — ne „Vykresleno 0." */
  if (kody?.length && !ukoly.length) {
    throw new Error(kody.length === 1
      ? 'Tenhle produkt nejde nakreslit — v katalogu e-shopu není, nebo pro jeho věk není hotová postava.'
      : 'Vybrané produkty nejde nakreslit — v katalogu e-shopu nejsou, nebo pro jejich věk není hotová postava.');
  }
  let hotovo = 0; let nesedi = 0; let chyb = 0; let posledniChyba = ''; let preskoceno = 0;
  let dokonceno = 0;
  /*
   * Patrik (18. 12.): „když to ještě stále kreslí, tak se vrchní vrstva
   * tváří jako hotová". Výrobek má víc úkolů (kusy sady × postavy) a okno
   * dostávalo „hotovo" už po prvním. Konečný stav se teď hlásí až po
   * posledním úkolu výrobku; do té doby se hlásí, co se zrovna kreslí.
   */
  const zbyva = new Map<string, number>();
  const horsi = new Map<string, { faze: 'nesedi' | 'chyba'; potiz: string }>();
  for (const u of ukoly) zbyva.set(u.kod, (zbyva.get(u.kod) ?? 0) + 1);
  const kusuCelkem = new Map(zbyva);
  const doHlasu = (u: PlanVykresleni, faze: 'hotovo' | 'nesedi' | 'chyba', potiz: string) => {
    const zb = (zbyva.get(u.kod) ?? 1) - 1;
    zbyva.set(u.kod, zb);
    if (faze !== 'hotovo' && !horsi.has(u.kod)) horsi.set(u.kod, { faze, potiz });
    const celkemKusu = kusuCelkem.get(u.kod) ?? 1;
    if (zb > 0) {
      hlas?.({ hotovo: dokonceno, celkem: ukoly.length, co: `${u.nazev}: hotovo ${celkemKusu - zb} z ${celkemKusu} kusů`, kod: u.kod, faze: 'kresli' });
      return;
    }
    const h = horsi.get(u.kod);
    hlas?.({ hotovo: dokonceno, celkem: ukoly.length, co: `Vykresleno ${dokonceno} z ${ukoly.length}`, kod: u.kod, faze: h?.faze ?? 'hotovo', potiz: h?.potiz ?? potiz });
  };
  const jeden = async (u: PlanVykresleni) => {
    kresliSe.set(u.kod, new Date().toISOString());
    hlas?.({ hotovo: dokonceno, celkem: ukoly.length, co: `Vykresluji ${u.nazev} (${dokonceno + 1} z ${ukoly.length})`, kod: u.kod, faze: 'kresli' });
    try {
      /* Konkrétní produkt (Nakreslit znovu) nahradí i dobré staré; hromadný běh ne */
      const r = await vykresliKus(u.kod, u.cast, u.postava, { nahradit: !!kody, bezAi });
      if (r.stav === 'hotovo') hotovo += 1; else if (r.stav === 'preskoceno') preskoceno += 1; else nesedi += 1;
      dokonceno += 1;
      doHlasu(u, r.stav === 'hotovo' || r.stav === 'preskoceno' ? 'hotovo' : 'nesedi', r.potiz);
    } catch (e: any) {
      chyb += 1;
      dokonceno += 1;
      posledniChyba = String(e?.message ?? e);
      doHlasu(u, 'chyba', posledniChyba);
      throw e;
    } finally {
      kresliSe.delete(u.kod);
    }
  };
  try {
    await poSkupinach(ukoly, soubezne(), async u => {
      try { await jeden(u); } catch (e: any) {
        /* Strop, klíč, ověření organizace — dalším kusem se to nespraví */
        if (/strop|klíč|verif|401|403|kredit|billing/i.test(String(e?.message ?? e))) throw e;
      }
    });
  } catch { /* chyba je v posledniChyba */ }
  /* Kontrola AI: sedí výsledek k fotkám? Co ne, jednou znovu s výtkou */
  let overeno = 0; let neoverena = 0;
  const kontrola = await import('./kontrola');
  if (kontrola.zapnuta() && !moznostiBehu.bezKontroly) {
    const kodyKontroly = [...new Set(ukoly.map(one => one.kod))];
    let i = 0;
    await poSkupinach(kodyKontroly, soubezne(), async kod => {
      i += 1;
      hlas?.({ hotovo: dokonceno, celkem: ukoly.length, co: `Kontroluji výsledek AI (${i} z ${kodyKontroly.length})`, kod, faze: 'kresli' });
      try {
        const k = await kontrolaAOprava(kod, katalog.get(kod)?.proVek, bezAi, kontrola);
        if (k) { if (k.sedi) overeno += 1; else if (!k.problemy.some(p => p.co === kontrola.NECITELNA)) neoverena += 1; }
      } catch { /* kontrola je nadstavba — bez ní zůstává výsledek ke kontrole člověkem */ }
      /* Konec kontroly = konec práce na výrobku: okno odemkne schvalování a načte nový náhled */
      const h = horsi.get(kod);
      hlas?.({ hotovo: dokonceno, celkem: ukoly.length, co: `Zkontrolováno ${i} z ${kodyKontroly.length}`, kod, faze: h?.faze ?? 'hotovo', potiz: h?.potiz ?? '' });
    });
  }
  setSetting('zkVykreslenoKdy', new Date().toISOString());
  return { hotovo, nesedi, chyb, posledniChyba, preskoceno, overeno, neoverena };
}

/** Kontrola AI u už vykreslených výrobků, bez nového kreslení (to, co se kreslilo dřív, než kontrola byla). */
export async function zkontrolujVykreslene(
  kody: string[], hlas?: (p: { hotovo: number; celkem: number; co: string }) => void
): Promise<{ overeno: number; neoverena: number; chyb: number; posledniChyba: string }> {
  const kontrola = await import('./kontrola');
  const katalog = new Map(proKabinu(5000, true, true).map(one => [one.kod, one]));
  const seznam = (kody.length ? kody : store.produktyRows().map(one => one.kod))
    .filter(kod => {
      if (!store.vykresleni(kod).some(one => one.soubor && fs.existsSync(one.soubor))) return false;
      const k = kontrola.platnaKontrola(kod);
      /* Nečitelná nebo neúplná odpověď se zkusí znovu */
      return !k || k.problemy.some(p => p.co === kontrola.NECITELNA || /neposoudila všechny/.test(p.co));
    });
  let overeno = 0; let neoverena = 0; let chyb = 0; let posledniChyba = ''; let hotovo = 0;
  await poSkupinach(seznam, soubezne(), async kod => {
    try {
      const k = await kontrolaAOprava(kod, katalog.get(kod)?.proVek, true, kontrola);
      if (k) { if (k.sedi) overeno += 1; else neoverena += 1; }
    } catch (e: any) { chyb += 1; posledniChyba = String(e?.message ?? e); }
    hotovo += 1;
    hlas?.({ hotovo, celkem: seznam.length, co: `Kontrola AI ${hotovo} z ${seznam.length}` });
  });
  return { overeno, neoverena, chyb, posledniChyba };
}

/**
 * Kontrola jednoho výrobku a — když nesedí a smí se kreslit AI — jeden
 * opravný pokus u kusů, kterých se výtka týká. Lepší z obou zůstane:
 * když AI dopadne hůř než původní výřez z fotky, vrátí se původní.
 * Kšandy se znovu nekreslí (AI dělá spony obří a vzor dvakrát větší) —
 * zůstanou ke kontrole s důvodem.
 */
async function kontrolaAOprava(
  kod: string, proVek: ZkVek[] | undefined, bezAi: boolean, kontrola: typeof import('./kontrola')
): Promise<import('./kontrola').ZkKontrolaAi | null> {
  /* Set pro tátu a syna se nekontroluje — kontrolují se jeho protějšky, ze kterých je */
  if (dvojiceSady(kod)) return null;
  const hlavni = hlavniPostava(proVek);
  if (!hlavni) return null;
  const naHlavni = () => store.vykresleni(kod).filter(one => one.postava === hlavni && one.soubor && fs.existsSync(one.soubor));
  if (!naHlavni().length) return null;
  const nahled = () => nacti(Buffer.from(nahledProduktu(kod, hlavni, 720).obraz.split(',')[1], 'base64'));
  /* Každý kus zvlášť a zvětšený — na celém modelu je motýlek pár bodů a vzor se nedá spočítat */
  const kusyZvlast = () => naHlavni().sort((a, b) => a.cast - b.cast).map(v => {
    try {
      const o = nacti(fs.readFileSync(v.soubor));
      const ram = px.okraje(Uint8Array.from({ length: o.sirka * o.vyska }, (_, i) => (o.body[i * 4 + 3] > 24 ? 255 : 0)), o.sirka, o.vyska);
      const kus = ram.w ? px.vyrizniObdelnik(o, { x: Math.max(0, ram.x - 6), y: Math.max(0, ram.y - 6), w: Math.min(o.sirka - Math.max(0, ram.x - 6), ram.w + 12), h: Math.min(o.vyska - Math.max(0, ram.y - 6), ram.h + 12) }) : o;
      const pod = novyObraz(kus.sirka, kus.vyska);
      for (let i = 0; i < pod.body.length; i += 4) { pod.body[i] = 236; pod.body[i + 1] = 236; pod.body[i + 2] = 238; pod.body[i + 3] = 255; }
      return { cast: v.cast, obraz: px.slozeni([{ obraz: pod }, { obraz: kus }], kus.sirka, kus.vyska) };
    } catch { return null; }
  }).filter((one): one is { cast: number; obraz: Obraz } => !!one);
  const podklad = fotkyNaZkousku?.(kod) ?? undefined;
  const zkontroluj = () => kontrola.zkontrolujProdukt(kod, nahled(), podklad, kusyZvlast());
  let k = await zkontroluj();
  if (k.sedi) return k;
  /* Nečitelná odpověď kontroly není výtka — nic se kvůli ní nepřekresluje (a neplatí) */
  if (k.problemy.some(p => p.co === kontrola.NECITELNA)) return k;
  const row = store.produktyRows().find(one => one.kod === kod);
  if (!row) return k;
  /* Snímek kreseb (a měřítek) — oprava, která dopadne hůř, se vrátí */
  type Snimek = { v: store.ZkVykresleniRow; soubory: [string, Buffer][] }[] & { row?: store.ZkProduktRow };
  const snimek = (): Snimek => {
    const out = naHlavni().map(v => ({ v, soubory: [v.soubor, v.nahled, cestaTvaru(v.soubor)].filter(f => f && fs.existsSync(f)).map(f => [f, fs.readFileSync(f)] as [string, Buffer]) })) as Snimek;
    out.row = store.produktyRows().find(one => one.kod === kod);
    return out;
  };
  const obnov = (sn: Snimek, kontrolaSnimku: import('./kontrola').ZkKontrolaAi) => {
    for (const z of sn) {
      for (const [f, data] of z.soubory) fs.writeFileSync(f, data);
      store.zapisVykresleni(z.v);
      prenesNaDalsi(kod, z.v.cast, hlavni);
    }
    const ted = store.produktyRows().find(one => one.kod === kod);
    if (ted && sn.row) store.zapisProdukt({ ...ted, meritko: sn.row.meritko, casti: (ted.casti ?? []).map((c, i) => ({ ...c, vzorekCm: sn.row!.casti?.[i]?.vzorekCm ?? c.vzorekCm })) });
    const k2 = { ...kontrolaSnimku, kdy: new Date().toISOString() };
    kontrola.ulozKontrolu(kod, k2);
    return k2;
  };
  const mimoMeritko = (m: { pomer: number }) => m.pomer > 1.35 || m.pomer < 1 / 1.35;
  /* Méně motivů na modelu než na fotce = vzor moc velký → menší dlaždice (zdarma, i „Bez AI") */
  const opravMeritko = async (meritka: NonNullable<typeof k.meritka>, jenVzorek: boolean): Promise<Set<number>> => {
    const hotovo = new Set<number>();
    for (const m of meritka) {
      if (!mimoMeritko(m)) continue;
      const v = naHlavni().find(one => one.cast === m.cast);
      if (!v || (jenVzorek && v.model !== 'vzorek')) continue;
      const ted = store.produktyRows().find(one => one.kod === kod);
      const kus = !ted ? null : m.cast < 0 ? ted : ted.casti?.[m.cast];
      if (!ted || !kus || druhKusu(kus.typ as ZkVrstvaTyp, kus.varianta) === 'ksandy' || !kus.vzorek) continue;
      if (v.model === 'vzorek') {
        const pomer = Math.max(0.2, Math.min(5, m.pomer));
        if (m.cast < 0) store.zapisProdukt({ ...ted, meritko: Math.max(0.15, Math.min(4, (ted.meritko ?? 1) * pomer)) });
        else store.zapisProdukt({ ...ted, casti: (ted.casti ?? []).map((c, i) => (i === m.cast ? { ...c, vzorekCm: Math.max(0.2, (c.vzorekCm || 2.8) * pomer) } : c)) });
      }
      try { await vykresliKus(kod, m.cast, hlavni, { nahradit: true, zpusob: 'vzorek' }); hotovo.add(m.cast); } catch { /* zůstává */ }
    }
    return hotovo;
  };

  /* 1. Vzor kreslený šablonou s látkou má špatnou velikost → opraví se měřítko */
  let pred = snimek();
  const meritkem = await opravMeritko(k.meritka ?? [], true);
  /* 2. Ostatní výtky: AI kus nakreslí znovu s nimi v zadání (jen když se smí platit) */
  let znovu = meritkem.size;
  if (!bezAi && k.oprava) {
    for (const cast of kontrola.kusySProblemem(row, k)) {
      if (meritkem.has(cast)) continue;
      const kus = cast < 0 ? row : row.casti?.[cast];
      if (!kus || druhKusu(kus.typ as ZkVrstvaTyp, kus.varianta) === 'ksandy') continue;
      /*
       * Způsob, který člověk vybral („vzorek z fotky, bez AI", „z fotky"),
       * platí i pro opravu po kontrole (Patrik, 20. 12.: REGBS a REGBS2 —
       * „regaty to pořád nezvládá"). Oprava je přepsala na kresbu AI
       * a zůstala, když ji kontrola hodnotila o chlup líp.
       */
      const zvoleny = store.zpusob(kod, cast);
      if (zvoleny && zvoleny !== 'ai') continue;
      /* Regata kreslená z fotky nebo vzorkem bez AI zůstává bez AI i po kontrole */
      if (druhKusu(kus.typ as ZkVrstvaTyp, kus.varianta) === 'regata' && zpusobKresleni(kod, cast, 'regata', !!kus.vzorek) !== 'ai') continue;
      try {
        await vykresliKus(kod, cast, hlavni, { nahradit: true, oprava: k.oprava, zpusob: 'ai' });
        znovu += 1;
      } catch { /* pokus nevyšel — zůstává původní */ }
    }
  }
  if (!znovu) return k;
  let druha = await zkontroluj();
  if (druha.skore < k.skore) { k = obnov(pred, k); druha = k; } else k = druha;
  if (k.sedi) return k;
  /*
   * 3. AI ani na druhý pokus netrefila velikost vzoru (drobný vzor kreslí
   * větší): kus se nakreslí šablonou s látkou z fotky, jejíž velikost
   * se změřila — a když i ta nesedí, opraví se měřítkem.
   */
  const zbyva = (k.meritka ?? []).filter(m => mimoMeritko(m) && naHlavni().find(one => one.cast === m.cast)?.model !== 'vzorek');
  if (!zbyva.length) return k;
  pred = snimek();
  const vzorkem = await opravMeritko(zbyva, false);
  if (!vzorkem.size) return k;
  let treti = await zkontroluj();
  if (!treti.sedi && treti.meritka?.some(m => vzorkem.has(m.cast) && mimoMeritko(m))) {
    await opravMeritko(treti.meritka.filter(m => vzorkem.has(m.cast)), true);
    treti = await zkontroluj();
  }
  if (treti.skore < k.skore) return obnov(pred, k);
  return treti;
}

/**
 * Schválení nebo zamítnutí produktu — všech jeho kreseb na všech
 * postavách naráz (přenesené jsou z jedné kresby, posuzují se spolu).
 */
export function nastavStavProduktu(kod: string, stav: 'schvaleno' | 'zamitnuto' | 'hotovo'): number {
  let n = 0;
  for (const v of store.vykresleni(kod)) {
    if (!v.soubor) continue;
    store.nastavStavVykresleni(v.kod, v.cast, v.postava, stav);
    n += 1;
  }
  return n;
}

/** Stav kresby produktu pro mřížku: podle hlavního kusu na hlavní postavě. */
export function stavKresby(kod: string, proVek?: ZkVek[]): { stav: 'zadne' | 'hotovo' | 'nesedi' | 'schvaleno' | 'zamitnuto'; potiz: string; zFotky: boolean; zdroj: ZkZdrojKresby } {
  const hlavni = hlavniPostava(proVek);
  const rows = store.vykresleni(kod).filter(one => one.cast === -1 && one.soubor);
  const v = rows.find(one => one.postava === hlavni) ?? rows[0];
  if (!v) return { stav: 'zadne', potiz: '', zFotky: false, zdroj: '' };
  const zdroj: ZkZdrojKresby = v.model === 'fotka' || v.model === 'izolace' || v.model === 'vzorek' || v.model === 'lem' || v.model === 'uplet' ? v.model
    : String(v.model).startsWith('samostatny') ? 'samostatny' : String(v.model).startsWith('dvojice') ? 'dvojice' : 'ai';
  return { stav: v.stav as 'hotovo' | 'nesedi' | 'schvaleno' | 'zamitnuto', potiz: v.potiz, zFotky: zdroj === 'fotka' || zdroj === 'izolace' || zdroj === 'samostatny' || zdroj === 'dvojice', zdroj };
}

/* ------------------------------------------------------- schvalování */

/**
 * Produkt na modelu tak, jak ho uvidí zákazník — složený tady, zadarmo.
 *
 * Patrik (25. 11.): „zaměř se i na UI/UX práce s katalogem a postupným
 * vygenerováním a schválením každého produktu". Schvaluje se podle toho,
 * jak kus vypadá **na modelu** (šablona + látka z fotky ve změřeném
 * měřítku, nebo vykreslení od AI, když je), ne podle dlaždice vzorku.
 * Výřez je kolem kusu (kravata od límce po pas, motýlek s krkem), ať jsou
 * vidět detaily vzoru.
 */
export function nahledProduktu(kod: string, postavaId?: string, vyska = 560): { obraz: string; postava: string; vykresleno: boolean } {
  const row = store.produktyRows().find(one => one.kod === kod);
  if (!row || !row.typ) throw new Error('Produkt nemá zařazení v kabině.');
  const proVek = proKabinu(1000, true, true).find(one => one.kod === kod)?.proVek;
  /* „vek:dite" — hlavní postava daného věku (set pro tátu a syna v okně ukazuje oba) */
  if (postavaId && postavaId.startsWith('vek:')) postavaId = hlavniPostava([postavaId.slice(4) as ZkVek]) ?? undefined;
  const postava = postavaId && store.postava(postavaId)?.hotovo ? postavaId
    : postavyPro(proVek)[0] ?? store.postavy().find(one => one.hotovo)?.id;
  const p = postava ? store.postava(postava) : null;
  if (!p || !postava) throw new Error('Žádná postava není nakreslená — nejdřív Vizuály.');
  const naCm = (p.podrazka - p.temeno) / Math.max(40, p.vyskaCm);
  const kusy = [
    { cast: -1, typ: row.typ as ZkVrstvaTyp, varianta: row.varianta, hex: row.hex, vzorek: row.vzorek, vzorekCm: row.vzorekCm },
    ...(row.casti ?? []).map((c, i) => ({ cast: i, ...c }))
  ];
  /* Set pro tátu a syna: na dítěti kusy dětského setu (menší motýlek), na dospělém pánského */
  const dvojice = dvojiceSady(kod);
  const protejsek = dvojice ? store.produktyRows().find(one => one.kod === (p.vek === 'dospely' ? dvojice.dospely : dvojice.dite)) : undefined;
  if (protejsek) {
    for (const k of kusy) {
      const j = kusDvojice(protejsek.kod, k.typ, k.cast, row.typ);
      const z = j == null ? null : j < 0 ? protejsek : protejsek.casti?.[j];
      if (z) Object.assign(k, { varianta: z.varianta, hex: z.hex, vzorek: z.vzorek, vzorekCm: z.vzorekCm });
    }
  }
  /* Kapesníček sady bez látky: z látky motýlku (bývá stejná), ne šedý */
  const motylekSady = kusy.find(one => one.cast >= 0 && one.typ === 'kravata' && (one.vzorek || one.hex));
  for (const k of kusy) {
    if (k.cast >= 0 && k.typ === 'kapesnicek' && !k.vzorek && !k.hex && motylekSady) Object.assign(k, { hex: motylekSady.hex, vzorek: motylekSady.vzorek, vzorekCm: motylekSady.vzorekCm });
  }
  /*
   * Patrik (3. 12.): „set s kapesníčkem se zobrazuje přes sako… na modelu
   * by mělo být zobrazení s/bez saka a podle toho vidět nebo ne". Jako
   * v kabině: kšandy jsou pod sakem (bez saka vidět), kapesníček jen
   * v saku, motýlek vždy nahoře. Sada s kšandami i kapesníčkem se proto
   * v náhledu ukáže dvakrát vedle sebe — bez saka a se sakem.
   */
  const scena = kulisa(postava, false, p.sirka, p.vyska);
  if (!scena) throw new Error('Postava nemá základ.');
  const kde = new Uint8Array(p.sirka * p.vyska);
  let vykresleno = false;
  const hotova = store.vykresleni(kod).filter(one => one.postava === postava && (one.stav === 'hotovo' || one.stav === 'schvaleno'));
  const poradi = (t: string, v = '') => (t === 'ksandy' ? 0 : t === 'kapesnicek' ? 3 : t === 'kravata' && v.startsWith('motylek') ? 2 : 1);
  /*
   * Patrik (18. 12.): výsledek „nepřesný" — v okně kontroly byl náhled
   * složený v rozlišení postavy (motýlek ~100 bodů) a okno ho zvětšilo
   * třikrát až čtyřikrát, takže i dobrá kresba vypadala rozmazaně. Kresby
   * se ukládají ve dvojnásobném rozlišení (MERITKO) — náhled se teď skládá
   * v něm, jen pro výřez kolem výrobku. Tak vypadá i v kabině (plátno 2×).
   */
  const sKusy: { k: (typeof kusy)[number]; sablona: Obraz; v?: store.ZkVykresleniRow }[] = [];
  for (const k of [...kusy].sort((a, b) => poradi(a.typ, a.varianta) - poradi(b.typ, b.varianta))) {
    const sablona = sablonaKusu(postava, k.typ, k.varianta, kod, k.cast);
    if (!sablona) continue;
    for (let i = 0; i < kde.length; i++) if (sablona.body[i * 4 + 3] > 8) kde[i] = 255;
    const v = hotova.find(one => one.cast === k.cast && one.varianta === k.varianta && one.soubor && fs.existsSync(one.soubor));
    sKusy.push({ k, sablona, v });
  }
  const o = px.okraje(kde, p.sirka, p.vyska);
  if (!o.w) throw new Error('Postava nemá šablonu pro tenhle kus — překresli šablony ve Vizuálech.');
  /* Výřez: kus s okrajem, aspoň 22 cm na šířku, poměr 3 : 4 */
  const okraj = 3 * naCm;
  let w = Math.max(o.w + 2 * okraj, 22 * naCm); let h = Math.max(o.h + 2 * okraj, w * 4 / 3);
  w = Math.max(w, h * 3 / 4);
  w = Math.min(w, p.sirka); h = Math.min(h, p.vyska);
  const x = Math.max(0, Math.min(p.sirka - w, o.x + o.w / 2 - w / 2));
  const y = Math.max(0, Math.min(p.vyska - h, o.y + o.h / 2 - h / 2));
  const r0 = { x: Math.round(x), y: Math.round(y), w: Math.round(w), h: Math.round(h) };
  const M = MERITKO;
  const W2 = r0.w * M; const H2 = r0.h * M;
  /* Vrstva přes celou postavu → výřez zvětšený na M× */
  const doVyrezu = (obraz: Obraz) => px.prevzorkuj(px.vyrizniObdelnik(obraz, r0), W2, H2);
  const vrstvyKusu: { typ: string; motylek: boolean; obrazy: Obraz[] }[] = [];
  for (const { k, sablona, v } of sKusy) {
    const obrazy: Obraz[] = [];
    if (v) {
      /* Kresba je uložená v M× — do výřezu bez zmenšení */
      const velka = nacti(fs.readFileSync(v.soubor));
      const kus = velka.sirka === v.w * M && velka.vyska === v.h * M ? velka : px.prevzorkuj(velka, v.w * M, v.h * M);
      obrazy.push(px.vlozObdelnik(novyObraz(W2, H2), kus, { x: (v.x - r0.x) * M, y: (v.y - r0.y) * M, w: v.w * M, h: v.h * M }));
      vykresleno = true;
    } else {
      obrazy.push(doVyrezu(oblecVzorkem(sablona, k, row.meritko ?? 1, naCm)));
      const kov = nactKovBezpecne(postava, k.typ, k.varianta);
      if (kov) obrazy.push(doVyrezu(kov));
    }
    /* Čára ořezu (kapesníček zastrčený pod klopou) — jako v kabině, kresba se nemění */
    const cara = k.typ === 'kapesnicek' ? orezKapesnicku(postava) : null;
    if (cara) for (const o of obrazy) orizniKapesnicek(o, cara, p.sirka, p.vyska, r0.x, r0.y, M);
    vrstvyKusu.push({ typ: k.typ, motylek: k.typ === 'kravata' && k.varianta.startsWith('motylek'), obrazy });
  }
  const sKapesnickem = vrstvyKusu.some(one => one.typ === 'kapesnicek');
  const sKsandami = vrstvyKusu.some(one => one.typ === 'ksandy');
  const sako = sKapesnickem ? nactiVrstvu(postava, 'sako', 'jednoradove') : null;
  const sakoV = sako ? doVyrezu(sako) : null;
  const regata = kusy.some(one => one.typ === 'kravata' && one.varianta === 'regata');
  const vestaPlna = regata ? nactiVrstvu(postava, 'vesta', 'klasicka') : null;
  const vestaV = vestaPlna ? doVyrezu(vestaPlna) : null;
  const scenaV = doVyrezu(scena);
  const scenaS = (sakem: boolean): Obraz => {
    const vrstvy: { obraz: Obraz; hex?: string }[] = [{ obraz: scenaV }];
    let sakoUz = !sakem || !sakoV;
    for (const k of vrstvyKusu) {
      if (!sakem && k.typ === 'kapesnicek') continue;
      if (!sakoUz && (k.typ === 'kapesnicek' || k.motylek)) { vrstvy.push({ obraz: sakoV!, hex: ZK_PODKLAD_HEX.sako }); sakoUz = true; }
      for (const o2 of k.obrazy) vrstvy.push({ obraz: o2 });
    }
    if (!sakoUz && sakoV) vrstvy.push({ obraz: sakoV, hex: ZK_PODKLAD_HEX.sako });
    /* Regata se nosí pod vestou — jako v kabině (vestaKRegate) */
    if (vestaV) vrstvy.push({ obraz: vestaV, hex: ZK_PODKLAD_HEX.vesta });
    return px.slozeni(vrstvy, W2, H2);
  };
  let slozene: Obraz;
  let rw = W2; const rh = H2;
  if (sKsandami && sKapesnickem && sakoV) {
    const a1 = scenaS(false); const a2 = scenaS(true);
    const mezera = Math.round(W2 * 0.03);
    slozene = px.vlozObdelnik(px.vlozObdelnik(novyObraz(W2 * 2 + mezera, H2), a1, { x: 0, y: 0, w: W2, h: H2 }), a2, { x: W2 + mezera, y: 0, w: W2, h: H2 });
    rw = W2 * 2 + mezera;
  } else {
    slozene = scenaS(sKapesnickem);
  }
  /* Velký náhled (okno nad mřížkou) v plném rozlišení výřezu, malý pro mřížku zmenšený */
  const cil = Math.max(200, Math.min(2400, vyska));
  const k = Math.min(1, cil / rh);
  const maly = px.prevzorkuj(slozene, Math.max(1, Math.round(rw * k)), Math.max(1, Math.round(rh * k)));
  for (let i = 0; i < maly.body.length; i += 4) {
    const a = maly.body[i + 3] / 255;
    for (let c = 0; c < 3; c++) maly.body[i + c] = Math.round(maly.body[i + c] * a + 246 * (1 - a));
    maly.body[i + 3] = 255;
  }
  return { obraz: `data:image/png;base64,${uloz(maly).toString('base64')}`, postava, vykresleno };
}

function nactKovBezpecne(postava: string, typ: ZkVrstvaTyp, varianta: string): Obraz | null {
  try { return nactiKov(postava, typ, varianta); } catch { return null; }
}

/* ------------------------------------------------------------- okno */

export interface VykresleniProOkno {
  kod: string; cast: number; postava: string; typ: string; varianta: string;
  stav: string; potiz: string; kdy: string; nahled: string; nazev: string;
}

export function prehled(): VykresleniProOkno[] {
  const nazvy = new Map(proKabinu(1000, true, true).map(one => [one.kod, one.nazev]));
  return store.vykresleni()
    .sort((a, b) => (a.stav === 'hotovo' ? 0 : a.stav === 'nesedi' ? 1 : 2) - (b.stav === 'hotovo' ? 0 : b.stav === 'nesedi' ? 1 : 2)
      || b.kdy.localeCompare(a.kdy))
    .map(v => ({
      kod: v.kod, cast: v.cast, postava: v.postava, typ: v.typ, varianta: v.varianta,
      stav: v.stav, potiz: v.potiz, kdy: v.kdy, nazev: nazvy.get(v.kod) ?? v.kod,
      nahled: v.nahled && fs.existsSync(v.nahled) ? `data:image/png;base64,${fs.readFileSync(v.nahled).toString('base64')}` : ''
    }));
}

export function nastavStav(kod: string, cast: number, postava: string, stav: 'schvaleno' | 'zamitnuto' | 'hotovo'): void {
  store.nastavStavVykresleni(kod, cast, postava, stav);
}

/** Co jde do kabiny: hotové a schválené (zamítnuté a nesedící ne). */
export interface VykresleniDoKabiny { soubor: string; x: number; y: number; w: number; h: number; postava: string; cast: number; varianta: string }

export function doKabiny(): Map<string, VykresleniDoKabiny[]> {
  const out = new Map<string, VykresleniDoKabiny[]>();
  for (const v of store.vykresleni()) {
    if (v.stav !== 'hotovo' && v.stav !== 'schvaleno') continue;
    if (!v.soubor || !fs.existsSync(v.soubor)) continue;
    const seznam = out.get(v.kod) ?? [];
    seznam.push({ soubor: v.soubor, x: v.x, y: v.y, w: v.w, h: v.h, postava: v.postava, cast: v.cast, varianta: v.varianta });
    out.set(v.kod, seznam);
  }
  return out;
}

export const __test = { masekMotylku, kapesnicekSLemem, vzorkemVeVyrezu, vyrez, zkontroluj, paleta, shodaPalet, oblecVzorkem, prizpusobKresbu, klicProKresbu, vyklicuj, zvetsiKolemStredu, dorovnejVelikost, opravPasky };
