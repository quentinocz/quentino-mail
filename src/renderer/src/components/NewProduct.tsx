import { Fragment, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { api } from '../api';
import Icon from './Icon';
import HtmlField, { HtmlFieldHandle } from './HtmlField';
import { uploadToShop, pickForArticle } from '../shopfiles';
import type {
  NewProductState, NewProductDraft, NewProductChange, NewProductGap, NewProductTexts,
  NewProductParamProposal, ShopCategoryTree, ShopCategoryItem, PtransProduct,
  ParamDictionary, ParamLookup, EurRate, FotkyDetail
} from '@shared/types';

/**
 * Nový produkt.
 *
 * Aby se vyplatilo zakládat produkt tady a ne v administraci, musí být na
 * jedné obrazovce vidět tři věci naráz: co je vyplněné, co chybí a co ještě
 * zbývá přepsat po předloze. Proto ne průvodce po krocích — ten by pokaždé
 * ukazoval jen jednu z nich.
 *
 * Jazyky jsou v záložkách, ne pod sebou: slovenština a angličtina vznikají
 * překladem a dívá se do nich až na konci, kdežto čeština se píše celou dobu.
 */

/** Jak dlouho se čeká, než se rozepsané pole uloží. */
const SAVE_DELAY = 700;

const EMPTY: NewProductTexts = {
  title: '', short: '', long: '', seo_title: '', seo_desc: '', seo_url: '',
  google_title: '', google_desc: ''
};

export default function NewProduct({ toast }: { toast: (text: string) => void }) {
  const [state, setState] = useState<NewProductState | null>(null);
  const [activeId, setActiveId] = useState<string | null>(null);

  const load = useCallback(async () => {
    const next = await api.newProduct.state();
    setState(next);
    setActiveId(current => current && next.drafts.some(one => one.id === current)
      ? current
      : (next.drafts[0]?.id ?? null));
  }, []);

  useEffect(() => { load().catch(() => { /* okno se zavřelo */ }); }, [load]);

  const draft = state?.drafts.find(one => one.id === activeId) ?? null;

  const create = async () => {
    const fresh = await api.newProduct.create();
    await load();
    setActiveId(fresh.id);
  };

  if (!state) return <div className="ig-muted np-loading">Načítám…</div>;

  return (
    <div className="np-wrap">
      <div className="np-rail">
        <button className="btn primary np-new" onClick={create}>
          <Icon name="plus" size={16} /> Nový produkt
        </button>
        {state.drafts.length === 0 ? (
          <p className="ig-muted np-empty">
            Nejrychlejší je vybrat podobný kus jako předlohu — texty, parametry
            i kategorie se natáhnou a zvýrazní se, co je potřeba přepsat.
          </p>
        ) : SKUPINY.map(sk => {
          const rows = state.drafts.filter(one => skupina(one) === sk.id);
          if (!rows.length) return null;
          return (
            <Fragment key={sk.id}>
              <span className="np-rail-group">{sk.nazev} <i>{rows.length}</i></span>
              {rows.map(one => (
                <button key={one.id} className={`np-item ${one.id === activeId ? 'active' : ''}`}
                  onClick={() => setActiveId(one.id)}>
                  {one.images.find(img => img.main)?.url
                    ? <img src={one.images.find(img => img.main)!.url} alt="" />
                    : <span className="np-item-noimg"><Icon name="image" size={14} /></span>}
                  <span className="np-item-text">
                    <b>{one.langs.cz?.title || 'Bez názvu'}</b>
                    <small>{one.code || 'bez kódu'}</small>
                  </span>
                  <Stav draft={one} />
                </button>
              ))}
            </Fragment>
          );
        })}
      </div>

      {draft ? (
        <DraftEditor key={draft.id} draft={draft} state={state} toast={toast} onReload={load} />
      ) : (
        <div className="np-blank ig-muted">Vyber rozdělaný produkt, nebo založ nový.</div>
      )}
    </div>
  );
}

/** Skupiny vlevo — kde produkt v cestě na e-shop je */
const SKUPINY = [
  { id: 'prace', nazev: 'Rozpracované' },
  { id: 'pripraveno', nazev: 'Připravené k uložení' },
  { id: 'katalog', nazev: 'V katalogu · čeká na feed' },
  { id: 'eshop', nazev: 'Na e-shopu' }
] as const;

function skupina(one: NewProductDraft): string {
  if (one.naEshopu) return 'eshop';
  if (one.state === 'exported') return 'katalog';
  return (one.gaps ?? []).some(g => g.level === 'blocker') ? 'prace' : 'pripraveno';
}

function Stav({ draft }: { draft: NewProductDraft }) {
  const blockers = (draft.gaps ?? []).filter(one => one.level === 'blocker').length;
  if (draft.naEshopu) return <span className="np-state done"><Icon name="check" size={12} /> na e-shopu</span>;
  if (draft.state === 'exported') {
    return <span className="np-state done"><Icon name="check" size={12} /> v katalogu</span>;
  }
  if (blockers) return <span className="np-state todo">{blockers}×</span>;
  return <span className="np-state ready">připraveno</span>;
}

/* ---------- editor jednoho produktu ---------- */

function DraftEditor({ draft, state, toast, onReload }: {
  draft: NewProductDraft;
  state: NewProductState;
  toast: (text: string) => void;
  onReload: () => Promise<void>;
}) {
  const source = state.sourceLang;
  const [local, setLocal] = useState<NewProductDraft>(draft);
  const [work, setWork] = useState('');
  const [step, setStep] = useState('');
  /*
   * Jazyk se drží tady a přepíná se v pravém sloupci. V kartě textů to
   * znamenalo odscrollovat od pole, které se zrovna upravuje, nahoru
   * a zase zpátky.
   */
  const [lang, setLang] = useState(source);
  /* Krok, který je vidět — první s chybějící povinnou věcí, jinak kontrola */
  const [krok, setKrok] = useState(() => {
    const g = draft.gaps ?? [];
    const first = g.find(one => one.level === 'blocker');
    return first ? krokPro(first.key) : draft.state === 'exported' ? 'import' : 'zaklad';
  });
  const [serie, setSerie] = useState(false);
  const timer = useRef<number | null>(null);
  const pending = useRef<Partial<NewProductDraft> | null>(null);

  useEffect(() => {
    const off = api.on('np:step', (s: any) => setStep(s?.step ?? ''));
    return off;
  }, []);

  const flush = useCallback(async () => {
    if (timer.current) { window.clearTimeout(timer.current); timer.current = null; }
    const patch = pending.current;
    if (!patch) return;
    pending.current = null;
    try {
      const saved = await api.newProduct.save(draft.id, patch);
      setLocal(current => ({ ...current, gaps: saved?.gaps ?? current.gaps }));
    } catch (e: any) { toast(e?.message ?? String(e)); }
  }, [draft.id, toast]);

  useEffect(() => () => { void flush(); }, [flush]);

  /**
   * Ukládá se výřezem a se zpožděním.
   *
   * Celý produkt by se navzájem přepisoval: dvě rychlé změny za sebou
   * (napsaný název a zaškrtnutá kategorie) by si vrátily starší hodnoty.
   */
  const push = useCallback((patch: Partial<NewProductDraft>, now = false) => {
    setLocal(current => ({ ...current, ...patch }));
    pending.current = { ...(pending.current ?? {}), ...patch };
    if (timer.current) window.clearTimeout(timer.current);
    if (now) { void flush(); return; }
    timer.current = window.setTimeout(() => { void flush(); }, SAVE_DELAY);
  }, [flush]);

  const run = async (key: string, fn: () => Promise<void>) => {
    setWork(key);
    try { await fn(); }
    catch (e: any) { toast(e?.message ?? String(e)); }
    finally { setWork(''); setStep(''); }
  };

  const gaps = local.gaps ?? [];
  const blockers = gaps.filter(one => one.level === 'blocker');
  const saved = local.state === 'exported';
  /*
   * Druhý krok se odškrtne podle toho, co v produktu opravdu je, ne podle
   * toho, že tlačítko doběhlo. Dopisování se dá spustit znovu a může u něj
   * část selhat — zelená fajfka by pak lhala.
   */
  const written = saved && !gaps.some(one =>
    one.key === 'seo' || one.key === 'google' || one.key.startsWith('lang:'));

  const stepState = (id: string): 'chyba' | 'pozor' | 'ok' => {
    const keys = KROKY.find(k => k.id === id)?.klice ?? [];
    const mine = gaps.filter(g => keys.includes(g.key.split(':')[0]));
    if (id === 'import') return written ? 'ok' : blockers.length ? 'chyba' : 'pozor';
    if (mine.some(g => g.level === 'blocker')) return 'chyba';
    if (mine.length) return 'pozor';
    return 'ok';
  };
  const krokIndex = KROKY.findIndex(k => k.id === krok);
  const jdi = (id: string) => { setKrok(id); window.requestAnimationFrame(() => document.querySelector('.np-step-body')?.scrollTo({ top: 0 })); };
  const mainImg = local.images.find(img => img.main)?.url ?? local.images[0]?.url;
  const czk = local.prices[source] ?? '';

  return (
    <div className="np-main">
      <div className="np-head">
        <span className="np-head-title">{local.langs[source]?.title || 'Nový produkt'}</span>
        {local.code ? <code className="np-head-code">{local.code}</code> : null}
        {local.naEshopu ? <span className="np-state done"><Icon name="check" size={12} /> na e-shopu</span> : null}
        <span style={{ flex: 1 }} />
        <button className="btn ghost" disabled={!local.langs[source]?.title?.trim()} onClick={() => setSerie(true)}
          data-tip="Stejný produkt v dalších barvách: kódy a slovo, které se v textech a parametrech nahradí">
          <Icon name="copy" size={14} /> Série variant
        </button>
        <button className="btn ghost" onClick={() => run('delete', async () => {
          if (!window.confirm('Zahodit rozdělaný produkt?')) return;
          await api.newProduct.remove(local.id);
          await onReload();
        })}>
          <Icon name="trash" size={14} /> Zahodit
        </button>
      </div>

      {/* Kroky: každý se stavem — hotové, chybí něco povinného, doporučení */}
      <nav className="np-stepper">
        {KROKY.map((k, i) => {
          const st = stepState(k.id);
          return (
            <button key={k.id} className={`np-stepper-item ${krok === k.id ? 'on' : ''} ${st}`} onClick={() => jdi(k.id)}>
              <span className="np-stepper-no">{st === 'ok' ? <Icon name="check" size={11} /> : st === 'chyba' ? '!' : i + 1}</span>
              <span>{k.nazev}</span>
            </button>
          );
        })}
      </nav>

      <div className="np-cols">
        <div className="np-form np-step-body">
          {krok === 'zaklad' && (
            <>
              <Basics draft={local} state={state} onPatch={push} toast={toast} work={work}
                run={run} onLoaded={setLocal} />
              <CategoryPicker draft={local} onPatch={push} toast={toast} />
            </>
          )}
          {krok === 'fotky' && (
            <>
              <FotkyKrok draft={local} onPatch={push} toast={toast} />
              <ImagesCard draft={local} onPatch={push} toast={toast} work={work} run={run} />
            </>
          )}
          {krok === 'texty' && (
            <TextsCard draft={local} state={state} lang={source} onPatch={push} toast={toast}
              work={work} run={run} />
          )}
          {krok === 'parametry' && (
            <ParamsCard draft={local} state={state} onPatch={push} toast={toast}
              work={work} run={run} />
          )}
          {krok === 'jazyky' && (
            <>
              <JazykyKrok draft={local} state={state} lang={lang} setLang={setLang} work={work} step={step}
                saved={saved} blockers={blockers.length}
                onTranslate={() => run('complete', async () => {
                  if (!saved) {
                    const first = await api.newProduct.toCatalog(local.id);
                    setLocal(first.draft);
                  }
                  const out = await api.newProduct.complete(local.code);
                  if (out.draft) setLocal(out.draft);
                  await onReload();
                  toast(out.errors.length
                    ? `Hotovo, ale ${out.errors.length}× to nevyšlo: ${out.errors[0]}`
                    : 'SEO, texty pro Google i překlady jsou dopsané.');
                })} />
              {lang !== source && (
                <TextsCard draft={local} state={state} lang={lang} onPatch={push} toast={toast}
                  work={work} run={run} />
              )}
            </>
          )}
          {krok === 'import' && (
            <section className="np-box">
              <h4><Icon name="check" size={14} /> Kontrola</h4>
              {gaps.length === 0 ? (
                <p className="np-side-ok"><Icon name="check" size={13} /> Všechno vyplněné a zkontrolované.</p>
              ) : (
                <ul className="np-gaps big">
                  {gaps.map(one => (
                    <li key={one.key}>
                      <button className={one.level} onClick={() => jdi(krokPro(one.key))}>
                        <Icon name={one.level === 'blocker' ? 'alert' : 'minus'} size={12} />
                        {one.label}
                        <span className="np-gap-step">{KROKY.find(k => k.id === krokPro(one.key))?.nazev}</span>
                      </button>
                    </li>
                  ))}
                </ul>
              )}

              <h4 style={{ marginTop: 18 }}><Icon name="upload" size={14} /> Do e-shopu</h4>
              <ol className="np-steps">
                <li className={saved ? 'done' : 'now'}>
                  <button className={`btn ${saved ? 'ghost' : 'primary'}`}
                    disabled={!!work || blockers.length > 0 || saved}
                    onClick={() => run('save', async () => {
                      const out = await api.newProduct.toCatalog(local.id);
                      setLocal(out.draft);
                      await onReload();
                      toast(`${out.code} je v katalogu.`);
                    })}>
                    {work === 'save' ? <span className="spinner-inline" /> : <Icon name="save" size={14} />}
                    {' '}Uložit do katalogu
                  </button>
                  {blockers.length > 0 && <p className="desc">Nejdřív doplň povinné: {blockers.map(b => b.label).join(', ')}.</p>}
                </li>
                <li className={written ? 'done' : (saved ? 'now' : '')}>
                  <button className="btn ghost" disabled={!!work || !saved}
                    onClick={() => jdi('jazyky')}>
                    <Icon name="globe" size={14} /> {written ? 'Jazyky jsou hotové' : 'Dopsat SEO, Google a překlady'}
                  </button>
                </li>
                <li className={written ? 'now' : ''}>
                  <div className="np-two">
                    <button className="btn ghost" disabled={!!work || !saved}
                      onClick={() => run('xml', async () => {
                        const out = await api.ptrans.export({
                          codes: [local.code], mode: 'full', state: 'current', includeSource: true
                        });
                        toast(out ? `Uloženo do ${out.path}` : 'Uložení se zrušilo.');
                      })}>
                      <Icon name="download" size={14} /> XML
                    </button>
                    <button className="btn primary" disabled={!!work || !saved}
                      onClick={() => run('import', async () => {
                        const out = await api.newProduct.openImport(local.code);
                        toast(out.note);
                      })}>
                      {work === 'import' ? <span className="spinner-inline" /> : <Icon name="upload" size={14} />}
                      {' '}Do administrace
                    </button>
                  </div>
                  {work === 'import' && step ? <p className="np-step">{step}</p> : null}
                  <p className="desc">
                    Import nespustím — poslední kliknutí je na tobě. {local.naEshopu
                      ? 'Produkt už je ve feedu — je na e-shopu.'
                      : 'Až produkt bude ve feedu, objeví se tu „na e-shopu".'}
                  </p>
                </li>
              </ol>
            </section>
          )}

          <div className="np-step-nav">
            <button className="btn ghost" disabled={krokIndex <= 0} onClick={() => jdi(KROKY[krokIndex - 1].id)}>
              <Icon name="chevLeft" size={13} /> {krokIndex > 0 ? KROKY[krokIndex - 1].nazev : 'Zpět'}
            </button>
            <span style={{ flex: 1 }} />
            {krokIndex < KROKY.length - 1 && (
              <button className="btn primary" onClick={() => jdi(KROKY[krokIndex + 1].id)}>
                {KROKY[krokIndex + 1].nazev} <Icon name="chevRight" size={13} />
              </button>
            )}
          </div>
        </div>

        <aside className="np-side">
          {/* Náhled: jak bude produkt vypadat ve výpisu e-shopu */}
          <div className="np-preview">
            {mainImg ? <img src={mainImg} alt="" /> : <span className="np-preview-noimg"><Icon name="image" size={22} /></span>}
            <b>{local.langs[source]?.title || 'Bez názvu'}</b>
            <span className="np-preview-price">{czk ? `${czk} Kč` : 'cena chybí'}</span>
            <p>{(local.langs[source]?.short || '').replace(/<[^>]+>/g, ' ').slice(0, 160) || 'Krátký popis chybí.'}</p>
          </div>

          <h4>Co ještě chybí</h4>
          {gaps.length === 0 ? (
            <p className="np-side-ok"><Icon name="check" size={13} /> Všechno vyplněné.</p>
          ) : (
            <ul className="np-gaps">
              {gaps.map(one => (
                <li key={one.key}>
                  <button className={one.level} onClick={() => jdi(krokPro(one.key))}>
                    <Icon name={one.level === 'blocker' ? 'alert' : 'minus'} size={12} />
                    {one.label}
                  </button>
                </li>
              ))}
            </ul>
          )}
        </aside>
      </div>
      {serie && <SerieDialog draft={local} toast={toast} onClose={() => setSerie(false)}
        onDone={async () => { setSerie(false); await onReload(); }} />}
    </div>
  );
}

/** Kroky nového produktu a které chybějící věci do kterého patří */
const KROKY: { id: string; nazev: string; klice: string[] }[] = [
  { id: 'zaklad', nazev: 'Založení', klice: ['code', 'price', 'category'] },
  { id: 'fotky', nazev: 'Fotky', klice: ['images', 'main-image', 'upload', 'library'] },
  { id: 'texty', nazev: 'Texty', klice: ['title', 'short', 'long', 'seo', 'google', 'template-same', 'template-left'] },
  { id: 'parametry', nazev: 'Parametry', klice: ['params'] },
  { id: 'jazyky', nazev: 'Jazyky', klice: ['lang', 'stale'] },
  { id: 'import', nazev: 'Kontrola a import', klice: [] }
];

function krokPro(key: string): string {
  const k = key.split(':')[0];
  return KROKY.find(one => one.klice.includes(k))?.id ?? 'import';
}

/* ---------- fotky z knihovny ---------- */

/**
 * Fotky z knihovny fotek produktů (Patrik, 19. 12.): produkt, který se teprve
 * zakládá, má fotky pod svým kódem v knihovně. Tady se nahrají do souborů
 * e-shopu a jejich adresy jdou do importu — produkt vznikne i s fotkami.
 */
function FotkyKrok({ draft, onPatch, toast }: {
  draft: NewProductDraft;
  onPatch: (patch: Partial<NewProductDraft>, now?: boolean) => void;
  toast: (text: string) => void;
}) {
  const [d, setD] = useState<FotkyDetail | null>(null);
  const [busy, setBusy] = useState('');
  const code = draft.code.trim();
  const load = useCallback(() => {
    if (!code) { setD(null); return; }
    api.fotky.detail(code).then(setD).catch(() => setD(null));
  }, [code]);
  useEffect(() => { load(); }, [load]);
  useEffect(() => api.on('fotky:zmena', () => load()), [load]);

  const pouzit = async () => {
    if (!d) return;
    const web = [...d.fotky.web.filter(w => w.hlavni), ...d.fotky.web.filter(w => !w.hlavni)];
    if (!web.length) return;
    setBusy('Nahrávám do souborů na e-shopu — v okně administrace to je vidět');
    try {
      const up = await api.articles.uploadFiles(web.map(w => w.soubor));
      const ok = up.filter(one => one.url);
      onPatch({
        images: [...draft.images.filter(img => !ok.some(o => o.url === img.url)),
          ...ok.map((one, i) => ({ url: one.url, name: one.name, main: draft.images.length === 0 && i === 0 }))]
      }, true);
      await api.fotky.oznacNahrane(code, web.filter(w => ok.some(o => o.name === w.nazev || o.url.includes(w.nazev.replace(/\.webp$/, '')))).map(w => w.nazev), true);
      toast(ok.length === web.length ? `Nahráno ${ok.length} fotek z knihovny — půjdou s importem.`
        : `Nahráno ${ok.length} z ${web.length}; u zbytku se nepodařilo přečíst adresu.`);
    } catch (e: any) {
      toast(e?.message ?? String(e));
    } finally {
      setBusy('');
    }
  };

  if (!code) {
    return (
      <section className="np-box">
        <h4><Icon name="folder" size={14} /> Fotky z knihovny</h4>
        <p className="desc">Nejdřív vyplň kód v kroku Založení — fotky se v knihovně řadí podle kódu.</p>
      </section>
    );
  }
  const foceni = d?.fotky.foceni.length ?? 0;
  const upravene = d?.fotky.upravene.length ?? 0;
  const web = d?.fotky.web ?? [];
  return (
    <section className="np-box">
      <h4>
        <Icon name="folder" size={14} /> Fotky z knihovny
        <span className="np-count">{web.length}</span>
        <button className="btn ghost np-right" onClick={() => void api.tool.open('fotky', code)}>
          <Icon name="folder" size={13} /> Otevřít ve Fotkách produktů
        </button>
      </h4>
      {!foceni && !upravene && !web.length ? (
        <div className="np-fotky-stav">
          <Icon name="camera" size={16} />
          <span><b>{code}</b> ještě není nafocený. Ve focení vyber produkt (klávesa P) a zadej <code>{code}</code> — snímky půjdou rovnou do knihovny.</span>
          <button className="btn ghost" onClick={() => void api.tool.open('shoot')}>Otevřít focení</button>
        </div>
      ) : !web.length ? (
        <div className="np-fotky-stav">
          <Icon name="pen" size={16} />
          <span>Nafoceno {foceni}, upraveno {upravene}. Pro web zatím nic — ve Fotkách produktů je uprav ve Photoshopu a převeď pro web.</span>
        </div>
      ) : (
        <>
          <div className="np-fotky-web">
            {web.map(w => <FotoNahled key={w.nazev} soubor={w.soubor} hlavni={w.hlavni} nahrano={!!w.nahrano} />)}
          </div>
          <div className="np-two">
            <button className="btn primary" disabled={!!busy} onClick={pouzit}>
              {busy ? <span className="spinner-inline" /> : <Icon name="upload" size={14} />} Použít fotky z knihovny
            </button>
          </div>
          {busy ? <p className="np-step">{busy}</p> : <p className="desc">Titulní fotka z knihovny bude první. Nahrají se do souborů e-shopu a půjdou s importem produktu.</p>}
        </>
      )}
    </section>
  );
}

function FotoNahled({ soubor, hlavni, nahrano }: { soubor: string; hlavni: boolean; nahrano: boolean }) {
  const [url, setUrl] = useState('');
  useEffect(() => { api.fotky.nahled(soubor, 200).then(setUrl).catch(() => {}); }, [soubor]);
  return (
    <span className={`np-fotka ${hlavni ? 'main' : ''}`}>
      {url ? <img src={url} alt="" /> : null}
      {hlavni && <em>titulní</em>}
      {nahrano && <i>v produktu</i>}
    </span>
  );
}

/* ---------- jazyky vedle sebe ---------- */

const POLE_JAZYKU: { key: keyof NewProductTexts; label: string }[] = [
  { key: 'title', label: 'Název' },
  { key: 'short', label: 'Krátký popis' },
  { key: 'long', label: 'Dlouhý popis' },
  { key: 'seo_title', label: 'SEO titulek' },
  { key: 'seo_desc', label: 'SEO popis' },
  { key: 'google_title', label: 'Google titulek' },
  { key: 'google_desc', label: 'Google popis' }
];

/**
 * Jazyky vedle sebe — pole po poli, čeština a překlady.
 *
 * Překlad, který vznikl z dřívější češtiny, svítí jako zastaralý; dřív se
 * na rozdíl přišlo až na e-shopu (česky „bordó", slovensky ještě „modrá").
 */
function JazykyKrok({ draft, state, lang, setLang, work, step, saved, blockers, onTranslate }: {
  draft: NewProductDraft;
  state: NewProductState;
  lang: string;
  setLang: (lang: string) => void;
  work: string;
  step: string;
  saved: boolean;
  blockers: number;
  onTranslate: () => void;
}) {
  const source = state.sourceLang;
  const targets = state.langs.filter(l => l !== source);
  const text = (v: string) => String(v ?? '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
  /* Zastaralá pole posílá hlavní proces v klíči chybějící věci: stale:sk:title,short */
  const stareMapa = new Map<string, Set<string>>();
  for (const g of draft.gaps ?? []) {
    const [k, l, pole] = g.key.split(':');
    if (k === 'stale' && l) stareMapa.set(l, new Set((pole ?? '').split(',').filter(Boolean)));
  }
  const zastarale = (l: string, field: string) => !!stareMapa.get(l)?.has(field);
  const chybi = targets.some(l => !draft.langs[l]?.title?.trim());
  const stare = targets.some(l => POLE_JAZYKU.some(p => zastarale(l, p.key)));
  return (
    <section className="np-box">
      <h4>
        <Icon name="globe" size={14} /> Jazyky vedle sebe
        <span style={{ flex: 1 }} />
        <button className="btn primary" disabled={!!work || blockers > 0} onClick={onTranslate}
          data-tip={saved ? 'Dopíše SEO a texty pro Google a přeloží do ostatních jazyků' : 'Uloží do katalogu, dopíše SEO a texty pro Google a přeloží'}>
          {work === 'complete' ? <span className="spinner-inline" /> : <Icon name="sparkles" size={14} />}
          {' '}{chybi ? 'Dopsat a přeložit' : stare ? 'Přeložit znovu' : 'Přeložit znovu vše'}
        </button>
      </h4>
      {work === 'complete' && step ? <p className="np-step">{step}</p> : null}
      {blockers > 0 && <p className="desc">Překlad jde až s vyplněným Založením a Texty (povinné věci).</p>}
      <div className="np-jazyky" style={{ gridTemplateColumns: `130px repeat(${1 + targets.length}, minmax(0, 1fr))` }}>
        <span className="np-jazyky-h" />
        {[source, ...targets].map(l => (
          <button key={l} className={`np-jazyky-h ${lang === l ? 'on' : ''}`} onClick={() => setLang(l)}
            data-tip={l === source ? 'Zdrojový jazyk — píše se v kroku Texty' : `Upravit ${l.toUpperCase()} pod tabulkou`}>
            {l.toUpperCase()}{l !== source && lang === l ? ' · upravuješ' : ''}
          </button>
        ))}
        {POLE_JAZYKU.map(p => (
          <Fragment key={p.key}>
            <span className="np-jazyky-pole">{p.label}</span>
            {[source, ...targets].map(l => {
              const v = text((draft.langs[l] as any)?.[p.key] ?? '');
              const stary = l !== source && zastarale(l, p.key);
              return (
                <span key={l} className={`np-jazyky-bunka ${!v ? 'prazdne' : ''} ${stary ? 'stary' : ''}`}>
                  {stary && <em className="np-stary"><Icon name="alert" size={11} /> zastaralý překlad</em>}
                  {v ? (p.key === 'long' ? `${v.slice(0, 220)}${v.length > 220 ? '…' : ''}` : v) : '—'}
                </span>
              );
            })}
          </Fragment>
        ))}
      </div>
      <p className="desc">Klikni na jazyk v záhlaví a pod tabulkou ho můžeš upravit. Ruční oprava označí pole jako zkontrolované.</p>
    </section>
  );
}

/* ---------- série variant ---------- */

function SerieDialog({ draft, toast, onClose, onDone }: {
  draft: NewProductDraft;
  toast: (text: string) => void;
  onClose: () => void;
  onDone: () => void;
}) {
  const [z, setZ] = useState('');
  const [rows, setRows] = useState<{ code: string; na: string }[]>([{ code: '', na: '' }]);
  const [busy, setBusy] = useState(false);

  /* Kódy navrhnout v řadě za tímhle produktem */
  useEffect(() => {
    if (!draft.code.trim()) return;
    api.newProduct.nextCode(draft.code).then(next => setRows([{ code: next, na: '' }])).catch(() => {});
  }, [draft.code]);

  const pridej = async () => {
    const last = rows[rows.length - 1]?.code || draft.code;
    const next = last ? await api.newProduct.nextCode(last).catch(() => '') : '';
    const bump = (c: string) => { const m = /^(.*?)(\d+)$/.exec(c); return m ? `${m[1]}${String(Number(m[2]) + 1).padStart(m[2].length, '0')}` : ''; };
    setRows(r => [...r, { code: rows.some(x => x.code === next) ? bump(last) : next, na: '' }]);
  };

  const zalozit = async () => {
    setBusy(true);
    try {
      const made = await api.newProduct.series(draft.id, rows.filter(r => r.code.trim()).map(r => ({ code: r.code.trim(), z, na: r.na })));
      toast(`Založeno ${made.length} ${made.length === 1 ? 'produkt' : made.length < 5 ? 'produkty' : 'produktů'} — najdeš je vlevo.`);
      onDone();
    } catch (e: any) {
      toast(e?.message ?? String(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="overlay" onMouseDown={e => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="modal np-serie">
        <div className="modal-head">
          <span className="modal-title"><Icon name="copy" size={15} /> Série variant z {draft.code || 'tohoto produktu'}</span>
          <span style={{ flex: 1 }} />
          <button className="icon-btn" onClick={onClose}><Icon name="x" size={16} /></button>
        </div>
        <div className="modal-body">
          <p className="desc">
            Každý řádek založí nový rozpracovaný produkt se stejnými kategoriemi, parametry, cenou a českými texty.
            Slovo z prvního políčka se v textech i parametrech nahradí slovem z řádku. Překlady se udělají
            z nové češtiny, fotky si každý najde podle kódu v knihovně.
          </p>
          <label className="np-field">
            <span>Nahradit v textech</span>
            <input value={z} onChange={e => setZ(e.target.value)} placeholder="např. bordó" />
            <em className="np-hint">velké písmeno na začátku věty zůstane</em>
          </label>
          <div className="np-serie-rows">
            {rows.map((r, i) => (
              <div key={i} className="np-serie-row">
                <input value={r.code} placeholder="Kód" onChange={e => setRows(x => x.map((y, j) => (j === i ? { ...y, code: e.target.value.toUpperCase() } : y)))} />
                <input value={r.na} placeholder={z ? `místo „${z}"` : 'nové slovo'} onChange={e => setRows(x => x.map((y, j) => (j === i ? { ...y, na: e.target.value } : y)))} />
                <button className="icon-btn" onClick={() => setRows(x => x.filter((_, j) => j !== i))} disabled={rows.length < 2}><Icon name="trash" size={14} /></button>
              </div>
            ))}
            <button className="btn ghost" onClick={() => void pridej()}><Icon name="plus" size={13} /> Další varianta</button>
          </div>
        </div>
        <div className="modal-foot">
          <span style={{ flex: 1 }} />
          <button className="btn ghost" onClick={onClose}>Zrušit</button>
          <button className="btn primary" disabled={busy || !rows.some(r => r.code.trim())} onClick={() => void zalozit()}>
            {busy ? <span className="spinner-inline" /> : null} Založit {rows.filter(r => r.code.trim()).length}
          </button>
        </div>
      </div>
    </div>
  );
}

/* ---------- 1. základ ---------- */

const CURRENCY_LABEL: Record<string, string> = {
  CZK: 'Kč', EUR: '€', USD: '$', GBP: '£', PLN: 'zł'
};

/**
 * Ceny se zadávají po měnách, ne po jazycích: slovenský i anglický e-shop
 * prodávají v eurech a dvě stejná políčka „€" svádějí vyplnit jen jedno.
 */
function priceGroups(state: NewProductState): { currency: string; label: string; langs: string[] }[] {
  const out: { currency: string; label: string; langs: string[] }[] = [];
  for (const lang of state.langs) {
    const currency = state.currencies[lang] || `?${lang}`;
    const found = out.find(one => one.currency === currency);
    if (found) found.langs.push(lang);
    else out.push({
      currency,
      label: CURRENCY_LABEL[currency] ?? currency.replace(/^\?/, '').toUpperCase(),
      langs: [lang]
    });
  }
  return out;
}

function Basics({ draft, state, onPatch, toast, work, run, onLoaded }: {
  draft: NewProductDraft;
  state: NewProductState;
  onPatch: (patch: Partial<NewProductDraft>, now?: boolean) => void;
  toast: (text: string) => void;
  work: string;
  run: (key: string, fn: () => Promise<void>) => Promise<void>;
  onLoaded: (draft: NewProductDraft) => void;
}) {
  const [clash, setClash] = useState<{ taken: boolean; title: string } | null>(null);
  const [search, setSearch] = useState('');
  const [hits, setHits] = useState<PtransProduct[]>([]);
  const [dalsi, setDalsi] = useState('');

  /* Kód v řadě za předlohou (PMKV92 → první volný PMKV93…) */
  useEffect(() => {
    if (draft.code.trim() || !draft.templateCode) { setDalsi(''); return; }
    api.newProduct.nextCode(draft.templateCode).then(setDalsi).catch(() => setDalsi(''));
  }, [draft.code, draft.templateCode]);

  useEffect(() => {
    if (!draft.code.trim()) { setClash(null); return; }
    let alive = true;
    const id = window.setTimeout(async () => {
      const out = await api.newProduct.checkCode(draft.code, draft.id);
      if (alive) setClash(out);
    }, 300);
    return () => { alive = false; window.clearTimeout(id); };
  }, [draft.code, draft.id, draft.state]);

  useEffect(() => {
    if (!search.trim()) { setHits([]); return; }
    let alive = true;
    const id = window.setTimeout(async () => {
      const page = await api.ptrans.list({ search: search.trim(), limit: 8, onlyActive: true });
      if (alive) setHits(page.rows);
    }, 250);
    return () => { alive = false; window.clearTimeout(id); };
  }, [search]);

  return (
    <section className="np-box" id="np-zaklad">
      <h4><Icon name="bag" size={14} /> Základ</h4>

      <div className="np-basics">
        <label className="np-field np-code">
          <span>Kód produktu</span>
          <input value={draft.code} placeholder="KR00123"
            className={clash?.taken ? 'bad' : ''}
            onChange={e => onPatch({ code: e.target.value })} />
          {clash?.taken
            ? <em className="np-warn"><Icon name="alert" size={12} /> Má ho „{clash.title}"</em>
            : draft.code.trim() ? <em className="np-good">volný</em>
              : dalsi ? (
                <button type="button" className="link np-rate" onClick={() => onPatch({ code: dalsi }, true)}>
                  další v řadě: {dalsi} — použít
                </button>
              ) : <em className="np-hint">povinné</em>}
        </label>

        {/*
          * Jen cena v korunách (Patrik, 19. 12.): euro si e-shop dopočítá sám,
          * aplikace ho při importu neřeší.
          */}
        {priceGroups(state).filter(group => group.langs.includes(state.sourceLang)).map(group => {
          const value = draft.prices[group.langs[0]] ?? '';
          const set = (next: string) => {
            const prices = { ...draft.prices };
            for (const lang of group.langs) prices[lang] = next;
            onPatch({ prices });
          };
          return (
            <label key={group.currency} className="np-field np-price">
              <span>Cena ({group.label})</span>
              <input value={value} inputMode="decimal" onChange={e => set(e.target.value)} />
              <em className="np-hint">s DPH · eura dopočítá e-shop</em>
            </label>
          );
        })}

        <label className="np-field">
          <span>Značka</span>
          <input value={draft.manufacturer} onChange={e => onPatch({ manufacturer: e.target.value })} />
        </label>

        <label className="np-field">
          <span>EAN</span>
          <input value={draft.ean} onChange={e => onPatch({ ean: e.target.value })} />
          <em className="np-hint">nepovinné</em>
        </label>
      </div>

      <div className="np-template">
        <span className="np-label"><Icon name="copy" size={13} /> Předloha</span>
        {draft.templateCode ? (
          <span className="np-template-set">
            <code>{draft.templateCode}</code>
            <button className="link" onClick={() => onPatch({ templateCode: '' }, true)}>odpojit</button>
          </span>
        ) : (
          <div className="np-pick">
            <input value={search} onChange={e => setSearch(e.target.value)}
              placeholder="Najdi podobný produkt — natáhnou se texty, parametry i kategorie" />
            {work === 'template' ? <span className="spinner-inline np-pick-spin" /> : null}
            {hits.length ? (
              <ul className="np-hits">
                {hits.map(one => (
                  <li key={one.code}>
                    <button disabled={!!work} onClick={() => run('template', async () => {
                      const out = await api.newProduct.template(draft.id, one.code);
                      onLoaded(out.draft);
                      setSearch('');
                      setHits([]);
                      toast(out.note
                        || `Z ${one.code} natažené texty · ${out.specifics.length}× je v nich něco specifického pro předlohu.`);
                    })}>
                      {one.image ? <img src={one.image} alt="" /> : <span className="np-hit-noimg" />}
                      <span className="np-hit-title">{one.title}</span>
                      <code>{one.code}</code>
                    </button>
                  </li>
                ))}
              </ul>
            ) : null}
          </div>
        )}
      </div>

      <p className="desc">Zásoba se sem nepíše — vyplníš ji v administraci a import ji nepřepíše.</p>
    </section>
  );
}

/* ---------- 2. kategorie ---------- */

interface CatNode extends ShopCategoryItem {
  children: CatNode[];
}

function buildTree(items: ShopCategoryItem[]): CatNode[] {
  const byId = new Map<string, CatNode>();
  for (const one of items) byId.set(one.id, { ...one, children: [] });
  const roots: CatNode[] = [];
  for (const one of byId.values()) {
    const parent = one.parentId ? byId.get(one.parentId) : undefined;
    if (parent) parent.children.push(one); else roots.push(one);
  }
  return roots;
}

function CategoryPicker({ draft, onPatch, toast }: {
  draft: NewProductDraft;
  onPatch: (patch: Partial<NewProductDraft>, now?: boolean) => void;
  toast: (text: string) => void;
}) {
  const [tree, setTree] = useState<ShopCategoryTree | null>(null);
  const [busy, setBusy] = useState(false);
  const [filter, setFilter] = useState('');
  const [open, setOpen] = useState<Record<string, boolean>>({});

  const load = useCallback(async (refresh = false) => {
    setBusy(true);
    try { setTree(await api.newProduct.categories(refresh)); }
    catch (e: any) { toast(e?.message ?? String(e)); }
    finally { setBusy(false); }
  }, [toast]);

  useEffect(() => { load(false).catch(() => { /* nic */ }); }, [load]);

  // Nabízejí se jen kategorie se zbožím — do stránek v menu by se dalo pověsit
  // zboží a v e-shopu by pak nebylo nikde
  const roots = useMemo(
    () => buildTree((tree?.items ?? []).filter(one => one.holdsProducts)),
    [tree]
  );

  const q = filter.trim().toLowerCase();
  const chosen = new Set(draft.categories);

  const toggle = (code: string) => {
    const has = chosen.has(code);
    const categories = has
      ? draft.categories.filter(one => one !== code)
      : [...draft.categories, code];
    const main = has && draft.mainCategory === code ? (categories[0] ?? '') : draft.mainCategory;
    onPatch({ categories, mainCategory: main || categories[0] || '' }, true);
  };

  const nameOf = (one: CatNode) => one.names.cz || one.code;

  /** Kolik vybraných je pod uzlem (i v něm samotném). */
  const countIn = (node: CatNode): number =>
    (chosen.has(node.code) ? 1 : 0) + node.children.reduce((sum, kid) => sum + countIn(kid), 0);

  const matches = (node: CatNode): boolean =>
    !q || node.path.toLowerCase().includes(q) || node.children.some(matches);

  const render = (node: CatNode, depth: number): JSX.Element | null => {
    if (!matches(node)) return null;
    const on = chosen.has(node.code);
    const inside = countIn(node);
    // Rozbalí se samo tam, kde něco je: vybraná podkategorie schovaná
    // v zabalené větvi by vypadala, že vybraná není
    const shown = open[node.code] ?? (!!q || inside > 0);
    return (
      <li key={node.code}>
        <div className="np-cat" style={{ paddingLeft: depth * 18 }}>
          {node.children.length ? (
            <button className={`np-cat-toggle ${shown ? 'open' : ''}`}
              onClick={() => setOpen(o => ({ ...o, [node.code]: !shown }))}>
              <Icon name="chevDown" size={12} />
            </button>
          ) : <span className="np-cat-toggle empty" />}

          <label>
            <input type="checkbox" checked={on} onChange={() => toggle(node.code)} />
            <span>{nameOf(node)}</span>
          </label>

          {on ? (
            <button className={`np-main-cat ${draft.mainCategory === node.code ? 'on' : ''}`}
              onClick={() => onPatch({ mainCategory: node.code }, true)}
              title="Hlavní kategorie určuje adresu produktu a drobečkovou navigaci">
              <Icon name="star" size={11} /> hlavní
            </button>
          ) : inside && !shown ? <span className="np-cat-count">{inside}</span> : null}
        </div>
        {shown && node.children.length ? (
          <ul>{node.children.map(kid => render(kid, depth + 1))}</ul>
        ) : null}
      </li>
    );
  };

  const picked = (tree?.items ?? []).filter(one => chosen.has(one.code));

  return (
    <section className="np-box" id="np-kategorie">
      <h4>
        <Icon name="folder" size={14} /> Kategorie
        <span className="np-count">{picked.length}</span>
        <button className="link np-right" disabled={busy} onClick={() => load(true)}>
          {busy ? 'načítám…' : 'načíst z e-shopu'}
        </button>
      </h4>

      {!tree ? (
        <p className="ig-muted">Adresu exportu kategorií vyplň v Nastavení → AI.</p>
      ) : (
        <>
          {picked.length ? (
            <div className="np-chosen">
              {picked.map(one => (
                <span key={one.code} title={one.path}
                  className={`np-chip-cat ${draft.mainCategory === one.code ? 'main' : ''}`}>
                  {draft.mainCategory === one.code ? <Icon name="star" size={11} /> : null}
                  <span>{one.names.cz || one.code}</span>
                  <button onClick={() => toggle(one.code)}><Icon name="x" size={11} /></button>
                </span>
              ))}
            </div>
          ) : null}

          <input className="np-filter" value={filter} onChange={e => setFilter(e.target.value)}
            placeholder="Hledat kategorii" />
          <ul className="np-cats">{roots.map(one => render(one, 0))}</ul>
        </>
      )}
    </section>
  );
}

/* ---------- 3. texty ---------- */

const FIELD_LABELS: Record<string, string> = {
  title: 'Název', short: 'Krátký popis', long: 'Dlouhý popis'
};

/** Kratší podoba do štítků — „Modrá" se stejným zněním bývá ve dvou polích. */
const FIELD_SHORT: Record<string, string> = {
  title: 'název', short: 'krátký', long: 'dlouhý'
};

function TextsCard({ draft, state, lang, onPatch, toast, work, run }: {
  draft: NewProductDraft;
  state: NewProductState;
  lang: string;
  onPatch: (patch: Partial<NewProductDraft>, now?: boolean) => void;
  toast: (text: string) => void;
  work: string;
  run: (key: string, fn: () => Promise<void>) => Promise<void>;
}) {
  const source = state.sourceLang;
  const [changes, setChanges] = useState<NewProductChange[] | null>(null);
  const [picked, setPicked] = useState<{ field: 'short' | 'long'; text: string } | null>(null);
  const [hint, setHint] = useState('');
  const fields = useRef<Record<string, HtmlFieldHandle | null>>({});

  const texts = draft.langs[lang] ?? EMPTY;
  const setText = (field: keyof NewProductTexts, value: string, now = false) =>
    onPatch({ langs: { ...draft.langs, [lang]: { ...texts, [field]: value } } }, now);

  /*
   * Specifika se hlídají jen ve zdrojovém jazyce — v překladech se stejně
   * přepisují spolu s ním. Za vyřešené se bere to, co v poli doopravdy není;
   * odškrtnout rukou nejde, aby se to nedalo odbýt.
   */
  const specifics = lang === source ? draft.specifics : [];
  const left = specifics.filter(one => ((texts as any)[one.field] ?? '').includes(one.text));

  const rewrite = () => run('rewrite', async () => {
    if (!picked) return;
    const handle = fields.current[picked.field];
    if (!handle) return;
    const around = handle.context();
    if (!around.selection.trim()) throw new Error('Výběr už neplatí — označ text znovu.');
    const next = await api.newProduct.rewrite({
      before: around.before, selection: around.selection, after: around.after,
      instruction: hint.trim() || undefined
    });
    if (!handle.replaceSelection(next)) {
      throw new Error('Výběr už neplatí — označ text znovu.');
    }
    setPicked(null);
    setHint('');
  });

  return (
    <section className="np-box" id="np-texty">
      <h4>
        <Icon name="pen" size={14} /> Texty
        <span className="np-count">{lang.toUpperCase()}</span>
      </h4>

      {lang !== source && !texts.title.trim() ? (
        <p className="ig-muted np-lang-note">Doplní se překladem po uložení do katalogu.</p>
      ) : null}

      {specifics.length ? (
        <div className="np-specifics">
          <span className="np-label">
            {left.length ? `Z předlohy zbývá přepsat ${left.length}` : 'Z předlohy je vše přepsané'}
          </span>
          {specifics.map((one, index) => {
            const still = ((texts as any)[one.field] ?? '').includes(one.text);
            return (
              <span key={index} className={`np-chip ${still ? '' : 'done'}`}
                title={`${FIELD_LABELS[one.field] ?? one.field} · ${one.why}`}>
                {still ? null : <Icon name="check" size={11} />}
                <i>{FIELD_SHORT[one.field] ?? one.field}</i>
                {one.text.length > 38 ? `${one.text.slice(0, 38)}…` : one.text}
              </span>
            );
          })}
        </div>
      ) : null}

      <label className="np-field">
        <span>Název</span>
        <div className="np-title-row">
          <input value={texts.title} onChange={e => setText('title', e.target.value)} />
          {draft.templateCode && lang === source ? (
            <button className="btn ghost" disabled={!!work || !texts.title.trim()}
              onClick={() => run('title', async () => {
                const out = await api.newProduct.titleProposal(draft.id, lang);
                setChanges(out);
                if (out.length === 0) toast('Podle nového názvu není v textech co měnit.');
              })}>
              {work === 'title' ? <span className="spinner-inline" /> : <Icon name="brain" size={14} />}
              {' '}Sladit texty s názvem
            </button>
          ) : null}
        </div>
      </label>

      {changes?.length ? (
        <ul className="np-changes">
          {changes.map((one, index) => (
            <li key={index}>
              <span className="np-change-where">{FIELD_LABELS[one.field] ?? one.field}</span>
              <span className="np-change-before">{one.before}</span>
              <Icon name="chevRight" size={12} />
              <span className="np-change-after">{one.after}</span>
              {one.why ? <em>{one.why}</em> : null}
              <button className="btn ghost" onClick={() => {
                const full = (texts as any)[one.field] ?? '';
                if (!full.includes(one.before)) { toast('Text se mezitím změnil — návrh už nesedí.'); return; }
                setText(one.field as keyof NewProductTexts, full.replace(one.before, one.after), true);
                setChanges(list => (list ?? []).filter((_x, i) => i !== index));
              }}>Použít</button>
              <button className="link" onClick={() =>
                setChanges(list => (list ?? []).filter((_x, i) => i !== index))}>Nechat</button>
            </li>
          ))}
        </ul>
      ) : null}

      {(['short', 'long'] as const).map(field => (
        <div key={field} className="np-field">
          <span>{FIELD_LABELS[field]}</span>
          <HtmlField
            ref={el => { fields.current[field] = el; }}
            value={texts[field] ?? ''}
            rows={field === 'long' ? 14 : 6}
            onChange={value => setText(field, value)}
            onSelect={text => setPicked(text.trim() ? { field, text } : null)}
          />
          {/*
            * Nabídka na přepis se ukazuje jen tam, kde je zrovna označeno.
            * Tlačítko, které je vidět pořád a skoro vždy nejde zmáčknout,
            * vypadá jako rozbité.
            */}
          {picked?.field === field ? (
            <div className="np-rewrite">
              <Icon name="sparkles" size={13} />
              <span className="np-rewrite-text">
                „{picked.text.length > 60 ? `${picked.text.slice(0, 60)}…` : picked.text}"
              </span>
              <input value={hint} placeholder="volitelně: jak to přepsat"
                onChange={e => setHint(e.target.value)}
                onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); rewrite(); } }} />
              <button className="btn primary" disabled={!!work}
                onMouseDown={e => e.preventDefault()} onClick={rewrite}>
                {work === 'rewrite' ? <span className="spinner-inline" /> : null} Přepsat
              </button>
            </div>
          ) : null}
        </div>
      ))}

      {/*
        * SEO a Google vedle sebe, titulek nad popisem. Popis je dlouhá věta
        * a na jednom řádku z něj bylo vidět pár slov — porovnat, jestli obě
        * verze říkají totéž, se takhle nedalo.
        */}
      <div className="np-meta">
        <div className="np-meta-col">
          <span className="np-label">SEO</span>
          <input value={texts.seo_title} placeholder="titulek — dopíše se"
            onChange={e => setText('seo_title', e.target.value)} />
          <textarea rows={3} value={texts.seo_desc} placeholder="popis — dopíše se"
            onChange={e => setText('seo_desc', e.target.value)} />
        </div>
        <div className="np-meta-col">
          <span className="np-label">Google Nákupy</span>
          <input value={texts.google_title} placeholder="titulek — dopíše se"
            onChange={e => setText('google_title', e.target.value)} />
          <textarea rows={3} value={texts.google_desc} placeholder="popis — dopíše se"
            onChange={e => setText('google_desc', e.target.value)} />
        </div>
      </div>
    </section>
  );
}

/* ---------- 4. parametry ---------- */

function keyOf(text: string): string {
  return text.trim().toLowerCase().normalize('NFD').replace(/[̀-ͯ]/g, '');
}

/**
 * Políčko s nabídkou.
 *
 * Ne `<input list>`: prohlížeč v něm nabízí jen to, co odpovídá napsanému
 * textu, takže u vyplněného políčka není vidět nic. Tady se tlačítkem
 * otevře **celá** nabídka a psaním se teprve filtruje.
 */
function Suggest({ value, onChange, options, placeholder }: {
  value: string;
  onChange: (value: string) => void;
  options: string[];
  placeholder?: string;
}) {
  const [open, setOpen] = useState(false);
  const [typing, setTyping] = useState(false);
  const box = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const close = (e: MouseEvent) => {
      if (box.current && !box.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('mousedown', close);
    return () => document.removeEventListener('mousedown', close);
  }, [open]);

  const shown = typing && value.trim()
    ? options.filter(one => keyOf(one).includes(keyOf(value)))
    : options;

  return (
    <div className="np-suggest" ref={box}>
      <input value={value} placeholder={placeholder}
        onChange={e => { setTyping(true); setOpen(true); onChange(e.target.value); }}
        onFocus={() => { setTyping(false); setOpen(true); }} />
      <button className="np-suggest-open" tabIndex={-1}
        onMouseDown={e => e.preventDefault()}
        onClick={() => { setTyping(false); setOpen(o => !o); }}>
        <Icon name="chevDown" size={12} />
      </button>
      {open && shown.length ? (
        <ul className="np-suggest-list">
          {shown.slice(0, 60).map(one => (
            <li key={one}>
              <button onMouseDown={e => e.preventDefault()}
                onClick={() => { onChange(one); setOpen(false); setTyping(false); }}>
                {one}
              </button>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}

function ParamsCard({ draft, state, onPatch, toast, work, run }: {
  draft: NewProductDraft;
  state: NewProductState;
  onPatch: (patch: Partial<NewProductDraft>, now?: boolean) => void;
  toast: (text: string) => void;
  work: string;
  run: (key: string, fn: () => Promise<void>) => Promise<void>;
}) {
  const [dict, setDict] = useState<ParamDictionary | null>(null);
  const [known, setKnown] = useState<Record<number, ParamLookup>>({});
  const [ideas, setIdeas] = useState<NewProductParamProposal[] | null>(null);

  const load = useCallback(async () => {
    try { setDict(await api.newProduct.params()); } catch { /* číselník je pomoc, ne podmínka */ }
  }, []);
  useEffect(() => { load(); }, [load]);

  useEffect(() => {
    let alive = true;
    const id = window.setTimeout(async () => {
      const out: Record<number, ParamLookup> = {};
      for (let i = 0; i < draft.params.length; i++) {
        const one = draft.params[i];
        if (!one.name.trim()) continue;
        try { out[i] = await api.newProduct.checkParam(one.name, one.value); } catch { /* nic */ }
      }
      if (alive) setKnown(out);
    }, 400);
    return () => { alive = false; window.clearTimeout(id); };
  }, [draft.params]);

  const names = (dict?.names ?? []).map(one => one.langs.cz ?? one.key);
  const valuesFor = (name: string) => (dict?.values ?? [])
    .filter(one => one.nameKey === keyOf(name))
    .map(one => one.langs.cz ?? one.key);

  const set = (index: number, patch: { name?: string; value?: string }) =>
    onPatch({ params: draft.params.map((one, i) => i === index ? { ...one, ...patch } : one) });

  const add = (name = '', value = '') =>
    onPatch({ params: [...draft.params, { name, value }] }, true);

  return (
    <section className="np-box" id="np-parametry">
      <h4>
        <Icon name="sliders" size={14} /> Parametry
        <span className="np-count">{draft.params.length}</span>
        <button className="btn ghost np-right" disabled={!!work}
          onClick={() => run('params', async () => {
            const out = await api.newProduct.proposeParams(draft.id);
            setIdeas(out);
            if (out.length === 0) toast('Z popisu se nedá vyčíst žádný další parametr.');
          })}>
          {work === 'params' ? <span className="spinner-inline" /> : <Icon name="brain" size={14} />}
          {' '}Vyčíst z popisu
        </button>
      </h4>

      {ideas?.length ? (
        <ul className="np-ideas">
          {ideas.map((one, index) => (
            <li key={`${one.name}-${index}`}>
              <b>{one.name}</b>
              <span>{one.value}</span>
              {one.known ? null : <em className="np-warn">nový parametr</em>}
              {one.why ? <em>{one.why}</em> : null}
              <button className="btn ghost" onClick={() => {
                add(one.name, one.value);
                setIdeas(list => (list ?? []).filter((_x, i) => i !== index));
              }}>Přidat</button>
              <button className="link" onClick={() =>
                setIdeas(list => (list ?? []).filter((_x, i) => i !== index))}>Ne</button>
            </li>
          ))}
        </ul>
      ) : null}

      {draft.params.length === 0 ? (
        <p className="ig-muted">Zatím žádné. Z předlohy se natáhnou i s hodnotami.</p>
      ) : (
        <ul className="np-params">
          {draft.params.map((one, index) => (
            <li key={index} className={one.fromTemplate ? 'from-template' : ''}>
              <Suggest value={one.name} options={names} placeholder="Barva"
                onChange={name => set(index, { name })} />
              <Suggest value={one.value} options={valuesFor(one.name)} placeholder="zelená"
                onChange={value => set(index, { value })} />
              <ParamState found={known[index]} langs={state.langs} />
              <button className="icon-btn" title="Smazat"
                onClick={() => onPatch({ params: draft.params.filter((_x, i) => i !== index) }, true)}>
                <Icon name="trash" size={13} />
              </button>
            </li>
          ))}
        </ul>
      )}

      <div className="np-row">
        <button className="btn ghost" onClick={() => add()}>
          <Icon name="plus" size={13} /> Přidat ručně
        </button>
        <button className="link" onClick={async () => {
          const out = await api.newProduct.relearnParams();
          await load();
          toast(`Číselník má ${out.names} parametrů a ${out.values} hodnot.`);
        }}>obnovit číselník z feedu</button>
      </div>
    </section>
  );
}

/** Stav parametru proti číselníku z feedu — „nový" je varování před překlepem. */
function ParamState({ found, langs }: { found?: ParamLookup; langs: string[] }) {
  if (!found) return <span className="np-param-state" />;
  if (!found.knownName) {
    return (
      <span className="np-param-state new" title="Takový parametr v e-shopu není — zkontroluj překlep">
        <Icon name="plus" size={11} /> nový
      </span>
    );
  }
  if (!found.knownValue) {
    return <span className="np-param-state half" title="Parametr e-shop zná, tuhle hodnotu ještě ne">nová hodnota</span>;
  }
  const missing = langs.filter(lang => lang !== 'cz' && !(found.value[lang] ?? found.name[lang]));
  return (
    <span className={`np-param-state ${missing.length ? 'half' : 'ok'}`}
      title={missing.length ? `Chybí překlad: ${missing.join(', ').toUpperCase()}` : 'Zná ho e-shop i ve všech jazycích'}>
      <Icon name="check" size={11} /> {missing.length ? missing.join(', ').toUpperCase() : 'zná'}
    </span>
  );
}

/* ---------- 5. obrázky ---------- */

function ImagesCard({ draft, onPatch, toast, work, run }: {
  draft: NewProductDraft;
  onPatch: (patch: Partial<NewProductDraft>, now?: boolean) => void;
  toast: (text: string) => void;
  work: string;
  run: (key: string, fn: () => Promise<void>) => Promise<void>;
}) {
  const [step, setStep] = useState('');

  const pick = () => run('images', async () => {
    const files = await pickForArticle('image');
    if (files.length === 0) return;
    const uploaded = await uploadToShop(files, setStep);
    onPatch({
      images: [...draft.images, ...uploaded.map((one, index) => ({
        url: one.url, name: one.name, main: draft.images.length === 0 && index === 0
      }))]
    }, true);
    setStep('');
    toast(`Nahráno ${uploaded.length} ${uploaded.length === 1 ? 'obrázek' : 'obrázků'}.`);
  });

  const move = (index: number, dir: -1 | 1) => {
    const next = [...draft.images];
    const to = index + dir;
    if (to < 0 || to >= next.length) return;
    [next[index], next[to]] = [next[to], next[index]];
    onPatch({ images: next }, true);
  };

  return (
    <section className="np-box" id="np-obrazky">
      <h4>
        <Icon name="image" size={14} /> Obrázky
        <span className="np-count">{draft.images.length}</span>
        <button className="btn ghost np-right" disabled={!!work} onClick={pick}>
          {work === 'images' ? <span className="spinner-inline" /> : <Icon name="upload" size={14} />}
          {' '}Z počítače
        </button>
      </h4>

      {step ? <p className="np-step">{step}</p> : null}

      {draft.images.length ? (
        <ul className="np-images">
          {draft.images.map((one, index) => (
            <li key={`${one.url ?? one.path}-${index}`} className={one.main ? 'main' : ''}>
              {one.url ? <img src={one.url} alt={one.name} /> : <span className="np-img-wait" />}
              <span className="np-img-name">{one.name}</span>
              <button className={`np-img-main ${one.main ? 'on' : ''}`}
                onClick={() => onPatch({
                  images: draft.images.map((x, i) => ({ ...x, main: i === index }))
                }, true)}>
                <Icon name="star" size={11} /> titulní
              </button>
              <button className="icon-btn np-up" onClick={() => move(index, -1)} title="Nahoru">
                <Icon name="chevDown" size={13} />
              </button>
              <button className="icon-btn" onClick={() => move(index, 1)} title="Dolů">
                <Icon name="chevDown" size={13} />
              </button>
              <button className="icon-btn" title="Odebrat"
                onClick={() => onPatch({ images: draft.images.filter((_x, i) => i !== index) }, true)}>
                <Icon name="trash" size={13} />
              </button>
            </li>
          ))}
        </ul>
      ) : (
        <p className="ig-muted">
          Převedou se na WebP, nahrají na e-shop a adresa se přečte zpátky.
        </p>
      )}
    </section>
  );
}
