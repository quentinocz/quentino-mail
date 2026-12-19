import { useCallback, useEffect, useRef, useState } from 'react';
import type {
  FotkaRole, FotkaSoubor, FotkyDetail, FotkyNastaveni, FotkyPrehled, FotkyProdukt, FotkyStav, FotkyZaloha,
  MediaProductSetup
} from '@shared/types';
import { api } from '../api';
import { toWebp } from '../media';
import { useToast } from '../toast';
import Icon from './Icon';
import HelpButton from './HelpPanel';
import { inToolWindow } from '../toolwindows';

/**
 * Fotky produktů — knihovna po kódech.
 *
 * Patrik (19. 12.): „reálně nikdy nepůjde fotka přímo k produktu, nejprve
 * ji vždy upravujeme ve Photoshopu… chytrá správa nafocených fotek se
 * seskupením podle produktu". Vlevo produkty podle toho, co s nimi je
 * potřeba udělat; vpravo fotky produktu ve čtyřech pruzích tak, jak jimi
 * fotka prochází: z focení → upravené → pro web → na e-shopu.
 */

const STAV: Record<FotkyStav, { text: string; cls: string }> = {
  'k-uprave': { text: 'k úpravě', cls: 'warn' },
  'k-webu': { text: 'k převodu', cls: 'warn' },
  'k-nahrani': { text: 'k nahrání', cls: 'go' },
  'ceka-na-produkt': { text: 'čeká na produkt', cls: 'wait' },
  hotovo: { text: 'hotovo', cls: 'ok' },
  'jen-eshop': { text: 'jen na e-shopu', cls: 'quiet' },
  'bez-fotek': { text: 'bez fotek', cls: 'bad' }
};

const FILTRY: { id: string; text: string; tip: string }[] = [
  { id: 'prace', text: 'K práci', tip: 'Nafocené k úpravě, upravené k převodu, hotové k nahrání' },
  { id: 'ceka-na-produkt', text: 'Čeká na produkt', tip: 'Fotky jsou hotové, produkt na e-shopu ještě není' },
  { id: 'knihovna', text: 'V knihovně', tip: 'Všechno, co má ve knihovně nějakou fotku' },
  { id: 'bez-fotek', text: 'Bez fotek', tip: 'Produkty z katalogu bez jediné fotky' },
  { id: 'vse', text: 'Vše', tip: 'Celý katalog' }
];

const ROLE_TEXT: Record<FotkaRole, { nazev: string; popis: string }> = {
  foceni: { nazev: 'Z focení', popis: 'Originály — RAW i JPEG. Nic se v nich nepřepisuje.' },
  upravene: { nazev: 'Upravené', popis: 'Export z Photoshopu (JPEG, PNG) — objeví se tu sám po uložení.' },
  web: { nazev: 'Pro web', popis: 'WebP s názvem produktu. Pořadí a titulní fotka platí pro nahrání.' },
  eshop: { nazev: 'Záloha z e-shopu', popis: 'Fotky stažené z e-shopu v plné kvalitě.' }
};

const nahledy = new Map<string, string>();

function Nahled({ soubor, sirka = 320 }: { soubor: string; sirka?: number }) {
  const klic = `${soubor}|${sirka}`;
  const [url, setUrl] = useState(nahledy.get(klic) ?? '');
  useEffect(() => {
    let alive = true;
    const hotovy = nahledy.get(klic);
    if (hotovy) { setUrl(hotovy); return; }
    setUrl('');
    api.fotky.nahled(soubor, sirka).then(u => {
      if (u) nahledy.set(klic, u);
      if (alive) setUrl(u);
    }).catch(() => {});
    return () => { alive = false; };
  }, [klic]);
  return url ? <img src={url} alt="" draggable={false} /> : <span className="fo-wait" />;
}

function velikost(b: number): string {
  if (b > 1e9) return `${(b / 1e9).toFixed(1)} GB`;
  if (b > 1e6) return `${(b / 1e6).toFixed(1)} MB`;
  return `${Math.max(1, Math.round(b / 1e3))} kB`;
}

export default function FotkyModal({ onClose, openKod }: { onClose: () => void; openKod?: string | null }) {
  const toast = useToast();
  const okno = inToolWindow();
  const [filtr, setFiltr] = useState('prace');
  const [hledat, setHledat] = useState('');
  const [prehled, setPrehled] = useState<FotkyPrehled | null>(null);
  const [kod, setKod] = useState<string>(openKod || '');
  const [detail, setDetail] = useState<FotkyDetail | null>(null);
  const [nastaveni, setNastaveni] = useState(false);
  const [zaloha, setZaloha] = useState<FotkyZaloha | null>(null);

  const nactiSeznam = useCallback(async () => {
    try { setPrehled(await api.fotky.prehled({ filtr, hledat })); } catch (e: any) { toast(e.message, 'error'); }
  }, [filtr, hledat, toast]);

  const nactiDetail = useCallback(async (k = kod) => {
    if (!k) { setDetail(null); return; }
    try { setDetail(await api.fotky.detail(k)); } catch (e: any) { toast(e.message, 'error'); }
  }, [kod, toast]);

  useEffect(() => { const t = setTimeout(nactiSeznam, hledat ? 250 : 0); return () => clearTimeout(t); }, [nactiSeznam, hledat]);
  useEffect(() => { void nactiDetail(kod); }, [kod]);
  useEffect(() => { if (openKod) setKod(openKod); }, [openKod]);

  /* Photoshop uložil, focení přidalo snímek, záloha doběhla — knihovna se překreslí sama */
  useEffect(() => api.on('fotky:zmena', (p: any) => {
    void nactiSeznam();
    const kody: string[] = p?.kody ?? [];
    if (kod && (!kody.length || kody.includes(kod))) void nactiDetail(kod);
  }), [nactiSeznam, nactiDetail, kod]);
  useEffect(() => {
    api.fotky.stavZalohy().then(setZaloha).catch(() => {});
    return api.on('fotky:zaloha', (z: any) => setZaloha(z));
  }, []);

  /* První otevření: když není co dělat, ukázat celou knihovnu */
  const prvni = useRef(true);
  useEffect(() => {
    if (!prehled || !prvni.current) return;
    prvni.current = false;
    if (filtr === 'prace' && prehled.celkem === 0 && (prehled.souhrn.hotovo || prehled.souhrn['jen-eshop'])) setFiltr('knihovna');
    if (!kod && prehled.polozky[0]) setKod(prehled.polozky[0].kod);
  }, [prehled]);

  return (
    <div className="overlay" onMouseDown={e => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="modal fo-modal">
        <div className="modal-head">
          <span className="modal-title"><Icon name="folder" size={15} /> Fotky produktů</span>
          <HelpButton topic="fotky" />
          <span className="fo-koren" data-tip={prehled?.koren ?? ''}>{prehled?.koren?.split(/[\\/]/).slice(-2).join(' / ')}</span>
          <span style={{ flex: 1 }} />
          {zaloha?.bezi && (
            <span className="fo-zaloha-bezi" data-tip="Záloha fotek z e-shopu">
              <span className="spinner-inline" /> záloha {zaloha.hotovo}/{zaloha.celkem}
            </span>
          )}
          <button className="btn ghost" onClick={() => setNastaveni(true)}>
            <Icon name="settings" size={13} /> Nastavení a záloha
          </button>
          {!okno && <button className="icon-btn" onClick={onClose} data-tip="Zavřít"><Icon name="x" size={16} /></button>}
        </div>

        <div className="fo-body">
          <aside className="fo-list">
            <div className="fo-list-head">
              <div className="ig-search">
                <Icon name="search" size={14} />
                <input value={hledat} onChange={e => setHledat(e.target.value)} placeholder="Kód nebo název — i čtečkou"
                  onKeyDown={e => {
                    if (e.key !== 'Enter') return;
                    const q = hledat.trim();
                    /* Čtečka pošle kód a Enter: přesný kód se otevře, i když ještě nemá složku */
                    const presny = prehled?.polozky.find(p => p.kod.toLowerCase() === q.toLowerCase());
                    if (presny || /^[A-Za-z0-9._-]{3,}$/.test(q)) { setKod(presny?.kod ?? q.toUpperCase()); }
                  }} />
              </div>
              <div className="fo-filtry">
                {FILTRY.map(f => (
                  <button key={f.id} className={filtr === f.id ? 'on' : ''} onClick={() => setFiltr(f.id)} data-tip={f.tip}>
                    {f.text}
                    {f.id === 'prace' && prehled?.souhrn.prace ? <b>{prehled.souhrn.prace}</b> : null}
                    {f.id === 'ceka-na-produkt' && prehled?.souhrn['ceka-na-produkt'] ? <b>{prehled.souhrn['ceka-na-produkt']}</b> : null}
                  </button>
                ))}
              </div>
            </div>
            <div className="fo-list-scroll">
              {prehled && prehled.polozky.length === 0 && (
                <div className="fo-empty-list">
                  {filtr === 'prace'
                    ? 'Nic nečeká. Nafocené produkty se tu objeví samy — ve focení stačí vybrat produkt (klávesa P).'
                    : 'Nic tu není.'}
                </div>
              )}
              {prehled?.polozky.map(p => <Radek key={p.kod} p={p} aktivni={p.kod === kod} onClick={() => setKod(p.kod)} />)}
              {prehled && prehled.celkem > prehled.polozky.length && (
                <div className="fo-empty-list">a dalších {prehled.celkem - prehled.polozky.length} — zúž hledání</div>
              )}
            </div>
          </aside>

          <main className="fo-detail">
            {!kod ? (
              <div className="ar-empty">
                <Icon name="folder" size={30} />
                <b>Vyber produkt</b>
                <p className="ig-muted">Nebo naťukej kód vlevo a Enter — i pro produkt, který na e-shopu ještě není.</p>
              </div>
            ) : !detail ? (
              <div className="fo-empty-list"><span className="spinner-inline" /> Načítám…</div>
            ) : (
              <Produkt d={detail} onZmena={setDetail} onReload={() => { void nactiDetail(kod); void nactiSeznam(); }} />
            )}
          </main>
        </div>
      </div>
      {nastaveni && <Nastaveni zaloha={zaloha} onClose={() => { setNastaveni(false); void nactiSeznam(); }} />}
    </div>
  );
}

function Radek({ p, aktivni, onClick }: { p: FotkyProdukt; aktivni: boolean; onClick: () => void }) {
  const s = STAV[p.stav];
  const co = p.stav === 'k-uprave' ? `${p.kUprave} k úpravě`
    : p.stav === 'k-webu' ? `${p.kWebu} k převodu`
      : p.stav === 'k-nahrani' || p.stav === 'ceka-na-produkt' ? `${p.kNahrani} k nahrání`
        : p.stav === 'jen-eshop' ? `${p.eshopFeed} na e-shopu`
          : p.stav === 'hotovo' ? `${p.pocty.web} pro web` : '';
  return (
    <button className={`fo-item ${aktivni ? 'active' : ''}`} onClick={onClick}>
      <span className="fo-item-img">
        {p.nahledMistni ? <Nahled soubor={p.nahledMistni} sirka={96} /> : p.nahled ? <img src={p.nahled} alt="" /> : <Icon name="image" size={14} />}
      </span>
      <span className="fo-item-text">
        <b>{p.kod}</b>
        <small>{p.nazev || (p.rozpracovany ? 'rozpracovaný nový produkt' : 'není v katalogu')}</small>
      </span>
      <span className="fo-item-side">
        <span className={`fo-stav ${s.cls}`}>{s.text}</span>
        {co && <small>{co}</small>}
      </span>
    </button>
  );
}

/* ==================== detail produktu ==================== */

function Produkt({ d, onZmena, onReload }: { d: FotkyDetail; onZmena: (d: FotkyDetail) => void; onReload: () => void }) {
  const toast = useToast();
  const [vybrane, setVybrane] = useState<Record<FotkaRole, Set<string>>>(() => ({
    foceni: new Set(), upravene: new Set(), web: new Set(), eshop: new Set()
  }));
  const [prace, setPrace] = useState('');
  const [velka, setVelka] = useState<FotkaSoubor | null>(null);
  const [nad, setNad] = useState<FotkaRole | null>(null);

  useEffect(() => { setVybrane({ foceni: new Set(), upravene: new Set(), web: new Set(), eshop: new Set() }); }, [d.kod]);

  const prepni = (role: FotkaRole, nazev: string) => setVybrane(v => {
    const s = new Set(v[role]);
    if (s.has(nazev)) s.delete(nazev); else s.add(nazev);
    return { ...v, [role]: s };
  });
  const zRole = (role: FotkaRole, jen?: (f: FotkaSoubor) => boolean) => {
    const sel = d.fotky[role].filter(f => vybrane[role].has(f.nazev));
    return sel.length ? sel : d.fotky[role].filter(f => (jen ? jen(f) : true));
  };

  const run = async (klic: string, fn: () => Promise<void>) => {
    if (prace) return;
    setPrace(klic);
    try { await fn(); } catch (e: any) { toast(e.message, 'error'); } finally { setPrace(''); }
  };

  const upravit = (role: FotkaRole) => run('ps', async () => {
    const list = zRole(role, f => (role === 'foceni' ? !!f.kUprave : true));
    if (!list.length) { toast('Není co upravovat — vyber fotky.'); return; }
    const out = await api.fotky.upravit(d.kod, list.map(f => ({ role, nazev: f.nazev })));
    toast(out.poznamka);
    onReload();
  });

  /* WebP dělá Chromium v okně — stejné nastavení kvality jako v konvertoru, u produktu vlastní */
  const naWeb = () => run('web', async () => {
    const list = zRole('upravene', f => !!f.kWebu).filter(f => f.prevoditelne);
    if (!list.length) { toast('Všechny upravené fotky už pro web převedené jsou.'); return; }
    const setup = await api.media.setup();
    const vlastni = await api.media.productSetup(d.kod).catch(() => null);
    const rules: MediaProductSetup = vlastni ?? {
      quality: setup.quality, resize: setup.resize, maxWidth: setup.maxWidth, maxHeight: setup.maxHeight,
      exactWidth: setup.exactWidth, exactHeight: setup.exactHeight, percent: setup.percent, keepSmaller: setup.keepSmaller
    };
    let posledni: FotkyDetail | null = null;
    for (const [i, f] of list.entries()) {
      setPrace(`web ${i + 1}/${list.length}`);
      const bytes = await api.fotky.precti(f.soubor);
      const webp = await toWebp(bytes, { ...rules, crop: null });
      posledni = await api.fotky.zapisWeb(d.kod, f.nazev, webp.bytes);
    }
    if (posledni) onZmena(posledni);
    toast(`Pro web: ${list.length} ${list.length === 1 ? 'fotka' : list.length < 5 ? 'fotky' : 'fotek'}.`);
    onReload();
  });

  const nahrat = () => run('up', async () => {
    const sel = [...vybrane.web];
    const out = await api.fotky.nahrat(d.kod, sel.length ? sel : d.fotky.web.filter(w => !w.nahrano).map(w => w.nazev));
    onZmena(out.detail);
    toast(out.note);
    onReload();
  });

  const posun = (nazev: string, smer: -1 | 1) => {
    const poradi = d.fotky.web.map(w => w.nazev);
    const i = poradi.indexOf(nazev); const j = i + smer;
    if (i < 0 || j < 0 || j >= poradi.length) return;
    [poradi[i], poradi[j]] = [poradi[j], poradi[i]];
    void api.fotky.poradi(d.kod, poradi).then(onZmena);
  };

  const vyhodit = (role: FotkaRole) => run('trash', async () => {
    const sel = [...vybrane[role]];
    if (!sel.length) return;
    if (!window.confirm(`Přesunout ${sel.length} ${sel.length === 1 ? 'fotku' : 'fotek'} do koše?`)) return;
    onZmena(await api.fotky.vyhodit(d.kod, role, sel));
    setVybrane(v => ({ ...v, [role]: new Set() }));
    onReload();
  });

  const pridat = (role: FotkaRole, cesty?: string[]) => run('add', async () => {
    const list = cesty ?? await api.fotky.vybratSoubory();
    if (!list.length) return;
    onZmena(await api.fotky.pridat(d.kod, role, list));
    onReload();
  });

  const nenahrane = d.fotky.web.filter(w => !w.nahrano).length;
  const kWebu = d.fotky.upravene.filter(f => f.kWebu).length;
  const kUprave = d.fotky.foceni.filter(f => f.kUprave).length;

  const pas = (role: FotkaRole, akce: JSX.Element | null, poznamka?: string) => {
    const list = d.fotky[role];
    const sel = vybrane[role];
    return (
      <section className={`fo-pas ${nad === role ? 'nad' : ''}`}
        onDragOver={e => { if (role !== 'web') { e.preventDefault(); setNad(role); } }}
        onDragLeave={() => setNad(null)}
        onDrop={e => {
          e.preventDefault(); setNad(null);
          const cesty = [...e.dataTransfer.files].map(f => (f as any).path).filter(Boolean);
          if (cesty.length && role !== 'web') void pridat(role, cesty);
        }}>
        <div className="fo-pas-head">
          <b>{ROLE_TEXT[role].nazev}</b>
          <span className="fo-count">{list.length}</span>
          <span className="ig-muted fo-pas-popis">{poznamka ?? ROLE_TEXT[role].popis}</span>
          <span style={{ flex: 1 }} />
          {sel.size > 0 && (
            <>
              <span className="fo-vybrano">vybráno {sel.size}</span>
              <button className="btn ghost" onClick={() => setVybrane(v => ({ ...v, [role]: new Set() }))}>Zrušit výběr</button>
              <button className="icon-btn" data-tip="Do koše" onClick={() => vyhodit(role)}><Icon name="trash" size={14} /></button>
            </>
          )}
          {akce}
          <button className="icon-btn" data-tip="Otevřít složku" onClick={() => api.fotky.ukazat(d.kod, role)}><Icon name="folder" size={14} /></button>
        </div>
        {list.length === 0 ? (
          <div className="fo-pas-prazdny">
            {role === 'foceni' ? 'Zatím nic. Ve focení vyber tenhle produkt (P) — snímky půjdou rovnou sem. Nebo sem přetáhni soubory.'
              : role === 'upravene' ? (d.fotky.foceni.length ? 'Vyber fotky nahoře a „Upravit ve Photoshopu". Uložené úpravy se tu objeví samy.' : 'Sem patří export z Photoshopu (JPEG, PNG). Soubory jde i přetáhnout.')
                : role === 'web' ? 'Vznikne z upravených fotek tlačítkem „Převést pro web".'
                  : 'Záloha z e-shopu se spouští v Nastavení a záloha.'}
          </div>
        ) : (
          <div className="fo-tiles">
            {list.map((f, i) => (
              <div key={f.nazev} className={`fo-tile ${sel.has(f.nazev) ? 'sel' : ''} ${f.hlavni ? 'main' : ''}`}>
                <button className="fo-tile-img" onClick={e => (e.metaKey || e.shiftKey || sel.size ? prepni(role, f.nazev) : setVelka(f))}
                  onDoubleClick={() => setVelka(f)}>
                  <Nahled soubor={f.soubor} />
                </button>
                <label className="fo-tile-check" onClick={e => e.stopPropagation()}>
                  <input type="checkbox" checked={sel.has(f.nazev)} onChange={() => prepni(role, f.nazev)} />
                </label>
                {f.raw && <span className="fo-tag">RAW</span>}
                {role === 'foceni' && !f.kUprave && <span className="fo-tag ok">upraveno</span>}
                {role === 'upravene' && f.kWebu && <span className="fo-tag warn">k převodu</span>}
                {role === 'web' && (f.nahrano
                  ? <span className="fo-tag ok" data-tip={`Nahráno ${new Date(f.nahrano).toLocaleString('cs-CZ')}`}>na e-shopu</span>
                  : <span className="fo-tag go">k nahrání</span>)}
                <div className="fo-tile-foot">
                  <span className="fo-tile-name" data-tip={f.nazev}>{f.nazev}</span>
                  <span className="fo-tile-size">{velikost(f.velikost)}</span>
                </div>
                {role === 'web' && (
                  <div className="fo-tile-acts">
                    <button className={f.hlavni ? 'on' : ''} data-tip="Titulní fotka"
                      onClick={() => void api.fotky.poradi(d.kod, d.fotky.web.map(w => w.nazev), f.nazev).then(onZmena)}>
                      <Icon name="star" size={12} />
                    </button>
                    <button data-tip="Dřív" disabled={i === 0} onClick={() => posun(f.nazev, -1)}><Icon name="chevLeft" size={12} /></button>
                    <button data-tip="Později" disabled={i === list.length - 1} onClick={() => posun(f.nazev, 1)}><Icon name="chevRight" size={12} /></button>
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
      </section>
    );
  };

  return (
    <div className="fo-produkt">
      <div className="fo-produkt-head">
        <div className="fo-produkt-text">
          <h2>{d.kod}</h2>
          <span>{d.nazev || 'Produkt zatím není v katalogu'}</span>
        </div>
        <span className={`fo-stav ${d.naEshopu ? 'ok' : d.rozpracovany ? 'wait' : 'quiet'}`}>
          {d.naEshopu ? 'na e-shopu' : d.rozpracovany ? 'rozpracovaný nový produkt' : 'není na e-shopu'}
        </span>
        <span style={{ flex: 1 }} />
        {prace && <span className="fo-prace"><span className="spinner-inline" /> {prace.startsWith('web ') ? `převádím ${prace.slice(4)}` : 'pracuji…'}</span>}
        <button className="btn ghost" onClick={() => api.fotky.ukazat(d.kod)}><Icon name="folder" size={13} /> Složka produktu</button>
      </div>

      {/* Co se má udělat — jedna věta a jedno tlačítko, podle toho, kde produkt je */}
      <div className="fo-dalsi">
        {kUprave > 0 ? (
          <><Icon name="pen" size={14} /><span><b>{kUprave}</b> {kUprave === 1 ? 'fotka čeká' : 'fotek čeká'} na úpravu.</span>
            <button className="btn primary" disabled={!!prace} onClick={() => upravit('foceni')}>Upravit ve Photoshopu</button></>
        ) : kWebu > 0 ? (
          <><Icon name="image" size={14} /><span><b>{kWebu}</b> {kWebu === 1 ? 'upravená fotka' : 'upravených fotek'} k převodu pro web.</span>
            <button className="btn primary" disabled={!!prace} onClick={naWeb}>Převést pro web</button></>
        ) : nenahrane > 0 ? (
          d.naEshopu ? (
            <><Icon name="upload" size={14} /><span><b>{nenahrane}</b> {nenahrane === 1 ? 'fotka je připravená' : 'fotek je připravených'} k nahrání.</span>
              <button className="btn primary" disabled={!!prace} onClick={nahrat}>Nahrát na e-shop</button></>
          ) : (
            <><Icon name="clock" size={14} /><span>Fotky jsou připravené. Produkt na e-shopu ještě není — až se objeví ve feedu, aplikace se ozve.</span></>
          )
        ) : (d.fotky.foceni.length + d.fotky.upravene.length + d.fotky.web.length) > 0 ? (
          <><Icon name="check" size={14} /><span>Všechno je hotové a nahrané.</span></>
        ) : (
          <><Icon name="camera" size={14} /><span>Produkt v knihovně ještě nemá fotky. Nafoť ho (ve focení vyber kód), nebo sem přetáhni soubory.</span>
            <button className="btn ghost" onClick={() => void api.tool.open('shoot')}>Otevřít focení</button></>
        )}
      </div>

      {d.eshopFotky.length > 0 && (
        <section className="fo-pas fo-eshop">
          <div className="fo-pas-head">
            <b>Teď na e-shopu</b><span className="fo-count">{d.eshopFotky.length}</span>
            <span className="ig-muted fo-pas-popis">podle feedu</span>
          </div>
          <div className="fo-tiles small">
            {d.eshopFotky.map(u => <div key={u} className="fo-tile"><span className="fo-tile-img"><img src={u} alt="" /></span></div>)}
          </div>
        </section>
      )}

      {pas('foceni', (
        <>
          <button className="btn ghost" onClick={() => pridat('foceni')}><Icon name="plus" size={13} /> Přidat</button>
          <button className="btn ghost" disabled={!d.fotky.foceni.length || !!prace} onClick={() => upravit('foceni')}>
            <Icon name="pen" size={13} /> Upravit ve Photoshopu{vybrane.foceni.size ? ` (${vybrane.foceni.size})` : ''}
          </button>
        </>
      ))}
      {pas('upravene', (
        <>
          <button className="btn ghost" disabled={!d.fotky.upravene.length || !!prace} onClick={() => upravit('upravene')}>
            <Icon name="pen" size={13} /> Upravit znovu
          </button>
          <button className="btn ghost" disabled={!d.fotky.upravene.length || !!prace} onClick={naWeb}>
            <Icon name="image" size={13} /> Převést pro web{vybrane.upravene.size ? ` (${vybrane.upravene.size})` : ''}
          </button>
        </>
      ))}
      {pas('web', (
        <>
          {vybrane.web.size > 0 && (
            <button className="btn ghost" onClick={() => void api.fotky.oznacNahrane(d.kod, [...vybrane.web], true).then(onZmena)}
              data-tip="Fotky jsou na e-shopu — nahrál je někdo v administraci">Označit jako nahrané</button>
          )}
          <button className="btn ghost" disabled={(!nenahrane && !vybrane.web.size) || !!prace || !d.naEshopu} onClick={nahrat}
            data-tip={d.naEshopu ? 'Otevře produkt v administraci a vloží fotky — titulní první. Staré fotky se nemažou.' : 'Produkt na e-shopu ještě není'}>
            <Icon name="upload" size={13} /> Nahrát na e-shop{vybrane.web.size ? ` (${vybrane.web.size})` : ''}
          </button>
        </>
      ))}
      {d.fotky.eshop.length > 0 && pas('eshop', null)}

      {velka && <VelkaFotka f={velka} onClose={() => setVelka(null)} />}
    </div>
  );
}

function VelkaFotka({ f, onClose }: { f: FotkaSoubor; onClose: () => void }) {
  useEffect(() => {
    const k = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, [onClose]);
  return (
    <div className="fo-velka" onClick={onClose}>
      <div className="fo-velka-img" onClick={e => e.stopPropagation()}><Nahled soubor={f.soubor} sirka={1800} /></div>
      <div className="fo-velka-bar" onClick={e => e.stopPropagation()}>
        <span>{f.nazev} · {velikost(f.velikost)}</span>
        <button className="btn ghost" onClick={() => api.fotky.ukazatSoubor(f.soubor)}><Icon name="folder" size={13} /> Ve Finderu</button>
        <button className="btn ghost" onClick={onClose}>Zavřít</button>
      </div>
    </div>
  );
}

/* ==================== nastavení a záloha ==================== */

function Nastaveni({ zaloha, onClose }: { zaloha: FotkyZaloha | null; onClose: () => void }) {
  const toast = useToast();
  const [n, setN] = useState<FotkyNastaveni | null>(null);
  const [ps, setPs] = useState('');
  const [auto, setAuto] = useState(false);
  const [misto, setMisto] = useState<(Record<FotkaRole, number> & { celkem: number }) | null>(null);

  useEffect(() => {
    api.fotky.nastaveni().then(x => { setN(x); setPs(x.photoshop); }).catch(() => {});
    api.fotky.photoshop().then(p => setPs(prev => prev || p)).catch(() => {});
    api.fotky.autoZaloha().then(setAuto).catch(() => {});
    api.fotky.misto().then(setMisto).catch(() => {});
  }, []);

  return (
    <div className="overlay" onMouseDown={e => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="modal fo-nastaveni">
        <div className="modal-head">
          <span className="modal-title"><Icon name="settings" size={15} /> Nastavení a záloha</span>
          <span style={{ flex: 1 }} />
          <button className="icon-btn" onClick={onClose}><Icon name="x" size={16} /></button>
        </div>
        <div className="modal-body pt-settings">
          <section>
            <h3>Kde je knihovna</h3>
            <p className="ig-muted">
              Výchozí je podsložka sdílené složky aplikace (iCloud) — knihovnu tak vidí všechny počítače.
              Uvnitř je složka pro každý kód a v ní <code>foceni</code>, <code>upravene</code>, <code>web</code> a <code>eshop</code>.
            </p>
            <div className="ar-row">
              <input value={n?.koren ?? ''} readOnly />
              <button className="btn ghost" onClick={async () => setN(await api.fotky.vybratKoren())}>Vybrat…</button>
              {n?.vlastni && <button className="btn ghost" onClick={async () => setN(await api.fotky.ulozNastaveni({ koren: '' }))}>Výchozí</button>}
            </div>
            {!n?.sdilena && <small className="ig-muted">Sdílená složka aplikace není nastavená (Nastavení → Synchronizace) — knihovna je v Obrázcích tohoto počítače.</small>}
          </section>
          <section>
            <h3>Photoshop</h3>
            <div className="ar-row">
              <input value={ps} placeholder="nenalezen — otevře se ve výchozí aplikaci" onChange={e => setPs(e.target.value)} />
              <button className="btn ghost" onClick={async () => { await api.fotky.ulozNastaveni({ photoshop: ps }); toast('Uloženo'); }}>Uložit</button>
            </div>
            <small className="ig-muted">Najde se sám. Ručně jen když máš víc verzí a chceš konkrétní.</small>
          </section>
          <section>
            <h3>Záloha z e-shopu</h3>
            <p className="ig-muted">
              Stáhne všechny fotky všech produktů v plné kvalitě do složky <code>eshop</code> u produktu.
              Podruhé stahuje jen nové a změněné, nic nemaže.
            </p>
            {zaloha?.bezi ? (
              <div className="fo-zaloha">
                <span className="spinner-inline" /> {zaloha.hotovo} z {zaloha.celkem} produktů · staženo {zaloha.stazeno} fotek ({velikost(zaloha.bajtu)})
                <button className="btn ghost" onClick={() => api.fotky.zastavZalohu()}>Zastavit</button>
              </div>
            ) : (
              <div className="fo-zaloha">
                <button className="btn primary" onClick={() => void api.fotky.zaloha()}>
                  <Icon name="download" size={13} /> Zálohovat teď
                </button>
                <span className="ig-muted">
                  {zaloha?.posledni ? `Naposledy ${new Date(zaloha.posledni).toLocaleString('cs-CZ')}` : 'Zatím neproběhla.'}
                  {zaloha && zaloha.stazeno ? ` · posledně staženo ${zaloha.stazeno}, přeskočeno ${zaloha.preskoceno}` : ''}
                </span>
              </div>
            )}
            {!!zaloha?.chyby.length && <small className="fo-chyby">Nestáhlo se: {zaloha.chyby.slice(0, 5).join(' · ')}{zaloha.chyby.length > 5 ? ' …' : ''}</small>}
            <label className="pt-check" style={{ marginTop: 10 }}>
              <input type="checkbox" checked={auto} onChange={async e => setAuto(await api.fotky.autoZaloha(e.target.checked))} />
              <span><b>Zálohovat samo jednou týdně</b><small>Na pozadí, když aplikace běží.</small></span>
            </label>
          </section>
          {misto && (
            <section>
              <h3>Místo na disku</h3>
              <p className="ig-muted">
                Celkem {velikost(misto.celkem)} · z focení {velikost(misto.foceni)} · upravené {velikost(misto.upravene)} ·
                pro web {velikost(misto.web)} · záloha {velikost(misto.eshop)}
              </p>
            </section>
          )}
        </div>
      </div>
    </div>
  );
}
