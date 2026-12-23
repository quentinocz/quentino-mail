/**
 * Rozpoznání dopravců (23. 12.).
 *
 * Patrik: „někteří zahraniční jsou vlastně zásilkovna, někteří třeba
 * balíkovo je zase ppl.. musí poznat co je co". Pořadí: ruční přiřazení,
 * typ dopravy z Upgates, název (vlastní vzor z nastavení, vestavěná slova).
 */
const path = require('path');
const { db, DIST } = require('./ptrans/harness.cjs');
const d = require(path.join(DIST, 'dopravci.js'));
const { setSetting } = require(path.join(DIST, 'db.js'));

let failed = 0;
function check(label, got, want) {
  const ok = JSON.stringify(got) === JSON.stringify(want);
  if (!ok) failed++;
  console.log(`  ${ok ? '✓' : '✗'} ${label}`);
  if (!ok) { console.log('      čekáno:', JSON.stringify(want)); console.log('      dostal:', JSON.stringify(got)); }
}

console.log('\nrozpoznání dopravců:\n');

check('podle názvu', ['Zásilkovna Z-Box', 'Packeta Home', 'PPL ParcelBox', 'Balíkovo', 'Balíkovna', 'Na poštu']
  .map(d.dopravceDopravy), ['zasilkovna', 'zasilkovna', 'ppl', 'ppl', 'balikovna', null]);
check('„balíkovo" není „balíkovna" a naopak', [d.dopravceDopravy('Výdejní místo Balíkovo (SK)'), d.dopravceDopravy('Do Balíkovny')], ['ppl', 'balikovna']);
check('PPL jen jako slovo', d.dopravceDopravy('Shoppler doprava'), null);

/* Typ dopravy z Upgates má přednost před názvem */
setSetting('upgatesDopravy', JSON.stringify({ at: new Date().toISOString(), dopravy: [
  { code: 'sk-adresa', type: 'zasilkovna', nazvy: ['Doručení na adresu – Slovensko', 'Doručenie na adresu'] },
  { code: 'balikovo', type: 'sps', nazvy: ['Balíkovo'] }
] }));
check('typ z Upgates (i název v jiném jazyce)', [d.dopravceDopravy('Doručení na adresu – Slovensko'), d.dopravceDopravy('doručenie  na adresu')], ['zasilkovna', 'zasilkovna']);
check('neznámý typ z Upgates (SPS) → rozhodne název', d.rozpoznej('Balíkovo'), { dopravce: 'ppl', zdroj: 'nazev', prirazeni: null });

/* Ruční přiřazení má přednost před vším */
d.ulozPrirazeni('Balíkovo', { dopravce: 'zasilkovna', zpusob: 'vydejnaDopravce', carrierId: 'ID 4017', carrierNazev: 'SK SPS' });
check('ruční přiřazení vyhrává, ID jen číslice', d.rozpoznej('Balíkovo'),
  { dopravce: 'zasilkovna', zdroj: 'rucne', prirazeni: { dopravce: 'zasilkovna', zpusob: 'vydejnaDopravce', carrierId: '4017', carrierNazev: 'SK SPS' } });
d.ulozPrirazeni('Osobní odběr', { dopravce: 'jiny' });
check('„jiný" = bez dopravce, ale přiřazené', [d.rozpoznej('Osobní odběr').dopravce, d.rozpoznej('Osobní odběr').zdroj], [null, 'rucne']);
d.ulozPrirazeni('Balíkovo', null);
check('zrušení vrátí návrh', d.dopravceDopravy('Balíkovo'), 'ppl');

/* Vlastní vzor z nastavení dopravce */
setSetting('pplSetup', JSON.stringify({ carrier: 'PPL|Kurýr na adresu' }));
check('vlastní vzor z nastavení PPL', d.dopravceDopravy('Kurýr na adresu'), 'ppl');

/* Seznam pro okno Dopravci: z objednávek i z Upgates */
db.exec(`CREATE TABLE IF NOT EXISTS shop_orders (code TEXT, market TEXT DEFAULT 'cz', shipment TEXT DEFAULT '', pickup_id TEXT DEFAULT '', created_at TEXT DEFAULT '')`);
const ins = db.prepare('INSERT INTO shop_orders (code, market, shipment, pickup_id) VALUES (?,?,?,?)');
ins.run('1', 'cz', 'Zásilkovna Z-Box', '123'); ins.run('2', 'cz', 'Zásilkovna Z-Box', '124'); ins.run('3', 'sk', 'Doručenie na adresu', '');
ins.run('4', 'cz', 'Osobní odběr', '');
const s = d.seznam();
const z = s.find(r => r.nazev === 'Zásilkovna Z-Box');
check('seznam: počty a výdejní místa', [z.pocet, z.sMistem, z.navrh.dopravce], [2, 2, 'zasilkovna']);
check('seznam: ruční přiřazení je u řádku', s.find(r => r.nazev === 'Osobní odběr').prirazeni, { dopravce: 'jiny' });
check('seznam: doprava z Upgates bez objednávek taky', s.some(r => r.nazev === 'Balíkovo' && r.pocet === 0), true);
check('jazykové verze téže dopravy jen jednou', s.filter(r => /na adresu/i.test(r.nazev)).length, 1);

console.log(failed === 0 ? '\n✓ rozpoznání dopravců sedí\n' : `\n${failed} nesedí\n`);
process.exit(failed === 0 ? 0 : 1);
