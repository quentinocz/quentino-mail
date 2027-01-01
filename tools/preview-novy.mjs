// Náhled nového produktu v překladech (stejné prostředí jako preview-desktop.mjs).
//
//   npm run build:renderer && node tools/preview-novy.mjs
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
  if (!text.includes('stub.js')) {
    text = text.replace('<div id="root"></div>', '<script src="./stub.js"></script>\n    <div id="root"></div>');
  }
  fs.writeFileSync(html, text);
}

const server = http.createServer((req, res) => {
  const rel = (req.url || '/').split('?')[0].replace(/^\//, '') || 'index.html';
  /*
   * Náhled kabiny je v aplikaci stránka z vlastního protokolu, kterou
   * připravuje hlavní proces — tady žádný není. Místo 404 se vydá
   * zástupná stránka, aby se dalo měřit, jestli rámeček vyplní okno.
   */
  if (rel === 'kabina.html') {
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    return res.end('<!doctype html><html lang="cs"><head><meta charset="utf-8"><title>Kabina</title>'
      + '<style>body{margin:0;display:grid;place-items:center;height:100vh;'
      + "font:14px system-ui;color:#6b6579;background:#faf9fc}</style></head>"
      + '<body>Náhled kabiny — v aplikaci sem patří stránka e-shopu</body></html>');
  }
  fs.readFile(path.join(ROOT, rel), (err, data) => {
    if (err) { res.writeHead(404); return res.end('nenalezeno'); }
    res.writeHead(200, { 'Content-Type': TYPES[path.extname(rel)] ?? 'application/octet-stream' });
    res.end(data);
  });
});
await new Promise(r => server.listen(4323, r));

const preinstalled = ['/opt/pw-browsers/chromium-1194/chrome-linux/chrome', '/opt/pw-browsers/chromium/chrome-linux/chrome']
  .find(p => fs.existsSync(p));
const browser = await pw.chromium.launch(preinstalled ? { executablePath: preinstalled } : {});
const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
const problems = [];
/*
 * Hlášky z konzole se sbírají zvlášť od **měření**.
 *
 * Jsou mezi nimi věci, které s kvalitou okna nesouvisí: síť v sandboxu
 * nepustí cizí adresu, náhled bannerů běží v `srcdoc` bez skriptů.
 * Kdyby na nich padal celý náhled, nedal by se použít jako hlídač —
 * a naopak: dokud se nikde nepadalo, prošel náhled „zeleně" i s oknem
 * zmáčknutým na proužek. Měření tedy návratový kód určují, hlášky
 * z konzole se jen vypíšou.
 */
const konzole = [];
const JEN_VYPSAT = /favicon|ERR_TUNNEL|ERR_INTERNET_DISCONNECTED|about:srcdoc|sandboxed and the 'allow-scripts'/;
page.on('pageerror', e => {
  const text = 'chyba stránky: ' + e.message;
  (JEN_VYPSAT.test(e.message) ? konzole : problems).push(text);
});
page.on('console', m => {
  if (m.type() !== 'error') return;
  const text = m.text() + ' ' + m.location().url;
  (JEN_VYPSAT.test(text) ? konzole : problems).push('konzole: ' + m.text());
});

// Stub hlásí telefon; tady chceme počítač
await page.addInitScript(() => {
  document.addEventListener('DOMContentLoaded', () => { document.documentElement.dataset.form = 'desktop'; document.documentElement.dataset.platform = 'mac'; });
});
await page.goto('http://localhost:4323/index.html', { waitUntil: 'load' });
await page.waitForTimeout(900);

/*
 * Nástroje z nabídky Funkce mají vlastní okno aplikace. Prohlížeč okna
 * neotevírá, takže se náhled místo klepnutí v nabídce přepne rovnou na
 * adresu toho okna — je to tentýž balík skriptů a v okně se vykreslí
 * přesně to, co by vykreslilo v aplikaci.
 *
 * Sociální sítě jsou v seznamu taky — na počítači se přestěhovaly z
 * pracovního prostoru do vlastního okna.
 */
const NASTROJE = {
  'Produkty a překlady': ['ptrans', 'produkty'], 'Články': ['articles', 'clanky'],
  'AI Přehled': ['digest', 'prehled'], 'Balení objednávek': ['packing', 'baleni'],
  'Katalog a naskladnění': ['catalog', 'katalog'], 'Texty na webu': ['webtexts', 'texty'],
  'Recenze zákazníků': ['reviews', 'recenze'], 'Konvertor médií': ['media', 'media'],
  'Sociální sítě': ['instagram', 'socialni'], 'Zkušební kabina': ['zkusebna', 'kabina'],
  'Fotky produktů': ['fotky', 'fotky']
};
const vOkneNastroje = () => page.url().includes('#');
/*
 * Po adrese se musí stránka načíst znovu.
 *
 * Změna textu za mřížkou je pro prohlížeč pohyb uvnitř téže stránky — nic
 * se nepřekreslí a v okně zůstane viset pošta. Aplikace o okno adresu
 * nikdy nemění (okno se s ní rovnou otevře), takže tohle je čistě věc
 * náhledu; bez `reload` náhled ukazoval poštu a tvrdil, že nástroj chybí.
 */
const doOkna = async hash => {
  await page.goto(`http://localhost:4323/index.html#${hash}`, { waitUntil: 'load' });
  await page.reload({ waitUntil: 'load' });
  await page.waitForTimeout(1000);
};
const doPosty = async () => {
  await page.goto('http://localhost:4323/index.html', { waitUntil: 'load' });
  await page.reload({ waitUntil: 'load' });
  await page.waitForTimeout(800);
};

const click = async (selector, options = {}) => {
  // Nástroj z nabídky = vlastní okno, ne překryv nad poštou
  if (selector === '.ws-menu-item' && NASTROJE[options.hasText]) {
    /*
     * V nabídce se opravdu klepne a teprve pak se náhled přepne na adresu
     * okna. Skok rovnou na adresu obsluhu tlačítka obešel — a právě v ní
     * zůstal starý řádek, který sociální sítě místo okna rozbalil přes
     * poštu; náhled si toho nevšiml, protože se na tlačítko nikdy nesáhlo.
     */
    const [id, hash] = NASTROJE[options.hasText];
    await page.evaluate(() => { window.__calls = []; });
    try { await page.locator(selector, options).first().click({ timeout: 4000 }); }
    catch { problems.push(`nešlo kliknout: ${selector} (${options.hasText})`); }
    await page.waitForTimeout(300);
    const rekl = await page.evaluate(() => (window.__calls || [])
      .filter(c => c[0] === 'tool:open').map(c => c[1]));
    if (!rekl.includes(id)) {
      problems.push(`${options.hasText}: nabídka si neřekla o vlastní okno (${rekl.join(', ') || 'nic'})`);
    }
    await doOkna(hash);
    return;
  }
  /*
   * Přepínač prostorů je jen v hlavním okně. Zavírací křížek nástroje
   * v prohlížeči nic neudělá (`window.close()` na stránce, kterou nikdo
   * neotevřel skriptem, se ignoruje), takže se sem náhled vrací sám.
   */
  if (selector.startsWith('.ig-switch') && vOkneNastroje()) await doPosty();
  try { await page.locator(selector, options).first().click({ timeout: 4000 }); }
  catch { problems.push(`nešlo kliknout: ${selector}${options.hasText ? ` (${options.hasText})` : ''}`); }
  await page.waitForTimeout(500);
};

const snap = async name => { await page.waitForTimeout(300); await page.screenshot({ path: path.join(SHOTS, `mac-${name}.png`) }); };
const say = (label, cond, note = '') => {
  if (!cond) problems.push(`${label}${note ? ` (${note})` : ''}`);
  console.log(`${label.padEnd(44)} ${cond ? '✓' : '✗'}${note ? ` (${note})` : ''}`);
};

await click('.ig-switch button', { hasText: 'Funkce' });
await click('.ws-menu-item', { hasText: 'Produkty a překlady' });
await page.waitForTimeout(500);
await click('.pt-tabs button', { hasText: 'Nový produkt' });
await page.waitForTimeout(600);

const prekryti = async label => {
  const n = await page.evaluate(() => [...document.querySelectorAll('.np-box, .np-side, .np-stepper, .np-jazyky')]
    .filter(el => el.scrollWidth > el.clientWidth + 1 && getComputedStyle(el).overflowX === 'visible').length);
  say(`${label}: nic nepřetéká`, n === 0, String(n));
};

/* Vlevo skupiny podle toho, kde produkt na cestě na e-shop je */
const skupiny = await page.locator('.np-rail-group').allInnerTexts();
say('vlevo skupiny podle stavu', skupiny.length === 3, skupiny.join(' | '));

/* Šest kroků se stavem; rozpracovaný produkt otevře první krok s chybou */
say('šest kroků', await page.locator('.np-stepper-item').count() === 6);
await click('.np-item', { hasText: 'KR00999' });
say('kroky mají stav', await page.locator('.np-stepper-item.ok').count() >= 2, String(await page.locator('.np-stepper-item.ok').count()));
say('jen cena v korunách', await page.locator('.np-price').count() === 1 && /Kč/.test(await page.locator('.np-price').innerText()), await page.locator('.np-price').allInnerTexts().then(t => t.join('|')));
say('náhled karty vpravo', await page.locator('.np-preview').count() === 1);
await prekryti('založení');
await snap('60-novy-zalozeni');

await click('.np-stepper-item', { hasText: 'Fotky' });
say('krok fotky ukáže knihovnu', await page.locator('.np-fotka').count() >= 1, String(await page.locator('.np-fotka').count()));
await page.evaluate(() => { window.__calls = []; });
await click('.np-box .btn', { hasText: 'Použít fotky z knihovny' });
await page.waitForTimeout(500);
const volani = await page.evaluate(() => (window.__calls || []).map(c => c[0]));
say('fotky z knihovny se nahrají bez převodu', volani.includes('articles:uploadFiles') && volani.includes('fotky:oznacNahrane'), volani.join(','));
await prekryti('fotky');
await snap('61-novy-fotky');

await click('.np-step-nav .btn', { hasText: 'Texty' });
say('další krok tlačítkem', await page.locator('.np-stepper-item.on').innerText().then(t => /Texty/.test(t)));

/* Bez kódu: krok fotek pošle nejdřív vyplnit kód */
await click('.np-item', { hasText: 'Bez názvu' });
say('rozpracovaný otevře Založení', /Založení/.test(await page.locator('.np-stepper-item.on').innerText()));
say('chybějící se kliknutím přesune ke kroku', await page.locator('.np-side .np-gaps button.blocker').count() >= 5);
await click('.np-side .np-gaps button', { hasText: 'Dlouhý popis' });
say('…do kroku Texty', /Texty/.test(await page.locator('.np-stepper-item.on').innerText()));

/* Uložený s překladem, který vznikl ze starší češtiny */
await click('.np-item', { hasText: 'PMKV93' });
await click('.np-stepper-item', { hasText: 'Jazyky' });
say('jazyky vedle sebe', await page.locator('.np-jazyky-h').count() === 4);
say('zastaralá pole svítí', await page.locator('.np-jazyky-bunka.stary').count() === 2, String(await page.locator('.np-jazyky-bunka.stary').count()));
await prekryti('jazyky');
await snap('62-novy-jazyky');

await click('.np-head .btn', { hasText: 'Série variant' });
await page.waitForTimeout(400);
say('série navrhne další kód', await page.locator('.np-serie-row input').first().inputValue() === 'KR01000');
await snap('63-novy-serie');
await page.keyboard.press('Escape');
await click('.np-serie .btn', { hasText: 'Zrušit' });

await click('.np-stepper-item', { hasText: 'Kontrola' });
say('kontrola a import', /Do administrace/.test(await page.locator('.np-step-body').innerText()));
await snap('64-novy-import');

/* Úzké okno: kroky se vejdou, nic nepřetéká */
await page.setViewportSize({ width: 820, height: 900 });
await page.waitForTimeout(400);
await prekryti('úzké okno');
await snap('65-novy-uzky');

console.log(konzole.length ? `\n(konzole: ${konzole.length}×)` : '');
console.log(problems.length ? `\nPROBLÉMY:\n${problems.join('\n')}` : '\nvše v pořádku');
await browser.close();
server.close();
process.exit(problems.length ? 1 : 0);
