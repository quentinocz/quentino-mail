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
  JE_STITKOVA, JE_TISKARNA, TiskNastaveni, normalizujTisk, rozmerVBodech, tsplStitek, zBase64
} from '../shared/tisk';
import type { TiskTiskarna, TiskVysledek, TiskUloha } from '../shared/types';

const KLIC = 'tiskStitku';

export function nastaveni(): TiskNastaveni {
  let v: any = {};
  try { v = JSON.parse(getSetting(KLIC, '') || '{}'); } catch { v = {}; }
  return normalizujTisk(v);
}

export function ulozNastaveni(patch: Partial<TiskNastaveni>): TiskNastaveni {
  const n = normalizujTisk({ ...nastaveni(), ...(patch ?? {}) });
  setSetting(KLIC, JSON.stringify(n));
  return n;
}

/** Tiskne se rovnou (ne do souboru)? */
export function tiskneRovnou(): boolean {
  const n = nastaveni();
  return n.rezim === 'system' ? !!n.tiskarna
    : n.rezim === 'bluetooth' ? !!n.bleId
      : n.rezim === 'serial' ? !!n.portNazev
        : false;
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
  if (process.platform === 'win32') return [];
  try {
    return fs.readdirSync('/dev').filter(f => f.startsWith('cu.') && !/debug-console|wlan/i.test(f)).map(f => `/dev/${f}`);
  } catch { return []; }
}

/* ---------- Bluetooth: hledání ---------- */

/** Spustí hledání; zařízení přicházejí událostí `tisk:bleZarizeni` */
export async function bleHledej(): Promise<{ id: string; nazev: string; sluzba: string } | null> {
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
  bleRezim.vyber?.(id);
}

/* ---------- archiv ---------- */

function archivDir(): string {
  const dir = path.join(app.getPath('userData'), 'stitky');
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}

function historie(): TiskUloha[] {
  try { return JSON.parse(getSetting('tiskHistorie', '[]') || '[]'); } catch { return []; }
}

export function posledni(): TiskUloha[] {
  return historie().filter(u => fs.existsSync(u.soubor)).slice(0, 30);
}

function zapisHistorii(u: TiskUloha) {
  const h = [u, ...historie().filter(x => x.id !== u.id)].slice(0, 60);
  setSetting('tiskHistorie', JSON.stringify(h));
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

/**
 * Vytiskne PDF se štítky. `popis` je do historie („Zásilkovna 3×").
 *
 * V režimu „jen PDF" se soubor uloží do Stažených a vrátí se jeho cesta;
 * jinak se tiskne a nic se neotevírá.
 */
export async function vytiskni(pdf: Buffer, popis: string, kody: string[] = []): Promise<TiskVysledek> {
  const n = nastaveni();
  const id = `${Date.now().toString(36)}`;
  const soubor = path.join(archivDir(), `${new Date().toISOString().slice(0, 10)}-${id}.pdf`);
  fs.writeFileSync(soubor, pdf);
  const uloha: TiskUloha = { id, kdy: new Date().toISOString(), popis, kody, soubor, stitku: 0, rezim: n.rezim, chyba: '' };
  try {
    if (!tiskneRovnou()) {
      const cil = path.join(app.getPath('downloads'), `stitky-${popis.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'dopravce'}-${id}.pdf`);
      fs.copyFileSync(soubor, cil);
      uloha.stitku = 0;
      zapisHistorii(uloha);
      return { vytisknuto: 0, soubor: cil, rezim: 'pdf', poznamka: 'Štítky jsou ve Stažených — tiskárna štítků není nastavená.' };
    }
    const { w, h } = rozmerVBodech(n);
    const stitky = await zavolej<{ png: string; bajty: string; w: number; h: number }[]>('rastr', pdf.toString('base64'), { w, h, dpi: n.dpi });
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
    return { vytisknuto: stitky.length, soubor, rezim: n.rezim, poznamka: '' };
  } catch (e: any) {
    uloha.chyba = String(e?.message ?? e).replace(/^Error invoking remote method[^:]*:\s*/, '');
    zapisHistorii(uloha);
    oznam('tisk:hotovo', uloha);
    throw new Error(`Tisk štítků: ${uloha.chyba}`);
  }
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

/** Znovu vytisknout štítky z historie */
export async function znovu(id: string): Promise<TiskVysledek> {
  const u = historie().find(x => x.id === id);
  if (!u || !fs.existsSync(u.soubor)) throw new Error('Tyhle štítky už v archivu nejsou.');
  return vytiskni(fs.readFileSync(u.soubor), `${u.popis} (znovu)`, u.kody);
}

export function ukazVArchivu(id: string): void {
  const u = historie().find(x => x.id === id);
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
