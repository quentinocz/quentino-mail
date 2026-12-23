/**
 * Zkouška PPL API (CPL) proti falešnému serveru.
 *
 * Skutečné API tu není — zkouší se, co rozhoduje: token (a jeho držení),
 * tvar zásilek (produkty, výdejní místo, dobírka, bez diakritiky), dávka
 * s hlavičkou Location, čekání na „Complete", stažení štítku (PDF i base64)
 * a že se tatáž objednávka podruhé nezaloží.
 */
const path = require('path');
const http = require('http');
const { db, DIST } = require('./ptrans/harness.cjs');
const secPath = require.resolve(path.join(DIST, 'secure.js'));
require.cache[secPath] = { id: secPath, filename: secPath, loaded: true, exports: { encrypt: v => v, decrypt: v => v } };

let failed = 0;
function check(label, got, want) {
  const ok = JSON.stringify(got) === JSON.stringify(want);
  if (!ok) failed++;
  console.log(`  ${ok ? '✓' : '✗'} ${label}`);
  if (!ok) { console.log('      čekáno:', JSON.stringify(want)); console.log('      dostal:', JSON.stringify(got)); }
}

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
   (code, market, name, email, phone, currency, total, shipment, payment, pickup_id, note,
    items_json, billing_json, postal_json)
   VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?)`
).run(row.code, 'cz', row.name, row.email, row.phone, row.currency ?? 'CZK', row.total,
  row.shipment, row.payment, row.pickupId ?? '', row.note ?? '', JSON.stringify(row.items ?? []),
  JSON.stringify(row.billing ?? null), row.postal ? JSON.stringify(row.postal) : null);


add({
  code: '023758', name: 'Tomáš Bartoník', email: 't@example.cz', phone: '+420 735 829 763',
  total: 1049, shipment: 'PPL ParcelBox', payment: 'Platba kartou online', pickupId: 'KM10439155',
  items: [{ title: 'Vínová kravata', code: 'K-118', quantity: 2, price: 490 }],
  postal: { name: 'Tomáš Bartoník', company: 'ABOX CHV Gabrielovo nám.', street: 'Gabrielovo náměstí 452', city: 'Chýnov', zip: '391 55', country: 'CZ' }
});
add({
  code: '023845', name: 'Taťána Malyš', email: 'tamal@example.cz', phone: '+420 730862251',
  total: 487, shipment: 'PPL', payment: 'Dobírka',
  items: [{ title: 'Motýlek modrý', code: 'M-3', quantity: 1, price: 390 }],
  postal: { name: 'Taťána Malyš', company: '', street: 'Kubelíkova 1209/6', city: 'Hradec Králové', zip: '500 03', country: 'CZ' }
});
add({
  code: '023846', name: 'Ján Kováč', email: 'jan@example.sk', phone: '+421 900111222',
  total: 40, currency: 'EUR', shipment: 'PPL', payment: 'Dobírka',
  items: [{ title: 'Kravata', code: 'K-1', quantity: 1, price: 40 }],
  postal: { name: 'Ján Kováč', company: '', street: 'Hlavná 5', city: 'Žilina', zip: '010 01', country: 'SK' }
});

const api = require(path.join(DIST, 'pplapi.js'));
const T = api.__test;

console.log('\nPPL API:\n');

check('bez diakritiky', T.latinka('Taťána Malyš, „Hradec Králové“ – 1209/6'), 'Tatana Malys, "Hradec Kralove" - 1209/6');
const P = T.VYCHOZI_PRODUKTY;
check('produkty podle druhu', [
  T.produktPro({ country: 'CZ', pickupId: 'KM1', shipment: '', cod: 0 }, P),
  T.produktPro({ country: 'CZ', pickupId: '', shipment: 'PPL', cod: 100 }, P),
  T.produktPro({ country: 'SK', pickupId: '', shipment: 'PPL', cod: 10 }, P),
  T.produktPro({ country: 'CZ', pickupId: '', shipment: 'PPL ParcelBox', cod: 0 }, P)
], ['SMAR', 'PRID', 'COND', 'SMAR']);
check('PDF v base64 se pozná', T.naPdf(Buffer.from(JSON.stringify(Buffer.from('%PDF-1.4 x').toString('base64')))).subarray(0, 4).toString(), '%PDF');

/* Falešné API */
let tokenu = 0; let davky = []; let dotazuStavu = 0;
const server = http.createServer((q, r) => {
  let telo = '';
  q.on('data', d => { telo += d; });
  q.on('end', () => {
    const u = new URL(q.url, 'http://x');
    if (u.pathname === '/login/getAccessToken') {
      tokenu++;
      const f = new URLSearchParams(telo);
      if (f.get('client_secret') !== 'tajne' || f.get('scope') !== 'myapi2') { r.writeHead(401); return r.end('{"error":"invalid_client"}'); }
      r.writeHead(200, { 'Content-Type': 'application/json' });
      return r.end(JSON.stringify({ access_token: 'tok', expires_in: 1800, token_type: 'Bearer' }));
    }
    if (q.headers.authorization !== 'Bearer tok') { r.writeHead(401); return r.end(); }
    if (u.pathname === '/shipment/batch' && q.method === 'POST') {
      const j = JSON.parse(telo);
      davky.push(j);
      r.writeHead(201, { Location: `/shipment/batch/b${davky.length}` });
      return r.end();
    }
    const m = /^\/shipment\/batch\/(b\d+)$/.exec(u.pathname);
    if (m) {
      dotazuStavu++;
      const d = davky[Number(m[1].slice(1)) - 1];
      const hotovo = dotazuStavu > 1;
      r.writeHead(200, { 'Content-Type': 'application/json' });
      return r.end(JSON.stringify({
        items: d.shipments.map((s, i) => ({ referenceId: s.referenceId, shipmentNumber: hotovo ? `4012${i}` : null,
          importState: hotovo ? (s.recipient.country === 'SK' ? 'Error' : 'Complete') : 'InProcess',
          errorMessage: s.recipient.country === 'SK' ? 'Product not allowed' : undefined,
          labelUrl: hotovo ? `http://localhost:4351/data/g${i}` : undefined })),
        completeLabel: hotovo ? { labelUrls: [`http://localhost:4351/shipment/batch/${m[1]}/label?pageSize=Default`] } : undefined
      }));
    }
    if (/\/label$/.test(u.pathname)) {
      /* Celý arch jako base64 v JSONu */
      r.writeHead(200, { 'Content-Type': 'application/json' });
      return r.end(JSON.stringify(Buffer.from('%PDF-1.4\n%%EOF\n').toString('base64')));
    }
    if (/^\/data\/g\d+$/.test(u.pathname)) {
      r.writeHead(200, { 'Content-Type': 'application/pdf' });
      return r.end(jedenStitek);
    }
    if (u.pathname === '/codelist/product') {
      r.writeHead(200, { 'Content-Type': 'application/json' });
      return r.end(JSON.stringify([{ code: 'PRIV', name: 'PPL Parcel CZ Private' }, { code: 'SMAR', name: 'PPL Parcel CZ Smart' }]));
    }
    r.writeHead(404); r.end();
  });
});

let jedenStitek = null;
(async () => {
  /* Štítek jedné zásilky: opravdové PDF (100 × 150 mm), ať jde spojit s dalšími */
  const { PDFDocument } = require('pdf-lib');
  const doc = await PDFDocument.create();
  doc.addPage([283, 425]);
  jedenStitek = Buffer.from(await doc.save());
  await new Promise(r => server.listen(4351, r));
  api.ulozNastaveni({ clientId: 'quentino', tajne: 'tajne', adresa: 'http://localhost:4351' });
  check('připraveno', api.pripraveno(), true);

  const zkouska = await api.vyzkouset();
  check('vyzkoušet: produkty a chybějící kódy', [zkouska.produkty.length, zkouska.chybi.includes('PRID')], [2, true]);

  const tisky = [];
  const tiskni = async (pdf, popis, kody) => { tisky.push({ popis, kody, pdf: pdf.subarray(0, 4).toString() }); return { vytisknuto: 2, soubor: '/x.pdf', poznamka: '' }; };
  const ulozene = [];
  const out = await api.odeslat(['023758', '023845', '023846'], [{ code: '023845', text: 'Zvoňte na Malyše' }], tiskni,
    { ulozit: (code, pdf, cislo) => ulozene.push({ code, pdf: pdf.subarray(0, 4).toString(), cislo }) });
  const d = davky[0];
  check('jedna dávka se třemi zásilkami', d.shipments.length, 3);
  const box = d.shipments.find(s => s.referenceId === '023758');
  check('výdejní místo: kód a produkt', [box.specificDelivery.parcelShopCode, box.productType], ['KM10439155', 'SMAR']);
  const cod = d.shipments.find(s => s.referenceId === '023845');
  check('dobírka: částka, měna, VS', [cod.cashOnDelivery.codPrice, cod.cashOnDelivery.codCurrency, cod.cashOnDelivery.codVarSym, cod.productType], [487, 'CZK', '23845', 'PRID']);
  check('adresa bez diakritiky, PSČ bez mezer', [cod.recipient.city, cod.recipient.zipCode, cod.recipient.name], ['Hradec Kralove', '50003', 'Tatana Malys']);
  check('schválená poznámka i obsah', cod.note, 'Zvonte na Malyse | motylek');
  check('štítky: PDF', d.labelSettings.format, 'Pdf');
  check('založeno 2, chyba u SK se jménem objednávky', [out.created.map(z => z.code).sort(), out.failed.map(f => f.code)], [['023758', '023845'], ['023846']]);
  check('chyba říká proč', /Product not allowed/.test(out.failed[0].reason), true);
  check('štítky se tiskly najednou', [tisky.length, tisky[0].pdf, out.printed], [1, '%PDF', 2]);
  check('každý štítek se uložil k objednávce i s číslem zásilky', ulozene.map(u => [u.code, u.pdf, u.cislo]).sort(),
    [['023758', '%PDF', '40120'], ['023845', '%PDF', '40121']]);
  check('tisk ví, čí štítky to jsou', tisky[0].kody.sort(), ['023758', '023845']);

  await api.odeslat(['023758'], [], tiskni, { ulozit: () => {} });
  check('podruhé se nezakládá (jen tisk)', [davky.length, tisky.length], [1, 2]);
  check('token se drží', tokenu, 1);

  server.close();
  console.log(failed === 0 ? '\n✓ PPL API sedí\n' : `\n${failed} nesedí\n`);
  process.exit(failed === 0 ? 0 : 1);
})().catch(e => { console.error(e); process.exit(1); });
