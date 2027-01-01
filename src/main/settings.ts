import { obrazekOdebran, klicOsoby } from './obrazkySdileni';
import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import { app } from 'electron';
import { getDb, getSetting, setSetting, vsechnaNastaveni } from './db';
import { precti, doSloupce } from './hesla';
import { POZDNI } from './pozdniTabulky';
import { postsForShare, applyPostsShare } from './instagram/store';
import { encrypt, decrypt } from './secure';
import { Settings, DEFAULT_BRAND_PROMPT, CategoryRule, KnowledgeDoc, Person } from '../shared/types';

const DEFAULT_RULES: CategoryRule[] = [
  { field: 'subject', contains: 'objednávk', category: 'orders' },
  { field: 'subject', contains: 'order', category: 'orders' },
  { field: 'subject', contains: 'faktura', category: 'companies' }
];

/**
 * Klíč v systémové klíčence je vázaný na název aplikace. Po přejmenování
 * (nebo po přenesení dat na jiný počítač) jsou uložená hesla a klíče
 * nečitelná — pozná se to tak, že hodnota v databázi je, ale rozšifrovat
 * se nedá. Rozhraní pak místo záhadných chyb nabídne obnovení ze zálohy.
 */
export function secretsLocked(): boolean {
  const stored = getSetting('anthropicApiKey', '')!
    || (getDb().prepare('SELECT pass_enc FROM accounts LIMIT 1').get() as any)?.pass_enc
    || '';
  if (!stored || !stored.startsWith('enc:')) return false;
  return decrypt(stored) === '';
}

export function getSettings(): Settings {
  return {
    hasApiKey: !!getSetting('anthropicApiKey'),
    secretsLocked: secretsLocked(),
    brandPrompt: getSetting('brandPrompt', DEFAULT_BRAND_PROMPT)!,
    draftModel: getSetting('draftModel', 'claude-sonnet-5')!,
    /*
     * Model na rozbor v AI Přehledu. Postřehy jsou jediná úloha v aplikaci,
     * kde nejde o formulaci, ale o **uvažování**: spojit posun v platbě
     * s propadem v pátek a s tím, co se prodalo loni v prosinci. Sonnet to
     * napíše hezky, ale souvislosti hledá mělčeji — proto vlastní pole
     * a proto se ptá jednou denně, ne při každém kliknutí.
     */
    insightModel: getSetting('insightModel', 'claude-opus-4-5')!,
    fastModel: getSetting('fastModel', 'claude-haiku-4-5-20251001')!,
    autoSummarize: getSetting('autoSummarize', '1') === '1',
    autoCategorize: getSetting('autoCategorize', '1') === '1',
    autoTranslate: getSetting('autoTranslate', '1') === '1',
    loadRemoteImages: getSetting('loadRemoteImages', '0') === '1',
    categoryRules: JSON.parse(getSetting('categoryRules', JSON.stringify(DEFAULT_RULES))!),
    autoSummarizeCategories: JSON.parse(getSetting('autoSummarizeCategories', '[]')!),
    contactInfo: getSetting('contactInfo', '')!,
    productFeedUrl: getSetting('productFeedUrl', '')!,
    stockFeedUrl: getSetting('stockFeedUrl', '')!,
    categoryFeedUrl: getSetting('categoryFeedUrl', '')!,
    adminOrderRef: getSetting('adminOrderRef', '')!,
    voucherLogo: getSetting('voucherLogo', '')!,
    notifyNewMail: getSetting('notifyNewMail', '1') === '1',
    notifyPhone: getSetting('notifyPhone', '0') === '1',
    notifyServer: getSetting('notifyServer', '')!,
    notifyTopic: getSetting('notifyTopic', '')!,
    notifyPhoneMail: getSetting('notifyPhoneMail', '1') === '1',
    notifyPhoneOrder: getSetting('notifyPhoneOrder', '1') === '1',
    notifyPhoneChat: getSetting('notifyPhoneChat', '1') === '1',
    // Výchozí je jedno upozornění — opakování je volba, ne překvapení
    notifyChatMode: getSetting('notifyChatMode', 'once') === 'repeat' ? 'repeat' : 'once',
    notifyChatEvery: Math.max(1, Math.min(240, Number(getSetting('notifyChatEvery', '15')) || 15)),
    notifyPhoneLocal: getSetting('notifyPhoneLocal', '1') === '1',
    hlidacNtfy: getSetting('hlidacNtfy', '1') === '1',
    /*
     * Mac, na kterém se hlídač nikdy nezapínal, o něm mlčí. Prázdná hodnota
     * by se sdílenou složkou dostala do telefonu a odhlásila ho.
     */
    ...(getSetting('hlidacZapnuto', '') ? {
      hlidacUrl: getSetting('hlidacZapnuto', '') === '1' ? getSetting('hlidacUrl', '')! : '',
      hlidacTelefon: getSetting('hlidacZapnuto', '') === '1' ? getSetting('hlidacTelefon', '')! : ''
    } : {}),
    defaultPersonId: (() => {
      const v = parseInt(getSetting('defaultPersonId', '0')!, 10);
      return v > 0 ? v : null;
    })(),
    theme: (getSetting('theme', 'light') === 'dark' ? 'dark' : 'light')
  };
}

export function saveSettings(s: Partial<Settings>) {
  if (s.anthropicApiKey !== undefined) {
    setSetting('anthropicApiKey', s.anthropicApiKey ? encrypt(s.anthropicApiKey) : '');
  }
  if (s.brandPrompt !== undefined) setSetting('brandPrompt', s.brandPrompt);
  if (s.draftModel !== undefined) setSetting('draftModel', s.draftModel);
  if (s.insightModel !== undefined) setSetting('insightModel', s.insightModel);
  if (s.fastModel !== undefined) setSetting('fastModel', s.fastModel);
  if (s.autoSummarize !== undefined) setSetting('autoSummarize', s.autoSummarize ? '1' : '0');
  if (s.autoCategorize !== undefined) setSetting('autoCategorize', s.autoCategorize ? '1' : '0');
  if (s.autoTranslate !== undefined) setSetting('autoTranslate', s.autoTranslate ? '1' : '0');
  if (s.loadRemoteImages !== undefined) setSetting('loadRemoteImages', s.loadRemoteImages ? '1' : '0');
  if (s.categoryRules !== undefined) setSetting('categoryRules', JSON.stringify(s.categoryRules));
  if (s.autoSummarizeCategories !== undefined) setSetting('autoSummarizeCategories', JSON.stringify(s.autoSummarizeCategories));
  if (s.contactInfo !== undefined) setSetting('contactInfo', s.contactInfo);
  if (s.productFeedUrl !== undefined) setSetting('productFeedUrl', s.productFeedUrl);
  if (s.stockFeedUrl !== undefined) setSetting('stockFeedUrl', s.stockFeedUrl);
  if (s.categoryFeedUrl !== undefined) setSetting('categoryFeedUrl', s.categoryFeedUrl.trim());
  if (s.adminOrderRef !== undefined) setSetting('adminOrderRef', s.adminOrderRef.trim());
  if (s.voucherLogo !== undefined) {
    if (!s.voucherLogo && getSetting('voucherLogo', '')) obrazekOdebran('poukaz');
    setSetting('voucherLogo', s.voucherLogo);
  }
  if (s.notifyNewMail !== undefined) setSetting('notifyNewMail', s.notifyNewMail ? '1' : '0');
  if (s.notifyPhone !== undefined) setSetting('notifyPhone', s.notifyPhone ? '1' : '0');
  if (s.notifyServer !== undefined) setSetting('notifyServer', s.notifyServer.trim());
  if (s.notifyTopic !== undefined) setSetting('notifyTopic', s.notifyTopic.trim());
  if (s.notifyPhoneMail !== undefined) setSetting('notifyPhoneMail', s.notifyPhoneMail ? '1' : '0');
  if (s.notifyPhoneOrder !== undefined) setSetting('notifyPhoneOrder', s.notifyPhoneOrder ? '1' : '0');
  if (s.notifyPhoneChat !== undefined) setSetting('notifyPhoneChat', s.notifyPhoneChat ? '1' : '0');
  if (s.notifyChatMode !== undefined) setSetting('notifyChatMode', s.notifyChatMode === 'repeat' ? 'repeat' : 'once');
  if (s.notifyChatEvery !== undefined) {
    setSetting('notifyChatEvery', String(Math.max(1, Math.min(240, Number(s.notifyChatEvery) || 15))));
  }
  if (s.notifyPhoneLocal !== undefined) setSetting('notifyPhoneLocal', s.notifyPhoneLocal ? '1' : '0');
  // Adresu a klíč hlídače zapisuje jen hlidac.ts; ze sdílené složky by je prázdný telefon smazal
  if (s.hlidacNtfy !== undefined) setSetting('hlidacNtfy', s.hlidacNtfy ? '1' : '0');
  if (s.defaultPersonId !== undefined) setSetting('defaultPersonId', String(s.defaultPersonId ?? 0));
  if (s.theme !== undefined) setSetting('theme', s.theme);
  setSetting('stateStamp', new Date().toISOString());
}

/* ---------- Znalostní báze (obchodní podmínky, reklamační řád…) ---------- */

export function listKnowledge(): KnowledgeDoc[] {
  return getDb().prepare('SELECT id, title, content FROM knowledge ORDER BY id').all() as KnowledgeDoc[];
}

export function saveKnowledge(doc: { id?: number; title: string; content: string }): KnowledgeDoc[] {
  const d = getDb();
  if (doc.id) {
    d.prepare('UPDATE knowledge SET title = ?, content = ? WHERE id = ?').run(doc.title, doc.content, doc.id);
  } else {
    d.prepare('INSERT INTO knowledge (title, content) VALUES (?, ?)').run(doc.title, doc.content);
  }
  touchState();
  return listKnowledge();
}

export function deleteKnowledge(id: number): KnowledgeDoc[] {
  getDb().prepare('DELETE FROM knowledge WHERE id = ?').run(id);
  touchState();
  return listKnowledge();
}

/* ---------- Osoby pro podpisy ---------- */

export function listPersons(): Person[] {
  const rows = getDb().prepare(
    'SELECT id, name, position_cz, position_sk, position_en, display_cz, display_sk, display_en, photo_path FROM persons ORDER BY name'
  ).all() as any[];
  return rows.map(r => ({
    id: r.id,
    name: r.name,
    positions: { cz: r.position_cz ?? '', sk: r.position_sk ?? '', en: r.position_en ?? '' },
    displayNames: { cz: r.display_cz ?? '', sk: r.display_sk ?? '', en: r.display_en ?? '' },
    photoPath: r.photo_path
  }));
}

/** Fotku zkopírujeme do dat aplikace, aby podpis fungoval i po přesunutí originálu. */
function importPhoto(src: string | null | undefined): string | null {
  if (!src) return null;
  const dir = path.join(app.getPath('userData'), 'persons');
  if (src.startsWith(dir)) return src;
  try {
    fs.mkdirSync(dir, { recursive: true });
    const dest = path.join(dir, `${Date.now()}-${path.basename(src)}`);
    fs.copyFileSync(src, dest);
    return dest;
  } catch {
    return src;
  }
}

export function savePerson(p: {
  id?: number; name: string;
  positions: { cz: string; sk: string; en: string };
  displayNames?: { cz: string; sk: string; en: string };
  photoPath?: string | null;
}): Person[] {
  const d = getDb();
  const photo = importPhoto(p.photoPath);
  if (p.id && !photo && (d.prepare('SELECT photo_path FROM persons WHERE id = ?').get(p.id) as any)?.photo_path) obrazekOdebran(klicOsoby(p.name));
  const dn = p.displayNames ?? { cz: '', sk: '', en: '' };
  if (p.id) {
    d.prepare(
      'UPDATE persons SET name = ?, position_cz = ?, position_sk = ?, position_en = ?, display_cz = ?, display_sk = ?, display_en = ?, photo_path = ? WHERE id = ?'
    ).run(p.name, p.positions.cz, p.positions.sk, p.positions.en, dn.cz, dn.sk, dn.en, photo, p.id);
  } else {
    d.prepare(
      'INSERT INTO persons (name, position, position_cz, position_sk, position_en, display_cz, display_sk, display_en, photo_path) VALUES (?,?,?,?,?,?,?,?,?)'
    ).run(p.name, p.positions.cz, p.positions.cz, p.positions.sk, p.positions.en, dn.cz, dn.sk, dn.en, photo);
  }
  touchState();
  return listPersons();
}

export function deletePerson(id: number): Person[] {
  getDb().prepare('DELETE FROM persons WHERE id = ?').run(id);
  touchState();
  return listPersons();
}

/* ---------- Export / import kompletního nastavení ---------- */

/**
 * Záloha je úplná: celá tabulka nastavení, účty i s hesly, API klíče, znalostní báze,
 * osoby a **všechny obrázky** (logo v podpisu, fotky osob, logo na poukazech) zabalené
 * do jednoho souboru jako base64. Po importu na jiném počítači tedy nezbývá nic doplňovat.
 *
 * Citlivé údaje (hesla, API klíče) se ukládají odděleně v bloku `secrets` a dají se
 * zamknout heslem (AES-256-GCM). Bez hesla jsou v souboru čitelné — proto je záloha
 * něco, s čím se zachází jako s trezorem.
 */

/** Klíče, které nesou tajemství — v souboru jsou dešifrované v `secrets`, ne v `settings`. */
const SECRET_SETTING_KEYS = [
  'anthropicApiKey', 'upgatesKey',
  // Instagram a chat: v databázi jsou zašifrované systémovou klíčenkou, která
  // na jiném počítači nefunguje — do zálohy proto patří rozšifrované
  'igAppSecret', 'igStorageKey', 'igUserToken', 'chatAnonKey',
  // Adresy feedů objednávek nesou tajný klíč, takže se v databázi drží
  // zašifrované. Bez tohohle zápisu by se do zálohy dostala jen nečitelná
  // šifra a na druhém zařízení by se feedy tvářily jako nenastavené.
  'orderFeeds',
  /*
   * Heslo k Zásilkovně a přihlášení do administrací. V databázi jsou
   * zašifrované systémovou klíčenkou, která na jiném počítači nefunguje —
   * do zálohy proto patří rozšifrované, jinak by se po obnovení tvářily
   * jako nenastavené a člověk by je hledal.
   */
  'packetaPassword', 'portalLogins',
  /*
   * Servisní klíč k úložišti s plánem textů na webu. Bez něj by se po
   * obnovení zálohy nedalo publikovat a modul by tvrdil, že není nastavený.
   */
  'webTextsKey'
];

/** Popisky do hlášky po importu. */
const SECRET_LABELS: Record<string, string> = {
  anthropicApiKey: 'API klíč',
  upgatesKey: 'Upgates klíč',
  orderFeeds: 'feedy objednávek',
  packetaPassword: 'heslo k Zásilkovně',
  portalLogins: 'přihlášení do administrací',
  igAppSecret: 'Meta aplikace',
  igStorageKey: 'úložiště médií',
  igUserToken: 'přístup k Instagramu',
  chatAnonKey: 'klíč k chatu',
  webTextsKey: 'klíč k úložišti textů na webu',
  adsGoogleService: 'servisní účet Google', adsGoogleSecret: 'Google Ads', adsGoogleRefresh: 'přihlášení ke Google Ads',
  adsGoogleDevToken: 'vývojářský token Google Ads', adsSklikToken: 'Sklik', adsMetaToken: 'Meta reklamy', adsMergadoToken: 'Mergado',
  openaiApiKey: 'OpenAI', ga4SequelKey: 'Sequel', pplApiSecret: 'PPL API', cpostApiToken: 'Česká pošta', cpostApiSecret: 'Česká pošta',
  kabinaResend: 'Resend', hlidacKlic: 'hlídač', zdrojeAnon: 'měření zdrojů', zdrojeTajny: 'měření zdrojů'
};

/**
 * Provozní hodnoty, které nemá smysl přenášet.
 *
 * Jsou to razítka „kdy jsem naposledy něco stáhl" a výsledky posledních běhů.
 * Přenést je na jiné zařízení by znamenalo, že se tam aplikace bude tvářit
 * jako čerstvě synchronizovaná a první stažení odloží — přitom nemá nic.
 */
const VOLATILE_SETTING_KEYS = [
  'stateStamp', 'ftsBuilt', 'contactsBackfilled',
  // Razítka stahování. `stockFeedSync` je dvojče `productFeedSync` — katalog
  // a zásoby se stahují zvlášť a obojí je „kdy naposledy tady", ne nastavení.
  'productFeedSync', 'productFeedSchema', 'stockFeedSync',
  'syncLastRun', 'syncLastResult',
  'ptransSyncedAt', 'ptransStateRules',
  /*
   * Jednorázová značka „migrace už proběhla". Obnovit ji na zařízení, kde
   * migrace nikdy neběžela, znamená, že se přeskočí navždy — a odškrtávání
   * z doby před přechodem balení na feed se nikam nepřenese.
   */
  'packingFeedMigrated',
  // Telefon: která podoba tabulek ze společného jádra už je založená
  'jadroSchema',
  // Telefon: na co už upozornil (kterou zásilku a příspěvek)
  'telefonOhlaseno',
  /*
   * Kabina — prodej: zpráva o posledním běhu e-mailů a kurzor odhlášení
   * jsou věc tohohle Macu. Nastavení (kabinaProdej) a klíč k Resendu
   * (kabinaResend, šifrovaně v trezoru) se přenášejí.
   */
  'kabinaProdejBeh', 'kabinaOdhlaseniKurzor',
  /*
   * Synchronizace kabiny: kdy a s jakou chybou naposledy běžela a kdy se
   * uklízelo úložiště — patří tomuhle Macu. Zapnutí (zkSyncZapnuto) se
   * přenáší, ať se nemusí zapínat všude zvlášť.
   */
  'zkSyncKdy', 'zkSyncChyba', 'zkSyncUklid',
  // Rozměry okna patří k obrazovce, ne k účtu; obnovené z jiného počítače
  // otevřou aplikaci mimo viditelnou plochu
  'windowState',
  // Odkaz na složku platí jen na zařízení, kde vznikl (iOS security-scoped
  // bookmark) — jinde je to nesmyslná binárka
  'syncFolderBookmark',
  // Poslední ohlášená zpráva. Cizí číslo buď upozornění umlčí, nebo je
  // vysype všechna znovu.
  'notifyLastMailId',
  // Totožnost zařízení do zálohy nepatří: po obnovení na druhém počítači by
  // obě zařízení tvrdila, že jsou totéž, psala si do stejného deníku a
  // sahala si po týchž zamluvených kódech poukazů.
  'deviceId', 'deviceName',
  // Přihlášení konkrétního telefonu k pushi (zálohy putují oběma směry)
  'pushToken', 'pushOdeslano', 'pushOdeslanoKdy', 'pushChyba',
  /*
   * Kdy tenhle počítač naposledy vystavil plán textů na web a jestli mu
   * něco zbylo rozdělané. Plán sám je pravda na webu, tohle je jen zpráva
   * o posledním pokusu — na druhém počítači by lhala.
   */
  'webTextsPublishedAt', 'webTextsDirty', 'webTextsError',
  // Totéž u bannerů — sady jsou pravda na webu, tohle je zpráva o pokusu
  'bannersPublishedAt', 'bannersDirty', 'bannersError',
  /*
   * Výpis posledních převodů v hlídaných složkách. Je to potvrzení, že
   * hlídání jede, ne nastavení — na druhém počítači by to byl cizí seznam
   * cizích souborů.
   */
  'mediaWatchLog',
  /*
   * Které produkty se právě nahrály do administrace. Je to jen paměť na den
   * kvůli tomu, že feed je starý — po dni stejně vyprší a rozhoduje zase
   * feed. Přenášet ji na druhý počítač nemá co zlepšit.
   */
  'mediaWebpDone',
  /*
   * Stažená kopie stromu kategorií. Není to nastavení, ale otisk e-shopu —
   * adresa exportu se zálohuje, samotný strom si druhý počítač stáhne sám.
   */
  'ptrans.categories',
  /*
   * Kurz z ČNB. Stažená kopie cizích dat, ne nastavení — na druhém počítači
   * by to byl včerejší kurz a čerstvý by se stáhl stejně sám.
   */
  'ptrans.rateEur'
];

/**
 * Totéž, ale klíčů je celá řada — jeden na každý feed objednávek a jeden na
 * každý projekt Supabase („kdy se naposledy ozval", což je vlastnost spojení
 * tohohle zařízení).
 */
const VOLATILE_SETTING_PREFIXES = [
  'orderFeedSync:', 'orderFeedError:', 'supabaseSeen:',
  // Poslední ohlášená zpráva účtu — číslo řádku platí jen v databázi tohohle Macu
  'ohlasenaPosta:', 'ohlaseneObjednavky', 'hlidacOtisk:',
  /*
   * Reklamy: razítka a chyby posledního stažení, značky migrací. Nastavení
   * modulu (adsConfig) přenášet patří, tohle je zpráva o posledním běhu
   * na konkrétním Macu.
   */
  'adsGoogleFetched', 'adsGoogleError', 'adsAccountErrors', 'adsSklikFetched', 'adsSklikError', 'adsAutopilotLast', 'adsMetaFetched', 'adsMetaError', 'adsReportSummaries', 'adsFeedPublished', 'adsProposalsAt',
  'adsItemsMigrated',
  /*
   * Trezor sdíleného nastavení: heslo k němu a razítka změn jsou vlastnost
   * tohohle Macu. Heslo se na jiný Mac zadává ručně — právě to je pojistka.
   */
  'vaultPass', 'vaultState',
  /*
   * Uložené rozbory z Analytics. Je to stažená kopie cizích dat, ne
   * nastavení: po obnovení na jiném počítači by se ukazovala stará čísla
   * a čerstvá by se stáhla až za den. Ke všemu jsou velké.
   */
  'ga4Deep', 'ga4Pages', 'ga4Notes'
];

/** Hodnota zašifrovaná klíčenkou nebo klíčem aplikace (viz secure.ts) */
export function isEncrypted(value: string | null | undefined): boolean {
  return typeof value === 'string' && /^(enc|loc|raw):/.test(value);
}

export function isVolatile(key: string): boolean {
  return VOLATILE_SETTING_KEYS.includes(key)
    || VOLATILE_SETTING_PREFIXES.some(prefix => key.startsWith(prefix));
}

/** Strop pro vkládané obrázky — záloha má zůstat rozumně velká. */
const MAX_EMBED_BYTES = 12 * 1024 * 1024;

interface EmbeddedFile { name: string; data: string }

function embedFile(files: Record<string, EmbeddedFile>, filePath: string | null | undefined, id: string): string | null {
  if (!filePath) return null;
  try {
    const st = fs.statSync(filePath);
    if (!st.isFile() || st.size > MAX_EMBED_BYTES) return null;
    files[id] = { name: path.basename(filePath), data: fs.readFileSync(filePath).toString('base64') };
    return id;
  } catch {
    return null; // soubor mezitím zmizel — zálohu to nezastaví
  }
}

function restoreFile(files: any, ref: string | null | undefined, subdir: string): string | null {
  if (!ref || !files || !files[ref]?.data) return null;
  try {
    const dir = path.join(app.getPath('userData'), subdir);
    fs.mkdirSync(dir, { recursive: true });
    const safe = String(files[ref].name || 'obrazek').replace(/[^\w.\-]/g, '_');
    const dest = path.join(dir, `${Date.now()}-${safe}`);
    fs.writeFileSync(dest, Buffer.from(files[ref].data, 'base64'));
    return dest;
  } catch {
    return null;
  }
}

export function seal(obj: unknown, passphrase: string): object {
  const salt = crypto.randomBytes(16);
  const iv = crypto.randomBytes(12);
  const key = crypto.scryptSync(passphrase, salt, 32);
  const c = crypto.createCipheriv('aes-256-gcm', key, iv);
  const data = Buffer.concat([c.update(JSON.stringify(obj), 'utf8'), c.final()]);
  return {
    alg: 'aes-256-gcm',
    salt: salt.toString('base64'),
    iv: iv.toString('base64'),
    tag: c.getAuthTag().toString('base64'),
    data: data.toString('base64')
  };
}

export function unseal(box: any, passphrase: string): any {
  try {
    const key = crypto.scryptSync(passphrase, Buffer.from(box.salt, 'base64'), 32);
    const d = crypto.createDecipheriv('aes-256-gcm', key, Buffer.from(box.iv, 'base64'));
    d.setAuthTag(Buffer.from(box.tag, 'base64'));
    return JSON.parse(Buffer.concat([d.update(Buffer.from(box.data, 'base64')), d.final()]).toString('utf8'));
  } catch {
    throw new Error('Špatné heslo k záloze — údaje se nepodařilo rozšifrovat.');
  }
}

/** Je záloha zamčená heslem? */
export function configNeedsPassphrase(data: any): boolean {
  return !!data?.encrypted;
}


/**
 * Tabulky, ve kterých je lidská práce.
 *
 * Nastavení a klíče se přenášely odjakživa, ale ty tady se do zálohy
 * nedostaly vůbec — a přitom je to jediné, co se nedá znovu stáhnout ani
 * dopočítat. Dárkové poukazy někdo vypsal, barvy a sety u překladů někdo
 * naučil, články někdo napsal. Po obnovení na novém počítači to všechno
 * chybělo a nebylo kde to vzít.
 *
 * Co tu **není**: stažený katalog, feed objednávek, pošta, odškrtávání
 * a fronty. To se buď stáhne znovu, nebo popisuje rozdělanou práci na
 * konkrétním zařízení — tomu se záloha vyhýbá schválně.
 *
 * Tentýž seznam platí i na iPhonu: běží tam tenhle soubor (`src/telefon`).
 * Tabulky, které telefon sám nepoužívá, si založí taky — záloha přenesená
 * přes telefon by jinak cestou zpátky na Mac přišla o články a překlady.
 */
const BACKUP_TABLES = [
  // Dárkové poukazy: šablony i vydané kódy
  'voucher_templates', 'voucher_codes',
  // Naučené u překladů: paměť, barvy, sety a styl
  'ptrans_memory', 'ptrans_colors', 'ptrans_bundles', 'ptrans_style',
  // Články i s jazykovými verzemi a mapou adres
  'art_articles', 'art_langs', 'art_urlmap',
  // Naučené fáze dopravy z hlášek dopravců
  'ship_phase',
  // Paměť přehledu dne — dřívější postřehy a čísla, ze kterých vznikly.
  // Bez ní by AI po přenesení na jiný počítač začala zase od nuly.
  'digest_reports',
  /*
   * Recenze zákazníků. Vystavují se sice do Supabase, ale ve vystaveném
   * souboru není pořadí ani to, které jsou vypnuté — a rozdělaná recenze
   * tam není vůbec.
   */
  'reviews',
  /*
   * Rozdělané nové produkty. Je to hodina práce, která ještě nikde jinde
   * není — do e-shopu se dostanou až importem a ve feedu nejsou.
   */
  'ptrans_drafts',
  // Události (akce, dovolená) — zapsal je člověk a vysvětlují čísla v přehledu
  'shop_events',
  // Co se překlady naučily z oprav
  'ptrans_learned',
  // Reklamy: rozhodnuté návrhy a deník změn v účtech — historie, která jinde není
  'ads_proposals', 'ads_changes',
  // Reklamy: naplánované kampaně a rozhovory s poradcem
  'ads_plans', 'ads_chats',
  // Podklady a znalosti k článkům a odkazy, které už někdo prověřil
  'art_knowledge', 'art_links',
  // Kupóny založené v Upgates — bez čísla by je aplikace neuměla smazat
  'upgates_kupony',
  // Uložené štítky produktů a volné štítky
  'stitky_produktu', 'stitky_volne',
  // Sledovaná čísla zásilek i s tím, co už je v Upgates
  'zasilky_sled',
  // Rozdělaná naskladnění
  'stockin', 'stockin_items',
  // Našeptávač adres a měsíční souhrny přehledu
  'contacts', 'digest_months',
  // Překlady: co se rozhodlo ve srovnání variant a slovník parametrů
  'ptrans_params', 'ptrans_trials',
  // Kabina: ruční úpravy produktů, vzhledy a poznámky (obrázky má Supabase)
  'zk_produkty', 'zk_vzhledy', 'zk_poznamky'
];

/** Strop na tabulku — záloha nemá být obraz celé databáze. */
const MAX_TABLE_ROWS = 20_000;

function tableColumns(table: string): string[] {
  try {
    return (getDb().prepare(`PRAGMA table_info(${table})`).all() as any[])
      .map(one => String(one.name));
  } catch {
    return [];
  }
}

function exportTables(): Record<string, any[]> {
  const d = getDb();
  const out: Record<string, any[]> = {};
  for (const table of BACKUP_TABLES) {
    // Tabulka nemusí existovat — starší databáze, nebo modul, který se
    // v téhle verzi ještě nezakládal
    if (tableColumns(table).length === 0) continue;
    try {
      out[table] = d.prepare(`SELECT * FROM ${table} LIMIT ${MAX_TABLE_ROWS}`).all() as any[];
    } catch { /* poškozená tabulka nesmí shodit celou zálohu */ }
  }
  return out;
}

/**
 * Vrátí řádky zpátky.
 *
 * Sloupce se protnou s tím, co tabulka na tomhle zařízení opravdu má:
 * záloha z novější verze aplikace jinak spadne na sloupci, který tu ještě
 * není, a obnovení skončí v půlce. Chybějící sloupce se prostě vynechají —
 * doplní je migrace, až přijde.
 *
 * Zapisuje se `INSERT OR REPLACE`, takže obnovení do rozdělané aplikace
 * přepíše, co v záloze je, a nechá být, co v ní není.
 */
function importTables(payload: any): number {
  if (!payload || typeof payload !== 'object') return 0;
  const d = getDb();
  let rows = 0;
  // Čerstvá instalace: moduly, které si tabulku zakládají samy, ještě neběžely
  for (const sql of [POZDNI.tabulky, ...POZDNI.sloupce]) { try { d.exec(sql); } catch { /* sloupec už existuje */ } }

  for (const table of BACKUP_TABLES) {
    const incoming = payload[table];
    if (!Array.isArray(incoming) || incoming.length === 0) continue;
    const mine = new Set(tableColumns(table));
    if (mine.size === 0) continue;

    /*
     * Sloupce se berou z každého řádku zvlášť. Podle prvního řádku se
     * zahodilo všechno, co v něm náhodou chybělo — a záloha složená ze
     * dvou verzí aplikace takové řádky má.
     */
    const prikazy = new Map<string, any>();
    const write = d.transaction(() => {
      for (const row of incoming) {
        const columns = Object.keys(row ?? {}).filter(one => mine.has(one) && (row as any)[one] !== undefined);
        if (columns.length === 0) continue;
        const klic = columns.join(',');
        if (!prikazy.has(klic)) {
          prikazy.set(klic, d.prepare(`INSERT OR REPLACE INTO ${table} (${klic}) VALUES (${columns.map(() => '?').join(',')})`));
        }
        try { prikazy.get(klic).run(...columns.map(one => (row as any)[one])); rows++; } catch { /* jeden řádek nesmí zabít zbytek */ }
      }
    });
    try { write(); } catch { /* ani jedna tabulka */ }
  }
  return rows;
}

export function exportConfig(passphrase?: string): object {
  const d = getDb();
  const files: Record<string, EmbeddedFile> = {};

  // Celá tabulka nastavení 1:1 — přenese se i to, co nemá políčko v UI
  const settings: Record<string, string> = {};
  const secrets: Record<string, any> = { accountPasswords: {}, igTokens: {} };
  /*
   * Zašifrované hodnoty se poznají podle předpony, ne podle seznamu. Seznam
   * se zapomínal doplňovat: klíč ke Google Analytics, servisní účet Google
   * Ads nebo klíč k OpenAI šly do zálohy jako šifra z klíčenky tohohle Macu,
   * kterou žádný jiný počítač nepřečte — po obnovení vypadaly vyplněné,
   * a přitom nefungovaly.
   */
  secrets.settings = {} as Record<string, string>;
  const neprectene: string[] = [];
  for (const r of vsechnaNastaveni()) {
    if (isVolatile(r.key)) continue;
    if (SECRET_SETTING_KEYS.includes(r.key) || isEncrypted(r.value)) {
      let plain = '';
      try { plain = r.value ? decrypt(r.value) : ''; } catch { plain = ''; }
      // Klíč z cizí klíčenky: do zálohy se nedostane, obnovení to ale musí říct
      if (!plain && r.value) neprectene.push(r.key);
      if (SECRET_SETTING_KEYS.includes(r.key)) secrets[r.key] = plain;
      else if (plain) secrets.settings[r.key] = plain;
      continue;
    }
    settings[r.key] = r.value;
  }
  /*
   * Heslo trezoru. Trezor samotný ho nikdy nepřenáší, záloha ano: všechny
   * klíče, které chrání, v ní stejně jsou — a bez něj by se na obnoveném
   * zařízení přestaly klíče srovnávat s ostatními.
   */
  try { const heslo = getSetting('vaultPass', ''); if (heslo) secrets.vaultPass = decrypt(heslo); } catch { /* zadá se ručně */ }

  // Logo na dárkových poukazech
  const voucherLogoFile = embedFile(files, settings.voucherLogo, 'voucher-logo');

  // Účty i s hesly a logem v podpisu
  const accounts = (d.prepare('SELECT * FROM accounts ORDER BY id').all() as any[]).map((a, i) => {
    // Heslo z cizí klíčenky se nepřečte — zůstane prázdné a obnovení na to upozorní
    secrets.accountPasswords[a.email] = precti('posta', a.email, a.pass_enc);
    return {
      name: a.name,
      email: a.email,
      imap_host: a.imap_host,
      imap_port: a.imap_port,
      imap_secure: a.imap_secure,
      smtp_host: a.smtp_host,
      smtp_port: a.smtp_port,
      smtp_secure: a.smtp_secure,
      username: a.username,
      signature_html: a.signature_html ?? '',
      sig_json: a.sig_json ?? null,
      color: a.color ?? '#7c5cff',
      signature_logo: a.signature_logo ?? null,
      logoFile: embedFile(files, a.signature_logo, `account-logo-${i}`)
    };
  });

  // Instagram: účty i s přístupem, trhy a barvy
  const igAccounts = (d.prepare('SELECT * FROM ig_accounts ORDER BY id').all() as any[]).map(a => {
    secrets.igTokens[a.ig_user_id] = precti('ig', a.ig_user_id, a.token_enc);
    return {
      ig_user_id: a.ig_user_id, username: a.username, lang: a.lang, color: a.color,
      is_source: a.is_source, token_expires: a.token_expires,
      page_id: a.page_id ?? '', page_name: a.page_name ?? '', share_fb: a.share_fb ?? 0
    };
  });
  const igMarkets = d.prepare('SELECT * FROM ig_markets ORDER BY ord, lang').all() as any[];

  // Osoby i s fotkami do podpisu
  const persons = listPersons().map((p, i) => ({
    name: p.name,
    positions: p.positions,
    displayNames: p.displayNames,
    photoPath: p.photoPath,
    photoFile: embedFile(files, p.photoPath, `person-photo-${i}`)
  }));

  return {
    app: 'quentino-mail',
    version: 2,
    exportedAt: new Date().toISOString(),
    encrypted: !!passphrase,
    zarizeni: process.platform,
    neprectene,
    settings,
    voucherLogoFile,
    knowledge: listKnowledge().map(k => ({ title: k.title, content: k.content })),
    persons,
    accounts,
    igAccounts,
    igMarkets,
    // Naplánované a rozdělané příspěvky (texty a termíny; fotky zůstávají ve složkách)
    igPosts: (() => { try { return postsForShare(3650); } catch { return []; } })(),
    // Poukazy, naučené překlady a články — to jediné, co se nedá stáhnout znovu
    tables: exportTables(),
    files,
    secrets: passphrase ? seal(secrets, passphrase) : secrets
  };
}

/** Cesty ke složkám, které platí jen na stejném druhu zařízení */
const SLOZKY = ['syncFolder', 'fotkyKoren'];

/** Druh zařízení, ze kterého záloha je — prázdno, když je stejný jako tady. */
function jineZarizeni(data: any): string {
  const odkud = String(data.zarizeni ?? '')
    // Zálohy z telefonu před verzí 8.8 druh nenesly; pozná se podle cesty
    || (/^(\/private)?\/var\/mobile\//.test(String(data.settings?.syncFolder ?? '')) ? 'ios' : String(process.platform) === 'ios' ? 'darwin' : process.platform);
  return odkud === process.platform ? '' : odkud;
}

export function importConfig(data: any, passphrase?: string): string {
  if (!data || data.app !== 'quentino-mail') throw new Error('Neplatný soubor s nastavením');
  const d = getDb();
  const parts: string[] = [];
  const files = data.files ?? {};

  const secrets: Record<string, any> = data.encrypted
    ? unseal(data.secrets, passphrase ?? '')
    : (data.secrets ?? {});
  const accountPasswords: Record<string, string> = secrets.accountPasswords ?? {};
  const igTokens: Record<string, string> = secrets.igTokens ?? {};
  const neprectene = new Set<string>(Array.isArray(data.neprectene) ? data.neprectene.map(String) : []);

  /* ---- Nastavení ---- */
  if (data.settings) {
    if (data.version >= 2) {
      // Nová záloha: přenese se celá tabulka nastavení tak, jak byla
      const jine = jineZarizeni(data);
      for (const [key, value] of Object.entries(data.settings as Record<string, string>)) {
        if (isVolatile(key)) continue;
        /*
         * Sdílená složka má na Macu a v telefonu jinou cestu. Cizí se
         * odloží stranou, ne zahodí: až záloha doputuje zpátky, najde se.
         */
        if (SLOZKY.includes(key) && jine) {
          if (value) setSetting(`${key}@${jine}`, String(value));
          continue;
        }
        // Telefon ke složce potřebuje oprávnění, a to je v každé instalaci jiné
        if (SLOZKY.includes(key) && String(process.platform) === 'ios') continue;
        const [zaklad, kde] = key.split('@');
        if (kde && SLOZKY.includes(zaklad)) {
          if (kde !== process.platform) setSetting(key, String(value ?? ''));
          else if (value && fs.existsSync(String(value))) setSetting(zaklad, String(value));
          continue;
        }
        // Šifra z cizí klíčenky by tu byla nečitelná — klíče jdou zvlášť v `secrets`
        // (zálohy ze starších verzí v nich nesly jen tuhle šifru)
        if (isEncrypted(String(value ?? ''))) { neprectene.add(key); continue; }
        setSetting(key, String(value ?? ''));
      }
      const voucherLogo = restoreFile(files, data.voucherLogoFile, 'vouchers');
      if (voucherLogo) setSetting('voucherLogo', voucherLogo);
      parts.push('nastavení');
    } else {
      const { hasApiKey, anthropicApiKey, ...rest } = data.settings;
      saveSettings(rest);
      parts.push('nastavení');
    }
  }

  /* ---- Tajemství: API klíče ---- */
  for (const key of SECRET_SETTING_KEYS) {
    if (typeof secrets[key] === 'string' && secrets[key]) {
      setSetting(key, encrypt(secrets[key]));
      parts.push(SECRET_LABELS[key] ?? key);
    }
  }
  // Ostatní zašifrované hodnoty (Google Ads, Analytics, OpenAI…) — rozpoznané podle předpony
  const otherSecrets = secrets.settings && typeof secrets.settings === 'object' ? secrets.settings : {};
  let otherCount = 0;
  for (const [key, value] of Object.entries(otherSecrets as Record<string, string>)) {
    if (typeof value !== 'string' || !value || isVolatile(key)) continue;
    setSetting(key, encrypt(value));
    otherCount++;
  }
  if (otherCount) parts.push(`${otherCount}× další klíč`);
  if (typeof secrets.vaultPass === 'string' && secrets.vaultPass && !getSetting('vaultPass', '')) setSetting('vaultPass', encrypt(secrets.vaultPass));

  /* ---- Znalostní báze (bez duplikátů podle názvu) ---- */
  if (Array.isArray(data.knowledge)) {
    let n = 0;
    for (const k of data.knowledge) {
      if (!k?.title || !k?.content) continue;
      const exists = d.prepare('SELECT id FROM knowledge WHERE title = ?').get(k.title) as { id: number } | undefined;
      if (exists) d.prepare('UPDATE knowledge SET content = ? WHERE id = ?').run(k.content, exists.id);
      else d.prepare('INSERT INTO knowledge (title, content) VALUES (?,?)').run(k.title, k.content);
      n++;
    }
    if (n) parts.push(`${n}× znalost`);
  }

  /* ---- Osoby včetně fotek ---- */
  if (Array.isArray(data.persons)) {
    let n = 0;
    for (const p of data.persons) {
      if (!p?.name) continue;
      const pos = p.positions ?? { cz: p.position ?? '', sk: '', en: '' };
      const dn = p.displayNames ?? { cz: '', sk: '', en: '' };
      const photo = restoreFile(files, p.photoFile, 'persons') ?? p.photoPath ?? null;
      const exists = d.prepare('SELECT id FROM persons WHERE name = ?').get(p.name) as { id: number } | undefined;
      if (exists) {
        d.prepare(
          'UPDATE persons SET position_cz=?, position_sk=?, position_en=?, display_cz=?, display_sk=?, display_en=?, photo_path=COALESCE(?, photo_path) WHERE id=?'
        ).run(pos.cz ?? '', pos.sk ?? '', pos.en ?? '', dn.cz ?? '', dn.sk ?? '', dn.en ?? '', photo, exists.id);
      } else {
        d.prepare(
          'INSERT INTO persons (name, position, position_cz, position_sk, position_en, display_cz, display_sk, display_en, photo_path) VALUES (?,?,?,?,?,?,?,?,?)'
        ).run(p.name, pos.cz ?? '', pos.cz ?? '', pos.sk ?? '', pos.en ?? '', dn.cz ?? '', dn.sk ?? '', dn.en ?? '', photo);
      }
      n++;
    }
    if (n) parts.push(`${n}× osoba`);
  }

  /* ---- Účty včetně hesel a loga v podpisu ---- */
  if (Array.isArray(data.accounts)) {
    let added = 0;
    let updated = 0;
    let missingPass = 0;
    for (const a of data.accounts) {
      if (!a?.email) continue;
      const password = accountPasswords[a.email] ?? '';
      if (!password) missingPass++;
      const logo = restoreFile(files, a.logoFile, 'logos') ?? a.signature_logo ?? null;
      const exists = d.prepare('SELECT id, pass_enc FROM accounts WHERE email = ?').get(a.email) as { id: number; pass_enc: string } | undefined;
      if (exists) {
        // Prázdné heslo v záloze nesmí přepsat funkční heslo, které tu už je
        const passEnc = password ? doSloupce('posta', a.email, password) : exists.pass_enc;
        d.prepare(
          `UPDATE accounts SET name=?, imap_host=?, imap_port=?, imap_secure=?, smtp_host=?, smtp_port=?, smtp_secure=?, username=?,
             pass_enc=?, signature_html=?, signature_logo=?, sig_json=?, color=? WHERE id=?`
        ).run(
          a.name, a.imap_host, a.imap_port, a.imap_secure, a.smtp_host, a.smtp_port, a.smtp_secure, a.username,
          passEnc, a.signature_html ?? '', logo, a.sig_json ?? null, a.color ?? '#7c5cff', exists.id
        );
        updated++;
      } else {
        d.prepare(
          `INSERT INTO accounts (name, email, imap_host, imap_port, imap_secure, smtp_host, smtp_port, smtp_secure, username, pass_enc, signature_html, signature_logo, sig_json, color)
           VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)`
        ).run(
          a.name, a.email, a.imap_host, a.imap_port, a.imap_secure, a.smtp_host, a.smtp_port, a.smtp_secure,
          a.username, doSloupce('posta', a.email, password), a.signature_html ?? '', logo, a.sig_json ?? null, a.color ?? '#7c5cff'
        );
        added++;
      }
    }
    if (added) parts.push(`${added}× nový účet`);
    if (updated) parts.push(`${updated}× aktualizovaný účet`);
    if (missingPass) parts.push(`u ${missingPass} účtů chybí heslo — doplň ho ručně`);
  }

  /* ---- Instagram: trhy a účty ---- */
  if (Array.isArray(data.igMarkets)) {
    for (const m of data.igMarkets) {
      if (!m?.lang) continue;
      d.prepare(
        `INSERT INTO ig_markets (lang, label, note, tags, color, enabled, ord)
         VALUES (?,?,?,?,?,?,?)
         ON CONFLICT(lang) DO UPDATE SET label=excluded.label, note=excluded.note,
           tags=excluded.tags, color=excluded.color, enabled=excluded.enabled, ord=excluded.ord`
      ).run(m.lang, m.label ?? '', m.note ?? '', m.tags ?? '', m.color ?? '#7c5cff', m.enabled ?? 1, m.ord ?? 0);
    }
    if (data.igMarkets.length) parts.push(`${data.igMarkets.length}× trh`);
  }

  if (Array.isArray(data.igAccounts)) {
    let n = 0;
    for (const a of data.igAccounts) {
      if (!a?.ig_user_id) continue;
      const token = igTokens[a.ig_user_id] ?? '';
      d.prepare(
        `INSERT INTO ig_accounts (ig_user_id, username, lang, color, is_source, token_enc, token_expires, page_id, page_name, share_fb)
         VALUES (?,?,?,?,?,?,?,?,?,?)
         ON CONFLICT(ig_user_id) DO UPDATE SET
           username=excluded.username, lang=excluded.lang, color=excluded.color,
           is_source=excluded.is_source, token_expires=excluded.token_expires,
           page_id=excluded.page_id, page_name=excluded.page_name, share_fb=excluded.share_fb,
           token_enc=CASE WHEN excluded.token_enc = '' THEN ig_accounts.token_enc ELSE excluded.token_enc END`
      ).run(
        a.ig_user_id, a.username ?? '', a.lang ?? 'CS', a.color ?? '#7c5cff', a.is_source ?? 0,
        token ? doSloupce('ig', a.ig_user_id, token) : '', a.token_expires ?? null,
        a.page_id ?? '', a.page_name ?? '', a.share_fb ?? 0
      );
      n++;
    }
    if (n) parts.push(`${n}× instagramový účet`);
  }

  if (Array.isArray(data.igPosts) && data.igPosts.length) {
    try {
      const n = applyPostsShare(data.igPosts);
      if (n) parts.push(`${n}× naplánovaný příspěvek`);
    } catch { /* příspěvky nesmí zastavit zbytek */ }
  }

  /* ---- Poukazy, naučené překlady, články ---- */
  const restoredRows = importTables(data.tables);
  if (restoredRows) parts.push(`${restoredRows}× řádek poukazů, překladů, článků a dalších dat`);

  const embedded = Object.keys(files).length;
  if (embedded) parts.push(`${embedded}× obrázek`);

  touchState();
  const chybi = [...neprectene].filter(k => !getSetting(k, '')).map(k => SECRET_LABELS[k] ?? k);
  const pozor = chybi.length
    ? ` Pozor, v záloze chybí čitelné klíče: ${chybi.join(', ')}. Udělej novou zálohu na Macu s aktuální verzí aplikace.` : '';
  return parts.length ? `Importováno: ${parts.join(', ')}.${pozor}` : 'V souboru nebylo co importovat.';
}

export function getApiKey(): string | null {
  const stored = getSetting('anthropicApiKey');
  if (!stored) return null;
  return decrypt(stored);
}

/** Zvedne razítko lokálního stavu — synchronizace pozná, že je co odeslat. */
export function touchState(): void {
  setSetting('stateStamp', new Date().toISOString());
}
