import type { HelpTopic } from './types';

/**
 * Nápověda k Reklamám.
 *
 * Fáze 1 jen čte, takže nápověda vysvětluje hlavně čísla: odkud jsou,
 * co znamená zisk po reklamě a proč má každý produkt jiné PNO. Bez toho
 * se čísla čtou jako v Google Ads (tržba, ROAS) a ztrácí se, proč je
 * modul postavený na zisku.
 */
export const ADS: HelpTopic = {
  id: 'ads',
  title: 'Reklamy',
  icon: 'megaphone',
  color: '#5e8a2f',
  intro: 'Kolik reklama opravdu vydělává: výkon z Google Ads, Skliku a Mety spárovaný s objednávkami z Upgates a nákupními '
    + 'cenami z katalogu. Každou noc spočítá návrhy změn; do účtu se zapíše jen to, co potvrdíš, a každá změna jde vrátit.',
  areas: [
    { id: 'tabs', label: 'Záložky a období', x: 0, y: 0, w: 12, h: 1, target: '.ad-tabs' },
    { id: 'status', label: 'Stav nočního běhu', x: 0, y: 1, w: 12, h: 1, target: '.ad-status' },
    { id: 'kpis', label: 'Zisk po reklamě, obrat, náklady, PNO', x: 0, y: 2, w: 8, h: 2, target: '.ad-kpis' },
    { id: 'systems', label: 'Google, Sklik, Meta', x: 0, y: 4, w: 8, h: 2, target: '.ad-systems' },
    { id: 'chart', label: 'Den po dni', x: 0, y: 6, w: 8, h: 2, target: '.ad-chart' },
    { id: 'side', label: 'Čeká na tebe, upozornění, úspěšnost návrhů', x: 8, y: 2, w: 4, h: 6, target: '.ad-side' }
  ],
  guides: [
    {
      title: 'První připojení Google Ads',
      when: 'Jednou — stačí na jednom Macu, ostatní si data vezmou ze sdílené složky.',
      steps: [
        { text: 'Otevři záložku [Nastavení]. V Google Cloudu (projekt se zapnutým Google Ads API a přístupem **Explorer**) '
            + 'založ servisní účet a stáhni k němu klíč ve formátu JSON — postup je v Nastavení po bodech.', area: 'tabs' },
        { text: 'Klikni na [Nahrát klíč (JSON)] a vyber stažený soubor. Aplikace ukáže e-mail servisního účtu.', area: 'tabs' },
        { text: 'V Google Ads ten e-mail přidej jako uživatele (Správce → Přístup a zabezpečení) s přístupem **Standardní**. '
            + 'Bez přihlašovací obrazovky a bez ověřování aplikace — klíč nevyprší.', area: 'tabs' },
        { text: '[Načíst účty] ukáže účty, ke kterým má servisní účet přístup. Přidej **každý trh zvlášť** — český, '
            + 'slovenský, později .com — a u každého zkontroluj, ke kterému trhu patří.', area: 'tabs' },
        { text: 'Když je účet pod **manažerským účtem (MCC)** a servisní účet je přidaný jen tam, aplikace MCC při stažení '
            + 'najde sama a zapíše ho k účtu (pole MCC u účtu). Každý účet může mít jiný — nebo žádný.', area: 'tabs' },
        { text: 'V hlavičce klikni na [Načíst data]. Poprvé se stáhne 90 dní, pak už to běží samo každou noc.', area: 'status' }
      ]
    },
    {
      title: 'Odkud přišla objednávka',
      when: 'Záložka Objednávky — měření se nastavuje jednou.',
      steps: [
        { text: 'Záložka [Objednávky] ukáže všechny objednávky v období a u každé zdroj: Google Ads, Google organicky, '
            + 'Facebook, Sklik, srovnávač, e-mail, odkaz, přímo — s kampaní, sestavou, klíčovým slovem a vstupní stránkou. '
            + 'Nahoře je souhrn po kanálech; klik na kanál seznam vyfiltruje.', area: 'tabs' },
        { text: 'Bez nastavení se zdroj bere z **Google Analytics** podle čísla objednávky — i zpětně, ale jen pro český web.', area: 'tabs' },
        { text: '[Nastavení měření]: vyplň adresu Supabase a veřejný klíč, [Kopírovat SQL] spusť v Supabase (SQL Editor), '
            + '[Kopírovat skript] vlož do vlastních kódů v Upgates a dej [Ověřit]. Od té chvíle se zapisuje přímo proklik '
            + 'na všech trzích a u Google Ads se podle něj dohledá přesná kampaň.', area: 'tabs' },
        { text: 'Zdroj je vidět i v detailu objednávky v Balení a v kartě objednávky u e-mailu.', area: 'tabs' },
        { text: '„Bez zdroje" jsou hlavně zákazníci, kteří odmítli cookies — měření jejich souhlas respektuje.', area: 'tabs' }
      ]
    },
    {
      title: 'Připojit Sklik',
      when: 'Jednou — token se na ostatní Macy přenese trezorem.',
      steps: [
        { text: 'Ve Skliku otevři **Nastavení účtu → Správa API tokenů** a vytvoř token pro **API Drak** (token pro Fenix '
            + 'je pro jiné API a přihlášení odmítne).', area: 'tabs' },
        { text: 'Zkouška ukáže počet kampaní a útratu za posledních 7 dní — porovnej ji s číslem ve Skliku.', area: 'tabs' },
        { text: 'V záložce [Nastavení] ho vlož do sekce **Sklik** a klikni na [Uložit a vyzkoušet]. Špatný token se neuloží.', area: 'tabs' },
        { text: 'Číslo spravovaného účtu vyplň, jen když token patří agentuře nebo jinému účtu.', area: 'tabs' },
        { text: 'Sklik se pak stahuje spolu s Googlem a je vidět v dlaždici systémů i v kampaních. Návrhy u něj mění jen '
            + '**denní rozpočet** — nabídky a cíle zůstávají ve Skliku.', area: 'systems' }
      ]
    },
    {
      title: 'Připojit Metu (Facebook a Instagram)',
      when: 'Jednou — token se na ostatní Macy přenese trezorem.',
      steps: [
        { text: 'V Business Manageru: **Nastavení firmy → Uživatelé → Systémoví uživatelé**. Přidej systémového uživatele '
            + 'a v **Přiřadit aktiva** mu dej reklamní účet s plnou kontrolou.', area: 'tabs' },
        { text: '**Vygenerovat token** s oprávněními **ads_read** a **ads_management** a platností Nikdy. Token nevyprší '
            + 'a nepotřebuje přihlašovací okno.', area: 'tabs' },
        { text: 'V [Nastavení] ho vlož do sekce **Meta**, klikni na [Načíst účty], vyber trh a u účtu dej [Použít]. '
            + 'Zkouška ukáže útratu za 7 dní — porovnej ji se Správcem reklam.', area: 'tabs' },
        { text: 'Návrhy u Mety mění jen **denní rozpočet kampaní s rozpočtem na kampani** (Advantage+). Kampaně '
            + 's rozpočty po sadách reklam se jen čtou.', area: 'systems' }
      ]
    },
    {
      title: 'Ranní kontrola za minutu',
      when: 'Každý den — nebo kdykoli chceš vědět, jestli reklama vydělává.',
      steps: [
        { text: 'Nahoře zkontroluj, že noční běh proběhl a nesvítí chyba.', area: 'status' },
        { text: 'Vpravo jsou upozornění. Červené (třeba **nefunguje měření**) řeš hned — rozbité měření vypadá '
            + 'jako propad výkonu.', area: 'side' },
        { text: 'První dlaždice je **zisk po reklamě**: zisk z objednávek minus náklady na reklamu. Pod ní je, '
            + 'kolik procent obratu to je proti cíli.', area: 'kpis' },
        { text: 'Dlaždice systémů ukazují útratu, zisk z konverzí a PNO proti cíli.', area: 'systems' }
      ]
    },
    {
      title: 'Projít návrhy změn',
      when: 'Ráno, když u záložky Návrhy svítí číslo.',
      steps: [
        { text: 'Tři nejvýnosnější návrhy jsou rovnou v Dnes vpravo pod **Čeká na tebe**. Všechny jsou v záložce [Návrhy].', area: 'side' },
        { text: 'Každý návrh má odhad v korunách za 30 dní, jistotu (tečky = kolik dat za ním stojí) a přesně vypsané, '
            + 'co se změní — rozpočet z kolika na kolik, která slova se vyloučí.', area: 'tabs' },
        { text: '[Použít] změnu hned zapíše do účtu. Na Macu, který není přihlášený ke Googlu, je místo něj [Schválit] '
            + '— změnu pak do deseti minut provede přihlášený Mac.', area: 'tabs' },
        { text: '[Odložit] ho schová na týden, [Zamítnout] na dva týdny, [Nenavrhovat] už nikdy pro tuhle kampaň.', area: 'tabs' },
        { text: 'Návrh se záporným odhadem a štítkem **drží cíl** stojí trochu zisku, ale drží cíl zisku z obratu. '
            + 'Když chceš spíš víc korun, sniž cíl v [Nastavení].', area: 'tabs' }
      ]
    },
    {
      title: 'Týdenní a měsíční report',
      when: 'V pondělí za minulý týden, na začátku měsíce za minulý měsíc.',
      steps: [
        { text: 'Otevři záložku [Report]. Přepínač **Týden / Měsíc** bere uzavřené období (pondělí–neděle, kalendářní měsíc) '
            + 'a šipkami jde o období zpátky. Čísla se srovnávají s obdobím těsně před ním.', area: 'tabs' },
        { text: 'Nahoře je **příběh**: jedna věta, jak to dopadlo (barva podle výsledku), **Proč** a **Co dál**. Je spočítaný '
            + 'z čísel pravidly — ne dojem modelu.', area: 'tabs' },
        { text: 'Graf ukazuje zisk po reklamě po dnech proti předchozímu období (přerušovaně). Tabulka **Kampaně** má všechny '
            + 'kampaně s trendem a změnou zisku; klik na řádek ukáže dny.', area: 'tabs' },
        { text: '[Rozepsat poradcem] napíše pár vět vlastními slovy. Uloží se k reportu.', area: 'tabs' },
        { text: '[Uložit PDF] vysází celý report na A4 — dá se poslat dál.', area: 'tabs' }
      ]
    },
    {
      title: 'Připravit rozpočty na sezónu',
      when: 'Pár týdnů před Vánoci, Valentýnem, plesy nebo Dnem otců.',
      steps: [
        { text: 'Otevři záložku [Sezóny]. Graf ukazuje, ve kterých týdnech roku se z vašich objednávek prodává víc '
            + '(zeleně) a míň (červeně) než v průměrném týdnu; jde přepnout i na hlavní kategorie.', area: 'tabs' },
        { text: 'U události klikni na [Navrhnout plán]. Aplikace navrhne kroky: rozpočet **ziskových** kampaní nahoru '
            + 'po malých krocích do začátku události a po konci zpátky. Kampaně, které nedrží cíl, vynechá a řekne proč.', area: 'tabs' },
        { text: '[Uložit do Návrhů] uloží kroky jako naplánované — každý se v Návrzích nabídne ke schválení ve svůj den.', area: 'tabs' },
        { text: 'Bez roku objednávek se navýšení odhaduje (u události je „odhad"); s historií se počítá z toho, '
            + 'o kolik víc se v tom období prodávalo proti posledním týdnům.', area: 'tabs' }
      ]
    },
    {
      title: 'Zeptat se poradce a naplánovat sezónu',
      when: 'Když chceš vědět proč, nebo co udělat — třeba před Vánoci.',
      steps: [
        { text: 'Otevři záložku [Poradce] a napiš otázku (nebo klikni na některou z nabídnutých). Poradce si **sám dohledá data** — '
            + 'libovolné období, kampaně, produkty, hledané dotazy, objednávky — a nad odpovědí je vidět, kam se díval.', area: 'tabs' },
        { text: 'Když navrhne změnu (rozpočet, cíl, vylučující slova, vyřazení produktů, pozastavit nebo zapnout kampaň), objeví se '
            + 'pod odpovědí jako **návrh** s tlačítkem [Použít]. Nic se neprovede samo a každá změna jde vrátit.', area: 'tabs' },
        { text: 'Rozhovory se ukládají vlevo a jsou vidět na všech Macích. [Nový rozhovor] začne znovu.', area: 'tabs' },
        { text: 'Plán (třeba „přidat 1. 12., ubrat 27. 12.") vznikne jako **naplánované kroky**: v Návrzích čekají '
            + 'pod sebou s datem a ve svůj den se nabídnou k použití.', area: 'tabs' },
        { text: 'Poradce dodržuje pojistky: velkou změnu rozdělí do víc kroků a pod odpovědí napíše, co a proč neprošlo.', area: 'tabs' }
      ]
    },
    {
      title: 'Kampaň na akci: plán od poradce',
      when: 'Vánoce, Black Friday, nová kolekce, výprodej — kdykoli chceš celou sadu kampaní.',
      steps: [
        { text: 'V [Poradce] napiš, co chceš (např. „kampaň na Vánoce na kšandy a motýlky, hlavně Meta"), nebo klikni na nabídku '
            + 'v záložce [Plány]. Poradce si projde prodeje, sezónu, výkon kampaní, feed a publika.', area: 'tabs' },
        { text: 'Pod odpovědí se objeví **karta plánu**: termín, rozpočet, očekávaný obrat a zisk, rozdělení peněz mezi Google, '
            + 'Sklik a Metu, vybrané produkty a kampaně s náhledem reklamy. Nahoře je, **co poradce doporučuje jinak** a proč.', area: 'tabs' },
        { text: 'Rozpočet kampaně jde přepsat přímo v kartě, kampaň nebo publikum vypnout přepínačem. Když chceš něco jiného, '
            + 'napiš to poradci — udělá nový plán.', area: 'tabs' },
        { text: '[Schválit a připravit]: aplikace označí produkty ve feedu, založí publika a kampaně — **pozastavené**. '
            + 'V den startu je sama zapne a po konci vypne. Co udělala, je vidět v kartě; [Zrušit plán] všechno pozastaví.', area: 'tabs' }
      ]
    },
    {
      title: 'Google Analytics, publika a Mergado',
      when: 'Jednou — pak to poradce používá sám.',
      steps: [
        { text: 'Google Analytics jde napřímo přes Google stejným klíčem servisního účtu jako Google Ads: v Nastavení → AI přehled '
            + 'vyber Google, e-mail servisního účtu přidej v GA4 jako Editora a [Načíst služby].', area: 'tabs' },
        { text: 'V záložce [Plány] dole jsou **publika** pro remarketing (košík bez nákupu, prohlížeči, zákazníci…) v Google Analytics '
            + '(samo se objeví v Google Ads), na Metě a ve Skliku. Co chybí, založíš tlačítkem [Založit].', area: 'tabs' },
        { text: 'Mergado: v [Nastavení] vlož osobní token z Mergada a číslo e-shopu — poradce pak vidí, kolik produktů je ve feedech '
            + 'a kolik je skrytých.', area: 'tabs' }
      ]
    },
    {
      title: 'Autopilot v mezích',
      when: 'Po čtyřech týdnech návrhů, když se ukáže, že fungují.',
      steps: [
        { text: 'V [Nastavení] v sekci **Samostatnost** je vidět, kolik chybí do odemčení: 4 týdny návrhů, aspoň '
            + '10 vyhodnocených změn a aspoň 70 % z nich vyšlo.', area: 'tabs' },
        { text: 'Po odemčení přepni na **Autopilot v mezích** a zaškrtni, co smí sám (výchozí rozpočty, vylučující slova '
            + 'a vyřazení žroutů). Každou noc použije nejvýš pár návrhů s dost daty a kladným odhadem.', area: 'tabs' },
        { text: 'Jeho změny jsou v Historii změn podepsané „Autopilot" a jdou vrátit jako každé jiné.', area: 'tabs' },
        { text: 'Když ze tří jeho posledních změn vyjdou dvě hůř, sám se zabrzdí a v Dnes se objeví červené upozornění. '
            + 'Pustíš ho znovu tlačítkem [Pustit znovu].', area: 'side' }
      ]
    },
    {
      title: 'Vrátit změnu',
      steps: [
        { text: 'V záložce [Návrhy] vpravo je **Historie změn** ze všech Maců.', area: 'tabs' },
        { text: '[Vrátit] nastaví účet zpět. Když mezitím někdo hodnotu v Google Ads změnil ručně, aplikace nic '
            + 'nepřepíše a řekne, co v účtu je.', area: 'tabs' },
        { text: 'Po 14 dnech se u změny ukáže, jestli **vyšla** — zisk kampaně za den před a po.', area: 'side' }
      ]
    },
    {
      title: 'Najít produkty, které jen utrácejí',
      steps: [
        { text: 'Otevři záložku [Produkty]. Mapa ukazuje útratu a zisk každého produktu, který v reklamách běží.', area: 'tabs' },
        { text: 'Klikni na štítek **Žrouti** — tabulka ukáže jen je. Po najetí na řádek je vidět, proč tam produkt je.', area: 'tabs' },
        { text: 'Sloupec **PNO / zlom**: když je PNO nad bodem zlomu (= marží), produkt na reklamě prodělává.', area: 'tabs' }
      ]
    },
    {
      title: 'Vlastní kampaň pro hvězdy',
      when: 'Když je hvězd aspoň pár a feed se segmenty je v Merchant Center.',
      steps: [
        { text: 'V [Nastavení] → Google Ads → Pokročilé doplň **ID účtu Merchant Center** (a případně štítek feedu po trzích).', area: 'tabs' },
        { text: 'V záložce [Kampaně] klikni na [Navrhnout kampaň]. Vznikne návrh: rozpočet podle dosavadní útraty hvězd + 30 %, '
            + 'cílové ROAS podle jejich marže.', area: 'tabs' },
        { text: '[Použít] kampaň založí **pozastavenou** — produkty vybírá podle custom_label_0 = hvezdy z doplňkového feedu. '
            + 'V Google Ads ji zkontroluj a zapni.', area: 'tabs' },
        { text: 'Dokud kampaň stojí, jde v Historii změn vrátit (smaže se). Zapnutou kampaň aplikace nesmaže.', area: 'tabs' }
      ]
    },
    {
      title: 'Segmenty do Google Merchant Center',
      when: 'Jednou, aby se daly kampaně rozdělit podle segmentů.',
      steps: [
        { text: 'V [Nastavení] je adresa doplňkového feedu. Zkopíruj ji a v Merchant Center ji přidej jako '
            + 'doplňkový feed s denním načítáním.', area: 'tabs' },
        { text: 'Feed nese segment v **custom_label_0** a pásmo marže v **custom_label_1**. V kampani Performance '
            + 'Max nebo Nákupy pak jde dát hvězdám víc a žroutům méně.', area: 'tabs' }
      ]
    }
  ],
  tips: [
    'Krátký stav reklamy (zisk po reklamě za 7 dní, čekající návrhy) je i v Přehledu dne.',
    'Podtržené pojmy (PNO, ROAS, bod zlomu…) a štítky segmentů vysvětlí po najetí myší, co znamenají.',
    'V hlavičce jde přepnout **Všechny trhy / CZ / SK / .com**. Každý trh má cílové PNO podle své marže.',
    'Tabulky produktů a kampaní se řadí klikem na hlavičku sloupce; druhý klik obrátí pořadí.',
    'Období v hlavičce končí včerejškem — dnešek je rozdělaný a srovnával by se celý den s půlkou.',
    'Cílové PNO není jedno pro celý e-shop: je to **marže − požadovaný podíl zisku**. Levné zboží s nižší marží snese méně.',
    'Doplněním nákupních cen v Upgates budou čísla přesnější — u produktů bez ní se marže odhaduje podle kategorie.',
    'V [Nastavení] doplň, kolik stojí jednotlivé dopravy; odhady aplikace jsou označené.',
    'Vyřazení žroutů funguje přes custom_label_2 = vyradit — v kampani tuhle hodnotu jednou vylouč a dál se to řídí feedem.',
    'Vylučující slova se nikdy neberou ze slov, která jsou v názvu nějakého produktu, ani z dotazů, které prodaly.'
  ],
  warnings: [
    '[Použít] mění skutečný účet Google Ads. Před kliknutím si přečti, co přesně se změní — je to vypsané na kartě.',
    'Zisk se počítá ze **všech** objednávek, nejen z těch, které si připsala reklama — reklamní systémy si konverze přivlastňují velkoryse.'
  ]
};
