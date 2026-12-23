/**
 * Přiřazení štítků z dávky k objednávkám (23. 12.).
 *
 * Administrace PPL a Podání Online vrátí štítky celé dávky v jednom PDF.
 * Který je čí, se pozná z textu — a kde si aplikace jistá není, nepřiřadí
 * nic: špatný štítek na balíku je horší než žádný.
 */
const path = require('path');
const { DIST } = require('./ptrans/harness.cjs');
const { prirad, skore } = require(path.join(DIST, 'stitky.js')).__test;

let failed = 0;
function check(label, got, want) {
  const ok = JSON.stringify(got) === JSON.stringify(want);
  if (!ok) failed++;
  console.log(`  ${ok ? '✓' : '✗'} ${label}`);
  if (!ok) { console.log('      čekáno:', JSON.stringify(want)); console.log('      dostal:', JSON.stringify(got)); }
}

console.log('\nštítky k objednávkám:\n');

const jana = { code: '024100', name: 'Jana Nováková', zip: '110 00', street: 'Dlouhá 12', city: 'Praha', phone: '+420777123456' };
const petr = { code: '024200', name: 'Petr Malý', zip: '602 00', street: 'Kounicova 5', city: 'Brno', phone: '+420605111222' };
const jana2 = { code: '024300', name: 'Jana Nováková', zip: '110 00', street: 'Dlouhá 12', city: 'Praha', phone: '+420777123456' };

check('podle čísla objednávky', prirad([{ text: 'PPL Ref: 024200 ...' }, { text: 'Ref 024100' }], [jana, petr]), ['024200', '024100']);
check('bez diakritiky na štítku', prirad([{ text: 'JANA NOVAKOVA DLOUHA 12 110 00 PRAHA' }], [jana, petr]), ['024100']);
check('VS bez vodicích nul (Balíkovna)', skore('VS 24100', jana) >= 8, true);
check('číslo uvnitř delšího čísla se nepočítá', skore('Zásilka 40240100771', jana), 0);
check('jen PSČ nestačí', prirad([{ text: 'nějaký text 110 00' }], [jana]), [null]);
check('dvě objednávky téhož člověka bez čísla: nehádat', prirad([{ text: 'Jana Novakova 110 00 Praha' }], [jana, jana2]), [null]);
check('s číslem objednávky už jde', prirad([{ text: 'Jana Novakova 110 00 Ref 024300' }], [jana, jana2]), ['024300']);
check('víc balíků jedné zásilky: oba štítky jí', prirad([{ text: 'Petr Maly 602 00 1/2' }, { text: 'Petr Maly 602 00 2/2' }], [jana, petr]), ['024200', '024200']);
check('cizí štítek zůstane bez páru', prirad([{ text: 'Karel Novy 500 03' }, { text: 'Ref 024100' }], [jana, petr]), [null, '024100']);
check('štítek bez textu (obrázek) bez páru', prirad([{ text: '' }], [jana]), [null]);

console.log(failed === 0 ? '\n✓ přiřazení štítků sedí\n' : `\n${failed} nesedí\n`);
process.exit(failed === 0 ? 0 : 1);
