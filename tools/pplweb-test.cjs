/**
 * Stav zásilky PPL z webu. Stránka je napodobená podle ppl.cz z 1. 1. 2027:
 * odkaz skončí na titulní stránce a číslo se musí vyhledat v políčku.
 * Skript běží ve skutečném prohlížeči, rozvržení výsledku má víc podob —
 * jak ho web doopravdy kreslí, se bez skutečné zásilky ověřit nedalo.
 *
 *   node tools/pplweb-test.cjs          (vyhodnocení; prohlížeč, když je)
 */
const path = require('path');
const Module = require('module');
const { buildSync } = require('esbuild');
const M = path.join(__dirname, '../src/main');
const kod = buildSync({ entryPoints: [path.join(M, 'pplWeb.ts')], bundle: true, write: false, format: 'cjs', platform: 'node', external: ['electron', 'better-sqlite3', '@anthropic-ai/sdk', './db', './ai', './render'] }).outputFiles[0].text;
const m = { exports: {} };
new Function('module', 'exports', 'require', kod)(m, m.exports, x => (/^\.\//.test(x) || x === 'electron' ? {} : Module.createRequire(__filename)(x)));
const { vyhodnotPpl, skriptPpl, datum } = m.exports;
let bad = 0;
const ok = (co, p, d) => { if (!p) bad++; console.log(`  ${p ? '✓' : '✗'} ${co}${p ? '' : `   ${JSON.stringify(d)}`}`); };
const TED = new Date(2027, 0, 1, 18, 0).getTime();
const v = (radky, data = []) => vyhodnotPpl({ radky, data: data.map(x => JSON.stringify(x)), nenalezeno: false }, TED);

(async () => {
  console.log('\nPPL z webu — vyhodnocení');
  ok('datum bez roku přes Silvestra je loni', new Date(datum('30. 12. 14:20', TED)).getFullYear() === 2026);
  ok('slovní datum', new Date(datum('31. prosince 2026 v 9:05', TED)).getMonth() === 11 && new Date(datum('3. července 2026', TED)).getMonth() === 6 && new Date(datum('3. června 2026', TED)).getMonth() === 5);
  let s = v(['Datum a čas', 'Stav zásilky', '29. 12. 2026 17:02', 'Zásilka převzata od odesílatele', '31. 12. 2026 08:11', 'Zásilka je na cestě k doručení']);
  ok('tabulka datum / stav, nejnovější dole', s?.faze === 'transit' && /na cestě/.test(s.text), s);
  s = v(['Zásilka doručena', '31. prosince', '12:40', 'Zásilka naložena k rozvozu', '31. prosince', '07:15']);
  ok('časová osa: hláška nad datem, čas zvlášť', s?.faze === 'delivered' && new Date(s.kdy).getHours() === 12, s);
  s = v(['Předpokládané doručení', '1. 1. 2027', 'Zásilka převzata od odesílatele', '30. 12. 2026 18:00', 'Změnit doručení']);
  ok('předpokládané doručení není doručeno', s?.faze === 'transit', s);
  s = v(['Zásilka byla doručena na výdejní místo', '31. 12. 2026 10:00']);
  ok('na výdejním místě = k vyzvednutí', s?.faze === 'ready', s);
  s = v(['Zásilka čeká na vyzvednutí', '31. 12. 2026 10:00']);
  ok('čeká na vyzvednutí = k vyzvednutí', s?.faze === 'ready', s);
  s = v([], [{ shipment: { number: '4', events: [{ eventDate: '2026-12-30T10:00:00', name: 'Převzato od odesílatele' }, { eventDate: '2026-12-31T11:30:00+01:00', code: 'DLV', name: 'Doručeno' }], estimatedDelivery: '2027-01-02T10:00:00' } }]);
  ok('data, která si stránka stáhla', s?.faze === 'delivered' && s.text === 'Doručeno', s);
  ok('ovládání stránky se za stav nepovažuje', v(['Změnit doručení', 'Vrátit', 'Vyzvednutí zásilky']) === null);
  ok('souhrn bez data', v(['Vaše zásilka je na cestě'])?.faze === 'transit');

  let chromium = null;
  try { chromium = require('playwright').chromium; } catch { try { chromium = require('playwright-core').chromium; } catch { /* bez prohlížeče */ } }
  if (chromium) {
    console.log('\nPPL z webu — skript v prohlížeči');
    const cislo = '12345678901';
    const stranka = (vysledek, jak) => `<html><body><h1>Flexibilní doručování ve vašich rukou</h1>
      <div><label for="q">Vyhledejte cokoliv</label><input id="q"></div>
      <div id="box"><label for="z">Vyhledat zásilku</label><input id="z" placeholder="Zadejte číslo zásilky nebo SmartPIN"><button id="b">Vyhledat zásilku</button></div>
      <button>Změnit doručení</button><p>${'Balík si můžete nechat doručit na adresu. '.repeat(8)}</p>
      <script>let hodnota='';const z=document.getElementById('z');z.addEventListener('input',()=>{hodnota=z.value});
      const hledej=async()=>{ if(!hodnota) return; ${jak === 'api' ? `await fetch('/api/track',{method:'POST',body:JSON.stringify({n:hodnota})}).then(r=>r.json());` : ''}
        setTimeout(()=>{const d=document.createElement('div');${jak === 'stin' ? `d.attachShadow({mode:'open'}).innerHTML=` : 'd.innerHTML='}${JSON.stringify(vysledek)};document.body.append(d)},600)};
      ${jak === 'enter' ? `z.addEventListener('keydown',e=>{if(e.key==='Enter')hledej()})` : `document.getElementById('b').onclick=hledej`}</script></body></html>`;
    const b = await chromium.launch({ args: ['--no-sandbox'] });
    const zkus = async (vysledek, jak = '') => {
      const p = await b.newPage();
      await p.route('**/*', r => (/api\/track/.test(r.request().url())
        ? r.fulfill({ contentType: 'application/json', body: JSON.stringify({ parcel: cislo, history: [{ date: '2026-12-31T11:30:00', description: 'Zásilka doručena' }] }) })
        : r.fulfill({ contentType: 'text/html; charset=utf-8', body: stranka(vysledek, jak) })));
      await p.goto(`https://www.ppl.cz/?form=track-and-trace&shipmentId=${cislo}`);
      const konec = Date.now() + 30_000; let out = '';
      while (!out && Date.now() < konec) { await p.waitForTimeout(300); out = await p.evaluate(skriptPpl(cislo)).catch(() => ''); }
      await p.close();
      return out ? JSON.parse(out) : null;
    };
    const tab = '<table><tr><td>29. 12. 2026 17:02</td><td>Zásilka převzata</td></tr><tr><td>31. 12. 2026 08:11</td><td>Zásilka doručena</td></tr></table>';
    let o = await zkus(tab);
    ok('číslo se vyhledá a výpis se přečte', o && vyhodnotPpl(o, TED)?.faze === 'delivered', o);
    o = await zkus(tab, 'enter');
    ok('i když tlačítko nic nedělá a zabere jen Enter', o && vyhodnotPpl(o, TED)?.faze === 'delivered', o);
    o = await zkus(tab, 'stin');
    ok('i výpis schovaný v samostatné komponentě', o && vyhodnotPpl(o, TED)?.faze === 'delivered', o);
    o = await zkus('<p>Hotovo</p>', 'api');
    ok('i jen z dat, která si stránka stáhla', o && vyhodnotPpl(o, TED)?.faze === 'delivered', o);
    o = await zkus('<div role="alert">Zásilku se nepodařilo najít. Zkontrolujte číslo zásilky.</div>');
    ok('neznámé číslo se pozná', o?.nenalezeno === true && vyhodnotPpl(o, TED) === null, o);
    await b.close();
  } else console.log('  (prohlížeč tu není — skript se nespustil)');
  console.log(bad ? `\n✗ ${bad} nesedí` : '\n✓ PPL z webu sedí');
  process.exit(bad ? 1 : 0);
})();
