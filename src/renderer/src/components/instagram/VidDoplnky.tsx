import { useEffect, useRef, useState } from 'react';
import type { VidGalerie, VidNalepka, VidPrechod } from '@shared/videoedit';
import { PRECHODY, cas } from '@shared/videoedit';
import { api } from '../../api';
import { jeIos } from '../../mobile';
import Icon from '../Icon';
import type { Strih } from './useStrih';

/**
 * Panely střihu společné pro Mac i telefon: samolepky, zvuk a hudba,
 * závěrečné video a přechody. Vzhled se přizpůsobí místu, kde stojí.
 */

const EMOJI = [
  '❤️', '🤍', '💚', '💙', '🖤', '😍', '🥰', '😊', '😉', '😎', '🤩', '😂', '🥳', '🤔', '😮', '🙏', '👏', '👍', '👌', '💪', '🤝', '👋', '👉', '👇', '👆', '☝️',
  '👔', '🤵', '👰', '💍', '👗', '👞', '🎩', '🎀', '🦋', '🧵', '🪡', '🧶', '✂️', '🎁', '🛍️', '📦', '🚚', '🏷️', '💳', '🛒', '📍', '📅', '⏰', '⏳',
  '✨', '⭐', '🌟', '💫', '🔥', '💥', '💯', '✅', '❌', '❗', '❓', '➡️', '⬇️', '🔝', '🆕', '🎉', '🎊', '🥂', '🍾', '🎂', '🎄', '❄️', '⛄', '🎅', '🐣', '🌸', '🌷', '🌹', '🌿', '🍂', '☀️', '🌊', '📸', '🎬', '🎵', '🇨🇿', '🇸🇰'
];
const JE_EMOJI = /\p{Extended_Pictographic}|\p{Regional_Indicator}/u;
const znaky = (t: string): string[] => {
  const S = (Intl as any).Segmenter;
  return S ? [...new S('cs', { granularity: 'grapheme' }).segment(t)].map((x: any) => x.segment) : [...t];
};

const procenta = (x: number) => `${Math.round(x * 100)} %`;
export function Hladina({ nazev, hodnota, max = 1, onZmena }: { nazev: string; hodnota: number; max?: number; onZmena: (v: number) => void }) {
  return (
    <label className="vg-hladina"><span>{nazev}<b>{hodnota <= 0 ? 'ztlumeno' : procenta(hodnota)}</b></span>
      <input type="range" min={0} max={max} step={0.05} value={hodnota} onChange={e => onZmena(Number(e.target.value))} /></label>
  );
}

/* ---------- samolepky ---------- */

export function VyberNalepky({ s, onVybrano }: { s: Strih; onVybrano: (n: VidNalepka) => void }) {
  const obrazky = s.galerie.filter(z => z.druh === 'nalepka');
  const [zalozka, setZalozka] = useState<'emoji' | 'obrazky'>('emoji');
  const [maze, setMaze] = useState(false);
  useEffect(() => { for (const z of obrazky) if (!s.obrazky[z.id]) void s.nactiObrazek(z.id).catch(() => { /* prázdné políčko */ }); }, [s.galerie]);
  const pridej = (co: { emoji?: string; obrazek?: string }) => { const n = s.pridejNalepku(co); if (n) onVybrano(n); };
  const nahraj = async () => {
    const z = await s.pridejDoGalerie('nalepka');
    if (z) void s.nactiObrazek(z.id).catch(() => { /* prázdné políčko */ });
  };
  return (
    <div className="vg">
      <div className="lang-switch">
        <button className={`lang-btn ${zalozka === 'emoji' ? 'active' : ''}`} onClick={() => setZalozka('emoji')}>Emoji</button>
        <button className={`lang-btn ${zalozka === 'obrazky' ? 'active' : ''}`} onClick={() => setZalozka('obrazky')}>Moje obrázky</button>
      </div>
      {zalozka === 'emoji' ? (
        <>
          <div className="vg-emoji">{EMOJI.map(e => <button key={e} aria-label={`Přidat ${e}`} onClick={() => pridej({ emoji: e })}>{e}</button>)}</div>
          <input className="vg-vlastni" value="" placeholder="Jiné emoji napiš z klávesnice" aria-label="Jiné emoji"
            onChange={e => { const jedno = znaky(e.target.value).find(z => JE_EMOJI.test(z)); if (jedno) { e.target.blur(); pridej({ emoji: jedno }); } }} />
        </>
      ) : (
        <>
          <div className="vg-obrazky">
            {obrazky.map(z => (
              <button key={z.id} className={maze ? 'maze' : ''} title={z.nazev} aria-label={maze ? `Odebrat ${z.nazev}` : `Přidat ${z.nazev}`}
                onClick={() => (maze ? s.odeberZGalerie(z.id) : pridej({ obrazek: z.id }))}>
                {s.obrazky[z.id] ? <img src={s.obrazky[z.id].src} alt="" /> : <span>{z.nazev}</span>}{maze && <i><Icon name="x" size={14} /></i>}
              </button>
            ))}
            <button className="vg-plus" onClick={() => void nahraj()}><Icon name="plus" size={20} />Přidat PNG</button>
          </div>
          <div className="vg-rada"><span className="desc">{obrazky.length ? 'Galerie je společná pro Mac i telefon.' : 'Přidej PNG s průhledným pozadím, třeba logo. Uvidíš ho na Macu i v telefonu.'}</span>
            {obrazky.length > 0 && <button className="btn ghost" onClick={() => setMaze(!maze)}>{maze ? 'Hotovo' : 'Uklidit'}</button>}</div>
        </>
      )}
    </div>
  );
}

export function UpravaNalepky({ s, n }: { s: Strih; n: VidNalepka }) {
  const celou = n.od <= 0.01 && n.do >= s.delka - 0.01;
  return (
    <div className="vg">
      <label className="vg-hladina"><span>Velikost<b>{procenta(n.velikost)}</b></span>
        <input type="range" min={0.06} max={1} step={0.01} value={n.velikost} onChange={e => s.upravNalepku(n.id, { velikost: Number(e.target.value) })} /></label>
      <label className="vg-hladina"><span>Otočení<b>{Math.round(n.otoceni)}°</b></span>
        <input type="range" min={-180} max={180} step={1} value={n.otoceni} onChange={e => s.upravNalepku(n.id, { otoceni: Math.abs(Number(e.target.value)) < 4 ? 0 : Number(e.target.value) })} /></label>
      <button className="btn" disabled={celou} onClick={() => s.upravNalepku(n.id, { od: 0, do: s.delka })}>{celou ? 'Je vidět celé video' : 'Ukázat po celé video'}</button>
    </div>
  );
}

/* ---------- zvuk a hudba ---------- */

export function HudbaPanel({ s }: { s: Strih }) {
  const hudba = s.p!.hudba;
  const skladby = s.galerie.filter(z => z.druh === 'hudba');
  const [ukazka, setUkazka] = useState('');
  const [vybira, setVybira] = useState(false);
  const el = useRef<HTMLAudioElement | null>(null);
  const ticho = () => { el.current?.pause(); setUkazka(''); };
  useEffect(() => () => el.current?.pause(), []);
  const pust = async (z: VidGalerie) => {
    if (ukazka === z.id) return ticho();
    if (s.hraje) void s.prehraj();
    const a = el.current ??= new Audio();
    a.onended = () => setUkazka('');
    setUkazka(z.id);
    try { a.src = await api.ig.videoUrl(z.soubor); await a.play(); } catch { setUkazka(''); }
  };
  const vyber = (z: VidGalerie | null) => { ticho(); setVybira(false); s.nastavHudbu(z); };
  const nahraj = async () => { const z = await s.pridejDoGalerie('hudba'); if (z) vyber(z); };
  return (
    <div className="vg">
      <Hladina nazev="Zvuk z videa" hodnota={s.original} max={1.5} onZmena={s.nastavOriginal} />
      {hudba && !vybira ? (
        <>
          <div className="vg-rada vg-hraje"><Icon name="megaphone" size={17} /><b>{hudba.nazev}</b>
            <button className="btn ghost" onClick={() => setVybira(true)}>Vyměnit</button>
            <button className="icon-btn" aria-label="Odebrat hudbu" onClick={() => vyber(null)}><Icon name="trash" size={16} /></button></div>
          <Hladina nazev="Hudba" hodnota={hudba.hlasitost} onZmena={h => s.upravHudbu({ hlasitost: h })} />
          {hudba.zdrojDelka > s.delka + 2 && (
            <label className="vg-hladina"><span>Začít ve skladbě od<b>{cas(hudba.od)}</b></span>
              <input type="range" min={0} max={Math.max(1, hudba.zdrojDelka - s.delka)} step={0.5} value={hudba.od} onChange={e => s.upravHudbu({ od: Number(e.target.value) })} /></label>
          )}
          <span className="desc">{jeIos() ? 'Pusť video a poslechni si poměr. Po změně chvilku trvá, než se zvuk připraví.' : 'Pusť video a poslechni si poměr.'} Na konci hudba sama dozní.</span>
        </>
      ) : (
        <>
          <span className="vg-nadpis">Hudba do pozadí</span>
          {skladby.map(z => (
            <div key={z.id} className="vg-skladba">
              <button className="vg-ukazka" aria-label={ukazka === z.id ? 'Zastavit ukázku' : `Přehrát ${z.nazev}`} onClick={() => void pust(z)}><Icon name={ukazka === z.id ? 'pause' : 'play'} size={16} /></button>
              <button className="vg-jmeno" onClick={() => vyber(z)}><b>{z.nazev}</b><small>{cas(z.delka)}</small></button>
              <button className="btn" onClick={() => vyber(z)}>Použít</button>
              <button className="icon-btn" aria-label={`Odebrat ${z.nazev} z galerie`} onClick={() => s.odeberZGalerie(z.id)}><Icon name="trash" size={15} /></button>
            </div>
          ))}
          <div className="vg-rada"><button className="btn" onClick={() => void nahraj()}><Icon name="plus" size={15} /> Přidat hudbu</button>
            {hudba && <button className="btn ghost" onClick={() => { ticho(); setVybira(false); }}>Zpět</button>}</div>
          <span className="desc">Jen hudba, kterou smíš použít na firemním účtu. Jinou Instagram ve videu ztlumí.</span>
        </>
      )}
    </div>
  );
}

/* ---------- závěrečné video a přechody ---------- */

export function KonecPanel({ s }: { s: Strih }) {
  useEffect(() => { void s.nactiNahledyVidei(); }, [s.znelky]);
  const [maze, setMaze] = useState(false);
  return (
    <div className="vg">
      <span className="vg-nadpis">Video na konec</span>
      <div className="vg-konce">
        <button className={s.konec ? '' : 'on'} onClick={() => s.nastavKonec(null)}><span><Icon name="ban" size={20} /></span>Žádné</button>
        {s.znelky.map(z => (
          <button key={z.id} className={s.konec?.soubor === z.soubor ? 'on' : ''} title={z.nazev}
            onClick={() => (maze ? s.odeberZGalerie(z.id) : s.nastavKonec(z))}>
            <span>{s.nahledyVidei[z.id] ? <img src={s.nahledyVidei[z.id]} alt="" /> : <Icon name="play" size={18} />}{maze && <i><Icon name="x" size={14} /></i>}</span>{z.nazev}
          </button>
        ))}
        <button className="vg-plus" onClick={() => void api.ig.stingAdd('konec').then(s.setZnelky)}><span><Icon name="plus" size={20} /></span>Přidat</button>
      </div>
      {s.znelky.length > 0 && <div className="vg-rada"><span className="desc">Přidáš jednou a pak jen vybíráš, na Macu i v telefonu.</span><button className="btn ghost" onClick={() => setMaze(!maze)}>{maze ? 'Hotovo' : 'Uklidit'}</button></div>}
    </div>
  );
}

export function PrechodPanel({ s, id }: { s: Strih; id: string }) {
  const k = s.klipy.find(x => x.id === id);
  if (!k) return null;
  const i = s.klipy.indexOf(k);
  /* Kousek před spojem, ať je přechod hned vidět */
  const ukaz = (prechod: VidPrechod) => { s.upravKlip(k.id, { prechod }); void s.skoc(Math.max(0, (s.rozvrzeni.místa[i]?.start ?? 0) - 0.8)); };
  return (
    <div className="vg">
      <span className="vg-nadpis">Přechod mezi záběrem {i} a {i + 1}</span>
      <div className="vg-prechody">{(Object.keys(PRECHODY) as VidPrechod[]).map(x => <button key={x} className={k.prechod === x ? 'on' : ''} onClick={() => ukaz(x)}>{PRECHODY[x].nazev}</button>)}</div>
      <span className="desc">{PRECHODY[k.prechod].popis}</span>
      {k.prechod !== 'zadny' && <label className="vg-hladina"><span>Jak dlouho<b>{k.prechodDelka.toFixed(1)} s</b></span>
        <input type="range" min={0.2} max={2} step={0.1} value={k.prechodDelka} onChange={e => s.upravKlip(k.id, { prechodDelka: Number(e.target.value) })} /></label>}
      {s.klipy.length > 2 && <button className="btn" onClick={() => s.prechodVsude(k.prechod, k.prechodDelka)}>Stejně mezi všemi záběry</button>}
    </div>
  );
}
