/*
 * Okna nástrojů — zkouška v prohlížeči.
 *
 * Z kódu se nepozná to podstatné: že se nástroj v samostatném okně vůbec
 * vykreslí (rozhoduje o tom text za mřížkou v adrese), že vyplní celou
 * plochu místo aby zůstal plovoucím panelem se stínem uprostřed prázdna,
 * a že nabídka Funkcí v hlavním okně nástroj skutečně otevře oknem, ne
 * překryvem přes poštu.
 *
 * Okna aplikace prohlížeč neotevírá, takže `tool:open` jen zaznamená stub
 * a tady se kontroluje, že o ně rozhraní řeklo tomu správnému kanálu.
 *
 *   npm run build:renderer && node tools/preview-okna.mjs
 */
import http from 'http';
import fs from 'fs';
import path from 'path';
import { createRequire } from 'module';

const ROOT = new URL('../dist/renderer/', import.meta.url).pathname;

/*
 * Skript, který na e-shopu kreslí bannery. Do náhledu se vkládá **ten
 * skutečný**, vypsaný hlavním procesem — kdyby si okno v náhledu kreslilo
 * vlastní zjednodušenou podobu, neověřilo by se nic z toho, proč živý
 * náhled vůbec je.
 */
let BANNER_SCRIPT = '';
try {
  const require = createRequire(import.meta.url);
  /*
   * Místo záložní sady značka, kterou si stub vymění za rozepsanou sadu.
   * Dřív stub hledal ve skriptu řádek „var FALLBACK = "";" — jenže do
   * e-shopu teď odchází zmenšený skript, kde se proměnná jmenuje jinak,
   * a náhled zůstal prázdný. Značka je hodnota, ne kus kódu, takže ji
   * žádné zmenšování nepřejmenuje.
   */
  BANNER_SCRIPT = require('../dist/ptdist/main/bannerscript.js')
    .bannerScript({ url: '', ttl: 300, fallback: '__NAHLED_ZALOHA__' });
} catch {
  console.log('bannerscript není přeložený — náhled bannerů bude prázdný');
}
const SHOTS = new URL('./shots/', import.meta.url).pathname;

/*
 * Zkušební kabina. Do náhledu i do zkoušky jde **ten skutečný skript**,
 * který se vkládá do e-shopu — kdyby si zkouška kreslila vlastní
 * napodobeninu, neověřila by nic z toho, proč kabina vůbec je.
 *
 * Vrstvy jsou schválně vyrobené tady: mapa světla s polotónem přesně
 * 128 na známém místě. Jen tak jde změřit to podstatné — že zvolená
 * barva vyjde na plátně **přesně** tak, jak si ji zákazník vybral.
 */
let KABINA_SCRIPT = '';
let KABINA_ZAVADEC = '';
let KABINA_DATA = '{}';
try {
  const require2 = createRequire(import.meta.url);
  const png = require2('../dist/ptdist/main/zkusebna/png.js');
  KABINA_SCRIPT = require2('../dist/ptdist/main/kabina/script.js').kabinaScript({
    zdroj: '/kabina-data.json', ttl: 30
  });
  /* Zavaděč je to, co se vkládá do šablony — tlačítka u produktů dělá on */
  KABINA_ZAVADEC = require2('../dist/ptdist/main/kabina/loader.js').kabinaLoader({
    skript: '/kabina.js'
  });
  const SIRKA = 200;
  const VYSKA = 400;
  const vrstva = (kresli) => {
    const obraz = png.novyObraz(SIRKA, VYSKA);
    kresli((x, y, r, g, b, a) => {
      const i = (y * SIRKA + x) * 4;
      obraz.body[i] = r; obraz.body[i + 1] = g; obraz.body[i + 2] = b; obraz.body[i + 3] = a;
    });
    return 'data:image/png;base64,' + png.uloz(obraz).toString('base64');
  };
  /* Vzorek látky: kostka, ať je poznat, že se na modelu dláždí vzor */
  const vzorekUrl = (a, b) => {
    const strana = 16;
    const obraz = png.novyObraz(strana, strana);
    for (let y = 0; y < strana; y++) {
      for (let x = 0; x < strana; x++) {
        const i = (y * strana + x) * 4;
        const barva = ((x >> 2) + (y >> 2)) % 2 ? a : b;
        obraz.body[i] = barva[0]; obraz.body[i + 1] = barva[1];
        obraz.body[i + 2] = barva[2]; obraz.body[i + 3] = 255;
      }
    }
    return 'data:image/png;base64,' + png.uloz(obraz).toString('base64');
  };
  const postavaUrl = vrstva(set => {
    for (let y = 20; y < 380; y++) for (let x = 70; x < 130; x++) set(x, y, 206, 170, 142, 255);
  });
  /* Mapa světla: polotón 128 uprostřed, po krajích záhyb a odlesk */
  const mapa = (odY, doY, odX, doX) => vrstva(set => {
    for (let y = odY; y < doY; y++) {
      for (let x = odX; x < doX; x++) {
        const kraj = Math.abs(x - (odX + doX) / 2) / ((doX - odX) / 2);
        const stin = kraj > 0.8 ? 80 : kraj > 0.55 ? 180 : 128;
        set(x, y, stin, stin, stin, 255);
      }
    }
  });
  const katalogVrstvy = require2('../dist/ptdist/shared/zkusebna.js');
  KABINA_DATA = JSON.stringify({
    verze: 1,
    kdy: new Date().toISOString(),
    postavy: [{ id: 'dospely-bezny', vek: 'dospely', telo: 'bezny', vyskaCm: 180, sirka: SIRKA, vyska: VYSKA, temeno: 20, podrazka: 380 }],
    vrstvy: [
      { postava: 'dospely-bezny', typ: 'postava', varianta: 'zaklad', url: postavaUrl },
      { postava: 'dospely-bezny', typ: 'kosile', varianta: 'klasicka', url: mapa(120, 240, 80, 120) },
      { postava: 'dospely-bezny', typ: 'kalhoty', varianta: 'oblekove', url: mapa(240, 370, 75, 125) },
      { postava: 'dospely-bezny', typ: 'kravata', varianta: 'kravata', url: mapa(125, 200, 95, 105) },
      { postava: 'dospely-bezny', typ: 'kravata', varianta: 'motylek', url: mapa(124, 136, 88, 112) },
      /*
       * Sako je schválně **rozepnuté** — dva díly a mezi nimi vidět košile
       * s kravatou. Zavřený obdélník by kravatu překryl a zkouška vzoru by
       * pak měřila barvu saka, aniž by si toho kdo všiml.
       */
      { postava: 'dospely-bezny', typ: 'sako', varianta: 'jednoradove', url: vrstva(set => {
        for (let y = 110; y < 250; y++) {
          for (const [odX, doX] of [[68, 88], [112, 132]]) {
            for (let x = odX; x < doX; x++) {
              const kraj = Math.abs(x - (odX + doX) / 2) / ((doX - odX) / 2);
              const stin = kraj > 0.8 ? 80 : kraj > 0.55 ? 180 : 128;
              set(x, y, stin, stin, stin, 255);
            }
          }
        }
      }) },
      { postava: 'dospely-bezny', typ: 'vlasy', varianta: 'kratke', url: mapa(20, 40, 75, 125) },
      { postava: 'dospely-bezny', typ: 'kapesnicek', varianta: 'spicka', url: mapa(140, 150, 112, 126) },
      /* Kšandy s kovem zvlášť: spona se nebarví látkou (Patrik, 23. 11.: „spony vypadají divně") */
      { postava: 'dospely-bezny', typ: 'ksandy', varianta: 'uzke', url: mapa(125, 240, 84, 92),
        kov: vrstva(set => { for (let y = 232; y < 242; y++) for (let x = 82; x < 94; x++) set(x, y, 206, 209, 214, 255); }) }
    ],
    produkty: [
      { kod: 'KRA1', nazev: 'Kravata burgundská', url: '/p/kravata-burgundska', cena: '690 Kč', cenaCislo: 690, obrazek: '', vzorek: vzorekUrl([91, 29, 38], [120, 44, 54]), typ: 'kravata', varianta: 'kravata', hex: '#5b1d26', velikosti: false, skladem: true },
      /* Šalvějová je vykreslená na modelu celá (AI podle fotky): kreslí se, jak je, bez šablony a vzorku */
      { kod: 'KRA2', nazev: 'Kravata šalvějová', url: '/p/kravata-salvejova', cena: '690 Kč', cenaCislo: 690, obrazek: '', vzorek: vzorekUrl([172, 194, 171], [140, 165, 140]), typ: 'kravata', varianta: 'kravata', hex: '#acc2ab', velikosti: false, skladem: true,
        vykresleni: { 'dospely-bezny': [(() => {
          const o = png.novyObraz(40, 160);
          for (let i = 0; i < o.body.length; i += 4) { o.body[i] = 10; o.body[i + 1] = 200; o.body[i + 2] = 30; o.body[i + 3] = 255; }
          return 'data:image/png;base64,' + png.uloz(o).toString('base64');
        })(), 90, 120, 20, 80] } },
      { kod: 'MOT1', nazev: 'Motýlek kostkovaný', url: '/p/motylek-kostkovany', cena: '490 Kč', cenaCislo: 490, obrazek: '', vzorek: vzorekUrl([40, 70, 120], [230, 230, 225]), typ: 'kravata', varianta: 'motylek', hex: '#2d4a7c', velikosti: false, skladem: true },
      /*
       * Vzorek jako **soubor**, ne jako text v seznamu. Tak to vypadá po
       * vystavení na web: u čtyř set produktů by vzorky v seznamu dělaly
       * dva megabajty, které si stáhne každý, kdo kabinu otevře.
       */
      { kod: 'KAP1', nazev: 'Kapesníček bílý', url: '/p/kapesnicek-bily', cena: '290 Kč', cenaCislo: 290, obrazek: '', vzorek: '/vzorek-kapesnicek.png', typ: 'kapesnicek', varianta: 'spicka', hex: '#f6f6f4', velikosti: false, skladem: true },
      { kod: 'KSA1', nazev: 'Kšandy hnědé', url: '/p/ksandy-hnede', cena: '890 Kč', cenaCislo: 890, obrazek: '', vzorek: vzorekUrl([90, 66, 49], [110, 82, 60]), typ: 'ksandy', varianta: 'uzke', hex: '#5a4231', velikosti: false, skladem: true },
      /*
       * Dětské kšandy s velikostmi — na nich se zkouší dvě věci, které
       * se jinde nezkusí: rada s velikostí (rodič jinak nákup odloží) a
       * vložení do košíku **s tou velikostí**, protože adresa e-shopu
       * velikost nepřenese a musí se odeslat formulář z detailu.
       */
      { kod: 'KSA-D', nazev: 'Dětské kšandy modré', url: '/p/detske-ksandy-modre', cena: '389 Kč', cenaCislo: 389, obrazek: '', vzorek: vzorekUrl([44, 74, 124], [60, 94, 150]), typ: 'ksandy', varianta: 'uzke', hex: '#2c4a7c', velikosti: true, skladem: true, proVek: ['dite', 'kojenec'], velikostiSeznam: [
        /* Na e-shopu nejsou velikosti seřazené (Patrik, 7. 12.) — kabina je seřadí */
        { kod: 'KSA-D-75', popis: 'Délka: 75 cm', skladem: true },
        { kod: 'KSA-D-65', popis: 'Délka: 65 cm', skladem: true },
        { kod: 'KSA-D-90', popis: 'Délka: 90 cm', skladem: false }
      ] },
      /*
       * Sada: kšandy a motýlek jako jeden produkt. Patrik (23. 11.): „u sady
       * kšandy+motýlek se zobrazí jen kšandy". Každý kus má vlastní vzorek.
       */
      { kod: 'SADA1', nazev: 'Sada kšandy a motýl vínová', url: '/p/sada-ksandy-motyl', cena: '1 190 Kč', cenaCislo: 1190, obrazek: '', vzorek: '', typ: 'ksandy', varianta: 'uzke', hex: '#1b1b1d', velikosti: false, skladem: true,
        casti: [{ typ: 'kravata', varianta: 'motylek', hex: '#7a1f2b', vzorek: vzorekUrl([122, 31, 43], [122, 31, 43]) }] },
      /*
       * Set pro tátu a syna (Patrik, 6. 12.): jeden produkt, na dospělém
       * pánský set, na dítěti dětský. Kabina založí dva vzhledy vedle sebe
       * a do košíku ho dá jednou.
       */
      { kod: 'TASKM9', nazev: 'Vínový set pro tátu a syna', url: '/p/set-tata-syn', cena: '1 490 Kč', cenaCislo: 1490, obrazek: '', vzorek: '', typ: 'ksandy', varianta: 'uzke', hex: '#5b1d26', velikosti: false, skladem: true,
        proVek: ['dospely', 'dite'],
        casti: [{ typ: 'kravata', varianta: 'motylek', hex: '#5b1d26', vzorek: '' }],
        dvojice: {
          dospely: { kod: 'PST9', varianta: 'uzke', hex: '#5b1d26', vzorek: '', casti: [{ varianta: 'motylek', hex: '#5b1d26', vzorek: '' }] },
          dite: { kod: 'DST9', varianta: 'uzke', hex: '#5b1d26', vzorek: '', casti: [{ varianta: 'motylek-detsky', hex: '#5b1d26', vzorek: '' }] }
        } }
    ],
    /* Doplňky mimo model (Patrik, 21. 12.): manžetové knoflíčky k vínové, stuha k šalvějové, ponožky k ničemu */
    extra: [
      { kod: 'MZK1', nazev: 'Burgundské manžetové knoflíčky', url: '/p/manzetove-burgundske', cena: '349 Kč', cenaCislo: 349, obrazek: '', druh: 'manzetove', hex: '#5d1e28', skladem: true },
      { kod: 'STH1', nazev: 'Šalvějová dámská stuha', url: '/p/stuha-salvejova', cena: '279 Kč', cenaCislo: 279, obrazek: '', druh: 'stuha', hex: '#abc1aa', skladem: true },
      { kod: 'PON1', nazev: 'Žluté ponožky', url: '/p/ponozky-zlute', cena: '129 Kč', cenaCislo: 129, obrazek: '', druh: 'ponozky', hex: '#e8d000', skladem: true }
    ],
    katalog: {
      poradi: katalogVrstvy.ZK_PORADI,
      vrstvy: katalogVrstvy.ZK_VRSTVY.map(one => ({
        typ: one.typ, nazev: one.nazev, popis: one.popis,
        barvitelna: one.barvitelna, nepovinna: one.nepovinna, zbozi: one.zbozi,
        varianty: one.varianty, bod: one.bod, pobidka: one.pobidka
      })),
      barvy: katalogVrstvy.ZK_BARVY,
      vlasy: katalogVrstvy.ZK_VLASY,
      veky: [{ id: 'dospely', nazev: 'Dospělý', popis: '', vyska: [155, 205], roky: [18, 80] },
        { id: 'dite', nazev: 'Dítě', popis: '', vyska: [86, 175], roky: [2, 15] }],
      tela: [{ id: 'hubeny', nazev: 'Štíhlý', popis: '' }, { id: 'bezny', nazev: 'Běžný', popis: '' },
        { id: 'silny', nazev: 'Silnější', popis: '' }],
      vychozi: katalogVrstvy.vychoziVzhled('dospely')
    },
    nastaveni: {
      kategorie: { kapesnicek: { cz: '/kapesnicky' } },
      ksandyDil: katalogVrstvy.ZK_KSANDY_DIL,
      kontakt: { text: 'Nevíte si rady? Rádi poradíme osobně.', telefon: '+420 607 043 067', mail: 'info@quentino.cz' },
      /*
       * Prodej: sleva od hodnoty nákupu (900 a 1200 Kč), ukáže se až když
       * chybí nejvýš 20 % hranice; doprava zdarma od 1500 Kč, vzhled
       * e-mailem do zdejší „Supabase"
       */
      prodej: {
        stupne: [
          { od: { cz: 900, sk: 36, en: 36 }, kusu: 0, sleva: { cz: 'slevu 10 %', sk: 'zľavu 10 %', en: '10% off' }, kod: { cz: 'KABINA10', sk: 'KABINA10', en: 'KABINA10' } },
          { od: { cz: 1200, sk: 48, en: 48 }, kusu: 0, sleva: { cz: 'slevu 15 %', sk: 'zľavu 15 %', en: '15% off' }, kod: { cz: 'KABINA15', sk: 'KABINA15', en: 'KABINA15' } }
        ],
        ukazatSlevu: 'blizko', blizko: 20,
        doprava: { cz: 1500, sk: 60, en: 60 },
        email: {
          url: 'http://localhost:4324/sb', klic: 'anon-zkouska', tabulka: 'quentino_kabina_zajemci', odhlaseni: 'quentino_kabina_odhlaseni',
          souhlas: { cz: 'Souhlasím se zasíláním e-mailů', sk: '', en: '' }, podminky: { cz: 'https://www.quentino.cz/podminky', sk: '', en: '' },
          pobidka: { cz: 'Pošleme vám k němu i slevu.', sk: '', en: '' }
        }
      }
    }
  });
} catch (e) {
  console.log('kabina není přeložená — náhled kabiny bude prázdný:', e.message.split('\n')[0]);
}

/*
 * Playwright je jen v sandboxu, ne v repozitáři. Na počítači, kde chybí,
 * se náhled přeskočí — spadnout kvůli tomu nesmí.
 */
let pw;
try { pw = (await import('playwright')).default; }
catch { console.log('playwright není — náhled oken se přeskakuje'); process.exit(0); }

fs.mkdirSync(SHOTS, { recursive: true });
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css' };

{
  const html = path.join(ROOT, 'index.html');
  fs.copyFileSync(new URL('./stub.js', import.meta.url).pathname, path.join(ROOT, 'stub.js'));
  let text = fs.readFileSync(html, 'utf8');
  text = text.replace(/<meta http-equiv="Content-Security-Policy"[^>]*>/, '');
  if (!text.includes('stub.js')) {
    text = text.replace('<div id="root"></div>', '<script src="./stub.js"></script>\n    <div id="root"></div>');
  }
  fs.writeFileSync(html, text);
}

/*
 * Náhradní e-shop.
 *
 * Kabina se na quentino.cz neotevírá tlačítkem, které bychom tam dali
 * sami — otevírá se tlačítkem, které si do **cizí šablony** vloží
 * zavaděč. Proto se tady vydává výpis produktů i detail produktu se
 * stejnými názvy tříd, jaké má quentino.cz, a formulář košíku odpovídá
 * tomu skutečnému (`product_id`, `option_set_id`, `quantity` na adresu
 * s `?do=productForm-submit`). Jen tak jde zkoušet to, co se dá rozbít:
 * že se tlačítko má kam vložit a že do košíku dorazí ta velikost, co si
 * zákazník vybral.
 */
const KOSIK = [];
/* Co kabina zapsala do „Supabase" (vzhled e-mailem, odhlášení) */
const ZAPSANO = [];
const ESHOP = JSON.parse(KABINA_DATA).produkty ?? [];
function slugProduktu(p) { return String(p.url).split('/').filter(Boolean).pop(); }
function cisloProduktu(p) { return String(1000 + ESHOP.indexOf(p)); }

function kartaHtml(p) {
  return `<article class="card card-item p-i" data-product-id="${cisloProduktu(p)}" data-href="${p.url}">
    <a href="${p.url}" class="p-i-media mb-3"><picture class="p-i-media-one">
      <img src="data:image/gif;base64,R0lGODlhAQABAIAAAAAAAP///yH5BAEAAAAALAAAAAABAAEAAAIBRAA7" width="160" height="160" alt="${p.nazev}">
    </picture></a>
    <h4 class="p-i-header"><a href="${p.url}">${p.nazev}</a></h4>
    <div class="p-i-price"><strong class="price-main">${p.cena}</strong></div>
    <a href="#" class="btn btn-to-cart AddProductToCart" title="Do košíku">Do košíku</a>
  </article>`;
}

function strankaHtml(titulek, telo) {
  return `<!doctype html><html lang="cs"><head><meta charset="utf-8">`
    + `<meta name="viewport" content="width=device-width, initial-scale=1">`
    + `<title>${titulek}</title><style>body{margin:0;font:14px/1.5 system-ui}`
    + `.products{display:grid;grid-template-columns:repeat(auto-fill,minmax(180px,1fr));gap:12px;padding:14px}`
    + `.card-item{border:1px solid #e5e5e5;border-radius:10px;padding:8px}`
    + `.p-i-media img{width:100%;height:120px;background:#f3f3f3}</style></head><body>`
    + `<header><a href="/kosik">Košík</a></header>`
    + telo + KABINA_ZAVADEC + '</body></html>';
}

function detailHtml(p) {
  const vyber = (p.velikostiSeznam ?? []).length > 1
    ? `<select name="option_set_id">`
      + p.velikostiSeznam.map((v, i) => `<option value="${2000 + i}">${v.popis}</option>`).join('')
      + `</select>`
    : `<input type="hidden" name="option_set_id" value="">`;
  const souvisejici = ESHOP.filter(one => one.kod !== p.kod).slice(0, 3).map(kartaHtml).join('');
  return strankaHtml(p.nazev, `<main><h1>${p.nazev}</h1>`
    + `<form action="${p.url}?do=productForm-submit" method="post" id="frm-productForm" class="pd-tocart">`
    + `<div class="pd-prices"><strong class="price-main">${p.cena}</strong></div>`
    + `<div class="pd-order-buttons"><div class="pd-add-to-cart">`
    + `<input type="text" name="quantity" value="1">${vyber}`
    + `<div class="AddToCart"><button type="button" class="button-to-cart AddToCartButton">Do košíku</button></div>`
    + `</div></div>`
    + `<div style="display:none"><input type="hidden" name="product_id" value="${cisloProduktu(p)}"></div>`
    + `</form>`
    + `<h2>Hodí se k tomu</h2><div class="products" id="snippet--relatedProducts">${souvisejici}</div>`
    + `</main>`);
}

const server = http.createServer((req, res) => {
  const rel = (req.url || '/').split('?')[0].replace(/^\//, '') || 'index.html';
  const dotaz = (req.url || '').split('?')[1] ?? '';

  /* Vložení do košíku — tentýž formulář, jaký odesílá kabina na e-shopu */
  if (req.method === 'POST' && /do=productForm-submit/.test(dotaz)) {
    let telo = '';
    req.on('data', kus => { telo += kus; });
    return req.on('end', () => {
      /*
       * Prázdné pole se musí přečíst jako prázdné. Dřív se bralo „co je
       * na dalším řádku", a tím u produktu bez velikostí vyšla jako
       * velikost hranice formuláře (------WebKitFormBoundary…) — tedy
       * zkouška, která by přehlédla, že se do košíku posílá nesmysl.
       */
      const pole = jmeno => {
        const m = new RegExp(`name="${jmeno}"\\r?\\n\\r?\\n([\\s\\S]*?)\\r?\\n--`).exec(telo);
        return m ? m[1].trim() : '';
      };
      KOSIK.push({
        cesta: '/' + rel,
        cislo: pole('product_id'),
        optionSet: pole('option_set_id'),
        pocet: Number(pole('quantity')) || 1
      });
      res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
      res.end(JSON.stringify({ ok: true }));
    });
  }

  if (rel === 'vzorek-kapesnicek.png') {
    const base64 = JSON.parse(KABINA_DATA).produkty
      .find(one => one.kod === 'KRA2').vzorek.split(',')[1];
    res.writeHead(200, { 'Content-Type': 'image/png' });
    return res.end(Buffer.from(base64, 'base64'));
  }
  if (rel.startsWith('sb/rest/v1/') && req.method === 'POST') {
    let telo = '';
    req.on('data', d => { telo += d; });
    return req.on('end', () => {
      let radek = null;
      try { radek = JSON.parse(telo); } catch { /* nic */ }
      ZAPSANO.push({ tabulka: rel.slice('sb/rest/v1/'.length), klic: req.headers.apikey, radek });
      res.writeHead(201, { 'Access-Control-Allow-Origin': '*' });
      res.end();
    });
  }
  if (rel === 'sb-zapsano') {
    res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
    return res.end(JSON.stringify(ZAPSANO));
  }
  if (rel === 'kabina-data.json') {
    res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' });
    return res.end(KABINA_DATA);
  }
  if (rel === 'kabina.js') {
    res.writeHead(200, { 'Content-Type': 'text/javascript; charset=utf-8' });
    return res.end(KABINA_SCRIPT);
  }
  if (rel === 'kabina.html') {
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    return res.end(strankaHtml('Doplňky',
      '<main><h1>Doplňky</h1><div class="products">' + ESHOP.map(kartaHtml).join('') + '</div></main>'));
  }
  if (rel === 'kosik') {
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    return res.end(strankaHtml('Košík', '<main><h1>Košík</h1><ul id="kosik">'
      + KOSIK.map(one => `<li>${one.cislo} · ${one.optionSet || '—'} · ${one.pocet}</li>`).join('')
      + '</ul></main>'));
  }
  if (rel.startsWith('p/')) {
    const produkt = ESHOP.find(one => slugProduktu(one) === rel.slice(2));
    if (!produkt) { res.writeHead(404); return res.end('nenalezeno'); }
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    return res.end(detailHtml(produkt));
  }
  fs.readFile(path.join(ROOT, rel), (err, data) => {
    if (err) { res.writeHead(404); return res.end('nenalezeno'); }
    res.writeHead(200, { 'Content-Type': TYPES[path.extname(rel)] ?? 'application/octet-stream' });
    res.end(data);
  });
});
await new Promise(r => server.listen(4324, r));

const preinstalled = ['/opt/pw-browsers/chromium-1194/chrome-linux/chrome', '/opt/pw-browsers/chromium/chrome-linux/chrome']
  .find(p => fs.existsSync(p));
let browser;
try { browser = await pw.chromium.launch(preinstalled ? { executablePath: preinstalled } : {}); }
catch (e) { console.log('prohlížeč se nespustil — náhled oken se přeskakuje:', e.message.split('\n')[0]); server.close(); process.exit(0); }

const problems = [];
let bad = 0;
const say = (label, ok, note = '') => {
  if (!ok) bad++;
  console.log(`${ok ? '  ✓' : '  ✗'} ${label.padEnd(44)} ${note}`);
};

const open = async hash => {
  const page = await browser.newPage({ viewport: { width: 1280, height: 860 } });
  page.on('pageerror', e => problems.push(`${hash}: chyba stránky: ${e.message}`));
  page.on('console', m => {
    /*
     * Písma z Google se v sandboxu nestáhnou — ven se odtud nedá. Není to
     * chyba kódu a v provozu se to nestane; že se o ně skript **opravdu
     * říká**, se místo toho kontroluje přímo u bannerů.
     *
     * Totéž platí pro video na pozadí: v ukázkové sadě je vymyšlená adresa
     * (cdn.example.test), která nikam nevede. Je to schválně — právě tak se
     * ověří, že se nestažené video na dlaždici nijak neprojeví.
     */
    const kde = m.text() + m.location().url;
    if (m.type() === 'error'
      && !/favicon|fonts\.(googleapis|gstatic)\.com|cdn\.example\.test|cdn\.invalid/.test(kde)) {
      problems.push(`${hash}: konzole: ${m.text()}`);
    }
  });
  await page.addInitScript(() => {
    document.addEventListener('DOMContentLoaded', () => { document.documentElement.dataset.form = 'desktop'; document.documentElement.dataset.platform = 'mac'; });
  });
  await page.addInitScript(script => { window.__bannerScript = script; }, BANNER_SCRIPT);
  await page.goto(`http://localhost:4324/index.html#${hash}`, { waitUntil: 'load' });
  await page.waitForTimeout(1100);
  return page;
};

/* ---------- každý nástroj se ve svém okně vykreslí a vyplní ho ---------- */

/*
 * Poznávací znamení každého nástroje. Kdyby se okno otevřelo prázdné nebo
 * se v něm omylem vykreslila pošta, tohle to najde — počítat jen `.modal`
 * by prošlo i tehdy, kdyby se otevřel nástroj úplně jiný.
 */
const OKNA = [
  { hash: 'katalog', nadpis: 'Katalog' },
  { hash: 'baleni', nadpis: 'Balení' },
  { hash: 'prehled', nadpis: 'Přehled' },
  { hash: 'recenze', nadpis: 'Recenze' },
  { hash: 'texty', nadpis: 'Texty' },
  { hash: 'bannery', nadpis: 'Bannery' },
  { hash: 'media', nadpis: 'Konvertor' },
  { hash: 'clanky', nadpis: 'Články' },
  { hash: 'produkty', nadpis: 'Produkty' },
  { hash: 'kabina', nadpis: 'Zkušební kabina' },
  { hash: 'reklamy', nadpis: 'Reklamy' }
];

/*
 * Sociální sítě nejsou překryv, ale celá obrazovka s vlastním panelem —
 * kontrolují se zvlášť, níž.
 */

for (const okno of OKNA) {
  const page = await open(okno.hash);
  const mira = await page.evaluate(() => {
    const overlay = document.querySelector('#root > .overlay');
    const modal = overlay?.querySelector(':scope > .modal');
    if (!modal) return null;
    const r = modal.getBoundingClientRect();
    const style = getComputedStyle(overlay);
    return {
      w: Math.round(r.width), h: Math.round(r.height),
      okno: window.innerWidth, vyska: window.innerHeight,
      ztmaveni: style.backgroundColor,
      hlavicka: document.querySelector('#root > .overlay .modal-head')?.innerText?.trim()?.slice(0, 40) ?? ''
    };
  });
  const vyplneno = !!mira && mira.w >= mira.okno - 1 && mira.h >= mira.vyska - 1;
  say(`okno „${okno.hash}" je vidět a vyplňuje plochu`, vyplneno,
    mira ? `${mira.w}×${mira.h} z ${mira.okno}×${mira.vyska}` : 'panel v okně není');
  say(`  a je v něm ${okno.nadpis}`,
    !!mira && mira.hlavicka.toLowerCase().includes(okno.nadpis.toLowerCase()),
    mira ? mira.hlavicka : '');
  // Ztmavení překryvu nemá nad čím být — okno je samo tím překryvem
  say('  a nekreslí ztmavení do prázdna',
    !!mira && /rgba\(0, 0, 0, 0\)|transparent/.test(mira.ztmaveni), mira?.ztmaveni ?? '');
  await page.screenshot({ path: path.join(SHOTS, `okno-${okno.hash}.png`) });
  // Každý modul má v hlavičce otazník s nápovědou
  say('  a v hlavičce je otazník s nápovědou',
    await page.locator('[aria-label="Nápověda"]').first().isVisible().catch(() => false));
  await page.close();
}

/* ---------- Reklamy: všechny záložky bez přetékání ---------- */
/*
 * Reklamy mají vedle sebe mapu a tabulku a nahoře čtyři dlaždice s čísly
 * v korunách. Dlouhé číslo nebo název kampaně umí rozhodit mřížku tak, že
 * se obsah posune doprava mimo okno — a to se pozná jedině tím, že se
 * stránka dá posouvat do strany.
 */
{
  const page = await open('reklamy');
  const tabs = [
    { label: 'Dnes', must: '.ad-kpis', shot: 'reklamy-dnes' },
    { label: 'Kampaně', must: '.ad-table', shot: 'reklamy-kampane' },
    { label: 'Produkty', must: '.ad-map', shot: 'reklamy-produkty' },
    { label: 'Objednávky', must: '.zdr-tabulka', shot: 'reklamy-objednavky' },
    { label: 'Návrhy', must: '.ad-prop', shot: 'reklamy-navrhy' },
    { label: 'Plány', must: '.pl-card', shot: 'reklamy-plany' },
    { label: 'Report', must: '.ad-findings', shot: 'reklamy-report' },
    { label: 'Sezóny', must: '.ad-season-chart', shot: 'reklamy-sezony' },
    { label: 'Poradce', must: '.ad-advisor', shot: 'reklamy-poradce' },
    { label: 'Nastavení', must: '.ad-settings', shot: 'reklamy-nastaveni' }
  ];
  for (const tab of tabs) {
    await page.locator('.ad-tabs button', { hasText: tab.label }).click();
    await page.waitForSelector(tab.must, { timeout: 4000 }).catch(() => {});
    const mira = await page.evaluate(sel => {
      const body = document.querySelector('.ad-body');
      const el = document.querySelector(sel);
      return {
        je: !!el,
        preteka: body ? body.scrollWidth - body.clientWidth : -1,
        hlava: (() => { const h = document.querySelector('.ad-modal .modal-head'); return h ? h.scrollWidth - h.clientWidth : -1; })()
      };
    }, tab.must);
    say(`Reklamy › ${tab.label}: obsah je vidět a nepřetéká do strany`, mira.je && mira.preteka <= 1 && mira.hlava <= 1,
      `přetéká o ${mira.preteka} px, hlavička o ${mira.hlava} px`);
    await page.screenshot({ path: path.join(SHOTS, `${tab.shot}.png`) });
  }
  /*
   * Objednávky a jejich zdroj (Patrik, 25. 11.): souhrn po kanálech, u každé
   * objednávky zdroj, kampaň a podrobnosti; klik na kanál seznam vyfiltruje.
   */
  await page.locator('.ad-tabs button', { hasText: 'Objednávky' }).click();
  await page.waitForSelector('.zdr-tabulka', { timeout: 4000 }).catch(() => {});
  const zdr = await page.evaluate(() => ({
    kanalu: document.querySelectorAll('.zdr-kanal').length,
    radku: document.querySelectorAll('.zdr-tabulka tbody tr').length,
    prvni: (document.querySelector('.zdr-tabulka tbody tr')?.textContent ?? '').replace(/\s+/g, ' '),
    stav: (document.querySelector('.zdr-mereni')?.textContent ?? '').replace(/\s+/g, ' ')
  }));
  say('Reklamy › objednávky: souhrn po kanálech a u každé objednávky zdroj a kampaň',
    zdr.kanalu === 4 && zdr.radku === 4 && /Google Ads/.test(zdr.prvni) && /kšandy na svatbu/.test(zdr.prvni)
      && /Facebook \/ Instagram reklama/.test(zdr.prvni) && /812 objednávek/.test(zdr.stav),
    `${zdr.kanalu} kanálů, ${zdr.radku} řádků · ${zdr.prvni.slice(0, 90)}`);
  await page.locator('.zdr-kanal', { hasText: 'Bez zdroje' }).click();
  say('  klik na kanál seznam vyfiltruje', await page.locator('.zdr-tabulka tbody tr').count() === 1);
  await page.locator('.zdr-kanal', { hasText: 'Bez zdroje' }).click();
  await page.locator('.zdr-stav .btn', { hasText: 'Nastavení měření' }).click();
  say('  nastavení měření: SQL, skript a ověření', await page.locator('.zdr-kroky li').count() === 4
    && await page.locator('.zdr-kroky .btn', { hasText: 'Kopírovat skript' }).isEnabled());
  await page.screenshot({ path: path.join(SHOTS, 'reklamy-objednavky-nastaveni.png') });
  // Mapa: tečky jen u produktů s útratou a klik na segment ztlumí ostatní
  await page.locator('.ad-tabs button', { hasText: 'Produkty' }).click();
  const tecek = await page.locator('.ad-map circle.dot').count();
  await page.locator('button.ad-seg.zrouti').click();
  const tlumene = await page.locator('.ad-map circle.dot.dim').count();
  const radku = await page.locator('.ad-ptable tbody tr').count();
  say('Reklamy › mapa: tečky produktů a výběr segmentu ztlumí ostatní', tecek > 20 && tlumene > 0 && tlumene < tecek,
    `${tecek} teček, ${tlumene} ztlumených`);
  say('  a tabulka ukáže jen žrouty', radku > 0 && await page.locator('.ad-ptable tbody .ad-seg:not(.zrouti)').count() === 0,
    `${radku} řádků`);
  // Řazení klikem na hlavičku: Zisk sestupně, druhý klik vzestupně
  await page.locator('button.ad-seg.zrouti').click();
  await page.locator('.ad-ptable th', { hasText: 'Zisk' }).click();
  const zisky = async () => (await page.locator('.ad-ptable tbody tr td:nth-child(5)').allInnerTexts())
    .map(t => Number(t.replace(/[^\d−-]/g, '').replace('−', '-'))).filter(n => !Number.isNaN(n));
  const dolu = await zisky();
  await page.locator('.ad-ptable th', { hasText: 'Zisk' }).click();
  const nahoru = await zisky();
  say('Reklamy › produkty: řazení klikem na hlavičku (sestupně, pak vzestupně)',
    dolu.length > 2 && dolu.every((v, i) => i === 0 || dolu[i - 1] >= v) && nahoru.every((v, i) => i === 0 || nahoru[i - 1] <= v),
    `${dolu.slice(0, 3).join(', ')} … / ${nahoru.slice(0, 3).join(', ')} …`);
  say('  a pojmy mají vysvětlivky (tečkované podtržení s bublinou)',
    await page.locator('.ad-modal th[data-tip*="Bod zlomu ="]').count() > 0 && await page.locator('.ad-seg[data-tip*="Žrouti ="]').count() > 0);
  // Kampaně: nad tabulkou návrh vlastní kampaně pro hvězdy
  await page.locator('.ad-tabs button', { hasText: 'Kampaně' }).click();
  await page.waitForSelector('.ad-newcamp', { timeout: 4000 }).catch(() => {});
  say('Reklamy › Kampaně: nabídka vlastní kampaně pro hvězdy a kampaně všech tří systémů',
    await page.locator('.ad-newcamp button', { hasText: 'Navrhnout kampaň' }).count() === 1
      && await page.locator('.ad-table tbody tr').count() >= 3);
  // Dnes: nahoře „Čeká na tebe" se třemi návrhy a odkazem na ostatní
  await page.locator('.ad-tabs button', { hasText: 'Dnes' }).click();
  await page.waitForSelector('.ad-side .ad-prop', { timeout: 4000 }).catch(() => {});
  say('Reklamy › Dnes: „Čeká na tebe" ukazuje tři návrhy a odkaz na všechny',
    await page.locator('.ad-side .ad-prop').count() === 3 && await page.locator('.ad-more-link').isVisible(),
    `${await page.locator('.ad-side .ad-prop').count()} karet`);
  // Záložka Návrhy: číslo u záložky, tlačítka u karty, historie s vrácením
  await page.locator('.ad-tabs button', { hasText: 'Návrhy' }).click();
  await page.waitForSelector('.ad-proposals', { timeout: 4000 }).catch(() => {});
  say('Reklamy › Návrhy: počet u záložky, Použít u každé karty a Vrátit v historii',
    (await page.locator('.ad-tabs button', { hasText: 'Návrhy' }).locator('.ad-count').innerText().catch(() => '')) === '4'
      && await page.locator('.ad-prop-list .ad-prop button', { hasText: 'Použít' }).count() === 4
      && await page.locator('.ad-history button', { hasText: 'Vrátit' }).count() === 2);
  say('  a naplánovaný krok z poradce je zvlášť, s datem a bez Použít',
    await page.locator('.ad-prop.planned').count() === 1 && await page.locator('.ad-prop.planned button', { hasText: 'Použít' }).count() === 0);
  // Poradce: otázka z nabídky → odpověď s tučným textem, odrážkami a vysvětlením, co neprošlo
  await page.locator('.ad-tabs button', { hasText: 'Poradce' }).click();
  say('Reklamy › Poradce: seznam rozhovorů a nabídka otázek', await page.locator('.ad-chats-item').count() === 1
    && await page.locator('.ad-starter').count() === 7);
  await page.locator('.ad-starter').first().click();
  await page.waitForSelector('.ad-msg.assistant .ad-rich ul', { timeout: 4000 }).catch(() => {});
  say('Reklamy › Poradce: odpověď s nadpisy, odrážkami, číslovaným seznamem, kam se díval, návrh s Použít a co neprošlo',
    await page.locator('.ad-msg.user').count() === 1 && await page.locator('.ad-rich h4').count() === 2
      && await page.locator('.ad-rich ol li').count() === 2 && await page.locator('.ad-msg-steps').count() === 1
      && await page.locator('.ad-msg-props .ad-prop button', { hasText: 'Použít' }).count() === 1
      && await page.locator('.ad-msg-notes li').count() === 1);
  const vstup = await page.evaluate(() => {
    const i = document.querySelector('.ad-chat-input')?.getBoundingClientRect();
    const m = document.querySelector('.ad-modal')?.getBoundingClientRect();
    return i && m ? Math.round(m.bottom - i.bottom) : -1;
  });
  say('  pole na otázku je přilepené dole v okně', vstup >= 0 && vstup <= 2, `${vstup} px od spodku`);
  await page.screenshot({ path: path.join(SHOTS, 'reklamy-poradce-odpoved.png') });
  say('Reklamy › Poradce: plán kampaní z odpovědi je pod ní jako karta se Schválit',
    await page.locator('.ad-msg-plan .pl-card').count() === 1 && await page.locator('.ad-msg-plan .pl-approve').count() === 1);
  /* Plány: karta plánu čitelná pro laika — časová osa, čtyři čísla, rozdělení peněz, produkty, úpravy, kampaně s náhledem */
  await page.locator('.ad-tabs button', { hasText: 'Plány' }).click();
  await page.waitForSelector('.pl-tab .pl-card', { timeout: 4000 }).catch(() => {});
  say('Reklamy › Plány: karta plánu — stav, osa, 4 čísla, rozdělení podle systémů, produkty, co jinak než v zadání, kampaně, publika, rizika',
    await page.locator('.pl-tab .pl-status.draft').count() === 1 && await page.locator('.pl-tab .pl-timeline').count() === 1
      && await page.locator('.pl-tab .pl-kpis > div').count() === 4 && await page.locator('.pl-tab .pl-split-bar i').count() === 3
      && await page.locator('.pl-tab .pl-prod').count() === 9 && await page.locator('.pl-tab .pl-change').count() === 2
      && await page.locator('.pl-tab .pl-camp').count() === 6 && await page.locator('.pl-tab .pl-camp.unsupported').count() === 1
      && await page.locator('.pl-tab .pl-aud').count() === 3 && await page.locator('.pl-tab .pl-risks li').count() === 1);
  await page.locator('.pl-tab .pl-camp-head', { hasText: 'Dárky (Vyhledávání)' }).click();
  say('  rozbalená kampaň ukáže náhled reklamy, klíčová slova a vylučující slova',
    await page.locator('.pl-tab .pl-ad-search .pl-ad-title').count() === 1 && await page.locator('.pl-tab .pl-kw em').count() >= 6);
  await page.locator('.pl-tab .pl-camp-budget input').first().fill('800');
  await page.locator('.pl-tab .pl-head h3').click();
  await page.waitForTimeout(250);
  const uprava = await page.evaluate(() => (window.__calls || []).filter(one => one[0] === 'ads:planUpdate').pop() || null);
  say('  rozpočet kampaně jde přepsat přímo v kartě', !!uprava && uprava[2]?.campaigns?.[0]?.budgetDay === 800, uprava ? JSON.stringify(uprava.slice(1)) : 'nic');
  say('  publika: tři systémy, co je a co chybí, Založit', await page.locator('.pl-auds-col').count() === 3
    && await page.locator('.pl-auds-row.have').count() === 2 && await page.locator('.pl-auds-row button', { hasText: 'Založit' }).count() === 4);
  await page.locator('.pl-tab').screenshot({ path: path.join(SHOTS, 'reklamy-plan-karta.png') });
  await page.locator('.pl-tab .pl-camp').first().scrollIntoViewIfNeeded();
  await page.evaluate(() => { const h = [...document.querySelectorAll('.pl-tab .pl-section h4')].find(x => x.textContent.includes('Kampaně')); h?.scrollIntoView({ block: 'start' }); });
  await page.screenshot({ path: path.join(SHOTS, 'reklamy-plan-kampane.png') });
  await page.locator('.pl-tab .pl-approve').click();
  await page.waitForSelector('.pl-tab .pl-steps li', { timeout: 4000 }).catch(() => {});
  say('  Schválit a připravit → stav, kroky a Zrušit plán', await page.locator('.pl-tab .pl-status.ready').count() === 1
    && await page.locator('.pl-tab .pl-steps li.ok').count() === 3 && await page.locator('.pl-tab .pl-foot button', { hasText: 'Zrušit plán' }).count() === 1);
  // Report: zjištění s čísly, systémy, kampaně; přepnutí na měsíc a zpět
  await page.locator('.ad-tabs button', { hasText: 'Report' }).click();
  await page.waitForSelector('.ad-findings li', { timeout: 4000 }).catch(() => {});
  say('Reklamy › Report: nahoře příběh (proč, co dál), graf proti předchozímu, systémy, všechny kampaně s trendem',
    (await page.locator('.ad-report-label').innerText()).includes('Týden') && await page.locator('.ad-story.mixed h3').count() === 1
      && await page.locator('.ad-story ol li').count() === 3 && await page.locator('.ad-rchart polyline.prev').count() === 1
      && await page.locator('.ad-sysbar').count() === 3 && await page.locator('.ad-rcamp').count() === 4
      && await page.locator('.ad-mini-trend').count() === 4 && await page.locator('.ad-report-bar button', { hasText: 'Uložit PDF' }).count() === 1);
  await page.locator('.ad-rcamp').first().click();
  say('  klik na kampaň ukáže dny', await page.locator('.ad-rdays thead th').count() === 8);
  await page.locator('.ad-rcamps').scrollIntoViewIfNeeded();
  await page.screenshot({ path: path.join(SHOTS, 'reklamy-report-kampane.png') });
  await page.locator('.ad-story').scrollIntoViewIfNeeded();
  await page.screenshot({ path: path.join(SHOTS, 'reklamy-report.png') });
  // Sezóny: index s 53 týdny, karty událostí a náhled plánu po kliknutí
  await page.locator('.ad-tabs button', { hasText: 'Sezóny' }).click();
  await page.waitForSelector('.ad-season', { timeout: 4000 }).catch(() => {});
  const sloupcu = await page.locator('.ad-season-chart rect.bar').count();
  await page.locator('.ad-season', { hasText: 'Plesová sezóna' }).locator('button', { hasText: 'Navrhnout plán' }).click();
  await page.waitForSelector('.ad-season-steps li', { timeout: 4000 }).catch(() => {});
  say('Reklamy › Sezóny: graf týdnů, události a náhled plánu s kroky nahoru i dolů',
    sloupcu === 53 && await page.locator('.ad-season').count() === 4
      && await page.locator('.ad-season-steps li.up').count() === 3 && await page.locator('.ad-season-steps li.down').count() === 1,
    `${sloupcu} sloupců`);
  say('  u naplánované události jde plán zrušit', await page.locator('.ad-season', { hasText: 'Vánoce' }).locator('button', { hasText: 'Zrušit plán' }).count() === 1);
  await page.screenshot({ path: path.join(SHOTS, 'reklamy-sezony-plan.png') });
  await page.locator('.ad-tabs button', { hasText: 'Nastavení' }).click();
  say('Reklamy › Nastavení: sekce Sklik s tokenem jako heslo',
    await page.locator('.ad-sklik input[type="password"]').count() === 1);
  await page.locator('.ad-meta button', { hasText: 'Změnit účet' }).click();
  await page.waitForSelector('.ad-meta-accounts .ad-account', { timeout: 4000 }).catch(() => {});
  say('Reklamy › Nastavení: Meta s tokenem jako heslo a výběrem reklamního účtu',
    await page.locator('.ad-meta input[type="password"]').count() === 1 && await page.locator('.ad-meta-accounts .ad-account').count() === 2);
  await page.locator('.ad-meta').scrollIntoViewIfNeeded();
  await page.screenshot({ path: path.join(SHOTS, 'reklamy-meta.png') });
  say('  autopilot je zamčený a ukazuje, kolik chybí do odemčení',
    await page.locator('.ad-autopilot input[type="radio"]:disabled').count() === 1 && await page.locator('.ad-unlock-row').count() === 3);
  await page.locator('.ad-autopilot').scrollIntoViewIfNeeded();
  await page.screenshot({ path: path.join(SHOTS, 'reklamy-autopilot.png') });
  await page.close();
}

/* ---------- Texty na webu: odznaky u dopravců ---------- */

/*
 * Patrik (18. 12.): odznak k dopravcům v košíku („garance doručení do
 * Vánoc"), víc odznaků, výběr dopravců — a mobile-first. Náhled v okně
 * musí ukázat řádky dopravy v šířce telefonu s odznakem pod názvem.
 */
{
  const page = await open('texty');
  await page.locator('.wt-head-right .tab', { hasText: 'Dopravci' }).click();
  await page.waitForTimeout(300);
  say('Texty na webu › Dopravci: odznak v seznamu s dopravci',
    await page.locator('.wt-row', { hasText: 'Vánoce 2026' }).count() === 1
      && await page.locator('.wt-row .wt-chips em', { hasText: 'Zásilkovna Z-Box' }).count() === 1);
  await page.locator('.wt-row', { hasText: 'Vánoce 2026' }).click();
  await page.waitForTimeout(400);
  const nahled = await page.evaluate(() => {
    const f = document.querySelector('.wt-promo-nahled iframe');
    const d = f && f.contentDocument;
    return d ? { odznaku: d.querySelectorAll('.q-sbadge').length, radku: d.querySelectorAll('tr').length,
      sirka: f.getBoundingClientRect().width, posun: d.documentElement.scrollWidth <= d.documentElement.clientWidth } : null;
  });
  say('  náhled v šířce telefonu: 3 dopravci s odznakem + 1 bez, bez posunu do boku',
    nahled && nahled.odznaku === 3 && nahled.radku === 4 && nahled.sirka === 360 && nahled.posun, JSON.stringify(nahled));
  const zaskrtnuto = await page.locator('.wt-carrier.on').count();
  say('  zaškrtnutí dopravci odpovídají odznaku', zaskrtnuto === 3, zaskrtnuto);
  await page.locator('.wt-carrier', { hasText: 'Balíkovna' }).locator('input').check();
  await page.locator('.wt-modal .wt-foot .btn.primary', { hasText: 'Uložit a vystavit' }).click();
  await page.waitForTimeout(300);
  const ulozeno = await page.evaluate(() => (window.__calls || []).filter(one => one[0] === 'webtexts:saveBadge').pop()?.[1] ?? null);
  say('  uložení pošle odznak s přidanou Balíkovnou', ulozeno && ulozeno.carriers.includes('11') && ulozeno.carriers.length === 4,
    JSON.stringify(ulozeno && ulozeno.carriers));
  await page.locator('.wt-row', { hasText: 'Vánoce 2026' }).click();
  await page.waitForTimeout(300);
  await page.screenshot({ path: path.join(SHOTS, 'texty-dopravci.png') });
  await page.close();
}

/* ---------- Texty na webu: odkazy v jiných trzích a hlídka ---------- */

/*
 * Patrik (19. 11.): při překladu se v liště s odkazy nedohledaly adresy
 * stránek v jazykové mutaci — slovenský web posílal na český. Adresa se
 * teď dohledává z české stránky a uložení hlídá, co chybí.
 */
{
  const page = await open('texty');
  await page.locator('.wt-row', { hasText: 'Black Friday' }).first().click();
  await page.waitForTimeout(400);
  const pred = await page.evaluate(() => [...document.querySelectorAll('.wt-href-chip')].map(one => one.textContent.trim()));
  say('u odkazu je vidět, že slovenská a anglická adresa chybí', pred.join(' ').includes('SK chybí') && pred.join(' ').includes('EN chybí'),
    pred.join(' · '));
  say('  a nad uložením svítí upozornění', await page.locator('.wt-modal .bn-langwarn').isVisible());

  await page.locator('.wt-modal .wt-foot .btn.primary', { hasText: 'Uložit a vystavit' }).click();
  await page.waitForTimeout(250);
  const hlidka = await page.evaluate(() => ({
    okno: !!document.querySelector('.wt-modal .bn-guard'),
    adresa: [...document.querySelectorAll('.bn-guard-list li')].some(li => /adresa/.test(li.textContent) && /SK a EN/.test(li.textContent)),
    ulozeno: (window.__calls || []).some(one => one[0] === 'webtexts:save')
  }));
  say('uložení se zastaví a vyjmenuje chybějící adresy', hlidka.okno && hlidka.adresa && !hlidka.ulozeno, JSON.stringify(hlidka));
  await page.screenshot({ path: path.join(SHOTS, 'texty-hlidka.png') });
  await page.locator('.bn-guard-btns button', { hasText: 'Doplnit a uložit' }).click();
  await page.waitForTimeout(800);
  const potom = await page.evaluate(() => {
    const calls = window.__calls || [];
    const save = calls.filter(one => one[0] === 'webtexts:save').pop();
    const odkaz = save?.[1]?.links?.items?.[0];
    return {
      dohledano: calls.some(one => one[0] === 'webtexts:href' && /black-friday/.test(one[1])),
      sk: odkaz?.href?.sk ?? '', en: odkaz?.href?.en ?? '', text: odkaz?.text?.sk ?? ''
    };
  });
  say('„Doplnit a uložit" dohledá adresy podle české stránky a uloží je',
    potom.dohledano && potom.sk === 'https://www.quentino.sk/cierny-piatok' && potom.en.includes('wearquentino.com'),
    JSON.stringify(potom));
  say('  a přeloží i text odkazu', potom.text.startsWith('[sk]'), potom.text);
  /* Patrik (30. 11.): „možnost duplikovat kampaně" — kopie se otevře jako nová změna se stejnými texty */
  await page.locator('.wt-row', { hasText: 'Black Friday' }).first().click();
  await page.waitForTimeout(300);
  await page.locator('.wt-modal .wt-foot .btn', { hasText: 'Duplikovat' }).click();
  await page.waitForTimeout(300);
  const kopie = await page.evaluate(() => ({
    nazev: document.querySelector('.wt-when input')?.value ?? '',
    smazat: [...document.querySelectorAll('.wt-modal .wt-foot .btn')].some(one => /Smazat/.test(one.textContent)),
    odkazu: document.querySelectorAll('.wt-href-chip').length
  }));
  say('změna jde duplikovat: kopie se stejnými texty, zatím neuložená', /Black Friday.*\(kopie\)/.test(kopie.nazev) && !kopie.smazat && kopie.odkazu > 0,
    JSON.stringify(kopie));

  /*
   * Akční box (Patrik, 30. 11.): vyplní se v okně, náhled v šířce telefonu
   * ukáže totéž, co e-shop. Pak se zkusí skutečný skript na stránce, která
   * má stavbu produktu z quentino.cz (box o doručení, formulář s cenou).
   */
  await page.locator('.wt-area', { hasText: 'Akční box u produktu' }).locator('input[type="checkbox"]').first().check();
  await page.waitForTimeout(200);
  const promoOblast = page.locator('.wt-area', { hasText: 'Akční box u produktu' });
  await promoOblast.locator('.pk-seg-btn', { hasText: 'Black Friday' }).click();
  await promoOblast.locator('.wt-field', { hasText: 'Nadpis' }).locator('input').fill('Sleva 20 % na všechny kšandy');
  await promoOblast.locator('.wt-field', { hasText: 'Slevový kód' }).locator('input').fill('BLACK20');
  await page.waitForTimeout(300);
  const nahledBoxu = await page.evaluate(() => {
    const f = document.querySelector('.wt-promo-nahled iframe');
    const d = f?.contentDocument;
    return {
      sirka: f?.getBoundingClientRect().width ?? 0,
      nadpis: d?.querySelector('.q-promo-title')?.textContent ?? '',
      kod: d?.querySelector('.q-promo-code b')?.textContent ?? '',
      odpocet: d?.querySelectorAll('.q-promo-count i').length ?? 0,
      pozadi: d ? getComputedStyle(d.querySelector('.q-promo')).backgroundColor : ''
    };
  });
  say('akční box: náhled v šířce telefonu s nadpisem, kódem a odpočtem do konce změny',
    Math.round(nahledBoxu.sirka) === 360 && /20 %/.test(nahledBoxu.nadpis) && nahledBoxu.kod === 'BLACK20' && nahledBoxu.odpocet >= 3
      && nahledBoxu.pozadi === 'rgb(17, 17, 17)', JSON.stringify(nahledBoxu));
  await promoOblast.screenshot({ path: path.join(SHOTS, 'texty-akcni-box.png') });

  {
    const require3 = createRequire(import.meta.url);
    const skript = require3('../dist/ptdist/main/webscript.js').headScript({ url: 'https://plan.invalid/t.json', ttl: 300 });
    const ted = Date.now();
    const planWeb = { v: 1, plans: [{ id: 'bf', fromMs: ted - 60000, toMs: ted + 2 * 86400000 + 3600000, promo: {
      on: true, bg: '#111111', fg: '#ffffff', accent: '#ffd400', border: '#111111', icon: '🖤',
      badge: { cz: 'Black Friday', sk: '', en: '' }, title: { cz: 'Sleva 20 % na všechny kšandy', sk: 'Zľava 20 %', en: '' },
      text: { cz: 'Zadej kód v košíku, **doprava zdarma**.', sk: '', en: '' }, code: { cz: 'BLACK20', sk: 'BLACK20SK', en: '' },
      countdown: 'end', countToMs: ted + 2 * 86400000 + 3600000, countLabel: { cz: 'Akce končí za', sk: '', en: '' },
      linkText: { cz: 'Všechny slevy', sk: '', en: '' }, linkHref: { cz: '/black-friday', sk: '', en: '' },
      align: 'center', deco: '❄️⭐', decoOpacity: 0.3, decoMotion: 'fall' } }] };
    const stranka = `<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1">
      <script>localStorage.setItem("quentino-texty-1", JSON.stringify({ at: Date.now(), data: ${JSON.stringify(planWeb)} }));</script>
      ${skript}</head><body style="margin:0;padding:16px;font-family:sans-serif">
      <div class="pd-shrt-desc" style="background:#ececec;padding:14px">PŘEDPOKLÁDANÝ STAV DORUČENÍ: ✅ Expedice: ihned</div>
      <form id="frm-productForm" style="background:#ececec;padding:14px;margin-top:16px;text-align:center"><strong>1 249 Kč</strong><br><button type="button">Do košíku</button></form>
      </body></html>`;
    const web = await page.context().browser().newPage();
    await web.setViewportSize({ width: 390, height: 844 });
    for (const [domena, jazyk] of [['www.quentino.cz', 'cz'], ['www.quentino.sk', 'sk']]) {
      await web.route(`https://${domena}/**`, route => route.fulfill({ contentType: 'text/html; charset=utf-8', body: stranka }));
      await web.goto(`https://${domena}/p/ksandy`);
      await web.waitForTimeout(600);
      const box = await web.evaluate(() => {
        const b = document.getElementById('q-promo');
        return {
          mezi: !!b && b.previousElementSibling?.className === 'pd-shrt-desc' && b.nextElementSibling?.id === 'frm-productForm',
          nadpis: b?.querySelector('.q-promo-title')?.textContent ?? '',
          kod: b?.querySelector('.q-promo-code b')?.textContent ?? '',
          tucne: b?.querySelector('.q-promo-text strong')?.textContent ?? '',
          dlazdic: [...(b?.querySelectorAll('.q-promo-count i') ?? [])].filter(one => one.style.display !== 'none').length,
          dny: b?.querySelector('.q-promo-count i b')?.textContent ?? '',
          odkaz: b?.querySelector('.q-promo-link')?.getAttribute('href') ?? '',
          vyskaKodu: Math.round(b?.querySelector('.q-promo-code')?.getBoundingClientRect().height ?? 0),
          sirka: Math.round(b?.getBoundingClientRect().width ?? 0)
        };
      });
      if (jazyk === 'cz') {
        say('akční box na e-shopu: mezi doručením a cenou, nadpis, kód, tučné, odpočet od dnů, odkaz',
          box.mezi && /20 %/.test(box.nadpis) && box.kod === 'BLACK20' && box.tucne === 'doprava zdarma' && box.dlazdic === 4
            && box.dny === '2' && box.odkaz === '/black-friday', JSON.stringify(box));
        say('  mobil: přes celou šířku, kód jde trefit palcem (≥ 48 bodů)', box.sirka >= 350 && box.vyskaKodu >= 48, `${box.sirka} × kód ${box.vyskaKodu}`);
        await web.locator('.q-promo-code').click();
        await web.waitForTimeout(150);
        say('  ťuknutí na kód ho zkopíruje a řekne to', /Zkopírováno/.test(await web.locator('.q-promo-code span').textContent()));
        await web.screenshot({ path: path.join(SHOTS, 'texty-akcni-box-web.png') });
        /* Rozložení (Patrik, 1. 12.: „zabírá to moc prostoru"): úsporné a pruh jsou nižší, kód a čas v řádku */
        const vysky = {};
        for (const layout of ['plne', 'kompakt', 'pruh']) {
          planWeb.plans[0].promo.layout = layout;
          const jina = stranka.replace(/localStorage\.setItem\("quentino-texty-1", JSON\.stringify\(\{ at: Date\.now\(\), data: .*?\}\)\);/s,
            `localStorage.setItem("quentino-texty-1", JSON.stringify({ at: Date.now(), data: ${JSON.stringify(planWeb)} }));`);
          await web.route(`https://${domena}/**`, route => route.fulfill({ contentType: 'text/html; charset=utf-8', body: jina }));
          await web.goto(`https://${domena}/p/ksandy-${layout}`);
          await web.waitForTimeout(400);
          vysky[layout] = await web.evaluate(() => {
            const b = document.getElementById('q-promo');
            const kod = b?.querySelector('.q-promo-code')?.getBoundingClientRect();
            const cas = b?.querySelector('.q-promo-cas');
            const nadpis = b?.querySelector('.q-promo-title')?.getBoundingClientRect();
            const box = b?.getBoundingClientRect();
            const deco = b?.querySelector('.q-promo-deco');
            return {
              stred: !!nadpis && !!box && Math.abs((nadpis.left + nadpis.right) / 2 - (box.left + box.right) / 2) < 30,
              vlocek: deco ? deco.querySelectorAll('span').length : 0,
              pada: !!deco && getComputedStyle(deco.querySelector('span')).animationName === 'qpPad',
              pruhlednost: deco ? getComputedStyle(deco).opacity : '',
              v: Math.round(b?.getBoundingClientRect().height ?? 0),
              kodV: Math.round(kod?.height ?? 0),
              cas: cas && getComputedStyle(cas).display !== 'none' ? cas.textContent : '',
              text: !!b?.querySelector('.q-promo-text') && getComputedStyle(b.querySelector('.q-promo-text')).display !== 'none'
            };
          });
          await web.locator('#q-promo').screenshot({ path: path.join(SHOTS, `texty-akcni-box-${layout}.png`) });
        }
        say('  rozložení: úsporné a pruh jsou nižší, čas jedním řádkem, kód pořád jde trefit (≥ 40 bodů)',
          vysky.kompakt.v < vysky.plne.v * 0.75 && vysky.pruh.v < vysky.kompakt.v && /^\d+d \d\dh \d\dm \d\ds$/.test(vysky.kompakt.cas)
            && !vysky.pruh.text && vysky.pruh.kodV >= 40 && vysky.kompakt.kodV >= 40,
          JSON.stringify(vysky));
        say('  na střed, padající emoji v pozadí s nastavenou průhledností',
          vysky.kompakt.stred && vysky.plne.stred && vysky.kompakt.vlocek === 16 && vysky.kompakt.pada && vysky.kompakt.pruhlednost === '0.3',
          JSON.stringify(vysky.kompakt));
        planWeb.plans[0].promo.layout = 'plne';
      } else {
        say('  slovenský web: slovenský nadpis i kód, chybějící text padá na češtinu',
          box.nadpis.includes('Zľava 20 %') && box.kod === 'BLACK20SK' && box.tucne === 'doprava zdarma', JSON.stringify(box));
      }
    }
    await web.close();
  }
  await page.close();
}

/* ---------- Nápověda: panel s postupy a ukázka na obrazovce ---------- */

{
  const page = await open('produkty');
  await page.locator('[aria-label="Nápověda"]').first().click();
  await page.waitForTimeout(400);
  const panel = await page.evaluate(() => {
    const box = document.querySelector('.hp-panel')?.getBoundingClientRect();
    return {
      nadpis: document.querySelector('.hp-head h2')?.textContent ?? '',
      sirka: Math.round(box?.width ?? 0), okno: window.innerWidth,
      oblasti: document.querySelectorAll('.hp-area').length,
      kroky: document.querySelectorAll('.hp-guide.open .hp-steps li').length,
      ukazat: document.querySelectorAll('.hp-guide.open .hp-show').length,
      tlacitka: document.querySelectorAll('.hp-guide.open .hp-ui').length
    };
  });
  say('otazník otevře nápovědu k modulu', panel.nadpis === 'Produkty a překlady', panel.nadpis);
  say('  panel nechá modul vidět vedle sebe', panel.sirka > 300 && panel.sirka < panel.okno * 0.5,
    `${panel.sirka} z ${panel.okno} px`);
  say('  je v něm mapa okna a očíslovaný postup', panel.oblasti >= 4 && panel.kroky >= 5,
    `${panel.oblasti} oblastí, ${panel.kroky} kroků`);
  say('  tlačítka v textu jsou vidět jako tlačítka', panel.tlacitka >= 4, `${panel.tlacitka}`);
  say('  kroky umí ukázat místo v okně', panel.ukazat >= 3, `${panel.ukazat}× Ukázat`);
  await page.screenshot({ path: path.join(SHOTS, 'napoveda-preklady.png') });
  await page.locator('.hp-guide.open .hp-show').first().click();
  await page.waitForTimeout(400);
  const spot = await page.evaluate(() => {
    const ring = document.querySelector('.hp-spot')?.getBoundingClientRect();
    const btn = document.querySelector('.pt-feedbtn')?.getBoundingClientRect();
    const panel = document.querySelector('.hp-panel').getBoundingClientRect();
    return ring && btn ? {
      dx: Math.abs(ring.left - btn.left), dy: Math.abs(ring.top - btn.top),
      // Tlačítko je vpravo nahoře — pod panelem. Panel musí uhnout, jinak by ukázka nebyla vidět.
      volno: panel.left > btn.right
    } : null;
  });
  say('„Ukázat" orámuje tlačítko, o kterém krok mluví', !!spot && spot.dx < 12 && spot.dy < 12, JSON.stringify(spot));
  say('  a panel nápovědy mu uhne z cesty', !!spot?.volno);
  await page.screenshot({ path: path.join(SHOTS, 'napoveda-ukazat.png') });
  /* Přepnutí tématu */
  await page.locator('.hp-pick').selectOption('banners');
  await page.waitForTimeout(200);
  say('  téma jde přepnout na jiný modul',
    (await page.locator('.hp-head h2').textContent()) === 'Bannery');
  await page.keyboard.press('Escape');
  await page.waitForTimeout(150);
  say('  Esc nápovědu zavře', (await page.locator('.hp-panel').count()) === 0);
  await page.close();
}

/* ---------- Překlady: co je z paměti a živý náhled ---------- */

/*
 * Co přišlo z paměti odstavců, se podbarvuje přes `CSS.highlights` — ne
 * značkou v HTML, která by se při ruční opravě uložila do popisu. Z kódu
 * se nepozná, jestli se podbarvení opravdu najde v textu; tady se měří,
 * kolik rozsahů prohlížeč dostal a že v HTML pole žádná značka navíc není.
 */
{
  const page = await open('produkty');
  await page.locator('.pt-row').first().click();
  await page.waitForSelector('.pt-cell .pt-chip.memory', { timeout: 4000 }).catch(() => undefined);
  await page.waitForTimeout(400);
  const pamet = await page.evaluate(() => {
    const reg = window.CSS?.highlights?.get('qt-pamet');
    const ranges = reg ? [...reg].map(range => range.toString()) : [];
    return {
      stitky: [...document.querySelectorAll('.pt-chip.memory')].map(one => one.textContent.trim()),
      ranges,
      vHtml: [...document.querySelectorAll('[contenteditable]')].some(one => /<mark|qt-pamet/.test(one.innerHTML)),
      podbarvene: document.querySelectorAll('.pt-input.from-memory').length
    };
  });
  say('u pole z paměti je štítek', pamet.stitky.includes('z paměti') && pamet.stitky.some(t => /z paměti: 2×/.test(t)),
    pamet.stitky.join(' · '));
  say('  věty z paměti jsou v náhledu podbarvené',
    pamet.ranges.includes('Vyrobené ručne v našej dielni v Česku.') && pamet.ranges.includes('Gumu neprať v práčke.'),
    pamet.ranges.join(' | '));
  say('  a do HTML popisu se nic nevložilo', !pamet.vHtml);
  say('  pole bez HTML z paměti je podbarvené celé', pamet.podbarvene === 1, `${pamet.podbarvene}`);
  const dlouhy = page.locator('.pt-frow', { hasText: 'Dlouhý popis' }).first();
  await dlouhy.scrollIntoViewIfNeeded();
  await dlouhy.screenshot({ path: path.join(SHOTS, 'preklady-zvyrazneni.png') });

  /*
   * Průběh: pruh podle napsaného textu, rozpracovaný produkt s poli po
   * jazycích a s tím, na co se čeká, a hotové produkty jako odkazy.
   */
  await page.evaluate(() => {
    const ted = Date.now();
    const pole = (lang, field, status, extra = {}) => ({ lang, field, status, expected: 600, written: 0, ...extra });
    window.__emit('ptrans:progress', { running: true, done: 3, total: 12, failed: 0, etaSeconds: 134,
      secondsPerUnit: 9, label: '', errors: [], bar: 0.37,
      products: { done: 2, total: 6 }, fields: { done: 11, total: 24 }, speed: { wait: 4, cps: 85 }, lanes: 2,
      current: [
        { code: 'PSSK120BR2', title: 'Bordó pánské široké kšandy s černou pravou kůží', phase: 'writing',
          since: ted - 9000, received: 1240, fields: [
            pole('sk', 'title', 'done', { expected: 45, written: 45, preview: 'Bordó pánske široké traky s čiernou pravou kožou' }),
            pole('sk', 'short', 'memory', { expected: 0 }),
            pole('sk', 'long', 'writing', { written: 270, fromMemory: 3, patterned: 1 }),
            pole('sk', 'seo_title', 'waiting'),
            pole('en', 'title', 'done', { expected: 45, written: 45 }),
            pole('en', 'short', 'memory', { expected: 0 }),
            pole('en', 'long', 'waiting'),
            pole('en', 'seo_title', 'waiting')
          ] },
        { code: 'MZU01', title: 'Bordó manžetové knoflíčky', phase: 'limit', note: 'API je přetížené',
          since: ted - 2000, until: ted + 8000, received: 0, fields: [
            pole('sk', 'title', 'waiting'), pole('sk', 'long', 'waiting')
          ] }
      ] });
    window.__emit('ptrans:product', { code: 'PKT23', title: 'Bordó pánská kravata BULDOČCI', ok: true, reused: 1,
      sentences: 6, patterned: 2 });
    window.__emit('ptrans:product', { code: 'DKJL02P', title: 'Tmavě fialová dětská kravata', ok: false, reused: 0,
      failed: ['en:long'] });
  });
  await page.waitForTimeout(300);
  const zive = await page.evaluate(() => ({
    souhrn: document.querySelector('.pt-progress-text')?.textContent ?? '',
    karty: [...document.querySelectorAll('.pt-act')].map(one => ({
      faze: one.querySelector('.pt-act-phase')?.textContent ?? '',
      pole: [...one.querySelectorAll('.pt-act-field')].map(f => `${f.className.split(' ').pop()}:${f.textContent}`),
      posledni: one.querySelector('.pt-act-last')?.textContent ?? ''
    })),
    hotove: [...document.querySelectorAll('.pt-done')].map(one => one.textContent.trim())
  }));
  say('průběh říká produkty, pole a zbývající čas', /2 z 6 produktů/.test(zive.souhrn) && /11 z 24 polí/.test(zive.souhrn)
    && /zbývá asi 2 min/.test(zive.souhrn), zive.souhrn);
  say('  rozpracovaný produkt ukazuje pole po jazycích',
    zive.karty[0]?.pole.some(t => t.startsWith('writing:') && /45 %/.test(t) && /\+3 z paměti/.test(t))
    && zive.karty[0]?.pole.some(t => t.startsWith('memory:')) && zive.karty[0]?.pole.some(t => t.startsWith('done:')),
    (zive.karty[0]?.pole ?? []).join(' | ').slice(0, 160));
  say('  co právě dělá model, s počtem napsaných znaků', /model píše · 1\s?240 znaků/.test(zive.karty[0]?.faze ?? ''),
    zive.karty[0]?.faze);
  say('  a na co se čeká, s odpočtem', /API je přetížené — zkusí to znovu za (8|7) s/.test(zive.karty[1]?.faze ?? ''),
    zive.karty[1]?.faze);
  say('  i ukázka toho, co už je hotové', /Bordó pánske široké traky/.test(zive.karty[0]?.posledni ?? ''),
    zive.karty[0]?.posledni);
  say('  a hotové produkty jsou hned odkazem nad seznamem',
    zive.hotove.length === 2 && /dětská/.test(zive.hotove[0])
    && /BULDOČCI.*1 pole \+ 6 vět z paměti.*2 věty podle vzoru/.test(zive.hotove[1]), zive.hotove.join(' · '));
  await page.screenshot({ path: path.join(SHOTS, 'preklady-pamet.png') });

  /* Odhad před spuštěním: z délky textu a paměti, ne „sekund na produkt" */
  await page.evaluate(() => window.__emit('ptrans:progress', { running: false, done: 0, total: 0, failed: 0,
    etaSeconds: 0, secondsPerUnit: 9, label: '', errors: [], bar: 1, current: [] }));
  await page.locator('button', { hasText: 'Přeložit produkt' }).first().click();
  await page.waitForSelector('.pt-estimate', { timeout: 3000 }).catch(() => undefined);
  await page.waitForTimeout(300);
  const odhad = await page.evaluate(() => document.querySelector('.pt-estimate')?.textContent ?? '');
  say('před spuštěním: kolik polí, kolik z paměti a jak dlouho', /24 polí u 6 produktů/.test(odhad)
    // 158 s překladu + 31× doplnění češtiny po (4 s + 200 znaků / 85 za s)
    && /7 z paměti bez modelu/.test(odhad) && /~5 min 5\d s/.test(odhad) && /85 znaků/.test(odhad), odhad.slice(0, 200));
  await page.locator('.pt-estimate').screenshot({ path: path.join(SHOTS, 'preklady-odhad.png') }).catch(() => undefined);
  await page.close();
}

/* ---------- AI Přehled: hlavní čísla, události, žádné díry ---------- */

/*
 * Přehled je jediné okno, kde se čte víc čísel než vět, a taky jediné, kde
 * se rozvržení pozná až na snímku. Hlídá se to, co se z kódu nevidí: že
 * dlaždice nesou jedno číslo a upřesnění mají v bublině, že je v něm karta
 * událostí, a že karty vedle sebe nenechávají prázdné sloupce.
 */
{
  const page = await open('prehled');
  const stav = await page.evaluate(() => {
    const tiles = [...document.querySelectorAll('.dg-tile')].map(one => ({
      label: one.querySelector('.dg-tile-label')?.textContent?.trim() ?? '',
      value: one.querySelector('.dg-tile-value')?.textContent?.trim() ?? '',
      tip: one.getAttribute('data-tip') ?? '',
      // Kolik řádků drobným písmem pod číslem — víc než jeden se nedá přečíst
      subs: one.querySelectorAll('.dg-tile-sub').length
    }));
    /*
     * Karty v jednom řádku mřížky. Hlídá se poměr nejvyšší ku nejnižší:
     * dvojnásobek ještě vypadá jako sloupec s víc řádky, trojnásobek už
     * jako díra vedle krátké karty. Přesně to se stalo, když karta „Sítě"
     * vyrostla přes celou obrazovku vedle pětiřádkových „Stavů".
     */
    const grids = [...document.querySelectorAll('.dg-grid')].map(one => {
      const deti = [...one.children].map(d => Math.round(d.getBoundingClientRect().height))
        .filter(h => h > 20);
      return { deti, pomer: deti.length ? Math.max(...deti) / Math.min(...deti) : 1 };
    });
    // Sezóny: tři karty vedle sebe, ne tři odstavce pod sebou
    const sezony = [...document.querySelectorAll('.dg-season')]
      .map(one => Math.round(one.getBoundingClientRect().top));
    // Čísla v kartě musí začínat na stejné svislici, jinak se pruhy rozjedou
    // Karty s vnořenými kartami se přeskakují — tam mají pruhy svislic víc
    // právem, každá vnořená karta má svoji
    const cisla = [...document.querySelectorAll('.dg-card')]
      .filter(card => !card.querySelector('.dg-card'))
      .map(card => {
      const kraje = [...card.querySelectorAll('.dg-bar-track')]
        .map(one => Math.round(one.getBoundingClientRect().left));
      return { kde: card.querySelector('.dg-card-head')?.textContent?.trim().slice(0, 24) ?? '?',
        ruznych: kraje.length > 1 ? new Set(kraje).size : 1 };
    });
    return {
      tiles,
      grids,
      sezony,
      krive: cisla.filter(one => one.ruznych > 1),
      novyden: !!document.querySelector('.dg-newday'),
      rady: {
        sloupce: document.querySelectorAll('.dg-advice-col').length,
        body: document.querySelectorAll('.dg-advice-item').length,
        kroky: document.querySelectorAll('.dg-advice-todo').length
      },
      verdikty: document.querySelectorAll('.dg-verdict').length,
      udalosti: document.querySelectorAll('.dg-ev').length,
      // Prázdné místo pod kartou v mřížce: rozdíl výšky mřížky a nejvyšší karty
      vyska: [...document.querySelectorAll('.dg-grid')].map(one => {
        const deti = [...one.children].map(d => d.getBoundingClientRect().height);
        return Math.round(one.getBoundingClientRect().height - Math.max(0, ...deti));
      })
    };
  });
  say('dlaždice nesou jedno číslo', stav.tiles.length === 4 && stav.tiles.every(one => one.subs <= 1),
    stav.tiles.map(one => `${one.label}: ${one.value}`).join(' | '));
  say('  a upřesnění mají v bublině', stav.tiles.every(one => one.tip.length > 10));
  say('karta událostí je v přehledu', stav.udalosti >= 2, `${stav.udalosti} řádků`);
  /*
   * Co z toho plyne. Kvůli téhle kartě se přehled otevírá: musí mít všechny
   * tři sloupce a u každého bodu krok, co udělat. Bez kroku je to jen hezky
   * napsané konstatování.
   */
  say('přehled radí, co s tím', stav.rady.sloupce === 3 && stav.rady.body >= 3 && stav.rady.kroky >= 3,
    `${stav.rady.sloupce} sloupce, ${stav.rady.body} bodů, ${stav.rady.kroky} kroků`);
  say('  a u čísel je slovo místo přemýšlení', stav.verdikty >= 3, `${stav.verdikty} verdiktů`);
  /*
   * Karty v řádku mají srovnatelnou výšku. Rozvržení díry neřeší — řeší je
   * obsah: každá karta ukazuje nejvýš šest řádků a zbytek shrne do věty.
   * Když se poměr rozejde, je to tím, že některá karta zase roste bez
   * stropu, a v mřížce po ní zůstane prázdné místo.
   */
  say('karty v řádku mají srovnatelnou výšku',
    stav.grids.length > 0 && stav.grids.every(one => one.pomer <= 2.2),
    stav.grids.map(one => `${one.deti.join('/')} → ${one.pomer.toFixed(1)}×`).join(' · '));
  // Tři sezóny vedle sebe: stejná horní hrana, ne tři odstavce pod sebou
  say('sezóny jsou tři karty vedle sebe',
    stav.sezony.length === 3 && new Set(stav.sezony).size === 1,
    `${stav.sezony.length} karet, hran ${new Set(stav.sezony).size}`);
  say('pruhy v kartě začínají pod sebou', stav.krive.length === 0,
    stav.krive.map(one => `${one.kde}: ${one.ruznych} svislic`).join(', '));
  // Nový den se nabízí tlačítkem, negeneruje se sám
  say('nabídne sestavit dnešní přehled', stav.novyden);

  const body = await page.$('.dg-body');
  for (const [i, frac] of [[1, 0], [2, 0.45], [3, 0.9]]) {
    await page.evaluate(f => {
      const el = document.querySelector('.dg-body');
      if (el) el.scrollTop = el.scrollHeight * f;
    }, frac);
    await page.waitForTimeout(350);
    await page.screenshot({ path: path.join(SHOTS, `okno-prehled-${i}.png`) });
  }
  void body;

  // Sezóny zvlášť — je to ta část, kterou má smysl posoudit okem
  await page.evaluate(() => {
    document.querySelector('.dg-seasons')?.scrollIntoView({ block: 'center' });
  });
  await page.waitForTimeout(300);
  await page.screenshot({ path: path.join(SHOTS, 'okno-prehled-sezony.png') });

  /*
   * Bublina po najetí. Hlídá se, že se otevře **nad** kurzorem: dole
   * zakrývala právě ten řádek, na který se přecházelo dál.
   */
  const bublina = await page.evaluate(async () => {
    const row = [...document.querySelectorAll('.dg-bar-row')].find(one => one.querySelector('.dg-pop'));
    if (!row) return null;
    row.scrollIntoView({ block: 'center' });
    await new Promise(r => setTimeout(r, 200));
    const rect = row.getBoundingClientRect();
    row.dispatchEvent(new MouseEvent('mouseover', { bubbles: true,
      clientX: rect.left + 40, clientY: rect.top + rect.height / 2 }));
    await new Promise(r => setTimeout(r, 120));
    const pop = row.querySelector('.dg-pop');
    const kde = pop ? pop.getBoundingClientRect() : null;
    return kde ? { nad: kde.bottom <= rect.top + 2, radek: Math.round(rect.top) } : null;
  });
  say('vysvětlení v tabulce se otevírá nahoru', !!bublina?.nad,
    bublina ? `řádek na ${bublina.radek}px` : 'bublina nenalezena');

  // A bublina od dlaždic taky — ta se kreslí až po prodlevě, přes vrstvu
  const tip = await page.evaluate(async () => {
    const tile = document.querySelector('.dg-tile[data-tip]');
    if (!tile) return null;
    tile.scrollIntoView({ block: 'center' });
    await new Promise(r => setTimeout(r, 200));
    const rect = tile.getBoundingClientRect();
    const y = rect.top + rect.height / 2;
    tile.dispatchEvent(new MouseEvent('mouseover', { bubbles: true,
      clientX: rect.left + 30, clientY: y }));
    await new Promise(r => setTimeout(r, 600));
    const layer = document.querySelector('.tip-layer');
    if (!layer) return null;
    const kde = layer.getBoundingClientRect();
    return { nad: kde.bottom <= y, sirka: Math.round(kde.width), vyska: Math.round(kde.height) };
  });
  /*
   * Události z hlavičky. Zapisuje se do nich ve chvíli, kdy se člověk dívá
   * na čísla nahoře — karta je někde uprostřed okna, takže se kvůli zápisu
   * rolovalo dolů a zpátky.
   */
  await page.click('.modal-head .icon-btn[data-tip^="Události"]');
  await page.waitForTimeout(400);
  const dialog = await page.evaluate(() => {
    const boxes = [...document.querySelectorAll('.overlay .modal')];
    const last = boxes[boxes.length - 1];
    return {
      kolik: boxes.length,
      nadpis: last?.querySelector('.modal-head')?.textContent?.trim() ?? '',
      formular: !!last?.querySelector('.dg-ev-form'),
      radky: last?.querySelectorAll('.dg-ev').length ?? 0
    };
  });
  say('události jdou otevřít z hlavičky', dialog.kolik === 2 && dialog.nadpis.includes('Události')
    && dialog.formular && dialog.radky >= 2,
    `${dialog.nadpis} · formulář ${dialog.formular ? 'ano' : 'ne'} · ${dialog.radky} řádků`);
  await page.screenshot({ path: path.join(SHOTS, 'okno-prehled-udalosti.png') });
  await page.keyboard.press('Escape');
  await page.evaluate(() => {
    const boxes = [...document.querySelectorAll('.overlay')];
    boxes[boxes.length - 1]?.dispatchEvent(new MouseEvent('mousedown', { bubbles: true }));
  });
  await page.waitForTimeout(200);

  say('bublina u dlaždice je nad kurzorem a drží rozměr',
    !!tip?.nad && (tip?.sirka ?? 999) <= 330 && (tip?.vyska ?? 999) <= 175,
    tip ? `${tip.sirka}×${tip.vyska} px` : 'bublina nenalezena');
  await page.screenshot({ path: path.join(SHOTS, 'okno-prehled-bublina.png') });
  await page.close();
}

/* ---------- sociální sítě ve vlastním okně ---------- */

{
  const page = await open('socialni');
  const stav = await page.evaluate(() => ({
    app: document.querySelectorAll('#root > .ig-app').length,
    // V okně nástroje se prostory nepřepínají, zůstává jen nabídka Funkcí
    tabs: [...document.querySelectorAll('.ig-switch > button')].map(b => b.textContent?.trim() ?? ''),
    panel: document.querySelectorAll('.ig-app .sidebar').length
  }));
  say('okno sociálních sítí se vykreslí', stav.app === 1 && stav.panel === 1,
    `app ${stav.app}, panel ${stav.panel}`);
  /*
   * V okně nástroje není přepínač vůbec: pošta ani chat v něm nejsou a
   * celé menu nástrojů uvnitř okna jednoho nástroje nedává smysl. Kdo
   * chce jiný nástroj, přepne okno.
   */
  say('  a nemá v sobě přepínač prostorů ani nabídku nástrojů',
    stav.tabs.length === 0, stav.tabs.join(' | ') || 'žádný');
  await page.screenshot({ path: path.join(SHOTS, 'okno-socialni.png') });

  /*
   * Příspěvky — plán i rozdělaná práce v jednom. Dřív to byly dvě
   * obrazovky a rozdíl mezi nimi byl jen technický: v plánu příspěvky
   * bez textů, mezi rozdělanými ty s texty. Hledalo se na dvou místech
   * a příspěvek mezi nimi beze slova přeskakoval.
   */
  await page.locator('.side-item', { hasText: 'Příspěvky' }).click();
  await page.waitForTimeout(600);
  const prispevky = await page.evaluate(() => {
    const karty = [...document.querySelectorAll('.igd-card')];
    return {
      karet: karty.length,
      tydnu: document.querySelectorAll('.ig-plan-week').length,
      // Návrh od aplikace se čte jinak pozorně než vlastní příspěvek
      puvody: [...document.querySelectorAll('.igd-origin')].map(one => one.textContent.trim()),
      // Kolik trhů má text — číslem, ne počítáním barevných teček
      trhy: [...document.querySelectorAll('.igd-trhy')].map(one => one.textContent.trim()),
      filtry: [...document.querySelectorAll('.igd-filters .tab:not(.igd-lang-tab)')]
        .map(one => one.textContent.trim()),
      jazyky: document.querySelectorAll('.igd-filters .igd-lang-tab').length,
      snimku: document.querySelectorAll('.igd-thumb').length,
      bezFotek: document.querySelectorAll('.igd-nomedia').length,
      varovani: [...document.querySelectorAll('.igd-warn')].map(one => one.textContent.trim()),
      zamcene: [...document.querySelectorAll('.igd-approve input')].filter(one => one.disabled).length,
      odsouhlasene: document.querySelectorAll('.igd-card.ok').length,
      tazeni: karty.filter(one => one.getAttribute('draggable') === 'true').length,
      smazat: document.querySelectorAll('.igd-btns .icon-btn.danger').length
    };
  });
  say('příspěvky jsou plán i rozdělaná práce v jednom seznamu',
    prispevky.karet === 4 && prispevky.tydnu >= 2,
    `${prispevky.karet} karet v ${prispevky.tydnu} skupinách`);
  say('  je poznat, co navrhla aplikace a co jsem psal sám',
    prispevky.puvody.includes('návrh') && prispevky.puvody.includes('ruční'),
    prispevky.puvody.join(' · '));
  say('  a u každého, kolik trhů už má text',
    prispevky.trhy.length === 4 && /\d+ \/ \d+ trhů/.test(prispevky.trhy[0]),
    prispevky.trhy.join(' | '));
  say('  filtr říká, kolik čeho zbývá',
    prispevky.filtry.length === 5 && /Chybí fotky\s*\d/.test(prispevky.filtry[1]),
    prispevky.filtry.join(' · '));
  say('  a text jde přepnout na jiný trh', prispevky.jazyky >= 3, `${prispevky.jazyky} voleb`);
  say('  karta vypadá jako budoucí příspěvek',
    prispevky.snimku >= 3 && prispevky.bezFotek === 2,
    `${prispevky.snimku} náhledů, ${prispevky.bezFotek}× nápad na focení`);
  say('  a co se nestíhá, se řekne přímo na kartě',
    prispevky.varovani.length === 3, prispevky.varovani.join(' | '));
  say('  bez fotky nejde odsouhlasit', prispevky.zamcene === 2, `${prispevky.zamcene}×`);
  say('  odsouhlasený je poznat bez čtení', prispevky.odsouhlasene === 1,
    `${prispevky.odsouhlasene}×`);
  say('  příspěvky s termínem jdou přetáhnout', prispevky.tazeni === 4, `${prispevky.tazeni}×`);
  say('  a jde je smazat', prispevky.smazat === 4, `${prispevky.smazat}×`);

  /* Filtrování podle toho, co zbývá — fotí se dávkou (ve vzorových datech 4 příspěvky, 2 bez fotek) */
  await page.locator('.igd-filters .tab', { hasText: 'Chybí fotky' }).click();
  await page.waitForTimeout(300);
  const jenBezFotek = await page.evaluate(() => document.querySelectorAll('.igd-card').length);
  say('  filtr opravdu filtruje', jenBezFotek === 2, `${jenBezFotek} karta`);
  await page.locator('.igd-filters .tab', { hasText: 'Vše' }).click();
  await page.waitForTimeout(300);
  await page.screenshot({ path: path.join(SHOTS, 'okno-social-prispevky.png') });

  await page.locator('.ig-plan-actions .btn.primary', { hasText: 'Navrhnout měsíc' }).click();
  await page.waitForTimeout(700);
  const navrh = await page.evaluate(() => ({
    karet: document.querySelectorAll('.ig-plan-card').length,
    // Návrh se ukazuje před uložením, ať se dá vyhodit, co se nehodí
    zahodit: !!document.querySelector('.ig-plan-proposal .btn.ghost'),
    text: (document.querySelector('.ig-plan-card .ig-plan-body p')?.textContent ?? '').slice(0, 60)
  }));
  say('  návrh se ukáže dřív, než se uloží',
    navrh.karet === 2 && navrh.zahodit, `${navrh.karet} návrhů`);
  say('  a text je hotový k vložení, ne osnova', navrh.text.length > 25, navrh.text);
  await page.screenshot({ path: path.join(SHOTS, 'okno-social-plan.png') });

  /*
   * Jeden příspěvek na vyžádání — bez plánování celého měsíce.
   * Přání je nepovinné: bez něj si téma vybere sám.
   */
  await page.locator('.ig-plan-actions .btn.ghost', { hasText: 'Jeden příspěvek' }).click();
  await page.waitForTimeout(400);
  const prani = await page.evaluate(() => ({
    policko: !!document.querySelector('.igd-wish input'),
    text: (document.querySelector('.igd-wish input')?.getAttribute('placeholder') ?? '')
  }));
  say('  a jde si říct o jeden příspěvek na teď',
    prani.policko && /kravata/i.test(prani.text), prani.text.slice(0, 50));
  await page.screenshot({ path: path.join(SHOTS, 'okno-social-navrh.png') });

  /* ---------- střih videa s titulky ---------- */

  /*
   * Do střihu se vchází z příspěvku, od médií — je to jeden ze způsobů,
   * jak k příspěvku přidat obraz, ne samostatný nástroj v nabídce.
   */
  await page.locator('.igd-btns .btn.ghost', { hasText: 'Otevřít' }).first().click();
  await page.waitForTimeout(600);
  const vstup = await page.evaluate(() => ({
    tlacitko: [...document.querySelectorAll('.ig-video-vstup button')].map(b => b.textContent.trim()),
    uMedii: !!document.querySelector('.ig-card .ig-video-vstup')
  }));
  say('do střihu videa se vchází od médií příspěvku',
    vstup.tlacitko.some(t => /Video s titulky/.test(t)) && vstup.uMedii,
    vstup.tlacitko.join(' | ') || 'není');

  await page.locator('.ig-video-vstup button').first().click();
  await page.waitForTimeout(900);

  const strih = await page.evaluate(() => {
    const cisla = [...document.querySelectorAll('.qv-krok .qv-cislo')].map(n => n.textContent.trim());
    const nazvy = [...document.querySelectorAll('.qv-krok h3')].map(n => n.textContent.trim());
    const klipy = [...document.querySelectorAll('.qv-klip')].map(k => ({
      nazev: (k.querySelector('b')?.textContent ?? '').trim(),
      delka: (k.querySelector('.desc')?.textContent ?? '').trim(),
      znelka: k.className.includes('znelka'),
      tazitelny: k.getAttribute('draggable') === 'true'
    }));
    const bloky = [...document.querySelectorAll('.qv-blok')].map(b => ({
      left: Math.round(parseFloat(b.style.left)),
      width: Math.round(parseFloat(b.style.width)),
      prolnuti: !!b.querySelector('.qv-prolnuti')
    }));
    const pasky = [...document.querySelectorAll('.qv-tit')].map(t => ({
      left: Math.round(parseFloat(t.style.left)),
      text: (t.querySelector('span')?.textContent ?? '').trim(),
      uchopy: t.querySelectorAll('.qv-uchop').length,
      pozice: t.className.replace('qv-tit', '').trim()
    }));
    return {
      cisla, nazvy, klipy, bloky, pasky,
      prechody: [...document.querySelectorAll('.qv-prechod em')].map(e => e.textContent.trim()),
      radky: document.querySelectorAll('.qv-tit-radek').length,
      styly: [...document.querySelectorAll('.qv-tit-vzhled select')].length,
      jazyky: [...document.querySelectorAll('.qv-jazyk')].map(b => b.textContent.replace(/\s+/g, ' ').trim()),
      pomer: (document.querySelector('.qv-obal')?.className ?? ''),
      video: !!document.querySelector('.qv-obal video'),
      platno: !!document.querySelector('canvas.qv-titulky'),
      zvukVolby: [...document.querySelectorAll('.qv-volba')].map(b => b.textContent.trim()),
      trhy: [...document.querySelectorAll('.qv-trh')].map(t => t.textContent.replace(/\s+/g, ' ').trim()),
      celkem: (document.querySelector('.qv-top-t .desc')?.textContent ?? '').trim()
    };
  });

  say('střih videa má pět kroky pod sebou, nic v druhé záložce',
    strih.cisla.join('') === '12345', `${strih.cisla.join('')} — ${strih.nazvy.join(' · ')}`);
  say('  záběry jsou v pásu za sebou a jde je přetáhnout',
    strih.klipy.length === 3 && strih.klipy.every(k => k.tazitelny),
    strih.klipy.map(k => `${k.nazev} ${k.delka}`).join(' | '));
  say('  znělka je poznat od vlastního záběru',
    strih.klipy.filter(k => k.znelka).length === 1,
    `${strih.klipy.filter(k => k.znelka).length}×`);
  say('  přechod se nastavuje na spoji, kde je',
    strih.prechody.length === 2, strih.prechody.join(' · '));
  /*
   * Klíčová věc na celé obrazovce: časová osa musí ukázat, že se přechod
   * s oběma záběry **překrývá** — jinak nikdo nepochopí, proč je video
   * kratší než součet záběrů.
   */
  say('  časová osa ukazuje i prolnutí, ne jen bloky za sebou',
    strih.bloky.length === 3 && strih.bloky.filter(b => b.prolnuti).length === 2,
    strih.bloky.map(b => `${b.left}%+${b.width}%${b.prolnuti ? ' (prolnutí)' : ''}`).join(' '));
  say('  a druhý záběr začíná dřív, než první skončí',
    strih.bloky[1].left < strih.bloky[0].left + strih.bloky[0].width,
    `${strih.bloky[1].left} % vs ${strih.bloky[0].left + strih.bloky[0].width} %`);
  say('  titulky jsou v ose pásky, které jde táhnout i roztahovat',
    strih.pasky.length === 3 && strih.pasky.every(t => t.uchopy === 2),
    strih.pasky.map(t => `${t.text} @${t.left}%`).join(' | '));
  say('  a pásky v různých výškách podle toho, kde titulek v obraze je',
    new Set(strih.pasky.map(t => t.pozice)).size >= 2,
    strih.pasky.map(t => t.pozice).join(' · '));
  say('  náhled je ve poměru, který se vykreslí',
    /pomer-9-16/.test(strih.pomer) && strih.video && strih.platno, strih.pomer);
  say('  u každého titulku se dá vybrat styl i umístění',
    strih.radky === 3 && strih.styly === 6, `${strih.radky} řádků, ${strih.styly} voleb`);
  /* A doladit jeden titulek zvlášť, aniž by se měnil styl ostatních */
  await page.locator('.qv-tit-btns .icon-btn').nth(1).click();
  // Panel se rozbaluje až po překreslení seznamu — krátké čekání dělalo
  // zkoušku občas vrtkavou
  await page.waitForTimeout(600);
  const vic = await page.evaluate(() => ({
    poli: [...document.querySelectorAll('.qv-tit-vic label')].map(l => l.textContent.trim().split(/\s{2,}|\n/)[0]),
    zpet: !!document.querySelector('.qv-tit-vic .btn'),
    pisma: [...document.querySelectorAll('.qv-tit-vic select')].length
  }));
  say('  a jeden titulek jde doladit zvlášť — velikost, barva, posun, zarovnání i písmo',
    vic.poli.length === 6 && vic.zpet && vic.pisma === 3, vic.poli.join(' · '));
  await page.locator('.qv-tit-btns .icon-btn').nth(1).click();

  /* Písmo pro celý projekt, včetně vlastního nahraného */
  const pismo = await page.evaluate(() => ({
    nabidka: [...document.querySelectorAll('.qv-pismo select option')].map(o => o.textContent.trim()),
    nahrat: [...document.querySelectorAll('.qv-pismo .btn')].map(b => b.textContent.trim())
  }));
  say('  písmo titulků jde vybrat ze systémových i nahrát vlastní',
    pismo.nabidka.length === 5 && pismo.nahrat.some(t => /Nahrát vlastní/.test(t)),
    pismo.nabidka.join(' · '));
  say('  jazyk titulků se přepíná a je vidět, kolik je přeloženo',
    strih.jazyky.length === 3 && /zdroj/.test(strih.jazyky[0]) && /\d\s*\/\s*\d/.test(strih.jazyky[1]),
    strih.jazyky.join(' | '));
  say('  zvuk jde pro trh vzít z videa, z vlastního souboru, nebo vypnout',
    strih.zvukVolby.length === 3, strih.zvukVolby.join(' · '));
  say('  a u trhů stojí, co se s nimi stane',
    strih.trhy.length === 3 && strih.trhy.some(t => /titulků/.test(t)), strih.trhy.join(' | '));
  say('  v hlavičce je délka i počet záběrů',
    /záběry/.test(strih.celkem) && /titulky|titulek/.test(strih.celkem), strih.celkem);
  await page.screenshot({ path: path.join(SHOTS, 'okno-social-video.png') });

  /* Titulek se nakreslí i na plátno — je to totéž kreslení, které se vypaluje */
  await page.locator('.qv-tit-btns .icon-btn').first().click();
  await page.waitForTimeout(500);
  const nakresleno = await page.evaluate(() => {
    const c = document.querySelector('canvas.qv-titulky');
    if (!c) return { ok: false };
    const ctx = c.getContext('2d');
    const data = ctx.getImageData(0, 0, c.width, c.height).data;
    let nenulove = 0;
    for (let i = 3; i < data.length; i += 4) if (data[i] > 20) nenulove++;
    return { ok: true, pixelu: nenulove, celkem: data.length / 4 };
  });
  /*
   * Prázdné plátno by znamenalo, že náhled titulek nekreslí — a pak by se
   * styl ladil naslepo a poznalo by se to až na hotovém videu.
   */
  say('  titulek se v náhledu opravdu nakreslí',
    nakresleno.ok && nakresleno.pixelu > 200,
    `${nakresleno.pixelu} z ${nakresleno.celkem} pixelů`);

  /*
   * Náhled musí zůstat vidět i po sjetí k titulkům.
   *
   * Je to jediné místo, kde je vidět, jak titulek vypadá — psát text
   * a nevidět ho znamená ladit naslepo. Drží se `position: sticky`,
   * což ale potřebuje, aby rolovala sama obrazovka, ne okno nad ní.
   */
  {
    const predtim = await page.evaluate(() => {
      const r = document.querySelector('.qv-rail').getBoundingClientRect();
      const k = document.querySelectorAll('.qv-krok')[1].getBoundingClientRect();
      return { rail: Math.round(r.top), krok: Math.round(k.top) };
    });
    await page.evaluate(() => { document.querySelector('.qv').scrollTop = 700; });
    await page.waitForTimeout(350);
    const potom = await page.evaluate(() => {
      const r = document.querySelector('.qv-rail').getBoundingClientRect();
      const k = document.querySelectorAll('.qv-krok')[1].getBoundingClientRect();
      return { rail: Math.round(r.top), krok: Math.round(k.top), posun: document.querySelector('.qv').scrollTop };
    });
    say('  náhled zůstane vidět i po sjetí k titulkům',
      potom.posun > 100 && Math.abs(potom.rail - predtim.rail) < 12 && predtim.krok - potom.krok > 100,
      `posun ${potom.posun}, náhled ${predtim.rail}→${potom.rail}, krok ${predtim.krok}→${potom.krok}`);
    await page.evaluate(() => { document.querySelector('.qv').scrollTop = 0; });
    await page.waitForTimeout(250);
  }

  /*
   * Snímky z videa.
   *
   * Vytahuje je okno z téhož souboru, který přehrává. Dřív se pomocný
   * přehrávač zakládal odpojený od stránky a s `preload="metadata"` —
   * první snímek se tím nedekódoval, `loadeddata` nepřišlo a u pásků
   * i u konců střihu pořád stálo „načítám snímek…". Zkouška proto
   * nečeká na vzhled, ale na opravdu vytažené obrázky.
   */
  await page.waitForTimeout(2500);
  const snimky = await page.evaluate(() => ({
    vOse: document.querySelectorAll('.qv-osa .qv-snimky img').length,
    naPolich: [...document.querySelectorAll('.qv-konec-snimek img')].length,
    cekaji: document.querySelectorAll('.qv-konec-prazdno').length
  }));
  say('  snímky z videa se opravdu vytáhnou',
    snimky.vOse > 0, `v ose ${snimky.vOse}, u konců střihu ${snimky.naPolich}`);

  /* Přejíždění po ose ukazuje, co v tom místě je */
  const osaBox = await page.locator('.qv-osa').boundingBox();
  await page.mouse.move(osaBox.x + osaBox.width * 0.6, osaBox.y + 20);
  await page.waitForTimeout(250);
  const najeto = await page.evaluate(() => {
    const n = document.querySelector('.qv-najeto');
    return { je: !!n, cas: (n?.querySelector('b')?.textContent ?? '').trim(), obrazek: !!n?.querySelector('img') };
  });
  say('  při přejíždění po ose je vidět snímek i čas',
    najeto.je && /\d/.test(najeto.cas), `${najeto.cas}${najeto.obrazek ? ' se snímkem' : ' bez snímku'}`);

  /*
   * Mezery mezi slovy v titulku.
   *
   * Vypsat v seznamu písem emoji rodiny vypadá neškodně — jenže prohlížeč
   * z nich pak vezme i obyčejné znaky, a mezera z emoji písma zabírá celý
   * čtverec. V titulku to dělalo nesmyslně velké mezery mezi slovy a kdo
   * to nezná, hledá chybu v textu. Měří se proto poměr mezery k písmenu,
   * ne vzhled.
   */
  const mezery = await page.evaluate(() => {
    const c = document.createElement('canvas').getContext('2d');
    c.font = '700 44px Montserrat, system-ui, sans-serif';
    const mezera = c.measureText(' ').width;
    const pismeno = c.measureText('n').width;
    return { mezera, pismeno, pomer: mezera / pismeno };
  });
  say('  mezera v titulku je mezera, ne čtverec z emoji písma',
    mezery.pomer > 0.1 && mezery.pomer < 0.7,
    `mezera ${mezery.mezera.toFixed(1)} px, písmeno ${mezery.pismeno.toFixed(1)} px`);

  /*
   * Volby přechodu patří pod pás, ne do vyskakovací nabídky nad ním.
   * Pás se při víc záběrech posouvá a nabídku ořízl — po klepnutí na
   * spoj se pak nestalo nic viditelného.
   */
  await page.locator('.qv-prechod').first().click();
  await page.waitForTimeout(300);
  const nabidka = await page.evaluate(() => {
    const panel = document.querySelector('.qv-krok .qv-strih');
    const r = panel?.getBoundingClientRect();
    const pas = document.querySelector('.qv-pas')?.getBoundingClientRect();
    return {
      voleb: document.querySelectorAll('.qv-prechod-volba').length,
      popisky: [...document.querySelectorAll('.qv-prechod-volba span')].map(s => s.textContent.trim()).slice(0, 2),
      podPasem: !!r && !!pas && r.top >= pas.bottom - 2,
      videt: !!r && r.height > 40 && r.width > 200,
      delka: !!document.querySelector('.qv-prechod-delka')
    };
  });
  say('  přechody se vybírají s popisem, ne podle názvu filtru',
    nabidka.voleb === 7 && nabidka.popisky.every(p => p.length > 15),
    `${nabidka.voleb} voleb: ${nabidka.popisky.join(' | ')}`);
  say('  a nabídka stojí pod pásem, takže ji posuvný pás neořízne',
    nabidka.podPasem && nabidka.videt, `pod pásem: ${nabidka.podPasem}, vidět: ${nabidka.videt}`);
  say('  u přechodu jde nastavit i délka', nabidka.delka);
  await page.screenshot({ path: path.join(SHOTS, 'okno-social-video-prechod.png') });

  /*
   * Prostříhání: jeden pás se dvěma úchyty nad celým zdrojem. Dva
   * nezávislé posuvníky se nedaly přečíst a šel u nich nastavit konec
   * před začátkem.
   */
  await page.locator('.qv-klip').first().click();
  await page.waitForTimeout(400);
  const prostrih = await page.evaluate(() => {
    const vybrano = document.querySelector('.qv-vystrizek-vybrano');
    const uchopy = [...document.querySelectorAll('.qv-vystrizek-uchop')];
    const karta = document.querySelector('.qv-klip');
    const nazev = karta?.querySelector('b')?.getBoundingClientRect();
    const kos = karta?.querySelector('.icon-btn')?.getBoundingClientRect();
    return {
      uchopu: uchopy.length,
      vybrano: !!vybrano && parseFloat(vybrano.style.width) > 0,
      rozdelit: [...document.querySelectorAll('.qv-konce .btn')].map(b => b.textContent.trim()),
      konce: [...document.querySelectorAll('.qv-konec-popis')].map(e => e.textContent.trim()),
      mimo: document.querySelectorAll('.qv-vystrizek-mimo').length,
      vyrez: [...document.querySelectorAll('.qv-vyrez label')].map(l => l.textContent.trim().split(/\s/)[0]),
      // Název souboru se nesmí překrývat s košem — na dlouhých názvech se to stalo
      kolize: !!nazev && !!kos && nazev.right > kos.left && nazev.top < kos.bottom && nazev.bottom > kos.top
    };
  });
  say('  výstřižek má dva úchyty nad celým zdrojem',
    prostrih.uchopu === 2 && prostrih.vybrano, `${prostrih.uchopu} úchyty`);
  say('  záběr jde rozdělit v místě přehrávače',
    prostrih.rozdelit.some(t => /Rozdělit/.test(t)), prostrih.rozdelit.join(' · '));
  /*
   * Snímky v místech střihu. Posouvat úchyt podle čísel znamená hádat,
   * čím záběr začne a skončí — na obrázku je to vidět.
   */
  say('  a u obou konců i uprostřed je vidět snímek',
    prostrih.konce.length === 3 && /Začíná na/.test(prostrih.konce[0]),
    prostrih.konce.join(' · '));
  say('  co se ze zdroje vyhodí, je ztlumené', prostrih.mimo === 2, `${prostrih.mimo} části`);
  /* A ty snímky se opravdu dotáhnou, ne že u nich zůstane „načítám" */
  await page.waitForTimeout(2200);
  const konceHotove = await page.evaluate(() => ({
    obrazku: document.querySelectorAll('.qv-konec-snimek img').length,
    ceka: document.querySelectorAll('.qv-konec-prazdno').length
  }));
  say('  a snímky u konců střihu se dotáhnou',
    konceHotove.obrazku >= 2, `${konceHotove.obrazku} snímků, ${konceHotove.ceka} čeká`);

  /*
   * Klepnutí na titulek přesune náhled na něj. Bez toho se text psal
   * naslepo: v náhledu stál jiný okamžik videa.
   */
  await page.locator('.qv-tit-radek').nth(2).click();
  await page.waitForTimeout(400);
  const poKliku = await page.evaluate(() => ({
    cas: (document.querySelector('.qv-cas')?.textContent ?? '').trim(),
    zvyraznen: document.querySelectorAll('.qv-tit-radek.nyni').length
  }));
  say('  klepnutí na titulek přesune náhled na něj',
    poKliku.zvyraznen === 1, `${poKliku.cas}, zvýrazněných ${poKliku.zvyraznen}`);
  say('  a dá se přiblížit i posunout výřez',
    prostrih.vyrez.length === 3, prostrih.vyrez.join(' · '));
  say('  název souboru se nepřekrývá s košem', !prostrih.kolize);
  await page.screenshot({ path: path.join(SHOTS, 'okno-social-video-prostrih.png') });

  /*
   * Překlad se nabízí tam, kde chybí — u přepnutého trhu, ne v hlavičce
   * kroku. Právě ve chvíli, kdy člověk vidí prázdná pole, má tlačítko
   * smysl; nahoře u nadpisu ho hledal jinde.
   */
  await page.locator('.qv-jazyk', { hasText: 'DE' }).click();
  await page.waitForTimeout(400);
  const chybejici = await page.evaluate(() => {
    const stav = document.querySelector('.qv-jazyk-stav');
    return {
      text: (stav?.textContent ?? '').replace(/\s+/g, ' ').trim(),
      tlacitka: [...(stav?.querySelectorAll('.btn') ?? [])].map(b => b.textContent.trim()),
      varovne: !!stav && !stav.className.includes('ok')
    };
  });
  say('  u trhu bez překladu stojí, co se stane, a hned u toho překlad',
    chybejici.varovne && /vypálí se (místo nich )?CS/.test(chybejici.text)
      && chybejici.tlacitka.some(t => /Přeložit do DE/.test(t)),
    `${chybejici.text.slice(0, 70)} → ${chybejici.tlacitka.join(' | ')}`);

  await page.locator('.qv-jazyk-stav .btn', { hasText: 'Přeložit' }).first().click();
  await page.waitForTimeout(800);
  const poPrekladu = await page.evaluate(() =>
    [...document.querySelectorAll('.qv-jazyk')].map(b => b.textContent.replace(/\s+/g, ' ').trim()));
  say('  po překladu mají trhy všechny titulky',
    poPrekladu.length === 3 && poPrekladu.slice(1).every(t => /(\d+) \/ \1/.test(t)),
    poPrekladu.join(' | '));

  /* Měřítko a jména pásů — bez nich byla osa dva pruhy bez čísel */
  const osa = await page.evaluate(() => ({
    znacky: document.querySelectorAll('.qv-stupnice i').length,
    jmena: [...document.querySelectorAll('.qv-osa-jmena span')].map(e => e.textContent.trim()),
    hlava: (document.querySelector('.qv-hlava b')?.textContent ?? '').trim(),
    prechodVOse: [...document.querySelectorAll('.qv-prolnuti b')].map(e => e.textContent.trim())
  }));
  say('  časová osa má měřítko, jména pásů i čas u hlavy',
    osa.znacky >= 4 && osa.jmena.join('·') === 'Záběry·Titulky' && /\d/.test(osa.hlava),
    `${osa.znacky} značek, hlava ${osa.hlava}`);
  say('  a u překryvu stojí, který přechod to je',
    osa.prechodVOse.length === 2, osa.prechodVOse.join(' · '));

  /*
   * Nic v editoru nesmí polykat kliknutí.
   *
   * Tohle je zkouška za jednu konkrétní chybu: snímek pod kurzorem si
   * nad osou bral místo zápornou mezerou, takže nad hlavičkou osy ležel
   * sedmdesát pixelů vysoký neviditelný pás. Tlačítko „Titulek tady"
   * bylo vidět, nebylo zakázané, a přesto se titulek nedal přidat —
   * kliknutí došlo do toho pásu. Z kódu se to nepozná a na snímku taky
   * ne; pozná se to jedině tím, že se u každého ovládacího prvku zeptám,
   * co je na jeho středu doopravdy navrchu.
   */
  {
    const projdi = () => page.evaluate(() => {
      const out = [];
      for (const el of document.querySelectorAll('.qv button, .qv select, .qv input, .qv textarea')) {
        const r = el.getBoundingClientRect();
        if (r.width < 2 || r.height < 2) continue;
        if (r.bottom < 4 || r.top > innerHeight - 4) continue;
        const hit = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
        if (!hit || el === hit || el.contains(hit) || hit.contains(el)) continue;
        /*
         * Lepivá hlavička a hlášky jsou v právu: pod hlavičku obsah při
         * rolování zajet má a hláška se za chvíli sama ztratí. Chyba je
         * jen to, co ovládání zakrývá **natrvalo a neviditelně**.
         */
        if (hit.closest('.qv-top, .toast-wrap')) continue;
        const co = (el.textContent || el.getAttribute('title') || el.tagName).trim().slice(0, 28);
        out.push(`${co} ← ${hit.className || hit.tagName}`);
      }
      return out;
    });
    const vyska = await page.evaluate(() => document.querySelector('.qv').scrollHeight);
    const zakryte = new Set();
    for (let y = 0; y < vyska; y += 400) {
      await page.evaluate(t => { document.querySelector('.qv').scrollTop = t; }, y);
      await page.waitForTimeout(220);
      for (const one of await projdi()) zakryte.add(one);
    }
    await page.evaluate(() => { document.querySelector('.qv').scrollTop = 0; });
    await page.waitForTimeout(250);
    say('  nic v editoru nepolyká kliknutí',
      zakryte.size === 0,
      zakryte.size ? [...zakryte].join(' | ') : 'prošlo celé okno');
  }

  /*
   * A pak to hlavní, k čemu se sem chodí: přidat titulek a napsat do něj.
   * Dřív se kontrolovalo jen to, že už existující titulky jdou táhnout a
   * doladit — že **vznikne nový**, nekontroloval nikdo.
   */
  {
    const pred = await page.evaluate(() => document.querySelectorAll('.qv-tit-radek').length);
    await page.locator('.qv-osa-hlava button', { hasText: 'Titulek tady' }).click();
    await page.waitForTimeout(700);
    const po = await page.evaluate(() => document.querySelectorAll('.qv-tit-radek').length);
    say('  titulek jde přidat tlačítkem v hlavičce osy', po === pred + 1, `${pred} → ${po}`);

    /*
     * Prázdný řádek se hledá podle `value`, ne podle textu v HTML —
     * textarea nemá hodnotu v obsahu, takže `hasText` by minul.
     */
    const prazdny = await page.evaluate(() =>
      [...document.querySelectorAll('.qv-tit-radek')]
        .findIndex(r => !(r.querySelector('textarea')?.value ?? 'x')));
    if (prazdny >= 0) {
      await page.locator('.qv-tit-radek').nth(prazdny).locator('textarea').fill('Nový titulek z ruky');
      await page.waitForTimeout(700);
    }
    const vose = await page.evaluate(() =>
      [...document.querySelectorAll('.qv-tit span')].map(s => s.textContent.trim()));
    say('  a text se do něj dá hned napsat — a je vidět v ose',
      vose.includes('Nový titulek z ruky'), vose.join(' | ').slice(0, 90));

    /* Uklidit po sobě, ať další zkoušky vidí stejný projekt jako dosud */
    const kam = await page.evaluate(() =>
      [...document.querySelectorAll('.qv-tit-radek')]
        .findIndex(r => r.querySelector('textarea')?.value === 'Nový titulek z ruky'));
    if (kam >= 0) {
      await page.locator('.qv-tit-radek').nth(kam).locator('.icon-btn.danger').click();
      await page.waitForTimeout(500);
    }
    const zbylo = await page.evaluate(() => document.querySelectorAll('.qv-tit-radek').length);
    say('  a smazat jedním tlačítkem', zbylo === pred, `zbylo ${zbylo}`);
  }

  /* Náhled jde zvětšit — na malém se titulky ladí špatně */
  const velikosti = await page.evaluate(() =>
    [...document.querySelectorAll('.qv-zvetseni button')].map(b => b.textContent.trim()));
  say('  náhled jde zvětšit i zmenšit', velikosti.join('') === 'SML', velikosti.join(' '));
  await page.locator('.qv-zvetseni button', { hasText: 'L' }).click();
  await page.waitForTimeout(300);
  const vetsi = await page.evaluate(() => (document.querySelector('.qv-obal')?.className ?? ''));
  say('  a volba se opravdu projeví', /vel-l/.test(vetsi), vetsi);
  await page.locator('.qv-zvetseni button', { hasText: 'M' }).click();

  /* Vykreslení: postup se hlásí průběžně, jinak to vypadá zaseknutě */
  await page.locator('.qv-konec button.primary').click();
  await page.waitForTimeout(1200);
  const poVykresleni = await page.evaluate(() => ({
    hotovo: [...document.querySelectorAll('.qv-hotovo')].map(e => e.textContent.trim()),
    zpet: [...document.querySelectorAll('.qv-konec button')].map(b => b.textContent.trim())
  }));
  say('  po vykreslení je u trhu vidět, že je hotovo',
    poVykresleni.hotovo.length === 3, poVykresleni.hotovo.join(' · '));
  say('  a cesta zpátky do příspěvku říká, co tam čeká',
    poVykresleni.zpet.some(t => /přiložen/.test(t)), poVykresleni.zpet.join(' | '));
  /*
   * Hotové video musí jít dostat z aplikace ven i bez publikování —
   * do e-shopu, do newsletteru, nebo jen na ukázku. Bez toho by se
   * hledalo v datech aplikace, kam nikdo nevidí.
   */
  const stazeni = await page.evaluate(() => ({
    uTrhu: [...document.querySelectorAll('.qv-hotovo-radek .btn')].map(b => b.textContent.trim()),
    slozka: document.querySelectorAll('.qv-hotovo-radek .icon-btn').length,
    hromadne: [...document.querySelectorAll('.qv-konec .btn')].map(b => b.textContent.trim())
  }));
  say('  hotové video jde uložit do počítače bez publikování',
    stazeni.uTrhu.length === 3 && stazeni.uTrhu.every(t => /Uložit/.test(t)),
    stazeni.uTrhu.join(' · ') || 'není');
  say('  a všechna naráz jedním tlačítkem',
    stazeni.hromadne.some(t => /Uložit .* do počítače/.test(t)), stazeni.hromadne.join(' | '));
  say('  u každého jde i ukázat ve složce', stazeni.slozka === 3, `${stazeni.slozka}×`);
  await page.screenshot({ path: path.join(SHOTS, 'okno-social-video-hotovo.png') });

  /* Samolepka, hudba a závěrečné video na počítači */
  await page.locator('.qv-osa-hlava .btn', { hasText: 'Samolepka' }).click();
  await page.locator('.vg-emoji button').nth(3).click();
  await page.waitForTimeout(300);
  say('samolepka je v ose i na obraze', await page.locator('.qv-vrstva-nalepky .qv-tit.on').count() === 1 && await page.locator('.vv-ramecek').count() === 1);
  {
    const r = await page.locator('.vv-ramecek').boundingBox();
    if (r) {
      const x = r.x + r.width / 2; const y = r.y + r.height / 2;
      await page.mouse.move(x, y); await page.mouse.down(); await page.mouse.move(x + 15, y + 30, { steps: 4 }); await page.mouse.move(x + 40, y + 60, { steps: 5 }); await page.mouse.up();
      await page.waitForTimeout(200);
      const q = await page.locator('.vv-ramecek').boundingBox();
      say('  a myší se posune', !!q && Math.abs(q.x - r.x - 40) < 4 && Math.abs(q.y - r.y - 60) < 4, JSON.stringify([r, q]));
    }
  }
  await page.screenshot({ path: path.join(SHOTS, 'okno-social-video-samolepka.png') });
  await page.locator('.vg-skladba .btn').first().click();
  say('hudba jde vybrat a ztišit', await page.locator('.vg-hraje').count() === 1 && await page.locator('.vg-hladina').count() >= 2);
  await page.locator('.vg-hraje').scrollIntoViewIfNeeded();
  await page.screenshot({ path: path.join(SHOTS, 'okno-social-video-hudba.png') });
  await page.locator('.qv-akce .btn', { hasText: 'konec' }).scrollIntoViewIfNeeded();
  if (!await page.locator('.vg-konce').count()) await page.locator('.qv-akce .btn', { hasText: 'konec' }).click();
  await page.waitForTimeout(400);
  await page.screenshot({ path: path.join(SHOTS, 'okno-social-video-konec.png') });

  /*
   * A do střihu se musí dát vejít z nabídky, ne jen přes příspěvek —
   * hledal se právě proto, že byl schovaný za „Otevřít" a sekcí médií.
   */
  const vNabidce = await page.evaluate(() =>
    [...document.querySelectorAll('.sidebar .side-item')].map(b => b.textContent.trim()));
  say('  střih videa je i v postranní nabídce',
    vNabidce.some(t => /Video s titulky/.test(t)), vNabidce.join(' · '));
  await page.close();
}

/* ---------- Nastavení: heslo trezoru jde zobrazit ---------- */

{
  /*
   * Patrik (22. 12.): „zapomněl jsem heslo od trezoru". Na Macu, kde je
   * trezor odemčený, se heslo dá ukázat a opsat na další Mac.
   */
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  page.on('pageerror', e => problems.push('trezor: chyba stránky: ' + e.message));
  await page.addInitScript(() => {
    document.addEventListener('DOMContentLoaded', () => { document.documentElement.dataset.form = 'desktop'; document.documentElement.dataset.platform = 'mac'; });
  });
  await page.goto('http://localhost:4324/index.html', { waitUntil: 'load' });
  await page.waitForTimeout(1000);
  await page.locator('.side-item', { hasText: 'Nastavení' }).first().click();
  await page.waitForTimeout(400);
  await page.locator('.tabs .tab', { hasText: 'Sync' }).first().click();
  await page.waitForTimeout(400);
  const pred = await page.evaluate(() => ({
    tlacitko: !!document.querySelector('.vault-card .vault-ukaz'),
    pole: !!document.querySelector('.vault-card .vault-heslo')
  }));
  say('trezor: heslo je schované, u odemčeného trezoru je „Zobrazit heslo"',
    pred.tlacitko && !pred.pole, JSON.stringify(pred));
  await page.locator('.vault-card .vault-ukaz').click();
  await page.waitForTimeout(300);
  const ukazane = await page.evaluate(() => ({
    hodnota: document.querySelector('.vault-card .vault-heslo')?.value ?? '',
    volani: (window.__calls || []).some(one => one[0] === 'vault:reveal')
  }));
  say('  po klepnutí se ukáže heslo uložené na tomhle Macu',
    ukazane.volani && ukazane.hodnota === 'ukazkove-heslo-trezoru', ukazane.hodnota || 'nic');
  await page.screenshot({ path: path.join(SHOTS, 'nastaveni-trezor-heslo.png') });
  await page.locator('.vault-card .vault-skryj').click();
  await page.waitForTimeout(200);
  const skryte = await page.evaluate(() => ({
    pole: !!document.querySelector('.vault-card .vault-heslo'),
    tlacitko: !!document.querySelector('.vault-card .vault-ukaz')
  }));
  say('  a „Skrýt" ho zase schová', !skryte.pole && skryte.tlacitko, JSON.stringify(skryte));
  await page.close();
}

/* ---------- nástroj z nabídky Funkcí se otevře oknem ---------- */

{
  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  page.on('pageerror', e => problems.push('hlavní okno: chyba stránky: ' + e.message));
  page.on('console', m => {
    if (m.type() === 'error' && !/favicon/.test(m.text() + m.location().url)) {
      problems.push('hlavní okno: konzole: ' + m.text());
    }
  });
  await page.addInitScript(() => {
    document.addEventListener('DOMContentLoaded', () => { document.documentElement.dataset.form = 'desktop'; document.documentElement.dataset.platform = 'mac'; });
  });
  await page.goto('http://localhost:4324/index.html', { waitUntil: 'load' });
  await page.waitForTimeout(1000);

  await page.locator('.ig-switch button', { hasText: 'Funkce' }).first().click();
  await page.waitForTimeout(400);
  await page.locator('.ws-menu-item', { hasText: 'Katalog a naskladnění' }).first().click();
  await page.waitForTimeout(600);

  const volani = await page.evaluate(() => (window.__calls || []).filter(one => one[0] === 'tool:open'));
  say('klepnutí v nabídce otevře okno katalogu',
    volani.some(one => one[1] === 'catalog'), JSON.stringify(volani.slice(0, 2)));
  /*
   * A hlavně: pošta zůstane vidět. Právě kvůli tomu okna vznikla — dokud
   * se nástroj kreslil přes celé okno, nedalo se u něj nic vyřizovat.
   */
  say('a pošta zůstane v hlavním okně vidět',
    await page.locator('#root > .overlay').count() === 0);

  /*
   * Bannery jsou v nabídce nové — a nový nástroj je přesně to, u čeho se
   * zapomene doplnit jedno ze tří míst (seznam oken, nabídka, obsah okna).
   * Chybět může kterékoli a projeví se to tím, že klepnutí neudělá nic.
   */
  await page.locator('.ig-switch button', { hasText: 'Funkce' }).first().click();
  await page.waitForTimeout(400);
  await page.locator('.ws-menu-item', { hasText: 'Bannery' }).first().click();
  await page.waitForTimeout(600);
  const doBanneru = await page.evaluate(() =>
    (window.__calls || []).filter(one => one[0] === 'tool:open').map(one => one[1]));
  say('a Bannery se z nabídky otevřou vlastním oknem',
    doBanneru.includes('banners'), doBanneru.join(', '));

  /*
   * Zvýraznění otevřeného okna v nabídce. Seznam posílá hlavní proces
   * událostí — tady se pošle ručně, jako by okno právě vzniklo, a to až
   * nad otevřenou nabídkou: kdyby se poslal před ní, přepsal by ho dotaz,
   * kterým se nabídka při otevření ptá na stav, a zkouška by prošla
   * jenom díky tomu.
   */
  await page.locator('.ig-switch button', { hasText: 'Funkce' }).first().click();
  await page.waitForTimeout(400);
  await page.evaluate(() => window.__emit('tool:windows', ['catalog']));
  await page.waitForTimeout(300);
  const zvyrazneno = await page.locator('.ws-menu-item.on', { hasText: 'Katalog a naskladnění' }).count();
  say('otevřený nástroj je v nabídce zvýrazněný', zvyrazneno === 1, String(zvyrazneno));
  await page.screenshot({ path: path.join(SHOTS, 'okna-nabidka.png') });
  await page.close();
}

/* ---------- Překlady: rozvržení a hlavní akce ---------- */

/*
 * Patrik (18. 11.): sloupec s produkty zbytečně široký, dole moc tlačítek,
 * „primárně by mělo vést k exportu rovnou do administrace" a jasné
 * tlačítko na načtení feedu, které nesmaže neodeslané překlady.
 */
{
  const page = await open('produkty');
  await page.locator('.pt-row').first().click();
  await page.waitForTimeout(500);
  const rozvrzeni = await page.evaluate(() => {
    const list = document.querySelector('.pt-list')?.getBoundingClientRect();
    const detail = document.querySelector('.pt-detail')?.getBoundingClientRect();
    const foot = document.querySelector('.pt-foot');
    const tlacitka = [...(foot?.querySelectorAll(':scope > button, :scope > .dm > button') ?? [])]
      .map(one => one.textContent.trim());
    const hlavni = foot?.querySelector('.btn.primary')?.textContent?.trim() ?? '';
    return {
      seznam: Math.round(list?.width ?? 0), detail: Math.round(detail?.width ?? 0),
      tlacitka, hlavni,
      feed: document.querySelector('.pt-feedbtn')?.textContent?.trim() ?? '',
      feedTip: document.querySelector('.pt-feedbtn')?.getAttribute('data-tip') ?? ''
    };
  });
  say('seznam produktů je užší a detail dostane víc místa',
    rozvrzeni.seznam <= 360 && rozvrzeni.detail >= rozvrzeni.seznam * 2.2,
    `seznam ${rozvrzeni.seznam} px, detail ${rozvrzeni.detail} px`);
  say('  dole jsou nejvýš čtyři volby', rozvrzeni.tlacitka.length <= 4, rozvrzeni.tlacitka.join(' | '));
  say('  hlavní akce je export do administrace', /Exportovat do administrace/.test(rozvrzeni.hlavni), rozvrzeni.hlavni);
  say('  načtení feedu je tlačítko s popiskem a slibuje, že se nic neztratí',
    rozvrzeni.feed.includes('Načíst aktuální feed') && /nic se neztratí/.test(rozvrzeni.feedTip));
  await page.screenshot({ path: path.join(SHOTS, 'preklady-rozvrzeni.png') });

  /*
   * Patrik (19. 11.), snímek: s vybranými produkty „Zrušit výběr (274)"
   * v hlavičce seznamu přetékalo přes název produktu v detailu. Měří se
   * v okně velikosti jeho snímku: nic z hlavičky seznamu ani z řádků
   * nesmí vyčnívat za pravý okraj seznamu.
   */
  await page.setViewportSize({ width: 1232, height: 750 });
  await page.locator('.pt-list-head .pt-check input').check();
  await page.waitForTimeout(300);
  const pretek = await page.evaluate(() => {
    const list = document.querySelector('.pt-list').getBoundingClientRect();
    const ven = [...document.querySelectorAll('.pt-list-head *, .pt-row *, .pt-pager *')]
      .filter(el => el.getBoundingClientRect().width > 0 && el.getBoundingClientRect().right > list.right + 1)
      .map(el => `${el.className || el.tagName}: ${(el.textContent || '').trim().slice(0, 30)}`);
    return { ven, zrusit: !!document.querySelector('.pt-selcount .linkish') };
  });
  say('hlavička seznamu ani řádky nevyčnívají do detailu', pretek.ven.length === 0, pretek.ven.slice(0, 3).join(' | '));
  say('  zrušit výběr je dole u počtu vybraných', pretek.zrusit);
  await page.screenshot({ path: path.join(SHOTS, 'preklady-vybrano.png') });

  /*
   * Hlavička jazyků při rolování (snímek 19. 11.): nad ní zůstával proužek,
   * ve kterém prosvítal odrolovaný text. Mezi horním okrajem seznamu polí
   * a hlavičkou nesmí být vidět nic jiného než hlavička.
   */
  await page.locator('.pt-fields').evaluate(el => { el.scrollTop = 420; });
  await page.waitForTimeout(200);
  const nad = await page.evaluate(() => {
    const box = document.querySelector('.pt-fields').getBoundingClientRect();
    const head = document.querySelector('.pt-cols-head');
    const cizi = [];
    for (let y = box.top + 1; y < head.getBoundingClientRect().bottom - 1; y += 3) {
      for (let x = box.left + 2; x < box.right - 14; x += 40) {
        const el = document.elementFromPoint(x, y);
        if (el && !head.contains(el)) cizi.push(`${Math.round(x)},${Math.round(y)} ${el.className}`);
      }
    }
    return { cizi, horni: Math.round(head.getBoundingClientRect().top - box.top) };
  });
  say('hlavička jazyků při rolování nic nepropouští', nad.cizi.length === 0 && nad.horni <= 0,
    nad.cizi.slice(0, 2).join(' | ') || `od horního okraje ${nad.horni} px`);
  await page.screenshot({ path: path.join(SHOTS, 'preklady-rolovani.png') });
  await page.setViewportSize({ width: 1280, height: 860 });
  await page.locator('.pt-foot .dm > button', { hasText: 'Úpravy vybraných' }).click();
  await page.waitForTimeout(200);
  const nabidka = await page.locator('.dm-pop .dm-item small').count();
  say('  úpravy jsou v nabídce a každá říká, co udělá', nabidka === 4, `${nabidka} popisků`);
  await page.screenshot({ path: path.join(SHOTS, 'preklady-upravy.png') });
  await page.close();
}

/* ---------- Bannery: živý náhled běží na skriptu z e-shopu ---------- */

/*
 * Tohle je to jediné, co se o bannerech z kódu nepozná: jestli se v okně
 * doopravdy vykreslí čtyři dlaždice vedle sebe, jestli mají stejnou výšku
 * (aby stránka nepodskakovala), jestli odpočet tiká a jestli se na telefonu
 * přerovnají na dvě vedle sebe. Náhled uvnitř běží na tomtéž skriptu, který
 * poběží na e-shopu, takže se tu zkouší rovnou on.
 */
{
  const page = await open('bannery');
  /*
   * Bez vybrané sady se náhled nekreslí — a je to tak správně: prázdné
   * okno by ukazovalo bannery, které nikdo nevybral. Zkouška proto začíná
   * klepnutím, jako by začínal člověk.
   */
  say('bez vybrané sady se náhled nekreslí',
    await page.locator('.bn-frame').count() === 0);
  await page.locator('.wt-row', { hasText: 'Podzimní sada' }).click();
  await page.waitForTimeout(900);

  const tvar = async () => page.frameLocator('.bn-frame').locator('.qbn-page.qbn-now').evaluate(node => {
    const cards = [...node.querySelectorAll('.qbn-card')];
    const rect = one => one.getBoundingClientRect();
    return {
      pocet: cards.length,
      sloupce: new Set(cards.map(one => Math.round(rect(one).left))).size,
      radky: new Set(cards.map(one => Math.round(rect(one).top))).size,
      vysky: cards.map(one => Math.round(rect(one).height)),
      siroka: Math.round(rect(cards[0]).width),
      okno: node.ownerDocument.documentElement.clientWidth,
      stary: node.ownerDocument.querySelector('#banner1') ? 'pořád tam je' : 'pryč',
      // Zůstal po původním karuselu obrázek, který se zbytečně stahuje?
      staryObrazek: node.ownerDocument.querySelectorAll('img[src*="stary-banner"]').length,
      odpocet: node.querySelector('.qbn-smart')?.textContent?.trim() ?? '',
      kod: node.querySelector('.qbn-code b')?.textContent?.trim() ?? '',
      vlocky: node.querySelectorAll('.qbn-flake').length,
      // Na kolika řádcích leží políčka odpočtu — na telefonu musí na jednom
      odpoctoveRadky: new Set([...node.querySelectorAll('.qbn-unit')]
        .map(one => Math.round(rect(one).top))).size,
      /*
       * Vyteklo něco z dlaždice? Zalomený odpočet vytlačí tlačítko pod
       * okraj a z banneru se pak nedá kliknout tam, kam má.
       */
      vyteklo: cards.filter(card => [...card.querySelectorAll(
        '.qbn-title, .qbn-text, .qbn-btn, .qbn-smart, .qbn-code, .qbn-chip')]
        .some(one => rect(one).bottom > rect(card).bottom + 1
          || rect(one).top < rect(card).top - 1
          || rect(one).right > rect(card).right + 1)).length,
      // Text musí ležet nad ztmavením, jinak ho fotka přebije
      poradi: [...node.querySelectorAll('.qbn-card > *')].map(one => one.className),
      /*
       * Typografie. Z kódu se nepozná, jestli se volby vůbec projeví —
       * proto se čtou z vykreslené stránky: váha a prostrkání nadpisu,
       * verzálky a to, že si banner s vlastním písmem o ně opravdu řekl.
       */
      nadpis: (() => {
        const t = node.querySelector('.qbn-title');
        if (!t) return null;
        const s = getComputedStyle(t);
        return {
          vaha: s.fontWeight, pismo: s.fontFamily.split(',')[0].replace(/["']/g, ''),
          prostrkani: s.letterSpacing, verzalky: s.textTransform
        };
      })(),
      // Tlačítko „jako na e-shopu" má nést třídy šablony, ne naši vlastní
      tlacitka: [...node.querySelectorAll('.qbn-body > span:last-child')]
        .map(one => one.className),
      tucne: node.querySelectorAll('.qbn-text b').length,
      kickery: node.querySelectorAll('.qbn-kicker').length,
      fontLink: node.ownerDocument.querySelectorAll('link[href*="fonts.googleapis"]').length,
      radiusy: [...node.querySelectorAll('.qbn-card')]
        .map(one => getComputedStyle(one).borderTopLeftRadius),
      /*
       * Kolik místa má blok nad sebou a pod sebou. Bez odsazení se banner
       * lepil na hlavičku i na obsah pod ním a stránka vypadala nedodělaně.
       */
      mezery: (() => {
        const blok = node.closest('.qbn');
        if (!blok) return null;
        /*
         * Měří se vzduch kolem **celého celku**, ne kolem mřížky: pruh
         * odkazů patří k banneru, takže mezi nimi je mezera menší a ta
         * velká je až pod pruhem. Kdyby se četla jen mřížka, vyšlo by
         * u sady s odkazy nula — a to je správně.
         */
        const doc = blok.ownerDocument;
        const pruh = doc.querySelector('.qbn-links');
        const konec = (pruh || blok).getBoundingClientRect().bottom;
        let pod = blok.nextElementSibling;
        while (pod && (pod === pruh || pod.getBoundingClientRect().height === 0)) {
          pod = pod.nextElementSibling;
        }
        const nad = blok.previousElementSibling;
        return {
          nad: nad ? Math.round(blok.getBoundingClientRect().top - nad.getBoundingClientRect().bottom) : 999,
          pod: pod ? Math.round(pod.getBoundingClientRect().top - konec) : 999,
          kotva: getComputedStyle(blok).overflowAnchor
        };
      })(),
      /*
       * Rozsah padajících emoji. Padají se zápornými zpožděními, takže
       * v každém okamžiku jsou rozeseté po celé dráze — vzdálenost mezi
       * nejvyšším a nejnižším tedy měří, jak daleko dolet dosáhne. Dřív
       * se posouvalo v procentech velikosti samotného znaku a sníh padal
       * jen v horním proužku dlaždice.
       */
      padani: (() => {
        const karta = [...node.querySelectorAll('.qbn-card')]
          .find(one => one.querySelector('.qbn-flake'));
        if (!karta) return null;
        const kraje = [...karta.querySelectorAll('.qbn-flake')]
          .map(one => one.getBoundingClientRect().top - karta.getBoundingClientRect().top);
        return {
          rozsah: Math.round(Math.max(...kraje) - Math.min(...kraje)),
          vyska: Math.round(karta.getBoundingClientRect().height)
        };
      })(),
      /*
       * Zarovnání textu. Kontejner šablony e-shopu má „text-align: center"
       * a dědí se — banner nastavený doleva se proto na webu kreslil na
       * střed, zatímco v aplikaci vypadal správně. Čte se tedy skutečné
       * zarovnání z vykreslené stránky, ne nastavení.
       */
      zarovnani: [...node.querySelectorAll('.qbn-card')].map(one => ({
        chtene: one.getAttribute('data-align'),
        skutecne: getComputedStyle(one.querySelector('.qbn-title') ?? one).textAlign
      })),
      /*
       * Video na pozadí. Do stažení musí být průhledné, aby prosvítala
       * fotka — jinak by na úvodní stránce blikl černý obdélník. A musí
       * být němé a ve smyčce, jinak ho prohlížeč na telefonu nepustí.
       */
      video: (() => {
        const vid = node.querySelector('.qbn-video');
        if (!vid) return null;
        const karta = vid.closest('.qbn-card');
        const styl = getComputedStyle(vid);
        return {
          nemy: vid.muted === true,
          smycka: vid.loop === true,
          vRamci: vid.hasAttribute('playsinline'),
          podTextem: [...karta.children].indexOf(vid)
            < [...karta.children].findIndex(one => one.classList.contains('qbn-body')),
          kryje: Math.round(vid.getBoundingClientRect().width)
            === Math.round(karta.getBoundingClientRect().width),
          // Nehraje (adresa v náhledu nikam nevede) — tak nesmí být vidět
          skryte: Number(styl.opacity) === 0,
          orez: styl.objectFit
        };
      })(),
      /*
       * Bloky pod bannerem (v šabloně e-shopu „highlights"). Kreslí se
       * samostatně, protože na kategoriích a v článcích žádný banner
       * není — a právě tam ty bloky nesou kampaň.
       */
      bloky: (() => {
        const blok = node.ownerDocument.querySelector('.qhl');
        if (!blok) return null;
        const karty = [...blok.querySelectorAll('.qbn-card')];
        return {
          pocet: karty.length,
          rozvrzeni: blok.getAttribute('data-layout'),
          sloupce: new Set(karty.map(one => Math.round(one.getBoundingClientRect().left))).size,
          /*
           * Ze šablony se bere obsah, ne sekce. Sekce zůstává, protože
           * nese pozadí i odsazení — bez ní spadly bloky na bílé pozadí
           * stránky a v místě bloků byl bílý pruh. Musí tedy zmizet
           * původní obsah (obrázky ze šablony) a naše bloky musí být
           * uvnitř té sekce, ne vedle ní.
           */
          puvodni: node.ownerDocument.querySelectorAll('.bic-hdln img').length,
          vSekci: !!blok.closest('.bic-hdln'),
          pozadiSekce: (() => {
            const sekce = node.ownerDocument.querySelector('.bic-hdln');
            return sekce ? node.ownerDocument.defaultView.getComputedStyle(sekce).backgroundColor : '';
          })(),
          pruhlednost: (() => {
            const sekce = node.ownerDocument.querySelector('.bic-hdln');
            return sekce ? node.ownerDocument.defaultView.getComputedStyle(sekce).opacity : '';
          })(),
          odkryto: (() => {
            const sekce = node.ownerDocument.querySelector('.bic-hdln');
            if (!sekce) return false;
            const css = node.ownerDocument.defaultView.getComputedStyle(sekce);
            return !/\banim\b/.test(sekce.className) && css.opacity === '1' && css.visibility === 'visible';
          })(),
          // Blok v jiné podobě: text leží pod fotkou, ne na ní
          podoby: karty.map(one => one.getAttribute('data-style')),
          /* Na telefonu se z bloků dělá posuvník — prstem do strany, s tečkami */
          posuvnik: (() => {
            const track = node.ownerDocument.querySelector('.qhl .qbn-track');
            if (!track) return null;
            const prvni = track.children[0];
            return {
              tecek: node.ownerDocument.querySelectorAll('.qhl .qbn-dot').length,
              // Druhá dlaždice musí vykukovat, jinak nikdo nepozná, že se dá posunout
              vykukuje: track.scrollWidth > track.clientWidth + 20,
              sirkaPrvni: prvni ? Math.round(prvni.getBoundingClientRect().width) : 0,
              sirkaPasu: Math.round(track.clientWidth)
            };
          })(),
          textMimoFotku: (() => {
            const jiny = karty.find(one => one.getAttribute('data-style') === 'under');
            if (!jiny) return 'není';
            const foto = jiny.querySelector('.qbn-photo').getBoundingClientRect();
            const telo = jiny.querySelector('.qbn-body').getBoundingClientRect();
            return telo.top >= foto.bottom - 2 ? 'pod fotkou' : 'na fotce';
          })()
        };
      })(),
      // Pruh odkazů na kategorie pod bannerem
      odkazy: (() => {
        const pruh = node.ownerDocument.querySelector('.qbn-links');
        const blok = node.closest('.qbn');
        if (!pruh || !blok) return null;
        const kresba = pruh.querySelector('.qbn-link-ico[data-kresba]');
        return {
          pocet: pruh.querySelectorAll('.qbn-link').length,
          podBannerem: pruh.getBoundingClientRect().top >= blok.getBoundingClientRect().bottom - 2,
          sTextem: pruh.querySelectorAll('.qbn-link-text').length,
          /*
           * Nakreslená ikonka se nesmí roztáhnout přes celé kolečko jako
           * fotka — obrys kravaty od kraje ke kraji vypadá jako chyba.
           */
          kresbaMaVzduch: kresba
            ? getComputedStyle(kresba).backgroundSize.replace(/\s+/g, ' ')
            : 'není',
          /*
           * Rovnoměrnost pruhu. Dokud se šířka brala z délky popisku,
           * měly „Kravaty" a „Šle a Motýlek" jiný rozestup, ikonky
           * nesedly proti sobě a při víc kategoriích z toho byl na
           * počítači posuvník. Měří se skutečné obdélníky, ne pravidla.
           */
          /*
           * Rytmus rozestupů. Nad bannerem má být tolik místa jako mezi
           * bannerem a bloky pod ním — dřív bylo nahoře 44 a dole 88 bodů,
           * protože sousední sekce svoje rozestupy sčítaly.
           */
          rytmus: (() => {
            const sekce = blok.closest('.section') || blok.parentElement;
            const bloky = node.ownerDocument.querySelector('.qhl');
            if (!sekce) return null;
            const nad = Math.round(blok.getBoundingClientRect().top - sekce.getBoundingClientRect().top);
            const mezi = bloky
              ? Math.round(bloky.getBoundingClientRect().top - pruh.getBoundingClientRect().bottom)
              : null;
            return { nad, mezi, sedi: mezi === null || Math.abs(nad - mezi) <= 4 };
          })(),
          sloupce: (() => {
            const polozky = [...pruh.querySelectorAll('.qbn-link')];
            if (polozky.length < 2) return null;
            const r = polozky.map(one => one.getBoundingClientRect());
            const sirky = r.map(one => Math.round(one.width));
            const mezery = r.slice(1).map((one, i) => Math.round(one.left - r[i].right));
            const ikony = [...pruh.querySelectorAll('.qbn-link-ico')]
              .map(one => Math.round(one.getBoundingClientRect().top));
            return {
              stejneSiroke: Math.max(...sirky) - Math.min(...sirky) <= 1,
              stejneMezery: mezery.length === 0 || Math.max(...mezery) - Math.min(...mezery) <= 1,
              ikonyVRade: ikony.length === 0 || Math.max(...ikony) - Math.min(...ikony) <= 1,
              // Na počítači se pruh nesmí posouvat do strany
              bezPosuvniku: pruh.scrollWidth <= pruh.clientWidth + 1,
              naStred: Math.abs(
                (r[0].left - pruh.getBoundingClientRect().left)
                - (pruh.getBoundingClientRect().right - r[r.length - 1].right)
              ) <= 2,
              sirky: sirky.join('/'),
              mezery: mezery.join('/')
            };
          })()
        };
      })()
    };
  });

  const pc = await tvar();
  say('náhled kreslí čtyři dlaždice vedle sebe',
    pc.pocet === 4 && pc.sloupce === 4 && pc.radky === 1,
    `${pc.pocet} dlaždic, ${pc.sloupce} sloupců, ${pc.radky} řádek`);
  /*
   * Stejná výška je to, co drží stránku v klidu. Rozdíl by znamenal, že
   * poměr stran neplatí a že se obsah pod bannerem hne, jakmile dotečou
   * fotky — přesně to, co bylo zadané, že se dít nesmí.
   */
  say('  a mají stejnou výšku, takže stránka nepodskakuje',
    new Set(pc.vysky).size === 1, pc.vysky.join(' / '));
  /*
   * Schovat nestačilo. Karusel si i neviditelný dál stahoval své fotky
   * a sám sahal na rolování stránky — na telefonu kvůli tomu při rolování
   * nahoru přeskakovalo na banner a hlavička e-shopu se nedala uvidět.
   */
  say('  původní karusel je ze stránky pryč', pc.stary === 'pryč', pc.stary);
  say('  a jeho fotky se nestahují', pc.staryObrazek === 0, `${pc.staryObrazek} obrázků`);
  say('  odpočet je vidět', /\d/.test(pc.odpocet), pc.odpocet.replace(/\s+/g, ' ').slice(0, 40));
  say('  slevový kód taky', pc.kod === 'SLEVA10', pc.kod);

  /*
   * Tlačítka v barvách e-shopu. Měří se **vykreslená** barva, ne
   * nastavení: zelená se bere z proměnné e-shopu (--gr) a překlep
   * v názvu proměnné by se v kódu nepoznal — tlačítko by prostě
   * zůstalo průhledné a nikdo by nevěděl proč.
   */
  await page.locator('.bn-parts .tab', { hasText: 'Styl sady' }).first().click();
  const tlacitko = page.locator('.field', { hasText: 'Tlačítko' }).locator('select').first();
  const ZELENA = 'rgb(172, 194, 171)';
  const zmer = async volba => {
    await tlacitko.selectOption(volba);
    await page.waitForTimeout(700);
    return page.frameLocator('.bn-frame').locator('.qbn-btn').first().evaluate(node => {
      const css = getComputedStyle(node);
      return { pozadi: css.backgroundColor, pismo: css.color, ramecek: css.borderTopColor };
    });
  };
  const plne = await zmer('green');
  say('  plné zelené tlačítko má zelenou e-shopu',
    plne.pozadi === ZELENA, `pozadí ${plne.pozadi}, písmo ${plne.pismo}`);
  await page.screenshot({ path: path.join(SHOTS, 'bannery-tlacitka.png') });
  const obrys = await zmer('greenline');
  say('  zelený obrys má zelený rámeček i písmo, ale průhledné pozadí',
    obrys.ramecek === ZELENA && obrys.pismo === ZELENA
      && obrys.pozadi === 'rgba(0, 0, 0, 0)',
    `rámeček ${obrys.ramecek}, písmo ${obrys.pismo}, pozadí ${obrys.pozadi}`);
  const tmave = await zmer('dark');
  say('  plné černé je černé s bílým písmem',
    tmave.pismo === 'rgb(255, 255, 255)' && /rgb\(0, 0, 0\)|rgb\(20, 21, 15\)/.test(tmave.pozadi),
    `pozadí ${tmave.pozadi}, písmo ${tmave.pismo}`);
  await tlacitko.selectOption('shop');
  await page.waitForTimeout(500);
  await page.locator('.bn-parts .tab', { hasText: 'Obsah' }).first().click();
  await page.waitForTimeout(300);
  /*
   * Fotka je první věc v editaci. Dřív se nahrávala až ve druhé záložce
   * pod typografií — nejčastější úkon byl nejhůř dostupný a nováček
   * banner bez fotky vzdal. Měří se pořadí na obrazovce, ne to, že plocha
   * někde v kódu existuje.
   */
  const poradiEditace = await page.evaluate(() => {
    const drop = document.querySelector('.bn-drop');
    const nadpis = [...document.querySelectorAll('.bn-edit .field')]
      .find(one => one.querySelector('label')?.textContent?.trim().startsWith('Nadpis'));
    return {
      plocha: !!drop,
      nadFormularem: !!drop && !!nadpis
        && drop.getBoundingClientRect().top < nadpis.getBoundingClientRect().top,
      vysoka: drop ? Math.round(drop.getBoundingClientRect().height) : 0
    };
  });
  say('  fotka se nahrává hned v první záložce, nad texty',
    poradiEditace.plocha && poradiEditace.nadFormularem && poradiEditace.vysoka > 60,
    `plocha ${poradiEditace.vysoka} px, nad nadpisem ${poradiEditace.nadFormularem}`);
  /*
   * Nahrání z počítače (Patrik, 25. 12.: „rozbité tlačítko na nahrání
   * z PC"). Klik na plochu i na „Vybrat soubor" jde přes systémový výběr
   * z aplikace (soubory:vyber), ne přes <input type="file"> v okně, a
   * vybraný soubor dojde až k nahrání.
   */
  {
    const vyber = async kde => {
      await page.evaluate(() => {
        window.__calls = [];
        window.__vyber = [{ name: 'kravata.jpg', type: 'image/jpeg', bytes: [0xff, 0xd8, 0xff, 0xd9] }];
        // Jen přejmenovat: smazaný uzel by pak React hledal a stránka by spadla
        document.querySelectorAll('.toast').forEach(t => { t.className = 'stary-toast'; });
      });
      const chooser = page.waitForEvent('filechooser', { timeout: 1500 }).then(() => true).catch(() => false);
      await kde.click();
      await page.waitForTimeout(700);
      return page.evaluate(async otevrelOkno => ({
        otevrelOkno,
        vyber: (window.__calls || []).filter(c => c[0] === 'soubory:vyber').map(c => c[1]?.accept || ''),
        toast: [...document.querySelectorAll('.toast')].map(t => t.textContent).join(' | ')
      }), await chooser);
    };
    const plocha = await vyber(page.locator('.bn-drop').first());
    const tlacitko = await vyber(page.locator('.bn-media-btns .btn').first());
    const dosloKNahrani = r => /adresu administrace|Fotka je na e-shopu|Převádím|nahr/i.test(r.toast);
    say('  klik na plochu otevře systémový výběr (ne výběr v okně)',
      plocha.vyber.length === 1 && /image\/\*/.test(plocha.vyber[0]) && /video\/\*/.test(plocha.vyber[0]) && !plocha.otevrelOkno,
      JSON.stringify(plocha));
    say('  „Vybrat soubor" taky — a jen jednou', tlacitko.vyber.length === 1 && !tlacitko.otevrelOkno, JSON.stringify(tlacitko));
    say('  vybraná fotka dojde k nahrání', dosloKNahrani(plocha) && dosloKNahrani(tlacitko), `${plocha.toast} / ${tlacitko.toast}`);
    const zbylo = await page.evaluate(() => document.querySelectorAll('input[type="file"]').length);
    say('  v okně bannerů nezbylo žádné <input type="file">', zbylo === 0, `${zbylo}`);
  }
  say('  a emoji uvnitř banneru padají', pc.vlocky > 4, `${pc.vlocky} kusů`);
  say('  text leží nad ztmavením fotky',
    pc.poradi.join(',').endsWith('qbn-body'), pc.poradi.join(' → '));

  /*
   * Design se má držet e-shopu, a to znamená konkrétní čísla: nadpisy tam
   * jedou ve váze 400 se staženým prostrkáním a rohy jsou hranaté. Kdyby
   * se volby v okně nikam nepropsaly, vypadalo by to v aplikaci správně
   * a na webu jinak — proto se čtou z vykreslené stránky.
   */
  say('  nadpis si bere zvolenou tloušťku i písmo',
    pc.nadpis?.vaha === '700' && pc.nadpis?.pismo === 'Jost',
    `${pc.nadpis?.vaha} · ${pc.nadpis?.pismo} · ${pc.nadpis?.prostrkani}`);
  say('  vlastní písmo se opravdu stahuje', pc.fontLink > 0, `${pc.fontLink} odkazů`);
  say('  hranaté rohy podle e-shopu, zaoblené jen kde se řeklo',
    pc.radiusy.filter(one => one === '0px').length === 3
      && pc.radiusy.some(one => one === '14px'), pc.radiusy.join(' / '));
  say('  tlačítko „jako na e-shopu" nese třídy šablony',
    pc.tlacitka.some(one => one.includes('bg-pr')), pc.tlacitka.join(' | '));
  say('  a hvězdičky v textu udělaly tučné slovo', pc.tucne >= 4, `${pc.tucne} slov`);
  say('  řádek nad nadpisem je vidět', pc.kickery >= 3, `${pc.kickery} banneru`);
  /*
   * Vzduch kolem bloku a to, že blok nedělá „kotvu" rolování — na telefonu
   * kvůli ní při rolování nahoru přeskakovalo rovnou na banner a hlavička
   * e-shopu se nedala uvidět.
   */
  say('  blok má nad sebou i pod sebou vzduch',
    !!pc.mezery && pc.mezery.nad >= 18 && pc.mezery.pod >= 18,
    pc.mezery ? `${pc.mezery.nad} / ${pc.mezery.pod} px` : 'nezměřeno');
  say('  a nepřetahuje si rolování stránky',
    pc.mezery?.kotva === 'none', pc.mezery?.kotva ?? '');
  /*
   * Emoji musí padat přes celou dlaždici. Dřív se posouvalo v procentech
   * velikosti znaku, takže z patnácti pixelů vyšlo pár desítek bodů a
   * sníh se sypal jen v horním proužku.
   */
  say('  padající emoji projdou celou dlaždicí',
    !!pc.padani && pc.padani.rozsah > pc.padani.vyska * 0.55,
    pc.padani ? `${pc.padani.rozsah} z ${pc.padani.vyska} px` : 'nezměřeno');
  // Pruh odkazů na kategorie — pod bannerem, ne v něm
  /*
   * Zarovnání se nesmí dědit ze stránky. Tahle kontrola je tu proto, že
   * chyba prošla vším ostatním: v aplikaci banner stál vlevo, na webu na
   * střed, a poznalo se to až na e-shopu.
   */
  say('  zarovnání textu odpovídá nastavení',
    pc.zarovnani.every(one => one.chtene === one.skutecne),
    pc.zarovnani.map(one => `${one.chtene}→${one.skutecne}`).join(' '));
  say('  video na pozadí je němé, ve smyčce a v rámci stránky',
    !!pc.video && pc.video.nemy && pc.video.smycka && pc.video.vRamci,
    pc.video ? JSON.stringify(pc.video) : 'vrstva videa se nevykreslila');
  say('  kryje celou dlaždici a leží pod textem',
    !!pc.video && pc.video.kryje && pc.video.podTextem && pc.video.orez === 'cover',
    pc.video ? `${pc.video.orez}, pod textem ${pc.video.podTextem}` : 'nezměřeno');
  /*
   * Dokud video nehraje, musí prosvítat fotka. Tady se nestáhne nikdy
   * (adresa v náhledu nikam nevede), takže se rovnou ověří i ten případ,
   * na kterém záleží nejvíc: když se video nepovede stáhnout ani na webu.
   */
  say('  a než naběhne, není po něm na dlaždici stopa',
    !!pc.video && pc.video.skryte, pc.video ? `průhlednost ${pc.video.skryte}` : 'nezměřeno');
  say('  nakreslená ikonka v pruhu má kolem sebe vzduch',
    String(pc.odkazy?.kresbaMaVzduch).startsWith('52%'), pc.odkazy?.kresbaMaVzduch);
  say('  bloky pod bannerem se vykreslily místo těch ze šablony',
    pc.bloky?.pocet === 4 && pc.bloky?.puvodni === 0,
    pc.bloky ? `${pc.bloky.pocet} bloků, ${pc.bloky.rozvrzeni}, ze šablony zbylo ${pc.bloky.puvodni}` : 'nejsou');
  /*
   * Bloky si berou obsah sekce, ne sekci. Sekce nese pozadí ze šablony
   * (na quentino.cz lehce šedé) — když se odstraňovala celá, vznikl
   * v místě bloků bílý pruh, který na stránce nikde jinde není.
   */
  say('  a zůstaly v sekci šablony, i s jejím pozadím',
    pc.bloky?.vSekci === true && pc.bloky?.pozadiSekce === 'rgb(240, 240, 240)',
    `v sekci ${pc.bloky?.vSekci}, pozadí ${pc.bloky?.pozadiSekce}`);
  /*
   * Šablona má na té sekci třídu "anim" — obsah je do příjezdu do obrazu
   * průhledný a odkrývá ho skript šablony, který o našich blocích neví.
   * Odkrytí si proto děláme sami; bez něj by bloky byly neviditelné.
   */
  say('  a jsou vidět, i když je sekce animovaná',
    pc.bloky?.odkryto === true, `průhlednost sekce ${pc.bloky?.pruhlednost}`);
  say('  a mozaika je opravdu dva sloupce', pc.bloky?.sloupce === 2, `${pc.bloky?.sloupce} sloupce`);
  /*
   * Podoba dlaždice mění i sazbu, ne jen barvu: u „text pod fotkou" musí
   * text ležet mimo fotku, jinak je to pořád tentýž banner s ozdobou.
   */
  say('  blok s textem pod fotkou ho má opravdu pod ní',
    pc.bloky?.textMimoFotku === 'pod fotkou', String(pc.bloky?.textMimoFotku));
  say('  odkazy stojí ve stejně širokých sloupcích a rovnoměrně',
    pc.odkazy?.sloupce?.stejneSiroke === true && pc.odkazy?.sloupce?.stejneMezery === true
      && pc.odkazy?.sloupce?.ikonyVRade === true && pc.odkazy?.sloupce?.bezPosuvniku === true
      && pc.odkazy?.sloupce?.naStred === true,
    pc.odkazy?.sloupce
      ? `šířky ${pc.odkazy.sloupce.sirky}, mezery ${pc.odkazy.sloupce.mezery}, `
        + `bez posuvníku ${pc.odkazy.sloupce.bezPosuvniku}, na střed ${pc.odkazy.sloupce.naStred}`
      : 'nezměřeno');
  say('  nad bannerem je stejně místa jako pod pruhem odkazů',
    pc.odkazy?.rytmus?.sedi === true,
    `nad ${pc.odkazy?.rytmus?.nad} px, mezi pruhem a bloky ${pc.odkazy?.rytmus?.mezi} px`);
  say('  pruh odkazů je pod bannerem',
    pc.odkazy?.pocet === 4 && pc.odkazy?.podBannerem === true && pc.odkazy?.sTextem === 4,
    pc.odkazy ? `${pc.odkazy.pocet} odkazů, pod blokem ${pc.odkazy.podBannerem}` : 'není');

  // Odpočet počítá prohlížeč, ne aplikace — musí se hýbat i bez zásahu
  const predtim = pc.odpocet;
  await page.waitForTimeout(1400);
  const potom = (await tvar()).odpocet;
  say('  a tiká sám', potom !== predtim && /\d/.test(potom), `${predtim.replace(/\s+/g, ' ').slice(0, 24)} → ${potom.replace(/\s+/g, ' ').slice(0, 24)}`);

  await page.screenshot({ path: path.join(SHOTS, 'bannery-pc.png') });

  await page.locator('.bn-devices .tab', { hasText: 'Telefon' }).click();
  await page.waitForTimeout(900);
  const mobil = await tvar();
  say('  bloky se na telefonu posouvají prstem',
    mobil.bloky?.posuvnik?.tecek === 4 && mobil.bloky?.posuvnik?.vykukuje === true,
    mobil.bloky?.posuvnik
      ? `${mobil.bloky.posuvnik.tecek} teček, dlaždice ${mobil.bloky.posuvnik.sirkaPrvni}`
        + ` z ${mobil.bloky.posuvnik.sirkaPasu} px`
      : 'posuvník se nevykreslil');
  say('na telefonu se přerovnají na dvě vedle sebe',
    mobil.sloupce === 2 && mobil.radky === 2,
    `${mobil.sloupce} sloupce, ${mobil.radky} řádky`);
  say('  a dlaždice jsou pořád stejně vysoké',
    new Set(mobil.vysky).size === 1, mobil.vysky.join(' / '));
  /*
   * Na půlce telefonu je dlaždice úzká a je to jediné místo, kde se obsah
   * banneru doopravdy pere o místo. Zalomený odpočet by vytlačil tlačítko
   * pod okraj a z banneru by se nedalo kliknout tam, kam má.
   */
  say('  odpočet se vejde na jeden řádek', mobil.odpoctoveRadky === 1,
    `${mobil.odpoctoveRadky} řádků`);
  say('  a nic z dlaždice nevyteklo', mobil.vyteklo === 0, `${mobil.vyteklo} dlaždic`);
  /*
   * Zbytek bannerů v jednom bloku: když jeden krok narazí (sada mimo své
   * datum, prvek se nevykreslí), zapíše se to jako problém a náhled běží
   * dál — kabina a další okna se pak vyzkouší taky.
   */
  try {
  /*
   * Tvar dlaždice. Na telefonu byl natvrdo čtverec a na dva řádky nadpisu,
   * popisek a tlačítko v něm nezbývalo místo — proto se dá přepsat. Zkouší
   * se skutečným přepnutím v okně, ne nastavením v datech.
   */
  /*
   * Když se dlaždice nevykreslí (sada mimo své datum), je to chyba téhle
   * kontroly — ne důvod, aby zbytek náhledu (kabina…) vůbec neproběhl.
   * Výsledek null kontrolu níž shodí, zbytek běží dál.
   */
  const pomer = async () => page.frameLocator('.bn-frame').locator('.qbn-card').first()
    .evaluate(one => {
      const r = one.getBoundingClientRect();
      return Math.round((r.width / r.height) * 100) / 100;
    }, null, { timeout: 5000 })
    .catch(() => null);
  const ctverec = await pomer();
  await page.locator('.bn-sections .tab', { hasText: 'Sada' }).click();
  await page.waitForTimeout(300);
  await page.locator('.bn-layout select').last().selectOption('2:3');
  await page.waitForTimeout(900);
  const navysku = await pomer();
  say('tvar dlaždice na telefonu se dá přepnout na výšku',
    ctverec !== null && navysku !== null && Math.abs(ctverec - 1) < 0.06 && Math.abs(navysku - 2 / 3) < 0.06,
    ctverec === null ? 'dlaždice banneru se v náhledu nevykreslila' : `${ctverec} → ${navysku}`);
  await page.locator('.bn-layout select').last().selectOption('auto');

  /*
   * Posuvník pro **hlavní banner** na telefonu. Čtyři dlaždice pod sebou
   * se na telefonu prorolují dřív, než si je kdo přečte; posuvník ukáže
   * jednu, druhou nechá vykukovat a tečky řeknou, kolik jich je. Zkouší
   * se to proklikáním, protože jinak se nedá poznat, že volba opravdu
   * mění to, co je na obrazovce.
   */
  await page.locator('.bn-layout .tab', { hasText: 'Posuvník' }).first().click();
  await page.waitForTimeout(900);
  const posuv = await page.frameLocator('.bn-frame').locator('.qbn').evaluate(node => {
    const track = node.querySelector('.qbn-track');
    if (!track) return null;
    const prvni = track.children[0];
    return {
      dlazdic: track.children.length,
      tecek: node.querySelectorAll('.qbn-dot').length,
      // Druhá dlaždice musí vykukovat, jinak to vypadá jako jediný banner
      vykukuje: track.scrollWidth > track.clientWidth + 20,
      jedenRadek: new Set([...track.children].map(one => Math.round(one.getBoundingClientRect().top))).size === 1,
      sirka: prvni ? Math.round(prvni.getBoundingClientRect().width) : 0,
      pas: Math.round(track.clientWidth),
      /*
       * Barva teček. Dřív se braly z barvy textu šablony, což je modrá
       * odkazů — tečky pak byly jediný modrý prvek na stránce. Mají mít
       * šalvějovou zelenou e-shopu, a to z **jeho** proměnné, ať se
       * přebarví s ním.
       */
      barvaTecky: (() => {
        const tecka = node.querySelector('.qbn-dot');
        return tecka ? getComputedStyle(tecka).backgroundColor : '';
      })(),
      cinnaJinak: (() => {
        const vsechny = [...node.querySelectorAll('.qbn-dot')];
        const cinna = vsechny.find(one => one.hasAttribute('data-now'));
        const jina = vsechny.find(one => !one.hasAttribute('data-now'));
        if (!cinna || !jina) return false;
        return Number(getComputedStyle(cinna).opacity) > Number(getComputedStyle(jina).opacity)
          && cinna.getBoundingClientRect().width > jina.getBoundingClientRect().width;
      })()
    };
  });
  say('hlavní banner se dá na telefonu přepnout na posuvník',
    posuv?.dlazdic === 4 && posuv?.tecek === 4 && posuv?.vykukuje === true && posuv?.jedenRadek === true,
    posuv ? `${posuv.dlazdic} dlaždic v řadě, ${posuv.tecek} teček, ${posuv.sirka} z ${posuv.pas} px`
      : 'posuvník se nevykreslil');
  say('  tečky mají šalvějovou zelenou e-shopu, ne modrou od textu',
    posuv?.barvaTecky === 'rgb(172, 194, 171)', posuv?.barvaTecky);
  say('  a na té činné je poznat, která to je',
    posuv?.cinnaJinak === true, 'rozdíl v sytosti i velikosti');
  await page.screenshot({ path: path.join(SHOTS, 'bannery-posuvnik.png') });

  /*
   * Posuvník dokola. Bez něj se na poslední dlaždici přetočí zpátky na
   * začátek — celá sada proletí pod rukama zpátky a vypadá to jako
   * chyba. Zkouší se to, co se děje ve stránce: za originály musí
   * přibýt kopie, teček zůstat tolik, kolik je opravdových dlaždic,
   * a odrolování na konec se musí samo vrátit o jednu sadu zpátky.
   */
  await page.locator('.check-row', { hasText: 'Posuvník dokola' }).locator('input').check();
  await page.waitForTimeout(900);
  const dokola = await page.frameLocator('.bn-frame').locator('.qbn').evaluate(async node => {
    const track = node.querySelector('.qbn-track');
    if (!track) return null;
    const tecek = node.querySelectorAll('.qbn-dot').length;
    const dlazdic = track.children.length;
    const kopie = [...track.children].filter(one => one.getAttribute('aria-hidden') === 'true');
    const sada = kopie.length
      ? kopie[0].offsetLeft - track.children[0].offsetLeft
      : 0;
    /*
     * Odrolovat až na první kopii a počkat, až si to posuvník srovná.
     *
     * Čeká se, dokud se to nestane — ne pevných 400 ms. Srovnání je ve
     * skriptu odložené o 120 ms po rolování (uprostřed tahu prstem by
     * posun ucukl pod rukou) a při pevném čekání zkouška občas spadla:
     * ne proto, že by se posuvník nesrovnal, ale proto, že časovač pod
     * zátěží doběhl o chvíli později. Padající zkouška, která nic
     * neříká o kódu, je horší než žádná.
     */
    track.scrollLeft = sada;
    for (let pokus = 0; pokus < 40 && track.scrollLeft > sada / 2; pokus++) {
      await new Promise(r => setTimeout(r, 50));
    }
    return {
      dlazdic,
      tecek,
      kopii: kopie.length,
      // Kopie nesmí mít vlastní video ani padající emoji
      videaVKopii: kopie.reduce((n, one) => n + one.querySelectorAll('video,.qbn-fx').length, 0),
      poSrovnani: Math.round(track.scrollLeft),
      sada: Math.round(sada)
    };
  });
  say('  posuvník se dá přepnout na otáčení dokola',
    dokola?.kopii === 4 && dokola?.dlazdic === 8 && dokola?.tecek === 4,
    `${dokola?.dlazdic} dlaždic, z toho ${dokola?.kopii} kopií, ${dokola?.tecek} teček`);
  say('  a na konci se vrátí na začátek, aniž by to bylo vidět',
    !!dokola && dokola.sada > 0 && dokola.poSrovnani < dokola.sada / 2,
    `po srovnání ${dokola?.poSrovnani} z ${dokola?.sada} px`);
  say('  kopie nestahují video ani nepouštějí efekty znovu',
    dokola?.videaVKopii === 0, `${dokola?.videaVKopii} navíc`);
  await page.locator('.check-row', { hasText: 'Posuvník dokola' }).locator('input').uncheck();
  await page.waitForTimeout(500);
  await page.locator('.bn-layout .tab', { hasText: '2 vedle sebe' }).first().click();
  await page.waitForTimeout(600);
  await page.screenshot({ path: path.join(SHOTS, 'bannery-sada.png') });
  await page.locator('.bn-sections .tab', { hasText: 'Bannery' }).click();
  await page.waitForTimeout(600);

  await page.screenshot({ path: path.join(SHOTS, 'bannery-mobil.png') });

  /*
   * Druhá sada je „jeden přes celou šířku". Kdyby se rozvržení nepřeneslo
   * do náhledu, ukázaly by se čtyři sloupce a nikdo by nepoznal, že si
   * vybral něco jiného.
   */
  await page.locator('.bn-devices .tab', { hasText: 'Počítač' }).click();
  await page.locator('.wt-row', { hasText: 'Black Friday' }).click();
  await page.waitForTimeout(900);
  const siroky = await tvar();
  say('široká sada je jeden banner přes celou šířku',
    siroky.pocet === 1 && siroky.siroka > siroky.okno * 0.8,
    `${siroky.pocet} dlaždice, ${siroky.siroka} z ${siroky.okno} px`);
  /*
   * Víc než den odpočtu ukazuje dny a vteřiny schovává. „2 dní" je přesně
   * ta drobnost, kvůli které banner vypadá, že ho dělal někdo cizí — proto
   * se skloňování čte ze skutečně vykresleného textu.
   */
  say('  a odpočet ve dnech se skloňuje',
    /\d+\s*(den|dny|dní)/.test(siroky.odpocet) && !/vteřin/.test(siroky.odpocet),
    siroky.odpocet.replace(/\s+/g, ' ').slice(0, 40));
  await page.screenshot({ path: path.join(SHOTS, 'bannery-siroky.png') });

  /*
   * Náhled přes celé okno. Zmenšený na necelou polovinu se dá posoudit
   * rozvržení, ale ne text — a texty na bannerech jsou to, kvůli čemu se
   * na náhled kouká.
   */
  await page.locator('.bn-devices .icon-btn').click();
  await page.waitForTimeout(700);
  const velky = await page.evaluate(() => {
    const frame = document.querySelector('.bn-frame');
    const t = getComputedStyle(frame).transform;
    const m = /matrix\(([\d.]+)/.exec(t);
    return { merítko: m ? Number(m[1]) : 1, editor: document.querySelectorAll('.bn-edit').length };
  });
  say('náhled se dá rozložit přes celé okno',
    velky.merítko > 0.85, `měřítko ${Math.round(velky.merítko * 100)} %`);
  await page.screenshot({ path: path.join(SHOTS, 'bannery-velky.png') });
  await page.locator('.bn-devices .icon-btn').click();
  await page.waitForTimeout(400);

  /*
   * Odkazy pod bannerem. Dvě věci, které se jinak nedají ověřit než
   * proklikáním: že se jazyk přepíná **přímo u odkazů** (dřív se muselo
   * překlikávat jazyk náhledu vpravo, aby vůbec bylo vidět, co je pro SK
   * vyplněné) a že nakreslená ikonka od AI se dá vybrat a opravdu se
   * nastaví.
   */
  await page.locator('.wt-row', { hasText: 'Podzimní sada' }).click();
  await page.waitForTimeout(600);
  await page.locator('.bn-edit .tabs .tab', { hasText: 'Odkazy' }).first().click();
  await page.waitForTimeout(400);
  const jazyky = await page.evaluate(() => {
    const chips = [...document.querySelectorAll('.bn-link-row')][0]
      ?.querySelectorAll('.bn-chip') ?? [];
    return [...chips].map(one => `${one.textContent.trim()}:${one.className.replace('bn-chip ', '')}`);
  });
  say('u každého odkazu je vidět stav jazyků',
    jazyky.length === 3 && jazyky[0].includes('ok') && jazyky[2].includes('miss'),
    jazyky.join(' '));

  await page.locator('.bn-link-row').first().locator('button', { hasText: 'Ikonka od AI' }).click();
  await page.waitForTimeout(700);
  const navrhy = await page.locator('.bn-icon-pick').count();
  say('  a ikonku nakreslí AI ve víc variantách', navrhy >= 2, `${navrhy} návrhy`);
  await page.screenshot({ path: path.join(SHOTS, 'bannery-odkazy.png') });

  await page.locator('.bn-icon-pick').nth(1).click();
  await page.waitForTimeout(500);
  const vybrana = await page.evaluate(() => {
    const ico = document.querySelector('.bn-link-row .bn-link-ico');
    const styl = ico ? getComputedStyle(ico) : null;
    return {
      obrazek: styl?.backgroundImage.slice(0, 30) ?? '',
      // Kresba se nesmí roztáhnout přes celé kolečko jako fotka
      velikost: styl?.backgroundSize ?? '',
      nabidkaZavrena: document.querySelectorAll('.bn-icon-pick').length === 0
    };
  });
  say('  vybraná ikonka se nastaví do odkazu',
    vybrana.obrazek.includes('data:image/svg') && String(vybrana.velikost).startsWith('58%')
    && vybrana.nabidkaZavrena,
    `${vybrana.velikost} · nabídka zavřená ${vybrana.nabidkaZavrena}`);

  // Skript pro šablonu e-shopu se dá zkopírovat, i když je vidět jen v záložce
  await page.locator('.wt-head-right .tab', { hasText: 'Kód do e-shopu' }).click();
  await page.waitForTimeout(400);
  const kod = await page.locator('.bn-script').inputValue();
  say('záložka nabízí skript do šablony', kod.includes('qbn') && kod.includes('<script>'),
    `${kod.length} znaků`);
  /*
   * Komentáře do e-shopu neodcházejí — s nimi měl skript přes 61 000
   * znaků a pole v administraci Upgates ho odmítlo uložit. Velikost je
   * proto vidět rovnou u tlačítka, aby se to příště poznalo dřív.
   */
  say('  a je bez komentářů, aby se do Upgates vešel',
    kod.length < 45_000 && !kod.includes('Otočení telefonu'), `${kod.length} znaků`);
  const velikost = await page.locator('.bn-code .desc').last().innerText();
  say('  velikost skriptu je u tlačítka vidět', /\d+ tisíc znaků/.test(velikost), velikost.trim());
  await page.screenshot({ path: path.join(SHOTS, 'bannery-kod.png') });
  } catch (e) {
    problems.push(`bannery: další kontroly neproběhly — ${String(e?.message ?? e).split('\n')[0]}`);
  }
  await page.close();
}

/* ---------- Bannery: překlad jednoho banneru a hlídka před uložením ---------- */

/*
 * Patrik (18. 11.): „přeložit jen konkrétní banner, ne vždy celou sadu"
 * a „jasné a výrazné upozornění při uložení, pokud není něco přeloženo".
 * Ukázková sada nemá slovenštinu ani angličtinu nikde — hlídka musí být
 * vidět hned a uložení se musí zastavit.
 */
{
  const page = await open('bannery');
  await page.locator('.wt-row', { hasText: 'Podzimní sada' }).click();
  await page.waitForTimeout(700);
  const stitky = await page.locator('.bn-strip .bn-tile-lang').count();
  say('nepřeložené dlaždice mají štítek SK a EN', stitky >= 4, `${stitky} dlaždic`);
  say('  nad uložením je výrazné upozornění', await page.locator('.bn-langwarn').isVisible());

  await page.locator('.bn-save .btn.primary').click();
  await page.waitForTimeout(300);
  const hlidka = await page.locator('.bn-guard').isVisible();
  const ulozeno = await page.evaluate(() => (window.__calls || []).some(one => one[0] === 'banners:save'));
  say('uložení se zastaví a ukáže, co chybí', hlidka && !ulozeno);
  const polozek = await page.locator('.bn-guard-list li').count();
  say('  seznam vyjmenuje bannery, bloky i odkazy', polozek >= 9, `${polozek} položek`);
  await page.screenshot({ path: path.join(SHOTS, 'bannery-hlidka.png') });
  await page.locator('.bn-guard-btns button', { hasText: 'Zpět k úpravám' }).click();
  await page.waitForTimeout(200);
  say('  „Zpět" okno zavře a nic neuloží', !(await page.locator('.bn-guard').count())
    && !(await page.evaluate(() => (window.__calls || []).some(one => one[0] === 'banners:save'))));

  /* Překlad jen druhého banneru — první musí zůstat nepřeložený */
  await page.locator('.bn-strip .bn-tile').nth(1).click();
  await page.waitForTimeout(200);
  await page.locator('button', { hasText: 'Přeložit tento banner' }).click();
  await page.waitForTimeout(500);
  const poPrekladu = await page.evaluate(() => {
    const call = (window.__calls || []).filter(one => one[0] === 'banners:translate').pop();
    const tiles = [...document.querySelectorAll('.bn-strip .bn-tile')];
    return {
      ids: call ? JSON.stringify(call[2] ?? null) : '',
      prvni: !!tiles[0]?.querySelector('.bn-tile-lang'),
      druhy: !!tiles[1]?.querySelector('.bn-tile-lang')
    };
  });
  say('„Přeložit tento banner" pošle jen jeden banner', poPrekladu.ids.includes('b2') && !poPrekladu.ids.includes('b1'),
    poPrekladu.ids);
  say('  přeložený banner štítek ztratí, ostatní ho mají dál', !poPrekladu.druhy && poPrekladu.prvni);

  /* „Doplnit a uložit" přeloží jen prázdná políčka a uloží */
  await page.locator('.bn-save .btn.primary').click();
  await page.waitForTimeout(200);
  await page.locator('.bn-guard-btns button', { hasText: 'Doplnit překlady a uložit' }).click();
  await page.waitForTimeout(900);
  const konec = await page.evaluate(() => {
    const calls = window.__calls || [];
    const tr = calls.filter(one => one[0] === 'banners:translate').pop();
    return { onlyEmpty: !!tr?.[2]?.onlyEmpty, ulozeno: calls.some(one => one[0] === 'banners:save') };
  });
  say('„Doplnit překlady a uložit" doplní jen prázdné a uloží', konec.onlyEmpty && konec.ulozeno,
    JSON.stringify(konec));
  await page.close();
}

/* ---------- okno se otevře rovnou na rozdělané práci ---------- */

{
  const page = await browser.newPage({ viewport: { width: 1280, height: 860 } });
  page.on('pageerror', e => problems.push('katalog s naskladněním: chyba stránky: ' + e.message));
  await page.addInitScript(() => {
    window.__toolArg = 'st1';
    document.addEventListener('DOMContentLoaded', () => { document.documentElement.dataset.form = 'desktop'; document.documentElement.dataset.platform = 'mac'; });
  });
  await page.goto('http://localhost:4324/index.html#katalog', { waitUntil: 'load' });
  await page.waitForTimeout(1200);
  const zeptalo = await page.evaluate(() =>
    (window.__calls || []).some(one => one[0] === 'tool:arg' && one[1] === 'catalog'));
  say('okno se zeptá, na co se má podívat', zeptalo);
  await page.close();
}



/* ---------- okno zkušební kabiny: dílna s vrstvami ---------- */

/*
 * V okně se nerozhoduje o tom, jak oblek vypadá — to je vidět v kabině.
 * Rozhoduje se tu o tom, **co je hotové, co nesedí a co to stojí**.
 * Proto se zkouší přesně tyhle tři věci, a k tomu jedna čtvrtá: že se
 * zástupná kresba nikde netváří jako hotová fotka.
 */
{
  const page = await open('kabina');
  const uvod = await page.evaluate(() => ({
    zalozky: [...document.querySelectorAll('.zk-head-right .tab')].map(one => one.textContent.trim()),
    pozor: (document.querySelector('.zk-pozor')?.textContent ?? '').replace(/\s+/g, ' ').trim(),
    ramec: !!document.querySelector('iframe.zk-ramec'),
    lista: (document.querySelector('.zk-kabina-lista')?.textContent ?? '').replace(/\s+/g, ' ').trim()
  }));
  say('kabina se otevře náhledem toho, co uvidí zákazník',
    uvod.zalozky.join(' · ') === 'Kabina · Vizuály · Produkty · Prodej · Nastavení' && uvod.ramec,
    uvod.zalozky.join(' · '));
  say('  a je u toho řečeno, že běží tentýž skript jako na e-shopu',
    /tentýž skript/.test(uvod.lista) && /kB/.test(uvod.lista), uvod.lista.slice(0, 80));
  /* Chybějící sako nebo vesta: bez toho by v kabině nebyl vypínač a nikdo by nevěděl proč */
  const chybi = await page.evaluate(() => (document.querySelector('.zk-chybi-vrstvy')?.textContent ?? '').replace(/\s+/g, ' ').trim());
  say('  a je vidět, které postavě chybí sako nebo vesta (proto v kabině není vypínač)',
    /sako/.test(chybi) && /nesedí/.test(chybi), chybi.slice(0, 90));
  /* Přepnutí na telefon: rámeček na šířku telefonu, ne zmenšená stránka */
  await page.locator('.zk-zarizeni .pk-seg-btn', { hasText: 'Mobil' }).click();
  await page.waitForTimeout(200);
  const mobil = await page.evaluate(() => Math.round(document.querySelector('iframe.zk-ramec').getBoundingClientRect().width));
  await page.screenshot({ path: path.join(SHOTS, 'okno-kabina-mobil.png') });
  await page.locator('.zk-zarizeni .pk-seg-btn', { hasText: 'Počítač' }).click();
  await page.waitForTimeout(200);
  const pocitac = await page.evaluate(() => Math.round(document.querySelector('iframe.zk-ramec').getBoundingClientRect().width));
  say('  náhled se dá přepnout na mobil (šířka telefonu) a zpátky',
    mobil >= 390 && mobil <= 410 && pocitac > 700, `mobil ${mobil} px, počítač ${pocitac} px`);
  /*
   * Zástupná kresba se nesmí tvářit jako fotka. Je to jediná věta, která
   * odlišuje „kabina je hotová" od „kabina se dá zkoušet" — a kdyby
   * chyběla, posuzovalo by se nedopatřením něco jiného.
   */
  say('  zástupná kresba se netváří jako hotová fotka',
    /zástupná kresba/.test(uvod.pozor), uvod.pozor.slice(0, 80));

  await page.locator('.zk-head-right .tab', { hasText: 'Vizuály' }).click();
  await page.waitForTimeout(500);
  const dilna = await page.evaluate(() => ({
    postav: document.querySelectorAll('.zk-postava').length,
    karet: document.querySelectorAll('.zk-karta').length,
    nesedi: [...document.querySelectorAll('.zk-potiz')].map(one => one.textContent.trim()),
    odznaky: [...document.querySelectorAll('.zk-odznak')].map(one => one.textContent.trim()),
    dogenerovat: (document.querySelector('.zk-akce .btn.primary')?.textContent ?? '').trim(),
    navic: ([...document.querySelectorAll('.zk-akce .btn')]
      .map(one => one.textContent.trim()).find(one => /varianty navíc/.test(one)) ?? ''),
    kroku: document.querySelectorAll('.zk-kroky-rada figure').length
  }));
  const cena = text => Number((/([\d.,]+)\s*\$/.exec(text) ?? [])[1]?.replace(',', '.') ?? NaN);
  say('dílna ukazuje postavy i vrstvy', dilna.postav === 3 && dilna.karet === 8,
    `${dilna.postav} postav, ${dilna.karet} vrstev`);
  say('  u nepovedené vrstvy stojí česky, co je špatně',
    dilna.nesedi.length === 1 && /zabírá/.test(dilna.nesedi[0]), dilna.nesedi[0]?.slice(0, 70) ?? 'nic');
  say('  a u každé vrstvy je vidět, v jakém je stavu',
    new Set(dilna.odznaky).size >= 3, [...new Set(dilna.odznaky)].join(' · '));
  /*
   * Kolik to bude stát, má být vidět **před** kliknutím. Dávka přes
   * dvanáct postav je jinak nenápadná cesta k účtu za padesát dolarů.
   */
  say('  a kolik stojí dogenerovat, je vidět předem',
    /\$/.test(dilna.dogenerovat), dilna.dogenerovat);
  /*
   * Dvě tlačítka, ne jedno. Potřebné vrstvy jsou to, bez čeho kabina
   * nejde otevřít; varianty navíc jsou odstíny kulis, které zákazník
   * většinou ani nepřepne. Dřív se kreslilo všechno naráz a jedna
   * postava stála přes dolar — proto musí být levnější cesta první a
   * musí být **vidět, že je levnější**.
   */
  say('  a levnější cesta (jen potřebné) je nabídnutá vedle té úplné',
    cena(dilna.dogenerovat) > 0 && cena(dilna.navic) > cena(dilna.dogenerovat),
    `potřebné ${dilna.dogenerovat} proti ${dilna.navic}`);
  say('  kroky oblékání jsou k nahlédnutí', dilna.kroku === 3, `${dilna.kroku} kroků`);
  /*
   * Patrik (23. 11.): „stále tam nefunguje generování". Chyba se dřív
   * ukázala jen v bublině na pár vteřin. Teď zůstane nad vrstvami celá,
   * dá se označit a vedle je zkouška modelu za cent.
   */
  const pruh = await page.evaluate(() => {
    const el = document.querySelector('.zk-chyba-pruh');
    if (!el) return null;
    const r = el.getBoundingClientRect();
    const mrizka = document.querySelector('.zk-mrizka')?.getBoundingClientRect();
    return {
      text: el.querySelector('p')?.textContent ?? '',
      nadMrizkou: !!mrizka && r.bottom <= mrizka.top + 1,
      pretika: el.scrollWidth > el.clientWidth + 1,
      tlacitko: (el.querySelector('.btn')?.textContent ?? '').trim()
    };
  });
  say('poslední chyba generování zůstane nad vrstvami celá',
    !!pruh && /Verify Organization/.test(pruh.text) && pruh.nadMrizkou && !pruh.pretika,
    pruh ? `${pruh.text.length} znaků, přetéká: ${pruh.pretika}` : 'pruh chybí');
  await page.locator('.zk-chyba-pruh .btn', { hasText: 'Vyzkoušet model' }).click();
  await page.waitForTimeout(400);
  const zkouska = (await page.locator('.zk-zkouska').first().textContent().catch(() => '')) ?? '';
  say('  a zkouška modelu řekne, jak to dopadlo', /Kreslení funguje/.test(zkouska) && /vyřízne/.test(zkouska),
    zkouska.slice(0, 90));
  await page.screenshot({ path: path.join(SHOTS, 'okno-kabina-vizualy.png') });

  /*
   * Body pro šablony. Zboží se nekreslí modelem, ale šablonou podle bodů
   * na postavě — a ty se dají chytit a posunout. Zkouší se tažením, ne
   * kliknutím: jen tak je vidět, že se pošle nová poloha.
   */
  const body = await page.evaluate(() => ({
    bodu: document.querySelectorAll('.zk-body .zk-bod').length,
    obrazku: document.querySelectorAll('.zk-body .zk-body-obr > img:not(.zk-body-vrstva)').length,
    doplnku: document.querySelectorAll('.zk-body .zk-body-obr > img.zk-body-vrstva').length,
    pretika: (() => { const el = document.querySelector('.zk-body'); return !el || el.scrollWidth > el.clientWidth + 1; })()
  }));
  say('body pro šablony jsou nad vrstvami a dají se chytit',
    body.bodu === 5 && body.obrazku === 2 && body.doplnku === 3 && !body.pretika, `${body.bodu} bodů, ${body.obrazku} náhledy, ${body.doplnku} doplňky`);
  {
    const limec = page.locator('.zk-body .zk-bod').first();
    const box = await limec.boundingBox();
    if (box) {
      const motylek = () => page.evaluate(() => {
        const m = document.querySelector('.zk-body .zk-body-vrstva.motylek');
        return m ? m.getBoundingClientRect().left : null;
      });
      const pred = await motylek();
      await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
      await page.mouse.down();
      await page.mouse.move(box.x + box.width / 2 + 12, box.y + box.height / 2 + 6, { steps: 4 });
      await page.waitForTimeout(150);
      /* Živý náhled: motýlek jde s límcem už při tahu a aplikace ho dokreslí přesně, nic se neukládá */
      const behem = await motylek();
      const zive = await page.evaluate(() => (window.__calls || []).filter(one => one[0] === 'zk:kotvy-zive').length);
      const ulozeno = await page.evaluate(() => (window.__calls || []).filter(one => one[0] === 'zk:kotvy-uloz').length);
      say('  při tahu jde motýlek s límcem hned (živý náhled), uloží se až po puštění',
        pred != null && behem != null && behem - pred > 4 && zive > 0 && ulozeno === 0, `${pred} → ${behem}, živě ${zive}×, uloženo ${ulozeno}×`);
      await page.mouse.up();
      await page.waitForTimeout(300);
    }
    const posun = await page.evaluate(() => (window.__calls || []).filter(one => one[0] === 'zk:kotvy-uloz').pop() || null);
    say('  posunutý límec se uloží a šablony se překreslí',
      !!posun && posun[2] && posun[2].limec && posun[2].limec[0] > 0.5,
      posun ? JSON.stringify(posun[2].limec) : 'nic se neposlalo');
  }
  /* Čára ořezu kapesníčku: přidá se, uloží, ukáže se a kapesníček se ořízne (bez překreslení) */
  await page.locator('.zk-body .btn', { hasText: 'Přidat čáru ořezu' }).first().click();
  await page.waitForTimeout(300);
  {
    const orez = await page.evaluate(() => ({
      ulozeno: !!(window.__calls || []).find(one => one[0] === 'zk:orez-kapesnicku' && Array.isArray(one[2])),
      cara: !!document.querySelector('.zk-body .zk-orez line'),
      uchyty: document.querySelectorAll('.zk-body .zk-orez-bod').length,
      clip: (document.querySelector('.zk-body .zk-body-vrstva.kapesnicek')?.style.clipPath || '').slice(0, 12),
      bez: [...document.querySelectorAll('.zk-body .btn')].some(b => /Bez ořezu/.test(b.textContent || '')),
      prekresleno: (window.__calls || []).filter(one => one[0] === 'zk:kotvy-uloz').length
    }));
    say('čára ořezu kapesníčku: uloží se, je vidět i s úchyty a kapesníček se ořízne bez překreslení',
      orez.ulozeno && orez.cara && orez.uchyty === 2 && /^polygon/.test(orez.clip) && orez.bez, JSON.stringify(orez));
  }
  /* Šablona se kreslí bez modelu — u ní není „Přegenerovat", ale „Překreslit" */
  const sablonaTlacitko = await page.evaluate(() => [...document.querySelectorAll('.zk-karta')]
    .filter(one => /šablona/.test(one.textContent || ''))
    .map(one => (one.querySelector('.zk-karta-btns .btn')?.textContent ?? '').trim())[0] ?? '');
  say('  šablona se překresluje zadarmo, ne přegenerovává', /Překreslit|Nakreslit/.test(sablonaTlacitko), sablonaTlacitko);
  /*
   * Realistické šablony (Patrik, 25. 11.): cena dávky je vidět předem,
   * u šablony jde dokreslit jednu, a návrh, který neprošel kontrolou,
   * je vidět i s volbou — kredit za něj už je zaplacený.
   */
  const realne = await page.evaluate(() => {
    const karty = [...document.querySelectorAll('.zk-karta')];
    const kapesnicek = karty.find(one => /Kapesníček/.test(one.textContent || ''));
    const navrh = document.querySelector('.zk-ai-navrh.nesedi');
    return {
      hromadne: ([...document.querySelectorAll('.zk-akce .btn')].map(one => one.textContent.replace(/\s+/g, ' ').trim())
        .find(one => /Realistické šablony/.test(one)) ?? ''),
      jedna: karty.some(one => [...one.querySelectorAll('.btn')].some(b => /Realisticky/.test(b.textContent || ''))),
      vratit: !!kapesnicek && /realistická \(AI\)/.test(kapesnicek.textContent || '')
        && [...kapesnicek.querySelectorAll('.btn')].some(b => /Vrátit kreslenou/.test(b.textContent || '')),
      navrh: navrh ? navrh.textContent.replace(/\s+/g, ' ').trim() : '',
      navrhObr: !!navrh?.querySelector('img'),
      pretika: [...document.querySelectorAll('.zk-karta')].some(one => one.scrollWidth > one.clientWidth + 1)
    };
  });
  say('realistické šablony: dávka s cenou, jedna šablona i návrh k rozhodnutí',
    /\(13\)/.test(realne.hromadne) && /\$/.test(realne.hromadne) && realne.jedna && realne.vratit
      && /pokrývá jen 62 %/.test(realne.navrh) && /Přesto použít/.test(realne.navrh) && /Zahodit/.test(realne.navrh)
      && realne.navrhObr && !realne.pretika,
    `${realne.hromadne} · jedna ${realne.jedna} · vrátit ${realne.vratit} · ${realne.navrh.slice(0, 60)}`);
  await page.locator('.zk-ai-navrh.nesedi').first().locator('xpath=ancestor::div[contains(@class,"zk-karta")]').screenshot({ path: path.join(SHOTS, 'okno-kabina-ai-sablona.png') }).catch(() => {});
  await page.locator('.zk-body').screenshot({ path: path.join(SHOTS, 'okno-kabina-body.png') });
  {
    const posun = await page.evaluate(() => (window.__calls || []).filter(one => one[0] === 'zk:kotvy-uloz').pop() || null);
    say('  ukládá se jen posunutý bod (a co bylo ručně dřív), ostatní se měří dál',
      !!posun && posun[2] && posun[2].limec && posun[2].pas === 0.404 && posun[2].kapsa === undefined && posun[2].spony === undefined,
      posun ? JSON.stringify(posun[2]) : 'nic');
  }
  /* Velký editor: výřez v plném rozlišení, větší body s popisem, šipky */
  await page.locator('.zk-body .btn', { hasText: 'Upravit ve velkém' }).click();
  await page.waitForTimeout(500);
  const editor = await page.evaluate(() => {
    const el = document.querySelector('.zk-body-popup .zk-body.velky');
    const obr = el?.querySelector('.zk-body-obr')?.getBoundingClientRect();
    return {
      je: !!el, vyska: obr ? Math.round(obr.height) : 0,
      popisy: [...(el?.querySelectorAll('.zk-bod-popis') ?? [])].map(one => one.textContent).join(','),
      velkyDotaz: !!(window.__calls || []).find(one => one[0] === 'zk:kotvy' && one[2] === true)
    };
  });
  say('velký editor bodů: přes okno, body s popisem, výřez v plném rozlišení',
    editor.je && editor.vyska > 500 && /Límec/.test(editor.popisy) && /Kapsa/.test(editor.popisy) && editor.velkyDotaz,
    JSON.stringify(editor));
  await page.locator('.zk-body-popup .zk-bod').first().click();
  for (let i = 0; i < 3; i++) await page.keyboard.press('ArrowDown');
  await page.waitForTimeout(900);
  const sipky = await page.evaluate(() => (window.__calls || []).filter(one => one[0] === 'zk:kotvy-uloz').pop() || null);
  say('  šipky posunou vybraný bod o body a uloží', !!sipky && sipky[2] && sipky[2].limec && Math.abs(sipky[2].limec[1] - (0.152 + 3 / 768)) < 0.0005,
    sipky ? JSON.stringify(sipky[2]) : 'nic');
  await page.screenshot({ path: path.join(SHOTS, 'okno-kabina-body-velky.png') });
  await page.locator('.zk-body-popup .btn', { hasText: 'Hotovo' }).click();
  await page.waitForTimeout(200);

  /* Zadání pro model se dá přepsat — bez něj se nepovedená vrstva nespraví */
  await page.locator('.zk-karta .zk-karta-btns .icon-btn').first().click();
  await page.waitForTimeout(400);
  const zadani = await page.evaluate(() => ({
    pole: document.querySelectorAll('.zk-zadani textarea').length,
    text: (document.querySelector('.zk-zadani textarea')?.value ?? '').slice(0, 40),
    zpet: !!document.querySelector('.zk-zadani .btn')
  }));
  say('  zadání pro model jde přepsat a vrátit', zadani.pole === 1 && zadani.zpet, zadani.text);

  await page.locator('.zk-head-right .tab', { hasText: 'Produkty' }).click();
  await page.waitForTimeout(600);
  /*
   * Na modelu (Patrik, 25. 11.): bez přípravy AI — vykreslit, zkontrolovat
   * na modelu, schválit. Mřížka ukazuje, na čem AI zrovna kreslí, a kreslí
   * se několik kusů naráz.
   */
  await page.waitForTimeout(400);
  const mrizka = await page.evaluate(() => ({
    karet: document.querySelectorAll('.zk-karta-produktu').length,
    model: !!document.querySelector('.zk-karta-produktu .zk-karta-model img'),
    kresli: (document.querySelector('.zk-karta-produktu.kresli .zk-karta-kresli')?.textContent ?? '').replace(/\s+/g, ' '),
    nesedi: (document.querySelector('.zk-karta-produktu.kresba-nesedi .zk-karta-potiz')?.textContent ?? ''),
    hlava: (document.querySelector('.zk-lista')?.textContent ?? '').replace(/\s+/g, ' '),
    ukotvena: getComputedStyle(document.querySelector('.zk-lista')).position === 'sticky',
    priprava: /Připravit AI/.test(document.querySelector('.zk-schvaleni')?.textContent ?? '')
  }));
  await page.locator('.zk-lista input[aria-label="Vybrat vše"]').check();
  const lista = (await page.locator('.zk-lista').textContent() ?? '').replace(/\s+/g, ' ');
  say('na modelu: mřížka produktů, na čem AI kreslí (s časem), nesedící s důvodem, bez přípravy AI',
    mrizka.karet === 4 && mrizka.model && /AI kreslí/.test(mrizka.kresli) && /\d:\d\d/.test(mrizka.kresli)
      && /Barvy/.test(mrizka.nesedi) && /Vykreslit nevykreslené \(12\)/.test(mrizka.hlava) && /naráz/.test(mrizka.hlava) && !mrizka.priprava
      && mrizka.ukotvena && /Nesedí\s*1/.test(mrizka.hlava),
    `${mrizka.karet} karet · ${mrizka.kresli} · ${mrizka.hlava.slice(0, 120)}`);
  say('  výběr: vykreslit, schválit, zamítnout najednou',
    /Vybráno 4/.test(lista) && /Vykreslit AI/.test(lista) && /Schválit/.test(lista) && /Zamítnout/.test(lista), lista.slice(0, 100));
  await page.screenshot({ path: path.join(SHOTS, 'okno-kabina-mrizka.png') });
  await page.locator('.zk-lista input[aria-label="Vybrat vše"]').uncheck();
  /* Hledání v liště zúží mřížku; lišta zůstane nahoře i po posunu */
  await page.locator('.zk-lista input[type="search"]').fill('kapes');
  await page.waitForTimeout(200);
  const hledani = await page.evaluate(() => document.querySelectorAll('.zk-karta-produktu').length);
  await page.locator('.zk-lista input[type="search"]').fill('');
  say('  hledání v ukotvené liště zúží mřížku', hledani === 1, `${hledani} karet`);
  await page.locator('.zk-karta-produktu', { hasText: 'květy' }).first().click();
  await page.waitForTimeout(500);
  const schvaleni = await page.evaluate(() => {
    const el = document.querySelector('.zk-popup');
    return {
      nazev: el?.querySelector('.zk-schvaleni-nazev h3')?.textContent ?? '',
      model: !!el?.querySelector('.zk-schvaleni-model img'),
      fotek: el?.querySelectorAll('.zk-schvaleni-fotky figure').length ?? 0,
      vlastni: el?.querySelectorAll('.zk-schvaleni-fotky .zk-vlastni-fotka').length ?? 0,
      pridat: /Fotka pro kabinu/.test(el?.querySelector('.zk-pridat-fotku')?.textContent ?? ''),
      odznakAi: el?.querySelector('.zk-odznak-ai-ok')?.textContent ?? '',
      overitVse: [...document.querySelectorAll('.zk-lista button')].map(one => one.textContent.replace(/\s+/g, ' ').trim()).find(one => /ověřené AI/.test(one)) ?? '',
      tlacitka: [...(el?.querySelectorAll('.zk-schvaleni-tlacitka .btn') ?? [])].map(one => one.textContent.replace(/\s+/g, ' ').trim()).join(' | '),
      /* Akce hned pod názvem, nad poznámkou a fotkami */
      nahore: !!el?.querySelector('.zk-detail-hlava .zk-schvaleni-tlacitka'),
      poznamka: el?.querySelector('.zk-poznamka textarea')?.placeholder ?? ''
    };
  });
  say('  klik na kartu: velký náhled na modelu, fotky výrobku, schválit / znovu / zamítnout',
    /květy/.test(schvaleni.nazev) && schvaleni.model && schvaleni.fotek === 4 && /Schválit a další/.test(schvaleni.tlacitka)
      && /Vykreslit znovu/.test(schvaleni.tlacitka) && /Zamítnout/.test(schvaleni.tlacitka) && schvaleni.nahore, schvaleni.tlacitka);
  say('  fotka pro kabinu: nahraná je mezi fotkami první, tlačítko na další; kontrola AI má štítek a hromadné schválení',
    schvaleni.vlastni === 1 && schvaleni.pridat && /AI: sedí/.test(schvaleni.odznakAi) && /Schválit ověřené AI \(1\)/.test(schvaleni.overitVse),
    `${schvaleni.vlastni} vlastní · ${schvaleni.odznakAi} · ${schvaleni.overitVse}`);
  await page.locator('.zk-poznamka textarea').fill('jeden vodorovný pruh ve třetině délky');
  await page.locator('.zk-schvaleni-nazev h3').click();
  await page.waitForTimeout(300);
  const poznamka = await page.evaluate(() => (window.__calls || []).filter(one => one[0] === 'zk:poznamka').pop() || null);
  say('  poznámka pro AI (jeden pruh, lem…) se uloží k výrobku', !!poznamka && poznamka[1] === 'KRA1' && /pruh/.test(poznamka[2]),
    poznamka ? JSON.stringify(poznamka.slice(1)) : 'nic se neposlalo');
  /* Jak se výrobek kreslí — ručně přepnutelné (fotka / vzorek / lem / AI) */
  const zpusobSel = page.locator('select[aria-label="Jak kreslit"]');
  const zpusobVidet = await zpusobSel.count();
  if (zpusobVidet) { await zpusobSel.selectOption('vzorek'); await page.waitForTimeout(200); }
  const zpusobVolani = await page.evaluate(() => (window.__calls || []).filter(one => one[0] === 'zk:zpusob').pop() || null);
  say('  v detailu jde přepnout, jak se kreslí (např. vzorkem bez AI)', zpusobVidet === 1 && !!zpusobVolani && zpusobVolani[2] === 'vzorek',
    zpusobVolani ? JSON.stringify(zpusobVolani.slice(1)) : `výběr ${zpusobVidet}`);
  const bezAiBtn = await page.locator('.zk-lista button', { hasText: 'Bez AI' }).count();
  say('  tlačítko „Bez AI" v liště (zdarma, co jde bez AI)', bezAiBtn === 1, String(bezAiBtn));
  await page.screenshot({ path: path.join(SHOTS, 'okno-kabina-schvaleni.png') });
  await page.locator('.zk-schvaleni-nazev h3').click();
  await page.keyboard.press('Enter');
  await page.waitForTimeout(300);
  const schvalil = await page.evaluate(() => (window.__calls || []).filter(one => one[0] === 'zk:schval-produkt').pop() || null);
  say('  Enter schválí a jde na další', !!schvalil && schvalil[1] === 'KRA1' && schvalil[2] === 'schvalit',
    schvalil ? JSON.stringify(schvalil.slice(1)) : 'nic se neposlalo');
  await page.keyboard.press('Escape');
  await page.locator('.zk-produkty-pohled .pk-seg-btn', { hasText: 'Zařazení' }).click();
  await page.waitForTimeout(400);
  const produkty = await page.evaluate(() => ({
    radku: document.querySelectorAll('.zk-radek').length,
    bezTypu: [...document.querySelectorAll('.zk-radek select')]
      .filter(one => one.value === '').length,
    barvy: document.querySelectorAll('.zk-radek input[type="color"]').length
  }));
  say('produkty jdou zařadit a obarvit ručně',
    produkty.radku === 4 && produkty.barvy === 4 && produkty.bezTypu === 1,
    `${produkty.radku} řádků, ${produkty.bezTypu} nezařazený`);
  /*
   * Sada čeká na kontrolu: jde první, řekne proč a ke každému kusu se dá
   * nahrát fotka jen té jedné věci (Patrik, 23. 11.).
   */
  const sadaVOkne = await page.evaluate(() => {
    const prvni = document.querySelector('.zk-tabulka .zk-produkt');
    return {
      ceka: prvni?.classList.contains('ceka'),
      nazev: (prvni?.querySelector('.zk-radek-text b')?.textContent ?? '').trim(),
      rada: (prvni?.querySelector('.zk-sada-rada')?.textContent ?? '').trim(),
      kusu: prvni?.querySelectorAll('.zk-sada-kus').length ?? 0,
      nahrat: [...(prvni?.querySelectorAll('.zk-sada-kus .btn') ?? [])].filter(one => /Nahrát fotku/.test(one.textContent)).length,
      aiKusu: prvni?.querySelectorAll('.zk-ai-kus').length ?? 0,
      aiText: (prvni?.querySelector('.zk-ai')?.textContent ?? '').replace(/\s+/g, ' ').trim(),
      tlacitkoAi: !!document.querySelector('.zk-ai-rozpoznani .btn')
    };
  });
  say('sada čekající na kontrolu je nahoře a ke každému kusu jde nahrát fotku',
    sadaVOkne.ceka && /Sada/.test(sadaVOkne.nazev) && /fajfkou/.test(sadaVOkne.rada) && sadaVOkne.kusu === 2 && sadaVOkne.nahrat === 2,
    `${sadaVOkne.nazev} · ${sadaVOkne.kusu} kusy · ${sadaVOkne.rada.slice(0, 60)}`);
  await page.locator('.zk-tabulka').screenshot({ path: path.join(SHOTS, 'okno-kabina-produkty.png') });

  /*
   * Prodej z kabiny (Patrik, 5. 12.): sleva za víc kusů s kódem z Upgates,
   * doprava zdarma, vzhled e-mailem a připomínky přes Resend. Nahoře čísla,
   * ať je vidět, jestli to vydělává.
   */
  await page.locator('.zk-head-right .tab', { hasText: 'Prodej' }).click();
  await page.waitForTimeout(500);
  const prodejOkno = await page.evaluate(() => ({
    sekce: [...document.querySelectorAll('.zk-prodej h3')].map(one => one.textContent.trim()),
    cisla: [...document.querySelectorAll('.zk-prodej-cisla b')].map(one => one.textContent.trim()),
    stupne: document.querySelectorAll('.zk-prodej-stupen').length,
    kod: [...document.querySelectorAll('.zk-prodej-stupen input')].map(one => one.value).join(' '),
    kroky: document.querySelectorAll('.zk-prodej-krok').length,
    vypnuty: document.querySelectorAll('.zk-prodej-krok.vypnuto').length,
    zajemci: document.querySelectorAll('.zk-prodej-tabulka tbody tr').length,
    jazyky: [...document.querySelectorAll('.zk-prodej-lista .seg button')].map(one => one.textContent.trim()).join('/')
  }));
  say('Zkušebna › Prodej: čísla, sleva od hodnoty s kódem, doprava, e-maily a zájemci',
    prodejOkno.sekce.join('|') === 'Jak to vydělává|Sleva od hodnoty nákupu|Doprava zdarma|Vzhled e-mailem a připomínky|Zájemci'
      && prodejOkno.cisla[0] === '14' && /4/.test(prodejOkno.cisla[3]) && prodejOkno.stupne === 1 && /KABINA10/.test(prodejOkno.kod) && /1500/.test(prodejOkno.kod)
      && prodejOkno.kroky === 2 && prodejOkno.vypnuty === 1 && prodejOkno.zajemci === 2 && prodejOkno.jazyky === 'CZ/SK/EN',
    `${prodejOkno.sekce.join(' · ')} · ${prodejOkno.cisla.join(', ')}`);
  await page.locator('.zk-prodej-lista .seg button', { hasText: 'SK' }).click();
  await page.waitForTimeout(150);
  const prodejSk = await page.evaluate(() => [...document.querySelectorAll('.zk-prodej-stupen input')].map(one => one.value).join(' '));
  say('  přepínač jazyka přepne texty na slovenské', /zľavu 10 %/.test(prodejSk), prodejSk);
  /* Patrik (20. 12.): „slevový kód může být pro každý jazyk jiný" — kód CZ/SK/EN vedle sebe, i u připomínky */
  /* … „a i text/název slevy může být v každém jazyku jiný" — CZ, SK a EN vedle sebe, nezávisle na přepínači */
  const kodyJazyku = await page.evaluate(() => {
    const hodnoty = (sel) => [...document.querySelectorAll(sel)].map(one => one.value).join('/');
    return {
      jazyky: [...document.querySelectorAll('.zk-prodej-stupen .zk-prodej-jazyk')].map(one => one.textContent.trim()).join('/'),
      kod: hodnoty('.zk-prodej-stupen .zk-prodej-kod'),
      sleva: hodnoty('.zk-prodej-stupen .zk-prodej-sleva'),
      krokKod: [...document.querySelectorAll('.zk-prodej-krok')].map(k => [...k.querySelectorAll('input.zk-prodej-kod')].map(one => one.value).join('/')).join(' | '),
      krokSleva: [...document.querySelectorAll('.zk-prodej-krok')].map(k => [...k.querySelectorAll('.zk-prodej-sleva')].map(one => one.value).join('/')).join(' | ')
    };
  });
  say('  kód i text slevy pro každý jazyk zvlášť, vedle sebe (sleva od hodnoty i kupón v připomínce)',
    kodyJazyku.jazyky === 'CZ/SK/EN' && kodyJazyku.kod === 'KABINA10/KABINA10SK/LOOK10' && kodyJazyku.sleva === 'slevu 10 %/zľavu 10 %/10% off'
      && /VZHLED10\/VZHLAD10\/$/.test(kodyJazyku.krokKod) && /slevu 10 %\/\/$/.test(kodyJazyku.krokSleva),
    JSON.stringify(kodyJazyku));
  const nahledSouhlasu = await page.evaluate(() => ({
    text: (document.querySelector('.zk-prodej-souhlas-nahled')?.textContent ?? '').replace(/\s+/g, ' ').trim(),
    povinny: (document.querySelector('.zk-prodej-souhlas-nahled')?.parentElement?.textContent ?? '').includes('souhlas je povinný')
  }));
  say('  souhlas: náhled, texty k úpravě a volba „povinný"',
    /Súhlasím so zasielaním/.test(nahledSouhlasu.text) && nahledSouhlasu.povinny, nahledSouhlasu.text);
  await page.locator('.zk-prodej').screenshot({ path: path.join(SHOTS, 'okno-kabina-prodej.png') });
  await page.locator('.zk-prodej-krok').nth(1).screenshot({ path: path.join(SHOTS, 'okno-kabina-prodej-kupon.png') });

  await page.locator('.zk-head-right .tab', { hasText: 'Nastavení' }).click();
  await page.waitForTimeout(500);
  const nastaveni = await page.evaluate(() => ({
    sekci: [...document.querySelectorAll('.zk-nastaveni h3')].map(one => one.textContent.trim()),
    modely: document.querySelectorAll('.zk-model').length,
    utrata: (document.querySelector('.zk-rada .desc')?.textContent ?? '').replace(/\s+/g, ' ').trim(),
    zavadec: (document.querySelector('.zk-zavadec')?.value ?? '').slice(0, 40),
    kategorii: document.querySelectorAll('.zk-kategorie label').length,
    kategoriePolí: document.querySelectorAll('.zk-kategorie input').length,
    prvniKategorie: document.querySelector('.zk-kategorie input')?.value ?? '',
    kvality: [...document.querySelectorAll('.zk-nastaveni input[name="zkkvalita"]')].length,
    cenaKvality: ([...document.querySelectorAll('.zk-nastaveni .zk-model')]
      .find(one => /Nízká/.test(one.textContent ?? ''))?.textContent ?? '')
      .replace(/\s+/g, ' ').trim(),
    dil: [...document.querySelectorAll('.zk-nastaveni .desc')]
      .map(one => one.textContent.replace(/\s+/g, ' ').trim())
      .find(one => /120 cm →/.test(one)) ?? ''
  }));
  say('nastavení drží klíč, model, strop i větu o osobní radě',
    nastaveni.sekci.length === 12 && nastaveni.sekci.includes('Synchronizace mezi počítači') && nastaveni.sekci.includes('Revize podkladů') && nastaveni.sekci.includes('Kontrola AI po vykreslení') && nastaveni.modely >= 2,
    nastaveni.sekci.join(' · '));
  /*
   * Cena za obrázek musí být vidět u každé kvality. Projet řetěz nízkou
   * kvalitou stojí čtvrtinu — a to je rozdíl mezi „zkusím to" a „radši
   * ne".
   */
  say('  a u kvality je vidět, co stojí obrázek',
    nastaveni.kvality === 3 && /za obrázek/.test(nastaveni.cenaKvality),
    nastaveni.cenaKvality);
  say('  a je vidět, kolik se tenhle měsíc utratilo',
    /utraceno/.test(nastaveni.utrata), nastaveni.utrata.slice(0, 60));
  /* Zavaděč je to jediné, co se vkládá do šablony — musí jít zkopírovat */
  say('  zavaděč do šablony je po vystavení k dispozici',
    /zavaděč/.test(nastaveni.zavadec), nastaveni.zavadec || 'chybí');
  say('  pobídky mají odkaz do kategorie pro každou jazykovou verzi',
    /* Kravaty, kšandy, kapesníčky — pásky Quentino neprodává */
    nastaveni.kategorii === 3 && nastaveni.kategoriePolí === 9,
    `${nastaveni.kategorii} kategorií, ${nastaveni.kategoriePolí} polí`);
  /*
   * Poměr pro radu s velikostí je číslo, kterému nikdo nerozumí, dokud
   * nevidí, co z něj vyjde. Proto je u něj příklad na dítě i dospělého.
   */
  say('  u poměru pro velikost kšand je vidět, co z něj vyjde',
    /120 cm → 74 cm/.test(nastaveni.dil), nastaveni.dil || 'bez příkladu');
  await page.screenshot({ path: path.join(SHOTS, 'okno-kabina-nastaveni.png') });
  await page.close();
}

/* ---------- zkušební kabina na e-shopu ---------- */

/*
 * Zkouška toho, co uvidí zákazník — na tomtéž zavaděči a tomtéž skriptu,
 * které se vkládají do e-shopu, a na stránkách se stejnou stavbou, jakou
 * má quentino.cz.
 *
 * Měří se to, co se okem neposoudí:
 *  1. **že se do kliknutí nic nestahuje** — kvůli rychlosti načítání i
 *     kvůli hodnocení u Googlu; tlačítka smí přibýt, data ne,
 *  2. **že zvolená barva vyjde přesně** — to je celé jádro kabiny,
 *  3. **že kšandy schovají sako** a dá se to přebít,
 *  4. **že počty a velikosti dojdou do košíku** tak, jak si je zákazník
 *     nastavil — tedy formulářem z detailu, protože adresa velikost
 *     nepřenese,
 *  5. **že kabina přežije odchod na jinou stránku**, protože doplňky se
 *     vybírají prohlížením a každý odchod by jinak znamenal začínat znovu.
 */
{
  const page = await browser.newPage({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
  page.on('pageerror', e => problems.push(`kabina: chyba stránky: ${e.message}`));
  page.on('console', m => {
    if (m.type() === 'error' && !/favicon/.test(m.text())) problems.push(`kabina: konzole: ${m.text()}`);
  });

  /*
   * Nabídka „Uložit si vzhled na později?" při zavírání má vlastní zkoušku
   * níž; tady by každé zavření s vybranými kusy zastavila.
   */
  await page.addInitScript(() => { try { sessionStorage.setItem('quentino-kabina-ulozit', '1'); } catch (e) { /* nic */ } });
  await page.goto('http://localhost:4324/kabina.html', { waitUntil: 'load' });
  await page.waitForTimeout(150);
  const hnedPoNacteni = await page.evaluate(() => ({
    skript: document.querySelectorAll('script[src*="kabina.js"]').length,
    data: performance.getEntriesByType('resource').filter(one => /kabina-data|kabina\.js/.test(one.name)).length,
    okno: document.querySelectorAll('.qkb').length
  }));
  say('kabina se do kliknutí nestahuje',
    hnedPoNacteni.skript === 0 && hnedPoNacteni.data === 0 && hnedPoNacteni.okno === 0,
    `skriptů ${hnedPoNacteni.skript}, stažení ${hnedPoNacteni.data}`);
  say('  a zavaděč se vejde do pole v administraci',
    KABINA_ZAVADEC.length > 500 && KABINA_ZAVADEC.length < 12000,
    `zavaděč ${Math.round(KABINA_ZAVADEC.length / 1000)} tisíc znaků, kabina ${Math.round(KABINA_SCRIPT.length / 1000)}`);

  await page.waitForSelector('.qkbz-karta', { timeout: 4000 });
  const tlacitka = await page.evaluate(() => ({
    karet: document.querySelectorAll('article.card-item').length,
    nasich: document.querySelectorAll('.qkbz-karta').length,
    vOdkazu: [...document.querySelectorAll('.qkbz-karta')].filter(one => one.closest('a')).length,
    nadObrazkem: [...document.querySelectorAll('.qkbz-karta')]
      .filter(one => one.previousElementSibling && one.previousElementSibling.classList.contains('p-i-media')).length
  }));
  say('ve výpisu přibude tlačítko u každé karty',
    tlacitka.nasich === tlacitka.karet && tlacitka.karet >= 5,
    `${tlacitka.nasich} z ${tlacitka.karet} karet`);
  /*
   * Obrázek v kartě je odkaz na produkt. Kdyby tlačítko leželo v něm,
   * kliknutí by odešlo na produkt a kabina by se nikdy neotevřela.
   */
  say('  a leží nad obrázkem, ne v odkazu na produkt',
    tlacitka.vOdkazu === 0 && tlacitka.nadObrazkem === tlacitka.nasich,
    `v odkazu ${tlacitka.vOdkazu}, nad obrázkem ${tlacitka.nadObrazkem}`);

  /* Teprve kliknutí stáhne kabinu a nasadí produkt z té karty */
  await page.evaluate(() => {
    const karta = [...document.querySelectorAll('article.card-item')]
      .find(one => /burgundská/.test(one.textContent));
    karta.querySelector('.qkbz-karta').click();
  });
  await page.waitForSelector('.qkb-kus', { timeout: 6000 });
  await page.waitForTimeout(700);

  const poKliknuti = await page.evaluate(() => ({
    okno: document.querySelectorAll('.qkb').length,
    platno: !!document.querySelector('.qkb-platno canvas'),
    kusy: [...document.querySelectorAll('.qkb-kus-nazev')].map(one => one.textContent.trim()),
    suma: (document.querySelector('.qkb-suma b')?.textContent ?? '').trim(),
    kontakt: (document.querySelector('.qkb-kontakt')?.textContent ?? '').trim()
  }));
  say('kliknutí ve výpisu otevře kabinu s tím produktem',
    poKliknuti.okno === 1 && poKliknuti.platno && poKliknuti.kusy.some(one => /burgundská/.test(one)),
    poKliknuti.kusy.join(' · ') || 'nic');
  say('  a cena je vidět hned, bez hledání',
    /690/.test(poKliknuti.suma), poKliknuti.suma);
  say('  že poradíme i osobně, je vidět pořád',
    /osobně/.test(poKliknuti.kontakt) && /607/.test(poKliknuti.kontakt),
    poKliknuti.kontakt.slice(0, 70));

  /* Na mobilu se nesmí nic rozlézt do strany a tlačítko do košíku musí být vidět */
  const mobil = await page.evaluate(() => {
    const okno = document.querySelector('.qkb');
    const kosik = document.querySelector('.qkb-kosik');
    const r = kosik.getBoundingClientRect();
    return {
      sirka: okno.scrollWidth - okno.clientWidth,
      kosikVidi: r.top >= 0 && r.bottom <= window.innerHeight && r.width > 60,
      model: document.querySelector('.qkb-platno canvas').getBoundingClientRect().height
    };
  });
  say('na mobilu se nic nerozlézá a „do košíku" je vidět bez posouvání',
    mobil.sirka <= 1 && mobil.kosikVidi && mobil.model > 120,
    `přetečení ${mobil.sirka} px, model ${Math.round(mobil.model)} px`);

  /* Opravdu se něco nakreslilo, ne prázdné plátno */
  const nakresleno = await page.evaluate(() => {
    const c = document.querySelector('.qkb-platno canvas');
    const data = c.getContext('2d').getImageData(0, 0, c.width, c.height).data;
    let kusu = 0;
    for (let i = 3; i < data.length; i += 4) if (data[i] > 20) kusu++;
    return { kusu, celkem: data.length / 4 };
  });
  say('  na plátně je model, ne prázdno', nakresleno.kusu > 2000,
    `${nakresleno.kusu} z ${nakresleno.celkem} bodů`);

  /*
   * Body na modelu. Prázdné místo samo řekne „sem patří kapesníček" —
   * ve výpisu kategorií by to zákazník nehledal.
   */
  const body = await page.evaluate(() => [...document.querySelectorAll('.qkb-bod')].map(one => ({
    typ: one.getAttribute('data-typ'),
    obsazeno: one.getAttribute('data-obsazeno'),
    popis: one.getAttribute('title'),
    x: one.style.left, y: one.style.top
  })));
  say('na modelu jsou body k přidání dalšího doplňku',
    body.length >= 2 && body.every(one => one.popis && one.x && one.y),
    body.map(one => one.typ).join(' · '));
  /*
   * Na obsazeném místě bod není. Fajfka ležela přímo na uzlu kravaty a
   * zakrývala to, kvůli čemu tu zákazník je (Patrik, 23. 11.).
   */
  const stitky = await page.evaluate(() => {
    const c = document.querySelector('.qkb-platno canvas').getBoundingClientRect();
    return [...document.querySelectorAll('.qkb-pridavek')].map(one => {
      const r = one.getBoundingClientRect();
      return { text: one.textContent.trim(), vlevo: r.right < c.left + c.width * 0.5, nahore: r.bottom < c.top + c.height * 0.35, bod: one.getAttribute('data-typ') };
    });
  });
  say('  co se přidá, říkají štítky v rohu (na modelu jen malý bod)',
    stitky.length === body.length && stitky.every(one => one.vlevo && one.nahore && /^\+/.test(one.text)), JSON.stringify(stitky));
  say('  a obsazené místo (kravata) bodem nezakrývá',
    !body.some(one => one.typ === 'kravata'), body.map(one => one.typ).join(' · '));

  /* Kliknutí na bod otevře výběr jen z té kategorie */
  await page.locator('.qkb-bod[data-typ="kapesnicek"]').click();
  await page.waitForTimeout(400);
  const vyberKapesnicku = await page.evaluate(() => ({
    nadpis: (document.querySelector('.qkb-hledani-blok h3')?.textContent ?? '').trim(),
    nalezeno: [...document.querySelectorAll('.qkb-mrizka .qkb-karta b')].map(one => one.textContent.trim()),
    kategorie: (document.querySelector('.qkb-hledani-blok a')?.getAttribute('href') ?? '')
  }));
  say('bod na modelu nabídne jen tu kategorii',
    vyberKapesnicku.nalezeno.length === 1 && /Kapesníček/.test(vyberKapesnicku.nalezeno[0]),
    `${vyberKapesnicku.nadpis}: ${vyberKapesnicku.nalezeno.join(', ')}`);
  say('  a odkaz do kategorie e-shopu, když je zadaný',
    vyberKapesnicku.kategorie === '/kapesnicky', vyberKapesnicku.kategorie || 'žádný');

  await page.locator('.qkb-mrizka .qkb-karta').first().click();
  await page.waitForTimeout(900);

  /*
   * Vzorek stažený jako soubor. Po vystavení na web jsou takhle všechny:
   * v seznamu je jen adresa, obrázek se stáhne teprve tehdy, až je ten
   * kus na modelu. Jinak by si každý zákazník stáhl dva megabajty
   * vzorků, ze kterých uvidí jeden.
   */
  say('vzorek ze souboru se stáhne, až je kus na modelu',
    await page.evaluate(() => performance.getEntriesByType('resource')
      .some(one => /vzorek-kapesnicek\.png/.test(one.name))),
    'vzorek-kapesnicek.png');

  /*
   * A teď to hlavní: zvolená barva musí na plátně vyjít **přesně**.
   * Kdyby se mapa světla posunula, byl by každý oblek o stupeň jinak a
   * nikdo by nepoznal proč.
   */
  await page.locator('.qkb-chip-hlavni', { hasText: 'Oblek a postava' }).click();
  await page.waitForTimeout(300);
  /*
   * Úprava modelu má jasnou cestu zpátky (Patrik, 23. 11.: „nemá jasný
   * způsob, jak se vrátit zpět, křížek působí, že zavře celou kabinu").
   * Model zůstává vidět, nahoře je „Zpět", dole „Hotovo", a zpět
   * v telefonu zavře úpravu, ne kabinu.
   */
  const panel = await page.evaluate(() => ({
    zpet: (document.querySelector('.qkb-zavoj .qkb-zpet')?.textContent ?? '').trim(),
    hotovo: (document.querySelector('.qkb-zavoj .qkb-panel-pata .qkb-kosik')?.textContent ?? '').trim(),
    modelVidet: (() => {
      const r = document.querySelector('.qkb-platno canvas')?.getBoundingClientRect();
      return !!r && r.bottom > 40 && r.top < window.innerHeight;
    })(),
    historie: history.state && history.state.qkb
  }));
  say('úprava modelu má „Zpět" a „Hotovo" a model zůstává vidět',
    /Zpět/.test(panel.zpet) && /Hotovo/.test(panel.hotovo) && panel.modelVidet && panel.historie === 2,
    `${panel.zpet} · ${panel.hotovo} · model ${panel.modelVidet ? 'vidět' : 'schovaný'}`);
  /*
   * Oblek a postava jako seznam rozbalovacích řádků (Patrik, 21. 12.:
   * „nastavení kalhot úplně zapadlo… chci to přehledné, stručné, jasné").
   * Každý kus má svůj řádek s barvou v souhrnu, rozbalený je jen jeden,
   * a oblek jde pořád jedním klepnutím — sako s vypínačem „Kalhoty ve
   * stejné barvě".
   */
  const radky = await page.evaluate(() => [...document.querySelectorAll('.qkb-zavoj .qkb-sekce')].map(one => ({
    id: one.dataset.sekce,
    nazev: one.querySelector('.qkb-sekce-nazev')?.textContent,
    souhrn: one.querySelector('.qkb-sekce-text')?.textContent,
    otevreny: one.hasAttribute('data-otevrena')
  })));
  say('oblek a postava: řádek pro každý kus, kalhoty vidět, nic rozbalené',
    ['sako', 'kalhoty', 'kosile', 'kdo'].every(id => radky.some(r => r.id === id && r.souhrn)) && !radky.some(r => r.otevreny),
    radky.map(r => `${r.nazev}: ${r.souhrn}`).join(' | '));
  await page.locator('.qkb-sekce[data-sekce="sako"] .qkb-sekce-hlava').click();
  await page.waitForTimeout(300);
  await page.locator('.qkb-sekce[data-sekce="kalhoty"] .qkb-sekce-hlava').click();
  await page.waitForTimeout(300);
  const jedenOtevreny = await page.evaluate(() => [...document.querySelectorAll('.qkb-zavoj .qkb-sekce[data-otevrena]')].map(one => one.dataset.sekce));
  say('  rozbalený je vždy jen jeden řádek', jedenOtevreny.length === 1 && jedenOtevreny[0] === 'kalhoty', jedenOtevreny.join(','));
  await page.locator('.qkb-sekce[data-sekce="sako"] .qkb-sekce-hlava').click();
  await page.waitForTimeout(300);
  await page.evaluate(() => {
    [...document.querySelectorAll('.qkb-sekce[data-sekce="sako"] .qkb-barva')].find(one => one.title === 'Námořnická modrá').click();
  });
  await page.waitForTimeout(600);
  const poOblek = await page.evaluate(() => ({
    sako: document.querySelector('.qkb-sekce[data-sekce="sako"] .qkb-sekce-text')?.textContent || '',
    kalhoty: document.querySelector('.qkb-sekce[data-sekce="kalhoty"] .qkb-sekce-text')?.textContent || '',
    spojeno: document.querySelector('.qkb-sekce[data-sekce="sako"] .qkb-spojit')?.getAttribute('aria-pressed')
  }));
  say('  barva saka obleče i kalhoty, dokud je vypínač zapnutý',
    /Námořnická/.test(poOblek.sako) && /Námořnická/.test(poOblek.kalhoty) && poOblek.spojeno === 'true', JSON.stringify(poOblek));
  const barvaNaPlatne = await page.evaluate(() => {
    const c = document.querySelector('.qkb-platno canvas');
    /* Uprostřed levého dílu saka, kde má mapa světla polotón — přepočteno do výřezu */
    const x = Number(c.dataset.x); const y = Number(c.dataset.y); const m = Number(c.dataset.m);
    const bod = c.getContext('2d').getImageData(Math.round((78 - x) * m), Math.round((150 - y) * m), 1, 1).data;
    return [bod[0], bod[1], bod[2]];
  });
  say('zvolená barva obleku vyjde na plátně přesně',
    barvaNaPlatne[0] === 0x1f && barvaNaPlatne[1] === 0x2d && barvaNaPlatne[2] === 0x4d,
    `rgb(${barvaNaPlatne.join(', ')}) místo rgb(31, 45, 77)`);
  /*
   * Podpaží pod sakem (Patrik, 21. 12.: „špatně to ořezává tu díru mezi
   * rukama a tělem"). Rukáv saka je o pár bodů vedle ruky z fotky: co
   * z ruky přečnívá a co je v uzavřené díře mezi rukávem a tělem, se
   * pod sakem vymaže. Výstřih uprostřed a ruka pod rukávem zůstanou.
   */
  const podpazi = await page.evaluate(() => {
    const kresli = (fn) => { const c = document.createElement('canvas'); c.width = 200; c.height = 300; const g = c.getContext('2d'); g.fillStyle = '#fff'; fn(g); return c.toDataURL('image/png'); };
    const postava = kresli(g => {
      g.fillRect(40, 40, 120, 20);   /* ramena */
      g.fillRect(70, 60, 60, 220);   /* trup */
      g.fillRect(40, 60, 23, 160);   /* levá ruka i s dlaní */
      g.fillRect(138, 60, 23, 160);  /* pravá ruka */
    });
    const sako = kresli(g => {
      g.fillRect(36, 40, 128, 20);   /* ramena */
      g.fillRect(68, 60, 28, 180);   /* levý díl */
      g.fillRect(104, 60, 28, 180);  /* pravý díl (mezi nimi výstřih) */
      g.fillRect(36, 60, 25, 130);   /* levý rukáv: ruka o 2 body přečnívá dovnitř */
      g.fillRect(140, 60, 19, 130);  /* pravý rukáv: ruka přečnívá z obou stran */
      g.fillRect(36, 180, 60, 10);   /* rukáv u pasu přiléhá — podpaží je uzavřené */
      g.fillRect(104, 180, 55, 10);
    });
    return window.quentinoKabina.podpazi(sako, postava, 200, 300, 100,
      [[61, 120], [65, 120], [135, 120], [138, 120], [160, 120], [100, 120], [50, 210], [150, 120], [80, 120]]);
  });
  say('  pod sakem se vymaže podpaží a proužek ruky vedle rukávu, výstřih a dlaň zůstanou',
    JSON.stringify(podpazi) === JSON.stringify([true, true, true, true, true, false, false, false, false]),
    JSON.stringify(podpazi));
  /*
   * Mezera mezi rukávem a bokem (Patrik, 22. 12.: „stále to tam nějak
   * splývá… jako by mezi rukávem a tělem bylo nějaké modré pozadí").
   * Ruka na fotce visí volně, model ale rukáv nakreslil přes bok a
   * mezeru vyplnil tmavým pruhem — ten se vystřihne. Kde tmavý pruh
   * není, sako zůstane celé.
   */
  const mezeraRukavu = await page.evaluate(() => {
    const kresli = (fn) => { const c = document.createElement('canvas'); c.width = 200; c.height = 300; const g = c.getContext('2d'); fn(g); return c.toDataURL('image/png'); };
    const postava = kresli(g => {
      g.fillStyle = '#fff';
      g.fillRect(40, 40, 120, 20); g.fillRect(70, 60, 60, 220); g.fillRect(40, 60, 23, 160); g.fillRect(138, 60, 23, 160);
    });
    const sako = kresli(g => {
      g.fillStyle = '#808080'; g.fillRect(36, 40, 128, 200);
      g.fillStyle = '#3c3c3c'; g.fillRect(63, 60, 5, 130); g.fillRect(132, 60, 5, 130);
    });
    return window.quentinoKabina.mezeraRukavu(sako, postava, 200, 300, 100,
      [[65, 120], [134, 120], [52, 120], [100, 120], [80, 120], [150, 120], [65, 230]]);
  });
  say('  rukáv přes bok saka: tmavý pruh mezi rukávem a bokem se vystřihne, jinde sako zůstane',
    !!mezeraRukavu && mezeraRukavu[0] < 40 && mezeraRukavu[1] < 40 && mezeraRukavu.slice(2).every(a => a === 255),
    JSON.stringify(mezeraRukavu));
  /*
   * Vlastní barva pro puntičkáře (Patrik, 22. 12.): pod paletou tlačítko
   * „Vlastní barva", plocha sytosti a jasu, odstín a kód. Zadaný kód
   * vyjde na plátně přesně a souhrn řádku ukáže „Vlastní barva".
   */
  await page.locator('.qkb-sekce[data-sekce="sako"] .qkb-vlastni-tlac').click();
  await page.waitForTimeout(300);
  const vyberVlastni = await page.evaluate(() => ({
    plocha: !!document.querySelector('.qkb-vlastni .qkb-sv'),
    odstin: !!document.querySelector('.qkb-vlastni .qkb-odstin-posuv'),
    kod: (document.querySelector('.qkb-vlastni .qkb-hex input')?.value || '')
  }));
  await page.locator('.qkb-vlastni .qkb-hex input').fill('7A1F2B');
  await page.locator('.qkb-vlastni .qkb-hex input').press('Enter');
  await page.waitForTimeout(700);
  const vlastniNaPlatne = await page.evaluate(() => {
    const c = document.querySelector('.qkb-platno canvas');
    const x = Number(c.dataset.x); const y = Number(c.dataset.y); const m = Number(c.dataset.m);
    const bod = c.getContext('2d').getImageData(Math.round((78 - x) * m), Math.round((150 - y) * m), 1, 1).data;
    return {
      barva: [bod[0], bod[1], bod[2]],
      souhrn: document.querySelector('.qkb-sekce[data-sekce="sako"] .qkb-sekce-text')?.textContent || '',
      tlacitko: (document.querySelector('.qkb-vlastni-tlac')?.textContent || '').trim(),
      otevreno: !!document.querySelector('.qkb-vlastni')
    };
  });
  say('vlastní barva: plocha, odstín a kód; zadaný kód vyjde na plátně přesně',
    vyberVlastni.plocha && vyberVlastni.odstin && vyberVlastni.kod === '1F2D4D'
      && vlastniNaPlatne.barva.join(',') === '122,31,43' && /Vlastní barva/.test(vlastniNaPlatne.souhrn) && /7A1F2B/.test(vlastniNaPlatne.tlacitko) && vlastniNaPlatne.otevreno,
    JSON.stringify({ ...vyberVlastni, ...vlastniNaPlatne }));
  /* Zpátky na námořnickou, ať další zkoušky měří jako dřív */
  await page.evaluate(() => {
    [...document.querySelectorAll('.qkb-sekce[data-sekce="sako"] .qkb-barva')].find(one => one.title === 'Námořnická modrá').click();
  });
  await page.waitForTimeout(500);
  /* Zpět v telefonu zavře úpravu modelu, ne celou kabinu */
  await page.goBack();
  await page.waitForTimeout(300);
  const poZpet = await page.evaluate(() => ({
    panel: !!document.querySelector('.qkb-zavoj'),
    kabina: document.querySelector('.qkb-pozadi')?.style.display
  }));
  say('  zpět v telefonu zavře úpravu, kabina zůstane',
    !poZpet.panel && poZpet.kabina === 'flex', JSON.stringify(poZpet));

  /*
   * Vzor se na modelu vydláždí. Kdyby se místo vzorku použila jedna
   * barva, byl by kostkovaný motýlek na modelu jednobarevný flek — a
   * zákazník by si koupil něco jiného, než co viděl.
   */
  /*
   * Na mobilu je výběr doplňků samostatné okno (Patrik, 5. 12.: „vyhledávání
   * kliknutím, vyskočí okno, ne vše pod sebou") — otevře ho „Přidat doplněk".
   */
  const predVyberem = await page.evaluate(() => ({
    skryty: getComputedStyle(document.querySelector('.qkb-hledani-blok')).display === 'none',
    tlacitko: !!document.querySelector('.qkb-pridat') && getComputedStyle(document.querySelector('.qkb-pridat')).display !== 'none'
  }));
  await page.locator('.qkb-pridat').click();
  await page.waitForTimeout(300);
  const vyberOkno = await page.evaluate(() => {
    const b = document.querySelector('.qkb-hledani-blok').getBoundingClientRect();
    const o = document.querySelector('.qkb').getBoundingClientRect();
    return { pres: b.width >= o.width - 2 && b.height >= o.height - 2, hotovo: !!document.querySelector('.qkb-vyber-zavrit') };
  });
  say('na mobilu je výběr doplňků schovaný za „Přidat doplněk" a otevře se přes kabinu',
    predVyberem.skryty && predVyberem.tlacitko && vyberOkno.pres && vyberOkno.hotovo, JSON.stringify({ ...predVyberem, ...vyberOkno }));
  await page.evaluate(() => {
    const pole = document.querySelector('.qkb-hledani input');
    pole.value = 'motýlek';
    pole.dispatchEvent(new Event('input', { bubbles: true }));
  });
  await page.waitForTimeout(400);
  const hledani = await page.evaluate(() =>
    [...document.querySelectorAll('.qkb-mrizka .qkb-karta b')].map(one => one.textContent.trim()));
  say('doplněk se dá najít rovnou v kabině',
    hledani.length === 1 && /Motýlek/.test(hledani[0]), hledani.join(', ') || 'nic');
  await page.locator('.qkb-mrizka .qkb-karta').first().click();
  await page.waitForTimeout(400);
  /* Na modelu už je kravata → kabina se zeptá, jestli vyměnit, nebo nechat oba */
  const dotaz = await page.evaluate(() => ({
    nadpis: document.querySelector('.qkb-dotaz h3')?.textContent ?? '',
    volby: [...document.querySelectorAll('.qkb-dotaz button')].map(one => one.textContent.trim())
  }));
  say('druhý kus stejného druhu: kabina se zeptá — vyměnit, nebo nechat oba',
    /už je/.test(dotaz.nadpis) && dotaz.volby.join('|') === 'Vyměnit|Nechat oba|Zrušit', `${dotaz.nadpis} · ${dotaz.volby.join(' | ')}`);
  await page.locator('.qkb-dotaz-hlavni').click();
  await page.waitForTimeout(700);
  const poVyberu = await page.evaluate(() => ({
    vyberZavren: !document.querySelector('.qkb').classList.contains('qkb-hledam'),
    kusy: [...document.querySelectorAll('.qkb-kusy .qkb-kus:not(.qkb-kus-schovany) .qkb-kus-nazev')].map(one => one.textContent.trim()),
    odlozene: document.querySelectorAll('.qkb-kus-schovany').length
  }));
  say('  „Vyměnit": nový na modelu, starý pryč, výběr se zavře a je vidět model',
    poVyberu.vyberZavren && poVyberu.kusy.some(one => /Motýlek/.test(one)) && !poVyberu.kusy.some(one => /burgundská/.test(one))
      && poVyberu.odlozene === 0, JSON.stringify(poVyberu));
  const vzorNaModelu = await page.evaluate(() => {
    const c = document.querySelector('.qkb-platno canvas');
    const ctx = c.getContext('2d');
    const x0 = Number(c.dataset.x); const y0 = Number(c.dataset.y); const m = Number(c.dataset.m);
    const barvy = new Set();
    for (let x = 90; x < 110; x++) {
      const bod = ctx.getImageData(Math.round((x - x0) * m), Math.round((130 - y0) * m), 1, 1).data;
      if (bod[3] > 200) barvy.add(`${bod[0]},${bod[1]},${bod[2]}`);
    }
    return [...barvy];
  });
  say('  vzor látky se na modelu vydláždí, ne slije do fleku',
    vzorNaModelu.length >= 2, `${vzorNaModelu.length} barev: ${vzorNaModelu.slice(0, 2).join(' · ')}`);

  /*
   * Kšandy a sako. Kšandy se nosí pod sakem a vidět z nich není nic,
   * takže je kabina sama ukáže — ale ke kšandám se vybírá kapesníček a
   * ten je v klopě saka, takže se to musí dát přebít.
   */
  await page.evaluate(() => {
    /* Výběr je na mobilu samostatné okno — otevře se „Přidat doplněk" */
    const qkbOkno = document.querySelector('.qkb');
    if (!qkbOkno.classList.contains('qkb-hledam') && getComputedStyle(document.querySelector('.qkb-hledani-blok')).display === 'none') document.querySelector('.qkb-pridat').click();
    const pole = document.querySelector('.qkb-hledani input');
    pole.value = 'kšandy hnědé';
    pole.dispatchEvent(new Event('input', { bubbles: true }));
  });
  await page.waitForTimeout(400);
  await page.locator('.qkb-mrizka .qkb-karta').first().click();
  await page.waitForTimeout(700);
  /*
   * Sako je vypínač přímo pod modelem (Patrik, 23. 11.: „nevidím nikde
   * tlačítko na zobrazení/skrytí saka, vesty"). Vesta v ukázkových datech
   * vrstvu nemá — na e-shopu se proto vypínač neukáže, aby se neklikalo
   * do prázdna.
   */
  const poKsandach = await page.evaluate(() => ({
    sako: document.querySelector('.qkb-vypinac[data-typ="sako"]')?.getAttribute('aria-pressed'),
    vesta: !!document.querySelector('.qkb-vypinac[data-typ="vesta"]'),
    bodKapesnicek: !!document.querySelector('.qkb-bod[data-typ="kapesnicek"]')
  }));
  say('kšandy samy schovají sako (vypínač saka je vypnutý)', poKsandach.sako === 'false', String(poKsandach.sako));
  say('  vypínač vesty bez hotové vrstvy na e-shopu není', poKsandach.vesta === false);
  say('  a s ním zmizí i bod na kapesníček — neměl by kde být',
    poKsandach.bodKapesnicek === false);
  await page.locator('.qkb-vypinac[data-typ="sako"]').click();
  await page.waitForTimeout(600);
  const poPrebiti = await page.evaluate(() => ({
    sako: document.querySelector('.qkb-vypinac[data-typ="sako"]')?.getAttribute('aria-pressed')
  }));
  say('  sako se dá vrátit i s kšandami (kvůli kapesníčku)', poPrebiti.sako === 'true', String(poPrebiti.sako));

  /*
   * Lupa: přiblížení jde na detail u krku, z plného rozlišení. Body
   * „přidat" se posunou s obrazem a „celý model" vrátí pohled zpět.
   */
  const predLupou = await page.evaluate(() => {
    const c = document.querySelector('.qkb-platno canvas');
    return { m: Number(c.dataset.m), y: Number(c.dataset.y) };
  });
  await page.locator('.qkb-lupa-plus').click();
  await page.waitForTimeout(300);
  const poLupe = await page.evaluate(() => {
    const c = document.querySelector('.qkb-platno canvas');
    return {
      k: Number(c.dataset.lupa), m: Number(c.dataset.m), y: Number(c.dataset.y),
      zpet: getComputedStyle(document.querySelector('.qkb-lupa-zpet')).display !== 'none',
      tah: getComputedStyle(c).touchAction
    };
  });
  say('model jde přiblížit (na detail u krku)',
    poLupe.k > 2 && poLupe.m > predLupou.m * 2 && poLupe.zpet && poLupe.tah === 'none',
    `${poLupe.k}× · měřítko ${predLupou.m.toFixed(2)} → ${poLupe.m.toFixed(2)} · tah ${poLupe.tah}`);
  /* Přiblížený model vyplní celou scénu — i pod tlačítky (Patrik, 25. 11.) */
  const vyplni = await page.evaluate(() => {
    const c = document.querySelector('.qkb-platno canvas').getBoundingClientRect();
    const sc = document.querySelector('.qkb-scena').getBoundingClientRect();
    const li = document.querySelector('.qkb-scena-lista').getBoundingClientRect();
    return { sirka: Math.abs(c.width - sc.width) < 2, podTlacitky: c.bottom >= li.bottom - 1 && c.top <= li.top };
  });
  say('  přiblížený model vyplní celou scénu i pod tlačítky', vyplni.sirka && vyplni.podTlacitky, JSON.stringify(vyplni));
  /* Tah myší posouvá přiblížený obraz */
  const box = await page.locator('.qkb-platno canvas').boundingBox();
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2 + 60, { steps: 4 });
  await page.mouse.up();
  await page.waitForTimeout(200);
  const poTahu = await page.evaluate(() => Number(document.querySelector('.qkb-platno canvas').dataset.y));
  say('  přiblížený model jde posunout tahem', poTahu < poLupe.y, `${poLupe.y} → ${poTahu}`);
  await page.screenshot({ path: path.join(SHOTS, 'kabina-lupa.png') });
  await page.locator('.qkb-lupa-zpet').click();
  await page.waitForTimeout(300);
  const zpetLupa = await page.evaluate(() => Number(document.querySelector('.qkb-platno canvas').dataset.lupa));
  say('  a „celý model" vrátí pohled zpátky', zpetLupa === 1, String(zpetLupa));

  /* Velký obrázek celého modelu přes celou obrazovku (Patrik, 25. 11.) */
  await page.locator('.qkb-lupa-velky').click();
  await page.waitForTimeout(700);
  const velky = await page.evaluate(() => {
    const v = document.querySelector('.qkb-velky');
    const c = v && v.querySelector('canvas');
    const male = document.querySelector('.qkb-platno canvas');
    const r = c ? c.getBoundingClientRect() : null;
    return {
      videt: !!v && getComputedStyle(v).display !== 'none',
      cely: !!c && c.height > c.width * 1.6,
      vetsi: !!r && !!male && r.height > male.getBoundingClientRect().height * 1.3,
      vejde: !!r && r.height <= innerHeight + 1 && r.width <= innerWidth + 1
    };
  });
  say('velký obrázek celého modelu: od hlavy k patě, přes celou obrazovku', velky.videt && velky.cely && velky.vetsi && velky.vejde,
    JSON.stringify(velky));
  await page.screenshot({ path: path.join(SHOTS, 'kabina-velky.png') });
  await page.locator('.qkb-velky canvas').click();
  await page.waitForTimeout(200);
  const plna = await page.evaluate(() => {
    const v = document.querySelector('.qkb-velky');
    const c = v.querySelector('canvas').getBoundingClientRect();
    return { plna: v.classList.contains('plna'), sirsi: c.width > innerWidth };
  });
  say('  klepnutí přiblíží na plné rozlišení', plna.plna && plna.sirsi, JSON.stringify(plna));
  await page.keyboard.press('Escape');
  await page.waitForTimeout(200);
  say('  Esc velký obrázek zavře (kabina zůstane)', await page.evaluate(() =>
    getComputedStyle(document.querySelector('.qkb-velky')).display === 'none'
      && getComputedStyle(document.querySelector('.qkb-pozadi') || document.body).display !== 'none'));

  /* Další vzhled k porovnání */
  /* Vzhledy jsou v hlavičce pod jedním tlačítkem (Patrik, 5. 12.: „nahoře, úsporně, pod dropdownem") */
  await page.locator('.qkb-vzhled-tlac').click();
  await page.waitForTimeout(200);
  await page.locator('.qkb-vzhled-novy').click();
  await page.waitForTimeout(500);
  await page.locator('.qkb-vzhled-tlac').click();
  await page.waitForTimeout(200);
  const varianty = await page.evaluate(() => ({
    vHlavicce: !!document.querySelector('.qkb-hlava .qkb-vzhled-tlac'),
    polozky: [...document.querySelectorAll('.qkb-vzhled-menu [role="menuitemradio"]')]
      .map(one => one.textContent.trim() + (one.getAttribute('aria-checked') === 'true' ? '*' : ''))
  }));
  say('vzhledů může být víc a dá se mezi nimi přepínat (nabídka v hlavičce)',
    varianty.vHlavicce && varianty.polozky.length === 2 && varianty.polozky[1].endsWith('*'), varianty.polozky.join(' · '));
  await page.locator('.qkb-vzhled-menu [role="menuitemradio"]').first().click();
  await page.waitForTimeout(500);
  /*
   * Hodně vzhledů (Patrik, 22. 12.: „když jich je moc, nejde scrollovat
   * a ty spodní jsou schované"): nabídka se vejde do okna, seznam se
   * posouvá a „Nový vzhled" zůstane vidět.
   */
  const mnoho = await page.evaluate(() => {
    const stav = JSON.parse(localStorage.getItem('quentino-kabina-stav') || '{}');
    return (stav.varianty || []).length;
  });
  for (let i = mnoho; i < 14; i++) {
    await page.locator('.qkb-vzhled-tlac').click();
    await page.waitForTimeout(80);
    await page.locator('.qkb-vzhled-novy').click();
    await page.waitForTimeout(120);
  }
  /* Nižší okno (telefon s lištami prohlížeče), ať se čtrnáct vzhledů nevejde */
  const okno0 = page.viewportSize();
  await page.setViewportSize({ width: okno0.width, height: 560 });
  await page.waitForTimeout(300);
  await page.locator('.qkb-vzhled-tlac').click();
  await page.waitForTimeout(200);
  const menuMnoho = await page.evaluate(() => {
    const m = document.querySelector('.qkb-vzhled-menu');
    const s = m.querySelector('.qkb-vzhled-seznam');
    const o = document.querySelector('.qkb').getBoundingClientRect();
    const novy = m.querySelector('.qkb-vzhled-novy').getBoundingClientRect();
    s.scrollTop = s.scrollHeight;
    const posledni = [...s.querySelectorAll('.qkb-vzhled-radek')].pop().getBoundingClientRect();
    const rs = s.getBoundingClientRect();
    return {
      radku: s.querySelectorAll('.qkb-vzhled-radek').length,
      vOkne: m.getBoundingClientRect().bottom <= Math.min(o.bottom, innerHeight) + 1,
      posouva: s.scrollHeight > s.clientHeight,
      novyVidet: novy.bottom <= Math.min(o.bottom, innerHeight) + 1,
      posledniVidet: posledni.bottom <= rs.bottom + 1 && posledni.top >= rs.top - 1
    };
  });
  say('  hodně vzhledů: nabídka se vejde do okna, seznam se posouvá a Nový vzhled zůstane vidět',
    menuMnoho.radku >= 14 && menuMnoho.vOkne && menuMnoho.posouva && menuMnoho.novyVidet && menuMnoho.posledniVidet, JSON.stringify(menuMnoho));
  await page.locator('.qkb-vzhled-tlac').click();
  await page.setViewportSize(okno0);
  await page.waitForTimeout(300);
  /* Zpátky na dva vzhledy, ať další zkoušky počítají jako dřív */
  for (let i = 0; i < 14; i++) {
    const n = await page.evaluate(() => (JSON.parse(localStorage.getItem('quentino-kabina-stav') || '{}').varianty || []).length);
    if (n <= mnoho) break;
    await page.locator('.qkb-vzhled-tlac').click();
    await page.waitForTimeout(80);
    await page.locator('.qkb-vzhled-menu .qkb-vzhled-kos').last().click();
    await page.waitForTimeout(150);
    if (await page.locator('.qkb-dotaz-hlavni').count()) { await page.locator('.qkb-dotaz-hlavni').click(); await page.waitForTimeout(150); }
  }
  await page.locator('.qkb-vzhled-tlac').click();
  await page.waitForTimeout(150);
  await page.locator('.qkb-vzhled-menu [role="menuitemradio"]').first().click();
  await page.waitForTimeout(400);

  await page.screenshot({ path: path.join(SHOTS, 'kabina-mobil.png') });

  /*
   * Počty. Nula je plnohodnotná odpověď: kus na modelu zůstane (vlastní
   * kravata, ke které si zákazník vybírá kapesníček), ale do košíku
   * nepůjde. Kdyby se přidal, byla by to ta nejhorší chyba, jakou může
   * kabina udělat.
   */
  /* Patrik (21. 12.): „pokud bude člověk scrollovat níže v nabídce, mohl by se obraz s modelem posunout a zmenšit" */
  await page.locator('.qkb-telo').evaluate(e => { e.scrollTop = 160; });
  await page.waitForTimeout(250);
  const sbaleni = await page.evaluate(() => { const sc = document.querySelector('.qkb-scena'); return { orez: sc.style.clipPath, sbaluje: sc.hasAttribute('data-sbaluje'), mira: document.querySelector('.qkb-platno').style.transform }; });
  await page.locator('.qkb-telo').evaluate(e => { e.scrollTop = 0; });
  await page.waitForTimeout(250);
  const rozbaleni = await page.evaluate(() => { const sc = document.querySelector('.qkb-scena'); return { orez: sc.style.clipPath, sbaluje: sc.hasAttribute('data-sbaluje') }; });
  say('na telefonu se model při posouvání nabídky zmenší a nahoře zase zvětší',
    sbaleni.sbaluje && /inset/.test(sbaleni.orez) && /scale\(0\./.test(sbaleni.mira) && !rozbaleni.sbaluje && !rozbaleni.orez, JSON.stringify({ sbaleni, rozbaleni }));
  /* Patrik (21. 12.): úspornější zobrazení — na telefonu od tří kusů dlaždice, seznam jde zapnout (a pamatuje se) */
  const autoDlazdice = await page.evaluate(() => ({
    dlazdic: document.querySelectorAll('.qkb-dlazdice-kus:not(.qkb-dlazdice-pridat)').length,
    karet: document.querySelectorAll('.qkb-kusy > .qkb-kus').length
  }));
  await page.locator('.qkb-zobrazeni-volba').first().click();
  await page.waitForTimeout(300);
  const poSeznamu = await page.evaluate(() => ({ karet: document.querySelectorAll('.qkb-kusy > .qkb-kus').length, ulozeno: localStorage.getItem('quentino-kabina-zobrazeni') }));
  say('na telefonu od tří kusů dlaždice, seznam jde přepnout a zůstane', autoDlazdice.dlazdic >= 3 && autoDlazdice.karet === 0 && poSeznamu.karet >= 3 && poSeznamu.ulozeno === 'seznam',
    JSON.stringify({ ...autoDlazdice, ...poSeznamu }));
  const pred = await page.evaluate(() => (document.querySelector('.qkb-suma b')?.textContent ?? '').trim());
  await page.evaluate(() => {
    const kus = [...document.querySelectorAll('.qkb-kus')]
      .find(one => /Motýlek/.test(one.textContent));
    kus.querySelectorAll('.qkb-pocet button')[1].click();
  });
  await page.waitForTimeout(300);
  const poPridani = await page.evaluate(() => ({
    suma: (document.querySelector('.qkb-suma b')?.textContent ?? '').trim(),
    pocet: [...document.querySelectorAll('.qkb-kus')]
      .find(one => /Motýlek/.test(one.textContent))?.querySelector('.qkb-pocet span')?.textContent
  }));
  say('počet se dá zvýšit a cena se sečte',
    poPridani.pocet === '2' && poPridani.suma !== pred, `${pred} → ${poPridani.suma}`);
  await page.evaluate(() => {
    const kus = [...document.querySelectorAll('.qkb-kus')]
      .find(one => /Motýlek/.test(one.textContent));
    kus.querySelectorAll('.qkb-pocet button')[0].click();
    kus.querySelectorAll('.qkb-pocet button')[0].click();
  });
  await page.waitForTimeout(300);
  const poNule = await page.evaluate(() => {
    const kus = [...document.querySelectorAll('.qkb-kus')]
      .find(one => /Motýlek/.test(one.textContent));
    return {
      pocet: kus.querySelector('.qkb-pocet span').textContent,
      zeslabeno: kus.getAttribute('data-nic'),
      /* Kus na modelu = žádný bod „přidat" na jeho místě */
      naModelu: !document.querySelector('.qkb-bod[data-typ="kravata"]')
    };
  });
  say('  nula znamená „na modelu ano, do košíku ne"',
    poNule.pocet === '0' && poNule.zeslabeno === '1' && poNule.naModelu,
    `počet ${poNule.pocet}, na modelu ${poNule.naModelu ? 'zůstala' : 'zmizela'}`);

  /*
   * Dětské kšandy: rada s velikostí. Rodič, který netuší, jestli „70 cm"
   * je na čtyřleté dítě, nákup odloží — a rada, která si není jistá, to
   * musí přiznat a nabídnout doptání.
   */
  await page.evaluate(() => {
    /* Výběr je na mobilu samostatné okno — otevře se „Přidat doplněk" */
    const qkbOkno = document.querySelector('.qkb');
    if (!qkbOkno.classList.contains('qkb-hledam') && getComputedStyle(document.querySelector('.qkb-hledani-blok')).display === 'none') document.querySelector('.qkb-pridat').click();
    const pole = document.querySelector('.qkb-hledani input');
    pole.value = 'dětské';
    pole.dispatchEvent(new Event('input', { bubbles: true }));
  });
  await page.waitForTimeout(400);
  await page.locator('.qkb-mrizka .qkb-karta').first().click();
  await page.waitForTimeout(800);
  const detske = await page.evaluate(() => {
    const kus = [...document.querySelectorAll('.qkb-kus')].find(one => /Dětské/.test(one.textContent));
    return {
      velikosti: [...(kus?.querySelectorAll('select option') ?? [])].map(one => one.textContent.trim()),
      vybrana: kus?.querySelector('select')?.value,
      rada: (kus?.querySelector('.qkb-rada')?.textContent ?? '').trim(),
      pomoc: !!kus?.querySelector('.qkb-rada a'),
      hlaska: (document.querySelector('.qkb-hlaska')?.textContent ?? '').trim()
    };
  });
  /*
   * Na modelu už jsou pánské kusy — dětské kšandy se proto nedají na
   * dítě s pánským motýlkem, ale na nový vzhled s dětským modelem.
   */
  const vzhledyPoDetskem = await page.evaluate(() => Number((/\/(\d+)/.exec(document.querySelector('.qkb-vzhled-pocet')?.textContent ?? '') || [])[1] || 1));
  say('dětský kus k pánským dá kabina na nový vzhled s dětským modelem',
    /nový vzhled/i.test(detske.hlaska) && vzhledyPoDetskem === 3, `${detske.hlaska || 'bez hlášky'} · vzhledů ${vzhledyPoDetskem}`);
  say('  a nabídne velikosti od nejmenší, i s tím, co není skladem',
    detske.velikosti.length === 3 && /65/.test(detske.velikosti[0]) && /75/.test(detske.velikosti[1]) && /není skladem/.test(detske.velikosti[2]),
    detske.velikosti.join(' · '));
  say('  rada s velikostí vychází z výšky a přizná, že je to odhad',
    /odhadujeme/.test(detske.rada) && detske.pomoc, detske.rada.slice(0, 90));

  /*
   * A do košíku. Produkt s velikostmi se adresou přidat nedá, takže
   * kabina odesílá tentýž formulář, co má detail — a tady se změří, že
   * do košíku dorazila ta velikost, kterou zákazník vybral.
   */
  await page.evaluate(() => {
    const kus = [...document.querySelectorAll('.qkb-kus')].find(one => /Dětské/.test(one.textContent));
    const vyber = kus.querySelector('select');
    vyber.value = [...vyber.options].find(one => /75/.test(one.textContent)).value;
    vyber.dispatchEvent(new Event('change', { bubbles: true }));
  });
  await page.waitForTimeout(250);
  /* Kapesníček k tomu — produkt bez velikostí, ať se zkusí obojí */
  await page.evaluate(() => {
    /* Výběr je na mobilu samostatné okno — otevře se „Přidat doplněk" */
    const qkbOkno = document.querySelector('.qkb');
    if (!qkbOkno.classList.contains('qkb-hledam') && getComputedStyle(document.querySelector('.qkb-hledani-blok')).display === 'none') document.querySelector('.qkb-pridat').click();
    const pole = document.querySelector('.qkb-hledani input');
    pole.value = 'kapesníček';
    pole.dispatchEvent(new Event('input', { bubbles: true }));
  });
  await page.waitForTimeout(400);
  await page.locator('.qkb-mrizka .qkb-karta').first().click();
  await page.waitForTimeout(500);
  await page.locator('.qkb-kosik').click();
  await page.waitForTimeout(400);
  /*
   * Patrik (21. 12.): „po kliknutí do košíku by se mělo dát na výběr, zda
   * vložit jen aktuální model, nebo všechny vzhledy". Tři vzhledy, dva
   * modely (pán a dítě) — hlavní volba „Všechny", tady se vkládá jen tento.
   */
  const volbaKosiku = await page.evaluate(() => ({
    nadpis: document.querySelector('.qkb-dotaz h3')?.textContent ?? '',
    hlavni: document.querySelector('.qkb-dotaz .qkb-dotaz-hlavni')?.textContent ?? '',
    volby: [...document.querySelectorAll('.qkb-dotaz button')].map(one => one.textContent.trim())
  }));
  say('do košíku s víc vzhledy: zeptá se — všechny (pro různé modely hlavní), nebo jen tento, obojí s cenou',
    /Co vložit do košíku/.test(volbaKosiku.nadpis) && /^Všechny vzhledy \(3\) · \d/.test(volbaKosiku.hlavni)
      && volbaKosiku.volby.some(one => /^Jen tento vzhled · \d/.test(one)), JSON.stringify(volbaKosiku));
  await page.locator('.qkb-dotaz button', { hasText: 'Jen tento vzhled' }).click();
  await page.waitForTimeout(2200);
  const kosik = await page.request.get('http://localhost:4324/kosik');
  const kosikHtml = await kosik.text();
  const pata = await page.evaluate(() => (document.querySelector('.qkb-pata')?.textContent ?? '').trim());
  const kosikRadky = kosikHtml.replace(/\s+/g, ' ').replace(/.*<ul id="kosik">/, '');
  /* 75 cm je ve fixture první velikost na stránce (option 2000) — kabina ji hledá podle názvu, ne podle pořadí */
  say('kusy se vloží do košíku formulářem e-shopu',
    /1005 · 2000/.test(kosikRadky), kosikRadky.slice(0, 100));
  /* Produkt bez velikostí posílá prázdné option_set_id, ne nějakou náhodnou */
  say('  a produkt bez velikostí žádnou velikost nepřidá',
    /1003 · — /.test(kosikRadky), kosikRadky.slice(0, 100));
  say('  a kabina pak nabídne jít do košíku',
    /košíku/i.test(pata), pata.slice(0, 60));

  /*
   * Minimalizace a návrat. Doplňky se vybírají prohlížením: zákazník
   * přidá motýlka, jde se podívat na kapesníčky, přidá kapesníček.
   * Kdyby kabina odchodem ze stránky zmizela, začínal by pokaždé znovu.
   */
  await page.goto('http://localhost:4324/p/kravata-salvejova', { waitUntil: 'load' });
  await page.waitForSelector('.qkbz-bublina', { timeout: 4000 });
  const naDetailu = await page.evaluate(() => ({
    bublina: (document.querySelector('.qkbz-bublina')?.textContent ?? '').trim(),
    nahled: /^url\("?data:image\/jpeg;base64,/.test(document.querySelector('.qkbz-bublina .qkbz-tvar')?.style.backgroundImage ?? ''),
    tlacitko: (document.querySelector('.qkbz-vlozit')?.textContent ?? '').trim(),
    kdeJe: document.querySelector('.qkbz-vlozit')?.closest('.AddToCart') ? 'u košíku' : 'jinde'
  }));
  say('na detailu je tlačítko vedle „do košíku"',
    /Zobrazit na modelu/.test(naDetailu.tlacitko) && naDetailu.kdeJe === 'u košíku',
    `${naDetailu.tlacitko} (${naDetailu.kdeJe})`);
  say('  a kabina zůstala k otevření i na jiné stránce',
    /Zkušební kabina/.test(naDetailu.bublina), naDetailu.bublina);
  say('  a v bublině je náhled vzhledu (varianta F)', naDetailu.nahled, naDetailu.nahled ? 'obrázek' : 'bez obrázku');

  /*
   * E-shop si při přepnutí velikosti překreslí celý blok s košíkem.
   * Kdyby zavaděč hlídal jen výpis, tlačítko by po první změně velikosti
   * zmizelo a zpátky by se dostalo jedině načtením stránky.
   */
  const poSmazani = await page.evaluate(() => {
    const blok = document.querySelector('.pd-order-buttons');
    blok.innerHTML = blok.innerHTML.replace(/<button[^>]*qkbz-vlozit[\s\S]*?<\/button>/, '');
    return document.querySelectorAll('.qkbz-vlozit').length;
  });
  say('  překreslení košíku tlačítko opravdu smaže', poSmazani === 0, `${poSmazani} tlačítek`);
  await page.waitForTimeout(800);
  const poPrekresleni = await page.evaluate(() => document.querySelectorAll('.qkbz-vlozit').length);
  say('  a vrátí se i po překreslení košíku na stránce',
    poPrekresleni === 1, `${poPrekresleni} tlačítek`);

  await page.locator('.qkbz-bublina').click();
  await page.waitForSelector('.qkb-kus', { timeout: 6000 });
  await page.waitForTimeout(700);
  const poVraceni = await page.evaluate(() =>
    [...document.querySelectorAll('.qkb-kus-nazev')].map(one => one.textContent.trim()));
  say('  a vrátí se s tím, co v ní bylo',
    poVraceni.some(one => /Dětské/.test(one)), poVraceni.join(' · ') || 'nic');

  /* Souvisejicí produkty ze stránky se nabídnou v kabině */
  await page.keyboard.press('Escape');
  await page.waitForTimeout(200);
  await page.locator('.qkbz-vlozit').click();
  await page.waitForTimeout(1200);
  const doporuceni = await page.evaluate(() => ({
    nadpis: (document.querySelector('.qkb-rady h3')?.textContent ?? '').trim(),
    karty: [...document.querySelectorAll('.qkb-rady .qkb-karta b')].map(one => one.textContent.trim())
  }));
  say('kabina doporučí to, co e-shop dal k produktu jako související',
    doporuceni.karty.length >= 2, `${doporuceni.nadpis}: ${doporuceni.karty.slice(0, 3).join(' · ')}`);

  await page.close();

  /* Na počítači je model vlevo a nabídka vedle — na mobilu pod sebou */
  const siroka = await browser.newPage({ viewport: { width: 1180, height: 900 } });
  await siroka.addInitScript(() => { try { sessionStorage.setItem('quentino-kabina-ulozit', '1'); } catch (e) { /* nic */ } });
  siroka.on('pageerror', e => problems.push(`kabina: chyba stránky: ${e.message}`));
  await siroka.goto('http://localhost:4324/kabina.html', { waitUntil: 'load' });
  await siroka.waitForSelector('.qkbz-karta', { timeout: 4000 });
  await siroka.evaluate(() => {
    document.querySelector('article.card-item .qkbz-karta').click();
  });
  await siroka.waitForSelector('.qkb-kus', { timeout: 6000 });
  await siroka.waitForTimeout(900);
  const naPocitaci = await siroka.evaluate(() => {
    const model = document.querySelector('.qkb-platno').getBoundingClientRect();
    const nabidka = document.querySelector('.qkb-pravy').getBoundingClientRect();
    return { vedleSebe: model.right <= nabidka.left + 2, sirkaOkna: document.querySelector('.qkb').getBoundingClientRect().width };
  });
  say('na počítači stojí model vedle nabídky, ne nad ní',
    naPocitaci.vedleSebe && naPocitaci.sirkaOkna > 700,
    `okno ${Math.round(naPocitaci.sirkaOkna)} px`);
  await siroka.screenshot({ path: path.join(SHOTS, 'kabina.png') });

  /* Vedlejší tlačítka jako oválky, ne modrý podtržený text */
  const odkaz = await siroka.evaluate(() => {
    const b = document.querySelector('.qkb-kus .qkb-odkaz');
    const st = b ? getComputedStyle(b) : null;
    return st ? { podtrzeni: st.textDecorationLine, barva: st.color, kraj: st.borderTopWidth } : null;
  });
  say('vedlejší tlačítka nejsou modrý podtržený text',
    !!odkaz && odkaz.podtrzeni === 'none' && odkaz.barva !== 'rgb(37, 99, 235)' && odkaz.kraj !== '0px',
    JSON.stringify(odkaz));

  /* Sada: oba kusy na modelu, v seznamu jednou, kov přes pásek neobarvený */
  await siroka.evaluate(() => window.quentinoKabina.pridej({ url: '/p/sada-ksandy-motyl', nazev: 'Sada kšandy a motýl vínová' }));
  await siroka.waitForTimeout(700);
  /* Na modelu už jsou kšandy a kravata — kabina se zeptá; tady vyměnit */
  const dotazSady = await siroka.evaluate(() => (document.querySelector('.qkb-dotaz p')?.textContent ?? ''));
  say('sada přes obsazená místa: kabina se zeptá jednou za celou sadu', /Sada kšandy a motýl/.test(dotazSady), dotazSady.slice(0, 120));
  const tucne = await siroka.evaluate(() => [...document.querySelectorAll('.qkb-dotaz p b')].map(one => one.textContent));
  say('  názvy výrobků v dotazu jsou tučně (bez uvozovek)', tucne.length >= 2 && tucne.some(one => /Sada kšandy/.test(one)), tucne.join(' | '));
  await siroka.locator('.qkb-dotaz-hlavni').click();
  await siroka.waitForTimeout(900);
  const sada = await siroka.evaluate(() => {
    const c = document.querySelector('.qkb-platno canvas');
    const ctx = c.getContext('2d');
    const x0 = Number(c.dataset.x); const y0 = Number(c.dataset.y); const m = Number(c.dataset.m);
    const bod = (x, y) => [...ctx.getImageData(Math.round((x - x0) * m), Math.round((y - y0) * m), 1, 1).data].slice(0, 3);
    return {
      radky: [...document.querySelectorAll('.qkb-kus-nazev')].map(one => one.textContent.trim()),
      druh: [...document.querySelectorAll('.qkb-kus .qkb-sub')].map(one => one.textContent.trim()),
      motylek: bod(95, 130),
      spona: bod(88, 237),
      suma: (document.querySelector('.qkb-suma b')?.textContent ?? '').trim()
    };
  });
  const vinova = sada.motylek[0] > sada.motylek[1] + 40 && sada.motylek[0] > sada.motylek[2] + 30;
  say('sada kšandy + motýlek: na modelu jsou oba kusy',
    vinova, `motýlek rgb(${sada.motylek.join(', ')})`);
  /* Patrik (21. 12.): „popis sady je zbytečný, v názvu je vše" — pod názvem jen cena */
  say('  v seznamu je sada jednou, pod názvem jen cena (bez „Kšandy + Motýlek (sada)")',
    sada.radky.filter(one => /Sada/.test(one)).length === 1 && sada.druh.every(one => !/sada|\+/.test(one)) && sada.druh.some(one => /Kč/.test(one)),
    sada.druh.join(' | '));
  say('  spona kšand je kov, ne obarvená látkou',
    Math.abs(sada.spona[0] - 206) < 12 && Math.abs(sada.spona[2] - 214) < 12, `rgb(${sada.spona.join(', ')})`);

  /* Vykreslený produkt: na modelu přesně jeho obrázek, ne šablona obarvená vzorkem */
  await siroka.evaluate(() => window.quentinoKabina.pridej({ url: '/p/kravata-salvejova', nazev: 'Kravata šalvějová' }));
  await siroka.waitForTimeout(600);
  /* Motýlek ze sady: kabina řekne, že sada zůstane, a ukáže kravatu */
  const dotazDilu = await siroka.evaluate(() => ({
    text: document.querySelector('.qkb-dotaz p')?.textContent ?? '',
    volby: [...document.querySelectorAll('.qkb-dotaz button')].map(one => one.textContent.trim())
  }));
  say('  kus ze sady: kabina řekne, že sada zůstane, a nabídne ukázat nový',
    /ze sady/.test(dotazDilu.text) && dotazDilu.volby[0] === 'Ukázat nový', `${dotazDilu.text.slice(0, 100)} · ${dotazDilu.volby.join(' | ')}`);
  await siroka.locator('.qkb-dotaz-hlavni').click();
  await siroka.waitForTimeout(1000);
  const vykreslena = await siroka.evaluate(() => {
    const c = document.querySelector('.qkb-platno canvas');
    const x0 = Number(c.dataset.x); const y0 = Number(c.dataset.y); const m = Number(c.dataset.m);
    return [...c.getContext('2d').getImageData(Math.round((100 - x0) * m), Math.round((160 - y0) * m), 1, 1).data].slice(0, 3);
  });
  say('produkt vykreslený na modelu se kreslí, jak je (ne šablona se vzorkem)',
    Math.abs(vykreslena[0] - 10) < 12 && Math.abs(vykreslena[1] - 200) < 12 && Math.abs(vykreslena[2] - 30) < 12,
    `rgb(${vykreslena.join(', ')})`);

  /*
   * Patrik (5. 12.): dva kusy stejného druhu — motýlek ze sady a k tomu
   * kravata. Sada se nerozbije: motýlek ze sady je schovaný a jde vrátit.
   */
  const dvaKusy = await siroka.evaluate(() => ({
    nadpis: (document.querySelector('.qkb-schovane-nadpis')?.textContent ?? '').trim(),
    schovane: [...document.querySelectorAll('.qkb-kus-schovany .qkb-kus-nazev')].map(one => one.textContent.trim()),
    sadaVeSeznamu: [...document.querySelectorAll('.qkb-kus-nazev')].some(one => /Sada/.test(one.textContent)),
    hlaska: (document.querySelector('.qkb-hlaska')?.textContent ?? '').trim()
  }));
  say('dva kusy stejného druhu: sada zůstane, motýlek ze sady je schovaný a hláška to řekne',
    /Odložené/.test(dvaKusy.nadpis) && dvaKusy.schovane.some(one => /ze sady/.test(one)) && dvaKusy.sadaVeSeznamu && /ze sady/.test(dvaKusy.hlaska),
    JSON.stringify(dvaKusy).slice(0, 200));
  await siroka.locator('.qkb-kus-schovany .qkb-odkaz', { hasText: 'Vrátit na model' }).first().click();
  await siroka.waitForTimeout(900);
  const prohozeno = await siroka.evaluate(() => {
    const c = document.querySelector('.qkb-platno canvas');
    const x0 = Number(c.dataset.x); const y0 = Number(c.dataset.y); const m = Number(c.dataset.m);
    return {
      motylek: [...c.getContext('2d').getImageData(Math.round((95 - x0) * m), Math.round((130 - y0) * m), 1, 1).data].slice(0, 3),
      schovane: [...document.querySelectorAll('.qkb-kus-schovany .qkb-kus-nazev')].map(one => one.textContent.trim())
    };
  });
  say('  „Vrátit na model" vrátí motýlek ze sady a schová kravatu',
    prohozeno.motylek[0] > prohozeno.motylek[1] + 40 && prohozeno.schovane.some(one => /šalvějová/.test(one)),
    `${prohozeno.motylek.join(',')} · ${prohozeno.schovane.join(' | ')}`);
  await siroka.locator('.qkb-kus-schovany .qkb-odkaz', { hasText: 'Vrátit na model' }).first().click();
  await siroka.waitForTimeout(600);

  /* Produkt, který kabina nezná (ještě neprošel kontrolou): slušná zpráva a podobné */
  await siroka.evaluate(() => window.quentinoKabina.pridej({ url: '/p/neznama-kravata', nazev: 'Modrá kravata se vzorem' }));
  await siroka.waitForTimeout(900);
  const nezname = await siroka.evaluate(() => ({
    zprava: (document.querySelector('.qkb-upozorneni')?.textContent ?? '').trim(),
    nabidka: [...document.querySelectorAll('.qkb-mrizka .qkb-karta b')].map(one => one.textContent.trim())
  }));
  say('produkt, který v kabině ještě není, dostane slušné vysvětlení',
    /připravujeme/.test(nezname.zprava) && /Modrá kravata/.test(nezname.zprava), nezname.zprava.slice(0, 90));
  say('  a pod ním podobné kusy (tady kravaty)',
    nezname.nabidka.length >= 1 && nezname.nabidka.every(one => /Kravata/.test(one)), nezname.nabidka.join(' · '));

  /* Na počítači je výběr doplňků rovnou vidět (žádné okno navíc) a vzhledy jsou v hlavičce */
  const pocitac = await siroka.evaluate(() => ({
    vyber: getComputedStyle(document.querySelector('.qkb-hledani-blok')).display !== 'none',
    pridat: getComputedStyle(document.querySelector('.qkb-pridat') || document.body).display === 'none'
  }));
  say('na počítači je výběr doplňků vidět hned, tlačítko „Přidat doplněk" jen na mobilu', pocitac.vyber && pocitac.pridat, JSON.stringify(pocitac));
  await siroka.screenshot({ path: path.join(SHOTS, 'kabina-sada.png') });

  /* Set pro tátu a syna: dva vzhledy vedle sebe, jména pod modely, v košíku jednou */
  await siroka.evaluate(() => window.quentinoKabina.pridej({ url: '/p/set-tata-syn', nazev: 'Vínový set pro tátu a syna' }));
  await siroka.waitForTimeout(500);
  if (await siroka.locator('.qkb-dotaz-hlavni').count()) await siroka.locator('.qkb-dotaz-hlavni').first().click();
  await siroka.waitForTimeout(1200);
  const dvojice = await siroka.evaluate(() => {
    const stav = JSON.parse(localStorage.getItem('quentino-kabina-stav') || 'null') || {};
    return {
      jmena: [...document.querySelectorAll('.qkb-vedle-jmeno')].map(one => one.textContent.trim() + (one.getAttribute('aria-pressed') === 'true' ? '*' : '')),
      prepinac: /Jeden/.test(document.querySelector('.qkb-pohled')?.textContent || '') ? 'true' : 'false',
      pata: (document.querySelector('.qkb-pata .qkb-suma')?.textContent ?? '').replace(/\s+/g, ' ').trim(),
      vzhledy: (stav.varianty || []).filter(one => /TASKM9/.test(one)).map(one => one.split('|')[0]),
      motylekDitete: (stav.varianty || []).some(one => /^dite:/.test(one) && /kravata:motylek-detsky:/.test(one)),
      plus: getComputedStyle(document.querySelector('.qkb-lupa-plus')).display
    };
  });
  say('kabina: set pro tátu a syna založí vzhled Táta i Syn a ukáže je vedle sebe',
    dvojice.jmena.length === 2 && dvojice.jmena.some(one => /^Táta/.test(one)) && dvojice.jmena.some(one => /^Syn/.test(one))
      && dvojice.prepinac === 'true' && dvojice.vzhledy.length === 2 && dvojice.vzhledy.every(one => /:TASKM9$/.test(one)),
    `${dvojice.jmena.join(', ')} · ${dvojice.vzhledy.join(' / ')}`);
  say('  na dítěti s dětským motýlkem, lupa vedle sebe schovaná', dvojice.motylekDitete && dvojice.plus === 'none', JSON.stringify(dvojice));
  say('  a v košíku je set jednou, za oba', /za oba/.test(dvojice.pata) && /1 ks/.test(dvojice.pata) && /1\s?490/.test(dvojice.pata), dvojice.pata);
  /* Klepnutí na jméno vybere, koho zákazník upravuje */
  const neaktivni = siroka.locator('.qkb-vedle-jmeno[aria-pressed="false"]').first();
  const kdo = (await neaktivni.textContent()).trim();
  await neaktivni.click();
  await siroka.waitForTimeout(900);
  const vybrany = await siroka.evaluate(() => ({
    nadpis: (document.querySelector('.qkb-kusy-hlava h3')?.textContent ?? '').trim(),
    aktivni: (document.querySelector('.qkb-vedle-jmeno[aria-pressed="true"]')?.textContent ?? '').trim()
  }));
  say('  klepnutí na jméno pod modelem vybere, koho upravuji', vybrany.aktivni === kdo && vybrany.nadpis.endsWith(kdo), JSON.stringify(vybrany));
  /*
   * Patrik (21. 12.): „ukazovat jen to, co je na konkrétním modelu…
   * správnou nabídku dalších doplňků" — výběr se překreslí s modelem,
   * štítek „Na modelu" patří jen tomu, co na něm opravdu je.
   */
  const nabidkaModelu = async () => siroka.evaluate(() => ({
    aktivni: (document.querySelector('.qkb-vedle-jmeno[aria-pressed="true"]')?.textContent ?? '').trim(),
    karty: [...document.querySelectorAll('.qkb-hledani-blok .qkb-mrizka .qkb-karta b')].map(one => one.textContent.trim()),
    stitky: [...document.querySelectorAll('.qkb-hledani-blok .qkb-karta-na b')].map(one => one.textContent.trim()),
    kusy: [...document.querySelectorAll('.qkb-kusy .qkb-kus-nazev')].map(one => one.textContent.trim())
  }));
  const nabA = await nabidkaModelu();
  await siroka.locator('.qkb-vedle-jmeno[aria-pressed="false"]').first().click();
  await siroka.waitForTimeout(900);
  const nabB = await nabidkaModelu();
  const [nabTata, nabSyn] = /^Táta/.test(nabA.aktivni) ? [nabA, nabB] : [nabB, nabA];
  say('  nabídka doplňků podle vybraného modelu: tátovi bez dětských, synovi dětské a bez pánských',
    !nabTata.karty.includes('Dětské kšandy modré') && nabSyn.karty.includes('Dětské kšandy modré') && !nabSyn.karty.includes('Motýlek kostkovaný')
      && nabTata.karty.includes('Motýlek kostkovaný')
      /* Patrik (21. 12.): „kapesníčky můžou být i pro větší dítě" */
      && nabSyn.karty.includes('Kapesníček bílý'),
    `táta: ${nabTata.karty.join(', ')} · syn: ${nabSyn.karty.join(', ')}`);
  say('  štítek „Na modelu" jen u toho, co na vybraném modelu je',
    [nabA, nabB].every(n => n.stitky.every(one => n.kusy.some(k => k === one || /set/.test(k)))), JSON.stringify([nabA.stitky, nabB.stitky]));
  /* Seznam a dlaždice: klepnutí na dlaždici rozbalí kartu toho kusu */
  await siroka.locator('.qkb-zobrazeni-volba').nth(1).click();
  await siroka.waitForTimeout(300);
  const dlazd = await siroka.evaluate(() => ({ dlazdic: document.querySelectorAll('.qkb-dlazdice-kus:not(.qkb-dlazdice-pridat)').length, karet: document.querySelectorAll('.qkb-kusy > .qkb-kus').length }));
  await siroka.locator('.qkb-dlazdice-kus').first().click();
  await siroka.waitForTimeout(300);
  const detail = await siroka.evaluate(() => !!document.querySelector('.qkb-kus-detail .qkb-pocet'));
  await siroka.screenshot({ path: path.join(SHOTS, 'kabina-dlazdice.png') });
  await siroka.locator('.qkb-zobrazeni-volba').nth(0).click();
  await siroka.waitForTimeout(300);
  say('  co je na modelu jde přepnout na dlaždice (miniatury) a klepnutím upravit kus', dlazd.dlazdic >= 1 && dlazd.karet === 0 && detail, JSON.stringify({ ...dlazd, detail }));
  /*
   * Patrik (21. 12.): doplňky mimo model — „manžetové knoflíčky, stuhy pro
   * ženy, ozdoby do klopy… jak rozeznat, které by se hodily". K vínovému
   * setu tátovi knoflíčky (barva), žluté ponožky ne; přidat je jde jedním
   * klepnutím a jsou v ceně. Lupa otevře náhled produktu.
   */
  /* Táta */
  if (await siroka.locator('.qkb-vedle-jmeno[aria-pressed="false"]', { hasText: 'Táta' }).count()) {
    await siroka.locator('.qkb-vedle-jmeno[aria-pressed="false"]', { hasText: 'Táta' }).click();
    await siroka.waitForTimeout(700);
  }
  const extraNabidka = await siroka.evaluate(() => [...document.querySelectorAll('.qkb-extra .qkb-karta b')].map(one => one.textContent.trim()));
  const sumaPred = await siroka.evaluate(() => (document.querySelector('.qkb-suma b')?.textContent ?? '').replace(/\D/g, ''));
  await siroka.locator('.qkb-extra .qkb-karta-plus').first().click();
  await siroka.waitForTimeout(500);
  const extraPo = await siroka.evaluate(() => ({
    navic: [...document.querySelectorAll('.qkb-navic .qkb-kus-nazev')].map(one => one.textContent.trim()),
    suma: (document.querySelector('.qkb-suma b')?.textContent ?? '').replace(/\D/g, ''),
    stav: (JSON.parse(localStorage.getItem('quentino-kabina-stav') || '{}').varianty || []).some(one => /\|\+MZK1:1/.test(one))
  }));
  say('  doplňky mimo model: k vínovému setu knoflíčky (ne žluté ponožky), přidané jsou ve vzhledu i v ceně',
    extraNabidka.includes('Burgundské manžetové knoflíčky') && !extraNabidka.includes('Žluté ponožky')
      && extraPo.navic.includes('Burgundské manžetové knoflíčky') && Number(extraPo.suma) === Number(sumaPred) + 349 && extraPo.stav,
    `${extraNabidka.join(', ')} · ${JSON.stringify(extraPo)} (před ${sumaPred})`);
  await siroka.locator('.qkb-hledani-blok .qkb-karta-lupa').first().click();
  await siroka.waitForTimeout(500);
  const nahled = await siroka.evaluate(() => ({
    nazev: document.querySelector('.qkb-detail h3')?.textContent ?? '',
    cena: document.querySelector('.qkb-detail-cena b')?.textContent ?? '',
    volby: [...document.querySelectorAll('.qkb-detail-volby > *')].map(one => one.textContent.trim())
  }));
  await siroka.keyboard.press('Escape');
  await siroka.waitForTimeout(300);
  const nahledPryc = await siroka.evaluate(() => !document.querySelector('.qkb-detail'));
  say('  lupa u produktu otevře náhled (cena, počet, vyzkoušet, e-shop) a Esc ho zavře',
    !!nahled.nazev && /Kč/.test(nahled.cena) && nahled.volby.some(one => /Vyzkoušet na modelu|Hotovo/.test(one)) && nahled.volby.some(one => /e-shopu/.test(one)) && nahledPryc,
    JSON.stringify(nahled));
  await siroka.locator('.qkb-navic .qkb-kus-pryc').first().click();
  await siroka.waitForTimeout(400);

  await siroka.screenshot({ path: path.join(SHOTS, 'kabina-vedle-sebe.png') });
  /* Pojmenování: tužka u jména pod modelem otevře okénko se jménem */
  await siroka.locator('.qkb-vedle-stitek[data-aktivni="1"] .qkb-vedle-ikona').first().click();
  await siroka.waitForTimeout(300);
  await siroka.locator('.qkb-jmeno-pole').fill('Svědek: Petr');
  await siroka.locator('.qkb-dotaz-hlavni').click();
  await siroka.waitForTimeout(500);
  const pojmenovano = await siroka.evaluate(() => {
    const stav = JSON.parse(localStorage.getItem('quentino-kabina-stav') || 'null') || {};
    return {
      jmeno: (document.querySelector('.qkb-vedle-jmeno[aria-pressed="true"]')?.textContent ?? '').trim(),
      menu: (document.querySelector('.qkb-vzhled-tlac .qkb-vzhled-jmeno')?.textContent ?? '').trim(),
      hlava: (stav.varianty || [])[stav.kde || 0]?.split('|')[0] ?? ''
    };
  });
  say('  vzhled jde pojmenovat — jméno je pod modelem, v hlavičce i v uloženém vzhledu',
    pojmenovano.jmeno === 'Svědek: Petr' && pojmenovano.menu === 'Svědek: Petr' && /:Sv%C4%9Bdek%3A%20Petr:/.test(pojmenovano.hlava), JSON.stringify(pojmenovano));
  /*
   * Patrik (21. 12.): přejmenovat a smazat i jiný model než vybraný, bez
   * přepnutí; tlačítko pohledu říká, co udělá; sdílení nahoře vedle
   * zavření; kamarád uvidí náhled, nic se mu neuloží, Upravit ho přidá.
   */
  const stitkyVedle = await siroka.evaluate(() => [...document.querySelectorAll('.qkb-vedle-stitek')].map(one => [...one.querySelectorAll('.qkb-vedle-ikona')].filter(b => b.offsetWidth > 0).length));
  const kdePred = await siroka.evaluate(() => JSON.parse(localStorage.getItem('quentino-kabina-stav') || '{}').kde);
  await siroka.locator('.qkb-vedle-stitek:not([data-aktivni]) .qkb-vedle-ikona').first().click();
  await siroka.waitForTimeout(300);
  await siroka.locator('.qkb-jmeno-pole').fill('Syn Honza');
  await siroka.locator('.qkb-dotaz-hlavni').click();
  await siroka.waitForTimeout(500);
  const bezPrepnuti = await siroka.evaluate(() => ({
    kde: JSON.parse(localStorage.getItem('quentino-kabina-stav') || '{}').kde,
    jmena: [...document.querySelectorAll('.qkb-vedle-text')].map(one => one.textContent)
  }));
  const tlPohled = await siroka.evaluate(() => (document.querySelector('.qkb-pohled')?.textContent || '').trim());
  say('  u každého modelu tužka a koš, přejmenovat jde i nevybraný bez přepnutí, tlačítko pohledu říká, co udělá',
    stitkyVedle.length === 2 && stitkyVedle.every(n => n >= 2) && bezPrepnuti.kde === kdePred && bezPrepnuti.jmena.includes('Syn Honza') && /Jeden/.test(tlPohled),
    `${JSON.stringify(stitkyVedle)} · ${JSON.stringify(bezPrepnuti)} · ${tlPohled}`);
  await siroka.evaluate(() => { navigator.share = d => { window.__sdileno = d.url; return Promise.resolve(); }; });
  await siroka.locator('.qkb-hlava .qkb-sdilet').click();
  await siroka.waitForTimeout(300);
  const sdileno = await siroka.evaluate(() => window.__sdileno || '');
  say('  sdílení je v hlavičce vedle zavření a pošle odkaz na náhled', /[?&]kabina=/.test(sdileno) && /kabina_nahled=1/.test(sdileno), sdileno.slice(0, 90));
  /* Přepínač zpět na jeden model */
  await siroka.locator('.qkb-pohled').click();
  await siroka.waitForTimeout(700);
  const jeden = await siroka.evaluate(() => ({ jmena: document.querySelectorAll('.qkb-vedle-jmeno').length, plus: getComputedStyle(document.querySelector('.qkb-lupa-plus')).display, tl: (document.querySelector('.qkb-pohled')?.textContent || '').trim() }));
  say('  přepínač vrátí jeden model i s lupou (a teď nabízí Vedle sebe)', jeden.jmena === 0 && jeden.plus !== 'none' && /Vedle sebe/.test(jeden.tl), JSON.stringify(jeden));
  /* Koš v nabídce vzhledů: smaže i jiný vzhled, s doplňky až po potvrzení */
  const pocetPred = await siroka.evaluate(() => (JSON.parse(localStorage.getItem('quentino-kabina-stav') || '{}').varianty || []).length);
  await siroka.locator('.qkb-vzhled-tlac').click();
  await siroka.waitForTimeout(200);
  const kose = await siroka.locator('.qkb-vzhled-menu .qkb-vzhled-kos').count();
  await siroka.locator('.qkb-vzhled-menu .qkb-vzhled-kos').last().click();
  await siroka.waitForTimeout(300);
  const potvrzeni = await siroka.evaluate(() => document.querySelector('.qkb-dotaz h3')?.textContent || '');
  await siroka.locator('.qkb-dotaz-hlavni').click();
  await siroka.waitForTimeout(600);
  const pocetPo = await siroka.evaluate(() => (JSON.parse(localStorage.getItem('quentino-kabina-stav') || '{}').varianty || []).length);
  say('  v nabídce vzhledů má každý koš, smazání se potvrdí', kose === pocetPred && /Smazat vzhled/.test(potvrzeni) && pocetPo === pocetPred - 1,
    `${kose} košů z ${pocetPred} · ${potvrzeni} · zbývá ${pocetPo}`);
  await siroka.close();

  /* Kamarád otevře sdílený odkaz: náhled se dvěma tlačítky, do jeho vzhledů nic, dokud neklikne Upravit */
  if (sdileno) {
    const kamarad = await browser.newPage({ viewport: { width: 390, height: 844 } });
    await kamarad.goto('http://localhost:4324/kabina.html' + sdileno.slice(sdileno.indexOf('?')), { waitUntil: 'load' });
    await kamarad.evaluate(() => { try { localStorage.clear(); } catch (e) { /* nic */ } });
    await kamarad.reload({ waitUntil: 'load' });
    await kamarad.waitForTimeout(2500);
    const nahledK = await kamarad.evaluate(() => ({
      je: !!document.querySelector('.qkb-sdileny'),
      tlacitka: [...document.querySelectorAll('.qkb-sdileny-volby button')].map(one => one.textContent.trim()),
      ulozeno: (JSON.parse(localStorage.getItem('quentino-kabina-stav') || '{}').varianty || []).filter(one => /TASKM9/.test(one)).length
    }));
    await kamarad.screenshot({ path: path.join(SHOTS, 'kabina-sdileny.png') });
    await kamarad.locator('.qkb-sdileny-upravit').click();
    await kamarad.waitForTimeout(900);
    const poUprav = await kamarad.evaluate(() => (JSON.parse(localStorage.getItem('quentino-kabina-stav') || '{}').varianty || []).filter(one => /TASKM9/.test(one)).length);
    say('kabina: sdílený vzhled se kamarádovi ukáže jako náhled (košík / upravit), uloží se až po Upravit',
      nahledK.je && nahledK.tlacitka.length === 2 && /košíku/.test(nahledK.tlacitka[0]) && /Upravit/.test(nahledK.tlacitka[1]) && nahledK.ulozeno === 0 && poUprav >= 1,
      `${JSON.stringify(nahledK)} · po Upravit ${poUprav}`);
    await kamarad.close();
  }

  /*
   * Vzhled z článku (Patrik, 30. 12.): karta, kterou aplikace vloží do
   * článku, otevře přes zavaděč e-shopu kabinu nad článkem s tím vzhledem;
   * odkaz v kartě (kdyby editor e-shopu atributy zahodil) ukáže náhled
   * vzhledu; a kabina z vzhledu nakreslí obrázek modelu do karty.
   */
  {
    const require3 = createRequire(import.meta.url);
    const V = require3('../dist/ptdist/main/articles/vzhledy.js');
    const data = JSON.parse(KABINA_DATA);
    const kusyV = new Map([...data.produkty.map(p => [p.kod, V.kusZProduktu(p)]), ...(data.extra || []).map(e => [e.kod, V.kusZExtra(e)])]);
    const lookA = { id: 'art1', nazev: 'Vínová svatba', kody: ['SADA1', 'KAP1', 'MZK1'], vek: 'auto', popis: '' };
    const zapisA = V.zapisVzhledu(lookA, kusyV);
    const kartaA = V.kartaVzhledu({ look: lookA, zapis: zapisA, lang: 'cz', domena: 'http://localhost:4324', produkty: [], obrazek: '' });
    const clanek = await browser.newPage({ viewport: { width: 1180, height: 900 } });
    clanek.on('pageerror', e => problems.push(`vzhled z článku: chyba stránky: ${e.message}`));
    await clanek.goto('http://localhost:4324/kabina.html', { waitUntil: 'load' });
    await clanek.evaluate(() => { try { localStorage.clear(); sessionStorage.clear(); } catch (e) { /* nic */ } });
    await clanek.reload({ waitUntil: 'load' });
    await clanek.evaluate(html => {
      const a = document.createElement('article');
      a.className = 'clanek';
      a.innerHTML = '<h1>Jak sladit doplňky na svatbu</h1><p>Úvod článku…</p>' + html;
      (document.querySelector('main') || document.body).prepend(a);
    }, kartaA);
    await clanek.screenshot({ path: path.join(SHOTS, 'vzhled-clanek-karta.png') });
    await clanek.locator('.quentino-vzhled a', { hasText: 'Zobrazit vzhled v kabině' }).click();
    await clanek.waitForSelector('.qkb-kus', { timeout: 6000 }).catch(() => {});
    await clanek.waitForTimeout(1200);
    const naModelu = await clanek.evaluate(() => (window.quentinoKabina ? window.quentinoKabina.vzhledy() : []));
    const zustal = clanek.url();
    say('vzhled z článku: tlačítko otevře kabinu nad článkem s celým vzhledem (sada i kapesníček)',
      zustal === 'http://localhost:4324/kabina.html' && naModelu.some(v => v.vek === 'dospely' && ['SADA1', 'SADA1~0', 'KAP1'].every(k => v.kusy.includes(k))),
      `${JSON.stringify(naModelu)} · ${zustal}`);
    const jmenoV = await clanek.evaluate(() => (document.querySelector('.qkb-vzhled-tlac, .qkb-hlava') || {}).textContent || '');
    say('  vzhled se v kabině jmenuje jako v článku', /Vínová svatba/.test(jmenoV), jmenoV.slice(0, 80));
    await clanek.screenshot({ path: path.join(SHOTS, 'vzhled-clanek-kabina.png') });
    const obr = await clanek.evaluate(z => window.quentinoKabina.obrazek(z, 600), zapisA);
    say('  kabina z vzhledu nakreslí obrázek modelu (do karty v článku)', /^data:image\/jpeg;base64,/.test(obr) && obr.length > 2000, String(obr).slice(0, 40));
    /* Karta s obrázkem modelu, jak ji uvidí čtenář článku */
    const kartaObr = V.kartaVzhledu({ look: lookA, zapis: zapisA, lang: 'cz', domena: 'http://localhost:4324', obrazek: obr,
      produkty: [{ code: 'SADA1', title: 'Sada kšandy a motýl vínová', url: '/p/sada-ksandy-motyl' }, { code: 'KAP1', title: 'Kapesníček bílý', url: '/p/kapesnicek-bily' },
        { code: 'MZK1', title: 'Burgundské manžetové knoflíčky', url: '/p/manzetove-burgundske' }] });
    await clanek.goto('http://localhost:4324/kabina.html', { waitUntil: 'load' });
    await clanek.evaluate(html => {
      document.body.innerHTML = '<main style="max-width:760px;margin:30px auto;font:16px/1.7 Georgia,serif;color:#222">'
        + '<h1 style="font-family:system-ui">Jak sladit doplňky na svatbu</h1><p>Vínová je na svatbě jistota — k tmavě modrému obleku sedí kšandy s motýlkem ze stejné látky, bílý kapesníček vzhled zklidní.</p>'
        + html + '<p>Druhý odstavec článku…</p></main>';
    }, kartaObr);
    await clanek.waitForTimeout(400);
    await clanek.screenshot({ path: path.join(SHOTS, 'vzhled-clanek-karta-obrazek.png') });
    const mobilK = await browser.newPage({ viewport: { width: 390, height: 760 }, deviceScaleFactor: 2 });
    await mobilK.setContent('<main style="margin:16px;font:16px/1.7 Georgia,serif;color:#222"><p>Vínová je na svatbě jistota…</p>' + kartaObr + '</main>');
    await mobilK.waitForTimeout(300);
    const preteka = await mobilK.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1);
    say('  karta na telefonu nepřetéká', !preteka);
    await mobilK.screenshot({ path: path.join(SHOTS, 'vzhled-clanek-karta-mobil.png') });
    await mobilK.close();
    await clanek.close();

    const odkazA = (/href="([^"]+kabina_nahled=1)"/.exec(kartaA) || [])[1] || '';
    const ctenar = await browser.newPage({ viewport: { width: 390, height: 844 } });
    ctenar.on('pageerror', e => problems.push(`vzhled z článku (odkaz): chyba stránky: ${e.message}`));
    await ctenar.goto(odkazA.replace(/&amp;/g, '&').replace('http://localhost:4324/?', 'http://localhost:4324/kabina.html?'), { waitUntil: 'load' });
    await ctenar.waitForSelector('.qkb-sdileny', { timeout: 6000 }).catch(() => {});
    await ctenar.waitForTimeout(800);
    const nahledA = await ctenar.evaluate(() => ({
      je: !!document.querySelector('.qkb-sdileny'),
      jmeno: (document.querySelector('.qkb-sdileny-jmeno') || {}).textContent || '',
      kusy: [...document.querySelectorAll('.qkb-sdileny-kus b')].map(one => one.textContent.trim())
    }));
    say('  odkaz z karty (bez atributů) otevře náhled vzhledu s kusy a košíkem',
      nahledA.je && /Vínová svatba/.test(nahledA.jmeno) && nahledA.kusy.some(k => /Sada kšandy/.test(k)) && nahledA.kusy.some(k => /Kapesníček/.test(k)),
      JSON.stringify(nahledA));
    await ctenar.screenshot({ path: path.join(SHOTS, 'vzhled-clanek-odkaz.png') });
    await ctenar.close();
  }

  /*
   * Prodej v kabině (Patrik, 5. 12.): sleva za víc kusů s kódem, doprava
   * zdarma, vzhled e-mailem s nabídkou uložení při zavírání a odhlášení
   * připomínek odkazem. Čistá stránka, ať je to první návštěva.
   */
  const prodejStr = await browser.newPage({ viewport: { width: 390, height: 844 } });
  await prodejStr.goto('http://localhost:4324/kabina.html', { waitUntil: 'load' });
  await prodejStr.evaluate(() => { try { localStorage.clear(); sessionStorage.clear(); } catch (e) { /* nic */ } });
  await prodejStr.reload({ waitUntil: 'load' });
  await prodejStr.waitForSelector('.qkbz-karta', { timeout: 4000 });
  await prodejStr.evaluate(() => [...document.querySelectorAll('article.card-item')]
    .find(one => /burgundská/.test(one.textContent)).querySelector('.qkbz-karta').click());
  await prodejStr.waitForSelector('.qkb-pata .qkb-kosik', { timeout: 5000 });
  await prodejStr.waitForTimeout(600);
  const pob1 = await prodejStr.evaluate(() => (document.querySelector('.qkb-pobidka')?.textContent ?? '').replace(/\s+/g, ' ').trim());
  /* Patrik (20. 12.): sleva ne na zlatém podnose — daleko od hranice jen doprava zdarma */
  say('kabina: daleko od slevy mlčí o ní, ukáže dopravu zdarma s doplňkem',
    !/slev/i.test(pob1) && /Ještě 810 Kč a máte dopravu zdarma/.test(pob1) && /Přidat/.test(pob1), pob1);
  await prodejStr.evaluate(() => window.quentinoKabina.pridej({ url: '/p/kapesnicek-bily', nazev: 'Kapesníček bílý' }));
  await prodejStr.waitForTimeout(900);
  const pob2 = await prodejStr.evaluate(() => ({
    pobidka: (document.querySelector('.qkb-pobidka')?.textContent ?? '').replace(/\s+/g, ' ').trim(),
    radku: document.querySelectorAll('.qkb-pobidka-radek').length,
    cena: (document.querySelector('.qkb-pata .qkb-suma')?.textContent ?? '').replace(/\s+/g, ' ').trim(),
    pata: Math.round(document.querySelector('.qkb-pata').getBoundingClientRect().height)
  }));
  /*
   * Patrik (20. 12. večer): „ukáže jen nejnižší variantu a dál už ne" a „když se toho dole zobrazuje
   * hodně, je minimální prostor pro střední část": dosažená sleva s kódem je štítek u ceny, nad cenou
   * jediná pobídka — další stupeň (chybí 220 Kč do 15 %). Pata nízká.
   */
  say('  po dosažení hranice (980 Kč): sleva s kódem u ceny, nad ní další stupeň — pata nízká',
    /Máte slevu 10 %/.test(pob2.cena) && /KABINA10/.test(pob2.cena) && pob2.radku === 1
      && /Ještě 220 Kč a máte slevu 15 %/.test(pob2.pobidka) && pob2.pata <= 140, JSON.stringify(pob2));

  /* Zavírání s vybranými kusy: jednou nabídne, kolik chybí k další slevě, košík a uložení e-mailem */
  await prodejStr.locator('.qkb-hlava .qkb-ikona:not(.qkb-sdilet)').click();
  await prodejStr.waitForTimeout(400);
  const ulozit = await prodejStr.evaluate(() => ({
    nadpis: document.querySelector('.qkb-email h3')?.textContent ?? '',
    sleva: (document.querySelector('.qkb-email .qkb-odchod')?.textContent ?? '').replace(/\s+/g, ' '),
    kosik: document.querySelector('.qkb-email .qkb-dotaz-hlavni')?.textContent ?? '',
    otevreno: getComputedStyle(document.querySelector('.qkb-pozadi')).display,
    zaskrtnuto: document.querySelector('.qkb-email-souhlas input')?.checked
  }));
  say('  zavření s vybranými kusy: „Než odejdete" s chybějící částkou, do košíku a uložení (souhlas nezaškrtnutý)',
    /Než odejdete/.test(ulozit.nadpis) && /220 Kč a máte slevu 15 %/.test(ulozit.sleva) && /Vložit do košíku/.test(ulozit.kosik)
      && ulozit.otevreno === 'flex' && ulozit.zaskrtnuto === false, JSON.stringify(ulozit));
  const karta = await prodejStr.evaluate(() => ({
    text: (document.querySelector('.qkb-email-souhlas')?.textContent ?? '').replace(/\s+/g, ' ').trim(),
    podminky: document.querySelector('.qkb-email-souhlas a')?.getAttribute('href') ?? ''
  }));
  say('  souhlas je jednoduchý: se zasíláním e-mailů a odkaz na podmínky (bez počtu připomínek)',
    /Souhlasím se zasíláním e-mailů/.test(karta.text) && /podmínky/.test(karta.text) && karta.podminky === 'https://www.quentino.cz/podminky'
      && !/Nejvýš|jen tenhle jeden/.test(karta.text), `${karta.text} · ${karta.podminky}`);
  await prodejStr.locator('.qkb-email-pole').fill('spatna-adresa');
  await prodejStr.locator('.qkb-email form button[type=submit]').click();
  await prodejStr.waitForTimeout(200);
  const chybaAdresy = await prodejStr.evaluate(() => document.querySelector('.qkb-email-chyba')?.textContent ?? '');
  say('  špatná adresa se neodešle', /Zkontrolujte/.test(chybaAdresy), chybaAdresy);
  await prodejStr.locator('.qkb-email-pole').fill('jan@example.cz');
  await prodejStr.locator('.qkb-email-souhlas input').check();
  await prodejStr.locator('.qkb-email form button[type=submit]').click();
  await prodejStr.waitForSelector('.qkb-email h3:has-text("Hotovo")', { timeout: 5000 }).catch(() => {});
  const zapsano = await prodejStr.evaluate(() => fetch('/sb-zapsano').then(r => r.json()));
  const vzhledMail = zapsano.filter(one => one.tabulka === 'quentino_kabina_zajemci').pop()?.radek ?? {};
  say('  vzhled se zapíše s e-mailem, souhlasem, kusy, odkazem a obrázkem (veřejným klíčem)',
    vzhledMail.email === 'jan@example.cz' && vzhledMail.souhlas === true && vzhledMail.produkty?.length === 2
      && /kabina=/.test(vzhledMail.odkaz) && /^data:image\/jpeg;base64,/.test(vzhledMail.obrazek ?? '') && vzhledMail.suma === 980
      && zapsano.every(one => one.klic === 'anon-zkouska'),
    `${vzhledMail.email} · ${vzhledMail.produkty?.length} ks · ${vzhledMail.suma} · obrázek ${(vzhledMail.obrazek ?? '').length} znaků`);
  await prodejStr.locator('.qkb-email .qkb-dotaz-hlavni').click();
  /* Kabina se plynule schová do bubliny (asi 0,4 s) */
  await prodejStr.waitForTimeout(900);
  say('  po uložení se kabina zavře', await prodejStr.evaluate(() => getComputedStyle(document.querySelector('.qkb-pozadi')).display === 'none'));

  /* Sdílený odkaz na vzhled a odkaz na odhlášení otevřou kabinu i bez kliknutí */
  await prodejStr.goto(vzhledMail.odkaz, { waitUntil: 'load' });
  await prodejStr.waitForSelector('.qkb-pozadi', { state: 'visible', timeout: 6000 }).catch(() => {});
  const zOdkazu = await prodejStr.evaluate(() => ({
    otevreno: !!document.querySelector('.qkb-pozadi') && getComputedStyle(document.querySelector('.qkb-pozadi')).display === 'flex',
    kusy: [...document.querySelectorAll('.qkb-kusy .qkb-kus-nazev')].map(one => one.textContent.trim())
  }));
  say('  odkaz z e-mailu otevře kabinu s tím vzhledem', zOdkazu.otevreno && zOdkazu.kusy.length === 2, zOdkazu.kusy.join(' · '));
  await prodejStr.goto('http://localhost:4324/kabina.html?kabina_odhlasit=0e6d3c1a-1111-4222-8333-123456789abc', { waitUntil: 'load' });
  await prodejStr.waitForTimeout(2500);
  const odhl = await prodejStr.evaluate(() => fetch('/sb-zapsano').then(r => r.json()));
  say('  odkaz „nechci další připomínky" zapíše odhlášení',
    odhl.some(one => one.tabulka === 'quentino_kabina_odhlaseni' && one.radek?.zajemce === '0e6d3c1a-1111-4222-8333-123456789abc'));
  await prodejStr.close();
}

console.log(problems.length ? '\n' + problems.join('\n') : '\nžádné chyby');
await browser.close();
server.close();
process.exit(bad || problems.length ? 1 : 0);
