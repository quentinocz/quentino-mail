import { useEffect, useState } from 'react';
import type { MailLang, TextyPoukazu as Texty } from '@shared/types';
import { api } from '../api';
import { useToast } from '../toast';
import Icon from './Icon';

/**
 * Text e-mailu, který se připraví k poukazu koupenému v e-shopu.
 *
 * Patrik (15. 12.): „zároveň někde mít možnost nastavit text odpovědi,
 * který se připraví do tohoto mailu". Pro každý jazyk e-shopu zvlášť —
 * zákazník ze .sk dostane slovenský text i slovenský poukaz.
 */

const JAZYKY: { id: MailLang; label: string }[] = [
  { id: 'cz', label: 'Česky' }, { id: 'sk', label: 'Slovensky' }, { id: 'en', label: 'English' }
];

export function TextyPoukazuEditor({ onBack }: { onBack: () => void }) {
  const toast = useToast();
  const [texty, setTexty] = useState<Texty | null>(null);
  const [jazyk, setJazyk] = useState<MailLang>('cz');
  const [busy, setBusy] = useState(false);

  useEffect(() => { api.vouchers.mailTexts().then(setTexty).catch((e: any) => toast(e.message, 'error')); }, [toast]);

  const uloz = async () => {
    if (!texty) return;
    setBusy(true);
    try {
      setTexty(await api.vouchers.saveMailTexts(texty));
      toast('Text e-mailu s poukazem je uložený.');
      onBack();
    } catch (e: any) {
      toast(e.message, 'error');
    } finally {
      setBusy(false);
    }
  };

  const t = texty?.[jazyk];
  const zmen = (pole: 'predmet' | 'text', v: string) => setTexty(x => x ? { ...x, [jazyk]: { ...x[jazyk], [pole]: v } } : x);

  return (
    <>
      <div className="modal-body" style={{ display: 'grid', gap: 10 }}>
        <p className="desc" style={{ margin: 0 }}>
          Připraví se do e-mailu, když u objednávky s dárkovým poukazem klikneš na „Připravit e-mail s poukazem“.
          Doplní se: <code>{'{jmeno}'}</code> <code>{'{krestni}'}</code> <code>{'{jmeno_carka}'}</code> <code>{'{cislo}'}</code>{' '}
          <code>{'{hodnota}'}</code> <code>{'{kody}'}</code> <code>{'{platnost}'}</code>.
        </p>
        <div className="lang-switch" style={{ alignSelf: 'flex-start' }}>
          {JAZYKY.map(j => (
            <button key={j.id} className={`lang-btn ${jazyk === j.id ? 'active' : ''}`} onClick={() => setJazyk(j.id)}>{j.label}</button>
          ))}
        </div>
        {t ? (
          <>
            <div className="field">
              <label>Předmět</label>
              <input value={t.predmet} onChange={e => zmen('predmet', e.target.value)} />
            </div>
            <div className="field">
              <label>Text</label>
              <textarea rows={9} value={t.text} onChange={e => zmen('text', e.target.value)} />
            </div>
          </>
        ) : <span className="spinner-inline" />}
      </div>
      <div className="modal-foot">
        <button className="btn ghost" onClick={onBack} disabled={busy}>Zpět</button>
        <span style={{ flex: 1 }} />
        <button className="btn primary" onClick={() => void uloz()} disabled={busy || !texty}>
          {busy ? <span className="spin" /> : <Icon name="check" size={13} />} Uložit
        </button>
      </div>
    </>
  );
}

/** Samostatné okno s editorem (z pruhu u objednávky) */
export default function TextyPoukazuOkno({ onClose }: { onClose: () => void }) {
  return (
    <div className="overlay" onMouseDown={e => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="modal" style={{ width: 'min(620px, 94vw)' }}>
        <div className="modal-head">
          <span className="modal-title"><Icon name="mail" size={15} /> Text e-mailu s poukazem</span>
          <button className="icon-btn" onClick={onClose}><Icon name="x" size={16} /></button>
        </div>
        <TextyPoukazuEditor onBack={onClose} />
      </div>
    </div>
  );
}
