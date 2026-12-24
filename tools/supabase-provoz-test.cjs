/**
 * Plynulý chod se Supabase (24. 12.) — co dělá aplikace, když projekt leží,
 * a jak málo ho zatěžuje, když běží.
 *
 *  1. hodiny výpadku: počítají jen odpovědi serveru (522, 544…), ne výpadek
 *     sítě u nás,
 *  2. upozornění po pěti minutách výpadku — jednou, s odkazem na restart
 *     projektu, a pak „zase běží",
 *  3. chat: seznam konverzací a zprávy se dotahují jen od poslední známé
 *     zprávy — a vychází přesně totéž, co by dal celý dotaz,
 *  4. denní záloha tabulek, které jsou jen v Supabase (stránkování, tabulka
 *     bez přístupu, výpadek uprostřed, úklid po 14 dnech),
 *  5. kabina na webu: při výpadku úložiště vezme starší uloženou kopii dat
 *     a chybovou odpověď nevydává za data.
 *
 *   npx tsc -p tsconfig.main.json --outDir dist/ptdist && node tools/supabase-provoz-test.cjs
 */
const path = require('path');
const fs = require('fs');
const os = require('os');
const zlib = require('zlib');
const { DIST } = require('./ptrans/harness.cjs');

let failed = 0;
function check(label, got, want) {
  const ok = JSON.stringify(got) === JSON.stringify(want);
  if (!ok) failed++;
  console.log(`  ${ok ? '✓' : '✗'} ${label}`);
  if (!ok) { console.log('      čekáno:', JSON.stringify(want)); console.log('      dostal:', JSON.stringify(got)); }
}
function ok(label, value, note = '') {
  check(label + (value ? '' : note ? ` (${note})` : ''), !!value, true);
}
function stub(rel, exports) {
  const p = require.resolve(path.join(DIST, rel));
  require.cache[p] = { id: p, filename: p, loaded: true, exports };
}

/* Čas pod kontrolou zkoušky */
const pravyCas = Date.now;
let ted = Date.parse('2026-12-24T09:00:00Z');
Date.now = () => ted;
const posun = ms => { ted += ms; };

stub('secure.js', { encrypt: v => v, decrypt: v => v });
stub('settings.js', { getSettings: () => ({
  notifyPhone: true, notifyTopic: 'zkouska', notifyServer: 'https://ntfy.invalid',
  notifyPhoneMail: false, notifyPhoneChat: false
}) });
stub('chat/config.js', {
  getSecrets: () => ({ url: 'https://chatprojekt12345678.supabase.co', anonKey: 'anon', apiBase: '' }),
  isConfigured: () => true, markSeen: () => {}
});
stub('zdroje.js', { pripojeni: () => ({ url: 'https://dataprojekt12345678.supabase.co', anon: 'a', tajny: 'svc', zUloziste: false }) });
stub('kabina/prodej.js', { TABULKA_ZAJEMCU: 'quentino_kabina_zajemci', TABULKA_ODHLASENI: 'quentino_kabina_odhlaseni' });

const uloziste = require(path.join(DIST, 'uloziste.js'));
const zdravi = require(path.join(DIST, 'zdraviSupabase.js'));
const chat = require(path.join(DIST, 'chat/supabase.js'));
const zaloha = require(path.join(DIST, 'zalohaSupabase.js'));
const { setSetting } = require(path.join(DIST, 'db.js'));

(async () => {
  /* ---------- 1. hodiny výpadku ---------- */
  console.log('\nhodiny výpadku:\n');
  uloziste.resetJistice();
  const H = 'rtluqwjjlhvbzibkrild.supabase.co';
  uloziste.zaznamenej('jiny.supabase.co', 0);
  uloziste.zaznamenej('jiny.supabase.co', 0);
  check('výpadek sítě u nás hodiny nespustí', uloziste.vypadkyHostu().map(v => v.host), []);
  uloziste.zaznamenej(H, 544);
  check('544 je spustí', uloziste.vypadkyHostu(), [{ host: H, od: ted }]);
  posun(30_000);
  uloziste.zaznamenej(H, 522);
  check('  další chyba začátek nepřepíše', uloziste.vypadkyHostu()[0].od, ted - 30_000);
  uloziste.zaznamenej(H, 200);
  check('první dobrá odpověď je zastaví', uloziste.vypadkyHostu(), []);
  uloziste.zaznamenej(H, 404);
  check('  404 je odpověď, ne výpadek', uloziste.vypadkyHostu(), []);
  check('odkaz vede na restart projektu', zdravi.odkazRestart(H),
    'https://supabase.com/dashboard/project/rtluqwjjlhvbzibkrild/settings/general');
  check('  neznámý hostitel → seznam projektů', zdravi.odkazRestart('example.com'),
    'https://supabase.com/dashboard/projects');

  /* ---------- 2. upozornění ---------- */
  console.log('\nupozornění na výpadek:\n');
  uloziste.resetJistice();
  const poslano = [];
  const posli = async (kind, title, message, volby) => { poslano.push({ kind, title, message, volby }); };
  let lezi = true;
  const sondy = [];
  const sonda = async host => { sondy.push(host); uloziste.zaznamenej(host, lezi ? 544 : 200); };

  uloziste.zaznamenej(H, 544);
  posun(60_000);
  await zdravi.kontrola(sonda, posli);
  check('minuta výpadku → ještě nic', poslano.length, 0);
  ok('  během výpadku se projekt oťukává', sondy.length === 1);
  posun(60_000);
  await zdravi.kontrola(sonda, posli);   // třetí chyba → jistič na minutu
  const pred = sondy.length;
  posun(30_000);
  await zdravi.kontrola(sonda, posli);
  check('  když ho jistič drží, neoťukává se', sondy.length, pred);
  posun(4 * 60_000);
  await zdravi.kontrola(sonda, posli);
  check('po pěti minutách jedno upozornění', poslano.map(p => [p.kind, p.title]), [['system', 'Supabase neodpovídá']]);
  ok('  s odkazem na restart a vyšší prioritou',
    poslano[0]?.volby?.click === zdravi.odkazRestart(H) && poslano[0]?.volby?.priority === 4);
  ok('  a řekne, od kdy a co nejde', /od \d{1,2}:\d{2}/.test(poslano[0]?.message ?? '') && /Texty, kabina, chat/.test(poslano[0]?.message ?? ''));
  check('  v přehledu je výpadek ohlášený', zdravi.vypadky().map(v => [v.host, v.ohlaseno]), [[H, true]]);
  for (let i = 0; i < 5; i++) { posun(60_000); await zdravi.kontrola(sonda, posli); }
  check('dál se neopakuje', poslano.length, 1);
  lezi = false;
  posun(11 * 60_000);
  await zdravi.kontrola(sonda, posli);
  check('po návratu „zase běží"', poslano.map(p => p.title), ['Supabase neodpovídá', 'Supabase zase běží']);
  posun(60_000);
  await zdravi.kontrola(sonda, posli);
  check('  a pak ticho', poslano.length, 2);
  uloziste.zaznamenej(H, 544);
  posun(2 * 60_000);
  uloziste.zaznamenej(H, 200);
  posun(10 * 60_000);
  await zdravi.kontrola(sonda, posli);
  check('krátký výpadek (2 min) se nehlásí vůbec', poslano.length, 2);

  /* ---------- 3. chat ---------- */
  console.log('\nchat — dotahování od poslední zprávy:\n');
  uloziste.resetJistice();
  const konverzace = [
    { id: 'c1', status: 'open', last_message_at: '2026-12-24T08:00:00Z', unread_operator: 0, created_at: '2026-12-24T07:00:00Z' },
    { id: 'c2', status: 'open', last_message_at: '2026-12-24T08:30:00Z', unread_operator: 1, created_at: '2026-12-24T07:30:00Z' },
    { id: 'c3', status: 'closed', last_message_at: '2026-12-23T08:30:00Z', unread_operator: 0, created_at: '2026-12-23T07:30:00Z' }
  ];
  const zpravy = [
    { id: 'm1', conversation_id: 'c1', sender: 'customer', created_at: '2026-12-24T07:00:00Z', content: 'Dobrý den' },
    { id: 'm2', conversation_id: 'c1', sender: 'operator', created_at: '2026-12-24T08:00:00Z', content: 'Dobrý den!' },
    { id: 'm3', conversation_id: 'c2', sender: 'customer', created_at: '2026-12-24T08:30:00Z', content: 'Máte M?' },
    { id: 'm0', conversation_id: 'c3', sender: 'operator', created_at: '2026-12-23T08:30:00Z', content: 'Hotovo' }
  ];
  let pocitadlo = 0;
  const dotazy = [];
  const pridejZpravu = (conv, sender) => {
    const at = new Date(ted).toISOString().replace('.000Z', 'Z').replace('Z', '+00:00');
    zpravy.push({ id: `m${10 + ++pocitadlo}`, conversation_id: conv, sender, created_at: at, content: 'x' });
    konverzace.find(c => c.id === conv).last_message_at = at;
    if (sender === 'customer') konverzace.find(c => c.id === conv).unread_operator++;
  };
  const cas = s => Date.parse(s);
  const odpoved = (status, body, headers = {}) => new Response(JSON.stringify(body), { status, headers });
  global.fetch = async (url, init = {}) => {
    const u = new URL(url);
    const cesta = decodeURIComponent(u.pathname + u.search);
    dotazy.push(cesta);
    const q = u.searchParams;
    const tab = u.pathname.split('/').pop();
    if (init.method === 'PATCH') {
      const id = q.get('id').slice(3);
      Object.assign(konverzace.find(c => c.id === id), JSON.parse(init.body));
      return odpoved(200, []);
    }
    if (tab === 'conversations') {
      let rows = konverzace.slice();
      if (q.get('status')) rows = rows.filter(c => c.status === q.get('status').slice(3));
      rows.sort((a, b) => cas(b.last_message_at) - cas(a.last_message_at));
      if ((q.get('select') || '').includes('messages(')) {
        rows = rows.map(c => {
          const posl = zpravy.filter(m => m.conversation_id === c.id).sort((a, b) => cas(b.created_at) - cas(a.created_at))[0];
          return { ...c, messages: posl ? [{ sender: posl.sender, created_at: posl.created_at }] : [] };
        });
      }
      return odpoved(200, rows.map(r => ({ ...r })));
    }
    if (tab === 'messages') {
      let rows = zpravy.slice();
      if (q.get('conversation_id')) rows = rows.filter(m => m.conversation_id === q.get('conversation_id').slice(3));
      if (q.get('created_at')) { const od = cas(q.get('created_at').slice(4)); rows = rows.filter(m => cas(m.created_at) >= od); }
      const desc = (q.get('order') || '').endsWith('.desc');
      rows.sort((a, b) => desc ? cas(b.created_at) - cas(a.created_at) : cas(a.created_at) - cas(b.created_at));
      rows = rows.slice(0, Number(q.get('limit') || 1000));
      return odpoved(200, rows.map(r => ({ ...r })));
    }
    return odpoved(404, { message: 'neznámá tabulka' });
  };

  /* Pravda: totéž, co by dal celý dotaz s čistou pamětí */
  const pravda = async onlyOpen => {
    const zaloha = dotazy.length;
    chat.__resetChatu();
    const out = await chat.listConversations(onlyOpen);
    dotazy.length = zaloha;
    return out;
  };
  const vnoreny = () => dotazy.filter(d => d.includes('messages(')).length;
  const tvar = list => list.map(c => [c.id, c.unread, c.answered]);

  chat.__resetChatu();
  let seznam = await chat.listConversations(true);
  check('napoprvé celý dotaz', vnoreny(), 1);
  check('  vyřízená c1, čekající c2', tvar(seznam), [['c2', 1, false], ['c1', 0, true]]);
  dotazy.length = 0;
  await chat.listConversations(true);
  await chat.unreadTotal();
  check('dvě volání v jednom kole (odznak + čekající) = žádný další dotaz', dotazy.length, 0);

  posun(20_000);
  dotazy.length = 0;
  seznam = await chat.listConversations(true);
  check('další kolo bez vnořeného dotazu', vnoreny(), 0);
  ok('  ptá se jen od poslední známé zprávy', dotazy.some(d => d.includes('created_at=gte.2026-12-24T08:30:00Z')), dotazy.join(' | '));
  check('  a výsledek je tentýž', tvar(seznam), tvar(await pravda(true)));

  // znovu do kroku s pamětí
  chat.__resetChatu(); await chat.listConversations(true);
  posun(20_000);
  pridejZpravu('c1', 'customer');
  dotazy.length = 0;
  seznam = await chat.listConversations(true);
  check('nová zpráva zákazníka v c1 → čeká, bez vnořeného dotazu', [tvar(seznam), vnoreny()], [[['c1', 1, false], ['c2', 1, false]], 0]);
  posun(20_000);
  pridejZpravu('c2', 'operator');
  seznam = await chat.listConversations(true);
  const zPameti = tvar(seznam);
  check('odpověď z jiného zařízení v c2 → vyřízeno', zPameti, [['c2', 0, true], ['c1', 1, false]]);
  check('  shoduje se s celým dotazem', zPameti, tvar(await pravda(true)));

  chat.__resetChatu(); await chat.listConversations(true);
  posun(20_000);
  pridejZpravu('c2', 'customer');          // čas T
  await chat.listConversations(true);       // poslední známá zpráva = T
  pridejZpravu('c1', 'customer');          // tentýž čas T, do databáze dorazila až po kole
  posun(4_000);
  seznam = await chat.listConversations(true);
  const c1 = seznam.find(c => c.id === 'c1');
  check('zpráva se stejným časem jako poslední známá se neztratí (c1 zase čeká)', [c1.unread > 0, c1.answered], [true, false]);
  check('  a celé to sedí s celým dotazem', tvar(seznam), tvar(await pravda(true)));

  chat.__resetChatu(); await chat.listConversations(true);
  posun(5_000);
  dotazy.length = 0;
  seznam = await chat.listConversations(false);
  check('zavřená c3, o které paměť neví → celý dotaz', vnoreny(), 1);
  check('  i s ní je výsledek správně', tvar(seznam), tvar(await pravda(false)));

  chat.__resetChatu(); await chat.listConversations(true);
  posun(11 * 60_000);
  dotazy.length = 0;
  await chat.listConversations(true);
  check('po deseti minutách zase jednou celý', vnoreny(), 1);

  chat.__resetChatu(); await chat.listConversations(true);
  posun(5_000);
  dotazy.length = 0;
  await chat.patchConversation('c2', { status: 'open' });
  await chat.listConversations(true);
  ok('vlastní změna (odpověď, přečteno) seznam načte znovu', dotazy.filter(d => d.includes('conversations?select=')).length === 1, dotazy.join(' | '));

  // Zprávy otevřené konverzace
  dotazy.length = 0;
  let vlakno = await chat.listMessages('c2');
  check('zprávy napoprvé celé', [dotazy.length, vlakno.length], [1, zpravy.filter(m => m.conversation_id === 'c2').length]);
  posun(4_000);
  pridejZpravu('c2', 'customer');
  dotazy.length = 0;
  vlakno = await chat.listMessages('c2');
  ok('  pak jen od poslední', dotazy.length === 1 && dotazy[0].includes('created_at=gte.'), dotazy.join(' | '));
  check('  nová přibyla, nic dvakrát', vlakno.map(m => m.id), zpravy.filter(m => m.conversation_id === 'c2').sort((a, b) => cas(a.created_at) - cas(b.created_at)).map(m => m.id));
  posun(3 * 60_000);
  dotazy.length = 0;
  await chat.listMessages('c2');
  ok('  po dvou minutách celé znovu', dotazy.length === 1 && !dotazy[0].includes('created_at=gte.'));

  /* ---------- 4. záloha ---------- */
  console.log('\nzáloha dat ze Supabase:\n');
  uloziste.resetJistice();
  const slozka = fs.mkdtempSync(path.join(os.tmpdir(), 'sbzaloha-'));
  setSetting('syncFolder', slozka);
  const tabulky = {
    'chatprojekt12345678.supabase.co': {
      conversations: konverzace,
      messages: Array.from({ length: 2500 }, (_, i) => ({ id: `z${i}`, created_at: new Date(Date.UTC(2026, 0, 1) + i * 1000).toISOString() })),
      chat_settings: 401
    },
    'dataprojekt12345678.supabase.co': {
      quentino_zdroje: [{ id: 1, objednavka: '2026001', web: 'cz', data: {} }],
      quentino_kabina_zajemci: [{ id: 'u1', vytvoreno: '2026-12-01T00:00:00Z' }],
      quentino_kabina_odhlaseni: 404
    }
  };
  const rozsahy = [];
  let vsechnoLezi = false;
  global.fetch = async (url, init = {}) => {
    const u = new URL(url);
    if (vsechnoLezi) return odpoved(544, { statusCode: '544', error: 'DatabaseTimeout' });
    const t = tabulky[u.host]?.[u.pathname.split('/').pop()];
    if (typeof t === 'number') return odpoved(t, { message: 'permission denied' });
    const [od, doo] = String(init.headers?.Range ?? '0-999').split('-').map(Number);
    rozsahy.push(`${u.pathname.split('/').pop()}:${od}`);
    return odpoved(206, t.slice(od, doo + 1));
  };
  const den = d => new Date(`${d}T20:00:00Z`);
  const r1 = await zaloha.zalohuj(false, den('2026-12-24'));
  const soubor = path.join(slozka, 'Supabase-zalohy', 'supabase-2026-12-24.json.gz');
  check('záloha je ve sdílené složce', r1.soubor, soubor);
  const obsah = JSON.parse(zlib.gunzipSync(fs.readFileSync(soubor)));
  check('zprávy po stránkách — všech 2500', [obsah['chatprojekt12345678.supabase.co/messages'].length, rozsahy.filter(r => r.startsWith('messages:')).length], [2500, 3]);
  check('  konverzace, zdroje i zájemci', [
    obsah['chatprojekt12345678.supabase.co/conversations'].length,
    obsah['dataprojekt12345678.supabase.co/quentino_zdroje'].length,
    obsah['dataprojekt12345678.supabase.co/quentino_kabina_zajemci'].length
  ], [3, 1, 1]);
  ok('tabulka bez přístupu zálohu nezastaví a je u ní důvod',
    /^nezálohováno: 401/.test(obsah.prehled['chatprojekt12345678.supabase.co/chat_settings'])
    && /^nezálohováno: 404/.test(obsah.prehled['dataprojekt12345678.supabase.co/quentino_kabina_odhlaseni']));
  check('druhá týž den se nedělá', (await zaloha.zalohuj(false, den('2026-12-24'))).preskoceno, 'dnešní už je');
  fs.writeFileSync(path.join(slozka, 'Supabase-zalohy', '.supabase-2026-12-25.json.gz.icloud'), '');
  check('  ani když ji druhý Mac nechal jen v iCloudu', (await zaloha.zalohuj(false, den('2026-12-25'))).preskoceno, 'dnešní už je');

  vsechnoLezi = true;
  uloziste.resetJistice();
  let chyba = '';
  try { await zaloha.zalohuj(false, den('2026-12-26')); } catch (e) { chyba = e.message; }
  ok('projekt leží → chyba, žádný polovičatý soubor', chyba && !fs.existsSync(path.join(slozka, 'Supabase-zalohy', 'supabase-2026-12-26.json.gz')), chyba);
  vsechnoLezi = false;
  uloziste.resetJistice();

  const dir = path.join(slozka, 'Supabase-zalohy');
  for (let d = 1; d <= 20; d++) fs.writeFileSync(path.join(dir, `supabase-2026-11-${String(d).padStart(2, '0')}.json.gz`), 'x');
  fs.writeFileSync(path.join(dir, 'supabase-2026-11-20 2.json.gz'), 'x');
  fs.writeFileSync(path.join(dir, 'poznamky.txt'), 'nechat');
  await zaloha.zalohuj(false, den('2026-12-27'));
  const zbylo = fs.readdirSync(dir).filter(f => f.endsWith('.json.gz'));
  const dny = [...new Set(zbylo.map(f => f.slice(9, 19)))].sort();
  check('úklid drží 14 dní (kopie z druhého Macu den nenavyšuje)', dny.length, 14);
  ok('  nejstarší pryč, nejnovější zůstaly', !dny.includes('2026-11-01') && dny.includes('2026-12-27') && zbylo.includes('supabase-2026-11-20 2.json.gz'));
  ok('  cizí soubor ve složce zůstal', fs.existsSync(path.join(dir, 'poznamky.txt')));

  setSetting('syncFolder', path.join(slozka, 'neexistuje'));
  ok('bez sdílené složky do složky aplikace', zaloha.slozkaZaloh().startsWith(os.tmpdir()) && !zaloha.slozkaZaloh().includes(slozka));
  setSetting('syncFolder', '');

  /* ---------- 5. kabina na webu ---------- */
  console.log('\nkabina na webu při výpadku úložiště:\n');
  const zdrojSkriptu = fs.readFileSync(path.join(DIST, 'kabina/script.js'), 'utf8');
  const usek = zdrojSkriptu.slice(zdrojSkriptu.indexOf('function zCache('), zdrojSkriptu.indexOf('function katalog()'));
  ok('úsek s načítáním dat je ve skriptu', usek.includes('function nactiData()') && usek.length < 4000);
  const kabina = (uloziste2, odpovedi) => {
    const pamet = { ...uloziste2 };
    const localStorage = { getItem: k => pamet[k] ?? null, setItem: (k, v) => { pamet[k] = v; } };
    const volani = [];
    const fetch = async () => { volani.push(1); const o = odpovedi.shift(); if (o instanceof Error) throw o; return o; };
    const f = new Function('localStorage', 'fetch',
      `var ZDROJ = "https://x/kabina/data.json"; var TTL_MS = 300000; var DATA_KLIC = "quentino-kabina-data";
       var DATA = null; var nacitam = null; function zapamatujMenu() {}
       ${usek}
       return { nactiData: nactiData, znovu: function () { DATA = null; nacitam = null; } };`);
    return { ...f(localStorage, fetch), pamet, volani };
  };
  const stara = { kdy: ted - 3 * 86_400_000, data: { produkty: [{ kod: 'STARY' }] } };
  const cerstva = { kdy: ted - 60_000, data: { produkty: [{ kod: 'CERSTVY' }] } };
  const res = (status, body) => new Response(JSON.stringify(body), { status });

  let k = kabina({ 'quentino-kabina-data': JSON.stringify(cerstva) }, []);
  check('čerstvá kopie → bez dotazu', [(await k.nactiData()).produkty[0].kod, k.volani.length], ['CERSTVY', 0]);
  k = kabina({ 'quentino-kabina-data': JSON.stringify(stara) }, [res(200, { produkty: [{ kod: 'NOVY' }] })]);
  check('stará kopie + úložiště běží → nová data a uloží se', [(await k.nactiData()).produkty[0].kod, JSON.parse(k.pamet['quentino-kabina-data']).data.produkty[0].kod], ['NOVY', 'NOVY']);
  k = kabina({ 'quentino-kabina-data': JSON.stringify(stara) }, [res(544, { statusCode: '544', error: 'DatabaseTimeout' })]);
  const pri544 = await k.nactiData();
  check('stará kopie + 544 → kabina jede ze staré kopie', pri544.produkty[0].kod, 'STARY');
  ok('  chybová odpověď se neuložila jako data', JSON.parse(k.pamet['quentino-kabina-data']).data.produkty[0].kod === 'STARY');
  k = kabina({ 'quentino-kabina-data': JSON.stringify(stara) }, [new TypeError('Failed to fetch')]);
  check('stará kopie + výpadek sítě → stará kopie', (await k.nactiData()).produkty[0].kod, 'STARY');
  k = kabina({}, [res(544, { error: 'DatabaseTimeout' }), res(200, { produkty: [{ kod: 'NOVY' }] })]);
  let selhalo = false;
  try { await k.nactiData(); } catch { selhalo = true; }
  ok('bez kopie a při výpadku → chyba (ne prázdná kabina z chybové odpovědi)', selhalo);
  check('  příští pokus se zeptá znovu a projde', (await k.nactiData()).produkty[0].kod, 'NOVY');

  /* ---------- 6. hlavičky veřejných souborů ---------- */
  console.log('\nveřejné soubory:\n');
  ok('poslední dobrá kopie smí ven i při chybě úložiště', /stale-if-error=\d{6,}/.test(uloziste.STARE_PRI_VYPADKU) && /stale-while-revalidate=\d+/.test(uloziste.STARE_PRI_VYPADKU));
  for (const soubor2 of ['webtexts.js', 'banners.js', 'reviews/index.js', 'kabina/vystav.js']) {
    ok(`  používá je ${soubor2}`, fs.readFileSync(path.join(DIST, soubor2), 'utf8').includes('STARE_PRI_VYPADKU'));
  }

  Date.now = pravyCas;
  console.log(failed ? `\n✗ ${failed} nesedí\n` : '\n✓ plynulý chod se Supabase sedí\n');
  process.exit(failed ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
