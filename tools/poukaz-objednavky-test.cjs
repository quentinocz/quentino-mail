/**
 * Poukaz koupený v e-shopu: poznání položky, hodnoty a šablony, doplnění textu.
 *
 *   npx tsc -p tsconfig.main.json --outDir dist/ptdist
 *   node tools/poukaz-objednavky-test.cjs
 */
const path = require('path');
const { DIST } = require('./ptrans/harness.cjs');
const p = require(path.join(DIST, 'poukazObjednavky.js'));

let bad = 0;
const ok = (label, cond, note = '') => { if (!cond) bad++; console.log(`  ${cond ? '✓' : '✗'} ${label}${cond ? '' : `   ${note}`}`); };

console.log('poukaz v objednávce:\n');
ok('dárkový poukaz se pozná', p.jePoukaz('Dárkový poukaz 1 000 Kč', 'POUKAZ1000', '1 000 Kč'));
ok('slovenský darčekový poukaz se pozná', p.jePoukaz('Darčekový poukaz 50 €', '', '50,00 €'));
ok('gift card se pozná', p.jePoukaz('Gift card €40'));
ok('dárkové balení není poukaz', !p.jePoukaz('Dárkové balení', 'BALENI', '49 Kč'));
ok('darčekové balenie není poukaz', !p.jePoukaz('Darčekové balenie', '', '2 €'));
ok('uplatněný poukaz (záporná cena) není koupený poukaz', !p.jePoukaz('Dárkový poukaz QX12', '', '-500 Kč'));
ok('slevový kupón není koupený poukaz', !p.jePoukaz('Slevový kupón poukaz', '', '100 Kč'));

const h = (t) => JSON.stringify(p.hodnotaZNazvu(t));
ok('1 000 Kč', h('Dárkový poukaz 1 000 Kč') === JSON.stringify({ hodnota: '1000', jednotka: 'CZK' }), h('Dárkový poukaz 1 000 Kč'));
ok('50 €', h('Darčekový poukaz 50 €') === JSON.stringify({ hodnota: '50', jednotka: 'EUR' }), h('Darčekový poukaz 50 €'));
ok('€40', h('Gift card €40') === JSON.stringify({ hodnota: '40', jednotka: 'EUR' }), h('Gift card €40'));
ok('1.500,00 Kč', h('Poukaz 1.500,00 Kč') === JSON.stringify({ hodnota: '1500', jednotka: 'CZK' }), h('Poukaz 1.500,00 Kč'));
ok('bez hodnoty v názvu → null', p.hodnotaZNazvu('Dárkový poukaz') === null);

const T = (id, value, unit, lang, free = 5, mode = 'unique') => ({ id, name: id, value, unit, lang, codeMode: mode, codesFree: free, fixedCode: '' });
const sablony = [T('cz500', '500', 'CZK', 'cz'), T('cz1000', '1000', 'CZK', 'cz', 0), T('cz1000b', '1000', 'CZK', 'cz', 3), T('sk50', '50', 'EUR', 'sk'), T('en50', '50', 'EUR', 'en')];
ok('šablona se stejnou hodnotou a jazykem', p.najdiSablonu(sablony, '500', 'CZK', 'cz')?.id === 'cz500');
ok('přednost má šablona s volnými kódy', p.najdiSablonu(sablony, '1000', 'CZK', 'cz')?.id === 'cz1000b');
ok('50 € na .sk → slovenská šablona', p.najdiSablonu(sablony, '50', 'EUR', 'sk')?.id === 'sk50');
ok('50 € na .com → anglická', p.najdiSablonu(sablony, '50', 'EUR', 'en')?.id === 'en50');
ok('jiná hodnota → žádná šablona', p.najdiSablonu(sablony, '700', 'CZK', 'cz') === null);

ok('text se doplní, neznámá značka zůstane',
  p.doplnText('Dobrý den{jmeno_carka}, kód {kody}, {neznam}', { jmeno_carka: ', Jano', kody: 'Q1' }) === 'Dobrý den, Jano, kód Q1, {neznam}');

console.log(bad ? `\n✗ ${bad} chyb` : '\n✓ poukaz z objednávky sedí');
process.exit(bad ? 1 : 0);
