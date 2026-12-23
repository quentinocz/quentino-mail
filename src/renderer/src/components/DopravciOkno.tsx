import { useCallback, useEffect, useMemo, useState } from 'react';
import type { DopravaPrirazeni, DopravaRadek, DopravaZpusob, PacketaDopravce } from '@shared/types';
import { api } from '../api';
import Icon from './Icon';

/**
 * Dopravci — který druh dopravy z e-shopu veze který dopravce.
 *
 * Patrik (23. 12.): „někteří zahraniční jsou vlastně zásilkovna, někteří
 * třeba balíkovo je zase ppl.. musí poznat co je co". Aplikace navrhne
 * sama (typ dopravy z Upgates, název) a tady se to dá potvrdit nebo
 * opravit. U Zásilkovny se volí i způsob: výdejní místo, na adresu přes
 * jejího dopravce (u zahraničí), nebo výdejní místo cizího dopravce.
 */
const NAZEV: Record<string, string> = { zasilkovna: 'Zásilkovna', ppl: 'PPL', balikovna: 'Balíkovna', jiny: 'Jiný — bez štítku' };
const ZPUSOB: { id: DopravaZpusob; nazev: string }[] = [
  { id: 'auto', nazev: 'Podle objednávky (s výdejnou / na adresu)' },
  { id: 'vydejna', nazev: 'Výdejní místo / Z-Box Zásilkovny' },
  { id: 'adresa', nazev: 'Na adresu přes dopravce Zásilkovny' },
  { id: 'vydejnaDopravce', nazev: 'Výdejní místo jiného dopravce v síti Zásilkovny' }
];

export function nepoznane(radky: DopravaRadek[]): DopravaRadek[] {
  return radky.filter(r => r.pocet > 0 && !r.prirazeni && !r.navrh.dopravce);
}

export default function DopravciOkno({ onClose, toast }: { onClose: () => void; toast: (text: string, kind?: any) => void }) {
  const [radky, setRadky] = useState<DopravaRadek[] | null>(null);
  const [busy, setBusy] = useState('');
  const [dopravciZas, setDopravciZas] = useState<PacketaDopravce[] | null>(null);
  const [chybaZas, setChybaZas] = useState('');
  const [jenNepoznane, setJenNepoznane] = useState(false);

  useEffect(() => { api.dopravci.seznam().then(setRadky).catch(e => toast(e.message, 'error')); }, [toast]);

  const potrebaZas = useMemo(() => (radky ?? []).some(r => (r.prirazeni?.dopravce ?? r.navrh.dopravce) === 'zasilkovna'
    && (r.prirazeni?.zpusob === 'adresa' || r.prirazeni?.zpusob === 'vydejnaDopravce' || r.sMistem < r.pocet)), [radky]);
  const nactiZas = useCallback(async (obnovit = false) => {
    setChybaZas('');
    try { setDopravciZas(await api.dopravci.packeta(obnovit)); } catch (e: any) { setChybaZas(e.message); setDopravciZas([]); }
  }, []);
  useEffect(() => { if (potrebaZas && dopravciZas === null) void nactiZas(); }, [potrebaZas, dopravciZas, nactiZas]);

  const uloz = async (nazev: string, p: DopravaPrirazeni | null) => {
    try { setRadky(await api.dopravci.uloz(nazev, p)); } catch (e: any) { toast(e.message, 'error'); }
  };

  const zUpgates = async () => {
    setBusy('upgates');
    try {
      const r = await api.dopravci.upgates();
      setRadky(r.seznam);
      toast(r.poznamka, r.pocet ? undefined : 'info');
    } catch (e: any) { toast(e.message, 'error'); } finally { setBusy(''); }
  };

  const serazene = useMemo(() => {
    const list = [...(radky ?? [])];
    const neznamy = (r: DopravaRadek) => !r.prirazeni && !r.navrh.dopravce;
    list.sort((a, b) => Number(neznamy(b)) - Number(neznamy(a)) || b.pocet - a.pocet);
    return jenNepoznane ? list.filter(neznamy) : list;
  }, [radky, jenNepoznane]);
  const pocetNeznamych = radky ? nepoznane(radky).length : 0;

  return (
    <div className="overlay" onMouseDown={e => { if (e.target === e.currentTarget && !busy) onClose(); }}>
      <div className="modal dp-modal" role="dialog" aria-label="Dopravci">
        <div className="modal-head">
          <span className="modal-title"><Icon name="truck" size={15} /> Dopravci — co je co</span>
          <span style={{ flex: 1 }} />
          <button className="icon-btn" onClick={onClose} aria-label="Zavřít"><Icon name="x" size={16} /></button>
        </div>
        <div className="modal-body">
          <p className="desc">
            Aplikace pozná dopravce podle typu dopravy v Upgates, nebo podle názvu. Co nepozná nebo pozná špatně
            (zahraniční doprava přes Zásilkovnu, Balíkovo přes PPL…), tady přiřaď — podle toho se zakládají zásilky
            a tisknou štítky.
          </p>
          <div className="dp-lista">
            <button className="btn ghost" disabled={!!busy} onClick={() => void zUpgates()}
              data-tip="Načte druhy dopravy z Upgates API i s jejich typem (Zásilkovna, PPL, Balíkovna…)">
              {busy === 'upgates' ? <span className="spinner-inline" /> : <Icon name="refresh" size={12} />} Načíst typy z Upgates
            </button>
            <label className="tk-check">
              <input type="checkbox" checked={jenNepoznane} onChange={e => setJenNepoznane(e.target.checked)} /> jen nepoznané{pocetNeznamych ? ` (${pocetNeznamych})` : ''}
            </label>
          </div>
          {!radky && <p className="desc"><span className="spinner-inline" /> Načítám druhy dopravy…</p>}
          {radky && serazene.length === 0 && <p className="desc">{jenNepoznane ? 'Všechny druhy dopravy jsou přiřazené.' : 'V objednávkách zatím žádná doprava není.'}</p>}
          <div className="dp-seznam">
            {serazene.map(r => {
              const vybrany = r.prirazeni?.dopravce ?? '';
              const ucinny = r.prirazeni ? (r.prirazeni.dopravce === 'jiny' ? null : r.prirazeni.dopravce) : r.navrh.dopravce;
              const zpusob: DopravaZpusob = r.prirazeni?.zpusob ?? 'auto';
              const potrebaDopravce = ucinny === 'zasilkovna' && (zpusob === 'adresa' || zpusob === 'vydejnaDopravce' || (zpusob === 'auto' && r.sMistem < r.pocet));
              const zas = { dopravce: 'zasilkovna' as const, zpusob, carrierId: r.prirazeni?.carrierId ?? '', carrierNazev: r.prirazeni?.carrierNazev ?? '' };
              const nabidka = (dopravciZas ?? []).filter(d => zpusob === 'vydejnaDopravce' ? d.vydejny : !d.vydejny);
              const trhy = r.trhy.map(t => t.toUpperCase());
              nabidka.sort((a, b) => Number(trhy.includes(b.zeme)) - Number(trhy.includes(a.zeme)));
              return (
                <div key={r.nazev} className={`dp-radek ${ucinny ? '' : r.prirazeni ? 'jiny' : 'neznamy'}`}>
                  <div className="dp-nazev">
                    <b>{r.nazev}</b>
                    <span className="dp-meta">
                      {r.pocet ? `${r.pocet} obj.` : 'zatím bez objednávek'}
                      {r.sMistem > 0 && ` · ${r.sMistem === r.pocet ? 'všechny' : r.sMistem} s výdejním místem`}
                      {trhy.length > 0 && ` · ${trhy.join(', ')}`}
                      {r.navrh.typUpgates && ` · Upgates: ${r.navrh.typUpgates}`}
                    </span>
                  </div>
                  <select value={vybrany} aria-label={`Dopravce pro ${r.nazev}`}
                    onChange={e => void uloz(r.nazev, e.target.value ? { ...(e.target.value === 'zasilkovna' ? zas : {}), dopravce: e.target.value as DopravaPrirazeni['dopravce'] } : null)}>
                    <option value="">{r.navrh.dopravce ? `Samo: ${NAZEV[r.navrh.dopravce]} (${r.navrh.zdroj === 'upgates' ? 'Upgates' : 'název'})` : 'Nepoznáno — vyber'}</option>
                    <option value="zasilkovna">Zásilkovna</option>
                    <option value="ppl">PPL</option>
                    <option value="balikovna">Balíkovna</option>
                    <option value="jiny">Jiný — bez štítku</option>
                  </select>
                  {ucinny === 'zasilkovna' && (
                    <div className="dp-zas">
                      <select value={zpusob} aria-label="Jak zásilku Zásilkovny založit"
                        onChange={e => void uloz(r.nazev, { ...zas, zpusob: e.target.value as DopravaZpusob })}>
                        {ZPUSOB.map(z => <option key={z.id} value={z.id}>{z.nazev}</option>)}
                      </select>
                      {potrebaDopravce && (
                        <>
                          {nabidka.length > 0 && (
                            <select value={zas.carrierId} aria-label="Dopravce Zásilkovny"
                              onChange={e => {
                                const d = nabidka.find(x => x.id === e.target.value);
                                void uloz(r.nazev, { ...zas, zpusob: zpusob === 'auto' ? 'auto' : zpusob, carrierId: e.target.value, carrierNazev: d?.nazev ?? '' });
                              }}>
                              <option value="">Vyber dopravce…</option>
                              {nabidka.map(d => <option key={d.id} value={d.id}>{d.zeme} · {d.nazev}</option>)}
                            </select>
                          )}
                          <input className="dp-id" value={zas.carrierId} placeholder="ID dopravce" inputMode="numeric"
                            aria-label="ID dopravce Zásilkovny"
                            onChange={e => setRadky(list => (list ?? []).map(x => x.nazev === r.nazev ? { ...x, prirazeni: { ...zas, carrierId: e.target.value.replace(/\D+/g, '') } } : x))}
                            onBlur={e => void uloz(r.nazev, { ...zas, carrierId: e.target.value.replace(/\D+/g, '') })} />
                          {!zas.carrierId && <span className="dp-pozor"><Icon name="alert" size={12} /> {zpusob === 'auto'
                            ? 'Objednávky bez výdejního místa potřebují dopravce na adresu.'
                            : 'Bez ID dopravce se zásilka nezaloží.'}</span>}
                        </>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
          {potrebaZas && chybaZas && <p className="desc dp-pozor">{chybaZas}</p>}
          {potrebaZas && !chybaZas && dopravciZas && dopravciZas.length > 0 && (
            <p className="desc">Seznam dopravců Zásilkovny je z jejich API ({dopravciZas.length}).{' '}
              <button className="link-btn" onClick={() => void nactiZas(true)}>Obnovit</button></p>
          )}
        </div>
      </div>
    </div>
  );
}
