/**
 * Zkouška štítků produktů (26. 12.): rozvržení na všech rozměrech
 * (nic nepřetéká, nic se nepřekrývá, písmo čitelné, co se nevejde, se
 * řekne), uložené štítky u variant, volné štítky, naskladnění, QR a arch A4.
 */
const path = require('path');
const fs = require('fs');
const os = require('os');
const { db, DIST } = require('./ptrans/harness.cjs');
const { PDFDocument } = require('pdf-lib');

let failed = 0;
function check(label, got, want) {
  const ok = JSON.stringify(got) === JSON.stringify(want);
  if (!ok) failed++;
  console.log(`  ${ok ? '✓' : '✗'} ${label}`);
  if (!ok) { console.log('      čekáno:', JSON.stringify(want)); console.log('      dostal:', JSON.stringify(got)); }
}
const ok = (label, v, pozn = '') => { if (!v) failed++; console.log(`  ${v ? '✓' : '✗'} ${label}${pozn && !v ? `  (${pozn})` : ''}`); };

const S = require(path.join(DIST, '../shared/stitkyProduktu.js'));

/* ---------- rozvržení ---------- */
console.log('rozvržení na všech rozměrech:\n');
const plny = { ...S.PRAZDNY_OBSAH, nazev: 'Hedvábná kravata modrá s jemným vzorem', velikost: '150 cm', material: ['100 % hedvábí'],
  pece: ['prani-rucni', 'beleni-ne', 'buben-ne', 'zehleni-1', 'cisteni-p'], vyrobeno: 'Vyrobeno v Česku', text: 'Ručně šito v Brně', kod: true };

/** Obdélník prvku v mm (text podle odhadu šířky) */
function box(p) {
  if (p.typ === 'text') {
    const w = S.odhadMerka(p.text, p.vel, p.vaha, p.pismo === 'mono');
    const x = p.zarovnani === 'middle' ? p.x - w / 2 : p.zarovnani === 'end' ? p.x - w : p.x;
    return { x, y: p.y - p.vel * 0.78, w, h: p.vel * 0.98 };
  }
  if (p.typ === 'qr' || p.typ === 'pece') return { x: p.x, y: p.y, w: p.vel, h: p.vel };
  if (p.typ === 'logo') return { x: p.x, y: p.y, w: p.w, h: p.h };
  return null;
}
const prekryv = (a, b) => a.x < b.x + b.w - 0.05 && b.x < a.x + a.w - 0.05 && a.y < b.y + b.h - 0.05 && b.y < a.y + a.h - 0.05;

for (const f of S.FORMATY) {
  const roz = S.rozvrhni(f, { obsah: plny, kod: 'KRAV-150', logoPomer: 3.2, merka: S.odhadMerka });
  const boxy = roz.prvky.map(p => ({ p, b: box(p) })).filter(x => x.b);
  const venku = boxy.filter(({ b }) => {
    if (f.tvar === 'kruh') {
      const r = f.sirka / 2;
      return [[b.x, b.y], [b.x + b.w, b.y], [b.x, b.y + b.h], [b.x + b.w, b.y + b.h]].some(([x, y]) => Math.hypot(x - r, y - r) > r - 0.5);
    }
    return b.x < -0.01 || b.y < -0.01 || b.x + b.w > f.sirka + 0.01 || b.y + b.h > f.vyska + 0.01;
  });
  const prekryvy = [];
  for (let i = 0; i < boxy.length; i++) for (let j = i + 1; j < boxy.length; j++) if (prekryv(boxy[i].b, boxy[j].b)) prekryvy.push(`${boxy[i].p.typ}/${boxy[j].p.typ}`);
  const male = roz.prvky.filter(p => p.typ === 'text' && p.vel < 1.75 - 1e-9);
  const velikost = roz.prvky.some(p => p.typ === 'text' && p.text === '150 cm');
  ok(`${f.nazev.padEnd(14)} nic nepřetéká, nepřekrývá se, písmo ≥ 1,75 mm, velikost je vidět${roz.vynechano.length ? `  · nevešlo se: ${roz.vynechano.join(', ')}` : ''}`,
    !venku.length && !prekryvy.length && !male.length && velikost, JSON.stringify({ venku: venku.map(x => x.p.typ), prekryvy, male: male.length, velikost }));
}
{
  const velky = S.rozvrhni(S.FORMATY.find(f => f.id === 't-100x150'), { obsah: plny, kod: 'KRAV-150', logoPomer: 3.2, merka: S.odhadMerka });
  check('100 × 150: vejde se úplně všechno', velky.vynechano, []);
  check('  a pět symbolů péče v pořadí podle normy', velky.prvky.filter(p => p.typ === 'pece').map(p => p.id), ['prani-rucni', 'beleni-ne', 'buben-ne', 'zehleni-1', 'cisteni-p']);
  {
    /*
     * Velký štítek s málo údaji se nesmí ztratit uprostřed: písmo vyroste,
     * obsah zabere víc než polovinu výšky, ale kolem zůstane vzduch.
     */
    const ridky = { ...S.PRAZDNY_OBSAH, nazev: 'Motýlek černý', velikost: 'uni', material: ['100 % hedvábí'] };
    const r = S.rozvrhni(S.FORMATY.find(f => f.id === 't-100x150'), { obsah: ridky, kod: 'MOT', logoPomer: 4, merka: S.odhadMerka });
    const b = r.prvky.map(box).filter(Boolean);
    const podil = (Math.max(...b.map(x => x.y + x.h)) - Math.min(...b.map(x => x.y))) / 150;
    ok(`100 × 150 s málo údaji: obsah vyplní ${Math.round(podil * 100)} % výšky (55–82 %)`, podil >= 0.55 && podil <= 0.82);
    const v = r.prvky.find(p => p.text === 'uni');
    ok('  a velikost je čitelná z dálky (≥ 14 mm)', v && v.vel >= 14, String(v?.vel));
    const pln = velky.prvky.map(box).filter(Boolean);
    ok('100 × 150 se vším: okraj aspoň 5 mm', Math.min(...pln.map(x => x.y)) >= 5 && Math.max(...pln.map(x => x.y + x.h)) <= 145);
  }
  const maly = S.rozvrhni(S.FORMATY.find(f => f.id === 't-20x10'), { obsah: plny, kod: 'KRAV-150', logoPomer: 3.2, merka: S.odhadMerka });
  ok('20 × 10: velikost + QR, ostatní se řekne nahlas', maly.prvky.some(p => p.typ === 'qr') && maly.vynechano.includes('prací symboly') && maly.vynechano.includes('materiál'), JSON.stringify(maly.vynechano));
  const sirka = S.rozvrhni(S.FORMATY.find(f => f.id === 't-50x30'), { obsah: plny, kod: 'KRAV-150', logoPomer: 3.2, merka: S.odhadMerka });
  const qr = sirka.prvky.find(p => p.typ === 'qr');
  ok('50 × 30 (na šířku): QR vpravo, text vlevo od něj', qr && qr.x + qr.vel <= 50 && sirka.prvky.filter(p => p.typ === 'text' && p.zarovnani === 'start').every(p => p.x < qr.x));
  const kruh = S.rozvrhni(S.FORMATY.find(f => f.id === 't-50kruh'), { obsah: plny, kod: 'KRAV-150', logoPomer: 3.2, merka: S.odhadMerka });
  ok('kulatý: text na střed', kruh.prvky.filter(p => p.typ === 'text').every(p => p.zarovnani === 'middle'));
  const bezQr = S.rozvrhni(S.FORMATY.find(f => f.id === 't-40x30'), { obsah: { ...plny, qr: false, logo: false }, kod: 'KRAV-150', logoPomer: 3.2, merka: S.odhadMerka });
  ok('bez QR a loga: nic z nich', !bezQr.prvky.some(p => p.typ === 'qr' || p.typ === 'logo'));
  const volny = S.rozvrhni(S.FORMATY.find(f => f.id === 't-50kruh'), { volny: { text: 'Děkujeme', podtext: 'že jste nakoupili u nás', logo: true }, logoPomer: 3, merka: S.odhadMerka });
  ok('volný štítek: logo, hlavní text větší než podtext', volny.prvky.some(p => p.typ === 'logo')
    && volny.prvky.find(p => p.text === 'Děkujeme').vel > volny.prvky.find(p => p.typ === 'text' && p.text !== 'Děkujeme').vel);
  const vlastni = S.normalizujFormat({ druh: 'a4', sirka: 63.5, vyska: 38.1 });
  check('vlastní arch A4 63,5 × 38,1: mřížka sama 3 × 7, na střed', [vlastni.a4.sloupcu, vlastni.a4.radku, Math.round(vlastni.a4.okrajX * 100) / 100], [3, 7, 9.75]);
  const zmenseny = S.rozvrhni(vlastni, { obsah: plny, kod: 'KRAV-150', logoPomer: 3.2, merka: S.odhadMerka });
  ok('  a obsah se na něj rozloží sám', zmenseny.prvky.some(p => p.typ === 'qr') && zmenseny.prvky.some(p => p.text === '150 cm'));
  check('zalomení: dlouhý název na dva řádky, třetí se zkrátí', S.zalom('Hedvábná kravata modrá s jemným vzorem a kapesníčkem', 18, 2, 700, S.odhadMerka, 2).length, 2);
  check('péče: z každé skupiny jeden, v pořadí normy', S.seradPece(['zehleni-2', 'prani-30', 'zehleni-1', 'beleni-ne']), ['prani-30', 'beleni-ne', 'zehleni-1']);
  ok('každý symbol má SVG a vysvětlivku', S.PECE.every(p => S.peceSvg(p.id).startsWith('<svg') && p.popis.length > 10));
}

/* ---------- rozložení: úplnost a ruční úpravy (27. 12.) ---------- */
console.log('\nrozložení — úplnost a ruční úpravy:\n');
{
  /* Patrikův příklad: na 40 × 30 se název uřízl „Královsky modrý pánsk…" */
  const motylek = { ...S.PRAZDNY_OBSAH, nazev: 'Královsky modrý pánský motýlek matný', material: ['100 % polyester'],
    pece: ['prani-ne', 'beleni-ne', 'buben-ne', 'zehleni-ne', 'cisteni-f'], kod: true };
  const f40 = S.FORMATY.find(f => f.id === 't-40x30');
  const roz = (obsah, f = f40) => S.rozvrhni(f, { obsah, kod: 'PIOMJ19M', logoPomer: 3.6, merka: S.odhadMerka });
  const nazevNa = r => r.prvky.filter(p => p.typ === 'text' && p.vaha === 700).map(p => p.text).join(' ');
  const auto = roz(motylek);
  check('40 × 30: celý název, nic zkrácené ani vynechané', [nazevNa(auto), auto.zkraceno, auto.vynechano], ['Královsky modrý pánský motýlek matný', [], []]);
  ok('  a QR tam je (automatika řekne kde)', auto.prvky.some(p => p.typ === 'qr') && !!auto.qr);

  const sRozl = (rozlozeni) => ({ ...motylek, rozlozeni: { ...S.VYCHOZI_ROZLOZENI, ...rozlozeni } });
  const qrOf = r => r.prvky.find(p => p.typ === 'qr');
  const dole = roz(sRozl({ qr: 'vpravoDole' }));
  const q1 = qrOf(dole);
  ok('QR vpravo dole: v pravém dolním rohu', q1 && Math.abs(q1.x + q1.vel - (dole.oblast.x + dole.oblast.w)) < 0.01 && Math.abs(q1.y + q1.vel - (dole.oblast.y + dole.oblast.h)) < 0.01);
  const nazevDole = dole.prvky.filter(p => p.typ === 'text' && p.vaha === 700);
  ok('  a první řádek názvu nad ním jde přes QR (celá šířka)', nazevDole[0] && nazevDole[0].x + S.odhadMerka(nazevDole[0].text, nazevDole[0].vel, 700) > q1.x);
  const vlevo = qrOf(roz(sRozl({ qr: 'vlevoDole' })));
  ok('QR vlevo dole: u levého okraje', vlevo && Math.abs(vlevo.x - dole.oblast.x) < 0.01);
  const sloupec = roz(sRozl({ qr: 'vpravo' }));
  const q3 = qrOf(sloupec);
  ok('QR vpravo: žádný text nesahá do sloupce QR', sloupec.prvky.filter(p => p.typ === 'text').every(p => p.x + S.odhadMerka(p.text, p.vel, p.vaha, p.pismo === 'mono') <= q3.x + 0.01));
  const dolu = roz(sRozl({ qr: 'dole' }), S.FORMATY.find(f => f.id === 't-45x70'));
  const q4 = qrOf(dolu);
  ok('QR dole: pod veškerým textem', q4 && dolu.prvky.filter(p => p.typ === 'text').every(p => p.y <= q4.y));
  check('ruční poloha se dodrží', [roz(sRozl({ qr: 'vpravo' })).qr, dole.qr, roz(sRozl({ qr: 'vlevoDole' })).qr], ['vpravo', 'vpravoDole', 'vlevoDole']);

  /* Velikost proti automatice */
  const f100 = S.FORMATY.find(f => f.id === 't-100x150');
  const vel = (r, text) => r.prvky.find(p => p.typ === 'text' && p.text.startsWith(text))?.vel ?? 0;
  const zaklad = roz({ ...motylek, velikost: 'uni' }, f100);
  const vetsi = roz({ ...motylek, velikost: 'uni', rozlozeni: { ...S.VYCHOZI_ROZLOZENI, velikosti: { velikost: 1.5 } } }, f100);
  ok('velikost 150 % = větší písmo velikosti', vel(vetsi, 'uni') > vel(zaklad, 'uni') * 1.2);
  const mensiMat = roz({ ...motylek, rozlozeni: { ...S.VYCHOZI_ROZLOZENI, velikosti: { material: 0.7 } } }, f100);
  ok('materiál 70 % = menší písmo materiálu', vel(mensiMat, '100 %') < vel(roz(motylek, f100), '100 %'));
  const zarovnane = roz({ ...motylek, rozlozeni: { ...S.VYCHOZI_ROZLOZENI, zarovnani: 'stred' } });
  ok('zarovnání na střed', zarovnane.prvky.filter(p => p.typ === 'text').every(p => p.zarovnani === 'middle'));

  /* Přehnané zvětšení na malém štítku: nic nesmí vyjet ze štítku a zkrácení se musí přiznat */
  const obri = roz({ ...motylek, rozlozeni: { ...S.VYCHOZI_ROZLOZENI, velikosti: { nazev: 1.8, material: 1.8, pece: 1.8 } } });
  const venku = obri.prvky.map(box).filter(Boolean).filter(b => b.x < -0.01 || b.y < -0.01 || b.x + b.w > 40.01 || b.y + b.h > 30.01);
  check('přehnané zvětšení: nic nevyjede ze štítku 40 × 30', venku.length, 0);
  check('  a „…" na štítku je právě tehdy, když aplikace hlásí zkrácení',
    obri.prvky.some(p => p.typ === 'text' && p.text.endsWith('…')), obri.zkraceno.length > 0);

  /* Kulatý: text po tětivách — uprostřed širší řádky než nahoře */
  const kruh = roz(motylek, S.FORMATY.find(f => f.id === 't-50kruh'));
  check('kulatý 50 mm: všechno se vejde celé', [kruh.zkraceno, kruh.vynechano], [[], []]);
  const v = S.rozvrhni(f40, { volny: { text: 'Děkujeme', podtext: 'za nákup', logo: true, rozlozeni: { ...S.VYCHOZI_ROZLOZENI, velikosti: { text: 0.7 } } }, logoPomer: 3.6, merka: S.odhadMerka });
  const v0 = S.rozvrhni(f40, { volny: { text: 'Děkujeme', podtext: 'za nákup', logo: true }, logoPomer: 3.6, merka: S.odhadMerka });
  ok('volný štítek: menší hlavní text', vel(v, 'Děkujeme') < vel(v0, 'Děkujeme'));

  check('normalizace: mimo rozsah se ořízne, 100 % se nezapisuje, nesmysl = auto',
    S.normalizujRozlozeni({ qr: 'nahoru', zarovnani: 'x', velikosti: { nazev: 3, kod: 0.1, logo: 1, text: 'abc' } }),
    { qr: 'auto', zarovnani: 'auto', velikosti: { nazev: 1.8, kod: 0.6 } });
  check('starý uložený štítek bez rozložení dostane automatiku', S.normalizujObsah({ nazev: 'x' }).rozlozeni, S.VYCHOZI_ROZLOZENI);

  /* Rychlost: náhled se kreslí při každém kliknutí */
  const t0 = Date.now();
  for (const f of S.FORMATY) roz(motylek, f);
  const ms = Date.now() - t0;
  ok(`všech 11 rozměrů za ${ms} ms (< 400 ms)`, ms < 400);
}

/* ---------- data ---------- */
(async () => {
  console.log('\nuložené štítky a produkty:\n');
  db.exec(`
    CREATE TABLE IF NOT EXISTS products (code TEXT PRIMARY KEY, title_cz TEXT NOT NULL DEFAULT '', title_en TEXT NOT NULL DEFAULT '',
      url_cz TEXT NOT NULL DEFAULT '', url_sk TEXT NOT NULL DEFAULT '', url_en TEXT NOT NULL DEFAULT '', image TEXT, stock INTEGER);
    CREATE TABLE IF NOT EXISTS product_variants (code TEXT PRIMARY KEY, product_code TEXT NOT NULL, label TEXT NOT NULL DEFAULT '',
      stock INTEGER, sort INTEGER NOT NULL DEFAULT 0);
    CREATE TABLE IF NOT EXISTS stockin (id TEXT PRIMARY KEY, title TEXT NOT NULL DEFAULT '', state TEXT NOT NULL DEFAULT 'open', created_at TEXT NOT NULL DEFAULT '');
    CREATE TABLE IF NOT EXISTS stockin_items (session_id TEXT NOT NULL, code TEXT NOT NULL, qty INTEGER NOT NULL DEFAULT 0, added_at TEXT NOT NULL DEFAULT '');
  `);
  db.prepare("INSERT OR REPLACE INTO products (code, title_cz, url_cz, stock) VALUES ('KRAV', 'Hedvábná kravata modrá', 'https://www.quentino.cz/kravata-modra', 7)").run();
  db.prepare("INSERT OR REPLACE INTO product_variants (code, product_code, label, stock, sort) VALUES ('KRAV-145', 'KRAV', 'Délka: 145cm', 3, 1), ('KRAV-150', 'KRAV', 'Délka: 150cm', 4, 2)").run();
  db.prepare("INSERT OR REPLACE INTO products (code, title_cz, url_cz, stock) VALUES ('MOT', 'Motýlek černý', '', 2)").run();
  db.prepare("INSERT OR REPLACE INTO stockin (id, title, created_at) VALUES ('n1', 'Dodávka kravat', '2026-12-26T09:00:00Z')").run();
  db.prepare("INSERT INTO stockin_items (session_id, code, qty, added_at) VALUES ('n1', 'KRAV-150', 5, '1'), ('n1', 'MOT', 2, '2')").run();

  const m = require(path.join(DIST, 'stitkyProduktu.js'));
  check('velikost z varianty', [m.velikostZVarianty('Délka: 150cm'), m.velikostZVarianty('Délka: 150cm, Barva: modrá')], ['150 cm', '150 cm · modrá']);
  const radky = m.radkyPro(['KRAV', 'MOT']);
  check('produkt s variantami se rozepíše, bez variant zůstane', radky.map(r => [r.kod, r.velikost, r.sklad]), [['KRAV-145', '145 cm', 3], ['KRAV-150', '150 cm', 4], ['MOT', '', 2]]);
  const z = m.zNaskladneni('n1');
  check('z naskladnění s naskladněnými počty', z.map(x => [x.radek.kod, x.pocet]), [['KRAV-150', 5], ['MOT', 2]]);
  check('seznam naskladnění', m.naskladneni().map(n => [n.id, n.polozek, n.kusu]), [['n1', 2, 7]]);

  const s1 = m.ulozStitek({ kod: 'KRAV-150', obsah: { ...plny, pece: ['zehleni-2', 'zehleni-1'] }, format: 't-40x30' });
  check('uložený štítek: produkt dohledaný, obsah očištěný (jeden symbol ze skupiny)', [s1.produkt, s1.obsah.pece, s1.varianta], ['KRAV', ['zehleni-1'], 'Délka: 150cm']);
  const s2 = m.ulozStitek({ id: s1.id, kod: 'KRAV-150', obsah: { ...plny, text: 'Limitovaná edice' } });
  check('úprava přepíše tentýž štítek', [s2.id === s1.id, m.ulozene({ kod: 'KRAV-150' }).length, s2.obsah.text], [true, 1, 'Limitovaná edice']);
  const s3 = m.ulozStitek({ id: s1.id, kod: 'KRAV-150', obsah: { ...plny, rozlozeni: { qr: 'vpravoDole', zarovnani: 'auto', velikosti: { nazev: 1.2 } } } });
  check('rozložení se uloží se štítkem', [m.ulozene({ kod: 'KRAV-150' })[0].obsah.rozlozeni.qr, s3.obsah.rozlozeni.velikosti.nazev], ['vpravoDole', 1.2]);
  check('štítky celého produktu (předloha pro jinou variantu)', m.ulozene({ produkt: 'KRAV' }).map(s => s.kod), ['KRAV-150']);
  check('hledání v uložených podle názvu produktu', m.ulozene({ hledat: 'kravata' }).length, 1);
  check('počet uložených u řádku', m.radkyPro(['KRAV-150'])[0].ulozenych, 1);

  check('QR: odkaz na produkt s variantou za mřížkou', m.qrText('KRAV-150'), 'https://www.quentino.cz/kravata-modra#v=KRAV-150');
  check('QR: produkt bez adresy → kód', m.qrText('MOT'), 'MOT');
  m.ulozNastaveni({ qr: 'kod' });
  check('QR: přepnuto na holý kód', m.qrText('KRAV-150'), 'KRAV-150');
  m.ulozNastaveni({ qr: 'odkaz' });

  const prod = require(path.join(DIST, 'products.js'));
  const hit = prod.findByCode('https://www.quentino.cz/kravata-modra#v=KRAV-150');
  check('čtečka v aplikaci pozná variantu z QR štítku', hit && [hit.code, hit.isVariant], ['KRAV-150', true]);

  check('volné štítky napoprvé předvyplněné', m.volne().map(v => v.nazev).sort(), ['Děkujeme', 'S láskou zabaleno', 'Veselé Vánoce']);
  const v = m.ulozVolny({ obsah: { text: 'Šťastný nový rok', podtext: '', logo: false, rozlozeni: { qr: 'auto', zarovnani: 'vlevo', velikosti: { text: 0.8 } } } });
  const vUlozeny = m.volne().find(x => x.id === v.id);
  check('volný štítek si pamatuje rozložení', [vUlozeny.obsah.rozlozeni.zarovnani, vUlozeny.obsah.rozlozeni.velikosti.text], ['vlevo', 0.8]);
  check('nový volný štítek, název z textu', [v.nazev, v.obsah.logo], ['Šťastný nový rok', false]);
  ok('smazání volného', m.smazVolny(v.id) && !m.volne().some(x => x.id === v.id));

  const fv = m.ulozFormat({ nazev: 'Visačka', druh: 'termo', sirka: 60, vyska: 40 });
  const vlastniId = fv.find(f => f.nazev === 'Visačka')?.id;
  ok('vlastní rozměr se uloží a nabídne', !!vlastniId && m.formaty().some(f => f.id === vlastniId && f.vlastni));
  ok('a jde smazat', !m.smazFormat(vlastniId).some(f => f.id === vlastniId));

  console.log('\narch A4 a tisk:\n');
  /* Bílý pixel 1 × 1 — obrázek štítku z okna (tady na obsahu nezáleží) */
  const png = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
  const f24 = S.FORMATY.find(f => f.id === 'a4-24');
  const arch = await m.slozArch(f24, Array(30).fill(png), 5);
  const nacteny = await PDFDocument.load(arch.pdf);
  check('30 štítků od políčka 5 na archu 24: dva listy A4', [arch.listu, nacteny.getPageCount(), Math.round(nacteny.getPage(0).getWidth())], [2, 2, 595]);
  check('pozice políčka 5 (2. řádek, 2. sloupec)', S.poziceNaArchu(f24, 4), { x: 70, y: 37.5 });

  /* Tisk bez tiskárny A4 → PDF do Stažených, příště od dalšího políčka */
  const tisk = require(path.join(DIST, 'tisk.js'));
  const pred = m.nastaveni().a4Start['a4-24'];
  const r = await m.tiskni({ formatId: 'a4-24', obrazky: Array(10).fill(png), start: 20, pouzite: { [s1.id]: 10 } });
  check('bez tiskárny A4: arch do Stažených, příště od políčka 6', [r.vytisknuto, fs.existsSync(r.soubor), r.dalsi, m.nastaveni().a4Start['a4-24']], [0, true, 6, 6]);
  if (r.soubor) fs.rmSync(r.soubor, { force: true });
  check('použití se zapíše k uloženému štítku', [m.ulozene({ kod: 'KRAV-150' })[0].tisku > 0, !!m.ulozene({ kod: 'KRAV-150' })[0].pouzito], [true, true]);
  ok('(start předtím nebyl nastavený)', pred === undefined);
  const r2 = await m.tiskni({ formatId: 't-40x30', kusy: [{ png, pocet: 3 }, { png: 'nesmysl', pocet: 5 }], jenPdf: true });
  const pdf2 = await PDFDocument.load(fs.readFileSync(r2.soubor));
  check('kusy z okna: 3 stránky, neplatný obrázek se přeskočí', pdf2.getPageCount(), 3);
  fs.rmSync(r2.soubor, { force: true });
  let chyba = '';
  try { await m.tiskni({ formatId: 't-40x30', obrazky: [] }); } catch (e) { chyba = e.message; }
  check('prázdný tisk se odmítne', chyba, 'Není co tisknout.');
  const pdfTermo = await tisk.pdfZeStitku([png, png], 40, 30);
  const t = await PDFDocument.load(pdfTermo);
  check('termo PDF: stránka na štítek v jeho rozměru', [t.getPageCount(), Math.round(t.getPage(0).getWidth() * 25.4 / 72)], [2, 40]);

  check('smazání uloženého štítku', [m.smazStitek(s1.id), m.ulozene({ kod: 'KRAV-150' }).length], [true, 0]);

  console.log(failed ? `\n✗ ${failed} nesedí\n` : '\n✓ štítky produktů sedí\n');
  process.exit(failed ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
