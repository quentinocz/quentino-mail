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
}

export const VYCHOZI_TISK: TiskNastaveni = {
  rezim: 'pdf', tiskarna: '', sirka: 100, vyska: 150, dpi: 300, mezera: 2, sytost: 8,
  obratit: false, bleId: '', bleNazev: '', portNazev: '', baud: 9600, poZabaleni: false, kopie: 1
};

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
    kopie: Math.round(cislo(n.kopie, 1, 5, 1))
  };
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
 * Štítky na stránce PDF.
 *
 * Dopravci posílají štítek buď po jednom na stránku (A6 na A6), nebo čtyři
 * na arch A4. Na termotiskárnu patří každý zvlášť — arch A4 se proto
 * rozdělí na čtvrtiny a prázdné čtvrtiny (načatý arch) se vynechají.
 */
export function stitkyNaStrance(pw: number, ph: number, bity: Uint8Array, dpi: number):
  { x: number; y: number; w: number; h: number }[] {
  /* A6 má stejný poměr stran jako A4 — rozhoduje proto skutečná velikost */
  const delsiMm = (Math.max(pw, ph) / dpi) * 25.4;
  const a4 = Math.abs(ph / pw - 297 / 210) < 0.03 || Math.abs(pw / ph - 297 / 210) < 0.03;
  const velka = a4 && delsiMm > 250;
  const casti = velka
    ? [0, 1, 2, 3].map(i => ({ x: (i % 2) * Math.floor(pw / 2), y: Math.floor(i / 2) * Math.floor(ph / 2), w: Math.floor(pw / 2), h: Math.floor(ph / 2) }))
    : [{ x: 0, y: 0, w: pw, h: ph }];
  const out: { x: number; y: number; w: number; h: number }[] = [];
  for (const c of casti) {
    const o = ohraniceni(bity, pw, ph, c.x, c.y, c.x + c.w, c.y + c.h);
    /* Prázdná nebo skoro prázdná čtvrtina (zbytek rámečku, tečka) se netiskne */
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
