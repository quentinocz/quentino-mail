/**
 * Společné jádro na iPhonu: přenese se všechno? Funguje to stejně jako Mac?
 *
 * Nejdůležitější je záloha. Patrik (31. 12.): „prostě když nahraju zálohu,
 * chci mít v aplikaci vše — včetně hesel a klíčů". Zkouší se proto cesta
 * Mac → telefon → jiný Mac: na konci musí být totéž co na začátku, i to,
 * co telefon sám nepoužívá.
 *
 *   npx tsc -p tsconfig.main.json --outDir dist/ptdist
 *   node tools/telefon-test.cjs
 */
const fs = require('fs');
const os = require('os');
const path = require('path');
const { telefon } = require('./telefon-host.cjs');
const { DatabaseSync } = require('node:sqlite');
const DIST = process.env.PTDIST || path.join(__dirname, '../dist/ptdist/main');

let bad = 0;
const ok = (co, plati, pozn = '') => { if (!plati) bad++; console.log(`  ${plati ? '✓' : '✗'} ${co}${plati ? '' : `   ${typeof pozn === 'string' ? pozn : JSON.stringify(pozn)}`}`); };

/* ---------- Mac: skutečné moduly nad dvěma databázemi ---------- */

const slozky = {};
let aktivni = 'a';
const user = jmeno => (slozky[jmeno] ??= fs.mkdtempSync(path.join(os.tmpdir(), `mac-${jmeno}-`)));
const norm = v => (v === undefined ? null : typeof v === 'boolean' ? (v ? 1 : 0) : v);
class Db {
  constructor(soubor) { this.d = new DatabaseSync(soubor); this.h = 0; }
  exec(s) { this.d.exec(s); return this; }
  pragma(s) { try { return this.d.prepare(`PRAGMA ${s}`).all(); } catch { return []; } }
  prepare(s) { const st = this.d.prepare(s); const v = m => (...a) => st[m](...a.map(norm)); return { run: v('run'), get: v('get'), all: v('all') }; }
  transaction(f) { return (...a) => { const m = this.h++ === 0; if (m) this.d.exec('BEGIN'); try { const r = f(...a); if (m) this.d.exec('COMMIT'); return r; } catch (e) { if (m) this.d.exec('ROLLBACK'); throw e; } finally { this.h--; } }; }
}
const podstrc = (jmeno, exports) => { const id = require.resolve(jmeno); require.cache[id] = { id, filename: id, loaded: true, exports }; };
podstrc('better-sqlite3', Db);
podstrc('electron', { app: { getPath: () => user(aktivni), getName: () => 'x', getVersion: () => '8.8.0' }, BrowserWindow: { getAllWindows: () => [] }, dialog: {}, net: {}, shell: {}, nativeImage: { createFromPath: () => ({ isEmpty: () => true }) },
  safeStorage: { isEncryptionAvailable: () => true, encryptString: s => Buffer.from(`${aktivni}|${s}`), decryptString: b => { const t = b.toString(); if (!t.startsWith(`${aktivni}|`)) throw new Error('cizí klíčenka'); return t.slice(2); } } });

/** Každý Mac má vlastní kopii modulů — jinak by sdílely databázi i mezipaměť */
const macy = {};
function mac(jmeno) {
  aktivni = jmeno;
  if (macy[jmeno]) return macy[jmeno];
  for (const k of Object.keys(require.cache)) if (k.startsWith(DIST)) delete require.cache[k];
  const n = m => require(path.join(DIST, `${m}.js`));
  const m = { db: n('db'), settings: n('settings'), vault: n('vault'), secure: n('secure'), sdileni: n('telefonSdileni'), ig: n('instagram/store'), navrhy: n('ads/proposals'), sled: n('sledovani'), obrazky: n('obrazkySdileni') };
  m.db.getDb();
  if (jmeno === 'a') m.sled.prehled();
  // Mac A už moduly používal, Mac B je čerstvá instalace — tabulky si musí založit obnovení
  if (jmeno === 'a') { const { POZDNI } = n('pozdniTabulky'); for (const q of [POZDNI.tabulky, ...POZDNI.sloupce]) { try { m.db.getDb().exec(q); } catch { /* sloupec už je */ } } }
  return (macy[jmeno] = m);
}

const TABULKY = eval(fs.readFileSync(path.join(__dirname, '../src/main/settings.ts'), 'utf8').match(/const BACKUP_TABLES = (\[[\s\S]*?\n\]);/)[1]);
/** Všechny klíče, které kterýkoli modul Macu ukládá šifrovaně */
const TAJNE = ['anthropicApiKey', 'upgatesKey', 'igAppSecret', 'igStorageKey', 'igUserToken', 'chatAnonKey', 'orderFeeds', 'packetaPassword',
  'portalLogins', 'webTextsKey', 'hlidacKlic', 'zdrojeAnon', 'zdrojeTajny', 'ga4SequelKey', 'pplApiTajne', 'cpostApiToken', 'cpostApiTajne',
  'kabinaResend', 'openaiApiKey', 'adsMetaToken', 'adsSklikToken', 'adsGoogleService', 'mergadoToken'];

(async () => {
  console.log('\nzáloha Mac → iPhone → jiný Mac');
  const a = mac('a');
  const set = a.db.setSetting;
  for (const k of TAJNE) set(k, a.secure.encrypt(k === 'orderFeeds' ? '[{"id":"f1","label":"24 h","url":"https://x.cz/feed?key=tajny","market":"cz","enabled":true,"recent":true,"everyMinutes":5}]' : `tajne-${k}-ěš"'\n`));
  const bezna = { theme: 'dark', brandPrompt: 'Píšeme\nvesele „tak"', voucherMailTexts: '{"cz":{"predmet":"P","text":"T"}}', adsConfig: '{"updatedAt":"2026-12-01"}', igBrand: '{}', prazdne: '',
    notifyServer: 'https://ntfy.sh', mediaFfmpeg: '/opt/homebrew/bin/ffmpeg', kabinaProdej: '{"zapnuto":true}', adminOrderRef: '100:200' };
  for (const [k, v] of Object.entries(bezna)) set(k, v);
  const sdilenaMacu = path.join(user('a'), 'iCloud'); fs.mkdirSync(sdilenaMacu);
  set('syncFolder', sdilenaMacu); set('syncEnabled', '1'); set('deviceId', 'mac-a-0001');
  const logo = path.join(user('a'), 'logo.png'); fs.writeFileSync(logo, Buffer.from([1, 2, 3, 250, 0, 9]));
  set('voucherLogo', logo);
  const da = a.db.getDb();
  da.prepare(`INSERT INTO accounts (name,email,imap_host,imap_port,imap_secure,smtp_host,smtp_port,smtp_secure,username,pass_enc,signature_logo,sig_json) VALUES ('Info','info@q.cz','i',993,1,'s',465,1,'info@q.cz',?,?,'{"a":1}')`).run(a.secure.encrypt('heslo ěšč'), logo);
  da.prepare(`INSERT INTO ig_accounts (ig_user_id,username,lang,token_enc) VALUES ('178','quentino','CS',?)`).run(a.secure.encrypt('ig-token-tajny'));
  a.settings.saveKnowledge({ title: 'Reklamace', content: 'Do 14 dnů' });
  da.prepare("INSERT INTO persons (name, position, position_cz, photo_path) VALUES ('Petra','','jednatelka',?)").run(logo);
  const pid = a.ig.createPost({ kind: 'new', brief: 'Kravaty na Silvestra', planAt: '2027-01-05 18:00', planTitle: 'Silvestr' });
  a.ig.saveCaptions(pid, [{ lang: 'CS', variants: ['Text příspěvku'] }]);
  a.ig.setApproved(pid, true);
  // Každá zálohovaná tabulka dostane dva řádky s vyplněnými sloupci
  const chybiTab = [];
  da.exec('PRAGMA foreign_keys = OFF');
  for (const t of TABULKY) {
    const sl = da.prepare(`PRAGMA table_info(${t})`).all();
    if (!sl.length) { chybiTab.push(t); continue; }
    for (const i of [1, 2]) da.prepare(`INSERT INTO ${t} (${sl.map(s => s.name)}) VALUES (${sl.map(() => '?')})`)
      .run(...sl.map(s => (/INT/i.test(s.type) ? i : /REAL/i.test(s.type) ? i + 0.5 : /vytvoreno|_at$|_kdy$|^at$/.test(s.name) ? `2026-12-2${i}T10:00:00.000Z` : `${t}-${s.name}-${i} ěš`)));
  }
  ok('zkouška zná všechny zálohované tabulky', !chybiTab.length, chybiTab);
  const zaloha = JSON.parse(JSON.stringify(a.settings.exportConfig('heslo-zalohy')));
  ok('v zamčené záloze není žádné tajemství čitelně', !/tajne-|heslo ěšč|ig-token-tajny/.test(JSON.stringify(zaloha)));

  const t = telefon({ slozka: '' });
  let odmitl = '';
  await t.volej('config:importData', zaloha, 'spatne-heslo').catch(e => { odmitl = e.message; });
  ok('špatné heslo telefon odmítne', /Špatné heslo/.test(odmitl), odmitl);
  // Tvar pozdních tabulek se nesmí rozejít s moduly, které je zakládají
  {
    const { POZDNI } = require(path.join(DIST, 'pozdniTabulky.js'));
    const sloupceZ = (text, tab) => (text.match(new RegExp(`CREATE TABLE IF NOT EXISTS ${tab} \\(([\\s\\S]*?)\\n\\s*\\)`))?.[1] ?? '').replace(/--.*/g, '').split(/,(?![^(]*\))/).map(x => x.trim().split(/\s+/)[0]).filter(x => /^[a-z]/.test(x)).join(',');
    const jinak = [['sledovani', 'zasilky_sled'], ['stitkyProduktu', 'stitky_produktu'], ['stitkyProduktu', 'stitky_volne'], ['kuponUpgates', 'upgates_kupony'], ['events', 'shop_events'], ['digesthistory', 'digest_months'], ['digest', 'digest_reports']]
      .filter(([f, tab]) => { const m1 = sloupceZ(fs.readFileSync(path.join(__dirname, `../src/main/${f}.ts`), 'utf8'), tab); return !m1 || m1 !== sloupceZ(POZDNI.tabulky, tab); });
    ok('tabulky zakládané při obnovení mají tvar jako v modulech', !jinak.length, jinak);
  }
  const zprava = await t.volej('config:importData', zaloha, 'heslo-zalohy');
  ok('telefon zálohu z Macu načte', /Importováno/.test(zprava), zprava);
  ok('klíče jsou v klíčence telefonu', TAJNE.every(k => (t.klicenka.get(k) ?? '').length > 0), TAJNE.filter(k => !t.klicenka.get(k)));
  ok('klíč přesně, i s diakritikou a uvozovkami', t.klicenka.get('hlidacKlic') === `tajne-hlidacKlic-ěš"'\n`, t.klicenka.get('hlidacKlic'));
  ok('a v databázi telefonu žádný není', !t.db.prepare('SELECT key, value FROM settings').all().some(r => TAJNE.includes(r.key) || /tajne-|^raw:/.test(r.value)));
  ok('heslo ke schránce je tam, kde ho čte pošta', t.klicenka.get('mail-pass-info@q.cz') === 'heslo ěšč');
  ok('přístup k Instagramu taky', t.klicenka.get('ig-token-178') === 'ig-token-tajny');
  const cesta = t.db.prepare('SELECT signature_logo AS l FROM accounts').get().l;
  ok('logo v podpisu je na disku telefonu', cesta.startsWith(t.datadir) && fs.readFileSync(cesta).equals(fs.readFileSync(logo)), cesta);
  ok('cesta ke složce z Macu telefonu nic nepřepsala', !t.db.prepare("SELECT value FROM settings WHERE key = 'syncFolder'").get());

  const zTelefonu = await t.volej('config:exportData', 'jine-heslo');
  const b = mac('b');
  b.db.setSetting('deviceId', 'mac-b-0002');
  b.settings.importConfig(JSON.parse(JSON.stringify(zTelefonu)), 'jine-heslo');
  const plna = m => { const z = JSON.parse(JSON.stringify(m.settings.exportConfig())); return z; };
  mac('a'); const za = plna(a); mac('b'); const zb = plna(b);
  const tajA = za.secrets; const tajB = zb.secrets;
  ok('na druhém Macu jsou všechny klíče a hesla', JSON.stringify(Object.entries(tajA.settings).sort()) === JSON.stringify(Object.entries(tajB.settings).sort())
    && Object.keys(tajA).every(k => k === 'settings' || JSON.stringify(tajA[k]) === JSON.stringify(tajB[k])), { tajA, tajB });
  const bezCest = s => Object.fromEntries(Object.entries(s).filter(([k]) => k !== 'voucherLogo').sort());
  ok('všechna nastavení sedí (i cesta ke sdílené složce)', JSON.stringify(bezCest(za.settings)) === JSON.stringify(bezCest(zb.settings)),
    Object.keys({ ...za.settings, ...zb.settings }).filter(k => k !== 'voucherLogo' && za.settings[k] !== zb.settings[k]).map(k => `${k}: ${za.settings[k]} × ${zb.settings[k]}`).join(' | '));
  const serad = r => JSON.stringify([...r].map(x => JSON.stringify(Object.entries(x).sort())).sort());
  const rozdil = TABULKY.filter(x => serad(za.tables[x] ?? []) !== serad(zb.tables[x] ?? []));
  ok(`všech ${TABULKY.length} tabulek beze ztrát`, !rozdil.length, rozdil);
  ok('naplánovaný příspěvek i se schválením', zb.igPosts.some(p => p.planTitle === 'Silvestr' && p.approved === 1 && p.captions[0].variants.includes('Text příspěvku')), zb.igPosts);
  ok('znalosti a osoby', JSON.stringify(za.knowledge) === JSON.stringify(zb.knowledge) && zb.persons[0]?.name === 'Petra' && !!zb.persons[0].photoFile);
  ok('totožnost zařízení se nepřenesla', b.db.getSetting('deviceId') === 'mac-b-0002');

  /* ---------- po obnovení musí všechno rovnou fungovat ---------- */
  console.log('\npo obnovení zálohy na iPhonu je nastavené:');
  {
    const { generateKeyPairSync, createVerify } = require('crypto');
    const klice = generateKeyPairSync('rsa', { modulusLength: 2048, privateKeyEncoding: { type: 'pkcs8', format: 'pem' }, publicKeyEncoding: { type: 'spki', format: 'pem' } });
    const c = mac('c'); const S = c.db.setSetting; const E = c.secure.encrypt;
    S('adsGoogleService', E(JSON.stringify({ client_email: 'ucet@q.iam.gserviceaccount.com', private_key: klice.privateKey })));
    S('ga4Enabled', '1'); S('ga4Provider', 'google'); S('ga4PropertyIds', '["111","222"]'); S('ga4PropertyId', '111'); S('ga4Properties', '[{"id":"111","name":"CZ"},{"id":"222","name":"SK"}]');
    for (const [k, v] of Object.entries({ anthropicApiKey: 'ak', upgatesKey: 'uk', chatAnonKey: 'ck', packetaPassword: 'pp', openaiApiKey: 'ok' })) S(k, E(v));
    Object.entries({ upgatesUrl: 'https://q.admin.s1.upgates.com', upgatesLogin: 'api', draftModel: 'claude-sonnet-5-1', categoryFeedUrl: 'https://x/k.xml', notifyChatMode: 'repeat', notifyChatEvery: '20', theme: 'dark', ga4LastError: '' }).forEach(([k, v]) => S(k, v));
    S('vaultPass', E('heslo-trezoru'));
    S('adsSklikToken', 'enc:cizi'); // klíčenka jiného Macu — nejde přečíst
    const z = JSON.parse(JSON.stringify(c.settings.exportConfig('h')));
    const dotazy = [];
    const P = telefon({ nahrady: { fetch: q => {
      dotazy.push(q); const o = x => ({ status: 200, hlavicky: { 'content-type': 'application/json' }, telo: Buffer.from(JSON.stringify(x)).toString('base64'), url: q.url });
      if (/oauth2/.test(q.url)) return o({ access_token: 'tok', expires_in: 3600 });
      if (/api.anthropic.com/.test(q.url)) return o({ data: [{ id: 'claude-sonnet-5-6', display_name: 'Claude Sonnet 5.6', created_at: '2026-12-01T00:00:00Z' }] });
      if (/analyticsdata/.test(q.url)) {
        const t = JSON.parse(Buffer.from(q.telo, 'base64').toString()); const jeden = r => ({ dimensionHeaders: (r.dimensions ?? []).map(d => ({ name: d.name })), metricHeaders: (r.metrics ?? []).map(m => ({ name: m.name })), rows: [{ dimensionValues: (r.dimensions ?? []).map(() => ({ value: 'google / cpc' })), metricValues: (r.metrics ?? []).map(() => ({ value: '50' })) }] });
        return o(t.requests ? { reports: t.requests.map(jeden) } : jeden(t));
      }
      return o({});
    } } });
    const hlaska = await P.volej('config:importData', z, 'h');
    ok('obnovení řekne, který klíč v záloze chyběl', /chybí čitelné klíče: Sklik/.test(hlaska), hlaska);
    const g = await P.volej('ga4:get');
    ok('Google Analytics: servisní účet, weby i zapnutí', g.ready && g.serviceEmail === 'ucet@q.iam.gserviceaccount.com' && g.propertyIds.length === 2 && g.apps.length === 2, g);
    const sn = await P.volej('ga4:snapshot', true);
    ok('a čísla se opravdu stáhnou', sn?.window?.sessions > 0 && !sn.error, { sn, chyba: (await P.volej('ga4:get')).lastError });
    const jwt = new URLSearchParams(Buffer.from(dotazy.find(q => /oauth2/.test(q.url)).telo, 'base64').toString()).get('assertion').split('.');
    ok('přihlášení je správně podepsané', createVerify('RSA-SHA256').update(`${jwt[0]}.${jwt[1]}`).verify(klice.publicKey, Buffer.from(jwt[2], 'base64url')));
    const n = await P.volej('settings:get');
    ok('obecné nastavení do posledního políčka', n.hasApiKey && !n.secretsLocked && n.draftModel === 'claude-sonnet-5-1' && n.categoryFeedUrl === 'https://x/k.xml' && n.notifyChatMode === 'repeat' && n.notifyChatEvery === 20 && n.theme === 'dark', n);
    const mo = await P.volej('modely:zkontroluj');
    ok('modely AI', (mo.ulohy ?? (await P.volej('modely:stav')).ulohy).find(u => u.id === 'psani').model === 'claude-sonnet-5-1', mo);
    ok('Zásilkovna', (await P.volej('packeta:setup')).hasPassword === true);
    ok('heslo trezoru', (await P.volej('vault:status')).unlocked === true);
    await P.volej('settings:save', { categoryFeedUrl: 'https://y', notifyChatEvery: 5 });
    ok('a dá se měnit', (await P.volej('settings:get')).notifyChatEvery === 5);
    const stara = JSON.parse(JSON.stringify(z)); stara.settings.adsMetaToken = 'enc:abcd'; delete stara.neprectene;
    ok('záloha ze staré verze se přizná, že klíč nenese', /Meta reklamy/.test(await telefon({}).volej('config:importData', stara, 'h')));
    mac('a');
  }

  /* ---------- sdílená složka ---------- */
  console.log('\nsdílená složka Mac ↔ iPhone');
  const sd = fs.mkdtempSync(path.join(os.tmpdir(), 'sdilena-'));
  mac('a');
  a.db.setSetting('syncFolder', sd); a.db.setSetting('syncEnabled', '1');
  a.vault.setVaultPassphrase('trezor-heslo-123');
  const f = telefon({ slozka: sd, id: 'telefon-0002' });
  f.db.prepare("INSERT INTO settings VALUES ('syncEnabled','1')").run();
  /* iCloud soubor ještě nestáhl: telefon ho nesmí přepsat svou prázdnou verzí */
  const NA = path.join(sd, 'nastaveni-aplikace.json'); const ZA = path.join(sd, '.nastaveni-aplikace.json.icloud');
  fs.renameSync(NA, ZA);
  await f.volej('jadro:sync');
  ok('nestažené nastavení z iCloudu telefon nepřepíše', !fs.existsSync(NA));
  fs.renameSync(ZA, NA);
  await f.volej('jadro:sync');
  ok('nastavení dorazí i bez hesla trezoru', f.db.prepare("SELECT value FROM settings WHERE key='brandPrompt'").get()?.value === bezna.brandPrompt);
  ok('klíče bez hesla ne', !f.klicenka.get('hlidacKlic'));
  const st0 = await f.volej('odeslani:stav');
  ok('podání přes API řekne, že chybí heslo trezoru', st0.slozka && st0.trezor === 'zamceny' && st0.dopravci.every(d => !d.pripraveno), st0);
  let spatne = ''; await f.volej('vault:set', 'uplne-jine-heslo').catch(e => { spatne = e.message; });
  ok('špatné heslo trezoru neprojde', /neotevře/.test(spatne), spatne);
  await f.volej('vault:set', 'trezor-heslo-123');
  ok('se správným dorazí všechny klíče', TAJNE.every(k => f.klicenka.get(k)), TAJNE.filter(k => !f.klicenka.get(k)));
  a.db.setSetting('pplApi', JSON.stringify({ clientId: 'c' })); a.db.setSetting('pplApiSecret', a.secure.encrypt('s')); mac('a'); a.vault.syncVault();
  const st1 = await f.volej('odeslani:stav');
  ok('klíče dopravců přidané na Macu jsou na telefonu samy', st1.trezor === 'odemceny' && ['zasilkovna', 'ppl'].every(id => st1.dopravci.find(d => d.id === id).pripraveno), st1);
  ok('účet i s heslem', f.db.prepare("SELECT email FROM accounts").get()?.email === 'info@q.cz' && f.klicenka.get('mail-pass-info@q.cz') === 'heslo ěšč');
  ok('heslo trezoru leží v klíčence', f.klicenka.get('vaultPass') === 'trezor-heslo-123' && !f.db.prepare("SELECT 1 FROM settings WHERE key='vaultPass'").get());
  f.klicenka.set('openaiApiKey', 'novy-klic-z-telefonu');
  f.db.prepare("UPDATE settings SET value='Nový text' WHERE key='brandPrompt'").run();
  await new Promise(r => setTimeout(r, 15)); await f.volej('jadro:sync');
  mac('a'); a.vault.syncVault();
  ok('změna klíče na telefonu dojede na Mac', a.secure.decrypt(a.db.getSetting('openaiApiKey')) === 'novy-klic-z-telefonu');
  ok('změna nastavení taky', a.db.getSetting('brandPrompt') === 'Nový text');
  ok('ve složce není klíč čitelně', !fs.readdirSync(sd).some(j => j.endsWith('.json') && /novy-klic|tajne-/.test(fs.readFileSync(path.join(sd, j), 'utf8'))));
  ok('jméno zařízení zůstává každému svoje', a.db.getSetting('deviceId') === 'mac-a-0001');

  console.log('\nzásilky');
  const ted = new Date().toISOString();
  da.prepare('DELETE FROM zasilky_sled').run();
  da.prepare("INSERT INTO zasilky_sled (code,cislo,dopravce,faze,stav,kontrola_kdy,vytvoreno) VALUES ('1001','Z1234567890','zasilkovna','ready','Čeká na výdejně',?,?)").run(ted, ted);
  a.sdileni.syncZasilky(sd);
  await f.volej('jadro:sync');
  ok('zásilka z Macu je na telefonu', (await f.volej('sledovani:seznam'))[0]?.stav === 'Čeká na výdejně');
  const f2 = telefon({ slozka: sd, id: 'telefon-0003', nahrady: { zasilka: (d, c) => ({ phase: 'problem', stage: 'Vrací se', description: `${d} ${c}`, at: ted }) } });
  f2.db.prepare("INSERT INTO settings VALUES ('syncEnabled','1')").run();
  await f2.volej('jadro:sync'); await new Promise(r => setTimeout(r, 10));
  const zk = await f2.volej('sledovani:zkontroluj', [{ code: '1001', cislo: 'Z1234567890' }]);
  ok('telefon se umí zeptat dopravce sám', zk.zkontrolovano === 1 && (await f2.volej('sledovani:prehled')).problem === 1, zk);
  await f2.volej('jadro:sync'); mac('a'); a.sdileni.syncZasilky(sd);
  ok('a Mac převezme novější stav', a.sled.prehled().problem === 1);
  await new Promise(r => setTimeout(r, 10));
  await f2.volej('sledovani:odeber', '1001', 'Z1234567890'); await f2.volej('jadro:sync');
  mac('a'); a.sdileni.syncZasilky(sd);
  ok('odebraná se nevrací', da.prepare('SELECT COUNT(*) AS n FROM zasilky_sled').get().n === 0);

  console.log('\nkomu zavolat');
  const { potrebujeZavolat, casStavu } = require(path.join(DIST, '../shared/zasilky.js'));
  const den = o => new Date(Date.now() + o * 86_400_000);
  const cz = d => `${d.getDate()}. ${d.getMonth() + 1}. ${d.getFullYear()} 00:05`;
  ok('české datum dopravce', casStavu('29. 12. 2026 14:05') === new Date(2026, 11, 29, 14, 5).getTime());
  ok('leží na výdejně 6 dní', potrebujeZavolat({ faze: 'ready', stavKdy: cz(den(-6)), vytvoreno: '' }) === 'leží na výdejně 6 dní', potrebujeZavolat({ faze: 'ready', stavKdy: cz(den(-6)), vytvoreno: '' }));
  ok('dva dny na výdejně se neřeší', potrebujeZavolat({ faze: 'ready', stavKdy: cz(den(-2)), vytvoreno: '' }) === '');
  ok('doručená taky ne', potrebujeZavolat({ faze: 'delivered', stavKdy: '', vytvoreno: den(-30).toISOString() }) === '');

  console.log('\npříspěvky');
  const zitra = new Date(Date.now() + 86_400_000 * 0.6).toISOString().slice(0, 16).replace('T', ' ');
  const p2 = a.ig.createPost({ kind: 'new', brief: 'Motýlky', planAt: zitra, planTitle: 'Motýlky zítra' });
  a.ig.setPostMedia(p2, [{ path: '/Users/x/a.jpg', mime: 'image/jpeg', isVideo: false }]);
  a.ig.saveCaptions(p2, [{ lang: 'CS', variants: ['Motýlky k saku'] }]);
  const p3 = a.ig.createPost({ kind: 'new', brief: 'Kšandy', planAt: zitra, planTitle: 'Kšandy bez fotky' });
  fs.writeFileSync(path.join(sd, 'igposts.json'), JSON.stringify({ posts: a.ig.postsForShare() }));
  await f.volej('jadro:sync');
  const al = await f.volej('ig:alerts');
  ok('chybí jen schválení, ne fotka (ta je na Macu)', al.find(x => x.title === 'Motýlky zítra')?.kind === 'approve', al);
  ok('u druhého opravdu chybí fotka', al.find(x => x.title === 'Kšandy bez fotky')?.kind === 'media', al);
  const kS = await f.volej('ig:keSchvaleni');
  const m = kS.find(x => x.title === 'Motýlky zítra');
  ok('v seznamu je text i počet fotek', m?.media === 1 && m.jinde === true && m.texty[0]?.text === 'Motýlky k saku', m);
  f.db.prepare("INSERT INTO zasilky_sled (code,cislo,dopravce,faze,vytvoreno) VALUES ('77','Z7777777777','zasilkovna','problem',?)").run(ted);
  const pr = await f.volej('jadro:pripominky');
  ok('telefon připomene fotku, schválení i vrácenou zásilku', pr.length === 3 && pr.some(x => /Chybí fotka/.test(x.titulek)) && pr.some(x => /schválení/.test(x.titulek)) && pr.some(x => x.nastroj === 'zasilky'), pr);
  ok('a podruhé už ne', (await f.volej('jadro:pripominky')).length === 0);
  await new Promise(r => setTimeout(r, 10));
  await f.volej('ig:approve', m.id, true); await f.volej('jadro:sync');
  mac('a'); a.ig.applyPostsShare(JSON.parse(fs.readFileSync(path.join(sd, 'igposts.json'), 'utf8')).posts);
  ok('schválení z telefonu dojede na Mac', a.ig.getPost(p2).approved === true && a.ig.getPost(p2).media.length === 1 && a.ig.getPost(p3).approved === false);

  console.log('\nreklamy');
  da.prepare('DELETE FROM ads_proposals').run(); da.prepare('DELETE FROM ads_changes').run();
  da.prepare("INSERT INTO ads_proposals (id,fingerprint,kind,title,why,impact,ops_json,status,created_at,updated_at) VALUES ('n1','fp','budget','Přidat rozpočet','Vydělává',900,'[]','open',?,?)").run(ted, ted);
  a.navrhy.shareProposals();
  a.sdileni.vystavPrehledReklam(sd, dni => ({ days: dni, cost: { value: 100 * dni, prev: 1 } }));
  const r1 = await f.volej('ads:telefon');
  ok('souhrn i návrh jsou na telefonu', r1.prehled?.obdobi['30'].cost.value === 3000 && r1.navrhy[0]?.title === 'Přidat rozpočet', r1);
  a.sdileni.vystavPrehledReklam(sd, () => ({}), 0, { proAi: 'Kampaň PMax prodělává 900 Kč', signaly: [{ kind: 'watch', text: 'Reklama', basis: '' }] });
  const pod = await f.volej('digest:podklady');
  ok('AI přehled na telefonu dostane reklamy i zadání z Macu', /PMax/.test(pod.reklamy) && pod.signaly.length === 1 && /reklamy/.test(pod.zadani) && pod.zadaniDotaz.length > 100, pod);
  a.sdileni.vystavPrehledReklam(sd, dni => ({ days: dni, cost: { value: 100 * dni, prev: 1 } }));

  console.log('\nfotky a loga v podpisu');
  {
    mac('a');
    const O = a.obrazky; const D = a.db.getDb();
    const soub = (j, b) => { const c = path.join(user('a'), j); fs.writeFileSync(c, Buffer.from(b)); return c; };
    D.prepare('DELETE FROM persons').run();
    D.prepare("INSERT INTO persons (name, position, photo_path) VALUES ('Petra','',?),('David','',?)").run(soub('petra.jpg', [1, 2, 3]), soub('david.jpg', [4, 5]));
    const ucet = D.prepare('SELECT email FROM accounts').get().email;
    D.prepare('UPDATE accounts SET signature_logo = ? WHERE email = ?').run(soub('l.png', [9, 9]), ucet);
    a.db.setSetting('voucherLogo', soub('v.png', [7]));
    O.srovnejObrazky(sd);
    f.db.exec("DELETE FROM persons; INSERT INTO persons (name, position) VALUES ('Petra',''),('David','');");
    f.db.prepare('DELETE FROM accounts').run();
    f.db.prepare("INSERT INTO accounts (name,email,imap_host,imap_port,smtp_host,smtp_port,username,pass_enc) VALUES ('Q',?,'',993,'',465,'','')").run(ucet);
    await f.volej('jadro:sync');
    const cti = (q, ...p) => { const c = Object.values(f.db.prepare(q).get(...p) ?? {})[0]; return c && fs.existsSync(c) ? [...fs.readFileSync(c)].join() : String(c ?? ''); };
    ok('fotky osob dojedou', cti("SELECT photo_path FROM persons WHERE name='Petra'") === '1,2,3' && cti("SELECT photo_path FROM persons WHERE name='David'") === '4,5');
    ok('logo účtu i logo na poukazu', cti('SELECT signature_logo FROM accounts WHERE email=?', ucet) === '9,9' && cti("SELECT value FROM settings WHERE key='voucherLogo'") === '7');
    f.db.exec("UPDATE persons SET photo_path = NULL WHERE name='Petra'");
    await f.volej('jadro:sync'); mac('a');
    ok('ztracená fotka se na telefonu vrátí a na Macu zůstane', cti("SELECT photo_path FROM persons WHERE name='Petra'") === '1,2,3' && O.srovnejObrazky(sd) === 0);
    D.prepare("UPDATE persons SET photo_path=? WHERE name='Petra'").run(soub('petra2.jpg', [8, 8, 8, 8]));
    O.srovnejObrazky(sd); await f.volej('jadro:sync');
    ok('vyměněná fotka přijde všude', cti("SELECT photo_path FROM persons WHERE name='Petra'") === '8,8,8,8');
    mac('a');
    const dv = a.settings.listPersons().find(x => x.name === 'David');
    a.settings.savePerson({ ...dv, photoPath: null }); O.srovnejObrazky(sd); await f.volej('jadro:sync');
    ok('odebraná fotka zmizí i jinde, ostatní zůstanou', cti("SELECT photo_path FROM persons WHERE name='David'") === '' && cti("SELECT photo_path FROM persons WHERE name='Petra'") === '8,8,8,8');
    mac('a');
  }

  await new Promise(r => setTimeout(r, 10));
  await f.volej('ads:decide', 'n1', 'approve'); await f.volej('jadro:sync');
  mac('a'); a.navrhy.shareProposals();
  ok('schválený návrh čeká na Macu na provedení', a.navrhy.getProposal('n1').status === 'approved' && /iPhone/.test(a.navrhy.getProposal('n1').decidedBy), a.navrhy.getProposal('n1'));

  /* ---------- poukazy ---------- */
  console.log('\npoukazy');
  const kupony = new Map(); let smazano = 0; let pdf = [];
  const svet = (o = {}) => {
    let obsah = null; let url = ''; let posledni = '';
    return {
      objednavka: () => ({ orderNumber: '20261234', lang: 'cz', customerEmail: 'jana@x.cz', billing: { name: 'Jana Nová' }, placedAt: ted, items: [{ title: 'Dárkový poukaz 1 000 Kč', qty: 1, price: '1 000 Kč', code: 'DP1000' }] }),
      feed: () => ({ orders: 1 }), poukazySync: () => null, poukazyBrzy: () => null,
      poukazPdf: spec => { if (o.pdfPadne) throw new Error('PDF se nevysázelo'); pdf.push(spec); return spec.codes.map(c => `/tmp/${c}.pdf`); },
      okno: (id, akce, arg, _x) => {
        const hlas = u => setTimeout(() => o.t.okno(id, u, url), 1);
        if (akce === 'otevri') {
          url = arg.url;
          if (/do=deleteVoucher/.test(url)) smazano++;
          if (/edit\/\?discount_voucher_id=77/.test(url)) obsah = posledni;
          hlas('nacteno');
          return true;
        }
        if (akce !== 'skript') return true;
        const k = arg.kod;
        const cesta = url.replace(/^https?:\/\/[^/]+/, '');
        if (k.includes('const P = ')) { const P = JSON.parse(k.match(/const P = (.*);\n/)[1]); posledni = P; return { id: '77', kod: P.kod || 'UPG123' }; }
        if (k.includes("nacteno: document.readyState")) return { heslo: false, cesta, formular: /edit/.test(url), nacteno: true };
        if (k.includes('kandidati')) return { href: 'https://q.admin.s1.upgates.com/setup/shop/discount-voucher/edit/', klik: false };
        if (k.includes('__qmPred = 1')) { kupony.set('UPG123', posledni); return 'klik'; }
        if (k.includes('__qmPred === 1')) return false;
        if (k.includes('voucher_code') && k.includes('aktivni')) return { kod: obsah.kod || 'UPG123', cena: String(obsah.hodnota), procento: '', poznamka: obsah.poznamka, mena: obsah.mena, platnostDo: obsah.platnostDo, typ: obsah.typ, aktivni: true };
        if (k.includes('alert-danger')) return '';
        return null;
      }
    };
  };
  const pt = (o = {}) => {
    const n = svet(o); const x = telefon({ nahrady: n });
    o.t = { okno: null }; const puv = n.okno; n.okno = (...a) => { o.t.okno = a[a.length - 1].okno; return puv(...a); };
    x.db.prepare("INSERT INTO settings VALUES ('upgatesUrl','https://q.admin.s1.upgates.com')").run();
    x.db.prepare("INSERT INTO voucher_templates (id,name,value,unit,lang,code_mode,fixed_code) VALUES ('t1','Poukaz 1000','1000','CZK','cz','upgates','{\"mesicu\":12}')").run();
    return x;
  };
  const v = pt();
  await v.volej('jadro:priprav');
  const info = await v.volej('vouchers:forOrder', 5);
  ok('telefon pozná koupený poukaz a šablonu', info?.polozky[0]?.sablona?.id === 't1' && info.polozky[0].sablona.zUpgates === true, info);
  await v.volej('vouchers:saveMailTexts', { cz: { predmet: 'Poukaz {cislo}', text: 'Ahoj{jmeno_carka}: {kody}' } });
  const mail = await v.volej('vouchers:mailForOrder', 5, {});
  ok('založí kupón v Upgates a připraví e-mail', mail.subject === 'Poukaz 20261234' && mail.body === 'Ahoj, Jana Nová: UPG123' && mail.files[0] === '/tmp/UPG123.pdf' && mail.to === 'jana@x.cz', mail);
  ok('kupón nese objednávku a platnost', /obj\. 20261234/.test(kupony.get('UPG123')?.poznamka ?? '') && kupony.get('UPG123').platnostDo > '2027', kupony.get('UPG123'));
  let podruhe = ''; await v.volej('vouchers:mailForOrder', 5, {}).catch(e => { podruhe = e.message; });
  ok('podruhé tentýž poukaz nevydá', /UZ_VYDANO/.test(podruhe), podruhe);
  await v.volej('vouchers:release', 't1', 'UPG123');
  ok('neodeslaný e-mail kupón zase smaže', smazano === 1 && v.db.prepare('SELECT COUNT(*) AS n FROM voucher_codes').get().n === 0, smazano);
  const vl = await v.volej('vouchers:useCustom', { value: '500', unit: 'CZK', validUntil: '2027-06-30', lang: 'cz', note: '' }, { minObjednavka: '1500', vAkci: true, predpona: '' }, 1, 'petr@x.cz');
  ok('vlastní poukaz s kódem z Upgates', vl.codes[0] === 'UPG123' && vl.vydane[0].sablona === '_vlastni' && pdf.at(-1).value === '500', vl);
  smazano = 0;
  const v2 = pt({ pdfPadne: true });
  await v2.volej('vouchers:use', 't1', 'x').catch(() => {});
  ok('když se PDF nevysází, kupón v e-shopu nezůstane', smazano === 1 && v2.db.prepare('SELECT COUNT(*) AS n FROM voucher_codes').get().n === 0, smazano);

  /* ---------- recenze ---------- */
  console.log('\nrecenze');
  const pozadavky = [];
  const rt = telefon({ nahrady: {
    fetch: q => { pozadavky.push(q); return { status: 200, hlavicky: {}, telo: Buffer.from('{}').toString('base64'), url: q.url }; },
    ai: (_m, _s, u) => JSON.stringify(JSON.parse(u).map(x => ({ sk: x && `sk:${x}`, en: x && `en:${x}` })))
  } });
  rt.klicenka.set('webTextsKey', 'servisni'); rt.db.prepare("INSERT INTO settings VALUES ('webTextsUrl','https://p.supabase.co')").run();
  const foto = path.join(rt.datadir, 'foto.jpg'); fs.writeFileSync(foto, Buffer.from([255, 216, 0, 200]));
  const adresa = await rt.volej('reviews:nahrajFotku', foto);
  ok('fotka se nahraje do úložiště', /^https:\/\/p\.supabase\.co\/storage\/v1\/object\/public\/web\/recenze\/[\w-]+\.jpg$/.test(adresa) && Buffer.from(pozadavky[0].telo, 'base64').equals(fs.readFileSync(foto)) && pozadavky[0].hlavicky.authorization === 'Bearer servisni', adresa);
  const st = await rt.volej('reviews:save', { image: adresa, width: 10, height: 10, sort: await rt.volej('reviews:nextSort'), active: true, langs: { cz: { caption: 'Svatba', review: 'Skvělé', name: 'Jana' } } });
  await rt.volej('reviews:translate', st.items[0].id);
  const po = await rt.volej('reviews:publish');
  const vyst = JSON.parse(Buffer.from(pozadavky.at(-1).telo, 'base64').toString());
  ok('zveřejní se i s překladem', po.dirty === false && vyst.items[0].sk.reviewText === 'sk:Skvělé' && vyst.items[0].cz.reviewName === 'Jana', vyst);

  /* ---------- fotky k produktu ---------- */
  console.log('\nfotky z telefonu');
  aktivni = 'a';
  const inbox = path.join(sd, 'fotky-z-telefonu', 'KR-12'); fs.mkdirSync(inbox, { recursive: true }); fs.writeFileSync(path.join(inbox, 'telefon-1.jpg'), 'x');
  const Module = require('module'); const puvodni = Module._load;
  Module._load = function (r, p, i) { return /mediashop$/.test(r) ? {} : /appsync$/.test(r) ? { getSyncConfig: () => ({ folder: sd, enabled: true }) } : puvodni.call(this, r, p, i); };
  for (const k of Object.keys(require.cache)) if (k.startsWith(DIST)) delete require.cache[k];
  const fotky = require(path.join(DIST, 'fotky/index.js'));
  ok('Mac fotku převezme do knihovny', fotky.prevezmiZTelefonu(sd) === 1 && fs.existsSync(path.join(sd, 'Fotky produktů', 'KR-12', 'foceni', 'telefon-1.jpg')) && !fs.existsSync(inbox));

  /* ---------- tisk ---------- */
  console.log('\ntisk štítků a faktur');
  {
    const { PDFDocument } = require('pdf-lib');
    const stranky = async (pocet, w = 595, v = 842) => { const d = await PDFDocument.create(); for (let i = 0; i < pocet; i++) d.addPage([w, v]).drawRectangle({ x: 20, y: 20, width: 50, height: 50 }); return Buffer.from(await d.save()); };
    const strany = async b64 => (await PDFDocument.load(Buffer.from(b64, 'base64'))).getPages().map(p => { const s = p.getSize(); return [Math.round(s.width), Math.round(s.height)]; });
    const tisky = []; const sdilene = []; const ble = []; const stazene = []; let zrusit = false; let odhlasen = false; const podano = [];
    const S = fs.mkdtempSync(path.join(os.tmpdir(), 'tisk-'));
    const nahrady = {
      vykresli: (fn, a) => {
        const [, o] = JSON.parse(a);
        if (fn === 'rastr') return JSON.stringify([{ png: '', bajty: Buffer.alloc(Math.ceil(o.w / 8) * o.h).toString('base64'), w: o.w, h: o.h }]);
        return JSON.stringify([{ strana: 0, box: [0, 0, 283, 425], text: 'x' }]);
      },
      tiskPdf: o => { if (zrusit) return false; tisky.push(o); return true; },
      sdilejPdf: o => { sdilene.push(o); return true; },
      vyberTiskarnu: () => ({ url: 'ipps://brother.local/ipp/print', nazev: 'Brother DCP' }),
      bleHledej: sluzby => ({ id: 'AA-1', nazev: 'Y428BT', sluzba: sluzby[0] }),
      bleTiskni: (kam, ulohy) => { ble.push({ kam, ulohy }); return ulohy.length; },
      stahniOknem: async url => {
        stazene.push(url);
        if (odhlasen) return { status: 200, typ: 'text/html', telo: Buffer.from(`<html><head>${' '.repeat(900)}</head><input type="password">`).toString('base64') };
        return { status: 200, typ: 'application/pdf', telo: (await stranky(1)).toString('base64') };
      },
      okno: () => true,
      fetch: async q => { podano.push(Buffer.from(q.telo ?? '', 'base64').toString());
        const t = podano.at(-1); const xml = /packetsLabelsPdf|packetLabelPdf/.test(t) ? `<response><status>ok</status><result>${(await stranky(1, 283, 425)).toString('base64')}</result></response>` : '<response><status>ok</status><result><id>1234567890</id><barcode>Z1234567890</barcode></result></response>';
        return { status: 200, hlavicky: {}, telo: Buffer.from(xml).toString('base64'), url: q.url }; }
    };
    const T = telefon({ slozka: S, id: 'telefon-tisk', nahrady });
    const nast = (k, h) => T.db.prepare('INSERT OR REPLACE INTO settings (key,value) VALUES (?,?)').run(k, typeof h === 'string' ? h : JSON.stringify(h));
    const obj = (x, code, doprava, o = {}) => x.prepare(`INSERT INTO shop_orders (code,market,name,email,phone,currency,total,shipment,payment,invoice,created_at,pickup_id,weight,postal_json,billing_json,items_json,note)
      VALUES (?,?,'Jana Nová','jana@x.cz','+420777123456','CZK',990,?,'Kartou',?,?,?,300,?,?,'[{"title":"Kravata","qty":1,"price":990}]','')`)
      .run(code, 'cz', doprava, o.faktura ?? '', ted.slice(0, 10), o.misto ?? '', ...Array(2).fill('{"name":"Jana Nová","street":"Dlouhá 12","city":"Ostrava","zip":"70030","country":"CZ"}'));
    nast('syncEnabled', '1');
    nast('tiskStitku', { rezim: 'system', tiskarna: 'Mac_fronta', a4Tiskarna: 'Mac_A4', dopravci: { ppl: { kam: 'a4', arch: '4xA6' } } });
    nast('packetaSender', 'quentino.cz'); T.klicenka.set('packetaPassword', 'heslo-zasilkovny');
    await T.volej('jadro:priprav');
    const n0 = await T.volej('tisk:nastaveni');
    ok('dopravci a archy se převezmou z Macu, tiskárna ne', n0.dopravci.ppl.kam === 'a4' && !n0.tiskarna && !n0.a4Tiskarna, n0);
    const vy = await T.volej('tisk:vyberTiskarnu');
    await T.volej('tisk:ulozNastaveni', { a4Tiskarna: vy.vybrana });
    ok('vybraná tiskárna se pamatuje a na Macu zůstává jeho', (await T.volej('tisk:tiskarny'))[0].popis === 'Brother DCP'
      && JSON.parse(T.db.prepare("SELECT value FROM settings WHERE key='tiskStitku'").get().value).a4Tiskarna === 'Mac_A4');
    const za = await T.volej('tisk:zkusebniArch', '4xA6');
    ok('zkušební arch A4', za.vytisknuto === 1 && tisky.at(-1).tiskarna === 'ipps://brother.local/ipp/print' && JSON.stringify(await strany(tisky.at(-1).pdf)) === '[[595,842]]', za);

    /* štítek z administrace PPL, který stáhl Mac */
    obj(T.db, '2001', 'PPL');
    const maly = await stranky(1, 283, 425);
    fs.mkdirSync(path.join(S, 'stitky'), { recursive: true });
    fs.writeFileSync(path.join(S, 'stitky', '2001.pdf'), maly);
    fs.writeFileSync(path.join(S, 'stitky', 'macmacma.json'), JSON.stringify({ podani: [{ code: '2001', dopravce: 'ppl', zpusob: 'portál', kdy: ted }, { code: '2002', dopravce: 'zasilkovna', zpusob: 'API', kdy: ted, zasilka: { packet_id: '7777777777', barcode: 'Z7777777777', carrier_id: '' } }, { code: '2004', dopravce: 'zasilkovna', zpusob: 'administrace', kdy: ted }],
      stitky: [{ code: '2001', dopravce: 'ppl', cislo: '40012345678', zdroj: 'administrace', kdy: ted, vytisknuto: '' }] }));
    await T.volej('jadro:sync');
    const st1 = await T.volej('stitky:stav', ['2001']);
    ok('štítek z Macu je v telefonu', Object.keys(st1).length === 1 || st1.length === 1, st1);
    tisky.length = 0;
    const t1 = await T.volej('stitky:tiskni', ['2001'], {});
    ok('a vytiskne se na A4', tisky.length === 1 && JSON.stringify(await strany(tisky[0].pdf)) === '[[595,842]]' && t1.tisk?.vytisknuto !== 0, t1);
    ok('načatý arch si pamatuje další políčko', (await T.volej('tisk:nastaveni')).archStart['4xA6'] === 2, (await T.volej('tisk:nastaveni')).archStart);
    zrusit = true; const predtim = (await T.volej('tisk:nastaveni')).archStart['4xA6'];
    await T.volej('stitky:tiskni', ['2001'], {}).catch(() => {});
    ok('zrušený tisk políčko neubere', (await T.volej('tisk:nastaveni')).archStart['4xA6'] === predtim); zrusit = false;

    /* Zásilkovna: podání z telefonu, a ne podruhé */
    obj(T.db, '2002', 'Zásilkovna', { misto: '123' }); obj(T.db, '2003', 'Zásilkovna', { misto: '123' });
    const plan = await T.volej('odeslani:plan', ['2001', '2002', '2003']);
    const zas = JSON.stringify(plan);
    ok('plán odeslání ví, co už podal Mac', /2003/.test(zas), plan);
    podano.length = 0; tisky.length = 0;
    await T.volej('tisk:ulozNastaveni', { rezim: 'bluetooth', bleId: 'AA-1', bleNazev: 'Y428BT' });
    const r3 = await T.volej('stitky:tiskni', ['2003'], { podat: true });
    ok('podá zásilku u Zásilkovny a štítek pošle na Bluetooth', podano.some(x => /createPacket/.test(x) && /2003/.test(x)) && ble.length === 1 && ble[0].kam.nazev === 'Y428BT' && /^SIZE|SIZE /.test(Buffer.from(ble[0].ulohy[0], 'base64').toString('latin1').slice(0, 200)), { r3, podano: podano.map(x => x.slice(0, 160)), ble: ble.length });
    podano.length = 0;
    const r2 = await T.volej('stitky:tiskni', ['2002'], { podat: true }).catch(e => ({ chyba: e.message }));
    ok('co podal Mac, telefon znovu nezaloží, jen stáhne štítek', !podano.some(x => /createPacket/.test(x)) && podano.some(x => /7777777777/.test(x)) && r2.hotove?.[0] === '2002', { r2, podano: podano.map(x => x.slice(0, 200)) });

    obj(T.db, '2004', 'Zásilkovna', { misto: '123' }); podano.length = 0;
    const r4 = await T.volej('stitky:tiskni', ['2004'], { podat: true });
    ok('ani když o zásilce nezná číslo', !podano.length && /už je podaná/.test(r4.chybi[0]?.proc), r4);

    /* a zpátky na Mac */
    mac('a'); a.db.getDb().prepare("INSERT OR IGNORE INTO shop_orders (code,market) VALUES ('2003','cz')").run();
    a.sdileni.syncDoklady(S);
    const naMacu = a.db.getDb().prepare("SELECT * FROM stitky_obj WHERE code='2003'").get();
    ok('štítek i podání z telefonu má i Mac', !!naMacu && fs.readFileSync(naMacu.soubor).subarray(0, 4).toString() === '%PDF' && !!a.db.getDb().prepare("SELECT 1 FROM podani_obj WHERE code='2003'").get(), naMacu);
    ok('druhé srovnání už nic nemění', a.sdileni.syncDoklady(S) === 0);

    /* faktury */
    obj(T.db, '3001', 'PPL', { faktura: '260001' }); obj(T.db, '3002', 'PPL', { faktura: '260002' });
    nast('invoiceTemplate', 'https://q.admin.s1.upgates.com/manager/orders/view-invoice/{invoice}'); nast('upgatesUrl', 'https://q.admin.s1.upgates.com');
    const klic = fs.readFileSync(path.join(__dirname, '../src/main/invoices.ts'), 'utf8').match(/const TPL_KEY = '(\w+)'/)[1];
    nast(klic, 'https://q.admin.s1.upgates.com/manager/orders/view-invoice/{invoice}');
    fs.mkdirSync(path.join(mac('a') && user('a'), 'faktury'), { recursive: true });
    fs.writeFileSync(path.join(user('a'), 'faktury', '260001.pdf'), await stranky(2));
    ok('Mac vystaví stažené faktury', a.sdileni.vystavFaktury(S) === 1 && fs.existsSync(path.join(S, 'faktury', '260001.pdf')));
    tisky.length = 0;
    const fa = await T.volej('invoices:download', ['3001', '3002']);
    ok('faktury se vytisknou v jedné úloze; tu z Macu telefon znovu nestahuje', fa.ok === 2 && fa.pages === 3 && fa.vytisknuto === true && tisky.length === 1 && stazene.length === 1 && /260002/.test(stazene[0]), { fa, stazene });
    const fp = await T.volej('invoices:download', ['3001'], 'pdf');
    ok('nebo se pošlou jako PDF', fp.ok === 1 && sdilene.length === 1 && /^faktury-/.test(sdilene[0].nazev), fp);
    obj(T.db, '3003', 'PPL', { faktura: '260003' }); odhlasen = true;
    const fo = await T.volej('invoices:download', ['3003']);
    ok('po odhlášení řekne o přihlášení', fo.needsLogin === true, fo);
    mac('a');
  }

  /* ---------- Swift a jádro mluví stejně ---------- */
  console.log('\nnapojení na Swift');
  const swift = fs.readFileSync(path.join(__dirname, '../ios/QuentinoApp/Services/Jadro.swift'), 'utf8') + ['Okna', 'VideoStrih'].map(x => fs.readFileSync(path.join(__dirname, `../ios/QuentinoApp/Services/${x}.swift`), 'utf8')).join('\n');
  const most = fs.readFileSync(path.join(__dirname, '../src/telefon/most.ts'), 'utf8');
  const funkce = [...most.match(/export interface Host \{([\s\S]*?)\n\}/)[1].matchAll(/^\s+(\w+)\(/gm)].map(x => x[1]);
  ok('Swift nabízí všechny funkce mostu', funkce.every(x => swift.includes(`add("${x}"`)), funkce.filter(x => !swift.includes(`add("${x}"`)));
  const zdroj = ['nahrady/ai', 'nahrady/appsync', 'nahrady/electron', 'nahrady/ordercard', 'nahrady/orderfeed', 'nahrady/voucher', 'nahrady/tiskTelefon', 'nahrady/render', 'nahrady/ordertrack', 'nahrady/instagram/obraz', 'zaklad', 'jadro'].map(x => fs.readFileSync(path.join(__dirname, `../src/telefon/${x}.ts`), 'utf8')).join('\n');
  const prace = [...new Set([...zdroj.matchAll(/cekej(?:Prubezne)?(?:<[^(]*>)?\('(\w+)'/g)].map(x => x[1]))];
  ok('a umí každou práci, o kterou jádro žádá', prace.length > 8 && prace.every(x => swift.includes(`case "${x}"`)), prace.filter(x => !swift.includes(`case "${x}"`)));
  const okno = [...new Set([...zdroj.matchAll(/this\.id, '(\w+)'/g)].map(x => x[1]))].filter(x => x !== 'zaloz');
  ok('i každou akci okna', okno.length > 5 && okno.every(x => swift.includes(`case "${x}"`)), okno.filter(x => !swift.includes(`case "${x}"`)));
  const nahrada = ['fs', 'crypto'].map(x => fs.readFileSync(path.join(__dirname, `../src/telefon/nahrady/${x}.ts`), 'utf8')).join('\n');
  const akce = [...new Set([...nahrada.matchAll(/(?:\bs|vola)\('(\w+)'/g)].map(x => x[1])), 'zamkni', 'odemkni'];
  ok('i práci se soubory a šifry', akce.length > 10 && akce.every(x => swift.includes(`case "${x}"`)), akce.filter(x => !swift.includes(`case "${x}"`)));

  console.log(bad ? `\n${bad} věcí nesedí` : '\nspolečné jádro sedí');
  process.exit(bad ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
