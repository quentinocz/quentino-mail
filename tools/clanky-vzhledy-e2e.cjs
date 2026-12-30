/**
 * Obrázky vzhledů pro články v opravdovém Electronu (30. 12.).
 *
 *   npx tsc -p tsconfig.main.json --outDir dist/ptdist
 *   xvfb-run -a node_modules/.bin/electron --no-sandbox tools/clanky-vzhledy-e2e.cjs
 *
 * Aplikace kreslí obrázek modelu ve skrytém okně: otevře náhled kabiny
 * (tady zástupný e-shop se skutečným zavaděčem, kabinou a vrstvami),
 * a kabina z každého zápisu vrátí JPEG. Zkouší se, že:
 *  - obrázek přijde pro každý vzhled a pro různé vzhledy je jiný,
 *  - druhé kreslení téhož se vezme z paměti (okno se znovu neotevírá),
 *  - kreslení nezapíše vzhledy do paměti náhledu, se kterou pracuje
 *    člověk ve Zkušebně (vlastní klíč `kabina_obrazek=1`).
 */
const path = require('path');
const http = require('http');
const { app, BrowserWindow } = require('electron');

const DIST = path.join(__dirname, '../dist/ptdist');
let failed = 0;
const check = (label, got, want) => {
  const ok = JSON.stringify(got) === JSON.stringify(want);
  if (!ok) failed++;
  console.log(`  ${ok ? '✓' : '✗'} ${label}${ok ? '' : `  čekáno ${JSON.stringify(want)}, dostal ${JSON.stringify(got)}`}`);
};

/* V aplikaci je vždy otevřené hlavní okno; tady by zavřením skrytého okna Electron skončil */
app.on('window-all-closed', () => { /* běží dál */ });

app.whenReady().then(async () => {
  const png = require(path.join(DIST, 'main/zkusebna/png.js'));
  const zk = require(path.join(DIST, 'shared/zkusebna.js'));
  const { kabinaScript } = require(path.join(DIST, 'main/kabina/script.js'));
  const { kabinaLoader } = require(path.join(DIST, 'main/kabina/loader.js'));
  const V = require(path.join(DIST, 'main/articles/vzhledy.js'));

  const S = 200, H = 400;
  const vrstva = kresli => {
    const o = png.novyObraz(S, H);
    kresli((x, y, r, g, b, a) => { const i = (y * S + x) * 4; o.body[i] = r; o.body[i + 1] = g; o.body[i + 2] = b; o.body[i + 3] = a; });
    return 'data:image/png;base64,' + png.uloz(o).toString('base64');
  };
  const mapa = (y0, y1, x0, x1) => vrstva(set => { for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) set(x, y, 128, 128, 128, 255); });
  const data = {
    verze: 1, kdy: new Date().toISOString(),
    postavy: [{ id: 'd', vek: 'dospely', telo: 'bezny', vyskaCm: 180, sirka: S, vyska: H, temeno: 20, podrazka: 380 }],
    vrstvy: [
      { postava: 'd', typ: 'postava', varianta: 'zaklad', url: vrstva(set => { for (let y = 20; y < 380; y++) for (let x = 70; x < 130; x++) set(x, y, 206, 170, 142, 255); }) },
      { postava: 'd', typ: 'kosile', varianta: 'klasicka', url: mapa(120, 240, 80, 120) },
      { postava: 'd', typ: 'kalhoty', varianta: 'oblekove', url: mapa(240, 370, 75, 125) },
      { postava: 'd', typ: 'kravata', varianta: 'kravata', url: mapa(125, 200, 95, 105) },
      { postava: 'd', typ: 'kravata', varianta: 'motylek', url: mapa(124, 136, 88, 112) },
      { postava: 'd', typ: 'ksandy', varianta: 'uzke', url: mapa(125, 240, 84, 92) }
    ],
    produkty: [
      { kod: 'KRA1', nazev: 'Kravata burgundská', url: '/p/kravata', cena: '690 Kč', cenaCislo: 690, obrazek: '', vzorek: '', typ: 'kravata', varianta: 'kravata', hex: '#5b1d26', velikosti: false, skladem: true },
      { kod: 'MOT1', nazev: 'Motýlek modrý', url: '/p/motylek', cena: '490 Kč', cenaCislo: 490, obrazek: '', vzorek: '', typ: 'kravata', varianta: 'motylek', hex: '#2d4a7c', velikosti: false, skladem: true },
      { kod: 'KSA1', nazev: 'Kšandy hnědé', url: '/p/ksandy', cena: '890 Kč', cenaCislo: 890, obrazek: '', vzorek: '', typ: 'ksandy', varianta: 'uzke', hex: '#5a4231', velikosti: false, skladem: true }
    ],
    katalog: {
      poradi: zk.ZK_PORADI,
      vrstvy: zk.ZK_VRSTVY.map(one => ({ typ: one.typ, nazev: one.nazev, popis: one.popis, barvitelna: one.barvitelna, nepovinna: one.nepovinna,
        zbozi: one.zbozi, varianty: one.varianty, bod: one.bod, pobidka: one.pobidka })),
      barvy: zk.ZK_BARVY, vlasy: zk.ZK_VLASY,
      veky: [{ id: 'dospely', nazev: 'Dospělý', popis: '', vyska: [155, 205], roky: [18, 80] }],
      tela: [{ id: 'bezny', nazev: 'Běžný', popis: '' }],
      vychozi: zk.vychoziVzhled('dospely')
    },
    nastaveni: { kategorie: {}, ksandyDil: zk.ZK_KSANDY_DIL, kontakt: { text: '', telefon: '', mail: '' } }
  };
  const server = http.createServer((req, res) => {
    const rel = (req.url || '/').split('?')[0];
    if (rel === '/index.html') {
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      return res.end(`<!doctype html><html lang="cs"><head><meta charset="utf-8"></head><body><main>e-shop</main>${kabinaLoader({ skript: '/kabina.js' })}</body></html>`);
    }
    if (rel === '/kabina.js') { res.writeHead(200, { 'Content-Type': 'text/javascript' }); return res.end(kabinaScript({ zdroj: '/data.json', ttl: 5 })); }
    if (rel === '/data.json') { res.writeHead(200, { 'Content-Type': 'application/json' }); return res.end(JSON.stringify(data)); }
    res.writeHead(404); res.end();
  });
  await new Promise(r => server.listen(4395, r));
  const url = 'http://127.0.0.1:4395';

  const kusy = new Map(data.produkty.map(p => [p.kod, V.kusZProduktu(p)]));
  const z1 = V.zapisVzhledu({ id: 'a', nazev: 'Burgundská', kody: ['KRA1', 'KSA1'], vek: 'auto' }, kusy);
  const z2 = V.zapisVzhledu({ id: 'b', nazev: 'Modrý motýlek', kody: ['MOT1'], vek: 'auto' }, kusy);

  console.log('\nobrázky vzhledů ze skrytého náhledu kabiny:\n');
  let otevreno = 0;
  app.on('browser-window-created', () => { otevreno++; });
  const r = await V.vykresliVzhledy([z1, z2], 600, () => url);
  check('obrázek pro každý vzhled (JPEG)', [z1, z2].map(z => /^data:image\/jpeg;base64,/.test(r.get(z) || '')), [true, true]);
  check('různé vzhledy = různé obrázky', r.get(z1) !== r.get(z2), true);
  check('jedno skryté okno na celou dávku a po ní zavřené', [otevreno, BrowserWindow.getAllWindows().length], [1, 0]);
  const znovu = await V.vykresliVzhledy([z1], 600, () => url);
  check('totéž podruhé z paměti, bez okna', [znovu.get(z1) === r.get(z1), otevreno], [true, 1]);

  /* Paměť náhledu, se kterou pracuje člověk: kreslení do ní nesmí nic zapsat */
  const win = new BrowserWindow({ show: false });
  let chybaNacteni = '';
  win.webContents.on('did-fail-load', (_e, kod, popis, adresa) => { chybaNacteni = `${kod} ${popis} ${adresa}`; });
  await win.loadURL(`${url}/index.html`).catch(e => { chybaNacteni = chybaNacteni || String(e.message); });
  if (chybaNacteni) console.log('   (načtení:', chybaNacteni, ')');
  const klice = await win.webContents.executeJavaScript('JSON.stringify({ stav: localStorage.getItem("quentino-kabina-stav"), obrazek: !!localStorage.getItem("quentino-kabina-obrazek") })');
  check('rozpracované vzhledy v náhledu zůstaly netknuté (kreslilo se pod vlastním klíčem)', JSON.parse(klice), { stav: null, obrazek: true });
  win.destroy();

  console.log(failed ? `\n✗ ${failed} nesedí\n` : '\n✓ obrázky vzhledů sedí\n');
  server.close();
  app.exit(failed ? 1 : 0);
});
