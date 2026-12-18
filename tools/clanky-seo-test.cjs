/**
 * Články: SEO kontrola a strukturovaná data (articles/seo.ts).
 *
 *   npx tsc -p tsconfig.main.json --outDir dist/ptdist
 *   node tools/clanky-seo-test.cjs
 */
const path = require('path');
const { DIST } = require('./ptrans/harness.cjs');
const seo = require(path.join(DIST, 'articles', 'seo.js'));

let bad = 0;
const ok = (label, cond, note = '') => { if (!cond) bad++; console.log(`  ${cond ? '✓' : '✗'} ${label}${cond ? '' : `   ${JSON.stringify(note)}`}`); };

const P = t => `<p style="font-size:1.02rem;margin:0 0 0.9rem;text-align:justify">${t}</p>`;
const H2 = t => `<h2 style="font-size:1.4rem;margin:0 0 0.4rem;font-weight:bold">${t}</h2>`;
const H3 = t => `<h3 style="font-size:1.15rem;margin:0 0 0.35rem;font-weight:600">${t}</h3>`;

const clanek = `<div style="max-width:900px;margin:0 auto">
${P('Jak vybrat motýlka na svatbu? Krátce: barvu podle nevěsty, velikost podle obličeje.')}
${H2('Jak vybrat motýlka na svatbu podle barvy')}
${P('Text o barvách a <a href="https://www.quentino.cz/p/motylek-bordo" style="color:inherit">bordó motýlek</a>.')}
<figure style="margin:1em auto"><a href="https://www.quentino.cz/p/motylek-bordo"><img src="https://cdn.example.com/a.webp" style="width:100%"></a><figcaption>Bordó</figcaption></figure>
${H2('Velikost motýlka')}
${P('Text o velikosti.')}
<img src="https://cdn.example.com/b.webp" alt="Motýlek na krku">
${H2('Materiály')}
${P('Hedvábí a bavlna.')}
<div style="margin-top:2rem;border-top:1px solid #f1f1f1;padding-top:1.6rem">
  <div style="text-transform:uppercase;font-size:0.75rem">FAQ</div>
  ${H2('Časté otázky')}
  ${H3('Jaký motýlek k modrému obleku?')}
  ${P('K modrému obleku se hodí bordó, vínová nebo stříbrná. Vyhněte se stejné modré.')}
  ${H3('Má mít ženich jiný motýlek než svědci?')}
  ${P('Ano, ženich by měl být odlišný. Svědci mohou mít jednotné barvy.')}
  <p><strong>Lze motýlek vyprat?</strong></p>
  ${P('Hedvábný ne, dejte ho do čistírny. Chcete vědět víc?')}
</div>
<div style="margin-top:2.4rem;padding:18px 20px;border-radius:14px;background:linear-gradient(135deg,#111111,#444444);color:#ffffff;text-align:center">
  <p style="margin:0 0 0.7rem">Vyberte si svého motýlka.</p>
</div>
<script type="application/ld+json">{"@context":"https://schema.org","@type":"Article","headline":"X","datePublished":"2023-01-01"}</script>
<script type="application/ld+json">{"@context":"https://schema.org","@type":"FAQPage","mainEntity":[{"@type":"Question","name":"Jaký motýlek k modrému obleku?","acceptedAnswer":{"@type":"Answer","text":"Bordó."}}]}</script>
</div>`;

console.log('\nčlánky — SEO a strukturovaná data:\n');

const faq = seo.faqZTextu(clanek);
ok('FAQ z textu: tři otázky (H3 i <strong>)', faq.length === 3, faq.map(f => f.otazka));
ok('odpověď je text pod otázkou', /bordó, vínová/.test(faq[0]?.odpoved ?? '') && !/Jaký motýlek/.test(faq[0]?.odpoved ?? ''), faq[0]);
ok('odstavec s otazníkem v odpovědi není otázka', !faq.some(f => /Chcete vědět víc/.test(f.otazka)), faq.map(f => f.otazka));
ok('poslední odpověď končí před tmavým CTA', faq[2] && !/Vyberte si/.test(faq[2].odpoved), faq[2]);

const bez = seo.bezJsonLd(clanek);
ok('JSON-LD od modelu pryč', !/ld\+json/.test(bez.html));
ok('otázky ze schématu modelu zachycené jako záloha', bez.faq.length === 1 && bez.faq[0].otazka === 'Jaký motýlek k modrému obleku?');

const ids = seo.idNadpisu(clanek);
ok('id u nadpisů', /<h2 id="jak-vybrat-motylka-na-svatbu-podle-barvy"/.test(ids) && /<h3 id="jaky-motylek-k-modremu-obleku"/.test(ids));
ok('existující id zůstane', /<h2 id="vlastni"/.test(seo.idNadpisu('<h2 id="vlastni">A</h2>')));
ok('stejné nadpisy mají různá id', /id="a-2"/.test(seo.idNadpisu('<h2>A</h2><h2>A</h2>')));

const img = seo.upravObrazky(clanek, 'Motýlek na svatbu');
ok('chybějící alt doplněn názvem', /src="https:\/\/cdn.example.com\/a.webp" style="width:100%" alt="Motýlek na svatbu"/.test(img), img.match(/<img[^>]*a\.webp[^>]*>/)?.[0]);
ok('první obrázek se nenačítá líně, druhý ano', !/a\.webp[^>]*loading/.test(img) && /b\.webp[^>]*loading="lazy"/.test(img));
ok('vlastní alt zůstane', /alt="Motýlek na krku"/.test(img));

const k = {
  lang: 'cz', url: 'https://www.quentino.cz/a/motylek-na-svatbu', domena: 'https://www.quentino.cz',
  nazev: 'Jak vybrat motýlka na svatbu', popis: 'Barva, velikost i materiál.',
  obalka: 'https://cdn.example.com/cover.webp', vytvoreno: '2026-12-01T10:00:00', zmeneno: '2026-12-18T08:30:00.000Z',
  klicovaSlova: ['motýlek na svatbu', 'svatební motýlek'], vydavatel: { nazev: 'Quentino', logo: 'https://cdn.example.com/logo.png' },
  produkty: [{ nazev: 'Bordó motýlek', url: 'https://www.quentino.cz/p/motylek-bordo' }], obsah: true
};
const out = seo.obohat(clanek, k).html;
const skripty = out.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g) ?? [];
ok('jeden nový blok JSON-LD', skripty.length === 1, skripty.length);
const data = JSON.parse(skripty[0].replace(/^<script[^>]*>|<\/script>$/g, ''));
const typ = t => data['@graph'].find(n => n['@type'] === t);
const post = typ('BlogPosting');
ok('BlogPosting s adresou, jazykem a obálkou', post && post.url === k.url && post.inLanguage === 'cs-CZ' && post.image[0] === k.obalka, post);
ok('datum vydání se zónou, úprava zachovaná', /^2026-12-01T10:00:00[+-]\d\d:\d\d$/.test(post.datePublished) && post.dateModified === k.zmeneno, [post.datePublished, post.dateModified]);
ok('klíčová slova a zmíněný produkt', post.keywords === 'motýlek na svatbu, svatební motýlek' && post.mentions?.[0]?.url === 'https://www.quentino.cz/p/motylek-bordo');
ok('vydavatel s logem', typ('Organization')?.logo?.url === 'https://cdn.example.com/logo.png');
ok('FAQPage ze tří viditelných otázek', typ('FAQPage')?.mainEntity?.length === 3);
ok('drobečková navigace', typ('BreadcrumbList')?.itemListElement?.length === 2);
ok('počet slov bez skriptů', post.wordCount > 50 && post.wordCount < 200, post.wordCount);
ok('obsah s odkazy na kapitoly za úvodem', /<nav data-obsah[\s\S]*href="https:\/\/www\.quentino\.cz\/a\/motylek-na-svatbu#velikost-motylka"/.test(out)
  && out.indexOf('<nav data-obsah') > out.indexOf('</p>'));
ok('obsah se nevloží dvakrát', (seo.obohat(out, k).html.match(/data-obsah/g) ?? []).length === 1);
ok('`</` v datech nerozbije skript', !/<\/script>.*<\/script>/s.test(seo.jsonLd('<p>a</p>', { ...k, nazev: 'A </script> B' })));
ok('vypnutá data: text beze změny JSON-LD', /"datePublished":"2023-01-01"/.test(seo.obohat(clanek, k, false).html));

const v = seo.vyrazy('- **HLAVNÍ:** motýlek na svatbu\n- VEDLEJŠÍ: svatební motýlek, motýlek k obleku; bordó motýlek\nOTÁZKY: …');
ok('výrazy z rozboru (i tučné odrážky)', v.hlavni === 'motýlek na svatbu' && v.vedlejsi.length === 3, v);
ok('výraz se pozná i skloňovaný', seo.obsahujeVyraz('Jak vybrat motýlka na svatbě', 'motýlek na svatbu'));
ok('jiný výraz se nepozná', !seo.obsahujeVyraz('Kravata k obleku', 'motýlek na svatbu'));

const kon = seo.kontrola({
  lang: 'cz', title: 'Jak vybrat motýlka na svatbu', short: 'Krátce.', long: clanek,
  seo_title: 'Motýlek na svatbu: jak ho vybrat', seo_desc: 'Krátký popis.', seo_url: 'Motýlek na svatbu'
}, { hlavni: 'motýlek na svatbu', domeny: ['https://www.quentino.cz'], cilSlov: 900 });
const t = kon.body.map(b => `${b.uroven}: ${b.text}`).join('\n');
ok('kontrola: špatná SEO adresa je chyba', /chyba: SEO adresa má velká písmena/.test(t), t);
ok('kontrola: krátký popis je tip', /tip: SEO popis má jen/.test(t), t);
ok('kontrola: FAQ a odkazy na e-shop v pořádku', /ok: FAQ: 3 otázky/.test(t) && /ok: 2 odkazy na e-shop/.test(t), t);
ok('kontrola: obrázek bez alt', /pozor: 1× obrázek bez popisu/.test(t), t);
ok('kontrola: skóre mezi 0 a 100 a pod stovkou', kon.skore > 0 && kon.skore < 100, kon.skore);
ok('kontrola: H1 v textu', /pozor: V textu je H1/.test(seo.kontrola({ lang: 'cz', title: 'A', short: '', long: '<h1>A</h1>', seo_title: '', seo_desc: '', seo_url: 'a' }).body.map(b => `${b.uroven}: ${b.text}`).join('\n')));

console.log(bad ? `\n${bad} selhalo\n` : '\nvše v pořádku\n');
process.exit(bad ? 1 : 0);
