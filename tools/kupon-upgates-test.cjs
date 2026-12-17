/**
 * Slevový kupón zakládaný v administraci Upgates (bez API).
 *
 * Skutečnou administraci tu nemáme, ale máme její formulář nového kupónu
 * (tools/fixtures/upgates-kupon-novy.html, uložený z prohlížeče). Skript,
 * který aplikace do okna posílá, se pustí v Chromiu nad tímhle formulářem
 * a zkontroluje se, co by se odeslalo — přesně jako by to poslal prohlížeč.
 *
 *   npx tsc -p tsconfig.main.json --outDir dist/ptdist
 *   node tools/kupon-upgates-test.cjs
 */
const path = require('path');
const { DIST } = require('./ptrans/harness.cjs');
const k = require(path.join(DIST, 'kuponUpgates.js'));
const v = require(path.join(DIST, 'vydaniPoukazu.js'));
const vo = require(path.join(DIST, 'vouchers.js'));

let bad = 0;
const ok = (label, cond, note = '') => { if (!cond) bad++; console.log(`  ${cond ? '✓' : '✗'} ${label}${cond ? '' : `   ${JSON.stringify(note)}`}`); };

console.log('nastavení šablony:\n');
const n = vo.upgatesNastaveni('{"mesicu":12,"minObjednavka":"1 500,5 Kč","vAkci":true,"predpona":"DAR <x>"}');
ok('měsíce', n.mesicu === 12, n);
ok('min. objednávka jen číslo', n.minObjednavka === '1500.5', n);
ok('předpona bez divných znaků', n.predpona === 'DARx', n);
ok('rozbitý JSON → výchozí', vo.upgatesNastaveni('{rozbite').mesicu === 0);
ok('pevný kód není nastavení', vo.upgatesNastaveni('DEKUJEME300').predpona === '');

const radek = (o = {}) => ({ id: 't', name: 'Poukaz 1000', value: '1 000', unit: 'CZK', valid_until: '2027-06-30', code_mode: 'upgates',
  fixed_code: JSON.stringify({ mesicu: 12, minObjednavka: '', vAkci: true, predpona: '' }), ...o });
const dnes = new Date(2026, 0, 31);
ok('platnost 12 měsíců od vydání', vo.platnostSablony(radek(), dnes) === '2027-01-31', vo.platnostSablony(radek(), dnes));
ok('31. 1. + 1 měsíc → konec února',
  vo.platnostSablony(radek({ fixed_code: '{"mesicu":1}' }), dnes) === '2026-02-28', vo.platnostSablony(radek({ fixed_code: '{"mesicu":1}' }), dnes));
ok('0 měsíců → pevné datum ze šablony', vo.platnostSablony(radek({ fixed_code: '{"mesicu":0}' }), dnes) === '2027-06-30');
ok('obyčejná šablona → pevné datum', vo.platnostSablony(radek({ code_mode: 'unique' }), dnes) === '2027-06-30');

const p = v.parametryZeSablony(radek(), 'jana@example.cz · obj. 1234', '#qa1', dnes);
ok('typ cena', p.typ === 'price', p);
ok('hodnota 1000', p.hodnota === 1000, p);
ok('měna CZK', p.mena === 'CZK', p);
ok('platí od dneška', p.platnostOd === '2026-01-31', p);
ok('platí do', p.platnostDo === '2027-01-31', p);
ok('bez min. objednávky', p.odHodnoty === null, p);
ok('poznámka nese objednávku i značku', p.poznamka.includes('obj. 1234') && p.poznamka.includes('#qa1'), p.poznamka);
ok('bez předpony nechá kód Upgates', p.kod === '', p);
const eur = v.parametryZeSablony(radek({ value: '50', unit: 'EUR', fixed_code: '{"mesicu":6,"minObjednavka":"80","predpona":"SK-"}' }), '', '#qa2', dnes);
ok('EUR + min. objednávka', eur.mena === 'EUR' && eur.odHodnoty === 80, eur);
ok('předpona + 8 znaků', /^SK-[A-Z2-9]{8}$/.test(eur.kod), eur.kod);
ok('procenta', v.parametryZeSablony(radek({ value: '15', unit: 'percent' }), '', '#', dnes).typ === 'percentage');
ok('doprava zdarma', v.parametryZeSablony(radek({ value: '', unit: 'shipping' }), '', '#', dnes).typ === 'payment_shipment');
let hodila = false;
try { v.parametryZeSablony(radek({ value: '' }), '', '#', dnes); } catch { hodila = true; }
ok('bez hodnoty se kupón nezaloží', hodila);

console.log('\nvlastní poukaz:\n');
const vl = v.parametryZadani({ nazev: 'Vlastní poukaz', value: '1 500', unit: 'CZK', platnostDo: '2027-03-01', minObjednavka: '2000', vAkci: false, predpona: 'VIP' }, 'petr@example.cz', '#qa7', dnes);
ok('hodnota a datum z ručního zadání', vl.hodnota === 1500 && vl.platnostDo === '2027-03-01' && vl.odHodnoty === 2000 && vl.vAkci === false, vl);
ok('předpona i u vlastního', /^VIP[A-Z2-9]{8}$/.test(vl.kod), vl.kod);
ok('poznámka říká „Vlastní poukaz"', vl.poznamka.includes('Vlastní poukaz') && vl.poznamka.includes('#qa7'), vl.poznamka);
ok('nesmyslné datum se nepošle', v.parametryZadani({ nazev: 'x', value: '10', unit: 'EUR', platnostDo: '1. 3.', minObjednavka: '', vAkci: true, predpona: '' }, '', '#', dnes).platnostDo === '');
(async () => {
  let chyba = '';
  try { await v.vydejVlastni({ value: '', unit: 'CZK', platnostDo: '', minObjednavka: '', vAkci: true, predpona: '' }, 1, ''); } catch (e) { chyba = e.message; }
  ok('bez hodnoty se administrace vůbec neotevře', /platnou hodnotu/.test(chyba), chyba);
})();

console.log('\nověření uloženého kupónu:\n');
const P = { typ: 'price', hodnota: 1000, mena: 'CZK', platnostOd: '2026-12-17', platnostDo: '2027-12-17', odHodnoty: null, vAkci: true, poznamka: 'x #qa9', kod: 'ABC' };
const K = { kod: 'ABC', cena: '1000', procento: '', poznamka: 'x #qa9', mena: 'CZK', platnostDo: '2027-12-17', typ: 'price', aktivni: true };
ok('sedí → bez rozdílu', k.rozdilKuponu(P, '#qa9', K) === '');
ok('bez značky = neuložilo se', k.rozdilKuponu(P, '#qa9', { ...K, poznamka: '' }) === 'kupón se neuložil');
ok('jiná hodnota', /hodnota/.test(k.rozdilKuponu(P, '#qa9', { ...K, cena: '100' })));
ok('jiný kód', /kód/.test(k.rozdilKuponu(P, '#qa9', { ...K, kod: 'XYZ' })));
ok('neaktivní', /aktivní/.test(k.rozdilKuponu(P, '#qa9', { ...K, aktivni: false })));
ok('nic nenačteno', k.rozdilKuponu(P, '#qa9', null) !== '');

for (const [nazev, kod] of [['najdi nový', k.skriptNajdiNovy()], ['vyplnění', k.skriptVyplneni(P)], ['uložení', k.SKRIPT_ULOZ],
  ['chyby', k.SKRIPT_CHYBY], ['kontrola', k.SKRIPT_KONTROLA], ['stav', k.SKRIPT_STAV]]) {
  let jde = true;
  try { new Function(kod); } catch (e) { jde = String(e.message); }
  ok(`skript „${nazev}" se dá přeložit`, jde === true, jde);
}

(async () => {
  let chromium;
  let browser;
  try {
    ({ chromium } = require('playwright'));
    browser = await chromium.launch();
  } catch (e) {
    console.log('\n  (Chromium není k dispozici — zkouška nad formulářem přeskočena)');
    return finish();
  }
  console.log('\nformulář nového kupónu v Chromiu:\n');
  const page = await browser.newPage();
  await page.goto('file://' + path.join(__dirname, 'fixtures', 'upgates-kupon-novy.html'));

  ok('čistý formulář nehlásí chybu', (await page.evaluate(k.SKRIPT_CHYBY)) === '', await page.evaluate(k.SKRIPT_CHYBY));
  const out = await page.evaluate(k.skriptVyplneni({ ...P, kod: '', typ: 'price', hodnota: 750, mena: 'EUR', odHodnoty: 40, vAkci: true, poznamka: 'Dárkový poukaz · obj. 77 #qa5' }));
  ok('vrátí číslo kupónu z formuláře', out?.id === '11503', out);
  ok('nechá předvyplněný kód', out?.kod === 'lg2fkypg1u', out);
  const fd = await page.evaluate(() => Object.fromEntries(new FormData(document.querySelector('#frm-voucherForm-voucherForm'))));
  ok('aktivní', fd.active_yn === 'on', fd);
  ok('jeden kód', fd.code_count === 'single', fd);
  ok('není opakované použití', !('global_yn' in fd), fd);
  ok('typ cena', fd.type === 'price', fd);
  ok('cena 750', fd.price === '750', fd);
  ok('měna EUR', fd.currency_id === 'EUR', fd);
  ok('poznámka', fd.note === 'Dárkový poukaz · obj. 77 #qa5', fd);
  ok('platnost od', fd.date_from === P.platnostOd, fd);
  ok('platnost do', fd.date_to === P.platnostDo, fd);
  ok('od hodnoty objednávky', fd.used_from === '40', fd);
  ok('zboží v akci', fd.for_products_in_action_yn === 'on', fd);
  ok('token zůstal', fd._token_ === 'TOKEN', fd);

  const kontrola = await page.evaluate(k.SKRIPT_KONTROLA);
  ok('kontrola přečte, co je ve formuláři', kontrola?.cena === '750' && kontrola?.kod === 'lg2fkypg1u' && kontrola?.typ === 'price', kontrola);

  // Vyplněný formulář už není „nový" (má cenu i poznámku) a název stránky
  // se změní — druhé vyplnění nesmí existující kupón přepsat
  await page.evaluate(() => { document.title = 'Kupón lg2fkypg1u'; });
  const znovu = await page.evaluate(k.skriptVyplneni({ ...P, hodnota: 1 }));
  ok('existující kupón nepřepíše', !!znovu?.chyba, znovu);

  await page.reload();
  const proc = await page.evaluate(k.skriptVyplneni({ ...P, typ: 'percentage', hodnota: 15, kod: 'SLEVA-AB12CD34', vAkci: false }));
  const fd2 = await page.evaluate(() => Object.fromEntries(new FormData(document.querySelector('#frm-voucherForm-voucherForm'))));
  ok('procento', fd2.type === 'percentage' && fd2.percentage === '15', fd2);
  ok('vlastní kód', proc?.kod === 'SLEVA-AB12CD34' && fd2.voucher_code === 'SLEVA-AB12CD34', fd2);
  ok('bez zboží v akci', !('for_products_in_action_yn' in fd2), fd2);

  // Odeslání: klik na Uložit, formulář se pošle; alert jde do proměnné
  await page.evaluate(() => {
    window.__odeslano = false;
    window.nette = { validateForm: () => { window.__odeslano = true; return false; } };
  });
  const jak = await page.evaluate(k.SKRIPT_ULOZ);
  ok('uložení klikne na Uložit', jak === 'klik', jak);
  ok('formulář se odeslal', await page.evaluate(() => window.__odeslano === true));
  await page.evaluate(() => { alert('Některá povinná pole nejsou vyplněná.'); });
  ok('alert neblokuje a hláška se přečte', /povinná pole/.test(await page.evaluate(k.SKRIPT_CHYBY)));
  await page.evaluate(() => { window.__qmChyba = ''; document.body.insertAdjacentHTML('beforeend', '<ul class="error" style="display:none"><li>skrytá šablona</li></ul><ul class="error"><li>Kód kupónu už existuje.</li></ul>'); });
  ok('serverová hláška ano, skrytá ne', (await page.evaluate(k.SKRIPT_CHYBY)) === 'Kód kupónu už existuje.', await page.evaluate(k.SKRIPT_CHYBY));

  // Seznam kupónů: tlačítko „Nový" se najde, odkazy na existující kupóny ne
  await page.setContent(`<html><body>
    <nav><a href="/setup/services/addons/" title="Přidat doplněk"><i class="fa fa-plus"></i></a></nav>
    <table><tr data-row_id="11"><td class="col-voucher_code"><a class="table-link" href="/setup/shop/discount-voucher/edit/?discount_voucher_id=11">abc</a></td>
    <td><a data-href="/setup/shop/discount-voucher/?discount_voucher_id=11&do=deleteVoucher" href="#">Smazat</a></td></tr></table>
    <div class="buttons MainButtonsDesktop"><a class="btn btn-primary" href="/setup/shop/discount-voucher/edit/"><i class="fa fa-plus"></i>Nový</a></div>
  </body></html>`);
  const novy = await page.evaluate(k.skriptNajdiNovy());
  ok('najde tlačítko Nový', /\/setup\/shop\/discount-voucher\/edit\/$/.test(novy.href), novy);
  await page.setContent(`<html><body><div class="MainButtonsDesktop"><a class="btn btn-primary" href="#"><i class="fa fa-plus"></i>Nový kupón</a></div>
    <a href="/setup/shop/discount-voucher/edit/?discount_voucher_id=11">abc</a></body></html>`);
  const klik = await page.evaluate(k.skriptNajdiNovy());
  ok('tlačítko bez odkazu → kliknout', klik.klik === true && !klik.href, klik);
  await page.setContent(`<html><body><a href="/setup/shop/discount-voucher/edit/?discount_voucher_id=11">abc</a><a href="/setup/services/addons/">Přidat doplněk</a></body></html>`);
  const nic = await page.evaluate(k.skriptNajdiNovy());
  ok('bez tlačítka nic nevybere (pak přímá adresa)', !nic.href && !nic.klik, nic);

  await browser.close();
  finish();
})().catch(e => { console.error(e); process.exit(1); });

function finish() {
  console.log(bad ? `\n${bad} chyb` : '\nvše v pořádku');
  process.exit(bad ? 1 : 0);
}
