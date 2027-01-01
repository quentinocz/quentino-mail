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
import { app, BrowserWindow } from 'electron';
import fs from 'fs';
import path from 'path';
import { getDb } from './db';
import { telefon } from './tiskTelefon';
import { STITKY_SQL } from './pozdniTabulky';
import { srovnejDoklady } from './telefonSdileni';
import type { DopravceId } from '../shared/tisk';
import type { StitekObjednavky, StitkyVysledek, TiskVysledek, ZasobnikPolozka } from '../shared/types';

function schema(): void {
  getDb().exec(STITKY_SQL);
}

/** Rozhraní ať si obnoví zásobník a značky štítků */
function oznamZmenu() {
  try { for (const w of BrowserWindow.getAllWindows()) if (!w.isDestroyed()) w.webContents.send('stitky:zmena', null); } catch { /* bez oken */ }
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
  if (info.cislo) void import('./sledovani').then(m => m.zaznamenej(code, dopravce, info.cislo!, info.zdroj === 'api' ? 'api' : 'štítek')).catch(() => {});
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

/** Víc PDF do jednoho (stránky za sebou) */
export async function spojPdf(pdfs: Buffer[]): Promise<Buffer> {
  if (pdfs.length === 1) return pdfs[0];
  const { PDFDocument } = await import('pdf-lib');
  const out = await PDFDocument.create();
  for (const one of pdfs) {
    try {
      const doc = await PDFDocument.load(one, { ignoreEncryption: true });
      (await out.copyPages(doc, doc.getPageIndices())).forEach(p => out.addPage(p));
    } catch { /* poškozené PDF se vynechá — ostatní štítky se vytisknou */ }
  }
  return Buffer.from(await out.save());
}

/** Objednávky z databáze ve tvaru pro přiřazení */
export async function objednavkyProStitek(kody: string[]): Promise<ObjednavkaProStitek[]> {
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
    komu = prirad(kusy, await objednavkyProStitek(kody));
  }
  const prirazeno: string[] = [];
  const { cisloZeStitku } = await import('./sledovani');
  for (const code of new Set(komu.filter((c): c is string => !!c))) {
    const moje = kusy.filter((_, i) => komu[i] === code);
    /* Sledovací číslo z textu štítku — pro okno Sledování a import do Upgates */
    const cislo = cisloZeStitku(moje.map(k => k.text).join('\n'), dopravce);
    ulozStitek(code, dopravce, await vyrizni(pdf, moje), { zdroj, cislo });
    prirazeno.push(code);
  }
  return { prirazeno, bezPary: komu.filter(c => !c).length, stitku: kusy.length };
}

/* ---------- podané zásilky ---------- */

/** Zásilky podané přes aplikaci (administrace bez API) — u nich se štítek jen stahuje */
export function zaznamenejPodani(kody: string[], dopravce: DopravceId, zpusob = ''): void {
  if (!kody.length) return;
  schema();
  const kdy = new Date().toISOString();
  const st = getDb().prepare(
    `INSERT INTO podani_obj (code, dopravce, zpusob, kdy) VALUES (?,?,?,?)
     ON CONFLICT(code) DO UPDATE SET dopravce = excluded.dopravce, zpusob = excluded.zpusob, kdy = excluded.kdy`);
  for (const c of kody) st.run(c, dopravce, zpusob, kdy);
}

/**
 * Je zásilka u dopravce už podaná? Podle toho, co o ní aplikace ví:
 * podání přes aplikaci, založená zásilka v API, nebo sledovací číslo
 * v objednávce z e-shopu (podaná jinak — v administraci, modulem e-shopu).
 */
export async function jePodana(code: string, dopravce: DopravceId): Promise<boolean> {
  schema();
  if (getDb().prepare('SELECT 1 FROM podani_obj WHERE code = ?').get(code)) return true;
  if (dopravce === 'zasilkovna') {
    const packeta = await import('./packeta');
    if (packeta.packetsFor([code]).some(p => p.packetId)) return true;
  }
  if (dopravce === 'ppl') {
    const pplapi = await import('./pplapi');
    if (pplapi.zasilkyPro([code]).length) return true;
  }
  if (dopravce === 'balikovna') {
    const cpostapi = await import('./cpostapi');
    if (cpostapi.zasilkyPro([code]).length) return true;
  }
  try {
    return !!getDb().prepare("SELECT tracking FROM shop_orders WHERE code = ? AND tracking <> ''").get(code);
  } catch { return false; }
}

/** Záznamy o podání (kdo, jak, kdy) — pro ikonky u objednávek */
export function podaniPro(codes: string[]): Record<string, { dopravce: string; zpusob: string; kdy: string }> {
  schema();
  const out: Record<string, { dopravce: string; zpusob: string; kdy: string }> = {};
  for (let i = 0; i < codes.length; i += 400) {
    const kus = codes.slice(i, i + 400);
    if (!kus.length) continue;
    for (const r of getDb().prepare(`SELECT * FROM podani_obj WHERE code IN (${kus.map(() => '?').join(',')})`).all(...kus) as any[]) {
      out[String(r.code)] = { dopravce: String(r.dopravce ?? ''), zpusob: String(r.zpusob ?? ''), kdy: String(r.kdy ?? '') };
    }
  }
  return out;
}

/* ---------- zásobník ---------- */

/**
 * Zásobník: štítky odložené na společný tisk. Patrik (23. 12.): „přidej
 * možnost štítky postupně načítat do zásobníku a pak vytisknout najednou,
 * případně tisk ihned". Na arch A4 se pak skládají všechny za sebou.
 */
export function zasobnik(): ZasobnikPolozka[] {
  schema();
  const rows = getDb().prepare(
    `SELECT s.*, z.pridano AS pridano FROM stitky_zasobnik z JOIN stitky_obj s ON s.code = z.code ORDER BY z.pridano`
  ).all() as any[];
  let jmena: Record<string, string> = {};
  try {
    const kody = rows.map(r => String(r.code));
    if (kody.length) {
      jmena = Object.fromEntries((getDb().prepare(`SELECT code, name FROM shop_orders WHERE code IN (${kody.map(() => '?').join(',')})`)
        .all(...kody) as any[]).map(r => [String(r.code), String(r.name ?? '')]));
    }
  } catch { jmena = {}; }
  return rows.filter(r => fs.existsSync(String(r.soubor))).map(r => ({ ...radek(r), pridano: String(r.pridano ?? ''), jmeno: jmena[String(r.code)] ?? '' }));
}

export const zasobnikPocet = () => zasobnik().length;

/** Do zásobníku jdou jen objednávky, jejichž štítek je v paměti */
export function pridejDoZasobniku(kody: string[]): string[] {
  schema();
  const kdy = new Date().toISOString();
  const pridane = kody.filter(c => stitekPro(c));
  const st = getDb().prepare('INSERT OR IGNORE INTO stitky_zasobnik (code, pridano) VALUES (?,?)');
  for (const c of pridane) st.run(c, kdy);
  if (pridane.length) oznamZmenu();
  return pridane;
}

export function odeberZeZasobniku(kody: string[]): void {
  schema();
  const st = getDb().prepare('DELETE FROM stitky_zasobnik WHERE code = ?');
  for (const c of kody) st.run(c);
  oznamZmenu();
}

export function vyprazdniZasobnik(): void {
  schema();
  getDb().exec('DELETE FROM stitky_zasobnik');
  oznamZmenu();
}

/* ---------- získání a tisk štítků ---------- */

/**
 * Štítky k objednávkám do paměti — bez tisku.
 *
 *  - uložený štítek: hotovo,
 *  - Zásilkovna: založená zásilka (nebo číslo Z… ze sledovacího čísla
 *    v e-shopu) → štítek z API; nezaložená → `podat` (nebo s `podat`
 *    rovnou založit),
 *  - PPL s API: založená → štítek z API; jinak `podat` / založit,
 *  - PPL a Balíkovna bez API: podaná (nebo `podano`) → štítky z
 *    administrace naučeným postupem; jinak `podat`.
 */
export async function ziskejStitky(kody: string[], volby: { podat?: boolean; podano?: boolean; poznamky?: { code: string; text: string }[] } = {}):
  Promise<Pick<StitkyVysledek, 'hotove' | 'podat' | 'chybi'>> {
  srovnejDoklady();
  const hotove: string[] = [];
  const podat: StitkyVysledek['podat'] = [];
  const chybi: StitkyVysledek['chybi'] = [];
  const skupiny: Record<DopravceId, string[]> = { zasilkovna: [], ppl: [], balikovna: [] };
  for (const code of kody) {
    if (stitekPro(code)) { hotove.push(code); continue; }
    const d = await dopravceObjednavky(code);
    if (!d) { chybi.push({ code, proc: 'nepoznám dopravce — přiřaď dopravu v okně Dopravci' }); continue; }
    skupiny[d].push(code);
  }
  /*
   * Pojistka proti druhému balíku: podaná jinde (na druhém zařízení,
   * v administraci) a tady o ní chybí číslo. Znovu se nezakládá.
   */
  const podaneJinde = volby.podat ? podaniPro(kody) : {};
  const bezPodanych = (nezname: string[]) => nezname.filter(c => {
    const p = podaneJinde[c];
    if (p) chybi.push({ code: c, proc: `zásilka už je podaná (${p.zpusob}) — štítek přijde ze zařízení, kde se podávala` });
    return !p;
  });
  const hotovo = (cs: string[]) => cs.forEach(c => { if (stitekPro(c)) hotove.push(c); else if (!chybi.some(x => x.code === c)) chybi.push({ code: c, proc: 'štítek nepřišel' }); });

  /* Zásilkovna */
  if (skupiny.zasilkovna.length) {
    const packeta = await import('./packeta');
    if (!packeta.packetaSetup().hasPassword) skupiny.zasilkovna.forEach(c => chybi.push({ code: c, proc: 'Zásilkovna: chybí API heslo' }));
    else {
      const zname = new Set(packeta.packetsFor(skupiny.zasilkovna, true).filter(p => p.packetId).map(p => p.code));
      const nezname = bezPodanych(skupiny.zasilkovna.filter(c => !zname.has(c)));
      if (volby.podat && nezname.length) {
        const res = await packeta.createPackets(nezname, volby.poznamky ?? []);
        res.created.forEach(p => zname.add(p.code));
        res.failed.forEach(f => chybi.push({ code: f.code, proc: f.reason }));
      } else nezname.forEach(c => podat.push({ code: c, dopravce: 'zasilkovna' }));
      const ty = skupiny.zasilkovna.filter(c => zname.has(c));
      if (ty.length) {
        try { await packeta.labelsPdf(ty, { tisknout: false }); } catch (e: any) { ty.forEach(c => chybi.push({ code: c, proc: String(e?.message ?? e) })); }
        hotovo(ty);
      }
    }
  }

  /* PPL */
  const pplPortal: string[] = [];
  if (skupiny.ppl.length) {
    const pplapi = await import('./pplapi');
    if (pplapi.pripraveno()) {
      const zname = new Set(pplapi.zasilkyPro(skupiny.ppl).map(z => z.code));
      const nezname = bezPodanych(skupiny.ppl.filter(c => !zname.has(c)));
      if (!volby.podat && !volby.podano) nezname.forEach(c => podat.push({ code: c, dopravce: 'ppl' }));
      if (volby.podano) pplPortal.push(...nezname);
      const ty = skupiny.ppl.filter(c => zname.has(c) || (volby.podat && nezname.includes(c)));
      if (ty.length) {
        const r = await pplapi.odeslat(ty, volby.poznamky ?? [], async () => ({ vytisknuto: 0, soubor: '', poznamka: '' }), {
          ulozit: (code, pdf, cislo) => { ulozStitek(code, 'ppl', pdf, { cislo, zdroj: 'api' }); }
        });
        r.failed.filter(f => ty.includes(f.code)).forEach(f => chybi.push({ code: f.code, proc: f.reason }));
        hotovo(ty.filter(c => !r.failed.some(f => f.code === c)));
      }
    } else pplPortal.push(...skupiny.ppl);
  }

  /* Balíkovna přes API České pošty — jako PPL */
  const balPortal: string[] = [];
  if (skupiny.balikovna.length) {
    const cpostapi = await import('./cpostapi');
    if (cpostapi.pripraveno()) {
      const zname = new Set(cpostapi.zasilkyPro(skupiny.balikovna).map(z => z.code));
      const nezname = bezPodanych(skupiny.balikovna.filter(c => !zname.has(c)));
      if (!volby.podat && !volby.podano) nezname.forEach(c => podat.push({ code: c, dopravce: 'balikovna' }));
      if (volby.podano) balPortal.push(...nezname);
      const ty = skupiny.balikovna.filter(c => zname.has(c) || (volby.podat && nezname.includes(c)));
      if (ty.length) {
        const r = await cpostapi.odeslat(ty, volby.poznamky ?? [], async () => ({ vytisknuto: 0, soubor: '', poznamka: '' }), {
          ulozit: (code, pdf, cislo) => { ulozStitek(code, 'balikovna', pdf, { cislo, zdroj: 'api' }); }
        });
        r.failed.filter(f => ty.includes(f.code)).forEach(f => chybi.push({ code: f.code, proc: f.reason }));
        hotovo(ty.filter(c => !r.failed.some(f => f.code === c)));
      }
    } else balPortal.push(...skupiny.balikovna);
  }

  /* Telefon administraci dopravce neobsluhuje — štítek mu pošle Mac přes sdílenou složku */
  if (telefon) {
    for (const [dopravce, cs] of [['PPL', pplPortal], ['Balíkovna', balPortal]] as const) {
      cs.forEach(c => chybi.push({ code: c, proc: `${dopravce} bez API: štítek stáhni na Macu, do telefonu přijde sám` }));
    }
    return { hotove: [...new Set(hotove)], podat: podat.filter(p => !chybi.some(x => x.code === p.code)), chybi };
  }

  /* Administrace bez API (PPL, Balíkovna): podané → štítky naučeným postupem */
  const postup = await import('./postup');
  for (const [portal, dopravce, cs] of [['ppl', 'ppl', pplPortal], ['cposta', 'balikovna', balPortal]] as const) {
    if (!cs.length) continue;
    const podane: string[] = [];
    for (const c of cs) {
      if (volby.podano || await jePodana(c, dopravce)) podane.push(c);
      else podat.push({ code: c, dopravce });
    }
    if (!podane.length) continue;
    try {
      const r = await postup.stitkyBezPodani(portal, podane, false);
      if (!r.hotovo) podane.forEach(c => { if (!stitekPro(c)) chybi.push({ code: c, proc: r.poznamka }); });
      zaznamenejPodani(podane.filter(c => stitekPro(c)), dopravce, 'štítky');
      hotovo(podane);
    } catch (e: any) {
      podane.forEach(c => chybi.push({ code: c, proc: String(e?.message ?? e) }));
    }
  }
  if (volby.podat) srovnejDoklady();
  return { hotove: [...new Set(hotove)], podat, chybi: chybi.filter((x, i, a) => a.findIndex(y => y.code === x.code) === i) };
}

/**
 * Uložené štítky na tiskárnu — po skupinách podle toho, kam se tisknou.
 * Štítky různých dopravců na stejný druh archu jdou na jeden arch
 * (Zásilkovna i PPL na „4 na A4" = jeden list, ne dva načaté).
 */
export async function tiskniUlozene(kody: string[], volby: { start?: number; ihned?: boolean } = {}): Promise<TiskVysledek[]> {
  const tisk = await import('./tisk');
  const n = tisk.nastaveni();
  const skupiny = new Map<string, { cil: { kam: 'termo' | 'a4' | 'pdf'; arch?: any }; kody: string[]; pdfs: Buffer[]; dopravce: DopravceId }>();
  for (const code of kody) {
    const s = stitekPro(code);
    if (!s) continue;
    const c = n.dopravci[s.dopravce];
    const klic = c.kam === 'a4' ? `a4:${c.arch}` : c.kam;
    if (!skupiny.has(klic)) skupiny.set(klic, { cil: c.kam === 'a4' ? { kam: 'a4', arch: c.arch } : { kam: c.kam }, kody: [], pdfs: [], dopravce: s.dopravce });
    const g = skupiny.get(klic)!;
    g.kody.push(code);
    g.pdfs.push(fs.readFileSync(s.soubor));
  }
  const out: TiskVysledek[] = [];
  let startPouzit = false;
  for (const g of skupiny.values()) {
    const start = g.cil.kam === 'a4' && !startPouzit ? volby.start : undefined;
    if (g.cil.kam === 'a4') startPouzit = true;
    out.push(await tisk.vytiskni(await spojPdf(g.pdfs), g.kody.length === 1 ? `Štítek ${g.kody[0]}` : `Štítky ${g.kody.length}×`, g.kody,
      { dopravce: g.dopravce, cil: g.cil, start, rozlozeni: 'auto', ihned: volby.ihned }));
  }
  return out;
}

function zprava(vysledky: TiskVysledek[], hotove: number, tisk: { zpravaOTisku: (o: TiskVysledek, n: number) => string }): string {
  if (!vysledky.length) return hotove ? 'Štítky jsou uložené.' : '';
  return vysledky.map(v => tisk.zpravaOTisku(v, v.vytisknuto || hotove)).join(' ');
}

/** Tisk štítků k objednávkám — hned (tlačítko u objednávky, výběr) */
export async function tiskniObjednavky(kody: string[], volby: { start?: number; podat?: boolean; podano?: boolean; poznamky?: { code: string; text: string }[] } = {}): Promise<StitkyVysledek> {
  const tisk = await import('./tisk');
  const z = await ziskejStitky(kody, volby);
  const vysledky = z.hotove.length ? await tiskniUlozene(z.hotove, { start: volby.start, ihned: true }) : [];
  if (z.hotove.length) odeberZeZasobniku(z.hotove);
  return { ...z, vysledky, vytisknuto: vysledky.reduce((a, v) => a + v.vytisknuto, 0), zprava: zprava(vysledky, z.hotove.length, tisk) };
}

/** Štítky k objednávkám do zásobníku — vytisknou se později najednou */
export async function doZasobniku(kody: string[], volby: { podat?: boolean; podano?: boolean; poznamky?: { code: string; text: string }[] } = {}): Promise<StitkyVysledek> {
  const z = await ziskejStitky(kody, volby);
  const pridane = pridejDoZasobniku(z.hotove);
  return { ...z, vysledky: [], vytisknuto: 0, zprava: pridane.length ? `V zásobníku: ${zasobnikPocet()} štítků.` : '' };
}

/** Celý zásobník (nebo jeho část) na tiskárnu */
export async function tiskniZasobnik(volby: { start?: number; kody?: string[] } = {}): Promise<StitkyVysledek> {
  const tisk = await import('./tisk');
  const kody = volby.kody?.length ? volby.kody : zasobnik().map(z => z.code);
  if (!kody.length) return { hotove: [], podat: [], chybi: [], vysledky: [], vytisknuto: 0, zprava: 'Zásobník je prázdný.' };
  const vysledky = await tiskniUlozene(kody, { start: volby.start, ihned: true });
  odeberZeZasobniku(kody);
  return { hotove: kody, podat: [], chybi: [], vysledky, vytisknuto: vysledky.reduce((a, v) => a + v.vytisknuto, 0), zprava: zprava(vysledky, kody.length, tisk) };
}

/** Dopravce objednávky podle názvu dopravy (jak to nastavení u dopravců říká) */
export async function dopravceObjednavky(code: string): Promise<DopravceId | null> {
  return (await import('./dopravci')).dopravceObjednavky(code);
}

/**
 * Štítek jedné objednávky — pro tisk po zabalení. Ten se řídí nastavením
 * „hned / do zásobníku"; ruční tisk jde přes `tiskniObjednavky`.
 */
export async function tiskniObjednavku(code: string, start?: number):
  Promise<{ vysledek: TiskVysledek | null; potreba: '' | 'podani'; dopravce: DopravceId | null; zprava: string }> {
  const tisk = await import('./tisk');
  const s = stitekPro(code);
  if (!s) return { vysledek: null, potreba: 'podani', dopravce: await dopravceObjednavky(code), zprava: '' };
  const [out] = await tiskniUlozene([code], { start, ihned: false });
  return { vysledek: out ?? null, potreba: '', dopravce: s.dopravce, zprava: out ? tisk.zpravaOTisku(out, 1) : '' };
}

export const __test = { prirad, skore, norm };
