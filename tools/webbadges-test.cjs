/**
 * Odznaky u dopravců v košíku (Texty na webu → Dopravci).
 *
 * Zkouší se obě strany: aplikace (tvar odznaku, co jde na web, seznam
 * dopravců z administrace i z košíku) a skript na e-shopu ve skutečném
 * Chromiu nad stránkou dopravy z košíku — v šířce telefonu, protože tam
 * je řádek dopravce nejužší (Patrik: „nezapomeň na mobile-first design").
 *
 *   npx tsc -p tsconfig.main.json --outDir dist/ptdist
 *   node tools/webbadges-test.cjs
 */
const path = require('path');
const fs = require('fs');
const { DIST } = require('./ptrans/harness.cjs');

let bad = 0;
const ok = (label, cond, note = '') => { if (!cond) bad++; console.log(`  ${cond ? '✓' : '✗'} ${label}${cond ? '' : `   ${JSON.stringify(note)}`}`); };

const secPath = require.resolve(path.join(DIST, 'secure.js'));
require.cache[secPath] = { id: secPath, filename: secPath, loaded: true, exports: { encrypt: v => v, decrypt: v => v } };
const aiPath = require.resolve(path.join(DIST, 'ai.js'));
require.cache[aiPath] = { id: aiPath, filename: aiPath, loaded: true, exports: { ask: async () => '[]' } };

const webtexts = require(path.join(DIST, 'webtexts.js'));
const wb = require(path.join(DIST, 'webbadges.js'));
const { headScript } = require(path.join(DIST, 'webscript.js'));
const { setSetting } = require(path.join(DIST, 'db.js'));

console.log('\nodznaky u dopravců:\n');

/* ---------- seznam dopravců ---------- */
const admin = wb.carriersFromHtml(fs.readFileSync(path.join(__dirname, 'fixtures', 'upgates-admin-dopravy.html'), 'utf8'));
ok('z administrace: 31 doprav, tabulka skupin se přeskočí', admin.length === 31, admin.length);
const ppl = admin.find(c => c.id === '2');
ok('PPL: číslo, jméno, typ, cena, logo', ppl && ppl.name === 'PPL' && ppl.cena === '99 CZK' && ppl.typ === 'Vlastní' && /ppl\.svg$/.test(ppl.logo), ppl);
ok('stejně pojmenované dopravy se odliší číslem a cenou',
  admin.filter(c => c.name === 'PPL / DHL International').map(c => c.cena).join() === '220 CZK,250 CZK,280 CZK');

const kosikHtml = fs.readFileSync(path.join(__dirname, 'fixtures', 'upgates-kosik-doprava.html'), 'utf8');
const kosik = wb.carriersFromHtml(kosikHtml);
ok('z košíku: 5 doprav se zemí', kosik.length === 5 && kosik.every(c => c.countries.join() === 'cz'), kosik.map(c => c.id + c.countries));
ok('jméno z popisku, ne z obrázku', kosik.find(c => c.id === '16')?.name === 'Zásilkovna Výdejní místo');
ok('vestavěný seznam = administrace', wb.VESTAVENI_DOPRAVCI.length === 31 && wb.listCarriers().length === 31);
const merged = wb.mergeCarriersFromHtml(kosikHtml);
ok('vložení košíku nic nezdvojí, jen doplní zemi', merged.added === 0 && merged.carriers.length === 31);
let chyba = '';
try { wb.mergeCarriersFromHtml('<p>nic</p>'); } catch (e) { chyba = e.message; }
ok('stránka bez dopravců → srozumitelná chyba', /nenašel/.test(chyba), chyba);

/* ---------- tvar odznaku ---------- */
const b = wb.normalizeBadge({ text: '🎄 Doručíme do Vánoc', carriers: ['2', '16', '2'], when: 'rocne', fromDay: 1, fromMonth: 12, toDay: 18, toMonth: 12 });
ok('výchozí vzhled Vánoce', b.look === 'vanoce' && b.bg === '#b91c1c');
ok('dopravci bez opakování', b.carriers.join() === '2,16');
ok('platný', wb.validateBadge(b) === '');
ok('bez textu neprojde', /text/.test(wb.validateBadge(wb.normalizeBadge({ carriers: ['2'] }))));
ok('bez dopravce neprojde', /dopravce/.test(wb.validateBadge(wb.normalizeBadge({ text: 'x' }))));
ok('termín pozpátku neprojde', /po začátku/.test(wb.validateBadge(wb.normalizeBadge({
  text: 'x', carriers: ['2'], when: 'termin', from: '2026-12-10T10:00', to: '2026-12-01T10:00' }))));
const vlastni = wb.normalizeBadge({ text: 'x', carriers: ['2'], look: 'vlastni', bg: '#123456', fg: 'nesmysl' });
ok('vlastní barva, nesmysl → výchozí', vlastni.bg === '#123456' && vlastni.fg === '#ffffff');

/* ---------- co jde na web ---------- */
const vypnuty = wb.normalizeBadge({ text: 'vypnutý', carriers: ['2'], off: true });
const prosly = wb.normalizeBadge({ text: 'prošlý', carriers: ['2'], when: 'termin', from: '2026-01-01T00:00', to: '2026-01-02T00:00' });
const web = wb.badgesForWeb([b, vypnuty, prosly], Date.parse('2026-12-18T12:00:00Z'));
ok('na web jde jen zapnutý a neprošlý', web.length === 1 && web[0].text.cz === '🎄 Doručíme do Vánoc', web);
ok('bez interního názvu', !('name' in web[0]));
ok('roční období v souboru', web[0].fromMonth === 12 && web[0].toDay === 18);

wb.writeBadges([b]);
let data = JSON.parse(webtexts.payload([]));
ok('plán nese odznaky i seznam dopravců', data.badges?.length === 1 && data.carriers?.length === 31);
wb.writeBadges([vypnuty]);
data = JSON.parse(webtexts.payload([]));
ok('bez odznaků se soubor nezvětší', !data.badges && !data.carriers);

/* Natažení z webu (druhý počítač): názvy a vypnuté odznaky zůstanou z aplikace */
wb.writeBadges([{ ...b, name: 'Vánoce' }, vypnuty]);
wb.mergeBadgesFromWeb([{ ...wb.badgesForWeb([b])[0] }]);
const po = wb.listBadges();
ok('po natažení: název zůstal, vypnutý zůstal', po.length === 2 && po.find(x => x.id === b.id)?.name === 'Vánoce' && po.some(x => x.off), po.map(x => x.name + x.off));
wb.mergeBadgesFromWeb([]);
ok('smazaný na druhém počítači zmizí, vypnutý zůstane', wb.listBadges().length === 1 && wb.listBadges()[0].off);

/* ---------- skript na e-shopu v Chromiu ---------- */
(async () => {
  let browser;
  try { browser = await require('playwright').chromium.launch(); }
  catch { console.log('\n  (Chromium není — zkouška skriptu přeskočena)'); return konec(); }
  console.log('\nskript v košíku (Chromium, šířka telefonu):\n');

  const PLAN_URL = 'https://plan.example/quentino-texty.json';
  const script = headScript({ url: PLAN_URL, ttl: 300 });
  const teď = Date.now();
  const plan = {
    v: 1, plans: [], xmas: { on: false },
    badges: [
      { id: 'a', when: 'vzdy', text: { cz: '🎄 Doručíme **do Vánoc**', sk: '🎄 Doručíme do Vianoc', en: '' },
        note: { cz: 'při objednání do 19. 12.', sk: '', en: '' }, bg: '#b91c1c', fg: '#ffffff', carriers: ['2', '16'] },
      { id: 'b', when: 'termin', fromMs: teď - 60_000, toMs: teď + 3_600_000, text: { cz: 'Nejrychlejší', sk: '', en: '' },
        bg: '#dcfce7', fg: '#166534', carriers: ['2'] },
      { id: 'c', when: 'termin', fromMs: teď + 3_600_000, toMs: teď + 7_200_000, text: { cz: 'Ještě ne', sk: '', en: '' },
        bg: '#111111', fg: '#ffffff', carriers: ['11'] }
    ]
  };

  async function otevri(host, sirka) {
    const ctx = await browser.newContext({ viewport: { width: sirka, height: 800 }, deviceScaleFactor: 1 });
    const page = await ctx.newPage();
    await page.route('**/*', route => {
      const u = route.request().url();
      if (u.startsWith(PLAN_URL)) return route.fulfill({ status: 200, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify(plan) });
      if (u.startsWith(`https://${host}/shipment`)) return route.fulfill({ status: 200, contentType: 'text/html; charset=utf-8', body: kosikHtml.replace('<!--SKRIPT-->', script) });
      return route.fulfill({ status: 204, body: '' });
    });
    await page.goto(`https://${host}/shipment`);
    await page.waitForFunction(() => document.querySelectorAll('.q-sbadge').length > 0, null, { timeout: 8000 }).catch(() => {});
    return { page, ctx };
  }
  const radek = (page, id) => page.evaluate(id => {
    const cell = document.querySelector(`input[data-shipment_id="${id}"]`).closest('tr').querySelector('.order-td-label');
    return [...cell.querySelectorAll('.q-sbadge-g')].map(x => x.textContent);
  }, id);

  const { page, ctx } = await otevri('www.quentino.cz', 360);
  ok('PPL: dva odznaky (stálý + termín)', JSON.stringify(await radek(page, '2')) === JSON.stringify(['🎄 Doručíme do Vánocpři objednání do 19. 12.', 'Nejrychlejší']), await radek(page, '2'));
  ok('Zásilkovna: jen vánoční', (await radek(page, '16')).length === 1);
  ok('Balíkovna: budoucí termín ještě ne', (await radek(page, '11')).length === 0);
  ok('tučné slovo je tučné', await page.evaluate(() => !!document.querySelector('.q-sbadge b')));
  const stitek = await page.evaluate(() => {
    const st = document.querySelector('.q-sbadge');
    const cell = st.closest('.order-td-label');
    return { sirka: st.getBoundingClientRect().width, bunka: cell.getBoundingClientRect().width, radku: Math.round(st.getBoundingClientRect().height / parseFloat(getComputedStyle(st).lineHeight)) };
  });
  ok('štítek je krátký (nepřes celou šířku) a na jeden řádek', stitek.sirka < stitek.bunka * 0.8 && stitek.radku === 1, stitek);
  const mista = await page.evaluate(() => {
    const cell = document.querySelector('input[data-shipment_id="2"]').closest('tr').querySelector('.order-td-label');
    const box = cell.querySelector('.q-sbadges');
    const label = cell.querySelector('label').getBoundingClientRect();
    const r = box.getBoundingClientRect();
    const cena = cell.closest('tr').querySelector('.order-td-price1').getBoundingClientRect();
    return {
      podNazvem: r.top >= label.bottom - 1,
      predPoznamkou: box.nextElementSibling && box.nextElementSibling.classList.contains('AffiliateName'),
      vBunce: r.right <= cell.getBoundingClientRect().right + 0.5,
      nezasahujeDoCeny: r.right <= cena.left + 0.5,
      bezVodorovnehoPosunu: document.documentElement.scrollWidth <= window.innerWidth,
      pismo: parseFloat(getComputedStyle(box.querySelector('.q-sbadge')).fontSize)
    };
  });
  ok('na telefonu pod názvem, před poznámkou', mista.podNazvem && mista.predPoznamkou, mista);
  ok('nepřeteče z buňky ani do ceny, stránka se nehýbe do boku', mista.vBunce && mista.nezasahujeDoCeny && mista.bezVodorovnehoPosunu, mista);
  ok('písmo 12 px na telefonu', mista.pismo === 12, mista.pismo);
  await page.screenshot({ path: path.join(require('os').tmpdir(), 'odznaky-mobil.png'), fullPage: true });

  // Změna země: Upgates seznam doprav překreslí (snippet) — odznaky se musí vrátit
  const smazano = await page.evaluate(() => {
    const s = document.getElementById('snippet--shipments');
    s.innerHTML = s.innerHTML.replace(/<div class="q-sbadges"[\s\S]*?<\/div>(?=\s*<div id="AffiliateName)/g, '');
    return document.querySelectorAll('.q-sbadge').length;
  });
  ok('Upgates překreslí seznam (odznaky pryč)', smazano === 0, smazano);
  await page.waitForTimeout(300);
  ok('po překreslení seznamu doprav jsou odznaky zpátky', (await radek(page, '2')).length === 2, await radek(page, '2'));
  const pocet = await page.evaluate(() => document.querySelectorAll('.q-sbadges').length);
  ok('a nezdvojí se', pocet === 2, pocet);
  ok('styl se vloží jen jednou', await page.evaluate(() => document.querySelectorAll('#q-sbadge-css').length === 1));
  await ctx.close();

  const sk = await otevri('www.quentino.sk', 390);
  ok('na .sk slovenský text (dovětek bez SK → česky)', (await radek(sk.page, '16'))[0] === '🎄 Doručíme do Vianocpři objednání do 19. 12.', await radek(sk.page, '16'));
  await sk.ctx.close();

  const pc = await otevri('www.quentino.cz', 1200);
  const pcMista = await pc.page.evaluate(() => {
    const cell = document.querySelector('input[data-shipment_id="2"]').closest('tr').querySelector('.order-td-label');
    return { pismo: parseFloat(getComputedStyle(cell.querySelector('.q-sbadge')).fontSize), posun: document.documentElement.scrollWidth <= window.innerWidth };
  });
  ok('na počítači 12,5 px a bez posunu', pcMista.pismo === 12.5 && pcMista.posun, pcMista);
  await pc.ctx.close();

  await browser.close();
  konec();
})().catch(e => { console.error(e); process.exit(1); });

function konec() {
  console.log(bad ? `\n${bad} chyb` : '\nvše v pořádku');
  process.exit(bad ? 1 : 0);
}
