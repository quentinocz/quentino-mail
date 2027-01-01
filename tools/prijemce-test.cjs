/**
 * Komu odpovědět na e-mail s objednávkou. Patrik (1. 1. 2027): „kliknutím
 * na odpovědět na mail s objednávkou se dá do příjemce info@quentino.cz…
 * měl by se dát zákazník".
 */
const path = require('path');
const { buildSync } = require('esbuild');
const R = path.join(__dirname, '../src/renderer/src');
const kod = buildSync({ entryPoints: [path.join(R, 'prijemce.ts')], bundle: true, write: false, format: 'cjs', external: ['./api'] }).outputFiles[0].text;
let karta = null; let feed = null;
const m = { exports: {} };
new Function('module', 'exports', 'require', kod)(m, m.exports, () => ({ api: { orders: { card: async () => karta, byCode: async () => feed } } }));
const { odNas, zakaznikZpravy } = m.exports;
const nase = ['info@quentino.cz', 'velkoobchod@wearquentino.com', 'petr@gmail.com'];
const zprava = (o = {}) => ({ id: 1, fromAddr: 'info@quentino.cz', toAddr: 'info@quentino.cz', bodyText: '', bodyHtml: '', replyTarget: { address: 'info@quentino.cz' }, ...o });
let bad = 0;
const ok = (co, je, ma) => { if (je !== ma) bad++; console.log(`  ${je === ma ? '✓' : '✗'} ${co}${je === ma ? '' : `   ${je} místo ${ma}`}`); };
(async () => {
  console.log('\nkomu odpovědět');
  ok('běžná zpráva se neřeší', odNas(zprava({ fromAddr: 'jana@seznam.cz', replyTarget: { address: 'jana@seznam.cz' } }), nase), false);
  const petra = o => zprava({ fromAddr: 'petra@quentino.cz', replyTarget: { address: 'petra@quentino.cz' }, subject: 'Oběd', ...o });
  ok('kolegyni se odpoví kolegyni, i když je v kopii někdo cizí', await zakaznikZpravy(petra({ toAddr: 'info@quentino.cz, jan@firma.cz' }), nase), '');
  ok('přeposlaná objednávka od kolegyně se zákazníkovi nepošle', odNas(petra({ subject: 'Fwd: Objednávka 1' }), nase), false);
  karta = { customerEmail: 'jana@seznam.cz', orderNumber: '1' };
  ok('potvrzení z obchod@ jde zákazníkovi', await zakaznikZpravy(zprava({ fromAddr: 'obchod@quentino.cz', replyTarget: { address: 'obchod@quentino.cz' }, subject: 'Potvrzení objednávky' }), nase), 'jana@seznam.cz');
  karta = null;
  ok('potvrzení od nás ano', odNas(zprava(), nase), true);
  ok('robot e-shopu ano', odNas(zprava({ fromAddr: 'noreply@upgates.com', replyTarget: { address: 'noreply@upgates.com' } }), nase), true);
  ok('potvrzení poslané zákazníkovi', await zakaznikZpravy(zprava({ toAddr: 'Jana <Jana@seznam.cz>' }), nase), 'jana@seznam.cz');
  ok('soukromá schránka na gmailu nezakáže zákazníky z gmailu', await zakaznikZpravy(zprava({ toAddr: 'adam@gmail.com' }), nase), 'adam@gmail.com');
  karta = { customerEmail: 'info@quentino.cz', orderNumber: '024347' }; feed = { email: 'drixler@gmail.com' };
  ok('kopie pro nás: zákazník z feedu objednávek', await zakaznikZpravy(zprava(), nase), 'drixler@gmail.com');
  feed = null;
  ok('nebo z textu, ne z patičky', await zakaznikZpravy(zprava({ bodyText: 'Kontakt: info@quentino.cz\nE-mail: eva@post.cz' }), nase), 'eva@post.cz');
  karta = null;
  ok('co objednávka není, se nehádá', await zakaznikZpravy(zprava({ bodyText: 'napiš na eva@post.cz' }), nase), '');
  console.log(bad ? `\n${bad} nesedí` : '\n✓ příjemce sedí');
  process.exit(bad ? 1 : 0);
})();
