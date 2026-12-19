/**
 * Zkouška tisku štítků (VEVOR Y428/Y428BT, 19. 12.).
 *
 * Tiskárna tu není — zkouší se to, co rozhoduje o výsledku a dá se spočítat:
 *  1. rozměr štítku v bodech (300 dpi, šířka na celé bajty),
 *  2. rozpoznání štítků na stránce: A6 zůstane celá, arch A4 se rozdělí
 *     na čtvrtiny a prázdné čtvrtiny se vynechají,
 *  3. příkazy TSPL: hlavička, délka bitmapy, obrácené bity (0 = černá).
 */
const path = require('path');
const t = require(path.join(__dirname, '../dist/ptdist/shared/tisk.js'));

let failed = 0;
function check(label, got, want) {
  const ok = JSON.stringify(got) === JSON.stringify(want);
  if (!ok) failed++;
  console.log(`  ${ok ? '✓' : '✗'} ${label}`);
  if (!ok) { console.log('      čekáno:', JSON.stringify(want)); console.log('      dostal:', JSON.stringify(got)); }
}

console.log('\ntisk štítků:\n');

check('4×6 při 300 dpi', t.rozmerVBodech({ sirka: 100, vyska: 150, dpi: 300 }), { w: 1176, h: 1772 });
check('šířka dělitelná osmi i při 203 dpi', t.rozmerVBodech({ sirka: 100, vyska: 150, dpi: 203 }).w % 8, 0);
check('nesmyslné nastavení se srovná', [t.normalizujTisk({ dpi: 600, sytost: 99, rezim: 'fax' }).dpi, t.normalizujTisk({ sytost: 99 }).sytost, t.normalizujTisk({ rezim: 'fax' }).rezim], [300, 15, 'pdf']);

/* Stránka v bodech: obdélník černé v zadaných oblastech */
function stranka(w, h, oblasti) {
  const b = new Uint8Array(w * h);
  for (const o of oblasti) for (let y = o.y; y < o.y + o.h; y++) for (let x = o.x; x < o.x + o.w; x++) b[y * w + x] = 1;
  return b;
}
const dpi = 50;
/* A6 (105×148 mm) při 50 dpi ≈ 207×291 bodů — jeden štítek, i když má poměr stran jako A4 */
const a6 = stranka(207, 291, [{ x: 20, y: 20, w: 160, h: 240 }]);
check('A6 na A6 zůstane jeden štítek', t.stitkyNaStrance(207, 291, a6, dpi).length, 1);
/* A4 (210×297 mm) ≈ 413×585 bodů, štítky ve dvou čtvrtinách ze čtyř */
const a4 = stranka(413, 585, [{ x: 20, y: 20, w: 170, h: 250 }, { x: 226, y: 312, w: 170, h: 250 }]);
const casti = t.stitkyNaStrance(413, 585, a4, dpi);
check('arch A4: dva štítky, prázdné čtvrtiny vynechané', casti.length, 2);
check('a ořízne se kolem obsahu', casti[0].x <= 20 && casti[0].x >= 15 && casti[0].w < 206, true);

/* TSPL */
const w = 16; const h = 2;
const bity = new Uint8Array(w * h);
bity[0] = 1; bity[9] = 1; /* první bod prvního bajtu, druhý bod druhého bajtu */
const balene = t.zabal(bity, w, h);
check('zabalení: nejvyšší bit vlevo', [balene[0], balene[1]], [0x80, 0x40]);
const prikazy = Buffer.from(t.tsplStitek(balene, w, h, { sirka: 100, vyska: 150, mezera: 2, sytost: 8, obratit: false, kopie: 1 }));
const text = prikazy.toString('latin1');
check('hlavička TSPL', ['SIZE 100 mm,150 mm', 'GAP 2 mm,0 mm', 'DENSITY 8', 'CLS', 'BITMAP 0,0,2,2,0,'].every(s => text.includes(s)), true);
const zac = text.indexOf('BITMAP 0,0,2,2,0,') + 'BITMAP 0,0,2,2,0,'.length;
check('bitmapa obrácená (0 = černá)', [prikazy[zac], prikazy[zac + 1], prikazy[zac + 2]], [0x7f, 0xbf, 0xff]);
check('konec PRINT a END', /PRINT 1,1\r\nEND\r\n$/.test(text), true);
const obracene = Buffer.from(t.tsplStitek(balene, w, h, { sirka: 100, vyska: 150, mezera: 2, sytost: 8, obratit: true, kopie: 2 }));
check('„obrátit barvy" a kopie', [obracene[zac], obracene.toString('latin1').includes('PRINT 1,2')], [0x80, true]);
check('kousky pro Bluetooth', t.kousky(new Uint8Array(400), 180).map(k => k.length), [180, 180, 40]);
check('base64 tam a zpět', Array.from(t.zBase64(t.doBase64(new Uint8Array([0, 255, 7])))), [0, 255, 7]);

console.log(failed === 0 ? '\n✓ tisk štítků sedí\n' : `\n${failed} nesedí\n`);
process.exit(failed === 0 ? 0 : 1);
