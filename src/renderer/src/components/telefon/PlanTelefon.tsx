import { useCallback, useEffect, useMemo, useState } from 'react';
import type { IgOverview, IgPlanProposal, IgPlanSetup, IgPost } from '@shared/types';
import { api } from '../../api';
import Icon from '../Icon';
import { Sheet } from '../Sheet';
import { ZProduktuDialog } from '../instagram/IgProdukty';
import { useFilePreview, useThumb } from '../instagram/IgShared';
import Obrazovka, { Nacitam, usePrace } from './Obrazovka';
import { FAZE, Faze, faze, jeTermin, kdy, kusy, maMedia, nazevPrispevku, propadl } from './prispevekStav';

/**
 * Plán příspěvků na telefonu.
 *
 * Umí totéž co `IgPosts` na počítači, ale jinak poskládané: u každého
 * příspěvku je **jeden další krok** („Vyfotit“, „Napsat text“, „Schválit“).
 * Kdo neví, co s tím, mačká fialové tlačítko a dojde až k vydání.
 */

const DNY = [[1, 'Po'], [2, 'Út'], [3, 'St'], [4, 'Čt'], [5, 'Pá'], [6, 'So'], [0, 'Ne']] as const;
const pad = (n: number) => String(n).padStart(2, '0');
const klicDne = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

interface Props { overview: IgOverview; onOpen: (id: number) => void; onNovy: () => void; onVideo: () => void }

export default function PlanTelefon({ overview, onOpen, onNovy, onVideo }: Props) {
  const { busy, run, toast } = usePrace();
  const [posty, setPosty] = useState<IgPost[] | null>(null);
  const [filtr, setFiltr] = useState<Faze | ''>('');
  const [pohled, setPohled] = useState<'seznam' | 'kalendar'>('seznam');
  const [vyber, setVyber] = useState<Set<number> | null>(null);
  const [okno, setOkno] = useState<'' | 'pridat' | 'jeden' | 'mesic' | 'produkt' | 'hromadne'>('');
  const [krok, setKrok] = useState<{ hotovo: number; celkem: number } | null>(null);

  const nacti = useCallback(() => {
    api.ig.drafts().then(setPosty).catch(e => { setPosty([]); toast(String(e?.message ?? e), 'error'); });
  }, [toast]);
  useEffect(() => { nacti(); return api.on('ig:changed', nacti); }, [nacti]);
  useEffect(() => api.on('ig:doplnKrok', (d: any) => setKrok({ hotovo: Number(d?.hotovo) || 0, celkem: Number(d?.celkem) || 0 })), []);

  const f = useCallback((p: IgPost) => faze(p, overview), [overview]);
  const vse = posty ?? [];
  const videt = vse.filter(p => !filtr || f(p) === filtr);
  const propadle = videt.filter(p => propadl(p.planAt));
  const zive = videt.filter(p => !propadl(p.planAt));
  const bezTextu = vse.filter(p => !propadl(p.planAt) && (p.brief.trim() || p.planIdea.trim() || p.kind === 'source')
    && (!p.captions.length || p.captions.some(c => !c.text.trim())));

  /* Po týdnech; co nemá termín, na konec */
  const skupiny = useMemo(() => {
    const out: { nazev: string; list: IgPost[] }[] = [];
    const dnes = new Date(); dnes.setHours(0, 0, 0, 0);
    const pondeli = new Date(dnes); pondeli.setDate(dnes.getDate() - ((dnes.getDay() + 6) % 7));
    for (const p of zive) {
      let nazev = 'Bez termínu';
      if (jeTermin(p.planAt)) {
        const tyden = Math.floor((new Date(p.planAt.replace(' ', 'T')).getTime() - pondeli.getTime()) / (7 * 86_400_000));
        const od = new Date(pondeli); od.setDate(pondeli.getDate() + tyden * 7);
        nazev = tyden <= 0 ? 'Tento týden' : tyden === 1 ? 'Příští týden' : `Týden od ${od.getDate()}. ${od.getMonth() + 1}.`;
      }
      const s = out.find(x => x.nazev === nazev);
      if (s) s.list.push(p); else out.push({ nazev, list: [p] });
    }
    return out.sort((a, b) => Number(a.nazev === 'Bez termínu') - Number(b.nazev === 'Bez termínu'));
  }, [zive]);

  const hromadne = (ids: number[], akce: 'preplanovat' | 'posunout' | 'schvalit' | 'smazat', hlaska: string, arg?: { dny?: number }) =>
    run(akce, async () => {
      if (akce === 'smazat' && !window.confirm(`Opravdu smazat ${kusy(ids.length)}? I s texty a fotkami.`)) return;
      const r = await api.ig.hromadne(ids, akce, arg);
      toast(`${hlaska}: ${r.hotovo}${r.chyby.length ? ` · nešlo: ${r.chyby.slice(0, 2).join('; ')}` : ''}`, r.chyby.length ? 'error' : undefined);
      setVyber(null); setOkno(''); nacti();
    });
  const doplnTexty = (ids: number[]) => run('texty', async () => {
    setKrok({ hotovo: 0, celkem: ids.length });
    try {
      const r = await api.ig.doplnTexty(ids);
      toast(r.chyby.length ? `Hotovo ${r.hotovo}, nešlo: ${r.chyby.slice(0, 2).join('; ')}` : 'Texty jsou napsané. Přečti si je a schval.', r.chyby.length ? 'error' : undefined);
    } finally { setKrok(null); setVyber(null); setOkno(''); nacti(); }
  });

  const klepni = (id: number) => {
    if (!vyber) return onOpen(id);
    const dalsi = new Set(vyber);
    if (!dalsi.delete(id)) dalsi.add(id);
    setVyber(dalsi);
  };
  const karta = (p: IgPost) => <Karta key={p.id} p={p} faze={f(p)} vybrana={vyber ? vyber.has(p.id) : null} onClick={() => klepni(p.id)} />;
  const pocet = (x: Faze) => vse.filter(p => f(p) === x).length;

  return (
    <div className="pt">
      <div className="pt-hlava">
        <button className="btn primary tn-velke" onClick={() => setOkno('pridat')}><Icon name="plus" size={18} /> Přidat příspěvek</button>
        <button className="btn tn-velke" onClick={() => setOkno('mesic')}><Icon name="sparkles" size={17} /> Navrhnout měsíc</button>
      </div>

      {(bezTextu.length > 0 || busy === 'texty') && !vyber && (
        <div className="pt-rada">
          <span>{busy === 'texty' && krok ? `Píšu texty — ${Math.min(krok.hotovo + 1, krok.celkem)}. z ${krok.celkem}…` : `${kusy(bezTextu.length)} bez textů.`}</span>
          <button className="btn primary" disabled={!!busy} onClick={() => void doplnTexty(bezTextu.map(p => p.id))}>
            {busy === 'texty' ? <span className="spinner-inline" /> : <Icon name="sparkles" size={14} />} Napsat všechny
          </button>
        </div>
      )}

      {vse.length > 0 && (
        <>
          <div className="pt-filtry" role="tablist">
            <button className={!filtr ? 'on' : ''} onClick={() => setFiltr('')}>Vše <em>{vse.length}</em></button>
            {(Object.keys(FAZE) as Faze[]).filter(x => pocet(x) > 0).map(x => (
              <button key={x} className={`${x} ${filtr === x ? 'on' : ''}`} onClick={() => setFiltr(filtr === x ? '' : x)}>{FAZE[x].nazev} <em>{pocet(x)}</em></button>
            ))}
          </div>
          <div className="pt-pohled">
            <div className="lang-switch">
              <button className={`lang-btn ${pohled === 'seznam' ? 'active' : ''}`} onClick={() => setPohled('seznam')}>Seznam</button>
              <button className={`lang-btn ${pohled === 'kalendar' ? 'active' : ''}`} onClick={() => setPohled('kalendar')}>Kalendář</button>
            </div>
            {pohled === 'seznam' && (
              <button className="btn ghost" onClick={() => setVyber(vyber ? null : new Set())}>{vyber ? 'Zrušit výběr' : 'Vybrat víc'}</button>
            )}
          </div>
        </>
      )}

      {posty === null && <Nacitam text="Načítám plán…" />}
      {posty && !vse.length && (
        <div className="empty-state"><div className="big">🗓</div>
          <p>Zatím tu nic není.</p>
          <p className="desc">„Navrhnout měsíc“ vymyslí příspěvky podle toho, co se prodává. „Přidat příspěvek“ založí jeden.</p></div>
      )}
      {vse.length > 0 && !videt.length && <p className="desc">V téhle skupině nic není.</p>}

      {pohled === 'kalendar' && vse.length > 0
        ? <Kalendar posty={videt} f={f} karta={karta} />
        : (
          <>
            {propadle.length > 0 && (
              <section className="pt-tyden">
                <h3>Nevyšlo včas <small>{propadle.length}</small></h3>
                {!vyber && (
                  <div className="tn-akce">
                    <button className="btn" disabled={!!busy} onClick={() => void hromadne(propadle.map(p => p.id), 'preplanovat', 'Přeplánováno')}><Icon name="clock" size={14} /> Dát na další volné dny</button>
                    <button className="btn ghost danger" disabled={!!busy} onClick={() => void hromadne(propadle.map(p => p.id), 'smazat', 'Smazáno')}>Smazat všechny</button>
                  </div>
                )}
                {propadle.map(karta)}
              </section>
            )}
            {skupiny.map(s => <section key={s.nazev} className="pt-tyden"><h3>{s.nazev} <small>{s.list.length}</small></h3>{s.list.map(karta)}</section>)}
          </>
        )}

      {vyber && (
        <div className="pt-vyber">
          <button className="btn ghost" onClick={() => setVyber(new Set(videt.map(p => p.id)))}>Vše</button>
          <b>{vyber.size ? `Vybráno ${vyber.size}` : 'Klepni na příspěvky'}</b>
          <button className="btn primary" disabled={!vyber.size || !!busy} onClick={() => setOkno('hromadne')}>Co s nimi</button>
        </div>
      )}

      {okno === 'hromadne' && vyber && (
        <Sheet title={kusy(vyber.size)} onClose={() => setOkno('')}>
          <div className="pt-volby">
            <Volba ikona="sparkles" nazev="Napsat chybějící texty" disabled={!!busy} onClick={() => void doplnTexty([...vyber])} />
            <Volba ikona="check" nazev="Schválit" popis="Jen ty, které mají fotku i text" disabled={!!busy} onClick={() => void hromadne([...vyber], 'schvalit', 'Schváleno')} />
            <Volba ikona="chevRight" nazev="Posunout o týden" disabled={!!busy} onClick={() => void hromadne([...vyber], 'posunout', 'Posunuto', { dny: 7 })} />
            <Volba ikona="clock" nazev="Dát na nejbližší volné dny" disabled={!!busy} onClick={() => void hromadne([...vyber], 'preplanovat', 'Přeplánováno')} />
            <Volba ikona="trash" nazev="Smazat" disabled={!!busy} onClick={() => void hromadne([...vyber], 'smazat', 'Smazáno')} />
          </div>
        </Sheet>
      )}

      {okno === 'pridat' && (
        <Sheet title="Jaký příspěvek?" onClose={() => setOkno('')}>
          <div className="pt-volby">
            <Volba ikona="camera" nazev="Vyfotit teď" popis="Fotku uděláš hned, text se napíše k ní" onClick={() => run('foto', async () => {
              const soubory = await api.ig.vyfot('fotak');
              if (!soubory.length) return;
              const p = await api.ig.createDraft(soubory, '', '');
              setOkno(''); onOpen(p.id);
            })} />
            <Volba ikona="image" nazev="Z fotek v telefonu" popis="Vyber jednu nebo víc" onClick={() => run('foto', async () => {
              const soubory = await api.ig.vyfot('knihovna');
              if (!soubory.length) return;
              const p = await api.ig.createDraft(soubory, '', '');
              setOkno(''); onOpen(p.id);
            })} />
            <Volba ikona="play" nazev="Video s titulky" popis="Natočit nebo vybrat, sestříhat a přidat text" onClick={() => { setOkno(''); onVideo(); }} />
            <Volba ikona="bag" nazev="O produktu" popis="Novinky, nejprodávanější nebo konkrétní kus" onClick={() => setOkno('produkt')} />
            <Volba ikona="sparkles" nazev="Poraď mi" popis="Vymyslí jeden příspěvek podle prodejů" onClick={() => setOkno('jeden')} />
            <Volba ikona="pen" nazev="Začít od textu" popis="Prázdný příspěvek" onClick={() => { setOkno(''); onNovy(); }} />
          </div>
        </Sheet>
      )}
      {okno === 'jeden' && <Jeden onClose={() => setOkno('')} onHotovo={id => { setOkno(''); onOpen(id); }} />}
      {okno === 'produkt' && <ZProduktuDialog onClose={() => setOkno('')} onOpenPost={onOpen} />}
      {okno === 'mesic' && <Mesic onClose={() => setOkno('')} onHotovo={() => { setOkno(''); nacti(); }} />}
    </div>
  );
}

export function Volba({ ikona, nazev, popis, onClick, disabled }: { ikona: string; nazev: string; popis?: string; onClick: () => void; disabled?: boolean }) {
  return (
    <button className="pt-volba" onClick={onClick} disabled={disabled}>
      <span className="pt-volba-ikona"><Icon name={ikona} size={20} /></span>
      <span><b>{nazev}</b>{popis && <small>{popis}</small>}</span>
    </button>
  );
}

export function NahledPrispevku({ p }: { p: IgPost }) {
  const soubor = p.media.find(m => m.path)?.path ?? null;
  const obraz = useFilePreview(soubor);
  const zdroj = useThumb(!soubor && p.kind === 'source' ? p.sourcePostId : null);
  const src = obraz ?? zdroj;
  const video = (p.media[0]?.isVideo ?? false) || (p.videoLangs ?? []).length > 0;
  return (
    <span className="pt-nahled">
      {src ? <img src={src} alt="" /> : <Icon name={video ? 'play' : maMedia(p) ? 'image' : 'camera'} size={20} />}
      {video && src && <em><Icon name="play" size={10} /></em>}
      {p.media.length > 1 && <em>{p.media.length}</em>}
    </span>
  );
}

function Karta({ p, faze: x, vybrana, onClick }: { p: IgPost; faze: Faze; vybrana: boolean | null; onClick: () => void }) {
  const text = (p.captions.find(c => c.text.trim())?.text ?? p.planIdea ?? '').trim();
  return (
    <button className={`pt-karta ${vybrana ? 'vybrana' : ''}`} onClick={onClick} aria-pressed={vybrana ?? undefined}>
      <NahledPrispevku p={p} />
      <span className="pt-karta-text">
        <small>{p.vydat ? `vyjde ${kdy(p.vydat.at)}` : kdy(p.planAt)}</small>
        <b>{nazevPrispevku(p)}</b>
        {text && <span className="pt-karta-popis">{text}</span>}
        <span className={`pt-stav ${x}`}><Icon name={FAZE[x].ikona} size={12} /> {FAZE[x].nazev}</span>
      </span>
      {vybrana === null
        ? <Icon name="chevRight" size={16} />
        : <span className={`pt-fajfka ${vybrana ? 'on' : ''}`}>{vybrana && <Icon name="check" size={14} />}</span>}
    </button>
  );
}

/* ---------- kalendář ---------- */

function Kalendar({ posty, f, karta }: { posty: IgPost[]; f: (p: IgPost) => Faze; karta: (p: IgPost) => JSX.Element }) {
  const [mesic, setMesic] = useState(() => { const d = new Date(); return new Date(d.getFullYear(), d.getMonth(), 1); });
  const [den, setDen] = useState(() => klicDne(new Date()));
  const start = new Date(mesic); start.setDate(1 - ((mesic.getDay() + 6) % 7));
  const dny = Array.from({ length: 42 }, (_, i) => { const d = new Date(start); d.setDate(start.getDate() + i); return d; })
    .filter((_, i, a) => i < 35 || a[35].getMonth() === mesic.getMonth());
  const vDen = (k: string) => posty.filter(p => p.planAt.slice(0, 10) === k);
  const posun = (o: number) => setMesic(m => new Date(m.getFullYear(), m.getMonth() + o, 1));
  const dnesni = vDen(den);
  return (
    <>
      <div className="pt-kal">
        <div className="pt-kal-hlava">
          <button className="icon-btn" onClick={() => posun(-1)} aria-label="Předchozí měsíc"><Icon name="chevLeft" size={18} /></button>
          <b>{mesic.toLocaleDateString('cs-CZ', { month: 'long', year: 'numeric' })}</b>
          <button className="icon-btn" onClick={() => posun(1)} aria-label="Další měsíc"><Icon name="chevRight" size={18} /></button>
        </div>
        <div className="pt-kal-mrizka">
          {DNY.map(([, n]) => <span key={n}>{n}</span>)}
          {dny.map(d => {
            const k = klicDne(d);
            return (
              <button key={k} className={`${d.getMonth() !== mesic.getMonth() ? 'mimo' : ''} ${k === den ? 'on' : ''} ${k === klicDne(new Date()) ? 'dnes' : ''}`}
                onClick={() => setDen(k)} aria-label={`${d.getDate()}. ${d.getMonth() + 1}., ${kusy(vDen(k).length)}`}>
                {d.getDate()}
                <i>{vDen(k).slice(0, 3).map(p => <em key={p.id} className={f(p)} />)}</i>
              </button>
            );
          })}
        </div>
      </div>
      <section className="pt-tyden">
        <h3>{new Date(`${den}T12:00`).toLocaleDateString('cs-CZ', { weekday: 'long', day: 'numeric', month: 'long' })}</h3>
        {dnesni.length ? dnesni.map(karta) : <p className="desc">Na tenhle den nic naplánované není.</p>}
      </section>
    </>
  );
}

/* ---------- návrhy ---------- */

function Jeden({ onClose, onHotovo }: { onClose: () => void; onHotovo: (id: number) => void }) {
  const { busy, run } = usePrace();
  const [prani, setPrani] = useState('');
  return (
    <Sheet title="Poraď mi příspěvek" onClose={onClose}>
      <div className="pt-form">
        <label>Na co má být? <small>Nemusíš vyplňovat.</small>
          <textarea rows={2} value={prani} onChange={e => setPrani(e.target.value)} placeholder="Třeba: červené kravaty, svatba v létě…" /></label>
        <button className="btn primary tn-velke" disabled={!!busy} onClick={() => void run('jeden', async () => {
          onHotovo(await api.ig.acceptOne(await api.ig.proposeOne(prani)));
        })}>{busy ? <><span className="spinner-inline" /> Přemýšlím, chvilku to trvá…</> : <><Icon name="sparkles" size={16} /> Vymyslet</>}</button>
      </div>
    </Sheet>
  );
}

function Mesic({ onClose, onHotovo }: { onClose: () => void; onHotovo: () => void }) {
  const { busy, run, toast } = usePrace();
  const [s, setS] = useState<IgPlanSetup | null>(null);
  const [navrh, setNavrh] = useState<IgPlanProposal[] | null>(null);
  const [krok, setKrok] = useState<{ hotovo: number; celkem: number } | null>(null);
  useEffect(() => { api.ig.planSetup().then(setS).catch(e => toast(e.message, 'error')); }, [toast]);
  useEffect(() => api.on('ig:planStep', (d: any) => {
    setKrok({ hotovo: Number(d?.hotovo) || 0, celkem: Number(d?.celkem) || 0 });
    if (Array.isArray(d?.items) && d.items.length) setNavrh(d.items);
  }), []);
  const uprav = (x: Partial<IgPlanSetup>) => setS(v => (v ? { ...v, ...x } : v));

  const navrhni = () => run('navrh', async () => {
    setNavrh(null); setKrok(null);
    if (s) await api.ig.savePlanSetup(s);
    setNavrh(await api.ig.planPropose());
  });
  const zarad = () => run('zaradit', async () => {
    const n = await api.ig.planAccept(navrh ?? []);
    toast(`V plánu přibylo: ${kusy(n)}.`);
    onHotovo();
  });
  const pise = busy === 'navrh';

  return (
    <Obrazovka nazev={navrh ? `Návrh: ${kusy(navrh.length)}` : 'Navrhnout měsíc'} onClose={onClose}>
      {!s ? <Nacitam text="Načítám…" /> : !navrh && !pise ? (
        <div className="pt-form">
          <p className="desc">Vymyslím příspěvky na měsíc dopředu podle toho, co se prodává a co leží skladem. Nic se samo nevydá — nejdřív si je přečteš.</p>
          <div className="pt-pocitadlo"><span>Kolik příspěvků</span>
            <button className="btn" onClick={() => uprav({ count: Math.max(1, s.count - 1) })} aria-label="Méně">−</button><b>{s.count}</b>
            <button className="btn" onClick={() => uprav({ count: Math.min(60, s.count + 1) })} aria-label="Více">+</button></div>
          <div><span className="pt-popisek">Které dny</span>
            <div className="pt-dny">{DNY.map(([id, n]) => (
              <button key={id} className={s.days.includes(id) ? 'on' : ''} aria-pressed={s.days.includes(id)}
                onClick={() => uprav({ days: s.days.includes(id) ? s.days.filter(d => d !== id) : [...s.days, id] })}>{n}</button>
            ))}</div></div>
          <div className="pt-pocitadlo"><span>V kolik hodin</span>
            <button className="btn" onClick={() => uprav({ hour: (s.hour + 23) % 24 })} aria-label="Dřív">−</button><b>{s.hour}:00</b>
            <button className="btn" onClick={() => uprav({ hour: (s.hour + 1) % 24 })} aria-label="Později">+</button></div>
          <label>O tom, co se prodává: {s.mixBest} % <small>Zbytek je zboží, které leží, sezóna a zákulisí.</small>
            <input type="range" min={0} max={100} step={10} value={s.mixBest} onChange={e => uprav({ mixBest: Number(e.target.value) })} /></label>
          <label>Na co nezapomenout <small>Nemusíš vyplňovat.</small>
            <textarea rows={2} value={s.note} onChange={e => uprav({ note: e.target.value })} placeholder="Chystáme svatební kolekci…" /></label>
          <button className="btn primary tn-velke" disabled={!s.days.length} onClick={() => void navrhni()}><Icon name="sparkles" size={16} /> Navrhnout</button>
        </div>
      ) : (
        <>
          {pise && (
            <div className="pt-postup" role="status">
              <div><i style={{ width: `${krok?.celkem ? Math.max(5, Math.round(krok.hotovo / krok.celkem * 100)) : 5}%` }} /></div>
              <span>{krok?.hotovo ? `Hotovo ${krok.hotovo} z ${krok.celkem}…` : 'Dívám se, co se prodávalo… Trvá to asi minutu, nech aplikaci otevřenou.'}</span>
            </div>
          )}
          {(navrh ?? []).map((n, i) => (
            <div key={`${n.day}-${i}`} className="tn-karta">
              <div className="tn-radek"><b>{n.title}</b><span className="tn-stitek">{kdy(`${n.day} ${pad(n.hour)}:00`)}</span></div>
              <p className="tn-text">{n.text}</p>
              <span className="desc"><Icon name="camera" size={12} /> {n.idea}</span>
              {!pise && <button className="btn ghost danger" onClick={() => setNavrh(l => (l ?? []).filter((_, j) => j !== i))}>Tenhle nechci</button>}
            </div>
          ))}
          {!pise && (
            <div className="pt-paticka">
              <button className="btn ghost" onClick={() => setNavrh(null)}>Zahodit</button>
              <button className="btn primary tn-velke" disabled={!navrh?.length || !!busy} onClick={() => void zarad()}>
                {busy ? <span className="spinner-inline" /> : <Icon name="check" size={16} />} Dát do plánu
              </button>
            </div>
          )}
        </>
      )}
    </Obrazovka>
  );
}
