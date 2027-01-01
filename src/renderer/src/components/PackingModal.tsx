import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type {
  PackingLookup, PackingOrder, PackingProgress, OrderCardItem, OrderNote, ApprovedNote, StitekObjednavky,
  StitkyVysledek, ZasobnikPolozka, SledovaniPrehled, OdeslaniPlan, InvoiceSetup, BaleniStav
} from '@shared/types';
import type { ArchId, DopravceId, TiskNastaveni } from '@shared/tisk';
import { api } from '../api';
import { useToast } from '../toast';
import PodaniApi from './telefon/PodaniApi';
import Icon from './Icon';
import TiskarnaStitku from './TiskarnaStitku';
import TiskFaktur from './TiskFaktur';
import { TiskTelefonuOkno } from './TiskTelefonu';
import { Sheet, SheetActions } from './Sheet';
import BaleniStavIkony, { LegendaStavu, SledovaniInfo, radekSledovani, stavKarty } from './BaleniStavIkony';
import ArchVolba from './ArchVolba';
import DopravciOkno, { nepoznane } from './DopravciOkno';
import ZasobnikOkno from './ZasobnikOkno';
import SledovaniOkno from './SledovaniOkno';
import ZasilkyTelefon from './telefon/ZasilkyTelefon';
import SplitMenu from './SplitMenu';
import DropMenu from './DropMenu';
import HelpButton from './HelpPanel';
import CallContact from './CallContact';
import ZdrojObjednavky from './ZdrojObjednavky';
import { useIsPhone, jeIos } from '../mobile';
import { inToolWindow } from '../toolwindows';

/**
 * Nástroj na balení objednávek.
 *
 * Návrh vychází z toho, jak se dělají skladové pick-and-pack obrazovky: vlevo
 * fronta objednávek, vpravo jedna objednávka jako odškrtávací seznam. Cílem je
 * snížit chybovost, proto je zvlášť zdůrazněno všechno, co se plete —
 * množství větší než kus, varianty (délka, šířka) a kód produktu. Odškrtnutí
 * se ukládá do databáze, takže přerušené balení se dá kdykoli dobrat.
 */

const WINDOWS: { days: number; label: string }[] = [
  { days: 1, label: '24 h' },
  { days: 2, label: '2 dny' },
  { days: 3, label: '3 dny' },
  { days: 7, label: 'týden' },
  { days: 14, label: '14 dní' },
  { days: 30, label: 'měsíc' }
];

/**
 * Fáze objednávky.
 *
 * Stavů má e-shop dvacet a jmenují se pokaždé trochu jinak („Vyřizuje se",
 * „Připraveno k odeslání", „Předáno dopravci"). Při balení jich ale
 * rozhoduje pět a jde v nich o jednu otázku: **mám to teď zabalit?**
 *
 * Dřív se stavy jen schovávaly — seznam pak ukazoval jen to nezabalené a
 * nešlo se podívat, co se za ten den vlastně odeslalo. Teď je v seznamu celé
 * období a fáze je vidět barvou; schovat se dá cokoli, ale nic se neschovává
 * samo za zády.
 *
 * Pořadí je pořadí práce: čeká na platbu → k zabalení → zabaleno → odesláno
 * → doručeno, a stranou storno.
 */
export type PackPhase = 'unpaid' | 'todo' | 'packed' | 'sent' | 'delivered' | 'canceled';

const PHASES: { key: PackPhase; label: string; hint: string }[] = [
  { key: 'unpaid', label: 'Čeká na platbu', hint: 'Nezaplacené — balit se nemá, dokud peníze nedorazí' },
  { key: 'todo', label: 'K zabalení', hint: 'Tohle je práce na dnešek' },
  { key: 'packed', label: 'Zabaleno', hint: 'Odškrtnuté v aplikaci, ale e-shop je ještě nemá jako odeslané' },
  { key: 'sent', label: 'Odesláno', hint: 'Předáno dopravci' },
  { key: 'delivered', label: 'Doručeno', hint: 'U zákazníka nebo vyzvednuté' },
  { key: 'canceled', label: 'Storno', hint: 'Zrušené, vrácené nebo reklamované' }
];

const CANCELED = /storn|zru[šs]en|vr[áa]cen|odstoup|reklamac|nevyzvednut|zam[íi]tnut/i;
const DELIVERED = /doru[čc]en|vyzvednut|dokon[čc]en|uzav[řr]en/i;
const SENT = /odesl[áa]n|expedov|p[řr]ed[áa]n|na\s*cest|v\s*p[řr]eprav|vypraven/i;
const UNPAID = /nezaplac|[čc]ek[áa]\s*na\s*(platb|[úu]hrad)|neuhrazen|nepotvrzen[áa]\s*platb/i;

/**
 * Do jaké fáze objednávka patří.
 *
 * Pořadí testů je pořadí jistoty: storno přebije všechno (stornovaná
 * objednávka se nebalí, i kdyby byla zaplacená), doručení přebije odeslání
 * a teprve pak se řeší platba. „Zabaleno" je naše vlastní odškrtnutí, ne
 * stav z e-shopu — proto se ptá až nakonec, když e-shop ještě nic neví.
 */
export function phaseOf(order: PackingOrder): PackPhase {
  const status = order.shop?.status ?? order.card.tracking?.status ?? order.card.live?.status ?? '';
  if (CANCELED.test(status)) return 'canceled';
  if (DELIVERED.test(status)) return 'delivered';
  if (SENT.test(status)) return 'sent';
  if (order.done) return 'packed';
  if (UNPAID.test(status)) return 'unpaid';
  return 'todo';
}

/**
 * Země, kam se doručuje.
 *
 * Bere se z doručovací adresy, a když chybí, z fakturační — doručuje se pak
 * na ni. Při balení rozhoduje: do zahraničí jde jiný štítek, jiná doba
 * a u některých zemí i celní papír.
 */
export function countryOf(order: PackingOrder): string {
  const raw = order.card.shipping?.country || order.card.billing?.country || '';
  return raw.trim().toUpperCase().slice(0, 2);
}

/** Dobírka se pozná z názvu platby — a při balení na ní záleží nejvíc. */
export function isCod(order: PackingOrder): boolean {
  return /dob[íi]rk|cash\s*on|nachnahme/i.test(order.card.paymentName ?? '');
}

/*
 * Filtr fází (Patrik, 26. 12.): „když kliknu na stav např. K zabalení, tak
 * zobraz jen k zabalení a po kliknutí na další do filtru přidej další —
 * teď to funguje naopak a po kliknutí se daný stav schová". Dlaždice teď
 * vybírají, co se ukáže; nic vybraného = všechno. Nový klíč, ať se stará
 * „schovaná" množina nevyloží obráceně.
 */
const LS_SHOWN = 'packingShownPhases';

function loadSet(key: string): Set<string> {
  try {
    const v = JSON.parse(localStorage.getItem(key) || '[]');
    return new Set(Array.isArray(v) ? v : []);
  } catch {
    return new Set();
  }
}

function saveSet(key: string, s: Set<string>) {
  localStorage.setItem(key, JSON.stringify([...s]));
}

function relTime(iso: string): string {
  const diff = Date.now() - new Date(iso).getTime();
  const h = Math.floor(diff / 3600_000);
  if (h < 1) return 'před chvílí';
  if (h < 24) return `před ${h} h`;
  const d = Math.floor(h / 24);
  return d === 1 ? 'včera' : `před ${d} dny`;
}

/**
 * Vlaječka ze dvou písmen kódu země.
 *
 * Unicode má vlajky poskládané z „regionálních písmen": CZ = 🇨🇿. Není to
 * obrázek ani tabulka zemí, jen posun v kódu znaku — takže to funguje i pro
 * zemi, kterou aplikace nikdy neviděla.
 */
function flagOf(code: string): string {
  if (!/^[A-Z]{2}$/.test(code)) return '🏳';
  return String.fromCodePoint(...[...code].map(ch => 0x1f1e6 + ch.charCodeAt(0) - 65));
}

/** Datum bez času — u stavu objednávky stačí den */
function dayOf(iso: string): string {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? iso : d.toLocaleDateString('cs-CZ');
}

function totalPieces(items: OrderCardItem[]): number {
  return items.reduce((s, i) => s + (i.qty || 1), 0);
}

/** Kolik kusů z objednávky už je v krabici — ne kolik položek */
function packedPieces(o: PackingOrder): number {
  return o.card.items.reduce((s, it, i) => {
    const qty = Math.max(1, it.qty || 1);
    return s + Math.min(qty, o.counts?.[String(i)] ?? 0);
  }, 0);
}

/**
 * Číslo, které má člověk před sebou.
 *
 * V ruce drží fakturu a na ní je **číslo faktury** — pod tím zboží hledá,
 * tím se ptá zákazník a tím se ptá i dopravce. Číslo objednávky je jiné
 * a ukazovat ho jako to hlavní znamenalo, že načtená faktura otevřela
 * obrazovku s číslem, které na papíře nikde není.
 *
 * Číslo objednávky se proto ukazuje pod ním, drobně: taky se hodí (v e-shopu
 * se objednávka vede pod ním), jen se podle něj nikdo nerozhoduje.
 */
function numbers(order: PackingOrder): { main: string; sub: string } {
  const invoice = order.shop?.invoice ?? '';
  const code = order.card.orderNumber ?? '';
  if (invoice) return { main: invoice, sub: code };
  // Objednávka bez vystavené faktury — pak je číslo objednávky to jediné
  return { main: code || '—', sub: '' };
}

function customerName(o: PackingOrder): string {
  return o.card.shipping?.name || o.card.billing?.name || o.card.customerEmail || '—';
}

// ---------- položka k odškrtnutí ----------

function PackItem({
  item, index, count, onAdd, onReset, onZoom, flash
}: {
  item: OrderCardItem; index: number; count: number;
  onAdd: () => void; onReset: () => void; onZoom: (it: OrderCardItem) => void;
  /** Krátké zvýraznění po načtení kódu — ať je vidět, co se právě odškrtlo */
  flash: boolean;
}) {
  const [broken, setBroken] = useState(false);
  const qty = Math.max(1, item.qty || 1);
  const many = qty > 1;
  const checked = count >= qty;
  const showImg = !!item.image && !broken;

  return (
    <div className={`pk-item ${checked ? 'checked' : ''} ${many ? 'many' : ''} ${flash ? 'flash' : ''}`}
      data-index={index}>
      {/*
        Ťuknutí přidá jeden kus, ne celou položku. U „3 ks" je právě tohle to
        jediné, co se při balení počítá — a když je hotovo, dalším ťuknutím se
        položka vynuluje, kdyby se člověk překlikl.
      */}
      <button className="pk-check" onClick={checked ? onReset : onAdd} aria-pressed={checked}
        data-tip={checked ? 'Zrušit odškrtnutí' : many ? `Přidat kus (${count}/${qty})` : 'Odškrtnout jako zabalené'}>
        {checked ? <Icon name="check" size={17} /> : <span className="pk-check-num">{index + 1}</span>}
      </button>

      <button className={`pk-photo ${showImg ? '' : 'empty'}`} disabled={!showImg}
        onClick={() => showImg && onZoom(item)} data-tip={showImg ? 'Zvětšit' : undefined}>
        {showImg
          ? <><img src={item.image!} alt="" referrerPolicy="no-referrer" onError={() => setBroken(true)} />
              <span className="pk-photo-zoom"><Icon name="expand" size={14} /></span></>
          : <Icon name="image" size={22} />}
      </button>

      <div className="pk-item-main" onClick={checked ? onReset : onAdd}>
        <div className="pk-item-title">{item.title}</div>
        <div className="pk-item-meta">
          {item.code && <span className="pk-code">{item.code}</span>}
          {item.variants.map((v, i) => <span key={i} className="pk-variant">{v}</span>)}
        </div>
      </div>

      {/* U víc kusů je vidět i to, kolik jich už je v krabici — jinak stačí počet */}
      <div className={`pk-qty ${many ? 'warn' : ''} ${many && checked ? 'full' : ''}`}>
        <span className="pk-qty-num">{many ? `${count}/${qty}` : qty}</span>
        <span className="pk-qty-unit">{item.unit || 'ks'}</span>
      </div>
    </div>
  );
}

// ---------- hlavní okno ----------

interface Props {
  onClose: () => void;
  onOpenMessage: (id: number) => void;
  /**
   * Číslo objednávky, na které se má okno rovnou otevřít.
   *
   * Chodí sem z proužku s prací z telefonu: klepnutí na „pokračovat tady"
   * má skončit u té krabice, kterou někdo balí, ne v seznamu, kde se k ní
   * musí doklikat — a která navíc nemusí do zvoleného období vůbec spadat.
   */
  openOrder?: string | null;
}

/** „1 už podaná se přeskočí", „3 už podané…", „7 už podaných…" */
const uzPodane = (n: number) => `${n} už ${n === 1 ? 'podaná' : n < 5 ? 'podané' : 'podaných'} se přeskočí`;
/** Skloňování podle počtu: 1 uložený, 2 uložené, 5 uložených */
const tvar = (n: number, jeden: string, dva: string, pet: string) => `${n} ${n === 1 ? jeden : n >= 2 && n <= 4 ? dva : pet}`;
const nepoznanych = (n: number) => `${tvar(n, 'druh', 'druhy', 'druhů')} dopravy aplikace nepozná — přiřaď ${n === 1 ? 'ho' : 'je'}.`;

export default function PackingModal({ onClose, onOpenMessage, openOrder }: Props) {
  // Ve vlastním okně nekreslíme ovládání okna — to má okno svoje
  const okno = inToolWindow();
  const toast = useToast();
  const [days, setDays] = useState(3);
  const [orders, setOrders] = useState<PackingOrder[]>([]);
  /**
   * Fáze, které se zrovna neukazují.
   *
   * Výchozí je **prázdná množina** — v seznamu je celé zvolené období včetně
   * odeslaného a stornovaného. Dřív se stavy schovávaly samy a nešlo se
   * podívat, co se za ten den odeslalo; kdo chce mít před sebou jen práci,
   * klikne na „K zabalení".
   */
  const [shown, setShown] = useState<Set<string>>(() => loadSet(LS_SHOWN));
  /** Je fáze schovaná? (něco je vybrané a tahle ne) */
  const skryta = (key: string) => shown.size > 0 && !shown.has(key);
  /**
   * Nejstarší napřed je pořadí balení; nejnovější napřed pořadí přehledu.
   *
   * Volba se pamatuje jako velikost okna — kdo si přehodí pořadí, dělá to
   * proto, že tak pracuje, a přepínat to při každém otevření znamená, že
   * na to jednou zapomene a odbaví objednávky ve špatném pořadí.
   */
  const [oldestFirst, setOldestFirstState] = useState(
    () => localStorage.getItem('packingOldestFirst') !== '0'
  );
  const setOldestFirst = useCallback((next: boolean) => {
    setOldestFirstState(next);
    localStorage.setItem('packingOldestFirst', next ? '1' : '0');
  }, []);
  /**
   * Zaškrtnuté objednávky.
   *
   * Dokud není zaškrtnuté nic, platí vývoz na celý seznam — tak se to
   * používá nejčastěji. Jakmile se něco zaškrtne, jde do souboru i na
   * tiskárnu **jen výběr**; jinak by se u stolu snadno vytisklo o dvacet
   * faktur víc, než se balí.
   */
  const [picked, setPicked] = useState<Set<number>>(new Set());
  /** Vybraná země; prázdno = všechny. Do zahraničí jde jiný štítek i doba. */
  const [country, setCountry] = useState('');
  const [loading, setLoading] = useState(false);
  const [progress, setProgress] = useState<PackingProgress | null>(null);
  const [selected, setSelected] = useState<number | null>(null);
  /**
   * Objednávka otevřená načtením faktury zůstane v seznamu, i když do
   * zvoleného období ani mezi zobrazené stavy nepatří — jinak by zmizela
   * hned, jak by se objevila.
   */
  const [pinned, setPinned] = useState<number | null>(null);
  /** Číslo objednávky nebo faktury napsané rukou — a čtečkou na počítači */
  const [lookup, setLookup] = useState('');
  const [looking, setLooking] = useState(false);
  /** Číslo šlo přečíst dvěma způsoby — druhá možnost k otevření */
  /**
   * Čím je zadané číslo.
   *
   * Z faktury se skenuje **jen číslo faktury** a objednávka se k němu dohledá
   * přes feed. Obě čísla se schválně nemíchají: číslo faktury jedné objednávky
   * může být zároveň číslem jiné objednávky, takže „když to nevyjde jako
   * faktura, zkus to jako objednávku" by tiše otevřelo cizí zboží. Kdo si
   * číslo objednávky opisuje z e-shopu, přepne si to tady.
   */
  const [findAs, setFindAs] = useState<'invoice' | 'code'>('invoice');
  const [zoom, setZoom] = useState<OrderCardItem | null>(null);
  /**
   * Velikost okna.
   *
   * Při balení se kouká hlavně do seznamu a do položek, takže se hodí okno
   * přes celou plochu; při rychlém nakouknutí mezi jinou prací zase malé.
   * Volba se pamatuje, protože kdo si okno jednou zvětší, chce ho velké
   * i příště.
   */
  const [size, setSize] = useState<'normal' | 'full' | 'mini'>(
    () => (localStorage.getItem('packingSize') as 'normal' | 'full' | 'mini') || 'normal'
  );
  const setWindowSize = useCallback((next: 'normal' | 'full' | 'mini') => {
    setSize(next);
    localStorage.setItem('packingSize', next);
  }, []);
  const [copied, setCopied] = useState(false);
  const phone = useIsPhone();
  const [loadedAt, setLoadedAt] = useState<number | null>(null);
  const lastLoad = useRef(0);

  /* ---------- čtečka fotoaparátem (jen telefon) ---------- */
  const [hasCamera, setHasCamera] = useState(false);
  /** Kolik bodů shora zabírá hledáček — o to se rozhraní posune dolů */
  const [panelH, setPanelH] = useState(0);
  /** Upozornění „ještě 2 ks" a hlášky ze čtečky */
  const [note, setNote] = useState<{ text: string; ok: boolean } | null>(null);
  /** Naposledy odškrtnutá položka — krátce se zvýrazní */
  const [flash, setFlash] = useState<{ id: number; index: number } | null>(null);
  const selectedRef = useRef<number | null>(null);

  const load = useCallback(async (d: number, force = false) => {
    setLoading(true);
    try {
      const res = await api.packing.scan(d, force);
      setOrders(res.orders);
    } catch (e: any) {
      toast(e.message, 'error');
    } finally {
      setLoading(false);
      setProgress(null);
      lastLoad.current = Date.now();
      setLoadedAt(Date.now());
    }
  }, [toast]);

  useEffect(() => { void load(days); }, [days, load]);
  useEffect(() => api.on('packing:progress', p => setProgress(p as PackingProgress)), []);

  // Stavy stárnou — obnoví se samy po deseti minutách a taky pokaždé, když se
  // uživatel k oknu vrátí po delší pauze. Cache v main procesu zajistí, že
  // se stránky nestahují zbytečně často.
  useEffect(() => {
    const REFRESH_AFTER = 10 * 60_000;
    const stale = () => Date.now() - lastLoad.current > REFRESH_AFTER;
    const tick = () => { if (stale() && !loading) void load(days, true); };
    const t = setInterval(tick, 60_000);
    window.addEventListener('focus', tick);
    return () => { clearInterval(t); window.removeEventListener('focus', tick); };
  }, [days, load, loading]);

  /*
   * Ikonky u objednávek (26. 12.): faktura, podání, štítek, číslo v e-shopu.
   * Obnovují se se štítky (po každém podání a tisku), po fakturách a po
   * zavření Sledování; jednou za dvě minuty i samy — import do Upgates
   * a stahování faktur běží na pozadí.
   */
  const [stavy, setStavy] = useState<Record<string, BaleniStav>>({});
  /*
   * Pro všechny objednávky v období, ne jen zobrazené: ze sledování se
   * počítá i fáze (doručeno podle dopravce), a zobrazené by se pak měnily
   * podle stavů, které se podle zobrazených načítají — kruh.
   */
  const kodyVsech = useMemo(() => orders.map(o => o.card.orderNumber ?? '').filter(Boolean), [orders]);
  const obnovStavy = useCallback(() => {
    if (!kodyVsech.length) return;
    api.baleni.stavy(kodyVsech).then(setStavy).catch(() => {});
  }, [kodyVsech]);
  useEffect(() => {
    obnovStavy();
    const t = setInterval(obnovStavy, 120_000);
    return () => clearInterval(t);
  }, [obnovStavy]);
  /* Faktury se stahují na pozadí po jedné — ikonky se obnoví jednou, až to utichne */
  const stavyTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  useEffect(() => api.on('invoices:ready', () => {
    if (stavyTimer.current) clearTimeout(stavyTimer.current);
    stavyTimer.current = setTimeout(obnovStavy, 1500);
  }), [obnovStavy]);
  /**
   * Fáze u každé objednávky se počítá jednou — čte se z ní na třech místech.
   * E-shop přepne „Odesláno" na „Doručeno" až po čase (nebo vůbec); když
   * dopravce hlásí doručení, platí to hned (26. 12.).
   */
  const phases = useMemo(() => {
    const map = new Map<number, PackPhase>();
    for (const one of orders) {
      const f = phaseOf(one);
      const sled = stavy[one.card.orderNumber ?? '']?.sledovani;
      map.set(one.messageId, f === 'sent' && sled?.faze === 'delivered' ? 'delivered' : f);
    }
    return map;
  }, [orders, stavy]);

  const counts = useMemo(() => {
    const out: Record<string, number> = {};
    for (const one of orders) {
      const key = phases.get(one.messageId) ?? 'todo';
      out[key] = (out[key] ?? 0) + 1;
    }
    return out;
  }, [orders, phases]);

  /** Kolik objednávek jde do které země — podle toho se nabízí filtr */
  const countries = useMemo(() => {
    const out = new Map<string, number>();
    for (const one of orders) {
      const key = countryOf(one) || '??';
      out.set(key, (out.get(key) ?? 0) + 1);
    }
    return [...out.entries()].sort((a, b) => b[1] - a[1]);
  }, [orders]);

  const visible = useMemo(() => {
    const list = orders.filter(o => {
      if (o.messageId === pinned) return true;
      if (skryta(phases.get(o.messageId) ?? 'todo')) return false;
      return !country || countryOf(o) === country;
    });
    /*
     * Nejstarší napřed je výchozí, protože tak se balí: co čeká nejdél, jde
     * z fronty ven první. Kdo si jen prohlíží, co dnes přišlo, přepne.
     */
    return list.sort((a, b) => (a.date < b.date ? -1 : a.date > b.date ? 1 : 0) * (oldestFirst ? 1 : -1));
  }, [orders, shown, pinned, phases, oldestFirst, country]); // eslint-disable-line react-hooks/exhaustive-deps

  /**
   * Rozdělení do dnů.
   *
   * Při měsíčním okně je v seznamu i dvě stě objednávek a bez data se v nich
   * nedá orientovat — „před 12 dny" u každého řádku je k ničemu, hlavička
   * s datem řekne totéž jednou pro celou skupinu.
   */
  const byDay = useMemo(() => {
    const out: { day: string; rows: PackingOrder[] }[] = [];
    for (const one of visible) {
      const day = dayOf(one.date);
      const last = out[out.length - 1];
      if (last && last.day === day) last.rows.push(one);
      else out.push({ day, rows: [one] });
    }
    return out;
  }, [visible]);

  /* ---------- faktury hromadně ---------- */

  /**
   * Faktury k viditelným objednávkám jedním kliknutím.
   *
   * Balení a tisk faktur je jedna práce: člověk vytiskne stoh faktur, podle
   * nich sbírá zboží a fakturu přiloží do krabice. Doteď se každá otvírala
   * v administraci zvlášť. Bere se přesně to, co je vidět v seznamu — tedy
   * i s filtrem stavů a období, aby se netiskly faktury k tomu, co se dnes
   * balit nebude.
   */
  const [invoicing, setInvoicing] = useState(false);
  const [invDone, setInvDone] = useState<{ done: number; total: number } | null>(null);
  useEffect(() => api.on('invoices:progress', p => setInvDone(p as { done: number; total: number })), []);

  /** Objednávky, na které se vývoz vztahuje: výběr, nebo celý seznam */
  const chosen = useMemo(
    () => (picked.size > 0 ? visible.filter(o => picked.has(o.messageId)) : visible),
    [visible, picked]
  );

  const withInvoice = useMemo(
    () => chosen.filter(o => (o.shop?.invoice ?? '').trim())
      .map(o => o.card.orderNumber ?? '')
      .filter(code => code !== ''),
    [chosen]
  );

  /** Zaškrtnutí, které přežije přeskládání seznamu — drží se na ID objednávky */
  const togglePick = useCallback((id: number) => setPicked(prev => {
    const next = new Set(prev);
    if (next.has(id)) next.delete(id); else next.add(id);
    return next;
  }), []);

  /** Celý den jedním kliknutím — a druhým zase pryč */
  const toggleDay = useCallback((rows: PackingOrder[]) => setPicked(prev => {
    const next = new Set(prev);
    const allIn = rows.every(one => next.has(one.messageId));
    for (const one of rows) { if (allIn) next.delete(one.messageId); else next.add(one.messageId); }
    return next;
  }), []);

  /**
   * Stahování dopředu.
   *
   * Tisk faktur přijde ve chvíli, kdy člověk stojí u tiskárny — a tam je
   * čekání na sto stažení nejhorší. Jakmile je tedy seznam objednávek
   * načtený, začnou se faktury po jedné stahovat na pozadí. Když se to
   * nepovede (třeba kvůli odhlášení), nic se neoznamuje: pozná se to až při
   * tisku, kde se s tím dá něco udělat.
   */
  const [invReady, setInvReady] = useState(0);
  useEffect(() => {
    if (withInvoice.length === 0) return;
    let alive = true;
    api.invoices.ready(withInvoice).then(one => { if (alive) setInvReady(one.ready); }).catch(() => {});
    /* Telefon dopředu nestahuje — jen řekne, co už má (i od Macu) */
    if (phone) return () => { alive = false; };
    const timer = setTimeout(() => {
      api.invoices.prefetch(withInvoice)
        .then(one => { if (alive) setInvReady(one.ready); })
        .catch(() => {});
    }, 1500);
    return () => { alive = false; clearTimeout(timer); };
  }, [withInvoice, phone]);
  useEffect(() => api.on('invoices:ready', p => setInvReady((p as { ready: number }).ready)), []);

  /* Tisk faktur (26. 12.): vlastní tiskárna, nezávislá na štítcích */
  const [tiskFaktur, setTiskFaktur] = useState(false);
  const [invNast, setInvNast] = useState<InvoiceSetup | null>(null);
  const nactiInvNast = useCallback(() => { api.invoices.setup().then(setInvNast).catch(() => {}); }, []);
  useEffect(() => { nactiInvNast(); }, [nactiInvNast]);
  /** Faktury jdou rovnou na tiskárnu (je zapnuto a vybraná) */
  const invNaTiskarnu = invNast?.vystup === 'tiskarna' && (phone || !!invNast.tiskarna);

  /**
   * Objednávky, na které míří Odeslat, Štítky i Faktury: zaškrtnuté,
   * a když není zaškrtnuté nic, všechny zobrazené.
   */
  const pplCandidates = useMemo(
    () => chosen.map(o => o.card.orderNumber ?? '').filter(Boolean),
    [chosen]
  );

  /* Plán odeslání (dopravci, způsob, podané, štítky) — počty na tlačítkách Odeslat a Štítky */
  const [plan, setPlan] = useState<OdeslaniPlan | null>(null);
  const obnovPlan = useCallback(() => {
    if (phone && !picked.size) { setPlan(null); return; }
    if (!pplCandidates.length) { setPlan({ dopravci: [], bezDopravce: [] }); return; }
    api.odeslani.plan(pplCandidates).then(setPlan).catch(() => setPlan(null));
  }, [pplCandidates, phone, picked.size]);
  useEffect(() => {
    const t = setTimeout(obnovPlan, 250);
    return () => clearTimeout(t);
  }, [obnovPlan]);
  useEffect(() => api.on('stitky:zmena', () => obnovPlan()), [obnovPlan]);
  const [odesilam, setOdesilam] = useState('');
  /* Telefon: panel se zobrazením a tiskem, panel s dalšími akcemi */
  const [filtrPanel, setFiltrPanel] = useState(false);
  const [vicPanel, setVicPanel] = useState(false);
  /* Telefon: stav podání přes API (klíče, trezor) */
  const [podaniApi, setPodaniApi] = useState(false);

  /**
   * Poznámky zákazníků před vývozem.
   *
   * Poznámka je cizí text a končí na štítku, který uvidí kurýr — schválit
   * ji musí člověk, který si ji přečetl. Když žádná není, nic se neptá
   * a vývoz jde rovnou.
   */
  const [noteAsk, setNoteAsk] = useState<
    { notes: (OrderNote & { limit: number; dopravce: string })[]; limit: number; carrier: string;
      run: (approved: ApprovedNote[]) => void; zrusit: () => void } | null
  >(null);
  /*
   * Schvaluje se **každá poznámka zvlášť**. Jedna bývá pokyn pro kurýra
   * („zvoňte na Nováka"), druhá vzkaz pro nás, který na štítku nemá co
   * dělat — jedním „ano" na všechno by se to nedalo rozlišit.
   */
  const [notePicked, setNotePicked] = useState<Record<string, boolean>>({});
  /*
   * Text, který půjde dopravci. Dlouhou poznámku je potřeba přepsat ručně:
   * PPL delší text uřízne **uprostřed slova** — z „Prosím kurýra zavolat
   * před domem" vytiskla „Prosím kurýra zavolat před dom". Nechat to na
   * automatickém zkrácení znamená, že smysl věty určí náhoda.
   */
  const [noteText, setNoteText] = useState<Record<string, string>>({});


  /*
   * Kam který dopravce tiskne (role, arch A4, PDF) a štítky uložené
   * u objednávek — tisk u objednávky je pak okamžitý a jde i bez sítě.
   */
  const [tiskNast, setTiskNast] = useState<TiskNastaveni | null>(null);
  /* Druhy dopravy, které aplikace nepozná — chip Dopravci na ně upozorní */
  const [dopravciOkno, setDopravciOkno] = useState(false);
  const [neznamychDoprav, setNeznamychDoprav] = useState(0);
  const nactiDopravy = useCallback(() => {
    api.dopravci.seznam().then(r => setNeznamychDoprav(nepoznane(r).length)).catch(() => {});
  }, []);
  useEffect(() => { nactiDopravy(); }, [nactiDopravy]);
  const [stitkyObj, setStitkyObj] = useState<Record<string, StitekObjednavky>>({});
  const [archAsk, setArchAsk] = useState<{ arch: ArchId; start: number; pocet: number; titulek: string; run: (start?: number | null) => void } | null>(null);
  /**
   * Tisk na arch A4: když je arch v tiskárně podle paměti načatý, zeptat
   * se jedním klikem, odkud je volný. Na nový arch se tiskne rovnou.
   */
  const sArchem = useCallback((dopravce: DopravceId | null, pocet: number, titulek: string, run: (start?: number | null) => void) => {
    const c = dopravce && tiskNast ? tiskNast.dopravci[dopravce] : null;
    const start = c && c.kam === 'a4' ? (tiskNast?.archStart[c.arch] ?? 1) : 1;
    if (c && c.kam === 'a4' && start > 1) setArchAsk({ arch: c.arch, start, pocet: Math.max(1, pocet), titulek, run });
    else run(undefined);
  }, [tiskNast]);

  /**
   * Podání v administraci dopravce bez API.
   *
   * Naučený postup jede na pozadí: přihlášení, soubor, podání a štítky
   * rovnou na tiskárnu. Poprvé se aplikace učí — okno se otevře jako dřív,
   * nahoře je proužek a člověk podání jednou udělá sám (Patrik, 19. 12.).
   */
  const podatPortalem = useCallback(async (portal: 'ppl' | 'cposta', file: string, codes: string[]) => {
    const nazev = portal === 'ppl' ? 'PPL' : 'Balíkovna';
    const stav = await api.postup.stav(portal);
    if (stav.nauceno) {
      toast(`${nazev}: podávám na pozadí…`, 'info');
      const r = await api.postup.podat(portal, file, codes);
      toast(r.poznamka, r.hotovo ? undefined : 'error');
      return;
    }
    toast(`${nazev}: okno se otevře — udělej podání jednou jako obvykle (soubor vložím sám) a stáhni štítky. `
      + 'Pak klikni nahoře na „Hotovo" — příště to poběží na pozadí.', 'info');
    const r = await api.postup.naucit(portal, file, codes);
    toast(r.poznamka, r.hotovo ? undefined : 'info');
  }, [toast]);


  /* Tiskárna štítků: nastavení a jestli se tiskne rovnou */
  const [tiskarna, setTiskarna] = useState(false);
  const [tiskRovnou, setTiskRovnou] = useState(false);
  const nactiTisk = useCallback(() => {
    api.tisk.nastaveni().then(n => {
      setTiskNast(n);
      setTiskRovnou(n.rezim === 'system' ? !!n.tiskarna
        : n.rezim === 'bluetooth' ? !!n.bleId : n.rezim === 'serial' ? !!n.portNazev : false);
    }).catch(() => {});
  }, []);
  useEffect(() => { nactiTisk(); }, [nactiTisk]);
  /* Štítek po zabalení přichází na pozadí — výsledek jen jako hláška */
  useEffect(() => api.on('packing:stitek', (d: any) => toast(String(d?.zprava ?? ''), d?.ok ? undefined : 'error')), [toast]);



  /*
   * Štítek u objednávky. Patrik (23. 12.): „u každé objednávky možnost
   * i samostatně kliknout na tisk etikety". Uložený štítek se jen
   * vytiskne; jinak se zásilka založí a štítek stáhne na pozadí (API),
   * nebo — bez API — se podá jen tahle objednávka přes administraci.
   */
  const [stitekBusy, setStitekBusy] = useState('');
  const kodyVidet = useMemo(() => visible.map(o => o.card.orderNumber ?? '').filter(Boolean), [visible]);
  /** Karta, u které je rozbalené sledování zásilky */
  const [sledOtevreno, setSledOtevreno] = useState<number | null>(null);
  const [legendaSkryta, setLegendaSkryta] = useState(() => localStorage.getItem('packingLegendaSkryta') === '1');
  const obnovStitky = useCallback(() => {
    if (!kodyVidet.length) return;
    api.stitky.stav(kodyVidet).then(setStitkyObj).catch(() => {});
    obnovStavy();
  }, [kodyVidet, obnovStavy]);
  useEffect(() => { obnovStitky(); }, [obnovStitky]);
  useEffect(() => api.on('tisk:hotovo', () => { obnovStitky(); nactiTisk(); }), [obnovStitky, nactiTisk]);
  useEffect(() => api.on('packing:stitek', () => obnovStitky()), [obnovStitky]);

  /*
   * Zásobník (23. 12.): štítky se dají postupně načítat a vytisknout
   * najednou — na arch A4 pak jdou všechny za sebou. Patrik: „přidej
   * možnost štítky postupně načítat do zásobníku a pak vytisknout
   * najednou, případně tisk ihned".
   */
  const [zasobnik, setZasobnik] = useState<ZasobnikPolozka[]>([]);
  const [zasobnikOkno, setZasobnikOkno] = useState(false);
  const obnovZasobnik = useCallback(() => { api.stitky.zasobnik().then(setZasobnik).catch(() => {}); }, []);
  useEffect(() => { obnovZasobnik(); }, [obnovZasobnik]);
  useEffect(() => api.on('stitky:zmena', () => { obnovZasobnik(); obnovStitky(); }), [obnovZasobnik, obnovStitky]);
  const vZasobniku = useMemo(() => new Set(zasobnik.map(z => z.code)), [zasobnik]);

  /* Sledování zásilek: sledovací čísla, doručení, import do Upgates */
  const [sledovaniOkno, setSledovaniOkno] = useState(false);
  const [sledovani, setSledovani] = useState<SledovaniPrehled | null>(null);
  const obnovSledovani = useCallback(() => { api.sledovani.prehled().then(setSledovani).catch(() => {}); }, []);
  useEffect(() => { obnovSledovani(); }, [obnovSledovani]);
  useEffect(() => api.on('sledovani:zmena', () => obnovSledovani()), [obnovSledovani]);
  useEffect(() => api.on('sledovani:upgates', (r: any) => { if (r?.poznamka && !sledovaniOkno) toast(String(r.poznamka), r.hotovo ? undefined : 'info'); }), [toast, sledovaniOkno]);

  /*
   * Objednávky, které podle aplikace ještě nejsou podané — zeptat se:
   * podat teď, nebo už podané jsou (v administraci, modulem e-shopu)
   * a štítek se má jen stáhnout.
   */
  const [podatDotaz, setPodatDotaz] = useState<{ podat: StitkyVysledek['podat']; rezim: 'tisk' | 'zasobnik'; start?: number } | null>(null);

  const zpracujStitky = useCallback(async (kody: string[], rezim: 'tisk' | 'zasobnik', volby: { start?: number; podat?: boolean; podano?: boolean } = {}) => {
    if (!kody.length) return;
    setStitekBusy(kody.length === 1 ? kody[0] : '*');
    try {
      if (kody.length > 1 || volby.podano) toast(`Stahuji štítky (${kody.length})…`, 'info');
      const r = rezim === 'tisk' ? await api.stitky.tiskni(kody, volby) : await api.stitky.doZasobniku(kody, volby);
      if (r.zprava) toast(r.zprava);
      if (r.chybi.length) toast(`Bez štítku: ${r.chybi.map(c => `${c.code} — ${c.proc}`).join(' · ')}`, 'error');
      if (r.podat.length && !volby.podat && !volby.podano) setPodatDotaz({ podat: r.podat, rezim, start: volby.start });
    } catch (e: any) {
      toast(e.message, 'error');
    } finally {
      setStitekBusy('');
      obnovStitky();
      obnovZasobnik();
      nactiTisk();
    }
  }, [toast, obnovStitky, obnovZasobnik, nactiTisk]);

  /** Štítky objednávek hned na tiskárnu (u načatého archu A4 se zeptá, odkud) */
  const tiskniStitky = useCallback(async (kody: string[]) => {
    if (!kody.length || stitekBusy) return;
    /* Na načatý arch A4 se ptá u dopravce, který na arch tiskne (štítky více dopravců jdou za sebou) */
    const naA4 = plan?.dopravci.find(d => d.kody.some(k => kody.includes(k)) && tiskNast?.dopravci[d.id]?.kam === 'a4')?.id;
    const dopravce = naA4 ?? stitkyObj[kody[0]]?.dopravce ?? await api.stitky.dopravce(kody[0]).catch(() => null);
    const start = await new Promise<number | undefined | null>(res => sArchem(dopravce, kody.length, kody.length === 1 ? `Štítek ${kody[0]}` : `Štítky (${kody.length})`, res));
    if (start === null) return;
    await zpracujStitky(kody, 'tisk', { start: start ?? undefined });
  }, [stitekBusy, stitkyObj, sArchem, zpracujStitky, plan, tiskNast]);
  const tiskniStitek = useCallback((code: string) => tiskniStitky([code]), [tiskniStitky]);

  /** Celý zásobník na tiskárnu */
  const tiskniZasobnik = useCallback(async () => {
    if (!zasobnik.length) return;
    /* Načatý arch: zeptat se u prvního dopravce, který jde na A4 */
    const naA4 = zasobnik.find(z => tiskNast?.dopravci[z.dopravce]?.kam === 'a4');
    const pocet = naA4 ? zasobnik.filter(z => tiskNast?.dopravci[z.dopravce]?.arch === tiskNast?.dopravci[naA4.dopravce]?.arch && tiskNast?.dopravci[z.dopravce]?.kam === 'a4').length : 0;
    const start = await new Promise<number | undefined | null>(res => sArchem(naA4?.dopravce ?? null, pocet, `Zásobník (${zasobnik.length})`, res));
    if (start === null) return;
    setStitekBusy('*');
    try {
      const r = await api.stitky.tiskniZasobnik({ start: start ?? undefined });
      toast(r.zprava || 'Zásobník je prázdný.');
    } catch (e: any) { toast(e.message, 'error'); } finally { setStitekBusy(''); obnovZasobnik(); obnovStitky(); nactiTisk(); }
  }, [zasobnik, tiskNast, sArchem, toast, obnovZasobnik, obnovStitky, nactiTisk]);

  /*
   * ---------- Odeslat: jedno tlačítko pro všechny dopravce ----------
   *
   * Patrik (26. 12.): „aby se přes API odeslalo vždy vše vybrané, nemusí
   * být zvlášť tlačítko na jednotlivé dopravce… dropdown, kde by se dalo
   * zvolit po dopravcích". Plán (kdo veze, jak se podá, co už je podané)
   * se počítá dopředu — z něj jsou počty na tlačítku i v nabídce.
   */

  /**
   * Poznámky zákazníků všech dopravců v jednom okně (každá s limitem
   * svého dopravce). `null` = člověk odeslání zrušil.
   */
  const schvalPoznamky = useCallback(async (skupiny: { id: DopravceId; nazev: string; kody: string[] }[]): Promise<ApprovedNote[] | null> => {
    const notes: (OrderNote & { limit: number; dopravce: string })[] = [];
    for (const g of skupiny) {
      try {
        const a = await api.ship.notes(g.kody, g.id === 'zasilkovna' ? 'packeta' : g.id);
        a.notes.forEach(n => notes.push({ ...n, limit: a.limit, dopravce: g.nazev }));
      } catch { /* bez poznámek se odeslání nezastavuje */ }
    }
    if (!notes.length) return [];
    setNotePicked(Object.fromEntries(notes.map(one => [one.code, true])));
    setNoteText(Object.fromEntries(notes.map(one => [one.code, one.short])));
    return new Promise(res => setNoteAsk({
      notes, limit: Math.min(...notes.map(n => n.limit)),
      carrier: [...new Set(notes.map(n => n.dopravce))].join(', '),
      run: approved => { setNoteAsk(null); res(approved); },
      zrusit: () => { setNoteAsk(null); res(null); }
    }));
  }, []);

  /** PPL bez API: CSV do Stažených a podání naučeným postupem v administraci */
  const podatPplPortal = useCallback(async (kody: string[], approved: ApprovedNote[]) => {
    const out = await api.ppl.export(kody, approved, false);
    if (!out.file) return;
    if (approved.length > 0) toast('PPL: sloupec s poznámkou je na konci souboru — v mapování PPL na něj musí být pole.', 'info');
    await podatPortalem('ppl', out.file, kody.filter(c => !out.skipped.some(x => x.code === c)));
  }, [toast, podatPortalem]);

  /** Balíkovna bez API: CSV pro Podání Online a podání naučeným postupem */
  const podatBalikovnaPortal = useCallback(async (kody: string[], approved: ApprovedNote[]) => {
    const out = await api.balikovna.export(kody, approved, false);
    if (!out.file) return;
    if (approved.length > 0) toast('Balíkovna: sloupec „Poznámka" je v souboru navíc — musí být i v konfiguraci importu.', 'info');
    await podatPortalem('cposta', out.file, kody.filter(c => !out.skipped.some(x => x.code === c)));
  }, [toast, podatPortalem]);

  /**
   * Odeslat: objednávky se rozdělí podle dopravce. Kde je API (Zásilkovna,
   * PPL, Balíkovna s klíči), zásilky se založí najednou a štítky všech
   * dopravců jdou jedním tiskem (na načatý arch A4 za sebou), nebo do
   * zásobníku podle nastavení Tiskárny. Bez API se podá naučeným postupem
   * v administraci. Už podané se znovu neposílají.
   */
  const odeslat = useCallback(async (volby: { jen?: DopravceId[]; kody?: string[]; rezim?: 'tisk' | 'zasobnik' } = {}) => {
    if (odesilam) return;
    const kody = volby.kody ?? pplCandidates;
    if (!kody.length) return;
    setOdesilam('připravuji…');
    try {
      const p = await api.odeslani.plan(kody);
      const vybrani = p.dopravci.filter(d => !volby.jen || volby.jen.includes(d.id));
      const skupiny = vybrani.filter(d => d.kOdeslani.length && d.zpusob !== 'nelze')
        .map(d => ({ ...d, kody: d.kOdeslani }));
      vybrani.filter(d => d.kOdeslani.length && d.zpusob === 'nelze')
        .forEach(d => toast(`${d.nazev}: ${d.kOdeslani.length}× nejde podat — ${d.duvod}.`, 'error'));
      if (phone && vybrani.some(d => d.kOdeslani.length && d.zpusob === 'nelze')) setPodaniApi(true);
      if (!skupiny.length) {
        const podane = vybrani.reduce((n, d) => n + d.podane.length, 0);
        if (phone && vybrani.some(d => d.kOdeslani.length)) return;
        toast(podane ? `Všechny vybrané zásilky už jsou podané (${podane}) — štítky vytiskneš tlačítkem Vytisknout štítky.`
          : p.bezDopravce.length && !volby.jen ? `U ${p.bezDopravce.length} objednávek aplikace nepozná dopravce — přiřaď je v Dopravcích.`
            : 'Není co podat.', 'info');
        return;
      }
      setOdesilam('poznámky…');
      const approved = await schvalPoznamky(skupiny);
      if (approved === null) return;
      const rezim = volby.rezim ?? (tiskNast?.poStazeni === 'zasobnik' ? 'zasobnik' : 'tisk');
      const zprav: string[] = [];

      /* API: všichni dopravci najednou, jeden tisk */
      const pres = skupiny.filter(d => d.zpusob === 'api');
      const apiKody = pres.flatMap(d => d.kody);
      if (apiKody.length) {
        let start: number | undefined;
        if (rezim === 'tisk') {
          const naA4 = pres.find(d => tiskNast?.dopravci[d.id]?.kam === 'a4') ?? pres[0];
          const s0 = await new Promise<number | undefined | null>(res => sArchem(naA4.id, apiKody.length, `Štítky (${apiKody.length})`, res));
          if (s0 === null) return;
          start = s0 ?? undefined;
        }
        setOdesilam(`zakládám ${apiKody.length}…`);
        const poznamky = approved.filter(a => apiKody.includes(a.code));
        const r = rezim === 'tisk'
          ? await api.stitky.tiskni(apiKody, { podat: true, start, poznamky })
          : await api.stitky.doZasobniku(apiKody, { podat: true, poznamky });
        const ok = new Set(r.hotove);
        zprav.push(pres.map(d => `${d.nazev} ${d.kody.filter(c => ok.has(c)).length}`).join(', '));
        if (r.zprava) zprav.push(r.zprava);
        if (r.chybi.length) toast(`Nepovedlo se: ${r.chybi.map(c => `${c.code} — ${c.proc}`).join(' · ')}`, 'error');
      }
      if (zprav.length) toast(`Podáno: ${zprav.join(' · ')}`);

      /* Bez API: administrace dopravce (naučený postup) */
      for (const d of skupiny.filter(x => x.zpusob === 'administrace')) {
        setOdesilam(`${d.nazev}…`);
        const moje = approved.filter(a => d.kody.includes(a.code));
        if (d.id === 'ppl') await podatPplPortal(d.kody, moje);
        else if (d.id === 'balikovna') await podatBalikovnaPortal(d.kody, moje);
      }
      const preskoceno = vybrani.reduce((n, d) => n + d.podane.length, 0);
      if (preskoceno) toast(`Už podané se znovu nepodávaly (${preskoceno}).`, 'info');
    } catch (e: any) {
      toast(e.message, 'error');
    } finally {
      setOdesilam('');
      obnovPlan();
      obnovStitky();
      obnovZasobnik();
      obnovSledovani();
      nactiTisk();
    }
  }, [odesilam, phone, pplCandidates, toast, schvalPoznamky, tiskNast, sArchem, podatPplPortal, podatBalikovnaPortal,
    obnovPlan, obnovStitky, obnovZasobnik, obnovSledovani, nactiTisk]);

  /** Odpověď na dotaz „podat, nebo už podané" */
  const odpovedPodat = useCallback(async (volba: 'podat' | 'podano') => {
    const d = podatDotaz;
    setPodatDotaz(null);
    if (!d) return;
    const kody = d.podat.map(p => p.code);
    if (volba === 'podano') { await zpracujStitky(kody, d.rezim, { start: d.start, podano: true }); return; }
    /* Podat: stejná cesta jako Odeslat — API najednou, bez API přes administraci */
    await odeslat({ kody, rezim: d.rezim });
  }, [podatDotaz, zpracujStitky, odeslat]);

  /** Faktury: stáhnout, spojit do jednoho PDF a podle nastavení vytisknout, nebo uložit */
  const grabInvoices = useCallback(async (vystup?: 'pdf' | 'tiskarna', kody: string[] = withInvoice) => {
    if (kody.length === 0) return;
    setInvoicing(true);
    setInvDone({ done: 0, total: kody.length });
    try {
      const run = await api.invoices.download(kody, vystup);
      /*
       * Dvě zvláštní odpovědi, dvě různé opravy — a obě má smysl nabídnout
       * rovnou, ne jen oznámit. „Nepovedlo se" bez další cesty je slepá ulička.
       */
      if (run.needsTemplate) {
        toast(/změnila/.test(run.failed[0]?.reason ?? '')
          ? 'Administrace fakturu na naučené adrese nevydala ani po přihlášení — adresa se nejspíš změnila. Otevři jednu fakturu, aplikace si novou adresu zapamatuje.'
          : 'Aplikace ještě neví, kde faktura v administraci je. Otevři jednu a zapamatuje si to.', 'info');
        const learned = await api.invoices.learn();
        if ('error' in learned) toast(learned.error, 'error');
        else {
          toast(`Adresa faktury naučená (podle: ${learned.kind}). Zkus stažení znovu.`);
        }
        return;
      }
      if (run.needsLogin) {
        toast('Administrace chce přihlásit — otevírám okno, pak zkus stažení znovu.', 'info');
        await api.invoices.login();
        return;
      }
      if (run.ok === 0) {
        toast(run.failed[0]?.reason ? `Faktury se nestáhly: ${run.failed[0].reason}` : 'Nestáhla se žádná faktura.', 'error');
        return;
      }
      const nepovedlo = run.failed.length > 0 ? `, ${run.failed.length} se nepovedlo` : '';
      if (run.vytisknuto) {
        toast(`${run.ok} faktur (${run.pages} stran) jde na tiskárnu${run.tiskarna ? ` ${run.tiskarna}` : ''}${nepovedlo}.`
          + `${run.file ? ' Kopie PDF je ve Stažených.' : ''}`, run.failed.length ? 'info' : undefined);
        return;
      }
      if (run.poznamka) { toast(run.poznamka, 'info'); return; }
      if (!run.file) { toast('Uložení zrušeno.', 'info'); return; }
      toast(
        run.failed.length > 0
          ? `Uloženo ${run.ok} faktur (${run.pages} stran), ${run.failed.length} se nepovedlo.`
          : `Uloženo ${run.ok} faktur, ${run.pages} stran — připraveno k tisku.`,
        'info'
      );
    } catch (e: any) {
      toast(e.message, 'error');
    } finally {
      setInvoicing(false);
      setInvDone(null);
      obnovStavy();
    }
  }, [withInvoice, toast, obnovStavy]);

  /**
   * Klik na dlaždici fázi přidá do filtru (ukáže se jen vybrané), další klik
   * na tutéž ji z filtru vyjme. Se Shiftem zůstane jen ona.
   */
  const togglePhase = (key: PackPhase, only = false) => setShown(prev => {
    const next = only ? new Set<string>([key]) : new Set(prev);
    if (!only) { if (next.has(key)) next.delete(key); else next.add(key); }
    // Vybrané všechno = žádný filtr
    if (PHASES.every(one => next.has(one.key))) next.clear();
    saveSet(LS_SHOWN, next);
    return next;
  });
  const zrusFiltrFazi = () => { setShown(new Set()); saveSet(LS_SHOWN, new Set()); };

  /**
   * Co se otevře samo.
   *
   * První k zabalení, ne první v seznamu. Od chvíle, kdy je v seznamu celé
   * období, je nahoře většinou něco stornovaného nebo doručeného — a otevřít
   * po startu výstrahu „stará objednávka" místo práce je špatně.
   *
   * Na telefonu se nevybírá nic: je vidět vždy jen jedna část, takže by se
   * rovnou otevřela objednávka a seznam by uživatel nikdy neviděl.
   */
  const firstToPack = useCallback(() => {
    const work = visible.find(o => (phases.get(o.messageId) ?? 'todo') === 'todo');
    return (work ?? visible[0]).messageId;
  }, [visible, phases]);

  useEffect(() => {
    if (visible.length === 0) { setSelected(null); return; }
    if (selected !== null && !visible.some(o => o.messageId === selected)) {
      setSelected(phone ? null : firstToPack());
      return;
    }
    if (selected === null && !phone) setSelected(firstToPack());
  }, [visible, selected, phone, firstToPack]);

  const current = visible.find(o => o.messageId === selected) ?? null;

  // Nová objednávka začíná odshora — po skenování bývá seznam odrolovaný
  useEffect(() => {
    const box = document.querySelector('.pk-detail .pk-scroll');
    if (box) box.scrollTop = 0;
  }, [selected]);

  const patch = (id: number, fn: (o: PackingOrder) => PackingOrder) =>
    setOrders(prev => prev.map(o => (o.messageId === id ? fn(o) : o)));

  const patchState = (id: number, st: { packed: number[]; counts: Record<string, number> }) =>
    patch(id, x => ({ ...x, packed: st.packed, counts: st.counts }));

  /*
   * Odškrtnutí z druhého zařízení.
   *
   * Do databáze se zapsalo hned, ale otevřené okno drží objednávky ve své
   * paměti — bez tohohle by v ní zůstal starý stav a člověk by koukal na
   * položku odškrtnutou v telefonu a neodškrtnutou na obrazovce. Zapisuje se
   * jen do té jedné objednávky: přenačíst celý seznam by u toho, kdo zrovna
   * balí, poskočilo rolování.
   */
  useEffect(() => api.on('packing:changed', (st: any) => {
    if (!st || typeof st.id !== 'number') return;
    patch(st.id, x => ({
      ...x,
      packed: Array.isArray(st.packed) ? st.packed : x.packed,
      counts: st.counts && typeof st.counts === 'object' ? st.counts : x.counts,
      done: !!st.done,
      doneAt: st.doneAt ?? null
    }));
  }), []);

  const countOf = (o: PackingOrder, index: number) => o.counts?.[String(index)] ?? 0;

  /**
   * Hláška nad seznamem — upozornění, že položky je v objednávce víc kusů,
   * a odpovědi čtečky. Na telefonu se totéž pošle i do hledáčku, protože kdo
   * míří fotoaparátem na štítek, se na obrazovku pod ním nedívá.
   */
  const say = useCallback((text: string, ok: boolean, inPage = true) => {
    if (inPage) setNote({ text, ok });
    if (!ok) navigator.vibrate?.(60);
    api.scan.feedback(text, ok).catch(() => { /* čtečka nemusí být otevřená */ });
  }, []);

  useEffect(() => {
    if (!note) return;
    const t = setTimeout(() => setNote(null), note.ok ? 2600 : 4000);
    return () => clearTimeout(t);
  }, [note]);

  useEffect(() => {
    if (!flash) return;
    // Při skenování bývá seznam delší než okno — odškrtnutá položka musí být vidět
    document.querySelector(`.pk-items .pk-item[data-index="${flash.index}"]`)
      ?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    const t = setTimeout(() => setFlash(null), 900);
    return () => clearTimeout(t);
  }, [flash]);

  /** Přidá jeden kus položky — a řekne, kolik jich ještě chybí. */
  const addPiece = useCallback(async (id: number, index: number) => {
    const o = orders.find(x => x.messageId === id);
    if (!o) return;
    const item = o.card.items[index];
    const qty = Math.max(1, item?.qty || 1);
    const next = Math.min(qty, countOf(o, index) + 1);
    try {
      const st = await api.packing.setCount(id, index, next);
      patchState(id, st);
      setFlash({ id, index });
      if (qty > 1) {
        const missing = qty - next;
        say(missing > 0
          ? `${item.title} — ${next}/${qty} ks, ještě ${missing}`
          : `${item.title} — všech ${qty} ks hotovo`, missing === 0);
      }
    } catch (e: any) { toast(e.message, 'error'); }
  }, [orders, say, toast]);

  /** Vynuluje položku — ťuknutí na hotovou položku, kdyby se člověk překlikl. */
  const resetPiece = useCallback(async (id: number, index: number) => {
    try { patchState(id, await api.packing.setCount(id, index, 0)); }
    catch (e: any) { toast(e.message, 'error'); }
  }, [toast]);

  const markDone = async (id: number, value: boolean) => {
    patch(id, x => ({ ...x, done: value, doneAt: value ? new Date().toISOString() : null }));
    try { await api.packing.setDone(id, value); }
    catch (e: any) { toast(e.message, 'error'); }
    if (value) {
      // Po dokončení rovnou skočíme na další objednávku ve frontě
      const idx = visible.findIndex(o => o.messageId === id);
      const next = visible[idx + 1] ?? visible[idx - 1] ?? null;
      // Skok na další jen tehdy, když zabalené ze seznamu mizí — jinak by
      // aplikace odskočila jinam, než kam se člověk dívá
      if (next && skryta('packed')) setSelected(next.messageId);
    }
  };

  const resetOrder = async (id: number) => {
    patch(id, x => ({ ...x, packed: [], counts: {}, done: false, doneAt: null }));
    try { await api.packing.reset(id); } catch { /* nevadí, přepíše se příštím odškrtnutím */ }
  };

  /** Otevře potvrzovací e-mail — u objednávky z feedu se zpráva teprve hledá. */
  const openMail = useCallback(async (order: PackingOrder) => {
    if (order.source !== 'feed') { onOpenMessage(order.messageId); return; }
    try {
      const id = await api.packing.mailFor(order.card.orderNumber ?? '');
      if (id) onOpenMessage(id);
      else toast('K téhle objednávce ve schránce potvrzovací e-mail nemám.');
    } catch (e: any) {
      toast(e.message, 'error');
    }
  }, [onOpenMessage, toast]);

  const copyAddress = async () => {
    const a = current?.card.shipping ?? current?.card.billing;
    if (!a) return;
    await navigator.clipboard.writeText([a.name, a.company, ...a.lines, a.country].filter(Boolean).join('\n'));
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  // Klávesy: šipky mezi objednávkami, 1–9 odškrtnutí položky, Esc zavírá
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') { if (zoom) setZoom(null); else onClose(); return; }
      const tag = (e.target as HTMLElement)?.tagName;
      if (tag === 'INPUT' || tag === 'TEXTAREA') return;

      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
        e.preventDefault();
        const idx = visible.findIndex(o => o.messageId === selected);
        const next = visible[idx + (e.key === 'ArrowDown' ? 1 : -1)];
        if (next) setSelected(next.messageId);
        return;
      }
      if (current && /^[1-9]$/.test(e.key)) {
        const i = Number(e.key) - 1;
        if (i < current.card.items.length) { e.preventDefault(); void addPiece(current.messageId, i); }
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [visible, selected, current, zoom, onClose, addPiece]);

  const allPacked = !!current && current.card.items.every((_, i) => current.packed.includes(i));

  /* ---------- čtení kódů fotoaparátem ---------- */

  useEffect(() => { api.scan.available().then(setHasCamera).catch(() => setHasCamera(false)); }, []);
  useEffect(() => { selectedRef.current = selected; }, [selected]);

  /**
   * Přidá načtenou objednávku do seznamu a otevře ji.
   *
   * Stará objednávka do zvoleného období nespadá a její stav bývá schovaný,
   * takže se připíchne. U konečného stavu (doručeno, storno) se rovnou ozve
   * výstraha — kdo balí, musí se to dozvědět dřív, než sáhne po krabici.
   */
  const openFound = useCallback((found: PackingOrder) => {
    // Hláška od předchozí objednávky by nad tou novou jen mátla
    setNote(null);
    setFlash(null);
    setOrders(prev => {
      const rest = prev.filter(o => o.messageId !== found.messageId);
      return [found, ...rest];
    });
    setPinned(found.messageId);
    setSelected(found.messageId);
    selectedRef.current = found.messageId;

    // Hlásí se to číslo, které je na papíře v ruce — tedy z faktury
    const number = numbers(found).main;
    if (found.shop?.final) {
      // Totéž hlásí červený pruh nad seznamem, tak ať to nestojí dvakrát pod sebou
      say(`Faktura ${number} — ${found.shop.status}${found.shop.at ? `, ${dayOf(found.shop.at)}` : ''}`,
        false, false);
    } else if (found.done) {
      say(`Faktura ${number} už je označená jako zabalená`, false);
    } else {
      say(`Faktura ${number} otevřena`, true);
    }
  }, [say]);

  /*
   * Hledáček zůstane otevřený a kódy chodí po jednom. Načte se dvojí:
   * číslo z faktury, kterým se otevře objednávka, a kódy produktů, kterými se
   * odškrtávají kusy. Rozlišit se to předem nedá — faktura i štítek jsou QR —
   * takže se nejdřív zkusí položka v otevřené objednávce a teprve když tam
   * kód není, hledá se objednávka. Odpověď jde zpátky do hledáčku: kdo míří
   * telefonem na štítek, se na obrazovku pod ním nedívá.
   */
  useEffect(() => {
    if (!panelH) return;

    const off = api.on('scan:code', async (payload: any) => {
      const text = String(payload?.text ?? '').trim();
      if (!text) return;

      const id = selectedRef.current;
      if (id !== null) {
        const hit = await api.packing.scanItem(id, text).catch(() => null);
        if (hit?.ok) {
          setFlash({ id, index: hit.index ?? -1 });
          patch(id, x => ({
            ...x,
            counts: { ...x.counts, [String(hit.index)]: hit.count ?? 0 },
            packed: (hit.count ?? 0) >= (hit.qty ?? 1)
              ? [...new Set([...x.packed, hit.index!])].sort((a, b) => a - b)
              : x.packed.filter(i => i !== hit.index)
          }));
          say(hit.message, (hit.needMore ?? 0) === 0);
          return;
        }
        if (hit && hit.reason === 'already') { say(hit.message, false); return; }
      }

      // Čtečka čte doklad, a na dokladu je číslo faktury — nic jiného
      const out = await api.packing.openOrder(text, 'invoice').catch(() => null);
      if (out?.ok) { openFound(out.order); return; }
      // Hláška z hledání říká, kde to skončilo — na feedu, nebo na položkách
      say(out?.message ?? `Kód ${text} v objednávce není`, false);
    });

    const offClosed = api.on('scan:closed', () => setPanelH(0));
    return () => { off(); offClosed(); };
  }, [panelH, say, openFound]);

  /**
   * Hledání rukou — a na počítači i čtečkou, ta se chová jako klávesnice.
   *
   * Bez pole by šlo číslo zadat jedině fotoaparátem, takže na počítači vůbec.
   */
  const findByNumber = useCallback(async (text: string, as: 'invoice' | 'code' = 'invoice') => {
    const value = text.trim();
    if (!value || looking) return;
    setLooking(true);
    try {
      const out = await api.packing.openOrder(value, as);
      if (out.ok) { openFound(out.order); setLookup(''); }
      else say(out.message, false);
    } catch (e: any) {
      toast(e.message, 'error');
    } finally {
      setLooking(false);
    }
  }, [looking, openFound, say, toast]);

  /*
   * Objednávka z proužku „pracuje se na tomhle". Otevře se jednou, hned po
   * otevření okna: v seznamu být nemusí (může být starší, než sahá zvolené
   * období), takže se dohledá stejnou cestou jako opsané číslo objednávky.
   */
  const jumped = useRef(false);
  useEffect(() => {
    if (!openOrder || jumped.current) return;
    jumped.current = true;
    void findByNumber(openOrder, 'code');
  }, [openOrder, findByNumber]);

  /*
   * „Právě balím tuhle." Posílá se při každém otevření objednávky, ne až
   * při prvním odškrtnutí — rozhodnutí padne dřív a druhé zařízení má
   * nabídnout pokračování hned.
   */
  useEffect(() => {
    if (selected === null) return;
    api.packing.working(selected).catch(() => {});
  }, [selected]);

  /*
   * Dokud je tohle okno otevřené, nic se u balení nenabízí proužkem.
   *
   * Kdo balení otevřel, ten se rozhodl u toho být — a když se v telefonu
   * proklikají čtyři objednávky, hromadily se pod oknem čtyři nabídky, které
   * se po zavření musely jedna po druhé odklikat. Místo toho se okno rovnou
   * přepne na tu, u které se právě stojí.
   */
  useEffect(() => {
    api.live.watch('packing', true).catch(() => {});
    return () => { api.live.watch('packing', false).catch(() => {}); };
  }, []);

  useEffect(() => api.on('live:work', (work: any) => {
    if (work?.kind !== 'packing' || !work.id) return;
    // Už je otevřená — přepínat není co
    const open = orders.find(o => o.messageId === selectedRef.current);
    if ((open?.shop?.code ?? '') === String(work.id)) return;
    void findByNumber(String(work.id), 'code');
  }), [orders, findByNumber]);

  const toggleCamera = async () => {
    if (panelH) { await api.scan.stop().catch(() => {}); setPanelH(0); return; }
    try {
      // Hledáček jen nahoře — pod ním musí zůstat vidět seznam položek
      const out = await api.scan.start({ panel: true, qty: false });
      setPanelH(Number(out?.panel) || 0);
    } catch (e: any) { toast(e.message, 'error'); }
  };

  // Okno se zavírá i s otevřeným hledáčkem — ten by jinak zůstal viset nad ním
  useEffect(() => () => { void api.scan.stop().catch(() => {}); }, []);

  /**
   * Dotaz před vývozem: co zákazníci napsali a jestli to má vidět dopravce.
   *
   * Ukazuje se celý text i to, co se z něj vejde na štítek — kdyby se
   * schvalovala jen věta „tři objednávky mají poznámku", nedalo by se
   * rozhodnout.
   */
  const notesDialog = noteAsk && (
    <div className="overlay" onMouseDown={e => { if (e.target === e.currentTarget) noteAsk.zrusit(); }}>
      <div className="modal" style={{ width: 'min(640px, 94vw)' }}>
        <div className="modal-head">
          <span className="modal-title"><Icon name="pen" size={15} /> Poznámky od zákazníků</span>
          <button className="icon-btn" aria-label="Zrušit podání" onClick={() => noteAsk.zrusit()}><Icon name="x" size={16} /></button>
        </div>
        <div className="modal-body">
          <p className="desc">
            {noteAsk.notes.length === 1 ? 'Jedna objednávka má' : `${noteAsk.notes.length} objednávek má`}
            {' '}poznámku od zákazníka. Zaškrtnutá půjde na štítek ({noteAsk.carrier}) — přečte si ji kurýr.
            Odškrtni tu, která je vzkaz pro nás. Každý dopravce unese jinou délku (u poznámky je počítadlo);
            delší text si dopravce uřízne sám, i uprostřed slova, tak ho radši přepiš.
          </p>
          <div className="pk-notes">
            {noteAsk.notes.map(one => {
              const text = noteText[one.code] ?? one.short;
              const limit = one.limit || noteAsk.limit;
              const over = one.note.length > limit;
              return (
                <div className={`pk-notes-row ${notePicked[one.code] ? 'on' : ''}`} key={one.code}>
                  <label className="pk-notes-head">
                    <input
                      type="checkbox"
                      checked={!!notePicked[one.code]}
                      onChange={e => setNotePicked(p => ({ ...p, [one.code]: e.target.checked }))}
                    />
                    <b>{one.code}</b>
                    <span className="desc">{one.name}</span>
                    {one.dopravce && <span className="pk-notes-dopravce">{one.dopravce}</span>}
                  </label>
                  {/*
                    * Celá poznámka zůstává vidět, i když se posílá jen její
                    * část — bez originálu se nedá poznat, co se ztratilo.
                    */}
                  <p>{one.note}</p>
                  {notePicked[one.code] && (
                    <div className="pk-notes-edit">
                      <textarea
                        rows={2}
                        maxLength={limit}
                        value={text}
                        onChange={e => setNoteText(p => ({ ...p, [one.code]: e.target.value }))}
                      />
                      <span className={`pk-notes-count ${text.length >= limit ? 'full' : ''}`}>
                        {text.length}/{limit}
                      </span>
                      {over && (
                        <span className="desc">
                          Poznámka je delší, než co dopravce vytiskne — tohle je zkrácení
                          na hranici slova, přepiš ho, jak potřebuješ.
                        </span>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        </div>
        <div className="modal-foot">
          <button className="btn ghost" onClick={() => noteAsk.zrusit()}>Zrušit</button>
          <button className="btn ghost" onClick={() => noteAsk.run([])}>Podat bez poznámek</button>
          <button
            className="btn primary"
            onClick={() => noteAsk.run(noteAsk.notes
              .filter(one => notePicked[one.code] && (noteText[one.code] ?? one.short).trim())
              .map(one => ({ code: one.code, text: (noteText[one.code] ?? one.short).trim() })))}
          >
            {(() => {
              const picked = noteAsk.notes.filter(one => notePicked[one.code]).length;
              return picked === noteAsk.notes.length
                ? 'Podat s poznámkami'
                : picked === 0 ? 'Podat bez poznámek' : `Podat s vybranými poznámkami (${picked})`;
            })()}
          </button>
        </div>
      </div>
    </div>
  );

  return (
    <div className="overlay" onMouseDown={e => { if (e.target === e.currentTarget) onClose(); }}>
      {notesDialog}
      {podaniApi && <PodaniApi toast={toast} onClose={() => { setPodaniApi(false); obnovPlan(); }} />}
      {(tiskarna || tiskFaktur) && phone && <TiskTelefonuOkno onClose={() => { setTiskarna(false); setTiskFaktur(false); nactiTisk(); nactiInvNast(); }} />}
      {tiskarna && !phone && <TiskarnaStitku toast={toast} onClose={() => { setTiskarna(false); nactiTisk(); }} />}
      {tiskFaktur && !phone && <TiskFaktur toast={toast} onClose={() => { setTiskFaktur(false); nactiInvNast(); }} />}
      {dopravciOkno && <DopravciOkno toast={toast} onClose={() => { setDopravciOkno(false); nactiDopravy(); }} />}
      {sledovaniOkno && jeIos() && <ZasilkyTelefon onClose={() => { setSledovaniOkno(false); obnovSledovani(); }} />}
      {sledovaniOkno && !jeIos() && <SledovaniOkno toast={toast} onClose={() => { setSledovaniOkno(false); obnovSledovani(); obnovStavy(); }} />}
      {zasobnikOkno && (
        <ZasobnikOkno polozky={zasobnik} vybrane={pplCandidates} busy={!!stitekBusy}
          onOdeber={code => { void api.stitky.zeZasobniku([code]).then(setZasobnik); }}
          onVyprazdni={() => { void api.stitky.vyprazdni().then(setZasobnik); }}
          onTiskni={() => void tiskniZasobnik()}
          onPridatVybrane={() => void zpracujStitky(pplCandidates, 'zasobnik')}
          onTisknoutVybrane={() => void tiskniStitky(pplCandidates)}
          onClose={() => setZasobnikOkno(false)} />
      )}
      {podatDotaz && (
        <div className="overlay" onMouseDown={e => { if (e.target === e.currentTarget) setPodatDotaz(null); }}>
          <div className="modal pd-dotaz" role="dialog" aria-label="Zásilky ještě nejsou podané">
            <div className="modal-head">
              <span className="modal-title"><Icon name="truck" size={15} /> {podatDotaz.podat.length === 1 ? 'Zásilka ještě není podaná?' : `${podatDotaz.podat.length} zásilek ještě není podaných?`}</span>
              <span style={{ flex: 1 }} />
              <button className="icon-btn" onClick={() => setPodatDotaz(null)} aria-label="Zavřít"><Icon name="x" size={16} /></button>
            </div>
            <div className="modal-body">
              <p className="desc">Podle aplikace {podatDotaz.podat.length === 1 ? 'tahle objednávka ještě není podaná' : 'tyhle objednávky ještě nejsou podané'} u dopravce
                — štítek tedy zatím není. Podané mohly být jinak (v administraci dopravce, modulem e-shopu).</p>
              <div className="pd-seznam">
                {podatDotaz.podat.map(p => (
                  <span key={p.code} className="pd-polozka"><b>{p.code}</b> {p.dopravce === 'zasilkovna' ? 'Zásilkovna' : p.dopravce === 'ppl' ? 'PPL' : 'Balíkovna'}</span>
                ))}
              </div>
              <div className="pd-akce">
                <button className="btn ghost" onClick={() => setPodatDotaz(null)}>Zrušit</button>
                <span style={{ flex: 1 }} />
                <button className="btn ghost" onClick={() => void odpovedPodat('podano')}
                  data-tip="Zásilky už u dopravce jsou — štítky se jen stáhnou (bez API z administrace naučeným postupem)">
                  <Icon name="download" size={13} /> Už jsou podané — stáhnout štítky
                </button>
                <button className="btn primary" onClick={() => void odpovedPodat('podat')}
                  data-tip="Založí zásilky u dopravce (Zásilkovna, PPL s API rovnou; bez API přes administraci) a štítky stáhne">
                  <Icon name="send" size={13} /> Podat teď
                </button>
              </div>
            </div>
          </div>
        </div>
      )}
      {archAsk && (
        <ArchVolba arch={archAsk.arch} start={archAsk.start} pocet={archAsk.pocet} titulek={archAsk.titulek}
          onTisk={od => { const run = archAsk.run; setArchAsk(null); run(od); }}
          onClose={() => { const run = archAsk.run; setArchAsk(null); run(null); }} />
      )}
      {/* Na telefonu je vidět vždy jen jedna část — seznam, nebo rozepsaná objednávka */}
      <div className={`modal pk-modal pk-${size}`} data-pane={selected ? 'detail' : 'list'}
        data-scan={panelH ? 'on' : undefined}
        style={panelH ? { paddingTop: panelH } : undefined}>
        <div className="modal-head">
          <div className="modal-title"><Icon name="bag" size={16} /> Balení objednávek</div>
          <HelpButton topic="packing" />
          <span style={{ flex: 1 }} />
          {/*
            * Skenování je při balení to hlavní, co se dělá — ne jedna ikona
            * z řady. Načtení faktury otevírá objednávku a pípnutí kódu
            * odškrtává kus, takže se na tohle tlačítko sahá u každé krabice
            * několikrát. Proto je barevné a s popiskem, aby se trefilo
            * palcem napoprvé.
            */}
          {hasCamera && (
            <button className={`btn ${panelH ? 'ghost' : 'primary'} pk-scan`} onClick={toggleCamera}
              data-tip={panelH ? 'Zavřít čtečku' : 'Skenovat faktury a kódy produktů'}>
              <Icon name="camera" size={15} /> {panelH ? 'Zavřít' : 'Scan'}
            </button>
          )}
          <button className="icon-btn" disabled={loading} data-tip="Načíst znovu včetně stavů"
            onClick={() => load(days, true)}>
            <Icon name="refresh" size={15} className={loading ? 'spinning' : undefined} />
          </button>
          {/*
            Velikost okna. Při balení se kouká do seznamu i do položek a hodí
            se celá plocha; při nakouknutí mezi jinou prací zase malé okno.
            Ve vlastním okně to dělá systém, tam se nenabízí.
          */}
          {!phone && !okno && (
            <>
              <button className="icon-btn" data-tip={size === 'mini' ? 'Obnovit velikost' : 'Zmenšit'}
                onClick={() => setWindowSize(size === 'mini' ? 'normal' : 'mini')}>
                <Icon name={size === 'mini' ? 'expand' : 'minus'} size={15} />
              </button>
              <button className="icon-btn" data-tip={size === 'full' ? 'Obnovit velikost' : 'Na celou plochu'}
                onClick={() => setWindowSize(size === 'full' ? 'normal' : 'full')}>
                <Icon name={size === 'full' ? 'shrink' : 'expand'} size={15} />
              </button>
            </>
          )}
          {!okno && (
            <button className="icon-btn" onClick={onClose} data-tip="Zavřít"><Icon name="x" size={16} /></button>
          )}
        </div>

        {phone ? (
          <div className="pk-m-filtry">
            <div className="pk-m-hledat">
              <form className="pk-find" onSubmit={e => { e.preventDefault(); (document.activeElement as HTMLElement | null)?.blur(); void findByNumber(lookup, findAs); }}>
                <Icon name="search" size={15} />
                <input value={lookup} onChange={e => setLookup(e.target.value)} inputMode="numeric" enterKeyHint="search"
                  placeholder={findAs === 'invoice' ? 'Číslo faktury' : 'Číslo objednávky'}
                  aria-label={findAs === 'invoice' ? 'Najít podle čísla faktury' : 'Najít podle čísla objednávky'} />
                {looking ? <span className="spinner-inline" />
                  : lookup.trim() ? <button type="submit" className="pk-m-najit">Najít</button>
                    : <button type="button" className="pk-m-podle" onClick={() => setFindAs(findAs === 'invoice' ? 'code' : 'invoice')}
                        aria-label="Přepnout, podle čeho hledat">{findAs === 'invoice' ? 'faktura' : 'objednávka'}</button>}
              </form>
              <button className={`icon-btn pk-m-filtr ${country || !oldestFirst ? 'on' : ''}`} onClick={() => setFiltrPanel(true)} aria-label="Období, země a řazení">
                <Icon name="sliders" size={18} />
              </button>
            </div>
            <div className="pk-phases">
              {PHASES.filter(one => (counts[one.key] ?? 0) > 0 || shown.has(one.key)).map(one => (
                <button key={one.key} aria-pressed={shown.has(one.key)}
                  className={`pk-phase ${one.key} ${shown.has(one.key) ? 'on' : ''} ${skryta(one.key) ? 'off' : ''}`}
                  onClick={e => togglePhase(one.key, e.shiftKey)}>
                  <span className="pk-phase-dot" />{one.label}<b>{counts[one.key] ?? 0}</b>
                </button>
              ))}
            </div>
          </div>
        ) : (<>
        <div className="pk-filters">
          <div className="pk-seg">
            {WINDOWS.map(w => (
              <button key={w.days} className={`pk-seg-btn ${days === w.days ? 'on' : ''}`}
                onClick={() => setDays(w.days)}>{w.label}</button>
            ))}
          </div>
          {/*
            Fáze místo seznamu stavů. Stavů má e-shop dvacet, ale při balení
            rozhoduje jedna otázka — mám to teď zabalit? — a na tu stačí pět
            skupin. Číslo u každé je zároveň odpověď na „kolik toho ještě je".
            Klik fázi vybere (ukáže se jen ona), další klik přidá další,
            klik na vybranou ji zase vyjme. Nic vybraného = všechno.
          */}
          <div className={`pk-phases ${shown.size ? 'filtr' : ''}`}>
            {PHASES.filter(one => (counts[one.key] ?? 0) > 0 || shown.has(one.key)).map(one => (
              <button key={one.key} aria-pressed={shown.has(one.key)}
                className={`pk-phase ${one.key} ${shown.has(one.key) ? 'on' : ''} ${skryta(one.key) ? 'off' : ''}`}
                data-tip={`${one.hint} — ${shown.has(one.key)
                  ? 'klik ji z filtru vyjme'
                  : shown.size ? 'klik ji přidá k zobrazeným' : 'klik ukáže jen tuhle skupinu'} (Shift+klik: jen ona)`}
                onClick={e => togglePhase(one.key, e.shiftKey)}>
                <span className="pk-phase-dot" />
                {one.label}
                <b>{counts[one.key] ?? 0}</b>
              </button>
            ))}
            {shown.size > 0 && (
              <button className="pk-phase-vse" onClick={zrusFiltrFazi} data-tip="Zrušit filtr — ukázat všechny fáze">
                <Icon name="x" size={11} /> vše
              </button>
            )}
          </div>
          <button className="filter-chip" onClick={() => setOldestFirst(!oldestFirst)}
            data-tip="Nejstarší napřed je pořadí balení — co čeká nejdéle, jde z fronty první">
            <Icon name="sort" size={12} /> {oldestFirst ? 'nejstarší' : 'nejnovější'}
          </button>
          {/*
            Země. Nabízí se, jen když je co filtrovat — u e-shopu, kde jde
            všechno do Česka, by to byl chip navíc bez užitku.
          */}
          {countries.length > 1 && (
            <div className="pk-lands">
              {countries.map(([code, count]) => (
                <button key={code}
                  className={`filter-chip ${country === code ? 'on' : ''}`}
                  data-tip={`Jen objednávky do ${code === '??' ? 'neznámé země' : code}`}
                  onClick={() => setCountry(v => (v === code ? '' : code))}>
                  {flagOf(code)} {code} <b>{count}</b>
                </button>
              ))}
            </div>
          )}

        </div>

        {/*
          Druhý řádek: hledání a vývoz.

          Dřív to viselo v jednom řádku s filtry a podle toho, kolik bylo
          zrovna fází, se tlačítka přelévala jednou nahoru a jednou dolů —
          při práci se pak trefovalo naslepo. Teď má vývoz svůj řádek a je
          pokaždé na stejném místě.
        */}
        <div className="pk-filters pk-second">
          {/*
            Číslo z dokladu. Na počítači je to jediná cesta, jak objednávku
            najít — čtečka se chová jako klávesnice a kód sem spadne i s
            Enterem, takže výchozí je faktura. Přepínač je vedle proto, aby
            bylo pokaždé vidět, které z těch dvou čísel se zrovna hledá.
          */}
          <form className="pk-find" onSubmit={e => { e.preventDefault(); void findByNumber(lookup, findAs); }}>
            <Icon name="search" size={13} />
            <input value={lookup} onChange={e => setLookup(e.target.value)}
              inputMode="numeric"
              placeholder={findAs === 'invoice' ? 'číslo faktury' : 'číslo objednávky'}
              aria-label={findAs === 'invoice'
                ? 'Najít objednávku podle čísla faktury'
                : 'Najít objednávku podle čísla objednávky'} />
            <span className="pk-as">
              <button type="button" className={findAs === 'invoice' ? 'on' : ''}
                onClick={() => setFindAs('invoice')}
                data-tip="Číslo z faktury; objednávka se k němu dohledá ve feedu">faktura</button>
              <button type="button" className={findAs === 'code' ? 'on' : ''}
                onClick={() => setFindAs('code')}
                data-tip="Číslo objednávky opsané z e-shopu">objednávka</button>
            </span>
            {looking && <span className="spinner-inline" />}
          </form>
          {/*
            Vývoz a doklady drží pohromadě.

            Tlačítka byla rozsypaná mezi filtry a Zásilkovna se jako jediná
            lámala na druhý řádek — vypadalo to, že patří jinam než PPL kousek
            od ní. Teď je to jedna skupina: zalomí se celá, nebo žádná.
            Na telefonu se netiskne ani nepodává, tam by jen zabírala místo.
          */}
          {!phone && (
            <div className="pk-ship">
              {/*
                Tři akce nad tím, co je vybrané (bez výběru nad vším
                zobrazeným): Faktury, Odeslat a Štítky. Dopravci se už
                nevybírají tlačítkem — každá objednávka jde svému; šipka
                vedle tlačítka nabízí jen jednoho dopravce a další volby.
                (Patrik, 26. 12.: „sjednotit ta tlačítka… dropdown po
                dopravcích… to samé se štítky".)
              */}
              {/*
                Popisky (Patrik, 26. 12.: „popisy tlačítek lépe promysli, aby
                opravdu bylo jasné co dělají"): na tlačítku sloveso a co
                vznikne, v bublině celý postup krok za krokem, v nabídce
                pod šipkou jen jiné varianty téhož a nastavení.
              */}
              <span className="pk-ship-scope" data-tip={picked.size ? 'Tlačítka vpravo pracují jen se zaškrtnutými objednávkami' : 'Nic není zaškrtnuté — tlačítka vpravo pracují se všemi objednávkami v seznamu'}>
                {picked.size ? `Pro ${picked.size} vybraných:` : 'Pro všechny zobrazené:'}
              </span>
              <SplitMenu icon={invNaTiskarnu ? 'printer' : 'fileText'} busy={invoicing} className="pk-faktury"
                label={invoicing
                  ? (invDone ? `Faktury ${invDone.done}/${invDone.total}` : 'Faktury…')
                  : <>{invNaTiskarnu ? 'Vytisknout faktury' : 'Faktury do PDF'} <b>{withInvoice.length}</b></>}
                badge={!invoicing && invReady > 0 ? (invReady >= withInvoice.length
                  ? <Icon name="check" size={11} />
                  : <span className="pk-inv-ready">{invReady} staženo</span>) : null}
                disabled={withInvoice.length === 0} onClick={() => void grabInvoices()}
                tip={withInvoice.length === 0
                  ? 'K žádné z objednávek zatím není vystavená faktura'
                  : `${invNaTiskarnu
                    ? `Faktury ${withInvoice.length} objednávek spojí do jednoho PDF a pošle rovnou na tiskárnu ${invNast!.tiskarna}`
                      + `${invNast!.kopie > 1 ? ` (${invNast!.kopie}×)` : ''}${invNast!.oboustranne ? ', oboustranně' : ''} — bez dialogu.`
                    : `Faktury ${withInvoice.length} objednávek spojí do jednoho PDF a zeptá se, kam ho uložit. Rovnou na tiskárnu: šipka → Nastavení tisku faktur.`}`
                    + (invReady >= withInvoice.length ? ' Všechny jsou předem stažené — bude to hned.' : invReady ? ` Předem staženo ${invReady}, zbytek se stáhne z administrace.` : '')}
                menuTip="Faktury jinak, nastavení tisku faktur"
                items={[
                  { nadpis: 'Tentokrát jinak' },
                  invNaTiskarnu ? {
                    label: 'Jen uložit jako PDF', icon: 'download',
                    hint: 'Nevytiskne — zeptá se, kam PDF s fakturami uložit.',
                    disabled: !withInvoice.length, onClick: () => void grabInvoices('pdf')
                  } : invNast?.tiskarna ? {
                    label: `Vytisknout na ${invNast.tiskarna}`, icon: 'printer',
                    hint: 'Tentokrát rovnou na tiskárnu faktur, bez ukládání.',
                    disabled: !withInvoice.length, onClick: () => void grabInvoices('tiskarna')
                  } : null,
                  {
                    label: 'Zahodit stažené faktury', icon: 'refresh',
                    hint: 'Když se faktura v administraci opravila: předem stažené kopie se zahodí a příště se stáhnou znovu.',
                    onClick: () => {
                      api.invoices.forget([])
                        .then(out => {
                          setInvReady(0);
                          toast(out.removed > 0
                            ? `Zahozeno ${out.removed} stažených faktur — příště se stáhnou znovu.`
                            : 'Žádné stažené faktury nebyly.');
                        })
                        .catch(e => toast(e.message, 'error'));
                    }
                  },
                  { nadpis: 'Nastavení' },
                  {
                    label: 'Nastavení tisku faktur…', icon: 'settings',
                    hint: invNaTiskarnu
                      ? `Tiskne se na ${invNast!.tiskarna}. Jiná tiskárna, kopie, oboustranně.`
                      : 'Tiskárna faktur (jiná než pro štítky), kopie, oboustranně — nebo jen PDF.',
                    onClick: () => setTiskFaktur(true)
                  }
                ]} />

              {(() => {
                const dopravci = plan?.dopravci ?? [];
                const kOdeslani = dopravci.reduce((n, d) => n + d.kOdeslani.length, 0);
                const podane = dopravci.reduce((n, d) => n + d.podane.length, 0);
                const kodyDopravcu = dopravci.flatMap(d => d.kody);
                const vPameti = dopravci.reduce((n, d) => n + d.seStitkem.length, 0);
                const souhrn = dopravci.filter(d => d.kOdeslani.length)
                  .map(d => `${d.nazev} ${d.kOdeslani.length} ${d.zpusob === 'api' ? 'přes API' : d.zpusob === 'nelze' ? '(nejde)' : 'v administraci'}`).join(', ');
                const doZasobniku = tiskNast?.poStazeni === 'zasobnik';
                const kamStitky = doZasobniku ? 'odloží do zásobníku' : 'hned vytiskne';
                return <>
                  <SplitMenu tone="accent" icon="truck" busy={!!odesilam} className="pk-podat"
                    label={odesilam ? `Podání: ${odesilam}` : <>Podat zásilky <b>{kOdeslani}</b></>}
                    disabled={!kOdeslani} onClick={() => void odeslat()}
                    tip={kOdeslani
                      ? `Založí zásilky u dopravců, každou u toho, kdo ji veze — ${souhrn} — a jejich štítky ${kamStitky}.`
                        + `${podane ? ` ${uzPodane(podane)}.` : ''}`
                      : podane ? `Všechny už jsou podané (${podane}) — štítky vytiskneš vedle.` : 'Ve výběru není co podat'}
                    menuTip="Podat jen u jednoho dopravce, štítky jinam, dopravci"
                    items={[
                      { nadpis: 'Podat jen u jednoho dopravce' },
                      ...(dopravci.length ? dopravci.map(d => ({
                        label: `${d.nazev} — ${d.kOdeslani.length}`,
                        icon: d.zpusob === 'api' ? 'zap' : d.zpusob === 'nelze' ? 'ban' : 'globe',
                        hint: d.zpusob === 'nelze' ? d.duvod
                          : `${d.duvod}${d.podane.length ? ` · ${uzPodane(d.podane.length)}` : ''}`,
                        disabled: !d.kOdeslani.length || d.zpusob === 'nelze',
                        onClick: () => void odeslat({ jen: [d.id] })
                      })) : [{ label: 'Ve výběru nejsou zásilky', disabled: true, onClick: () => {} }]),
                      { nadpis: 'Tentokrát jinak' },
                      doZasobniku ? {
                        label: `Podat, štítky hned vytisknout — ${kOdeslani}`, icon: 'printer',
                        hint: 'Štítky tentokrát nepůjdou do zásobníku, ale rovnou na tiskárnu.',
                        disabled: !kOdeslani, onClick: () => void odeslat({ rezim: 'tisk' })
                      } : {
                        label: `Podat, štítky do zásobníku — ${kOdeslani}`, icon: 'layers',
                        hint: 'Zásilky se založí, štítky počkají v zásobníku na společný tisk (třeba celý arch).',
                        disabled: !kOdeslani, onClick: () => void odeslat({ rezim: 'zasobnik' })
                      },
                      { nadpis: 'Dopravci' },
                      plan?.bezDopravce.length ? {
                        label: `${plan.bezDopravce.length}× bez dopravce — přiřadit…`, icon: 'alert',
                        hint: 'U těchto objednávek aplikace nepozná, kdo je veze, a nepodá je. Přiřaď jejich druh dopravy dopravci.',
                        onClick: () => setDopravciOkno(true)
                      } : null,
                      {
                        label: 'Kdo veze který druh dopravy…', icon: 'truck',
                        hint: neznamychDoprav ? nepoznanych(neznamychDoprav) : 'Který druh dopravy z e-shopu veze Zásilkovna, PPL nebo Balíkovna.',
                        onClick: () => setDopravciOkno(true)
                      }
                    ]} />

                  <SplitMenu icon="barcode" busy={stitekBusy === '*'} className="pk-stitky"
                    label={<>Vytisknout štítky <b>{kodyDopravcu.length}</b></>}
                    disabled={!kodyDopravcu.length} onClick={() => void tiskniStitky(kodyDopravcu)}
                    badge={zasobnik.length ? <span className="pk-zasobnik-n" data-tip={`V zásobníku čeká ${zasobnik.length} štítků`}>{zasobnik.length}</span> : null}
                    tip={kodyDopravcu.length
                      ? `Vytiskne štítky už podaných zásilek — ${tvar(vPameti, 'uložený', 'uložené', 'uložených')} hned, ostatní stáhne od dopravce. Nepodané nejdřív nabídne podat. `
                        + (tiskRovnou ? 'Jde na tiskárnu štítků.' : 'Tiskárna štítků není nastavená — uloží se PDF.')
                      : 'Ve výběru nejsou zásilky'}
                    menuTip="Štítky jednoho dopravce, zásobník, tiskárna štítků"
                    items={[
                      { nadpis: 'Jen jednoho dopravce' },
                      ...dopravci.map(d => ({
                        label: `${d.nazev} — ${d.kody.length}`, icon: 'printer',
                        hint: `${tvar(d.seStitkem.length, 'uložený', 'uložené', 'uložených')}${d.kody.length > d.seStitkem.length ? `, ${d.kody.length - d.seStitkem.length} se stáhne` : ''}`,
                        disabled: !d.kody.length, onClick: () => void tiskniStitky(d.kody)
                      })),
                      { nadpis: `Zásobník${zasobnik.length ? ` — čeká ${zasobnik.length}` : ''}` },
                      {
                        label: `Odložit do zásobníku — ${kodyDopravcu.length}`, icon: 'plus',
                        hint: 'Štítky stáhne, ale nevytiskne — počkají a vytiskneš je později najednou (třeba celý arch).',
                        disabled: !kodyDopravcu.length, onClick: () => void zpracujStitky(kodyDopravcu, 'zasobnik')
                      },
                      {
                        label: `Vytisknout zásobník — ${zasobnik.length}`, icon: 'layers',
                        hint: 'Všechny odložené štítky jedním tiskem (na načatý arch za sebou).',
                        disabled: !zasobnik.length, onClick: () => void tiskniZasobnik()
                      },
                      { label: 'Co je v zásobníku…', icon: 'layers', hint: 'Seznam odložených štítků — odebrat jednotlivé, vyprázdnit.', onClick: () => setZasobnikOkno(true) },
                      { nadpis: 'Nastavení' },
                      {
                        label: 'Tiskárna štítků…', icon: 'settings',
                        hint: tiskRovnou ? 'Štítky jdou rovnou na tiskárnu — formáty, arch A4, zkušební štítek.' : 'Tiskárna není nastavená — štítky se ukládají jako PDF.',
                        onClick: () => setTiskarna(true)
                      },
                      { label: 'Otevřít štítky v administraci PPL', icon: 'globe', hint: 'Seznam zásilek přímo na webu PPL (mimo aplikaci).', onClick: () => { void api.ppl.openLabels(); } }
                    ]} />
                </>;
              })()}

              {/* Sledování: sledovací čísla, kde zásilky jsou, čísla do Upgates */}
              <button className={`filter-chip ${sledovani?.problem ? 'pk-sled-problem' : ''}`} onClick={() => setSledovaniOkno(true)}
                data-tip={sledovani
                  ? `Kde jsou podané zásilky: ${sledovani.naCeste} na cestě · ${sledovani.kVyzvednuti} k vyzvednutí · ${sledovani.doruceno} doručeno`
                    + `${sledovani.problem ? ` · ${sledovani.problem} s problémem` : ''}${sledovani.doUpgates ? ` · ${sledovani.doUpgates} sledovacích čísel chybí v Upgates` : ''}`
                  : 'Kde jsou podané zásilky, doručení a sledovací čísla do Upgates'}>
                <Icon name="package" size={12} /> Sledování
                {sledovani?.problem ? <span className="pk-sled-n problem">{sledovani.problem}</span> : null}
                {sledovani?.doUpgates ? <span className="pk-sled-n">{sledovani.doUpgates}</span> : null}
              </button>

              {/* Nastavení balení: tiskárny a dopravci (u nepoznané dopravy svítí číslo) */}
              <DropMenu className={`filter-chip pk-nast ${neznamychDoprav ? 'pk-dopravci-pozor' : ''} ${tiskRovnou ? 'pk-tisk-ok' : ''}`} icon="settings" align="right"
                title="Nastavení balení: tiskárna štítků, tisk faktur, dopravci"
                label={neznamychDoprav ? <span className="pk-dopravci-n">{neznamychDoprav}</span> : ''}
                items={[
                  {
                    label: 'Tiskárna štítků', icon: 'printer',
                    hint: tiskRovnou ? 'Štítky jdou rovnou na tiskárnu — formáty, arch A4, zkušební štítek.' : 'Zatím nenastavená — štítky se ukládají jako PDF.',
                    onClick: () => setTiskarna(true)
                  },
                  {
                    label: 'Tisk faktur', icon: 'fileText',
                    hint: invNaTiskarnu ? `Faktury jdou rovnou na ${invNast!.tiskarna}.` : 'Zatím do PDF — nastav tiskárnu faktur (jinou než pro štítky).',
                    onClick: () => setTiskFaktur(true)
                  },
                  {
                    label: 'Dopravci', icon: 'truck',
                    hint: neznamychDoprav ? nepoznanych(neznamychDoprav) : 'Který druh dopravy z e-shopu veze Zásilkovna, PPL nebo Balíkovna.',
                    onClick: () => setDopravciOkno(true)
                  },
                  legendaSkryta ? {
                    label: 'Ukázat legendu ikonek', icon: 'help',
                    hint: 'Nad seznamem: co znamenají ikonky faktura · podáno · štítek · číslo v e-shopu a jejich barvy.',
                    onClick: () => { setLegendaSkryta(false); localStorage.removeItem('packingLegendaSkryta'); }
                  } : null
                ]} />
            </div>
          )}
          <span style={{ flex: 1 }} />
          <span className="pk-count">
            {loading && progress
              ? `Načítám ${progress.done}/${progress.total}…`
              : <>
                  {picked.size > 0
                    ? <>
                        <b>{picked.size} vybráno</b>
                        {' · '}
                        <button className="pk-clear" onClick={() => setPicked(new Set())}>zrušit výběr</button>
                      </>
                    : <>
                        <b>{counts.todo ?? 0} k zabalení</b>
                        {orders.length > (counts.todo ?? 0) && <> · {orders.length} za období</>}
                      </>}
                  {loadedAt && <span className="pk-fresh"> · stav {relTime(new Date(loadedAt).toISOString())}</span>}
                </>}
          </span>

        </div>
        </>)}

        <div className="pk-body">
          <div className="pk-list">
            {!phone && !legendaSkryta && orders.length > 0 && (
              <LegendaStavu onSkryt={() => { setLegendaSkryta(true); localStorage.setItem('packingLegendaSkryta', '1'); }} />
            )}
            {loading && orders.length === 0 && (
              <div className="pk-empty"><span className="spinner-inline" /> Procházím objednávky…</div>
            )}
            {!loading && visible.length === 0 && (
              <div className="pk-empty">
                <Icon name="check" size={26} />
                <div>{shown.size > 0 ? 'Nic k zobrazení' : 'Nic k balení'}</div>
                <div className="pk-empty-sub">
                  {shown.size > 0
                    ? 'Ve vybraných fázích nic není — přidej další dlaždici nahoře, nebo zruš filtr (vše).'
                    : 'Ve zvoleném období není žádná objednávka.'}
                </div>
              </div>
            )}
            {byDay.map(group => (
              <div className="pk-day" key={group.day}>
                {/*
                  Datum jednou pro celou skupinu. U měsíčního okna je v seznamu
                  i dvě stě objednávek a „před 12 dny" u každého řádku se nedá
                  číst; hlavička řekne totéž jednou.
                */}
                <div className="pk-day-head">
                  {/* Celý den jedním kliknutím — u tisku faktur za den je to ten nejčastější výběr */}
                  <input type="checkbox" className="pk-pick"
                    checked={group.rows.every(one => picked.has(one.messageId))}
                    onChange={() => toggleDay(group.rows)}
                    aria-label={`Vybrat objednávky z ${group.day}`} />
                  <span>{group.day}</span>
                  <span className="pk-day-count">{group.rows.length}</span>
                </div>
                {group.rows.map(o => {
                  const items = o.card.items;
                  const packedCount = packedPieces(o);
                  const many = items.some(i => (i.qty || 1) > 1);
                  const status = o.shop?.status ?? o.card.tracking?.status ?? o.card.live?.status ?? null;
                  const phase = phases.get(o.messageId) ?? 'todo';
                  const cod = isCod(o);
                  const kod = o.card.orderNumber ?? '';
                  const st = stavy[kod];
                  const k = stavKarty(phase, st, { hotovo: packedCount, celkem: totalPieces(items) }, status);
                  /* Dole vpravo: u práce (zabalit, zaplatit) položky, u odeslaných kde zásilka je */
                  const sledRadek = phase === 'todo' || phase === 'unpaid' || phase === 'canceled' ? '' : radekSledovani(st);
                  const otevreno = sledOtevreno === o.messageId;
                  return (
                    /*
                     * Karta objednávky (Patrik, 26. 12.: „přeskládej, ať je
                     * přehledná a jde na první pohled vidět stav, zda je
                     * doručena… zakomponuj aktuální informaci ze sledování").
                     *
                     * Čte se shora dolů jako otázky při balení: KDO a CO
                     * (číslo, stav vpravo), KOMU (jméno, kdy přišla), JAK
                     * (země, dopravce, dobírka) a KDE TO JE (čtyři kroky
                     * a buď položky k zabalení, nebo poslední hláška dopravce,
                     * která se kliknutím rozbalí).
                     */
                    <div key={o.messageId} role="button" tabIndex={0}
                      className={`pk-row ${phase} t-${k.ton} ${o.messageId === selected ? 'active' : ''} ${o.done ? 'done' : ''} ${picked.has(o.messageId) ? 'picked' : ''}`}
                      onClick={() => setSelected(o.messageId)}
                      onKeyDown={e => { if (e.target === e.currentTarget && (e.key === 'Enter' || e.key === ' ')) setSelected(o.messageId); }}>
                      {/*
                        Zaškrtávátko je uvnitř řádku, ale klik na něj řádek
                        neotevírá — jinak by se při vybírání pořád
                        přepínala rozepsaná objednávka.
                      */}
                      <input type="checkbox" className="pk-pick"
                        checked={picked.has(o.messageId)}
                        onClick={e => e.stopPropagation()}
                        onChange={() => togglePick(o.messageId)}
                        aria-label={`Vybrat objednávku ${numbers(o).main}`} />
                      <div className="pk-row-body">
                        <div className="pk-row-top">
                          <span className="pk-row-num">{numbers(o).main}</span>
                          {numbers(o).sub && <span className="pk-row-code">obj. {numbers(o).sub}</span>}
                          <span className="pk-row-flex" />
                          <span className={`pk-pill ${k.ton}`} data-tip={k.tip}>
                            <Icon name={k.ikona} size={11} /> {k.text}
                          </span>
                        </div>
                        <div className="pk-row-line">
                          <span className="pk-row-name">{customerName(o)}</span>
                          <span className="pk-row-age" data-tip={`Objednáno ${new Date(o.date).toLocaleString('cs-CZ')}`}>{relTime(o.date)}</span>
                        </div>
                        {/*
                          Doprava a platba. Podle dopravce se vybírá štítek
                          a krabice; dobírka je to jediné, na co se při
                          balení nesmí zapomenout — proto je zvýrazněná.
                          Země jen u zahraničí (jiný štítek, jiná doba).
                        */}
                        <div className="pk-row-ship">
                          {countryOf(o) && countryOf(o) !== 'CZ' && (
                            <span className="pk-row-land" data-tip={`Doručení do ${countryOf(o)}`}>
                              {flagOf(countryOf(o))} {countryOf(o)}
                            </span>
                          )}
                          {o.card.shipmentName && (
                            <span className="pk-row-carrier" data-tip={o.card.shipmentName}><Icon name="truck" size={11} /> {o.card.shipmentName}</span>
                          )}
                          {cod
                            ? <span className="pk-row-cod" data-tip="Dobírka — peníze vybírá dopravce">dobírka {o.card.total ?? ''}</span>
                            : o.card.paymentName && <span className="pk-row-pay">{o.card.paymentName}</span>}
                        </div>
                        <div className="pk-row-bot">
                          <BaleniStavIkony stav={st} />
                          {sledRadek && !phone
                            ? <button type="button" className={`pk-row-sled ${otevreno ? 'on' : ''} ${st?.sledovani?.faze ?? ''}`}
                                aria-expanded={otevreno}
                                data-tip={otevreno ? 'Skrýt sledování' : `${sledRadek} — klikni pro podrobnosti, „Zjistit teď" a odkaz na dopravce`}
                                onClick={e => { e.stopPropagation(); setSledOtevreno(otevreno ? null : o.messageId); }}>
                                <span className="pk-row-sled-text">{sledRadek}</span>
                                <Icon name={otevreno ? 'chevUp' : 'chevDown'} size={11} />
                              </button>
                            : <span className="pk-row-kusy">
                                <span>{items.length} pol. · {totalPieces(items)} ks</span>
                                {many && <span className="pk-row-many" data-tip="Obsahuje více kusů jedné položky">víc kusů</span>}
                              </span>}
                        </div>
                        {otevreno && !phone && (
                          <SledovaniInfo code={kod} stav={st} toast={toast}
                            onZmena={obnovStavy} onOtevritSledovani={() => setSledovaniOkno(true)} />
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            ))}
          </div>

          <div className="pk-detail">
            {!current && <div className="pk-empty">Vyber objednávku ze seznamu</div>}
            {current && (
              <>
                <div className="pk-head">
                  <button className="m-only m-back" onClick={() => setSelected(null)}
                    aria-label="Zpět na seznam objednávek">
                    <Icon name="chevLeft" size={20} />
                  </button>
                  <div>
                    <div className="pk-head-num">
                      {numbers(current).main}
                      {numbers(current).sub && (
                        <span className="pk-head-code" data-tip="Číslo objednávky v e-shopu">
                          obj. {numbers(current).sub}
                        </span>
                      )}
                    </div>
                    <div className="pk-head-name">{customerName(current)}</div>
                  </div>
                  <span style={{ flex: 1 }} />
                  {phone && hasCamera && (
                    <button className="icon-btn pk-m-scan" onClick={toggleCamera} aria-label={panelH ? 'Zavřít čtečku' : 'Skenovat kódy'}>
                      <Icon name={panelH ? 'x' : 'camera'} size={19} />
                    </button>
                  )}
                  {current.card.orderNumber && !phone && (() => {
                    const code = current.card.orderNumber;
                    const st = stitkyObj[code];
                    return (
                      <span className="pk-stitek-skupina">
                        <button className={`btn ghost pk-stitek ${st ? 'ma' : ''}`} disabled={!!stitekBusy}
                          onClick={() => void tiskniStitek(code)}
                          data-tip={st
                            ? `Štítek ${st.cislo ? `${st.cislo} ` : ''}je uložený${st.vytisknuto ? `, naposled vytištěný ${relTime(st.vytisknuto)}` : ''} — vytisknout znovu`
                            : 'Stáhne štítek (i u už podané zásilky) a vytiskne ho'}>
                          {stitekBusy === code ? <span className="spinner-inline" /> : <Icon name="printer" size={14} />}
                          {st ? (st.vytisknuto ? 'Štítek znovu' : 'Tisk štítku') : 'Štítek'}
                        </button>
                        <button className={`btn ghost pk-do-zasobniku ${vZasobniku.has(code) ? 'je' : ''}`} disabled={!!stitekBusy || vZasobniku.has(code)}
                          onClick={() => void zpracujStitky([code], 'zasobnik')}
                          aria-label="Do zásobníku"
                          data-tip={vZasobniku.has(code) ? 'Štítek už je v zásobníku' : 'Stáhnout štítek do zásobníku — vytiskne se později s ostatními'}>
                          <Icon name={vZasobniku.has(code) ? 'check' : 'layers'} size={14} />
                        </button>
                      </span>
                    );
                  })()}
                  <div className="pk-head-right">
                    {/* Počítá se v kusech: u „3 ks" je odškrtnutá položka pořád jen třetina práce */}
                    <div className="pk-head-count">
                      {packedPieces(current)}{' / '}{totalPieces(current.card.items)} ks
                    </div>
                    <div className="pk-bar">
                      <span style={{ width: `${(packedPieces(current) / Math.max(1, totalPieces(current.card.items))) * 100}%` }} />
                    </div>
                  </div>
                </div>

                {/*
                  Starší objednávka. Načtená faktura může být i půl roku stará
                  a z potvrzovacího mailu to nepoznat — proto se stav bere
                  z feedu e-shopu a u konečného (doručeno, storno) se řekne
                  nahlas, že se tohle nejspíš balit nemá.
                */}
                {current.shop?.final && (
                  <div className="pk-old">
                    <Icon name="alert" size={15} />
                    <div>
                      <b>Starší objednávka — {current.shop.status}</b>
                      <div className="pk-old-sub">
                        {current.shop.at && `stav z ${dayOf(current.shop.at)} · `}
                        objednávka {current.shop.code}
                        {current.shop.invoice && ` · faktura ${current.shop.invoice}`}
                      </div>
                    </div>
                  </div>
                )}

                {/*
                  Upozornění na kusy navíc. Při balení je nejdražší chyba
                  poslat jeden kus místo tří — hláška proto sedí nad seznamem,
                  ne dole v rohu, a u chybějících kusů je červená.
                */}
                {note && (
                  <div className={`pk-note ${note.ok ? '' : 'warn'}`} onClick={() => setNote(null)}>
                    <Icon name={note.ok ? 'check' : 'alert'} size={14} />
                    <span>{note.text}</span>
                  </div>
                )}

                {/*
                  Poznámka zákazníka. Při balení je to jedna z mála věcí,
                  kvůli které se objednávka dělá jinak („pošlete až po 20.",
                  „přidejte dárkové balení") — a v potvrzovacím e-mailu není,
                  takže se dotahuje z feedu.

                  Stojí **nad položkami**, ne dole mezi adresou a dopravou.
                  Tam ji na telefonu nebylo vidět vůbec: s otevřeným
                  hledáčkem se spodní panely schovávají, aby zbylo místo na
                  seznam, a poznámka se schovala s nimi. Přečíst se přitom
                  musí dřív, než se začne balit.
                */}
                {current.card.note && (
                  <div className="pk-cnote">
                    <Icon name="pen" size={14} />
                    <div>
                      <b>Poznámka zákazníka</b>
                      <p>{current.card.note}</p>
                    </div>
                  </div>
                )}

                <div className="pk-scroll">
                  <div className="pk-items">
                    {current.card.items.map((it, i) => (
                      <PackItem key={`${it.code ?? it.title}-${i}`} item={it} index={i}
                        count={countOf(current, i)}
                        onAdd={() => addPiece(current.messageId, i)}
                        onReset={() => resetPiece(current.messageId, i)}
                        flash={flash?.id === current.messageId && flash.index === i}
                        onZoom={setZoom} />
                    ))}
                  </div>

                  <div className="pk-panels">
                    <div className="pk-panel">
                      <div className="pk-panel-head"><Icon name="pin" size={12} /> Doručovací adresa</div>
                      {(() => {
                        const a = current.card.shipping ?? current.card.billing;
                        if (!a || a.lines.length === 0) {
                          return (
                            <div className="pk-dim">
                              {current.source === 'feed'
                                ? 've feedu není — otevři e-mail k objednávce'
                                : 'neuvedena'}
                            </div>
                          );
                        }
                        return (
                          <div className="pk-addr">
                            <b>{a.name}</b>
                            {a.company && <div className="pk-addr-company">{a.company}</div>}
                            {a.lines.map((l, i) => <div key={i}>{l}</div>)}
                            {a.country && <div className="pk-dim">{a.country}</div>}
                          </div>
                        );
                      })()}
                      <button className="oc-btn" onClick={copyAddress} style={{ marginTop: 8 }}>
                        <Icon name={copied ? 'check' : 'copy'} size={12} /> {copied ? 'Zkopírováno' : 'Kopírovat adresu'}
                      </button>
                    </div>

                    <div className="pk-panel">
                      <div className="pk-panel-head"><Icon name="truck" size={12} /> Doprava a kontakt</div>
                      <div className="pk-kv"><span>Doprava</span><b>{current.card.shipmentName ?? '—'}</b></div>
                      <div className="pk-kv"><span>Platba</span><b>{current.card.paymentName ?? '—'}</b></div>
                      <div className="pk-kv"><span>Celkem</span><b>{current.card.total ?? '—'}</b></div>
                      {current.card.customerEmail && (
                        <div className="pk-kv"><span>E-mail</span><b>{current.card.customerEmail}</b></div>
                      )}
                      {current.card.customerPhone ? (
                        <div className="pk-kv"><span>Telefon</span><b>{current.card.customerPhone}</b></div>
                      ) : (
                        // Při balení je telefon to jediné, čím se dá vyřešit
                        // nejasná adresa na místě — když ho potvrzovací mail
                        // nemá, dohledá se ve feedu objednávek
                        <div className="pk-kv">
                          <span>Telefon</span>
                          <b><CallContact email={current.card.customerEmail}
                            orderCode={current.card.orderNumber} compact /></b>
                        </div>
                      )}
                      {current.card.tracking?.trackingCode && (!stavy[current.card.orderNumber ?? '']) && (
                        <div className="pk-kv"><span>Zásilka</span><b>{current.card.tracking.trackingCode}</b></div>
                      )}
                      {/* Sledování zásilky i v detailu (26. 12.): kde je, Zjistit teď, u dopravce, zápis do e-shopu */}
                      {(() => {
                        const st = stavy[current.card.orderNumber ?? ''];
                        if (!st || (!st.podano && !st.sledovani && !st.cislo)) return null;
                        return (
                          <div className="pk-sled-detail">
                            <div className="pk-kv"><span>Sledování</span><b /></div>
                            <SledovaniInfo code={current.card.orderNumber ?? ''} stav={st} toast={toast}
                              onZmena={obnovStavy} onOtevritSledovani={() => setSledovaniOkno(true)} />
                          </div>
                        );
                      })()}
                      {/* Odkud zákazník přišel (Reklamy → Objednávky) — jen pro přehled, balení to nemění */}
                      <ZdrojObjednavky code={current.card.orderNumber} market={current.card.lang} podrobne />
                    </div>
                  </div>
                </div>

                {phone ? (
                  <div className="pk-m-akce">
                    {!!current.card.orderNumber && (
                      <div className="pk-m-rada">
                        <button disabled={invoicing || stavy[current.card.orderNumber]?.faktura === 'zadna'}
                          onClick={() => void grabInvoices(undefined, [current.card.orderNumber!])}>
                          {invoicing ? <span className="spinner-inline" /> : <Icon name="fileText" size={18} />}Faktura
                        </button>
                        {stavy[current.card.orderNumber]?.bezDopravce !== 'nepodava' && (
                          <button disabled={!!odesilam || !!stavy[current.card.orderNumber]?.podano} onClick={() => void odeslat({ kody: [current.card.orderNumber!] })}>
                            {odesilam ? <span className="spinner-inline" /> : <Icon name={stavy[current.card.orderNumber]?.podano ? 'check' : 'truck'} size={18} />}
                            {stavy[current.card.orderNumber]?.podano ? 'Podáno' : 'Podat'}
                          </button>
                        )}
                        <button disabled={!!stitekBusy} onClick={() => void tiskniStitek(current.card.orderNumber!)}>
                          {stitekBusy === current.card.orderNumber ? <span className="spinner-inline" /> : <Icon name="printer" size={18} />}
                          {stitkyObj[current.card.orderNumber]?.vytisknuto ? 'Štítek znovu' : 'Štítek'}
                        </button>
                        <button onClick={() => void openMail(current)}><Icon name="mail" size={18} />E-mail</button>
                        <button onClick={() => setVicPanel(true)}><Icon name="dots" size={18} />Více</button>
                      </div>
                    )}
                    {current.done
                      ? <button className="btn ghost" onClick={() => markDone(current.messageId, false)}>
                          <Icon name="check" size={16} /> Zabaleno — vrátit zpět
                        </button>
                      : <button className={`btn primary ${allPacked ? '' : 'pk-btn-wait'}`} onClick={() => markDone(current.messageId, true)}>
                          <Icon name="check" size={16} /> {allPacked ? 'Zabaleno' : `Zabaleno (zbývá ${totalPieces(current.card.items) - packedPieces(current)} ks)`}
                        </button>}
                  </div>
                ) : (
                <div className="pk-foot">
                  {/*
                    Objednávka ze seznamu je z feedu, takže k ní číslo zprávy
                    nemáme — dohledá se až tady. Pro celý seznam předem by to
                    znamenalo průchod schránkou u každé objednávky.
                  */}
                  <button className="oc-btn" onClick={() => void openMail(current)}>
                    <Icon name="mail" size={12} /> Otevřít e-mail
                  </button>
                  {current.card.historyUrl && (
                    <button className="oc-btn" onClick={() => api.shell.openUrl(current.card.historyUrl!)}>
                      <Icon name="fileText" size={12} /> Detail v e-shopu
                    </button>
                  )}
                  {current.card.adminUrl && (
                    <button className="oc-btn" onClick={() => api.shell.openUrl(current.card.adminUrl!)}>
                      <Icon name="settings" size={12} /> Administrace
                    </button>
                  )}
                  {(current.packed.length > 0 || current.done) && (
                    <button className="oc-btn" onClick={() => resetOrder(current.messageId)}>
                      <Icon name="eraser" size={12} /> Vynulovat
                    </button>
                  )}
                  <span style={{ flex: 1 }} />
                  {current.done
                    ? <button className="btn ghost" onClick={() => markDone(current.messageId, false)}>
                        <Icon name="check" size={13} /> Zabaleno — vrátit zpět
                      </button>
                    : <button className={`btn primary ${allPacked ? '' : 'pk-btn-wait'}`}
                        onClick={() => markDone(current.messageId, true)}>
                        <Icon name="check" size={13} /> {allPacked
                          ? 'Zabaleno'
                          : `Zabaleno (zbývá ${totalPieces(current.card.items) - packedPieces(current)} ks)`}
                      </button>}
                </div>
                )}
              </>
            )}
          </div>
        </div>

        {/* Telefon: co udělat se zaškrtnutými objednávkami */}
        {phone && !selected && picked.size > 0 && (() => {
          const dopravci = plan?.dopravci ?? [];
          const kodyDopravcu = dopravci.flatMap(d => d.kody);
          const kOdeslani = dopravci.filter(d => d.zpusob !== 'nelze').reduce((n, d) => n + d.kOdeslani.length, 0);
          return (
            <div className="pk-m-akce">
              <div className="pk-m-vyber">
                <b>Vybráno {picked.size}</b>
                <button onClick={() => setPicked(new Set())}>Zrušit výběr</button>
              </div>
              <div className="pk-m-rada">
                <button disabled={invoicing || !withInvoice.length} onClick={() => void grabInvoices()}>
                  {invoicing ? <span className="spinner-inline" /> : <Icon name="fileText" size={18} />}
                  {invoicing && invDone ? `${invDone.done}/${invDone.total}` : `Faktury ${withInvoice.length}`}
                </button>
                <button disabled={!!stitekBusy || !kodyDopravcu.length} onClick={() => void tiskniStitky(kodyDopravcu)}>
                  {stitekBusy ? <span className="spinner-inline" /> : <Icon name="printer" size={18} />}Štítky {kodyDopravcu.length}
                </button>
                <button disabled={!!odesilam || !kOdeslani} onClick={() => void odeslat()}>
                  {odesilam ? <span className="spinner-inline" /> : <Icon name="truck" size={18} />}Podat {kOdeslani}
                </button>
                <button onClick={() => setVicPanel(true)}><Icon name="dots" size={18} />Více</button>
              </div>
            </div>
          );
        })()}
        {filtrPanel && (
          <Sheet title="Zobrazení a tisk" onClose={() => setFiltrPanel(false)}>
            <div className="ns-nadpis">Období</div>
            <div className="pk-seg">
              {WINDOWS.map(w => <button key={w.days} className={`pk-seg-btn ${days === w.days ? 'on' : ''}`} onClick={() => setDays(w.days)}>{w.label}</button>)}
            </div>
            <div className="ns-nadpis">Pořadí</div>
            <div className="pk-seg">
              <button className={`pk-seg-btn ${oldestFirst ? 'on' : ''}`} onClick={() => setOldestFirst(true)}>Nejstarší první</button>
              <button className={`pk-seg-btn ${oldestFirst ? '' : 'on'}`} onClick={() => setOldestFirst(false)}>Nejnovější první</button>
            </div>
            {countries.length > 1 && (
              <>
                <div className="ns-nadpis">Země doručení</div>
                <div className="pk-lands">
                  <button className={`filter-chip ${country ? '' : 'on'}`} onClick={() => setCountry('')}>Všechny</button>
                  {countries.map(([code, count]) => (
                    <button key={code} className={`filter-chip ${country === code ? 'on' : ''}`} onClick={() => setCountry(v => (v === code ? '' : code))}>
                      {flagOf(code)} {code} <b>{count}</b>
                    </button>
                  ))}
                </div>
              </>
            )}
            <div className="ns-nadpis">Tisk a zásilky</div>
            <SheetActions onDone={() => setFiltrPanel(false)} actions={[
              { icon: 'printer', label: 'Nastavení tisku', onClick: () => setTiskarna(true) },
              { icon: 'layers', label: `Zásobník štítků${zasobnik.length ? ` (${zasobnik.length})` : ''}`, onClick: () => setZasobnikOkno(true) },
              { icon: 'send', label: 'Podání přes API', onClick: () => setPodaniApi(true) },
              { icon: 'truck', label: `Dopravci${neznamychDoprav ? ` — ${neznamychDoprav} nepřiřazených` : ''}`, onClick: () => setDopravciOkno(true) },
              { icon: 'package', label: `Sledování zásilek${sledovani?.problem ? ` — ${sledovani.problem} s problémem` : ''}`, onClick: () => setSledovaniOkno(true) },
              { icon: 'refresh', label: 'Načíst objednávky znovu', onClick: () => { void load(days, true); } }
            ]} />
          </Sheet>
        )}
        {vicPanel && (
          <Sheet title={current && selected ? `Objednávka ${numbers(current).main}` : `Vybráno ${picked.size}`} onClose={() => setVicPanel(false)}>
            <SheetActions onDone={() => setVicPanel(false)} actions={current && selected ? [
              { icon: 'download', label: 'Faktura jako PDF', onClick: () => void grabInvoices('pdf', [current.card.orderNumber ?? ''].filter(Boolean)) },
              { icon: 'layers', label: vZasobniku.has(current.card.orderNumber ?? '') ? 'Štítek už je v zásobníku' : 'Štítek do zásobníku', onClick: () => { if (!vZasobniku.has(current.card.orderNumber ?? '')) void zpracujStitky([current.card.orderNumber ?? ''], 'zasobnik'); } },
              ...(current.card.historyUrl ? [{ icon: 'fileText', label: 'Detail v e-shopu', onClick: () => { void api.shell.openUrl(current.card.historyUrl!); } }] : []),
              ...(current.card.adminUrl ? [{ icon: 'settings', label: 'Administrace', onClick: () => { void api.shell.openUrl(current.card.adminUrl!); } }] : []),
              ...(current.packed.length > 0 || current.done ? [{ icon: 'eraser', label: 'Vynulovat odškrtání', onClick: () => resetOrder(current.messageId) }] : [])
            ] : [
              { icon: 'download', label: `Faktury jako PDF (${withInvoice.length})`, onClick: () => void grabInvoices('pdf') },
              { icon: 'layers', label: 'Štítky do zásobníku', onClick: () => void zpracujStitky((plan?.dopravci ?? []).flatMap(d => d.kody), 'zasobnik') },
              { icon: 'printer', label: `Vytisknout zásobník (${zasobnik.length})`, onClick: () => void tiskniZasobnik() },
              { icon: 'settings', label: 'Nastavení tisku', onClick: () => setTiskarna(true) }
            ]} />
          </Sheet>
        )}

        <div className="pk-hint">
          <kbd>↑</kbd><kbd>↓</kbd> mezi objednávkami · <kbd>1</kbd>–<kbd>9</kbd> odškrtnout položku · <kbd>Esc</kbd> zavřít
        </div>
      </div>

      {zoom && (
        <div className="oc-lightbox" onClick={e => { e.stopPropagation(); setZoom(null); }}>
          <div className="oc-lightbox-inner" onClick={e => e.stopPropagation()}>
            <img src={zoom.image!} alt={zoom.title} referrerPolicy="no-referrer" />
            <div className="oc-lightbox-bar">
              <b>{zoom.title}</b>
              {zoom.code && <span className="oc-code">{zoom.code}</span>}
              {zoom.variants.map((v, i) => <span key={i} className="pk-variant">{v}</span>)}
              <span style={{ flex: 1 }} />
              <button className="oc-btn" onClick={() => setZoom(null)}><Icon name="x" size={12} /></button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
