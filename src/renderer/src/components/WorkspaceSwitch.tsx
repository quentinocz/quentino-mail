import { Fragment, useEffect, useLayoutEffect, useRef, useState } from 'react';
import Icon from './Icon';
import ChatWaitingBubble from './ChatWaitingBubble';
import type { ChatWaiting } from '@shared/types';
import { SIDE_COMPACT, useSidebarWidth } from '../sidebar';
import { useIsPhone, jeIos } from '../mobile';
import { useOpenTools, inToolWindow } from '../toolwindows';
import type { ToolWindowId } from '@shared/windows';

export type Workspace = 'mail' | 'chat' | 'instagram';

/** Co se skrývá pod „AI" — nástroje, které pracují s modelem nad e-shopem. */
/**
 * Co se skrývá pod „Funkce" — všechno, co není pošta, chat ani sociální sítě.
 *
 * Dřív to byla nabídka „AI" jen pro nástroje nad modelem a zbytek (přehled
 * dne, balení, katalog) měl vlastní řádky v panelu složek. Byly to dvě různá
 * místa pro tutéž věc a v poště přebývala tlačítka, která s poštou nesouvisí.
 */
export type AiTool = 'instagram' | 'digest' | 'packing' | 'catalog' | 'ptrans' | 'articles'
  | 'webtexts' | 'banners' | 'media' | 'shoot' | 'reviews' | 'zkusebna' | 'ads' | 'fotky' | 'stitky'
  /* Jen v telefonu — na Macu je totéž uvnitř Balení, Sociálních sítí a Fotek */
  | 'zasilky' | 'schvaleni' | 'vyfotit';

const TABS: { id: Workspace | 'ai'; icon: string; label: string; tip: string }[] = [
  { id: 'mail', icon: 'mail', label: 'Pošta', tip: 'E-mailová schránka' },
  { id: 'chat', icon: 'chat', label: 'Chat', tip: 'Chat ze zákaznického widgetu na e-shopu' },
  { id: 'ai', icon: 'sliders', label: 'Funkce', tip: 'AI přehled, balení, katalog, sociální sítě, překlady a články' }
];

/**
 * `desktopOnly` — nástroje, které na telefonu nemají co dělat: nativní obal
 * pro ně nemá kanály a na malé obrazovce se stejně nedají obsloužit. Dřív se
 * v nabídce ukazovaly i tam a klepnutí neudělalo nic; teď se prostě nenabízejí.
 */
export const AI_TOOLS: {
  id: AiTool; icon: string; label: string; hint: string;
  desktopOnly?: boolean;
  /** Naopak jen pro telefon: krátké úkony, na které má Mac celé okno */
  phoneOnly?: boolean;
  /**
   * Skupina pro oddělovací čáru. Nástroje jsou tři různé věci: denní provoz
   * e-shopu, převod souborů a obsah webu — v jednom nepřerušeném sloupci se
   * v nich oko nemělo čeho chytit.
   */
  group: 'provoz' | 'soubory' | 'obsah' | 'prehled';
  /** Barva ikony. Drží se decentní — slouží k poznání, ne k ozdobě. */
  color: string;
}[] = [
  { id: 'packing', icon: 'bag', label: 'Balení objednávek', group: 'provoz', color: '#c2683a',
    hint: 'Kusy, varianty a adresy k odškrtnutí' },
  { id: 'zasilky', icon: 'truck', label: 'Zásilky', group: 'provoz', color: '#b0632b',
    hint: 'Co se vrací nebo leží na výdejně — a zavolat', phoneOnly: true },
  { id: 'catalog', icon: 'layers', label: 'Katalog a naskladnění', group: 'provoz', color: '#3a7bc2',
    hint: 'Zásoby a příjem zboží' },
  { id: 'stitky', icon: 'tag', label: 'Štítky produktů', group: 'provoz', color: '#8a5cf6',
    hint: 'Termotiskárna i archy A4 — péče, materiál, QR, volné štítky', desktopOnly: true },
  /*
   * Jedna ikona nesmí být na dvou místech. „Zeměkoule" byla u překladů
   * i u textů na webu a „obrázek" u sociálních sítí i u konvertoru — v
   * nabídce se pak hledalo podle popisku, ne podle ikony.
   */
  { id: 'ptrans', icon: 'globe', label: 'Produkty a překlady', group: 'provoz', color: '#5f3fe8',
    hint: 'Nový produkt, SEO, Google a překlady', desktopOnly: true },
  { id: 'articles', icon: 'fileText', label: 'Články', group: 'provoz', color: '#2f9e6e',
    hint: 'Psaní a překlad článků', desktopOnly: true },
  { id: 'instagram', icon: 'camera', label: 'Sociální sítě', group: 'provoz', color: '#c2417a',
    hint: 'Instagram a Facebook ve všech trzích' },
  { id: 'schvaleni', icon: 'check', label: 'Příspěvky ke schválení', group: 'provoz', color: '#a8457f',
    hint: 'Přečíst, schválit a vidět, kde chybí fotka', phoneOnly: true },

  /*
   * Fotky produktů — knihovna po kódech: focení → Photoshop → web → e-shop,
   * záloha všeho z e-shopu. První v souborech, je to práce na každý den.
   */
  { id: 'fotky', icon: 'folder', label: 'Fotky produktů', group: 'soubory', color: '#2f8fc2',
    hint: 'Knihovna po produktech, Photoshop, WebP a záloha', desktopOnly: true },
  { id: 'vyfotit', icon: 'camera', label: 'Vyfotit produkt', group: 'soubory', color: '#2f8fc2',
    hint: 'Naskenovat kód a snímek je v knihovně na Macu', phoneOnly: true },
  { id: 'media', icon: 'image', label: 'Konvertor médií', group: 'soubory', color: '#3a9ec2',
    hint: 'WebP, WebM, ořez a hlídané složky', desktopOnly: true },
  /*
   * Focení se otevírá ve vlastním okně, ne v modálu — trvá hodinu a po celou
   * tu dobu musí být vidět náhled, zatímco se vedle vyřizuje pošta.
   */
  { id: 'shoot', icon: 'eye', label: 'Focení', group: 'soubory', color: '#2f9e8f',
    hint: 'Živý náhled z fotoaparátu, vodítka a šablony', desktopOnly: true },

  { id: 'reviews', icon: 'star', label: 'Recenze zákazníků', group: 'obsah', color: '#d99a1b',
    hint: 'Fotky a recenze na e-shopu' },
  { id: 'webtexts', icon: 'pen', label: 'Texty na webu', group: 'obsah', color: '#7a5fc2',
    hint: 'Naplánované náhrady textů o doručení', desktopOnly: true },
  /*
   * Dlaždice s nadpisem a tlačítkem — přesně to, co banner je. Mřížka se
   * pletla s katalogem a holý obdélník neznamenal nic. Barva je jediná
   * sytě červená v nabídce: bannery jsou skoro vždycky akce.
   */
  { id: 'banners', icon: 'banner', label: 'Bannery', group: 'obsah', color: '#c23a3a',
    hint: 'Úvodní stránka, plánování dopředu a odpočty', desktopOnly: true },

  /*
   * Zkušební kabina tu chvíli nebyla — dokud byly postavy jen zástupná
   * kresba, nabízet ji mezi hotovými nástroji nedávalo smysl. Jenže bez
   * řádku v nabídce **nešla otevřít vůbec**: okno má vlastní adresu
   * (`#kabina`), kterou v hotové aplikaci není kam napsat. Teď už se
   * v ní dá proklikat celá cesta zákazníka i vystavení na web, takže
   * tudy vede.
   *
   * Že jsou postavy zatím kresba, říká pruh rovnou v okně — tam, kde to
   * člověk uvidí, ne tím, že se nástroj schová.
   */
  { id: 'zkusebna', icon: 'user', label: 'Zkušební kabina', group: 'obsah',
    color: '#2f6fc8', hint: 'Jak doplňky vypadají na modelu — a skript pro e-shop',
    desktopOnly: true },

  { id: 'digest', icon: 'sunrise', label: 'AI Přehled', group: 'prehled', color: '#c29a3a',
    hint: 'Prodeje v číslech a postřehy k nim' },
  /*
   * Reklamy patří k přehledům: jsou to čísla, podle kterých se rozhoduje,
   * ne obsah webu. Na telefonu je z nich jen souhrn a schvalování návrhů
   * (`telefon/ReklamyTelefon`), nastavuje se na Macu.
   */
  { id: 'ads', icon: 'megaphone', label: 'Reklamy', group: 'prehled', color: '#5e8a2f',
    hint: 'Útrata, zisk po reklamě a návrhy ke schválení' }
];

/** Nástroje pro zařízení, na kterém aplikace běží. */
export function nastroje(phone: boolean) {
  return AI_TOOLS.filter(tool => (phone || jeIos() ? !tool.desktopOnly : !tool.phoneOnly));
}

/**
 * Přepínač pracovních prostorů — ve všech panelech na stejném místě.
 *
 * Pošta a chat jsou samostatné prostory, protože se v nich tráví celý den.
 * Nástroje, které pracují s modelem nad e-shopem, se do řady nevešly a hlavně
 * spolu souvisí — proto jsou pod jedním tlačítkem **AI** a rozbalí se
 * nabídkou. Přibude-li další, přidá se jen řádek, ne další záložka.
 */
export default function WorkspaceSwitch({ current, onChange, onAiTool, chatUnread, chatCeka, activeTool }: {
  current: Workspace;
  onChange: (w: Workspace) => void;
  /** Otevření nástroje z nabídky AI */
  onAiTool?: (tool: AiTool) => void;
  /** Nepřečtené zprávy v chatu — číslo u záložky */
  chatUnread?: number;
  /**
   * Kdo čeká na odpověď. Je to něco jiného než nepřečtené: zprávu lze
   * přečíst a nechat ji ležet, a odznak tím zhasne — čekat ale zákazník
   * nepřestane. Proto k němu patří vlastní, neodbytnější upozornění.
   */
  chatCeka?: ChatWaiting | null;
  /** Který nástroj je zrovna otevřený (kvůli zvýraznění) */
  activeTool?: AiTool;
}) {
  const compact = useSidebarWidth() < SIDE_COMPACT;
  const phone = useIsPhone();
  const tools = nastroje(phone);
  // Otevřené okno nástroje drží záložku Funkce zvýrazněnou, i když je pošta vepředu
  const openTools = useOpenTools();
  /*
   * Na telefonu se mezi prostory přepíná spodní lištou, takže z přepínače
   * zbývá jen „Funkce" — bez něj by se na telefon nedalo dostat do katalogu,
   * balení ani přehledu dne.
   */
  /*
   * V okně nástroje přepínač není vůbec.
   *
   * Pošta ani chat v něm nejsou, takže zbývala jen nabídka Funkcí — a
   * celé menu nástrojů uvnitř okna jednoho nástroje nedává smysl: kdo
   * chce jiný nástroj, přepne okno. Na telefonu naopak zůstává, tam je
   * to jediná cesta do katalogu, balení i přehledu dne.
   */
  const tabs = inToolWindow() ? [] : phone ? TABS.filter(t => t.id === 'ai') : TABS;
  const [menu, setMenu] = useState(false);
  const box = useRef<HTMLDivElement>(null);

  // Klik mimo nabídku ji zavře; bez toho by zůstala viset přes celou aplikaci
  useEffect(() => {
    if (!menu) return;
    const onDown = (e: MouseEvent) => {
      if (!box.current?.contains(e.target as Node)) setMenu(false);
    };
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') setMenu(false); };
    window.addEventListener('mousedown', onDown);
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('mousedown', onDown);
      window.removeEventListener('keydown', onKey);
    };
  }, [menu]);

  const aiActive = current === 'instagram' || !!activeTool || openTools.length > 0;

  // Bez jediné záložky není co kreslit — okno nástroje si vystačí samo
  if (tabs.length === 0) return null;

  /*
   * Bublina stojí **vedle přepínače, ne v něm**.
   *
   * Přepínač je mřížka tří stejných dílů, takže cokoli dalšího uvnitř
   * dostane šířku jednoho tlačítka: proužek o čekajícím zákazníkovi se
   * tím zúžil na třetinu panelu, text se zalomil po jednom slově a
   * křížek se o něj otřel. Vypadalo to jako rozbité okno, přitom to byl
   * jeden řádek v nesprávném rodiči.
   */
  /*
   * S jedinou záložkou to není přepínač.
   *
   * V okně nástroje ani na telefonu se mezi poštou a chatem nepřepíná,
   * takže zbude samotné tlačítko „Funkce". V pruhu přepínače vypadalo
   * jako dvoupolohový přepínač, u kterého je druhá poloha prázdná —
   * a nedalo se poznat, co by měl přepínat. Zůstává z něj obyčejné
   * tlačítko s nabídkou.
   */
  return (
    <>
      <div className={`ig-switch ${compact ? 'compact' : ''} ${tabs.length < 2 ? 'solo' : ''}`} ref={box}>
      {tabs.map(t => (
        <button
          key={t.id}
          className={t.id === 'ai' ? (aiActive ? 'active' : '') : (current === t.id ? 'active' : '')}
          onClick={() => {
            if (t.id === 'ai') { setMenu(open => !open); return; }
            if (current !== t.id) onChange(t.id as Workspace);
          }}
          data-tip={t.tip}
          aria-label={t.label}
        >
          <Icon name={t.icon} size={14} />
          {!compact && <span className="ws-label">{t.label}</span>}
          {t.id === 'ai' && !compact && <Icon name="chevDown" size={10} className="ws-caret" />}
          {t.id === 'chat' && (chatUnread || chatCeka?.pocet) ? (
            <span className={`ws-badge ${chatCeka?.pocet ? 'ceka' : ''}`}>
              {(chatUnread || chatCeka?.pocet || 0) > 9 ? '9+' : (chatUnread || chatCeka?.pocet)}
            </span>
          ) : null}
        </button>
      ))}

      {menu && (
        <FunctionsMenu
          activeTool={activeTool}
          /*
           * Všechno jde stejnou cestou, včetně sociálních sítí. Dřív se na ně
           * tady přepínal prostor hlavního okna — to platilo, dokud sítě byly
           * prostor jako pošta. Teď mají vlastní okno, a tenhle řádek ho
           * obcházel: okno se neotevřelo a sítě se zase rozbalily přes poštu.
           * Kam nástroj patří, ví jedno místo v App — na telefonu prostor,
           * na počítači okno.
           */
          onPick={tool => {
            setMenu(false);
            onAiTool?.(tool);
          }}
          highlightInstagram={current === 'instagram'}
        />
      )}
      </div>

      {/*
        * Bublina sedí hned pod přepínačem, ne někde v obsahu: patří
        * k místu, kam se jde odpovídat, a v poště je vidět i při práci
        * s něčím jiným.
        */}
      {!phone && current !== 'chat' && (
        <ChatWaitingBubble ceka={chatCeka ?? null} onOpen={() => onChange('chat')} />
      )}
    </>
  );
}


/**
 * Obsah nabídky Funkce — jedna kopie pro počítač i telefon.
 *
 * Na počítači visí pod přepínačem prostorů, na telefonu pod tlačítkem
 * v hlavičce pošty. Kdyby se seznam psal dvakrát, přibyla by položka jen
 * na jednom místě a nikdo by si toho hned nevšiml.
 */
export function FunctionsMenu({ activeTool, onPick, highlightInstagram = false, className = '' }: {
  activeTool?: AiTool;
  onPick: (tool: AiTool) => void;
  highlightInstagram?: boolean;
  className?: string;
}) {
  const phone = useIsPhone();
  /*
   * Nástroj otevřený ve vlastním okně se zvýrazní stejně jako ten, který je
   * zrovna přes obrazovku. Bez toho se v nabídce nedá poznat, co už někde
   * běží, a okno se hledá znovu — nebo se klepnutím jen vytáhne dopředu a
   * vypadá to, že se nestalo nic.
   */
  const openTools = useOpenTools();
  const tools = nastroje(phone);

  /*
   * Nabídka nesmí přesáhnout spodek okna (Patrik, 27. 12.: v menším okně
   * se poslední položky nedaly zobrazit — nabídka vyjela pod okraj a
   * posunout se nedala). Výška se proto spočítá od místa, kde nabídka
   * začíná, ke spodku okna; co se nevejde, posune se uvnitř nabídky.
   */
  const ref = useRef<HTMLDivElement>(null);
  const [vyska, setVyska] = useState<number | null>(null);
  useLayoutEffect(() => {
    const spocitej = () => {
      const el = ref.current;
      if (!el) return;
      const nahore = el.getBoundingClientRect().top;
      setVyska(Math.max(160, Math.floor(window.innerHeight - nahore - 12)));
    };
    spocitej();
    window.addEventListener('resize', spocitej);
    return () => window.removeEventListener('resize', spocitej);
  }, []);

  return (
    <div ref={ref} className={`ws-menu ${className}`} style={vyska ? { maxHeight: vyska } : undefined}>
      {tools.map((tool, index) => (
        <Fragment key={tool.id}>
          {index > 0 && tools[index - 1].group !== tool.group ? <hr className="ws-sep" /> : null}
          <button
            className={'ws-menu-item '
              + ((tool.id === 'instagram'
                ? highlightInstagram || openTools.includes('instagram')
                : activeTool === tool.id || openTools.includes(tool.id as ToolWindowId)) ? 'on' : '')}
            onClick={() => onPick(tool.id)}
          >
            <Icon name={tool.icon} size={15} style={{ color: tool.color }} />
            <span>
              <b>{tool.label}</b>
              <small>{tool.hint}</small>
            </span>
          </button>
        </Fragment>
      ))}
    </div>
  );
}
