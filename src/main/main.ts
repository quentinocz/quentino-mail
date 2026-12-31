import { app, BrowserWindow, dialog, shell, powerMonitor, protocol, screen } from 'electron';
import path from 'path';
import fs from 'fs';
import { installSystemCa } from './systemca';
import { registerIpc } from './ipc';
import { startScheduler } from './scheduler';
import { syncAllAccounts } from './imap';
import { getDb, getSetting, setSetting } from './db';
import { backfillContacts } from './contacts';
import { setHtmlRenderer, clearTrackingCache } from './ordertrack';
import { renderPage } from './render';
import { handleCallbackUrl } from './instagram';
import { oznamVsechny, refreshWatchers, restartWatchers } from './idle';
import { restartWatchers as restartMediaWatchers } from './media';
import { refreshTokens as refreshIgTokens } from './instagram/publish';
import { closeCamera } from './shoot';
import { closeSecondQuietly } from './shootsecond';
import { mainWindowMaker } from './toolwindow';
import { previewScheme, servePreview } from './bannerpreview';
import { kabinaScheme, serveKabina } from './zkusebna/nahled';
import { spustSynchronizaci as spustSyncKabiny } from './zkusebna';
import { mediaScheme, serveMedia } from './mediafile';
import { pojistDialogy, hlidejZaseknuti } from './dialogy';

let mainWindow: BrowserWindow | null = null;

/**
 * Složka s daty přežije přejmenování aplikace — v obou směrech.
 *
 * Electron odvozuje cestu k datům od názvu aplikace, takže po přejmenování by
 * appka naskočila prázdná. Hledá se proto i pod druhým názvem a data se
 * přestěhují tam, kam aktuálně patří.
 *
 * Pozn.: název aplikace je zároveň klíč k systémové klíčence — hesla a API
 * klíče zašifrované pod jedním názvem nejde přečíst pod jiným. Proto je
 * vnitřní název (`productName`) schválně pořád „Quentino Mail", i když se
 * aplikace navenek jmenuje Quentino App. Skutečné přejmenování se dělá přes
 * zálohu: Nastavení → Záloha, přejmenovat, Obnovit.
 */
const DATA_FOLDERS = ['Quentino Mail', 'Quentino App'];

function keepUserData() {
  try {
    const current = app.getPath('userData');
    const parent = path.dirname(current);
    const other = DATA_FOLDERS
      .map(name => path.join(parent, name))
      .find(dir => dir !== current && fs.existsSync(dir));
    if (!other) return;

    if (fs.existsSync(current)) {
      // Prázdnou složku zakládá systém sám; ta přesunu nebrání
      if (fs.readdirSync(current).length > 0) return;
      try { fs.rmdirSync(current); } catch { return; }
    }

    try {
      fs.renameSync(other, current);
    } catch {
      app.setPath('userData', other); // přesun nešel — použijeme složku tam, kde je
    }
  } catch { /* nová instalace nemá co přesouvat */ }
}

keepUserData();

/**
 * Návrat z přihlášení k Instagramu. Prohlížeč otevře odkaz
 * `quentino-mail://ig-oauth?...`; podle systému přijde buď jako událost
 * `open-url` (macOS), nebo v parametrech druhého spuštění (Windows).
 */
const IG_PROTOCOL = 'quentino-mail';

function focusMainWindow() {
  if (!mainWindow || mainWindow.isDestroyed()) return;
  if (mainWindow.isMinimized()) mainWindow.restore();
  mainWindow.focus();
}

async function handleDeepLink(url: string) {
  if (!url || !url.startsWith(`${IG_PROTOCOL}://`)) return;
  focusMainWindow();
  try {
    const result = await handleCallbackUrl(url);
    for (const w of BrowserWindow.getAllWindows()) w.webContents.send('ig:connected', result);
  } catch (e: any) {
    for (const w of BrowserWindow.getAllWindows()) {
      w.webContents.send('ig:connected', { error: e?.message ?? String(e) });
    }
  }
}

function deepLinkFromArgv(argv: string[]): string | null {
  return argv.find(a => a.startsWith(`${IG_PROTOCOL}://`)) ?? null;
}

/** Po jak dlouhé pauze se považují stavy objednávek za zastaralé */
const FRESHEN_AFTER = 10 * 60_000;
let lastFreshen = Date.now();

function freshenIfStale() {
  if (Date.now() - lastFreshen < FRESHEN_AFTER) return;
  lastFreshen = Date.now();
  clearTrackingCache();
}

/** Chyby sítě, které nesmí shodit aplikaci — typicky useknuté spojení při uspání. */
const NETWORK_ERRORS = /ECONNRESET|EPIPE|ETIMEDOUT|ECONNREFUSED|ENOTFOUND|EHOSTUNREACH|ENETUNREACH|ECONNABORTED|EAI_AGAIN|socket hang up|Socket closed|read ECONNRESET|Connection closed/i;

/**
 * Poslední záchytná síť. Po probuzení počítače servery utnou navázaná spojení
 * a Node vyhodí ECONNRESET mimo jakýkoli await — bez tohohle Electron ukáže
 * dialog „Uncaught Exception" a aplikace spadne. Síťové chyby zahodíme,
 * ostatní si necháme vypsat do konzole, ale aplikaci taky nezabíjíme.
 */
function installCrashGuards() {
  process.on('uncaughtException', err => {
    const msg = `${(err as any)?.code ?? ''} ${err?.message ?? err}`;
    if (NETWORK_ERRORS.test(msg)) return;
    console.error('[uncaughtException]', err);
  });
  process.on('unhandledRejection', reason => {
    const msg = `${(reason as any)?.code ?? ''} ${(reason as any)?.message ?? reason}`;
    if (NETWORK_ERRORS.test(msg)) return;
    console.error('[unhandledRejection]', reason);
  });
}

// Panely nástrojů v chatu a na sociálních sítích potřebují víc místa než pošta;
// pod těmito rozměry by se tlačítka lámala do druhého řádku.
const MIN_WIDTH = 1180;
const MIN_HEIGHT = 760;

interface WindowState {
  x?: number;
  y?: number;
  width: number;
  height: number;
  maximized: boolean;
}

/**
 * Poslední velikost a poloha okna.
 *
 * Uložená pozice se ověřuje proti aktuálním monitorům — po odpojení externího
 * displeje by okno jinak naskočilo mimo obrazovku a vypadalo by, že se aplikace
 * nespustila. Když se uložené umístění nikam nevejde, poloha se zahodí a okno
 * se vycentruje; velikost se zachová.
 */
function loadWindowState(): WindowState {
  // Výchozí okno je co největší, ale vždy s rezervou k okrajům obrazovky
  const area = screen.getPrimaryDisplay().workAreaSize;
  const fallback: WindowState = {
    width: Math.max(MIN_WIDTH, Math.min(1680, area.width - 80)),
    height: Math.max(MIN_HEIGHT, Math.min(1040, area.height - 60)),
    maximized: false
  };
  try {
    const raw = getSetting('windowState');
    if (!raw) return fallback;
    const s = JSON.parse(raw) as WindowState;

    const width = Math.max(MIN_WIDTH, Math.round(s.width) || fallback.width);
    const height = Math.max(MIN_HEIGHT, Math.round(s.height) || fallback.height);
    const out: WindowState = { width, height, maximized: !!s.maximized };

    if (typeof s.x === 'number' && typeof s.y === 'number') {
      // Okno musí aspoň z části zasahovat do některé z připojených obrazovek
      const visible = screen.getAllDisplays().some(d => {
        const a = d.workArea;
        return s.x! < a.x + a.width && s.x! + width > a.x
          && s.y! < a.y + a.height && s.y! + height > a.y;
      });
      if (visible) { out.x = Math.round(s.x); out.y = Math.round(s.y); }
    }
    return out;
  } catch {
    return fallback;
  }
}

function saveWindowState() {
  const win = mainWindow;
  if (!win || win.isDestroyed()) return;
  try {
    // V maximalizovaném či celoobrazovkovém stavu si pamatujeme rozměry, které
    // mělo okno předtím — jinak by se po obnovení nebylo kam vrátit
    const bounds = win.isMaximized() || win.isFullScreen() ? win.getNormalBounds() : win.getBounds();
    setSetting('windowState', JSON.stringify({
      x: bounds.x, y: bounds.y, width: bounds.width, height: bounds.height,
      maximized: win.isMaximized()
    }));
  } catch { /* zapamatování okna není kritické */ }
}

function createWindow(): BrowserWindow {
  const state = loadWindowState();

  mainWindow = new BrowserWindow({
    ...(state.x !== undefined ? { x: state.x, y: state.y } : {}),
    width: state.width,
    height: state.height,
    minWidth: MIN_WIDTH,
    minHeight: MIN_HEIGHT,
    title: 'Quentino App',
    titleBarStyle: process.platform === 'darwin' ? 'hiddenInset' : 'default',
    backgroundColor: '#f6f5f8',
    webPreferences: {
      preload: path.join(__dirname, '../preload/preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      spellcheck: true
    }
  });

  // Externí odkazy vždy do systémového prohlížeče, nikdy do okna aplikace
  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith('http')) shell.openExternal(url);
    return { action: 'deny' };
  });
  mainWindow.webContents.on('will-navigate', (e, url) => {
    if (!url.startsWith('http://localhost:5173') && !url.startsWith('file://')) {
      e.preventDefault();
      if (url.startsWith('http')) shell.openExternal(url);
    }
  });

  if (state.maximized) mainWindow.maximize();

  // Ukládá se se zpožděním — při tažení okna přijdou desítky událostí za vteřinu
  let saveTimer: NodeJS.Timeout | null = null;
  const scheduleSave = () => {
    if (saveTimer) clearTimeout(saveTimer);
    saveTimer = setTimeout(saveWindowState, 400);
  };
  mainWindow.on('resize', scheduleSave);
  mainWindow.on('move', scheduleSave);
  mainWindow.on('maximize', scheduleSave);
  mainWindow.on('unmaximize', scheduleSave);
  // Při zavření se uloží ještě jednou napevno, ať se nezahodí poslední změna
  mainWindow.on('close', () => {
    if (saveTimer) clearTimeout(saveTimer);
    saveWindowState();
  });
  mainWindow.on('closed', () => {
    mainWindow = null;
    /* Skryté okno tisku štítků nesmí držet aplikaci naživu */
    void import('./tisk').then(t => t.zavriProces()).catch(() => {});
  });

  const devUrl = process.env.VITE_DEV_SERVER_URL;
  if (devUrl) {
    mainWindow.loadURL(devUrl);
    mainWindow.webContents.openDevTools({ mode: 'detach' });
  } else {
    mainWindow.loadFile(path.join(__dirname, '../../renderer/index.html'));
  }
  return mainWindow;
}

/*
 * Okno nástroje umí skočit do pošty — a ta nemusí být otevřená. Na Macu
 * aplikace běží dál i po zavření hlavního okna, takže by odkaz z přehledu
 * dne neudělal nic. Okna nástrojů proto vědí, jak si hlavní okno vyžádat.
 */
mainWindowMaker(createWindow);

// Nad jednou SQLite databází smí běžet jen jedna instance; druhé spuštění
// jen probudí okno (a předá případný odkaz z prohlížeče).
if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on('second-instance', (_e, argv) => {
    focusMainWindow();
    const link = deepLinkFromArgv(argv);
    if (link) handleDeepLink(link);
  });
}

app.setAsDefaultProtocolClient(IG_PROTOCOL);
if (process.platform === 'win32') app.setAppUserModelId('cz.quentino.mail');

app.on('open-url', (e, url) => {
  e.preventDefault();
  handleDeepLink(url);
});

/*
 * Musí se stát ještě před `whenReady`. Adresa náhledu bannerů by jinak
 * neměla vlastní původ a platila by pro ni pravidla okna aplikace — tedy
 * zákaz vloženého kódu, kvůli kterému zůstával náhled prázdný.
 */
/*
 * Všechny vlastní adresy **jedním voláním**. Electron bere
 * `registerSchemesAsPrivileged` jen jednou — druhé volání to první
 * přepíše. Tři samostatná volání tak nechala oprávnění jen té poslední
 * (videa do střihu) a náhled kabiny i bannerů nemohl nic stáhnout přes
 * fetch („Failed to fetch").
 *
 * Vlastní videa do střihu — okno na disk nedosáhne a base64 přes IPC by
 * u velkých souborů nestačilo (a nešlo by v nich přeskakovat).
 */
protocol.registerSchemesAsPrivileged([previewScheme(), kabinaScheme(), mediaScheme()]);

app.whenReady().then(() => {
  installCrashGuards();
  /* Výběr souborů nikdy nezačne v iCloudu a na Macu se nepřivěsí k oknu (dialogy.ts) */
  try { pojistDialogy(); } catch { /* výběr pak poběží postaru */ }
  try { hlidejZaseknuti(); } catch { /* jen deník */ }
  servePreview();
  serveKabina();
  serveMedia();
  installSystemCa(); // kořeny z Keychainu ještě před prvním síťovým voláním
  /* Bluetooth a sériový port pro tisk štítků (skryté okno #tisk) */
  void import('./tisk').then(t => t.nastavOpravneni()).catch(() => {});
  /* Štítky u objednávek starší než půl roku — balíky jsou dávno doručené */
  setTimeout(() => { void import('./stitky').then(s => s.uklid()).catch(() => {}); }, 60_000);

  /*
   * Start naostro — a hlavně nahlas.
   *
   * Kdyby se tady něco zadrhlo (typicky migrace databáze), skončí to jinak
   * v protokolu, kam se nikdo nedívá: proces běží, okno se neotevře a zvenku
   * to vypadá, že se aplikace nespustila vůbec. Radši ať se ukáže hláška
   * s důvodem než prázdná plocha.
   */
  try {
    getDb(); // inicializace DB + migrace
    setHtmlRenderer(renderPage); // dopravci, kteří stav vypisují až JavaScriptem
    try { backfillContacts(); } catch { /* jednorázové naplnění našeptávače */ }
    registerIpc();
    createWindow();
  } catch (e: any) {
    dialog.showErrorBox(
      'Quentino mail se nepodařilo spustit',
      [
        e?.message ?? String(e),
        '',
        `Databáze: ${path.join(app.getPath('userData'), 'quentino-mail.db')}`,
        'Pošli prosím tuhle hlášku dál — podle ní se pozná, co se pokazilo.'
      ].join('\n')
    );
    app.quit();
    return;
  }
  startScheduler();
  /* Hlídání nových modelů AI — jednou denně, chvíli po startu (modely.ts) */
  void import('./modely').then(m => m.spustHlidani()).catch(() => undefined);
  /* Kabina z ostatních počítačů (jen když je synchronizace zapnutá) */
  spustSyncKabiny((kanal, data) => { for (const w of BrowserWindow.getAllWindows()) w.webContents.send(kanal, data); });
  /*
   * Hlídané složky pro focení. Musí běžet od startu, ne až od otevření
   * modulu — celý smysl je, že se fotky převedou samy, zatímco se fotí.
   */
  setTimeout(() => { try { restartMediaWatchers(); } catch { /* složka může být pryč */ } }, 2000);
  // úvodní synchronizace na pozadí
  setTimeout(() => syncAllAccounts().then(oznamVsechny).catch(() => {}), 1500);

  // Trvalé spojení se serverem: nová pošta dorazí sama, bez čekání na cyklus
  setTimeout(() => { try { refreshWatchers(); } catch { /* poběží periodická synchronizace */ } }, 3000);

  // Odkaz, kterým se aplikace teprve spustila (Windows, studený start)
  const startLink = deepLinkFromArgv(process.argv);
  if (startLink) setTimeout(() => handleDeepLink(startLink), 2000);

  // Po probuzení jsou stará spojení mrtvá — chvíli počkáme na síť a natáhneme poštu znovu
  powerMonitor.on('resume', () => {
    lastFreshen = 0;
    freshenIfStale();
    setTimeout(() => syncAllAccounts().then(oznamVsechny).catch(() => {}), 4000);
    // Spojení uspaná se strojem už nic neohlásí — navážou se znovu
    setTimeout(() => { try { restartWatchers(); } catch { /* nevadí */ } }, 5000);
    // Hlídání složek spánek taky přežít nemusí
    setTimeout(() => { try { restartMediaWatchers(); } catch { /* nevadí */ } }, 5500);
    // Po delším spánku mohl mezitím vypršet přístup k Metě
    setTimeout(() => { refreshIgTokens().catch(() => {}); }, 8000);
  });

  // Stavy objednávek a zásilek se drží v paměti, aby se stránky nestahovaly
  // pořád dokola. Když se ale uživatel k aplikaci vrátí po delší pauze,
  // je nejspíš mezitím něco expedované — cache se proto zahodí a příští
  // otevřená objednávka si stav načte znovu.
  app.on('browser-window-focus', () => freshenIfStale());

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});

/**
 * Fotoaparát se musí pustit, i když aplikace končí neplánovaně.
 *
 * `gphoto2 --shell` je samostatný proces a po ukončení rodiče na Macu ani
 * na Linuxu sám nezhasne — zůstane viset a **drží fotoaparát**. Dokud
 * běží, hlásí každé další připojení „Could not claim the USB device",
 * a to i v terminálu, takže to vypadá jako porucha systému. Zmizel by až
 * s restartem počítače.
 */
app.on('will-quit', () => {
  try { closeCamera(); } catch { /* focení se ani neotevřelo */ }
  // Okno na druhé obrazovce je bez rámu — samo by se zavřít nedalo
  try { closeSecondQuietly(); } catch { /* velká obrazovka nebyla otevřená */ }
});
