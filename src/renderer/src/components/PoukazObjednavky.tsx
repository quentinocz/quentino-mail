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

  const priprav = async () => {
    if (nezaplaceno && !window.confirm('Objednávka podle e-shopu ještě není zaplacená. Opravdu připravit e-mail s poukazem?')) return;
    setBusy('pripravuji');
    try {
      const m = await api.vouchers.mailForOrder(dbId, { sablony: vyber });
      onCompose({ mode: 'new', accountId, to: m.to, subject: m.subject, body: m.body, attachmentPaths: m.files, originalLang: m.jazyk, vydanePoukazy: m.vydane });
      toast(m.kody.length === 1 ? `Poukaz ${m.kody[0]} je v příloze.` : `Poukazy ${m.kody.join(', ')} jsou v příloze.`);
      void nacti();
    } catch (e: any) {
      toast(e.message, 'error');
    } finally {
      setBusy(null);
    }
  };

  const zdroj = info.zdroj === 'api' ? 'podle Upgates' : info.zdroj === 'feed' ? `podle feedu${info.feedKdy ? ` z ${kdy(info.feedKdy)}` : ''}` : '';

  return (
    <div className={`pouk-banner${nezaplaceno ? ' pouk-pozor' : ''}`}>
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
      <div className="pouk-akce">
        <button className="btn primary" disabled={!!busy || chybiSablona} onClick={() => void priprav()}>
          {busy === 'pripravuji' ? <span className="spin" /> : <Icon name="mail" size={13} />} Připravit e-mail s poukazem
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
