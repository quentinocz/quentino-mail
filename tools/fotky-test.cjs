/**
 * Fotky produktů: knihovna po kódech (fotky/index.ts).
 *
 *   npx tsc -p tsconfig.main.json --outDir dist/ptdist
 *   node tools/fotky-test.cjs
 */
const path = require('path');
const fs = require('fs');
const os = require('os');
const { DIST, db } = require('./ptrans/harness.cjs');

let bad = 0;
const ok = (label, cond, note = '') => { if (!cond) bad++; console.log(`  ${cond ? '✓' : '✗'} ${label}${cond ? '' : `   ${JSON.stringify(note)}`}`); };

const root = fs.mkdtempSync(path.join(os.tmpdir(), 'fotky-'));
db.prepare('INSERT OR REPLACE INTO settings(key, value) VALUES(?,?)').run('fotkyKoren', root);
db.exec(`CREATE TABLE IF NOT EXISTS products (code TEXT PRIMARY KEY, title_cz TEXT NOT NULL DEFAULT '', image TEXT, images TEXT NOT NULL DEFAULT '', product_id TEXT NOT NULL DEFAULT '')`);
db.exec(`CREATE TABLE IF NOT EXISTS ptrans_drafts (id TEXT PRIMARY KEY, code TEXT NOT NULL DEFAULT '', data TEXT NOT NULL DEFAULT '{}')`);
db.prepare('INSERT OR REPLACE INTO products (code, title_cz, image, images, product_id) VALUES (?,?,?,?,?)')
  .run('PMKV92', 'Bordó pánský motýlek s béžovým lemem a puntíky', 'https://x/a.png', 'https://x/a.png\nhttps://x/b.png', '4711');
db.prepare('INSERT OR REPLACE INTO ptrans_drafts (id, code, data) VALUES (?,?,?)')
  .run('d1', 'PMKV99', JSON.stringify({ langs: { cz: { title: 'Zelený motýlek' } } }));

const f = require(path.join(DIST, 'fotky/index.js'));
const t = f.__test;
console.log('\nfotky produktů:\n');

ok('jméno pro web s názvem produktu (SEO)', t.jmenoProWeb('Bordó pánský motýlek s béžovým lemem a puntíky', 'PMKV92', 1) === 'bordo-pansky-motylek-s-bezovym-lemem-a-puntiky-pmkv92-01.webp',
  t.jmenoProWeb('Bordó pánský motýlek s béžovým lemem a puntíky', 'PMKV92', 1));
ok('dlouhý název se zkrátí po slovech', t.jmenoProWeb('a'.repeat(30) + ' ' + 'b'.repeat(30) + ' ' + 'c'.repeat(30), 'K1', 3).length < 80);
ok('složka kódu bez lomítek', t.slozkaKodu('AB/12:3') === 'AB_12_3');

const zapis = (kod, role, nazev, obsah = 'x') => {
  fs.mkdirSync(path.join(root, kod, role), { recursive: true });
  fs.writeFileSync(path.join(root, kod, role, nazev), obsah);
};
zapis('PMKV92', 'foceni', 'PMKV92-01.jpg'); zapis('PMKV92', 'foceni', 'PMKV92-01.CR3'); zapis('PMKV92', 'foceni', 'PMKV92-02.jpg');
let p = f.prehled({ filtr: 'prace' });
let r = p.polozky.find(x => x.kod === 'PMKV92');
ok('nafocené bez úprav = k úpravě', r?.stav === 'k-uprave' && r.kUprave === 3, r);

zapis('PMKV92', 'upravene', 'PMKV92-01.jpg');
let d = f.detail('PMKV92');
ok('originál s úpravou se pozná podle jména (i RAW téhož snímku)', d.fotky.foceni.filter(x => x.kUprave).map(x => x.nazev).join() === 'PMKV92-02.jpg', d.fotky.foceni.map(x => [x.nazev, x.kUprave]));
ok('upravená bez WebP = k převodu', d.fotky.upravene[0].kWebu === true);
r = f.prehled({ filtr: 'prace' }).polozky.find(x => x.kod === 'PMKV92');
ok('v seznamu k převodu', r?.stav === 'k-webu', r?.stav);

d = f.zapisWeb('PMKV92', 'PMKV92-01.jpg', new Uint8Array([1, 2, 3]));
const web1 = d.fotky.web[0];
ok('WebP s názvem produktu, titulní, k nahrání', web1?.nazev === 'bordo-pansky-motylek-s-bezovym-lemem-a-puntiky-pmkv92-01.webp' && web1.hlavni && !web1.nahrano, web1);
ok('upravená už není k převodu', d.fotky.upravene[0].kWebu === false);
d = f.zapisWeb('PMKV92', 'PMKV92-01.jpg', new Uint8Array([1, 2, 3, 4]));
ok('druhý převod téže úpravy přepíše tentýž soubor', d.fotky.web.length === 1);
r = f.prehled({ filtr: 'prace' }).polozky.find(x => x.kod === 'PMKV92');
ok('produkt na e-shopu s nenahraným WebP = k nahrání', r?.stav === 'k-nahrani' && r.naEshopu, r);
ok('feed: připravené k nahrání', f.cekajiciNaNahrani().some(c => c.kod === 'PMKV92' && c.fotek === 1));

d = f.oznacNahrane('PMKV92', [web1.nazev], true);
ok('označení jako nahrané', !!d.fotky.web[0].nahrano);
zapis('PMKV92', 'upravene', 'PMKV92-02.png'); zapis('PMKV92', 'foceni', 'PMKV92-02.jpg');
d = f.zapisWeb('PMKV92', 'PMKV92-02.png', new Uint8Array([9]));
ok('další fotka dostane další číslo a hlavní zůstane', d.fotky.web.length === 2 && d.fotky.web[1].nazev.endsWith('-02.webp') && d.fotky.web[0].hlavni, d.fotky.web.map(w => w.nazev));
d = f.poradiWebu('PMKV92', [d.fotky.web[1].nazev, d.fotky.web[0].nazev], d.fotky.web[1].nazev);
ok('pořadí a titulní se uloží do složky', d.fotky.web[0].nazev.endsWith('-02.webp') && d.fotky.web[0].hlavni && fs.existsSync(path.join(root, 'PMKV92', '.fotky.json')));

zapis('PMKV99', 'upravene', 'PMKV99-01.jpg');
f.zapisWeb('PMKV99', 'PMKV99-01.jpg', new Uint8Array([1]));
p = f.prehled({ filtr: 'ceka-na-produkt' });
r = p.polozky.find(x => x.kod === 'PMKV99');
ok('rozpracovaný nový produkt (není ve feedu) = čeká na produkt', r?.stav === 'ceka-na-produkt' && r.rozpracovany && r.nazev === 'Zelený motýlek', r);
ok('… jméno pro web z názvu rozpracovaného produktu', f.detail('PMKV99').fotky.web[0]?.nazev === 'zeleny-motylek-pmkv99-01.webp', f.detail('PMKV99').fotky.web[0]?.nazev);
ok('… a nehlásí se jako připravený k nahrání', !f.cekajiciNaNahrani().some(c => c.kod === 'PMKV99'));
p = f.prehled({ filtr: 'vse' });
ok('katalog bez fotek v knihovně = jen na e-shopu', p.polozky.some(x => x.kod === 'PMKV92') && p.souhrn.prace >= 1);

let chyba = '';
try { f.precti('/etc/passwd'); } catch (e) { chyba = e.message; }
ok('soubor mimo knihovnu okno nepřečte', /není v knihovně/.test(chyba), chyba);
ok('soubor z knihovny ano', f.precti(path.join(root, 'PMKV92', 'foceni', 'PMKV92-01.jpg')).length === 1);

fs.rmSync(root, { recursive: true, force: true });
console.log(bad ? `\n${bad} selhalo\n` : '\nvše v pořádku\n');
process.exit(bad ? 1 : 0);
