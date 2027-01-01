import { useCallback, useEffect, useState } from 'react';
import type { OdeslaniStav } from '@shared/types';
import { api } from '../../api';
import Icon from '../Icon';
import { Sheet } from '../Sheet';

/**
 * Podání zásilek přes API z telefonu — co je připravené a co chybí.
 *
 * Patrik (1. 1. 2027): „mohlo jít předávat zásilky přes API dopravcům rovnou
 * z mobilu, opět sdílet všechna nastavení z macu, nejlépe automaticky přes
 * trezor." Klíče sem nosí trezor sám; jediné, co přijít nemůže, je jeho
 * heslo — to se zadá tady a jen jednou.
 */
export default function PodaniApi({ onClose, toast }: { onClose: () => void; toast: (t: string, kind?: any) => void }) {
  const [st, setSt] = useState<OdeslaniStav | null>(null);
  const [heslo, setHeslo] = useState('');
  const [busy, setBusy] = useState('');
  const nacti = useCallback(() => api.odeslani.stav().then(setSt).catch(e => toast(e.message, 'error')), [toast]);
  useEffect(() => { void nacti(); }, [nacti]);

  const run = async (co: string, prace: () => Promise<void>) => {
    setBusy(co);
    try { await prace(); } catch (e: any) { toast(e.message, 'error'); } finally { setBusy(''); }
  };
  const odemkni = () => run('trezor', async () => {
    await api.vault.set(heslo);
    setHeslo('');
    const s = await api.odeslani.stav();
    setSt(s);
    toast(s.dopravci.some(d => d.pripraveno) ? 'Klíče dopravců jsou tady.' : 'Trezor odemčený, klíče dopravců v něm ale nejsou — vyplň je na Macu v Nastavení → Doprava a doklady.');
  });
  const slozka = () => run('slozka', async () => {
    const f = await api.appsync.pickFolder();
    if (!f) return;
    await api.appsync.save({ folder: f, enabled: true });
    toast(`Synchronizace: ${await api.appsync.run()}`);
    await nacti();
  });
  const zkus = (id: string) => run(id, async () => {
    if (id === 'zasilkovna') { await api.packeta.test(); toast('Zásilkovna odpovídá.'); }
    else if (id === 'ppl') toast((await api.ppl.apiVyzkouset()).poznamka);
    else toast(await api.balikovna.apiVyzkouset());
  });

  const chybi = !!st && st.dopravci.some(d => !d.pripraveno);
  return (
    <Sheet title="Podání přes API" onClose={onClose}>
      {!st ? <div className="desc">Zjišťuji…</div> : (
        <div className="pa">
          <div className="pa-seznam">
            {st.dopravci.map(d => (
              <div key={d.id} className="pa-radek" data-ok={d.pripraveno}>
                <Icon name={d.pripraveno ? 'check' : 'lock'} size={17} />
                <span><b>{d.nazev}</b><small>{!d.pripraveno ? 'chybí klíč' : d.test ? 'zkušební prostředí — zásilky nejsou ostré' : 'připraveno'}</small></span>
                {d.pripraveno && <button disabled={!!busy} onClick={() => void zkus(d.id)}>{busy === d.id ? <span className="spinner-inline" /> : 'Vyzkoušet'}</button>}
              </div>
            ))}
          </div>
          {chybi && !st.slozka && (<>
            <p className="desc">Klíče se přenášejí z Macu přes sdílenou složku. Vyber stejnou, jakou používá Mac.</p>
            <button className="btn primary" disabled={!!busy} onClick={() => void slozka()}>Vybrat sdílenou složku</button>
          </>)}
          {chybi && st.slozka && (st.trezor === 'zamceny' || st.trezor === 'nesedi') && (<>
            <p className="desc">{st.trezor === 'nesedi' ? 'Uložené heslo trezor neotevře.' : 'Klíče čekají v zamčeném trezoru.'} Zadej heslo trezoru z Macu (Nastavení → Synchronizace → Zobrazit heslo). Stačí jednou, další změny přijdou samy.</p>
            <input type="password" value={heslo} onChange={e => setHeslo(e.target.value)} placeholder="Heslo trezoru" autoComplete="off" />
            <button className="btn primary" disabled={!!busy || heslo.length < 10} onClick={() => void odemkni()}>{busy === 'trezor' ? <span className="spinner-inline" /> : 'Odemknout a převzít klíče'}</button>
          </>)}
          {chybi && st.slozka && st.trezor === 'neni' && <p className="desc">Ve sdílené složce trezor ještě není. Založ ho na Macu: Nastavení → Synchronizace → Trezor s hesly a klíči.</p>}
          {chybi && st.slozka && st.trezor === 'odemceny' && <p className="desc">Trezor je odemčený. Chybějící klíče vyplň na Macu v Nastavení → Doprava a doklady, sem přijdou samy.</p>}
        </div>
      )}
    </Sheet>
  );
}
