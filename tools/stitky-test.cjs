/**
 * Přiřazení štítků z dávky k objednávkám (23. 12.).
 *
 * Administrace PPL a Podání Online vrátí štítky celé dávky v jednom PDF.
 * Který je čí, se pozná z textu — a kde si aplikace jistá není, nepřiřadí
 * nic: špatný štítek na balíku je horší než žádný.
 */
const path = require('path');
const { DIST } = require('./ptrans/harness.cjs');
const { prirad, skore } = require(path.join(DIST, 'stitky.js')).__test;

let failed = 0;
function check(label, got, want) {
  const ok = JSON.stringify(got) === JSON.stringify(want);
  if (!ok) failed++;
  console.log(`  ${ok ? '✓' : '✗'} ${label}`);
  if (!ok) { console.log('      čekáno:', JSON.stringify(want)); console.log('      dostal:', JSON.stringify(got)); }
}

console.log('\nštítky k objednávkám:\n');

const jana = { code: '024100', name: 'Jana Nováková', zip: '110 00', street: 'Dlouhá 12', city: 'Praha', phone: '+420777123456' };
const petr = { code: '024200', name: 'Petr Malý', zip: '602 00', street: 'Kounicova 5', city: 'Brno', phone: '+420605111222' };
const jana2 = { code: '024300', name: 'Jana Nováková', zip: '110 00', street: 'Dlouhá 12', city: 'Praha', phone: '+420777123456' };

check('podle čísla objednávky', prirad([{ text: 'PPL Ref: 024200 ...' }, { text: 'Ref 024100' }], [jana, petr]), ['024200', '024100']);
check('bez diakritiky na štítku', prirad([{ text: 'JANA NOVAKOVA DLOUHA 12 110 00 PRAHA' }], [jana, petr]), ['024100']);
check('VS bez vodicích nul (Balíkovna)', skore('VS 24100', jana) >= 8, true);
check('číslo uvnitř delšího čísla se nepočítá', skore('Zásilka 40240100771', jana), 0);
check('jen PSČ nestačí', prirad([{ text: 'nějaký text 110 00' }], [jana]), [null]);
check('dvě objednávky téhož člověka bez čísla: nehádat', prirad([{ text: 'Jana Novakova 110 00 Praha' }], [jana, jana2]), [null]);
check('s číslem objednávky už jde', prirad([{ text: 'Jana Novakova 110 00 Ref 024300' }], [jana, jana2]), ['024300']);
check('víc balíků jedné zásilky: oba štítky jí', prirad([{ text: 'Petr Maly 602 00 1/2' }, { text: 'Petr Maly 602 00 2/2' }], [jana, petr]), ['024200', '024200']);
check('cizí štítek zůstane bez páru', prirad([{ text: 'Karel Novy 500 03' }, { text: 'Ref 024100' }], [jana, petr]), [null, '024100']);
check('štítek bez textu (obrázek) bez páru', prirad([{ text: '' }], [jana]), [null]);

/* ---------- zásobník, podané zásilky, štítky ze sledovacího čísla (23. 12.) ---------- */
(async () => {
  console.log('\nzásobník a podané zásilky:\n');
  const { db } = require('./ptrans/harness.cjs');
  const st = require(path.join(DIST, 'stitky.js'));
  const tisk = require(path.join(DIST, 'tisk.js'));
  const { PDFDocument } = require('pdf-lib');
  const pdf = async () => { const d = await PDFDocument.create(); d.addPage([298, 420]); return Buffer.from(await d.save()); };
  db.exec(`CREATE TABLE IF NOT EXISTS shop_orders (code TEXT, market TEXT DEFAULT 'cz', name TEXT DEFAULT '', email TEXT DEFAULT '', phone TEXT DEFAULT '',
    currency TEXT DEFAULT 'CZK', total REAL DEFAULT 0, shipment TEXT DEFAULT '', payment TEXT DEFAULT '', note TEXT DEFAULT '', tracking TEXT DEFAULT '',
    pickup_id TEXT DEFAULT '', pickup_name TEXT DEFAULT '', weight REAL DEFAULT 0, invoice TEXT DEFAULT '', items_json TEXT DEFAULT '[]',
    billing_json TEXT, postal_json TEXT, created_at TEXT DEFAULT '')`);
  const ins = db.prepare('INSERT INTO shop_orders (code, name, shipment, tracking, pickup_id) VALUES (?,?,?,?,?)');
  ins.run('030001', 'Jana Nováková', 'PPL', '', '');
  ins.run('030002', 'Petr Malý', 'Zásilkovna Z-Box', 'Z 123 4567 890', '16194');
  ins.run('030003', 'Eva Krátká', 'Balíkovna', '', '');
  ins.run('030004', 'Ota Dlouhý', 'Balíkovna', 'DR1234567890U', '');

  st.ulozStitek('030001', 'ppl', await pdf(), { zdroj: 'portál' });
  st.ulozStitek('030003', 'balikovna', await pdf(), { zdroj: 'portál' });
  check('do zásobníku jen to, co má štítek', st.pridejDoZasobniku(['030001', '030003', '030009']), ['030001', '030003']);
  check('zásobník i se jménem', st.zasobnik().map(z => [z.code, z.jmeno]), [['030001', 'Jana Nováková'], ['030003', 'Eva Krátká']]);

  /* Nastavení „do zásobníku": štítek, který přijde sám, se netiskne */
  tisk.ulozNastaveni({ poStazeni: 'zasobnik' });
  st.ulozStitek('030002', 'zasilkovna', await pdf(), { zdroj: 'api' });
  const odlozeno = await tisk.vytiskni(await pdf(), 'Zásilkovna 1×', ['030002'], { dopravce: 'zasilkovna' });
  check('štítek po podání jde do zásobníku', [odlozeno.rezim, st.zasobnikPocet()], ['zasobnik', 3]);
  const historiePred = tisk.posledni().length;
  const hned = await tisk.vytiskni(await pdf(), 'Štítek 030002', ['030002'], { dopravce: 'zasilkovna', ihned: true });
  check('ruční tisk jde hned i se zásobníkem', hned.rezim !== 'zasobnik', true);

  /* Celý zásobník najednou: PPL a Balíkovna na stejný arch = jedna skupina */
  const n = tisk.nastaveni();
  tisk.ulozNastaveni({ dopravci: { ...n.dopravci, ppl: { ...n.dopravci.ppl, kam: 'pdf' }, balikovna: { ...n.dopravci.balikovna, kam: 'pdf' }, zasilkovna: { ...n.dopravci.zasilkovna, kam: 'pdf' } } });
  const z = await st.tiskniZasobnik();
  check('zásobník: všechny štítky jedním tiskem (stejný cíl)', [z.hotove.length, z.vysledky.length], [3, 1]);
  check('a zásobník je prázdný', st.zasobnikPocet(), 0);
  check('v historii: ruční tisk + zásobník = 2 tisky', tisk.posledni().length - historiePred, 2);
  tisk.ulozNastaveni({ poStazeni: 'tisk' });

  /* Podaná, nebo ne */
  check('bez záznamu a sledovacího čísla: nepodaná', await st.jePodana('030003', 'balikovna'), false);
  check('sledovací číslo z e-shopu = podaná jinak', await st.jePodana('030004', 'balikovna'), true);
  st.zaznamenejPodani(['030003'], 'balikovna', 'portál');
  check('podání přes aplikaci se pamatuje', await st.jePodana('030003', 'balikovna'), true);

  /* Zásilkovna založená mimo aplikaci: číslo zásilky ze sledovacího čísla */
  const packeta = require(path.join(DIST, 'packeta.js'));
  check('Z 123 4567 890 → zásilka 1234567890', packeta.packetsFor(['030002'], true).map(p => [p.packetId, p.carrierId]), [['1234567890', '?']]);
  check('bez sledovacího čísla nic', packeta.packetsFor(['030001'], true), []);

  console.log(failed === 0 ? '\n✓ přiřazení štítků a zásobník sedí\n' : `\n${failed} nesedí\n`);
  process.exit(failed === 0 ? 0 : 1);
})().catch(e => { console.error(e); process.exit(1); });
