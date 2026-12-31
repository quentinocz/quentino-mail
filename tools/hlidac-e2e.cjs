/**
 * Hlídač naostro: skutečný Postgres + PostgREST + sestavená funkce v Deno,
 * proti falešnému IMAP serveru (TLS), falešnému Applu a falešnému ntfy.
 *
 *   PGBIN=/usr/lib/postgresql/16/bin PGRST=/tmp/pgrst/postgrest node tools/hlidac-e2e.cjs
 *
 * V běžném řetězci není — potřebuje Postgres, PostgREST a Deno.
 */
const { execFileSync, spawn } = require('child_process');
const crypto = require('crypto'); const fs = require('fs'); const http = require('http'); const os = require('os'); const path = require('path'); const tls = require('tls');
const { db: lokalni, DIST } = require('./ptrans/harness.cjs');
const PGBIN = process.env.PGBIN || '/usr/lib/postgresql/16/bin'; const PGRST = process.env.PGRST || 'postgrest';
const W = fs.mkdtempSync(path.join(os.tmpdir(), 'hlidac-')); fs.chmodSync(W, 0o777);
const P = { pg: 55432, rest: 55433, brana: 55434, fn: 55435, imap: 55436, apns: 55437, ntfy: 55438 };
let zle = 0; const deti = [];
const ok = (co, je, detail) => { if (!je) zle++; console.log(`  ${je ? '✓' : '✗'} ${co}`); if (!je && detail !== undefined) console.log('      ', JSON.stringify(detail)); };
const cekej = ms => new Promise(r => setTimeout(r, ms));
const sql = q => execFileSync('psql', ['-h', '127.0.0.1', '-p', String(P.pg), '-U', 'postgres', '-v', 'ON_ERROR_STOP=1', '-qAt', '-c', q], { encoding: 'utf8' }).trim();
const jwt = role => { const b = o => Buffer.from(JSON.stringify(o)).toString('base64url'); const h = `${b({ alg: 'HS256', typ: 'JWT' })}.${b({ role })}`; return `${h}.${crypto.createHmac('sha256', TAJ).update(h).digest('base64url')}`; };
const TAJ = 'x'.repeat(40); const KLIC = 'k'.repeat(64);
const od = u => crypto.createHmac('sha256', KLIC).update(u).digest('hex');

/* ---------- falešné servery ---------- */
const push = []; const ntfy = []; let apnsOdpoved = () => [200, {}]; let ntfyStav = 200;
const telo = req => new Promise(r => { let s = ''; req.on('data', d => { s += d; }); req.on('end', () => r(s)); });
http.createServer(async (q, s) => { const b = JSON.parse(await telo(q)); const [k, o] = apnsOdpoved(q); push.push({ token: q.url.split('/').pop(), h: q.headers, b, k }); s.writeHead(k); s.end(JSON.stringify(o)); }).listen(P.apns);
http.createServer(async (q, s) => { const b = await telo(q); if (q.method === 'POST' && ntfyStav === 200) ntfy.push(JSON.parse(b)); s.writeHead(ntfyStav); s.end('{}'); }).listen(P.ntfy);
// Supabase má REST pod /rest/v1
http.createServer((q, s) => { const r = http.request({ port: P.rest, path: q.url.replace('/rest/v1', ''), method: q.method, headers: q.headers }, o => { s.writeHead(o.statusCode, o.headers); o.pipe(s); }); r.on('error', () => { s.writeHead(502); s.end(); }); q.pipe(r); }).listen(P.brana);

const schranka = { platnost: 7, dalsi: 11, zpravy: [], heslo: 'tajné "heslo" {5}\\ ž', prihlaseni: 0, prikazy: [] };
const prijde = (raw, seen = false) => schranka.zpravy.push({ uid: schranka.dalsi++, raw: Buffer.from(raw.replace(/\r?\n/g, '\r\n')), seen });
function imapServer(key, cert) {
  tls.createServer({ key, cert }, s => {
    s.on('error', () => {});
    s.write('* OK Dovecot ready.\r\n');
    let buf = Buffer.alloc(0); let casti = []; let lit = 0; let radek = '';
    const proved = () => {
      const m = /^(\S+) (.*)$/s.exec(radek); const [, z, c] = m; const args = casti; radek = ''; casti = [];
      schranka.prikazy.push(c);
      if (/^LOGIN/.test(c)) { schranka.prihlaseni++; return s.write(args[0] === 'info@quentino.cz' && args[1] === schranka.heslo ? `* CAPABILITY IMAP4rev1\r\n${z} OK ok\r\n` : `${z} NO [AUTHENTICATIONFAILED] Authentication failed.\r\n`); }
      if (/^EXAMINE/.test(c)) return s.write(`* ${schranka.zpravy.length} EXISTS\r\n* OK [UIDVALIDITY ${schranka.platnost}] ok\r\n* OK [UIDNEXT ${schranka.dalsi}] ok\r\n${z} OK [READ-ONLY]\r\n`);
      const se = /^UID SEARCH UID (\d+):\*/.exec(c);
      if (se) { const v = schranka.zpravy.filter(x => !x.seen); const n = v.filter(x => x.uid >= +se[1]); const r = n.length ? n : v.slice(-1); return s.write(`* SEARCH ${r.map(x => x.uid).join(' ')}\r\n${z} OK\r\n`); }
      const f = /^UID FETCH (\S+) \(UID (.*)\)$/.exec(c);
      for (const u of f[1].split(',')) {
        const x = schranka.zpravy.find(y => y.uid === +u); if (!x) continue;
        const b = /HEADER\.FIELDS/.test(f[2]) ? Buffer.from(x.raw.toString('latin1').split('\r\n\r\n')[0].split(/\r\n(?!\s)/).filter(l => /^(from|to|subject|date|message-id):/i.test(l)).join('\r\n') + '\r\n\r\n', 'latin1') : x.raw.subarray(0, 300000);
        s.write(`* ${u} FETCH (UID ${u} BODY[] {${b.length}}\r\n`); for (let i = 0; i < b.length; i += 1000) s.write(b.subarray(i, i + 1000)); s.write(')\r\n');
      }
      s.write(`${z} OK\r\n`);
    };
    s.on('data', d => {
      buf = Buffer.concat([buf, d]);
      for (;;) {
        if (lit) { if (buf.length < lit) return; casti.push(buf.subarray(0, lit).toString('utf8')); buf = buf.subarray(lit); lit = 0; }
        const i = buf.indexOf('\r\n'); if (i < 0) return;
        const l = buf.subarray(0, i).toString('utf8'); buf = buf.subarray(i + 2);
        const m = /\{(\d+)\}$/.exec(l);
        if (m) { radek += l.slice(0, m.index); lit = +m[1]; s.write('+ go\r\n'); } else { radek += l; proved(); }
      }
    });
  }).listen(P.imap);
}

const vol = async (akce, data = {}, klic = KLIC) => (await fetch(`http://127.0.0.1:${P.fn}`, { method: 'POST', headers: { 'x-hlidac': klic }, body: JSON.stringify({ akce, ...data }) })).json();
const kontrola = () => vol('kontrola', {}, od('cron'));
const smaz = () => { push.length = 0; ntfy.length = 0; };

const ted = () => new Date().toUTCString();
const b64 = s => Buffer.from(s).toString('base64');
const OBJ = (c, zbozi = '') => `From: =?utf-8?Q?Quentino?= <info@quentino.cz>\nTo: jana@seznam.cz\nSubject: =?utf-8?B?${b64(`Potvrzení objednávky č. ${c} za`)}?=\n =?utf-8?B?${b64(' 1 576 Kč')}?=\nDate: ${ted()}\nMessage-ID: <obj-${c}@upgates>\nMIME-Version: 1.0\nContent-Type: multipart/alternative; boundary="hr=1"\n\n--hr=1\nContent-Type: text/plain; charset=utf-8\nContent-Transfer-Encoding: base64\n\n${b64('Děkujeme')}\n--hr=1\nContent-Type: text/html; charset=utf-8\nContent-Transfer-Encoding: base64\n\n${b64(`<h2>Fakturační adresa</h2><p>Jana Nováková<br>Dlouhá 12<br>702 00 Ostrava</p><table><tr><td></td><td>2 ks / <a href="https://www.quentino.cz/a">Modrý motýlek s puntíky</a><br>Kód: M1</td><td>598 Kč</td></tr>${zbozi}<tr><td>Doprava<br>Zásilkovna</td><td>79 Kč</td></tr><tr><td>Platba<br>Kartou online</td><td>0 Kč</td></tr><tr><td>Celkem</td><td>1 576 Kč</td></tr></table>`).replace(/.{76}/g, '$&\n')}\n--hr=1--\n`;
const MAIL = (i, kdy = ted()) => `From: =?iso-8859-2?Q?Ji=F8=ED?= <jiri${i}@seznam.cz>\nTo: info@quentino.cz\nSubject: =?windows-1250?Q?Dotaz_na_k=9Aandy?= ${i}\nDate: ${kdy}\nMessage-ID: <m${i}@seznam.cz>\n\nDobrý den\n`;

(async () => {
  /* databáze */
  const pgdata = path.join(W, 'pg'); fs.mkdirSync(pgdata); execFileSync('chown', ['postgres', pgdata]);
  const jako = (...a) => execFileSync('su', ['postgres', '-s', '/bin/sh', '-c', a.join(' ')], { stdio: 'pipe' });
  jako(`${PGBIN}/initdb -D ${pgdata} -A trust -E UTF8 --locale=C.UTF-8`); jako(`${PGBIN}/pg_ctl -D ${pgdata} -o "-p ${P.pg} -k ${W}" -w start -l ${W}/pg.log`);
  sql(`create role anon; create role authenticated; create role service_role bypassrls; create schema net; create schema cron;
    grant usage on schema public to anon, authenticated, service_role; alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
    create table net.volani(url text, body jsonb, headers jsonb);
    create function net.http_post(url text, body jsonb default '{}', params jsonb default '{}', headers jsonb default '{}', timeout_milliseconds int default 5000) returns bigint language sql as 'insert into net.volani values (url, body, headers) returning 1::bigint';
    create table cron.job(jobname text primary key, plan text, prikaz text);
    create function cron.schedule(a text, b text, c text) returns bigint language sql as 'insert into cron.job values (a,b,c) on conflict (jobname) do update set prikaz = excluded.prikaz returning 1::bigint';
    create function cron.unschedule(a text) returns boolean language sql as 'delete from cron.job where jobname = a returning true';
    create table conversations(id uuid primary key default gen_random_uuid(), customer_name text, customer_email text);
    create table messages(id uuid primary key default gen_random_uuid(), conversation_id uuid, sender text, content text, created_at timestamptz default now());
    create function public.notify_new_chat_message() returns trigger language plpgsql as 'begin return new; end';
    create trigger chat_message_notify after insert on messages for each row execute function notify_new_chat_message();`);
  const { hlidacSql, HLIDAC_SQL_PRYC } = require(path.join(DIST, 'hlidacSql.js'));
  // Rozšíření pg_net a pg_cron tu nejsou, nahrazují je schémata výš
  const skript = hlidacSql(`http://127.0.0.1:${P.fn}`, od('cron')).replace(/^create extension.*$/gm, '');
  console.log('\nDatabáze');
  sql(skript); sql(skript);
  ok('skript projde a jde pustit znovu', sql('select count(*) from cron.job') === '2');

  /* PostgREST + funkce */
  fs.writeFileSync(`${W}/rest.conf`, `db-uri = "postgres://postgres@127.0.0.1:${P.pg}/postgres"\ndb-schemas = "public"\ndb-anon-role = "anon"\njwt-secret = "${TAJ}"\nserver-port = ${P.rest}\n`);
  deti.push(spawn(PGRST, [`${W}/rest.conf`], { stdio: 'ignore' }));
  execFileSync('openssl', ['req', '-x509', '-newkey', 'rsa:2048', '-nodes', '-keyout', `${W}/k.pem`, '-out', `${W}/c.pem`, '-days', '2', '-subj', '/CN=localhost', '-addext', 'subjectAltName=DNS:localhost', '-addext', 'basicConstraints=critical,CA:FALSE'], { stdio: 'ignore' });
  imapServer(fs.readFileSync(`${W}/k.pem`), fs.readFileSync(`${W}/c.pem`));
  fs.writeFileSync(`${W}/index.ts`, require(path.join(DIST, 'hlidacKod.js')).HLIDAC_KOD);
  const f = spawn('deno', ['run', '--no-check', '--no-config', '-A', '--cert', `${W}/c.pem`, `${W}/index.ts`], {
    cwd: W, env: { ...process.env, NO_PROXY: '*', no_proxy: '*', HTTP_PROXY: '', HTTPS_PROXY: '', http_proxy: '', https_proxy: '', DENO_SERVE_ADDRESS: `tcp:127.0.0.1:${P.fn}`, HLIDAC_KLIC: KLIC, HLIDAC_APNS: `http://127.0.0.1:${P.apns}`, SUPABASE_URL: `http://127.0.0.1:${P.brana}`, SUPABASE_SERVICE_ROLE_KEY: jwt('service_role') }, stdio: ['ignore', 'inherit', 'inherit'] });
  deti.push(f);
  for (let i = 0; i < 60; i++) { await cekej(500); try { if ((await vol('stav')).ok) break; } catch { /* startuje */ } }

  console.log('\nKdo smí co');
  const anon = await fetch(`http://127.0.0.1:${P.brana}/rest/v1/hlidac_ucty`, { headers: { apikey: 'x', Authorization: `Bearer ${jwt('anon')}` } });
  ok('veřejný klíč e-shopu se k tabulkám nedostane', anon.status >= 400, anon.status);
  const rpc = await fetch(`http://127.0.0.1:${P.brana}/rest/v1/rpc/hlidac_zavolej`, { method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${jwt('anon')}` }, body: '{"telo":{}}' });
  ok('ani nespustí hlídače', rpc.status >= 400, rpc.status);
  ok('cizí klíč neprojde', (await vol('stav', {}, 'nesmysl')).ok === false);
  ok('telefon nesmí měnit schránky', (await vol('ucty', { ucty: [] }, od('telefon'))).ok === false);
  ok('plánovač nesmí číst stav', (await vol('stav', {}, od('cron'))).ok === false);

  console.log('\nPošta');
  prijde(MAIL('stara'));
  await vol('obecne', { hodnoty: { ntfyServer: `http://127.0.0.1:${P.ntfy}`, ntfyTopic: 'tema', ntfy: true, posta: true, objednavky: true, chat: true, domeny: ['quentino.cz', 'wearquentino.com'] } });
  const ucet = { email: 'info@quentino.cz', host: 'localhost', port: P.imap, tls: true, user: 'info@quentino.cz', heslo: schranka.heslo };
  const prvni = await vol('ucty', { ucty: [ucet] });
  let s = await vol('stav');
  ok('schránka se připojí i s divokým heslem', s.ucty[0].hlida && !s.ucty[0].chyba, [prvni, s.ucty]);
  ok('poprvé se nehlásí, co ve schránce už leží', ntfy.length === 0, ntfy);
  ok('heslo v databázi není čitelné', !sql('select sifra from hlidac_ucty').includes('tajné'));
  prijde(OBJ('023702')); prijde(MAIL(1)); prijde(MAIL('prectena'), true); prijde(MAIL('davna', 'Mon, 02 Nov 2026 10:00:00 +0100'));
  await kontrola();
  const o = ntfy.find(x => x.title.startsWith('Nová'));
  ok('objednávka přijde s částkou, zbožím a dopravou', o?.title === 'Nová objednávka · 1 576 Kč' && o.message === '2× Modrý motýlek s puntíky\nZásilkovna · Kartou online\nJana N. · č. 023702', ntfy);
  ok('klepnutí vede na tu zprávu', o?.click === 'quentino-mail://mail?mid=obj-023702%40upgates', o?.click);
  const m = ntfy.find(x => x.message === 'Dotaz na kšandy 1');
  ok('běžná pošta s českým kódováním', m?.title === 'Jiří', ntfy);
  ok('přečtená a dávná se nehlásí', ntfy.length === 2, ntfy.map(x => x.message));
  smaz(); await kontrola();
  ok('podruhé ticho', ntfy.length === 0);
  ok('nic se neoznačuje za přečtené', schranka.prikazy.every(p => !/STORE|SELECT|BODY\[/.test(p)));

  console.log('\nKaždá věc jednou');
  prijde(OBJ('023703'));
  const udalost = { druh: 'order', titulek: 'Nová objednávka · 1 Kč', text: 'č. 023703', klic: 'obj:023703' };
  await Promise.all([vol('ohlas', { udalosti: [udalost] }), vol('ohlas', { udalosti: [udalost] }), kontrola(), kontrola()]);
  await kontrola();
  ok('dva Macy a hlídač naráz = jedno upozornění', ntfy.length === 1, ntfy);
  smaz(); ntfyStav = 500; prijde(MAIL(2)); await kontrola(); ntfyStav = 200; await kontrola();
  ok('co se nepodařilo odeslat, přijde za minutu', ntfy.length === 1 && ntfy[0].message.endsWith('2'), ntfy);
  smaz(); for (let i = 10; i < 16; i++) prijde(MAIL(i)); for (let i = 1; i < 5; i++) prijde(OBJ(`02380${i}`)); await kontrola();
  ok('hromada se shrne', ntfy.length === 2 && ntfy.some(x => x.title === '6 nových zpráv') && ntfy.some(x => x.title === '4 nové objednávky' && /č\. 023801 · 1 576 Kč/.test(x.message)), ntfy);
  smaz(); prijde(`${OBJ('023900').replace('--hr=1--\n', '')}--hr=1\nContent-Type: application/pdf\nContent-Disposition: attachment; filename="f.pdf"\nContent-Transfer-Encoding: base64\n\n${'QUJD'.repeat(400000)}\n--hr=1--\n`); const t0 = Date.now(); await kontrola();
  ok(`velká příloha nevadí (${Date.now() - t0} ms)`, /Modrý/.test(ntfy[0]?.message ?? ''), ntfy);

  console.log('\nPorucha schránky');
  smaz(); const spravne = schranka.heslo; schranka.heslo = 'jine'; schranka.prihlaseni = 0;
  await kontrola(); sql("update hlidac_ucty set kontrola = now() - interval '1 hour'"); await kontrola(); for (let i = 0; i < 4; i++) await kontrola();
  ok('odmítnuté heslo se nezkouší každou minutu', schranka.prihlaseni === 2, schranka.prihlaseni);
  ok('a jednou se řekne, že hlídač nevidí', ntfy.length === 1 && ntfy[0].title === 'Hlídač nevidí do schránky', ntfy);
  schranka.heslo = spravne; sql("update hlidac_ucty set kontrola = now() - interval '1 hour'"); prijde(MAIL(30)); smaz(); await kontrola();
  ok('po opravě dožene, co přišlo mezitím', ntfy.length === 1 && ntfy[0].message.endsWith('30'), ntfy);
  schranka.platnost = 8; schranka.dalsi = 3; schranka.zpravy = []; prijde(MAIL(31)); smaz(); await kontrola(); prijde(MAIL(32)); await kontrola();
  ok('přestavba schránky nezpůsobí záplavu ani ticho', ntfy.length === 1 && ntfy[0].message.endsWith('32'), ntfy);

  console.log('\nPush od Applu');
  const { privateKey, publicKey } = crypto.generateKeyPairSync('ec', { namedCurve: 'P-256' });
  const p8 = privateKey.export({ type: 'pkcs8', format: 'pem' });
  ok('špatný klíč se pozná hned', (await vol('apns', { p8: 'nesmysl', keyId: 'A', teamId: 'B', bundleId: 'x' })).ok === false);
  await vol('apns', { p8, keyId: 'ABCDE12345', teamId: 'TEAM123456', bundleId: 'cz.quentino.app' });
  await vol('zarizeni', { token: 'A1'.repeat(32), nazev: 'iPhone Petra', prostredi: 'ostre' }, od('telefon'));
  await vol('zarizeni', { token: 'b2'.repeat(32), nazev: 'iPhone Xcode', prostredi: 'ostre' }, od('telefon'));
  smaz(); let poprve = true;
  apnsOdpoved = q => (q.url.includes('b2b2') && poprve ? ((poprve = false), [400, { reason: 'BadDeviceToken' }]) : [200, {}]);
  prijde(OBJ('024000')); await kontrola();
  const jedno = push.find(x => x.token.startsWith('a1'));
  ok('push nese titulek, text i odkaz', jedno?.b.aps.alert.title === 'Nová objednávka · 1 576 Kč' && jedno.b.link.includes('mid=obj-024000'), jedno);
  const [h, c, sig] = jedno.h.authorization.slice(7).split('.');
  ok('podpis pro Apple sedí', crypto.verify('sha256', Buffer.from(`${h}.${c}`), { key: publicKey, dsaEncoding: 'ieee-p1363' }, Buffer.from(sig, 'base64url')) && JSON.parse(Buffer.from(c, 'base64url')).iss === 'TEAM123456' && jedno.h['apns-topic'] === 'cz.quentino.app' && jedno.h['apns-push-type'] === 'alert');
  ok('druhé prostředí se zkusí samo a zapamatuje', sql("select prostredi from hlidac_zarizeni where token like 'b2%'") === 'zkusebni');
  prijde(MAIL(40)); await kontrola();
  ok('průkaz se používá opakovaně', new Set(push.map(x => x.h.authorization)).size === 1);
  ok('ntfy běží vedle, dokud se nevypne', ntfy.length === 2);
  smaz(); await vol('obecne', { hodnoty: { ntfy: false } }); apnsOdpoved = q => (q.url.includes('b2b2') ? [410, { reason: 'Unregistered' }] : [200, {}]); prijde(MAIL(41)); await kontrola();
  ok('odinstalovaný telefon zmizí, ostatním chodí dál a ntfy mlčí', push.length === 2 && ntfy.length === 0 && sql('select count(*) from hlidac_zarizeni') === '1', [push.length, ntfy.length]);
  smaz(); apnsOdpoved = () => [403, { reason: 'InvalidProviderToken' }]; prijde(MAIL(42)); await kontrola();
  ok('když Apple odmítá, zaskočí ntfy', ntfy.length === 1 && (await vol('stav')).push.chyba === 'InvalidProviderToken', ntfy);
  apnsOdpoved = () => [200, {}];

  console.log('\nChat');
  smaz(); sql('truncate net.volani'); await vol('obecne', { hodnoty: { ntfy: true } });
  const k = sql("insert into conversations(customer_name) values ('Eva') returning id").split('\n')[0];
  sql(`insert into messages(conversation_id, sender, content) values ('${k}','customer','Máte skladem?'), ('${k}','operator','Ano')`);
  const v = JSON.parse(sql("select json_agg(v) from net.volani v"));
  ok('spoušť volá hlídače jen kvůli zákazníkovi', v.length === 1 && v[0].headers['x-hlidac'] === od('cron'), v);
  await fetch(v[0].url, { method: 'POST', headers: v[0].headers, body: JSON.stringify(v[0].body) });
  await kontrola();
  ok('chat pípne jednou a vede na konverzaci', ntfy.length === 1 && ntfy[0].title === 'Eva' && ntfy[0].message === 'Máte skladem?' && ntfy[0].click === `quentino-mail://chat?id=${k}`, ntfy);
  smaz(); sql(`insert into messages(conversation_id, sender, content) values ('${k}','customer','Haló?')`); await kontrola();
  ok('nedoručené volání dožene kontrola', ntfy.length === 1 && ntfy[0].message === 'Haló?', ntfy);
  sql('alter table net.volani rename to pryc'); sql(`insert into messages(conversation_id, sender, content) values ('${k}','customer','X')`);
  ok('porucha upozornění nezastaví zprávu zákazníka', sql("select count(*) from messages where content = 'X'") === '1'); sql('alter table net.pryc rename to volani');

  console.log('\nAplikace na Macu');
  const electron = require('electron'); electron.safeStorage ??= { isEncryptionAvailable: () => false }; electron.app.on ??= () => {};
  const { setSetting } = require(path.join(DIST, 'db.js')); const { encrypt } = require(path.join(DIST, 'secure.js'));
  lokalni.exec('CREATE TABLE IF NOT EXISTS accounts (id INTEGER PRIMARY KEY, pass_enc TEXT)');
  setSetting('hlidacKlic', encrypt(KLIC)); setSetting('hlidacUrl', `http://127.0.0.1:${P.fn}`); setSetting('hlidacZapnuto', '1'); setSetting('notifyPhone', '1');
  const hl = require(path.join(DIST, 'hlidac.js')); const nt = require(path.join(DIST, 'notify.js'));
  smaz(); await nt.notifyPhone('order', 'Nová objednávka · 5 Kč', 'č. 5', { klic: 'obj:5' }); await nt.notifyPhone('order', 'Nová objednávka · 5 Kč', 'č. 5', { klic: 'obj:5' });
  ok('nález z Macu projde přes hlídače a jen jednou', ntfy.length === 1 && push.length === 1, [ntfy.length, push.length]);
  const st = await hl.stav();
  ok('stav pro nastavení', st.ok && st.ucty.length === 1 && st.telefony.length === 1 && st.apns.keyId === 'ABCDE12345', st);
  setSetting('hlidacUrl', 'http://127.0.0.1:1'); setSetting('notifyServer', `http://127.0.0.1:${P.ntfy}`); setSetting('notifyTopic', 'tema'); smaz();
  await nt.notifyPhone('mail', 'A', 'B', {}); ok('když hlídač nežije, pošle to Mac sám', ntfy.length === 1 && push.length === 0, ntfy);

  /* nasazení jedním klepnutím */
  setSetting('chatSupabaseUrl', 'https://abcdefghijklmnopqrst.supabase.co'); setSetting('hlidacZapnuto', '0');
  const puvodni = globalThis.fetch; const volano = [];
  globalThis.fetch = async (u, i) => { volano.push({ u: String(u), i }); if (String(u).startsWith('https://api.supabase.com')) return new Response('{}', { status: 201 }); if (String(u).includes('functions/v1/hlidac')) return puvodni(`http://127.0.0.1:${P.fn}`, i); return puvodni(u, i); };
  const n = await hl.nainstaluj('sbp_x');
  ok('nasazení: tajemství, funkce bez JWT, tabulky, propojení', n.ok && volano.slice(0, 3).map(x => x.u.split('/projects/abcdefghijklmnopqrst/')[1]).join() === 'secrets,functions/deploy?slug=hlidac,database/query'
    && JSON.parse(volano[1].i.body.get('metadata')).verify_jwt === false && volano[0].i.headers.Authorization === 'Bearer sbp_x', n);
  ok('schránky se nesmažou, když Mac žádnou nemá', sql('select count(*) from hlidac_ucty') === '1');
  globalThis.fetch = puvodni;

  sql(HLIDAC_SQL_PRYC); ok('vypnutí po sobě uklidí', sql("select count(*) from information_schema.tables where table_name like 'hlidac%'") === '0' && sql('select count(*) from cron.job') === '0' && sql('select count(*) from messages') !== '0');
  console.log(zle ? `\n✗ ${zle} nesedí` : '\n✓ hlídač sedí');
  konec();
})().catch(e => { console.error(e); zle++; konec(); });

function konec() {
  for (const d of deti) d.kill();
  try { execFileSync('su', ['postgres', '-s', '/bin/sh', '-c', `${PGBIN}/pg_ctl -D ${W}/pg -m immediate stop`], { stdio: 'ignore' }); } catch { /* neběží */ }
  process.exit(zle ? 1 : 0);
}
