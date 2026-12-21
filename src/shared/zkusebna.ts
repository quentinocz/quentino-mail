/**
 * Zkušební kabina — jak produkty vypadají na modelu.
 *
 * ## Co to je
 *
 * Zákazník si na e-shopu otevře okno, ve kterém stojí postava v obleku, a
 * může si ji přestavět: hubenější, vyšší, starší, dítě, jiná barva vlasů,
 * fousy, přesná barva obleku a košile, vesta ano či ne. Ke každému kusu si
 * vybere skutečný produkt z katalogu, vzhledy si ukládá, srovnává a jedním
 * klikem je dává do košíku.
 *
 * ## Proč se to skládá z vrstev a nekreslí se to AI na vyžádání
 *
 * Nechat obrázek dogenerovat ve chvíli, kdy si zákazník klikne na jinou
 * barvu, znamená čekání v sekundách a platbu za každé zobrazení. To jde
 * přímo proti tomu, k čemu kabina je: aby se dalo rychle zkoušet. Vrstvy
 * se proto vygenerují **jednou dopředu** a prohlížeč je jen skládá na
 * plátno — přebarvení je okamžité a nic se při něm nestahuje.
 *
 * ## Proč je stínová mapa a ne hotová barva
 *
 * „Přesná barva obleku" znamená libovolnou barvu, ne výběr z osmi. Vrstva
 * se proto neukládá obarvená, ale jako **mapa světla**: šedý obrázek, kde
 * polotón je samotná látka, tmavší místa jsou záhyby a světlejší odlesky.
 * Prohlížeč pod ni podloží zvolenou barvu a složí je režimem `hard-light`,
 * u kterého polotón vydá **přesně zvolenou barvu** a záhyby i odlesky
 * zůstanou. Kdyby se násobilo, byla by každá barva tmavší, než jakou si
 * zákazník vybral, a světlé odstíny by vůbec nešly.
 *
 * ## Proč je tenhle soubor ve sdílené části
 *
 * Totéž pořadí vrstev a tytéž výpočty potřebují tři strany: okno aplikace,
 * kde se vizuály schvalují, generování vrstev v hlavním procesu (pořadí
 * vrstev je zároveň pořadí, v jakém se postava dooblékává) a skript na
 * e-shopu. Rozejít se smí jedině tak, že si zákazník uvidí něco jiného,
 * než co bylo schválené.
 */

/* ---------------------------------------------------------------- postavy */

/** Věková skupina. Každá má vlastní kresbu postavy, protože se liší tvarem. */
export type ZkVek = 'kojenec' | 'dite' | 'dospely';

/** Tělesný typ. Taky vlastní kresba — hubeného nejde vyrobit zúžením. */
export type ZkTelo = 'hubeny' | 'bezny' | 'silny';

export const ZK_VEKY: Record<ZkVek, { nazev: string; popis: string; roky: [number, number]; vyska: [number, number] }> = {
  kojenec: { nazev: 'Kojenec', popis: 'Do dvou let — šaty na křtiny a svatby.', roky: [0, 2], vyska: [50, 92] },
  dite: { nazev: 'Dítě', popis: 'Od dvou do patnácti let.', roky: [2, 15], vyska: [86, 175] },
  dospely: { nazev: 'Dospělý', popis: 'Od patnácti let.', roky: [15, 99], vyska: [155, 205] }
};

export const ZK_TELA: Record<ZkTelo, { nazev: string; popis: string }> = {
  hubeny: { nazev: 'Štíhlý', popis: 'Úzká ramena i pas, slim střih sedne.' },
  bezny: { nazev: 'Běžný', popis: 'Nejčastější postava.' },
  silny: { nazev: 'Silnější', popis: 'Širší pas než ramena, sako na dva knoflíky.' }
};

/**
 * Jedna vykreslená postava. Kombinace věku a těla — výška už ne.
 *
 * Výška se dělá **měřítkem**, ne vlastní kresbou: o pět centimetrů vyšší
 * člověk má tytéž proporce, jen je větší, a vygenerovat kvůli každé výšce
 * vlastní sadu vrstev by znamenalo desetkrát tolik obrázků bez rozdílu,
 * který by někdo poznal.
 */
export interface ZkPostava {
  id: string;
  vek: ZkVek;
  telo: ZkTelo;
  /** Výška, pro kterou je kresba udělaná. Od ní se počítá měřítko. */
  vyskaCm: number;
  /** Rozměr plátna v bodech. Všechny vrstvy postavy ho mají stejný. */
  sirka: number;
  vyska: number;
  /** Kde na plátně stojí chodidla a kde je temeno — kvůli měřítku výšky. */
  temeno: number;
  podrazka: number;
  hotovo: boolean;
}

export function postavaId(vek: ZkVek, telo: ZkTelo): string {
  return `${vek}-${telo}`;
}

/**
 * Měřítko pro zvolenou výšku.
 *
 * Postava se zvětší od chodidel, ne od středu plátna — jinak by vyšší
 * model vyrostl i do země. Rozsah je schválně úzký: dvakrát vyšší postava
 * ze stejné kresby vypadá jako karikatura, takže se kraje zkrotí.
 */
export function vyskaMeritko(p: Pick<ZkPostava, 'vyskaCm'>, vyskaCm: number): number {
  const podil = vyskaCm / Math.max(1, p.vyskaCm);
  return Math.max(0.82, Math.min(1.18, podil));
}

/* ---------------------------------------------------------------- vrstvy */

/**
 * Druh vrstvy. Pořadí v `ZK_VRSTVY` je zároveň pořadí odspodu nahoru —
 * a zároveň pořadí, v jakém se postava při generování dooblékává.
 */
export type ZkVrstvaTyp =
  | 'postava' | 'boty' | 'kalhoty' | 'kosile'
  | 'pasek' | 'ksandy' | 'kravata' | 'vesta' | 'sako' | 'kapesnicek';

export interface ZkVrstvaDef {
  typ: ZkVrstvaTyp;
  nazev: string;
  /** Jedna věta pro zákazníka. */
  popis: string;
  /**
   * Barví se stínovou mapou (`true`), nebo se kreslí, jak je (`false`).
   *
   * Postava se nebarví: pleť, oči a rysy nejsou jedna barva.
   */
  barvitelna: boolean;
  /** Bez téhle vrstvy se obejde — vesta, kšandy, kapesníček. */
  nepovinna: boolean;
  /**
   * Varianty, které se generují zvlášť. Každá vzniká z téže předchozí
   * vrstvy, takže se dají mezi sebou přepínat bez dalšího generování.
   */
  varianty: { id: string; nazev: string }[];
  /**
   * Je to **naše zboží**, nebo jen kulisa?
   *
   * Quentino prodává doplňky: kravaty, motýlky, kšandy, kapesníčky.
   * Oblek, košili a kalhoty neprodává — zákazník si je v kabině nastaví
   * jen přibližně podle toho, co má doma, aby viděl, na čem ten doplněk
   * bude. Je to rozdíl, který se táhne celou kabinou: u kulisy se vybírá
   * **barva**, u zboží se vybírá **konkrétní kus** i se svým vzorem.
   * Vybírat motýlka jako odstín by znamenalo ukázat zákazníkovi něco,
   * co si nemůže koupit.
   *
   * Vrstva, která je zboží, ale nemá v katalogu jediný produkt, se chová
   * jako kulisa — jinak by se nedala nastavit vůbec.
   */
  zbozi: boolean;
  /**
   * Podle čeho se k vrstvě hledá produkt v katalogu. Slova se porovnávají
   * s názvem a kategorií — přiřazení pak ještě potvrzuje člověk. U kulisy
   * je seznam prázdný: produkt se k ní přiřadit nemá jak.
   */
  slova: string[];
  /**
   * Kde na postavě kus leží a kolik jí zabírá.
   *
   * Je to **mez na nepovedené generování**, ne kosmetika. Vrstva vzniká
   * jako rozdíl dvou kroků, a když model mezi kroky překreslí ruku nebo
   * posune stín, vyjde z toho maska u kolen, přestože se oblékalo sako.
   * Okem na malém náhledu to projde; tady to nemá kudy. Hodnoty jsou
   * díly výšky a plochy postavy, takže platí pro dospělého i pro dítě.
   */
  kontrola: { odY: number; doY: number; podilOd: number; podilDo: number };
  /**
   * Co se kreslí při základním běhu a co až na vyžádání.
   *
   * Postava má přes dvacet vrstev a každá stojí peníze. Většina z nich
   * přitom na prodej nemá vliv: čtyři druhy vousů ani dvoje sako jsou
   * vzhled modela, ne zboží. Základní běh proto nakreslí **všechny
   * doplňky** (ty se prodávají a každý má jiný tvar), **jednu podobu
   * kulisy** (oblek si zákazník stejně přebarví) a **žádné vousy**.
   * Zbytek se dá dogenerovat kdykoli potom, jeden po druhém.
   */
  zakladni: 'vse' | 'prvni' | 'zadna';
  /**
   * Komu se tenhle kus negeneruje.
   *
   * Plnovous na kojenci není vtip, je to tři zaplacené obrázky k ničemu —
   * a v nabídce pro zákazníka volba, která nemá co udělat.
   */
  nePro?: ZkVek[];
  /**
   * Kde na modelu je citlivé místo — díl šířky a výšky obrázku.
   *
   * Zákazník nemá hledat doplněk v seznamu. Má si ho **všimnout na
   * modelu**: v klopě chybí kapesníček, tak se na to místo klikne.
   * Proto to má jen zboží — na kulisu se neklikne, ta se nekupuje.
   *
   * Souřadnice jsou z pohledu diváka, ne modela: kapesníček je v levé
   * klopě saka, což je na obrázku **vpravo**. Body jsou taky schválně
   * rozházené do výšky: postava je na mobilu úzká a tři puntíky ve
   * stejné výšce se překryly natolik, že se nedalo kliknout na ten
   * prostřední.
   */
  bod?: { x: number; y: number };
  /** Pobídka u bodu — krátká, konkrétní, bez vykřičníku. */
  pobidka?: string;
  /**
   * Zboží se nekreslí modelem, ale **šablonou** — tvarem spočítaným
   * v aplikaci z rozměrů výrobku a z bodů na postavě (límec, pas, kapsa).
   *
   * Patrik (23. 11.): vrstvy od modelu na sebe nepasovaly. Model vrací
   * pokaždé nový obrázek, ne tentýž s kravatou navíc — a kravata 6 cm
   * proti 8 cm, kšandy 2,5 proti 3,5 cm nebo dětský motýlek proti
   * pánskému jsou rozdíly, které model nedodrží. Šablona je zadarmo,
   * sedí na bod a má přesně tu šířku, kterou má výrobek v katalogu.
   */
  sablona?: boolean;
  /**
   * Varianta, která se nekreslí zvlášť, ale **vyřízne se z obrázku
   * postavy**: postava se kreslí rovnou v košili, kalhotách a botách,
   * každý kus v jiné kreslicí barvě. Co je z jednoho obrázku, na sebe
   * sedí z principu.
   */
  zPostavy?: string;
}

export const ZK_VRSTVY: ZkVrstvaDef[] = [
  {
    typ: 'postava', nazev: 'Postava', popis: 'Model, na kterém se zkouší.',
    barvitelna: false, nepovinna: false, zbozi: false, slova: [],
    zakladni: 'prvni',
    kontrola: { odY: 0, doY: 1, podilOd: 0.1, podilDo: 0.8 },
    varianty: [{ id: 'zaklad', nazev: 'Základ' }]
  },
  {
    typ: 'boty', nazev: 'Boty', popis: 'Nastav přibližně podle svých bot.',
    /* Povinné: boty jsou v obrázku postavy a bez vrstvy by zůstaly v kreslicí barvě */
    barvitelna: true, nepovinna: false, zbozi: false, slova: [],
    zakladni: 'prvni', zPostavy: 'spolecenske',
    kontrola: { odY: 0.84, doY: 1.01, podilOd: 0.006, podilDo: 0.14 },
    varianty: [{ id: 'spolecenske', nazev: 'Společenské' }]
  },
  {
    typ: 'kalhoty', nazev: 'Kalhoty', popis: 'Nastav přibližně podle svých kalhot.',
    barvitelna: true, nepovinna: false, zbozi: false, slova: [],
    zakladni: 'prvni', zPostavy: 'oblekove',
    kontrola: { odY: 0.4, doY: 1.01, podilOd: 0.18, podilDo: 0.64 },
    varianty: [{ id: 'oblekove', nazev: 'Oblekové' }]
  },
  {
    typ: 'kosile', nazev: 'Košile', popis: 'Nastav přibližně podle své košile.',
    barvitelna: true, nepovinna: false, zbozi: false, slova: [],
    zakladni: 'prvni', zPostavy: 'klasicka',
    kontrola: { odY: 0.1, doY: 0.7, podilOd: 0.18, podilDo: 0.7 },
    varianty: [
      { id: 'klasicka', nazev: 'Klasický límec' },
      { id: 'stojacek', nazev: 'Stojáček' }
    ]
  },
  /*
   * Pásek tu není: Quentino pásky neprodává (v nabídce e-shopu nejsou)
   * a kulisa ho nepotřebuje — ke kšandám se pásek nenosí. Typ zůstává
   * v seznamu typů kvůli vzhledům uloženým dřív.
   */
  {
    typ: 'ksandy', nazev: 'Kšandy', popis: 'Vyber si konkrétní kšandy.',
    barvitelna: true, nepovinna: true, zbozi: true, slova: ['kšand', 'ksand', 'šle', 'sle', 'suspender', 'brace', 'hosenträger'],
    zakladni: 'vse', sablona: true,
    bod: { x: 0.32, y: 0.38 }, pobidka: 'Kšandy k tomu?',
    kontrola: { odY: 0.13, doY: 0.6, podilOd: 0.004, podilDo: 0.22 },
    /* Šířky přesně podle katalogu: 2,5 cm (33 kusů), 3,5 cm (89), 4 cm (4) */
    varianty: [
      { id: 'uzke', nazev: 'Úzké 2,5 cm' },
      { id: 'siroke', nazev: 'Široké 3,5 cm' },
      { id: 'extra', nazev: 'Extra široké 4 cm' }
    ]
  },
  {
    typ: 'kravata', nazev: 'Kravata nebo motýlek', popis: 'Vyber si konkrétní kravatu, motýlka nebo regatu.',
    barvitelna: true, nepovinna: true, zbozi: true, slova: ['kravat', 'motýl', 'motyl', 'tie', 'krawatte', 'regat'],
    zakladni: 'vse', sablona: true,
    bod: { x: 0.5, y: 0.2 }, pobidka: 'Kravatu nebo motýlka?',
    kontrola: { odY: 0.11, doY: 0.52, podilOd: 0.001, podilDo: 0.09 },
    /*
     * Šířky kravat z filtru e-shopu: 5 cm (22), 6 cm (14 + všech 53
     * dětských), 7 cm (190), 8 cm (20), 9 cm (5). Varianta „kravata" je
     * ta nejčastější sedmička — tak se jmenovala i dřív a uložené vzhledy
     * zůstanou platné. Motýlek pánský 12 × 5,5 cm podle popisu v e-shopu,
     * dětský a „MINI" menší.
     */
    varianty: [
      { id: 'kravata', nazev: 'Kravata 7 cm' },
      { id: 'kravata-5', nazev: 'Kravata 5 cm' },
      { id: 'kravata-6', nazev: 'Kravata 6 cm' },
      { id: 'kravata-8', nazev: 'Kravata 8 cm' },
      { id: 'kravata-9', nazev: 'Kravata 9 cm' },
      { id: 'pletena', nazev: 'Pletená kravata' },
      { id: 'motylek', nazev: 'Motýlek' },
      { id: 'motylek-detsky', nazev: 'Dětský motýlek' },
      { id: 'motylek-mini', nazev: 'Motýlek MINI' },
      { id: 'regata', nazev: 'Regata' }
    ]
  },
  {
    typ: 'vesta', nazev: 'Vesta', popis: 'Nastav přibližně podle své vesty, nebo ji nech být.',
    barvitelna: true, nepovinna: true, zbozi: false, slova: [],
    zakladni: 'prvni',
    kontrola: { odY: 0.14, doY: 0.64, podilOd: 0.045, podilDo: 0.44 },
    varianty: [{ id: 'klasicka', nazev: 'Klasická' }]
  },
  {
    typ: 'sako', nazev: 'Sako', popis: 'Nastav přibližně podle svého saka.',
    barvitelna: true, nepovinna: true, zbozi: false, slova: [],
    zakladni: 'prvni',
    kontrola: { odY: 0.08, doY: 0.76, podilOd: 0.22, podilDo: 0.86 },
    varianty: [
      { id: 'jednoradove', nazev: 'Jednořadové' },
      { id: 'dvouradove', nazev: 'Dvouřadové' }
    ]
  },
  {
    typ: 'kapesnicek', nazev: 'Kapesníček', popis: 'Vyber si konkrétní kapesníček.',
    barvitelna: true, nepovinna: true, zbozi: true, slova: ['kapesní', 'kapesni', 'pochette', 'pocket square', 'einstecktuch'],
    zakladni: 'vse', sablona: true,
    bod: { x: 0.68, y: 0.29 }, pobidka: 'Kapesníček do klopy?',
    kontrola: { odY: 0.18, doY: 0.46, podilOd: 0.0003, podilDo: 0.035 },
    varianty: [{ id: 'spicka', nazev: 'Do špičky' }]
  }
];

/**
 * Rozměry zboží pro šablonu — ve skutečných centimetrech.
 *
 * Šablona se kreslí v měřítku postavy (body na centimetr z výšky
 * postavy), takže 6 cm dětská kravata je na dítěti opravdu užší než
 * sedmička na dospělém a pánský motýlek na kojenci by byl vidět jako
 * příliš velký — přesně jako ve skutečnosti.
 */
export interface ZkSablona {
  tvar: 'kravata' | 'pletena' | 'motylek' | 'regata' | 'ksandy' | 'kapesnicek';
  /** Šířka v nejširším místě (kravata, kšandy) nebo celého motýlka. */
  sirkaCm: number;
  /** Výška motýlka, výška špičky kapesníčku. */
  vyskaCm?: number;
}

export const ZK_SABLONY: Record<string, ZkSablona> = {
  'kravata:kravata': { tvar: 'kravata', sirkaCm: 7 },
  'kravata:kravata-5': { tvar: 'kravata', sirkaCm: 5 },
  'kravata:kravata-6': { tvar: 'kravata', sirkaCm: 6 },
  'kravata:kravata-8': { tvar: 'kravata', sirkaCm: 8 },
  'kravata:kravata-9': { tvar: 'kravata', sirkaCm: 9 },
  'kravata:pletena': { tvar: 'pletena', sirkaCm: 5.5 },
  'kravata:motylek': { tvar: 'motylek', sirkaCm: 12, vyskaCm: 5.5 },
  /*
   * Patrik (26. 11.): „šablona je o dost větší než motýlek v reálu".
   * Rozměry z popisů na e-shopu (feed 18. 11.): dětský nejčastěji
   * 9 × 4,5 cm (75×, pak 10 × 4 a 10 × 5), MINI 6 × 4 cm (všech 38).
   * Dřív tu bylo 10 × 4,8 a 8,5 × 4 — MINI o polovinu plochy větší.
   */
  'kravata:motylek-detsky': { tvar: 'motylek', sirkaCm: 9, vyskaCm: 4.5 },
  'kravata:motylek-mini': { tvar: 'motylek', sirkaCm: 6, vyskaCm: 4 },
  'kravata:regata': { tvar: 'regata', sirkaCm: 10, vyskaCm: 30 },
  'ksandy:uzke': { tvar: 'ksandy', sirkaCm: 2.5 },
  'ksandy:siroke': { tvar: 'ksandy', sirkaCm: 3.5 },
  'ksandy:extra': { tvar: 'ksandy', sirkaCm: 4 },
  'kapesnicek:spicka': { tvar: 'kapesnicek', sirkaCm: 8.5, vyskaCm: 4.4 }
};

export function sablonaPro(typ: ZkVrstvaTyp, varianta: string): ZkSablona | null {
  return ZK_SABLONY[`${typ}:${varianta}`] ?? null;
}

/**
 * Rodina varianty — co se dá nabídnout místo toho, co je na modelu.
 *
 * Varianta říká, **jak široká** kravata je, aby šablona měla správný
 * tvar. Pro nabídku „vyměnit za jinou" ale šířka nerozhoduje: kdo má na
 * modelu sedmičku, chce vidět i šestky. Motýlek místo kravaty už ale
 * nabídnout nejde — to je jiný kus, ne jiný kus téhož.
 */
export function rodinaVarianty(typ: ZkVrstvaTyp | string, varianta: string): string {
  if (typ !== 'kravata') return String(typ);
  if (varianta.startsWith('motylek')) return 'motylek';
  if (varianta === 'regata') return 'regata';
  return 'kravata';
}

/**
 * Varianta zboží podle rozměru z katalogu.
 *
 * Kravaty mají šířku v parametrech („Šířka: 7cm"), kšandy taky
 * („2,5cm"); motýlek má rozměr jen v popisu („Rozměry: 12 × 5,5 cm").
 * Bere se nejbližší šablona — e-shop může mít i 7,5 cm a pro tu
 * neexistuje vlastní, ale osmička je o půl centimetru vedle, ne o tři.
 */
export function variantaPodleRozmeru(
  typ: ZkVrstvaTyp,
  rodina: string,
  rozmer: { sirkaCm?: number; vyskaCm?: number }
): string {
  const kandidati = Object.entries(ZK_SABLONY)
    .filter(([klic]) => klic.startsWith(`${typ}:`))
    .map(([klic, s]) => ({ varianta: klic.slice(typ.length + 1), s }))
    .filter(one => rodinaVarianty(typ, one.varianta) === rodina && one.varianta !== 'pletena');
  if (!kandidati.length || !rozmer.sirkaCm) return '';
  kandidati.sort((a, b) => Math.abs(a.s.sirkaCm - rozmer.sirkaCm!) - Math.abs(b.s.sirkaCm - rozmer.sirkaCm!));
  return kandidati[0].varianta;
}

/** Patří tahle varianta do základního běhu? */
export function doZakladu(def: ZkVrstvaDef, varianta: string): boolean {
  if (def.zakladni === 'vse') return true;
  if (def.zakladni === 'zadna') return false;
  return def.varianty[0]?.id === varianta;
}

/**
 * Jakým dílem plochy postavy se kus kreslí — odhad ceny jednoho obrázku.
 *
 * Modelu se posílá jen výřez kolem toho, co se obléká, a obrázek se platí
 * podle plochy. Kravata na výřezu hrudníku tedy stojí zlomek toho, co
 * kravata na celé postavě. Číslo je orientační (přesný výřez závisí na
 * tom, kde postava na plátně stojí), ale na odhad před kliknutím stačí.
 */
export function dilPlochy(typ: ZkVrstvaTyp, volneRozmery = true): number {
  if (typ === 'postava') return 1;
  const k = vrstvaDef(typ).kontrola;
  /* Pruh kusu, rezerva kolem mezí a okraj výřezu nahoru i dolů */
  const vyska = Math.min(1, (k.doY - k.odY) + 2 * 0.07 + 2 * 0.06);
  if (!volneRozmery) {
    /* Starší modely berou jen tři rozměry: na plátně na výšku zbývá
       čtverec (dvě třetiny plochy), a kam se pruh nevejde, jde celé */
    return vyska <= 0.66 ? 0.67 : 1;
  }
  /*
   * Spodní mez není naše volba: rozhraní menší obrázek než 0,65 megabodu
   * nevezme, což je z plátna 1024×1536 zhruba čtyřiačtyřicet procent.
   */
  return Math.max(0.45, Math.min(1, Math.round(vyska * 100) / 100));
}

export function vrstvaDef(typ: ZkVrstvaTyp): ZkVrstvaDef {
  const found = ZK_VRSTVY.find(one => one.typ === typ);
  if (!found) throw new Error(`Neznámá vrstva ${typ}`);
  return found;
}

/** Pořadí odspodu nahoru. Je to totéž pořadí, v jakém se postava oblékala. */
export const ZK_PORADI: ZkVrstvaTyp[] = ZK_VRSTVY.map(one => one.typ);

/**
 * Barvy, ve kterých se kusy skládají do podkladu pro další kus.
 *
 * Když model kreslí kravatu, má ji kreslit na košili — ne na tričko.
 * Podklad se proto neskládá z obrázků od modelu, ale z vrstev, které
 * už máme, obarvených na něco obvyklého.
 */
export const ZK_PODKLAD_HEX: Partial<Record<ZkVrstvaTyp, string>> = {
  boty: '#3b2b22',
  kalhoty: '#2f3540',
  kosile: '#f2f2ee',
  vesta: '#2a3142',
  sako: '#232a3a'
};

/**
 * Jedna hotová vrstva: obrázek pro jednu postavu, jeden druh a jednu variantu.
 *
 * `soubor` je PNG, kde barva je buď skutečná (postava), nebo mapa světla
 * (všechno barvitelné) a průhlednost říká, kde kus látky je.
 */
export interface ZkVrstva {
  postava: string;
  typ: ZkVrstvaTyp;
  varianta: string;
  soubor: string;
  /** Veřejná adresa, odkud si ji vezme e-shop. Prázdná, dokud se nenahraje. */
  url: string;
  sirka: number;
  vyska: number;
  /** Kolik plátna vrstva zabírá — podle toho se pozná nepovedené generování. */
  podil: number;
  /** Obdélník, ve kterém vrstva leží. Kvůli kontrole, že kus sedí, kam patří. */
  okraje: { x: number; y: number; w: number; h: number };
  stav: 'ceka' | 'hotovo' | 'nesedi' | 'schvaleno';
  /** Co se na vrstvě nepovedlo, česky. */
  potiz: string;
  zadani: string;
  kdy: string;
  /**
   * Kovové části šablony (spony a posuvky kšand) jako zvláštní obrázek.
   * Nebarví se látkou: stříbrná spona obarvená vínovou vypadala jako
   * kus růžového plastu.
   */
  kov?: string;
}

/**
 * Co AI poznala na fotkách produktu.
 *
 * Patrik (23. 11.): „nebude lepší, když textury bude nějak zpracovávat
 * AI? Aby to poznalo, co je na fotce produktu". AI tu **neplní roli
 * malíře, ale oka**: řekne, co na fotce je a kde je na každém kusu
 * rovný kus látky. Pixely se pak berou ze skutečné fotky — vzor na
 * modelu je ten, který zákazník kupuje, ne vymyšlený.
 */
/** Co je na fotce produktu — podle toho se fotka použije. */
export type ZkDruhFotky = 'detail' | 'cely' | 'na_modelu' | 'sada' | 'baleni' | 'jine';

export const ZK_DRUHY_FOTEK: Record<ZkDruhFotky, string> = {
  detail: 'detail látky', cely: 'celý výrobek', na_modelu: 'na modelu', sada: 'sada', baleni: 'balení', jine: 'jiné'
};

export interface ZkRozpoznanyKus {
  /** Co to je: kravata, motylek, regata, pletena, ksandy, kapesnicek, nebo jine (knoflíčky, krabička). */
  druh: string;
  popis: string;
  /** Kam na model patří — prázdné u věcí, které na model nepatří. */
  typ: ZkVrstvaTyp | '';
  /** −1 hlavní kus, jinak pořadí v sadě; null = nepoužitý. */
  cast: number | null;
  jistota: number;
  /** Odkud se vzala látka: z fotky, dokreslená AI, jen barva. */
  zdroj: 'fotka' | 'ai' | 'barva';
  /** Výřez z fotky, ze kterého se látka vzala (malý náhled pro kontrolu). */
  vyrez: string;
  /** Pořadí fotky, ze které je látka. */
  foto?: number;
  /** Kde na té fotce celý kus leží: [x, y, w, h] v podílech 0–1 (sady: motýlek, kapesníček). */
  ram?: number[];
  /** Jaký vzor AI viděla: jednobarevny, drobny, vyrazny. */
  vzor?: string;
  /**
   * Měřítko vzoru: přes co se měřilo (cm), kolik to bylo bodů fotky,
   * jestli změřeno z pixelů (jinak jen čára od AI) a kolik opakování
   * motivu AI napočítala napříč.
   */
  mira?: { cm: number; bodu: number; zMereni: boolean; motivu: number | null; co: string };
  /** Kontrola měřítka: vlevo fotka, vpravo vzorek z kabiny — ve stejném měřítku. */
  kontrolaMeritka?: string;
}

export interface ZkRozpoznani {
  kdy: string;
  model: string;
  /** 2 = s měřením vzoru a rolemi fotek (25. 11.); starší se rozpoznají znovu. */
  verze?: number;
  /** Fotky produktu v pořadí, jak je AI viděla, a co na nich je. */
  fotky?: { url: string; druh: ZkDruhFotky }[];
  kusy: ZkRozpoznanyKus[];
  /** Česky, co s tím: „na fotce je navíc kapesníček", „motýlek jsem nenašel"… */
  poznamky: string[];
}

/** Další kus sady — kšandy s motýlkem, kravata s kapesníčkem. */
export interface ZkCast {
  typ: ZkVrstvaTyp;
  varianta: string;
  hex: string;
  vzorek: string;
  vzorekCm?: number;
  /** Vzorek je roh výrobku (kapesníček), kreslí se jednou přes celý tvar, ne dlaždicově. */
  vzorekRoh?: boolean;
  /** Kus vykreslený na modelu: postava → [adresa, x, y, š, v] v bodech postavy. */
  vykresleni?: Record<string, [string, number, number, number, number]>;
}

/* ---------------------------------------------------------------- barvy */

/**
 * Nabídka barev. Je to **nabídka**, ne omezení: zákazník si může vybrat
 * i přesnou barvu, tahle je jen pro ty, kdo nechtějí ladit kolečkem.
 */
export const ZK_BARVY: { id: string; nazev: string; hex: string }[] = [
  { id: 'cerna', nazev: 'Černá', hex: '#1b1b1d' },
  { id: 'antracit', nazev: 'Antracitová', hex: '#3a3d42' },
  { id: 'tmavesira', nazev: 'Tmavě šedá', hex: '#55595f' },
  { id: 'sira', nazev: 'Světle šedá', hex: '#9aa0a6' },
  { id: 'namornicka', nazev: 'Námořnická modrá', hex: '#1f2d4d' },
  { id: 'modra', nazev: 'Modrá', hex: '#2d4a7c' },
  { id: 'svetlemodra', nazev: 'Světle modrá', hex: '#7d9dc4' },
  { id: 'lahvova', nazev: 'Lahvově zelená', hex: '#20402f' },
  { id: 'salvejova', nazev: 'Šalvějová', hex: '#acc2ab' },
  { id: 'burgundska', nazev: 'Burgundská', hex: '#5b1d26' },
  { id: 'cervena', nazev: 'Červená', hex: '#9c2b2b' },
  { id: 'hneda', nazev: 'Hnědá', hex: '#5a4231' },
  { id: 'bezova', nazev: 'Béžová', hex: '#c8b394' },
  { id: 'smetanova', nazev: 'Smetanová', hex: '#efe7d8' },
  { id: 'bila', nazev: 'Bílá', hex: '#f6f6f4' }
];

export const ZK_VLASY: { id: string; nazev: string; hex: string }[] = [
  { id: 'cerne', nazev: 'Černé', hex: '#1d1a19' },
  { id: 'tmavehnede', nazev: 'Tmavě hnědé', hex: '#3b2a20' },
  { id: 'hnede', nazev: 'Hnědé', hex: '#6b4a32' },
  { id: 'svetlehnede', nazev: 'Světle hnědé', hex: '#977257' },
  { id: 'blond', nazev: 'Blond', hex: '#c8a86a' },
  { id: 'ryse', nazev: 'Rusé', hex: '#a9542a' },
  { id: 'sede', nazev: 'Prošedivělé', hex: '#9b9792' },
  { id: 'bile', nazev: 'Bílé', hex: '#ddd9d2' }
];

/** Šestnáctkový zápis barvy na složky. Vrátí null, když to barva není. */
export function hexNaRgb(hex: string): { r: number; g: number; b: number } | null {
  const text = String(hex || '').trim().replace(/^#/, '');
  const full = text.length === 3 ? text.split('').map(one => one + one).join('') : text;
  if (!/^[0-9a-fA-F]{6}$/.test(full)) return null;
  return {
    r: parseInt(full.slice(0, 2), 16),
    g: parseInt(full.slice(2, 4), 16),
    b: parseInt(full.slice(4, 6), 16)
  };
}

export function rgbNaHex(r: number, g: number, b: number): string {
  const one = (v: number) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, '0');
  return `#${one(r)}${one(g)}${one(b)}`;
}

/**
 * Jak světlá barva je, s vahami podle oka (zelená svítí nejvíc).
 *
 * Používá se na dvě věci: aby text na barevném kolečku byl čitelný, a aby
 * se poznalo, že si zákazník vybral černou košili k černému obleku —
 * to si zaslouží slovo, ne mlčení.
 */
export function svetlost(hex: string): number {
  const rgb = hexNaRgb(hex);
  if (!rgb) return 0;
  return (0.2126 * rgb.r + 0.7152 * rgb.g + 0.0722 * rgb.b) / 255;
}

/**
 * Složení jednoho bodu stínové mapy se zvolenou barvou — režim `hard-light`.
 *
 * Polotón (128) vydá **přesně** zvolenou barvu, tmavší místa ztmaví,
 * světlejší vytáhnou k bílé. Přesně to dělá prohlížeč na plátně; tady je
 * to proto, aby se dalo spočítat i mimo něj a ověřit, že se obě strany
 * nerozcházejí.
 */
export function hardLight(barva: number, stin: number): number {
  const c = barva / 255;
  const s = stin / 255;
  const out = s <= 0.5 ? 2 * c * s : 1 - 2 * (1 - c) * (1 - s);
  return Math.max(0, Math.min(255, Math.round(out * 255)));
}

/** Polotón mapy světla. Osm bitů nemá 127,5, tak je to 128. */
export const ZK_POLOTON = 128;

/**
 * Barva, kterou se podloží plátno, aby po složení vyšla **přesně** ta
 * zvolená.
 *
 * Neutrální bod režimu `hard-light` leží na 127,5 a ten se do osmi bitů
 * zapsat nedá — mapa světla má proto polotón 128 a výsledek vychází
 * o jeden stupeň světleji. Jeden stupeň z 255 nikdo nepozná, jenže
 * „přesná barva obleku" je přesně to, k čemu kabina je: zákazník si
 * vybere odstín a čeká ten odstín, ne odstín skoro. Barva se proto
 * o ten stupeň předem posune zpátky; u polotónu pak vyjde na jedničku.
 *
 * Úplně černá se posunout nedá (vyšla by pod nulu), takže z té zbude
 * jednička místo nuly. To je rozdíl, který nemá kde se projevit.
 */
export function barvaPodMapu(hex: string, poloton = ZK_POLOTON): { r: number; g: number; b: number } {
  const rgb = hexNaRgb(hex) ?? { r: 0, g: 0, b: 0 };
  const s = poloton / 255;
  const uprav = (slozka: number) => {
    const t = slozka / 255;
    const c = s <= 0.5
      ? (s > 0 ? t / (2 * s) : t)
      : 1 - (1 - t) / (2 * (1 - s));
    return Math.max(0, Math.min(255, Math.round(c * 255)));
  };
  return { r: uprav(rgb.r), g: uprav(rgb.g), b: uprav(rgb.b) };
}

/* ---------------------------------------------------------------- vzhled */

/** Co má postava na sobě v jednom kusu. */
export interface ZkKus {
  /** Která varianta vrstvy — kravata nebo motýlek. */
  varianta: string;
  /** Barva, kterou si zákazník vybral. */
  hex: string;
  /** Kód produktu z katalogu. Prázdné = jen barva, bez konkrétního produktu. */
  produkt?: string;
  /**
   * Kolik kusů z téhle věci do košíku.
   *
   * Nula je plnohodnotná odpověď: vzhled se dělá i pro to, aby se na něm
   * **vybíralo**, a kus, který na modelu zůstane, ale nekupuje se,
   * je běžný případ (vlastní kravata, jen si k ní vybírám kapesníček).
   */
  pocet?: number;
  /** Vybraná velikost — kód varianty produktu. Jen u toho, co velikosti má. */
  velikost?: string;
}

/** Jak se k sakovi chovat, když jsou na modelu kšandy. */
export type ZkSako = 'auto' | 'vidi' | 'skryto';

/** Celý vzhled: postava, nastavení a kusy na ní. */
export interface ZkVzhled {
  id: string;
  nazev: string;
  vek: ZkVek;
  telo: ZkTelo;
  vyskaCm: number;
  /**
   * Co se sakem.
   *
   * `auto` znamená „zařiď to rozumně": s kšandami se sako schová, protože
   * kšandy pod sakem vidět nejsou a zákazník, který si je přidal, si je
   * chce prohlédnout. Jenže někdy je to naopak — ke kšandám se vybírá
   * kapesníček a ten je v klopě saka. Proto se to dá přebít oběma směry.
   */
  sako?: ZkSako;
  kusy: Partial<Record<ZkVrstvaTyp, ZkKus>>;
}

/** Výchozí vzhled pro danou věkovou skupinu. */
/**
 * Pro který model výrobek je — přísně. Patrik (20. 12.): „nesmí aplikace
 * NIKDY dovolit zobrazení dospělého motýlka na dítěti… mini motýlek na
 * velké dítě". U kravat a motýlků rozhoduje velikost: MINI motýlek je
 * pro kojence, dětský motýlek a dětská kravata pro dítě, pánské šířky
 * pro dospělého. Kšandy a kapesníček se řídí názvem (dětské kšandy mají
 * délky pro dítě i kojence). U sady musí sedět všechny kusy. Set pro
 * tátu a syna (dvojice) má kusy pro oba a řeší se zvlášť.
 * Stejná pravidla má kabina na e-shopu (vekyProduktu ve skriptu).
 */
export function vekyKusu(typ: string, varianta: string, zNazvu: ZkVek[] | undefined): ZkVek[] | undefined {
  /* Patrik (21. 12.): „kapesníčky můžou být i pro větší dítě" — pánský kapesníček i na dítě (ne na kojence) */
  if (typ === 'kapesnicek') {
    const z = zNazvu ?? ['dospely'];
    return z.includes('dospely') && !z.includes('dite') ? [...z, 'dite'] : z;
  }
  if (typ !== 'kravata') return zNazvu;
  if (varianta === 'motylek-mini') return ['kojenec'];
  if (varianta === 'motylek-detsky') return ['dite'];
  const detsky = !!zNazvu && (zNazvu.includes('dite') || zNazvu.includes('kojenec'));
  const dospely = !zNazvu || zNazvu.includes('dospely');
  return detsky && !dospely ? ['dite'] : ['dospely'];
}

export function vekyVyrobku(typ: string, varianta: string, casti: { typ: string; varianta: string }[] | undefined, zNazvu: ZkVek[] | undefined): ZkVek[] | undefined {
  let out = vekyKusu(typ, varianta, zNazvu);
  for (const c of casti ?? []) {
    const vc = vekyKusu(c.typ, c.varianta, zNazvu);
    if (!vc) continue;
    if (!out) { out = vc; continue; }
    const prunik = out.filter(v => vc.includes(v));
    if (prunik.length) out = prunik;
  }
  return out;
}

export function vychoziVzhled(vek: ZkVek = 'dospely'): ZkVzhled {
  const stredniVyska = Math.round((ZK_VEKY[vek].vyska[0] + ZK_VEKY[vek].vyska[1]) / 2);
  return {
    id: '',
    nazev: '',
    vek,
    telo: 'bezny',
    vyskaCm: stredniVyska,
    /*
     * Kulisa se předvyplní, doplněk ne. Je to schválně: prázdné místo po
     * kravatě je to, kvůli čemu zákazník přišel, a rada mu rovnou nabídne
     * konkrétní kus z katalogu. Předvyplněná kravata by vypadala jako
     * hotový vzhled, ve kterém není co dokupovat.
     */
    kusy: {
      kalhoty: { varianta: 'oblekove', hex: '#1f2d4d' },
      kosile: { varianta: 'klasicka', hex: '#f6f6f4' },
      sako: { varianta: 'jednoradove', hex: '#1f2d4d' },
      boty: { varianta: 'spolecenske', hex: '#1b1b1d' }
    }
  };
}

/**
 * Je sako na modelu vidět?
 *
 * S kšandami se samo schová: kšandy se nosí pod sakem a vidět z nich
 * není nic, takže ukázat kšandy v saku znamená ukázat sako. Přebít se to
 * dá oběma směry — ke kšandám se často vybírá kapesníček a ten je
 * v klopě saka.
 */
export function sakoVidi(v: ZkVzhled): boolean {
  if (!v.kusy.sako) return false;
  const rezim = v.sako ?? 'auto';
  if (rezim === 'vidi') return true;
  if (rezim === 'skryto') return false;
  return !v.kusy.ksandy;
}

/** Které vrstvy se pro daný vzhled kreslí, odspodu nahoru. */
export function vrstvyVzhledu(v: ZkVzhled): { typ: ZkVrstvaTyp; varianta: string; hex: string }[] {
  const out: { typ: ZkVrstvaTyp; varianta: string; hex: string }[] = [];
  const sako = sakoVidi(v);
  for (const typ of ZK_PORADI) {
    if (typ === 'postava') { out.push({ typ, varianta: 'zaklad', hex: '' }); continue; }
    if (typ === 'sako' && !sako) continue;
    /* Kapesníček je v klopě saka — bez saka nemá kde být */
    if (typ === 'kapesnicek' && !sako) continue;
    const kus = v.kusy[typ] ?? (typ === 'vesta' ? vestaKRegate(v) : undefined);
    if (kus) out.push({ typ, varianta: kus.varianta, hex: kus.hex });
  }
  /* Motýlek je na límci před vestou i sakem (Patrik, 30. 11.); pod vestu jde jen kravata a regata */
  const i = out.findIndex(one => one.typ === 'kravata' && one.varianta.startsWith('motylek'));
  if (i >= 0) {
    const [motylek] = out.splice(i, 1);
    const kam = out.findIndex(one => one.typ === 'kapesnicek');
    out.splice(kam < 0 ? out.length : kam, 0, motylek);
  }
  return out;
}

/**
 * Regata se nosí pod vestou — vesta k ní patří.
 *
 * Patrik (26. 11.): „regata se vykresluje jen část, co zbytek bývá pod
 * vestou… buď se musí vykreslit celá, nebo nedovolit zobrazení na
 * modelu bez vesty". Na fotkách z e-shopu je vidět jen to, co kouká
 * z vesty, takže celou ji AI věrně nenakreslí. Bez vesty se proto na
 * model dá vesta v barvě saka (jako kapesníček nejde bez saka).
 */
export function vestaKRegate(v: ZkVzhled): { varianta: string; hex: string } | undefined {
  if (v.kusy.vesta || v.kusy.kravata?.varianta !== 'regata') return undefined;
  const def = ZK_VRSTVY.find(one => one.typ === 'vesta');
  return { varianta: def?.varianty[0]?.id ?? 'klasicka', hex: v.kusy.sako?.hex || ZK_PODKLAD_HEX.vesta || '#2a3142' };
}

/* ------------------------------------------------------------ doporučení */

/** Produkt, jak ho kabina potřebuje. Z katalogu se bere jen tohle. */
/*
 * Doplněk, který na modelu není vidět, ale k outfitu se prodává
 * (Patrik, 21. 12.: „manžetové knoflíčky, stuhy pro ženy, ozdoby do
 * klopy… promysli, kde je nejlépe nabídnout a jak rozeznat, které by se
 * hodily"). Kabina ho nabízí podle stejné látky, svatební kolekce
 * e-shopu a barvy toho, co je na modelu.
 */
export type ZkDruhExtra = 'manzetove' | 'stuha' | 'klopa' | 'ponozky';
export interface ZkExtra {
  kod: string;
  nazev: string;
  url: string;
  cena: string;
  cenaCislo: number;
  obrazek: string;
  druh: ZkDruhExtra;
  /** Barva z názvu (bez fotky) — k porovnání s tím, co je na modelu */
  hex?: string;
  /** Svatební kolekce e-shopu (indexy do `kolekce` v datech kabiny; v aplikaci názvy) */
  ko?: number[];
  kolekce?: string[];
  skladem: boolean;
  trhy?: Partial<Record<'sk' | 'en', { nazev: string; url: string; cena: string; cenaCislo: number }>>;
}

export interface ZkProdukt {
  kod: string;
  /** Svatební kolekce e-shopu („Smaragdová elegance svatby") — kabina podle nich páruje doplňky mimo model */
  kolekce?: string[];
  ko?: number[];
  /** Barvy z názvu (podklad i vzor, „#rrggbb") — kabina podle nich radí, co k čemu ladí */
  barvy?: string[];
  /** Související produkty z feedu (RELATED_PRODUCTS), jen ty, které kabina zná */
  sou?: string[];
  /** Jen v okně aplikace (proKabinu s iVyprodane): zrovna není skladem */
  vyprodano?: boolean;
  nazev: string;
  url: string;
  cena: string;
  cenaCislo: number;
  obrazek: string;
  typ: ZkVrstvaTyp;
  varianta: string;
  /** Barva produktu, spočítaná z fotky nebo zadaná ručně. */
  hex: string;
  /**
   * Kousek látky produktu, vystřižený z jeho fotky.
   *
   * Motýlek s kostkou není jedna barva a vybírat si ho jako odstín by
   * znamenalo ukázat zákazníkovi něco, co si nemůže koupit. Vzorek se
   * proto na modelu **vydláždí** pod mapu světla: vzor zůstane vzorem
   * a sklady a stíny zůstanou sklady a stíny.
   */
  vzorek: string;
  /**
   * Kolik centimetrů látky vzorek ukazuje. Kabina ho podle toho zmenší —
   * dlážděný bod na bod dělal z drobných kytek talíře.
   */
  vzorekCm?: number;
  /**
   * Vzorek je roh výrobku, ne kousek látky k dláždění. U kapesníčku je
   * z kapsy vidět špička — a bílý kapesníček s barevným lemem má mít
   * vidět lem, ne barevně podbarvenou celou plochu.
   */
  vzorekRoh?: boolean;
  /** Další kusy sady na modelu (kšandy s motýlkem). Hlavní kus je `typ`. */
  casti?: ZkCast[];
  /**
   * Produkt vykreslený na modelu celý (AI podle fotky a šablony): postava →
   * [adresa, x, y, š, v] v bodech postavy. Má přednost před šablonou se
   * vzorkem — ta zůstává, kde vykreslení není.
   */
  vykresleni?: Record<string, [string, number, number, number, number]>;
  /** Má velikosti? Pak se do košíku nedá hodit naslepo. */
  velikosti: boolean;
  skladem: boolean;
  /**
   * Konkrétní velikosti i se zásobou.
   *
   * Samotné `velikosti: true` stačilo, dokud se produkt s velikostmi
   * jenom otvíral na detailu. Jenže zákazník, který si v kabině složil
   * vzhled, chce jedním klikem koupit **všechno** — a u dětských kšand
   * k tomu potřebuje slyšet, která velikost mu sedí. Bez seznamu se
   * nedá ani poradit, ani vložit do košíku.
   */
  velikostiSeznam?: ZkVelikost[];
  /**
   * Komu je produkt určený, pokud to z katalogu plyne.
   *
   * Dětský motýlek na dospělém modelu je nabídka, která nemá co udělat —
   * a naopak. Prázdné = platí pro všechny.
   */
  proVek?: ZkVek[];
  /** Pro koho určil člověk v aplikaci — kabina pak věky nepřepočítává z varianty. */
  vekRucne?: boolean;
  /**
   * Set pro tátu a syna (TASKM…): jak vypadá na dospělém a na dětském
   * modelu. Kabina z něj založí dva vzhledy a ukáže je vedle sebe.
   */
  dvojice?: { dospely: ZkDvojiceVek; dite: ZkDvojiceVek };
  /** Název, odkaz a cena na ostatních jazykových verzích e-shopu. */
  trhy?: Partial<Record<ZkTrh, ZkTrhData>>;
}

/** Jedna polovina setu pro tátu a syna — protějšek, který se prodává samostatně. */
export interface ZkDvojiceVek {
  kod: string;
  varianta: string;
  hex: string;
  vzorek: string;
  vzorekCm?: number;
  casti: { varianta: string; hex: string; vzorek: string; vzorekCm?: number }[];
}

/** Jedna velikost produktu — tak, jak ji má e-shop. */
export interface ZkVelikost {
  /** Kód varianty z feedu. */
  kod: string;
  /** „Délka: 120 cm", „2–4 roky", „98/104" — text z e-shopu, jak je. */
  popis: string;
  skladem: boolean;
}

/**
 * Jazykové verze e-shopu.
 *
 * Shodné s `MailLang` ve zbytku aplikace, aby se data z feedu nemusela
 * překládat sem a tam: feed posílá název, odkaz i cenu pro každou verzi.
 */
export type ZkTrh = 'cz' | 'sk' | 'en';
export const ZK_TRHY: ZkTrh[] = ['cz', 'sk', 'en'];

export interface ZkTrhData {
  nazev: string;
  url: string;
  cena: string;
  cenaCislo: number;
}

/**
 * Produkt v jazyce, ve kterém se zákazník právě dívá.
 *
 * Odkaz je tu důležitější než název: kabina pracuje s adresou — vkládá do
 * košíku, otvírá detail. Kdyby se na slovenském e-shopu vložila česká
 * adresa, zákazník by skončil na jiné doméně a s prázdným košíkem.
 */
export function proTrh(p: ZkProdukt, trh: ZkTrh): ZkProdukt {
  const data = p.trhy?.[trh];
  if (!data || !data.url) return p;
  return {
    ...p,
    nazev: data.nazev || p.nazev,
    url: data.url,
    cena: data.cena || p.cena,
    cenaCislo: data.cenaCislo || p.cenaCislo
  };
}

/** Jazyková verze podle `<html lang>` nebo domény. */
export function trhZJazyka(kod: string): ZkTrh {
  const t = String(kod || '').toLowerCase();
  if (/^(cs|cz)/.test(t) || /\.cz$/.test(t)) return 'cz';
  if (/^sk/.test(t) || /\.sk$/.test(t)) return 'sk';
  return 'en';
}

/**
 * Co doporučit k tomu, co už na postavě je.
 *
 * ## Proč rady doporučují konkrétní kusy, ne barvy
 *
 * Quentino prodává doplňky. Oblek a košile jsou v kabině **kulisa** —
 * zákazník si je nastaví přibližně podle toho, co má doma, aby viděl, na
 * čem ten doplněk bude. Rada „zkus tmavší odstín" by u kravaty byla rada
 * k ničemu: zákazník si nekupuje odstín, kupuje si tuhle kravatu. Proto
 * rady u zboží ukazují **kus z katalogu**, a u kulisy barvu.
 *
 * ## Proč jsou pravidla krátká
 *
 * Zákazník má u každého doporučení vidět **proč**. Náhodné „tohle se taky
 * kupuje" se v obleku pozná: k námořnickému saku to doporučí hnědý pásek
 * a zákazník přestane radám věřit.
 *
 * Co se hlídá:
 *  1. k nastavenému obleku chybí doplněk, který se k němu hodí,
 *  2. vybraný doplněk je barvou tak blízko obleku nebo košili, že splyne,
 *  3. pásek a kšandy naráz,
 *  4. košile v barvě saka — kulisa, ale bez ní se nedá nic posoudit.
 */
export interface ZkRada {
  /** Čeho se rada týká. */
  typ: ZkVrstvaTyp;
  /** Co říct zákazníkovi. */
  text: string;
  /** Barva, kterou rada navrhuje. Jen u kulisy. */
  hex: string;
  /** Kód produktu, který rada navrhuje. Jen u zboží. */
  produkt?: string;
  /** Jak je to důležité: `chybi` se ukazuje první. */
  druh: 'chybi' | 'ladi' | 'splyva';
}

/** Rozdíl dvou barev v odstínu a světlosti, 0 = stejné. */
export function barevnyRozdil(a: string, b: string): number {
  const x = hexNaRgb(a);
  const y = hexNaRgb(b);
  if (!x || !y) return 1;
  const d = Math.sqrt((x.r - y.r) ** 2 + (x.g - y.g) ** 2 + (x.b - y.b) ** 2);
  return Math.min(1, d / 441.67);
}

/** Nejbližší produkt dané vrstvy k hledané barvě. */
export function nejblizsiProdukt(
  katalog: ZkProdukt[],
  typ: ZkVrstvaTyp,
  hex: string,
  varianta = ''
): ZkProdukt | null {
  const nabidka = produktyKVrstve(katalog, typ, hex, varianta);
  return nabidka[0] ?? null;
}

export function poradce(v: ZkVzhled, katalog: ZkProdukt[] = []): ZkRada[] {
  const rady: ZkRada[] = [];
  const sako = v.kusy.sako;
  const kosile = v.kusy.kosile;
  const kravata = v.kusy.kravata;
  const maProdukty = (typ: ZkVrstvaTyp) => katalog.some(one => one.typ === typ);

  /* Kulisa: bez košile a kalhot se nedá posoudit, jak doplněk vypadá */
  if (!kosile) {
    rady.push({ typ: 'kosile', text: 'Nastav barvu košile — na bílé vypadá motýlek jinak než na modré.', hex: '#f6f6f4', druh: 'chybi' });
  }
  if (!v.kusy.sako && !v.kusy.vesta) {
    rady.push({ typ: 'sako', text: 'Přidej sako nebo vestu, ať je vidět, na čem doplněk bude.', hex: '#1f2d4d', druh: 'chybi' });
  }

  /*
   * A teď to hlavní: k nastavenému obleku chybí doplněk. Navrhne se
   * **konkrétní kus** — ten, co má k obleku barevně nejblíž o odstín
   * tmavší. Tohle je nejčastější první dokoupení k obleku.
   */
  if (!kravata && maProdukty('kravata')) {
    const cil = sako ? ztmav(sako.hex, 0.35) : '#5b1d26';
    const kus = nejblizsiProdukt(katalog, 'kravata', cil);
    if (kus) {
      rady.push({
        typ: 'kravata', produkt: kus.kod, hex: '',
        text: `K tomuhle obleku sedne ${kus.nazev.toLowerCase()}.`,
        druh: 'ladi'
      });
    }
  }
  if (!v.kusy.kapesnicek && (sako || v.kusy.vesta) && maProdukty('kapesnicek')) {
    const cil = kravata ? kravata.hex : (kosile?.hex ?? '#f6f6f4');
    const kus = nejblizsiProdukt(katalog, 'kapesnicek', cil);
    if (kus) {
      rady.push({
        typ: 'kapesnicek', produkt: kus.kod, hex: '',
        text: `Kapesníček je nejlevnější způsob, jak oblek pozvednout — ${kus.nazev.toLowerCase()} ladí.`,
        druh: 'ladi'
      });
    }
  }

  /* Splývání: doplněk, který není vidět, je vyhozená koupě */
  for (const typ of ['kravata', 'kapesnicek', 'ksandy'] as ZkVrstvaTyp[]) {
    const kus = v.kusy[typ];
    if (!kus) continue;
    const vuci = typ === 'ksandy' ? kosile : (sako ?? kosile);
    if (!vuci || barevnyRozdil(kus.hex, vuci.hex) >= 0.1) continue;
    const def = vrstvaDef(typ);
    /*
     * Mluví se o tom, co má zákazník vybrané — „Motýlek", ne „Kravata
     * nebo motýlek". Jméno vrstvy je název řádku v nabídce, ne slovo
     * do věty.
     */
    const jmeno = def.varianty.find(one => one.id === kus.varianta)?.nazev ?? def.nazev;
    const cil = svetlost(vuci.hex) < 0.5 ? '#c8b394' : ztmav(vuci.hex, 0.5);
    const jiny = nejblizsiProdukt(katalog, typ, cil, kus.varianta);
    rady.push({
      typ,
      produkt: jiny?.kod,
      hex: jiny ? '' : cil,
      text: jiny
        ? `${jmeno} v barvě podkladu zmizí. Vedle něj vynikne ${jiny.nazev.toLowerCase()}.`
        : `${jmeno} v barvě podkladu zmizí — zkus výraznější.`,
      druh: 'splyva'
    });
  }

  if (sako && kosile && barevnyRozdil(sako.hex, kosile.hex) < 0.12) {
    rady.push({
      typ: 'kosile',
      text: 'Košile má skoro stejnou barvu jako sako — na takové kulise se doplněk posoudit nedá.',
      hex: svetlost(sako.hex) < 0.5 ? '#f6f6f4' : '#1f2d4d',
      druh: 'splyva'
    });
  }

  if (v.kusy.pasek && v.kusy.ksandy) {
    rady.push({
      typ: 'ksandy',
      text: 'Pásek a kšandy naráz se nenosí. Nech jedno z toho.',
      hex: '', druh: 'splyva'
    });
  }
  return rady;
}

/** Barva o daný díl tmavší. Používá se u doporučení. */
export function ztmav(hex: string, dil: number): string {
  const rgb = hexNaRgb(hex);
  if (!rgb) return hex;
  const k = Math.max(0, 1 - dil);
  return rgbNaHex(rgb.r * k, rgb.g * k, rgb.b * k);
}

/**
 * Produkty, které se k vrstvě hodí — nejdřív ty v barvě nejblíž zvolené.
 *
 * Řadí se podle barvy, ne podle ceny ani abecedy: zákazník, který si
 * naklikal námořnický oblek, hledá námořnický oblek.
 */
export function produktyKVrstve(
  vse: ZkProdukt[],
  typ: ZkVrstvaTyp,
  hex: string,
  varianta = ''
): ZkProdukt[] {
  return vse
    /* Porovnává se rodina, ne přesná varianta: k sedmičce se nabízí i šestka */
    .filter(one => one.typ === typ && (!varianta || !one.varianta
      || rodinaVarianty(typ, one.varianta) === rodinaVarianty(typ, varianta)))
    .map(one => ({ one, blizkost: hex ? barevnyRozdil(one.hex, hex) : 0 }))
    .sort((a, b) => a.blizkost - b.blizkost || b.one.cenaCislo - a.one.cenaCislo)
    .map(x => x.one);
}

/**
 * Cena vzhledu dohromady.
 *
 * Počítá se **tím, co se nakupuje**, ne tím, co je na modelu. Kus
 * s nulovým počtem na modelu zůstane (vlastní kravata, ke které si
 * zákazník vybírá kapesníček), ale do součtu nepatří — jinak by se
 * v košíku objevila věc, kterou nikdo nechtěl, a to je ta nejhorší
 * chyba, jakou může kabina udělat.
 */
export function cenaVzhledu(
  v: ZkVzhled,
  katalog: ZkProdukt[]
): { suma: number; kusu: number; chybi: number; celkem: number } {
  let suma = 0;
  let kusu = 0;
  let chybi = 0;
  let celkem = 0;
  for (const [, kus] of Object.entries(v.kusy)) {
    if (!kus) continue;
    const produkt = kus.produkt ? katalog.find(one => one.kod === kus.produkt) : null;
    if (!produkt) { chybi += 1; continue; }
    const pocet = kus.pocet === undefined ? 1 : Math.max(0, Math.round(kus.pocet));
    if (pocet === 0) continue;
    suma += produkt.cenaCislo * pocet;
    kusu += 1;
    celkem += pocet;
  }
  return { suma, kusu, chybi, celkem };
}

/* ------------------------------------------------- body na modelu */

/**
 * Citlivá místa na modelu, na která se dá kliknout.
 *
 * ## Proč to vůbec je
 *
 * Kabina má na mobilu plochu na model a pár řádků — na vedlejší nabídku
 * „co ještě přidat" tam místo není. Zákazník ale sám nepřijde na to, že
 * ke kšandám se hodí kapesníček; ve výpisu kategorií to nehledá. Když je
 * **prázdné místo na modelu** samo malým puntíkem řekne „sem patří
 * kapesníček", je to nabídka, která nezabírá nic a je vidět přesně tam,
 * kde dává smysl.
 *
 * ## Proč jsou první prázdná
 *
 * Bod na obsazeném místě je k přepnutí kusu, bod na prázdném je k nákupu.
 * Pořadí rozhoduje o tom, který se na mobilu vejde.
 */
export interface ZkBod {
  typ: ZkVrstvaTyp;
  nazev: string;
  /** Díl šířky a výšky obrázku, z pohledu diváka. */
  x: number;
  y: number;
  /** Už tam něco je? Pak bod nabízí výměnu, ne přidání. */
  obsazeno: boolean;
  pobidka: string;
}

export function bodyNaModelu(v: ZkVzhled, katalog: ZkProdukt[] = []): ZkBod[] {
  const sako = sakoVidi(v);
  const body: ZkBod[] = [];
  for (const def of ZK_VRSTVY) {
    if (!def.bod || !def.zbozi) continue;
    /* Nabízet kus, který se nemá z čeho vybrat, je slepá ulička */
    if (katalog.length > 0 && !katalog.some(one => one.typ === def.typ)) continue;
    /* Kapesníček bez saka nemá kde být — bod by ukazoval na košili */
    if (def.typ === 'kapesnicek' && !sako) continue;
    body.push({
      typ: def.typ,
      nazev: def.nazev,
      x: def.bod.x,
      y: def.bod.y,
      obsazeno: !!v.kusy[def.typ],
      pobidka: def.pobidka ?? ''
    });
  }
  return body.sort((a, b) => Number(a.obsazeno) - Number(b.obsazeno));
}

/* ------------------------------------------------- rada s velikostí */

/** Rozsah, na který velikost míří. */
export interface ZkRozsah {
  od: number;
  do: number;
  druh: 'cm' | 'roky';
}

/**
 * Co je v popisu velikosti za číslo.
 *
 * E-shop má velikosti napsané lidsky a nesourodě: „Délka: 120 cm",
 * „2–4 roky", „98/104", „6-12 měsíců". Nic z toho se nedá porovnat,
 * dokud se z toho nevytáhne rozsah a jeho jednotka. Co se vytáhnout
 * nedá (velikost „M", „univerzální"), vrátí prázdno — a kabina se pak
 * neodváží radit.
 */
export function rozsahVelikosti(popis: string): ZkRozsah | null {
  const t = String(popis || '').toLowerCase().replace(',', '.');

  const mesice = t.match(/(\d+)\s*(?:-|–|až)\s*(\d+)\s*(?:měs|mes|month)/);
  if (mesice) return { od: Number(mesice[1]) / 12, do: Number(mesice[2]) / 12, druh: 'roky' };
  const mesic = t.match(/(\d+)\s*(?:měs|mes|month)/);
  if (mesic) return { od: Number(mesic[1]) / 12, do: Number(mesic[1]) / 12, druh: 'roky' };

  const roky = t.match(/(\d+(?:\.\d+)?)\s*(?:-|–|až|to)\s*(\d+(?:\.\d+)?)\s*(?:rok|roky|roků|let|year)/);
  if (roky) return { od: Number(roky[1]), do: Number(roky[2]), druh: 'roky' };
  const rok = t.match(/(\d+(?:\.\d+)?)\s*(?:rok|roky|roků|let|year)/);
  if (rok) return { od: Number(rok[1]), do: Number(rok[1]), druh: 'roky' };

  const cmOd = t.match(/(\d{2,3})\s*(?:-|–|\/|až)\s*(\d{2,3})/);
  if (cmOd) return { od: Number(cmOd[1]), do: Number(cmOd[2]), druh: 'cm' };
  const cm = t.match(/(\d{2,3})\s*cm/);
  if (cm) return { od: Number(cm[1]), do: Number(cm[1]), druh: 'cm' };
  return null;
}

/**
 * Kolik je modelu let — odhad z výšky uvnitř věkové skupiny.
 *
 * Zákazník výšku nastavuje, věk v letech ne. Velikosti dětských věcí se
 * přitom značí oběma způsoby a často naráz.
 */
export function rokyPostavy(v: Pick<ZkVzhled, 'vek' | 'vyskaCm'>): number {
  const def = ZK_VEKY[v.vek];
  const [v0, v1] = def.vyska;
  const [r0, r1] = def.roky;
  if (v1 <= v0) return r0;
  const dil = Math.min(1, Math.max(0, (v.vyskaCm - v0) / (v1 - v0)));
  return Math.round((r0 + dil * (r1 - r0)) * 10) / 10;
}

/**
 * Jakou část výšky člověka měří kšandy.
 *
 * Je to **odhad, ne tabulka**: dětské kšandy se značí délkou a zákazník
 * nemá doma metr. Poměr je schválně na jednom místě a dá se v aplikaci
 * přenastavit, až se z vrácených zásilek pozná, kde je přesně.
 */
export const ZK_KSANDY_DIL = 0.62;

export interface ZkRadaVelikosti {
  /** Kód varianty, kterou doporučujeme. Prázdné = neumíme poradit. */
  kod: string;
  popis: string;
  /** Podle čeho se to poznalo — web si podle toho složí větu ve svém jazyce. */
  podle: 'roky' | 'vyska' | 'delka' | 'nic';
  /** Číslo, se kterým se porovnávalo (roky, nebo centimetry). */
  mira: number;
  /** Odpověď z e-shopu (`true`), nebo náš odhad (`false`). */
  jiste: boolean;
  /** Česká věta pro okno v aplikaci. */
  text: string;
}

/**
 * Která velikost zákazníkovi sedí.
 *
 * ## Proč to radí i tam, kde si není jisté
 *
 * Dětské kšandy se v košíku zaseknou právě na tomhle: rodič netuší,
 * jestli „70 cm" je na čtyřleté dítě, a nákup odloží. Mlčet je tedy
 * nejhorší možnost. Druhá nejhorší je tvrdit to jistě — proto se u
 * odhadu pozná, že je to odhad, a nabídne se doptání.
 *
 * ## Proč se centimetry čtou dvakrát
 *
 * Číslo v centimetrech znamená u dětského zboží jednou **výšku dítěte**
 * („98/104"), jednou **délku kusu** („Délka: 70 cm"). Rozezná se to
 * velikostí: co je blízko výšky modela, je výška; co je výrazně menší,
 * je délka kusu.
 */
export function radaVelikosti(
  p: ZkProdukt,
  v: ZkVzhled,
  dil = ZK_KSANDY_DIL
): ZkRadaVelikosti | null {
  const seznam = (p.velikostiSeznam ?? []).filter(one => one && one.kod);
  if (seznam.length === 0) return null;
  if (seznam.length === 1) {
    return { kod: seznam[0].kod, popis: seznam[0].popis, podle: 'nic', mira: 0, jiste: true, text: '' };
  }

  const roky = rokyPostavy(v);
  const delka = Math.round(v.vyskaCm * dil);

  type Kandidat = {
    velikost: ZkVelikost;
    podle: 'roky' | 'vyska' | 'delka';
    odchylka: number;
    jiste: boolean;
  };
  const kandidati: Kandidat[] = [];
  for (const velikost of seznam) {
    const r = rozsahVelikosti(velikost.popis);
    if (!r) continue;
    if (r.druh === 'roky') {
      const odchylka = roky < r.od ? r.od - roky : roky > r.do ? roky - r.do : 0;
      kandidati.push({ velikost, podle: 'roky', odchylka, jiste: odchylka === 0 });
      continue;
    }
    const jeVyska = r.do >= v.vyskaCm * 0.85;
    if (jeVyska) {
      const odchylka = v.vyskaCm < r.od ? r.od - v.vyskaCm : v.vyskaCm > r.do ? v.vyskaCm - r.do : 0;
      kandidati.push({ velikost, podle: 'vyska', odchylka: odchylka / 10, jiste: odchylka === 0 });
    } else {
      const stred = (r.od + r.do) / 2;
      kandidati.push({ velikost, podle: 'delka', odchylka: Math.abs(stred - delka) / 10, jiste: false });
    }
  }

  if (kandidati.length === 0) {
    return { kod: '', popis: '', podle: 'nic', mira: v.vyskaCm, jiste: false, text: 'Velikost rádi doporučíme — napište nám výšku dítěte.' };
  }

  /* Skladem má přednost až při stejné odchylce: poradit nedostupnou
     velikost je lepší než poradit špatnou */
  kandidati.sort((a, b) =>
    a.odchylka - b.odchylka
    || Number(b.velikost.skladem) - Number(a.velikost.skladem));
  const vyhra = kandidati[0];
  const mira = vyhra.podle === 'roky' ? roky : vyhra.podle === 'vyska' ? v.vyskaCm : delka;
  const text = vyhra.jiste
    ? (vyhra.podle === 'roky'
      ? `Na ${mira} roky vychází velikost „${vyhra.velikost.popis}".`
      : `Na výšku ${mira} cm vychází velikost „${vyhra.velikost.popis}".`)
    : `Na výšku ${v.vyskaCm} cm odhadujeme „${vyhra.velikost.popis}". Když si nejste jistí, napište nám — projdeme to s vámi.`;
  return { kod: vyhra.velikost.kod, popis: vyhra.velikost.popis, podle: vyhra.podle, mira, jiste: vyhra.jiste, text };
}

/* ------------------------------------------------------- sdílení vzhledu */

/**
 * Vzhled jako krátký text do adresy.
 *
 * Potřebují ho dvě věci: odkaz v e-mailu „tenhle vzhled jsem si složil" a
 * uložení v prohlížeči. Proto je to zápis **bez databáze** — co se vejde
 * do adresy, přežije i smazanou historii a dá se poslat komukoli.
 */
export function vzhledDoTextu(v: ZkVzhled): string {
  const kusy = ZK_PORADI
    .filter(typ => typ !== 'postava')
    .map(typ => {
      const kus = v.kusy[typ];
      if (!kus) return '';
      const pocet = kus.pocet === undefined ? '' : String(Math.max(0, Math.round(kus.pocet)));
      return [
        typ, kus.varianta, kus.hex.replace('#', ''), kus.produkt ?? '', pocet, kus.velikost ?? ''
      ].join(':').replace(/:+$/, '');
    })
    .filter(Boolean);
  /*
   * Sako se připisuje na konec hlavičky, ne doprostřed: odkazy
   * s vzhledem už jsou rozeslané v e-mailech a starší zápis má polí
   * šest. Čtení proto chybějící pole dopočítá a odkaz z loňska se
   * otevře, jak se otevřít má.
   */
  const hlava = [
    v.vek, v.telo, String(v.vyskaCm),
    /* Místa po vlasech a vousech zůstávají prázdná: odkaz z loňska má
       v hlavičce sedm dílů a čte se podle pořadí, ne podle názvů */
    '-', '-', '-',
    v.sako ?? 'auto'
  ].join(':');
  return [hlava, ...kusy].join('|');
}

export function vzhledZTextu(text: string): ZkVzhled | null {
  const casti = String(text || '').split('|');
  const hlava = (casti[0] || '').split(':');
  if (hlava.length < 6) return null;
  const vek = hlava[0] as ZkVek;
  const telo = hlava[1] as ZkTelo;
  if (!ZK_VEKY[vek] || !ZK_TELA[telo]) return null;
  const v = vychoziVzhled(vek);
  v.telo = telo;
  v.vyskaCm = Number(hlava[2]) || v.vyskaCm;
  v.sako = hlava[6] === 'vidi' || hlava[6] === 'skryto' ? hlava[6] : 'auto';
  v.kusy = {};
  for (const kus of casti.slice(1)) {
    const [typ, varianta, hex, produkt, pocet, velikost] = kus.split(':');
    if (!ZK_PORADI.includes(typ as ZkVrstvaTyp)) continue;
    v.kusy[typ as ZkVrstvaTyp] = {
      varianta: varianta || '',
      hex: `#${hex || 'ffffff'}`,
      produkt: produkt || undefined,
      pocet: pocet === '' || pocet === undefined ? undefined : Math.max(0, Number(pocet) || 0),
      velikost: velikost || undefined
    };
  }
  return v;
}

/**
 * Adresa, která produkt přidá do košíku.
 *
 * Upgates to umí přímo v adrese produktu (`?addtocart=1`), takže k tomu
 * není potřeba žádné rozhraní ani přihlášení. Produkt s velikostmi se tak
 * ale přidat nedá — velikost se v adrese nepředává a přidal by se jiný
 * kus, než zákazník chtěl. U těch se proto otevře detail produktu, kde si
 * velikost vybere.
 */
export function doKosikuUrl(p: ZkProdukt, pocet = 1): { url: string; rovnou: boolean } {
  const zaklad = p.url || '';
  if (!zaklad) return { url: '', rovnou: false };
  const spojka = zaklad.includes('?') ? '&' : '?';
  if (p.velikosti) return { url: zaklad, rovnou: false };
  return {
    url: `${zaklad}${spojka}addtocart=1&quantity=${Math.max(1, Math.round(pocet))}&return=back`,
    rovnou: true
  };
}

/** Formulář, kterým se produkt vloží do košíku na pozadí. */
export interface ZkKosikPost {
  akce: string;
  pole: Record<string, string>;
}

/**
 * Vložení do košíku odesláním **toho samého formuláře, co má detail**.
 *
 * ## Proč ne adresou
 *
 * `?addtocart=1&quantity=N` je jednoduché a u produktu bez velikostí
 * stačí. Jen s velikostmi si neporadí: v adrese se velikost nepředává a
 * do košíku by spadl jiný kus, než si zákazník vybral. A zrovna dětské
 * kšandy — to, na co se v kabině nejvíc ptá — velikosti mají.
 *
 * ## Co je v tom formuláři
 *
 * Z detailu produktu na quentino.cz (`form#frm-productForm`):
 * odesílá se POST na `<adresa produktu>?do=productForm-submit` a nese
 * tři pole — `product_id` (skryté v formuláři), `option_set_id`
 * (prázdné u produktu bez variant, jinak id vybrané velikosti) a
 * `quantity`. Víc tam není; tohle je celé rozhraní, které e-shop na
 * vložení do košíku má.
 *
 * `product_id` ani `option_set_id` nejsou ve feedu, takže se čtou ze
 * stránky produktu — z té otevřené, nebo stažené na pozadí. Kdyby se
 * to nepovedlo, zbývá adresa a otevření detailu; obojí kabina umí, aby
 * zákazník neskončil u ničeho.
 */
export function doKosikuPost(
  p: ZkProdukt,
  pocet: number,
  productId: string,
  optionSetId = ''
): ZkKosikPost | null {
  const zaklad = p.url || '';
  if (!zaklad || !productId) return null;
  const spojka = zaklad.includes('?') ? '&' : '?';
  return {
    akce: `${zaklad}${spojka}do=productForm-submit`,
    pole: {
      product_id: String(productId),
      option_set_id: String(optionSetId || ''),
      quantity: String(Math.max(1, Math.round(pocet)))
    }
  };
}

/* ------------------------------------------------- barva při generování */

/**
 * Barva, ve které se každý kus **kreslí** (ne ve které se pak zobrazuje).
 *
 * Tohle je drobnost, na které celé skládání stojí nebo padá. Vrstva
 * vzniká jako rozdíl dvou kroků — a když se sako nakreslí tou samou
 * střední šedou jako košile pod ním, rozdíl v místě, kde sako košili
 * překrývá, **není**. Z pětasedmdesátiprocentního saka pak zbude lem
 * kolem košile a na postavě to vypadá, že sako nemá rukávy. Přišlo se na
 * to na ukázkové kresbě: sako vyšlo na 17 % postavy místo čekaných 55 %.
 *
 * Každý kus se proto kreslí ve **výrazně jiné barvě** než ten pod ním.
 * Nic to nestojí: z obrázku se bere jen mapa světla, barva se zahodí a
 * zákazník si ji volí sám. Zbude z ní jedině to, že rozdíl mezi dvěma
 * kroky je nepřehlédnutelný.
 */
export const ZK_KRESLICI: Record<ZkVrstvaTyp, string> = {
  postava: '',
  boty: '#1fb8c8',
  kalhoty: '#1f7a3a',
  kosile: '#c43a8a',
  pasek: '#8a1fc8',
  ksandy: '#2f6fc8',
  kravata: '#c81fc8',
  vesta: '#7a2fc8',
  sako: '#1f9ec8',
  kapesnicek: '#3ac820'
};

/** Jak se barva řekne modelu, ať nehádá, co je „azurová". */
export const ZK_KRESLICI_SLOVY: Record<ZkVrstvaTyp, string> = {
  postava: '',
  boty: 'bright cyan (#1fb8c8)',
  kalhoty: 'bright green (#1f7a3a)',
  kosile: 'bright magenta pink (#c43a8a)',
  pasek: 'bright violet (#8a1fc8)',
  ksandy: 'bright blue (#2f6fc8)',
  kravata: 'bright magenta (#c81fc8)',
  vesta: 'bright violet (#7a2fc8)',
  sako: 'bright cyan (#1f9ec8)',
  kapesnicek: 'bright green (#3ac820)'
};

/**
 * Barva, ve které model kreslí **právě tenhle** kus — a podle které se
 * pak kus z obrázku vybere.
 *
 * Tohle je celý mechanismus v jedné větě: vrstva se nepočítá jako
 * rozdíl proti předchozímu obrázku, ale **vybere se podle barvy**.
 * Model nevrací „tentýž obrázek a navíc kravatu"; vrací nový obrázek,
 * kde je obličej překreslený o kousek jinak a světlo posunuté o
 * stupeň. Z rozdílu dvou takových obrázků vyjde vedle kravaty i ozvěna
 * všeho ostatního — ve vrstvě s vlasy tak visel duch obličeje a nedalo
 * se to spravit žádným prahem, protože duch kolem očí je silnější než
 * hranice vlasů.
 *
 * Barvy jsou proto vybrané tak, aby **žádná nebyla v podkladu**: pleť
 * má odstín kolem 25°, vlasy kolem 30°, tričko a kalhoty jsou šedé a
 * košile v podkladu bílá. Kreslicí barvy leží mezi 110° a 330°, tedy
 * daleko od všeho, co na postavě je. Z vrstvy se stejně ukládá jen
 * jas, protože barvu si zákazník vybere sám.
 */
export function signalniBarva(typ: ZkVrstvaTyp): { r: number; g: number; b: number } {
  const hex = ZK_KRESLICI[typ] || '#ff00ff';
  return {
    r: parseInt(hex.slice(1, 3), 16),
    g: parseInt(hex.slice(3, 5), 16),
    b: parseInt(hex.slice(5, 7), 16)
  };
}

/* ------------------------------------------------------- kontrola vrstvy */

export interface ZkMery {
  okraje: { x: number; y: number; w: number; h: number };
  /** Kolik plochy postavy vrstva zabírá. */
  podil: number;
  /**
   * Kolik z vrstvy leží **na postavě** (0 až 1).
   *
   * Tohle je to podstatné: kus látky, který se z poloviny vznáší vedle
   * postavy, na ni nikdy nesedne, ať zabírá procent kolik chce.
   */
  naPostave: number;
}

/** Výsledek kontroly: co brání použití a na co se jen podívat. */
export interface ZkNalez {
  /** Proč se vrstva použít nedá. Prázdné = dá se. */
  potiz: string;
  /** Stojí za podívání, ale použít to jde. */
  varovani: string;
}

/**
 * Dá se vrstva použít?
 *
 * ## Proč se neměří „kolik procent postavy to zabírá"
 *
 * Měřilo se. Každý kus měl své rozmezí a nepovedené číslo vrstvu
 * zahodilo — jenže ta čísla byla odhadnutá podle zástupné kresby.
 * Na skutečné fotce vyšly krátké vlasy na jedenáct procent, mez byla
 * deset, a kontrola zahodila vrstvu, která byla v pořádku. Přegenerovat
 * ji stálo peníze a napodruhé vyšlo totéž.
 *
 * Procento samo o sobě nic neříká: záleží na účesu, na postavě, na tom,
 * jestli jsou vidět kotlety. Proto se teď **neměří velikost, ale to, co
 * rozhoduje o tom, jestli kusy na sebe pasují**:
 *
 *  1. **něco vzniklo** — mezi krokem před a po musí být rozdíl, jinak
 *     model nic nepřikreslil,
 *  2. **leží to na postavě** — vrstva, která se z větší části vznáší
 *     vedle ní, nesedne nikdy,
 *  3. **není to celá postava** — když rozdíl pokryje skoro všechno,
 *     model překreslil obrázek, ne oblékl kus látky.
 *
 * Kam na postavě kus patří, se **nekontroluje, ale vynucuje**: rozdíl se
 * bere jen z pruhu, kde ten kus leží, a mimo něj se převezme původní
 * obrázek bod po bodu. Kontrolovat potom polohu by znamenalo ptát se na
 * něco, co z principu nemůže vyjít jinak.
 *
 * Velikost zůstává jako **upozornění**, ne jako zákaz: „z tohohle vyšlo
 * víc, než je obvyklé" je užitečná věta vedle obrázku, na kterém je
 * vidět, co se stalo. Rozhodnout má člověk.
 */
export function zkontrolujVrstvu(
  typ: ZkVrstvaTyp,
  mery: ZkMery,
  postava: { y: number; h: number }
): ZkNalez {
  void postava;
  const def = vrstvaDef(typ);
  const k = def.kontrola;
  const nic = (potiz: string): ZkNalez => ({ potiz, varovani: '' });

  if (mery.podil <= 0 || mery.okraje.w === 0) {
    return nic('Mezi krokem před a po se nezměnilo nic — model nic nepřikreslil.');
  }
  if (mery.naPostave < 0.5) {
    return nic(`Jen ${Math.round(mery.naPostave * 100)} % vrstvy leží na postavě, zbytek vedle ní.`
      + ' Takhle to na model nesedne — kus je potřeba nakreslit znovu.');
  }
  if (mery.podil > 0.92) {
    return nic(`Vrstva pokrývá ${Math.round(mery.podil * 100)} % postavy — to už není kus látky.`
      + ' Model překreslil celý obrázek místo toho, aby do něj dokreslil.');
  }

  /* Dál už jen upozornění: vrstva se použít dá, jen stojí za podívání */
  if (mery.podil < k.podilOd) {
    return {
      potiz: '',
      varovani: `Vyšel z toho jen cíp — ${(mery.podil * 100).toFixed(1)} % postavy.`
        + ' Podívej se, jestli je kus celý.'
    };
  }
  if (mery.podil > k.podilDo) {
    return {
      potiz: '',
      varovani: `Vrstva zabírá ${Math.round(mery.podil * 100)} % postavy, víc než je u téhle části obvyklé.`
        + ' Zkontroluj, jestli model nepřekreslil i okolí.'
    };
  }
  return { potiz: '', varovani: '' };
}

/* --------------------------------------------- co vidí okno aplikace */

export interface ZkPostavaStav {
  id: string;
  vek: string;
  telo: string;
  nazev: string;
  hotovo: boolean;
  vrstev: number;
  chystanych: number;
  /** Kolik vrstev má základní běh — bez variant navíc. */
  zakladnich: number;
  nesedi: number;
  /** Vrstvy, které se použít dají, ale něco na nich stojí za podívání. */
  upozorneni: number;
  schvalenych: number;
  /** Postava ze starého postupu (v šedém tričku) — při dalším běhu se nakreslí znovu. */
  zastarala?: boolean;
}

/**
 * Kvalita kreslení — a co stojí.
 *
 * ## Proč je to vidět v okně
 *
 * Jeden obrázek ve vysoké kvalitě stojí několikrát tolik co v nízké a
 * postav je devět po dvaadvaceti vrstvách. Projet celý řetěz nejdřív
 * nízkou kvalitou stojí pár korun a ukáže **to podstatné**: jestli
 * model drží postavu mezi kroky a jestli vrstvy sedí. Teprve co projde,
 * má smysl kreslit načisto.
 *
 * Podíl je orientační — přesnou cenu určuje počet obrazových tokenů,
 * který se liší i podle rozměru. Na rozhodnutí „zkusit levně, pak
 * načisto" to stačí.
 */
export interface ZkKvalita {
  id: string;
  nazev: string;
  popis: string;
  /** Kolikrát je to dražší než nízká kvalita. */
  dil: number;
}

export const ZK_KVALITY: ZkKvalita[] = [
  { id: 'low', nazev: 'Nízká', popis: 'Na zkoušku řetězu — levné, hrubší.', dil: 0.25 },
  { id: 'medium', nazev: 'Střední', popis: 'Kompromis; na posouzení tvaru stačí.', dil: 0.5 },
  { id: 'high', nazev: 'Vysoká', popis: 'Načisto. Tohle uvidí zákazník.', dil: 1 }
];

export function dilKvality(id: string): number {
  return ZK_KVALITY.find(one => one.id === id)?.dil ?? 1;
}

export interface ZkObrazkovyModel {
  id: string;
  nazev: string;
  popis: string;
  verny: 'vzdy' | 'navolbu' | 'ne';
  cena: number;
  /** Bere libovolný rozměr výřezu? Starší modely jen tři předepsané. */
  volneRozmery: boolean;
}

export interface ZkPrehled {
  postavy: ZkPostavaStav[];
  maKlic: boolean;
  model: string;
  /** Kvalita, ve které se teď kreslí — rozhoduje o ceně. */
  kvalita: string;
  modely: ZkObrazkovyModel[];
  utrata: { mesic: string; usd: number; kusu: number; strop: number };
  produkty: { zarazenych: number; sBarvou: number; schvalenych: number };
  /** Postavy jsou zatím zástupná kresba, ne vygenerované fotky. */
  ukazkove: boolean;
  /** Poslední chyba generování — drží se v okně, dokud se něco nepovede. */
  posledniChyba?: { kdy: string; text: string; model: string } | null;
  /** Model průhledné pozadí neumí a vyřezává ho aplikace. */
  bezPruhlednosti?: boolean;
}

/** Body pro šablony v dílech plátna a náhled, na kterém se posouvají. */
/**
 * Doplněk v editoru bodů zvlášť (živý náhled): obrázek jen v obdélníku
 * kusu, poloha v dílech zobrazeného výřezu. `obr` 0 = bez saka, 1 = se sakem.
 */
export interface ZkZivaVrstva {
  obr: 0 | 1;
  co: 'kravata' | 'motylek' | 'ksandy' | 'kapesnicek';
  src: string;
  l: number; t: number; w: number; h: number;
}

/** Čára ořezu kapesníčku (pod klopou) v dílech celé postavy: x1, y1, x2, y2. */
export type ZkOrezCara = [number, number, number, number];

export interface ZkKotvy {
  /** Kulisa bez doplňků — doplňky leží zvlášť ve `vrstvy`, ať se při tahu dají hned posunout. */
  pozadiBez: string;
  pozadiSe: string;
  vrstvy: ZkZivaVrstva[];
  /** Uložená čára ořezu kapesníčku, null = bez ořezu. */
  orezKapesnicku: ZkOrezCara | null;
  /** Kam čáru položit, když se přidává poprvé (vnitřní kraj kapsy, sklon klopy). */
  orezNavrh: ZkOrezCara;
  /** Výrobky nakreslené na téhle postavě — dají se ukázat místo šablony. */
  vyrobky: { kod: string; nazev: string; druh: string }[];
  sirka: number;
  vyska: number;
  limec: [number, number];
  pas: number;
  kapsa: [number, number];
  ramena: number;
  /** Výška ramenního bodu — jen kvůli tomu, kde ho v okně ukázat. */
  ramenoY: number;
  spony: number;
  rucne: boolean;
  /** Výřez obrázků v dílech celé postavy (velký editor ukazuje jen hlavu až boky). */
  vyrez: { x: number; y: number; w: number; h: number };
  /** Které body posunul člověk — ukládá se jen to, co se změnilo, zbytek se měří dál. */
  rucneBody: { limec?: [number, number]; pas?: number; kapsa?: [number, number]; ramena?: number; spony?: number };
}

export interface ZkZkouskaModelu {
  ok: boolean;
  model: string;
  pruhledne: boolean;
  bez: string[];
  sekund: number;
  chyba: string;
}

export interface ZkVrstvaProOkno extends ZkVrstva {
  nazev: string;
  variantaNazev: string;
  barvitelna: boolean;
  /** Zmenšený obrázek jako `data:` — vrstva samotná má přes megabajt. */
  nahled: string;
  /** Šablona dokreslená AI (realistické záhyby, uzel, spony). */
  realisticka?: boolean;
  /** Návrh od AI, který neprošel kontrolou — náhled před / po a proč. */
  navrhAi?: { nahled: string; potiz: string; kdy: string } | null;
}

export interface ZkKrokProOkno {
  poradi: number;
  typ: string;
  nahled: string;
}

export interface ZkNastaveni {
  maKlic: boolean;
  model: string;
  kvalita: string;
  maska: boolean;
  strop: number;
  /** Po vykreslení AI s viděním porovná výsledek s fotkami (a jednou opraví, co nesedí). */
  kontrolaAi: boolean;
  kontakt: { text: string; telefon: string; mail: string };
  /** Odkaz na kategorii pro každý typ zboží a jazykovou verzi. */
  kategorie: Record<string, Record<string, string>>;
  ksandyDil: number;
  /** Kde na stránkách e-shopu zavaděč hledá, kam dát tlačítko. */
  vyber: { detail?: string[]; karta?: string[]; kartaObrazek?: string[]; souvisejici?: string[] };
  /** Co je vystavené na webu a co se vkládá do šablony. */
  vystaveno: { kod: string; skript: string; kdy: string };
}

export interface ZkProduktRadek {
  kod: string;
  typ: ZkVrstvaTyp | '';
  varianta: string;
  hex: string;
  /** Kousek látky z fotky — tohle se vydláždí na modelu. */
  vzorek: string;
  rucne: boolean;
  velikosti: boolean;
  schvaleno: boolean;
  nazev: string;
  obrazek: string;
  cena: string;
  vKabine: boolean;
  /** Proč produkt čeká na kontrolu (sada, víc věcí na fotce). Prázdné = nečeká. */
  kontrola: string;
  /** Ruční doladění velikosti vzoru (1 = jak se odhadlo z fotky). */
  meritko: number;
  /** Další kusy sady — každý potřebuje vlastní látku. */
  casti: { typ: ZkVrstvaTyp; varianta: string; hex: string; vzorek: string; samostatne?: string }[];
  /** Hlavní kus sady prodávaný i samostatně — kód toho výrobku (kresba se bere z něj). */
  samostatne?: string;
  /** Set pro tátu a syna: z čeho se kreslí na dospělém a na dětském modelu. */
  dvojice?: { dospely: string; dite: string };
  /** Co na fotkách poznala AI — null, dokud se nerozpoznávalo. */
  ai: ZkRozpoznani | null;
  /** Fotky výrobku z katalogu (detail ve schvalování). */
  fotky?: string[];
  /** Fotky pro kabinu, které nahrál člověk (vzor, detail) — mají přednost před fotkami z e-shopu. */
  vlastniFotky?: { id: string; obraz: string }[];
  /** Poznámka pro AI kreslení (jeden pruh, lem…) */
  poznamka?: string;
  /** Jak se kreslí: určeno ručně ('' = automaticky) a co by bylo automaticky */
  zpusob?: ZkZpusobKresleni | '';
  zpusobAuto?: ZkZpusobKresleni;
  /** Pro koho výrobek je: určeno ručně ('' = automaticky) a co vychází automaticky */
  vekyRucne?: string;
  vekyAuto?: ZkVek[];
}

/**
 * Jak se kus na model kreslí:
 * fotka — vyříznutý z fotky výrobku (motýlek), vzorek — šablona s látkou
 * z fotky ve skutečné velikosti (kšandy), lem — kapesníček v barvě látky
 * s lemem změřeným z fotky, ai — AI do tvaru šablony.
 */
export type ZkZpusobKresleni = 'fotka' | 'vzorek' | 'lem' | 'ai';
/** Odkud je hotová kresba: fotka, izolace (AI vystřihla z fotky), vzorek, lem, ai. */
export type ZkZdrojKresby = 'fotka' | 'izolace' | 'vzorek' | 'uplet' | 'lem' | 'samostatny' | 'dvojice' | 'ai' | '';

/** Řádek fronty ke schválení — jen to, co je potřeba na seznam. */
export interface ZkFrontaRadek {
  kod: string;
  nazev: string;
  obrazek: string;
  typ: ZkVrstvaTyp | '';
  varianta: string;
  schvaleno: boolean;
  kontrola: string;
  /** Kresba od AI na hlavní postavě: žádná, ke kontrole, nesedí, schválená, zamítnutá. */
  kresba: 'zadne' | 'hotovo' | 'nesedi' | 'schvaleno' | 'zamitnuto';
  /** Proč kresba nesedí (česky), nebo prázdné. */
  potiz: string;
  /** Právě se kreslí (od kdy) — mřížka to ukazuje přímo na kartě. */
  kresliSe: string;
  /** Kus na modelu je vyříznutý z fotky výrobku (motýlek), ne kreslený AI */
  zFotky?: boolean;
  /** Odkud je kresba (fotka, vzorek, lem, AI) */
  zdroj?: ZkZdrojKresby;
  /** Je v katalogu a skladem (kabina ho může ukázat). */
  skladem: boolean;
  /** Má vykreslení od AI v kabině. */
  vykresleno: boolean;
  sada: boolean;
  /** Kontrola AI s viděním (sedí na modelu k fotkám?) — jen platná, novější než vykreslení. */
  kontrolaAi?: { sedi: boolean; skore: number; problemy: { kus: string; co: string }[] } | null;
  /** Schválená kresba je ze starší šablony (šablona se mezitím změnila, kresba zůstala). */
  poSablone?: boolean;
}

/** Produkt vykreslený na modelu — řádek do okna (mřížka ke kontrole). */
export interface ZkVykresleniProOkno {
  kod: string; cast: number; postava: string; typ: string; varianta: string;
  stav: string; potiz: string; kdy: string; nahled: string; nazev: string;
}

export interface ZkNahled {
  url: string;
  velikost: { seznamKb: number; postav: number; vrstev: number; produktu: number };
  /**
   * Sako a vesta, které některé postavě chybí — v kabině pak u ní není
   * vypínač a zákazník se nemá jak podívat „se sakem". Patrik (23. 11.):
   * „nevidím nikde tlačítko na zobrazení/skrytí saka, vesty".
   */
  chybi?: { postava: string; vek: string; telo: string; typ: ZkVrstvaTyp; stav: string; potiz: string }[];
}

/* ---------------------------------------------------------------- prodej */

/** Jazyk e-shopu: quentino.cz, quentino.sk, wearquentino.com. */
export type KabinaTrh = 'cz' | 'sk' | 'en';
export type KabinaTexty = Record<KabinaTrh, string>;

/**
 * Sleva v kabině. Patrik (20. 12.): „slevy u nás nastavujeme spíš od
 * hodnoty objednávky než podle počtu kusů". Stupeň má proto částku pro
 * každý trh (`od`, CZ v Kč, SK a EN v eurech); počet kusů zůstal jen
 * pro starší nastavení (`kusu` > 0 a žádná částka).
 */
export interface KabinaStupen {
  /** Od jaké hodnoty nákupu sleva platí (0 = na tom trhu ne). */
  od: Record<KabinaTrh, number>;
  /** Starší stupně: od kolika kusů (0 = podle částky). */
  kusu: number;
  /** Co zákazník dostane — „slevu 10 % na celý nákup". */
  sleva: KabinaTexty;
  /** Slevový kód z Upgates — pro každý jazyk jiný, nebo stejný. Prázdný = sleva se v košíku odečte sama. */
  kod: KabinaTexty;
}

/**
 * Kdy kabina o slevě mluví. Patrik (20. 12.): „nenabízet okamžitě slevu
 * jako na zlatém podnose, spíš aby to udrželo zákazníka, cílem je nákup".
 *  - `blizko`: až když do hranice chybí málo (nejvýš `blizko` % z ní) a při odchodu,
 *  - `odchod`: jen když zákazník odchází s nevloženým vzhledem,
 *  - `vzdy`: pořád (jako dřív).
 * Dosaženou slevu kabina ukáže vždycky — to je odměna, ne návnada.
 */
export type KabinaUkazatSlevu = 'blizko' | 'odchod' | 'vzdy';

/** Jeden e-mail v řadě připomínek. */
export interface KabinaKrok {
  zapnuto: boolean;
  /** Kolik hodin po uložení vzhledu odejde. */
  poHodinach: number;
  predmet: KabinaTexty;
  text: KabinaTexty;
  /**
   * Kupón v e-mailu: společný kód, nebo zásoba jednorázových (každý dostane
   * jiný). Pro každý jazyk zvlášť — v Upgates bývá kupón vázaný na měnu
   * a jazykovou verzi (Patrik, 20. 12.: „slevový kód může být pro každý
   * jazyk jiný").
   */
  kupon: { kod: KabinaTexty; zasoba: KabinaTexty; sleva: KabinaTexty };
}

export interface KabinaProdej {
  stupne: KabinaStupen[];
  ukazatSlevu: KabinaUkazatSlevu;
  /** „Chybí málo" = nejvýš tolik procent z hranice slevy. */
  blizko: number;
  /** Od jaké částky je doprava zdarma (0 = neukazovat). CZ v Kč, SK a EN v eurech. */
  doprava: Record<KabinaTrh, number>;
  email: {
    zapnuto: boolean;
    /** „Quentino <kabina@quentino.cz>" — doména musí být ověřená v Resendu. */
    odesilatel: string;
    odpovedet: string;
    /** Zaškrtávátko se souhlasem se zasíláním e-mailů (nezaškrtnuté). */
    souhlas: KabinaTexty;
    /** Odkaz na podmínky (zpracování osobních údajů) — u souhlasu v kabině. */
    podminky: KabinaTexty;
    /** Text odkazu na podmínky („podmínky"). */
    podminkyText: KabinaTexty;
    /** Bez zaškrtnutého souhlasu nejde vzhled poslat. */
    souhlasPovinny: boolean;
    /** Hláška, když je souhlas povinný a zákazník ho nezaškrtl. */
    souhlasChyba: KabinaTexty;
    /** Věta za souhlasem, třeba „Pošleme vám k tomu slevu." */
    pobidka: KabinaTexty;
    /** E-mail se vzhledem — odchází hned. */
    uvod: { predmet: KabinaTexty; text: KabinaTexty };
    kroky: KabinaKrok[];
    /** Strop e-mailů za hodinu (pojistka proti zneužití formuláře). */
    zaHodinu: number;
    /** Připomínky jen mezi těmito hodinami (místní čas). */
    od: number;
    do: number;
  };
}

export interface KabinaZajemce {
  id: string;
  vytvoreno: string;
  email: string;
  souhlas: boolean;
  jazyk: string;
  kusu: number;
  suma: number;
  mena: string;
  /** 0 čeká, 1 vzhled odeslán, 2+ připomínky; záporné = neodešlo. */
  krok: number;
  chyba: string;
  odhlaseno: boolean;
  nakoupeno: string;
  nakupSuma: number;
  kupon: string;
  obrazek: string;
}

export interface KabinaProdejStav {
  nastaveni: KabinaProdej;
  maResend: boolean;
  supabase: { url: string; anon: boolean; tajny: boolean };
  sql: string;
  beh: { kdy: string | null; chyba: string | null; odeslano: number };
  souhrn: { vzhledu: number; souhlas: number; pripominek: number; nakoupilo: number; trzba: Record<string, number>; odhlaseno: number };
  zajemci: KabinaZajemce[];
}
