import { Obraz, novyObraz } from './png';
import { hardLight, barvaPodMapu } from '../../shared/zkusebna';

/**
 * Výpočty nad body obrázku — čistě, bez Electronu a bez sítě.
 *
 * ## K čemu to je
 *
 * Vrstvy pro kabinu nevznikají tak, že by model nakreslil „sako na
 * průhledném pozadí". To by nikdy nesedlo na postavu: rukáv by končil
 * jinde než ruka. Místo toho se **ta samá postava postupně dooblékává** a
 * každá vrstva se spočítá jako **rozdíl mezi dvěma kroky**:
 *
 *   1. postava → 2. v košili → 3. v košili a vestě → 4. ještě v saku
 *
 * Co se mezi krokem 3 a 4 změnilo, je přesně sako — a je na svém místě na
 * bod přesně, protože je to pořád tentýž obrázek. Tahle cesta má jediný
 * háček: model obrázek mezi kroky nepatrně posune nebo překreslí něco, co
 * nemá. Proto se každý krok nejdřív **zarovná** podle hlavy a výsledek se
 * **změří** — maska, která zabírá půlku plátna nebo leží u nohou, když má
 * být sako, se pozná sama a nabídne se k přegenerování.
 */

/** Světlost bodu podle oka. Stejné váhy jako v prohlížeči. */
export function svetlostBodu(r: number, g: number, b: number): number {
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

/* --------------------------------------------------------------- zarovnání */

export interface Posun { dx: number; dy: number; chyba: number }

/**
 * O kolik se druhý obrázek posunul proti prvnímu.
 *
 * Měří se **na kusu, který se neměl měnit** — u oblékání hlava. Prohledá
 * se jen malé okolí: větší posun už není posun, ale jiný obrázek, a ten
 * se má zahodit, ne lepit.
 */
export function zarovnej(
  a: Obraz,
  b: Obraz,
  oblast: { x: number; y: number; w: number; h: number },
  rozsah = 6
): Posun {
  /*
   * Dvojí hledání: nejdřív nahrubo po třech bodech přes celý rozsah,
   * pak najemno bod po bodu kolem nalezeného posunu.
   *
   * Jedním průchodem to nejde. Po třech bodech se posun o jeden bod
   * **nedá poznat** — vzorky padnou doprostřed a vyjde táž chyba pro
   * posun o jedna i o tři. Zrovna ten jeden bod ale dělá ve vrstvě
   * tenký obrys postavy. Bod po bodu přes celý rozsah by zase bylo
   * stotřicetkrát tolik počítání, a to u každé z dvaadvaceti vrstev.
   */
  const nahrubo = hledejPosun(a, b, oblast, -rozsah, rozsah, -rozsah, rozsah, 3);
  return hledejPosun(
    a, b, oblast,
    nahrubo.dx - 2, nahrubo.dx + 2,
    nahrubo.dy - 2, nahrubo.dy + 2,
    1
  );
}

function hledejPosun(
  a: Obraz,
  b: Obraz,
  oblast: { x: number; y: number; w: number; h: number },
  odX: number, doX: number,
  odY: number, doY: number,
  krok: number
): Posun {
  let nej: Posun = { dx: 0, dy: 0, chyba: Number.POSITIVE_INFINITY };
  for (let dy = odY; dy <= doY; dy++) {
    for (let dx = odX; dx <= doX; dx++) {
      let soucet = 0;
      let kusu = 0;
      for (let y = oblast.y; y < oblast.y + oblast.h; y += krok) {
        const yb = y + dy;
        if (yb < 0 || yb >= b.vyska) continue;
        for (let x = oblast.x; x < oblast.x + oblast.w; x += krok) {
          const xb = x + dx;
          if (xb < 0 || xb >= b.sirka) continue;
          const ia = (y * a.sirka + x) * 4;
          const ib = (yb * b.sirka + xb) * 4;
          soucet += Math.abs(a.body[ia] - b.body[ib])
            + Math.abs(a.body[ia + 1] - b.body[ib + 1])
            + Math.abs(a.body[ia + 2] - b.body[ib + 2])
            + Math.abs(a.body[ia + 3] - b.body[ib + 3]);
          kusu += 1;
        }
      }
      if (!kusu) continue;
      const chyba = soucet / kusu;
      /*
       * Na shodu se posun **nemění**. Kotva může být skoro jednolitá —
       * hladké tričko, klidné pozadí — a pak sedí každý posun stejně
       * dobře. Dřív vyhrál ten, na který se narazilo první, tedy kraj
       * rozsahu: na zkoušce vyšel posun o šest bodů při nulové chybě a
       * celá postava se tím odnesla stranou. Z rozdílu dvou kroků byl
       * pak obrys postavy místo kusu látky — ten „duch".
       *
       * Proto se bere menší posun, dokud je rozdíl v chybě v šumu
       * (půl stupně jasu na bod, nebo pět procent). Když se obrázek
       * opravdu posunul, je rozdíl v chybě o řády větší a vyhraje.
       */
      const sum = Math.max(0.5, chyba * 0.05);
      const bliz = Math.abs(dx) + Math.abs(dy) < Math.abs(nej.dx) + Math.abs(nej.dy);
      if (chyba < nej.chyba - sum || (bliz && chyba < nej.chyba + sum)) nej = { dx, dy, chyba };
    }
  }
  return nej.chyba === Number.POSITIVE_INFINITY ? { dx: 0, dy: 0, chyba: 0 } : nej;
}



/* ---------------------------------------------------------- výřezy */

export interface Obdelnik { x: number; y: number; w: number; h: number }

/** Kus obrázku jako samostatný obrázek. */
export function vyrizniObdelnik(obraz: Obraz, kde: Obdelnik): Obraz {
  const out = novyObraz(kde.w, kde.h);
  for (let y = 0; y < kde.h; y++) {
    const zy = kde.y + y;
    if (zy < 0 || zy >= obraz.vyska) continue;
    for (let x = 0; x < kde.w; x++) {
      const zx = kde.x + x;
      if (zx < 0 || zx >= obraz.sirka) continue;
      const zi = (zy * obraz.sirka + zx) * 4;
      const ci = (y * kde.w + x) * 4;
      out.body[ci] = obraz.body[zi];
      out.body[ci + 1] = obraz.body[zi + 1];
      out.body[ci + 2] = obraz.body[zi + 2];
      out.body[ci + 3] = obraz.body[zi + 3];
    }
  }
  return out;
}

/**
 * Vloží upravený výřez zpátky do celého obrázku.
 *
 * Mimo výřez zůstane původní obrázek **bod po bodu**. Tím se celá otázka
 * „nepřekreslil model i něco jiného?" scvrkne na jediný výřez — mimo něj
 * to není možné.
 */
export function vlozObdelnik(zaklad: Obraz, kus: Obraz, kde: Obdelnik): Obraz {
  const out = novyObraz(zaklad.sirka, zaklad.vyska);
  out.body.set(zaklad.body);
  for (let y = 0; y < kus.vyska; y++) {
    const cy = kde.y + y;
    if (cy < 0 || cy >= zaklad.vyska) continue;
    for (let x = 0; x < kus.sirka; x++) {
      const cx = kde.x + x;
      if (cx < 0 || cx >= zaklad.sirka) continue;
      const ci = (cy * zaklad.sirka + cx) * 4;
      const zi = (y * kus.sirka + x) * 4;
      out.body[ci] = kus.body[zi];
      out.body[ci + 1] = kus.body[zi + 1];
      out.body[ci + 2] = kus.body[zi + 2];
      out.body[ci + 3] = kus.body[zi + 3];
    }
  }
  return out;
}

/* ------------------------------------------------- srovnání dvou kroků */

/**
 * Srovná celkový tón nového kroku podle toho starého.
 *
 * ## Proč to vůbec je
 *
 * Model obrázek nevrací beze změny ani tam, kam neměl sáhnout: celek
 * vyjde o kousek světlejší nebo teplejší. Člověk to nepozná, ale rozdíl
 * dvou kroků ano — a pak se jako „kus látky" označí celá postava.
 * Přesně takhle vyšly krátké vlasy na 23 % postavy místo tří procent.
 *
 * ## Jak se to měří
 *
 * Posun se bere **mimo pruh**, kde se kreslit nemělo, takže ho nemůže
 * zkreslit samotný kus látky. Z rozdílů se bere medián, ne průměr:
 * průměr by utáhlo pár bodů, kde se opravdu něco změnilo.
 */
export function srovnejTon(
  pred: Obraz,
  po: Obraz,
  pruh: { od: number; do: number },
  /*
   * Kde se smí odečítat. Při práci s výřezem jsou totiž body mimo něj
   * shodné z principu — kdyby se počítaly, medián by vyšel nula a
   * srovnání by se nikdy neprovedlo.
   */
  oblast?: Obdelnik
): Obraz {
  const vzorky: number[][] = [[], [], []];
  const odY = oblast ? Math.max(0, oblast.y) : 0;
  const doY = oblast ? Math.min(pred.vyska, oblast.y + oblast.h) : pred.vyska;
  const odX = oblast ? Math.max(0, oblast.x) : 0;
  const doX = oblast ? Math.min(pred.sirka, oblast.x + oblast.w) : pred.sirka;
  for (let y = odY; y < doY; y++) {
    if (y >= pruh.od && y <= pruh.do) continue;
    for (let x = odX; x < doX; x += 2) {
      const i = (y * pred.sirka + x) * 4;
      /* Průhledné pozadí nic neříká — počítá se jen tam, kde je postava */
      if (pred.body[i + 3] < 200 || po.body[i + 3] < 200) continue;
      for (let k = 0; k < 3; k++) vzorky[k].push(po.body[i + k] - pred.body[i + k]);
    }
  }
  const posun = vzorky.map(one => {
    if (one.length < 64) return 0;
    const serazene = one.slice().sort((a, b) => a - b);
    return serazene[Math.floor(serazene.length / 2)];
  });
  if (posun.every(one => one === 0)) return po;

  const out = novyObraz(po.sirka, po.vyska);
  for (let i = 0; i < po.body.length; i += 4) {
    for (let k = 0; k < 3; k++) {
      out.body[i + k] = Math.max(0, Math.min(255, po.body[i + k] - posun[k]));
    }
    out.body[i + 3] = po.body[i + 3];
  }
  return out;
}

/**
 * Maska bodů, které mají zadanou barvu — bez ohledu na to, jak jsou
 * tmavé nebo světlé.
 *
 * ## Proč se vrstva bere podle barvy, a ne jako rozdíl dvou obrázků
 *
 * Model nevrací „tentýž obrázek a navíc kravatu". Vrací **nový
 * obrázek**, který je tomu starému podobný. Obličej překreslí o kousek
 * jinak, světlo posune o stupeň, celek odnese o dva body. Když se
 * z dvou takových obrázků počítal rozdíl, byla v něm vedle kravaty
 * i ozvěna všeho ostatního — ve vrstvě s vlasy visel duch obličeje a
 * nedalo se to spravit žádným prahem, protože duch kolem očí a úst je
 * silnější než hranice vlasů.
 *
 * Proto se kus kreslí ve **výrazné barvě, která nikde jinde na obrázku
 * není** (sytá purpurová: ani pleť, ani šedé tričko, ani pozadí ji
 * nemají), a vrstva jsou prostě body té barvy. Překreslený obličej
 * purpurový není, takže se do vrstvy nedostane — ne proto, že by ho
 * zahodil práh, ale protože tam nepatří.
 *
 * Záhyby a stíny zůstanou: látka je purpurová světlá i tmavá, mění se
 * jas, ne odstín. Jas je přesně to, co se z vrstvy ukládá.
 */
export function maskaBarvy(
  obraz: Obraz,
  barva: { r: number; g: number; b: number },
  /** Oč se smí odstín lišit, ve stupních barevného kruhu. */
  tolerance = 32,
  /** Nejmenší sytost (díl jasu). Ve stínu záhybu je látka tmavší a méně sytá. */
  minSytost = 0.45,
  minJas = 40
): Uint8Array {
  const cil = odstin(barva.r, barva.g, barva.b);
  const maska = new Uint8Array(obraz.sirka * obraz.vyska);
  for (let i = 0; i < maska.length; i++) {
    const k = i * 4;
    if (obraz.body[k + 3] < 128) continue;
    const r = obraz.body[k];
    const g = obraz.body[k + 1];
    const b = obraz.body[k + 2];
    const max = Math.max(r, g, b);
    const min = Math.min(r, g, b);
    /*
     * Sytost a jas musí být aspoň nějaké. Skoro černý nebo skoro bílý
     * bod odstín nemá — a odlesk na látce je právě takový, ten se
     * dolije až zavřením děr.
     */
    if (max < minJas || max - min < max * minSytost) continue;
    /* Vzdálenost po barevném kruhu: purpurová 300° a 290° jsou si blíž
       než 300° a 10°, i když čísla říkají opak */
    const rozdilOdstinu = Math.abs(((odstin(r, g, b) - cil + 540) % 360) - 180);
    if (rozdilOdstinu <= tolerance) maska[i] = 255;
  }
  return maska;
}

/** Odstín barvy ve stupních (0–360). */
export function odstin(r: number, g: number, b: number): number {
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const rozpeti = max - min;
  if (rozpeti === 0) return 0;
  let h: number;
  if (max === r) h = ((g - b) / rozpeti) % 6;
  else if (max === g) h = (b - r) / rozpeti + 2;
  else h = (r - g) / rozpeti + 4;
  h *= 60;
  return h < 0 ? h + 360 : h;
}

/**
 * Zalepí uzavřené díry masky do plochy `maxPlocha` bodů.
 *
 * Patrik (25. 11.): „sako má průhledný horní knoflík? nebo bílý?" Model
 * kreslí sako v kreslicí barvě, ale knoflík ve své barvě — maska podle
 * barvy ho vynechala a knoflíkem prosvítala košile. `zavriDiry` zavře
 * jen díry do pár bodů; knoflík je větší. Díra se pozná tak, že se do ní
 * nedá dojít od kraje obrázku mimo masku — mezera mezi rukávem a tělem
 * nebo rozepnuté sako se kraje dotýkají, nebo jsou velké, takže zůstanou.
 */
export function vyplnDiry(maska: Uint8Array, sirka: number, vyska: number, maxPlocha: number): Uint8Array {
  const out = Uint8Array.from(maska);
  const videno = new Uint8Array(maska.length);
  const fronta = new Int32Array(maska.length);
  for (let start = 0; start < maska.length; start++) {
    if (maska[start] || videno[start]) continue;
    let hlava = 0; let konec = 0; let kraj = false;
    fronta[konec++] = start; videno[start] = 1;
    while (hlava < konec) {
      const i = fronta[hlava++];
      const x = i % sirka; const y = (i - x) / sirka;
      if (x === 0 || y === 0 || x === sirka - 1 || y === vyska - 1) kraj = true;
      const sousede = [x > 0 ? i - 1 : -1, x < sirka - 1 ? i + 1 : -1, y > 0 ? i - sirka : -1, y < vyska - 1 ? i + sirka : -1];
      for (const j of sousede) {
        if (j < 0 || maska[j] || videno[j]) continue;
        videno[j] = 1;
        fronta[konec++] = j;
      }
    }
    if (!kraj && konec <= maxPlocha) for (let k = 0; k < konec; k++) out[fronta[k]] = 255;
  }
  return out;
}

/**
 * Díry v hotové vrstvě (mapě světla) zalepené látkou: uprostřed tmavší,
 * k okraji světlejší — knoflík v barvě látky, jako mívají obleky.
 * Pro vrstvy uložené dřív, ke kterým už není z čeho masku vystřihnout
 * znovu. Vrací počet zalepených bodů.
 */
export function zalepDiryVrstvy(o: Obraz, maxPlocha: number): number {
  const { sirka: w, vyska: h } = o;
  const maska = new Uint8Array(w * h);
  for (let i = 0; i < maska.length; i++) maska[i] = o.body[i * 4 + 3] > 128 ? 255 : 0;
  const plna = vyplnDiry(maska, w, h, maxPlocha);
  let zalepeno = 0;
  /* Díry po jedné: střed, poloměr a světlo okolí */
  const hotovo = new Uint8Array(w * h);
  for (let start = 0; start < plna.length; start++) {
    if (!plna[start] || maska[start] || hotovo[start]) continue;
    const body: number[] = [];
    const fronta = [start]; hotovo[start] = 1;
    while (fronta.length) {
      const i = fronta.pop()!;
      body.push(i);
      const x = i % w; const y = (i - x) / w;
      for (const j of [x > 0 ? i - 1 : -1, x < w - 1 ? i + 1 : -1, y > 0 ? i - w : -1, y < h - 1 ? i + w : -1]) {
        if (j < 0 || !plna[j] || maska[j] || hotovo[j]) continue;
        hotovo[j] = 1; fronta.push(j);
      }
    }
    let sx = 0; let sy = 0;
    for (const i of body) { sx += i % w; sy += Math.floor(i / w); }
    const cx = sx / body.length; const cy = sy / body.length;
    const r = Math.max(1.5, Math.sqrt(body.length / Math.PI));
    /* Světlo okolí: průměr látky v mezikruží kolem díry */
    let okoli = 0; let n = 0;
    for (let y = Math.floor(cy - r - 3); y <= cy + r + 3; y++) {
      for (let x = Math.floor(cx - r - 3); x <= cx + r + 3; x++) {
        if (x < 0 || y < 0 || x >= w || y >= h) continue;
        const i = y * w + x;
        if (!maska[i]) continue;
        okoli += o.body[i * 4]; n += 1;
      }
    }
    const zaklad = n ? okoli / n : 128;
    for (const i of body) {
      const x = i % w; const y = Math.floor(i / w);
      const d = Math.min(1, Math.hypot(x - cx, y - cy) / r);
      /* Knoflík: tmavší střed, světlejší hrana a drobný odlesk vlevo nahoře */
      let v = zaklad * (0.55 + 0.3 * d * d);
      if (x < cx && y < cy && d > 0.35 && d < 0.7) v += 18;
      const k = i * 4;
      o.body[k] = o.body[k + 1] = o.body[k + 2] = Math.max(0, Math.min(255, Math.round(v)));
      o.body[k + 3] = 255;
      zalepeno += 1;
    }
  }
  return zalepeno;
}

/** Zúží masku o `r` bodů — opak `rozsir`. */
export function zuz(maska: Uint8Array, sirka: number, vyska: number, r: number): Uint8Array {
  if (r <= 0) return Uint8Array.from(maska);
  const naopak = new Uint8Array(maska.length);
  for (let i = 0; i < maska.length; i++) naopak[i] = maska[i] ? 0 : 255;
  const siroke = rozsir(naopak, sirka, vyska, r);
  const out = new Uint8Array(maska.length);
  for (let i = 0; i < out.length; i++) out[i] = siroke[i] ? 0 : 255;
  return out;
}

/**
 * Zavře díry v masce: nejdřív rozšíří, pak zúží zpátky.
 *
 * Na látce bývá odleskem vybělený bod, který odstín ztratil, a knoflík
 * nebo spona odstín nemají vůbec. Bez zavření by v kravatě zůstaly
 * průsvitné tečky a na modelu by jimi prosvítala košile.
 */
export function zavriDiry(maska: Uint8Array, sirka: number, vyska: number, r = 4): Uint8Array {
  return zuz(rozsir(maska, sirka, vyska, r), sirka, vyska, r);
}

/**
 * Rozšíří masku o `r` bodů do všech stran.
 *
 * Na rozdíl od `zmekci` to není rozostření: tady jde o dosah, ne o
 * měkký okraj, a dělá se to dvěma průchody přes vzdálenost k nejbližšímu
 * bodu masky (vodorovně, pak svisle). Rozostřením by se rozšíření o
 * padesát bodů počítalo padesátkrát přes celé plátno — tohle je jednou
 * tam a jednou zpátky, ať je dosah jakkoli velký.
 */
export function rozsir(maska: Uint8Array, sirka: number, vyska: number, r: number): Uint8Array {
  if (r <= 0) return Uint8Array.from(maska);
  const DALEKO = 1 << 30;
  const vodorovne = new Uint8Array(maska.length);
  const vzdalenost = new Int32Array(Math.max(sirka, vyska));
  for (let y = 0; y < vyska; y++) {
    const radek = y * sirka;
    let posledni = -DALEKO;
    for (let x = 0; x < sirka; x++) {
      if (maska[radek + x]) posledni = x;
      vzdalenost[x] = x - posledni;
    }
    let dalsi = DALEKO;
    for (let x = sirka - 1; x >= 0; x--) {
      if (maska[radek + x]) dalsi = x;
      vodorovne[radek + x] = Math.min(vzdalenost[x], dalsi - x) <= r ? 255 : 0;
    }
  }
  const out = new Uint8Array(maska.length);
  for (let x = 0; x < sirka; x++) {
    let posledni = -DALEKO;
    for (let y = 0; y < vyska; y++) {
      if (vodorovne[y * sirka + x]) posledni = y;
      vzdalenost[y] = y - posledni;
    }
    let dalsi = DALEKO;
    for (let y = vyska - 1; y >= 0; y--) {
      if (vodorovne[y * sirka + x]) dalsi = y;
      out[y * sirka + x] = Math.min(vzdalenost[y], dalsi - y) <= r ? 255 : 0;
    }
  }
  return out;
}

/**
 * Z nového kroku vezme jen pruh, kde se kreslit mělo; zbytek je původní.
 *
 * ## Proč se to slepuje
 *
 * Maska modelu říká, kam smí kreslit, ale nezaručuje, že zbytek vrátí
 * **bod po bodu stejný** — vrací překreslený obrázek, který se jinde jen
 * velmi podobá. Při dvaadvaceti krocích se ty drobné odchylky sčítají a
 * postava se postupně mění: po deseti krocích má jiný odstín pleti než
 * na začátku a vrstvy přestanou sedět.
 *
 * Slepením se to zastaví úplně: co je mimo pruh, je pořád ten první
 * obrázek, bod po bodu. Model tedy nemůže ujet jinam než tam, kde se
 * zrovna obléká — a rozdíl dvou kroků pak nemůže obsahovat nic jiného
 * než ten kus látky.
 *
 * ## Proč nestačí pruh
 *
 * Pruh je vodorovný a jde přes celé plátno, takže v něm vedle postavy
 * zbývá **prázdné pozadí**. Model do něj kreslí: u vlasů přišel zpátky
 * výřez, kde hlava zůstala holá a zaplnilo se okolí krku a ramen — a
 * z rozdílu vyšel kus „látky", ze kterého na postavě leželo osm
 * procent. Proto se dá předat `kde`: co je mimo postavu a její těsné
 * okolí, se bere taky z prvního obrázku. Kus oblečení je na člověku,
 * ne dvě stě bodů vedle něj.
 */
export function slep(
  pred: Obraz,
  po: Obraz,
  pruh: { od: number; do: number },
  /** Kam model vůbec smí sáhnout. Nic = celá šířka pruhu. */
  kde?: Uint8Array
): Obraz {
  const out = novyObraz(pred.sirka, pred.vyska);
  for (let y = 0; y < pred.vyska; y++) {
    const vPruhu = y >= pruh.od && y <= pruh.do;
    for (let x = 0; x < pred.sirka; x++) {
      const i = (y * pred.sirka + x) * 4;
      const zNoveho = vPruhu && (!kde || kde[y * pred.sirka + x] !== 0);
      const zdroj = zNoveho ? po : pred;
      out.body[i] = zdroj.body[i];
      out.body[i + 1] = zdroj.body[i + 1];
      out.body[i + 2] = zdroj.body[i + 2];
      out.body[i + 3] = zdroj.body[i + 3];
    }
  }
  return out;
}

/* ------------------------------------------------------------------ maska */

/** Jakým dílem síly skutečné změny se řídí práh, a kam až smí vystoupat. */
const DIL_PRAHU = 0.3;
const STROP_PRAHU = 160;

/**
 * Co se mezi dvěma kroky změnilo.
 *
 * Práh je na součtu odchylek složek i průhlednosti. Nízko by maska
 * pochytala šum komprese, vysoko by se ztratil přechod mezi tmavou
 * látkou a tmavým pozadím za ní.
 */
export function rozdil(
  pred: Obraz,
  po: Obraz,
  posun: Posun = { dx: 0, dy: 0, chyba: 0 },
  prah = 38,
  /* Nula znamená „jen pevný práh" — tak se dá změřit, co přizpůsobení dělá */
  dil = DIL_PRAHU
): Uint8Array {
  const sila = new Uint16Array(pred.sirka * pred.vyska);
  for (let y = 0; y < pred.vyska; y++) {
    const yb = y + posun.dy;
    if (yb < 0 || yb >= po.vyska) continue;
    for (let x = 0; x < pred.sirka; x++) {
      const xb = x + posun.dx;
      if (xb < 0 || xb >= po.sirka) continue;
      const ia = (y * pred.sirka + x) * 4;
      const ib = (yb * po.sirka + xb) * 4;
      /*
       * Kde v novém kroku není nic (průhledno), tam vrstva není, i kdyby
       * se rozdíl zdál velký — zmizelá ruka není kus látky.
       */
      if (po.body[ib + 3] < 24) continue;
      sila[y * pred.sirka + x] = Math.abs(pred.body[ia] - po.body[ib])
        + Math.abs(pred.body[ia + 1] - po.body[ib + 1])
        + Math.abs(pred.body[ia + 2] - po.body[ib + 2])
        + Math.abs(pred.body[ia + 3] - po.body[ib + 3]);
    }
  }

  const prahTed = Math.max(prah, Math.min(STROP_PRAHU, Math.round(silnyRozdil(sila) * dil)));
  const maska = new Uint8Array(sila.length);
  for (let i = 0; i < sila.length; i++) if (sila[i] >= prahTed) maska[i] = 255;
  return maska;
}

/**
 * Práh se přizpůsobí tomu, jak silná je ta skutečná změna.
 *
 * ## Proč pevný práh nestačí
 *
 * Model obrázek nepřekresluje jen tam, kam má. Kolem hlavy a ramen
 * zůstane slabý obrys — pár stupňů rozdílu, pevným prahem projde — a ve
 * vrstvě s vlasy pak visí duch celé postavy. Na modelu by to byl
 * šmouhovitý stín přes obličej.
 *
 * ## Co se místo toho dělá
 *
 * Vlasy proti holé hlavě jsou rozdíl o stovky stupňů, duch o desítky.
 * Práh se proto odvodí od **síly té skutečné změny**: vezme se horní
 * okraj rozdílů (98. percentil, aby ho neutáhlo pár vystřelených bodů)
 * a práh je jeho zlomek. Pevný práh zůstává jako spodní mez pro změny,
 * které jsou slabé celé (bílý kapesníček na bílé košili), a strop brání
 * tomu, aby silná změna vyžrala vlastní okraje.
 */
export function silnyRozdil(sila: Uint16Array): number {
  const histogram = new Uint32Array(1021);
  let kusu = 0;
  for (let i = 0; i < sila.length; i++) {
    if (sila[i] === 0) continue;
    histogram[Math.min(1020, sila[i])] += 1;
    kusu += 1;
  }
  if (kusu === 0) return 0;
  const kam = Math.floor(kusu * 0.98);
  let nasbirano = 0;
  for (let hodnota = 0; hodnota < histogram.length; hodnota++) {
    nasbirano += histogram[hodnota];
    if (nasbirano >= kam) return hodnota;
  }
  return 1020;
}

/** Jedno projetí: bod zůstane, má-li aspoň `kolik` sousedů z osmi. */
function oklep(maska: Uint8Array, sirka: number, vyska: number, kolik: number): Uint8Array {
  const out = new Uint8Array(maska.length);
  for (let y = 0; y < vyska; y++) {
    for (let x = 0; x < sirka; x++) {
      const i = y * sirka + x;
      if (!maska[i]) continue;
      let sousedu = 0;
      for (let dy = -1; dy <= 1; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
          if (!dx && !dy) continue;
          const nx = x + dx;
          const ny = y + dy;
          if (nx < 0 || ny < 0 || nx >= sirka || ny >= vyska) continue;
          if (maska[ny * sirka + nx]) sousedu += 1;
        }
      }
      if (sousedu >= kolik) out[i] = 255;
    }
  }
  return out;
}

/** Jedno projetí opačně: dolije se bod, který má aspoň `kolik` sousedů. */
function dolij(maska: Uint8Array, sirka: number, vyska: number, kolik: number): Uint8Array {
  const out = Uint8Array.from(maska);
  for (let y = 0; y < vyska; y++) {
    for (let x = 0; x < sirka; x++) {
      const i = y * sirka + x;
      if (maska[i]) continue;
      let sousedu = 0;
      for (let dy = -1; dy <= 1; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
          if (!dx && !dy) continue;
          const nx = x + dx;
          const ny = y + dy;
          if (nx < 0 || ny < 0 || nx >= sirka || ny >= vyska) continue;
          if (maska[ny * sirka + nx]) sousedu += 1;
        }
      }
      if (sousedu >= kolik) out[i] = 255;
    }
  }
  return out;
}

/**
 * Nechá jen souvislé kusy, které stojí za řeč.
 *
 * Rozdíl dvou kroků má kolem skutečného kusu látky vždycky pár osamělých
 * bodů — tam, kde model posunul stín nebo překreslil vlas. Kdyby zůstaly,
 * zákazník by viděl barevné smítko kdesi u ucha a nikdo by nepoznal proč.
 * Drobné kusy se proto zahodí; práh je **podíl z největšího kusu**, takže
 * to funguje stejně u saka jako u kapesníčku.
 */
/**
 * Nechá jen ty kusy masky, které opravdu leží na postavě.
 *
 * Kus oblečení je **na člověku**. Může ho o kousek přerůst — sako je
 * širší než košile pod ním — ale vždycky se ho drží. Když model
 * vymaluje kreslicí barvou kus prázdného pozadí vedle postavy, je to
 * souvislá skvrna, která se siluety nedotýká ani jedním bodem, a do
 * vrstvy nepatří. Měří se to po souvislých kusech, ne po bodech:
 * jinak by se z přerostlého saka uřízl okraj.
 */
export function jenNaPostave(
  maska: Uint8Array,
  silueta: Uint8Array,
  sirka: number,
  vyska: number,
  /** Kolik z kusu musí ležet na postavě, aby to byl kus látky. */
  podil = 0.25
): Uint8Array {
  const kam = new Int32Array(maska.length).fill(-1);
  const velikosti: number[] = [];
  const naPostave: number[] = [];
  const front = new Int32Array(maska.length);
  for (let start = 0; start < maska.length; start++) {
    if (!maska[start] || kam[start] >= 0) continue;
    const kus = velikosti.length;
    let hlava = 0;
    let konec = 0;
    front[konec++] = start;
    kam[start] = kus;
    let pocet = 0;
    let na = 0;
    while (hlava < konec) {
      const i = front[hlava++];
      pocet += 1;
      if (silueta[i]) na += 1;
      const x = i % sirka;
      const y = (i - x) / sirka;
      for (let dy = -1; dy <= 1; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
          if (!dx && !dy) continue;
          const nx = x + dx;
          const ny = y + dy;
          if (nx < 0 || ny < 0 || nx >= sirka || ny >= vyska) continue;
          const j = ny * sirka + nx;
          if (!maska[j] || kam[j] >= 0) continue;
          kam[j] = kus;
          front[konec++] = j;
        }
      }
    }
    velikosti.push(pocet);
    naPostave.push(na);
  }
  const out = new Uint8Array(maska.length);
  for (let i = 0; i < maska.length; i++) {
    if (!maska[i] || kam[i] < 0) continue;
    const kus = kam[i];
    if (naPostave[kus] >= velikosti[kus] * podil) out[i] = 255;
  }
  return out;
}

export function jenVelke(maska: Uint8Array, sirka: number, vyska: number, podil = 0.08): Uint8Array {
  const kam = new Int32Array(maska.length).fill(-1);
  const velikosti: number[] = [];
  const front = new Int32Array(maska.length);
  for (let start = 0; start < maska.length; start++) {
    if (!maska[start] || kam[start] >= 0) continue;
    const kus = velikosti.length;
    let hlava = 0;
    let konec = 0;
    front[konec++] = start;
    kam[start] = kus;
    let pocet = 0;
    while (hlava < konec) {
      const i = front[hlava++];
      pocet += 1;
      const x = i % sirka;
      const y = (i - x) / sirka;
      for (let dy = -1; dy <= 1; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
          if (!dx && !dy) continue;
          const nx = x + dx;
          const ny = y + dy;
          if (nx < 0 || ny < 0 || nx >= sirka || ny >= vyska) continue;
          const j = ny * sirka + nx;
          if (!maska[j] || kam[j] >= 0) continue;
          kam[j] = kus;
          front[konec++] = j;
        }
      }
    }
    velikosti.push(pocet);
  }
  const nejvetsi = velikosti.reduce((a, b) => Math.max(a, b), 0);
  const strop = Math.max(12, nejvetsi * podil);
  const out = new Uint8Array(maska.length);
  for (let i = 0; i < maska.length; i++) {
    if (maska[i] && kam[i] >= 0 && velikosti[kam[i]] >= strop) out[i] = 255;
  }
  return out;
}

/**
 * Rozmázne okraj masky do průhlednosti.
 *
 * Tvrdý okraj vypadá na postavě jako vystřižené z papíru — a protože se
 * vrstvy skládají na sebe, sečetlo by se to u každého kusu znovu.
 */
export function zmekci(maska: Uint8Array, sirka: number, vyska: number, sila = 1): Uint8Array {
  let out = Uint8Array.from(maska);
  for (let krok = 0; krok < sila; krok++) {
    const dalsi = Uint8Array.from(out);
    for (let y = 0; y < vyska; y++) {
      for (let x = 0; x < sirka; x++) {
        const i = y * sirka + x;
        let soucet = 0;
        let kusu = 0;
        for (let dy = -1; dy <= 1; dy++) {
          for (let dx = -1; dx <= 1; dx++) {
            const nx = x + dx;
            const ny = y + dy;
            if (nx < 0 || ny < 0 || nx >= sirka || ny >= vyska) continue;
            soucet += out[ny * sirka + nx];
            kusu += 1;
          }
        }
        dalsi[i] = Math.round(soucet / Math.max(1, kusu));
      }
    }
    out = dalsi;
  }
  return out;
}

/**
 * Celý úklid masky v jednom: zúžit, rozšířit, zahodit smítka, zjemnit.
 *
 * Zužuje se **dvakrát**, a to je ten rozdíl. Jedno projetí smete
 * osamělé body, ale ne tenký obrys kolem hlavy a ramen, který po sobě
 * model nechá — ten má pár bodů na šířku a každý jeho bod má dost
 * sousedů, aby přežil. Dvě projetí spolknou všechno tenčí než zhruba
 * čtyři body; kus látky je o řád tlustší a rozšíření ho vrátí do
 * původní velikosti.
 */
export function uklid(maska: Uint8Array, sirka: number, vyska: number): Uint8Array {
  let out = oklep(maska, sirka, vyska, 4);
  out = oklep(out, sirka, vyska, 4);
  out = dolij(out, sirka, vyska, 4);
  out = dolij(out, sirka, vyska, 4);
  out = jenVelke(out, sirka, vyska);
  return zmekci(out, sirka, vyska, 1);
}

export interface Okraje { x: number; y: number; w: number; h: number; podil: number }

/** Obdélník, ve kterém maska leží, a kolik plátna zabírá. */
export function okraje(maska: Uint8Array, sirka: number, vyska: number): Okraje {
  let x1 = sirka;
  let y1 = vyska;
  let x2 = -1;
  let y2 = -1;
  let kusu = 0;
  for (let y = 0; y < vyska; y++) {
    for (let x = 0; x < sirka; x++) {
      if (maska[y * sirka + x] < 40) continue;
      kusu += 1;
      if (x < x1) x1 = x;
      if (y < y1) y1 = y;
      if (x > x2) x2 = x;
      if (y > y2) y2 = y;
    }
  }
  if (x2 < 0) return { x: 0, y: 0, w: 0, h: 0, podil: 0 };
  return {
    x: x1, y: y1, w: x2 - x1 + 1, h: y2 - y1 + 1,
    podil: kusu / (sirka * vyska)
  };
}

/* -------------------------------------------------------- mapa světla */

/**
 * Z obrázku a masky udělá vrstvu k barvení.
 *
 * Barva se zahodí a nechá se jen **světlo**: kde je látka přesvětlená,
 * kde ji stíní záhyb. Prostřední hodnota se posune na 128, protože právě
 * 128 vydá v režimu `hard-light` přesně tu barvu, kterou si zákazník
 * vybral. Kdyby se nechala tak, jak přišla od modelu, byl by každý oblek
 * tmavší nebo světlejší podle toho, jakou barvu měl model chuť nakreslit —
 * a „přesná barva" by nebyla přesná.
 *
 * Posouvá se mocninou, ne přičtením: tak zůstane černá černá a bílá bílá
 * a nic se neodřízne.
 */
export function stinovaMapa(obraz: Obraz, maska: Uint8Array): Obraz {
  const svetla: number[] = [];
  for (let i = 0; i < maska.length; i++) {
    if (maska[i] < 160) continue;
    const k = i * 4;
    svetla.push(svetlostBodu(obraz.body[k], obraz.body[k + 1], obraz.body[k + 2]));
  }
  const out = novyObraz(obraz.sirka, obraz.vyska);
  if (svetla.length === 0) return out;
  svetla.sort((a, b) => a - b);
  const stred = svetla[Math.floor(svetla.length / 2)];
  /*
   * Mocnina, která prostřední hodnotu posadí na 128. U úplně černé nebo
   * bílé látky by vyšla nekonečná, proto se hodnota zkrotí do rozsahu,
   * ve kterém je výsledek ještě k něčemu.
   */
  const podil = Math.max(0.04, Math.min(0.96, stred / 255));
  const mocnina = Math.log(0.5) / Math.log(podil);
  const tabulka = new Uint8Array(256);
  for (let v = 0; v < 256; v++) {
    tabulka[v] = Math.max(0, Math.min(255, Math.round(255 * Math.pow(v / 255, mocnina))));
  }
  for (let i = 0; i < maska.length; i++) {
    const k = i * 4;
    if (!maska[i]) continue;
    const l = Math.round(svetlostBodu(obraz.body[k], obraz.body[k + 1], obraz.body[k + 2]));
    const stin = tabulka[Math.max(0, Math.min(255, l))];
    out.body[k] = out.body[k + 1] = out.body[k + 2] = stin;
    out.body[k + 3] = maska[i];
  }
  return vyhladObrys(out, 1.5);
}

/**
 * Hladký obrys vrstvy — zaoblí schody masky a dá hraně průhledný přechod.
 *
 * Maska oblečení je po bodech 0/255 a téměř svislá hrana saka je pak
 * schodiště (bod vedle každých deset řádků). Tmavý okraj látky ze
 * stínování přesně kopíroval ty schody a po zmenšení to byla pila
 * podél celého saka (revize, 24. 11.). Průhlednost se proto rozmaže na
 * poloměr `r` a zase zostří kolem poloviny — vznikne hladká hrana
 * s přechodem přes dva body; barva se k ní dotáhne z nejbližšího bodu
 * uvnitř.
 */
export function vyhladObrys(o: Obraz, r = 1.5): Obraz {
  const { sirka: w, vyska: h } = o;
  const out: Obraz = { sirka: w, vyska: h, body: Uint8Array.from(o.body) };
  /* Barva ven o pár bodů, ať má nová hrana co ukázat */
  const dosah = Math.ceil(r) + 1;
  let ma = new Uint8Array(w * h);
  for (let i = 0; i < ma.length; i++) ma[i] = o.body[i * 4 + 3] >= 128 ? 1 : 0;
  for (let krok = 0; krok < dosah; krok++) {
    const dalsi = Uint8Array.from(ma);
    for (let y = 0; y < h; y++) {
      for (let x = 0; x < w; x++) {
        const i = y * w + x;
        if (ma[i]) continue;
        let rr = 0; let g = 0; let b = 0; let n = 0;
        for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
          const nx = x + dx; const ny = y + dy;
          if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
          const j = ny * w + nx;
          if (!ma[j]) continue;
          rr += out.body[j * 4]; g += out.body[j * 4 + 1]; b += out.body[j * 4 + 2]; n += 1;
        }
        if (!n) continue;
        out.body[i * 4] = rr / n; out.body[i * 4 + 1] = g / n; out.body[i * 4 + 2] = b / n;
        dalsi[i] = 1;
      }
    }
    ma = dalsi;
  }
  /* Rozmazat průhlednost (dvakrát krabicí ≈ Gauss) a zostřit kolem poloviny */
  const a = new Float32Array(w * h);
  for (let i = 0; i < a.length; i++) a[i] = o.body[i * 4 + 3] / 255;
  const rr = Math.max(1, Math.round(r));
  const tmp = new Float32Array(w * h);
  for (let opak = 0; opak < 2; opak++) {
    for (let y = 0; y < h; y++) {
      let sum = 0;
      for (let x = -rr; x <= rr; x++) sum += a[y * w + Math.max(0, Math.min(w - 1, x))];
      for (let x = 0; x < w; x++) {
        tmp[y * w + x] = sum / (2 * rr + 1);
        sum += a[y * w + Math.min(w - 1, x + rr + 1)] - a[y * w + Math.max(0, x - rr)];
      }
    }
    for (let x = 0; x < w; x++) {
      let sum = 0;
      for (let y = -rr; y <= rr; y++) sum += tmp[Math.max(0, Math.min(h - 1, y)) * w + x];
      for (let y = 0; y < h; y++) {
        a[y * w + x] = sum / (2 * rr + 1);
        sum += tmp[Math.min(h - 1, y + rr + 1) * w + x] - tmp[Math.max(0, y - rr) * w + x];
      }
    }
  }
  const strmost = 2.2 / Math.max(1, r);
  for (let i = 0; i < a.length; i++) {
    const puvodni = o.body[i * 4 + 3];
    const v = Math.max(0, Math.min(1, (a[i] - 0.5) * strmost * 2 + 0.5));
    /* Uvnitř nechat původní (mapa může mít vlastní průhlednost), na hraně hladkou */
    const nova = Math.round(v * 255);
    out.body[i * 4 + 3] = a[i] > 0.999 ? puvodni : Math.min(Math.max(puvodni, 0) || nova, nova);
  }
  return out;
}

/**
 * Měkký okraj vrstvy místo schodů.
 *
 * Revize podkladů (24. 11.): kolem límce a klop saka byly „zuby" —
 * maska je po bodech buď 0, nebo 255, a po zmenšení na mobil z toho
 * zůstala pilka se světlým lemem. Okraj se teď o bod rozšíří (barva
 * z nejbližšího bodu uvnitř) a průhlednost se na hraně rozmaže:
 * vnější bod dostane nejvýš polovinu, vnitřní aspoň čtyři pětiny.
 * Hranice „vrstva tu je" (průhlednost nad polovinou) zůstává, kde byla.
 */
export function zjemniOkraje(o: Obraz): Obraz {
  const { sirka: w, vyska: h } = o;
  const je = new Uint8Array(w * h);
  for (let i = 0; i < je.length; i++) je[i] = o.body[i * 4 + 3] >= 128 ? 1 : 0;
  const out: Obraz = { sirka: w, vyska: h, body: Uint8Array.from(o.body) };
  const rozsirene = Uint8Array.from(je);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = y * w + x;
      if (je[i]) continue;
      let r = 0; let g = 0; let b = 0; let n = 0;
      for (let dy = -1; dy <= 1; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
          const nx = x + dx; const ny = y + dy;
          if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
          const j = ny * w + nx;
          if (!je[j]) continue;
          r += o.body[j * 4]; g += o.body[j * 4 + 1]; b += o.body[j * 4 + 2]; n += 1;
        }
      }
      if (!n) continue;
      rozsirene[i] = 1;
      out.body[i * 4] = r / n; out.body[i * 4 + 1] = g / n; out.body[i * 4 + 2] = b / n;
    }
  }
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const i = y * w + x;
      if (!rozsirene[i]) continue;
      let s = 0; let n = 0;
      for (let dy = -1; dy <= 1; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
          const nx = x + dx; const ny = y + dy;
          n += 1;
          if (nx < 0 || ny < 0 || nx >= w || ny >= h) continue;
          s += je[ny * w + nx];
        }
      }
      const pokryti = s / n;
      if (je[i]) {
        /* Uvnitř: plná, jen na samé hraně o kousek průsvitnější */
        out.body[i * 4 + 3] = pokryti >= 1 ? o.body[i * 4 + 3] : Math.round(Math.min(o.body[i * 4 + 3], 205 + 50 * pokryti));
      } else {
        out.body[i * 4 + 3] = Math.round(Math.min(120, 40 + 150 * pokryti));
      }
    }
  }
  return out;
}

/** Z obrázku a masky udělá vrstvu, která se nebarví — zůstane, jak je. */
export function vyrizni(obraz: Obraz, maska: Uint8Array): Obraz {
  const out = novyObraz(obraz.sirka, obraz.vyska);
  for (let i = 0; i < maska.length; i++) {
    if (!maska[i]) continue;
    const k = i * 4;
    out.body[k] = obraz.body[k];
    out.body[k + 1] = obraz.body[k + 1];
    out.body[k + 2] = obraz.body[k + 2];
    out.body[k + 3] = Math.min(maska[i], obraz.body[k + 3] || 255);
  }
  return out;
}

/* ------------------------------------------------------------- skládání */

/**
 * Složí vrstvy na sebe — totéž, co dělá prohlížeč na plátně.
 *
 * Je to tady proto, aby se dalo ověřit, že obě strany počítají stejně.
 * Kdyby se rozešly, zákazník by viděl jinou barvu, než jaká se schválila,
 * a nikdo by neměl jak to poznat než okem na dvou obrazovkách.
 */
export function slozeni(
  vrstvy: { obraz: Obraz; hex?: string }[],
  sirka: number,
  vyska: number
): Obraz {
  const out = novyObraz(sirka, vyska);
  for (const vrstva of vrstvy) {
    /* Barva se předem posune, aby polotón mapy vydal přesně ji */
    const barva = vrstva.hex ? barvaPodMapu(vrstva.hex) : null;
    for (let i = 0, n = sirka * vyska; i < n; i++) {
      const k = i * 4;
      const a = vrstva.obraz.body[k + 3] / 255;
      if (a <= 0) continue;
      let r = vrstva.obraz.body[k];
      let g = vrstva.obraz.body[k + 1];
      let b = vrstva.obraz.body[k + 2];
      if (barva) {
        /* Mapa světla je šedá, takže stačí jedna složka */
        r = hardLight(barva.r, r);
        g = hardLight(barva.g, g);
        b = hardLight(barva.b, b);
      }
      out.body[k] = Math.round(r * a + out.body[k] * (1 - a));
      out.body[k + 1] = Math.round(g * a + out.body[k + 1] * (1 - a));
      out.body[k + 2] = Math.round(b * a + out.body[k + 2] * (1 - a));
      out.body[k + 3] = Math.round(255 * a + out.body[k + 3] * (1 - a));
    }
  }
  return out;
}

/* ------------------------------------------------- barva z fotky produktu */

/**
 * Pozadí fotky — doplní se od kraje.
 *
 * Produktové fotky mají pozadí bílé nebo světle šedé a kraj obrázku je
 * vždycky pozadí. Doplní se tedy od kraje dovnitř, dokud se barva nemění;
 * co zůstane, je produkt. Odhadovat pozadí „podle bílé" by u bílé košile
 * umazalo košili.
 */
export function pozadiOdKraje(obraz: Obraz, tolerance = 26, odBarvy = 0): Uint8Array {
  const { sirka, vyska, body } = obraz;
  const pozadi = new Uint8Array(sirka * vyska);
  const front = new Int32Array(sirka * vyska);
  let hlava = 0;
  let konec = 0;
  const pridej = (x: number, y: number) => {
    const i = y * sirka + x;
    if (pozadi[i]) return;
    pozadi[i] = 255;
    front[konec++] = i;
  };
  /*
   * Semínka jen tam, kde je na kraji opravdu pozadí. Dřív se začínalo
   * z celého okraje — a výrobek, který z fotky vyčuhuje (pásky kšand
   * uříznuté nahoře), se „zaplavil" jako pozadí celý. Ze sady pak zbyly
   * jen kožené poutka a spony a látka se brala z nich (revize, 24. 11.).
   * Bere se nejčastější barva okraje; když žádná nepřevládá (fotka
   * v interiéru), zůstane to postaru.
   */
  const kraj: number[] = [];
  for (let x = 0; x < sirka; x++) kraj.push(x, (vyska - 1) * sirka + x);
  for (let y = 1; y < vyska - 1; y++) kraj.push(y * sirka, y * sirka + sirka - 1);
  const kose = new Map<number, number>();
  const kos = (i: number) => ((body[i * 4] >> 4) << 8) | ((body[i * 4 + 1] >> 4) << 4) | (body[i * 4 + 2] >> 4);
  for (const i of kraj) kose.set(kos(i), (kose.get(kos(i)) ?? 0) + 1);
  let nejKos = -1; let nejPocet = 0;
  for (const [k, n] of kose) if (n > nejPocet) { nejPocet = n; nejKos = k; }
  let r0 = 0; let g0 = 0; let b0 = 0; let n0 = 0;
  for (const i of kraj) if (kos(i) === nejKos) { r0 += body[i * 4]; g0 += body[i * 4 + 1]; b0 += body[i * 4 + 2]; n0 += 1; }
  r0 /= Math.max(1, n0); g0 /= Math.max(1, n0); b0 /= Math.max(1, n0);
  const prevlada = nejPocet / kraj.length >= 0.3;
  for (const i of kraj) {
    if (prevlada) {
      const k = i * 4;
      const rozd = Math.abs(body[k] - r0) + Math.abs(body[k + 1] - g0) + Math.abs(body[k + 2] - b0);
      if (rozd > tolerance * 2) continue;
    }
    pridej(i % sirka, Math.floor(i / sirka));
  }

  while (hlava < konec) {
    const i = front[hlava++];
    const x = i % sirka;
    const y = (i - x) / sirka;
    const k = i * 4;
    for (let dy = -1; dy <= 1; dy++) {
      for (let dx = -1; dx <= 1; dx++) {
        if (!dx && !dy) continue;
        const nx = x + dx;
        const ny = y + dy;
        if (nx < 0 || ny < 0 || nx >= sirka || ny >= vyska) continue;
        const j = ny * sirka + nx;
        if (pozadi[j]) continue;
        const m = j * 4;
        const rozd = Math.abs(body[k] - body[m]) + Math.abs(body[k + 1] - body[m + 1])
          + Math.abs(body[k + 2] - body[m + 2]);
        if (rozd > tolerance) continue;
        /*
         * `odBarvy`: zaplavení nesmí odplout od barvy pozadí dál než takhle.
         * Světlounce růžová kravata na bílém přechází do pozadí plynule a
         * celá se „zaplavila" — látka se pak brala ze stínů (PKJL33M hnědá).
         */
        if (odBarvy && prevlada && Math.abs(body[m] - r0) + Math.abs(body[m + 1] - g0) + Math.abs(body[m + 2] - b0) > odBarvy) continue;
        pozadi[j] = 255; front[konec++] = j;
      }
    }
  }
  return pozadi;
}

/**
 * Nejčastější barva produktu na fotce.
 *
 * Nebere se průměr: průměr šedého saka s bílou košilí a černou kravatou
 * je mdlá šedohnědá, která v kabině nesedí na nic. Bere se **nejčastější
 * barva** z hrubé mřížky, a to jen z toho, co není pozadí — a ze spodních
 * dvou třetin obrázku, protože hlava modelu na fotce není produkt.
 */
export function barvaProduktu(obraz: Obraz): { hex: string; podil: number } {
  const pozadi = pozadiOdKraje(obraz);
  const koseKrok = 24;
  const mrizka = new Map<number, { n: number; r: number; g: number; b: number }>();
  let celkem = 0;
  const odkud = Math.floor(obraz.vyska * 0.12);
  for (let y = odkud; y < obraz.vyska; y++) {
    for (let x = 0; x < obraz.sirka; x++) {
      const i = y * obraz.sirka + x;
      if (pozadi[i]) continue;
      const k = i * 4;
      if (obraz.body[k + 3] < 128) continue;
      const r = obraz.body[k];
      const g = obraz.body[k + 1];
      const b = obraz.body[k + 2];
      const klic = (Math.floor(r / koseKrok) << 16) | (Math.floor(g / koseKrok) << 8) | Math.floor(b / koseKrok);
      const zde = mrizka.get(klic) ?? { n: 0, r: 0, g: 0, b: 0 };
      zde.n += 1; zde.r += r; zde.g += g; zde.b += b;
      mrizka.set(klic, zde);
      celkem += 1;
    }
  }
  if (!celkem) return { hex: '', podil: 0 };
  let nej = { n: 0, r: 0, g: 0, b: 0 };
  for (const zde of mrizka.values()) if (zde.n > nej.n) nej = zde;
  const prumer = (soucet: number) => Math.round(soucet / Math.max(1, nej.n));
  const hex = `#${[prumer(nej.r), prumer(nej.g), prumer(nej.b)]
    .map(one => Math.max(0, Math.min(255, one)).toString(16).padStart(2, '0')).join('')}`;
  return { hex, podil: nej.n / celkem };
}

/** Zmenší obrázek celočíselným dělením — na odhad barvy stačí a je to rychlé. */
export function zmensi(obraz: Obraz, kolikrat: number): Obraz {
  const k = Math.max(1, Math.round(kolikrat));
  if (k === 1) return obraz;
  const sirka = Math.max(1, Math.floor(obraz.sirka / k));
  const vyska = Math.max(1, Math.floor(obraz.vyska / k));
  const out = novyObraz(sirka, vyska);
  for (let y = 0; y < vyska; y++) {
    for (let x = 0; x < sirka; x++) {
      let r = 0; let g = 0; let b = 0; let a = 0; let n = 0;
      for (let dy = 0; dy < k; dy++) {
        for (let dx = 0; dx < k; dx++) {
          const sx = x * k + dx;
          const sy = y * k + dy;
          if (sx >= obraz.sirka || sy >= obraz.vyska) continue;
          const i = (sy * obraz.sirka + sx) * 4;
          const al = obraz.body[i + 3];
          /* Barva vážená průhledností — průhledné body okraj nepřebarví */
          r += obraz.body[i] * al; g += obraz.body[i + 1] * al; b += obraz.body[i + 2] * al; a += al;
          n += 1;
        }
      }
      const i = (y * sirka + x) * 4;
      out.body[i] = a ? Math.round(r / a) : 0;
      out.body[i + 1] = a ? Math.round(g / a) : 0;
      out.body[i + 2] = a ? Math.round(b / a) : 0;
      out.body[i + 3] = Math.round(a / n);
    }
  }
  return out;
}

/* ------------------------------------------------------- vzorek látky */

/**
 * Kousek látky vystřižený z fotky produktu.
 *
 * ## Proč nestačí barva
 *
 * Quentino prodává doplňky a zákazník si v kabině nevybírá odstín, ale
 * **konkrétní motýlka**. Ten má kostku, puntíky nebo proužek — a jedna
 * průměrná barva z něj udělá nudný flek, který se neprodává. Vzorek se
 * proto na modelu vydláždí pod mapu světla: vzor zůstane vzorem a sklady
 * zůstanou sklady.
 *
 * ## Jak se vybírá
 *
 * Hledá se čtverec, který je **celý na produktu** (ne na pozadí) a jehož
 * barva je nejblíž té nejčastější. Tím se vyhne hranám, odleskům a
 * stínům, které by se na modelu vydláždily jako mřížka. Když se takový
 * čtverec nenajde (malá fotka, samé pozadí), vrátí se prázdno a kabina
 * si vystačí s barvou.
 */
export function vzorekLatky(
  obraz: Obraz,
  velikost = 64,
  naPozadiMax = 0.02,
  /**
   * K čemu se čtverec přibližuje: `castejsi` = nejčastější barva (vyhne
   * se hranám a stínům, u jednobarevné látky nejlepší), `prumer` =
   * průměrná barva výrobku. U vzoru s kytkami na tmavém podkladu by
   * nejčastější barva vybrala kus podkladu **bez kytek**; průměr vybere
   * místo, kde je vzoru tolik, kolik ho je na celém výrobku.
   */
  podle: 'castejsi' | 'prumer' = 'castejsi'
): Obraz | null {
  const pozadi = pozadiOdKraje(obraz);
  const cil = barvaProduktu(obraz);
  if (!cil.hex) return null;
  let hledana = {
    r: parseInt(cil.hex.slice(1, 3), 16),
    g: parseInt(cil.hex.slice(3, 5), 16),
    b: parseInt(cil.hex.slice(5, 7), 16)
  };
  if (podle === 'prumer') {
    let r = 0; let g = 0; let b = 0; let n = 0;
    for (let i = 0; i < pozadi.length; i += 2) {
      if (pozadi[i]) continue;
      r += obraz.body[i * 4]; g += obraz.body[i * 4 + 1]; b += obraz.body[i * 4 + 2]; n += 1;
    }
    if (n) hledana = { r: r / n, g: g / n, b: b / n };
  }
  const strana = Math.min(velikost, obraz.sirka, obraz.vyska);
  if (strana < 8) return null;

  let nej: { x: number; y: number; chyba: number } | null = null;
  const krok = Math.max(2, Math.round(strana / 6));
  for (let y = 0; y + strana <= obraz.vyska; y += krok) {
    for (let x = 0; x + strana <= obraz.sirka; x += krok) {
      let soucet = 0;
      let kusu = 0;
      let naPozadi = 0;
      let sr = 0; let sg = 0; let sb = 0;
      /* Čte se každý třetí bod — hledá se místo, ne přesná hodnota */
      for (let dy = 0; dy < strana; dy += 3) {
        for (let dx = 0; dx < strana; dx += 3) {
          const i = (y + dy) * obraz.sirka + (x + dx);
          if (pozadi[i]) { naPozadi += 1; continue; }
          const k = i * 4;
          if (podle === 'prumer') {
            sr += obraz.body[k]; sg += obraz.body[k + 1]; sb += obraz.body[k + 2];
          } else {
            soucet += Math.abs(obraz.body[k] - hledana.r)
              + Math.abs(obraz.body[k + 1] - hledana.g)
              + Math.abs(obraz.body[k + 2] - hledana.b);
          }
          kusu += 1;
        }
      }
      if (!kusu || naPozadi > kusu * naPozadiMax) continue;
      const chyba = podle === 'prumer'
        ? Math.abs(sr / kusu - hledana.r) + Math.abs(sg / kusu - hledana.g) + Math.abs(sb / kusu - hledana.b)
        : soucet / kusu;
      if (!nej || chyba < nej.chyba) nej = { x, y, chyba };
    }
  }
  if (!nej) return null;

  const out = novyObraz(strana, strana);
  for (let dy = 0; dy < strana; dy++) {
    for (let dx = 0; dx < strana; dx++) {
      const z = ((nej.y + dy) * obraz.sirka + (nej.x + dx)) * 4;
      const k = (dy * strana + dx) * 4;
      out.body[k] = obraz.body[z];
      out.body[k + 1] = obraz.body[z + 1];
      out.body[k + 2] = obraz.body[z + 2];
      out.body[k + 3] = 255;
    }
  }
  return out;
}

/* ------------------------------------------- obrázek, jak ho chceme */

/**
 * Převzorkuje obrázek na daný rozměr (bilineárně).
 *
 * Model nemusí vrátit přesně ten rozměr, o který se žádalo — rozměr
 * zaokrouhlí, nebo ho při `size: auto` vybere sám. Výřez se ale vkládá
 * zpátky bod po bodu na místo, odkud se vzal, a obrázek o pár bodů jiný
 * by tam ležel posunutý a natažený: kravata by vyšla o kus vedle a
 * kontrola by ji pak označila „nesedí", aniž by bylo poznat proč.
 */
export function prevzorkuj(obraz: Obraz, sirka: number, vyska: number): Obraz {
  if (obraz.sirka === sirka && obraz.vyska === vyska) return obraz;
  const out = novyObraz(sirka, vyska);
  const sx = obraz.sirka / sirka;
  const sy = obraz.vyska / vyska;
  for (let y = 0; y < vyska; y++) {
    const fy = Math.min(obraz.vyska - 1, Math.max(0, (y + 0.5) * sy - 0.5));
    const y0 = Math.floor(fy);
    const y1 = Math.min(obraz.vyska - 1, y0 + 1);
    const ty = fy - y0;
    for (let x = 0; x < sirka; x++) {
      const fx = Math.min(obraz.sirka - 1, Math.max(0, (x + 0.5) * sx - 0.5));
      const x0 = Math.floor(fx);
      const x1 = Math.min(obraz.sirka - 1, x0 + 1);
      const tx = fx - x0;
      const a = (y0 * obraz.sirka + x0) * 4;
      const b = (y0 * obraz.sirka + x1) * 4;
      const c = (y1 * obraz.sirka + x0) * 4;
      const d = (y1 * obraz.sirka + x1) * 4;
      const k = (y * sirka + x) * 4;
      /*
       * Barva vážená průhledností (20. 12., halo kolem regaty): průhledné
       * body mají barvu černou nebo pozadí, ze kterého vrstva vznikla, a
       * prostým průměrem se okraj kusu obarvil jejich barvou.
       */
      const wa = (1 - tx) * (1 - ty) * obraz.body[a + 3];
      const wb = tx * (1 - ty) * obraz.body[b + 3];
      const wc = (1 - tx) * ty * obraz.body[c + 3];
      const wd = tx * ty * obraz.body[d + 3];
      const alfa = wa + wb + wc + wd;
      for (let s = 0; s < 3; s++) {
        out.body[k + s] = alfa > 0
          ? Math.round((obraz.body[a + s] * wa + obraz.body[b + s] * wb + obraz.body[c + s] * wc + obraz.body[d + s] * wd) / alfa)
          : Math.round((obraz.body[a + s] * (1 - tx) + obraz.body[b + s] * tx) * (1 - ty) + (obraz.body[c + s] * (1 - tx) + obraz.body[d + s] * tx) * ty);
      }
      out.body[k + 3] = Math.round(alfa);
    }
  }
  return out;
}

/** Má obrázek průhlednost — nebo je to fotka s pozadím? */
export function jePruhledny(obraz: Obraz): boolean {
  let pruhlednych = 0;
  const n = obraz.sirka * obraz.vyska;
  for (let i = 0; i < n; i++) if (obraz.body[i * 4 + 3] < 250) pruhlednych += 1;
  return pruhlednych > n * 0.01;
}

/**
 * Převládající barvy kraje obrázku — to je pozadí.
 *
 * Víc než jedna proto, že model, který průhlednost neumí, kreslí místo
 * ní často **šachovnici** (bílá a světle šedá) — „průhledné pozadí" zná
 * z obrázků, kde se tak průhlednost ukazuje. Vrací se barvy, které na
 * kraji zabírají aspoň osminu, a podíl kraje, který pokrývají.
 */
export function barvyKraje(obraz: Obraz): { barvy: [number, number, number][]; pokryti: number } {
  const { sirka, vyska, body } = obraz;
  const kraj: number[] = [];
  for (let x = 0; x < sirka; x++) kraj.push(x, (vyska - 1) * sirka + x);
  for (let y = 1; y < vyska - 1; y++) kraj.push(y * sirka, y * sirka + sirka - 1);
  const kose = new Map<number, { n: number; r: number; g: number; b: number }>();
  for (const i of kraj) {
    const r = body[i * 4]; const g = body[i * 4 + 1]; const b = body[i * 4 + 2];
    const klic = ((r >> 4) << 8) | ((g >> 4) << 4) | (b >> 4);
    const kos = kose.get(klic) ?? { n: 0, r: 0, g: 0, b: 0 };
    kos.n += 1; kos.r += r; kos.g += g; kos.b += b;
    kose.set(klic, kos);
  }
  const serazene = [...kose.values()].sort((a, b) => b.n - a.n);
  const barvy: [number, number, number][] = [];
  for (const kos of serazene) {
    if (kos.n < kraj.length / 8 || barvy.length >= 3) break;
    const barva: [number, number, number] = [
      Math.round(kos.r / kos.n), Math.round(kos.g / kos.n), Math.round(kos.b / kos.n)
    ];
    /* Sousední koše téže barvy (přechod přes hranici koše) se nepočítají dvakrát */
    if (barvy.some(one => vzdalenost(one, barva) < 30)) continue;
    barvy.push(barva);
  }
  let pokryto = 0;
  for (const i of kraj) {
    const bod: [number, number, number] = [body[i * 4], body[i * 4 + 1], body[i * 4 + 2]];
    if (barvy.some(one => vzdalenost(one, bod) <= MEZ_POZADI)) pokryto += 1;
  }
  return { barvy, pokryti: kraj.length ? pokryto / kraj.length : 0 };
}

function vzdalenost(a: [number, number, number], b: [number, number, number]): number {
  return Math.abs(a[0] - b[0]) + Math.abs(a[1] - b[1]) + Math.abs(a[2] - b[2]);
}

/**
 * Jak daleko od barvy pozadí ještě je pozadí. Šedesát přes tři složky —
 * vejde se do toho jemný přechod studiového pozadí, ale ne šedé tričko
 * na bílé (to je od bílé přes tři sta).
 */
const MEZ_POZADI = 60;

/**
 * Odstraní jednolité pozadí — pro model, který průhlednost nevrátí.
 *
 * ## Proč to tu je
 *
 * Na průhlednosti stojí všechno: silueta postavy, krk, pruhy, kde smí
 * kus ležet. Když model vrátí postavu na bílém, je pro kabinu silueta
 * celé plátno a postava neprojde kontrolou („zabírá skoro celé
 * plátno"). Některé modely průhledné pozadí neumí vůbec a rozhraní to
 * odmítne, jiné ho tiše ignorují.
 *
 * Pozadí se proto vyřízne samo: od kraje dovnitř, dokud je barva blízko
 * barvě kraje. Bere se jen to, co s krajem souvisí — bílá košile uprostřed
 * postavy zůstane, i když má barvu pozadí.
 *
 * Vrací `null`, když kraj jednolitý není (scéna, interiér). Hádat tam
 * nemá cenu: vyřízl by se kus postavy a nikdo by nepoznal, proč vrstvy
 * nesedí.
 */
export function odstranPozadi(obraz: Obraz): Obraz | null {
  if (jePruhledny(obraz)) return obraz;
  const { barvy, pokryti } = barvyKraje(obraz);
  if (!barvy.length || pokryti < 0.85) return null;
  const { sirka, vyska, body } = obraz;
  const n = sirka * vyska;
  const pozadi = new Uint8Array(n);
  const fronta = new Int32Array(n);
  let hlava = 0;
  let konec = 0;
  const blizko = (i: number): boolean => {
    const bod: [number, number, number] = [body[i * 4], body[i * 4 + 1], body[i * 4 + 2]];
    return barvy.some(one => vzdalenost(one, bod) <= MEZ_POZADI);
  };
  const pridej = (i: number) => {
    if (pozadi[i] || !blizko(i)) return;
    pozadi[i] = 255;
    fronta[konec++] = i;
  };
  for (let x = 0; x < sirka; x++) { pridej(x); pridej((vyska - 1) * sirka + x); }
  for (let y = 0; y < vyska; y++) { pridej(y * sirka); pridej(y * sirka + sirka - 1); }
  while (hlava < konec) {
    const i = fronta[hlava++];
    const x = i % sirka;
    const y = (i - x) / sirka;
    if (x > 0) pridej(i - 1);
    if (x < sirka - 1) pridej(i + 1);
    if (y > 0) pridej(i - sirka);
    if (y < vyska - 1) pridej(i + sirka);
  }

  const out = novyObraz(sirka, vyska);
  out.body.set(body);
  for (let i = 0; i < n; i++) {
    if (pozadi[i]) { out.body[i * 4 + 3] = 0; continue; }
    /*
     * Okraj postavy napůl průhledný. Bod na hraně je smíchaný s pozadím
     * a plně krycí by kolem postavy na tmavém saku nechal světlý lem.
     */
    const x = i % sirka;
    const y = (i - x) / sirka;
    const naHrane = (x > 0 && pozadi[i - 1]) || (x < sirka - 1 && pozadi[i + 1])
      || (y > 0 && pozadi[i - sirka]) || (y < vyska - 1 && pozadi[i + sirka]);
    if (naHrane) out.body[i * 4 + 3] = Math.min(out.body[i * 4 + 3], 150);
  }
  return out;
}

/**
 * Vrátí průhlednost dokreslenému výřezu, který přišel s pozadím.
 *
 * Výřez se posílá průhledný a vkládá se zpátky na průhlednou postavu.
 * Když model pozadí vyplní (bílou, šachovnicí), měřil by se posun
 * kroku proti bílé místo proti průhlednu a krok v okně by měl kolem
 * postavy obdélník. Pozadí se pozná podle toho, **kde bylo průhledné
 * na vstupu**: nejčastější barvy tam jsou to, čím ho model vyplnil.
 * Kraj výřezu se na to použít nedá — výřez často protíná postavu.
 */
export function obnovPruhlednost(vracene: Obraz, vstup: Obraz): Obraz {
  if (vracene.sirka !== vstup.sirka || vracene.vyska !== vstup.vyska) return vracene;
  if (jePruhledny(vracene) || !jePruhledny(vstup)) return vracene;
  const n = vstup.sirka * vstup.vyska;
  const kose = new Map<number, { n: number; r: number; g: number; b: number }>();
  let prazdnych = 0;
  for (let i = 0; i < n; i++) {
    if (vstup.body[i * 4 + 3] >= 128) continue;
    prazdnych += 1;
    const r = vracene.body[i * 4]; const g = vracene.body[i * 4 + 1]; const b = vracene.body[i * 4 + 2];
    const klic = ((r >> 4) << 8) | ((g >> 4) << 4) | (b >> 4);
    const kos = kose.get(klic) ?? { n: 0, r: 0, g: 0, b: 0 };
    kos.n += 1; kos.r += r; kos.g += g; kos.b += b;
    kose.set(klic, kos);
  }
  const barvy: [number, number, number][] = [];
  for (const kos of [...kose.values()].sort((a, b) => b.n - a.n)) {
    if (kos.n < prazdnych / 8 || barvy.length >= 3) break;
    const barva: [number, number, number] = [
      Math.round(kos.r / kos.n), Math.round(kos.g / kos.n), Math.round(kos.b / kos.n)
    ];
    if (!barvy.some(one => vzdalenost(one, barva) < 30)) barvy.push(barva);
  }
  if (!barvy.length) return vracene;
  const out = novyObraz(vracene.sirka, vracene.vyska);
  out.body.set(vracene.body);
  for (let i = 0; i < n; i++) {
    if (vstup.body[i * 4 + 3] >= 128) continue;
    const bod: [number, number, number] = [vracene.body[i * 4], vracene.body[i * 4 + 1], vracene.body[i * 4 + 2]];
    if (barvy.some(one => vzdalenost(one, bod) <= MEZ_POZADI)) out.body[i * 4 + 3] = 0;
  }
  return out;
}
