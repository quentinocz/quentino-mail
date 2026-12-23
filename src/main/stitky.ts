/**
 * Štítky po objednávkách — paměť aplikace.
 *
 * Patrik (23. 12.): „u každé objednávky možnost i samostatně kliknout na
 * tisk etikety, etikety by se mohly nějak i ukládat do paměti aplikace
 * při odeslání dopravci".
 *
 * Kdykoli přijde štítek od dopravce — z API Zásilkovny nebo PPL, nebo
 * jako PDF z administrace při naučeném podání — uloží se k objednávce
 * jako samostatné PDF. Tisk u objednávky pak nic nestahuje ani nepodává:
 * štítek je po ruce i bez sítě a jde znovu kolikrát je potřeba.
 *
 * ## Dávka z administrace
 *
 * Administrace PPL i Podání Online vrátí štítky celé dávky v jednom PDF
 * a nepoznačí, který je čí. Přiřazují se proto podle textu na štítku:
 * číslo objednávky (reference, VS), jméno příjemce, PSČ, telefon. Štítek,
 * u kterého si aplikace jistá není, se k ničemu nepřiřadí — špatný štítek
 * na balíku je horší než žádný.
 */
import { app } from 'electron';
import fs from 'fs';
import path from 'path';
import { getDb } from './db';
import type { DopravceId } from '../shared/tisk';
import type { StitekObjednavky, TiskVysledek } from '../shared/types';

function schema(): void {
  getDb().exec(`
    CREATE TABLE IF NOT EXISTS stitky_obj (
      code TEXT PRIMARY KEY,
      dopravce TEXT NOT NULL DEFAULT '',
      soubor TEXT NOT NULL DEFAULT '',
      cislo TEXT NOT NULL DEFAULT '',
      zdroj TEXT NOT NULL DEFAULT '',
      kdy TEXT NOT NULL DEFAULT '',
      vytisknuto TEXT NOT NULL DEFAULT ''
    );
  `);
}

function slozka(): string {
  const dir = path.join(app.getPath('userData'), 'stitky', 'objednavky');
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}

const bezpecne = (code: string) => code.replace(/[^\w.-]+/g, '_').slice(0, 60) || 'objednavka';

function radek(r: any): StitekObjednavky {
  return {
    code: String(r.code), dopravce: String(r.dopravce) as DopravceId, soubor: String(r.soubor),
    cislo: String(r.cislo ?? ''), zdroj: String(r.zdroj ?? ''), kdy: String(r.kdy ?? ''), vytisknuto: String(r.vytisknuto ?? '')
  };
}

/** Uloží štítek k objednávce (přepíše starší) */
export function ulozStitek(code: string, dopravce: DopravceId, pdf: Buffer, info: { cislo?: string; zdroj?: string } = {}): StitekObjednavky {
  schema();
  const soubor = path.join(slozka(), `${bezpecne(code)}.pdf`);
  fs.writeFileSync(soubor, pdf);
  const kdy = new Date().toISOString();
  getDb().prepare(
    `INSERT INTO stitky_obj (code, dopravce, soubor, cislo, zdroj, kdy, vytisknuto) VALUES (?,?,?,?,?,?,'')
     ON CONFLICT(code) DO UPDATE SET dopravce = excluded.dopravce, soubor = excluded.soubor,
       cislo = CASE WHEN excluded.cislo <> '' THEN excluded.cislo ELSE stitky_obj.cislo END,
       zdroj = excluded.zdroj, kdy = excluded.kdy, vytisknuto = ''`
  ).run(code, dopravce, soubor, info.cislo ?? '', info.zdroj ?? '', kdy);
  return { code, dopravce, soubor, cislo: info.cislo ?? '', zdroj: info.zdroj ?? '', kdy, vytisknuto: '' };
}

export function stitekPro(code: string): StitekObjednavky | null {
  schema();
  const r = getDb().prepare('SELECT * FROM stitky_obj WHERE code = ?').get(code) as any;
  if (!r || !fs.existsSync(String(r.soubor))) return null;
  return radek(r);
}

/** Stav štítků pro seznam objednávek (jen ty, které v paměti opravdu jsou) */
export function stitkyPro(codes: string[]): Record<string, StitekObjednavky> {
  schema();
  const out: Record<string, StitekObjednavky> = {};
  for (let i = 0; i < codes.length; i += 400) {
    const kus = codes.slice(i, i + 400);
    if (!kus.length) continue;
    const rows = getDb().prepare(`SELECT * FROM stitky_obj WHERE code IN (${kus.map(() => '?').join(',')})`).all(...kus) as any[];
    for (const r of rows) if (fs.existsSync(String(r.soubor))) out[String(r.code)] = radek(r);
  }
  return out;
}

export function oznacVytisknuto(codes: string[]): void {
  if (!codes.length) return;
  schema();
  const kdy = new Date().toISOString();
  const st = getDb().prepare('UPDATE stitky_obj SET vytisknuto = ? WHERE code = ?');
  for (const c of codes) st.run(kdy, c);
}

/** Štítky starší než půl roku pryč — balík je dávno doručený */
export function uklid(): void {
  try {
    schema();
    const hranice = new Date(Date.now() - 183 * 86_400_000).toISOString();
    const stare = getDb().prepare('SELECT code, soubor FROM stitky_obj WHERE kdy < ?').all(hranice) as any[];
    for (const r of stare) { try { fs.unlinkSync(String(r.soubor)); } catch { /* už není */ } }
    getDb().prepare('DELETE FROM stitky_obj WHERE kdy < ?').run(hranice);
  } catch { /* úklid není podmínka */ }
}

/* ---------- přiřazení štítků z dávky k objednávkám ---------- */

export interface ObjednavkaProStitek { code: string; name: string; zip: string; street: string; city: string; phone: string }

const norm = (s: string) => String(s ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
const rx = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** Jak moc text štítku sedí na objednávku (0 = vůbec) */
export function skore(text: string, o: ObjednavkaProStitek): number {
  const t = norm(text);
  const cislice = t.replace(/\D+/g, '');
  let b = 0;
  const kod = norm(o.code).trim();
  if (kod && new RegExp(`(^|[^0-9a-z])${rx(kod)}([^0-9a-z]|$)`).test(t)) b += 10;
  /* VS bez vodicích nul (Balíkovna) */
  else if (/^\d+$/.test(kod) && kod.replace(/^0+/, '').length >= 4
    && new RegExp(`(^|\\D)${kod.replace(/^0+/, '')}(\\D|$)`).test(t)) b += 8;
  for (const slovo of new Set(norm(o.name).split(/[^a-z0-9]+/).filter(w => w.length >= 3))) {
    if (new RegExp(`(^|[^a-z0-9])${rx(slovo)}([^a-z0-9]|$)`).test(t)) b += 4;
  }
  const psc = o.zip.replace(/\s+/g, '');
  if (psc.length >= 4 && cislice.includes(psc)) b += 3;
  const tel = o.phone.replace(/\D+/g, '').slice(-6);
  if (tel.length === 6 && cislice.includes(tel)) b += 3;
  const ulice = norm(o.street).split(/[^a-z]+/).find(w => w.length >= 4);
  if (ulice && t.includes(ulice)) b += 2;
  return b;
}

/**
 * Přiřazení štítků k objednávkám: nejlepší dvojice první, každá objednávka
 * nejvýš jednou… kromě případu, kdy má zásilka víc balíků — pak jsou
 * všechny její štítky stejně dobré a připadnou jí všechny.
 *
 * Pod 5 body (jen PSČ, jen ulice) se nepřiřazuje nic.
 */
export function prirad(stitky: { text: string }[], objednavky: ObjednavkaProStitek[]): (string | null)[] {
  const out: (string | null)[] = stitky.map(() => null);
  const dvojice: { i: number; code: string; b: number }[] = [];
  stitky.forEach((s, i) => objednavky.forEach(o => {
    const b = skore(s.text, o);
    if (b >= 5) dvojice.push({ i, code: o.code, b });
  }));
  dvojice.sort((a, b) => b.b - a.b);
  const nejlepsi = new Map<string, number>();
  for (const d of dvojice) {
    if (out[d.i] !== null) continue;
    /* Jinému štítku tahle objednávka sedí líp — tenhle je možná jiný balík téže zásilky, nebo cizí */
    const uz = nejlepsi.get(d.code);
    if (uz !== undefined && d.b < uz) continue;
    /* Dva štítky stejně dobře na dvě objednávky (stejné jméno a PSČ) — nehádat */
    const druhy = dvojice.find(x => x.i === d.i && x.code !== d.code && x.b === d.b);
    if (druhy) continue;
    out[d.i] = d.code;
    if (uz === undefined) nejlepsi.set(d.code, d.b);
  }
  return out;
}

/** Objednávky z databáze ve tvaru pro přiřazení */
async function objednavkyPro(kody: string[]): Promise<ObjednavkaProStitek[]> {
  const { shipOrders } = await import('./shipexport');
  return shipOrders(kody, '').rows.map(o => ({ code: o.code, name: o.name, zip: o.zip, street: o.street, city: o.city, phone: o.phone }));
}

/** Vyřízne štítky (obdélníky v PDF) do nového PDF — bez převodu na obrázek */
export async function vyrizni(pdf: Buffer, kusy: { strana: number; box: [number, number, number, number] }[]): Promise<Buffer> {
  const { PDFDocument, degrees } = await import('pdf-lib');
  const src = await PDFDocument.load(pdf, { ignoreEncryption: true });
  const out = await PDFDocument.create();
  for (const k of kusy) {
    const sp = src.getPage(k.strana);
    const [l, b, r, t] = k.box;
    const emb = await out.embedPage(sp, { left: l, bottom: b, right: r, top: t });
    const page = out.addPage([r - l, t - b]);
    page.drawPage(emb, { x: 0, y: 0, width: r - l, height: t - b });
    const rot = sp.getRotation().angle;
    if (rot) page.setRotation(degrees(rot));
  }
  return Buffer.from(await out.save());
}

/**
 * Dávka štítků z administrace → štítky u objednávek.
 * Vrací, které objednávky štítek dostaly a kolik štítků zůstalo bez páru.
 */
export async function rozdelAUloz(pdf: Buffer, kody: string[], dopravce: DopravceId, zdroj = 'portál'):
  Promise<{ prirazeno: string[]; bezPary: number; stitku: number }> {
  if (!kody.length) return { prirazeno: [], bezPary: 0, stitku: 0 };
  const tisk = await import('./tisk');
  const rozlozeni = tisk.nastaveni().dopravci[dopravce]?.rozlozeni ?? 'auto';
  const kusy = await tisk.rozdelPdf(pdf, rozlozeni);
  if (!kusy.length) return { prirazeno: [], bezPary: 0, stitku: 0 };
  let komu: (string | null)[];
  if (kody.length === 1 && kusy.every(k => !k.text.trim())) {
    /* Jediná objednávka a štítek bez textu (obrázek) — jiný být nemůže */
    komu = kusy.map(() => kody[0]);
  } else {
    komu = prirad(kusy, await objednavkyPro(kody));
  }
  const prirazeno: string[] = [];
  for (const code of new Set(komu.filter((c): c is string => !!c))) {
    const moje = kusy.filter((_, i) => komu[i] === code);
    ulozStitek(code, dopravce, await vyrizni(pdf, moje), { zdroj });
    prirazeno.push(code);
  }
  return { prirazeno, bezPary: komu.filter(c => !c).length, stitku: kusy.length };
}

/* ---------- tisk u objednávky ---------- */

/** Dopravce objednávky podle názvu dopravy (jak to nastavení u dopravců říká) */
export async function dopravceObjednavky(code: string): Promise<DopravceId | null> {
  const r = getDb().prepare('SELECT shipment FROM shop_orders WHERE code = ?').get(code) as any;
  const doprava = String(r?.shipment ?? '');
  if (!doprava) return null;
  const sedi = (vzor: string, zaloha: string) => { try { return new RegExp(vzor || zaloha, 'i').test(doprava); } catch { return false; } };
  const { packetaSetup } = await import('./packeta');
  const { pplSetup } = await import('./ppl');
  const { balikovnaSetup } = await import('./balikovna');
  if (sedi(packetaSetup().carrier, 'Zásilkovna|Zasilkovna|Packeta')) return 'zasilkovna';
  if (sedi(pplSetup().carrier, 'PPL')) return 'ppl';
  if (sedi(balikovnaSetup().carrier, 'Balíkovna|Balikovna')) return 'balikovna';
  return null;
}

/**
 * Tisk štítku jedné objednávky.
 *
 *  1. štítek je v paměti → vytiskne se (nic se nestahuje),
 *  2. Zásilkovna / PPL s API → zásilka se založí (je-li třeba), štítek
 *     stáhne, uloží a vytiskne — na pozadí,
 *  3. PPL a Balíkovna bez API → `potreba: 'podani'`: rozhraní spustí
 *     podání přes administraci (naučený postup) jen pro tuhle objednávku.
 */
export async function tiskniObjednavku(code: string, start?: number):
  Promise<{ vysledek: TiskVysledek | null; potreba: '' | 'podani'; dopravce: DopravceId | null; zprava: string }> {
  const tisk = await import('./tisk');
  const ulozeny = stitekPro(code);
  if (ulozeny) {
    const out = await tisk.vytiskni(fs.readFileSync(ulozeny.soubor), `Štítek ${code}`, [code],
      { dopravce: ulozeny.dopravce, start, rozlozeni: '1' });
    return { vysledek: out, potreba: '', dopravce: ulozeny.dopravce, zprava: tisk.zpravaOTisku(out, 1) };
  }
  const dopravce = await dopravceObjednavky(code);
  if (!dopravce) throw new Error(`U objednávky ${code} nepoznám dopravce — název dopravy nesedí na Zásilkovnu, PPL ani Balíkovnu.`);
  if (dopravce === 'zasilkovna') {
    const packeta = await import('./packeta');
    if (!packeta.packetaSetup().hasPassword) throw new Error('Zásilkovna: chybí API heslo (Nastavení → Doprava a doklady).');
    if (!packeta.packetsFor([code]).some(p => p.packetId)) {
      const res = await packeta.createPackets([code]);
      if (!res.created.length) throw new Error(`Zásilkovna: ${res.failed[0]?.reason ?? 'zásilku se nepodařilo založit'}`);
    }
    const r = await packeta.labelsPdf([code], { start });
    return { vysledek: r.vysledek, potreba: '', dopravce, zprava: r.vysledek ? tisk.zpravaOTisku(r.vysledek, r.count) : 'Štítek nepřišel.' };
  }
  if (dopravce === 'ppl') {
    const pplapi = await import('./pplapi');
    if (pplapi.pripraveno()) {
      const r = await pplapi.odeslat([code], [], undefined, { start });
      if (!r.created.length) throw new Error(`PPL: ${r.failed[0]?.reason ?? r.note ?? 'zásilku se nepodařilo založit'}`);
      return { vysledek: null, potreba: '', dopravce, zprava: r.printed ? `Štítek PPL ${code} se tiskne.` : (r.note || `Štítek PPL ${code} je uložený.`) };
    }
  }
  return { vysledek: null, potreba: 'podani', dopravce, zprava: '' };
}

export const __test = { prirad, skore, norm };
