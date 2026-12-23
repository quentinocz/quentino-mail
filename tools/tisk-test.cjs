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

/*
 * Poloviny A4 (A5 na šířku, 23. 12.): štítek přes celou šířku s rámečkem
 * se nesmí rozříznout na dvě čtvrtiny. Rámeček kolem každé poloviny,
 * uvnitř text vlevo a kód vpravo — uprostřed svisle nic kromě rámečku.
 */
function ramecek(x, y, w, h, t = 2) {
  return [{ x, y, w, h: t }, { x, y: y + h - t, w, h: t }, { x, y, w: t, h }, { x: x + w - t, y, w: t, h }];
}
const a5 = stranka(413, 585, [
  ...ramecek(10, 10, 393, 270), { x: 30, y: 40, w: 120, h: 60 }, { x: 270, y: 150, w: 110, h: 80 },
  ...ramecek(10, 305, 393, 270), { x: 30, y: 340, w: 120, h: 60 }, { x: 270, y: 450, w: 110, h: 80 }
]);
const a5casti = t.stitkyNaStrance(413, 585, a5, dpi);
check('dva štítky A5 na A4 zůstanou celé', a5casti.length, 2);
check('a jsou přes celou šířku', a5casti.every(c => c.w > 380), true);
check('natvrdo „4 na A4" je rozřízne', t.stitkyNaStrance(413, 585, a5, dpi, '4').length, 4);
check('„1 na stranu" nedělí vůbec', t.stitkyNaStrance(413, 585, a5, dpi, '1').length, 1);
/* Čtvrtiny s řezací čárou napříč celým archem (svisle i vodorovně) */
const sCarou = stranka(413, 585, [
  { x: 206, y: 0, w: 1, h: 585 }, { x: 0, y: 292, w: 413, h: 1 },
  ...ramecek(12, 12, 180, 268), { x: 30, y: 40, w: 100, h: 50 },
  ...ramecek(220, 12, 180, 268), { x: 240, y: 40, w: 100, h: 50 },
  ...ramecek(220, 305, 180, 268), { x: 240, y: 330, w: 100, h: 50 }
]);
const cc = t.stitkyNaStrance(413, 585, sCarou, dpi);
check('řezací čára napříč archem dělení nezastaví (3 ze 4)', cc.length, 3);
check('a štítek z čáry nevznikne', cc.every(c => c.w > 150 && c.h > 200), true);

/* Arch A4: políčka, rozvržení od načatého místa, vměstnání */
const arch4 = t.archPodleId('4xA6');
check('arch 4 na A4: políčka 105 × 148,5 mm', t.polickaArchu(arch4).map(p => [p.x, p.y, p.w, p.h]),
  [[0, 0, 105, 148.5], [105, 0, 105, 148.5], [0, 148.5, 105, 148.5], [105, 148.5, 105, 148.5]]);
check('posun se přičte ke všem', t.polickaArchu(t.archPodleId('2xA5'), 1.5, -2).map(p => [p.x, p.y]), [[1.5, -2], [1.5, 146.5]]);
check('osm A7', t.polickaArchu(t.archPodleId('8xA7')).length, 8);
const r = t.rozvrhni(4, arch4, 3);
check('načatý arch: od 3, pak nový list', r.mista.map(m => [m.list, m.policko]), [[0, 3], [0, 4], [1, 1], [1, 2]]);
check('a příště od 3', r.dalsi, 3);
check('dotištěný arch → příště nový', t.rozvrhni(3, arch4, 2).dalsi, 1);
check('nesmyslný start se srovná', t.rozvrhni(1, arch4, 9).mista[0].policko, 4);
const v = t.vmestnej(105, 148, 202, 140);
check('A6 na výšku do A5 na šířku: otočit a zvětšit', [v.otocit, Math.round(v.w), Math.round(v.h)], [true, 197, 140]);
check('A6 do A6 bez otáčení', t.vmestnej(105, 148, 97, 140).otocit, false);
const nn = t.normalizujTisk({ archStart: { '4xA6': 9, '2xA5': 2 }, dopravci: { ppl: { kam: 'a4', arch: 'nesmysl' } } });
check('načatý arch mimo rozsah se zahodí', nn.archStart, { '2xA5': 2 });
check('dopravce: neznámý arch → 4 na A4, chybějící → výchozí', [nn.dopravci.ppl.kam, nn.dopravci.ppl.arch, nn.dopravci.zasilkovna.kam], ['a4', '4xA6', 'termo']);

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
