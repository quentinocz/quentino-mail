/**
 * Zkouška balení objednávek — bez Electronu.
 *
 * Tři věci, na kterých balení stojí a které se špatně kontrolují okem:
 *
 *  1. **Počítá se po kusech, ne po položkách.** U „3 ks" musí být z čeho
 *     poznat, kolik jich už je v krabici; odškrtnutá položka je až ta,
 *     u které jsou v krabici všechny.
 *  2. **Načtený kód musí trefit správný řádek.** Na štítku bývá kód varianty,
 *     v objednávce kód produktu — a jsou objednávky, kde je táž položka
 *     dvakrát. „Asi ten první" znamená poslat zákazníkovi míň kusů.
 *  3. **Číslo z faktury není číslo objednávky.** QR na faktuře nese fakturu;
 *     objednávka se k ní musí dohledat přes feed.
 */
const path = require('path');
const { db, DIST } = require('./ptrans/harness.cjs');

db.exec(`
  CREATE TABLE IF NOT EXISTS packing (
    message_pk INTEGER PRIMARY KEY,
    packed_json TEXT NOT NULL DEFAULT '[]',
    counts_json TEXT NOT NULL DEFAULT '{}',
    done INTEGER NOT NULL DEFAULT 0,
    done_at TEXT);
  CREATE TABLE IF NOT EXISTS order_cache (
    message_pk INTEGER PRIMARY KEY, json TEXT, at TEXT NOT NULL);
  CREATE TABLE IF NOT EXISTS shop_orders (
    code TEXT NOT NULL, market TEXT NOT NULL DEFAULT 'cz', invoice TEXT NOT NULL DEFAULT '',
    status TEXT NOT NULL DEFAULT '', paid_date TEXT NOT NULL DEFAULT '',
    created_at TEXT NOT NULL DEFAULT '', updated_at TEXT NOT NULL DEFAULT '',
    currency TEXT NOT NULL DEFAULT '', total REAL NOT NULL DEFAULT 0,
    tracking TEXT NOT NULL DEFAULT '', name TEXT NOT NULL DEFAULT '',
    email TEXT NOT NULL DEFAULT '', phone TEXT NOT NULL DEFAULT '',
    shipment TEXT NOT NULL DEFAULT '', payment TEXT NOT NULL DEFAULT '',
    note TEXT NOT NULL DEFAULT '',
    items_json TEXT NOT NULL DEFAULT '[]',
    billing_json TEXT, postal_json TEXT, PRIMARY KEY (code, market));
  CREATE TABLE IF NOT EXISTS packing_shop (
    id INTEGER PRIMARY KEY AUTOINCREMENT, code TEXT NOT NULL, market TEXT NOT NULL DEFAULT '',
    packed_json TEXT NOT NULL DEFAULT '[]', counts_json TEXT NOT NULL DEFAULT '{}',
    done INTEGER NOT NULL DEFAULT 0, done_at TEXT, UNIQUE (code, market));
  CREATE TABLE IF NOT EXISTS messages (
    id INTEGER PRIMARY KEY, date TEXT NOT NULL DEFAULT '',
    subject TEXT NOT NULL DEFAULT '', from_addr TEXT NOT NULL DEFAULT '');
  CREATE TABLE IF NOT EXISTS products (
    code TEXT PRIMARY KEY,
    title_cz TEXT NOT NULL DEFAULT '', url_cz TEXT NOT NULL DEFAULT '', price_cz TEXT NOT NULL DEFAULT '',
    title_sk TEXT NOT NULL DEFAULT '', url_sk TEXT NOT NULL DEFAULT '', price_sk TEXT NOT NULL DEFAULT '',
    title_en TEXT NOT NULL DEFAULT '', url_en TEXT NOT NULL DEFAULT '', price_en TEXT NOT NULL DEFAULT '',
    image TEXT, category TEXT NOT NULL DEFAULT '', categories TEXT NOT NULL DEFAULT '',
    manufacturer TEXT NOT NULL DEFAULT '', availability TEXT NOT NULL DEFAULT '',
    stock INTEGER, price_num REAL,
    ean TEXT NOT NULL DEFAULT '', product_id TEXT NOT NULL DEFAULT '', stock_at TEXT NOT NULL DEFAULT '',
    search TEXT NOT NULL DEFAULT '');
  CREATE TABLE IF NOT EXISTS product_variants (
    code TEXT PRIMARY KEY, product_code TEXT NOT NULL, variant_id TEXT NOT NULL DEFAULT '',
    label TEXT NOT NULL DEFAULT '', ean TEXT NOT NULL DEFAULT '', availability TEXT NOT NULL DEFAULT '',
    stock INTEGER, price TEXT NOT NULL DEFAULT '', main INTEGER NOT NULL DEFAULT 0, sort INTEGER NOT NULL DEFAULT 0);
`);

const packing = require(path.join(DIST, 'packing.js'));

let failed = 0;
function ok(label, condition, detail) {
  if (!condition) failed++;
  console.log(`  ${condition ? '✓' : '✗'} ${label}`);
  if (!condition && detail) console.log('      ', detail);
}

function check(label, got, want) {
  const ok = JSON.stringify(got) === JSON.stringify(want);
  if (!ok) failed++;
  console.log(`  ${ok ? '✓' : '✗'} ${label}`);
  if (!ok) {
    console.log('      čekáno:', JSON.stringify(want));
    console.log('      dostal:', JSON.stringify(got));
  }
}

/* ---------- podklad ---------- */

/*
 * Data v podkladu se počítají **od dneška**, ne natvrdo.
 *
 * Dřív tu stály pevné dny (2025-09-01 a podobně) a zkouška v sobě měla
 * časovanou bombu: seznam k balení se staví z objednávek za posledních
 * 400 dní, takže objednávka „jen ve feedu" jednou tuhle hranici přelezla,
 * ze seznamu vypadla a zkouška začala padat sama od sebe — bez jediné
 * změny v kódu, který zkouší. Záleží tu přitom jen na **vzdálenostech**
 * mezi dny: co je v okně k balení, co dávno doručené, co za hranicí feedu.
 */
const DEN = 86400000;
const kdy = (dnuZpet, cas = '09:00:00.000Z') =>
  `${new Date(Date.now() - dnuZpet * DEN).toISOString().slice(0, 10)}T${cas}`;
const den = dnuZpet => kdy(dnuZpet).slice(0, 10);

function item(code, title, qty, variants = []) {
  return {
    qty, unit: 'ks', title, code, url: null, price: '', availability: null,
    variants, image: null, feedUrl: null, feedPrice: null, matched: true
  };
}

// Objednávka 022605: jedny kšandy (3 ks) a jeden pásek
const CARD = {
  orderNumber: '022605', lang: 'cz', placedAt: null, customerEmail: null, customerPhone: null,
  billing: null, shipping: null,
  items: [
    item('PS120CRV', 'Červené pánské kšandy', 3),
    item('OP01HN', 'Pásek hnědý', 1)
  ],
  shipmentName: null, shipmentPrice: null, paymentName: null, paymentPrice: null,
  total: null, historyUrl: null, adminUrl: null, adminSource: null, live: null, tracking: null
};

// Druhá objednávka: táž položka dvakrát na dvou řádcích
const SPLIT = {
  ...CARD, orderNumber: '022700',
  items: [item('PS120CRV', 'Červené pánské kšandy', 1), item('PS120CRV', 'Červené pánské kšandy', 2)]
};

db.prepare('INSERT INTO order_cache (message_pk, json, at) VALUES (?, ?, ?)')
  .run(1, JSON.stringify(CARD), new Date().toISOString());
db.prepare('INSERT INTO order_cache (message_pk, json, at) VALUES (?, ?, ?)')
  .run(2, JSON.stringify(SPLIT), new Date().toISOString());
// Půl roku stará objednávka — do okna k balení nespadá, načtená faktura ji najít musí
db.prepare('INSERT INTO order_cache (message_pk, json, at) VALUES (?, ?, ?)')
  .run(3, JSON.stringify({ ...CARD, orderNumber: '021900' }), kdy(240));
// Objednávka starší, než kam feed sahá — jedinou stopou je potvrzovací e-mail
db.prepare('INSERT INTO order_cache (message_pk, json, at) VALUES (?, ?, ?)')
  .run(4, JSON.stringify({ ...CARD, orderNumber: '020500' }), kdy(340));

/*
 * Faktury a objednávky mají v e-shopu různá čísla — právě proto se překlad
 * dělá vždycky přes feed. 022605 je objednávka rozdělaná, 021900 je dávno
 * doručená a v seznamu k balení by se sama neobjevila.
 */
const shop = db.prepare(
  `INSERT INTO shop_orders (code, market, invoice, status, created_at, updated_at, items_json)
   VALUES (?, ?, ?, ?, ?, ?, ?)`
);
// Název ve feedu je schválně starý — přednost má ten z katalogu
const FEED_ITEMS = JSON.stringify([
  { title: 'Kšandy (starý název)', code: 'PS120CRV-110', quantity: 2, price: 479 },
  { title: 'Pásek hnědý', code: 'OP01HN', quantity: 1, price: 690 }
]);
shop.run('022605', 'cz', '999111', 'Přijata', den(50), den(49), FEED_ITEMS);
shop.run('021900', 'cz', '998700', 'Doručeno', den(240), den(236), FEED_ITEMS);
/*
 * Past, na kterou se přišlo v provozu: číslo faktury jedné objednávky je
 * zároveň číslem jiné objednávky. Faktura 020100 patří objednávce 019800,
 * ale existuje i objednávka 020100 — otevřít se musí ta z faktury.
 */
shop.run('019800', 'cz', '020100', 'Vyřizuje se', den(310), den(309), FEED_ITEMS);
shop.run('020100', 'cz', '020400', 'Vyřizuje se', den(292), den(291), FEED_ITEMS);
// Objednávka jen ve feedu, bez potvrzovacího mailu — balit se musí dát i tak
shop.run('018000', 'cz', '018100', 'Vyřizuje se', den(370), den(369), FEED_ITEMS);
// Objednávka bez položek — do seznamu k balení nepatří, balit se na ní nedá nic
shop.run('017000', 'cz', '017100', 'Vyřizuje se', den(380), den(379), '[]');

/*
 * Adresy. Doručovací u výdejního místa, jinde jen fakturační — přesně jak to
 * chodí z e-shopu. Bez nich by karta při balení mlčky ukázala prázdno.
 */
const addr = db.prepare('UPDATE shop_orders SET billing_json = ?, postal_json = ?, name = ? WHERE code = ?');
const POSTAL = JSON.stringify({
  name: 'Jana Nováková', company: '', street: 'Vodičkova 30',
  city: 'Praha 1', zip: '110 00', country: 'CZ', state: ''
});
const BILLING = JSON.stringify({
  name: 'Jana Nováková', company: '', street: 'Dlouhá 12',
  city: 'Praha 1', zip: '110 00', country: 'CZ', state: ''
});
for (const code of ['022605', '021900', '019800', '020100', '018000']) {
  addr.run(BILLING, POSTAL, 'Jana Nováková', code);
}

// Potvrzovací maily — starší objednávka je jen tady, mimo okno k balení
const mail = db.prepare('INSERT INTO messages (id, date, subject, from_addr) VALUES (?, ?, ?, ?)');
mail.run(1, kdy(50), 'Objednávka č. 022605 přijata', 'info@quentino.cz');
mail.run(2, kdy(51), 'Objednávka č. 022700 přijata', 'info@quentino.cz');
mail.run(3, kdy(240), 'Objednávka č. 021900 přijata', 'info@quentino.cz');
// Objednávka, ke které se karta nikdy neuložila — najít se musí podle předmětu
mail.run(4, kdy(340), 'Objednávka č. 020500 přijata', 'info@quentino.cz');
mail.run(6, kdy(310), 'Objednávka č. 019800 přijata', 'info@quentino.cz');
mail.run(7, kdy(292), 'Objednávka č. 020100 přijata', 'info@quentino.cz');
mail.run(5, kdy(340, '09:05:00.000Z'), 'Sleva 020500 jen dnes', 'newsletter@jinyshop.cz');

// Doména e-shopu se bere z adresy feedu — bez ní se odesílatel neuzná
db.prepare(
  'INSERT INTO settings(key, value) VALUES(?,?) ON CONFLICT(key) DO UPDATE SET value = excluded.value'
).run('productFeedUrl', 'https://www.quentino.cz/feed.xml');

// Kšandy mají v katalogu variantu, na štítku je její kód
db.prepare('INSERT INTO products (code, title_cz, availability) VALUES (?, ?, ?)')
  .run('PS120CRV', 'Červené pánské kšandy', 'Skladem');
db.prepare('INSERT INTO product_variants (code, product_code, label) VALUES (?, ?, ?)')
  .run('PS120CRV-110', 'PS120CRV', 'Délka: 110cm');

/* ---------- 1. počítání kusů ---------- */

console.log('\nPočty kusů');

let st = packing.setItemCount(1, 0, 1);
check('jeden kus z tří: nezaškrtnuto', [st.counts['0'], st.packed], [1, []]);

st = packing.setItemCount(1, 0, 3);
check('všechny tři kusy: položka odškrtnutá', [st.counts['0'], st.packed], [3, [0]]);

st = packing.setItemCount(1, 0, 9);
check('víc kusů, než je v objednávce, se ořízne', st.counts['0'], 3);

st = packing.setItemCount(1, 0, 0);
check('nula kusy i odškrtnutí zruší', [st.counts['0'], st.packed], [undefined, []]);

st = packing.setItemPacked(1, 1, true);
check('odškrtnutí jednokusové položky', [st.counts['1'], st.packed], [1, [1]]);

/* ---------- 2. načítání kódů ---------- */

console.log('\nČtení kódů');

let hit = packing.scanItem(1, 'PS120CRV');
check('první kus ze tří', [hit.ok, hit.index, hit.count, hit.needMore], [true, 0, 1, 2]);

hit = packing.scanItem(1, 'quentino:PS120CRV-110');
check('kód varianty trefí řádek s kódem produktu', [hit.ok, hit.index, hit.count], [true, 0, 2]);

hit = packing.scanItem(1, 'https://www.quentino.cz/p/PS120CRV');
check('kód z adresy produktu', [hit.ok, hit.count, hit.needMore], [true, 3, 0]);

hit = packing.scanItem(1, 'PS120CRV');
check('čtvrtý kus se nepřipíše', [hit.ok, hit.reason], [false, 'already']);

hit = packing.scanItem(1, 'XX999');
check('cizí kód se nepřiřadí', [hit.ok, hit.reason], [false, 'notInOrder']);

// Táž položka na dvou řádcích: druhý kus musí jít na řádek, kterému chybí
packing.scanItem(2, 'PS120CRV');
hit = packing.scanItem(2, 'PS120CRV');
check('druhý kus přeskočí zaplněný řádek', [hit.ok, hit.index, hit.count], [true, 1, 1]);

/* ---------- 4. starší záznamy ---------- */

console.log('\nZáznamy z doby před počítáním kusů');

db.prepare('UPDATE packing SET packed_json = ?, counts_json = ? WHERE message_pk = ?')
  .run('[0,1]', '{}', 1);
hit = packing.scanItem(1, 'OP01HN');
check('odškrtnutá položka se dopočítá na plný počet', [hit.ok, hit.reason], [false, 'already']);

/* ---------- 3. objednávka podle faktury ---------- */

async function orders() {
  console.log('\nObjednávka podle čísla');

  /*
   * Objednávka, která je ve feedu, se vždycky vede podle feedu — i když
   * k ní e-mail existuje. Odškrtání se drží u čísla, pod kterým se objednávka
   * vede, a dvě různá čísla pro tutéž objednávku by rozešla odškrtané kusy.
   */
  /*
   * Načtené číslo je vždycky číslo faktury — QR na dokladu jiné nenese.
   * Objednávka se k němu dohledá přes feed.
   */
  const num = async (value) => (await packing.openOrder(value)).order?.card.orderNumber;
  check('faktura přes feed objednávek', await num('999111'), '022605');
  check('bez vodicích nul u faktury', await num('0999111'), '022605');
  check('číslo objednávky se jako faktura nebere', (await packing.openOrder('022605')).ok, false);
  // Ruční pole je výslovná výjimka: číslo objednávky opsané z e-shopu
  check('číslo objednávky jen na vyžádání',
    (await packing.openOrder('022605', 'code')).order?.card.orderNumber, '022605');

  const feedFirst = (await packing.openOrder('022605', 'code')).order;
  check('objednávka z feedu se vede podle feedu, ne podle mailu',
    [feedFirst.source, feedFirst.messageId < 0], ['feed', true]);

  const missing = await packing.openOrder('880123');
  check('neznámé číslo řekne, kam až feed sahá',
    [missing.ok, missing.reason, /feed má \d+ objednávek/.test(missing.message)],
    [false, 'notInFeed', true]);
  check('a mluví o faktuře, ne o objednávce', /^Faktura 880123/.test(missing.message), true);
  check('krátký nesmysl', (await packing.openOrder('ab')).reason, 'noNumber');

  // Stav z feedu jde s objednávkou, aby šlo u starší poznat, že je hotová
  const fresh = (await packing.openOrder('999111')).order;
  check('stav z feedu u rozdělané', [fresh.shop.status, fresh.shop.final], ['Přijata', false]);

  /*
   * Stará doručená objednávka: v seznamu k balení není, ale načtená faktura
   * ji musí najít — a rovnou říct, že jde o konečný stav a odkdy.
   */
  const old = (await packing.openOrder('998700')).order;
  check('stará objednávka se najde podle faktury', old?.card.orderNumber, '021900');
  check('konečný stav i s datem',
    [old.shop.status, old.shop.final, old.shop.at], ['Doručeno', true, den(236)]);
  /*
   * Objednávka starší, než kam feed sahá, ve feedu vůbec není — tam zůstává
   * jedinou stopou potvrzovací e-mail a vede se podle něj.
   */
  const mailOnly = (await packing.openOrder('020500', 'code')).order;
  check('objednávka mimo feed se najde podle e-mailu',
    [mailOnly?.messageId, mailOnly?.source], [4, 'mail']);

  /*
   * Tady se to dřív lámalo: 020100 je faktura objednávky 019800 a zároveň
   * číslo úplně jiné objednávky. Ze čtečky je to vždycky faktura, takže se
   * musí otevřít 019800 — a při výslovném hledání podle objednávky ta druhá.
   * Kdyby se obě čísla míchala, balilo by se cizí zboží.
   */
  check('shodné číslo se ze čtečky čte jako faktura',
    (await packing.openOrder('020100')).order.card.orderNumber, '019800');
  check('a jako objednávka jen na vyžádání',
    (await packing.openOrder('020100', 'code')).order.card.orderNumber, '020100');

  console.log('\nObjednávka bez e-mailu');

  /*
   * K téhle objednávce potvrzovací mail není. Podklady se vezmou z feedu,
   * kde je u položek rovnou kód varianty — a odškrtávat se proti nim musí dát
   * stejně jako proti mailu.
   */
  const feed = (await packing.openOrder('018100')).order;
  check('objednávka jen z feedu', [feed?.source, feed?.messageId < 0], ['feed', true]);
  check('položky z feedu i s počty',
    feed.card.items.map(i => [i.code, i.qty]), [['PS120CRV-110', 2], ['OP01HN', 1]]);
  check('varianta a název se doplní z katalogu, ne z feedu',
    [feed.card.items[0].title, feed.card.items[0].variants],
    ['Červené pánské kšandy', ['Délka: 110cm']]);

  const hit = packing.scanItem(feed.messageId, 'PS120CRV-110');
  check('odškrtávání funguje i u objednávky z feedu',
    [hit.ok, hit.count, hit.needMore], [true, 1, 1]);
  const again = (await packing.openOrder('018100')).order;
  check('stav odškrtání se uloží', again.counts['0'], 1);
  check('a drží se stejné číslo', again.messageId, feed.messageId);
}

/* ---------- 7. seznam k balení z feedu ---------- */

async function fromFeed() {
  console.log('\nSeznam k balení');

  /*
   * Seznam se staví z feedu, ne z potvrzovacích e-mailů. Kontroluje se, že
   * v něm objednávky jsou i bez jediného e-mailu a že nesou adresu — právě
   * kvůli ní se rozbor adres do feedu doplňoval.
   */
  const scan = await packing.scanOrders(400);
  const codes = scan.orders.map(o => o.card.orderNumber);
  ok('objednávky z feedu jsou v seznamu', codes.includes('018000'), JSON.stringify(codes));
  ok('všechny jsou vedené jako z feedu',
    scan.orders.every(o => o.source === 'feed' && o.messageId < 0),
    JSON.stringify(scan.orders.map(o => [o.card.orderNumber, o.source, o.messageId])));

  const one = scan.orders.find(o => o.card.orderNumber === '018000');
  check('adresa z feedu se dostane na kartu',
    [one.card.shipping?.name, one.card.shipping?.lines],
    ['Jana Nováková', ['Vodičkova 30', '110 00 Praha 1']]);
  check('stav objednávky jde s ní', one.shop.status, 'Vyřizuje se');

  /*
   * Poznámka zákazníka na kartě.
   *
   * Cesta z databáze na kartu vede přes převod mezi dvěma tvary řádku
   * a sloupec se v něm dá zapomenout — přesně to se stalo: v databázi
   * poznámka byla, do vývozu dopravci se dostala, ale v detailu při balení
   * nebyla vidět vůbec. Tichá chyba, kterou nic jiného nechytí.
   */
  db.prepare("UPDATE shop_orders SET note = ? WHERE code = '018000'")
    .run('Zvoňte prosím na Nováka, zvonek nefunguje');
  const znovu = await packing.scanOrders(400);
  const sPoznamkou = znovu.orders.find(o => o.card.orderNumber === '018000');
  check('poznámka zákazníka je na kartě',
    sPoznamkou.card.note, 'Zvoňte prosím na Nováka, zvonek nefunguje');

  /*
   * Odškrtání se drží u čísla, pod kterým se objednávka vede. Když ji jednou
   * otevře seznam a podruhé načtená faktura, musí to být totéž číslo — jinak
   * by se odškrtané kusy rozešly.
   */
  const scanned = (await packing.openOrder('018100')).order;
  check('načtená faktura otevře tutéž objednávku jako seznam',
    scanned.messageId, one.messageId);

  // Objednávka bez položek se do seznamu neplete — balit se na ní nedá nic
  ok('objednávka bez položek v seznamu není',
    !codes.includes('017000'), JSON.stringify(codes));
}

orders().then(fromFeed).then(() => {
  /* ---------- dvojice ---------- */

/*
 * Jeden e-shop vedený ve feedech pod dvěma trhy (rychlý jako `cz`, úplný
 * jako `sk`) znamenal tutéž objednávku dvakrát — v seznamu se to při balení
 * četlo jako dvě krabice. Vyhrává řádek s novějším stavem.
 */
{
  const card = (code) => ({ orderNumber: code, items: [{ title: 'Kravata', qty: 1 }] });
  const dvojice = packing.__test.dedupe([
    { messageId: -1, date: '2026-09-08T08:00:00', card: card('023853'), packed: [], counts: {},
      done: false, doneAt: null, source: 'feed',
      shop: { code: '023853', invoice: '023847', status: 'Platba úspěšná', at: '2026-09-08T08:00:00', final: false } },
    { messageId: -2, date: '2026-09-08T08:00:00', card: card('023853'), packed: [], counts: {},
      done: false, doneAt: null, source: 'feed',
      shop: { code: '023853', invoice: '023847', status: 'Probíhá příprava', at: '2026-09-08T12:00:00', final: false } },
    { messageId: -3, date: '2026-09-08T09:00:00', card: card('023854'), packed: [], counts: {},
      done: false, doneAt: null, source: 'feed',
      shop: { code: '023854', invoice: '023848', status: 'Přijata', at: '2026-09-08T09:00:00', final: false } }
  ]);
  check('z dvojice zůstane jedna', dvojice.length, 2);
  check('a je to ta s novějším stavem', dvojice[0].shop.status, 'Probíhá příprava');
  check('ostatní objednávky zůstávají', dvojice[1].shop.code, '023854');
  const rozdelana = packing.__test.dedupe([
    { messageId: -1, date: '2026-09-08T08:00:00', card: card('9'), packed: [0], counts: { 0: 1 }, done: true, doneAt: 'x', source: 'feed', shop: { code: '9', status: 'Přijata', at: '2026-09-08T08:00:00' } },
    { messageId: -2, date: '2026-09-08T08:00:00', card: card('9'), packed: [], counts: {}, done: false, doneAt: null, source: 'feed', shop: { code: '9', status: 'Odesláno', at: '2026-09-09T08:00:00' } }
  ])[0];
  check('novější stav nezahodí, co už je zabalené', [rozdelana.shop.status, rozdelana.messageId, rozdelana.done], ['Odesláno', -1, true]);
}

console.log(failed === 0 ? '\n✓ balení sedí' : `\n✗ ${failed} nesedí`);
  process.exit(failed === 0 ? 0 : 1);
});
