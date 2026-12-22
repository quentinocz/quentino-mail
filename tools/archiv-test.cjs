/**
 * Archiv pošty — zkouška bez serveru (náhradní IMAP v paměti).
 *
 * Patrik (22. 12.): „mail se tváří, že se archivoval, ale na serveru se
 * neuvolnilo místo… asi se daly jen do koše. Měly by se úplně smazat
 * a zůstat jen v archivu. A pokud budeš něco měnit, zajisti, aby již
 * archivované zprávy nezmizely. Synchronizace přes iCloud musí být
 * spolehlivá." Zkouší se:
 *
 *  1. „Archivovat a smazat ze serveru" maže natrvalo (ne do koše), až když
 *     je soubor archivu celý a zpráva je i ve sdílené složce,
 *  2. bez dostupné sdílené složky se ze serveru nesmaže nic (a řekne proč),
 *  3. dřívější kopie v koši se smažou jen tehdy, když jsou přesně tatáž
 *     zpráva jako v archivu,
 *  4. archivovaná zpráva nikdy nezmizí — ani po synchronizaci složky, kde
 *     už není, ani po přesunu,
 *  5. sdílená složka: položka bez meta, se zástupným souborem iCloudu nebo
 *     s jiným otiskem se nepřijme (zkusí se příště); celá se přijme.
 */
const fs = require('fs');
const os = require('os');
const path = require('path');
const { DIST, db } = require('./ptrans/harness.cjs');

const TMP = fs.mkdtempSync(path.join(os.tmpdir(), 'archiv-test-'));
const USERDATA = path.join(TMP, 'userData');
const SDILENA = path.join(TMP, 'iCloud');
fs.mkdirSync(USERDATA, { recursive: true });
require('electron').app.getPath = () => USERDATA;

db.exec(`
  CREATE TABLE IF NOT EXISTS messages (
    id INTEGER PRIMARY KEY AUTOINCREMENT, account_id INTEGER NOT NULL, folder TEXT NOT NULL, uid INTEGER NOT NULL,
    message_id TEXT NOT NULL DEFAULT '', subject TEXT NOT NULL DEFAULT '', from_addr TEXT NOT NULL DEFAULT '',
    from_name TEXT NOT NULL DEFAULT '', reply_to TEXT NOT NULL DEFAULT '', to_addr TEXT NOT NULL DEFAULT '',
    cc TEXT NOT NULL DEFAULT '', date TEXT NOT NULL DEFAULT '', snippet TEXT NOT NULL DEFAULT '', body_html TEXT, body_text TEXT,
    seen INTEGER NOT NULL DEFAULT 0, flagged INTEGER NOT NULL DEFAULT 0, answered INTEGER NOT NULL DEFAULT 0,
    has_attachments INTEGER NOT NULL DEFAULT 0, thread_key TEXT NOT NULL DEFAULT '', category TEXT, summary TEXT,
    detected_lang TEXT, translation_cz TEXT, archived INTEGER NOT NULL DEFAULT 0, raw_path TEXT,
    fetched_full INTEGER NOT NULL DEFAULT 0, size INTEGER NOT NULL DEFAULT 0, UNIQUE(account_id, folder, uid));
  CREATE TABLE IF NOT EXISTS attachments (id INTEGER PRIMARY KEY AUTOINCREMENT, message_pk INTEGER NOT NULL,
    filename TEXT NOT NULL, mime TEXT NOT NULL DEFAULT '', size INTEGER NOT NULL DEFAULT 0, path TEXT NOT NULL, cid TEXT);
  CREATE TABLE IF NOT EXISTS sync_archive (key TEXT PRIMARY KEY);
  CREATE TABLE IF NOT EXISTS order_link (message_pk INTEGER, order_number TEXT, order_msg_pk INTEGER, resolved INTEGER NOT NULL DEFAULT 0);
`);

/* ---------- náhradní IMAP server v paměti ---------- */
const SERVER = { INBOX: [], Trash: [] };
let dalsiUid = 100;
const ZDROJE = {};
function zprava(cislo, telo = 'Ahoj') {
  const mid = `zprava-${cislo}@quentino.test`;
  const source = Buffer.from(`Message-ID: <${mid}>\r\nFrom: Zákazník <z${cislo}@example.cz>\r\nTo: info@quentino.cz\r\nSubject: Zpráva ${cislo}\r\nDate: Mon, 21 Dec 2026 10:00:00 +0100\r\nContent-Type: text/plain; charset=utf-8\r\n\r\n${telo} ${cislo}\r\n`);
  ZDROJE[mid] = source;
  return { uid: dalsiUid++, mid, source, flags: new Set() };
}
const volani = [];
class FakeImap {
  constructor() { this.box = null; }
  on() {}
  async connect() { if (SERVER.offline) throw new Error('offline'); }
  async logout() {}
  close() {}
  async list() { return [{ path: 'INBOX', name: 'INBOX' }, { path: 'Trash', name: 'Trash', specialUse: '\\Trash' }]; }
  async status(f) { return { messages: SERVER[f].length, unseen: 0, uidNext: dalsiUid }; }
  async getMailboxLock(f) { this.box = f; return { release() {} }; }
  async fetchOne(uid) { const m = SERVER[this.box].find(x => x.uid === Number(uid)); return m ? { uid: m.uid, source: m.source } : null; }
  async *fetch() {
    for (const m of [...SERVER[this.box]]) {
      yield { uid: m.uid, size: m.source.length, flags: m.flags, envelope: { messageId: `<${m.mid}>`, subject: 'Zpráva', from: [{ address: 'z@example.cz' }], to: [], date: new Date() } };
    }
  }
  async messageFlagsAdd(uids, flags) { volani.push(['flags', this.box, [...uids], flags]); for (const m of SERVER[this.box]) if (uids.includes(m.uid)) flags.forEach(f => m.flags.add(f)); }
  async messageDelete(uids) { volani.push(['delete', this.box, [...uids]]); SERVER[this.box] = SERVER[this.box].filter(m => !(uids.includes(m.uid) && m.flags.has('\\Deleted'))); }
  async messageMove(uids, cil) { volani.push(['move', this.box, [...uids], cil]); const pres = SERVER[this.box].filter(m => uids.includes(m.uid)); SERVER[this.box] = SERVER[this.box].filter(m => !uids.includes(m.uid)); for (const m of pres) SERVER[cil].push({ ...m, uid: dalsiUid++ }); }
}
const stub = (rel, exp) => {
  const p = require.resolve(path.join(DIST, rel));
  require.cache[p] = { id: p, filename: p, loaded: true, exports: exp };
};
require.cache[require.resolve('imapflow')] = { id: 'imapflow', filename: 'imapflow', loaded: true, exports: { ImapFlow: FakeImap } };
const UCET = { id: 1, email: 'info@quentino.cz', imapHost: 'x', imapPort: 993, imapSecure: true, username: 'u', password: 'p' };
stub('accounts.js', { listAccounts: () => [UCET], getAccountWithPassword: () => UCET });
stub('ai.js', { autoProcessNewMessages: async () => {} });
stub('contacts.js', { rememberContact() {}, rememberAddressList() {} });
stub('systemca.js', { getCaCertificates: () => [] });
stub('formmail.js', { replyAddress: () => null, formContact: () => null });

const imap = require(path.join(DIST, 'imap.js'));
const appsync = require(path.join(DIST, 'appsync.js'));
const { setSetting } = require(path.join(DIST, 'db.js'));

let failed = 0;
function ok(label, condition, note = '') {
  if (!condition) failed++;
  console.log(`  ${condition ? '✓' : '✗'} ${label}${note ? `   ${note}` : ''}`);
}
const radek = (id) => db.prepare('SELECT * FROM messages WHERE id = ?').get(id);

(async () => {
  console.log('\n— archivace a smazání ze serveru —');
  for (let i = 1; i <= 4; i++) SERVER.INBOX.push(zprava(i));
  await imap.listFolders(1, true);
  await imap.syncFolder(1, 'INBOX');
  const ids = db.prepare("SELECT id FROM messages WHERE folder = 'INBOX' ORDER BY uid").all().map(r => r.id);
  ok('synchronizace načetla 4 zprávy', ids.length === 4);

  /* Sdílená složka zapnutá, ale nedostupná (iCloud není připojený) → ze serveru nic */
  setSetting('syncEnabled', '1');
  setSetting('syncFolder', path.join(TMP, 'neexistuje'));
  const v0 = await imap.bulkArchive(ids.slice(0, 2), true);
  ok('bez dostupné sdílené složky se archivuje, ale ze serveru nesmaže nic', v0.archivovano === 2 && v0.smazano === 0 && v0.nesmazano === 2 && /není dostupná/.test(v0.duvod || ''), JSON.stringify(v0));
  ok('  zprávy jsou dál na serveru', SERVER.INBOX.length === 4);

  /* Se sdílenou složkou: smaže se natrvalo, ne do koše */
  fs.mkdirSync(SDILENA, { recursive: true });
  setSetting('syncFolder', SDILENA);
  volani.length = 0;
  const v1 = await imap.bulkArchive(ids.slice(0, 2), true);
  ok('archivace a smazání: obě smazané ze serveru', v1.smazano === 2 && v1.nesmazano === 0, JSON.stringify(v1));
  ok('  natrvalo (\\Deleted + expunge), ne přesunem do koše', !volani.some(v => v[0] === 'move') && volani.some(v => v[0] === 'delete') && SERVER.Trash.length === 0 && SERVER.INBOX.length === 2,
    JSON.stringify(volani.map(v => v[0])));
  const r1 = radek(ids[0]);
  ok('  v archivu zůstaly (archivováno, soubor celý, přesunuté mezi archiv)', r1.archived === 1 && r1.folder === '@archiv' && r1.uid < 0 && fs.readFileSync(r1.raw_path).equals(ZDROJE[r1.message_id]),
    `${r1.folder} ${r1.uid}`);
  const polozky = fs.readdirSync(path.join(SDILENA, 'archive'));
  const meta = JSON.parse(fs.readFileSync(path.join(SDILENA, 'archive', polozky[0], 'meta.json'), 'utf8'));
  ok('  a jsou i ve sdílené složce s velikostí a otiskem', polozky.length === 2 && meta.size > 0 && /^[0-9a-f]{64}$/.test(meta.sha256), polozky.length + '');

  /* Archivované nezmizí: synchronizace složky, přesun */
  await imap.syncFolder(1, 'INBOX');
  ok('po synchronizaci INBOXu archivované zůstaly v archivu', radek(ids[0]) && radek(ids[1]) && radek(ids[0]).archived === 1);
  await imap.bulkArchive([ids[3]], false);
  ok('archivace bez smazání nechá zprávu na serveru', SERVER.INBOX.length === 2 && radek(ids[3]).archived === 1 && radek(ids[3]).folder === 'INBOX');
  /* Někdo ji smaže jinde (telefon, webmail) — v aplikaci zůstane v archivu */
  SERVER.INBOX = SERVER.INBOX.filter(m => m.uid !== radek(ids[3]).uid);
  SERVER.INBOX.push(zprava(9));
  await imap.syncFolder(1, 'INBOX');
  ok('archivovaná zpráva, kterou smazal někdo jiný, zůstane v archivu', radek(ids[3]) && radek(ids[3]).archived === 1 && radek(ids[3]).folder === '@archiv');
  const listArchiv = imap.listMessages(1, '', { archivedOnly: true });
  ok('  v Archivu jsou všechny tři', listArchiv.length === 3, listArchiv.map(m => m.subject).join(', '));

  console.log('\n— dřívější kopie v koši —');
  /* Starý stav: archivovaná zpráva, jejíž kopie skončila v koši (dřívější „smazat" = do koše) */
  const stara = zprava(20);
  SERVER.INBOX.push(stara);
  await imap.syncFolder(1, 'INBOX');
  const idStara = db.prepare('SELECT id FROM messages WHERE message_id = ?').get(stara.mid).id;
  await imap.bulkArchive([idStara], false);
  SERVER.INBOX = SERVER.INBOX.filter(m => m.uid !== stara.uid);
  SERVER.Trash.push({ ...stara, uid: dalsiUid++, flags: new Set() });
  /* A jiná: v koši je pod stejným Message-ID, ale jiná (zkrácená) — nesmí se smazat */
  const jina = zprava(21);
  SERVER.INBOX.push(jina);
  await imap.syncFolder(1, 'INBOX');
  const idJina = db.prepare('SELECT id FROM messages WHERE message_id = ?').get(jina.mid).id;
  await imap.bulkArchive([idJina], false);
  SERVER.Trash.push({ ...jina, uid: dalsiUid++, source: jina.source.subarray(0, 40), flags: new Set() });
  /* A cizí zpráva v koši, která v archivu není */
  SERVER.Trash.push(zprava(30));
  const u = await imap.uklidArchivovanychZKose(1);
  ok('z koše se natrvalo smaže jen kopie, která je přesně v archivu', u.smazano === 1 && u.ponechano === 1 && SERVER.Trash.length === 2, JSON.stringify(u));
  ok('  archivovaná zpráva zůstala', radek(idStara) && radek(idStara).archived === 1 && fs.existsSync(radek(idStara).raw_path));

  console.log('\n— sdílená složka (iCloud) —');
  const arch = path.join(SDILENA, 'archive');
  const cizi = zprava(40, 'Z druhého Macu');
  const pridej = (klic, eml, metaNavic = {}, bezMeta = false) => {
    const dir = path.join(arch, klic);
    fs.mkdirSync(dir, { recursive: true });
    if (eml) fs.writeFileSync(path.join(dir, 'raw.eml'), eml);
    if (!bezMeta) fs.writeFileSync(path.join(dir, 'meta.json'), JSON.stringify({ key: klic, messageId: cizi.mid, accountEmail: UCET.email, subject: 'Z druhého Macu', size: cizi.source.length,
      sha256: require('crypto').createHash('sha256').update(cizi.source).digest('hex'), ...metaNavic }));
  };
  pridej('rozepsana', cizi.source, {}, true);
  pridej('zastupny', null);
  fs.writeFileSync(path.join(arch, 'zastupny', '.raw.eml.icloud'), 'x');
  pridej('zkracena', cizi.source.subarray(0, 30));
  const s1 = await appsync.__test.syncArchive(SDILENA);
  ok('rozepsaná, nestažená a zkrácená položka se nepřijme (čeká)', !db.prepare('SELECT 1 FROM messages WHERE message_id = ?').get(cizi.mid), JSON.stringify(s1));
  ok('  výsledek to počítá jako čekající na iCloud', s1.ceka === 2 && s1.imported === 0, JSON.stringify(s1));
  fs.writeFileSync(path.join(arch, 'zkracena', 'raw.eml'), cizi.source);
  const s2 = JSON.stringify(await appsync.__test.syncArchive(SDILENA));
  const prijata = db.prepare('SELECT * FROM messages WHERE message_id = ?').get(cizi.mid);
  ok('celá položka se přijme do archivu', prijata && prijata.archived === 1 && prijata.folder === '@archiv' && fs.readFileSync(prijata.raw_path).equals(cizi.source), s2);

  console.log('\n— úklid schránky —');
  const cleanup = require(path.join(DIST, 'cleanup.js'));
  const velka = zprava(50, 'Faktura s přílohou');
  SERVER.INBOX.push(velka);
  const polozka = { folder: 'INBOX', uid: velka.uid, subject: 'Faktura', from: 'z@example.cz', date: new Date().toISOString(), size: velka.source.length, attachments: true };
  setSetting('syncFolder', path.join(TMP, 'neexistuje'));
  const c1 = await cleanup.freeUp(1, [polozka]);
  ok('úklid: bez dostupné sdílené složky zpráva zůstane na serveru', SERVER.INBOX.some(m => m.uid === velka.uid) && c1.done === 0 && c1.failed === 1, JSON.stringify(c1));
  setSetting('syncFolder', SDILENA);
  const c2 = await cleanup.freeUp(1, [polozka]);
  ok('  se sdílenou složkou se uloží, zálohuje a smaže ze serveru', !SERVER.INBOX.some(m => m.uid === velka.uid) && c2.done === 1, JSON.stringify(c2));

  fs.rmSync(TMP, { recursive: true, force: true });
  console.log(failed ? `\n${failed} chyb` : '\n✓ archiv pošty sedí');
  process.exit(failed ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
