/**
 * Tisk štítků od dopravců — na pozadí, bez dialogu.
 *
 * Patrik (19. 12.): „maximalizuj, co by šlo udělat na pozadí bez
 * vyskočení okna a bez další interakce", tiskárna VEVOR Y428BT, „nejlépe
 * kdyby to umělo s tiskárnou komunikovat i přes Bluetooth".
 *
 * Cesta štítku:
 *  1. PDF od dopravce se uloží do archivu (kdyby se tisklo znovu),
 *  2. skryté okno (#tisk) ho vykreslí v rozlišení tiskárny a rozdělí arch
 *     na jednotlivé štítky 100 × 150 mm,
 *  3. podle nastavení jde na tiskárnu:
 *     - **systémová** (USB, ovladač VEVOR): na Macu přes CUPS (`lp`),
 *       ve Windows tichým tiskem okna — žádný dialog,
 *     - **Bluetooth**: příkazy TSPL rovnou do tiskárny (BLE),
 *     - **sériový port**: Bluetooth SPP (na Macu /dev/cu.…), taky TSPL,
 *     - **jen PDF**: uloží se do Stažených, jako dřív.
 */
import fs from 'fs';
import os from 'os';
import path from 'path';
import { execFile } from 'child_process';
import { app, BrowserWindow, session, shell } from 'electron';
import { PDFDocument, StandardFonts, rgb } from 'pdf-lib';
import { getSetting, setSetting } from './db';
import {
  BLE_SLUZBY, JE_STITKOVA, JE_TISKARNA, TiskNastaveni, normalizujTisk, rozmerVBodech, tsplStitek, zBase64,
  archPodleId, polickaArchu, rozvrhni, pocetPolicek, vmestnej
} from '../shared/tisk';
import type { ArchId, DopravceId, Rozlozeni, TiskKam } from '../shared/tisk';
import type { TiskTiskarna, TiskVysledek, TiskUloha } from '../shared/types';
import { telefon } from './tiskTelefon';

const PRIPONA = telefon?.pripona ?? '';
const KLIC = `tiskStitku${PRIPONA}`;
const HISTORIE = `tiskHistorie${PRIPONA}`;

export function nastaveni(): TiskNastaveni {
  let v: any = {};
  try { v = JSON.parse(getSetting(KLIC, '') || '{}'); } catch { v = {}; }
  /*
   * Telefon začíná s tím, jak tiskne Mac (dopravci, archy, rozměry), ale
   * tiskárny má vlastní — fronta z Macu tu nic neznamená. Bluetooth
   * tiskárna se najde podle jména.
   */
  if (telefon && !Object.keys(v).length) {
    try { v = JSON.parse(getSetting('tiskStitku', '') || '{}'); } catch { v = {}; }
    v = { ...v, rezim: v.rezim === 'bluetooth' ? 'bluetooth' : 'system', tiskarna: '', a4Tiskarna: '', bleId: v.rezim === 'bluetooth' ? String(v.bleNazev ?? '') : '', archStart: {} };
  }
  if (!v.dopravci) v.dopravci = vychoziDopravci(v);
  return normalizujTisk(v);
}

/**
 * Před 23. 12. měla velikost a arch štítku Zásilkovna ve vlastním
 * nastavení („A7 on A4", „přeskočit 2"). Napoprvé se z toho vezme, co
 * dává smysl, ať se tisk nezmění pod rukama.
 */
function vychoziDopravci(v: any): TiskNastaveni['dopravci'] {
  let zas: any = {};
  try { zas = JSON.parse(getSetting('packetaSetup', '') || '{}'); } catch { zas = {}; }
  const format = String(zas.labelFormat ?? '');
  const velikost = /A8/.test(format) ? 'A8' : /A7/.test(format) ? 'A7' : 'A6';
  const termo = v.rezim && v.rezim !== 'pdf';
  const zasilkovna = {
    kam: termo ? 'termo' : /on A4/i.test(format) ? 'a4' : 'termo',
    arch: /A7 on A4/i.test(format) ? '8xA7' : '4xA6', velikost, rozlozeni: 'auto'
  } as const;
  return {
    zasilkovna: { ...zasilkovna },
    ppl: { kam: 'termo', arch: '4xA6', velikost: 'A6', rozlozeni: 'auto' },
    balikovna: { kam: 'termo', arch: '4xA6', velikost: 'A6', rozlozeni: 'auto' }
  };
}

export function ulozNastaveni(patch: Partial<TiskNastaveni>): TiskNastaveni {
  const n = normalizujTisk({ ...nastaveni(), ...(patch ?? {}) });
  setSetting(KLIC, JSON.stringify(n));
  return n;
}

/** Tiskne se rovnou (ne do souboru)? */
export function tiskneRovnou(): boolean {
  const n = nastaveni();
  // Bez vybrané tiskárny ukáže telefon tiskový dialog — taky se tiskne
  return n.rezim === 'system' ? !!n.tiskarna || !!telefon
    : n.rezim === 'bluetooth' ? !!n.bleId
      : n.rezim === 'serial' ? !!n.portNazev
        : false;
}

/** Tiskne se štítek dopravce rovnou (termotiskárna nebo tiskárna A4), nebo jen do PDF? */
export function tiskneRovnouPro(dopravce: DopravceId): boolean {
  const n = nastaveni();
  const kam = n.dopravci[dopravce].kam;
  return kam === 'a4' ? !!n.a4Tiskarna || !!telefon : kam === 'termo' ? tiskneRovnou() : false;
}

/* ---------- skryté okno ---------- */

let proces: BrowserWindow | null = null;
let pripraveno: Promise<BrowserWindow> | null = null;

/** Co má hlavní proces udělat, až prohlížeč nabídne Bluetooth zařízení */
let bleRezim: { hledani: boolean; seznam: { id: string; nazev: string }[]; vyber?: (id: string) => void } = { hledani: false, seznam: [] };

function okno(): Promise<BrowserWindow> {
  if (proces && !proces.isDestroyed() && pripraveno) return pripraveno;
  proces = new BrowserWindow({
    show: false, width: 400, height: 300,
    webPreferences: { contextIsolation: true, sandbox: true, backgroundThrottling: false }
  });
  const win = proces;
  win.on('closed', () => { if (proces === win) { proces = null; pripraveno = null; } });

  /*
   * Prohlížeč se ptá, které Bluetooth zařízení použít. Při hledání v
   * nastavení se seznam ukáže v aplikaci; při tisku se vybere zapamatovaná
   * tiskárna sama — žádné okno s výběrem.
   */
  win.webContents.on('select-bluetooth-device', (event, devices, callback) => {
    event.preventDefault();
    const n = nastaveni();
    const seznam = devices.map(d => ({ id: d.deviceId, nazev: d.deviceName || '(bez jména)' }));
    if (bleRezim.hledani) {
      bleRezim.seznam = seznam;
      bleRezim.vyber = callback;
      oznam('tisk:bleZarizeni', seznam.sort((a, b) => Number(JE_TISKARNA.test(b.nazev)) - Number(JE_TISKARNA.test(a.nazev))));
      return;
    }
    const zname = devices.find(d => d.deviceId === n.bleId)
      ?? devices.find(d => n.bleNazev && d.deviceName === n.bleNazev);
    if (zname) callback(zname.deviceId);
    /* Zatím není v dosahu — prohlížeč pošle další seznam, až ji najde */
  });

  const devUrl = process.env.VITE_DEV_SERVER_URL;
  const nacteno = devUrl
    ? win.loadURL(`${devUrl}#tisk`)
    : win.loadFile(path.join(__dirname, '../../renderer/index.html'), { hash: 'tisk' });
  pripraveno = nacteno.then(async () => {
    for (let i = 0; i < 50; i++) {
      if (await win.webContents.executeJavaScript('!!(window.__tisk && window.__tisk.pripraveno)').catch(() => false)) return win;
      await new Promise(r => setTimeout(r, 100));
    }
    throw new Error('Tiskový proces se nespustil.');
  });
  return pripraveno;
}

/** Zavření skrytého okna — s hlavním oknem, ať nedrží aplikaci naživu */
export function zavriProces(): void {
  if (proces && !proces.isDestroyed()) proces.destroy();
  proces = null;
  pripraveno = null;
}

async function zavolej<T>(fn: string, ...args: unknown[]): Promise<T> {
  if (telefon) return telefon.zavolej<T>(fn, ...args);
  const win = await okno();
  const kod = `window.__tisk.${fn}(...${JSON.stringify(args)})`;
  /* `true` = jako by klikl uživatel: bez toho Bluetooth ani sériový port nejdou otevřít */
  return win.webContents.executeJavaScript(kod, true) as Promise<T>;
}

/**
 * Sériové porty a Bluetooth: povolení pro skryté okno.
 * Ostatní oprávnění zůstávají, jak byla (bez obsluhy Electron povoluje).
 */
export function nastavOpravneni(): void {
  const ses = session.defaultSession;
  ses.setPermissionCheckHandler(() => true);
  ses.setDevicePermissionHandler(() => true);
  ses.on('select-serial-port', (event, ports, wc, callback) => {
    if (!proces || wc !== proces.webContents) return;
    event.preventDefault();
    const n = nastaveni();
    const port = ports.find(p => p.portName === n.portNazev || p.displayName === n.portNazev || p.portId === n.portNazev)
      ?? ports.find(p => JE_TISKARNA.test(`${p.portName} ${p.displayName ?? ''}`));
    callback(port?.portId ?? '');
  });
}

function oznam(kanal: string, data: unknown) {
  for (const w of BrowserWindow.getAllWindows()) if (w !== proces) w.webContents.send(kanal, data);
}

/* ---------- tiskárny ---------- */

export async function tiskarny(): Promise<TiskTiskarna[]> {
  if (telefon) return telefon.tiskarny();
  const win = BrowserWindow.getAllWindows().find(w => !w.isDestroyed() && w !== proces) ?? await okno();
  const list = await win.webContents.getPrintersAsync();
  return list.map(p => ({
    nazev: p.name,
    popis: p.displayName || p.name,
    vychozi: !!(p as any).isDefault,
    stitkova: JE_STITKOVA.test(`${p.name} ${p.displayName} ${p.description ?? ''}`)
  })).sort((a, b) => Number(b.stitkova) - Number(a.stitkova));
}

/** Sériové porty (Bluetooth SPP) — na Macu je párovaná tiskárna vidět jako /dev/cu.… */
export function porty(): string[] {
  if (process.platform === 'win32' || telefon) return [];
  try {
    return fs.readdirSync('/dev').filter(f => f.startsWith('cu.') && !/debug-console|wlan/i.test(f)).map(f => `/dev/${f}`);
  } catch { return []; }
}

/* ---------- Bluetooth: hledání ---------- */

/** Spustí hledání; zařízení přicházejí událostí `tisk:bleZarizeni` */
export async function bleHledej(): Promise<{ id: string; nazev: string; sluzba: string } | null> {
  if (telefon) {
    const out = await telefon.bleHledej();
    if (out) ulozNastaveni({ bleId: out.id, bleNazev: out.nazev, rezim: 'bluetooth' });
    return out;
  }
  bleRezim = { hledani: true, seznam: [] };
  try {
    const out = await zavolej<{ id: string; nazev: string; sluzba: string }>('bleHledej');
    ulozNastaveni({ bleId: out.id, bleNazev: out.nazev, rezim: 'bluetooth' });
    return out;
  } finally {
    bleRezim = { hledani: false, seznam: [] };
  }
}

/** Výběr zařízení ze seznamu (prázdné = zrušit hledání) */
export function bleVyber(id: string): void {
  if (telefon) { telefon.bleVyber(id); return; }
  bleRezim.vyber?.(id);
}

/* ---------- archiv ---------- */

function archivDir(): string {
  const dir = path.join(app.getPath('userData'), 'stitky');
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}

function historie(): TiskUloha[] {
  try { return JSON.parse(getSetting(HISTORIE, '[]') || '[]'); } catch { return []; }
}

export function posledni(): TiskUloha[] {
  return historie().filter(u => fs.existsSync(u.soubor)).slice(0, 30);
}

function zapisHistorii(u: TiskUloha) {
  const h = [u, ...historie().filter(x => x.id !== u.id)].slice(0, 60);
  setSetting(HISTORIE, JSON.stringify(h));
  /* Starší PDF než 60 dní pryč — zabírají místo a nikdo je znovu tisknout nebude */
  try {
    const hranice = Date.now() - 60 * 86_400_000;
    for (const f of fs.readdirSync(archivDir())) {
      const cesta = path.join(archivDir(), f);
      if (fs.statSync(cesta).mtimeMs < hranice) fs.unlinkSync(cesta);
    }
  } catch { /* úklid není podmínka */ }
}

/* ---------- tisk ---------- */

export interface TiskVolby {
  /** Čí štítky — podle toho se vybere tiskárna, arch a rozložení */
  dopravce?: DopravceId;
  /** Arch A4: od kterého políčka začít (jinak první volné na načatém archu) */
  start?: number;
  /** Jak jsou štítky v PDF rozložené (u uložených štítků „1") */
  rozlozeni?: Rozlozeni;
  /** Kam tisknout natvrdo (zásobník: štítky různých dopravců na jeden arch) */
  cil?: { kam: TiskKam; arch?: ArchId };
  /**
   * Tisknout hned, i když je nastavený zásobník — ruční tisk. Bez toho
   * jdou štítky, které přišly samy (po podání, po zabalení), podle
   * nastavení do zásobníku.
   */
  ihned?: boolean;
}

/** Kam se štítky dopravce tisknou */
export function kamPro(dopravce?: DopravceId, n = nastaveni()): TiskKam {
  return dopravce ? n.dopravci[dopravce].kam : 'termo';
}

/** Štítky z PDF i s textem a obdélníkem — pro rozdělení dávky podle objednávek */
export async function rozdelPdf(pdf: Buffer, rozlozeni: Rozlozeni = 'auto'):
  Promise<{ strana: number; box: [number, number, number, number]; text: string }[]> {
  return zavolej('rozdel', pdf.toString('base64'), { rozlozeni });
}

/** Věta pro hlášku: co se s tiskem stalo */
export function zpravaOTisku(out: TiskVysledek, pocet: number): string {
  const ks = `${pocet} ${pocet === 1 ? 'štítek' : pocet < 5 ? 'štítky' : 'štítků'}`;
  if (out.rezim === 'zasobnik') return out.poznamka;
  if (out.pozice) {
    const p = out.pozice;
    const kde = `arch ${archPodleId(p.arch).nazev}, od políčka ${p.od}`;
    return out.vytisknuto ? `Tisknu ${ks} na A4 (${kde}).` : `${out.poznamka || 'Arch je ve Stažených'} (${kde}).`;
  }
  return out.vytisknuto ? `Tisknu ${ks}.` : (out.poznamka || `Štítky jsou uložené: ${out.soubor}`);
}

/**
 * Vytiskne PDF se štítky. `popis` je do historie („Zásilkovna 3×").
 *
 * Podle dopravce jdou štítky na termotiskárnu (role), na arch A4 v běžné
 * tiskárně (od prvního volného políčka), nebo jen do PDF ve Stažených.
 */
export async function vytiskni(pdf: Buffer, popis: string, kody: string[] = [], volby: TiskVolby = {}): Promise<TiskVysledek> {
  const n = nastaveni();
  const kam = volby.cil?.kam ?? kamPro(volby.dopravce, n);
  const dop = volby.dopravce ? n.dopravci[volby.dopravce] : null;
  /* Zásobník: štítky, které jsou uložené u objednávek, počkají na společný tisk */
  if (!volby.ihned && n.poStazeni === 'zasobnik' && kody.length) {
    try {
      const st = await import('./stitky');
      if (kody.every(c => st.stitekPro(c))) {
        st.pridejDoZasobniku(kody);
        return { vytisknuto: 0, soubor: '', rezim: 'zasobnik', poznamka: `Štítky jsou v zásobníku (celkem ${st.zasobnikPocet()}).` };
      }
    } catch { /* bez databáze — tiskne se */ }
  }
  const rozlozeni = volby.rozlozeni ?? dop?.rozlozeni ?? 'auto';
  const id = `${Date.now().toString(36)}`;
  const soubor = path.join(archivDir(), `${new Date().toISOString().slice(0, 10)}-${id}.pdf`);
  fs.writeFileSync(soubor, pdf);
  const uloha: TiskUloha = { id, kdy: new Date().toISOString(), popis, kody, soubor, stitku: 0, rezim: kam === 'termo' ? n.rezim : kam, chyba: '', dopravce: volby.dopravce };
  const doStazenych = (buf: Buffer, pripona = '') => {
    const cil = path.join(app.getPath('downloads'), `stitky-${popis.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'dopravce'}${pripona}-${id}.pdf`);
    fs.writeFileSync(cil, buf);
    return cil;
  };
  try {
    if (telefon) {
      const t = await vytiskniTelefonem(pdf, n, kam, popis, rozlozeni, volby.start, volby.cil?.arch ?? dop?.arch ?? '4xA6');
      uloha.stitku = t.stitku;
      zapisHistorii(uloha);
      oznam('tisk:hotovo', uloha);
      if (t.vysledek.vytisknuto) await oznacVytisknute(kody);
      return { ...t.vysledek, soubor };
    }
    if (kam === 'a4') {
      const arch = archPodleId(volby.cil?.arch ?? dop?.arch ?? '4xA6');
      const od = volby.start ?? n.archStart[arch.id] ?? 1;
      const slozeno = await slozNaArch(pdf, n, arch.id, od, rozlozeni);
      if (!slozeno.stitku) throw new Error('V PDF od dopravce není žádný štítek.');
      uloha.stitku = slozeno.stitku;
      const pozice = { arch: arch.id, od: Math.min(pocetPolicek(arch), Math.max(1, Math.round(od))), dalsi: slozeno.dalsi, listu: slozeno.listu };
      /* Načatý arch: příště od políčka za posledním štítkem */
      ulozNastaveni({ archStart: { ...n.archStart, [arch.id]: slozeno.dalsi } });
      if (!n.a4Tiskarna) {
        const cil = doStazenych(slozeno.pdf, '-a4');
        zapisHistorii(uloha);
        oznam('tisk:hotovo', uloha);
        return { vytisknuto: 0, soubor: cil, rezim: 'pdf', poznamka: 'Arch A4 je ve Stažených — tiskárna A4 není vybraná', pozice };
      }
      await naA4(slozeno.pdf, n);
      zapisHistorii(uloha);
      oznam('tisk:hotovo', uloha);
      await oznacVytisknute(kody);
      return { vytisknuto: slozeno.stitku, soubor, rezim: 'a4', poznamka: '', pozice };
    }
    if (kam === 'pdf' || !tiskneRovnou()) {
      const cil = doStazenych(pdf);
      uloha.stitku = 0;
      zapisHistorii(uloha);
      return { vytisknuto: 0, soubor: cil, rezim: 'pdf', poznamka: kam === 'pdf' ? 'Štítky jsou ve Stažených.' : 'Štítky jsou ve Stažených — tiskárna štítků není nastavená.' };
    }
    const { w, h } = rozmerVBodech(n);
    const stitky = await zavolej<{ png: string; bajty: string; w: number; h: number }[]>('rastr', pdf.toString('base64'), { w, h, dpi: n.dpi, rozlozeni });
    if (!stitky.length) throw new Error('V PDF od dopravce není žádný štítek.');
    uloha.stitku = stitky.length;
    if (n.rezim === 'system') await systemem(stitky.map(s => s.png), n);
    else {
      const data = stitky.map(s => Buffer.from(tsplStitek(zBase64(s.bajty), s.w, s.h, n)).toString('base64'));
      if (n.rezim === 'bluetooth') await zavolej('bleTiskni', data);
      else await zavolej('serialTiskni', data, n.baud);
    }
    zapisHistorii(uloha);
    oznam('tisk:hotovo', uloha);
    await oznacVytisknute(kody);
    return { vytisknuto: stitky.length, soubor, rezim: n.rezim, poznamka: '' };
  } catch (e: any) {
    uloha.chyba = String(e?.message ?? e).replace(/^Error invoking remote method[^:]*:\s*/, '');
    zapisHistorii(uloha);
    oznam('tisk:hotovo', uloha);
    throw new Error(`Tisk štítků: ${uloha.chyba}`);
  }
}

/* ---------- telefon ---------- */

/** Štítek z PDF dopravce do obdélníku na stránce — ve vektorech, bez převodu na obrázek */
function vlozStitek(page: any, emb: any, zdroj: { w: number; h: number; otoceni: number }, cil: { x: number; y: number; w: number; h: number }, degrees: (n: number) => any): void {
  const naBoku = zdroj.otoceni % 180 !== 0;
  const vw = naBoku ? zdroj.h : zdroj.w;
  const vh = naBoku ? zdroj.w : zdroj.h;
  const v = vmestnej(vw, vh, cil.w, cil.h);
  const uhel = (zdroj.otoceni + (v.otocit ? 90 : 0)) % 360;
  const W = zdroj.w * v.k; const H = zdroj.h * v.k;
  const cx = cil.x + cil.w / 2; const cy = cil.y + cil.h / 2;
  const [x, y] = uhel === 90 ? [cx - H / 2, cy + W / 2] : uhel === 180 ? [cx + W / 2, cy + H / 2] : uhel === 270 ? [cx + H / 2, cy - W / 2] : [cx - W / 2, cy - H / 2];
  page.drawPage(emb, { x, y, width: W, height: H, rotate: degrees(-uhel) });
}

/**
 * Štítky z PDF na stránky: po jednom (role), nebo do políček archu.
 * Mac skládá obrázky v 300 dpi; telefon nemá na převod výkon a vektor je
 * stejně ostřejší.
 */
export async function slozVektorove(pdf: Buffer, kusy: { strana: number; box: [number, number, number, number] }[],
  n: TiskNastaveni, a4?: { arch: ArchId; od: number }): Promise<{ pdf: Buffer; dalsi: number; listu: number }> {
  const { degrees } = await import('pdf-lib');
  const src = await PDFDocument.load(pdf, { ignoreEncryption: true });
  const doc = await PDFDocument.create();
  const arch = archPodleId(a4?.arch ?? '4xA6');
  const policka = polickaArchu(arch, n.a4PosunX, n.a4PosunY);
  const { mista, dalsi } = rozvrhni(kusy.length, arch, a4?.od ?? 1);
  const listy: any[] = [];
  for (let i = 0; i < kusy.length; i++) {
    const sp = src.getPage(kusy[i].strana);
    const [l, b, r, t] = kusy[i].box;
    const emb = await doc.embedPage(sp, { left: l, bottom: b, right: r, top: t });
    const zdroj = { w: r - l, h: t - b, otoceni: ((sp.getRotation().angle % 360) + 360) % 360 };
    if (!a4) {
      const page = doc.addPage([MM(n.sirka), MM(n.vyska)]);
      listy.push(page);
      vlozStitek(page, emb, zdroj, { x: 0, y: 0, w: MM(n.sirka), h: MM(n.vyska) }, degrees);
      continue;
    }
    while (listy.length <= mista[i].list) listy.push(doc.addPage([MM(210), MM(297)]));
    const p = policka[mista[i].policko - 1];
    const o = Math.min(n.a4Okraj, p.w / 4, p.h / 4);
    vlozStitek(listy[mista[i].list], emb, zdroj, { x: MM(p.x + o), y: MM(297 - p.y - p.h + o), w: MM(p.w - 2 * o), h: MM(p.h - 2 * o) }, degrees);
  }
  return { pdf: Buffer.from(await doc.save()), dalsi, listu: listy.length };
}

async function vytiskniTelefonem(pdf: Buffer, n: TiskNastaveni, kam: TiskKam, popis: string, rozlozeni: Rozlozeni, start: number | undefined, archId: ArchId):
  Promise<{ stitku: number; vysledek: TiskVysledek }> {
  const t = telefon!;
  const nazev = popis.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[^\w.-]+/g, '-') || 'stitky';
  const prazdny = () => { throw new Error('V PDF od dopravce není žádný štítek.'); };
  if (kam === 'pdf' || (kam === 'termo' && n.rezim === 'pdf')) {
    await t.sdilej(pdf, nazev);
    return { stitku: 0, vysledek: { vytisknuto: 0, soubor: '', rezim: 'pdf', poznamka: 'Štítky jsou v PDF — tisk na tiskárnu zapneš v Nastavení → Tisk.' } };
  }
  if (kam === 'termo' && n.rezim === 'bluetooth') {
    const { w, h } = rozmerVBodech(n);
    const st = await t.zavolej<{ bajty: string; w: number; h: number }[]>('rastr', pdf.toString('base64'), { w, h, dpi: n.dpi, rozlozeni });
    if (!st.length) prazdny();
    await t.zavolej('bleTiskni', { id: n.bleId, nazev: n.bleNazev, sluzby: BLE_SLUZBY },
      st.map(s => Buffer.from(tsplStitek(zBase64(s.bajty), s.w, s.h, n)).toString('base64')));
    return { stitku: st.length, vysledek: { vytisknuto: st.length, soubor: '', rezim: 'bluetooth', poznamka: '' } };
  }
  const kusy = await rozdelPdf(pdf, rozlozeni);
  if (!kusy.length) prazdny();
  const a4 = kam === 'a4';
  const arch = archPodleId(archId);
  const od = Math.min(pocetPolicek(arch), Math.max(1, Math.round(start ?? n.archStart[arch.id] ?? 1)));
  const s = await slozVektorove(pdf, kusy, n, a4 ? { arch: arch.id, od } : undefined);
  const ano = await t.tiskniPdf(s.pdf, { tiskarna: a4 ? n.a4Tiskarna : n.tiskarna, kopie: n.kopie, nazev });
  if (!ano) return { stitku: 0, vysledek: { vytisknuto: 0, soubor: '', rezim: 'pdf', poznamka: 'Tisk zrušen.' } };
  if (a4) ulozNastaveni({ archStart: { ...n.archStart, [arch.id]: s.dalsi } });
  return { stitku: kusy.length, vysledek: { vytisknuto: kusy.length, soubor: '', rezim: a4 ? 'a4' : 'system', poznamka: '',
    ...(a4 ? { pozice: { arch: arch.id, od, dalsi: s.dalsi, listu: s.listu } } : {}) } };
}

async function oznacVytisknute(kody: string[]) {
  if (!kody.length) return;
  try { (await import('./stitky')).oznacVytisknuto(kody); } catch { /* bez databáze (zkoušky) */ }
}

/* ---------- arch A4 ---------- */

const MM = (x: number) => (x / 25.4) * 72;
const DPI_A4 = 300;

/**
 * Štítky z PDF dopravce poskládané na arch A4: každý do svého políčka,
 * první list od políčka `od` (načatý arch), další listy celé.
 *
 * Štítek se vykreslí v 300 dpi do velikosti políčka bez okraje (tiskárna
 * do kraje listu netiskne) a otočí se, když se tak vejde větší.
 */
export async function slozNaArch(pdf: Buffer, n: TiskNastaveni, archId: ArchId, od: number, rozlozeni: Rozlozeni = 'auto'):
  Promise<{ pdf: Buffer; stitku: number; dalsi: number; listu: number }> {
  const arch = archPodleId(archId);
  const policka = polickaArchu(arch, n.a4PosunX, n.a4PosunY);
  const okraj = Math.min(n.a4Okraj, policka[0].w / 4, policka[0].h / 4);
  const vnitrniW = policka[0].w - 2 * okraj;
  const vnitrniH = policka[0].h - 2 * okraj;
  const px = (mm: number) => Math.round((mm / 25.4) * DPI_A4);
  const stitky = await zavolej<{ png: string }[]>('rastr', pdf.toString('base64'), { w: px(vnitrniW), h: px(vnitrniH), dpi: DPI_A4, rozlozeni, sede: true });
  const { mista, dalsi } = rozvrhni(stitky.length, arch, od);
  const doc = await PDFDocument.create();
  const listy: ReturnType<typeof doc.addPage>[] = [];
  for (let i = 0; i < stitky.length; i++) {
    const m = mista[i];
    while (listy.length <= m.list) listy.push(doc.addPage([MM(210), MM(297)]));
    const img = await doc.embedPng(Buffer.from(stitky[i].png.split(',')[1], 'base64'));
    const p = policka[m.policko - 1];
    listy[m.list].drawImage(img, {
      x: MM(p.x + okraj), y: MM(297 - (p.y + okraj + vnitrniH)), width: MM(vnitrniW), height: MM(vnitrniH)
    });
  }
  return { pdf: Buffer.from(await doc.save()), stitku: stitky.length, dalsi, listu: listy.length };
}

/** Arch A4 do běžné tiskárny — přesně 1 : 1, bez zmenšení „na stránku" */
async function naA4(pdf: Buffer, n: TiskNastaveni): Promise<void> {
  if (process.platform === 'win32') {
    /* Windows: tichý tisk PDF neumí bez cizího programu — otevře se k tisku (100 %) */
    const tmp = path.join(os.tmpdir(), `quentino-arch-${Date.now()}.pdf`);
    fs.writeFileSync(tmp, pdf);
    await shell.openPath(tmp);
    return;
  }
  const tmp = path.join(os.tmpdir(), `quentino-arch-${Date.now()}.pdf`);
  fs.writeFileSync(tmp, pdf);
  await new Promise<void>((resolve, reject) => {
    execFile('lp', ['-d', n.a4Tiskarna, '-n', String(n.kopie), '-o', 'media=A4', '-o', 'print-scaling=none', '-o', 'scaling=100', tmp],
      (err, _out, stderr) => {
        setTimeout(() => fs.rm(tmp, () => {}), 60_000);
        if (err) reject(new Error(String(stderr || err.message).trim()));
        else resolve();
      });
  });
}

/** Nastavit, kde na načatém archu začíná volné místo */
export function nastavStart(archId: ArchId, start: number): TiskNastaveni {
  const n = nastaveni();
  return ulozNastaveni({ archStart: { ...n.archStart, [archId]: start } });
}

/**
 * Zkušební arch: obrysy políček s čísly a křížky ve středu. Vytiskne se
 * na obyčejný papír a přiloží k archu se štítky proti světlu — pozná se,
 * o kolik posunout.
 */
export async function zkusebniArchPdf(archId: ArchId, n = nastaveni()): Promise<Buffer> {
  const arch = archPodleId(archId);
  const doc = await PDFDocument.create();
  const page = doc.addPage([MM(210), MM(297)]);
  const font = await doc.embedFont(StandardFonts.HelveticaBold);
  const policka = polickaArchu(arch, n.a4PosunX, n.a4PosunY);
  policka.forEach((p, i) => {
    const y = 297 - p.y - p.h;
    page.drawRectangle({ x: MM(p.x + 1), y: MM(y + 1), width: MM(p.w - 2), height: MM(p.h - 2), borderWidth: 0.8, borderColor: rgb(0, 0, 0), borderDashArray: [4, 3] });
    page.drawRectangle({ x: MM(p.x + n.a4Okraj), y: MM(y + n.a4Okraj), width: MM(p.w - 2 * n.a4Okraj), height: MM(p.h - 2 * n.a4Okraj), borderWidth: 0.4, borderColor: rgb(0.5, 0.5, 0.5) });
    const cx = p.x + p.w / 2; const cy = y + p.h / 2;
    page.drawLine({ start: { x: MM(cx - 6), y: MM(cy) }, end: { x: MM(cx + 6), y: MM(cy) }, thickness: 0.8 });
    page.drawLine({ start: { x: MM(cx), y: MM(cy - 6) }, end: { x: MM(cx), y: MM(cy + 6) }, thickness: 0.8 });
    page.drawText(String(i + 1), { x: MM(cx + 3), y: MM(cy + 3), size: 22, font });
  });
  page.drawText(`Zkusebni arch ${arch.nazev.replace(/[^\x20-\x7e]/g, '')} - posun ${n.a4PosunX} / ${n.a4PosunY} mm, okraj ${n.a4Okraj} mm`,
    { x: MM(12), y: MM(5), size: 8, font });
  return Buffer.from(await doc.save());
}

export async function zkusebniArch(archId: ArchId): Promise<TiskVysledek> {
  const n = nastaveni();
  const pdf = await zkusebniArchPdf(archId, n);
  if (telefon) {
    const ano = await telefon.tiskniPdf(pdf, { tiskarna: n.a4Tiskarna, kopie: 1, nazev: 'zkusebni-arch' });
    return { vytisknuto: ano ? 1 : 0, soubor: '', rezim: 'a4', poznamka: ano ? '' : 'Tisk zrušen.' };
  }
  if (!n.a4Tiskarna) {
    const cil = path.join(app.getPath('downloads'), `zkusebni-arch-${Date.now().toString(36)}.pdf`);
    fs.writeFileSync(cil, pdf);
    return { vytisknuto: 0, soubor: cil, rezim: 'pdf', poznamka: 'Zkušební arch je ve Stažených — tiskárna A4 není vybraná.' };
  }
  await naA4(pdf, n);
  return { vytisknuto: 1, soubor: '', rezim: 'a4', poznamka: '' };
}

/** Systémová tiskárna: PDF z hotových obrazů štítků, tiše do fronty */
async function systemem(png: string[], n: TiskNastaveni): Promise<void> {
  const mm = (x: number) => (x / 25.4) * 72;
  const doc = await PDFDocument.create();
  for (const one of png) {
    const img = await doc.embedPng(Buffer.from(one.split(',')[1], 'base64'));
    const page = doc.addPage([mm(n.sirka), mm(n.vyska)]);
    page.drawImage(img, { x: 0, y: 0, width: mm(n.sirka), height: mm(n.vyska) });
  }
  const bytes = Buffer.from(await doc.save());
  if (process.platform !== 'win32') {
    const tmp = path.join(os.tmpdir(), `quentino-stitky-${Date.now()}.pdf`);
    fs.writeFileSync(tmp, bytes);
    await new Promise<void>((resolve, reject) => {
      execFile('lp', ['-d', n.tiskarna, '-n', String(n.kopie), '-o', `media=Custom.${n.sirka}x${n.vyska}mm`, '-o', 'fit-to-page', tmp],
        (err, _out, stderr) => {
          setTimeout(() => fs.rm(tmp, () => {}), 60_000);
          if (err) reject(new Error(String(stderr || err.message).trim()));
          else resolve();
        });
    });
    return;
  }
  /* Windows: tichý tisk okna s obrazy štítků */
  const win = new BrowserWindow({ show: false, webPreferences: { sandbox: true } });
  try {
    const html = `<!doctype html><html><head><style>@page{size:${n.sirka}mm ${n.vyska}mm;margin:0}
      html,body{margin:0}img{display:block;width:${n.sirka}mm;height:${n.vyska}mm;page-break-after:always}</style></head>
      <body>${png.map(p => `<img src="${p}">`).join('')}</body></html>`;
    await win.loadURL(`data:text/html;charset=utf-8,${encodeURIComponent(html)}`);
    await new Promise<void>((resolve, reject) => {
      win.webContents.print({
        silent: true, deviceName: n.tiskarna, printBackground: true, copies: n.kopie,
        margins: { marginType: 'none' }, pageSize: { width: n.sirka * 1000, height: n.vyska * 1000 }
      }, (ok, chyba) => (ok ? resolve() : reject(new Error(chyba || 'Tiskárna tisk odmítla.'))));
    });
  } finally {
    win.destroy();
  }
}

/* ---------- štítky produktů (hotové obrázky z okna) ---------- */

/** PDF ze štítků: jeden štítek na stránku v jeho rozměru */
export async function pdfZeStitku(png: string[], sirka: number, vyska: number): Promise<Buffer> {
  const mm = (x: number) => (x / 25.4) * 72;
  const doc = await PDFDocument.create();
  /* Stejný štítek se do PDF vloží jednou a na stránkách se jen odkáže */
  const vlozene = new Map<string, Awaited<ReturnType<typeof doc.embedPng>>>();
  for (const one of png) {
    let img = vlozene.get(one);
    if (!img) { img = await doc.embedPng(Buffer.from(one.split(',')[1] ?? '', 'base64')); vlozene.set(one, img); }
    const page = doc.addPage([mm(sirka), mm(vyska)]);
    page.drawImage(img, { x: 0, y: 0, width: mm(sirka), height: mm(vyska) });
  }
  return Buffer.from(await doc.save());
}

/**
 * Štítky produktů na termotiskárnu — v jejich vlastním rozměru, ne v tom,
 * na který je nastavená tiskárna pro dopravce (role se mění podle toho,
 * co se tiskne). Bez nastavené tiskárny se uloží PDF do Stažených.
 */
export async function tiskniTermo(png: string[], rozmer: { sirka: number; vyska: number }, popis: string): Promise<TiskVysledek> {
  const n = { ...nastaveni(), sirka: rozmer.sirka, vyska: rozmer.vyska };
  const pdf = await pdfZeStitku(png, rozmer.sirka, rozmer.vyska);
  const id = Date.now().toString(36);
  const soubor = path.join(archivDir(), `${new Date().toISOString().slice(0, 10)}-${id}.pdf`);
  fs.writeFileSync(soubor, pdf);
  const uloha: TiskUloha = { id, kdy: new Date().toISOString(), popis, kody: [], soubor, stitku: png.length, rezim: n.rezim, chyba: '' };
  if (!tiskneRovnou()) {
    const cil = path.join(app.getPath('downloads'), `stitky-${id}.pdf`);
    fs.writeFileSync(cil, pdf);
    uloha.rezim = 'pdf';
    zapisHistorii(uloha);
    return { vytisknuto: 0, soubor: cil, rezim: 'pdf', poznamka: 'Termotiskárna není nastavená — štítky jsou ve Stažených.' };
  }
  try {
    if (n.rezim === 'system') await systemem(png, n);
    else {
      const { w, h } = rozmerVBodech(n);
      const stitky = await zavolej<{ png: string; bajty: string; w: number; h: number }[]>('rastr', pdf.toString('base64'), { w, h, dpi: n.dpi, rozlozeni: '1' });
      const data = stitky.map(st => Buffer.from(tsplStitek(zBase64(st.bajty), st.w, st.h, n)).toString('base64'));
      if (n.rezim === 'bluetooth') await zavolej('bleTiskni', data);
      else await zavolej('serialTiskni', data, n.baud);
    }
    zapisHistorii(uloha);
    oznam('tisk:hotovo', uloha);
    return { vytisknuto: png.length, soubor, rezim: n.rezim, poznamka: '' };
  } catch (e: any) {
    uloha.chyba = String(e?.message ?? e).replace(/^Error invoking remote method[^:]*:\s*/, '');
    zapisHistorii(uloha);
    throw new Error(`Tisk štítků: ${uloha.chyba}`);
  }
}

/** Hotový arch A4 na tiskárnu A4 (1 : 1); false = tiskárna A4 není vybraná */
export async function tiskniArchA4(pdf: Buffer, popis: string, stitku: number): Promise<boolean> {
  const n = nastaveni();
  if (!n.a4Tiskarna) return false;
  const id = Date.now().toString(36);
  const soubor = path.join(archivDir(), `${new Date().toISOString().slice(0, 10)}-${id}-a4.pdf`);
  fs.writeFileSync(soubor, pdf);
  await naA4(pdf, n);
  const uloha: TiskUloha = { id, kdy: new Date().toISOString(), popis, kody: [], soubor, stitku, rezim: 'a4', chyba: '' };
  zapisHistorii(uloha);
  oznam('tisk:hotovo', uloha);
  return true;
}

/** Znovu vytisknout štítky z historie (stejně jako napoprvé — termotiskárna, nebo arch) */
export async function znovu(id: string, start?: number): Promise<TiskVysledek> {
  const u = historie().find(x => x.id === id);
  if (!u || !fs.existsSync(u.soubor)) throw new Error('Tyhle štítky už v archivu nejsou.');
  return vytiskni(fs.readFileSync(u.soubor), `${u.popis.replace(/ \(znovu\)$/, '')} (znovu)`, u.kody, { dopravce: u.dopravce, start, ihned: true });
}

export function ukazVArchivu(id: string): void {
  const u = historie().find(x => x.id === id);
  if (u && telefon) { void telefon.sdilej(fs.readFileSync(u.soubor), 'stitky').catch(() => {}); return; }
  if (u) shell.showItemInFolder(u.soubor);
}

/**
 * Zkušební štítek: rámeček, mřížka a pruhy po celé ploše — pozná se na
 * něm, jestli sedí rozměr, otočení i sytost.
 */
export async function zkusebniPdf(n = nastaveni()): Promise<Buffer> {
  const mm = (x: number) => (x / 25.4) * 72;
  const doc = await PDFDocument.create();
  const page = doc.addPage([mm(n.sirka), mm(n.vyska)]);
  const font = await doc.embedFont(StandardFonts.HelveticaBold);
  const W = mm(n.sirka); const H = mm(n.vyska);
  page.drawRectangle({ x: mm(2), y: mm(2), width: W - mm(4), height: H - mm(4), borderWidth: 2, borderColor: rgb(0, 0, 0) });
  page.drawText('QUENTINO', { x: mm(8), y: H - mm(20), size: 26, font });
  page.drawText(`Zkusebni stitek ${n.sirka}x${n.vyska} mm, ${n.dpi} dpi`, { x: mm(8), y: H - mm(28), size: 10, font });
  page.drawText(new Date().toLocaleString('cs-CZ').replace(/[^\x20-\x7e]/g, ' '), { x: mm(8), y: H - mm(34), size: 9, font });
  /* Pruhy jako čárový kód — na nich se pozná sytost a ostrost */
  let x = mm(8);
  for (let i = 0; x < W - mm(10); i++) {
    const s = [1, 2, 3, 1, 2, 1, 4][i % 7] * 0.9;
    if (i % 2 === 0) page.drawRectangle({ x, y: mm(60), width: s, height: mm(25), color: rgb(0, 0, 0) });
    x += s;
  }
  for (let k = 0; k <= 4; k++) page.drawText(`${k * 25} mm`, { x: mm(8), y: mm(10 + k * 9), size: 8, font });
  page.drawText('^ nahoru', { x: W - mm(30), y: H - mm(20), size: 10, font });
  return Buffer.from(await doc.save());
}

export async function zkusebni(): Promise<TiskVysledek> {
  return vytiskni(await zkusebniPdf(), 'Zkušební štítek');
}
