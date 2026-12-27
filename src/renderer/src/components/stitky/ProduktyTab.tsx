import { useEffect, useMemo, useRef, useState } from 'react';
import type { StitekProdukt, StitekUlozeny, StitkyNaskladneni, StitkyNastaveni } from '@shared/types';
import type { StitekFormat, StitekObsah } from '@shared/stitkyProduktu';
import type { VelikostKlic } from '@shared/stitkyProduktu';
import { PRAZDNY_OBSAH, normalizujObsah, rozvrhni } from '@shared/stitkyProduktu';
import { api } from '../../api';
import Icon from '../Icon';
import ObsahEditor from './ObsahEditor';
import NahledTisk, { type TiskPolozka } from './NahledTisk';
import RozlozeniPanel from './RozlozeniPanel';
import { merkaPlatno } from '../../stitky/kresli';

export interface Polozka {
  radek: StitekProdukt;
  pocet: number;
  obsah: StitekObsah;
  /** Uložený štítek, který se upravuje / tiskne (null = nový, uloží se při tisku) */
  stitekId: string | null;
  /** Odkud je obsah: uložený štítek, předloha jiné varianty/produktu, nový */
  puvod: 'ulozeny' | 'predloha' | 'novy';
  puvodText: string;
  zmeneno: boolean;
  ulozene: StitekUlozeny[];
}

const datum = (iso: string) => { const d = new Date(iso); return Number.isNaN(d.getTime()) ? '' : d.toLocaleDateString('cs-CZ', { day: 'numeric', month: 'numeric', year: '2-digit' }); };
const sklonuj = (n: number, a: string, b: string, c: string) => `${n} ${n === 1 ? a : n >= 2 && n <= 4 ? b : c}`;

/** Obsah nového štítku k produktu: z uloženého, z předlohy jiné varianty, nebo prázdný s názvem a velikostí */
export async function pripravPolozku(radek: StitekProdukt, pocet: number): Promise<Polozka> {
  const vychozi: StitekObsah = { ...PRAZDNY_OBSAH, nazev: radek.nazev, velikost: radek.velikost };
  const ulozene = await api.stitky2.ulozene({ kod: radek.kod }).catch(() => [] as StitekUlozeny[]);
  if (ulozene.length) {
    const s = ulozene[0];
    return { radek, pocet, obsah: s.obsah, stitekId: s.id, puvod: 'ulozeny', puvodText: `uložený štítek ${s.nazev}`, zmeneno: false, ulozene };
  }
  /* Jiná varianta téhož produktu už štítek má: složení a péče jsou stejné, mění se jen velikost */
  const sourozenci = radek.produkt !== radek.kod ? await api.stitky2.ulozene({ produkt: radek.produkt }).catch(() => [] as StitekUlozeny[]) : [];
  if (sourozenci.length) {
    const s = sourozenci[0];
    return {
      radek, pocet, obsah: { ...s.obsah, nazev: s.obsah.nazev || radek.nazev, velikost: radek.velikost }, stitekId: null,
      puvod: 'predloha', puvodText: `podle varianty ${s.varianta ? s.varianta.replace(/^[^:]*:\s*/, '') : s.kod}`, zmeneno: true, ulozene
    };
  }
  return { radek, pocet, obsah: vychozi, stitekId: null, puvod: 'novy', puvodText: 'nový štítek', zmeneno: true, ulozene };
}

export default function ProduktyTab({ polozky, setPolozky, vybrana, setVybrana, nastaveni, formaty, formatId, onFormat, logo, onNovaMoznost, onA4Dalsi, toast }: {
  polozky: Polozka[];
  setPolozky: React.Dispatch<React.SetStateAction<Polozka[]>>;
  vybrana: string;
  setVybrana: (kod: string) => void;
  nastaveni: StitkyNastaveni;
  formaty: StitekFormat[];
  formatId: string;
  onFormat: (id: string) => void;
  logo: { img: HTMLImageElement; pomer: number } | null;
  onNovaMoznost: (druh: 'materialy' | 'zeme', text: string) => void;
  onA4Dalsi: (formatId: string, dalsi: number) => void;
  toast: (text: string, kind?: any) => void;
}) {
  /* ---------- hledání ---------- */
  const [dotaz, setDotaz] = useState('');
  const [nalezeno, setNalezeno] = useState<StitekProdukt[]>([]);
  const [podleSkladu, setPodleSkladu] = useState(false);
  const [naskladneni, setNaskladneni] = useState<StitkyNaskladneni[] | null>(null);
  const [predlohaHledat, setPredlohaHledat] = useState<string | null>(null);
  const [predlohy, setPredlohy] = useState<StitekUlozeny[]>([]);
  const hledani = useRef(0);

  useEffect(() => {
    const q = dotaz.trim();
    if (q.length < 2) { setNalezeno([]); return; }
    const moje = ++hledani.current;
    const t = setTimeout(() => {
      api.stitky2.hledej(q).then(r => { if (moje === hledani.current) setNalezeno(r); }).catch(() => {});
    }, 180);
    return () => clearTimeout(t);
  }, [dotaz]);

  /* Nabídka naskladnění se zavře klikem jinam */
  const rozbal = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!naskladneni) return;
    const zavri = (e: MouseEvent) => { if (!rozbal.current?.contains(e.target as Node)) setNaskladneni(null); };
    document.addEventListener('mousedown', zavri);
    return () => document.removeEventListener('mousedown', zavri);
  }, [naskladneni]);

  useEffect(() => {
    if (predlohaHledat === null) return;
    const t = setTimeout(() => { api.stitky2.ulozene({ hledat: predlohaHledat }).then(setPredlohy).catch(() => {}); }, 150);
    return () => clearTimeout(t);
  }, [predlohaHledat]);

  const pridej = async (radky: { radek: StitekProdukt; pocet: number }[]) => {
    const nove: Polozka[] = [];
    for (const { radek, pocet } of radky) {
      if (polozky.some(p => p.radek.kod === radek.kod) || nove.some(p => p.radek.kod === radek.kod)) continue;
      nove.push(await pripravPolozku(radek, pocet));
    }
    if (!nove.length) { toast('Už je v seznamu.'); return; }
    setPolozky(prev => [...prev, ...nove.filter(n => !prev.some(p => p.radek.kod === n.radek.kod))]);
    setVybrana(nove[0].radek.kod);
  };
  const pocetPro = (r: StitekProdukt) => podleSkladu ? Math.max(0, r.sklad ?? 0) : 1;

  /* Výsledky po produktech: varianty pod názvem, „všechny varianty" najednou */
  const skupiny = useMemo(() => {
    const m = new Map<string, StitekProdukt[]>();
    for (const r of nalezeno) m.set(r.produkt, [...(m.get(r.produkt) ?? []), r]);
    return [...m.values()];
  }, [nalezeno]);

  /* ---------- vybraná položka ---------- */
  const index = Math.max(0, polozky.findIndex(p => p.radek.kod === vybrana));
  const akt = polozky[index] ?? null;
  const zmen = (kod: string, patch: Partial<Polozka>) => setPolozky(prev => prev.map(p => (p.radek.kod === kod ? { ...p, ...patch } : p)));
  const zmenObsah = (patch: Partial<StitekObsah>) => akt && zmen(akt.radek.kod, { obsah: normalizujObsah({ ...akt.obsah, ...patch }), zmeneno: true });

  const uloz = async (p: Polozka, jakoNovy = false): Promise<string> => {
    const s = await api.stitky2.uloz({ id: jakoNovy ? undefined : p.stitekId ?? undefined, kod: p.radek.kod, produkt: p.radek.produkt, obsah: p.obsah, format: formatId });
    const ulozene = await api.stitky2.ulozene({ kod: p.radek.kod }).catch(() => p.ulozene);
    zmen(p.radek.kod, { stitekId: s.id, puvod: 'ulozeny', puvodText: `uložený štítek ${s.nazev}`, zmeneno: false, ulozene,
      radek: { ...p.radek, ulozenych: ulozene.length } });
    return s.id;
  };

  /* Před tiskem: neuložené štítky se uloží k produktům (příště se nabídnou samy) */
  const pripravit = async (): Promise<Record<string, string>> => {
    const ids: Record<string, string> = {};
    for (const p of polozky) {
      if (p.pocet <= 0) continue;
      ids[p.radek.kod] = p.zmeneno || !p.stitekId ? await uloz(p) : p.stitekId;
    }
    return ids;
  };

  const naVsechny = (jenNove: boolean) => {
    if (!akt) return;
    const { material, pece, vyrobeno, text, logo: l, qr, kod, rozlozeni } = akt.obsah;
    let n = 0;
    setPolozky(prev => prev.map(p => {
      if (p.radek.kod === akt.radek.kod || (jenNove && p.puvod === 'ulozeny')) return p;
      n++;
      return { ...p, obsah: { ...p.obsah, material, pece, vyrobeno, text, logo: l, qr, kod, rozlozeni }, zmeneno: true };
    }));
    setTimeout(() => toast(n ? `Materiál, péče, rozložení a ostatní nastaveno u ${sklonuj(n, 'položky', 'položek', 'položek')}.` : 'Není na koho to použít.'), 0);
  };

  /* QR texty (odkaz na produkt s variantou) pro všechny v seznamu */
  const [qr, setQr] = useState<Record<string, string>>({});
  const kody = polozky.map(p => p.radek.kod).join('|');
  useEffect(() => {
    const k = kody ? kody.split('|') : [];
    if (k.length) api.stitky2.qr(k).then(setQr).catch(() => {});
  }, [kody, nastaveni.qr]);

  const tiskPolozky: TiskPolozka[] = polozky.map(p => ({
    klic: p.radek.kod,
    nazev: `${p.radek.nazev}${p.radek.velikost ? ` · ${p.radek.velikost}` : ''}`,
    pocet: p.pocet,
    stitekId: p.stitekId ?? undefined,
    zdroje: { logo: p.obsah.logo ? logo?.img ?? null : null, qrText: qr[p.radek.kod] ?? p.radek.kod },
    rozvrzeni: (f: StitekFormat) => rozvrhni(f, { obsah: p.obsah, kod: p.radek.kod, logoPomer: p.obsah.logo && logo ? logo.pomer : 0, merka: merkaPlatno })
  }));
  const celkem = polozky.reduce((n, p) => n + p.pocet, 0);

  return (
    <div className="sp-produkty">
      {/* ---------- 1. co tisknout ---------- */}
      <section className="sp-seznam">
        <div className="sp-krok"><span>1</span> Co tisknout</div>
        <div className="sp-hledat">
          <Icon name="search" size={14} />
          <input value={dotaz} onChange={e => setDotaz(e.target.value)} placeholder="Hledat produkt nebo kód…" aria-label="Hledat produkt" />
          {dotaz && <button className="icon-btn" onClick={() => setDotaz('')} aria-label="Smazat hledání"><Icon name="x" size={12} /></button>}
        </div>
        {skupiny.length > 0 && (
          <div className="sp-vysledky" role="listbox" aria-label="Nalezené produkty">
            {skupiny.map(sk => (
              <div key={sk[0].produkt} className="sp-vysledek-skupina">
                <div className="sp-vysledek-produkt">
                  {sk[0].obrazek ? <img src={sk[0].obrazek} alt="" /> : <span className="sp-bez-obr"><Icon name="image" size={12} /></span>}
                  <span className="sp-vysledek-nazev">{sk[0].nazev}</span>
                  {sk.length > 1 && (
                    <button className="sp-odkaz" onClick={() => void pridej(sk.map(r => ({ radek: r, pocet: pocetPro(r) })))}>
                      + všechny varianty ({sk.length})
                    </button>
                  )}
                </div>
                {sk.map(r => (
                  <button key={r.kod} className="sp-vysledek" onClick={() => void pridej([{ radek: r, pocet: pocetPro(r) }])}
                    disabled={polozky.some(p => p.radek.kod === r.kod)}>
                    <span className="sp-vysledek-varianta">{r.velikost || r.varianta || r.kod}</span>
                    <span className="desc">{r.kod}</span>
                    <span className="sp-flex" />
                    {r.ulozenych > 0 && <span className="sp-znacka ok" data-tip="K téhle variantě už je uložený štítek">štítek</span>}
                    <span className="desc">sklad {r.sklad ?? '—'}</span>
                    <Icon name="plus" size={12} />
                  </button>
                ))}
              </div>
            ))}
          </div>
        )}
        <div className="sp-akce">
          <div className="sp-rozbal" ref={rozbal}>
            <button className="btn ghost" aria-expanded={!!naskladneni}
              onClick={() => {
                if (naskladneni) { setNaskladneni(null); return; }
                setNaskladneni([]);
                api.stitky2.naskladneni().then(setNaskladneni).catch(() => {});
              }}
              data-tip="Štítky na to, co se naskladnilo — v naskladněných počtech">
              <Icon name="layers" size={13} /> Z naskladnění <Icon name="chevDown" size={11} />
            </button>
            {naskladneni && (
              <div className="sp-pop" role="menu">
                {naskladneni.length === 0 && <div className="desc sp-pop-prazdne">Žádné naskladnění s položkami.</div>}
                {naskladneni.map(n => (
                  <button key={n.id} className="sp-pop-polozka" role="menuitem" onClick={async () => {
                    setNaskladneni(null);
                    const r = await api.stitky2.zNaskladneni(n.id).catch(() => []);
                    if (!r.length) { toast('V tom naskladnění nic není.', 'error'); return; }
                    await pridej(r);
                    toast(`Přidáno z naskladnění: ${sklonuj(r.length, 'položka', 'položky', 'položek')}, ${sklonuj(r.reduce((a, b) => a + b.pocet, 0), 'kus', 'kusy', 'kusů')}.`);
                  }}>
                    <b>{n.nazev || 'Naskladnění'}</b>
                    <span className="desc">{datum(n.kdy)} · {sklonuj(n.polozek, 'položka', 'položky', 'položek')} · {sklonuj(n.kusu, 'kus', 'kusy', 'kusů')}</span>
                  </button>
                ))}
              </div>
            )}
          </div>
          <label className="check-row sp-sklad" data-tip="Nově přidané produkty dostanou tolik štítků, kolik je kusů na skladě (u variant podle varianty)">
            <input type="checkbox" checked={podleSkladu} onChange={e => setPodleSkladu(e.target.checked)} /> počet podle zásob
          </label>
        </div>

        <div className="sp-polozky">
          {polozky.length === 0 && (
            <div className="sp-prazdne">
              <Icon name="tag" size={22} />
              <div>Najdi produkt nahoře, nebo načti poslední naskladnění.</div>
            </div>
          )}
          {polozky.map(p => (
            <div key={p.radek.kod} role="button" tabIndex={0}
              className={`sp-polozka ${p.radek.kod === vybrana ? 'on' : ''} ${p.pocet === 0 ? 'nula' : ''}`}
              onClick={() => setVybrana(p.radek.kod)} onKeyDown={e => { if (e.key === 'Enter') setVybrana(p.radek.kod); }}>
              <div className="sp-polozka-hlava">
                <span className="sp-polozka-nazev">{p.radek.nazev}</span>
                <button className="icon-btn sp-odebrat" aria-label={`Odebrat ${p.radek.nazev}`}
                  onClick={e => { e.stopPropagation(); setPolozky(prev => prev.filter(x => x.radek.kod !== p.radek.kod)); }}>
                  <Icon name="x" size={12} />
                </button>
              </div>
              <div className="sp-polozka-radek">
                <span className="sp-polozka-varianta">{p.radek.velikost || p.radek.varianta || p.radek.kod}</span>
                <span className={`sp-znacka ${p.puvod === 'ulozeny' && !p.zmeneno ? 'ok' : p.puvod === 'predloha' ? 'info' : 'novy'}`}
                  data-tip={p.puvod === 'ulozeny' ? 'Použije se uložený štítek' : p.puvod === 'predloha' ? 'Obsah převzatý z jiné varianty — při tisku se uloží k téhle' : 'Nový — při tisku se uloží k produktu'}>
                  {p.puvod === 'ulozeny' ? (p.zmeneno ? 'upraveno' : 'uložený') : p.puvod === 'predloha' ? 'předloha' : 'nový'}
                </span>
                <span className="sp-flex" />
                <span className="sp-pocet" onClick={e => e.stopPropagation()}>
                  <button aria-label="Méně" onClick={() => zmen(p.radek.kod, { pocet: Math.max(0, p.pocet - 1) })}><Icon name="minus" size={11} /></button>
                  <input type="number" min={0} max={999} value={p.pocet} aria-label={`Počet štítků ${p.radek.nazev}`}
                    onChange={e => zmen(p.radek.kod, { pocet: Math.max(0, Math.min(999, Math.round(Number(e.target.value) || 0))) })} />
                  <button aria-label="Více" onClick={() => zmen(p.radek.kod, { pocet: Math.min(999, p.pocet + 1) })}><Icon name="plus" size={11} /></button>
                </span>
                <button className={`sp-skladem ${p.radek.sklad !== null && p.pocet === Math.max(0, p.radek.sklad) ? 'on' : ''}`}
                  onClick={e => { e.stopPropagation(); zmen(p.radek.kod, { pocet: Math.max(0, p.radek.sklad ?? 0) }); }}
                  disabled={p.radek.sklad === null} data-tip="Tolik štítků, kolik je kusů na skladě">
                  sklad {p.radek.sklad ?? '—'}
                </button>
              </div>
            </div>
          ))}
        </div>
        {polozky.length > 0 && (
          <div className="sp-souhrn">
            <span><b>{sklonuj(celkem, 'štítek', 'štítky', 'štítků')}</b> · {sklonuj(polozky.length, 'položka', 'položky', 'položek')}</span>
            <span className="sp-flex" />
            <button className="sp-odkaz" onClick={() => setPolozky(prev => prev.map(p => ({ ...p, pocet: Math.max(0, p.radek.sklad ?? 0) })))}>všem podle zásob</button>
            <button className="sp-odkaz" onClick={() => { setPolozky([]); setVybrana(''); }}>vyprázdnit</button>
          </div>
        )}
      </section>

      {/* ---------- 2. obsah štítku ---------- */}
      <section className="sp-obsah">
        <div className="sp-krok"><span>2</span> Obsah štítku</div>
        {!akt ? (
          <div className="sp-prazdne">Vyber položku vlevo — tady se nastaví, co bude na jejím štítku.</div>
        ) : (
          <>
            <div className="sp-obsah-hlava">
              <div className="sp-obsah-nazev">
                <b>{akt.radek.nazev}</b>
                <span className="desc">{[akt.radek.velikost || akt.radek.varianta, akt.radek.kod].filter(Boolean).join(' · ')}</span>
              </div>
              <label className="field sp-ulozeny">
                <span>Štítek</span>
                <select value={akt.stitekId ?? (akt.puvod === 'predloha' ? '__predloha' : '__novy')} aria-label="Uložený štítek"
                  onChange={e => {
                    const v = e.target.value;
                    if (v === '__jiny') { setPredlohaHledat(''); return; }
                    if (v === '__novy') { zmen(akt.radek.kod, { stitekId: null, puvod: 'novy', puvodText: 'nový štítek', zmeneno: true, obsah: { ...PRAZDNY_OBSAH, nazev: akt.radek.nazev, velikost: akt.radek.velikost } }); return; }
                    const s = akt.ulozene.find(x => x.id === v);
                    if (s) zmen(akt.radek.kod, { stitekId: s.id, obsah: s.obsah, puvod: 'ulozeny', puvodText: `uložený štítek ${s.nazev}`, zmeneno: false });
                  }}>
                  {akt.ulozene.map(s => <option key={s.id} value={s.id}>{s.nazev} · upraveno {datum(s.upraveno)}{s.tisku ? ` · ${s.tisku}× tištěno` : ''}</option>)}
                  {akt.puvod === 'predloha' && <option value="__predloha">{akt.puvodText}</option>}
                  <option value="__novy">Nový štítek (prázdný)</option>
                  <option value="__jiny">Podle jiného produktu…</option>
                </select>
              </label>
              <div className="sp-obsah-ulozit">
                <button className="btn ghost" disabled={!akt.zmeneno && !!akt.stitekId}
                  onClick={() => void uloz(akt).then(() => toast('Štítek uložený k produktu.')).catch(e => toast(e.message, 'error'))}
                  data-tip={akt.stitekId ? 'Přepsat uložený štítek touhle úpravou' : 'Uložit štítek k téhle variantě — příště se nabídne sám'}>
                  <Icon name="save" size={13} /> {akt.stitekId ? 'Uložit změny' : 'Uložit k produktu'}
                </button>
                {akt.stitekId && (
                  <button className="sp-odkaz" onClick={() => void uloz(akt, true).then(() => toast('Uloženo jako další štítek.')).catch(e => toast(e.message, 'error'))}>
                    uložit jako nový
                  </button>
                )}
              </div>
            </div>

            {predlohaHledat !== null && (
              <div className="sp-predlohy">
                <div className="sp-hledat">
                  <Icon name="search" size={13} />
                  <input autoFocus value={predlohaHledat} onChange={e => setPredlohaHledat(e.target.value)}
                    placeholder="Štítek kterého produktu převzít? (název nebo kód)" aria-label="Hledat předlohu" />
                  <button className="icon-btn" onClick={() => setPredlohaHledat(null)} aria-label="Zavřít"><Icon name="x" size={12} /></button>
                </div>
                <div className="sp-predlohy-seznam">
                  {predlohy.length === 0 && <div className="desc">Zatím žádný uložený štítek{predlohaHledat ? ' neodpovídá' : ''}.</div>}
                  {predlohy.slice(0, 30).map(s => (
                    <button key={s.id} className="sp-predloha" onClick={() => {
                      zmen(akt.radek.kod, {
                        obsah: { ...s.obsah, nazev: akt.radek.nazev, velikost: akt.radek.velikost }, stitekId: null, zmeneno: true, puvod: 'predloha',
                        puvodText: `podle ${s.produktNazev || s.kod}`
                      });
                      setPredlohaHledat(null);
                      toast(`Převzato ze štítku ${s.produktNazev || s.kod} — název a velikost zůstaly tvoje.`);
                    }}>
                      <b>{s.produktNazev || s.kod}</b>
                      <span className="desc">{[s.varianta.replace(/^[^:]*:\s*/, ''), s.obsah.material.join(', '), s.nazev].filter(Boolean).join(' · ')}</span>
                    </button>
                  ))}
                </div>
              </div>
            )}

            <ObsahEditor obsah={akt.obsah} onChange={zmenObsah} materialy={nastaveni.materialy} zeme={nastaveni.zeme}
              onNovaMoznost={onNovaMoznost} puvodniVelikost={akt.radek.velikost} puvodniNazev={akt.radek.nazev} />

            {polozky.length > 1 && (
              <div className="sp-navsechny">
                <span className="desc">Stejný materiál, péči, „Vyrobeno v", text a automatické údaje:</span>
                <button className="sp-odkaz" onClick={() => naVsechny(true)}>na položky bez uloženého štítku</button>
                <button className="sp-odkaz" onClick={() => naVsechny(false)}>na všechny v seznamu</button>
              </div>
            )}
          </>
        )}
      </section>

      {/* ---------- 3. náhled a tisk ---------- */}
      <section className="sp-tisk-sloupec">
        <div className="sp-krok"><span>3</span> Náhled a tisk</div>
        <NahledTisk formaty={formaty} formatId={formatId} onFormat={onFormat} polozky={tiskPolozky} aktivni={index}
          a4Start={nastaveni.a4Start} onPripravit={pripravit} toast={toast}
          onHotovo={dalsi => { if (dalsi) onA4Dalsi(formatId, dalsi); }}
          uprava={(roz, f) => akt && (
            <RozlozeniPanel rozlozeni={akt.obsah.rozlozeni} onChange={rozlozeni => zmenObsah({ rozlozeni })} roz={roz} kruh={f.tvar === 'kruh'}
              prvky={([
                ['logo', akt.obsah.logo && !!logo], ['nazev', akt.obsah.zobrazNazev && !!akt.obsah.nazev.trim()], ['velikost', !!akt.obsah.velikost.trim()],
                ['pece', akt.obsah.pece.length > 0], ['material', akt.obsah.material.length > 0], ['vyrobeno', !!akt.obsah.vyrobeno.trim()],
                ['text', !!akt.obsah.text.trim()], ['kod', akt.obsah.kod], ['qr', akt.obsah.qr]
              ] as [VelikostKlic, boolean][]).filter(([, ano]) => ano).map(([k]) => k)} />
          )} />
        {polozky.length > 1 && akt && (
          <div className="sp-listovat">
            <button className="icon-btn" disabled={index === 0} onClick={() => setVybrana(polozky[index - 1].radek.kod)} aria-label="Předchozí štítek"><Icon name="chevLeft" size={14} /></button>
            <span>náhled {index + 1} / {polozky.length}</span>
            <button className="icon-btn" disabled={index >= polozky.length - 1} onClick={() => setVybrana(polozky[index + 1].radek.kod)} aria-label="Další štítek"><Icon name="chevRight" size={14} /></button>
          </div>
        )}
      </section>
    </div>
  );
}
