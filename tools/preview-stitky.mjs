// Náhled okna Štítky produktů (26. 12.) — stejné prostředí jako preview-tisk.mjs.
//
//   npm run build:renderer && node tools/preview-stitky.mjs
import pw from 'playwright';
import http from 'http';
import fs from 'fs';
import path from 'path';

const ROOT = new URL('../dist/renderer/', import.meta.url).pathname;
const SHOTS = new URL('./shots/', import.meta.url).pathname;
fs.mkdirSync(SHOTS, { recursive: true });
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css' };
{
  const html = path.join(ROOT, 'index.html');
  fs.copyFileSync(new URL('./stub.js', import.meta.url).pathname, path.join(ROOT, 'stub.js'));
  let text = fs.readFileSync(html, 'utf8');
  text = text.replace(/<meta http-equiv="Content-Security-Policy"[^>]*>/, '');
  if (!text.includes('stub.js')) text = text.replace('<div id="root"></div>', '<script src="./stub.js"></script>\n    <div id="root"></div>');
  fs.writeFileSync(html, text);
}
const server = http.createServer((req, res) => {
  const rel = (req.url || '/').split('?')[0].replace(/^\//, '') || 'index.html';
  fs.readFile(path.join(ROOT, rel), (err, data) => {
    if (err) { res.writeHead(404); return res.end('nenalezeno'); }
    res.writeHead(200, { 'Content-Type': TYPES[path.extname(rel)] ?? 'application/octet-stream' });
    res.end(data);
  });
});
await new Promise(r => server.listen(4327, r));

const preinstalled = ['/opt/pw-browsers/chromium-1194/chrome-linux/chrome', '/opt/pw-browsers/chromium/chrome-linux/chrome'].find(p => fs.existsSync(p));
const browser = await pw.chromium.launch(preinstalled ? { executablePath: preinstalled } : {});
const page = await browser.newPage({ viewport: { width: 1440, height: 900 }, deviceScaleFactor: 2 });
const problems = [];
page.on('pageerror', e => problems.push('chyba stránky: ' + e.message));
page.on('console', m => { if (m.type() === 'error' && !/favicon|ERR_TUNNEL|ERR_INTERNET/.test(m.text())) problems.push('konzole: ' + m.text()); });
await page.addInitScript(() => {
  document.addEventListener('DOMContentLoaded', () => { document.documentElement.dataset.form = 'desktop'; document.documentElement.dataset.platform = 'mac'; });
});

const say = (label, cond, note = '') => {
  console.log(`${label.padEnd(52)} ${cond ? '✓' : '✗'}${note && !cond ? '  ' + note : ''}`);
  if (!cond) problems.push(`${label}${note ? ` (${note})` : ''}`);
};
const snap = async name => { await page.waitForTimeout(300); await page.screenshot({ path: path.join(SHOTS, `mac-${name}.png`) }); };
const click = async (selector, options = {}) => {
  try { await page.locator(selector, options).first().click({ timeout: 4000 }); }
  catch { problems.push(`nešlo kliknout: ${selector}${options.hasText ? ` (${options.hasText})` : ''}`); }
  await page.waitForTimeout(350);
};
/** Nic v okně nepřetéká do strany a nic se neusekne */
const overflow = async label => {
  const r = await page.evaluate(() => [...document.querySelectorAll('.sp-modal, .sp-modal *')]
    .filter(el => {
      const s = getComputedStyle(el);
      if (s.display === 'none' || el.closest('.sp-platno-box') || el.tagName === 'OPTION') return false;
      return el.scrollWidth > el.clientWidth + 1 && s.overflowX === 'visible' && el.clientWidth > 0;
    })
    .map(el => `${el.tagName}.${String(el.className).slice(0, 40)} ${el.scrollWidth}/${el.clientWidth}`));
  say(`${label}: nic nepřetéká`, r.length === 0, r.slice(0, 4).join(' | '));
};
const calls = ch => page.evaluate(c => (window.__calls || []).filter(x => x[0] === c), ch);

/* ---------- nabídka Funkce → vlastní okno ---------- */
await page.goto('http://localhost:4327/index.html', { waitUntil: 'load' });
await page.waitForTimeout(900);
await click('.ig-switch button', { hasText: 'Funkce' });
await page.evaluate(() => { window.__calls = []; });
await click('.ws-menu-item', { hasText: 'Štítky produktů' });
{
  const o = await calls('tool:open');
  say('Funkce → Štítky produktů otevře vlastní okno', o.length === 1 && o[0][1] === 'stitky', JSON.stringify(o));
}

/* ---------- okno ---------- */
await page.goto('http://localhost:4327/index.html#stitky', { waitUntil: 'load' });
await page.reload({ waitUntil: 'load' });
await page.waitForTimeout(1200);
say('okno se otevře se třemi kroky', await page.locator('.sp-krok').count() === 3);
await snap('90-stitky-prazdne');

// Hledání: výsledky po produktech, s variantami a značkou „štítek"
await page.fill('input[aria-label="Hledat produkt"]', 'krav');
await page.waitForTimeout(700);
say('nalezené varianty seskupené pod produktem', await page.locator('.sp-vysledek-skupina').count() === 1 && await page.locator('.sp-vysledek').count() === 2);
say('u varianty s uloženým štítkem je značka', await page.locator('.sp-vysledek .sp-znacka.ok').count() === 1);
await snap('91-stitky-hledani');
await click('.sp-odkaz', { hasText: 'všechny varianty' });
await page.waitForTimeout(600);
say('obě varianty v seznamu', await page.locator('.sp-polozka').count() === 2);
const znacky = await page.locator('.sp-polozka .sp-znacka').allInnerTexts();
// 145 má uložený štítek, 150 ho dostane jako předlohu od sourozence
say('145 = uložený, 150 = předloha od sourozence', JSON.stringify(znacky) === JSON.stringify(['uložený', 'předloha']), JSON.stringify(znacky));

// Počet podle zásob
await click('.sp-souhrn .sp-odkaz', { hasText: 'všem podle zásob' });
const pocty = await page.locator('.sp-pocet input').evaluateAll(els => els.map(e => e.value));
say('všem podle zásob: 3 a 4', JSON.stringify(pocty) === JSON.stringify(['3', '4']), JSON.stringify(pocty));

// Z naskladnění
await click('.sp-rozbal .btn', { hasText: 'Z naskladnění' });
say('nabídka naskladnění', await page.locator('.sp-pop-polozka').count() === 1);
await click('.sp-pop-polozka');
await page.waitForTimeout(600);
say('z naskladnění přibyl motýlek (150 už tam byla)', await page.locator('.sp-polozka').count() === 3);
await overflow('seznam');

/* ---------- editor ---------- */
await click('.sp-polozka', { hasText: 'Motýlek' });
say('nový štítek: název produktu předvyplněný', (await page.locator('.sp-editor input[placeholder="Název produktu"]').inputValue()) === 'Královsky modrý pánský motýlek matný');
await click('.sp-cip', { hasText: '100 % hedvábí' });
// Prací symboly: jeden z každé skupiny — druhý klik ve skupině přepne
await click('.sp-pece button[aria-label="Ruční praní"]');
await click('.sp-pece button[aria-label="Žehlit do 110 °C"]');
await click('.sp-pece button[aria-label="Žehlit do 150 °C"]');
const zvolene = await page.locator('.sp-pece button[aria-pressed="true"]').evaluateAll(els => els.map(e => e.getAttribute('aria-label')));
say('péče: ve skupině jen jeden symbol', JSON.stringify(zvolene) === JSON.stringify(['Ruční praní', 'Žehlit do 150 °C']), JSON.stringify(zvolene));
say('symboly mají vysvětlivky', await page.locator('.sp-pece button[data-tip*="—"]').count() >= 20);
await page.selectOption('select[aria-label="Vyrobeno v"]', 'Vyrobeno v Česku');
await page.fill('.sp-editor textarea', 'Ručně šito');
await page.waitForTimeout(400);
say('položka je označená jako nová', (await page.locator('.sp-polozka.on .sp-znacka').innerText()) === 'nový');
await snap('92-stitky-editor');
await overflow('editor');

// Uložit k produktu
await page.evaluate(() => { window.__calls = []; });
await click('.sp-obsah-ulozit .btn', { hasText: 'Uložit k produktu' });
const ulozeno = await calls('stitky2:uloz');
say('uloženo k motýlku s péčí a materiálem', ulozeno.length === 1 && ulozeno[0][1].kod === 'MOT'
  && JSON.stringify(ulozeno[0][1].obsah.pece) === JSON.stringify(['prani-rucni', 'zehleni-2']) && ulozeno[0][1].obsah.material[0] === '100 % hedvábí',
  JSON.stringify(ulozeno[0]?.[1]?.obsah));
await page.waitForTimeout(300);
say('po uložení značka „uložený"', (await page.locator('.sp-polozka.on .sp-znacka').innerText()) === 'uložený');

// Předloha z jiného produktu
await page.selectOption('select[aria-label="Uložený štítek"]', '__jiny');
await page.waitForTimeout(400);
say('hledání předlohy nabízí uložené štítky', await page.locator('.sp-predloha').count() >= 1);
await snap('93-stitky-predloha');
await click('.sp-predlohy .icon-btn[aria-label="Zavřít"]');

/* ---------- náhled a tisk ---------- */
const platno = await page.locator('.sp-platno-box canvas').first().evaluate(c => {
  const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data;
  let tmave = 0; for (let i = 0; i < d.length; i += 4) if (d[i] < 100 && d[i + 3] > 0) tmave++;
  return { w: c.width, h: c.height, tmave };
});
say('náhled je vykreslený (QR, text, symboly)', platno.w > 100 && platno.tmave > 500, JSON.stringify(platno));
for (const [id, jmeno] of [['t-20x10', '20x10'], ['t-50kruh', 'kruh'], ['t-100x150', '100x150']]) {
  await page.selectOption('select[aria-label="Formát štítku"]', id);
  await page.waitForTimeout(400);
  await snap(`94-stitky-${jmeno}`);
}
say('20 × 10: varování, co se nevejde', await page.evaluate(async () => {
  const s = document.querySelector('select[aria-label="Formát štítku"]'); s.value = 't-20x10'; s.dispatchEvent(new Event('change', { bubbles: true }));
  await new Promise(r => setTimeout(r, 400));
  return !!document.querySelector('.sp-varovani');
}));

// Arch A4: mapa políček, klik = odkud je arch volný
await page.selectOption('select[aria-label="Formát štítku"]', 'a4-24');
await page.waitForTimeout(500);
say('arch 24: mapa s 24 políčky', await page.locator('.sp-arch-mapa button').count() === 24);
await click('.sp-arch-mapa button[aria-label^="Políčko 5"]');
await snap('95-stitky-a4');
await overflow('arch A4');
await page.evaluate(() => { window.__calls = []; });
await click('.sp-tisk .btn.primary');
await page.waitForTimeout(1200);
const tisk = await calls('stitky2:tiskni');
const celkem = await page.evaluate(() => [...document.querySelectorAll('.sp-pocet input')].reduce((n, e) => n + Number(e.value), 0));
const kusu = (tisk[0]?.[1]?.kusy || []).reduce((n, k) => n + k.pocet, 0);
say('tisk: arch 24 od políčka 5, štítků jako kusů', tisk.length === 1 && tisk[0][1].formatId === 'a4-24' && tisk[0][1].start === 5 && kusu === celkem,
  JSON.stringify(tisk.map(t => [t[1].formatId, t[1].start, kusu, celkem])));
say('každý štítek jednou s počtem (3 obrázky, ne 9)', tisk[0]?.[1]?.kusy?.length === 3 && tisk[0][1].kusy.every(k => k.png.startsWith('data:image/png')));
{
  /* PNG v tiskovém rozlišení: 70 × 37 mm × 12 px/mm */
  const rozmer = await page.evaluate(src => new Promise(r => { const i = new Image(); i.onload = () => r([i.width, i.height]); i.src = src; }), tisk[0][1].kusy[0].png);
  say('obrázek štítku 840 × 444 px (≈ 300 dpi)', JSON.stringify(rozmer) === JSON.stringify([840, 444]), JSON.stringify(rozmer));
}
say('před tiskem se neuložené štítky uloží', (await calls('stitky2:uloz')).length >= 1);

/* Galerie: uložený štítek kravaty (všechny údaje) na všech rozměrech */
await click('.sp-polozka', { hasText: '145 cm' });
for (const id of ['t-40x30', 't-50x30', 't-20x10', 't-45x70', 't-100x150', 't-50kruh', 'a4-4', 'a4-8', 'a4-16', 'a4-24', 'a4-65']) {
  await page.selectOption('select[aria-label="Formát štítku"]', id);
  await page.waitForTimeout(350);
  await page.locator('.sp-platno-box').screenshot({ path: path.join(SHOTS, `galerie-${id}.png`) });
}

/*
 * Rozložení (Patrik, 27. 12.): na 40 × 30 se dlouhý název motýlku uřízl
 * „Královsky modrý pánsk…". Teď se musí vejít celý, a ručně jde QR
 * přesunout dolů (název pak přes celou šířku) a zvětšit písmo.
 */
await click('.sp-polozka', { hasText: 'motýlek' });
await page.selectOption('select[aria-label="Formát štítku"]', 't-40x30');
await page.waitForTimeout(400);
const varovani = await page.locator('.sp-nahled .sp-varovani').allInnerTexts();
say('40 × 30: dlouhý název celý, nic zkrácené ani vynechané', varovani.length === 0, JSON.stringify(varovani));
await snap('9a-stitky-40x30-auto');
if (!(await page.locator('.sp-rozlozeni.otevreno').count())) await click('.sp-rozlozeni-hlava');
say('rozložení: pět poloh QR', await page.locator('.sp-qr-volba').count() === 5);
say('  u automatiky je vidět, co aplikace vybrala', /QR (vpravo|vpravo dole|dole)/.test(await page.locator('.sp-rozlozeni-shrnuti').innerText()));
await click('.sp-qr-volba', { hasText: 'Vpravo dole' });
await click('.sp-velikost-radek', { hasText: 'Název' }).catch(() => {});
await click('button[aria-label="Větší: Název"]');
await click('button[aria-label="Větší: Název"]');
const shrnuti = await page.locator('.sp-rozlozeni-shrnuti').innerText();
say('QR vpravo dole a název 120 % ve shrnutí', /vpravo dole/.test(shrnuti) && /název 120 %/.test(shrnuti), shrnuti);
say('velikost u názvu ukazuje 120 %', (await page.locator('.sp-velikost-radek', { hasText: 'Název' }).locator('output').innerText()) === '120 %');
await snap('9b-stitky-rozlozeni');
await overflow('rozložení');
await page.evaluate(() => { window.__calls = []; });
await click('.sp-obsah-ulozit .btn', { hasText: 'Uložit' });
{
  const u = await calls('stitky2:uloz');
  const r = u[0]?.[1]?.obsah?.rozlozeni;
  say('rozložení se uloží se štítkem', r && r.qr === 'vpravoDole' && r.velikosti?.nazev === 1.2, JSON.stringify(r));
}
await click('.sp-rozlozeni-pata .sp-odkaz', { hasText: 'automatiku' });
say('zpět na automatiku', /automaticky/.test(await page.locator('.sp-rozlozeni-shrnuti').innerText()));
await click('.sp-rozlozeni-hlava');

/* ---------- volné štítky ---------- */
await click('.sp-zalozky button', { hasText: 'Volné štítky' });
await page.waitForTimeout(600);
say('volné štítky: dva uložené', await page.locator('.sp-polozka').count() === 2);
await click('.sp-polozka', { hasText: 'Veselé Vánoce' });
await snap('96-stitky-volne');
await overflow('volné');

/* ---------- uložené ---------- */
await click('.sp-zalozky button', { hasText: 'Uložené' });
await page.waitForTimeout(600);
say('uložené po produktech', await page.locator('.sp-ulozene-produkt').count() >= 1);
await snap('97-stitky-ulozene');
await overflow('uložené');

/* ---------- nastavení ---------- */
await click('.sp-zalozky button', { hasText: 'Nastavení' });
await page.waitForTimeout(600);
say('nastavení: materiály a země', await page.locator('.sp-nast-polozka').count() >= 8);
say('všech jedenáct rozměrů s ukázkou', await page.locator('.sp-format-karta').count() >= 11);
await snap('98-stitky-nastaveni');
await overflow('nastavení');
await click('.sp-nastaveni .btn', { hasText: 'Vlastní rozměr' });
await page.waitForTimeout(400);
await snap('99-stitky-vlastni-rozmer');

/* ---------- tmavý režim ---------- */
await page.evaluate(() => { document.documentElement.dataset.theme = 'dark'; });
await click('.sp-zalozky button', { hasText: 'Štítky produktů' });
await page.waitForTimeout(500);
await snap('99b-stitky-tmave');

console.log(problems.length ? `\nPROBLÉMY:\n${problems.join('\n')}` : '\nvše v pořádku');
await browser.close();
server.close();
process.exit(problems.length ? 1 : 0);
