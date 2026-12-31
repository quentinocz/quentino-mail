import { useCallback, useEffect, useState } from 'react';
import type { AdsKpi, AdsOverview, AdsProposal, AdsTelefon } from '@shared/ads';
import { api } from '../../api';
import Icon from '../Icon';
import Obrazovka, { Nacitam, usePrace } from './Obrazovka';

/**
 * Reklamy na jeden pohled: kolik stály, co po nich zbylo a co čeká na „ano".
 *
 * Čísla počítá Mac (má nákupní ceny i data z reklamních systémů) a telefon
 * je jen ukazuje, takže se nemůžou lišit. Schválený návrh provede Mac
 * přihlášený k reklamám, nejdéle do deseti minut od synchronizace.
 */
const kc = (n: number) => `${Math.round(n).toLocaleString('cs-CZ')} Kč`;
const proc = (n: number | null) => (n === null ? '–' : `${(n * 100).toLocaleString('cs-CZ', { maximumFractionDigits: 1 })} %`);
const SYSTEM: Record<string, string> = { google: 'Google', sklik: 'Sklik', meta: 'Meta' };

function Cislo({ nazev, kpi, penize = true, mene = false }: { nazev: string; kpi: AdsKpi; penize?: boolean; mene?: boolean }) {
  const zmena = kpi.prev ? (kpi.value - kpi.prev) / Math.abs(kpi.prev) : null;
  const dobre = zmena !== null && (mene ? zmena < 0 : zmena > 0);
  return (
    <div className="tn-cislo">
      <small>{nazev}</small>
      <b>{penize ? kc(kpi.value) : Math.round(kpi.value).toLocaleString('cs-CZ')}</b>
      {zmena !== null && Math.abs(zmena) >= 0.005 && (
        <span className={dobre ? 'lepsi' : 'horsi'}>{zmena > 0 ? '+' : '−'}{Math.round(Math.abs(zmena) * 100)} %</span>
      )}
    </div>
  );
}

export default function ReklamyTelefon({ onClose }: { onClose: () => void }) {
  const { busy, run, toast } = usePrace();
  const [d, setD] = useState<AdsTelefon | null>(null);
  const [dni, setDni] = useState('30');

  const nacti = useCallback(() => { api.ads.telefon().then(setD).catch(e => toast(String(e?.message ?? e), 'error')); }, [toast]);
  useEffect(() => { nacti(); return api.on('ads:changed', nacti); }, [nacti]);
  const rozhodni = (p: AdsProposal, co: 'approve' | 'dismiss' | 'snooze') => run(`${co}-${p.id}`, async () => {
    setD(await api.ads.decideTelefon(p.id, co));
    toast(co === 'approve' ? 'Schváleno, provede to Mac.' : co === 'snooze' ? 'Ozve se za týden.' : 'Zahozeno.');
  });

  const o = d?.prehled?.obdobi[dni] as AdsOverview | undefined;
  const kdy = d?.prehled ? new Date(d.prehled.kdy) : null;
  const stare = kdy ? Date.now() - kdy.getTime() > 36 * 3600_000 : false;

  return (
    <Obrazovka nazev="Reklamy" onClose={onClose}>
      {!d ? <Nacitam text="Načítám…" /> : !o ? (
        <div className="empty-state"><div className="big">📈</div>
          <p>{d.sdileni ? 'Mac ještě souhrn neposlal.' : 'Není zapnutá synchronizace.'}</p>
          <p className="desc">{d.sdileni ? 'Přijde do hodiny od spuštění aplikace na Macu, kde jsou reklamy připojené.' : 'Vyber sdílenou složku v Nastavení → Synchronizace.'}</p></div>
      ) : (
        <>
          <div className="lang-switch tn-prepinac">
            {['7', '30', '90'].map(n => <button key={n} className={`lang-btn ${dni === n ? 'active' : ''}`} onClick={() => setDni(n)}>{n} dní</button>)}
          </div>
          <div className="tn-cisla">
            <Cislo nazev="Zisk po reklamě" kpi={o.profitAfterAds} />
            <Cislo nazev="Útrata" kpi={o.cost} mene />
            <Cislo nazev="Obrat bez DPH" kpi={o.revenue} />
            <Cislo nazev="Objednávky" kpi={o.orders} penize={false} />
          </div>
          <p className="desc">PNO {proc(o.shopPno)}, cíl {proc(o.targetPno)}. Srovnání s předchozími {o.days} dny.</p>
          <ul className="tn-seznam">
            {o.systems.filter(s => s.connected).map(s => (
              <li key={s.system} className="tn-karta"><div className="tn-radek"><b>{SYSTEM[s.system] ?? s.system}</b><span>{kc(s.cost)}</span></div>
                <small className="desc">zisk {kc(s.profit)} · PNO {proc(s.pno)}</small></li>
            ))}
            {o.alerts.filter(a => a.level !== 'info').map(a => (
              <li key={a.title} className="tn-karta pozor"><b>{a.title}</b><small className="desc">{a.text}</small></li>
            ))}
          </ul>
        </>
      )}
      {d && d.navrhy.length > 0 && (
        <>
          <h3 className="tn-nadpis">Návrhy ke schválení</h3>
          <ul className="tn-seznam">
            {d.navrhy.map(p => (
              <li key={p.id} className="tn-karta">
                <b>{p.title}</b>
                {p.plain && <p className="tn-text">{p.plain}</p>}
                <small className="desc">{p.why}</small>
                {p.error && <div className="tn-proc">{p.error}</div>}
                <div className="tn-radek"><small className="desc">Odhad za 30 dní</small><b>{p.impact > 0 ? '+' : ''}{kc(p.impact)}</b></div>
                <div className="tn-akce">
                  <button className="btn primary" disabled={!!busy} onClick={() => void rozhodni(p, 'approve')}>
                    {busy === `approve-${p.id}` ? <span className="spinner-inline" /> : <Icon name="check" size={14} />} Schválit</button>
                  <button className="btn ghost" disabled={!!busy} onClick={() => void rozhodni(p, 'snooze')}>Za týden</button>
                  <button className="btn ghost" disabled={!!busy} onClick={() => void rozhodni(p, 'dismiss')}>Zahodit</button>
                </div>
              </li>
            ))}
          </ul>
        </>
      )}
      {d && d.cekaji.length > 0 && <p className="desc">Schválené, čekají na Mac: {d.cekaji.map(p => p.title).join(', ')}</p>}
      {kdy && <p className="desc">{stare ? '⚠ ' : ''}Čísla z {kdy.toLocaleString('cs-CZ', { day: 'numeric', month: 'numeric', hour: '2-digit', minute: '2-digit' })} · {d?.prehled?.zarizeni}</p>}
    </Obrazovka>
  );
}
