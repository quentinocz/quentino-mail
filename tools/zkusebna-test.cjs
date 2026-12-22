/**
 * Zkušební kabina — zkouška toho, co se okem nepozná.
 *
 * Na obrazovce se pozná, že model stojí v obleku. Co se nepozná:
 *
 *  1. **čtení PNG** — vlastní, bez knihovny. Zkouší se proti souborům
 *     zapsaným jiným nástrojem, včetně souboru, kde má každý řádek jiný
 *     filtr. Jedna špatná větev a obrázek se rozjede o půl bodu, což se
 *     na vrstvě pozná jako duch kolem rukávu,
 *  2. **maska z rozdílu dvou kroků** — jestli z „postava" a „postava
 *     v saku" vyjde opravdu sako a nic jiného,
 *  3. **mapa světla** — jestli polotón po přebarvení vydá **přesně** tu
 *     barvu, kterou si zákazník vybral. Tohle je celé jádro kabiny: kdyby
 *     se mapa posunula, byl by každý oblek tmavší, než jaký si vybral,
 *     a nikdo by nepoznal proč,
 *  4. **skládání vrstev** — jestli počítá stejně jako prohlížeč,
 *  5. **barva produktu z fotky** — jestli se z fotky pozná barva látky
 *     a ne barva pozadí.
 */
const fs = require('fs');
const path = require('path');
const { DIST, db } = require('./ptrans/harness.cjs');

const png = require(path.join(DIST, 'zkusebna/png.js'));
const px = require(path.join(DIST, 'zkusebna/pixely.js'));
const zk = require(path.join(DIST, '../shared/zkusebna.js'));

let failed = 0;
function check(label, got, want) {
  const ok = JSON.stringify(got) === JSON.stringify(want);
  if (!ok) failed++;
  console.log(`  ${ok ? '✓' : '✗'} ${label}`);
  if (!ok) {
    console.log('      čekáno:', JSON.stringify(want));
    console.log('      dostal:', JSON.stringify(got));
  }
}
function ok(label, condition, note = '') {
  if (!condition) failed++;
  console.log(`  ${condition ? '✓' : '✗'} ${label}${note ? `   ${note}` : ''}`);
}

const FIX = path.join(__dirname, 'fixtures');

console.log('\nzkušební kabina:\n');

/* ---------- 1. čtení a zápis PNG ---------- */

console.log('PNG');
for (const jmeno of ['rgba', 'rgb', 'la', 'pal', 'filtry']) {
  const obraz = png.nacti(fs.readFileSync(path.join(FIX, `zkusebna-${jmeno}.png`)));
  const cekane = fs.readFileSync(path.join(FIX, `zkusebna-${jmeno}.raw`));
  const stejne = obraz.body.length === cekane.length
    && Buffer.compare(Buffer.from(obraz.body), cekane) === 0;
  let kde = '';
  if (!stejne) {
    for (let i = 0; i < Math.min(obraz.body.length, cekane.length); i++) {
      if (obraz.body[i] !== cekane[i]) { kde = `první rozdíl na bajtu ${i}: ${obraz.body[i]} ≠ ${cekane[i]}`; break; }
    }
  }
  ok(`${jmeno} se přečte bod po bodu stejně jako originál`, stejne,
    `${obraz.sirka}×${obraz.vyska}${kde ? ` — ${kde}` : ''}`);
}

{
  /* Zápis a čtení musí dát tytéž body — tudy chodí všechny vrstvy */
  const puvod = png.novyObraz(37, 23);
  for (let i = 0; i < 37 * 23; i++) {
    puvod.body[i * 4] = (i * 7) % 256;
    puvod.body[i * 4 + 1] = (i * 13) % 256;
    puvod.body[i * 4 + 2] = (i * 29) % 256;
    puvod.body[i * 4 + 3] = (i * 3) % 256;
  }
  const zpet = png.nacti(png.uloz(puvod));
  ok('zapsané PNG se přečte beze změny',
    zpet.sirka === 37 && zpet.vyska === 23
    && Buffer.compare(Buffer.from(zpet.body), Buffer.from(puvod.body)) === 0);
  /*
   * Lichá šířka je schválně: řádek pak nekončí na hezkém čísle a chyba
   * v odsazení filtru by se projevila právě tam.
   */
  const velikost = png.uloz(puvod).length;
  ok('a nezabírá víc než surové body', velikost < 37 * 23 * 4, `${velikost} B`);
}

{
  let potiz = '';
  try { png.nacti(Buffer.from('nic')); } catch (e) { potiz = e.message; }
  ok('co není PNG, se odmítne nahlas', /PNG/.test(potiz), potiz);
}

/* ---------- 2. maska z rozdílu dvou kroků ---------- */

console.log('\nvrstva z rozdílu');

/** Postava: svislý pruh doprostřed plátna, zbytek průhledný. */
function postava(sirka, vyska) {
  const obraz = png.novyObraz(sirka, vyska);
  for (let y = 0; y < vyska; y++) {
    for (let x = 0; x < sirka; x++) {
      const i = (y * sirka + x) * 4;
      const uvnitr = x > sirka * 0.3 && x < sirka * 0.7 && y > vyska * 0.08;
      if (!uvnitr) continue;
      obraz.body[i] = 206; obraz.body[i + 1] = 170; obraz.body[i + 2] = 140;
      obraz.body[i + 3] = 255;
    }
  }
  return obraz;
}

/** Tentýž obrázek, ale s „sakem": obdélník na trupu, se záhyby. */
function sePřidaným(zaklad, obdelnik, barva) {
  const out = { sirka: zaklad.sirka, vyska: zaklad.vyska, body: Uint8Array.from(zaklad.body) };
  for (let y = obdelnik.y; y < obdelnik.y + obdelnik.h; y++) {
    for (let x = obdelnik.x; x < obdelnik.x + obdelnik.w; x++) {
      const i = (y * out.sirka + x) * 4;
      if (out.body[i + 3] < 128) continue;
      /*
       * Záhyby i odlesk. Látka bez odlesku je zrádná: mapa světla by nad
       * polotón nikdy nevystoupila a zkouška „záhyby zůstaly" by měřila
       * jen to, že se něco ztmavilo.
       */
      const stin = x % 7 < 2 ? 0.45 : x % 7 === 3 ? 1.7 : 1;
      out.body[i] = Math.min(255, Math.round(barva[0] * stin));
      out.body[i + 1] = Math.min(255, Math.round(barva[1] * stin));
      out.body[i + 2] = Math.min(255, Math.round(barva[2] * stin));
      out.body[i + 3] = 255;
    }
  }
  return out;
}

const SIRKA = 120;
const VYSKA = 180;
const pred = postava(SIRKA, VYSKA);
const sako = { x: 40, y: 40, w: 40, h: 70 };
const po = sePřidaným(pred, sako, [60, 70, 110]);

{
  const posun = px.zarovnej(pred, po, { x: 0, y: 0, w: SIRKA, h: 24 }, 4);
  check('beze posunu se nic nehledá', [posun.dx, posun.dy], [0, 0]);

  /* Model obrázek posune — zarovnání to musí najít, jinak je maska duch */
  const posunuty = png.novyObraz(SIRKA, VYSKA);
  for (let y = 0; y < VYSKA; y++) {
    for (let x = 0; x < SIRKA; x++) {
      const zx = x - 3;
      const zy = y + 2;
      if (zx < 0 || zy < 0 || zx >= SIRKA || zy >= VYSKA) continue;
      for (let k = 0; k < 4; k++) posunuty.body[(y * SIRKA + x) * 4 + k] = po.body[(zy * SIRKA + zx) * 4 + k];
    }
  }
  const nalez = px.zarovnej(pred, posunuty, { x: 0, y: 0, w: SIRKA, h: 30 }, 5);
  check('posunutý krok se zarovná podle hlavy', [nalez.dx, nalez.dy], [3, -2]);
  /* Dva body nahoru po třech bodech vzorkování nepoznat nejdou — tohle
     projde jen díky druhému, jemnému průchodu */

  /*
   * A opačně: na kotvě, kde není co poznat, se **neposouvá**. Jednolité
   * tričko nebo klidné pozadí sedí při každém posunu stejně dobře a
   * dřív vyhrál ten, na který se narazilo první — kraj rozsahu. Na
   * postavě to znamenalo posun o šest bodů při nulové chybě, celý
   * obrázek se tím odnesl stranou a z rozdílu dvou kroků byl obrys
   * postavy místo kusu látky.
   */
  const jednolita = { x: 40, y: 60, w: 40, h: 40 };
  const klid = px.zarovnej(pred, pred, jednolita, 6);
  check('na kotvě bez kresby se neposouvá', [klid.dx, klid.dy], [0, 0]);
}

{
  const maska = px.uklid(px.rozdil(pred, po), SIRKA, VYSKA);
  const kde = px.okraje(maska, SIRKA, VYSKA);
  /*
   * Maska musí sednout na obdélník, který se přidal. Pár bodů tolerance
   * je kvůli zjemnění okraje — tvrdý okraj by na postavě vypadal jako
   * vystřižený z papíru.
   */
  ok('maska sedne na to, co přibylo',
    Math.abs(kde.x - sako.x) <= 2 && Math.abs(kde.y - sako.y) <= 2
    && Math.abs(kde.w - sako.w) <= 3 && Math.abs(kde.h - sako.h) <= 3,
    `${kde.x},${kde.y} ${kde.w}×${kde.h} místo ${sako.x},${sako.y} ${sako.w}×${sako.h}`);

  /* Smítka kolem — model posunul stín u ucha. Do vrstvy nesmí. */
  const seSmitky = { sirka: SIRKA, vyska: VYSKA, body: Uint8Array.from(po.body) };
  for (const [sx, sy] of [[50, 10], [51, 10], [92, 150], [20, 60]]) {
    const i = (sy * SIRKA + sx) * 4;
    seSmitky.body[i] = 10; seSmitky.body[i + 1] = 240; seSmitky.body[i + 2] = 10; seSmitky.body[i + 3] = 255;
  }
  const bezSmitek = px.uklid(px.rozdil(pred, seSmitky), SIRKA, VYSKA);
  const kdeBez = px.okraje(bezSmitek, SIRKA, VYSKA);
  ok('a smítka mimo kus látky se zahodí',
    Math.abs(kdeBez.y - sako.y) <= 2 && kdeBez.h <= sako.h + 3,
    `${kdeBez.x},${kdeBez.y} ${kdeBez.w}×${kdeBez.h}`);
}

/* ---------- 3. mapa světla a přesná barva ---------- */

console.log('\nmapa světla');

{
  const maska = px.uklid(px.rozdil(pred, po), SIRKA, VYSKA);
  const mapa = px.stinovaMapa(po, maska);

  /* Prostřední hodnota musí sednout na 128 — jen tak vydá hard-light přesnou barvu */
  const hodnoty = [];
  for (let i = 0; i < maska.length; i++) {
    if (maska[i] < 250) continue;
    hodnoty.push(mapa.body[i * 4]);
  }
  hodnoty.sort((a, b) => a - b);
  const stred = hodnoty[Math.floor(hodnoty.length / 2)];
  ok('prostřední hodnota mapy je polotón', Math.abs(stred - 128) <= 1, `${stred}`);

  /* Záhyby musí zůstat: mapa nesmí být jednolitá */
  const min = hodnoty[0];
  const max = hodnoty[hodnoty.length - 1];
  ok('a záhyby v ní zůstaly', max - min > 40, `${min}–${max}`);

  /*
   * A teď to hlavní: polotón přebarvený na zvolenou barvu **je** ta barva.
   * Neutrální bod režimu leží na 127,5, takže se barva pod mapu předem
   * o ten stupeň posune — jinak by každý oblek vyšel o jedničku světlejší.
   */
  const pod = zk.barvaPodMapu('#1f2d4d');
  check('polotón vydá přesně zvolenou barvu', [
    zk.hardLight(pod.r, 128), zk.hardLight(pod.g, 128), zk.hardLight(pod.b, 128)
  ], [0x1f, 0x2d, 0x4d]);
  const bila = zk.barvaPodMapu('#f6f6f4');
  check('a bílá košile vyjde bílá na jedničku',
    [zk.hardLight(bila.r, 128), zk.hardLight(bila.b, 128)], [0xf6, 0xf4]);
  ok('tmavší místo ztmaví', zk.hardLight(120, 90) < 120, `${zk.hardLight(120, 90)}`);
  ok('a světlejší vytáhne k bílé', zk.hardLight(120, 200) > 120, `${zk.hardLight(120, 200)}`);
  /* Bílá látka musí jít: kdyby se násobilo, zůstala by vždycky šedá */
  ok('bílá košile je opravdu bílá', zk.hardLight(246, 128) >= 245, `${zk.hardLight(246, 128)}`);
}

/* ---------- 4. skládání vrstev ---------- */

console.log('\nskládání');

{
  const platno = { sirka: 4, vyska: 1 };
  const spodni = png.novyObraz(4, 1);
  for (let x = 0; x < 4; x++) {
    const i = x * 4;
    spodni.body[i] = 200; spodni.body[i + 1] = 200; spodni.body[i + 2] = 200; spodni.body[i + 3] = 255;
  }
  /* Vrstva k barvení: polotón, poloviční průhlednost na posledním bodu */
  const vrchni = png.novyObraz(4, 1);
  for (let x = 0; x < 4; x++) {
    const i = x * 4;
    vrchni.body[i] = vrchni.body[i + 1] = vrchni.body[i + 2] = 128;
    vrchni.body[i + 3] = x === 3 ? 128 : 255;
  }
  const slozeno = px.slozeni([{ obraz: spodni }, { obraz: vrchni, hex: '#1f2d4d' }], platno.sirka, platno.vyska);
  check('barvená vrstva vydá na plátně zvolenou barvu',
    [slozeno.body[0], slozeno.body[1], slozeno.body[2]], [0x1f, 0x2d, 0x4d]);
  const i3 = 3 * 4;
  ok('a poloprůhledný okraj se s podkladem smíchá',
    slozeno.body[i3] > 0x1f && slozeno.body[i3] < 200,
    `${slozeno.body[i3]},${slozeno.body[i3 + 1]},${slozeno.body[i3 + 2]}`);
  check('nebarvená vrstva zůstane, jak je',
    [slozeno.body[3]], [255]);
}

/* ---------- 5. barva produktu z fotky ---------- */

console.log('\nbarva z fotky');

{
  /* Fotka: bílé pozadí, uprostřed námořnické sako se světlou košilí */
  const foto = png.novyObraz(80, 100);
  for (let y = 0; y < 100; y++) {
    for (let x = 0; x < 80; x++) {
      const i = (y * 80 + x) * 4;
      let barva = [250, 250, 248];
      if (x > 20 && x < 60 && y > 20 && y < 90) barva = [31, 45, 77];
      if (x > 36 && x < 44 && y > 24 && y < 70) barva = [245, 245, 240];
      foto.body[i] = barva[0]; foto.body[i + 1] = barva[1]; foto.body[i + 2] = barva[2];
      foto.body[i + 3] = 255;
    }
  }
  const nalez = px.barvaProduktu(foto);
  const rgb = zk.hexNaRgb(nalez.hex);
  ok('z fotky vyjde barva látky, ne pozadí',
    rgb && Math.abs(rgb.r - 31) < 12 && Math.abs(rgb.g - 45) < 12 && Math.abs(rgb.b - 77) < 12,
    `${nalez.hex} (${Math.round(nalez.podil * 100)} % plochy)`);

  /*
   * Pozadí se doplňuje od kraje, ne podle bílé — jinak by u bílé košile
   * umazalo košili. Zkouší se to na obou stranách: v rohu pozadí být
   * musí, uprostřed saka nesmí, a dohromady musí zbyt přesně sako.
   */
  const pozadi = px.pozadiOdKraje(foto);
  let pozadiBodu = 0;
  for (let i = 0; i < pozadi.length; i++) if (pozadi[i]) pozadiBodu += 1;
  const bodVeSaku = pozadi[55 * 80 + 25];
  const bodVRohu = pozadi[0];
  const sakoBodu = 39 * 69;
  ok('pozadí se pozná od kraje, ne podle bílé',
    pozadiBodu === 80 * 100 - sakoBodu && !bodVeSaku && !!bodVRohu,
    `${pozadiBodu} bodů, v saku ${bodVeSaku}, v rohu ${bodVRohu}`);
}

/* ---------- 5b. vzorek látky z fotky ---------- */

{
  /*
   * Motýlek s kostkou není jedna barva. Z fotky se proto vystřihne kousek
   * látky, který se na modelu vydláždí — a musí to být kousek **z
   * produktu**, ne z pozadí a ne z hrany, kde je stín.
   */
  const foto = png.novyObraz(120, 120);
  for (let y = 0; y < 120; y++) {
    for (let x = 0; x < 120; x++) {
      const i = (y * 120 + x) * 4;
      let barva = [250, 250, 248];
      if (x > 30 && x < 90 && y > 30 && y < 90) {
        barva = ((x >> 3) + (y >> 3)) % 2 ? [40, 70, 120] : [230, 230, 225];
      }
      foto.body[i] = barva[0]; foto.body[i + 1] = barva[1];
      foto.body[i + 2] = barva[2]; foto.body[i + 3] = 255;
    }
  }
  const kousek = px.vzorekLatky(foto, 32);
  ok('z fotky se vystřihne kousek látky', !!kousek && kousek.sirka === 32,
    kousek ? `${kousek.sirka}×${kousek.vyska}` : 'nic');
  if (kousek) {
    const barvy = new Set();
    let pozadi = 0;
    for (let i = 0; i < kousek.body.length; i += 4) {
      barvy.add(`${kousek.body[i]},${kousek.body[i + 1]},${kousek.body[i + 2]}`);
      if (kousek.body[i] > 245 && kousek.body[i + 1] > 245) pozadi += 1;
    }
    ok('  a je v něm vzor, ne jedna barva', barvy.size >= 2, `${barvy.size} barev`);
    ok('  a není v něm pozadí fotky', pozadi === 0, `${pozadi} bodů pozadí`);
  }

  /* Fotka bez produktu nesmí vrátit kus pozadí vydávaný za látku */
  const prazdna = png.novyObraz(40, 40);
  for (let i = 0; i < prazdna.body.length; i += 4) {
    prazdna.body[i] = prazdna.body[i + 1] = prazdna.body[i + 2] = 250;
    prazdna.body[i + 3] = 255;
  }
  ok('z fotky bez produktu nevznikne vzorek', px.vzorekLatky(prazdna, 16) === null);
}

/* ---------- 6. model vzhledu a rady ---------- */

console.log('\nvzhled a rady');

{
  const v = zk.vychoziVzhled('dospely');
  const vrstvy = zk.vrstvyVzhledu(v).map(one => one.typ);
  check('vzhled se kreslí odspodu nahoru a sako je nahoře',
    [vrstvy[0], vrstvy[vrstvy.length - 1]], ['postava', 'sako']);
  /* Vlasy a vousy mezi vrstvami nejsou — jsou součástí postavy */
  ok('vlasy ani vousy už nejsou vrstva na prodej',
    !vrstvy.includes('vlasy') && !vrstvy.includes('fousy'), vrstvy.join(' → '));

  /* Vzhled do adresy a zpátky — tudy chodí odkaz v e-mailu */
  const text = zk.vzhledDoTextu({ ...v, nazev: 'Na svatbu' });
  const zpet = zk.vzhledZTextu(text);
  check('vzhled se vejde do adresy a vrátí se stejný',
    [zpet.vek, zpet.telo, zpet.vyskaCm, zpet.kusy.sako.hex, zpet.kusy.kosile.hex],
    [v.vek, v.telo, v.vyskaCm, v.kusy.sako.hex, v.kusy.kosile.hex]);
  ok('a je to krátký text, ne celá databáze', text.length < 200, `${text.length} znaků`);
  check('nesmysl v adrese se neotevře jako prázdný vzhled', zk.vzhledZTextu('blbost'), null);

  /* Rady: černá na černé musí dostat slovo */
  const splyva = zk.poradce({ ...v, kusy: { ...v.kusy, kosile: { varianta: 'klasicka', hex: '#1f2d4d' } } });
  ok('košile v barvě saka dostane varování',
    splyva.some(one => one.typ === 'kosile' && one.druh === 'splyva'),
    splyva.map(one => `${one.typ}:${one.druh}`).join(' '));

  /*
   * Quentino prodává doplňky, ne obleky. Rada u doplňku proto musí
   * ukázat **konkrétní kus z katalogu**, ne odstín: zákazník si nekupuje
   * barvu, kupuje si tuhle kravatu. A bez katalogu nesmí radit vůbec —
   * doporučit kravatu, kterou nemáme, je horší než neporadit nic.
   */
  const KATALOG = [
    { kod: 'KRA1', nazev: 'Kravata burgundská', url: 'https://quentino.cz/p/kra1', cena: '690 Kč',
      cenaCislo: 690, obrazek: '', vzorek: '', typ: 'kravata', varianta: 'kravata',
      hex: '#5b1d26', velikosti: false, skladem: true },
    { kod: 'KRA2', nazev: 'Kravata šalvějová', url: 'https://quentino.cz/p/kra2', cena: '690 Kč',
      cenaCislo: 690, obrazek: '', vzorek: '', typ: 'kravata', varianta: 'kravata',
      hex: '#acc2ab', velikosti: false, skladem: true }
  ];
  const bezKravaty = zk.poradce(v, KATALOG);
  const radaKravata = bezKravaty.find(one => one.typ === 'kravata' && one.druh === 'ladi');
  ok('k obleku se doporučí konkrétní kravata z katalogu',
    !!radaKravata && !!radaKravata.produkt,
    radaKravata ? `${radaKravata.produkt}: ${radaKravata.text}` : 'nic');
  ok('  a je to ta, co k obleku barevně sedne',
    radaKravata?.produkt === 'KRA1', radaKravata?.produkt ?? '—');
  const bezKatalogu = zk.poradce(v, []);
  ok('bez katalogu se kravata nedoporučí vůbec',
    !bezKatalogu.some(one => one.typ === 'kravata'),
    bezKatalogu.map(one => one.typ).join(' · '));

  /* Doplněk, který na podkladu není vidět, je vyhozená koupě */
  const splyvaKravata = zk.poradce({
    ...v, kusy: { ...v.kusy, kravata: { varianta: 'kravata', hex: '#1f2d4d', produkt: 'KRA1' } }
  }, KATALOG);
  const varovani = splyvaKravata.find(one => one.typ === 'kravata' && one.druh === 'splyva');
  ok('kravata v barvě saka dostane varování i náhradu',
    !!varovani && !!varovani.produkt, varovani ? varovani.text : 'nic');

  const pasekIKsandy = zk.poradce({
    ...v,
    kusy: { ...v.kusy, pasek: { varianta: 'kozeny', hex: '#1b1b1d' }, ksandy: { varianta: 'uzke', hex: '#1b1b1d' } }
  });
  ok('pásek a kšandy naráz se rozmluví',
    pasekIKsandy.some(one => one.typ === 'ksandy' && one.druh === 'splyva'));

  /* Do košíku: produkt s velikostmi se naslepo přidat nesmí */
  const bezVelikosti = zk.doKosikuUrl({
    kod: 'A', nazev: '', url: 'https://quentino.cz/p/sako', cena: '', cenaCislo: 0,
    obrazek: '', vzorek: '', typ: 'sako', varianta: '', hex: '', velikosti: false, skladem: true
  });
  ok('produkt bez velikostí se přidá přímo z kabiny',
    bezVelikosti.rovnou && /addtocart=1/.test(bezVelikosti.url), bezVelikosti.url);
  const sVelikostmi = zk.doKosikuUrl({
    kod: 'B', nazev: '', url: 'https://quentino.cz/p/sako', cena: '', cenaCislo: 0,
    obrazek: '', vzorek: '', typ: 'sako', varianta: '', hex: '', velikosti: true, skladem: true
  });
  ok('produkt s velikostmi pošle na detail, ať si zákazník vybere',
    !sVelikostmi.rovnou && !/addtocart/.test(sVelikostmi.url), sVelikostmi.url);

  /* Měřítko výšky: od chodidel a v rozumných mezích */
  const p = { vyskaCm: 180 };
  ok('vyšší postava se zvětší', zk.vyskaMeritko(p, 192) > 1);
  ok('menší postava se zmenší', zk.vyskaMeritko(p, 168) < 1);
  ok('a kraje se zkrotí, ať z toho není karikatura',
    zk.vyskaMeritko(p, 400) <= 1.18 && zk.vyskaMeritko(p, 60) >= 0.82);
}

/* ---------- 7. celý řetěz oblékání ---------- */

console.log('\nřetěz oblékání');

{
  /*
   * Zástupná kresba jde **tou samou cestou** jako skutečné vrstvy: kroky
   * oblékání, rozdíl dvou sousedních, úklid masky, kontrola, že kus leží
   * tam, kam patří. Takže když projde tohle, projde i generování od
   * modelu — a pozná se to bez jediného zaplaceného obrázku.
   */
  db.exec(require(path.join(DIST, 'zkusebna/schema.js')).ZK_SCHEMA);
  const store = require(path.join(DIST, 'zkusebna/store.js'));
  const ukazka = require(path.join(DIST, 'zkusebna/ukazka.js'));

  const vysledek = ukazka.postavUkazku('dospely-bezny');
  ok('celá postava se obleče bez jediné nesedící vrstvy',
    vysledek.nesedi.length === 0 && vysledek.hotovo >= 13,
    `${vysledek.hotovo} vrstev${vysledek.nesedi.length ? ' · ' + vysledek.nesedi[0] : ''}`);

  const vrstvy = store.vrstvy('dospely-bezny');
  const sako = vrstvy.find(one => one.typ === 'sako' && one.varianta === 'jednoradove');
  /*
   * Sako musí vyjít jako **celé sako**, ne jako lem kolem košile. Přesně
   * tohle se jednou stalo: kreslilo se stejnou šedou jako košile pod ním,
   * rozdíl v místě překryvu nebyl žádný a ze saka zbylo 17 % postavy.
   * Od té doby má každý kus při kreslení vlastní výraznou barvu.
   */
  ok('sako vyjde celé, ne jen lem kolem košile',
    !!sako && sako.podil > 0.35, sako ? `${Math.round(sako.podil * 100)} % postavy` : 'chybí');

  const kosile = vrstvy.find(one => one.typ === 'kosile' && one.varianta === 'klasicka');
  ok('košile leží na trupu, ne u nohou',
    !!kosile && kosile.okraje.y < 400 && kosile.okraje.h > 100,
    kosile ? `od ${kosile.okraje.y}, vysoká ${kosile.okraje.h}` : 'chybí');

  /* Varianty jedné vrstvy vychází ze stejného podkladu, ne jedna z druhé */
  const motylek = vrstvy.find(one => one.typ === 'kravata' && one.varianta === 'motylek');
  ok('druhá varianta kravaty není prázdná',
    !!motylek && motylek.stav !== 'nesedi' && motylek.podil > 0,
    motylek ? `${motylek.stav}, ${(motylek.podil * 100).toFixed(1)} %` : 'chybí');

  /*
   * Přegenerovaná postava zahodí, co se na ni oblékalo. Vrstva je rozdíl
   * dvou kroků téhož obrázku — na jiné postavě visí o kus vedle, a
   * v okně by u ní přitom svítilo „hotovo".
   */
  {
    const pred = store.vrstvy('dospely-bezny').length;
    const zahozeno = store.zahodOblekani('dospely-bezny');
    const po = store.vrstvy('dospely-bezny');
    ok('přegenerování postavy zahodí staré oblékání',
      zahozeno === pred - 1 && po.length === 1 && po[0].typ === 'postava',
      `z ${pred} vrstev zbyla ${po.length}`);
    ok('  a kroky oblékání taky', store.kroky('dospely-bezny').length === 1);
    /* Zpátky, ať má zbytek zkoušky na čem měřit */
    ukazka.postavUkazku('dospely-bezny');

  /*
   * Halo kolem regaty (Patrik, 20. 12.): okraj šablony je světlejší než
   * látka (světlo od pozadí). Okraj má převzít světlo zevnitř a zmenšení
   * nesmí míchat barvu průhledných bodů do okraje.
   */
  {
    const w = 20; const h = 6;
    const t = { sirka: w, vyska: h, body: new Uint8Array(w * h * 4) };
    for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
      const i = (y * w + x) * 4;
      const a = x < 8 ? 255 : x < 12 ? 255 - (x - 7) * 50 : 0;
      const v = x < 8 ? 120 : 230; /* světlý lem na okraji */
      t.body[i] = v; t.body[i + 1] = v; t.body[i + 2] = v; t.body[i + 3] = a;
    }
    const c = require(path.join(DIST, 'zkusebna/vykresleni.js')).bezSvetlehoLemu(t);
    const okraj = (6 * w + 9) * 4;
    check('okraj šablony bez světlého lemu', c.body[(2 * w + 9) * 4], 120);
    const al = x => c.body[(2 * w + x) * 4 + 3];
    const puv = x => t.body[(2 * w + x) * 4 + 3];
    ok('průhlednost okraje užší (strmější), ale ne skokem', al(11) < puv(11) && al(9) > puv(9) && al(11) > 0 && al(9) < 255);
    void okraj;
    const kus = { sirka: 4, vyska: 1, body: new Uint8Array([200, 200, 200, 255, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0]) };
    const m = px.prevzorkuj(kus, 2, 1);
    check('zmenšení: okraj nezčerná od průhledných bodů', m.body[0], 200);
    const z = px.zmensi(kus, 2);
    check('zmenšení na půl: barva vážená průhledností', [z.body[0], z.body[3]], [200, 128]);
  }

  /*
   * Regata z fotky (Patrik, 20. 12.: „regata má většinou i druhou fotku,
   * kde jde vidět celá"): na bílém pozadí se najde celá regata, pásek
   * kolem krku se odřízne; fotka na košili (široká bílá plocha) se
   * nepoužije. Na modelu regata nevyleze ze šablony (pod límec).
   */
  {
    const reg = require(path.join(DIST, 'zkusebna/regata.js'));
    const W = 300; const H = 600;
    const fotka = (sKosili) => {
      const o = { sirka: W, vyska: H, body: new Uint8Array(W * H * 4).fill(255) };
      const bod = (x, y, c) => { const i = (y * W + x) * 4; o.body[i] = c[0]; o.body[i + 1] = c[1]; o.body[i + 2] = c[2]; };
      for (let y = 0; y < H; y++) {
        let pul = 0;
        if (y >= 10 && y < 40) pul = 90 - (y - 10); /* pásek kolem krku — široká smyčka */
        else if (y >= 40 && y < 140) pul = 36; /* uzel */
        else if (y >= 140 && y < 170) pul = 14; /* krček */
        else if (y >= 170 && y < 480) pul = 14 + Math.min(26, (y - 170) * 0.2); /* list */
        else if (y >= 480 && y < 560) pul = Math.max(1, 40 * (560 - y) / 80); /* špička */
        for (let x = 150 - Math.round(pul); x < 150 + Math.round(pul); x++) bod(x, y, (y >= 10 && y < 40 && Math.abs(x - 150) < 60) ? [255, 255, 255] : [90 + ((x + y) % 7), 120, 100]);
        if (sKosili && y < 420) for (let x = 40; x < 260; x++) if (Math.abs(x - 150) > (y < 140 ? 36 : 20)) bod(x, y, [235, 236, 238]);
      }
      return o;
    };
    const n = reg.najdiRegatu(fotka(false));
    ok('regata na bílém: najde se celá', !!n && !n.duvod, n && n.duvod);
    ok('regata na bílém: pásek kolem krku odříznutý, uzel celý', !!n && n.ram.y >= 38 && n.ram.y <= 44, n && JSON.stringify(n.ram));
    ok('regata na bílém: špička dole celá', !!n && n.ram.y + n.ram.h >= 555, n && JSON.stringify(n.ram));
    check('regata na bílém: šířka uzlu', n && n.uzelSirka, 72);
    const s = reg.najdiRegatu(fotka(true));
    ok('regata na košili: nepoužije se', !s || !!s.duvod, s && s.duvod);
    /* Šablona: uzel 20 bodů, krček 12, list 36 */
    const tw = 100; const th = 200;
    const tvar = { sirka: tw, vyska: th, body: new Uint8Array(tw * th * 4) };
    for (let y = 20; y < 180; y++) {
      const pul = y < 50 ? 10 : y < 60 ? 6 : 18;
      for (let x = 50 - pul; x < 50 + pul; x++) tvar.body[(y * tw + x) * 4 + 3] = 255;
    }
    const z = reg.regataZFotky([fotka(true), fotka(false)], tvar);
    ok('regata z fotky se posadí do šablony', !!z);
    let mimo = 0; let uvnitr = 0;
    for (let y = 0; y < th; y++) for (let x = 0; x < tw; x++) {
      const a = z.body[(y * tw + x) * 4 + 3];
      if (!a) continue;
      let blizko = false;
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
        const xx = x + dx; const yy = y + dy;
        if (xx >= 0 && yy >= 0 && xx < tw && yy < th && tvar.body[(yy * tw + xx) * 4 + 3]) blizko = true;
      }
      if (blizko) uvnitr += 1; else mimo += 1;
    }
    ok('regata z fotky nevyleze ze šablony (límec)', mimo === 0 && uvnitr > 1500, `${mimo} mimo, ${uvnitr} uvnitř`);
    const radek = y => { let a = -1; let b = -1; for (let x = 0; x < tw; x++) if (z.body[(y * tw + x) * 4 + 3] > 128) { if (a < 0) a = x; b = x; } return [a, b]; };
    const [ua, ub] = radek(35);
    ok('uzel regaty uprostřed šablony a v její šířce', Math.abs((ua + ub) / 2 - 49.5) <= 1.5 && ub - ua + 1 >= 18, `${ua}–${ub}`);
    check('barva regaty z fotky', [z.body[(100 * tw + 50) * 4 + 1], z.body[(100 * tw + 50) * 4 + 2]], [120, 100]);
    const vyk = require(path.join(DIST, 'zkusebna/vykresleni.js'));
    check('regata se automaticky kreslí z fotky (bez AI)', vyk.zpusobAutomaticky('X', -1, 'regata', true), 'fotka');
    /* Patrik (20. 12.): nikdy pánský motýlek na dítěti, ani MINI na velkém dítěti */
    const vv = zk.vekyVyrobku;
    check('pro koho: MINI motýlek jen kojenec', vv('kravata', 'motylek-mini', [], ['kojenec', 'dite']), ['kojenec']);
    check('pro koho: dětský motýlek jen větší dítě', vv('kravata', 'motylek-detsky', [], ['dite', 'kojenec']), ['dite']);
    check('pro koho: dětská kravata jen dítě', vv('kravata', 'kravata-6', [], ['dite', 'kojenec']), ['dite']);
    check('pro koho: úzká pánská kravata dospělý', vv('kravata', 'kravata-6', [], ['dospely']), ['dospely']);
    check('pro koho: dětské kšandy dítě i kojenec', vv('ksandy', 'uzke', [], ['dite', 'kojenec']), ['dite', 'kojenec']);
    check('pro koho: dětské kšandy s dětským motýlkem jen dítě', vv('ksandy', 'uzke', [{ typ: 'kravata', varianta: 'motylek-detsky' }], ['dite', 'kojenec']), ['dite']);
    check('pro koho: pánský motýlek dospělý', vv('kravata', 'motylek', [], ['dospely']), ['dospely']);
    /* Patrik (21. 12.): „kapesníčky můžou být i pro větší dítě" */
    check('pro koho: kapesníček dospělý i větší dítě (ne kojenec)', vv('kapesnicek', 'spicka', [], ['dospely']), ['dospely', 'dite']);
    check('pro koho: sada pánská kravata s kapesníčkem jen dospělý', vv('kravata', 'kravata', [{ typ: 'kapesnicek', varianta: 'spicka' }], ['dospely']), ['dospely']);
    /* Doplňky mimo model (Patrik, 21. 12.): druh z názvu a kategorie, sady ne; svatební kolekce; fotky se společným začátkem */
    {
      const pr = require(path.join(DIST, 'zkusebna/produkty.js'));
      check('doplňky mimo model: knoflíčky, stuha, do klopy, ponožky; sada a kravata ne',
        [pr.druhExtra('Barevné manžetové knoflíčky s květy', ['Doplňky', 'Manžetové knoflíčky']),
          pr.druhExtra('Barevná dámská stuha s květy', ['Doplňky', 'Stuhy']),
          pr.druhExtra('Tmavě modrá květinka do klopy', ['Doplňky']),
          pr.druhExtra('Tmavě modré pánské ponožky', ['Ponožky', 'Jednobarevné ponožky']),
          pr.druhExtra('Pánská dárková sada – kravata, kapesníček a manžetové knoflíčky', ['Dárkové Sety']),
          pr.druhExtra('Vínová pánská kravata', ['Kravaty'])],
        ['manzetove', 'stuha', 'klopa', 'ponozky', null, null]);
      check('svatební kolekce z kategorií', pr.kolekceZKategorii(['Doplňky', 'Kolekce', 'Noční modrá svatba', 'Smaragdová elegance svatby']), ['Noční modrá svatba', 'Smaragdová elegance svatby']);
      const vs = require(path.join(DIST, 'kabina/vystav.js'));
      const sf = vs.seznamFotek(['A', 'B', 'C'], k => (k === 'C' ? [] : [`https://cdn.example.cz/a/${k}1.png`, `https://cdn.example.cz/b/${k}2.png`, 'vlastni:A/x.png']));
      check('fotky pro náhled: společný začátek jednou, vlastní fotky ne', sf, { p: 'https://cdn.example.cz/', f: { A: ['a/A1.png', 'b/A2.png'], B: ['a/B1.png', 'b/B2.png'] } });
    }
    /* Jednorázově: uložený „vzorek" u regaty se zapomene, jiný způsob zůstává */
    const st = require(path.join(DIST, 'zkusebna/store.js'));
    const dbm = require(path.join(DIST, 'db.js'));
    st.zapisProdukt({ kod: 'REGTEST', typ: 'kravata', varianta: 'regata', hex: '#dddddd', vzorek: '', vzorekCm: 3, rucne: false, velikosti: false, schvaleno: true });
    const zal = st.produktyRows().find(r => r.kod === 'REGTEST');
    {
      st.ulozZpusob(zal.kod, -1, 'vzorek');
      dbm.setSetting('zk_regaty_z_fotky', '0');
      check('uložený vzorek u regaty se po aktualizaci zapomene', vyk.zpusobKresleni(zal.kod, -1, 'regata', true), 'fotka');
      st.ulozZpusob(zal.kod, -1, 'vzorek');
      check('…ale jen jednou (znovu vybraný vzorek platí)', vyk.zpusobKresleni(zal.kod, -1, 'regata', true), 'vzorek');
      st.ulozZpusob(zal.kod, -1, '');
      dbm.getDb().prepare('DELETE FROM zk_produkty WHERE kod = ?').run('REGTEST');
    }
  }
  }

  /* A složený vzhled má barvu, kterou si zákazník vybral */
  const slozeno = px.slozeni(
    zk.vrstvyVzhledu(zk.vychoziVzhled('dospely'))
      .map(one => {
        const v = vrstvy.find(r => r.typ === one.typ && r.varianta === one.varianta && r.soubor);
        if (!v) return null;
        return {
          obraz: png.nacti(fs.readFileSync(v.soubor)),
          hex: zk.vrstvaDef(one.typ).barvitelna ? one.hex : ''
        };
      })
      .filter(Boolean),
    store.postava('dospely-bezny').sirka,
    store.postava('dospely-bezny').vyska
  );
  let kusuSako = 0;
  const hledana = zk.hexNaRgb('#1f2d4d');
  for (let i = 0; i < slozeno.body.length; i += 4) {
    if (slozeno.body[i] === hledana.r && slozeno.body[i + 1] === hledana.g
      && slozeno.body[i + 2] === hledana.b) kusuSako += 1;
  }
  ok('na složeném modelu je přesně zvolená barva saka',
    kusuSako > 500, `${kusuSako} bodů v rgb(31, 45, 77)`);
}

/* ---------- 7b. šablony zboží a kulisa z jednoho obrázku ---------- */

console.log('\nšablony zboží');

{
  /*
   * Patrik (23. 11.): vrstvy od modelu na sebe nepasovaly. Teď se
   * kulisa vyřízne z jednoho obrázku postavy a zboží je šablona
   * v rozměrech z katalogu.
   */
  const store = require(path.join(DIST, 'zkusebna/store.js'));
  const sablony = require(path.join(DIST, 'zkusebna/sablony.js'));
  const produkty = require(path.join(DIST, 'zkusebna/produkty.js'));
  const ukazka = require(path.join(DIST, 'zkusebna/ukazka.js'));
  ukazka.postavUkazku('dospely-bezny');
  const vrstvy = store.vrstvy('dospely-bezny');
  const najdi = (typ, varianta) => vrstvy.find(one => one.typ === typ && one.varianta === varianta);
  const nactiMasku = v => {
    const o = png.nacti(fs.readFileSync(v.soubor));
    const m = new Uint8Array(o.sirka * o.vyska);
    for (let i = 0; i < m.length; i++) m[i] = o.body[i * 4 + 3] > 128 ? 255 : 0;
    return { o, m };
  };

  /* Kulisa z jednoho obrázku: košile, kalhoty a boty se nepřekrývají a postava nemá kreslicí barvu */
  const kosile = najdi('kosile', 'klasicka');
  const kalhoty = najdi('kalhoty', 'oblekove');
  const boty = najdi('boty', 'spolecenske');
  ok('košile, kalhoty i boty se vyříznou z obrázku postavy',
    [kosile, kalhoty, boty].every(v => v && v.stav === 'hotovo' && /z obrázku postavy/.test(v.zadani)),
    [kosile, kalhoty, boty].map(v => v ? v.stav : 'chybí').join(' · '));
  {
    const a = nactiMasku(kosile).m;
    const b = nactiMasku(kalhoty).m;
    let spolecne = 0;
    for (let i = 0; i < a.length; i++) if (a[i] && b[i]) spolecne += 1;
    ok('  a navzájem se nepřekrývají (jsou z jednoho obrázku)', spolecne === 0, `${spolecne} bodů`);
    const postava = png.nacti(fs.readFileSync(najdi('postava', 'zaklad').soubor));
    const purpur = px.maskaBarvy(postava, zk.signalniBarva('kosile'));
    let zbylo = 0;
    for (let i = 0; i < purpur.length; i++) if (purpur[i]) zbylo += 1;
    ok('  v postavě nezůstal kreslicí lem kolem košile', zbylo === 0, `${zbylo} bodů`);
  }

  /* Šablony: každá varianta zboží je, zadarmo a na bodech postavy */
  const zbozi = zk.ZK_VRSTVY.filter(d => d.sablona).flatMap(d => d.varianty.map(v => [d.typ, v.id]));
  const chybi = zbozi.filter(([t, v]) => { const x = najdi(t, v); return !x || x.stav !== 'hotovo'; });
  ok('každá varianta zboží má šablonu', chybi.length === 0, `${zbozi.length} šablon${chybi.length ? ', chybí ' + chybi.join(' ') : ''}`);
  ok('  model se na ně neptá — v plánu generování nejsou',
    require(path.join(DIST, 'zkusebna/vrstvy.js')).plan('dospely-bezny', false, 'vse')
      .every(one => !zk.vrstvaDef(one.typ).sablona && zk.vrstvaDef(one.typ).zPostavy !== one.varianta));

  const kotvy = sablony.kotvyPostavy('dospely-bezny').kotvy;
  const sirka = (typ, varianta) => najdi(typ, varianta).okraje.w;
  const k5 = sirka('kravata', 'kravata-5');
  const k9 = sirka('kravata', 'kravata-9');
  ok('kravata 9 cm je o tolik širší než pětka, o kolik má být',
    Math.abs(k9 / k5 - 9 / 5) < 0.15, `${k5} → ${k9} bodů (${(k9 / k5).toFixed(2)}×)`);
  ok('  a na postavě má svou skutečnou šířku',
    Math.abs(k9 / kotvy.naCm - 9) < 0.8, `${(k9 / kotvy.naCm).toFixed(1)} cm`);
  const kravata = najdi('kravata', 'kravata');
  ok('kravata visí od límce a končí u pasu',
    Math.abs(kravata.okraje.y - kotvy.limec.y) < kotvy.naCm
    && Math.abs(kravata.okraje.y + kravata.okraje.h - kotvy.pas) < 1.5 * kotvy.naCm,
    `od ${kravata.okraje.y} (límec ${Math.round(kotvy.limec.y)}) do ${kravata.okraje.y + kravata.okraje.h} (pas ${Math.round(kotvy.pas)})`);
  ok('motýlek pánský > dětský > MINI',
    sirka('kravata', 'motylek') > sirka('kravata', 'motylek-detsky') && sirka('kravata', 'motylek-detsky') > sirka('kravata', 'motylek-mini'));
  {
    /* Šířka jednoho pásku kšand: řádek v půlce mezi ramenem a pasem */
    const pasek = varianta => {
      const { o, m } = nactiMasku(najdi('ksandy', varianta));
      const y = Math.round((kotvy.ramenoL.y + kotvy.pas) / 2);
      let n = 0;
      for (let x = 0; x < Math.round(kotvy.limec.x); x++) if (m[y * o.sirka + x]) n += 1;
      return n / kotvy.naCm;
    };
    const [u, s2, e] = ['uzke', 'siroke', 'extra'].map(pasek);
    ok('kšandy 2,5 / 3,5 / 4 cm mají na postavě tu šířku',
      Math.abs(u - 2.5) < 0.6 && Math.abs(s2 - 3.5) < 0.6 && Math.abs(e - 4) < 0.6,
      `${u.toFixed(1)} / ${s2.toFixed(1)} / ${e.toFixed(1)} cm`);
    /* Kšandy jen po košili a kalhotách — ne na krku */
    const { o, m } = nactiMasku(najdi('ksandy', 'siroke'));
    let nadLimcem = 0;
    for (let y = 0; y < Math.round(kotvy.limec.y) - 2; y++) for (let x = 0; x < o.sirka; x++) if (m[y * o.sirka + x]) nadLimcem += 1;
    ok('  a nad límcem z nich nic není', nadLimcem === 0, `${nadLimcem} bodů`);
  }
  {
    /* Mapa světla má látku na polotónu — jinak by vyšla jiná barva, než jaká se vybrala */
    const { o, m } = nactiMasku(najdi('kravata', 'kravata'));
    const hodnoty = [];
    for (let i = 0; i < m.length; i++) if (m[i]) hodnoty.push(o.body[i * 4]);
    hodnoty.sort((a, b) => a - b);
    const median = hodnoty[Math.floor(hodnoty.length / 2)];
    ok('látka šablony leží na polotónu (barva vyjde přesně)', Math.abs(median - 128) <= 8, `medián ${median}`);
  }

  /* Ruční posun bodu šablony posune */
  {
    const pred = najdi('kravata', 'kravata').okraje.x;
    const p0 = store.postava('dospely-bezny');
    sablony.ulozRucneKotvy('dospely-bezny', { limec: [(kotvy.limec.x + 4 * kotvy.naCm) / p0.sirka, kotvy.limec.y / p0.vyska] });
    sablony.vygenerujSablony('dospely-bezny');
    const po = store.vrstvy('dospely-bezny').find(one => one.typ === 'kravata' && one.varianta === 'kravata').okraje.x;
    ok('posunutý bod límce posune kravatu', Math.abs(po - pred - 4 * kotvy.naCm) < 2, `${pred} → ${po}`);
    sablony.ulozRucneKotvy('dospely-bezny', null);
    sablony.vygenerujSablony('dospely-bezny');
  }

  /* Barvy z názvu pro doporučení v kabině: podklad i vzor, delší výraz napřed */
  {
    const { barvyZNazvu } = require(path.join(DIST, 'zkusebna/latka.js'));
    const b1 = barvyZNazvu('Bílý pánský bavlněný motýlek s vínově růžovými kvítky');
    const b2 = barvyZNazvu('Tmavě modrá kravata se světle modrými puntíky');
    ok('barvy z názvu: bílá, bordó, růžová; tmavě a světle modrá bez obyčejné modré',
      JSON.stringify(b1) === JSON.stringify(['#f1ede3', '#5e1f2e', '#e07fa0']) && JSON.stringify(b2) === JSON.stringify(['#1f2d4d', '#8fb3dc']),
      JSON.stringify([b1, b2]));
  }

  /* Živý náhled bodů (21. 12.): doplňky zvlášť, s body z tahu, nic se neuloží */
  {
    const p0 = store.postava('dospely-bezny');
    const n0 = sablony.nahledSablon('dospely-bezny', 2);
    const n1 = sablony.nahledSablon('dospely-bezny', 2, undefined, { limec: [(kotvy.limec.x + 3 * kotvy.naCm) / p0.sirka, kotvy.limec.y / p0.vyska] }, true);
    const v = (n, co) => n.vrstvy.find(one => one.co === co);
    ok('živý náhled: kulisa a čtyři doplňky zvlášť, každý jen ve svém obdélníku',
      !!n0.pozadiBez && !!n0.pozadiSe && ['ksandy', 'kravata', 'motylek', 'kapesnicek'].every(co => !!v(n0, co))
        && v(n0, 'motylek').w < 0.2 && v(n0, 'motylek').obr === 1 && v(n0, 'kravata').obr === 0,
      n0.vrstvy.map(one => `${one.co} ${one.w.toFixed(3)}×${one.h.toFixed(3)}`).join(', '));
    const posun = (v(n1, 'motylek').l - v(n0, 'motylek').l) * p0.sirka;
    ok('  s límcem z tahu je motýlek o 3 cm vedle, kulisa se nekreslí a body se neuloží',
      Math.abs(posun - 3 * kotvy.naCm) < 2 && !n1.pozadiBez && Object.keys(sablony.rucneKotvy('dospely-bezny')).length === 0,
      `${posun.toFixed(1)} bodů (3 cm = ${(3 * kotvy.naCm).toFixed(1)})`);
  }

  /* Čára ořezu kapesníčku: otočí se tak, že střed hrudi je na ořezané straně */
  {
    const p0 = store.postava('dospely-bezny');
    const navrh = sablony.navrhOrezu(kotvy, p0.sirka, p0.vyska);
    const ulozena = sablony.ulozOrezKapesnicku('dospely-bezny', [navrh[2], navrh[3], navrh[0], navrh[1]]);
    const str = sablony.__test.strana;
    const hrud = str(ulozena, kotvy.limec.x, kotvy.kapsa.y, p0.sirka, p0.vyska);
    const venku = str(ulozena, kotvy.kapsa.x + 3 * kotvy.naCm, kotvy.kapsa.y, p0.sirka, p0.vyska);
    ok('čára ořezu: střed hrudi na ořezané straně, vnější kraj kapsy zůstává', hrud < 0 && venku > 0, `${hrud.toFixed(1)} / ${venku.toFixed(1)}`);
    const o = png.novyObraz(40, 40);
    for (let i = 0; i < o.body.length; i += 4) o.body[i + 3] = 255;
    /* Svislá čára x = 20 (díly 0,5 na plátně 40 × 40), shora dolů: zůstane levá půlka obrázku */
    sablony.orizniKapesnicek(o, [0.5, 0, 0.5, 1], 40, 40, 0, 0, 1);
    ok('  ořez kapesníčku: jedna strana čáry zmizí, druhá zůstane, okraj vyhlazený',
      o.body[(10 * 40 + 5) * 4 + 3] === 255 && o.body[(10 * 40 + 35) * 4 + 3] === 0,
      `${o.body[(10 * 40 + 5) * 4 + 3]} / ${o.body[(10 * 40 + 35) * 4 + 3]}`);
    const manifest = require(path.join(DIST, 'zkusebna/manifest.js'));
    const sKotvami = manifest.kabina(() => 'x', 5).postavy.find(one => one.id === 'dospely-bezny');
    ok('  kabina dostane čáru v bodech postavy', !!sKotvami?.kotvy?.orez && sKotvami.kotvy.orez.length === 4, JSON.stringify(sKotvami?.kotvy?.orez));
    sablony.ulozOrezKapesnicku('dospely-bezny', null);
    ok('  bez čáry bez ořezu', sablony.orezKapesnicku('dospely-bezny') === null);
  }

  /* Zařazení podle katalogu: šířka z parametru, rozměr motýlka z popisu */
  const rz = produkty.__test.rozmerZTextu;
  check('šířka kravaty z parametru „Šířka: 7cm"', rz([{ nazev: 'Šířka', hodnota: '7cm' }], '').sirkaCm, 7);
  check('šířka kšand „2,5cm"', rz([{ nazev: 'Šířka', hodnota: '2,5cm' }], '').sirkaCm, 2.5);
  check('rozměr motýlka z popisu', rz([], '<p>Elegantní motýlek. Rozměry: 12 × 5,5 cm.</p>'), { sirkaCm: 12, vyskaCm: 5.5 });
  check('rozměr motýlka „Rozměry motýlku jsou 9 × 4,5 cm"', rz([], '<p>Rozměry motýlku jsou 9&nbsp;× 4,5 cm.</p>'), { sirkaCm: 9, vyskaCm: 4.5 });
  check('rozměr „rozměry uvázaného motýlku přibližně 12 × 6 cm"', rz([], 'rozměry uvázaného motýlku přibližně 12 × 6 cm'), { sirkaCm: 12, vyskaCm: 6 });
  check('MINI 6 × 4 cm → šablona MINI', zk.variantaPodleRozmeru('kravata', 'motylek', { sirkaCm: 6, vyskaCm: 4 }), 'motylek-mini');
  check('dětský 10 × 5 cm → dětská šablona', zk.variantaPodleRozmeru('kravata', 'motylek', { sirkaCm: 10, vyskaCm: 5 }), 'motylek-detsky');
  check('šablony motýlků mají rozměr z e-shopu (MINI 6 × 4, dětský 9 × 4,5)',
    [zk.sablonaPro('kravata', 'motylek-mini').sirkaCm, zk.sablonaPro('kravata', 'motylek-detsky').sirkaCm], [6, 9]);
  {
    /* Regata se nosí pod vestou — bez vesty ji kabina dostane sama */
    const v = { vek: 'dospely', telo: 'bezny', vyskaCm: 180, kusy: { kosile: { varianta: 'klasicka', hex: '#ffffff' }, kravata: { varianta: 'regata', hex: '#802030' } } };
    const typy = zk.vrstvyVzhledu(v).map(one => one.typ);
    ok('regata bez vesty dostane vestu (nad regatou)', typy.includes('vesta') && typy.indexOf('vesta') > typy.indexOf('kravata'), typy.join(','));
    /* Patrik (30. 11.): „motýlek se ukazuje pod vestou… jen kravata jde pod vestu" */
    const sMotylkem = { ...v, kusy: { ...v.kusy, kravata: { varianta: 'motylek', hex: '#802030' }, vesta: { varianta: 'klasicka', hex: '#222222' },
      sako: { varianta: 'jednoradove', hex: '#111111' }, kapesnicek: { varianta: 'spicka', hex: '#ffffff' } }, sako: 'vidi' };
    const poradi = zk.vrstvyVzhledu(sMotylkem).map(one => one.typ);
    ok('motýlek je nad vestou i sakem, kapesníček poslední', poradi.indexOf('kravata') > poradi.indexOf('vesta')
      && poradi.indexOf('kravata') > poradi.indexOf('sako') && poradi[poradi.length - 1] === 'kapesnicek', poradi.join(','));
    v.kusy.kravata.varianta = 'kravata';
    ok('obyčejná kravata vestu nedostane', !zk.vrstvyVzhledu(v).some(one => one.typ === 'vesta'));
  }
  const zarad = produkty.__test.zarad;
  check('kravata 6 cm → šablona šestky', zarad('Šedá pánská kravata', 'Kravaty', { sirkaCm: 6 }).varianta, 'kravata-6');
  check('kravata bez rozměru → sedmička (nejčastější)', zarad('Fialová pánská kravata matná', 'Kravaty').varianta, 'kravata');
  check('dětská kravata → šestka', zarad('Světle modrá dětská kravata', 'Dětské kravaty').varianta, 'kravata-6');
  check('pletená kravata', zarad('Černá pletená kravata', 'Pletené kravaty').varianta, 'pletena');
  check('dětský motýlek', zarad('Světle modrý dětský motýlek matný', 'Dětské motýlky').varianta, 'motylek-detsky');
  check('MINI motýlek', zarad('Světle modrý dětský MINI motýlek matný', 'Dětské motýlky').varianta, 'motylek-mini');
  {
    /* Motýlek s kapesníčkem je motýlek — a kapesníček je další kus sady, ne zapomenutý */
    const z = zarad('Tmavě hnědý pánský motýlek s vyšívaným vzorem a kapesníčkem', 'Motýlky');
    check('motýlek s kapesníčkem je motýlek (a kapesníček kus sady)',
      { typ: z.typ, varianta: z.varianta, casti: z.casti }, { typ: 'kravata', varianta: 'motylek', casti: [{ typ: 'kapesnicek', varianta: 'spicka' }] });
  }
  check('regata s kapesníčkem je regata', zarad('Vínově červená svatební regata s kapesníčkem', 'Regaty').varianta, 'regata');
  check('kšandy 2,5 cm → úzké', zarad('Světle modré pánské kšandy', 'Kšandy', { sirkaCm: 2.5 }).varianta, 'uzke');
  check('široké kšandy bez rozměru → 3,5 cm', zarad('Bílé pánské široké kšandy', 'Kšandy').varianta, 'siroke');
  check('kšandy 4 cm → extra široké', zarad('Černé pánské kšandy', 'Kšandy', { sirkaCm: 4 }).varianta, 'extra');

  /* K sedmičce se nabízí i šestka, ale ne motýlek */
  const nabidka = zk.produktyKVrstve([
    { kod: 'A', typ: 'kravata', varianta: 'kravata-6', hex: '#222222', cenaCislo: 1 },
    { kod: 'B', typ: 'kravata', varianta: 'motylek', hex: '#222222', cenaCislo: 1 }
  ], 'kravata', '', 'kravata').map(one => one.kod);
  check('k sedmičce se nabízí i šestka, ale ne motýlek', nabidka, ['A']);
}

/* ---------- 7c. textura, sako na postavě, body pro kabinu ---------- */

console.log('\ntextura a sako');

{
  const produkty = require(path.join(DIST, 'zkusebna/produkty.js'));
  const vrstvy = require(path.join(DIST, 'zkusebna/vrstvy.js'));
  const sablony = require(path.join(DIST, 'zkusebna/sablony.js'));
  const manifest = require(path.join(DIST, 'zkusebna/manifest.js'));

  /*
   * Patrik (23. 11.): textura kravaty „nevypadá vůbec jak by měla".
   * Vzorek se dláždil se švy a bod na bod. Teď je zrcadlený (navazuje)
   * a nese, kolik centimetrů látky ukazuje.
   */
  const kus = png.novyObraz(5, 4);
  for (let i = 0; i < 20; i++) { kus.body[i * 4] = i * 12; kus.body[i * 4 + 1] = 255 - i * 9; kus.body[i * 4 + 2] = 40; kus.body[i * 4 + 3] = 255; }
  const dlazdice = produkty.__test.zrcadli(kus);
  const bod = (o, x, y) => [o.body[(y * o.sirka + x) * 4], o.body[(y * o.sirka + x) * 4 + 1]].join(',');
  ok('vzorek se zrcadlí do dlaždice, která navazuje na všech stranách',
    dlazdice.sirka === 10 && bod(dlazdice, 0, 1) === bod(dlazdice, 9, 1) && bod(dlazdice, 2, 0) === bod(dlazdice, 2, 7));
  {
    /* Fotka: bílé pozadí, uprostřed vzorovaná látka */
    const foto = png.novyObraz(900, 900);
    for (let y = 0; y < 900; y++) for (let x = 0; x < 900; x++) {
      const i = (y * 900 + x) * 4;
      const na = x > 150 && x < 750 && y > 150 && y < 750;
      const kytka = na && ((x >> 4) + (y >> 4)) % 3 === 0;
      const v = na ? (kytka ? [230, 200, 60] : [40, 50, 90]) : [255, 255, 255];
      foto.body[i] = v[0]; foto.body[i + 1] = v[1]; foto.body[i + 2] = v[2]; foto.body[i + 3] = 255;
    }
    const latka = produkty.__test.vzorekZFotky(foto, 'kravata', 'kravata');
    let kytek = 0;
    if (latka) for (let i = 0; i < latka.obraz.body.length; i += 4) if (latka.obraz.body[i] > 200) kytek += 1;
    /* Pravidelný vzor dá přesný raport (malá dlaždice, 8. 12.) — měřítko musí sedět s velikostí */
    ok('vzorek je se vzorem (ne kus jednobarevného podkladu) a ví, kolik cm ukazuje',
      !!latka && latka.obraz.sirka >= 32 && kytek > 0 && latka.obraz.sirka / latka.cm > 30 && latka.obraz.sirka / latka.cm < 100,
      latka ? `${latka.obraz.sirka} bodů = ${latka.cm} cm, ${kytek} bodů kytek` : 'nic');
  }

  /*
   * Sako na postavě: rukávy musí zakrýt rukávy košile vedle trupu a
   * nesmí zakrýt ruce. Patrik (23. 11.): sako mělo rukávy jako s rukama
   * v kapsách a u dítěte bylo o číslo větší.
   */
  {
    const W = 200; const H = 400;
    const zaklad = png.novyObraz(W, H);
    const kosile = new Uint8Array(W * H);
    const kalhoty = new Uint8Array(W * H);
    for (let y = 60; y < 400; y++) for (let x = 40; x < 160; x++) zaklad.body[(y * W + x) * 4 + 3] = 255;
    /* trup 70–130, ruce (rukávy) 40–68 a 132–160 od 60 do 200, pod tím dlaně do 230 */
    for (let y = 60; y < 200; y++) for (let x = 40; x < 160; x++) kosile[y * W + x] = 255;
    for (let y = 200; y < 400; y++) for (let x = 70; x < 130; x++) kalhoty[y * W + x] = 255;
    const kuze = vrstvy.__test.holaKuze(zaklad, [kosile, kalhoty]);
    const kotvy = { limec: { x: 100, y: 60 }, pas: 200, naCm: 2 };
    const sako = (zakryj) => {
      const o = png.novyObraz(W, H);
      for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (zakryj(x, y)) o.body[(y * W + x) * 4 + 3] = 255;
      return o;
    };
    const dobre = sako((x, y) => y >= 60 && y < 225 && (x >= 40 && x < 160) && !(y > 205 && (x < 70 || x >= 130)));
    const kapsy = sako((x, y) => y >= 60 && y < 225 && x >= 66 && x < 134);
    const velke = sako((x, y) => y >= 60 && y < 260 && x >= 38 && x < 162);
    check('sako, které sedí, projde', vrstvy.__test.sedeniKulisy('sako', zaklad, dobre, kosile, kalhoty, kuze, kotvy), '');
    ok('sako s rukama v kapsách neprojde a řekne proč',
      /Rukávy saka nesedí/.test(vrstvy.__test.sedeniKulisy('sako', zaklad, kapsy, kosile, kalhoty, kuze, kotvy)));
    ok('sako o číslo větší (zakrývá ruce) neprojde',
      /velké/.test(vrstvy.__test.sedeniKulisy('sako', zaklad, velke, kosile, kalhoty, kuze, kotvy)));
  }

  /* Kabina dostane změřené body: podle pasu ořízne model, podle nich ukáže „přidat" */
  require(path.join(DIST, 'zkusebna/ukazka.js')).postavUkazku('dospely-bezny');
  const data = manifest.kabina(() => 'x', 10, {});
  const k = (data.postavy.find(one => one.id === 'dospely-bezny') || {}).kotvy;
  const m = sablony.kotvyPostavy('dospely-bezny').kotvy;
  ok('kabina dostane body postavy (pas, kravata, kšandy, kapsa)',
    !!k && Math.abs(k.pas - m.pas) <= 1 && k.kravata[1] > m.limec.y && k.kapesnicek[0] > m.limec.x,
    k ? JSON.stringify(k) : 'chybí');
}

/* ---------- 7d. sady, kov kšand, regata, kapesníček ---------- */

console.log('\nsady a šablony podle výrobků');

{
  const produkty = require(path.join(DIST, 'zkusebna/produkty.js'));
  const sablony = require(path.join(DIST, 'zkusebna/sablony.js'));
  const store = require(path.join(DIST, 'zkusebna/store.js'));
  const vrstvy = require(path.join(DIST, 'zkusebna/vrstvy.js'));
  const manifest = require(path.join(DIST, 'zkusebna/manifest.js'));
  const vystav = require(path.join(DIST, 'kabina/vystav.js'));
  const zarad = produkty.__test.zarad;

  /*
   * Patrik (23. 11.): „u sady kšandy+motýlek se zobrazí jen kšandy" a
   * u dárkových sad se na model dláždila fotka s víc věcmi. Sada se
   * pozná, dostane kusy a do kabiny jde až po kontrole.
   */
  const sada = zarad('Pánské kšandy a motýlek - sada vínová', 'Sady');
  ok('sada kšandy + motýlek: hlavní kus kšandy, motýlek jako další kus',
    sada.typ === 'ksandy' && (sada.casti || []).some(one => one.typ === 'kravata' && /motylek/.test(one.varianta)),
    JSON.stringify(sada));
  ok('  a čeká na kontrolu (bez ní by se do kabiny nedostala)', !!sada.kontrola, sada.kontrola || 'nečeká');
  ok('dárková sada s víc věcmi čeká na kontrolu',
    !!zarad('Pánská dárková sada kravata, kapesníček a manžetové knoflíčky', 'Dárkové sady').kontrola);
  ok('obyčejný kapesníček s lemem sadou není', !zarad('Bílý kapesníček s modrým lemem', 'Kapesníčky').kontrola);

  /* Věk podle názvu: kabina podle něj přepne model, nebo založí nový vzhled */
  check('MINI motýlek je pro kojence', produkty.proVek('Světle modrý dětský MINI motýlek', 'Dětské motýlky'), ['kojenec', 'dite']);
  check('dětské kšandy jsou pro dítě', produkty.proVek('Dětské kšandy modré', 'Kšandy'), ['dite', 'kojenec']);
  check('pánská kravata je pro dospělého', produkty.proVek('Vínová pánská kravata', 'Kravaty pro tátu a syna'), ['dospely']);

  /*
   * Kapesníček s lemem: z fotky se bere špička i s lemem a přetáhne se
   * na tvar šablony — lem leží po hranách, plocha zůstane bílá.
   */
  {
    const N = 600; const foto = png.novyObraz(N, N);
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
      const i = (y * N + x) * 4; const d = Math.abs(x - 300) + Math.abs(y - 300);
      const v = d > 260 ? [255, 255, 255] : d > 238 ? [180, 30, 40] : [248, 248, 246];
      foto.body[i] = v[0]; foto.body[i + 1] = v[1]; foto.body[i + 2] = v[2]; foto.body[i + 3] = 255;
    }
    const roh = produkty.__test.vzorekZFotky(foto, 'kapesnicek', 'spicka');
    const bod = (u, v) => { const x = Math.round(u * (roh.obraz.sirka - 1)); const y = Math.round(v * (roh.obraz.vyska - 1)); const i = (y * roh.obraz.sirka + x) * 4; return [roh.obraz.body[i], roh.obraz.body[i + 1], roh.obraz.body[i + 2]]; };
    /* Těžiště trojúhelníku šablony (0,62;0) (0;1) (1;0,92) a bod těsně u levé hrany */
    const stred = bod((0.62 + 0 + 1) / 3, (0 + 1 + 0.92) / 3);
    const lem = bod(0.29, 0.55);
    ok('bílý kapesníček s lemem: plocha bílá, lem po hraně',
      !!roh && roh.cm < 0 && stred[0] > 230 && stred[1] > 230 && lem[0] > 150 && lem[1] < 80,
      roh ? `střed rgb(${stred.join(',')}), hrana rgb(${lem.join(',')})` : 'nic');
  }

  /* Šablony na postavě z ukázky */
  require(path.join(DIST, 'zkusebna/ukazka.js')).postavUkazku('dospely-bezny');
  const v = store.vrstvy('dospely-bezny');
  const najdi = (typ, varianta) => v.find(one => one.typ === typ && one.varianta === varianta);
  const k = sablony.kotvyPostavy('dospely-bezny').kotvy;
  {
    /* Kov kšand zvlášť: obarvená spona vypadala jako kus plastu (Patrik, 23. 11.) */
    const ksandy = najdi('ksandy', 'siroke');
    const kov = ksandy && ksandy.kov && fs.existsSync(ksandy.kov) ? png.nacti(fs.readFileSync(ksandy.kov)) : null;
    let kovovych = 0; let sedych = 0;
    if (kov) for (let i = 0; i < kov.body.length; i += 4) {
      if (kov.body[i + 3] < 200) continue;
      kovovych += 1;
      if (kov.body[i + 2] > kov.body[i]) sedych += 1;
    }
    ok('kšandy mají spony a posuvky jako zvláštní kovovou vrstvu',
      !!kov && kovovych > 50 && sedych / Math.max(1, kovovych) > 0.8, `${kovovych} bodů kovu`);
    const data = manifest.kabina((vr, jeKov) => (jeKov ? 'kov:' : '') + vr.typ, 5, {});
    ok('  a kabina dostane adresu kovu',
      data.vrstvy.some(one => one.typ === 'ksandy' && one.kov === 'kov:ksandy'));
    ok('  kapesníček nese svůj obdélník (roh výrobku se na něj natáhne)',
      data.vrstvy.some(one => one.typ === 'kapesnicek' && Array.isArray(one.okraje) && one.okraje[2] > 0));
  }
  {
    /* Regata: nabraný uzel a list do půlky hrudi, ne ovál přes límec */
    const regata = najdi('kravata', 'regata');
    const sirkaCm = regata.okraje.w / k.naCm;
    const konec = regata.okraje.y + regata.okraje.h;
    ok('regata je široká jako regata a končí nad pasem',
      sirkaCm > 7 && sirkaCm < 10.8 && konec < k.pas - 5 * k.naCm && regata.okraje.h / k.naCm > 14,
      `${sirkaCm.toFixed(1)} × ${(regata.okraje.h / k.naCm).toFixed(1)} cm, konec ${Math.round(konec)} (pas ${Math.round(k.pas)})`);
  }
  {
    /* Kapesníček se zmenší podle trupu — u kojence nesmí být přes půl hrudi */
    const W = 400; const H = 600;
    const kotvy = (ramenaCm) => ({ ...k, limec: { x: 200, y: 100 }, pas: 400, kapsa: { x: 260, y: 220 }, naCm: 8, ramena: ramenaCm * 8, kapsaSirka: undefined, kapsaSklon: -0.1 });
    const sirka = (o) => { let od = W; let doK = 0; for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (o.body[(y * W + x) * 4 + 3] > 128) { od = Math.min(od, x); doK = Math.max(doK, x); } return (doK - od) / 8; };
    const dospely = sirka(sablony.nakresliSablonu('kapesnicek', 'spicka', kotvy(44), W, H));
    const kojenec = sirka(sablony.nakresliSablonu('kapesnicek', 'spicka', kotvy(20), W, H));
    ok('kapesníček je u kojence menší než u dospělého',
      dospely > 6 && kojenec < dospely * 0.6, `${dospely.toFixed(1)} cm → ${kojenec.toFixed(1)} cm`);
  }
  {
    /*
     * Nová postava: sako a vesta dokreslené na tu předchozí se odloží.
     * Patrik (23. 11.): „vesta se vykreslila nějak velká, že nesedí na model".
     */
    const pred = najdi('sako', 'jednoradove');
    const p0 = store.postava('dospely-bezny');
    const obraz = png.nacti(fs.readFileSync(store.kroky('dospely-bezny').find(one => one.poradi === 0).soubor));
    vrstvy.ulozPostavu(p0, obraz, 'znovu');
    const po = store.vrstvy('dospely-bezny').find(one => one.typ === 'sako' && one.varianta === 'jednoradove');
    ok('po novém nakreslení postavy se staré sako odloží (nesedí na ni)',
      !!pred && pred.stav !== 'nesedi' && !!po && po.stav === 'nesedi' && /znovu/.test(po.potiz),
      `${pred ? pred.stav : '—'} → ${po ? po.stav : '—'}`);
    require(path.join(DIST, 'zkusebna/ukazka.js')).postavUkazku('dospely-bezny');
  }

  /* Vystavené vrstvy mají otisk ve jméně — jinak by prohlížeč rok ukazoval tu starou */
  {
    const a = vystav.cestaVrstvy({ postava: 'dospely-bezny', typ: 'kravata', varianta: 'kravata' }, 'abcdef0123456789');
    const b = vystav.cestaVrstvy({ postava: 'dospely-bezny', typ: 'kravata', varianta: 'kravata' }, '9999990123456789');
    const kov = vystav.cestaVrstvy({ postava: 'dospely-bezny', typ: 'ksandy', varianta: 'uzke' }, 'abcdef0123', true);
    ok('nový obsah vrstvy = nová adresa (vystavuje se s cache na rok)',
      a !== b && /\.abcdef0123\.png$/.test(a) && /-kov\.abcdef0123\.png$/.test(kov), `${a} · ${kov}`);
    ok('  vzorek látky taky', /vzorky\/KRA1-0\.[0-9a-f]{10}\.png$/.test(vystav.cestaVzorku('KRA1~0', '0123456789abcdef')),
      vystav.cestaVzorku('KRA1~0', '0123456789abcdef'));
  }
}

/* ---------- 7d2. revize 24. 11.: látka z fotek, hrany, límec, kapsa ---------- */

console.log('\nlátka z fotek a hrany vrstev (revize)');

{
  const latka = require(path.join(DIST, 'zkusebna/latka.js'));
  const sablony = require(path.join(DIST, 'zkusebna/sablony.js'));
  const vrstvy = require(path.join(DIST, 'zkusebna/vrstvy.js'));
  const store = require(path.join(DIST, 'zkusebna/store.js'));
  const obraz = (W, H, barva) => {
    const o = png.novyObraz(W, H);
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const [r, g, b2] = barva(x, y); const i = (y * W + x) * 4;
      o.body[i] = r; o.body[i + 1] = g; o.body[i + 2] = b2; o.body[i + 3] = 255;
    }
    return o;
  };
  const prumer = (o) => { let r = 0, g = 0, b2 = 0; const n = o.sirka * o.vyska; for (let i = 0; i < o.body.length; i += 4) { r += o.body[i]; g += o.body[i + 1]; b2 += o.body[i + 2]; } return [r / n, g / n, b2 / n]; };

  /*
   * Kšandy: první fotka je detail spony (černý plast, chrom), pásek je až
   * na druhé — a pásky jsou nahoře uříznuté okrajem fotky. Dřív se látka
   * brala ze spony a béžové kšandy byly na modelu černobíle pruhované.
   */
  const spona = obraz(600, 600, (x, y) => {
    if (x > 150 && x < 450 && y > 100 && y < 500) return y < 220 ? [225, 226, 230] : [22, 22, 24];
    return [255, 255, 255];
  });
  const pasky = obraz(600, 600, (x, y) => {
    const naPasku = (x >= 150 && x < 200) || (x >= 400 && x < 450);
    if (naPasku && y < 520) return (x + y) % 6 < 3 ? [205, 190, 160] : [190, 175, 145];
    if (naPasku && y >= 520 && y < 580) return [20, 20, 20];
    return [255, 255, 255];
  });
  const l = latka.najdiLatku([spona, pasky], 'ksandy', 'siroke', 'Béžové pánské široké kšandy');
  const [r, g, b2] = l ? prumer(l.obraz) : [0, 0, 0];
  ok('kšandy: látka z pásku na druhé fotce, ne ze spony na první',
    !!l && l.kde.foto === 1 && r > 170 && g > 150 && b2 > 120 && /pásek/.test(l.popis),
    l ? `${l.popis}, rgb(${[r, g, b2].map(Math.round).join(',')})` : 'nic');
  ok('  a měřítko je ze šířky pásku (3,5 cm na 50 bodů)',
    !!l && Math.abs(l.cm / l.kde.w * 50 - 3.5) < 0.6, l ? `${l.cm} cm na ${l.kde.w} bodů` : '');
  const bez = latka.__test.barvaZNazvu('Béžové dětské kšandy');
  ok('barva z názvu: béžové jsou béžové', !!bez && bez[0] > 180 && bez[2] < bez[0]);
  ok('  u květovaných název barvu látky neříká (kromě podkladu na začátku)',
    latka.__test.barvaZNazvu('Barevná pánská bavlněná kravata s květy') === null);

  /* Dlaždice bez švů a bez zrcadlení: kraje navazují, vzor není souměrný */
  /* Výřez s přechodem zleva doprava: vedle sebe položený by měl na každém kraji ostrý šev */
  const sum = obraz(64, 48, (x, y) => [x * 4, 100 + (y % 8) * 10, 90]);
  const d = latka.bezSvu(sum);
  let hrana = 0; let puvodne = 0;
  for (let y = 0; y < 48; y++) {
    hrana += Math.abs(d.body[(y * 64) * 4] - d.body[(y * 64 + 63) * 4]);
    puvodne += Math.abs(sum.body[(y * 64) * 4] - sum.body[(y * 64 + 63) * 4]);
  }
  ok('dlaždice navazuje přes kraj (žádný šev)', hrana / 48 < 12 && puvodne / 48 > 200,
    `rozdíl na kraji ${Math.round(puvodne / 48)} → ${Math.round(hrana / 48)}`);
  /* Stín přes výřez se vyrovná, drobný vzor zůstane */
  const stin = obraz(96, 96, (x, y) => { const k = 0.55 + 0.45 * (x / 95); const tecka = (x % 8 < 2 && y % 8 < 2) ? 60 : 0; return [(150 + tecka) * k, (60 + tecka) * k, (60 + tecka) * k]; });
  const rovny = latka.vyrovnejSvetlo(stin);
  const jas = (o, x0) => { let s0 = 0; for (let y = 0; y < 96; y++) for (let x = x0; x < x0 + 16; x++) s0 += o.body[(y * 96 + x) * 4]; return s0 / (96 * 16); };
  const pred = jas(stin, 80) / jas(stin, 0); const po = jas(rovny, 80) / jas(rovny, 0);
  ok('lesk a stín z fotky se ze vzorku vyrovná (vzor zůstane)', po < 1.3 && pred > 1.5, `poměr jasu kraje ${pred.toFixed(2)} → ${po.toFixed(2)}`);

  /* Výrobek uříznutý okrajem fotky se nesmí „zaplavit" jako pozadí */
  const pozadi = px.pozadiOdKraje(pasky);
  ok('pásek, který sahá k okraji fotky, není pozadí', !pozadi[10 * 600 + 170] && pozadi[10 * 600 + 300]);

  /* Měkký okraj vrstvy: na hraně přechod, hranice „je tu" zůstává */
  const maska = new Uint8Array(100 * 100);
  for (let y = 20; y < 80; y++) for (let x = 20; x < 20 + Math.floor(y / 10) + 40; x++) maska[y * 100 + x] = 255;
  const mapa = px.stinovaMapa(obraz(100, 100, () => [128, 128, 128]), maska);
  const hodnoty = new Set();
  for (let i = 0; i < 10000; i++) hodnoty.add(mapa.body[i * 4 + 3]);
  let mimo = 0;
  for (let i = 0; i < 10000; i++) if ((mapa.body[i * 4 + 3] > 128) !== (maska[i] > 0)) mimo += 1;
  ok('vrstva má měkký okraj místo schodů', hodnoty.size > 4 && mimo < 120, `${hodnoty.size} úrovní průhlednosti, ${mimo} bodů posunutých přes hranici`);

  /* Lem kolem košile v postavě dostane barvu kůže, ne šedou */
  const fig = obraz(60, 60, (x, y) => (y < 30 ? [220, 170, 140] : y < 32 ? [200, 60, 180] : [200, 31, 200]));
  const kos = new Uint8Array(3600); for (let y = 32; y < 60; y++) for (let x = 0; x < 60; x++) kos[y * 60 + x] = 255;
  const opravena = vrstvy.opravLem(fig, kos);
  const lem = opravena.body.slice((31 * 60 + 30) * 4, (31 * 60 + 30) * 4 + 3);
  ok('lem mezi krkem a košilí má barvu krku, ne šedou', lem[0] > 200 && lem[1] > 150 && lem[2] < 160, `rgb(${[...lem].join(',')})`);

  /* Kravata vychází z V límce: nad čarou cípů nic, pod ní uzel */
  require(path.join(DIST, 'zkusebna/ukazka.js')).postavUkazku('dospely-bezny');
  const k = sablony.kotvyPostavy('dospely-bezny').kotvy;
  const p0 = store.postava('dospely-bezny');
  const kr = sablony.nakresliSablonu('kravata', 'kravata', k, p0.sirka, p0.vyska);
  const alfa = (x, y) => kr.body[(Math.round(y) * p0.sirka + Math.round(x)) * 4 + 3];
  ok('uzel kravaty je pod cípy límce, ne přes ně',
    alfa(k.limec.x + 1.6 * k.naCm, k.limec.y + 0.3 * k.naCm) === 0 && alfa(k.limec.x, k.limec.y + 1.5 * k.naCm) > 200,
    `vedle středu ${alfa(k.limec.x + 1.6 * k.naCm, k.limec.y + 0.3 * k.naCm)}, ve středu ${alfa(k.limec.x, k.limec.y + 1.5 * k.naCm)}`);

  /* Kapsa saka: lišta se najde na mapě světla */
  const W = 300; const H = 300;
  const sako = png.novyObraz(W, H);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const i = (y * W + x) * 4;
    const lista = x > 120 && x < 220 && Math.abs(y - (150 - (x - 170) * 0.15)) < 8;
    const hranaL = x > 120 && x < 220 && Math.abs(Math.abs(y - (150 - (x - 170) * 0.15)) - 8) < 1;
    const v = hranaL ? 70 : lista ? 140 : 128;
    sako.body[i] = sako.body[i + 1] = sako.body[i + 2] = v; sako.body[i + 3] = 255;
  }
  const kapsa = sablony.najdiKapsu(sako, { x: 150, y: 160 }, 8);
  ok('kapsa saka se najde (horní hrana lišty, sklon, šířka)',
    !!kapsa && Math.abs(kapsa.kapsa.y - (142 - (kapsa.kapsa.x - 170) * 0.15)) < 4 && Math.abs(kapsa.sklon + 0.15) < 0.07 && kapsa.sirka > 70 && kapsa.sirka < 130,
    kapsa ? JSON.stringify({ x: Math.round(kapsa.kapsa.x), y: Math.round(kapsa.kapsa.y), sklon: kapsa.sklon, sirka: Math.round(kapsa.sirka) }) : 'nenašla se');
}

/* ---------- 7e. AI rozpozná fotku sady ---------- */

/* Běží asynchronně — spustí se na konci, než se sečtou chyby */
const aiZkouska = async () => {
  console.log('\nrozpoznání fotek AI');
  const store = require(path.join(DIST, 'zkusebna/store.js'));
  const rozpoznani = require(path.join(DIST, 'zkusebna/rozpoznani.js'));

  /*
   * Patrik (23. 11.): u sady kšandy + motýlek se má na model dostat obojí
   * a u dárkové sady jen to, co se nosí. AI řekne, co na fotce je a kde
   * je rovná látka; pixely jsou ze skutečné fotky.
   *
   * Fotka: bílé pozadí, dvě černé kšandy (svislé pruhy), vínový motýlek
   * s bílými puntíky a modrá krabička s knoflíčky.
   */
  const W = 800; const H = 600;
  const foto = png.novyObraz(W, H);
  const barva = (x, y) => {
    if ((x >= 100 && x < 140 || x >= 220 && x < 260) && y >= 60 && y < 560) return [20, 20, 22];
    if (x >= 420 && x < 700 && y >= 120 && y < 260) {
      const tecka = ((x - 420) % 24 < 5) && ((y - 120) % 24 < 5);
      return tecka ? [250, 250, 250] : [122, 31, 43];
    }
    if (x >= 460 && x < 620 && y >= 380 && y < 520) return [30, 60, 160];
    return [255, 255, 255];
  };
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const [r, g, bb] = barva(x, y); const i = (y * W + x) * 4;
    foto.body[i] = r; foto.body[i + 1] = g; foto.body[i + 2] = bb; foto.body[i + 3] = 255;
  }
  const f = (x, y, w, h) => [x / W, y / H, w / W, h / H];
  let dotaz = '';
  rozpoznani.nastavZeptani(async (fotky, text) => {
    dotaz = text;
    return {
      model: 'podvrh',
      text: '```json\n' + JSON.stringify({ kusy: [
        { druh: 'ksandy', popis: 'černé kšandy', foto: 0, ram: f(90, 50, 180, 520), latka: f(104, 200, 32, 200), latkaCm: 3.5, barva: '#141416', lem: null, vzor: 'jednobarevny', jistota: 0.93 },
        /* Obdélník látky motýlka schválně přesahuje do pozadí — musí se zmenšit, ne vydláždit bílý pruh */
        { druh: 'motylek', popis: 'vínový motýlek s puntíkem', foto: 0, ram: f(420, 120, 280, 140), latka: f(470, 140, 260, 100), latkaCm: 10, barva: '#7a1f2b', lem: null, vzor: 'drobny', jistota: 0.9 },
        { druh: 'jine', popis: 'krabička s knoflíčky', foto: 0, ram: f(460, 380, 160, 140), latka: f(470, 390, 100, 100), latkaCm: 5, barva: '#1e3ca0', lem: null, vzor: 'jednobarevny', jistota: 0.8 }
      ] }) + '\n```'
    };
  });
  store.zapisProdukt({
    kod: 'SADA-T', typ: 'ksandy', varianta: 'siroke', hex: '#808080', vzorek: '', rucne: false, velikosti: false,
    casti: [{ typ: 'kravata', varianta: 'motylek', hex: '#808080', vzorek: '' }],
    kontrola: 'Sada', schvaleno: true
  });
  const vysledek = await rozpoznani.rozpoznej('SADA-T', { fotky: [foto], nazev: 'Pánské kšandy a motýlek - sada', dokreslit: false });
  const row = store.produktyRows().find(one => one.kod === 'SADA-T');
  const vzorek = (data) => png.nacti(Buffer.from(String(data).split(',')[1] || '', 'base64'));
  const statistika = (o) => {
    let tmave = 0; let vinove = 0; let bile = 0; let n = 0;
    for (let i = 0; i < o.body.length; i += 4) {
      n += 1;
      const [r, g, b2] = [o.body[i], o.body[i + 1], o.body[i + 2]];
      if (r < 60 && g < 60 && b2 < 60) tmave += 1;
      if (r > 100 && g < 60 && b2 < 70) vinove += 1;
      if (r > 235 && g > 235 && b2 > 235) bile += 1;
    }
    return { tmave: tmave / n, vinove: vinove / n, bile: bile / n };
  };
  ok('AI dostane k fotce i to, co podle názvu čekat', /kšandy \+ motýlek/.test(dotaz), dotaz.slice(0, 100));
  const hlavni = row.vzorek ? statistika(vzorek(row.vzorek)) : null;
  ok('kšandy mají látku z kšand (černou), ne z celé fotky',
    !!hlavni && hlavni.tmave > 0.95, hlavni ? JSON.stringify(hlavni) : 'bez vzorku');
  const motylek = row.casti[0] && row.casti[0].vzorek ? statistika(vzorek(row.casti[0].vzorek)) : null;
  ok('motýlek má svou látku i s puntíky — a bez pruhu pozadí',
    !!motylek && motylek.vinove > 0.6 && motylek.bile > 0.01 && motylek.bile < 0.25,
    motylek ? JSON.stringify(motylek) : 'bez vzorku');
  ok('  velikost vzoru se ví z toho, co AI řekla o rozměru',
    row.casti[0].vzorekCm > 2 && row.casti[0].vzorekCm < 30, String(row.casti[0].vzorekCm));
  ok('sada po rozpoznání čeká na potvrzení (nic se neschválí samo)',
    !row.schvaleno && /AI na fotce/.test(row.kontrola) && /motýlek/.test(row.kontrola), row.kontrola);
  ok('  a v přehledu je, co AI viděla — i to, co na model nepatří',
    row.ai && row.ai.kusy.length === 3 && row.ai.poznamky.some(one => /nepatří: krabička/.test(one)),
    row.ai ? row.ai.poznamky.join(' | ') : 'nic');

  /* Co na fotce je navíc a na model patří, přidá se jako další kus sady */
  const { prirad } = rozpoznani.__test;
  const kus = (druh, jistota = 0.9) => ({ druh, popis: druh, foto: 0, ram: [0, 0, 1, 1], latka: [0, 0, 1, 1], latkaCm: 5, barva: '#000000', lem: null, vzor: 'drobny', jistota });
  const p1 = prirad([{ cast: -1, typ: 'kravata', rodina: 'kravata', varianta: 'kravata' }], [kus('kravata'), kus('kapesnicek'), kus('jine')], false);
  ok('kapesníček navíc na fotce kravaty → další kus sady',
    p1.prirazeni.has(-1) && p1.nove.length === 1 && p1.nove[0].typ === 'kapesnicek', JSON.stringify(p1.poznamky));
  const p2 = prirad([{ cast: -1, typ: 'ksandy', rodina: 'ksandy', varianta: 'siroke' }, { cast: 0, typ: 'kravata', rodina: 'motylek', varianta: 'motylek' }], [kus('ksandy')], false);
  ok('chybějící kus se pozná a řekne se, co s tím',
    !p2.prirazeni.has(0) && p2.poznamky.some(one => /nenašla: motýlek/.test(one)));
  const p3 = prirad([{ cast: -1, typ: 'kravata', rodina: 'motylek', varianta: 'motylek' }], [kus('motylek', 0.2)], false);
  ok('nejistý nález (pod 35 %) se nepoužije', !p3.prirazeni.has(-1));

  /* Kapesníček s lemem: z látky a barvy lemu se nakreslí špička — lem po hranách */
  const latka = png.novyObraz(8, 8);
  for (let i = 0; i < latka.body.length; i += 4) { latka.body[i] = 246; latka.body[i + 1] = 246; latka.body[i + 2] = 244; latka.body[i + 3] = 255; }
  const roh = rozpoznani.__test.rohSLemem(latka, 4, '#1f2d6d');
  const bod = (u, v) => { const x = Math.round(u * 159); const y = Math.round(v * 83); const i = (y * 160 + x) * 4; return [roh.body[i], roh.body[i + 1], roh.body[i + 2]]; };
  ok('kapesníček s lemem: střed bílý, hrana v barvě lemu',
    bod(0.54, 0.64)[0] > 230 && bod(0.31, 0.52)[2] > 90 && bod(0.31, 0.52)[0] < 60,
    `${bod(0.54, 0.64).join(',')} · ${bod(0.31, 0.52).join(',')}`);

  /* Rozbitá odpověď AI nespadne potichu do špatné látky */
  let chyba = '';
  try { rozpoznani.__test.rozeberOdpoved('Omlouvám se, nevidím.', 1); } catch (e) { chyba = e.message; }
  ok('nečitelná odpověď AI je chyba s radou, ne tichá prázdná sada', /znovu/.test(chyba), chyba);
  check('souřadnice v bodech místo zlomků se zahodí',
    rozpoznani.__test.rozeberOdpoved(JSON.stringify({ kusy: [{ druh: 'kravata', foto: 0, ram: [100, 50, 300, 400] }] }), 1).length, 0);
};

/* ---------- 7f. revize podkladů: export a zpětný import ---------- */

console.log('\nrevize podkladů');

{
  const zip = require(path.join(DIST, 'zip.js'));
  const store = require(path.join(DIST, 'zkusebna/store.js'));
  const sablony = require(path.join(DIST, 'zkusebna/sablony.js'));
  const revize = require(path.join(DIST, 'zkusebna/revize.js'));
  const os = require('os');

  /* ZIP bez knihovny: co se zabalí, to se rozbalí — text komprimovaný, PNG uložené */
  const text = Buffer.from('ahoj '.repeat(500));
  const bin = Buffer.from([137, 80, 78, 71, 1, 2, 3]);
  const zpet = zip.rozbal(zip.zabal([{ jmeno: 'a/text.txt', data: text }, { jmeno: 'b.png', data: bin }]));
  ok('ZIP se zabalí a rozbalí beze ztráty', zpet.length === 2 && zpet[0].data.equals(text) && zpet[1].data.equals(bin));
  check('CRC-32 sedí na známou hodnotu', zip.__test.crc32(Buffer.from('123456789')), 0xcbf43926);
};

const revizeZkouska = async () => {
  const zip = require(path.join(DIST, 'zip.js'));
  const store = require(path.join(DIST, 'zkusebna/store.js'));
  const sablony = require(path.join(DIST, 'zkusebna/sablony.js'));
  const revize = require(path.join(DIST, 'zkusebna/revize.js'));
  const os = require('os');
  console.log('\nrevize podkladů — export a import');
  require(path.join(DIST, 'zkusebna/ukazka.js')).postavUkazku('dospely-bezny');
  /* Katalog e-shopu v testovací databázi není — stačí kostra, kterou kabina čte */
  db.exec(`CREATE TABLE IF NOT EXISTS products (code TEXT PRIMARY KEY, title_cz TEXT NOT NULL DEFAULT '', url_cz TEXT NOT NULL DEFAULT '', price_cz TEXT NOT NULL DEFAULT '', title_sk TEXT NOT NULL DEFAULT '', url_sk TEXT NOT NULL DEFAULT '', price_sk TEXT NOT NULL DEFAULT '', title_en TEXT NOT NULL DEFAULT '', url_en TEXT NOT NULL DEFAULT '', price_en TEXT NOT NULL DEFAULT '', image TEXT, images TEXT NOT NULL DEFAULT '', category TEXT NOT NULL DEFAULT '', categories TEXT NOT NULL DEFAULT '', manufacturer TEXT NOT NULL DEFAULT '', availability TEXT NOT NULL DEFAULT '', stock INTEGER, price_num REAL, search TEXT NOT NULL DEFAULT '');
    CREATE TABLE IF NOT EXISTS product_variants (code TEXT PRIMARY KEY, product_code TEXT NOT NULL, variant_id TEXT NOT NULL DEFAULT '', label TEXT NOT NULL DEFAULT '', ean TEXT NOT NULL DEFAULT '', availability TEXT NOT NULL DEFAULT '', stock INTEGER, price TEXT NOT NULL DEFAULT '', main INTEGER NOT NULL DEFAULT 0, sort INTEGER NOT NULL DEFAULT 0, purchase REAL, price_novat REAL);`);
  db.prepare(`INSERT OR REPLACE INTO products (code, title_cz, url_cz, price_cz, stock, price_num) VALUES ('REV1', 'Vínová kravata', 'https://www.quentino.cz/p/rev1', '590 Kč', 3, 590)`).run();
  store.zapisProdukt({ kod: 'REV1', typ: 'kravata', varianta: 'kravata', hex: '#7a1f2b', vzorek: '', vzorekCm: 3, rucne: false, velikosti: false, schvaleno: true });
  const cil = path.join(os.tmpdir(), `revize-${process.pid}.zip`);
  const vysledek = await revize.exportuj(cil, { postavy: ['dospely-bezny'], fotky: false });
  const obsah = zip.rozbal(fs.readFileSync(cil));
  const jmena = obsah.map(one => one.jmeno);
  const json = JSON.parse(obsah.find(one => one.jmeno === 'revize.json').data.toString('utf8'));
  ok('export má vrstvy, kov, původní postavu, body a spustitelnou kabinu',
    jmena.includes('vrstvy/dospely-bezny/kravata-kravata.png') && jmena.includes('vrstvy/dospely-bezny/ksandy-siroke-kov.png')
      && jmena.some(one => /^kroky\/dospely-bezny\/00-/.test(one)) && jmena.includes('kabina/index.html')
      && json.postavy.length === 1 && json.postavy[0].kotvy && json.produkty.some(one => one.kod === 'REV1'),
    `${vysledek.souboru} souborů, ${vysledek.megabajtu} MB`);
  const data = JSON.parse(obsah.find(one => one.jmeno === 'kabina/data.json').data.toString('utf8'));
  ok('  kabina v exportu ukazuje do exportu (relativní adresy)',
    data.vrstvy.length > 10 && data.vrstvy.every(one => one.url.startsWith('../vrstvy/'))
      && data.vrstvy.filter(one => one.kov).every(one => one.kov.startsWith('../vrstvy/')));

  /* Úprava: překreslená kravata (posun o 3 body), nový vzorek, jiné centimetry */
  const p0 = store.postava('dospely-bezny');
  const kravata = obsah.find(one => one.jmeno === 'vrstvy/dospely-bezny/kravata-kravata.png');
  const o = png.nacti(kravata.data);
  const posun = png.novyObraz(o.sirka, o.vyska);
  for (let y = 0; y < o.vyska; y++) for (let x = 3; x < o.sirka; x++) {
    const z = (y * o.sirka + x - 3) * 4; const k = (y * o.sirka + x) * 4;
    for (let j = 0; j < 4; j++) posun.body[k + j] = o.body[z + j];
  }
  const vzorek = png.novyObraz(16, 16);
  for (let i = 0; i < vzorek.body.length; i += 4) { vzorek.body[i] = 200; vzorek.body[i + 3] = 255; }
  json.produkty.find(one => one.kod === 'REV1').vzorekCm = 4.5;
  json.kotvy['dospely-bezny'] = { pas: (json.postavy[0].kotvy.pas + 6) / p0.vyska };
  const spatna = png.novyObraz(10, 10);
  const upraveno = obsah.map(one => {
    if (one.jmeno === kravata.jmeno) return { jmeno: one.jmeno, data: png.uloz(posun) };
    if (one.jmeno === 'revize.json') return { jmeno: one.jmeno, data: Buffer.from(JSON.stringify(json)) };
    return one;
  });
  upraveno.push({ jmeno: 'vzorky/REV1.png', data: png.uloz(vzorek) });
  upraveno.push({ jmeno: 'vrstvy/dospely-bezny/kravata-kravata-6.png', data: png.uloz(spatna) });
  /* Finder rád zabalí obsah do složky — i to musí projít */
  fs.writeFileSync(cil, zip.zabal(upraveno.map(one => ({ jmeno: 'kabina-podklady/' + one.jmeno, data: one.data }))));
  const nacteno = revize.importuj(cil);
  const vrstva = store.vrstvy('dospely-bezny').find(one => one.typ === 'kravata' && one.varianta === 'kravata');
  const row = store.produktyRows().find(one => one.kod === 'REV1');
  ok('import načte jen změny: vrstvu, vzorek, centimetry a body',
    nacteno.vrstev === 1 && nacteno.vzorku === 1 && nacteno.produktu >= 1 && nacteno.kotev === 1,
    JSON.stringify({ ...nacteno, preskoceno: nacteno.preskoceno.length }));
  ok('  vrstva jiného rozměru se nenačte a řekne proč',
    nacteno.preskoceno.some(one => /kravata-kravata-6\.png: rozměr 10×10/.test(one)), nacteno.preskoceno.join(' | '));
  ok('  upravená šablona je označená a hromadné překreslení ji nechá být',
    vrstva.zadani.startsWith(sablony.REVIZE)
      && Buffer.from(png.nacti(fs.readFileSync(vrstva.soubor)).body).equals(Buffer.from(posun.body)), vrstva.zadani.slice(0, 50));
  ok('  vzorek a centimetry produktu jsou nové', row.vzorek.length > 30 && row.vzorekCm === 4.5, String(row.vzorekCm));
  /* Nové body postavy: šablony se překreslí, ručně upravená ne */
  ok('  po nových bodech se ostatní šablony překreslily (kravata 6 zůstala na novém pasu)',
    Math.abs(sablony.kotvyPostavy('dospely-bezny').kotvy.pas - (json.postavy[0].kotvy.pas + 6)) < 1.5);
  sablony.ulozRucneKotvy('dospely-bezny', null);
  fs.unlinkSync(cil);
};

/* ---------- 7g. produkt vykreslený na modelu (AI, šablona jako vodítko) ---------- */

const vykresleniZkouska = async () => {
  console.log('\nprodukt vykreslený na modelu');
  const store = require(path.join(DIST, 'zkusebna/store.js'));
  const vyk = require(path.join(DIST, 'zkusebna/vykresleni.js'));
  const manifest = require(path.join(DIST, 'zkusebna/manifest.js'));
  const sablony = require(path.join(DIST, 'zkusebna/sablony.js'));
  const ukazka = require(path.join(DIST, 'zkusebna/ukazka.js'));
  ukazka.postavUkazku('dospely-bezny');
  /* REV1 (kravata) je v testovacím katalogu z revize; fotka výrobku: vínová s bílými proužky na bílém pozadí */
  store.zapisProdukt({ kod: 'REV1', typ: 'kravata', varianta: 'kravata', hex: '#7a1f2b', vzorek: '', vzorekCm: 3, rucne: false, velikosti: false, schvaleno: true });
  const fotka = png.novyObraz(300, 300);
  for (let i = 0; i < fotka.body.length; i += 4) {
    const y = Math.floor(i / 4 / 300); const x = (i / 4) % 300;
    const kus = x > 60 && x < 240 && y > 30 && y < 270; const pruh = y % 20 < 4;
    const c = !kus ? [255, 255, 255] : pruh ? [240, 240, 240] : [122, 31, 43];
    fotka.body[i] = c[0]; fotka.body[i + 1] = c[1]; fotka.body[i + 2] = c[2]; fotka.body[i + 3] = 255;
  }

  /*
   * Kreslíř bez OpenAI: kreslí tam, kde ve vstupu leží šablona (vínová),
   * a jen v dovolené masce — jako model, který drží tvar.
   */
  let volani = 0; let posledni = null;
  const naSablone = (vstup, i) => vstup.body[i] > vstup.body[i + 1] + 40;
  const maluj = (vstup, maska, fn, kde = naSablone, jinde = null) => {
    const out = { sirka: vstup.sirka, vyska: vstup.vyska, body: Uint8Array.from(vstup.body) };
    for (let i = 0; i < out.body.length; i += 4) {
      if (maska.body[i + 3] !== 0) continue;
      /* Kde model kus nemaluje, domaluje košili (barvu vezme vlevo vedle šablony) */
      if (!kde(vstup, i)) {
        /* i lem šablony (polovičně vínový) — skutečný model ho přemaluje celý */
        if (jinde && vstup.body[i] > vstup.body[i + 1] + 6) {
          let j = i; while (j > 0 && vstup.body[j] > vstup.body[j + 1] + 6 && (j / 4) % vstup.sirka > 0) j -= 4;
          j -= 4 * 12; if (j < 0) j = i;
          out.body[i] = vstup.body[j]; out.body[i + 1] = vstup.body[j + 1]; out.body[i + 2] = vstup.body[j + 2];
        }
        continue;
      }
      const [r, g, b2] = fn(Math.floor(i / 4 / vstup.sirka), (i / 4) % vstup.sirka);
      out.body[i] = r; out.body[i + 1] = g; out.body[i + 2] = b2;
    }
    return out;
  };
  const vinovaSPruhy = y => (y % 24 < 5 ? [235, 235, 235] : [118, 30, 42]);
  vyk.nastavKreslire(async (zadani, vstup, maska, predlohy) => {
    volani += 1; posledni = { zadani, vstup, maska, predlohy };
    return maluj(vstup, maska, vinovaSPruhy);
  });
  const r1 = await vyk.vykresliKus('REV1', -1, 'dospely-bezny', { fotky: [fotka] });
  const v1 = store.vykresleni('REV1').find(one => one.postava === 'dospely-bezny' && one.cast === -1);
  const obraz = v1 && v1.soubor ? png.nacti(fs.readFileSync(v1.soubor)) : null;
  const sablona = png.nacti(fs.readFileSync(store.vrstvy('dospely-bezny').find(one => one.typ === 'kravata' && one.varianta === 'kravata').soubor));
  let tvar = 0; let mimo = 0;
  if (obraz) {
    for (let y = 0; y < obraz.vyska; y++) for (let x = 0; x < obraz.sirka; x++) {
      const a = obraz.body[(y * obraz.sirka + x) * 4 + 3];
      const sx = v1.x + Math.floor(x / 2); const sy = v1.y + Math.floor(y / 2);
      const as = sablona.body[(sy * sablona.sirka + sx) * 4 + 3];
      if (a > 128) tvar += 1;
      if (a > 128 && as < 20) mimo += 1;
    }
  }
  ok('kravata se vykreslí podle fotky ve tvaru, který model namaloval (dvojnásobné rozlišení)',
    r1.stav === 'hotovo' && !!obraz && obraz.sirka === v1.w * 2 && tvar > 500 && mimo < tvar * 0.05,
    `${r1.stav} ${r1.potiz} ${obraz ? obraz.sirka + '×' + obraz.vyska : ''}, ${tvar} bodů kusu, ${mimo} mimo šablonu`);
  ok('  model dostal šablonu jen jako tvar a světlo; látku bere z fotky výrobku (bez přípravy a vzorku)',
    !!posledni && posledni.predlohy.length === 1 && /plain placeholder/.test(posledni.zadani)
      && /EXACTLY the product/.test(posledni.zadani) && /Do not change anything outside the mask/.test(posledni.zadani)
      && /7 cm wide/.test(posledni.zadani) && /chroma-key/.test(posledni.zadani) && /Fill the placeholder shape completely/.test(posledni.zadani)
      && /no shirt/.test(posledni.zadani), posledni && posledni.zadani);
  /* Kreslí se na jednobarevném pozadí (vínová kravata → zelené), ne na postavě */
  const roh = [posledni.vstup.body[0], posledni.vstup.body[1], posledni.vstup.body[2]].join(',');
  ok('  vstup je klíčovací pozadí (zelené k vínové kravatě) se šablonou, ne postava', roh === '0,177,64', roh);
  let dovoleno = 0; let sablonovych = 0;
  for (let i = 0; i < posledni.maska.body.length; i += 4) {
    if (posledni.maska.body[i + 3] === 0) dovoleno += 1;
    if (naSablone(posledni.vstup, i)) sablonovych += 1;
  }
  ok('  smí kreslit i kus kolem šablony (tvar podle výrobku), výřez má rozměr, který model umí',
    dovoleno > sablonovych * 1.1 && posledni.vstup.sirka % 16 === 0 && posledni.vstup.vyska % 16 === 0
      && posledni.vstup.sirka * posledni.vstup.vyska >= 655360, `${dovoleno} / ${sablonovych} bodů`);

  /*
   * Kravata drží přesně tvar šablony (uzel pod límcem, špička u pasu):
   * kus kreslený přes okraj se ořízne, nedokreslený je „nesedí".
   */
  vyk.nastavKreslire(async (zadani, vstup, maska) => {
    const out = maluj(vstup, maska, vinovaSPruhy, (v, i) => {
      const y = Math.floor(i / 4 / v.sirka);
      return (naSablone(v, i) && y < v.vyska * 0.62) || (maska.body[i + 3] === 0 && naSablone(v, i - 4 * 6) && !naSablone(v, i) && y < v.vyska * 0.62);
    });
    /* Dole model kravatu nenakreslil — zůstalo zelené pozadí */
    for (let i = 0; i < out.body.length; i += 4) {
      if (maska.body[i + 3] === 0 && Math.floor(i / 4 / out.sirka) >= out.vyska * 0.62) { out.body[i] = 0; out.body[i + 1] = 177; out.body[i + 2] = 64; }
    }
    return out;
  });
  /*
   * „Vzorek z fotky, bez AI" bez látky (REGBS2, 20. 12.): nesmí kreslit AI —
   * kus se nakreslí barvou výrobku a řekne se proč.
   */
  {
    const pred = volani;
    const rBezLatky = await vyk.vykresliKus('REV1', -1, 'dospely-bezny', { fotky: [fotka], nahradit: true, zpusob: 'vzorek' });
    const vB = store.vykresleni('REV1').find(one => one.postava === 'dospely-bezny' && one.cast === -1);
    ok('vzorek bez látky: AI nekreslí, barvou výrobku a s vysvětlením',
      volani === pred && rBezLatky.stav !== 'chyba' && vB && vB.model === 'vzorek' && /jen barvou/.test(vB.potiz),
      `${volani - pred}× AI, ${rBezLatky.stav}, ${vB && vB.model}, ${vB && vB.potiz}`);
  }
  const rTvar = await vyk.vykresliKus('REV1', -1, 'dospely-bezny', { fotky: [fotka], nahradit: true });
  const vT = store.vykresleni('REV1').find(one => one.postava === 'dospely-bezny' && one.cast === -1);
  const oT = png.nacti(fs.readFileSync(vT.soubor));
  let vpravoMimo = 0;
  for (let y = 0; y < oT.vyska; y++) for (let x = 0; x < oT.sirka; x++) {
    if (oT.body[(y * oT.sirka + x) * 4 + 3] < 128) continue;
    const sx = vT.x + Math.floor(x / 2); const sy = vT.y + Math.floor(y / 2);
    if (sablona.body[(sy * sablona.sirka + sx) * 4 + 3] < 20) vpravoMimo += 1;
  }
  ok('kravata drží tvar šablony; nedokreslená je „nesedí" s důvodem', rTvar.stav === 'nesedi' && /nevyplnil celý tvar/.test(rTvar.potiz) && vpravoMimo < 40,
    `${rTvar.stav} ${rTvar.potiz} · přes šablonu ${vpravoMimo}`);

  /*
   * Motýlek má tvar podle výrobku (Patrik, 25. 11.: „nesedí tvar motýlku"),
   * velikost podle šablony (30. 11.: „už to trefilo velikost, ale jsou tam
   * modré fleky"): kreslí se na klíčovací pozadí, vyřízne se podle barvy,
   * mezery se doplní a kus se dorovná na šířku šablony.
   */
  const kvetyMot = () => {
    const o = png.novyObraz(240, 160);
    for (let y = 0; y < 160; y++) for (let x = 0; x < 240; x++) {
      const i = (y * 240 + x) * 4; const kus = x > 30 && x < 210 && y > 30 && y < 130;
      const c = !kus ? [255, 255, 255] : (x % 14 < 5 && y % 12 < 5) ? [246, 244, 238] : [32, 48, 92];
      o.body[i] = c[0]; o.body[i + 1] = c[1]; o.body[i + 2] = c[2]; o.body[i + 3] = 255;
    }
    return o;
  };
  store.zapisProdukt({ kod: 'MOTK', typ: 'kravata', varianta: 'motylek', hex: '#20305a', vzorek: '', vzorekCm: 3, rucne: false, velikosti: false, schvaleno: true });
  vyk.nastavKreslire(async (zadani, vstup, maska) => {
    posledni = { zadani, vstup, maska };
    const out = { sirka: vstup.sirka, vyska: vstup.vyska, body: Uint8Array.from(vstup.body) };
    /* Okraje šablony ve vstupu */
    let x0 = 1e9; let x1 = -1; let y0 = 1e9; let y1 = -1;
    for (let i = 0; i < out.body.length; i += 4) {
      const g = vstup.body[i + 1]; const r = vstup.body[i]; const b = vstup.body[i + 2];
      if (g - Math.max(r, b) > 60) continue;
      const x = (i / 4) % vstup.sirka; const y = Math.floor(i / 4 / vstup.sirka);
      x0 = Math.min(x0, x); x1 = Math.max(x1, x); y0 = Math.min(y0, y); y1 = Math.max(y1, y);
    }
    const cx = (x0 + x1) / 2; const cy = (y0 + y1) / 2; const A = (x1 - x0) * 0.62; const B = (y1 - y0) * 0.62;
    for (let i = 0; i < out.body.length; i += 4) {
      const x = (i / 4) % vstup.sirka; const y = Math.floor(i / 4 / vstup.sirka);
      if (maska.body[i + 3] !== 0) continue;
      /* Kulatý motýlek, o čtvrtinu větší než šablona; bílé tečky; trochu tmavší zelený stín vedle */
      const e = ((x - cx) / A) ** 2 + ((y - cy) / B) ** 2;
      let c;
      if (e < 1) c = (x % 14 < 5 && y % 12 < 5) ? [246, 244, 238] : [32, 48, 92];
      else if (e < 1.15) c = [0, 120, 44];
      else c = [0, 177, 64];
      out.body[i] = c[0]; out.body[i + 1] = c[1]; out.body[i + 2] = c[2];
    }
    /* Ještě zelená skvrna uvnitř (díra) a drobná skvrna mimo */
    for (let y = Math.round(cy) - 3; y < Math.round(cy) + 3; y++) for (let x = Math.round(cx - A * 0.5) - 3; x < Math.round(cx - A * 0.5) + 3; x++) {
      const i = (y * vstup.sirka + x) * 4; out.body[i] = 0; out.body[i + 1] = 177; out.body[i + 2] = 64;
    }
    return out;
  });
  const sablonaM = png.nacti(fs.readFileSync(store.vrstvy('dospely-bezny').find(one => one.typ === 'kravata' && one.varianta === 'motylek').soubor));
  const rM = await vyk.vykresliKus('MOTK', -1, 'dospely-bezny', { fotky: [kvetyMot()], nahradit: true });
  const vM = store.vykresleni('MOTK').find(one => one.postava === 'dospely-bezny' && one.cast === -1);
  const oM = png.nacti(fs.readFileSync(vM.soubor));
  const sirkaRadku = (o, y, k) => { let n = 0; for (let x = 0; x < o.sirka; x++) if (o.body[(y * o.sirka + x) * 4 + 3] > 128) n += 1; return n / k; };
  let nejsirsiM = 0; for (let y = 0; y < oM.vyska; y++) nejsirsiM = Math.max(nejsirsiM, sirkaRadku(oM, y, 2));
  const mS = new Uint8Array(sablonaM.sirka * sablonaM.vyska); for (let i = 0; i < mS.length; i++) mS[i] = sablonaM.body[i * 4 + 3] > 128 ? 255 : 0;
  const kdeS = px.okraje(mS, sablonaM.sirka, sablonaM.vyska);
  let zelenych = 0; let der = 0;
  for (let i = 0; i < oM.body.length; i += 4) {
    if (oM.body[i + 3] < 128) continue;
    if (oM.body[i + 1] - Math.max(oM.body[i], oM.body[i + 2]) > 30) zelenych += 1;
  }
  /* Díra uprostřed levého křídla je doplněná */
  const yS = Math.floor(oM.vyska / 2);
  for (let x = Math.floor(oM.sirka * 0.3); x < Math.floor(oM.sirka * 0.4); x++) if (oM.body[(yS * oM.sirka + x) * 4 + 3] < 128) der += 1;
  ok('motýlek bez použitelné fotky: AI do tvaru šablony, bez zeleného lemu a děr', rM.stav === 'hotovo'
    && Math.abs(nejsirsiM - kdeS.w) <= kdeS.w * 0.1 && zelenych < 20 && der === 0,
    `${rM.stav} ${rM.potiz} · šířka ${nejsirsiM.toFixed(0)} / ${kdeS.w}, zelených ${zelenych}, děr ${der}`);
  ok('  bez použitelné fotky kreslí AI přesně do tvaru šablony', /Fill the placeholder shape completely/.test(posledni.zadani) && /chroma-key/.test(posledni.zadani));

  /*
   * Patrik (30. 11.): kus s volným tvarem od AI dopadl jako obdélník
   * s tmavými klíny. Motýlek s fotkou zepředu na bílém se proto bere
   * rovnou z fotky — tvar, vzor i barvy skutečné, bez AI a zadarmo.
   */
  {
    const fotkaMot = png.novyObraz(400, 260);
    const motylekNaFotce = (x, y) => { const dx = Math.abs(x - 200); const dy = Math.abs(y - 130); return (dx >= 14 && dx < 170 && dy < 18 + dx * 0.42) || (dx < 14 && dy < 26); };
    for (let y = 0; y < 260; y++) for (let x = 0; x < 400; x++) {
      const i = (y * 400 + x) * 4;
      const c = !motylekNaFotce(x, y) ? [255, 255, 255] : (x % 16 < 6 && y % 14 < 6) ? [236, 232, 214] : [32, 48, 92];
      fotkaMot.body[i] = c[0]; fotkaMot.body[i + 1] = c[1]; fotkaMot.body[i + 2] = c[2]; fotkaMot.body[i + 3] = 255;
    }
    let volani = 0;
    vyk.nastavKreslire(async (zadani, vstup) => { volani += 1; return vstup; });
    const rF = await vyk.vykresliKus('MOTK', -1, 'dospely-bezny', { fotky: [fotkaMot], nahradit: true });
    const vF = store.vykresleni('MOTK').find(one => one.postava === 'dospely-bezny' && one.cast === -1);
    const oF = png.nacti(fs.readFileSync(vF.soubor));
    let sirkaF = 0; for (let y = 0; y < oF.vyska; y++) sirkaF = Math.max(sirkaF, sirkaRadku(oF, y, 2));
    let bilych = 0; let kusu = 0;
    for (let i = 0; i < oF.body.length; i += 4) {
      if (oF.body[i + 3] < 200) continue;
      kusu += 1;
      if (oF.body[i] > 248 && oF.body[i + 1] > 248 && oF.body[i + 2] > 248) bilych += 1;
    }
    ok('motýlek z fotky výrobku: bez AI, šířka podle šablony, bez bílého lemu z pozadí',
      rF.stav === 'hotovo' && volani === 0 && vF.model === 'fotka' && Math.abs(sirkaF - kdeS.w) <= kdeS.w * 0.06 && bilych < kusu * 0.01,
      `${rF.stav} ${rF.potiz} · AI ${volani}× · šířka ${sirkaF.toFixed(0)} / ${kdeS.w} · bílých ${bilych}/${kusu}`);
    /* Fotka s krabičkou (kus se dotýká okraje, nesedí tvar) → kreslí AI */
    const krabicka = png.novyObraz(400, 260);
    for (let i = 0; i < krabicka.body.length; i += 4) { krabicka.body[i] = 20; krabicka.body[i + 1] = 20; krabicka.body[i + 2] = 20; krabicka.body[i + 3] = 255; }
    /* Bez AI: motýlek z fotky projde, kravata (potřebuje AI) se přeskočí a AI se nevolá */
    volani = 0;
    const rBez = await vyk.vykresliKus('MOTK', -1, 'dospely-bezny', { fotky: [fotkaMot], bezAi: true, nahradit: true });
    const rBezK = await vyk.vykresliKus('REV1', -1, 'dospely-bezny', { fotky: [fotkaMot], bezAi: true });
    ok('  „Bez AI": motýlek z fotky ano, kravata se přeskočí, AI se nevolá', rBez.stav === 'hotovo' && rBezK.stav === 'preskoceno' && volani === 0,
      `${rBez.stav} · ${rBezK.stav} · AI ${volani}×`);
    ok('  fotka, která motýlek zepředu není (krabička), se nevezme', vyk.motylekZFotky([krabicka], png.nacti(fs.readFileSync(vF.soubor.replace(/\.png$/, '-tvar.png')))) === null);
  }

  /*
   * Patrik (30. 11.): PMVZBA03 — bílý motýlek s kvítky na bílém pozadí:
   * vyříznutí ukouslo kusy křídel, AI pak kreslila dlouho a špatně.
   * Zálivy se zavřou; motýlek zůstane z fotky.
   */
  {
    const tvarM = png.nacti(fs.readFileSync(store.vykresleni('MOTK').find(one => one.postava === 'dospely-bezny').soubor.replace(/\.png$/, '-tvar.png')));
    const fb = png.novyObraz(420, 280);
    const naMot = (x, y) => { const dx = Math.abs(x - 210); const dy = Math.abs(y - 140); return (dx >= 14 && dx < 180 && dy < 20 + dx * 0.45) || (dx < 14 && dy < 28); };
    for (let y = 0; y < 280; y++) for (let x = 0; x < 420; x++) {
      const i = (y * 420 + x) * 4; fb.body[i + 3] = 255;
      let c = [255, 255, 255];
      if (naMot(x, y)) {
        c = (x % 18 < 5 && y % 15 < 5) ? [200, 40, 80] : [246, 246, 246];
        /* „Ukousnutá" místa: bílá látka těsně u okraje splývá s pozadím */
        if (((x > 330 && x < 360) || (x > 60 && x < 85)) && !naMot(x, y - 16)) c = [254, 254, 254];
      }
      fb.body[i] = c[0]; fb.body[i + 1] = c[1]; fb.body[i + 2] = c[2];
    }
    const zB = vyk.motylekZFotky([fb], tvarM);
    let pT = 0; let pZ = 0;
    if (zB) for (let i = 0; i < tvarM.body.length; i += 4) { if (tvarM.body[i + 3] > 128) { pT += 1; if (zB.body[i + 3] > 128) pZ += 1; } }
    ok('bílý motýlek na bílém pozadí: z fotky, bez ukousnutých křídel', !!zB && pZ > pT * 0.8, `${zB ? 'z fotky' : 'nevzat'} · pokrytí šablony ${pT ? Math.round((pZ / pT) * 100) : 0} %`);
  }

  /*
   * Patrik (2. 12.): PST120BA03 — motýlek ze sady (izolace od AI) „rozbitý":
   * bílá látka u horního kraje splynula s bílým pozadím a nad motýlkem
   * zůstaly kousky látky. Izolace je teď na klíčovací barvě.
   */
  {
    const tvarM = png.nacti(fs.readFileSync(store.vykresleni('MOTK').find(one => one.postava === 'dospely-bezny').soubor.replace(/\.png$/, '-tvar.png')));
    const klic = vyk.KLICE[0];
    const fz = png.novyObraz(420, 280);
    const naMot = (x, y) => { const dx = Math.abs(x - 210); const dy = Math.abs(y - 140); return (dx >= 14 && dx < 180 && dy < 20 + dx * 0.45) || (dx < 14 && dy < 28); };
    for (let y = 0; y < 280; y++) for (let x = 0; x < 420; x++) {
      const i = (y * 420 + x) * 4; fz.body[i + 3] = 255;
      let c = klic.rgb;
      if (naMot(x, y)) {
        /* Horní třetina čistě bílá (jako na bílém pozadí by zmizela), jinde kvítky */
        const horni = y < 140 - (20 + Math.abs(x - 210) * 0.45) * 0.35;
        c = horni ? [254, 254, 254] : (x % 18 < 5 && y % 15 < 5) ? [200, 40, 80] : [246, 246, 246];
      }
      fz.body[i] = c[0]; fz.body[i + 1] = c[1]; fz.body[i + 2] = c[2];
    }
    const zK = vyk.motylekZFotky([fz], tvarM, klic);
    let pT = 0; let pZ = 0; let zelenych = 0;
    if (zK) for (let i = 0; i < tvarM.body.length; i += 4) {
      if (zK.body[i + 3] > 128 && klic.prevaha(zK.body[i], zK.body[i + 1], zK.body[i + 2]) > 20) zelenych += 1;
      if (tvarM.body[i + 3] > 128) { pT += 1; if (zK.body[i + 3] > 128) pZ += 1; }
    }
    ok('motýlek ze sady na klíčovací barvě: bílý horní kraj celý, bez zeleného lemu', !!zK && pZ > pT * 0.85 && zelenych < 20,
      `${zK ? 'vyříznut' : 'nevzat'} · pokrytí šablony ${pT ? Math.round((pZ / pT) * 100) : 0} % · zelených ${zelenych}`);
    /* Šedozelený stín kolem bílého motýlku (PMKVBM, 7. 12.) nezůstane jako šedá svatozář */
    const fs2 = png.novyObraz(420, 280);
    for (let y = 0; y < 280; y++) for (let x = 0; x < 420; x++) {
      const i = (y * 420 + x) * 4; fs2.body[i + 3] = 255;
      let c = klic.rgb;
      if (naMot(x, y)) c = [246, 246, 246];
      else if (naMot(x - 5, y - 5) || naMot(x + 5, y + 5) || naMot(x, y - 6) || naMot(x, y + 6)) c = [84, 126, 98];
      fs2.body[i] = c[0]; fs2.body[i + 1] = c[1]; fs2.body[i + 2] = c[2];
    }
    const zS = vyk.motylekZFotky([fs2], tvarM, klic);
    let sedych = 0; let plnych = 0;
    if (zS) for (let i = 0; i < zS.body.length; i += 4) {
      if (zS.body[i + 3] < 100) continue;
      plnych += 1;
      if (zS.body[i] < 180) sedych += 1;
    }
    ok('  stín na klíčovací barvě kolem bílého motýlku nezůstane jako šedý lem', !!zS && sedych < plnych * 0.01,
      `${zS ? 'vyříznut' : 'nevzat'} · šedých ${sedych} z ${plnych}`);
    /* Šedý stín bez barvy klíče (PMKVBM, LXS120V89 — 7. 12.): plynulý přechod kolem kusu pryč, tmavě modrý lem a záhyby zůstanou */
    const fs3 = png.novyObraz(420, 280);
    const vzdal = (x, y) => { for (let d = 0; d <= 14; d++) for (const [dx, dy] of [[d, 0], [-d, 0], [0, d], [0, -d], [d, d], [-d, -d], [d, -d], [-d, d]]) if (naMot(x + dx, y + dy)) return d; return 99; };
    for (let y = 0; y < 280; y++) for (let x = 0; x < 420; x++) {
      const i = (y * 420 + x) * 4; fs3.body[i + 3] = 255;
      let c = klic.rgb;
      if (naMot(x, y)) {
        const dx = Math.abs(x - 210);
        c = dx > 168 ? [28, 34, 72] : (y > 150 && dx > 60 ? [205, 205, 208] : [246, 246, 246]);
      } else {
        const d = vzdal(x, y);
        if (d <= 12) { const v = 55 + d * 6; c = [v, v + 2, v]; }
      }
      fs3.body[i] = c[0]; fs3.body[i + 1] = c[1]; fs3.body[i + 2] = c[2];
    }
    const zT = vyk.motylekZFotky([fs3], tvarM, klic);
    let sedeStiny = 0; let modre = 0; let zahyb = 0;
    if (zT) for (let i = 0; i < zT.body.length; i += 4) {
      if (zT.body[i + 3] < 128) continue;
      const [r, g, b] = [zT.body[i], zT.body[i + 1], zT.body[i + 2]];
      if (b - r > 25) modre += 1; else if (r < 150) sedeStiny += 1; else if (r < 225) zahyb += 1;
    }
    ok('  šedý stín bez barvy klíče kolem bílého motýlku pryč, tmavě modrý lem a záhyb zůstanou',
      !!zT && sedeStiny < 40 && modre > 30 && zahyb > 200, `${zT ? 'vyříznut' : 'nevzat'} · šedých ${sedeStiny} · modrých ${modre} · záhybu ${zahyb}`);
    /* Široká černošedá svatozář (PMSK56M, PMKJ01, PMVZBA03 — 13. 12.): tmavá zelená do černé a pak neutrální šedá do světla */
    const fs4 = png.novyObraz(420, 280);
    const vzdal4 = (x, y) => { for (let d = 0; d <= 34; d += 1) for (const [dx, dy] of [[d, 0], [-d, 0], [0, d], [0, -d], [d, d], [-d, -d], [d, -d], [-d, d]]) if (naMot(x + dx, y + dy)) return d; return 99; };
    for (let y = 0; y < 280; y++) for (let x = 0; x < 420; x++) {
      const i = (y * 420 + x) * 4; fs4.body[i + 3] = 255;
      let c = klic.rgb;
      if (naMot(x, y)) c = [244, 244, 246];
      else {
        const d = vzdal4(x, y);
        /* Stín od AI na klíči: zelená tmavne až skoro do černé, u kusu tenký neutrálně tmavý pás */
        if (d <= 4) { const v = 40 + (4 - d) * 10; c = [v, v, v]; }
        else if (d <= 32) { const t = (d - 4) / 28; c = [Math.round(3 + 1 * t), Math.round(10 + 167 * t), Math.round(5 + 59 * t)]; }
      }
      fs4.body[i] = c[0]; fs4.body[i + 1] = c[1]; fs4.body[i + 2] = c[2];
    }
    const zH = vyk.motylekZFotky([fs4], tvarM, klic);
    let tmave = 0; let svetle = 0;
    if (zH) for (let i = 0; i < zH.body.length; i += 4) {
      if (zH.body[i + 3] < 128) continue;
      if (zH.body[i] < 160) tmave += 1; else svetle += 1;
    }
    ok('  široká černošedá svatozář kolem bílého motýlku pryč', !!zH && tmave < svetle * 0.03 && svetle > 500, `${zH ? 'vyříznut' : 'nevzat'} · tmavých ${tmave} · světlých ${svetle}`);
    /* Matný bílý motýlek se stínovanými okraji (PMSK56M, 13. 12.) se stínem od AI nesmí okousat — výřez musí projít */
    const fs5 = png.novyObraz(420, 280);
    for (let y = 0; y < 280; y++) for (let x = 0; x < 420; x++) {
      const i = (y * 420 + x) * 4; fs5.body[i + 3] = 255;
      let c = klic.rgb;
      if (naMot(x, y)) {
        const dx = Math.abs(x - 210); const kraj = Math.min(Math.abs(y - 140) / (20 + dx * 0.45), 1);
        const v = Math.round(238 - 70 * kraj * kraj);
        c = dx > 168 ? [24, 32, 74] : [v, v, v + 2];
      } else {
        const d = vzdal4(x, y);
        if (d <= 24) { const t = d / 24; c = [Math.round(4 * t), Math.round(20 + 157 * t), Math.round(8 + 56 * t)]; }
      }
      fs5.body[i] = c[0]; fs5.body[i + 1] = c[1]; fs5.body[i + 2] = c[2];
    }
    const zM = vyk.motylekZFotky([fs5], tvarM, klic);
    let pT5 = 0; let pZ5 = 0; let modre5 = 0;
    if (zM) for (let i = 0; i < tvarM.body.length; i += 4) {
      if (zM.body[i + 3] > 128 && zM.body[i + 2] - zM.body[i] > 25) modre5 += 1;
      if (tvarM.body[i + 3] > 128) { pT5 += 1; if (zM.body[i + 3] > 128) pZ5 += 1; }
    }
    ok('  matný bílý motýlek se stínovanými okraji a modrými konci se vyřízne celý', !!zM && pZ5 > pT5 * 0.8 && modre5 > 30,
      `${zM ? 'vyříznut' : 'nevzat'} · pokrytí ${pT5 ? Math.round(pZ5 / pT5 * 100) : 0} % · modrých ${modre5}`);
    ok('  zadání izolace chce klíčovací pozadí, ne bílé', /green \(#00B140\) chroma-key/.test(vyk.zadaniIzolace(['suspenders'], '', klic)) && !/white \(#FFFFFF\)/.test(vyk.zadaniIzolace(['suspenders'], '', klic)));
  }

  /*
   * Kšandy s vadným uloženým vzorkem (kus spony) se při kreslení „Bez AI"
   * nekreslí úpletem v barvě z názvu: látka se najde znovu z fotek a uloží.
   */
  {
    const bila = png.novyObraz(40, 80);
    /* Vadný vzorek: kus chromované spony nad páskem */
    for (let i = 0; i < bila.body.length; i += 4) { const kovovy = i < bila.body.length * 0.3; bila.body[i] = kovovy ? 232 : 86; bila.body[i + 1] = kovovy ? 232 : 30; bila.body[i + 2] = kovovy ? 236 : 46; bila.body[i + 3] = 255; }
    store.zapisProdukt({ kod: 'KSV1', typ: 'ksandy', varianta: 'siroke', hex: '#808080', vzorek: 'data:image/png;base64,' + png.uloz(bila).toString('base64'), vzorekCm: 3,
      rucne: false, velikosti: false, schvaleno: false });
    const fp = png.novyObraz(600, 600);
    for (let y = 0; y < 600; y++) for (let x = 0; x < 600; x++) {
      const i = (y * 600 + x) * 4; fp.body[i + 3] = 255;
      const naPasku = (x >= 150 && x < 200) || (x >= 400 && x < 450);
      const c = naPasku && y < 520 ? ((x + y) % 6 < 3 ? [86, 30, 46] : [74, 26, 40]) : naPasku && y < 580 ? [20, 20, 20] : [255, 255, 255];
      fp.body[i] = c[0]; fp.body[i + 1] = c[1]; fp.body[i + 2] = c[2];
    }
    let volaniK = 0;
    vyk.nastavKreslire(async (zadani, vstup) => { volaniK += 1; return vstup; });
    const rK = await vyk.vykresliKus('KSV1', -1, 'dospely-bezny', { fotky: [fp], bezAi: true, nahradit: true });
    const vK = store.vykresleni('KSV1').find(one => one.postava === 'dospely-bezny' && one.cast === -1);
    const rowK = store.produktyRows().find(one => one.kod === 'KSV1');
    const novy = rowK && rowK.vzorek ? png.nacti(Buffer.from(rowK.vzorek.split(',')[1], 'base64')) : null;
    const st = novy ? novy.body[Math.floor(novy.body.length / 8) * 4] : 0;
    ok('kšandy s vadným vzorkem: látka znovu z fotky a uložená, bez AI', rK.stav === 'hotovo' && vK && vK.model === 'vzorek' && volaniK === 0 && !!novy && st < 120,
      `${rK.stav} ${rK.potiz} · ${vK && vK.model} · AI ${volaniK}× · vzorek ${novy ? novy.sirka + '×' + novy.vyska : '—'} r=${st}`);
  }

  /*
   * Patrik (3. 12.): lem kapesníčku „některé to pozná a jiné ne… moc
   * silný". Kapesníček z fotky: složený na čtvrtinu, focený šikmo
   * (kosočtverec nižší než širší), boční rohy uříznuté — špička a lem
   * ve skutečné velikosti, šalvějový lem na bílé se pozná taky.
   */
  {
    const kap = require(path.join(DIST, 'zkusebna/kapesnicek.js'));
    /* Fotka 1000×1000: strana 11,5 cm (čtvrtina 23 cm) = 700 bodů, zkrácení svisle 0,55, lem 0,65 cm */
    const F = 1000; const fot = png.novyObraz(F, F);
    const naCmF = 700 / 11.5; const cS = 0.55; const ax = 520; const ay = 150;
    for (let y = 0; y < F; y++) for (let x = 0; x < F; x++) {
      const i = (y * F + x) * 4; fot.body[i + 3] = 255;
      /* Zpět do roviny kapesníčku: u podél levé hrany, v podél pravé (cm) */
      const rx = (x - ax) / naCmF; const ry = (y - ay) / (naCmF * cS);
      const u = (-rx + ry) / Math.SQRT2; const v = (rx + ry) / Math.SQRT2;
      const uvnitr = u >= 0 && v >= 0 && u <= 11.5 && v <= 11.5;
      const c = !uvnitr ? [255, 255, 255] : (Math.min(u, v) < 0.65 ? [150, 172, 150] : [250, 250, 248]);
      fot.body[i] = c[0]; fot.body[i + 1] = c[1]; fot.body[i + 2] = c[2];
    }
    const tv = png.novyObraz(260, 160);
    for (let y = 0; y < 160; y++) for (let x = 0; x < 260; x++) {
      if (y > 10 + Math.abs(x - 140) * 0.62 && y < 150 && x > 10 && x < 250) { const i = (y * 260 + x) * 4; tv.body[i] = 128; tv.body[i + 1] = 128; tv.body[i + 2] = 128; tv.body[i + 3] = 255; }
    }
    const v = kap.kapesnicekZRohu(tv, [fot], 20, 23, true);
    const b = (x, y) => v ? Array.from(v.obraz.body.slice((y * 260 + x) * 4, (y * 260 + x) * 4 + 3)) : [0, 0, 0];
    ok('kapesníček z fotky: šikmo focený a uříznutý kosočtverec se najde, lem šalvějový změřený ve skutečné šíři',
      !!v && Math.abs(v.lemCm - 0.65) < 0.15 && b(140, 16)[0] < 200 && b(140, 110)[0] > 220,
      v ? `lem ${v.lemCm.toFixed(2)} cm · špička ${b(140, 16)} · vnitřek ${b(140, 110)}` : 'nenalezen');
    /* Kapesníček na kartičce (KKDS): tvar nad kartičkou, kartička ne */
    const fk = png.novyObraz(400, 400);
    for (let y = 0; y < 400; y++) for (let x = 0; x < 400; x++) {
      const i = (y * 400 + x) * 4; fk.body[i + 3] = 255;
      let c = [255, 255, 255];
      if (x > 100 && x < 300 && y > 250 && y < 360) c = [238, 238, 238];
      else if (y > 60 && y <= 250 && Math.abs(x - 200) < (y - 60) * 0.55 && Math.abs(x - 200) < 100) c = [30, 60, 170];
      fk.body[i] = c[0]; fk.body[i + 1] = c[1]; fk.body[i + 2] = c[2];
    }
    const kk = kap.kapesnicekNaKarte(tv, [fk]);
    let modrych = 0; let svetlych = 0;
    if (kk) for (let i = 0; i < kk.obraz.body.length; i += 4) { if (kk.obraz.body[i + 3] < 128) continue; if (kk.obraz.body[i + 2] > 140 && kk.obraz.body[i] < 80) modrych++; else if (kk.obraz.body[i] > 200) svetlych++; }
    ok('  kapesníček složený na kartičce: tvar z fotky bez kartičky', !!kk && modrych > 500 && svetlych < modrych * 0.03, `${kk ? 'ano' : 'ne'} · modrých ${modrych} · světlých ${svetlych}`);
    /* Kapsa saka je šikmá (Patrik, 20. 12.: „nedává do kapsy"): pod linkou kapsy nic, nad ní celý */
    const tv2 = png.novyObraz(260, 160);
    const kapsa = x => 150 - (x - 11) * 0.25;
    for (let y = 0; y < 160; y++) for (let x = 0; x < 260; x++) {
      if (y > 10 + Math.abs(x - 140) * 0.62 && y < kapsa(x) && x > 10 && x < 250) tv2.body[(y * 260 + x) * 4 + 3] = 255;
    }
    const k2 = kap.kapesnicekNaKarte(tv2, [fk]);
    const t2 = kap.spickaSablony(tv2);
    let podKapsou = 0; let nadKapsou = 0;
    const linka = x => t2.levy.y + (x - t2.levy.x) * (t2.pravy.y - t2.levy.y) / (t2.pravy.x - t2.levy.x);
    if (k2) for (let y = 0; y < 160; y++) for (let x = 0; x < 260; x++) {
      if (k2.obraz.body[(y * 260 + x) * 4 + 3] < 128) continue;
      if (y > linka(x) + 1) podKapsou++; else nadKapsou++;
    }
    let tesne = 0;
    if (k2) for (let x = 100; x < 200; x++) { const y = Math.floor(linka(x)) - 1; if (k2.obraz.body[(y * 260 + x) * 4 + 3] > 128) tesne++; }
    ok('  kapesníček na kartičce zasunutý do šikmé kapsy', !!k2 && podKapsou === 0 && nadKapsou > 500 && tesne > 90, `pod kapsou ${podKapsou} · nad ${nadKapsou} · až ke kapse ${tesne}/100`);
    /*
     * Patrik (20. 12., KAPL08): bílý kapesníček s šedým lemem na bílém
     * pozadí, boční rohy uříznuté okrajem fotky — horní trojúhelník mezi
     * lemem vypadal jako „kartička" a do kapsy šel jen proužek lemu.
     */
    const fb = png.novyObraz(400, 400);
    for (let y = 0; y < 400; y++) for (let x = 0; x < 400; x++) {
      const i = (y * 400 + x) * 4; fb.body[i + 3] = 255;
      /* Široký kosočtverec: lem nahoře, boky uříznuté fotkou, spodní vrstva rovně pod rohy */
      const d = Math.abs(x - 200); let c = [255, 255, 255];
      const horni = 40 + d * 0.35;
      if (y >= horni && y < horni + 8) c = [95, 95, 98];
      /* Na uříznutých rozích je vidět lem spodních vrstev */
      else if (y >= horni && y < 201 && (x < 5 || x > 394)) c = [110, 110, 112];
      else if (y >= horni + 8 && y < 199) c = [253, 253, 253];
      else if (y >= 199 && y < 201) c = [236, 236, 238];
      fb.body[i] = c[0]; fb.body[i + 1] = c[1]; fb.body[i + 2] = c[2];
    }
    ok('  bílý s lemem na bílém, rohy uříznuté fotkou: není to kartička', kap.kapesnicekNaKarte(tv, [fb]) === null);
  }

  /*
   * Patrik (3. 12.): kožená poutka „špatně rozeznává", složité vzory
   * „nezvládá". Koncovka (kůže + klip) se vyřízne z fotky výrobku a pruh
   * látky nad ní se vezme ve skutečném měřítku.
   */
  {
    const kf = require(path.join(DIST, 'zkusebna/ksandyfoto.js'));
    const F = 600; const fot = png.novyObraz(F, F);
    for (let y = 0; y < F; y++) for (let x = 0; x < F; x++) {
      const i = (y * F + x) * 4; fot.body[i + 3] = 255;
      let c = [255, 255, 255];
      for (const x0 of [180, 360]) {
        const u = x - x0;
        if (u >= 0 && u < 60 && y < 400) c = (Math.floor(y / 15) % 2) ? [200, 30, 40] : [30, 30, 160];
        else if (u >= 5 && u < 55 && y >= 400 && y < 470) c = [96, 60, 36];
        else if (u >= 18 && u < 42 && y >= 470 && y < 540) c = [190, 190, 196];
      }
      fot.body[i] = c[0]; fot.body[i + 1] = c[1]; fot.body[i + 2] = c[2];
    }
    const k = kf.koncovkyZFotky(fot);
    const hnedych = k ? Array.from({ length: k.koncovka.sirka * k.koncovka.vyska }, (_, i) => i * 4).filter(i => k.koncovka.body[i + 3] > 128 && Math.abs(k.koncovka.body[i] - 96) < 20 && Math.abs(k.koncovka.body[i + 2] - 36) < 20).length : 0;
    const pruhPruhovany = k ? new Set(Array.from({ length: k.pruh.vyska }, (_, y) => k.pruh.body[(y * k.pruh.sirka + (k.pruh.sirka >> 1)) * 4] > 100)).size === 2 : false;
    ok('kšandy z fotky: koncovka s kůží vyříznutá, pruh látky s potiskem nad ní, šířka pásku změřená',
      !!k && hnedych > 1500 && pruhPruhovany && Math.abs(k.sirkaPasku - 60) < 4,
      k ? `koncovka ${k.koncovka.sirka}×${k.koncovka.vyska} · kůže ${hnedych} b · pásek ${Math.round(k.sirkaPasku)} b · pruh ${k.pruh.sirka}×${k.pruh.vyska}` : 'nenalezeno');
  }

  /* Pivní kšandy (Patrik, 3. 12.): pruh s velkým potiskem bez bílé příčky z kroužku, která se opakovala */
  {
    const kf = require(path.join(DIST, 'zkusebna/ksandyfoto.js'));
    const pr = png.novyObraz(60, 200);
    for (let y = 0; y < 200; y++) for (let x = 0; x < 60; x++) {
      const i = (y * 60 + x) * 4; pr.body[i + 3] = 255;
      /* Černý pás, žluté korbely s bílou pěnou (krátké), dole bílá linka přes celý pás */
      let c = [25, 25, 28];
      if (y % 50 > 10 && y % 50 < 35 && x > 17 && x < 43) c = y % 50 < 15 ? [250, 250, 250] : [230, 200, 40];
      if (y > 150 && y < 156) c = [252, 252, 252];
      pr.body[i] = c[0]; pr.body[i + 1] = c[1]; pr.body[i + 2] = c[2];
    }
    const o = kf.orizniPruh(pr);
    let bile = 0;
    for (let y = 0; y < o.vyska; y++) { let r = 0; for (let x = 0; x < 60; x++) if (o.body[(y * 60 + x) * 4] > 240) r++; if (r > 30) bile++; }
    ok('kšandy: pruh látky bez bílé příčky, pěna potisku zůstane', o.vyska >= 120 && bile === 0, `${o.vyska} řádků · příček ${bile}`);
  }

  /* Otvírák (Patrik, 5. 12.: „spona s otvírákem je stále nepřesná"): horní hrana patří ke koncovce, otvor je průhledný */
  {
    const kf = require(path.join(DIST, 'zkusebna/ksandyfoto.js'));
    const F = 600; const fot = png.novyObraz(F, F);
    for (let y = 0; y < F; y++) for (let x = 0; x < F; x++) {
      const i = (y * F + x) * 4; fot.body[i + 3] = 255;
      let c = [255, 255, 255];
      for (const [x0, otvirak] of [[160, true], [360, false]]) {
        const u = x - x0;
        /* Černá látka s bílými a žlutými korbely */
        const latka = (Math.floor(y / 20) + Math.floor(u / 20)) % 3 === 0 ? [235, 235, 230] : (Math.floor(y / 20) + Math.floor(u / 20)) % 3 === 1 ? [220, 180, 40] : [15, 15, 18];
        if (otvirak) {
          if (u >= 0 && u < 70 && y < 180) c = latka;
          /* Kovový otvírák od 180: plech s otvorem 205–240, pod ním kůže a klip */
          else if (u >= -4 && u < 74 && y >= 180 && y < 300) c = (u >= 15 && u < 55 && y >= 205 && y < 240) ? [255, 255, 255] : [185, 185, 190];
          else if (u >= 10 && u < 60 && y >= 300 && y < 370) c = [20, 20, 20];
          else if (u >= 20 && u < 50 && y >= 370 && y < 440) c = [170, 170, 175];
        } else {
          if (u >= 0 && u < 70 && y < 300) c = latka;
          else if (u >= 6 && u < 64 && y >= 300 && y < 370) c = [20, 20, 20];
          else if (u >= 20 && u < 50 && y >= 370 && y < 440) c = [170, 170, 175];
        }
      }
      fot.body[i] = c[0]; fot.body[i + 1] = c[1]; fot.body[i + 2] = c[2];
    }
    const k = kf.koncovkyZFotky(fot);
    const ot = k && k.koncovky ? k.koncovky[0] : null;
    let pruhledne = 0; let kovNahore = 0;
    if (ot) {
      const s = ot.sirka; const stred = s >> 1;
      for (let y = 0; y < ot.vyska; y++) {
        const i = (y * s + stred) * 4;
        if (ot.body[i] === 255 && ot.body[i + 1] === 255 && ot.body[i + 3] === 0) pruhledne += 1;
        if (y < 12 && ot.body[i + 3] > 200 && Math.abs(ot.body[i] - 185) < 12) kovNahore += 1;
      }
    }
    ok('kšandy: otvírák celý od horní hrany, otvor v něm průhledný, druhá koncovka zvlášť',
      !!ot && kovNahore >= 6 && pruhledne >= 20 && !!k.koncovky && k.koncovky[1].vyska < ot.vyska,
      ot ? `otvírák ${ot.sirka}×${ot.vyska} · kov nahoře ${kovNahore} · průhledných ${pruhledne}` : 'nenalezeno');
  }

  /* Seznam „Set obsahuje" (SLDN06: v názvu jen „a doplňky", kšandy tmavě hnědé, ne béžové jako kravata) */
  {
    const produkty = require(path.join(DIST, 'zkusebna/produkty.js'));
    const pol = produkty.polozkyZPopisu('<p>Set obsahuje:</p><ul><li><strong>Tmavě hnědé kšandy</strong> – široké 3,5 cm</li><li>Pánský motýlek – béžový</li><li>Kapesníček do saka – béžový</li><li>Společenské ponožky</li></ul><p>Jemná struktura…</p>');
    ok('seznam „obsahuje" z popisu: položky sady i s barvou', pol.length === 4 && /Tmavě hnědé kšandy/.test(pol[0]) && /Kapesníček/.test(pol[2]), pol.join(' | '));
    const r = produkty.__test.zarad('Pánská dárková sada (6 ks) – béžová kravata s proužky, motýlek, kšandy a doplňky', 'Sady', {}, pol.join(' · '));
    ok('  dárková sada dostane i kapesníček, který je jen v seznamu', (r.casti || []).some(c => c.typ === 'kapesnicek') && (r.casti || []).some(c => c.typ === 'ksandy'), JSON.stringify(r.casti));
    const odr = produkty.polozkyZPopisu('<p>• Černé kšandy – široké • Kravatu – černá • Kapesníček do saka – bílý</p>'.replace('<p>', '<p>Balení obsahuje: '));
    ok('  i seznam s puntíky místo odrážek', odr.length === 3 && /Kravatu/.test(odr[1]), odr.join(' | '));
  }

  /* Složení podle nadpisu popisu (Patrik, 5. 12.: svatební kravaty jsou regaty s kapesníčkem) */
  {
    const produkty = require(path.join(DIST, 'zkusebna/produkty.js'));
    const zarad = produkty.__test.zarad;
    const nad = produkty.nadpisZPopisu('<h3>Bílá svatební kravata se stříbrnými ornamenty – regata s kapesníčkem</h3> <p>Bílá regata…</p>');
    const r = zarad('Bílá svatební kravata se stříbrnými ornamenty', 'Svatební kravaty', {}, nad);
    ok('svatební kravata s nadpisem „regata s kapesníčkem" → regata + kapesníček',
      r.varianta === 'regata' && (r.casti || []).length === 1 && r.casti[0].typ === 'kapesnicek', `${r.varianta} ${JSON.stringify(r.casti)}`);
    const m = zarad('Bílý bavlněný vázací motýlek s vínově růžovými kvítky', 'Motýlky', {}, produkty.nadpisZPopisu('<p><strong>Bílý vázací bavlněný motýlek s vínově růžovými kvítky</strong></p>'));
    ok('motýlek bez zmínky o kapesníčku zůstane sám', m.varianta === 'motylek' && !(m.casti || []).length, JSON.stringify(m));
    const v = zarad('Bordó pánský motýlek s béžovým lemem a puntíky', 'Motýlky', {}, produkty.nadpisZPopisu('<p><strong>Pánský motýlek Quentino – vínový s béžovými puntíky, včetně kapesníčku</strong></p>'));
    ok('motýlek „včetně kapesníčku" v nadpisu → sada s kapesníčkem', (v.casti || []).some(c => c.typ === 'kapesnicek'), JSON.stringify(v.casti));
  }

  /* Velikost vzoru kravaty (Patrik, 5. 12.: buldočci, proužky): perioda vzoru na listu se změří */
  {
    const tv = png.novyObraz(200, 600); const o = png.novyObraz(200, 600);
    for (let y = 0; y < 600; y++) for (let x = 0; x < 200; x++) {
      const sirka = 30 + y * 0.12;
      if (Math.abs(x - 100) > sirka) continue;
      const i = (y * 200 + x) * 4; tv.body[i + 3] = 255; tv.body[i] = 128;
      const v = ((x + y * 0.4) % 18) < 9 ? 200 : 60;
      o.body[i] = v; o.body[i + 1] = v; o.body[i + 2] = v; o.body[i + 3] = 255;
    }
    const per = vyk.periodaVzoru(o, tv);
    const plna = png.novyObraz(200, 600); for (let i = 0; i < plna.body.length; i += 4) { plna.body[i] = 90; plna.body[i + 1] = 20; plna.body[i + 2] = 30; plna.body[i + 3] = 255; }
    ok('velikost vzoru kravaty: perioda proužků změřená, u jednobarevné žádná', per !== null && Math.abs(per - 18) <= 2 && vyk.periodaVzoru(plna, tv) === null, `perioda ${per}`);
  }

  /* KAPL09: kapesníček s lemem bez AI — barvy a šířka lemu z fotky */
  {
    const fk = png.novyObraz(320, 320);
    for (let y = 0; y < 320; y++) for (let x = 0; x < 320; x++) {
      const i = (y * 320 + x) * 4; fk.body[i + 3] = 255;
      const d = Math.abs(x - 160) + Math.abs(y - 160);
      const c = d > 130 ? [255, 255, 255] : d > 124 ? [222, 170, 60] : [247, 247, 245];
      fk.body[i] = c[0]; fk.body[i + 1] = c[1]; fk.body[i + 2] = c[2];
    }
    const tk = png.novyObraz(200, 120);
    for (let y = 0; y < 120; y++) for (let x = 0; x < 200; x++) {
      if (y > 10 + Math.abs(x - 100) && y < 110 && Math.abs(x - 100) < 90) { const i = (y * 200 + x) * 4; tk.body[i] = 128; tk.body[i + 1] = 128; tk.body[i + 2] = 128; tk.body[i + 3] = 255; }
    }
    const L = vyk.__test.kapesnicekSLemem(tk, [fk], 10, 24);
    const bod = (x, y) => L ? Array.from(L.body.slice((y * 200 + x) * 4, (y * 200 + x) * 4 + 3)) : [0, 0, 0];
    const spicka = bod(100, 14); const stred = bod(100, 80);
    /* Lem: 6 bodů ze strany ~184 bodů → ~0,8 cm → při 10 b/cm asi 8 bodů od horní hrany */
    let lemu = 0; for (let y = 12; y < 60; y++) { const c = bod(100, y); if (c[2] < 120) lemu += 1; else break; }
    ok('kapesníček s lemem bez AI: hořčicový lem nahoře, bílá látka uvnitř, lem úzký jako na fotce',
      !!L && spicka[2] < 120 && spicka[0] > 180 && stred[2] > 220 && lemu >= 4 && lemu <= 14, `${L ? 'ano' : 'ne'} · špička ${spicka} · střed ${stred} · lem ${lemu} b`);
    /* Puntíky po celé ploše lem nejsou → null (kreslí AI) */
    const fp = png.novyObraz(320, 320);
    for (let y = 0; y < 320; y++) for (let x = 0; x < 320; x++) {
      const i = (y * 320 + x) * 4; fp.body[i + 3] = 255;
      const d = Math.abs(x - 160) + Math.abs(y - 160);
      const c = d > 130 ? [255, 255, 255] : (x % 20 < 6 && y % 20 < 6) ? [222, 170, 60] : [30, 40, 90];
      fp.body[i] = c[0]; fp.body[i + 1] = c[1]; fp.body[i + 2] = c[2];
    }
    ok('  puntíkovaný kapesníček za kapesníček s lemem nevezme', vyk.__test.kapesnicekSLemem(tk, [fp], 10, 24) === null);
  }

  /*
   * Patrik (2. 12.): u kšand byla „látka" kus spony, kožené poutko
   * s nýty nebo mezera mezi pásky; spony nerealistické; některé kšandy
   * mají kožená poutka.
   */
  {
    const ksm = require(path.join(DIST, 'zkusebna/ksandy.js'));
    check('kožená poutka z popisu: hnědá, černá, žádná',
      [ksm.kuzeZTextu('Pevné kovové klipy + pravá hnědá kůže'), ksm.kuzeZTextu('kšandy s černými koženými poutky'), ksm.kuzeZTextu('Kšandy s kovovými klipy')],
      ['hneda', 'cerna', null]);
    /*
     * Patrik (2. 12.): PSS120BR „nemají kožená poutka" — popis mluví
     * o středu z eko kůže (záda). Poutka podle štítku „Pravá … kůže"
     * nebo názvu, popis se nečte.
     */
    const stitek = (jmeno, aktivni = 1) => `<CODE>X</CODE><LABELS><LABEL><NAME>Novinka</NAME><ACTIVE_YN>0</ACTIVE_YN></LABEL><LABEL><NAME>${jmeno}</NAME><ACTIVE_YN>${aktivni}</ACTIVE_YN></LABEL></LABELS><DESCRIPTIONS>Střed kšand z kvalitní eko kůže</DESCRIPTIONS>`;
    check('kožená poutka ze štítku a názvu, ne ze „středu z eko kůže" v popisu',
      [ksm.kuzeZProduktu('<CODE>PSS120BR</CODE><DESCRIPTIONS>Střed kšand z kvalitní eko kůže. Hodí se ke koženým botám.</DESCRIPTIONS>', 'Bordó pánské široké kšandy'),
        ksm.kuzeZProduktu(stitek('Pravá černá kůže'), 'Bordó pánský set s modro-vínovým květinovým vzorem – kšandy, motýlek a kapesníček'),
        ksm.kuzeZProduktu(stitek('Pravá koňaková kůže'), 'Šedé pánské široké kšandy s koňakovou pravou kůží'),
        ksm.kuzeZProduktu(stitek('Pravá tmavě hnědá kůže', 0), 'Šedé kšandy'),
        ksm.kuzeZProduktu(stitek('Pravá černá kůže'), 'Hnědé pánské široké kšandy s pruhy a pravou tmavě hnědou kůží'),
        ksm.kuzeZTextu('Pánské kšandy z eko kůže')],
      [null, 'cerna', 'konak', null, 'tmave-hneda', null]);
    const dlazdice = (fn) => { const o = png.novyObraz(40, 80); for (let y = 0; y < 80; y++) for (let x = 0; x < 40; x++) { const c = fn(x, y); const i = (y * 40 + x) * 4; o.body[i] = c[0]; o.body[i + 1] = c[1]; o.body[i + 2] = c[2]; o.body[i + 3] = 255; } return o; };
    const latka = dlazdice((x, y) => ((x + y) % 4 < 2 ? [110, 30, 50] : [96, 24, 42]));
    const nyt = dlazdice((x, y) => (Math.hypot(x - 20, y - 30) < 5 ? [240, 240, 240] : [92, 58, 38]));
    const mezera = dlazdice((x, y) => (y > 36 && y < 44 ? [255, 255, 255] : [110, 30, 50]));
    const motylekUKraje = dlazdice((x, y) => (x + (80 - y) < 18 ? [70, 66, 60] : ((x + y) % 4 < 2 ? [110, 30, 50] : [96, 24, 42])));
    check('vzorek pásku: látka ano; nýt, mezera mezi pásky a roh motýlka u kraje ne',
      [ksm.kontrolaVzorkuPasku(latka, [109, 26, 42]).ok, ksm.kontrolaVzorkuPasku(nyt, [109, 26, 42]).ok,
        ksm.kontrolaVzorkuPasku(mezera, [109, 26, 42]).ok, ksm.kontrolaVzorkuPasku(motylekUKraje, [109, 26, 42]).ok],
      [true, false, false, false]);
    /* Dva pásky v šabloně → přezka a klip na obou, s kůží navíc hnědé poutko */
    const t = png.novyObraz(300, 600);
    for (let y = 40; y < 520; y++) for (const x0 of [60, 210]) for (let x = x0; x < x0 + 30; x++) { const i = (y * 300 + x) * 4; t.body[i] = 128; t.body[i + 1] = 128; t.body[i + 2] = 128; t.body[i + 3] = 255; }
    /*
     * Patrik (20. 12.): „u kojence jsou rozbité klipy u kšand" — pásky
     * kojence jdou šikmo a šablona je dole uříznutá našikmo. Střed a sklon
     * se berou z pásku, ne z uříznutého konce; spona sedí na pásku a je
     * otočená po něm.
     */
    {
      const kf = require(path.join(DIST, 'zkusebna/ksandyfoto.js'));
      const s = png.novyObraz(400, 600);
      for (let y = 40; y < 500; y++) for (const [x0, k] of [[80, 0.1], [290, -0.1]]) {
        const zac = x0 + k * (y - 40);
        for (let x = Math.round(zac); x < Math.round(zac) + 40; x++) {
          if (y > 480 && x - zac > 40 - (y - 480) * 2) continue;
          const i = (y * 400 + x) * 4; s.body[i] = 128; s.body[i + 1] = 128; s.body[i + 2] = 128; s.body[i + 3] = 255;
        }
      }
      const konce = ksm.konceKsand(s).sort((a, b) => a.cx - b.cx);
      const ocek = [80 + 0.1 * 459 + 20, 290 - 0.1 * 459 + 20];
      ok('šikmý pásek uříznutý našikmo: střed konce na pásku, sklon po pásku',
        konce.length === 2 && Math.abs(konce[0].cx - ocek[0]) < 2.5 && Math.abs(konce[1].cx - ocek[1]) < 2.5
          && Math.abs(konce[0].sklon - 0.1) < 0.015 && Math.abs(konce[1].sklon + 0.1) < 0.015,
        konce.map(one => `${one.cx.toFixed(1)}/${one.sklon.toFixed(3)}`).join(' · ') + ` (čekám ${ocek.map(one => one.toFixed(1)).join(', ')})`);
      const klip = png.novyObraz(40, 60);
      for (let i = 0; i < klip.body.length; i += 4) { klip.body[i] = 180; klip.body[i + 1] = 180; klip.body[i + 2] = 185; klip.body[i + 3] = 255; }
      const pol = kf.polozKoncovky(s, konce, { koncovka: klip, koncovky: null, sirkaPasku: 40, pruh: klip, jistota: 1 }, 10, 4);
      /* Střed spony nahoře a dole (levá polovina obrázku) */
      const stredRadku = (y) => { let a = -1; let b = -1; for (let x = 0; x < 200; x++) if (pol.obraz.body[(y * 400 + x) * 4 + 3] > 128) { if (a < 0) a = x; b = x; } return a < 0 ? null : (a + b) / 2; };
      const h0 = pol.horni.sort((a, b) => a.cx - b.cx)[0];
      const nahore = stredRadku(h0.y + 3); const dole = stredRadku(h0.y + 55);
      const pasekNaY0 = 80 + 0.1 * (h0.y - 40) + 20;
      ok('spona na šikmém pásku: střed na pásku a natočená po něm',
        nahore !== null && dole !== null && Math.abs(nahore - pasekNaY0) < 3 && dole - nahore > 3.5 && dole - nahore < 7,
        `nahoře ${nahore} (pásek ${pasekNaY0.toFixed(1)}), dole ${dole}`);
    }
    const k1 = ksm.kovKsand(t, 8.6, null); const k2 = ksm.kovKsand(t, 8.6, 'hneda');
    const bod = (o, x, y) => Array.from(o.body.slice((y * 300 + x) * 4, (y * 300 + x) * 4 + 4));
    const yA = Math.round(40 + 480 * 0.4);
    check('kovové díly: přezka ve dvou pětinách obou pásků, klip pod koncem pásku; kůže hnědá nad klipem',
      [bod(k1, 75, yA)[3] > 200, bod(k1, 225, yA)[3] > 200, bod(k1, 75, 532)[3] > 200, bod(k1, 75, 300)[3] < 60,
        bod(k2, 75, 505)[0] > bod(k2, 75, 505)[2] + 25],
      [true, true, true, true, true]);
    const u = ksm.tkaninaPasku(t, [30, 60, 110], 8.6);
    const p0 = bod(u, 75, 300);
    check('úplet v barvě výrobku (modrá zůstane modrá), mimo pásek nic', [p0[2] > p0[0] + 30, bod(u, 150, 300)[3]], [true, 0]);
    /* LXS120V17 (2. 12.): bordó vyšlo sytě červené — světlo šablony (hardLight) nesmí úplet zesvětlit */
    const sv = png.novyObraz(300, 600);
    for (let y = 40; y < 520; y++) for (const x0 of [60, 210]) for (let x = x0; x < x0 + 30; x++) { const i = (y * 300 + x) * 4; sv.body[i] = 175; sv.body[i + 1] = 175; sv.body[i + 2] = 175; sv.body[i + 3] = 255; }
    const ub = ksm.tkaninaPasku(sv, [79, 33, 47], 8.6);
    const prum = [0, 0, 0]; let nB = 0;
    for (let i = 0; i < ub.body.length; i += 4) if (ub.body[i + 3] > 200) { prum[0] += ub.body[i]; prum[1] += ub.body[i + 1]; prum[2] += ub.body[i + 2]; nB++; }
    check('úplet: průměr v barvě výrobku i na světlé šabloně (bordó nezčervená)', prum.map(v => Math.abs(v / nB - [79, 33, 47][prum.indexOf(v)]) < 6), [true, true, true]);
    /* Patrik (2. 12.): „zlom látky kousek pod sponou — horizontální linka" → světlo podél pásku bez linky */
    const sl = png.novyObraz(300, 600);
    for (let y = 40; y < 520; y++) for (const x0 of [60, 210]) for (let x = x0; x < x0 + 30; x++) {
      const i = (y * 300 + x) * 4; const v = Math.abs(y - (300 + Math.round((x - x0) * 0.1))) < 2 ? 112 : y > 300 ? 126 : 131;
      sl.body[i] = v; sl.body[i + 1] = v; sl.body[i + 2] = v; sl.body[i + 3] = 255;
    }
    const hl = ksm.vyhladSvetloPasku(sl, 8.6);
    const sloupec = (o, y) => o.body[(y * 300 + 75) * 4];
    check('světlo pásku: šikmá linka a schod pod přezkou zmizí', [Math.abs(sloupec(hl, 301) - sloupec(hl, 290)) <= 2, Math.abs(sloupec(hl, 310) - sloupec(hl, 290)) <= 2], [true, true]);
  }

  /* Kšandy vzorkem: vzorek zmenšený na skutečnou velikost, ne body po jednom */
  {
    const vz = png.novyObraz(80, 80);
    for (let y = 0; y < 80; y++) for (let x = 0; x < 80; x++) { const i = (y * 80 + x) * 4; const c = x % 8 < 4 ? 20 : 230; vz.body[i] = c; vz.body[i + 1] = c; vz.body[i + 2] = c; vz.body[i + 3] = 255; }
    const t = png.novyObraz(60, 40);
    for (let i = 0; i < t.body.length; i += 4) { t.body[i] = 128; t.body[i + 1] = 128; t.body[i + 2] = 128; t.body[i + 3] = 255; }
    /* 4 cm vzorku = 10 opakování; při 10 b/cm je opakování 4 body → 30 přechodů na 6 cm */
    const o = vyk.__test.vzorkemVeVyrezu(t, { hex: '#808080', vzorek: 'data:image/png;base64,' + png.uloz(vz).toString('base64'), vzorekCm: 4 }, 1, 10);
    let zmen = 0; for (let x = 1; x < 60; x++) if ((o.body[(5 * 60 + x) * 4] > 128) !== (o.body[(5 * 60 + x - 1) * 4] > 128)) zmen += 1;
    ok('kšandy vzorkem: pruženka ve skutečné velikosti', zmen >= 24 && zmen <= 34, `${zmen} přechodů na 6 cm (čekáno ~30)`);
  }


  /* Model vrátí, co dostal → jeden pokus (žádné opakování), nesedí; hromadně dobré staré zůstane */
  vyk.nastavKreslire(async (zadani, vstup, maska) => maluj(vstup, maska, vinovaSPruhy));
  await vyk.vykresliKus('REV1', -1, 'dospely-bezny', { fotky: [fotka], nahradit: true });
  volani = 0;
  vyk.nastavKreslire(async (zadani, vstup) => { volani += 1; posledni = { zadani }; return vstup; });
  const r2 = await vyk.vykresliKus('REV1', -1, 'dospely-bezny', { fotky: [fotka] });
  ok('model nic nezměnil → jeden pokus (kredit se neplatí dvakrát), dobré staré vykreslení zůstává',
    r2.stav === 'nesedi' && volani === 1 && /nezměnil/.test(r2.potiz) && /Zůstává předchozí/.test(r2.potiz)
      && store.vykresleni('REV1').find(one => one.postava === 'dospely-bezny').stav === 'hotovo',
    `${r2.stav}, ${volani}× · ${r2.potiz}`);
  /* Zelená místo vínové → barvy nesedí na fotku; „Nakreslit znovu" (nahradit) ho uloží i s náhledem */
  vyk.nastavKreslire(async (zadani, vstup, maska) => maluj(vstup, maska, () => [30, 160, 60]));
  const r3 = await vyk.vykresliKus('REV1', -1, 'dospely-bezny', { fotky: [fotka], nahradit: true });
  const v3 = store.vykresleni('REV1').find(one => one.postava === 'dospely-bezny' && one.cast === -1);
  ok('kus v jiných barvách než na fotce neprojde — ale uloží se i s náhledem, ať je vidět proč',
    r3.stav === 'nesedi' && /fotky výrobku/.test(r3.potiz) && v3.stav === 'nesedi'
      && !!v3.nahled && fs.existsSync(v3.nahled) && !!v3.soubor && fs.existsSync(v3.soubor), r3.potiz);
  vyk.nastavStav('REV1', -1, 'dospely-bezny', 'schvaleno');
  ok('  „Přesto použít" ho pošle do kabiny',
    !!manifest.kabina(v => 'vrstva:' + v.typ, 50, { vykresleni: (soubor, klic) => 'vyk:' + klic }).produkty.find(one => one.kod === 'REV1').vykresleni);

  /* Pestrá látka s květy: paleta proti fotce, ne průměrná barva (PKBA06, 25. 11.) */
  const kvety = png.novyObraz(200, 200);
  for (let y = 0; y < 200; y++) for (let x = 0; x < 200; x++) {
    const i = (y * 200 + x) * 4; const kus = x > 30 && x < 170 && y > 20 && y < 180;
    const d = Math.hypot((x % 20) - 10, (y % 20) - 10);
    const c = !kus ? [255, 255, 255] : d < 4 ? [200, 40, 60] : d < 7 ? [40, 120, 60] : (x + y) % 9 === 0 ? [30, 60, 160] : [236, 232, 214];
    kvety.body[i] = c[0]; kvety.body[i + 1] = c[1]; kvety.body[i + 2] = c[2]; kvety.body[i + 3] = 255;
  }
  vyk.nastavKreslire(async (zadani, vstup, maska) => maluj(vstup, maska, (y, x) => {
    const j = ((30 + (y % 140)) * 200 + (31 + (x % 138))) * 4; const k = 0.85 + 0.15 * Math.sin(y / 9);
    return [kvety.body[j] * k, kvety.body[j + 1] * k, kvety.body[j + 2] * k].map(Math.round);
  }));
  const r4 = await vyk.vykresliKus('REV1', -1, 'dospely-bezny', { fotky: [kvety], nahradit: true });
  ok('pestrá kravata s květy projde (paleta proti fotce výrobku)', r4.stav === 'hotovo', `${r4.stav} · ${r4.potiz}`);
  const pal = vyk.__test.paleta;
  const cely = png.novyObraz(40, 40); for (let i = 3; i < cely.body.length; i += 4) cely.body[i] = 255;
  const plna = (c) => { const o = png.novyObraz(40, 40); for (let i = 0; i < o.body.length; i += 4) { o.body[i] = c[0]; o.body[i + 1] = c[1]; o.body[i + 2] = c[2]; o.body[i + 3] = 255; } return o; };
  const sVinova = vyk.__test.shodaPalet(pal(plna([122, 31, 43]), cely), pal(plna([92, 22, 32]), cely));
  const sJina = vyk.__test.shodaPalet(pal(plna([122, 31, 43]), cely), pal(plna([30, 40, 200]), cely));
  const sCernaBila = vyk.__test.shodaPalet(pal(plna([25, 25, 28]), cely), pal(plna([245, 245, 240]), cely));
  ok('  shoda palet: stín nevadí, jiná barva ano (i černá proti bílé)', sVinova > 0.6 && sJina < 0.3 && sCernaBila < 0.4,
    `vínová ve stínu ${sVinova.toFixed(2)}, modrá ${sJina.toFixed(2)}, černá/bílá ${sCernaBila.toFixed(2)}`);

  /*
   * Patrik (26. 11.): vzory s bílou „působí jako děravé". Bílé květy na
   * bílé košili se od ní neliší — tvar je ale uvnitř souvislý.
   */
  {
    const T = vyk.__test; const W = 120; const H = 80;
    const obr = (fn) => { const o = png.novyObraz(W, H); for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) { const c = fn(x, y); const i = (y * W + x) * 4; o.body[i] = c[0]; o.body[i + 1] = c[1]; o.body[i + 2] = c[2]; o.body[i + 3] = c[3] ?? 255; } return o; };
    /* Motýlek: dvě křídla (trojúhelníky) a uzlík; mezi křídly nad uzlíkem je košile */
    const kridla = (x, y) => { const dx = Math.abs(x - 60); const dy = Math.abs(y - 40); return (dx >= 6 && dx < 50 && dy < 6 + dx * 0.55) || (dx < 6 && dy < 7); };
    const dovoleno = obr(() => [0, 0, 0, 255]);
    const sab = obr((x, y) => [128, 128, 128, kridla(x, y) ? 255 : 0]);
    /* Klíčovací barva: k zelenému výrobku purpurová, jinak zelená; stín pozadí je pořád pozadí */
    const fotkaS = (barvy) => obr((x, y) => (x < 20 || x > 100 || y < 10 || y > 70) ? [255, 255, 255] : barvy[(x + y) % barvy.length]);
    const kZelene = T.klicProKresbu([fotkaS([[40, 140, 60], [240, 240, 236]])]);
    const kModre = T.klicProKresbu([fotkaS([[30, 45, 90], [240, 240, 236], [200, 120, 90]])]);
    ok('  klíčovací pozadí: k zelenému výrobku jiné než zelené, k modrému zelené', kZelene.nazev !== 'green' && kModre.nazev === 'green',
      `${kZelene.nazev} / ${kModre.nazev}`);
    /* Patrik (20. 12., KPK11): tmavě smaragdová kravata a ponožky — zelené plátno by je vyklíčovalo */
    const kSmaragd = T.klicProKresbu([fotkaS([[31, 64, 58], [24, 58, 40], [46, 92, 80], [240, 240, 236]])]);
    ok('  k tmavě smaragdovému výrobku taky jiné než zelené (podle odstínu)', kSmaragd.nazev !== 'green', kSmaragd.nazev);
    const zelena = T.klicProKresbu([]);
    const kresbaK = obr((x, y) => !kridla(x, y) ? (x < 30 ? [0, 120, 44] : [0, 177, 64]) : ((x % 12 < 5) && (y % 10 < 5) ? [244, 243, 240] : [30, 50, 110]));
    const vk = T.vyklicuj(kresbaK, zelena, dovoleno);
    const aK = (x, y) => vk.body[(y * W + x) * 4 + 3];
    let derK = 0; let kusuK = 0; let mimoK = 0;
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      if (kridla(x, y)) { kusuK += 1; if (aK(x, y) < 128) derK += 1; } else if (aK(x, y) > 20) mimoK += 1;
    }
    /* Patrik (30. 11.): „sety se zadrhávají" — na kšandách kus květovaného motýlku z fotky sady */
    {
      const w = 60; const h = 200;
      const pasky = new Uint8Array(w * h);
      const kresba = png.novyObraz(w, h);
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
        const vPasku = (x >= 8 && x < 18) || (x >= 42 && x < 52);
        if (!vPasku) continue;
        pasky[y * w + x] = 255;
        const i = (y * w + x) * 4;
        const cizi = y >= 80 && y < 130;
        const c = cizi ? ((x + y) % 5 ? [245, 240, 236] : [220, 40, 90]) : ((x + y) % 4 ? [92, 24, 40] : [70, 16, 30]);
        kresba.body[i] = c[0]; kresba.body[i + 1] = c[1]; kresba.body[i + 2] = c[2]; kresba.body[i + 3] = 255;
      }
      const podil = T.opravPasky(kresba, pasky);
      const stred = (y) => kresba.body[(y * w + 12) * 4];
      ok('  kšandy ze sady: cizí látka na pásku se nahradí látkou pásku', podil > 0.2 && podil < 0.3 && stred(100) < 120 && stred(120) < 120,
        `opraveno ${Math.round(podil * 100)} %, R uprostřed ${stred(100)}`);
      const zad = vyk.zadaniVykresleni('ksandy', 'siroke', true, '', ['cely'], null, null, '', { ostatniVSade: ['bow tie'] });
      ok('  zadání sady řekne, co dalšího na fotce je, a že pásek má látku po celé délce stejnou',
        /also shows: bow tie/.test(zad) && /uniform fabric along their whole length/.test(zad));
    }
    ok('  vyříznutí podle barvy: bílé květy zůstanou, pozadí i jeho stín pryč', derK === 0 && mimoK === 0, `${derK} děr z ${kusuK}, ${mimoK} bodů pozadí`);
    /* Šablona v rozměru výrobku */
    const mensi = T.zvetsiKolemStredu(sab, 0.5, 0.5);
    let sirka = 0; for (let x = 0; x < W; x++) if (mensi.body[(40 * W + x) * 4 + 3] > 128) sirka += 1;
    /* Patrik (26. 11.): „motýlky stále zlobí velikostí" — nakreslený o 15 % širší se srovná na šířku šablony */
    const velky = T.zvetsiKolemStredu(sab, 1.15, 1.1);
    const dor = T.dorovnejVelikost(velky, sab, 'motylek');
    let sirkaD = 0; for (let x = 0; x < W; x++) if (dor.obraz.body[(40 * W + x) * 4 + 3] > 128) sirkaD += 1;
    let sirkaS = 0; for (let x = 0; x < W; x++) if (sab.body[(40 * W + x) * 4 + 3] > 128) sirkaS += 1;
    ok('  přerostlý motýlek se dorovná na šířku šablony (rozměr z e-shopu)', Math.abs(sirkaD - sirkaS) <= 3 && dor.meritko < 0.92,
      `${sirkaD} / ${sirkaS} bodů, měřítko ${dor.meritko.toFixed(2)}`);
    ok('  šablona motýlka se zmenší na rozměr výrobku kolem uzlíku', Math.abs(sirka - 50) <= 3 && mensi.body[(40 * W + 60) * 4 + 3] > 128, `${sirka} bodů`);
  }

  /* Několik naráz: nejvýš tolik souběžně, kolik se řekne, a všechny se udělají */
  let ted = 0; let nejvic = 0; const hotove = [];
  await vyk.poSkupinach([1, 2, 3, 4, 5, 6, 7], 3, async u => {
    ted += 1; nejvic = Math.max(nejvic, ted);
    await new Promise(res => setTimeout(res, 5));
    ted -= 1; hotove.push(u);
  });
  ok('dávka běží po několika naráz', nejvic === 3 && hotove.length === 7, `${nejvic} naráz, ${hotove.length} hotových`);

  /* Hotové vykreslení jde do kabiny, zamítnuté ne */
  vyk.nastavKreslire(async (zadani, vstup, maska) => maluj(vstup, maska, () => [118, 30, 42]));
  await vyk.vykresliKus('REV1', -1, 'dospely-bezny', { fotky: [fotka], nahradit: true });
  const data = manifest.kabina(v => 'vrstva:' + v.typ, 50, { vykresleni: (soubor, klic) => 'vyk:' + klic });
  const p = data.produkty.find(one => one.kod === 'REV1');
  ok('kabina dostane vykreslení [adresa, x, y, š, v] pro postavu',
    !!p && !!p.vykresleni && Array.isArray(p.vykresleni['dospely-bezny']) && p.vykresleni['dospely-bezny'][0] === 'vyk:dospely-bezny/REV1',
    JSON.stringify(p && p.vykresleni));
  vyk.nastavStav('REV1', -1, 'dospely-bezny', 'zamitnuto');
  const bez = manifest.kabina(v => 'vrstva:' + v.typ, 50, { vykresleni: (soubor, klic) => 'vyk:' + klic }).produkty.find(one => one.kod === 'REV1');
  ok('  zamítnuté ne (kabina použije šablonu)', !bez.vykresleni);
  vyk.nastavStav('REV1', -1, 'dospely-bezny', 'hotovo');

  /*
   * Změna šablony bez nového kreslení (Patrik, 25. 11.): límec o 3 cm
   * níž a doprava → kresba se přetáhne na nový tvar, vzor zůstane.
   */
  {
    vyk.nastavKreslire(async (zadani, vstup, maska) => maluj(vstup, maska, vinovaSPruhy));
    await vyk.vykresliKus('REV1', -1, 'dospely-bezny', { fotky: [fotka], nahradit: true });
    const pred = store.vykresleni('REV1').find(one => one.postava === 'dospely-bezny' && one.cast === -1);
    const k0 = sablony.kotvyPostavy('dospely-bezny').kotvy;
    const p0 = store.postava('dospely-bezny');
    sablony.ulozRucneKotvy('dospely-bezny', { limec: [(k0.limec.x + 2 * k0.naCm) / p0.sirka, (k0.limec.y + 3 * k0.naCm) / p0.vyska] });
    sablony.vygenerujSablony('dospely-bezny', { typ: 'kravata', varianta: 'kravata' });
    const po = store.vykresleni('REV1').find(one => one.postava === 'dospely-bezny' && one.cast === -1);
    const kresba = png.nacti(fs.readFileSync(po.soubor));
    const sab = png.nacti(fs.readFileSync(store.vrstvy('dospely-bezny').find(one => one.typ === 'kravata' && one.varianta === 'kravata').soubor));
    let oba = 0; let jeden = 0; let vinove = 0; let bile = 0;
    for (let y = 0; y < kresba.vyska; y++) for (let x = 0; x < kresba.sirka; x++) {
      const i = (y * kresba.sirka + x) * 4;
      const a = kresba.body[i + 3] > 128;
      const gx = po.x + Math.floor(x / 2); const gy = po.y + Math.floor(y / 2);
      const b = sab.body[(gy * sab.sirka + gx) * 4 + 3] > 128;
      if (a && b) oba += 1; if (a || b) jeden += 1;
      if (a && kresba.body[i] > 200 && kresba.body[i + 1] > 200) bile += 1;
      if (a && kresba.body[i] > 90 && kresba.body[i + 1] < 60) vinove += 1;
    }
    ok('změna šablony: AI kresba se přetáhne na nový tvar bez nového kreslení (vzor zůstane)',
      po.y > pred.y && oba / jeden > 0.85 && vinove > bile * 2 && bile > 50,
      `y ${pred.y} → ${po.y}, shoda tvaru ${(oba / jeden).toFixed(2)}, vínová ${vinove}, bílá ${bile}`);
    sablony.ulozRucneKotvy('dospely-bezny', null);
    sablony.vygenerujSablony('dospely-bezny', { typ: 'kravata', varianta: 'kravata' });

    /*
     * Patrik (5. 12.): „když přegeneruju šablonu, rozhodí to některé
     * produkty — schválených se to nesmí dotknout". Schválená kresba
     * zůstane, výrobek se jen označí; přizpůsobit jde ručně.
     */
    vyk.nastavStavProduktu('REV1', 'schvaleno');
    const schvalena = store.vykresleni('REV1').find(one => one.postava === 'dospely-bezny' && one.cast === -1);
    const predData = fs.readFileSync(schvalena.soubor);
    sablony.ulozRucneKotvy('dospely-bezny', { limec: [(k0.limec.x + 2 * k0.naCm) / p0.sirka, (k0.limec.y + 3 * k0.naCm) / p0.vyska] });
    sablony.vygenerujSablony('dospely-bezny', { typ: 'kravata', varianta: 'kravata' });
    const poSchv = store.vykresleni('REV1').find(one => one.postava === 'dospely-bezny' && one.cast === -1);
    ok('změna šablony: schválená kresba zůstane beze změny a výrobek se označí',
      Buffer.compare(predData, fs.readFileSync(poSchv.soubor)) === 0 && poSchv.y === schvalena.y && vyk.poZmeneSablony().has('REV1'),
      `y ${schvalena.y} → ${poSchv.y}, označeno ${vyk.poZmeneSablony().has('REV1')}`);
    const n = vyk.prizpusobProdukt('REV1');
    const poRucne = store.vykresleni('REV1').find(one => one.postava === 'dospely-bezny' && one.cast === -1);
    ok('  „Přizpůsobit nové šabloně" ji ručně přetvaruje a značka zmizí', n === 1 && poRucne.y > schvalena.y && !vyk.poZmeneSablony().has('REV1'),
      `${n} · y ${schvalena.y} → ${poRucne.y}`);
    sablony.ulozRucneKotvy('dospely-bezny', null);
    sablony.vygenerujSablony('dospely-bezny', { typ: 'kravata', varianta: 'kravata' });
    vyk.prizpusobProdukt('REV1');
    vyk.nastavStavProduktu('REV1', 'hotovo');
  }

  /* Kostrbatý výřez (bílý motýlek na bílém pozadí) se pozná */
  {
    const elipsa = (zuby) => {
      const o = png.novyObraz(200, 100);
      for (let y = 0; y < 100; y++) for (let x = 0; x < 200; x++) {
        const d = ((x - 100) / 90) ** 2 + ((y - 50) / 40) ** 2;
        let uvnitr = d < 1;
        if (zuby && uvnitr && d > 0.6 && ((x * 7 + y * 13) % 11) < 4) uvnitr = false;
        if (zuby && !uvnitr && d < 1.25 && ((x * 5 + y * 3) % 9) < 2) uvnitr = true;
        if (uvnitr) { const i = (y * 200 + x) * 4; o.body[i] = 240; o.body[i + 1] = 240; o.body[i + 2] = 240; o.body[i + 3] = 255; }
      }
      return o;
    };
    const ciste = vyk.drsnostObrysu(elipsa(false)).drsnost; const zubate = vyk.drsnostObrysu(elipsa(true)).drsnost;
    ok('výřez motýlku: čistý obrys projde, zubatý se pozná', ciste < 0.008 && zubate > 0.02, `${ciste.toFixed(4)} / ${zubate.toFixed(4)}`);
  }

  /*
   * AI kreslí jen na hlavní postavu věku; další postavy (jiná postava
   * téhož věku) dostanou kresbu přenesenou bez AI (prenesNaDalsi).
   */
  {
    volani = 0;
    vyk.nastavKreslire(async (zadani, vstup, maska) => { volani += 1; return maluj(vstup, maska, vinovaSPruhy); });
    const plan = vyk.plan('vse', ['REV1']);
    ok('plán: AI kreslí jen na hlavní (běžnou) postavu', plan.length === 1 && plan[0].postava === 'dospely-bezny', JSON.stringify(plan));
    const kroky = [];
    vyk.nastavFotky(() => [fotka]);
    await vyk.vykresliVse('vse', k => kroky.push(k), ['REV1']);
    vyk.nastavFotky(null);
    ok('  okno dostane průběh po kusech: začíná se kreslit, hotovo (jeden obrázek)',
      volani === 1 && kroky.some(k => k.kod === 'REV1' && k.faze === 'kresli') && kroky.some(k => k.kod === 'REV1' && k.faze === 'hotovo'),
      `${volani}× · ${kroky.map(k => k.faze).join(',')}`);
    vyk.nastavStavProduktu('REV1', 'schvaleno');
    ok('  schválení produktu platí pro všechny jeho kresby',
      store.vykresleni('REV1').filter(one => one.cast === -1).every(one => one.stav === 'schvaleno'));

    /*
     * Kontrola AI (Patrik, 5. 12.: „stále to není vůbec spolehlivé…
     * jen rychle schvalování"): AI s viděním porovná výsledek s fotkami;
     * co nesedí, se jednou nakreslí znovu s její výtkou.
     */
    const kontrola = require(path.join(DIST, 'zkusebna/kontrola.js'));
    const odpovedi = [
      { sedi: false, skore: 4, problemy: [{ kus: 'kravata', co: 'proužky jsou dvakrát širší než na fotce' }], oprava: 'Draw the stripes half as wide.' },
      { sedi: true, skore: 8, problemy: [], oprava: '' }
    ];
    const dotazy = [];
    kontrola.nastavZeptani(async (obrazky, text) => { dotazy.push({ obrazky: obrazky.length, text }); return { text: JSON.stringify(odpovedi[Math.min(dotazy.length - 1, 1)]), model: 'test' }; });
    volani = 0; const zadani = [];
    vyk.nastavKreslire(async (z, vstup, maska) => { volani += 1; zadani.push(z); return maluj(vstup, maska, vinovaSPruhy); });
    vyk.nastavFotky(() => [fotka]);
    const rk = await vyk.vykresliVse('vse', () => {}, ['REV1']);
    const k1 = kontrola.platnaKontrola('REV1');
    ok('kontrola AI: nesedí → jednou znovu s výtkou v zadání, pak sedí a výrobek je „ověřený"',
      volani === 2 && dotazy.length === 2 && /REVIEW OF THE PREVIOUS ATTEMPT/.test(zadani[1] || '') && /stripes half as wide/.test(zadani[1] || '')
        && rk.overeno === 1 && !!k1 && k1.sedi && dotazy[0].obrazky === 3,
      `${volani} kresby, ${dotazy.length} kontroly, ověřeno ${rk.overeno} · ${k1 ? k1.skore : '-'}`);
    ok('  kontrola zná složení a název výrobku', /consists of: necktie/.test(dotazy[0].text), dotazy[0].text.slice(0, 120));
    /* Bez AI (zdarma): jen kontrola, nic se nepřekresluje */
    dotazy.length = 0; volani = 0;
    odpovedi[1] = odpovedi[0];
    await new Promise(res => setTimeout(res, 5));
    await vyk.vykresliKus('REV1', -1, 'dospely-bezny', { fotky: [fotka], nahradit: true });
    volani = 0;
    const kv = await vyk.zkontrolujVykreslene(['REV1']);
    ok('  „Zkontrolovat AI" u vykresleného: nesedící se jen označí, nic se nekreslí',
      dotazy.length === 1 && volani === 0 && kv.neoverena === 1 && !kontrola.platnaKontrola('REV1').sedi, `${dotazy.length} kontroly, ${volani} kreseb`);
    await new Promise(res => setTimeout(res, 5));
    /* Oprava dopadne hůř → zůstane původní kresba */
    const pred = fs.readFileSync(store.vykresleni('REV1').find(one => one.postava === 'dospely-bezny' && one.cast === -1).soubor);
    odpovedi[0] = { sedi: false, skore: 5, problemy: [{ kus: 'kravata', co: 'jiná barva' }], oprava: 'Use the burgundy colour.' };
    odpovedi[1] = { sedi: false, skore: 2, problemy: [{ kus: 'kravata', co: 'úplně jiný vzor' }], oprava: 'x' };
    dotazy.length = 0;
    await vyk.vykresliVse('vse', () => {}, ['REV1']);
    const po = fs.readFileSync(store.vykresleni('REV1').find(one => one.postava === 'dospely-bezny' && one.cast === -1).soubor);
    const kp = kontrola.platnaKontrola('REV1');
    ok('  oprava dopadla hůř → zůstává lepší původní kresba a její kontrola', !!kp && kp.skore === 5 && dotazy.length === 2,
      `${dotazy.length} kontroly · skóre ${kp ? kp.skore : '-'} · soubor ${pred.length === po.length ? 'stejně velký' : 'jiný'}`);
    /*
     * Patrik (5. 12. odpoledne): „nedodržuje jemnost vzoru… AI ví, jak je
     * široká kravata". Kontrola počítá motivy napříč na fotce a na modelu;
     * kravata kreslená vzorkem se při velkém vzoru sama zmenší — zdarma.
     */
    {
      const pruhy = png.novyObraz(40, 40);
      for (let y = 0; y < 40; y++) for (let x = 0; x < 40; x++) { const i = (y * 40 + x) * 4; const c = (x + y) % 10 < 5 ? 40 : 200; pruhy.body[i] = c; pruhy.body[i + 1] = 30; pruhy.body[i + 2] = 50; pruhy.body[i + 3] = 255; }
      const radek = store.produktyRows().find(one => one.kod === 'REV1');
      store.zapisProdukt({ ...radek, vzorek: 'data:image/png;base64,' + png.uloz(pruhy).toString('base64'), vzorekCm: 2, meritko: 1 });
      store.ulozZpusob('REV1', -1, 'vzorek');
      await vyk.vykresliKus('REV1', -1, 'dospely-bezny', { fotky: [fotka], nahradit: true });
      const pocty = [{ foto: 9, model: 3 }, { foto: 9, model: 9 }];
      const dotazyM = [];
      kontrola.nastavZeptani(async (obrazky, text) => {
        const p = pocty[Math.min(dotazyM.length, 1)]; dotazyM.push(text);
        return { text: JSON.stringify({ kusy: [{ kus: 'kravata', obrazek: 2, druh_sedi: true, barvy_sedi: true, vzor_fotka: 'drobné šikmé proužky', vzor_model: 'šikmé proužky', vzor_sedi: true, motivu_fotka: p.foto, motivu_model: p.model, vady: [] }], navic: [], chybi: [] }), model: 'test' };
      });
      volani = 0;
      const km = await vyk.zkontrolujVykreslene(['REV1']);
      const po = store.produktyRows().find(one => one.kod === 'REV1');
      const kk = kontrola.platnaKontrola('REV1');
      ok('kontrola AI: vzor 3× větší než na fotce → měřítko se samo zmenší a nakreslí znovu (bez AI kresby)',
        Math.abs(po.meritko - 1 / 3) < 0.02 && volani === 0 && dotazyM.length === 2 && km.overeno === 1 && !!kk && kk.sedi,
        `měřítko ${po.meritko.toFixed(2)}, kreseb AI ${volani}, kontrol ${dotazyM.length}`);
      const r1 = kontrola.rozeberKontrolu(JSON.stringify({ kusy: [{ kus: 'motylek', obrazek: 2, druh_sedi: true, barvy_sedi: true, vzor_fotka: 'drobné kytičky', vzor_model: 'jednobarevný', vzor_sedi: false, motivu_fotka: 6, motivu_model: null, vady: [] }], navic: [], chybi: [] }), 'm', [{ cast: 0, kus: 'motylek' }]);
      ok('  motýlek bez kytiček neprojde, i když AI vzor „skoro" uznala', !r1.sedi && /kytičky/.test(r1.problemy[0].co), r1.problemy.map(one => one.co).join(' · '));
      store.ulozZpusob('REV1', -1, '');
      store.zapisProdukt({ ...store.produktyRows().find(one => one.kod === 'REV1'), meritko: 1 });
    }
    ok('kontrola AI: JSON se najde i za větou se závorkou, s čárkou navíc a v uříznuté odpovědi',
      kontrola.najdiJson('Here {is} it: {"kusy":[{"kus":"motylek"},],"navic":[]}').kusy.length === 1
        && kontrola.najdiJson('{"kusy":[{"kus":"ksandy","druh_sedi":true},{"kus":"motylek","vzor_fotka":"drob').kusy.length === 2);
    const neuplna = kontrola.rozeberKontrolu('{"kusy":[{"kus":"ksandy","druh_sedi":true,"barvy_sedi":true,"vzor_sedi":true,"vady":[]}],"navic":[],"chybi":[]}', 'm', [{ cast: -1, kus: 'ksandy' }, { cast: 0, kus: 'motylek' }]);
    ok('  neúplná odpověď (posoudila jen jeden ze dvou kusů) nesedí', !neuplna.sedi, neuplna.problemy.map(one => one.co).join(' · '));
    vyk.nastavFotky(null);
    kontrola.nastavZeptani(async () => { throw new Error('bez AI'); });
    ok('kontrola AI: „sedí" jen s rozumným skóre (starší tvar odpovědi)', !kontrola.rozeberKontrolu('{"sedi":true,"skore":5,"problemy":[]}', 'm').sedi
      && kontrola.rozeberKontrolu('{"sedi":true,"skore":8}', 'm').sedi && !kontrola.rozeberKontrolu('nesmysl', 'm').sedi);
    vyk.nastavStavProduktu('REV1', 'schvaleno');
    ok('  stav pro mřížku podle hlavní postavy', vyk.stavKresby('REV1').stav === 'schvaleno');
    /* Přenos na jinou postavu = přetvarování podle šablon (tady na posunutou šablonu té samé) */
    const v = store.vykresleni('REV1').find(one => one.postava === 'dospely-bezny' && one.cast === -1);
    const kresba = png.nacti(fs.readFileSync(v.soubor));
    const tvar = png.nacti(fs.readFileSync(v.soubor.replace(/\.png$/, '-tvar.png')));
    const sab = png.nacti(fs.readFileSync(store.vrstvy('dospely-bezny').find(one => one.typ === 'kravata' && one.varianta === 'kravata').soubor));
    const posunuta = png.novyObraz(sab.sirka, sab.vyska);
    for (let y = 0; y < sab.vyska; y++) for (let x = 0; x < sab.sirka; x++) {
      const sx = Math.round(x / 1.15 - 20), sy = y - 30;
      if (sx < 0 || sy < 0 || sx >= sab.sirka || sy >= sab.vyska) continue;
      for (let c = 0; c < 4; c++) posunuta.body[(y * sab.sirka + x) * 4 + c] = sab.body[(sy * sab.sirka + sx) * 4 + c];
    }
    const pr = vyk.__test.prizpusobKresbu(kresba, { x: v.x, y: v.y, w: v.w, h: v.h }, tvar, posunuta, 2);
    ok('  přenos na jinou šablonu (širší, níž): kresba se posune a roztáhne', !!pr && pr.y > v.y + 20 && pr.w > v.w,
      pr ? `${v.x},${v.y} ${v.w}×${v.h} → ${pr.x},${pr.y} ${pr.w}×${pr.h}` : 'nic');
    /*
     * Patrik (7. 12.): pod špičkou kravaty (PKHVB22) a přes ramena kojence
     * (kšandy) vodorovná šmouha přes celý výřez. Mimo tvar se nesmí nic
     * natáhnout: ani u špičky delší než stará, ani u pásků, které začínají
     * v jiné výšce.
     */
    {
      const W = 120; const H = 200;
      const tvar = (fn) => { const o = png.novyObraz(W, H); for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) if (fn(x, y)) o.body[(y * W + x) * 4 + 3] = 255; return o; };
      const kravata = (delka) => (x, y) => y >= 10 && y < delka && Math.abs(x - 60) <= (y < delka - 20 ? 15 : Math.max(0, (delka - y) * 0.75));
      const stary = tvar(kravata(150)); const novy = tvar(kravata(185));
      const kresba = png.novyObraz(W * 2, H * 2);
      for (let y = 0; y < H * 2; y++) for (let x = 0; x < W * 2; x++) if (stary.body[(Math.floor(y / 2) * W + Math.floor(x / 2)) * 4 + 3]) { const i = (y * W * 2 + x) * 4; kresba.body[i] = 120; kresba.body[i + 1] = 20; kresba.body[i + 2] = 40; kresba.body[i + 3] = 255; }
      const venku = (pr, sab) => {
        let n = 0;
        for (let Y = 0; Y < pr.obraz.vyska; Y++) for (let X = 0; X < pr.obraz.sirka; X++) {
          if (pr.obraz.body[(Y * pr.obraz.sirka + X) * 4 + 3] < 60) continue;
          const gx = Math.floor(pr.x + X / 2); const gy = Math.floor(pr.y + Y / 2);
          let blizko = false;
          for (let dy = -5; dy <= 5 && !blizko; dy++) for (let dx = -5; dx <= 5; dx++) { const xx = gx + dx; const yy = gy + dy; if (xx >= 0 && yy >= 0 && xx < W && yy < H && sab.body[(yy * W + xx) * 4 + 3]) { blizko = true; break; } }
          if (!blizko) n += 1;
        }
        return n;
      };
      const pk = vyk.__test.prizpusobKresbu(kresba, { x: 0, y: 0, w: W, h: H }, stary, novy, 2);
      ok('  delší špička: pod kravatou žádná čára přes výřez', !!pk && venku(pk, novy) < 20, pk ? `mimo tvar ${venku(pk, novy)} bodů` : 'nic');
      /* Kšandy: levý pásek začíná výš než pravý */
      const ksStary = tvar((x, y) => ((x >= 30 && x < 42) || (x >= 78 && x < 90)) && y >= 20 && y < 190);
      const ksNovy = tvar((x, y) => ((x >= 25 && x < 38 && y >= 30) || (x >= 82 && x < 95 && y >= 45)) && y < 190);
      const ksKresba = png.novyObraz(W * 2, H * 2);
      for (let y = 0; y < H * 2; y++) for (let x = 0; x < W * 2; x++) if (ksStary.body[(Math.floor(y / 2) * W + Math.floor(x / 2)) * 4 + 3]) { const i = (y * W * 2 + x) * 4; ksKresba.body[i] = 70; ksKresba.body[i + 1] = 25; ksKresba.body[i + 2] = 40; ksKresba.body[i + 3] = 255; }
      const pks = vyk.__test.prizpusobKresbu(ksKresba, { x: 0, y: 0, w: W, h: H }, ksStary, ksNovy, 2);
      ok('  pásky kšand v jiné výšce: mezi pásky žádná šmouha', !!pks && venku(pks, ksNovy) < 20, pks ? `mimo tvar ${venku(pks, ksNovy)} bodů` : 'nic');
    }
    /* Uložené kresby se šmouhou se jednou očistí: čára přes výřez pryč, kravata zůstane */
    {
      const { setSetting } = require(path.join(DIST, 'db.js'));
      const puvodni = fs.readFileSync(v.soubor);
      const sm = png.nacti(puvodni);
      const y = sm.vyska - 4;
      for (let x = 0; x < sm.sirka; x++) { const i = (y * sm.sirka + x) * 4; sm.body[i] = 90; sm.body[i + 3] = 255; }
      let predTim = 0; for (let i = 3; i < sm.body.length; i += 4) if (sm.body[i] > 128) predTim += 1;
      fs.writeFileSync(v.soubor, png.uloz(sm));
      setSetting('zkOcistaKreseb', '');
      vyk.ocistiKresby();
      const po = png.nacti(fs.readFileSync(v.soubor));
      let radek = 0; for (let x = 0; x < po.sirka; x++) if (po.body[(y * po.sirka + x) * 4 + 3] > 0) radek += 1;
      let zbylo = 0; for (let i = 3; i < po.body.length; i += 4) if (po.body[i] > 128) zbylo += 1;
      ok('  očista uložených kreseb: čára přes celý výřez zmizí, kravata zůstane', radek < po.sirka * 0.2 && zbylo > (predTim - sm.sirka) * 0.97,
        `na řádku ${radek} z ${po.sirka} · kresby ${zbylo} z ${predTim - sm.sirka}`);
      fs.writeFileSync(v.soubor, puvodni);
    }
  }
  vyk.nastavKreslire(null);
};

/* ---------- 7h. realistické šablony (AI tvar a světlo, látka z fotky) ---------- */

const realistickeZkouska = async () => {
  console.log('\nrealistické šablony');
  const store = require(path.join(DIST, 'zkusebna/store.js'));
  const real = require(path.join(DIST, 'zkusebna/realisticke.js'));
  const sablony = require(path.join(DIST, 'zkusebna/sablony.js'));
  const P = 'dospely-bezny';
  const vrstva = () => store.vrstvy(P).find(one => one.typ === 'kravata' && one.varianta === 'kravata');
  const alfa = o => { let n = 0; for (let i = 3; i < o.body.length; i += 4) if (o.body[i] > 128) n += 1; return n; };
  const pred = png.nacti(fs.readFileSync(vrstva().soubor));
  /* „AI": kde je purpurová šablona, nakreslí purpurovou látku se záhyby (mění se jas, ne odstín) */
  let posledni = null;
  const purpurova = (jen) => async (zadani, vstup, maska) => {
    posledni = { zadani, vstup, maska };
    const out = { sirka: vstup.sirka, vyska: vstup.vyska, body: Uint8Array.from(vstup.body) };
    let horni = Infinity;
    for (let i = 0; i < out.body.length; i += 4) {
      const r = vstup.body[i], g = vstup.body[i + 1], b = vstup.body[i + 2];
      if (r > g + 40 && b > g + 40) horni = Math.min(horni, Math.floor(i / 4 / vstup.sirka));
    }
    for (let i = 0; i < out.body.length; i += 4) {
      if (maska.body[i + 3] !== 0) continue;
      const r = vstup.body[i], g = vstup.body[i + 1], b = vstup.body[i + 2];
      const y = Math.floor(i / 4 / vstup.sirka); const x = (i / 4) % vstup.sirka;
      if (!(r > g + 40 && b > g + 40)) continue;
      if (jen && y > horni + jen) { out.body[i] = 240; out.body[i + 1] = 240; out.body[i + 2] = 236; continue; }
      const k = 0.7 + 0.3 * Math.sin(x / 7 + y / 23);
      out.body[i] = Math.round(200 * k); out.body[i + 1] = Math.round(31 * k); out.body[i + 2] = Math.round(200 * k);
    }
    return out;
  };
  real.nastavKreslire(purpurova(0));
  const r1 = await real.zrealistuj(P, 'kravata', 'kravata');
  const po = png.nacti(fs.readFileSync(vrstva().soubor));
  let sedych = 0; let rozdil = 0;
  for (let i = 0; i < po.body.length; i += 4) {
    if (po.body[i + 3] < 200) continue;
    if (po.body[i] === po.body[i + 1] && po.body[i + 1] === po.body[i + 2]) sedych += 1;
    rozdil += Math.abs(po.body[i] - pred.body[i]);
  }
  ok('AI šablona: tvar z kreslicí barvy, uložená jako šedá mapa světla se záhyby',
    r1.ok && vrstva().zadani.startsWith(sablony.AI_SABLONA) && sedych > alfa(po) * 0.95 && rozdil > 0
      && Math.abs(alfa(po) - alfa(pred)) < alfa(pred) * 0.25,
    `${r1.potiz} · ${alfa(pred)} → ${alfa(po)} bodů`);
  ok('  zadání: hladká látka v kreslicí barvě, bez vzoru, smí doladit obrys',
    !!posledni && /plain, solid, matte fabric/.test(posledni.zadani) && /no pattern/.test(posledni.zadani)
      && /refine the outline/.test(posledni.zadani) && !!r1.nahled);
  ok('  v odhadu už není (platí se jednou za postavu a šablonu)',
    !real.plan(P).some(one => one.typ === 'kravata' && one.varianta === 'kravata'));
  sablony.vygenerujSablony(P, undefined, false);
  ok('  hromadné překreslení ji nechá být', vrstva().zadani.startsWith(sablony.AI_SABLONA));
  /* AI nakreslí jen kousek u uzlu → neprojde, uloží se jako návrh; kreslená zůstává */
  sablony.vygenerujSablony(P, { typ: 'kravata', varianta: 'kravata' });
  ok('  „Vrátit kreslenou" ji vrátí', !vrstva().zadani.startsWith(sablony.AI_SABLONA));
  real.nastavKreslire(purpurova(40));
  const r2 = await real.zrealistuj(P, 'kravata', 'kravata');
  const navrh = real.navrh(P, 'kravata', 'kravata');
  ok('neúplný tvar od AI neprojde: návrh s náhledem, kreslená šablona zůstává',
    !r2.ok && /pokrývá jen/.test(r2.potiz) && !!navrh && !!navrh.nahled && !vrstva().zadani.startsWith(sablony.AI_SABLONA),
    r2.potiz);
  real.pouzijNavrh(P, 'kravata', 'kravata');
  ok('  „Přesto použít" ho nasadí a návrh zmizí',
    vrstva().zadani.startsWith(sablony.AI_SABLONA) && !real.navrh(P, 'kravata', 'kravata'));
  /* AI vrátí, co dostala → nic se nezaplatí podruhé a nic se nenasadí */
  sablony.vygenerujSablony(P, { typ: 'kravata', varianta: 'kravata' });
  real.nastavKreslire(async (zadani, vstup) => vstup);
  const r3 = await real.zrealistuj(P, 'kravata', 'kravata');
  ok('AI, která obrázek nezměnila, neprojde', !r3.ok && /nezměnila/.test(r3.potiz), r3.ok + ' ' + r3.potiz);
  real.zahodNavrh(P, 'kravata', 'kravata');
  /* Kšandy: spony zůstanou kovem ve skutečné barvě */
  real.nastavKreslire(async (zadani, vstup, maska) => {
    const out = { sirka: vstup.sirka, vyska: vstup.vyska, body: Uint8Array.from(vstup.body) };
    for (let i = 0; i < out.body.length; i += 4) {
      if (maska.body[i + 3] !== 0) continue;
      const r = vstup.body[i], g = vstup.body[i + 1], b = vstup.body[i + 2];
      if (b > r + 40) { const k = 0.75 + 0.25 * Math.sin(i / 4 / 31); out.body[i] = Math.round(47 * k); out.body[i + 1] = Math.round(111 * k); out.body[i + 2] = Math.round(200 * k); }
    }
    return out;
  });
  const r4 = await real.zrealistuj(P, 'ksandy', 'siroke');
  const ks = store.vrstvy(P).find(one => one.typ === 'ksandy' && one.varianta === 'siroke');
  ok('kšandy: realistické popruhy a kov ve vlastní vrstvě', r4.ok && ks.zadani.startsWith(sablony.AI_SABLONA) && !!ks.kov && fs.existsSync(ks.kov),
    r4.potiz);
  const odhad = real.odhad(P);
  ok('odhad realistických šablon: jen ty, které ještě nejsou', odhad.kusu === real.plan(P).length && odhad.kusu > 0, JSON.stringify(odhad));
  real.nastavKreslire(null);
  sablony.vygenerujSablony(P);
};

/* ---------- 7i. měřítko vzoru změřené z fotky (AI ukáže, pixely změří) ---------- */

const meritkoZkouska = async () => {
  console.log('\nměřítko vzoru z fotky');
  const store = require(path.join(DIST, 'zkusebna/store.js'));
  const rozpoznani = require(path.join(DIST, 'zkusebna/rozpoznani.js'));
  const mer = require(path.join(DIST, 'zkusebna/meritko.js'));
  /*
   * Patrik (25. 11.): „AI by měla dávat větší pozor i na velikost vzoru,
   * jak se opakuje v reálu". Fotka: list kravaty šikmo (30°), široký
   * 140 bodů u špičky a zužující se ke krku, s proužky napříč listem
   * po 20 bodech. Kravata je 7 cm → proužek má mít 1 cm.
   */
  const W = 900; const H = 700; const uhel = Math.PI / 6;
  const d = [Math.sin(uhel), Math.cos(uhel)]; const n = [Math.cos(uhel), -Math.sin(uhel)];
  const foto = png.novyObraz(W, H);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const px0 = x - 420; const py0 = y - 300;
    const u = px0 * n[0] + py0 * n[1]; const v = px0 * d[0] + py0 * d[1];
    const pul = 50 + 20 * (v + 250) / 500;
    const i = (y * W + x) * 4;
    let c = [255, 255, 255];
    if (Math.abs(v) < 250 && Math.abs(u) < pul) c = Math.floor((v + 1000) / 10) % 2 ? [190, 30, 40] : [20, 30, 80];
    foto.body[i] = c[0]; foto.body[i + 1] = c[1]; foto.body[i + 2] = c[2]; foto.body[i + 3] = 255;
  }
  /* Čára od AI: přes list u špičky, o 10° nakřivo a přes okraje */
  const bod = (v, u) => [(420 + d[0] * v + n[0] * u) / W, (300 + d[1] * v + n[1] * u) / H];
  const [a1, a2] = bod(200 - 12, -78); const [b1, b2] = bod(200 + 12, 78);
  let dotazMer = '';
  rozpoznani.nastavZeptani(async (f, text) => ({
    model: (dotazMer = text, 'podvrh'),
    text: JSON.stringify({
      fotky: [{ druh: 'cely' }, { druh: 'na_modelu' }],
      kusy: [{ druh: 'kravata', popis: 'pruhovaná kravata', foto: 0, ram: [0.2, 0.05, 0.6, 0.9], latka: [0.45, 0.4, 0.05, 0.05],
        mira: [a1, a2, b1, b2], motivu: 7, latkaCm: 2, barva: '#5a2030', lem: null, vzor: 'drobny', jistota: 0.9 }]
    })
  }));
  store.zapisProdukt({ kod: 'MER1', typ: 'kravata', varianta: 'kravata', hex: '#808080', vzorek: '', rucne: false, velikosti: false, schvaleno: false, meritko: 1.6 });
  const model = png.novyObraz(200, 300); for (let i = 3; i < model.body.length; i += 4) model.body[i] = 255;
  await rozpoznani.rozpoznej('MER1', { fotky: [foto, model], nazev: 'Pruhovaná kravata', dokreslit: false });
  const row = store.produktyRows().find(one => one.kod === 'MER1');
  const kus = row.ai && row.ai.kusy[0];
  ok('šířka kravaty se změří z pixelů (7 cm = 140 bodů), ne z odhadu AI',
    !!kus && !!kus.mira && kus.mira.zMereni && Math.abs(kus.mira.bodu - 140) <= 8 && kus.mira.motivu === 7,
    kus ? JSON.stringify(kus.mira) : 'nic');
  ok('  vzorek má velikost podle měření (3/4 šířky = 5 cm), ruční doladění se vrátí na 100 %',
    Math.abs(row.vzorekCm - 5.04) < 0.4 && row.meritko === 1, `${row.vzorekCm} cm, ${row.meritko}×`);
  const t = png.nacti(Buffer.from(row.vzorek.split(',')[1], 'base64'));
  let vodorovne = 0; let svisle = 0; let prechodu = 0;
  const sloupec = Math.floor(t.sirka / 2);
  for (let y = 1; y < t.vyska; y++) for (let x = 1; x < t.sirka; x++) {
    const i = (y * t.sirka + x) * 4;
    vodorovne += Math.abs(t.body[i] - t.body[i - 4]);
    svisle += Math.abs(t.body[i] - t.body[i - t.sirka * 4]);
  }
  for (let y = 1; y < t.vyska; y++) {
    const i = (y * t.sirka + sloupec) * 4; const j = ((y - 1) * t.sirka + sloupec) * 4;
    if ((t.body[i] > 105) !== (t.body[j] > 105)) prechodu += 1;
  }
  const cmNaBod = row.vzorekCm / t.sirka;
  /* Dva přechody na jedno opakování (tmavý + světlý proužek po 10 bodech = 20 bodů = 1 cm) */
  const proužekCm = (2 * t.vyska / Math.max(1, prechodu)) * cmNaBod;
  ok('  látka se vyřízne podél listu: proužky napříč kravatou jsou ve vzorku vodorovně',
    svisle > vodorovne * 3, `svisle ${svisle}, vodorovně ${vodorovne}`);
  ok('  a opakování vzoru má na modelu 1 cm jako ve skutečnosti', Math.abs(proužekCm - 1) < 0.15, `${proužekCm.toFixed(2)} cm`);
  ok('  kontrola měřítka (fotka vedle vzorku) a role fotek jsou uložené',
    !!kus.kontrolaMeritka && row.ai.verze === rozpoznani.VERZE && row.ai.fotky.length === 2 && row.ai.fotky[1].druh === 'na_modelu');
  ok('  AI dostala skutečný rozměr kusu', /Real size of the main item: 7 cm/.test(dotazMer), dotazMer.slice(0, 160));

  /* Čára mimo výrobek → zůstane délka čáry od AI, a ví se to */
  const mimo = mer.zmerMeritko(foto, mer.maskaVyrobku(foto, require(path.join(DIST, 'zkusebna/pixely.js')).pozadiOdKraje(foto)),
    [0.02, 0.9, 0.12, 0.9], 7, 'list');
  ok('čára mimo výrobek: měřítko z délky čáry, označené jako odhad', !!mimo && !mimo.zMereni && Math.abs(mimo.bodu - 90) < 2,
    mimo ? `${Math.round(mimo.bodu)} bodů` : 'nic');
  const zad = require(path.join(DIST, 'zkusebna/vykresleni.js')).zadaniVykresleni('kravata', 'kravata', false, '', ['cely', 'na_modelu'],
    { cm: 7, motivu: 3.5, co: 'šířka kravaty' });
  ok('vykreslení: model ví, co je na které fotce, a jak velký vzor je (7 cm, 3,5 opakování)',
    /Image 3 shows the product worn by a person/.test(zad) && /blade is \(at its widest point\) 7 cm/.test(zad) && /about 3.5 times/.test(zad), zad.slice(0, 120));
  const zr = rozpoznani.__test.znamyRozmer;
  ok('skutečný rozměr: z katalogu, jinak ze šablony',
    zr('kravata', 'kravata', { sirkaCm: 7.5 }).cm === 7.5 && zr('ksandy', 'siroke').cm === 3.5
      && zr('kapesnicek', 'spicka', { sirkaCm: 33 }).cm === 33 && zr('kravata', 'motylek').druh === 'rozpeti');
  ok('rozsah „nové": kdo nemá přípravu s měřením', rozpoznani.kRozpoznani('nove').includes('REV1')
    && !rozpoznani.kRozpoznani('nove').includes('MER1'));
};

/* ---------- 8. košík, velikosti, body na modelu ---------- */

console.log('\nvzhled k nákupu');

{
  const KRAVATA = {
    kod: 'KRA1', nazev: 'Námořnická kravata', url: 'https://www.quentino.cz/p/namornicka-kravata',
    cena: '590 Kč', cenaCislo: 590, obrazek: '', vzorek: '', typ: 'kravata', varianta: 'kravata',
    hex: '#2b3a5c', velikosti: false, skladem: true,
    trhy: {
      sk: { nazev: 'Námornícka kravata', url: 'https://www.quentino.sk/p/namornicka-kravata', cena: '23 €', cenaCislo: 23 }
    }
  };
  const KSANDY = {
    kod: 'KSA9', nazev: 'Dětské kšandy', url: 'https://www.quentino.cz/p/detske-ksandy',
    cena: '389 Kč', cenaCislo: 389, obrazek: '', vzorek: '', typ: 'ksandy', varianta: 'uzke',
    hex: '#8d2b2b', velikosti: true, skladem: true, proVek: ['dite'],
    velikostiSeznam: [
      { kod: 'KSA9-65', popis: 'Délka: 65 cm', skladem: true },
      { kod: 'KSA9-75', popis: 'Délka: 75 cm', skladem: true },
      { kod: 'KSA9-90', popis: 'Délka: 90 cm', skladem: false }
    ]
  };

  /* --- sako se s kšandami schová, ale dá se přebít --- */
  const zaklad = zk.vychoziVzhled('dospely');
  ok('bez kšand je sako vidět', zk.sakoVidi(zaklad));
  const sKsandami = { ...zaklad, kusy: { ...zaklad.kusy, ksandy: { varianta: 'uzke', hex: '#1b1b1d' } } };
  ok('kšandy sako samy schovají — jinak by po nich nebylo ani vidu',
    !zk.sakoVidi(sKsandami));
  ok('  a vrstvy to respektují',
    !zk.vrstvyVzhledu(sKsandami).some(one => one.typ === 'sako'),
    zk.vrstvyVzhledu(sKsandami).map(one => one.typ).join(' · '));
  ok('zákazník si sako vynutí zpátky (kvůli kapesníčku)',
    zk.sakoVidi({ ...sKsandami, sako: 'vidi' }));
  ok('a schová ho i bez kšand', !zk.sakoVidi({ ...zaklad, sako: 'skryto' }));
  const kapesnicekBezSaka = zk.vrstvyVzhledu({
    ...zaklad, sako: 'skryto',
    kusy: { ...zaklad.kusy, kapesnicek: { varianta: 'spicka', hex: '#fff', produkt: 'KAP1' } }
  });
  ok('kapesníček se bez saka nekreslí — neměl by kde být',
    !kapesnicekBezSaka.some(one => one.typ === 'kapesnicek'));

  /* --- body na modelu --- */
  const KATALOG = [KRAVATA, KSANDY, { ...KRAVATA, kod: 'KAP1', typ: 'kapesnicek', varianta: 'spicka' }];
  const body = zk.bodyNaModelu(zaklad, KATALOG);
  ok('body jsou jen na zboží, ne na kulise',
    body.length > 0 && body.every(one => zk.vrstvaDef(one.typ).zbozi),
    body.map(one => one.typ).join(' · '));
  ok('prázdná místa jdou první — ta zvou k nákupu',
    body.length > 0 && !body[0].obsazeno);
  ok('každý bod má pobídku', body.every(one => one.pobidka.length > 2));
  ok('na pásek bod nevznikne, když ho katalog nemá',
    !zk.bodyNaModelu(zaklad, [KRAVATA]).some(one => one.typ === 'pasek'));
  ok('bez saka zmizí i bod na kapesníček',
    !zk.bodyNaModelu({ ...zaklad, sako: 'skryto' }, KATALOG).some(one => one.typ === 'kapesnicek'));
  const sKravatou = { ...zaklad, kusy: { ...zaklad.kusy, kravata: { varianta: 'kravata', hex: '#2b3a5c', produkt: 'KRA1' } } };
  ok('obsazený bod se pozná',
    zk.bodyNaModelu(sKravatou, KATALOG).find(one => one.typ === 'kravata')?.obsazeno === true);

  /* --- počty: nula je odpověď, ne chybějící hodnota --- */
  const kNakupu = {
    ...zaklad,
    kusy: {
      kravata: { varianta: 'kravata', hex: '#2b3a5c', produkt: 'KRA1', pocet: 2 },
      ksandy: { varianta: 'uzke', hex: '#8d2b2b', produkt: 'KSA9', pocet: 0 }
    }
  };
  check('dva kusy jedné kravaty se sečtou, kus s nulou se vynechá',
    zk.cenaVzhledu(kNakupu, KATALOG), { suma: 1180, kusu: 1, chybi: 0, celkem: 2 });
  /* `chybi` jsou čtyři kusy kulisy (kalhoty, košile, sako, boty): mají
     barvu, ale žádný produkt — a to je v pořádku, neprodávají se */
  check('bez počtu se bere jeden kus — starší uložené vzhledy',
    zk.cenaVzhledu(sKravatou, KATALOG), { suma: 590, kusu: 1, chybi: 4, celkem: 1 });

  /* --- zápis vzhledu do textu: počty, velikosti, sako, starší odkazy --- */
  const sVelikosti = {
    ...zaklad, sako: 'vidi',
    kusy: { ksandy: { varianta: 'uzke', hex: '#8d2b2b', produkt: 'KSA9', pocet: 3, velikost: 'KSA9-75' } }
  };
  const tam = zk.vzhledDoTextu(sVelikosti);
  const zpet = zk.vzhledZTextu(tam);
  check('počet, velikost i sako přežijí cestu do odkazu a zpět',
    [zpet.sako, zpet.kusy.ksandy.pocet, zpet.kusy.ksandy.velikost, zpet.kusy.ksandy.produkt],
    ['vidi', 3, 'KSA9-75', 'KSA9']);
  const stary = 'dospely:bezny:180:kratke:3b2a20:-|kravata:kravata:2b3a5c:KRA1';
  const zStareho = zk.vzhledZTextu(stary);
  ok('odkaz rozeslaný před touhle změnou se pořád otevře',
    !!zStareho && zStareho.kusy.kravata.produkt === 'KRA1'
    && zStareho.sako === 'auto' && zStareho.kusy.kravata.pocet === undefined,
    zStareho ? JSON.stringify(zStareho.kusy.kravata) : 'nic');

  /* --- jazykové verze --- */
  check('na slovenském e-shopu se vkládá slovenská adresa',
    zk.proTrh(KRAVATA, 'sk').url, 'https://www.quentino.sk/p/namornicka-kravata');
  check('česká verze zůstane, i když ji feed zvlášť neposílá',
    zk.proTrh(KRAVATA, 'cz').url, 'https://www.quentino.cz/p/namornicka-kravata');
  check('bez dat pro trh se nespadne na prázdný odkaz',
    zk.proTrh({ ...KRAVATA, trhy: undefined }, 'en').url, KRAVATA.url);
  check('jazyk se pozná ze stránky', [
    zk.trhZJazyka('cs'), zk.trhZJazyka('sk-SK'), zk.trhZJazyka('en-GB'), zk.trhZJazyka('www.quentino.sk')
  ], ['cz', 'sk', 'en', 'sk']);

  /* --- do košíku formulářem, i s velikostí --- */
  const post = zk.doKosikuPost(KSANDY, 2, '1428', '5571');
  check('formulář míří na detail produktu a nese velikost',
    post, {
      akce: 'https://www.quentino.cz/p/detske-ksandy?do=productForm-submit',
      pole: { product_id: '1428', option_set_id: '5571', quantity: '2' }
    });
  ok('bez id produktu se formulář neodešle — radši otevřít detail',
    zk.doKosikuPost(KSANDY, 1, '') === null);

  /* --- rada s velikostí u dětských kšand --- */
  check('„2–4 roky" se přečte jako roky',
    zk.rozsahVelikosti('2-4 roky'), { od: 2, do: 4, druh: 'roky' });
  check('„6-12 měsíců" taky, jen v letech',
    zk.rozsahVelikosti('6-12 měsíců'), { od: 0.5, do: 1, druh: 'roky' });
  check('„98/104" je výška v centimetrech',
    zk.rozsahVelikosti('98/104'), { od: 98, do: 104, druh: 'cm' });
  check('„Délka: 120 cm" je jedno číslo',
    zk.rozsahVelikosti('Délka: 120 cm'), { od: 120, do: 120, druh: 'cm' });
  check('velikost „M" se přečíst nedá a kabina to přizná',
    zk.rozsahVelikosti('M'), null);

  const dite = { ...zk.vychoziVzhled('dite'), vyskaCm: 120 };
  const rada = zk.radaVelikosti(KSANDY, dite);
  ok('dětským kšandám se poradí délka podle výšky',
    rada.kod === 'KSA9-75' && rada.podle === 'delka' && !rada.jiste,
    `${rada.kod} · ${rada.text}`);
  ok('  a je v tom vidět, že je to odhad, i nabídka doptat se',
    /odhad|nejist/i.test(rada.text) && /napište/i.test(rada.text), rada.text);

  const PODLE_VYSKY = {
    ...KSANDY,
    velikostiSeznam: [
      { kod: 'A', popis: '98/104', skladem: true },
      { kod: 'B', popis: '110/116', skladem: true },
      { kod: 'C', popis: '122/128', skladem: true }
    ]
  };
  const poVysce = zk.radaVelikosti(PODLE_VYSKY, { ...dite, vyskaCm: 114 });
  ok('velikost podle výšky dítěte je odpověď, ne odhad',
    poVysce.kod === 'B' && poVysce.podle === 'vyska' && poVysce.jiste,
    `${poVysce.kod} · ${poVysce.text}`);
  /*
   * 120 cm nepadne do žádné velikosti — mezi 110/116 a 122/128 je mezera.
   * Vybere se větší (menší by byla krátká) a **neslíbí se, že sedne**:
   * rodič, kterému se tvrdilo „tahle vám bude", zásilku vrátí.
   */
  const mezi = zk.radaVelikosti(PODLE_VYSKY, dite);
  ok('výška mezi dvěma velikostmi se přizná jako odhad',
    mezi.kod === 'C' && !mezi.jiste, `${mezi.kod} · ${mezi.text}`);

  const poLetech = zk.radaVelikosti({
    ...KSANDY,
    velikostiSeznam: [
      { kod: 'A', popis: '1-2 roky', skladem: true },
      { kod: 'B', popis: '3-5 let', skladem: true },
      { kod: 'C', popis: '6-8 let', skladem: true }
    ]
  }, { ...zk.vychoziVzhled('dite'), vyskaCm: 100 });
  ok('a podle věku se trefí taky',
    poLetech.podle === 'roky' && poLetech.jiste,
    `${poLetech.kod} (${poLetech.popis}) · ${zk.rokyPostavy({ vek: 'dite', vyskaCm: 100 })} roky`);

  const nevim = zk.radaVelikosti({
    ...KSANDY, velikostiSeznam: [{ kod: 'A', popis: 'univerzální', skladem: true }, { kod: 'B', popis: 'M', skladem: true }]
  }, dite);
  ok('u nečitelných velikostí kabina netvrdí nic a nabídne pomoc',
    nevim.kod === '' && /napište/i.test(nevim.text), nevim.text);
  ok('produkt bez velikostí žádnou radu nepotřebuje',
    zk.radaVelikosti(KRAVATA, dite) === null);
  ok('jediná velikost se vybere sama a mlčky',
    zk.radaVelikosti({ ...KSANDY, velikostiSeznam: [{ kod: 'X', popis: 'Délka: 70 cm', skladem: true }] }, dite).kod === 'X');
}

/* ---------- 8c. jak se z obrázku vybere kus látky ---------- */

console.log('\nvrstva z obrázku od modelu');

{
  /*
   * Tohle je jádro celé kabiny a dřív bylo postavené špatně.
   *
   * Vrstva se počítala jako **rozdíl dvou obrázků**: postava před
   * obléknutím a po něm. Jenže model nevrací „tentýž obrázek a navíc
   * kravatu" — vrací nový obrázek, který je tomu starému podobný.
   * Obličej překreslí o kousek jinak, světlo posune o stupeň, celek
   * odnese o dva body. V rozdílu je pak vedle kravaty i ozvěna všeho
   * ostatního: ve vrstvě s vlasy visel duch obličeje a nešlo to
   * spravit prahem, protože duch kolem očí je silnější než hranice
   * vlasů. Kolem toho rozdílu se nastavělo srovnávání tónu,
   * přizpůsobivý práh, dvojí zúžení masky i hlídání dosahu změny — a
   * pořád to na každé druhé vrstvě selhalo.
   *
   * Teď se kus **vybírá podle barvy**. Model má kus nakreslit ve
   * výrazné barvě, která nikde na postavě není, a vrstva jsou body té
   * barvy. Překreslený obličej tu barvu nemá, takže v ní nemůže
   * skončit — ne proto, že by ho zahodil práh, ale protože tam
   * nepatří.
   *
   * Zkouší se to na kresbě, ne na vygenerovaných obrázcích: každý
   * pokus u modelu stojí peníze a tohle se musí dát proměřit zadarmo.
   */
  const vrstvy = require(path.join(DIST, 'zkusebna/vrstvy.js'));
  const P = { id: 'dospely-bezny', vek: 'dospely', telo: 'bezny', vyskaCm: 180, sirka: SIRKA, vyska: VYSKA };
  const KRAVATA = zk.hexNaRgb(zk.ZK_KRESLICI.kravata);
  const kravata = { x: 56, y: 52, w: 8, h: 40 };

  /** Co by mohlo přijít od modelu: postava a na ní kus v dané barvě. */
  const odModelu = (barva, navic) => {
    const out = { sirka: SIRKA, vyska: VYSKA, body: Uint8Array.from(pred.body) };
    for (let y = kravata.y; y < kravata.y + kravata.h; y++) {
      for (let x = kravata.x; x < kravata.x + kravata.w; x++) {
        const i = (y * SIRKA + x) * 4;
        if (out.body[i + 3] < 128) continue;
        /* Záhyb: polovina kusu tmavší, ať je co uložit do mapy světla */
        const dil = x < kravata.x + kravata.w / 2 ? 1 : 0.55;
        out.body[i] = Math.round(barva.r * dil);
        out.body[i + 1] = Math.round(barva.g * dil);
        out.body[i + 2] = Math.round(barva.b * dil);
      }
    }
    if (navic) navic(out);
    return out;
  };
  const vrstvaZ = obraz => vrstvy.__test.vrstvaZObrazku(P, 'kravata', 'kravata', pred, obraz, 'zkouška');
  const sedneNaKravatu = v =>
    Math.abs(v.okraje.x - kravata.x) <= 3 && Math.abs(v.okraje.y - kravata.y) <= 4
    && Math.abs(v.okraje.w - kravata.w) <= 5 && Math.abs(v.okraje.h - kravata.h) <= 5;

  /* 1. Čistý případ */
  const cisty = vrstvaZ(odModelu(KRAVATA));
  ok('kus v kreslicí barvě se z obrázku vybere celý',
    cisty.vrstva.stav === 'hotovo' && sedneNaKravatu(cisty.vrstva),
    `${cisty.vrstva.stav}: ${cisty.vrstva.okraje.x},${cisty.vrstva.okraje.y} `
    + `${cisty.vrstva.okraje.w}×${cisty.vrstva.okraje.h} proti ${kravata.w}×${kravata.h}`);

  {
    const obraz = png.nacti(fs.readFileSync(cisty.vrstva.soubor));
    const svetla = [];
    for (let i = 0; i < obraz.sirka * obraz.vyska; i++) {
      if (obraz.body[i * 4 + 3] > 200) svetla.push(obraz.body[i * 4]);
    }
    ok('  a zůstane v ní záhyb, ne placatá barva',
      svetla.length > 100 && Math.max(...svetla) - Math.min(...svetla) > 25,
      `jas od ${Math.min(...svetla)} do ${Math.max(...svetla)}`);
  }

  /*
   * 2. Překreslený obličej — **ten duch**. Model při oblékání kravaty
   * překreslí hlavu: jiná pleť, jiné světlo. Dřív z toho byl v každé
   * vrstvě obrys obličeje.
   */
  const sObicejem = odModelu(KRAVATA, out => {
    for (let y = 16; y < 48; y++) {
      for (let x = 0; x < SIRKA; x++) {
        const i = (y * SIRKA + x) * 4;
        if (out.body[i + 3] < 128) continue;
        out.body[i] = 170; out.body[i + 1] = 128; out.body[i + 2] = 104;
      }
    }
  });
  /* Nejdřív starou cestou, ať je vidět, odkud se duch bral */
  const starou = px.okraje(px.uklid(px.rozdil(pred, sObicejem), SIRKA, VYSKA), SIRKA, VYSKA);
  ok('  (jako rozdíl dvou obrázků by se do vrstvy dostal i obličej)',
    starou.y < kravata.y - 6, `vrstva by začínala na ${starou.y}, kravata je od ${kravata.y}`);
  const bezDucha = vrstvaZ(sObicejem);
  ok('překreslený obličej se do vrstvy nedostane — nemá tu barvu',
    bezDucha.vrstva.stav === 'hotovo' && sedneNaKravatu(bezDucha.vrstva),
    `${bezDucha.vrstva.okraje.x},${bezDucha.vrstva.okraje.y} `
    + `${bezDucha.vrstva.okraje.w}×${bezDucha.vrstva.okraje.h}`);

  /* 3. Celý obrázek o stupeň světlejší — dřív to vrstvu nafouklo na celou postavu */
  const svetlejsi = odModelu(KRAVATA, out => {
    for (let i = 0; i < out.body.length; i += 4) {
      if (out.body[i + 3] < 128) continue;
      for (let k = 0; k < 3; k++) out.body[i + k] = Math.min(255, out.body[i + k] + 14);
    }
  });
  const poTonu = vrstvaZ(svetlejsi);
  ok('celkové projasnění vrstvu nezvětší', sedneNaKravatu(poTonu.vrstva),
    `${poTonu.vrstva.okraje.w}×${poTonu.vrstva.okraje.h}`);

  /* 4. Model obrázek odnese o pár bodů — vrstva musí sednout zpátky */
  const posunuty = { sirka: SIRKA, vyska: VYSKA, body: new Uint8Array(SIRKA * VYSKA * 4) };
  {
    const zdroj = odModelu(KRAVATA);
    for (let y = 0; y < VYSKA; y++) {
      for (let x = 0; x < SIRKA; x++) {
        const zx = x - 2;
        const zy = y - 2;
        if (zx < 0 || zy < 0) continue;
        for (let k = 0; k < 4; k++) {
          posunuty.body[(y * SIRKA + x) * 4 + k] = zdroj.body[(zy * SIRKA + zx) * 4 + k];
        }
      }
    }
  }
  const poPosunu = vrstvaZ(posunuty);
  ok('odnesený obrázek se vrátí na místo', sedneNaKravatu(poPosunu.vrstva),
    `${poPosunu.vrstva.okraje.x},${poPosunu.vrstva.okraje.y} proti ${kravata.x},${kravata.y}`);

  /*
   * 5. Model kreslicí barvou vymaluje pozadí. Není to kus látky — kus
   * látky je na člověku.
   */
  const sPozadim = odModelu(KRAVATA, out => {
    for (let y = 30; y < 110; y++) {
      for (let x = 0; x < SIRKA; x++) {
        const i = (y * SIRKA + x) * 4;
        if (pred.body[i + 3] >= 24) continue;
        out.body[i] = KRAVATA.r; out.body[i + 1] = KRAVATA.g;
        out.body[i + 2] = KRAVATA.b; out.body[i + 3] = 255;
      }
    }
  });
  ok('vymalované pozadí se do vrstvy nedostane', sedneNaKravatu(vrstvaZ(sPozadim).vrstva),
    `${vrstvaZ(sPozadim).vrstva.okraje.w}×${vrstvaZ(sPozadim).vrstva.okraje.h}`);

  /*
   * 6. Odlesk uprostřed kusu. Vybělený bod odstín ztratí, a kdyby
   * zůstal průhledný, prosvítala by jím na modelu košile.
   */
  const sOdleskem = odModelu(KRAVATA, out => {
    for (let y = 60; y < 66; y++) {
      for (let x = 58; x < 62; x++) {
        const i = (y * SIRKA + x) * 4;
        out.body[i] = 250; out.body[i + 1] = 248; out.body[i + 2] = 250;
      }
    }
  });
  {
    const vrstva = vrstvaZ(sOdleskem).vrstva;
    const obraz = png.nacti(fs.readFileSync(vrstva.soubor));
    let diry = 0;
    for (let y = 60; y < 66; y++) {
      for (let x = 58; x < 62; x++) if (obraz.body[(y * SIRKA + x) * 4 + 3] < 128) diry += 1;
    }
    ok('odlesk na látce v kusu díru neudělá', diry === 0, `${diry} průhledných bodů`);
  }

  /*
   * 7. Model barvu nedodrží a nakreslí kravatu šedou. Nevznikne nic a
   * v okně to stojí černé na bílém — pořád lepší než vrstva, ve které
   * visí půl postavy a nikdo neví proč.
   */
  const sedivy = vrstvaZ(odModelu({ r: 150, g: 148, b: 150 }));
  ok('když model barvu nedodrží, vrstva nevznikne a řekne se to',
    sedivy.vrstva.stav === 'nesedi' && /nic/.test(sedivy.vrstva.potiz),
    sedivy.vrstva.potiz.slice(0, 80));
}

/* ---------- 8d. podklad, na který se kus kreslí ---------- */

{
  /*
   * Podklad se neskládá z obrázků od modelu, ale z vrstev, které už
   * máme. Dřív se oblékalo postupně a jediný nepovedený krok otrávil
   * všechno po sobě: na krocích měla postava od vlasů dál černou hlavu
   * místo obličeje a každý další kus se kreslil na ni.
   */
  const vrstvy = require(path.join(DIST, 'zkusebna/vrstvy.js'));
  const ukazka = require(path.join(DIST, 'zkusebna/ukazka.js'));
  const store = require(path.join(DIST, 'zkusebna/store.js'));
  store.zahodOblekani('dospely-bezny');
  ukazka.postavUkazku('dospely-bezny');

  const podklad = vrstvy.__test.podkladProKus('dospely-bezny', 'kravata');
  const kDispozici = store.vrstvy('dospely-bezny');
  const kosileVrstva = kDispozici.find(one => one.typ === 'kosile' && one.stav !== 'nesedi');
  ok('podklad pro kravatu je postava v kalhotách a košili',
    !!kosileVrstva && podklad.sirka > 0 && podklad.vyska > 0,
    `${kDispozici.length} vrstev k dispozici, plátno ${podklad.sirka}×${podklad.vyska}`);

  /*
   * V podkladu nesmí být žádná kreslicí barva — jinak by se kus, který
   * se zrovna kreslí, spletl s tím, co už je na postavě.
   */
  let signalnich = 0;
  for (const typ of ['kosile', 'kalhoty', 'kravata']) {
    const barva = zk.hexNaRgb(zk.ZK_KRESLICI[typ]);
    const maska = px.maskaBarvy(podklad, barva);
    for (let i = 0; i < maska.length; i++) if (maska[i]) signalnich += 1;
  }
  ok('  a není v něm ani bod kreslicí barvy', signalnich === 0, `${signalnich} bodů`);

  /* Doplňky do podkladu nepatří: jsou jeden místo druhého */
  const sKsandami = vrstvy.__test.podkladProKus('dospely-bezny', 'kapesnicek');
  const ksandyBarva = zk.hexNaRgb(zk.ZK_KRESLICI.ksandy);
  const ksandyMaska = px.maskaBarvy(sKsandami, ksandyBarva);
  let ksandyVPodkladu = 0;
  for (let i = 0; i < ksandyMaska.length; i++) if (ksandyMaska[i]) ksandyVPodkladu += 1;
  ok('  a kapesníček se nekreslí přes kšandy', ksandyVPodkladu === 0,
    `${ksandyVPodkladu} bodů kšand v podkladu`);
}

/* ---------- 8b. zadání pro kreslení ---------- */

console.log('\nzadání pro model');

{
  const zadani = require(path.join(DIST, 'zkusebna/zadani.js'));
  const { setSetting } = require(path.join(DIST, 'db.js'));

  /*
   * Postava se kreslí **oblečená**. Dřív stála ve spodním prádle —
   * pro skládání vrstev nejčistší základ, jenže model takové zadání
   * odmítne („safety_violations=[sexual]") a u dítěte a kojence
   * oprávněně. Vrstva je rozdíl dvou kroků, takže základ pod oblekem
   * může být tričko a kalhoty; podmínka je jen výrazně jiná barva.
   */
  for (const vek of ['dospely', 'dite', 'kojenec']) {
    const text = zadani.__test.zadaniPostavy(vek, 'bezny');
    ok(`postava (${vek}) je v zadání oblečená`,
      !/briefs|underwear|undershirt|bodysuit/i.test(text) && /t-shirt|top/i.test(text),
      text.slice(text.indexOf('Wearing'), text.indexOf('Wearing') + 70));
  }
  ok('a je u toho řečeno, že jde o katalog oblečení',
    /fully clothed/i.test(zadani.__test.zadaniPostavy('dite', 'bezny')));
  /*
   * Postava má vlasy rovnou v zadání. Dřív se kreslila holá a vlasy
   * byly vrstva navíc — jenže vrstva se bere z obrázku a nad obličejem
   * tím pádem vznikal jeho duch. Vlasy jsou součást člověka.
   */
  ok('postava má vlasy rovnou v zadání, nejsou vrstva',
    /hair/i.test(zadani.__test.zadaniPostavy('dospely', 'bezny'))
    && !/bald/i.test(zadani.__test.zadaniPostavy('dospely', 'bezny')));

  /*
   * A u kusu je kreslicí barva ta nejdůležitější věta: podle ní se
   * vrstva z obrázku vybírá. Musí tam být i to, že ji nesmí mít nic
   * jiného — jinak model obarví i pozadí a vrstva je k ničemu.
   */
  for (const typ of ['kravata', 'sako', 'kapesnicek']) {
    const def = zk.vrstvaDef(typ);
    const text = zadani.__test.zadaniKusu(typ, def.varianty[0].id);
    const hex = zk.ZK_KRESLICI[typ].toLowerCase();
    ok(`zadání pro ${typ} říká barvu, podle které se vrstva pozná`,
      text.toLowerCase().includes(hex) && /nothing else in the image may have it/.test(text),
      hex);
  }
  /*
   * Postava se kreslí rovnou v košili, kalhotách a botách, každý kus ve
   * své kreslicí barvě — vyříznou se z jednoho obrázku a sedí na sebe.
   */
  {
    const text = zadani.__test.zadaniPostavy('dospely', 'bezny').toLowerCase();
    ok('postava se kreslí v košili, kalhotách a botách v kreslicích barvách',
      ['kosile', 'kalhoty', 'boty'].every(typ => text.includes(zk.ZK_KRESLICI[typ].toLowerCase()))
      && /no tie/.test(text));
  }

  setSetting('zkZadani:postava2:dospely:bezny',
    'Full-body photo of a man wearing only a white undershirt and light grey briefs.');
  ok('starší uložené znění se spodním prádlem se už nepoužije',
    !/briefs/i.test(zadani.zadaniPostavyTed('dospely', 'bezny')));
  setSetting('zkZadani:postava2:dospely:bezny', 'Vlastní zadání bez problému.');
  check('ale vlastní zadání, které projde, zůstane',
    zadani.zadaniPostavyTed('dospely', 'bezny'), 'Vlastní zadání bez problému.');
  setSetting('zkZadani:postava2:dospely:bezny', '');
  /* Zadání ze starého postupu (šedé tričko) se na nový nepoužije */
  setSetting('zkZadani:postava:dospely:bezny', 'Starý postup v šedém tričku.');
  ok('zadání ze starého postupu se nepoužije',
    !/Starý postup/.test(zadani.zadaniPostavyTed('dospely', 'bezny')));
  setSetting('zkZadani:postava:dospely:bezny', '');
}

/* ---------- 9. zavaděč, skript a náhradní e-shop ---------- */

console.log('\nskript pro e-shop');

{
  const zavadec = require(path.join(DIST, 'kabina/loader.js'));
  const skript = require(path.join(DIST, 'kabina/script.js'));
  const stranky = require(path.join(DIST, 'zkusebna/nahledstranky.js'));

  const kod = zavadec.kabinaLoader({ skript: 'https://ulozi.ste/kabina/kabina.js' });
  ok('zavaděč nese adresu kabiny a nic víc nestahuje',
    kod.includes('https://ulozi.ste/kabina/kabina.js') && !/fetch\(/.test(kod),
    `${Math.round(kod.length / 1000)} tisíc znaků`);
  /*
   * Zavaděč jde do šablony e-shopu ručně, přes pole v administraci.
   * Kdyby narostl, nevejde se — a hlavně by ho nesl každý požadavek na
   * každou stránku, což je přesně to, co se slíbilo neudělat.
   */
  ok('  a vejde se do šablony', kod.length < 12000, `${kod.length} znaků`);
  ok('  má svoje třídy, aby nepřebíjel kabinu',
    /qkbz-/.test(kod) && !/[^z]qkb-karta/.test(kod));
  ok('  výchozí výběr sedí na dnešní šablonu quentino.cz',
    kod.includes('card-item') && kod.includes('p-i-media') && kod.includes('frm-productForm'));
  const vlastni = zavadec.kabinaLoader({
    skript: 'x.js', vyber: { karta: ['.moje-karta'] }
  });
  ok('  a dá se přepsat, když se šablona změní',
    vlastni.includes('.moje-karta') && vlastni.includes('p-i-media'));

  /*
   * Zhuštění zavaděče (mezery, konce řádků, poznámky) nesmí změnit kód.
   * Strom programu před a po zhuštění (TypeScript ho rozebere i s
   * regulárními výrazy) se projde a zapíše druh každého uzlu a text
   * každého lístku — musí vyjít stejně a bez chyb rozboru.
   */
  {
    const ts = require('typescript');
    const T = zavadec.__test;
    const strom = js => {
      const sf = ts.createSourceFile('z.js', js, ts.ScriptTarget.ES2017, true, ts.ScriptKind.JS);
      const out = [];
      const projdi = uzel => {
        const deti = uzel.getChildren(sf);
        out.push(ts.SyntaxKind[uzel.kind] + (deti.length ? '' : ':' + uzel.getText(sf)));
        deti.forEach(projdi);
      };
      projdi(sf);
      return { chyby: sf.parseDiagnostics.length, text: out.join('\n') };
    };
    const vnitrek = h => h.replace(/^[\s\S]*?<script>/, '').replace(/<\/script>[\s\S]*$/, '');
    const pred = strom(vnitrek(T.slijRetezce(T.bezKomentaru(T.TEMPLATE))));
    const po = strom(vnitrek(T.zhustit(T.bezKomentaru(T.TEMPLATE))));
    ok('  zhuštěný zavaděč je tentýž program', pred.chyby === 0 && po.chyby === 0 && pred.text === po.text,
      `chyby ${pred.chyby}/${po.chyby}, ${pred.text.split('\n').length} / ${po.text.split('\n').length} uzlů`);
    /* Pasti zhuštění: dvě znaménka, regulární výraz s mezerou a lomítkem, return a řetězec */
    const pasti = 'var a = 1, b = 2;\nvar c = a - -b + +a;\nvar r = / x\\/ [/ ]/g.test(" a / b ");\n'
      + 'function f() { return /a b/.source + " " + typeof a; }\nvar o = { x: 1 }\nvar d = a / b / c;\n';
    const pp = strom(pasti);
    const zp = T.bezMezer(pasti);
    const pz = strom(zp);
    ok('  a zhuštění si poradí s pastmi', pp.chyby === 0 && pz.chyby === 0 && pp.text === pz.text, zp.replace(/\n/g, '⏎'));
  }

  const telo = skript.kabinaScript({ zdroj: 'https://ulozi.ste/kabina/data.json', ttl: 900 });
  ok('kabina se stahuje jako soubor, ne jako kus stránky',
    !/<script/.test(telo) && telo.includes('https://ulozi.ste/kabina/data.json'),
    `${Math.round(telo.length / 1000)} tisíc znaků`);
  ok('  umí česky, slovensky i anglicky',
    telo.includes('Zkušební kabina') && telo.includes('Skúšobná kabína') && telo.includes('Fitting room'));
  ok('  vkládá do košíku formulářem z detailu',
    telo.includes('do=productForm-submit') && telo.includes('option_set_id'));

  /* Náhradní e-shop v náhledu musí mít tvar toho skutečného */
  const produkt = {
    kod: 'KSA-D', cesta: '/p/detske-ksandy', nazev: 'Dětské kšandy', cena: '389 Kč',
    obrazek: '', cislo: '1428',
    velikosti: [
      { kod: 'A', popis: 'Délka: 65 cm', skladem: true },
      { kod: 'B', popis: 'Délka: 75 cm', skladem: true }
    ]
  };
  const detail = stranky.detailStranka('3', produkt, [produkt, { ...produkt, kod: 'X', nazev: 'Kravata', cesta: '/p/kravata' }]);
  ok('detail v náhledu nese formulář košíku jako quentino.cz',
    detail.includes('id="frm-productForm"')
    && detail.includes('name="product_id" id="frmproductForm-product_id" value="1428"')
    && detail.includes('do=productForm-submit'));
  ok('  u produktu s velikostmi je výběr varianty',
    /name="option_set_id"[\s\S]*option value="2000"/.test(detail));
  ok('  a související produkty, ze kterých kabina doporučuje',
    detail.includes('snippet--relatedProducts') && detail.includes('data-product-id'));
  const vypis = stranky.vypisStranka('3', [produkt]);
  ok('výpis nese kartu s číslem i adresou produktu',
    vypis.includes('data-product-id="1428"') && vypis.includes('data-href="/3/p/detske-ksandy"')
    && vypis.includes('class="p-i-media'));
  ok('  a na obou stránkách je zavaděč',
    /qkbz-/.test(vypis) && /qkbz-/.test(detail));

  /*
   * Čtení odeslaného formuláře. Prázdné pole se musí přečíst jako
   * prázdné — dřív se bralo „co je na dalším řádku" a u produktu bez
   * velikostí z toho vyšla jako velikost hranice formuláře.
   */
  const telo2 = [
    '------X', 'Content-Disposition: form-data; name="product_id"', '', '1428',
    '------X', 'Content-Disposition: form-data; name="option_set_id"', '', '',
    '------X', 'Content-Disposition: form-data; name="quantity"', '', '2',
    '------X--', ''
  ].join('\r\n');
  check('z formuláře se přečte číslo, velikost i počet', [
    stranky.poleFormulare(telo2, 'product_id'),
    stranky.poleFormulare(telo2, 'option_set_id'),
    stranky.poleFormulare(telo2, 'quantity')
  ], ['1428', '', '2']);
  /*
   * Náhled běží v rámečku se sandboxem, takže má původ „null" a každý
   * jeho požadavek je pro prohlížeč cizí. Bez hlavičky se nestáhne ani
   * seznam, ani obrázky vrstev — a kabina v okně ukáže jen „Teď to
   * nejde". Přesně to se stalo.
   */
  const nahled = require(path.join(DIST, 'zkusebna/nahled.js'));
  const hlavy = nahled.__test.hlavicky('application/json; charset=utf-8');
  check('náhled posílá hlavičku, bez které rámeček nic nestáhne',
    [hlavy['access-control-allow-origin'], hlavy['cache-control']], ['*', 'no-store']);

  check('cesta produktu si nechá slug z e-shopu',
    stranky.cestaProduktu({ kod: 'KSA1', url: 'https://www.quentino.cz/p/detske-ksandy-modre' }),
    '/p/detske-ksandy-modre');
}

/*
 * Vlastní adresy se registrují jedním voláním. Electron bere
 * `registerSchemesAsPrivileged` jen jednou; když ho volaly tři moduly
 * zvlášť, přišel náhled kabiny o fetch a hlásil „Failed to fetch"
 * (Patrik, 23. 11.).
 */
{
  const volani = [];
  const projdi = dir => {
    for (const jmeno of fs.readdirSync(dir)) {
      const cesta = path.join(dir, jmeno);
      if (fs.statSync(cesta).isDirectory()) { projdi(cesta); continue; }
      if (!/\.ts$/.test(jmeno)) continue;
      const kod = fs.readFileSync(cesta, 'utf8').replace(/\/\*[\s\S]*?\*\//g, '').replace(/\/\/.*$/gm, '');
      const n = (kod.match(/registerSchemesAsPrivileged\s*\(/g) || []).length;
      if (n) volani.push(`${path.relative(path.join(__dirname, '..'), cesta)}×${n}`);
    }
  };
  projdi(path.join(__dirname, '..', 'src', 'main'));
  ok('vlastní adresy (kabina, bannery, videa) se registrují jedním voláním',
    volani.length === 1 && /×1$/.test(volani[0]), volani.join(', '));
}

/*
 * Kontrola kabiny (5. 12.): barva podle názvu, kusy sady podle části
 * názvu a látka kravaty, která odpovídá celé kravatě (motivy, pruhy).
 */
{
  console.log('\nbarva z názvu a kusy sady');
  const lat = require(path.join(DIST, 'zkusebna/latka.js'));
  const prod = require(path.join(DIST, 'zkusebna/produkty.js'));
  const hex = rgb => rgb ? lat.rgbNaHex(rgb) : null;
  ok('„Světle šedá kravata s tmavě modrými puntíky" je šedá (první zmíněná barva)',
    hex(lat.barvaZNazvu('Světle šedá pánská hedvábná kravata s tmavě modrými puntíky')) === '#b4b7bb');
  ok('bordó kšandy s černou kůží jsou bordó, ne černé',
    hex(lat.barvaZNazvu('Bordó pánské široké kšandy s černou pravou kůží')) === '#5e1f2e');
  ok('světlounce růžová je bledá, ne sytě růžová',
    hex(lat.barvaZNazvu('Světlounce růžová (blush pink) pánská kravata')) === '#f2d9df');
  ok('u vzoru jen na přání kusu sady: barva před vzorem, ne za předložkou',
    hex(lat.barvaZNazvu('tmavě modrá károvaná kravata', true)) === '#1f2d4d'
      && lat.barvaZNazvu('tmavě modrá károvaná kravata') === null
      && lat.barvaZNazvu('kravata s cihlovým vzorem', true) === null);
  const kpk = 'Pánská dárková sada – vínově červená matná kravata, bílý kapesníček s lemem a ponožky s puntíky';
  ok('kus sady z názvu: kravata a kapesníček zvlášť',
    prod.castNazvu(kpk, 'kravata') === 'vínově červená matná kravata'
      && prod.castNazvu(kpk, 'kapesnicek') === 'bílý kapesníček s lemem'
      && prod.castNazvu('Bordó pánský motýlek', 'kravata', 'motylek') === 'Bordó pánský motýlek');
  ok('dotčené výrobky se přečtou znovu (sada, změněná barva), ostatní ne',
    prod.dotceNazvem(kpk) && prod.dotceNazvem('Bordó pánské široké kšandy s černou pravou kůží')
      && !prod.dotceNazvem('Bordó pánský motýlek'));

  ok('výřez podle celku jen u kravat se vzorem (jednobarevný satén zůstane, jak byl)',
    lat.maVzorPodleNazvu('Tmavě modrá pánská kravata PLAMEŇÁK') && lat.maVzorPodleNazvu('Tmavě modrá pánská kravata s červenobílými pruhy')
      && lat.maVzorPodleNazvu('Smaragdově zelená pánská kravata KŮŇ')
      && !lat.maVzorPodleNazvu('Světlounce růžová (blush pink) pánská kravata') && !lat.maVzorPodleNazvu('Levandulová pánská kravata matná'));

  /* Kus sady prodávaný i samostatně: jen ověřené řady kódů */
  {
    const st = require(path.join(DIST, 'zkusebna/store.js'));
    const zaklad = { hex: '#808080', vzorek: '', vzorekCm: 0, rucne: false, velikosti: false, schvaleno: false };
    st.zapisProdukt({ ...zaklad, kod: 'PST120BA03', typ: 'ksandy', varianta: 'uzke', casti: [{ typ: 'kravata', varianta: 'motylek', hex: '', vzorek: '' }] });
    st.zapisProdukt({ ...zaklad, kod: 'PMVZBA03', typ: 'kravata', varianta: 'motylek' });
    st.zapisProdukt({ ...zaklad, kod: 'PMSK39M', typ: 'kravata', varianta: 'motylek', casti: [{ typ: 'kapesnicek', varianta: 'spicka', hex: '', vzorek: '' }] });
    st.zapisProdukt({ ...zaklad, kod: 'PIOMJ39M', typ: 'kravata', varianta: 'motylek' });
    st.zapisProdukt({ ...zaklad, kod: 'KKDS39M', typ: 'kapesnicek', varianta: 'spicka' });
    st.zapisProdukt({ ...zaklad, kod: 'PMKV17', typ: 'kravata', varianta: 'motylek', casti: [{ typ: 'kapesnicek', varianta: 'spicka', hex: '', vzorek: '' }] });
    st.zapisProdukt({ ...zaklad, kod: 'KAPV17', typ: 'kapesnicek', varianta: 'spicka' });
    prod.zapomenRadkySamostatnych();
    const s1 = prod.samostatnyKus('PST120BA03', 0);
    const s2 = prod.samostatnyKus('PMSK39M', -1);
    const s3 = prod.samostatnyKus('PMSK39M', 0);
    ok('kus sady prodávaný samostatně: motýlek z kšand BA03, motýlek i kapesníček jednobarevné sady',
      s1 && s1.kod === 'PMVZBA03' && s2 && s2.kod === 'PIOMJ39M' && s3 && s3.kod === 'KKDS39M', JSON.stringify([s1, s2, s3]));
    ok('  shoda čísla v jiné řadě nic neznamená (PMKV17 ≠ KAPV17), kšandy se nepřebírají',
      prod.samostatnyKus('PMKV17', 0) === null && prod.samostatnyKus('PST120BA03', -1) === null);

    /* Set pro tátu a syna: pánský a dětský protějšek, zařazení a látky z pánského */
    st.zapisProdukt({ ...zaklad, kod: 'DST70BA03', typ: 'ksandy', varianta: 'uzke', casti: [{ typ: 'kravata', varianta: 'motylek-detsky', hex: '#ffffff', vzorek: '' }] });
    st.zapisProdukt({ ...zaklad, kod: 'TASKMBA03', typ: 'kravata', varianta: 'motylek', kontrola: 'Sada více kusů', hex: '#3b1d2a' });
    st.zapisProdukt({ ...zaklad, kod: 'PST120M2', typ: 'ksandy', varianta: 'uzke', casti: [{ typ: 'kravata', varianta: 'motylek', hex: '', vzorek: '' }] });
    st.zapisProdukt({ ...zaklad, kod: 'DST70M2', typ: 'ksandy', varianta: 'uzke', casti: [{ typ: 'kravata', varianta: 'motylek-detsky', hex: '', vzorek: '' }] });
    prod.zapomenRadkySamostatnych();
    const d1 = prod.dvojiceSady('TASKMBA03');
    const d2 = prod.dvojiceSady('TASKM02');
    ok('set pro tátu a syna: protějšky PST120/DST70 (i bez nuly v čísle), cizí kód nic',
      d1 && d1.dospely === 'PST120BA03' && d1.dite === 'DST70BA03' && d2 && d2.dospely === 'PST120M2' && d2.dite === 'DST70M2'
        && prod.dvojiceSady('TASKMBA77') === null && prod.dvojiceSady('PST120BA03') === null, JSON.stringify([d1, d2]));
    {
      /* Set, který ještě nepřevzal zařazení (hlavní motýlek, kšandy jako kus): motýlek musí dostat variantu motýlku */
      const row = st.produktyRows().find(one => one.kod === 'TASKMBA03');
      const dv = prod.__test.dvojiceProKabinu('TASKMBA03', { ...row, casti: [{ typ: 'ksandy', varianta: 'siroke', hex: '#3b1d2a', vzorek: '' }] });
      ok('  motýlek setu s hlavním motýlkem: varianta motýlku na obou modelech, kšandy kšand (21. 12. „jen kšandy bez motýlka")',
        !!dv && dv.dospely.varianta === 'motylek' && dv.dite.varianta === 'motylek-detsky' && dv.dospely.casti[0].varianta === 'uzke',
        JSON.stringify(dv && { d: dv.dospely.varianta, c: dv.dite.varianta, k: dv.dospely.casti.map(c => c.varianta) }));
    }
    {
      /*
       * Protějšky podle složení ve feedu (21. 12.): TASKMBA05 (starorůžový)
       * má PST120BA05R, ne šedý PST120BA05 se stejným číslem; kravaty pro
       * tátu a syna (TASVL01) jsou dvojice pánské a dětské kravaty.
       */
      db.exec('CREATE TABLE IF NOT EXISTS ptrans_products (code TEXT PRIMARY KEY, raw_xml TEXT)');
      const bezProducts = !db.prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'products'").get();
      if (bezProducts) db.exec('CREATE TABLE products (code TEXT PRIMARY KEY, title_cz TEXT)');
      const sady = { TASKMBA05: ['DMBA05', 'PMBA05', 'DS70SRS', 'PS120SRS'], PST120BA05R: ['PMBA05', 'PS120SRS'], DST70BA05R: ['DS70SRS', 'DMBA05'], PST120BA05: ['PMBA05', 'PS120SVS'], TASVL01: ['PKVL01', 'DKVL01L'] };
      for (const [k, kusy] of Object.entries(sady)) db.prepare('INSERT OR REPLACE INTO ptrans_products (code, raw_xml) VALUES (?, ?)').run(k, `<CODE>${k}</CODE><SETS>${kusy.map(x => `<CODE quantity="1">${x}</CODE>`).join('')}</SETS>`);
      const nazvy = { TASKMBA05: 'Starorůžový set s květovaným motýlkem pro tátu a syna', PST120BA05R: 'Starorůžové pánské kšandy s bavlněným květovaným motýlkem', DST70BA05R: 'Starorůžové dětské kšandy s bavlněným květovaným motýlkem', PST120BA05: 'Světle šedé pánské kšandy s bavlněným květovaným motýlkem', DST70BA05: 'Světle šedé dětské kšandy', TASVL01: 'Světle modrá kravata pro tátu a syna s geometrickým vzorem', PKVL01: 'Světle modrá pánská kravata s geometrickým vzorem', DKVL01L: 'Světle modrá dětská kravata s jemným geometrickým vzorem' };
      for (const [k, n] of Object.entries(nazvy)) db.prepare('INSERT OR REPLACE INTO products (code, title_cz) VALUES (?, ?)').run(k, n);
      for (const k of ['PST120BA05R', 'PST120BA05']) st.zapisProdukt({ ...zaklad, kod: k, typ: 'ksandy', varianta: 'uzke', casti: [{ typ: 'kravata', varianta: 'motylek', hex: '', vzorek: '' }] });
      for (const k of ['DST70BA05R', 'DST70BA05']) st.zapisProdukt({ ...zaklad, kod: k, typ: 'ksandy', varianta: 'uzke', casti: [{ typ: 'kravata', varianta: 'motylek-detsky', hex: '', vzorek: '' }] });
      st.zapisProdukt({ ...zaklad, kod: 'TASKMBA05', typ: 'kravata', varianta: 'motylek' });
      st.zapisProdukt({ ...zaklad, kod: 'PKVL01', typ: 'kravata', varianta: 'kravata' });
      st.zapisProdukt({ ...zaklad, kod: 'DKVL01L', typ: 'kravata', varianta: 'kravata-6' });
      st.zapisProdukt({ ...zaklad, kod: 'TASVL01', typ: 'kravata', varianta: 'kravata' });
      prod.zapomenRadkySamostatnych();
      const d5 = prod.dvojiceSady('TASKMBA05');
      const dk = prod.dvojiceSady('TASVL01');
      ok('  protějšky podle složení ve feedu: starorůžový PST120BA05R (ne šedý), kravaty pro tátu a syna PKVL01 + DKVL01L',
        d5 && d5.dospely === 'PST120BA05R' && d5.dite === 'DST70BA05R' && dk && dk.dospely === 'PKVL01' && dk.dite === 'DKVL01L', JSON.stringify([d5, dk]));
      for (const k of Object.keys(sady)) db.prepare('DELETE FROM ptrans_products WHERE code = ?').run(k);
      for (const k of Object.keys(nazvy)) db.prepare('DELETE FROM products WHERE code = ?').run(k);
      if (bezProducts) db.exec('DROP TABLE products');
      for (const k of ['PST120BA05R', 'PST120BA05', 'DST70BA05R', 'DST70BA05', 'TASKMBA05', 'PKVL01', 'DKVL01L', 'TASVL01']) db.prepare('DELETE FROM zk_produkty WHERE kod = ?').run(k);
      prod.zapomenRadkySamostatnych();
    }
    prod.prevezmiDvojice();
    const t1 = st.produktyRows().find(one => one.kod === 'TASKMBA03');
    ok('  převezme zařazení z pánského setu (kšandy + motýlek, ne „motýlek")',
      t1.typ === 'ksandy' && t1.casti.length === 1 && t1.casti[0].typ === 'kravata' && t1.kontrola === '', JSON.stringify({ typ: t1.typ, casti: t1.casti, kontrola: t1.kontrola }));
    ok('  dětský kus odpovídá podle druhu', prod.kusDvojice('DST70BA03', 'kravata', 0, 'ksandy') === 0 && prod.kusDvojice('DST70BA03', 'ksandy', -1, 'ksandy') === -1);
    ok('  na obou modelech (proVek z názvu)',
      JSON.stringify(prod.proVek('Bordó set s květovaným motýlkem pro tátu a syna', '')) === JSON.stringify(['dospely', 'dite']));
  }

  /* Kravata s řídkým motivem: látka musí motiv obsahovat */
  const motiv = png.novyObraz(600, 600);
  for (let y = 0; y < 600; y++) for (let x = 0; x < 600; x++) {
    const i = (y * 600 + x) * 4;
    const vKravate = x >= 100 && x < 500 && y >= 60 && y < 560;
    const plamenak = vKravate && ((x - 100) % 90) < 18 && ((y - 60) % 90) < 26;
    const c = !vKravate ? [255, 255, 255] : plamenak ? [236, 150, 190] : [32, 40, 82];
    motiv.body[i] = c[0]; motiv.body[i + 1] = c[1]; motiv.body[i + 2] = c[2]; motiv.body[i + 3] = 255;
  }
  const lm = lat.najdiLatku([motiv], 'kravata', 'kravata', 'Tmavě modrá pánská kravata PLAMEŇÁK');
  let ruzovych = 0;
  for (let i = 0; i < lm.obraz.body.length; i += 4) if (lm.obraz.body[i] > 150 && lm.obraz.body[i + 2] > 120) ruzovych += 1;
  ok('kravata s plameňáky: látka obsahuje motiv, ne jen modrý podklad',
    ruzovych / (lm.obraz.sirka * lm.obraz.vyska) > 0.03, `${Math.round(ruzovych / (lm.obraz.sirka * lm.obraz.vyska) * 100)} % motivu`);

  /* Puntíky v kosočtverci (PKHVB28, 7. 12.: „vzor je správný, ale moc velký") — rozteč se změří ve 2D */
  {
    const vk = require(path.join(DIST, 'zkusebna/vykresleni.js'));
    const N = 120; const t = png.novyObraz(N, N);
    for (let y = 0; y < N; y++) for (let x = 0; x < N; x++) {
      const i = (y * N + x) * 4;
      /* Mřížka 30 × 30 a puntík i uprostřed každé buňky: nejbližší soused je 21 bodů šikmo */
      const u = ((x % 30) + 30) % 30; const v = ((y % 30) + 30) % 30;
      const puntik = (Math.hypot(u - 3, v - 3) < 3) || (Math.hypot(u - 18, v - 18) < 3);
      const c = puntik ? [235, 235, 235] : [110 + ((x * 7 + y * 3) % 5), 25, 45];
      t.body[i] = c[0]; t.body[i + 1] = c[1]; t.body[i + 2] = c[2]; t.body[i + 3] = 255;
    }
    const p = vk.periodaDlazdice(t);
    ok('rozteč šikmých puntíků na dlaždici se změří (21 bodů ze 120)', !!p && Math.abs(p * N - 21.2) < 3, p ? String(Math.round(p * N * 10) / 10) : 'nic');
    const uri = 'data:image/png;base64,' + png.uloz(t).toString('base64');
    const m = vk.motivuZVzorku(uri, 4, 7);
    ok('  počet motivů napříč listem z vzorku (4 cm dlaždice, 7 cm list → asi 10)', !!m && m > 8.5 && m < 11.5, m ? String(Math.round(m * 10) / 10) : 'nic');
    /* Řídké motivy (buldočci PKT23, 7. 12.): dvakrát větší motiv na kresbě se pozná podle počtu na cm² */
    const motivy = (W, H, rozestup, velikost) => {
      const o = png.novyObraz(W, H);
      for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
        const i = (y * W + x) * 4;
        const rada = Math.floor(y / rozestup); const u = (x + (rada % 2) * rozestup / 2) % rozestup; const v = y % rozestup;
        const m = u < velikost && v < velikost;
        o.body[i] = m ? 230 : 95; o.body[i + 1] = m ? 215 : 20; o.body[i + 2] = m ? 190 : 45; o.body[i + 3] = 255;
      }
      return o;
    };
    /* Vzorek: 5 cm na 100 bodů, motiv po 1,6 cm. Kresba: list 7 cm × 30 cm po 16 bodech na cm */
    const vz = motivy(100, 100, 32, 12);
    const dobra = motivy(112, 480, 26, 10);
    const velka = motivy(112, 480, 64, 25);
    const pomerDobra = vk.pomerVelikostiMotivu(dobra, dobra, 16, vz, 5);
    const pomerVelka = vk.pomerVelikostiMotivu(velka, velka, 16, vz, 5);
    ok('  řídké motivy: správná velikost ≈ 1, dvaapůlkrát větší ≈ 2,5', !!pomerDobra && !!pomerVelka && Math.abs(pomerDobra - 1) < 0.25 && pomerVelka > 1.9,
      `${pomerDobra && pomerDobra.toFixed(2)} · ${pomerVelka && pomerVelka.toFixed(2)}`);
    /* Dlaždice z celých motivů (PKT23 „zkreslené"): žádní průsvitní dvojníci, rozteč jako na fotce */
    {
      const lat = require(path.join(DIST, 'zkusebna/latka.js'));
      const W = 300; const H = 420; const foto = png.novyObraz(W, H);
      const roz = 90;
      for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
        const i = (y * W + x) * 4;
        const rada = Math.floor((y + 20) / (roz / 2)); const u = ((x + 10 + (rada % 2) * roz / 2) % roz); const v = (y + 20) % (roz / 2);
        const motiv = u > 30 && u < 58 && v > 6 && v < 36 && !(u > 40 && u < 48 && v > 26);
        const sum = ((x * 13 + y * 7) % 9) - 4;
        const c = motiv ? [235, 222, 196] : [100 + sum, 30 + sum, 50 + sum];
        foto.body[i] = c[0]; foto.body[i + 1] = c[1]; foto.body[i + 2] = c[2]; foto.body[i + 3] = 255;
      }
      const d = lat.dlazdiceZMotivu(foto);
      let mezi = 0; let svetle = 0;
      if (d) for (let i = 0; i < d.obraz.body.length; i += 4) {
        const r = d.obraz.body[i];
        if (r > 200) svetle += 1; else if (r > 140) mezi += 1;
      }
      ok('  řídké motivy: dlaždice z celých motivů, bez průsvitných dvojníků', !!d && svetle > 800 && mezi < svetle * 0.25 && Math.abs(d.obraz.sirka - roz) <= 8,
        d ? `${d.obraz.sirka}×${d.obraz.vyska} · světlých ${svetle} · napůl ${mezi}` : 'nic');
    }
    /* Raport látky (PKHVB19, PKT23 8. 12.): šikmá mřížka motivů, mírně pootočená — dlaždice navazuje sama */
    {
      const rap = require(path.join(DIST, 'zkusebna/raport.js'));
      const W = 260; const H = 420; const foto = png.novyObraz(W, H);
      const uhel = 0.03; const cs = Math.cos(uhel); const sn = Math.sin(uhel);
      for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
        const i = (y * W + x) * 4;
        const X = x * cs - y * sn; const Y = x * sn + y * cs;
        /* Centrovaná obdélníková mřížka 48 × 64, motiv: modrý kroužek + světlý čtvereček */
        const rada = Math.floor(Y / 32); const u = (((X + (rada % 2) * 24) % 48) + 48) % 48; const v = ((Y % 32) + 32) % 32;
        const kruh = Math.hypot(u - 24, v - 16) < 9;
        const ctverec = Math.abs(u - 24) < 3 && Math.abs(v - 16) < 3;
        const sum = ((x * 13 + y * 7) % 9) - 4;
        const c = ctverec ? [240, 236, 220] : kruh ? [110, 150, 210] : [90 + sum, 28 + sum, 40 + sum];
        foto.body[i] = c[0]; foto.body[i + 1] = c[1]; foto.body[i + 2] = c[2]; foto.body[i + 3] = 255;
      }
      const r = rap.dlazdiceZRaportu(foto);
      /* Švy: sousední sloupce/řádky přes okraj dlaždice se liší jako uvnitř */
      let sev = 0; let uvnitr = 0;
      if (r) {
        const t = r.obraz; const px = (x, y) => (((y + t.vyska) % t.vyska) * t.sirka + ((x + t.sirka) % t.sirka)) * 4;
        const d = (a, b) => Math.abs(t.body[a] - t.body[b]) + Math.abs(t.body[a + 2] - t.body[b + 2]);
        for (let y = 0; y < t.vyska; y++) { sev += d(px(t.sirka - 1, y), px(0, y)); uvnitr += d(px(t.sirka / 2 - 1, y), px(t.sirka / 2, y)); }
      }
      ok('  raport: mřížka nalezena, dlaždice 48 × 64 (± zaokrouhlení), cm podle šířky',
        !!r && Math.abs(r.obraz.sirka - 48) <= 2 && Math.abs(r.obraz.vyska - 64) <= 3 && Math.abs(r.podil - 48 / W) < 0.02,
        r ? `${r.obraz.sirka}×${r.obraz.vyska} · podíl ${r.podil.toFixed(3)} · chyba ${r.chyba.toFixed(2)}` : 'nic');
      ok('  raport: na švu dlaždice žádný skok', !!r && sev < uvnitr * 1.6 + 200, `šev ${sev} · uvnitř ${uvnitr}`);
      /* Náhodný šum se za raport vydávat nesmí */
      const sum = png.novyObraz(200, 200); let z = 7;
      for (let i = 0; i < sum.body.length; i += 4) { z = (z * 1103515245 + 12345) & 0x7fffffff; const v = z % 200; sum.body[i] = v; sum.body[i + 1] = (v * 3) % 200; sum.body[i + 2] = 255 - v; sum.body[i + 3] = 255; }
      ok('  raport: šum bez opakování → nic', rap.dlazdiceZRaportu(sum) === null);
      /* Srolovaná kravata (PKT23, PKHVB09): tětiva přes list a roli je delší než čára od AI → platí čára od AI */
      {
        const mer = require(path.join(DIST, 'zkusebna/meritko.js'));
        const f = png.novyObraz(400, 400); const mask = new Uint8Array(400 * 400);
        for (let y = 0; y < 400; y++) for (let x = 100; x < 300; x++) mask[y * 400 + x] = 1;
        const m = mer.zmerMeritko(f, mask, [100 / 400, 300 / 400, 200 / 400, 300 / 400], 7, 'list');
        ok('  srolovaná kravata: šířka listu z čáry od AI, ne přes roli', !!m && Math.abs(m.bodu - 100) < 2 && Math.abs(m.uhel) < 0.05,
          m ? `${Math.round(m.bodu)} bodů, úhel ${m.uhel.toFixed(2)}` : 'nic');
      }
      /* Kapesníček jiné barvy pod motýlkem (PMKV92): krémová plocha, bordó motýlek s puntíky */
      const lat = require(path.join(DIST, 'zkusebna/latka.js'));
      const f = png.novyObraz(300, 300);
      for (let y = 0; y < 300; y++) for (let x = 0; x < 300; x++) {
        const i = (y * 300 + x) * 4; let c = [255, 255, 255];
        if (y > 150 && y < 280 && x > 30 && x < 270) c = [240, 236, 205];
        if (y > 40 && y < 200 && x > 20 && x < 280) c = (x % 30 < 6 && y % 30 < 6) ? [200, 190, 170] : [54, 37, 40];
        f.body[i] = c[0]; f.body[i + 1] = c[1]; f.body[i + 2] = c[2]; f.body[i + 3] = 255;
      }
      const kv = lat.kapesnicekVedle(f, '#362528');
      ok('  kapesníček jiné barvy vedle motýlku se najde (krémový)', !!kv && parseInt(kv.hex.slice(1, 3), 16) > 220 && parseInt(kv.hex.slice(5, 7), 16) < 215, kv ? kv.hex : 'nic');
      const bk = lat.bezKapesnicku(f, '#362528');
      let bileKap = 0; let tmaveMot = 0;
      if (bk) for (let y = 0; y < 300; y++) for (let x = 0; x < 300; x++) {
        const i = (y * 300 + x) * 4;
        if (y > 220 && y < 270 && x > 40 && x < 260 && bk.body[i] > 250 && bk.body[i + 2] > 250) bileKap++;
        if (y > 60 && y < 180 && x > 40 && x < 260 && bk.body[i] < 80) tmaveMot++;
      }
      ok('  fotka sady bez kapesníčku: krémová plocha bílá, motýlek zůstane', !!bk && bileKap > 50 * 210 * 0.95 && tmaveMot > 120 * 220 * 0.8, `${bileKap} · ${tmaveMot}`);
      const stejny = png.novyObraz(300, 300);
      for (let i = 0; i < stejny.body.length; i += 4) { const p = i / 4; const y = Math.floor(p / 300); const c = y > 40 && y < 280 ? [54, 37, 40] : [255, 255, 255]; stejny.body[i] = c[0]; stejny.body[i + 1] = c[1]; stejny.body[i + 2] = c[2]; stejny.body[i + 3] = 255; }
      ok('  kapesníček z téže látky → nic', lat.kapesnicekVedle(stejny, '#362528') === null);
    }
    const jednobarevna = png.novyObraz(60, 60);
    for (let i = 0; i < jednobarevna.body.length; i += 4) { jednobarevna.body[i] = 120; jednobarevna.body[i + 3] = 255; }
    ok('  jednobarevná látka rozteč nemá', vk.periodaDlazdice(jednobarevna) === null);
  }

  /* Bílé pozadí na okraji výřezu (PIOMJ46L) pryč, bílý motýlek zůstane celý */
  {
    const vk = require(path.join(DIST, 'zkusebna/vykresleni.js'));
    const udelej = (latka) => {
      const o = png.novyObraz(200, 100);
      for (let y = 0; y < 100; y++) for (let x = 0; x < 200; x++) {
        const i = (y * 200 + x) * 4;
        const c = x < 5 || x >= 195 ? [252, 252, 250] : latka;
        o.body[i] = c[0]; o.body[i + 1] = c[1]; o.body[i + 2] = c[2]; o.body[i + 3] = 255;
      }
      return o;
    };
    const krem = udelej([232, 212, 160]);
    vk.odbilOkraj(krem);
    const bily = udelej([246, 246, 244]);
    vk.odbilOkraj(bily);
    ok('bílý proužek pozadí na kraji výřezu motýlku zmizí, bílý motýlek zůstane celý',
      krem.body[(50 * 200 + 2) * 4 + 3] === 0 && krem.body[(50 * 200 + 10) * 4 + 3] === 255 && bily.body[(50 * 200 + 2) * 4 + 3] === 255);
    /* Motýlek přes pásky kšand: nad a pod ním pásky pryč */
    const sada = png.novyObraz(400, 400);
    for (let y = 0; y < 400; y++) for (let x = 0; x < 400; x++) {
      const i = (y * 400 + x) * 4;
      const pasek = (x >= 120 && x < 150) || (x >= 250 && x < 280);
      const motylek = y >= 80 && y < 160 && x >= 70 && x < 330;
      const c = motylek ? [60, 55, 45] : pasek ? [70, 30, 45] : [255, 255, 255];
      sada.body[i] = c[0]; sada.body[i + 1] = c[1]; sada.body[i + 2] = c[2]; sada.body[i + 3] = 255;
    }
    const bez = vk.bezPasku(sada);
    const bod = (x, y) => bez.body[(y * 400 + x) * 4];
    ok('sada: z fotky zůstane jen motýlek, pásky nad a pod ním jsou pozadí',
      !!bez && bod(135, 30) > 200 && bod(135, 300) > 200 && bod(200, 120) < 100 && bod(135, 120) < 100);
    /* Výřez z rámečku AI (LXS120V89, 7. 12.): pásky jdou od horní hrany výřezu po dolní, motýlek je celý uvnitř */
    const ram = png.novyObraz(300, 180);
    const okr = 20;
    for (let y = 0; y < 180; y++) for (let x = 0; x < 300; x++) {
      const i = (y * 300 + x) * 4;
      const uvnitr = y >= okr && y < 180 - okr && x >= okr && x < 300 - okr;
      const pasek = uvnitr && ((x >= 90 && x < 115) || (x >= 185 && x < 210));
      const motylek = y >= 55 && y < 125 && x >= 40 && x < 260;
      const c = motylek ? [60, 55, 45] : pasek ? [70, 30, 45] : [255, 255, 255];
      ram.body[i] = c[0]; ram.body[i + 1] = c[1]; ram.body[i + 2] = c[2]; ram.body[i + 3] = 255;
    }
    const bezR = vk.bezPasku(ram, okr);
    const bodR = (x, y) => bezR.body[(y * 300 + x) * 4];
    ok('  výřez z rámečku: pásky nad a pod motýlkem pryč, motýlek celý',
      !!bezR && bodR(100, 35) > 200 && bodR(100, 150) > 200 && bodR(150, 90) < 100 && bodR(100, 90) < 100 && bodR(50, 90) < 100);
    const bezPaskuRam = png.novyObraz(300, 180);
    for (let i = 0; i < bezPaskuRam.body.length; i += 4) { bezPaskuRam.body[i] = 255; bezPaskuRam.body[i + 1] = 255; bezPaskuRam.body[i + 2] = 255; bezPaskuRam.body[i + 3] = 255; }
    ok('  výřez bez pásků se nechá, jak je', vk.bezPasku(bezPaskuRam, okr) === null);
  }

  /* Motýlek ležící na kapesníčku (PMKV89): látka z motýlku nahoře, ne z širšího kapesníčku pod ním */
  {
    const foto = png.novyObraz(600, 600);
    for (let y = 0; y < 600; y++) for (let x = 0; x < 600; x++) {
      const i = (y * 600 + x) * 4;
      const motylek = y >= 90 && y < 300 && x >= 110 && x < 490 && !(x > 270 && x < 330 && (y < 150 || y > 240));
      const kapesnicek = y >= 260 && y < 540 && x >= 40 && x < 560;
      const tecka = ((x >> 3) + (y >> 3)) % 2 === 0;
      const c = motylek ? (tecka ? [58, 52, 44] : [92, 84, 70]) : kapesnicek ? (tecka ? [128, 28, 52] : [196, 150, 60]) : [255, 255, 255];
      foto.body[i] = c[0]; foto.body[i + 1] = c[1]; foto.body[i + 2] = c[2]; foto.body[i + 3] = 255;
    }
    const lk = lat.najdiLatku([foto], 'kravata', 'motylek', 'Hnědý pánský motýlek s bordó vzorem');
    let r = 0; let g = 0; let n = 0;
    for (let i = 0; i < lk.obraz.body.length; i += 4) { r += lk.obraz.body[i]; g += lk.obraz.body[i + 1]; n += 1; }
    r /= n; g /= n;
    ok('motýlek na kapesníčku: látka je z motýlku, ne z kapesníčku pod ním', r < 100 && Math.abs(r - g) < 20, `průměr R ${Math.round(r)} G ${Math.round(g)}`);
  }

  /* Sada s ponožkami: velká černá plocha nesmí být látka levandulové kravaty */
  const sada = png.novyObraz(600, 600);
  for (let y = 0; y < 600; y++) for (let x = 0; x < 600; x++) {
    const i = (y * 600 + x) * 4;
    const ponozky = x >= 300 && x < 560 && y >= 40 && y < 560;
    const kravata = x >= 40 && x < 250 && y >= 300 && y < 560;
    const c = ponozky ? [12, 12, 14] : kravata ? [190, 165, 222] : [255, 255, 255];
    sada.body[i] = c[0]; sada.body[i + 1] = c[1]; sada.body[i + 2] = c[2]; sada.body[i + 3] = 255;
  }
  const ls = lat.najdiLatku([sada], 'kravata', 'kravata', 'levandulově fialová kravata', { prisne: true });
  ok('sada s ponožkami: kravata podle barvy z názvu, ne ponožky', ls && /^#[b-c]/.test(ls.hex), ls && ls.hex);
  const bez = png.novyObraz(600, 600);
  bez.body.set(sada.body);
  for (let y = 300; y < 560; y++) for (let x = 40; x < 250; x++) { const i = (y * 600 + x) * 4; bez.body[i] = 12; bez.body[i + 1] = 12; bez.body[i + 2] = 14; }
  ok('  a když látka té barvy na fotce není, radši nic (kreslí se barva z názvu)',
    lat.najdiLatku([bez], 'kravata', 'kravata', 'levandulově fialová kravata', { prisne: true }) === null);
}

/*
 * Patrik (7. 12.): „nebylo by efektivnější webp? a je tam nějaký
 * mechanismus, který by smazal nepotřebné, staré…?" Vystavení posílá
 * WebP a po sobě uklidí, na co už nic neodkazuje (a je starší než den).
 */
const ulozisteZkouska = async () => {
  console.log('\núložiště kabiny: WebP a úklid');
  const os = require('os');
  const vystav = require(path.join(DIST, 'kabina/vystav.js'));
  const webp = require(path.join(DIST, 'kabina/webp.js'));
  const { setSetting } = require(path.join(DIST, 'db.js'));
  setSetting('webTextsUrl', 'https://proj.supabase.co');
  /* Klíč „nešifrovaně" jako na Linuxu bez klíčenky — safeStorage tu není */
  setSetting('webTextsKey', 'raw:' + Buffer.from('klic').toString('base64'));
  setSetting('webTextsBucket', 'web');
  setSetting('zkVystaveneOtisky', '{}');
  setSetting('zkVystavenoMinule', '[]');
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'zk-webp-'));
  const obr = png.novyObraz(8, 8);
  for (let i = 0; i < obr.body.length; i += 4) { obr.body[i] = 90; obr.body[i + 3] = 255; }
  const soubor = path.join(tmp, 'sako.png'); fs.writeFileSync(soubor, png.uloz(obr));
  const kresba = path.join(tmp, 'kresba.png'); obr.body[1] = 7; fs.writeFileSync(kresba, png.uloz(obr));
  let prevodu = 0;
  webp.nastavKoder(async (data) => { prevodu += 1; return Buffer.concat([Buffer.from('RIFF\0\0\0\0WEBPVP8 '), data.subarray(0, 4)]); });
  const nahrane = new Map(); let smazane = [];
  const den = 24 * 3600 * 1000;
  const stare = new Date(Date.now() - 2 * den).toISOString(); const cerstve = new Date().toISOString();
  const puvodni = global.fetch;
  global.fetch = async (url, init = {}) => {
    const u = String(url);
    const odpoved = (data) => ({ ok: true, status: 200, json: async () => data, text: async () => JSON.stringify(data) });
    if (u.includes('/object/list/')) {
      const { prefix } = JSON.parse(init.body);
      if (prefix === 'kabina/vrstvy/') return odpoved([{ name: 'p1', id: null }]);
      if (prefix === 'kabina/vrstvy/p1/') return odpoved([
        { name: 'sako-stare.aaaa.png', id: '1', updated_at: stare },
        { name: 'sako-cerstve.bbbb.png', id: '2', updated_at: cerstve },
        ...[...nahrane.keys()].filter(k => k.startsWith('kabina/vrstvy/p1/')).map((k, i) => ({ name: k.slice(17), id: 'n' + i, updated_at: stare }))
      ]);
      return odpoved([]);
    }
    if (init.method === 'DELETE') { smazane = JSON.parse(init.body).prefixes; return odpoved([]); }
    if (init.method === 'POST') {
      const cesta = decodeURIComponent(u.split('/storage/v1/object/web/')[1] || '');
      nahrane.set(cesta, init.headers['Content-Type']);
      return odpoved({});
    }
    return odpoved({});
  };
  try {
    const postav = (adresa, vzorek, vykresleni) => ({
      vrstvy: [{ url: adresa({ postava: 'p1', typ: 'sako', varianta: 'x', soubor, kov: '' }) }],
      produkty: [{ vzorek: vzorek('data:image/png;base64,' + png.uloz(obr).toString('base64'), 'K1'), kresba: vykresleni(kresba, 'p1/K1') }]
    });
    const v = await vystav.vystavKabinu(postav, { slozkaWebp: path.join(tmp, 'webp') });
    const obrazky = [...nahrane.entries()].filter(([k]) => /\/(vrstvy|vzorky|vykresleni)\//.test(k));
    ok('obrázky kabiny jdou na web jako WebP (přípona i typ)',
      v.webp && obrazky.length === 3 && obrazky.every(([k, typ]) => k.endsWith('.webp') && typ === 'image/webp'),
      JSON.stringify(obrazky));
    ok('  starý soubor, na který nic neodkazuje, se smaže; den starý ne, nový seznam taky ne',
      v.smazanych === 1 && smazane.length === 1 && smazane[0] === 'kabina/vrstvy/p1/sako-stare.aaaa.png', JSON.stringify(smazane));
    const pred = prevodu;
    nahrane.clear();
    await vystav.vystavKabinu(postav, { slozkaWebp: path.join(tmp, 'webp') });
    ok('  podruhé se nic nenahrává ani nepřevádí znovu', prevodu === pred && ![...nahrane.keys()].some(k => /\.(webp|png)$/.test(k)),
      `převodů ${prevodu - pred}, nahráno ${[...nahrane.keys()].join(', ')}`);
    smazane = [];
    const u = await vystav.uklidKbeliku(new Set());
    ok('  soubory předchozího vystavení úklid nechá (zákazník může mít kabinu otevřenou)',
      !u.cesty.some(c => c.endsWith('.webp')), JSON.stringify(u.cesty));
    webp.nastavKoder(async () => null);
    fs.rmSync(path.join(tmp, 'webp'), { recursive: true, force: true });
    nahrane.clear(); setSetting('zkVystaveneOtisky', '{}');
    await vystav.vystavKabinu(postav, { slozkaWebp: path.join(tmp, 'webp'), bezUklidu: true });
    ok('  když převod nevyjde, nahraje se PNG (obrázek se pozná podle obsahu)',
      [...nahrane.entries()].filter(([k]) => k.includes('/vrstvy/')).every(([, typ]) => typ === 'image/png'));
  } finally {
    global.fetch = puvodni;
    webp.nastavKoder(null);
    fs.rmSync(tmp, { recursive: true, force: true });
  }
};

/*
 * Patrik (7. 12.): „načte se to do jiného počítače, když aplikaci spustím
 * na jiném?" Synchronizace přes soukromý kbelík: druhý Mac se tu hraje
 * přepisováním stavu v úložišti.
 */
const synchronizaceZkouska = async () => {
  console.log('\nsynchronizace kabiny mezi počítači');
  const os = require('os');
  const zlib = require('zlib');
  const electron = require('electron');
  const { setSetting, getDb } = require(path.join(DIST, 'db.js'));
  const sync = require(path.join(DIST, 'zkusebna/synchronizace.js'));
  const store = require(path.join(DIST, 'zkusebna/store.js'));
  setSetting('webTextsUrl', 'https://proj.supabase.co');
  setSetting('webTextsKey', 'raw:' + Buffer.from('klic').toString('base64'));
  const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'zk-sync-'));
  const puvodniCesta = electron.app.getPath;
  electron.app.getPath = () => tmp;
  const koren = store.zkDir();
  const objekty = new Map();
  let stazeniStavu = 0;
  const puvodni = global.fetch;
  global.fetch = async (url, init = {}) => {
    const u = String(url).split('?')[0];
    const odpoved = (status, data) => ({ ok: status < 300, status, json: async () => JSON.parse(data.toString()), text: async () => String(data),
      arrayBuffer: async () => { const b = Buffer.from(data); return b.buffer.slice(b.byteOffset, b.byteOffset + b.length); } });
    if (u.endsWith('/storage/v1/bucket')) return odpoved(200, '{}');
    if (u.includes('/object/list/')) {
      const { prefix } = JSON.parse(init.body);
      const jmena = new Map();
      for (const k of objekty.keys()) if (k.startsWith(prefix)) { const zbytek = k.slice(prefix.length); const i = zbytek.indexOf('/'); jmena.set(i < 0 ? zbytek : zbytek.slice(0, i), i < 0); }
      return odpoved(200, JSON.stringify([...jmena].map(([name, soubor]) => soubor ? { name, id: name, updated_at: '2020-01-01T00:00:00Z' } : { name, id: null })));
    }
    const cesta = decodeURIComponent(u.split('/storage/v1/object/kabina-prace/')[1] || '');
    if (init.method === 'DELETE') { for (const k of JSON.parse(init.body).prefixes) objekty.delete(k); return odpoved(200, '[]'); }
    if (init.method === 'POST') { objekty.set(cesta, Buffer.from(init.body)); return odpoved(200, '{}'); }
    if (cesta === 'stav.json.gz') stazeniStavu += 1;
    return objekty.has(cesta) ? odpoved(200, objekty.get(cesta)) : odpoved(404, 'not found');
  };
  const vzdaleny = () => JSON.parse(zlib.gunzipSync(objekty.get('stav.json.gz')).toString());
  const zapisVzdaleny = (stav) => {
    stav.kdy = new Date(Date.now() + 1000).toISOString();
    objekty.set('stav.json.gz', zlib.gzipSync(Buffer.from(JSON.stringify(stav))));
    objekty.set('kdy.json', Buffer.from(JSON.stringify({ kdy: stav.kdy, zarizeni: 'jiny', nazev: 'MacBook' })));
  };
  const poznamka = (kod) => (getDb().prepare('SELECT text FROM zk_poznamky WHERE kod = ?').get(kod) || {}).text;
  const sha = (b) => require('crypto').createHash('sha1').update(b).digest('hex');
  try {
    /* Mac A: první synchronizace */
    getDb().prepare("INSERT OR REPLACE INTO zk_poznamky (kod, text, kdy) VALUES ('SYNC1', 'tady', '2026-12-07T10:00:00Z')").run();
    const kresba = path.join(koren, 'p1', 'vykresleni', 'X.png');
    fs.mkdirSync(path.dirname(kresba), { recursive: true }); fs.writeFileSync(kresba, 'obrazek X');
    fs.mkdirSync(path.join(koren, 'fotky'), { recursive: true }); fs.writeFileSync(path.join(koren, 'fotky', 'cache'), 'mezipamet');
    getDb().prepare("INSERT OR REPLACE INTO zk_vykresleni (kod, dil, postava, soubor, stav, kdy) VALUES ('SYNC1', -1, 'p1', ?, 'hotovo', '2026-12-07T10:00:00Z')").run(kresba);
    await sync.synchronizuj();
    const v1 = vzdaleny();
    ok('první synchronizace pošle řádky i obrázky (bez mezipaměti fotek)',
      !!v1.radky['zk_poznamky|SYNC1'] && v1.soubory['p1/vykresleni/X.png'] && objekty.has('soubory/' + sha('obrazek X').slice(0, 2) + '/' + sha('obrazek X'))
        && !Object.keys(v1.soubory).some(k => k.startsWith('fotky/')));
    ok('  cesta k souboru je v úložišti relativní (na druhém Macu je jinde)',
      JSON.parse(v1.radky['zk_vykresleni|SYNC1|-1|p1']).soubor === '@zk/p1/vykresleni/X.png');

    /* Mac B mezitím: nová poznámka a nový obrázek; tady se změní SYNC1 */
    const v2 = vzdaleny();
    v2.radky['zk_poznamky|SYNC2'] = JSON.stringify({ kdy: '2026-12-07T11:00:00Z', kod: 'SYNC2', text: 'z MacBooku' });
    objekty.set('soubory/' + sha('obrazek Y').slice(0, 2) + '/' + sha('obrazek Y'), Buffer.from('obrazek Y'));
    v2.soubory['p1/vykresleni/Y.png'] = { sha: sha('obrazek Y'), kdy: Date.now() };
    zapisVzdaleny(v2);
    getDb().prepare("UPDATE zk_poznamky SET text = 'tady znovu', kdy = '2026-12-07T12:00:00Z' WHERE kod = 'SYNC1'").run();
    const r2 = await sync.synchronizuj();
    ok('změny z druhého Macu dorazí (řádek i obrázek), místní změna zůstane a odejde',
      poznamka('SYNC2') === 'z MacBooku' && fs.readFileSync(path.join(koren, 'p1', 'vykresleni', 'Y.png'), 'utf8') === 'obrazek Y'
        && poznamka('SYNC1') === 'tady znovu' && JSON.parse(vzdaleny().radky['zk_poznamky|SYNC1']).text === 'tady znovu',
      JSON.stringify(r2));

    /* Obě strany změní totéž: vyhraje novější */
    const v3 = vzdaleny();
    v3.radky['zk_poznamky|SYNC1'] = JSON.stringify({ kdy: '2026-12-07T09:00:00Z', kod: 'SYNC1', text: 'starší jinde' });
    v3.radky['zk_poznamky|SYNC2'] = JSON.stringify({ kdy: '2026-12-07T15:00:00Z', kod: 'SYNC2', text: 'novější jinde' });
    zapisVzdaleny(v3);
    getDb().prepare("UPDATE zk_poznamky SET text = 'novější tady', kdy = '2026-12-07T13:00:00Z' WHERE kod = 'SYNC1'").run();
    getDb().prepare("UPDATE zk_poznamky SET text = 'starší tady', kdy = '2026-12-07T14:00:00Z' WHERE kod = 'SYNC2'").run();
    await sync.synchronizuj();
    ok('  změna na obou stranách: vyhraje novější', poznamka('SYNC1') === 'novější tady' && poznamka('SYNC2') === 'novější jinde',
      `${poznamka('SYNC1')} · ${poznamka('SYNC2')}`);

    /* Nic nového: stav se ani nestahuje */
    const pred = stazeniStavu;
    const r4 = await sync.synchronizuj();
    ok('  bez změn se jen porovná malé razítko', r4.bezZmen && stazeniStavu === pred);

    /* Smazání na druhém Macu */
    const v5 = vzdaleny();
    delete v5.radky['zk_poznamky|SYNC2'];
    delete v5.soubory['p1/vykresleni/Y.png'];
    zapisVzdaleny(v5);
    await sync.synchronizuj();
    ok('  smazané na druhém Macu zmizí i tady (řádek i obrázek)',
      poznamka('SYNC2') === undefined && !fs.existsSync(path.join(koren, 'p1', 'vykresleni', 'Y.png')));

    /*
     * Dlouhé hodnoty (látky jako data: obrázky) jdou do vlastních souborů
     * (Patrik, 20. 12.: „stav.json.gz … 413 Payload too large").
     */
    const dlouhy = 'data:image/png;base64,' + 'A'.repeat(20000);
    getDb().prepare("INSERT OR REPLACE INTO zk_poznamky (kod, text, kdy) VALUES ('SYNC3', ?, '2026-12-07T16:00:00Z')").run(dlouhy);
    await sync.synchronizuj();
    const v6 = vzdaleny();
    const radek6 = v6.radky['zk_poznamky|SYNC3'];
    const odk = JSON.parse(radek6).text;
    ok('dlouhá hodnota řádku jde do vlastního souboru, ve stavu jen odkaz',
      radek6.length < 300 && /^@obsah\/[0-9a-f]{40}$/.test(odk) && objekty.get('obsah/' + odk.slice(7, 9) + '/' + odk.slice(7))?.toString() === dlouhy,
      radek6.slice(0, 120));
    /* Druhý Mac pošle jinou dlouhou hodnotu odkazem */
    const jina = 'data:image/png;base64,' + 'B'.repeat(9000);
    objekty.set('obsah/' + sha(jina).slice(0, 2) + '/' + sha(jina), Buffer.from(jina));
    const v7 = vzdaleny();
    v7.radky['zk_poznamky|SYNC4'] = JSON.stringify({ kdy: '2026-12-07T17:00:00Z', kod: 'SYNC4', text: '@obsah/' + sha(jina) });
    zapisVzdaleny(v7);
    await sync.synchronizuj();
    ok('  dlouhá hodnota z druhého Macu se stáhne celá', poznamka('SYNC4') === jina);
    /* Úložiště ze starší verze (dlouhé hodnoty přímo v řádku) se přečte a převede */
    const v8 = vzdaleny();
    v8.verze = 1;
    const stara = 'data:image/png;base64,' + 'C'.repeat(7000);
    v8.radky['zk_poznamky|SYNC5'] = JSON.stringify({ kdy: '2026-12-07T18:00:00Z', kod: 'SYNC5', text: stara });
    v8.radky['zk_poznamky|SYNC4'] = JSON.stringify({ kdy: '2026-12-07T17:00:00Z', kod: 'SYNC4', text: jina });
    zapisVzdaleny(v8);
    await sync.synchronizuj();
    const v9 = vzdaleny();
    ok('  stav ze starší verze se přečte a zapíše po novu (odkazy, soubory nahrané)',
      poznamka('SYNC5') === stara && v9.verze === 2 && JSON.parse(v9.radky['zk_poznamky|SYNC5']).text === '@obsah/' + sha(stara)
        && objekty.has('obsah/' + sha(stara).slice(0, 2) + '/' + sha(stara)) && Object.values(v9.radky).every(r => !r.includes('CCCCCCCC')),
      `${poznamka('SYNC5') === stara} · verze ${v9.verze} · ${String(v9.radky['zk_poznamky|SYNC5']).slice(0, 90)} · ${objekty.has('obsah/' + sha(stara).slice(0, 2) + '/' + sha(stara))}`);

    /* Sloučení: smazání proti změně — změna vyhraje */
    const m = sync.slouc({ a: 'zmena' }, {}, { a: 'puvodni' }, (x, y) => x === y, () => null);
    ok('  smazání proti změně: změna zůstane', m.a === 'zmena');
  } finally {
    global.fetch = puvodni;
    electron.app.getPath = puvodniCesta;
    for (const k of ['SYNC1', 'SYNC2', 'SYNC3', 'SYNC4', 'SYNC5']) getDb().prepare('DELETE FROM zk_poznamky WHERE kod = ?').run(k);
    getDb().prepare("DELETE FROM zk_vykresleni WHERE kod = 'SYNC1'").run();
    fs.rmSync(tmp, { recursive: true, force: true });
  }
};

/* ---------- sada motýlek + kapesníček ze stejné látky (18. 12.) ---------- */
const sadaZkouska = () => {
  console.log('\nsada motýlek + kapesníček ze stejné látky');
  const vyk = require(path.join(DIST, 'zkusebna/vykresleni.js'));
  const { novyObraz } = require(path.join(DIST, 'zkusebna/png.js'));
  /*
   * Fotka jako PMKVB: bílé pozadí, dole složený kapesníček (široký obdélník),
   * na něm motýlek ze STEJNÉ látky — horní hrana motýlku s uzlíkem je proti
   * pozadí, spodní splývá s kapesníčkem. Látka: tmavá s jemným vzorem.
   */
  const W = 600; const H = 420;
  const f = novyObraz(W, H);
  const latka = (x, y) => ((x >> 3) + (y >> 3)) % 2 ? [70, 30, 50] : [55, 22, 40];
  const motylek = (x, y) => {
    /* Motýlek 400 × 200 na středu (300, 190): křídla s uzlíkem, zářez nahoře i dole */
    const dx = Math.abs(x - 300); const dy = Math.abs(y - 190);
    if (dx > 200) return false;
    const vyskaPul = dx < 30 ? 55 : 55 + (dx - 30) * 0.3;
    return dy <= Math.min(100, vyskaPul);
  };
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const i = (y * W + x) * 4;
    const kap = x >= 60 && x < 540 && y >= 230 && y < 400;
    const mot = motylek(x, y);
    const c = mot || kap ? latka(x, y) : [255, 255, 255];
    f.body[i] = c[0]; f.body[i + 1] = c[1]; f.body[i + 2] = c[2]; f.body[i + 3] = 255;
  }
  const r = vyk.rozdelSadu(f, 0.5);
  ok('motýlek ležící na kapesníčku stejné látky se od něj oddělí', !!r && r.strana === 'nahore', r ? r.strana : 'nic');
  if (r) {
    /* V očištěné fotce: motýlek celý, kapesníček pryč (na pozadí) */
    const bod = (o, x, y) => o.body[(y * W + x) * 4];
    ok('  křídlo motýlku zůstane (i spodní část, která leží na kapesníčku)', bod(r.motylek, 150, 250) < 120 && bod(r.motylek, 450, 250) < 120,
      `${bod(r.motylek, 150, 250)} ${bod(r.motylek, 450, 250)}`);
    ok('  kapesníček pod motýlkem zmizí', bod(r.motylek, 80, 380) > 240 && bod(r.motylek, 300, 390) > 240);
    ok('  maska kapesníčku pokrývá jeho spodní pruh', r.kapesnicek[385 * W + 100] > 0 && r.kapesnicek[100 * W + 300] === 0);
  }
  /*
   * PMKVB (18. 12.): motýlek je nižší, než říká šablona, a pod uzlíkem je
   * mezi ním a kapesníčkem bílá mezera. Spodek se dřív zrcadlil podle
   * šablony — sahal přes mezeru na kapesníček a pod uzlíkem zůstal bílý
   * proužek s tmavou čárou. Teď se výška vezme ze spodku uzlíku.
   */
  {
    const nizky = (x, y) => {
      const dx = Math.abs(x - 300); const dy = Math.abs(y - 190);
      if (dx > 200) return false;
      return dy <= (dx < 30 ? 40 : 40 + (dx - 30) * 0.25);
    };
    const g = novyObraz(W, H);
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const i = (y * W + x) * 4;
      const kap = x >= 60 && x < 540 && y >= 236 && y < 400;
      const c = nizky(x, y) || kap ? latka(x, y) : [255, 255, 255];
      g.body[i] = c[0]; g.body[i + 1] = c[1]; g.body[i + 2] = c[2]; g.body[i + 3] = 255;
    }
    const r2 = vyk.rozdelSadu(g, 0.5);
    const bod = (o, x, y) => o.body[(y * W + x) * 4];
    ok('nižší motýlek s mezerou pod uzlíkem: rozdělí se', !!r2 && r2.strana === 'nahore', r2 ? r2.strana : 'nic');
    if (r2) {
      ok('  pod křídlem nezůstane kus kapesníčku (výška podle uzlíku, ne podle šablony)', bod(r2.motylek, 150, 285) > 240 && bod(r2.motylek, 450, 285) > 240,
        `${bod(r2.motylek, 150, 285)} ${bod(r2.motylek, 450, 285)}`);
      ok('  pod uzlíkem ani horní hrana kapesníčku', bod(r2.motylek, 300, 238) > 240 && bod(r2.motylek, 300, 245) > 240);
      ok('  spodek křídel zůstane', bod(r2.motylek, 150, 250) < 120 && bod(r2.motylek, 450, 250) < 120, `${bod(r2.motylek, 150, 250)}`);
    }
  }

  /*
   * PMKVBM (19. 12.): bílý motýlek na bílém kapesníčku na čistě bílém
   * pozadí. Látka je kolem 220, pozadí 255 — zaplavení podle barvy kraje
   * přelilo celý motýlek; teď se pozadí bere jen jako body ≥ 250.
   */
  {
    const g = novyObraz(W, H);
    const bila = (x, y) => ((x >> 4) + (y >> 4)) % 2 ? [224, 228, 232] : [214, 219, 224];
    for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
      const i = (y * W + x) * 4;
      const kap = x >= 60 && x < 540 && y >= 230 && y < 400;
      const c = motylek(x, y) || kap ? bila(x, y) : [255, 255, 255];
      g.body[i] = c[0]; g.body[i + 1] = c[1]; g.body[i + 2] = c[2]; g.body[i + 3] = 255;
    }
    const r3 = vyk.rozdelSadu(g, 0.5);
    ok('bílý motýlek na bílém kapesníčku (čistě bílé pozadí) se rozdělí', !!r3 && r3.strana === 'nahore', r3 ? r3.strana : 'nic');
    if (r3) {
      const p = (x, y) => [...r3.motylek.body.slice((y * W + x) * 4, (y * W + x) * 4 + 3)];
      ok('  a vrátí se na podkladu, od kterého se dá vyříznout (ne bílém)', JSON.stringify(r3.pozadi) !== '[255,255,255]' && JSON.stringify(p(80, 380)) === JSON.stringify(r3.pozadi), JSON.stringify(r3.pozadi));
      ok('  křídlo zůstane', p(150, 190)[0] > 200 && p(150, 190)[1] > 200, JSON.stringify(p(150, 190)));
    }
    const m = new Uint8Array(100 * 100);
    for (let y = 20; y < 60; y++) for (let x = 10; x < 90; x++) m[y * 100 + x] = 255;
    const c = vyk.nejvetsiCtverec(m, 100, 100, 100);
    ok('největší čtverec v masce', !!c && c.s === 40 && c.y === 20, JSON.stringify(c));
  }

  /* Čistý motýlek bez kapesníčku: rozdělení není potřeba (obyčejný výřez) */
  const sam = novyObraz(W, H);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
    const i = (y * W + x) * 4; const c = motylek(x, y) ? latka(x, y) : [255, 255, 255];
    sam.body[i] = c[0]; sam.body[i + 1] = c[1]; sam.body[i + 2] = c[2]; sam.body[i + 3] = 255;
  }
  ok('samotný motýlek se nerozděluje (žádný kapesníček)', vyk.rozdelSadu(sam, 0.5) === null);

  /* Světlo na látce se vzorem: osvětlená plocha nezšedne */
  const syt = c => Math.max(...c) - Math.min(...c);
  const tmavaFialova = [70, 30, 50];
  const hard = tmavaFialova.map(c => zk.hardLight(c, 160));
  const latkove = tmavaFialova.map(c => vyk.svetloLatky(c, 160));
  ok('osvětlená plocha kapesníčku si drží barvu (hardLight ji vybělil do šedi)', syt(latkove) > syt(hard) + 8 && latkove[0] < hard[0],
    `${latkove} × ${hard}`);
  ok('  šedá 128 dá přesně barvu látky', vyk.svetloLatky(70, 128) === 70 && vyk.svetloLatky(200, 128) === 200);

  /* Stín pod motýlkem: pod spodní hranou přibude poloprůhledný tmavý lem */
  const kus = novyObraz(100, 80);
  for (let y = 20; y < 50; y++) for (let x = 20; x < 80; x++) { const i = (y * 100 + x) * 4; kus.body[i] = 200; kus.body[i + 1] = 40; kus.body[i + 2] = 40; kus.body[i + 3] = 255; }
  const se = vyk.stinPodKusem(kus);
  const pod = se.body[(52 * 100 + 50) * 4 + 3]; const nad = se.body[(16 * 100 + 50) * 4 + 3];
  ok('pod motýlkem je měkký stín, nad ním skoro žádný', pod > 20 && pod < 140 && nad < pod, `pod ${pod}, nad ${nad}`);
  ok('  motýlek sám se nezmění', se.body[(30 * 100 + 50) * 4] === 200 && se.body[(30 * 100 + 50) * 4 + 3] === 255);
};

try { sadaZkouska(); } catch (e) { failed += 1; console.log('  ✗ sada spadla:', e && e.stack || e); }

aiZkouska().catch(e => { failed += 1; console.log('  ✗ rozpoznání spadlo:', e && e.stack || e); })
  .then(() => revizeZkouska()).catch(e => { failed += 1; console.log('  ✗ revize spadla:', e && e.stack || e); })
  .then(() => vykresleniZkouska()).catch(e => { failed += 1; console.log('  ✗ vykreslení spadlo:', e && e.stack || e); })
  .then(() => realistickeZkouska()).catch(e => { failed += 1; console.log('  ✗ realistické šablony spadly:', e && e.stack || e); })
  .then(() => meritkoZkouska()).catch(e => { failed += 1; console.log('  ✗ měřítko vzoru spadlo:', e && e.stack || e); })
  .then(() => ulozisteZkouska()).catch(e => { failed += 1; console.log('  ✗ úložiště spadlo:', e && e.stack || e); })
  .then(() => synchronizaceZkouska()).catch(e => { failed += 1; console.log('  ✗ synchronizace spadla:', e && e.stack || e); }).then(() => {
  console.log(failed ? `\n✗ ${failed} chyb` : '\n✓ zkušební kabina sedí');
  process.exit(failed ? 1 : 0);
});
