/**
 * Tisk štítků na termotiskárně — výpočty bez závislosti na Electronu.
 *
 * Tiskárna VEVOR Y428 / Y428BT (Patrik, 19. 12.): přímý termotisk 4×6"
 * (100 × 150 mm), 300 dpi, USB a u „BT" i Bluetooth. Přes USB se tiskne
 * systémovým ovladačem; přes Bluetooth se posílá hotový obraz štítku
 * příkazy TSPL, kterým tyhle tiskárny rozumějí.
 */

export type TiskRezim = 'system' | 'bluetooth' | 'serial' | 'pdf';

export interface TiskNastaveni {
  /** Jak se tiskne: systémová tiskárna, Bluetooth (BLE), sériový port (Bluetooth SPP), jen uložit PDF */
  rezim: TiskRezim;
  /** Systémová tiskárna (jméno fronty) */
  tiskarna: string;
  /** Rozměr štítku v mm */
  sirka: number;
  vyska: number;
  /** Rozlišení tiskárny — Y428 má 300 dpi */
  dpi: number;
  /** Mezera mezi štítky v mm (TSPL GAP) */
  mezera: number;
  /** Sytost tisku 0–15 (TSPL DENSITY) */
  sytost: number;
  /** Obrátit barvy bitmapy — kdyby tiskárna tiskla negativ */
  obratit: boolean;
  /** Bluetooth: zapamatované zařízení */
  bleId: string;
  bleNazev: string;
  /** Sériový port (Bluetooth SPP na Macu jako /dev/cu.…) */
  portNazev: string;
  baud: number;
  /** Po zabalení objednávky rovnou založit zásilku a vytisknout štítek */
  poZabaleni: boolean;
  /** Kolik kopií štítku */
  kopie: number;
  /** Běžná tiskárna na archy A4 se samolepicími štítky (jméno fronty) */
  a4Tiskarna: string;
  /** Posun tisku na archu v mm (kalibrace konkrétní tiskárny) */
  a4PosunX: number;
  a4PosunY: number;
  /** Okraj uvnitř políčka v mm — tiskárna do kraje listu netiskne */
  a4Okraj: number;
  /** Kam a jak tisknout štítky každého dopravce */
  dopravci: Record<DopravceId, TiskDopravce>;
  /** První volné políčko na načatém archu (podle druhu archu, 1 = celý arch volný) */
  archStart: Partial<Record<ArchId, number>>;
  /**
   * Co se štítky, které přijdou samy (po podání, po zabalení): vytisknout
   * hned, nebo odložit do zásobníku a vytisknout najednou (Patrik, 23. 12.).
   */
  poStazeni: 'tisk' | 'zasobnik';
}

/* ---------- dopravci a archy A4 (23. 12.) ---------- */

/**
 * Patrik (23. 12.): „pokud by se tisklo na A4 přes normální tiskárnu, tak
 * se bude muset umět pracovat i s pozicí na A4, aby se dalo tisknout i na
 * třeba z poloviny použitý papír se štítky… u Zásilkovny je možnost mít
 * i menší štítky."
 *
 * Štítky od všech dopravců se proto berou po jednom a na arch je skládá
 * aplikace sama — stejně pro Zásilkovnu, PPL i Balíkovnu, ať pošle
 * dopravce cokoli (A6 na A6, čtyři na A4, dva na A4).
 */
export type DopravceId = 'zasilkovna' | 'ppl' | 'balikovna';
export const DOPRAVCI: { id: DopravceId; nazev: string }[] = [
  { id: 'zasilkovna', nazev: 'Zásilkovna' }, { id: 'ppl', nazev: 'PPL' }, { id: 'balikovna', nazev: 'Balíkovna' }
];

/** Kam štítky jdou: termotiskárna (role), arch A4 v běžné tiskárně, nebo jen PDF */
export type TiskKam = 'termo' | 'a4' | 'pdf';

/** Arch A4 rozdělený na stejná políčka */
export type ArchId = '4xA6' | '2xA5' | '8xA7' | '1xA4';
export interface Arch { id: ArchId; nazev: string; popis: string; sloupcu: number; radku: number }
export const ARCHY: Arch[] = [
  { id: '4xA6', nazev: '4 na A4', popis: 'čtvrtiny 105 × 148 mm (A6)', sloupcu: 2, radku: 2 },
  { id: '2xA5', nazev: '2 na A4', popis: 'poloviny 210 × 148 mm (A5)', sloupcu: 1, radku: 2 },
  { id: '8xA7', nazev: '8 na A4', popis: 'osminy 105 × 74 mm (A7)', sloupcu: 2, radku: 4 },
  { id: '1xA4', nazev: 'Celá A4', popis: 'jeden štítek na list', sloupcu: 1, radku: 1 }
];
export const archPodleId = (id: string): Arch => ARCHY.find(a => a.id === id) ?? ARCHY[0];

/**
 * Jak dopravce skládá štítky do PDF: „auto" pozná čtvrtiny i poloviny
 * archu podle prázdných mezer, ostatní hodnoty to řeknou natvrdo.
 */
export type Rozlozeni = 'auto' | '1' | '2' | '4';

export interface TiskDopravce {
  kam: TiskKam;
  /** Arch, když se tiskne na A4 */
  arch: ArchId;
  /** Velikost štítku Zásilkovny (u ostatních ji určuje dopravce) */
  velikost: 'A6' | 'A7' | 'A8';
  rozlozeni: Rozlozeni;
}

export const VYCHOZI_DOPRAVCE: TiskDopravce = { kam: 'termo', arch: '4xA6', velikost: 'A6', rozlozeni: 'auto' };

export const VYCHOZI_TISK: TiskNastaveni = {
  rezim: 'pdf', tiskarna: '', sirka: 100, vyska: 150, dpi: 300, mezera: 2, sytost: 8,
  obratit: false, bleId: '', bleNazev: '', portNazev: '', baud: 9600, poZabaleni: false, kopie: 1,
  a4Tiskarna: '', a4PosunX: 0, a4PosunY: 0, a4Okraj: 4,
  dopravci: { zasilkovna: { ...VYCHOZI_DOPRAVCE }, ppl: { ...VYCHOZI_DOPRAVCE }, balikovna: { ...VYCHOZI_DOPRAVCE } },
  archStart: {},
  poStazeni: 'tisk'
};

function normalizujDopravce(v: any): TiskDopravce {
  const d = { ...VYCHOZI_DOPRAVCE, ...(v && typeof v === 'object' ? v : {}) };
  return {
    kam: (['termo', 'a4', 'pdf'] as TiskKam[]).includes(d.kam) ? d.kam : 'termo',
    arch: ARCHY.some(a => a.id === d.arch) ? d.arch : '4xA6',
    velikost: (['A6', 'A7', 'A8'] as const).includes(d.velikost) ? d.velikost : 'A6',
    rozlozeni: (['auto', '1', '2', '4'] as Rozlozeni[]).includes(d.rozlozeni) ? d.rozlozeni : 'auto'
  };
}

export function normalizujTisk(v: Partial<TiskNastaveni> | null | undefined): TiskNastaveni {
  const n = { ...VYCHOZI_TISK, ...(v ?? {}) };
  const cislo = (x: unknown, min: number, max: number, vychozi: number) => {
    const c = Number(x);
    return Number.isFinite(c) ? Math.min(max, Math.max(min, c)) : vychozi;
  };
  return {
    rezim: (['system', 'bluetooth', 'serial', 'pdf'] as TiskRezim[]).includes(n.rezim) ? n.rezim : 'pdf',
    tiskarna: String(n.tiskarna ?? ''),
    sirka: cislo(n.sirka, 20, 120, 100),
    vyska: cislo(n.vyska, 20, 300, 150),
    dpi: [203, 300].includes(Number(n.dpi)) ? Number(n.dpi) : 300,
    mezera: cislo(n.mezera, 0, 10, 2),
    sytost: Math.round(cislo(n.sytost, 0, 15, 8)),
    obratit: !!n.obratit,
    bleId: String(n.bleId ?? ''),
    bleNazev: String(n.bleNazev ?? ''),
    portNazev: String(n.portNazev ?? ''),
    baud: cislo(n.baud, 1200, 921600, 9600),
    poZabaleni: !!n.poZabaleni,
    kopie: Math.round(cislo(n.kopie, 1, 5, 1)),
    a4Tiskarna: String(n.a4Tiskarna ?? ''),
    a4PosunX: cislo(n.a4PosunX, -20, 20, 0),
    a4PosunY: cislo(n.a4PosunY, -20, 20, 0),
    a4Okraj: cislo(n.a4Okraj, 0, 15, 4),
    dopravci: {
      zasilkovna: normalizujDopravce(n.dopravci?.zasilkovna),
      ppl: normalizujDopravce(n.dopravci?.ppl),
      balikovna: normalizujDopravce(n.dopravci?.balikovna)
    },
    poStazeni: n.poStazeni === 'zasobnik' ? 'zasobnik' : 'tisk',
    archStart: Object.fromEntries(ARCHY.map(a => [a.id, Number(n.archStart?.[a.id])])
      .filter(([id, v]) => Number.isInteger(v) && (v as number) >= 1 && (v as number) <= pocetPolicek(archPodleId(id as string))))
  };
}

/* ---------- skládání na arch ---------- */

export const pocetPolicek = (a: Pick<Arch, 'sloupcu' | 'radku'>) => a.sloupcu * a.radku;

/**
 * Políčka archu v mm od levého horního rohu listu, v pořadí zleva
 * doprava a shora dolů — tak se počítá i „první volné".
 */
export function polickaArchu(a: Pick<Arch, 'sloupcu' | 'radku'>, posunX = 0, posunY = 0):
  { x: number; y: number; w: number; h: number }[] {
  const w = 210 / a.sloupcu; const h = 297 / a.radku;
  const out: { x: number; y: number; w: number; h: number }[] = [];
  for (let r = 0; r < a.radku; r++) for (let c = 0; c < a.sloupcu; c++) out.push({ x: c * w + posunX, y: r * h + posunY, w, h });
  return out;
}

/**
 * Rozvržení štítků na listy: první list od políčka `start` (načatý arch),
 * další listy od začátku. Vrací, kam který štítek přijde, a od kterého
 * políčka začne příští tisk (1 = arch se spotřeboval celý).
 */
export function rozvrhni(pocet: number, a: Pick<Arch, 'sloupcu' | 'radku'>, start = 1):
  { mista: { list: number; policko: number }[]; dalsi: number } {
  const n = pocetPolicek(a);
  let pozice = Math.min(n, Math.max(1, Math.round(start) || 1)) - 1;
  const mista: { list: number; policko: number }[] = [];
  let list = 0;
  for (let i = 0; i < pocet; i++) {
    if (pozice >= n) { list++; pozice = 0; }
    mista.push({ list, policko: pozice + 1 });
    pozice++;
  }
  return { mista, dalsi: pozice >= n ? 1 : pozice + 1 };
}

/**
 * Vměstnání štítku do políčka: se zachovaným poměrem stran, otočený
 * o 90°, když se tak vejde větší. Vrací rozměr, v jakém se má štítek
 * vykreslit (už otočený), a jestli otočit.
 */
export function vmestnej(sw: number, sh: number, pw: number, ph: number): { otocit: boolean; w: number; h: number; k: number } {
  const rovne = Math.min(pw / sw, ph / sh);
  const naBok = Math.min(pw / sh, ph / sw);
  const otocit = naBok > rovne * 1.02;
  const k = otocit ? naBok : rovne;
  return { otocit, k, w: (otocit ? sh : sw) * k, h: (otocit ? sw : sh) * k };
}

/** Body na milimetr při daném rozlišení */
export const bodyNaMm = (dpi: number) => dpi / 25.4;

/** Rozměr štítku v bodech; šířka zarovnaná na celé bajty (TSPL bere řádek po bajtech) */
export function rozmerVBodech(n: Pick<TiskNastaveni, 'sirka' | 'vyska' | 'dpi'>): { w: number; h: number } {
  const w = Math.floor((n.sirka * bodyNaMm(n.dpi)) / 8) * 8;
  const h = Math.round(n.vyska * bodyNaMm(n.dpi));
  return { w, h };
}

/**
 * Šedotón (0 = černá, 255 = bílá) na 1 bit — 1 = tisknout (černá).
 * Prahování, ne rozptyl: štítek je čárový kód a písmo, šedé plochy na
 * něm nejsou a rozptýlené body by kód rozmazaly.
 */
export function naBity(sede: Uint8Array, prah = 160): Uint8Array {
  const out = new Uint8Array(sede.length);
  for (let i = 0; i < sede.length; i++) out[i] = sede[i] < prah ? 1 : 0;
  return out;
}

/** Ohraničení černých bodů — pro ořez okrajů a pro poznání prázdné čtvrtiny archu */
export function ohraniceni(bity: Uint8Array, w: number, h: number, x0 = 0, y0 = 0, x1 = w, y1 = h):
  { x: number; y: number; w: number; h: number; cernych: number } | null {
  let minX = Infinity; let minY = Infinity; let maxX = -1; let maxY = -1; let cernych = 0;
  for (let y = y0; y < y1; y++) {
    const r = y * w;
    for (let x = x0; x < x1; x++) {
      if (!bity[r + x]) continue;
      cernych++;
      if (x < minX) minX = x;
      if (x > maxX) maxX = x;
      if (y < minY) minY = y;
      if (y > maxY) maxY = y;
    }
  }
  if (maxX < 0) return null;
  return { x: minX, y: minY, w: maxX - minX + 1, h: maxY - minY + 1, cernych };
}

/**
 * Je v pásu kolem středu (osa `x` = svislá mezera, `y` = vodorovná) aspoň
 * jedna úplně prázdná čára? Okraje oblasti (3 %) se nepočítají — tam
 * bývá řezací čára nebo rámeček sousedního štítku.
 *
 * Vrací souřadnici nalezené mezery nejblíž středu, nebo -1.
 */
export function prazdnaMezera(bity: Uint8Array, w: number, x0: number, y0: number, x1: number, y1: number, osa: 'x' | 'y', tenke = 0): number {
  const delka = osa === 'x' ? x1 - x0 : y1 - y0;
  const stred = (osa === 'x' ? x0 : y0) + Math.floor(delka / 2);
  const pas = Math.max(2, Math.round(delka * 0.06));
  const [a0, a1] = osa === 'x'
    ? [y0 + Math.round((y1 - y0) * 0.03), y1 - Math.round((y1 - y0) * 0.03)]
    : [x0 + Math.round((x1 - x0) * 0.03), x1 - Math.round((x1 - x0) * 0.03)];
  /*
   * `tenke` > 0: čára smí přejít přes nejvýš 4 tenké čáry (řezací čára
   * archu napříč, rámečky) — ne přes písmo nebo čárový kód.
   */
  const prazdna = (c: number) => {
    let beh = 0; let behu = 0;
    for (let t = a0; t < a1; t++) {
      if (bity[osa === 'x' ? t * w + c : c * w + t]) {
        if (!tenke) return false;
        if (beh === 0) behu++;
        beh++;
        if (beh > tenke || behu > 4) return false;
      } else beh = 0;
    }
    return true;
  };
  for (let d = 0; d <= pas; d++) {
    if (prazdna(stred - d)) return stred - d;
    if (d && prazdna(stred + d)) return stred + d;
  }
  return -1;
}

/**
 * Štítky na stránce PDF.
 *
 * Dopravci posílají štítek buď po jednom na stránku (A6 na A6), nebo
 * několik na arch A4: čtyři čtvrtiny (A6), nebo dvě poloviny (A5). Na
 * termotiskárnu i na vlastní arch patří každý zvlášť.
 *
 * `auto` dělí arch jen tam, kde je mezi štítky opravdu prázdná mezera —
 * štítek A5 přes celou šířku se tak nerozřízne na dvě čtvrtiny. Prázdná
 * políčka (načatý arch) se vynechají.
 */
export function stitkyNaStrance(pw: number, ph: number, bity: Uint8Array, dpi: number, rozlozeni: Rozlozeni = 'auto'):
  { x: number; y: number; w: number; h: number }[] {
  /* A6 má stejný poměr stran jako A4 — rozhoduje proto skutečná velikost */
  const delsiMm = (Math.max(pw, ph) / dpi) * 25.4;
  const a4 = Math.abs(ph / pw - 297 / 210) < 0.03 || Math.abs(pw / ph - 297 / 210) < 0.03;
  const velka = a4 && delsiMm > 250;
  type Cast = { x: number; y: number; w: number; h: number };
  let casti: Cast[] = [{ x: 0, y: 0, w: pw, h: ph }];
  if (velka && rozlozeni !== '1') {
    /* Poloviny podél delší strany (na výšku nahoře a dole) */
    const naVysku = ph >= pw;
    const osaPulky: 'x' | 'y' = naVysku ? 'y' : 'x';
    /* Napříč polovinami smí vést řezací čára (tenká, do 0,6 mm) */
    const tenke = Math.max(1, Math.round((0.6 / 25.4) * dpi));
    const mez = rozlozeni === 'auto' ? prazdnaMezera(bity, pw, 0, 0, pw, ph, osaPulky, tenke) : (naVysku ? Math.floor(ph / 2) : Math.floor(pw / 2));
    if (mez >= 0) {
      const pulky: Cast[] = naVysku
        ? [{ x: 0, y: 0, w: pw, h: mez }, { x: 0, y: mez, w: pw, h: ph - mez }]
        : [{ x: 0, y: 0, w: mez, h: ph }, { x: mez, y: 0, w: pw - mez, h: ph }];
      casti = [];
      for (const p of pulky) {
        const osa: 'x' | 'y' = naVysku ? 'x' : 'y';
        const m2 = rozlozeni === '4' ? (naVysku ? p.x + Math.floor(p.w / 2) : p.y + Math.floor(p.h / 2))
          : rozlozeni === '2' ? -1
            : prazdnaMezera(bity, pw, p.x, p.y, p.x + p.w, p.y + p.h, osa);
        if (m2 < 0) { casti.push(p); continue; }
        if (naVysku) casti.push({ x: p.x, y: p.y, w: m2 - p.x, h: p.h }, { x: m2, y: p.y, w: p.x + p.w - m2, h: p.h });
        else casti.push({ x: p.x, y: p.y, w: p.w, h: m2 - p.y }, { x: p.x, y: m2, w: p.w, h: p.y + p.h - m2 });
      }
    }
  }
  const out: Cast[] = [];
  for (const c0 of casti) {
    /*
     * Na vnitřních okrajích (kde se arch dělil) bývá řezací čára — ta do
     * štítku nepatří a prázdné políčko by z ní vypadalo jako plné. Okraje
     * stránky se neořezávají: štítek A6 na A6 mívá rámeček skoro u kraje.
     */
    const ix = Math.round(c0.w * 0.03); const iy = Math.round(c0.h * 0.03);
    const vlevo = c0.x > 0 ? ix : 0; const vpravo = c0.x + c0.w < pw ? ix : 0;
    const nahore = c0.y > 0 ? iy : 0; const dole = c0.y + c0.h < ph ? iy : 0;
    const c = { x: c0.x + vlevo, y: c0.y + nahore, w: c0.w - vlevo - vpravo, h: c0.h - nahore - dole };
    const o = ohraniceni(bity, pw, ph, c.x, c.y, c.x + c.w, c.y + c.h);
    /* Prázdná nebo skoro prázdná část (zbytek rámečku, tečka) se netiskne */
    if (!o || o.cernych < (c.w * c.h) / 2000) continue;
    const okraj = Math.round(Math.min(c.w, c.h) * 0.01);
    const x = Math.max(c.x, o.x - okraj);
    const y = Math.max(c.y, o.y - okraj);
    out.push({ x, y, w: Math.min(c.x + c.w, o.x + o.w + okraj) - x, h: Math.min(c.y + c.h, o.y + o.h + okraj) - y });
  }
  return out;
}

/** Body (1 = černá) zabalené po osmi do bajtů, nejvyšší bit vlevo */
export function zabal(bity: Uint8Array, w: number, h: number): Uint8Array {
  const bajtu = Math.ceil(w / 8);
  const out = new Uint8Array(bajtu * h);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) if (bity[y * w + x]) out[y * bajtu + (x >> 3)] |= 0x80 >> (x & 7);
  }
  return out;
}

/**
 * Příkazy TSPL pro jeden štítek z bitmapy.
 *
 * `bajty` jsou zabalené body (1 = černá), řádek po `w / 8` bajtech.
 * V TSPL `BITMAP` znamená bit 0 tisk (černou) — proto se bajty obracejí;
 * `obratit` to vrátí pro tiskárny, které to mají naopak.
 */
export function tsplStitek(bajty: Uint8Array, w: number, h: number, n: Pick<TiskNastaveni, 'sirka' | 'vyska' | 'mezera' | 'sytost' | 'obratit' | 'kopie'>): Uint8Array {
  const bajtu = Math.ceil(w / 8);
  if (bajty.length < bajtu * h) throw new Error('Bitmapa štítku je kratší, než má být.');
  const data = new Uint8Array(bajtu * h);
  for (let i = 0; i < data.length; i++) data[i] = n.obratit ? bajty[i] : (~bajty[i] & 0xff);
  const hlava = [
    `SIZE ${n.sirka} mm,${n.vyska} mm`,
    `GAP ${n.mezera} mm,0 mm`,
    `DENSITY ${n.sytost}`,
    'SPEED 4',
    'DIRECTION 1,0',
    'REFERENCE 0,0',
    'CLS',
    `BITMAP 0,0,${bajtu},${h},0,`
  ].join('\r\n');
  const pata = `\r\nPRINT 1,${Math.max(1, n.kopie)}\r\nEND\r\n`;
  const enc = new TextEncoder();
  const a = enc.encode(hlava);
  const c = enc.encode(pata);
  const out = new Uint8Array(a.length + data.length + c.length);
  out.set(a, 0);
  out.set(data, a.length);
  out.set(c, a.length + data.length);
  return out;
}

/** Rozdělení dat na kousky pro Bluetooth (BLE snese jen krátké zápisy) */
export function kousky(data: Uint8Array, velikost = 180): Uint8Array[] {
  const out: Uint8Array[] = [];
  for (let i = 0; i < data.length; i += velikost) out.push(data.subarray(i, Math.min(data.length, i + velikost)));
  return out;
}

/**
 * Služby BLE, přes které tyhle čínské termotiskárny přijímají data.
 * Výrobce je nezveřejňuje; tohle jsou ty, které používají tiskárny
 * stejného původu (ISSC „transparent UART", 0x18F0, 0xFF00, 0xFFE0…).
 * Při připojení se vezme první charakteristika, do které jde zapisovat.
 */
export const BLE_SLUZBY = [
  '000018f0-0000-1000-8000-00805f9b34fb',
  '0000ff00-0000-1000-8000-00805f9b34fb',
  '0000ffe0-0000-1000-8000-00805f9b34fb',
  '0000fee7-0000-1000-8000-00805f9b34fb',
  '49535343-fe7d-4ae5-8fa9-ca15d9dc9a5e',
  'e7810a71-73ae-499d-8c15-faa9aef0c3f2',
  '0000ae30-0000-1000-8000-00805f9b34fb'
];

/** Jméno, podle kterého se tiskárna pozná v seznamu Bluetooth zařízení */
export const JE_TISKARNA = /y428|vevor|label|printer|thermal|tspl|jadens|munbyn|xprinter|print/i;

/** Systémová tiskárna, která vypadá jako štítková */
export const JE_STITKOVA = /y428|vevor|label|štít|stitk|thermal|zebra|4x6|tsc|xprinter|munbyn|rollo|jadens/i;

/** Base64 ↔ bajty bez Bufferu (sdílí okno i hlavní proces) */
export function zBase64(b64: string): Uint8Array {
  const s = atob(b64);
  const out = new Uint8Array(s.length);
  for (let i = 0; i < s.length; i++) out[i] = s.charCodeAt(i);
  return out;
}
export function doBase64(b: Uint8Array): string {
  let s = '';
  for (let i = 0; i < b.length; i += 0x8000) s += String.fromCharCode(...b.subarray(i, i + 0x8000));
  return btoa(s);
}
