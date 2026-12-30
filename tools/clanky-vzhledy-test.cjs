/**
 * Vzhledy z kabiny v článcích (30. 12.): návrh vzhledů z produktů článku,
 * zápis pro kabinu, karta do článku a karty po napsání / po překladu.
 *
 * Zápis se tu čte čtečkou aplikace (vzhledZTextu); jak ho přečte skutečná
 * kabina na e-shopu, zkouší preview-okna (zavaděč, klik na kartu, náhled
 * ze sdíleného odkazu a obrázek modelu).
 */
const path = require('path');
const { DIST } = require('./ptrans/harness.cjs');
const V = require(path.join(DIST, 'articles/vzhledy.js'));
const zk = require(path.join(DIST, '../shared/zkusebna.js'));
const { normalizujVzhledy, normalizeBrief } = require(path.join(DIST, 'articles/store.js'));

let failed = 0;
function check(label, got, want) {
  const ok = JSON.stringify(got) === JSON.stringify(want);
  if (!ok) failed++;
  console.log(`  ${ok ? '✓' : '✗'} ${label}`);
  if (!ok) { console.log('      čekáno:', JSON.stringify(want)); console.log('      dostal:', JSON.stringify(got)); }
}
const ok = (label, v, pozn = '') => { if (!v) failed++; console.log(`  ${v ? '✓' : '✗'} ${label}${pozn && !v ? `  (${pozn})` : ''}`); };

/* Produkty jako z proKabinu / extraProKabinu (výřez stejných polí jako preview-okna) */
const P = (o) => ({ obrazek: '', url: '', cena: '', cenaCislo: 0, vzorek: '', velikosti: false, skladem: true, ...o });
const produkty = [
  P({ kod: 'PMQL14', nazev: 'Pánský motýlek béžový matný', typ: 'kravata', varianta: 'motylek', hex: '#c8b89a' }),
  P({ kod: 'PKSL14', nazev: 'Kapesníček béžový matný', typ: 'kapesnicek', varianta: 'spicka', hex: '#c9b99b' }),
  P({ kod: 'KRA1', nazev: 'Kravata burgundská', typ: 'kravata', varianta: 'kravata', hex: '#5b1d26', sou: ['KAP1'] }),
  P({ kod: 'KAP1', nazev: 'Kapesníček bílý', typ: 'kapesnicek', varianta: 'spicka', hex: '#f6f6f4' }),
  P({ kod: 'KSA1', nazev: 'Kšandy hnědé', typ: 'ksandy', varianta: 'uzke', hex: '#5a4231' }),
  P({ kod: 'SADA1', nazev: 'Sada kšandy a motýl vínová', typ: 'ksandy', varianta: 'uzke', hex: '#1b1b1d',
    casti: [{ typ: 'kravata', varianta: 'motylek', hex: '#7a1f2b', vzorek: '' }] }),
  P({ kod: 'KSA-D', nazev: 'Dětské kšandy modré', typ: 'ksandy', varianta: 'uzke', hex: '#2c4a7c', proVek: ['dite', 'kojenec'] }),
  P({ kod: 'DMOT', nazev: 'Dětský motýlek modrý', typ: 'kravata', varianta: 'motylek-detsky', hex: '#2c4a7c' }),
  P({ kod: 'TASKM9', nazev: 'Vínový set pro tátu a syna', typ: 'ksandy', varianta: 'uzke', hex: '#5b1d26', proVek: ['dospely', 'dite'],
    casti: [{ typ: 'kravata', varianta: 'motylek', hex: '#5b1d26', vzorek: '' }],
    dvojice: {
      dospely: { kod: 'PST9', varianta: 'uzke', hex: '#5b1d26', vzorek: '', casti: [{ varianta: 'motylek', hex: '#5b1d26', vzorek: '' }] },
      dite: { kod: 'DST9', varianta: 'uzke', hex: '#4b1520', vzorek: '', casti: [{ varianta: 'motylek-detsky', hex: '#5b1d26', vzorek: '' }] }
    } })
];
const extra = [{ kod: 'MZK1', nazev: 'Burgundské manžetové knoflíčky', url: '', cena: '', cenaCislo: 0, obrazek: '', druh: 'manzetove', hex: '#5d1e28', skladem: true }];
const kusy = new Map([...produkty.map(p => [p.kod, V.kusZProduktu(p)]), ...extra.map(e => [e.kod, V.kusZExtra(e)])]);
const K = (...kody) => kody.map(k => kusy.get(k));

console.log('\nprodukt očima kabiny:\n');
check('druhy pro člověka', ['PMQL14', 'KRA1', 'KSA1', 'SADA1', 'MZK1'].map(k => V.druhKusu(kusy.get(k))),
  ['Motýlek', 'Kravata', 'Kšandy', 'Sada (kšandy + kravata)', 'Manžetové knoflíčky']);
check('místa na modelu: sada dvě, doplněk žádné', [V.mistaKusu(kusy.get('SADA1')), V.mistaKusu(kusy.get('MZK1'))], [['ksandy', 'kravata'], []]);
check('věky: dětský motýlek jen dítě, set táta+syn oba, manžetové jen dospělý',
  [kusy.get('DMOT').veky, kusy.get('TASKM9').veky, kusy.get('MZK1').veky], [['dite'], ['dospely', 'dite'], ['dospely']]);
ok('stejná látka podle kódu a názvu (PMQL14 ~ PKSL14)', V.stejnaLatka(kusy.get('PMQL14'), kusy.get('PKSL14')));
ok('  ale ne jen podle čísla (KRA1 ≠ KAP1)', !V.stejnaLatka(kusy.get('KRA1'), kusy.get('KAP1')));
ok('ladění: motýlek s kapesníčkem ze stejné látky víc než s bílým', V.ladi(kusy.get('PMQL14'), kusy.get('PKSL14')) > V.ladi(kusy.get('PMQL14'), kusy.get('KAP1')));
check('jméno z názvu: bez „Pánský", nejvýš 24 znaků', [V.jmenoZNazvu('Pánský motýlek béžový matný'), V.jmenoZNazvu('Královsky modrý pánský motýlek matný s kapesníčkem')],
  ['Motýlek béžový matný', 'Královsky modrý pánský']);

console.log('\nnávrh vzhledů:\n');
{
  const n = V.navrhni(K('PMQL14', 'PKSL14', 'KRA1', 'KAP1', 'KSA1', 'MZK1'));
  check('dva kusy na krk = dva vzhledy, v pořadí článku', n.map(v => v.kody[0]), ['PMQL14', 'KRA1']);
  check('k motýlku kapesníček ze stejné látky a kšandy', n[0].kody.slice().sort(), ['KSA1', 'PKSL14', 'PMQL14'].sort());
  ok('ke kravatě související bílý kapesníček', n[1].kody.includes('KAP1'));
  check('manžetové knoflíčky k burgundské kravatě (barva)', n.find(v => v.kody.includes('MZK1'))?.kody[0], 'KRA1');
  ok('v žádném vzhledu dva kusy na stejném místě', n.every(v => V.zkontroluj(v, kusy).kolize.length === 0));
  check('jména vzhledů', n.map(v => v.nazev), ['Motýlek béžový matný', 'Kravata burgundská']);
  const sJednimiKsandami = V.navrhni(K('PMQL14', 'KRA1', 'KSA1'));
  check('jedny kšandy ke dvěma kusům na krk: v obou vzhledech', sJednimiKsandami.map(v => v.kody.includes('KSA1')), [true, true]);
}
{
  const n = V.navrhni(K('PMQL14', 'DMOT', 'KSA-D', 'KSA1'));
  const dite = n.find(v => v.kody.includes('DMOT'));
  ok('dětský motýlek má vlastní vzhled s dětskými kšandami', dite && dite.kody.includes('KSA-D') && !dite.kody.includes('KSA1'), JSON.stringify(n));
  ok('a dospělý motýlek dostal dospělé kšandy', n.find(v => v.kody.includes('PMQL14'))?.kody.includes('KSA1'));
  check('  model podle kusů', n.map(v => V.vekVzhledu(v, kusy)).sort(), ['dite', 'dospely']);
}
{
  const n = V.navrhni(K('SADA1', 'PMQL14', 'KAP1'));
  ok('sada se nespojí s dalším motýlkem (zabírá i místo motýlku)', n.every(v => !(v.kody.includes('SADA1') && v.kody.includes('PMQL14'))));
  const bez = V.navrhni(K('KSA1', 'KAP1'));
  check('bez kusu na krk: jeden vzhled se vším', bez.map(v => v.kody), [['KSA1', 'KAP1']]);
  check('prázdný článek: žádný vzhled', V.navrhni([]), []);
}

console.log('\nzápis pro kabinu:\n');
const look = (kody, o = {}) => ({ id: 'v1', nazev: 'Béžová elegance', kody, vek: 'auto', popis: '', ...o });
{
  const z = V.zapisVzhledu(look(['PMQL14', 'PKSL14', 'KSA1', 'MZK1']), kusy);
  const v = zk.vzhledZTextu(z);
  ok('čtečka aplikace zápis přečte', !!v);
  check('dospělý model, výška podle věku', [v.vek, v.telo, v.vyskaCm], ['dospely', 'bezny', 180]);
  check('kulisa (kalhoty, košile, sako, boty) je na modelu', ['kalhoty', 'kosile', 'sako', 'boty'].map(t => !!v.kusy[t]), [true, true, true, true]);
  check('produkty na svých místech s variantou a barvou',
    [v.kusy.kravata.produkt, v.kusy.kravata.varianta, v.kusy.kravata.hex, v.kusy.kapesnicek.produkt, v.kusy.ksandy.produkt, v.kusy.ksandy.pocet],
    ['PMQL14', 'motylek', '#c8b89a', 'PKSL14', 'KSA1', 1]);
  ok('jméno vzhledu zakódované v hlavičce (jako kabina)', z.split('|')[0].split(':')[3] === encodeURIComponent('Béžová elegance'));
  ok('doplněk mimo model jako +KÓD', z.split('|').includes('+MZK1:1'));
  const sada = zk.vzhledZTextu(V.zapisVzhledu(look(['SADA1']), kusy));
  check('sada: hlavní kus a kus sady KÓD~0 s počtem 0', [sada.kusy.ksandy.produkt, sada.kusy.kravata.produkt, sada.kusy.kravata.pocet, sada.kusy.kravata.varianta],
    ['SADA1', 'SADA1~0', 0, 'motylek']);
  const tata = zk.vzhledZTextu(V.zapisVzhledu(look(['TASKM9'], { vek: 'dite' }), kusy));
  check('set táta+syn na dítěti: dětská polovina (varianta, barva)', [tata.vek, tata.kusy.kravata.varianta, tata.kusy.ksandy.hex], ['dite', 'motylek-detsky', '#4b1520']);
  const kolize = V.zapisVzhledu(look(['PMQL14', 'KRA1']), kusy).split('|');
  ok('dva kusy na krk: první na modelu, druhý schovaný (_kravata)', kolize.some(c => c.startsWith('kravata:motylek:') && c.includes(':PMQL14:')) && kolize.some(c => c.startsWith('_kravata:') && c.includes(':KRA1:')));
  check('kontrola to řekne', V.zkontroluj(look(['PMQL14', 'KRA1']), kusy).kolize, [{ misto: 'kravata', kody: ['PMQL14', 'KRA1'] }]);
  const spatne = V.zkontroluj(look(['PMQL14', 'DMOT']), kusy);
  check('dětský kus na dospělém modelu se vynechá a řekne', [spatne.vek, spatne.spatnyVek], ['dospely', ['DMOT']]);
  ok('  a v zápisu není', !V.zapisVzhledu(look(['PMQL14', 'DMOT']), kusy).includes('DMOT'));
  check('neznámý produkt', V.zkontroluj(look(['PMQL14', 'NIC']), kusy).mimoKabinu, ['NIC']);
  check('odkaz na náhled vzhledu na trhu', V.odkazVzhledu('a|b:c', 'https://www.quentino.sk/'), 'https://www.quentino.sk/?kabina=a%7Cb%3Ac&kabina_nahled=1');
}

console.log('\nkarta do článku:\n');
const prod = [{ code: 'PMQL14', title: 'Pánský motýlek béžový matný', url: 'https://www.quentino.cz/p/motylek-bezovy' },
  { code: 'KSA1', title: 'Kšandy hnědé', url: 'https://www.quentino.cz/p/ksandy-hnede' }];
const zapis = V.zapisVzhledu(look(['PMQL14', 'KSA1']), kusy);
const karta = V.kartaVzhledu({ look: look(['PMQL14', 'KSA1']), zapis, lang: 'cz', domena: 'https://www.quentino.cz', produkty: prod, obrazek: 'https://cdn.example/vzhled.jpg' });
ok('ohraničená komentáři s id vzhledu', karta.startsWith('<!--qvzhled:v1-->') && karta.endsWith('<!--/qvzhled-->'));
ok('tlačítko otevře kabinu nad článkem (zavaděč: data-quentino-kabina + vzhled)', /data-quentino-kabina="" data-quentino-vzhled="[^"]+"/.test(karta));
{
  const attr = /data-quentino-vzhled="([^"]+)"/.exec(karta)[1].replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&lt;/g, '<').replace(/&gt;/g, '>');
  check('  a nese přesně zápis vzhledu', attr, zapis);
}
ok('a když editor atributy zahodí, odkaz vede na náhled vzhledu', karta.includes(`href="https://www.quentino.cz/?kabina=${encodeURIComponent(zapis).replace(/&/g, '&amp;')}&amp;kabina_nahled=1"`));
ok('obrázek modelu s alt textem', /<img src="https:\/\/cdn.example\/vzhled.jpg" alt="Vzhled Béžová elegance na modelu"/.test(karta));
ok('kusy s odkazy na produkty', karta.includes('href="https://www.quentino.cz/p/motylek-bezovy"') && karta.includes('>Kšandy hnědé</a>'));
ok('tlačítko česky', karta.includes('Zobrazit vzhled v kabině'));
const bezObr = V.kartaVzhledu({ look: look(['PMQL14']), zapis, lang: 'en', domena: 'https://www.wearquentino.com', produkty: [], obrazek: '' });
ok('bez obrázku karta bez <img>, tlačítko anglicky, odkaz na anglický e-shop',
  !bezObr.includes('<img') && bezObr.includes('See the look in the fitting room') && bezObr.includes('href="https://www.wearquentino.com/?kabina='));
ok('jen inline styly a žádný skript', !/<script|<style|onclick/i.test(karta));

console.log('\nkarty po napsání a po překladu:\n');
{
  const looks = [look(['PMQL14', 'KSA1']), { ...look(['KRA1']), id: 'v2', nazev: 'Burgundská' }];
  const kartaSk = (l, jmeno) => V.kartaVzhledu({ look: l, zapis: 'Z', lang: 'sk', domena: 'https://www.quentino.sk', produkty: [], obrazek: '', jmeno });
  /* Model přeložil jméno a tlačítko, ale nechal českou doménu */
  const prelozeno = '<p>Úvod</p>' + karta.replace('Béžová elegance</strong>', 'Béžová elegancia</strong>').replace('Zobrazit vzhled v kabině', 'Zobraziť vzhľad')
    + '<h2>Časté otázky</h2><p>…</p>';
  const out = V.dorovnejVzhledy(prelozeno, looks, kartaSk);
  ok('karta postavená znovu pro slovenský trh', out.includes('href="https://www.quentino.sk/?kabina=') && !out.includes('quentino.cz/?kabina'));
  ok('přeložené jméno zůstalo', out.includes('>Béžová elegancia</strong>'));
  ok('vzhled, který model vynechal, se vložil před časté otázky', out.indexOf('<!--qvzhled:v2-->') > 0 && out.indexOf('<!--qvzhled:v2-->') < out.indexOf('<h2>Časté otázky'));
  check('každá karta právě jednou', [(out.match(/<!--qvzhled:v1-->/g) || []).length, (out.match(/<!--qvzhled:v2-->/g) || []).length], [1, 1]);
  const bezKomentaru = '<p>A</p>' + karta.replace(/<!--\/?qvzhled[^>]*-->/g, '') + '<p>B</p>';
  const out2 = V.dorovnejVzhledy(bezKomentaru, [looks[0]], kartaSk);
  ok('karta bez komentářů (model je vynechal) se najde podle data-qv', (out2.match(/data-qv="v1"/g) || []).length === 1 && out2.includes('<!--qvzhled:v1-->') && out2.endsWith('<p>B</p>'));
  const smazany = V.dorovnejVzhledy('<p>A</p>' + karta + '<p>B</p>', [], kartaSk, false);
  check('karta smazaného vzhledu zmizí', smazany, '<p>A</p><p>B</p>');
  check('karta se dvakrát (model ji zopakoval) nechá jen jednou', (V.dorovnejVzhledy(karta + '<p>x</p>' + karta, [looks[0]], kartaSk).match(/data-qv="v1"/g) || []).length, 1);
  ok('vnořené divy v kartě: konec bloku se najde správně', V.__test.konecDivu('<div a><div b></div><div c></div></div>X', 0) === '<div a><div b></div><div c></div></div>'.length);
}

console.log('\npokyn pro model a zadání:\n');
{
  const p = V.pokynVzhledy([{ look: { ...look(['PMQL14']), popis: 'letní svatba venku' }, karta: '<!--qvzhled:v1-->K<!--/qvzhled-->', kusy: ['Motýlek béžový'] }], false);
  ok('pokyn nese kartu doslova a k čemu se vzhled hodí', p.includes('POVINNÝ KÓD') && p.includes('<!--qvzhled:v1-->K<!--/qvzhled-->') && p.includes('letní svatba venku'));
  ok('ve zdrojovém jazyce se karta nemění, v překladu smí jen jméno',
    p.includes('Kartu neměň') && V.pokynVzhledy([{ look: look(['PMQL14']), karta: 'K', kusy: [] }], true).includes('qv-nazev'));
  check('bez vzhledů žádný pokyn', V.pokynVzhledy([], false), '');
  const n = normalizujVzhledy([{ id: 'x', nazev: '<b>Velmi dlouhé jméno vzhledu, které nepůjde</b>', kody: ['A', 'A', 'B', ''], vek: 'nic' }, 'nesmysl']);
  check('zadání: jméno bez značek do 24 znaků, kódy bez duplicit, neznámý věk = auto',
    [n[0].nazev, n[0].kody, n[0].vek, n.length], ['Velmi dlouhé jméno vzhle', ['A', 'B'], 'auto', 2]);
  const b = normalizeBrief({ products: ['A'] });
  check('starší článek: prázdné vzhledy, vkládat zapnuté', [b.looks, b.includeLooks], [[], true]);
}

/*
 * Psaní a překlad článku se vzhledy — skutečné generateArticle a
 * translateArticle, jen model a data kabiny jsou zástupné. Model kartu
 * vloží, jak ji dostal; v překladu přeloží jméno i tlačítko, ale nechá
 * českou doménu — aplikace musí kartu postavit znovu pro slovenský trh.
 */
(async () => {
  console.log('\npsaní a překlad článku se vzhledy:\n');
  const { db } = require('./ptrans/harness.cjs');
  const store = require(path.join(DIST, 'articles/store.js'));
  db.exec(store.SCHEMA);
  db.prepare("INSERT OR REPLACE INTO ptrans_products (code, title, url, image, stock) VALUES ('SADA1','Sada kšandy a motýl vínová','sada-ksandy-motyl','',3), ('KAP1','Kapesníček bílý','kapesnicek-bily','',8)").run();
  const stub = (file, exports) => { const pth = require.resolve(path.join(DIST, file)); require.cache[pth] = { id: pth, filename: pth, loaded: true, exports }; };
  const kusyG = new Map([
    ['SADA1', V.kusZProduktu(P({ kod: 'SADA1', nazev: 'Sada kšandy a motýl vínová', typ: 'ksandy', varianta: 'uzke', hex: '#1b1b1d', casti: [{ typ: 'kravata', varianta: 'motylek', hex: '#7a1f2b', vzorek: '' }] }))],
    ['KAP1', V.kusZProduktu(P({ kod: 'KAP1', nazev: 'Kapesníček bílý', typ: 'kapesnicek', varianta: 'spicka', hex: '#f6f6f4' }))]
  ]);
  const lookG = { id: 'g1', nazev: 'Vínová svatba', kody: ['SADA1', 'KAP1'], vek: 'auto', popis: 'svatba v létě' };
  const zapisG = V.zapisVzhledu(lookG, kusyG);
  let nahrano = 0;
  stub('articles/vzhledyData.js', {
    kabinaKusy: () => ({ kusy: kusyG, info: [] }),
    /* Jako by se obrázek nakreslil a nahrál na e-shop */
    pripravObrazky: async (brief) => { nahrano++; return { looks: brief.looks.map(l => ({ ...l, obrazek: { text: zapisG, url: 'https://cdn.quentino.cz/vzhled-g1.jpg' } })), zmeneno: true, poznamka: '' }; }
  });
  const prompty = [];
  stub('ai.js', {
    ask: async () => '',
    askLong: async (_m, system, user) => {
      prompty.push({ system, user });
      const karta = /<!--qvzhled:g1-->[\s\S]*?<!--\/qvzhled-->/.exec(user)?.[0] ?? '';
      if (/Cílový jazyk: SK/.test(user)) {
        const long = /<<<LONG>>>\n([\s\S]*?)\n<<<SEO_TITLE>>>/.exec(user)[1]
          .replace('>Vínová svatba</strong>', '>Vínová svadba</strong>').replace('Zobrazit vzhled v kabině', 'Zobraziť vzhľad v kabíne')
          .replace('Úvod článku', 'Úvod článku SK');
        return `<<<TITLE>>>\nAko zladiť doplnky\n<<<SHORT>>>\nKrátko\n<<<LONG>>>\n${long}\n<<<SEO_TITLE>>>\nT\n<<<SEO_DESC>>>\nD\n<<<SLUG>>>\nako\n<<<SEO_URL>>>\nako\n<<<END>>>`;
      }
      if (/Jazyk obsahu: CZ/.test(user)) {
        const slova = Array.from({ length: 140 }, (_, i) => `slovo${i}`).join(' ');
        return `<<<TITLE>>>\nJak sladit doplňky na svatbu\n<<<SLUG>>>\njak-sladit\n<<<SHORT>>>\nKrátce\n<<<LONG>>>\n<p>Úvod článku ${slova}</p><p>Vínová sada s bílým kapesníčkem:</p>${karta}<h2>Časté otázky</h2><p>Odpověď.</p>\n<<<SEO_TITLE>>>\nT\n<<<SEO_DESC>>>\nD\n<<<SEO_URL>>>\njak-sladit\n<<<END>>>`;
      }
      return '';
    }
  });
  /* Nastavení aplikace (značka, účty) tu není — jen to, co psaní čte */
  stub('settings.js', { ...require(path.join(DIST, 'settings.js')), getSettings: () => ({ brandContext: '' }) });
  store.saveArticleSettings({ researchTerms: false });
  const gen = require(path.join(DIST, 'articles/generate.js'));
  const r = await gen.generateArticle({ topic: 'Doplňky na svatbu', langs: ['cz'], wordCount: 160,
    brief: { products: ['SADA1', 'KAP1'], looks: [lookG], includeLooks: true } });
  const cl = store.getArticle(r.id);
  const pis = prompty.find(p => /Jazyk obsahu: CZ/.test(p.user));
  ok('před psaním se připravil obrázek vzhledu a uložil k zadání', nahrano === 1 && cl.brief.looks[0].obrazek?.url === 'https://cdn.quentino.cz/vzhled-g1.jpg');
  ok('pokyn pro model nese kartu s obrázkem, kusy a k čemu se vzhled hodí',
    !!pis && /VZHLEDY V KABINĚ/.test(pis.user) && pis.user.includes('https://cdn.quentino.cz/vzhled-g1.jpg') && /svatba v létě/.test(pis.user) && /Sada kšandy a motýl vínová \+ Kapesníček bílý/.test(pis.user));
  const cz = cl.versions.find(v => v.lang === 'cz');
  ok('v uloženém článku je karta jednou, s českým tlačítkem a odkazem na kabinu', (cz.long.match(/data-qv="g1"/g) || []).length === 1
    && cz.long.includes('Zobrazit vzhled v kabině') && cz.long.includes('https://www.quentino.cz/?kabina='));
  ok('  a kusy v kartě vedou na produkty v češtině', cz.long.includes('href="https://www.quentino.cz/p/sada-ksandy-motyl"'));

  const t = await gen.translateArticle(r.id, ['sk']);
  const sk = store.getArticle(r.id).versions.find(v => v.lang === 'sk');
  ok('překlad proběhl', t.langs.includes('sk') && !!sk?.long, JSON.stringify(t.errors));
  ok('slovenská karta: odkaz na quentino.sk, tlačítko slovensky, přeložené jméno',
    !!sk && sk.long.includes('https://www.quentino.sk/?kabina=') && !sk.long.includes('quentino.cz/?kabina=')
    && sk.long.includes('Zobraziť vzhľad v kabínke') && sk.long.includes('>Vínová svadba</strong>'));
  ok('  a zápis vzhledu v tlačítku je tentýž (kabina na SK ho otevře stejně)', !!sk && sk.long.includes(`data-quentino-vzhled="${zapisG.replace(/&/g, '&amp;').replace(/"/g, '&quot;')}"`));
  const preklad = prompty.find(p => /Cílový jazyk: SK/.test(p.user));
  ok('překladač má zakázáno sahat na komentáře (podle nich se karta najde)', !!preklad && /komentáře/.test(preklad.system));

  /* Vzhledy vypnuté: karty z textu zmizí při dalším psaní */
  store.saveArticle({ id: r.id, brief: { ...store.getArticle(r.id).brief, includeLooks: false } });
  await gen.generateArticle({ articleId: r.id, topic: 'Doplňky na svatbu', langs: ['cz'], wordCount: 160, force: true,
    brief: { ...store.getArticle(r.id).brief, includeLooks: false } });
  const bez = store.getArticle(r.id).versions.find(v => v.lang === 'cz');
  ok('vypnuté vzhledy: v pokynu nejsou a karta v textu není', !/VZHLEDY V KABINĚ/.test(prompty[prompty.length - 1].user) && !bez.long.includes('data-qv='));

  console.log(failed ? `\n✗ ${failed} nesedí\n` : '\n✓ vzhledy v článcích sedí\n');
  process.exit(failed ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
