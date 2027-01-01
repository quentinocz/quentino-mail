/**
 * Zkouška napojení na Zásilkovnu.
 *
 * Zásilkovna se v kontejneru volat nedá, zato se dá zkoušet přesně to, na
 * čem u cizí služby stojí všechno ostatní: jestli se pošle správný XML
 * dokument, jestli se z odpovědi přečte číslo zásilky — a hlavně jestli se
 * z chyby dostane **jejich vlastní věta**, ne naše „nepovedlo se".
 */
const path = require('path');
const { db, DIST } = require('./ptrans/harness.cjs');

let failed = 0;
function check(label, got, want) {
  const ok = JSON.stringify(got) === JSON.stringify(want);
  if (!ok) failed++;
  console.log(`  ${ok ? '✓' : '✗'} ${label}`);
  if (!ok) { console.log('      čekáno:', JSON.stringify(want)); console.log('      dostal:', JSON.stringify(got)); }
}
function ok(label, value) { check(label, !!value, true); }

db.exec(`
  CREATE TABLE IF NOT EXISTS shop_orders (
    code TEXT NOT NULL, market TEXT NOT NULL DEFAULT 'cz', status TEXT NOT NULL DEFAULT '',
    paid INTEGER NOT NULL DEFAULT 0, paid_date TEXT NOT NULL DEFAULT '', resolved INTEGER NOT NULL DEFAULT 0,
    invoice TEXT NOT NULL DEFAULT '', created_at TEXT NOT NULL DEFAULT '', updated_at TEXT NOT NULL DEFAULT '',
    currency TEXT NOT NULL DEFAULT '', total REAL NOT NULL DEFAULT 0, tracking TEXT NOT NULL DEFAULT '',
    customer_id TEXT NOT NULL DEFAULT '', name TEXT NOT NULL DEFAULT '', email TEXT NOT NULL DEFAULT '',
    phone TEXT NOT NULL DEFAULT '', shipment TEXT NOT NULL DEFAULT '', payment TEXT NOT NULL DEFAULT '',
    note TEXT NOT NULL DEFAULT '',
    pickup_id TEXT NOT NULL DEFAULT '', pickup_name TEXT NOT NULL DEFAULT '', weight REAL NOT NULL DEFAULT 0,
    items_json TEXT NOT NULL DEFAULT '[]', billing_json TEXT, postal_json TEXT, seen_at TEXT NOT NULL DEFAULT '',
    PRIMARY KEY (code, market)
  );
`);

const add = (row) => db.prepare(
  `INSERT OR REPLACE INTO shop_orders
   (code, market, name, email, phone, currency, total, shipment, payment, pickup_id, pickup_name,
    weight, note, items_json, postal_json)
   VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`
).run(row.code, 'cz', row.name, row.email, row.phone, 'CZK', row.total, row.shipment, row.payment,
  row.pickupId ?? '', row.pickupName ?? '', row.weight ?? 0, row.note ?? '',
  JSON.stringify(row.items ?? []), row.postal ? JSON.stringify(row.postal) : null);

add({ code: '024100', name: 'Jana Nováková', email: 'jana@example.cz', phone: '+420777123456',
  total: 1290, shipment: 'Zásilkovna Z-Box', payment: 'Dobírka', pickupId: '12345', weight: 380,
  items: [{ title: 'Kravata vínová', quantity: 1 }],
  postal: { name: 'Jana Nováková', company: 'Z-BOX Praha 1', street: 'Dlouhá 12', city: 'Praha', zip: '110 00', country: 'CZ' } });
// Výdejní místo bez čísla — zásilka se nesmí založit naslepo
add({ code: '024101', name: 'Petr Malý', email: 'petr@example.cz', phone: '+420777000111',
  total: 590, shipment: 'Zásilkovna Výdejní místo', payment: 'Platba kartou', pickupName: 'Trafika U Nádraží',
  items: [{ title: 'Motýlek', quantity: 1 }], postal: null });
// Jiný dopravce
add({ code: '024102', name: 'Eva Krátká', email: 'eva@example.cz', phone: '+420777222333',
  total: 800, shipment: 'PPL', payment: 'Dobírka', items: [], postal: null });

/*
 * Šifrování hesel stojí na Electronu (`safeStorage`), který mimo aplikaci
 * není. Zkouší se napojení na Zásilkovnu, ne trezor — heslo tedy projde tak,
 * jak je.
 */
const secPath = require.resolve(path.join(DIST, 'secure.js'));
require.cache[secPath] = { id: secPath, filename: secPath, loaded: true, exports: {
  encrypt: v => v, decrypt: v => v
} };

const packeta = require(path.join(DIST, 'packeta.js'));
const { __test } = packeta;

// Odpovědi Zásilkovny tak, jak vypadají doopravdy
const sent = [];
global.fetch = async (url, init) => {
  sent.push(String(init.body));
  const body = String(init.body);
  if (body.includes('<createPacket>')) {
    return {
      ok: true, status: 200,
      text: async () => '<?xml version="1.0"?><response><status>ok</status><result>'
        + '<id>1234567890</id><barcode>Z 123 4567 890</barcode></result></response>'
    };
  }
  if (body.includes('<packetCourierNumber>')) {
    return { ok: true, status: 200, text: async () => '<response><status>ok</status><result>SK99887766</result></response>' };
  }
  if (body.includes('<packetCourierLabelPdf>')) {
    const pdf = Buffer.from('%PDF-1.4 štítek dopravce').toString('base64');
    return { ok: true, status: 200, text: async () => `<response><status>ok</status><result>${pdf}</result></response>` };
  }
  if (body.includes('<packetLabelPdf>')) {
    /* Zásilka mimo síť Zásilkovny menší štítek odmítne — jako doopravdy */
    if (global.odmitniMensi && !body.includes('<format>A6 on A6</format>')) {
      return { ok: true, status: 200, text: async () => '<response><status>fault</status><fault>NotSupported</fault><string>Format is not supported for this carrier</string></response>' };
    }
    const pdf = Buffer.from('%PDF-1.4 zkouška').toString('base64');
    return { ok: true, status: 200, text: async () => `<response><status>ok</status><result>${pdf}</result></response>` };
  }
  return { ok: true, status: 200, text: async () => '<response><status>ok</status></response>' };
};

(async () => {
  console.log('\nZásilkovna:\n');

  packeta.savePacketaSetup({ password: 'tajne', eshop: 'quentino.cz', labelFormat: 'A6 on A4', labelOffset: 0 });
  ok('heslo se uloží zašifrované', packeta.packetaSetup().hasPassword);

  const out = await packeta.createPackets(['024100', '024101', '024102']);
  check('založí se jen ta, co má číslo výdejny', out.created.map(one => one.code), ['024100']);
  check('a zbytek se vypíše s důvodem', out.failed.map(one => one.code), ['024101', '024102']);
  /*
   * Bez čísla výdejny se hádat nesmí: spletený název znamená balík v jiném
   * městě. V důvodu musí být vidět, o které místo šlo.
   */
  ok('u chybějícího čísla se řekne které místo', out.failed[0].reason.includes('Trafika U Nádraží'));

  const request = sent[0];
  ok('posílá se dokument s metodou v kořeni', request.includes('<createPacket>'));
  ok('heslo jde uvnitř dokumentu', request.includes('<apiPassword>tajne</apiPassword>'));
  ok('číslo objednávky je číslo zásilky', request.includes('<number>024100</number>'));
  ok('jméno se rozdělí na křestní a příjmení',
    request.includes('<name>Jana</name>') && request.includes('<surname>Nováková</surname>'));
  ok('výdejna jde číslem, ne adresou',
    request.includes('<addressId>12345</addressId>') && !request.includes('<street>'));
  ok('dobírka se přenese', request.includes('<cod>1290</cod>'));
  ok('a obsah zásilky taky', request.includes('<note>kravata</note>'));
  /*
   * Váha se bere z feedu, ne paušálem. E-shop ji počítá z položek a posílá
   * v gramech; u zásilky s pěti kravatami by půl kila nesedělo.
   */
  ok('váha jde z feedu v kilogramech', request.includes('<weight>0.38</weight>'));
  check('bez váhy ve feedu se použije výchozí',
    __test.weightOf({ weight: 0 }, { defaultWeight: 0.5 }), 0.5);

  // Podruhé se táž objednávka nezakládá — byly by z ní dva balíky
  sent.length = 0;
  const again = await packeta.createPackets(['024100']);
  check('podruhé se nezakládá', [again.created.length, sent.length], [1, 0]);

  /* Tatáž objednávka z feedu dvou trhů (1. 1. 2027) — jedna zásilka, ne dvě */
  {
    const sl = db.prepare('PRAGMA table_info(shop_orders)').all().map(x => x.name);
    const kopie = (kod, zmeny) => { const r = { ...db.prepare("SELECT * FROM shop_orders WHERE code = '024100' LIMIT 1").get(), code: kod, ...zmeny }; db.prepare(`INSERT INTO shop_orders (${sl.join(',')}) VALUES (${sl.map(() => '?').join(',')})`).run(...sl.map(x => r[x])); };
    kopie('024190', { market: 'cz' }); kopie('024190', { market: 'sk' });
    kopie('024191', { market: 'cz' }); kopie('024191', { market: 'sk', email: 'nekdo@jiny.sk' });
    sent.length = 0;
    const dva = await packeta.createPackets(['024190', '024191']);
    check('objednávka ze dvou feedů = jedna zásilka', [dva.created.map(x => x.code), sent.filter(x => x.includes('<createPacket>')).length], [['024190'], 1]);
    ok('dva různí zákazníci pod jedním číslem se nepošlou', /dvě různé objednávky/.test(dva.failed[0]?.reason ?? ''));
    const { shipOrders } = require(path.join(DIST, 'shipexport.js'));
    check('totéž pro PPL a Balíkovnu', shipOrders(['024190', '024191'], '').rows.map(x => x.code), ['024190']);
    db.prepare("DELETE FROM shop_orders WHERE code IN ('024190','024191')").run();
    sent.length = 0;
  }
  check('a vrátí se ta původní zásilka', again.created[0].packetId, '1234567890');

  /*
   * Dřívější „A6 on A4" z nastavení Zásilkovny se napoprvé přenese do
   * tiskárny štítků jako arch A4 se čtvrtinami — tisk se pod rukama nezmění.
   */
  const tisk = require(path.join(DIST, 'tisk.js'));
  const prvni = tisk.nastaveni().dopravci.zasilkovna;
  check('staré „A6 on A4" → arch A4 se čtvrtinami', [prvni.kam, prvni.arch, prvni.velikost], ['a4', '4xA6', 'A6']);
  /* Skládání na arch potřebuje okno s pdf.js — tady se zkouší jen „do PDF" */
  tisk.ulozNastaveni({ dopravci: { ...tisk.nastaveni().dopravci, zasilkovna: { ...prvni, kam: 'pdf' } } });
  const labels = await packeta.labelsPdf(['024100', '024101']);
  const labelRequest = sent[sent.length - 1];
  ok('štítek se chce po zásilce', labelRequest.includes('<packetLabelPdf>') && labelRequest.includes('<packetId>1234567890</packetId>'));
  /* Na arch ho skládá aplikace sama — od Zásilkovny jeden štítek na stránku */
  ok('jeden štítek na stránku (A6 na A6)', labelRequest.includes('<format>A6 on A6</format>'));
  check('zásilka bez štítku se vypíše', labels.missing, ['024101']);
  check('štítek se počítá jen k založeným', labels.count, 1);
  const stitky = require(path.join(DIST, 'stitky.js'));
  const ulozeny = stitky.stitekPro('024100');
  ok('štítek se uloží k objednávce', ulozeny && ulozeny.dopravce === 'zasilkovna' && require('fs').existsSync(ulozeny.soubor));
  check('i s číslem zásilky', ulozeny && ulozeny.cislo, 'Z 123 4567 890');
  ok('bez tiskárny jde do Stažených (nic se netiskne)', labels.printed === 0 && /stitky-zasilkovna/.test(labels.file || ''));

  /* Menší štítek (A7): kde ho Zásilkovna odmítne, vezme se A6 */
  const n = tisk.nastaveni();
  tisk.ulozNastaveni({ dopravci: { ...n.dopravci, zasilkovna: { ...n.dopravci.zasilkovna, velikost: 'A7' } } });
  sent.length = 0;
  global.odmitniMensi = true;
  const mensi = await packeta.labelsPdf(['024100']);
  global.odmitniMensi = false;
  ok('nejdřív se zkusí A7', sent.some(b => b.includes('<format>A7 on A7</format>')));
  ok('a po odmítnutí A6', sent[sent.length - 1].includes('<format>A6 on A6</format>') && mensi.count === 1);
  sent.length = 0;
  await packeta.labelsPdf(['024100']);
  ok('jinak zůstane A7', sent[sent.length - 1].includes('<format>A7 on A7</format>'));

  /* ---------- zahraničí na adresu přes dopravce Zásilkovny (23. 12.) ---------- */
  add({ code: '024200', name: 'Ján Kováč', email: 'jan@example.sk', phone: '+421900111222',
    total: 40, shipment: 'Doručení na adresu – Slovensko', payment: 'Platba kartou', weight: 300,
    items: [{ title: 'Motýlek', quantity: 1 }],
    postal: { name: 'Ján Kováč', street: 'Hlavná 5/12a', city: 'Žilina', zip: '010 01', country: 'SK' } });
  const nepoznana = await packeta.createPackets(['024200']);
  ok('nepřiřazená doprava se nezaloží', nepoznana.created.length === 0 && /jiný dopravce/.test(nepoznana.failed[0].reason));
  const dopravci = require(path.join(DIST, 'dopravci.js'));
  dopravci.ulozPrirazeni('Doručení na adresu – Slovensko', { dopravce: 'zasilkovna', zpusob: 'auto' });
  const bezId = await packeta.createPackets(['024200']);
  ok('na adresu bez ID dopravce: řekne, co chybí', bezId.created.length === 0 && /chybí dopravce Zásilkovny/.test(bezId.failed[0].reason), bezId.failed[0] && bezId.failed[0].reason);
  dopravci.ulozPrirazeni('Doručení na adresu – Slovensko', { dopravce: 'zasilkovna', zpusob: 'auto', carrierId: '131' });
  sent.length = 0;
  const sk = await packeta.createPackets(['024200']);
  const skReq = sent.find(b => b.includes('<createPacket>')) || '';
  ok('na adresu: založeno', sk.created.length === 1 && sk.created[0].carrierId === '131');
  ok('addressId = ID dopravce, ulice a číslo zvlášť', skReq.includes('<addressId>131</addressId>') && skReq.includes('<street>Hlavná</street>')
    && skReq.includes('<houseNumber>5/12a</houseNumber>') && skReq.includes('<city>Žilina</city>') && skReq.includes('<zip>01001</zip>'));
  sent.length = 0;
  const skStitek = await packeta.labelsPdf(['024200']);
  ok('štítek dopravce (ne Zásilkovny): číslo zásilky u dopravce a jeho štítek',
    sent.some(b => b.includes('<packetCourierNumber>')) && sent.some(b => b.includes('<courierNumber>SK99887766</courierNumber>')) && skStitek.count === 1);
  check('rozdělení ulice', [packeta.rozdelUlici('Dlouhá 12'), packeta.rozdelUlici('Nám. Míru 1209/6'), packeta.rozdelUlici('Bez čísla')],
    [{ ulice: 'Dlouhá', cislo: '12' }, { ulice: 'Nám. Míru', cislo: '1209/6' }, { ulice: 'Bez čísla', cislo: '' }]);

  /* ---------- chyby ---------- */

  global.fetch = async () => ({
    ok: true, status: 200,
    text: async () => '<response><status>fault</status><fault>PacketAttributesFault</fault>'
      + '<string>Chybná data zásilky</string><detail><attributes>'
      + '<fault><name>addressId</name><fault>Pobočka neexistuje</fault></fault>'
      + '</attributes></detail></response>'
  });
  const bad = await packeta.createPackets(['024100', '024103']);
  // Objednávka 024100 už zásilku má, takže se nevolá; ověřuje se čtení chyby
  check('chybová věta je jejich, ne naše',
    __test.faultOf('<response><status>fault</status><fault>X</fault><string>Chybná data zásilky</string>'
      + '<detail><fault><name>addressId</name><fault>Pobočka neexistuje</fault></fault></detail></response>'),
    'Chybná data zásilky (addressId: Pobočka neexistuje)');
  ok('a nespolkne se', bad.created.length === 1);

  ok('název s ampersandem dokument nerozbije', __test.esc('Trafika U & Nádraží') === 'Trafika U &amp; Nádraží');
  check('prázdné kolonky se neposílají', __test.elems({ a: '1', b: '', c: null, d: 2 }), '<a>1</a><d>2</d>');

  /* ---------- poznámka zákazníka ---------- */

/*
 * Zásilkovna má na poznámku **jedno** pole a používá se už na obsah
 * zásilky. Poznámka zákazníka je pokyn, podle kterého se jedná, takže jde
 * první — když se něco useká, ať je to obsah, ne „nechte u sousedů“.
 */
console.log('\npoznámka zákazníka:');
{
  check('bez poznámky zůstane jen obsah',
    __test.packetNote('', '2 kravaty'), '2 kravaty');
  check('s poznámkou jde pokyn první',
    __test.packetNote('Nechte u sousedů', '2 kravaty'), 'Nechte u sousedů • 2 kravaty');
  const dlouha = 'Prosím doručte až po dvacátém, do té doby jsem pryč a nemám to jak převzít, '
    + 'případně zavolejte na uvedené číslo a domluvíme se jinak';
  const slozene = __test.packetNote(dlouha, '2 kravaty');
  ok('dlouhý text se vejde do jejich pole', slozene.length <= 128, `délka ${slozene.length}`);
  ok('a pokyn v něm zůstane celý začátek', slozene.startsWith('Prosím doručte až po dvacátém'));
}

console.log(failed === 0 ? '\nvše sedí\n' : `\n${failed} nesedí\n`);
  process.exit(failed === 0 ? 0 : 1);
})();
