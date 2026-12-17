import { useCallback, useEffect, useState } from 'react';
import type { PoukazObjednavky as Info, VoucherTemplate } from '@shared/types';
import { api } from '../api';
import { useToast } from '../toast';
import Icon from './Icon';
import type { ComposerInit } from './Composer';
import TextyPoukazuOkno from './TextyPoukazu';

/**
 * Pruh u potvrzení objednávky, ve které zákazník koupil dárkový poukaz.
 *
 * Patrik (15. 12.): poznat typ a hodnotu poukazu, na jedno kliknutí
 * připravit e-mail z té správné šablony a upozornit, když objednávka podle
 * e-shopu ještě není zaplacená. Stav zaplacení se čte živě z Upgates API,
 * jinak z feedu „posledních 24 h", který se před tím obnoví.
 */

const kdy = (iso: string) => {
  if (!iso) return '';
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? iso : d.toLocaleString('cs-CZ', { day: 'numeric', month: 'numeric', hour: '2-digit', minute: '2-digit' });
};

const hodnota = (p: Info['polozky'][number]) =>
  !p.hodnota ? '?' : p.jednotka === 'percent' ? `${p.hodnota} %` : `${Number(p.hodnota).toLocaleString('cs-CZ')} ${p.jednotka === 'EUR' ? '€' : 'Kč'}`;

export default function PoukazObjednavky({ dbId, accountId, onCompose }: {
  dbId: number; accountId: number; onCompose: (init: ComposerInit) => void;
}) {
  const toast = useToast();
  const [info, setInfo] = useState<Info | null>(null);
  const [sablony, setSablony] = useState<VoucherTemplate[]>([]);
  const [vyber, setVyber] = useState<Record<number, string>>({});
  const [busy, setBusy] = useState<'nacitam' | 'pripravuji' | null>('nacitam');
  const [texty, setTexty] = useState(false);

  const nacti = useCallback(async () => {
    setBusy('nacitam');
    try {
      const i = await api.vouchers.forOrder(dbId);
      setInfo(i);
      if (i && i.polozky.some(p => !p.sablona)) setSablony(await api.vouchers.list());
    } catch {
      setInfo(null);
    } finally {
      setBusy(null);
    }
  }, [dbId]);

  useEffect(() => { setInfo(null); setVyber({}); void nacti(); }, [nacti]);

  if (!info) return null;

  const chybiSablona = info.polozky.some((p, i) => !p.sablona && !vyber[i]);
  const nezaplaceno = info.zaplaceno === false;

  /* Stopy, že poukaz už odešel — jisté (kód vydaný k téhle objednávce) a možné (kód na e-mail, Odeslaná pošta) */
  const jiste = info.uzOdeslano.filter(u => u.jistota === 'objednavka');
  const mozna = info.uzOdeslano.filter(u => u.jistota !== 'objednavka');

  const priprav = async () => {
    const presto = jiste.length > 0;
    if (presto && !window.confirm(`Poukaz k téhle objednávce už je vydaný (${jiste.map(u => u.kod).join(', ')}). Opravdu vydat a poslat další?`)) return;
    if (!presto && mozna.length && !window.confirm('Zákazníkovi už možná poukaz odešel (viz upozornění). Opravdu připravit další?')) return;
    if (nezaplaceno && !window.confirm('Objednávka podle e-shopu ještě není zaplacená. Opravdu připravit e-mail s poukazem?')) return;
    setBusy('pripravuji');
    try {
      const m = await api.vouchers.mailForOrder(dbId, { sablony: vyber, presto });
      onCompose({ mode: 'new', accountId, to: m.to, subject: m.subject, body: m.body, attachmentPaths: m.files, originalLang: m.jazyk, vydanePoukazy: m.vydane });
      toast(m.kody.length === 1 ? `Poukaz ${m.kody[0]} je v příloze.` : `Poukazy ${m.kody.join(', ')} jsou v příloze.`);
      void nacti();
    } catch (e: any) {
      /* Mezitím ho vydal někdo jiný (druhé zařízení) — ukázat a nic dalšího nevydat */
      toast(String(e.message ?? e).replace(/^(Error: )?UZ_VYDANO: /, ''), 'error');
      if (/UZ_VYDANO/.test(String(e.message ?? e))) void nacti();
    } finally {
      setBusy(null);
    }
  };

  const zdroj = info.zdroj === 'api' ? 'podle Upgates' : info.zdroj === 'feed' ? `podle feedu${info.feedKdy ? ` z ${kdy(info.feedKdy)}` : ''}` : '';

  return (
    <div className={`pouk-banner${jiste.length ? ' pouk-hotovo' : nezaplaceno || mozna.length ? ' pouk-pozor' : ''}`}>
      <div className="pouk-hlava">
        <Icon name="card" size={14} />
        <b>Zákazník koupil dárkový poukaz</b>
      </div>
      <ul className="pouk-polozky">
        {info.polozky.map((p, i) => (
          <li key={i}>
            <span>{p.ks > 1 ? `${p.ks}× ` : ''}{hodnota(p)}</span>
            {p.sablona ? (
              <small>
                → šablona „{p.sablona.nazev}"{!p.sablona.presna ? ` (${p.sablona.jazyk.toUpperCase()})` : ''}
                {p.sablona.volnych >= 0 ? ` · volných kódů ${p.sablona.volnych}` : ''}
                {p.sablona.volnych >= 0 && p.sablona.volnych < p.ks ? ' — málo!' : ''}
                {p.sablona.zUpgates ? ' · kupón se založí v Upgates' : ''}
              </small>
            ) : (
              <select value={vyber[i] ?? ''} onChange={e => setVyber(v => ({ ...v, [i]: e.target.value }))}>
                <option value="">Šablona se stejnou hodnotou není — vyber…</option>
                {sablony.map(t => <option key={t.id} value={t.id}>{t.name}</option>)}
              </select>
            )}
          </li>
        ))}
      </ul>
      <div className="pouk-stav">
        {info.zaplaceno === true && <span className="pouk-ok">✓ Zaplaceno{info.zaplacenoKdy ? ` ${kdy(info.zaplacenoKdy)}` : ''} <small>{zdroj}</small></span>}
        {nezaplaceno && <span className="pouk-ne">⚠ Objednávka zatím není zaplacená{info.stav ? ` (${info.stav})` : ''} <small>{zdroj}</small></span>}
        {info.zaplaceno === null && (
          <span className="pouk-ne">Stav zaplacení neznám — objednávka zatím není ve feedu{info.feedChyba ? ` (feed: ${info.feedChyba})` : ''}.</span>
        )}
      </div>
      {info.uzOdeslano.length > 0 && (
        <ul className="pouk-odeslano">
          {info.uzOdeslano.map((u, i) => (
            <li key={i} className={u.jistota === 'objednavka' ? 'pouk-ok' : 'pouk-ne'}>
              {u.jistota === 'objednavka' && <>✓ Poukaz k objednávce už je vydaný: <b>{u.kod}</b>{u.sablona ? ` (${u.sablona})` : ''}</>}
              {u.jistota === 'email' && <>⚠ Zákazníkovi už byl vydán kód <b>{u.kod}</b>{u.sablona ? ` (${u.sablona})` : ''} — bez čísla objednávky</>}
              {u.jistota === 'odeslana' && <>⚠ V Odeslané poště je e-mail zákazníkovi: „{u.popis}“</>}
              <small> {kdy(u.kdy)}{u.kdo ? ` · ${u.kdo}` : ''}</small>
            </li>
          ))}
        </ul>
      )}
      <div className="pouk-akce">
        <button className={`btn ${jiste.length ? 'ghost' : 'primary'}`} disabled={!!busy || chybiSablona} onClick={() => void priprav()}>
          {busy === 'pripravuji' ? <span className="spin" /> : <Icon name="mail" size={13} />}{' '}
          {busy === 'pripravuji' && info.polozky.some(p => p.sablona?.zUpgates) ? 'Zakládám kupón v Upgates…'
            : jiste.length ? 'Vydat další poukaz' : 'Připravit e-mail s poukazem'}
        </button>
        <button className="btn ghost" disabled={!!busy} onClick={() => void nacti()} data-tip="Znovu načíst stav zaplacení (obnoví feed posledních 24 h)">
          {busy === 'nacitam' ? <span className="spin" /> : <Icon name="refresh" size={13} />} Ověřit platbu
        </button>
        <button className="btn ghost" onClick={() => setTexty(true)} data-tip="Předmět a text, které se do e-mailu s poukazem připraví">
          <Icon name="pen" size={13} /> Text e-mailu
        </button>
      </div>
      {texty && <TextyPoukazuOkno onClose={() => setTexty(false)} />}
    </div>
  );
}
