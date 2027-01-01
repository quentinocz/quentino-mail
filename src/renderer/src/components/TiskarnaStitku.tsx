import { useCallback, useEffect, useState } from 'react';
import type { PostupStav, TiskTiskarna, TiskUloha } from '@shared/types';
import type { ArchId, DopravceId, TiskDopravce, TiskNastaveni, TiskRezim } from '@shared/tisk';
import { ARCHY, DOPRAVCI } from '@shared/tisk';
import { api } from '../api';
import Icon from './Icon';
import { ArchMapa } from './ArchVolba';

const KAM: { id: TiskDopravce['kam']; nazev: string; tip: string }[] = [
  { id: 'termo', nazev: 'Termotiskárna', tip: 'Role štítků (VEVOR) — nastavení nahoře' },
  { id: 'a4', nazev: 'Arch A4', tip: 'Běžná tiskárna, samolepicí arch — i načatý' },
  { id: 'pdf', nazev: 'Jen PDF', tip: 'Uloží se do Stažených' }
];

/**
 * Tiskárna štítků — nastavení, zkušební štítek, poslední tisky.
 *
 * VEVOR Y428 / Y428BT: přes USB jako systémová tiskárna (ovladač VEVOR),
 * u Y428BT i přes Bluetooth. Štítky od dopravců pak jedou rovnou do ní,
 * bez dialogu a bez ukládání souborů.
 */
const REZIMY: { id: TiskRezim; nazev: string; popis: string; ikona: string }[] = [
  { id: 'system', nazev: 'USB (ovladač)', popis: 'Tiskárna nainstalovaná v systému — nejspolehlivější', ikona: 'printer' },
  { id: 'bluetooth', nazev: 'Bluetooth', popis: 'Y428BT bez kabelu — přímo, bez ovladače', ikona: 'zap' },
  { id: 'serial', nazev: 'Sériový port', popis: 'Bluetooth spárovaný v systému (Mac: /dev/cu.…)', ikona: 'link' },
  { id: 'pdf', nazev: 'Jen PDF', popis: 'Štítky se uloží do Stažených, jako dřív', ikona: 'download' }
];

const kdy = (iso: string) => new Date(iso).toLocaleString('cs-CZ', { day: 'numeric', month: 'numeric', hour: '2-digit', minute: '2-digit' });

export default function TiskarnaStitku({ onClose, toast }: {
  onClose: () => void;
  toast: (text: string, kind?: any) => void;
}) {
  const [n, setN] = useState<TiskNastaveni | null>(null);
  const [tiskarny, setTiskarny] = useState<TiskTiskarna[]>([]);
  const [porty, setPorty] = useState<string[]>([]);
  const [historie, setHistorie] = useState<TiskUloha[]>([]);
  const [busy, setBusy] = useState('');
  const [ble, setBle] = useState<{ id: string; nazev: string }[] | null>(null);
  const [postupy, setPostupy] = useState<PostupStav[]>([]);
  const nactiPostupy = useCallback(() => {
    Promise.all([api.postup.stav('ppl'), api.postup.stav('cposta')]).then(setPostupy).catch(() => {});
  }, []);
  useEffect(() => { nactiPostupy(); }, [nactiPostupy]);

  const nacti = useCallback(async () => {
    try {
      const [a, b, c, d] = await Promise.all([api.tisk.nastaveni(), api.tisk.tiskarny(), api.tisk.porty(), api.tisk.historie()]);
      setN(a); setTiskarny(b); setPorty(c); setHistorie(d);
    } catch (e: any) { toast(e.message, 'error'); }
  }, [toast]);

  useEffect(() => { void nacti(); }, [nacti]);
  useEffect(() => api.on('tisk:bleZarizeni', (list: any) => setBle(Array.isArray(list) ? list : list?.zarizeni ?? [])), []);
  useEffect(() => api.on('tisk:hotovo', () => { api.tisk.historie().then(setHistorie).catch(() => {}); }), []);

  const uloz = async (patch: Partial<TiskNastaveni>) => {
    if (!n) return;
    setN({ ...n, ...patch });
    try {
      const ulozene = await api.tisk.ulozNastaveni(patch);
      if (ulozene) setN(ulozene);
    } catch (e: any) { toast(e.message, 'error'); }
  };

  const run = async (klic: string, fn: () => Promise<void>) => {
    setBusy(klic);
    try { await fn(); } catch (e: any) { toast(e.message, 'error'); } finally { setBusy(''); }
  };

  /* Bez tiskárny se nabídne štítková, pokud ji systém zná */
  useEffect(() => {
    if (n && n.rezim === 'system' && !n.tiskarna && tiskarny.some(t => t.stitkova)) {
      void uloz({ tiskarna: tiskarny.find(t => t.stitkova)!.nazev });
    }
  }, [n?.rezim, tiskarny.length]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!n) return null;
  const pripravena = n.rezim === 'system' ? !!n.tiskarna : n.rezim === 'bluetooth' ? !!n.bleId : n.rezim === 'serial' ? !!n.portNazev : true;

  return (
    <div className="overlay" onMouseDown={e => { if (e.target === e.currentTarget && !busy) onClose(); }}>
      <div className="modal tk-modal">
        <div className="modal-head">
          <span className="modal-title"><Icon name="printer" size={15} /> Tiskárna štítků</span>
          <span style={{ flex: 1 }} />
          <button className="icon-btn" onClick={onClose} aria-label="Zavřít"><Icon name="x" size={16} /></button>
        </div>
        <div className="modal-body">
          <div className="tk-rezimy">
            {REZIMY.map(r => (
              <button key={r.id} className={`tk-rezim ${n.rezim === r.id ? 'on' : ''}`} onClick={() => void uloz({ rezim: r.id })}>
                <Icon name={r.ikona} size={16} />
                <b>{r.nazev}</b>
                <span>{r.popis}</span>
              </button>
            ))}
          </div>

          {n.rezim === 'system' && (
            <div className="tk-blok">
              <label className="field">
                <span>Tiskárna</span>
                <select value={n.tiskarna} onChange={e => void uloz({ tiskarna: e.target.value })}>
                  <option value="">Vyber…</option>
                  {tiskarny.map(t => <option key={t.nazev} value={t.nazev}>{t.popis}{t.stitkova ? ' — štítková' : ''}{t.vychozi ? ' (výchozí)' : ''}</option>)}
                </select>
              </label>
              {tiskarny.length === 0 && (
                <p className="desc">Systém žádnou tiskárnu nezná. Připoj VEVOR kabelem, nainstaluj ovladač z přiložené
                  USB paměti (Vevor-Mac-Driver) a otevři tohle okno znovu.</p>
              )}
            </div>
          )}

          {n.rezim === 'bluetooth' && (
            <div className="tk-blok">
              <div className="tk-radek">
                <span>{n.bleId ? <>Spárováno: <b>{n.bleNazev || n.bleId}</b></> : 'Tiskárna zatím není spárovaná.'}</span>
                <span style={{ flex: 1 }} />
                <button className="btn ghost" disabled={!!busy} onClick={() => void run('ble', async () => {
                  setBle([]);
                  const out = await api.tisk.bleHledej();
                  setBle(null);
                  if (out) { toast(`Spárováno s ${out.nazev || 'tiskárnou'}.`); await nacti(); }
                }).finally(() => setBle(null))}>
                  {busy === 'ble' ? <span className="spinner-inline" /> : <Icon name="search" size={13} />} {n.bleId ? 'Spárovat jinou' : 'Najít tiskárnu'}
                </button>
              </div>
              {ble && (
                <div className="tk-ble">
                  {ble.length === 0 ? <p className="desc"><span className="spinner-inline" /> Hledám zařízení v okolí… tiskárna musí být zapnutá.</p>
                    : ble.map(d => (
                      <button key={d.id} className="tk-ble-dev" onClick={() => void api.tisk.bleVyber(d.id)}>
                        <Icon name="printer" size={13} /> {d.nazev}
                      </button>
                    ))}
                  <button className="btn ghost" onClick={() => { void api.tisk.bleVyber(''); setBle(null); }}>Zrušit hledání</button>
                </div>
              )}
              <p className="desc">Přes Bluetooth jde obraz štítku přímo do tiskárny (TSPL). Kdyby vyšel inverzně
                (černý podklad), zaškrtni „Obrátit barvy".</p>
            </div>
          )}

          {n.rezim === 'serial' && (
            <div className="tk-blok">
              <label className="field">
                <span>Port</span>
                <select value={n.portNazev} onChange={e => void uloz({ portNazev: e.target.value })}>
                  <option value="">Vyber…</option>
                  {porty.map(p => <option key={p} value={p}>{p}</option>)}
                </select>
              </label>
              <p className="desc">Na Macu: spáruj tiskárnu v Nastavení systému → Bluetooth; objeví se jako /dev/cu.VEVOR….</p>
            </div>
          )}

          {n.rezim !== 'pdf' && (
            <div className="tk-mrizka">
              <label className="field"><span>Štítek (mm)</span>
                <span className="tk-dvojice">
                  <input type="number" value={n.sirka} onChange={e => void uloz({ sirka: Number(e.target.value) })} /> ×
                  <input type="number" value={n.vyska} onChange={e => void uloz({ vyska: Number(e.target.value) })} />
                </span>
              </label>
              <label className="field"><span>Rozlišení</span>
                <select value={n.dpi} onChange={e => void uloz({ dpi: Number(e.target.value) })}>
                  <option value={300}>300 dpi (Y428)</option>
                  <option value={203}>203 dpi</option>
                </select>
              </label>
              {n.rezim !== 'system' && (
                <>
                  <label className="field"><span>Sytost {n.sytost}</span>
                    <input type="range" min={0} max={15} value={n.sytost} onChange={e => void uloz({ sytost: Number(e.target.value) })} />
                  </label>
                  <label className="tk-check">
                    <input type="checkbox" checked={n.obratit} onChange={e => void uloz({ obratit: e.target.checked })} /> Obrátit barvy
                  </label>
                </>
              )}
              <label className="field"><span>Kopií</span>
                <input type="number" min={1} max={5} value={n.kopie} onChange={e => void uloz({ kopie: Number(e.target.value) })} />
              </label>
            </div>
          )}

          {/*
            * Kam jdou štítky kterého dopravce. Patrik (23. 12.): „u zásilkovny
            * je možnost mít i menší štítky než A5…" — velikost se volí jen
            * u Zásilkovny, ostatní ji určují sami.
            */}
          <div className="tk-dopravci">
            <h4>Štítky podle dopravce</h4>
            {DOPRAVCI.map(d => {
              const c = n.dopravci[d.id];
              const zmen = (patch: Partial<TiskDopravce>) => void uloz({ dopravci: { ...n.dopravci, [d.id]: { ...c, ...patch } } as Record<DopravceId, TiskDopravce> });
              return (
                <div key={d.id} className="tk-dopravce">
                  <b>{d.nazev}</b>
                  <div className="tk-seg" role="group" aria-label={`Kam tisknout štítky ${d.nazev}`}>
                    {KAM.map(k => (
                      <button key={k.id} className={c.kam === k.id ? 'on' : ''} data-tip={k.tip} onClick={() => zmen({ kam: k.id })}>{k.nazev}</button>
                    ))}
                  </div>
                  {c.kam === 'a4' && (
                    <select value={c.arch} onChange={e => zmen({ arch: e.target.value as ArchId })} aria-label="Arch">
                      {ARCHY.map(a => <option key={a.id} value={a.id} title={a.popis}>{a.nazev}{a.id === '1xA4' ? '' : ` (${a.popis.match(/\((A\d)\)/)?.[1] ?? ''})`}</option>)}
                    </select>
                  )}
                  {d.id === 'zasilkovna' ? (
                    <select value={c.velikost} onChange={e => zmen({ velikost: e.target.value as TiskDopravce['velikost'] })}
                      aria-label="Velikost štítku Zásilkovny" data-tip="Menší štítek u zásilek mimo síť Zásilkovny (doručení na adresu, zahraničí) Zásilkovna nedovolí — tam vyjde A6">
                      <option value="A6">A6 · 105 × 148 mm</option>
                      <option value="A7">A7 · 105 × 74 mm</option>
                      <option value="A8">A8 · 50 × 74 mm</option>
                    </select>
                  ) : (
                    <select value={c.rozlozeni} onChange={e => zmen({ rozlozeni: e.target.value as TiskDopravce['rozlozeni'] })}
                      aria-label={`Jak ${d.nazev} skládá štítky do PDF`}
                      data-tip="Jak dopravce skládá štítky do PDF. Automaticky pozná čtvrtiny i poloviny A4 podle prázdných mezer — kdyby štítek rozřízl, nastav to natvrdo.">
                      <option value="auto">PDF: auto</option>
                      <option value="1">PDF: 1 na stranu</option>
                      <option value="2">PDF: 2 na A4 (A5)</option>
                      <option value="4">PDF: 4 na A4 (A6)</option>
                    </select>
                  )}
                </div>
              );
            })}
          </div>

          {/* Štítky, které přijdou samy (po podání, po zabalení): hned, nebo do zásobníku */}
          <div className="tk-dopravce tk-postazeni">
            <b>Stažené štítky</b>
            <div className="tk-seg" role="group" aria-label="Co se staženými štítky">
              <button className={n.poStazeni === 'tisk' ? 'on' : ''} onClick={() => void uloz({ poStazeni: 'tisk' })}
                data-tip="Štítky po podání a po zabalení vyjedou hned">Tisknout hned</button>
              <button className={n.poStazeni === 'zasobnik' ? 'on' : ''} onClick={() => void uloz({ poStazeni: 'zasobnik' })}
                data-tip="Štítky se odloží do zásobníku a vytisknou najednou (Balení → Zásobník)">Do zásobníku</button>
            </div>
            <span className="desc">{n.poStazeni === 'zasobnik' ? 'Vytiskneš je najednou v Balení → Zásobník.' : 'Tlačítko u objednávky tiskne vždy hned.'}</span>
          </div>

          {DOPRAVCI.some(d => n.dopravci[d.id].kam === 'a4') && (
            <div className="tk-blok tk-a4">
              <h4>Tiskárna A4 (archy se štítky)</h4>
              <label className="field">
                <span>Tiskárna</span>
                <select value={n.a4Tiskarna} onChange={e => void uloz({ a4Tiskarna: e.target.value })}>
                  <option value="">Žádná — arch se uloží do Stažených</option>
                  {tiskarny.filter(t => !t.stitkova || t.nazev === n.a4Tiskarna).map(t => <option key={t.nazev} value={t.nazev}>{t.popis}{t.vychozi ? ' (výchozí)' : ''}</option>)}
                </select>
              </label>
              <div className="tk-mrizka">
                <label className="field"><span>Posun → (mm)</span>
                  <input type="number" step={0.5} value={n.a4PosunX} onChange={e => void uloz({ a4PosunX: Number(e.target.value) })} /></label>
                <label className="field"><span>Posun ↓ (mm)</span>
                  <input type="number" step={0.5} value={n.a4PosunY} onChange={e => void uloz({ a4PosunY: Number(e.target.value) })} /></label>
                <label className="field"><span>Okraj v políčku (mm)</span>
                  <input type="number" step={0.5} min={0} max={15} value={n.a4Okraj} onChange={e => void uloz({ a4Okraj: Number(e.target.value) })} /></label>
              </div>
              {[...new Set(DOPRAVCI.filter(d => n.dopravci[d.id].kam === 'a4').map(d => n.dopravci[d.id].arch))].map(arch => (
                <div key={arch} className="tk-nacaty">
                  <ArchMapa arch={arch} start={n.archStart[arch] ?? 1} maly
                    onVyber={async p => { setN(await api.tisk.nastavStart(arch, p)); }} />
                  <div>
                    <b>Arch {ARCHY.find(a => a.id === arch)?.nazev}</b>
                    <p className="desc">{(n.archStart[arch] ?? 1) > 1
                      ? `V tiskárně je načatý arch — volné od políčka ${n.archStart[arch]}. Klikni na políčko, kdyby to nesedělo.`
                      : 'Další tisk začne na novém archu. Načatý arch? Klikni na jeho první volné políčko.'}</p>
                    <button className="btn ghost" disabled={!!busy} onClick={() => void run(`arch-${arch}`, async () => {
                      const out = await api.tisk.zkusebniArch(arch);
                      toast(out.vytisknuto ? 'Zkušební arch se tiskne — přilož ho k archu se štítky proti světlu.' : out.poznamka);
                    })}>
                      {busy === `arch-${arch}` ? <span className="spinner-inline" /> : <Icon name="printer" size={12} />} Zkušební arch
                    </button>
                  </div>
                </div>
              ))}
              <p className="desc">Štítky se tisknou 1 : 1, bez zmenšení na stránku. Když sedí vedle, vytiskni zkušební arch na obyčejný
                papír, přilož ho k archu se štítky proti světlu a dolaď posun.</p>
            </div>
          )}

          <label className="tk-check tk-auto">
            <input type="checkbox" checked={n.poZabaleni} disabled={n.rezim === 'pdf' && n.poStazeni !== 'zasobnik' && !(n.a4Tiskarna && DOPRAVCI.some(d => n.dopravci[d.id].kam === 'a4'))}
              onChange={e => void uloz({ poZabaleni: e.target.checked })} />
            <span><b>Po zabalení rovnou štítek</b> — při „Zabaleno" vyjede štítek z tiskárny, zatímco balíš další: uložený
              (zásilka už podaná), nebo u Zásilkovny a PPL s API se zásilka na pozadí založí.</span>
          </label>

          <div className="tk-radek">
            <button className="btn primary" disabled={!!busy || !pripravena} onClick={() => void run('test', async () => {
              const out = await api.tisk.zkusebni();
              toast(out.vytisknuto ? 'Zkušební štítek se tiskne.' : out.poznamka || `Uloženo: ${out.soubor}`);
            })}>
              {busy === 'test' ? <span className="spinner-inline" /> : <Icon name="printer" size={14} />} Zkušební štítek
            </button>
            <span className="desc">Na štítku je rámeček a stupnice — pozná se rozměr, otočení i sytost.</span>
          </div>

          {/*
            * Podání bez API: aplikace se jednou naučí, kde v administraci
            * PPL a Podání Online klikat, a příště to dělá sama na pozadí.
            */}
          <div className="tk-postupy">
            <h4>Podání PPL a Balíkovny na pozadí</h4>
            {postupy.map(p => (
              <div key={p.portal} className="tk-postup">
                <b>{p.portal === 'ppl' ? 'PPL' : 'Balíkovna'}</b>
                <span className="tk-popis">
                  {p.kroku === 0
                    ? 'Zatím nenaučeno — při příštím podání se okno otevře a aplikace se učí.'
                    : p.vypnuto
                      ? 'Naučeno, ale vypnuté — podání jde v okně jako dřív.'
                      : `Naučeno ${new Date(p.kdy).toLocaleDateString('cs-CZ')} · ${p.kroku} kroků${p.stitky ? ' se štítky' : ''} · na pozadí ${p.uspechu}×`}
                  {p.chyba && <em>Naposled: {p.chyba}</em>}
                  <small className="tk-tisk-stitku">{p.tiskStitku === 'zvlast' ? 'Tisk štítků u podaných zásilek: naučený zvlášť.'
                    : p.tiskStitku === 'z-podani' ? 'Tisk štítků u podaných zásilek: podle podání (od výběru zásilek).'
                      : 'Tisk štítků u podaných zásilek: naučí se při prvním tisku.'}</small>
                </span>
                {p.kroku > 0 && (
                  <>
                    <label className="tk-check" data-tip="Vypnuté = podání v okně jako dřív">
                      <input type="checkbox" checked={!p.vypnuto}
                        onChange={async e => { await api.postup.zapnout(p.portal as 'ppl' | 'cposta', e.target.checked); nactiPostupy(); }} /> na pozadí
                    </label>
                    <button className="btn ghost" data-tip="Zapomene postup — příští podání se naučí znovu"
                      onClick={async () => { await api.postup.zapomen(p.portal as 'ppl' | 'cposta'); nactiPostupy(); toast('Příští podání se naučí znovu.'); }}>
                      <Icon name="refresh" size={12} /> Naučit znovu
                    </button>
                  </>
                )}
                {p.tiskStitku === 'zvlast' && (
                  <button className="btn ghost" data-tip="Zapomene tisk štítků u podaných zásilek — příště se naučí znovu"
                    onClick={async () => { await api.postup.zapomen(p.portal as 'ppl' | 'cposta', 'stitky'); nactiPostupy(); toast('Tisk štítků se příště naučí znovu.'); }}>
                    <Icon name="refresh" size={12} /> Tisk štítků znovu
                  </button>
                )}
              </div>
            ))}
            <p className="desc">Přihlášení do administrací je v Nastavení → Doprava a doklady. Když portál chce kód
              nebo captchu, nebo se stránka změní, okno se ukáže a dokončíš to sám.</p>
          </div>

          {historie.length > 0 && (
            <div className="tk-historie">
              <h4>Poslední tisky</h4>
              {historie.slice(0, 8).map(u => (
                <div key={u.id} className={`tk-uloha ${u.chyba ? 'chyba' : ''}`}>
                  <span className="tk-kdy">{kdy(u.kdy)}</span>
                  <span className="tk-popis">{u.popis}{u.stitku ? ` · ${u.stitku} ks` : ''}
                    {u.chyba && <em>{u.chyba}</em>}</span>
                  <button className="icon-btn" data-tip="Ukázat PDF" onClick={() => void api.tisk.ukaz(u.id)}><Icon name="folder" size={13} /></button>
                  <button className="btn ghost" disabled={!!busy} onClick={() => void run(`z-${u.id}`, async () => {
                    const out = await api.tisk.znovu(u.id);
                    toast(out.vytisknuto ? `Tisknu znovu ${out.vytisknuto} ks.` : out.poznamka);
                  })}>
                    {busy === `z-${u.id}` ? <span className="spinner-inline" /> : <Icon name="refresh" size={12} />} Znovu
                  </button>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
