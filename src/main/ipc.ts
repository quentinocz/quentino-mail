import { ipcMain, shell, dialog, BrowserWindow, app, safeStorage } from 'electron';
import { vydejKod, vratKod, vydejVlastni, VLASTNI } from './vydaniPoukazu';
import { secureMode, setSecureMode } from './secure';
import fs from 'fs';
import path from 'path';
import { listAccounts, saveAccount, deleteAccount } from './accounts';
import {
  listFolders, syncFolder, listMessages, getMessageFull, setFlags,
  deleteMessage, moveMessage, archiveMessage, getThread, testConnection, syncAllAccounts,
  bulkSetFlags, bulkDelete, bulkArchive, emptyTrash, getMailboxQuota
} from './imap';
import { sendNow, scheduleSend, testSmtp } from './smtp';
import {
  getSettings, saveSettings, listKnowledge, saveKnowledge, deleteKnowledge,
  listPersons, savePerson, deletePerson, exportConfig, importConfig, configNeedsPassphrase
} from './settings';
import { searchProducts, refreshFeed, feedStatus, listProducts, productFacets,
  productDetail, findByCode, suggestForStockin, productCodes, refreshStock, stockSyncedAt } from './products';
import { searchContacts } from './contacts';
import { getSyncConfig, saveSyncConfig, runSync, pushVouchersSoon, syncVouchersNow, syncVouchersCloud } from './appsync';
import * as live from './live';
import * as shoot from './shoot';
import { openToolWindow, closeToolWindow, toolWindowOpen, openTools, takeToolArg,
  gotoInMain } from './toolwindow';
import * as bigscreen from './shootsecond';
import { shorthandRows, saveShorthand, shorthandScope, shortsForCodes } from './shorthand';
import { liveOffers, dismissOffer, watchLive } from './livework';
import { scanOld, freeUp } from './cleanup';
import { listSessions, createSession, sessionOf, itemsOf, addScan, setQty, renameSession,
  deleteSession, planOf, emitChanged as emitStockin,
  workingOn as stockinWorkingOn } from './stockin';
import { sendViaWindow, sendViaApi, apiCanWriteStock, confirmSent } from './upstock';
import { summarize, generateReply, improveText, translateIncoming, translateText, categorizeUncategorized, getAiUsage } from './ai';
import { getUpgatesConfig, saveUpgatesConfig, testUpgates, ordersByEmail } from './upgates';
import { buildOrderCard, buildOrderBadge, resetShopDomains } from './ordercard';
import { digestReport, digestAsk, digestArchive, digestFromArchive, digestFacts } from './digest';
import { eventsWithImpact, saveEvent, deleteEvent } from './events';
import { digestToPdf } from './digestpdf';
import {
  getGa4Config, saveGa4Config, ga4Test, ga4Apps, ga4Diagnostics, ga4LastDetail, ga4Deep, ga4Banners
} from './ga4';
import { clearTrackingCache } from './ordertrack';
import {
  scanOrders, setItemPacked, setItemCount, setOrderDone, labelAfterPacking, resetPacking, scanItem, openOrder,
  workingOn,
  mailForOrder
} from './packing';
import { chatWebhookSql, makeTopic, notifyTest } from './notify';
import { refreshOrderLinks, pendingCount, setOrderReplyResolved } from './orderlink';
import * as ptrans from './ptrans';
import * as orderfeed from './orderfeed';
import * as keepalive from './keepalive';
import * as hlidac from './hlidac';
import * as articles from './articles';
import * as reviews from './reviews';
import { customerContext, customerConversation, messageText } from './customer';
import { relearnPhase } from './shipphase';
import { createVouchers } from './voucher';
import { poukazyObjednavky, pripravMailSPoukazem, textyPoukazu, ulozTextyPoukazu } from './poukazObjednavky';
import {
  listTemplates, saveTemplate, deleteTemplate, addCodes, listCodes, deleteCode,
  specFromTemplate, listClashes, clearClash
} from './vouchers';
import { listOutbox, cancelOutbox, processOutbox } from './scheduler';
import { getDb, getSetting } from './db';
import { registerIgIpc } from './instagram/ipc';
import { registerChatIpc } from './chat/ipc';
import { ga4Notes } from './ga4notes';
import * as webtexts from './webtexts';
import * as ads from './ads';
import * as zdroje from './zdroje';
import * as kabinaProdej from './kabina/prodej';
import * as adsReport from './ads/report';
import * as adsAdvisor from './ads/advisor';
import * as adsChats from './ads/chats';
import * as adsMergado from './ads/mergado';
import { reportToPdf as adsReportPdf } from './ads/reportpdf';
import { vaultStatus, setVaultPassphrase, forgetVaultPassphrase, revealVaultPassphrase } from './vault';
import * as banners from './banners';
import * as zkusebna from './zkusebna';
import { iconIdeas } from './bannericon';
import * as media from './media';
import * as mediashop from './mediashop';
import * as fotky from './fotky';
import { portalLogins, savePortalLogin } from './portallogin';
import { articleStats, articleStat } from './artstats';
import { pplSetup, savePplSetup, pplRows, exportPpl, openPplImport, openPplLabels } from './ppl';
import { orderNotes } from './shipexport';
import {
  packetaSetup, savePacketaSetup, testPacketa, packetsFor, createPackets, labelsPdf, sendAndPrint, LABEL_FORMATS
} from './packeta';
import * as tisk from './tisk';
import * as stitky from './stitky';
import * as dopravci from './dopravci';
import * as postup from './postup';
import * as pplapi from './pplapi';
import {
  balikovnaSetup, saveBalikovnaSetup, balikovnaRows, exportBalikovna, openBalikovna,
  openBalikovnaImport, FIELDS as BAL_FIELDS
} from './balikovna';
import { refreshWatchers } from './idle';
import {
  downloadInvoices, learnInvoiceUrl, invoiceSetup, saveInvoiceSetup,
  invoicesLastDetail, jobsSince, openAdminLogin, prefetchInvoices, invoicesReady, forgetInvoices
} from './invoices';
import { callerWindow, withCaller } from './caller';
import {
  updateState, checkUpdate, downloadUpdate, installUpdate, skipUpdate, setAuto, setRepo
} from './update';

/** Zpráva do všech oken — po stažení feedu se musí překreslit, co je otevřené. */
function emit(channel: string, payload: unknown) {
  for (const w of BrowserWindow.getAllWindows()) w.webContents.send(channel, payload);
}

/** Záloha zamčená heslem čeká tady, než uživatel heslo doplní. */
let pendingImport: any = null;

/**
 * Všechny handlery vrací { ok, data | error } — renderer nikdy nedostane
 * výjimku bez kontextu.
 *
 * Zároveň si obsluha pamatuje, ze kterého okna zpráva přišla. Systémové
 * dialogy (výběr souboru, uložení) se pak přivěsí k tomu oknu, které si o
 * ně řeklo — dřív se braly podle zaostření, což s jedním oknem vycházelo
 * vždycky, ale s otevřenou hrstkou oken už ne.
 */
function handle(channel: string, fn: (...args: any[]) => any) {
  ipcMain.handle(channel, async (event, ...args) => {
    const from = BrowserWindow.fromWebContents(event.sender);
    try {
      return { ok: true, data: await withCaller(from, () => fn(...args)) };
    } catch (err: any) {
      return { ok: false, error: err?.message ?? String(err) };
    }
  });
}

/** Kódy produktů z okna — jen řetězce, nejvýš 200 */
function kodyClanku(codes: unknown): string[] {
  return (Array.isArray(codes) ? codes : []).map(c => String(c ?? '').trim()).filter(Boolean).slice(0, 200);
}

export function registerIpc() {
  // Účty
  handle('accounts:list', () => listAccounts());
  handle('accounts:save', (cfg) => {
    const saved = saveAccount(cfg);
    refreshWatchers(); // nový nebo změněný účet začne poslouchat hned
    hlidac.srovnejBrzy();
    return saved;
  });
  handle('accounts:delete', (id) => {
    const res = deleteAccount(id);
    refreshWatchers();
    hlidac.srovnejBrzy();
    return res;
  });
  handle('accounts:test', async (cfg) => {
    await testConnection(cfg);
    await testSmtp(cfg);
    return true;
  });

  // Složky a zprávy
  handle('folders:list', (accountId, refresh) => listFolders(accountId, refresh));
  handle('sync:folder', (accountId, folder) => syncFolder(accountId, folder));
  handle('sync:all', () => syncAllAccounts());
  handle('messages:list', (accountId, folder, opts) => listMessages(accountId, folder, opts ?? {}));
  handle('messages:get', (dbId) => getMessageFull(dbId));
  handle('messages:thread', (dbId) => getThread(dbId));
  handle('messages:setFlag', (dbId, flag, value) => setFlags(dbId, flag, value));
  handle('messages:delete', (dbId) => deleteMessage(dbId));
  handle('messages:move', (dbId, folder) => moveMessage(dbId, folder));
  handle('messages:archive', (dbId) => archiveMessage(dbId));
  handle('messages:categorize', (accountId, folder) => categorizeUncategorized(accountId, folder, 50));

  // Hromadné operace
  handle('messages:bulkFlag', (ids, flag, value) => bulkSetFlags(ids, flag, value));
  handle('messages:bulkDelete', (ids) => bulkDelete(ids));
  handle('messages:bulkArchive', (ids, deleteAfter) => bulkArchive(ids, !!deleteAfter));
  handle('trash:empty', (accountId) => emptyTrash(accountId));

  // Odesílání
  handle('send:now', (draft) => sendNow(draft));
  handle('send:schedule', (draft) => scheduleSend(draft));
  handle('outbox:list', () => listOutbox());
  handle('outbox:cancel', (id) => cancelOutbox(id));
  handle('outbox:processNow', () => processOutbox());

  // Nastavení
  handle('settings:get', () => getSettings());
  handle('settings:save', (s) => { const out = saveSettings(s); hlidac.srovnejBrzy(); return out; });
  /*
   * Kde jsou uložená hesla. Přepnutí rovnou přepíše, co je uložené —
   * jinak by se na klíčenku ptalo dál, dokud by se všechna hesla
   * nezměnila ručně.
   */
  handle('secure:mode', () => ({ mode: secureMode(), keychain: safeStorage.isEncryptionAvailable() }));
  handle('secure:setMode', (mode: string) =>
    setSecureMode(mode === 'local' ? 'local' : 'keychain', getDb()));

  // Synchronizace mezi zařízeními
  handle('appsync:get', () => getSyncConfig());
  handle('appsync:save', (cfg) => saveSyncConfig(cfg));
  handle('appsync:run', () => runSync());
  handle('appsync:pickFolder', async () => {
    const win = callerWindow();
    const res = await dialog.showOpenDialog(win!, { properties: ['openDirectory', 'createDirectory'] });
    return res.canceled || res.filePaths.length === 0 ? null : res.filePaths[0];
  });

  // Našeptávač kontaktů
  handle('contacts:search', (q: string) => searchContacts(q));

  // Produktový feed
  handle('products:search', (q: string) => searchProducts(q));
  handle('products:refresh', async () => {
    const status = await refreshFeed();
    resetShopDomains(); // po přesyncu se mohly změnit jazykové mutace e-shopu
    return status;
  });
  handle('products:status', () => feedStatus());
  handle('products:list', (q) => listProducts(q ?? {}));
  handle('products:facets', () => productFacets());

  // Osoby pro podpisy
  handle('persons:list', () => listPersons());
  handle('persons:save', (p) => savePerson(p));
  handle('persons:delete', (id) => deletePerson(id));

  // Export / import nastavení
  handle('config:export', async (passphrase?: string) => {
    const win = callerWindow();
    const res = await dialog.showSaveDialog(win!, {
      defaultPath: `quentino-mail-zaloha-${new Date().toISOString().slice(0, 10)}.json`,
      filters: [{ name: 'JSON', extensions: ['json'] }]
    });
    if (res.canceled || !res.filePath) return null;
    // Záloha obsahuje hesla a API klíče — soubor patří jen vlastníkovi
    fs.writeFileSync(res.filePath, JSON.stringify(exportConfig(passphrase || undefined), null, 2), { encoding: 'utf8', mode: 0o600 });
    return res.filePath;
  });
  handle('config:import', async () => {
    const win = callerWindow();
    const res = await dialog.showOpenDialog(win!, {
      properties: ['openFile'],
      filters: [{ name: 'JSON', extensions: ['json'] }]
    });
    if (res.canceled || res.filePaths.length === 0) return null;
    const data = JSON.parse((await (await import('./dialogy')).nactiVybrany(res.filePaths[0])).toString('utf8'));
    // Zamčenou zálohu si odložíme a počkáme, až uživatel doplní heslo
    if (configNeedsPassphrase(data)) {
      pendingImport = data;
      return { needPassphrase: true };
    }
    pendingImport = null;
    return { message: importConfig(data) };
  });
  handle('config:importUnlock', (passphrase: string) => {
    if (!pendingImport) throw new Error('Není co odemykat — vyber soubor se zálohou znovu.');
    const msg = importConfig(pendingImport, passphrase);
    pendingImport = null;
    return { message: msg };
  });

  // Znalostní báze pro AI
  handle('knowledge:list', () => listKnowledge());
  handle('knowledge:save', (doc) => saveKnowledge(doc));
  handle('knowledge:delete', (id) => deleteKnowledge(id));
  handle('knowledge:importFile', async () => {
    const win = callerWindow();
    const res = await dialog.showOpenDialog(win!, {
      properties: ['openFile'],
      filters: [{ name: 'Textové soubory', extensions: ['txt', 'md', 'html', 'csv'] }]
    });
    if (res.canceled || res.filePaths.length === 0) return null;
    const p = res.filePaths[0];
    const content = (await (await import('./dialogy')).nactiVybrany(p)).toString('utf8').slice(0, 100_000);
    return { title: path.basename(p).replace(/\.[^.]+$/, ''), content };
  });

  // AI
  handle('ai:usage', () => getAiUsage());
  /*
   * AI Přehled. Čísla a seznam k vyřízení se počítají při každém otevření
   * (jsou z místní databáze), postřehy od AI nejvýš jednou za 24 hodin —
   * `force` je tlačítko „Přegenerovat".
   */
  handle('digest:get', (force?: boolean) => digestReport(force === true));
  handle('digest:ask', (question: string, history?: any[]) =>
    digestAsk(String(question ?? ''), Array.isArray(history) ? history : []));
  /*
   * Návštěvnost z GA4 přes Sequel. Klíč se ukládá zašifrovaně jako ostatní
   * a ven z aplikace jde jen jeden dotaz denně.
   */
  /*
   * Starší přehledy. Postřeh se nedá spočítat znovu — vznikl nad čísly,
   * která platila tehdy — takže se drží půl roku zpátky.
   */
  handle('digest:archive', (limit?: number) => digestArchive(Number(limit) || 200));
  handle('digest:old', (at: string) => digestFromArchive(String(at ?? '')));
  handle('digest:pdf', async (at?: string) => {
    const stored = at ? digestFromArchive(String(at)) : null;
    const insight = stored?.insight ?? null;
    // Do PDF jdou čerstvá čísla; u staršího přehledu ta, která k němu patří
    const facts = stored?.facts?.window ? stored.facts : digestFacts();
    return digestToPdf(facts, insight, stored?.at ?? new Date().toISOString());
  });
  /*
   * Jen čísla, bez AI a bez chatu. Používá to přepínač období v přehledu:
   * třicet dní na denní chod, dva roky na to, jestli má výrobek stálé místo
   * v sortimentu — a nic z toho nemá platit volání modelu.
   */
  /*
   * Události, které čísla vysvětlují — akce, dovolená, inventura. Vrací se
   * rovnou i s dopadem, protože samotný seznam dat nikomu nic neřekne.
   */
  handle('events:list', (currency?: string) => eventsWithImpact(String(currency || 'CZK')));
  handle('events:save', (patch: any, currency?: string) => {
    saveEvent(patch ?? {});
    return eventsWithImpact(String(currency || 'CZK'));
  });
  handle('events:delete', (id: number, currency?: string) => {
    deleteEvent(Number(id) || 0);
    return eventsWithImpact(String(currency || 'CZK'));
  });
  handle('digest:facts', (days?: number) => digestFacts(new Date(), Number(days) || 30));
  handle('ga4:get', () => getGa4Config());
  handle('ga4:save', (p: any) => saveGa4Config(p ?? {}));
  handle('ga4:test', () => ga4Test());
  // Sequel má pod jedním klíčem víc zdrojů; bez vybraného odpoví „app_id is required"
  handle('ga4:apps', () => ga4Apps());
  handle('ga4:diagnostics', () => ga4Diagnostics());
  // Celá poslední odpověď Sequelu — do bubliny se nevejde, sem ano
  handle('ga4:detail', () => ga4LastDetail());
  /*
   * Hlubší rozbor návštěvnosti. Drží se den, takže přepnutí období je
   * okamžité — a přepočítat se dá tlačítkem.
   */
  handle('ga4:deep', (days?: number, force?: boolean) => ga4Deep(Number(days) || 365, force === true));
  // Závěry k číslům — jen doplněk k rozboru, proto zvlášť: tabulka se ukáže
  // hned a věty k ní doběhnou, až doběhnou
  handle('ga4:notes', (days?: number, force?: boolean) => ga4Notes(Number(days) || 365, force === true));

  // Upgates API (objednávky zákazníka)
  handle('upgates:config', () => getUpgatesConfig());
  handle('upgates:saveConfig', (cfg) => saveUpgatesConfig(cfg));
  handle('upgates:test', () => testUpgates());
  handle('upgates:orders', (email: string) => ordersByEmail(email));

  // Karta objednávky vyčtená z potvrzovacího e-mailu
  handle('orders:card', (dbId: number, withLive?: boolean) => buildOrderCard(dbId, withLive !== false));
  handle('orders:badge', (dbId: number) => buildOrderBadge(dbId));
  /*
   * Krátká cesta k odznaku: čísla objednávek z předmětů → zkratky dopravy
   * a platby, jen z databáze. Celý odznak čeká na e-shop a na dopravce,
   * takže na telefonu se do té doby koukalo na číslo s cenou.
   */
  handle('orders:shorts', (codes: string[]) => shortsForCodes(codes ?? []));
  /*
   * Slovník zkratek pro dopravu a platbu. Nabízí se jen to, co doopravdy je
   * ve feedu — vypisovat všechno, co e-shop umí, by znamenalo dvacet řádků,
   * ze kterých se používají tři.
   */
  handle('shorthand:list', () => ({ rows: shorthandRows(), scope: shorthandScope() }));
  handle('shorthand:save', (kind: any, name: string, short: string) => ({
    rows: saveShorthand(kind === 'payment' ? 'payment' : 'shipment', name ?? '', short ?? ''),
    scope: shorthandScope()
  }));
  // Druhá fáze: dopravci, kteří stav vypisují až JavaScriptem (PPL, DPD, GLS).
  // Karta se zobrazí hned a stav zásilky se doplní, jakmile doběhne.
  handle('orders:shipment', async (dbId: number, force?: boolean) =>
    (await buildOrderCard(dbId, true, true, !!force))?.tracking ?? null);
  handle('orders:refresh', (dbId: number) => {
    clearTrackingCache(); // vynutí nové čtení stránky e-shopu i dopravce
    return buildOrderCard(dbId, true, true);
  });

  // Zprávy zákazníků navázané na objednávky
  // Dárkové poukazy do přílohy
  handle('voucher:create', (spec: any) => createVouchers(spec));

  /**
   * Šablony poukazů a zásoba kódů.
   *
   * Po každé změně se rovnou pošle do sdílené složky (`pushVouchersSoon`),
   * ať se nová šablona nebo ubraný kód objeví na druhém zařízení hned a ne
   * až s dalším velkým kolem synchronizace.
   */
  const changed = <T>(value: T): T => { pushVouchersSoon(); return value; };
  handle('vouchers:list', () => listTemplates());
  handle('vouchers:save', (t: any) => changed(saveTemplate(t)));
  handle('vouchers:delete', (id: string) => changed(deleteTemplate(id)));
  handle('vouchers:addCodes', (id: string, raw: string) => changed(addCodes(id, raw ?? '')));
  handle('vouchers:codes', (id: string) => listCodes(id));
  handle('vouchers:deleteCode', (id: string, code: string) => changed(deleteCode(id, code)));
  handle('vouchers:release', async (id: string, code: string) => changed(await vratKod(id, code)));
  /** Kódy, které podle synchronizace vydala dvě zařízení — normálně prázdné */
  /**
   * Sladit poukazy hned. Aplikace to dělá sama každých pár vteřin, ale když
   * někdo čeká na kódy z druhého zařízení, je lepší mít tlačítko než hádat,
   * jestli se něco děje. (Rychlost dodání souboru řídí cloud, ne my.)
   */
  handle('vouchers:sync', async () => { syncVouchersNow(); await syncVouchersCloud(); return listTemplates(); });
  /* Poukaz koupený v e-shopu: co zákazník koupil, zda je zaplaceno, a hotový e-mail s poukazem */
  handle('vouchers:forOrder', (dbId: number) => poukazyObjednavky(dbId));
  handle('vouchers:mailForOrder', async (dbId: number, volby?: { sablony?: Record<number, string>; presto?: boolean }) => {
    const res = await pripravMailSPoukazem(dbId, volby ?? {});
    changed(null);
    return res;
  });
  handle('vouchers:mailTexts', () => textyPoukazu());
  handle('vouchers:saveMailTexts', (t: any) => ulozTextyPoukazu(t));
  handle('vouchers:clashes', () => listClashes());
  handle('vouchers:clearClash', (id: string, code: string) => clearClash(id, code));
  /** Odebere kód ze šablony a rovnou z něj vysází PDF do přílohy */
  handle('vouchers:use', async (id: string, forWhom: string) => {
    // U šablony „Vytvořit v Upgates" se tu kupón zakládá v administraci
    const { code, remaining, platnost } = await vydejKod(id, forWhom ?? '');
    try {
      const files = await createVouchers(specFromTemplate(id, code, platnost));
      changed(null); // ubraný kód ať druhé zařízení ví hned
      // Pevný kód se nevrací ani neruší — jen zásoba a kupóny z Upgates
      const vratny = remaining >= 0 || platnost !== undefined;
      return { code, remaining, files, vydane: vratny ? [{ sablona: id, kod: code }] : [] };
    } catch (e) {
      await vratKod(id, code).catch(() => {}); // sazba selhala — kód se vrací
      changed(null);
      throw e;
    }
  });

  /**
   * Vlastní poukaz s kódem, který se založí v Upgates — stejně jako
   * u šablony, jen s nastavením zadaným ručně.
   */
  handle('vouchers:useCustom', async (spec: any, volby: any, pocet: number, forWhom: string) => {
    const kody = await vydejVlastni({
      value: String(spec?.value ?? ''), unit: String(spec?.unit ?? 'CZK'), platnostDo: String(spec?.validUntil ?? ''),
      minObjednavka: String(volby?.minObjednavka ?? ''), vAkci: volby?.vAkci === true, predpona: String(volby?.predpona ?? '')
    }, pocet, forWhom ?? '');
    try {
      const files = await createVouchers({ ...spec, codes: kody });
      changed(null);
      return { codes: kody, files, vydane: kody.map(kod => ({ sablona: VLASTNI, kod })) };
    } catch (e) {
      for (const kod of kody) await vratKod(VLASTNI, kod).catch(() => {});
      changed(null);
      throw e;
    }
  });

  handle('ship:relearn', (text: string, phase: string) => relearnPhase(text, phase as any));
  handle('customer:context', (email: string) => customerContext(email));
  handle('customer:conversation', (email: string) => customerConversation(email));
  handle('customer:messageText', async (dbId: number) => {
    const m = await getMessageFull(dbId);
    return messageText(m.bodyText, m.bodyHtml);
  });
  handle('orderlinks:refresh', () => refreshOrderLinks());
  handle('orderlinks:pending', (accountId: number | null) => pendingCount(accountId ?? null));
  handle('orderlinks:resolve', (dbId: number, value: boolean) => setOrderReplyResolved(dbId, !!value));

  // Balení objednávek
  handle('packing:scan', (days: number, force?: boolean) => scanOrders(days ?? 7, !!force));
  handle('packing:setItem', (dbId: number, index: number, value: boolean) => setItemPacked(dbId, index, !!value));
  handle('packing:setCount', (dbId: number, index: number, count: number) => setItemCount(dbId, index, count ?? 0));
  handle('packing:scanItem', (dbId: number, code: string) => scanItem(dbId, code ?? ''));
  handle('packing:openOrder', (code: string, as?: 'invoice' | 'code') =>
    openOrder(code ?? '', as === 'code' ? 'code' : 'invoice'));
  handle('packing:mailFor', (orderNumber: string) => mailForOrder(orderNumber ?? ''));
  /*
   * „Právě balím tohle." Posílá se při otevření objednávky, ne až při prvním
   * odškrtnutí — druhé zařízení má nabídnout pokračování ve chvíli, kdy
   * rozhodnutí padne.
   */
  handle('packing:working', (dbId: number) => { workingOn(dbId ?? 0); return true; });

  /*
   * Upozornění na telefon. Push přímo do vlastní aplikace by znamenal placený
   * účet u Applu, takže doručuje ntfy — POST na adresu s tajným názvem tématu.
   */
  // Hlídač v Supabase: pošta a chat i s vypnutým počítačem
  handle('hlidac:stav', () => hlidac.stav());
  handle('hlidac:nainstaluj', (token: string) => hlidac.nainstaluj(String(token ?? ''), text => emit('hlidac:krok', { text })));
  handle('hlidac:podklady', () => hlidac.podklady());
  handle('hlidac:propoj', () => hlidac.propoj());
  handle('hlidac:apns', (p: any) => hlidac.ulozApns({ p8: String(p?.p8 ?? ''), keyId: String(p?.keyId ?? ''), teamId: String(p?.teamId ?? '') }));
  handle('hlidac:vypni', () => hlidac.vypni());
  handle('hlidac:test', () => hlidac.zkusPush());

  handle('notify:topic', () => makeTopic());
  handle('notify:test', (server: string, topic: string) => notifyTest(server ?? '', topic ?? ''));
  handle('notify:chatSql', (server: string, topic: string) => chatWebhookSql(server ?? '', topic ?? ''));
  handle('packing:setDone', (dbId: number, value: boolean) => {
    setOrderDone(dbId, !!value);
    /* Štítek na pozadí — balí se dál, výsledek přijde událostí */
    if (value) void labelAfterPacking(dbId).catch(() => {});
  });
  handle('packing:reset', (dbId: number) => resetPacking(dbId));

  // Export zprávy do PDF
  handle('messages:exportPdf', async (fileName: string, html: string) => {
    const win = callerWindow();
    const res = await dialog.showSaveDialog(win!, {
      defaultPath: `${fileName.replace(/[/\\:*?"<>|]/g, '_').slice(0, 80) || 'zprava'}.pdf`,
      filters: [{ name: 'PDF', extensions: ['pdf'] }]
    });
    if (res.canceled || !res.filePath) return null;
    const w = new BrowserWindow({ show: false, webPreferences: { sandbox: true } });
    try {
      await w.loadURL('data:text/html;charset=utf-8,' + encodeURIComponent(html));
      const pdf = await w.webContents.printToPDF({ printBackground: true });
      fs.writeFileSync(res.filePath, pdf);
    } finally {
      w.destroy();
    }
    return res.filePath;
  });

  // Uložení obrázku z editoru (data URI → soubor pro CID přílohu)
  handle('files:saveTempImage', (name: string, base64: string) => {
    const dir = path.join(app.getPath('userData'), 'tmp-images');
    fs.mkdirSync(dir, { recursive: true });
    const p = path.join(dir, name.replace(/[/\\:*?"<>|]/g, '_'));
    fs.writeFileSync(p, Buffer.from(base64, 'base64'));
    return p;
  });
  handle('quota:get', (accountId) => getMailboxQuota(accountId));

  /* ---------- Katalog: varianty, zásoby, štítky ---------- */
  handle('catalog:detail', (code: string) => productDetail(code));
  handle('catalog:scan', (raw: string) => findByCode(raw));
  handle('catalog:suggest', (query: string, limit?: number) => suggestForStockin(query ?? '', limit ?? 8));
  handle('catalog:codes', (query: any) => productCodes(query ?? {}));
  handle('catalog:refreshStock', async () => {
    const out = await refreshStock();
    emit('products:changed', {});
    return out;
  });
  handle('catalog:stockAt', () => stockSyncedAt());
  /* Štítky z katalogu (labels:*) nahradilo okno Štítky produktů — stitky2:* (26. 12.) */

  /* ---------- Naskladnění ---------- */
  handle('stockin:list', () => listSessions());
  handle('stockin:create', (title?: string) => { const s = createSession(title ?? ''); emitStockin(); return s; });
  handle('stockin:open', (id: string) => ({ session: sessionOf(id), items: itemsOf(id) }));
  // „Právě dělám tohle" — druhé zařízení to má vědět hned, ne až po prvním pípnutí
  handle('stockin:working', (id: string) => { stockinWorkingOn(id ?? ''); return true; });
  handle('stockin:scan', (id: string, raw: string, qty?: number) => {
    const out = addScan(id, raw, qty ?? 1);
    if (out.added) emitStockin();
    return out;
  });
  handle('stockin:qty', (id: string, code: string, qty: number) => { setQty(id, code, qty); emitStockin(); return true; });
  handle('stockin:rename', (id: string, title: string, note?: string) => {
    renameSession(id, title, note ?? ''); emitStockin(); return true;
  });
  handle('stockin:delete', (id: string) => { deleteSession(id); emitStockin(); return true; });
  handle('stockin:plan', (id: string) => planOf(id));
  handle('stockin:sendWindow', (id: string) => sendViaWindow(id));
  handle('stockin:sendApi', (id: string) => sendViaApi(id));
  handle('stockin:apiCheck', () => apiCanWriteStock());
  handle('stockin:confirm', (id: string) => { confirmSent(id); return true; });

  /* ---------- Faktury hromadně ---------- */
  handle('invoices:setup', () => invoiceSetup());
  handle('invoices:saveSetup', (next: any) => saveInvoiceSetup(next ?? {}));
  handle('invoices:learn', () => learnInvoiceUrl());
  handle('invoices:login', () => openAdminLogin());
  handle('invoices:since', (days: number) => jobsSince(days ?? 7));
  handle('invoices:download', (codes: string[], vystup?: string) =>
    downloadInvoices(codes ?? [], { vystup: vystup === 'pdf' || vystup === 'tiskarna' ? vystup : undefined }));
  handle('invoices:zkusebni', async () => (await import('./invoices')).zkusebniFaktura());
  handle('invoices:detail', () => invoicesLastDetail());
  // Stahování dopředu: u tiskárny se nemá čekat na síť
  handle('invoices:prefetch', (codes: string[]) => prefetchInvoices(codes ?? []));
  handle('invoices:ready', (codes: string[]) => invoicesReady(codes ?? []));
  // Po opravě adresy je potřeba vyhodit, co se stáhlo tou starou
  handle('invoices:forget', (codes: string[]) => forgetInvoices(codes ?? []));

  /* ---------- PPL ---------- */
  handle('ppl:setup', () => pplSetup());
  handle('ppl:saveSetup', (next: any) => savePplSetup(next ?? {}));
  // Náhled: co se do souboru dostane a co se z výběru vynechá a proč
  handle('ppl:rows', (codes: string[]) => pplRows(codes ?? []));
  // `notes` jsou schválené poznámky: číslo objednávky a text, který má jít dopravci
  handle('ppl:export', (codes: string[], notes?: any[], ask?: boolean) => exportPpl(codes ?? [], ask !== false, notes ?? []));
  handle('ppl:import', (file: string) => openPplImport(file));
  /* PPL přes API (CPL): zásilky a štítky na pozadí */
  handle('ppl:apiNastaveni', () => pplapi.nastaveni());
  handle('ppl:apiUloz', (patch: any) => pplapi.ulozNastaveni(patch ?? {}));
  handle('ppl:apiVyzkouset', () => pplapi.vyzkouset());
  handle('ppl:apiOdeslat', (codes: string[], notes?: any[], start?: number) =>
    pplapi.odeslat(codes ?? [], notes ?? [], undefined, { start: Number(start) || undefined }));
  // Štítky PPL vystavuje jejich administrace — aplikace otevře ten správný seznam
  handle('ppl:labels', () => openPplLabels());
  /* Balíkovna přes API České pošty (B2B ZSKSService) */
  handle('balikovna:apiNastaveni', async () => (await import('./cpostapi')).nastaveni());
  handle('balikovna:apiUloz', async (patch: any) => (await import('./cpostapi')).ulozNastaveni(patch ?? {}));
  handle('balikovna:apiVyzkouset', async () => (await import('./cpostapi')).vyzkouset());
  handle('balikovna:apiOdeslat', async (codes: string[], notes?: any[], start?: number) =>
    (await import('./cpostapi')).odeslat(codes ?? [], notes ?? [], undefined, { start: Number(start) || undefined }));

  /* Sledovací čísla, stav zásilek, import do Upgates */
  handle('sledovani:seznam', async (dni?: number) => { const m = await import('./sledovani'); m.nactiCisla(); return m.seznam({ dni: Number(dni) || 45 }); });
  handle('sledovani:prehled', async () => (await import('./sledovani')).prehled());
  handle('sledovani:nastaveni', async () => (await import('./sledovani')).nastaveni());
  handle('sledovani:ulozNastaveni', async (patch: any) => (await import('./sledovani')).ulozNastaveni(patch ?? {}));
  handle('sledovani:zkontroluj', async (vyber?: { code: string; cislo: string }[]) =>
    (await import('./sledovani')).zkontroluj(Array.isArray(vyber) && vyber.length ? vyber : undefined));
  handle('sledovani:nastavCislo', async (code: string, cislo: string, dopravce?: string, puvodni?: string) =>
    (await import('./sledovani')).nastavRucne(String(code ?? ''), String(cislo ?? ''), String(dopravce ?? ''), String(puvodni ?? '')));
  handle('sledovani:odeber', async (code: string, cislo: string) => { (await import('./sledovani')).odeber(String(code), String(cislo)); return true; });
  handle('sledovani:doUpgates', async (kody?: string[]) => (await import('./sledovani')).doUpgates(Array.isArray(kody) && kody.length ? kody : undefined));
  handle('sledovani:csv', async (kody?: string[]) => {
    const m = await import('./sledovani');
    const radky = m.kExportu(Array.isArray(kody) && kody.length ? kody : undefined);
    if (!radky.length) return null;
    const n = m.nastaveni();
    const res = await dialog.showSaveDialog(callerWindow()!, {
      defaultPath: `upgates-sledovaci-cisla-${new Date().toISOString().slice(0, 10)}.csv`,
      filters: [{ name: 'CSV pro import objednávek v Upgates', extensions: ['csv'] }]
    });
    if (res.canceled || !res.filePath) return null;
    fs.writeFileSync(res.filePath, m.upgatesCsv(radky, n.menitStav ? n.stav : ''));
    return { soubor: res.filePath, pocet: radky.length };
  });

  /*
   * Poznámky zákazníka u vybraných objednávek. Modul se podle nich ptá,
   * jestli je do vývozu přidat, a ukazuje je i s číslem objednávky —
   * schvalovat cizí text naslepo nedává smysl.
   */
  handle('ship:notes', (codes: string[], carrier?: string) => {
    /*
     * Vzor dopravce zná nastavení, ne rozhraní. Ptá se tedy na „ppl" nebo
     * „balikovna" a překlad na vzor („PPL|ParcelBox…") zůstává na jednom
     * místě — kdyby si ho rozhraní drželo taky, rozešly by se.
     */
    const profile = carrier === 'ppl' ? pplSetup()
      : carrier === 'balikovna' ? balikovnaSetup()
        : carrier === 'packeta' ? packetaSetup()
          : null;
    /*
     * Limit délky jde ven spolu s poznámkami: rozhoduje o tom, jestli se
     * text dá poslat celý, nebo se musí ručně přepsat — a je u každého
     * dopravce jiný.
     */
    const limit = profile?.noteLimit ?? 100;
    const dopravce = carrier === 'packeta' ? 'zasilkovna' : carrier === 'ppl' || carrier === 'balikovna' ? carrier : '';
    return { limit, notes: orderNotes(codes ?? [], dopravce, limit) };
  });

  /* ---------- Zásilkovna ---------- */
  handle('packeta:setup', () => packetaSetup());
  handle('packeta:saveSetup', (next: any) => savePacketaSetup(next ?? {}));
  handle('packeta:test', () => testPacketa());
  handle('packeta:packets', (codes: string[]) => packetsFor(codes ?? []));
  handle('packeta:create', (codes: string[], notes?: any[]) =>
    createPackets(codes ?? [], notes ?? []));
  handle('packeta:labels', (codes: string[], volby?: { start?: number }) =>
    labelsPdf(codes ?? [], { start: Number(volby?.start) || undefined }));
  handle('packeta:formats', () => LABEL_FORMATS);
  handle('packeta:sendPrint', (codes: string[], notes?: any[]) => sendAndPrint(codes ?? [], notes ?? []));

  /* Tisk štítků — tiskárna, Bluetooth, historie */
  handle('tisk:nastaveni', () => tisk.nastaveni());
  handle('tisk:ulozNastaveni', (patch: any) => tisk.ulozNastaveni(patch ?? {}));
  handle('tisk:tiskarny', () => tisk.tiskarny());
  handle('tisk:porty', () => tisk.porty());
  handle('tisk:zkusebni', () => tisk.zkusebni());
  handle('tisk:bleHledej', () => tisk.bleHledej());
  handle('tisk:bleVyber', (id: string) => tisk.bleVyber(String(id ?? '')));
  handle('tisk:historie', () => tisk.posledni());
  handle('tisk:znovu', (id: string, start?: number) => tisk.znovu(String(id ?? ''), Number(start) || undefined));
  handle('tisk:ukaz', (id: string) => tisk.ukazVArchivu(String(id ?? '')));
  handle('tisk:zkusebniArch', (arch: string) => tisk.zkusebniArch(String(arch ?? '4xA6') as any));
  handle('tisk:nastavStart', (arch: string, start: number) => tisk.nastavStart(String(arch ?? '4xA6') as any, Number(start) || 1));
  /* Rozpoznání dopravců: druh dopravy z e-shopu → Zásilkovna, PPL, Balíkovna */
  handle('dopravci:seznam', () => dopravci.seznam());
  handle('dopravci:uloz', (nazev: string, p: any) => { dopravci.ulozPrirazeni(String(nazev ?? ''), p ?? null); return dopravci.seznam(); });
  handle('dopravci:upgates', async () => { const r = await dopravci.nactiZUpgates(); return { ...r, seznam: dopravci.seznam() }; });
  handle('dopravci:packeta', (obnovit?: boolean) => dopravci.packetaDopravci(!!obnovit));
  /* Štítky uložené u objednávek */
  handle('baleni:stavy', async (codes: string[]) => (await import('./baleniStav')).stavy(Array.isArray(codes) ? codes.map(String) : []));
  handle('stitky:stav', (codes: string[]) => stitky.stitkyPro(Array.isArray(codes) ? codes.map(String) : []));
  const kodyZ = (codes: unknown) => (Array.isArray(codes) ? codes : [codes]).map(c => String(c ?? '')).filter(Boolean);
  const volbyZ = (v: any) => ({
    start: Number(v?.start) || undefined, podat: !!v?.podat, podano: !!v?.podano,
    /* Schválené poznámky zákazníků pro štítek (Balení → Odeslat) */
    poznamky: Array.isArray(v?.poznamky) ? v.poznamky.filter((p: any) => p?.code && p?.text).map((p: any) => ({ code: String(p.code), text: String(p.text) })) : undefined
  });
  /* Plán odeslání: podle dopravce, způsob podání, co už je podané */
  handle('odeslani:stav', async () => (await import('./odeslani')).stavApi());
  handle('odeslani:plan', async (codes: string[]) => (await import('./odeslani')).plan(kodyZ(codes)));
  handle('stitky:tiskni', (codes: string[], volby?: any) => stitky.tiskniObjednavky(kodyZ(codes), volbyZ(volby)));
  /* Zásobník: štítky postupně načítat a vytisknout najednou */
  handle('stitky:doZasobniku', (codes: string[], volby?: any) => stitky.doZasobniku(kodyZ(codes), volbyZ(volby)));
  handle('stitky:zasobnik', () => stitky.zasobnik());
  handle('stitky:zeZasobniku', (codes: string[]) => { stitky.odeberZeZasobniku(kodyZ(codes)); return stitky.zasobnik(); });
  handle('stitky:vyprazdni', () => { stitky.vyprazdniZasobnik(); return stitky.zasobnik(); });
  handle('stitky:tiskniZasobnik', (volby?: any) => stitky.tiskniZasobnik({ start: Number(volby?.start) || undefined, kody: Array.isArray(volby?.kody) ? kodyZ(volby.kody) : undefined }));
  handle('stitky:ukaz', (code: string) => { const s = stitky.stitekPro(String(code ?? '')); if (s) shell.showItemInFolder(s.soubor); });
  handle('stitky:dopravce', (code: string) => stitky.dopravceObjednavky(String(code ?? '')));

  /* ---------- Balíkovna (Podání Online) ---------- */
  handle('balikovna:setup', () => balikovnaSetup());
  handle('balikovna:saveSetup', (next: any) => saveBalikovnaSetup(next ?? {}));
  handle('balikovna:fields', () => BAL_FIELDS);
  handle('balikovna:rows', (codes: string[]) => balikovnaRows(codes ?? []));
  handle('balikovna:export', (codes: string[], notes?: any[], ask?: boolean) =>
    exportBalikovna(codes ?? [], notes ?? [], ask !== false));

  /* Naučený postup v administraci dopravce — podání a štítky bez API */
  handle('postup:stav', (portal: string) => postup.stav(portal === 'cposta' ? 'cposta' : 'ppl'));
  handle('postup:naucit', (portal: string, file: string, codes?: string[]) =>
    postup.naucit(portal === 'cposta' ? 'cposta' : 'ppl', String(file ?? ''), Array.isArray(codes) ? codes.map(String) : []));
  handle('postup:podat', (portal: string, file: string, codes: string[]) =>
    postup.podat(portal === 'cposta' ? 'cposta' : 'ppl', String(file ?? ''), Array.isArray(codes) ? codes : []));
  handle('postup:zapomen', (portal: string, druh?: string) => postup.zapomen(portal === 'cposta' ? 'cposta' : 'ppl', druh === 'stitky' ? 'stitky' : 'podani'));
  handle('postup:zapnout', (portal: string, on: boolean) => postup.zapnout(portal === 'cposta' ? 'cposta' : 'ppl', !!on));
  handle('balikovna:open', () => openBalikovna());
  // Import se souborem: okno počká, až se objeví políčko na soubor, a vloží ho
  handle('balikovna:import', (file: string) => openBalikovnaImport(file));

  /* ---------- konvertor médií ---------- */
  handle('media:setup', () => media.mediaSetup());
  handle('media:saveSetup', (patch: any) => media.saveMediaSetup(patch ?? {}));
  /* Výběr souboru pro okno místo <input type="file"> (dialogy.ts) */
  handle('soubory:vyber', async (volby?: any) => (await import('./dialogy')).vyberSoubory(volby ?? {}));
  /* Štítky produktů (26. 12.): samostatné okno místo štítků v katalogu */
  handle('stitky2:nastaveni', async () => (await import('./stitkyProduktu')).nastaveni());
  handle('stitky2:ulozNastaveni', async (patch: any) => (await import('./stitkyProduktu')).ulozNastaveni(patch ?? {}));
  handle('stitky2:formaty', async () => (await import('./stitkyProduktu')).formaty());
  handle('stitky2:ulozFormat', async (f: any) => (await import('./stitkyProduktu')).ulozFormat(f ?? {}));
  handle('stitky2:smazFormat', async (id: string) => (await import('./stitkyProduktu')).smazFormat(String(id ?? '')));
  handle('stitky2:hledej', async (q: string) => (await import('./stitkyProduktu')).hledej(String(q ?? '')));
  handle('stitky2:radky', async (kody: string[]) => (await import('./stitkyProduktu')).radkyPro(Array.isArray(kody) ? kody.map(String) : []));
  handle('stitky2:naskladneni', async () => (await import('./stitkyProduktu')).naskladneni());
  handle('stitky2:zNaskladneni', async (id: string) => (await import('./stitkyProduktu')).zNaskladneni(String(id ?? '')));
  handle('stitky2:ulozene', async (filtr: any) => (await import('./stitkyProduktu')).ulozene(filtr ?? {}));
  handle('stitky2:uloz', async (v: any) => (await import('./stitkyProduktu')).ulozStitek(v ?? {}));
  handle('stitky2:smaz', async (id: string) => (await import('./stitkyProduktu')).smazStitek(String(id ?? '')));
  handle('stitky2:volne', async () => (await import('./stitkyProduktu')).volne());
  handle('stitky2:ulozVolny', async (v: any) => (await import('./stitkyProduktu')).ulozVolny(v ?? {}));
  handle('stitky2:smazVolny', async (id: string) => (await import('./stitkyProduktu')).smazVolny(String(id ?? '')));
  handle('stitky2:qr', async (kody: string[]) => (await import('./stitkyProduktu')).qrTexty(Array.isArray(kody) ? kody.map(String) : []));
  handle('stitky2:logo', async () => (await import('./stitkyProduktu')).logo());
  handle('stitky2:vybratLogo', async () => {
    const res = await dialog.showOpenDialog(callerWindow() as any, { properties: ['openFile'], filters: [{ name: 'Logo', extensions: ['png', 'svg', 'jpg', 'jpeg', 'webp'] }] });
    if (res.canceled || !res.filePaths[0]) return null;
    const m = await import('./stitkyProduktu');
    m.ulozNastaveni({ logoCesta: res.filePaths[0] });
    return m.logo();
  });
  handle('stitky2:tiskni', async (v: any) => (await import('./stitkyProduktu')).tiskni(v ?? {}));
  /* Výběr souborů z počítače: kde začne, kudy se otevírá, vyzkoušet, deník (26. 12.) */
  handle('soubory:nastaveni', async () => (await import('./dialogy')).vyberNastaveni());
  handle('soubory:ulozNastaveni', async (patch: any) => (await import('./dialogy')).ulozVyberNastaveni(patch ?? {}));
  handle('soubory:zacatek', async () => (await import('./dialogy')).vyberZacatek());
  handle('soubory:zkusit', async () => (await import('./dialogy')).zkusVyber());
  handle('soubory:denik', async () => {
    const { vyberNastaveni } = await import('./dialogy');
    const soubor = vyberNastaveni().denik;
    if (soubor && fs.existsSync(soubor)) shell.showItemInFolder(soubor);
    return soubor;
  });
  handle('media:pick', (kind?: string) => media.pickMedia(kind === 'image' || kind === 'video' ? kind : undefined));
  // Přetažené soubory: z okna přijdou jen cesty, zbytek se zjistí tady
  handle('media:add', (paths: string[]) => media.addMedia(paths ?? []));
  /*
   * Obsah souboru pro převod. Samotný převod obrázku dělá okno aplikace —
   * Chromium má v sobě kodér WebP, takže není potřeba nativní knihovna.
   */
  handle('media:read', (file: string) => media.readMedia(file));
  handle('media:write', (name: string, bytes: any) =>
    media.writeMedia(name, new Uint8Array(bytes)));
  handle('media:outDir', () => media.pickOutDir());
  handle('media:reveal', (file: string) => { media.revealMedia(file); return true; });
  handle('media:ffmpeg', () => media.findFfmpeg());
  handle('media:ffmpegPath', (value: string) => media.saveFfmpegPath(value ?? ''));
  handle('media:video', (file: string) => media.convertVideo(file));
  handle('media:stop', () => { media.stopVideo(); return true; });
  /*
   * Hlídané složky pro focení. Hlavní proces složku hlídá a hlásí novou
   * fotku; převod dělá okno, protože kodér WebP je v Chromiu.
   */
  handle('media:watches', () => media.watchFolders());
  handle('media:watchAdd', () => media.addWatchFolder());
  handle('media:watchSave', (id: string, patch: any) => media.saveWatchFolder(id, patch ?? {}));
  handle('media:watchRemove', (id: string) => media.removeWatchFolder(id));
  handle('media:watchNewest', (dir: string) => media.newestInFolder(dir));
  handle('media:watchLog', () => media.watchLog());
  handle('media:watchNote', (row: any) => media.noteWatched(row));
  handle('media:writeBeside', (source: string, subfolder: string, bytes: any) =>
    media.writeBeside(source, subfolder, new Uint8Array(bytes)));

  /*
   * Fotky produktů z e-shopu. Stažení a nahrání do administrace dělá hlavní
   * proces, převod do WebP okno — kodér je v Chromiu, stejně jako u zbytku
   * konvertoru.
   */
  /* Fotky produktů — knihovna po kódech (focení → Photoshop → web → e-shop) */
  handle('fotky:prehled', (q: any) => fotky.prehled(q ?? {}));
  handle('fotky:detail', (kod: string) => fotky.detail(String(kod ?? '')));
  handle('fotky:nahled', (soubor: string, sirka?: number) => fotky.nahled(String(soubor ?? ''), Number(sirka) || 320));
  handle('fotky:precti', (soubor: string) => fotky.precti(String(soubor ?? '')));
  handle('fotky:upravit', (kod: string, nazvy: any[]) => fotky.upravit(String(kod ?? ''), nazvy ?? []));
  handle('fotky:zapisWeb', (kod: string, zdroj: string, bytes: any) =>
    fotky.zapisWeb(String(kod ?? ''), String(zdroj ?? ''), new Uint8Array(bytes)));
  handle('fotky:poradi', (kod: string, poradi: string[], hlavni?: string) => fotky.poradiWebu(String(kod ?? ''), poradi ?? [], hlavni));
  handle('fotky:nahrat', (kod: string, nazvy?: string[]) => fotky.nahrat(String(kod ?? ''), nazvy));
  handle('fotky:oznacNahrane', (kod: string, nazvy: string[], nahrano: boolean) => fotky.oznacNahrane(String(kod ?? ''), nazvy ?? [], !!nahrano));
  handle('fotky:vyhodit', (kod: string, role: any, nazvy: string[]) => fotky.vyhodit(String(kod ?? ''), role, nazvy ?? []));
  handle('fotky:pridat', (kod: string, role: any, cesty: string[]) => fotky.pridat(String(kod ?? ''), role, cesty ?? []));
  handle('fotky:ukazat', (kod: string, role?: any) => { fotky.ukazat(String(kod ?? ''), role); return true; });
  handle('fotky:ukazatSoubor', (soubor: string) => { fotky.ukazatSoubor(String(soubor ?? '')); return true; });
  handle('fotky:nastaveni', () => fotky.nastaveni());
  handle('fotky:ulozNastaveni', (patch: any) => fotky.ulozNastaveni(patch ?? {}));
  handle('fotky:vybratKoren', async () => {
    const win = callerWindow();
    const res = await dialog.showOpenDialog(win!, { properties: ['openDirectory', 'createDirectory'] });
    if (res.canceled || !res.filePaths[0]) return fotky.nastaveni();
    return fotky.ulozNastaveni({ koren: res.filePaths[0] });
  });
  handle('fotky:vybratSoubory', async () => {
    const win = callerWindow();
    const res = await dialog.showOpenDialog(win!, { properties: ['openFile', 'multiSelections'],
      filters: [{ name: 'Fotky', extensions: ['jpg', 'jpeg', 'png', 'webp', 'tif', 'tiff', 'heic', 'psd', 'cr2', 'cr3', 'nef', 'arw', 'dng'] }] });
    return res.canceled ? [] : res.filePaths;
  });
  handle('fotky:photoshop', () => fotky.najdiPhotoshop());
  handle('fotky:zaloha', (kody?: string[]) => { void fotky.zalohovat(kody); return fotky.stavZalohy(); });
  handle('fotky:stavZalohy', () => fotky.stavZalohy());
  handle('fotky:zastavZalohu', () => { fotky.zastavZalohu(); return true; });
  handle('fotky:misto', () => fotky.misto());
  handle('fotky:autoZaloha', (zapnuto?: boolean) => {
    if (zapnuto !== undefined) fotky.nastavAutoZalohu(!!zapnuto);
    return fotky.autoZaloha();
  });
  handle('media:products', (q: any) => mediashop.mediaProducts(q ?? {}));
  handle('media:productStats', () => mediashop.mediaProductStats());
  handle('media:productFetch', (code: string, urls: string[]) =>
    mediashop.downloadProductImages(code, urls ?? []));
  handle('media:productSave', (code: string, name: string, bytes: any) =>
    mediashop.saveProductWebp(code, name, new Uint8Array(bytes)));
  handle('media:productUpload', (code: string, files: string[]) =>
    mediashop.uploadProductImages(code, files ?? []));
  handle('media:productReveal', (code: string) => { mediashop.revealProduct(code); return true; });
  // Vlastní nastavení převodu u jednoho produktu; `null` vrací platnost obecnému
  handle('media:productSetup', (code: string) => mediashop.productSetup(code));
  handle('media:productSetupSave', (code: string, value: any) =>
    mediashop.saveProductSetup(code, value ?? null));

  /* ---------- focení ---------- */
  /*
   * Fotoaparát obsluhuje hlavní proces, protože jen ten smí spustit gphoto2
   * a držet s tělem otevřenou USB relaci. Okno dostává hotové snímky náhledu
   * jako bajty a posílá zpátky to, co samo vyrobí — převod do WebP a korekce
   * barev dělá plátno v Chromiu, stejně jako u konvertoru médií.
   */
  handle('shoot:state', () => shoot.shootState());
  handle('shoot:setup', (patch: any) => shoot.saveShootSetup(patch ?? {}));
  handle('shoot:scan', () => shoot.scanCameras());
  handle('shoot:connect', (port: string, model: string) => shoot.connect(port ?? '', model ?? ''));
  // Po otevření okna: najít tělo a známé rovnou připojit včetně náhledu
  handle('shoot:auto', () => shoot.autoConnect());
  handle('shoot:disconnect', () => shoot.disconnect());
  // Spojení spadlo uprostřed focení — navázat znovu bez proklikávání nastavení
  handle('shoot:reconnect', () => shoot.reconnect());
  // Protokol posledních příkazů; k poslání, když se něco pokazí
  handle('shoot:log', () => shoot.cameraLog());
  handle('shoot:gphotoPath', (value: string) => shoot.saveGphotoPath(value ?? ''));
  handle('shoot:live', (on: boolean) => (on ? shoot.startLive() : shoot.stopLive()));
  handle('shoot:settings', (force: boolean) => shoot.loadSettings(!!force));
  handle('shoot:setting', (settingPath: string) => shoot.readSetting(settingPath ?? ''));
  handle('shoot:setSetting', (settingPath: string, value: string) =>
    shoot.setCameraSetting(settingPath ?? '', value ?? ''));
  handle('shoot:focus', () => shoot.autofocus());
  handle('shoot:capture', (id: string) => shoot.capture(id ?? ''));

  handle('shoot:shoots', () => shoot.listShoots());
  handle('shoot:shoot', (id: string) => shoot.getShoot(id ?? ''));
  handle('shoot:new', (name: string, folder: string) => shoot.newShoot(name ?? '', folder ?? ''));
  handle('shoot:save', (id: string, patch: any) => shoot.saveShoot(id ?? '', patch ?? {}));
  handle('shoot:deleteShoot', (id: string) => shoot.deleteShoot(id ?? ''));
  handle('shoot:photos', (id: string) => shoot.listPhotos(id ?? ''));
  handle('shoot:savePhoto', (id: string, patch: any) => shoot.savePhoto(id ?? '', patch ?? {}));
  // Vyřazený snímek jde do koše systému, ne do nenávratna
  handle('shoot:dropPhoto', (id: string, alsoFile: boolean) =>
    shoot.removePhoto(id ?? '', alsoFile !== false));
  handle('shoot:bytes', (id: string, ext: string, bytes: any, beside: string) =>
    shoot.savePhotoBytes(id ?? '', ext ?? 'webp', new Uint8Array(bytes), beside ?? ''));
  handle('shoot:read', (file: string) => shoot.readFile(file ?? ''));
  // Náhled pro okno: u RAW se vytáhne JPEG, který do něj uložil fotoaparát
  handle('shoot:view', (file: string) => shoot.viewableFile(file ?? ''));
  handle('shoot:folder', (id: string) => shoot.pickFolder(id ?? ''));
  handle('shoot:ghost', () => shoot.pickGhost());
  handle('shoot:reveal', (file: string) => { shoot.reveal(file ?? ''); return true; });
  handle('shoot:openFolder', (id: string) => shoot.openFolder(id ?? ''));
  /*
   * Focení běží ve vlastním okně, aby se u něj dala vyřizovat pošta. Otevírá
   * se odsud, protože okno smí vytvořit jen hlavní proces. Stejnou cestou
   * dnes jdou i ostatní nástroje — kanály `tool:` níž.
   */
  handle('shoot:window', () => openToolWindow('shoot'));
  handle('shoot:windowOpen', () => toolWindowOpen('shoot'));
  handle('shoot:closeWindow', () => closeToolWindow('shoot'));
  /*
   * Velká obrazovka u stolu s fotoaparátem. Na ní je přes celou plochu
   * jedna věc — náhled nebo mřížka — a v okně aplikace ta druhá. Bez
   * druhého monitoru se nic nemění: okno zůstává, jak bylo.
   */
  handle('shoot:screens', () => bigscreen.screens());
  handle('shoot:secondState', () => bigscreen.secondSetup());
  handle('shoot:openSecond', (displayId: number, mode: any) =>
    bigscreen.openSecond(Number(displayId) || 0, mode === 'grid' ? 'grid' : 'live'));
  handle('shoot:closeSecond', () => bigscreen.closeSecond());
  handle('shoot:setSecond', (patch: any) => bigscreen.setSecond(patch ?? {}));
  // Které focení je otevřené — obě okna musí ukazovat totéž
  handle('shoot:current', (id?: string) => shoot.currentShoot(id));

  /* ---------- okna nástrojů ---------- */
  /*
   * Každý nástroj z nabídky Funkce má vlastní okno. Otevřít ho smí jen
   * hlavní proces; rozhraní odsud jen řekne který a případně na co se má
   * okno rovnou podívat.
   */
  handle('tool:open', (id: string, arg?: string) => openToolWindow(String(id ?? ''), String(arg ?? '')));
  handle('tool:close', (id: string) => closeToolWindow(String(id ?? '')));
  handle('tool:open?', (id: string) => toolWindowOpen(String(id ?? '')));
  handle('tool:list', () => openTools());
  handle('tool:arg', (id: string) => takeToolArg(String(id ?? '')));
  /*
   * Skok do pošty nebo chatu z okna nástroje. Přehled dne i balení odkazují
   * na zprávu, které se věc týká — ta je ale v hlavním okně, takže se musí
   * vytáhnout dopředu a teprve pak se mu řekne, co otevřít.
   */
  handle('tool:goto', (kind: any, id: string) => {
    const kinds = ['message', 'chat', 'mail', 'settings'];
    return gotoInMain(kinds.includes(kind) ? kind : 'message', String(id ?? ''));
  });

  /* ---------- texty na webu ---------- */
  /*
   * Reklamy (fáze 1): jen čtení. Stažení z Google Ads, zisk z objednávek,
   * segmenty produktů a doplňkový feed — do účtů se nic nezapisuje.
   */
  // Trezor sdíleného nastavení: heslo se zadává na každém Macu jednou
  handle('vault:status', () => vaultStatus());
  handle('vault:set', (pass: string) => setVaultPassphrase(String(pass ?? '')));
  handle('vault:forget', () => forgetVaultPassphrase());
  handle('vault:reveal', () => revealVaultPassphrase());

  // Zdroj objednávek: odkud přišel zákazník (GA4 + měřicí skript na e-shopu)
  handle('zdroje:prehled', (days: number, market: string) => zdroje.prehled(Number(days) || 30, String(market || 'all')));
  handle('zdroje:objednavka', (code: string, market?: string) => zdroje.zdrojObjednavky(String(code ?? ''), String(market || 'cz')));
  handle('zdroje:obnov', async () => { await zdroje.obnov(true); return zdroje.stav(); });
  handle('zdroje:nastaveni', () => zdroje.nastaveni());
  handle('zdroje:uloz', (co: any) => zdroje.ulozNastaveni({
    url: typeof co?.url === 'string' ? co.url : undefined,
    anonKey: typeof co?.anonKey === 'string' ? co.anonKey : undefined,
    tajny: typeof co?.tajny === 'string' ? co.tajny : undefined
  }));
  handle('zdroje:over', () => zdroje.overMereni());
  handle('ads:status', () => ads.status());
  // Trh: 'all' = všechny sledované dohromady, jinak cz / sk / en
  handle('ads:overview', (days: number, market?: string) => ads.overview(Number(days) || 30, String(market || 'all')));
  handle('ads:campaigns', (days: number, market?: string) => ads.campaigns(Number(days) || 30, String(market || 'all')));
  handle('ads:products', (days: number, market?: string) => ads.products(Number(days) || 30, String(market || 'all')));
  handle('ads:ship', () => ads.shipMethods());
  handle('ads:config', (patch: any) => ads.saveConfig(patch ?? {}));
  handle('ads:connect', (clientId: string, secret?: string) => ads.connectGoogle(String(clientId ?? ''), secret));
  handle('ads:disconnect', () => ads.disconnectGoogle());
  handle('ads:service', (json: string) => ads.connectService(String(json ?? '')));
  handle('ads:customers', () => ads.googleCustomers());
  handle('ads:fetch', (days?: number) => ads.fetchAll(days ? Number(days) : undefined));
  handle('ads:sklik', (token: string, userId: string) => ads.connectSklik(String(token ?? ''), String(userId ?? '')));
  handle('ads:sklikOff', () => ads.disconnectSklik());
  handle('ads:metaConnect', (token: string) => ads.metaConnect(String(token ?? '')));
  handle('ads:metaUse', (account: any, market: string) => ads.metaUse(account, String(market || 'cz')));
  handle('ads:metaOff', () => ads.disconnectMeta());
  handle('ads:autopilotResume', () => ads.resumeAutopilot());
  handle('ads:report', (kind: string, offset: number, market?: string) =>
    adsReport.report(kind === 'month' ? 'month' : 'week', Number(offset) || 0, String(market || 'all')));
  handle('ads:reportSummary', (kind: string, offset: number, market?: string) =>
    adsReport.reportSummary(kind === 'month' ? 'month' : 'week', Number(offset) || 0, String(market || 'all')));
  handle('ads:reportPdf', (kind: string, offset: number, market?: string) =>
    adsReportPdf(adsReport.report(kind === 'month' ? 'month' : 'week', Number(offset) || 0, String(market || 'all'))));
  handle('ads:newCampaign', (market: string) => ads.proposeSegmentCampaign(String(market || 'cz')));
  handle('ads:seasons', (market?: string) => ads.seasons(String(market || 'all')));
  handle('ads:seasonPlan', (eventId: string, save?: boolean, market?: string) =>
    ads.seasonPlan(String(eventId ?? ''), !!save, String(market || 'all')));
  handle('ads:seasonDrop', (eventId: string) => ads.dropSeasonPlan(String(eventId ?? '')));
  handle('ads:ask', (chatId: string | null, question: string, market?: string) =>
    adsAdvisor.ask(chatId ? String(chatId) : null, String(question ?? ''), String(market || 'all')));
  handle('ads:chats', () => adsChats.listChats());
  handle('ads:chat', (id: string) => adsChats.getChat(String(id ?? '')));
  handle('ads:chatDelete', (id: string) => { adsChats.deleteChat(String(id ?? '')); return adsChats.listChats(); });
  handle('ads:chatRename', (id: string, title: string) => { adsChats.renameChat(String(id ?? ''), String(title ?? '')); return adsChats.listChats(); });
  handle('ads:feed', () => ads.publishFeed());
  // Fáze 2: návrhy změn — zápis do účtu jen po kliknutí na Použít
  handle('ads:proposals', () => ads.proposals());
  handle('ads:engine', () => ads.runEngine());
  handle('ads:apply', (id: string) => ads.applyProposal(String(id ?? '')));
  handle('ads:decide', (id: string, decision: string) => {
    const ok = ['approve', 'dismiss', 'snooze', 'never', 'reopen'];
    if (!ok.includes(decision)) throw new Error('Neznámé rozhodnutí.');
    return ads.decideProposal(String(id ?? ''), decision as any);
  });
  handle('ads:revert', (id: string) => ads.revertChange(String(id ?? '')));
  // Plány kampaní z poradce a publika
  handle('ads:plans', () => ads.plansList());
  handle('ads:plan', (id: string) => ads.planGet(String(id ?? '')));
  handle('ads:planApprove', (id: string) => ads.planApprove(String(id ?? '')));
  handle('ads:planUpdate', (id: string, patch: any) => ads.planUpdate(String(id ?? ''), patch && typeof patch === 'object' ? patch : {}));
  handle('ads:planCancel', (id: string) => ads.planCancel(String(id ?? '')));
  handle('ads:audiences', () => ads.audiencesOverview());
  handle('ads:mergado', () => adsMergado.mergadoConfig());
  handle('ads:mergadoConnect', (token: string, shopId: string) => adsMergado.pripoj(String(token ?? ''), String(shopId ?? '')));
  handle('ads:mergadoProjects', () => adsMergado.prehled());
  handle('ads:audienceCreate', (system: string, kind: string) =>
    ads.audienceCreate((['ga4', 'meta', 'sklik'].includes(system) ? system : 'ga4') as any, String(kind ?? 'cart') as any));

  /* Modely AI: která úloha jaký model, a novější verze (modely.ts) */
  handle('modely:stav', async () => (await import('./modely')).stav());
  handle('modely:nastav', async (uloha: string, model: string) => (await import('./modely')).nastav(String(uloha ?? ''), String(model ?? '')));
  handle('modely:zkontroluj', async () => (await import('./modely')).zkontroluj(false));
  handle('modely:odloz', async (uloha: string, model: string) => (await import('./modely')).odloz(String(uloha ?? ''), String(model ?? '')));
  handle('modely:videno', async () => (await import('./modely')).videno());
  handle('webtexts:state', () => webtexts.webTextsState());
  // Otevření modulu se ptá webu — pravda je ve vystaveném souboru
  handle('webtexts:load', () => webtexts.loadWebTexts());
  handle('webtexts:save', (plan: any) => webtexts.saveWebPlan(plan));
  handle('webtexts:delete', (id: string) => webtexts.deleteWebPlan(id));
  handle('webtexts:toggle', (id: string, off: boolean) => webtexts.toggleWebPlan(id, !!off));
  // Co se s plánovanou změnou pere o tentýž čas — ptá se rozhraní při psaní
  handle('webtexts:clashes', (plan: any) => webtexts.webClashes(plan));
  handle('webtexts:shorten', (id: string, ids: string[]) => webtexts.shortenWebPlans(id, ids ?? []));
  // Překlad rozepsaných textů do slovenštiny a angličtiny naráz
  handle('webtexts:translate', (texts: string[]) => webtexts.translateWeb(texts ?? []));
  /*
   * Adresa odkazu v liště pro slovenský a anglický web. Tytéž stránky mají
   * v každém trhu jiný slug, takže se adresa nepřekládá, ale dohledává —
   * stejnou cestou jako u bannerů (přepínač jazyků na stránce, pak mapa).
   */
  handle('webtexts:href', (cz: string) => banners.resolveHref(String(cz ?? '')));
  // Vánoční garance je celoroční nastavení, ne naplánovaná změna
  handle('webtexts:season', (next: any) => webtexts.saveWebSeason(next ?? {}));
  /* Odznaky u dopravců v košíku */
  handle('webtexts:saveBadge', (badge: any) => webtexts.saveWebBadge(badge ?? {}));
  handle('webtexts:deleteBadge', (id: string) => webtexts.deleteWebBadge(id));
  handle('webtexts:toggleBadge', (id: string, off: boolean) => webtexts.toggleWebBadge(id, !!off));
  handle('webtexts:carriers', (list: any[]) => webtexts.saveWebCarriers(list ?? []));
  handle('webtexts:carriersFromPage', (html: string) => webtexts.carriersFromPage(String(html ?? '')));
  handle('webtexts:carriersFromAdmin', () => webtexts.carriersFromAdmin());
  handle('webtexts:publish', () => webtexts.publishWebTexts());
  handle('webtexts:config', (next: any) => webtexts.saveWebTextsConfig(next ?? {}));

  /* ---------- zkušební kabina: jak produkty vypadají na modelu ---------- */
  handle('zk:prehled', () => zkusebna.prehled());
  handle('zk:vrstvy', (postava: string) => zkusebna.vrstvyPostavy(String(postava ?? '')));
  handle('zk:kroky', (postava: string) => zkusebna.krokyPostavy(String(postava ?? '')));
  // Generování stojí peníze, proto zvlášť postava, zvlášť jedna vrstva, zvlášť celá sada
  handle('zk:generuj-postavu', (postava: string) => zkusebna.generujPostavu(String(postava ?? '')));
  handle('zk:generuj-vrstvu', (postava: string, typ: string, varianta: string) =>
    zkusebna.generujVrstvu(String(postava ?? ''), typ as any, String(varianta ?? '')));
  handle('zk:generuj-vse', (postava: string, jenChybejici: boolean, rozsah?: string) =>
    zkusebna.generujVse(String(postava ?? ''), jenChybejici !== false,
      rozsah === 'vse' ? 'vse' : 'zakladni'));
  // Zástupná kresba: kabina jde zkoušet dřív, než se zaplatí první obrázek
  handle('zk:ukazka', (postava: string) => zkusebna.postavUkazku(String(postava ?? '')));
  handle('zk:ukazka-vse', () => zkusebna.postavUkazkuVse());
  handle('zk:schval', (postava: string, typ: string, varianta: string, ano: boolean) =>
    zkusebna.schval(String(postava ?? ''), typ as any, String(varianta ?? ''), !!ano));
  handle('zk:zadani', (klic: string, text: string) => zkusebna.ulozZadani(String(klic ?? ''), String(text ?? '')));
  handle('zk:zadani-zpet', (klic: string) => zkusebna.zadaniZpet(String(klic ?? '')));
  handle('zk:nastaveni', () => zkusebna.nastaveni());
  handle('zk:nastav', (co: any) => zkusebna.nastav(co ?? {}));
  handle('zk:kontakt', (co: any) => zkusebna.ulozKontakt(co ?? {}));
  handle('zk:katalog', (sAi: boolean, sBarvami: boolean) =>
    zkusebna.projdiKatalog(sAi !== false, sBarvami !== false, krok => emit('zk:katalog-krok', krok)));
  // AI pozná, co je na fotce produktu (sada kšandy + motýlek…), a vezme látku každého kusu
  handle('zk:rozpoznej', (kod: string) => zkusebna.rozpoznejProdukt(String(kod ?? '')));
  // Produkt vykreslený na modelu celý (AI podle fotky, šablona jako vodítko)
  handle('zk:vykresleni', () => zkusebna.vykresleni.prehled());
  handle('zk:vykresleni-odhad', (rozsah: string) => zkusebna.vykresleni.odhad(rozsah === 'vse' ? 'vse' : 'chybi'));
  handle('zk:vykresli', (rozsah: string, kody?: string[], bezAi?: boolean) =>
    zkusebna.vykresleni.vykresliVse(rozsah === 'vse' ? 'vse' : 'chybi', krok => emit('zk:katalog-krok', krok),
      Array.isArray(kody) && kody.length ? kody.map(String) : undefined, bezAi === true));
  handle('zk:vykresleni-stav', (kod: string, cast: number, postava: string, stav: string) =>
    zkusebna.vykresleni.nastavStav(String(kod ?? ''), Number(cast ?? -1), String(postava ?? ''),
      stav === 'zamitnuto' ? 'zamitnuto' : stav === 'schvaleno' ? 'schvaleno' : 'hotovo'));
  // Realistické šablony: tvar a světlo od AI jednou za postavu, látka dál z fotky
  handle('zk:realisticka', (postava: string, typ: string, varianta: string) =>
    zkusebna.realisticke.zrealistuj(String(postava ?? ''), String(typ ?? '') as any, String(varianta ?? '')));
  handle('zk:realisticka-navrh', (postava: string, typ: string, varianta: string, co: string) => {
    if (co === 'pouzij') zkusebna.realisticke.pouzijNavrh(String(postava ?? ''), String(typ ?? '') as any, String(varianta ?? ''));
    else zkusebna.realisticke.zahodNavrh(String(postava ?? ''), String(typ ?? '') as any, String(varianta ?? ''));
  });
  handle('zk:realisticke-odhad', (postava?: string) => zkusebna.realisticke.odhad(postava ? String(postava) : undefined));
  handle('zk:realisticke-vse', (postava?: string) =>
    zkusebna.realisticke.zrealistujVse(postava ? String(postava) : undefined, krok => emit('zk:katalog-krok', krok)));
  // Revize podkladů: ZIP se vším, z čeho se model skládá, a zpětné načtení úprav
  handle('zk:revize-export', async (moznosti: any) => {
    const res = await dialog.showSaveDialog(callerWindow()!, {
      defaultPath: path.join(app.getPath('downloads'),
        `kabina-podklady-${new Date().toISOString().slice(0, 10)}.zip`),
      filters: [{ name: 'ZIP', extensions: ['zip'] }]
    });
    if (res.canceled || !res.filePath) return null;
    return zkusebna.revize.exportuj(res.filePath, {
      postavy: Array.isArray(moznosti?.postavy) ? moznosti.postavy.map(String) : [],
      fotky: moznosti?.fotky !== false
    });
  });
  handle('zk:revize-import', async () => {
    const res = await dialog.showOpenDialog(callerWindow()!, {
      properties: ['openFile'],
      filters: [{ name: 'ZIP', extensions: ['zip'] }]
    });
    if (res.canceled || !res.filePaths?.[0]) return null;
    return zkusebna.revize.importuj(res.filePaths[0]);
  });
  handle('zk:rozpoznej-vse', (rozsah: string, kody?: string[]) =>
    zkusebna.rozpoznejProdukty(rozsah === 'vse' ? 'vse' : rozsah === 'nove' ? 'nove' : 'sady', krok => emit('zk:katalog-krok', krok),
      Array.isArray(kody) && kody.length ? kody.map(String) : undefined));
  handle('zk:k-priprave', () => zkusebna.kPriprave());
  handle('zk:fronta', () => zkusebna.fronta());
  handle('zk:schval-produkt', (kod: string, co: string) =>
    zkusebna.schvalProdukt(String(kod ?? ''), co === 'zamitnout' ? 'zamitnout' : co === 'zrusit' ? 'zrusit' : 'schvalit'));
  handle('zk:soubezne', (n?: number) => zkusebna.vykresleni.soubezne(typeof n === 'number' ? n : undefined));
  handle('zk:produkt-detail', (kod: string) => zkusebna.produktDetail(String(kod ?? '')));
  handle('zk:poznamka', (kod: string, text: string) => zkusebna.ulozPoznamku(String(kod ?? ''), String(text ?? '')));
  handle('zk:zpusob', (kod: string, z: string) => zkusebna.ulozZpusob(String(kod ?? ''), String(z ?? '')));
  handle('zk:veky', (kod: string, volba: string) => zkusebna.ulozVeky(String(kod ?? ''), String(volba ?? '')));
  handle('zk:jen-schvalene', (hodnota?: boolean) => zkusebna.jenSchvalene(typeof hodnota === 'boolean' ? hodnota : undefined));
  // Produkt na modelu pro schvalování — složený v aplikaci, nic nestojí
  handle('zk:nahled-produktu', (kod: string, postava?: string, vyska?: number) =>
    zkusebna.vykresleni.nahledProduktu(String(kod ?? ''), postava ? String(postava) : undefined, Number(vyska) || undefined));
  handle('zk:produkty', (limit: number) => zkusebna.produktyPrehled(Number(limit) || 300));
  handle('zk:produkt', (kod: string, co: any) => zkusebna.upravProdukt(String(kod ?? ''), co ?? {}));
  // Fotka pro kabinu od člověka (vzor, detail) — má přednost před fotkami z e-shopu
  // Schválenou kresbu přizpůsobit nové šabloně (ručně, bez kreslení)
  // Prodej z kabiny: sleva za kusy, doprava zdarma, vzhled e-mailem a připomínky (Resend)
  handle('zk:prodej', () => kabinaProdej.stav());
  handle('zk:prodej-uloz', (co: any) => kabinaProdej.ulozProdej(co ?? {}));
  handle('zk:prodej-resend', (klic: string) => { kabinaProdej.ulozResend(String(klic ?? '')); return kabinaProdej.stav(); });
  handle('zk:prodej-supabase', (co: any) => { zdroje.ulozNastaveni({ url: co?.url, anonKey: co?.anonKey, tajny: co?.tajny }); return kabinaProdej.stav(); });
  handle('zk:prodej-zpracuj', async () => { const r = await kabinaProdej.zpracuj(); return { ...r, stav: await kabinaProdej.stav() }; });
  handle('zk:prodej-test', (komu: string, krok: number, jazyk: string) =>
    kabinaProdej.posliZkusebni(String(komu ?? '').trim(), Number(krok) || 0, (['cz', 'sk', 'en'].includes(jazyk) ? jazyk : 'cz') as any));
  handle('zk:prizpusobit', (kod: string) => zkusebna.vykresleni.prizpusobProdukt(String(kod ?? '')));
  handle('zk:prizpusobit-vse', () => zkusebna.vykresleni.prizpusobVse());
  handle('zk:fotka-pridat', (kod: string, data: string) => zkusebna.pridejFotku(String(kod ?? ''), String(data ?? '')));
  handle('zk:fotka-smazat', (kod: string, id: string) => zkusebna.smazFotku(String(kod ?? ''), String(id ?? '')));
  // Kontrola AI u už vykreslených (bez nového kreslení)
  handle('zk:kontrola-ai', (kody?: string[]) =>
    zkusebna.zkontrolujAi(Array.isArray(kody) ? kody.map(String) : [], krok => emit('zk:katalog-krok', krok)));
  handle('zk:latka', (kod: string, cast: number, data: string) =>
    zkusebna.nahrajLatku(String(kod ?? ''), Number(cast ?? -1), String(data ?? '')));
  // Náhled běží na tomtéž skriptu, který se vkládá do e-shopu
  handle('zk:nahled', () => zkusebna.nahledKabiny());
  handle('zk:vzhledy', () => zkusebna.vzhledy());
  handle('zk:vzhled-uloz', (id: string, nazev: string, text: string) =>
    zkusebna.ulozVzhled(String(id ?? ''), String(nazev ?? ''), String(text ?? '')));
  handle('zk:vzhled-smaz', (id: string) => zkusebna.smazVzhled(String(id ?? '')));
  // Vystavení trvá minuty a nahrává stovky souborů — okno musí vidět, kde to je
  handle('zk:vystav', () => zkusebna.vystav(krok => emit('zk:vystav-krok', krok)));
  handle('zk:zavadec', () => zkusebna.zavadec());
  // Synchronizace kabiny mezi počítači (soukromý kbelík v Supabase)
  handle('zk:sync', () => zkusebna.synchronizuj(emit, true));
  handle('zk:sync-stav', () => zkusebna.syncStav());
  handle('zk:sync-zapni', (zapnout: boolean) => zkusebna.zapniSync(!!zapnout));
  handle('zk:zkouska', () => zkusebna.vyzkousejModel());
  handle('zk:kotvy', (postava: string, velky?: boolean) => zkusebna.kotvy(String(postava ?? ''), !!velky));
  handle('zk:kotvy-uloz', (postava: string, rucne: any, velky?: boolean) =>
    zkusebna.ulozKotvy(String(postava ?? ''), rucne ?? null, !!velky));
  handle('zk:kotvy-zive', (postava: string, docasne: any, velky?: boolean) =>
    zkusebna.kotvyZive(String(postava ?? ''), docasne && typeof docasne === 'object' ? docasne : {}, !!velky));
  handle('zk:kotvy-vyrobek', (postava: string, kod: string, velky?: boolean) =>
    zkusebna.vyrobekVEditoru(String(postava ?? ''), String(kod ?? ''), !!velky));
  handle('zk:orez-kapesnicku', (postava: string, cara: any) =>
    zkusebna.ulozOrezKapesnicku(String(postava ?? ''), Array.isArray(cara) && cara.length === 4 ? cara.map(Number) as [number, number, number, number] : null));

  /* ---------- bannery na úvodní stránce ---------- */
  handle('banners:state', () => banners.bannersState());
  // Otevření okna se ptá webu — pravda je ve vystaveném souboru, ne tady
  handle('banners:load', () => banners.loadBanners());
  handle('banners:save', (set: any) => banners.saveSet(set));
  handle('banners:delete', (id: string) => banners.deleteSet(id));
  // Nová kampaň bývá „jako ta minulá, ale jiné texty" — kopie je vypnutá
  handle('banners:copy', (id: string) => banners.copySet(id));
  handle('banners:toggle', (id: string, off: boolean) => banners.toggleSet(id, !!off));
  handle('banners:clashes', (set: any) => banners.bannerClashes(set));
  handle('banners:shorten', (id: string, ids: string[]) => banners.shortenSets(id, ids ?? []));
  // Texty modelem, odkazy mapou adres — uhodnutý slovenský odkaz vede na 404
  handle('banners:translate', (set: any, scope?: any) => banners.translateSet(set, scope ?? {}));
  handle('banners:href', (cz: string) => banners.resolveHref(String(cz ?? '')));
  // Která sada se zapeče do skriptu v šabloně e-shopu
  handle('banners:fallback', (id: string) => banners.setFallback(String(id ?? '')));
  handle('banners:upload', (name: string, bytes: number[]) =>
    banners.uploadImage(String(name ?? ''), bytes ?? []));
  handle('banners:video', (name: string, bytes: number[] | Uint8Array) =>
    banners.uploadVideo(String(name ?? ''), bytes ?? []));
  // Kolikrát byl který banner vidět a kolikrát se z něj kliklo — z Google Analytics
  handle('banners:stats', (days?: number, force?: boolean) => ga4Banners(Number(days) || 28, force === true));
  handle('banners:icon', (label: string, hint: string) =>
    iconIdeas(String(label ?? ''), String(hint ?? '')));
  // Náhled spouští tentýž skript jako e-shop, jen s rozepsanou sadou uvnitř
  handle('banners:preview', (set: any, lang: string) => banners.previewUrl(set, lang));
  handle('banners:publish', () => banners.publishBanners());
  /* Odložené sady: šablona pro příští rok i záloha, která přežije počítač */
  handle('banners:templates', () => banners.listTemplates());
  handle('banners:template-save', (set: any, name: string) =>
    banners.saveTemplate(set, String(name ?? '')));
  handle('banners:template-drop', (id: string) => banners.dropTemplate(String(id ?? '')));
  handle('banners:template-use', (id: string) => banners.useTemplate(String(id ?? '')));
  handle('banners:template-export', () => banners.exportTemplates());
  handle('banners:template-import', (text: string) => banners.importTemplates(String(text ?? '')));

  /* ---------- přihlášení do cizích administrací ---------- */
  handle('logins:list', () => portalLogins());
  handle('logins:save', (id: any, next: any) => savePortalLogin(id, next ?? {}));

  /*
   * Čtečka kódů fotoaparátem je jen na telefonu — na počítači je čtečka
   * klávesnicová a kódy padají rovnou do pole. Kanály tu přesto jsou, aby
   * rozhraní bylo v obou obalech stejné a nemuselo se ptát, kde běží.
   */
  handle('scan:available', () => false);
  handle('scan:start', () => {
    throw new Error('Čtení kódů fotoaparátem funguje v aplikaci na telefonu. '
      + 'Tady stačí načíst kód čtečkou do pole — chová se jako klávesnice.');
  });
  handle('scan:stop', () => true);
  handle('scan:feedback', () => true);
  handle('scan:count', () => true);
  /* Úklid schránky: najít staré velké zprávy a stáhnout je k sobě ze serveru */
  handle('mail:cleanupScan', (accountId: number, olderThanDays: number, minSizeKb: number) =>
    scanOld(accountId, olderThanDays ?? 365, minSizeKb ?? 0));
  handle('mail:cleanupRun', (accountId: number, items: any[]) => freeUp(accountId, items ?? []));
  /**
   * Otevření odkazu mimo aplikaci.
   *
   * Schémata jsou vyjmenovaná schválně: `shell.openExternal` umí spustit i
   * `file:` nebo vlastní schéma nějaké nainstalované aplikace, takže
   * cokoli, co by se sem dostalo ze stránky, by mohlo spustit program.
   * `tel:` je tu kvůli volání zákazníkovi, `mailto:` kvůli odkazům
   * v článcích.
   */
  handle('shell:openUrl', (url: string) => {
    if (typeof url !== 'string') return false;
    if (!/^(https:\/\/|tel:|mailto:)/i.test(url)) return false;
    shell.openExternal(url);
    return true;
  });
  handle('ai:summarize', (dbId) => summarize(dbId));
  handle('ai:reply', (req) => generateReply(req));
  handle('ai:improve', (text, mode) => improveText(text, mode));
  handle('ai:translateIncoming', (dbId) => translateIncoming(dbId));
  handle('ai:translateText', (text, lang) => translateText(text, lang));

  // Soubory
  handle('files:openAttachment', (p: string) => shell.openPath(p));
  handle('files:showInFolder', (p: string) => shell.showItemInFolder(p));
  handle('files:pickAttachments', async () => {
    const win = callerWindow();
    const res = await dialog.showOpenDialog(win!, { properties: ['openFile', 'multiSelections'] });
    return res.canceled ? [] : res.filePaths;
  });
  handle('files:pickImage', async () => {
    const win = callerWindow();
    const res = await dialog.showOpenDialog(win!, {
      properties: ['openFile'],
      filters: [{ name: 'Obrázky', extensions: ['png', 'jpg', 'jpeg', 'gif', 'webp'] }]
    });
    return res.canceled || res.filePaths.length === 0 ? null : res.filePaths[0];
  });
  // Náhled lokálního obrázku v UI (logo podpisu) — data URI kvůli CSP
  handle('files:readAsDataUrl', async (p: string) => {
    const ext = path.extname(p).toLowerCase().slice(1);
    const mime: Record<string, string> = {
      png: 'image/png', jpg: 'image/jpeg', jpeg: 'image/jpeg', gif: 'image/gif', webp: 'image/webp'
    };
    const buf = await (await import('./dialogy')).nactiVybrany(p);
    if (buf.length > 5 * 1024 * 1024) throw new Error('Obrázek je příliš velký (max 5 MB)');
    return `data:${mime[ext] ?? 'application/octet-stream'};base64,${buf.toString('base64')}`;
  });

  // Statistiky pro sidebar (počty v kategoriích)
  handle('stats:categories', (accountId: number) => {
    const rows = getDb().prepare(
      `SELECT category, COUNT(*) as cnt, SUM(CASE WHEN seen = 0 THEN 1 ELSE 0 END) as unseen
       FROM messages WHERE account_id = ? AND folder = 'INBOX' GROUP BY category`
    ).all(accountId) as any[];
    const out: Record<string, { cnt: number; unseen: number }> = {};
    for (const r of rows) out[r.category ?? 'none'] = { cnt: r.cnt, unseen: r.unseen };
    return out;
  });

  /*
   * Aktualizace z GitHubu.
   *
   * Stahuje a rozbaluje si to aplikace sama — karanténní značku, kvůli
   * které se pak otevření potvrzuje v Nastavení → Soukromí a zabezpečení,
   * věší na soubor ten, kdo ho stáhl. Prohlížeč ano, Node ne.
   */
  handle('update:state', () => updateState());
  handle('update:check', () => checkUpdate());
  handle('update:download', () => downloadUpdate());
  handle('update:install', () => installUpdate());
  handle('update:skip', (version: string) => skipUpdate(String(version ?? '')));
  handle('update:auto', (on: boolean) => setAuto(!!on));
  handle('update:repo', (value: string, token?: string) =>
    setRepo(String(value ?? ''), token === undefined ? undefined : String(token)));

  // Verze aplikace — do hlavičky nastavení, ať je po vydání vidět, co běží
  handle('app:version', () => ({
    version: app.getVersion(),
    platform: process.platform,
    electron: process.versions.electron ?? ''
  }));

  // Překlady produktů
  handle('ptrans:overview', () => ptrans.overview());
  handle('ptrans:saveSettings', (patch: any) => ptrans.savePtransSettings(patch ?? {}));
  handle('ptrans:refresh', () => ptrans.refreshFromUrl());
  handle('ptrans:list', (query: any) => ptrans.listProducts(query ?? {}));
  /** Kódy všech produktů podle filtru — pro „vybrat vše", ne jen aktuální stránku */
  handle('ptrans:codes', (query: any) => ptrans.listCodes(query ?? {}));
  handle('ptrans:fields', (code: string, langs?: string[]) => ptrans.productFields(code, langs));
  handle('ptrans:edit', (code: string, lang: string, field: string, value: string) => {
    ptrans.editField(code, lang, field, String(value ?? ''));
    return true;
  });
  handle('ptrans:retranslate', (code: string, lang: string, field: string) =>
    ptrans.retranslateField(code, lang, field));
  handle('ptrans:run', (input: any) => ptrans.run(input ?? { codes: [] }));
  handle('ptrans:stop', () => { ptrans.stop(); return true; });
  handle('ptrans:progress', () => ptrans.progress());
  handle('ptrans:plan', (codes: string[], langs: string[], options: any) =>
    ptrans.planWork(codes ?? [], langs ?? [], options ?? {}).length);
  handle('ptrans:estimate', (codes: string[], langs: string[], options: any) =>
    ptrans.estimateRun(codes ?? [], langs ?? [], options ?? {}));
  handle('ptrans:googleTitles', (codes: string[], langs?: string[]) =>
    ptrans.applyGoogleTitles(codes ?? [], langs));
  handle('ptrans:templatePreview', (template: string, code: string, lang: string) =>
    ptrans.previewTemplate(template ?? '', code, lang));
  handle('ptrans:generateSeo', (code: string, lang: string, kind: string) =>
    ptrans.generateSeo(code, lang, kind as any));
  handle('ptrans:seoUrl', (code: string, lang: string) => ptrans.refreshSeoUrl(code, lang));
  handle('ptrans:redirectPreview', (code: string, lang: string, slug: string) =>
    ptrans.redirectPreview(code, lang, slug));
  /**
   * Stav projektů Supabase — kdy se který naposledy ozval.
   *
   * Aplikace jich používá víc (chat, úložiště médií pro Instagram) a můžou
   * to být i dva různé projekty. Bezplatný tarif každý z nich po pár dnech
   * ticha uspí.
   */
  /*
   * Živé propojení telefonu a počítače. Kanál je zároveň heslo, takže se
   * generuje tady a jen se ukáže — vymýšlet ho ručně by znamenalo kratší
   * a hádatelnější jméno.
   */
  handle('live:status', () => live.status());
  handle('live:save', (patch: any) => live.saveConfig(patch ?? {}));
  handle('live:newChannel', () => live.newChannel());
  handle('live:offers', () => liveOffers());
  handle('live:dismiss', (key: string) => dismissOffer(key ?? ''));
  /*
   * „Tohle mám otevřené." Dokud to platí, nic se u toho druhu nenabízí —
   * přechod na jinou objednávku se přepne rovnou v okně.
   */
  handle('live:watch', (kind: string, on: boolean) => { watchLive(kind ?? '', !!on); return true; });

  handle('supabase:status', () => keepalive.status());
  handle('supabase:vypadky', async () => (await import('./zdraviSupabase')).vypadky());
  handle('supabase:zaloha', async (ihned?: boolean) => {
    const z = await import('./zalohaSupabase');
    if (ihned) return { ...(await z.zalohuj(true)), slozka: z.slozkaZaloh() };
    return { soubor: '', tabulky: {}, slozka: z.slozkaZaloh(), kdy: getSetting('supabaseZalohaKdy', '') || '' };
  });
  handle('supabase:ping', async () => {
    const result = await keepalive.keepAwake(true);
    return { result, status: keepalive.status() };
  });

  /* ---------- objednávky z feedu e-shopu ---------- */
  handle('orderfeed:list', () => ({ feeds: orderfeed.feedStatuses(), stats: orderfeed.orderStats() }));
  handle('orderfeed:save', (feeds: any[]) => {
    orderfeed.saveOrderFeeds(feeds ?? []);
    return { feeds: orderfeed.feedStatuses(), stats: orderfeed.orderStats() };
  });
  handle('orderfeed:refresh', async (id?: string) => {
    const result = id ? [{ feed: id, orders: (await orderfeed.refreshFeed(id)).orders }]
      : await orderfeed.refreshDueFeeds(true);
    emit('orderfeed:changed', {});
    return { result, feeds: orderfeed.feedStatuses(), stats: orderfeed.orderStats() };
  });
  handle('orderfeed:contact', (input: any) => orderfeed.lookupContact(input ?? {}));
  handle('orderfeed:byEmail', (email: string, limit?: number) =>
    orderfeed.ordersByEmail(email, limit ?? 12));
  handle('orderfeed:byCode', (code: string) => orderfeed.orderByCode(code));

  handle('ptrans:exportPreview', (options: any) => ptrans.exportPreview(options ?? {}));
  handle('ptrans:export', (options: any) => ptrans.exportToFile(options ?? {}));
  handle('ptrans:exportToAdmin', (options: any) => ptrans.exportToAdmin(options ?? {}));
  handle('ptrans:importFile', () => ptrans.importFromFile());
  handle('ptrans:consistency', (lang: string) => ptrans.consistencyCheck(lang));
  handle('ptrans:suggestPattern', (category: string, lang: string) => ptrans.suggestPattern(category, lang));
  handle('ptrans:proposeFix', (code: string, lang: string) => ptrans.proposeFix(code, lang));
  handle('ptrans:acceptFix', (code: string, lang: string, value: string) =>
    ptrans.acceptFix(code, lang, value));
  handle('ptrans:trials', (lang?: string) => ptrans.styleTrials(lang));
  handle('ptrans:chooseVariant', (id: number, pick: 'a' | 'b') => ptrans.chooseVariant(id, pick));
  handle('ptrans:dropTrial', (id: number) => ptrans.dropTrial(id));
  handle('ptrans:dropStyle', (lang: string, category: string, kind: string) =>
    ptrans.dropStyle(lang, category, kind));
  handle('ptrans:memory', (filter: any) => ({
    entries: ptrans.listMemory(filter ?? {}),
    stats: ptrans.memoryStats(),
    // Paměť vět a odstavců (viz ptrans/reuse.ts) — kolik toho zná
    segments: ptrans.segmentStats()
  }));
  handle('ptrans:learn', (langs?: string[]) => ptrans.learnMemory(langs));
  handle('ptrans:saveMemory', (entry: any) => ptrans.editMemory(entry));
  handle('ptrans:deleteMemory', (id: number) => { ptrans.deleteMemory(id); return true; });

  /* ---------- feed: srovnat, nebo jen donačíst nové ---------- */
  handle('ptrans:refreshNew', () => ptrans.refreshNewOnly());
  handle('ptrans:revert', (codes: string[], keepManual?: boolean) =>
    ptrans.revertProducts(codes ?? [], !!keepManual));

  /* ---------- Google Nákupy ---------- */
  handle('ptrans:google', (code: string, langs?: string[]) => ptrans.googleView(code, langs));
  handle('ptrans:googleWrite', (code: string, lang: string, kind: string) =>
    ptrans.writeGoogle(code, lang, kind as any));
  handle('ptrans:googleFill', (codes: string[], langs?: string[], force?: boolean) =>
    ptrans.fillAttributes(codes ?? [], langs, !!force));
  handle('ptrans:googleRules', () => ptrans.getAttributeRules());
  handle('ptrans:saveGoogleRules', (patch: any) => ptrans.saveAttributeRules(patch ?? {}));
  handle('ptrans:colors', (search?: string) => ({
    rules: ptrans.listColorRules(search),
    base: ptrans.BASE_COLORS
  }));
  handle('ptrans:learnColors', () => ptrans.learnColorMap());
  handle('ptrans:saveColor', (source: string, base: string) => ptrans.saveColor(source, base));
  handle('ptrans:deleteColor', (source: string) => { ptrans.deleteColorRule(source); return true; });
  handle('ptrans:bundles', () => ({
    rules: ptrans.listBundleRules(),
    preview: ptrans.bundlePreview()
  }));
  handle('ptrans:markBundle', (code: string, isBundle: boolean, langs?: string[]) =>
    ptrans.markBundle(code, isBundle, langs));
  handle('ptrans:deleteBundleRule', (category: string, pattern: string) => {
    ptrans.deleteBundleRule(category, pattern); return true;
  });

  /* ---------- audit feedu ---------- */
  handle('ptrans:audit', (options: any) => ptrans.audit(options ?? {}));
  handle('ptrans:auditOf', (code: string, langs?: string[]) => ptrans.auditOf(code, langs));
  handle('ptrans:worst', (lang: string, limit?: number) => ptrans.worstProducts(lang, limit ?? 60));
  handle('ptrans:auditSummary', () => ptrans.storedSummary());

  /* ---------- doplnění textů ve zdrojovém jazyce ---------- */
  handle('ptrans:sourceGaps', (codes: string[]) => ptrans.sourceGaps(codes ?? []));
  handle('ptrans:fillSource', (options: any) => ptrans.fillSourceTexts(options ?? { codes: [] }));
  handle('ptrans:fixIssues', (code: string, lang: string, keys?: string[]) =>
    ptrans.fixIssues(code, lang, keys));
  handle('ptrans:tidy', (codes: string[]) => ptrans.tidyDescriptions(codes ?? []));
  handle('ptrans:tidyPreview', (code: string) => ptrans.tidyPreview(code));

  /* ---------- Nový produkt (jen na počítači) ---------- */
  handle('np:state', () => ptrans.newproduct.newProductState());
  handle('np:categories', (refresh?: boolean) => ptrans.newproduct.loadCategories(!!refresh));
  handle('np:create', () => ptrans.newproduct.createDraft());
  handle('np:save', (id: string, patch: any) => ptrans.newproduct.updateDraft(id, patch ?? {}));
  handle('np:delete', (id: string) => { ptrans.newproduct.removeDraft(id); return true; });
  handle('np:nextCode', (template: string) => ptrans.newproduct.nextCode(String(template ?? '')));
  handle('np:series', (id: string, rows: any[]) => ptrans.newproduct.createSeries(String(id ?? ''), rows ?? []));
  handle('np:checkCode', (code: string, draftId?: string) =>
    ptrans.newproduct.checkCode(code ?? '', draftId ?? ''));
  handle('np:params', (name?: string) => ptrans.newproduct.paramDictionary(name));
  handle('np:relearnParams', () => ptrans.newproduct.relearnParams());
  handle('np:checkParam', (name: string, value: string) =>
    ptrans.newproduct.checkParam(name ?? '', value ?? ''));
  handle('np:proposeParams', (id: string) => ptrans.newproduct.proposeParams(id));
  handle('np:rate', (force?: boolean) => ptrans.newproduct.rateEur(!!force));
  handle('np:template', (id: string, code: string) => ptrans.newproduct.useTemplate(id, code));
  handle('np:specifics', (id: string, lang: string) => ptrans.newproduct.markSpecifics(id, lang));
  handle('np:rewrite', (options: any) => ptrans.newproduct.rewritePart(options ?? {}));
  handle('np:titleProposal', (id: string, lang: string) => ptrans.newproduct.titleProposal(id, lang));
  handle('np:toCatalog', (id: string) => ptrans.newproduct.saveToCatalog(id));
  handle('np:complete', (code: string) => ptrans.newproduct.completeProduct(code,
    step => emit('np:step', step)));
  handle('np:exportXml', (code: string) => ptrans.newproduct.exportXml(code));
  handle('np:openImport', (code: string) => ptrans.newproduct.openProductImport(code));

  /* ---------- Články (jen na počítači) ---------- */
  handle('articles:overview', () => articles.overview());
  handle('articles:saveSettings', (patch: any) => articles.saveArticleSettings(patch ?? {}));
  handle('articles:defaultPrompt', () => articles.defaultArticlePrompt());
  handle('articles:list', (filter: any) => articles.listArticles(filter ?? {}));
  /*
   * Statistika článků. Bere se z Analytics (jen český web) a je to jediné
   * místo, kde se dá poznat, jestli se článek vyplatilo psát.
   */
  handle('articles:stats', (days?: number) => articleStats(Number(days) || 365));
  handle('articles:stat', (id: number, days?: number) => articleStat(Number(id), Number(days) || 365));
  handle('articles:get', (id: number) => articles.getArticle(id));
  handle('articles:save', (input: any) => articles.saveArticle(input ?? {}));
  handle('articles:delete', (id: number) => { articles.deleteArticle(id); return true; });
  handle('articles:editVersion', (id: number, lang: string, patch: any) =>
    articles.editVersion(id, lang, patch ?? {}));
  handle('articles:generate', (input: any) => articles.generateArticle(input));
  handle('articles:translate', (id: number, langs: string[], force?: boolean) =>
    articles.translateArticle(id, langs ?? [], !!force));
  handle('articles:progress', () => articles.articleProgress());
  handle('articles:stop', () => { articles.stopArticles(); return true; });
  handle('articles:terms', (topic: string, lang: string, title?: string) =>
    articles.researchTerms(topic, lang, title ?? ''));
  handle('articles:products', (codes: string[], lang: string) =>
    articles.productsForArticle(codes ?? [], lang));
  handle('articles:preview', (id: number, lang: string) => articles.preview(id, lang));
  /* Vzhledy z kabiny v článku (30. 12.) */
  handle('articles:lookProducts', async (codes: string[]) => (await import('./articles/vzhledyData')).kabinaKusy(kodyClanku(codes)).info);
  handle('articles:looksSuggest', async (codes: string[]) => (await import('./articles/vzhledyData')).navrhniVzhledy(kodyClanku(codes)));
  handle('articles:looksCheck', async (looks: any[]) => {
    const { zkontrolujVzhledy } = await import('./articles/vzhledyData');
    const { normalizujVzhledy } = await import('./articles/store');
    return zkontrolujVzhledy(normalizujVzhledy(looks));
  });
  handle('articles:lookImage', async (look: any) => {
    const { obrazekVzhledu } = await import('./articles/vzhledyData');
    const { normalizujVzhledy } = await import('./articles/store');
    const [one] = normalizujVzhledy([look]);
    return one ? obrazekVzhledu(one) : { zapis: '', data: '' };
  });
  handle('articles:lookPreview', async (look: any) => {
    const { nahledVzhledu } = await import('./articles/vzhledyData');
    const { normalizujVzhledy } = await import('./articles/store');
    const [one] = normalizujVzhledy([look]);
    if (!one) throw new Error('Vzhled je prázdný.');
    return nahledVzhledu(one);
  });
  /* SEO kontrola a strukturovaná data jedné verze — i s neuloženými úpravami */
  handle('articles:seo', (id: number, lang: string, patch?: any) =>
    articles.seoNahled(Number(id), String(lang), patch ?? {}));
  handle('articles:links', (id: number, lang: string) => articles.articleLinks(id, lang));
  handle('articles:review', (id: number, lang: string) => articles.articleReview(id, lang));
  handle('articles:testUrl', (url: string) => articles.testUrl(url));
  handle('articles:dismissLink', (id: number, lang: string, url: string) =>
    articles.dismissLink(id, lang, url));
  handle('articles:import', () => articles.importFromFile());
  handle('articles:export', (input: any) => articles.exportToFile(input ?? {}));
  handle('articles:check', (options: any) => articles.checkLinks(options ?? {}));
  handle('articles:lastCheck', () => articles.lastCheck());
  handle('articles:checkProgress', () => articles.checkProgress());
  handle('articles:stopCheck', () => { articles.stopCheck(); return true; });
  handle('articles:fix', (id: number, lang: string, from: string, to: string) =>
    articles.applyFix(id, lang, from, to));
  handle('articles:fixAll', (ids?: number[]) => articles.applyAllFixes(ids));
  // Slovenská a anglická adresa dohledaná z české — ať se neopisuje ručně
  handle('articles:linkUrls', (url: string, fromLang?: string, probe?: boolean) =>
    articles.linkUrls(url ?? '', fromLang, probe !== false));
  handle('articles:urlmap', (filter: any) => articles.listUrlMap(filter ?? {}));

  /*
   * Fotky a videa k článku. Převod dělá okno (kodér WebP je v Chromiu,
   * video ffmpeg), tady se soubory jen nahrají do správce souborů na
   * e-shopu a zpátky jde adresa, kterou článek potřebuje k odkazu.
   */
  handle('articles:uploadFiles', (files: string[]) => articles.uploadArticleFiles(files ?? []));
  handle('articles:filesUrl', () => ({
    url: articles.filesAdminUrl(), learned: articles.filesUrlLearned(),
    folder: articles.articleFilesFolder(), folders: articles.articleFolders()
  }));
  handle('articles:filesFolder', (id: string) => articles.saveArticleFilesFolder(id ?? ''));
  handle('articles:learnFilesUrl', () => articles.learnFilesUrl());
  handle('articles:noteFileUrl', (name: string, url: string) => articles.noteFileUrl(name, url));
  // Strom kategorií e-shopu s adresami v jazycích článků — odkazy z článku
  handle('articles:categories', (refresh?: boolean) => articles.articleCategories(!!refresh));
  // Hotové články jako cíle odkazů (tematické shluky)
  handle('articles:linkTargets', () => articles.articleLinkTargets());
  // Znalosti pro články: příručky, vložené texty a hotové články
  handle('articles:knowledge', () => articles.listKnowledge());
  handle('articles:knowledgeText', (id: number) => articles.knowledgeText(Number(id)));
  handle('articles:knowledgePick', () => articles.pickKnowledgeFiles());
  handle('articles:knowledgeAdd', (input: any) => articles.addKnowledgeText({
    title: String(input?.title ?? ''), content: String(input?.content ?? ''),
    kind: input?.kind === 'soubor' ? 'soubor' : 'text', fileName: String(input?.fileName ?? '')
  }));
  handle('articles:knowledgeArticle', (articleId: number) => articles.addKnowledgeArticle(Number(articleId)));
  handle('articles:knowledgeUpdate', (id: number, patch: any) => articles.updateKnowledge(Number(id), {
    title: patch?.title, enabled: patch?.enabled, content: patch?.content
  }));
  handle('articles:knowledgeRemove', (id: number) => { articles.removeKnowledge(Number(id)); return true; });

  /* ---------- recenze zákazníků ---------- */
  handle('reviews:state', () => reviews.reviewsState());
  handle('reviews:save', (review: any) => { reviews.saveReview(review ?? {}); return reviews.reviewsState(); });
  handle('reviews:delete', (id: string) => { reviews.deleteReview(id); return reviews.reviewsState(); });
  handle('reviews:move', (id: string, dir: number) => {
    reviews.moveReview(id, dir < 0 ? -1 : 1);
    return reviews.reviewsState();
  });
  handle('reviews:publish', async () => { await reviews.publishReviews(); return reviews.reviewsState(); });
  handle('reviews:pull', async () => ({ note: await reviews.pullReviews(), state: reviews.reviewsState() }));
  handle('reviews:translate', (id: string) => reviews.translateReview(id));
  handle('reviews:path', (path: string) => reviews.saveReviewsPath(path ?? ''));
  handle('reviews:nextSort', () => reviews.nextSort());
  // Převzetí recenzí z původního ručně psaného skriptu — jednorázově
  handle('reviews:import', (text: string) => ({
    ...reviews.importLegacy(text ?? ''), state: reviews.reviewsState()
  }));
  handle('articles:learnLinks', () => articles.learnLinks());
  handle('articles:saveUrlPair', (fromLang: string, fromPath: string, toLang: string, toPath: string, kind: string) =>
    articles.saveUrlPair(fromLang, fromPath, toLang, toPath, kind ?? 'other'));
  handle('articles:deleteUrlPair', (fromLang: string, fromPath: string, toLang: string) => {
    articles.deletePair(fromLang, fromPath, toLang); return true;
  });

  // Instagram (vlastní modul)
  registerIgIpc();

  // Chat na e-shopu
  registerChatIpc();
}
