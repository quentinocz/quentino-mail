import { useEffect, useMemo, useState } from 'react';
import type { ArticleBrief, ArticleCategory, ArticleKnowledge } from '@shared/types';
import { api } from '../api';
import { useToast } from '../toast';
import Icon from './Icon';

/**
 * Kousky formuláře zadání článku.
 *
 * Patrik (23. 12.): „u článků zapracuj na UI/UX formuláře k vytvoření
 * nového článku, je to takové rozházené a nepřehledné". Každý obrázek
 * a video je teď karta s náhledem, volby jsou přepínače místo rozbalovacích
 * seznamů a u popisku je vidět, co s ním AI smí udělat.
 */

type Img = ArticleBrief['images'][number];
type Vid = ArticleBrief['videos'][number];

/** Přepínač o několika polohách — volba je vidět bez rozklikávání. */
export function Seg<T extends string>({ value, options, onChange, small, label }: {
  value: T;
  options: { id: T; label: string; tip?: string }[];
  onChange: (id: T) => void;
  small?: boolean;
  label?: string;
}) {
  return (
    <div className={`ar-seg ${small ? 'small' : ''}`} role="radiogroup" aria-label={label}>
      {options.map(o => (
        <button key={o.id} type="button" role="radio" aria-checked={value === o.id}
          className={value === o.id ? 'on' : ''} data-tip={o.tip} onClick={() => onChange(o.id)}>
          {o.label}
        </button>
      ))}
    </div>
  );
}

/** Popisek pod obrázkem nebo videem s volbou, co s ním AI smí udělat. */
function Popisek({ caption, mode, onCaption, onMode, co }: {
  caption: string;
  mode: 'exact' | 'free';
  onCaption: (v: string) => void;
  onMode: (m: 'exact' | 'free') => void;
  co: 'obrázkem' | 'videem';
}) {
  const ma = caption.trim().length > 0;
  return (
    <div className="ar-field">
      <div className="ar-field-head">
        <span>Popisek pod {co}</span>
        <Seg small value={mode} onChange={onMode} label="Co AI smí s popiskem"
          options={[
            { id: 'exact', label: 'Přesně', tip: 'Použije se doslova; do dalších jazyků se jen přeloží' },
            { id: 'free', label: 'AI může upravit', tip: 'AI ho smí přeformulovat, aby navazoval na text' }
          ]} />
      </div>
      <input className="ar-popisek" value={caption} onChange={e => onCaption(e.target.value)}
        placeholder={co === 'obrázkem' ? 'Prázdné = popisek napíše AI, nebo žádný' : 'Prázdné = bez popisku'} />
      <small className="ig-muted">
        {!ma
          ? (co === 'obrázkem' ? 'Bez vlastního popisku ho podle potřeby napíše AI.' : 'Video bude bez popisku.')
          : mode === 'exact'
            ? 'Použije se doslova. V dalších jazycích se jen přeloží.'
            : 'AI ho smí trochu upravit, aby navazoval na text. Smysl zůstane.'}
      </small>
    </div>
  );
}

/* ---------- obrázek ---------- */

export function ImageCard({ img, listing, onChange, onListing, onRemove }: {
  img: Img;
  listing: boolean;
  onChange: (next: Img) => void;
  onListing: () => void;
  onRemove: () => void;
}) {
  const [chyba, setChyba] = useState(false);
  useEffect(() => setChyba(false), [img.url]);
  return (
    <div className={`ar-media ${listing ? 'listing' : ''}`}>
      <div className="ar-media-thumb">
        {img.url && !chyba
          ? <img src={img.url} alt="" onError={() => setChyba(true)} />
          : <span className="ar-media-empty"><Icon name="image" size={22} />{img.url ? 'Nejde načíst' : 'Bez adresy'}</span>}
        <button type="button" className={`ar-listing ${listing ? 'on' : ''}`} onClick={onListing}
          data-tip="Náhled článku v seznamu článků na e-shopu. Do textu článku se nedává.">
          <Icon name="star" size={12} /> {listing ? 'Náhled v seznamu' : 'Použít jako náhled'}
        </button>
      </div>
      <div className="ar-media-fields">
        <div className="ar-media-top">
          <input className="ar-url" value={img.url} placeholder="Adresa obrázku na e-shopu (https://…cdn-upgates.com/…)"
            onChange={e => onChange({ ...img, url: e.target.value.trim() })} />
          <button type="button" className="icon-btn ar-del" data-tip="Odebrat obrázek" onClick={onRemove}>
            <Icon name="trash" size={14} />
          </button>
        </div>
        {listing ? (
          <p className="ig-muted ar-media-note">
            Tenhle obrázek je náhled článku v seznamu — do textu se nedává, popisek nepotřebuje.
          </p>
        ) : (
          <>
            <label className="ar-field">
              <span>Co je na obrázku</span>
              <input value={img.description} placeholder="Např. Chlapec v tmavém saku s bordó motýlkem drží vysvědčení"
                onChange={e => onChange({ ...img, description: e.target.value })} />
              <small className="ig-muted">Pro AI, ať ví, kam obrázek patří, a jako popis pro nevidomé (alt).</small>
            </label>
            <Popisek co="obrázkem" caption={img.caption ?? ''} mode={img.captionMode ?? 'exact'}
              onCaption={v => onChange({ ...img, caption: v })}
              onMode={m => onChange({ ...img, captionMode: m })} />
            <div className="ar-media-opts">
              <div className="ar-opt">
                <span>Velikost</span>
                <Seg small value={img.size} onChange={v => onChange({ ...img, size: v })} label="Velikost obrázku"
                  options={[
                    { id: 'auto', label: 'Podle textu' }, { id: 'small', label: 'Malý' },
                    { id: 'medium', label: 'Střední' }, { id: 'full', label: 'Celá šířka' }
                  ]} />
              </div>
              <div className="ar-opt">
                <span>Umístění</span>
                <Seg small value={img.layout} onChange={v => onChange({ ...img, layout: v })} label="Umístění obrázku"
                  options={[
                    { id: 'block', label: 'Na střed' }, { id: 'left', label: 'Vlevo' }, { id: 'right', label: 'Vpravo' }
                  ]} />
              </div>
            </div>
          </>
        )}
      </div>
    </div>
  );
}

/* ---------- video ---------- */

/** Identifikátor videa z odkazu na YouTube (stejný rozbor jako při skládání článku). */
export function youtubeId(url: string): string {
  const found = /(?:youtu\.be\/|youtube(?:-nocookie)?\.com\/(?:watch\?(?:[^#]*&)?v=|embed\/|shorts\/|live\/|v\/))([A-Za-z0-9_-]{6,})/
    .exec(String(url ?? ''));
  return found ? found[1] : '';
}

export function VideoCard({ vid, onChange, onRemove, autoFocus }: {
  vid: Vid;
  onChange: (next: Vid) => void;
  onRemove: () => void;
  autoFocus?: boolean;
}) {
  const id = youtubeId(vid.url);
  const soubor = !id && /^https?:\/\/.+\.(webm|mp4|mov|m4v)(\?|$)/i.test(vid.url);
  const loop = vid.play === 'loop';
  const druh = !vid.url ? '' : id ? 'YouTube' : soubor ? 'Soubor na e-shopu' : 'Neznámá adresa';
  return (
    <div className="ar-media">
      <div className="ar-media-thumb video">
        {id ? (
          <div className="ar-yt">
            <img src={`https://i.ytimg.com/vi/${id}/hqdefault.jpg`} alt="" />
            <span className="ar-yt-play"><Icon name="play" size={18} /></span>
          </div>
        ) : soubor ? (
          <video key={`${vid.url}|${loop}`} src={vid.url} muted playsInline preload="metadata"
            autoPlay={loop} loop={loop} controls={!loop} />
        ) : (
          <span className="ar-media-empty"><Icon name="play" size={22} />{vid.url ? 'Náhled není' : 'Vlož adresu'}</span>
        )}
        {druh && <span className={`ar-media-kind ${druh === 'Neznámá adresa' ? 'bad' : ''}`}>{druh}</span>}
      </div>
      <div className="ar-media-fields">
        <div className="ar-media-top">
          <input className="ar-url" autoFocus={autoFocus} value={vid.url}
            placeholder="Odkaz na YouTube (https://youtu.be/…) nebo adresa videa na e-shopu"
            onChange={e => onChange({ ...vid, url: e.target.value.trim() })} />
          <button type="button" className="icon-btn ar-del" data-tip="Odebrat video" onClick={onRemove}>
            <Icon name="trash" size={14} />
          </button>
        </div>
        {vid.url && !id && !soubor && (
          <p className="ar-media-warn">
            <Icon name="alert" size={12} /> Tahle adresa není YouTube ani soubor videa (webm, mp4). Zkopíruj adresu videa
            z YouTube, nebo video nahraj z počítače.
          </p>
        )}
        <label className="ar-field">
          <span>Co je ve videu</span>
          <input value={vid.description} placeholder="Např. Jak uvázat motýlka krok za krokem"
            onChange={e => onChange({ ...vid, description: e.target.value })} />
          <small className="ig-muted">Pro AI, ať video zmíní na správném místě.</small>
        </label>
        <Popisek co="videem" caption={vid.caption ?? ''} mode={vid.captionMode ?? 'exact'}
          onCaption={v => onChange({ ...vid, caption: v })}
          onMode={m => onChange({ ...vid, captionMode: m })} />
        <div className="ar-media-opts">
          <div className="ar-opt">
            <span>Přehrávání</span>
            <Seg small value={loop ? 'loop' : 'click'} label="Přehrávání videa"
              onChange={v => onChange({ ...vid, play: v })}
              options={[
                { id: 'click', label: 'Spustí čtenář', tip: 'Video čeká, až ho čtenář pustí (se zvukem)' },
                { id: 'loop', label: 'Hraje samo dokola', tip: 'Hraje od načtení stránky stále dokola, bez zvuku' }
              ]} />
          </div>
          <div className="ar-opt">
            <span>Velikost</span>
            <Seg small value={vid.size} onChange={v => onChange({ ...vid, size: v })} label="Velikost videa"
              options={[{ id: 'small', label: 'Malé' }, { id: 'medium', label: 'Střední' }, { id: 'large', label: 'Celá šířka' }]} />
          </div>
          <div className="ar-opt">
            <span>Umístění</span>
            <Seg small value={vid.layout} onChange={v => onChange({ ...vid, layout: v })} label="Umístění videa"
              options={[{ id: 'block', label: 'Na střed' }, { id: 'left', label: 'Vlevo' }, { id: 'right', label: 'Vpravo' }]} />
          </div>
        </div>
        {loop && (
          <small className="ig-muted">
            Samo se video pustí jen bez zvuku — tak to prohlížeče dovolují. Hodí se na krátké ukázky, ne na návody s komentářem.
          </small>
        )}
      </div>
    </div>
  );
}

/* ---------- kategorie ze stromu ---------- */

export function CategoryPicker({ langs, have, onAdd, onClose }: {
  langs: { code: string; label: string }[];
  /** Kódy kategorií, které už v článku jsou */
  have: string[];
  onAdd: (items: ArticleCategory[]) => void;
  onClose: () => void;
}) {
  const toast = useToast();
  const [data, setData] = useState<{ items: ArticleCategory[]; at: string; pozor: string } | null>(null);
  const [busy, setBusy] = useState(false);
  const [query, setQuery] = useState('');
  const [jenZbozi, setJenZbozi] = useState(true);
  const [picked, setPicked] = useState<string[]>([]);

  const load = async (refresh: boolean) => {
    setBusy(true);
    try { setData(await api.articles.categories(refresh)); }
    catch (e: any) { toast(e.message, 'error'); }
    finally { setBusy(false); }
  };
  useEffect(() => { void load(false); }, []);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const fold = (t: string) => t.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  const rows = useMemo(() => {
    const items = data?.items ?? [];
    const q = fold(query.trim());
    if (q) return items.filter(one => (!jenZbozi || one.holdsProducts) && fold(`${one.path} ${one.code}`).includes(q));
    if (!jenZbozi) return items;
    /*
     * Strom: kategorie se zbožím a nad nimi jejich předkové (rozcestníky
     * jako „Pro pány"), ať je vidět, kam kategorie patří.
     */
    const keep = items.map(() => false);
    items.forEach((one, i) => {
      if (!one.holdsProducts) return;
      keep[i] = true;
      let d = one.depth;
      for (let j = i - 1; j >= 0 && d > 0; j--) {
        if (items[j].depth < d) { keep[j] = true; d = items[j].depth; }
      }
    });
    return items.filter((_, i) => keep[i]);
  }, [data, query, jenZbozi]);

  const vybrat = data?.items.filter(one => picked.includes(one.code)) ?? [];
  return (
    <div className="overlay" onMouseDown={e => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="modal ar-picker ar-catpick">
        <div className="modal-head">
          <div className="modal-title"><Icon name="layers" size={16} /> Kategorie e-shopu</div>
          <span style={{ flex: 1 }} />
          <button className="btn ghost" onClick={() => void load(true)} disabled={busy}
            data-tip="Stáhnout strom kategorií znovu z e-shopu">
            {busy ? <span className="spinner-inline" /> : <Icon name="refresh" size={13} />} Obnovit
          </button>
          <button className="icon-btn" onClick={onClose}><Icon name="x" size={16} /></button>
        </div>
        <div className="pt-filters">
          <div className="ig-search">
            <Icon name="search" size={14} />
            <input autoFocus value={query} onChange={e => setQuery(e.target.value)} placeholder="Hledat kategorii" />
          </div>
          <label className="check-row">
            <input type="checkbox" checked={jenZbozi} onChange={e => setJenZbozi(e.target.checked)} />
            jen kategorie se zbožím
          </label>
          <span className="ig-muted">Vybráno {picked.length}</span>
        </div>
        {data?.pozor && <div className="md-warn ar-cat-warn"><Icon name="alert" size={13} /> {data.pozor}</div>}
        <div className="modal-body ar-picker-body">
          {!data && <div className="ig-muted">Načítám strom kategorií…</div>}
          {data && rows.length === 0 && <div className="ig-muted">Nic se nenašlo.</div>}
          {rows.map(one => {
            const uz = have.includes(one.code);
            const on = picked.includes(one.code);
            const lzeVybrat = !uz && Object.keys(one.urls).length > 0;
            return (
              <button key={`${one.id}`} type="button" disabled={!lzeVybrat && !uz}
                className={`ar-cat ${on || uz ? 'on' : ''} ${uz ? 'uz' : ''}`}
                style={{ paddingLeft: 10 + (query ? 0 : one.depth * 18) }}
                onClick={() => { if (lzeVybrat) setPicked(prev => on ? prev.filter(c => c !== one.code) : [...prev, one.code]); }}>
                <span className={`ar-cat-box ${on || uz ? 'on' : ''}`}>{(on || uz) && <Icon name="check" size={11} />}</span>
                <span className="ar-cat-name">
                  <b>{query ? one.path : one.name}</b>
                  <small className="ig-muted">
                    {one.code}{!one.holdsProducts ? ' · stránka' : ''}{uz ? ' · už v článku' : ''}
                    {!Object.keys(one.urls).length ? ' · bez adresy' : ''}
                  </small>
                </span>
                <span className="ar-cat-langs">
                  {langs.map(l => (
                    <span key={l.code} className={one.urls[l.code] ? 'ok' : 'no'}
                      data-tip={one.urls[l.code] || `Adresa pro ${l.code.toUpperCase()} v exportu chybí — aplikace ji zkusí dohledat`}>
                      {l.code.toUpperCase()}
                    </span>
                  ))}
                </span>
              </button>
            );
          })}
        </div>
        <div className="modal-foot">
          <span className="ig-muted">
            {data?.at ? `Strom z ${new Date(data.at).toLocaleString('cs-CZ')}` : ''}
          </span>
          <span style={{ flex: 1 }} />
          <button className="btn ghost" onClick={onClose}>Zrušit</button>
          <button className="btn primary" disabled={vybrat.length === 0} onClick={() => { onAdd(vybrat); onClose(); }}>
            <Icon name="plus" size={13} /> Přidat do článku ({vybrat.length})
          </button>
        </div>
      </div>
    </div>
  );
}

/* ---------- znalosti v zadání ---------- */

export function KnowledgeCard({ value, onChange, onManage }: {
  value: { use: boolean; ids: number[] | null };
  onChange: (v: { use: boolean; ids: number[] | null }) => void;
  onManage?: () => void;
}) {
  const [rows, setRows] = useState<ArticleKnowledge[] | null>(null);
  const [open, setOpen] = useState(false);
  useEffect(() => { api.articles.knowledge.list().then(setRows).catch(() => setRows([])); }, []);
  const zapnute = (rows ?? []).filter(r => r.enabled);
  const vybrane = value.ids === null ? zapnute : zapnute.filter(r => value.ids!.includes(r.id));
  const znaku = vybrane.reduce((n, r) => n + r.chars, 0);
  return (
    <section className="ar-card ar-know">
      <div className="ar-sec-head">
        <h3><Icon name="book" size={13} /> Znalosti</h3>
        {onManage && <button className="btn ghost" onClick={onManage}>Spravovat</button>}
      </div>
      {rows !== null && zapnute.length === 0 ? (
        <p className="ig-muted">
          Zatím žádné. Nahraj příručky o stylu a etiketě nebo přidej hotové články — AI se pak o ně opře
          a nebude si vymýšlet, co se k čemu hodí.
        </p>
      ) : (
        <>
          <label className="ar-switch">
            <input type="checkbox" checked={value.use} onChange={e => onChange({ ...value, use: e.target.checked })} />
            <span>
              <b>Opřít se o znalosti</b>
              <small>{value.use
                ? `${vybrane.length} ${vybrane.length === 1 ? 'zdroj' : vybrane.length < 5 ? 'zdroje' : 'zdrojů'} · ${Math.round(znaku / 1000)} tis. znaků`
                : 'AI píše jen ze zadání'}</small>
            </span>
          </label>
          {value.use && (
            <>
              <p className="ig-muted">
                AI z nich vezme jen to, co se k tématu hodí. Co v nich není, si nemá vymýšlet.
              </p>
              <button type="button" className="ar-know-toggle" onClick={() => setOpen(v => !v)}>
                <Icon name={open ? 'chevDown' : 'chevRight'} size={12} />
                {value.ids === null ? 'Všechny zapnuté zdroje' : `Vybrané zdroje (${vybrane.length})`}
              </button>
              {open && (
                <div className="ar-know-list">
                  {zapnute.map(r => {
                    const on = value.ids === null || value.ids.includes(r.id);
                    return (
                      <label key={r.id} className="pt-check">
                        <input type="checkbox" checked={on} onChange={e => {
                          const now = value.ids === null ? zapnute.map(x => x.id) : value.ids;
                          const next = e.target.checked ? [...now, r.id] : now.filter(x => x !== r.id);
                          onChange({ ...value, ids: next.length === zapnute.length ? null : next });
                        }} />
                        <span>
                          <b>{r.title}</b>
                          <small>{r.kind === 'clanek' ? 'článek' : r.kind === 'soubor' ? r.fileName || 'soubor' : 'text'}
                            {' · '}{Math.max(1, Math.round(r.chars / 1000))} tis. znaků</small>
                        </span>
                      </label>
                    );
                  })}
                </div>
              )}
            </>
          )}
        </>
      )}
    </section>
  );
}

/* ---------- odkaz na jiný článek ---------- */

/**
 * Výběr hotových článků k propojení. Články, které na sebe odkazují,
 * čte vyhledávač jako téma pokryté do hloubky a čtenář má kam pokračovat.
 */
export function ArticleLinkPicker({ exclude, have, langs, onAdd, onClose, title, action }: {
  exclude?: number;
  have: number[];
  langs: { code: string; label: string }[];
  onAdd: (items: { id: number; title: string; urls: Record<string, string> }[]) => void;
  onClose: () => void;
  title?: string;
  action?: string;
}) {
  const toast = useToast();
  const [rows, setRows] = useState<{ id: number; title: string; urls: Record<string, string> }[] | null>(null);
  const [query, setQuery] = useState('');
  const [picked, setPicked] = useState<number[]>([]);
  useEffect(() => {
    api.articles.linkTargets().then(setRows).catch(e => { toast(e.message, 'error'); setRows([]); });
  }, [toast]);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);
  const fold = (t: string) => t.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');
  const list = (rows ?? []).filter(one => one.id !== exclude && (!query.trim() || fold(one.title).includes(fold(query.trim()))));
  const vybrat = list.filter(one => picked.includes(one.id));
  return (
    <div className="overlay" onMouseDown={e => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="modal ar-picker ar-catpick">
        <div className="modal-head">
          <div className="modal-title"><Icon name="fileText" size={16} /> {title ?? 'Související články'}</div>
          <span style={{ flex: 1 }} />
          <button className="icon-btn" onClick={onClose}><Icon name="x" size={16} /></button>
        </div>
        <div className="pt-filters">
          <div className="ig-search">
            <Icon name="search" size={14} />
            <input autoFocus value={query} onChange={e => setQuery(e.target.value)} placeholder="Hledat článek" />
          </div>
          <span className="ig-muted">Vybráno {picked.length}</span>
        </div>
        <div className="modal-body ar-picker-body">
          {rows === null && <div className="ig-muted">Načítám články…</div>}
          {rows !== null && list.length === 0 && <div className="ig-muted">Žádný napsaný článek.</div>}
          {list.map(one => {
            const uz = have.includes(one.id);
            const on = picked.includes(one.id);
            return (
              <button key={one.id} type="button" disabled={uz} className={`ar-cat ${on || uz ? 'on' : ''} ${uz ? 'uz' : ''}`}
                onClick={() => setPicked(prev => on ? prev.filter(x => x !== one.id) : [...prev, one.id])}>
                <span className={`ar-cat-box ${on || uz ? 'on' : ''}`}>{(on || uz) && <Icon name="check" size={11} />}</span>
                <span className="ar-cat-name">
                  <b>{one.title}</b>
                  {uz && <small className="ig-muted">už vybraný</small>}
                </span>
                <span className="ar-cat-langs">
                  {langs.map(l => (
                    <span key={l.code} className={one.urls[l.code] ? 'ok' : 'no'} data-tip={one.urls[l.code] || 'V tomhle jazyce článek není'}>
                      {l.code.toUpperCase()}
                    </span>
                  ))}
                </span>
              </button>
            );
          })}
        </div>
        <div className="modal-foot">
          <span style={{ flex: 1 }} />
          <button className="btn ghost" onClick={onClose}>Zrušit</button>
          <button className="btn primary" disabled={vybrat.length === 0} onClick={() => { onAdd(vybrat); onClose(); }}>
            <Icon name="plus" size={13} /> {action ?? 'Přidat do článku'} ({vybrat.length})
          </button>
        </div>
      </div>
    </div>
  );
}
