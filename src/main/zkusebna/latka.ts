import { kontrolaVzorkuPasku } from './ksandy';
import { Obraz, novyObraz } from './png';
import { pozadiOdKraje, prevzorkuj, zmensi } from './pixely';
import { dlazdiceZRaportu } from './raport';
import { ZkVrstvaTyp, sablonaPro } from '../../shared/zkusebna';

/**
 * Látka z fotek produktu — výběr místa, vyrovnání světla, dlaždice bez švů.
 *
 * ## Proč znovu
 *
 * Revize podkladů (Patrik, 24. 11.) ukázala tři chyby, které dělaly
 * kabinu „kostrbatou":
 *
 *  1. **Kšandy měly vzorek ze spony.** První fotka kšand je detail
 *     klipu, a „největší čtverec bez pozadí" byl kus černého plastu
 *     a chromu. Béžové kšandy pak byly na modelu černobíle pruhované.
 *  2. **Zrcadlení dělalo kaleidoskop.** Dlaždice 2 × 2 ze zrcadlených
 *     kopií navazuje, ale z motýlka s uzlem udělala „oko" a z květin
 *     souměrný ornament, který na látce není.
 *  3. **Lesk a stíny z fotky byly ve vzorku.** Saténový motýlek měl ve
 *     vzorku přechod ze světla do stínu — a na modelu se pak opakoval
 *     jako pruhy, přes skutečné záhyby šablony.
 *
 * ## Jak ted
 *
 *  * Kandidáti se hledají **na všech fotkách** produktu a u kšand
 *    přednostně na pásku: dlouhý rovný pruh produktu, z něj vnitřek
 *    bez kraje. Šířka pásku je známá z katalogu (2,5 / 3,5 / 4 cm),
 *    takže je přesně známé i měřítko.
 *  * U motýlka se bere křídlo, ne střed s uzlem.
 *  * Každý kandidát dostane skóre: barva podle názvu („Béžové kšandy"
 *    nejsou černé), kov a lesk (šedá bez sytosti, ostré světlo), a
 *    nerovnoměrné světlo (záhyby a stíny se poznají podle rozdílu
 *    průměrů velkých bloků — vzor se v bloku zprůměruje, záhyb ne).
 *  * Vybraný výřez se **vyrovná**: nízké frekvence jasu (stín, lesk) se
 *    odečtou, vzor zůstane. Světlo dodá až šablona na modelu.
 *  * Dlaždice bez švů prolnutím s posunutou kopií (ne zrcadlením).
 */

export interface Latka {
  /** Dlaždice, která navazuje na všech stranách. */
  obraz: Obraz;
  /** Kolik centimetrů látky dlaždice na šířku ukazuje. */
  cm: number;
  /** Průměrná barva vybraného výřezu. */
  hex: string;
  /** Jak moc výběru věřit (0–1) — pro okno a pro rozhodnutí o AI. */
  jistota: number;
  /** Co se vybralo, česky (pro okno a zkoušky). */
  popis: string;
  /** Odkud: pořadí fotky a obdélník v jejích bodech. */
  kde: { foto: number; x: number; y: number; w: number; h: number };
}

/* ------------------------------------------------------------- barvy */

export const hexNaRgb = (hex: string): [number, number, number] =>
  [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16)) as [number, number, number];

export function rgbNaHex(rgb: number[]): string {
  return '#' + rgb.map(v => Math.round(Math.max(0, Math.min(255, v))).toString(16).padStart(2, '0')).join('');
}

const bezDiakritiky = (t: string) => String(t || '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();

/*
 * Barvy podle názvu. Pořadí je důležité: „tmavě modrá" se musí poznat
 * dřív než „modrá", „starorůžová" dřív než „růžová".
 */
const BARVY_NAZVU: [RegExp, string][] = [
  [/tmave ?modr|namornick|navy/, '#1f2d4d'],
  [/svetle ?modr|nebesk|baby ?blue/, '#8fb3dc'],
  [/kralovsk|kobalt/, '#2a46b4'],
  [/chrp/, '#5b74c8'],
  [/tyrkys/, '#2fb5b5'],
  [/petrolej/, '#1f5f6b'],
  [/modr/, '#2d4a8c'],
  [/tmave ?sed|antracit|grafit/, '#3e4146'],
  [/svetle ?sed|stribr/, '#b4b7bb'],
  [/sed/, '#76797e'],
  [/cern/, '#1b1b1d'],
  [/bil|ecru|smetan|krem/, '#f1ede3'],
  [/bez|pisk|kava s mlek/, '#d8c9a8'],
  [/bordo|vinov|burgund/, '#5e1f2e'],
  [/cihl|terakot|rezav/, '#b35a34'],
  [/cerven/, '#b3202c'],
  [/starorůž|starorui|staroruz|pudrov/, '#c99a9a'],
  [/svetlounce ?ruzov|blush/, '#f2d9df'],
  [/svetle ?ruzov/, '#f3b6c7'],
  [/malinov/, '#b3204f'],
  [/ruzov|fuchsi/, '#e07fa0'],
  [/levand|lil/, '#b39ad6'],
  [/tmave ?fial|svestk|lilk/, '#4b1f5e'],
  [/fial/, '#7d5a9a'],
  [/mint/, '#9ad5bf'],
  [/smaragd/, '#11806a'],
  [/salvej/, '#9bae95'],
  [/oliv|khaki/, '#6b6b3a'],
  [/lahv|tmave ?zelen/, '#1f4a35'],
  [/svetle ?zelen/, '#9fc79a'],
  [/zelen/, '#3c7a4a'],
  [/horcic/, '#cf9f1c'],
  [/kanar|citron/, '#f2cf1d'],
  [/zlut/, '#e8c21f'],
  [/zlat/, '#c9a548'],
  [/oranz|meruňk|merunk/, '#e07b28'],
  [/broskv|lososov|korál|koral/, '#f0a88a'],
  [/cokolad|tmave ?hned/, '#3f2a1f'],
  [/svetle ?hned/, '#b39a80'],
  [/hned|kavov|karamel/, '#6b4630']
];

/**
 * Barva výrobku podle názvu — jen když je v názvu jedna hlavní barva.
 * U „barevné", „květované", „kostkované" nic: tam název barvu neříká.
 */
export function barvaZNazvu(nazev: string, predVzorem = false): [number, number, number] | null {
  const t = bezDiakritiky(nazev);
  const vzor = /barevn|kvet|kvetin|kostk|kar[oa]|vzor|ornament|paisley|pruh|duh/.exec(t);
  if (vzor) {
    /* Vzor — ale první slovo názvu často pořád říká podkladovou barvu („Bordó … s puntíky") */
    const prvni = t.split(/\s+/)[0] || '';
    for (const [re, hex] of BARVY_NAZVU) if (re.test(prvni)) return hexNaRgb(hex);
    if (!predVzorem) return null;
    /*
     * U kusu sady (jen tam, ať se nemění vzorky výrobků, které sedí)
     * i barva hned před vzorem: „tmavě modrá károvaná kravata" (KPK10).
     * Ne za předložkou — „kravata s cihlovým vzorem" je cihlový vzor,
     * ne cihlová kravata.
     */
    const pred = t.slice(0, vzor.index).split(/\s(?:s|se|a)\s/)[0];
    const kousek = pred;
    let nejPred: { kde: number; hex: string } | null = null;
    for (const [re, hex] of BARVY_NAZVU) {
      const m = re.exec(kousek);
      if (m && (!nejPred || m.index < nejPred.kde)) nejPred = { kde: m.index, hex };
    }
    return nejPred ? hexNaRgb(nejPred.hex) : null;
  }
  /*
   * Jinak barva, o které název mluví **první**: „Světle šedá kravata
   * s tmavě modrými puntíky" je šedá, ne modrá (PKHVB24 se kreslila
   * černá). Při shodě na stejném místě rozhoduje pořadí seznamu.
   */
  let nej: { kde: number; hex: string } | null = null;
  for (const [re, hex] of BARVY_NAZVU) {
    const m = re.exec(t);
    if (m && (!nej || m.index < nej.kde)) nej = { kde: m.index, hex };
  }
  return nej ? hexNaRgb(nej.hex) : null;
}

/**
 * Všechny barvy, o kterých název mluví, v pořadí (bez opakování): „Bílý
 * motýlek s vínově růžovými kvítky" → bílá, bordó, růžová. Pro kabinu
 * — doporučení „ladí barvou" se řídí i barvou vzoru, ne jen podkladem.
 * Delší výraz má přednost („tmavě modrá" nezapočítá ještě „modrou").
 */
export function barvyZNazvu(nazev: string): string[] {
  let t = bezDiakritiky(nazev);
  const nalez: { kde: number; hex: string }[] = [];
  for (const [re, hex] of BARVY_NAZVU) {
    const g = new RegExp(re.source, 'g');
    let m: RegExpExecArray | null;
    while ((m = g.exec(t))) {
      nalez.push({ kde: m.index, hex });
      /* Nalezené slovo se zakryje, ať ho kratší výraz nenajde znovu */
      t = t.slice(0, m.index) + ' '.repeat(m[0].length) + t.slice(m.index + m[0].length);
      if (!m[0].length) g.lastIndex += 1;
    }
  }
  return [...new Set(nalez.sort((a, b) => a.kde - b.kde).map(one => one.hex))];
}

/** Původní výběr barvy z názvu — jen pro srovnání v testech. */
export function barvaZNazvuPodlePoradi(nazev: string): [number, number, number] | null {
  const t = bezDiakritiky(nazev);
  if (/barevn|kvet|kvetin|kostk|kar[oa]|vzor|ornament|paisley|pruh|duh/.test(t)) {
    const prvni = t.split(/\s+/)[0] || '';
    for (const [re, hex] of BARVY_NAZVU) if (re.test(prvni)) return hexNaRgb(hex);
    return null;
  }
  for (const [re, hex] of BARVY_NAZVU) if (re.test(t)) return hexNaRgb(hex);
  return null;
}

/** Rozdíl barev přibližně tak, jak ho vidí oko (vážené RGB, „redmean"). */
export function rozdilBarev(a: number[], b: number[]): number {
  const r = (a[0] + b[0]) / 2;
  const dr = a[0] - b[0]; const dg = a[1] - b[1]; const db = a[2] - b[2];
  return Math.sqrt((2 + r / 256) * dr * dr + 4 * dg * dg + (2 + (255 - r) / 256) * db * db);
}

/* ---------------------------------------------------------- pomůcky */

const VAHA_CELKU = 200;

/*
 * Výběr podle celku jen u kravat, které vzor opravdu mají. U jednobarevné
 * saténové kravaty by „nejpodobnější celku" byl kus se záhybem a lesklými
 * pruhy, protože celá svinutá kravata na fotce je samý záhyb — na modelu
 * by vypadal jako vzor. Pozná se z názvu: vzor, pruhy, puntíky, květy,
 * nebo motiv velkými písmeny („… kravata PLAMEŇÁK").
 */
export function maVzorPodleNazvu(nazev: string): boolean {
  const n = String(nazev ?? '').trim();
  /* Bez názvu se nedá poznat — zůstane původní výběr (nejrovnější kus látky) */
  if (!n) return false;
  if (/\p{Lu}{3,}/u.test(n.replace(/\b(MINI|SET|XXL|XL)\b/g, ''))) return true;
  return /vzor|kvet|kvit|list|aplikac|pruh|proužk|prouzk|puntik|teck|motiv|kostk|kar[oa]|paisley|ornament|srd[ií]?c|geometr|ctver|kasmir|zakar|vysiv|potisk|ptak|zvir|lod/.test(bezDiakritiky(n));
}

/** Hrubý histogram barev (4×4×4) — celé fotky bez pozadí, nebo jen obdélníku. */
function histogram(o: Obraz, r: { x: number; y: number; w: number; h: number } | null, pozadi: Uint8Array | null): Float64Array {
  const h = new Float64Array(64);
  const x0 = r ? r.x : 0; const y0 = r ? r.y : 0;
  const x1 = r ? r.x + r.w : o.sirka; const y1 = r ? r.y + r.h : o.vyska;
  let n = 0;
  const krok = r ? 1 : 2;
  for (let y = y0; y < y1; y += krok) {
    for (let x = x0; x < x1; x += krok) {
      const i = y * o.sirka + x;
      if (pozadi && pozadi[i]) continue;
      const k = i * 4;
      h[((o.body[k] >> 6) << 4) | ((o.body[k + 1] >> 6) << 2) | (o.body[k + 2] >> 6)] += 1;
      n += 1;
    }
  }
  if (n) for (let i = 0; i < 64; i++) h[i] /= n;
  return h;
}

function rozdilHistogramu(a: Float64Array, b: Float64Array): number {
  let s = 0;
  for (let i = 0; i < 64; i++) s += Math.abs(a[i] - b[i]);
  return s;
}

interface Obd { x: number; y: number; w: number; h: number }

function vyrizni(o: Obraz, r: Obd): Obraz {
  const out = novyObraz(r.w, r.h);
  for (let y = 0; y < r.h; y++) {
    const z = ((r.y + y) * o.sirka + r.x) * 4;
    out.body.set(o.body.subarray(z, z + r.w * 4), y * r.w * 4);
  }
  return out;
}

function prumernaBarva(o: Obraz): [number, number, number] {
  let r = 0; let g = 0; let b = 0;
  const n = o.sirka * o.vyska;
  for (let i = 0; i < o.body.length; i += 4) { r += o.body[i]; g += o.body[i + 1]; b += o.body[i + 2]; }
  return [r / n, g / n, b / n];
}

/** Integrální obraz masky — kolik pozadí je v obdélníku, za konstantní čas. */
function integral(maska: Uint8Array, sirka: number, vyska: number): Int32Array {
  const I = new Int32Array((sirka + 1) * (vyska + 1));
  for (let y = 0; y < vyska; y++) {
    let radek = 0;
    for (let x = 0; x < sirka; x++) {
      radek += maska[y * sirka + x] ? 1 : 0;
      I[(y + 1) * (sirka + 1) + x + 1] = I[y * (sirka + 1) + x + 1] + radek;
    }
  }
  return I;
}
const soucet = (I: Int32Array, sirka: number, r: Obd) => {
  const s = sirka + 1;
  return I[(r.y + r.h) * s + r.x + r.w] - I[r.y * s + r.x + r.w] - I[(r.y + r.h) * s + r.x] + I[r.y * s + r.x];
};

/**
 * Hodnocení výřezu — čím menší, tím lepší.
 *
 *  * **barva**: rozdíl od barvy z názvu (když ji název říká),
 *  * **kov**: podíl bodů bez sytosti, které jsou buď velmi světlé, nebo
 *    velmi tmavé — chrom a černý plast spony; u barevného výrobku je to
 *    skoro jistě něco, co látka není,
 *  * **světlo**: rozptyl jasu mezi bloky 4 × 4 — vzor se v bloku
 *    zprůměruje, záhyb nebo lesk ne.
 */
export function hodnoceni(vyrez: Obraz, ocekavana: number[] | null): { skore: number; kov: number; svetlo: number; barva: number } {
  const { sirka, vyska, body } = vyrez;
  let kov = 0;
  const bloky = new Float64Array(16);
  const pocty = new Float64Array(16);
  for (let y = 0; y < vyska; y++) {
    for (let x = 0; x < sirka; x++) {
      const k = (y * sirka + x) * 4;
      const r = body[k]; const g = body[k + 1]; const b = body[k + 2];
      const max = Math.max(r, g, b); const min = Math.min(r, g, b);
      const sytost = max ? (max - min) / max : 0;
      if (sytost < 0.12 && (max > 215 || max < 38)) kov += 1;
      const jas = 0.299 * r + 0.587 * g + 0.114 * b;
      const bi = Math.min(3, Math.floor((y * 4) / vyska)) * 4 + Math.min(3, Math.floor((x * 4) / sirka));
      bloky[bi] += jas; pocty[bi] += 1;
    }
  }
  const n = sirka * vyska;
  let s = 0; let s2 = 0;
  for (let i = 0; i < 16; i++) { const m = bloky[i] / Math.max(1, pocty[i]); s += m; s2 += m * m; }
  const svetlo = Math.sqrt(Math.max(0, s2 / 16 - (s / 16) ** 2));
  const prumer = prumernaBarva(vyrez);
  const barva = ocekavana ? rozdilBarev(prumer, ocekavana) : 0;
  /* Barevný výrobek: kov je cizí. Bílý nebo černý: světlé/tmavé body jsou látka */
  const sedy = ocekavana ? (Math.max(...ocekavana) - Math.min(...ocekavana)) < 40 : false;
  const kovPodil = sedy ? 0 : kov / n;
  return {
    skore: barva * 1.0 + kovPodil * 400 + svetlo * 2.2,
    kov: kovPodil, svetlo, barva
  };
}

/* --------------------------------------------------------- kandidáti */

interface Kandidat { foto: number; r: Obd; cmNaBod: number; popis: string; bonus: number; skupina?: string; sirkaPasku?: number }

/**
 * List regaty na fotce (Patrik, 7. 12.: REGBS2 „to nezvládá vzor
 * správně"). Obecné čtverce látky vyhrávaly v uzlu (věžička skladů — na
 * modelu pak „cihlová zeď") nebo na košili. Regata na figuríně i na
 * plocho má list uprostřed fotky pod uzlem: v pruhu 42–88 % výšky se po
 * řádcích změří úsek kolem středu, který má barvu jako střed. Čtverec se
 * vezme tam, kde je list nejširší a nejrovnější. Měřítko podle šířky
 * listu (šablona regaty: nejširší místo 0,86 × šířka varianty).
 */
export function listRegaty(m: Obraz, R = Math.max(4, Math.round(m.sirka / 60))): { r: Obd; sirka: number } | null {
  const W = m.sirka; const H = m.vyska;
  if (W < 120 || H < 120) return null;
  /* Průměrná barva okolí bodu (okno 9 × 9) přes integrální obraz — jemný vzor se slije */
  const I = [new Float64Array((W + 1) * (H + 1)), new Float64Array((W + 1) * (H + 1)), new Float64Array((W + 1) * (H + 1))];
  for (let y = 0; y < H; y++) {
    const rs = [0, 0, 0];
    for (let x = 0; x < W; x++) {
      const k = (y * W + x) * 4;
      for (let c = 0; c < 3; c++) {
        rs[c] += m.body[k + c];
        I[c][(y + 1) * (W + 1) + x + 1] = I[c][y * (W + 1) + x + 1] + rs[c];
      }
    }
  }
  const barva = (x: number, y: number): number[] => {
    const x0 = Math.max(0, x - R); const y0 = Math.max(0, y - R); const x1 = Math.min(W, x + R + 1); const y1 = Math.min(H, y + R + 1);
    const n = (x1 - x0) * (y1 - y0);
    return I.map(t => (t[y1 * (W + 1) + x1] - t[y0 * (W + 1) + x1] - t[y1 * (W + 1) + x0] + t[y0 * (W + 1) + x0]) / n);
  };
  /* Figurína nebývá přesně uprostřed (REGBS2) — zkusí se pár sloupců kolem středu, vyhraje ten s nejdelším listem */
  const projdi = (cx: number) => {
    const out: { y: number; l: number; r: number }[] = [];
    for (let y = Math.round(H * 0.42); y <= Math.round(H * 0.88); y += 2) {
      const ref = barva(cx, y);
      let l = cx; let r = cx;
      while (l > 2 && rozdilBarev(barva(l - 2, y), ref) < 48) l -= 2;
      while (r < W - 3 && rozdilBarev(barva(r + 2, y), ref) < 48) r += 2;
      const w = r - l;
      if (w < W * 0.035 || w > W * 0.3) continue;
      if (Math.abs((l + r) / 2 - cx) > W * 0.06) continue;
      out.push({ y, l, r });
    }
    return out;
  };
  let radky: { y: number; l: number; r: number }[] = [];
  for (const q of [0.5, 0.46, 0.54, 0.42, 0.58]) {
    const r = projdi(Math.round(W * q));
    if (r.length > radky.length) radky = r;
  }
  if (radky.length < 15) return null;
  const sirkaMax = Math.max(...radky.map(one => one.r - one.l));
  /* Čtverec uvnitř listu: kolem každého řádku největší strana, která se vejde do sousedních řádků */
  let nej: { r: Obd; s: number } | null = null;
  const podle = new Map(radky.map(one => [one.y, one]));
  for (const one of radky) {
    let s = Math.round((one.r - one.l) * 0.72);
    for (let pokus = 0; pokus < 6 && s >= 16; pokus++) {
      let l = -Infinity; let r = Infinity; let cele = true;
      for (let y = one.y - (s >> 1); y <= one.y + (s >> 1); y += 2) {
        const yy = y - ((y - one.y) % 2 + 2) % 2;
        const rr = podle.get(yy);
        if (!rr) { cele = false; break; }
        l = Math.max(l, rr.l); r = Math.min(r, rr.r);
      }
      if (cele && r - l >= s) {
        if (!nej || s > nej.s) nej = { r: { x: Math.round((l + r) / 2 - s / 2), y: one.y - (s >> 1), w: s, h: s }, s };
        break;
      }
      s = Math.round(s * 0.85);
    }
  }
  /* Malý čtverec je spíš kus kapesníčku nebo vzoru než list (REGVL06: fotka kapesníčku) */
  if (!nej || nej.s < Math.max(16, W * 0.07)) return null;
  return { r: nej.r, sirka: sirkaMax };
}

/*
 * Fotka s modelem (košile, sako, interiér) je pro výřez látky horší než
 * produktová na bílém: obrys výrobku na ní nejde poznat a „pásek" se
 * snadno najde v rukávu. Pozná se podle toho, kolik je na ní pozadí.
 */
const POKUTA_FOTKY_S_MODELEM = 60;

/**
 * Pásky kšand: sloupce (nebo řádky), kde je produkt v dlouhém souvislém
 * úseku. Vedle sebe ležící takové sloupce tvoří pásek; jeho šířka je
 * šířka kšand z katalogu, a tím je dané měřítko.
 */
function pasky(maska: Uint8Array, sirka: number, vyska: number, sirkaCm: number, otoceno: boolean): { r: Obd; sirkaPasku: number; kratky?: boolean }[] {
  const W = otoceno ? vyska : sirka;
  const H = otoceno ? sirka : vyska;
  const je = (x: number, y: number) => (otoceno ? maska[x * sirka + y] : maska[y * sirka + x]) !== 0;
  /* Nejdelší souvislý úsek produktu v každém sloupci */
  const delka = new Int32Array(W); const od = new Int32Array(W);
  for (let x = 0; x < W; x++) {
    let nej = 0; let nejOd = 0; let ted = 0; let tedOd = 0;
    for (let y = 0; y < H; y++) {
      if (je(x, y)) { if (!ted) tedOd = y; ted += 1; if (ted > nej) { nej = ted; nejOd = tedOd; } } else ted = 0;
    }
    delka[x] = nej; od[x] = nejOd;
  }
  const prah = H * 0.35;
  const out: { r: Obd; sirkaPasku: number; kratky?: boolean }[] = [];
  let x = 0;
  while (x < W) {
    if (delka[x] < prah) { x += 1; continue; }
    let x2 = x;
    while (x2 + 1 < W && delka[x2 + 1] >= prah) x2 += 1;
    /*
     * Jádro pásku: sloupce, které jdou skoro celou jeho délkou. Kraje pásu
     * bývají „zakousnuté" motýlkem nebo očkem spony a jejich kratší úsek
     * by pásek zkrátil pod práh.
     */
    const pasDelka = Math.max(...Array.from(delka.subarray(x, x2 + 1)));
    const pasX = x2;
    while (x <= x2 && delka[x] < pasDelka * 0.8) x += 1;
    while (x2 >= x && delka[x2] < pasDelka * 0.8) x2 -= 1;
    if (x2 < x) { x = pasX + 1; continue; }
    const sirkaPasku = x2 - x + 1;
    /* Pásek je úzký proti své délce — široký blok je jiný kus (motýlek, krabička) */
    const delkaPasku = Math.min(...Array.from(delka.subarray(x, x2 + 1)));
    if (sirkaPasku >= 6 && sirkaPasku * 4.5 < delkaPasku) {
      const y0 = Math.max(...Array.from(od.subarray(x, x2 + 1)));
      const y1 = Math.min(...Array.from({ length: sirkaPasku }, (_, i) => od[x + i] + delka[x + i]));
      /* Vnitřek pásku: bez prošitého kraje */
      const okraj = Math.max(1, Math.round(sirkaPasku * 0.15));
      const sirkaVyrezu = sirkaPasku - 2 * okraj;
      /*
       * Dvě výšky výřezu: delší (víc vzoru) a čtvercový — mezi motýlkem
       * a koženým poutkem bývá čistého pásku jen kousek (LXS120V89).
       */
      for (const pomer of [2.2, 1.1]) {
        const vyska2 = Math.min(y1 - y0, Math.round(sirkaVyrezu * pomer));
        if (sirkaVyrezu < 4 || vyska2 < sirkaVyrezu) continue;
        /* Několik poloh podél pásku — vybere se ta s nejrovnějším světlem a bez motýlka */
        const kroku = pomer > 2 ? 6 : 10;
        for (let k = 0; k < kroku; k++) {
          const y = Math.round(y0 + ((y1 - y0 - vyska2) * (k + 0.5)) / kroku);
          const r = { x: x + okraj, y, w: sirkaVyrezu, h: vyska2 };
          out.push({ r: otoceno ? { x: r.y, y: r.x, w: r.h, h: r.w } : r, sirkaPasku, kratky: pomer < 2 });
        }
      }
    }
    x = pasX + 1;
  }
  void sirkaCm;
  return out;
}

/** Je pásek osamocený? Těsně vedle něj má být pozadí — jinak je přes něj motýlek. */
function osamoceny(maska: Uint8Array, sirka: number, r: Obd, svisle: boolean, sirkaPasku: number): boolean {
  const odstup = Math.max(2, Math.round(sirkaPasku * 0.3)) + Math.round(sirkaPasku * 0.15);
  let venku = 0; let n = 0;
  if (svisle) {
    for (let y = r.y; y < r.y + r.h; y++) {
      for (const x of [r.x - odstup, r.x + r.w - 1 + odstup]) {
        if (x < 0 || x >= sirka) continue;
        n += 1; if (!maska[y * sirka + x]) venku += 1;
      }
    }
  } else {
    for (let x = r.x; x < r.x + r.w; x++) {
      for (const y of [r.y - odstup, r.y + r.h - 1 + odstup]) {
        if (y < 0 || y * sirka >= maska.length) continue;
        n += 1; if (!maska[y * sirka + x]) venku += 1;
      }
    }
  }
  return n > 0 && venku / n > 0.8;
}

/**
 * Najde látku pro kus na fotkách.
 *
 * `fotky` v plném rozlišení, `nazev` kvůli barvě, `ignoruj` = obdélníky
 * (v dílech fotky), kde látka hledaného kusu není — u sady pásky kšand,
 * když se hledá motýlek.
 */
export function najdiLatku(
  fotky: Obraz[],
  typ: ZkVrstvaTyp | '',
  varianta: string,
  nazev: string,
  moznosti: { barva?: number[] | null; jenKus?: 'motylek' | 'pasek'; prisne?: boolean } = {}
): Latka | null {
  const ocekavana = moznosti.barva !== undefined ? moznosti.barva : barvaZNazvu(nazev);
  const motylek = typ === 'kravata' && varianta.startsWith('motylek');
  const ksandy = typ === 'ksandy';
  const kandidati: Kandidat[] = [];
  const mensi: Obraz[] = [];
  const masky: Uint8Array[] = [];
  /*
   * Kravata (ne motýlek, ne kšandy): látka se bere jako čtverec, který
   * barvami nejvíc odpovídá celé kravatě na fotce. Dřív vyhrával nejrovnější
   * kus — u kravaty s plameňáky, srdíčky, pruhy nebo velkými květy to byl
   * kus podkladu bez motivu a na modelu byla jednobarevná (kontrola kabiny
   * 5. 12.: PKT03, PKV03, PKV04, PKV02).
   */
  const podleCelku = typ === 'kravata' && !motylek && !moznosti.jenKus && maVzorPodleNazvu(nazev);
  const histogramy: (Float64Array | null)[] = [];

  fotky.forEach((foto, fi) => {
    const m = zmensi(foto, Math.max(1, Math.round(foto.sirka / 600)));
    mensi.push(m);
    const pozadi = pozadiOdKraje(m, 26, podleCelku ? 60 : 0);
    const maska = new Uint8Array(pozadi.length);
    for (let i = 0; i < maska.length; i++) maska[i] = pozadi[i] ? 0 : 255;
    masky.push(maska);
    const I = integral(pozadi, m.sirka, m.vyska);
    histogramy.push(podleCelku ? histogram(m, null, pozadi) : null);
    let pozadiPodil = 0;
    for (let i = 0; i < pozadi.length; i++) if (pozadi[i]) pozadiPodil += 1;
    pozadiPodil /= pozadi.length;
    const pokutaFotky = pozadiPodil < 0.3 ? POKUTA_FOTKY_S_MODELEM : 0;
    const pocatek = kandidati.length;
    const bezPozadi = (r: Obd) => soucet(I, m.sirka, r) / (r.w * r.h) <= 0.01;

    /*
     * Maska barvy z názvu: na fotce s modelem nebo u sady, kde je motýlek
     * jiné barvy, odliší pásek kšand od košile a od motýlka líp než
     * obrys výrobku (pásek na košili obrys nemá).
     */
    const barevna = ocekavana ? (() => {
      const b = new Uint8Array(maska.length);
      for (let i = 0; i < b.length; i++) {
        const k = i * 4;
        b[i] = rozdilBarev([m.body[k], m.body[k + 1], m.body[k + 2]], ocekavana) < 95 ? 255 : 0;
      }
      return b;
    })() : null;

    /* Regata: list pod uzlem, ne uzel ani košile */
    if (typ === 'kravata' && varianta === 'regata' && !moznosti.jenKus) {
      const list = listRegaty(m);
      const sab = sablonaPro('kravata', 'regata');
      if (list && sab) kandidati.push({ foto: fi, r: list.r, cmNaBod: (sab.sirkaCm * 0.86) / list.sirka, popis: 'list regaty', bonus: -120 + pokutaFotky * 0.5 + fi * 12 });
    }

    /* Kšandy: pásek */
    if ((ksandy && moznosti.jenKus !== 'motylek') || moznosti.jenKus === 'pasek') {
      const s = sablonaPro('ksandy', varianta || 'siroke');
      const sirkaCm = s?.sirkaCm ?? 3.5;
      for (const [mm, popis] of [[maska, 'pásek kšand'], [barevna, 'pásek kšand podle barvy']] as [Uint8Array | null, string][]) {
        if (!mm) continue;
        for (const svisle of [true, false]) {
          for (const p of pasky(mm, m.sirka, m.vyska, sirkaCm, !svisle)) {
            if (mm === maska && !bezPozadi(p.r)) continue;
            /*
             * Patrik (2. 12.): vzorky kšand byly kus spony, kožené poutko
             * s nýty nebo mezera mezi pásky. Výřez musí být čistá látka:
             * bez lesku kovu, bez pozadí, rovnoměrný po řádcích i sloupcích.
             */
            if (!kontrolaVzorkuPasku(vyrizni(m, p.r), ocekavana as [number, number, number] | null).ok) continue;
            const sam = osamoceny(mm, m.sirka, p.r, svisle, p.sirkaPasku);
            /* Vodorovný „pásek" bez okolí je skoro vždycky motýlek — kšandy se fotí svisle */
            if (!svisle && !sam) continue;
            kandidati.push({
              foto: fi, r: p.r, cmNaBod: sirkaCm / p.sirkaPasku,
              /* Krátký výřez jen tam, kde dlouhý čistý není; drobný (fotka s modelem z dálky) až nakonec */
              popis, bonus: (sam ? -40 : 25) + (svisle ? 0 : 15) + (p.kratky ? 14 : 0) + (p.sirkaPasku < 16 ? 25 : 0),
              skupina: `${fi}|${popis}|${svisle}|${svisle ? p.r.x : p.r.y}`, sirkaPasku: p.sirkaPasku
            });
          }
        }
      }
    }

    /* Motýlek: křídlo — ne uzel uprostřed, ne pásek kšand, který jde za ním */
    if ((motylek && moznosti.jenKus !== 'pasek') || moznosti.jenKus === 'motylek') {
      const delky = new Int32Array(m.sirka);
      for (let x = 0; x < m.sirka; x++) {
        let ted = 0; let nej = 0;
        for (let y = 0; y < m.vyska; y++) { if (maska[y * m.sirka + x]) { ted += 1; nej = Math.max(nej, ted); } else ted = 0; }
        delky[x] = nej;
      }
      const pasekSloupec = (x: number) => delky[x] > m.vyska * 0.5;
      const sirkaRadku = (y: number) => {
        let n = 0;
        for (let x = 0; x < m.sirka; x++) if (maska[y * m.sirka + x] && !pasekSloupec(x)) n += 1;
        return n;
      };
      let nejSirsi = 0; let radek = -1;
      let yMin = -1; let yMax = -1;
      for (let y = 0; y < m.vyska; y++) {
        const n = sirkaRadku(y);
        if (n > 0) { if (yMin < 0) yMin = y; yMax = y; }
        if (n > nejSirsi) { nejSirsi = n; radek = y; }
      }
      /*
       * Motýlek ležící na kapesníčku (PMKV89, LXS120V89 — Patrik, 6. 12.):
       * nejširší řádek je kapesníček pod ním a látka se brala z něj
       * (bordó medailony místo tmavého úpletu). Když je nejširší místo
       * v dolní části předmětu a nahoře je skoro stejně široký pruh, je
       * motýlek ten nahoře.
       */
      let spodniMez = m.vyska - 1;
      if (radek >= 0 && yMax > yMin) {
        const hranice = Math.round(yMin + (yMax - yMin) * 0.58);
        if (radek > hranice) {
          let nej2 = 0; let r2 = -1;
          for (let y = yMin; y <= hranice; y++) { const n = sirkaRadku(y); if (n > nej2) { nej2 = n; r2 = y; } }
          if (r2 >= 0 && nej2 >= nejSirsi * 0.6) { radek = r2; nejSirsi = nej2; spodniMez = hranice; }
        }
      }
      if (radek >= 0 && nejSirsi > 20) {
        let y0 = radek; let y1 = radek;
        while (y0 > 0 && sirkaRadku(y0 - 1) > nejSirsi * 0.5) y0 -= 1;
        while (y1 < spodniMez && sirkaRadku(y1 + 1) > nejSirsi * 0.5) y1 += 1;
        let x0 = m.sirka; let x1 = -1;
        for (let x = 0; x < m.sirka; x++) if (maska[radek * m.sirka + x]) { x0 = Math.min(x0, x); x1 = x; }
        const w = x1 - x0; const h = y1 - y0;
        if (w > 20 && h > 10) {
          const s = sablonaPro('kravata', varianta.startsWith('motylek') ? varianta : 'motylek');
          const zaklad = Math.round(Math.min(h * 0.45, w * 0.16));
          for (const strana of [zaklad, Math.round(zaklad * 0.75), Math.round(zaklad * 0.55)]) {
            if (strana < 10) continue;
            for (let kde = 0.08; kde <= 0.921; kde += 0.04) {
              /* Uzel uprostřed vynechat */
              if (Math.abs(kde - 0.5) < 0.1) continue;
              for (const vy of [0.4, 0.5, 0.6]) {
                const r = { x: Math.round(x0 + w * kde - strana / 2), y: Math.round(y0 + h * vy - strana / 2), w: strana, h: strana };
                if (r.x < 0 || r.y < 0 || r.x + r.w > m.sirka || r.y + r.h > m.vyska) continue;
                if (!bezPozadi(r)) continue;
                let pasek = 0;
                for (let x = r.x; x < r.x + r.w; x++) if (pasekSloupec(x)) pasek += 1;
                if (pasek > 0) continue;
                kandidati.push({ foto: fi, r, cmNaBod: (s?.sirkaCm ?? 12) / Math.max(1, w), popis: 'křídlo motýlka', bonus: -10 });
              }
            }
          }
        }
      }
    }

    /*
     * Místa podél jednoho pásku: látka je ta barva, kterou má většina
     * z nich. Místo, které se od ní liší (u motýlka, u spony, ve stínu),
     * dostane přirážku — LXS120V89 bral kus pásku s rohem motýlka.
     */
    const skupiny = new Map<string, { k: Kandidat; c: number[] }[]>();
    for (let i = pocatek; i < kandidati.length; i++) {
      const k = kandidati[i];
      if (!k.skupina) continue;
      const list = skupiny.get(k.skupina) ?? [];
      list.push({ k, c: prumernaBarva(vyrizni(m, k.r)) });
      skupiny.set(k.skupina, list);
    }
    /*
     * Pásky kšand jsou dva stejně široké. „Pásek" výrazně užší nebo širší
     * než ostatní na fotce je něco jiného — uzlík motýlka (DST70M39).
     */
    const sirky = [...skupiny.values()].map(list => list[0].k.sirkaPasku ?? 0).filter(Boolean).sort((a, b) => a - b);
    if (sirky.length >= 2) {
      const med = sirky[sirky.length >> 1];
      for (const list of skupiny.values()) {
        const w = list[0].k.sirkaPasku ?? med;
        if (Math.abs(w - med) / med > 0.3) for (const one of list) one.k.bonus += 45;
      }
    }
    for (const list of skupiny.values()) {
      if (list.length < 3) continue;
      const med = [0, 1, 2].map(ch => list.map(one => one.c[ch]).sort((a, b) => a - b)[list.length >> 1]);
      for (const one of list) one.k.bonus += rozdilBarev(one.c, med) * 0.6;
    }
    for (let i = pocatek; i < kandidati.length; i++) kandidati[i].bonus += pokutaFotky;

    /*
     * Obecně: čtverce plně na výrobku, po mřížce. U kšand ne — na detailu
     * spony (první fotka kšand) je „bez pozadí" kůže a kov, ne látka.
     * Když pásek není na žádné fotce, kreslí se úplet v barvě výrobku.
     */
    if (!moznosti.jenKus && !ksandy) {
      const typicky: Record<string, number> = { kravata: 40, ksandy: 30, kapesnicek: 24 };
      const naCm = (typicky[typ] ?? 32) * (m.sirka / 600);
      for (const strana of podleCelku ? [224, 176, 128, 96, 72, 52] : [128, 96, 72, 52, 36]) {
        const krok = Math.max(6, Math.round(strana / 3));
        for (let y = 0; y + strana <= m.vyska; y += krok) {
          for (let x = 0; x + strana <= m.sirka; x += krok) {
            const r = { x, y, w: strana, h: strana };
            if (!bezPozadi(r)) continue;
            kandidati.push({ foto: fi, r, cmNaBod: 1 / naCm, popis: 'čtverec látky', bonus: (ksandy ? 30 : 0) + pokutaFotky });
          }
        }
      }
    }
  });

  if (!kandidati.length) return null;
  /* Ohodnocení — u velkého počtu čtverců jen vzorek, ať to netrvá */
  /* List regaty, když se na některé fotce našel, má přednost před vším ostatním (uzel, košile) */
  const listy = kandidati.filter(one => one.popis === 'list regaty');
  if (listy.length) kandidati.splice(0, kandidati.length, ...listy);
  const vyber = kandidati.length > 400
    ? kandidati.filter((_, i) => i % Math.ceil(kandidati.length / 400) === 0 || kandidati[i].popis !== 'čtverec látky')
    : kandidati;
  let nej: { k: Kandidat; skore: number; h: ReturnType<typeof hodnoceni> } | null = null;
  for (const k of vyber) {
    const h = hodnoceni(vyrizni(mensi[k.foto], k.r), ocekavana);
    /* Srovnává se s první fotkou — to je výrobek; na dalších bývá krabička nebo model */
    const celek = histogramy[0] ?? histogramy[k.foto];
    const odchylka = celek && k.popis === 'čtverec látky' ? rozdilHistogramu(histogram(mensi[k.foto], k.r, null), celek) : 0;
    /* Úplně jiná barva, než říká název (košile místo bordó kšand) — jen když není nic lepšího */
    if (ocekavana && h.barva > 170) { if (!nej) nej = { k, skore: 1e9, h }; continue; }
    /* Větší výřez je lepší — víc vzoru, méně opakování */
    const velikost = -Math.min(30, Math.sqrt(k.r.w * k.r.h) / 4);
    const skore = h.skore + k.bonus + velikost + odchylka * VAHA_CELKU;
    if (!nej || skore < nej.skore) nej = { k, skore, h };
  }
  if (!nej) return null;
  /*
   * Přísně (kus sady s barvou v názvu): když žádný výřez barvě neodpovídá,
   * radši nic — kreslí se pak barva z názvu. Jinak se u sady s ponožkami
   * vzala látka z ponožek (KPK04: světle modrá kravata vyšla černá).
   */
  if (moznosti.prisne && ocekavana && nej.skore >= 1e9) return null;

  /* Výřez z plného rozlišení */
  const foto = fotky[nej.k.foto];
  const meritko = foto.sirka / mensi[nej.k.foto].sirka;
  const r = nej.k.r;
  const kde = {
    x: Math.round(r.x * meritko), y: Math.round(r.y * meritko),
    w: Math.max(4, Math.min(foto.sirka - Math.round(r.x * meritko), Math.round(r.w * meritko))),
    h: Math.max(4, Math.min(foto.vyska - Math.round(r.y * meritko), Math.round(r.h * meritko)))
  };
  const plne = vyrizni(foto, kde);
  const vyrovnany = vyrovnejSvetlo(plne);
  const raport = !ksandy && moznosti.jenKus !== 'pasek';
  let { dlazdice, podil } = hotovaDlazdice(vyrovnany, raport);
  let sirkaVyrezu = r.w;
  /*
   * Řídký vzor (buldočci PKT23, medailony PKHVB09, 8. 12.): do vybraného
   * čtverce se vejde jen jedno opakování a raport nejde najít. Zkusí se
   * výřez zvětšený, kam až sahá výrobek — z většího se raport najde.
   */
  if (raport && !moznosti.jenKus) {
    const v = zvetsiVProduktu(masky[nej.k.foto], mensi[nej.k.foto].sirka, mensi[nej.k.foto].vyska, r);
    if (v.w * v.h >= r.w * r.h * 1.6) {
      const kv = {
        x: Math.round(v.x * meritko), y: Math.round(v.y * meritko),
        w: Math.max(4, Math.min(foto.sirka - Math.round(v.x * meritko), Math.round(v.w * meritko))),
        h: Math.max(4, Math.min(foto.vyska - Math.round(v.y * meritko), Math.round(v.h * meritko)))
      };
      const d = dlazdiceZRaportu(vyrovnejSvetlo(vyrizni(foto, kv)));
      if (d) { dlazdice = d.obraz; podil = d.podil; sirkaVyrezu = v.w; }
    }
  }
  const cm = Math.round(sirkaVyrezu * nej.k.cmNaBod * podil * 100) / 100;
  const jistota = Math.max(0, Math.min(1, 1 - (nej.h.barva / 220) - nej.h.kov * 2 - nej.h.svetlo / 60));
  return { obraz: dlazdice, cm, hex: rgbNaHex(prumernaBarva(vyrovnany)), jistota, popis: nej.k.popis, kde: { foto: nej.k.foto, ...kde } };
}

/** Obdélník zvětšený na všechny strany, dokud leží celý na výrobku (maska nenulová = výrobek). */
export function zvetsiVProduktu(maska: Uint8Array, W: number, H: number, r: Obd): Obd {
  let { x, y, w, h } = r;
  const krok = Math.max(2, Math.round(Math.min(W, H) / 150));
  const plny = (x0: number, y0: number, x1: number, y1: number) => {
    if (x0 < 0 || y0 < 0 || x1 > W || y1 > H) return false;
    let mimo = 0; let n = 0;
    for (let yy = y0; yy < y1; yy++) for (let xx = x0; xx < x1; xx++) { n++; if (!maska[yy * W + xx]) mimo++; }
    return mimo <= n * 0.01;
  };
  const max = Math.min(W, H) * 0.9;
  for (let kolo = 0; kolo < 400; kolo++) {
    let rostl = false;
    if (w < max && plny(x - krok, y, x, y + h)) { x -= krok; w += krok; rostl = true; }
    if (w < max && plny(x + w, y, x + w + krok, y + h)) { w += krok; rostl = true; }
    if (h < max && plny(x, y - krok, x + w, y)) { y -= krok; h += krok; rostl = true; }
    if (h < max && plny(x, y + h, x + w, y + h + krok)) { h += krok; rostl = true; }
    if (!rostl) break;
  }
  return { x, y, w, h };
}

/* ------------------------------------------------------ úprava výřezu */

function rozmazJas(jas: Float32Array, w: number, h: number, r: number): Float32Array {
  const tmp = new Float32Array(w * h);
  const out = new Float32Array(w * h);
  for (let y = 0; y < h; y++) {
    let s = 0; let n = 0;
    for (let x = -r; x < w + r; x++) {
      const pridat = x + r; const ubrat = x - r - 1;
      if (pridat >= 0 && pridat < w) { s += jas[y * w + pridat]; n += 1; }
      if (ubrat >= 0 && ubrat < w) { s -= jas[y * w + ubrat]; n -= 1; }
      if (x >= 0 && x < w) tmp[y * w + x] = s / Math.max(1, n);
    }
  }
  for (let x = 0; x < w; x++) {
    let s = 0; let n = 0;
    for (let y = -r; y < h + r; y++) {
      const pridat = y + r; const ubrat = y - r - 1;
      if (pridat >= 0 && pridat < h) { s += tmp[pridat * w + x]; n += 1; }
      if (ubrat >= 0 && ubrat < h) { s -= tmp[ubrat * w + x]; n -= 1; }
      if (y >= 0 && y < h) out[y * w + x] = s / Math.max(1, n);
    }
  }
  return out;
}

/**
 * Vyrovná světlo: odečte velké přechody jasu (stín, lesk, záhyb), vzor
 * nechá. Záhyby a světlo kreslí šablona na modelu — kdyby zůstaly i ve
 * vzorku, opakovaly by se po celé kravatě jako pruhy.
 */
export function vyrovnejSvetlo(o: Obraz, sila = 0.85): Obraz {
  const { sirka: w, vyska: h } = o;
  const jas = new Float32Array(w * h);
  let suma = 0;
  for (let i = 0; i < w * h; i++) {
    const k = i * 4;
    jas[i] = 0.299 * o.body[k] + 0.587 * o.body[k + 1] + 0.114 * o.body[k + 2] + 1;
    suma += jas[i];
  }
  const prumer = suma / (w * h);
  const r = Math.max(3, Math.round(Math.min(w, h) / 4));
  /* Dvakrát rozmazat ≈ Gauss: bez toho by na přechodech zůstaly hrany */
  const rozmazany = rozmazJas(rozmazJas(jas, w, h, r), w, h, r);
  const out = novyObraz(w, h);
  for (let i = 0; i < w * h; i++) {
    const k = i * 4;
    const f = Math.max(0.72, Math.min(1.4, prumer / rozmazany[i]));
    const g = 1 + sila * (f - 1);
    out.body[k] = Math.min(255, o.body[k] * g);
    out.body[k + 1] = Math.min(255, o.body[k + 1] * g);
    out.body[k + 2] = Math.min(255, o.body[k + 2] * g);
    out.body[k + 3] = 255;
  }
  return out;
}

/**
 * Dlaždice bez švů: výřez se prolne se svou kopií posunutou o půlku.
 *
 * Na krajích výřezu má váhu kopie (ta je tam souvislá přes hranu
 * dlaždice), uprostřed původní výřez. Žádné zrcadlení — vzor zůstane,
 * jaký je, jen bez viditelného švu.
 */
export function bezSvu(o: Obraz): Obraz {
  const { sirka: w, vyska: h } = o;
  const out = novyObraz(w, h);
  const hw = Math.floor(w / 2); const hh = Math.floor(h / 2);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const sx = (x + hw) % w; const sy = (y + hh) % h;
      const a = Math.min(x, w - 1 - x, y, h - 1 - y) + 1;
      const b = Math.min(sx, w - 1 - sx, sy, h - 1 - sy) + 1;
      const wa = a ** 3; const wb = b ** 3;
      const k = (y * w + x) * 4; const z = (sy * w + sx) * 4;
      for (let j = 0; j < 3; j++) out.body[k + j] = (o.body[k + j] * wa + o.body[z + j] * wb) / (wa + wb);
      out.body[k + 3] = 255;
    }
  }
  return out;
}

/**
 * Dlaždice z výřezu s vyrovnaným světlem: z jednotlivých motivů (řídké
 * motivy na podkladu), jinak prolnutím bez švů. Nejvýš 200 bodů; podil =
 * kolik šířky výřezu dlaždice ukazuje (kvůli centimetrům).
 */
export function hotovaDlazdice(vyrovnany: Obraz, raport = true): { dlazdice: Obraz; podil: number; zpusob: 'raport' | 'motivy' | 'prolnuti' } {
  /*
   * Nejdřív přesný raport látky (raport.ts): dlaždice složená z mediánu
   * všech opakování, navazuje sama. Kšandy ne — proužky se opakují jen
   * jedním směrem a mají vlastní cestu (ksandyfoto).
   */
  const r = raport ? dlazdiceZRaportu(vyrovnany) : null;
  if (r) return { dlazdice: r.obraz, podil: r.podil, zpusob: 'raport' };
  const zMotivu = dlazdiceZMotivu(vyrovnany);
  const zaklad = zMotivu ? zMotivu.obraz : vyrovnany;
  const k = Math.min(1, 200 / Math.max(zaklad.sirka, zaklad.vyska));
  const mensi = k < 1
    ? prevzorkuj(zaklad, Math.max(4, Math.round(zaklad.sirka * k)), Math.max(4, Math.round(zaklad.vyska * k)))
    : zaklad;
  return zMotivu ? { dlazdice: mensi, podil: zMotivu.podil, zpusob: 'motivy' } : { dlazdice: bezSvu(mensi), podil: 1, zpusob: 'prolnuti' };
}

/**
 * Dlaždice podle opakování vzoru (Patrik, 7. 12.: PKT23 buldočci „sedí
 * velikost vzoru, ale je to celé zkreslené"). bezSvu prolíná výřez s jeho
 * posunutou kopií — u řídkých motivů tak vedle každého buldočka zůstal
 * průsvitný druhý a látka vypadala rozmazaně. Když se vzor opakuje, dá se
 * vyříznout přesně jedna (nebo víc celých) perioda vodorovně i svisle;
 * taková dlaždice navazuje sama a na krajích se prolíná jen s tímtéž
 * místem o periodu dál — duchové nevzniknou.
 *
 * Vrací dlaždici a jakou část šířky výřezu ukazuje (kvůli centimetrům),
 * nebo null, když se opakování najít nedá (pak bezSvu).
 */
export function dlazdiceZOpakovani(o: Obraz): { obraz: Obraz; podil: number } | null {
  const { sirka: W, vyska: H } = o;
  if (W < 48 || H < 48) return null;
  /* Hledá se na zmenšeném jasu (rychlost), výřez se pak bere z plného */
  const N = 128;
  const s = Math.min(1, N / Math.max(W, H));
  const w = Math.max(16, Math.round(W * s)); const h = Math.max(16, Math.round(H * s));
  const m = prevzorkuj(o, w, h);
  const jas = new Float64Array(w * h);
  let prumer = 0;
  for (let i = 0; i < w * h; i++) { jas[i] = 0.3 * m.body[i * 4] + 0.59 * m.body[i * 4 + 1] + 0.11 * m.body[i * 4 + 2]; prumer += jas[i]; }
  prumer /= w * h;
  let rozptyl = 0;
  for (let i = 0; i < w * h; i++) { jas[i] -= prumer; rozptyl += jas[i] * jas[i]; }
  if (Math.sqrt(rozptyl / (w * h)) < 4) return null;
  const kor = (dx: number, dy: number) => {
    let c = 0; let n0 = 0; let n1 = 0;
    for (let y = Math.max(0, -dy); y < Math.min(h, h - dy); y++) {
      for (let x = Math.max(0, -dx); x < Math.min(w, w - dx); x++) {
        const a = jas[y * w + x]; const b2 = jas[(y + dy) * w + x + dx];
        c += a * b2; n0 += a * a; n1 += b2 * b2;
      }
    }
    return n0 && n1 ? c / Math.sqrt(n0 * n1) : 0;
  };
  /* Nejmenší posun podél osy (s tolerancí ±2 body napříč), kde se vzor zopakuje */
  const perioda = (vodorovne: boolean): number | null => {
    const max = Math.floor((vodorovne ? w : h) * 0.62);
    const hodnoty: number[] = [];
    for (let d = 0; d <= max; d++) {
      let nej = -1;
      for (let q = -2; q <= 2; q++) nej = Math.max(nej, vodorovne ? kor(d, q) : kor(q, d));
      hodnoty.push(nej);
    }
    /* Za prvním poklesem první výrazný vrchol */
    let d = 2;
    while (d < max && hodnoty[d] > hodnoty[d + 1]) d++;
    for (; d < max; d++) {
      if (hodnoty[d] > 0.4 && hodnoty[d] >= hodnoty[d - 1] && hodnoty[d] >= hodnoty[d + 1]) return d;
    }
    return null;
  };
  const px0 = perioda(true); const py0 = perioda(false);
  if (!px0 || !py0) return null;
  const Px = px0 / s; const Py = py0 / s;
  /* Co nejvíc celých period, s rezervou na prolnutí krajů */
  const okraj = Math.round(Math.min(Px, Py) * 0.18);
  const kx = Math.floor((W - okraj) / Px); const ky = Math.floor((H - okraj) / Py);
  if (kx < 1 || ky < 1) return null;
  const tw = Math.round(kx * Px); const th = Math.round(ky * Py);
  if (tw < 12 || th < 12 || tw + okraj > W || th + okraj > H) return null;
  const x0 = Math.floor((W - tw - okraj) / 2); const y0 = Math.floor((H - th - okraj) / 2);
  const out = novyObraz(tw, th);
  const v = (x: number, y: number, c: number) => o.body[((y0 + y) * W + x0 + x) * 4 + c];
  for (let y = 0; y < th; y++) {
    for (let x = 0; x < tw; x++) {
      /* Levý a horní kraj se prolne s místem o dlaždici dál — tam, kam navazuje pravý a dolní */
      const wx = x < okraj ? (x + 0.5) / okraj : 1;
      const wy = y < okraj ? (y + 0.5) / okraj : 1;
      const i = (y * tw + x) * 4;
      for (let c = 0; c < 3; c++) {
        const a = v(x, y, c); const bx = v(x + tw, y, c); const by = v(x, y + th, c); const bxy = v(x + tw, y + th, c);
        const horni = a * wx + bx * (1 - wx);
        const dolni = by * wx + bxy * (1 - wx);
        out.body[i + c] = Math.round(horni * wy + dolni * (1 - wy));
      }
      out.body[i + 3] = 255;
    }
  }
  return { obraz: out, podil: tw / W };
}

/**
 * Dlaždice z jednotlivých motivů na podkladu (buldočci, kotvy, puntíky).
 *
 * Patrik (7. 12.: PKT23): z fotky svinuté kravaty se řídké motivy nedají
 * vyříznout jako čistě navazující dlaždice — řady jsou nakřivo a kus
 * motivu vždycky na kraji uřízne. Tady se motiv z fotky vezme celý a
 * ostrý, podklad (vazba látky) zvlášť, a dlaždice se poskládá znovu:
 * motivy v řadách s roztečí změřenou na fotce, sudé řady posunuté o půl,
 * když jsou tak i na fotce. Velikost i rozteč zůstanou ve stejném
 * měřítku jako výřez (podil = šířka dlaždice / šířka výřezu).
 */
export function dlazdiceZMotivu(o: Obraz): { obraz: Obraz; podil: number } | null {
  const { sirka: W, vyska: H, body } = o;
  if (W < 60 || H < 60) return null;
  const rr: number[] = []; const gg: number[] = []; const bb: number[] = [];
  for (let i = 0; i < W * H; i += 2) { rr.push(body[i * 4]); gg.push(body[i * 4 + 1]); bb.push(body[i * 4 + 2]); }
  const med = (a: number[]) => { const c = a.slice().sort((x, y) => x - y); return c[c.length >> 1]; };
  const pod = [med(rr), med(gg), med(bb)];
  const vzd = (i: number) => Math.hypot(body[i * 4] - pod[0], body[i * 4 + 1] - pod[1], body[i * 4 + 2] - pod[2]);
  const d: number[] = [];
  for (let i = 0; i < W * H; i += 3) d.push(vzd(i));
  d.sort((x, y) => x - y);
  const mez = Math.max(45, d[Math.floor(d.length * 0.6)] * 3);
  const fg = new Uint8Array(W * H);
  let pocetFg = 0;
  for (let i = 0; i < W * H; i++) if (vzd(i) > mez) { fg[i] = 1; pocetFg += 1; }
  if (pocetFg / (W * H) < 0.02 || pocetFg / (W * H) > 0.35) return null;
  /* Skvrny (s mezerou do dvou bodů, motiv bývá skvrnitý) */
  const id = new Int32Array(W * H).fill(-1);
  const skvrny: { x0: number; y0: number; x1: number; y1: number; n: number; cx: number; cy: number }[] = [];
  for (let start = 0; start < W * H; start++) {
    if (!fg[start] || id[start] >= 0) continue;
    const k = skvrny.length;
    const sk = { x0: W, y0: H, x1: 0, y1: 0, n: 0, cx: 0, cy: 0 };
    const fronta = [start]; id[start] = k;
    while (fronta.length) {
      const i = fronta.pop()!; const x = i % W; const y = (i - x) / W;
      sk.n += 1; sk.cx += x; sk.cy += y;
      if (x < sk.x0) sk.x0 = x; if (x > sk.x1) sk.x1 = x; if (y < sk.y0) sk.y0 = y; if (y > sk.y1) sk.y1 = y;
      for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) {
        const xx = x + dx; const yy = y + dy;
        if (xx < 0 || yy < 0 || xx >= W || yy >= H) continue;
        const j = yy * W + xx;
        if (fg[j] && id[j] < 0) { id[j] = k; fronta.push(j); }
      }
    }
    sk.cx /= sk.n; sk.cy /= sk.n;
    skvrny.push(sk);
  }
  /* Motivy jsou ty velké skvrny; drobotina (vazba, kraj kravaty, odlesk) se nepočítá */
  const nejvetsi = Math.max(0, ...skvrny.map(one => one.n));
  const velke = skvrny.filter(one => one.n >= Math.max(12, nejvetsi * 0.3));
  if (velke.length < 2) return null;
  const typicka = med(velke.map(one => one.n));
  /* Celé motivy: typické velikosti, nedotýkají se kraje */
  const cele = velke.filter(one => one.n > typicka * 0.6 && one.n < typicka * 1.6
    && one.x0 > 2 && one.y0 > 2 && one.x1 < W - 3 && one.y1 < H - 3);
  const motivy = velke.filter(one => one.n > typicka * 0.4);
  if (!cele.length || motivy.length < 3) return null;
  /*
   * Jen látka, kterou tvoří stejné motivy na podkladu: motivy dělají
   * většinu popředí a jsou podobně velké. Květy, paisley a husté vzory
   * (různé tvary, prolínají se) se skládat nesmí — vyšel by jeden květ
   * dokola.
   */
  /* Druhý, menší motiv (křížky mezi kytkami — PKV18): skvrny střední velikosti, které nejsou na kraji výřezu */
  const mensich = skvrny.filter(one => one.n >= typicka * 0.06 && one.n <= typicka * 0.4
    && one.x0 > 2 && one.y0 > 2 && one.x1 < W - 3 && one.y1 < H - 3).length;
  if (mensich >= Math.max(2, motivy.length * 0.5)) return null;
  const vCelych = cele.map(one => one.n);
  if (Math.max(...vCelych) > Math.min(...vCelych) * 1.8) return null;
  /* Rozteč: nejbližší sousedé mezi středy motivů */
  const vektory: [number, number][] = [];
  for (const a of motivy) {
    let nej: [number, number] | null = null; let nd = Infinity;
    for (const b2 of motivy) {
      if (a === b2) continue;
      const dx = b2.cx - a.cx; const dy = b2.cy - a.cy; const dd = Math.hypot(dx, dy);
      if (dd < nd) { nd = dd; nej = [dx, dy]; }
    }
    if (nej) vektory.push(nej);
  }
  const roztec = med(vektory.map(v => Math.hypot(v[0], v[1])));
  const sirkaMotivu = med(cele.map(one => one.x1 - one.x0 + 1));
  const vyskaMotivu = med(cele.map(one => one.y1 - one.y0 + 1));
  /*
   * Jen řídké motivy (buldoček, kachnička): mezi nimi je hodně podkladu.
   * Drobné husté puntíky prolnutí bez švů snese — dvojníky na nich nejsou
   * vidět a mřížku puntíků by skládání zbytečně riskovalo.
   */
  if (!(roztec > Math.max(sirkaMotivu, vyskaMotivu) * 1.8)) return null;
  /* Řady: jsou nejbližší sousedé spíš vodorovně (čtvercová mřížka), nebo šikmo (řady posunuté o půl)? */
  const sikmych = vektory.filter(v => Math.abs(v[1]) > Math.hypot(v[0], v[1]) * 0.35 && Math.abs(v[0]) > Math.hypot(v[0], v[1]) * 0.35).length;
  const posunute = sikmych > vektory.length * 0.4;
  /* Posunuté řady: sousedé šikmo pod úhlem ~45° → rozteč v řadě p = r·√2, řady po p/2 */
  const p = posunute ? roztec * Math.SQRT2 : roztec;
  const q = posunute ? p / 2 : roztec;
  const tw = Math.round(p); const th = Math.round(q * 2);
  if (tw < sirkaMotivu + 2 || th < 2 * vyskaMotivu * (posunute ? 1 : 0.5)) return null;
  /* Podklad: výřez bez motivů — body motivů se nahradí podkladem o kus vedle */
  const rozsirene = new Uint8Array(W * H);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    if (!fg[y * W + x]) continue;
    for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) {
      const xx = x + dx; const yy = y + dy;
      if (xx >= 0 && yy >= 0 && xx < W && yy < H) rozsirene[yy * W + xx] = 1;
    }
  }
  const podklad = (x: number, y: number): [number, number, number] => {
    for (let k = 0; k < 12; k++) {
      const xx = ((x + k * 7) % W + W) % W; const yy = ((y + k * 13) % H + H) % H;
      const i = yy * W + xx;
      if (!rozsirene[i]) return [body[i * 4], body[i * 4 + 1], body[i * 4 + 2]];
    }
    return [pod[0], pod[1], pod[2]];
  };
  /* Podklad navazující: levý a horní kraj se prolne s podkladem o dlaždici dál (kam navazuje pravý a dolní kraj) */
  const out = novyObraz(tw, th);
  const B = Math.max(4, Math.round(Math.min(tw, th) * 0.2));
  for (let y = 0; y < th; y++) for (let x = 0; x < tw; x++) {
    const wx = x < B ? (x + 0.5) / B : 1; const wy = y < B ? (y + 0.5) / B : 1;
    const a1 = podklad(x, y); const a2 = podklad(x + tw, y); const a3 = podklad(x, y + th); const a4 = podklad(x + tw, y + th);
    const i = (y * tw + x) * 4;
    for (let c = 0; c < 3; c++) {
      const horni = a1[c] * wx + a2[c] * (1 - wx); const dolni = a3[c] * wx + a4[c] * (1 - wx);
      out.body[i + c] = Math.round(horni * wy + dolni * (1 - wy));
    }
    out.body[i + 3] = 255;
  }
  /* Nejlepší celý motiv: velikost nejblíž typické */
  const vzor = cele.slice().sort((a, b2) => Math.abs(a.n - typicka) - Math.abs(b2.n - typicka))[0];
  const okraj = 3;
  const mx0 = Math.max(0, vzor.x0 - okraj); const my0 = Math.max(0, vzor.y0 - okraj);
  const mx1 = Math.min(W - 1, vzor.x1 + okraj); const my1 = Math.min(H - 1, vzor.y1 + okraj);
  /* Měkká maska motivu: jeho body, rozšířené o bod a se změkčeným krajem */
  const mw = mx1 - mx0 + 1; const mh = my1 - my0 + 1;
  const alfa = new Float32Array(mw * mh);
  const vlastni = (x: number, y: number) => x >= 0 && y >= 0 && x < W && y < H && id[y * W + x] === skvrny.indexOf(vzor);
  for (let y = 0; y < mh; y++) for (let x = 0; x < mw; x++) {
    let nej = 0;
    for (let dy = -2; dy <= 2; dy++) for (let dx = -2; dx <= 2; dx++) {
      if (vlastni(mx0 + x + dx, my0 + y + dy)) nej = Math.max(nej, 1 - Math.hypot(dx, dy) / 3);
    }
    alfa[y * mw + x] = nej;
  }
  const poloz = (cx: number, cy: number) => {
    for (let y = 0; y < mh; y++) for (let x = 0; x < mw; x++) {
      const a = alfa[y * mw + x];
      if (a <= 0) continue;
      const tx = ((Math.round(cx - mw / 2 + x) % tw) + tw) % tw; const ty = ((Math.round(cy - mh / 2 + y) % th) + th) % th;
      const si = ((my0 + y) * W + mx0 + x) * 4; const ti = (ty * tw + tx) * 4;
      for (let c = 0; c < 3; c++) out.body[ti + c] = Math.round(out.body[ti + c] * (1 - a) + body[si + c] * a);
    }
  };
  poloz(tw / 2, th / 4);
  poloz(posunute ? 0 : tw / 2, (th * 3) / 4);
  return { obraz: out, podil: tw / W };
}

export const __test = { pasky, hodnoceni, barvaZNazvu, bezSvu, vyrovnejSvetlo, zvetsiVProduktu };

/**
 * Kapesníček jiné barvy vedle hlavního kusu na fotce sady.
 *
 * Patrik, 8. 12. (PMKV92): „kapesníček je úplně jiný". Bordó puntíkovaný
 * motýlek leží na krémovém kapesníčku, ale kapesníček dostal barvu
 * motýlku. Když na fotce je velká souvislá plocha výrobku úplně jiné
 * barvy než hlavní kus (puntíky jsou malé ostrůvky, kapesníček velký
 * kus), je to kapesníček — vrací se její barva. Jinak null (kapesníček je
 * ze stejné látky, PMKVB).
 */
export function prumerHex(o: Obraz): string { return rgbNaHex(prumernaBarva(o)); }

export function kapesnicekVedle(foto: Obraz, hlavniHex: string, latkaHex = ''): { hex: string; podil: number; maska: Uint8Array; sirka: number; vyska: number } | null {
  if (!/^#[0-9a-f]{6}$/i.test(hlavniHex)) return null;
  const m = zmensi(foto, Math.max(1, Math.round(foto.sirka / 300)));
  const { sirka: W, vyska: H } = m;
  /* Pozadí jen opravdu bílé od kraje — krémový kapesníček by s tolerancí zmizel v pozadí */
  const pozadi = new Uint8Array(W * H);
  const bila = (p: number) => {
    const r = m.body[p * 4]; const g = m.body[p * 4 + 1]; const b = m.body[p * 4 + 2];
    return m.body[p * 4 + 3] < 128 || (Math.min(r, g, b) > 232 && Math.max(r, g, b) - Math.min(r, g, b) < 12);
  };
  {
    const f: number[] = [];
    for (let x = 0; x < W; x++) f.push(x, (H - 1) * W + x);
    for (let y = 0; y < H; y++) f.push(y * W, y * W + W - 1);
    while (f.length) {
      const p = f.pop()!;
      if (pozadi[p] || !bila(p)) continue;
      pozadi[p] = 1;
      const x = p % W; const y = (p - x) / W;
      if (x > 0) f.push(p - 1); if (x < W - 1) f.push(p + 1); if (y > 0) f.push(p - W); if (y < H - 1) f.push(p + W);
    }
  }
  const [hr, hg, hb] = hexNaRgb(hlavniHex);
  const jine = new Uint8Array(W * H);
  let vyrobek = 0;
  for (let i = 0; i < W * H; i++) {
    if (pozadi[i]) continue;
    vyrobek++;
    const d = Math.abs(m.body[i * 4] - hr) + Math.abs(m.body[i * 4 + 1] - hg) + Math.abs(m.body[i * 4 + 2] - hb);
    if (d > 150) jine[i] = 1;
  }
  if (vyrobek < 400) return null;
  /* Největší souvislá plocha */
  const znacka = new Int32Array(W * H);
  const fronta = new Int32Array(W * H);
  let nej = 0; let nejZnacka = 0; let dalsi = 0;
  for (let s = 0; s < W * H; s++) {
    if (!jine[s] || znacka[s]) continue;
    dalsi++;
    let hlava = 0; let konec = 0;
    fronta[konec++] = s; znacka[s] = dalsi;
    while (hlava < konec) {
      const p = fronta[hlava++];
      const x = p % W; const y = (p - x) / W;
      for (const q of [x > 0 ? p - 1 : -1, x < W - 1 ? p + 1 : -1, y > 0 ? p - W : -1, y < H - 1 ? p + W : -1]) {
        if (q >= 0 && jine[q] && !znacka[q]) { znacka[q] = dalsi; fronta[konec++] = q; }
      }
    }
    if (konec > nej) { nej = konec; nejZnacka = dalsi; }
  }
  const podil = nej / vyrobek;
  if (podil < 0.12 || podil > 0.75) return null;
  /* Barva plochy bez okraje (stín, přechod do pozadí) */
  const sum = [0, 0, 0]; let n = 0;
  for (let y = 1; y < H - 1; y++) for (let x = 1; x < W - 1; x++) {
    const p = y * W + x;
    if (znacka[p] !== nejZnacka || znacka[p - 1] !== nejZnacka || znacka[p + 1] !== nejZnacka || znacka[p - W] !== nejZnacka || znacka[p + W] !== nejZnacka) continue;
    for (let c = 0; c < 3; c++) sum[c] += m.body[p * 4 + c];
    n++;
  }
  if (n < 50) return null;
  const barva = sum.map((v) => v / n);
  /*
   * Opravdu jiná barva: daleko od barvy motýlku i od průměru jeho látky.
   * Jinak to byl stín, lesk nebo jiné místo téže látky (PMSK05L, PMKV08).
   */
  const od = (hex: string) => { const [r, g, b] = hexNaRgb(hex); return Math.abs(barva[0] - r) + Math.abs(barva[1] - g) + Math.abs(barva[2] - b); };
  if (od(hlavniHex) < 300) return null;
  if (/^#[0-9a-f]{6}$/i.test(latkaHex) && od(latkaHex) < 200) return null;
  const maska = new Uint8Array(W * H);
  for (let i = 0; i < W * H; i++) if (znacka[i] === nejZnacka) maska[i] = 1;
  return { hex: rgbNaHex(barva), podil, maska, sirka: W, vyska: H };
}

/**
 * Fotka sady bez kapesníčku jiné barvy (PMKV92, Patrik 10. 12.: bordó
 * motýlek leží na krémovém kapesníčku a výřez od AI měl kolem křídel
 * šedokrémový lem). Plocha kapesníčku se přebarví na bílé pozadí a motýlek
 * se pak vyřízne z fotky jako samotný — bez AI. Null, když tam jiný
 * kapesníček není.
 */
export function bezKapesnicku(foto: Obraz, hlavniHex: string, latkaHex = ''): Obraz | null {
  const k = kapesnicekVedle(foto, hlavniHex, latkaHex);
  if (!k) return null;
  const { sirka: w, vyska: h } = k;
  /*
   * Jen „tělo" kapesníčku: maska se otevře (zúží a zase rozšíří), takže
   * tenké krémové čáry, které s ní souvisí — béžový lem po kraji křídel
   * a proužky na uzlíku PMKV92 — zůstanou motýlku. Dřív se přebarvily
   * s kapesníčkem a motýlek přišel o uzel (Patrik, 13. 12.).
   */
  const r = Math.max(2, Math.round(Math.min(w, h) * 0.025));
  const kolem = (m: Uint8Array, polomer: number, vse: boolean) => {
    const out = new Uint8Array(w * h);
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      let v = vse ? 1 : 0;
      for (let oy = -polomer; oy <= polomer && (vse ? v : !v); oy++) for (let ox = -polomer; ox <= polomer; ox++) {
        const xx = x + ox; const yy = y + oy;
        const z = xx >= 0 && yy >= 0 && xx < w && yy < h ? m[yy * w + xx] : 0;
        if (vse && !z) { v = 0; break; }
        if (!vse && z) { v = 1; break; }
      }
      out[y * w + x] = v;
    }
    return out;
  };
  const maska = kolem(kolem(k.maska, r, true), r, false);
  /* O bod rozšířit — přechod kapesníčku do pozadí a stín pod motýlkem */
  const siroka = kolem(maska, 1, false);
  const [kr, kg, kb] = hexNaRgb(k.hex);
  const [hr, hg, hb] = hexNaRgb(hlavniHex);
  const out = novyObraz(foto.sirka, foto.vyska);
  out.body.set(foto.body);
  for (let y = 0; y < foto.vyska; y++) {
    const my = Math.min(h - 1, Math.floor(y * h / foto.vyska));
    for (let x = 0; x < foto.sirka; x++) {
      const mx = Math.min(w - 1, Math.floor(x * w / foto.sirka));
      if (!siroka[my * w + mx]) continue;
      const i = (y * foto.sirka + x) * 4;
      /* V rozšířeném pásu jen body bližší kapesníčku než motýlku */
      if (!maska[my * w + mx]) {
        const dk = Math.abs(foto.body[i] - kr) + Math.abs(foto.body[i + 1] - kg) + Math.abs(foto.body[i + 2] - kb);
        const dh = Math.abs(foto.body[i] - hr) + Math.abs(foto.body[i + 1] - hg) + Math.abs(foto.body[i + 2] - hb);
        if (dk >= dh) continue;
      }
      out.body[i] = 255; out.body[i + 1] = 255; out.body[i + 2] = 255; out.body[i + 3] = 255;
    }
  }
  return out;
}
