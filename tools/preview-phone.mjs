// Vykreslí sestavené rozhraní v rozměrech iPhonu a uloží náhledy.
// Nativní most nahrazuje tools/stub.js, takže se dá zkontrolovat rozvržení
// bez zařízení v ruce.
//
//   npm run build:renderer && node tools/preview-phone.mjs
//
// Výstup je v tools/shots/<zařízení>-<obrazovka>.png a v konzoli přehled,
// jestli něco nepřetéká, jestli je spodní lišta dostupná a co překrývá co.
import pw from 'playwright';
const { chromium } = pw;
import http from 'http';
import fs from 'fs';
import path from 'path';

const ROOT = new URL('../dist/renderer/', import.meta.url).pathname;
const SHOTS = new URL('./shots/', import.meta.url).pathname;
fs.mkdirSync(SHOTS, { recursive: true });
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css' };

// Stub a odstranění CSP se po každém sestavení ztratí — proto se doplní tady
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
  const file = path.join(ROOT, rel);
  fs.readFile(file, (err, data) => {
    if (err) { res.writeHead(404); return res.end('nenalezeno'); }
    res.writeHead(200, { 'Content-Type': TYPES[path.extname(file)] ?? 'application/octet-stream' });
    res.end(data);
  });
});
await new Promise(r => server.listen(4321, r));

// Nejmenší iPhone, na kterém aplikace poběží, a dnešní běžná velikost
// `safeTop`/`safeBottom`: Chromium `env(safe-area-inset-*)` neumí nasimulovat,
// takže se proměnné přebijí ručně. Bez toho by náhled ukazoval telefon bez
// výřezu a odsazení hlavičky by se nikdy neprověřilo.
const DEVICES = [
  { name: 'se', width: 375, height: 667, safeTop: 20, safeBottom: 0 },  // iPhone SE / 8 — bez výřezu
  { name: 'i15', width: 393, height: 852, safeTop: 59, safeBottom: 34 } // s výřezem a proužkem
];

// Předinstalovaný Chromium v prostředí nemusí odpovídat verzi Playwrightu
const preinstalled = ['/opt/pw-browsers/chromium-1194/chrome-linux/chrome', '/opt/pw-browsers/chromium/chrome-linux/chrome']
  .find(p => fs.existsSync(p));
const browser = await chromium.launch(preinstalled ? { executablePath: preinstalled } : {});
const problems = [];
const rows = [];

for (const device of DEVICES) {
  const page = await browser.newPage({
    viewport: { width: device.width, height: device.height },
    deviceScaleFactor: device.desktop ? 1 : 2,
    isMobile: !device.desktop,
    hasTouch: !device.desktop
  });
  /*
   * Odznak objednávky v provozu čeká na e-shop a na dopravce — a právě
   * v té chvíli se na telefonu dřív koukalo na číslo s cenou místo dopravy
   * a platby. Náhled to zdrží schválně, aby bylo na snímku vidět, že
   * zkratky naskočí i bez něj.
   */
  await page.addInitScript(() => { window.__badgeDelay = 4000; const oznac = () => { if (!document.documentElement) return setTimeout(oznac, 0); document.documentElement.dataset.platform = 'ios'; }; oznac(); });
  page.on('pageerror', e => { problems.push(`${device.name}: chyba stránky: ${e.message}`); console.log('CHYBA STRÁNKY', e.message); });
  page.on('console', m => {
    // Chybějící favicona v náhledu nic neznamená
    if (m.type() === 'error' && !/favicon/.test(m.text() + m.location().url)) {
      problems.push(`${device.name}: konzole: ${m.text()}`);
    }
  });

  if (device.safeTop || device.safeBottom) {
    await page.addStyleTag({ content:
      `:root { --safe-top: ${device.safeTop ?? 0}px; --safe-bottom: ${device.safeBottom ?? 0}px; }` });
  }
  await page.goto('http://localhost:4321/index.html', { waitUntil: 'load' });
  await page.waitForTimeout(900);
  if (device.safeTop || device.safeBottom) {
    await page.addStyleTag({ content:
      `:root { --safe-top: ${device.safeTop ?? 0}px; --safe-bottom: ${device.safeBottom ?? 0}px; }` });
  }

  const click = async (selector, options = {}) => {
    try { await page.locator(selector, options).first().click({ timeout: 3000 }); }
    catch { problems.push(`${device.name}: nešlo kliknout: ${selector}${options.hasText ? ` (${options.hasText})` : ''}`); }
    await page.waitForTimeout(450);
  };

  const snap = async (name) => {
    await page.waitForTimeout(350);
    await page.screenshot({ path: path.join(SHOTS, `${device.name}-${name}.png`) });
  };

  /*
   * Gesta se v náhledu musí opravdu provést, ne jen předpokládat — tah přes
   * řádek je kód, který se nedá zkontrolovat okem na statickém obrázku.
   * Dotyky se posílají jako skutečné události, takže projdou stejnou cestou
   * jako prst na displeji.
   */
  const swipe = async (selector, dx, dy = 0) => {
    await page.evaluate(({ selector, dx, dy }) => {
      const el = document.querySelector(selector);
      if (!el) throw new Error('není co táhnout: ' + selector);
      const r = el.getBoundingClientRect();
      const x0 = Math.max(2, r.left + Math.min(40, r.width / 2));
      const y0 = r.top + Math.min(40, r.height / 2);
      const send = (type, x, y) => {
        const list = [new Touch({ identifier: 1, target: el, clientX: x, clientY: y })];
        const done = type === 'touchend';
        el.dispatchEvent(new TouchEvent(type, {
          bubbles: true, cancelable: true,
          touches: done ? [] : list, targetTouches: done ? [] : list, changedTouches: list
        }));
      };
      send('touchstart', x0, y0);
      for (let i = 1; i <= 8; i++) send('touchmove', x0 + (dx * i) / 8, y0 + (dy * i) / 8);
      send('touchend', x0 + dx, y0 + dy);
    }, { selector, dx, dy });
    await page.waitForTimeout(400);
  };

  const check = async (label) => {
    const data = await page.evaluate(() => {
      // Co přetéká vodorovně ven z okna — nejčastější zdroj „rozbitého" pocitu
      const spilling = [];
      for (const el of document.querySelectorAll('body *')) {
        const r = el.getBoundingClientRect();
        if (r.width < 2 || r.height < 2) continue;
        if (r.right > window.innerWidth + 2 || r.left < -2) {
          // Zasunutá zásuvka je odsunutá mimo okno záměrně — spolu s obsahem
          let fixed = false;
          for (let node = el; node && node !== document.body; node = node.parentElement) {
            if (getComputedStyle(node).position === 'fixed') { fixed = true; break; }
          }
          if (fixed) continue;
          // Vodorovné rolování je někde záměr (pás záložek)
          let node = el, scroller = false;
          while (node && node !== document.body) {
            if (getComputedStyle(node).overflowX === 'auto' || getComputedStyle(node).overflowX === 'scroll') { scroller = true; break; }
            node = node.parentElement;
          }
          if (scroller) continue;
          spilling.push(`${el.className || el.tagName}`.slice(0, 40));
        }
      }
      const onTop = sel => {
        const el = document.querySelector(sel);
        if (!el) return null;
        const r = el.getBoundingClientRect();
        if (r.width < 1 || r.height < 1) return false;
        const hit = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2);
        return !!hit && (el.contains(hit) || hit.contains(el));
      };
      // Kolik svislého místa zabírá „chrom" proti obsahu
      const chrome = ['.m-head', '.m-tabs', '.list-header', '.read-toolbar', '.composer-foot']
        .map(sel => document.querySelector(sel)?.getBoundingClientRect().height ?? 0)
        .reduce((a, b) => a + b, 0);
      /*
       * Co leží pod výřezem.
       *
       * Rozhraní kreslí přes celou obrazovku, takže si o odsazení musí
       * každá nejvýš položená hlavička říct sama přes `--safe-top`. Když
       * na to jedna zapomene, schová se pod hodinami a nikdo si toho
       * nevšimne, dokud to neuvidí na skutečném telefonu. Hledá se proto
       * text a tlačítka, která začínají výš, než kam sahá bezpečná zóna.
       */
      const safeTop = parseFloat(getComputedStyle(document.documentElement)
        .getPropertyValue('--safe-top')) || 0;
      /*
       * Dvojité odsazení: okno už výřez započítalo a hlavička ho přidala
       * ještě jednou (detail balení, 1. 1. 2027).
       */
      for (const el of document.querySelectorAll('.modal > *:first-child, .composer > *:first-child, .pk-head, .modal-head')) {
        const r = el.getBoundingClientRect();
        if (r.height && parseFloat(getComputedStyle(el).paddingTop) >= 40 && r.top >= safeTop - 2) spilling.push(`DVOJÍ ODSAZENÍ ${el.className}`);
      }
      const underNotch = [];
      if (safeTop > 0) {
        for (const el of document.querySelectorAll('button, a, input, h1, h2, h3, .brand, [class*="head"]')) {
          const r = el.getBoundingClientRect();
          if (r.width < 8 || r.height < 8 || r.bottom <= 0) continue;
          const style = getComputedStyle(el);
          if (style.visibility === 'hidden') continue;
          // Hlavička smí pod výřez sahat **pozadím** — o to právě jde, ať
          // pruh nezůstane prázdný. Vadí až obsah pod ním. Když má prvek
          // horní okraj aspoň tak velký jako bezpečná zóna, je to vyřešené.
          if (parseFloat(style.paddingTop) >= safeTop - 2) continue;
          // Co odrolovalo nad okraj rolující plochy, není vidět — hlásit to
          // jako „pod výřezem" by bylo plané: jen se to schovalo pod hlavičku
          // vlastního rámu. Bere se proto ten kus, který je skutečně vidět.
          let visibleTop = r.top;
          for (let n = el.parentElement; n && n !== document.body; n = n.parentElement) {
            const how = getComputedStyle(n);
            if (!/auto|scroll|hidden/.test(how.overflowY + how.overflow)) continue;
            visibleTop = Math.max(visibleTop, n.getBoundingClientRect().top);
          }
          if (visibleTop >= r.bottom) continue;   // odrolované úplně mimo
          if (visibleTop >= safeTop - 2) continue;
          // Zakryté přilepenou hlavičkou stránky
          const nad = document.elementFromPoint(r.left + r.width / 2, Math.max(visibleTop, 0) + 2);
          if (nad && !el.contains(nad) && !nad.contains(el)) continue;
          const text = (el.textContent ?? '').trim().slice(0, 24);
          underNotch.push(`${String(el.className || el.tagName).slice(0, 24)}${text ? ` „${text}"` : ''}`);
        }
      }
      return {
        spilling: [...new Set(spilling)].slice(0, 4),
        underNotch: [...new Set(underNotch)].slice(0, 3),
        tabs: onTop('.m-tabs'),
        chrome: Math.round(chrome),
        viewport: window.innerHeight
      };
    });
    rows.push({ device: device.name, label, ...data });
  };

  /* Plán příspěvků, jeden příspěvek a střih videa (JEN=social pustí jen tohle) */
  const dolu = async (px = 99999) => { await page.evaluate(y => { const m = document.querySelector('.ig-main'); if (m) m.scrollTop = y; }, px); await page.waitForTimeout(250); };
  const social = async () => {
    await check('plán'); await snap('07-plan');
    await click('.pt-hlava .btn', { hasText: 'Přidat' }); await check('plán — přidat'); await snap('07-plan-pridat');
    await page.locator('.sheet-x').click(); await page.waitForTimeout(300);
    await click('.pt-pohled .lang-btn', { hasText: 'Kalendář' }); await check('plán — kalendář'); await snap('07-plan-kalendar');
    await click('.pt-pohled .lang-btn', { hasText: 'Seznam' });
    await click('.pt-pohled .btn', { hasText: 'Vybrat' }); await click('.pt-karta'); await click('.pt-karta >> nth=1');
    await check('plán — výběr'); await snap('07-plan-vyber');
    await click('.pt-vyber .btn.primary'); await snap('07-plan-vyber-co'); await page.locator('.sheet-x').click(); await page.waitForTimeout(300);
    await click('.pt-pohled .btn', { hasText: 'Zrušit' });
    await click('.pt-hlava .btn', { hasText: 'měsíc' }); await check('plán — měsíc'); await snap('07-plan-mesic');
    await click('.pt-form .btn.primary'); await page.waitForTimeout(600); await check('plán — návrh'); await snap('07-plan-navrh');
    await click('.modal-head .icon-btn');
    await click('.pt-karta', { hasText: 'Hedvábné' }); await check('příspěvek — bez fotky'); await snap('07p-foto');
    await dolu(420); await check('příspěvek — text'); await snap('07p-text');
    await click('.pd-termin'); await check('příspěvek — termín'); await snap('07p-termin'); await page.locator('.sheet-x').click(); await page.waitForTimeout(300);
    await click('.pd-hlava .btn');
    await click('.pt-karta', { hasText: 'Sametový' }); await check('příspěvek — hotový'); await snap('07p-hotovy');
    await dolu(); await snap('07p-vydat');
    await click('.pd-paticka .btn'); await dolu(); await check('příspěvek — naplánovaný'); await snap('07p-naplanovany');
    await dolu(0); await click('.pd-krok .btn', { hasText: 'Video s titulky' }); await page.waitForTimeout(900);
    await check('video — velké'); await snap('07w-1-velke');
    const krokem = async (co, ok) => { if (!ok) problems.push(`${device.name}: velké video — ${co}`); };
    const titulku = () => page.locator('.vv-pruh').count();
    const pred = await titulku();
    await page.locator('.vv-pas').hover(); await page.mouse.wheel(160, 0); await page.waitForTimeout(600);
    await krokem('posun pásu nepřetočil video', !(await page.locator('.vv-cas b').innerText()).startsWith('0:00,0'));
    await click('.vv-pruh'); await page.waitForTimeout(300); await snap('07w-2-vybrany');
    const ram = () => page.locator('.vv-ramecek').boundingBox();
    const r1 = await ram(); await krokem('vybraný titulek nemá rámeček', !!r1);
    if (r1) {
      const x = r1.x + r1.width / 2; const y = r1.y + r1.height / 2;
      await page.mouse.move(x, y); await page.mouse.down(); await page.mouse.move(x + 3, y + 60, { steps: 4 }); await page.mouse.move(x + 3, y + 120, { steps: 6 }); await page.mouse.up(); await page.waitForTimeout(300);
      const r2 = await ram(); await krokem(`titulek nejde za prstem (${r1.y} → ${r2?.y})`, !!r2 && Math.abs(r2.y - r1.y - 120) < 6 && Math.abs(r2.x - r1.x) < 2);
    }
    const pruhSirka = async () => (await page.locator('.vv-pruh.on').boundingBox())?.width ?? 0;
    const w1 = await pruhSirka(); const uch = await page.locator('.vv-pruh.on i.do').boundingBox();
    if (uch) { await page.mouse.move(uch.x + 12, uch.y + 15); await page.mouse.down(); await page.mouse.move(uch.x - 8, uch.y + 15, { steps: 5 }); await page.mouse.up(); await page.waitForTimeout(300); }
    await krokem('tah za kraj titulek nezkrátil', Math.abs(await pruhSirka() - w1 + 20) < 2);
    await click('.vv-play'); await page.waitForTimeout(400); await krokem('přehrávání se nespustilo', await page.locator('.vv-tlacitka.hraje').count() === 1);
    await page.locator('.vv-pas').hover(); await page.mouse.wheel(-400, 0); await page.waitForTimeout(500); await krokem('tah pásem přehrávání nezastavil', await page.locator('.vv-tlacitka.hraje').count() === 0);
    await click('.vv-pruh'); await page.waitForTimeout(300);
    await click('.vv-tlacitka button', { hasText: 'Vzhled' }); await check('video — vzhled'); await snap('07w-3-vzhled');
    await click('.vv-tlacitka button', { hasText: 'Přepsat' }); await page.evaluate(() => window.__emit('telefon:klavesnice', { vyska: 336 })); await page.waitForTimeout(500);
    await krokem('při psaní není pole aktivní', await page.evaluate(() => document.activeElement?.tagName === 'TEXTAREA'));
    await krokem('pole na text je pod klávesnicí', await page.evaluate(() => document.querySelector('.vv-psani').getBoundingClientRect().bottom <= window.innerHeight - 335));
    await krokem('při psaní není vidět video', await page.evaluate(() => document.querySelector('.vv .qv-obal').getBoundingClientRect().height > 120));
    await snap('07w-4-psani');
    await page.evaluate(() => { document.activeElement?.blur(); window.__emit('telefon:klavesnice', { vyska: 0 }); }); await click('.vv-psani .vv-play');
    await click('.vv-tlacitka button', { hasText: 'Hotovo' });
    await click('.vv-tlacitka button', { hasText: 'Titulek' }); await krokem('titulek se nepřidal', await titulku() === pred + 0 || await page.locator('.vv-psani').count() === 1);
    await page.locator('.vv-psani textarea').fill('Nový titulek'); await click('.vv-psani .vv-play'); await krokem('nový titulek není v pásu', await titulku() === pred + 1); await snap('07w-5-novy');
    await click('.vv-tlacitka button', { hasText: 'Smazat' }); await krokem('titulek se nesmazal', await titulku() === pred); await snap('07w-6-vratit');
    await click('.vv-tlacitka button', { hasText: 'Jazyk' }); await check('video — jazyk'); await snap('07w-7-jazyk'); await click('.vv-tlacitka button', { hasText: 'Hotovo' });
    await click('.vv-tlacitka button', { hasText: 'Samolepka' }); await check('video — samolepky'); await snap('07x-1-emoji');
    await click('.vg-emoji button'); await page.waitForTimeout(300); await krokem('samolepka není vybraná', await page.locator('.vv-pruh.nalepka.on').count() === 1); await snap('07x-2-emoji-na-videu');
    { const r = await ram(); if (r) { const x = r.x + r.width / 2; const y = r.y + r.height / 2; await page.mouse.move(x, y); await page.mouse.down(); await page.mouse.move(x + 20, y + 20, { steps: 4 }); await page.mouse.move(x + 50, y + 70, { steps: 6 }); await page.mouse.up(); await page.waitForTimeout(300); const q = await ram(); await krokem(`samolepka nejde za prstem ${JSON.stringify([r, q])}`, !!q && Math.abs(q.x - r.x - 50) < 4 && Math.abs(q.y - r.y - 70) < 4); } else await krokem('samolepka nemá rámeček', false); }
    await click('.vv-tlacitka button', { hasText: 'Hotovo' }); await click('.vv-tlacitka button', { hasText: 'Samolepka' }); await click('.vg .lang-btn', { hasText: 'Moje' }); await page.waitForTimeout(300); await snap('07x-3-obrazky');
    await click('.vg-obrazky button'); await page.waitForTimeout(300); await click('.vv-tlacitka button', { hasText: 'Velikost' }); await page.locator('.vg-hladina input').nth(1).fill('20'); await check('video — samolepka'); await snap('07x-4-png');
    await click('.vv-tlacitka button', { hasText: 'Hotovo' }); await click('.vv-tlacitka button', { hasText: 'Hudba' }); await check('video — hudba'); await snap('07x-5-hudba');
    await click('.vg-skladba .btn'); await krokem('hudba se nevybrala', await page.locator('.vg-hraje').count() === 1); await check('video — vybraná hudba'); await snap('07x-6-hlasitost'); await click('.vv-tlacitka button', { hasText: 'Hotovo' });
    await click('.vv-spoj'); await click('.vg-prechody button', { hasText: 'Kruh' }); await krokem('přechod se nezměnil', await page.locator('.vg-prechody .on', { hasText: 'Kruh' }).count() === 1); await check('video — přechod'); await snap('07x-7-prechod'); await click('.vv-tlacitka button', { hasText: 'Hotovo' });
    await click('.vv-tlacitka button', { hasText: 'Záběry' }); await page.waitForTimeout(400); await check('video — konec'); const spoju = await page.locator('.vg-konce .on').innerText(); await click('.vg-konce button', { hasText: 'Logo' }); await krokem('závěrečné video se nevyměnilo', /Odkaz/.test(spoju) && /Logo/.test(await page.locator('.vg-konce .on').innerText())); await snap('07x-8-konec');
    await click('.vv-panel .btn', { hasText: 'Zkrátit' }); await page.waitForTimeout(400);
    await check('video — záběry'); await snap('07v-1-zabery');
    await click('.vt-zaber-hlava'); await page.waitForTimeout(500); await dolu(260); await check('video — střih'); await snap('07v-1-strih');
    await dolu(0); await click('.vt-zaber-hlava'); await click('.vt-prechod > button'); await dolu(300); await snap('07v-1-prechod');
    await dolu(0); await click('.vt-kroky button:nth-child(2)'); await page.waitForTimeout(500); await check('video — titulky'); await snap('07v-2-titulky');
    await dolu(330); await snap('07v-2-titulek');
    await click('.vt-titulek textarea'); await page.evaluate(() => window.__emit('telefon:klavesnice', { vyska: 336 })); await page.waitForTimeout(500);
    await snap('07v-2-klavesnice');
    await page.evaluate(() => { document.activeElement?.blur(); window.__emit('telefon:klavesnice', { vyska: 0 }); }); await page.waitForTimeout(300);
    await dolu(0); await click('.vt-kroky button:nth-child(3)'); await dolu(140); await click('.pt-volba', { hasText: 'Namluvený' }); await check('video — zvuk'); await snap('07v-3-zvuk');
    await dolu(0); await click('.vt-kroky button:nth-child(4)'); await check('video — hotovo'); await snap('07v-4-hotovo');
    await click('.pd-hlava .btn'); await click('.vv-kulate'); await click('.pd-hlava .btn');
    await click('.pt-hlava .btn', { hasText: 'Přidat' }); await click('.pt-volba', { hasText: 'Začít od textu' }); await check('příspěvek — nový'); await snap('07p-novy'); await click('.pd-hlava .btn');
    await click('.pt-hlava .btn', { hasText: 'Přidat' }); await click('.pt-volba', { hasText: 'Video' }); await check('video — prázdné'); await snap('07v-0-prazdne'); await click('.pd-hlava .btn'); await click('.pd-hlava .btn');
    await click('.pt-hlava .btn', { hasText: 'Přidat' }); await click('.pt-volba', { hasText: 'O produktu' }); await check('plán — z produktu'); await snap('07-plan-produkt'); await click('.modal-head .icon-btn');
    await click('.pt-karta', { hasText: 'Hedvábné' }); await click('.pd-krok .btn', { hasText: 'Z e-shopu' }); await page.waitForTimeout(500); await check('příspěvek — z e-shopu'); await snap('07p-eshop'); await click('.modal-head .icon-btn'); await click('.pd-hlava .btn');
  };

  if (process.env.JEN === 'social') {
    await click('.m-tabs button:nth-child(3)'); await click('.fn-dlazdice', { hasText: 'Sociální' });
    await social(); await page.close(); continue;
  }

  await check('pošta — seznam'); await snap('01-seznam');

  // Tah přes zprávu odkryje akce — doleva to, co zprávu odklidí,
  // doprava to, co se dá vzít zpět
  await swipe('.msg-item', -150);
  console.log('  odsun doleva:', await page.evaluate(() =>
    getComputedStyle(document.querySelector('.swipe-front')).transform));
  await check('pošta — tah přes zprávu'); await snap('01c-tah-zprava');
  // Zavřít se musí tahem zpátky; klepnutí vedle by otevřelo jinou zprávu
  await swipe('.msg-item', 220);
  await page.waitForTimeout(250);
  await swipe('.msg-item', 200);
  console.log('  odsun doprava:', await page.evaluate(() =>
    getComputedStyle(document.querySelector('.swipe-front')).transform));
  await check('pošta — tah doprava'); await snap('01d-tah-doprava');
  await swipe('.msg-item', -300);
  await page.waitForTimeout(250);
  console.log('  po zavření:', await page.evaluate(() =>
    getComputedStyle(document.querySelector('.swipe-front')).transform));

  // Tažení dolů nad začátkem seznamu = synchronizace
  await swipe('.msg-list', 0, 120);
  await page.waitForTimeout(150);

  await click('.m-round[aria-label="Filtry a řazení"]');
  await check('filtry (panel)'); await snap('02-filtry');
  await page.keyboard.press('Escape'); await page.waitForTimeout(350);

  await click('.msg-item');
  await check('zpráva'); await snap('03-zprava');

  await click('.m-akce button', { hasText: 'Více' });
  await check('akce zprávy (panel)'); await snap('04-akce');
  await page.keyboard.press('Escape'); await page.waitForTimeout(350);

  // Odpověď je ten případ, kde se psaní na telefonu lámalo: hlavička je
  // předvyplněná, text dlouhý a pod ním ještě podpis
  await click('.m-akce .hlavni');
  await check('odpověď — hlavička sbalená'); await snap('04b-odpoved');
  await click('.compose-summary');
  await check('odpověď — hlavička rozbalená'); await snap('04c-odpoved-hlavicka');
  await click('.cm-od');
  await check('odesílatel a podpis (panel)'); await snap('04e-od-koho');
  await page.keyboard.press('Escape'); await page.waitForTimeout(300);
  await click('.composer-nastroj', { hasText: 'Formát' });
  // Až dolů: dřív tady podpis končil uprostřed a měl vlastní posuvník
  await page.evaluate(() => {
    const body = document.querySelector('.composer-body');
    if (body) body.scrollTop = body.scrollHeight;
  });
  await check('odpověď — podpis'); await snap('04d-odpoved-podpis');
  await click('.composer-zavrit');
  await page.waitForTimeout(300);

  await click('.m-head-btn');   // zpět na seznam
  await click('.m-head-btn.right');
  await check('psaní zprávy'); await snap('05-psani');
  await click('.composer-nastroj', { hasText: 'Více' });
  await check('nástroje (panel)'); await snap('06-nastroje');

  // Poukazy: hláška o dvojím vydání kódu je hodně textu na úzký displej
  await click('.sheet-action', { hasText: 'poukaz' });
  await check('poukazy — výběr'); await snap('06b-poukazy-vyber');
  await click('.btn.ghost', { hasText: 'Spravovat šablony' });
  await check('poukazy — kolize'); await snap('06c-poukazy-kolize');
  await page.keyboard.press('Escape'); await page.waitForTimeout(300);

  await page.keyboard.press('Escape'); await page.waitForTimeout(300);
  await click('.composer-zavrit');

  await click('.m-tabs button:nth-child(3)');
  await click('.fn-dlazdice', { hasText: 'Sociální' });
  await check('social'); await snap('07-social');
  // Účty a značka jsou nově pod „…" — pás pilulek se na telefon nevešel
  await social();
  await click('.ig-topbar .m-round');
  await check('social — panel'); await snap('07b-social-panel');
  await click('.sheet-action', { hasText: 'Účty a připojení' });
  await check('social — účty'); await snap('08-social-ucty');

  await click('.m-tabs button:nth-child(2)');
  await check('chat — konverzace'); await snap('09-chat-seznam');
  await click('.ch-conv');
  await check('chat — vlákno'); await snap('10-chat-vlakno');
  // Klávesnice: pole je hned nad ní, hlavička zůstává a konec rozhovoru je vidět
  const klavesnice = async (px, selektory, nazev) => {
    await page.evaluate(v => window.__emit('telefon:klavesnice', { vyska: v }), px);
    await page.waitForTimeout(350);
    const mimo = await page.evaluate(({ px, selektory }) => selektory.filter(s => {
      const r = document.querySelector(s)?.getBoundingClientRect();
      return !r || r.height < 2 || r.top < -1 || r.bottom > innerHeight - px + 1;
    }), { px, selektory });
    if (mimo.length) problems.push(`${device.name}: ${nazev} s klávesnicí není vidět: ${mimo.join(', ')}`);
    const posun = await page.evaluate(() => [window.scrollY, document.documentElement.scrollTop, document.body.scrollTop].some(Boolean));
    if (posun) problems.push(`${device.name}: ${nazev} — stránka se posunula`);
  };
  await click('.ch-composer textarea');
  await klavesnice(336, ['.ch-head', '.ch-composer textarea', '.ch-composer .send'], 'chat');
  await check('chat — klávesnice'); await snap('10b-chat-klavesnice');
  await klavesnice(0, ['.ch-head', '.ch-composer textarea'], 'chat bez');
  await click('.ch-head .m-round');
  await check('chat — akce (panel)'); await snap('11-chat-akce');
  await page.keyboard.press('Escape'); await page.waitForTimeout(300);
  await click('.ch-composer .m-round:not(.send)');
  await check('chat — nástroje (panel)'); await snap('12-chat-nastroje');
  await click('.sheet-action', { hasText: 'Vložit produkt' });
  await check('chat — produkty'); await snap('13-chat-produkty');
  await page.keyboard.press('Escape'); await page.waitForTimeout(300);

  await click('.m-back');
  await click('.ch-brandrow .m-round');
  await click('.sheet-action', { hasText: 'Nastavení chatu' });
  await check('chat — nastavení'); await snap('14-chat-nastaveni');
  await click('.modal-head .icon-btn');

  await click('.m-tabs button:nth-child(1)');
  // Složky se otevírají klepnutím na název složky v hlavičce
  // Funkce mají místo ve spodní liště, kde býval Instagram
  await click('.m-tabs button:nth-child(3)');
  await check('funkce (panel)'); await snap('13b-funkce');

  /*
   * AI Přehled. Na telefonu se čte ráno jako první a je to jediné okno
   * s grafem — dlaždice se musí složit po dvou a proužky se nesmí vysypat
   * z šířky displeje.
   */
  await click('.fn-dlazdice', { hasText: 'řehled' });
  await check('přehled dne'); await snap('13c-prehled-dne');
  /*
   * Zboží uprostřed přehledu. Je to nejširší tabulka v aplikaci — název,
   * varianty, proužek, kusy a tržba — a právě na telefonu se vysypala
   * z karty ven: z názvu nezbylo nic a částka se usekla o okraj displeje.
   */
  await page.evaluate(() => {
    document.querySelector('.dg-bar-row.dg-clickable')?.scrollIntoView({ block: 'center' });
  });
  await page.waitForTimeout(250);
  await check('přehled — zboží'); await snap('13c2-prehled-zbozi');
  await page.evaluate(() => {
    const body = document.querySelector('.dg-body');
    if (body) body.scrollTop = body.scrollHeight;
  });
  await page.waitForTimeout(250);
  await check('přehled dne — postřehy'); await snap('13d-prehled-postrehy');
  await click('.dg-modal .modal-head .icon-btn:last-child');
  await click('.m-tabs button:nth-child(3)');

  await click('.fn-dlazdice', { hasText: 'Balení' });
  await check('balení — seznam'); await snap('14-baleni-seznam');
  /*
   * Otevírá se schválně objednávka **s poznámkou zákazníka** — ta se má
   * v detailu ukázat a zároveň je to nejcennější záběr pro oko.
   */
  await click('.pk-row', { hasText: '022605' });
  await check('balení — objednávka'); await snap('15-baleni-detail');
  /*
   * Poznámka zákazníka. Musí být vidět **bez rolování**: je to jedna z mála
   * věcí, kvůli které se objednávka balí jinak. Dřív seděla dole mezi
   * adresou a dopravou, takže se na telefonu nezobrazila vůbec — spodní
   * panely se s otevřeným hledáčkem schovávají a poznámka se schovala s nimi.
   */
  const vidiPoznamku = async () => page.evaluate(() => {
    const node = document.querySelector('.pk-cnote');
    if (!node) {
      return {
        je: false,
        otevrena: document.querySelector('.pk-head-num')?.textContent?.trim() ?? '—',
        panely: document.querySelectorAll('.pk-panel').length
      };
    }
    const r = node.getBoundingClientRect();
    const css = getComputedStyle(node);
    return {
      je: true,
      text: (node.textContent || '').trim().slice(0, 60),
      otevrena: document.querySelector('.pk-head-num')?.textContent?.trim() ?? '—',
      ctecka: document.querySelector('.pk-modal')?.getAttribute('data-scan') ?? '—',
      naObrazovce: r.top >= 0 && r.bottom <= window.innerHeight && r.height > 10,
      videt: css.display !== 'none' && css.visibility !== 'hidden' && Number(css.opacity) > 0.1
    };
  });
  {
    const p1 = await vidiPoznamku();
    if (!(p1.je && p1.videt && p1.naObrazovce && p1.text.includes('zavolejte předem'))) {
      problems.push(`${device.name}: poznámku zákazníka není v detailu vidět (${JSON.stringify(p1)})`);
    }
  }
  /*
   * Balení se čtečkou: hledáček je nativní pruh nahoře, rozhraní si pod ním
   * musí udělat místo. V náhledu tam zůstane prázdno — kontroluje se právě to,
   * že se seznam položek vejde pod něj a nezůstane schovaný za spodní lištou.
   */
  await click('.pk-m-rada button', { hasText: 'Více' });
  await check('balení — další akce'); await snap('15a-baleni-vice');
  await click('.sheet-x');
  await click('.pk-head .m-back');
  await page.locator('.pk-row .pk-pick').nth(0).click();
  await page.locator('.pk-row .pk-pick').nth(1).click();
  await page.waitForTimeout(600);
  await check('balení — výběr'); await snap('14b-baleni-vyber');
  await click('.pk-m-vyber button');
  await click('.pk-m-filtr');
  await check('balení — zobrazení'); await snap('14c-baleni-filtr');
  await click('.sheet-action', { hasText: 'Podání přes API' });
  await check('podání přes API'); await snap('14d-podani-api');
  await click('.sheet-x');
  await page.locator('.pk-modal .modal-head .icon-btn').last().click();
  await page.waitForTimeout(400);
  // Čtečka se ptá při otevření okna, takže se odpověď přepíše mezi otevřeními
  await page.evaluate(() => {
    window.__answers['scan:available'] = true;
    window.__answers['scan:start'] = { panel: 267 };
  });
  await click('.m-tabs button:nth-child(3)');
  await click('.fn-dlazdice', { hasText: 'Balení' });
  await page.waitForTimeout(600);
  await click('.pk-row', { hasText: '022605' });
  /*
   * Hledáček zapíná tlačítko „Scan" v hlavičce, ne ikona vedle něj. Dřív se
   * tu klikalo na první ikonu (obnovení), takže se hledáček vůbec
   * nespustil — a záběr „balení — čtečka" ukazoval obyčejný detail.
   * Rozvržení s otevřeným hledáčkem se tím nikdy nezkusilo, a právě v něm
   * se ztrácela poznámka zákazníka.
   */
  await click('.pk-m-scan');
  await page.waitForTimeout(500);
  await page.evaluate(() => window.__emit?.('scan:code', { text: 'QM-042' }));
  await page.waitForTimeout(400);
  {
    /*
     * A s otevřeným hledáčkem taky — tohle je způsob, jakým se na telefonu
     * balí. Ověřuje se i to, že hledáček **opravdu běží**: kdyby se
     * nespustil, zkouška by procházela, aniž by cokoli zkoušela.
     */
    const p2 = await vidiPoznamku();
    if (p2.ctecka !== 'on') {
      problems.push(`${device.name}: hledáček se nespustil, poznámka se při balení nezkusila (${JSON.stringify(p2)})`);
    } else if (!(p2.je && p2.videt && p2.naObrazovce)) {
      problems.push(`${device.name}: s otevřenou čtečkou poznámka zmizela (${JSON.stringify(p2)})`);
    }
  }
  await check('balení — čtečka'); await snap('15b-baleni-ctecka');
  /*
   * Načtení faktury staré objednávky: musí ji to přidat do seznamu, otevřít
   * a nahoře říct, že je podle feedu doručená — jinak by se zabalila znovu.
   */
  await page.evaluate(() => window.__emit?.('scan:code', { text: '998700' }));
  await page.waitForTimeout(500);
  await check('balení — stará objednávka'); await snap('15c-baleni-stara');
  await click('.pk-m-scan');
  await click('.pk-head .m-back');
  // V hlavičce balení jsou dvě ikony (obnovit, zavřít) — zavírá ta poslední
  try { await page.locator('.pk-modal .modal-head .icon-btn').last().click({ timeout: 3000 }); }
  catch { problems.push(`${device.name}: nešlo zavřít balení`); }
  await page.waitForTimeout(400);
  // Katalog: na telefonu je to hlavně naskladnění u regálu — pole pro čtečku
  // musí být palcem dosažitelné a mřížka produktů čitelná po dvou
  await click('.m-tabs button:nth-child(3)');
  await click('.fn-dlazdice', { hasText: 'Katalog' });
  await check('katalog — produkty'); await snap('16-katalog');
  await click('.kat-open');
  await check('katalog — detail'); await snap('17-katalog-detail');
  await click('.kat-sheet-head .icon-btn');
  await click('.kat-tabs button', { hasText: 'Naskladnění' });
  await check('naskladnění — seznam'); await snap('18-naskladneni');
  await click('.kat-session-open');
  await check('naskladnění — řádky'); await snap('19-naskladneni-radky');
  /*
   * Hledáček jen v horní části, stejně jako u balení: nahoře fotoaparát,
   * dole počet na pípnutí a mezi tím seznam toho, co je načtené. Bez
   * seznamu by se pípalo naslepo a týž kód by se snadno přidal dvakrát.
   */
  await click('.kat-scanbtn');
  await page.waitForTimeout(500);
  await check('naskladnění — čtečka'); await snap('19b-naskladneni-ctecka');
  await click('.kat-scanbtn');
  await page.waitForTimeout(400);
  await click('.modal-foot .btn.ghost', { hasText: 'Zkontrolovat' });
  await check('naskladnění — co se zapíše'); await snap('20-naskladneni-plan');
  // Hledání podle názvu: štítek občas chybí a kód se po paměti nepíše
  await page.fill('.kat-scan', 'kšandy');
  await page.waitForTimeout(500);
  await check('naskladnění — našeptávač'); await snap('21-naseptavac');
  await click('.kat-hit-main');
  await check('naskladnění — varianty'); await snap('22-naseptavac-varianty');
  await click('.modal-head .icon-btn');
  await page.waitForTimeout(300);

  await click('.m-tabs button:nth-child(3)');
  await click('.fn-nastaveni .sheet-action', { hasText: 'Nastavení' });
  await check('nastavení'); await snap('30-nastaveni');
  const sekci = await page.locator('.ns-radek').allInnerTexts();
  let n = 31;
  for (const text of sekci) {
    const nazev = text.split('\n')[0].trim();
    if (/^(Zálohovat|Obnovit)/.test(nazev)) continue;
    await click('.ns-radek', { hasText: nazev });
    await page.waitForTimeout(250);
    const klic = nazev.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/\W+/g, '-').toLowerCase();
    await check(`nastavení — ${nazev}`.slice(0, 40)); await snap(`${n}-${klic}`);
    // Delší sekce i dole
    const dole = await page.evaluate(() => { const b = document.querySelector('.modal-body'); if (b.scrollHeight < b.clientHeight + 40) return false; b.scrollTop = b.scrollHeight; return true; });
    if (dole) await snap(`${n}-${klic}-dole`);
    n++;
    await click('.m-krok-zpet');
  }
  // Tah od kraje okno zavře
  await page.evaluate(() => {
    const el = document.querySelector('.modal-body');
    const posli = (typ, x) => { const t = new Touch({ identifier: 1, target: el, clientX: x, clientY: 300 }); el.dispatchEvent(new TouchEvent(typ, { bubbles: true, cancelable: true, touches: typ === 'touchend' ? [] : [t], changedTouches: [t] })); };
    posli('touchstart', 8); for (let x = 20; x < 140; x += 20) posli('touchmove', x); posli('touchend', 140);
  });
  await page.waitForTimeout(300);
  if (await page.locator('.modal').count()) problems.push(`${device.name}: tah od kraje nastavení nezavřel`);
  await page.close();
}

const pad = (t, n) => String(t).padEnd(n);
console.log(pad('zařízení', 6) + pad('obrazovka', 22) + pad('chrom', 7) + pad('lišta', 8) + 'přetéká');
for (const r of rows) {
  console.log(
    pad(r.device, 6) + pad(r.label, 22)
    + pad(`${r.chrome}/${r.viewport}`, 7)
    + pad(r.tabs === null ? '—' : r.tabs ? 'ok' : 'skrytá', 8)
    + (r.spilling.length ? r.spilling.join(', ') : '—')
  );
}

// Pod výřezem nemá být nic — každá nejvýš položená hlavička si musí říct
// o odsazení přes `--safe-top`
const notch = rows.filter(r => r.underNotch?.length);
if (notch.length) {
  console.log('\nPOD VÝŘEZEM:');
  for (const r of notch) console.log(`  ${pad(r.device, 6)}${pad(r.label, 22)}${r.underNotch.join(' · ')}`);
}

console.log(problems.length ? '\nPROBLÉMY:\n' + problems.slice(0, 14).join('\n') : '\nžádné chyby');
if (notch.length || problems.length) process.exitCode = 1;

await browser.close();
server.close();
