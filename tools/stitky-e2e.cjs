/**
 * Štítky v opravdovém Electronu (23. 12.): rozdělení archu od dopravce,
 * přiřazení k objednávkám podle textu, ořez bez ztráty kvality a skládání
 * na arch A4 od načatého políčka.
 *
 *   npm run build:renderer && npx tsc -p tsconfig.main.json --outDir dist/ptdist
 *   xvfb-run -a node_modules/.bin/electron --no-sandbox tools/stitky-e2e.cjs
 *
 * PDF „od dopravce" se tu vyrobí: arch A4 se třemi štítky ve čtvrtinách
 * (čtvrtá prázdná, napříč řezací čáry) a arch se dvěma štítky A5.
 */
const path = require('path');
const fs = require('fs');
const os = require('os');
const { app } = require('electron');
const { DatabaseSync } = require('node:sqlite');

const DIST = path.join(__dirname, '../dist/ptdist/main');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'stitky-e2e-'));
app.setPath('userData', path.join(tmp, 'data'));
app.setPath('downloads', path.join(tmp, 'stazene'));
fs.mkdirSync(path.join(tmp, 'stazene'), { recursive: true });

const db = new DatabaseSync(':memory:');
db.exec(`CREATE TABLE settings (key TEXT PRIMARY KEY, value TEXT);
  CREATE TABLE shop_orders (code TEXT, market TEXT DEFAULT 'cz', name TEXT DEFAULT '', email TEXT DEFAULT '', phone TEXT DEFAULT '',
    currency TEXT DEFAULT 'CZK', total REAL DEFAULT 0, shipment TEXT DEFAULT '', payment TEXT DEFAULT '', note TEXT DEFAULT '',
    pickup_id TEXT DEFAULT '', pickup_name TEXT DEFAULT '', weight REAL DEFAULT 0, invoice TEXT DEFAULT '',
    items_json TEXT DEFAULT '[]', billing_json TEXT, postal_json TEXT)`);
const stub = (file, exports) => { const p = require.resolve(path.join(DIST, file)); require.cache[p] = { id: p, filename: p, loaded: true, exports }; };
stub('db.js', {
  getSetting: (k, d) => { const r = db.prepare('SELECT value FROM settings WHERE key = ?').get(k); return r ? r.value : d; },
  setSetting: (k, v) => db.prepare('INSERT INTO settings(key, value) VALUES(?,?) ON CONFLICT(key) DO UPDATE SET value = excluded.value').run(k, String(v)),
  getDb: () => db
});
stub('secure.js', { encrypt: v => v, decrypt: v => v });

const objednavka = (code, name, street, zip, city, phone) => db.prepare(
  'INSERT INTO shop_orders (code, name, phone, shipment, postal_json) VALUES (?,?,?,?,?)'
).run(code, name, phone, 'PPL', JSON.stringify({ name, street, city, zip, country: 'CZ' }));
objednavka('024100', 'Jana Nováková', 'Dlouhá 12', '110 00', 'Praha', '+420777123456');
objednavka('024200', 'Petr Malý', 'Kounicova 5', '602 00', 'Brno', '+420605111222');
objednavka('024300', 'Eva Krátká', 'Nádražní 9', '702 00', 'Ostrava', '+420603999888');

let selhalo = 0;
const say = (label, ok, note = '') => { if (!ok) selhalo++; console.log(`${label.padEnd(52)} ${ok ? '✓' : '✗'}${note ? ` (${note})` : ''}`); };
const mm = x => (x / 25.4) * 72;

async function archy() {
  const { PDFDocument, StandardFonts, rgb } = require('pdf-lib');
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica);
  /* Arch se čtvrtinami: štítky v 1, 2 a 4 (3 je načatá = prázdná), řezací čáry napříč */
  const a = doc.addPage([mm(210), mm(297)]);
  a.drawLine({ start: { x: mm(105), y: 0 }, end: { x: mm(105), y: mm(297) }, thickness: 0.5, dashArray: [3, 3] });
  a.drawLine({ start: { x: 0, y: mm(148.5) }, end: { x: mm(210), y: mm(148.5) }, thickness: 0.5, dashArray: [3, 3] });
  const stitek = (page, x, y, w, h, radky) => {
    page.drawRectangle({ x: mm(x), y: mm(y), width: mm(w), height: mm(h), borderWidth: 1.2, borderColor: rgb(0, 0, 0) });
    radky.forEach((t, i) => page.drawText(t, { x: mm(x + 6), y: mm(y + h - 14 - i * 9), size: 13, font }));
    /* „čárový kód" */
    for (let i = 0; i < 40; i++) if (i % 3) page.drawRectangle({ x: mm(x + 8 + i * 1.6), y: mm(y + 10), width: mm(0.8), height: mm(22), color: rgb(0, 0, 0) });
  };
  stitek(a, 6, 154, 93, 137, ['PPL Parcel CZ Private', 'Jana Novakova', 'Dlouha 12', '110 00 Praha', 'Ref: 024100']);
  stitek(a, 111, 154, 93, 137, ['PPL Parcel CZ Smart', 'Petr Maly', 'Kounicova 5', '602 00 Brno', 'Ref: 024200']);
  stitek(a, 111, 6, 93, 137, ['PPL Parcel CZ Private', 'Eva Kratka', 'Nadrazni 9', '702 00 Ostrava', 'Tel. 603999888']);
  /* Arch se dvěma A5 na šířku: rámeček přes celou šířku, uprostřed svisle volno */
  const b = doc.addPage([mm(210), mm(297)]);
  for (const y of [154, 6]) {
    b.drawRectangle({ x: mm(8), y: mm(y), width: mm(194), height: mm(137), borderWidth: 1.2, borderColor: rgb(0, 0, 0) });
    b.drawText('Adresat: Jana Novakova', { x: mm(16), y: mm(y + 110), size: 13, font });
    for (let i = 0; i < 30; i++) if (i % 3) b.drawRectangle({ x: mm(140 + i * 1.6), y: mm(y + 20), width: mm(0.8), height: mm(30), color: rgb(0, 0, 0) });
  }
  const bytes = Buffer.from(await doc.save());
  /* Rozdělit na dvě PDF: čtvrtiny a poloviny */
  const ctvrtiny = await PDFDocument.create();
  ctvrtiny.addPage((await ctvrtiny.copyPages(await PDFDocument.load(bytes), [0]))[0]);
  const poloviny = await PDFDocument.create();
  poloviny.addPage((await poloviny.copyPages(await PDFDocument.load(bytes), [1]))[0]);
  return { ctvrtiny: Buffer.from(await ctvrtiny.save()), poloviny: Buffer.from(await poloviny.save()) };
}

app.whenReady().then(async () => {
  try {
    const tisk = require(path.join(DIST, 'tisk.js'));
    const stitky = require(path.join(DIST, 'stitky.js'));
    const { ctvrtiny, poloviny } = await archy();

    /* --- rozdělení archu --- */
    const kusy = await tisk.rozdelPdf(ctvrtiny, 'auto');
    say('arch se čtvrtinami: 3 štítky (prázdná čtvrtina ne)', kusy.length === 3, String(kusy.length));
    say('každý štítek má svůj text', kusy.every(k => /PPL Parcel/.test(k.text)) && kusy.some(k => /Petr Maly/.test(k.text)));
    say('řezací čára se do štítku nepočítá', kusy.every(k => k.box[2] - k.box[0] < mm(105) && k.box[3] - k.box[1] < mm(148.5)),
      kusy.map(k => Math.round(k.box[2] - k.box[0])).join(','));
    const pul = await tisk.rozdelPdf(poloviny, 'auto');
    say('arch se dvěma A5: 2 štítky přes celou šířku', pul.length === 2 && pul.every(k => k.box[2] - k.box[0] > mm(180)), String(pul.length));

    /* --- přiřazení k objednávkám a uložení --- */
    const r = await stitky.rozdelAUloz(ctvrtiny, ['024100', '024200', '024300'], 'ppl');
    say('všechny tři štítky přiřazené', r.prirazeno.sort().join(',') === '024100,024200,024300' && r.bezPary === 0, JSON.stringify(r));
    const maly = stitky.stitekPro('024200');
    say('štítek je uložený u objednávky', !!maly && fs.existsSync(maly.soubor));
    const jeho = await tisk.rozdelPdf(fs.readFileSync(maly.soubor), '1');
    say('a je to opravdu ten jeho (ořez z PDF)', jeho.length === 1 && /Petr Maly/.test(jeho[0].text) && !/Novakova/.test(jeho[0].text), jeho[0] && jeho[0].text.slice(0, 60));
    const kratka = await tisk.rozdelPdf(fs.readFileSync(stitky.stitekPro('024300').soubor), '1');
    say('i bez čísla objednávky (jméno, PSČ, telefon)', /Eva Kratka/.test(kratka[0].text));

    /* --- skládání na arch A4 od načatého políčka --- */
    const n = tisk.nastaveni();
    const sl = await tisk.slozNaArch(ctvrtiny, n, '4xA6', 3, 'auto');
    say('3 štítky od políčka 3: 2 listy, příště od 2', sl.stitku === 3 && sl.listu === 2 && sl.dalsi === 2, JSON.stringify({ s: sl.stitku, l: sl.listu, d: sl.dalsi }));
    const naArchu = await tisk.rozdelPdf(sl.pdf, '4');
    const prvni = naArchu.filter(k => k.strana === 0); const druhy = naArchu.filter(k => k.strana === 1);
    say('na prvním listu jen spodní dvě políčka', prvni.length === 2 && prvni.every(k => k.box[3] <= mm(148.5) + 1), prvni.map(k => k.box.map(Math.round).join('/')).join(' '));
    say('na druhém listu levé horní políčko', druhy.length === 1 && druhy[0].box[0] < mm(105) && druhy[0].box[1] >= mm(148.5) - 1);
    const okraj = Math.min(...naArchu.map(k => Math.min(k.box[0], k.box[1], mm(210) - k.box[2], mm(297) - k.box[3])));
    say('štítek nezasahuje do okraje listu (tiskárna tam netiskne)', okraj >= mm(3.5), `${(okraj / 72 * 25.4).toFixed(1)} mm`);

    /* A6 na výšku do poloviny A5 na šířku: otočí se a zvětší */
    const a5 = await tisk.slozNaArch(fs.readFileSync(maly.soubor), n, '2xA5', 2, '1');
    const a5k = await tisk.rozdelPdf(a5.pdf, '2');
    say('A6 do políčka A5: dole, otočený na šířku', a5k.length === 1 && a5k[0].box[3] <= mm(148.5) + 1 && (a5k[0].box[2] - a5k[0].box[0]) > (a5k[0].box[3] - a5k[0].box[1]));

    /* --- tisk na arch bez tiskárny: PDF do Stažených, paměť archu se posune --- */
    tisk.ulozNastaveni({ dopravci: { ...n.dopravci, ppl: { ...n.dopravci.ppl, kam: 'a4', arch: '4xA6' } }, archStart: { '4xA6': 2 } });
    const out = await tisk.vytiskni(fs.readFileSync(maly.soubor), 'Štítek 024200', ['024200'], { dopravce: 'ppl', rozlozeni: '1' });
    say('bez tiskárny A4: arch ve Stažených', out.vytisknuto === 0 && fs.existsSync(out.soubor) && out.soubor.includes('stazene'), path.basename(out.soubor));
    say('od políčka 2, příště od 3', out.pozice && out.pozice.od === 2 && tisk.nastaveni().archStart['4xA6'] === 3, JSON.stringify(out.pozice));
    const znovu = await stitky.tiskniObjednavku('024200');
    say('tisk u objednávky bere uložený štítek', znovu.potreba === '' && znovu.vysledek && znovu.vysledek.pozice.od === 3, znovu.zprava);

    /* --- zkušební arch --- */
    const zk = await tisk.zkusebniArchPdf('8xA7', n);
    say('zkušební arch: jeden list A4', zk.subarray(0, 4).toString() === '%PDF');
  } catch (e) {
    selhalo++;
    console.error(e);
  }
  console.log(selhalo ? `\n${selhalo} nesedí` : '\n✓ štítky sedí');
  app.exit(selhalo ? 1 : 0);
});
