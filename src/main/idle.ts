/**
 * Okamžité doručení nové pošty (IMAP IDLE).
 *
 * Periodická synchronizace zůstává jako záchranná síť, ale běžně se nová
 * zpráva objeví hned: ke každému účtu se drží jedno otevřené spojení nad
 * složkou Doručená pošta a server sám ohlásí, že přibyla zpráva.
 *
 * Spojení umírá při každém uspání počítače, výpadku sítě i rozmaru serveru,
 * takže se počítá s tím, že se bude průběžně obnovovat — a nikdy nesmí
 * shodit aplikaci.
 */
import { ImapFlow } from 'imapflow';
import { BrowserWindow, Notification, app } from 'electron';
import { getAccountWithPassword, listAccounts } from './accounts';
import { getCaCertificates } from './systemca';
import { getDb, getSetting, setSetting } from './db';
import { getSettings } from './settings';
import { syncFolder } from './imap';
import { mailLink, mailNotification, notifyPhone, wantsNotify } from './notify';
import { buildOrderCard, shopMatchesSender } from './ordercard';
import { castkaZPredmetu, cisloNoveObjednavky, objednavkaHlaska, shrnutiObjednavek } from './novaObjednavka';
import { ohlas } from './hlidac';
import { mainWindow } from './caller';
import type { OrderCard } from '../shared/types';

interface Watcher {
  accountId: number;
  client: ImapFlow | null;
  timer: NodeJS.Timeout | null;
  attempts: number;
  stopped: boolean;
}

const watchers = new Map<number, Watcher>();

/** Po výpadku se nezkouší donekonečna dokola — pauza roste do minuty. */
function backoff(attempts: number): number {
  return Math.min(60_000, 4000 * Math.max(1, attempts));
}

function emit(channel: string, payload: unknown) {
  for (const w of BrowserWindow.getAllWindows()) w.webContents.send(channel, payload);
}

/* ---------- Upozornění na nové zprávy ---------- */

interface Radek { id: number; message_id: string; from_name: string; from_addr: string; subject: string }

function newestId(accountId: number): number {
  const row = getDb().prepare(
    "SELECT MAX(id) AS id FROM messages WHERE account_id = ? AND folder = 'INBOX'"
  ).get(accountId) as any;
  return row?.id ?? 0;
}

/**
 * Co od posledního hlášení přibylo — a rovnou posune značku.
 *
 * Značka je uložená, ne „co bylo v databázi před chvílí": zprávu mohla mezitím
 * stáhnout pravidelná synchronizace a spojení IDLE by ji už nevidělo jako
 * novou. Přesně takhle se upozornění ztrácela.
 */
export function vyzvedniNove(accountId: number): Radek[] {
  const key = `ohlasenaPosta:${accountId}`;
  const ulozena = getSetting(key, '') || '';
  const newest = newestId(accountId);
  const last = Number(ulozena) || 0;
  if (newest !== last) setSetting(key, String(newest));
  // Poprvé se značka jen založí; ohlásit celou schránku nemá smysl
  if (!ulozena || newest <= last) return [];
  // Stará nepřečtená zpráva přesunutá zpátky do doručené pošty není novinka
  const od = new Date(Date.now() - 3 * 86_400_000).toISOString();
  return getDb().prepare(
    `SELECT id, message_id, from_name, from_addr, subject FROM messages
     WHERE account_id = ? AND folder = 'INBOX' AND id > ? AND seen = 0 AND date >= ?
     ORDER BY id DESC LIMIT 30`
  ).all(accountId, last, od) as any[];
}

/** Totéž potvrzení chodí i do druhé schránky; objednávka se hlásí jednou. */
function prvniOhlaseni(cislo: string): boolean {
  let znama: string[] = [];
  try { znama = JSON.parse(getSetting('ohlaseneObjednavky', '[]') || '[]'); } catch { /* začne se znovu */ }
  if (znama.includes(cislo)) return false;
  setSetting('ohlaseneObjednavky', JSON.stringify([...znama, cislo].slice(-200)));
  return true;
}

async function kartaObjednavky(id: number): Promise<OrderCard | null> {
  // Stažení těla nesmí upozornění zdržet: po patnácti vteřinách odejde bez podrobností
  const cas = new Promise<null>(done => setTimeout(() => done(null), 15_000));
  return Promise.race([buildOrderCard(id, false).catch(() => null), cas]);
}

/** Ohlásí nové zprávy účtu. Vrací, kolik jich bylo. */
export async function oznamNove(accountId: number): Promise<number> {
  const rows = vyzvedniNove(accountId);
  const posta: Radek[] = [];
  const objednavky: { row: Radek; cislo: string }[] = [];
  for (const row of rows) {
    const cislo = shopMatchesSender(row.from_addr ?? '') ? cisloNoveObjednavky(row.subject) : null;
    if (!cislo) posta.push(row);
    else if (prvniOhlaseni(cislo)) objednavky.push({ row, cislo });
  }
  if (posta.length) ohlasPostu(accountId, posta);

  if (objednavky.length > 3) {
    // Tělo se u hromady nestahuje; hlídač si je shrne sám a vynechá, co už ohlásil
    const predano = wantsNotify('order') && await ohlas(objednavky.map(o => {
      const h = objednavkaHlaska(o.cislo, null, castkaZPredmetu(o.row.subject));
      return { druh: 'order' as const, titulek: h.title, text: h.message, odkaz: mailLink(o.row.message_id), klic: `obj:${o.cislo}` };
    }));
    const { title, message } = shrnutiObjednavek(objednavky.map(o => ({ cislo: o.cislo, castka: castkaZPredmetu(o.row.subject) })));
    ohlasObjednavku(accountId, objednavky[0].row, title, message, mailLink(null), undefined, predano);
  } else {
    for (const o of objednavky.reverse()) {
      const { title, message } = objednavkaHlaska(o.cislo, await kartaObjednavky(o.row.id), castkaZPredmetu(o.row.subject));
      ohlasObjednavku(accountId, o.row, title, message, mailLink(o.row.message_id), `obj:${o.cislo}`);
    }
  }
  return rows.length;
}

/** Po pravidelné synchronizaci: co neohlásilo IDLE, ohlásí se tady. */
export async function oznamVsechny(): Promise<void> {
  for (const acc of listAccounts()) await oznamNove(acc.id).catch(() => { /* příště */ });
}

function ohlasObjednavku(accountId: number, row: Radek, title: string, message: string, click: string, klic?: string, predano = false): void {
  // S vypnutými objednávkami zůstane, co chodilo dřív: běžné upozornění na poštu
  const kind = getSettings().notifyPhoneOrder ? 'order' : 'mail';
  if (!predano && wantsNotify(kind)) {
    void notifyPhone(kind, title, message, { click, priority: kind === 'order' ? 4 : 3, once: click !== mailLink(null), klic })
      .catch(() => { /* nevadí */ });
  }
  naPlochu(accountId, title, message, row.id);
}

function ohlasPostu(accountId: number, rows: Radek[]): void {
  /*
   * Telefon se ozve i tehdy, když se člověk dívá na počítač — právě proto,
   * že smyslem je vědět o poště, když u počítače nesedí, a pravidlo „okno je
   * v popředí" o tom nic neříká. Odesílá se na pozadí; když ntfy neodpoví,
   * synchronizace tím nesmí utrpět.
   */
  if (wantsNotify('mail')) void postaNaTelefon(rows);

  if (rows.length === 1) {
    const m = rows[0];
    naPlochu(accountId, m.from_name || m.from_addr || 'Nová zpráva', m.subject || '(bez předmětu)', m.id);
    return;
  }
  naPlochu(
    accountId,
    mailNotification(rows.map(() => ({}))).title,
    rows.map(r => `${r.from_name || r.from_addr}: ${r.subject || '(bez předmětu)'}`).join('\n').slice(0, 240),
    rows[0].id
  );
}

/**
 * Hlídači se zprávy předají jednotlivě — sám pozná, co už ohlásil, a zbytek
 * shrne. Souhrn odsud by obsahoval i to, co na telefonu dávno píplo.
 */
async function postaNaTelefon(rows: Radek[]): Promise<void> {
  const predano = await ohlas(rows.map(r => ({
    druh: 'mail' as const, titulek: r.from_name || r.from_addr || 'Neznámý odesílatel', text: r.subject || '(bez předmětu)',
    odkaz: mailLink(r.message_id), klic: r.message_id ? `mail:${r.message_id}` : undefined
  })));
  if (predano) return;
  const { title, message } = mailNotification(rows.map(r => ({
    fromName: r.from_name, fromAddr: r.from_addr, subject: r.subject
  })));
  /*
   * Odkaz jen u jedné zprávy. U několika naráz by ukázal na jednu z nich
   * a zbytek by vypadal jako přeskočený — tam stačí otevřít poštu.
   */
  const jedna = rows.length === 1 && !!rows[0].message_id;
  await notifyPhone('mail', title, message, { click: mailLink(jedna ? rows[0].message_id : null), once: jedna });
}

/** Upozornění na ploše počítače. */
function naPlochu(accountId: number, title: string, body: string, openId: number): void {
  if (!getSettings().notifyNewMail) return;
  if (!Notification.isSupported()) return;

  // Když se uživatel na aplikaci zrovna dívá, upozornění na ploše je na obtíž
  const focused = BrowserWindow.getAllWindows().some(w => w.isFocused());
  if (focused) return;

  const n = new Notification({ title, body, silent: false });
  n.on('click', () => {
    // Klepnutí na upozornění patří poště — ne tomu oknu, které zrovna
    // vzniklo první. Od chvíle, kdy má každý nástroj vlastní okno, to
    // bývalo i okno katalogu nebo focení.
    const win = mainWindow() ?? BrowserWindow.getAllWindows()[0];
    if (win) {
      if (win.isMinimized()) win.restore();
      win.show();
      win.focus();
    }
    emit('mail:open', { accountId, id: openId });
  });
  n.show();
}

/* ---------- Sledování jednoho účtu ---------- */

async function pull(accountId: number, znovu = false): Promise<void> {
  try {
    await syncFolder(accountId, 'INBOX');
    const nove = await oznamNove(accountId);
    /*
     * Server ohlásil zprávu, ale nic nepřibylo — nejspíš zrovna běžela
     * pravidelná synchronizace a tahle se jí vyhnula. Jednou se to zopakuje,
     * jinak by zpráva čekala na další kolo.
     */
    if (nove === 0 && znovu) setTimeout(() => { void pull(accountId); }, 5000);
  } catch { /* chyba se ohlásí přes sync:state, spojení tím nekončí */ }
}

async function connect(w: Watcher): Promise<void> {
  if (w.stopped) return;
  const acc = getAccountWithPassword(w.accountId);
  if (!acc || !acc.password) return; // účet bez hesla (zamčená klíčenka) nemá co sledovat

  const client = new ImapFlow({
    host: acc.imapHost,
    port: acc.imapPort,
    secure: acc.imapSecure,
    auth: { user: acc.username, pass: acc.password },
    tls: { ca: getCaCertificates() },
    logger: false,
    // Spojení se drží dlouho; server musí občas dostat najevo, že žijeme
    socketTimeout: 10 * 60_000,
    maxIdleTime: 4 * 60_000
  });
  w.client = client;

  // Bez těchhle dvou by useknuté spojení shodilo celý proces
  client.on('error', () => reconnect(w));
  client.on('close', () => reconnect(w));

  client.on('exists', () => { void pull(w.accountId, true); });

  try {
    await client.connect();
    await client.mailboxOpen('INBOX');
    w.attempts = 0;
    // Po navázání spojení dorovnáme, co přišlo, když jsme neposlouchali
    await pull(w.accountId);
  } catch {
    reconnect(w);
  }
}

function reconnect(w: Watcher): void {
  if (w.stopped || w.timer) return;
  const client = w.client;
  w.client = null;
  if (client) {
    try { client.removeAllListeners(); } catch { /* už je po něm */ }
    try { client.close(); } catch { /* už je zavřené */ }
  }
  w.attempts += 1;
  w.timer = setTimeout(() => {
    w.timer = null;
    connect(w).catch(() => reconnect(w));
  }, backoff(w.attempts));
}

function stop(w: Watcher): void {
  w.stopped = true;
  if (w.timer) { clearTimeout(w.timer); w.timer = null; }
  const client = w.client;
  w.client = null;
  if (client) {
    try { client.removeAllListeners(); } catch { /* nic */ }
    try { client.close(); } catch { /* nic */ }
  }
}

/* ---------- Vnější rozhraní ---------- */

/** Srovná sledované účty se seznamem účtů — volá se po startu i po změně účtů. */
export function refreshWatchers(): void {
  const accounts = listAccounts();
  const wanted = new Set(accounts.map(a => a.id));

  for (const [id, w] of watchers) {
    if (!wanted.has(id)) { stop(w); watchers.delete(id); }
  }

  for (const acc of accounts) {
    if (watchers.has(acc.id)) continue;
    const w: Watcher = { accountId: acc.id, client: null, timer: null, attempts: 0, stopped: false };
    watchers.set(acc.id, w);
    connect(w).catch(() => reconnect(w));
  }
}

/** Po probuzení počítače jsou stará spojení mrtvá, i když o tom ještě nevědí. */
export function restartWatchers(): void {
  for (const w of watchers.values()) {
    w.attempts = 0;
    reconnect(w);
  }
}

export function stopWatchers(): void {
  for (const w of watchers.values()) stop(w);
  watchers.clear();
}

app.on('before-quit', stopWatchers);
