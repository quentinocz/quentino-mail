/**
 * Sledovací čísla, stav zásilek, Balíkovna přes API České pošty a import
 * sledovacích čísel do Upgates (Patrik, 25. 12.).
 *
 *  1. čísla ze štítků (Zásilkovna, PPL, Česká pošta) a podle tvaru,
 *  2. registr: sběr ze všech zdrojů, číslo, které e-shop už má, se znovu
 *     neposílá, nejnovější číslo objednávky,
 *  3. kontrola stavu: fáze, doručeno, kdy se ptát znovu,
 *  4. Zásilkovna `packetStatus`, PPL `GET /shipment` (napodobené API),
 *  5. Česká pošta: podpis HMAC podle specifikace ZSKSService 1.0.1, tělo
 *     zásilky (Balíkovna / na adresu, dobírka), odpověď se štítkem,
 *     druhý výklad klíče po 401,
 *  6. Upgates: CSV (hlavička v hranatých závorkách, Windows-1250) a API
 *     (`PUT /api/v2/orders`, updated_yn),
 *  7. průvodce importem a okno nastavení na opsané stránce administrace.
 *
 *   npx tsc -p tsconfig.main.json --outDir dist/ptdist && node tools/sledovani-test.cjs
 */
const path = require('path');
const fs = require('fs');
const crypto = require('crypto');
const { db, DIST } = require('./ptrans/harness.cjs');

let failed = 0;
function check(label, got, want) {
  const ok = JSON.stringify(got) === JSON.stringify(want);
  if (!ok) failed++;
  console.log(`  ${ok ? '✓' : '✗'} ${label}`);
  if (!ok) { console.log('      čekáno:', JSON.stringify(want)); console.log('      dostal:', JSON.stringify(got)); }
}
function ok(label, value, note = '') { check(label + (value ? '' : note ? ` (${note})` : ''), !!value, true); }
function stub(rel, exports) {
  const p = require.resolve(path.join(DIST, rel));
  require.cache[p] = { id: p, filename: p, loaded: true, exports };
}
stub('secure.js', { encrypt: v => `enc:${v}`, decrypt: v => String(v).replace(/^enc:/, '') });
const electron = require('electron');
electron.app.getPath = () => require('os').tmpdir();

const { setSetting, getSetting } = require(path.join(DIST, 'db.js'));
const sled = require(path.join(DIST, 'sledovani.js'));
const cp = require(path.join(DIST, 'cpostapi.js'));
const packeta = require(path.join(DIST, 'packeta.js'));
const pplapi = require(path.join(DIST, 'pplapi.js'));
const upgates = require(path.join(DIST, 'upgates.js'));
const imp = require(path.join(DIST, 'upgatesImport.js'));

const odpoved = (status, body, typ = 'application/json') =>
  new Response(typeof body === 'string' ? body : JSON.stringify(body), { status, headers: { 'content-type': typ } });

(async () => {
  /* ---------- 1. čísla ---------- */
  console.log('\nsledovací čísla ze štítků:\n');
  check('Zásilkovna „Z 123 4567 890"', sled.cisloZeStitku('Jana Nováková\nZ 123 4567 890\nZ1234567890', 'zasilkovna'), 'Z1234567890');
  check('PPL 11 číslic (telefon 420… ne)', sled.cisloZeStitku('Tel +420 777 123 456\n40990012345\nVS 20261234\n40990012345', 'ppl'), '40990012345');
  check('PPL s mezerami', sled.cisloZeStitku('Zásilka 4099 0012 345', 'ppl'), '40990012345');
  check('Česká pošta DV4201253759E', sled.cisloZeStitku('Balík Do ruky DV 4201 2537 59E\nDV4201253759E', 'balikovna'), 'DV4201253759E');
  check('nic → prázdné', sled.cisloZeStitku('bez čísla', 'ppl'), '');
  check('dopravce podle tvaru', ['Z1234567890', '40990012345', 'NB1234567890E', 'xyz'].map(sled.dopravcePodleCisla), ['zasilkovna', 'ppl', 'balikovna', null]);

  /* ---------- 2. registr ---------- */
  console.log('\nregistr:\n');
  for (const t of ['zasilky_sled', 'packeta_packets', 'stitky_obj']) { try { db.exec(`DELETE FROM ${t}`); } catch { /* ještě není */ } }
  sled.__reset();
  db.exec(`CREATE TABLE IF NOT EXISTS shop_orders (code TEXT, market TEXT DEFAULT 'cz', name TEXT DEFAULT '', email TEXT DEFAULT '', phone TEXT DEFAULT '',
    currency TEXT DEFAULT 'CZK', total REAL DEFAULT 0, shipment TEXT DEFAULT '', payment TEXT DEFAULT '', note TEXT DEFAULT '', tracking TEXT DEFAULT '',
    pickup_id TEXT DEFAULT '', pickup_name TEXT DEFAULT '', weight REAL DEFAULT 0, invoice TEXT DEFAULT '', items_json TEXT DEFAULT '[]',
    billing_json TEXT, postal_json TEXT, created_at TEXT DEFAULT '', updated_at TEXT DEFAULT '', PRIMARY KEY (code, market))`);
  db.exec(`CREATE TABLE IF NOT EXISTS stitky_obj (code TEXT PRIMARY KEY, dopravce TEXT DEFAULT '', soubor TEXT DEFAULT '', cislo TEXT DEFAULT '', zdroj TEXT DEFAULT '', kdy TEXT DEFAULT '', vytisknuto TEXT DEFAULT '')`);
  db.exec("DELETE FROM shop_orders WHERE code LIKE '9900%'");
  const obj = (code, tracking = '', shipment = 'Zásilkovna') => db.prepare(
    `INSERT INTO shop_orders (code, market, created_at, updated_at, tracking, name, shipment) VALUES (?, 'cz', ?, ?, ?, ?, ?)`
  ).run(code, new Date().toISOString(), new Date().toISOString(), tracking, `Zákazník ${code}`, shipment);
  obj('99001'); obj('99002', '', 'PPL'); obj('99003', '', 'Balíkovna'); obj('99004', 'Z9999999999'); obj('99005');
  packeta.packetsFor([]);   // vytvoří tabulku
  db.prepare("INSERT INTO packeta_packets (code, packet_id, barcode, created_at) VALUES ('99001', '1234567890', 'Z1234567890', '')").run();
  setSetting('pplApiZasilky', JSON.stringify({ '99002': { code: '99002', shipmentNumber: '40990012345', batchId: 'b', labelUrl: '', at: new Date().toISOString() } }));
  setSetting('cpostApiZasilky', JSON.stringify({ '99003': { code: '99003', cislo: 'NB1234567890E', at: new Date().toISOString(), upozorneni: '' } }));
  const nove = sled.nactiCisla();
  check('sebráno ze Zásilkovny, PPL API, ČP API i z e-shopu', nove, 4);
  const vse = sled.seznam();
  const r = code => vse.find(z => z.code === code);
  check('dopravce a zdroj', ['99001', '99002', '99003'].map(c => [r(c).dopravce, r(c).zdroj]), [['zasilkovna', 'api'], ['ppl', 'api'], ['balikovna', 'api']]);
  check('číslo z e-shopu je už v Upgates', [r('99004').upgatesZpusob, r('99004').cislo], ['eshop', 'Z9999999999']);
  check('jméno z objednávky a odkaz na sledování', [r('99002').jmeno, /ppl\.cz.*40990012345/.test(r('99002').url)], ['Zákazník 99002', true]);
  check('druhé načtení nic nepřidá', sled.nactiCisla(), 0);
  check('k exportu jen ta, která Upgates nemá', sled.kExportu().map(x => x.code).sort(), ['99001', '99002', '99003']);
  sled.nastavRucne('99005', 'z 555 5555 555');
  check('ručně zadané číslo (normalizované)', sled.seznam({ kody: ['99005'] }).map(z => [z.cislo, z.dopravce, z.zdroj]), [['Z5555555555', 'zasilkovna', 'ručně']]);
  sled.nastavRucne('99005', 'Z5555555556', '', 'Z5555555555');
  check('oprava čísla nahradí to staré', sled.seznam({ kody: ['99005'] }).map(z => z.cislo), ['Z5555555556']);
  db.prepare("UPDATE shop_orders SET tracking = 'Z5555555556' WHERE code = '99005'").run();
  sled.nactiCisla();
  check('když se číslo objeví ve feedu, Upgates ho má', sled.seznam({ kody: ['99005'] })[0].upgatesZpusob, 'eshop');

  /* ---------- 3. kontrola stavu ---------- */
  console.log('\nkontrola stavu:\n');
  const odpovedi = { Z1234567890: { faze: 'delivered', text: 'Doručeno', kdy: '2026-12-24 10:00', zdroj: 'api' },
    '40990012345': { faze: 'ready', text: 'Připraveno k vyzvednutí', kdy: '', zdroj: 'api' }, NB1234567890E: null };
  const ptano = [];
  const zjisti = async (d, c) => { ptano.push(c); if (c === 'Z9999999999') throw new Error('stránka nedostupná'); return odpovedi[c] ?? null; };
  let vys = await sled.zkontroluj(undefined, 40, zjisti);
  check('zkontrolovány všechny nedoručené', [vys.zkontrolovano, vys.doruceno, vys.chyby], [4, 1, 1]);
  const po = sled.seznam();
  check('fáze a hláška', [po.find(z => z.code === '99001').faze, po.find(z => z.code === '99001').stav, !!po.find(z => z.code === '99001').dorucenoKdy], ['delivered', 'Doručeno', true]);
  check('neznámý stav a chyba se zapíšou', [po.find(z => z.code === '99003').chyba, po.find(z => z.code === '99004').chyba], ['stav se nepodařilo zjistit', 'stránka nedostupná']);
  ptano.length = 0;
  vys = await sled.zkontroluj(undefined, 40, zjisti);
  check('hned znovu se nikdo neptá (doručené vůbec)', ptano.length, 0);
  check('fáze Zásilkovny podle kódu', [7, 5, 10, 1, 4, 999].map(k => sled.fazePacketa(k)), ['delivered', 'ready', 'problem', 'pending', 'transit', null]);
  check('k vyzvednutí se kontroluje nejdřív za 6 h', sled.__test.interval('ready', 3) / 3600_000, 6);

  /* ---------- 3b. když API nestačí, čte se stránka dopravce ---------- */
  {
    const pw = require.resolve(path.join(DIST, 'pplWeb.js')); const pa = require.resolve(path.join(DIST, 'pplapi.js'));
    const puv = [require(pw), require(pa)];
    let web = { faze: 'delivered', text: 'Doručeno', kdy: '' }; let api = async () => []; let test = false;
    require.cache[pw].exports = { ...puv[0], stavPplZWebu: async () => { if (web instanceof Error) throw web; return web; } };
    require.cache[pa].exports = { ...puv[1], pripraveno: () => true, nastaveni: () => ({ test }), sledovani: (...x) => api(...x) };
    const z = async () => (await sled.zjistiStav('ppl', '40990012345'))?.zdroj;
    check('PPL: API nic neví → stránka', await z(), 'web');
    api = async () => { throw new Error('401'); };
    check('PPL: API spadne → stránka', await z(), 'web');
    api = async () => [{ stav: 'Xyz', text: 'qqq', kdy: '', faze: null }];
    check('PPL: z odpovědi API nejde poznat stav → stránka', await z(), 'web');
    api = async () => [{ stav: 'Delivered', text: 'Doručeno', kdy: '', faze: 'delivered' }];
    check('PPL: API odpoví → platí API', await z(), 'api');
    test = true;
    check('PPL: zkušební prostředí se nebere', await z(), 'web');
    require.cache[pw].exports = puv[0]; require.cache[pa].exports = puv[1];
  }

  /* ---------- 4. API dopravců (napodobená) ---------- */
  console.log('\nAPI dopravců:\n');
  setSetting('packetaPassword', 'enc:abcdef0123456789abcdef');
  global.fetch = async (url, init) => {
    const body = String(init?.body ?? '');
    if (/packetStatus/.test(body)) {
      ok('  packetStatus nese heslo a číslo zásilky', /<apiPassword>abcdef0123456789abcdef<\/apiPassword><packetId>1234567890<\/packetId>/.test(body), body);
      return odpoved(200, '<response><status>ok</status><result><dateTime>2026-12-24T10:00:00</dateTime><statusCode>7</statusCode><codeText>delivered</codeText><statusText>Zásilka byla doručena</statusText></result></response>', 'text/xml');
    }
    return odpoved(500, 'x');
  };
  check('Zásilkovna packetStatus', await packeta.stavZasilky('Z1234567890'), { kod: 7, kodText: 'delivered', text: 'Zásilka byla doručena', kdy: '2026-12-24T10:00:00', dopravce: '' });

  setSetting('pplApi', JSON.stringify({ clientId: 'c', adresa: 'https://ppl.invalid/api' }));
  setSetting('pplApiSecret', 'enc:s');
  const pplVolani = [];
  global.fetch = async (url) => {
    pplVolani.push(String(url));
    if (/getAccessToken/.test(url)) return odpoved(200, { access_token: 't', expires_in: 1800 });
    if (/\/shipment\?/.test(url)) return odpoved(200, [
      { shipmentNumber: '40990012345', shipmentState: 'Delivered', trackAndTrace: { lastEventName: 'Zásilka doručena', lastEventDate: '2026-12-24T09:00:00' } },
      { shipmentNumber: '40990099999', shipmentState: 'None', trackAndTrace: { lastEventName: 'Zásilka převzata od odesílatele', lastEventDate: '' } }
    ]);
    return odpoved(404, '');
  };
  const ppl = await pplapi.sledovani(['40990012345', '40990099999']);
  ok('PPL: dotaz ShipmentNumbers pro obě zásilky', pplVolani.some(u => /ShipmentNumbers=40990012345&ShipmentNumbers=40990099999/.test(u)), pplVolani.join(' '));
  check('PPL: doručeno podle stavu, jinak hláška', ppl.map(x => [x.faze, x.text]), [['delivered', 'Zásilka doručena'], [null, 'Zásilka převzata od odesílatele']]);

  /* ---------- 5. Česká pošta ---------- */
  console.log('\nČeská pošta (B2B ZSKSService):\n');
  const ts = 1735120000; const nonce = '74b03ffb-34e1-419e-8c6f-f8275bad9a41';
  const telo = '{"a":1}';
  const h = cp.podpis(telo, 'TOKEN', 'tajne', 'text', ts, nonce);
  const hash = crypto.createHash('sha256').update(telo).digest('hex');
  const ocekavany = crypto.createHmac('sha256', 'tajne').update(`${hash};${ts};${nonce}`).digest('base64');
  check('hlavičky podle specifikace', Object.keys(h).sort(), ['Api-Token', 'Authorization', 'Authorization-Content-SHA256', 'Authorization-Timestamp']);
  check('SHA256 těla jako hex (64 znaků)', [h['Authorization-Content-SHA256'], h['Authorization-Content-SHA256'].length], [hash, 64]);
  check('podpis = Base64(HMAC(hash;timestamp;nonce, secretKey))', h.Authorization, `CP-HMAC-SHA256 nonce="${nonce}", signature="${ocekavany}"`);
  const g = cp.podpis('', 'TOKEN', 'tajne', 'text', ts, nonce);
  check('bez těla „;timestamp;nonce" a bez hlavičky hashe',
    [g.Authorization.includes(crypto.createHmac('sha256', 'tajne').update(`;${ts};${nonce}`).digest('base64')), 'Authorization-Content-SHA256' in g], [true, false]);
  const kb64 = Buffer.from('tajny-klic').toString('base64');
  check('druhý výklad klíče: dekódovaný Base64',
    cp.podpis('', 'T', kb64, 'base64', ts, nonce).Authorization.includes(crypto.createHmac('sha256', Buffer.from('tajny-klic')).update(`;${ts};${nonce}`).digest('base64')), true);

  const n = { ...cp.nastaveni(), customerId: 'M04048', postCode: '13000', idForm: 101, prefixVydejna: 'NB', prefixAdresa: 'DR', sluzby: '7+S', sluzbaDobirka: '41',
    odesilatel: { nazev: 'Quentino s.r.o.', ulice: 'Dlouhá 12/3', obec: 'Praha', psc: '11000', telefon: '+420 777 111 222', email: 'eshop@quentino.cz' },
    ucet: { predcisli: '', cislo: '123456789', banka: '0100' } };
  const zakaz = { code: '0099003', market: 'cz', name: 'Jana Nováková', company: 'Balíkovna Praha 1', street: 'Jindřišská 14', city: 'Praha', zip: '110 00', country: 'CZ',
    phone: '+420 603 123 456', email: 'jana@example.cz', currency: 'CZK', total: 990, goods: 900, cod: 990, weight: 450, pickupId: '11000', pickupName: 'Balíkovna',
    shipment: 'Balíkovna', payment: 'Dobírka', invoice: '', note: '', items: [{ name: 'Kravata', quantity: 2, price: 450 }] };
  const b = cp.teloZasilky(zakaz, n, 'Zvonit 2×');
  check('Balíkovna: prefix NB, místo podle čísla, kg, dobírka',
    [b.parcelData.parcelParams[0].prefixParcelCode, b.parcelData.parcelAddress.address.zipCode, b.parcelData.parcelParams[0].weight, b.parcelData.parcelParams[0].amount, b.parcelData.parcelParams[0].currency],
    ['NB', '11000', 0.45, 990, 'CZK']);
  check('služby + dobírka (41), VS jako číslo', [b.parcelData.parcelParams[0].services, b.parcelData.parcelParams[0].vsParcel, b.parcelData.parcelParams[0].vsVoucher],
    [[{ service: '7' }, { service: 'S' }, { service: '41' }], 99003, 99003]);
  check('adresát: jméno a příjmení, mobil 9 číslic, u výdejny bez firmy',
    [b.parcelData.parcelAddress.firstName, b.parcelData.parcelAddress.surname, b.parcelData.parcelAddress.contacts.mobileNumber, b.parcelData.parcelAddress.companyName],
    ['Jana', 'Nováková', '603123456', undefined]);
  check('hlavička: customerId, PSČ podací pošty, odesílatel, účet pro dobírku',
    [b.parcelHeader.customerId, b.parcelHeader.postCode, b.parcelHeader.sender.address.street, b.parcelHeader.sender.address.houseNumber, b.parcelHeader.cashOnDeliveryRecipient.bankAccount],
    ['M04048', '13000', 'Dlouhá', '12', { account: '123456789', bank: '0100' }]);
  check('formulář štítku a poznámka (nejvýš 50 znaků)', [b.printParams.idForm, b.parcelData.parcelParams[0].notePrint.length <= 50], [101, true]);
  const d = cp.teloZasilky({ ...zakaz, pickupId: '', shipment: 'Balík Do ruky', cod: 0, company: 'Firma s.r.o.' }, n, '');
  check('na adresu: DR, PSČ z adresy, bez dobírky a bez účtu',
    [d.parcelData.parcelParams[0].prefixParcelCode, d.parcelData.parcelAddress.address.zipCode, d.parcelData.parcelParams[0].amount, 'cashOnDeliveryRecipient' in d.parcelHeader, d.parcelData.parcelAddress.companyName],
    ['DR', '11000', undefined, false, 'Firma s.r.o.']);

  const pdf = Buffer.from('%PDF-1.4 štítek');
  const ro = cp.rozeberOdpoved(JSON.stringify({ responseHeader: { resultHeader: { responseCode: 1, responseText: 'OK' },
    resultParcelData: [{ recordNumber: '1', parcelCode: 'NB4201253759E', resultData: [{ responseCode: 1, responseText: 'OK' }] }] },
    responsePrintParams: { file: pdf.toString('base64') } }));
  check('odpověď: číslo zásilky a PDF štítku', [ro.cislo, ro.pdf?.toString('latin1').slice(0, 5), ro.chyby], ['NB4201253759E', '%PDF-', []]);
  const spatne = cp.rozeberOdpoved(JSON.stringify({ responseHeader: { resultHeader: { responseCode: 19, responseText: 'BATCH_INVALID' },
    resultParcelData: [{ recordNumber: '1', parcelCode: '', resultData: [{ responseCode: 261, responseText: 'MISSING_SIZE_CATEGORY' }] }] } }));
  check('odmítnutá zásilka: důvody', spatne.chyby, ['BATCH_INVALID', '261 MISSING_SIZE_CATEGORY']);
  check('stav z libovolného tvaru odpovědi', cp.textStavu({ statusInfo: { status: 91, statusName: 'Dodání zásilky', reasonName: 'Doručeno', statusDate: '2026-12-24T10:00:00' } }),
    { text: 'Dodání zásilky — Doručeno', kdy: '2026-12-24T10:00:00' });

  /* Podání přes napodobený server: 401 s textovým klíčem → projde dekódovaný */
  db.prepare("UPDATE shop_orders SET name = 'Jana Nováková', payment = 'Dobírka', total = 990, pickup_id = '11000', pickup_name = 'Balíkovna', postal_json = ? WHERE code = '99003'")
    .run(JSON.stringify({ name: 'Jana Nováková', street: 'Jindřišská 14', city: 'Praha', zip: '11000', country: 'CZ', company: 'Balíkovna Praha 1' }));
  setSetting('cpostApiZasilky', '{}');
  cp.ulozNastaveni({ ...n, token: 'TOKEN', tajne: kb64, test: true, adresa: 'https://cp.invalid', zapnuto: true });
  setSetting('cpostApiKlic', '');
  const cpVolani = [];
  global.fetch = async (url, init) => {
    const hdr = init.headers;
    const ocek = crypto.createHmac('sha256', Buffer.from('tajny-klic')).update(`${hdr['Authorization-Content-SHA256'] ?? ''};${hdr['Authorization-Timestamp']};${/nonce="([^"]+)"/.exec(hdr.Authorization)[1]}`).digest('base64');
    const platny = hdr.Authorization.includes(ocek);
    cpVolani.push({ url: String(url), platny, telo: init.body ? JSON.parse(init.body) : null });
    if (!platny) return odpoved(401, [{ message: 'Unauthorized' }]);
    return odpoved(200, { responseHeader: { resultHeader: { responseCode: 1, responseText: 'OK' }, resultParcelData: [{ recordNumber: '1', parcelCode: 'NB4201253759E' }] },
      responsePrintParams: { file: pdf.toString('base64') } });
  };
  const ulozene = [];
  const vysledek = await cp.odeslat(['99003'], [], async (p, popis, k) => ({ vytisknuto: k.length, soubor: '', poznamka: '' }),
    { ulozit: (code, p, c) => ulozene.push([code, c]) });
  check('Balíkovna založená, štítek uložený a vytištěný', [vysledek.created.map(z => z.cislo), ulozene, vysledek.printed, vysledek.failed], [['NB4201253759E'], [['99003', 'NB4201253759E']], 1, []]);
  ok('volá se /restservices/ZSKSService/v1/cz/parcels na testovacím serveru', cpVolani.every(v => v.url.startsWith('https://cp.invalid/restservices/ZSKSService/v1/cz/parcels')), cpVolani.map(v => v.url).join(' '));
  check('po 401 zkusí dekódovaný klíč a zapamatuje si ho', [cpVolani.map(v => v.platny), getSetting('cpostApiKlic', '')], [[false, true], 'base64']);
  cpVolani.length = 0;
  const znovu = await cp.odeslat(['99003'], [], async () => ({ vytisknuto: 0, soubor: '', poznamka: '' }));
  check('založenou zásilku nezakládá znovu', [cpVolani.length, znovu.created.length], [0, 1]);
  cp.ulozNastaveni({ customerId: '' });
  setSetting('cpostApiZasilky', '{}');
  const bez = await cp.odeslat(['99003'], [], async () => ({ vytisknuto: 0, soubor: '', poznamka: '' }));
  ok('bez technologického čísla nepodá a řekne proč', /technologické číslo/.test(bez.failed[0]?.reason ?? ''), JSON.stringify(bez.failed));
  cp.ulozNastaveni({ customerId: 'M04048' });

  /* ---------- 6. Upgates ---------- */
  console.log('\ndo Upgates:\n');
  const csv = sled.upgatesCsv([{ code: '99001', cislo: 'Z1234567890' }, { code: '99002', cislo: '40990012345' }], 'Odeslaná');
  const text = csv.toString('latin1');
  check('CSV: hlavička v hranatých závorkách, čárky, CRLF', text.split('\r\n')[0], '[ORDER_NUMBER],[TRACKING_NUMBER],[ORDER_STATUS]');
  ok('CSV ve Windows-1250 („á" = 0xE1)', csv.includes(0xe1) && !csv.includes(0xc3));
  check('CSV bez stavu má jen dva sloupce', sled.upgatesCsv([{ code: '1', cislo: 'Z1' }]).toString('latin1').split('\r\n')[0], '[ORDER_NUMBER],[TRACKING_NUMBER]');

  setSetting('upgatesUrl', 'https://shop.admin.s1.upgates.com'); setSetting('upgatesLogin', 'api'); setSetting('upgatesKey', 'enc:k');
  sled.ulozNastaveni({ menitStav: false, upgates: 'api' });
  const puty = [];
  global.fetch = async (url, init) => {
    const body = JSON.parse(init.body);
    puty.push({ url: String(url), method: init.method, body });
    return odpoved(200, { orders: body.orders.map(o => ({ order_number: o.order_number, updated_yn: o.order_number !== '99003',
      messages: o.order_number === '99003' ? [{ message: 'Objednávka neexistuje' }] : [] })) });
  };
  const api1 = await sled.doUpgatesApi();
  check('PUT /api/v2/orders, tracking_code, bez změny stavu a bez e-mailů',
    [puty[0].method, puty[0].url, puty[0].body.orders.map(o => Object.keys(o).sort().join('+')), puty[0].body.send_emails_yn],
    ['PUT', 'https://shop.admin.s1.upgates.com/api/v2/orders', ['order_number+tracking_code', 'order_number+tracking_code', 'order_number+tracking_code'], false]);
  check('updated_yn → uloženo, chyba se zapíše', [api1.odeslano, api1.chyby], [2, [{ code: '99003', proc: 'Objednávka neexistuje' }]]);
  check('uložená už nejsou k exportu', sled.kExportu().map(x => x.code), ['99003']);
  sled.ulozNastaveni({ menitStav: true, stav: 'Odeslaná', stavId: '7', emaily: true });
  puty.length = 0;
  global.fetch = async (url, init) => { const body = JSON.parse(init.body); puty.push({ body }); return odpoved(200, { orders: { order_number: body.orders[0].order_number, updated_yn: true, messages: [] } }); };
  await sled.doUpgatesApi();
  check('se stavem: status_id má přednost, e-maily podle nastavení', [puty[0].body.orders[0].status_id, puty[0].body.orders[0].status, puty[0].body.send_emails_yn], [7, undefined, true]);
  check('odpověď jako jeden objekt (ne pole) se taky přečte', sled.kExportu().length, 0);
  sled.ulozNastaveni({ menitStav: false, upgates: 'csv' });

  /* ---------- 7b. plán odeslání (Balení → Odeslat) ---------- */
  console.log('\nplán odeslání:\n');
  const odeslani = require(path.join(DIST, 'odeslani.js'));
  obj('99010', '', 'Zásilkovna'); obj('99011', '', 'PPL'); obj('99012', '', 'Osobní odběr');
  let pl = await odeslani.plan(['99001', '99010', '99002', '99011', '99003', '99012', '99010']);
  const tvar = p => p.dopravci.map(d => [d.id, d.zpusob, d.kOdeslani, d.podane]);
  check('podle dopravce: co odeslat a co už je podané', tvar(pl),
    [['zasilkovna', 'api', ['99010'], ['99001']], ['ppl', 'api', ['99011'], ['99002']], ['balikovna', 'api', ['99003'], []]]);
  check('objednávka bez poznaného dopravce zvlášť (a nic dvakrát)', [pl.bezDopravce, pl.dopravci[0].kody], [['99012'], ['99001', '99010']]);
  setSetting('packetaPassword', '');
  pl = await odeslani.plan(['99010']);
  check('Zásilkovna bez API hesla: nejde, s důvodem', [pl.dopravci[0].zpusob, /API heslo/.test(pl.dopravci[0].duvod)], ['nelze', true]);

  /* ---------- 7c. ikonky u objednávek v Balení ---------- */
  console.log('\nikonky stavu (faktura · podáno · štítek · číslo v e-shopu):\n');
  const baleniStav = require(path.join(DIST, 'baleniStav.js'));
  db.prepare("UPDATE shop_orders SET invoice = '2600111' WHERE code = '99001'").run();
  const st = await baleniStav.stavy(['99001', '99004', '99010', '99012', '99099']);
  check('podaná přes API Zásilkovny, číslo zná a výše se zapsalo do Upgates přes API', [st['99001'].podano, st['99001'].podanoJak, st['99001'].cislo, st['99001'].vEshopu, st['99001'].vEshopuJak],
    [true, 'přes API Zásilkovny', 'Z1234567890', true, 'api']);
  check('číslo už v e-shopu (z feedu) = podaná mimo aplikaci a v e-shopu je', [st['99004'].podano, st['99004'].vEshopu, st['99004'].vEshopuJak], [true, true, 'eshop']);
  check('nepodaná: dopravce známý, nic dalšího', [st['99010'].podano, st['99010'].dopravce, st['99010'].bezDopravce, st['99010'].stitek, st['99010'].cislo], [false, 'zasilkovna', '', 'zadny', '']);
  check('osobní odběr se nepodává', [st['99012'].dopravce, st['99012'].bezDopravce], [null, 'nepodava']);
  check('faktura: vystavená, ještě nestažená / bez faktury', [st['99001'].faktura, st['99001'].fakturaCislo, st['99010'].faktura], ['nestazena', '2600111', 'zadna']);
  check('neznámá objednávka nespadne', [st['99099'].podano, st['99099'].bezDopravce], [false, 'nevi']);

  /* ---------- 7. administrace ---------- */
  console.log('\nprůvodce importem objednávek:\n');
  let chromium = null;
  try { ({ chromium } = require('playwright')); } catch { chromium = null; }
  if (!chromium) console.log('  · prohlížeč tu není — přeskakuje se');
  else {
    const browser = await chromium.launch();
    const page = await browser.newPage();
    await page.goto('file://' + path.join(__dirname, 'fixtures/upgates-import.html'));
    await page.waitForTimeout(200);
    const out = await page.evaluate(imp.GUIDE_SCRIPT);
    const zapsano = await page.evaluate(() => [document.querySelector('#frmguideForm-import_type').value,
      document.querySelector('#frmguideForm-data_processing').value, document.querySelector('#frmguideForm-repetition_type').value]);
    check('Upgates CSV (ne vlastní CSV), jen aktualizace, jednorázově', zapsano, ['general-csv', 'update', 'once']);
    ok('a je vidět krok se souborem', out.fileStep === true, JSON.stringify(out));

    await page.goto('file://' + path.join(__dirname, 'fixtures/upgates-import-nastaveni.html'));
    await page.waitForTimeout(200);
    /* Okno nastavení u objednávek: sloupce importu objednávek místo produktových */
    await page.evaluate(() => {
      const form = document.querySelector('#frm-editImportForm');
      for (const col of ['orderNumber', 'trackingNumber', 'orderStatus', 'paidYn']) {
        for (const v of ['notProcess', 'update']) {
          const i = document.createElement('input');
          i.type = 'radio'; i.name = `columns-${col}`; i.value = v; if (v === 'update') i.checked = true;
          form.appendChild(i);
        }
      }
      form.addEventListener('submit', e => { e.preventDefault(); window.__odeslano = true; });
    });
    const nast = await page.evaluate(imp.settingsScript(['tracking'], true));
    const vybrane = await page.evaluate(() => Object.fromEntries(['orderNumber', 'trackingNumber', 'orderStatus', 'paidYn', 'active']
      .map(c => [c, document.querySelector(`input[name="columns-${c}"]:checked`)?.value ?? null])));
    check('„Úprava" jen u sledovacího čísla, zbytek „Nezpracovávat"', vybrane,
      { orderNumber: 'notProcess', trackingNumber: 'update', orderStatus: 'notProcess', paidYn: 'notProcess', active: 'notProcess' });
    check('nové nezakládat, chybějící neoznačovat', nast.general, { insert: true, update: true, missing: true });
    check('na pozadí formulář i odešle', [nast.odeslano, await page.evaluate(() => !!window.__odeslano)], [true, true]);
    await page.reload();
    await page.waitForTimeout(150);
    const bezSloupce = await page.evaluate(imp.settingsScript(['tracking'], true));
    check('když sloupec se sledovacím číslem chybí, neodesílá nic', [bezSloupce.update.length, bezSloupce.odeslano], [0, false]);
    await browser.close();
  }

  console.log(failed ? `\n✗ ${failed} nesedí\n` : '\n✓ sledování zásilek a import do Upgates sedí\n');
  process.exit(failed ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
