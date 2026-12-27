/**
 * Štítky produktů — data a tisk (okno „Štítky produktů").
 *
 * Patrik (26. 12.): „u každého produktu a varianty by si aplikace měla
 * pamatovat použité štítky a možnost tyto spravovat/upravovat/mazat a tedy
 * i znovu použít příště… načíst poslední naskladnění… pro produkty bez
 * štítku použít štítek jiného produktu jako předlohu… volné štítky jen
 * s textem a logem".
 *
 * Štítky se kreslí v okně (stejné rozvržení pro náhled i tisk, viz
 * shared/stitkyProduktu.ts); sem chodí hotové obrázky a hlavní proces je
 * pošle na termotiskárnu, složí na arch A4, nebo uloží do PDF.
 */
import fs from 'fs';
import path from 'path';
import { app, nativeImage, shell } from 'electron';
import { PDFDocument } from 'pdf-lib';
import { getDb, getSetting, setSetting } from './db';
import { normalizujRozlozeni,
  A4, FORMATY, StitekFormat, StitekObsah, VolnyObsah, VYCHOZI_VOLNE, normalizujFormat, normalizujObsah,
  policekNaArchu, poziceNaArchu
} from '../shared/stitkyProduktu';
import type { StitkyNastaveni, StitekProdukt, StitekUlozeny, StitekVolnyUlozeny, StitkyNaskladneni, StitkyTiskVysledek } from '../shared/types';

const KLIC = 'stitkyProduktuNastaveni';

const VYCHOZI: StitkyNastaveni = {
  materialy: ['100 % hedvábí', '100 % bavlna', '100 % polyester', '100 % vlna', 'Pravá kůže', '100 % len'],
  zeme: ['Vyrobeno v Česku', 'Vyrobeno v EU', 'Made in EU'],
  qr: 'odkaz',
  logoCesta: '',
  vlastniFormaty: [],
  formatId: 't-40x30',
  a4Start: {}
};

let pripraveno = false;
function schema(): void {
  if (pripraveno) return;
  getDb().exec(`
    CREATE TABLE IF NOT EXISTS stitky_produktu (
      id TEXT PRIMARY KEY,
      kod TEXT NOT NULL,
      produkt TEXT NOT NULL DEFAULT '',
      nazev TEXT NOT NULL DEFAULT '',
      obsah TEXT NOT NULL DEFAULT '{}',
      format TEXT NOT NULL DEFAULT '',
      vytvoreno TEXT NOT NULL DEFAULT '',
      upraveno TEXT NOT NULL DEFAULT '',
      pouzito TEXT NOT NULL DEFAULT '',
      tisku INTEGER NOT NULL DEFAULT 0
    );
    CREATE INDEX IF NOT EXISTS idx_stitky_produktu_kod ON stitky_produktu(kod);
    CREATE INDEX IF NOT EXISTS idx_stitky_produktu_produkt ON stitky_produktu(produkt);
    CREATE TABLE IF NOT EXISTS stitky_volne (
      id TEXT PRIMARY KEY,
      nazev TEXT NOT NULL DEFAULT '',
      obsah TEXT NOT NULL DEFAULT '{}',
      format TEXT NOT NULL DEFAULT '',
      vytvoreno TEXT NOT NULL DEFAULT '',
      upraveno TEXT NOT NULL DEFAULT '',
      pouzito TEXT NOT NULL DEFAULT '',
      tisku INTEGER NOT NULL DEFAULT 0
    );
  `);
  pripraveno = true;
  /* Volné štítky napoprvé předvyplněné („Děkujeme", „Veselé Vánoce"…) */
  if (getSetting('stitkyVolneZalozeno', '') !== '1') {
    const ted = new Date().toISOString();
    const st = getDb().prepare('INSERT OR IGNORE INTO stitky_volne (id, nazev, obsah, format, vytvoreno, upraveno) VALUES (?,?,?,?,?,?)');
    VYCHOZI_VOLNE.forEach((v, i) => st.run(`vychozi-${i}`, v.nazev, JSON.stringify(v.obsah), 't-50kruh', ted, ted));
    setSetting('stitkyVolneZalozeno', '1');
  }
}

export function __reset(): void { pripraveno = false; }

const novyId = () => `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`;

/* ---------- nastavení ---------- */

export function nastaveni(): StitkyNastaveni {
  let v: any = {};
  try { v = JSON.parse(getSetting(KLIC, '') || '{}'); } catch { v = {}; }
  const seznam = (x: unknown, vych: string[]) => Array.isArray(x) ? x.map(s => String(s).trim()).filter(Boolean).slice(0, 60) : vych;
  return {
    materialy: seznam(v.materialy, VYCHOZI.materialy),
    zeme: seznam(v.zeme, VYCHOZI.zeme),
    qr: v.qr === 'kod' ? 'kod' : 'odkaz',
    logoCesta: String(v.logoCesta ?? ''),
    vlastniFormaty: (Array.isArray(v.vlastniFormaty) ? v.vlastniFormaty : []).map((f: any) => normalizujFormat(f)),
    formatId: String(v.formatId || VYCHOZI.formatId),
    a4Start: v.a4Start && typeof v.a4Start === 'object' ? v.a4Start : {}
  };
}

export function ulozNastaveni(patch: Partial<StitkyNastaveni>): StitkyNastaveni {
  const n = { ...nastaveni(), ...patch };
  if (patch.vlastniFormaty) n.vlastniFormaty = patch.vlastniFormaty.map(f => normalizujFormat(f));
  setSetting(KLIC, JSON.stringify(n));
  return nastaveni();
}

export function formaty(): StitekFormat[] {
  return [...FORMATY, ...nastaveni().vlastniFormaty];
}

export function formatPodleId(id: string): StitekFormat {
  return formaty().find(f => f.id === id) ?? FORMATY[0];
}

/** Vlastní formát: uložit (nový i úprava) */
export function ulozFormat(f: Partial<StitekFormat>): StitekFormat[] {
  const n = nastaveni();
  const novy = normalizujFormat(f);
  const jinde = n.vlastniFormaty.filter(x => x.id !== novy.id);
  ulozNastaveni({ vlastniFormaty: [...jinde, novy] });
  return formaty();
}

export function smazFormat(id: string): StitekFormat[] {
  const n = nastaveni();
  ulozNastaveni({ vlastniFormaty: n.vlastniFormaty.filter(f => f.id !== id), formatId: n.formatId === id ? VYCHOZI.formatId : n.formatId });
  return formaty();
}

/* ---------- produkty ---------- */

/** „Délka: 120cm, Barva: modrá" → „120 cm · modrá" */
export function velikostZVarianty(label: string): string {
  return String(label ?? '').split(/[,;|]/).map(cast => {
    const hodnota = cast.includes(':') ? cast.split(':').slice(1).join(':') : cast;
    return hodnota.trim().replace(/(\d)\s*(cm|mm|m|ml|l|g|kg)\b/gi, '$1 $2');
  }).filter(Boolean).join(' · ');
}

function pocetUlozenych(kody: string[]): Map<string, number> {
  schema();
  const out = new Map<string, number>();
  if (!kody.length) return out;
  for (let i = 0; i < kody.length; i += 400) {
    const kus = kody.slice(i, i + 400);
    for (const r of getDb().prepare(`SELECT kod, COUNT(*) AS n FROM stitky_produktu WHERE kod IN (${kus.map(() => '?').join(',')}) GROUP BY kod`).all(...kus) as any[]) {
      out.set(String(r.kod), Number(r.n) || 0);
    }
  }
  return out;
}

/** Řádek pro výběr: produkt bez variant, nebo jedna varianta */
function radek(p: any, v: any | null): StitekProdukt {
  return {
    kod: v ? String(v.code) : String(p.code),
    produkt: String(p.code),
    nazev: String(p.title_cz || p.title_en || p.code),
    varianta: v ? String(v.label ?? '') : '',
    velikost: v ? velikostZVarianty(String(v.label ?? '')) : '',
    sklad: v ? (v.stock ?? null) : (p.stock ?? null),
    obrazek: p.image ?? null,
    ulozenych: 0
  };
}

/** Hledání produktů pro štítky — všechny varianty pod sebou, s počtem na skladě */
export async function hledej(dotaz: string, limit = 30): Promise<StitekProdukt[]> {
  const { suggestForStockin } = await import('./products');
  const out: StitekProdukt[] = [];
  for (const s of suggestForStockin(dotaz, limit)) {
    const p = { code: s.code, title_cz: s.title, image: s.image, stock: s.stock };
    if (s.variants.length) {
      for (const v of s.variants) out.push(radek(p, { code: v.code, label: v.label, stock: v.stock }));
    } else out.push(radek(p, null));
  }
  const ulozene = pocetUlozenych(out.map(r => r.kod));
  return out.map(r => ({ ...r, ulozenych: ulozene.get(r.kod) ?? 0 }));
}

/** Řádky pro kódy (produkt i varianta); produkt s variantami se rozepíše */
export function radkyPro(kody: string[]): StitekProdukt[] {
  const d = getDb();
  const out: StitekProdukt[] = [];
  const videno = new Set<string>();
  for (const kod of kody) {
    const v = d.prepare('SELECT * FROM product_variants WHERE code = ? COLLATE NOCASE').get(kod) as any;
    if (v) {
      const p = d.prepare('SELECT * FROM products WHERE code = ?').get(v.product_code) as any ?? { code: v.product_code };
      if (!videno.has(v.code)) { videno.add(v.code); out.push(radek(p, v)); }
      continue;
    }
    const p = d.prepare('SELECT * FROM products WHERE code = ? COLLATE NOCASE').get(kod) as any;
    if (!p) continue;
    const varianty = d.prepare('SELECT * FROM product_variants WHERE product_code = ? ORDER BY sort, code').all(p.code) as any[];
    if (varianty.length) for (const vv of varianty) { if (!videno.has(vv.code)) { videno.add(vv.code); out.push(radek(p, vv)); } }
    else if (!videno.has(p.code)) { videno.add(p.code); out.push(radek(p, null)); }
  }
  const ulozene = pocetUlozenych(out.map(r => r.kod));
  return out.map(r => ({ ...r, ulozenych: ulozene.get(r.kod) ?? 0 }));
}

/* ---------- naskladnění ---------- */

export function naskladneni(limit = 12): StitkyNaskladneni[] {
  try {
    const rows = getDb().prepare(
      `SELECT s.id, s.title, s.created_at, s.state, COUNT(i.code) AS polozek, COALESCE(SUM(i.qty), 0) AS kusu
         FROM stockin s LEFT JOIN stockin_items i ON i.session_id = s.id AND i.qty > 0
        GROUP BY s.id ORDER BY s.created_at DESC LIMIT ?`
    ).all(limit) as any[];
    return rows.filter(r => Number(r.polozek) > 0).map(r => ({
      id: String(r.id), nazev: String(r.title || ''), kdy: String(r.created_at || ''), stav: String(r.state || ''),
      polozek: Number(r.polozek) || 0, kusu: Number(r.kusu) || 0
    }));
  } catch { return []; }
}

/** Položky naskladnění s počty, které se naskladňovaly */
export function zNaskladneni(id: string): { radek: StitekProdukt; pocet: number }[] {
  const rows = getDb().prepare('SELECT code, qty FROM stockin_items WHERE session_id = ? AND qty > 0 ORDER BY added_at').all(id) as any[];
  const out: { radek: StitekProdukt; pocet: number }[] = [];
  for (const r of rows) {
    const [radekKodu] = radkyPro([String(r.code)]).filter(x => x.kod.toLowerCase() === String(r.code).toLowerCase());
    const jeden = radekKodu ?? radkyPro([String(r.code)])[0];
    if (jeden) out.push({ radek: jeden, pocet: Math.max(1, Number(r.qty) || 1) });
  }
  return out;
}

/* ---------- uložené štítky ---------- */

function ulozenyZRadku(r: any): StitekUlozeny {
  let obsah: StitekObsah;
  try { obsah = normalizujObsah(JSON.parse(r.obsah || '{}')); } catch { obsah = normalizujObsah({}); }
  return {
    id: String(r.id), kod: String(r.kod), produkt: String(r.produkt), nazev: String(r.nazev), obsah, format: String(r.format || ''),
    vytvoreno: String(r.vytvoreno || ''), upraveno: String(r.upraveno || ''), pouzito: String(r.pouzito || ''), tisku: Number(r.tisku) || 0,
    produktNazev: String(r.produkt_nazev || ''), varianta: String(r.varianta || '')
  };
}

const SELECT_ULOZENE = `SELECT s.*, COALESCE(p.title_cz, p2.title_cz, '') AS produkt_nazev, COALESCE(v.label, '') AS varianta
  FROM stitky_produktu s
  LEFT JOIN product_variants v ON v.code = s.kod
  LEFT JOIN products p ON p.code = s.produkt
  LEFT JOIN products p2 ON p2.code = s.kod`;

/** Uložené štítky — všechny, nebo jen jednoho produktu/varianty (`kod`) či celého produktu (`produkt`) */
export function ulozene(filtr: { kod?: string; produkt?: string; hledat?: string } = {}): StitekUlozeny[] {
  schema();
  const kde: string[] = [];
  const arg: string[] = [];
  if (filtr.kod) { kde.push('s.kod = ?'); arg.push(filtr.kod); }
  if (filtr.produkt) { kde.push('s.produkt = ?'); arg.push(filtr.produkt); }
  if (filtr.hledat?.trim()) {
    kde.push("(s.kod LIKE ? OR s.nazev LIKE ? OR COALESCE(p.title_cz, p2.title_cz, '') LIKE ?)");
    const h = `%${filtr.hledat.trim()}%`;
    arg.push(h, h, h);
  }
  const rows = getDb().prepare(`${SELECT_ULOZENE} ${kde.length ? `WHERE ${kde.join(' AND ')}` : ''}
    ORDER BY CASE WHEN s.pouzito = '' THEN s.upraveno ELSE s.pouzito END DESC LIMIT 500`).all(...arg) as any[];
  return rows.map(ulozenyZRadku);
}

export function ulozStitek(v: { id?: string; kod: string; produkt?: string; nazev?: string; obsah: StitekObsah; format?: string }): StitekUlozeny {
  schema();
  const kod = String(v.kod ?? '').trim();
  if (!kod) throw new Error('Štítek musí patřit k produktu nebo variantě.');
  const ted = new Date().toISOString();
  const obsah = normalizujObsah(v.obsah);
  const produkt = String(v.produkt || '') || (getDb().prepare('SELECT product_code FROM product_variants WHERE code = ?').get(kod) as any)?.product_code || kod;
  const nazev = String(v.nazev ?? '').trim() || `Štítek ${new Date().toLocaleDateString('cs-CZ')}`;
  const id = v.id && getDb().prepare('SELECT 1 FROM stitky_produktu WHERE id = ?').get(v.id) ? v.id : novyId();
  getDb().prepare(
    `INSERT INTO stitky_produktu (id, kod, produkt, nazev, obsah, format, vytvoreno, upraveno) VALUES (?,?,?,?,?,?,?,?)
     ON CONFLICT(id) DO UPDATE SET kod = excluded.kod, produkt = excluded.produkt, nazev = excluded.nazev, obsah = excluded.obsah,
       format = excluded.format, upraveno = excluded.upraveno`
  ).run(id, kod, produkt, nazev, JSON.stringify(obsah), String(v.format ?? ''), ted, ted);
  return ulozenyZRadku(getDb().prepare(`${SELECT_ULOZENE} WHERE s.id = ?`).get(id));
}

export function smazStitek(id: string): boolean {
  schema();
  return getDb().prepare('DELETE FROM stitky_produktu WHERE id = ?').run(id).changes > 0;
}

function oznacPouzite(tabulka: 'stitky_produktu' | 'stitky_volne', pocty: Record<string, number>): void {
  const ted = new Date().toISOString();
  const st = getDb().prepare(`UPDATE ${tabulka} SET pouzito = ?, tisku = tisku + ? WHERE id = ?`);
  for (const [id, n] of Object.entries(pocty)) st.run(ted, n, id);
}

/* ---------- volné štítky ---------- */

function volnyZRadku(r: any): StitekVolnyUlozeny {
  let o: any = {};
  try { o = JSON.parse(r.obsah || '{}'); } catch { o = {}; }
  const obsah: VolnyObsah = { text: String(o.text ?? ''), podtext: String(o.podtext ?? ''), logo: o.logo !== false, rozlozeni: normalizujRozlozeni(o.rozlozeni) };
  return { id: String(r.id), nazev: String(r.nazev), obsah, format: String(r.format || ''), pouzito: String(r.pouzito || ''), tisku: Number(r.tisku) || 0 };
}

export function volne(): StitekVolnyUlozeny[] {
  schema();
  return (getDb().prepare("SELECT * FROM stitky_volne ORDER BY CASE WHEN pouzito = '' THEN upraveno ELSE pouzito END DESC").all() as any[]).map(volnyZRadku);
}

export function ulozVolny(v: { id?: string; nazev?: string; obsah: VolnyObsah; format?: string }): StitekVolnyUlozeny {
  schema();
  const ted = new Date().toISOString();
  const obsah: VolnyObsah = { text: String(v.obsah?.text ?? '').slice(0, 200), podtext: String(v.obsah?.podtext ?? '').slice(0, 200), logo: v.obsah?.logo !== false,
    rozlozeni: normalizujRozlozeni(v.obsah?.rozlozeni) };
  const nazev = String(v.nazev ?? '').trim() || obsah.text.split('\n')[0].slice(0, 40) || 'Volný štítek';
  const id = v.id && getDb().prepare('SELECT 1 FROM stitky_volne WHERE id = ?').get(v.id) ? v.id : novyId();
  getDb().prepare(
    `INSERT INTO stitky_volne (id, nazev, obsah, format, vytvoreno, upraveno) VALUES (?,?,?,?,?,?)
     ON CONFLICT(id) DO UPDATE SET nazev = excluded.nazev, obsah = excluded.obsah, format = excluded.format, upraveno = excluded.upraveno`
  ).run(id, nazev, JSON.stringify(obsah), String(v.format ?? ''), ted, ted);
  return volnyZRadku(getDb().prepare('SELECT * FROM stitky_volne WHERE id = ?').get(id));
}

export function smazVolny(id: string): boolean {
  schema();
  return getDb().prepare('DELETE FROM stitky_volne WHERE id = ?').run(id).changes > 0;
}

/* ---------- QR a logo ---------- */

/**
 * Co je v QR kódu. Výchozí je **odkaz na produkt** (zákazník si ho otevře
 * v telefonu) s kódem varianty za mřížkou — e-shop část za mřížkou
 * nevidí, ale čtečka v aplikaci z ní pozná přesnou variantu. Jde přepnout
 * na holý kód (menší, hustší QR jen pro sklad).
 */
export function qrText(kod: string, n = nastaveni()): string {
  if (n.qr === 'kod') return kod;
  const d = getDb();
  const v = d.prepare('SELECT product_code FROM product_variants WHERE code = ?').get(kod) as any;
  const p = d.prepare('SELECT url_cz, url_sk, url_en FROM products WHERE code = ?').get(v?.product_code ?? kod) as any;
  const url = String(p?.url_cz || p?.url_sk || p?.url_en || '').trim();
  if (!url) return kod;
  return v ? `${url}#v=${encodeURIComponent(kod)}` : url;
}

export function qrTexty(kody: string[]): Record<string, string> {
  const n = nastaveni();
  return Object.fromEntries(kody.map(k => [k, qrText(k, n)]));
}

/** Logo e-shopu pro štítky: vlastní, jinak z poukazů, jinak z podpisu e-mailu */
export async function logo(): Promise<{ data: string; pomer: number; cesta: string } | null> {
  const kandidati = [nastaveni().logoCesta, getSetting('voucherLogo', '') ?? ''];
  try {
    const { listAccounts } = await import('./accounts');
    kandidati.push(...listAccounts().map(a => a.logoPath ?? '').filter(Boolean));
  } catch { /* bez účtů */ }
  for (const p of kandidati) {
    if (!p || !fs.existsSync(p)) continue;
    try {
      const ext = path.extname(p).toLowerCase();
      const mime = ext === '.svg' ? 'image/svg+xml' : ext === '.jpg' || ext === '.jpeg' ? 'image/jpeg' : ext === '.webp' ? 'image/webp' : 'image/png';
      let pomer = 3;
      if (ext !== '.svg') {
        const { width, height } = nativeImage.createFromPath(p).getSize();
        if (width && height) pomer = width / height;
      } else {
        const svg = fs.readFileSync(p, 'utf8');
        const vb = /viewBox=["']\s*[\d.-]+[\s,]+[\d.-]+[\s,]+([\d.]+)[\s,]+([\d.]+)/i.exec(svg);
        if (vb) pomer = Number(vb[1]) / Number(vb[2]) || 3;
      }
      return { data: `data:${mime};base64,${fs.readFileSync(p).toString('base64')}`, pomer, cesta: p };
    } catch { /* další */ }
  }
  return null;
}

/* ---------- tisk ---------- */

/**
 * Tisk hotových štítků z okna. `obrazky` = PNG každého kusu (už
 * rozmnožené podle počtu). Termotiskárna dostane štítky v jejich rozměru,
 * arch A4 se složí od zvoleného políčka (a zapamatuje se, kde příště
 * začít), „jen PDF" uloží soubor do Stažených.
 */
export async function tiskni(v: {
  formatId: string; obrazky?: string[]; kusy?: { png: string; pocet: number }[]; start?: number; jenPdf?: boolean; popis?: string;
  pouzite?: Record<string, number>; volne?: Record<string, number>;
}): Promise<StitkyTiskVysledek> {
  schema();
  const f = formatPodleId(v.formatId);
  /*
   * Okno posílá každý štítek jednou s počtem kusů (`kusy`) — padesát
   * stejných obrázků 100 × 150 by jinak šlo přes IPC padesátkrát.
   */
  const jeObrazek = (o: unknown): o is string => typeof o === 'string' && o.startsWith('data:image/png');
  const celkem = (v.kusy ?? []).reduce((n, k) => n + Math.max(0, Math.round(Number(k?.pocet) || 0)), 0) + (v.obrazky?.length ?? 0);
  if (celkem > 2000) throw new Error('Najednou nejvýš 2000 štítků.');
  const obrazky: string[] = (v.obrazky ?? []).filter(jeObrazek);
  for (const k of v.kusy ?? []) {
    if (!jeObrazek(k?.png)) continue;
    for (let i = 0; i < Math.max(0, Math.round(Number(k.pocet) || 0)); i++) obrazky.push(k.png);
  }
  if (!obrazky.length) throw new Error('Není co tisknout.');
  const popis = v.popis || `Štítky ${f.nazev} ${obrazky.length}×`;
  const tisk = await import('./tisk');
  let vysledek: StitkyTiskVysledek;

  if (f.druh === 'termo') {
    if (v.jenPdf) {
      const pdf = await tisk.pdfZeStitku(obrazky, f.sirka, f.vyska);
      vysledek = { vytisknuto: 0, soubor: doStazenych(pdf, f), poznamka: 'Štítky jsou ve Stažených.', dalsi: 0, listu: 0 };
    } else {
      const r = await tisk.tiskniTermo(obrazky, { sirka: f.sirka, vyska: f.vyska }, popis);
      vysledek = { vytisknuto: r.vytisknuto, soubor: r.soubor, poznamka: r.poznamka, dalsi: 0, listu: 0 };
    }
  } else {
    const n = nastaveni();
    const naArch = policekNaArchu(f);
    const od = Math.min(naArch, Math.max(1, Math.round(v.start ?? n.a4Start[f.id] ?? 1)));
    const arch = await slozArch(f, obrazky, od);
    const dalsi = ((od - 1 + obrazky.length) % naArch) + 1;
    ulozNastaveni({ a4Start: { ...n.a4Start, [f.id]: dalsi } });
    if (!v.jenPdf && await tisk.tiskniArchA4(arch.pdf, popis, obrazky.length)) {
      vysledek = { vytisknuto: obrazky.length, soubor: '', poznamka: '', dalsi, listu: arch.listu };
    } else {
      vysledek = {
        vytisknuto: 0, soubor: doStazenych(arch.pdf, f), dalsi, listu: arch.listu,
        poznamka: v.jenPdf ? 'Arch je ve Stažených.' : 'Arch je ve Stažených — tiskárna A4 není vybraná (Tiskárna štítků → A4).'
      };
    }
  }
  try {
    if (v.pouzite) oznacPouzite('stitky_produktu', v.pouzite);
    if (v.volne) oznacPouzite('stitky_volne', v.volne);
  } catch { /* historie je doplněk */ }
  return vysledek;
}

/** Štítky na arch(y) A4 od políčka `od` (1 = vlevo nahoře) */
export async function slozArch(f: StitekFormat, obrazky: string[], od = 1): Promise<{ pdf: Buffer; listu: number }> {
  const mm = (x: number) => (x / 25.4) * 72;
  const doc = await PDFDocument.create();
  const naArch = policekNaArchu(f);
  let strana = doc.addPage([mm(A4.sirka), mm(A4.vyska)]);
  let listu = 1;
  let index = Math.max(0, od - 1);
  const cache = new Map<string, any>();
  for (const one of obrazky) {
    if (index >= naArch) { strana = doc.addPage([mm(A4.sirka), mm(A4.vyska)]); listu++; index = 0; }
    let img = cache.get(one);
    if (!img) { img = await doc.embedPng(Buffer.from(one.split(',')[1] ?? '', 'base64')); cache.set(one, img); }
    const { x, y } = poziceNaArchu(f, index);
    strana.drawImage(img, { x: mm(x), y: mm(A4.vyska - y - f.vyska), width: mm(f.sirka), height: mm(f.vyska) });
    index++;
  }
  return { pdf: Buffer.from(await doc.save()), listu };
}

function doStazenych(pdf: Buffer, f: StitekFormat): string {
  const cil = path.join(app.getPath('downloads'), `stitky-${f.id}-${new Date().toISOString().slice(0, 10)}-${Date.now().toString(36)}.pdf`);
  fs.writeFileSync(cil, pdf);
  try { shell.showItemInFolder(cil); } catch { /* jen pohodlí */ }
  return cil;
}
