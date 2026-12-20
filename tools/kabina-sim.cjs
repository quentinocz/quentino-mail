/**
 * Kabina nad skutečným katalogem — bez aplikace, bez AI a bez kreditů.
 *
 * Patrik (18. 12.): „nechci plýtvat časem a kredity na opakované testy…
 * zkus znovu důsledně projít celý katalog". Tenhle nástroj postaví kabinu
 * z exportu podkladů (Zkušební kabina → Nastavení → Revize podkladů →
 * Export), stáhne fotky výrobků z CDN a nakreslí výrobky stejným kódem
 * jako aplikace — jen cestami zdarma. Kde by aplikace sáhla po AI, zapíše
 * se to (a kreslí se dál bez ní). Výsledek: náhledy přesně jako v okně
 * kontroly (nahledProduktu) a souhrn v JSON.
 *
 *   npx tsc -p tsconfig.main.json --outDir dist/ptdist
 *   node tools/kabina-sim.cjs <rozbalený-export> <export-full-products.xml> <výstup> [KÓD…|@typ]
 *
 * Fotky: PNG v mezipaměti (JPEG/WebP převede python3 + Pillow).
 */
const fs = require('fs');
const path = require('path');
const os = require('os');
const crypto = require('crypto');
const { execFileSync } = require('child_process');

process.env.PTRANS_DB = process.env.PTRANS_DB || path.join(os.tmpdir(), 'kabina-sim.db');
const { db, DIST } = require('./ptrans/harness.cjs');
const electron = require('electron');
electron.nativeImage = {
  createFromBuffer: () => ({ getSize: () => ({ width: 0, height: 0 }), isEmpty: () => true }),
  createFromPath: () => ({ getSize: () => ({ width: 0, height: 0 }), isEmpty: () => true })
};

const [EXP, XML, OUT, ...VYBER] = process.argv.slice(2);
if (!EXP || !XML || !OUT) { console.log('použití: node tools/kabina-sim.cjs <export> <xml> <výstup> [kódy]'); process.exit(1); }
fs.mkdirSync(OUT, { recursive: true });

db.exec(require(path.join(DIST, 'zkusebna/schema.js')).ZK_SCHEMA);
for (const a of require(path.join(DIST, 'zkusebna/schema.js')).ZK_ALTERS ?? []) { try { db.exec(a); } catch { /* už je */ } }
db.exec(`CREATE TABLE IF NOT EXISTS products (code TEXT PRIMARY KEY, title_cz TEXT NOT NULL DEFAULT '', url_cz TEXT NOT NULL DEFAULT '', price_cz TEXT NOT NULL DEFAULT '', title_sk TEXT NOT NULL DEFAULT '', url_sk TEXT NOT NULL DEFAULT '', price_sk TEXT NOT NULL DEFAULT '', title_en TEXT NOT NULL DEFAULT '', url_en TEXT NOT NULL DEFAULT '', price_en TEXT NOT NULL DEFAULT '', image TEXT, images TEXT NOT NULL DEFAULT '', category TEXT NOT NULL DEFAULT '', categories TEXT NOT NULL DEFAULT '', manufacturer TEXT NOT NULL DEFAULT '', availability TEXT NOT NULL DEFAULT '', stock INTEGER, price_num REAL, search TEXT NOT NULL DEFAULT '')`);

db.exec(`CREATE TABLE IF NOT EXISTS product_variants (code TEXT PRIMARY KEY, product_code TEXT NOT NULL, variant_id TEXT NOT NULL DEFAULT '', label TEXT NOT NULL DEFAULT '', ean TEXT NOT NULL DEFAULT '', availability TEXT NOT NULL DEFAULT '', stock INTEGER, price TEXT NOT NULL DEFAULT '', main INTEGER NOT NULL DEFAULT 0, sort INTEGER NOT NULL DEFAULT 0, purchase REAL, price_novat REAL)`);
/* Rozpoznání (čtení fotek přes AI) v simulaci nejde — bez účtů skončí hned a kreslí se jako bez něj */
const varovani = console.warn;
console.warn = (...a) => { if (!/příprava látky selhala|vzorek z fotek se nepřečetl/.test(String(a[0]))) varovani(...a); };
const store = require(path.join(DIST, 'zkusebna/store.js'));
const sablony = require(path.join(DIST, 'zkusebna/sablony.js'));
const rev = JSON.parse(fs.readFileSync(path.join(EXP, 'revize.json'), 'utf8'));

/* ---------- postavy a vrstvy z exportu ---------- */
for (const p of rev.postavy) {
  store.zapisPostavu({ id: p.id, vek: p.vek, telo: p.telo, vyskaCm: p.vyskaCm, sirka: p.sirka, vyska: p.vyska, temeno: p.temeno, podrazka: p.podrazka, hotovo: p.hotovo });
  if (p.rucneKotvy && Object.keys(p.rucneKotvy).length) sablony.ulozRucneKotvy(p.id, p.rucneKotvy);
}
for (const v of rev.vrstvy) {
  if (!v.soubor) continue;
  const p = rev.postavy.find(one => one.id === v.postava);
  store.zapisVrstvu({
    postava: v.postava, typ: v.typ, varianta: v.varianta, soubor: path.join(EXP, v.soubor), url: '',
    sirka: p.sirka, vyska: p.vyska, podil: v.podil, okraje: v.okraje, stav: v.stav, potiz: v.potiz, zadani: v.zadani,
    kdy: v.kdy, kov: v.kov ? path.join(EXP, v.kov) : undefined
  });
}

/* ---------- katalog z XML ---------- */
const xml = fs.readFileSync(XML, 'utf8');
const bloky = new Map();
for (const b of xml.split('<PRODUCT>').slice(1)) {
  const kod = /<CODE>([^<]+)<\/CODE>/.exec(b)?.[1];
  if (kod && !bloky.has(kod)) bloky.set(kod, b);
}
const ins = db.prepare('INSERT OR REPLACE INTO products (code, title_cz, image, images, stock) VALUES (?,?,?,?,?)');
for (const p of rev.produkty) {
  const b = bloky.get(p.kod) ?? '';
  const titul = /<DESCRIPTION language="cz">\s*<TITLE>([^<]*)<\/TITLE>/.exec(b)?.[1] || p.nazev;
  const zXml = [...b.matchAll(/<IMAGE>\s*<URL>([^<]+)<\/URL>/g)].map(m => m[1].trim());
  const vse = [...new Set([...(p.fotky ?? []), ...zXml])];
  ins.run(p.kod, titul, vse[0] ?? '', vse.slice(1).join('\n'), 5);
}
try {
  db.exec('CREATE TABLE IF NOT EXISTS ptrans_products (code TEXT PRIMARY KEY, raw_xml TEXT)');
  const insX = db.prepare('INSERT OR REPLACE INTO ptrans_products (code, raw_xml) VALUES (?,?)');
  for (const [kod, b] of bloky) insX.run(kod, b);
} catch { /* rozměry jen z popisu */ }

/* ---------- produkty kabiny ---------- */
const vzorek = soubor => {
  const f = path.join(EXP, soubor);
  return fs.existsSync(f) ? `data:image/png;base64,${fs.readFileSync(f).toString('base64')}` : '';
};
for (const p of rev.produkty) {
  store.zapisProdukt({
    kod: p.kod, typ: p.typ, varianta: p.varianta, hex: p.hex, vzorek: vzorek(`vzorky/${p.kod}.png`), vzorekCm: p.vzorekCm,
    rucne: p.rucne, meritko: p.meritko, kontrola: p.kontrola, ai: p.ai, velikosti: false, schvaleno: p.schvaleno,
    casti: (p.casti ?? []).map((c, i) => ({ ...c, vzorek: vzorek(`vzorky/${p.kod}~${i}.png`) }))
  });
}

/* ---------- výběr ---------- */
let kody = rev.produkty.map(one => one.kod);
if (VYBER.length) {
  const chci = new Set();
  for (const v of VYBER) {
    if (v.startsWith('@')) {
      const [typ, varianta, sada] = v.slice(1).split(':');
      for (const p of rev.produkty) {
        if (p.typ === typ && (!varianta || p.varianta === varianta) && (sada === undefined || (sada === 'sada') === (p.casti.length > 0))) chci.add(p.kod);
      }
    } else chci.add(v);
  }
  kody = kody.filter(k => chci.has(k));
}
/* Po dávkách (OD, DO) — celý katalog se nevejde do jednoho běhu */
if (process.env.OD || process.env.DO) kody = kody.slice(Number(process.env.OD) || 0, Number(process.env.DO) || undefined);

/* ---------- fotky do mezipaměti (PNG) ---------- */
const produkty = require(path.join(DIST, 'zkusebna/produkty.js'));
const cache = path.join(store.zkDir(), 'fotky');
fs.mkdirSync(cache, { recursive: true });
const raw = path.join(os.tmpdir(), 'kabina-sim-raw');
fs.mkdirSync(raw, { recursive: true });
const urls = [...new Set(kody.flatMap(k => produkty.fotkyProduktu(k, 6)))].filter(u => /^https:/.test(u));
const chybi = urls.filter(u => !fs.existsSync(path.join(cache, crypto.createHash('sha1').update(u).digest('hex'))));
if (chybi.length) {
  console.log(`stahuji ${chybi.length} fotek…`);
  const seznam = path.join(raw, 'seznam.txt');
  fs.writeFileSync(seznam, chybi.map(u => `${u}\t${path.join(raw, crypto.createHash('sha1').update(u).digest('hex'))}`).join('\n'));
  execFileSync('bash', ['-c', `cut -f1,2 "${seznam}" | xargs -P 8 -L 1 bash -c 'curl -sS --max-time 40 -o "$1" "$0" || true'`], { stdio: 'inherit', maxBuffer: 1 << 26 });
  execFileSync('python3', ['-I', '-c', `
import sys,os
from PIL import Image
raw,cache=sys.argv[1],sys.argv[2]
for f in os.listdir(raw):
    if len(f)!=40: continue
    try:
        im=Image.open(os.path.join(raw,f)); im.load()
        if max(im.size)>1600: im.thumbnail((1600,1600))
        im=im.convert('RGBA') if im.mode in ('RGBA','LA','P') else im.convert('RGB')
        im.save(os.path.join(cache,f),'PNG')
    except Exception as e: print('fotka',f,e)
`, raw, cache], { stdio: 'inherit' });
}

/* ---------- kreslení ---------- */
const vyk = require(path.join(DIST, 'zkusebna/vykresleni.js'));
const ai = [];
vyk.nastavKreslire(async (zadani) => { ai.push(zadani.slice(0, 80)); throw new Error('AI_NEPOUZITO'); });
const POSTAVA = process.env.POSTAVA || 'dospely-bezny';

(async () => {
  const souhrn = [];
  const t0 = Date.now();
  for (const [i, kod] of kody.entries()) {
    const row = store.produktyRows().find(one => one.kod === kod);
    const casti = [-1, ...(row.casti ?? []).map((_, j) => j)];
    const zaznam = { kod, nazev: produkty.nazevProduktu(kod), typ: row.typ, varianta: row.varianta, sada: casti.length > 1, kusy: [] };
    for (const cast of casti) {
      ai.length = 0;
      const t = Date.now();
      let r;
      try { r = await vyk.vykresliKus(kod, cast, POSTAVA, { nahradit: true, bezAi: !!process.env.BEZAI, ...(process.env.ZPUSOB ? { zpusob: process.env.ZPUSOB } : {}) }); }
      catch (e) { r = { stav: 'chyba', potiz: String(e?.message ?? e).slice(0, 200) }; }
      const v = store.vykresleni(kod).find(one => one.postava === POSTAVA && one.cast === cast);
      zaznam.kusy.push({ cast, stav: r?.stav, potiz: r?.potiz || v?.potiz || '', model: v?.model ?? '', ai: ai.length ? ai.slice() : undefined, ms: Date.now() - t });
    }
    try {
      const n = vyk.nahledProduktu(kod, POSTAVA, Number(process.env.VYSKA) || 1000);
      fs.writeFileSync(path.join(OUT, `${kod}.png`), Buffer.from(n.obraz.split(',')[1], 'base64'));
    } catch (e) { zaznam.nahled = String(e?.message ?? e); }
    souhrn.push(zaznam);
    if ((i + 1) % 10 === 0 || i === kody.length - 1) {
      console.log(`${i + 1}/${kody.length} · ${Math.round((Date.now() - t0) / 1000)} s`);
      fs.writeFileSync(path.join(OUT, 'souhrn.json'), JSON.stringify(souhrn, null, 1));
    }
  }
  fs.writeFileSync(path.join(OUT, 'souhrn.json'), JSON.stringify(souhrn, null, 1));
})().catch(e => { console.error(e); process.exit(1); });
