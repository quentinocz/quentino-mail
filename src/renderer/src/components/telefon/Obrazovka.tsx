import { ReactNode, useCallback, useState } from 'react';
import Icon from '../Icon';
import { useToast } from '../../toast';

/** Společný rám nástrojů psaných jen pro telefon: hlavička, obsah, zavření. */
export default function Obrazovka({ nazev, onClose, akce, children }: {
  nazev: string; onClose: () => void; akce?: ReactNode; children: ReactNode;
}) {
  return (
    <div className="overlay">
      <div className="modal tn-okno" role="dialog" aria-label={nazev}>
        <div className="modal-head">
          <span className="modal-title">{nazev}</span>
          <span style={{ flex: 1 }} />
          {akce}
          <button className="icon-btn" onClick={onClose} aria-label="Zavřít"><Icon name="x" size={18} /></button>
        </div>
        <div className="modal-body tn-telo">{children}</div>
      </div>
    </div>
  );
}

/** Spustí práci, drží její název (kvůli tlačítkům) a chybu řekne v hlášce. */
export function usePrace() {
  const toast = useToast();
  const [busy, setBusy] = useState('');
  const run = useCallback(async (co: string, fn: () => Promise<void>) => {
    setBusy(co);
    try { await fn(); } catch (e: any) { toast(String(e?.message ?? e), 'error'); } finally { setBusy(''); }
  }, [toast]);
  return { busy, run, toast };
}

export const Nacitam = ({ text }: { text: string }) => <p className="desc"><span className="spinner-inline" /> {text}</p>;
