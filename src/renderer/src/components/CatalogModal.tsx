import { useCallback, useEffect, useRef, useState } from 'react';
import type {
  ProductHit, ProductDetail, StockinSession, StockinItem, StockinPlanRow,
  CatalogSuggestion
} from '@shared/types';
import { api } from '../api';
import { useToast } from '../toast';
import { useIsPhone } from '../mobile';
import Icon from './Icon';
import HelpButton from './HelpPanel';
import { inToolWindow } from '../toolwindows';

/**
 * Katalog, naskladnění a štítky.
 *
 * Tři věci, které spolu drží: katalog říká, co máme a kolik toho je,
 * naskladnění do něj přidává a štítky dělají zboží čitelné pro čtečku. Kdyby
 * to byly tři obrazovky, chodilo by se mezi nimi pořád dokola — proto jsou
 * to záložky nad jedním seznamem produktů.
 *
 * Na telefonu je to totéž, jen na výšku: mřížka po dvou, detail přes celou
 * obrazovku a pole pro čtečku nahoře, kde na něj dosáhne palec.
 */

type Tab = 'catalog' | 'stockin';

function stockLabel(stock: number | null): { text: string; tone: string } {
  if (stock === null) return { text: 'neznámo', tone: 'none' };
  if (stock <= 0) return { text: 'vyprodáno', tone: 'out' };
  if (stock <= 3) return { text: `${stock} ks`, tone: 'low' };
  return { text: `${stock} ks`, tone: 'ok' };
}

function ago(iso: string | null): string {
  if (!iso) return 'nikdy';
  const diff = Date.now() - new Date(iso).getTime();
  if (diff < 90_000) return 'právě teď';
  if (diff < 3_600_000) return `před ${Math.round(diff / 60_000)} min`;
  if (diff < 86_400_000) return `před ${Math.round(diff / 3_600_000)} h`;
  return new Date(iso).toLocaleDateString('cs-CZ');
}

/** České skloňování po číslovce: 1 strana, 2 strany, 5 stran. */
function plural(n: number, one: string, few: string, many: string): string {
  return `${n} ${n === 1 ? one : n >= 2 && n <= 4 ? few : many}`;
}

export default function CatalogModal({ onClose, openStockin }: {
  onClose: () => void;
  /**
   * Otevřít rovnou tohle naskladnění.
   *
   * Chodí sem z proužku s prací z telefonu: klepnutí na „pokračovat tady"
   * má skončit u toho naskladnění, ne v seznamu produktů, kde se k němu
   * musí doklikat.
   */
  openStockin?: string | null;
}) {
  // Ve vlastním okně nekreslíme ovládání okna — to má okno svoje
  const okno = inToolWindow();
  const toast = useToast();
  const phone = useIsPhone();
  const [tab, setTab] = useState<Tab>(openStockin ? 'stockin' : 'catalog');

  const [query, setQuery] = useState('');
  const [category, setCategory] = useState('');
  const [inStock, setInStock] = useState(false);
  const [items, setItems] = useState<ProductHit[]>([]);
  const [total, setTotal] = useState(0);
  const [offset, setOffset] = useState(0);
  const [cats, setCats] = useState<{ name: string; count: number }[]>([]);
  const [active, setActive] = useState<ProductDetail | null>(null);
  const [stockAt, setStockAt] = useState<string | null>(null);
  /*
   * Katalog stažený starší verzí varianty nezná — tabulka vznikla prázdná
   * a produkty v ní zůstaly bez délek. Plánovač si o nové stažení řekne sám,
   * ale kdo přijde do katalogu dřív, nemá čekat a koukat na neúplný seznam.
   */
  const [needsFeed, setNeedsFeed] = useState(false);
  const [picked, setPicked] = useState<Set<string>>(new Set());
  /**
   * Kolik místa nahoře zabral hledáček.
   *
   * Fotoaparát se otevírá jen v horní části obrazovky (stejně jako u balení),
   * takže obsah okna se o tu výšku posune dolů — jinak by hledáček ležel přes
   * seznam načtených položek, a právě ten je při naskladňování potřeba vidět.
   */
  const [scanPanel, setScanPanel] = useState(0);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      const page = await api.products.list({
        query, category: category || undefined, inStockOnly: inStock, limit: 60, offset
      });
      setItems(page.items);
      setTotal(page.total);
    } catch (e: any) {
      toast(e.message, 'error');
    }
  }, [query, category, inStock, offset, toast]);

  useEffect(() => { load(); }, [load]);
  useEffect(() => { setOffset(0); }, [query, category, inStock]);
  useEffect(() => {
    api.products.facets().then(f => setCats(f.categories.slice(0, 24))).catch(() => {});
    api.catalog.stockAt().then(setStockAt).catch(() => {});
    api.products.status()
      .then(st => setNeedsFeed(st.count > 0 && (st.variants ?? 0) === 0))
      .catch(() => {});
  }, []);
  useEffect(() => api.on('products:changed', () => {
    load();
    api.catalog.stockAt().then(setStockAt).catch(() => {});
  }), [load]);

  const openProduct = async (code: string) => {
    try {
      setActive(await api.catalog.detail(code));
    } catch (e: any) {
      toast(e.message, 'error');
    }
  };

  const refreshStock = async () => {
    setBusy(true);
    try {
      const out = await api.catalog.refreshStock();
      setStockAt(out.at);
      toast(`Zásoby aktuální — ${out.products} produktů, ${out.variants} variant.`);
      load();
    } catch (e: any) {
      toast(e.message, 'error');
    } finally {
      setBusy(false);
    }
  };

  /**
   * Vybrat všechno, co odpovídá filtru — ne jen to, co je vidět.
   *
   * Kódy se dotahují z databáze, protože stránka jich drží šedesát. Načtený
   * výběr se s tím dosavadním sloučí: kdo si napřed naklikal pár kusů a pak
   * přidá celou kategorii, o ty první nepřijde.
   */
  const pickAll = async () => {
    setBusy(true);
    try {
      const codes = await api.catalog.codes({
        query, category: category || undefined, inStockOnly: inStock, sort: 'title'
      });
      setPicked(prev => new Set([...prev, ...codes]));
      toast(`Vybráno ${codes.length} produktů.`);
    } catch (e: any) {
      toast(e.message, 'error');
    } finally {
      setBusy(false);
    }
  };

  const toggle = (code: string) => {
    setPicked(prev => {
      const next = new Set(prev);
      if (next.has(code)) next.delete(code); else next.add(code);
      return next;
    });
  };

  /*
   * Štítky mají od 26. 12. vlastní okno (Štítky produktů). Výběr v katalogu
   * zůstal — vybrané se tam pošlou jedním tlačítkem.
   */
  const doStitku = (kody: string[]) => { void api.tool.open('stitky', `kody:${kody.join(',')}`).catch(() => {}); };

  /**
   * Je vybraný celý produkt?
   *
   * Buď je ve výběru jeho kód (a rozepíše se na varianty až při sazbě),
   * nebo jsou zaškrtané všechny varianty jednotlivě — pro toho, kdo se dívá
   * na kartu, je to jedno a totéž.
   */
  const wholePicked = (p: ProductHit) => {
    if (picked.has(p.code)) return true;
    const vars = p.variants ?? [];
    return vars.length > 0 && vars.every(v => picked.has(v.code));
  };

  /** Celý produkt do výběru, nebo ven — i s variantami, ať nezůstane půlka. */
  const toggleWhole = (p: ProductHit) => {
    const off = wholePicked(p);
    setPicked(prev => {
      const next = new Set(prev);
      next.delete(p.code);
      for (const v of p.variants ?? []) next.delete(v.code);
      if (!off) next.add(p.code);
      return next;
    });
  };

  /**
   * Jedna varianta do výběru, nebo ven.
   *
   * Když byl vybraný celý produkt, rozepíše se nejdřív na varianty a teprve
   * z nich se ta jedna vyndá. Jinak by odškrtnutí jedné délky nemělo co
   * ubrat — kód produktu ve výběru znamená „všechny" — a zaškrtávátko by
   * se vrátilo zpátky samo.
   */
  const toggleVariant = (p: ProductHit, code: string) => {
    setPicked(prev => {
      const next = new Set(prev);
      if (next.delete(p.code)) for (const v of p.variants ?? []) next.add(v.code);
      if (next.has(code)) next.delete(code); else next.add(code);
      return next;
    });
  };

  return (
    <div className="overlay" onMouseDown={e => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="modal kat-modal" data-scan={scanPanel ? 'on' : undefined}
        style={scanPanel ? { paddingTop: scanPanel } : undefined}>
        <div className="modal-head">
          <div className="modal-title"><Icon name="layers" size={15} /> Katalog a naskladnění</div>
          <HelpButton topic="catalog" />
          <div className="kat-tabs">
            <button className={tab === 'catalog' ? 'on' : ''} onClick={() => setTab('catalog')}>Produkty</button>
            <button className={tab === 'stockin' ? 'on' : ''} onClick={() => setTab('stockin')}>Naskladnění</button>
            {/* Štítky mají vlastní okno — tady jen odkaz (na telefonu se netiskne) */}
            {!phone && (
              <button onClick={() => doStitku([...picked])} data-tip="Štítky produktů — otevře se okno se štítky (vybrané produkty rovnou v něm)">
                <Icon name="tag" size={12} /> Štítky{picked.size ? ` (${picked.size})` : ''}
              </button>
            )}
          </div>
          <span style={{ flex: 1 }} />
          {/* Ve vlastním okně zavírá rám okna */}
          {!okno && (
            <button className="icon-btn" onClick={onClose} aria-label="Zavřít"><Icon name="x" size={16} /></button>
          )}
        </div>

        {tab === 'catalog' && (
          <>
            <div className="kat-filters">
              <div className="ig-search">
                <Icon name="search" size={14} />
                <input value={query} onChange={e => setQuery(e.target.value)}
                  placeholder="Název, kód nebo EAN" />
              </div>
              <select value={category} onChange={e => setCategory(e.target.value)}>
                <option value="">všechny kategorie</option>
                {cats.map(c => <option key={c.name} value={c.name}>{c.name} ({c.count})</option>)}
              </select>
              <label className="kat-check">
                <input type="checkbox" checked={inStock} onChange={e => setInStock(e.target.checked)} />
                jen skladem
              </label>
              <span style={{ flex: 1 }} />
              {/* Kdy naposledy dorazila zásoba — u katalogu je to ta nejdůležitější
                  informace na obrazovce, protože podle ní se slibuje zákazníkovi */}
              <button className="btn ghost" onClick={refreshStock} disabled={busy}
                data-tip="Stáhne rychlý feed jen se zásobami a cenami">
                <Icon name="refresh" size={13} /> Zásoby: {ago(stockAt)}
              </button>
            </div>

            <div className="modal-body kat-body">
              {needsFeed && (
                <div className="kat-note">
                  <div>
                    <b>Katalog nezná varianty.</b>
                    <div className="ig-muted">
                      Stáhl se starší verzí aplikace, která délky a velikosti neukládala.
                      Jedno stažení to spraví — jinak si o něj aplikace řekne sama do dvaceti hodin.
                    </div>
                  </div>
                  <button className="btn primary" disabled={busy} onClick={async () => {
                    setBusy(true);
                    try {
                      const st = await api.products.refresh();
                      setNeedsFeed((st.variants ?? 0) === 0);
                      toast(`Katalog stažen — ${st.count} produktů, ${st.variants ?? 0} variant.`);
                      load();
                    } catch (e: any) {
                      toast(e.message, 'error');
                    } finally { setBusy(false); }
                  }}>
                    <Icon name="refresh" size={13} /> {busy ? 'Stahuji…' : 'Stáhnout katalog'}
                  </button>
                </div>
              )}
              <div className="kat-grid">
                {items.map(p => {
                  const s = stockLabel(p.stock ?? null);
                  const vars = p.variants ?? [];
                  const on = wholePicked(p);
                  return (
                    <div key={p.code} className={`kat-card ${on || vars.some(v => picked.has(v.code)) ? 'picked' : ''}`}>
                      <button className="kat-open" onClick={() => openProduct(p.code)}>
                        <div className="kat-img">
                          {p.image ? <img src={p.image} alt="" loading="lazy" />
                            : <span className="kat-ph"><Icon name="image" size={20} /></span>}
                          <span className={`kat-stock ${s.tone}`}>{s.text}</span>
                        </div>
                        <div className="kat-name">{p.title.cz || p.title.en || p.code}</div>
                        <div className="kat-meta">
                          <span className="kat-code">{p.code}</span>
                          <span>{p.price.cz}</span>
                        </div>
                      </button>

                      {/*
                        * Varianty rovnou na kartě, i se zásobou. Souhrn na
                        * produktu sečítá všechny délky dohromady, takže
                        * „14 ks" neřekne nic o tom, která z nich zrovna
                        * došla — a dřív se to muselo hledat po jedné
                        * v otevřené kartě.
                        *
                        * Na počítači je každá varianta zároveň zaškrtávátko
                        * na štítky: dotiskuje se často jen jedna délka a
                        * tisknout kvůli ní celou řadu je plýtvání archem.
                        */}
                      {vars.length > 0 && (
                        <div className="kat-vlist">
                          {vars.map(v => {
                            const vs = stockLabel(v.stock);
                            const label = v.label || v.code;
                            return phone ? (
                              <span key={v.code} className="kat-vrow">
                                <span className="kat-vname">{label}</span>
                                <span className={`kat-stock ${vs.tone}`}>{vs.text}</span>
                              </span>
                            ) : (
                              <label key={v.code}
                                className={`kat-vrow pick ${on || picked.has(v.code) ? 'on' : ''}`}
                                data-tip={`${v.code} — na štítky jen tuhle variantu`}>
                                <input type="checkbox" checked={on || picked.has(v.code)}
                                  onChange={() => toggleVariant(p, v.code)} />
                                <span className="kat-vname">{label}</span>
                                <span className={`kat-stock ${vs.tone}`}>{vs.text}</span>
                              </label>
                            );
                          })}
                        </div>
                      )}

                      {!phone && (
                        <label className="kat-pick">
                          <input type="checkbox" checked={on} onChange={() => toggleWhole(p)} />
                          {vars.length > 0 ? 'všechny varianty' : 'na štítky'}
                        </label>
                      )}
                    </div>
                  );
                })}
                {items.length === 0 && (
                  <div className="empty-state"><div className="big">📦</div><p>Nic neodpovídá hledání.</p></div>
                )}
              </div>
            </div>

            <div className="modal-foot">
              <span className="ig-muted">
                {total} produktů{picked.size > 0 ? ` · vybráno ${picked.size}` : ''}
              </span>
              <span style={{ flex: 1 }} />
              {/*
                * Štítky se tisknou po kategoriích, ne po jednom. Stránka jich
                * ukazuje šedesát, filtr jich může mít stovky — obojí musí jít
                * vybrat jedním klepnutím.
                */}
              {!phone && (
                <>
                  <button className="btn ghost" onClick={() =>
                    setPicked(prev => new Set([...prev, ...items.map(one => one.code)]))}>
                    Vybrat stránku
                  </button>
                  <button className="btn ghost" disabled={busy || total === 0} onClick={pickAll}>
                    Vybrat vše ({total})
                  </button>
                  {picked.size > 0 && (
                    <>
                      <button className="btn ghost" onClick={() => setPicked(new Set())}>Zrušit výběr</button>
                      <button className="btn primary" onClick={() => doStitku([...picked])}>
                        <Icon name="tag" size={13} /> Štítky pro vybrané ({picked.size})
                      </button>
                    </>
                  )}
                </>
              )}
              <button className="btn ghost" disabled={offset === 0}
                onClick={() => setOffset(Math.max(0, offset - 60))}>Předchozí</button>
              <button className="btn ghost" disabled={offset + 60 >= total}
                onClick={() => setOffset(offset + 60)}>Další</button>
            </div>
          </>
        )}

        {tab === 'stockin' && (
          <Stockin phone={phone} openId={openStockin ?? null} onScanPanel={setScanPanel}
            onPrintLabels={phone ? null : id => { void api.tool.open('stitky', `naskladneni:${id}`).catch(() => {}); }} />
        )}

        {active && (
          <ProductSheet
            detail={active}
            picked={wholePicked(active)}
            pickedCodes={picked}
            onPick={phone ? null : () => toggleWhole(active)}
            onPickVariant={phone ? null : code => toggleVariant(active, code)}
            onClose={() => setActive(null)}
          />
        )}
      </div>
    </div>
  );
}

/* ---------- detail produktu s variantami ---------- */

function ProductSheet({ detail, picked, pickedCodes, onPick, onPickVariant, onClose }: {
  detail: ProductDetail;
  picked: boolean;
  /** Co všechno je ve výběru — kvůli jednotlivě zaškrtnutým variantám */
  pickedCodes: Set<string>;
  /** Na telefonu se štítky netisknou, takže tam výběr nedává smysl */
  onPick: (() => void) | null;
  onPickVariant: ((code: string) => void) | null;
  onClose: () => void;
}) {
  return (
    <div className="kat-sheet" onMouseDown={e => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="kat-sheet-in">
        <div className="kat-sheet-head">
          <b>{detail.title.cz || detail.code}</b>
          <button className="icon-btn" onClick={onClose}><Icon name="x" size={16} /></button>
        </div>
        <div className="kat-sheet-body">
          <div className="kat-sheet-top">
            {detail.image
              ? <img src={detail.image} alt="" />
              : <span className="kat-ph big"><Icon name="image" size={28} /></span>}
            <div>
              <div className="kat-kv"><span>Kód</span><b>{detail.code}</b></div>
              {detail.ean && <div className="kat-kv"><span>EAN</span><b>{detail.ean}</b></div>}
              <div className="kat-kv"><span>Cena</span><b>{detail.price.cz}</b></div>
              <div className="kat-kv"><span>Dostupnost</span><b>{detail.availability || '—'}</b></div>
              <div className="kat-kv"><span>Sklad</span><b>{detail.stock ?? '—'} ks</b></div>
              <div className="kat-kv"><span>Kategorie</span><b>{detail.category || '—'}</b></div>
              <div className="ig-muted kat-when">Zásoba z feedu {ago(detail.stockAt)}</div>
            </div>
          </div>

          {detail.variants.length > 0 && (
            <>
              <h4>Varianty</h4>
              <div className="kat-vars">
                {detail.variants.map(v => {
                  const s = stockLabel(v.stock);
                  const on = picked || pickedCodes.has(v.code);
                  const inner = (
                    <>
                      {/* Dotiskuje se často jen jedna délka — celá řada by
                          byla zbytečně spotřebovaný arch */}
                      {onPickVariant && (
                        <input type="checkbox" checked={on}
                          onChange={() => onPickVariant(v.code)}
                          aria-label={`Na štítky: ${v.label || v.code}`} />
                      )}
                      <div className="kat-var-main">
                        <b>{v.label || v.code}</b>
                        <span className="kat-code">{v.code}</span>
                      </div>
                      <span>{v.price}</span>
                      <span className={`kat-stock ${s.tone}`}>{s.text}</span>
                    </>
                  );
                  return onPickVariant
                    ? <label key={v.code} className={`kat-var pick ${on ? 'on' : ''}`}>{inner}</label>
                    : <div key={v.code} className="kat-var">{inner}</div>;
                })}
              </div>
            </>
          )}

          <div className="kat-links">
            {/* Štítky se vybírají i odsud — kdo si produkt otevřel, aby se
                podíval na varianty, ho nemá zavírat jen kvůli zaškrtnutí */}
            {onPick && (
              <button className={`btn ${picked ? 'primary' : 'ghost'}`} onClick={onPick}>
                <Icon name={picked ? 'check' : 'printer'} size={13} />
                {picked
                  ? 'Vybráno na štítky'
                  : detail.variants.length > 0 ? 'Všechny varianty na štítky' : 'Na štítky'}
              </button>
            )}
            {detail.url.cz && (
              <button className="btn ghost" onClick={() => api.shell.openUrl(detail.url.cz)}>
                <Icon name="globe" size={13} /> Otevřít v e-shopu
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

/* ---------- naskladnění ---------- */

function Stockin({ phone, openId: startWith, onPrintLabels, onScanPanel }: {
  phone: boolean;
  /** Kolik místa nahoře zabral hledáček — okno se o to posune */
  onScanPanel?: (height: number) => void;
  /** Naskladnění, které se má otevřít rovnou (z proužku z telefonu) */
  openId?: string | null;
  /**
   * Štítky na naskladněné zboží — otevře okno Štítky produktů s tímhle
   * naskladněním (počty, které se právě zapsaly). Na telefonu se netiskne.
   */
  onPrintLabels: ((sessionId: string) => void) | null;
}) {
  const toast = useToast();
  const [sessions, setSessions] = useState<StockinSession[]>([]);
  const [openId, setOpenId] = useState<string | null>(startWith ?? null);
  const [items, setItems] = useState<StockinItem[]>([]);
  const [scan, setScan] = useState('');
  const [qty, setQty] = useState(1);
  /*
   * Napovídání podle názvu. Štítek občas chybí nebo je nečitelný a psát kód
   * po paměti je sázka do loterie — „kšandy modré" člověk napíše bez váhání.
   */
  const [hits, setHits] = useState<CatalogSuggestion[]>([]);
  const [openVariants, setOpenVariants] = useState('');
  /** Běží čtení kódů fotoaparátem (jen v aplikaci na telefonu) */
  const [camera, setCamera] = useState(false);
  const [hasCamera, setHasCamera] = useState(false);
  /** Počet pro další načtení; hledáček ho mění mimo React, proto odkaz */
  const qtyRef = useRef(1);
  const [plan, setPlan] = useState<StockinPlanRow[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null);
  /** Zvětšená fotka zboží — klepnutím kamkoli zmizí */
  const [zoom, setZoom] = useState<string | null>(null);
  /*
   * Po vložení do administrace se čeká na člověka: ukládá tam on. Dokud
   * nepotvrdí, zůstává naskladnění rozpracované — jinak by se stav aplikace
   * rozešel se stavem e-shopu při první zavřené záložce.
   */
  const [awaiting, setAwaiting] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const input = useRef<HTMLInputElement>(null);

  const loadList = useCallback(() => {
    api.stockin.list().then(setSessions).catch(() => {});
  }, []);
  const loadItems = useCallback((id: string) => {
    api.stockin.open(id).then(r => setItems(r.items)).catch(() => {});
  }, []);

  useEffect(() => { loadList(); }, [loadList]);
  useEffect(() => { if (openId) loadItems(openId); }, [openId, loadItems]);
  useEffect(() => api.on('stockin:changed', () => {
    loadList();
    if (openId) loadItems(openId);
  }), [loadList, loadItems, openId]);
  /*
   * „Právě dělám tohle." Posílá se při každém otevření naskladnění, ne až
   * při prvním pípnutí — rozhodnutí padne dřív a druhé zařízení má
   * nabídnout pokračování hned.
   */
  useEffect(() => {
    if (!openId) return;
    api.stockin.working(openId).catch(() => {});
  }, [openId]);

  /*
   * Dokud je otevřené naskladnění, nic se u něj nenabízí proužkem — okno se
   * rovnou přepne na to, na kterém se v telefonu pracuje. Nabídky pod
   * otevřeným oknem by se jen hromadily.
   */
  useEffect(() => {
    if (!openId) return;
    api.live.watch('stockin', true).catch(() => {});
    return () => { api.live.watch('stockin', false).catch(() => {}); };
  }, [openId]);

  useEffect(() => api.on('live:work', (work: any) => {
    if (work?.kind !== 'stockin' || !work.id) return;
    setOpenId(prev => (prev && prev !== String(work.id) ? String(work.id) : prev));
  }), []);
  // Zavřené naskladnění (i zavřené okno) nesmí nechat viset hledáček
  useEffect(() => () => { void api.scan.stop().catch(() => {}); onScanPanel?.(0); }, [onScanPanel]);
  useEffect(() => api.on('stockin:progress', (p: any) => setProgress(p)), []);

  const session = sessions.find(s => s.id === openId) ?? null;

  const create = async () => {
    try {
      const s = await api.stockin.create();
      /*
       * Nové naskladnění se přidá do seznamu rovnou tady, ne až se seznam
       * natáhne z databáze. Bez toho `openId` ukazovalo na řádek, o kterém
       * rozhraní ještě nevědělo, a místo prázdného naskladnění se ukázal
       * zase seznam — vypadalo to, že se tlačítko neudělalo nic.
       */
      setSessions(prev => [s, ...prev]);
      setOpenId(s.id);
      setTimeout(() => input.current?.focus(), 50);
    } catch (e: any) { toast(e.message, 'error'); }
  };

  /*
   * Načtení kódu. Čtečka se chová jako klávesnice: napíše kód a stiskne
   * Enter — proto stačí obyčejné pole a odeslání na Enter. Po každém načtení
   * se pole vyprázdní a nechá si zaměření, aby šlo pípat jeden kus za druhým.
   */
  const submitScan = async (raw: string, count = qty): Promise<boolean> => {
    const id = openId;
    if (!id || !raw.trim()) return false;
    try {
      const out = await api.stockin.scan(id, raw.trim(), count);
      if (out.added) {
        setScan('');
        setHits([]);
        setOpenVariants('');
        loadItems(id);
        input.current?.focus();
        return true;
      }
      /*
       * Neznámý kód se nezahazuje hláškou. Ve chvíli, kdy štítek nesedí,
       * je nejbližší užitečná věc nabídnout, co se tomu podobá — proto se
       * z nenalezeného kódu rovnou stane hledání podle názvu.
       */
      const found = await api.catalog.suggest(raw.trim());
      setHits(found);
      if (found.length === 0) toast(`„${out.unknown}" v katalogu není.`, 'error');
      return false;
    } catch (e: any) {
      toast(e.message, 'error');
      return false;
    }
  };

  /* ---------- napovídání podle názvu ---------- */

  useEffect(() => {
    const text = scan.trim();
    if (text.length < 2) { setHits([]); return; }
    // Chvilka klidu, ať se nehledá po každém písmenu
    const timer = setTimeout(() => {
      api.catalog.suggest(text).then(setHits).catch(() => {});
    }, 220);
    return () => clearTimeout(timer);
  }, [scan]);

  /* ---------- čtečka fotoaparátem ---------- */

  useEffect(() => { api.scan.available().then(setHasCamera).catch(() => setHasCamera(false)); }, []);

  /*
   * Hledáček zůstane otevřený a kódy chodí po jednom. Na každý se odpoví
   * větou, která se ukáže rovnou v hledáčku — kdo drží telefon nad krabicí,
   * se nedívá na obrazovku pod ním.
   *
   * Počítadlo „− 6 +" v hledáčku říká, **kolik kusů přidá další načtení**.
   * V krabici je šest kusů, ale pípne se jednou; nastavit to předem je
   * rychlejší než po každém pípnutí opravovat řádek v seznamu pod tím.
   */
  useEffect(() => {
    if (!camera || !openId) return;

    const off = api.on('scan:code', async (payload: any) => {
      const text = String(payload?.text ?? '').trim();
      if (!text) return;
      const found = await api.catalog.scan(text).catch(() => null);
      if (!found) {
        api.scan.feedback(`Kód ${text} v katalogu není`, false);
        return;
      }
      const out = await api.stockin.scan(openId, text, qtyRef.current).catch(() => null);
      if (!out?.added) {
        api.scan.feedback('Nepodařilo se přidat', false);
        return;
      }
      api.scan.feedback(
        `${found.title}${found.label ? ` · ${found.label}` : ''}`
        + ` — +${qtyRef.current}, celkem ${out.item?.qty ?? qtyRef.current} ks`, true
      );
      loadItems(openId);
    });

    /*
     * Držení tlačítka posílá zprávy osmkrát za vteřinu. Počítá se proto
     * z odkazu, ne ze stavu Reactu — dvě zprávy těsně za sebou by jinak
     * vyšly ze stejného čísla a jeden krok by se ztratil.
     */
    const offQty = api.on('scan:qty', (payload: any) => {
      const next = Math.max(1, qtyRef.current + (Number(payload?.delta) || 0));
      if (next === qtyRef.current) return;
      qtyRef.current = next;
      setQty(next);
      api.scan.count(next);
    });

    // Hledáček zavřel systém (např. odepřený fotoaparát) — okno se musí
    // vrátit nahoru, jinak by nad ním zůstala díra
    const offClosed = api.on('scan:closed', () => { setCamera(false); onScanPanel?.(0); });
    return () => { off(); offQty(); offClosed(); };
  }, [camera, openId, loadItems]);

  /** Počet na jedno pípnutí — drží se i v hledáčku, ať je vidět, co se přičte. */
  const setScanQty = (value: number) => {
    const next = Math.max(1, Math.round(value) || 1);
    qtyRef.current = next;
    setQty(next);
    if (camera) api.scan.count(next);
  };

  const toggleCamera = async () => {
    if (camera) {
      await api.scan.stop().catch(() => {});
      setCamera(false);
      onScanPanel?.(0);
      return;
    }
    try {
      /*
       * Hledáček jen v horní části, stejně jako u balení. Přes celou
       * obrazovku by se pípalo naslepo — a právě u naskladnění je potřeba
       * vidět, co už v seznamu je, aby se dvakrát nenačetl týž kód.
       */
      const out = await api.scan.start({ panel: true, qty: true });
      // Počítadlo v hledáčku musí od začátku ukazovat, kolik se přidá
      qtyRef.current = qty;
      api.scan.count(qty);
      setCamera(true);
      onScanPanel?.(Number(out?.panel) || 0);
    } catch (e: any) { toast(e.message, 'error'); }
  };

  const send = async () => {
    if (!openId) return;
    setBusy(true);
    try {
      const out = await api.stockin.sendWindow(openId);
      if (out.needsLogin) {
        toast('Přihlas se v okně administrace a spusť odeslání znovu.', 'error');
      } else {
        /*
         * U nedodělaných řádků se říká i proč. „3 se nepodařilo" nešlo
         * spravit — chybějící číslo z feedu se opraví stažením feedu, kdežto
         * nenalezená varianta se musí dodat ručně, a to jsou dvě jiné věci.
         */
        const duvody = [...new Set(out.skipped.map(one => one.reason).filter(Boolean))];
        toast(out.skipped.length
          ? `Vloženo ${out.added} položek, ${out.skipped.length} se nepodařilo`
            + `${duvody.length ? ` (${duvody.join(', ')})` : ''} — dodej je v okně ručně.`
          : `Vloženo ${out.added} položek. Zkontroluj je v okně a ulož.`,
          out.skipped.length ? 'error' : 'info');
        if (out.added > 0) setAwaiting(true);
      }
    } catch (e: any) {
      toast(e.message, 'error');
    } finally {
      setBusy(false);
      setProgress(null);
    }
  };

  if (!openId || !session) {
    return (
      <div className="modal-body kat-body">
        <button className="btn primary" style={{ alignSelf: 'flex-start' }} onClick={create}>
          <Icon name="plus" size={13} /> Nové naskladnění
        </button>

        <div className="kat-sessions">
          {sessions.map(s => (
            <div key={s.id} className="kat-session">
              <button className="kat-session-open" onClick={() => setOpenId(s.id)}>
                <b>{s.title}</b>
                <div className="ig-muted">
                  {plural(s.lines, 'položka', 'položky', 'položek')} · {s.pieces} ks
                  {' · '}{s.device} · {ago(s.updatedAt)}
                </div>
              </button>
              {s.state === 'sent'
                ? <span className="kat-badge done">zapsáno</span>
                : <span className="kat-badge">rozpracované</span>}
            </div>
          ))}
          {sessions.length === 0 && (
            <div className="ig-muted" style={{ fontSize: 12 }}>Zatím žádné naskladnění.</div>
          )}
        </div>
      </div>
    );
  }

  return (
    <>
      <div className="kat-title">
        <button className="icon-btn" onClick={() => { setOpenId(null); setPlan(null); setAwaiting(false); }}
          aria-label="Zpět na seznam naskladnění">
          <Icon name="chevLeft" size={16} />
        </button>
        {/* Název se přepisuje rovnou — „Naskladnění 30. 8." je dobrý začátek,
            ale u třetí krabice ten den už neřekne nic */}
        <input
          className="kat-title-in"
          defaultValue={session.title}
          key={session.id}
          onBlur={e => {
            const value = e.target.value.trim();
            if (value && value !== session.title) api.stockin.rename(openId, value);
          }}
        />
        {session.state === 'sent' && <span className="kat-badge done">zapsáno</span>}
        <button className={`btn ${confirmDelete ? 'danger' : 'ghost'}`}
          onClick={async () => {
            if (!confirmDelete) { setConfirmDelete(true); return; }
            await api.stockin.remove(openId);
            setOpenId(null);
            setConfirmDelete(false);
          }}>
          {confirmDelete ? 'Opravdu smazat?' : 'Smazat'}
        </button>
      </div>

      {/*
        * Nahoře jen pole na kód — hned pod hledáčkem, kam padají načtené kódy.
        * Počet a zapnutí fotoaparátu jsou dole u palce; mezi tím zůstane
        * seznam toho, co už je načtené, aby se týž kód nepřidal dvakrát.
        */}
      <div className="kat-scanbar">
        <input
          ref={input}
          className="kat-scan"
          value={scan}
          autoFocus
          placeholder="Načti kód čtečkou nebo piš kód, EAN i název"
          onChange={e => setScan(e.target.value)}
          onKeyDown={e => { if (e.key === 'Enter') submitScan(scan); }}
        />
        <button className="btn ghost" onClick={() => submitScan(scan)}>Přidat</button>
      </div>

      {/*
        * Nabídka podle názvu. U produktu s variantami se nepřidává produkt —
        * naskladňuje se konkrétní délka, tak se rozbalí varianty a vybere se.
        */}
      {hits.length > 0 && (
        <div className="kat-hits">
          {hits.map(hit => (
            <div key={hit.code} className="kat-hit">
              <button className="kat-hit-main" onClick={() => {
                if (hit.variants.length === 0) submitScan(hit.code);
                else setOpenVariants(openVariants === hit.code ? '' : hit.code);
              }}>
                {hit.image
                  ? <img src={hit.image} alt="" loading="lazy" />
                  : <span className="kat-ph"><Icon name="image" size={16} /></span>}
                <span className="kat-hit-text">
                  <b>{hit.title}</b>
                  <small>
                    {hit.code}
                    {hit.variants.length > 0
                      ? ` · ${plural(hit.variants.length, 'varianta', 'varianty', 'variant')}`
                      : hit.stock !== null ? ` · skladem ${hit.stock}` : ''}
                  </small>
                </span>
                {hit.variants.length > 0 && <Icon name="chevDown" size={13} />}
              </button>
              {openVariants === hit.code && (
                <div className="kat-hit-vars">
                  {hit.variants.map(v => (
                    <button key={v.code} onClick={() => submitScan(v.code)}>
                      <b>{v.label || v.code}</b>
                      <span className="kat-code">{v.code}</span>
                      <span className={`kat-stock ${stockLabel(v.stock).tone}`}>
                        {stockLabel(v.stock).text}
                      </span>
                    </button>
                  ))}
                </div>
              )}
            </div>
          ))}
        </div>
      )}

      <div className="modal-body kat-body">
        {/*
          * Poslední krok dělá člověk v administraci. Aplikace se ho proto
          * musí zeptat, jak to dopadlo — sama to neví a tvářit se, že ano,
          * by znamenalo mít naskladnění za zapsané i po zavření okna bez uložení.
          */}
        {awaiting && session.state === 'open' && (
          <div className="kat-confirm">
            <div>
              <b>Položky jsou v naskladňování v Upgates.</b>
              <div className="ig-muted">
                Zkontroluj je tam a ulož. Teprve pak se naskladnění označí za zapsané —
                aby se stejné zboží nenaskladnilo podruhé.
              </div>
            </div>
            <button className="btn primary" onClick={async () => {
              await api.stockin.confirm(openId);
              setAwaiting(false);
              toast('Naskladnění je zapsané.');
            }}>
              <Icon name="check" size={13} /> Uložil jsem to
            </button>
            <button className="btn ghost" onClick={() => setAwaiting(false)}>Ještě ne</button>
          </div>
        )}
        {items.length === 0 && (
          <div className="empty-state"><div className="big">📥</div><p>Zatím prázdná — načti první kód.</p></div>
        )}
        {items.map(item => (
          <div key={item.code} className="kat-line">
            {/*
              * Fotka. U regálu se zboží pozná dřív očima než čtením kódu —
              * a když pípnutí sedne na cizí kus, je to na miniatuře vidět
              * hned, ne až v administraci. Klepnutím se zvětší.
              */}
            {item.image
              ? <img className="kat-line-thumb" src={item.image} alt="" loading="lazy"
                onClick={() => setZoom(item.image ?? null)} title="Klepnutím zvětšíš" />
              : <span className="kat-line-thumb ph"><Icon name="image" size={16} /></span>}
            <div className="kat-line-main">
              <b>{item.title}</b>
              <div className="ig-muted">
                {item.code}
                {item.stockBefore !== null ? ` · skladem bylo ${item.stockBefore}` : ''}
              </div>
            </div>
            {/*
              * Varianta ve vlastním sloupci. Jako dovětek za kódem se
              * přehlédla, přitom právě ona rozhoduje: naskladnit 110 cm
              * místo 120 cm je chyba, kterou pak nikdo nenajde.
              */}
            {item.label && <span className="kat-line-var">{item.label}</span>}
            {/*
              * Počet se dá přepsat, ne jen naklikat: u dvaceti kusů je mačkání
              * plus dvacetkrát trest, ne ovládání.
              *
              * Pole je záměrně neřízené (`defaultValue` a klíč podle počtu):
              * každá změna naskladnění překreslí seznam a řízené pole by při
              * psaní přepisovalo samo sebe zpátky na uloženou hodnotu.
              */}
            <div className="kat-line-qty">
              <button onClick={() => api.stockin.qty(openId, item.code, item.qty - 1)}
                aria-label="O kus méně">−</button>
              <input
                key={`${item.code}:${item.qty}`}
                type="number"
                inputMode="numeric"
                min={0}
                defaultValue={item.qty}
                onFocus={e => e.target.select()}
                onBlur={e => {
                  const value = Math.max(0, Math.round(Number(e.target.value) || 0));
                  if (value !== item.qty) api.stockin.qty(openId, item.code, value);
                }}
                onKeyDown={e => { if (e.key === 'Enter') (e.target as HTMLInputElement).blur(); }}
              />
              <button onClick={() => api.stockin.qty(openId, item.code, item.qty + 1)}
                aria-label="O kus víc">+</button>
            </div>
          </div>
        ))}

        {plan && (
          <div className="kat-plan">
            <h4>Co se zapíše</h4>
            {plan.map(row => (
              <div key={row.code} className={`kat-plan-row ${row.moved ? 'moved' : ''}`}>
                <span>{row.title}{row.label ? ` · ${row.label}` : ''}</span>
                <span className="kat-code">{row.code}</span>
                {/* Bez vnitřního čísla z feedu se řádek zapsat nedá — slibovat
                    u něj novou zásobu by bylo zavádějící */}
                {row.productId ? (
                  <span>
                    {row.stockNow ?? '—'} → <b>{(row.stockNow ?? 0) + row.qty}</b>
                    {row.moved && <small> (zásoba se mezitím změnila)</small>}
                  </span>
                ) : (
                  <span className="ig-muted">{row.qty} ks · ručně</span>
                )}
                {!row.productId && <span className="kat-badge warn">chybí ve feedu</span>}
              </div>
            ))}
          </div>
        )}
      </div>

      {/*
        * Kolik kusů se přidá při dalším pípnutí — dole, u palce.
        *
        * U regálu se počet mění pořád: pět kusů jedné délky, pak jeden, pak
        * deset. Ťukat to do číselného pole s klávesnicí přes půl obrazovky
        * je pomalejší než pípnout desetkrát, proto jsou vedle sebe kroky
        * po jednom i po deseti. Tatáž hodnota jde i do hledáčku, takže
        * v něm je vidět, co se právě přičte.
        */}
      {/* Zvětšená fotka — přes celé okno, klepnutím zmizí */}
      {zoom && (
        <div className="kat-zoom" onClick={() => setZoom(null)} title="Klepnutím zavřeš">
          <img src={zoom} alt="" />
        </div>
      )}

      <div className="kat-qtybar">
        <span className="kat-qty-label">Kusů na pípnutí</span>
        <div className="kat-qty-steps">
          <button className="btn ghost" onClick={() => setScanQty(qty - 10)} disabled={qty <= 1}>−10</button>
          <button className="btn ghost" onClick={() => setScanQty(qty - 1)} disabled={qty <= 1}>−</button>
          {/* `inputMode` vytáhne na telefonu číselnou klávesnici — jinak se
              počet ťuká na písmenkové */}
          <input type="number" inputMode="numeric" min={1} value={qty}
            onFocus={e => e.target.select()}
            onChange={e => setScanQty(Number(e.target.value) || 1)} />
          <button className="btn ghost" onClick={() => setScanQty(qty + 1)}>+</button>
          <button className="btn ghost" onClick={() => setScanQty(qty + 10)}>+10</button>
        </div>
        <span style={{ flex: 1 }} />
        {hasCamera && (
          <button className={`btn ${camera ? 'ghost' : 'primary'} kat-scanbtn`} onClick={toggleCamera}
            data-tip="Čte QR i čárové kódy fotoaparátem, jeden kus za druhým">
            <Icon name="camera" size={15} /> {camera ? 'Zavřít' : 'Scan'}
          </button>
        )}
      </div>

      <div className="modal-foot">
        <span className="ig-muted">
          {plural(items.length, 'položka', 'položky', 'položek')}
          {' · '}{items.reduce((sum, i) => sum + i.qty, 0)} ks
          {progress ? ` · vkládám ${progress.done}/${progress.total}` : ''}
        </span>
        <span style={{ flex: 1 }} />
        <button className="btn ghost" onClick={() => api.stockin.plan(openId).then(setPlan)}>
          Zkontrolovat
        </button>
        {onPrintLabels && (
          <button className="btn ghost" disabled={items.length === 0} onClick={() => onPrintLabels(openId)}
            data-tip="Štítky produktů na tohle naskladnění — v naskladněných počtech">
            <Icon name="tag" size={13} /> Štítky
          </button>
        )}
        {!phone && (
          <button className="btn primary" onClick={send} disabled={busy || items.length === 0}>
            <Icon name="upload" size={13} /> {busy ? 'Vkládám…' : 'Vložit do Upgates'}
          </button>
        )}

      </div>
    </>
  );
}
