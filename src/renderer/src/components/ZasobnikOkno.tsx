import type { ZasobnikPolozka } from '@shared/types';
import Icon from './Icon';

/**
 * Zásobník štítků — odložené štítky čekají na společný tisk.
 *
 * Patrik (23. 12.): „přidej možnost štítky postupně načítat do zásobníku
 * a pak vytisknout najednou, případně tisk ihned". Štítky se sem dostanou
 * tlačítkem u objednávky, výběrem objednávek, nebo samy po podání (když
 * je v Tiskárně nastavené „Stažené štítky: do zásobníku").
 */
const DOPRAVCE: Record<string, string> = { zasilkovna: 'Zásilkovna', ppl: 'PPL', balikovna: 'Balíkovna' };

const kdy = (iso: string) => iso ? new Date(iso).toLocaleString('cs-CZ', { day: 'numeric', month: 'numeric', hour: '2-digit', minute: '2-digit' }) : '';

export default function ZasobnikOkno({ polozky, vybrane, busy, onOdeber, onVyprazdni, onTiskni, onPridatVybrane, onTisknoutVybrane, onClose }: {
  polozky: ZasobnikPolozka[];
  /** Vybrané objednávky v seznamu (zaškrtnuté) */
  vybrane: string[];
  busy: boolean;
  onOdeber: (code: string) => void;
  onVyprazdni: () => void;
  onTiskni: () => void;
  onPridatVybrane: () => void;
  onTisknoutVybrane: () => void;
  onClose: () => void;
}) {
  const podleDopravce = polozky.reduce<Record<string, number>>((a, p) => { a[p.dopravce] = (a[p.dopravce] ?? 0) + 1; return a; }, {});
  return (
    <div className="overlay" onMouseDown={e => { if (e.target === e.currentTarget && !busy) onClose(); }}>
      <div className="modal zs-modal" role="dialog" aria-label="Zásobník štítků">
        <div className="modal-head">
          <span className="modal-title"><Icon name="layers" size={15} /> Zásobník štítků{polozky.length ? ` (${polozky.length})` : ''}</span>
          <span style={{ flex: 1 }} />
          <button className="icon-btn" onClick={onClose} aria-label="Zavřít"><Icon name="x" size={16} /></button>
        </div>
        <div className="modal-body">
          <div className="zs-vybrane">
            <span>{vybrane.length
              ? <>Vybráno <b>{vybrane.length}</b> {vybrane.length === 1 ? 'objednávka' : vybrane.length < 5 ? 'objednávky' : 'objednávek'} — i už podané:</>
              : 'Zaškrtni objednávky v seznamu — jejich štítky se stáhnou i u už podaných zásilek.'}</span>
            <span style={{ flex: 1 }} />
            <button className="btn ghost" disabled={busy || !vybrane.length} onClick={onPridatVybrane}
              data-tip="Stáhne štítky vybraných objednávek a odloží je sem">
              <Icon name="plus" size={12} /> Do zásobníku
            </button>
            <button className="btn ghost" disabled={busy || !vybrane.length} onClick={onTisknoutVybrane}
              data-tip="Stáhne štítky vybraných objednávek a hned je vytiskne">
              <Icon name="printer" size={12} /> Vytisknout hned
            </button>
          </div>

          {polozky.length === 0
            ? <p className="desc zs-prazdny">Zásobník je prázdný. Štítky sem přidáš tlačítkem u objednávky, výběrem nahoře,
              nebo samy po podání — v Tiskárně nastav „Stažené štítky: do zásobníku".</p>
            : (
              <div className="zs-seznam">
                {polozky.map(p => (
                  <div key={p.code} className="zs-polozka">
                    <span className={`zs-dopravce ${p.dopravce}`}>{DOPRAVCE[p.dopravce] ?? p.dopravce}</span>
                    <b>{p.code}</b>
                    <span className="zs-jmeno">{p.jmeno}{p.cislo ? ` · ${p.cislo}` : ''}</span>
                    <span className="zs-kdy">{kdy(p.pridano)}</span>
                    <button className="icon-btn ar-del" onClick={() => onOdeber(p.code)} aria-label={`Odebrat ${p.code} ze zásobníku`}
                      data-tip="Odebrat ze zásobníku (štítek zůstane u objednávky)"><Icon name="x" size={13} /></button>
                  </div>
                ))}
              </div>
            )}

          <div className="zs-akce">
            <span className="desc">{Object.entries(podleDopravce).map(([d, n]) => `${DOPRAVCE[d] ?? d} ${n}`).join(' · ')}</span>
            <span style={{ flex: 1 }} />
            <button className="btn ghost" disabled={busy || !polozky.length} onClick={onVyprazdni}>Vyprázdnit</button>
            <button className="btn primary" disabled={busy || !polozky.length} onClick={onTiskni}>
              {busy ? <span className="spinner-inline" /> : <Icon name="printer" size={14} />} Vytisknout vše{polozky.length ? ` (${polozky.length})` : ''}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
