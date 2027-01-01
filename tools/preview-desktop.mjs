// Náhled obrazovek, které jsou jen na počítači (překlady produktů).
// Stejný princip jako preview-phone.mjs, jen v okně notebooku a bez dotyku.
//
//   npm run build:renderer && node tools/preview-desktop.mjs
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
await new Promise(r => server.listen(4322, r));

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
await page.goto('http://localhost:4322/index.html', { waitUntil: 'load' });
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
  await page.goto(`http://localhost:4322/index.html#${hash}`, { waitUntil: 'load' });
  await page.reload({ waitUntil: 'load' });
  await page.waitForTimeout(1000);
};
const doPosty = async () => {
  await page.goto('http://localhost:4322/index.html', { waitUntil: 'load' });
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

const overflow = async label => {
  const data = await page.evaluate(() => {
    const spill = [];
    for (const el of document.querySelectorAll('body *')) {
      const r = el.getBoundingClientRect();
      if (r.width < 2 || r.height < 2) continue;
      if (r.right > window.innerWidth + 2 || r.left < -2) {
        let fixed = false;
        for (let n = el; n && n !== document.body; n = n.parentElement) {
          if (getComputedStyle(n).position === 'fixed') { fixed = true; break; }
        }
        if (!fixed) spill.push(String(el.className).slice(0, 40));
      }
    }
    return [...new Set(spill)].slice(0, 4);
  });
  console.log(`${label.padEnd(28)} ${data.length ? 'přetéká: ' + data.join(', ') : '—'}`);
};

/*
 * Odeslaná pošta: ve sloupci má být příjemce, ne my — odesílatel jsme tam
 * pořád my a vlastní jméno u každého řádku nic neříká. U čerstvé pošty má být
 * čas, u starší datum; obojí se pozná jedině pohledem na seznam.
 */
await click('.side-item', { hasText: 'Odeslaná pošta' });
await page.waitForTimeout(500);
await overflow('pošta — odeslané'); await snap('01c-odeslane');
await click('.side-item', { hasText: 'Vše' });
await page.waitForTimeout(400);

/*
 * Připomínka k naplánovaným příspěvkům. Sociální sítě mají vlastní okno
 * a člověk je nemá pořád otevřené — bez proužku v hlavním okně se na
 * chybějící fotky přišlo až ve chvíli, kdy měl příspěvek vyjít. Nejdřív
 * se hlásí to, co už termín minulo.
 */
{
  const prouzek = await page.evaluate(() => {
    const node = document.querySelector('.ig-alert');
    if (!node) return null;
    return {
      text: (node.textContent ?? '').replace(/\s+/g, ' ').trim(),
      pozde: node.className.includes('late'),
      zavrit: !!node.querySelector('.icon-btn')
    };
  });
  const ok = !!prouzek && prouzek.pozde && /nevyšel/.test(prouzek.text) && prouzek.zavrit;
  if (!ok) problems.push(`připomínka k příspěvkům se neukázala (${JSON.stringify(prouzek)})`);
  console.log(`${'připomínka k příspěvkům'.padEnd(28)} ${ok ? '✓' : '✗'}`);
  await snap('01d-prouzek-prispevky');
}

/*
 * Zákazník čeká na odpověď.
 *
 * Odznak s nepřečtenými na tohle nestačí: zprávu lze přečíst a nechat
 * ji ležet — odznak zhasne a od té chvíle nic nepřipomíná, že na druhé
 * straně někdo čeká. Bublina počítá otevřené rozhovory, kde poslední
 * slovo má zákazník, a po půl hodině zčervená.
 */
{
  const bublina = await page.evaluate(() => {
    const node = document.querySelector('.chw');
    if (!node) return null;
    const tlacitko = [...document.querySelectorAll('.ig-switch > button')]
      .find(b => /Chat/.test(b.textContent ?? '') || /Chat/.test(b.getAttribute('aria-label') ?? ''));
    const r = node.getBoundingClientRect();
    const t = tlacitko?.getBoundingClientRect();
    /*
     * Šířka se měří proti přepínači. Proužek byl totiž vykreslený
     * **uvnitř** jeho mřížky tří stejných dílů, takže dostal třetinu
     * panelu: text se zalomil po jednom slově a křížek se o něj otřel.
     * Na snímku to bylo vidět, jen to nikdo neměřil.
     */
    const prepinac = document.querySelector('.ig-switch').getBoundingClientRect();
    const krizek = node.querySelector('.chw-x').getBoundingClientRect();
    const text = node.querySelector('.chw-text b').getBoundingClientRect();
    return {
      sirka: Math.round(r.width),
      sirkaPrepinace: Math.round(prepinac.width),
      /* Křížek nesmí ležet na textu — jinak se zavírá omylem a nejde číst */
      prekryv: krizek.left < text.right && krizek.top < text.bottom,
      radku: Math.round(text.height / 17),
      text: (node.textContent ?? '').replace(/\s+/g, ' ').trim(),
      dlouho: node.className.includes('dlouho'),
      odpovedet: !!node.querySelector('.chw-open'),
      zavrit: !!node.querySelector('.chw-x'),
      // Patří k tlačítku chatu, ne někam do obsahu
      podTlacitkem: !!t && r.top >= t.top - 4,
      odznak: (document.querySelector('.ws-badge')?.textContent ?? '').trim()
    };
  });
  const ok = !!bublina && /čekají na odpověď/.test(bublina.text) && bublina.dlouho
    && bublina.odpovedet && bublina.zavrit && bublina.podTlacitkem;
  if (!ok) problems.push(`bublina o čekajícím zákazníkovi nesedí (${JSON.stringify(bublina)})`);
  console.log(`${'zákazník čeká na odpověď'.padEnd(28)} ${ok ? '✓' : '✗'} ${bublina?.text?.slice(0, 48) ?? ''}`);
  const siroka = !!bublina && Math.abs(bublina.sirka - bublina.sirkaPrepinace) <= 2 && !bublina.prekryv;
  if (!siroka) {
    problems.push('proužek o čekajícím zákazníkovi nemá šířku panelu, nebo křížek leží na textu '
      + `(${bublina?.sirka} z ${bublina?.sirkaPrepinace} px, překryv ${bublina?.prekryv})`);
  }
  console.log(`${'  a je přes celou šířku panelu'.padEnd(28)} ${siroka ? '✓' : '✗'} `
    + `${bublina?.sirka} z ${bublina?.sirkaPrepinace} px, nadpis na ${bublina?.radku} řádky`);
  await snap('01e-chat-ceka');

  /* Zavřít se dá, ale vrátí se — není to oznámení, které se jednou odbude */
  await page.evaluate(() => document.querySelector('.chw-x')?.click());
  await page.waitForTimeout(250);
  const poZavreni = await page.evaluate(() => !!document.querySelector('.chw'));
  console.log(`${'  a dá se zavřít'.padEnd(28)} ${poZavreni ? '✗' : '✓'}`);
  if (poZavreni) problems.push('bublina o čekajícím zákazníkovi nejde zavřít');
}

/*
 * Nabídka Funkce v nízkém okně (Patrik, 27. 12.): vyjela pod spodek okna
 * a poslední položky se nedaly zobrazit. Musí končit nad spodkem okna a
 * zbytek se posune uvnitř — až k poslední položce.
 */
await page.setViewportSize({ width: 1100, height: 560 });
await page.waitForTimeout(300);
await click('.ig-switch button', { hasText: 'Funkce' });
{
  const m = await page.evaluate(async () => {
    const menu = document.querySelector('.ws-menu');
    if (!menu) return null;
    const r = menu.getBoundingClientRect();
    const posun = menu.scrollHeight > menu.clientHeight + 1;
    menu.scrollTop = menu.scrollHeight;
    await new Promise(res => setTimeout(res, 100));
    const posledni = [...menu.querySelectorAll('.ws-menu-item')].pop().getBoundingClientRect();
    const vyska = [...menu.querySelectorAll('.ws-menu-item')].map(b => b.getBoundingClientRect().height);
    return { dole: Math.round(r.bottom), okno: innerHeight, posun, posledniDole: Math.round(posledni.bottom), menuDole: Math.round(r.bottom),
      nejnizsi: Math.round(Math.min(...vyska)) };
  });
  const ok = m && m.dole <= m.okno && m.posun && m.posledniDole <= m.menuDole + 1 && m.nejnizsi >= 30;
  console.log(`${'Funkce v nízkém okně'.padEnd(28)} ${ok ? '✓' : '✗'} ${JSON.stringify(m)}`);
  if (!ok) problems.push(`nabídka Funkce v nízkém okně: ${JSON.stringify(m)}`);
  await snap('00-funkce-nizke-okno');
}
// Zavřít (klik na Funkce nabídku přepíná), ať další krok začíná od zavřené
if (await page.locator('.ws-menu').count()) await click('.ig-switch button', { hasText: 'Funkce' });
await page.setViewportSize({ width: 1440, height: 900 });
await page.waitForTimeout(300);

// Překlady se otevírají z nabídky Funkce — v panelu už samostatnou položku nemají
await click('.ig-switch button', { hasText: 'Funkce' });
await click('.ws-menu-item', { hasText: 'Produkty a překlady' });
await overflow('překlady — seznam'); await snap('01-preklady-seznam');

await click('.pt-row');
await overflow('překlady — detail'); await snap('02-preklady-detail');

// Karta otevřeného produktu se musí obnovit sama, jakmile překlad postoupí
{
  await click('.pt-row');
  const before = await page.locator('.pt-cell').first().innerText().catch(() => '');
  await page.evaluate(() => {
    // Jako by právě doběhl překlad názvu do slovenštiny
    const page0 = window.__answers && window.__answers['ptrans:fields'];
    if (page0) page0.forEach(f => { if (f.field === 'title' && f.lang === 'sk') f.translated = 'ČERSTVĚ PŘELOŽENO'; });
    window.__emit('ptrans:progress', { running: true, done: 1, total: 2, failed: 0, etaSeconds: 5, secondsPerUnit: 3, label: 'PSSK120BR2 → Slovenština', errors: [] });
  });
  await page.waitForTimeout(500);
  // Překlady jsou v textových polích — `innerText` je nevidí, hodnota ano
  const after = await page.evaluate(() =>
    [...document.querySelectorAll('textarea, .rt-editor')].map(el => el.value ?? el.textContent).join(' '));
  console.log(`${'karta se obnoví sama'.padEnd(28)} ${after.includes('ČERSTVĚ PŘELOŽENO') ? '✓' : '✗'}`);
  void before;
  await page.evaluate(() => window.__emit('ptrans:progress',
    { running: false, done: 2, total: 2, failed: 0, etaSeconds: 0, secondsPerUnit: 3, label: '', errors: [] }));
  await page.waitForTimeout(200);
}

// Přeložený produkt nesmí ze seznamu zmizet uprostřed práce — zůstane na
// místě označený jako hotový a uklidí se až při dalším hledání
await page.evaluate(() => { window.__translated = 'MZU01'; window.__emit('ptrans:changed', {}); });
await page.waitForTimeout(500);
await overflow('překlady — po překladu'); await snap('01b-preklady-po-prekladu');
{
  const held = await page.locator('.pt-row.kept').count();
  // Změna filtru je „nové hledání" — podržený řádek se má uklidit
  await page.selectOption('.pt-filters select >> nth=1', 'all');
  await page.waitForTimeout(400);
  const after = await page.locator('.pt-row.kept').count();
  await page.selectOption('.pt-filters select >> nth=1', 'todo');
  await page.waitForTimeout(400);
  console.log(`${'podržený řádek'.padEnd(28)} po překladu: ${held}, po změně filtru: ${after}`
    + (held === 1 && after === 0 ? ' ✓' : ' ✗'));
}

/*
 * Zvětšení okna se přestalo nabízet — nástroj má vlastní okno aplikace a
 * velikost řeší jeho rám. V náhledu je proto rovnou na celé ploše.
 */
await overflow('překlady — zvětšeno'); await snap('02b-preklady-zvetseno');

await click('.pt-detail-head .btn.ghost');
await overflow('překlady — spuštění'); await snap('03-preklady-spusteni');
await page.keyboard.press('Escape');
await click('.pt-run .modal-head .icon-btn');

await click('.pt-tabs button', { hasText: 'Jednotnost' });
await overflow('překlady — jednotnost'); await snap('06-preklady-jednotnost');

await click('.pt-tabs button', { hasText: 'Nastavení' });
await overflow('překlady — nastavení'); await snap('04-preklady-nastaveni');
await page.evaluate(() => document.querySelector('.pt-settings')?.scrollTo(0, 900));
await snap('05-preklady-nastaveni-dole');

// Karta produktu: Google a SEO — nejdřív zpátky na Produkty a vybrat řádek
await click('.pt-tabs button', { hasText: 'Produkty' });
await click('.pt-row');
await click('.pt-detail-head .ig-seg button', { hasText: 'Google a SEO' });
await overflow('produkt — Google'); await snap('17-produkt-google');
await click('.pt-detail-head .ig-seg button', { hasText: 'Texty' });

await click('.pt-tabs button', { hasText: 'Kvalita' });
await overflow('kvalita — audit'); await snap('18-kvalita-audit');
await click('.pt-filters .ig-seg button', { hasText: 'Barvy' });
await overflow('kvalita — barvy'); await snap('19-kvalita-barvy');
await click('.pt-filters .ig-seg button', { hasText: 'Sety' });
await overflow('kvalita — sety'); await snap('20-kvalita-sety');
await click('.pt-tabs button', { hasText: 'Produkty' });

await click('.pt-tabs button', { hasText: 'Paměť' });
await overflow('překlady — paměť'); await snap('07-preklady-pamet');
await page.keyboard.press('Escape');

// Nabídka AI v postranním panelu
await click('.ig-switch button', { hasText: 'Funkce' });
await overflow('nabídka Funkce'); await snap('08-nabidka-funkci');

/*
 * AI Přehled. Je to jediné okno, kde se čte víc čísel než vět — proto se
 * hlídá zvlášť: dlaždice, graf i seznam k vyřízení se musí vejít vedle sebe
 * a nic z toho nesmí přetéct.
 */
await click('.ws-menu-item', { hasText: 'AI Přehled' });
await overflow('přehled dne'); await snap('09b-prehled-dne');
await click('.dg-switch button', { hasText: 'tržba' });
await overflow('přehled dne — tržba'); await snap('09c-prehled-trzba');
// Střed okna: dlouhodobá čísla, stavy, velikosti a sítě — všechno bez AI
await page.evaluate(() => {
  const body = document.querySelector('.dg-body');
  if (body) body.scrollTop = Math.round(body.scrollHeight * 0.42);
});
await page.waitForTimeout(250);
await overflow('přehled dne — dlouhodobě'); await snap('09c2-prehled-dlouhodobe');

// Spodek okna: postřehy od AI a doptávání nad týmiž čísly
await page.evaluate(() => {
  const body = document.querySelector('.dg-body');
  if (body) body.scrollTop = body.scrollHeight;
});
await page.waitForTimeout(250);
await overflow('přehled dne — postřehy'); await snap('09d-prehled-postrehy');

/*
 * Rozklik zboží. Samotné „18 ks" nic neřekne — kam se to prodává, jestli to
 * roste a za kolik, to je až ta odpověď, podle které se objednává sklad.
 */
await click('.dg-bar-row.dg-clickable');
await overflow('přehled dne — zboží rozkliknuté'); await snap('09d2-prehled-zbozi');
await click('.dg-bar-row.dg-clickable');

/*
 * Rozbor návštěvnosti. Denní snímek říká, kolik jich přišlo; tohle odkud,
 * kudy a co z toho bylo — a je to jediné místo, kde se dá dívat dva roky.
 */
await page.evaluate(() => {
  const card = document.querySelector('.dg-deep');
  if (card) card.scrollIntoView({ block: 'start' });
});
await page.waitForTimeout(300);
await overflow('přehled — návštěvnost'); await snap('09f-prehled-navstevnost');

/*
 * Vysvětlení řádku. Čísla v tabulce jsou k ničemu tomu, kdo neví, co
 * znamenají — po najetí se proto ukáže spočítané vysvětlení a k němu závěr
 * od AI. Bublina je široká a má víc řádků, takže se hlídá, že se vejde.
 */
const kanal = page.locator('.dg-deep .dg-card', { hasText: 'Kanály' }).locator('.dg-bar-row').first();
await kanal.hover();
await page.waitForTimeout(250);
await overflow('přehled — vysvětlení kanálu'); await snap('09f2-prehled-vysvetleni');

/*
 * Starší přehled. Ukládaly se u něj jen souhrny, takže mu chybí včerejšek,
 * graf i signály — a okno na tom padalo na šedou plochu. Náhled proto
 * schválně přepne do archivu a podívá se, že se pořád má co číst.
 */
await page.evaluate(() => {
  const body = document.querySelector('.dg-body');
  if (body) body.scrollTop = 0;
});
await page.selectOption('.dg-pick', { index: 1 });
await page.waitForTimeout(400);
await overflow('přehled dne — starší'); await snap('09e-prehled-starsi');
await page.selectOption('.dg-pick', '');
await page.waitForTimeout(300);
await click('.dg-modal .modal-head .icon-btn:last-child');

await click('.ig-switch button', { hasText: 'Funkce' });
await click('.ws-menu-item', { hasText: 'Články' });
await overflow('články — seznam'); await snap('10-clanky-seznam');

await click('.ar-item');
{
  // Fotky a videa se do článku dají nahrát rovnou z počítače
  const upload = await page.locator('.ar-step button', { hasText: 'Nahrát z počítače' }).count();
  console.log(`${'nahrání příloh z počítače'.padEnd(28)} ${upload >= 2 ? '✓' : '✗'} (${upload})`);
}
await overflow('články — zadání'); await snap('11-clanky-zadani');

/*
 * Zadání po krocích (23. 12.): u obrázku a videa popisek s volbou
 * „Přesně / AI může upravit", u videa YouTube s náhledem a přehrávání
 * dokola, odkazy z kategorií, znalosti.
 */
{
  const stav = await page.evaluate(() => ({
    kroky: document.querySelectorAll('.ar-step').length,
    obrazky: document.querySelectorAll('.ar-media').length,
    popisek: [...document.querySelectorAll('.ar-popisek')].map(i => i.value),
    rezimy: [...document.querySelectorAll('.ar-media .ar-seg')].map(seg => seg.querySelector('button.on')?.textContent ?? ''),
    yt: !!document.querySelector('.ar-yt img[src*="dQw4w9WgXcQ"]'),
    kategorie: [...document.querySelectorAll('.ar-blink-kind.cat')].length,
    znalosti: document.querySelector('.ar-know small')?.textContent ?? ''
  }));
  const ok = stav.kroky === 5 && stav.obrazky === 3 && stav.popisek.includes('Šalvějová kravata sedí i k tmavému saku')
    && stav.rezimy.includes('Přesně') && stav.rezimy.includes('AI může upravit') && stav.rezimy.includes('Hraje samo dokola')
    && stav.yt && stav.kategorie === 1 && /2 zdroje/.test(stav.znalosti);
  console.log(`${'zadání po krocích'.padEnd(28)} ${ok ? '✓' : '✗'} ${ok ? '' : JSON.stringify(stav)}`);
}
/*
 * Vzhledy z kabiny (Patrik, 30. 12.): z produktů článku se navrhnou
 * vzhledy na modelu, dají se upravit (kusy, model, jméno, poznámka pro
 * AI), u každého je obrázek modelu a náhled jako po kliknutí v článku.
 */
{
  const say2 = (label, cond, note = '') => {
    console.log(`${label.padEnd(28)} ${cond ? '✓' : '✗'} ${cond ? '' : note}`);
    if (!cond) problems.push(`${label}${note ? ` (${note})` : ''}`);
  };
  await page.evaluate(() => document.querySelector('.ar-looks')?.scrollIntoView({ block: 'start' }));
  await page.waitForTimeout(500);
  const stavy = await page.evaluate(() => [...document.querySelectorAll('.ar-look-stav')].map(one => one.className.replace('ar-look-stav', '').trim()));
  say2('vzhledy: stav produktů', stavy.filter(s => s === 'ano').length === 4 && stavy.includes('doplnek') && stavy.includes('ne'), JSON.stringify(stavy));
  await page.evaluate(() => { window.__calls = []; });
  await click('.ar-looks .btn', { hasText: 'Navrhnout vzhledy' });
  await page.waitForTimeout(1500);
  const karty = await page.evaluate(() => ({
    pocet: document.querySelectorAll('.ar-look').length,
    obrazky: document.querySelectorAll('.ar-look-obr img').length,
    jmena: [...document.querySelectorAll('.ar-look-jmeno')].map(i => i.value),
    varovani: [...document.querySelectorAll('.ar-look-varovani li')].map(li => li.textContent),
    vlozit: document.querySelector('.ar-looks-vlozit input')?.checked
  }));
  say2('vzhledy: návrh dvou vzhledů', karty.pocet === 2 && karty.jmena[0] === 'Kravata BULDOČCI' && karty.vlozit === true, JSON.stringify(karty));
  say2('  s obrázkem modelu', karty.obrazky === 2, String(karty.obrazky));
  say2('  vyprodaný kus se řekne', karty.varovani.some(v => /není skladem/.test(v) && /manžetové/.test(v)), JSON.stringify(karty.varovani));
  await overflow('články — vzhledy'); await snap('11b-clanky-vzhledy');
  /* Druhý kus na krk do vzhledu s motýlkem: kolize se řekne */
  await page.locator('.ar-look').nth(1).locator('select.ar-look-pridat').selectOption('PKT23');
  await page.waitForTimeout(600);
  const kolize = await page.locator('.ar-look').nth(1).locator('.ar-look-varovani li').allInnerTexts();
  say2('  dva kusy na krk: kolize', kolize.some(v => /víc kusů/.test(v) && /jen první/.test(v)), JSON.stringify(kolize));
  await page.locator('.ar-look').nth(1).locator('.ar-look-kus', { hasText: 'BULDOČCI' }).locator('.icon-btn').click();
  await page.waitForTimeout(300);
  await page.locator('.ar-look-obr').first().click();
  await page.waitForTimeout(600);
  const nahledV = await page.evaluate(() => ({ modal: !!document.querySelector('.ar-look-modal'), ramec: document.querySelector('.ar-look-ramec')?.getAttribute('src')?.slice(0, 15) ?? '' }));
  say2('  náhled vzhledu v kabině', nahledV.modal && nahledV.ramec.startsWith('data:text/html'), JSON.stringify(nahledV));
  await snap('11b2-clanky-vzhled-nahled');
  await page.locator('.ar-look-prepinac button', { hasText: 'Telefon' }).click();
  await page.waitForTimeout(400);
  await snap('11b3-clanky-vzhled-nahled-mobil');
  await page.locator('.ar-look-modal .icon-btn[aria-label="Zavřít"]').click();
  await page.waitForTimeout(300);
  say2('  náhled se zavře', !(await page.locator('.ar-look-modal').count()));
}
for (const [index, jmeno] of [[2, '11c-clanky-odkazy-zadani'], [3, '11d-clanky-obrazky'], [4, '11e-clanky-videa']]) {
  await page.evaluate(i => document.querySelectorAll('.ar-step')[i]?.scrollIntoView({ block: 'start' }), index);
  await page.waitForTimeout(250);
  await overflow(`články — ${jmeno}`); await snap(jmeno);
}
/*
 * Výběr fotky, když systémový výběr selže (26. 12.): okno už neotevírá
 * vlastní výběr (`<input type=file>` otevíral tentýž zasekávající se panel),
 * ukáže srozumitelnou chybu a nic dalšího nespustí. Na Macu výběr běží
 * v samostatném procesu (dialogy.ts), takže tahle cesta je jen pojistka.
 */
{
  await page.evaluate(() => { window.__mediaPickNeverSent = true; window.__calls = []; });
  const chooser = page.waitForEvent('filechooser', { timeout: 2500 }).catch(() => null);
  await page.locator('.ar-step .ar-sec-head .btn', { hasText: 'Nahrát z počítače' }).first().click();
  const fc = await chooser;
  await page.waitForTimeout(400);
  const toast = await page.evaluate(() => [...document.querySelectorAll('.toast')].map(t => t.textContent).join(' | '));
  const ok = !fc && /never sent|reply/i.test(toast);
  console.log(`${'výběr: chyba bez druhého panelu'.padEnd(28)} ${ok ? '✓' : '✗'} ${ok ? '' : JSON.stringify({ chooser: !!fc, toast })}`);
  await page.evaluate(() => { window.__mediaPickNeverSent = false; });
  await page.waitForTimeout(800);
}
/*
 * Přetažení z Finderu do kroku Obrázky — bez systémového výběru, který se
 * na Macu zasekával (Patrik, 23. 12.).
 */
{
  await page.evaluate(() => { window.__calls = []; });
  const dt = await page.evaluateHandle(() => {
    const d = new DataTransfer();
    d.items.add(new File([new Uint8Array([0xff, 0xd8, 0xff, 0xd9])], 'saty.jpg', { type: 'image/jpeg' }));
    return d;
  });
  const krok = page.locator('.ar-step').nth(3);
  await krok.dispatchEvent('dragover', { dataTransfer: dt });
  await page.waitForTimeout(150);
  const zvyrazneno = await page.evaluate(() => !!document.querySelector('.ar-step.drop .ar-drop-hint'));
  await krok.dispatchEvent('drop', { dataTransfer: dt });
  await page.waitForTimeout(600);
  const volani = await page.evaluate(() => (window.__calls || []).filter(c => c[0] === 'media:add').map(c => JSON.stringify(c[1])));
  const ok = zvyrazneno && volani.some(v => v.includes('saty.jpg'));
  console.log(`${'přetažení fotky z Finderu'.padEnd(28)} ${ok ? '✓' : '✗'} ${ok ? '' : JSON.stringify({ zvyrazneno, volani })}`);
  await page.waitForTimeout(800);
}
await click('.ar-step button', { hasText: 'Kategorie' });
await page.waitForTimeout(400);
{
  const strom = await page.evaluate(() => ({
    radky: [...document.querySelectorAll('.ar-catpick .ar-cat')].map(b => b.querySelector('b')?.textContent ?? ''),
    uz: document.querySelectorAll('.ar-catpick .ar-cat.uz').length
  }));
  const ok = strom.radky.includes('Kravaty') && strom.radky.includes('Pro pány') && strom.uz === 1;
  console.log(`${'kategorie ze stromu'.padEnd(28)} ${ok ? '✓' : '✗'} ${ok ? '' : JSON.stringify(strom)}`);
}
await page.locator('.ar-catpick .ar-cat', { hasText: 'Kšandy' }).click();
await overflow('články — kategorie'); await snap('11f-clanky-kategorie');
await click('.ar-catpick .modal-foot .btn.primary');
await page.waitForTimeout(400);
{
  const odkazy = await page.evaluate(() => [...document.querySelectorAll('.ar-blink')].map(l => ({
    nazev: l.querySelector('.ar-blink-head input')?.value, sk: l.querySelectorAll('.ar-blink-urls input')[1]?.value
  })));
  const ok = odkazy.some(o => o.nazev === 'Kšandy' && o.sk === 'https://www.quentino.sk/traky');
  console.log(`${'kategorie s adresami trhů'.padEnd(28)} ${ok ? '✓' : '✗'} ${ok ? '' : JSON.stringify(odkazy)}`);
}

/*
 * Výběr produktů. Zásoba u každého řádku je tu kvůli jediné věci: článek
 * se píše na týdny dopředu a odkaz na vyprodaný kus posílá čtenáře na
 * stránku, kde si nic nekoupí.
 */
await click('.ar-sec-head .btn', { hasText: 'Vybrat z feedu' });
await page.waitForTimeout(500);
{
  const tags = await page.locator('.ar-picker .ar-stock').count();
  console.log(`${'zásoba je u produktů vidět'.padEnd(28)} ${tags ? '✓' : '✗'} (${tags})`);
}
await overflow('články — výběr produktů'); await snap('11b-clanky-produkty');
await click('.ar-picker .modal-foot .btn.ghost', { hasText: 'Zrušit' });
await page.waitForTimeout(300);

await click('.ar-detail-head .ig-seg button', { hasText: 'Text' });
await overflow('články — text'); await snap('12-clanky-text');
await click('.ar-text-bar .ig-seg button', { hasText: 'SEO a AI' });
await page.waitForTimeout(700);
await overflow('články — SEO a AI'); await snap('12b-clanky-seo');

await click('.ar-detail-head .ig-seg button', { hasText: 'Odkazy' });
await overflow('články — odkazy'); await snap('13-clanky-odkazy');
await click('.pt-filters .ig-seg button', { hasText: 'V článku' });
await overflow('články — odkazy v textu'); await snap('21-clanky-odkazy-v-textu');

/*
 * Statistika článku. Napsat článek je práce na půl dne a doteď nebylo kde
 * zjistit, jestli k něčemu byla — čísla i větu k nim je potřeba vidět celé.
 */
await click('.ar-detail-head .ig-seg button', { hasText: 'Statistika' });
await overflow('články — statistika'); await snap('13b-clanky-statistika');

await click('.ar-modal .pt-tabs button', { hasText: 'Znalosti' });
await page.waitForTimeout(400);
{
  const rows = await page.locator('.ar-know-row').count();
  console.log(`${'znalosti pro články'.padEnd(28)} ${rows === 3 ? '✓' : '✗'} (${rows})`);
}
await overflow('články — znalosti'); await snap('14a-clanky-znalosti');

await click('.ar-modal .pt-tabs button', { hasText: 'Odkazy' });
await overflow('články — kontrola'); await snap('14-clanky-kontrola');

await click('.ar-modal .pt-tabs button', { hasText: 'Mapa adres' });
await overflow('články — mapa'); await snap('15-clanky-mapa');

await click('.ar-modal .pt-tabs button', { hasText: 'Nastavení' });
await overflow('články — nastavení'); await snap('16-clanky-nastaveni');

// Feed Instagramu — mřížka dlaždic je sdílená s telefonem, takže se hlídá
// i tady, jestli se řady nerozjíždějí podle poměru stran obrázků
await click('.ar-modal .modal-head .icon-btn:last-child');
await click('.ig-switch button', { hasText: 'Funkce' });
await click('.ws-menu-item', { hasText: 'Sociální sítě' });
await overflow('social — feed'); await snap('24-social-feed');
console.log('  výšky dlaždic:', await page.evaluate(() =>
  [...new Set([...document.querySelectorAll('.ig-tile')]
    .map(el => Math.round(el.getBoundingClientRect().height)))].join(', ')));
/*
 * Chat: dlouhý seznam konverzací. Právě na něm se ukázalo, že se řádky ve
 * flex sloupci smršťují do proužků, a přepínač Otevřené/Vše musí mít obě
 * půlky stejně široké.
 */
await click('.ig-switch button', { hasText: 'Chat' });
await page.waitForTimeout(600);
await overflow('chat — dlouhý seznam'); await snap('24b-chat-seznam');
await click('.ch-seg button', { hasText: 'Vše' });
await page.waitForTimeout(400);
await overflow('chat — vše'); await snap('24c-chat-vse');

await click('.ig-switch button', { hasText: 'Pošta' });

/*
 * Zkušební kabina. Kontroluje se hlavně to, že se **z nabídky opravdu
 * otevře**: okno má vlastní adresu, kterou v hotové aplikaci není kam
 * napsat, takže když v nabídce řádek chybí, nástroj neexistuje.
 */
await click('.ig-switch button', { hasText: 'Funkce' });
await click('.ws-menu-item', { hasText: 'Zkušební kabina' });
await page.waitForTimeout(600);
console.log('  kabina — záložky:', await page.evaluate(() =>
  [...document.querySelectorAll('.zk-head-right .tab')].map(one => one.textContent.trim()).join(' · ')));
/*
 * Rámeček s náhledem musí vyplnit okno. Když tělo okna nemá `flex: 1`,
 * zmenší se na obsah a iframe spadne na svou výchozí výšku 150 bodů —
 * kabina se pak ukáže jako úzký proužek nahoře a pod ním prázdno.
 */
{
  const ramec = await page.evaluate(() => {
    const el = document.querySelector('.zk-ramec');
    const telo = document.querySelector('.zk-kabina');
    if (!el || !telo) return null;
    return {
      vyska: Math.round(el.getBoundingClientRect().height),
      telo: Math.round(telo.getBoundingClientRect().height),
      okno: Math.round(document.querySelector('.zk-modal').getBoundingClientRect().height)
    };
  });
  const sedi = !!ramec && ramec.vyska > ramec.okno * 0.6;
  if (!sedi) problems.push(`náhled kabiny nevyplňuje okno (${JSON.stringify(ramec)})`);
  console.log(`  kabina — náhled vyplňuje okno: ${sedi ? '✓' : '✗'} `
    + `${ramec?.vyska} z ${ramec?.okno} px`);
}
await overflow('zkušební kabina'); await snap('25-zkusebna');
await doPosty();

// Nastavení → AI: feedy objednávek jsou dole, proto se k nim odroluje
await click('.side-item', { hasText: 'Nastavení' });
await click('.modal-head button, .tabs button', { hasText: 'AI' });
await page.evaluate(() => {
  const label = [...document.querySelectorAll('.modal-body label')]
    .find(el => /Feedy objedn/.test(el.textContent ?? ''));
  label?.scrollIntoView({ block: 'center' });
});
await overflow('nastavení — feedy objednávek'); await snap('22-feedy-objednavek');

// Nastavení → Telefon: upozornění přes ntfy. Zvlášť se kouká na to, jestli se
// vejde dlouhé SQL pro Supabase, které se ukáže až na vyžádání.
await click('.tabs button', { hasText: 'Telefon' });
await overflow('nastavení — telefon'); await snap('22b-nastaveni-telefon');
/*
 * Slovník zkratek dopravy a plateb. Na telefonu je to jediné, co se na
 * odznak u zprávy vejde — a taky to jediné, co se z něj ráno čte.
 */
await click('.tabs .tab', { hasText: 'AI' });
await page.evaluate(() => {
  document.querySelector('.sh-list')?.scrollIntoView({ block: 'center' });
});
await page.waitForTimeout(250);
await overflow('nastavení — zkratky dopravy'); await snap('22c-nastaveni-zkratky');
/*
 * Doprava a doklady. Tři cesty vedle sebe — faktury z administrace, PPL přes
 * soubor a Zásilkovna přes API — a v nich se dá snadno přetéct, protože jsou
 * to samé řádky s poli.
 */
await page.evaluate(() => {
  const head = [...document.querySelectorAll('.field > label')]
    .find(el => el.textContent.includes('Doprava a doklady'));
  head?.scrollIntoView({ block: 'start' });
});
await page.waitForTimeout(250);
await overflow('nastavení — doprava a doklady'); await snap('22c2-nastaveni-doprava');
/* PPL API: vlastní blok s Client ID a Secret, nic nepřetéká */
await page.evaluate(() => {
  const head = [...document.querySelectorAll('.field > label')].find(el => el.textContent.includes('PPL — API'));
  head?.scrollIntoView({ block: 'start' });
});
await page.waitForTimeout(250);
{
  const je = await page.locator('.field > label', { hasText: 'PPL — API' }).count();
  console.log(`${'nastavení — PPL API'.padEnd(28)} ${je === 1 ? '✓' : '✗'}`);
  if (je !== 1) problems.push('nastavení PPL API chybí');
}
await overflow('nastavení — PPL API'); await snap('22c3-nastaveni-ppl-api');
/* Balíkovna přes API České pošty (25. 12.) — vedle PPL API */
await page.evaluate(() => {
  const head = [...document.querySelectorAll('.field > label')].find(el => el.textContent.includes('Balíkovna — API'));
  head?.scrollIntoView({ block: 'start' });
});
await page.waitForTimeout(250);
{
  const je = await page.locator('.field > label', { hasText: 'Balíkovna — API' }).count();
  console.log(`${'nastavení — Balíkovna API'.padEnd(28)} ${je === 1 ? '✓' : '✗'}`);
  if (je !== 1) problems.push('nastavení Balíkovna API chybí');
}
await overflow('nastavení — Balíkovna API'); await snap('22c4-nastaveni-balikovna-api');
/*
 * Aktualizace aplikace. Je to jediná obrazovka, kterou člověk uvidí právě
 * jednou za vydání — o to důležitější je, aby z ní bylo na první pohled
 * jasné, co běží, co je venku a že se po aktualizaci nemusí nic potvrzovat.
 */
await click('.tabs .tab', { hasText: 'Sync' });
await page.waitForTimeout(250);
await page.evaluate(() => {
  const head = [...document.querySelectorAll('.modal-body h4')]
    .find(el => el.textContent.includes('Aktualizace'));
  head?.scrollIntoView({ block: 'center' });
});
await page.waitForTimeout(250);
{
  const rekni = (label, ok, note = '') =>
    console.log(`${label.padEnd(28)} ${ok ? '✓' : '✗'}${note ? ` (${note})` : ''}`);
  const text = await page.locator('.modal-body').innerText();
  rekni('nastavení umí aktualizace', /Aktualizace aplikace/.test(text));
  /* Výběr souborů (26. 12.): začíná vždy ve stejné složce (výchozí Plocha), samostatně */
  rekni('výběr souborů: začátek na Ploše', /Výběr souborů z počítače/.test(text)
    && await page.locator('select[aria-label="Kde výběr souboru začne"]').inputValue() === 'plocha'
    && /\/Desktop/.test(await page.locator('.vs-cesta').innerText()));
  await page.evaluate(() => { window.__calls = []; });
  await page.locator('select[aria-label="Kde výběr souboru začne"]').selectOption('stazene');
  await page.waitForTimeout(300);
  rekni('  přepnutí na Stažené se uloží', /Downloads/.test(await page.locator('.vs-cesta').innerText())
    && await page.evaluate(() => (window.__calls || []).some(c => c[0] === 'soubory:ulozNastaveni' && c[1].zacatek === 'stazene')));
  await page.locator('.vs-karta .btn', { hasText: 'Vyzkoušet výběr' }).click();
  await page.waitForTimeout(400);
  rekni('  vyzkoušet výběr řekne, jak dopadl', /Výběr \(samostatný proces\) odpověděl za 2,4 s: kravata\.jpg/.test(await page.evaluate(() => [...document.querySelectorAll('.toast')].map(t => t.textContent).join(' '))));
  await page.evaluate(() => document.querySelector('.vs-karta')?.scrollIntoView({ block: 'center' }));
  await page.waitForTimeout(200);
  await snap('42b-vyber-souboru');
  rekni('  a slibuje klid od Gatekeepru', /nemusíš nic\s+potvrzovat/i.test(text));
  await page.locator('.modal-body .btn', { hasText: 'Zkontrolovat teď' }).click();
  await page.waitForTimeout(600);
  const po = await page.locator('.modal-body').innerText();
  rekni('kontrola najde novou verzi', /5\.1\.2/.test(po));
  /*
   * A pak to podstatné: jedno klepnutí má stáhnout **i** nasadit. Rozdělit
   * to na dvě tlačítka by znamenalo dvě rozhodnutí o téže věci.
   */
  await page.evaluate(() => { window.__calls = []; });
  await page.locator('.modal-body .btn.primary', { hasText: 'Nasadit' }).click();
  await page.waitForTimeout(700);
  const volani = await page.evaluate(() => (window.__calls || []).map(one => one[0]));
  rekni('a nasazení je jedno klepnutí',
    volani.includes('update:download') && volani.includes('update:install'),
    volani.filter(one => one.startsWith('update:')).join(' → '));
}
/*
 * Kde jsou uložená hesla. Patří to k aktualizacím, protože právě ony ten
 * problém dělají: macOS váže přístup ke klíčence na podpis aplikace a bez
 * certifikátu od Apple je podpis po každém sestavení jiný — systém se pak
 * po každé aktualizaci ptá na heslo ke klíčence.
 */
{
  const hesla = await page.evaluate(() => {
    const card = document.querySelector('.sec-card');
    if (!card) return null;
    return {
      volby: [...card.querySelectorAll('.tab')].map(one => one.textContent.trim()),
      vybrano: card.querySelector('.tab.active')?.textContent?.trim() ?? '',
      vysvetleno: /aktualizaci/.test(card.textContent ?? '')
    };
  });
  const ok = !!hesla && hesla.volby.length === 2 && hesla.vybrano.includes('klíčenka')
    && hesla.vysvetleno;
  if (!ok) problems.push(`volba uložení hesel chybí nebo nesedí (${JSON.stringify(hesla)})`);
  console.log(`${'volba uložení hesel'.padEnd(28)} ${ok ? '✓' : '✗'}`);
}
await overflow('nastavení — aktualizace'); await snap('22d-nastaveni-aktualizace');
/*
 * Proužek s novou verzí v okně. Kontrola výš ho vyvolala, takže se rovnou
 * vyzkouší i to, že se dá odložit — a hlavně že po odložení zmizí a
 * nepřekáží dalším zkouškám.
 */
{
  const rekni = (label, ok, note = '') =>
    console.log(`${label.padEnd(28)} ${ok ? '✓' : '✗'}${note ? ` (${note})` : ''}`);
  await page.locator('.modal-head .icon-btn').last().click();
  await page.waitForTimeout(400);
  rekni('nová verze se nabídne proužkem', await page.locator('.update-offer').count() === 1);
  await page.screenshot({ path: path.join(SHOTS, 'mac-22e-prouzek-aktualizace.png') });
  await page.locator('.update-offer .btn.ghost', { hasText: 'Později' }).click();
  await page.waitForTimeout(400);
  rekni('  a dá se odložit', await page.locator('.update-offer').count() === 0);
  // Nastavení se kvůli proužku zavřela — další kroky v nich pokračují
  await click('.side-item', { hasText: 'Nastavení' });
  await page.waitForTimeout(400);
}

// Zpátky na Telefon — další kroky pokračují tam
await click('.tabs .tab', { hasText: 'Telefon' });
await page.waitForTimeout(200);
await click('.btn.ghost', { hasText: 'Nastavení chatu v Supabase' });
await page.waitForTimeout(300);
await page.evaluate(() => document.querySelector('.modal-body')?.scrollTo(0, 9999));
await overflow('nastavení — SQL pro chat'); await snap('22c-nastaveni-chat-sql');

await page.keyboard.press('Escape');
await page.waitForTimeout(400);

// Poukazy: správa šablon je místo, kde se pozná zásoba kódů i to, že jeden
// kód vydala dvě zařízení — hláška o kolizi je nová a musí být vidět.
// Nastavení se zavírají křížkem: Escape spolkne rozepsané pole s feedy.
await click('.modal-head .icon-btn:last-child');
await page.waitForTimeout(300);
await click('.btn-compose');
await click('.toolbar-btn', { hasText: 'Poukaz' });
await overflow('poukazy — výběr šablony'); await snap('23-poukazy-vyber');
await click('.modal-foot .btn, .btn.ghost', { hasText: 'Spravovat šablony' });
await overflow('poukazy — kolize kódu'); await snap('24-poukazy-kolize');
await click('.vch-tpl-main');
await overflow('poukazy — zásoba kódů'); await snap('25-poukazy-zasoba');
await page.keyboard.press('Escape');
await page.waitForTimeout(300);
await page.keyboard.press('Escape');
await page.waitForTimeout(400);

// Uvolnění místa ve schránce — otevírá se z ukazatele obsazení v panelu.
// Nejdřív se musí zavřít rozepsaná zpráva, jinak ji Escape jen nechá být.
await click('.composer-foot .btn', { hasText: 'Zavřít' });
await page.waitForTimeout(400);
await click('.quota-box');
await page.waitForTimeout(200);
await click('.cl-filters .btn');
await overflow('uvolnění místa'); await snap('26-uvolnit-misto');
await click('.modal-foot .btn.ghost', { hasText: 'Zavřít' });
await page.waitForTimeout(300);

/*
 * Proužek s rozdělanou prací z telefonu. Nevyskakuje přes obrazovku — na
 * počítači může být rozepsaná odpověď zákazníkovi — jen se nabídne dole.
 *
 * Klepnutí má skončit u té krabice, ne v seznamu, kde se k ní musí doklikat.
 * Od doby, co má každý nástroj vlastní okno, se to okno otevře rovnou na ní
 * — okno v prohlížeči nevznikne, takže se kontroluje, že si o ně rozhraní
 * řeklo i s číslem té práce.
 */
const otevrelo = async (nastroj, popis) => {
  const volani = await page.evaluate(() => (window.__calls || []).filter(one => one[0] === 'tool:open'));
  const one = volani[volani.length - 1];
  const ok = !!one && one[1] === nastroj && !!one[2];
  console.log(`${popis.padEnd(28)} ${ok ? '✓' : '✗'} (${JSON.stringify(one ?? null)})`);
};

await overflow('proužek: práce z telefonu'); await snap('07c-zivy-prouzek');
await click('.live-offer:not(.update-offer) .btn.primary');
await otevrelo('packing', 'proužek otevře objednávku');

// Totéž u naskladnění: proužek má otevřít tu relaci, na které se pracuje
await page.evaluate(() => window.__emit('live:offers', [{
  key: 'stockin:ph-a1', kind: 'stockin', id: 'ph-a1', from: 'iPhone Patrik',
  title: 'Naskladnění 30. 8. 2026', detail: '3 položky · 11 ks', at: '2026-09-01T08:05:00.000Z'
}]));
await page.waitForTimeout(200);
await click('.live-offer:not(.update-offer) .btn.primary');
await otevrelo('catalog', 'proužek otevře naskladnění');

/*
 * Balení: hledání podle čísla. Ze čtečky je to vždycky faktura — přepínač je
 * vedle pole proto, aby se obě čísla nespletla; číslo faktury jedné
 * objednávky bývá číslem jiné objednávky.
 */
await click('.ig-switch button', { hasText: 'Funkce' });
await click('.ws-menu-item', { hasText: 'Balení objednávek' });
await overflow('balení — hledání podle čísla'); await snap('26b-baleni');
/*
 * Celé období, ne jen práce. Dlaždice fází nesou počty a barvu, kterou má
 * i proužek u řádku — hlídá se, že se všechno vejde a že je poznat, co je
 * k zabalení a co už je pryč.
 */
await click('.pk-phase.sent');
await overflow('balení — schovaná fáze'); await snap('26b2-baleni-faze');
await click('.pk-phase.sent');
await click('.pk-as button', { hasText: 'objednávka' });
await overflow('balení — hledání podle objednávky'); await snap('26c-baleni-objednavka');

/*
 * Odškrtnutí z druhého zařízení. Musí se objevit v zaškrtávátkách, ne jen
 * v databázi — přesně tohle chybělo: v databázi to bylo, na obrazovce ne.
 */
await page.evaluate(() => window.__emit('packing:changed', {
  id: 1, code: '20260819', packed: [0, 1], counts: { '0': 1, '1': 2 }, done: false, doneAt: null
}));
await page.waitForTimeout(200);
await overflow('balení — odškrtnuto z telefonu'); await snap('26d-baleni-z-telefonu');
// Zdroj objednávky v detailu (Reklamy → Objednávky): kanál, kampaň a podrobnosti
{
  const zdroj = await page.evaluate(() => (document.querySelector('.pk-panel .zdroj-blok')?.textContent ?? '').replace(/\s+/g, ' '));
  const ok = /Google Ads/.test(zdroj) && /klíčové slovo/.test(zdroj);
  console.log(`${'balení — zdroj objednávky'.padEnd(28)} ${ok ? '✓' : '✗'} (${zdroj.slice(0, 80)})`);
}
await click('.modal-head .icon-btn:last-child');
await page.waitForTimeout(300);

// Katalog: mřížka s obrázky a zásobou, detail s variantami, naskladnění a štítky.
// Tři záložky nad jedním seznamem — kontroluje se hlavně to, že se arch
// štítků vejde vedle ovládání a mřížka nezůstane s dírou v řadě.
await click('.ig-switch button', { hasText: 'Funkce' });
await click('.ws-menu-item', { hasText: 'Katalog a naskladnění' });
await overflow('katalog — produkty'); await snap('27-katalog');
console.log('  karet v řadě:', await page.evaluate(() => {
  const cards = [...document.querySelectorAll('.kat-card')];
  const top = cards[0]?.getBoundingClientRect().top;
  return cards.filter(el => Math.abs(el.getBoundingClientRect().top - top) < 2).length;
}));
await click('.kat-open');
await overflow('katalog — detail s variantami'); await snap('28-katalog-detail');
await click('.kat-sheet-head .icon-btn');

await click('.kat-tabs button', { hasText: 'Naskladnění' });
await overflow('naskladnění — seznam'); await snap('29-naskladneni');
await click('.kat-session');
await overflow('naskladnění — řádky'); await snap('30-naskladneni-radky');
await click('.modal-foot .btn.ghost', { hasText: 'Zkontrolovat' });
await overflow('naskladnění — co se zapíše'); await snap('31-naskladneni-plan');

// Hledání podle názvu s rozbalenými variantami — bez něj by se kód musel
// psát po paměti pokaždé, když štítek chybí
await page.fill('.kat-scan', 'kšandy');
await page.waitForTimeout(500);
await click('.kat-hit-main');
await overflow('naskladnění — našeptávač'); await snap('31b-naseptavac');

/*
 * Štítky mají od 26. 12. vlastní okno (Štítky produktů). Z katalogu se tam
 * jde s vybranými produkty, z naskladnění s naskladněnými počty.
 */
await click('.kat-tabs button', { hasText: 'Produkty' });
await page.evaluate(() => {
  [...document.querySelectorAll('.kat-pick input')].slice(0, 2).forEach(el => el.click());
});
await page.waitForTimeout(300);
await page.evaluate(() => { window.__calls = []; });
await click('.modal-foot .btn.primary', { hasText: 'Štítky pro vybrané' });
{
  const otevreno = await page.evaluate(() => (window.__calls || []).filter(c => c[0] === 'tool:open').map(c => [c[1], c[2]]));
  const ok = otevreno.length === 1 && otevreno[0][0] === 'stitky' && /^kody:.+,.+/.test(otevreno[0][1]);
  console.log(`${'katalog → okno Štítky'.padEnd(28)} ${ok ? '✓' : '✗'} ${ok ? '' : JSON.stringify(otevreno)}`);
  if (!ok) problems.push(`katalog → okno Štítky: ${JSON.stringify(otevreno)}`);
}
await click('.modal-foot .btn.ghost', { hasText: 'Zrušit výběr' });
await click('.kat-tabs button', { hasText: 'Naskladnění' });
await click('.kat-session');
await page.evaluate(() => { window.__calls = []; });
await click('.modal-foot .btn.ghost', { hasText: 'Štítky' });
{
  const otevreno = await page.evaluate(() => (window.__calls || []).filter(c => c[0] === 'tool:open').map(c => [c[1], c[2]]));
  const ok = otevreno.length === 1 && otevreno[0][0] === 'stitky' && /^naskladneni:/.test(otevreno[0][1]);
  console.log(`${'naskladnění → okno Štítky'.padEnd(28)} ${ok ? '✓' : '✗'} ${ok ? '' : JSON.stringify(otevreno)}`);
  if (!ok) problems.push(`naskladnění → okno Štítky: ${JSON.stringify(otevreno)}`);
}

// Hromadný výběr: stránka jich ukazuje šedesát, filtr může mít stovky
await click('.kat-tabs button', { hasText: 'Produkty' });
await click('.modal-foot .btn.ghost', { hasText: 'Vybrat vše' });
await overflow('katalog — vybráno vše'); await snap('35-vybrat-vse');

// Pruh s běžícím překladem na pozadí — je vidět i mimo okno překladů
await page.evaluate(() => window.__emit('ptrans:progress', {
  running: true, done: 428, total: 1362, failed: 2, etaSeconds: 940,
  secondsPerUnit: 11.4, bar: 428 / 1362, label: 'Bordó pánská kravata BULDOČCI → SK', errors: []
}));
await overflow('pruh překladu'); await snap('09-pruh-prekladu');

/*
 * Texty na webu. Zajímá tu hlavně jedna věc: rozepsaná změna má na jedné
 * obrazovce čtyři oblasti a tři jazyky, takže právě tady hrozí, že se
 * formulář rozjede do šířky nebo se v něm ztratí, co která oblast dělá.
 */
await click('.ig-switch button', { hasText: 'Funkce' });
await click('.ws-menu-item', { hasText: 'Texty na webu' });
await overflow('texty na webu — plán'); await snap('40-texty-plan');

// Běžící změna: podle ní se pozná, jestli je v seznamu vidět fáze a oblasti
await click('.wt-row', { hasText: 'Dovolená' });
await overflow('texty na webu — změna'); await snap('41-texty-zmena');

// Nová změna přes běžící: musí se ohlásit překryv i nabídka zkrácení
await click('.wt-list .btn', { hasText: 'Nová změna' });
await page.evaluate(() => {
  const fill = (el, value) => {
    const setter = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set;
    setter.call(el, value);
    el.dispatchEvent(new Event('input', { bubbles: true }));
  };
  const [name, from] = document.querySelectorAll('.wt-when input');
  fill(name, 'Výpadek dopravce');
  const now = new Date(Date.now() + 3600000);
  const pad = n => String(n).padStart(2, '0');
  fill(from, `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}T${pad(now.getHours())}:00`);
});
await page.waitForTimeout(600);
{
  const clash = await page.locator('.wt-clash').count();
  console.log(`${'překryv se ohlásí'.padEnd(28)} ${clash ? '✓' : '✗'}`);
}
// Všechny čtyři oblasti rozbalené naráz — nejvyšší možný formulář
for (const area of ['Box u produktu', 'Horní lišta', 'Lišta s odkazy', 'Bublina u tlačítka']) {
  await click('.wt-area-head', { hasText: area });
}
await click('.wt-area .btn.ghost', { hasText: 'Přidat odkaz' });
await overflow('texty na webu — nová'); await snap('42-texty-nova');

// Slovenština: prázdné políčko má našeptat český text, ne zůstat prázdné
await click('.wt-langs .tab', { hasText: 'Slovensky' });
await overflow('texty na webu — slovensky'); await snap('43-texty-slovensky');

// Vánoční garance: nastavení, ne naplánovaná změna — má vlastní záložku
await click('.wt-head-right .tab', { hasText: 'Vánoce' });
await overflow('texty na webu — Vánoce'); await snap('44b-texty-vanoce');

await click('.wt-head-right .tab', { hasText: 'Napojení' });
await overflow('texty na webu — napojení'); await snap('44-texty-napojeni');

/*
 * Poznámka zákazníka v detailu balené objednávky a dotaz před vývozem
 * dopravci. Poznámka je jedna z mála věcí, kvůli které se objednávka balí
 * jinak — musí být vidět, ne schovaná mezi údaji o dopravě.
 */
await click('.ig-switch button', { hasText: 'Funkce' });
await click('.ws-menu-item', { hasText: 'Balení objednávek' });
await click('.pk-row', { hasText: '999090' });
await overflow('balení — poznámka'); await snap('26e-baleni-poznamka');
{
  /*
   * Poznámka musí být **nad položkami**, ne dole pod nimi. Dole ji na
   * telefonu nebylo vidět vůbec (spodní panely se s otevřeným hledáčkem
   * schovávají) a na počítači se k ní muselo dorolovat přes celý seznam.
   */
  const kde = await page.evaluate(() => {
    const note = document.querySelector('.pk-cnote');
    if (!note) return null;
    const items = document.querySelector('.pk-items');
    return {
      text: (note.textContent || '').trim().slice(0, 40),
      nadPolozkami: !!items
        && note.getBoundingClientRect().bottom <= items.getBoundingClientRect().top + 1,
      videt: note.getBoundingClientRect().height > 10
    };
  });
  const ok = !!kde && kde.videt && kde.nadPolozkami && /zavolejte/.test(kde.text);
  if (!ok) problems.push(`poznámka zákazníka není nad položkami (${JSON.stringify(kde)})`);
  console.log(`${'poznámka je nad položkami'.padEnd(28)} ${ok ? '✓' : '✗'}`);
}
// Odeslat (26. 12.): jedno tlačítko pro všechny dopravce, poznámky v jednom okně
await page.locator('.pk-ship .sm.accent .sm-main').first().click();
await page.waitForTimeout(600);
{
  const ask = await page.locator('.pk-notes-row').count();
  console.log(`${'ptá se na poznámky'.padEnd(28)} ${ask ? '✓' : '✗'} (${ask})`);
}
await overflow('balení — schválení poznámek'); await snap('26f-baleni-poznamky-dotaz');
await click('.modal-foot .btn.ghost', { hasText: 'Zrušit' });
await page.waitForTimeout(200);
// Poslední ikona v hlavičce je zavřít; první je obnovit
await click('.pk-modal .modal-head .icon-btn >> nth=-1');
await page.waitForTimeout(300);

/*
 * Recenze zákazníků. Podstatné je, aby bylo na první pohled vidět, co je
 * kde nepřeložené — u recenzí to je nejčastější rozdělaná práce.
 */
await click('.ig-switch button', { hasText: 'Funkce' });
await click('.ws-menu-item', { hasText: 'Recenze zákazníků' });
await page.waitForTimeout(500);
{
  const rows = await page.locator('.rv-item').count();
  const missing = await page.locator('.rv-tag.todo').count();
  console.log(`${'recenze — přehled'.padEnd(28)} ${rows && missing ? '✓' : '✗'} (${rows}, nepřeložených ${missing})`);
}
await overflow('recenze — přehled'); await snap('48-recenze-prehled');
{
  // Jazyky pod sebou: česky se píše, ostatní se překládají
  const langs = await page.locator('.rv-lang').count();
  const fields = await page.locator('.rv-lang .rv-field').count();
  console.log(`${'recenze — jazyky a pole'.padEnd(28)} ${langs === 3 && fields === 9 ? '✓' : '✗'} (${langs} jazyky, ${fields} polí)`);
}
await page.locator('.rv-item').nth(1).click();
await page.waitForTimeout(400);
await overflow('recenze — druhá'); await snap('48b-recenze-detail');

/*
 * Psaní do recenze.
 *
 * Ukládalo se po každém úhozu a odpověď ze serveru se vracela zpátky do
 * políčka: text poskakoval a v popisku (což je HTML editor) skákal kurzor na
 * začátek — vypadalo to, jako by psaní přestalo fungovat. Náhled schválně
 * odpovídá **ořezaným** textem, jako to dělá hlavní proces, takže kdyby se to
 * vrátilo, napsaná mezera by tady zmizela.
 */
{
  const podpis = page.locator('input[placeholder="Jméno zákazníka"]').first();
  await podpis.click();
  await podpis.fill('');
  await page.keyboard.type('Novák ', { delay: 40 });
  // Delší, než je pauza před uložením — odpověď ze serveru už doběhla
  await page.waitForTimeout(1200);
  const value = await podpis.inputValue();
  const focus = await page.evaluate(() =>
    document.activeElement?.getAttribute('placeholder') ?? '');
  const ok = value === 'Novák ' && focus === 'Jméno zákazníka';
  console.log(`${'psaní podpisu vydrží'.padEnd(28)} ${ok ? '✓' : '✗'} `
    + `(${JSON.stringify(value)}, zaměření ${focus || '—'})`);
}

{
  /*
   * Popisek je `contenteditable`. Píše se nadvakrát s pauzou mezi tím, aby se
   * mezi úhozy stihlo uložení: kdyby se obsah políčka přepsal odpovědí,
   * kurzor by skočil na začátek a druhá půlka by se napsala před první.
   */
  const popisek = page.locator('.rv-lang .html-rich').first();
  await popisek.click();
  await page.keyboard.press('End');
  await page.keyboard.type('AA', { delay: 40 });
  await page.waitForTimeout(1200);
  await page.keyboard.type('BB', { delay: 40 });
  await page.waitForTimeout(300);
  const text = await popisek.innerText();
  const uvnitr = await page.evaluate(() => {
    const sel = document.getSelection();
    const box = document.querySelector('.rv-lang .html-rich');
    return !!(sel && box && sel.anchorNode && box.contains(sel.anchorNode));
  });
  const ok = text.includes('AABB') && uvnitr;
  console.log(`${'kurzor v popisku neskáče'.padEnd(28)} ${ok ? '✓' : '✗'} `
    + `(${text.includes('AABB') ? 'AABB' : JSON.stringify(text.slice(-24))}, `
    + `kurzor ${uvnitr ? 'v poli' : 'pryč'})`);
}
/*
 * Odkaz na označených slovech.
 *
 * Adresa se dřív ptala přes `window.prompt`, který Electron nepodporuje:
 * kliknutí na řetěz neudělalo vůbec nic a nikde se to neozvalo.
 */
{
  const popisek = page.locator('.rv-lang .html-rich').first();
  // Označí se prvních pár písmen. Dvojklik doprostřed pole by trefil prázdno
  // pod textem a nevybral by nic.
  await popisek.click({ position: { x: 12, y: 10 } });
  await page.keyboard.press('Home');
  for (let i = 0; i < 6; i++) await page.keyboard.press('Shift+ArrowRight');
  await page.waitForTimeout(150);
  // Poslední tlačítko v liště je řetěz; před ním jsou tučně, kurzíva,
  // podtrženě, odrážky a guma
  await page.locator('.rv-lang .html-bar .icon-btn').nth(5).click();
  await page.waitForTimeout(200);
  const otevrelo = await page.locator('.html-link input').count();
  await page.locator('.html-link input').fill('quentino.cz/kravaty');
  await page.keyboard.press('Enter');
  await page.waitForTimeout(300);
  const html = await popisek.evaluate(el => el.innerHTML);
  // Adresa bez protokolu se doplní na https — jinak by odkaz mířil na soubor
  const ok = otevrelo === 1 && html.includes('href="https://quentino.cz/kravaty"');
  console.log(`${'odkaz v popisku'.padEnd(28)} ${ok ? '✓' : '✗'} `
    + `(políčko ${otevrelo ? 'je' : 'není'}, ${html.includes('https://quentino.cz/kravaty') ? 'odkaz vložen' : 'odkaz chybí'})`);
}
await overflow('recenze — psaní'); await snap('48c-recenze-psani');

/*
 * Nový produkt. Rozhoduje se tu o jediné věci: jestli je na první pohled
 * vidět, co ještě chybí, a co v textu zůstalo po předloze. Obojí by se
 * jinak přehlédlo — a přehlédnutá barva v popisu vydrží na e-shopu měsíce.
 */
await click('.ig-switch button', { hasText: 'Funkce' });
await click('.ws-menu-item', { hasText: 'Produkty a překlady' });
await page.waitForTimeout(400);
await click('.pt-tabs button', { hasText: 'Nový produkt' });
await page.waitForTimeout(500);
{
  const drafts = await page.locator('.np-item').count();
  const blockers = await page.locator('.np-side .np-gaps button.blocker').count();
  console.log(`${'nový produkt — rozdělané'.padEnd(28)} ${drafts === 3 ? '✓' : '✗'} (${drafts})`);
  console.log(`${'co ještě chybí'.padEnd(28)} ${blockers === 0 ? '✓' : '✗'} (blokuje ${blockers})`);
  // Jen koruny — eura si e-shop dopočítá sám (Patrik, 19. 12.)
  const ceny = await page.locator('.np-price').count();
  console.log(`${'jen cena v korunách'.padEnd(28)} ${ceny === 1 ? '✓' : '✗'} (cenových polí ${ceny})`);
  const kroky = await page.locator('.np-stepper-item').count();
  console.log(`${'šest kroků'.padEnd(28)} ${kroky === 6 ? '✓' : '✗'} (${kroky})`);
  await click('.np-stepper-item', { hasText: 'Texty' });
  const chips = await page.locator('.np-chip').count();
  const done = await page.locator('.np-chip.done').count();
  // Přepsané specifikum musí být odlišené od toho, které v textu pořád je
  console.log(`${'z předlohy — co zbývá'.padEnd(28)} ${chips === 3 && done === 1 ? '✓' : '✗'} (${chips}, přepsané ${done})`);
  // SEO a Google vedle sebe, popis víceřádkový
  const popisy = await page.locator('.np-meta-col textarea').count();
  console.log(`${'SEO a Google vedle sebe'.padEnd(28)} ${popisy === 2 ? '✓' : '✗'} (popisů ${popisy})`);
  /*
   * Nic nesmí přetékat z karty ven. Poslední políčko v „Základu" se
   * uřezávalo o kraj a nebylo to vidět, dokud se na to člověk nepodíval.
   */
  const preteka = await page.evaluate(() => [...document.querySelectorAll(
    '.np-basics, .np-meta, .np-side, .np-box'
  )].filter(el => el.scrollWidth > el.clientWidth + 1).length);
  console.log(`${'nic nepřetéká'.padEnd(28)} ${preteka === 0 ? '✓' : '✗'} (přetékajících ${preteka})`);
  await overflow('nový produkt — texty'); await snap('49b-novy-produkt-texty');
  await click('.np-stepper-item', { hasText: 'Založení' });
}
await overflow('nový produkt — rozdělaný'); await snap('49-novy-produkt');

/*
 * Strom kategorií. Zabalený strom je k ničemu, když v zabalené větvi něco
 * vybraného je — rozbalí se proto sám a u zabalených větví svítí počet.
 */
{
  const vybrane = await page.locator('.np-chip-cat').count();
  const hlavni = await page.locator('.np-chip-cat.main').count();
  console.log(`${'kategorie — vybrané nahoře'.padEnd(28)} ${vybrane === 2 && hlavni === 1 ? '✓' : '✗'} (${vybrane}, hlavní ${hlavni})`);
  /*
   * Kšandy nemají nic vybraného, takže zůstanou zabalené i s podkategorií.
   * Doplňky vybrané mají, takže se rozbalí samy — schovaná vybraná kategorie
   * by vypadala, že vybraná není.
   */
  const skryta = await page.locator('.np-cat label:has-text("Dětské kšandy")').count();
  const videt = await page.locator('.np-cat label:has-text("Kravaty")').count();
  console.log(`${'zabalené a rozbalené větve'.padEnd(28)} ${skryta === 0 && videt >= 1 ? '✓' : '✗'} `
    + `(schováno ${skryta ? 'ne' : 'ano'}, vybraná větev ${videt ? 'vidět' : 'schovaná'})`);

}

/*
 * Jazyky v záložkách. Pod sebou se v nich nedalo vyznat — česky se píše
 * celou dobu, kdežto do překladů se kouká až na konci.
 */
{
  await click('.np-stepper-item', { hasText: 'Jazyky' });
  const sloupce = await page.locator('.np-jazyky-h').count();
  console.log(`${'jazyky vedle sebe'.padEnd(28)} ${sloupce === 4 ? '✓' : '✗'} (${sloupce})`);
  await click('.np-jazyky-h', { hasText: 'SK' });
  await page.waitForTimeout(250);
  await overflow('nový produkt — slovensky'); await snap('49c-novy-produkt-sk');
  await click('.np-stepper-item', { hasText: 'Parametry' });
  await page.waitForTimeout(250);
}

/*
 * Nabídka u parametru se musí dát rozbalit celá i u vyplněného políčka —
 * `<input list>` v tom ukazoval jen to, co odpovídalo napsanému textu.
 */
{
  await page.locator('.np-params .np-suggest-open').first().click();
  await page.waitForTimeout(200);
  const moznosti = await page.locator('.np-suggest-list button').count();
  const vyplneno = await page.locator('.np-params .np-suggest input').first().inputValue();
  console.log(`${'nabídka parametrů'.padEnd(28)} ${moznosti === 3 && vyplneno ? '✓' : '✗'} (${moznosti} u „${vyplneno}")`);
  await overflow('nový produkt — nabídka parametrů'); await snap('49d-novy-produkt-parametry');
  await page.keyboard.press('Escape');
  await page.locator('.np-head').click();
  await page.waitForTimeout(200);
}

await page.locator('.np-item', { hasText: 'Bez názvu' }).click();
await page.waitForTimeout(400);
{
  const blockers = await page.locator('.np-side .np-gaps button.blocker').count();
  console.log(`${'prázdný produkt hlásí chybějící'.padEnd(28)} ${blockers === 6 ? '✓' : '✗'} (${blockers})`);
}
await overflow('nový produkt — prázdný'); await snap('49b-novy-produkt-prazdny');
await click('.pt-modal .modal-head .icon-btn >> nth=-1');
await page.waitForTimeout(300);

/*
 * Konvertor médií. Zajímá tu hlavně záložka Focení: hlídaná složka běží na
 * pozadí, takže na ní musí být na první pohled poznat, že jede, a jaký
 * ořez se použije.
 */
await click('.ig-switch button', { hasText: 'Funkce' });
await click('.ws-menu-item', { hasText: 'Konvertor médií' });
await overflow('média — soubory'); await snap('45-media-soubory');

/*
 * Fotky produktů. Seznam musí na první pohled ukázat, co ještě není ve WebP
 * — z toho se pracuje a bez barevné značky by se to muselo číst řádek po
 * řádku.
 */
await click('.md-modal .ig-seg button', { hasText: 'Produkty' });
await page.waitForTimeout(500);
{
  const items = await page.locator('.mp-item').count();
  const tags = await page.locator('.mp-tag.todo, .mp-tag.half').count();
  console.log(`${'produkty s chybějícím WebP'.padEnd(28)} ${items && tags ? '✓' : '✗'} (${items}, značek ${tags})`);
}
await overflow('média — produkty'); await snap('45b-media-produkty');
// Produkt s půlkou hotovou — na něm je vidět, že se předvybírají jen nepřevedené
await click('.mp-item', { hasText: 'Manžetové' });
await page.waitForTimeout(400);
{
  const shots = await page.locator('.mp-shot').count();
  const chosen = await page.locator('.mp-shot.on').count();
  console.log(`${'předvybrané jsou nepřevedené'.padEnd(28)} ${shots && chosen < shots ? '✓' : '✗'} (${chosen} z ${shots})`);
}
await overflow('média — fotky produktu'); await snap('45c-media-produkt-detail');

/*
 * Srovnání před a po. Oba rámečky musí být stejně velké — kdyby se výsledek
 * kreslil menší, vypadal by hůř kvůli zmenšení, ne kvůli kompresi.
 */
await click('.mp-peek >> nth=1');
await page.waitForTimeout(900);
{
  const panes = await page.locator('.mc-view').count();
  const sizes = await page.locator('.mc-view').evaluateAll(
    list => list.map(el => Math.round(el.getBoundingClientRect().width)));
  const same = sizes.length === 2 && Math.abs(sizes[0] - sizes[1]) <= 1;
  console.log(`${'srovnání má dva stejné rámečky'.padEnd(28)} ${panes === 2 && same ? '✓' : '✗'} (${sizes.join(' × ')})`);
}
await overflow('média — před a po'); await snap('45d-media-srovnani');
await click('.mc-modal .modal-head .icon-btn >> nth=-1');
await page.waitForTimeout(300);

/*
 * Záložka se dřív jmenovala „Focení" — stejně jako celý nový nástroj v nabídce
 * Funkce, což byly dvě různé věci pod jedním jménem. Tady jsou to hlídané
 * složky, kam fotoaparát odkládá soubory; focení samo je vlastní okno.
 */
await click('.md-modal .ig-seg button', { hasText: 'Hlídané složky' });
await page.waitForTimeout(400);
{
  const folders = await page.locator('.md-folder').count();
  const running = await page.locator('.md-folder.on').count();
  console.log(`${'hlídané složky'.padEnd(28)} ${folders ? '✓' : '✗'} (${folders}, z toho běží ${running})`);
}
await overflow('média — focení'); await snap('46-media-foceni');

await click('.md-modal .ig-seg button', { hasText: 'Nastavení' });
await overflow('média — nastavení'); await snap('47-media-nastaveni');

if (konzole.length) console.log(`\n(${konzole.length} hlášek z konzole, na kvalitu okna nemají vliv)`);
console.log(problems.length ? '\nPROBLÉMY:\n' + problems.slice(0, 10).join('\n') : '\nžádné chyby');
await browser.close();
server.close();
/*
 * Nalezené problémy musí být vidět i na návratovém kódu. Dokud se jen
 * vypisovaly, prošel náhled „zeleně" i s rozbitým oknem — a pozná se to
 * až tehdy, když si někdo přečte celý výpis.
 */
process.exit(problems.length ? 1 : 0);
