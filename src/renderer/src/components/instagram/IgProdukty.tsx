import { useCallback, useEffect, useState } from 'react';
import type { IgProduktFotka, IgSkupina, ProductFacets, ProductHit } from '@shared/types';
import { api } from '../../api';
import { useToast } from '../../toast';
import Icon from '../Icon';
import { useFilePreview } from './IgShared';

/**
 * Příspěvky z produktů (Patrik, 19. 12.).
 *
 *  - `ZProduktuDialog` — navrhne a založí příspěvek o produktu nebo skupině
 *    (novinky, nejprodávanější, ležáky, kategorie); fotky z knihovny se
 *    k němu rovnou přidají.
 *  - `ProduktMedia` — u rozdělaného příspěvku fotky k produktu (knihovna,
 *    e-shop, kabina) a obrázek přes GPT z produktových fotek.
 */

const SKUPINY: { id: IgSkupina; label: string; hint: string }[] = [
  { id: 'vyber', label: 'Vybrané produkty', hint: 'Jeden nebo víc konkrétních kusů' },
  { id: 'novinky', label: 'Novinky', hint: 'Co se naposled založilo' },
  { id: 'bestsellery', label: 'Nejprodávanější', hint: 'Za poslední dva měsíce' },
  { id: 'lezaky', label: 'Leží skladem', hint: 'Skladem a za dva měsíce se neprodal ani kus' },
  { id: 'kategorie', label: 'Kategorie', hint: 'Výběr z jedné kategorie' }
];

/** Hledání produktů s čipy vybraných */
function ProduktHledani({ kody, setKody }: { kody: string[]; setKody: (k: string[]) => void }) {
  const [q, setQ] = useState('');
  const [hits, setHits] = useState<ProductHit[]>([]);
  useEffect(() => {
    if (!q.trim()) { setHits([]); return; }
    let alive = true;
    const t = window.setTimeout(() => {
      api.products.search(q.trim()).then(h => { if (alive) setHits(h.slice(0, 8)); }).catch(() => {});
    }, 220);
    return () => { alive = false; window.clearTimeout(t); };
  }, [q]);
  return (
    <div className="igp-hledani">
      <div className="igp-cipy">
        {kody.map(k => (
          <span key={k} className="igp-cip">{k}
            <button onClick={() => setKody(kody.filter(x => x !== k))} aria-label={`Odebrat ${k}`}><Icon name="x" size={11} /></button>
          </span>
        ))}
        <input value={q} onChange={e => setQ(e.target.value)} placeholder={kody.length ? 'Přidat další…' : 'Najdi produkt — název nebo kód'}
          onKeyDown={e => {
            if (e.key === 'Enter' && hits[0]) { setKody([...new Set([...kody, hits[0].code])]); setQ(''); }
          }} />
      </div>
      {hits.length > 0 && (
        <ul className="igp-hits">
          {hits.map(h => (
            <li key={h.code}>
              <button onClick={() => { setKody([...new Set([...kody, h.code])]); setQ(''); }}>
                {h.image ? <img src={h.image} alt="" /> : <span className="igp-noimg" />}
                <span>{h.title.cz || h.code}</span>
                <code>{h.code}</code>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

export function ZProduktuDialog({ onClose, onOpenPost }: { onClose: () => void; onOpenPost: (id: number) => void }) {
  const toast = useToast();
  const [skupina, setSkupina] = useState<IgSkupina>('vyber');
  const [kody, setKody] = useState<string[]>([]);
  const [kategorie, setKategorie] = useState('');
  const [facets, setFacets] = useState<ProductFacets | null>(null);
  const [prani, setPrani] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => { api.products.facets().then(setFacets).catch(() => {}); }, []);

  const jde = skupina === 'vyber' ? kody.length > 0 : skupina === 'kategorie' ? !!kategorie : true;

  const navrhni = async () => {
    setBusy(true);
    try {
      const id = await api.ig.zProduktu({ kody: skupina === 'vyber' ? kody : undefined, skupina, kategorie, prani });
      toast('Příspěvek je mezi rozdělanými — fotky z knihovny jsou u něj.');
      onClose();
      onOpenPost(id);
    } catch (e: any) {
      toast(e.message, 'error');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="overlay" onMouseDown={e => { if (e.target === e.currentTarget && !busy) onClose(); }}>
      <div className="modal igp-dialog">
        <div className="modal-head">
          <span className="modal-title"><Icon name="bag" size={15} /> Příspěvek z produktu</span>
          <span style={{ flex: 1 }} />
          <button className="icon-btn" onClick={onClose} disabled={busy} aria-label="Zavřít"><Icon name="x" size={16} /></button>
        </div>
        <div className="modal-body">
          <div className="igp-skupiny">
            {SKUPINY.map(s => (
              <button key={s.id} className={`igp-skupina ${skupina === s.id ? 'on' : ''}`} onClick={() => setSkupina(s.id)}>
                <b>{s.label}</b><span>{s.hint}</span>
              </button>
            ))}
          </div>
          {skupina === 'vyber' && <ProduktHledani kody={kody} setKody={setKody} />}
          {skupina === 'kategorie' && (
            <select value={kategorie} onChange={e => setKategorie(e.target.value)} className="igp-kategorie">
              <option value="">Vyber kategorii…</option>
              {(facets?.categories ?? []).map(c => <option key={c.name} value={c.name}>{c.name} ({c.count})</option>)}
            </select>
          )}
          <label className="field">
            <span>Přání <em className="ig-muted">(nepovinné)</em></span>
            <input value={prani} onChange={e => setPrani(e.target.value)} placeholder={'Třeba „na svatbu“ nebo „srovnání dvou barev“'} />
          </label>
          <p className="desc">
            Text navrhne model podle produktů a hlasu značky. Fotky z knihovny se přidají samy;
            obrázek přes GPT z produktových fotek vytvoříš v otevřeném příspěvku.
          </p>
        </div>
        <div className="modal-foot">
          <span style={{ flex: 1 }} />
          <button className="btn ghost" onClick={onClose} disabled={busy}>Zrušit</button>
          <button className="btn primary" disabled={!jde || busy} onClick={() => void navrhni()}>
            {busy ? <><span className="spinner-inline" /> Navrhuji…</> : <><Icon name="sparkles" size={14} /> Navrhnout příspěvek</>}
          </button>
        </div>
      </div>
    </div>
  );
}

/** Dolary po česku — s desetinnou čárkou */
const usd = (n: number) => n.toFixed(2).replace('.', ',');

const ZDROJE: Record<string, string> = { knihovna: 'knihovna', eshop: 'e-shop', kabina: 'kabina' };

function Fotka({ f, on, onClick }: { f: IgProduktFotka; on: boolean; onClick: () => void }) {
  const local = useFilePreview(f.soubor || null);
  const src = f.soubor ? local : f.url;
  return (
    <button className={`igp-fotka ${on ? 'on' : ''} ${f.zdroj}`} onClick={onClick} data-tip={f.nazev}>
      {src ? <img src={src} alt="" /> : <span className="igp-noimg" />}
      <em>{ZDROJE[f.zdroj]}</em>
      {on && <i><Icon name="check" size={11} /></i>}
    </button>
  );
}

/**
 * Fotky k produktu a obrázek přes GPT — v příspěvku u médií.
 *
 * `onPridat` dostane soubory (JPEG/PNG na disku) a přidá je k příspěvku
 * stejně jako výběr z disku.
 */
export function ProduktMedia({ postId, planCode, zadani, onPridat }: {
  postId: number | null;
  planCode: string;
  zadani: string;
  onPridat: (soubory: string[]) => Promise<void> | void;
}) {
  const toast = useToast();
  const [kody, setKody] = useState<string[]>(() => planCode.split(',').map(k => k.trim()).filter(Boolean));
  const [fotky, setFotky] = useState<IgProduktFotka[]>([]);
  const [vyber, setVyber] = useState<Set<number>>(new Set());
  const [nacitam, setNacitam] = useState(false);
  const [busy, setBusy] = useState('');
  const [stav, setStav] = useState<{ usd: number; strop: number; cena: number; klic: boolean } | null>(null);
  const [varianty, setVarianty] = useState<string[]>([]);
  const [prani, setPrani] = useState('');
  const [format, setFormat] = useState('4:5');
  const [krok, setKrok] = useState(0);
  const [strop, setStrop] = useState('');

  useEffect(() => { setKody(planCode.split(',').map(k => k.trim()).filter(Boolean)); }, [planCode]);

  const nacti = useCallback(async () => {
    if (!kody.length) { setFotky([]); return; }
    setNacitam(true);
    try {
      const list = await api.ig.produktFotky(kody);
      setFotky(list);
      /* Předvybrat titulní z knihovny, jinak první fotku každého produktu */
      const pred = new Set<number>();
      for (const k of kody) {
        const i = list.findIndex(f => f.kod === k.toUpperCase() && f.hlavni);
        const j = i >= 0 ? i : list.findIndex(f => f.kod === k.toUpperCase());
        if (j >= 0) pred.add(j);
      }
      setVyber(pred);
    } catch (e: any) {
      toast(e.message, 'error');
    } finally {
      setNacitam(false);
    }
  }, [kody.join(','), toast]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => { void nacti(); }, [nacti]);
  useEffect(() => { api.ig.obrazkyStav().then(setStav).catch(() => {}); }, []);
  useEffect(() => api.on('ig:obrazekKrok', (d: any) => setKrok(Number(d?.hotovo) || 0)), []);

  const vybrane = [...vyber].map(i => fotky[i]).filter(Boolean);

  const pridat = async (polozky: IgProduktFotka[]) => {
    setBusy('pridat');
    try {
      const soubory = await api.ig.pripravFotky(polozky);
      await onPridat(soubory);
      toast(`Přidáno ${soubory.length} ${soubory.length === 1 ? 'fotka' : soubory.length < 5 ? 'fotky' : 'fotek'}.`);
    } catch (e: any) {
      toast(e.message, 'error');
    } finally {
      setBusy('');
    }
  };

  const POCET = 3;
  const kresli = async () => {
    setBusy('kreslit');
    setKrok(0);
    setVarianty([]);
    try {
      const r = await api.ig.vytvorObrazky({ postId, fotky: vybrane, zadani: prani || zadani, pocet: POCET, format });
      setVarianty(r.soubory);
      setStav(s => (s ? { ...s, usd: r.mesic, strop: r.strop } : s));
      if (r.chyby.length) toast(`${r.soubory.length} z ${POCET}: ${r.chyby[0]}`, 'error');
      else toast(`Hotovo — ${r.soubory.length} varianty za ${usd(r.utraceno)} $. Vyber, kterou přidat.`);
    } catch (e: any) {
      toast(e.message, 'error');
    } finally {
      setBusy('');
    }
  };

  const ulozStrop = async () => {
    const v = Number(strop.replace(',', '.'));
    if (!Number.isFinite(v)) return;
    try { setStav(await api.ig.obrazkyStrop(v)); setStrop(''); } catch (e: any) { toast(e.message, 'error'); }
  };

  const odhad = stav ? Math.round(POCET * stav.cena * 100) / 100 : 0;
  const zbyva = stav ? Math.max(0, stav.strop - stav.usd) : 0;

  return (
    <div className="igp-media">
      <div className="igp-media-head">
        <b><Icon name="bag" size={14} /> Z produktu</b>
        <ProduktHledani kody={kody} setKody={setKody} />
      </div>
      {nacitam && <p className="ig-muted"><span className="spinner-inline" /> Hledám fotky…</p>}
      {!nacitam && kody.length > 0 && fotky.length === 0 && (
        <p className="ig-muted">K produktu nejsou fotky v knihovně ani na e-shopu.</p>
      )}
      {fotky.length > 0 && (
        <>
          <div className="igp-fotky">
            {fotky.map((f, i) => (
              <Fotka key={`${f.zdroj}-${f.soubor || f.url}`} f={f} on={vyber.has(i)}
                onClick={() => setVyber(v => { const n = new Set(v); if (n.has(i)) n.delete(i); else n.add(i); return n; })} />
            ))}
          </div>
          <div className="igp-akce">
            <button className="btn ghost" disabled={!vybrane.length || !!busy} onClick={() => void pridat(vybrane)}>
              {busy === 'pridat' ? <span className="spinner-inline" /> : <Icon name="plus" size={13} />}
              {' '}Přidat vybrané ({vybrane.length})
            </button>
            <span className="ig-muted">Vybrané fotky slouží i jako předloha pro obrázek níž.</span>
          </div>
        </>
      )}

      {/* Obrázek přes GPT z produktových fotek */}
      <div className="igp-gpt">
        <div className="igp-gpt-head">
          <b><Icon name="sparkles" size={14} /> Obrázek přes GPT</b>
          {stav && (
            <span className="ig-muted" data-tip="Strop pro sociální sítě — oddělený od kabiny">
              tento měsíc {usd(stav.usd)} z {stav.strop} $
            </span>
          )}
        </div>
        <textarea rows={2} value={prani} onChange={e => setPrani(e.target.value)}
          placeholder={zadani ? `Scéna (nepovinné) — jinak podle zadání: „${zadani.split('\n')[0].slice(0, 50)}…“` : 'Scéna (nepovinné): motýlek na svatebním stole, podzimní světlo…'} />
        <div className="igp-akce">
          <span className="ig-seg">
            {['4:5', '1:1', '9:16'].map(f => (
              <button key={f} className={format === f ? 'active' : ''} onClick={() => setFormat(f)}>{f}</button>
            ))}
          </span>
          <button className="btn primary" disabled={!!busy || !stav?.klic || zbyva < (stav?.cena ?? 0)} onClick={() => void kresli()}>
            {busy === 'kreslit'
              ? <><span className="spinner-inline" /> Kreslím {Math.min(krok + 1, POCET)}. z {POCET}…</>
              : <><Icon name="sparkles" size={14} /> {POCET} varianty · ~{usd(odhad)} $</>}
          </button>
          <span className="ig-muted">
            {vybrane.length ? `předloha: ${vybrane.length} ${vybrane.length === 1 ? 'fotka' : 'fotky'}` : 'bez předlohy — kreslí se od nuly'}
          </span>
        </div>
        {stav && !stav.klic && <p className="ig-warn">Chybí klíč k OpenAI — Nastavení → Vizuály na modelu.</p>}
        {stav && stav.klic && zbyva < stav.cena && (
          <p className="ig-warn">Strop je vyčerpaný.
            <input className="igp-strop" value={strop} onChange={e => setStrop(e.target.value)} placeholder={String(stav.strop + 10)} />
            <button className="btn ghost" onClick={() => void ulozStrop()}>Zvednout strop</button>
          </p>
        )}
        {varianty.length > 0 && (
          <div className="igp-varianty">
            {varianty.map(v => <Varianta key={v} soubor={v} onPridat={() => void onPridat([v])} />)}
          </div>
        )}
      </div>
    </div>
  );
}

function Varianta({ soubor, onPridat }: { soubor: string; onPridat: () => void }) {
  const src = useFilePreview(soubor);
  const [pridano, setPridano] = useState(false);
  return (
    <div className="igp-varianta">
      {src ? <img src={src} alt="" /> : <span className="igp-noimg" />}
      <button className={`btn ${pridano ? 'ghost' : 'primary'}`} disabled={pridano}
        onClick={() => { setPridano(true); onPridat(); }}>
        <Icon name={pridano ? 'check' : 'plus'} size={13} /> {pridano ? 'Přidáno' : 'Přidat k příspěvku'}
      </button>
    </div>
  );
}
