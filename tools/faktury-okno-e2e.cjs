/**
 * Faktury „jako kliknutí" v opravdovém Electronu (27. 12.).
 *
 *   npx tsc -p tsconfig.main.json --outDir dist/ptdist
 *   xvfb-run -a node_modules/.bin/electron --no-sandbox tools/faktury-okno-e2e.cjs
 *
 * Falešná administrace se chová jako Upgates u Patrika: na obyčejný dotaz
 * (`Sec-Fetch-Mode: no-cors`) vrátí jen `<div class="window-popup"></div>`,
 * PDF dá jen navigaci (`navigate` / `document`) s Refererem z administrace.
 * Stažení musí projít, další faktury už jít rovnou oknem a objednávka
 * zapsaná pod dvěma trhy musí být v PDF jednou.
 */
const path = require('path');
const fs = require('fs');
const http = require('http');
const os = require('os');
const { app, dialog } = require('electron');
const { DatabaseSync } = require('node:sqlite');

const DIST = path.join(__dirname, '../dist/ptdist/main');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'faktury-okno-'));
app.setPath('userData', path.join(tmp, 'data'));
app.setPath('downloads', path.join(tmp, 'stazene'));
fs.mkdirSync(path.join(tmp, 'stazene'), { recursive: true });

const nastaveni = new Map();
const db = new DatabaseSync(':memory:');
db.exec(`CREATE TABLE shop_orders (code TEXT NOT NULL, market TEXT NOT NULL DEFAULT 'cz', invoice TEXT NOT NULL DEFAULT '',
  created_at TEXT NOT NULL DEFAULT '', name TEXT NOT NULL DEFAULT '', PRIMARY KEY (code, market))`);
for (const [code, market] of [['024330', 'cz'], ['024331', 'cz'], ['024332', 'cz'], ['024332', 'sk']]) {
  db.prepare('INSERT INTO shop_orders (code, market, invoice, created_at, name) VALUES (?,?,?,?,?)').run(code, market, code, '2026-12-25', 'Zákazník');
}
const stub = (file, exports) => { const p = require.resolve(path.join(DIST, file)); require.cache[p] = { id: p, filename: p, loaded: true, exports }; };
stub('db.js', { getSetting: (k, d) => (nastaveni.has(k) ? nastaveni.get(k) : d), setSetting: (k, v) => nastaveni.set(k, v), getDb: () => db });
stub('secure.js', { encrypt: v => v, decrypt: v => v });

let failed = 0;
const check = (label, got, want) => {
  const ok = JSON.stringify(got) === JSON.stringify(want);
  if (!ok) failed++;
  console.log(`  ${ok ? '✓' : '✗'} ${label}${ok ? '' : `  čekáno ${JSON.stringify(want)}, dostal ${JSON.stringify(got)}`}`);
};

app.whenReady().then(async () => {
  const { PDFDocument, StandardFonts } = require('pdf-lib');
  const pdfFaktury = async cislo => {
    const d = await PDFDocument.create();
    const f = await d.embedFont(StandardFonts.Helvetica);
    d.addPage([595, 842]).drawText(`Faktura ${cislo}`, { x: 50, y: 780, size: 20, font: f });
    return Buffer.from(await d.save());
  };
  const dotazy = [];
  const server = http.createServer(async (req, res) => {
    const mode = req.headers['sec-fetch-mode'];
    dotazy.push(`${req.url} ${mode} ${req.headers['sec-fetch-dest']}`);
    if (req.url.startsWith('/manager/')) { res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' }); return res.end('<html><body>Administrace</body></html>'); }
    const m = /\/orders\/edit-order\/preview\/\d+\/\?template_id=invoice&invoice_number=(\d+)/.exec(req.url);
    if (!m) { res.writeHead(404); return res.end('nic'); }
    if (mode !== 'navigate' || !String(req.headers.referer || '').includes('/manager/')) {
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      return res.end('<div class="window-popup"></div>');
    }
    res.writeHead(200, { 'Content-Type': 'application/pdf' });
    res.end(await pdfFaktury(m[1]));
  });
  await new Promise(r => server.listen(4393, r));
  const base = 'http://127.0.0.1:4393';
  nastaveni.set('invoiceAdminHome', `${base}/manager/`);
  nastaveni.set('adminOrderRef', '24330:1185');

  const invoices = require(path.join(DIST, 'invoices.js'));
  invoices.saveInvoiceSetup({ template: `${base}/orders/edit-order/preview/{id}/?template_id=invoice&invoice_number={invoice}`, mode: 'template', parallel: 2, openAfter: false, vystup: 'pdf' });
  const cil = path.join(tmp, 'faktury.pdf');
  dialog.showSaveDialog = async () => ({ canceled: false, filePath: cil });

  console.log('\nfaktury jako kliknutí v okně administrace:\n');
  const r = await invoices.downloadInvoices(['024330', '024331', '024332']);
  check('všechny tři faktury stažené, nic nespadlo', [r.ok, r.failed.map(f => f.reason)], [3, []]);
  const pdf = fs.existsSync(cil) ? await PDFDocument.load(fs.readFileSync(cil)) : null;
  check('v PDF tři strany (024332 pod dvěma trhy jen jednou)', pdf && pdf.getPageCount(), 3);
  check('obyčejný dotaz dostal skořápku jen jednou, pak už jen okno', dotazy.filter(d => / no-cors /.test(d)).length, 1);
  check('okno šlo na faktury jako navigace dokumentu', dotazy.filter(d => /preview.* navigate document$/.test(d)).length, 3);
  check('a zapamatovalo se to', nastaveni.get('invoiceGrab'), 'okno');

  console.log(failed ? `\n✗ ${failed} nesedí\n` : '\n✓ faktury oknem sedí\n');
  server.close();
  app.exit(failed ? 1 : 0);
});
