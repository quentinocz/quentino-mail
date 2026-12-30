/**
 * Zkušební kabina — co se stáhne po kliknutí a složí model z vrstev.
 *
 * ## Proč je to okno nad stránkou a ne vlastní stránka
 *
 * Zákazník kliká u produktu, který právě vidí. Kdyby se kabina otevřela
 * jako stránka, odešel by z produktu a zpátky už se obvykle nejde.
 * Takhle se nikam neodchází a košík zůstává ten, co byl.
 *
 * ## Proč se barví na plátně a nestahuje se hotový obrázek
 *
 * Vrstva je šedá **mapa světla**. Plátno ji složí s vybranou barvou nebo
 * s vydlážděným kouskem látky režimem `hard-light`: polotón vydá přesně
 * zvolenou barvu, stíny zůstanou stíny. Kdyby se pro každou kombinaci
 * stahoval hotový obrázek, čekalo by se u každého kliknutí a server by
 * musel mít předpřipravené kombinace, kterých je víc než hvězd.
 *
 * ## Proč jsou doplňky konkrétní kusy a kulisa jen barva
 *
 * Quentino prodává doplňky — kravaty, motýlky, kšandy, kapesníčky,
 * pásky. Oblek a košile se neprodávají; zákazník si je nastaví přibližně
 * podle toho, co má doma, aby viděl, na čem ten doplněk bude. Vybírat si
 * motýlka jako odstín by znamenalo ukázat mu něco, co si nemůže koupit.
 *
 * ## Proč se kabina minimalizuje a nezavírá
 *
 * Doplňky se vybírají prohlížením: zákazník přidá motýlka, jde se
 * podívat na kapesníčky, přidá kapesníček. Kabina proto žije **napříč
 * stránkami** — co v ní je, se ukládá do prohlížeče a bublina ji vrátí
 * na kterékoli stránce. Jinak by každý odchod z produktu znamenal
 * začínat znovu.
 *
 * ## Pozor při úpravách
 *
 * Text je `String.raw`: nesmí v něm být zpětný apostrof ani dolar se
 * složenou závorkou. Řetězce se spojují plusem.
 */

const ZDROJ_MARK = '__QUENTINO_KABINA_ZDROJ__';
const TTL_MARK = '__QUENTINO_KABINA_TTL__';

const TEMPLATE = String.raw`
/* Quentino — zkušební kabina. Jak doplňky vypadají na modelu. */
(function () {
  "use strict";
  if (window.quentinoKabina) return;

  var ZDROJ = "__QUENTINO_KABINA_ZDROJ__";
  var TTL_MS = __QUENTINO_KABINA_TTL__ * 1000;
  var ULOZ_KLIC = "quentino-kabina-vzhledy";
  var DATA_KLIC = "quentino-kabina-data";
  /*
   * Obrázky vzhledů pro články kreslí aplikace ve skrytém okně svého
   * náhledu (?kabina_obrazek=1). Tam se vzhledy nesmí zapsat do paměti
   * náhledu, se kterým pracuje člověk ve Zkušebně — mají vlastní klíč.
   */
  var STAV_KLIC = /[?&]kabina_obrazek=1/.test(location.search) ? "quentino-kabina-obrazek" : "quentino-kabina-stav";
  var IDS_KLIC = "quentino-kabina-cisla";

  /* ----------------------------------------------------------- jazyk */

  function jazykStranky() {
    var kod = (document.documentElement.getAttribute("lang") || "").toLowerCase();
    var host = location.hostname.toLowerCase();
    if (kod.indexOf("cs") === 0 || kod.indexOf("cz") === 0) return "cz";
    if (kod.indexOf("sk") === 0) return "sk";
    if (host.indexOf(".cz") > 0) return "cz";
    if (host.indexOf(".sk") > 0) return "sk";
    return "en";
  }

  var JAZYK = jazykStranky();
  var MISTO = { cz: "cs-CZ", sk: "sk-SK", en: "en-GB" };

  /*
   * Překlady. Krátké a konkrétní: v okně na mobilu je na každý řádek
   * jedna řádka, takže věta, která se zabalí na tři, zabere místo
   * modelu.
   */
  var SLOVA = {
    cz: {
      kabina: "Zkušební kabina", podnadpis: "Vyberte si doplňky a podívejte se, jak sednou.",
      zavrit: "Zavřít", minimalizovat: "Nechat na později", zpet: "Zpět",
      postava: "Upravit postavu", postavaDelsi: "Věk, postava, výška i barva obleku",
      vek: "Kdo to zkouší", telo: "Postava", vyska: "Výška",
      kravata: "Kravata nebo motýlek", ksandy: "Kšandy", pasek: "Pásek", kapesnicek: "Kapesníček",
      bezFousu: "Bez", kulisa: "Co má na sobě", sako: "Sako", sakoVidi: "Se sakem",
      sakoSkryto: "Bez saka", vesta: "Vesta", kosile: "Košile", kalhoty: "Kalhoty", boty: "Boty",
      vzhledy: "Vzhledy", novy: "Další vzhled", prejmenovat: "Přejmenovat", smazat: "Odebrat",
      vzhled: "Vzhled", kusy: "Co je na modelu", nic: "Na modelu zatím není žádný doplněk.",
      pridat: "Přidat", vymenit: "Vyměnit", odebrat: "Odebrat", nekupuji: "Nekupuji",
      pocet: "Počet", velikost: "Velikost", neniSkladem: "není skladem",
      radaVyska: "Na výšku %v cm vychází %s.", radaRoky: "Na %v roky vychází %s.",
      radaOdhad: "Na výšku %v cm odhadujeme %s. Nejste si jistí?",
      radaNevim: "S velikostí rádi poradíme.", napsat: "Napište nám",
      doporucujeme: "Hodí se k tomu", hledat: "Hledat doplněk", nenalezeno: "Nic takového tu není.",
      vseVKategorii: "Celá nabídka", celkem: "Celkem", doKosiku: "Do košíku",
      vlozeno: "V košíku", vkladam: "Vkládám…", kosik: "Přejít do košíku",
      chyba: "Teď to nejde. Zkuste to prosím znovu.",
      nactitam: "Načítám…", nahrada: "Tenhle kus se na modelu zkusit nedá, ale vybrat můžete jiný.",
      prepnutoDite: "Přepnul jsem model na dítě.", prepnutoDospely: "Přepnul jsem model na dospělého.",
      porovnat: "Porovnat", poslat: "Poslat na mail", odkaz: "Zkopírovat odkaz",
      zkopirovano: "Odkaz je ve schránce.", sdilet: "Sdílet",
      upravit: "Upravit model", upravitDelsi: "Kdo to zkouší a v čem — oblek si nastavte podle svého",
      motylekKus: "Motýlek", kravataKus: "Kravata", schovane: "Odložené", ukazatNaModelu: "Ukázat na modelu", zeSady: "ze sady", jeTakyHidden: "Odložený: %n.", schovanoSada: "%n ze sady zůstává ve vzhledu, na modelu je teď %m.", schovanoKus: "%n je odložený pod seznamem — dá se vrátit na model nebo koupit taky.",
      hotovo: "Hotovo", zacitZnovu: "Začít znovu", vybrat: "Vybrat doplněk", vse: "Vše",
      kravaty: "Kravaty", motylky: "Motýlky", regaty: "Regaty", ksandyMn: "Kšandy", kapesnicky: "Kapesníčky",
      bez: "Bez", smazatVzhled: "Smazat vzhled", naModelu: "Na modelu",
      vyskaProc: "Podle výšky poradíme délku kšand.", zavritDelsi: "Zavřít — vzhled si pamatujeme",
      neniVKabine: "Tenhle kousek si v kabině zatím vyzkoušet nejde — připravujeme ho. Mezitím tu máte podobné:",
      novyVzhledDite: "Dětský kousek jsme dali na nový vzhled s dětským modelem.",
      vedleSebe: "Vedle sebe", vedleSebeTip: "Ukázat vzhledy vedle sebe", jedenModel: "Jeden model",
      tata: "Táta", syn: "Syn", zaOba: "%n · za oba",
      dvojiceHlaska: "Set pro tátu a syna: oba modely jsou vedle sebe. Klepnutím vyberete, koho upravujete.",
      pridanoK: "Přidáno ke vzhledu %n.", upravujete: "Upravujete: %n",
      jeden: "Jeden", vsichni: "Vedle sebe", pohled: "Zobrazení modelů", predchozi: "Předchozí", dalsi: "Další",
      pojmenovat: "Pojmenovat", pojmenovatNadpis: "Pojmenovat vzhled", ulozit: "Uložit",
      sdiletTip: "Poslat vzhled kamarádovi", sdiletText: "Jak se ti líbí tenhle vzhled?",
      sdilenyNadpis: "Vzhled, který vám někdo poslal", sdilenyPopis: "Můžete ho rovnou koupit, nebo si ho otevřít v kabině a upravit. Vaše rozpracované vzhledy zůstanou, jak jsou.",
      sdilenyKosik: "Přidat do košíku", sdilenyUpravit: "Upravit v kabině", sdilenyNic: "Tenhle vzhled už zobrazit nejde — něco z něj možná došlo. Otevřete si kabinu a vyberte podobné.",
      smazatTl: "Smazat", ponechat: "Ponechat", smazatDotaz: "Smazat vzhled „%n“?", smazatText: "Doplňky v něm zmizí s ním. Ostatní vzhledy zůstanou.",
      smazatTento: "Smazat vzhled %n", pojmenovatTento: "Pojmenovat vzhled %n", vybratVzhled: "Upravovat vzhled %n",
      navrhyJmen: "Ženich,Svědek,Táta,Syn,Host",
      novyVzhledDospely: "Pánský kousek jsme dali na nový vzhled s dospělým modelem.",
      sada: "sada", vSade: "Součást sady",
      priblizit: "Přiblížit", oddalit: "Oddálit", celyModel: "Celý model",
      velkyObrazek: "Velký obrázek celého modelu", velkyRada: "Klepnutím přiblížíte, dalším vrátíte",
      chybiVrstva: "Pro tenhle model zatím není připravená vrstva — dokresli ji v aplikaci ve Vizuálech.",
      regataVesta: "Regata se nosí pod vestou — bez vesty ji nechat nejde.",
      pridatDoplnek: "Přidat doplněk", dotazNadpis: "Na modelu už je %d",
      dotazText: "Vyměnit „%n“ za „%m“, nebo si nechat oba? Odložený zůstane v kabině pod seznamem — na model ho vrátíte jedním klepnutím, koupit ho můžete taky.",
      dotazSada: "„%n“ je ze sady „%s“. Sada zůstane v kabině, na modelu se ukáže „%m“.",
      dotazVice: "Na modelu už je %n. Vyměnit za kusy ze sady „%m“, nebo si nechat i to, co tam je?",
      nechatOba: "Nechat oba", ukazatNovy: "Ukázat nový", zrusit: "Zrušit",
      tip: "Další doplněk přidáte přes ＋ na modelu.", vzhledMenu: "Vzhledy — porovnejte víc kombinací",
      novyVzhled: "Nový vzhled", vymenenoZa: "Vyměněno za %m.", pridatDalsi: "Přidat další doplněk", vratitNaModel: "Vrátit na model", koupitTaky: "Koupit taky", odlozeneRada: "Nejsou na modelu — vrátíte je jedním klepnutím.", slevaChybi: "Přidejte ještě %n a máte %s.", slevaMate: "Máte %s.", slevaKod: "V košíku zadejte kód", dopravaChybi: "Do dopravy zdarma zbývá %c.", dopravaMate: "Doprava zdarma je vaše", kopirovat: "Kopírovat", kodZkopirovan: "Kód je ve schránce.", emailTlacitko: "Poslat si vzhled e-mailem", emailNadpis: "Pošleme vám vzhled e-mailem", emailText: "Obrázek modelu a odkaz, kterým ho kdykoli otevřete a jedním klepnutím vložíte do košíku.", emailUlozNadpis: "Uložit si vzhled na později?", emailUlozText: "Pošleme vám ho e-mailem — obrázek i odkaz, kterým se k němu kdykoli vrátíte.", emailPole: "Váš e-mail", emailSouhlas: "Souhlasím se zasíláním e-mailů", emailPodminky: "podmínky", emailSouhlasChybi: "Pro zaslání vzhledu potřebujeme váš souhlas.", emailTlacitkoSub: "Obrázek i odkaz, který vzhled vloží do košíku", emailOdeslat: "Poslat", emailOdesilam: "Posílám…", emailZrusit: "Teď ne", emailZavritBez: "Zavřít bez uložení", emailHotovo: "Hotovo — vzhled je na cestě do %e.", emailSpatne: "Zkontrolujte prosím e-mailovou adresu.", emailChyba: "Odeslat se nepovedlo. Zkuste to prosím znovu.", odhlaseno: "Hotovo — připomínky z kabiny vám už nepošleme.", zavritOkno: "Zavřít", slevaBlizko: "Ještě %c a máte %s", slevaSama: "Odečte se v košíku sama.", stejnaLatka: "Ve stejné látce", duvodBarva: "Ladí barvou", duvodSet: "Celý set", duvodKlasika: "Klasika",
      vekNovy: "Pro nový model jsme založili nový vzhled, ten původní zůstal.", vekLatka: "%n je tu ve stejné látce v jeho velikosti.", prepnutoKojenec: "Přepnul jsem model na miminko.", novyVzhledKojenec: "Kousek pro miminko jsme dali na nový vzhled s modelem miminka.", dopravaZbyva: "Ještě %c a máte dopravu zdarma", veStejneLatce: "ve stejné látce", vekNeni: "%n pro tenhle model v nabídce nemáme.", vekBez: "%n se na tenhle model nehodí — vyberte jiný.",
      extraNadpis: "Dokončete vzhled", extraPopis: "Na modelu je neuvidíte, ale k outfitu patří.", extraNavic: "Navíc k vzhledu", extraPridano: "%n — přidáno k vzhledu.",
      extraManzetove: "Manžetové knoflíčky", extraStuha: "Stuha pro ni", extraKlopa: "Do klopy", extraPonozky: "Ponožky",
      detailZavrit: "Zavřít náhled", detailVyzkouset: "Vyzkoušet na modelu", detailPridat: "Přidat k vzhledu", detailHotovo: "Hotovo", detailOdebrat: "Odebrat z vzhledu",
      detailEshop: "Celý popis na e-shopu", skladem: "Skladem", nedostupne: "Teď není skladem", detailNaModelu: "Je na modelu", detailLupa: "Náhled produktu", detailFotka: "Fotka %n z %m", velikostVyber: "Velikost",
      proJinyModel: "Pro jiný model — dá se na nový vzhled", nicProModel: "Pro tenhle model tu nic takového není.", zobrSeznam: "Seznam", zobrDlazdice: "Dlaždice",
      kosikNadpis: "Co vložit do košíku?", kosikText: "Máte víc vzhledů (%n). Vložit jen ten otevřený, nebo všechny najednou?", kosikVse: "Všechny vzhledy (%n)", kosikTento: "Jen tento vzhled", upravitKus: "Upravit",
      oblekPostava: "Oblek a postava", oblekPostavaSub: "Nastavte oblek, jaký máte doma — doplňky pak uvidíte tak, jak budou vypadat.",
      oblek: "Oblek", kalhotyStejne: "Kalhoty ve stejné barvě", vlastniBarva: "Vlastní barva", svPopis: "Sytost a jas", odstinBarvy: "Odstín", kodBarvy: "Kód barvy", skryte: "skryté", skupinaPostava: "Postava", oblekRada: "Sako i kalhoty jednou barvou", zvlast: "Sako a kalhoty zvlášť", stredVyska: "Výška",
      napovedaPridat: "Klepnutím na ＋ vyzkoušíte další doplněk.", napovedaOblek: "Máte doma jiný oblek? Tady nastavíte jeho barvu i postavu.",
      odchodNadpis: "Než odejdete", odchodSleva: "Váš vzhled je za %v. Ještě %c a máte %s.", odchodKosik: "Vložit do košíku · %v", odchodUlozit: "Nebo si vzhled uložte na později:",
      odchodZavrit: "Zavřít — vzhled si pamatujeme", lupaPlus: "Přiblížit", lupaMinus: "Oddálit"
    },
    sk: {
      kabina: "Skúšobná kabína", podnadpis: "Vyberte si doplnky a pozrite sa, ako sadnú.",
      zavrit: "Zavrieť", minimalizovat: "Nechať na neskôr", zpet: "Späť",
      postava: "Upraviť postavu", postavaDelsi: "Vek, postava, výška aj farba obleku",
      vek: "Kto to skúša", telo: "Postava", vyska: "Výška",
      kravata: "Kravata alebo motýlik", ksandy: "Traky", pasek: "Opasok", kapesnicek: "Vreckovka",
      bezFousu: "Bez", kulisa: "Čo má na sebe", sako: "Sako", sakoVidi: "So sakom",
      sakoSkryto: "Bez saka", vesta: "Vesta", kosile: "Košeľa", kalhoty: "Nohavice", boty: "Topánky",
      vzhledy: "Vzhľady", novy: "Ďalší vzhľad", prejmenovat: "Premenovať", smazat: "Odobrať",
      vzhled: "Vzhľad", kusy: "Čo je na modeli", nic: "Na modeli zatiaľ nie je žiadny doplnok.",
      pridat: "Pridať", vymenit: "Vymeniť", odebrat: "Odobrať", nekupuji: "Nekupujem",
      pocet: "Počet", velikost: "Veľkosť", neniSkladem: "nie je na sklade",
      radaVyska: "Na výšku %v cm vychádza %s.", radaRoky: "Na %v roky vychádza %s.",
      radaOdhad: "Na výšku %v cm odhadujeme %s. Nie ste si istí?",
      radaNevim: "S veľkosťou radi poradíme.", napsat: "Napíšte nám",
      doporucujeme: "Hodí sa k tomu", hledat: "Hľadať doplnok", nenalezeno: "Nič také tu nie je.",
      vseVKategorii: "Celá nabídka", celkem: "Celkom", doKosiku: "Do košíka",
      vlozeno: "V košíku", vkladam: "Vkladám…", kosik: "Prejsť do košíka",
      chyba: "Teraz to nejde. Skúste to prosím znova.",
      nactitam: "Načítavam…", nahrada: "Tento kus sa na modeli skúsiť nedá, ale vybrať môžete iný.",
      prepnutoDite: "Prepol som model na dieťa.", prepnutoDospely: "Prepol som model na dospelého.",
      porovnat: "Porovnať", poslat: "Poslať na mail", odkaz: "Skopírovať odkaz",
      zkopirovano: "Odkaz je v schránke.", sdilet: "Zdieľať",
      upravit: "Upraviť model", upravitDelsi: "Kto to skúša a v čom — oblek si nastavte podľa seba",
      motylekKus: "Motýlik", kravataKus: "Kravata", schovane: "Odložené", ukazatNaModelu: "Ukázať na modeli", zeSady: "zo sady", jeTakyHidden: "Odložený: %n.", schovanoSada: "%n zo sady zostáva vo vzhľade, na modeli je teraz %m.", schovanoKus: "%n je odložený pod zoznamom — dá sa vrátiť na model alebo kúpiť tiež.",
      hotovo: "Hotovo", zacitZnovu: "Začať odznova", vybrat: "Vybrať doplnok", vse: "Všetko",
      kravaty: "Kravaty", motylky: "Motýliky", regaty: "Regaty", ksandyMn: "Traky", kapesnicky: "Vreckovky",
      bez: "Bez", smazatVzhled: "Zmazať vzhľad", naModelu: "Na modeli",
      vyskaProc: "Podľa výšky poradíme dĺžku trakov.", zavritDelsi: "Zavrieť — vzhľad si pamätáme",
      neniVKabine: "Tento kúsok si v kabíne zatiaľ vyskúšať nedá — pripravujeme ho. Zatiaľ tu máte podobné:",
      novyVzhledDite: "Detský kúsok sme dali na nový vzhľad s detským modelom.",
      vedleSebe: "Vedľa seba", vedleSebeTip: "Ukázať vzhľady vedľa seba", jedenModel: "Jeden model",
      tata: "Otec", syn: "Syn", zaOba: "%n · za oboch",
      dvojiceHlaska: "Set pre otca a syna: oba modely sú vedľa seba. Ťuknutím vyberiete, koho upravujete.",
      pridanoK: "Pridané k vzhľadu %n.", upravujete: "Upravujete: %n",
      jeden: "Jeden", vsichni: "Vedľa seba", pohled: "Zobrazenie modelov", predchozi: "Predchádzajúci", dalsi: "Ďalší",
      pojmenovat: "Pomenovať", pojmenovatNadpis: "Pomenovať vzhľad", ulozit: "Uložiť",
      sdiletTip: "Poslať vzhľad kamarátovi", sdiletText: "Ako sa ti páči tento vzhľad?",
      sdilenyNadpis: "Vzhľad, ktorý vám niekto poslal", sdilenyPopis: "Môžete ho rovno kúpiť, alebo si ho otvoriť v kabínke a upraviť. Vaše rozpracované vzhľady zostanú, ako sú.",
      sdilenyKosik: "Pridať do košíka", sdilenyUpravit: "Upraviť v kabínke", sdilenyNic: "Tento vzhľad už zobraziť nejde — niečo z neho možno došlo. Otvorte si kabínku a vyberte podobné.",
      smazatTl: "Zmazať", ponechat: "Ponechať", smazatDotaz: "Zmazať vzhľad „%n“?", smazatText: "Doplnky v ňom zmiznú s ním. Ostatné vzhľady zostanú.",
      smazatTento: "Zmazať vzhľad %n", pojmenovatTento: "Pomenovať vzhľad %n", vybratVzhled: "Upravovať vzhľad %n",
      navrhyJmen: "Ženích,Svedok,Otec,Syn,Hosť",
      novyVzhledDospely: "Pánsky kúsok sme dali na nový vzhľad s dospelým modelom.",
      sada: "sada", vSade: "Súčasť sady",
      priblizit: "Priblížiť", oddalit: "Oddialiť", celyModel: "Celý model",
      velkyObrazek: "Veľký obrázok celého modelu", velkyRada: "Ťuknutím priblížite, ďalším vrátite",
      chybiVrstva: "Pre tento model zatiaľ nie je pripravená vrstva.",
      regataVesta: "Regata sa nosí pod vestou — bez vesty ju nechať nejde.",
      pridatDoplnek: "Pridať doplnok", dotazNadpis: "Na modeli už je %d",
      dotazText: "Vymeniť „%n“ za „%m“, alebo si nechať oba? Odložený zostane v kabíne pod zoznamom — na model ho vrátite jedným ťuknutím, kúpiť ho môžete tiež.",
      dotazSada: "„%n“ je zo sady „%s“. Sada zostane v kabíne, na modeli sa ukáže „%m“.",
      dotazVice: "Na modeli už je %n. Vymeniť za kusy zo sady „%m“, alebo si nechať aj to, čo tam je?",
      nechatOba: "Nechať oba", ukazatNovy: "Ukázať nový", zrusit: "Zrušiť",
      tip: "Ďalší doplnok pridáte cez ＋ na modeli.", vzhledMenu: "Vzhľady — porovnajte viac kombinácií",
      novyVzhled: "Nový vzhľad", vymenenoZa: "Vymenené za %m.", pridatDalsi: "Pridať ďalší doplnok", vratitNaModel: "Vrátiť na model", koupitTaky: "Kúpiť tiež", odlozeneRada: "Nie sú na modeli — vrátite ich jedným ťuknutím.", slevaChybi: "Pridajte ešte %n a máte %s.", slevaMate: "Máte %s.", slevaKod: "V košíku zadajte kód", dopravaChybi: "Do dopravy zadarmo zostáva %c.", dopravaMate: "Doprava zadarmo je vaša.", kopirovat: "Kopírovať", kodZkopirovan: "Kód je v schránke.", emailTlacitko: "Poslať si vzhľad e-mailom", emailNadpis: "Pošleme vám vzhľad e-mailom", emailText: "Obrázok modelu a odkaz, ktorým ho kedykoľvek otvoríte a jedným ťuknutím vložíte do košíka.", emailUlozNadpis: "Uložiť si vzhľad na neskôr?", emailUlozText: "Pošleme vám ho e-mailom — obrázok aj odkaz, ktorým sa k nemu kedykoľvek vrátite.", emailPole: "Váš e-mail", emailSouhlas: "Súhlasím so zasielaním e-mailov", emailPodminky: "podmienky", emailSouhlasChybi: "Na zaslanie vzhľadu potrebujeme váš súhlas.", emailTlacitkoSub: "Obrázok aj odkaz, ktorý vzhľad vloží do košíka", emailOdeslat: "Poslať", emailOdesilam: "Posielam…", emailZrusit: "Teraz nie", emailZavritBez: "Zavrieť bez uloženia", emailHotovo: "Hotovo — vzhľad je na ceste do %e.", emailSpatne: "Skontrolujte prosím e-mailovú adresu.", emailChyba: "Odoslať sa nepodarilo. Skúste to prosím znova.", odhlaseno: "Hotovo — pripomienky z kabínky vám už nepošleme.", zavritOkno: "Zavrieť", slevaBlizko: "Ešte %c a máte %s", slevaSama: "Odpočíta sa v košíku sama.", stejnaLatka: "V rovnakej látke", duvodBarva: "Ladí farbou", duvodSet: "Celý set", duvodKlasika: "Klasika",
      vekNovy: "Pre nový model sme založili nový vzhľad, ten pôvodný zostal.", vekLatka: "%n je tu v rovnakej látke v jeho veľkosti.", prepnutoKojenec: "Prepol som model na bábätko.", novyVzhledKojenec: "Kúsok pre bábätko sme dali na nový vzhľad s modelom bábätka.", dopravaZbyva: "Ešte %c a máte dopravu zadarmo", veStejneLatce: "v rovnakej látke", vekNeni: "%n pre tento model v ponuke nemáme.", vekBez: "%n sa na tento model nehodí — vyberte iný.",
      extraNadpis: "Dokončite vzhľad", extraPopis: "Na modeli ich neuvidíte, ale k outfitu patria.", extraNavic: "Navyše k vzhľadu", extraPridano: "%n — pridané k vzhľadu.",
      extraManzetove: "Manžetové gombíky", extraStuha: "Stuha pre ňu", extraKlopa: "Do klopy", extraPonozky: "Ponožky",
      detailZavrit: "Zavrieť náhľad", detailVyzkouset: "Vyskúšať na modeli", detailPridat: "Pridať k vzhľadu", detailHotovo: "Hotovo", detailOdebrat: "Odobrať zo vzhľadu",
      detailEshop: "Celý popis v e-shope", skladem: "Skladom", nedostupne: "Teraz nie je skladom", detailNaModelu: "Je na modeli", detailLupa: "Náhľad produktu", detailFotka: "Fotka %n z %m", velikostVyber: "Veľkosť",
      proJinyModel: "Pre iný model — dá sa na nový vzhľad", nicProModel: "Pre tento model tu nič také nie je.", zobrSeznam: "Zoznam", zobrDlazdice: "Dlaždice",
      kosikNadpis: "Čo vložiť do košíka?", kosikText: "Máte viac vzhľadov (%n). Vložiť len ten otvorený, alebo všetky naraz?", kosikVse: "Všetky vzhľady (%n)", kosikTento: "Len tento vzhľad", upravitKus: "Upraviť",
      oblekPostava: "Oblek a postava", oblekPostavaSub: "Nastavte oblek, aký máte doma — doplnky potom uvidíte tak, ako budú vyzerať.",
      oblek: "Oblek", kalhotyStejne: "Nohavice v rovnakej farbe", vlastniBarva: "Vlastná farba", svPopis: "Sýtosť a jas", odstinBarvy: "Odtieň", kodBarvy: "Kód farby", skryte: "skryté", skupinaPostava: "Postava", oblekRada: "Sako aj nohavice jednou farbou", zvlast: "Sako a nohavice zvlášť", stredVyska: "Výška",
      napovedaPridat: "Ťuknutím na ＋ vyskúšate ďalší doplnok.", napovedaOblek: "Máte doma iný oblek? Tu nastavíte jeho farbu aj postavu.",
      odchodNadpis: "Kým odídete", odchodSleva: "Váš vzhľad je za %v. Ešte %c a máte %s.", odchodKosik: "Vložiť do košíka · %v", odchodUlozit: "Alebo si vzhľad uložte na neskôr:",
      odchodZavrit: "Zavrieť — vzhľad si pamätáme", lupaPlus: "Priblížiť", lupaMinus: "Oddialiť"
    },
    en: {
      kabina: "Fitting room", podnadpis: "Pick the accessories and see how they look.",
      zavrit: "Close", minimalizovat: "Keep for later", zpet: "Back",
      postava: "Adjust the model", postavaDelsi: "Age, build, height, hair and suit colour",
      vek: "Who is trying", telo: "Build", vyska: "Height",
      kravata: "Tie or bow tie", ksandy: "Braces", pasek: "Belt", kapesnicek: "Pocket square",
      bezFousu: "None", kulisa: "What he is wearing", sako: "Jacket", sakoVidi: "With jacket",
      sakoSkryto: "No jacket", vesta: "Waistcoat", kosile: "Shirt", kalhoty: "Trousers", boty: "Shoes",
      vzhledy: "Looks", novy: "Another look", prejmenovat: "Rename", smazat: "Remove",
      vzhled: "Look", kusy: "On the model", nic: "No accessory on the model yet.",
      pridat: "Add", vymenit: "Swap", odebrat: "Remove", nekupuji: "Not buying",
      pocet: "Quantity", velikost: "Size", neniSkladem: "out of stock",
      radaVyska: "For %v cm the size is %s.", radaRoky: "For age %v the size is %s.",
      radaOdhad: "For %v cm we would say %s. Not sure?",
      radaNevim: "We are happy to help with the size.", napsat: "Write to us",
      doporucujeme: "Goes well with", hledat: "Search accessories", nenalezeno: "Nothing like that here.",
      vseVKategorii: "See all", celkem: "Total", doKosiku: "Add to cart",
      vlozeno: "In the cart", vkladam: "Adding…", kosik: "Go to cart",
      chyba: "That did not work. Please try again.",
      nactitam: "Loading…", nahrada: "This one cannot be tried on the model, but you can pick another.",
      prepnutoDite: "Switched the model to a child.", prepnutoDospely: "Switched the model to an adult.",
      porovnat: "Compare", poslat: "Send by e-mail", odkaz: "Copy link",
      zkopirovano: "Link copied.", sdilet: "Share",
      upravit: "Adjust the model", upravitDelsi: "Who is trying and what he wears — set the suit like your own",
      motylekKus: "Bow tie", kravataKus: "Tie", schovane: "Kept aside", ukazatNaModelu: "Show on the model", zeSady: "from the set", jeTakyHidden: "Kept aside: %n.", schovanoSada: "%n from the set stays in the look, the model now wears %m.", schovanoKus: "%n is kept below the list — swap it back or buy both.",
      hotovo: "Done", zacitZnovu: "Start over", vybrat: "Choose an accessory", vse: "All",
      kravaty: "Ties", motylky: "Bow ties", regaty: "Cravats", ksandyMn: "Braces", kapesnicky: "Pocket squares",
      bez: "None", smazatVzhled: "Delete look", naModelu: "On the model",
      vyskaProc: "We use the height to suggest the braces length.", zavritDelsi: "Close — we keep your look",
      neniVKabine: "This one is not ready for the fitting room yet — we are working on it. Meanwhile, here are similar ones:",
      novyVzhledDite: "We put the kids' piece on a new look with a child model.",
      vedleSebe: "Side by side", vedleSebeTip: "Show looks side by side", jedenModel: "Single model",
      tata: "Dad", syn: "Son", zaOba: "%n · for both",
      dvojiceHlaska: "Father and son set: both models are side by side. Tap one to choose who you are styling.",
      pridanoK: "Added to look %n.", upravujete: "Styling: %n",
      jeden: "Single", vsichni: "Side by side", pohled: "Model view", predchozi: "Previous", dalsi: "Next",
      pojmenovat: "Rename", pojmenovatNadpis: "Name this look", ulozit: "Save",
      sdiletTip: "Send this look to a friend", sdiletText: "What do you think of this look?",
      sdilenyNadpis: "A look someone shared with you", sdilenyPopis: "You can buy it right away, or open it in the fitting room and make it yours. Your own looks stay as they are.",
      sdilenyKosik: "Add to cart", sdilenyUpravit: "Edit in the fitting room", sdilenyNic: "This look can no longer be shown — something in it may be sold out. Open the fitting room and pick something similar.",
      smazatTl: "Delete", ponechat: "Keep", smazatDotaz: "Delete the look “%n”?", smazatText: "The accessories in it go with it. Your other looks stay.",
      smazatTento: "Delete look %n", pojmenovatTento: "Rename look %n", vybratVzhled: "Style look %n",
      navrhyJmen: "Groom,Best man,Dad,Son,Guest",
      novyVzhledDospely: "We put the men's piece on a new look with an adult model.",
      sada: "set", vSade: "Part of the set",
      priblizit: "Zoom in", oddalit: "Zoom out", celyModel: "Whole model",
      velkyObrazek: "Large image of the whole model", velkyRada: "Tap to zoom in, tap again to fit",
      chybiVrstva: "This layer is not ready for this model yet.",
      regataVesta: "An ascot is worn under a waistcoat — it cannot go without one.",
      pridatDoplnek: "Add an accessory", dotazNadpis: "The model already wears %d",
      dotazText: "Swap “%n” for “%m”, or keep both? The one kept aside stays in the fitting room below the list — one tap puts it back on the model, and you can buy it too.",
      dotazSada: "“%n” is part of the set “%s”. The set stays in the fitting room, the model will show “%m”.",
      dotazVice: "The model already wears %n. Swap for the pieces of the set “%m”, or keep what is there too?",
      nechatOba: "Keep both", ukazatNovy: "Show the new one", zrusit: "Cancel",
      tip: "Add another accessory with ＋ on the model.", vzhledMenu: "Looks — compare more combinations",
      novyVzhled: "New look", vymenenoZa: "Swapped for %m.", pridatDalsi: "Add another accessory", vratitNaModel: "Back on the model", koupitTaky: "Buy too", odlozeneRada: "Not on the model — one tap puts them back.", slevaChybi: "Add %n and get %s.", slevaMate: "You've got %s.", slevaKod: "Enter this code in your cart", dopravaChybi: "%c away from free shipping.", dopravaMate: "Free shipping is yours.", kopirovat: "Copy", kodZkopirovan: "Code copied.", emailTlacitko: "Email me this look", emailNadpis: "We'll email you the look", emailText: "A picture of the model and a link that opens it any time — one tap puts it in your cart.", emailUlozNadpis: "Save this look for later?", emailUlozText: "We'll email it to you — a picture and a link to come back to it any time.", emailPole: "Your email", emailSouhlas: "I agree to receive emails", emailPodminky: "terms", emailSouhlasChybi: "We need your consent to send the look.", emailTlacitkoSub: "A picture and a link that puts the look in your cart", emailOdeslat: "Send", emailOdesilam: "Sending…", emailZrusit: "Not now", emailZavritBez: "Close without saving", emailHotovo: "Done — the look is on its way to %e.", emailSpatne: "Please check the email address.", emailChyba: "Sending failed. Please try again.", odhlaseno: "Done — no more reminders from the fitting room.", zavritOkno: "Close", slevaBlizko: "%c more and you get %s", slevaSama: "Applied in your cart automatically.", stejnaLatka: "Same fabric", duvodBarva: "Matching colour", duvodSet: "Full set", duvodKlasika: "Classic",
      vekNovy: "We started a new look for this model and kept the original one.", vekLatka: "%n is here in the same fabric, in his size.", prepnutoKojenec: "Switched the model to a baby.", novyVzhledKojenec: "We put the baby piece on a new look with a baby model.", dopravaZbyva: "%c more for free shipping", veStejneLatce: "in the same fabric", vekNeni: "%n: not available for this model.", vekBez: "%n does not suit this model — please pick another.",
      extraNadpis: "Finish the look", extraPopis: "Not visible on the model, but part of the outfit.", extraNavic: "Extras for this look", extraPridano: "%n — added to the look.",
      extraManzetove: "Cufflinks", extraStuha: "Ribbon for her", extraKlopa: "Lapel", extraPonozky: "Socks",
      detailZavrit: "Close preview", detailVyzkouset: "Try on the model", detailPridat: "Add to the look", detailHotovo: "Done", detailOdebrat: "Remove from the look",
      detailEshop: "Full description in the shop", skladem: "In stock", nedostupne: "Out of stock", detailNaModelu: "On the model", detailLupa: "Product preview", detailFotka: "Photo %n of %m", velikostVyber: "Size",
      proJinyModel: "For another model — goes on a new look", nicProModel: "Nothing like that for this model.", zobrSeznam: "List", zobrDlazdice: "Tiles",
      kosikNadpis: "What goes in the cart?", kosikText: "You have %n looks. Add just the open one, or all of them at once?", kosikVse: "All looks (%n)", kosikTento: "Just this look", upravitKus: "Edit",
      oblekPostava: "Suit & model", oblekPostavaSub: "Set the suit you have at home — you will see the accessories as they will really look.",
      oblek: "Suit", kalhotyStejne: "Trousers in the same colour", vlastniBarva: "Custom colour", svPopis: "Saturation and brightness", odstinBarvy: "Hue", kodBarvy: "Colour code", skryte: "hidden", skupinaPostava: "Model", oblekRada: "Jacket and trousers in one colour", zvlast: "Jacket and trousers separately", stredVyska: "Height",
      napovedaPridat: "Tap ＋ to try another accessory.", napovedaOblek: "Different suit at home? Set its colour and the model here.",
      odchodNadpis: "Before you go", odchodSleva: "Your look comes to %v. %c more and you get %s.", odchodKosik: "Add to cart · %v", odchodUlozit: "Or save the look for later:",
      odchodZavrit: "Close — we keep your look", lupaPlus: "Zoom in", lupaMinus: "Zoom out"
    }
  };

  function t(klic, nahrady) {
    var text = (SLOVA[JAZYK] || SLOVA.cz)[klic];
    if (text == null) text = SLOVA.cz[klic] || klic;
    if (nahrady) {
      for (var k in nahrady) {
        if (Object.prototype.hasOwnProperty.call(nahrady, k)) {
          text = text.split("%" + k).join(String(nahrady[k]));
        }
      }
    }
    return text;
  }

  /* --------------------------------------------------------- pomůcky */

  function el(tag, trida, text) {
    var e = document.createElement(tag);
    if (trida) e.className = trida;
    if (text != null) e.textContent = text;
    return e;
  }

  function tlac(trida, text, kliknuti) {
    var b = el("button", trida, text);
    b.type = "button";
    if (kliknuti) b.addEventListener("click", kliknuti);
    return b;
  }

  function naHex(hex) {
    var t2 = String(hex || "").replace("#", "");
    if (t2.length === 3) t2 = t2[0] + t2[0] + t2[1] + t2[1] + t2[2] + t2[2];
    if (!/^[0-9a-fA-F]{6}$/.test(t2)) return null;
    return {
      r: parseInt(t2.slice(0, 2), 16),
      g: parseInt(t2.slice(2, 4), 16),
      b: parseInt(t2.slice(4, 6), 16)
    };
  }

  function zHex(r, g, b) {
    function one(v) {
      var x = Math.max(0, Math.min(255, Math.round(v))).toString(16);
      return x.length < 2 ? "0" + x : x;
    }
    return "#" + one(r) + one(g) + one(b);
  }

  /*
   * Barva, kterou se podloží plátno, aby po složení vyšla přesně ta
   * zvolená. Neutrální bod režimu hard-light leží na 127,5 a ten se do
   * osmi bitů nevejde — mapa má polotón 128, takže by každý oblek vyšel
   * o stupeň světlejší. Tady se ten stupeň předem odečte.
   */
  function podMapu(hex) {
    var rgb = naHex(hex) || { r: 0, g: 0, b: 0 };
    var s = 128 / 255;
    function uprav(v) {
      var x = v / 255;
      var c = 1 - (1 - x) / (2 * (1 - s));
      return Math.max(0, Math.min(255, Math.round(c * 255)));
    }
    return zHex(uprav(rgb.r), uprav(rgb.g), uprav(rgb.b));
  }

  function rozdilBarev(a, b) {
    var x = naHex(a), y = naHex(b);
    if (!x || !y) return 1;
    var d = Math.sqrt((x.r - y.r) * (x.r - y.r) + (x.g - y.g) * (x.g - y.g) + (x.b - y.b) * (x.b - y.b));
    return Math.min(1, d / 441.67);
  }

  function bezDiakritiky(text) {
    return String(text || "").normalize ? String(text).normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase()
      : String(text || "").toLowerCase();
  }

  /** Cesta z adresy — tím se produkt ze stránky pozná v našich datech. */
  function cesta(url) {
    if (!url) return "";
    try { return new URL(url, location.href).pathname.replace(/\/+$/, "").toLowerCase(); }
    catch (e) { return String(url).replace(/\/+$/, "").toLowerCase(); }
  }

  /* Měna se bere z ceny produktu, ne z jazyka: e-shop ji může mít
     nastavenou jinak, než by člověk podle jazyka čekal */
  var MENA = JAZYK === "cz" ? "Kč" : "€";
  function zapamatujMenu(produkty) {
    for (var i = 0; i < produkty.length; i++) {
      /* Cena v jazyce, ve kterém se zákazník dívá — na anglickém e-shopu eura, ne koruny */
      var c = String(proTrh(produkty[i]).cena || "").replace(/[0-9\s .,]/g, "").trim();
      if (c) { MENA = c; return; }
    }
  }

  function cena(c) {
    var cislo;
    try { cislo = new Intl.NumberFormat(MISTO[JAZYK] || "cs-CZ").format(Math.round(c)); }
    catch (e) { cislo = String(Math.round(c)); }
    return cislo + " " + MENA;
  }

  /* ------------------------------------------------------------ data */

  var DATA = null;
  var nacitam = null;

  /* iStara: i data starší než TTL — když úložiště zrovna neodpovídá */
  function zCache(iStara) {
    try {
      var raw = localStorage.getItem(DATA_KLIC);
      if (!raw) return null;
      var ulozene = JSON.parse(raw);
      if (!ulozene || !ulozene.data || !ulozene.data.produkty) return null;
      if (!iStara && Date.now() - ulozene.kdy > TTL_MS) return null;
      return ulozene.data;
    } catch (e) { return null; }
  }

  function nactiData() {
    if (DATA) return Promise.resolve(DATA);
    if (nacitam) return nacitam;
    var hotove = zCache(false);
    if (hotove) { DATA = hotove; zapamatujMenu(DATA.produkty || []); return Promise.resolve(DATA); }
    nacitam = fetch(ZDROJ, { credentials: "omit" })
      .then(function (r) {
        /* Chyba úložiště (544, 522…) má tělo v JSONu — za data se vydávat nesmí */
        if (!r.ok) throw new Error("HTTP " + r.status);
        return r.json();
      })
      .then(function (data) {
        if (!data || !data.produkty) throw new Error("data kabiny bez produktů");
        DATA = data;
        zapamatujMenu(DATA.produkty || []);
        try { localStorage.setItem(DATA_KLIC, JSON.stringify({ kdy: Date.now(), data: data })); }
        catch (e) { /* plná schránka kabinu nezastaví */ }
        return data;
      })
      .catch(function (e) {
        /*
         * Výpadek úložiště (24. 12.: Supabase „Database Unhealthy"): starší
         * uložená data jsou lepší než kabina, která se neotevře. Příště se
         * zkusí čerstvá znovu.
         */
        nacitam = null;
        var stara = zCache(true);
        if (stara) { DATA = stara; zapamatujMenu(DATA.produkty || []); return stara; }
        throw e;
      });
    return nacitam;
  }

  function katalog() { return (DATA && DATA.katalog) || {}; }
  function nastaveni() { return (DATA && DATA.nastaveni) || {}; }

  /** Produkt v jazyce, ve kterém se zákazník dívá. */
  function proTrh(p) {
    if (!p) return p;
    var d = p.trhy && p.trhy[JAZYK];
    if (!d || !d.url) return p;
    /*
     * Kopie celého produktu, přepíše se jen jazyk. Dřív se vypisovala
     * pole jedno po druhém a vypadlo z nich měřítko vzorku — na
     * anglické a slovenské verzi se pak látka dláždila bod na bod
     * a z drobného vzoru byly talíře.
     */
    var out = {};
    for (var klic in p) if (Object.prototype.hasOwnProperty.call(p, klic)) out[klic] = p[klic];
    out.nazev = d.nazev || p.nazev;
    /* Český název zůstává pro porovnání látek (slova barev a vzorů) */
    out.nazevCz = p.nazev;
    out.url = d.url;
    out.cena = d.cena || p.cena;
    out.cenaCislo = d.cenaCislo || p.cenaCislo;
    return out;
  }

  function produkty() {
    var vse = (DATA && DATA.produkty) || [];
    var out = [];
    for (var i = 0; i < vse.length; i++) out.push(proTrh(vse[i]));
    return out;
  }

  /* Doplňky mimo model (manžetové knoflíčky, stuhy, do klopy, ponožky) — v jazyce zákazníka */
  var EXTRA = null;
  function extraVse() {
    if (!EXTRA) {
      var vse = (DATA && DATA.extra) || [];
      EXTRA = [];
      for (var i = 0; i < vse.length; i++) { var x = proTrh(vse[i]); x.extra = true; EXTRA.push(x); }
    }
    return EXTRA;
  }
  function extraKod(kod) {
    var vse = extraVse();
    for (var i = 0; i < vse.length; i++) if (vse[i].kod === kod) return vse[i];
    return null;
  }

  var PRODUKTY = null;
  function vsechny() {
    if (!PRODUKTY) PRODUKTY = produkty();
    return PRODUKTY;
  }

  function produkt(kod) {
    if (!kod) return null;
    var vse = vsechny();
    var dil = String(kod).split("~");
    for (var i = 0; i < vse.length; i++) {
      if (vse[i].kod !== dil[0]) continue;
      if (dil.length < 2) return vse[i];
      /*
       * Další kus sady: kšandy s motýlkem jsou jeden produkt, ale na
       * modelu dva kusy. Patrik (23. 11.): „u sady kšandy+motýlek se
       * zobrazí jen kšandy". Kus sady má vlastní vzorek a vrstvu, ale
       * kupuje se s hlavním produktem — v košíku a součtu není.
       */
      var c = (vse[i].casti || [])[Number(dil[1])];
      if (!c) return null;
      return {
        kod: kod, sada: vse[i].kod, nazev: vse[i].nazev, url: vse[i].url, obrazek: vse[i].obrazek,
        cena: "", cenaCislo: 0, typ: c.typ, varianta: c.varianta, hex: c.hex,
        vzorek: c.vzorek, vzorekCm: c.vzorekCm, vzorekRoh: c.vzorekRoh, proVek: vse[i].proVek,
        vykresleni: c.vykresleni,
        dvojice: vse[i].dvojice ? {
          dospely: vse[i].dvojice.dospely.casti[Number(dil[1])], dite: vse[i].dvojice.dite.casti[Number(dil[1])]
        } : undefined
      };
    }
    return null;
  }

  /*
   * Set pro tátu a syna (Patrik, 6. 12.): jeden produkt, na dospělém
   * modelu pánský set, na dětském dětský (menší motýlek, jiná látka
   * z čisté fotky). Kresby na modelu má set pro obě postavy; tady se
   * podle věku vybere varianta a látka pro kreslení bez nich.
   */
  function zboziProVek(z, vek) {
    if (!z || !z.dvojice) return z;
    var h = z.dvojice[vek === "dospely" ? "dospely" : "dite"];
    if (!h) return z;
    /*
     * Polovina z jiného druhu kusu (varianta kšand u motýlku — starší
     * seznam) by kus schovala: kreslí se pak podle vlastní varianty.
     */
    var d = defVrstvy(z.typ);
    if (h.varianta && d && d.varianty && !d.varianty.some(function (x) { return x.id === h.varianta; })) return z;
    var out = {};
    for (var k in z) if (Object.prototype.hasOwnProperty.call(z, k)) out[k] = z[k];
    out.varianta = h.varianta || z.varianta;
    out.hex = h.hex || z.hex;
    out.vzorek = h.vzorek || "";
    out.vzorekCm = h.vzorekCm;
    return out;
  }

  /** Je kus na modelu jen součástí sady (nekupuje se zvlášť)? */
  function jeDilSady(kus) {
    return !!(kus && kus.produkt && String(kus.produkt).indexOf("~") > 0);
  }

  /** Sundá z modelu ostatní kusy sady, když hlavní kus odchází. */
  function odeberSadu(v, kod) {
    if (!kod) return;
    for (var typ in v.kusy) {
      if (!Object.prototype.hasOwnProperty.call(v.kusy, typ)) continue;
      var k = v.kusy[typ];
      if (k && k.produkt && String(k.produkt).indexOf(kod + "~") === 0) delete v.kusy[typ];
    }
    var sk = v.skryte || {};
    for (var typS in sk) {
      if (!Object.prototype.hasOwnProperty.call(sk, typS)) continue;
      var h = sk[typS];
      if (h && h.produkt && (String(h.produkt) === kod || String(h.produkt).indexOf(kod + "~") === 0)) delete sk[typS];
    }
  }

  /*
   * Dva kusy stejného druhu ve vzhledu (Patrik, 5. 12.): třeba motýlek ze
   * sady, ale jiný kapesníček. Na model se vejde jen jeden — druhý zůstává
   * ve vzhledu „schovaný" (v.skryte) a dá se jedním klepnutím prohodit.
   * Schovaný kus ze sady sadu nerozbije; schovaný samostatný kus se
   * nekupuje (0 ks), dokud si ho zákazník nepřidá — jinak by se mu do
   * košíku tiše dostávalo všechno, co zkoušel.
   */
  function schovejKus(v, typ) {
    var k = v.kusy[typ];
    if (!k || !k.produkt) return null;
    v.skryte = v.skryte || {};
    var predtim = v.skryte[typ];
    if (predtim && predtim.produkt && !jeDilSady(predtim)) odeberSadu(v, predtim.produkt);
    var p = produkt(String(k.produkt).split("~")[0]);
    var jeSada = jeDilSady(k) || !!(p && p.casti && p.casti.length);
    if (!jeSada) k.pocet = 0;
    v.skryte[typ] = k;
    delete v.kusy[typ];
    return { kus: k, sada: jeSada };
  }
  function prohod(v, typ) {
    var schovany = v.skryte && v.skryte[typ];
    if (!schovany) return;
    var na = v.kusy[typ];
    v.kusy[typ] = schovany;
    if (na) v.skryte[typ] = na; else delete v.skryte[typ];
    if (!jeDilSady(schovany) && pocetKusu(schovany) === 0) schovany.pocet = 1;
  }
  function nazevKusu(kus, typ) {
    var hlavni = produkt(String(kus.produkt).split("~")[0]);
    if (!hlavni) return nazevVrstvy(typ);
    var druh = typ === "kravata" ? t(/^motylek/.test(String(kus.varianta || "")) ? "motylekKus" : "kravataKus") : nazevVrstvy(typ);
    return jeDilSady(kus) ? druh + " " + t("zeSady") + " " + hlavni.nazev : hlavni.nazev;
  }

  /** Produkt podle toho, co o něm ví stránka. */
  function najdiProdukt(co) {
    var vse = vsechny();
    var hledana = cesta(co.url);
    var i;
    if (hledana) {
      for (i = 0; i < vse.length; i++) if (cesta(vse[i].url) === hledana) return vse[i];
    }
    if (co.kod) {
      for (i = 0; i < vse.length; i++) if (vse[i].kod === co.kod) return vse[i];
    }
    var nazev = bezDiakritiky(co.nazev);
    if (nazev.length > 4) {
      for (i = 0; i < vse.length; i++) if (bezDiakritiky(vse[i].nazev) === nazev) return vse[i];
    }
    return null;
  }

  function postavaPro(vzhled) {
    var hledane = vzhled.vek + "-" + vzhled.telo;
    var vse = (DATA && DATA.postavy) || [];
    for (var i = 0; i < vse.length; i++) if (vse[i].id === hledane) return vse[i];
    for (var j = 0; j < vse.length; j++) if (vse[j].vek === vzhled.vek) return vse[j];
    return vse[0] || null;
  }

  function vrstvaPro(postava, typ, varianta) {
    var vse = (DATA && DATA.vrstvy) || [];
    for (var i = 0; i < vse.length; i++) {
      var v = vse[i];
      if (v.postava === postava && v.typ === typ && v.varianta === varianta) return v;
    }
    return null;
  }

  function defVrstvy(typ) {
    var vse = katalog().vrstvy || [];
    for (var i = 0; i < vse.length; i++) if (vse[i].typ === typ) return vse[i];
    return null;
  }

  function nazevVrstvy(typ) {
    var d = defVrstvy(typ);
    var preklad = t(typ);
    if (preklad !== typ) return preklad;
    return d ? d.nazev : typ;
  }

  /* --------------------------------------------------------- vzhledy */

  function vychozi() {
    var zaklad = katalog().vychozi;
    if (zaklad) {
      var kopie = JSON.parse(JSON.stringify(zaklad));
      kopie.kusy = kopie.kusy || {};
      return kopie;
    }
    return {
      vek: "dospely", telo: "bezny", vyskaCm: 180,
      sako: "auto", kusy: {}
    };
  }

  /**
   * Je sako vidět?
   *
   * S kšandami se samo schová — kšandy se nosí pod sakem a vidět z nich
   * není nic, takže ukázat kšandy v saku znamená ukázat sako. Přebít se
   * to dá oběma směry: ke kšandám se často vybírá kapesníček a ten je
   * v klopě saka.
   */
  function sakoVidi(v) {
    if (!v.kusy.sako) return false;
    var rezim = v.sako || "auto";
    if (rezim === "vidi") return true;
    if (rezim === "skryto") return false;
    return !v.kusy.ksandy;
  }

  /*
   * Je sako na modelu opravdu nakreslené? Nestačí, že ho zákazník chce:
   * když vrstva saka pro tuhle postavu chybí (neprošla kontrolou), byl
   * by kapesníček „v kapse" na holé košili (Patrik, 23. 11.).
   */
  function sakoNaModelu(v) {
    if (!sakoVidi(v)) return false;
    var postava = postavaPro(v);
    return !!(postava && (vrstvaPro(postava.id, "sako", v.kusy.sako.varianta) || zalozniVrstva(postava.id, "sako")));
  }

  function vrstvyVzhledu(v) {
    var poradi = katalog().poradi || [];
    var sako = sakoNaModelu(v);
    var out = [];
    for (var i = 0; i < poradi.length; i++) {
      var typ = poradi[i];
      if (typ === "postava") { out.push({ typ: typ, varianta: "zaklad", hex: "" }); continue; }
      if (typ === "sako" && !sako) continue;
      if (typ === "kapesnicek" && !sako) continue;
      var kus = v.kusy[typ] || (typ === "vesta" ? vestaKRegate(v) : null);
      if (kus) out.push({ typ: typ, varianta: kus.varianta, hex: kus.hex, produkt: kus.produkt });
    }
    return motylekNavrch(out);
  }

  /*
   * Motýlek je na límci, před vestou i sakem. Patrik (30. 11.): „motýlek
   * se ukazuje pod vestou, což je nesmysl, jen kravata jde pod vestu…
   * a regata". Kravata a regata zůstávají pod vestou, motýlek jde nad
   * vestu a sako (kapesníček zůstává poslední — je v kapse saka).
   */
  function motylekNavrch(out) {
    var i = -1;
    for (var j = 0; j < out.length; j++) {
      if (out[j].typ === "kravata" && String(out[j].varianta || "").indexOf("motylek") === 0) i = j;
    }
    if (i < 0) return out;
    var motylek = out.splice(i, 1)[0];
    var kam = out.length;
    for (var k = 0; k < out.length; k++) if (out[k].typ === "kapesnicek") { kam = k; break; }
    out.splice(kam, 0, motylek);
    return out;
  }

  /*
   * Regata se nosí pod vestou. Patrik (26. 11.): „regata se vykresluje
   * jen část, co zbytek bývá pod vestou… nedovolit zobrazení na modelu
   * bez vesty". Na fotkách je vidět jen kus nad vestou, celou ji nikdo
   * nenafotil — bez vesty se proto na model dá vesta v barvě saka.
   */
  function sRegatou(v) {
    return !!(v && v.kusy && v.kusy.kravata && v.kusy.kravata.varianta === "regata");
  }
  function vestaKRegate(v) {
    if (v.kusy.vesta || !sRegatou(v)) return null;
    var def = defVrstvy("vesta");
    return {
      varianta: def && def.varianty && def.varianty[0] ? def.varianty[0].id : "klasicka",
      hex: (v.kusy.sako && v.kusy.sako.hex) || posledniVesta || "#2a3142"
    };
  }

  function doTextu(v) {
    /* Místa po vlasech a vousech zůstávají prázdná: odkaz z loňska má
       v hlavičce sedm dílů a čte se podle pořadí */
    /* Osmý díl hlavičky: vzhledy spojené setem pro tátu a syna (kód setu) */
    /* Čtvrtý díl (dřív vlasy): jméno vzhledu, zakódované — dvojtečka ani svislítko ho nerozbijí */
    var jmenoV = v.nazev ? encodeURIComponent(String(v.nazev).slice(0, 24)).replace(/[!'()*~^]/g, function (z) { return "%" + z.charCodeAt(0).toString(16).toUpperCase(); }) : "-";
    var casti = [[v.vek, v.telo, v.vyskaCm, jmenoV, "-", "-", v.sako || "auto"].concat(v.spolu ? [v.spolu] : []).join(":")];
    var poradi = katalog().poradi || [];
    for (var i = 0; i < poradi.length; i++) {
      var typ = poradi[i];
      if (typ === "postava") continue;
      var kus = v.kusy[typ];
      if (!kus) continue;
      var radek = [typ, kus.varianta, String(kus.hex).replace("#", ""), kus.produkt || "",
        kus.pocet == null ? "" : String(kus.pocet), kus.velikost || ""].join(":");
      casti.push(radek.replace(/:+$/, ""));
    }
    /* Schované kusy (dva stejného druhu) — s podtržítkem, starší čtení je přeskočí */
    var sk = v.skryte || {};
    for (var typS in sk) {
      if (!Object.prototype.hasOwnProperty.call(sk, typS) || !sk[typS]) continue;
      var h = sk[typS];
      casti.push(["_" + typS, h.varianta, String(h.hex).replace("#", ""), h.produkt || "",
        h.pocet == null ? "" : String(h.pocet), h.velikost || ""].join(":").replace(/:+$/, ""));
    }
    /* Doplňky mimo model (manžetové knoflíčky…) — s plusem, starší čtení je přeskočí */
    var ex = v.extra || {};
    for (var kodE in ex) if (Object.prototype.hasOwnProperty.call(ex, kodE) && ex[kodE] > 0) casti.push("+" + kodE + ":" + ex[kodE]);
    return casti.join("|");
  }

  function zTextu(text) {
    var casti = String(text || "").split("|");
    var hlava = (casti[0] || "").split(":");
    if (hlava.length < 6) return null;
    var v = vychozi();
    v.vek = hlava[0];
    v.telo = hlava[1];
    v.vyskaCm = Number(hlava[2]) || v.vyskaCm;
    v.sako = hlava[6] === "vidi" || hlava[6] === "skryto" ? hlava[6] : "auto";
    if (hlava[7] && /^[\w.-]+$/.test(hlava[7])) v.spolu = hlava[7];
    if (hlava[3] && hlava[3] !== "-") {
      try { v.nazev = decodeURIComponent(hlava[3]).replace(/[<>]/g, "").slice(0, 24); } catch (e) { /* poškozené jméno = výchozí */ }
    }
    v.kusy = {};
    for (var i = 1; i < casti.length; i++) {
      var k = casti[i].split(":");
      if (!k[0]) continue;
      if (k[0].charAt(0) === "+") {
        var kodX = k[0].slice(1);
        if (/^[\w.-]+$/.test(kodX)) { v.extra = v.extra || {}; v.extra[kodX] = Math.max(1, Math.min(99, Number(k[1]) || 1)); }
        continue;
      }
      var cil = v.kusy;
      if (k[0].charAt(0) === "_") { v.skryte = v.skryte || {}; cil = v.skryte; k[0] = k[0].slice(1); }
      cil[k[0]] = {
        varianta: k[1] || "", hex: "#" + (k[2] || "ffffff"), produkt: k[3] || "",
        pocet: k[4] === "" || k[4] == null ? undefined : Math.max(0, Number(k[4]) || 0),
        velikost: k[5] || ""
      };
    }
    return v;
  }

  /* ------------------------------------------------------- skládání */

  var obrazky = {};

  function obrazek(url) {
    if (obrazky[url]) return obrazky[url];
    obrazky[url] = new Promise(function (hotovo, chyba) {
      var img = new Image();
      img.crossOrigin = "anonymous";
      img.onload = function () { hotovo(img); };
      img.onerror = function () { chyba(new Error("vrstva se nenačetla")); };
      img.src = url;
    });
    return obrazky[url];
  }

  /*
   * Jedna vrstva na pomocné plátno. Podklad je buď zvolená barva
   * (kulisa), nebo vydlážděný kousek látky z fotky produktu (zboží).
   * Přes podklad jde mapa světla režimem hard-light a nakonec se to
   * ořízne průhledností vrstvy — bez oříznutí by podklad zůstal i tam,
   * kde látka není.
   */
  var pomocne = null;
  function oblec(img, hex, vzorekImg, sirka, vyska, zmenseni, roh) {
    if (!pomocne) pomocne = document.createElement("canvas");
    pomocne.width = sirka;
    pomocne.height = vyska;
    var ctx = pomocne.getContext("2d");
    ctx.clearRect(0, 0, sirka, vyska);
    ctx.globalCompositeOperation = "source-over";
    if (vzorekImg && roh) {
      /*
       * Kapesníček: vzorek je špička výrobku i s lemem, natažená přes
       * obdélník vrstvy. Bílý kapesníček s barevným lemem tak má bílou
       * plochu a lem po hranách — dřív byl celý barevný (Patrik, 23. 11.).
       */
      ctx.fillStyle = podMapu(hex || "#808080");
      ctx.fillRect(0, 0, sirka, vyska);
      ctx.drawImage(vzorekImg, roh[0], roh[1], roh[2], roh[3]);
    } else if (vzorekImg) {
      var vzor = ctx.createPattern(vzorekImg, "repeat");
      /*
       * Vzorek se zmenší na skutečnou velikost látky. Dlážděný bod na bod
       * ukazoval 2,5 cm látky z fotky přes osm centimetrů kravaty a z
       * drobných kytek byly talíře.
       */
      if (vzor && zmenseni && zmenseni !== 1 && vzor.setTransform && window.DOMMatrix) {
        try { vzor.setTransform(new DOMMatrix().scale(zmenseni, zmenseni)); } catch (e) { /* bez zmenšení */ }
      }
      ctx.fillStyle = vzor || podMapu(hex || "#808080");
      ctx.fillRect(0, 0, sirka, vyska);
    } else {
      ctx.fillStyle = podMapu(hex);
      ctx.fillRect(0, 0, sirka, vyska);
    }
    ctx.globalCompositeOperation = "hard-light";
    ctx.drawImage(img, 0, 0, sirka, vyska);
    ctx.globalCompositeOperation = "destination-in";
    ctx.drawImage(img, 0, 0, sirka, vyska);
    ctx.globalCompositeOperation = "source-over";
    return pomocne;
  }

  /*
   * Výřez, který se ukazuje: hlava až půlka stehen, ne celá postava.
   * Patrik (23. 11.): boty neprodáváme, model nemusí být vidět od hlavy
   * k patě — má být přiblížený na to podstatné. Na celé postavě byla
   * kravata úzká čárka a kapesníček skoro neviditelný.
   */
  var vyrezTed = null;

  function vyrezPostavy(postava) {
    var sirka = postava.sirka;
    var vyska = postava.vyska;
    var temeno = postava.temeno || 0;
    var h = Math.max(1, (postava.podrazka || vyska) - temeno);
    var k = postava.kotvy || null;
    var pas = k && k.pas ? k.pas : temeno + h * 0.42;
    var y0 = Math.max(0, Math.round(temeno - h * 0.04));
    var y1 = Math.min(vyska, Math.round(pas + h * 0.2));
    var vys = Math.max(10, y1 - y0);
    var sir = Math.min(sirka, Math.round(vys * 0.8));
    var stred = k && k.kravata ? k.kravata[0] : sirka / 2;
    var x0 = Math.max(0, Math.min(sirka - sir, Math.round(stred - sir / 2)));
    return { x: x0, y: y0, w: sir, h: vys, sirka: sirka, vyska: vyska };
  }

  /** Kolik bodů plátna je centimetr na postavě. */
  function bodyNaCm(postava) {
    var h = (postava.podrazka || postava.vyska) - (postava.temeno || 0);
    return h > 0 && postava.vyskaCm ? h / postava.vyskaCm : 0;
  }

  /*
   * Celá postava od temene po podrážky — pro velký obrázek. Patrik
   * (25. 11.): „přidej možnost na PC i mobilu zobrazit větší obrázek
   * celého poskládaného modela".
   */
  function celaPostava(postava) {
    var vyska = postava.vyska;
    var temeno = postava.temeno || 0;
    var podrazka = postava.podrazka || vyska;
    var h = Math.max(1, podrazka - temeno);
    var y0 = Math.max(0, Math.round(temeno - h * 0.03));
    var y1 = Math.min(vyska, Math.round(podrazka + h * 0.02));
    return { x: 0, y: y0, w: postava.sirka, h: Math.max(10, y1 - y0), sirka: postava.sirka, vyska: vyska };
  }

  function nakresli(platno, v, platny) {
    if (!plne) plne = document.createElement("canvas");
    return slozModel(v, plne, vyrezPostavy).then(function (vyrez) {
      if (!vyrez || (platny && !platny())) return;
      vyrezTed = vyrez;
      plneKlic = klicKresby(v);
      prolni(platno);
      zmensiNa(platno, plne, vyrez);
      if (plneKlic !== nahledKlic) naplanujNahled(false);
    });
  }

  /** Složí model do plátna „cil“ v dvojnásobném rozlišení; „oblast“ vybere výřez postavy. */
  function slozModel(v, cil, oblast) {
    var postava = postavaPro(v);
    if (!postava) return Promise.resolve(null);
    var sirka = postava.sirka;
    var vyska = postava.vyska;
    var kusy = vrstvyVzhledu(v);
    var cekani = [];
    var mam = [];
    var i;
    for (i = 0; i < kusy.length; i++) {
      var vr = vrstvaPro(postava.id, kusy[i].typ, kusy[i].varianta) || zalozniVrstva(postava.id, kusy[i].typ);
      if (!vr || !vr.url) continue;
      var zbozi = zboziProVek(produkt(kusy[i].produkt), postava.vek);
      /*
       * Kus vykreslený na modelu celý (AI podle fotky, šablona jako
       * vodítko) má přednost před šablonou se vzorkem — vzor, záhyby
       * i spony jsou tam skutečné. Šablona zůstává jako záloha.
       */
      var vyk = zbozi && zbozi.vykresleni ? zbozi.vykresleni[postava.id] : null;
      mam.push({
        kus: kusy[i], vrstva: vr, vykresleni: vyk || null,
        vzorek: zbozi && zbozi.vzorek && !vyk ? zbozi.vzorek : "",
        vzorekCm: zbozi && zbozi.vzorekCm ? zbozi.vzorekCm : 0,
        roh: zbozi && zbozi.vzorekRoh && vr.okraje ? vr.okraje : null
      });
      cekani.push(obrazek(vr.url).catch(function () { return null; }));
    }
    /* Kov kšand (spony, posuvky) — kreslí se přes obarvený pásek, sám se nebarví */
    for (var kv = 0; kv < mam.length; kv++) {
      cekani.push(mam[kv].vrstva.kov ? obrazek(mam[kv].vrstva.kov).catch(function () { return null; }) : Promise.resolve(null));
    }
    /* Vzorky látek se načítají vedle vrstev, ne po nich — jinak se model
       překresluje dvakrát a při přepínání kravat to poskakuje */
    for (var z = 0; z < mam.length; z++) {
      cekani.push(mam[z].vzorek ? obrazek(mam[z].vzorek).catch(function () { return null; }) : Promise.resolve(null));
    }
    for (var zv = 0; zv < mam.length; zv++) {
      cekani.push(mam[zv].vykresleni ? obrazek(mam[zv].vykresleni[0]).catch(function () { return null; }) : Promise.resolve(null));
    }
    /*
     * Košile se stojáčkem (Patrik, 20. 12.: „dělá nějaký šedý lem"):
     * postava je nafocená v košili s klasickým límcem a stojáček má kolem
     * krku větší otvor — ze spodní fotky v něm vykukoval šedý límec. Pod
     * jinou košilí se proto místo starého límce dokreslí krk.
     */
    var iKosile = -1;
    for (var ik = 0; ik < mam.length; ik++) if (mam[ik].kus.typ === "kosile" && mam[ik].vrstva.varianta !== "klasicka") iKosile = ik;
    var klasicka = iKosile >= 0 ? vrstvaPro(postava.id, "kosile", "klasicka") : null;
    cekani.push(klasicka && klasicka.url ? obrazek(klasicka.url).catch(function () { return null; }) : Promise.resolve(null));
    var naCm = bodyNaCm(postava);
    return Promise.all(cekani).then(function (nactene) {
      var klasickaImg = nactene[mam.length * 4] || null;
      var vyrez = oblast(postava);
      /*
       * Plné plátno ve dvojnásobném rozlišení postavy: vykreslené kusy
       * jsou v něm ostré i v přiblížení. Kulisa se jen zvětší (je to
       * hladká látka), práce navíc je jedno zvětšení obrázku na vrstvu.
       */
      cil.width = Math.round(vyrez.w * PLNE);
      cil.height = Math.round(vyrez.h * PLNE);
      var ctx = cil.getContext("2d");
      ctx.clearRect(0, 0, cil.width, cil.height);
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = "high";
      ctx.save();
      ctx.scale(PLNE, PLNE);
      ctx.translate(-vyrez.x, -vyrez.y);
      /* Vesta na modelu: kšandy pod ní nesmí vykouknout nad ramenem (nadVestou) */
      var vestaImg = null;
      for (var vi = 0; vi < mam.length; vi++) if (mam[vi].kus.typ === "vesta" && nactene[vi]) vestaImg = nactene[vi];
      var cilCtx = ctx;
      var iPostavy = -1;
      for (var ip = 0; ip < mam.length; ip++) if (mam[ip].kus.typ === "postava") iPostavy = ip;
      for (var j = 0; j < mam.length; j++) {
        var img = nactene[j];
        if (!img) continue;
        var def = defVrstvy(mam[j].kus.typ);
        var orez = vestaImg && mam[j].kus.typ === "ksandy" ? nadVestou(vestaImg, sirka, vyska) : null;
        if (orez) {
          /* Kšandy se nakreslí bokem, odřízne se, co je nad vestou, a pak teprve na model */
          if (!pomocneKsandy) pomocneKsandy = document.createElement("canvas");
          pomocneKsandy.width = cil.width;
          pomocneKsandy.height = cil.height;
          var kctx = pomocneKsandy.getContext("2d");
          kctx.imageSmoothingEnabled = true;
          kctx.imageSmoothingQuality = "high";
          kctx.setTransform(PLNE, 0, 0, PLNE, -vyrez.x * PLNE, -vyrez.y * PLNE);
          ctx = kctx;
        }
        var vzorekImg = nactene[mam.length * 2 + j] || null;
        var kovImg = nactene[mam.length + j] || null;
        var vykImg = nactene[mam.length * 3 + j] || null;
        var zmenseni = vzorekImg && mam[j].vzorekCm && naCm
          ? (mam[j].vzorekCm * naCm) / Math.max(1, vzorekImg.width) : 1;
        /*
         * Doplněk vrhá na košili jemný stín. Bez něj ležel jako nálepka —
         * přesně to „kostrbaté" na šablonách. Stín se bere z průhlednosti
         * vrstvy, takže sedí na tvar.
         */
        var stin = def && def.zbozi && naCm;
        if (stin) {
          ctx.shadowColor = "rgba(0,0,0,.28)";
          /* Stín se transformací plátna nezvětšuje — násobí se ručně */
          ctx.shadowBlur = Math.max(2, naCm * 0.5) * PLNE;
          ctx.shadowOffsetX = 0;
          ctx.shadowOffsetY = Math.max(1, naCm * 0.18) * PLNE;
        }
        if (mam[j].kus.typ === "sako" && iPostavy >= 0 && nactene[iPostavy]) {
          var stredX = postava.kotvy && postava.kotvy.kravata ? postava.kotvy.kravata[0] : sirka / 2;
          var podpaziM = podpaziSaka(img, nactene[iPostavy], sirka, vyska, stredX);
          if (podpaziM.mazat) {
            var stinPred = ctx.shadowColor;
            ctx.shadowColor = "rgba(0,0,0,0)";
            ctx.globalCompositeOperation = "destination-out";
            ctx.drawImage(podpaziM.mazat, 0, 0, sirka, vyska);
            ctx.globalCompositeOperation = "source-over";
            ctx.shadowColor = stinPred;
          }
          if (podpaziM.sako) img = podpaziM.sako;
        }
        if (mam[j].kus.typ === "postava" && klasickaImg && iKosile >= 0 && nactene[iKosile]) {
          var opraveny = bezLimce(img, klasickaImg, nactene[iKosile], sirka, vyska);
          if (opraveny) img = opraveny;
        }
        /*
         * Kapesníček zastrčený pod klopou (Patrik, 21. 12.): postava může
         * mít čáru ořezu — co je od ní ke středu hrudi, se nekreslí. Kresba
         * výrobku zůstává celá, ořízne se až tady.
         */
        var cara = mam[j].kus.typ === "kapesnicek" && postava.kotvy && postava.kotvy.orez;
        if (cara) { ctx.save(); orizniPodKlopou(ctx, cara, sirka + vyska); }
        if (vykImg) {
          var vk = mam[j].vykresleni;
          ctx.drawImage(vykImg, vk[1], vk[2], vk[3], vk[4]);
        } else if (def && def.barvitelna && (mam[j].kus.hex || vzorekImg)) {
          ctx.drawImage(oblec(img, mam[j].kus.hex, vzorekImg, sirka, vyska, zmenseni, mam[j].roh), 0, 0);
        } else {
          ctx.drawImage(img, 0, 0, sirka, vyska);
        }
        if (kovImg && !vykImg) ctx.drawImage(kovImg, 0, 0, sirka, vyska);
        if (cara) ctx.restore();
        if (stin) {
          ctx.shadowColor = "rgba(0,0,0,0)";
          ctx.shadowBlur = 0;
          ctx.shadowOffsetY = 0;
        }
        if (orez) {
          ctx.globalCompositeOperation = "destination-out";
          ctx.drawImage(orez, 0, 0, sirka, vyska);
          ctx.globalCompositeOperation = "source-over";
          ctx = cilCtx;
          ctx.save();
          ctx.setTransform(1, 0, 0, 1, 0, 0);
          ctx.drawImage(pomocneKsandy, 0, 0);
          ctx.restore();
        }
      }
      ctx.restore();
      return vyrez;
    });
  }

  /**
   * Ořez polorovinou: zůstává strana vlevo od směru čáry (x1, y1) → (x2, y2)
   * — aplikace ji tak otočí při ukládání (kapesníček vlevo, klopa vpravo).
   */
  function orizniPodKlopou(ctx, c, delka) {
    var dx = c[2] - c[0];
    var dy = c[3] - c[1];
    var d = Math.sqrt(dx * dx + dy * dy) || 1;
    var ux = dx / d;
    var uy = dy / d;
    var L = 4 * delka;
    ctx.beginPath();
    ctx.moveTo(c[0] - ux * L, c[1] - uy * L);
    ctx.lineTo(c[2] + ux * L, c[3] + uy * L);
    ctx.lineTo(c[2] + ux * L - uy * L, c[3] + uy * L + ux * L);
    ctx.lineTo(c[0] - ux * L - uy * L, c[1] - uy * L + ux * L);
    ctx.closePath();
    ctx.clip();
  }

  /*
   * Varianta kulisy, která pro postavu není (stojáček má jen dospělý):
   * vezme se první nakreslená. Dřív se nekreslilo nic a vykoukla košile
   * z fotky postavy — šedá, ať zákazník volil, co volil (kojenec, 20. 12.).
   * Zboží se nenahrazuje: jiná varianta by byla jiný výrobek.
   */
  function zalozniVrstva(postavaId, typ) {
    var def = defVrstvy(typ);
    if (!def || def.zbozi) return null;
    var vv = def.varianty || [];
    for (var i = 0; i < vv.length; i++) {
      var v = vrstvaPro(postavaId, typ, vv[i].id);
      if (v) return v;
    }
    return null;
  }

  /*
   * Postava bez starého límce pod košilí s jiným límcem. V každém sloupci,
   * kde nad límcem z fotky je krk a nová košile límec nezakrývá, se krk
   * protáhne dolů (zrcadlením pruhu kůže těsně nad límcem, s lehkým
   * stínem). Spočítá se jednou pro postavu a košili.
   */
  var limce = {};
  function bezLimce(postImg, klasImg, novaImg, sirka, vyska) {
    var klic = (postImg.src || "") + "|" + (novaImg.src || "") + "|" + sirka;
    if (limce[klic] !== undefined) return limce[klic];
    var out = null;
    try {
      var c = document.createElement("canvas");
      c.width = sirka;
      c.height = vyska;
      var g = c.getContext("2d");
      var data = function (img) { g.clearRect(0, 0, sirka, vyska); g.drawImage(img, 0, 0, sirka, vyska); return g.getImageData(0, 0, sirka, vyska).data; };
      var K = data(klasImg);
      var N = data(novaImg);
      g.clearRect(0, 0, sirka, vyska);
      g.drawImage(postImg, 0, 0, sirka, vyska);
      var obr = g.getImageData(0, 0, sirka, vyska);
      var P = obr.data;
      var zmen = 0;
      for (var x = 0; x < sirka; x++) {
        var y = 0;
        while (y < vyska && K[(y * sirka + x) * 4 + 3] <= 60) y++;
        if (y >= vyska || y < 4) continue;
        var nad = y - 1;
        if (P[(nad * sirka + x) * 4 + 3] < 200 || N[(nad * sirka + x) * 4 + 3] > 60) continue;
        var y1 = y;
        while (y1 < vyska && K[(y1 * sirka + x) * 4 + 3] > 60 && N[(y1 * sirka + x) * 4 + 3] < 200) y1++;
        if (y1 === y) continue;
        var pas = 0;
        while (pas < 24 && nad - pas >= 0 && P[((nad - pas) * sirka + x) * 4 + 3] > 200 && K[((nad - pas) * sirka + x) * 4 + 3] <= 60) pas++;
        if (pas < 3) continue;
        for (var yy = y; yy < y1; yy++) {
          var posun = (yy - y) % (pas * 2);
          var zdroj = posun < pas ? nad - posun : nad - (pas * 2 - 1 - posun);
          var si = (zdroj * sirka + x) * 4;
          var di = (yy * sirka + x) * 4;
          var k = 1 - Math.min(0.14, (yy - y) / 360);
          P[di] = P[si] * k; P[di + 1] = P[si + 1] * k; P[di + 2] = P[si + 2] * k; P[di + 3] = 255;
          zmen++;
        }
      }
      if (zmen) { g.putImageData(obr, 0, 0); out = c; }
    } catch (e) { out = null; }
    limce[klic] = out;
    return out;
  }

  /*
   * Co je nad vestou: v každém sloupci od horního okraje plátna po horní
   * hranu vesty (a celý sloupec, kde vesta není). Patrik (30. 11.): „i když
   * jsou kšandy správně pod vestou, tak divně vyčuhují na rameni" —
   * šablona kšand vede přes rameno, kde už vesta nesahá. Pod vestou
   * kšandy vidět nejsou, tak se tam odříznou celé.
   */
  var pomocneKsandy = null;
  var maskyVesty = {};
  function nadVestou(vestaImg, sirka, vyska) {
    var klic = vestaImg.src + "|" + sirka + "x" + vyska;
    if (maskyVesty[klic] !== undefined) return maskyVesty[klic];
    var out = null;
    try {
      var c = document.createElement("canvas");
      c.width = sirka;
      c.height = vyska;
      var cx = c.getContext("2d");
      cx.drawImage(vestaImg, 0, 0, sirka, vyska);
      var d = cx.getImageData(0, 0, sirka, vyska).data;
      var m = document.createElement("canvas");
      m.width = sirka;
      m.height = vyska;
      var mx = m.getContext("2d");
      mx.fillStyle = "#000";
      for (var x = 0; x < sirka; x++) {
        var y = 0;
        while (y < vyska && d[(y * sirka + x) * 4 + 3] <= 128) y++;
        /* O dva body pod hranu — lem vesty je poloprůhledný */
        mx.fillRect(x, 0, 1, y >= vyska ? vyska : y + 2);
      }
      out = m;
    } catch (e) { out = null; }
    maskyVesty[klic] = out;
    return out;
  }

  /*
   * Podpaží pod sakem. Patrik (21. 12.): „nějak špatně to ořezává tu díru
   * mezi rukama a tělem" — u dvouřadého saka vykukovala v podpaží a podél
   * rukávu bílá košile z fotky postavy. Sako je nakreslené jako další
   * krok oblékání a model mu ruce nepatrně posunul: rukáv je o pár bodů
   * vedle ruky z fotky, takže co z ruky přečnívá, zůstalo vidět.
   *
   * Pod sakem se proto vymaže (než se sako nakreslí):
   *  1. **díra mezi rukávem a tělem** — uzavřená mezera v saku, kde je
   *     na fotce postavy pozadí (ne výstřih uprostřed, ne malá dírka);
   *  2. **proužek ruky podél rukávu** — kde rukáv kryje ruku aspoň ze
   *     70 %, zbytek ruky na kraji (nejvýš 15 % její šířky) je košile,
   *     která pod sakem být nemá. Manžeta a ruka pod rukávem zůstanou:
   *     tam rukáv ruku nekryje.
   * Kraj saka je poloprůhledný, tak se maže i o dva body pod něj.
   *  3. **mezera mezi rukávem a bokem**, kde ji model zaplnil tmavým
   *     pruhem látky (viz níž u kroku 3).
   */
  var podpazi = {};
  function podpaziSaka(sakoImg, postImg, sirka, vyska, stredX) {
    var klic = (sakoImg.src || "") + "|" + (postImg.src || "") + "|" + sirka + "x" + vyska;
    if (podpazi[klic] !== undefined) return podpazi[klic];
    /* mazat: co se pod sakem vymaže; sako: mapa světla se stínem pod rukávem */
    var out = { mazat: null, sako: null };
    try {
      var c = document.createElement("canvas");
      c.width = sirka;
      c.height = vyska;
      var g = c.getContext("2d");
      g.drawImage(sakoImg, 0, 0, sirka, vyska);
      var A = g.getImageData(0, 0, sirka, vyska).data;
      g.clearRect(0, 0, sirka, vyska);
      g.drawImage(postImg, 0, 0, sirka, vyska);
      var P = g.getImageData(0, 0, sirka, vyska).data;
      g.clearRect(0, 0, sirka, vyska);
      var n = sirka * vyska;

      var smaz = new Uint8Array(n);
      var pocet = 0;
      var fronta = new Int32Array(n);
      var hlava = 0;
      var konec = 0;
      /* 1. Mimo sako, kam se dá dojít od kraje obrázku */
      var venku = new Uint8Array(n);
      var ven = function (i) { if (!venku[i] && A[i * 4 + 3] < 128) { venku[i] = 1; fronta[konec++] = i; } };
      var x, y, i;
      for (x = 0; x < sirka; x++) { ven(x); ven((vyska - 1) * sirka + x); }
      for (y = 0; y < vyska; y++) { ven(y * sirka); ven(y * sirka + sirka - 1); }
      while (hlava < konec) {
        i = fronta[hlava++];
        x = i % sirka;
        if (x > 0) ven(i - 1);
        if (x < sirka - 1) ven(i + 1);
        if (i >= sirka) ven(i - sirka);
        if (i < n - sirka) ven(i + sirka);
      }
      /* Uzavřené díry v saku: v podpaží je na fotce postavy pozadí */
      var videno = new Uint8Array(n);
      var okoli = sirka * 0.04;
      for (var start = 0; start < n; start++) {
        if (venku[start] || videno[start] || A[start * 4 + 3] >= 128) continue;
        hlava = 0;
        konec = 0;
        fronta[konec++] = start;
        videno[start] = 1;
        var minX = sirka;
        var maxX = 0;
        var prazdne = 0;
        while (hlava < konec) {
          i = fronta[hlava++];
          x = i % sirka;
          if (x < minX) minX = x;
          if (x > maxX) maxX = x;
          if (P[i * 4 + 3] < 128) prazdne++;
          var sousede = [x > 0 ? i - 1 : -1, x < sirka - 1 ? i + 1 : -1, i >= sirka ? i - sirka : -1, i < n - sirka ? i + sirka : -1];
          for (var si = 0; si < 4; si++) {
            var j = sousede[si];
            if (j < 0 || venku[j] || videno[j] || A[j * 4 + 3] >= 128) continue;
            videno[j] = 1;
            fronta[konec++] = j;
          }
        }
        var uprostred = minX <= stredX + okoli && maxX >= stredX - okoli;
        if (uprostred || prazdne < 12) continue;
        for (var q = 0; q < konec; q++) { smaz[fronta[q]] = 1; pocet++; }
      }
      /* 2. Proužek ruky z fotky podél rukávu */
      var useky = [];
      var hrany = [[], []];
      for (y = 0; y < vyska; y++) {
        useky.length = 0;
        var r = y * sirka;
        for (x = 0; x < sirka; x++) {
          if (P[(r + x) * 4 + 3] < 128) continue;
          var od = x;
          while (x < sirka && P[(r + x) * 4 + 3] >= 128) x++;
          useky.push([od, x - 1]);
        }
        /*
         * 2a. Okraj postavy z fotky vně saka — i nad podpažím a u
         * kojence (Patrik, 22. 12.: obrys ruky vedle rukávu). Kde sako
         * začíná kousek od okraje postavy a dál pokračuje, je to, co
         * z fotky vykukuje, košile (nebo obrys), a pryč s tím i se dvěma
         * body poloprůhledného kraje. Kůže (ruka pod rukávem) zůstane.
         */
        if (useky.length) {
          for (var okr = 0; okr < 2; okr++) {
            var krajP = okr === 0 ? useky[0][0] : useky[useky.length - 1][1];
            var dovnitr = okr === 0 ? 1 : -1;
            var xs0 = krajP;
            var kroku = 0;
            var mezOkraje = Math.max(4, Math.round(sirka * 0.025));
            while (kroku <= mezOkraje && xs0 >= 0 && xs0 < sirka && A[(r + xs0) * 4 + 3] < 128) { xs0 += dovnitr; kroku++; }
            if (kroku > mezOkraje || xs0 < 0 || xs0 >= sirka) continue;
            var pevne = true;
            for (var kp = 0; kp < 8 && pevne; kp++) {
              var xpv = xs0 + dovnitr * kp;
              if (xpv < 0 || xpv >= sirka || A[(r + xpv) * 4 + 3] < 128) pevne = false;
            }
            if (!pevne) continue;
            if (kroku > 2) {
              /* Jen bezbarvé (košile, obrys) — ruka má barvu kůže */
              var syt = 0;
              for (var kq = 0; kq < kroku; kq++) {
                var iq = (r + krajP + dovnitr * kq) * 4;
                var mxq = Math.max(P[iq], P[iq + 1], P[iq + 2]);
                var mnq = Math.min(P[iq], P[iq + 1], P[iq + 2]);
                syt += mxq ? (mxq - mnq) / mxq : 0;
              }
              if (syt / kroku > 0.2) continue;
            }
            for (var kz2 = -2; kz2 < kroku; kz2++) {
              var xz = krajP + dovnitr * kz2;
              if (xz < 0 || xz >= sirka || smaz[r + xz] || A[(r + xz) * 4 + 3] >= 250) continue;
              smaz[r + xz] = 1;
              pocet++;
            }
          }
        }
        if (useky.length < 3) continue;
        var ruce = [useky[0], useky[useky.length - 1]];
        for (var ir = 0; ir < 2; ir++) {
          var a = ruce[ir][0];
          var b = ruce[ir][1];
          var w = b - a + 1;
          var kryto = 0;
          for (x = a; x <= b; x++) if (A[(r + x) * 4 + 3] >= 128) kryto++;
          if (kryto < w * 0.7) continue;
          var mez = Math.max(2, Math.round(w * 0.15));
          x = a;
          while (x <= b && A[(r + x) * 4 + 3] < 128) x++;
          if (x - a <= mez) for (var xl = a; xl < x; xl++) if (!smaz[r + xl]) { smaz[r + xl] = 1; pocet++; }
          x = b;
          while (x >= a && A[(r + x) * 4 + 3] < 128) x--;
          if (b - x <= mez) for (var xp = x + 1; xp <= b; xp++) if (!smaz[r + xp]) { smaz[r + xp] = 1; pocet++; }
          /*
           * Ruka, která na fotce visí volně (mezi rukou a tělem je
           * pozadí). Kde ji rukáv saka kryje, zapamatuje se pruh, ve
           * kterém se hledá mezera mezi rukávem a bokem (krok 3): od
           * vnitřní třetiny ruky z fotky po kousek za mezeru — model
           * rukáv často posune.
           */
          var tel = ir === 0 ? useky[1] : useky[useky.length - 2];
          var g0 = ir === 0 ? b + 1 : tel[1] + 1;
          var g1 = ir === 0 ? tel[0] - 1 : a - 1;
          if (g1 - g0 < 1) continue;
          var wr = b - a + 1;
          var lo = ir === 0 ? Math.round(b - wr * 0.4) : g0 - 6;
          var hi = ir === 0 ? g1 + 6 : Math.round(a + wr * 0.4);
          hrany[ir].push([y, Math.max(8, lo), Math.min(sirka - 9, hi), g1 - g0 + 1, wr]);
        }
      }
      /*
       * 3. Mezera mezi rukávem a bokem. Patrik (22. 12.): „stále to tam
       * nějak splývá… vypadá to, jako by mezi rukávem a tělem bylo nějaké
       * modré pozadí". Na fotce postavy visí ruka volně, model ale rukáv
       * nakreslil přes bok saka a mezeru vyplnil tmavým pruhem látky,
       * který v barvě obleku vypadá jako modré pozadí. (Malovaný stín
       * podél švu to nespravil — šev byl schodovitý a pruh zůstal.)
       *
       * Teď se ten pruh vystřihne a je vidět pozadí, jako v podpaží nad
       * ním: v každém úseku řádků, kde rukáv kryje ruku z fotky, se najde
       * souvislá čára nejtmavšího údolí mapy světla (o nejvýš bod na
       * řádek), v každém řádku se změří, jak široké tmavé údolí kolem ní
       * je, střed i šířka se vyhladí přes řádky a nahoře i dole se mezera
       * zúží do špičky. Kraje jsou vyhlazené (částečné krytí bodu).
       */
      var rez = null;
      var zalepit = [];
      var Lv = null;
      var bx0 = 0;
      var by0 = 0;
      var bw = 0;
      var sv3 = function (xx, yy) { return Lv[(yy - by0) * bw + xx - bx0]; };
      for (var strana = 0; strana < 2; strana++) {
        var hr = hrany[strana];
        if (hr.length < 12) continue;
        /*
         * Mapa světla rozmazaná 3 × 3 (průhledné = tma) — jen v obdélníku
         * kolem pruhů téhle strany, celé plátno by se počítalo zbytečně.
         */
        var mx0 = sirka;
        var mx1 = 0;
        var my0 = vyska;
        var my1 = 0;
        var mw = 0;
        for (var ih = 0; ih < hr.length; ih++) {
          if (hr[ih][1] < mx0) mx0 = hr[ih][1];
          if (hr[ih][2] > mx1) mx1 = hr[ih][2];
          if (hr[ih][0] < my0) my0 = hr[ih][0];
          if (hr[ih][0] > my1) my1 = hr[ih][0];
          if (hr[ih][4] > mw) mw = hr[ih][4];
        }
        bx0 = Math.max(0, Math.floor(mx0 - mw * 0.3 - 12));
        var bx1 = Math.min(sirka - 1, Math.ceil(mx1 + mw * 0.3 + 12));
        by0 = Math.max(0, my0 - 1);
        var by1 = Math.min(vyska - 1, my1 + 1);
        bw = bx1 - bx0 + 1;
        var bh = by1 - by0 + 1;
        var radky = new Float32Array(bw * bh);
        Lv = new Float32Array(bw * bh);
        for (y = by0; y <= by1; y++) {
          for (x = bx0; x <= bx1; x++) {
            var sum = 0;
            for (var ox = -1; ox <= 1; ox++) {
              var ii = y * sirka + Math.max(0, Math.min(sirka - 1, x + ox));
              sum += A[ii * 4 + 3] >= 128 ? A[ii * 4] : 0;
            }
            radky[(y - by0) * bw + x - bx0] = sum / 3;
          }
        }
        for (y = by0; y <= by1; y++) {
          var ya = Math.max(by0, y - 1) - by0;
          var yb = Math.min(by1, y + 1) - by0;
          for (x = 0; x < bw; x++) Lv[(y - by0) * bw + x] = (radky[ya * bw + x] + radky[(y - by0) * bw + x] + radky[yb * bw + x]) / 3;
        }
        var zac = 0;
        while (zac < hr.length) {
          var kon = zac;
          while (kon + 1 < hr.length && hr[kon + 1][0] === hr[kon][0] + 1) kon++;
          var delka = kon - zac + 1;
          if (delka >= 12) {
            /* Souvislá čára nejtmavšího údolí (údolí = o kolik je bod tmavší než okolí v řádku) */
            var udoli = function (xx, yy) {
              var ok = 0;
              for (var o2 = -6; o2 <= 6; o2++) ok += sv3(xx + o2, yy);
              return ok / 13 - sv3(xx, yy);
            };
            var predchozi = null;
            var zpet = [];
            for (var kd = zac; kd <= kon; kd++) {
              var lo2 = hr[kd][1];
              var hi2 = hr[kd][2];
              var radekDP = { lo: lo2, hi: hi2, v: [] };
              var odkud = [];
              for (var xd = lo2; xd <= hi2; xd++) {
                var nejlepsi = 0;
                var od2 = -1;
                if (predchozi) {
                  nejlepsi = -1e9;
                  for (var dx2 = -1; dx2 <= 1; dx2++) {
                    var xp2 = xd + dx2;
                    if (xp2 < predchozi.lo || xp2 > predchozi.hi) continue;
                    var hod = predchozi.v[xp2 - predchozi.lo];
                    if (hod > nejlepsi) { nejlepsi = hod; od2 = xp2; }
                  }
                  if (od2 < 0) nejlepsi = 0;
                }
                radekDP.v.push(nejlepsi + udoli(xd, hr[kd][0]));
                odkud.push(od2);
              }
              zpet.push({ lo: lo2, odkud: odkud });
              predchozi = radekDP;
            }
            var cesta = new Array(delka);
            var konecX = predchozi.lo;
            var maxV = -1e9;
            for (var xk = 0; xk < predchozi.v.length; xk++) if (predchozi.v[xk] > maxV) { maxV = predchozi.v[xk]; konecX = predchozi.lo + xk; }
            for (var kz = delka - 1; kz >= 0; kz--) {
              cesta[kz] = konecX;
              var dalsiX = zpet[kz].odkud[konecX - zpet[kz].lo];
              if (dalsiX < 0) dalsiX = konecX;
              konecX = dalsiX;
            }
            /* Šířka tmavého údolí kolem čáry v každém řádku */
            var stredy = [];
            var sirky = [];
            for (var k = zac; k <= kon; k++) {
              var yy3 = hr[k][0];
              var lo3 = hr[k][1];
              var hi3 = hr[k][2];
              var w3 = hr[k][4];
              var okoli2 = [];
              for (x = Math.max(bx0, Math.round(lo3 - 0.2 * w3)); x <= Math.min(bx0 + bw - 1, Math.round(hi3 + 0.2 * w3)); x++) okoli2.push(sv3(x, yy3));
              okoli2.sort(function (p1, p2) { return p1 - p2; });
              var F = okoli2[Math.floor(okoli2.length * 0.7)] || 0;
              var mezT = F * 0.85;
              var xc = cesta[k - zac];
              var l3 = xc;
              var r3 = xc;
              var tmave = function (xx) { return xx >= bx0 && xx < bx0 + bw && sv3(xx, yy3) < mezT; };
              while (l3 - 1 >= lo3 - 3 && (tmave(l3 - 1) || tmave(l3 - 2))) l3--;
              while (r3 + 1 <= hi3 + 3 && (tmave(r3 + 1) || tmave(r3 + 2))) r3++;
              /*
               * Šířka mezery podle mezery na fotce (hladká, protože je to
               * obrys postavy), ne podle šířky tmavého pruhu — ta skáče
               * a mezera pak měla tvar plamínku (kojenec). Pruh jen říká,
               * jestli tu mezera je.
               */
              var sirka3 = tmave(xc) ? Math.max(2.5, Math.min(0.55 * hr[k][3] + 1.5, 0.3 * w3)) : 0;
              sirky.push(sirka3);
              stredy.push(sirka3 > 0 ? (l3 + r3 + 1) / 2 : xc + 0.5);
            }
            var median = function (pole, r4) {
              var vysl = [];
              for (var i4 = 0; i4 < pole.length; i4++) {
                var okno4 = pole.slice(Math.max(0, i4 - r4), Math.min(pole.length, i4 + r4 + 1)).sort(function (p1, p2) { return p1 - p2; });
                vysl.push(okno4[okno4.length >> 1]);
              }
              return vysl;
            };
            var prumer = function (pole, r4) {
              var vysl = [];
              for (var i4 = 0; i4 < pole.length; i4++) {
                var su = 0;
                var po = 0;
                for (var j4 = Math.max(0, i4 - r4); j4 <= Math.min(pole.length - 1, i4 + r4); j4++) { su += pole[j4]; po++; }
                vysl.push(su / po);
              }
              return vysl;
            };
            stredy = prumer(median(stredy, 8), 8);
            sirky = prumer(median(sirky, 9), 8);
            /*
             * Mezi prvním a posledním vystřiženým řádkem mezera nepřeruší:
             * ruka na fotce visí volně celou cestu, tak tam, kde model
             * nakreslil rukáv až na bok, zůstane aspoň úzká škvíra (dítě:
             * mezera v podpaží, pak rukáv na boku, pak zase mezera).
             */
            var prvni = -1;
            var posledni = -1;
            for (var k6 = 0; k6 < delka; k6++) if (sirky[k6] >= 1.2) { if (prvni < 0) prvni = k6; posledni = k6; }
            for (var k7 = prvni; k7 >= 0 && k7 <= posledni; k7++) if (sirky[k7] < 2.5) sirky[k7] = 2.5;
            /*
             * Jeden hladký tvar mezery. Patrik (22. 12.): „dítě i kojenec
             * jsou nějací kostrbatí" — díra v podpaží z vrstvy (vystřižená
             * podle barvy) má zubaté a zvlněné kraje a vedle hladkého
             * výstřihu to dělalo schody. Kraje mezery v každém řádku jsou
             * teď výstřih i díra dohromady; levý a pravý kraj se vyhladí
             * (medián, pak průměr přes řádky). Co je uvnitř, se vystřihne;
             * co z díry trčí ven, se zalepí látkou ze sousedství (krok 4).
             */
            var Lk = [];
            var Rk = [];
            for (var k5 = 0; k5 < delka; k5++) {
              /* Nahoře i dole do špičky */
              var spicka = Math.min(1, (k5 + 1) / 16, (delka - k5) / 14);
              var ws = sirky[k5] * spicka;
              var yk = hr[zac + k5][0];
              var lk = ws >= 1.2 ? stredy[k5] - ws / 2 : NaN;
              var rk = ws >= 1.2 ? stredy[k5] + ws / 2 : NaN;
              /* Díra kolem čáry (průhledná místa saka, přes jeden bod) */
              var xc5 = Math.round(stredy[k5] - 0.5);
              var hl = -1;
              var hrX = -1;
              /* Díra, která výstřih těsně míjí (do 6 bodů), se k němu připojí — jinak by vedle sebe zůstaly dvě */
              var odX5 = isNaN(lk) ? xc5 - 3 : Math.floor(lk) - 6;
              var doX5 = isNaN(rk) ? xc5 + 3 : Math.ceil(rk) + 6;
              for (var xd5 = odX5; xd5 <= doX5; xd5++) {
                if (xd5 >= 0 && xd5 < sirka && A[(yk * sirka + xd5) * 4 + 3] < 128) { hl = xd5; hrX = xd5; break; }
              }
              if (hl >= 0) {
                while (hl - 1 >= 0 && (A[(yk * sirka + hl - 1) * 4 + 3] < 128 || (hl - 2 >= 0 && A[(yk * sirka + hl - 2) * 4 + 3] < 128))) hl--;
                while (hrX + 1 < sirka && (A[(yk * sirka + hrX + 1) * 4 + 3] < 128 || (hrX + 2 < sirka && A[(yk * sirka + hrX + 2) * 4 + 3] < 128))) hrX++;
                /* Díra spojená s pozadím venku (kolem rukávu) se nepočítá */
                if (hrX - hl > hr[zac + k5][4]) hl = -1;
              }
              if (hl >= 0) {
                lk = isNaN(lk) ? hl : Math.min(lk, hl);
                rk = isNaN(rk) ? hrX + 1 : Math.max(rk, hrX + 1);
              }
              Lk.push(lk);
              Rk.push(rk);
            }
            var hladky = function (pole, rMed, rPrum) {
              var vysl = [];
              for (var i4 = 0; i4 < pole.length; i4++) {
                if (isNaN(pole[i4])) { vysl.push(NaN); continue; }
                var okno4 = [];
                for (var j4 = Math.max(0, i4 - rMed); j4 <= Math.min(pole.length - 1, i4 + rMed); j4++) if (!isNaN(pole[j4])) okno4.push(pole[j4]);
                okno4.sort(function (p1, p2) { return p1 - p2; });
                vysl.push(okno4[okno4.length >> 1]);
              }
              var vysl2 = [];
              for (var i5 = 0; i5 < vysl.length; i5++) {
                if (isNaN(vysl[i5])) { vysl2.push(NaN); continue; }
                var su = 0;
                var po = 0;
                for (var j5 = Math.max(0, i5 - rPrum); j5 <= Math.min(vysl.length - 1, i5 + rPrum); j5++) if (!isNaN(vysl[j5])) { su += vysl[j5]; po++; }
                vysl2.push(su / po);
              }
              return vysl2;
            };
            /*
             * Hladí se osa a šířka zvlášť: osa víc (zvlněná díra u kojence
             * dělala „plamínek"), šířka méně, ať mezera drží tvar.
             */
            var osa = [];
            var sir = [];
            for (var k11 = 0; k11 < delka; k11++) {
              osa.push(isNaN(Lk[k11]) ? NaN : (Lk[k11] + Rk[k11]) / 2);
              sir.push(isNaN(Lk[k11]) ? NaN : Rk[k11] - Lk[k11]);
            }
            var osaH = hladky(osa, 8, 14);
            var sirH = hladky(sir, 6, 8);
            var Lh = [];
            var Rh = [];
            for (var k12 = 0; k12 < delka; k12++) {
              Lh.push(isNaN(osaH[k12]) ? NaN : osaH[k12] - sirH[k12] / 2);
              Rh.push(isNaN(osaH[k12]) ? NaN : osaH[k12] + sirH[k12] / 2);
            }
            /* Konce každého kusu mezery do oblé špičky (ne rovně useknuté) */
            var kus0 = -1;
            for (var k9 = 0; k9 <= delka; k9++) {
              var plny = k9 < delka && !isNaN(Lh[k9]);
              if (plny && kus0 < 0) kus0 = k9;
              if (!plny && kus0 >= 0) {
                var kus1 = k9 - 1;
                for (var k10 = kus0; k10 <= kus1; k10++) {
                  var t10 = Math.min(1, (k10 - kus0 + 1) / 9, (kus1 - k10 + 1) / 9);
                  var zuz = Math.sqrt(t10);
                  var c10 = (Lh[k10] + Rh[k10]) / 2;
                  var w10 = (Rh[k10] - Lh[k10]) * zuz;
                  Lh[k10] = c10 - w10 / 2;
                  Rh[k10] = c10 + w10 / 2;
                }
                kus0 = -1;
              }
            }
            for (var k8 = 0; k8 < delka; k8++) {
              if (isNaN(Lh[k8]) || Rh[k8] - Lh[k8] < 1.2) continue;
              var yk8 = hr[zac + k8][0];
              var rr5 = yk8 * sirka;
              var s5 = Lh[k8];
              var e5 = Rh[k8];
              for (x = Math.max(0, Math.floor(s5) - 16); x <= Math.min(sirka - 1, Math.ceil(e5) + 16); x++) {
                var kryti = Math.max(0, Math.min(x + 1, e5) - Math.max(x, s5));
                if (kryti > 0) {
                  if (!rez) rez = new Float32Array(n);
                  if (kryti > rez[rr5 + x]) rez[rr5 + x] = kryti;
                } else if (A[(rr5 + x) * 4 + 3] < 250 && x > s5 - 16 && x < e5 + 16) {
                  /*
                   * Kousek díry (nebo poloprůhledný roztřepený kraj) mimo
                   * hladký tvar — zalepit. Jen když sousedí s mezerou a za
                   * ním je zase látka (výběžek díry), ne pozadí pod lemem.
                   */
                  var spojeno2 = true;
                  var krokX = x < s5 ? 1 : -1;
                  for (var xq2 = x + krokX; (krokX > 0 ? xq2 < s5 : xq2 >= e5); xq2 += krokX) if (A[(rr5 + xq2) * 4 + 3] >= 250) { spojeno2 = false; break; }
                  var zaNim = false;
                  for (var dq = 1; dq <= 14 && !zaNim; dq++) {
                    var xq5 = x - krokX * dq;
                    if (xq5 >= 0 && xq5 < sirka && A[(rr5 + xq5) * 4 + 3] >= 250) zaNim = true;
                  }
                  if (spojeno2 && zaNim) zalepit.push(rr5 + x);
                }
              }
            }
          }
          zac = kon + 1;
        }
      }
      if (rez || zalepit.length) {
        /* Vystřižené ze saka (mapa světla) … */
        var cs = document.createElement("canvas");
        cs.width = sirka;
        cs.height = vyska;
        var gs = cs.getContext("2d");
        var obrS = gs.createImageData(sirka, vyska);
        var D2 = obrS.data;
        D2.set(A);
        /*
         * 4. Zalepit, co z díry trčí ven: světlo se rozlije ze sousedních
         * bodů látky (několik kol, vždy z těch, které už světlo mají).
         */
        if (zalepit.length) {
          /*
           * Světlo do zalepeného místa: medián látky okolo (11 × 11), bez
           * bodů u kraje díry — ty bývají tmavý obrys a zalepené místo by
           * pak byla tmavá skvrna.
           */
          var uKraje = function (pk) {
            var xk2 = pk % sirka;
            for (var dyk = -2; dyk <= 2; dyk++) {
              for (var dxk = -2; dxk <= 2; dxk++) {
                var xx2 = xk2 + dxk;
                var qk = pk + dyk * sirka + dxk;
                if (xx2 < 0 || xx2 >= sirka || qk < 0 || qk >= n) continue;
                if (A[qk * 4 + 3] < 128) return true;
              }
            }
            return false;
          };
          for (var iz = 0; iz < zalepit.length; iz++) {
            var pz = zalepit[iz];
            if (rez && rez[pz] > 0) continue;
            var xz3 = pz % sirka;
            var hodn = [];
            for (var dyz = -5; dyz <= 5; dyz++) {
              for (var dxz = -5; dxz <= 5; dxz++) {
                var xz4 = xz3 + dxz;
                var qz = pz + dyz * sirka + dxz;
                if (xz4 < 0 || xz4 >= sirka || qz < 0 || qz >= n) continue;
                if (A[qz * 4 + 3] < 250 || (rez && rez[qz] > 0) || uKraje(qz)) continue;
                hodn.push(A[qz * 4]);
              }
            }
            if (hodn.length < 6) continue;
            hodn.sort(function (p1, p2) { return p1 - p2; });
            var lvz = hodn[hodn.length >> 1];
            /* Poloprůhledný kraj má vlastní světlo — jen se zpevní, smíchané s okolím */
            var vlastni2 = A[pz * 4 + 3] / 255;
            var lv6 = vlastni2 >= 0.5 ? A[pz * 4] * vlastni2 + lvz * (1 - vlastni2) : lvz;
            D2[pz * 4] = D2[pz * 4 + 1] = D2[pz * 4 + 2] = lv6;
            D2[pz * 4 + 3] = 255;
          }
        }
        if (rez) for (i = 0; i < n; i++) if (rez[i] > 0) D2[i * 4 + 3] = Math.round(D2[i * 4 + 3] * (1 - rez[i]));
        gs.putImageData(obrS, 0, 0);
        out.sako = cs;
      }
      if (pocet || rez) {
        /* Dva body pod poloprůhledný kraj saka */
        for (var kolo = 0; kolo < 2; kolo++) {
          var dalsi = Uint8Array.from(smaz);
          for (i = 0; i < n; i++) {
            if (smaz[i]) continue;
            var al = A[i * 4 + 3];
            if (al >= 250 || al === 0) continue;
            x = i % sirka;
            if ((x > 0 && smaz[i - 1]) || (x < sirka - 1 && smaz[i + 1]) || (i >= sirka && smaz[i - sirka]) || (i < n - sirka && smaz[i + sirka])) dalsi[i] = 1;
          }
          smaz = dalsi;
        }
        var obr = g.createImageData(sirka, vyska);
        var d = obr.data;
        for (i = 0; i < n; i++) {
          if (smaz[i]) d[i * 4 + 3] = 255;
          /* … i z vrstev pod ním, ať je v mezeře pozadí */
          else if (rez && rez[i] > 0) d[i * 4 + 3] = Math.round(255 * rez[i]);
        }
        g.putImageData(obr, 0, 0);
        out.mazat = c;
      }
    } catch (e) { out = { mazat: null, sako: null }; }
    podpazi[klic] = out;
    return out;
  }

  /* Plné rozlišení výřezu — zmenšuje se z něj na velikost okna */
  var plne = null;
  var PLNE = 2;

  /*
   * Zmenšení na velikost, ve které se model ukazuje.
   *
   * Plátno má rozměr obrázku postavy (přes tisíc bodů) a prohlížeč ho
   * zmenšoval na třetinu obrazovky sám — bez vyhlazení, takže hrany
   * kravaty a kšand byly zubaté. Teď se zmenší tady, po polovinách a
   * s vyhlazením, na přesný počet bodů displeje.
   */
  /*
   * Lupa. Patrik (23. 11.): „přidej možnost náhled modela přibližovat".
   * Přibližuje se z plného rozlišení výřezu, ne zvětšením obrázku na
   * displeji — vzor kravaty je pak ostrý i na čtyřnásobku. x, y je
   * střed pohledu v dílech výřezu.
   */
  var lupa = { k: 1, x: 0.5, y: 0.5 };
  var pohledTed = null;

  function zmensiNa(cil, zdroj, vyrez) {
    var dpr = Math.min(3, window.devicePixelRatio || 1);
    var k = Math.max(1, Math.min(4, lupa.k || 1));
    var misto = cil.parentNode;
    var scena = misto && misto.parentNode;
    /*
     * Přiblížený model vyplní celou scénu, i pod tlačítky. Patrik (25. 11.):
     * „okno s modelem jej při přiblížení ořezává, mělo by jít přiblížit
     * tak, že model bude pod tlačítky taky vidět". Výška scény se při
     * prvním přiblížení zapamatuje, ať okno neposkočí.
     */
    var vyplnit = k > 1.01 && scena && scena.classList && scena.classList.contains("qkb-scena");
    if (scena && scena.setAttribute) {
      if (vyplnit && scena.getAttribute("data-lupa") !== "1") {
        scena.style.height = scena.offsetHeight + "px";
        scena.setAttribute("data-lupa", "1");
      } else if (!vyplnit && scena.getAttribute("data-lupa") === "1") {
        scena.style.height = "";
        scena.setAttribute("data-lupa", "0");
      }
    }
    var w, h;
    if (vyplnit) {
      w = Math.max(50, Math.min(3200, Math.round((scena.clientWidth || 300) * dpr)));
      h = Math.max(50, Math.min(3200, Math.round((scena.clientHeight || 400) * dpr)));
    } else {
      var vyskaCss = cil.clientHeight || Math.round(window.innerHeight * 0.36);
      /*
       * Model je vysoký podle výšky okna; na úzké scéně (tablet na výšku,
       * rozložený ohebný telefon) by pak byl širší než sloupec. Výšku
       * proto stropujeme šířkou scény, ať se vejde i s tlačítky lupy.
       */
      if (scena && scena.classList && scena.classList.contains("qkb-scena") && scena.clientWidth && zdroj.width) {
        var maxVyska = Math.max(160, Math.floor(((scena.clientWidth - 16) * zdroj.height) / zdroj.width));
        cil.style.maxHeight = maxVyska + "px";
        if (vyskaCss > maxVyska) vyskaCss = maxVyska;
        /* Když vedle modelu nezbude místo na tlačítka lupy, přesunou se do jeho rohu. */
        var sirkaCss = (vyskaCss * zdroj.width) / zdroj.height;
        if (misto.setAttribute) misto.setAttribute("data-uzka", scena.clientWidth - sirkaCss < 88 ? "1" : "0");
      }
      h = Math.max(50, Math.min(Math.round(zdroj.height * 0.75), Math.round(vyskaCss * dpr)));
      w = Math.max(20, Math.round((zdroj.width * h) / zdroj.height));
    }
    /* Pohled má poměr stran cílového plátna; když je širší než model, je kolem pozadí */
    var sh = zdroj.height / k;
    var sw = vyplnit ? sh * (w / h) : zdroj.width / k;
    var sx = sw <= zdroj.width ? Math.max(0, Math.min(zdroj.width - sw, lupa.x * zdroj.width - sw / 2)) : (zdroj.width - sw) / 2;
    var sy = Math.max(0, Math.min(zdroj.height - sh, lupa.y * zdroj.height - sh / 2));
    /* Střed se srovná s tím, kam se pohled opravdu vešel — jinak by tah u kraje „lepil" */
    lupa.x = (sx + sw / 2) / zdroj.width;
    lupa.y = (sy + sh / 2) / zdroj.height;
    /* Kus pohledu, který na modelu opravdu je, a kam na plátno patří */
    var ix0 = Math.max(0, sx), iy0 = Math.max(0, sy);
    var ix1 = Math.min(zdroj.width, sx + sw), iy1 = Math.min(zdroj.height, sy + sh);
    var dx = ((ix0 - sx) * w) / sw, dy = ((iy0 - sy) * h) / sh;
    var dw = ((ix1 - ix0) * w) / sw, dh = ((iy1 - iy0) * h) / sh;
    var mezi = zdroj;
    var mx = ix0, my = iy0, mw = ix1 - ix0, mh = iy1 - iy0;
    while (mw / 2 >= dw * 1.05) {
      var pul = document.createElement("canvas");
      pul.width = Math.max(1, Math.round(mw / 2));
      pul.height = Math.max(1, Math.round(mh / 2));
      var pc = pul.getContext("2d");
      pc.imageSmoothingEnabled = true;
      pc.imageSmoothingQuality = "high";
      pc.drawImage(mezi, mx, my, mw, mh, 0, 0, pul.width, pul.height);
      mezi = pul;
      mx = 0; my = 0; mw = pul.width; mh = pul.height;
    }
    cil.width = w;
    cil.height = h;
    var c = cil.getContext("2d");
    c.imageSmoothingEnabled = true;
    c.imageSmoothingQuality = "high";
    c.clearRect(0, 0, w, h);
    if (mw > 0 && mh > 0) c.drawImage(mezi, mx, my, mw, mh, dx, dy, dw, dh);
    /* Pohled v bodech postavy (plné plátno je PLNE× větší) */
    pohledTed = { x: sx / PLNE, y: sy / PLNE, w: sw / PLNE, h: sh / PLNE };
    /* Kde pohled leží na plátně postavy a v jakém měřítku — kvůli bodům a zkouškám */
    cil.setAttribute("data-x", String(vyrez.x + pohledTed.x));
    cil.setAttribute("data-y", String(vyrez.y + pohledTed.y));
    cil.setAttribute("data-m", String(w / pohledTed.w));
    cil.setAttribute("data-lupa", String(Math.round(k * 100) / 100));
    cil.style.touchAction = k > 1.01 ? "none" : "pan-y";
    if (misto && misto.setAttribute) misto.setAttribute("data-lupa", k > 1.01 ? "1" : "0");
  }

  /** Přiblížení na k; bod (fx, fy) v dílech plátna zůstane pod prstem. */
  function priblizNa(k, fx, fy) {
    if (!platno || !plne || !vyrezTed || zobrazene()) return;
    k = Math.max(1, Math.min(4, k));
    var W = plne.width, H = plne.height;
    var p = pohledTed ? { x: pohledTed.x * PLNE, y: pohledTed.y * PLNE, w: pohledTed.w * PLNE, h: pohledTed.h * PLNE } : { x: 0, y: 0, w: W, h: H };
    if (fx == null) { fx = 0.5; fy = 0.5; }
    var bodX = p.x + fx * p.w;
    var bodY = p.y + fy * p.h;
    var sh = H / k;
    var sw = p.h > 0 ? sh * (p.w / p.h) : W / k;
    lupa.k = k;
    lupa.x = (bodX - fx * sw + sw / 2) / W;
    lupa.y = (bodY - fy * sh + sh / 2) / H;
    prekresliLupu();
  }

  var lupaCeka = false;
  function prekresliLupu() {
    if (lupaCeka) return;
    lupaCeka = true;
    var hned = function () {
      lupaCeka = false;
      if (platno && plne && vyrezTed) zmensiNa(platno, plne, vyrezTed);
      vykresliBody();
      vykresliLupu();
    };
    if (window.requestAnimationFrame) window.requestAnimationFrame(hned); else setTimeout(hned, 16);
  }

  /*
   * Přiblížení tlačítkem jde rovnou na detail u krku — tam je to, kvůli
   * čemu zákazník přibližuje (uzel kravaty, motýlek, vzor).
   */
  function priblizNaDetail(k) {
    var postava = postavaPro(vzhled());
    var kotva = postava && postava.kotvy ? postava.kotvy.kravata : null;
    if (lupa.k <= 1.01 && kotva && vyrezTed && pohledTed) {
      var fx = (kotva[0] - vyrezTed.x - pohledTed.x) / pohledTed.w;
      var fy = (kotva[1] + (postava.kotvy.pas - kotva[1]) * 0.25 - vyrezTed.y - pohledTed.y) / pohledTed.h;
      lupa.k = k;
      lupa.x = Math.max(0, Math.min(1, fx));
      lupa.y = Math.max(0, Math.min(1, fy));
      prekresliLupu();
      return;
    }
    priblizNa(k, 0.5, 0.5);
  }

  function vykresliLupu() {
    if (!okno) return;
    var lista = okno.querySelector(".qkb-lupa");
    if (!lista) return;
    var zpet = lista.querySelector(".qkb-lupa-zpet");
    if (zpet) zpet.style.display = lupa.k > 1.01 ? "" : "none";
    var minus = lista.querySelector(".qkb-lupa-minus");
    if (minus) minus.disabled = lupa.k <= 1.01;
    var plus = lista.querySelector(".qkb-lupa-plus");
    if (plus) plus.disabled = lupa.k >= 3.99;
  }

  /*
   * Ovládání lupy na plátně: kolečko s Ctrl (a sevření prstů na touchpadu,
   * které prohlížeč posílá jako Ctrl + kolečko), dva prsty na mobilu,
   * tažení přiblíženého obrázku a dvojklik / dvojí ťuknutí.
   * Obyčejné kolečko ani tah jedním prstem na nepřiblíženém modelu se
   * nechytají — zákazník jimi posouvá nabídku.
   */
  function napojLupu(misto) {
    var prsty = {};
    var zacatek = null;
    var posledniTuk = 0;
    var dil = function (e) {
      var r = platno.getBoundingClientRect();
      return { x: (e.clientX - r.left) / Math.max(1, r.width), y: (e.clientY - r.top) / Math.max(1, r.height) };
    };
    misto.addEventListener("wheel", function (e) {
      if (!e.ctrlKey && !e.metaKey) return;
      e.preventDefault();
      var d = dil(e);
      priblizNa(lupa.k * Math.exp(-e.deltaY * 0.01), d.x, d.y);
    }, { passive: false });
    misto.addEventListener("dblclick", function (e) {
      if (e.target && e.target.closest && e.target.closest("button")) return;
      var d = dil(e);
      priblizNa(lupa.k > 1.01 ? 1 : 2.4, d.x, d.y);
    });
    misto.addEventListener("pointerdown", function (e) {
      if (e.target && e.target.closest && e.target.closest("button")) return;
      prsty[e.pointerId] = { x: e.clientX, y: e.clientY };
      var klice = Object.keys(prsty);
      if (klice.length === 2) {
        var a = prsty[klice[0]], b = prsty[klice[1]];
        zacatek = { vzdalenost: Math.hypot(a.x - b.x, a.y - b.y) || 1, k: lupa.k };
      } else if (e.pointerType === "touch") {
        var ted = Date.now();
        if (ted - posledniTuk < 300) {
          var d = dil(e);
          priblizNa(lupa.k > 1.01 ? 1 : 2.4, d.x, d.y);
          posledniTuk = 0;
        } else {
          posledniTuk = ted;
        }
      }
      if (lupa.k > 1.01 || klice.length === 2) {
        try { misto.setPointerCapture(e.pointerId); } catch (chyba) { /* nic */ }
      }
    });
    misto.addEventListener("pointermove", function (e) {
      var predtim = prsty[e.pointerId];
      if (!predtim) return;
      prsty[e.pointerId] = { x: e.clientX, y: e.clientY };
      var klice = Object.keys(prsty);
      if (klice.length === 2 && zacatek) {
        var a = prsty[klice[0]], b = prsty[klice[1]];
        var r = platno.getBoundingClientRect();
        var stred = { x: ((a.x + b.x) / 2 - r.left) / Math.max(1, r.width), y: ((a.y + b.y) / 2 - r.top) / Math.max(1, r.height) };
        priblizNa(zacatek.k * (Math.hypot(a.x - b.x, a.y - b.y) / zacatek.vzdalenost), stred.x, stred.y);
        return;
      }
      if (lupa.k <= 1.01 || !pohledTed || !plne) return;
      var r2 = platno.getBoundingClientRect();
      lupa.x -= ((e.clientX - predtim.x) / Math.max(1, r2.width)) * pohledTed.w * PLNE / plne.width;
      lupa.y -= ((e.clientY - predtim.y) / Math.max(1, r2.height)) * pohledTed.h * PLNE / plne.height;
      prekresliLupu();
    });
    var pust = function (e) {
      delete prsty[e.pointerId];
      if (Object.keys(prsty).length < 2) zacatek = null;
    };
    misto.addEventListener("pointerup", pust);
    misto.addEventListener("pointercancel", pust);
  }

  /* ----------------------------------------------------- doporučení */

  /*
   * Rodina varianty: kravata 5–9 cm i pletená jsou kravata, motýlky
   * všech velikostí motýlek. Šířka je jen pro šablonu na modelu.
   */
  function rodina(typ, varianta) {
    if (typ !== "kravata") return typ;
    varianta = String(varianta || "");
    if (varianta.indexOf("motylek") === 0) return "motylek";
    if (varianta === "regata") return "regata";
    return "kravata";
  }

  function produktyKVrstve(typ, hex, varianta, vek) {
    var vse = vsechny();
    var out = [];
    for (var i = 0; i < vse.length; i++) {
      var p = vse[i];
      if (p.typ !== typ) continue;
      /* Rodina, ne přesná varianta: kdo má sedmičku, chce vidět i šestky */
      if (varianta && p.varianta && rodina(typ, p.varianta) !== rodina(typ, varianta)) continue;
      /* Dětský motýlek na dospělém modelu je nabídka, která nemá co udělat */
      if (vek && !hodiSeVek(p, vek)) continue;
      out.push(p);
    }
    out.sort(function (a, b) {
      var da = hex ? rozdilBarev(a.hex, hex) : 0;
      var db = hex ? rozdilBarev(b.hex, hex) : 0;
      return da - db || b.cenaCislo - a.cenaCislo;
    });
    return out;
  }

  /*
   * Látka výrobku podle kódu. Quentino značí kolekci látky koncem kódu:
   * PMBA06 (motýlek), PKBA06 (kravata), PKSBA06 (kapesníček), DMBA06
   * (dětský motýlek), MINIBA06, PST120BA06 (kšandy s motýlkem) — všechno
   * látka „A06". Bere se jedno písmeno před číslem, číslo a písmena za
   * ním; shodu ještě potvrdí podobná barva, ať se nespojí cizí řady.
   */
  function klicLatky(kod) {
    var m = /([A-Z])(\d{2,3})([A-Z]{0,2})$/.exec(String(kod || "").split("~")[0].toUpperCase());
    return m ? m[1] + m[2] + m[3] : "";
  }

  /*
   * Kód sám nestačí: „L14" je béžový matný motýlek (PMQL14) i starorůžový
   * (PMJL14) i bílý kapesníček s béžovým lemem. Shodu potvrdí název —
   * slova barvy a vzoru bez „pánský, dětský, motýlek, kravata…" — a když
   * název nic neřekne, barva. Barva vzorované látky (květy) se mezi
   * fotkami liší tak, že sama rozhodovat nemůže.
   */
  var NE_LATKA = { pansk: 1, detsk: 1, min: 1, motyl: 1, krava: 1, kapes: 1, vazac: 1, predv: 1, sak: 1, tat: 1, syn: 1,
    bavln: 1, hedva: 1, lem: 1, lemem: 1, vzor: 1, vzore: 1, sad: 1, set: 1, regat: 1, ksand: 1, pleten: 1, jemn: 1, jemny: 1,
    manze: 1, knofl: 1, uzlik: 1, stuh: 1, dams: 1, ponoz: 1, klop: 1, prodl: 1, vysk: 1 };
  function slovaLatky(p) {
    if (p._latka) return p._latka;
    var out = {};
    var n = 0;
    var slova = bezDiakritiky(p.nazevCz || p.nazev || "").replace(/\([^)]*\)/g, " ").split(/[^a-z]+/);
    for (var i = 0; i < slova.length; i++) {
      if (slova[i].length < 3) continue;
      /* Pády pryč: „hnědý", „hnědá" i „hnědým" je jedno slovo */
      var k = slova[i].replace(/(ymi|ych|ym|eho|emu|ou|em|om|[aeiouy])+$/, "").slice(0, 5);
      if (k.length < 3 || NE_LATKA[k] || out[k]) continue;
      out[k] = 1;
      n += 1;
    }
    p._latka = { s: out, n: n };
    return p._latka;
  }

  function stejnaLatka(a, b) {
    if (!a || !b || a.kod === b.kod) return false;
    var ka = klicLatky(a.kod);
    if (!ka || ka !== klicLatky(b.kod)) return false;
    var la = slovaLatky(a);
    var lb = slovaLatky(b);
    if (!la.n || !lb.n) return rozdilBarev(a.hex, b.hex) < 0.12;
    var spolecne = 0;
    for (var k in la.s) if (Object.prototype.hasOwnProperty.call(la.s, k) && lb.s[k]) spolecne += 1;
    return spolecne > 0 && spolecne / Math.min(la.n, lb.n) >= 0.6;
  }

  /*
   * Pro který model výrobek je — přísně. Patrik (20. 12.): „nesmí
   * aplikace NIKDY dovolit zobrazení dospělého motýlka na dítěti… mini
   * motýlek na velké dítě". U kravat a motýlků rozhoduje velikost: MINI
   * motýlek kojenec, dětský motýlek a dětská kravata dítě, pánské šířky
   * dospělý. Kšandy a kapesníček podle názvu (dětské kšandy mají délky
   * pro dítě i kojence). U sady musí sedět všechny kusy. Stejně to počítá
   * aplikace (vekyVyrobku) — tady je to znovu kvůli starším datům.
   */
  function vekyKusu(typ, varianta, zNazvu) {
    /* Kapesníček nosí i větší dítě (Patrik, 21. 12.) */
    if (typ === "kapesnicek") {
      var z = zNazvu || ["dospely"];
      return z.indexOf("dospely") >= 0 && z.indexOf("dite") < 0 ? z.concat(["dite"]) : z;
    }
    if (typ !== "kravata") return zNazvu;
    if (varianta === "motylek-mini") return ["kojenec"];
    if (varianta === "motylek-detsky") return ["dite"];
    var detsky = !!zNazvu && (zNazvu.indexOf("dite") >= 0 || zNazvu.indexOf("kojenec") >= 0);
    var dospely = !zNazvu || zNazvu.indexOf("dospely") >= 0;
    return detsky && !dospely ? ["dite"] : ["dospely"];
  }

  function vekyProduktu(p) {
    if (!p) return null;
    if (p._veky !== undefined) return p._veky;
    var out;
    /* Určeno ručně v aplikaci — platí, jak je */
    if (p.vekRucne && p.proVek && p.proVek.length) out = p.proVek.slice();
    else if (p.dvojice) out = ["dospely", "dite"];
    else {
      out = vekyKusu(p.typ, p.varianta, p.proVek || null);
      var casti = p.casti || [];
      for (var i = 0; i < casti.length; i++) {
        var vc = vekyKusu(casti[i].typ, casti[i].varianta, p.proVek || null);
        if (!vc) continue;
        if (!out) { out = vc; continue; }
        var prunik = out.filter(function (x) { return vc.indexOf(x) >= 0; });
        if (prunik.length) out = prunik;
      }
    }
    p._veky = out || null;
    return p._veky;
  }

  /** Hodí se výrobek na model tohoto věku? (pánský motýlek na dítě ne, MINI na školáka ne) */
  function hodiSeVek(p, vek) {
    var veky = vekyProduktu(p);
    return !p || !veky || !vek || veky.indexOf(vek) >= 0;
  }

  function maProduktyProVek(typ, vek) {
    var vse = vsechny();
    for (var i = 0; i < vse.length; i++) if (vse[i].typ === typ && hodiSeVek(vse[i], vek)) return true;
    return false;
  }

  /*
   * Tentýž výrobek pro jiný věk — stejná látka, stejný druh (motýlek
   * zůstane motýlkem), jen velikost pro dítě nebo kojence. Patrik (20. 12.):
   * pánský motýlek se na dětském modelu ukazovat nemá.
   */
  function protejsek(p, vek) {
    if (!p || !klicLatky(p.kod)) return null;
    var vse = vsechny();
    var nej = null;
    var nejSkore = -1;
    var preferovane = vek === "kojenec" ? ["motylek-mini", "motylek-detsky"] : vek === "dite" ? ["motylek-detsky", "kravata-6", "kravata-5", "motylek-mini"] : ["motylek", "kravata"];
    for (var i = 0; i < vse.length; i++) {
      var q = vse[i];
      if (q.kod === p.kod || q.typ !== p.typ || !hodiSeVek(q, vek) || q.skladem === false) continue;
      if (rodina(q.typ, q.varianta) !== rodina(p.typ, p.varianta)) continue;
      if (!!(q.casti && q.casti.length) !== !!(p.casti && p.casti.length)) continue;
      if (q.dvojice) continue;
      if (!stejnaLatka(p, q)) continue;
      var skore = 1 - rozdilBarev(p.hex, q.hex);
      var pi = preferovane.indexOf(q.varianta);
      if (pi >= 0) skore += 1 - pi * 0.1;
      if (skore > nejSkore) { nejSkore = skore; nej = q; }
    }
    return nej;
  }

  /* ------------------------------------------------------ doporučení */

  /*
   * Co ke vzhledu doporučit („Hodí se k tomu", doplněk v patě).
   *
   * Patrik (21. 12.): „podle čeho to uvažuje? Mělo by to nabízet doplňky,
   * které ještě nejsou na modelu, v dané barvě nebo v barvách, které se
   * k sobě hodí — podle pravidel stylingu i etikety… využít i související
   * produkty z feedu… například k motýlku kšandy, případně celé sety
   * v podobných odstínech". Dřív se nabízely i náhrady toho, co na modelu
   * už je (druhá kravata, jiný motýlek), a pořadí bylo skoro náhodné.
   *
   * Teď jen druhy, které na modelu chybí — nic se nevyměňuje (výjimka:
   * celý set v podobném odstínu, označený). Body za:
   *  - stejnou látku (kapesníček k motýlku z téže látky),
   *  - souvislost, kterou k výrobku na modelu určil e-shop (feed),
   *  - barvu: tón v tónu, příbuzný odstín, klasický doprovod tmavé barvy,
   *    neutrální (bílá, šedá, černá); barvy, které se perou, ubírají,
   *  - to, co obleku chybí nejvíc: k motýlku kšandy, ke kšandám motýlek,
   *    k saku kapesníček (bílý je klasika podle etikety vždy).
   * Výsledek je pestrý: nejlepší kus z každého druhu napřed.
   */
  function hslZHex(hex) {
    var c = naHex(hex);
    if (!c) return null;
    var r = c.r / 255, g = c.g / 255, b = c.b / 255;
    var max = Math.max(r, g, b), min = Math.min(r, g, b);
    var l = (max + min) / 2, s = 0, h = 0, d = max - min;
    if (d > 0.0001) {
      s = d / (1 - Math.abs(2 * l - 1) || 1);
      if (max === r) h = ((g - b) / d) % 6; else if (max === g) h = (b - r) / d + 2; else h = (r - g) / d + 4;
      h *= 60;
      if (h < 0) h += 360;
    }
    return { h: h, s: Math.min(1, s), l: l };
  }
  function neutralni(x) { return !x || x.s < 0.16 || x.l > 0.88 || x.l < 0.12; }
  /** Barvy výrobku: změřená z fotky napřed, pak barvy z názvu (podklad i vzor). */
  function barvyProduktu(p) {
    var out = [];
    if (p && p.hex) out.push(p.hex);
    var b = (p && p.barvy) || [];
    for (var i = 0; i < b.length; i++) if (out.indexOf(b[i]) < 0) out.push(b[i]);
    return out;
  }
  /** Jak spolu dvě barvy ladí: 3 tón v tónu, 2 příbuzné, 1 neutrální nebo klasický doprovod, −2 se perou. */
  function ladeni(a, b) {
    var x = hslZHex(a), y = hslZHex(b);
    if (!x || !y) return 0;
    if (neutralni(x) || neutralni(y)) return 1;
    var dh = Math.abs(x.h - y.h);
    if (dh > 180) dh = 360 - dh;
    if (dh < 18) return Math.abs(x.l - y.l) < 0.35 ? 3 : 2;
    if (dh < 42) return 2;
    /* Doplňková dvojice (námořní modrá a bordó, modrá a hnědá) — když je jedna strana tmavá nebo tlumená */
    if (dh > 140) return (x.l < 0.35 || y.l < 0.35 || x.s < 0.35 || y.s < 0.35) ? 1 : 0;
    if (dh > 70 && x.s > 0.35 && y.s > 0.35 && x.l > 0.25 && y.l > 0.25 && x.l < 0.8 && y.l < 0.8) return -2;
    return 0;
  }
  /** Ladění kandidáta s tím, co je na modelu: nejlepší shoda podkladu, malý bonus za barvu vzoru, srážka ubírá. */
  function ladeniKusu(p, vse, hlavni) {
    var pb = barvyProduktu(p);
    if (!pb.length || !vse.length) return 0;
    var nej = -9;
    for (var i = 0; i < vse.length; i++) nej = Math.max(nej, ladeni(pb[0], vse[i]));
    var vzor = 0;
    for (var a = 1; a < pb.length && !vzor; a++) for (var b = 0; b < vse.length; b++) if (ladeni(pb[a], vse[b]) >= 3) { vzor = 0.5; break; }
    var nejhur = 9;
    for (var h = 0; h < hlavni.length; h++) nejhur = Math.min(nejhur, ladeni(pb[0], hlavni[h]));
    return nej + vzor + (nejhur <= -2 ? -1.5 : 0);
  }
  function slotKusu(typ, varianta) {
    return typ === "kravata" ? rodina(typ, varianta) : typ;
  }

  /** Co je na modelu: výrobky, kusy k porovnání látky, barvy a co k nim přiřadil e-shop. */
  function kontextModelu(v) {
    var naModelu = naModeluProdukty(v);
    var obsazene = {};
    var porovnat = naModelu.slice();
    var barvyModelu = [];
    var hlavniBarvy = [];
    var pridejBarvu = function (seznam, hex) { if (hex && seznam.indexOf(hex) < 0) seznam.push(hex); };
    for (var typ in v.kusy) {
      if (!Object.prototype.hasOwnProperty.call(v.kusy, typ)) continue;
      var d = defVrstvy(typ);
      var kus = v.kusy[typ];
      if (!d || !d.zbozi || !kus || !kus.produkt) continue;
      obsazene[typ] = 1;
      var pk = zboziProVek(produkt(kus.produkt), v.vek);
      /*
       * Kus sady (motýlek ze setu s kšandami) má vlastní látku, ale název
       * patří celé sadě („Bordó set…"). Porovná se proto jen kódem látky
       * a barvou toho kusu — kapesníček k bílému motýlku setu BA03 je pak
       * „ve stejné látce", i když se sada jmenuje bordó.
       */
      if (pk && (pk.sada || (pk.casti && pk.casti.length) || pk.dvojice)) porovnat.push({ kod: String(kus.produkt), nazev: "", hex: pk.hex });
      if (pk) {
        pridejBarvu(hlavniBarvy, pk.hex);
        var bp = barvyProduktu(pk);
        for (var ib = 0; ib < bp.length; ib++) pridejBarvu(barvyModelu, bp[ib]);
      }
    }
    for (var n0 = 0; n0 < naModelu.length; n0++) {
      var bn = barvyProduktu(naModelu[n0]);
      for (var ib2 = 0; ib2 < bn.length; ib2++) pridejBarvu(barvyModelu, bn[ib2]);
    }
    /* Co k výrobkům na modelu přiřadil e-shop (feed) a co je pod produktem na stránce */
    var souvisi = {};
    for (var s0 = 0; s0 < naModelu.length; s0++) {
      var sou = naModelu[s0].sou || [];
      for (var s1 = 0; s1 < sou.length; s1++) souvisi[sou[s1]] = 1;
    }
    for (var s2 = 0; s2 < SOUVISEJICI.length; s2++) {
      var ps = najdiProdukt(SOUVISEJICI[s2]);
      if (ps) souvisi[ps.kod] = 1;
    }
    return { naModelu: naModelu, obsazene: obsazene, porovnat: porovnat, barvy: barvyModelu, hlavni: hlavniBarvy, souvisi: souvisi };
  }

  /** Všichni kandidáti s body, od nejlepšího (bez omezení počtu). */
  function kandidatiKeVzhledu(v) {
    var postava = postavaPro(v);
    var kx = kontextModelu(v);
    var naModelu = kx.naModelu;
    if (!naModelu.length) return [];
    var obsazene = kx.obsazene, porovnat = kx.porovnat, barvyModelu = kx.barvy, hlavniBarvy = kx.hlavni, souvisi = kx.souvisi;
    var krk = v.kusy.kravata && v.kusy.kravata.produkt ? slotKusu("kravata", v.kusy.kravata.varianta) : "";
    var maSako = !!(v.kusy.sako && postava && (vrstvaPro(postava.id, "sako", v.kusy.sako.varianta) || zalozniVrstva(postava.id, "sako")));
    var oblek = v.kusy.sako ? v.kusy.sako.hex : "";
    var out = [];
    var vse = vsechny();
    for (var i = 0; i < vse.length; i++) {
      var p = vse[i];
      if (p.skladem === false || p.dvojice || !hodiSeVek(p, v.vek) || naModelu.indexOf(p) >= 0) continue;
      var typy = [p.typ];
      for (var c = 0; c < (p.casti || []).length; c++) typy.push(p.casti[c].typ);
      var nove = 0;
      for (var ty = 0; ty < typy.length; ty++) if (!obsazene[typy[ty]]) nove += 1;
      /* Druh, který na modelu už je, by kus vyměnil — to se tu nenabízí */
      if (!nove) continue;
      var set = typy.length > 1;
      if (!set && obsazene[p.typ]) continue;
      if (typy.indexOf("kapesnicek") >= 0 && !maSako) continue;
      var pv = zboziProVek(p, v.vek);
      if (postava && !vrstvaPro(postava.id, p.typ, pv.varianta)) continue;
      var slot = set ? "set" : slotKusu(p.typ, pv.varianta);
      var skore = 0;
      var duvod = "";
      var latka = false;
      for (var n = 0; n < porovnat.length; n++) if (stejnaLatka(porovnat[n], p)) latka = true;
      if (latka) { skore += 6; duvod = "latka"; }
      if (souvisi[p.kod]) skore += 2.5;
      var lad = ladeniKusu(p, barvyModelu, hlavniBarvy);
      skore += lad;
      if (!duvod && lad >= 3) duvod = "barva";
      if (set) {
        /* Celý set jen v podobném odstínu (nebo z téže látky) — vymění, co na modelu je */
        if (!latka && lad < 2.5) continue;
        skore -= 1;
        duvod = "set";
      } else if (slot === "ksandy") {
        skore += krk === "motylek" ? 2 : krk === "kravata" ? 1 : krk ? 0.3 : 1;
      } else if (slot === "motylek") {
        skore += obsazene.ksandy ? 2 : 1.2;
      } else if (slot === "kravata") {
        skore += obsazene.ksandy ? 0.8 : 1.2;
      } else if (slot === "regata") {
        skore += 0.2;
      } else if (slot === "kapesnicek") {
        skore += sakoVidi(v) ? 1.6 : 1;
        /* Bílý kapesníček je podle etikety vždy v pořádku */
        var hk = hslZHex(p.hex);
        if (hk && hk.l > 0.86 && hk.s < 0.3) { skore += 1; if (!duvod) duvod = "klasika"; }
      }
      /* Kravata v barvě saka v něm zmizí */
      if ((slot === "kravata" || slot === "motylek") && oblek && sakoVidi(v) && rozdilBarev(p.hex, oblek) < 0.08) skore -= 1;
      if (skore < 1.5) continue;
      out.push({ produkt: p, skore: skore, latka: latka, duvod: duvod, slot: slot, set: set });
    }
    out.sort(function (a, b) { return (b.skore - a.skore) || (a.produkt.cenaCislo - b.produkt.cenaCislo); });
    return out;
  }

  /** „Hodí se k tomu": pestře — nejlepší kus z každého druhu napřed, setů nejvýš dva. */
  function doporuceni(v, kolik) {
    var vse = kandidatiKeVzhledu(v);
    var pocty = {};
    var prvni = [];
    var dalsi = [];
    for (var i = 0; i < vse.length; i++) {
      var k = vse[i];
      var n = pocty[k.slot] = (pocty[k.slot] || 0) + 1;
      if (n === 1) prvni.push(k);
      else if (n <= (k.slot === "set" ? 2 : 4)) dalsi.push(k);
    }
    return prvni.concat(dalsi).slice(0, kolik || 12);
  }

  /** Kandidáti pro doplněk v patě (bez setů — ty kus vymění). */
  function doplnkyKeVzhledu(v) {
    return kandidatiKeVzhledu(v).filter(function (k) { return !k.set; })
      .map(function (k) { return { produkt: k.produkt, latka: k.latka, vaha: k.skore }; });
  }

  /* ------------------------------------------------------- velikosti */

  function rozsahVelikosti(popis) {
    var text = String(popis || "").toLowerCase().replace(",", ".");
    /*
     * „Délka: 48cm (pro děti do 90cm)" — rozhoduje výška dítěte, ne délka.
     * Dřív se 70 cm u kojence (71 cm) vzalo za výšku a vyšlo 70 místo 48
     * (Patrik, 20. 12.: „u kojence by měla automaticky být verze 48 cm").
     */
    var doVysky = text.match(/(?:do|up to|až do)\s*(\d{2,3})\s*cm/);
    if (doVysky) return { od: 0, do: Number(doVysky[1]), druh: "vyskaDo" };
    var m = text.match(/(\d+)\s*(?:-|–|až)\s*(\d+)\s*(?:měs|mes|month)/);
    if (m) return { od: Number(m[1]) / 12, do: Number(m[2]) / 12, druh: "roky" };
    m = text.match(/(\d+)\s*(?:měs|mes|month)/);
    if (m) return { od: Number(m[1]) / 12, do: Number(m[1]) / 12, druh: "roky" };
    m = text.match(/(\d+(?:\.\d+)?)\s*(?:-|–|až|to)\s*(\d+(?:\.\d+)?)\s*(?:rok|roky|roků|let|year)/);
    if (m) return { od: Number(m[1]), do: Number(m[2]), druh: "roky" };
    m = text.match(/(\d+(?:\.\d+)?)\s*(?:rok|roky|roků|let|year)/);
    if (m) return { od: Number(m[1]), do: Number(m[1]), druh: "roky" };
    m = text.match(/(\d{2,3})\s*(?:-|–|\/|až)\s*(\d{2,3})/);
    if (m) return { od: Number(m[1]), do: Number(m[2]), druh: "cm" };
    m = text.match(/(\d{2,3})\s*cm/);
    if (m) return { od: Number(m[1]), do: Number(m[1]), druh: "cm" };
    return null;
  }

  /*
   * Velikosti od nejmenší (Patrik, 7. 12.: „seřadit to podle velikosti" —
   * e-shop je měl 60, 70, 48, 80 cm). Podle prvního čísla v názvu
   * varianty; bez čísel zůstane pořadí z e-shopu.
   */
  /*
   * Krátký popis velikosti do zavřeného výběru (Patrik, 21. 12.: „ten
   * pomocný text, na jak velké dítě to je, se nemusí zobrazovat vždy,
   * stačí jen ta délka"). „Délka: 48cm (pro děti do 90cm)" → „48 cm".
   * Celý popis je v rozbaleném seznamu a v nápovědě.
   */
  function kratkaVelikost(popis) {
    var text = String(popis || "").replace(/\([^)]*\)/g, " ").replace(/^[^:]{1,20}:\s*/, "").replace(/\s+/g, " ").trim();
    text = text.replace(/(\d)\s*cm\b/gi, "$1 cm");
    return text || String(popis || "");
  }

  function seradVelikosti(seznam) {
    var cislo = function (v) { var m = String(v.popis || "").replace(",", ".").match(/\d+(?:\.\d+)?/); return m ? Number(m[0]) : NaN; };
    var s = seznam.map(function (v, i) { return { v: v, i: i, c: cislo(v) }; });
    if (s.some(function (x) { return isNaN(x.c); })) return seznam.slice();
    s.sort(function (a, b) { return a.c - b.c || a.i - b.i; });
    return s.map(function (x) { return x.v; });
  }

  /*
   * Říká název varianty sám, pro koho je („pro děti do 110 cm", „2–4 roky")?
   * Pak je rada podle výšky modelu krok navíc (Patrik, 7. 12.) — zákazník
   * vybírá rovnou podle názvu.
   */
  function velikostiSePopisuji(seznam) {
    if (!seznam || !seznam.length) return false;
    for (var i = 0; i < seznam.length; i++) {
      var text = String(seznam[i].popis || "").toLowerCase();
      if (!/(pro děti|pre deti|for kids|children|do \d{2,3}\s*cm|up to \d{2,3}|\d+\s*(?:-|–|až)?\s*\d*\s*(?:rok|roky|roků|let|rokov|year|měs|mes|month))/.test(text)) return false;
    }
    return true;
  }

  function rokyPostavy(v) {
    var veky = katalog().veky || [];
    var def = null;
    for (var i = 0; i < veky.length; i++) if (veky[i].id === v.vek) def = veky[i];
    if (!def || !def.vyska) return 0;
    var roky = def.roky || [0, 0];
    var dil = (v.vyskaCm - def.vyska[0]) / Math.max(1, def.vyska[1] - def.vyska[0]);
    dil = Math.max(0, Math.min(1, dil));
    return Math.round((roky[0] + dil * (roky[1] - roky[0])) * 10) / 10;
  }

  /**
   * Která velikost zákazníkovi sedí.
   *
   * Dětské kšandy se v košíku zaseknou právě na tomhle: rodič netuší,
   * jestli „70 cm" je na čtyřleté dítě, a nákup odloží. Mlčet je tedy
   * nejhorší možnost — a druhá nejhorší je tvrdit to jistě. U odhadu je
   * proto vidět, že je to odhad, a nabídne se doptání.
   */
  function radaVelikosti(p, v) {
    var seznam = (p && p.velikostiSeznam) || [];
    if (seznam.length === 0) return null;
    if (seznam.length === 1) return { kod: seznam[0].kod, popis: seznam[0].popis, jiste: true, text: "" };
    var dil = nastaveni().ksandyDil || 0.62;
    var roky = rokyPostavy(v);
    var delka = Math.round(v.vyskaCm * dil);
    var kandidati = [];
    for (var i = 0; i < seznam.length; i++) {
      var r = rozsahVelikosti(seznam[i].popis);
      if (!r) continue;
      if (r.druh === "vyskaDo") {
        /* Nejmenší, do které model ještě dorostl — čím těsnější, tím líp */
        var rezerva = r.do - v.vyskaCm;
        kandidati.push({ v: seznam[i], podle: "vyska", odchylka: rezerva >= 0 ? rezerva / 100 : 10 - rezerva / 10, jiste: rezerva >= 0 });
      } else if (r.druh === "roky") {
        var od = roky < r.od ? r.od - roky : (roky > r.do ? roky - r.do : 0);
        kandidati.push({ v: seznam[i], podle: "roky", odchylka: od, jiste: od === 0 });
      } else if (r.do >= v.vyskaCm * 0.85 && !/d[eé]lka|dĺžka|length/i.test(seznam[i].popis)) {
        var ov = v.vyskaCm < r.od ? r.od - v.vyskaCm : (v.vyskaCm > r.do ? v.vyskaCm - r.do : 0);
        kandidati.push({ v: seznam[i], podle: "vyska", odchylka: ov / 10, jiste: ov === 0 });
      } else {
        var stred = (r.od + r.do) / 2;
        kandidati.push({ v: seznam[i], podle: "delka", odchylka: Math.abs(stred - delka) / 10, jiste: false });
      }
    }
    if (kandidati.length === 0) return { kod: "", popis: "", jiste: false, text: t("radaNevim") };
    kandidati.sort(function (a, b) {
      return a.odchylka - b.odchylka || (b.v.skladem ? 1 : 0) - (a.v.skladem ? 1 : 0);
    });
    var vyhra = kandidati[0];
    var popis = "„" + vyhra.v.popis + "“";
    var text;
    if (vyhra.jiste && vyhra.podle === "roky") text = t("radaRoky", { v: roky, s: popis });
    else if (vyhra.jiste) text = t("radaVyska", { v: v.vyskaCm, s: popis });
    else text = t("radaOdhad", { v: v.vyskaCm, s: popis });
    return { kod: vyhra.v.kod, popis: vyhra.v.popis, jiste: vyhra.jiste, text: text };
  }

  /* ----------------------------------------------------------- košík */

  /*
   * Čísla produktů, která kabina potká.
   *
   * Vložení do košíku odesílá tentýž formulář, co má detail produktu, a
   * ten potřebuje číslo produktu (a u velikostí číslo varianty). Ve
   * feedu ani jedno není. Čte se tedy ze stránky — z té otevřené
   * zdarma, u ostatních se stránka stáhne na pozadí, a co se jednou
   * přečte, zůstane v prohlížeči.
   */
  function cislaZPameti() {
    try { return JSON.parse(localStorage.getItem(IDS_KLIC) || "{}") || {}; } catch (e) { return {}; }
  }
  var CISLA = cislaZPameti();

  function zapamatujCislo(url, cislo, moznosti) {
    var klic = cesta(url);
    if (!klic || !cislo) return;
    /* Z karty ve výpisu přijde číslo produktu bez variant. Kdyby se tím
       přepsaly varianty přečtené dřív ze stránky, muselo by se stahovat
       znovu — a u velikostí by do té doby vložení do košíku neprošlo. */
    var stare = CISLA[klic];
    CISLA[klic] = {
      id: String(cislo),
      moznosti: moznosti || (stare ? stare.moznosti : null) || null,
      kdy: Date.now()
    };
    try { localStorage.setItem(IDS_KLIC, JSON.stringify(CISLA)); } catch (e) { /* nic */ }
  }

  /** Čísla ze stránky produktu — z té otevřené, nebo stažené na pozadí. */
  function cisla(p) {
    var klic = cesta(p.url);
    var mam = CISLA[klic];
    var chybiVarianty = p.velikosti && (!mam || !mam.moznosti);
    if (mam && !chybiVarianty && Date.now() - (mam.kdy || 0) < TTL_MS * 8) return Promise.resolve(mam);
    return fetch(p.url, { credentials: "same-origin" })
      .then(function (r) { return r.ok ? r.text() : ""; })
      .then(function (html) {
        if (!html) return null;
        var doc = new DOMParser().parseFromString(html, "text/html");
        var id = doc.querySelector("input[name='product_id']");
        if (!id || !id.value) return null;
        var moznosti = [];
        var vybery = doc.querySelectorAll("select[name='option_set_id'] option[value], input[name='option_set_id'][value]");
        for (var i = 0; i < vybery.length; i++) {
          var o = vybery[i];
          var popis = o.textContent || o.getAttribute("data-label") || "";
          if (!popis && o.id) {
            var label = doc.querySelector("label[for='" + o.id + "']");
            popis = label ? label.textContent : "";
          }
          if (o.value) moznosti.push({ id: o.value, popis: String(popis || "").replace(/\s+/g, " ").trim() });
        }
        zapamatujCislo(p.url, id.value, moznosti);
        return CISLA[cesta(p.url)];
      })
      .catch(function () { return null; });
  }

  /** Která varianta na stránce odpovídá té naší. */
  function sedneVarianta(moznosti, popis) {
    if (!moznosti || moznosti.length === 0 || !popis) return "";
    var hledane = bezDiakritiky(popis).replace(/[^a-z0-9]/g, "");
    var i;
    for (i = 0; i < moznosti.length; i++) {
      var m = bezDiakritiky(moznosti[i].popis).replace(/[^a-z0-9]/g, "");
      if (m && (m === hledane || m.indexOf(hledane) >= 0 || hledane.indexOf(m) >= 0)) return moznosti[i].id;
    }
    /* Když se texty neshodnou, zkusí se čísla: „Délka: 120 cm" a „120cm" */
    var cislaNase = (popis.match(/\d+/g) || []).join("-");
    if (!cislaNase) return "";
    for (i = 0; i < moznosti.length; i++) {
      if ((moznosti[i].popis.match(/\d+/g) || []).join("-") === cislaNase) return moznosti[i].id;
    }
    return "";
  }

  /** Jeden kus do košíku. Vrací „povedlo se", ne „e-shop to potvrdil". */
  function vlozKus(p, pocet, velikostPopis) {
    return cisla(p).then(function (zname) {
      if (!zname || !zname.id) return false;
      var optionSet = "";
      if (p.velikosti) {
        optionSet = sedneVarianta(zname.moznosti, velikostPopis);
        /* Bez čísla velikosti by se do košíku dostal jiný kus, než si
           zákazník vybral — to je horší než nevložit nic */
        if (!optionSet && zname.moznosti && zname.moznosti.length > 1) return false;
      }
      var telo = new FormData();
      telo.append("product_id", zname.id);
      telo.append("option_set_id", optionSet);
      telo.append("quantity", String(Math.max(1, Math.round(pocet))));
      var spojka = p.url.indexOf("?") >= 0 ? "&" : "?";
      return fetch(p.url + spojka + "do=productForm-submit", {
        method: "POST",
        credentials: "same-origin",
        headers: { "X-Requested-With": "XMLHttpRequest" },
        body: telo
      }).then(function (r) { return r.ok; }).catch(function () { return false; });
    });
  }

  /** Odkaz do košíku — ze stránky, protože v každé jazykové verzi jiný. */
  function kosikOdkaz() {
    var a = document.querySelector("a[href*='/kosik'], a[href*='/cart'], a[href*='/kosik/']");
    return a ? a.getAttribute("href") : "";
  }

  /* ----------------------------------------------------------- styl */

  var STYL = ".qkb-pozadi{position:fixed;inset:0;z-index:99999;display:flex;align-items:flex-end;"
    + "justify-content:center;background:rgba(18,18,20,.55);-webkit-tap-highlight-color:transparent}"
    + ".qkb{position:relative;box-sizing:border-box;display:flex;flex-direction:column;width:100%;max-height:94vh;"
    + "background:#fff;color:#18181b;border-radius:16px 16px 0 0;overflow:hidden;"
    + "font:400 14px/1.45 system-ui,-apple-system,'Segoe UI',Roboto,sans-serif;"
    + "box-shadow:0 -8px 40px rgba(0,0,0,.3)}"
    + ".qkb *{box-sizing:border-box}"
    /* Jen písmo. Barvu tu mít nesmí: pravidlo „.qkb button" je
       přebíjivější než „.qkb-kosik", takže černé tlačítko do košíku mělo
       černý nápis a na snímku z mobilu vyšlo prázdné. */
    + ".qkb button{font:inherit}"
    + ".qkb-hlava{flex:0 0 auto;display:flex;align-items:center;gap:8px;padding:12px 14px;"
    + "border-bottom:1px solid #e8e8eb}"
    + ".qkb-hlava h2{margin:0;font-size:16px;font-weight:600}"
    + ".qkb-sub{color:#71717a;font-size:12px}"
    + ".qkb-hlava-text{flex:1 1 auto;min-width:0}"
    + ".qkb-ikona{flex:0 0 auto;width:36px;height:36px;border:0;border-radius:10px;background:#f4f4f5;"
    + "cursor:pointer;font-size:17px;line-height:1;display:inline-flex;align-items:center;justify-content:center}"
    + ".qkb-ikona:hover{background:#e8e8eb}"
    + ".qkb-telo{flex:1 1 auto;overflow:auto;overscroll-behavior:contain;-webkit-overflow-scrolling:touch}"
    + ".qkb-scena{position:sticky;top:0;z-index:3;display:flex;justify-content:center;padding:8px 0 4px;"
    + "background:linear-gradient(#fafafa,#f1f1f3)}"
    + ".qkb-platno{position:relative;display:inline-block;line-height:0}"
    + ".qkb-platno canvas{display:block;height:clamp(220px,46vh,560px);height:clamp(220px,46dvh,560px);width:auto;max-width:100%;"
    + "touch-action:pan-y;user-select:none;-webkit-user-select:none}"
    /* Bod je malý a průsvitný: má upozornit, ne zakrýt model. Cíl pro prst je větší, než co je vidět */
    /* Bod s popiskem — samotné „+" nikdo nepoznal, co přidá (Patrik, 5. 12.) */
    + ".qkb-bod{position:absolute;transform:translate(-50%,-50%);width:18px;height:18px;padding:0;"
    + "border:1.5px solid rgba(255,255,255,.95);border-radius:999px;background:rgba(24,24,27,.55);color:#fff;cursor:pointer;"
    + "font-size:13px;font-weight:600;line-height:1;display:inline-flex;align-items:center;justify-content:center;"
    + "box-shadow:0 1px 3px rgba(0,0,0,.2);transition:transform .15s,background .15s}"
    + ".qkb-bod[data-svit],.qkb-bod:hover{background:#18181b;transform:translate(-50%,-50%) scale(1.25)}"
    + ".qkb-pridavky{position:absolute;left:10px;top:10px;z-index:4;display:flex;flex-direction:column;align-items:flex-start;gap:5px;line-height:1}"
    + ".qkb-pridavek{display:inline-flex;align-items:center;gap:4px;padding:6px 10px 6px 8px;border:1px solid rgba(24,24,27,.12);"
    + "border-radius:999px;background:rgba(255,255,255,.92);color:#18181b;font:inherit;font-size:12px;font-weight:600;cursor:pointer;"
    + "white-space:nowrap;box-shadow:0 1px 3px rgba(0,0,0,.08);-webkit-backdrop-filter:blur(6px);backdrop-filter:blur(6px)}"
    + ".qkb-pridavek b{font-size:14px;font-weight:700;line-height:1}"
    + ".qkb-pridavek[data-svit],.qkb-pridavek:hover{background:#18181b;border-color:#18181b;color:#fff}"
    + ".qkb-bod::after{content:'';position:absolute;inset:-8px;border-radius:999px}"
    + ".qkb-bod:focus-visible{outline:2px solid #2563eb;outline-offset:2px}"
    + "@media (prefers-reduced-motion:no-preference){.qkb-bod{animation:qkbTik 2.6s ease-in-out infinite}}"
    + "@keyframes qkbTik{0%,72%,100%{box-shadow:0 1px 4px rgba(0,0,0,.18)}"
    + "84%{box-shadow:0 1px 6px rgba(0,0,0,.25),0 0 0 7px rgba(24,24,27,.14)}}"
    /* align-items je tu kvůli počítači: scéna je vodorovný flex a bez
       něj se tlačítka roztáhla přes celou výšku modelu do obřích oválů */
    + ".qkb-scena-lista .qkb-chip{padding:6px 10px;font-size:12px;background:rgba(255,255,255,.94)}"
    + ".qkb-scena-lista .qkb-vypinac-ikona{transform:scale(.85);transform-origin:left center;margin-right:-3px}"
    + ".qkb-scena-lista{position:absolute;left:0;right:0;bottom:4px;display:flex;gap:6px;"
    + "align-items:center;justify-content:center;flex-wrap:wrap;padding:0 8px}"
    + ".qkb-chip{display:inline-flex;align-items:center;gap:6px;padding:7px 12px;border:1px solid #d4d4d8;"
    + "border-radius:999px;background:#fff;cursor:pointer;font-size:12.5px;line-height:1;white-space:nowrap}"
    + ".qkb-chip[aria-pressed='true']{background:#18181b;border-color:#18181b;color:#fff}"
    + ".qkb-chip-hlavni{border-color:#18181b;font-weight:600}"
    + ".qkb-blok{padding:12px 14px;border-top:1px solid #f0f0f2}"
    + ".qkb-blok h3{margin:0 0 8px;font-size:13px;font-weight:600;text-transform:uppercase;"
    + "letter-spacing:.04em;color:#52525b}"
    + ".qkb-pas{display:flex;gap:8px;overflow-x:auto;padding-bottom:4px;scrollbar-width:thin}"
    + ".qkb-pas::-webkit-scrollbar{height:4px}"
    + ".qkb-pas::-webkit-scrollbar-thumb{background:#d4d4d8;border-radius:4px}"
    + ".qkb-karta{flex:0 0 auto;width:112px;border:1px solid #e8e8eb;border-radius:12px;background:#fff;"
    + "padding:8px;cursor:pointer;text-align:left}"
    + ".qkb-karta img{width:100%;height:84px;object-fit:contain;border-radius:8px;background:#f7f7f8}"
    + ".qkb-karta b{display:block;margin-top:6px;font-size:12px;font-weight:600;line-height:1.25;"
    + "max-height:2.5em;overflow:hidden}"
    + ".qkb-karta i{display:block;margin-top:3px;font-size:12px;font-style:normal;color:#52525b}"
    + ".qkb-kus{display:flex;gap:12px;padding:10px;margin-bottom:8px;border:1px solid #ececef;border-radius:14px;background:#fff}"
    + ".qkb-kus-hlava{display:flex;align-items:flex-start;gap:6px}"
    + ".qkb-kus-hlava .qkb-kus-nazev{flex:1 1 auto;min-width:0}"
    + ".qkb-kus-pryc{flex:0 0 auto;width:30px;height:30px;margin:-4px -4px 0 0;border:0;border-radius:999px;background:transparent;"
    + "color:#71717a;cursor:pointer;font-size:18px;line-height:1}"
    + ".qkb-kus-pryc:hover{background:#f4f4f5;color:#18181b}"
    + ".qkb-kus-pryc{display:inline-flex;align-items:center;justify-content:center;color:#dc2626}"
    + ".qkb-kus-pryc:hover{background:#fef2f2;color:#b91c1c}"
    + ".qkb-kus-pryc:focus-visible{outline:2px solid #dc2626;outline-offset:1px}"
    + ".qkb-kusy-hlava{display:flex;align-items:center;gap:8px;margin-bottom:8px}"
    + ".qkb-kusy-hlava h3{flex:1 1 auto;min-width:0;margin:0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}"
    + ".qkb-tichy{flex:0 0 auto;padding:4px 2px;border:0;background:transparent;color:#71717a;cursor:pointer;font:inherit;font-size:12.5px;"
    + "text-decoration:underline;text-underline-offset:2px}"
    + ".qkb-tichy:hover{color:#18181b}"
    + ".qkb-nic{padding:6px 0 2px}"
    + ".qkb-odlozene{margin-top:14px}"
    + ".qkb-odlozene-hlava{display:flex;flex-direction:column;gap:1px;margin-bottom:8px}"
    + ".qkb-odkaz-hlavni{border-color:#18181b;font-weight:600}"
    + ".qkb-kus[data-nic='1']{opacity:.55}"
    + ".qkb-kus img{flex:0 0 auto;width:56px;height:56px;object-fit:contain;border-radius:8px;background:#f7f7f8}"
    + ".qkb-bezobrazku{flex:0 0 auto;width:56px;height:56px;border-radius:8px;background:#f0f0f2}"
    + ".qkb-karta .qkb-bezobrazku{width:100%;height:84px}"
    + ".qkb-kus-telo{flex:1 1 auto;min-width:0}"
    + ".qkb-schovane-nadpis{margin:0;font-size:13px;font-weight:600;text-transform:uppercase;letter-spacing:.04em;color:#52525b}"
    + ".qkb-kus-schovany{background:#fafafa;border-color:#f0f0f2}.qkb-kus-schovany img{opacity:.85}"
    + ".qkb-schovany-pozn{margin-top:4px;font-style:italic}"
    + ".qkb-kus-nazev{font-weight:600;font-size:13.5px;line-height:1.3}"
    + ".qkb-kus-radek{display:flex;align-items:center;gap:8px;flex-wrap:wrap;margin-top:6px}"
    + ".qkb-pocet{display:inline-flex;align-items:center;border:1px solid #d4d4d8;border-radius:999px;"
    + "overflow:hidden}"
    + ".qkb-pocet button{width:34px;height:34px;border:0;background:#fff;cursor:pointer;font-size:17px}"
    + ".qkb-pocet button:hover{background:#f4f4f5}"
    + ".qkb-pocet span{min-width:30px;text-align:center;font-size:14px;font-weight:600}"
    + ".qkb select{height:36px;max-width:100%;padding:0 8px;border:1px solid #d4d4d8;border-radius:9px;"
    + "background:#fff;font:inherit}"
    + ".qkb-rada{margin-top:5px;font-size:12px;color:#52525b}"
    + ".qkb-rada b{font-weight:600;color:#18181b}"
    /*
     * Vedlejší tlačítka jako tiché oválky v barvách kabiny. Modrý
     * podtržený text vypadal jako odkaz z roku 2005 a na mobilu se do
     * něj špatně trefovalo (Patrik, 23. 11.).
     */
    + ".qkb-odkaz{display:inline-flex;align-items:center;min-height:32px;padding:0 12px;border:1px solid #e4e4e7;"
    + "border-radius:999px;background:#fff;color:#27272a;cursor:pointer;font:inherit;font-size:12.5px;font-weight:500;"
    + "text-decoration:none;line-height:1}"
    + ".qkb-odkaz:hover{background:#f4f4f5;border-color:#d4d4d8}"
    + ".qkb-odkaz:focus-visible{outline:2px solid #18181b;outline-offset:2px}"
    + ".qkb-upozorneni{position:relative;margin:12px 14px 0;padding:12px 40px 12px 12px;border-radius:12px;"
    + "background:#fef9ec;border:1px solid #f3e3b5;color:#3f3a2b;font-size:13px;line-height:1.4}"
    + ".qkb-upozorneni b{display:block;margin-bottom:2px;font-weight:600}"
    + ".qkb-upozorneni-x{position:absolute;right:6px;top:6px;width:28px;height:28px;background:transparent}"
    + ".qkb-hledani{display:flex;gap:8px;align-items:center}"
    + ".qkb-hledani input{flex:1 1 auto;height:40px;padding:0 12px;border:1px solid #d4d4d8;"
    + "border-radius:10px;font:inherit;min-width:0}"
    + ".qkb-mrizka{display:grid;grid-template-columns:repeat(auto-fill,minmax(104px,1fr));gap:8px;margin-top:10px}"
    + ".qkb-mrizka .qkb-karta{width:auto}"
    + ".qkb-kontakt{padding:12px 14px;border-top:1px solid #f0f0f2;color:#52525b;font-size:12.5px}"
    + ".qkb-kontakt a{color:#18181b}"
    + ".qkb-pata{flex:0 0 auto;display:flex;align-items:center;gap:10px;padding:10px 14px;"
    + "border-top:1px solid #e8e8eb;background:#fff;"
    + "padding-bottom:calc(10px + env(safe-area-inset-bottom))}"
    + ".qkb-suma{flex:1 1 auto;min-width:0;line-height:1.2}"
    + ".qkb-suma b{display:block;font-size:17px;font-weight:700}"
    + ".qkb-kosik{flex:0 0 auto;padding:13px 18px;border:0;border-radius:11px;background:#18181b;"
    + "color:#fff;cursor:pointer;font-size:15px;font-weight:600}"
    + ".qkb-kosik[disabled]{opacity:.45;cursor:default}"
    + ".qkb-hlaska{position:absolute;left:14px;right:14px;bottom:72px;z-index:6;padding:10px 12px;"
    + "border-radius:10px;background:#18181b;color:#fff;font-size:13px;text-align:center}"
    + ".qkb-barvy{display:flex;gap:7px;flex-wrap:wrap}"
    + ".qkb-barva{width:32px;height:32px;padding:0;border:2px solid #fff;border-radius:999px;cursor:pointer;"
    + "box-shadow:0 0 0 1px #d4d4d8}"
    + ".qkb-barva[aria-pressed='true']{box-shadow:0 0 0 2px #18181b}"
    + ".qkb-rada-radek{display:flex;gap:8px;align-items:center;margin-top:8px}"
    + ".qkb input[type='range']{width:100%}"
    + ".qkb-blok:empty{display:none}"
    + ".qkb-prepinac{display:inline-flex;border:1px solid #d4d4d8;border-radius:999px;background:#fff;padding:2px;gap:2px}"
    + ".qkb-vypinace{display:inline-flex;gap:6px}"
    + ".qkb-vypinac[aria-pressed='true']{background:#fff;color:#18181b;border-color:#18181b}"
    + ".qkb-vypinac[disabled]{opacity:.5;cursor:not-allowed}"
    + ".qkb-vypinac-ikona{width:26px;height:15px;border-radius:999px;background:#d4d4d8;position:relative;flex:0 0 auto;"
    + "transition:background .15s}"
    + ".qkb-vypinac-ikona::after{content:'';position:absolute;left:2px;top:2px;width:11px;height:11px;border-radius:999px;"
    + "background:#fff;transition:transform .15s;box-shadow:0 1px 2px rgba(0,0,0,.2)}"
    + ".qkb-vypinac[aria-pressed='true'] .qkb-vypinac-ikona{background:#18181b}"
    + ".qkb-vypinac[aria-pressed='true'] .qkb-vypinac-ikona::after{transform:translateX(11px)}"
    /* Lupa vedle modelu, ne přes něj — přes rameno by zakrývala to, co se přibližuje */
    + ".qkb-lupa{position:absolute;right:10px;top:10px;z-index:4;display:flex;flex-direction:column;gap:4px;line-height:1}"
    + ".qkb-lupa button{width:32px;height:32px;padding:0;border:1px solid rgba(24,24,27,.12);border-radius:9px;"
    + "background:rgba(255,255,255,.92);color:#18181b;font-size:17px;cursor:pointer;box-shadow:0 1px 3px rgba(0,0,0,.1)}"
    + ".qkb-lupa button[disabled]{display:none}"
    + ".qkb-platno[data-lupa='1'] canvas{cursor:grab}"
    /* Přiblížený model vyplní celou scénu a tlačítka leží na něm */
    + ".qkb-scena[data-lupa='1']{padding:0;box-sizing:border-box}"
    /* Velký obrázek celého modelu přes celou obrazovku */
    + ".qkb-velky{position:fixed;inset:0;z-index:20;background:#f4f4f5;display:flex}"
    + ".qkb-velky-obal{flex:1 1 auto;overflow:auto;display:flex;align-items:center;justify-content:center;cursor:zoom-in;"
    + "-webkit-overflow-scrolling:touch;overscroll-behavior:contain}"
    + ".qkb-velky canvas{display:block;max-width:100vw;max-height:100vh;max-height:100dvh;width:auto;height:auto}"
    + ".qkb-velky.plna .qkb-velky-obal{display:block;cursor:zoom-out}"
    + ".qkb-velky.plna canvas{max-width:none;max-height:none;margin:0 auto}"
    + ".qkb-velky-zavrit{position:absolute;top:12px;right:12px;width:42px;height:42px;padding:0;border:0;border-radius:999px;"
    + "background:#18181b;color:#fff;font-size:22px;line-height:1;cursor:pointer;box-shadow:0 2px 10px rgba(0,0,0,.25)}"
    + ".qkb-velky-rada{position:absolute;left:50%;bottom:14px;transform:translateX(-50%);padding:6px 12px;border-radius:999px;"
    + "background:rgba(24,24,27,.72);color:#fff;font-size:12px;line-height:1.3;pointer-events:none;white-space:nowrap}"
    + ".qkb-lupa-velky{display:inline-flex;align-items:center;justify-content:center}"
    + ".qkb-scena[data-lupa='1'] .qkb-platno{position:absolute;inset:0;display:block}"
    + ".qkb-scena[data-lupa='1'] .qkb-platno canvas{width:100%;height:100%;max-width:none}"
    + ".qkb-scena[data-lupa='1'] .qkb-scena-lista{position:absolute;left:0;right:0;bottom:10px;margin:0;z-index:2}"
    + ".qkb-scena[data-lupa='1'] .qkb-lupa{left:auto;right:10px;top:10px}"
    + ".qkb-platno[data-lupa='1']:active canvas{cursor:grabbing}"
    + ".qkb-prepinac .qkb-chip{border:0;padding:6px 11px}"
    + ".qkb-upravuji .qkb-pravy>:not(.qkb-zavoj),.qkb-upravuji .qkb-vzhledy,.qkb-upravuji .qkb-pata,"
    + ".qkb-upravuji .qkb-chip-hlavni,.qkb-upravuji .qkb-bod,.qkb-upravuji .qkb-pridavky{display:none}"
    + ".qkb-zavoj{display:flex;flex-direction:column;min-height:100%;background:#fff}"
    + ".qkb-panel-hlava{display:flex;align-items:center;gap:10px;padding:12px 14px;border-bottom:1px solid #f0f0f2}"
    + ".qkb-panel-hlava h2{margin:0;font-size:15px;font-weight:600}"
    + ".qkb-zpet{flex:0 0 auto;padding:8px 12px;border:1px solid #d4d4d8;border-radius:999px;background:#fff;"
    + "cursor:pointer;font-size:13px;font-weight:600;color:#18181b}"
    + ".qkb-panel-pata{position:sticky;bottom:0;margin-top:auto;padding:10px 14px;"
    + "padding-bottom:calc(10px + env(safe-area-inset-bottom));background:#fff;border-top:1px solid #e8e8eb}"
    + ".qkb-panel-pata .qkb-kosik{width:100%}"
    + ".qkb-pas-zalom{flex-wrap:wrap;overflow:visible}"
    + ".qkb-filtry{margin-bottom:10px}"
    + ".qkb-barva-bez{background:#fff linear-gradient(135deg,transparent 46%,#a1a1aa 46%,#a1a1aa 54%,transparent 54%)}"
    + ".qkb-karta{position:relative}"
    + ".qkb-karta-na{border-color:#18181b;box-shadow:0 0 0 1px #18181b}"
    + ".qkb-stitek{position:absolute;left:12px;top:12px;padding:3px 7px;border-radius:999px;background:#18181b;"
    + "color:#fff;font-size:10.5px;font-weight:600;line-height:1.2}"
    + ".qkb-rada-radek{flex-wrap:wrap}"
    /*
     * Na mobilu je model nalepený nahoře, zatímco se pod ním listuje
     * nabídkou. Lepí se ale jen v rámci svého rodiče — a tím byl levý
     * sloupec, takže po prvním posunu model zmizel nahoru. Levý sloupec
     * se proto na mobilu „rozpustí" a model se lepí k celému oknu.
     */
    /* Vzhledy v hlavičce: jedno tlačítko, pod ním nabídka */
    + ".qkb-vzhledy{position:relative;flex:0 1 auto;min-width:0}"
    + ".qkb-vzhled-tlac{display:inline-flex;flex:0 1 auto;min-width:0;align-items:center;gap:6px;max-width:260px;height:36px;padding:0 12px;"
    + "border:1px solid #d4d4d8;border-radius:999px;background:#fff;color:#18181b;cursor:pointer;font:inherit;"
    + "font-size:13px;font-weight:600;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}"
    + ".qkb-vzhled-tlac::after{content:'';flex:0 0 auto;width:7px;height:7px;margin-top:-3px;border-right:1.6px solid currentColor;"
    + "border-bottom:1.6px solid currentColor;transform:rotate(45deg)}"
    + ".qkb-vzhled-tlac[aria-expanded='true']{border-color:#18181b}"
    + ".qkb-vzhled-menu{position:absolute;right:0;top:calc(100% + 6px);z-index:30;min-width:220px;max-width:80vw;padding:6px;"
    + "border:1px solid #e4e4e7;border-radius:14px;background:#fff;box-shadow:0 10px 30px rgba(0,0,0,.16);display:flex;flex-direction:column}"
    + ".qkb-vzhled-menu-nadpis{padding:6px 10px 8px;font-size:11.5px;color:#71717a}"
    + ".qkb-vzhled-seznam{flex:1 1 auto;min-height:0;overflow-y:auto;overscroll-behavior:contain;-webkit-overflow-scrolling:touch;scrollbar-width:thin}"
    + ".qkb-vzhled-menu .qkb-vzhled-novy{flex:0 0 auto}"
    + ".qkb-vzhled-polozka{display:flex;align-items:center;gap:8px;width:100%;min-height:40px;padding:0 10px;border:0;border-radius:9px;"
    + "background:transparent;color:#18181b;cursor:pointer;font:inherit;font-size:14px;text-align:left}"
    + ".qkb-vzhled-polozka:hover{background:#f4f4f5}"
    + ".qkb-vzhled-polozka[aria-checked='true']{font-weight:600}"
    + ".qkb-vzhled-polozka[aria-checked='true']::after{content:'✓';margin-left:auto}"
    + ".qkb-vzhled-novy{margin-top:4px;border-top:1px solid #f0f0f2;border-radius:0 0 9px 9px;font-weight:600}"
    + ".qkb-vzhled-smazat{color:#b91c1c}"
    /* Vedle sebe: přepínač vedle vzhledů, jména pod modely */
    + ".qkb-vzhledy{display:flex;align-items:center;gap:6px;min-width:0}"
    + ".qkb-vzhled-tlac .qkb-vzhled-jmeno{overflow:hidden;text-overflow:ellipsis}"
    + ".qkb-vzhled-pocet{flex:0 0 auto;padding:2px 6px;border-radius:999px;background:#f4f4f5;color:#52525b;font-size:11.5px;font-weight:600}"
    /*
     * Jedno tlačítko Vedle sebe / Jeden model: říká, co udělá. Hlavička
     * se na úzkém telefonu nezalamuje — ustoupí nadpis, pak počet vzhledů,
     * pak popis u tlačítka (ikona zůstane), jméno vzhledu se zkrátí.
     */
    + ".qkb-pohled{display:inline-flex;flex:0 0 auto;align-items:center;gap:6px;height:36px;padding:0 12px;border:0;border-radius:999px;"
    + "background:#f4f4f5;color:#18181b;cursor:pointer;font:inherit;font-size:13px;font-weight:600;white-space:nowrap;transition:background .15s}"
    + ".qkb-pohled:hover{background:#e8e8eb}"
    + ".qkb-vzhled-tuzka{flex:0 0 auto;width:36px;height:36px;padding:0;border:0;border-radius:999px;background:#f4f4f5;color:#3f3f46;"
    + "cursor:pointer;display:inline-flex;align-items:center;justify-content:center}"
    + ".qkb-vzhled-tuzka:hover{background:#e8e8eb;color:#18181b}"
    + ".qkb-sdilet{display:none}.qkb[data-vzhledy='1'] .qkb-sdilet{display:inline-flex}"
    + ".qkb-hlava{flex-wrap:nowrap}.qkb-hlava>*{min-width:0}"
    + "@media (max-width:719px){.qkb-vzhled-tlac{max-width:none}.qkb-hlava{gap:6px}"
    + ".qkb[data-vzhledy='1']:not(.qkb-upravuji) .qkb-hlava-text{display:none}.qkb[data-vzhledy='1'] .qkb-vzhledy{flex:1 1 auto}}"
    + ".qkb-pohled-kratky{display:none}"
    + "@media (max-width:400px){.qkb-vzhled-pocet{display:none}.qkb-hlava{padding:10px 10px}.qkb-pohled{padding:0 10px}"
    + ".qkb-pohled-dlouhy{display:none}.qkb-pohled-kratky{display:inline}.qkb-vzhled-tlac{min-width:76px}}"
    + "@media (max-width:315px){.qkb-pohled span{display:none}.qkb-pohled{width:38px;padding:0;justify-content:center}.qkb-vzhled-tlac{padding:0 10px}}"
    /* Menu vzhledů: řádek s tužkou na přejmenování */
    + ".qkb-vzhled-radek{display:flex;align-items:center;gap:2px}"
    + ".qkb-vzhled-radek .qkb-vzhled-polozka{flex:1 1 auto;min-width:0}"
    + ".qkb-vzhled-prejmenovat{flex:0 0 auto;width:36px;height:36px;border:0;border-radius:9px;background:transparent;color:#71717a;"
    + "cursor:pointer;display:inline-flex;align-items:center;justify-content:center}"
    + ".qkb-vzhled-prejmenovat:hover{background:#f4f4f5;color:#18181b}"
    + ".qkb-vzhled-kos{color:#b91c1c}.qkb-vzhled-kos:hover{background:#fef2f2;color:#991b1b}"
    /* Náhled sdíleného vzhledu: přes celou kabinu, obrázek a dvě tlačítka */
    + ".qkb-sdileny{position:absolute;inset:0;z-index:60;display:flex;background:#fff;border-radius:inherit;overflow:hidden}"
    + ".qkb-sdileny-karta{display:flex;flex-direction:column;width:100%;min-height:0}"
    + ".qkb-sdileny-hlava{flex:0 0 auto;display:flex;align-items:center;gap:8px;padding:12px 14px;border-bottom:1px solid #e8e8eb}"
    + ".qkb-sdileny-hlava h3{flex:1 1 auto;min-width:0;margin:0;font-size:16px;font-weight:600;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}"
    + ".qkb-sdileny-obsah{flex:1 1 auto;min-height:0;overflow:auto;overscroll-behavior:contain;-webkit-overflow-scrolling:touch;display:flex;flex-direction:column}"
    + ".qkb-sdileny-obraz{display:flex;align-items:center;justify-content:center;min-height:200px;padding:10px 0;background:linear-gradient(#fafafa,#f1f1f3)}"
    + ".qkb-sdileny-obraz canvas{display:block;height:clamp(220px,44vh,600px);height:clamp(220px,44dvh,600px);width:auto;max-width:100%;object-fit:contain}"
    + ".qkb-sdileny-info{padding:14px 16px 18px;display:flex;flex-direction:column;gap:10px}"
    + ".qkb-sdileny-jmeno{font-size:18px;font-weight:700;color:#18181b}"
    + ".qkb-sdileny-popis{margin:0;color:#52525b;font-size:13.5px;line-height:1.45}"
    + ".qkb-sdileny-kusy{display:flex;flex-direction:column;gap:8px}"
    + ".qkb-sdileny-kus{display:flex;align-items:center;gap:10px;min-width:0}"
    + ".qkb-sdileny-kus img,.qkb-sdileny-bez{flex:0 0 auto;width:48px;height:48px;border-radius:9px;object-fit:cover;background:#f4f4f5}"
    + ".qkb-sdileny-kus-text{display:flex;flex-direction:column;min-width:0;font-size:13.5px}"
    + ".qkb-sdileny-kus-text b{font-weight:600;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}"
    + ".qkb-sdileny-kus-text span{color:#52525b}"
    + ".qkb-sdileny-volby{display:flex;flex-direction:column;gap:8px;margin-top:4px}"
    + ".qkb-sdileny-volby .qkb-kosik{width:100%}"
    + ".qkb-sdileny-upravit{width:100%;padding:12px 18px;border:1px solid #d4d4d8;border-radius:11px;background:#fff;color:#18181b;cursor:pointer;font:inherit;font-size:15px;font-weight:600}"
    + ".qkb-sdileny-upravit:hover{border-color:#18181b}"
    + ".qkb-sdileny-info .qkb-dotaz-hlavni{padding:12px 18px;border-radius:11px;cursor:pointer;font:inherit;font-weight:600}"
    + "@media (min-width:720px){.qkb-sdileny-obsah{flex-direction:row}.qkb-sdileny-obraz{flex:0 0 46%;min-height:0}"
    + ".qkb-sdileny-obraz canvas{height:auto;max-height:calc(88vh - 90px);max-height:calc(88dvh - 90px)}"
    + ".qkb-sdileny-info{flex:1 1 auto;overflow:auto;padding:22px 24px}.qkb-sdileny-volby{flex-direction:row}.qkb-sdileny-volby>*{flex:1 1 0}}"
    + ".qkb-prolnuti{position:absolute;z-index:1;pointer-events:none;opacity:1;transition:opacity .28s ease;max-width:none}"
    /*
     * Nohy dole do ztracena (Patrik, 21. 12.: „ostře ustřižené nohy…
     * něco elegantnějšího"). V přiblížení ne — tam obrázek vyplní scénu.
     */
    + ".qkb-platno canvas,.qkb-sdileny-obraz canvas{-webkit-mask-image:linear-gradient(to bottom,#000 calc(100% - 56px),rgba(0,0,0,.35) calc(100% - 18px),transparent);"
    + "mask-image:linear-gradient(to bottom,#000 calc(100% - 56px),rgba(0,0,0,.35) calc(100% - 18px),transparent)}"
    + ".qkb-scena[data-lupa='1'] .qkb-platno canvas{-webkit-mask-image:none;mask-image:none}"
    + ".qkb-jmeno-pole{margin:4px 0 10px}"
    + ".qkb-jmeno-navrhy{display:flex;flex-wrap:wrap;gap:6px;margin:0 0 14px}"
    /* Pás modelů vedle sebe: posouvá se do strany, kraje zeslábnou, kde je co dál */
    + ".qkb-platno[data-vedle]{display:block;max-width:100%;overflow-x:auto;overflow-y:hidden;scrollbar-width:none;"
    + "-webkit-overflow-scrolling:touch;overscroll-behavior-x:contain}"
    + ".qkb-platno[data-vedle]::-webkit-scrollbar{display:none}"
    + ".qkb-platno[data-vedle] canvas{max-width:none;cursor:pointer}"
    + ".qkb-platno[data-okraj='p']{-webkit-mask-image:linear-gradient(to right,#000 calc(100% - 36px),transparent);mask-image:linear-gradient(to right,#000 calc(100% - 36px),transparent)}"
    + ".qkb-platno[data-okraj='l']{-webkit-mask-image:linear-gradient(to right,transparent,#000 36px);mask-image:linear-gradient(to right,transparent,#000 36px)}"
    + ".qkb-platno[data-okraj='lp']{-webkit-mask-image:linear-gradient(to right,transparent,#000 36px,#000 calc(100% - 36px),transparent);"
    + "mask-image:linear-gradient(to right,transparent,#000 36px,#000 calc(100% - 36px),transparent)}"
    + ".qkb-vedle-sipka{position:absolute;top:44%;z-index:4;width:34px;height:34px;padding:0;border:1px solid rgba(24,24,27,.12);border-radius:999px;"
    + "background:rgba(255,255,255,.95);color:#18181b;cursor:pointer;display:inline-flex;align-items:center;justify-content:center;box-shadow:0 2px 8px rgba(0,0,0,.12)}"
    + ".qkb-vedle-sipka[data-smer='vlevo']{left:8px}.qkb-vedle-sipka[data-smer='vpravo']{right:8px}"
    + ".qkb-vedle-sipka[hidden]{display:none}"
    + ".qkb-vedle-jmena{position:absolute;z-index:2;pointer-events:none;line-height:18px;font-size:13px}"
    + ".qkb-vedle-stitek{position:absolute;transform:translateX(-50%);display:flex;align-items:center;gap:3px;pointer-events:auto;white-space:nowrap}"
    + ".qkb-vedle-ikona{flex:0 0 auto;width:28px;height:28px;padding:0;border:1px solid rgba(24,24,27,.14);border-radius:999px;background:rgba(255,255,255,.96);"
    + "color:#3f3f46;cursor:pointer;display:inline-flex;align-items:center;justify-content:center;box-shadow:0 2px 6px rgba(0,0,0,.08)}"
    + ".qkb-vedle-ikona svg{width:14px;height:14px}"
    + ".qkb-vedle-kos{color:#b91c1c}"
    + ".qkb-vedle-vice{display:none}"
    + ".qkb-vedle-jmena[data-kompakt] .qkb-vedle-ikona{display:none}.qkb-vedle-jmena[data-kompakt] .qkb-vedle-vice{display:inline-flex}"
    + ".qkb-vedle-menu{position:absolute;z-index:5;transform:translateX(-50%);display:flex;flex-direction:column;min-width:150px;padding:4px;pointer-events:auto;"
    + "border:1px solid #e4e4e7;border-radius:12px;background:#fff;box-shadow:0 10px 30px rgba(0,0,0,.18)}"
    + ".qkb-vedle-menu button{display:flex;align-items:center;gap:8px;min-height:38px;padding:0 10px;border:0;border-radius:8px;background:transparent;color:#18181b;"
    + "cursor:pointer;font:inherit;font-size:13.5px;text-align:left}"
    + ".qkb-vedle-menu button:hover{background:#f4f4f5}.qkb-vedle-menu .qkb-vedle-menu-kos{color:#b91c1c}"
    + ".qkb-vedle-menu svg{width:15px;height:15px;flex:0 0 auto}"
    + ".qkb-vedle-jmeno{position:relative;flex:0 1 auto;min-width:0;pointer-events:auto;max-width:150px;padding:5px 12px;"
    + "border:1px solid #a1a1aa;border-radius:999px;background:#fff;color:#18181b;cursor:pointer;font:inherit;"
    + "font-size:13px;font-weight:600;line-height:18px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis;box-shadow:0 2px 8px rgba(0,0,0,.08)}"
    + ".qkb-vedle-jmeno[aria-pressed='true']{background:#18181b;border-color:#18181b;color:#fff;box-shadow:0 3px 12px rgba(0,0,0,.22)}"
    + ".qkb-vedle-jmeno[aria-pressed='true']::before{content:'';display:inline-block;width:6px;height:6px;margin:0 7px 1px 0;border-radius:50%;background:#4ade80}"
    + "@media (max-width:719px){.qkb-vedle-jmeno{max-width:104px;padding:5px 10px;font-size:12.5px}.qkb-vedle-ikona{width:26px;height:26px}"
    /* Vedle sebe leží tlačítka (oblek, sako) pod pásem, ne přes něj — malý model by pod nimi zmizel */
    + ".qkb-scena[data-vedle]{flex-direction:column;align-items:stretch}"
    + ".qkb-scena[data-vedle] .qkb-platno{align-self:center}"
    + ".qkb-scena[data-vedle] .qkb-scena-lista{position:static;margin-top:6px;justify-content:center}"
    + ".qkb-scena[data-vedle] .qkb-platno canvas{height:clamp(200px,calc(46vh - 44px),520px);height:clamp(200px,calc(46dvh - 44px),520px)}}"
    + ".qkb-lupa[data-vedle] .qkb-lupa-plus,.qkb-lupa[data-vedle] .qkb-lupa-minus,.qkb-lupa[data-vedle] .qkb-lupa-zpet{display:none}"
    /* Otázka na druhý kus stejného druhu */
    + ".qkb-pata{flex-wrap:wrap}"
    + ".qkb-pobidka{flex:1 0 100%;display:flex;flex-direction:column;gap:6px;margin:-2px 0 2px}"
    + ".qkb-pobidka-radek{display:flex;flex-wrap:wrap;align-items:center;gap:4px 8px;font-size:13px;line-height:1.35;color:#3f3f46}"
    + ".qkb-pobidka-text{flex:1 1 180px;min-width:0}"
    + ".qkb-pobidka-mam{color:#166534;font-weight:600}"
    + ".qkb-pobidka-akce{flex:0 0 auto;padding:5px 10px;border:1px solid #d4d4d8;border-radius:999px;background:#fff;color:#18181b;font:inherit;font-size:12.5px;font-weight:600;cursor:pointer}"
    + ".qkb-prouzek{flex:1 0 100%;height:5px;border-radius:9px;background:#e4e4e7;overflow:hidden}"
    + ".qkb-prouzek i{display:block;height:100%;border-radius:9px;background:#18181b;transition:width .35s ease}"
    + ".qkb-kod{flex:0 0 auto;padding:5px 10px;border:1px dashed #16a34a;border-radius:8px;background:#f0fdf4;color:#166534;"
    + "font:inherit;font-size:12.5px;font-weight:700;letter-spacing:.02em;cursor:pointer}"
    + ".qkb-poslat-email{display:inline-flex;align-items:center;gap:8px;margin:4px 0 0;padding:5px 12px 5px 5px;border:0;border-radius:999px;"
    + "background:transparent;color:#3f3f46;font:inherit;font-size:13px;font-weight:600;text-align:left;cursor:pointer}"
    + ".qkb-poslat-email:hover{background:#f4f4f5;color:#18181b}"
    + ".qkb-poslat-ikona{flex:0 0 auto;width:28px;height:28px;border-radius:999px;background:#f4f4f5;color:#18181b;display:inline-flex;"
    + "align-items:center;justify-content:center}"
    + ".qkb-poslat-ikona svg{display:block}"
    + ".qkb-poslat-text{min-width:0;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}"
    /* Karta kusu na počítači: název a koš nahoře, cena vlevo a ovládání vpravo na jednom řádku */
    + "@media (min-width:900px){.qkb-kus-telo{display:grid;grid-template-columns:minmax(0,1fr) auto;column-gap:14px;align-items:center}"
    + ".qkb-kus-hlava{grid-column:1/-1}.qkb-kus-telo>.qkb-kus-cena{grid-column:1;grid-row:2;margin-top:0}"
    + ".qkb-kus-telo>.qkb-kus-radek{grid-column:2;grid-row:2;margin-top:2px}.qkb-kus-telo>.qkb-rada{grid-column:1/-1}}"
    + ".qkb-email form{display:flex;flex-direction:column;gap:10px}"
    + ".qkb-email-pole{width:100%;box-sizing:border-box;min-height:48px;padding:12px 14px;border:1px solid #d4d4d8;border-radius:12px;font:inherit;font-size:16px}"
    + ".qkb-email-pole:focus{outline:2px solid #18181b;outline-offset:1px}"
    + ".qkb-email-souhlas{display:flex;gap:10px;align-items:flex-start;padding:4px 2px;font-size:14px;line-height:1.4;color:#27272a;cursor:pointer}"
    + ".qkb-email-souhlas input{width:22px;height:22px;margin:0;flex:0 0 auto;accent-color:#18181b;cursor:pointer}"
    + ".qkb-email-souhlas-telo{padding-top:1px}"
    + ".qkb-email-souhlas[data-chybi] input{outline:2px solid #b91c1c;outline-offset:1px}"
    + ".qkb-email-souhlas[data-chybi]{color:#7f1d1d}"
    + ".qkb-email-souhlas-telo a{color:inherit;text-decoration:underline;text-underline-offset:2px}"
    + ".qkb-email-souhlas-nabidka{display:block;margin-top:2px;color:#166534;font-weight:600}"
    + ".qkb-email-pozn{margin-top:-4px}"
    + ".qkb-email-chyba{min-height:0;font-size:13px;color:#b91c1c}"
    + ".qkb-email-chyba:empty{display:none}"
    + ".qkb-dotaz{position:absolute;inset:0;z-index:40;display:flex;align-items:flex-end;justify-content:center;"
    + "background:rgba(24,24,27,.42)}"
    + ".qkb-dotaz-karta{width:100%;max-width:440px;margin:0;padding:18px 16px;padding-bottom:calc(16px + env(safe-area-inset-bottom));"
    + "border-radius:18px 18px 0 0;background:#fff;box-shadow:0 -6px 30px rgba(0,0,0,.18)}"
    + ".qkb-dotaz h3{margin:0 0 6px;font-size:17px;font-weight:700;text-transform:none;letter-spacing:0;color:#18181b}"
    + ".qkb-dotaz p{margin:0 0 14px;font-size:14px;line-height:1.45;color:#3f3f46}"
    + ".qkb-dotaz p b{color:#18181b;font-weight:650}"
    + ".qkb-dotaz-volby{display:flex;flex-direction:column;gap:8px}"
    + ".qkb-dotaz-hlavni,.qkb-dotaz-vedlejsi{width:100%;min-height:48px;border-radius:12px;cursor:pointer;font:inherit;font-size:15px;font-weight:600}"
    + ".qkb-dotaz-hlavni{border:0;background:#18181b;color:#fff}"
    + ".qkb-dotaz-vedlejsi{border:1px solid #d4d4d8;background:#fff;color:#18181b}"
    + ".qkb-dotaz-vedlejsi:last-child{border:0;min-height:40px;font-weight:500;color:#52525b}"
    /* Tlačítko „Přidat doplněk" a tip — výběr na mobilu jako okno */
    + ".qkb-pridat{display:none;width:100%;align-items:center;justify-content:center;gap:8px;margin-top:4px;padding:13px 16px;"
    + "border:1.5px solid #18181b;border-radius:14px;background:#fff;color:#18181b;font:inherit;font-size:15px;font-weight:600;cursor:pointer}"
    + ".qkb-pridat:active{background:#f4f4f5}"
    + ".qkb-tip{display:flex;align-items:center;gap:8px;margin:0 0 6px;padding:8px 6px 8px 12px;border-radius:10px;background:#f4f4f5;"
    + "font-size:13px;color:#3f3f46}"
    + ".qkb-tip span{flex:1 1 auto}"
    + ".qkb-tip-x{flex:0 0 auto;width:28px;height:28px;border:0;background:transparent;cursor:pointer;font-size:16px;color:#71717a}"
    + ".qkb-vyber-hlava{display:flex;align-items:center;gap:8px;margin-bottom:8px}"
    + ".qkb-vyber-hlava h3{flex:1 1 auto;margin:0}"
    + ".qkb-vyber-zavrit{display:none;flex:0 0 auto;height:36px;padding:0 16px;border:0;border-radius:999px;background:#18181b;color:#fff;"
    + "cursor:pointer;font:inherit;font-size:14px;font-weight:600}"
    + "@media (max-width:719px){.qkb-levy{display:contents}"
    + ".qkb-hlava .qkb-sub{display:none}.qkb-hlava{padding:10px 12px}"
    + ".qkb-hlava h2{font-size:15px;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}"
    + ".qkb-pridat{display:flex}"
    + ".qkb-hledani-blok{display:none}"
    + ".qkb-hledam .qkb-hledani-blok{display:block;position:absolute;inset:0;z-index:25;margin:0;padding:0 14px 14px;"
    + "border:0;background:#fff;overflow:auto;overscroll-behavior:contain;-webkit-overflow-scrolling:touch}"
    + ".qkb-hledam .qkb-vyber-hlava{position:sticky;top:0;z-index:2;margin:0 -14px 8px;padding:12px 14px 10px;background:#fff;"
    + "border-bottom:1px solid #f0f0f2}"
    + ".qkb-hledam .qkb-vyber-zavrit{display:inline-flex;align-items:center}"
    + ".qkb-hledam .qkb-mrizka{grid-template-columns:repeat(2,1fr)}"
    + ".qkb-hledam .qkb-mrizka .qkb-karta img,.qkb-hledam .qkb-mrizka .qkb-bezobrazku{height:120px}"
    + "}"
    + "@media (min-width:720px){.qkb-dotaz{align-items:center}.qkb-dotaz-karta{border-radius:16px;padding-bottom:18px}}"
    + "@media (min-width:720px){"
    + ".qkb-pozadi{align-items:center;padding:20px}"
    + ".qkb{max-width:1060px;max-height:88vh;border-radius:16px}"
    + ".qkb-telo{display:grid;grid-template-columns:minmax(280px,40%) 1fr;overflow:hidden}"
    + ".qkb-levy{overflow:auto;border-right:1px solid #f0f0f2}"
    + ".qkb-pravy{overflow:auto}"
    + ".qkb-scena{position:relative;flex-direction:column;align-items:center;padding:14px 0 10px}"
    + ".qkb-pridavky{left:14px;top:14px}.qkb-lupa{right:14px;top:14px}"
    + ".qkb-scena[data-lupa='1']{position:relative;padding:0}"
    + ".qkb-platno canvas{height:clamp(300px,calc(88vh - 265px),680px);height:clamp(300px,calc(88dvh - 265px),680px)}"
    + ".qkb-scena-lista{position:static;margin-top:10px}"
    + ".qkb-hlava h2{font-size:18px}"
    + "}"
    /* Na počítači je pobídka v pruhu vedle ceny — model nad ní nesmí přijít o výšku */
    + "@media (min-width:720px){.qkb-pata{flex-wrap:nowrap;gap:18px}.qkb-pobidka{flex:1 1 auto;min-width:0;max-width:560px;margin:0 auto 0 0}"
    + ".qkb-pobidka-radek{flex-wrap:nowrap}.qkb-pobidka-text{flex:0 1 auto;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}"
    + ".qkb-prouzek{flex:1 1 60px;min-width:40px}.qkb-suma{flex:0 0 auto;text-align:right}}"
    + "@media (min-width:1280px){.qkb{max-width:1180px}.qkb-telo{grid-template-columns:minmax(320px,42%) 1fr}}"
    /* --- 20. 12.: kompaktní pata, doplněk do hranice, nápovědy, oblek jedním klepnutím --- */
    + ".qkb-karta img{background:#fff}"
    + ".qkb-pobidka{gap:8px}"
    + ".qkb-pobidka-radek{display:grid;grid-template-columns:1fr;gap:6px;font-size:13px;line-height:1.35;color:#27272a}"
    + ".qkb-pobidka-hlava{display:flex;align-items:center;gap:8px;min-width:0}"
    + ".qkb-pobidka-ikona{flex:0 0 auto;display:inline-flex;width:28px;height:28px;align-items:center;justify-content:center;border-radius:999px;background:#f4f4f5;color:#3f3f46}"
    + ".qkb-pobidka-mam .qkb-pobidka-ikona{background:#dcfce7;color:#15803d}"
    + ".qkb-pobidka-hlava .qkb-pobidka-text{flex:1 1 auto;min-width:0;white-space:normal}"
    + ".qkb-pobidka-text b{font-weight:700;color:#18181b;white-space:nowrap}"
    + ".qkb-pobidka-mam .qkb-pobidka-text{color:#166534;font-weight:600}"
    + ".qkb-pobidka-hlava .qkb-kod,.qkb-pobidka-hlava .qkb-pobidka-akce{flex:0 0 auto}"
    + ".qkb-pobidka .qkb-prouzek{height:4px;margin-left:36px;border-radius:9px;background:#ececef}"
    + ".qkb-pobidka .qkb-prouzek i{background:#18181b}"
    + ".qkb-doplnek{display:flex;align-items:center;gap:10px;width:100%;min-width:0;padding:6px;border:1px solid #e4e4e7;border-radius:12px;"
    + "background:#fafafa;color:#18181b;font:inherit;text-align:left;cursor:pointer;transition:border-color .15s,background .15s}"
    + ".qkb-doplnek:hover{border-color:#a1a1aa;background:#fff}"
    + ".qkb-doplnek img,.qkb-doplnek-bez{flex:0 0 auto;width:38px;height:38px;border-radius:8px;object-fit:contain;background:#fff;box-shadow:inset 0 0 0 1px #ececef}"
    + ".qkb-doplnek-text{flex:1 1 auto;min-width:0;display:flex;flex-direction:column;gap:1px;line-height:1.25}"
    + ".qkb-doplnek-text b{font-size:13px;font-weight:600;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}"
    + ".qkb-doplnek-text small{font-size:12px;color:#71717a}"
    /* Vedlejší tlačítko — hlavní zůstává „Do košíku" */
    + ".qkb-doplnek-plus{flex:0 0 auto;padding:7px 12px;border:1px solid #18181b;border-radius:999px;background:#fff;color:#18181b;font-size:12.5px;font-weight:600;white-space:nowrap}"
    + ".qkb-doplnek:hover .qkb-doplnek-plus{background:#18181b;color:#fff}"
    + ".qkb-odchod .qkb-doplnek{background:#fff}"
    + ".qkb-stitek-latka{left:auto;right:12px;background:#166534}"
    + ".qkb-karta-duvod{display:block;margin:6px 0 -2px;font-size:11px;font-weight:700;line-height:1.3;color:#52525b;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}"
    + ".qkb-karta[data-duvod='latka'] .qkb-karta-duvod{color:#166534}.qkb-karta[data-duvod='set'] .qkb-karta-duvod{color:#1e3a8a}"
    + ".qkb-napoveda{position:absolute;z-index:60;box-sizing:border-box;padding:10px 30px 10px 12px;border-radius:12px;background:#18181b;"
    + "color:#fff;font-size:13px;line-height:1.4;box-shadow:0 10px 30px rgba(0,0,0,.25);pointer-events:none}"
    + ".qkb-napoveda::before{content:'';position:absolute;left:var(--sipka,20px);top:-6px;width:12px;height:12px;background:#18181b;transform:rotate(45deg);border-radius:2px}"
    + ".qkb-napoveda[data-nad]::before{top:auto;bottom:-6px}"
    + ".qkb-napoveda-x{position:absolute;right:4px;top:4px;width:24px;height:24px;padding:0;border:0;background:transparent;color:#a1a1aa;font-size:15px;cursor:pointer;pointer-events:auto}"
    + "@media (prefers-reduced-motion:no-preference){.qkb-napoveda{animation:qkbNap .25s ease-out}}"
    + "@keyframes qkbNap{from{opacity:0;transform:translateY(4px)}to{opacity:1;transform:none}}"
    + ".qkb-chip-hlavni svg{flex:0 0 auto}"
    + ".qkb-lupa button svg{display:block;margin:auto}"
    + ".qkb-info{display:inline-flex;align-items:center;justify-content:center;width:15px;height:15px;margin-left:6px;border-radius:999px;"
    + "border:1px solid #a1a1aa;color:#71717a;font:600 10px/1 Georgia,serif;font-style:italic;text-transform:none;cursor:help;vertical-align:1px}"
    /* Oblek a postava: skupiny řádků jako rozbalovací nabídky (Patrik, 21. 12.) */
    + ".qkb-skupina{padding:16px 18px 7px;font-size:11.5px;font-weight:600;letter-spacing:.06em;text-transform:uppercase;color:#71717a}"
    + ".qkb-karta-voleb{margin:0 12px;border:1px solid #e7e7ea;border-radius:14px;background:#fff;overflow:hidden}"
    + ".qkb-sekce+.qkb-sekce{border-top:1px solid #efeff1}"
    + ".qkb-sekce-hlava{display:flex;align-items:center;gap:12px;width:100%;min-height:52px;padding:10px 14px;border:0;"
    + "background:transparent;font:inherit;color:#18181b;text-align:left;cursor:pointer;-webkit-tap-highlight-color:transparent}"
    + ".qkb-sekce-hlava:hover{background:#fafafa}"
    + ".qkb-sekce-hlava:focus-visible{outline:2px solid #18181b;outline-offset:-2px}"
    + ".qkb-sekce-nazev{flex:0 0 auto;font-size:14.5px;font-weight:600}"
    + ".qkb-sekce-hodnota{flex:1 1 auto;min-width:0;display:flex;align-items:center;justify-content:flex-end;gap:8px;font-size:13.5px;color:#52525b}"
    + ".qkb-sekce-text{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}"
    + ".qkb-tecka{flex:0 0 auto;width:20px;height:20px;border-radius:999px;box-shadow:inset 0 0 0 1px rgba(0,0,0,.16)}"
    + ".qkb-tecka-bez{background:#fff linear-gradient(135deg,transparent 45%,#a1a1aa 45%,#a1a1aa 55%,transparent 55%)}"
    + ".qkb-sekce-sipka{flex:0 0 auto;display:inline-flex;color:#a1a1aa;transition:transform .2s ease,color .2s}"
    + ".qkb-sekce[data-otevrena] .qkb-sekce-sipka{transform:rotate(180deg);color:#18181b}"
    + ".qkb-sekce[data-otevrena] .qkb-sekce-hlava:hover{background:transparent}"
    + ".qkb-sekce-obsah{display:flex;flex-direction:column;gap:12px;padding:2px 14px 16px}"
    + ".qkb-sekce-obsah .qkb-barvy{display:grid;grid-template-columns:repeat(auto-fill,minmax(40px,1fr));justify-items:center;gap:10px 0}"
    + "@media (min-width:720px){.qkb-sekce-obsah .qkb-barvy{grid-template-columns:repeat(auto-fill,minmax(36px,1fr));gap:8px 0}}"
    + ".qkb-sekce-obsah.qkb-nove{animation:qkbRozbal .2s ease-out}"
    + "@keyframes qkbRozbal{from{opacity:0;transform:translateY(-6px)}to{opacity:1;transform:none}}"
    + ".qkb-segment{display:flex;gap:2px;padding:3px;border-radius:11px;background:#f4f4f5}"
    + ".qkb-segment-volba{flex:1 1 0;min-width:0;padding:8px 10px;border:0;border-radius:8px;background:transparent;font:inherit;"
    + "font-size:13px;color:#52525b;cursor:pointer;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}"
    + ".qkb-segment-volba:hover{color:#18181b}"
    + ".qkb-segment-volba[aria-pressed='true']{background:#fff;color:#18181b;font-weight:600;box-shadow:0 1px 3px rgba(0,0,0,.12)}"
    + ".qkb-spojit{display:flex;align-items:center;justify-content:space-between;gap:12px;width:100%;padding:12px 0 0;border:0;"
    + "border-top:1px solid #efeff1;background:transparent;font:inherit;font-size:13.5px;color:#18181b;text-align:left;cursor:pointer}"
    + ".qkb-spinac{flex:0 0 auto;position:relative;width:36px;height:21px;border-radius:999px;background:#d4d4d8;transition:background .15s}"
    + ".qkb-spinac::after{content:'';position:absolute;left:2px;top:2px;width:17px;height:17px;border-radius:999px;background:#fff;"
    + "box-shadow:0 1px 2px rgba(0,0,0,.25);transition:transform .15s}"
    + ".qkb-spojit[aria-pressed='true'] .qkb-spinac{background:#18181b}"
    + ".qkb-spojit[aria-pressed='true'] .qkb-spinac::after{transform:translateX(15px)}"
    + ".qkb-vyska{display:flex;flex-direction:column;gap:6px}"
    + ".qkb-vyska-hlava{display:flex;justify-content:space-between;align-items:baseline;font-size:13.5px;color:#3f3f46}"
    + ".qkb-vyska-hlava b{color:#18181b;font-weight:600}"
    + ".qkb-vyska input[type='range']{margin:4px 0;accent-color:#18181b}"
    + ".qkb-sekce-rada{margin:0;font-size:12px;line-height:1.4;color:#71717a}"
    /* Vlastní barva: duhové kolečko, plocha sytosti a jasu, odstín a kód */
    + ".qkb-vlastni-tlac{display:inline-flex;align-self:flex-start;align-items:center;gap:8px;height:36px;padding:0 10px 0 6px;border:1px solid #d4d4d8;"
    + "border-radius:999px;background:#fff;color:#18181b;font:inherit;font-size:13px;cursor:pointer;-webkit-tap-highlight-color:transparent}"
    + ".qkb-vlastni-tlac:hover{border-color:#a1a1aa}"
    + ".qkb-vlastni-tlac[aria-expanded='true']{border-color:#18181b;box-shadow:0 0 0 1px #18181b}"
    + ".qkb-vlastni-tlac[aria-pressed='true']{font-weight:600}"
    + ".qkb-duha{flex:0 0 auto;width:24px;height:24px;border-radius:999px;"
    + "background:conic-gradient(from 0deg,#f43f5e,#f59e0b,#eab308,#22c55e,#06b6d4,#3b82f6,#8b5cf6,#ec4899,#f43f5e)}"
    + ".qkb-duha[data-ma='1']{background:radial-gradient(circle,var(--qkb-vlastni) 0 50%,#fff 52% 62%,transparent 64%),"
    + "conic-gradient(from 0deg,#f43f5e,#f59e0b,#eab308,#22c55e,#06b6d4,#3b82f6,#8b5cf6,#ec4899,#f43f5e)}"
    + ".qkb-vlastni-sipka{display:inline-flex;color:#71717a;transition:transform .2s}"
    + ".qkb-vlastni-tlac[aria-expanded='true'] .qkb-vlastni-sipka{transform:rotate(180deg)}"
    + ".qkb-vlastni{display:flex;flex-direction:column;gap:14px;padding:12px;border:1px solid #ececef;border-radius:14px;background:#fafafa}"
    + ".qkb-sv{position:relative;height:136px;border-radius:10px;cursor:crosshair;touch-action:none;outline:none;"
    + "background-image:linear-gradient(to top,#000,rgba(0,0,0,0)),linear-gradient(to right,#fff,rgba(255,255,255,0));box-shadow:inset 0 0 0 1px rgba(0,0,0,.08)}"
    + ".qkb-sv:focus-visible{box-shadow:0 0 0 2px #18181b}"
    + "@media (max-width:719px){.qkb-sv{height:112px}}"
    + ".qkb-sv-bod{position:absolute;width:22px;height:22px;margin:-11px 0 0 -11px;border:3px solid #fff;border-radius:999px;box-sizing:border-box;"
    + "box-shadow:0 0 0 1px rgba(0,0,0,.25),0 2px 6px rgba(0,0,0,.3);pointer-events:none}"
    + ".qkb .qkb-odstin-posuv{-webkit-appearance:none;appearance:none;width:100%;height:14px;margin:0;border-radius:999px;outline:none;cursor:pointer;"
    + "background:linear-gradient(to right,#f00,#ff0 17%,#0f0 33%,#0ff 50%,#00f 67%,#f0f 83%,#f00)}"
    + ".qkb-odstin-posuv::-webkit-slider-thumb{-webkit-appearance:none;width:22px;height:22px;border-radius:999px;background:#fff;border:0;"
    + "box-shadow:0 0 0 1px rgba(0,0,0,.2),0 2px 6px rgba(0,0,0,.3)}"
    + ".qkb-odstin-posuv::-moz-range-thumb{width:22px;height:22px;border-radius:999px;background:#fff;border:0;box-shadow:0 0 0 1px rgba(0,0,0,.2),0 2px 6px rgba(0,0,0,.3)}"
    + ".qkb-odstin-posuv:focus-visible::-webkit-slider-thumb{box-shadow:0 0 0 2px #18181b}"
    + ".qkb-vlastni-radek{display:flex;align-items:center;gap:10px}"
    + ".qkb-vlastni-nahled{flex:0 0 auto;width:34px;height:34px;border-radius:999px;box-shadow:inset 0 0 0 1px rgba(0,0,0,.15)}"
    + ".qkb-hex{display:flex;align-items:center;flex:0 1 150px;min-width:0;height:38px;padding:0 12px;border:1px solid #d4d4d8;border-radius:10px;background:#fff;"
    + "font-size:15px;cursor:text}"
    + ".qkb-hex:focus-within{border-color:#18181b;box-shadow:0 0 0 1px #18181b}"
    + ".qkb-hex span{color:#a1a1aa;margin-right:2px}"
    + ".qkb-hex input{flex:1 1 auto;min-width:0;width:100%;padding:0;border:0;outline:0;background:transparent;color:#18181b;"
    + "font:inherit;font-size:16px;letter-spacing:.05em;text-transform:uppercase;font-variant-numeric:tabular-nums}"
    + ".qkb-zavoj>.qkb-karta-voleb:nth-last-child(2){margin-bottom:16px}"
    + ".qkb-odchod{margin:0 0 12px;padding:12px;border:1px solid #bbf7d0;border-radius:12px;background:#f0fdf4}"
    + ".qkb-odchod p{margin:0 0 8px;color:#166534;font-weight:600}"
    + ".qkb-dotaz p.qkb-odchod-ulozit{margin:14px 0 8px;font-size:13px;color:#52525b}"
    + "@media (max-width:719px){.qkb-pata{padding:8px 12px calc(8px + env(safe-area-inset-bottom));gap:6px 10px}"
    + ".qkb-pobidka{margin:0}.qkb-kosik{padding:12px 18px}"
    + ".qkb-panel-hlava .qkb-sub{display:none}.qkb-panel-hlava{padding:8px 12px}.qkb-zpet{padding:6px 11px}"
    + ".qkb-skupina{padding:12px 16px 6px}.qkb-karta-voleb{margin:0 10px}}"
    + "@media (min-width:720px){"
    /* Na počítači je karta doplňku vpravo vedle věty a proužku — pata zůstane nízká */
    + ".qkb-pobidka-radek{grid-template-columns:minmax(0,1fr) auto;align-items:center;column-gap:14px}"
    + ".qkb-pobidka-radek>.qkb-pobidka-hlava,.qkb-pobidka-radek>.qkb-prouzek{grid-column:1}"
    + ".qkb-pobidka-radek>.qkb-doplnek{grid-column:2;grid-row:1 / span 2;width:auto;max-width:300px;padding:4px 4px 4px 4px}"
    + ".qkb-pobidka .qkb-pobidka-hlava .qkb-pobidka-text{white-space:nowrap;overflow:hidden;text-overflow:ellipsis}"
    + ".qkb-doplnek img,.qkb-doplnek-bez{width:32px;height:32px}.qkb-doplnek-plus{padding:6px 10px}}"
    /*
     * 20. 12. večer — pata nesmí sníst střed (Patrik: „když se toho dole
     * zobrazuje hodně, je minimální prostor pro tu střední část"). Jedna
     * pobídka (věta + tenký proužek) s doplňkem vpravo, dosažená sleva
     * a doprava jako štítek u ceny. Na telefonu asi 120 px místo 200.
     */
    + ".qkb-pobidka-radek{grid-template-columns:minmax(0,1fr) auto;align-items:center;column-gap:10px;row-gap:5px}"
    + ".qkb-pobidka-radek>.qkb-pobidka-hlava,.qkb-pobidka-radek>.qkb-prouzek{grid-column:1}"
    + ".qkb-pobidka-radek>.qkb-doplnek{grid-column:2;grid-row:1 / span 2;width:auto;max-width:300px;padding:3px 4px 3px 3px;gap:8px}"
    + ".qkb-pobidka .qkb-prouzek{height:3px}"
    + ".qkb-doplnek-plus i{font-style:normal}"
    + ".qkb-doplnek-text small{white-space:nowrap;overflow:hidden;text-overflow:ellipsis}"
    + ".qkb-suma-mam{display:flex;flex-wrap:wrap;align-items:center;gap:3px 6px;margin-top:3px;color:#166534;font-size:12.5px;font-weight:600;line-height:1.25}"
    + ".qkb-suma-mam-ikona{display:inline-flex;width:15px;height:15px;color:#16a34a}.qkb-suma-mam-ikona svg{width:15px;height:15px}"
    + ".qkb-kod-maly{display:inline-flex;align-items:center;gap:5px;padding:2px 7px;border-radius:6px;font-size:12px;letter-spacing:.02em}"
    + ".qkb-kod-ikona{display:inline-flex;opacity:.75}"
    + "@media (max-width:719px){.qkb-pobidka-ikona{width:24px;height:24px}.qkb-pobidka-ikona svg{width:15px;height:15px}"
    + ".qkb-pobidka .qkb-prouzek{margin-left:32px}.qkb-pobidka-radek{font-size:12.5px;line-height:1.3}"
    + ".qkb-pobidka .qkb-pobidka-hlava .qkb-pobidka-text{white-space:normal;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden}"
    + ".qkb-pobidka-radek>.qkb-doplnek{max-width:46vw;background:#fff}"
    + ".qkb-pobidka .qkb-doplnek img,.qkb-pobidka .qkb-doplnek-bez{width:34px;height:34px}"
    + ".qkb-pobidka .qkb-doplnek-text b{font-size:12.5px}.qkb-pobidka .qkb-doplnek-text small{font-size:11.5px}"
    + ".qkb-pobidka .qkb-doplnek-plus{display:inline-flex;align-items:center;justify-content:center;width:28px;height:28px;padding:0;border-radius:999px;font-size:15px;line-height:1}"
    + ".qkb-pobidka .qkb-doplnek-plus-text,.qkb-pobidka .qkb-doplnek-latka{display:none}"
    + ".qkb-suma b{font-size:18px}.qkb-suma .qkb-sub{font-size:12px}}"
    + "@media (min-width:720px){.qkb-suma-mam{justify-content:flex-end}}"
    /*
     * 21. 12. — co je na modelu úsporněji (Patrik: „celá karta produktu by
     * mohla být úspornější, hlavně když je tam možnost vybrat variantu").
     * Karta: menší obrázek, název na dva řádky, počet, velikost a výměna
     * v jednom řádku. Dlaždice: miniatura, druh, cena, počet a velikost.
     */
    + ".qkb-kus{gap:10px;padding:8px 10px;margin-bottom:6px;border-radius:12px}"
    + ".qkb-kus img,.qkb-kus .qkb-bezobrazku{width:52px;height:52px}"
    + ".qkb-kus-nazev{font-size:13px;display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden}"
    + ".qkb-kus .qkb-sub{font-size:12px;margin-top:1px}"
    + ".qkb-kus-radek{gap:6px;margin-top:6px}"
    + ".qkb-kus .qkb-pocet button{width:30px;height:30px;font-size:16px}.qkb-kus .qkb-pocet span{min-width:22px;font-size:13.5px}"
    + ".qkb-kus-radek select{height:32px;max-width:9.5em;padding:0 6px;font-size:13px}"
    + ".qkb-kus-radek .qkb-odkaz{min-height:32px;padding:0 10px;font-size:12.5px}"
    + ".qkb-kus-detail{margin-top:8px;border-color:#18181b;box-shadow:0 0 0 1px #18181b}"
    + ".qkb-zobrazeni{display:inline-flex;flex:0 0 auto;padding:2px;border-radius:9px;background:#f4f4f5}"
    + ".qkb-zobrazeni-volba{display:inline-flex;align-items:center;justify-content:center;width:30px;height:26px;padding:0;border:0;border-radius:7px;"
    + "background:transparent;color:#71717a;cursor:pointer}"
    + ".qkb-zobrazeni-volba[aria-pressed='true']{background:#fff;color:#18181b;box-shadow:0 1px 2px rgba(0,0,0,.12)}"
    + ".qkb-zobrazeni-volba:focus-visible{outline:2px solid #18181b;outline-offset:1px}"
    + ".qkb-dlazdice{display:grid;grid-template-columns:repeat(auto-fill,minmax(84px,1fr));gap:8px}"
    + ".qkb-dlazdice-kus{position:relative;display:flex;flex-direction:column;align-items:center;gap:2px;min-width:0;padding:6px 4px 7px;"
    + "border:1px solid #ececef;border-radius:12px;background:#fff;color:#18181b;font:inherit;cursor:pointer;text-align:center}"
    + ".qkb-dlazdice-kus:hover{border-color:#a1a1aa}"
    + ".qkb-dlazdice-kus[aria-pressed='true']{border-color:#18181b;box-shadow:0 0 0 1px #18181b}"
    + ".qkb-dlazdice-kus[data-nic='1']{opacity:.55}"
    + ".qkb-dlazdice-kus img,.qkb-dlazdice-kus .qkb-bezobrazku{width:56px;height:56px;object-fit:contain;border-radius:8px;background:#f7f7f8}"
    + ".qkb-dlazdice-druh{max-width:100%;font-size:12px;font-weight:600;line-height:1.2;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}"
    + ".qkb-dlazdice-cena{font-size:11.5px;color:#71717a;line-height:1.2}"
    + ".qkb-dlazdice-pocet{position:absolute;top:4px;right:4px;min-width:20px;padding:1px 5px;border-radius:999px;background:#18181b;color:#fff;font-size:11px;font-weight:700;line-height:16px}"
    + ".qkb-dlazdice-velikost{position:absolute;top:4px;left:4px;padding:1px 5px;border-radius:6px;background:#f4f4f5;color:#3f3f46;font-size:10.5px;font-weight:600;line-height:15px}"
    + ".qkb-dlazdice-pridat{justify-content:center;border-style:dashed;background:#fafafa;color:#3f3f46}"
    + ".qkb-dlazdice-plus{display:flex;align-items:center;justify-content:center;width:56px;height:56px;font-size:24px;font-weight:300}"
    /* 21. 12. — doplňky mimo model, náhled produktu, zmenšování modelu */
    + ".qkb-karta-obal{position:relative;flex:0 0 auto;display:flex;min-width:0}"
    + ".qkb-karta-obal>.qkb-karta{flex:1 1 auto;position:relative}"
    + ".qkb-mrizka>.qkb-karta-obal>.qkb-karta{width:auto}"
    + ".qkb-karta-lupa,.qkb-karta-plus{position:absolute;z-index:2;display:inline-flex;align-items:center;justify-content:center;padding:0;"
    + "border:1px solid rgba(24,24,27,.12);border-radius:999px;background:rgba(255,255,255,.95);color:#18181b;cursor:pointer;box-shadow:0 1px 3px rgba(0,0,0,.08)}"
    + ".qkb-karta-lupa{right:6px;top:6px;width:28px;height:28px}"
    + ".qkb-karta-plus{right:6px;top:70px;width:30px;height:30px;background:#18181b;border-color:#18181b;color:#fff;font-size:17px;line-height:1}"
    + ".qkb-karta-lupa:hover{background:#18181b;color:#fff}"
    + ".qkb-karta-druh{display:block;margin-top:6px;font-size:10px;font-weight:600;letter-spacing:.03em;text-transform:uppercase;color:#71717a;"
    + "white-space:nowrap;overflow:hidden;text-overflow:ellipsis}"
    + ".qkb-karta .qkb-karta-druh+b{margin-top:2px}"
    + ".qkb-extra-popis{margin:-4px 0 8px}"
    + ".qkb-extra .qkb-pas .qkb-karta-obal{width:132px}"
    + ".qkb-navic{margin-top:10px}.qkb-navic h4{margin:0 0 6px}"
    + ".qkb-kus-obrazek{align-self:flex-start;position:relative;flex:0 0 auto;display:block;padding:0;border:0;background:transparent;cursor:zoom-in;border-radius:8px;line-height:0}"
    + ".qkb-kus-obrazek img,.qkb-kus-obrazek .qkb-bezobrazku{display:block;width:52px;height:52px;object-fit:contain;border-radius:8px;background:#f7f7f8}"
    + ".qkb-kus-lupa{position:absolute;right:-4px;bottom:-4px;display:inline-flex;align-items:center;justify-content:center;width:20px;height:20px;"
    + "border-radius:999px;background:#fff;color:#3f3f46;box-shadow:0 1px 3px rgba(0,0,0,.18)}"
    + ".qkb-kus-lupa svg{width:11px;height:11px}"
    + ".qkb-detail{position:absolute;inset:0;z-index:35;display:flex;align-items:flex-end;justify-content:center;background:rgba(24,24,27,.42)}"
    + ".qkb-detail-karta{position:relative;display:flex;flex-direction:column;width:100%;max-width:820px;max-height:94%;overflow:auto;"
    + "border-radius:18px 18px 0 0;background:#fff;box-shadow:0 -8px 30px rgba(0,0,0,.18);overscroll-behavior:contain}"
    + ".qkb-detail-zavrit{position:absolute;right:10px;top:10px;z-index:3;width:36px;height:36px;border:0;border-radius:999px;"
    + "background:rgba(255,255,255,.92);box-shadow:0 1px 4px rgba(0,0,0,.15);cursor:pointer;font-size:20px;line-height:1}"
    + ".qkb-galerie{position:relative;background:#f7f7f8}"
    + ".qkb-galerie-pas{display:flex;overflow-x:auto;scroll-snap-type:x mandatory;scrollbar-width:none;-webkit-overflow-scrolling:touch}"
    + ".qkb-galerie-pas::-webkit-scrollbar{display:none}"
    + ".qkb-galerie-fotka{flex:0 0 100%;scroll-snap-align:center;display:flex;align-items:center;justify-content:center;aspect-ratio:1/1;max-height:52vh}"
    + ".qkb-galerie-fotka img{width:100%;height:100%;object-fit:contain}"
    + ".qkb-galerie-prazdna{width:100%;height:220px;border-radius:0}"
    + ".qkb-galerie-tecky{position:absolute;left:0;right:0;bottom:8px;display:flex;justify-content:center;gap:6px;pointer-events:none}"
    + ".qkb-galerie-tecky i{width:7px;height:7px;border-radius:999px;background:rgba(24,24,27,.22)}"
    + ".qkb-galerie-tecky i.qkb-zap{background:#18181b}"
    + ".qkb-galerie-mini{display:none}"
    + ".qkb-detail-info{padding:14px 16px calc(16px + env(safe-area-inset-bottom))}"
    + ".qkb-detail-info h3{margin:2px 0 6px;font-size:17px;line-height:1.3;font-weight:700;text-transform:none;letter-spacing:0;color:#18181b}"
    + ".qkb-detail-cena{display:flex;align-items:center;gap:10px;flex-wrap:wrap;margin-bottom:8px}"
    + ".qkb-detail-cena b{font-size:18px}"
    + ".qkb-detail-ano{font-size:13px;font-weight:600;color:#15803d}.qkb-detail-ne{font-size:13px;font-weight:600;color:#b91c1c}"
    + ".qkb-detail-na{margin:-2px 0 8px;font-size:12.5px;font-weight:600;color:#166534}"
    + ".qkb-detail-ovladani{display:flex;align-items:center;gap:8px;flex-wrap:wrap;margin:6px 0 14px}"
    + ".qkb-detail-ovladani select{height:36px;min-width:0;max-width:100%}"
    + ".qkb-detail-volby{display:flex;flex-direction:column;gap:8px}"
    + ".qkb-detail-odebrat{display:inline-flex;align-items:center;justify-content:center;gap:6px;min-height:40px;border:0;background:transparent;"
    + "color:#b91c1c;font:inherit;font-size:14px;font-weight:600;cursor:pointer}"
    + ".qkb-detail-eshop{display:block;padding:8px 0 2px;text-align:center;font-size:13.5px;color:#3f3f46}"
    + "@media (min-width:720px){.qkb-detail{align-items:center;padding:24px}"
    + ".qkb-detail-karta{flex-direction:row;border-radius:18px;max-height:88%}"
    + ".qkb-galerie{flex:0 0 52%;display:flex;flex-direction:column}"
    + ".qkb-galerie-fotka{max-height:none}"
    + ".qkb-galerie-tecky{display:none}"
    + ".qkb-galerie-mini{display:flex;gap:6px;padding:8px;overflow-x:auto}"
    + ".qkb-galerie-mini-tl{flex:0 0 auto;width:52px;height:52px;padding:2px;border:1px solid #e4e4e7;border-radius:8px;background:#fff;cursor:pointer}"
    + ".qkb-galerie-mini-tl[aria-pressed='true']{border-color:#18181b;box-shadow:0 0 0 1px #18181b}"
    + ".qkb-galerie-mini-tl img{width:100%;height:100%;object-fit:contain}"
    + ".qkb-detail-info{flex:1 1 auto;padding:44px 22px 22px;overflow:auto}}"
    /* Zmenšování modelu na telefonu (sbalScenu): čára na spodku viditelné části, ovládání se schová */
    + ".qkb-scena[data-sbaluje]::after{content:'';position:absolute;left:0;right:0;top:calc(var(--qkb-vidi,100%) - 1px);height:1px;background:#e4e4e7;z-index:6}"
    + ".qkb-scena .qkb-pridavky,.qkb-scena .qkb-lupa,.qkb-scena-lista{transition:opacity .15s}"
    + ".qkb-scena[data-sbaleno] .qkb-pridavky,.qkb-scena[data-sbaleno] .qkb-lupa,.qkb-scena[data-sbaleno] .qkb-scena-lista,.qkb-scena[data-sbaleno] .qkb-bod"
    + "{opacity:0;pointer-events:none}"
    + ".qkb-scena[data-sbaleno]{cursor:zoom-in}"
    + ".qkb-detail-latka{margin:-2px 0 8px;font-size:12.5px;color:#166534}"
    /* Vzhled e-mailem na telefonu v jednom řádku — model a nabídka mají přednost */
    + ".qkb-jinde-nadpis{grid-column:1 / -1;margin:10px 0 0;padding-top:10px;border-top:1px solid #ececef;font-size:12.5px;font-weight:600;color:#52525b}";

  /* ----------------------------------------------------------- okno */

  var pozadi = null;
  var okno = null;
  var platno = null;
  var hlaskaCas = null;

  /*
   * Vzhledy k porovnání. Aktivní je ten na indexu „kde".
   *
   * Zakládá se **až s načtenými daty**, ne při spuštění skriptu: výchozí
   * oblek (kalhoty, košile, sako, boty) je v těch datech, aby se dal
   * změnit bez zasahování do šablony e-shopu. Dokud tam nebyl, otevřela
   * se kabina s modelem ve spodním prádle a kravatou — a s ní zmizel i
   * bod na kapesníček, protože ten je v klopě saka.
   */
  var varianty = [];
  var kde = 0;
  /* Vzhledy vedle sebe (táta a syn, svědci, porovnání) — viz slozVedle */
  var vedleSebe = false;
  /* Další překreslení po přepnutí vzhledu: starý obrázek se prolne do nového */
  var plynule = false;
  var kresliTah = 0;
  function vzhled() {
    if (!varianty.length) varianty = [vychozi()];
    return varianty[kde];
  }

  function hlaska(text) {
    if (!okno) return;
    var stara = okno.querySelector(".qkb-hlaska");
    if (stara && stara.parentNode) stara.parentNode.removeChild(stara);
    if (!text) return;
    var h = el("div", "qkb-hlaska", text);
    okno.appendChild(h);
    if (hlaskaCas) clearTimeout(hlaskaCas);
    hlaskaCas = setTimeout(function () {
      if (h.parentNode) h.parentNode.removeChild(h);
    }, 4200);
  }

  function ulozStav() {
    var kusu = 0;
    var kusy = vzhled().kusy;
    for (var typ in kusy) {
      if (!Object.prototype.hasOwnProperty.call(kusy, typ)) continue;
      var d = defVrstvy(typ);
      if (d && d.zbozi && kusy[typ] && kusy[typ].produkt && !jeDilSady(kusy[typ])) kusu += 1;
    }
    try {
      if (kusu > 0) {
        var zaznam = {
          kusu: kusu, kdy: Date.now(),
          varianty: varianty.map(doTextu), kde: kde, vedle: vedleSebe ? 1 : 0
        };
        if (nahledBubliny) zaznam.nahled = nahledBubliny;
        localStorage.setItem(STAV_KLIC, JSON.stringify(zaznam));
      } else {
        localStorage.removeItem(STAV_KLIC);
      }
    } catch (e) { /* plná schránka kabinu nezastaví */ }
    if (window.__quentinoKabinaStav) {
      try { window.__quentinoKabinaStav(); } catch (e) { /* nic */ }
    }
    if (kusu > 0) naplanujNahled(false);
  }

  /*
   * Náhled do bubliny (Patrik, 22. 12., varianta F): minimalizovaná
   * kabina ukazuje zákazníkovi jeho vzhled — kulatý výřez hlavy a krku
   * s doplňkem. Malý obrázek (JPEG asi 6 kB) jde do stavu a zavaděč ho
   * ukáže v bublině na každé stránce. Bere se z už složeného modelu,
   * takže nic nestojí; jen vedle sebe (kde jeden model složený není) se
   * výřez složí zvlášť.
   */
  var nahledBubliny = "";
  var nahledKlic = "";
  var plneKlic = "";
  var nahledCas = null;
  var nahledTah = 0;
  var NAHLED_PX = 112;

  /* Čtverec kolem krku: temeno nahoře, uzel kravaty asi ve třech čtvrtinách */
  function oblastNahledu(postava) {
    var k = postava.kotvy || null;
    var temeno = postava.temeno || 0;
    var dole = postava.podrazka || postava.vyska;
    var kx = k && k.kravata ? k.kravata[0] : postava.sirka / 2;
    var ky = k && k.kravata ? k.kravata[1] : temeno + (dole - temeno) * 0.17;
    var strana = Math.max(16, Math.min(postava.sirka, postava.vyska, Math.round((ky - temeno) * 1.5)));
    var x = Math.max(0, Math.min(postava.sirka - strana, Math.round(kx - strana / 2)));
    var y = Math.max(0, Math.min(postava.vyska - strana, Math.round(temeno - strana * 0.05)));
    return { x: x, y: y, w: strana, h: strana, sirka: postava.sirka, vyska: postava.vyska };
  }

  /** Výřez náhledu z plátna „c", na kterém je složená oblast „vyrez" postavy. */
  function vyrizniNahled(c, vyrez, postava) {
    if (!c || !c.width || !c.height || !vyrez || !vyrez.w) return "";
    var o = oblastNahledu(postava);
    var m = c.width / vyrez.w;
    var sx = (o.x - vyrez.x) * m;
    var sy = (o.y - vyrez.y) * m;
    var sw = o.w * m;
    var strana = Math.max(1, Math.round(sw));
    var mezi = document.createElement("canvas");
    mezi.width = strana;
    mezi.height = strana;
    var g = mezi.getContext("2d");
    g.fillStyle = "#f1f1f3";
    g.fillRect(0, 0, strana, strana);
    /* Jen průnik se zdrojem — Safari s výřezem přes okraj nekreslí nic */
    var x0 = Math.max(0, sx), y0 = Math.max(0, sy);
    var x1 = Math.min(c.width, sx + sw), y1 = Math.min(c.height, sy + sw);
    if (x1 - x0 < 1 || y1 - y0 < 1) return "";
    var k = strana / sw;
    g.drawImage(c, x0, y0, x1 - x0, y1 - y0, (x0 - sx) * k, (y0 - sy) * k, (x1 - x0) * k, (y1 - y0) * k);
    var n = document.createElement("canvas");
    n.width = NAHLED_PX;
    n.height = NAHLED_PX;
    zmensenyDo(n.getContext("2d"), mezi, 0, 0, NAHLED_PX, NAHLED_PX);
    mezi.width = 0;
    try { return n.toDataURL("image/jpeg", 0.82); } catch (e) { return ""; }
  }

  function naplanujNahled(hned) {
    if (nahledCas) clearTimeout(nahledCas);
    nahledCas = null;
    if (hned) { obnovNahled(); return; }
    nahledCas = setTimeout(function () { nahledCas = null; obnovNahled(); }, 600);
  }

  function obnovNahled() {
    /* Prázdná kabina bublinu nemá — není pro koho skládat */
    try { if (!localStorage.getItem(STAV_KLIC)) return; } catch (e) { return; }
    var v = vzhled();
    var klic = klicKresby(v);
    if (klic === nahledKlic) return;
    var postava = postavaPro(v);
    if (!postava) return;
    var hotovo = function (url) {
      if (!url || klicKresby(vzhled()) !== klic) return;
      nahledBubliny = url;
      nahledKlic = klic;
      ulozStav();
    };
    if (plne && vyrezTed && plneKlic === klic) {
      try { hotovo(vyrizniNahled(plne, vyrezTed, postava)); } catch (e) { /* bez náhledu je v bublině panáček */ }
      return;
    }
    /* Jeden model se ještě skládá — náhled přijde, až doběhne */
    if (!zobrazene() && platno) return;
    var tah = ++nahledTah;
    var c = document.createElement("canvas");
    slozModel(v, c, oblastNahledu).then(function (vyrez) {
      if (tah === nahledTah && vyrez) hotovo(vyrizniNahled(c, vyrez, postava));
      c.width = 0;
    }).catch(function () { c.width = 0; });
  }

  function zeStavu() {
    try {
      var s = JSON.parse(localStorage.getItem(STAV_KLIC) || "null");
      if (!s || !s.varianty || !s.varianty.length) return false;
      var nove = [];
      for (var i = 0; i < s.varianty.length; i++) {
        var v = zTextu(s.varianty[i]);
        if (v) nove.push(v);
      }
      if (!nove.length) return false;
      varianty = nove;
      kde = Math.min(Math.max(0, s.kde || 0), varianty.length - 1);
      vedleSebe = !!s.vedle && varianty.length > 1;
      if (typeof s.nahled === "string" && s.nahled.indexOf("data:image/") === 0) nahledBubliny = s.nahled;
      return true;
    } catch (e) { return false; }
  }

  /* ---------------------------------------------------------- scéna */

  function prekresli() {
    if (!platno) return;
    setTimeout(sbalScenu, 0);
    var seznam = zobrazene();
    if (seznam) {
      lupa = { k: 1, x: 0.5, y: 0.5 };
      nakresliVedle(seznam);
    } else {
      vedleTah++;
      /* Starší skládání, které doběhne později, nový obrázek nepřepíše */
      var tah = ++kresliTah;
      nakresli(platno, vzhled(), function () { return tah === kresliTah; }).then(vykresliBody);
    }
    vykresliVse();
    ulozStav();
  }

  /*
   * Prolnutí: kopie toho, co je teď na plátně, leží chvíli přes nový
   * obrázek a zmizí. Jen po přepnutí vzhledu (plynule) — při přidání
   * doplňku má být změna vidět hned.
   */
  function prolni(cil) {
    if (!plynule || !cil || !cil.parentNode || !cil.width || !cil.offsetWidth) { plynule = false; return; }
    plynule = false;
    if (window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    var kopie = document.createElement("canvas");
    kopie.width = cil.width;
    kopie.height = cil.height;
    try { kopie.getContext("2d").drawImage(cil, 0, 0); } catch (e) { return; }
    kopie.className = "qkb-prolnuti";
    kopie.style.left = cil.offsetLeft + "px";
    kopie.style.top = cil.offsetTop + "px";
    kopie.style.width = cil.offsetWidth + "px";
    kopie.style.height = cil.offsetHeight + "px";
    cil.parentNode.appendChild(kopie);
    (window.requestAnimationFrame || setTimeout)(function () {
      (window.requestAnimationFrame || setTimeout)(function () { kopie.style.opacity = "0"; });
    });
    setTimeout(function () { if (kopie.parentNode) kopie.parentNode.removeChild(kopie); }, 320);
  }

  /* ---------------------------------------------------- vedle sebe */

  /*
   * Patrik (6. 12.): „umět zobrazit více modelů vedle sebe… funkční,
   * intuitivní". Vedle sebe se ukážou vzhledy ve skutečném poměru výšek
   * (všichni stojí na stejné podlaze a centimetr je všude stejně dlouhý,
   * syn je vedle táty opravdu menší). Pod každým je jeho jméno; klepnutí
   * na model nebo jméno vybere, koho zákazník upravuje — seznam kusů,
   * přidávání i košík patří vybranému. Lupa a body na modelu tu nejsou:
   * na dvou až čtyřech postavách by byly malé a překážely by.
   */
  var vedleTah = 0;
  var vedleMista = [];
  /* Poslední složený pás: výběr jiného modelu nebo přejmenování ho nemusí skládat znovu */
  var vedleCache = { klic: "", obraz: null, mista: [] };
  var vedleTazeno = false;

  function zobrazene() {
    if (!vedleSebe || varianty.length < 2) return null;
    var out = [];
    for (var i = 0; i < varianty.length && i < 12; i++) out.push(i);
    return out;
  }

  /* Klíč kresby vzhledu — bez jména, to se na obrázku neukazuje */
  function klicKresby(v) {
    var bezJmena = {};
    for (var k in v) if (Object.prototype.hasOwnProperty.call(v, k)) bezJmena[k] = v[k];
    bezJmena.nazev = "";
    return doTextu(bezJmena);
  }

  function nakresliVedle(seznam) {
    var dpr = Math.min(2, window.devicePixelRatio || 1);
    var cilV = Math.max(200, Math.round((platno.clientHeight || window.innerHeight * 0.4) * dpr));
    var klic = cilV + "@" + seznam.map(function (i) { return klicKresby(varianty[i]); }).join("^");
    var ukaz = function (obraz, mista) {
      if (!platno || !zobrazene()) return;
      vedleMista = mista;
      prolni(platno);
      platno.width = obraz.width;
      platno.height = obraz.height;
      platno.style.maxHeight = "";
      platno.style.touchAction = "pan-x pan-y";
      var g = platno.getContext("2d");
      g.clearRect(0, 0, obraz.width, obraz.height);
      g.drawImage(obraz, 0, 0);
      vykresliVedle(true);
    };
    if (vedleCache.klic === klic && vedleCache.obraz) { ukaz(vedleCache.obraz, vedleCache.mista); return; }
    var tah = ++vedleTah;
    var c = document.createElement("canvas");
    slozVedle(seznam, c, false, cilV).then(function (r) {
      if (!r || tah !== vedleTah) return;
      vedleCache = { klic: klic, obraz: c, mista: r.mista };
      ukaz(c, r.mista);
    });
  }

  /**
   * Složí vzhledy vedle sebe do plátna „cil" ve skutečném poměru výšek;
   * „cela" = od hlavy k patě (velký obrázek), „vyskaPx" = výška výsledku.
   * Modely se skládají jeden po druhém, ať se v telefonu nedrží osm
   * plných obrázků v paměti naráz.
   */
  function slozVedle(seznam, cil, cela, vyskaPx) {
    var info = [];
    var horni = 0;
    var dolni = 1e9;
    var maxNaCm = 0;
    /* Seznam čísel vzhledů, nebo rovnou vzhledy (náhled sdíleného vzhledu — ten mezi uloženými není) */
    var vzhledNa = function (i) { return typeof i === "number" ? varianty[i] : i; };
    /*
     * Kojenec trochu větší, než je (Patrik, 21. 12.: „nemusí to 100 %
     * odpovídat realitě, musí být menší než dítě, ale ať jde vidět"). Ostatní
     * ve skutečném poměru; kojenec nejvýš o třetinu, a vždy menší než dítě.
     */
    var postavy = [];
    var nejmensiDite = 1e9;
    for (var i0 = 0; i0 < seznam.length; i0++) {
      var p0 = postavaPro(vzhledNa(seznam[i0]));
      postavy.push(p0);
      if (p0 && p0.vek !== "kojenec") nejmensiDite = Math.min(nejmensiDite, p0.vyskaCm);
    }
    for (var i = 0; i < seznam.length; i++) {
      var post = postavy[i];
      var nc = post ? bodyNaCm(post) : 0;
      if (!nc) continue;
      var zv = post.vek === "kojenec" ? Math.max(1, Math.min(1.35, (nejmensiDite * 0.86) / Math.max(1, post.vyskaCm))) : 1;
      var cm = post.vyskaCm * zv;
      info.push({ i: seznam[i], cm: cm, zv: zv, post: post });
      horni = Math.max(horni, cm * 1.05);
      /* Výřez jako u jednoho modelu: k půlce stehen — toho nejmenšího, ať ho nic neusekne */
      dolni = Math.min(dolni, cela ? -cm * 0.02 : cm * 0.38);
      maxNaCm = Math.max(maxNaCm, nc / zv);
    }
    if (!info.length) return Promise.resolve(null);
    var vyskaCm = horni - dolni;
    var sirkaCm = vyskaCm * (cela ? 0.34 : 0.5);
    var K = Math.min(maxNaCm * PLNE, (vyskaPx || 1400) / vyskaCm);
    var sirkaJedne = Math.max(1, Math.round(sirkaCm * K));
    var krok = Math.round(sirkaJedne * 0.9);
    var W = krok * (info.length - 1) + sirkaJedne;
    var H = Math.max(1, Math.round(vyskaCm * K));
    cil.width = W;
    cil.height = H;
    var g = cil.getContext("2d");
    g.clearRect(0, 0, W, H);
    g.imageSmoothingEnabled = true;
    g.imageSmoothingQuality = "high";
    var mista = [];
    var zvetseni = 1;
    var oblast = function (postava) {
      var podlaha = postava.podrazka || postava.vyska;
      /* Zvětšený kojenec: výřez z jeho obrázku je o tolik menší (víc bodů na centimetr pásu) */
      var naCm = bodyNaCm(postava) / zvetseni;
      var k = postava.kotvy || null;
      var stred = k && k.kravata ? k.kravata[0] : postava.sirka / 2;
      var w = Math.round(sirkaCm * naCm);
      var h = Math.round(vyskaCm * naCm);
      return { x: Math.round(stred - w / 2), y: Math.round(podlaha - horni * naCm), w: w, h: h, sirka: postava.sirka, vyska: postava.vyska };
    };
    var retez = Promise.resolve();
    info.forEach(function (x, n) {
      retez = retez.then(function () {
        var c = document.createElement("canvas");
        zvetseni = x.zv || 1;
        return slozModel(vzhledNa(x.i), c, oblast).then(function (vyrez) {
          if (!vyrez || !c.width) return;
          var x0 = n * krok;
          zmensenyDo(g, c, x0, 0, sirkaJedne, H);
          /* Kde začíná hlava (díl výšky pásu) — jméno malého modelu jde nad ni, ne přes něj */
          mista.push({ i: x.i, x: (x0 + sirkaJedne / 2) / W, sirka: sirkaJedne / W, hlava: Math.max(0, (horni - x.cm) / vyskaCm) });
          c.width = 0;
        }).catch(function () { /* jeden model nevyšel — ostatní ano */ });
      });
    });
    return retez.then(function () { return { mista: mista, sirka: W, vyska: H }; });
  }

  /* Zmenšení po polovinách s vyhlazením — zubaté hrany kšand by na malém modelu bily do očí */
  function zmensenyDo(g, zdroj, x, y, w, h) {
    var mezi = zdroj;
    var mw = zdroj.width;
    var mh = zdroj.height;
    while (mw / 2 >= w * 1.05) {
      var pul = document.createElement("canvas");
      pul.width = Math.max(1, Math.round(mw / 2));
      pul.height = Math.max(1, Math.round(mh / 2));
      var pc = pul.getContext("2d");
      pc.imageSmoothingEnabled = true;
      pc.imageSmoothingQuality = "high";
      pc.drawImage(mezi, 0, 0, mw, mh, 0, 0, pul.width, pul.height);
      mezi = pul;
      mw = pul.width;
      mh = pul.height;
    }
    g.drawImage(mezi, 0, 0, mw, mh, x, y, w, h);
  }

  /**
   * Jména pod modely vedle sebe, šipky a posouvání pásu. Pás se posouvá
   * prstem (tah do strany), myší (tažením), kolečkem do strany i šipkami
   * po krajích; vybraný model je uprostřed.
   */
  function vykresliVedle(naStred) {
    if (!okno || !platno) return;
    var misto = okno.querySelector(".qkb-platno");
    var scena = okno.querySelector(".qkb-scena");
    if (!misto || !scena) return;
    var stare = scena.querySelectorAll(".qkb-bod,.qkb-pridavky,.qkb-vedle-jmena,.qkb-vedle-sipka");
    for (var s = 0; s < stare.length; s++) stare[s].parentNode.removeChild(stare[s]);
    misto.setAttribute("data-vedle", "1");
    var jmena = el("div", "qkb-vedle-jmena");
    jmena.setAttribute("role", "group");
    jmena.setAttribute("aria-label", t("vedleSebe"));
    jmena.style.left = platno.offsetLeft + "px";
    jmena.style.top = platno.offsetTop + "px";
    jmena.style.width = platno.offsetWidth + "px";
    jmena.style.height = platno.offsetHeight + "px";
    /* Na mobilu leží pod modelem řada tlačítek (Upravit model, Sako) — jména jdou nad ni */
    var spodek = 10;
    var lista = okno.querySelector(".qkb-scena-lista");
    var r = platno.getBoundingClientRect();
    if (lista) {
      var lr = lista.getBoundingClientRect();
      if (lr.height && lr.top < r.bottom && lr.bottom > r.top) spodek = Math.max(spodek, Math.round(r.bottom - lr.top + 6));
    }
    /*
     * Pod každým modelem jméno, a vedle něj tužka a koš — přejmenovat
     * i smazat jde i jiný model, než který se právě upravuje (Patrik,
     * 21. 12.).
     */
    for (var i = 0; i < vedleMista.length; i++) {
      (function (mi) {
        var aktivni = mi.i === kde;
        var obal = el("div", "qkb-vedle-stitek");
        var b = tlac("qkb-vedle-jmeno", null, function (e) {
          e.stopPropagation();
          if (vedleTazeno) return;
          if (mi.i !== kde) vyberVedle(mi.i);
        });
        b.appendChild(el("span", "qkb-vedle-text", nazevVzhledu(mi.i)));
        b.setAttribute("aria-label", aktivni ? t("upravujete", { n: nazevVzhledu(mi.i) }) : t("vybratVzhled", { n: nazevVzhledu(mi.i) }));
        b.setAttribute("aria-pressed", aktivni ? "true" : "false");
        obal.appendChild(b);
        var tuzka = tlac("qkb-vedle-ikona", null, function (e) { e.stopPropagation(); if (!vedleTazeno) prejmenujVzhled(mi.i); });
        tuzka.innerHTML = IKONA_TUZKA;
        tuzka.setAttribute("title", t("pojmenovat"));
        tuzka.setAttribute("aria-label", t("pojmenovatTento", { n: nazevVzhledu(mi.i) }));
        obal.appendChild(tuzka);
        var kos = tlac("qkb-vedle-ikona qkb-vedle-kos", null, function (e) { e.stopPropagation(); if (!vedleTazeno) smazVzhled(mi.i); });
        kos.innerHTML = IKONA_KOS;
        kos.setAttribute("title", t("smazatTl"));
        kos.setAttribute("aria-label", t("smazatTento", { n: nazevVzhledu(mi.i) }));
        obal.appendChild(kos);
        /* Úzký pás (víc modelů na telefonu): tužka a koš schované pod „⋯", ať se jména nepřekrývají */
        var vice = tlac("qkb-vedle-ikona qkb-vedle-vice", null, function (e) {
          e.stopPropagation();
          if (vedleTazeno) return;
          var stary = jmena.querySelector(".qkb-vedle-menu");
          var bylo = stary && stary.getAttribute("data-i") === String(mi.i);
          if (stary && stary.parentNode) stary.parentNode.removeChild(stary);
          if (bylo) return;
          var menu = el("div", "qkb-vedle-menu");
          menu.setAttribute("data-i", String(mi.i));
          menu.setAttribute("role", "menu");
          var m1 = tlac("", null, function (ev) { ev.stopPropagation(); if (menu.parentNode) menu.parentNode.removeChild(menu); prejmenujVzhled(mi.i); });
          m1.innerHTML = IKONA_TUZKA;
          m1.appendChild(document.createTextNode(" " + t("pojmenovat")));
          var m2 = tlac("qkb-vedle-menu-kos", null, function (ev) { ev.stopPropagation(); if (menu.parentNode) menu.parentNode.removeChild(menu); smazVzhled(mi.i); });
          m2.innerHTML = IKONA_KOS;
          m2.appendChild(document.createTextNode(" " + t("smazatTl")));
          menu.appendChild(m1);
          menu.appendChild(m2);
          menu.style.bottom = (spodek + 40) + "px";
          jmena.appendChild(menu);
          /* Celé vidět i u krajního modelu (pás se posouvá do strany) */
          var pul = menu.offsetWidth / 2 + 6;
          var vidim = okno.querySelector(".qkb-platno");
          var odX = (vidim ? vidim.scrollLeft : 0) - platno.offsetLeft;
          var doX = odX + (vidim ? vidim.clientWidth : platno.offsetWidth);
          menu.style.left = Math.max(odX + pul, Math.min(doX - pul, mi.x * platno.offsetWidth)) + "px";
        });
        vice.innerHTML = '<svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><circle cx="5" cy="12" r="2"/><circle cx="12" cy="12" r="2"/><circle cx="19" cy="12" r="2"/></svg>';
        vice.setAttribute("aria-label", t("pojmenovat") + " · " + t("smazatTl") + ": " + nazevVzhledu(mi.i));
        vice.setAttribute("aria-haspopup", "true");
        obal.appendChild(vice);
        /* Všechna jména dole v jedné řadě (Patrik, 21. 12.) — kojenec je proto větší, ať ho bublina nezakryje */
        obal.style.left = (mi.x * 100) + "%";
        obal.style.bottom = spodek + "px";
        if (aktivni) obal.setAttribute("data-aktivni", "1");
        jmena.appendChild(obal);
      })(vedleMista[i]);
    }
    misto.appendChild(jmena);
    /* Vejdou se jména s tužkou a košem vedle sebe? Jinak „⋯" */
    if (vedleMista.length > 1) {
      var krokJmen = Math.abs(vedleMista[1].x - vedleMista[0].x) * platno.offsetWidth;
      var stitkyJmen = jmena.querySelectorAll(".qkb-vedle-stitek");
      var siroke = false;
      for (var sj = 0; sj < stitkyJmen.length; sj++) if (stitkyJmen[sj].offsetWidth > krokJmen - 8) siroke = true;
      if (siroke) jmena.setAttribute("data-kompakt", "1");
    }
    var sipka = function (smer) {
      var b = tlac("qkb-vedle-sipka", null, function (e) {
        e.stopPropagation();
        var krokPx = vedleMista.length > 1 ? Math.abs(vedleMista[1].x - vedleMista[0].x) * platno.offsetWidth : misto.clientWidth * 0.6;
        try { misto.scrollBy({ left: smer * krokPx, behavior: "smooth" }); } catch (chyba) { misto.scrollLeft += smer * krokPx; }
      });
      b.innerHTML = smer < 0 ? IKONA_VLEVO : IKONA_VPRAVO;
      b.setAttribute("data-smer", smer < 0 ? "vlevo" : "vpravo");
      b.setAttribute("aria-label", t(smer < 0 ? "predchozi" : "dalsi"));
      scena.appendChild(b);
      return b;
    };
    var vlevo = sipka(-1);
    var vpravo = sipka(1);
    var okraje = function () {
      var max = misto.scrollWidth - misto.clientWidth;
      var l = max > 2 && misto.scrollLeft > 2;
      var p = max > 2 && misto.scrollLeft < max - 2;
      vlevo.hidden = !l;
      vpravo.hidden = !p;
      misto.setAttribute("data-okraj", (l ? "l" : "") + (p ? "p" : ""));
    };
    if (naStred) {
      for (var a = 0; a < vedleMista.length; a++) {
        if (vedleMista[a].i !== kde) continue;
        misto.scrollLeft = Math.max(0, vedleMista[a].x * platno.offsetWidth - misto.clientWidth / 2);
      }
    }
    okraje();
    if (!misto.getAttribute("data-posun")) {
      misto.setAttribute("data-posun", "1");
      misto.addEventListener("scroll", function () { okraje2(); }, { passive: true });
      /* Myš: tažení posouvá pás (prst a touchpad to umějí samy) */
      var tah = null;
      misto.addEventListener("pointerdown", function (e) {
        if (e.pointerType !== "mouse" || e.button !== 0 || !zobrazene()) return;
        tah = { x: e.clientX, l: misto.scrollLeft };
        vedleTazeno = false;
      });
      misto.addEventListener("pointermove", function (e) {
        if (!tah) return;
        var dx = e.clientX - tah.x;
        if (Math.abs(dx) > 5) vedleTazeno = true;
        if (vedleTazeno) misto.scrollLeft = tah.l - dx;
      });
      var pust = function () { tah = null; setTimeout(function () { vedleTazeno = false; }, 0); };
      misto.addEventListener("pointerup", pust);
      misto.addEventListener("pointerleave", pust);
    }
    /* Posluchač zůstává na prvku — šipky se mění, proto přes proměnnou */
    okraje2 = okraje;
  }
  var okraje2 = function () {};

  function vyberVedle(i) {
    if (i === kde || !varianty[i]) return;
    kde = i;
    vykresliScenu();
    prekresli();
  }

  function prepniVedle(ano) {
    vedleSebe = !!ano && varianty.length > 1;
    lupa = { k: 1, x: 0.5, y: 0.5 };
    plynule = true;
    vykresliScenu();
    prekresli();
  }

  /*
   * Pojmenování vzhledu (Patrik, 6. 12.: „bylo by fajn mít možnost
   * jednotlivé vzhledy pojmenovat"). Ženich, svědek, táta… Jméno je
   * v odkazu i v e-mailu, prázdné vrátí výchozí („Vzhled 2", „Táta").
   */
  function prejmenujVzhled(i) {
    var v = varianty[i];
    if (!v || !okno) return;
    zavriDotaz();
    var zavoj = el("div", "qkb-dotaz");
    zavoj.setAttribute("role", "dialog");
    zavoj.setAttribute("aria-modal", "true");
    var karta = el("div", "qkb-dotaz-karta");
    var h = el("h3", null, t("pojmenovatNadpis"));
    h.id = "qkb-dotaz-nadpis";
    zavoj.setAttribute("aria-labelledby", h.id);
    karta.appendChild(h);
    var pole = document.createElement("input");
    pole.type = "text";
    pole.className = "qkb-email-pole qkb-jmeno-pole";
    pole.maxLength = 24;
    pole.value = v.nazev || "";
    var vychoziJmeno = (function () { var stare = v.nazev; v.nazev = ""; var n = nazevVzhledu(i); v.nazev = stare; return n; })();
    pole.placeholder = vychoziJmeno;
    pole.setAttribute("aria-label", t("pojmenovatNadpis"));
    karta.appendChild(pole);
    var navrhy = el("div", "qkb-jmeno-navrhy");
    var slova = String(t("navrhyJmen")).split(",");
    for (var n = 0; n < slova.length; n++) {
      (function (slovo) {
        navrhy.appendChild(tlac("qkb-chip", slovo, function () { pole.value = slovo; uloz(); }));
      })(slova[n].trim());
    }
    karta.appendChild(navrhy);
    var radek = el("div", "qkb-dotaz-volby");
    var zavri = function () { if (zavoj.parentNode) zavoj.parentNode.removeChild(zavoj); };
    var uloz = function () {
      var jmeno = String(pole.value || "").replace(/\s+/g, " ").trim().slice(0, 24);
      v.nazev = jmeno === vychoziJmeno ? "" : jmeno;
      zavri();
      vykresliVse();
      if (zobrazene()) vykresliVedle(false);
      ulozStav();
    };
    radek.appendChild(tlac("qkb-dotaz-hlavni", t("ulozit"), uloz));
    radek.appendChild(tlac("qkb-dotaz-vedlejsi", t("zrusit"), zavri));
    karta.appendChild(radek);
    pole.addEventListener("keydown", function (e) {
      if (e.key === "Enter") { e.preventDefault(); uloz(); }
    });
    zavoj.appendChild(karta);
    zavoj.addEventListener("click", function (e) { if (e.target === zavoj) zavri(); });
    okno.appendChild(zavoj);
    try { pole.focus({ preventScroll: true }); pole.select(); } catch (e) { /* nic */ }
  }

  var IKONA_SDILET = '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" '
    + 'stroke-linejoin="round" aria-hidden="true"><path d="M12 15V3.5M7.5 8 12 3.5 16.5 8"/><path d="M8 11H6.5A1.5 1.5 0 0 0 5 12.5v7A1.5 1.5 0 0 0 6.5 21h11a1.5 1.5 0 0 0 1.5-1.5v-7a1.5 1.5 0 0 0-1.5-1.5H16"/></svg>';
  var IKONA_TUZKA_VETSI = '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" '
    + 'stroke-linejoin="round" aria-hidden="true"><path d="M4 20h4L19 9l-4-4L4 16z"/><path d="M14 6l4 4"/></svg>';
  var IKONA_TUZKA = '<svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" '
    + 'stroke-linejoin="round" aria-hidden="true"><path d="M4 20h4L19 9l-4-4L4 16z"/><path d="M14 6l4 4"/></svg>';
  var IKONA_VLEVO = '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" '
    + 'stroke-linejoin="round" aria-hidden="true"><path d="M15 5l-7 7 7 7"/></svg>';
  var IKONA_VPRAVO = '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" '
    + 'stroke-linejoin="round" aria-hidden="true"><path d="M9 5l7 7-7 7"/></svg>';
  var IKONA_JEDEN = '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" '
    + 'stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="6" r="3"/><path d="M7 21v-6.5a5 5 0 0 1 10 0V21"/></svg>';
  var IKONA_VICE = '<svg width="20" height="18" viewBox="0 0 26 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" '
    + 'stroke-linejoin="round" aria-hidden="true"><circle cx="8" cy="5.5" r="2.8"/><path d="M3.5 21v-6.5a4.5 4.5 0 0 1 9 0V21"/>'
    + '<circle cx="19" cy="9" r="2.2"/><path d="M15.5 21v-4.8a3.5 3.5 0 0 1 7 0V21"/></svg>';

  function vykresliBody() {
    if (!okno) return;
    var misto = okno.querySelector(".qkb-platno");
    if (!misto) return;
    var scenaB = okno.querySelector(".qkb-scena") || misto;
    var stare = scenaB.querySelectorAll(".qkb-bod,.qkb-pridavky");
    for (var s = 0; s < stare.length; s++) stare[s].parentNode.removeChild(stare[s]);
    /*
     * Patrik (6. 12.): popisky „+ Kšandy", „+ Kapesníček" přímo na modelu
     * zakrývaly příliš. Na modelu je teď jen malý bod (kde to sedí) a co se
     * přidá, říkají štítky v rohu nad ramenem — tam je jen pozadí.
     * Najetí na štítek bod zvýrazní a naopak.
     */
    var pridavky = el("div", "qkb-pridavky");
    var v = vzhled();
    var vrstvy = katalog().vrstvy || [];
    var sako = sakoNaModelu(v);
    for (var i = 0; i < vrstvy.length; i++) {
      var def = vrstvy[i];
      if (!def.bod || !def.zbozi) continue;
      if (!maProduktyProVek(def.typ, v.vek)) continue;
      if (def.typ === "kapesnicek" && !sako) continue;
      var obsazeno = !!v.kusy[def.typ];
      /*
       * Bod je jen tam, kde doplněk **chybí**. Fajfka na obsazeném místě
       * ležela přímo na uzlu kravaty a zakrývala to, kvůli čemu tu
       * zákazník je; vyměnit se dá v seznamu „Na modelu".
       */
      if (obsazeno) continue;
      var otevri = (function (typ) {
        return function (e) { e.stopPropagation(); otevriVyber(typ); };
      })(def.typ);
      var b = tlac("qkb-bod", "+", otevri);
      var stitek = tlac("qkb-pridavek", null, otevri);
      stitek.appendChild(el("b", null, "+"));
      stitek.appendChild(document.createTextNode(def.typ === "kravata" ? t("kravataKus") : def.typ === "ksandy" ? t("ksandyMn")
        : def.typ === "kapesnicek" ? t("kapesnicek") : nazevVrstvy(def.typ)));
      stitek.setAttribute("data-typ", def.typ);
      (function (bod, st) {
        var zap = function () { bod.setAttribute("data-svit", "1"); st.setAttribute("data-svit", "1"); };
        var vyp = function () { bod.removeAttribute("data-svit"); st.removeAttribute("data-svit"); };
        st.addEventListener("mouseenter", zap); st.addEventListener("mouseleave", vyp);
        bod.addEventListener("mouseenter", zap); bod.addEventListener("mouseleave", vyp);
      })(b, stitek);
      pridavky.appendChild(stitek);
      /*
       * Místo bodu: ze změřených bodů postavy (límec, rameno, kapsa), a
       * když nejsou, z odhadu v katalogu. Přepočítá se do výřezu, který
       * se ukazuje.
       */
      var postavaB = postavaPro(v);
      var vyrez = vyrezTed || (postavaB ? vyrezPostavy(postavaB) : null);
      var kotvyB = postavaB && postavaB.kotvy ? postavaB.kotvy : null;
      var zmereno = kotvyB ? kotvyB[def.typ] : null;
      /*
       * Změřená kapsa nad límcem nebo pod pasem je chyba měření — bod pak
       * visel nad hlavou (Patrik, 6. 12.). Odhad mezi límcem a pasem.
       */
      if (zmereno && def.typ === "kapesnicek" && kotvyB.kravata && kotvyB.pas
        && (zmereno[1] <= kotvyB.kravata[1] || zmereno[1] >= kotvyB.pas)) {
        zmereno = [zmereno[0], kotvyB.kravata[1] + (kotvyB.pas - kotvyB.kravata[1]) * 0.3];
      }
      var bx = zmereno ? zmereno[0] : def.bod.x * (vyrez ? vyrez.sirka : 1);
      var by = zmereno ? zmereno[1] : def.bod.y * (vyrez ? vyrez.vyska : 1);
      if (vyrez) {
        var p = pohledTed || { x: 0, y: 0, w: vyrez.w, h: vyrez.h };
        bx = (bx - vyrez.x - p.x) / p.w;
        by = (by - vyrez.y - p.y) / p.h;
      }
      /* Při přiblížení je bod mimo pohled — schová se, ať neleží na kraji jinde */
      if (bx < 0.03 || bx > 0.97 || by < 0.03 || by > 0.97) {
        if (lupa.k > 1.01) continue;
      }
      b.style.left = (Math.max(0.05, Math.min(0.95, bx)) * 100) + "%";
      b.style.top = (Math.max(0.05, Math.min(0.95, by)) * 100) + "%";
      b.setAttribute("data-obsazeno", obsazeno ? "1" : "0");
      b.setAttribute("data-typ", def.typ);
      var popis = obsazeno ? nazevVrstvy(def.typ) : (def.pobidka || nazevVrstvy(def.typ));
      b.setAttribute("title", popis);
      b.setAttribute("aria-label", popis);
      misto.appendChild(b);
    }
    /* Štítky v levém rohu scény, ne plátna — u kraje okna nezakrývají rameno (Patrik, 6. 12.) */
    if (pridavky.firstChild) scenaB.appendChild(pridavky);
    rozestupBodu(misto);
  }

  /*
   * Body se nesmí překrývat. Se sakem leží bod kšand na klopě hned vedle
   * kapsy a popisky „+ Kšandy" a „+ Kapesníček" přes sebe působily
   * přeplácaně (Patrik, 6. 12.). Překrytý bod se posune pod ten první.
   */
  function rozestupBodu(misto) {
    var body = misto.querySelectorAll(".qkb-bod");
    if (body.length < 2 || !misto.getBoundingClientRect) return;
    var m = misto.getBoundingClientRect();
    if (!m.height) return;
    var seznam = [];
    for (var i = 0; i < body.length; i++) seznam.push({ el: body[i], r: body[i].getBoundingClientRect(), posun: 0 });
    seznam.sort(function (a, b) { return a.r.top - b.r.top; });
    for (var j = 1; j < seznam.length; j++) {
      for (var k = 0; k < j; k++) {
        var a = seznam[k]; var b = seznam[j];
        var aTop = a.r.top + a.posun; var bTop = b.r.top + b.posun;
        var vodorovne = a.r.left < b.r.right + 4 && b.r.left < a.r.right + 4;
        var svisle = aTop < bTop + b.r.height + 4 && bTop < aTop + a.r.height + 4;
        if (vodorovne && svisle) b.posun += (aTop + a.r.height + 6) - bTop;
      }
    }
    for (var n = 0; n < seznam.length; n++) {
      if (!seznam[n].posun) continue;
      var stred = seznam[n].r.top + seznam[n].r.height / 2 + seznam[n].posun - m.top;
      seznam[n].el.style.top = (Math.max(0.05, Math.min(0.92, stred / m.height)) * 100) + "%";
    }
  }

  function vykresliScenu() {
    var scena = okno.querySelector(".qkb-scena");
    /*
     * Patrik (21. 12.): „celé přepínání mezi vzhledy by mohlo být
     * plynulejší, bez přeskakování". Nové plátno dostane obrázek starého
     * (stejná velikost), takže scéna nezmizí ani nezmění výšku, než se
     * nový model složí — a pak se starý do nového prolne.
     */
    var stare = platno && platno.width > 1 && platno.height > 1 && scena.contains(platno) ? platno : null;
    var staryVedle = !!(stare && stare.parentNode && stare.parentNode.getAttribute("data-vedle"));
    scena.innerHTML = "";
    var misto = el("div", "qkb-platno");
    platno = document.createElement("canvas");
    platno.setAttribute("role", "img");
    platno.setAttribute("aria-label", t("kabina"));
    if (stare && staryVedle === !!zobrazene()) {
      platno.width = stare.width;
      platno.height = stare.height;
      platno.style.cssText = stare.style.cssText;
      try { platno.getContext("2d").drawImage(stare, 0, 0); } catch (e) { /* jen bez prolnutí */ }
    }
    misto.appendChild(platno);
    scena.appendChild(misto);
    if (zobrazene()) scena.setAttribute("data-vedle", "1"); else scena.removeAttribute("data-vedle");

    var lista = el("div", "qkb-scena-lista");
    /*
     * Jedno tlačítko na celou postavu, ne nastavení každé drobnosti.
     * Priorita jsou produkty: kdo si chce model upravit, najde to na
     * první pohled, a kdo ne, nemá se o co zakopnout.
     */
    /* „Oblek a postava" s ikonou ramínka — „Upravit model" nikdo nečetl jako barvu obleku (Patrik, 20. 12.) */
    var upravit = tlac("qkb-chip qkb-chip-hlavni", null, otevriPanel);
    upravit.innerHTML = '<svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">'
      + '<path d="M12 7.5a2 2 0 1 1 2-2"/><path d="M12 7.5v1.2L3.6 15a1.4 1.4 0 0 0 .9 2.5h15a1.4 1.4 0 0 0 .9-2.5L12 8.7"/></svg>';
    upravit.appendChild(document.createTextNode(t("oblekPostava")));
    upravit.setAttribute("title", t("oblekPostavaSub"));
    lista.appendChild(upravit);
    /*
     * Sako jako přepínač o dvou polohách, ne jedno tlačítko. Jedno
     * tlačítko s nápisem „Bez saka" nebylo poznat, jestli říká, jak to
     * je, nebo co se stane po kliknutí.
     */
    /*
     * Sako a vesta jako dva vypínače přímo pod modelem. Patrik (23. 11.):
     * „nevidím nikde tlačítko na zobrazení/skrytí saka, vesty". Dřív byl
     * přepínač jen u saka, a jen když pro postavu existovala vrstva —
     * jinak nebylo nic. Na e-shopu se nehotová vrstva pořád neukazuje
     * (zákazník by klikal do prázdna), v náhledu v aplikaci ale zůstane
     * vypínač vidět, zašedlý a s vysvětlením, co chybí.
     */
    var postavaS = postavaPro(vzhled());
    var vNahledu = location.protocol === "qkbnahled:";
    var vypinace = el("div", "qkb-vypinace");
    vypinace.setAttribute("role", "group");
    var pridejVypinac = function (typ, zapnuto, prepni) {
      var def = defVrstvy(typ);
      var varianta = (vzhled().kusy[typ] && vzhled().kusy[typ].varianta)
        || (def && def.varianty && def.varianty[0] ? def.varianty[0].id : "");
      var ma = postavaS && (vrstvaPro(postavaS.id, typ, varianta) || zalozniVrstva(postavaS.id, typ));
      if (!ma && !vNahledu) return;
      var b = tlac("qkb-chip qkb-vypinac", null, function () { if (ma) prepni(!zapnuto); });
      b.appendChild(el("span", "qkb-vypinac-ikona"));
      b.appendChild(document.createTextNode(t(typ)));
      b.setAttribute("aria-pressed", ma && zapnuto ? "true" : "false");
      b.setAttribute("data-typ", typ);
      if (!ma) {
        b.disabled = true;
        b.setAttribute("title", t("chybiVrstva"));
      } else if (typ === "vesta" && sRegatou(vzhled())) {
        /* S regatou vesta zůstane — vypínač ukazuje zapnuto a vysvětlí proč */
        b.setAttribute("aria-pressed", "true");
        b.disabled = true;
        b.setAttribute("title", t("regataVesta"));
      }
      vypinace.appendChild(b);
    };
    pridejVypinac("sako", sakoVidi(vzhled()), nastavSako);
    pridejVypinac("vesta", !!vzhled().kusy.vesta, nastavVestu);
    if (vypinace.firstChild) lista.appendChild(vypinace);
    scena.appendChild(lista);

    /* Lupa: plus, minus a návrat na celý model */
    var lupaLista = el("div", "qkb-lupa");
    /* Lupa s ikonou lupy — holé „+" si zákazníci pletli s „+ přidat doplněk" */
    var LUPA_SVG = '<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" stroke-linecap="round" aria-hidden="true"><circle cx="10.5" cy="10.5" r="6.5"/><path d="m20 20-4.6-4.6"/>';
    var plus = tlac("qkb-lupa-plus", null, function (e) { e.stopPropagation(); priblizNaDetail(Math.min(4, lupa.k <= 1.01 ? 2.2 : lupa.k * 1.5)); });
    plus.innerHTML = LUPA_SVG + '<path d="M10.5 8v5M8 10.5h5"/></svg>';
    plus.setAttribute("aria-label", t("priblizit"));
    plus.setAttribute("title", t("priblizit"));
    var minus = tlac("qkb-lupa-minus", null, function (e) { e.stopPropagation(); priblizNa(lupa.k / 1.5 < 1.1 ? 1 : lupa.k / 1.5); });
    minus.innerHTML = LUPA_SVG + '<path d="M8 10.5h5"/></svg>';
    minus.setAttribute("aria-label", t("oddalit"));
    minus.setAttribute("title", t("oddalit"));
    var zpet = tlac("qkb-lupa-zpet", "⤢", function (e) { e.stopPropagation(); lupa = { k: 1, x: 0.5, y: 0.5 }; prekresliLupu(); });
    zpet.setAttribute("aria-label", t("celyModel"));
    zpet.setAttribute("title", t("celyModel"));
    var velkyBtn = tlac("qkb-lupa-velky", null, function (e) { e.stopPropagation(); ukazVelky(); });
    /* Ikona jako SVG — znak „čtyř rohů" některé telefony nemají v písmu */
    velkyBtn.innerHTML = '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" '
      + 'stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5"/></svg>';
    velkyBtn.setAttribute("aria-label", t("velkyObrazek"));
    velkyBtn.setAttribute("title", t("velkyObrazek"));
    lupaLista.appendChild(plus);
    lupaLista.appendChild(minus);
    lupaLista.appendChild(zpet);
    lupaLista.appendChild(velkyBtn);
    /* Lupa u pravého kraje scény, ne hned vedle modelu (Patrik, 6. 12.) */
    scena.appendChild(lupaLista);
    napojLupu(misto);
    vykresliLupu();
    if (zobrazene()) {
      misto.setAttribute("data-vedle", "1");
      lupaLista.setAttribute("data-vedle", "1");
    }
    /* Vedle sebe: klepnutí na model vybere, koho zákazník upravuje */
    misto.addEventListener("click", function (e) {
      if (!zobrazene() || vedleTazeno || (e.target && e.target.closest && e.target.closest("button"))) return;
      var r = platno.getBoundingClientRect();
      if (!r.width) return;
      var fx = (e.clientX - r.left) / r.width;
      var nej = null;
      for (var i = 0; i < vedleMista.length; i++) {
        var d = Math.abs(vedleMista[i].x - fx);
        if (d <= vedleMista[i].sirka / 2 && (!nej || d < nej.d)) nej = { i: vedleMista[i].i, d: d };
      }
      if (nej) vyberVedle(nej.i);
    });
  }

  var posledniVesta = "";
  function nastavVestu(ano) {
    var v = vzhled();
    if (ano) {
      var def = defVrstvy("vesta");
      v.kusy.vesta = {
        varianta: (def && def.varianty && def.varianty[0] ? def.varianty[0].id : "klasicka"),
        hex: posledniVesta || (v.kusy.sako && v.kusy.sako.hex) || "#2a3142"
      };
    } else if (v.kusy.vesta) {
      posledniVesta = v.kusy.vesta.hex;
      delete v.kusy.vesta;
    }
    vykresliScenu();
    prekresli();
  }

  function nastavSako(ano) {
    var v = vzhled();
    if (ano && !v.kusy.sako) {
      var vychoziSako = (vychozi().kusy || {}).sako || { varianta: "jednoradove", hex: "#1f2d4d" };
      v.kusy.sako = { varianta: vychoziSako.varianta, hex: vychoziSako.hex };
    }
    v.sako = ano ? "vidi" : "skryto";
    vykresliScenu();
    prekresli();
  }

  /* -------------------------------------------------------- varianty */

  /*
   * Vzhledy v hlavičce, schované pod jedním tlačítkem (Patrik, 5. 12.:
   * „na mobilu by vytvořené vzhledy mohly být spíš nahoře a úsporně,
   * schované pod dropdownem"). Dřív to byla řada oválků pod modelem,
   * která na mobilu zabrala půl obrazovky a odsunula výběr doplňků.
   */
  function vykresliVarianty() {
    var misto = okno.querySelector(".qkb-vzhledy");
    if (!misto) return;
    var bylOtevren = !!misto.querySelector(".qkb-vzhled-menu");
    misto.innerHTML = "";
    /* Na telefonu s víc vzhledy dostane hlavička místo pro ně (nadpis ustoupí) */
    okno.setAttribute("data-vice", varianty.length > 1 ? "1" : "0");
    /* Dokud na modelu žádný doplněk není, je nabídka dalšího vzhledu i sdílení k ničemu */
    var prazdny = varianty.length < 2 && kNakupu().length === 0;
    okno.setAttribute("data-vzhledy", prazdny ? "0" : "1");
    if (prazdny) return;
    var jmeno = nazevVzhledu;
    var tlacitko = tlac("qkb-vzhled-tlac", null, function (e) {
      e.stopPropagation();
      var menu = misto.querySelector(".qkb-vzhled-menu");
      if (menu) { menu.parentNode.removeChild(menu); tlacitko.setAttribute("aria-expanded", "false"); return; }
      ukazMenu();
    });
    tlacitko.appendChild(el("span", "qkb-vzhled-jmeno", jmeno(kde)));
    if (varianty.length > 1) tlacitko.appendChild(el("span", "qkb-vzhled-pocet", (kde + 1) + "/" + varianty.length));
    tlacitko.setAttribute("aria-haspopup", "true");
    tlacitko.setAttribute("aria-expanded", "false");
    tlacitko.setAttribute("title", t("vzhledMenu"));
    misto.appendChild(tlacitko);
    /* Pojmenovat rovnou, bez otvírání nabídky (Patrik, 21. 12.) */
    var tuzka = tlac("qkb-vzhled-tuzka", null, function (e) { e.stopPropagation(); zavriMenuVzhledu(); prejmenujVzhled(kde); });
    tuzka.innerHTML = IKONA_TUZKA_VETSI;
    tuzka.setAttribute("title", t("pojmenovat"));
    tuzka.setAttribute("aria-label", t("pojmenovatTento", { n: jmeno(kde) }));
    misto.appendChild(tuzka);
    /*
     * Jeden model, nebo všechny vedle sebe — jedno tlačítko, které říká,
     * co udělá (Patrik, 21. 12.: „když zobrazuje jednoho, šel by vidět
     * popis k zobrazení všech a naopak — šetří místo a je jednoznačné").
     */
    if (varianty.length > 1) {
      var naVedle = !vedleSebe;
      var pohled = tlac("qkb-pohled", null, function (e) { e.stopPropagation(); prepniVedle(naVedle); });
      pohled.innerHTML = naVedle ? IKONA_VICE : IKONA_JEDEN;
      /* Na úzkém telefonu kratší popis — jméno vzhledu se pak nemusí zkracovat na dvě písmena */
      pohled.appendChild(el("span", "qkb-pohled-dlouhy", naVedle ? t("vsichni") : t("jedenModel")));
      pohled.appendChild(el("span", "qkb-pohled-kratky", naVedle ? t("vsichni") : t("jeden")));
      pohled.setAttribute("title", naVedle ? t("vedleSebeTip") : t("jedenModel"));
      pohled.setAttribute("aria-label", naVedle ? t("vedleSebeTip") : t("jedenModel"));
      misto.appendChild(pohled);
    }

    function ukazMenu() {
      var menu = el("div", "qkb-vzhled-menu");
      menu.setAttribute("role", "menu");
      menu.appendChild(el("div", "qkb-vzhled-menu-nadpis", t("vzhledMenu")));
      /*
       * Seznam se posouvá, nadpis a „Nový vzhled" zůstanou. Patrik
       * (22. 12.): „když jich je moc, nejde scrollovat a ty spodní jsou
       * schované" — nabídka přetekla z okna kabiny.
       */
      var seznamM = el("div", "qkb-vzhled-seznam");
      menu.appendChild(seznamM);
      for (var i = 0; i < varianty.length; i++) {
        var radekM = el("div", "qkb-vzhled-radek");
        var polozka = tlac("qkb-vzhled-polozka", jmeno(i), (function (index) {
          return function () { zavriMenuVzhledu(); prepniNaVzhled(index); };
        })(i));
        polozka.setAttribute("role", "menuitemradio");
        polozka.setAttribute("aria-checked", i === kde ? "true" : "false");
        radekM.appendChild(polozka);
        var prejm = tlac("qkb-vzhled-prejmenovat", null, (function (index) {
          return function (e) { e.stopPropagation(); zavriMenuVzhledu(); prejmenujVzhled(index); };
        })(i));
        prejm.innerHTML = IKONA_TUZKA;
        prejm.setAttribute("aria-label", t("pojmenovatTento", { n: jmeno(i) }));
        prejm.setAttribute("title", t("pojmenovat"));
        radekM.appendChild(prejm);
        /* Koš u každého vzhledu — smaže se i jiný než právě vybraný */
        if (varianty.length > 1) {
          var pryc = tlac("qkb-vzhled-prejmenovat qkb-vzhled-kos", null, (function (index) {
            return function (e) { e.stopPropagation(); zavriMenuVzhledu(); smazVzhled(index); };
          })(i));
          pryc.innerHTML = IKONA_KOS;
          pryc.setAttribute("aria-label", t("smazatTento", { n: jmeno(i) }));
          pryc.setAttribute("title", t("smazatTl"));
          radekM.appendChild(pryc);
        }
        seznamM.appendChild(radekM);
      }
      menu.appendChild(tlac("qkb-vzhled-polozka qkb-vzhled-novy", "+ " + t("novyVzhled"), function () {
        var kopie = JSON.parse(JSON.stringify(vzhled()));
        /* Kopie má výchozí jméno podle pořadí; vlastní jméno si dá zákazník */
        kopie.nazev = "";
        /* Kopie je jiná varianta k porovnání, ne druhý člen rodiny */
        kopie.spolu = "";
        varianty.push(kopie);
        zavriMenuVzhledu();
        prepniNaVzhled(varianty.length - 1);
      }));
      misto.appendChild(menu);
      tlacitko.setAttribute("aria-expanded", "true");
      /* Nabídka se vejde do okna kabiny (i do obrazovky); vybraný vzhled je vidět */
      var dno = Math.min(okno.getBoundingClientRect().bottom, window.innerHeight || 1e9);
      var vrch = menu.getBoundingClientRect().top;
      menu.style.maxHeight = Math.max(170, Math.round(dno - vrch - 12)) + "px";
      var vybrany = seznamM.children[kde];
      if (vybrany && seznamM.scrollHeight > seznamM.clientHeight) {
        var rs = seznamM.getBoundingClientRect();
        var rv = vybrany.getBoundingClientRect();
        seznamM.scrollTop += rv.top - rs.top - (rs.height - rv.height) / 2;
      }
    }
    if (bylOtevren) ukazMenu();
  }

  function zavriMenuVzhledu() {
    if (!okno) return;
    var m = okno.querySelector(".qkb-vzhled-menu");
    if (m && m.parentNode) m.parentNode.removeChild(m);
    var tl = okno.querySelector(".qkb-vzhled-tlac");
    if (tl) tl.setAttribute("aria-expanded", "false");
  }

  /* Přepnutí na jiný vzhled plynule: starý obrázek zůstane, dokud není nový (bez probliknutí a skoku) */
  function prepniNaVzhled(i) {
    if (!varianty[i]) return;
    kde = i;
    plynule = true;
    vykresliScenu();
    prekresli();
  }

  /*
   * Smazání vzhledu odkudkoli — z nabídky i pod modelem vedle sebe, bez
   * přepínání na něj (Patrik, 21. 12.). Vzhled s doplňky se smaže až po
   * potvrzení; prázdný hned.
   */
  function smazVzhled(i) {
    var v = varianty[i];
    if (!v || varianty.length < 2) return;
    var proved = function () {
      var aktualni = varianty[kde];
      varianty.splice(i, 1);
      var nove = varianty.indexOf(aktualni);
      kde = nove >= 0 ? nove : Math.max(0, Math.min(varianty.length - 1, i - 1));
      if (varianty.length < 2) vedleSebe = false;
      vedleCache.klic = "";
      plynule = true;
      vykresliScenu();
      prekresli();
    };
    if (!kNakupu([v]).length) { proved(); return; }
    zeptejSe(t("smazatDotaz", { n: nazevVzhledu(i) }), t("smazatText"), [
      { text: t("smazatTl"), hlavni: true, akce: proved },
      { text: t("ponechat"), akce: function () { /* nic */ } }
    ]);
  }

  /* Klik kamkoli jinam menu vzhledů zavře */
  document.addEventListener("click", function (e) {
    if (!okno) return;
    var vm = okno.querySelector(".qkb-vedle-menu");
    if (vm && !vm.contains(e.target)) vm.parentNode.removeChild(vm);
    var menu = okno.querySelector(".qkb-vzhled-menu");
    if (menu && !menu.contains(e.target)) {
      menu.parentNode.removeChild(menu);
      var tl = okno.querySelector(".qkb-vzhled-tlac");
      if (tl) tl.setAttribute("aria-expanded", "false");
    }
  });

  /* ------------------------------------------------------- kusy */

  function pocetKusu(kus) {
    return kus.pocet == null ? 1 : Math.max(0, Math.round(kus.pocet));
  }

  var IKONA_KOS = '<svg viewBox="0 0 24 24" width="17" height="17" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">'
    + '<path d="M4 7h16M10 11v6M14 11v6M6 7l1 12.2A2 2 0 0 0 9 21h6a2 2 0 0 0 2-1.8L18 7M9 7V4.8A.8.8 0 0 1 9.8 4h4.4a.8.8 0 0 1 .8.8V7"/></svg>';

  function radekKusu(typ, kus) {
    var p = produkt(kus.produkt);
    var radek = el("div", "qkb-kus");
    var pocet = pocetKusu(kus);
    if (pocet === 0) radek.setAttribute("data-nic", "1");
    radek.setAttribute("data-typ", typ);

    /* Obrázek s lupou otevře náhled produktu (fotky, dostupnost) */
    if (p) radek.appendChild(obrazekKusu(p, function () { otevriDetail(p); }));
    else radek.appendChild(el("div", "qkb-bezobrazku"));

    var telo = el("div", "qkb-kus-telo");
    var prvni = el("div", "qkb-kus-hlava");
    prvni.appendChild(el("div", "qkb-kus-nazev", (p && p.nazev) || nazevVrstvy(typ)));
    /*
     * Červený koš, ne křížek (Patrik, 21. 12.: „křížek je matoucí, myslel
     * jsem, že tím jen schovám detail produktu"). Detail se zavře
     * klepnutím na dlaždici.
     */
    var pryc = tlac("qkb-kus-pryc", null, function () {
      var vz = vzhled();
      delete vz.kusy[typ];
      odeberSadu(vz, kus.produkt);
      if (vz.spolu && String(kus.produkt).split("~")[0] === vz.spolu) vz.spolu = "";
      /* Na uvolněné místo se vrátí odložené kusy (vlastní i ze sady) */
      var sk = vz.skryte || {};
      for (var typS in sk) if (Object.prototype.hasOwnProperty.call(sk, typS) && sk[typS] && !vz.kusy[typS]) prohod(vz, typS);
      vykresliScenu();
      prekresli();
    });
    pryc.innerHTML = IKONA_KOS;
    pryc.setAttribute("aria-label", t("odebrat"));
    pryc.setAttribute("title", t("odebrat"));
    prvni.appendChild(pryc);
    telo.appendChild(prvni);
    /*
     * Jen cena — druh („Kšandy + Motýlek (sada)") říká název sám
     * (Patrik, 21. 12.: „popis sady je v celku zbytečný").
     */
    telo.appendChild(el("div", "qkb-sub qkb-kus-cena", p ? p.cena : nazevDruhu(typ, kus)));

    var ovladani = el("div", "qkb-kus-radek");
    var krok = el("div", "qkb-pocet");
    krok.appendChild(tlac("", "−", function () {
      kus.pocet = Math.max(0, pocetKusu(kus) - 1);
      prekresli();
    }));
    krok.appendChild(el("span", null, String(pocet)));
    krok.appendChild(tlac("", "+", function () {
      kus.pocet = Math.min(99, pocetKusu(kus) + 1);
      prekresli();
    }));
    krok.setAttribute("aria-label", t("pocet"));
    ovladani.appendChild(krok);

    if (p && p.velikostiSeznam && p.velikostiSeznam.length > 1) {
      var vyber = document.createElement("select");
      vyber.setAttribute("aria-label", t("velikost"));
      var rada = radaVelikosti(p, vzhled());
      /*
       * Velikost podle modelu, dokud ji zákazník sám nezměnil. Patrik
       * (20. 12.): „u kojence by měla automaticky být verze 48 cm" — kšandy
       * přidané na dítě si po přepnutí na kojence nechávaly 80 cm.
       */
      if (rada && rada.kod && (!kus.velikost || !kus.velikostRucne)) kus.velikost = rada.kod;
      var serazene = seradVelikosti(p.velikostiSeznam);
      var popisy = [];
      for (var i = 0; i < serazene.length; i++) {
        var vel = serazene[i];
        var o = document.createElement("option");
        o.value = vel.kod;
        var navic = vel.skladem ? "" : " (" + t("neniSkladem") + ")";
        popisy.push({ o: o, kratky: kratkaVelikost(vel.popis) + navic, dlouhy: vel.popis + navic });
        o.textContent = kratkaVelikost(vel.popis) + navic;
        if (vel.kod === kus.velikost) { o.selected = true; vyber.setAttribute("title", vel.popis); }
        vyber.appendChild(o);
      }
      /* Rozbalený seznam s celým popisem, zavřený jen s délkou */
      var popisuj = function (dlouze) { for (var j = 0; j < popisy.length; j++) popisy[j].o.textContent = dlouze ? popisy[j].dlouhy : popisy[j].kratky; };
      vyber.addEventListener("mousedown", function () { popisuj(true); });
      vyber.addEventListener("focus", function () { popisuj(true); });
      vyber.addEventListener("blur", function () { popisuj(false); });
      vyber.addEventListener("change", function () {
        kus.velikost = this.value;
        kus.velikostRucne = true;
        popisuj(false);
        for (var j = 0; j < popisy.length; j++) if (popisy[j].o.value === this.value) vyber.setAttribute("title", popisy[j].dlouhy);
        ulozStav();
      });
      ovladani.appendChild(vyber);
    }

    ovladani.appendChild(tlac("qkb-odkaz", t("vymenit"), function () {
      otevriVyber(typ, rodina(typ, kus.varianta));
    }));
    telo.appendChild(ovladani);

    /* Rada s velikostí — hlavně u dětských kšand, kde na ní stojí nákup */
    if (p && p.velikostiSeznam && p.velikostiSeznam.length > 1 && !velikostiSePopisuji(p.velikostiSeznam)) {
      var r = radaVelikosti(p, vzhled());
      /* Jistá rada je vybraná velikost sama — pod kartou jen ta nejistá */
      if (r && r.text && !r.jiste) {
        var radaEl = el("div", "qkb-rada");
        radaEl.appendChild(el("b", null, r.jiste ? "✓ " : "≈ "));
        radaEl.appendChild(document.createTextNode(r.text + " "));
        if (!r.jiste) {
          var kontakt = nastaveni().kontakt || {};
          if (kontakt.mail) {
            var a = document.createElement("a");
            a.href = "mailto:" + kontakt.mail + "?subject=" + encodeURIComponent(t("velikost") + " — " + p.nazev);
            a.textContent = t("napsat");
            radaEl.appendChild(a);
          } else if (kontakt.telefon) {
            radaEl.appendChild(document.createTextNode(kontakt.telefon));
          }
        }
        telo.appendChild(radaEl);
      }
    }

    radek.appendChild(telo);
    return radek;
  }

  /*
   * Dvě zobrazení toho, co je na modelu (Patrik, 21. 12.: „zákazník by si
   * mohl přepínat mezi současným a úspornějším dlaždicovým, kde by viděl
   * hlavně miniaturu produktu a počty; další volby by se zobrazily
   * jinak"). Seznam = karty s ovládáním. Dlaždice = miniatury s počtem
   * a velikostí; klepnutí rozbalí pod nimi kartu toho kusu. Bez volby
   * zákazníka: na telefonu od tří kusů dlaždice, jinak seznam.
   */
  var ZOBRAZENI_KLIC = "quentino-kabina-zobrazeni";
  var upravovanaDlazdice = "";
  function zvoleneZobrazeni() {
    try { var z = localStorage.getItem(ZOBRAZENI_KLIC); if (z === "seznam" || z === "dlazdice") return z; } catch (e) { /* nic */ }
    return "";
  }
  function kusyDlazdicemi(pocet) {
    var z = zvoleneZobrazeni();
    return z ? z === "dlazdice" : jeMobil() && pocet >= 3;
  }
  var IKONA_SEZNAM = '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" aria-hidden="true"><rect x="3.5" y="4.5" width="5" height="5" rx="1.2"/><rect x="3.5" y="14.5" width="5" height="5" rx="1.2"/><path d="M12 6h9M12 9h6M12 16h9M12 19h6"/></svg>';
  var IKONA_DLAZDICE = '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true"><rect x="3.5" y="3.5" width="7" height="7" rx="1.5"/><rect x="13.5" y="3.5" width="7" height="7" rx="1.5"/><rect x="3.5" y="13.5" width="7" height="7" rx="1.5"/><rect x="13.5" y="13.5" width="7" height="7" rx="1.5"/></svg>';
  function prepinacZobrazeni(dlazdice) {
    var obal = el("div", "qkb-zobrazeni");
    obal.setAttribute("role", "group");
    var volba = function (id, ikona, popis, zapnuto) {
      var b = tlac("qkb-zobrazeni-volba", null, function () {
        try { localStorage.setItem(ZOBRAZENI_KLIC, id); } catch (e) { /* jen pro tuhle návštěvu */ }
        upravovanaDlazdice = "";
        vykresliKusy();
      });
      b.innerHTML = ikona;
      b.setAttribute("aria-pressed", zapnuto ? "true" : "false");
      b.setAttribute("aria-label", popis);
      b.setAttribute("title", popis);
      obal.appendChild(b);
    };
    volba("seznam", IKONA_SEZNAM, t("zobrSeznam"), !dlazdice);
    volba("dlazdice", IKONA_DLAZDICE, t("zobrDlazdice"), dlazdice);
    return obal;
  }
  function dlazdiceKusu(typy) {
    var obal = el("div", "qkb-dlazdice-obal");
    var mriz = el("div", "qkb-dlazdice");
    if (upravovanaDlazdice && typy.indexOf(upravovanaDlazdice) < 0) upravovanaDlazdice = "";
    for (var i = 0; i < typy.length; i++) {
      (function (typ) {
        var kus = vzhled().kusy[typ];
        var p = produkt(kus.produkt);
        var pocet = pocetKusu(kus);
        var d = tlac("qkb-dlazdice-kus", null, function () {
          upravovanaDlazdice = upravovanaDlazdice === typ ? "" : typ;
          vykresliKusy();
        });
        d.setAttribute("data-typ", typ);
        d.setAttribute("aria-pressed", upravovanaDlazdice === typ ? "true" : "false");
        d.setAttribute("aria-label", t("upravitKus") + ": " + ((p && p.nazev) || nazevVrstvy(typ)));
        d.setAttribute("title", (p && p.nazev) || nazevVrstvy(typ));
        if (pocet === 0) d.setAttribute("data-nic", "1");
        if (p && p.obrazek) {
          var img = document.createElement("img");
          img.src = p.obrazek; img.alt = ""; img.loading = "lazy";
          d.appendChild(img);
        } else d.appendChild(el("span", "qkb-bezobrazku"));
        d.appendChild(el("span", "qkb-dlazdice-druh", nazevDruhu(typ, kus)));
        d.appendChild(el("span", "qkb-dlazdice-cena", p ? p.cena : ""));
        if (pocet !== 1) d.appendChild(el("span", "qkb-dlazdice-pocet", "×" + pocet));
        if (p && p.velikostiSeznam && p.velikostiSeznam.length > 1 && kus.velikost) {
          for (var j = 0; j < p.velikostiSeznam.length; j++) {
            if (p.velikostiSeznam[j].kod === kus.velikost) d.appendChild(el("span", "qkb-dlazdice-velikost", kratkaVelikost(p.velikostiSeznam[j].popis)));
          }
        }
        mriz.appendChild(d);
      })(typy[i]);
    }
    var plus = tlac("qkb-dlazdice-kus qkb-dlazdice-pridat", null, function () { otevriVyber(""); });
    plus.appendChild(el("span", "qkb-dlazdice-plus", "＋"));
    plus.appendChild(el("span", "qkb-dlazdice-druh", t("pridat")));
    plus.setAttribute("aria-label", t("pridatDalsi"));
    mriz.appendChild(plus);
    obal.appendChild(mriz);
    if (upravovanaDlazdice) {
      var detail = radekKusu(upravovanaDlazdice, vzhled().kusy[upravovanaDlazdice]);
      detail.className += " qkb-kus-detail";
      obal.appendChild(detail);
    }
    return obal;
  }

  function vykresliKusy() {
    var blok = okno.querySelector(".qkb-kusy");
    blok.innerHTML = "";
    var poradi = katalog().poradi || [];
    var naModelu = [];
    for (var i = 0; i < poradi.length; i++) {
      var typ = poradi[i];
      var def = defVrstvy(typ);
      if (!def || !def.zbozi) continue;
      var kus = vzhled().kusy[typ];
      if (!kus || !kus.produkt || jeDilSady(kus)) continue;
      naModelu.push(typ);
    }
    var sk = vzhled().skryte || {};
    var schovane = [];
    for (var j = 0; j < poradi.length; j++) if (sk[poradi[j]] && sk[poradi[j]].produkt) schovane.push(poradi[j]);

    /*
     * Nadpis s „Začít znovu" vpravo. Dřív bylo „Začít znovu" samotné
     * tlačítko pod seznamem a působilo jako nedodělek (Patrik, 5. 12.).
     * Křížek dřív zavřel kabinu i se vším — teď jen zavře a vzhled zůstane.
     */
    var hlava = el("div", "qkb-kusy-hlava");
    /* Vedle sebe: komu patří seznam (tomu, kdo je pod modelem vybraný) */
    hlava.appendChild(el("h3", null, zobrazene() ? t("kusy") + " · " + nazevVzhledu(kde) : t("kusy")));
    var dlazdice = naModelu.length > 0 && kusyDlazdicemi(naModelu.length);
    if (naModelu.length) hlava.appendChild(prepinacZobrazeni(dlazdice));
    if (naModelu.length || schovane.length) {
      hlava.appendChild(tlac("qkb-tichy", t("zacitZnovu"), function () {
        var kusy = vzhled().kusy;
        for (var typ2 in kusy) {
          if (!Object.prototype.hasOwnProperty.call(kusy, typ2)) continue;
          var d = defVrstvy(typ2);
          if (d && d.zbozi) delete kusy[typ2];
        }
        vzhled().skryte = {};
        vzhled().extra = {};
        vykresliScenu();
        prekresli();
      }));
    }
    blok.appendChild(hlava);
    if (dlazdice) {
      blok.appendChild(dlazdiceKusu(naModelu));
    } else {
      for (var k = 0; k < naModelu.length; k++) blok.appendChild(radekKusu(naModelu[k], vzhled().kusy[naModelu[k]]));
    }
    if (!naModelu.length) blok.appendChild(el("div", "qkb-sub qkb-nic", t("nic")));
    seznamExtra(blok);

    /* Hlavní cesta k dalšímu doplňku: jedno velké tlačítko (na mobilu otevře výběr); v dlaždicích je to dlaždice ＋ */
    if (!dlazdice) blok.appendChild(tlac("qkb-pridat", "＋ " + t(naModelu.length ? "pridatDalsi" : "pridatDoplnek"), function () { otevriVyber(""); }));
    /* E-mail jako nenápadný odkaz s ikonou — dřív velká šedá karta přes celou šířku (Patrik, 21. 12.) */
    if (emailZapnuty() && naModelu.length) {
      var posl = tlac("qkb-poslat-email", null, function () { otevriEmail(false); });
      var ikona = el("span", "qkb-poslat-ikona");
      ikona.innerHTML = '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.8" '
        + 'stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="3" y="5.5" width="18" height="13" rx="2.5"/>'
        + '<path d="m4 7.5 7.1 5.2a1.6 1.6 0 0 0 1.8 0L20 7.5"/></svg>';
      posl.appendChild(ikona);
      posl.appendChild(el("span", "qkb-poslat-text", t("emailTlacitko")));
      posl.setAttribute("title", t("emailTlacitkoSub"));
      blok.appendChild(posl);
    }

    /*
     * Odložené: druhý kus stejného druhu. Karta jako ostatní, jen tlumená;
     * „Vrátit na model" a „Koupit taky" místo počítadla, kterému nebylo
     * rozumět (Patrik, 5. 12.).
     */
    if (schovane.length) {
      var od = el("div", "qkb-odlozene");
      var odH = el("div", "qkb-odlozene-hlava");
      odH.appendChild(el("h4", "qkb-schovane-nadpis", t("schovane")));
      odH.appendChild(el("span", "qkb-sub", t("odlozeneRada")));
      od.appendChild(odH);
      for (var js = 0; js < schovane.length; js++) {
        (function (typS) {
          var h = sk[typS];
          var hp = produkt(String(h.produkt).split("~")[0]);
          var r = el("div", "qkb-kus qkb-kus-schovany");
          r.setAttribute("data-typ", typS);
          if (hp && hp.obrazek) { var im = document.createElement("img"); im.src = hp.obrazek; im.alt = ""; im.loading = "lazy"; r.appendChild(im); }
          else r.appendChild(el("div", "qkb-bezobrazku"));
          var tl = el("div", "qkb-kus-telo");
          var hl = el("div", "qkb-kus-hlava");
          hl.appendChild(el("div", "qkb-kus-nazev", nazevKusu(h, typS)));
          var x = tlac("qkb-kus-pryc", null, function () {
            var vz = vzhled();
            delete vz.skryte[typS];
            if (!jeDilSady(h)) odeberSadu(vz, h.produkt);
            vykresliScenu(); prekresli();
          });
          x.innerHTML = IKONA_KOS;
          x.setAttribute("aria-label", t("odebrat"));
          x.setAttribute("title", t("odebrat"));
          hl.appendChild(x);
          tl.appendChild(hl);
          tl.appendChild(el("div", "qkb-sub", nazevVrstvy(typS) + (hp && hp.cena && !jeDilSady(h) ? " · " + hp.cena : "")));
          var ov = el("div", "qkb-kus-radek");
          ov.appendChild(tlac("qkb-odkaz qkb-odkaz-hlavni", t("vratitNaModel"), function () { prohod(vzhled(), typS); vykresliScenu(); prekresli(); }));
          if (!jeDilSady(h)) {
            if (pocetKusu(h) > 0) {
              var krok = el("div", "qkb-pocet");
              krok.appendChild(tlac("", "−", function () { h.pocet = Math.max(0, pocetKusu(h) - 1); prekresli(); }));
              krok.appendChild(el("span", null, String(pocetKusu(h))));
              krok.appendChild(tlac("", "+", function () { h.pocet = Math.min(99, pocetKusu(h) + 1); prekresli(); }));
              krok.setAttribute("aria-label", t("pocet"));
              ov.appendChild(krok);
            } else {
              ov.appendChild(tlac("qkb-odkaz", "＋ " + t("koupitTaky"), function () { h.pocet = 1; prekresli(); }));
            }
          }
          tl.appendChild(ov);
          r.appendChild(tl);
          od.appendChild(r);
        })(schovane[js]);
      }
      blok.appendChild(od);
    }
  }

  /* --------------------------------------------------- doporučení */

  function kartaProduktu(p, kliknuti) {
    var obal = el("div", "qkb-karta-obal");
    var k = tlac("qkb-karta", null, kliknuti);
    obal.appendChild(k);
    if (p.obrazek) {
      var img = document.createElement("img");
      img.src = p.obrazek;
      img.alt = "";
      img.loading = "lazy";
      k.appendChild(img);
    } else {
      /* Prázdné src je v prohlížeči rozbitý obrázek, ne nic */
      k.appendChild(el("div", "qkb-bezobrazku"));
    }
    k.appendChild(el("b", null, p.nazev));
    k.appendChild(el("i", null, p.cena));
    k.setAttribute("title", p.nazev);
    /* Co už na modelu je, má být v nabídce poznat — jinak se kliká naslepo */
    var naModelu = p.extra ? null : vzhled().kusy[p.typ];
    if (naModelu && naModelu.produkt === p.kod) {
      k.className += " qkb-karta-na";
      k.setAttribute("aria-pressed", "true");
      k.appendChild(el("span", "qkb-stitek", "✓ " + t("naModelu")));
    }
    /* Lupa: náhled produktu (fotky, dostupnost, počet) — vyzkoušet je klepnutí na kartu */
    if (!p.extra) {
      var lupa = tlac("qkb-karta-lupa", null, function (e) { if (e && e.stopPropagation) e.stopPropagation(); otevriDetail(p); });
      lupa.innerHTML = IKONA_LUPA;
      lupa.setAttribute("aria-label", t("detailLupa") + ": " + p.nazev);
      lupa.setAttribute("title", t("detailLupa"));
      obal.appendChild(lupa);
    }
    return obal;
  }

  /** Souvisejíci produkty ze stránky, kde zákazník klikl. */
  var SOUVISEJICI = [];

  function vykresliRady() {
    var blok = okno.querySelector(".qkb-rady");
    blok.innerHTML = "";
    var nabidka = doporuceni(vzhled(), 12);
    if (nabidka.length === 0) return;
    blok.appendChild(el("h3", null, t("doporucujeme")));
    var pas = el("div", "qkb-pas");
    /* Proč se kus nabízí — řádek nad názvem (štítek přes obrázek by se pral s lupou) */
    var duvody = { latka: ["latka", "stejnaLatka"], barva: ["barva", "duvodBarva"], set: ["set", "duvodSet"], klasika: ["barva", "duvodKlasika"] };
    for (var i = 0; i < nabidka.length; i++) {
      var k = kartaProduktu(nabidka[i].produkt, (function (kus) {
        return function () { nasad(kus); };
      })(nabidka[i].produkt));
      var du = duvody[nabidka[i].duvod];
      var karta = k.querySelector(".qkb-karta");
      if (du && karta) karta.insertBefore(el("span", "qkb-karta-duvod", t(du[1])), karta.querySelector("b"));
      if (du && karta) karta.setAttribute("data-duvod", du[0]);
      pas.appendChild(k);
    }
    blok.appendChild(pas);
  }


  /* ------------------------------------------- doplňky mimo model */

  /*
   * Doplňky, které na modelu vidět nejsou, ale k outfitu se prodávají —
   * manžetové knoflíčky, stuha pro partnerku, ozdoba do klopy, ponožky
   * (Patrik, 21. 12.). Co se hodí, kabina pozná třemi způsoby:
   *  - stejná látka (kód řady a slova názvu: motýlek PMBA06 ↔ knoflíčky
   *    MZKBA06 ↔ stuha STHBA06) — nejsilnější,
   *  - svatební kolekce e-shopu („Smaragdová elegance svatby"),
   *  - barva z názvu blízko barvě toho, co je na modelu.
   * Bez žádné shody se nic nenabízí — náhodné ponožky by byly šum.
   * Manžetové knoflíčky, ponožky a ozdoby do klopy jen k dospělému,
   * stuha (pro ni) ke komukoli.
   */
  function naModeluProdukty(v) {
    var out = [];
    for (var typ in v.kusy) {
      if (!Object.prototype.hasOwnProperty.call(v.kusy, typ)) continue;
      var d = defVrstvy(typ);
      if (!d || !d.zbozi || !v.kusy[typ] || !v.kusy[typ].produkt) continue;
      var pm = produkt(String(v.kusy[typ].produkt).split("~")[0]);
      if (pm && out.indexOf(pm) < 0) out.push(pm);
    }
    return out;
  }
  function spolecnaKolekce(a, b) {
    if (!a || !b || !a.length || !b.length) return false;
    for (var i = 0; i < a.length; i++) if (b.indexOf(a[i]) >= 0) return true;
    return false;
  }
  function extraKeVzhledu(v) {
    var kx = kontextModelu(v);
    var naModelu = kx.naModelu;
    if (!naModelu.length) return [];
    var vse = extraVse();
    var out = [];
    for (var i = 0; i < vse.length; i++) {
      var e = vse[i];
      if (v.extra && v.extra[e.kod]) continue;
      if (e.druh !== "stuha" && v.vek !== "dospely") continue;
      var skore = 0;
      var latka = false;
      var souvisi = !!kx.souvisi[e.kod];
      if (souvisi) skore += 4;
      for (var n = 0; n < kx.porovnat.length; n++) if (stejnaLatka(e, kx.porovnat[n])) latka = true;
      if (latka) skore += 6;
      for (var m = 0; m < naModelu.length; m++) if (spolecnaKolekce(e.ko, naModelu[m].ko)) { skore += 4; break; }
      /* Barva podle stylingu (tón v tónu, příbuzná) — tmavá nebo neutrální „ladí" se vším, to nestačí */
      var lad = e.hex ? ladeniKusu({ hex: e.hex }, kx.barvy, kx.hlavni) : 0;
      if (lad >= 3) skore += 2; else if (lad >= 2) skore += 1;
      /*
       * Ponožky s pivem nebo vánočními soby se ke svatebnímu obleku
       * nenabízejí, jen když k výrobku patří (stejná látka, e-shop je
       * k němu přiřadil). Motiv se pozná podle slova velkými písmeny.
       */
      if (!latka && !souvisi && (/(^|\s)[A-ZÁČĎÉĚÍŇÓŘŠŤÚŮÝŽ]{3,}(\s|$)/.test(e.nazev || "") || /vánoč|vanoc|christmas/i.test(e.nazev || ""))) continue;
      if (skore >= 2) out.push({ produkt: e, skore: skore, latka: latka, extra: true });
    }
    out.sort(function (a, b) { return (b.skore - a.skore) || (a.produkt.cenaCislo - b.produkt.cenaCislo); });
    /* Pestře: nejvýš dva stejného druhu, ať to nejsou samé ponožky */
    var podruhu = {};
    return out.filter(function (k) {
      podruhu[k.produkt.druh] = (podruhu[k.produkt.druh] || 0) + 1;
      return podruhu[k.produkt.druh] <= 2;
    }).slice(0, 6);
  }
  function nazevDruhuExtra(druh) {
    return t({ manzetove: "extraManzetove", stuha: "extraStuha", klopa: "extraKlopa", ponozky: "extraPonozky" }[druh] || "extraNavic");
  }
  function pridejExtra(e, pocet) {
    var v = vzhled();
    v.extra = v.extra || {};
    v.extra[e.kod] = Math.max(1, Math.min(99, (v.extra[e.kod] || 0) + (pocet || 1)));
    prekresli();
    hlaska(t("extraPridano", { n: e.nazev }));
  }
  function odeberExtra(kod) {
    var v = vzhled();
    if (v.extra) delete v.extra[kod];
    prekresli();
  }

  function vykresliExtra() {
    var blok = okno.querySelector(".qkb-extra");
    if (!blok) return;
    blok.innerHTML = "";
    var nabidka = extraKeVzhledu(vzhled());
    if (!nabidka.length) { blok.style.display = "none"; return; }
    blok.style.display = "";
    blok.appendChild(el("h3", null, t("extraNadpis")));
    blok.appendChild(el("div", "qkb-sub qkb-extra-popis", t("extraPopis")));
    var pas = el("div", "qkb-pas");
    for (var i = 0; i < nabidka.length; i++) {
      (function (k) {
        var obal = kartaProduktu(k.produkt, function () { otevriDetail(k.produkt); });
        var karta = obal.querySelector(".qkb-karta");
        karta.insertBefore(el("span", "qkb-karta-druh", nazevDruhuExtra(k.produkt.druh)), karta.querySelector("b"));
        if (k.latka) karta.appendChild(el("span", "qkb-stitek qkb-stitek-latka", t("stejnaLatka")));
        var plus = tlac("qkb-karta-plus", "＋", function () { pridejExtra(k.produkt); });
        plus.setAttribute("aria-label", t("detailPridat") + ": " + k.produkt.nazev);
        plus.setAttribute("title", t("detailPridat"));
        obal.appendChild(plus);
        pas.appendChild(obal);
      })(nabidka[i]);
    }
    blok.appendChild(pas);
  }

  /** Doplňky mimo model ve vzhledu — pod tím, co je na modelu, s počtem a košem. */
  function seznamExtra(blok) {
    var ex = vzhled().extra || {};
    var kody = [];
    for (var kod in ex) if (Object.prototype.hasOwnProperty.call(ex, kod) && ex[kod] > 0 && extraKod(kod)) kody.push(kod);
    if (!kody.length) return;
    var obal = el("div", "qkb-navic");
    obal.appendChild(el("h4", "qkb-schovane-nadpis", t("extraNavic")));
    for (var i = 0; i < kody.length; i++) {
      (function (kod) {
        var e = extraKod(kod);
        var r = el("div", "qkb-kus qkb-kus-navic");
        r.setAttribute("data-extra", kod);
        r.appendChild(obrazekKusu(e, function () { otevriDetail(e); }));
        var tl = el("div", "qkb-kus-telo");
        var hl = el("div", "qkb-kus-hlava");
        hl.appendChild(el("div", "qkb-kus-nazev", e.nazev));
        var x = tlac("qkb-kus-pryc", null, function () { odeberExtra(kod); });
        x.innerHTML = IKONA_KOS;
        x.setAttribute("aria-label", t("odebrat"));
        x.setAttribute("title", t("odebrat"));
        hl.appendChild(x);
        tl.appendChild(hl);
        tl.appendChild(el("div", "qkb-sub", nazevDruhuExtra(e.druh) + " · " + e.cena));
        var ov = el("div", "qkb-kus-radek");
        ov.appendChild(pocitadlo(function () { return vzhled().extra[kod] || 1; }, function (n) {
          if (n <= 0) { odeberExtra(kod); return; }
          vzhled().extra[kod] = n; prekresli();
        }, 1));
        tl.appendChild(ov);
        r.appendChild(tl);
        obal.appendChild(r);
      })(kody[i]);
    }
    blok.appendChild(obal);
  }

  /** Počítadlo − n +; min = nejmenší počet, pod který „−" nejde (0 = jde vypnout). */
  function pocitadlo(kolik, nastav, min) {
    var krok = el("div", "qkb-pocet");
    krok.appendChild(tlac("", "−", function () { nastav(Math.max(min, kolik() - 1)); }));
    krok.appendChild(el("span", null, String(kolik())));
    krok.appendChild(tlac("", "+", function () { nastav(Math.min(99, kolik() + 1)); }));
    krok.setAttribute("aria-label", t("pocet"));
    return krok;
  }

  /** Obrázek kusu jako tlačítko na náhled produktu (s lupou v rohu). */
  function obrazekKusu(p, otevri) {
    var b = tlac("qkb-kus-obrazek", null, otevri);
    b.setAttribute("aria-label", t("detailLupa") + ": " + ((p && p.nazev) || ""));
    b.setAttribute("title", t("detailLupa"));
    if (p && p.obrazek) {
      var img = document.createElement("img");
      img.src = p.obrazek; img.alt = ""; img.loading = "lazy";
      b.appendChild(img);
    } else b.appendChild(el("span", "qkb-bezobrazku"));
    var lupa = el("span", "qkb-kus-lupa");
    lupa.innerHTML = IKONA_LUPA;
    b.appendChild(lupa);
    return b;
  }

  /* ---------------------------------------------- náhled produktu */

  /*
   * Patrik (21. 12.): „u produktů by mohla být lupa, která otevře náhled
   * daného produktu — všechny jeho dostupné fotografie, dostupnost, cenu,
   * možnost upravit množství". Fotky jsou ve zvláštním seznamu (stáhne se
   * až s prvním náhledem). Z náhledu jde produkt vyzkoušet na modelu,
   * přidat k vzhledu (doplněk mimo model) nebo upravit, když už na modelu
   * je — a odkaz vede na celý popis na e-shopu.
   */
  var IKONA_LUPA = '<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true"><circle cx="10.5" cy="10.5" r="6"/><path d="m15 15 5 5"/></svg>';
  var FOTKY = null;
  function fotkyProduktu(p) {
    var zaklad = p && p.obrazek ? [p.obrazek] : [];
    var adresa = DATA && DATA.fotky;
    if (!adresa) return Promise.resolve(zaklad);
    if (!FOTKY) {
      FOTKY = fetch(adresa, { credentials: "omit" }).then(function (r) { return r.ok ? r.json() : null; }).catch(function () { return null; });
    }
    return FOTKY.then(function (seznam) {
      var f = seznam && seznam.f && seznam.f[p.kod];
      if (!f || !f.length) return zaklad;
      var out = f.map(function (u) { return /^https?:|^\//.test(u) ? u : (seznam.p || "") + u; });
      /* Hlavní obrázek z dat je napřed, i kdyby ho seznam měl jinde */
      if (p.obrazek && out.indexOf(p.obrazek) < 0) out.unshift(p.obrazek);
      return out;
    });
  }

  var detailEl = null;
  function detailOtevren() { return !!(detailEl && detailEl.parentNode); }
  function zavriDetailHned() { if (detailEl && detailEl.parentNode) detailEl.parentNode.removeChild(detailEl); detailEl = null; }
  function zavriDetail() {
    if (!detailOtevren()) return;
    zavriDetailHned();
    if (history.state && history.state.qkbDetail) { ignorujPopstate = true; try { history.back(); } catch (e) { ignorujPopstate = false; } }
  }

  function otevriDetail(p) {
    if (!okno || !p) return;
    zavriDetailHned();
    var v = vzhled();
    var jeExtra = !!p.extra;
    var kus = !jeExtra ? (function () {
      for (var typ in v.kusy) {
        if (Object.prototype.hasOwnProperty.call(v.kusy, typ) && v.kusy[typ] && String(v.kusy[typ].produkt || "").split("~")[0] === p.kod) return v.kusy[typ];
      }
      return null;
    })() : null;
    var vExtra = jeExtra && v.extra && v.extra[p.kod] ? v.extra[p.kod] : 0;
    var naModelu = !!kus || vExtra > 0;
    var pocet = kus ? pocetKusu(kus) || 1 : vExtra || 1;
    var velikost = kus ? kus.velikost : "";

    var zavoj = el("div", "qkb-detail");
    zavoj.setAttribute("role", "dialog");
    zavoj.setAttribute("aria-modal", "true");
    zavoj.setAttribute("aria-label", p.nazev);
    var karta = el("div", "qkb-detail-karta");
    var krizek = tlac("qkb-detail-zavrit", "×", zavriDetail);
    krizek.setAttribute("aria-label", t("detailZavrit"));
    krizek.setAttribute("title", t("detailZavrit"));
    karta.appendChild(krizek);

    /* Galerie: posouvá se prstem (scroll-snap), tečky a na počítači miniatury */
    var galerie = el("div", "qkb-galerie");
    var pas = el("div", "qkb-galerie-pas");
    var tecky = el("div", "qkb-galerie-tecky");
    var miniatury = el("div", "qkb-galerie-mini");
    galerie.appendChild(pas);
    galerie.appendChild(tecky);
    galerie.appendChild(miniatury);
    var ukazFotky = function (fotky) {
      pas.innerHTML = ""; tecky.innerHTML = ""; miniatury.innerHTML = "";
      if (!fotky.length) { pas.appendChild(el("div", "qkb-bezobrazku qkb-galerie-prazdna")); return; }
      fotky.forEach(function (u, i) {
        var f = el("div", "qkb-galerie-fotka");
        var img = document.createElement("img");
        img.src = u; img.alt = t("detailFotka", { n: i + 1, m: fotky.length }); img.loading = i ? "lazy" : "eager";
        f.appendChild(img);
        pas.appendChild(f);
        if (fotky.length > 1) {
          tecky.appendChild(el("i", i ? null : "qkb-zap"));
          var m = tlac("qkb-galerie-mini-tl", null, function () { pas.scrollTo({ left: i * pas.clientWidth, behavior: "smooth" }); });
          var mi = document.createElement("img"); mi.src = u; mi.alt = ""; mi.loading = "lazy";
          m.appendChild(mi);
          m.setAttribute("aria-label", t("detailFotka", { n: i + 1, m: fotky.length }));
          miniatury.appendChild(m);
        }
      });
      var oznac = function () {
        var i = pas.clientWidth ? Math.round(pas.scrollLeft / pas.clientWidth) : 0;
        var t1 = tecky.children; var t2 = miniatury.children;
        for (var j = 0; j < t1.length; j++) t1[j].className = j === i ? "qkb-zap" : "";
        for (var k = 0; k < t2.length; k++) t2[k].setAttribute("aria-pressed", k === i ? "true" : "false");
      };
      pas.addEventListener("scroll", function () { requestAnimationFrame(oznac); }, { passive: true });
      oznac();
    };
    ukazFotky(p.obrazek ? [p.obrazek] : []);
    fotkyProduktu(p).then(function (f) { if (detailEl === zavoj && f.length > 1) ukazFotky(f); });
    karta.appendChild(galerie);

    var info = el("div", "qkb-detail-info");
    info.appendChild(el("div", "qkb-karta-druh", jeExtra ? nazevDruhuExtra(p.druh) : nazevDruhu(p.typ, p)));
    info.appendChild(el("h3", null, p.nazev));
    var cenaRadek = el("div", "qkb-detail-cena");
    cenaRadek.appendChild(el("b", null, p.cena));
    var dostupnost = p.skladem === false ? el("span", "qkb-detail-ne", t("nedostupne")) : el("span", "qkb-detail-ano", "✓ " + t("skladem"));
    cenaRadek.appendChild(dostupnost);
    info.appendChild(cenaRadek);
    if (naModelu) info.appendChild(el("div", "qkb-detail-na", "✓ " + t(jeExtra ? "extraNavic" : "detailNaModelu")));

    /* Proč se to hodí: stejná látka jako kus na modelu */
    if (!naModelu) {
      var vModelu = naModeluProdukty(v);
      for (var il = 0; il < vModelu.length; il++) {
        if (!stejnaLatka(p, vModelu[il])) continue;
        info.appendChild(el("div", "qkb-detail-latka", "✓ " + t("stejnaLatka") + " — " + vModelu[il].nazev));
        break;
      }
    }
    var ovladani = el("div", "qkb-detail-ovladani");
    var kolik = function () { return pocet; };
    var pocitadloEl = null;
    var hlavniTl = null;
    var obnovPocet = function () {
      if (pocitadloEl) pocitadloEl.querySelector("span").textContent = String(pocet);
      if (hlavniTl && jeExtra && !naModelu) hlavniTl.textContent = t("detailPridat") + " · " + cena(p.cenaCislo * pocet);
    };
    pocitadloEl = pocitadlo(kolik, function (n) {
      pocet = Math.max(1, n);
      obnovPocet();
      if (kus) { kus.pocet = pocet; prekresli(); }
      else if (vExtra) { vzhled().extra[p.kod] = pocet; prekresli(); }
    }, 1);
    ovladani.appendChild(pocitadloEl);
    if (!jeExtra && p.velikostiSeznam && p.velikostiSeznam.length > 1) {
      var vyber = document.createElement("select");
      vyber.setAttribute("aria-label", t("velikostVyber"));
      var rada = radaVelikosti(p, v);
      if (!velikost && rada && rada.kod) velikost = rada.kod;
      var serazene = seradVelikosti(p.velikostiSeznam);
      for (var iv = 0; iv < serazene.length; iv++) {
        var o = document.createElement("option");
        o.value = serazene[iv].kod;
        o.textContent = serazene[iv].popis + (serazene[iv].skladem ? "" : " (" + t("neniSkladem") + ")");
        if (serazene[iv].kod === velikost) o.selected = true;
        vyber.appendChild(o);
      }
      vyber.addEventListener("change", function () {
        velikost = this.value;
        if (kus) { kus.velikost = velikost; kus.velikostRucne = true; ulozStav(); vykresliKusy(); }
      });
      ovladani.appendChild(vyber);
    }
    info.appendChild(ovladani);

    var volby = el("div", "qkb-detail-volby");
    if (naModelu) {
      volby.appendChild(tlac("qkb-dotaz-hlavni", t("detailHotovo"), zavriDetail));
      var pryc = tlac("qkb-detail-odebrat", null, function () {
        zavriDetail();
        if (jeExtra) { odeberExtra(p.kod); return; }
        var vz = vzhled();
        for (var typ in vz.kusy) if (Object.prototype.hasOwnProperty.call(vz.kusy, typ) && vz.kusy[typ] === kus) { delete vz.kusy[typ]; odeberSadu(vz, kus.produkt); }
        vykresliScenu(); prekresli();
      });
      pryc.innerHTML = IKONA_KOS + "<span>" + t("detailOdebrat") + "</span>";
      volby.appendChild(pryc);
    } else if (jeExtra) {
      hlavniTl = tlac("qkb-dotaz-hlavni", t("detailPridat") + " · " + cena(p.cenaCislo * pocet), function () { zavriDetail(); pridejExtra(p, pocet); });
      volby.appendChild(hlavniTl);
    } else {
      volby.appendChild(tlac("qkb-dotaz-hlavni", t("detailVyzkouset"), function () {
        zavriDetail();
        nasad(p);
        var vz = vzhled();
        for (var typ in vz.kusy) {
          if (!Object.prototype.hasOwnProperty.call(vz.kusy, typ) || !vz.kusy[typ] || String(vz.kusy[typ].produkt || "").split("~")[0] !== p.kod) continue;
          if (pocet !== 1) vz.kusy[typ].pocet = pocet;
          if (velikost) { vz.kusy[typ].velikost = velikost; vz.kusy[typ].velikostRucne = true; }
        }
        prekresli();
      }));
    }
    if (p.url) {
      var odkaz = document.createElement("a");
      odkaz.className = "qkb-detail-eshop";
      odkaz.href = p.url;
      odkaz.textContent = t("detailEshop") + " ↗";
      volby.appendChild(odkaz);
    }
    info.appendChild(volby);
    karta.appendChild(info);
    zavoj.appendChild(karta);
    zavoj.addEventListener("click", function (e) { if (e.target === zavoj) zavriDetail(); });
    okno.appendChild(zavoj);
    detailEl = zavoj;
    var stav = (history.state && history.state.qkb) || 1;
    try { history.pushState({ qkb: stav + 1, qkbDetail: 1 }, ""); } catch (e) { /* bez historie to jde taky */ }
    try { krizek.focus({ preventScroll: true }); } catch (e) { /* nic */ }
  }

  /* ------------------------------------------------------- hledání */

  var hledanyTyp = "";
  /* Rozepsané hledání přežije překreslení výběru */
  var hledanyText = "";
  /* Rodina v rámci typu: kravata / motýlek / regata. Prázdná = celý typ. */
  var hledanaRodina = "";

  /** Kategorie k procházení — jen ty, ve kterých něco je. */
  function kategorieVyberu() {
    var vse = [
      { typ: "kravata", rodina: "kravata", nazev: t("kravaty") },
      { typ: "kravata", rodina: "motylek", nazev: t("motylky") },
      { typ: "kravata", rodina: "regata", nazev: t("regaty") },
      { typ: "ksandy", rodina: "", nazev: t("ksandyMn") },
      { typ: "kapesnicek", rodina: "", nazev: t("kapesnicky") }
    ];
    var produktyVse = vsechny();
    var vek = vzhled().vek;
    return vse.filter(function (k) {
      for (var i = 0; i < produktyVse.length; i++) {
        var p = produktyVse[i];
        if (p.typ === k.typ && (!k.rodina || rodina(p.typ, p.varianta) === k.rodina) && hodiSeVek(p, vek)) return true;
      }
      return false;
    });
  }

  /*
   * Nabídka podle modelu (Patrik, 21. 12.: „u dospělého se k výběru
   * dávají dětské produkty… musí to mít hlavu a patu"). Bez hledaného
   * slova jen to, co se na tenhle model hodí. Kdo hledá slovem, najde
   * i ostatní — zvlášť pod „Pro jiný model" (dá se na nový vzhled).
   */
  function hledej(dotaz) {
    var slova = bezDiakritiky(dotaz).split(/\s+/).filter(function (s) { return s.length > 1; });
    var vse = vsechny();
    var vek = vzhled().vek;
    var tady = [];
    var jinde = [];
    for (var i = 0; i < vse.length; i++) {
      var p = vse[i];
      if (hledanyTyp && p.typ !== hledanyTyp) continue;
      if (hledanaRodina && rodina(p.typ, p.varianta) !== hledanaRodina) continue;
      if (slova.length) {
        var text = bezDiakritiky(p.nazev + " " + p.typ + " " + p.varianta);
        var sedi = true;
        for (var j = 0; j < slova.length; j++) if (text.indexOf(slova[j]) < 0) sedi = false;
        if (!sedi) continue;
      }
      if (hodiSeVek(p, vek)) { if (tady.length < 48) tady.push(p); }
      else if (slova.length && jinde.length < 12) jinde.push(p);
    }
    return { tady: tady, jinde: jinde };
  }

  function vykresliHledani() {
    var blok = okno.querySelector(".qkb-hledani-blok");
    blok.innerHTML = "";
    /* Na mobilu je výběr samostatné okno přes kabinu — nahoře nadpis a Hotovo */
    var hlavaVyberu = el("div", "qkb-vyber-hlava");
    hlavaVyberu.appendChild(el("h3", null, hledanyTyp ? nazevVrstvy(hledanyTyp) : t("vybrat")));
    hlavaVyberu.appendChild(tlac("qkb-vyber-zavrit", t("hotovo"), zavriVyber));
    blok.appendChild(hlavaVyberu);

    /*
     * Kategorie jako řada voleb nad hledáním. Dřív byla kategorie vidět
     * jen po kliknutí na bod na modelu a zrušit se dala nenápadným
     * křížkem — kdo chtěl jen projít motýlky, musel je hledat slovem.
     */
    var filtry = el("div", "qkb-pas qkb-filtry");
    var vseChip = tlac("qkb-chip", t("vse"), function () {
      hledanyTyp = ""; hledanaRodina = "";
      vykresliHledani();
    });
    vseChip.setAttribute("aria-pressed", hledanyTyp ? "false" : "true");
    filtry.appendChild(vseChip);
    var kategorie = kategorieVyberu();
    for (var ik = 0; ik < kategorie.length; ik++) {
      var k = kategorie[ik];
      var chip = tlac("qkb-chip", k.nazev, (function (k2) {
        return function () { hledanyTyp = k2.typ; hledanaRodina = k2.rodina; vykresliHledani(); };
      })(k));
      var vybrana = hledanyTyp === k.typ && (!hledanaRodina || hledanaRodina === k.rodina)
        && (hledanaRodina === k.rodina || !k.rodina);
      chip.setAttribute("aria-pressed", vybrana ? "true" : "false");
      filtry.appendChild(chip);
    }
    blok.appendChild(filtry);

    /* Kategorie, která pro nový model není (kojenec a kravaty), se zruší */
    if (hledanyTyp) {
      var jeTam = false;
      for (var iz = 0; iz < kategorie.length; iz++) if (kategorie[iz].typ === hledanyTyp && (!hledanaRodina || kategorie[iz].rodina === hledanaRodina)) jeTam = true;
      if (!jeTam) { hledanyTyp = ""; hledanaRodina = ""; vseChip.setAttribute("aria-pressed", "true"); }
    }
    var radek = el("div", "qkb-hledani");
    var pole = document.createElement("input");
    pole.type = "search";
    pole.value = hledanyText;
    pole.placeholder = t("hledat");
    pole.setAttribute("aria-label", t("hledat"));
    radek.appendChild(pole);
    blok.appendChild(radek);

    var vysledky = el("div", "qkb-mrizka");
    blok.appendChild(vysledky);

    /* Odkaz do kategorie e-shopu — jen když je zadaný; uhodnout ho nejde */
    var kat = (nastaveni().kategorie || {})[hledanyTyp];
    var adresa = kat && (kat[JAZYK] || kat.cz);
    if (hledanyTyp && adresa) {
      var cele = document.createElement("a");
      cele.href = adresa;
      cele.className = "qkb-odkaz";
      cele.textContent = t("vseVKategorii");
      var obal = el("div", "qkb-rada");
      obal.appendChild(cele);
      blok.appendChild(obal);
    }

    function ukaz() {
      vysledky.innerHTML = "";
      var nalez = hledej(pole.value);
      var karta = function (p) { return kartaProduktu(p, function () { nasad(p); }); };
      if (nalez.tady.length === 0 && nalez.jinde.length === 0) {
        vysledky.appendChild(el("div", "qkb-sub", t(pole.value.trim() ? "nenalezeno" : "nicProModel")));
        return;
      }
      if (nalez.tady.length === 0) vysledky.appendChild(el("div", "qkb-sub", t("nicProModel")));
      for (var i = 0; i < Math.min(nalez.tady.length, 24); i++) vysledky.appendChild(karta(nalez.tady[i]));
      if (nalez.jinde.length) {
        vysledky.appendChild(el("div", "qkb-jinde-nadpis", t("proJinyModel")));
        for (var j = 0; j < nalez.jinde.length; j++) vysledky.appendChild(karta(nalez.jinde[j]));
      }
    }

    var cekani = null;
    pole.addEventListener("input", function () {
      hledanyText = pole.value;
      if (cekani) clearTimeout(cekani);
      /* Hledá se v tom, co už je stažené, ale překreslit mřížku po
         každém znaku je na mobilu znát */
      cekani = setTimeout(ukaz, 140);
    });
    ukaz();
  }

  function otevriVyber(typ, rodinaVyberu) {
    hledanyTyp = typ || "";
    hledanaRodina = rodinaVyberu || "";
    vykresliHledani();
    var blok = okno.querySelector(".qkb-hledani-blok");
    zapamatujTip();
    if (jeMobil()) { otevriVyberMobil(); return; }
    if (blok && blok.scrollIntoView) blok.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  /*
   * Výběr doplňků na mobilu jako samostatné okno (Patrik, 5. 12.:
   * „vyhledávání produktů by mohlo být kliknutím a vyskočí okno, ne že
   * bude vše pod sebou"). Kabina pod ním zůstane: model, co je na něm
   * a košík. Po výběru se okno samo zavře a zákazník vidí výsledek.
   * Zpět v telefonu ho zavře, ne kabinu.
   */
  function jeMobil() {
    return !(window.matchMedia && window.matchMedia("(min-width:720px)").matches);
  }

  function vyberOtevren() {
    return !!okno && /(^|\s)qkb-hledam(\s|$)/.test(okno.className);
  }

  function otevriVyberMobil() {
    if (!okno) return;
    if (!vyberOtevren()) {
      okno.className += " qkb-hledam";
      try { history.pushState({ qkb: ((history.state && history.state.qkb) || 0) + 1, vyber: 1 }, ""); } catch (e) { /* nic */ }
    }
    var blok = okno.querySelector(".qkb-hledani-blok");
    if (blok) blok.scrollTop = 0;
  }

  function zavriVyberHned() {
    if (!okno) return;
    okno.className = okno.className.replace(/\s*qkb-hledam/g, "");
  }

  function zavriVyber() {
    if (!vyberOtevren()) return;
    if (history.state && history.state.vyber) {
      ignorujPopstate = true;
      history.back();
    }
    zavriVyberHned();
  }

  /* Tip pro prvního návštěvníka: kde se přidává další doplněk */
  var TIP_KLIC = "quentino-kabina-tip";
  function tipVidel() {
    try { return localStorage.getItem(TIP_KLIC) === "1"; } catch (e) { return true; }
  }
  function zapamatujTip() {
    try { localStorage.setItem(TIP_KLIC, "1"); } catch (e) { /* nic */ }
    napovedaZapamatuj("pridat");
  }

  /*
   * Nápovědy. Patrik (20. 12.): „člověk o něm neví… co přidat nějaké
   * drobné a neobtěžující tooltipy". Malá bublina u ovládání, každá jen
   * jednou (pamatuje si to prohlížeč), nejvýš jedna naráz, zmizí sama
   * nebo prvním klepnutím kamkoli. Žádné prohlídky v pěti krocích.
   */
  var NAP_KLIC = "quentino-kabina-napovedy";
  var napovedaTed = null;
  function napovedaVidel(id) {
    try {
      if (id === "pridat" && localStorage.getItem(TIP_KLIC) === "1") return true;
      return (localStorage.getItem(NAP_KLIC) || "").split(",").indexOf(id) >= 0;
    } catch (e) { return true; }
  }
  function napovedaZapamatuj(id) {
    try {
      var s = localStorage.getItem(NAP_KLIC) || "";
      if (s.split(",").indexOf(id) < 0) localStorage.setItem(NAP_KLIC, s ? s + "," + id : id);
    } catch (e) { /* nic */ }
  }
  function zavriNapovedu() {
    if (napovedaTed && napovedaTed.parentNode) napovedaTed.parentNode.removeChild(napovedaTed);
    napovedaTed = null;
  }
  function napoveda(id, cil, text) {
    if (!okno || !cil || napovedaTed || napovedaVidel(id)) return;
    if (!pozadi || pozadi.style.display === "none" || dotazOtevren() || panelOtevren() || vyberOtevren() || velkyOtevren() || detailOtevren()) return;
    if (okno.querySelector(".qkb-sdileny")) return;
    /* Ovládání na zmenšeném modelu je schované — nápověda k němu by visela nad nabídkou */
    var scenaN = okno.querySelector(".qkb-scena");
    if (scenaN && scenaN.hasAttribute("data-sbaluje") && scenaN.contains(cil)) return;
    var r = cil.getBoundingClientRect();
    var o = okno.getBoundingClientRect();
    if (!r.width || r.bottom < o.top || r.top > o.bottom) return;
    napovedaZapamatuj(id);
    var b = el("div", "qkb-napoveda");
    b.setAttribute("role", "status");
    b.appendChild(el("span", null, text));
    var x = tlac("qkb-napoveda-x", "×", zavriNapovedu);
    x.setAttribute("aria-label", t("zavrit"));
    b.appendChild(x);
    okno.appendChild(b);
    var sirka = Math.min(250, o.width - 24);
    b.style.width = sirka + "px";
    var vlevo = Math.max(12, Math.min(o.width - sirka - 12, r.left - o.left + r.width / 2 - 30));
    var vyska = b.offsetHeight || 60;
    var pod = r.bottom - o.top + 10;
    /* Ve spodní polovině okna nad cílem — pod ním je pata s košíkem */
    if (pod + vyska > o.height - 8 || r.top - o.top > o.height * 0.5) {
      b.setAttribute("data-nad", "1");
      b.style.top = Math.max(8, r.top - o.top - 10 - vyska) + "px";
    } else {
      b.style.top = pod + "px";
    }
    b.style.left = vlevo + "px";
    b.style.setProperty("--sipka", Math.max(12, Math.min(sirka - 16, r.left - o.left + r.width / 2 - vlevo - 6)) + "px");
    napovedaTed = b;
    var konec = function () { zavriNapovedu(); document.removeEventListener("pointerdown", konec, true); };
    setTimeout(function () { document.addEventListener("pointerdown", konec, true); }, 300);
    setTimeout(konec, 8000);
  }

  /* ------------------------------------------------- nasazení kusu */

  /** Dá produkt na model — a když je dětský, přepne i model. */
  /** Má vzhled na sobě něco ke koupi (ne jen oblek)? */
  function maZbozi(v) {
    for (var typ in v.kusy) {
      if (!Object.prototype.hasOwnProperty.call(v.kusy, typ)) continue;
      var d = defVrstvy(typ);
      if (d && d.zbozi && v.kusy[typ] && v.kusy[typ].produkt) return true;
    }
    return false;
  }

  /** Sedí všechno zboží vzhledu i na model jiného věku? */
  function vseSediNa(v, vek) {
    for (var typ in v.kusy) {
      if (!Object.prototype.hasOwnProperty.call(v.kusy, typ)) continue;
      var d = defVrstvy(typ);
      var kus = v.kusy[typ];
      if (!d || !d.zbozi || !kus || !kus.produkt || jeDilSady(kus)) continue;
      if (!hodiSeVek(produkt(String(kus.produkt).split("~")[0]), vek)) return false;
    }
    return true;
  }

  /** Oblek, košile a vesta z jednoho vzhledu do druhého — ať nový model ladí s původním */
  function kopirujKulisu(z, kam) {
    kam.sako = z.sako;
    for (var typ in z.kusy) {
      if (!Object.prototype.hasOwnProperty.call(z.kusy, typ)) continue;
      var d = defVrstvy(typ);
      if (d && !d.zbozi && z.kusy[typ]) kam.kusy[typ] = JSON.parse(JSON.stringify(z.kusy[typ]));
    }
  }

  /*
   * Pojistka pro vzhledy uložené v prohlížeči a z odkazů (i ze starší
   * verze kabiny): kus, který se na model nehodí, se z něj sundá a přesune
   * na vzhled se správným modelem (existující, kde je jeho místo volné,
   * nebo nový se stejným oblekem). Na modelu tak nikdy nevisí pánský
   * motýlek na dítěti.
   */
  function srovnejVeky() {
    var puvodni = varianty.length;
    for (var i = 0; i < puvodni; i++) {
      var v = varianty[i];
      if (!v || !v.kusy) continue;
      for (var typ in v.kusy) {
        if (!Object.prototype.hasOwnProperty.call(v.kusy, typ)) continue;
        var d = defVrstvy(typ);
        var kus = v.kusy[typ];
        if (!d || !d.zbozi || !kus || !kus.produkt || jeDilSady(kus)) continue;
        var p = produkt(String(kus.produkt).split("~")[0]);
        if (!p || hodiSeVek(p, v.vek)) continue;
        var veky = vekyProduktu(p);
        var cil = null;
        for (var j = 0; j < varianty.length; j++) {
          var w = varianty[j];
          if (w === v || veky.indexOf(w.vek) < 0 || !vseSediNa(w, w.vek)) continue;
          if (w.kusy[p.typ] && w.kusy[p.typ].produkt) continue;
          cil = w;
          break;
        }
        if (!cil) {
          cil = vychozi();
          cil.nazev = "";
          nastavVek(cil, veky[0]);
          kopirujKulisu(v, cil);
          varianty.push(cil);
        }
        var pocet = pocetKusu(kus);
        delete v.kusy[typ];
        odeberSadu(v, p.kod);
        nasadKusy(cil, p);
        if (cil.kusy[p.typ]) cil.kusy[p.typ].pocet = pocet;
      }
      if (v.skryte) {
        for (var typS in v.skryte) {
          if (!Object.prototype.hasOwnProperty.call(v.skryte, typS)) continue;
          var h = v.skryte[typS];
          var hp = h && h.produkt ? produkt(String(h.produkt).split("~")[0]) : null;
          if (hp && !hodiSeVek(hp, v.vek)) delete v.skryte[typS];
        }
      }
    }
  }

  function nastavVek(v, cil) {
    v.vek = cil;
    var veky = katalog().veky || [];
    for (var i = 0; i < veky.length; i++) {
      if (veky[i].id === cil && veky[i].vyska) {
        v.vyskaCm = Math.round((veky[i].vyska[0] + veky[i].vyska[1]) / 2);
      }
    }
  }

  /*
   * Změna věku v úpravě modelu. Patrik (20. 12.): „motýlek, který je pro
   * dospělého, by se neměl dát ukázat na dětských modelech… zároveň pak
   * vyhazuje divné textury". Když na modelu je něco, co se na nový věk
   * nehodí, nemění se tenhle vzhled — vznikne nový s tím věkem, se stejným
   * oblekem, a kusy se v něm vymění za tutéž látku v menší (větší)
   * velikosti. Dosavadní vzhled zůstane, jak byl.
   */
  function zmenVek(cil) {
    var v = vzhled();
    if (v.vek === cil) return;
    var nehodi = [];
    var hodi = [];
    for (var typ in v.kusy) {
      if (!Object.prototype.hasOwnProperty.call(v.kusy, typ)) continue;
      var d = defVrstvy(typ);
      var kus = v.kusy[typ];
      if (!d || !d.zbozi || !kus || !kus.produkt || jeDilSady(kus)) continue;
      var p = produkt(String(kus.produkt).split("~")[0]);
      if (!p) continue;
      if (hodiSeVek(p, cil)) hodi.push(p); else nehodi.push(p);
    }
    if (!nehodi.length) { nastavVek(v, cil); return; }
    var novy = vychozi();
    novy.nazev = "";
    nastavVek(novy, cil);
    novy.sako = v.sako;
    for (var typK in v.kusy) {
      if (!Object.prototype.hasOwnProperty.call(v.kusy, typK)) continue;
      var dk = defVrstvy(typK);
      if (dk && !dk.zbozi && v.kusy[typK]) novy.kusy[typK] = JSON.parse(JSON.stringify(v.kusy[typK]));
    }
    for (var h = 0; h < hodi.length; h++) nasadKusy(novy, hodi[h]);
    var vymeneno = [];
    var bez = [];
    var neni = [];
    for (var n = 0; n < nehodi.length; n++) {
      var alt = protejsek(nehodi[n], cil);
      if (alt) { nasadKusy(novy, alt); vymeneno.push(nazevDruhu(alt.typ, alt)); }
      else if (!maProduktyProVek(nehodi[n].typ, cil)) neni.push(nazevDruhu(nehodi[n].typ, nehodi[n]));
      else bez.push(nazevDruhu(nehodi[n].typ, nehodi[n]));
    }
    varianty.push(novy);
    kde = varianty.length - 1;
    var zprava = [t("vekNovy")];
    if (vymeneno.length) zprava.push(t("vekLatka", { n: vymeneno.join(", ") }));
    if (bez.length) zprava.push(t("vekBez", { n: bez.join(", ") }));
    if (neni.length) zprava.push(t("vekNeni", { n: neni.join(", ") }));
    hlaska(zprava.join(" "));
  }

  /** Kusy na modelu, které by nový produkt (i s kusy své sady) vytlačil. */
  function konfliktyPro(v, p) {
    var out = [];
    var typy = [p.typ];
    var casti = p.casti || [];
    for (var i = 0; i < casti.length; i++) typy.push(casti[i].typ);
    for (var j = 0; j < typy.length; j++) {
      var k = v.kusy[typy[j]];
      if (k && k.produkt && String(k.produkt).split("~")[0] !== p.kod) out.push({ typ: typy[j], kus: k });
    }
    return out;
  }

  /*
   * Druhý kus stejného druhu (Patrik, 5. 12.: „bude lepší UX, když se to
   * zeptá při pokusu o přidání třeba druhého motýlka, zda jej vyměnit nebo
   * uložit bokem"). Dřív se původní kus potichu schoval a hláška zmizela
   * dřív, než ji kdo přečetl. Teď se kabina zeptá — jednou větou a dvěma
   * jasnými tlačítky; „Vyměnit" je hlavní, protože to chce většina.
   */
  function zeptejSeNaDvojici(p, konflikty) {
    var prvni = konflikty[0];
    var druh = nazevDruhu(prvni.typ, prvni.kus).toLowerCase();
    var stary = nazevKusu(prvni.kus, prvni.typ);
    var text;
    var volby;
    if (konflikty.length === 1 && jeDilSady(prvni.kus)) {
      var sada = produkt(String(prvni.kus.produkt).split("~")[0]);
      text = t("dotazSada", { n: stary, s: sada ? sada.nazev : "", m: p.nazev });
      volby = [{ text: t("ukazatNovy"), hlavni: true, akce: function () { nasad(p, "oba"); } }];
    } else if (konflikty.length === 1) {
      text = t("dotazText", { n: stary, m: p.nazev });
      volby = [
        { text: t("vymenit"), hlavni: true, akce: function () { nasad(p, "vymenit"); } },
        { text: t("nechatOba"), akce: function () { nasad(p, "oba"); } }
      ];
    } else {
      text = t("dotazVice", { n: konflikty.map(function (c) { return nazevKusu(c.kus, c.typ); }).join(", "), m: p.nazev });
      volby = [
        { text: t("vymenit"), hlavni: true, akce: function () { nasad(p, "vymenit"); } },
        { text: t("nechatOba"), akce: function () { nasad(p, "oba"); } }
      ];
    }
    volby.push({ text: t("zrusit"), akce: function () { /* nic */ } });
    /* Kšandy jsou pomnožné: „Na modelu už jsou kšandy", ne „je kšandy" */
    var nadpisDotazu = t("dotazNadpis", { d: druh });
    if (prvni.typ === "ksandy" && JAZYK !== "en") nadpisDotazu = nadpisDotazu.replace(/ je /, JAZYK === "sk" ? " sú " : " jsou ");
    zeptejSe(nadpisDotazu, text, volby);
  }

  function nazevDruhu(typ, kus) {
    if (typ === "kravata") {
      var r = rodina(typ, (kus && kus.varianta) || "");
      return r === "motylek" ? t("motylekKus") : t("kravataKus");
    }
    return nazevVrstvy(typ);
  }

  /** Otázka uvnitř kabiny (na mobilu zespodu): nadpis, věta, tlačítka. */
  function zeptejSe(nadpis, text, volby) {
    if (!okno) return;
    var stary = okno.querySelector(".qkb-dotaz");
    if (stary && stary.parentNode) stary.parentNode.removeChild(stary);
    var zavoj = el("div", "qkb-dotaz");
    zavoj.setAttribute("role", "alertdialog");
    zavoj.setAttribute("aria-modal", "true");
    var karta = el("div", "qkb-dotaz-karta");
    var h = el("h3", null, nadpis);
    h.id = "qkb-dotaz-nadpis";
    zavoj.setAttribute("aria-labelledby", h.id);
    karta.appendChild(h);
    /* Názvy výrobků v uvozovkách tučně — ať je hned vidět, co za co (Patrik, 6. 12.) */
    var odst = el("p");
    var casti = String(text).split(/„([^“”"]+)[“”"]/);
    for (var ic = 0; ic < casti.length; ic++) {
      if (!casti[ic]) continue;
      if (ic % 2) odst.appendChild(el("b", null, casti[ic]));
      else odst.appendChild(document.createTextNode(casti[ic]));
    }
    karta.appendChild(odst);
    var radek = el("div", "qkb-dotaz-volby");
    var zavri = function () { if (zavoj.parentNode) zavoj.parentNode.removeChild(zavoj); };
    for (var i = 0; i < volby.length; i++) {
      (function (o) {
        var b = tlac(o.hlavni ? "qkb-dotaz-hlavni" : "qkb-dotaz-vedlejsi", o.text, function () { zavri(); o.akce(); });
        radek.appendChild(b);
      })(volby[i]);
    }
    karta.appendChild(radek);
    zavoj.appendChild(karta);
    zavoj.addEventListener("click", function (e) { if (e.target === zavoj) zavri(); });
    okno.appendChild(zavoj);
    var prvni = radek.querySelector("button");
    if (prvni) { try { prvni.focus({ preventScroll: true }); } catch (e) { /* nic */ } }
  }

  function dotazOtevren() {
    return !!(okno && okno.querySelector(".qkb-dotaz"));
  }

  function zavriDotaz() {
    var d = okno && okno.querySelector(".qkb-dotaz");
    if (d && d.parentNode) d.parentNode.removeChild(d);
  }

  /** Produkt (i s kusy sady) na vzhled — varianta a látka podle věku modelu. */
  function nasadKusy(v, p) {
    var pv = zboziProVek(p, v.vek);
    var stary = v.kusy[p.typ];
    if (stary && stary.produkt && String(stary.produkt).split("~")[0] !== p.kod) stary = null;
    v.kusy[p.typ] = {
      varianta: pv.varianta || (stary && stary.varianta) || "",
      hex: pv.hex || "#808080",
      produkt: p.kod,
      pocet: stary ? pocetKusu(stary) || 1 : 1,
      velikost: ""
    };
    var casti = p.casti || [];
    for (var ic = 0; ic < casti.length; ic++) {
      var cv = zboziProVek(produkt(p.kod + "~" + ic), v.vek) || casti[ic];
      v.kusy[casti[ic].typ] = {
        varianta: cv.varianta || casti[ic].varianta, hex: cv.hex || casti[ic].hex || "#808080",
        produkt: p.kod + "~" + ic, pocet: 0, velikost: ""
      };
    }
    var rada = radaVelikosti(p, v);
    if (rada && rada.kod) v.kusy[p.typ].velikost = rada.kod;
  }

  /*
   * Set pro tátu a syna: Patrik (6. 12.) „založit dva vzhledy dospělý/
   * dětský, případně je i nějak dohromady ukázat". Ke vzhledu, na který
   * zákazník set dal, se najde (nebo založí) vzhled s druhým modelem,
   * oba se spojí (v.spolu — košík je bere jako jeden nákup) a ukážou se
   * vedle sebe ve skutečném poměru výšek. Kulisa (sako, košile) se
   * zkopíruje, ať táta a syn ladí.
   */
  function pridejDvojici(p, v) {
    var druhy = v.vek === "dospely" ? "dite" : "dospely";
    v.spolu = p.kod;
    var j = -1;
    var i;
    for (i = 0; i < varianty.length; i++) if (varianty[i] !== v && varianty[i].spolu === p.kod) { j = i; break; }
    if (j < 0) for (i = 0; i < varianty.length; i++) if (varianty[i] !== v && varianty[i].vek === druhy && !maZbozi(varianty[i])) { j = i; break; }
    var partner;
    if (j >= 0) {
      partner = varianty[j];
    } else {
      partner = vychozi();
      nastavVek(partner, druhy);
      for (var typ in v.kusy) {
        if (!Object.prototype.hasOwnProperty.call(v.kusy, typ) || !v.kusy[typ]) continue;
        var d = defVrstvy(typ);
        if (d && !d.zbozi) partner.kusy[typ] = JSON.parse(JSON.stringify(v.kusy[typ]));
      }
      partner.sako = v.sako;
      /* Táta vlevo, syn vpravo — jako na fotce */
      var kam = druhy === "dospely" ? varianty.indexOf(v) : varianty.indexOf(v) + 1;
      varianty.splice(kam, 0, partner);
      kde = varianty.indexOf(v);
    }
    partner.spolu = p.kod;
    var konflikty = konfliktyPro(partner, p);
    for (var k = 0; k < konflikty.length; k++) {
      var kodK = String(konflikty[k].kus.produkt).split("~")[0];
      delete partner.kusy[konflikty[k].typ];
      odeberSadu(partner, kodK);
    }
    nasadKusy(partner, p);
    if (vedleSebe) return "";
    vedleSebe = true;
    return t("dvojiceHlaska");
  }

  function nazevVzhledu(i) {
    var v = varianty[i];
    if (!v) return "";
    if (v.nazev) return v.nazev;
    if (v.spolu) return t(v.vek === "dospely" ? "tata" : "syn");
    return t("vzhled") + " " + (i + 1);
  }

  function nasad(p, volba) {
    if (!p) return;
    var v = vzhled();
    /*
     * Dětský kus, když je vedle sebe i dětský model (nebo je vzhled
     * spojený s dětským setem pro tátu a syna): patří na něj, ne na
     * nový vzhled.
     */
    var vekyP = vekyProduktu(p);
    if (vekyP && vekyP.indexOf(v.vek) < 0) {
      for (var jv = 0; jv < varianty.length; jv++) {
        if (jv === kde || vekyP.indexOf(varianty[jv].vek) < 0) continue;
        if (!(vedleSebe || (v.spolu && varianty[jv].spolu === v.spolu))) continue;
        kde = jv;
        v = varianty[jv];
        hlaska(t("pridanoK", { n: nazevVzhledu(jv) }));
        break;
      }
    }
    if (vekyP && vekyP.indexOf(v.vek) < 0) {
      var cil = vekyP[0];
      /*
       * Dětský kus k pánské kravatě: model by se přepnul na dítě i s pánskou
       * kravatou, která na něm visí po kolena. Kabina to pozná sama
       * (Patrik, 23. 11.) a když už je na modelu něco, co se na nový model
       * nehodí, založí **nový vzhled** se správným modelem — oba se dají
       * porovnat. Když všechno na modelu sedí i na nový (dětské kšandy
       * k MINI motýlku), přepne se jen model a vzhled zůstane celý.
       */
      if (maZbozi(v) && !vseSediNa(v, cil)) {
        var novy = vychozi();
        novy.nazev = "";
        nastavVek(novy, cil);
        kopirujKulisu(v, novy);
        varianty.push(novy);
        kde = varianty.length - 1;
        v = novy;
        hlaska(cil === "dospely" ? t("novyVzhledDospely") : cil === "kojenec" ? t("novyVzhledKojenec") : t("novyVzhledDite"));
      } else {
        nastavVek(v, cil);
        hlaska(cil === "dospely" ? t("prepnutoDospely") : cil === "kojenec" ? t("prepnutoKojenec") : t("prepnutoDite"));
      }
    }
    var konflikty = konfliktyPro(v, p);
    if (konflikty.length && !volba) {
      /* Na otázku je potřeba vidět model: na mobilu se zavře výběr */
      zavriVyberHned();
      zeptejSeNaDvojici(p, konflikty);
      return;
    }
    var hlasky = [];
    var novyNazev = p.nazev;
    for (var ik = 0; ik < konflikty.length; ik++) {
      var c = konflikty[ik];
      var nazevC = nazevKusu(c.kus, c.typ);
      if (volba === "vymenit" && !jeDilSady(c.kus)) {
        /* Vyměnit = pryč i s kusy jeho sady; kus ze sady sadu nerozbije, jen se schová */
        var kodC = String(c.kus.produkt).split("~")[0];
        delete v.kusy[c.typ];
        odeberSadu(v, kodC);
        continue;
      }
      /*
       * Nechat oba: původní kus se schová a zůstane ve vzhledu, prohodit
       * se dá v seznamu. Dřív to odešlo i s celou sadou — kdo chtěl motýlek
       * ze sady a k němu jiný kapesníček, přišel o sadu.
       */
      var sch = v.kusy[c.typ] ? schovejKus(v, c.typ) : null;
      if (sch) hlasky.push(t(sch.sada ? "schovanoSada" : "schovanoKus", { n: nazevC, m: c.typ === p.typ ? novyNazev : nazevVrstvy(c.typ) + " " + t("zeSady") }));
    }
    if (volba === "vymenit" && !hlasky.length) hlasky.push(t("vymenenoZa", { m: novyNazev }));
    nasadKusy(v, p);
    /*
     * Kapesníček je v kapse saka. S kšandami se sako samo schová a nový
     * kapesníček nebyl vidět (Patrik, 21. 12.: kapesníček na dítěti
     * s kšandami) — sako se proto oblékne, vypnout se dá vypínačem.
     */
    if (v.kusy.kapesnicek && (p.typ === "kapesnicek" || (p.casti || []).some(function (c) { return c.typ === "kapesnicek"; })) && !sakoVidi(v)) {
      if (!v.kusy.sako) {
        var vychoziSako = (vychozi().kusy || {}).sako || { varianta: "jednoradove", hex: "#1f2d4d" };
        v.kusy.sako = { varianta: vychoziSako.varianta, hex: vychoziSako.hex };
      }
      v.sako = "vidi";
    }
    if (p.dvojice) {
      var oDvojici = pridejDvojici(p, v);
      /* Vysvětlení dvou modelů je důležitější než „vyměněno za…" */
      if (oDvojici) hlasky = [oDvojici];
    }
    /*
     * Po výběru se omezení na kategorii pustí — zákazník, který si právě
     * vybral kapesníček, hledá dál něco jiného a nenašel by nic.
     * Překresluje se **tady**, ne při každé změně modelu: jinak by
     * rozepsané slovo v poli zmizelo pokaždé, když vedle přibude kus.
     */
    hledanyTyp = "";
    hledanaRodina = "";
    vykresliScenu();
    vykresliHledani();
    prekresli();
    if (hlasky.length) hlaska(hlasky.join(" "));
    /* Druhý doplněk: čas říct, že oblek jde nastavit (jednou, nenápadně) */
    if (napovedaVidel("pridat") && !napovedaVidel("oblek")) {
      setTimeout(function () { napoveda("oblek", okno && okno.querySelector(".qkb-chip-hlavni"), t("napovedaOblek")); }, 1500);
    }
    /* Na mobilu se výběr zavře — zákazník chce hned vidět, jak to sedí */
    if (vyberOtevren()) {
      zavriVyber();
      var teloM = okno.querySelector(".qkb-telo");
      if (teloM) teloM.scrollTop = 0;
      return;
    }
    /* Na mobilu je model nalepený nahoře — řádek by se schoval pod něj; stačí začátek seznamu */
    if (jeMobil()) {
      var teloN = okno.querySelector(".qkb-telo");
      if (teloN) teloN.scrollTop = 0;
      return;
    }
    var radek = okno.querySelector(".qkb-kus[data-typ='" + p.typ + "']");
    if (radek && radek.scrollIntoView) radek.scrollIntoView({ behavior: "smooth", block: "center" });
  }

  /* -------------------------------------------------------- postava */

  function barvyRadek(vybrana, nastav, nabidka) {
    var pas = el("div", "qkb-barvy");
    for (var i = 0; i < nabidka.length; i++) {
      var b = tlac("qkb-barva", null, (function (hex) {
        return function () { nastav(hex); };
      })(nabidka[i].hex));
      b.style.background = nabidka[i].hex;
      b.setAttribute("title", nazevBarvy(nabidka[i]));
      b.setAttribute("aria-label", nazevBarvy(nabidka[i]));
      b.setAttribute("aria-pressed", nabidka[i].hex === vybrana ? "true" : "false");
      pas.appendChild(b);
    }
    return pas;
  }

  function panelOtevren() {
    return !!(okno && okno.querySelector(".qkb-zavoj"));
  }

  /** Zavře úpravu modelu bez sahání do historie (volá se i z „zpět" prohlížeče). */
  function zavriPanelHned() {
    if (!okno) return;
    var z = okno.querySelector(".qkb-zavoj");
    if (z && z.parentNode) z.parentNode.removeChild(z);
    okno.className = okno.className.replace(/\s*qkb-upravuji/g, "");
    var tlacitko = okno.querySelector(".qkb-chip-hlavni");
    if (tlacitko) { try { tlacitko.focus({ preventScroll: true }); } catch (e) { /* nic */ } }
  }

  function zavriPanel() {
    if (history.state && history.state.qkb === 2) {
      ignorujPopstate = true;
      history.back();
    }
    zavriPanelHned();
  }

  /*
   * Úprava modelu.
   *
   * Patrik (23. 11.): úprava neměla jasný způsob, jak se vrátit zpět, a
   * křížek v ní vypadal, že zavře celou kabinu. Teď je to panel místo
   * nabídky doplňků — vlevo nahoře „‹ Zpět", dole „Hotovo", a model
   * zůstává vidět (na mobilu nahoře nad panelem), takže je každá změna
   * vidět hned. Tlačítko zpět v telefonu panel zavře, ne stránku.
   */
  function otevriPanel() {
    if (!okno) return;
    if (!panelOtevren()) {
      panelSekce = "";
      panelSpojit = null;
      panelVlastni = "";
      okno.className += " qkb-upravuji";
      var pravy = okno.querySelector(".qkb-pravy");
      var zavoj = el("div", "qkb-zavoj");
      pravy.insertBefore(zavoj, pravy.firstChild);
      if (!(history.state && history.state.qkb === 2)) doHistorie(2);
    }
    vykresliPanel();
    var telo = okno.querySelector(".qkb-telo");
    var panel = okno.querySelector(".qkb-zavoj");
    if (window.matchMedia && window.matchMedia("(min-width:720px)").matches) {
      okno.querySelector(".qkb-pravy").scrollTop = 0;
    } else if (telo && panel) {
      /* Panel těsně pod nalepený model — jinak by „Zpět" zůstalo schované pod ním */
      var scena = okno.querySelector(".qkb-scena");
      var posun = panel.getBoundingClientRect().top - telo.getBoundingClientRect().top
        - (scena ? scena.offsetHeight : 0);
      telo.scrollTop = Math.max(0, telo.scrollTop + posun);
    }
  }

  /* Názvy barev pro SK a EN — v datech jsou česky */
  var BARVY_JMENA = {
    cerna: ["Čierna", "Black"], antracit: ["Antracitová", "Charcoal"], tmavesira: ["Tmavosivá", "Dark grey"],
    sira: ["Svetlosivá", "Light grey"], namornicka: ["Námornícka modrá", "Navy"], modra: ["Modrá", "Blue"],
    svetlemodra: ["Svetlomodrá", "Light blue"], lahvova: ["Fľašková zelená", "Bottle green"], salvejova: ["Šalviová", "Sage"],
    burgundska: ["Burgundská", "Burgundy"], cervena: ["Červená", "Red"], hneda: ["Hnedá", "Brown"],
    bezova: ["Béžová", "Beige"], smetanova: ["Smotanová", "Cream"], bila: ["Biela", "White"]
  };
  function nazevBarvy(b) {
    if (!b) return "";
    if (JAZYK === "cz" || !BARVY_JMENA[b.id]) return b.nazev;
    return BARVY_JMENA[b.id][JAZYK === "sk" ? 0 : 1];
  }
  function barvaPodleHex(hex) {
    var vse = katalog().barvy || [];
    for (var i = 0; i < vse.length; i++) if (String(vse[i].hex).toLowerCase() === String(hex || "").toLowerCase()) return vse[i];
    return null;
  }

  /*
   * Úprava modelu — „Oblek a postava".
   *
   * Patrik (21. 12.): „toto též nevypadá přehledně a jednotně… nastavení
   * kalhot úplně zapadlo". Dřív byly pod sebou různé druhy voleb — barvy
   * s názvy, bezejmenná kolečka, čipy — a kalhoty schované v rozbalovacím
   * „zvlášť" na konci. Teď je to seznam řádků jako rozbalovací nabídky:
   * každý kus oblečení má svůj řádek s tečkou a názvem barvy, rozbalený
   * je vždy jen jeden. Sako má vypínač „Kalhoty ve stejné barvě", takže
   * oblek jedním klepnutím zůstal, a kalhoty mají vlastní řádek.
   */
  var panelSekce = "";
  var panelNove = "";
  var panelSpojit = null;
  /* Otevřený výběr vlastní barvy (typ kusu) a poslední odstín, ať šedá neztratí tón */
  var panelVlastni = "";
  var vlastniNove = false;
  var vlastniHsv = null;

  function hexNaHsv(hex) {
    var c = String(hex || "").replace("#", "");
    var r = parseInt(c.slice(0, 2), 16) / 255;
    var g = parseInt(c.slice(2, 4), 16) / 255;
    var b = parseInt(c.slice(4, 6), 16) / 255;
    if (isNaN(r) || isNaN(g) || isNaN(b)) return { h: 0, s: 0, v: 0.5 };
    var max = Math.max(r, g, b);
    var min = Math.min(r, g, b);
    var d = max - min;
    var h = 0;
    if (d) {
      if (max === r) h = ((g - b) / d) % 6;
      else if (max === g) h = (b - r) / d + 2;
      else h = (r - g) / d + 4;
      h *= 60;
      if (h < 0) h += 360;
    }
    return { h: h, s: max ? d / max : 0, v: max };
  }
  function hsvNaHex(h, s, v) {
    var c = v * s;
    var x = c * (1 - Math.abs(((h / 60) % 2) - 1));
    var m = v - c;
    var rgb = h < 60 ? [c, x, 0] : h < 120 ? [x, c, 0] : h < 180 ? [0, c, x] : h < 240 ? [0, x, c] : h < 300 ? [x, 0, c] : [c, 0, x];
    return "#" + rgb.map(function (one) {
      var n = Math.round((one + m) * 255);
      return (n < 16 ? "0" : "") + n.toString(16);
    }).join("");
  }

  /*
   * Model při tahu ve výběru barvy: jen plátno, ne seznamy pod ním, a
   * nejvýš jedno skládání naráz (poslední změna se dokreslí po něm).
   */
  var modelBezi = false;
  var modelZnovu = false;
  function prekresliModelBrzy() {
    if (!platno) return;
    if (modelBezi) { modelZnovu = true; return; }
    modelBezi = true;
    var hotovo = function () {
      modelBezi = false;
      if (modelZnovu) { modelZnovu = false; prekresliModelBrzy(); }
    };
    var seznam = zobrazene();
    if (seznam) { nakresliVedle(seznam); setTimeout(hotovo, 80); return; }
    vedleTah++;
    var tah = ++kresliTah;
    nakresli(platno, vzhled(), function () { return tah === kresliTah; }).then(hotovo, hotovo);
  }

  /*
   * Vlastní barva pro puntičkáře (Patrik, 22. 12.: „ten základní výběr je
   * super, ale budou zákazníci, co budou chtít být puntičkáři"). Pod
   * paletou: plocha sytosti a jasu, posuvník odstínu a kód barvy. Model
   * se mění už při tahu; po puštění se barva uloží.
   * nastav(hex, behem) — behem = ještě se táhne.
   */
  function vyberBarvy(hex, nastav) {
    var vychozi = String(hex || "#808080").toLowerCase();
    var hsv = vlastniHsv && vlastniHsv.hex === vychozi ? vlastniHsv : hexNaHsv(vychozi);
    var stav = { h: hsv.h, s: hsv.s, v: hsv.v };
    var omez = function (n) { return Math.max(0, Math.min(1, n)); };
    var box = el("div", "qkb-vlastni");
    var sv = el("div", "qkb-sv");
    sv.tabIndex = 0;
    sv.setAttribute("role", "slider");
    sv.setAttribute("aria-label", t("svPopis"));
    var bod = el("i", "qkb-sv-bod");
    sv.appendChild(bod);
    var posuv = document.createElement("input");
    posuv.type = "range";
    posuv.min = "0";
    posuv.max = "359";
    posuv.step = "1";
    posuv.className = "qkb-odstin-posuv";
    posuv.setAttribute("aria-label", t("odstinBarvy"));
    var radek = el("div", "qkb-vlastni-radek");
    var nahled = el("i", "qkb-vlastni-nahled");
    var pole = el("label", "qkb-hex");
    pole.appendChild(el("span", null, "#"));
    var vstup = document.createElement("input");
    vstup.type = "text";
    vstup.maxLength = 7;
    vstup.spellcheck = false;
    vstup.setAttribute("autocomplete", "off");
    vstup.setAttribute("autocapitalize", "characters");
    vstup.setAttribute("aria-label", t("kodBarvy"));
    pole.appendChild(vstup);
    radek.appendChild(nahled);
    radek.appendChild(pole);
    var hexTed = function () { return hsvNaHex(stav.h, stav.s, stav.v); };
    var obnov = function (bezPole) {
      var hx = hexTed();
      sv.style.backgroundColor = "hsl(" + Math.round(stav.h) + ",100%,50%)";
      bod.style.left = (stav.s * 100) + "%";
      bod.style.top = ((1 - stav.v) * 100) + "%";
      bod.style.background = hx;
      posuv.value = String(Math.round(stav.h));
      nahled.style.background = hx;
      if (!bezPole) vstup.value = hx.slice(1).toUpperCase();
      sv.setAttribute("aria-valuetext", hx.toUpperCase());
    };
    var zmena = function (behem) {
      vlastniHsv = { hex: hexTed(), h: stav.h, s: stav.s, v: stav.v };
      obnov();
      nastav(hexTed(), behem);
    };
    var tahne = false;
    var zUdalosti = function (e) {
      var r = sv.getBoundingClientRect();
      stav.s = omez((e.clientX - r.left) / Math.max(1, r.width));
      stav.v = omez(1 - (e.clientY - r.top) / Math.max(1, r.height));
    };
    sv.addEventListener("pointerdown", function (e) {
      tahne = true;
      try { sv.setPointerCapture(e.pointerId); } catch (x) { /* nic */ }
      zUdalosti(e);
      zmena(true);
      e.preventDefault();
    });
    sv.addEventListener("pointermove", function (e) { if (tahne) { zUdalosti(e); zmena(true); } });
    var pust = function () { if (tahne) { tahne = false; zmena(false); } };
    sv.addEventListener("pointerup", pust);
    sv.addEventListener("pointercancel", pust);
    sv.addEventListener("keydown", function (e) {
      var d = e.shiftKey ? 0.1 : 0.02;
      if (e.key === "ArrowLeft") stav.s = omez(stav.s - d);
      else if (e.key === "ArrowRight") stav.s = omez(stav.s + d);
      else if (e.key === "ArrowUp") stav.v = omez(stav.v + d);
      else if (e.key === "ArrowDown") stav.v = omez(stav.v - d);
      else return;
      e.preventDefault();
      zmena(true);
    });
    sv.addEventListener("keyup", function (e) { if (/^Arrow/.test(e.key)) zmena(false); });
    posuv.addEventListener("input", function () { stav.h = Number(this.value); zmena(true); });
    posuv.addEventListener("change", function () { stav.h = Number(this.value); zmena(false); });
    var zKodu = function (text, celou) {
      var c = String(text).replace(/[^0-9a-f]/gi, "").slice(0, 6);
      if (celou && c.length === 3) c = c.charAt(0) + c.charAt(0) + c.charAt(1) + c.charAt(1) + c.charAt(2) + c.charAt(2);
      if (c.length !== 6) return false;
      var n = hexNaHsv("#" + c);
      if (n.s > 0) stav.h = n.h;
      stav.s = n.s;
      stav.v = n.v;
      return true;
    };
    vstup.addEventListener("input", function () {
      if (!zKodu(this.value, false)) return;
      vlastniHsv = { hex: hexTed(), h: stav.h, s: stav.s, v: stav.v };
      obnov(true);
      nastav(hexTed(), true);
    });
    vstup.addEventListener("change", function () {
      if (zKodu(this.value, true)) zmena(false);
      else obnov();
    });
    vstup.addEventListener("keydown", function (e) { if (e.key === "Enter") { e.preventDefault(); this.blur(); } });
    obnov();
    box.appendChild(sv);
    box.appendChild(posuv);
    box.appendChild(radek);
    return box;
  }
  var SIPKA_DOLU = '<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="m6 9 6 6 6-6"/></svg>';

  function vykresliPanel() {
    var zavoj = okno.querySelector(".qkb-zavoj");
    if (!zavoj) return;
    zavoj.innerHTML = "";
    var v = vzhled();

    var hlava = el("div", "qkb-panel-hlava");
    var zpet = tlac("qkb-zpet", "‹ " + t("zpet"), zavriPanel);
    zpet.setAttribute("aria-label", t("zpet"));
    hlava.appendChild(zpet);
    var text = el("div", "qkb-hlava-text");
    text.appendChild(el("h2", null, t("oblekPostava")));
    text.appendChild(el("div", "qkb-sub", t("oblekPostavaSub")));
    hlava.appendChild(text);
    zavoj.appendChild(hlava);

    function znovu() {
      vykresliScenu();
      prekresli();
      vykresliPanel();
    }

    var postava = postavaPro(v);
    var barvy = katalog().barvy || [];
    var nova = null;

    /* Přepínač o několika polohách (střih, límec, věk) — jeden vzhled pro všechno */
    function segment(nabidka, vybrane, nastav, popisek) {
      var s = el("div", "qkb-segment");
      s.setAttribute("role", "group");
      if (popisek) s.setAttribute("aria-label", popisek);
      for (var i = 0; i < nabidka.length; i++) {
        var b = tlac("qkb-segment-volba", nabidka[i].nazev, (function (id) {
          return function () { nastav(id); };
        })(nabidka[i].id));
        b.setAttribute("aria-pressed", nabidka[i].id === vybrane ? "true" : "false");
        if (nabidka[i].popis) b.setAttribute("title", nabidka[i].popis);
        s.appendChild(b);
      }
      return s;
    }

    /* Skupina řádků v jedné kartě s nadpisem */
    function skupina(nadpis) {
      zavoj.appendChild(el("div", "qkb-skupina", nadpis));
      var k = el("div", "qkb-karta-voleb");
      zavoj.appendChild(k);
      return k;
    }

    /*
     * Jeden řádek: název, souhrn (tečka barvy a text) a šipka. Klepnutí
     * ho rozbalí a ostatní sbalí. hex null = bez tečky, "" = tečka „bez".
     */
    function sekce(kam, id, nadpis, hex, souhrn, obsah) {
      var otevrena = panelSekce === id;
      var s = el("div", "qkb-sekce");
      s.setAttribute("data-sekce", id);
      if (otevrena) s.setAttribute("data-otevrena", "1");
      var h = tlac("qkb-sekce-hlava", null, function () {
        panelSekce = otevrena ? "" : id;
        panelNove = panelSekce;
        vykresliPanel();
      });
      h.setAttribute("aria-expanded", otevrena ? "true" : "false");
      h.appendChild(el("span", "qkb-sekce-nazev", nadpis));
      var hodnota = el("span", "qkb-sekce-hodnota");
      var tecka = null;
      if (hex !== null) {
        tecka = el("i", hex ? "qkb-tecka" : "qkb-tecka qkb-tecka-bez");
        if (hex) tecka.style.background = hex;
        hodnota.appendChild(tecka);
      }
      var popis = el("span", "qkb-sekce-text", souhrn);
      hodnota.appendChild(popis);
      h.appendChild(hodnota);
      var sipka = el("span", "qkb-sekce-sipka");
      sipka.innerHTML = SIPKA_DOLU;
      h.appendChild(sipka);
      s.appendChild(h);
      if (otevrena) {
        var o = el("div", "qkb-sekce-obsah" + (panelNove === id ? " qkb-nove" : ""));
        obsah(o, popis, tecka);
        s.appendChild(o);
        if (panelNove === id) nova = s;
      }
      kam.appendChild(s);
    }

    /* Kalhoty jdou se sakem, dokud je zákazník neobarví jinak */
    function spojeno() {
      if (panelSpojit !== null) return panelSpojit;
      return !v.kusy.sako || !v.kusy.kalhoty || v.kusy.sako.hex === v.kusy.kalhoty.hex;
    }

    /* Řádek jednoho kusu kulisy: barvy (s „bez" u nepovinných) a střih */
    function kusSekce(kam, typ) {
      var def = defVrstvy(typ);
      if (!def) return;
      var varianty2 = (def.varianty || []).filter(function (one) {
        return postava && vrstvaPro(postava.id, typ, one.id);
      });
      if (!varianty2.length) return;
      var kus = v.kusy[typ];
      var souhrnKusu = function () {
        var k2 = v.kusy[typ];
        var c = [];
        if (!k2) return t("bez");
        var b = barvaPodleHex(k2.hex);
        c.push(b ? nazevBarvy(b) : t("vlastniBarva"));
        if (varianty2.length > 1) {
          for (var iv = 0; iv < varianty2.length; iv++) if (varianty2[iv].id === k2.varianta) c.push(varianty2[iv].nazev);
        }
        if (typ === "sako" && !sakoVidi(v)) c.push(t("skryte"));
        return c.join(" · ");
      };
      sekce(kam, typ, nazevVrstvy(typ), kus ? kus.hex : "", souhrnKusu(), function (o, popis, tecka) {
        /* Barva kusu — z palety, nebo vlastní (behem = ještě se táhne, panel se nepřekresluje) */
        var nastavBarvu = function (hex, behem) {
          var stary = v.kusy[typ];
          var staryHex = stary ? stary.hex : "";
          var platna = stary && varianty2.some(function (one) { return one.id === stary.varianta; });
          var sKalhotami = typ === "sako" && spojeno();
          v.kusy[typ] = { varianta: platna ? stary.varianta : varianty2[0].id, hex: hex };
          if (typ === "sako") {
            if (v.sako === "skryto") v.sako = "auto";
            if (sKalhotami && defVrstvy("kalhoty")) {
              var defK = defVrstvy("kalhoty");
              v.kusy.kalhoty = { varianta: (v.kusy.kalhoty && v.kusy.kalhoty.varianta) || (defK.varianty && defK.varianty[0] ? defK.varianty[0].id : "oblekove"), hex: hex };
              /* Vesta v barvě obleku jde s ním */
              if (v.kusy.vesta && v.kusy.vesta.hex === staryHex) v.kusy.vesta.hex = hex;
            }
          }
          if (typ === "kalhoty") panelSpojit = null;
          if (behem) {
            if (tecka) { tecka.className = "qkb-tecka"; tecka.style.background = hex; }
            if (popis) popis.textContent = souhrnKusu();
            prekresliModelBrzy();
          } else znovu();
        };
        var radek = barvyRadek(kus ? kus.hex : "", function (hex) { nastavBarvu(hex, false); }, barvy);
        if (def.nepovinna) {
          var bez = tlac("qkb-barva qkb-barva-bez", null, function () { delete v.kusy[typ]; znovu(); });
          bez.setAttribute("title", t("bez"));
          bez.setAttribute("aria-label", t("bez"));
          bez.setAttribute("aria-pressed", kus ? "false" : "true");
          radek.insertBefore(bez, radek.firstChild);
        }
        o.appendChild(radek);
        /*
         * Pod paletou tlačítko „Vlastní barva" s duhovou tečkou — s popisem,
         * ať je jasné, co dělá (samotné duhové kolečko v paletě bylo
         * hádankou). Když je barva vlastní, ukazuje ji i s kódem.
         */
        var vlastni = kus && !barvaPodleHex(kus.hex) ? kus.hex : "";
        var otevreny = panelVlastni === typ;
        var duha = tlac("qkb-vlastni-tlac", null, function () {
          panelVlastni = otevreny ? "" : typ;
          vlastniNove = !otevreny;
          vykresliPanel();
        });
        var duhaTecka = el("i", "qkb-duha");
        if (vlastni) { duhaTecka.style.setProperty("--qkb-vlastni", vlastni); duhaTecka.setAttribute("data-ma", "1"); }
        duha.appendChild(duhaTecka);
        duha.appendChild(el("span", null, t("vlastniBarva") + (vlastni ? " · " + vlastni.slice(1).toUpperCase() : "")));
        var sip = el("span", "qkb-vlastni-sipka");
        sip.innerHTML = SIPKA_DOLU;
        duha.appendChild(sip);
        duha.setAttribute("aria-expanded", otevreny ? "true" : "false");
        duha.setAttribute("aria-pressed", vlastni ? "true" : "false");
        o.appendChild(duha);
        if (otevreny) o.appendChild(vyberBarvy(kus ? kus.hex : (barvy[0] ? barvy[0].hex : "#808080"), nastavBarvu));
        if (varianty2.length > 1 && kus) {
          o.appendChild(segment(varianty2, kus.varianta, function (id) { v.kusy[typ].varianta = id; znovu(); }, nazevVrstvy(typ)));
        }
        if (typ === "sako" && kus && v.kusy.kalhoty) {
          var zap = spojeno();
          var spojit = tlac("qkb-spojit", null, function () {
            panelSpojit = !zap;
            if (panelSpojit && v.kusy.sako) v.kusy.kalhoty.hex = v.kusy.sako.hex;
            znovu();
          });
          spojit.setAttribute("aria-pressed", zap ? "true" : "false");
          spojit.appendChild(el("span", null, t("kalhotyStejne")));
          spojit.appendChild(el("i", "qkb-spinac"));
          o.appendChild(spojit);
        }
      });
    }

    /* 1. Oblek: sako, kalhoty, košile, vesta — každý kus svůj řádek */
    var oblek = skupina(t("oblek"));
    kusSekce(oblek, "sako");
    kusSekce(oblek, "kalhoty");
    kusSekce(oblek, "kosile");
    if (!sRegatou(v)) kusSekce(oblek, "vesta");
    if (!oblek.firstChild) {
      oblek.parentNode.removeChild(oblek.previousSibling);
      oblek.parentNode.removeChild(oblek);
    }

    /* 2. Postava: kdo to zkouší (jen nakreslené věky), stavba těla a výška */
    var postavy = (DATA && DATA.postavy) || [];
    var veky = (katalog().veky || []).filter(function (one) {
      for (var i = 0; i < postavy.length; i++) if (postavy[i].vek === one.id) return true;
      return false;
    });
    var tela = (katalog().tela || []).filter(function (one) {
      for (var i = 0; i < postavy.length; i++) if (postavy[i].vek === v.vek && postavy[i].telo === one.id) return true;
      return false;
    });
    var meze = [140, 205];
    var vsechnyVeky = katalog().veky || [];
    var nazevVeku = "";
    for (var iv2 = 0; iv2 < vsechnyVeky.length; iv2++) {
      if (vsechnyVeky[iv2].id !== v.vek) continue;
      if (vsechnyVeky[iv2].vyska) meze = vsechnyVeky[iv2].vyska;
      nazevVeku = vsechnyVeky[iv2].nazev;
    }
    var nazevTela = "";
    for (var it = 0; it < tela.length; it++) if (tela[it].id === v.telo) nazevTela = tela[it].nazev;
    var kdoSouhrn = function () {
      var c = [];
      if (nazevVeku) c.push(nazevVeku);
      if (tela.length > 1 && nazevTela) c.push(nazevTela);
      c.push(v.vyskaCm + " cm");
      return c.join(" · ");
    };
    var postavaKarta = skupina(t("skupinaPostava"));
    sekce(postavaKarta, "kdo", t("vek"), null, kdoSouhrn(), function (o, popis) {
      if (veky.length > 1) o.appendChild(segment(veky, v.vek, function (id) { zmenVek(id); znovu(); }, t("vek")));
      if (tela.length > 1) o.appendChild(segment(tela, v.telo, function (id) { v.telo = id; znovu(); }, t("telo")));
      var vyska = el("div", "qkb-vyska");
      var radekV = el("div", "qkb-vyska-hlava");
      radekV.appendChild(el("span", null, t("vyska")));
      var hodnotaV = el("b", null, v.vyskaCm + " cm");
      radekV.appendChild(hodnotaV);
      vyska.appendChild(radekV);
      var rozsah = document.createElement("input");
      rozsah.type = "range";
      rozsah.min = String(meze[0]);
      rozsah.max = String(meze[1]);
      rozsah.value = String(v.vyskaCm);
      rozsah.setAttribute("aria-label", t("vyska"));
      rozsah.addEventListener("input", function () {
        v.vyskaCm = Number(this.value);
        hodnotaV.textContent = v.vyskaCm + " cm";
        popis.textContent = kdoSouhrn();
      });
      rozsah.addEventListener("change", function () { prekresli(); });
      vyska.appendChild(rozsah);
      vyska.appendChild(el("p", "qkb-sekce-rada", t("vyskaProc")));
      o.appendChild(vyska);
    });

    var pata = el("div", "qkb-panel-pata");
    pata.appendChild(tlac("qkb-kosik", t("hotovo"), zavriPanel));
    zavoj.appendChild(pata);
    panelNove = "";
    if (nova) ukazSekci(nova);
    if (vlastniNove) {
      vlastniNove = false;
      var vyber = zavoj.querySelector(".qkb-vlastni");
      if (vyber) ukazSekci(vyber);
    }
  }

  /*
   * Rozbalený řádek celý na očích — nad patou s Hotovo a pod modelem.
   * Na telefonu se model při posunu zmenšuje a jeho spodek jede
   * s obsahem (sbalScenu), takže se hlídá, kde bude spodek modelu až
   * **po** posunu, ne teď.
   */
  function ukazSekci(s) {
    var telo = okno && okno.querySelector(".qkb-telo");
    var pravy = okno && okno.querySelector(".qkb-pravy");
    var kde = pravy && pravy.scrollHeight > pravy.clientHeight + 1 ? pravy : telo;
    if (!kde) return;
    var r = s.getBoundingClientRect();
    var pata = okno.querySelector(".qkb-panel-pata");
    var dolni = pata ? pata.getBoundingClientRect().top : kde.getBoundingClientRect().bottom;
    var navic = r.bottom + 8 - dolni;
    if (navic <= 0) return;
    var s0 = kde.scrollTop;
    var scena = kde === telo ? okno.querySelector(".qkb-scena") : null;
    var horniTed = kde.getBoundingClientRect().top;
    var spodekSceny = function (posun) {
      if (!scena) return horniTed;
      var H = scena.offsetHeight;
      var nahore = scena.getBoundingClientRect().top;
      if (!jeMobil() || H <= 120 || scena.getAttribute("data-lupa") === "1") return nahore + H;
      var dil = Math.max(0, Math.min(1, posun / (H * (1 - SBALENI_MIN))));
      return nahore + H * (1 - (1 - SBALENI_MIN) * dil);
    };
    /* Nejdál tak, aby nadpis řádku zůstal pod modelem */
    var o = navic;
    while (o > 0 && r.top - o < spodekSceny(s0 + o) + 6) o -= 4;
    if (o > 0) kde.scrollTop = s0 + o;
  }

  /* ----------------------------------------------------------- pata */

  /** Vzhledy, které se kupují spolu: aktivní a k němu spojený setem pro tátu a syna. */
  function skupinaNakupu() {
    var v0 = vzhled();
    var out = [v0];
    if (!v0.spolu) return out;
    for (var i = 0; i < varianty.length; i++) {
      var v = varianty[i];
      if (v === v0 || v.spolu !== v0.spolu) continue;
      var ma = false;
      for (var typ in v.kusy) if (Object.prototype.hasOwnProperty.call(v.kusy, typ) && v.kusy[typ] && v.kusy[typ].produkt === v0.spolu) ma = true;
      if (ma) out.push(v);
    }
    return out;
  }

  /** Co se kupuje: ze skupiny vzhledů (bez parametru aktivní a spojený setem pro tátu a syna). */
  function kNakupu(vzhledy) {
    var out = [];
    var poradi = katalog().poradi || [];
    var skupina = vzhledy || skupinaNakupu();
    /* Set pro tátu a syna je ve dvou vzhledech, ale kupuje se jednou */
    var spolecne = {};
    for (var sv = 0; sv < skupina.length; sv++) if (skupina[sv].spolu) spolecne[skupina[sv].spolu] = (spolecne[skupina[sv].spolu] || 0) + 1;
    var pridej = function (kus) {
      if (!kus || !kus.produkt || jeDilSady(kus)) return;
      var pocet = pocetKusu(kus);
      if (pocet === 0) return;
      var p = produkt(kus.produkt);
      if (!p) return;
      var spolu = spolecne[p.kod] > 1 ? p.kod : "";
      if (spolu) {
        for (var j = 0; j < out.length; j++) {
          if (out[j].produkt.kod !== spolu) continue;
          out[j].pocet = Math.max(out[j].pocet, pocet);
          if (!out[j].velikost && kus.velikost) out[j].velikost = kus.velikost;
          return;
        }
      }
      out.push({ produkt: p, pocet: pocet, velikost: kus.velikost });
    };
    for (var s = 0; s < skupina.length; s++) {
      for (var i = 0; i < poradi.length; i++) pridej(skupina[s].kusy[poradi[i]]);
      /* Schované kusy, které zákazník kupuje taky (hlavní kus sady, nebo přidaný počet) */
      var sk = skupina[s].skryte || {};
      for (var typS in sk) if (Object.prototype.hasOwnProperty.call(sk, typS)) pridej(sk[typS]);
      /* Doplňky mimo model: stejný kus ve dvou vzhledech se sečte */
      var ex = skupina[s].extra || {};
      for (var kodE in ex) {
        if (!Object.prototype.hasOwnProperty.call(ex, kodE) || !(ex[kodE] > 0)) continue;
        var e = extraKod(kodE);
        if (!e) continue;
        var uz = null;
        for (var je = 0; je < out.length; je++) if (out[je].produkt.kod === e.kod) uz = out[je];
        if (uz) uz.pocet += ex[kodE];
        else out.push({ produkt: e, pocet: ex[kodE], velikost: "" });
      }
    }
    return out;
  }

  function vykresliPatu() {
    var pata = okno.querySelector(".qkb-pata");
    pata.innerHTML = "";
    var nakup = kNakupu();
    var suma = 0;
    var kusu = 0;
    for (var i = 0; i < nakup.length; i++) {
      suma += nakup[i].produkt.cenaCislo * nakup[i].pocet;
      kusu += nakup[i].pocet;
    }
    var vlevo = el("div", "qkb-suma");
    vlevo.appendChild(el("b", null, cena(suma)));
    var skupina = skupinaNakupu();
    var popisSumy = t("celkem") + " · " + kusu + " " + (JAZYK === "en" ? "pcs" : "ks");
    if (skupina.length > 1) {
      var jmena = [];
      var poradiSk = [];
      for (var js = 0; js < skupina.length; js++) poradiSk.push(varianty.indexOf(skupina[js]));
      poradiSk.sort(function (a, b) { return a - b; });
      for (var jp = 0; jp < poradiSk.length; jp++) jmena.push(nazevVzhledu(poradiSk[jp]));
      popisSumy = t("zaOba", { n: jmena.join(" + ") }) + " · " + kusu + " " + (JAZYK === "en" ? "pcs" : "ks");
    }
    vlevo.appendChild(el("span", "qkb-sub", popisSumy));
    /*
     * Co už zákazník má (sleva s kódem, doprava zdarma), patří k ceně —
     * ne jako další řádek nad ní. Patrik (20. 12.): „když se toho dole
     * zobrazuje hodně, je minimální prostor pro střední část". Řádek nad
     * cenou mluví jen o tom, co je dál (další stupeň, doprava).
     */
    var mamSlevu = kusu > 0 ? stavSlevy(suma, kusu).mam : null;
    if (mamSlevu) vlevo.appendChild(stitekSlevy(mamSlevu));
    else if (kusu > 0 && limitDopravy() && suma >= limitDopravy()) vlevo.appendChild(stitekSlevy(null));
    pata.appendChild(vlevo);

    var tlacitko = tlac("qkb-kosik", t("doKosiku"), function () { kosikSVolbou(nakup, suma, tlacitko); });
    if (nakup.length === 0) tlacitko.disabled = true;
    pata.appendChild(tlacitko);
    var pob = pobidka(suma, kusu);
    if (pob) pata.insertBefore(pob, pata.firstChild);
  }

  /*
   * Víc vzhledů (Patrik, 21. 12.: „po kliknutí do košíku by se mělo dát
   * na výběr, zda vložit jen aktuální model, nebo všechny vzhledy").
   * Hlavní volba podle toho, jestli jsou vzhledy pro různé modely (táta
   * a syn, svědci — kupuje se všechno), nebo varianty pro jednoho (vybírá
   * si — vkládá se ten otevřený).
   */
  function vzhledySNakupem() {
    var out = [];
    for (var i = 0; i < varianty.length; i++) if (kNakupu([varianty[i]]).length) out.push(varianty[i]);
    return out;
  }
  function kosikSVolbou(nakup, suma, tlacitko) {
    var vse = vzhledySNakupem();
    var skupina = skupinaNakupu();
    var mimo = vse.filter(function (v) { return skupina.indexOf(v) < 0; });
    if (!mimo.length || !nakup.length) { doKosiku(nakup, tlacitko); return; }
    var nakupVse = kNakupu(vse);
    var sumaVse = 0;
    for (var i = 0; i < nakupVse.length; i++) sumaVse += nakupVse[i].produkt.cenaCislo * nakupVse[i].pocet;
    var modely = {};
    for (var j = 0; j < vse.length; j++) modely[vse[j].vek + "|" + vse[j].telo + "|" + vse[j].vyskaCm] = 1;
    var ruzne = Object.keys(modely).length > 1;
    var volbaVse = { text: t("kosikVse", { n: vse.length }) + " · " + cena(sumaVse), hlavni: ruzne, akce: function () { doKosiku(nakupVse, tlacitko); } };
    var volbaTento = { text: t("kosikTento") + " · " + cena(suma), hlavni: !ruzne, akce: function () { doKosiku(nakup, tlacitko); } };
    zeptejSe(t("kosikNadpis"), t("kosikText", { n: vse.length }), (ruzne ? [volbaVse, volbaTento] : [volbaTento, volbaVse]).concat([{ text: t("zrusit"), akce: function () { /* nic */ } }]));
  }

  /** Jak se vybraná velikost jmenuje — podle toho se hledá na stránce. */
  function popisVelikosti(p, kod) {
    var s = (p && p.velikostiSeznam) || [];
    for (var i = 0; i < s.length; i++) if (s[i].kod === kod) return s[i].popis;
    return "";
  }

  function doKosiku(nakup, tlacitko) {
    if (nakup.length === 0) return;
    tlacitko.disabled = true;
    tlacitko.textContent = t("vkladam");
    var hotovo = 0;
    var neslo = [];
    var postupne = Promise.resolve();
    for (var i = 0; i < nakup.length; i++) {
      postupne = postupne.then((function (co) {
        return function () {
          return vlozKus(co.produkt, co.pocet, popisVelikosti(co.produkt, co.velikost))
            .then(function (ok) { if (ok) hotovo += 1; else neslo.push(co); });
        };
      })(nakup[i]));
    }
    postupne.then(function () {
      tlacitko.disabled = false;
      tlacitko.textContent = t("doKosiku");
      if (hotovo === 0) {
        /*
         * Když vložení neprojde, zákazník nemá zůstat u ničeho: otevře
         * se stránka produktu, kde si ho přidá sám. U velikostí je to
         * stejně to jediné, co je vždycky spolehlivé.
         */
        hlaska(t("chyba"));
        if (neslo.length && neslo[0].produkt.url) location.href = neslo[0].produkt.url;
        return;
      }
      hlaska(t("vlozeno") + ": " + hotovo + (neslo.length ? " · " + neslo.length + "×" + t("chyba") : ""));
      vlozenoDoKosiku = true;
      var odkaz = kosikOdkaz();
      var pata = okno.querySelector(".qkb-pata");
      pata.innerHTML = "";
      /* Sleva, na kterou zákazník dosáhl, se mu připomene i s kódem — jinak ho v košíku zapomene */
      var kusuVKosiku = 0;
      var sumaVKosiku = 0;
      for (var iv = 0; iv < nakup.length; iv++) { kusuVKosiku += nakup[iv].pocet; sumaVKosiku += nakup[iv].produkt.cenaCislo * nakup[iv].pocet; }
      var dosazena = stavSlevy(sumaVKosiku, kusuVKosiku).mam;
      if (dosazena) {
        var pobK = el("div", "qkb-pobidka");
        pobK.appendChild(kodSlevy(dosazena, true));
        pata.appendChild(pobK);
      }
      var vlevo = el("div", "qkb-suma");
      vlevo.appendChild(el("b", null, t("vlozeno")));
      vlevo.appendChild(el("span", "qkb-sub", hotovo + " × " + t("doKosiku")));
      pata.appendChild(vlevo);
      pata.appendChild(tlac("qkb-kosik", t("kosik"), function () {
        location.href = odkaz || "/kosik";
      }));
    });
  }

  /* ---------------------------------------------------------- prodej */

  /*
   * Sleva za víc kusů, doprava zdarma a vzhled e-mailem. Patrik (5. 12.):
   * „promysli jak přimět zákazníka vložit do košíku co nejvíce … nabídka
   * kupónů, když člověk vloží na model a koupí ještě něco dalšího …
   * možnost si vzhledy poslat mailem". Všechno se nastavuje v aplikaci a
   * přijde v datech kabiny; když nastavené není, kabina vypadá jako dřív.
   *
   * Zásada: jen pravdivé pobídky. Žádné odpočty, které se po obnovení
   * stránky vrátí, ani „poslední kus", který poslední není — zákazník
   * svatebních doplňků se vrací a podvod by poznal.
   */
  function prodej() { return nastaveni().prodej || {}; }

  function proJazyk(hodnota) {
    if (!hodnota) return "";
    if (typeof hodnota === "string") return hodnota;
    return String(hodnota[JAZYK] || hodnota.cz || "");
  }

  function doplnku(n) {
    if (JAZYK === "en") return n + (n === 1 ? " more accessory" : " more accessories");
    if (JAZYK === "sk") return n + (n === 1 ? " doplnok" : n < 5 ? " doplnky" : " doplnkov");
    return n + (n === 1 ? " doplněk" : n < 5 ? " doplňky" : " doplňků");
  }

  /*
   * Stupně slevy. Patrik (20. 12.): slevy se u nás dávají od hodnoty
   * objednávky, ne za počet kusů. Stupeň má částku pro každý trh („od");
   * starší nastavení „od N kusů" platí dál, dokud se mu částka nezadá.
   * Kód je nepovinný — automatická sleva Upgates se v košíku odečte sama.
   */
  function stupneSlevy() {
    var s = prodej().stupne || [];
    var out = [];
    for (var i = 0; i < s.length; i++) {
      var od = Math.round(Number(s[i] && s[i].od && s[i].od[JAZYK]) || 0);
      var kusu = Math.round(Number(s[i] && s[i].kusu) || 0);
      var kod = proJazyk(s[i] && s[i].kod);
      var sleva = proJazyk(s[i] && s[i].sleva);
      if (!sleva) continue;
      if (od > 0) out.push({ od: od, kusu: 0, kod: kod, sleva: sleva });
      else if (kusu > 0 && !(s[i].od && (s[i].od.cz || s[i].od.sk || s[i].od.en))) out.push({ od: 0, kusu: kusu, kod: kod, sleva: sleva });
    }
    out.sort(function (a, b) { return (a.od - b.od) || (a.kusu - b.kusu); });
    return out;
  }

  /** Dosažený a další stupeň; „chybi" v měně (nebo v kusech u starších stupňů) a jak daleko to je (0–1). */
  function stavSlevy(suma, kusu) {
    var s = stupneSlevy();
    var mam = null;
    var dalsi = null;
    for (var i = 0; i < s.length; i++) {
      var splneno = s[i].od ? suma >= s[i].od : kusu >= s[i].kusu;
      if (splneno) mam = s[i];
      else if (!dalsi) dalsi = s[i];
    }
    var chybi = 0;
    var daleko = 1;
    if (dalsi) {
      chybi = dalsi.od ? dalsi.od - suma : dalsi.kusu - kusu;
      daleko = dalsi.od ? chybi / dalsi.od : chybi / dalsi.kusu;
    }
    return { mam: mam, dalsi: dalsi, chybi: chybi, daleko: daleko };
  }

  /*
   * Smí kabina teď o další slevě mluvit? Ne hned od prvního kliknutí:
   * sleva na zlatém podnose učí čekat na slevu a bere marži i těm, kdo by
   * koupili tak jako tak. Až když chybí málo (efekt blízkého cíle), nebo
   * při odchodu — podle nastavení v aplikaci.
   */
  function smiMluvitOSleve(stav, priOdchodu) {
    if (!stav.dalsi) return false;
    var rezim = prodej().ukazatSlevu || "blizko";
    if (rezim === "vzdy") return true;
    if (priOdchodu) return stav.daleko <= 0.5;
    if (rezim === "odchod") return false;
    var blizko = Math.max(5, Math.min(90, Number(prodej().blizko) || 30)) / 100;
    return stav.daleko <= blizko;
  }

  function limitDopravy() {
    var d = prodej().doprava || {};
    var x = Number(d[JAZYK]) || 0;
    return x > 0 ? x : 0;
  }

  function zkopiruj(text, zprava) {
    var hotovo = function () { hlaska(zprava); };
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(text).then(hotovo, function () { hlaska(text); });
    } else {
      hlaska(text);
    }
  }

  /*
   * Pata s pobídkou (Patrik, 20. 12.: „toto by zasloužilo trochu více
   * design práce"). Řádek = ikona (dodávka, štítek, fajfka) a krátká věta
   * s tučnou částkou na jeden řádek, pod ní tenký proužek a pod ním —
   * jen když dává smysl — karta doplňku s obrázkem, názvem a „＋ Přidat".
   */
  var IKONY_POBIDKY = {
    doprava: '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3 6.5h11v9H3zM14 9.5h3.6l3.4 3.4v2.6h-7"/><circle cx="7" cy="17.5" r="1.8"/><circle cx="17.5" cy="17.5" r="1.8"/></svg>',
    sleva: '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M3.5 12.6V4.5a1 1 0 0 1 1-1h8.1l8 8a1.4 1.4 0 0 1 0 2l-7.1 7.1a1.4 1.4 0 0 1-2 0z"/><circle cx="8.3" cy="8.3" r="1.4"/></svg>',
    mam: '<svg viewBox="0 0 24 24" width="18" height="18" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="9"/><path d="m8 12.3 2.7 2.7L16 9.6"/></svg>'
  };

  /** Věta z překladu s jednou hodnotou tučně („Ještě <b>313 Kč</b> a máte slevu 10 %.") */
  function vetaSTucnym(klic, nahrady, tucne) {
    var znacka = "\u0001";
    var n = {};
    for (var k in nahrady) if (Object.prototype.hasOwnProperty.call(nahrady, k)) n[k] = nahrady[k] === tucne ? znacka : nahrady[k];
    var dily = t(klic, n).split(znacka);
    var span = el("span", "qkb-pobidka-text");
    for (var i = 0; i < dily.length; i++) {
      if (i) span.appendChild(el("b", null, tucne));
      if (dily[i]) span.appendChild(document.createTextNode(dily[i]));
    }
    return span;
  }

  function radekPobidky(druh, text, podil, doplnek) {
    var hotovo = druh === "mam";
    var r = el("div", "qkb-pobidka-radek" + (hotovo ? " qkb-pobidka-mam" : ""));
    r.setAttribute("data-druh", druh);
    var hlava = el("div", "qkb-pobidka-hlava");
    var ikona = el("span", "qkb-pobidka-ikona");
    ikona.innerHTML = IKONY_POBIDKY[druh] || IKONY_POBIDKY.sleva;
    hlava.appendChild(ikona);
    hlava.appendChild(text);
    r.appendChild(hlava);
    if (!hotovo && podil != null) r.appendChild(prouzek(podil));
    if (doplnek) r.appendChild(tlacitkoDoplnku(doplnek));
    return r;
  }

  function kodSlevy(stupen, plny) {
    if (!stupen.kod) {
      /* Automatická sleva od hodnoty objednávky — žádný kód, jen ujištění */
      return radekPobidky("mam", el("span", "qkb-pobidka-text", t("slevaMate", { s: stupen.sleva }) + " " + t("slevaSama")), null, null);
    }
    var radek = radekPobidky("mam", el("span", "qkb-pobidka-text", t("slevaMate", { s: stupen.sleva }) + (plny ? " " + t("slevaKod") + ":" : "")), null, null);
    var kod = tlac("qkb-kod", stupen.kod + " · " + t("kopirovat"), function () { zkopiruj(stupen.kod, t("kodZkopirovan")); });
    kod.setAttribute("aria-label", t("kopirovat") + " " + stupen.kod);
    radek.querySelector(".qkb-pobidka-hlava").appendChild(kod);
    return radek;
  }

  /** Zelený štítek pod cenou: „✓ Máte slevu 15 %" a kód (klepnutím do schránky), nebo „✓ Doprava zdarma je vaše". */
  function stitekSlevy(stupen) {
    var box = el("div", "qkb-suma-mam");
    var ikona = el("span", "qkb-suma-mam-ikona");
    ikona.innerHTML = IKONY_POBIDKY.mam;
    box.appendChild(ikona);
    var veta = stupen ? t("slevaMate", { s: stupen.sleva }) : t("dopravaMate");
    box.appendChild(el("span", "qkb-suma-mam-text", String(veta).replace(/[.!]\s*$/, "")));
    if (stupen && stupen.kod) {
      var kod = tlac("qkb-kod qkb-kod-maly", stupen.kod, function () { zkopiruj(stupen.kod, t("kodZkopirovan")); });
      kod.setAttribute("title", t("slevaKod") + " · " + t("kopirovat"));
      kod.setAttribute("aria-label", t("kopirovat") + " " + stupen.kod);
      var kopie = el("span", "qkb-kod-ikona");
      kopie.innerHTML = '<svg viewBox="0 0 24 24" width="13" height="13" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="8" y="8" width="12" height="12" rx="2"/><path d="M16 8V5a1 1 0 0 0-1-1H5a1 1 0 0 0-1 1v10a1 1 0 0 0 1 1h3"/></svg>';
      kod.appendChild(kopie);
      box.appendChild(kod);
    } else if (stupen) {
      box.setAttribute("title", t("slevaSama"));
    }
    return box;
  }

  function prouzek(hotovo) {
    var p = el("div", "qkb-prouzek");
    var v = el("i");
    v.style.width = Math.max(6, Math.min(100, Math.round(hotovo * 100))) + "%";
    p.appendChild(v);
    return p;
  }

  /*
   * Doplněk „do hranice". Místo holé věty „chybí 351 Kč" kabina nabídne
   * konkrétní kus, který vzhled doplní a hranici přeskočí: nejdřív ve
   * stejné látce (kapesníček k motýlku), pak to, co radí poradce, pak cokoli,
   * co na modelu ještě chybí a barevně ladí. Nejlevnější, který stačí;
   * když žádný nestačí, ten nejdražší (aspoň se přiblíží). Nic, co by
   * vyměnilo kus na modelu — doplňuje se, ne přemlouvá.
   */
  function doplnekDo(chybi) {
    var v = vzhled();
    var kandidati = doplnkyKeVzhledu(v);
    /*
     * Kus ve stejné látce vede, i když hranici sám nepřeskočí: je to to,
     * co zákazník ke svému kusu hledá. Jinak nejlevnější z dobře ladících,
     * který hranici přeskočí — nikoli kus za trojnásobek chybějící částky.
     */
    var vybrat = function (seznam) {
      var stacilo = null;
      var nejdrazsi = null;
      for (var i = 0; i < seznam.length; i++) {
        var p = seznam[i].produkt;
        if (!p.cenaCislo) continue;
        if (p.cenaCislo >= chybi && (!stacilo || p.cenaCislo < stacilo.produkt.cenaCislo)) stacilo = seznam[i];
        if (!nejdrazsi || p.cenaCislo > nejdrazsi.produkt.cenaCislo) nejdrazsi = seznam[i];
      }
      return stacilo || nejdrazsi;
    };
    var latkou = kandidati.filter(function (k) { return k.latka; });
    if (latkou.length) return vybrat(latkou);
    /*
     * Pak doplněk mimo model ve stejné látce (manžetové knoflíčky
     * k motýlku). Stuha pro partnerku jen když nic jiného — v patě vedle
     * „ještě 272 Kč do slevy" by u pánského vzhledu působila divně.
     */
    var mimoLatkou = extraKeVzhledu(v).filter(function (k) { return k.latka && k.produkt.druh !== "stuha"; });
    if (!mimoLatkou.length) mimoLatkou = extraKeVzhledu(v).filter(function (k) { return k.latka; });
    if (mimoLatkou.length) return vybrat(mimoLatkou);
    var dobre = kandidati.slice(0, 24).filter(function (k) { return k.produkt.cenaCislo <= chybi * 2 + 200; });
    return vybrat(dobre.length ? dobre : kandidati.slice(0, 24));
  }

  function tlacitkoDoplnku(k) {
    var p = k.produkt;
    var b = tlac("qkb-doplnek", null, function () { if (k.extra) pridejExtra(p); else nasad(p); });
    if (p.obrazek) {
      var img = document.createElement("img");
      img.src = p.obrazek;
      img.alt = "";
      img.loading = "lazy";
      b.appendChild(img);
    } else {
      b.appendChild(el("span", "qkb-doplnek-bez"));
    }
    var txt = el("span", "qkb-doplnek-text");
    txt.appendChild(el("b", null, k.extra ? nazevDruhuExtra(p.druh) : nazevDruhu(p.typ, p)));
    var drobne = el("small", null, p.cena);
    /* Na telefonu se „ve stejné látce" nevejde — látku ukáže obrázek */
    if (k.latka) drobne.appendChild(el("span", "qkb-doplnek-latka", " · " + t("veStejneLatce")));
    txt.appendChild(drobne);
    b.appendChild(txt);
    var plus = el("span", "qkb-doplnek-plus");
    plus.appendChild(el("i", null, "＋"));
    plus.appendChild(el("span", "qkb-doplnek-plus-text", " " + t("pridat")));
    b.appendChild(plus);
    b.setAttribute("title", p.nazev);
    b.setAttribute("aria-label", t("pridat") + ": " + p.nazev + ", " + p.cena);
    return b;
  }

  /** Doplněk ukázat, jen když opravdu pomůže: stejná látka, nebo pokryje aspoň dvě pětiny mezery */
  function doplnekStoji(k, chybi) {
    return !!k && (k.latka || k.produkt.cenaCislo >= chybi * 0.4);
  }

  /**
   * Řádek nad tlačítkem do košíku. Jedna zpráva, ne tři: dosažená sleva,
   * pak sleva, ke které chybí málo, pak doprava zdarma. U zprávy „kolik
   * chybí" je hned kus, který to doplní. Na počítači se vejdou dvě.
   */
  function pobidka(suma, kusu) {
    var s = stavSlevy(suma, kusu);
    var limit = limitDopravy();
    var radky = [];
    /* Dosažená sleva je u ceny (stitekSlevy) — tady jen to, co je dál: další stupeň, doprava */
    var max = jeMobil() ? 1 : 2;
    var bylDoplnek = false;
    if (kusu > 0 && smiMluvitOSleve(s, false) && radky.length < max) {
      var dop = null;
      var text;
      if (s.dalsi.od) {
        text = vetaSTucnym("slevaBlizko", { c: cena(s.chybi), s: s.dalsi.sleva }, cena(s.chybi));
        dop = doplnekDo(s.chybi);
        if (!doplnekStoji(dop, s.chybi)) dop = null;
      } else {
        text = el("span", "qkb-pobidka-text", t("slevaChybi", { n: doplnku(s.chybi), s: s.dalsi.sleva }));
      }
      var r = radekPobidky("sleva", text, s.dalsi.od ? suma / s.dalsi.od : kusu / s.dalsi.kusu, dop);
      if (!s.dalsi.od) r.querySelector(".qkb-pobidka-hlava").appendChild(tlac("qkb-pobidka-akce", "＋ " + t("pridat"), function () { otevriVyber(""); }));
      bylDoplnek = !!dop;
      radky.push(r);
    }
    if (limit && kusu > 0 && radky.length < max) {
      if (suma < limit) {
        var dd = bylDoplnek ? null : doplnekDo(limit - suma);
        if (!doplnekStoji(dd, limit - suma)) dd = null;
        radky.push(radekPobidky("doprava", vetaSTucnym("dopravaZbyva", { c: cena(limit - suma) }, cena(limit - suma)), suma / limit, dd));
      }
    }
    if (!radky.length) return null;
    var box = el("div", "qkb-pobidka");
    box.setAttribute("aria-live", "polite");
    for (var i = 0; i < radky.length; i++) box.appendChild(radky[i]);
    return box;
  }

  /* ---------------------------------------------- vzhled e-mailem */

  var EMAIL_KLIC = "quentino-kabina-email";
  var vlozenoDoKosiku = false;

  function emailZapnuty() {
    var e = prodej().email || {};
    return !!(e.url && e.klic && e.tabulka);
  }

  function ulozenyEmail() {
    try { return localStorage.getItem(EMAIL_KLIC) || ""; } catch (e) { return ""; }
  }

  function nabidnutoUlozit() {
    try { return sessionStorage.getItem("quentino-kabina-ulozit") === "1"; } catch (e) { return !!nabidnutoUlozit.ted; }
  }

  function oznacNabidnuto() {
    nabidnutoUlozit.ted = true;
    try { sessionStorage.setItem("quentino-kabina-ulozit", "1"); } catch (e) { /* nic */ }
  }

  function noveId() {
    try { if (window.crypto && crypto.randomUUID) return crypto.randomUUID(); } catch (e) { /* starší prohlížeč */ }
    var h = "";
    for (var i = 0; i < 32; i++) h += Math.floor(Math.random() * 16).toString(16);
    return h.slice(0, 8) + "-" + h.slice(8, 12) + "-4" + h.slice(13, 16) + "-a" + h.slice(17, 20) + "-" + h.slice(20, 32);
  }

  /** Obrázek vzhledu do e-mailu (a do článku) — výřez jako v kabině, JPEG kolem 60 kB. */
  function obrazekVzhledu(vyska) {
    var cil = Math.max(200, Math.min(1600, Number(vyska) || 720));
    var c = document.createElement("canvas");
    /* Táta a syn: na obrázku v e-mailu oba vedle sebe */
    var ix = indexySkupiny();
    var slozeni = ix.length > 1 ? slozVedle(ix, c, false, cil) : slozModel(vzhled(), c, vyrezPostavy);
    return slozeni.then(function (vyrez) {
      if (!vyrez || !c.width || !c.height) return "";
      var k = Math.min(1, cil / c.height);
      var o = document.createElement("canvas");
      o.width = Math.max(1, Math.round(c.width * k));
      o.height = Math.max(1, Math.round(c.height * k));
      var g = o.getContext("2d");
      g.fillStyle = "#f4f4f5";
      g.fillRect(0, 0, o.width, o.height);
      g.imageSmoothingQuality = "high";
      g.drawImage(c, 0, 0, o.width, o.height);
      /* Obrázek z cizího úložiště bez CORS plátno „zašpiní" — pak bez obrázku */
      return o.toDataURL("image/jpeg", 0.82);
    }).catch(function () { return ""; });
  }

  function zapisDoDb(tabulka, radek) {
    var e = prodej().email || {};
    return fetch(String(e.url).replace(/\/+$/, "") + "/rest/v1/" + tabulka, {
      method: "POST",
      credentials: "omit",
      headers: {
        apikey: e.klic, Authorization: "Bearer " + e.klic,
        "Content-Type": "application/json", Prefer: "return=minimal"
      },
      body: JSON.stringify(radek)
    }).then(function (r) { if (!r.ok) throw new Error("HTTP " + r.status); return true; });
  }

  function posliVzhled(email, souhlas) {
    var nakup = kNakupu();
    var suma = 0;
    var produktyMail = [];
    for (var i = 0; i < nakup.length; i++) {
      var p = nakup[i].produkt;
      suma += p.cenaCislo * nakup[i].pocet;
      produktyMail.push({
        kod: p.kod || "", nazev: p.nazev || "", url: p.url || "", obrazek: p.obrazek || "",
        cena: p.cena || "", cenaCislo: p.cenaCislo || 0, pocet: nakup[i].pocet
      });
    }
    return obrazekVzhledu().then(function (obr) {
      return zapisDoDb((prodej().email || {}).tabulka, {
        id: noveId(), email: email, souhlas: !!souhlas, jazyk: JAZYK,
        web: location.hostname.slice(0, 80), odkaz: odkazVzhledu().slice(0, 4000),
        produkty: produktyMail, suma: Math.round(suma), mena: MENA, obrazek: obr
      });
    });
  }

  /**
   * Formulář „pošlete mi vzhled". Při zavírání kabiny („Uložit si vzhled
   * na později?") se nabídne jednou za návštěvu, a jen když je na modelu
   * něco ke koupi a zákazník nic nevložil do košíku.
   */
  function otevriEmail(priZavreni, nabidka, formular) {
    if (!okno) return;
    zavriDotaz();
    zavriNapovedu();
    if (formular === undefined) formular = true;
    var zavoj = el("div", "qkb-dotaz qkb-email");
    zavoj.setAttribute("role", "dialog");
    zavoj.setAttribute("aria-modal", "true");
    var karta = el("div", "qkb-dotaz-karta");
    var h = el("h3", null, nabidka ? t("odchodNadpis") : t(priZavreni ? "emailUlozNadpis" : "emailNadpis"));
    h.id = "qkb-email-nadpis";
    zavoj.setAttribute("aria-labelledby", h.id);
    karta.appendChild(h);
    var zavri = function () { if (zavoj.parentNode) zavoj.parentNode.removeChild(zavoj); };
    if (nabidka) {
      /* Kolik chybí ke slevě, kus, který to doplní, a rovnou do košíku */
      var box = el("div", "qkb-odchod");
      box.appendChild(el("p", null, t("odchodSleva", { v: cena(nabidka.suma), c: cena(nabidka.stav.chybi), s: nabidka.stav.dalsi.sleva })));
      if (nabidka.doplnek) {
        var dop = tlacitkoDoplnku(nabidka.doplnek);
        dop.addEventListener("click", function () { zavri(); });
        box.appendChild(dop);
      }
      karta.appendChild(box);
      var doKos = el("div", "qkb-dotaz-volby");
      doKos.appendChild(tlac("qkb-dotaz-hlavni", t("odchodKosik", { v: cena(nabidka.suma) }), function () {
        zavri();
        var tl = okno.querySelector(".qkb-pata .qkb-kosik");
        if (tl) doKosiku(kNakupu(), tl);
      }));
      karta.appendChild(doKos);
      if (!formular) {
        var jen = el("div", "qkb-dotaz-volby");
        jen.appendChild(tlac("qkb-dotaz-vedlejsi", t("odchodZavrit"), function () { zavri(); zavrit(); }));
        karta.appendChild(jen);
        zavoj.appendChild(karta);
        zavoj.addEventListener("click", function (e) { if (e.target === zavoj) zavri(); });
        okno.appendChild(zavoj);
        return;
      }
      karta.appendChild(el("p", "qkb-odchod-ulozit", t("odchodUlozit")));
    } else {
      karta.appendChild(el("p", null, t(priZavreni ? "emailUlozText" : "emailText")));
    }
    var form = document.createElement("form");
    form.setAttribute("novalidate", "novalidate");
    var pole = document.createElement("input");
    pole.type = "email";
    pole.className = "qkb-email-pole";
    pole.setAttribute("autocomplete", "email");
    pole.setAttribute("inputmode", "email");
    pole.setAttribute("aria-label", t("emailPole"));
    pole.placeholder = t("emailPole");
    pole.value = ulozenyEmail();
    form.appendChild(pole);
    var pobidkaSouhlasu = proJazyk((prodej().email || {}).pobidka);
    var souhlasText = proJazyk((prodej().email || {}).souhlas) || t("emailSouhlas");
    /*
     * Jednoduchý souhlas se zasíláním e-mailů a odkaz na podmínky (adresa
     * z nastavení aplikace). Patrik (6. 12.): zákazník nemá dopředu číst,
     * kolik připomínek přijde — stačí svolení a podmínky po ruce.
     */
    var lbl = el("label", "qkb-email-souhlas");
    var box = document.createElement("input");
    box.type = "checkbox";
    lbl.appendChild(box);
    var souhlasTelo = el("span", "qkb-email-souhlas-telo");
    souhlasTelo.appendChild(document.createTextNode(souhlasText));
    var podminky = proJazyk((prodej().email || {}).podminky);
    if (/^https?:\/\//i.test(podminky)) {
      souhlasTelo.appendChild(document.createTextNode(" ("));
      var odkazP = document.createElement("a");
      odkazP.href = podminky;
      odkazP.target = "_blank";
      odkazP.rel = "noopener";
      odkazP.textContent = proJazyk((prodej().email || {}).podminkyText) || t("emailPodminky");
      souhlasTelo.appendChild(odkazP);
      souhlasTelo.appendChild(document.createTextNode(")"));
    }
    if (pobidkaSouhlasu) souhlasTelo.appendChild(el("span", "qkb-email-souhlas-nabidka", pobidkaSouhlasu));
    lbl.appendChild(souhlasTelo);
    box.addEventListener("change", function () {
      if (box.checked && lbl.getAttribute("data-chybi")) { lbl.removeAttribute("data-chybi"); chyba.textContent = ""; }
    });
    form.appendChild(lbl);
    var chyba = el("div", "qkb-email-chyba");
    chyba.setAttribute("role", "alert");
    form.appendChild(chyba);
    var volby = el("div", "qkb-dotaz-volby");
    /* Vedle „Vložit do košíku" je odeslání jen vedlejší — cílem je nákup */
    var poslat = el("button", nabidka ? "qkb-dotaz-vedlejsi" : "qkb-dotaz-hlavni", t("emailOdeslat"));
    poslat.type = "submit";
    volby.appendChild(poslat);
    volby.appendChild(tlac("qkb-dotaz-vedlejsi", t(nabidka ? "odchodZavrit" : priZavreni ? "emailZavritBez" : "emailZrusit"), function () {
      zavri();
      if (priZavreni) zavrit();
    }));
    form.appendChild(volby);
    form.addEventListener("submit", function (ev) {
      ev.preventDefault();
      var adresa = String(pole.value || "").trim();
      if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(adresa) || adresa.length > 200) {
        chyba.textContent = t("emailSpatne");
        try { pole.focus(); } catch (e) { /* nic */ }
        return;
      }
      /* Povinný souhlas (nastavení v aplikaci): bez zaškrtnutí se neposílá */
      if ((prodej().email || {}).souhlasPovinny && !box.checked) {
        chyba.textContent = proJazyk((prodej().email || {}).souhlasChyba) || t("emailSouhlasChybi");
        lbl.setAttribute("data-chybi", "1");
        return;
      }
      lbl.removeAttribute("data-chybi");
      chyba.textContent = "";
      poslat.disabled = true;
      poslat.textContent = t("emailOdesilam");
      posliVzhled(adresa, box.checked).then(function () {
        try { localStorage.setItem(EMAIL_KLIC, adresa); } catch (e) { /* nic */ }
        karta.innerHTML = "";
        karta.appendChild(el("h3", null, "✓ " + t("emailHotovo", { e: adresa })));
        var ok = el("div", "qkb-dotaz-volby");
        ok.appendChild(tlac("qkb-dotaz-hlavni", t(priZavreni ? "zavritOkno" : "zavrit"), function () {
          zavri();
          if (priZavreni) zavrit();
        }));
        karta.appendChild(ok);
        vykresliKusy();
      }).catch(function () {
        poslat.disabled = false;
        poslat.textContent = t("emailOdeslat");
        chyba.textContent = t("emailChyba");
      });
    });
    karta.appendChild(form);
    zavoj.appendChild(karta);
    zavoj.addEventListener("click", function (e) { if (e.target === zavoj) zavri(); });
    okno.appendChild(zavoj);
    if (!nabidka && (!priZavreni || !pole.value)) { try { pole.focus({ preventScroll: true }); } catch (e) { /* nic */ } }
  }

  /*
   * Sleva při odchodu. Patrik (20. 12.): sleva má zákazníka udržet, ne
   * se rozdávat. Kdo zavírá kabinu s nevloženým vzhledem a do slevy mu
   * chybí nejvýš polovina hranice, dostane jednou za návštěvu větu, kolik
   * chybí, s doplňkem, který to doplní, a tlačítko do košíku.
   */
  function nabidkaPriOdchodu() {
    var nakup = kNakupu();
    var suma = 0;
    var kusu = 0;
    for (var i = 0; i < nakup.length; i++) { suma += nakup[i].produkt.cenaCislo * nakup[i].pocet; kusu += nakup[i].pocet; }
    if (!kusu) return null;
    var s = stavSlevy(suma, kusu);
    if (!s.dalsi || !s.dalsi.od || !smiMluvitOSleve(s, true)) return null;
    return { stav: s, suma: suma, doplnek: doplnekDo(s.chybi) };
  }

  /** Zavírá se kabina s rozpracovaným vzhledem? Jednou za návštěvu nabídne slevu nebo uložení. */
  function nabidniUlozeni() {
    if (vlozenoDoKosiku || nabidnutoUlozit() || !kNakupu().length) return false;
    var nabidka = nabidkaPriOdchodu();
    var formular = emailZapnuty() && !ulozenyEmail();
    if (!nabidka && !formular) return false;
    oznacNabidnuto();
    otevriEmail(true, nabidka, formular);
    return true;
  }

  /* Odkaz „nechci další připomínky" z e-mailu */
  function odhlasZOdkazu() {
    var m = /[?&]kabina_odhlasit=([0-9a-fA-F-]{20,40})/.exec(location.search);
    if (!m) return;
    nactiData().then(function () {
      if (!emailZapnuty()) return;
      return zapisDoDb((prodej().email || {}).odhlaseni || "quentino_kabina_odhlaseni", { zajemce: m[1] }).then(function () {
        var z = document.createElement("div");
        z.setAttribute("role", "status");
        z.style.cssText = "position:fixed;left:50%;bottom:24px;transform:translateX(-50%);z-index:99999;max-width:92vw;"
          + "padding:12px 18px;border-radius:12px;background:#18181b;color:#fff;font:14px/1.4 system-ui,sans-serif;box-shadow:0 8px 30px rgba(0,0,0,.25)";
        z.textContent = t("odhlaseno");
        document.body.appendChild(z);
        setTimeout(function () { if (z.parentNode) z.parentNode.removeChild(z); }, 9000);
      });
    }).catch(function () { /* nic — odkaz jde otevřít znovu */ });
  }

  /* --------------------------------------------------------- kontakt */

  function vykresliKontakt() {
    var blok = okno.querySelector(".qkb-kontakt");
    blok.innerHTML = "";
    var kontakt = nastaveni().kontakt || {};
    if (!kontakt.text && !kontakt.telefon && !kontakt.mail) return;
    if (kontakt.text) blok.appendChild(document.createTextNode(kontakt.text + " "));
    if (kontakt.telefon) {
      var tel = document.createElement("a");
      tel.href = "tel:" + String(kontakt.telefon).replace(/\s+/g, "");
      tel.textContent = kontakt.telefon;
      blok.appendChild(tel);
    }
    if (kontakt.telefon && kontakt.mail) blok.appendChild(document.createTextNode(" · "));
    if (kontakt.mail) {
      var mail = document.createElement("a");
      mail.href = "mailto:" + kontakt.mail + "?subject=" + encodeURIComponent(t("kabina"))
        + "&body=" + encodeURIComponent(odkazVzhledu());
      mail.textContent = kontakt.mail;
      blok.appendChild(mail);
    }
    /*
     * Vzhled jako odkaz. Je to celé v adrese, takže nic neukládáme a
     * odkaz funguje komukoli — typicky partnerovi před svatbou, což je
     * u svatebních doplňků ta nejčastější druhá otázka po ceně.
     */
    var sdilet = el("div", "qkb-rada-radek");
    sdilet.appendChild(tlac("qkb-odkaz", t("odkaz"), function () {
      var adresa = odkazSdileni();
      var hotovo = function () { hlaska(t("zkopirovano")); };
      if (navigator.clipboard && navigator.clipboard.writeText) {
        navigator.clipboard.writeText(adresa).then(hotovo, function () { hlaska(adresa); });
      } else {
        hlaska(adresa);
      }
    }));
    blok.appendChild(sdilet);
  }

  /** Indexy vzhledů, které se kupují spolu (táta a syn), seřazené. */
  function indexySkupiny() {
    var sk = skupinaNakupu();
    var out = [];
    for (var i = 0; i < sk.length; i++) out.push(varianty.indexOf(sk[i]));
    return out.sort(function (a, b) { return a - b; });
  }

  /* ---------------------------------------------------------- sdílení */

  /*
   * Patrik (21. 12.): „sdílení — kliknutím se pošle odkaz kamarádovi…
   * když odkaz otevře, ukáže se mu náhled vzhledu a bude mít jen dvě
   * tlačítka, přidat do košíku nebo editovat, čímž by se v jeho kabině
   * stejný vzhled duplikoval… hned po otevření se mu nepřidá do jeho
   * rozpracovaných". Vzhled je celý v adrese (nic se neukládá na server)
   * jako „kabina=" s příznakem „kabina_nahled=1" — zavaděč v šabloně
   * e-shopu kabinu na „kabina=" už stahuje hned, takže se do šablony
   * nemusí nic vkládat znovu. Odkaz z e-mailu (bez příznaku) dál otevírá
   * rovnou úpravy.
   */
  function textySdileni() {
    var ix = indexySkupiny();
    var texty = [];
    for (var i = 0; i < ix.length; i++) texty.push(doTextu(varianty[ix[i]]));
    return texty.join("^");
  }
  function odkazSdileni() {
    return location.origin + location.pathname + "?kabina=" + encodeURIComponent(textySdileni()) + "&kabina_nahled=1";
  }
  function sdilejVzhled() {
    var adresa = odkazSdileni();
    var zkopiruj = function () {
      var hotovo = function () { hlaska(t("zkopirovano")); };
      if (navigator.clipboard && navigator.clipboard.writeText) navigator.clipboard.writeText(adresa).then(hotovo, function () { hlaska(adresa); });
      else hlaska(adresa);
    };
    if (navigator.share) {
      navigator.share({ title: t("kabina"), text: t("sdiletText"), url: adresa }).catch(function (e) {
        if (!e || e.name !== "AbortError") zkopiruj();
      });
    } else {
      zkopiruj();
    }
  }

  /** Vzhled(y) z odkazu — „^" odděluje tátu a syna. */
  function vzhledyZTextu(text) {
    var out = [];
    var dily = String(text || "").split("^");
    for (var i = 0; i < dily.length && i < 6; i++) { var v = zTextu(dily[i]); if (v) out.push(v); }
    return out;
  }

  function jmenoSdileneho(v, vse) {
    if (v.nazev) return v.nazev;
    if (vse.length > 1 && v.spolu) return t(v.vek === "dospely" ? "tata" : "syn");
    return t("vzhled");
  }

  /** Náhled vzhledu, který někdo poslal: obrázek, co v něm je, a dvě tlačítka. */
  function ukazSdileny(text) {
    if (!okno) return;
    var vzhledy = vzhledyZTextu(text);
    var stary = okno.querySelector(".qkb-sdileny");
    if (stary && stary.parentNode) stary.parentNode.removeChild(stary);
    var zavoj = el("div", "qkb-sdileny");
    zavoj.setAttribute("role", "dialog");
    zavoj.setAttribute("aria-modal", "true");
    var karta = el("div", "qkb-sdileny-karta");
    var hlava = el("div", "qkb-sdileny-hlava");
    var h = el("h3", null, t("sdilenyNadpis"));
    h.id = "qkb-sdileny-nadpis";
    zavoj.setAttribute("aria-labelledby", h.id);
    hlava.appendChild(h);
    var x = tlac("qkb-ikona", "×", function () { zavrit(); });
    x.setAttribute("aria-label", t("zavrit"));
    hlava.appendChild(x);
    karta.appendChild(hlava);
    var obsah = el("div", "qkb-sdileny-obsah");
    var obraz = el("div", "qkb-sdileny-obraz");
    obsah.appendChild(obraz);
    var info = el("div", "qkb-sdileny-info");
    obsah.appendChild(info);
    karta.appendChild(obsah);
    zavoj.appendChild(karta);
    okno.appendChild(zavoj);
    var upravit = function () {
      if (zavoj.parentNode) zavoj.parentNode.removeChild(zavoj);
      pridejZOdkazu(text);
      plynule = true;
      srovnejVeky();
      vykresliScenu();
      prekresli();
    };
    var nakup = vzhledy.length ? kNakupu(vzhledy) : [];
    if (!vzhledy.length || !nakup.length) {
      info.appendChild(el("p", "qkb-sdileny-popis", t("sdilenyNic")));
      var otevrit = tlac("qkb-dotaz-hlavni", t("sdilenyUpravit"), function () { if (zavoj.parentNode) zavoj.parentNode.removeChild(zavoj); });
      info.appendChild(otevrit);
      return;
    }
    info.appendChild(el("div", "qkb-sdileny-jmeno", vzhledy.map(function (v) { return jmenoSdileneho(v, vzhledy); }).join(" + ")));
    info.appendChild(el("p", "qkb-sdileny-popis", t("sdilenyPopis")));
    var seznam = el("div", "qkb-sdileny-kusy");
    var suma = 0;
    for (var i = 0; i < nakup.length; i++) {
      var co = nakup[i];
      suma += co.produkt.cenaCislo * co.pocet;
      var radek = el("div", "qkb-sdileny-kus");
      if (co.produkt.obrazek) {
        var img = document.createElement("img");
        img.src = co.produkt.obrazek;
        img.alt = "";
        img.loading = "lazy";
        radek.appendChild(img);
      } else {
        radek.appendChild(el("span", "qkb-sdileny-bez"));
      }
      var popis = el("div", "qkb-sdileny-kus-text");
      popis.appendChild(el("b", null, co.produkt.nazev));
      popis.appendChild(el("span", null, (co.pocet > 1 ? co.pocet + " × " : "") + (co.produkt.cena || cena(co.produkt.cenaCislo))));
      radek.appendChild(popis);
      seznam.appendChild(radek);
    }
    info.appendChild(seznam);
    var volby = el("div", "qkb-sdileny-volby");
    var kosikTl = tlac("qkb-kosik", t("sdilenyKosik") + " · " + cena(suma), function () { doKosikuSdileny(nakup, kosikTl); });
    volby.appendChild(kosikTl);
    volby.appendChild(tlac("qkb-sdileny-upravit", t("sdilenyUpravit"), upravit));
    info.appendChild(volby);
    /* Obrázek: jeden model celý, táta a syn vedle sebe ve skutečném poměru */
    var c = document.createElement("canvas");
    c.setAttribute("role", "img");
    c.setAttribute("aria-label", vzhledy.map(function (v) { return jmenoSdileneho(v, vzhledy); }).join(" + "));
    obraz.appendChild(el("div", "qkb-sub", t("nactitam")));
    var hotovo = function () { obraz.innerHTML = ""; obraz.appendChild(c); };
    if (vzhledy.length > 1) slozVedle(vzhledy, c, false, 1100).then(function (r) { if (r) hotovo(); }).catch(function () { /* nic */ });
    else slozModel(vzhledy[0], c, vyrezPostavy).then(function (r) { if (r) hotovo(); }).catch(function () { /* nic */ });
  }

  function doKosikuSdileny(nakup, tlacitko) {
    if (!nakup.length || tlacitko.disabled) return;
    tlacitko.disabled = true;
    tlacitko.textContent = t("vkladam");
    var hotovo = 0;
    var postupne = Promise.resolve();
    for (var i = 0; i < nakup.length; i++) {
      postupne = postupne.then((function (co) {
        return function () {
          return vlozKus(co.produkt, co.pocet, popisVelikosti(co.produkt, co.velikost)).then(function (ok) { if (ok) hotovo += 1; });
        };
      })(nakup[i]));
    }
    postupne.then(function () {
      tlacitko.disabled = false;
      if (!hotovo) {
        hlaska(t("chyba"));
        tlacitko.textContent = t("sdilenyKosik");
        if (nakup[0].produkt.url) location.href = nakup[0].produkt.url;
        return;
      }
      vlozenoDoKosiku = true;
      hlaska(t("vlozeno") + ": " + hotovo);
      var nove = tlac("qkb-kosik", t("kosik"), function () { location.href = kosikOdkaz() || "/kosik"; });
      if (tlacitko.parentNode) tlacitko.parentNode.replaceChild(nove, tlacitko);
    });
  }

  /*
   * Vzhled z odkazu (sdílený, z e-mailu) se přidá k uloženým vzhledům
   * jako další — rozpracované vzhledy zákazníka nesmí zmizet jen proto,
   * že klikl na odkaz. Stejný vzhled se nezdvojí.
   */
  function pridejZOdkazu(text) {
    var zOdkazu = vzhledyZTextu(text);
    if (!zOdkazu.length) return;
    if (varianty.length === 1 && !maZbozi(varianty[0])) zeStavu();
    var prvniZOdkazu = -1;
    for (var iz = 0; iz < zOdkazu.length; iz++) {
      var textOdkazu = doTextu(zOdkazu[iz]);
      var stejny = -1;
      for (var io = 0; io < varianty.length; io++) if (doTextu(varianty[io]) === textOdkazu) stejny = io;
      if (stejny < 0) {
        if (iz === 0 && !(varianty.length && maZbozi(varianty[0]))) { varianty = [zOdkazu[0]]; stejny = 0; }
        else { varianty.push(zOdkazu[iz]); stejny = varianty.length - 1; }
      }
      if (prvniZOdkazu < 0) prvniZOdkazu = stejny;
    }
    kde = prvniZOdkazu;
    /* Táta a syn z jednoho odkazu: rovnou vedle sebe */
    if (zOdkazu.length > 1) vedleSebe = true;
  }

  /* Odkaz na vzhled; táta a syn jdou v jednom odkazu (vzhledy oddělené „^") */
  function odkazVzhledu() {
    var ix = indexySkupiny();
    var texty = [];
    for (var i = 0; i < ix.length; i++) texty.push(doTextu(varianty[ix[i]]));
    return location.origin + location.pathname + "?kabina=" + encodeURIComponent(texty.join("^"));
  }

  function vykresliVse() {
    if (!okno) return;
    /*
     * Seznamy se skládají znovu; kdyby se mezitím změřila kratší stránka,
     * prohlížeč by posunutí oseknul a nabídka by poskočila nahoru.
     */
    var telo = okno.querySelector(".qkb-telo");
    var pravy = okno.querySelector(".qkb-pravy");
    var posunTela = telo ? telo.scrollTop : 0;
    var posunPraveho = pravy ? pravy.scrollTop : 0;
    vykresliVsePriPosunu();
    if (telo && posunTela && telo.scrollTop !== posunTela) telo.scrollTop = posunTela;
    if (pravy && posunPraveho && pravy.scrollTop !== posunPraveho) pravy.scrollTop = posunPraveho;
  }

  function vykresliVsePriPosunu() {
    vykresliVarianty();
    vykresliRady();
    vykresliKusy();
    vykresliExtra();
    /*
     * Výběr se překresluje s každou změnou (Patrik, 21. 12.: štítek „Na
     * modelu" zůstal u bordó kšand, i když na modelu byly béžové, a po
     * přepnutí na dospělého se dál nabízelo dětské). Rozepsané slovo
     * zůstane (hledanyText); když zákazník zrovna píše, nechá se být.
     */
    var aktivni = document.activeElement;
    var pise = !!(aktivni && aktivni.type === "search" && aktivni.parentNode && /qkb-hledani/.test(aktivni.parentNode.className));
    if (!pise || !okno.querySelector(".qkb-hledani-blok").firstChild) vykresliHledani();
    vykresliPatu();
    vykresliKontakt();
  }

  /* -------------------------------------------------------- otevření */

  function postav() {
    var styl = document.createElement("style");
    styl.setAttribute("data-qkb", "kabina");
    styl.textContent = STYL;
    document.head.appendChild(styl);

    pozadi = el("div", "qkb-pozadi");
    okno = el("div", "qkb");
    okno.setAttribute("role", "dialog");
    okno.setAttribute("aria-modal", "true");
    okno.setAttribute("aria-label", t("kabina"));

    var hlava = el("div", "qkb-hlava");
    var text = el("div", "qkb-hlava-text");
    text.appendChild(el("h2", null, t("kabina")));
    text.appendChild(el("div", "qkb-sub", t("podnadpis")));
    hlava.appendChild(text);
    hlava.appendChild(el("div", "qkb-vzhledy"));
    /*
     * Jen jedno tlačítko: zavřít. Dřív byly dvě — „nechat na později"
     * a „zavřít", a zavřít zahodilo celý vzhled. Rozdíl nikdo neviděl.
     * Teď se vzhled pamatuje vždycky a bublina ho vrátí; kdo chce začít
     * znovu, má na to tlačítko u doplňků.
     */
    /*
     * Sdílení nahoře vedle zavření, ať je vždy vidět (Patrik, 21. 12.).
     * Kamarád dostane odkaz na náhled vzhledu — nic se mu nepřidá do
     * jeho rozpracovaných, dokud sám neklikne na Upravit.
     */
    var sdilet = tlac("qkb-ikona qkb-sdilet", null, function (e) { e.stopPropagation(); sdilejVzhled(); });
    sdilet.innerHTML = IKONA_SDILET;
    sdilet.setAttribute("title", t("sdiletTip"));
    sdilet.setAttribute("aria-label", t("sdiletTip"));
    hlava.appendChild(sdilet);
    var zavri = tlac("qkb-ikona", "×", zavrit);
    zavri.setAttribute("title", t("zavritDelsi"));
    zavri.setAttribute("aria-label", t("zavrit"));
    hlava.appendChild(zavri);
    okno.appendChild(hlava);

    var telo = el("div", "qkb-telo");
    var levy = el("div", "qkb-levy");
    levy.appendChild(el("div", "qkb-scena"));
    var pravy = el("div", "qkb-pravy");
    /* Napřed co je na modelu (a tlačítko přidat), pak doporučení */
    pravy.appendChild(el("div", "qkb-blok qkb-kusy"));
    pravy.appendChild(el("div", "qkb-blok qkb-rady"));
    pravy.appendChild(el("div", "qkb-blok qkb-extra"));
    pravy.appendChild(el("div", "qkb-blok qkb-hledani-blok"));
    pravy.appendChild(el("div", "qkb-kontakt"));
    telo.appendChild(levy);
    telo.appendChild(pravy);
    okno.appendChild(telo);
    /*
     * Na telefonu se model při posouvání nabídky zmenšuje (Patrik, 21. 12.:
     * „pokud bude člověk scrollovat níže v nabídce, mohl by se obraz
     * s modelem dynamicky posunout a zmenšit a vytvořit více prostoru").
     * Klepnutí na zmenšený model ho zase zvětší (posune nahoru).
     */
    telo.addEventListener("scroll", function () {
      if (sbalujeSe) return;
      sbalujeSe = true;
      (window.requestAnimationFrame || setTimeout)(function () { sbalujeSe = false; sbalScenu(); });
    }, { passive: true });
    var scenaKlik = levy.querySelector(".qkb-scena");
    scenaKlik.addEventListener("click", function (e) {
      if (scenaKlik.getAttribute("data-sbaleno") !== "1") return;
      e.stopPropagation();
      e.preventDefault();
      try { telo.scrollTo({ top: 0, behavior: "smooth" }); } catch (x) { telo.scrollTop = 0; }
    }, true);
    okno.appendChild(el("div", "qkb-pata"));

    pozadi.appendChild(okno);
    pozadi.addEventListener("click", function (e) { if (e.target === pozadi) zavrit(); });
    document.body.appendChild(pozadi);
    document.addEventListener("keydown", function (e) {
      if (e.key !== "Escape" || !pozadi || pozadi.style.display === "none") return;
      if (dotazOtevren()) { zavriDotaz(); return; }
      if (detailOtevren()) { zavriDetail(); return; }
      if (velkyOtevren()) { zavriVelky(); return; }
      if (vyberOtevren()) { zavriVyber(); return; }
      if (panelOtevren()) { zavriPanel(); return; }
      zavrit();
    });
    /*
     * Tlačítko zpět v telefonu. Bez tohohle odvedlo zákazníka z produktu
     * pryč, i když měl otevřenou jen kabinu — na mobilu nejčastější
     * způsob, jak se „zavírá okno". Otevření kabiny (a úpravy modelu)
     * proto přidá krok do historie a zpět ho zase sundá.
     */
    window.addEventListener("popstate", function () {
      if (ignorujPopstate) { ignorujPopstate = false; return; }
      if (!pozadi || pozadi.style.display === "none") return;
      if (dotazOtevren()) zavriDotaz();
      if (detailOtevren()) { zavriDetailHned(); return; }
      if (velkyOtevren()) { skryjVelky(); return; }
      if (vyberOtevren()) { zavriVyberHned(); return; }
      if (panelOtevren()) { zavriPanelHned(); return; }
      schovej();
    });
  }

  var ignorujPopstate = false;

  var sbalujeSe = false;
  var SBALENI_MIN = 0.45;
  function sbalScenu() {
    if (!okno) return;
    var scena = okno.querySelector(".qkb-scena");
    var telo = okno.querySelector(".qkb-telo");
    if (!scena || !telo) return;
    var misto = scena.querySelector(".qkb-platno");
    var lista = scena.querySelector(".qkb-scena-lista");
    var H = scena.offsetHeight;
    var dil = 0;
    if (jeMobil() && H > 120 && scena.getAttribute("data-lupa") !== "1") dil = Math.max(0, Math.min(1, telo.scrollTop / (H * (1 - SBALENI_MIN))));
    if (dil <= 0.001) {
      scena.style.clipPath = "";
      scena.style.webkitClipPath = "";
      if (misto) misto.style.transform = "";
      if (lista) lista.style.transform = "";
      scena.removeAttribute("data-sbaluje");
      scena.removeAttribute("data-sbaleno");
      return;
    }
    /* Viditelný spodek modelu jede s obsahem pod ním — jako by ho nabídka vytlačovala nahoru */
    var mira = 1 - (1 - SBALENI_MIN) * dil;
    var vidi = Math.round(H * mira);
    var orez = "inset(0 0 " + (H - vidi) + "px 0)";
    scena.style.clipPath = orez;
    scena.style.webkitClipPath = orez;
    scena.style.setProperty("--qkb-vidi", vidi + "px");
    if (misto) { misto.style.transformOrigin = "50% 0"; misto.style.transform = "scale(" + mira.toFixed(3) + ")"; }
    if (lista) lista.style.transform = "translateY(" + (vidi - H) + "px)";
    scena.setAttribute("data-sbaluje", "1");
    if (dil > 0.55) scena.setAttribute("data-sbaleno", "1"); else scena.removeAttribute("data-sbaleno");
    /* Nápověda u schovaného ovládání (oblek, +) by visela nad nabídkou */
    if (dil > 0.25 && napovedaTed) zavriNapovedu();
  }

  /* Otočení telefonu nebo změna okna: model se zmenšuje na přesné body displeje, tak znovu */
  var naZmenu = null;
  window.addEventListener("resize", function () {
    if (!pozadi || pozadi.style.display === "none") return;
    if (naZmenu) clearTimeout(naZmenu);
    naZmenu = setTimeout(function () {
      if (zobrazene()) {
        vedleCache.klic = "";
        prekresli();
      } else if (platno && plne && vyrezTed) zmensiNa(platno, plne, vyrezTed);
      sbalScenu();
    }, 200);
  });

  /*
   * Velký obrázek celého modelu přes celou obrazovku. Přizpůsobí se
   * oknu; klepnutí přepne na plné rozlišení (posouvá se prstem nebo
   * kolečkem) a zpět. Zavírá se křížkem, Esc, klepnutím vedle nebo
   * tlačítkem zpět v telefonu.
   */
  var velky = null;
  function velkyOtevren() { return !!velky && velky.style.display !== "none"; }

  function ukazVelky() {
    if (!okno) return;
    if (!velky) {
      velky = el("div", "qkb-velky");
      velky.setAttribute("role", "dialog");
      velky.setAttribute("aria-label", t("velkyObrazek"));
      var obal = el("div", "qkb-velky-obal");
      var c = document.createElement("canvas");
      c.setAttribute("role", "img");
      c.setAttribute("aria-label", t("kabina"));
      obal.appendChild(c);
      velky.appendChild(obal);
      var krizek = tlac("qkb-velky-zavrit", "\u00d7", function (e) { e.stopPropagation(); zavriVelky(); });
      krizek.setAttribute("aria-label", t("zavrit"));
      krizek.setAttribute("title", t("zavrit"));
      velky.appendChild(krizek);
      velky.appendChild(el("div", "qkb-velky-rada", t("velkyRada")));
      obal.addEventListener("click", function (e) {
        if (e.target === obal && !/plna/.test(velky.className)) { zavriVelky(); return; }
        prepniPlnou(e);
      });
      pozadi.appendChild(velky);
    }
    velky.className = "qkb-velky";
    velky.style.display = "";
    var platnoVelke = velky.querySelector("canvas");
    platnoVelke.style.width = "";
    platnoVelke.style.height = "";
    var stav = (history.state && history.state.qkb) || 1;
    try { history.pushState({ qkb: stav + 1, velky: 1 }, ""); } catch (e) { /* bez historie to jde taky */ }
    /* Vedle sebe: velký obrázek celých postav vedle sebe — táta se synem na jedné fotce */
    var seznamV = zobrazene();
    if (seznamV) slozVedle(seznamV, platnoVelke, true, Math.min(3000, Math.round(window.innerHeight * Math.min(3, window.devicePixelRatio || 1) * 1.6)));
    else slozModel(vzhled(), platnoVelke, celaPostava);
  }

  function prepniPlnou(e) {
    var c = velky.querySelector("canvas");
    var obal = velky.querySelector(".qkb-velky-obal");
    var r = c.getBoundingClientRect();
    var fx = r.width ? (e.clientX - r.left) / r.width : 0.5;
    var fy = r.height ? (e.clientY - r.top) / r.height : 0.3;
    if (/plna/.test(velky.className)) {
      velky.className = "qkb-velky";
      c.style.width = "";
      c.style.height = "";
      return;
    }
    velky.className = "qkb-velky plna";
    var dpr = Math.min(3, window.devicePixelRatio || 1);
    /* Plné rozlišení: bod plátna na bod displeje, aspoň ale dvakrát větší než přizpůsobený */
    var sirka = Math.max(r.width * 2, c.width / dpr);
    c.style.width = Math.round(sirka) + "px";
    c.style.height = Math.round(sirka * c.height / Math.max(1, c.width)) + "px";
    /* Místo, kam se klepnulo, zůstane uprostřed */
    obal.scrollLeft = Math.max(0, fx * sirka - obal.clientWidth / 2);
    obal.scrollTop = Math.max(0, fy * (sirka * c.height / Math.max(1, c.width)) - obal.clientHeight / 2);
  }

  function skryjVelky() { if (velky) velky.style.display = "none"; }

  function zavriVelky() {
    if (history.state && history.state.velky) {
      ignorujPopstate = true;
      try { history.back(); } catch (e) { ignorujPopstate = false; }
    }
    skryjVelky();
  }

  function doHistorie(uroven) {
    try { history.pushState({ qkb: uroven }, ""); } catch (e) { /* bez historie to jde taky */ }
  }

  /*
   * Minimalizace do bubliny a zpátky. Patrik (22. 12.): „kabina by se
   * mohla jak na mobilu, tak na PC plynule minimalizovat do té ikony,
   * aby šlo vidět, kam se schovala". Okno se zmenší a odletí do bubliny
   * (na mobilu jazýček u levého okraje), pozadí zesvětlá a bublina se
   * pak krátce „nadechne". Z bubliny se kabina zase rozvine. Kdo má
   * v systému omezené animace, nic se nehýbe.
   */
  var animaceOkna = null;
  var klikNaBublinu = 0;
  document.addEventListener("click", function (e) {
    var cil = e.target;
    if (cil && cil.closest && cil.closest(".qkbz-bublina")) klikNaBublinu = Date.now();
  }, true);
  function bezPohybu() {
    return !(okno && okno.animate) || (window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches);
  }
  function bublinaNaStrance() {
    var b = document.querySelector(".qkbz-bublina");
    if (!b) return null;
    var r = b.getBoundingClientRect();
    return r.width && r.height ? { el: b, r: r } : null;
  }
  /* Posun a zmenšení okna tak, aby jeho střed seděl na bublině */
  function doBubliny(r, cil) {
    var m = Math.max(cil.width / r.width, cil.height / r.height);
    var dx = (cil.left + cil.width / 2) - (r.left + r.width / 2);
    var dy = (cil.top + cil.height / 2) - (r.top + r.height / 2);
    return "translate(" + Math.round(dx) + "px," + Math.round(dy) + "px) scale(" + m.toFixed(4) + ")";
  }
  function zrusAnimaci() {
    if (!animaceOkna) return;
    var a = animaceOkna;
    animaceOkna = null;
    try { a.okno.cancel(); a.pozadi.cancel(); } catch (e) { /* nic */ }
    if (a.bublina) a.bublina.style.opacity = "";
    pozadi.style.pointerEvents = "";
  }

  function schovej() {
    if (!pozadi) return;
    zavriNapovedu();
    skryjVelky();
    zavriPanelHned();
    zavriVyberHned();
    zavriDotaz();
    zrusAnimaci();
    ulozStav();
    naplanujNahled(true);
    var otevrena = pozadi.style.display !== "none" && pozadi.offsetWidth > 0;
    var odkud = otevrena && okno ? okno.getBoundingClientRect() : null;
    document.documentElement.removeAttribute("data-qkb-otevreno");
    /* Zámek posouvání se musí pustit, jinak zůstane stránka ztuhlá */
    document.documentElement.style.overflow = "";
    var b = odkud && !bezPohybu() ? bublinaNaStrance() : null;
    if (!b) { pozadi.style.display = "none"; return; }
    b.el.style.opacity = "0";
    pozadi.style.pointerEvents = "none";
    var a = {
      bublina: b.el,
      okno: okno.animate([
        { transform: "none", opacity: 1, borderRadius: getComputedStyle(okno).borderRadius },
        { opacity: 1, offset: 0.55 },
        { transform: doBubliny(odkud, b.r), opacity: 0, borderRadius: "48px" }
      ], { duration: 420, easing: "cubic-bezier(.55,0,.25,1)", fill: "forwards" }),
      pozadi: pozadi.animate([{ backgroundColor: "rgba(18,18,20,.55)" }, { backgroundColor: "rgba(18,18,20,0)" }],
        { duration: 380, easing: "ease-out", fill: "forwards" })
    };
    animaceOkna = a;
    a.okno.onfinish = function () {
      if (animaceOkna !== a) return;
      animaceOkna = null;
      pozadi.style.display = "none";
      pozadi.style.pointerEvents = "";
      try { a.okno.cancel(); a.pozadi.cancel(); } catch (e) { /* nic */ }
      b.el.style.opacity = "";
      /* Bublina se „nadechne" — tady se kabina schovala */
      try {
        b.el.animate([
          { transform: "scale(.6)", opacity: 0 },
          { transform: "scale(1.12)", opacity: 1, offset: 0.6 },
          { transform: "scale(1)", opacity: 1 }
        ], { duration: 360, easing: "ease-out" });
      } catch (e) { /* nic */ }
    };
  }

  /* Rozvinutí z bubliny: okno vyroste z místa, kam se schovalo */
  function rozvinZBubliny(r) {
    if (!r || bezPohybu() || !okno) return;
    var kam = okno.getBoundingClientRect();
    if (!kam.width || !kam.height) return;
    try {
      okno.animate([
        { transform: doBubliny(kam, r), opacity: 0, borderRadius: "48px" },
        { opacity: 1, offset: 0.35 },
        { transform: "none", opacity: 1, borderRadius: getComputedStyle(okno).borderRadius }
      ], { duration: 380, easing: "cubic-bezier(.2,.8,.2,1)" });
      pozadi.animate([{ backgroundColor: "rgba(18,18,20,0)" }, { backgroundColor: "rgba(18,18,20,.55)" }],
        { duration: 300, easing: "ease-out" });
    } catch (e) { /* nic */ }
  }

  /** Zavře kabinu. Vzhled zůstane — bublina ho vrátí. */
  function zavrit() {
    if (nabidniUlozeni()) return;
    var hloubka = (history.state && history.state.qkb) || 0;
    if (hloubka) {
      ignorujPopstate = true;
      try { history.go(-hloubka); } catch (e) { ignorujPopstate = false; }
    }
    schovej();
  }

  /* Starší jméno — zavaděč a odkazy v šabloně ho můžou volat */
  function minimalizuj() { zavrit(); }

  function otevri(predvolba, odkud) {
    if (!pozadi) postav();
    /* Otevírá se z bubliny (zavaděč ji předá, nebo na ni zákazník právě klepl)? */
    var zBubliny = null;
    if (pozadi.style.display !== "flex" || animaceOkna) {
      var b = odkud && odkud.getBoundingClientRect ? { r: odkud.getBoundingClientRect() } : (Date.now() - klikNaBublinu < 4000 ? bublinaNaStrance() : null);
      if (b && b.r && b.r.width) zBubliny = b.r;
    }
    var bylaZavrena = pozadi.style.display !== "flex" || !!animaceOkna;
    zrusAnimaci();
    if (pozadi.style.display !== "flex" && !(history.state && history.state.qkb)) doHistorie(1);
    pozadi.style.display = "flex";
    document.documentElement.style.overflow = "hidden";
    /* Bublina patří k zavřené kabině. Přes otevřenou by jen překážela */
    document.documentElement.setAttribute("data-qkb-otevreno", "1");
    if (bylaZavrena && zBubliny) rozvinZBubliny(zBubliny);
    if (!DATA) {
      okno.querySelector(".qkb-scena").appendChild(el("div", "qkb-sub", t("nactitam")));
    }
    return nactiData().then(function () {
      PRODUKTY = null;
      EXTRA = null;
      if (!varianty.length) { varianty = [vychozi()]; kde = 0; }
      if (typeof predvolba === "string") {
        pridejZOdkazu(predvolba);
      } else if (predvolba && predvolba.kusy) {
        varianty = [predvolba];
        kde = 0;
      } else if (!zeStavu()) {
        var zAdres = zAdresy();
        if (zAdres) { varianty = [zAdres]; kde = 0; }
      }
      srovnejVeky();
      vykresliScenu();
      prekresli();
      /* První návštěva: kde se přidává další doplněk (místo rámečku v seznamu) */
      setTimeout(function () {
        napoveda("pridat", okno && (okno.querySelector(".qkb-pridavky") || okno.querySelector(".qkb-bod")), t("napovedaPridat"));
      }, 1600);
      return true;
    }).catch(function (chyba) {
      /*
       * Když se data stáhla, ale kabina spadla při kreslení, bývá na vině
       * vzhled uložený v prohlížeči z dřívější verze. Zkusí se ještě
       * jednou s čistým vzhledem — zákazník přijde o rozpracovaný vzhled,
       * ale ne o kabinu.
       */
      if (typeof console !== "undefined") console.error("[kabina]", chyba);
      if (DATA && !otevri.znovu) {
        otevri.znovu = true;
        try { localStorage.removeItem(STAV_KLIC); } catch (e) { /* nic */ }
        varianty = [vychozi()];
        kde = 0;
        try {
          vykresliScenu();
          prekresli();
          return true;
        } catch (e2) {
          if (typeof console !== "undefined") console.error("[kabina]", e2);
          chyba = e2;
        }
      }
      var scena = okno.querySelector(".qkb-scena");
      scena.innerHTML = "";
      scena.appendChild(el("div", "qkb-sub", t("chyba")));
      /* V náhledu v aplikaci se ukáže i proč — na e-shopu ne */
      if (location.protocol === "qkbnahled:") {
        scena.appendChild(el("div", "qkb-sub", String((chyba && (chyba.stack || chyba.message)) || chyba).slice(0, 400)));
      }
      return false;
    });
  }

  /** Produkt ze stránky — zavaděč tím otevírá kabinu od tlačítka. */
  function pridej(co) {
    if (!co) return otevri(null);
    if (co.id) zapamatujCislo(co.url, co.id, null);
    SOUVISEJICI = co.souvisejici || [];
    return otevri(null).then(function (ok) {
      if (!ok) return;
      var p = najdiProdukt({ url: co.url, kod: co.kod, nazev: co.nazev });
      if (!p) {
        neniVKabine(co.nazev || "");
        return;
      }
      nasad(p);
    });
  }

  /*
   * Produkt, který v kabině není — ještě neprošel kontrolou (sada, nový
   * kus), nebo ho kabina nezná vůbec. Patrik (23. 11.): „být připravena
   * na scénář, že zákazník bude chtít vložit produkt, který není ještě
   * revidován, a nějak mu to slušně oznámit". Místo čtyřvteřinové
   * hlášky zůstane nahoře vysvětlení a pod ním podobné kusy podle názvu.
   */
  function hadejDruh(nazev) {
    var n = bezDiakritiky(nazev);
    if (/motyl|bow/.test(n)) return { typ: "kravata", rodina: "motylek" };
    if (/regat|cravat/.test(n)) return { typ: "kravata", rodina: "regata" };
    if (/kravat|tie/.test(n)) return { typ: "kravata", rodina: "kravata" };
    if (/ksand|trak|brace|suspend/.test(n)) return { typ: "ksandy", rodina: "" };
    if (/kapesn|vreckov|pocket/.test(n)) return { typ: "kapesnicek", rodina: "" };
    return null;
  }

  function neniVKabine(nazev) {
    var pravy = okno && okno.querySelector(".qkb-pravy");
    if (!pravy) return;
    var stare = pravy.querySelector(".qkb-upozorneni");
    if (stare && stare.parentNode) stare.parentNode.removeChild(stare);
    var blok = el("div", "qkb-upozorneni");
    blok.setAttribute("role", "status");
    if (nazev) blok.appendChild(el("b", null, nazev));
    blok.appendChild(el("span", null, t("neniVKabine")));
    var pryc = tlac("qkb-ikona qkb-upozorneni-x", "×", function () {
      if (blok.parentNode) blok.parentNode.removeChild(blok);
    });
    pryc.setAttribute("aria-label", t("zavrit"));
    blok.appendChild(pryc);
    pravy.insertBefore(blok, pravy.firstChild);
    var druh = hadejDruh(nazev);
    if (druh) otevriVyber(druh.typ, druh.rodina);
  }

  function zAdresy() {
    var shoda = /[?&]kabina=([^&]+)/.exec(location.search);
    /* Sdílený vzhled je jen k nahlédnutí — mezi vlastní se dostane až přes Upravit */
    if (!shoda || /[?&]kabina_nahled=1/.test(location.search)) return null;
    try { return zTextu(decodeURIComponent(shoda[1])); } catch (e) { return null; }
  }

  window.quentinoKabina = {
    otevri: otevri, pridej: pridej, minimalizuj: minimalizuj,
    /* Pro aplikaci (obrázek vzhledu do článku): otevře vzhled ze zápisu a vrátí JPEG */
    obrazek: function (text, vyska) {
      return otevri(String(text || "")).then(function (ok) { return ok ? obrazekVzhledu(vyska) : ""; });
    },
    /* Pro zkoušky a podporu: jaké vzhledy jsou a co je na kterém modelu */
    vzhledy: function () {
      return varianty.map(function (v) {
        var kusy = [];
        for (var typ in v.kusy) if (Object.prototype.hasOwnProperty.call(v.kusy, typ) && v.kusy[typ] && v.kusy[typ].produkt) kusy.push(String(v.kusy[typ].produkt));
        return { vek: v.vek, kusy: kusy };
      });
    },
    /* Pro zkoušky: co se pod sakem vymaže (podpaží a proužky ruky) v bodech [x, y] */
    podpazi: function (sakoUrl, postavaUrl, sirka, vyska, stredX, body) {
      return Promise.all([obrazek(sakoUrl), obrazek(postavaUrl)]).then(function (o) {
        var m = podpaziSaka(o[0], o[1], sirka, vyska, stredX).mazat;
        if (!m) return body.map(function () { return false; });
        var d = m.getContext("2d").getImageData(0, 0, sirka, vyska).data;
        return body.map(function (b) { return d[(b[1] * sirka + b[0]) * 4 + 3] > 128; });
      });
    },
    /* Pro zkoušky: krytí saka po vystřižení mezery mezi rukávem a bokem v bodech [x, y] (null = beze změny) */
    mezeraRukavu: function (sakoUrl, postavaUrl, sirka, vyska, stredX, body) {
      return Promise.all([obrazek(sakoUrl), obrazek(postavaUrl)]).then(function (o) {
        var m = podpaziSaka(o[0], o[1], sirka, vyska, stredX).sako;
        if (!m) return null;
        var d = m.getContext("2d").getImageData(0, 0, sirka, vyska).data;
        return body.map(function (b) { return d[(b[1] * sirka + b[0]) * 4 + 3]; });
      });
    }
  };

  /* Odkaz z mailu otevře kabinu rovnou s tím vzhledem (i když má zákazník uložené jiné) */
  var odkazNaVzhled = /[?&]kabina=([^&#]+)/.exec(location.search);
  /* Sdílený vzhled: kabina se otevře s vlastními vzhledy a přes ni náhled toho poslaného */
  if (odkazNaVzhled && /[?&]kabina_nahled=1/.test(location.search)) {
    var textNahledu = null;
    try { textNahledu = decodeURIComponent(odkazNaVzhled[1]); } catch (e) { textNahledu = null; }
    if (textNahledu) otevri().then(function (ok) { if (ok) ukazSdileny(textNahledu); });
  } else if (odkazNaVzhled) {
    var textVzhledu = null;
    try { textVzhledu = decodeURIComponent(odkazNaVzhled[1]); } catch (e) { textVzhledu = null; }
    otevri(textVzhledu);
  }
  odhlasZOdkazu();
})();
`;

export interface KabinaVstup {
  /** Adresa souboru s postavami, vrstvami a produkty. */
  zdroj: string;
  /** Jak dlouho stačí uložená kopie, v sekundách. */
  ttl: number;
}

/** Komentáře a odsazení pryč — skript se stahuje zákazníkovi do mobilu. */
function bezKomentaru(text: string): string {
  const out: string[] = [];
  let vBloku = false;
  for (const radek of text.split('\n')) {
    const orez = radek.trim();
    if (vBloku) {
      if (orez.includes('*/')) vBloku = false;
      continue;
    }
    if (orez.startsWith('/*')) {
      if (!orez.includes('*/')) vBloku = true;
      continue;
    }
    if (orez.startsWith('//')) continue;
    if (!orez) continue;
    out.push(orez);
  }
  return out.join('\n');
}

export function kabinaScript(vstup: KabinaVstup): string {
  const zdroj = String(vstup.zdroj ?? '').trim();
  const ttl = Math.max(30, Math.min(86400, Math.round(Number(vstup.ttl)) || 900));
  return bezKomentaru(TEMPLATE)
    .split(ZDROJ_MARK).join(zdroj)
    .split(TTL_MARK).join(String(ttl))
    .trim();
}

export const __test = { ZDROJ_MARK, TTL_MARK, bezKomentaru };
