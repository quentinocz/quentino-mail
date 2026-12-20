/**
 * Zkouška prodeje z kabiny — vzhled e-mailem, připomínky, kupóny,
 * zastavení po nákupu a odhlášení.
 *
 * Patrik (5. 12.): „zakomponuj možnost si vzhledy poslat mailem, kdy
 * aplikace bude sbírat adresy a poté by posílala připomenutí k nákupu …
 * kupóny … slevové kódy bych vytvořil v Upgates a vložil do aplikace".
 *
 * Hlídá se hlavně to, co by zákazníka naštvalo nebo stálo peníze: e-mail
 * dvakrát, připomínka bez souhlasu, po nákupu, po odhlášení, v noci, nebo
 * jednorázový kód rozdaný dvěma lidem.
 *
 * Síť se nikam nevolá: Supabase (PostgREST) i Resend jsou podstrčené.
 */
const path = require('path');
const { db, DIST } = require('./ptrans/harness.cjs');

db.exec("CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY, value TEXT NOT NULL)");
const podstrc = (soubor, exports) => {
  const p = require.resolve(path.join(DIST, soubor));
  require.cache[p] = { id: p, filename: p, loaded: true, exports };
};
podstrc('secure.js', { encrypt: v => v, decrypt: v => v, connectSecure: () => {} });
let OBJEDNAVKY = [];
podstrc('orderfeed.js', { ordersSince: () => OBJEDNAVKY, refreshDueFeeds: async () => [] });
const NAHRANO = [];
podstrc('kabina/vystav.js', {
  nahraj: async (cesta) => { NAHRANO.push(cesta); return `https://sb.test/storage/v1/object/public/m/${cesta}`; },
  verejnaAdresa: c => c
});

let failed = 0;
const ok = (name, cond, detail = '') => {
  console.log(`  ${cond ? '✓' : '✗'} ${name}${detail ? `   ${detail}` : ''}`);
  if (!cond) failed += 1;
};

const { setSetting } = require(path.join(DIST, 'db.js'));
setSetting('zdrojeUrl', 'https://sb.test');
setSetting('zdrojeAnon', 'anon-klic');
setSetting('zdrojeTajny', 'tajny-klic');
const prodej = require(path.join(DIST, 'kabina/prodej.js'));

/* ------------------------------------------------- malá náhrada PostgRESTu */
let ZAJEMCI = [];
let ODHLASENI = [];
function hodnota(v) {
  if (v === 'true') return true;
  if (v === 'false') return false;
  if (v === 'null') return null;
  return v;
}
function filtr(radek, klic, vyraz) {
  const [op, ...zbytek] = vyraz.split('.');
  const v = zbytek.join('.');
  const x = radek[klic];
  if (op === 'eq') return String(x ?? '') === v;
  if (op === 'neq') return String(x ?? '') !== v;
  if (op === 'is') return x === hodnota(v) || (v === 'null' && x == null);
  if (op === 'in') return v.replace(/^\(|\)$/g, '').split(',').map(s => s.replace(/^"|"$/g, '')).includes(String(x));
  const a = typeof x === 'number' ? x : Date.parse(x) || Number(x);
  const b = /^-?\d+(\.\d+)?$/.test(v) ? Number(v) : Date.parse(v);
  if (op === 'gte') return a >= b;
  if (op === 'gt') return a > b;
  if (op === 'lt') return a < b;
  throw new Error('neznámý filtr ' + vyraz);
}
function vyber(tabulka, dotaz) {
  let radky = tabulka === 'quentino_kabina_zajemci' ? ZAJEMCI : ODHLASENI;
  let limit = Infinity;
  for (const [k, v] of dotaz) {
    if (k === 'select' || k === 'order') continue;
    if (k === 'limit') { limit = Number(v); continue; }
    radky = radky.filter(r => filtr(r, k, v));
  }
  return radky.slice(0, limit);
}
const POSLANO = [];
global.fetch = async (url, init = {}) => {
  const u = new URL(url);
  const odpoved = (status, telo) => ({ ok: status < 300, status, json: async () => telo, text: async () => JSON.stringify(telo) });
  if (u.hostname === 'api.resend.com') throw new Error('Resend se v testu volat nemá');
  const tabulka = u.pathname.replace('/rest/v1/', '');
  const dotaz = [...u.searchParams.entries()];
  if (init.headers?.apikey !== 'tajny-klic') return odpoved(401, { message: 'klíč' });
  if (!init.method || init.method === 'GET') return odpoved(200, vyber(tabulka, dotaz).map(r => ({ ...r })));
  if (init.method === 'PATCH') {
    const zmena = JSON.parse(init.body);
    const trefa = vyber(tabulka, dotaz);
    for (const r of trefa) Object.assign(r, zmena);
    return odpoved(200, /representation/.test(init.headers?.Prefer || '') ? trefa.map(r => ({ ...r })) : null);
  }
  return odpoved(405, {});
};
prodej.nastavPosilani(async z => { POSLANO.push(z); });

const novy = (id, email, co = {}) => ({
  id, vytvoreno: co.vytvoreno ?? new Date().toISOString(), email, souhlas: false, jazyk: 'cz', web: 'www.quentino.cz',
  odkaz: 'https://www.quentino.cz/kravata?kabina=abc', suma: 1180, mena: 'Kč',
  produkty: [{ nazev: 'Motýlek vínový', cena: '490 Kč', pocet: 1, url: 'https://www.quentino.cz/m', obrazek: '' },
    { nazev: 'Kšandy', cena: '690 Kč', pocet: 1, url: 'https://www.quentino.cz/k', obrazek: '' }],
  obrazek: 'data:image/jpeg;base64,' + Buffer.alloc(2000, 7).toString('base64'),
  krok: 0, krok_kdy: null, chyby: 0, chyba: '', obrazek_url: '', odhlaseno: false, nahrazeno: false,
  nakoupeno: '', nakup_suma: 0, nakup_kdy: null, kupon: '', ...co
});

/* ------------------------------------------------------------- nastavení */
console.log('\nnastavení');
const vychozi = prodej.nastaveniProdeje();
ok('výchozí: vypnuto, bez slev, dvě připomínky (druhá vypnutá)',
  !vychozi.email.zapnuto && vychozi.stupne.length === 0 && vychozi.email.kroky.length === 2 && !vychozi.email.kroky[1].zapnuto);
ok('do kabiny nejde nic e-mailového, dokud je vypnuto', !prodej.prodejProKabinu().email);
prodej.ulozProdej({
  stupne: [
    { kusu: 2, sleva: { cz: 'slevu 10 %', sk: 'zľavu 10 %', en: '10% off' }, kod: { cz: 'KABINA10', sk: 'KABINA10', en: 'KABINA10' } },
    { kusu: 3, sleva: { cz: '', sk: '', en: '' }, kod: { cz: '', sk: '', en: '' } }
  ],
  doprava: { cz: 1500, sk: 60, en: 60 },
  email: { ...vychozi.email, zapnuto: true, odesilatel: 'Quentino <kabina@quentino.cz>', odpovedet: 'info@quentino.cz' }
});
const web = prodej.prodejProKabinu();
ok('do kabiny jde jen vyplněný stupeň slevy', web.stupne.length === 1 && web.stupne[0].kod.cz === 'KABINA10');
ok('do kabiny jde i povinnost souhlasu, text odkazu a hláška',
  web.email && web.email.souhlasPovinny === false && web.email.podminkyText.cz === 'podmínky' && /souhlas/.test(web.email.souhlasChyba.cz));
ok('do kabiny jde veřejný klíč, nikdy tajný', web.email && web.email.klic === 'anon-klic' && !JSON.stringify(web).includes('tajny-klic'));
ok('SQL: veřejný klíč smí jen vkládat a jen s čistým stavem',
  /for insert to anon/.test(prodej.PRODEJ_SQL) && /krok = 0/.test(prodej.PRODEJ_SQL) && !/for select/.test(prodej.PRODEJ_SQL));

/* --------------------------------------------------------------- e-mail */
console.log('\ne-mail se vzhledem');
const n = prodej.nastaveniProdeje();
const z = prodej.sestavEmail({ ...novy('a', 'jan@example.cz'), obrazek_url: 'https://img/x.jpg' },
  { predmet: n.email.uvod.predmet.cz, text: n.email.uvod.text.cz }, n, 'vzhled');
ok('předmět a obrázek vzhledu', z.predmet === 'Váš vzhled ze zkušební kabiny' && z.html.includes('https://img/x.jpg'));
ok('odkaz na vzhled nese UTM kabiny', z.html.includes('kabina=abc&amp;utm_source=kabina&amp;utm_medium=email&amp;utm_campaign=vzhled'));
ok('dosažená sleva za kusy je v e-mailu i s kódem', z.html.includes('KABINA10') && z.text.includes('KABINA10'));
ok('bez souhlasu žádný odkaz na odhlášení (je to jediný e-mail)', !z.html.includes('kabina_odhlasit'));
const zs = prodej.sestavEmail({ ...novy('b', 'x@y.cz'), souhlas: true, jazyk: 'sk', web: 'www.quentino.sk' },
  { predmet: 'P', text: 'T {sleva}', kupon: { kod: 'NAVRAT', sleva: 'zľavu 5 %' } }, n, 'pripominka-1');
ok('se souhlasem je odkaz na odhlášení na webu zákazníka', zs.html.includes('https://www.quentino.sk/?kabina_odhlasit=b'));
ok('kupón připomínky má přednost před kódem za kusy, {sleva} se doplní',
  zs.html.includes('NAVRAT') && !zs.html.includes('KABINA10') && zs.html.includes('T zľavu 5 %'));
ok('slovenský e-mail má slovenské texty', zs.html.includes('Otvoriť vzhľad'));
/*
 * Sleva od hodnoty nákupu (Patrik, 20. 12.: „slevy nastavujeme spíš od
 * hodnoty objednávky"). Kód je nepovinný — automatická sleva v Upgates.
 */
{
  const ulozene = prodej.nastaveniProdeje();
  prodej.ulozProdej({
    stupne: [{ od: { cz: 1000, sk: 40, en: 40 }, kusu: 3, sleva: { cz: 'slevu 10 %', sk: 'zľavu 10 %', en: '10% off' }, kod: { cz: '', sk: '', en: '' } }],
    ukazatSlevu: 'nesmysl', blizko: 500
  });
  const h = prodej.nastaveniProdeje();
  ok('stupeň od částky: počet kusů se zahodí, režim a „blízko" se srovnají',
    h.stupne[0].od.cz === 1000 && h.stupne[0].kusu === 0 && h.ukazatSlevu === 'blizko' && h.blizko === 90, JSON.stringify(h.stupne[0]));
  const w = prodej.prodejProKabinu();
  ok('do kabiny jde stupeň od částky i bez kódu, s režimem', w.stupne.length === 1 && w.stupne[0].od.cz === 1000 && w.ukazatSlevu === 'blizko');
  const ez = prodej.sestavEmail({ ...novy('d', 'a@b.cz'), suma: 1180 }, { predmet: 'a', text: 'b' }, h, 'v');
  ok('nad hranicí: e-mail napíše slevu a že se odečte sama', ez.html.includes('nad 1') && ez.html.includes('odečte sama') && !ez.html.includes('<b style="font-size:18px'), '');
  const pod = prodej.sestavEmail({ ...novy('e', 'a@b.cz'), suma: 600 }, { predmet: 'a', text: 'b' }, h, 'v');
  ok('pod hranicí: o slevě ani slovo', !pod.html.includes('slevu 10 %'));
  prodej.ulozProdej({ stupne: ulozene.stupne, ukazatSlevu: 'blizko', blizko: 30 });
}
ok('HTML se escapuje', prodej.sestavEmail({ ...novy('c', 'a@b.cz'), produkty: [{ nazev: '<script>x</script>', cena: '1', pocet: 1 }] },
  { predmet: 'a', text: 'b' }, n, 'v').html.includes('&lt;script&gt;'));

/* ---------------------------------------------------------- zpracování */
(async () => {
  console.log('\nzpracování');
  setSetting('kabinaResend', 're_test');
  const poledne = new Date('2026-12-07T12:00:00');
  const pred2h = new Date(poledne.getTime() - 2 * 3600_000).toISOString();
  ZAJEMCI = [
    novy('11111111-0000-4000-a000-000000000001', 'jan@example.cz', { vytvoreno: pred2h, souhlas: true }),
    novy('11111111-0000-4000-a000-000000000002', 'eva@example.cz', { vytvoreno: pred2h })
  ];
  let r = await prodej.zpracuj(poledne);
  ok('nové vzhledy odejdou hned, oba', r.odeslano === 2 && POSLANO.length === 2, JSON.stringify(r));
  ok('obrázek se nahraje do úložiště a z tabulky se smaže',
    NAHRANO.length === 2 && ZAJEMCI.every(one => one.obrazek === '' && /vzhledy\//.test(one.obrazek_url)));
  ok('idempotence: klíč podle zájemce a kroku', POSLANO[0].idem === 'qkb-11111111-0000-4000-a000-000000000001-1');
  ok('List-Unsubscribe jen se souhlasem', POSLANO[0].odhlasit.includes('kabina_odhlasit') && POSLANO[1].odhlasit === '');
  r = await prodej.zpracuj(poledne);
  ok('podruhé se nic neposílá', r.odeslano === 0 && POSLANO.length === 2);

  /* Druhý počítač „zabral" řádek dřív: krok už není 0 → tenhle ho přeskočí */
  ZAJEMCI.push(novy('11111111-0000-4000-a000-000000000003', 'petr@example.cz', { krok: 1, krok_kdy: poledne.toISOString() }));
  r = await prodej.zpracuj(poledne);
  ok('řádek zabraný jiným počítačem se neposílá znovu', r.odeslano === 0);

  console.log('\npřipomínky');
  const { vHodinach } = prodej.__test;
  const nh = prodej.nastaveniProdeje();
  ok('připomínky jen mezi 8 a 20 h (i přes půlnoc, když se nastaví 20–8)',
    !vHodinach(nh, new Date('2026-12-08T23:00:00')) && !vHodinach(nh, new Date('2026-12-08T07:59:00'))
    && vHodinach(nh, new Date('2026-12-08T08:00:00')) && !vHodinach(nh, new Date('2026-12-08T20:00:00'))
    && vHodinach({ email: { od: 20, do: 8 } }, new Date('2026-12-08T23:00:00')));
  const vNoci = new Date(poledne.getTime() + 35 * 3600_000);
  r = await prodej.zpracuj(vNoci);
  ok('splatná připomínka v noci počká', r.odeslano === 0, vNoci.toString().slice(16, 21));
  const zitraOdpoledne = new Date(poledne.getTime() + 26 * 3600_000);
  r = await prodej.zpracuj(zitraOdpoledne);
  ok('po 24 h připomínka jen tomu, kdo souhlasil', r.odeslano === 1 && POSLANO[2].komu === 'jan@example.cz', JSON.stringify(r));
  ok('připomínka má svůj krok a UTM kampaň', ZAJEMCI[0].krok === 2 && POSLANO[2].html.includes('utm_campaign=pripominka-1'));
  r = await prodej.zpracuj(new Date(zitraOdpoledne.getTime() + 3600_000));
  ok('druhá (vypnutá) připomínka neodejde', r.odeslano === 0);

  /* Zapnout druhou s jednorázovými kódy */
  const nn = prodej.nastaveniProdeje();
  nn.email.kroky[1] = { ...nn.email.kroky[1], zapnuto: true, kupon: { kod: 'SPOLECNY', zasoba: 'JEDNA1\nDVA2', sleva: { cz: 'slevu 10 %', sk: '', en: '' } } };
  prodej.ulozProdej({ email: nn.email });
  ZAJEMCI.push(novy('11111111-0000-4000-a000-000000000004', 'ana@example.cz', { souhlas: true, krok: 2, vytvoreno: pred2h }));
  ZAJEMCI.push(novy('11111111-0000-4000-a000-000000000005', 'ota@example.cz', { souhlas: true, krok: 2, vytvoreno: pred2h }));
  ZAJEMCI.push(novy('11111111-0000-4000-a000-000000000006', 'iva@example.cz', { souhlas: true, krok: 2, vytvoreno: pred2h }));
  const za3dny = new Date(poledne.getTime() + 73 * 3600_000);
  r = await prodej.zpracuj(za3dny);
  const kody = ZAJEMCI.filter(one => one.kupon).map(one => one.kupon);
  ok('každý dostal jiný jednorázový kód, po vyčerpání společný',
    r.odeslano === 4 && new Set(kody.filter(k => k !== 'SPOLECNY')).size === 2 && kody.includes('SPOLECNY'), kody.join(','));
  ok('kód je v e-mailu a {sleva} v předmětu', POSLANO.slice(-1)[0].predmet.startsWith('slevu 10 %'));

  /* Patrik (20. 12.): „slevový kód může být pro každý jazyk jiný" */
  const nj = prodej.nastaveniProdeje();
  ok('starší nastavení s jedním kódem platí pro všechny jazyky',
    nj.email.kroky[1].kupon.kod.sk === 'SPOLECNY' && nj.email.kroky[1].kupon.kod.en === 'SPOLECNY' && nj.email.kroky[1].kupon.zasoba.sk.includes('JEDNA1'),
    JSON.stringify(nj.email.kroky[1].kupon.kod));
  nj.email.kroky[1] = { ...nj.email.kroky[1], kupon: {
    kod: { cz: 'VZHLED10', sk: 'VZHLAD10', en: 'LOOK10' }, zasoba: { cz: '', sk: 'SKJEDEN', en: '' },
    sleva: { cz: 'slevu 10 %', sk: 'zľavu 10 %', en: '10% off' }
  } };
  prodej.ulozProdej({ email: nj.email });
  ZAJEMCI.push(novy('11111111-0000-4000-a000-000000000007', 'eva@example.sk', { souhlas: true, krok: 2, vytvoreno: pred2h, jazyk: 'sk', mena: '€' }));
  ZAJEMCI.push(novy('11111111-0000-4000-a000-000000000008', 'max@example.sk', { souhlas: true, krok: 2, vytvoreno: pred2h, jazyk: 'sk', mena: '€' }));
  ZAJEMCI.push(novy('11111111-0000-4000-a000-000000000009', 'tom@example.com', { souhlas: true, krok: 2, vytvoreno: pred2h, jazyk: 'en', mena: '€' }));
  ZAJEMCI.push(novy('11111111-0000-4000-a000-000000000010', 'ema@example.cz', { souhlas: true, krok: 2, vytvoreno: pred2h }));
  r = await prodej.zpracuj(new Date(za3dny.getTime() + 3600_000));
  const kodPro = (e) => ZAJEMCI.find(one => one.email === e)?.kupon;
  ok('každý jazyk dostane svůj kód (SK ze slovenské zásoby, pak společný SK)',
    r.odeslano === 4 && [kodPro('eva@example.sk'), kodPro('max@example.sk')].sort().join(',') === 'SKJEDEN,VZHLAD10'
      && kodPro('tom@example.com') === 'LOOK10' && kodPro('ema@example.cz') === 'VZHLED10',
    ['eva@example.sk', 'max@example.sk', 'tom@example.com', 'ema@example.cz'].map(kodPro).join(','));
  const tom = POSLANO.find(one => one.komu === 'tom@example.com');
  ok('anglický e-mail má anglický kód', !!tom && tom.html.includes('LOOK10') && !tom.html.includes('VZHLED10'));

  console.log('\nnákup a odhlášení');
  ZAJEMCI = [
    novy('22222222-0000-4000-a000-000000000001', 'kupec@example.cz', { souhlas: true, krok: 1, vytvoreno: pred2h }),
    novy('22222222-0000-4000-a000-000000000002', 'nechce@example.cz', { souhlas: true, krok: 1, vytvoreno: pred2h }),
    novy('22222222-0000-4000-a000-000000000003', 'nechce@example.cz', { souhlas: true, krok: 1, vytvoreno: pred2h }),
    novy('22222222-0000-4000-a000-000000000004', 'Jina@Example.cz', { souhlas: true, krok: 1, vytvoreno: pred2h })
  ];
  OBJEDNAVKY = [
    { code: '2600123', email: 'kupec@example.cz', total: 1180, createdAt: new Date(Date.parse(pred2h) + 3600_000).toISOString() },
    { code: '2600001', email: 'jina@example.cz', total: 500, createdAt: new Date(Date.parse(pred2h) - 86_400_000).toISOString() }
  ];
  ODHLASENI = [{ id: 1, zajemce: '22222222-0000-4000-a000-000000000002' }];
  const pocet = POSLANO.length;
  r = await prodej.zpracuj(zitraOdpoledne);
  ok('nákup po vzhledu se zapíše i s částkou', ZAJEMCI[0].nakoupeno === '2600123' && ZAJEMCI[0].nakup_suma === 1180);
  ok('starší objednávka (před vzhledem) se nepočítá', ZAJEMCI[3].nakoupeno === '');
  ok('odhlášení platí pro všechny vzhledy té adresy', ZAJEMCI[1].odhlaseno && ZAJEMCI[2].odhlaseno);
  ok('připomínka odejde jen tomu, kdo nenakoupil a neodhlásil se',
    POSLANO.length - pocet === 1 && POSLANO[POSLANO.length - 1].komu === 'Jina@Example.cz');

  console.log('\npojistky');
  ZAJEMCI = Array.from({ length: 6 }, (_, i) => novy(`33333333-0000-4000-a000-00000000000${i}`, 'obet@example.cz',
    { krok: i < 5 ? 1 : 0, krok_kdy: new Date(poledne.getTime() - 3600_000 * (i + 2)).toISOString() }));
  r = await prodej.zpracuj(poledne);
  ok('šestý vzhled za den na stejnou adresu se nepošle', r.odeslano === 0 && ZAJEMCI[5].krok === -2);
  prodej.nastavPosilani(async () => { throw new Error('Resend: 403 domain not verified'); });
  ZAJEMCI = [novy('44444444-0000-4000-a000-000000000001', 'x@example.cz')];
  r = await prodej.zpracuj(poledne);
  ok('chyba odeslání: řádek se vrátí ke zkoušce a chyba se zapíše',
    ZAJEMCI[0].krok === 0 && ZAJEMCI[0].chyby === 1 && /domain/.test(ZAJEMCI[0].chyba) && /domain/.test(r.chyba));
  for (let i = 0; i < 4; i++) await prodej.zpracuj(poledne);
  ok('po pěti chybách se to vzdá (neposílá do nekonečna)', ZAJEMCI[0].krok === -1);

  console.log(failed ? `\n${failed} chyb` : '\nvše v pořádku');
  process.exit(failed ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
