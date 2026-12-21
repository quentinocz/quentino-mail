/**
 * Náhradní e-shop pro složku z tools/kabina-nahled.cjs a snímky kabiny
 * na telefonu i na počítači — pro posouzení vzhledu a nákupu, ne barev.
 *
 *   node tools/kabina-eshop.mjs <složka> <výstup-snímků> [scénář.mjs]
 *
 * Bez scénáře projde základní cestu zákazníka: detail produktu →
 * „Zobrazit na modelu" → přidat doplněk → úprava modelu → košík.
 * Scénář je modul s `export default async ({ page, snimek, mobil }) => …`.
 */
import http from 'http';
import fs from 'fs';
import path from 'path';
import { execFileSync } from 'child_process';

const [SLOZKA, VYSTUP, SCENAR] = process.argv.slice(2);
if (!SLOZKA || !VYSTUP) { console.log('použití: node tools/kabina-eshop.mjs <složka> <výstup> [scénář]'); process.exit(1); }
fs.mkdirSync(VYSTUP, { recursive: true });
const CDN = 'https://quentino.s19.cdn-upgates.com/';
const DATA = JSON.parse(fs.readFileSync(path.join(SLOZKA, 'kabina-data.json'), 'utf8'));
for (const p of [...DATA.produkty, ...(DATA.extra || [])]) if (p.obrazek) p.obrazek = p.obrazek.replace(CDN, '/cdn/');
const DATA_TEXT = JSON.stringify(DATA);
const ZAVADEC = fs.readFileSync(path.join(SLOZKA, 'zavadec.html'), 'utf8');
const KOSIK = [];
const ZAPSANO = [];
const cislo = p => String(1000 + DATA.produkty.indexOf(p));
const cdnCache = path.join(SLOZKA, 'cdn');
fs.mkdirSync(cdnCache, { recursive: true });

const karta = p => `<article class="card card-item p-i" data-product-id="${cislo(p)}" data-href="${p.url}">
  <a href="${p.url}" class="p-i-media"><picture class="p-i-media-one"><img src="${p.obrazek || ''}" alt="${p.nazev}" loading="lazy"></picture></a>
  <h4 class="p-i-header"><a href="${p.url}">${p.nazev}</a></h4>
  <div class="p-i-price"><strong class="price-main">${p.cena}</strong></div>
  <a href="#" class="btn btn-to-cart AddProductToCart">Do košíku</a></article>`;

const stranka = (titulek, telo) => `<!doctype html><html lang="cs"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1"><title>${titulek}</title>
<style>
body{margin:0;font:15px/1.5 -apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,sans-serif;color:#222;background:#fff}
header{display:flex;justify-content:space-between;align-items:center;padding:14px 18px;border-bottom:1px solid #eee;font-weight:700;letter-spacing:.12em}
header a{color:#222;text-decoration:none;font-weight:500;letter-spacing:0}
main{max-width:1200px;margin:0 auto;padding:16px}
.pd{display:grid;grid-template-columns:1fr;gap:20px}
@media(min-width:900px){.pd{grid-template-columns:1.1fr 1fr;gap:40px}}
.pd-img{background:#f4f4f2;border-radius:8px;aspect-ratio:1/1;display:flex;align-items:center;justify-content:center;overflow:hidden}
.pd-img img{width:100%;height:100%;object-fit:cover}
h1{font-size:24px;margin:0 0 6px}
.price-main{font-size:24px}
.pd-add-to-cart{display:flex;gap:10px;align-items:center;flex-wrap:wrap;margin:16px 0}
.pd-add-to-cart input[name=quantity]{width:56px;padding:10px;border:1px solid #ccc;border-radius:6px}
.pd-add-to-cart select{padding:10px;border:1px solid #ccc;border-radius:6px}
.AddToCartButton{background:#111;color:#fff;border:0;padding:14px 28px;border-radius:6px;font-weight:600;font-size:15px}
.products{display:grid;grid-template-columns:repeat(auto-fill,minmax(160px,1fr));gap:14px}
.card-item{position:relative}
.p-i-media img{width:100%;aspect-ratio:1/1;object-fit:cover;background:#f4f4f2;border-radius:6px;display:block}
.p-i-header{font-size:14px;margin:8px 0 2px;font-weight:500}.p-i-header a{color:#222;text-decoration:none}
.btn-to-cart{display:none}
</style></head><body><header>QUENTINO <a href="/kosik">Košík (${KOSIK.length})</a></header>${telo}${ZAVADEC}</body></html>`;

const detail = p => {
  const v = p.velikostiSeznam?.length > 1
    ? `<select name="option_set_id">${p.velikostiSeznam.map((one, i) => `<option value="${2000 + i}">${one.popis}</option>`).join('')}</select>`
    : '<input type="hidden" name="option_set_id" value="">';
  const podobne = DATA.produkty.filter(one => one.typ === p.typ && one.kod !== p.kod).slice(0, 4).map(karta).join('');
  return stranka(p.nazev, `<main><div class="pd"><div class="pd-img"><img src="${p.obrazek || ''}" alt=""></div><div>
<h1>${p.nazev}</h1><div class="pd-prices"><strong class="price-main">${p.cena}</strong></div>
<p style="color:#2e7d32">Skladem · odesíláme do 24 hodin</p>
<form action="${p.url}?do=productForm-submit" method="post" id="frm-productForm" class="pd-tocart">
<div class="pd-order-buttons"><div class="pd-add-to-cart"><input type="text" name="quantity" value="1">${v}
<div class="AddToCart"><button type="button" class="button-to-cart AddToCartButton">Do košíku</button></div></div></div>
<div style="display:none"><input type="hidden" name="product_id" value="${cislo(p)}"></div></form>
<p style="color:#666">Ruční výroba v ČR · výměna a vrácení do 30 dnů</p></div></div>
<h2>Hodí se k tomu</h2><div class="products" id="snippet--relatedProducts">${podobne}</div></main>`);
};

const server = http.createServer((req, res) => {
  const [cestaUrl, dotaz = ''] = (req.url || '/').split('?');
  const rel = decodeURIComponent(cestaUrl);
  if (req.method === 'POST' && /do=productForm-submit/.test(dotaz)) {
    let telo = ''; req.on('data', k => { telo += k; });
    return req.on('end', () => { KOSIK.push({ cesta: rel, telo: telo.length }); res.writeHead(200, { 'Content-Type': 'application/json' }); res.end('{"ok":true}'); });
  }
  if (rel.startsWith('/sb/rest/v1/')) {
    let telo = ''; req.on('data', k => { telo += k; });
    return req.on('end', () => { ZAPSANO.push({ tabulka: rel, telo }); res.writeHead(201, { 'Access-Control-Allow-Origin': '*' }); res.end(); });
  }
  if (rel === '/kabina-data.json') { res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' }); return res.end(DATA_TEXT); }
  if (rel === '/fotky.json' && fs.existsSync(path.join(SLOZKA, 'fotky.json'))) {
    const f = JSON.parse(fs.readFileSync(path.join(SLOZKA, 'fotky.json'), 'utf8'));
    if (f.p === CDN) f.p = '/cdn/';
    res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8' }); return res.end(JSON.stringify(f));
  }
  if (rel === '/kabina.js') { res.writeHead(200, { 'Content-Type': 'text/javascript; charset=utf-8' }); return res.end(fs.readFileSync(path.join(SLOZKA, 'kabina.js'))); }
  if (rel.startsWith('/f/')) {
    const f = path.join(SLOZKA, 'f', path.basename(rel));
    if (!fs.existsSync(f)) { res.writeHead(404); return res.end(); }
    res.writeHead(200, { 'Content-Type': 'image/png', 'Cache-Control': 'max-age=3600' }); return res.end(fs.readFileSync(f));
  }
  if (rel.startsWith('/cdn/')) {
    const jmeno = rel.slice(5).replace(/[^\w.-]/g, '_');
    const f = path.join(cdnCache, jmeno);
    if (!fs.existsSync(f)) {
      try { execFileSync('curl', ['-sfL', '--max-time', '20', '-o', f, CDN + rel.slice(5)]); } catch { /* bez obrázku */ }
    }
    if (!fs.existsSync(f)) { res.writeHead(404); return res.end(); }
    res.writeHead(200, { 'Content-Type': /\.png$/i.test(f) ? 'image/png' : /\.webp$/i.test(f) ? 'image/webp' : 'image/jpeg', 'Cache-Control': 'max-age=3600' });
    return res.end(fs.readFileSync(f));
  }
  if (rel === '/kosik') { res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' }); return res.end(stranka('Košík', `<main><h1>Košík</h1><pre>${JSON.stringify(KOSIK, null, 1)}</pre></main>`)); }
  const p = DATA.produkty.find(one => one.url === rel);
  if (p) { res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' }); return res.end(detail(p)); }
  const kat = { '/kravaty': 'kravata', '/motylky': 'motylek', '/ksandy': 'ksandy', '/kapesnicky': 'kapesnicek', '/': '' }[rel];
  if (kat !== undefined) {
    const seznam = DATA.produkty.filter(one => !kat || (kat === 'motylek' ? /motylek/.test(one.varianta) : kat === 'kravata' ? one.typ === 'kravata' && !/motylek/.test(one.varianta) : one.typ === kat)).slice(0, 24);
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    return res.end(stranka('Doplňky', `<main><h1>Doplňky</h1><div class="products">${seznam.map(karta).join('')}</div></main>`));
  }
  res.writeHead(404); res.end('nenalezeno');
});
const PORT = Number(process.env.PORT) || 4330;
await new Promise(r => server.listen(PORT, r));

const pw = (await import('playwright')).default;
const browser = await pw.chromium.launch();
const chyby = [];
const zarizeni = {
  mobil: { ...pw.devices['iPhone 13'] },
  pc: { viewport: { width: 1440, height: 900 }, deviceScaleFactor: 1 }
};
const jen = process.env.JEN ? process.env.JEN.split(',') : Object.keys(zarizeni);
const scenar = SCENAR ? (await import(path.resolve(SCENAR))).default : null;
for (const kde of jen) {
  const ctx = await browser.newContext(zarizeni[kde]);
  const page = await ctx.newPage();
  page.on('pageerror', e => chyby.push(`${kde}: ${e.message}`));
  page.on('console', m => { if (m.type() === 'error' && !/404|Failed to load resource/.test(m.text())) chyby.push(`${kde}: konzole: ${m.text()}`); });
  let i = 0;
  const snimek = async (jmeno, cely = false) => {
    i += 1;
    const f = path.join(VYSTUP, `${kde}-${String(i).padStart(2, '0')}-${jmeno}.png`);
    await page.screenshot({ path: f, fullPage: cely });
    return f;
  };
  const base = `http://localhost:${PORT}`;
  if (scenar) await scenar({ page, snimek, mobil: kde === 'mobil', base, DATA, KOSIK, ZAPSANO });
  await ctx.close();
}
await browser.close();
server.close();
if (chyby.length) console.log('chyby:\n' + chyby.join('\n'));
