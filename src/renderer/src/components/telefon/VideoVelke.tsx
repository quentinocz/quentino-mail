import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import type { VidBarva, VidStyl, VidTitulek, VidZarovnani } from '@shared/videoedit';
import { BARVY, POMERY, STYLY, ZAROVNANI, cas, doladeni, pozicePodleMista, textTitulku } from '@shared/videoedit';
import Icon from '../Icon';
import type { Strih } from '../instagram/useStrih';
import { mistoTitulku, type KresbaMisto } from '../instagram/videokresba';
import { Jazyky, Pisma, Posuvnik } from './VideoTelefon';

/**
 * Velké video: obraz přes celou obrazovku, tlačítka na něm, dole pás s časem.
 *
 * Titulek se vybere klepnutím přímo na obraze, tahem se posune a dvěma prsty
 * zvětší. Pás se pod ryskou uprostřed posouvá prstem — kde je ryska, to je
 * vidět. Co se sem nevejde, je pod „Podrobně“.
 */

type Panel = 'vzhled' | 'jazyk' | null;

export function useVelke(s: Strih) {
  const [pise, setPise] = useState<string | null>(null);
  const [panel, setPanel] = useState<Panel>(null);
  const [smazany, setSmazany] = useState<VidTitulek | null>(null);
  /** Právě se táhne titulek v pásu — pás pod prstem nesmí uhnout. */
  const tahne = useRef(false);
  const vybrany = s.p?.titulky.find(t => t.id === s.podrobne) ?? null;

  useEffect(() => {
    if (!smazany) return;
    const c = window.setTimeout(() => setSmazany(null), 6000);
    return () => window.clearTimeout(c);
  }, [smazany]);

  // Kdo odjede v čase jinam, titulek už nevidí, takže ho ani neupravuje
  useEffect(() => {
    if (!vybrany || pise || tahne.current) return;
    if (s.kde < vybrany.od - 0.06 || s.kde > vybrany.do + 0.06) { s.setPodrobne(null); setPanel(x => (x === 'vzhled' ? null : x)); }
  }, [s.kde, vybrany, pise]);

  const stuj = () => { if (s.hraje) void s.prehraj(); };
  const vyber = (t: VidTitulek) => { stuj(); setPanel(null); s.setPodrobne(t.id); s.naTitulek(t); };
  const zrus = () => { s.setPodrobne(null); setPanel(null); };
  const pis = (t: VidTitulek) => { vyber(t); setPise(t.id); };
  const pridej = () => {
    stuj();
    // Když už v tu chvíli nějaký titulek je, nový se položí jinam, ne přes něj
    const tam = s.p!.titulky.filter(t => s.kde >= t.od && s.kde <= t.do).map(t => t.pozice);
    const volne = (['dole', 'stred', 'nahore'] as const).find(x => !tam.includes(x));
    const t = s.pridejTitulek(undefined, tam.length && volne ? { pozice: volne } : {});
    if (t) pis(t);
  };
  const dopis = () => {
    const t = s.p!.titulky.find(x => x.id === pise);
    setPise(null);
    // Prázdný titulek by jen překážel a pak bránil dokončení
    if (t && !Object.values(t.texty).some(x => x?.trim())) { s.smazTitulek(t.id); s.setPodrobne(null); }
  };
  const smaz = (t: VidTitulek) => { zrus(); setSmazany(t); s.smazTitulek(t.id); };
  const vrat = () => {
    if (!smazany || !s.p) return;
    s.uloz({ ...s.p, titulky: [...s.p.titulky, smazany].sort((a, b) => a.od - b.od) });
    setSmazany(null);
  };
  const zavri = () => { if (pise) dopis(); zrus(); };
  return { vybrany, pise, panel, setPanel, smazany, vrat, tahne, vyber, zrus, pis, pridej, dopis, smaz, zavri };
}
type Velke = ReturnType<typeof useVelke>;

export function vzhledVsem(s: Strih, t: VidTitulek): void {
  const p = s.p!;
  s.uloz({ ...p, titulky: p.titulky.map(x => ({ ...x, styl: t.styl, pozice: t.pozice, velikost: t.velikost, barva: t.barva, posunX: t.posunX, posunY: t.posunY, zarovnani: t.zarovnani, pismo: t.pismo })) });
}

/* ---------- na obraze ---------- */

export function NaObraze({ s, v }: { s: Strih; v: Velke }) {
  const p = s.p!;
  const plocha = useRef<HTMLDivElement | null>(null);
  const prsty = useRef(new Map<number, { x: number; y: number }>());
  const tah = useRef<{ x: number; y: number; id: string | null; misto: KresbaMisto | null; posunX: number; hnul: boolean; roztec: number; velikost: number } | null>(null);
  const [vede, setVede] = useState(false);

  const misto = (t: VidTitulek): KresbaMisto | null => {
    const text = textTitulku(t, s.lang, p.zdroj);
    const r = POMERY[p.pomer];
    return text ? mistoTitulku(r.sirka / 4, r.vyska / 4, { text, styl: t.styl, pozice: t.pozice, ...doladeni(t), pismo: t.pismo || p.pismo || '' }) : null;
  };
  const videt = p.titulky.filter(t => s.kde >= t.od - 0.001 && s.kde <= t.do);
  const ramecek = v.vybrany && videt.includes(v.vybrany) ? misto(v.vybrany) : null;

  const kde = (e: React.PointerEvent) => {
    const r = plocha.current!.getBoundingClientRect();
    return { x: (e.clientX - r.left) / r.width, y: (e.clientY - r.top) / r.height };
  };
  const roztecPrstu = () => { const [a, b] = [...prsty.current.values()]; return a && b ? Math.hypot(a.x - b.x, a.y - b.y) : 0; };

  const dolu = (e: React.PointerEvent) => {
    if (v.pise) return;
    plocha.current!.setPointerCapture(e.pointerId);
    prsty.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (prsty.current.size === 2) {
      // Dva prsty zvětšují vybraný titulek
      if (tah.current && v.vybrany) { tah.current = { ...tah.current, id: v.vybrany.id, hnul: true, roztec: roztecPrstu(), velikost: doladeni(v.vybrany).velikost }; }
      return;
    }
    const b = kde(e);
    const trefa = [...videt].reverse().find(t => {
      const m = misto(t);
      return m && b.x > m.x - 0.03 && b.x < m.x + m.w + 0.03 && b.y > m.y - 0.02 && b.y < m.y + m.h + 0.02;
    }) ?? null;
    tah.current = { ...b, id: trefa?.id ?? null, misto: trefa ? misto(trefa) : null, posunX: trefa ? doladeni(trefa).posunX : 0, hnul: false, roztec: 0, velikost: 1 };
  };
  const pohyb = (e: React.PointerEvent) => {
    const t = tah.current;
    if (!t || !prsty.current.has(e.pointerId)) return;
    prsty.current.set(e.pointerId, { x: e.clientX, y: e.clientY });
    if (t.roztec > 0) {
      if (prsty.current.size === 2 && t.id) s.upravTitulek(t.id, { velikost: Math.max(0.7, Math.min(1.5, t.velikost * roztecPrstu() / t.roztec)) });
      return;
    }
    const b = kde(e);
    const r = plocha.current!.getBoundingClientRect();
    if (!t.hnul && Math.hypot((b.x - t.x) * r.width, (b.y - t.y) * r.height) < 7) return;
    const titulek = p.titulky.find(x => x.id === t.id);
    if (!t.hnul) { t.hnul = true; if (titulek && v.vybrany?.id !== titulek.id) v.vyber(titulek); }
    if (!titulek || !t.misto) return;
    let x = Math.max(-0.4, Math.min(0.4, t.posunX + b.x - t.x));
    // U středu se titulek přichytí; rovně se prstem jinak trefit nedá
    const naStred = Math.abs(x) < 0.025 && (titulek.zarovnani ?? 'stred') === 'stred';
    if (naStred) x = 0;
    setVede(naStred);
    s.upravTitulek(titulek.id, { posunX: x, ...pozicePodleMista(t.misto.stred + b.y - t.y, t.misto.blok) });
  };
  const nahoru = (e: React.PointerEvent) => {
    const t = tah.current;
    prsty.current.delete(e.pointerId);
    setVede(false);
    if (prsty.current.size) return;
    tah.current = null;
    if (!t || t.hnul || e.type === 'pointercancel') return;
    const titulek = p.titulky.find(x => x.id === t.id);
    if (titulek) { if (v.vybrany?.id === titulek.id) v.pis(titulek); else v.vyber(titulek); }
    else if (v.vybrany || v.panel) v.zrus();
    else void s.prehraj();
  };

  return (
    <div ref={plocha} className="vv-plocha" onPointerDown={dolu} onPointerMove={pohyb} onPointerUp={nahoru} onPointerCancel={nahoru}>
      {vede && <i className="vv-stred" />}
      {ramecek && !v.pise && <i className="vv-ramecek" style={{ left: `${ramecek.x * 100}%`, top: `${ramecek.y * 100}%`, width: `${ramecek.w * 100}%`, height: `${ramecek.h * 100}%` }} />}
      {!s.hraje && !v.vybrany && !v.panel && !v.pise && <span className="vv-pustit"><Icon name="play" size={30} /></span>}
    </div>
  );
}

export function Tlacitka({ s, v, onRozbal }: { s: Strih; v: Velke; onRozbal: (krok: number) => void }) {
  if (v.pise) return null;
  const t = v.vybrany;
  return (
    <div className={`vv-tlacitka ${s.hraje ? 'hraje' : ''} ${v.panel ? 'uzke' : ''}`}>
      {t ? (
        <>
          <button onClick={() => v.pis(t)}><i><Icon name="pen" size={21} /></i>Přepsat</button>
          <button className={v.panel === 'vzhled' ? 'on' : ''} onClick={() => v.setPanel(v.panel === 'vzhled' ? null : 'vzhled')}><i><Icon name="sliders" size={21} /></i>Vzhled</button>
          <button onClick={() => v.smaz(t)}><i><Icon name="trash" size={21} /></i>Smazat</button>
          <button onClick={v.zrus}><i><Icon name="check" size={22} /></i>Hotovo</button>
        </>
      ) : (
        <>
          <button className="hlavni" onClick={v.pridej}><i>Aa</i>Titulek</button>
          <button onClick={() => onRozbal(0)}><i><Icon name="layers" size={21} /></i>Záběry</button>
          <button onClick={() => onRozbal(2)}><i><Icon name="megaphone" size={21} /></i>Zvuk</button>
          {s.trhy.length > 1 && <button className={v.panel === 'jazyk' ? 'on' : ''} onClick={() => v.setPanel(v.panel === 'jazyk' ? null : 'jazyk')}><i className="vv-jazyk">{s.lang}</i>Jazyk</button>}
        </>
      )}
    </div>
  );
}

/* ---------- pod obrazem ---------- */

export function Spodek({ s, v, onRozbal }: { s: Strih; v: Velke; onRozbal: (krok: number) => void }) {
  const t = v.vybrany;
  if (v.pise && t) return <Psani s={s} v={v} t={t} />;
  return (
    <div className="vv-spodek">
      {v.panel === 'vzhled' && t && <Vzhled s={s} t={t} />}
      {v.panel === 'jazyk' && <Jazyk s={s} />}
      {v.smazany && <div className="vv-vratit"><span>Titulek smazaný.</span><button onClick={v.vrat}>Vrátit</button></div>}
      <div className="vv-rada">
        <button className="vv-play" onClick={() => void s.prehraj()} aria-label={s.hraje ? 'Zastavit' : 'Přehrát'}><Icon name={s.hraje ? 'pause' : 'play'} size={20} /></button>
        <span className="vv-cas"><b>{cas(s.kde)}</b> / {cas(s.delka)}</span>
        <button className="vv-podrobne" onClick={() => onRozbal(1)}><Icon name="chevUp" size={16} /> Podrobně</button>
      </div>
      {v.panel !== 'vzhled' && <Pas s={s} v={v} />}
      {v.panel === null && (
        <p className="vv-rada-text">{t ? 'Titulek na videu posuneš prstem, dvěma prsty ho zvětšíš. Kraje v pásu určují, jak dlouho je vidět.'
          : s.p!.titulky.length ? 'Posuň pás prstem. Na titulek klepni a uprav ho.' : 'Posuň pás, kde má text naskočit, a klepni na Titulek.'}</p>
      )}
    </div>
  );
}

/** Pás se snímky a titulky; ryska stojí uprostřed a pás pod ní jezdí. */
function Pas({ s, v }: { s: Strih; v: Velke }) {
  const ram = useRef<HTMLDivElement | null>(null);
  const [sirka, setSirka] = useState(window.innerWidth);
  const ted = useRef(s);
  ted.current = s;
  /** Pás vede prst (i setrvačnost po něm), ne přehrávač. */
  const prst = useRef(false);
  const dotyk = useRef(false);
  const konec = useRef(0);
  const snimek = useRef(0);
  const naVterinu = Math.max(46, Math.min(110, (sirka * 0.8) / Math.max(0.5, s.delka)));

  useEffect(() => {
    const el = ram.current!;
    const hlidac = new ResizeObserver(() => setSirka(el.clientWidth));
    hlidac.observe(el);
    return () => { hlidac.disconnect(); window.clearTimeout(konec.current); cancelAnimationFrame(snimek.current); };
  }, []);

  useLayoutEffect(() => {
    if (!prst.current && !v.tahne.current && ram.current) ram.current.scrollLeft = s.kde * naVterinu;
  }, [s.kde, naVterinu, sirka]);

  const pustPozdeji = () => { window.clearTimeout(konec.current); konec.current = window.setTimeout(() => { if (!dotyk.current) prst.current = false; }, 180); };
  const vezmi = () => { prst.current = true; if (ted.current.hraje) void ted.current.prehraj(); };
  const posun = () => {
    if (!prst.current || v.tahne.current) return;
    pustPozdeji();
    // Jedno přetočení na snímek obrazovky stačí, víc by video zahltilo
    if (!snimek.current) snimek.current = requestAnimationFrame(() => { snimek.current = 0; if (ram.current) void ted.current.skoc(ram.current.scrollLeft / naVterinu); });
  };

  /* Titulky, které se v čase překrývají, jdou pod sebe */
  const konce: number[] = [];
  const pruhy = [...s.p!.titulky].sort((a, b) => a.od - b.od).map(t => {
    let r = konce.findIndex(x => x <= t.od + 0.01);
    if (r < 0) r = Math.min(konce.length, 2);
    konce[r] = Math.max(konce[r] ?? 0, t.do);
    return { t, r };
  });
  const konecTahu = () => { s.konecTahu(); v.tahne.current = false; };

  return (
    <div className="vv-pas-obal">
      <div className="vv-pas" ref={ram} onScroll={posun}
        onTouchStart={() => { dotyk.current = true; if (!v.tahne.current) vezmi(); }}
        onTouchEnd={() => { dotyk.current = false; pustPozdeji(); }} onTouchCancel={() => { dotyk.current = false; pustPozdeji(); }}
        onWheel={() => { vezmi(); pustPozdeji(); }}>
        <div className="vv-draha" ref={s.osaRef} style={{ width: s.delka * naVterinu, margin: `0 ${sirka / 2}px` }}
          onPointerMove={s.behemTahu} onPointerUp={konecTahu} onPointerCancel={konecTahu}
          onClick={e => void s.skoc((e.clientX - e.currentTarget.getBoundingClientRect().left) / naVterinu)}>
          <div className="vv-titulky" style={{ height: Math.max(1, konce.length) * 34 }}>
            {pruhy.map(({ t, r }) => {
              const on = v.vybrany?.id === t.id;
              const chyt = (druh: 'celý' | 'od' | 'do') => (e: React.PointerEvent) => { if (!on) return; v.tahne.current = true; s.zacniTah(e, t, druh); };
              return (
                <div key={t.id} className={`vv-pruh ${on ? 'on' : ''}`} style={{ left: t.od * naVterinu, width: (t.do - t.od) * naVterinu, top: r * 34 }}
                  onPointerDown={chyt('celý')} onClick={e => { e.stopPropagation(); if (!on) v.vyber(t); }}>
                  <span>{textTitulku(t, s.lang, s.p!.zdroj) || 'bez textu'}</span>
                  {on && <><i onPointerDown={chyt('od')} /><i className="do" onPointerDown={chyt('do')} /></>}
                </div>
              );
            })}
          </div>
          <div className="vv-film">
            {s.klipy.map((k, i) => {
              const m = s.rozvrzeni.místa[i];
              return <div key={k.id} style={{ left: m.start * naVterinu, width: m.delka * naVterinu }}>{(s.snimky[k.id] ?? []).map((src, j) => <img key={j} src={src} alt="" draggable={false} />)}</div>;
            })}
          </div>
        </div>
      </div>
      <i className="vv-ryska" />
    </div>
  );
}

function Styly({ s, t }: { s: Strih; t: VidTitulek }) {
  return <div className="vv-cipy">{(Object.keys(STYLY) as VidStyl[]).map(x => (
    <button key={x} className={t.styl === x ? 'on' : ''} onPointerDown={e => e.preventDefault()} onClick={() => s.upravTitulek(t.id, { styl: x })}>{STYLY[x].nazev}</button>
  ))}</div>;
}

/** Psaní: video zůstává vidět a titulek se na něm mění s každým písmenem. */
function Psani({ s, v, t }: { s: Strih; v: Velke; t: VidTitulek }) {
  const pole = useRef<HTMLTextAreaElement | null>(null);
  // Hned, ještě v rámci klepnutí — později už iOS klávesnici neotevře
  useLayoutEffect(() => { const el = pole.current; el?.focus({ preventScroll: true }); el?.setSelectionRange(el.value.length, el.value.length); }, [t.id]);
  const cizi = s.lang !== s.p!.zdroj && !t.texty?.[s.lang]?.trim() ? textTitulku(t, s.lang, s.p!.zdroj) : '';
  return (
    <div className="vv-spodek vv-psani">
      <Styly s={s} t={t} />
      <div>
        <textarea ref={pole} rows={2} value={t.texty?.[s.lang] ?? ''} placeholder={cizi || 'Napiš titulek 👋'} aria-label={`Text titulku ${s.lang}`} onChange={e => s.textTitulku2(t, e.target.value)} />
        <button className="vv-play" aria-label="Hotovo" onClick={v.dopis}><Icon name="check" size={22} /></button>
      </div>
    </div>
  );
}

function Vzhled({ s, t }: { s: Strih; t: VidTitulek }) {
  const d = doladeni(t);
  return (
    <div className="vv-panel">
      <Styly s={s} t={t} />
      <div className="vv-cipy vv-barvy">{(Object.keys(BARVY) as VidBarva[]).map(x => (
        <button key={x} className={d.barva === x ? 'on' : ''} onClick={() => s.upravTitulek(t.id, { barva: x })}>{BARVY[x].css && <i style={{ background: BARVY[x].css }} />}{BARVY[x].nazev}</button>))}</div>
      <Posuvnik nazev="Velikost" hodnota={`${Math.round(d.velikost * 100)} %`} min={0.7} max={1.5} step={0.05} value={d.velikost} onZmena={x => s.upravTitulek(t.id, { velikost: x })} />
      <div className="lang-switch">{(Object.keys(ZAROVNANI) as VidZarovnani[]).map(x => <button key={x} className={`lang-btn ${d.zarovnani === x ? 'active' : ''}`} onClick={() => s.upravTitulek(t.id, { zarovnani: x })}>{ZAROVNANI[x]}</button>)}</div>
      <div className="pd-dve">
        <Pisma s={s} hodnota={t.pismo ?? ''} prazdne="Písmo značky" onZmena={x => { s.upravTitulek(t.id, { pismo: x }); void s.nactiPismo(x); }} />
        <button className="btn" disabled={s.p!.titulky.length < 2} onClick={() => vzhledVsem(s, t)}>Stejně všem</button>
      </div>
    </div>
  );
}

function Jazyk({ s }: { s: Strih }) {
  const zdroj = s.p!.zdroj;
  const chybi = s.lang === zdroj ? s.neprelozene : s.neprelozene.includes(s.lang) ? [s.lang] : [];
  return (
    <div className="vv-panel">
      <Jazyky s={s} />
      <div className="vv-preklad">
        <span>{s.pracuje || (!s.p!.titulky.length ? 'Nejdřív přidej titulek.' : chybi.length ? `Chybí překlad: ${chybi.join(', ')}` : 'Všechno je přeložené.')}</span>
        {chybi.length > 0 && <button className="btn primary" disabled={!!s.pracuje} onClick={() => void s.prelozit(chybi)}>{s.pracuje ? <span className="spinner-inline" /> : <Icon name="globe" size={14} />} Přeložit</button>}
      </div>
    </div>
  );
}
