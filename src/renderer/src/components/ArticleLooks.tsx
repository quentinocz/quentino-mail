import { useEffect, useMemo, useRef, useState } from 'react';
import type { ArticleBrief, ArticleLook, ArticleLookCheck, ArticleLookProduct } from '@shared/types';
import { api } from '../api';
import Icon from './Icon';

/**
 * Vzhledy ze zkušební kabiny v článku (Patrik, 30. 12.).
 *
 * „Z vložených produktů skládat vzhledy v kabině — chytře, seskupit do
 * více vzhledů (jeden produkt i do více), s náhledem a sestavením. AI pak
 * do článku hezky vloží tlačítko k zobrazení vzhledu přímo v kabině."
 *
 * Tady se vzhledy skládají: aplikace navrhne (stejná logika jako
 * doporučení v kabině — od každého místa na modelu jeden kus, dětské
 * zvlášť, látka a barvy), člověk upraví jméno, model, kusy a poznámku pro
 * AI. Každý vzhled má obrázek modelu (kreslí ho kabina sama) a náhled
 * přesně jako po kliknutí v článku. Do článku pak přijde karta s obrázkem,
 * kusy a tlačítkem „Zobrazit vzhled v kabině".
 */

const VEKY: { id: ArticleLook['vek']; nazev: string }[] = [
  { id: 'auto', nazev: 'Podle kusů' }, { id: 'dospely', nazev: 'Dospělý' }, { id: 'dite', nazev: 'Dítě' }, { id: 'kojenec', nazev: 'Kojenec' }
];
const VEK_NAZEV: Record<string, string> = { dospely: 'dospělý', dite: 'dítě', kojenec: 'kojenec' };
const MISTA: Record<string, string> = { kravata: 'kravata / motýlek', ksandy: 'kšandy', kapesnicek: 'kapesníček', vesta: 'vesta' };

const novyId = () => `v${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;

export default function ArticleLooks({ brief, patchBrief, toast }: {
  brief: ArticleBrief;
  patchBrief: (part: Partial<ArticleBrief>) => void;
  toast: (text: string, kind?: any) => void;
}) {
  const looks = brief.looks ?? [];
  const [info, setInfo] = useState<ArticleLookProduct[] | null>(null);
  const [checks, setChecks] = useState<Record<string, ArticleLookCheck>>({});
  const [obrazky, setObrazky] = useState<Record<string, string>>({});
  const [kresli, setKresli] = useState<Record<string, boolean>>({});
  const [navrhuji, setNavrhuji] = useState(false);
  const [predchozi, setPredchozi] = useState<ArticleLook[] | null>(null);
  const [nahled, setNahled] = useState<{ look: ArticleLook; url: string } | null>(null);
  const [mobil, setMobil] = useState(false);

  /* Produkty článku očima kabiny */
  const kody = brief.products.join('|');
  useEffect(() => {
    if (!brief.products.length) { setInfo([]); return; }
    let platne = true;
    api.articles.lookProducts(brief.products).then(r => { if (platne) setInfo(r); }).catch(() => { if (platne) setInfo([]); });
    return () => { platne = false; };
  }, [kody]);
  const podleKodu = useMemo(() => new Map((info ?? []).map(p => [p.kod, p])), [info]);
  const vKabine = (info ?? []).filter(p => p.vKabine);

  /* Kontrola a zápis vzhledů (při každé změně, s krátkým zpožděním) */
  const klicVzhledu = JSON.stringify(looks.map(l => [l.id, l.kody, l.vek, l.nazev]));
  useEffect(() => {
    if (!looks.length) { setChecks({}); return; }
    const t = setTimeout(() => {
      api.articles.looksCheck(looks).then(r => setChecks(Object.fromEntries(r.map(c => [c.id, c])))).catch(() => {});
    }, 250);
    return () => clearTimeout(t);
  }, [klicVzhledu]);

  /* Obrázky modelu: po jednom, jen pro zápis, který ještě obrázek nemá */
  const fronta = useRef(false);
  useEffect(() => {
    if (fronta.current) return;
    const chybi = looks.find(l => l.kody.length && checks[l.id]?.zapis && obrazky[checks[l.id].zapis] === undefined);
    if (!chybi) return;
    const zapis = checks[chybi.id].zapis;
    fronta.current = true;
    setKresli(k => ({ ...k, [chybi.id]: true }));
    api.articles.lookImage(chybi)
      .then(r => setObrazky(o => ({ ...o, [zapis]: r.data || '' })))
      .catch(() => setObrazky(o => ({ ...o, [zapis]: '' })))
      .finally(() => { fronta.current = false; setKresli(k => ({ ...k, [chybi.id]: false })); });
  }, [checks, obrazky, klicVzhledu]);

  const zmen = (id: string, patch: Partial<ArticleLook>) =>
    patchBrief({ looks: looks.map(l => (l.id === id ? { ...l, ...patch } : l)) });

  const navrhni = async () => {
    if (navrhuji) return;
    setNavrhuji(true);
    try {
      const nove = await api.articles.looksSuggest(brief.products);
      if (!nove.length) { toast('Z produktů článku se vzhled složit nedá — žádný není v kabině.', 'info'); return; }
      if (looks.length) setPredchozi(looks);
      patchBrief({ looks: nove, includeLooks: true });
      toast(`Navrženo ${nove.length === 1 ? '1 vzhled' : nove.length < 5 ? `${nove.length} vzhledy` : `${nove.length} vzhledů`} — uprav, co chceš.`);
    } catch (e: any) {
      toast(e.message, 'error');
    } finally {
      setNavrhuji(false);
    }
  };

  const otevriNahled = async (look: ArticleLook) => {
    try {
      const r = await api.articles.lookPreview(look);
      setNahled({ look, url: r.url });
    } catch (e: any) {
      toast(e.message, 'error');
    }
  };

  if (info === null) return null;
  if (!brief.products.length) return null;

  return (
    <div className="ar-looks">
      <div className="ar-looks-head">
        <div className="ar-looks-title">
          <b><Icon name="sparkles" size={13} /> Vzhledy v kabině</b>
          <small className="ig-muted">
            Z produktů článku složí vzhledy na modelu. Do článku přijde karta s obrázkem a tlačítkem, které vzhled otevře v kabině na e-shopu.
          </small>
        </div>
        <div className="ar-sec-head">
          <button className="btn ghost" onClick={() => void navrhni()} disabled={navrhuji || !vKabine.length}
            data-tip="Složí vzhledy samo: od každého místa na modelu jeden kus, dětské zvlášť, k sobě látky a barvy, které ladí">
            {navrhuji ? <span className="spinner-inline" /> : <Icon name="sparkles" size={13} />} {looks.length ? 'Navrhnout znovu' : 'Navrhnout vzhledy'}
          </button>
          <button className="btn ghost" disabled={!vKabine.length}
            onClick={() => patchBrief({ looks: [...looks, { id: novyId(), nazev: `Vzhled ${looks.length + 1}`, kody: [], vek: 'auto', popis: '' }], includeLooks: true })}>
            <Icon name="plus" size={13} /> Vzhled
          </button>
        </div>
      </div>

      <div className="ar-looks-kusy" aria-label="Produkty článku v kabině">
        {info.map(p => (
          <span key={p.kod} className={`ar-look-stav ${p.vKabine ? (p.extra ? 'doplnek' : 'ano') : 'ne'}`}
            data-tip={p.vKabine ? `${p.druh}${p.veky.length ? ` · ${p.veky.map(v => VEK_NAZEV[v]).join(', ')}` : ''}${p.vyprodano ? ' · teď není skladem (v kabině na e-shopu se neukáže)' : ''}` : `Není v kabině: ${p.duvod}`}>
            <Icon name={p.vKabine ? (p.extra ? 'plus' : 'check') : 'ban'} size={11} />
            {p.nazev}
            {p.vyprodano && <em>vyprodáno</em>}
          </span>
        ))}
      </div>
      {!vKabine.length && (
        <div className="ar-empty-line">
          Žádný z produktů článku zatím není v kabině — vzhledy se dají složit jen z kusů, které kabina umí ukázat na modelu (Zkušebna → Produkty).
        </div>
      )}

      {predchozi && (
        <div className="ar-looks-vratit">
          Vzhledy jsou navržené znovu.
          <button className="ar-looks-odkaz" onClick={() => { patchBrief({ looks: predchozi }); setPredchozi(null); }}>Vrátit předchozí</button>
          <button className="ar-looks-odkaz" onClick={() => setPredchozi(null)}>Nechat</button>
        </div>
      )}

      {looks.length > 0 && (
        <div className="ar-looks-seznam">
          {looks.map((look, i) => {
            const c = checks[look.id];
            const zapis = c?.zapis ?? '';
            const obr = zapis ? obrazky[zapis] : undefined;
            const kus = (kod: string) => podleKodu.get(kod);
            const volne = vKabine.filter(p => !look.kody.includes(p.kod));
            const k = c?.kontrola;
            const varovani: string[] = [];
            if (k) {
              for (const kol of k.kolize) {
                varovani.push(`Na ${MISTA[kol.misto] ?? kol.misto} je víc kusů (${kol.kody.map(x => kus(x)?.nazev ?? x).join(', ')}) — na modelu bude jen první, ostatní kabina odloží stranou.`);
              }
              if (k.spatnyVek.length) varovani.push(`Na model ${VEK_NAZEV[k.vek]} nepatří: ${k.spatnyVek.map(x => kus(x)?.nazev ?? x).join(', ')} — do vzhledu se nedostane.`);
              if (k.mimoKabinu.length) varovani.push(`Není v kabině: ${k.mimoKabinu.map(x => kus(x)?.nazev ?? x).join(', ')}.`);
              if (k.vyprodane.length) varovani.push(`Teď není skladem (na e-shopu se v kabině neukáže): ${k.vyprodane.map(x => kus(x)?.nazev ?? x).join(', ')}.`);
            }
            return (
              <div key={look.id} className="ar-look">
                <button className="ar-look-obr" onClick={() => void otevriNahled(look)} disabled={!look.kody.length}
                  data-tip="Náhled — jak vzhled uvidí čtenář po kliknutí v článku" aria-label={`Náhled vzhledu ${look.nazev}`}>
                  {obr ? <img src={obr} alt="" />
                    : look.kody.length
                      ? <span className="ar-look-kresli">{kresli[look.id] || obr === undefined ? <><span className="spinner-inline" /> kreslím model…</> : 'obrázek se nepovedl'}</span>
                      : <span className="ar-look-kresli">přidej kusy</span>}
                  {look.kody.length > 0 && <span className="ar-look-lupa"><Icon name="eye" size={12} /> Náhled</span>}
                </button>
                <div className="ar-look-telo">
                  <div className="ar-look-hlava">
                    <span className="ar-look-n">{i + 1}</span>
                    <input className="ar-look-jmeno" value={look.nazev} maxLength={24} placeholder="Jméno vzhledu"
                      onChange={e => zmen(look.id, { nazev: e.target.value })} aria-label="Jméno vzhledu" />
                    <select value={look.vek} onChange={e => zmen(look.id, { vek: e.target.value as ArticleLook['vek'] })} aria-label="Model">
                      {VEKY.map(v => <option key={v.id} value={v.id}>{v.id === 'auto' && k ? `Podle kusů: ${VEK_NAZEV[k.vek]}` : v.nazev}</option>)}
                    </select>
                    <button className="icon-btn ar-del" data-tip="Smazat vzhled" aria-label={`Smazat vzhled ${look.nazev}`}
                      onClick={() => patchBrief({ looks: looks.filter(l => l.id !== look.id) })}>
                      <Icon name="trash" size={14} />
                    </button>
                  </div>
                  <div className="ar-look-kusy">
                    {look.kody.map(kod => {
                      const p = kus(kod);
                      const spatne = !!k && (k.spatnyVek.includes(kod) || k.mimoKabinu.includes(kod) || k.kolize.some(x => x.kody.indexOf(kod) > 0));
                      return (
                        <span key={kod} className={`ar-look-kus ${spatne ? 'spatne' : ''}`}>
                          {p?.obrazek ? <img src={p.obrazek} alt="" /> : <Icon name="bag" size={12} />}
                          <span><b>{p?.nazev ?? kod}</b><small>{p?.druh || 'není v kabině'}</small></span>
                          <button className="icon-btn" aria-label={`Odebrat ${p?.nazev ?? kod} ze vzhledu`}
                            onClick={() => zmen(look.id, { kody: look.kody.filter(x => x !== kod) })}><Icon name="x" size={11} /></button>
                        </span>
                      );
                    })}
                    {volne.length > 0 && (
                      <select className="ar-look-pridat" value="" aria-label="Přidat kus do vzhledu"
                        onChange={e => { if (e.target.value) zmen(look.id, { kody: [...look.kody, e.target.value] }); }}>
                        <option value="">+ Přidat kus…</option>
                        {volne.map(p => {
                          const obsazeno = p.mista.filter(m => look.kody.some(x => kus(x)?.mista.includes(m)));
                          return <option key={p.kod} value={p.kod}>{p.nazev} · {p.druh}{obsazeno.length ? ' (místo už je obsazené)' : ''}</option>;
                        })}
                      </select>
                    )}
                  </div>
                  <input className="ar-look-popis" value={look.popis ?? ''} maxLength={300}
                    placeholder="K čemu se vzhled hodí — pro AI (např. letní svatba venku, na fotky s rodinou)"
                    onChange={e => zmen(look.id, { popis: e.target.value })} aria-label="Poznámka pro AI" />
                  {varovani.length > 0 && (
                    <ul className="ar-look-varovani">{varovani.map(v => <li key={v}><Icon name="alert" size={11} /> {v}</li>)}</ul>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {looks.length > 0 && (
        <label className="ar-switch inline ar-looks-vlozit">
          <input type="checkbox" checked={brief.includeLooks !== false} onChange={e => patchBrief({ includeLooks: e.target.checked })} />
          <span>
            <b>Vložit vzhledy do článku</b>
            <small>AI každý uvede větou (proč ty kusy ladí) a vloží kartu s obrázkem modelu a tlačítkem do kabiny. Obrázky se před psaním nahrají na e-shop.</small>
          </span>
        </label>
      )}

      {nahled && (
        <div className="overlay ar-look-overlay" onMouseDown={e => { if (e.target === e.currentTarget) setNahled(null); }}>
          <div className={`modal ar-look-modal ${mobil ? 'mobil' : ''}`} role="dialog" aria-label={`Náhled vzhledu ${nahled.look.nazev}`}>
            <div className="modal-head">
              <div className="modal-title"><Icon name="eye" size={14} /> {nahled.look.nazev || 'Vzhled'} — jak ho uvidí čtenář</div>
              <span style={{ flex: 1 }} />
              <div className="ar-look-prepinac" role="radiogroup" aria-label="Zobrazení">
                <button className={!mobil ? 'on' : ''} onClick={() => setMobil(false)}>Počítač</button>
                <button className={mobil ? 'on' : ''} onClick={() => setMobil(true)}>Telefon</button>
              </div>
              <button className="icon-btn" onClick={() => setNahled(null)} aria-label="Zavřít"><Icon name="x" size={16} /></button>
            </div>
            <div className="ar-look-ramec-obal">
              <iframe key={`${nahled.url}|${mobil}`} className="ar-look-ramec" src={nahled.url} title="Náhled vzhledu v kabině"
                sandbox="allow-scripts allow-same-origin" />
            </div>
            <div className="ar-look-pata desc">Kabina v aplikaci — se stejným skriptem, jaký běží na e-shopu. „Upravit v kabině" vzhled otevře k úpravám.</div>
          </div>
        </div>
      )}
    </div>
  );
}
