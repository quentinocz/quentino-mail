/**
 * Zkouška psaní článků — bez volání modelu.
 *
 * Zkouší se to, co rozhoduje o **ceně a o tom, jestli článek dává smysl**,
 * a co se okem nepozná:
 *
 *  1. strop odpovědi odvozený od zadané délky — bez něj se šestisetslový
 *     článek rozmáchl na několikanásobek a druhý průchod ho zase zkracoval,
 *  2. meze, za kterými se délka opravuje,
 *  3. zásoba u produktů do článku — odkaz na vyprodaný kus posílá čtenáře
 *     na stránku, kde si nic nekoupí,
 *  4. dohledání slovenské a anglické adresy odkazu z české.
 */
const path = require('path');
const { db, DIST } = require('./ptrans/harness.cjs');

let failed = 0;
function check(label, got, want) {
  const ok = JSON.stringify(got) === JSON.stringify(want);
  if (!ok) failed++;
  console.log(`  ${ok ? '✓' : '✗'} ${label}`);
  if (!ok) { console.log('      čekáno:', JSON.stringify(want)); console.log('      dostal:', JSON.stringify(got)); }
}
function ok(label, value, note = '') {
  check(label + (value || !note ? '' : ` (${note})`), !!value, true);
}

const secPath = require.resolve(path.join(DIST, 'secure.js'));
require.cache[secPath] = { id: secPath, filename: secPath, loaded: true, exports: {
  encrypt: v => v, decrypt: v => v
} };

const schema = require(path.join(DIST, 'articles/schema.js'));
db.exec(schema.SCHEMA);
for (const alter of schema.ALTERS ?? []) { try { db.exec(alter); } catch { /* už je */ } }

const generate = require(path.join(DIST, 'articles/generate.js'));
const store = require(path.join(DIST, 'articles/store.js'));
const urlmap = require(path.join(DIST, 'articles/urlmap.js'));
const { __test } = generate;

console.log('\npsaní článků:\n');

/* ---------- strop odpovědi ---------- */

/*
 * Šestnáct tisíc tokenů je místo asi na deset tisíc slov — u krátkého
 * článku tedy nedrží vůbec nic. Strop podle zadání zabrání rozmáchnutí
 * dřív, než vznikne, a ušetří druhý průchod, který to zkracuje.
 */
check('krátký článek má nižší strop', __test.tokenCeiling(600), 6900);
check('delší článek dostane víc místa', __test.tokenCeiling(1500), 15000);
ok('a nad šestnáct tisíc se nejde', __test.tokenCeiling(9000) === 16000);
// Rezerva musí být štědrá: HTML, styly a JSON-LD taky něco zaberou
ok('rezerva je násobná, ne těsná', __test.tokenCeiling(900) > 900 * 3);

/* ---------- meze délky ---------- */

check('trefená délka se nepřepisuje', __test.lengthOff(900, 900), null);
check('desetiprocentní odchylka projde', __test.lengthOff(980, 900), null);
check('polovina se dopisuje', __test.lengthOff(450, 900), 'short');
check('dvojnásobek se zkracuje', __test.lengthOff(1900, 900), 'long');
// Bez zadané délky není co vynucovat
check('bez zadání se nedělá nic', __test.lengthOff(5000, 0), null);
// V rozpisu musí být počet sekcí i slov na sekci — „napiš 900 slov" nefunguje
const plan = __test.lengthPlan(900);
ok('rozpis říká, kolik má být sekcí', /\d+ sekcí/.test(plan), plan);
ok('a kolik slov na jednu', /po zhruba \d+ slovech/.test(plan), plan);

/* ---------- produkty a zásoba ---------- */

db.exec(`CREATE TABLE IF NOT EXISTS ptrans_products (
  code TEXT PRIMARY KEY, product_id TEXT NOT NULL DEFAULT '', active INTEGER NOT NULL DEFAULT 1,
  archived INTEGER NOT NULL DEFAULT 0, title TEXT NOT NULL DEFAULT '', image TEXT,
  category TEXT NOT NULL DEFAULT '', categories TEXT NOT NULL DEFAULT '',
  manufacturer TEXT NOT NULL DEFAULT '', availability TEXT NOT NULL DEFAULT '',
  stock INTEGER, price TEXT NOT NULL DEFAULT '', url TEXT NOT NULL DEFAULT '',
  raw_xml TEXT NOT NULL DEFAULT '', source_hash TEXT NOT NULL DEFAULT '',
  seen_at TEXT NOT NULL DEFAULT '', origin TEXT NOT NULL DEFAULT 'feed',
  added_at TEXT NOT NULL DEFAULT '');
CREATE TABLE IF NOT EXISTS ptrans_fields (
  code TEXT NOT NULL, lang TEXT NOT NULL, field TEXT NOT NULL,
  value TEXT NOT NULL DEFAULT '', translated TEXT NOT NULL DEFAULT '',
  state TEXT NOT NULL DEFAULT 'todo', PRIMARY KEY (code, lang, field));`);

const addProduct = (code, title, stock, availability, url) => db.prepare(
  `INSERT OR REPLACE INTO ptrans_products (code, title, stock, availability, url, category)
   VALUES (?,?,?,?,?,'Kravaty')`
).run(code, title, stock, availability, url);

addProduct('KR01', 'Vínová kravata', 12, 'Skladem', 'vinova-kravata');
addProduct('KR02', 'Modrý motýlek', 0, 'Není skladem', 'modry-motylek');
addProduct('KR03', 'Šedé kšandy', null, 'Na dotaz', 'sede-ksandy');

console.log('\nprodukty do článku:');
{
  const list = generate.productsForArticle(['KR01', 'KR02', 'KR03'], 'cz');
  const by = code => list.find(one => one.code === code);
  /*
   * Zásoba jde až do rozhraní. Článek se píše na týdny dopředu a odkaz na
   * vyprodaný kus posílá čtenáře na stránku, kde si nic nekoupí — musí se
   * to poznat při výběru, ne až po vydání.
   */
  check('skladem se pozná podle počtu kusů', by('KR01').stock, 12);
  check('vyprodané je nula, ne prázdno', by('KR02').stock, 0);
  // Feed zásobu uvádět nemusí; nula by v tom případě lhala
  check('neznámá zásoba zůstane neznámá', by('KR03').stock, null);
  check('a je u ní aspoň dostupnost slovy', by('KR03').availability, 'Na dotaz');
  ok('odkaz se skládá z domény a slugu', by('KR01').url.endsWith('/p/vinova-kravata'), by('KR01').url);
}

/* ---------- videa ---------- */

console.log('\nvidea v článku:');
{
  /*
   * Lidé kopírují, co mají zrovna v adresním řádku. Do vloženého okna ale
   * patří jen identifikátor videa — ať přišel odkud chtěl.
   */
  const tvary = [
    'https://www.youtube.com/watch?v=dQw4w9WgXcQ',
    'https://youtu.be/dQw4w9WgXcQ?t=42',
    'https://www.youtube.com/shorts/dQw4w9WgXcQ',
    'https://www.youtube.com/embed/dQw4w9WgXcQ',
    'https://www.youtube.com/watch?list=PL123&v=dQw4w9WgXcQ&feature=share'
  ];
  check('identifikátor se pozná ze všech tvarů odkazu',
    tvary.map(__test.youtubeId), tvary.map(() => 'dQw4w9WgXcQ'));
  check('adresa souboru identifikátor nemá', __test.youtubeId('https://cdn.example.com/a.webm'), '');

  const yt = __test.videoEmbed({ url: tvary[0], description: 'Jak uvázat motýlka', size: 'medium' });
  /*
   * Poměr stran musí být ve vloženém okně napevno. Bez něj se `iframe` na
   * telefonu roztáhne přes celou stránku a rozbije rozvržení — a to je
   * chyba, kterou je vidět až na mobilu po vydání.
   */
  ok('vložené okno drží poměr stran', yt.includes('padding-top:56.25%'), yt.slice(0, 120));
  ok('a nepadají cookies dřív, než se pustí', yt.includes('youtube-nocookie.com/embed/dQw4w9WgXcQ'));
  ok('popisek se dostane pod video', yt.includes('Jak uvázat motýlka'));
  ok('a jde pustit na celou obrazovku', yt.includes('allowfullscreen'));

  const file = __test.videoEmbed({ url: 'https://cdn.example.com/a.webm', size: 'large' });
  // Bez `controls` se video nedá pustit; `playsinline` ho na iPhonu nehodí přes celou obrazovku
  ok('soubor se vloží jako přehrávač', file.includes('<video controls'), file.slice(0, 120));
  ok('a na telefonu nepřepne na celou obrazovku', file.includes('playsinline'));
  check('prázdná adresa nevyrobí nic', __test.videoEmbed({ url: '  ' }), '');

  // Do zadání jde hotový kód, ne popis — u videa by ho model pokaždé napsal jinak
  const blok = __test.videoBlock({ videos: [{ url: tvary[1], description: '', size: 'small', layout: 'left' }] });
  ok('zadání nese hotový kód', blok.includes('<iframe'), blok.slice(0, 80));
  ok('a říká, že se nesmí měnit', blok.includes('DOSLOVA'));
  check('bez videí se do zadání nic nepřidá', __test.videoBlock({ videos: [] }), '');
}

/* ---------- dohledání adres odkazu ---------- */

async function odkazy() {
  console.log('\nodkazy na ostatních trzích:');
  const index = require(path.join(DIST, 'articles/index.js'));
  // Dvojice adres se aplikace učí z už přeložených článků.
  // `false` = nechodit na síť; stahování stránky se zkouší zvlášť, bez ní.
  urlmap.rememberPair('cz', '/kravaty', 'sk', '/kravaty-sk', 'category');
  const found = await index.linkUrls('https://www.quentino.cz/kravaty', 'cz', false);

  check('slovenská adresa se vezme z mapy', found.sk.url, 'https://www.quentino.sk/kravaty-sk');
  check('a je vidět, že je z dat', found.sk.via, 'map');
  /*
   * Anglická v mapě není. Vrátí se odhad s vyměněnou doménou, ale **musí
   * být poznat**, že je to odhad — jinak by se do článku dostal odkaz na
   * stránku, která na tom trhu neexistuje.
   */
  check('neznámá se jen odhadne', found.en.url, 'https://www.wearquentino.com/kravaty');
  check('a označí jako odhad', found.en.via, 'domain');
  check('zdrojový jazyk zůstává sám sebou', found.cz.url, 'https://www.quentino.cz/kravaty');
  // Prázdný vstup nesmí nic vymýšlet
  check('z prázdné adresy nic nevznikne', Object.keys(await index.linkUrls('')).length, 0);
}

/* ---------- přepínač jazyků na stránce ---------- */

console.log('\nadresy z přepínače jazyků:');
{
  /*
   * Odhadovat `/ponozky` → `/socks` z ničeho nejde — kategorie se jmenují
   * jinak a mapa naučená z článků o nich vědět nemusí. Stránka to ale ví
   * sama: v hlavičce má přepínač jazyků s odkazem na tutéž stránku na
   * ostatním trhu.
   */
  const hlavicka = `
    <li class="nav-item ft-none hdr-lng"><a href="/ponozky" class="nav-link nav-flag flag-cz pr-1" title="Česky (CZK)"><img src="cs.svg"></a></li>
    <li class="nav-item ft-none hdr-lng"><a href="https://www.quentino.sk/ponozky" class="nav-link nav-flag flag-sk pr-1" title="Slovensky (EUR)"><img src="sk.svg"></a></li>
    <li class="nav-item ft-none hdr-lng"><a href="https://www.wearquentino.com/socks" class="nav-link nav-flag flag-en pr-1" title="English (EUR)"><img src="en.svg"></a></li>`;
  const found = urlmap.alternatesIn(hlavicka, 'https://www.quentino.cz/ponozky');
  check('slovenská adresa se přečte', found.sk, 'https://www.quentino.sk/ponozky');
  // Anglická kategorie se jmenuje úplně jinak — právě proto se to nedá odhadnout
  check('a anglická i s jiným názvem', found.en, 'https://www.wearquentino.com/socks');
  // Česká je v přepínači relativní, protože jsme na české stránce
  check('relativní odkaz se doplní o doménu', found.cz, 'https://www.quentino.cz/ponozky');

  // Standardní hreflang má přednost, když ho web vystavuje
  const seHreflang = `<link rel="alternate" hreflang="sk" href="https://www.quentino.sk/jine">`
    + `<link rel="alternate" hreflang="x-default" href="https://www.quentino.cz/">` + hlavicka;
  check('hreflang vyhraje nad přepínačem',
    urlmap.alternatesIn(seHreflang, 'https://www.quentino.cz/ponozky').sk,
    'https://www.quentino.sk/jine');
  // `x-default` není jazyk a nesmí nic přepsat
  ok('x-default se přeskočí',
    urlmap.alternatesIn(seHreflang, 'https://www.quentino.cz/ponozky').cz
      === 'https://www.quentino.cz/ponozky');
  check('na stránce bez přepínače nic nevznikne',
    Object.keys(urlmap.alternatesIn('<html><body>nic</body></html>', 'https://www.quentino.cz/a')).length, 0);

  /*
   * Přepínač, jaký má Quentino doopravdy: žádný `hreflang`, žádná třída
   * s vlajkou — obyčejný odkaz, uvnitř kterého je obrázek vlajky od Upgates.
   * Dřív se tu nenašlo nic a adresa se jen hádala výměnou domény, takže
   * z `/kravaty` vzniklo `wearquentino.com/kravaty` místo `/neckties`.
   */
  const upgates = `
    <a href="https://www.quentino.cz/kravaty">
      <img src="https://files.upgates.com/graphics/languages/cs.svg" alt="">Česky (CZK)</a>
    <a href="https://www.quentino.sk/kravaty">
      <img src="https://files.upgates.com/graphics/languages/sk.svg" alt="">Slovensky (EUR)</a>
    <a href="https://www.wearquentino.com/neckties">
      <img src="https://files.upgates.com/graphics/languages/en.svg" alt="">English (EUR)</a>`;
  const zUpgates = urlmap.alternatesIn(upgates, 'https://www.quentino.cz/kravaty');
  check('přepínač od Upgates se přečte',
    [zUpgates.sk, zUpgates.en],
    ['https://www.quentino.sk/kravaty', 'https://www.wearquentino.com/neckties']);

  /*
   * Osamocený odkaz na cizí trh je upoutávka, ne překlad téhle stránky —
   * zapamatovat si ho by znamenalo posílat zákazníky z kravat na úvodní
   * stránku. Sada se bere, jen když jsou v ní všechny trhy.
   */
  const upoutavka = '<p>Objednáváte ze Slovenska? <a href="https://www.quentino.sk/">Náš slovenský e-shop</a></p>';
  check('osamocený odkaz na cizí trh se nebere',
    Object.keys(urlmap.alternatesIn(upoutavka, 'https://www.quentino.cz/kravaty')).length, 0);

  /*
   * Přepínač bez vlajek i bez tříd (holé odkazy na všechny trhy) se vzít dá —
   * je to celá sada, takže o upoutávku nejde.
   */
  const holy = '<a href="https://www.quentino.cz/kravaty">CZ</a>'
    + '<a href="https://www.quentino.sk/kravaty">SK</a>'
    + '<a href="https://www.wearquentino.com/neckties">EN</a>';
  const zHolych = urlmap.alternatesIn(holy, 'https://www.quentino.cz/kravaty');
  check('celá sada odkazů se vezme i bez vlajek',
    [zHolych.sk, zHolych.en],
    ['https://www.quentino.sk/kravaty', 'https://www.wearquentino.com/neckties']);
}

/* ---------- export do e-shopu ---------- */

console.log('\nexport článku:');
{
  const xml = require(path.join(DIST, 'articles/xml.js'));
  const blok = xml.buildArticle(
    [{ lang: 'cz', title: 'Test', slug: 'test', short: 'krátce', long: '<p>text</p>',
      seo_title: 'Test', seo_desc: 'popis', seo_url: 'test' }],
    {
      images: [{ url: 'https://cdn.example.com/listing.jpg', description: 'náhled', isListing: true }],
      categories: [
        { code: 'K00035', name: 'Články / Blog', primary: false },
        { code: '', name: 'Homepage', primary: true }
      ]
    }
  );
  /*
   * Tvar kategorií je opsaný z toho, co Upgates samo vyváží: u hlavní je
   * `PRIMARY_YN` jedna, u ostatních **prázdná** — ne nula.
   */
  ok('kategorie s kódem se vypíše', blok.includes('<CODE>K00035</CODE>'), blok);
  ok('nehlavní má prázdný příznak', blok.includes('<PRIMARY_YN></PRIMARY_YN>'));
  ok('hlavní má jedničku', blok.includes('<PRIMARY_YN>1</PRIMARY_YN>'));
  ok('a obě mají pozici', (blok.match(/<POSITION>1<\/POSITION>/g) || []).length >= 2);
  // Kategorie bez názvu je nedopsaný řádek z nastavení, ne kategorie
  ok('prázdný řádek se nevyveze',
    !xml.buildArticle([{ lang: 'cz', title: 'T', slug: 't', short: '', long: '<p>x</p>',
      seo_title: '', seo_desc: '', seo_url: 't' }], { categories: [{ name: '  ' }] })
      .includes('<CATEGORIES>'));
  // Do galerie jde jen listingový; ostatní obrázky jsou v textu na svém místě
  check('v galerii je jediný obrázek', (blok.match(/<IMAGE>/g) || []).length, 1);
  ok('a je označený jako hlavní i listingový',
    blok.includes('<MAIN_YN>1</MAIN_YN>') && blok.includes('<LIST_YN>1</LIST_YN>'));
  // Adresa jako v exportu z Upgates: jen koncovka, stejná jako SEO_URL
  ok('<URL> je koncovka, ne celá adresa', blok.includes('<URL>test</URL>'), blok.slice(0, 400));
}

/* ---------- adresa importu ---------- */

console.log('\nimport zpátky do e-shopu:');
{
  const index = require(path.join(DIST, 'articles/index.js'));
  /*
   * V adrese je číslo serveru, na kterém e-shop běží — napevno ji zapsat
   * nejde. Skládá se z administrace, kterou aplikace zná kvůli fakturám.
   */
  db.prepare(
    'INSERT INTO settings(key, value) VALUES(?,?) ON CONFLICT(key) DO UPDATE SET value = excluded.value'
  ).run('invoiceAdminHome', 'https://quentino.admin.s19.upgates.com/manager/');
  check('adresa importu se složí z administrace', index.articleImportUrl(),
    'https://quentino.admin.s19.upgates.com/setup/export-import/default/guide/texts/');
  // Vlastní adresa z nastavení má přednost — servery se stěhují
  store.saveArticleSettings({ importUrl: 'https://jiny.example.com/import/' });
  check('vlastní adresa vyhraje', index.articleImportUrl(), 'https://jiny.example.com/import/');
  store.saveArticleSettings({ importUrl: '' });
}

/* ---------- popisky obrázků a videí, přehrávání dokola (23. 12.) ---------- */

console.log('\npopisky a videa:');
{
  // Starší zadání: text pod videem byl v `description` — přestěhuje se do `caption` a zůstane doslovný
  const stare = store.normalizeBrief({ videos: [{ url: 'https://youtu.be/dQw4w9WgXcQ', description: 'Jak uvázat motýlka', size: 'medium', layout: 'block' }] });
  check('starý popisek videa se přestěhuje', [stare.videos[0].caption, stare.videos[0].description, stare.videos[0].captionMode, stare.videos[0].play],
    ['Jak uvázat motýlka', '', 'exact', 'click']);
  check('a druhé srovnání ho už nemění', store.normalizeBrief(stare).videos[0].caption, 'Jak uvázat motýlka');
  check('znalosti jsou ve výchozím zapnuté', store.normalizeBrief({}).knowledge, { use: true, ids: null });

  const smycka = __test.videoEmbed({ url: 'https://cdn.example.com/a.webm', play: 'loop', caption: 'Ukázka' });
  ok('soubor dokola hraje sám a bez zvuku', /<video autoplay muted loop playsinline/.test(smycka), smycka.slice(0, 90));
  ok('a nemá ovládání (působí jako živá fotka)', !/controls/.test(smycka));
  const ytSmycka = __test.videoEmbed({ url: 'https://youtu.be/dQw4w9WgXcQ', play: 'loop' });
  ok('YouTube dokola: autoplay, ztlumené, smyčka přes playlist',
    ytSmycka.includes('autoplay=1&mute=1&loop=1&playlist=dQw4w9WgXcQ') && ytSmycka.includes('allow="autoplay;'), ytSmycka.slice(0, 200));
  ok('YouTube na kliknutí zůstává bez parametrů', __test.videoEmbed({ url: 'https://youtu.be/dQw4w9WgXcQ' }).includes('/embed/dQw4w9WgXcQ"'));
  ok('popisek se escapuje', __test.videoEmbed({ url: 'https://cdn.example.com/a.mp4', caption: 'Tom & <b>' }).includes('Tom &amp; &lt;b&gt;'));

  const brief = store.normalizeBrief({
    images: [
      { url: 'https://cdn/x/nahled.jpg', description: 'náhled', isListing: true, size: 'auto', layout: 'block' },
      { url: 'https://cdn/x/a.jpg', description: 'kravata zblízka', caption: 'Hedvábí drží uzel celý večer', captionMode: 'exact', size: 'medium', layout: 'right' },
      { url: 'https://cdn/x/b.jpg', description: 'kšandy', caption: 'Kšandy k ležérnímu obleku', captionMode: 'free', size: 'auto', layout: 'block' }
    ],
    videos: [{ url: 'https://cdn/x/v.webm', description: 'uvazování', caption: 'Uzel za minutu', captionMode: 'exact', play: 'click', size: 'medium', layout: 'block' }]
  });
  const zdroj = __test.imageBlock(brief, 'cz', 'cz');
  ok('přesný popisek jde doslova', zdroj.includes('popisek DOSLOVA, beze změny: „Hedvábí drží uzel celý večer"'), zdroj);
  ok('volný popisek smí AI upravit', zdroj.includes('smíš ho upravit') && zdroj.includes('Kšandy k ležérnímu obleku'));
  ok('listingový obrázek popisek nedostane', !/nahled\.jpg[^\n]*popisek/.test(zdroj));
  const sk = __test.imageBlock(brief, 'sk', 'cz');
  ok('v jiném jazyce se přesný popisek věrně přeloží', sk.includes('přelož ho věrně do jazyka článku'));
  const vsk = __test.videoBlock(brief, 'sk', 'cz');
  ok('u videa v jiném jazyce se smí přeložit jen popisek', vsk.includes('jen text popisku v posledním <div> věrně přelož'), vsk.slice(0, 200));
  ok('ve zdrojovém jazyce se nesmí ani popisek', __test.videoBlock(brief, 'cz', 'cz').includes('nic v něm neměň, ani popisek'));

  // Model popisek „vylepšil" — ve zdrojovém jazyce ho aplikace vrátí doslova
  const html = '<p>Úvod</p><figure style="float:right"><img src="https://cdn/x/a.jpg" alt="kravata">'
    + '<figcaption style="color:#555">Hedvábí, které drží uzel opravdu celý večer!</figcaption></figure>'
    + '<p>Dál</p><p><img src="https://cdn/x/b.jpg" alt="kšandy"></p>'
    + __test.videoEmbed({ url: 'https://cdn/x/v.webm', caption: 'Uzel za jednu minutu' });
  const opraveno = __test.dodrzPopisky(html, brief);
  ok('přesný popisek obrázku se vrátí doslova', opraveno.includes('<figcaption style="color:#555">Hedvábí drží uzel celý večer</figcaption>'), opraveno);
  ok('volný popisek zůstane, jak ho AI napsala', !opraveno.includes('Kšandy k ležérnímu obleku'));
  ok('přesný popisek videa se vrátí doslova', opraveno.includes('>Uzel za minutu</div>') && !opraveno.includes('Uzel za jednu minutu'));
  const bezFigure = __test.dodrzPopisky('<p><img src="https://cdn/x/a.jpg" alt="x"></p>', brief);
  ok('obrázek bez <figure> popisek dostane', bezFigure.includes('<figcaption') && bezFigure.includes('Hedvábí drží uzel celý večer'), bezFigure);
}

/* ---------- znalosti pro články ---------- */

console.log('\nznalosti:');
{
  const kn = require(path.join(DIST, 'articles/knowledge.js'));
  const zip = require(path.join(DIST, 'zip.js'));
  const docx = zip.zabal([{ jmeno: 'word/document.xml', data: Buffer.from(
    '<w:document><w:body><w:p><w:pPr><w:pStyle w:val="Heading1"/></w:pPr><w:r><w:t>Barvy k modrému obleku</w:t></w:r></w:p>'
    + '<w:p><w:r><w:t xml:space="preserve">Bordó </w:t></w:r><w:r><w:t>a starorůžová &amp; šalvějová.</w:t></w:r></w:p></w:body></w:document>') }]);
  check('text z Wordu i s nadpisem', kn.__test.docxNaText(docx), '## Barvy k modrému obleku\n\nBordó a starorůžová & šalvějová.');
  check('text z HTML', kn.__test.htmlNaText('<h2>Kravaty</h2><p>Úzká &amp; široká</p><ul><li>A</li><li>B</li></ul>'),
    '## Kravaty\n\nÚzká & široká\n\n- A\n- B');

  // Malé znalosti jdou celé; velké jen úryvky k tématu
  const malo = kn.addKnowledgeText({ title: 'Barvy', content: '## Modrý oblek\nK modrému obleku sedí bordó kravata.' });
  let vyber = kn.vyberZnalosti({ dotaz: 'svatba motýlek' });
  check('malé znalosti jdou celé, i bez shody', vyber.zdroje.map(z => z.title), ['Barvy']);
  const vata = Array.from({ length: 40 }, (_, i) => `## Kapitola ${i}\nTady je obecný text o látkách a šití číslo ${i}. `.repeat(8)).join('\n\n');
  const velka = kn.addKnowledgeText({ title: 'Velká příručka', content: vata
    + '\n\n## Motýlek na svatbu\nMotýlek na svatbu ladí s vestou, ne s kravatou svědka. Ženich nosí motýlek o odstín tmavší.' });
  vyber = kn.vyberZnalosti({ dotaz: 'Jak vybrat motýlka na svatbu', budget: 1500 });
  const text = vyber.zdroje.map(z => z.text).join('\n');
  ok('z velkých jde úryvek k tématu', text.includes('Ženich nosí motýlek'), text.slice(0, 200));
  ok('a ne nesouvisející kapitoly', !text.includes('obecný text o látkách'), `${vyber.vybrano} znaků`);
  ok('a vejde se do stropu', vyber.vybrano <= 1500);
  kn.updateKnowledge(velka.id, { enabled: false });
  ok('vypnutý zdroj se nepoužije', !kn.vyberZnalosti({ dotaz: 'motýlek svatba' }).zdroje.some(z => z.id === velka.id));
  check('jen vybrané zdroje', kn.vyberZnalosti({ dotaz: 'x', ids: [velka.id] }).zdroje, []);
  const blok = kn.knowledgeBlock({ dotaz: 'modrý oblek' });
  ok('pokyn: pravidla nevymýšlet', blok.includes('si nevymýšlej'), blok.slice(0, 300));
  ok('pokyn: znalosti necpat do článku', blok.includes('Nic nevkládej jen proto, že to tu je'));
  kn.removeKnowledge(malo.id);
  kn.removeKnowledge(velka.id);
  check('bez znalostí žádný blok', kn.knowledgeBlock({ dotaz: 'cokoli' }), '');
}

/* ---------- kategorie a zařazení při importu ---------- */

console.log('\nkategorie:');
{
  const cats = require(path.join(DIST, 'ptrans/categories.js'));
  const kat = require(path.join(DIST, 'articles/kategorie.js'));
  const zar = require(path.join(DIST, 'articles/zarazeni.js'));
  const rows = cats.__test.parseCategories(`<CATEGORIES>
    <CATEGORY><CODE>K00028</CODE><CATEGORY_ID>28</CATEGORY_ID><ACTIVE_YN>1</ACTIVE_YN><TYPE>siteWithProducts</TYPE>
      <DESCRIPTIONS><DESCRIPTION language="cz"><NAME>Kravaty</NAME><URL>https://www.quentino.cz/kravaty</URL></DESCRIPTION>
      <DESCRIPTION language="en"><NAME>Neckties</NAME><URL>neckties</URL><LINK_URL>https://jinam.example.com</LINK_URL></DESCRIPTION></DESCRIPTIONS>
      <SEO_OPTIMALIZATION><SEO language="sk"><SEO_URL>kravaty-sk</SEO_URL></SEO></SEO_OPTIMALIZATION></CATEGORY>
    <CATEGORY><CODE>HP</CODE><CATEGORY_ID>1</CATEGORY_ID><ACTIVE_YN>1</ACTIVE_YN><TYPE>homepage</TYPE>
      <DESCRIPTIONS><DESCRIPTION language="cz"><NAME>Hlavní stránka</NAME></DESCRIPTION></DESCRIPTIONS></CATEGORY>
  </CATEGORIES>`);
  check('adresa kategorie se čte po jazycích (ne LINK_URL)', rows[0].urls, { cz: 'https://www.quentino.cz/kravaty', en: 'neckties' });
  check('i koncovka ze SEO', rows[0].seoUrls, { sk: 'kravaty-sk' });
  check('plná adresa zůstane', kat.__test.adresaKategorie('cz', rows[0].urls, rows[0].seoUrls, 'https://www.quentino.cz'), 'https://www.quentino.cz/kravaty');
  check('cesta dostane doménu trhu', kat.__test.adresaKategorie('en', rows[0].urls, rows[0].seoUrls, 'https://www.wearquentino.com'), 'https://www.wearquentino.com/neckties');
  check('bez adresy pomůže koncovka', kat.__test.adresaKategorie('sk', rows[0].urls, rows[0].seoUrls, 'https://www.quentino.sk'), 'https://www.quentino.sk/kravaty-sk');
  check('čeština i jako cs', kat.__test.adresaKategorie('cz', { cs: '/a' }, {}, 'https://x.cz'), 'https://x.cz/a');

  // Hlavní stránka: kód ze stromu kategorií (typ homepage)
  db.prepare('INSERT INTO settings(key, value) VALUES(?,?) ON CONFLICT(key) DO UPDATE SET value = excluded.value')
    .run('ptrans.categories', JSON.stringify({ items: rows, at: '2026-12-23T00:00:00Z', source: 'x' }));
  const r = zar.zarazeniProImport([{ code: 'K00035', name: 'Články / Blog', primary: true }, { code: '', name: 'Hlavní stránka', primary: false }]);
  check('hlavní stránka dostane kód ze stromu a název jako v exportu e-shopu', r.kategorie[1], { code: 'HP', name: 'Homepage', primary: false });
  check('nic nezůstalo bez kódu', r.bezKodu, []);
  // Bez stromu: kód z článku převzatého z e-shopu
  db.prepare("DELETE FROM settings WHERE key = 'ptrans.categories'").run();
  db.prepare(`INSERT INTO art_articles (topic, raw_xml, created_at, updated_at) VALUES ('x', ?, '2026', '2026')`)
    .run('<TEXT><CATEGORIES><CATEGORY><CODE>K00099</CODE><NAME>Homepage</NAME></CATEGORY></CATEGORIES></TEXT>');
  check('jinak kód z převzatého článku', zar.zarazeniProImport([{ code: '', name: 'Homepage' }]).kategorie[0].code, 'K00099');
  db.prepare("DELETE FROM art_articles WHERE topic = 'x'").run();
  check('a když nikde, jde bez kódu a řekne se to', zar.zarazeniProImport([{ code: '', name: 'Homepage' }]).bezKodu, ['Homepage']);

  // Výchozí zařazení: hlavní blog + Homepage; staré výchozí (hlavní Homepage) se srovná
  db.prepare("DELETE FROM settings WHERE key = 'articles.settings'").run();
  check('nové výchozí zařazení', store.getArticleSettings().categories,
    [{ code: 'K00035', name: 'Články / Blog', primary: true }, { code: '', name: 'Homepage', primary: false }]);
  store.saveArticleSettings({ categories: [{ code: 'K00035', name: 'Články / Blog', primary: false }, { code: '', name: 'Homepage', primary: true }] });
  check('staré výchozí se převede', store.getArticleSettings().categories.find(c => c.primary).code, 'K00035');
  store.saveArticleSettings({ categories: [{ code: 'K00035', name: 'Články / Blog', primary: true }] });
  check('vlastní úprava zůstane', store.getArticleSettings().categories.length, 1);
  store.saveArticleSettings({ categories: undefined });
}

/* ---------- kvalita: výplňové fráze a autor ---------- */

console.log('\nkvalita textu:');
{
  const seo = require(path.join(DIST, 'articles/seo.js'));
  check('výplňové fráze se najdou (delší vyhrává)',
    seo.vataVTextu('<p>V dnešní uspěchané době motýlek hraje klíčovou roli. Pojďme se podívat.</p>', 'cz'),
    ['v dnešní uspěchané době', 'hraje klíčovou roli', 'pojďme se podívat']);
  check('čistý text je bez nálezu', seo.vataVTextu('<p>Bordó motýlek sedí k modrému obleku.</p>', 'cz'), []);
  const ld = seo.jsonLd('<p>text</p>', { lang: 'cz', url: 'https://x.cz/a/t', domena: 'https://x.cz', nazev: 'T', popis: 'p',
    autor: { jmeno: 'Patrik T.', role: 'majitel Quentino' } });
  ok('autor jde do strukturovaných dat jako člověk', ld.includes('"@type":"Person"') && ld.includes('"name":"Patrik T."'), ld.slice(0, 300));
  const pokyny = generate.seoPokyny(store.getArticleSettings());
  ok('pokyny zakazují výplňové fráze', pokyny.includes('Nepoužívej výplňové fráze'));
  ok('pokyny vedou k radě, ne reklamě', pokyny.includes('Žádný reklamní blok'));
}

odkazy().then(() => {
  console.log(failed === 0 ? '\nvše sedí\n' : `\n${failed} nesedí\n`);
  process.exit(failed === 0 ? 0 : 1);
});
