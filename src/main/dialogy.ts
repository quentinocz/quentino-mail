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
import { execFile, type ChildProcess } from 'child_process';
import fs from 'fs';
import path from 'path';
import { getSetting, setSetting } from './db';
import { callerWindow } from './caller';
import type { VyberNastaveni } from '../shared/types';

export const PICK_DIR_KEY = 'mediaPickDir';

/** Je složka bezpečná jako začátek výběru? (ne sdílená složka, ne iCloud, existuje) */
export function bezpecna(dir: string): boolean {
  if (!dir) return false;
  const sync = (getSetting('syncFolder', '') ?? '').trim().replace(/\/+$/, '');
  if (sync && (dir === sync || dir.startsWith(sync + path.sep))) return false;
  if (/Mobile Documents/.test(dir)) return false;
  try { return fs.statSync(dir).isDirectory(); } catch { return false; }
}

/* ---------- kde výběr začne: pevně, ne „kde se vybíralo naposledy" ---------- */

/**
 * Patrik (26. 12.): „když jsem překlikl ve Finderu například do složky
 * Stahování, tak to v aplikaci už funguje… nestačilo by nastavit globálně,
 * aby aplikace otevírala picker třeba na plochu?"
 *
 * Přesně tak: výběr se zasekával podle toho, **kde začínal**. Aplikace si
 * dřív pamatovala složku posledního výběru — a jakmile se jednou vybíralo
 * z pomalé složky (iCloud, sdílený disk), každý další výběr začínal tam
 * a zasekl se. „Po opravě to chvíli fungovalo" = dokud se nevybralo
 * odněkud odtamtud. Teď výběr začíná **vždycky ve stejné složce** (výchozí
 * Plocha, jde změnit v Nastavení → Sync → Výběr souborů) a nic se
 * nepamatuje.
 */
export const ZACATEK_KEY = 'vyberZacatek';
export const ZACATEK_CESTA_KEY = 'vyberZacatekCesta';
export const REZIM_KEY = 'vyberRezim';
export type VyberZacatek = 'plocha' | 'stazene' | 'obrazky' | 'dokumenty' | 'domov' | 'vlastni';
export type { VyberNastaveni } from '../shared/types';
const CESTA_SYSTEMU: Record<Exclude<VyberZacatek, 'vlastni'>, 'desktop' | 'downloads' | 'pictures' | 'documents' | 'home'> = {
  plocha: 'desktop', stazene: 'downloads', obrazky: 'pictures', dokumenty: 'documents', domov: 'home'
};

export function vyberNastaveni(): VyberNastaveni {
  const z = (getSetting(ZACATEK_KEY, 'plocha') ?? 'plocha') as VyberZacatek;
  const zacatek: VyberZacatek = ['plocha', 'stazene', 'obrazky', 'dokumenty', 'domov', 'vlastni'].includes(z) ? z : 'plocha';
  let denik = '';
  try { denik = path.join(app.getPath('logs'), 'vyber-souboru.log'); } catch { /* bez cesty */ }
  return {
    zacatek,
    cesta: (getSetting(ZACATEK_CESTA_KEY, '') ?? '').trim(),
    rezim: getSetting(REZIM_KEY, 'samostatne') === 'panel' ? 'panel' : 'samostatne',
    slozka: startDir(),
    denik
  };
}

export function ulozVyberNastaveni(patch: Partial<VyberNastaveni>): VyberNastaveni {
  if (patch.zacatek) setSetting(ZACATEK_KEY, patch.zacatek);
  if (patch.cesta !== undefined) setSetting(ZACATEK_CESTA_KEY, String(patch.cesta).trim());
  if (patch.rezim) setSetting(REZIM_KEY, patch.rezim === 'panel' ? 'panel' : 'samostatne');
  nastavSystemovyZacatek();
  return vyberNastaveni();
}

const jeSlozka = (dir: string) => { try { return !!dir && fs.statSync(dir).isDirectory(); } catch { return false; } };

/** Kde výběr souboru začne — vždycky stejně, podle nastavení */
export function startDir(): string {
  const z = (getSetting(ZACATEK_KEY, 'plocha') ?? 'plocha') as VyberZacatek;
  if (z === 'vlastni') {
    const vlastni = (getSetting(ZACATEK_CESTA_KEY, '') ?? '').trim();
    if (jeSlozka(vlastni)) return vlastni;
  }
  const poradi = [CESTA_SYSTEMU[z as Exclude<VyberZacatek, 'vlastni'>] ?? 'desktop', 'desktop', 'downloads', 'home'] as const;
  for (const name of poradi) {
    try {
      const dir = app.getPath(name);
      if (jeSlozka(dir)) return dir;
    } catch { /* další */ }
  }
  return app.getPath('home');
}

/**
 * Dřív: zapamatovat složku posledního výběru. Teď záměrně nic — právě
 * pamatování vracelo výběr do pomalé složky (viz výše). Funkce zůstává,
 * ať volání po aplikaci nemusí zmizet najednou.
 */
export function zapamatuj(_soubor?: string, _jeSlozka = false): void { /* nic */ }

/** I systémová paměť panelu („kde se vybíralo naposledy") ukazuje na začátek z nastavení */
function nastavSystemovyZacatek(): void {
  if (process.platform !== 'darwin') return;
  try { systemPreferences.setUserDefault('NSNavLastRootDirectory', 'string', startDir()); } catch { /* nepodstatné */ }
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

/* ---------- deník výběrů (pro hledání chyb) ---------- */

/**
 * Každý výběr souboru se zapíše do `~/Library/Logs/Quentino App/vyber-souboru.log`:
 * kudy šel (samostatný proces / Electron), jak dlouho trval a jak skončil.
 * Když se výběr zase zasekne, je černé na bílém, kde.
 */
export function zapisDenik(radek: string): void {
  try {
    const dir = app.getPath('logs');
    const soubor = path.join(dir, 'vyber-souboru.log');
    fs.mkdir(dir, { recursive: true }, () => {
      fs.stat(soubor, (_e, st) => {
        const pis = () => fs.appendFile(soubor, `${new Date().toISOString()} ${radek}\n`, () => {});
        /* Nejvýš ~300 kB: starší polovina se zahodí */
        if (st && st.size > 300_000) {
          fs.readFile(soubor, 'utf8', (_e2, text) => {
            fs.writeFile(soubor, String(text ?? '').slice(-150_000), pis);
          });
        } else pis();
      });
    });
  } catch { /* deník je jen pomůcka */ }
}

/* ---------- výběr v samostatném procesu (macOS) ---------- */

/**
 * Patrik (26. 12.): „vždy se to po kliknutí na chvíli zasekne, pak vyskočí
 * stejná chyba… po poslední opravě to chvíli fungovalo, ale zase se to
 * chová stejně".
 *
 * Vyzkoušeno přímo na jeho Macu: po kliknutí na „Vybrat soubory" si okno
 * výběru vezme klávesnici, ale **na obrazovce se neukáže** — a za chvíli
 * Electron zahlásí „reply was never sent". Systémový panel (NSOpenPanel)
 * běží v samostatné službě macOS a s procesem aplikace se po čase
 * přestane domlouvat; spolehnout se na něj nejde, ať je přivěšený k oknu,
 * nebo samostatný.
 *
 * Proto se na Macu výběr otevírá **v samostatném malém procesu**
 * (`osascript`, standardní „choose file" macOS): je to tentýž Finder výběr,
 * jen ho vlastní nový proces, který se po výběru ukončí. Nic se v něm
 * nehromadí, hlavní vlákno aplikace na něj nečeká a odpověď se ztratit
 * nemůže — výsledek přijde na standardní výstup, zrušení jako chyba -128.
 * Když by `osascript` nešel spustit, jede se postaru přes Electron.
 */
export interface OsaVolby {
  druh: 'soubor' | 'slozka' | 'ulozit';
  vice?: boolean;
  /** Přípony bez tečky; prázdné = cokoli */
  pripony?: string[];
  vyzva?: string;
  /** Kde výběr začne (složka) */
  slozka?: string;
  /** Ukládání: navržené jméno */
  jmeno?: string;
}
export interface OsaVysledek { zruseno: boolean; cesty: string[] }

export const OSA_SKRIPT = `function run(argv) {
  var o = JSON.parse(argv[0]);
  var app = Application.currentApplication();
  app.includeStandardAdditions = true;
  app.activate();
  var v = {};
  if (o.vyzva) v.withPrompt = o.vyzva;
  if (o.slozka) v.defaultLocation = Path(o.slozka);
  var r;
  try {
    if (o.druh === 'slozka') {
      if (o.vice) v.multipleSelectionsAllowed = true;
      r = app.chooseFolder(v);
    } else if (o.druh === 'ulozit') {
      if (o.jmeno) v.defaultName = o.jmeno;
      r = app.chooseFileName(v);
    } else {
      if (o.vice) v.multipleSelectionsAllowed = true;
      if (o.pripony && o.pripony.length) v.ofType = o.pripony;
      r = app.chooseFile(v);
    }
  } catch (e) {
    if (e.errorNumber === -128 || /-128/.test(String(e))) return JSON.stringify({ zruseno: true, cesty: [] });
    throw e;
  }
  var pole = Array.isArray(r) ? r : [r];
  return JSON.stringify({ zruseno: false, cesty: pole.map(function (p) { return p.toString(); }) });
}`;

type Spoustec = (argv: string[], hotovo: (chyba: Error | null, vystup: string, chybovy: string) => void) => ChildProcess | null;
let spoustec: Spoustec = (argv, hotovo) =>
  execFile('/usr/bin/osascript', ['-l', 'JavaScript', '-e', OSA_SKRIPT, ...argv], { maxBuffer: 8 * 1024 * 1024 },
    (chyba, vystup, chybovy) => hotovo(chyba, String(vystup ?? ''), String(chybovy ?? '')));

/** Právě otevřený výběr — nové kliknutí ho zavře, ať nikdy nevisí dva */
let bezici: ChildProcess | null = null;
/** Když `osascript` jednou nejde spustit vůbec, dál se jede přes Electron */
let osaNejde = false;

export function osaVyber(o: OsaVolby): Promise<OsaVysledek> {
  return new Promise((resolve, reject) => {
    if (bezici) { try { bezici.kill(); } catch { /* už skončil */ } bezici = null; }
    const start = Date.now();
    let proc: ChildProcess | null = null;
    proc = spoustec([JSON.stringify(o)], (chyba, vystup, chybovy) => {
      if (bezici === proc) bezici = null;
      const trvalo = `${Math.round((Date.now() - start) / 100) / 10} s`;
      const text = `${chybovy} ${chyba?.message ?? ''}`;
      if (chyba && /-128|User cancel|zrušil/i.test(text)) { zapisDenik(`osa ${o.druh}: zrušeno (${trvalo})`); return resolve({ zruseno: true, cesty: [] }); }
      /* Ukončený novým kliknutím (SIGTERM) = tenhle výběr se zrušil */
      if (chyba && ((chyba as any).signal || (chyba as any).killed)) { zapisDenik(`osa ${o.druh}: nahrazen novým výběrem`); return resolve({ zruseno: true, cesty: [] }); }
      if (chyba) {
        zapisDenik(`osa ${o.druh}: CHYBA po ${trvalo}: ${text.trim().slice(0, 300)}`);
        if ((chyba as any).code === 'ENOENT') osaNejde = true;
        return reject(new Error(text.trim() || 'Výběr souboru se nepodařilo otevřít.'));
      }
      try {
        const posledni = vystup.trim().split('\n').filter(Boolean).pop() ?? '';
        const r = JSON.parse(posledni) as OsaVysledek;
        const cesty = (r.cesty ?? []).map(c => String(c)).filter(Boolean);
        zapisDenik(`osa ${o.druh}: ${r.zruseno ? 'zrušeno' : `${cesty.length} vybráno`} (${trvalo})`);
        resolve({ zruseno: !!r.zruseno || cesty.length === 0, cesty });
      } catch {
        zapisDenik(`osa ${o.druh}: nečitelná odpověď: ${vystup.slice(0, 200)}`);
        reject(new Error('Výběr souboru vrátil nečitelnou odpověď.'));
      }
    });
    bezici = proc;
  });
}

/** Přípony z filtrů Electronu; „*" nebo nic = bez omezení */
export function priponyZFiltru(filters: Electron.FileFilter[] | undefined): string[] {
  const vse = (filters ?? []).flatMap(f => f.extensions ?? []).map(p => String(p).replace(/^\./, '').toLowerCase()).filter(Boolean);
  if (!vse.length || vse.includes('*')) return [];
  return [...new Set(vse)];
}

/**
 * „of type" v AppleScriptu bere přípony i typy (UTI). Posílají se obojí:
 * kdyby macOS některou příponu nepoznal, typ ji pokryje — a naopak.
 */
const UTI: Record<string, string> = {
  jpg: 'public.jpeg', jpeg: 'public.jpeg', png: 'public.png', gif: 'com.compuserve.gif', webp: 'org.webmproject.webp',
  heic: 'public.heic', heif: 'public.heif', tif: 'public.tiff', tiff: 'public.tiff', bmp: 'com.microsoft.bmp',
  svg: 'public.svg-image', avif: 'public.avif', psd: 'com.adobe.photoshop-image', mp4: 'public.mpeg-4',
  mov: 'com.apple.quicktime-movie', m4v: 'com.apple.m4v-video', webm: 'org.webmproject.webm', avi: 'public.avi',
  mkv: 'org.matroska.mkv', mpg: 'public.mpeg', mpeg: 'public.mpeg', json: 'public.json', pdf: 'com.adobe.pdf',
  zip: 'public.zip-archive', xml: 'public.xml', csv: 'public.comma-separated-values-text', txt: 'public.plain-text',
  md: 'net.daringfireball.markdown', html: 'public.html', cr2: 'public.camera-raw-image', cr3: 'public.camera-raw-image',
  nef: 'public.camera-raw-image', arw: 'public.camera-raw-image', dng: 'com.adobe.raw-image'
};
export function typyProOsa(pripony: string[]): string[] {
  if (!pripony.length) return [];
  return [...new Set([...pripony, ...pripony.map(p => UTI[p]).filter(Boolean)])];
}

/** Složka, ve které výběr začne: z výchozí cesty (složka, nebo soubor v ní) */
function slozkaZ(cesta: string): string {
  try { if (fs.statSync(cesta).isDirectory()) return cesta; } catch { /* neexistuje */ }
  const dir = path.dirname(cesta);
  return bezpecna(dir) ? dir : startDir();
}

/** Po výběru vrátit aplikaci dopředu (výběr patřil jinému procesu) */
function vratFokus(okno: Okno): void {
  try {
    if (process.platform === 'darwin') app.focus({ steal: true });
    const w = okno && !okno.isDestroyed() ? okno : BrowserWindow.getFocusedWindow() ?? BrowserWindow.getAllWindows().find(x => x.isVisible());
    w?.focus();
  } catch { /* nepodstatné */ }
}

/** Jede se přes samostatný proces? (Mac, nevypnuto v nastavení, `osascript` je k dispozici) */
const pouzijOsa = () => process.platform === 'darwin' && !osaNejde && getSetting(REZIM_KEY, 'samostatne') !== 'panel';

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
    const vlastnosti: string[] = v.properties ?? [];
    if (pouzijOsa()) {
      try {
        const slozky = vlastnosti.includes('openDirectory') && !vlastnosti.includes('openFile');
        const r = await osaVyber({
          druh: slozky ? 'slozka' : 'soubor',
          vice: vlastnosti.includes('multiSelections'),
          pripony: slozky ? [] : typyProOsa(priponyZFiltru(v.filters)),
          vyzva: v.message || v.title || '',
          slozka: slozkaZ(v.defaultPath)
        });
        vratFokus(okno);
        if (!r.zruseno) zapamatuj(r.cesty[0], slozky);
        return { canceled: r.zruseno, filePaths: r.cesty };
      } catch { /* zkusí se Electron */ }
    }
    zapisDenik(`electron open: ${JSON.stringify({ vlastnosti, filtry: priponyZFiltru(v.filters).length, slozka: v.defaultPath })}`);
    nastavSystemovyZacatek();
    const w = kOknu(okno);
    const res = w ? await puvodniOpen(w, v) : await puvodniOpen(v);
    if (!res.canceled) zapamatuj(res.filePaths?.[0], (v.properties ?? []).includes('openDirectory'));
    return res;
  };
  (dialog as any).showSaveDialog = async (a: any, b?: any) => {
    const [okno, volby] = rozloz(a, b);
    const v = { ...volby, defaultPath: vychozi(volby.defaultPath) };
    if (pouzijOsa()) {
      try {
        const jeSlozka = (() => { try { return fs.statSync(v.defaultPath).isDirectory(); } catch { return false; } })();
        const r = await osaVyber({
          druh: 'ulozit',
          vyzva: v.message || v.title || 'Uložit jako',
          slozka: jeSlozka ? v.defaultPath : slozkaZ(v.defaultPath),
          jmeno: jeSlozka ? '' : path.basename(v.defaultPath)
        });
        vratFokus(okno);
        if (r.zruseno) return { canceled: true, filePath: '' };
        let cil = r.cesty[0];
        /* Bez přípony doplnit tu z filtru (PDF, JSON…) */
        const pripony = priponyZFiltru(v.filters);
        if (pripony.length && !path.extname(cil)) cil = `${cil}.${pripony[0]}`;
        zapamatuj(cil);
        return { canceled: false, filePath: cil };
      } catch { /* zkusí se Electron */ }
    }
    zapisDenik('electron save');
    const w = kOknu(okno);
    const res = w ? await puvodniSave(w, v) : await puvodniSave(v);
    if (!res.canceled) zapamatuj(res.filePath);
    return res;
  };

  /*
   * Pro jistotu i systémová paměť „kde se vybíralo naposledy" (NSOpenPanel)
   * — tu používá i výběr spuštěný jinudy než přes dialogy výše.
   */
  nastavSystemovyZacatek();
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
  const out: VybranySoubor[] = [];
  for (const p of res.filePaths) {
    const ext = path.extname(p).slice(1).toLowerCase();
    out.push({ name: path.basename(p), path: p, type: MIME[ext] ?? '', data: new Uint8Array(await nactiVybrany(p)) });
  }
  return out;
}

/**
 * Obsah vybraného souboru — **bez blokování** aplikace.
 *
 * Synchronní čtení (`readFileSync`) zastaví celou aplikaci, dokud soubor
 * nedočte; u fotky, která je jen v iCloudu (Plocha a Dokumenty v iCloudu,
 * „Optimalizovat úložiště"), to znamená čekat na stažení — kolečko
 * a zamrzlé okno. Tady se čte na pozadí; soubor jen v iCloudu se nejdřív
 * řekne stáhnout (`brctl download`) a když se stáhnout nedá, přijde
 * srozumitelná věta místo „EDEADLK".
 */
export async function nactiVybrany(p: string): Promise<Buffer> {
  const jmeno = path.basename(p);
  let st: fs.Stats;
  try { st = await fs.promises.stat(p); } catch { throw new Error(`Soubor „${jmeno}" se nepodařilo najít.`); }
  if (st.size > 1_500_000_000) throw new Error(`Soubor „${jmeno}" je moc velký (${(st.size / 1e9).toFixed(1)} GB).`);
  /* Velikost bez obsazených bloků = soubor je jen v iCloudu */
  if (process.platform === 'darwin' && st.size > 0 && st.blocks === 0) {
    zapisDenik(`čtení: „${jmeno}" je jen v iCloudu — stahuji`);
    await new Promise<void>(hotovo => {
      execFile('/usr/bin/brctl', ['download', p], { timeout: 15_000 }, () => hotovo());
    });
  }
  try {
    return await fs.promises.readFile(p);
  } catch (e: any) {
    const kod = String(e?.code ?? '');
    zapisDenik(`čtení: „${jmeno}" — ${kod || e?.message}`);
    if (/EDEADLK|ETIMEDOUT|EAGAIN|ENOTSUP/.test(kod)) {
      throw new Error(`Soubor „${jmeno}" je jen v iCloudu a nepodařilo se ho stáhnout. Ve Finderu na něm dej „Stáhnout nyní" a vyber ho znovu.`);
    }
    if (/EPERM|EACCES/.test(kod)) {
      throw new Error(`Aplikace nemá přístup k souboru „${jmeno}". Povol ho v Nastavení systému → Soukromí a zabezpečení → Soubory a složky (Quentino App).`);
    }
    throw new Error(`Soubor „${jmeno}" se nepodařilo přečíst (${kod || e?.message}).`);
  }
}

/** Nastavení → Výběr souborů → Vyzkoušet: otevře výběr a řekne, jak to dopadlo */
export async function zkusVyber(): Promise<{ vysledek: string; sekund: number; zpusob: string }> {
  const start = Date.now();
  const zpusob = pouzijOsa() ? 'samostatný proces' : 'panel aplikace';
  const res = await dialog.showOpenDialog(callerWindow() as any, { properties: ['openFile'] });
  const sekund = Math.round((Date.now() - start) / 100) / 10;
  return { vysledek: res.canceled ? 'zrušeno' : path.basename(res.filePaths[0] ?? ''), sekund, zpusob };
}

/** Nastavení → vlastní složka, kde výběr začne */
export async function vyberZacatek(): Promise<VyberNastaveni> {
  const res = await dialog.showOpenDialog(callerWindow() as any, { properties: ['openDirectory'] });
  if (res.canceled || !res.filePaths[0]) return vyberNastaveni();
  return ulozVyberNastaveni({ zacatek: 'vlastni', cesta: res.filePaths[0] });
}

/**
 * Hlídač zaseknutí: když hlavní vlákno aplikace stojí déle než 1,5 s
 * (kolečko na Macu), zapíše se to do deníku i s časem. Podle toho se
 * dá dohledat, co aplikaci brzdí — bez toho je „chvíli se zasekne"
 * neuchopitelné.
 */
let hlidac: ReturnType<typeof setInterval> | null = null;
export function hlidejZaseknuti(): void {
  if (hlidac) return;
  let posledni = Date.now();
  hlidac = setInterval(() => {
    const ted = Date.now();
    const stalo = ted - posledni - 1000;
    posledni = ted;
    if (stalo > 1500) zapisDenik(`ZASEKNUTÍ: hlavní vlákno stálo ${(stalo / 1000).toFixed(1)} s`);
  }, 1000);
  hlidac.unref?.();
}

export const __test = {
  setSpoustec: (fn: Spoustec | null) => {
    spoustec = fn ?? ((argv, hotovo) => execFile('/usr/bin/osascript', ['-l', 'JavaScript', '-e', OSA_SKRIPT, ...argv],
      { maxBuffer: 8 * 1024 * 1024 }, (chyba, vystup, chybovy) => hotovo(chyba, String(vystup ?? ''), String(chybovy ?? ''))));
    osaNejde = false;
  }
};
