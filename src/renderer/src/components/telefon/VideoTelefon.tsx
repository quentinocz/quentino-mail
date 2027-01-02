import { useState } from 'react';
import type { IgOverview } from '@shared/types';
import type { VidBarva, VidKlip, VidPomer, VidPozice, VidPrechod, VidStyl, VidTitulek, VidZarovnani } from '@shared/videoedit';
import {
  BARVY, FORMATY, POMERY, POZICE, PRECHODY, STYLY, ZAROVNANI, cas, doladeni, formatDef, potize, textTitulku, vyrez
} from '@shared/videoedit';
import { api } from '../../api';
import Icon from '../Icon';
import { HudbaPanel, KonecPanel } from '../instagram/VidDoplnky';
import { useStrih, type Strih } from '../instagram/useStrih';
import { Nacitam } from './Obrazovka';
import { NaObraze, Spodek, Tlacitka, useVelke, vzhledVsem } from './VideoVelke';

/**
 * Video s titulky na telefonu.
 *
 * Hlavní je velké video s ovládáním na obraze (`VideoVelke`). Všechno ostatní
 * je o klepnutí dál v krocích video → titulky → zvuk → hotovo. Umí totéž co
 * počítač, pracuje nad tímtéž `useStrih`.
 */

const KROKY = ['Video', 'Titulky', 'Zvuk', 'Hotovo'] as const;
const TVARY: Record<VidPomer, string> = { '9:16': 'Na výšku (reel)', '4:5': 'Příspěvek', '1:1': 'Čtverec', '16:9': 'Na šířku' };

export default function VideoTelefon({ overview, postId, onBack }: { overview: IgOverview; postId: number | null; onBack: () => void }) {
  const s = useStrih({ overview, postId });
  const [krok, setKrok] = useState(0);
  /** Velké video s ovládáním na obraze, nebo rozepsané kroky se vším všudy. */
  const [podrobne, setPodrobne] = useState(false);
  const { p, klipy, delka, zvuk, rezim, vybranyKlip, hraje } = s;
  const velke = klipy.length > 0 && !podrobne;
  const v = useVelke(s);

  /* Mimo první krok se ukazuje celé video, ne zdroj jednoho záběru */
  const naKrok = (i: number) => {
    setKrok(i);
    window.setTimeout(() => document.querySelector('.ig-main')?.scrollTo(0, 0), 0);
    if (i === 0) return;
    if (s.rezim === 'zaber') { s.setVybrany(null); s.setRezim('osa'); }
    // V titulcích se rovnou ukáže první z nich, ať je vidět, jak vypadá
    const prvni = [...(p?.titulky ?? [])].sort((a, b) => a.od - b.od)[0];
    if (i === 1 && prvni) void s.skoc(prvni.od + 0.1); else if (s.rezim === 'zaber') void s.skoc(0);
  };
  const rozbal = (i: number) => { if (hraje) void s.prehraj(); v.zavri(); setPodrobne(true); naKrok(i); };
  const naVelke = () => {
    window.setTimeout(() => document.querySelector('.ig-main')?.scrollTo(0, 0), 0);
    setPodrobne(false);
    s.setPodrobne(null);
    if (s.rezim === 'zaber') {
      const i = klipy.findIndex(k => k.id === s.vybrany);
      if (hraje) void s.prehraj();
      s.setVybrany(null); s.setRezim('osa'); void s.skoc(s.rozvrzeni.místa[i]?.start ?? 0);
    }
  };
  if (!p) return <div className="vt"><Nacitam text="Otevírám video…" /></div>;

  const zaber = rezim === 'zaber' && vybranyKlip;
  const celkem = zaber ? vybranyKlip.zdrojDelka : delka;
  const ted = zaber ? s.kdeZdroj : s.kde;
  const hotovych = Object.keys(p.hotovo ?? {}).length;
  const splneno = [klipy.length > 0, p.titulky.length > 0 && p.titulky.every(t => textTitulku(t, p.zdroj, p.zdroj)), zvuk.druh !== 'original' || !!p.hudba, hotovych > 0];

  return (
    <div className={`vt ${velke ? 'vv' : ''}`}>
      {velke ? (
        <div key="hlava" className="vv-hlava">
          <button className="vv-kulate" aria-label="Zpět k příspěvku" onClick={onBack}><Icon name="chevLeft" size={22} /></button>
          {/* Při psaní se potvrzuje fajfkou u textu, dvě „hotovo“ by se pletla */}
          {!v.pise && <button className="vv-hotovo" onClick={() => rozbal(3)}>Dokončit <Icon name="chevRight" size={16} /></button>}
        </div>
      ) : (
        <div key="hlava" className="pd-hlava">
          <button className="btn ghost" onClick={klipy.length ? naVelke : onBack}><Icon name="chevLeft" size={16} /> Zpět</button>
          <b>{klipy.length ? 'Podrobně' : 'Video s titulky'}</b>
          {klipy.length > 0 && <button className="btn ghost vt-zvetsit" onClick={naVelke}><Icon name="expand" size={16} /> Velké video</button>}
        </div>
      )}

      {/* Přehrávač je v obou podobách tentýž prvek — přepnutí ho nesmí zahodit, video by se načítalo znovu */}
      {klipy.length > 0 && (
        <div key="nahled" className="vt-nahled">
          <div className={`qv-obal pomer-${p.pomer.replace(':', '-')}`} ref={s.obal} onClick={velke ? undefined : () => void s.prehraj()}>
            <video ref={s.vidA} playsInline preload="auto" />
            <video ref={s.vidB} playsInline preload="auto" style={{ opacity: 0 }} />
            <div ref={s.zavoj} className="qv-zavoj" style={{ opacity: 0 }} />
            <canvas ref={s.platno} className="qv-titulky" />
            {zaber && <div className="qv-stitek">Záběr {klipy.indexOf(vybranyKlip) + 1}</div>}
            {velke && <NaObraze s={s} v={v} />}
          </div>
          {velke ? <Tlacitka s={s} v={v} /> : (
            <div className="vt-ovladani">
              <button className="vt-play" onClick={() => void s.prehraj()} aria-label={hraje ? 'Zastavit' : 'Přehrát'}><Icon name={hraje ? 'pause' : 'play'} size={20} /></button>
              <input type="range" min={0} max={Math.max(0.1, celkem)} step={0.05} value={Math.min(ted, celkem)} aria-label="Posun videa"
                onChange={e => (zaber ? s.skocVeZdroji(Number(e.target.value)) : void s.skoc(Number(e.target.value)))} />
              <span>{cas(ted)}<small> / {cas(celkem)}</small></span>
            </div>
          )}
        </div>
      )}

      {velke ? <Spodek s={s} v={v} onRozbal={rozbal} /> : (
        <>
          <nav className="vt-kroky">
            {KROKY.map((n, i) => (
              <button key={n} className={`${krok === i ? 'on' : ''} ${splneno[i] ? 'ok' : ''}`} disabled={i > 0 && !klipy.length} onClick={() => naKrok(i)}>
                <span>{splneno[i] && krok !== i ? <Icon name="check" size={12} /> : i + 1}</span>{n}
              </button>
            ))}
          </nav>

          <div className="vt-telo">
            {krok === 0 && <KrokVideo s={s} />}
            {krok === 1 && <KrokTitulky s={s} />}
            {krok === 2 && <KrokZvuk s={s} />}
            {krok === 3 && <KrokHotovo s={s} onBack={onBack} />}
          </div>

          {klipy.length > 0 && krok < 3 && (
            <div className="pd-paticka">
              <button className="btn primary tn-velke" onClick={() => naKrok(krok + 1)}>
                {['Dál: přidat titulky', 'Dál: zvuk', 'Dál: dokončit'][krok]} <Icon name="chevRight" size={16} />
              </button>
            </div>
          )}
        </>
      )}
    </div>
  );
}

const procent = (x: number, z: number) => `${Math.max(0, Math.min(100, (x / Math.max(0.1, z)) * 100))}%`;

/* ---------- 1 video ---------- */

function KrokVideo({ s }: { s: Strih }) {
  const p = s.p!;
  const { klipy, pracuje } = s;
  const pridat = (
    <div className="pd-dve">
      <button className={`btn tn-velke ${klipy.length ? '' : 'primary'}`} disabled={!!pracuje} onClick={() => void s.pridejKlipy('kamera')}><Icon name="camera" size={18} /> {klipy.length ? 'Přitočit' : 'Natočit'}</button>
      <button className="btn tn-velke" disabled={!!pracuje} onClick={() => void s.pridejKlipy('knihovna')}><Icon name="image" size={17} /> Z telefonu</button>
    </div>
  );
  if (!klipy.length) {
    return (
      <>
        <div className="empty-state"><div className="big">🎬</div>
          <p>Začni videem.</p><p className="desc">Natoč ho teď, nebo vyber jedno či víc z telefonu. Spojí se za sebe.</p></div>
        {pracuje ? <Nacitam text={pracuje} /> : pridat}
      </>
    );
  }
  return (
    <>
      <p className="desc">{klipy.length === 1 ? 'Klepni na záběr a zkrať ho.' : 'Klepni na záběr, který chceš zkrátit nebo přesunout.'}</p>
      {klipy.map((k, i) => (
        <div key={k.id}>
          {i > 0 && <Prechod k={k} s={s} />}
          <Zaber k={k} i={i} s={s} />
        </div>
      ))}
      {pracuje ? <Nacitam text={pracuje} /> : pridat}
      <KonecPanel s={s} />

      <details className="vt-vic">
        <summary>Víc možností</summary>
        <div className="vt-skupina"><span className="pt-popisek">Tvar videa</span>
          <div className="vt-cipy">{(Object.keys(POMERY) as VidPomer[]).map(x => (
            <button key={x} className={p.pomer === x ? 'on' : ''} onClick={() => s.uloz({ ...p, pomer: x })}>{TVARY[x]}</button>
          ))}</div></div>
        <div className="vt-skupina"><span className="pt-popisek">Znělky — logo na začátek, odkaz na konec</span>
          {s.znelky.map(z => (
            <div key={z.id} className="vt-znelka">
              <input value={z.nazev} aria-label="Název znělky" onChange={e => s.setZnelky(s.znelky.map(x => (x.id === z.id ? { ...x, nazev: e.target.value } : x)))}
                onBlur={e => void api.ig.stingSave(z.id, { nazev: e.target.value }).then(s.setZnelky)} />
              <button className="btn" onClick={() => s.pridejZnelku(z, 'zacatek')}>Na začátek</button>
              <button className="btn" onClick={() => s.pridejZnelku(z, 'konec')}>Na konec</button>
              <button className="icon-btn" aria-label="Odebrat znělku" onClick={() => void api.ig.stingRemove(z.id).then(s.setZnelky)}><Icon name="trash" size={15} /></button>
            </div>
          ))}
          <button className="btn ghost" onClick={() => void api.ig.stingAdd('kamkoli').then(s.setZnelky)}><Icon name="plus" size={14} /> Přidat znělku z telefonu</button></div>
        {s.trhy.length > 1 && (
          <div className="vt-skupina"><span className="pt-popisek">Jiné záběry pro jiný trh</span>
            <Jazyky s={s} />
            {s.lang === p.zdroj ? <p className="desc">{p.zdroj} jsou společné záběry pro všechny.</p>
              : s.vlastniKlipy ? <button className="btn" onClick={s.spolecneKlipy}>{s.lang}: vrátit společné záběry</button>
                : <button className="btn" onClick={s.vlastniKlipyTrhu}>{s.lang}: použít jiné záběry</button>}</div>
        )}
      </details>
    </>
  );
}

function Zaber({ k, i, s }: { k: VidKlip; i: number; s: Strih }) {
  const on = s.vybrany === k.id;
  const snimek = s.snimky[k.id]?.[0];
  const v = vyrez(k);
  const zavri = () => { s.setVybrany(null); s.setRezim('osa'); void s.skoc(s.rozvrzeni.místa[i]?.start ?? 0); };
  return (
    <div className={`vt-zaber ${on ? 'on' : ''}`}>
      <button className="vt-zaber-hlava" aria-expanded={on} onClick={() => { if (on) return zavri(); s.setVybrany(k.id); s.setPrechodMenu(null); void s.doZaberu(k); }}>
        {snimek ? <img src={snimek} alt="" /> : <span className="tn-bez"><Icon name="play" size={16} /></span>}
        <span><b>{k.konec ? 'Video na konec' : k.znelka ? 'Znělka' : `Záběr ${i + 1}`}</b><small>{cas(k.do - k.od)}{k.zdrojDelka - (k.do - k.od) > 0.3 ? ` z ${cas(k.zdrojDelka)}` : ''}</small></span>
        <Icon name={on ? 'chevUp' : 'chevDown'} size={18} />
      </button>
      {on && (
        <div className="vt-uprava">
          <p className="desc">Táhni za fialové okraje — zůstane jen to mezi nimi.</p>
          <div className="qv-vystrizek vt-vystrizek" ref={s.strihRef} onPointerMove={s.behemStrihu} onPointerUp={s.konecStrihu} onPointerCancel={s.konecStrihu}>
            {(s.zdrojSnimky[k.id] ?? []).length > 0 && <div className="qv-snimky qv-snimky-zdroj" aria-hidden="true">{s.zdrojSnimky[k.id].map((src, j) => <img key={j} src={src} alt="" />)}</div>}
            <div className="qv-vystrizek-mimo" style={{ left: 0, width: procent(k.od, k.zdrojDelka) }} />
            <div className="qv-vystrizek-mimo" style={{ left: procent(k.do, k.zdrojDelka), right: 0 }} />
            <div className="qv-vystrizek-vybrano" style={{ left: procent(k.od, k.zdrojDelka), width: procent(k.do - k.od, k.zdrojDelka) }} />
            <div className="qv-hlava qv-hlava-zdroj" style={{ left: procent(s.kdeZdroj, k.zdrojDelka) }} />
            <button className="qv-vystrizek-uchop" aria-label="Začátek záběru" style={{ left: procent(k.od, k.zdrojDelka) }} onPointerDown={e => s.zacniStrih(e, 'od')} />
            <button className="qv-vystrizek-uchop" aria-label="Konec záběru" style={{ left: procent(k.do, k.zdrojDelka) }} onPointerDown={e => s.zacniStrih(e, 'do')} />
          </div>
          <button className="btn" onClick={() => void s.prehrajVystrizek(k)}><Icon name="play" size={14} /> Přehrát, co zůstane</button>
          <span className="pt-popisek">Nebo zastav video nahoře na správném místě a klepni:</span>
          <div className="pd-tri">
            <button className="btn" onClick={() => s.rez('od')}>Začít tady</button>
            <button className="btn" onClick={() => s.rez('do')}>Skončit tady</button>
            <button className="btn" onClick={() => s.rez('rozdelit')}>Rozdělit tady</button>
          </div>
          <label className="vt-prepinac"><input type="checkbox" checked={!!k.ticho} onChange={e => s.upravKlip(k.id, { ticho: e.target.checked })} />
            <span><b>Ztlumit tenhle záběr</b></span></label>
          <details className="vt-vic">
            <summary>Přiblížit obraz</summary>
            <Posuvnik nazev="Přiblížení" hodnota={`${v.zoom.toFixed(1)}×`} min={1} max={3} step={0.05} value={v.zoom} onZmena={x => s.upravKlip(k.id, { zoom: x })} />
            {v.zoom > 1 && <>
              <Posuvnik nazev="Vlevo / vpravo" min={-1} max={1} step={0.02} value={v.x} onZmena={x => s.upravKlip(k.id, { posunX: x })} />
              <Posuvnik nazev="Nahoru / dolů" min={-1} max={1} step={0.02} value={v.y} onZmena={x => s.upravKlip(k.id, { posunY: x })} />
              <button className="btn ghost" onClick={() => s.upravKlip(k.id, { zoom: 1, posunX: 0, posunY: 0 })}>Zpět na celý obraz</button>
            </>}
          </details>
          <div className="pd-tri">
            <button className="btn ghost" disabled={i === 0} onClick={() => s.presunKlip(k.id, -1)}><Icon name="chevUp" size={14} /> Dřív</button>
            <button className="btn ghost" disabled={i === s.klipy.length - 1} onClick={() => s.presunKlip(k.id, 1)}><Icon name="chevDown" size={14} /> Později</button>
            <button className="btn ghost danger" onClick={() => s.smazKlip(k.id)}><Icon name="trash" size={14} /> Smazat</button>
          </div>
        </div>
      )}
    </div>
  );
}

function Prechod({ k, s }: { k: VidKlip; s: Strih }) {
  const on = s.prechodMenu === k.id;
  return (
    <div className="vt-prechod">
      <button onClick={() => s.setPrechodMenu(on ? null : k.id)} aria-expanded={on}>Přechod: <b>{PRECHODY[k.prechod].nazev}</b> <Icon name={on ? 'chevUp' : 'chevDown'} size={13} /></button>
      {on && (
        <div className="vt-skupina">
          <div className="vt-cipy">{(Object.keys(PRECHODY) as VidPrechod[]).map(d => (
            <button key={d} className={k.prechod === d ? 'on' : ''} onClick={() => s.upravKlip(k.id, { prechod: d })}>{PRECHODY[d].nazev}</button>
          ))}</div>
          <p className="desc">{PRECHODY[k.prechod].popis}</p>
          {k.prechod !== 'zadny' && <Posuvnik nazev="Jak dlouho" hodnota={`${k.prechodDelka.toFixed(1)} s`} min={0.2} max={2} step={0.1} value={k.prechodDelka} onZmena={x => s.upravKlip(k.id, { prechodDelka: x })} />}
        </div>
      )}
    </div>
  );
}

/* ---------- 2 titulky ---------- */

function KrokTitulky({ s }: { s: Strih }) {
  const p = s.p!;
  const { lang, delka } = s;
  const titulky = [...p.titulky].sort((a, b) => a.od - b.od);
  const preklad = lang === p.zdroj ? s.neprelozene : s.neprelozene.includes(lang) ? [lang] : [];
  return (
    <>
      <button className="btn primary tn-velke" onClick={() => { void (s.hraje && s.prehraj()); s.pridejTitulek(); }}><Icon name="plus" size={18} /> Titulek od {cas(s.kde)}</button>
      <p className="desc">Zastav video, kde má text naskočit, a klepni. Pak ho napiš.</p>

      {titulky.length > 0 && (
        <div className="vt-osa qv-osa" ref={s.osaRef} onPointerMove={s.behemTahu} onPointerUp={s.konecTahu} onPointerCancel={s.konecTahu}
          onClick={e => { const r = e.currentTarget.getBoundingClientRect(); void s.skoc(((e.clientX - r.left) / r.width) * delka); }}>
          <div className="qv-snimky" aria-hidden="true">{s.klipy.flatMap(k => s.snimky[k.id] ?? []).map((src, i) => <img key={i} src={src} alt="" />)}</div>
          {titulky.map(t => (
            <div key={t.id} className={`vt-pruh ${t.pozice} ${s.podrobne === t.id ? 'on' : ''}`} style={{ left: procent(t.od, delka), width: procent(t.do - t.od, delka) }}
              onPointerDown={e => s.zacniTah(e, t, 'celý')} onClick={e => { e.stopPropagation(); s.setPodrobne(t.id); s.naTitulek(t); }}>
              <i onPointerDown={e => s.zacniTah(e, t, 'od')} /><i className="do" onPointerDown={e => s.zacniTah(e, t, 'do')} />
            </div>
          ))}
          <div className="qv-hlava" style={{ left: procent(s.kde, delka) }} />
        </div>
      )}

      {s.trhy.length > 1 && titulky.length > 0 && <Jazyky s={s} />}
      {titulky.length > 0 && preklad.length > 0 && (
        <div className="pt-rada">
          <span>{s.pracuje || (lang === p.zdroj ? `Chybí překlad: ${preklad.join(', ')}` : `${lang} zatím není přeložené.`)}</span>
          <button className="btn primary" disabled={!!s.pracuje} onClick={() => void s.prelozit(preklad)}>{s.pracuje ? <span className="spinner-inline" /> : <Icon name="globe" size={14} />} Přeložit</button>
        </div>
      )}

      {titulky.map((t, i) => <Titulek key={t.id} t={t} i={i} s={s} />)}

      {titulky.length > 0 && (
        <details className="vt-vic">
          <summary>Písmo titulků</summary>
          <Pisma s={s} hodnota={p.pismo ?? ''} prazdne="Montserrat (písmo značky)" onZmena={x => { s.uloz({ ...p, pismo: x }); void s.nactiPismo(x); }} />
          <button className="btn ghost" onClick={() => void s.nahrajPismo()}><Icon name="upload" size={14} /> Nahrát vlastní písmo</button>
        </details>
      )}
    </>
  );
}

function Titulek({ t, i, s }: { t: VidTitulek; i: number; s: Strih }) {
  const p = s.p!;
  const { lang } = s;
  const d = doladeni(t);
  const vlastni = t.texty?.[lang] ?? '';
  const nyni = s.rezim === 'osa' && s.kde >= t.od && s.kde <= t.do;
  const cizi = !vlastni.trim() && lang !== p.zdroj ? textTitulku(t, lang, p.zdroj) : '';
  const posun = (co: 'od' | 'do', o: number) => {
    const x = co === 'od' ? { od: Math.max(0, Math.min(t.do - 0.3, t.od + o)) } : { do: Math.min(s.delka, Math.max(t.od + 0.3, t.do + o)) };
    s.upravTitulek(t.id, x); void s.skoc(co === 'od' ? x.od! : x.do!);
  };
  const vsem = () => vzhledVsem(s, t);
  return (
    <div className={`vt-titulek ${nyni ? 'nyni' : ''}`}>
      <div className="vt-titulek-hlava"><b>Titulek {i + 1}</b>
        <button className="btn ghost" onClick={() => void s.skoc(t.od + 0.02)}><Icon name="eye" size={14} /> Ukázat</button>
        <button className="icon-btn" aria-label="Smazat titulek" onClick={() => s.smazTitulek(t.id)}><Icon name="trash" size={16} /></button></div>
      <textarea rows={2} value={vlastni} placeholder={cizi || 'Napiš text, klidně i s emoji 👋'} aria-label={`Text titulku ${i + 1} ${lang}`}
        onFocus={() => s.naTitulek(t)} onChange={e => s.textTitulku2(t, e.target.value)} />
      {cizi && <p className="desc">Bez překladu se použije „{cizi}“.</p>}
      <div className="vt-casy">
        {(['od', 'do'] as const).map(co => (
          <div key={co}><span>{co === 'od' ? 'Od' : 'Do'}</span>
            <button onClick={() => posun(co, -0.2)} aria-label={`${co === 'od' ? 'Začátek' : 'Konec'} dřív`}>−</button><b>{cas(t[co])}</b>
            <button onClick={() => posun(co, 0.2)} aria-label={`${co === 'od' ? 'Začátek' : 'Konec'} později`}>+</button></div>
        ))}
      </div>
      <div className="vt-cipy">{(Object.keys(STYLY) as VidStyl[]).map(x => <button key={x} className={`styl-${x} ${t.styl === x ? 'on' : ''}`} onClick={() => { s.upravTitulek(t.id, { styl: x }); s.naTitulek(t); }}>{STYLY[x].nazev}</button>)}</div>
      <div className="lang-switch">{(Object.keys(POZICE) as VidPozice[]).map(x => <button key={x} className={`lang-btn ${t.pozice === x ? 'active' : ''}`} onClick={() => { s.upravTitulek(t.id, { pozice: x }); s.naTitulek(t); }}>{POZICE[x]}</button>)}</div>
      <details className="vt-vic">
        <summary>Víc možností</summary>
        <Posuvnik nazev="Velikost" hodnota={`${Math.round(d.velikost * 100)} %`} min={0.7} max={1.5} step={0.05} value={d.velikost} onZmena={x => s.upravTitulek(t.id, { velikost: x })} />
        <div className="vt-skupina"><span className="pt-popisek">Barva</span><div className="vt-cipy">{(Object.keys(BARVY) as VidBarva[]).map(x => (
          <button key={x} className={d.barva === x ? 'on' : ''} onClick={() => s.upravTitulek(t.id, { barva: x })}>{BARVY[x].css && <i style={{ background: BARVY[x].css }} />}{BARVY[x].nazev}</button>))}</div></div>
        <Posuvnik nazev="Výš / níž" min={-0.25} max={0.25} step={0.01} value={d.posunY} onZmena={x => s.upravTitulek(t.id, { posunY: x })} />
        <Posuvnik nazev="Vlevo / vpravo" min={-0.4} max={0.4} step={0.01} value={d.posunX} onZmena={x => s.upravTitulek(t.id, { posunX: x })} />
        <div className="lang-switch">{(Object.keys(ZAROVNANI) as VidZarovnani[]).map(x => <button key={x} className={`lang-btn ${d.zarovnani === x ? 'active' : ''}`} onClick={() => s.upravTitulek(t.id, { zarovnani: x })}>{ZAROVNANI[x]}</button>)}</div>
        <Pisma s={s} hodnota={t.pismo ?? ''} prazdne="Písmo jako ostatní" onZmena={x => { s.upravTitulek(t.id, { pismo: x }); void s.nactiPismo(x); }} />
        <button className="btn ghost" onClick={() => s.upravTitulek(t.id, { velikost: 1, posunY: 0, posunX: 0, barva: 'auto', zarovnani: 'stred', pismo: '' })}>Vrátit původní vzhled</button>
      </details>
      {p.titulky.length > 1 && <button className="btn ghost" onClick={vsem}>Stejný vzhled všem titulkům</button>}
    </div>
  );
}

/* ---------- 3 zvuk ---------- */

function KrokZvuk({ s }: { s: Strih }) {
  const { zvuk, delka, lang } = s;
  const max = Math.max(1, zvuk.zdrojDelka ?? delka);
  const od = zvuk.od ?? 0;
  const konec = zvuk.do ?? delka;
  return (
    <>
      {s.trhy.length > 1 && <><Jazyky s={s} /><p className="desc">Zvuk se nastavuje pro každý jazyk zvlášť. Teď nastavuješ {lang}.</p></>}
      <div className="pt-volby">
        {([['original', 'play', 'Zvuk z videa', 'Jak to bylo natočené'], ['soubor', 'megaphone', 'Namluvený text místo něj', 'Nahraješ teď, nebo vybereš soubor'], ['ticho', 'ban', 'Ztlumit video', 'Zůstane jen hudba, když ji přidáš']] as const).map(([d, ikona, nazev, popis]) => (
          <button key={d} className={`pt-volba ${zvuk.druh === d ? 'on' : ''}`} aria-pressed={zvuk.druh === d} onClick={() => s.zapisZvuk({ druh: d })}>
            <span className="pt-volba-ikona"><Icon name={ikona} size={19} /></span><span><b>{nazev}</b><small>{popis}</small></span>{zvuk.druh === d && <Icon name="check" size={18} />}
          </button>
        ))}
      </div>
      {zvuk.druh === 'soubor' && (
        <>
          {s.nahrava
            ? <button className="btn danger tn-velke" onClick={() => void s.dokonciNahravani()}><Icon name="stop" size={17} /> Nahrává se — klepnutím skončíš</button>
            : (
              <div className="pd-dve">
                <button className="btn primary tn-velke" onClick={() => void s.zacniNahravat()}>● Namluvit</button>
                <button className="btn tn-velke" onClick={() => void s.vyberZvuk()}><Icon name="folder" size={16} /> Vybrat soubor</button>
              </div>
            )}
          {zvuk.soubor && !s.nahrava && (
            <div className="vt-skupina">
              <div className="pd-info ok"><Icon name="check" size={15} /> Zvuk máme, použije se {cas(Math.max(0, konec - od))}. {konec - od < delka - 0.2 ? 'Zbytek videa bude tichý.' : ''}</div>
              <Posuvnik nazev="Hlasitost" hodnota={`${Math.round((zvuk.hlasitost ?? 1) * 100)} %`} min={0} max={1.5} step={0.05} value={zvuk.hlasitost ?? 1} onZmena={x => s.zapisZvuk({ hlasitost: x })} />
              <Posuvnik nazev="Použít od" hodnota={cas(od)} min={0} max={max} step={0.1} value={od} onZmena={x => s.zapisZvuk({ od: Math.min(x, konec - 0.5) })} />
              <Posuvnik nazev="Použít do" hodnota={cas(konec)} min={0} max={max} step={0.1} value={konec} onZmena={x => s.zapisZvuk({ do: Math.max(x, od + 0.5) })} />
            </div>
          )}
          <p className="desc">Přehraj si video nahoře — uslyšíš ho i s tímhle zvukem.</p>
        </>
      )}
      <HudbaPanel s={s} />
    </>
  );
}

/* ---------- 4 hotovo ---------- */

function KrokHotovo({ s, onBack }: { s: Strih; onBack: () => void }) {
  const p = s.p!;
  const chyby = potize(p, s.proTrhy.length ? s.proTrhy : [p.zdroj]);
  const hotove = Object.keys(p.hotovo ?? {});
  return (
    <>
      {s.trhy.length > 1 && <span className="pt-popisek">Pro které jazyky video vytvořit</span>}
      <div className="vt-trhy">
        {s.trhy.map(t => {
          const on = s.proTrhy.includes(t.lang);
          const b = s.prubeh[t.lang];
          return (
            <div key={t.lang} className={`vt-trh ${on ? 'on' : ''}`}>
              <button aria-pressed={on} disabled={!!s.pracuje} onClick={() => s.setProTrhy(on ? s.proTrhy.filter(x => x !== t.lang) : [...s.proTrhy, t.lang])}>
                <span className={`pt-fajfka ${on ? 'on' : ''}`}>{on && <Icon name="check" size={14} />}</span>
                <span><b>{t.label || t.lang}</b><small>{s.neprelozene.includes(t.lang) ? `Není přeložené — titulky budou ${p.zdroj}` : p.hotovo?.[t.lang] ? `Hotové, ${cas(p.hotovo[t.lang].delka)}` : 'Připravené'}</small></span>
              </button>
              {p.hotovo?.[t.lang] && !s.pracuje && <button className="btn" onClick={() => void s.ulozNaDisk(t.lang)}><Icon name="download" size={14} /> Uložit</button>}
              {s.pracuje && b != null && b < 100 && <div className="pt-postup"><div><i style={{ width: `${b}%` }} /></div></div>}
            </div>
          );
        })}
      </div>

      {chyby.length > 0 && <div className="tn-proc">{chyby[0]}</div>}
      {s.pracuje ? (
        <>
          <div className="pd-info"><span className="spinner-inline" /> {s.pracuje} Nech aplikaci otevřenou.</div>
          <button className="btn ghost" onClick={() => void api.ig.videoStop()}>Zastavit</button>
        </>
      ) : (
        <button className={`btn tn-velke ${hotove.length ? '' : 'primary'}`} disabled={chyby.length > 0 || !s.proTrhy.length} onClick={() => void s.vykreslit()}>
          <Icon name="play" size={17} /> {hotove.length ? 'Vytvořit znovu' : s.proTrhy.length > 1 ? 'Vytvořit videa' : 'Vytvořit video'}
        </button>
      )}
      {hotove.length > 0 && !s.pracuje && (
        <>
          <div className="pd-info ok"><Icon name="check" size={15} /> Videa jsou u příspěvku.</div>
          <button className="btn primary tn-velke" onClick={onBack}>Zpět k příspěvku <Icon name="chevRight" size={16} /></button>
          {hotove.length > 1 && <button className="btn ghost" onClick={() => void s.ulozVse()}><Icon name="download" size={14} /> Uložit všechna do telefonu</button>}
        </>
      )}

      <details className="vt-vic">
        <summary>Víc možností</summary>
        <label className="vt-prepinac"><input type="checkbox" checked={p.doMrizky !== false} onChange={e => s.nastavMrizku(e.target.checked)} />
          <span><b>Ukázat i v mřížce profilu</b><small>Jinak bude jen mezi reely.</small></span></label>
        <div className="vt-skupina"><span className="pt-popisek">Formát souboru</span>
          <div className="vt-cipy">{FORMATY.filter(f => f.id !== 'webm-vp9').map(f => <button key={f.id} className={formatDef(p.format).id === f.id ? 'on' : ''} onClick={() => s.nastavFormat(f.id)}>{f.nazev}</button>)}</div>
          <p className="desc">{formatDef(p.format).popis}{formatDef(p.format).proInstagram ? '' : ' Na Instagram se nehodí.'}</p></div>
      </details>
    </>
  );
}

/* ---------- drobnosti ---------- */

export function Jazyky({ s }: { s: Strih }) {
  return <div className="lang-switch">{s.trhy.map(t => <button key={t.lang} className={`lang-btn ${s.lang === t.lang ? 'active' : ''}`} onClick={() => s.setLang(t.lang)}>{t.lang}</button>)}</div>;
}

export function Posuvnik({ nazev, hodnota, onZmena, ...x }: { nazev: string; hodnota?: string; min: number; max: number; step: number; value: number; onZmena: (v: number) => void }) {
  return <label className="vt-posuvnik"><span>{nazev}{hodnota && <b>{hodnota}</b>}</span><input type="range" {...x} onChange={e => onZmena(Number(e.target.value))} /></label>;
}

export function Pisma({ s, hodnota, prazdne, onZmena }: { s: Strih; hodnota: string; prazdne: string; onZmena: (v: string) => void }) {
  return (
    <select value={hodnota} aria-label="Písmo" onChange={e => onZmena(e.target.value)}>
      <option value="">{prazdne}</option>
      {s.pisma.map(f => <option key={f.nazev} value={f.nazev}>{f.nazev}</option>)}
    </select>
  );
}
