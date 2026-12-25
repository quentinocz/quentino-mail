/**
 * Výběr a ukládání souborů — jedna pojistka pro celou aplikaci.
 *
 * Patrik (23. a 25. 12.): „při kliknutí na Nahrát z počítače se neotevře
 * okno, beachball a pak nic" — nejdřív u článků, pak u bannerů. Dvě příčiny:
 *
 *  1. **Kde výběr začne.** Bez výchozí složky začne macOS tam, kde se
 *     v aplikaci vybíralo naposledy — a to bývá synchronizační složka
 *     v iCloudu (archiv pošty s tisíci složek). Výběr ji načítá, až to vzdá.
 *  2. **Dialog jako „list" přivěšený k oknu** svůj příslib na macOS občas
 *     zahodí („reply was never sent") a aplikace se nedozví nic.
 *
 * Oprava u článků byla jen u jednoho tlačítka. Tady se proto obalí samotné
 * `dialog.showOpenDialog` a `showSaveDialog`: každý výběr v aplikaci (i ty,
 * které přibudou) začne v bezpečné složce a na Macu se otevře samostatně.
 * Výběr přes `<input type="file">` v okně tudy nevede — okno proto vybírá
 * přes `soubory:vyber` (viz `vyberSoubory`).
 */
import { app, dialog, BrowserWindow, systemPreferences } from 'electron';
import fs from 'fs';
import path from 'path';
import { getSetting, setSetting } from './db';
import { callerWindow } from './caller';

export const PICK_DIR_KEY = 'mediaPickDir';

/** Je složka bezpečná jako začátek výběru? (ne sdílená složka, ne iCloud, existuje) */
export function bezpecna(dir: string): boolean {
  if (!dir) return false;
  const sync = (getSetting('syncFolder', '') ?? '').trim().replace(/\/+$/, '');
  if (sync && (dir === sync || dir.startsWith(sync + path.sep))) return false;
  if (/Mobile Documents/.test(dir)) return false;
  try { return fs.statSync(dir).isDirectory(); } catch { return false; }
}

/**
 * Kde výběr souboru začne: ve složce, odkud se naposledy vybíralo, jinak
 * ve Stažených — nikdy ne ve sdílené složce.
 */
export function startDir(): string {
  const saved = (getSetting(PICK_DIR_KEY, '') ?? '').trim();
  if (bezpecna(saved)) return saved;
  for (const name of ['downloads', 'desktop', 'home'] as const) {
    try {
      const dir = app.getPath(name);
      if (bezpecna(dir)) return dir;
    } catch { /* další */ }
  }
  return app.getPath('home');
}

/** Zapamatovat, odkud se vybíralo — jen bezpečnou složku */
export function zapamatuj(soubor: string | undefined, jeSlozka = false): void {
  if (!soubor) return;
  const dir = jeSlozka ? soubor : path.dirname(soubor);
  if (bezpecna(dir)) { try { setSetting(PICK_DIR_KEY, dir); } catch { /* jen pohodlí */ } }
}

/**
 * Výchozí cesta pro dialog: chybí → bezpečná složka; holé jméno souboru
 * („zaloha.json") → totéž jméno v bezpečné složce. Celá cesta zůstane.
 */
export function vychozi(defaultPath: string | undefined): string {
  const d = String(defaultPath ?? '').trim();
  if (!d) return startDir();
  if (path.isAbsolute(d) || d.startsWith('~')) return d;
  return path.join(startDir(), d);
}

type Okno = BrowserWindow | undefined | null;
const jeOkno = (x: any): x is BrowserWindow => !!x && typeof x.isDestroyed === 'function';

let pojisteno = false;

/** Obalí dialogy Electronu (jednou při startu). */
export function pojistDialogy(): void {
  if (pojisteno) return;
  pojisteno = true;
  const puvodniOpen = dialog.showOpenDialog.bind(dialog) as (...a: any[]) => Promise<Electron.OpenDialogReturnValue>;
  const puvodniSave = dialog.showSaveDialog.bind(dialog) as (...a: any[]) => Promise<Electron.SaveDialogReturnValue>;

  const rozloz = (a: any, b: any): [Okno, any] => {
    if (jeOkno(a)) return [a, b ?? {}];
    if (b !== undefined) return [null, b ?? {}];   // (null nebo undefined, volby)
    return [null, a ?? {}];
  };
  /* Na Macu samostatně (modálně pro aplikaci), jinde přivěšený k oknu */
  const kOknu = (okno: Okno) => (process.platform === 'darwin' ? null : (okno && !okno.isDestroyed() ? okno : null));

  (dialog as any).showOpenDialog = async (a: any, b?: any) => {
    const [okno, volby] = rozloz(a, b);
    const v = { ...volby, defaultPath: vychozi(volby.defaultPath) };
    const w = kOknu(okno);
    const res = w ? await puvodniOpen(w, v) : await puvodniOpen(v);
    if (!res.canceled) zapamatuj(res.filePaths?.[0], (v.properties ?? []).includes('openDirectory'));
    return res;
  };
  (dialog as any).showSaveDialog = async (a: any, b?: any) => {
    const [okno, volby] = rozloz(a, b);
    const v = { ...volby, defaultPath: vychozi(volby.defaultPath) };
    const w = kOknu(okno);
    const res = w ? await puvodniSave(w, v) : await puvodniSave(v);
    if (!res.canceled) zapamatuj(res.filePath);
    return res;
  };

  /*
   * Pro jistotu i systémová paměť „kde se vybíralo naposledy" (NSOpenPanel)
   * — tu používá i výběr spuštěný jinudy než přes dialogy výše.
   */
  if (process.platform === 'darwin') {
    try { systemPreferences.setUserDefault('NSNavLastRootDirectory', 'string', startDir()); } catch { /* nepodstatné */ }
  }
}

/* ---------- výběr pro okno (místo <input type="file">) ---------- */

const MIME: Record<string, string> = {
  jpg: 'image/jpeg', jpeg: 'image/jpeg', png: 'image/png', webp: 'image/webp', gif: 'image/gif',
  avif: 'image/avif', heic: 'image/heic', heif: 'image/heif', bmp: 'image/bmp', tif: 'image/tiff', tiff: 'image/tiff',
  svg: 'image/svg+xml', mp4: 'video/mp4', mov: 'video/quicktime', m4v: 'video/x-m4v', webm: 'video/webm',
  avi: 'video/x-msvideo', mkv: 'video/x-matroska', mpg: 'video/mpeg', mpeg: 'video/mpeg', wmv: 'video/x-ms-wmv',
  json: 'application/json', pdf: 'application/pdf', txt: 'text/plain', csv: 'text/csv', xml: 'application/xml'
};
const SKUPINY: Record<string, string[]> = {
  image: ['jpg', 'jpeg', 'png', 'webp', 'gif', 'avif', 'heic', 'heif', 'bmp', 'tif', 'tiff', 'svg'],
  video: ['mp4', 'mov', 'm4v', 'webm', 'avi', 'mkv', 'mpg', 'mpeg', 'wmv']
};

/** `accept` z HTML („image/*,.json,video/mp4") → přípony pro systémový výběr */
export function priponyZAccept(accept: string | undefined): string[] {
  const out = new Set<string>();
  for (const raw of String(accept ?? '').split(',').map(s => s.trim().toLowerCase()).filter(Boolean)) {
    if (raw.startsWith('.')) { out.add(raw.slice(1)); continue; }
    const [hlavni, pod] = raw.split('/');
    if (pod === '*' && SKUPINY[hlavni]) { SKUPINY[hlavni].forEach(p => out.add(p)); continue; }
    for (const [ext, mime] of Object.entries(MIME)) if (mime === raw) out.add(ext);
    if (pod === 'svg+xml') out.add('svg');
  }
  return [...out];
}

export interface VybranySoubor { name: string; path: string; type: string; data: Uint8Array }

/** Systémový výběr pro okno: vrátí obsah souborů, okno z nich udělá `File`. */
export async function vyberSoubory(volby: { accept?: string; multiple?: boolean; nazev?: string } = {}): Promise<VybranySoubor[]> {
  const pripony = priponyZAccept(volby.accept);
  const res = await dialog.showOpenDialog(callerWindow() as any, {
    properties: ['openFile', ...(volby.multiple ? ['multiSelections' as const] : [])],
    filters: pripony.length ? [{ name: volby.nazev || 'Soubory', extensions: pripony }] : undefined
  });
  if (res.canceled) return [];
  return res.filePaths.map(p => {
    const ext = path.extname(p).slice(1).toLowerCase();
    return { name: path.basename(p), path: p, type: MIME[ext] ?? '', data: new Uint8Array(fs.readFileSync(p)) };
  });
}
