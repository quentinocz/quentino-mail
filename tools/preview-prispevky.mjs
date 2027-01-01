// Náhled příspěvků na sociální sítě (stejné prostředí jako preview-desktop.mjs).
//
//   npm run build:renderer && node tools/preview-prispevky.mjs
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
await new Promise(r => server.listen(4324, r));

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
await page.goto('http://localhost:4324/index.html', { waitUntil: 'load' });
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
  await page.goto(`http://localhost:4324/index.html#${hash}`, { waitUntil: 'load' });
  await page.reload({ waitUntil: 'load' });
  await page.waitForTimeout(1000);
};
const doPosty = async () => {
  await page.goto('http://localhost:4324/index.html', { waitUntil: 'load' });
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

/* Proužek v hlavním okně: zavření se pamatuje, u zmeškaného jde přeplánovat */
{
  const text = await page.locator('.ig-alert').innerText().catch(() => '');
  say('proužek u zmeškaného nabízí přeplánování', /Přeplánovat/.test(text), text.replace(/\s+/g, ' '));
  await page.evaluate(() => { window.__calls = []; });
  await page.locator('.ig-alert .icon-btn').click();
  await page.waitForTimeout(300);
  const skryto = await page.evaluate(() => (window.__calls || []).filter(c => c[0] === 'ig:skrytAlerty').map(c => c[1]));
  say('zavření se uloží u příspěvků', skryto.length === 1 && skryto[0].length === 2, JSON.stringify(skryto));
}

await click('.ig-switch button', { hasText: 'Funkce' });
await click('.ws-menu-item', { hasText: 'Sociální sítě' });
await page.waitForTimeout(500);
await click('.side-item', { hasText: 'Příspěvky' });
await page.waitForTimeout(600);

const pretek = async label => {
  const n = await page.evaluate(() => [...document.querySelectorAll('.igd-card, .igd-hromadne, .igd-dopln, .igk, .igp-media, .igp-dialog')]
    .filter(el => el.scrollWidth > el.clientWidth + 1).length);
  say(`${label}: nic nepřetéká`, n === 0, String(n));
};

say('propadlé zvlášť', await page.locator('.igd-propadle .igd-card').count() === 1);
say('u zmeškaných tři cesty', await page.locator('.igd-late-akce').count() === 2, String(await page.locator('.igd-late-akce').count()));
say('doplnit texty jedním kliknutím', /nemají texty/.test(await page.locator('.igd-dopln').innerText().catch(() => '')),
  await page.locator('.igd-dopln').innerText().catch(() => '—'));
await pretek('seznam');
await snap('70-prispevky');

await page.evaluate(() => { window.__calls = []; });
await click('.igd-dopln .btn', { hasText: 'Doplnit texty' });
await page.waitForTimeout(400);
const dopl = await page.evaluate(() => (window.__calls || []).filter(c => c[0] === 'ig:doplnTexty').map(c => c[1]));
say('doplní jen ty, kterým text chybí (propadlý ne)', dopl.length === 1 && dopl[0].length === 3 && !dopl[0].includes(704), JSON.stringify(dopl));

/* Výběr a hromadné akce */
await page.locator('.igd-pick input').nth(1).check();
await page.locator('.igd-pick input').nth(2).check();
await page.waitForTimeout(200);
say('lišta s hromadnými akcemi', /2 vybrané/.test(await page.locator('.igd-hromadne').innerText().catch(() => '')));
await pretek('výběr');
await snap('71-prispevky-vyber');
await page.evaluate(() => { window.__calls = []; });
await click('.igd-hromadne .btn', { hasText: 'O týden dál' });
const posun = await page.evaluate(() => (window.__calls || []).filter(c => c[0] === 'ig:hromadne').map(c => [c[2], c[3]]));
say('posunout o týden', JSON.stringify(posun) === JSON.stringify([['posunout', { dny: 7 }]]), JSON.stringify(posun));

await click('.igd-pohled button', { hasText: 'Kalendář' });
await page.waitForTimeout(300);
say('kalendář s příspěvky', await page.locator('.igk-prispevek').count() >= 2, String(await page.locator('.igk-prispevek').count()));
await pretek('kalendář');
await snap('72-prispevky-kalendar');

/* Příspěvek z produktu */
await click('.igd-pohled button', { hasText: 'Seznam' });
await click('.ig-plan-actions .btn', { hasText: 'Z produktu' });
await page.waitForTimeout(300);
say('dialog z produktu se skupinami', await page.locator('.igp-skupina').count() === 5);
await snap('74-z-produktu');
await click('.igp-skupina', { hasText: 'Novinky' });
await page.evaluate(() => { window.__calls = []; });
await click('.igp-dialog .btn', { hasText: 'Navrhnout příspěvek' });
await page.waitForTimeout(800);
const zp = await page.evaluate(() => (window.__calls || []).filter(c => c[0] === 'ig:zProduktu').map(c => c[1]));
say('navrhne příspěvek o novinkách', zp.length === 1 && zp[0].skupina === 'novinky', JSON.stringify(zp));

/* Otevřený příspěvek: fotky k produktu a obrázek přes GPT */
await page.waitForTimeout(600);
say('v příspěvku fotky k produktu', await page.locator('.igp-fotka').count() === 4, String(await page.locator('.igp-fotka').count()));
say('titulní předvybraná', await page.locator('.igp-fotka.on').count() === 1);
say('cena a strop u obrázku', /~0,15 \$/.test(await page.locator('.igp-gpt').innerText()) && /1,40 z 15/.test(await page.locator('.igp-gpt').innerText()),
  (await page.locator('.igp-gpt').innerText()).replace(/\s+/g, ' '));
await click('.igp-gpt .btn', { hasText: 'varianty' });
await page.waitForTimeout(500);
say('tři varianty k výběru', await page.locator('.igp-varianta').count() === 3);
await page.evaluate(() => { window.__calls = []; });
await page.locator('.igp-varianta .btn').first().click();
await page.waitForTimeout(300);
const prid = await page.evaluate(() => (window.__calls || []).filter(c => c[0] === 'ig:updateDraft').map(c => c[2]?.files?.length));
say('varianta se přidá k příspěvku', prid.length === 1, JSON.stringify(prid));
await pretek('příspěvek z produktu');
await page.locator('.igp-media').scrollIntoViewIfNeeded();
await snap('75-prispevek-produkt');

await page.setViewportSize({ width: 820, height: 900 });
await page.waitForTimeout(300);
await pretek('úzké okno');
await snap('73-prispevky-uzke');

console.log(problems.length ? `\nPROBLÉMY:\n${problems.join('\n')}` : '\nvše v pořádku');
await browser.close();
server.close();
process.exit(problems.length ? 1 : 0);
