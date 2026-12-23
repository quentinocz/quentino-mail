/**
 * Zkouška naučeného postupu v opravdovém Electronu (skryté okno, stahování).
 *
 *   npx tsc -p tsconfig.main.json --outDir dist/ptdist && npm run build:renderer
 *   xvfb-run -a node_modules/.bin/electron --no-sandbox tools/postup-e2e.cjs
 *
 * Falešná administrace PPL na localhostu: stránka importu (uložená úloha,
 * políčko na soubor, tlačítko „Vlož" s jiným id při každém načtení),
 * seznam zásilek (řádky se zaškrtávátky, jako u PPL) a tisk etiket.
 * Aplikace se postup naučí (kliky se tu dělají skriptem místo člověka)
 * a pak ho přehraje ve skrytém okně — se změněnou stránkou a s jinými
 * zásilkami v seznamu.
 *
 * Patrik (23. 12.): „u ppl musím ručně zaškrtnout kterou zásilku nebo
 * zásilky chci vytisknout… poté se volí zda tisknout jen samotnou
 * etiketu do pdf nebo 4 na A4". Při přehrání se proto musí zaškrtnout
 * řádky právě podávaných objednávek (ne ty z učení) a štítky, které
 * přijdou po jednom, se musí sejít v jedné dávce.
 */
const path = require('path');
const fs = require('fs');
const http = require('http');
const os = require('os');
const { app } = require('electron');
const { DatabaseSync } = require('node:sqlite');

const DIST = path.join(__dirname, '../dist/ptdist/main');
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'postup-e2e-'));
app.setPath('userData', path.join(tmp, 'data'));
app.setPath('downloads', path.join(tmp, 'stazene'));
fs.mkdirSync(path.join(tmp, 'stazene'), { recursive: true });

const nastaveni = new Map();
const db = new DatabaseSync(':memory:');
db.exec(`CREATE TABLE shop_orders (code TEXT, market TEXT DEFAULT 'cz', name TEXT DEFAULT '', email TEXT DEFAULT '', phone TEXT DEFAULT '',
  currency TEXT DEFAULT 'CZK', total REAL DEFAULT 0, shipment TEXT DEFAULT '', payment TEXT DEFAULT '', note TEXT DEFAULT '',
  pickup_id TEXT DEFAULT '', pickup_name TEXT DEFAULT '', weight REAL DEFAULT 0, invoice TEXT DEFAULT '',
  items_json TEXT DEFAULT '[]', billing_json TEXT, postal_json TEXT, created_at TEXT DEFAULT '')`);
const objednavka = (code, name, street, zip, city) => db.prepare('INSERT INTO shop_orders (code, name, shipment, postal_json) VALUES (?,?,?,?)')
  .run(code, name, 'PPL', JSON.stringify({ name, street, city, zip, country: 'CZ' }));
objednavka('2612001', 'Jana Nováková', 'Dlouhá 12', '110 00', 'Praha');
objednavka('2612002', 'Petr Malý', 'Kounicova 5', '602 00', 'Brno');
objednavka('2612003', 'Eva Krátká', 'Nádražní 9', '702 00', 'Ostrava');

const stub = (file, exports) => { const p = require.resolve(path.join(DIST, file)); require.cache[p] = { id: p, filename: p, loaded: true, exports }; };
stub('db.js', {
  getSetting: (k, d) => (nastaveni.has(k) ? nastaveni.get(k) : d),
  setSetting: (k, v) => nastaveni.set(k, v),
  getDb: () => db
});
stub('secure.js', { encrypt: v => v, decrypt: v => v });

/* Štítek jedné zásilky jako opravdové PDF s textem (A6) */
const stitky = {};
async function vyrobStitky() {
  const { PDFDocument, StandardFonts, rgb } = require('pdf-lib');
  for (const [code, jmeno, mesto] of [['2612001', 'Jana Novakova', '110 00 Praha'], ['2612002', 'Petr Maly', '602 00 Brno'], ['2612003', 'Eva Kratka', '702 00 Ostrava']]) {
    const doc = await PDFDocument.create();
    const font = await doc.embedFont(StandardFonts.Helvetica);
    const p = doc.addPage([298, 420]);
    p.drawRectangle({ x: 10, y: 10, width: 278, height: 400, borderWidth: 1, borderColor: rgb(0, 0, 0) });
    [jmeno, mesto, `Ref: ${code}`].forEach((t, i) => p.drawText(t, { x: 24, y: 370 - i * 22, size: 14, font }));
    for (let i = 0; i < 40; i++) if (i % 3) p.drawRectangle({ x: 30 + i * 4, y: 40, width: 2, height: 60, color: rgb(0, 0, 0) });
    stitky[code] = Buffer.from(await doc.save());
  }
}

let varianta = 0; /* druhé kolo: jiná id, pořadí a zásilky — postup to má vydržet */
let podano = 0;
let tisknuto = [];
/* Seznam zásilek: při učení stará zásilka + Jana; při přehrání Petr, stará, Eva, Jana */
const radkyUceni = [['old', 'Karel Starý', '500 03 Hradec', '2611900'], ['2612001', 'Jana Nováková', '110 00 Praha', '2612001']];
const radkyPodani = [['2612002', 'Petr Malý', '602 00 Brno', '2612002'], ['old', 'Karel Starý', '500 03 Hradec', '2611900'],
  ['2612003', 'Eva Krátká', '702 00 Ostrava', '2612003'], ['2612001', 'Jana Nováková', '110 00 Praha', '2612001']];
const server = http.createServer((q, r) => {
  const u = new URL(q.url, 'http://x');
  if (u.pathname === '/import.aspx') {
    const id = `ctl00_btn_${Math.floor(Math.random() * 1e6)}`;
    r.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    return r.end(`<!doctype html><html><body>
      ${varianta ? '<div class="news">Novinka: nový ceník</div><div class="error-info">Informace: v sobotu odstávka</div>' : ''}
      <form id="f" method="post" action="/vloz" enctype="multipart/form-data">
        <select id="ctl00_contentPH_ctl00_vybnastaveni" name="uloha"><option>Výchozí</option><option>Upgates</option></select>
        <input type="file" id="ctl00_contentPH_ctl00_fupload" name="soubor">
        ${varianta ? '<button type="button">Nápověda</button>' : ''}
        <input type="submit" id="${id}" value="Vlož">
      </form></body></html>`);
  }
  if (u.pathname === '/vloz') {
    q.on('data', () => {});
    q.on('end', () => { podano++; r.writeHead(302, { Location: '/zasilky' }); r.end(); });
    return;
  }
  if (u.pathname === '/zasilky') {
    r.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    /*
     * Seznam zásilek jako u PPL: řádek = zásilka, vlevo zaškrtávátko.
     * „Vybrat vše (N)" je obyčejný <div> s kurzorem ruky a počet se mění.
     * Ve druhém kole: hláška s „error" ve třídě visí na stránce pořád,
     * výběr otevírá systémový výběr souboru (skryté políčko), „Tisk" bez
     * souboru nejde a pošle štítky po jednom — jeden v nové kartě,
     * druhý formulářem (POST) do nové karty.
     */
    const radky = varianta ? radkyPodani : radkyUceni;
    return r.end(`<!doctype html><html><body><h1>Zásilky</h1>
      ${varianta ? '<div class="error-info">Informace: v sobotu odstávka</div><input type="file" id="skryty" style="display:none">' : ''}
      <div class="vyber" style="cursor:pointer" onclick="this.dataset.on='1';${varianta ? "document.getElementById('skryty').click();" : ''}"><span>Vybrat vše (${varianta ? 5 : 2})</span></div>
      <table id="seznam"><tr><th></th><th>Příjemce</th><th>Adresa</th><th>Reference</th></tr>
      ${radky.map(([id, jmeno, mesto, ref]) => `<tr data-id="${id}"><td><input type="checkbox" class="cb"></td><td>${jmeno}</td><td>${mesto}</td><td>${ref}</td></tr>`).join('')}
      </table>
      <select id="format"><option>Jen etiketa (PDF)</option><option>4 na A4</option></select>
      <form id="tiskform" method="post" action="/tisk" target="_blank"><input type="hidden" name="ids" id="ids"></form>
      <a href="#" class="tisk" onclick="
        var vybrane = [].slice.call(document.querySelectorAll('tr[data-id]')).filter(function (r) { return r.querySelector('.cb').checked; }).map(function (r) { return r.dataset.id; });
        ${varianta ? "if (!document.getElementById('skryty').files.length) { document.body.insertAdjacentHTML('beforeend', '<div class=error>Nejdřív nahraj soubor</div>'); return false; }" : ''}
        if (!vybrane.length) { document.body.insertAdjacentHTML('beforeend', '<div class=error>Vyber zásilky</div>'); return false; }
        ${varianta
          ? "window.open('/etiketa-' + vybrane[0] + '.pdf'); document.getElementById('ids').value = vybrane.slice(1).join(','); if (vybrane.length > 1) document.getElementById('tiskform').submit();"
          : "location.href = '/etikety.pdf?ids=' + vybrane.join(',');"}
        return false;">Tisk etiket</a></body></html>`);
  }
  if (/^\/etiketa-[\w]+\.pdf$/.test(u.pathname)) {
    const id = u.pathname.slice(9, -4);
    tisknuto.push(id);
    r.writeHead(200, { 'Content-Type': 'application/pdf', 'Content-Disposition': 'inline' });
    return r.end(stitky[id] ?? stitky['2612001']);
  }
  if (u.pathname === '/tisk' && q.method === 'POST') {
    let telo = '';
    q.on('data', d => { telo += d; });
    q.on('end', () => {
      const ids = new URLSearchParams(telo).get('ids').split(',').filter(Boolean);
      tisknuto.push(...ids);
      /* PDF zobrazené ve stránce, odpověď na POST — znovu stáhnout nejde */
      r.writeHead(200, { 'Content-Type': 'application/pdf' });
      r.end(stitky[ids[0]]);
    });
    return;
  }
  if (u.pathname === '/etikety.pdf') {
    const ids = (u.searchParams.get('ids') || '').split(',');
    tisknuto.push(...ids);
    r.writeHead(200, { 'Content-Type': 'application/pdf', 'Content-Disposition': 'attachment; filename="etikety.pdf"' });
    return r.end(stitky[ids[0]] ?? stitky['2612001']);
  }
  r.writeHead(404); r.end();
});

const pauza = ms => new Promise(r => setTimeout(r, ms));
let selhalo = 0;
const say = (label, ok, note = '') => { if (!ok) selhalo++; console.log(`${label.padEnd(50)} ${ok ? '✓' : '✗'}${note ? ` (${note})` : ''}`); };

app.whenReady().then(async () => {
  await vyrobStitky();
  await new Promise(r => server.listen(4340, r));
  nastaveni.set('pplSetup', JSON.stringify({ importUrl: 'http://localhost:4340/import.aspx', labelsUrl: 'http://localhost:4340/zasilky', mapping: 'Upgates' }));
  const csv = path.join(os.tmpdir(), 'ppl-zkouska.csv');
  fs.writeFileSync(csv, 'a;b;c\n');
  const postup = require(path.join(DIST, 'postup.js'));
  const st = require(path.join(DIST, 'stitky.js'));
  const { BrowserWindow } = require('electron');

  /* --- učení: „člověk" kliká skriptem --- */
  const uceni = postup.naucit('ppl', csv, ['2612001']);
  let win = null;
  for (let i = 0; i < 50 && !win; i++) { await pauza(200); win = BrowserWindow.getAllWindows().find(w => /Učení/.test(w.getTitle())); }
  say('okno učení se otevřelo', !!win);
  const cekej = async (sel, ms = 15000) => {
    const do_ = Date.now() + ms;
    while (Date.now() < do_) {
      if (await win.webContents.executeJavaScript(`!!document.querySelector(${JSON.stringify(sel)})`).catch(() => false)) return true;
      await pauza(250);
    }
    return false;
  };
  const js = kod => win.webContents.executeJavaScript(kod, true);
  await cekej('#ctl00_contentPH_ctl00_fupload');
  let ma = false;
  for (let i = 0; i < 40 && !ma; i++) { await pauza(300); ma = await js("document.getElementById('ctl00_contentPH_ctl00_fupload').files.length > 0").catch(() => false); }
  say('soubor vložila aplikace', ma);
  say('uložená úloha vybraná', await js("document.getElementById('ctl00_contentPH_ctl00_vybnastaveni').value") === 'Upgates');
  await pauza(400);
  await js("document.querySelector('input[type=submit]').click()");
  await cekej('a.tisk');
  await pauza(500);
  await js("document.querySelector('.vyber span').click()");
  /* Zaškrtnout zásilku Jany (řádek objednávky 2612001), zvolit formát, tisk */
  await js("document.querySelector('tr[data-id=\"2612001\"] .cb').click()");
  await pauza(300);
  const pocet = await js("(document.getElementById('__qPocet') || {}).textContent || ''");
  say('proužek pozná výběr zásilky', /zásilky 1 ✓/.test(pocet), pocet);
  await js("var s = document.getElementById('format'); s.selectedIndex = 1; s.dispatchEvent(new Event('change', { bubbles: true }))");
  await js("document.querySelector('a.tisk').click()");
  await pauza(2500);
  say('proužek „Učím se" na stránce', await js("!!document.getElementById('__qProuzek')"));
  say('proužek ví o štítcích', /štítky ✓/.test(await js("(document.getElementById('__qPocet') || {}).textContent || ''")));
  await js("console.log('__QPOSTUP_HOTOVO__')");
  const nauceno = await uceni;
  say('učení uložilo postup', nauceno.hotovo, nauceno.poznamka);
  const stav = postup.stav('ppl');
  console.log('   kroky:', stav.kroky.join(' → '));
  say('postup: soubor, Vlož, vybrat vše, zásilky, formát, tisk, štítky', stav.kroky.length === 7 && stav.stitky, String(stav.kroky.length));
  say('zaškrtnutí řádku = „výběr zásilek", ne klik na řádek', stav.kroky.some(k => /Výběr zásilek/.test(k)));
  say('klik na <div> s kurzorem ruky se zapsal', stav.kroky.some(k => /Vybrat vše/.test(k)));
  say('podáno při učení', podano === 1);
  await pauza(1500);
  say('štítek z učení je uložený u objednávky', !!st.stitekPro('2612001'));

  /* --- přehrání na pozadí: změněná stránka, jiné zásilky --- */
  varianta = 1;
  tisknuto = [];
  postup.zapnout('ppl', true);
  const j = JSON.parse(nastaveni.get('postup:ppl')); j.uspechu = 5; nastaveni.set('postup:ppl', JSON.stringify(j)); /* skryté */
  const historiePred = JSON.parse(nastaveni.get('tiskHistorie') || '[]').length;
  const vysledek = await postup.podat('ppl', csv, ['2612002', '2612003']);
  say('podání na pozadí prošlo', vysledek.hotovo, vysledek.poznamka);
  say('podáno podruhé', podano === 2, String(podano));
  say('zaškrtly se zásilky podávaných objednávek (ne ta z učení)', tisknuto.sort().join(',') === '2612002,2612003', tisknuto.join(','));
  const historie = JSON.parse(nastaveni.get('tiskHistorie') || '[]');
  say('dva štítky po jednom (karta + formulář) = jedna dávka', historie.length - historiePred === 1, `${historie.length - historiePred} tisků`);
  say('štítky uložené k objednávkám', !!st.stitekPro('2612002') && !!st.stitekPro('2612003'));
  const videt = BrowserWindow.getAllWindows().filter(w => w.isVisible()).length;
  say('žádné viditelné okno', videt === 0, String(videt));

  /* --- stránka se rozbije: okno se ukáže --- */
  server.removeAllListeners('request');
  server.on('request', (q, r) => { r.writeHead(200, { 'Content-Type': 'text/html' }); r.end('<html><body>Údržba</body></html>'); });
  const spatne = await postup.podat('ppl', csv, ['2612003']);
  say('rozbitá stránka: hlásí a ukáže okno', !spatne.hotovo && BrowserWindow.getAllWindows().some(w => w.isVisible()), spatne.poznamka.slice(0, 90));

  console.log(selhalo ? `\n${selhalo} nesedí` : '\n✓ naučený postup sedí');
  server.close();
  app.exit(selhalo ? 1 : 0);
});
