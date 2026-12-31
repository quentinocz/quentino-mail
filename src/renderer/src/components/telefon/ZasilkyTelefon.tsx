import { useCallback, useEffect, useMemo, useState } from 'react';
import type { SledovanaZasilka, ShipPhase } from '@shared/types';
import { potrebujeZavolat } from '@shared/zasilky';
import { api } from '../../api';
import Icon from '../Icon';
import Obrazovka, { Nacitam, usePrace } from './Obrazovka';

/**
 * Zásilky na telefonu: nahoře ty, kvůli kterým je potřeba zavolat.
 *
 * Vrácená zásilka nebo balík ležící týden na výdejně se dá zachránit jedním
 * telefonátem, dokud je čas. Sledovací čísla a stavy chodí z Macu sdílenou
 * složkou; na čerstvý stav se telefon umí zeptat dopravce i sám.
 */
const DOPRAVCE: Record<string, string> = { zasilkovna: 'Zásilkovna', ppl: 'PPL', balikovna: 'Balíkovna' };
const FAZE: Record<ShipPhase, string> = {
  pending: 'čeká na předání', transit: 'na cestě', ready: 'k vyzvednutí', delivered: 'doručeno', problem: 'problém', unknown: 'stav neznámý'
};
type Pohled = 'resit' | 'cesta' | 'vse';

export default function ZasilkyTelefon({ onClose }: { onClose: () => void }) {
  const { busy, run, toast } = usePrace();
  const [zasilky, setZasilky] = useState<SledovanaZasilka[] | null>(null);
  const [pohled, setPohled] = useState<Pohled>('resit');
  const [hledat, setHledat] = useState('');

  const nacti = useCallback(() => {
    api.sledovani.seznam().then(setZasilky).catch(e => { setZasilky([]); toast(String(e?.message ?? e), 'error'); });
  }, [toast]);
  useEffect(() => { nacti(); return api.on('sledovani:zmena', nacti); }, [nacti]);

  const skupiny = useMemo(() => {
    const vse = zasilky ?? [];
    return {
      resit: vse.filter(z => potrebujeZavolat(z)),
      cesta: vse.filter(z => z.faze !== 'delivered'),
      vse
    };
  }, [zasilky]);
  const q = hledat.trim().toLowerCase();
  const ukazat = (q ? skupiny.vse : skupiny[pohled]).filter(z => !q || `${z.code} ${z.cislo} ${z.jmeno}`.toLowerCase().includes(q)).slice(0, 120);

  const zavolat = (z: SledovanaZasilka) => run(`tel-${z.code}`, async () => {
    const k = await api.orders.contact({ orderCode: z.code });
    if (!k?.phone) { toast(`U objednávky ${z.code} telefon není.`, 'error'); return; }
    await api.shell.openUrl(`tel:${k.phone.replace(/[^\d+]/g, '')}`);
  });
  const zkontrolovat = () => run('kontrola', async () => {
    const cil = ukazat.filter(z => z.faze !== 'delivered').slice(0, 25);
    if (!cil.length) { toast('Tady není co kontrolovat.'); return; }
    const r = await api.sledovani.zkontroluj(cil.map(z => ({ code: z.code, cislo: z.cislo })));
    toast(`Zkontrolováno ${r.zkontrolovano}${r.doruceno ? `, nově doručeno ${r.doruceno}` : ''}.`);
    nacti();
  });

  return (
    <Obrazovka nazev="Zásilky" onClose={onClose} akce={
      <button className="icon-btn" disabled={!!busy} onClick={() => void zkontrolovat()} aria-label="Zeptat se dopravců">
        {busy === 'kontrola' ? <span className="spinner-inline" /> : <Icon name="refresh" size={17} />}
      </button>}>
      <div className="lang-switch tn-prepinac">
        {([['resit', 'Zavolat'], ['cesta', 'Na cestě'], ['vse', 'Vše']] as [Pohled, string][]).map(([id, nazev]) => (
          <button key={id} className={`lang-btn ${pohled === id && !q ? 'active' : ''}`} onClick={() => { setPohled(id); setHledat(''); }}>
            {nazev} <small>{skupiny[id].length}</small>
          </button>
        ))}
      </div>
      <input className="tn-hledat" value={hledat} onChange={e => setHledat(e.target.value)} placeholder="Objednávka, číslo zásilky nebo jméno" />
      {zasilky === null ? <Nacitam text="Načítám zásilky…" /> : !ukazat.length ? (
        <div className="empty-state">
          <div className="big">{pohled === 'resit' && !q ? '👍' : '📦'}</div>
          <p>{q ? 'Nic takového tu není.' : pohled === 'resit' && skupiny.vse.length ? 'Nikomu není potřeba volat.' : 'Zatím žádné zásilky. Přijdou z Macu při synchronizaci.'}</p>
        </div>
      ) : (
        <ul className="tn-seznam">
          {ukazat.map(z => {
            const proc = potrebujeZavolat(z);
            return (
              <li key={`${z.code}|${z.cislo}`} className={`tn-karta ${proc ? 'pozor' : ''}`}>
                <div className="tn-radek">
                  <b>{z.jmeno || `Objednávka ${z.code}`}</b>
                  <span className={`tn-stitek ${z.faze}`}>{FAZE[z.faze] ?? z.faze}</span>
                </div>
                {proc && <div className="tn-proc">{proc}</div>}
                {z.stav && <div className="tn-popis">{z.stav}{z.stavKdy ? ` · ${z.stavKdy}` : ''}</div>}
                <small className="desc">č. {z.code} · {DOPRAVCE[z.dopravce] ?? z.dopravce} {z.cislo}</small>
                <div className="tn-akce">
                  <button className={`btn ${proc ? 'primary' : 'ghost'}`} disabled={!!busy} onClick={() => void zavolat(z)}>
                    {busy === `tel-${z.code}` ? <span className="spinner-inline" /> : <Icon name="phone" size={14} />} Zavolat
                  </button>
                  {z.url && <button className="btn ghost" onClick={() => void api.shell.openUrl(z.url)}><Icon name="truck" size={14} /> Sledovat</button>}
                </div>
              </li>
            );
          })}
        </ul>
      )}
    </Obrazovka>
  );
}
