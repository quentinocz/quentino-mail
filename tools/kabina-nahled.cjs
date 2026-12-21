/**
 * Kabina jako na e-shopu — se skutečnými vrstvami, kresbami a cenami.
 *
 * Patrik (20. 12.): „podívej se ještě důkladně na celou kabinu jak na PC
 * tak v mobilu". Zkouška v preview-okna má schválně umělé vrstvy (měří
 * barvy), takže se na ní nedá posoudit, jak kabina **vypadá** a jak se
 * v ní nakupuje. Tenhle nástroj vezme databázi po kabina-sim (postavy,
 * vrstvy, kresby výrobků) a celý katalog z exportu a postaví seznam
 * stejnou funkcí, jakou se vystavuje na web. Výsledek je složka, kterou
 * obslouží tools/kabina-eshop.mjs (náhradní e-shop + snímky obrazovky).
 *
 *   BEZAI=1 node tools/kabina-sim.cjs <export> <xml> <výstup-sim> KÓDY…
 *   PTRANS_DB=/tmp/kabina-sim.db PTRANS_KEEP=1 node tools/kabina-nahled.cjs <xml> <složka>
 */
const fs = require('fs');
const path = require('path');
const os = require('os');
const crypto = require('crypto');

process.env.PTRANS_DB = process.env.PTRANS_DB || path.join(os.tmpdir(), 'kabina-sim.db');
process.env.PTRANS_KEEP = '1';
const { db, DIST } = require('./ptrans/harness.cjs');
const electron = require('electron');
electron.nativeImage = {
  createFromBuffer: () => ({ getSize: () => ({ width: 0, height: 0 }), isEmpty: () => true }),
  createFromPath: () => ({ getSize: () => ({ width: 0, height: 0 }), isEmpty: () => true })
};

const [XML, OUT] = process.argv.slice(2);
if (!XML || !OUT) { console.log('použití: node tools/kabina-nahled.cjs <xml> <složka>'); process.exit(1); }
fs.mkdirSync(path.join(OUT, 'f'), { recursive: true });

/* Celý katalog s cenami, adresami a velikostmi — tak, jak ho aplikace má z feedu */
const products = require(path.join(DIST, 'products.js'));
for (const sloupec of ['purchase REAL', 'price_novat REAL', "ean TEXT NOT NULL DEFAULT ''", "product_id TEXT NOT NULL DEFAULT ''"]) {
  try { db.exec(`ALTER TABLE products ADD COLUMN ${sloupec}`); } catch { /* už je */ }
}
const n = products.importFeedXml(fs.readFileSync(XML, 'utf8'));
console.log(`katalog: ${n} produktů`);

const manifest = require(path.join(DIST, 'zkusebna/manifest.js'));
const zk = require(path.join(DIST, '../shared/zkusebna.js'));

const soubory = new Map();
const pridej = (zdroj, pripona = '.png') => {
  if (!zdroj || !fs.existsSync(zdroj)) return '';
  const telo = fs.readFileSync(zdroj);
  const jmeno = crypto.createHash('sha1').update(telo).digest('hex').slice(0, 16) + pripona;
  if (!soubory.has(jmeno)) { fs.writeFileSync(path.join(OUT, 'f', jmeno), telo); soubory.set(jmeno, 1); }
  return '/f/' + jmeno;
};
const vzorek = (text) => {
  const m = /^data:image\/png;base64,(.+)$/.exec(text || '');
  if (!m) return text || '';
  const telo = Buffer.from(m[1], 'base64');
  const jmeno = 'v' + crypto.createHash('sha1').update(telo).digest('hex').slice(0, 15) + '.png';
  if (!soubory.has(jmeno)) { fs.writeFileSync(path.join(OUT, 'f', jmeno), telo); soubory.set(jmeno, 1); }
  return '/f/' + jmeno;
};
const slug = (url) => String(url || '').replace(/^https?:\/\/[^/]+/, '');

const prodej = process.env.PRODEJ ? JSON.parse(fs.readFileSync(process.env.PRODEJ, 'utf8')) : undefined;
const data = manifest.kabina(
  (v, kov) => pridej(kov ? v.kov : v.soubor),
  2000,
  {
    vykresleni: (soubor) => pridej(soubor),
    vzorek: (text) => vzorek(text),
    url: (p) => slug(p.url),
    kategorie: {
      kravata: { cz: '/kravaty' }, motylek: { cz: '/motylky' }, ksandy: { cz: '/ksandy' }, kapesnicek: { cz: '/kapesnicky' }
    },
    kontakt: { text: 'Nevíte si rady? Rádi poradíme osobně.', telefon: '+420 607 043 067', mail: 'info@quentino.cz' },
    prodej
  }
);
/* Fotky produktů pro detail v kabině — jako při vystavení (seznamFotek), stáhne se až s detailem */
const produktyModul = require(path.join(DIST, 'zkusebna/produkty.js'));
const fotky = require(path.join(DIST, 'kabina/vystav.js')).seznamFotek([...data.produkty, ...(data.extra || [])].map(p => p.kod), kod => produktyModul.fotkyProduktu(kod, 8));
if (fotky) { fs.writeFileSync(path.join(OUT, 'fotky.json'), JSON.stringify(fotky)); data.fotky = '/fotky.json'; }
/* Obrázky produktů zůstávají na CDN e-shopu (v sandboxu se nestáhnou — kabina musí vydržet i to) */
fs.writeFileSync(path.join(OUT, 'kabina-data.json'), JSON.stringify(data));
console.log(`doplňky mimo model: ${(data.extra || []).length}, kolekcí: ${(data.kolekce || []).length}, fotky: ${fotky ? Object.keys(fotky.f).length : 0} produktů`);
const vykreslenych = data.produkty.filter(p => p.vykresleni || (p.casti || []).some(c => c.vykresleni)).length;
console.log(`seznam: ${data.produkty.length} produktů (${vykreslenych} s kresbou), ${data.vrstvy.length} vrstev, ${data.postavy.length} postav, ${soubory.size} souborů`);
fs.writeFileSync(path.join(OUT, 'kabina.js'), require(path.join(DIST, 'kabina/script.js')).kabinaScript({ zdroj: '/kabina-data.json', ttl: 30 }));
fs.writeFileSync(path.join(OUT, 'zavadec.html'), require(path.join(DIST, 'kabina/loader.js')).kabinaLoader({ skript: '/kabina.js' }));
void zk;
