/**
 * Zkouška naučeného postupu v opravdovém Electronu (skryté okno, stahování).
 *
 *   npx tsc -p tsconfig.main.json --outDir dist/ptdist
 *   xvfb-run -a node_modules/.bin/electron tools/postup-e2e.cjs
 *
 * Falešná administrace PPL na localhostu: stránka importu (uložená úloha,
 * políčko na soubor, tlačítko „Vlož" s jiným id při každém načtení),
 * seznam zásilek a tisk etiket, který pošle PDF ke stažení. Aplikace se
 * postup naučí (kliky se tu dělají skriptem místo člověka) a pak ho
 * přehraje ve skrytém okně — se změněnou stránkou.
 */
const path = require('path');
const fs = require('fs');
const http = require('http');
const os = require('os');
const { app } = require('electron');

const DIST = path.join(__dirname, '../dist/ptdist/main');
const nastaveni = new Map();
const stub = (file, exports) => { const p = require.resolve(path.join(DIST, file)); require.cache[p] = { id: p, filename: p, loaded: true, exports }; };
stub('db.js', {
  getSetting: (k, d) => (nastaveni.has(k) ? nastaveni.get(k) : d),
  setSetting: (k, v) => nastaveni.set(k, v),
  getDb: () => { throw new Error('bez databáze'); }
});
stub('secure.js', { encrypt: v => v, decrypt: v => v });

let varianta = 0; /* druhé kolo: jiná id a pořadí — postup to má vydržet */
let podano = 0;
const PDF = fs.readFileSync(path.join(__dirname, '../node_modules/pdfjs-dist/package.json')) && null;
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
    let n = 0;
    q.on('data', d => { n += d.length; });
    q.on('end', () => {
      podano++;
      r.writeHead(302, { Location: '/zasilky' });
      r.end();
    });
    return;
  }
  if (u.pathname === '/zasilky') {
    r.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    /*
     * „Vybrat vše (N)" je obyčejný <div> s kurzorem ruky (jako dlaždice
     * v Podání Online) a počet se mění. Ve druhém kole k tomu: hláška
     * s „error" ve třídě visí na stránce pořád, výběr otevírá systémový
     * výběr souboru (skryté políčko) a „Tisk etiket" bez souboru nejde.
     */
    return r.end(`<!doctype html><html><body><h1>Zásilky</h1>
      ${varianta ? '<div class="error-info">Informace: v sobotu odstávka</div><input type="file" id="skryty" style="display:none">' : ''}
      <table><tr><td><div class="vyber" style="cursor:pointer" onclick="this.dataset.on='1';${varianta ? "document.getElementById('skryty').click();" : ''}"><span>Vybrat vše (${varianta ? 5 : 2})</span></div></td></tr></table>
      ${varianta
        ? '<a href="#" class="tisk" onclick="if (!document.getElementById(\'skryty\').files.length) { document.body.insertAdjacentHTML(\'beforeend\', \'<div class=error>Nejdřív nahraj soubor</div>\'); return false; } window.open(\'/etikety-inline.pdf\'); return false;">Tisk etiket</a>'
        : '<a href="/etikety.pdf" class="tisk">Tisk etiket</a>'}</body></html>`);
  }
  if (u.pathname === '/etikety-inline.pdf') {
    /* Druhé kolo: štítky v nové kartě, ne ke stažení */
    r.writeHead(200, { 'Content-Type': 'application/pdf', 'Content-Disposition': 'inline' });
    return r.end(Buffer.from('%PDF-1.4\n% falešné etikety v kartě\n%%EOF\n'));
  }
  if (u.pathname === '/etikety.pdf') {
    r.writeHead(200, { 'Content-Type': 'application/pdf', 'Content-Disposition': 'attachment; filename="etikety.pdf"' });
    return r.end(Buffer.from('%PDF-1.4\n% falešné etikety\n%%EOF\n'));
  }
  r.writeHead(404); r.end();
});

const pauza = ms => new Promise(r => setTimeout(r, ms));
let selhalo = 0;
const say = (label, ok, note = '') => { if (!ok) selhalo++; console.log(`${label.padEnd(46)} ${ok ? '✓' : '✗'}${note ? ` (${note})` : ''}`); };

app.whenReady().then(async () => {
  await new Promise(r => server.listen(4340, r));
  nastaveni.set('pplSetup', JSON.stringify({ importUrl: 'http://localhost:4340/import.aspx', labelsUrl: 'http://localhost:4340/zasilky', mapping: 'Upgates' }));
  const csv = path.join(os.tmpdir(), 'ppl-zkouska.csv');
  fs.writeFileSync(csv, 'a;b;c\n');
  const postup = require(path.join(DIST, 'postup.js'));
  const { BrowserWindow } = require('electron');

  /* --- učení: „člověk" kliká skriptem --- */
  const uceni = postup.naucit('ppl', csv);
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
  await cekej('#ctl00_contentPH_ctl00_fupload');
  /* aplikace vloží soubor sama — počkat, až ho políčko má */
  let ma = false;
  for (let i = 0; i < 40 && !ma; i++) { await pauza(300); ma = await win.webContents.executeJavaScript("document.getElementById('ctl00_contentPH_ctl00_fupload').files.length > 0").catch(() => false); }
  say('soubor vložila aplikace', ma);
  say('uložená úloha vybraná', await win.webContents.executeJavaScript("document.getElementById('ctl00_contentPH_ctl00_vybnastaveni').value") === 'Upgates');
  await pauza(400);
  await win.webContents.executeJavaScript("document.querySelector('input[type=submit]').click()", true);
  await cekej('a.tisk');
  await pauza(500);
  await win.webContents.executeJavaScript("document.querySelector('.vyber span').click()", true);
  await pauza(300);
  say('proužek ukazuje počet kroků', /krok/.test(await win.webContents.executeJavaScript("(document.getElementById('__qPocet') || {}).textContent || ''")));
  await win.webContents.executeJavaScript("document.querySelector('a.tisk').click()", true);
  await pauza(2000);
  say('proužek „Učím se" na stránce', await win.webContents.executeJavaScript("!!document.getElementById('__qProuzek')"));
  await win.webContents.executeJavaScript("console.log('__QPOSTUP_HOTOVO__')");
  const nauceno = await uceni;
  say('učení uložilo postup', nauceno.hotovo, nauceno.poznamka);
  const stav = postup.stav('ppl');
  console.log('   kroky:', stav.kroky.join(' → '));
  say('postup: soubor, Vlož, vybrat, tisk, štítky', stav.kroky.length === 5 && stav.stitky, String(stav.kroky.length));
  say('klik na <div> s kurzorem ruky se zapsal', stav.kroky.some(k => /Vybrat vše/.test(k)));
  say('podáno při učení', podano === 1);

  /* --- přehrání na pozadí se změněnou stránkou --- */
  varianta = 1;
  postup.zapnout('ppl', true);
  const v = nastaveni.get('postup:ppl'); const j = JSON.parse(v); j.uspechu = 5; nastaveni.set('postup:ppl', JSON.stringify(j)); /* skryté */
  const vysledek = await postup.podat('ppl', csv, ['2612001', '2612002']);
  say('podání na pozadí prošlo', vysledek.hotovo, vysledek.poznamka);
  say('podáno podruhé', podano === 2, String(podano));
  say('štítky zachycené', vysledek.stitku >= 1, String(vysledek.stitku));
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
