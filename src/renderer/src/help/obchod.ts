import type { HelpTopic } from './types';

/*
 * Nápověda k modulům, které pracují s produkty a objednávkami.
 *
 * Postupy jsou seřazené podle toho, co člověk v modulu dělá nejčastěji —
 * ne podle toho, jak jdou tlačítka na obrazovce. První postup je vždycky
 * „běžný den"; výjimky a nastavení jsou až za ním.
 */

export const PTRANS: HelpTopic = {
  id: 'ptrans',
  title: 'Produkty a překlady',
  icon: 'globe',
  color: '#5f3fe8',
  intro: 'Překládá texty produktů do slovenštiny, angličtiny a dalších jazyků, doplňuje SEO a texty '
    + 'pro Google a hotové posílá do e-shopu. Pracuje se vždycky stejně: vybrat → přeložit → zkontrolovat → '
    + 'poslat do administrace.',
  areas: [
    { id: 'head', label: 'Záložky a načtení feedu', x: 0, y: 0, w: 12, h: 1, target: '.pt-modal .modal-head' },
    { id: 'filters', label: 'Hledání a filtry', x: 0, y: 1, w: 12, h: 1, target: '.pt-filters' },
    { id: 'list', label: 'Seznam produktů', x: 0, y: 2, w: 3, h: 5, target: '.pt-list' },
    { id: 'detail', label: 'Detail: čeština a vedle ní jazyky', x: 3, y: 2, w: 9, h: 5, target: '.pt-detail' },
    { id: 'foot', label: 'Akce s vybranými', x: 0, y: 7, w: 12, h: 1, target: '.pt-foot' }
  ],
  guides: [
    {
      title: 'Přeložit produkty a poslat je do e-shopu',
      when: 'Běžný postup — nové produkty, nové jazyky, nebo když se změnila čeština.',
      steps: [
        { text: 'Nahoře klikni na [Načíst aktuální feed]. Stáhne nejnovější data z e-shopu. **Překlady, které '
            + 'ještě nejsou v Upgates, zůstanou** — nic se neztratí.', area: 'head', target: '.pt-feedbtn' },
        { text: 'Ve filtru **Stav** nech „Čeká na překlad". Štítky u produktu říkají stav jazyka: červený chybí, '
            + 'oranžový je zastaralý (čeština se změnila), zelený s fajfkou je hotový.', area: 'filters' },
        { text: 'Zaškrtni produkty, které chceš přeložit — nebo nahoře [Vybrat všech …].', area: 'list' },
        { text: 'Dole klikni na [Přeložit vybrané]. V okně uvidíš odhad času a ceny; spusť. Průběh je vidět '
            + 'nahoře a okno můžeš zavřít — překlad běží dál na pozadí.', area: 'foot' },
        { text: 'Projdi hotové produkty v detailu. Co přišlo z paměti (stejná věta už byla přeložená), '
            + 'je podbarvené. Cokoli můžeš rovnou přepsat.', area: 'detail' },
        { text: 'Klikni na [Exportovat do administrace]. Otevře se import v Upgates se vloženým souborem — '
            + 'pokračuj podle postupu „Import v administraci" níž.', area: 'foot', target: '.pt-toadmin' }
      ]
    },
    {
      title: 'Import v administraci (po exportu)',
      when: 'Okno Upgates se otevřelo samo a soubor je vložený.',
      steps: [
        { text: 'Aplikace sama vybere **Upgates XML → aktualizovat stávající → jednorázově**. Zkontroluj to '
            + 'a klikni na „Vytvořit import" — to je jediné kliknutí, které musíš udělat ty.' },
        { text: 'Otevře se okno s nastavením importu. Aplikace v něm nechá „Úprava" **jen u toho, co soubor '
            + 'nese** (názvy, popisy, SEO, vlastní pole) a všechno ostatní přepne na „Nezpracovávat". Ceny, sklad, '
            + 'kategorie ani obrázky se tak změnit nemůžou.' },
        { text: 'Nahoře v okně je modrý rámeček, co aplikace nastavila. Zkontroluj a klikni na „Uložit".' },
        { text: 'Pole, která někdo mezitím upravil přímo v e-shopu, export **nepřepíše** a vypíše je '
            + 'v hlášce jako „ponecháno". Když chceš poslat svoji verzi, uprav pole v aplikaci ručně.' }
      ]
    },
    {
      title: 'Opravit jeden text ručně',
      when: 'Překlad se nepovedl nebo chceš jiné slovo.',
      steps: [
        { text: 'Klikni na produkt v seznamu.', area: 'list' },
        { text: 'V detailu je vlevo čeština a vedle ní každý jazyk. Přepiš text přímo v poli — uloží se, '
            + 'jakmile z pole odejdeš. Aplikace se z opravy učí a příště ji použije sama.', area: 'detail' },
        { text: 'Kruhová šipka v rohu pole přeloží znovu **jen to jedno pole**.', area: 'detail' },
        { text: 'Přepínač [Texty] / [Google a SEO] nahoře v detailu přepne na titulky a popisy pro vyhledávače '
            + 'a Google Nákupy.', area: 'detail' },
        { text: 'Hotovo pošli do e-shopu přes [Exportovat do administrace].', area: 'foot' }
      ]
    },
    {
      title: 'Doplnit údaje pro Google Nákupy',
      when: 'Google hlásí chybějící barvu, pohlaví nebo věk, nebo chybí titulky.',
      steps: [
        { text: 'Vyber produkty v seznamu.', area: 'list' },
        { text: 'Dole otevři [Úpravy vybraných] a zvol **Doplnit Google atributy**. Barva, pohlaví, věk, stav '
            + 'a „set" se spočítají z parametrů a kategorií — bez modelu, okamžitě.', area: 'foot' },
        { text: 'Ve stejné nabídce **Titulky pro Google ze šablony** poskládá titulky podle šablony '
            + 'z [Nastavení].', area: 'foot' },
        { text: 'Pošli do e-shopu přes [Exportovat do administrace].', area: 'foot' }
      ]
    },
    {
      title: 'Co je v dalších záložkách',
      steps: [
        { text: '[Nový produkt] — založení produktu od nuly, s texty, překlady a importem. Má vlastní nápovědu.', area: 'head' },
        { text: '[Kvalita] — kde feed kulhá: chybějící barvy, sety, nejčastější vady. Kliknutím na produkt '
            + 'se otevře rovnou jeho detail.', area: 'head' },
        { text: '[Jednotnost] — názvy, které se vymykají ostatním v kategorii, s návrhem srovnání.', area: 'head' },
        { text: '[Paměť] — přeložené odstavce a věty. Čím víc jich je, tím míň se platí za překlad '
            + 'a tím jednotnější jsou texty.', area: 'head' },
        { text: '[Nastavení] — jazyky, co se překládá, slovníček pojmů a šablony pro Google.', area: 'head' }
      ]
    }
  ],
  tips: [
    '**Načtení feedu nikdy nesmaže tvoje překlady**, které ještě nejsou v e-shopu. Přepíše jen to, co v e-shopu je.',
    'Export posílá **jen změny** — co v e-shopu už je, znovu nepíše.',
    'Stejná věta se modelu neposílá dvakrát: z paměti se vezme hotový překlad. Podobné věty dostane model jako vzor.',
    'Během překladu můžeš okno zavřít; průběh se ukazuje dole v hlavním okně.',
    'Další způsoby načtení (jen nové produkty, soubor XML) jsou pod třemi tečkami vedle [Načíst aktuální feed].'
  ],
  warnings: [
    '**Vrátit na stav z e-shopu** (v nabídce Úpravy vybraných) zahodí všechno, co aplikace u vybraných napsala '
      + 'a ještě není v e-shopu. Zeptá se předem, ale pak už to vrátit nejde.'
  ]
};

export const NEWPRODUCT: HelpTopic = {
  id: 'newproduct',
  title: 'Nový produkt',
  icon: 'plus',
  color: '#5f3fe8',
  intro: 'Založí produkt od nuly v šesti krocích: založení, fotky, texty, parametry, jazyky a kontrola '
    + 's importem. U každého kroku je vidět, jestli je hotový. Vpravo je náhled produktu a co ještě chybí.',
  areas: [
    { id: 'rail', label: 'Produkty podle stavu', x: 0, y: 0, w: 2, h: 8, target: '.np-rail' },
    { id: 'kroky', label: 'Kroky a jejich stav', x: 2, y: 0, w: 7, h: 1, target: '.np-stepper' },
    { id: 'main', label: 'Obsah kroku', x: 2, y: 1, w: 7, h: 7, target: '.np-step-body' },
    { id: 'gaps', label: 'Náhled a co ještě chybí', x: 9, y: 0, w: 3, h: 8, target: '.np-side' }
  ],
  guides: [
    {
      title: 'Založit produkt a dostat ho do e-shopu',
      steps: [
        { text: 'Vlevo [Nový produkt]. Produkty jsou rozdělené podle stavu: rozpracované, připravené, '
            + 'v katalogu (čekají na feed) a na e-shopu.', area: 'rail' },
        { text: '**Založení**: najdi **předlohu** — podobný produkt z e-shopu. Převezme se z něj kategorie, '
            + 'parametry a stavba textu. Kód nabídne další volný v řadě. Cena jen v korunách — eura dopočítá e-shop.', area: 'main' },
        { text: '**Fotky**: aplikace se podívá do Fotek produktů pod kódem. Co je převedené pro web, '
            + 'nahraje tlačítkem [Použít fotky z knihovny] — titulní bude první.', area: 'main' },
        { text: '**Texty**: přepiš, co je z předlohy (barva, vzor) — žluté štítky ukazují, co v textu zbylo. '
            + 'Aplikace upozorní i na popis, který je skoro stejný jako u předlohy.', area: 'main' },
        { text: '**Jazyky**: čeština, slovenština a angličtina vedle sebe. Když se čeština po překladu změní, '
            + 'překlad svítí jako **zastaralý** — [Přeložit znovu].', area: 'main' },
        { text: '**Kontrola a import**: [Uložit do katalogu], pak [Do administrace] — otevře import v Upgates. '
            + 'Import spustíš ty. Jakmile je produkt ve feedu, přesune se vlevo mezi „na e-shopu".', area: 'main' },
        { text: 'Mezi kroky se dá skákat nahoře. Kliknutí na položku v „Co ještě chybí" otevře správný krok.', area: 'kroky' }
      ]
    },
    {
      title: 'Série barevných variant',
      when: 'Stejný motýlek v pěti barvách.',
      steps: [
        { text: 'Hotový první kus, nahoře [Série variant].', area: 'kroky' },
        { text: 'Napiš slovo, které se mění (např. „bordó"), a pro každou variantu kód a nové slovo. '
            + 'Každý řádek založí rozpracovaný produkt se stejnými kategoriemi, parametry, cenou a textem.', area: 'main' },
        { text: 'Pak u každého jen zkontroluj text, přidej fotky z knihovny a přelož.', area: 'rail' }
      ]
    },
    {
      title: 'Přepsat část textu modelem',
      steps: [
        { text: 'V popisu označ myší větu nebo odstavec.', area: 'main' },
        { text: 'Zadej, co s ním (zkrátit, víc o materiálu…), a návrh potvrď [Použít] nebo zahoď [Nechat].', area: 'main' }
      ]
    }
  ],
  tips: [
    'Rozdělaný produkt se ukládá průběžně — zavřít okno nevadí.',
    'Produkt, který ještě není na e-shopu, se dá fotit pod svým kódem — fotky čekají v knihovně.',
    'Tlačítko [XML] uloží celý produkt do souboru, kdybys ho chtěl importovat ručně.',
    'Odkazy v popisu se při překladu samy přepíšou na slovenské a anglické adresy, pokud je aplikace zná.'
  ]
};

export const BANNERS: HelpTopic = {
  id: 'banners',
  title: 'Bannery',
  icon: 'banner',
  color: '#c23a3a',
  intro: 'Dlaždice na úvodní stránce e-shopu — s fotkou nebo videem, textem, odpočtem či slevovým kódem. '
    + 'Sady se dají naplánovat dopředu a v náhledu vpravo běží přesně ten skript, který bude na webu.',
  areas: [
    { id: 'status', label: 'Stav vystavení', x: 0, y: 0, w: 12, h: 1, target: '.wt-status' },
    { id: 'sets', label: 'Sady a jejich platnost', x: 0, y: 1, w: 2, h: 7, target: '.wt-list' },
    { id: 'edit', label: 'Úprava: sada, bannery, bloky, odkazy', x: 2, y: 1, w: 4, h: 6, target: '.bn-edit' },
    { id: 'save', label: 'Uložit a vystavit', x: 2, y: 7, w: 4, h: 1, target: '.bn-save' },
    { id: 'preview', label: 'Živý náhled (počítač, tablet, telefon)', x: 6, y: 1, w: 6, h: 7, target: '.bn-right' }
  ],
  guides: [
    {
      title: 'Nová akce na úvodní stránce',
      when: 'Sleva, novinka, svátek — cokoli, co má být na úvodní stránce.',
      steps: [
        { text: 'Vlevo klikni na [Nová sada]. V části [Sada] dej název, **platnost od–do** a rozvržení '
            + '(kolik dlaždic vedle sebe).', area: 'sets' },
        { text: 'V části [Bannery] je pás dlaždic. Plusem přidáš další; nabídne předlohy.', area: 'edit', target: '.bn-strip' },
        { text: 'U vybrané dlaždice v [Obsah] přetáhni fotku nebo video do plochy — převede se a nahraje '
            + 'do e-shopu samo. Pak napiš nadpis, text a tlačítko.', area: 'edit' },
        { text: 'Klikni na [Přeložit tento banner]. Přeloží jen tuhle dlaždici; ostatní nechá být.', area: 'edit' },
        { text: 'Vpravo přepni jazyk a zařízení a zkontroluj, jak to vypadá — hlavně na telefonu.', area: 'preview' },
        { text: '[Uložit a vystavit]. Na webu je to do minuty.', area: 'save' }
      ]
    },
    {
      title: 'Když něco není přeložené',
      when: 'Na dlaždici svítí oranžový štítek „SK a EN" nebo je nad uložením žlutý pruh.',
      steps: [
        { text: 'Oranžový štítek na dlaždici říká, kterému jazyku chybí text.', area: 'edit', target: '.bn-strip' },
        { text: 'Při uložení se aplikace zastaví a vyjmenuje, co chybí. Bez toho by návštěvníci slovenského '
            + 'a anglického webu viděli **češtinu**.', area: 'save' },
        { text: '[Doplnit překlady a uložit] přeloží **jen prázdná políčka** — co už je přeložené nebo ručně '
            + 'upravené, nechá být. Pak sadu uloží.', area: 'save' },
        { text: '[Uložit bez překladu] použij jen tehdy, když to tak opravdu chceš.', area: 'save' }
      ]
    },
    {
      title: 'Naplánovat akci dopředu',
      steps: [
        { text: 'Sadě nastav **platnost od** v budoucnu. V seznamu bude jako „Chystá se" a na web naskočí sama.', area: 'sets' },
        { text: 'Když se překrývá s jinou sadou, aplikace nabídne [Uložit a zkrátit předchozí] — předchozí sada '
            + 'skončí přesně tam, kde nová začne.', area: 'save' },
        { text: 'Jedna dlaždice může mít vlastní termín (třeba „doprava zdarma jen o víkendu") — nemusíš kvůli '
            + 'ní zakládat celou sadu.', area: 'edit' }
      ]
    },
    {
      title: 'Odpočet, slevový kód, efekty',
      steps: [
        { text: 'U dlaždice otevři [Efekty]. Vyber odpočet do data, slevový kód (dá se zkopírovat jedním '
            + 'klepnutím), doručení do Vánoc nebo padající sníh či emoji.', area: 'edit' },
        { text: 'Odpočet se v náhledu hýbe stejně jako na webu.', area: 'preview' }
      ]
    },
    {
      title: 'Opakovat loňskou kampaň',
      steps: [
        { text: 'U hotové sady klikni na [Odložit stranou] — uloží se jako šablona i s texty a efekty.', area: 'save' },
        { text: 'Příště ji najdeš vlevo v [Odložené sady] a jedním kliknutím z ní uděláš novou sadu.', area: 'sets' }
      ]
    }
  ],
  tips: [
    '[Přeložit tento banner] je bezpečnější než [Celou sadu] — celá sada přepíše i ručně doladěné překlady.',
    'Proklikovost (číslo v rohu dlaždice) je z Google Analytics za 28 dní.',
    'Fotka se sama zmenší a převede na WebP; video může být rovnou z telefonu.',
    'Záložka [Kód do e-shopu] má skript do šablony e-shopu — vkládá se jen jednou, při prvním nasazení.'
  ],
  warnings: [
    'Sada se ukládá **rovnou na web**. Před uložením se podívej do náhledu na telefon.'
  ]
};

export const PACKING: HelpTopic = {
  id: 'packing',
  title: 'Balení objednávek',
  icon: 'bag',
  color: '#c2683a',
  intro: 'Fronta objednávek k zabalení a u každé odškrtávací seznam kusů. Zvýrazní, co se plete — '
    + 'víc kusů než jeden, varianty, dobírku, zahraničí. Odškrtnutí se ukládá, takže přerušené balení '
    + 'se dá kdykoli dobrat i z telefonu.',
  areas: [
    { id: 'find', label: 'Hledání, fáze a doprava', x: 0, y: 0, w: 12, h: 1 },
    { id: 'list', label: 'Fronta objednávek', x: 0, y: 1, w: 4, h: 7, target: '.pk-list' },
    { id: 'order', label: 'Objednávka k odškrtání', x: 4, y: 1, w: 8, h: 7, target: '.pk-panels' }
  ],
  guides: [
    {
      title: 'Zabalit objednávky',
      when: 'Každý den u balicího stolu.',
      steps: [
        { text: 'Nahoře je vidět fáze objednávek: čeká na platbu → k zabalení → zabaleno → odesláno → doručeno. '
            + 'Klik na fázi ukáže **jen ji**, další klik přidá další, klik na vybranou ji vyjme; [vše] filtr zruší.', area: 'find' },
        { text: 'Karta objednávky vlevo: nahoře číslo a **stav na první pohled** (K zabalení, Zabaleno, Na cestě, '
            + 'K vyzvednutí, Doručeno s datem, Problém, Storno — u odeslaných podle dopravce), pod ním zákazník a kdy objednal, '
            + 'doprava a dobírka, dole čtyři kroky a buď položky, nebo poslední hláška dopravce. Kliknutím na hlášku se '
            + 'rozbalí sledování: číslo zásilky (klik zkopíruje), [Zjistit teď], [U dopravce] a [Zapsat do e-shopu].', area: 'list' },
        { text: 'Načti čtečkou **číslo faktury** z papíru, nebo ho napiš do hledání — otevře se ta objednávka.', area: 'find' },
        { text: 'Vpravo odškrtávej kusy, jak je dáváš do krabice. Množství větší než 1 a varianta (délka, šířka) '
            + 'jsou zvýrazněné.', area: 'order' },
        { text: 'Poznámka zákazníka je ve výrazném rámečku nad dopravou — přečti ji před zalepením.', area: 'order' },
        { text: 'Dole klikni na [Zabaleno]. Dokud něco chybí, tlačítko říká, kolik kusů zbývá. Omyl vrátíš '
            + 'tlačítkem [Zabaleno — vrátit zpět].', area: 'order' }
      ]
    },
    {
      title: 'Faktury, odeslání a štítky',
      when: 'Zaškrtnuté objednávky (nebo všechny zobrazené, když nic zaškrtnuté není) jdou jedním kliknutím.',
      steps: [
        { text: 'Před tlačítky je napsané, na co platí: **Pro N vybraných** (zaškrtnuté), nebo **Pro všechny zobrazené**. '
            + 'Najetím myší na tlačítko se ukáže, co přesně se stane, krok za krokem.', area: 'find', target: '.pk-ship' },
        { text: '[Vytisknout faktury] spojí faktury do jednoho PDF a pošle ho rovnou na tiskárnu faktur — bez dialogu. '
            + 'Dokud tiskárna faktur nastavená není, tlačítko se jmenuje [Faktury do PDF] a zeptá se, kam soubor uložit.', area: 'find', target: '.pk-ship' },
        { text: 'Šipka u faktur: **Jen uložit jako PDF** (tentokrát netisknout), **Zahodit stažené faktury** (po opravě '
            + 'faktury v administraci) a **Nastavení tisku faktur** — vlastní tiskárna (jiná než pro štítky), kopie, '
            + 'oboustranně, kopie PDF do Stažených, zkušební stránka.', area: 'find', target: '.pk-ship' },
        { text: '[Podat zásilky] založí zásilky u dopravců — každou u toho, kdo ji veze (Zásilkovna, PPL, Balíkovna najednou) — '
            + 'a jejich štítky hned vytiskne (nebo odloží do zásobníku, podle nastavení tiskárny štítků). Kde je API, jde to '
            + 'na pozadí; bez API se podá v administraci naučeným postupem. Už podané se znovu nepodávají; číslo na '
            + 'tlačítku je, kolik se opravdu podá.', area: 'find', target: '.pk-ship' },
        { text: 'Šipka u [Podat zásilky]: podat jen u jednoho dopravce (s tím, jak se podá a kolik je už podaných), '
            + 'tentokrát štítky jinam (do zásobníku / hned na tiskárnu) a objednávky, u kterých aplikace nepozná dopravce.', area: 'find', target: '.pk-ship' },
        { text: '[Vytisknout štítky] je pro už podané zásilky — uložené štítky hned, ostatní stáhne od dopravce; nepodané '
            + 'nejdřív nabídne podat. Šipka: štítky jen jednoho dopravce, **Odložit do zásobníku**, **Vytisknout zásobník**, '
            + 'Tiskárna štítků.', area: 'find', target: '.pk-ship' },
        { text: 'Ozubené kolečko vpravo: Tiskárna štítků, Tisk faktur a Dopravci na jednom místě.', area: 'find', target: '.pk-nast' },
        { text: 'U každé objednávky vpravo čtyři ikonky: **dokument = faktura · nákladák = podáno dopravci · čárový kód = štítek · krabice = sledovací číslo v e-shopu**. Přerušovaný rámeček = '
            + 'ještě ne, modrá = stažené (čeká na tisk), fialová = štítek v zásobníku, zelená s fajfkou = hotovo, oranžová '
            + 's vykřičníkem = něco chybí. Najetím myší se ukáže podrobnost (kdy, na jakou tiskárnu, jaké číslo). Legenda je '
            + 'nad seznamem; skrytá jde vrátit z ozubeného kolečka.', area: 'list', target: '.pk-stavy' },
        { text: 'Mají-li objednávky poznámku pro dopravce, aplikace se předem zeptá v **jednom okně** za všechny dopravce, '
            + '**kterou** poslat — každou schvaluješ zvlášť.', area: 'find' },
        { text: 'Poprvé bez API se okno administrace (PPL, Podání Online) otevře a aplikace se učí: podej a stáhni '
            + 'štítky jako obvykle a klikni nahoře na Hotovo. Příště to proběhne na pozadí.', area: 'find' }
      ]
    },
    {
      title: 'Tiskárna štítků (VEVOR přes USB nebo Bluetooth)',
      when: 'Štítky mají vyjíždět samy, bez dialogu a ukládání souborů.',
      steps: [
        { text: 'Ozubené kolečko v liště → [Tiskárna štítků]. Přes kabel: nainstaluj ovladač VEVOR a vyber **USB (ovladač)** — '
            + 'štítková tiskárna se předvybere sama.', area: 'find', target: '.pk-ship' },
        { text: 'Bez kabelu (Y428BT): **Bluetooth** → [Najít tiskárnu] a vyber ji ze seznamu. Spárování se pamatuje.', area: 'find' },
        { text: '[Zkušební štítek] ověří rozměr 100 × 150 mm, otočení a sytost. Kdyby přes Bluetooth vyšel '
            + 'negativ, zaškrtni „Obrátit barvy".', area: 'find' },
        { text: 'Zapni **Po zabalení rovnou štítek**: u objednávky Zásilkovnou se při [Zabaleno] založí zásilka '
            + 'a štítek vyjede, zatímco balíš další.', area: 'find' },
        { text: 'Poslední tisky jsou v tom samém okně — [Znovu] vytiskne štítky ještě jednou.', area: 'find' }
      ]
    },
    {
      title: 'Štítky na arch A4 a štítek u objednávky',
      when: 'Tiskneš na běžnou tiskárnu na samolepicí archy (i načaté), nebo potřebuješ štítek jedné objednávky.',
      steps: [
        { text: 'V okně [Tiskárna] u každého dopravce vyber, kam štítky jdou: **Termotiskárna**, **Arch A4**, nebo **Jen PDF**. '
            + 'U Zásilkovny i velikost štítku (A6, A7, A8).', area: 'find', target: '.pk-ship' },
        { text: 'U archu A4 vyber tiskárnu a druh archu (4, 2 nebo 8 na A4). Načatý arch: klikni na jeho **první volné políčko** — '
            + 'aplikace si pak sama pamatuje, kde arch končí.', area: 'find' },
        { text: 'Když tisk sedí vedle, vytiskni [Zkušební arch] na obyčejný papír, přilož ho proti světlu k archu se štítky '
            + 'a dolaď posun v milimetrech.', area: 'find' },
        { text: 'U objednávky v detailu je [Štítek]: uložený štítek vytiskne hned, jinak ho u dopravce stáhne (Zásilkovna, PPL s API), '
            + 'nebo objednávku podá přes administraci (PPL a Balíkovna bez API).', area: 'find', target: '.pk-stitek' }
      ]
    }
  ],
  tips: [
    'Rozdělané balení na počítači uvidíš i na telefonu a naopak.',
    'Arch od dopravce (čtyři nebo dva štítky na A4) aplikace sama rozdělí na jednotlivé štítky; prázdná místa vynechá.',
    'Štítky se při podání ukládají k objednávkám — v seznamu je u nich „štítek", a vytisknout se dají znovu i bez sítě.',
    'PPL a Balíkovnu se aplikace při prvním podání naučí (okno s proužkem „Učím se“, nakonec Hotovo) — '
      + 'příště podá a stáhne štítky na pozadí. Vypnout nebo naučit znovu jde v okně Tiskárna.',
    'Při učení zaškrtni v seznamu zásilek ty, které tiskneš — proužek ukáže „zásilky ✓“. Příště aplikace zaškrtne '
      + 'řádky právě podávaných objednávek (podle čísla, jména a PSČ), ne ty samé řádky. Formát (jen etiketa, 4 na A4) si pamatuje.',
    'Štítky i u už podaných zásilek: tlačítko [Štítek] u objednávky, nebo vyber objednávky a [Vytisknout štítky]. Když aplikace '
      + 'o podání neví, zeptá se — „Už jsou podané" stáhne štítek z administrace (tisk štítků se jednou naučí).',
    'Faktury a štítky mají každé svoji tiskárnu: faktury běžnou A4 (Nastavení tisku faktur), štítky termotiskárnu nebo arch. '
      + 'Na Macu se faktury tisknou tiše; na Windows se PDF otevře k tisku.',
    'Zásobník (šipka u Vytisknout štítky) sbírá štítky na společný tisk (na arch A4 jdou za sebou). V Tiskárně nastav „Stažené štítky: do zásobníku" '
      + 'a štítky po podání a po zabalení počkají tam; tlačítko u objednávky tiskne vždy hned.',
    'Okno Dopravci (ozubené kolečko) říká, který druh dopravy veze kdo — zahraniční doprava přes Zásilkovnu (i s jejím dopravcem na adresu), '
      + 'Balíkovo přes PPL. Co aplikace nepozná, ukáže na tlačítku číslem.',
    'Okno [Sledování] ukazuje sledovací čísla zásilek a kde zásilka je (na cestě, k vyzvednutí, doručeno, problém). '
      + 'Čísla přibývají sama — z API dopravců, ze stažených štítků i z e-shopu; stav se kontroluje sám přes API, jinak ze stránky dopravce.',
    'V [Sledování] tlačítko [Do Upgates] zapíše čísla k objednávkám: importem CSV v administraci (poprvé potvrdíš ty, '
      + 'pak to aplikace umí sama) nebo přes Upgates API. V záložce Nastavení zvolíš, jestli se mění i stav objednávky.',
    'Balíkovna jde přes API České pošty, když v Nastavení → Doprava a doklady vyplníš Api-Token a secretKey — '
      + 'jinak dál přes Podání Online a naučený postup.',
    'Ikona se šipkou vedle faktur zahodí stažené faktury, když se po opravě adresy změnily.'
  ]
};

export const CATALOG: HelpTopic = {
  id: 'catalog',
  title: 'Katalog a naskladnění',
  icon: 'layers',
  color: '#3a7bc2',
  intro: 'Co máme a kolik toho je a příjem nového zboží. Dvě záložky nad jedním seznamem produktů. '
    + 'Naskladnění se dá začít u regálu na telefonu a dokončit na počítači. Štítky mají vlastní okno (Štítky produktů).',
  areas: [
    { id: 'tabs', label: 'Produkty · Naskladnění', x: 0, y: 0, w: 12, h: 1, target: '.kat-tabs' },
    { id: 'main', label: 'Seznam / rozpracované naskladnění', x: 0, y: 1, w: 8, h: 7 },
    { id: 'side', label: 'Detail s variantami a sklady', x: 8, y: 1, w: 4, h: 7 }
  ],
  guides: [
    {
      title: 'Naskladnit nové zboží',
      when: 'Přišla dodávka.',
      steps: [
        { text: 'Otevři záložku [Naskladnění] a klikni na [Nové naskladnění].', area: 'tabs' },
        { text: 'Do pole nahoře načítej čtečkou QR kódy ze štítků — nebo piš kód či název (diakritika nevadí). '
            + 'U produktu s variantami vyber konkrétní délku nebo velikost.', area: 'main', target: '.kat-scanbar' },
        { text: 'Počty u řádků uprav šipkami nebo přepsáním.', area: 'main' },
        { text: '[Zkontrolovat] ukáže, co se zapíše. Aplikace otevře Upgates (Sklad → Naskladňování) a položky '
            + 'do formuláře vloží sama.', area: 'main' },
        { text: 'V Upgates klikni na uložit, pak v aplikaci potvrď [Uložil jsem to]. Teprve tím je naskladnění zapsané.', area: 'main' },
        { text: '[Štítky] u naskladnění otevře Štítky produktů rovnou s naskladněnými položkami a počty.', area: 'main' }
      ]
    },
    {
      title: 'Najít, kolik čeho je',
      steps: [
        { text: 'Záložka [Produkty]: hledej názvem, kódem nebo EANem; filtruj kategorií nebo jen skladem.', area: 'tabs' },
        { text: 'Klikni na produkt — vpravo uvidíš varianty a sklad každé z nich.', area: 'side' }
      ]
    }
  ],
  tips: [
    'Zásoby se berou z rychlého skladového feedu — obnovuje se každé dvě hodiny.',
    'Kód produktu má přednost před EANem: čtečka nikdy nenaskladní jiný produkt se stejným EANem.',
    'Rozpracované naskladnění se slučuje mezi telefonem a počítačem — nic se nesčítá dvakrát.'
  ]
};

export const STITKY: HelpTopic = {
  id: 'stitky',
  title: 'Štítky produktů',
  icon: 'tag',
  color: '#8a5cf6',
  intro: 'Štítky na zboží pro termotiskárnu i na archy A4: název, velikost, materiál, prací symboly, '
    + '„Vyrobeno v", vlastní text, logo a QR kód. Štítek se u každé varianty pamatuje, takže příště stačí '
    + 'zadat počet. Navíc volné štítky jen s textem a logem („Děkujeme").',
  areas: [
    { id: 'seznam', label: '1 · Co tisknout', x: 0, y: 0, w: 3, h: 8, target: '.sp-seznam' },
    { id: 'obsah', label: '2 · Obsah štítku', x: 3, y: 0, w: 6, h: 8, target: '.sp-obsah' },
    { id: 'tisk', label: '3 · Náhled a tisk', x: 9, y: 0, w: 3, h: 8, target: '.sp-tisk-sloupec' }
  ],
  guides: [
    {
      title: 'Vytisknout štítky na zboží',
      steps: [
        { text: 'Vlevo najdi produkt (název nebo kód) a klikni na variantu — nebo [+ všechny varianty]. '
            + '[Z naskladnění] načte poslední naskladnění i s počty.', area: 'seznam' },
        { text: 'Počet uprav u řádku; klik na „sklad 4" vedle něj dá tolik štítků, kolik je kusů na skladě. '
            + '[počet podle zásob] to udělá u všeho, co přidáš, [všem podle zásob] u celého seznamu.', area: 'seznam' },
        { text: 'Uprostřed vyplň obsah: materiál a „Vyrobeno v" se vybírají ze seznamu (ať je znění všude stejné), '
            + 'prací symboly klikem — z každé skupiny jeden. Velikost se předvyplní z varianty.', area: 'obsah' },
        { text: 'Vpravo zvol formát (termotiskárna nebo arch A4) a zkontroluj náhled. Když se něco nevejde, '
            + 'aplikace napíše co.', area: 'tisk' },
        { text: '[Vytisknout] — štítky se při tisku samy uloží k variantám; příště se nabídnou samy.', area: 'tisk' }
      ]
    },
    {
      title: 'Produkt ještě štítek nemá',
      steps: [
        { text: 'Když ho má jiná varianta téhož produktu, převezme se sám (jen velikost je nová) — značka „předloha".', area: 'seznam' },
        { text: 'Jinak v poli [Štítek] zvol „Podle jiného produktu…" a najdi produkt s podobným štítkem.', area: 'obsah' },
        { text: 'Pod editorem [na položky bez uloženého štítku] zkopíruje materiál, péči a „Vyrobeno v" na celý seznam najednou.', area: 'obsah' }
      ]
    },
    {
      title: 'Upravit rozložení a velikost písma',
      steps: [
        { text: 'Automaticky aplikace zkusí všechna rozložení (QR vpravo, QR v rohu s názvem přes celou šířku, QR dole) '
            + 'a vybere to, kde se vejde všechno a největším písmem.', area: 'tisk' },
        { text: 'Pod náhledem otevři [Rozložení a velikost písma]: kam s QR kódem, zarovnání a u každého údaje '
            + '− / + proti automatice (60–180 %).', area: 'tisk' },
        { text: 'Úpravy se uloží se štítkem a platí na všech rozměrech. Když se něco nevejde nebo zkrátí, '
            + 'náhled to napíše — [vše zpět na automatiku] vrátí výchozí stav.', area: 'tisk' }
      ]
    },
    {
      title: 'Arch A4 a načatý arch',
      steps: [
        { text: 'U formátů A4 je pod náhledem arch — klikni na políčko, odkud je volný. Příště aplikace začne '
            + 'tam, kde skončila.', area: 'tisk' },
        { text: 'Tiskárna A4 a posun archu se nastavují v Balení → ozubené kolečko → Tiskárna štítků.', area: 'tisk' }
      ]
    }
  ],
  tips: [
    'Volné štítky (Děkujeme, Veselé Vánoce…) jsou ve vlastní záložce — uložené se dají použít znovu.',
    'V Uložených jsou všechny štítky po produktech: tisk, úprava, kopie, smazání.',
    'V Nastavení: seznamy materiálů a „Vyrobeno v", co je v QR (odkaz na produkt, nebo jen kód), logo a vlastní rozměry. '
      + 'Prvky se na každém rozměru rozloží samy.',
    'QR s odkazem na produkt nese za mřížkou i kód varianty — čtečka v aplikaci (naskladnění) z něj pozná přesnou variantu.'
  ]
};

export const ARTICLES: HelpTopic = {
  id: 'articles',
  title: 'Články',
  icon: 'fileText',
  color: '#2f9e6e',
  intro: 'Píše články do blogu podle zadání — s produkty, obrázky a odkazy — a překládá je do ostatních '
    + 'jazyků. Hlídá i odkazy ve starších článcích.',
  areas: [
    { id: 'tabs', label: 'Články · Znalosti · Odkazy · Mapa adres · Nastavení', x: 0, y: 0, w: 12, h: 1 },
    { id: 'list', label: 'Seznam článků', x: 0, y: 1, w: 4, h: 7, target: '.ar-list' },
    { id: 'detail', label: 'Zadání · Text · Statistika', x: 4, y: 1, w: 8, h: 7, target: '.ar-detail' }
  ],
  guides: [
    {
      title: 'Napsat nový článek',
      steps: [
        { text: 'Klikni na [Nový] a vyplň **téma**. U názvu zvol, jestli ho AI smí vylepšit, nebo ho má vzít přesně.', area: 'list' },
        { text: 'Do **Z naší praxe** napiš, co víte jen vy (co zákazníci řeší, co se osvědčilo). Zkušenost z první '
            + 'ruky je to, čím se článek liší od textů z AI.', area: 'detail' },
        { text: 'Zadání jde po krocích: produkty z feedu, odkazy (kategorie ze stromu e-shopu nebo jiný článek — adresy '
            + 've všech jazycích se doplní samy), obrázky a videa. Vyber jazyky a délku.', area: 'detail' },
        { text: 'U obrázku napiš, co na něm je, a případně popisek. **Přesně** = popisek se použije doslova a do dalších '
            + 'jazyků se jen přeloží; **AI může upravit** = smí ho přeformulovat.', area: 'detail' },
        { text: 'Video vložíš z počítače, nebo adresou z YouTube. Zvol, jestli ho spustí čtenář, nebo hraje samo '
            + 'dokola (bez zvuku).', area: 'detail' },
        { text: 'Do **Vyhledávaných výrazů** napiš, co lidé hledají; do **Pokynů pro AI** cokoli dalšího.', area: 'detail' },
        { text: 'Zadání se ukládá samo. Nech článek napsat — v záložce [Text] ho uvidíš v náhledu i v HTML.', area: 'detail' },
        { text: 'Pohled [SEO a AI] ukáže, jak bude článek vypadat ve vyhledávání, co opravit (titulek, popis, '
            + 'hlavní výraz, FAQ, obrázky) a strukturovaná data, která půjdou s exportem.', area: 'detail' },
        { text: '[Do e-shopu] uloží článek jako XML a otevře import v administraci.', area: 'detail' },
        { text: 'Jazyky vybrané v zadání se píšou rovnou. Jazyk, který text ještě nemá, přeložíš tlačítkem '
            + '[Přeložit do SK] (EN…) — hotový jazyk jde přeložit znovu tlačítkem [Přeložit znovu].', area: 'detail' }
      ]
    },
    {
      title: 'Vzhledy z kabiny v článku',
      steps: [
        { text: 'V kroku Produkty je pod produkty **Vzhledy v kabině**. Zelené produkty kabina umí ukázat na modelu, '
            + 'modré jsou doplňky „navíc k vzhledu" (manžetové knoflíčky), šedé v kabině zatím nejsou (najetím se ukáže proč).', area: 'detail' },
        { text: '[Navrhnout vzhledy] je složí samo: od každého místa na modelu jeden kus, dětské kusy na dětský model, '
            + 'k sobě stejná látka a barvy, které ladí. Jeden kus (třeba kšandy) může být ve více vzhledech.', area: 'detail' },
        { text: 'Každý vzhled jde upravit: jméno, pro jaký model, kusy (+ Přidat kus…, × odebrat) a poznámka pro AI, '
            + 'k čemu se hodí. Když se dva kusy perou o jedno místo, nebo je kus vyprodaný, aplikace to napíše.', area: 'detail' },
        { text: 'Klik na obrázek modelu otevře náhled — přesně to, co uvidí čtenář po kliknutí v článku (Počítač / Telefon).', area: 'detail' },
        { text: 'S **Vložit vzhledy do článku** AI každý vzhled uvede větou a vloží kartu s obrázkem modelu, kusy '
            + 'a tlačítkem „Zobrazit vzhled v kabině". Obrázky se před psaním nahrají na e-shop; v překladu je karta '
            + 'v jazyce a s odkazem toho trhu.', area: 'detail' }
      ]
    },
    {
      title: 'Znalosti pro články',
      steps: [
        { text: 'Záložka [Znalosti] → [Nahrát soubory]: příručky o stylu, etiketě a kombinování (PDF, Word, text). '
            + '[Vložit text] pro vlastní pravidla, [Přidat článek] pro hotové články.', area: 'tabs' },
        { text: 'V zadání článku nech zapnuté **Opřít se o znalosti**. AI si z nich vezme jen to, co se k tématu hodí, '
            + 'a co v nich není, si nemá vymýšlet.', area: 'detail' }
      ]
    },
    {
      title: 'Opravit vadné odkazy',
      steps: [
        { text: 'Záložka [Odkazy] → [Zkontrolovat]. Najde odkazy, které vedou na smazanou nebo přesunutou stránku.', area: 'tabs' },
        { text: 'U každého navrhne náhradu; [Opravit] ji použije, [Je v pořádku] odkaz nechá.', area: 'detail' },
        { text: '[Mapa adres] říká, která česká stránka odpovídá které slovenské a anglické — podle ní se '
            + 'odkazy překládají.', area: 'tabs' }
      ]
    }
  ],
  tips: [
    'Strukturovaná data (článek, FAQ, drobečky) skládá aplikace při exportu se správnou adresou a datem — model je nepíše.',
    'Autora článků (jméno a kdo to je) nastavíš v Nastavení článků — jde do strukturovaných dat, Google i AI váží, kdo radí.',
    'Pohled [SEO a AI] hlídá i výplňové fráze, podle kterých se pozná text z AI („v dnešní době", „hraje klíčovou roli"…).',
    'Export zařadí článek do blogu i na hlavní stránku (Nastavení článků → Kategorie při importu).',
    'Model pro psaní článků se mění v Nastavení článků nebo v Nastavení → AI → Modely AI.',
    'Statistika ukazuje návštěvnost článku z Google Analytics.',
    'Odkaz, pro který se nenajde překlad, zůstane český — rozbitý odkaz by byl horší.'
  ]
};

export const FOTKY: HelpTopic = {
  id: 'fotky',
  title: 'Fotky produktů',
  icon: 'folder',
  color: '#2f8fc2',
  intro: 'Knihovna fotek po produktech: originály z focení, úpravy z Photoshopu, WebP pro e-shop a záloha '
    + 'všeho, co je na e-shopu. Funguje i pro produkty, které na e-shopu ještě nejsou.',
  areas: [
    { id: 'list', label: 'Produkty podle toho, co s nimi je potřeba udělat', x: 0, y: 0, w: 4, h: 8, target: '.fo-list' },
    { id: 'detail', label: 'Fotky produktu: z focení → upravené → pro web', x: 4, y: 0, w: 8, h: 8, target: '.fo-detail' }
  ],
  guides: [
    {
      title: 'Od focení na e-shop',
      steps: [
        { text: 'Ve focení vyber produkt (klávesa P) — snímky se uloží rovnou do složky produktu v knihovně.', area: 'list' },
        { text: 'Tady vyber fotky a [Upravit ve Photoshopu]. JPEG se otevře jako kopie ve složce upravené — '
            + 'po uložení (Cmd+S) se úprava objeví sama. Z RAW exportuj JPEG nebo PNG do složky upravene.', area: 'detail' },
        { text: '[Převést pro web] udělá WebP s názvem produktu. Hvězdičkou vyber titulní fotku, šipkami pořadí.', area: 'detail' },
        { text: '[Nahrát na e-shop] otevře produkt v administraci a fotky vloží. Staré smažeš a produkt uložíš sám.', area: 'detail' }
      ]
    },
    {
      title: 'Produkt, který ještě není na e-shopu',
      steps: [
        { text: 'Vlevo naťukej kód a Enter — knihovna založí složku podle kódu.', area: 'list' },
        { text: 'Fotky připrav stejně. Filtr **Čeká na produkt** ukazuje, co je hotové a čeká.', area: 'list' },
        { text: 'Až se produkt objeví ve feedu, aplikace se ozve a fotky nahraješ jedním klikem.', area: 'detail' }
      ]
    }
  ],
  tips: [
    'Knihovna je v podsložce sdílené složky aplikace (iCloud), takže ji vidí všechny počítače.',
    '[Nastavení a záloha] stáhne všechny fotky z e-shopu v plné kvalitě — podruhé jen nové.',
    'Soubory jde do pruhu přetáhnout z Finderu.'
  ]
};

export const MEDIA: HelpTopic = {
  id: 'media',
  title: 'Konvertor médií',
  icon: 'image',
  color: '#3a9ec2',
  intro: 'Převádí fotky do WebP a videa do WebM — ručně, hromadně, z produktů v e-shopu, nebo samo ze '
    + 'hlídané složky. Originály nikdy nepřepisuje.',
  areas: [
    { id: 'tabs', label: 'Soubory · Produkty · Hlídané složky · Nastavení', x: 0, y: 0, w: 12, h: 1 },
    { id: 'main', label: 'Soubory k převodu a výsledky', x: 0, y: 1, w: 12, h: 7, target: '.md-main' }
  ],
  guides: [
    {
      title: 'Převést pár fotek',
      steps: [
        { text: 'V [Soubory] klikni na [Vybrat soubory] nebo je přetáhni do okna.', area: 'main' },
        { text: 'Pro ořez klikni na fotku — vyber poměr stran (třeba čtverec) a posuň rámeček.', area: 'main' },
        { text: '[Převést]. Výsledky jsou ve složce z [Kam ukládat].', area: 'main' }
      ]
    },
    {
      title: 'Fotky produktů do WebP přímo v e-shopu',
      steps: [
        { text: 'Záložka [Produkty], filtr **Chybí WebP**.', area: 'tabs' },
        { text: 'Vyber produkt — předvybrané jsou fotky, které ještě nejsou WebP. Tlačítkem Porovnat uvidíš '
            + 'originál a výsledek vedle sebe se společnou lupou.', area: 'main' },
        { text: '**Převést a nahrát** otevře produkt v administraci a fotky do něj vloží. Staré fotky smažeš '
            + 'a produkt uložíš sám.', area: 'main' }
      ]
    },
    {
      title: 'Focení rovnou do WebP (hlídaná složka)',
      steps: [
        { text: 'V [Hlídané složky] klikni na [Přidat složku] a vyber složku, kam fotíš.', area: 'tabs' },
        { text: 'Ořez nastav jednou podle první fotky — použije se na všechny další.', area: 'main' },
        { text: 'Co do složky přibude, se samo převede do podsložky. Funguje i se zavřeným oknem konvertoru.', area: 'main' }
      ]
    }
  ],
  tips: [
    'Videa převádí ffmpeg. Když chybí, aplikace řekne, jak ho nainstalovat ([Nastavení] → Ověřit).',
    'Kvalitu a rozlišení jde nastavit pro jednotlivý produkt — látka s jemnou strukturou snese míň komprese.'
  ]
};
