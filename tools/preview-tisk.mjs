// Náhled tiskárny štítků v balení (stejné prostředí jako preview-desktop.mjs).
//
//   npm run build:renderer && node tools/preview-tisk.mjs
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
await new Promise(r => server.listen(4325, r));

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
await page.goto('http://localhost:4325/index.html', { waitUntil: 'load' });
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
  await page.goto(`http://localhost:4325/index.html#${hash}`, { waitUntil: 'load' });
  await page.reload({ waitUntil: 'load' });
  await page.waitForTimeout(1000);
};
const doPosty = async () => {
  await page.goto('http://localhost:4325/index.html', { waitUntil: 'load' });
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
await click('.ws-menu-item', { hasText: 'Balení objednávek' });
await page.waitForTimeout(600);
/*
 * Lišta Balení (26. 12.): Faktury, Odeslat a Štítky jako rozdělená tlačítka,
 * tiskárna a dopravci pod ozubeným kolečkem.
 */
const nast = page.locator('.pk-nast');
const zMenu = async text => { await page.locator('.dm-pop .dm-item', { hasText: text }).first().click(); await page.waitForTimeout(400); };
say('v balení je tlačítko nastavení (tiskárna, dopravci)', await nast.count() === 1);
say('svítí, že se tiskne rovnou', await page.locator('.pk-nast.pk-tisk-ok').count() === 1);
const lista = await page.evaluate(() => [...document.querySelectorAll('.pk-ship .sm .sm-label')].map(e => e.textContent.trim()));
say('tři akce se slovesem: Faktury do PDF, Podat zásilky, Vytisknout štítky', lista.length === 3 && /^Faktury do PDF/.test(lista[0]) && /^Podat zásilky/.test(lista[1]) && /^Vytisknout štítky/.test(lista[2]), JSON.stringify(lista));
say('před tlačítky je, na co platí', /^Pro (všechny zobrazené|\d+ vybraných):$/.test(await page.locator('.pk-ship-scope').innerText()), await page.locator('.pk-ship-scope').innerText());
const tipy = await page.evaluate(() => [...document.querySelectorAll('.pk-ship .sm .sm-main')].map(e => e.getAttribute('data-tip') || ''));
say('bubliny popíšou postup (co vznikne a kam)', /spojí do jednoho PDF/.test(tipy[0]) && /Založí zásilky u dopravců/.test(tipy[1]) && /štítky/.test(tipy[1]) && /Vytiskne štítky už podaných/.test(tipy[2]), JSON.stringify(tipy));
say('žádná tlačítka po dopravcích', await page.locator('.pk-ship .filter-chip', { hasText: /^\s*(PPL|Balíkovna|Zásilkovna|Štítky PPL)\s*$/ }).count() === 0);
const odeslatBtn = page.locator('.sm.accent .sm-main');
await page.waitForTimeout(500);
say('Podat počítá jen nepodané (2)', /Podat zásilky\s*2/.test(await odeslatBtn.innerText()), await odeslatBtn.innerText());
await page.locator('.sm.accent .sm-arrow').click();
await page.waitForTimeout(300);
const polozky = await page.locator('.sm-pop .dm-item').allInnerTexts();
say('šipka: dopravci s počty a způsobem', polozky.some(t => /Zásilkovna — 1/.test(t) && /přes API/.test(t)) && polozky.some(t => /PPL — 0/.test(t)) && polozky.some(t => /Balíkovna — 1/.test(t)), JSON.stringify(polozky.slice(0, 3)));
say('PPL bez nepodaných je vypnuté', await page.locator('.sm-pop .dm-item', { hasText: 'PPL — 0' }).isDisabled());
say('upozorní na objednávku bez dopravce', polozky.some(t => /1× bez dopravce — přiřadit/.test(t)));
say('šipka nabídne podat se štítky jinam (zásobník)', polozky.some(t => /Podat, štítky do zásobníku/.test(t)), JSON.stringify(polozky));
await snap('80b-odeslat-nabidka');
await page.keyboard.press('Escape');
await page.waitForTimeout(200);
await page.evaluate(() => { window.__calls = []; });
await odeslatBtn.click();
await page.waitForTimeout(500);
say('poznámky všech dopravců v jednom okně', await page.locator('.pk-notes-row').count() > 0);
await page.locator('.modal-foot .btn.primary').click();
await page.waitForTimeout(400);
if (await page.locator('.arch-volba').count()) { await page.locator('.arch-volba .btn.primary').click(); await page.waitForTimeout(400); }
await page.waitForTimeout(400);
const odeslano = await page.evaluate(() => (window.__calls || []).filter(c => c[0] === 'stitky:tiskni').map(c => [c[1], !!(c[2] && c[2].podat), Array.isArray(c[2] && c[2].poznamky)]));
say('Podat: Zásilkovna i Balíkovna jedním voláním, s poznámkami', JSON.stringify(odeslano) === JSON.stringify([[['022606', '022600'], true, true]]), JSON.stringify(odeslano));
await page.evaluate(() => { window.__calls = []; });
await page.locator('.sm.accent .sm-arrow').click();
await page.waitForTimeout(300);
await zMenu('Balíkovna — 1');
if (await page.locator('.pk-notes-row').count()) { await page.locator('.modal-foot .btn.primary').click(); await page.waitForTimeout(400); }
if (await page.locator('.arch-volba').count()) { await page.locator('.arch-volba .btn.primary').click(); await page.waitForTimeout(400); }
await page.waitForTimeout(400);
const jenBal = await page.evaluate(() => (window.__calls || []).filter(c => c[0] === 'stitky:tiskni').map(c => c[1]));
say('ze šipky jen jeden dopravce', JSON.stringify(jenBal) === JSON.stringify([['022600']]), JSON.stringify(jenBal));
await page.locator('.pk-ship .sm').nth(2).locator('.sm-arrow').click();
await page.waitForTimeout(300);
const stitkyMenu = await page.locator('.sm-pop .dm-item').allInnerTexts();
say('šipka u Štítků: dopravci, zásobník, tiskárna', stitkyMenu.some(t => /Zásilkovna — 2/.test(t) && /1 uložený/.test(t)) && stitkyMenu.some(t => /Odložit do zásobníku/.test(t)) && stitkyMenu.some(t => /Tiskárna štítků/.test(t)), JSON.stringify(stitkyMenu));
await snap('80c-stitky-nabidka');
await page.keyboard.press('Escape');
await page.waitForTimeout(200);
const pretekaLista = await page.evaluate(() => [...document.querySelectorAll('.pk-ship, .pk-ship *')].filter(el => el.scrollWidth > el.clientWidth + 1 && getComputedStyle(el).overflowX === 'visible').length);
say('lišta nepřetéká', pretekaLista === 0, String(pretekaLista));

/*
 * Tisk faktur (26. 12.): vlastní tiskárna, jiná než pro štítky. Šipka u
 * Faktur → Nastavení tisku faktur; po zapnutí tlačítko říká „Vytisknout
 * faktury" a tiskne se bez dialogu.
 */
await page.locator('.pk-faktury .sm-arrow').click();
await page.waitForTimeout(300);
const fakMenu = await page.locator('.sm-pop .dm-item').allInnerTexts();
say('šipka u Faktur: zahodit stažené a nastavení tisku', fakMenu.some(t => /Zahodit stažené faktury/.test(t)) && fakMenu.some(t => /Nastavení tisku faktur/.test(t)), JSON.stringify(fakMenu));
await zMenu('Nastavení tisku faktur');
say('okno Tisk faktur', await page.locator('.tf-modal').count() === 1);
await page.evaluate(() => { window.__calls = []; });
await page.locator('.tf-modal .tk-rezim', { hasText: 'Rovnou na tiskárnu' }).click();
await page.waitForTimeout(400);
const ulozFak = await page.evaluate(() => (window.__calls || []).filter(c => c[0] === 'invoices:saveSetup').map(c => c[1]));
say('rovnou na tiskárnu nabídne běžnou výchozí (ne štítkovou)', ulozFak.length === 1 && ulozFak[0].vystup === 'tiskarna' && ulozFak[0].tiskarna === 'HP_LaserJet', JSON.stringify(ulozFak));
const volbyFak = await page.locator('.tf-modal select[aria-label="Tiskárna faktur"] option').allInnerTexts();
say('štítková tiskárna je v seznamu až na konci a označená', /štítková, na faktury se nehodí/.test(volbyFak[volbyFak.length - 1]) && /HP LaserJet/.test(volbyFak[0]), JSON.stringify(volbyFak));
await page.locator('.tf-modal .check-row', { hasText: 'oboustranně' }).locator('input').check();
await page.waitForTimeout(200);
await snap('80d-tisk-faktur');
const pretekaTf = await page.evaluate(() => [...document.querySelectorAll('.tf-modal, .tf-modal *')].filter(el => el.scrollWidth > el.clientWidth + 1 && getComputedStyle(el).overflowX === 'visible').length);
say('okno Tisk faktur nepřetéká', pretekaTf === 0, String(pretekaTf));
await page.locator('.tf-modal .icon-btn[aria-label="Zavřít"]').click();
await page.waitForTimeout(500);
const fakBtn = page.locator('.pk-faktury .sm-main');
await page.locator('.pk-faktury .sm-main').hover();
await page.waitForTimeout(700);
await snap('80e-faktury-tlacitko');
say('tlačítko teď říká Vytisknout faktury', /^Vytisknout faktury/.test(await page.locator('.pk-faktury .sm-label').innerText()), await page.locator('.pk-faktury .sm-label').innerText());
say('bublina řekne, na kterou tiskárnu', /rovnou na tiskárnu HP_LaserJet, oboustranně/.test(await fakBtn.getAttribute('data-tip')), await fakBtn.getAttribute('data-tip'));
await page.evaluate(() => { window.__calls = []; });
await fakBtn.click();
await page.waitForTimeout(500);
const stazeni = await page.evaluate(() => (window.__calls || []).filter(c => c[0] === 'invoices:download').map(c => c[2] ?? null));
say('tisk faktur podle nastavení (bez vynucení PDF)', JSON.stringify(stazeni) === '[null]', JSON.stringify(stazeni));
await page.locator('.pk-faktury .sm-arrow').click();
await page.waitForTimeout(300);
await zMenu('Jen uložit jako PDF');
const jenPdf = await page.evaluate(() => (window.__calls || []).filter(c => c[0] === 'invoices:download').map(c => c[2] ?? null));
say('šipka: tentokrát jen PDF', JSON.stringify(jenPdf) === '[null,"pdf"]', JSON.stringify(jenPdf));

/* Dopravci (23. 12.): nepoznané druhy dopravy se ukážou na chipu a v okně se přiřadí */
say('nastavení upozorní na 2 nepoznané dopravy', (await nast.innerText()).includes('2'), await nast.innerText());
await nast.click();
await page.waitForTimeout(200);
await zMenu('Dopravci');
say('okno Dopravci se všemi druhy dopravy', await page.locator('.dp-radek').count() === 7);
say('nepoznané nahoře', /Doručení na adresu – Slovensko|Osobní odběr/.test(await page.locator('.dp-radek').first().innerText()));
say('Balíkovo pozná jako PPL (podle názvu)', /Samo: PPL/.test(await page.locator('.dp-radek', { hasText: 'Balíkovo' }).locator('select').first().locator('option').first().innerText()));
await page.evaluate(() => { window.__calls = []; });
const sk = page.locator('.dp-radek', { hasText: 'Slovensko' });
await sk.locator('select').first().selectOption('zasilkovna');
await page.waitForTimeout(300);
say('Slovensko → Zásilkovna: ukáže způsob a dopravce', await sk.locator('.dp-zas').count() === 1);
say('bez výdejen chce dopravce na adresu', await sk.locator('.dp-pozor').count() === 1);
const sel = sk.locator('select[aria-label="Dopravce Zásilkovny"]');
say('nabídka dopravců (na adresu, SK první)', await sel.count() === 1 && /SK · SK Packeta Home HD/.test(await sel.locator('option').nth(1).innerText()));
await sel.selectOption('131');
await page.waitForTimeout(300);
const ulozDopr = await page.evaluate(() => (window.__calls || []).filter(c => c[0] === 'dopravci:uloz').map(c => [c[1], c[2] && c[2].dopravce, c[2] && c[2].carrierId]));
say('uloží Zásilkovnu s dopravcem 131', JSON.stringify(ulozDopr[ulozDopr.length - 1]) === JSON.stringify(['Doručení na adresu – Slovensko', 'zasilkovna', '131']), JSON.stringify(ulozDopr));
await page.locator('.dp-radek', { hasText: 'Osobní odběr' }).locator('select').first().selectOption('jiny');
await page.waitForTimeout(300);
await page.locator('.dp-lista input[type=checkbox]').check();
await page.waitForTimeout(200);
say('„jen nepoznané" — po přiřazení nic nezbývá', await page.locator('.dp-radek').count() === 0);
await page.locator('.dp-lista input[type=checkbox]').uncheck();
await snap('84-dopravci');
const pretekaDp = await page.evaluate(() => [...document.querySelectorAll(".dp-modal, .dp-modal *")].filter(el => el.scrollWidth > el.clientWidth + 1 && getComputedStyle(el).overflowX === 'visible').length);
say("okno Dopravci nepřetéká", pretekaDp === 0, String(pretekaDp));
await page.locator('.dp-modal .icon-btn[aria-label="Zavřít"]').click();
await page.waitForTimeout(300);

/* Štítek u objednávky (23. 12.): v řádku je vidět, že je uložený, v detailu tlačítko */
/* Štítek v řádku je teď ikonka (26. 12.) — 4. řádek: zelená = vytištěný, modrá = stažený, fialová = zásobník */
const stitekIkony = await page.evaluate(() => [...document.querySelectorAll('.pk-row .pk-stavy')].map(e => e.children[2]?.className || ''));
say('v seznamu ikonka štítku u každé objednávky', stitekIkony.length >= 9 && stitekIkony.every(c => /pk-stav/.test(c)), JSON.stringify(stitekIkony));
say('vytištěný štítek je zelený', stitekIkony.filter(c => / hotovo/.test(c)).length === 2, JSON.stringify(stitekIkony));
/* Ikonky stavu (26. 12.): faktura · podáno · štítek · číslo v e-shopu, legenda nad seznamem */
say('legenda: co je která ikonka a co barva', await page.locator('.pk-legenda').count() === 1
  && /Faktura.*Podáno dopravci.*Štítek.*Sledování v e-shopu/s.test(await page.locator('.pk-legenda').innerText())
  && /ještě ne.*staženo.*v zásobníku.*hotovo.*chybí/s.test(await page.locator('.pk-legenda').innerText()), await page.locator('.pk-legenda').innerText());
say('u každé objednávky čtyři ikonky', await page.evaluate(() => [...document.querySelectorAll('.pk-row .pk-stavy')].every(e => e.querySelectorAll(':scope > .pk-stav').length === 4)));
const tipRadku = async (kod, i) => page.locator('.pk-row', { hasText: kod }).first().locator('.pk-stavy .pk-stav').nth(i).getAttribute('data-tip');
say('vytištěná faktura řekne kdy a kde', /Faktura 999110: vytištěná .*na HP_LaserJet/.test(await tipRadku('022604', 0)), await tipRadku('022604', 0));
say('podáno: u koho, kdy, jak', /Podáno u PPL .* — v administraci dopravce/.test(await tipRadku('022604', 1)), await tipRadku('022604', 1));
say('číslo, které chybí v e-shopu, je oranžové s radou', /ještě není v e-shopu — Sledování → Do Upgates/.test(await tipRadku('022605', 3))
  && /pozor/.test(await page.locator('.pk-row', { hasText: '022605' }).first().locator('.pk-stavy .pk-stav').nth(3).getAttribute('class')), await tipRadku('022605', 3));
say('osobní odběr: podání se netýká', /nepodává/.test(await tipRadku('022589', 1)) && /netyka/.test(await page.locator('.pk-row', { hasText: '022589' }).first().locator('.pk-stavy .pk-stav').nth(1).getAttribute('class')));
say('nepoznaný dopravce: oranžová s radou', /nepozná dopravce/.test(await tipRadku('022603', 1)));
const pretekaRadky = await page.evaluate(() => [...document.querySelectorAll('.pk-row, .pk-row *, .pk-legenda, .pk-legenda *')].filter(el => el.scrollWidth > el.clientWidth + 1 && getComputedStyle(el).overflowX === 'visible' && !el.classList.contains('pk-row-carrier') && !el.classList.contains('pk-row-pay')
  /* fajfka hotového kroku schválně vyčnívá z rohu ikonky */
  && !el.classList.contains('pk-stav')).map(el => `${el.className}:${el.scrollWidth}/${el.clientWidth}`));
say('řádky s ikonkami nepřetékají', pretekaRadky.length === 0, JSON.stringify(pretekaRadky.slice(0, 6)));
/* Karta objednávky (26. 12.): stav na první pohled, poslední hláška dopravce, sledování po kliknutí */
const pill = async kod => (await page.locator('.pk-row', { hasText: kod }).first().locator('.pk-pill').innerText()).trim();
const pilly = { '022590': await pill('022590'), '022596': await pill('022596'), '022598': await pill('022598'),
  '022589': await pill('022589'), '022603': await pill('022603'), '022600': await pill('022600'), '022599': await pill('022599') };
say('stav na první pohled (doručeno s datem, na cestě, k vyzvednutí, storno, platba, k zabalení, podáno)',
  pilly['022590'] === 'Doručeno 24. 12.' && pilly['022596'] === 'Na cestě' && pilly['022598'] === 'K vyzvednutí'
  && pilly['022589'] === 'Storno' && pilly['022603'] === 'Čeká na platbu' && pilly['022600'] === 'K zabalení' && pilly['022599'] === 'Podáno', JSON.stringify(pilly));
say('k vyzvednutí má oranžový proužek, doručená šedý', await page.locator('.pk-row.t-ready', { hasText: '022598' }).count() === 1
  && await page.locator('.pk-row.t-delivered', { hasText: '022590' }).count() === 1);
const sledBtn = page.locator('.pk-row', { hasText: '022596' }).first().locator('.pk-row-sled');
say('u odeslané poslední hláška dopravce místo položek', /Zásilka je na cestě k výdejnímu místu/.test(await sledBtn.innerText()));
say('u práce (k zabalení) položky', /2 pol\. · 3 ks/.test(await page.locator('.pk-row', { hasText: '022600' }).first().locator('.pk-row-kusy').innerText()));
await sledBtn.click();
await page.waitForTimeout(250);
const info = page.locator('.pk-row', { hasText: '022596' }).first().locator('.sl-info');
say('klik rozbalí sledování (fáze, číslo, hláška, Zjistit teď, u dopravce)', await info.count() === 1
  && /Na cestě/.test(await info.innerText()) && /Z 555 6666 777/.test(await info.innerText())
  && /Zjistit teď/.test(await info.innerText()) && /U dopravce/.test(await info.innerText()), await info.innerText());
await page.evaluate(() => { window.__calls = []; });
await info.locator('.btn', { hasText: 'Zjistit teď' }).click();
await page.waitForTimeout(300);
const zjisteno = await page.evaluate(() => (window.__calls || []).filter(c => c[0] === 'sledovani:zkontroluj').map(c => c[1]));
say('Zjistit teď zeptá dopravce jen na tuhle zásilku', JSON.stringify(zjisteno) === JSON.stringify([[{ code: '022596', cislo: 'Z 555 6666 777' }]]), JSON.stringify(zjisteno));
await page.locator('.pk-list').evaluate(e => { e.scrollTop = 0; });
await snap('80g-karta-sledovani');
await sledBtn.click();
await page.waitForTimeout(200);

/* Filtr fází (26. 12.): klik = ukázat jen tu fázi, další klik přidá, opakovaný vyjme */
const radky = async () => page.locator('.pk-row').count();
const vse = await radky();
await page.locator('.pk-phase.todo').click();
await page.waitForTimeout(200);
const jenTodo = await page.evaluate(() => [...document.querySelectorAll('.pk-row')].every(r => r.classList.contains('todo')));
say('klik na „K zabalení" ukáže jen k zabalení', jenTodo && await radky() < vse, String(await radky()));
await page.locator('.pk-phase.sent').click();
await page.waitForTimeout(200);
const dve = await page.evaluate(() => [...new Set([...document.querySelectorAll('.pk-row')].map(r => ['todo', 'sent'].find(f => r.classList.contains(f)) || 'jiná'))].sort());
say('další klik přidá „Odesláno"', JSON.stringify(dve) === JSON.stringify(['sent', 'todo']), JSON.stringify(dve));
await page.locator('.pk-phase.todo').click();
await page.waitForTimeout(200);
say('klik na vybranou ji z filtru vyjme', await page.evaluate(() => [...document.querySelectorAll('.pk-row')].every(r => r.classList.contains('sent'))));
await snap('80h-filtr-fazi');
await page.locator('.pk-phase-vse').click();
await page.waitForTimeout(200);
say('„vše" filtr zruší', await radky() === vse, `${await radky()}/${vse}`);

await page.locator('.pk-list').evaluate(e => { e.scrollTop = 0; });
await snap('80f-ikonky-stavu');
await page.locator('.pk-legenda-skryt').click();
await page.waitForTimeout(200);
say('legenda jde skrýt', await page.locator('.pk-legenda').count() === 0);
await page.locator('.pk-nast').click();
await page.waitForTimeout(200);
await zMenu('Ukázat legendu ikonek');
say('a z ozubeného kolečka zase ukázat', await page.locator('.pk-legenda').count() === 1);
await page.locator('.pk-row', { hasText: '022604' }).first().click();
await page.waitForTimeout(300);
const btn = page.locator('.pk-stitek');
say('v detailu tlačítko na štítek', await btn.count() === 1);
say('u vytištěného „Štítek znovu"', /Štítek znovu/.test(await btn.innerText()));
await page.evaluate(() => { window.__calls = []; });
await btn.click();
await page.waitForTimeout(400);
/* PPL jde na arch A4 a ten je podle paměti načatý (volné od 3) — zeptá se, odkud */
say('načatý arch: zeptá se, odkud tisknout', await page.locator('.arch-volba').count() === 1);
say('políčka 1–2 použitá, štítek na 3', await page.locator('.arch-volba .arch-pole.pouzite').count() === 2
  && await page.locator('.arch-volba .arch-pole.novy').count() === 1);
await snap('82-stitek-arch');
await page.locator('.arch-volba .arch-pole').nth(0).click();
say('klik na políčko 1 = celý arch volný', await page.locator('.arch-volba .arch-pole.pouzite').count() === 0);
await page.locator('.arch-volba .btn.primary').click();
await page.waitForTimeout(400);
const tiskly = await page.evaluate(() => (window.__calls || []).filter(c => c[0] === 'stitky:tiskni'));
say('tiskne se štítek objednávky od políčka 1', JSON.stringify(tiskly) === JSON.stringify([['stitky:tiskni', ['022604'], { start: 1 }]]), JSON.stringify(tiskly));
say('okno s archem zmizí', await page.locator('.arch-volba').count() === 0);


/* Zásobník (23. 12.): štítky postupně načítat, vytisknout najednou; i u už podaných */
const zchip = page.locator('.pk-ship .sm').nth(2).locator('.pk-zasobnik-n');
say('Štítky ukazují 1 štítek v zásobníku', await zchip.count() === 1 && /1/.test(await zchip.innerText()));
say('v řádku štítek „v zásobníku" (fialový)', await page.locator('.pk-row .pk-stavy .pk-stav.zasobnik').count() >= 1);
await page.evaluate(() => { window.__calls = []; });
await page.locator('.pk-do-zasobniku').click();
await page.waitForTimeout(400);
const doZ = await page.evaluate(() => (window.__calls || []).filter(c => c[0] === 'stitky:doZasobniku').map(c => c[1]));
say('u objednávky: štítek do zásobníku', JSON.stringify(doZ) === JSON.stringify([['022604']]), JSON.stringify(doZ));
say('chip ukazuje 2', /2/.test(await zchip.innerText()));
/* Balíkovna 022600 bez štítku: aplikace se zeptá, jestli je podaná */
await page.locator('.pk-row', { hasText: '022600' }).first().click();
await page.waitForTimeout(300);
await page.evaluate(() => { window.__calls = []; });
await page.locator('.pk-stitek').click();
await page.waitForTimeout(400);
/* PPL a Balíkovna jdou v náhledu na načatý arch — nejdřív se zeptá, odkud */
if (await page.locator('.arch-volba').count()) { await page.locator('.arch-volba .btn.primary').click(); await page.waitForTimeout(400); }
say('nepodaná: dotaz „podat, nebo už podaná"', await page.locator('.pd-dotaz').count() === 1);
await snap('85-podat-dotaz');
await page.locator('.pd-dotaz .btn', { hasText: 'Už jsou podané' }).click();
await page.waitForTimeout(500);
const podano = await page.evaluate(() => (window.__calls || []).filter(c => c[0] === 'stitky:tiskni').map(c => [c[1], !!(c[2] && c[2].podano)]));
say('„už podané" = stáhnout štítek z administrace', JSON.stringify(podano[podano.length - 1]) === JSON.stringify([['022600'], true]), JSON.stringify(podano));
await page.locator('.pk-ship .sm').nth(2).locator('.sm-arrow').click();
await page.waitForTimeout(200);
await zMenu('Co je v zásobníku');
say('okno Zásobník se 2 štítky', await page.locator('.zs-polozka').count() === 2);
await snap('86-zasobnik');
await page.evaluate(() => { window.__calls = []; });
await page.locator('.zs-modal .btn.primary', { hasText: 'Vytisknout vše' }).click();
await page.waitForTimeout(500);
/* Arch A4 je načatý (od 3) — zeptá se, pak tiskne celý zásobník */
if (await page.locator('.arch-volba').count()) { await page.locator('.arch-volba .btn.primary').click(); await page.waitForTimeout(400); }
const tZ = await page.evaluate(() => (window.__calls || []).filter(c => c[0] === 'stitky:tiskniZasobnik').length);
say('zásobník se vytiskne najednou', tZ === 1);
say('a vyprázdní se', await page.locator('.zs-polozka').count() === 0);
const pretekaZs = await page.evaluate(() => [...document.querySelectorAll('.zs-modal, .zs-modal *')].filter(el => el.scrollWidth > el.clientWidth + 1 && getComputedStyle(el).overflowX === 'visible').length);
say('okno Zásobník nepřetéká', pretekaZs === 0, String(pretekaZs));
await page.locator('.zs-modal .icon-btn[aria-label="Zavřít"]').click();
await page.waitForTimeout(300);

/* Sledování zásilek (25. 12.): čísla, kde zásilka je, čísla do Upgates */
const schip = page.locator('.filter-chip', { hasText: 'Sledování' });
say('chip Sledování s problémem a čísly pro Upgates', await schip.count() === 1 && /1/.test(await schip.innerText()) && /2/.test(await schip.innerText()), await schip.innerText().catch(() => ''));
await schip.click();
await page.waitForTimeout(500);
say('okno Sledování se 4 zásilkami', await page.locator('.sl-radek:not(.sl-hlava)').count() === 4);
say('fáze barevně (k vyzvednutí, na cestě, doručeno, problém)',
  await page.locator('.sl-faze.ready').count() === 1 && await page.locator('.sl-faze.delivered').count() === 1 && await page.locator('.sl-faze.problem').count() === 1);
await snap('87-sledovani');
await page.locator('.sl-filtry .filter-chip', { hasText: 'Chybí v Upgates' }).click();
await page.waitForTimeout(200);
say('filtr „Chybí v Upgates"', await page.locator('.sl-radek:not(.sl-hlava)').count() === 2);
await page.evaluate(() => { window.__calls = []; });
await page.locator('.sl-akce .btn.primary', { hasText: 'Do Upgates' }).click();
await page.waitForTimeout(400);
const doU = await page.evaluate(() => (window.__calls || []).filter(c => c[0] === 'sledovani:doUpgates').length);
say('Do Upgates zavolá import', doU === 1);
await page.locator('.sl-radek:not(.sl-hlava)').first().locator('.sl-edit').click();
await page.waitForTimeout(200);
await page.locator('.sl-uprava input').fill('Z1234567899');
await page.evaluate(() => { window.__calls = []; });
await page.locator('.sl-uprava input').press('Enter');
await page.waitForTimeout(300);
const oprava = await page.evaluate(() => (window.__calls || []).filter(c => c[0] === 'sledovani:nastavCislo').map(c => c.slice(1)));
say('oprava čísla pošle nové i původní', JSON.stringify(oprava[0]) === JSON.stringify(['022605', 'Z1234567899', '', 'Z1234567890']), JSON.stringify(oprava));
await page.locator('.sl-tabs .tab', { hasText: 'Nastavení' }).click();
await page.waitForTimeout(300);
say('nastavení: CSV / API a co se v objednávce mění', await page.locator('.sl-nastaveni .ig-seg').count() === 2);
await snap('88-sledovani-nastaveni');
const pretekaSl = await page.evaluate(() => [...document.querySelectorAll('.sl-modal, .sl-modal *')].filter(el => el.scrollWidth > el.clientWidth + 1 && getComputedStyle(el).overflowX === 'visible').length);
say('okno Sledování nepřetéká', pretekaSl === 0, String(pretekaSl));
await page.locator('.sl-modal .icon-btn[aria-label="Zavřít"]').click();
await page.waitForTimeout(300);

await nast.click();
await page.waitForTimeout(200);
await zMenu('Tiskárna štítků');
say('okno tiskárny se čtyřmi způsoby', await page.locator('.tk-rezim').count() === 4);
say('stažené štítky: hned / do zásobníku', await page.locator('.tk-postazeni .tk-seg button').count() === 2);
say('tři dopravci, každý se svým tiskem', await page.locator('.tk-dopravci .tk-dopravce').count() === 3);
say('tiskárna A4 s posunem a načatými archy', await page.locator('.tk-a4').count() === 1 && await page.locator('.tk-nacaty').count() === 2);
await page.evaluate(() => { window.__calls = []; });
await page.locator('.tk-dopravce', { hasText: 'Zásilkovna' }).locator('.tk-seg button', { hasText: 'Arch A4' }).click();
await page.waitForTimeout(300);
const ulozeno = await page.evaluate(() => (window.__calls || []).filter(c => c[0] === 'tisk:ulozNastaveni').map(c => c[1].dopravci && c[1].dopravci.zasilkovna.kam));
say('Zásilkovna přepnutá na arch A4', ulozeno.includes('a4'), JSON.stringify(ulozeno));
say('u Zásilkovny se volí velikost štítku', await page.locator('.tk-dopravce', { hasText: 'Zásilkovna' }).locator('select[aria-label="Velikost štítku Zásilkovny"]').count() === 1);
await page.locator('.tk-nacaty').first().locator('.arch-pole').nth(1).click();
await page.waitForTimeout(300);
const start = await page.evaluate(() => (window.__calls || []).filter(c => c[0] === 'tisk:nastavStart'));
say('načatý arch se nastaví klikem', JSON.stringify(start) === JSON.stringify([['tisk:nastavStart', '4xA6', 2]]), JSON.stringify(start));
await click('.tk-modal .btn', { hasText: 'Zkušební arch' });
say('zkušební arch', await page.evaluate(() => (window.__calls || []).some(c => c[0] === 'tisk:zkusebniArch')));
await snap('83-tiskarna-dopravci');
say('vybraná štítková tiskárna', (await page.locator('.tk-modal select').first().inputValue()) === 'VEVOR_Y428BT');
say('po zabalení rovnou štítek', await page.locator('.tk-auto input').isChecked());
say('podání PPL a Balíkovny na pozadí', await page.locator('.tk-postup').count() === 2);
say('poslední tisky s chybou', await page.locator('.tk-uloha.chyba').count() === 1);
await snap('80-tiskarna');
await page.evaluate(() => { window.__calls = []; });
await click('.tk-modal .btn', { hasText: 'Zkušební štítek' });
const zk = await page.evaluate(() => (window.__calls || []).filter(c => c[0] === 'tisk:zkusebni').length);
say('zkušební štítek', zk === 1);
await click('.tk-rezim', { hasText: 'Bluetooth' });
await page.waitForTimeout(300);
say('bluetooth: najít tiskárnu', await page.locator('.tk-modal .btn', { hasText: 'Najít tiskárnu' }).count() === 1);
await snap('81-tiskarna-bluetooth');
const preteka = await page.evaluate(() => [...document.querySelectorAll(".tk-modal, .tk-modal *")].filter(el => el.scrollWidth > el.clientWidth + 1 && getComputedStyle(el).overflowX === "visible").map(el => el.tagName + "." + el.className + " " + el.scrollWidth + "/" + el.clientWidth));
const n = preteka.length; console.log(preteka);
say('nic nepřetéká', n === 0, String(n));

console.log(problems.length ? `\nPROBLÉMY:\n${problems.join('\n')}` : '\nvše v pořádku');
await browser.close();
server.close();
process.exit(problems.length ? 1 : 0);
