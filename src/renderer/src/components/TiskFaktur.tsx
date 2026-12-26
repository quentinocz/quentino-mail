import { useEffect, useState } from 'react';
import type { InvoiceSetup, TiskTiskarna } from '@shared/types';
import { api } from '../api';
import Icon from './Icon';

/**
 * Tisk faktur — vlastní nastavení, nezávislé na tiskárně štítků.
 *
 * Patrik (26. 12.): „Faktury by mohly mít samostatné nastavení s přímým
 * tiskem na tiskárnu (možnost zvolit jinou než pro štítky)". Štítky jedou
 * na termotiskárnu nebo arch, faktury na běžnou A4 tiskárnu — každé má
 * svoji volbu.
 */
const VYSTUP: { id: InvoiceSetup['vystup']; nazev: string; popis: string; ikona: string }[] = [
  { id: 'tiskarna', nazev: 'Rovnou na tiskárnu', popis: 'Bez dialogu — faktury vyjedou z vybrané tiskárny', ikona: 'printer' },
  { id: 'pdf', nazev: 'Uložit jako PDF', popis: 'Zeptá se, kam soubor uložit; tisk pak z prohlížeče PDF', ikona: 'download' }
];

export default function TiskFaktur({ onClose, toast }: {
  onClose: () => void;
  toast: (text: string, kind?: any) => void;
}) {
  const [n, setN] = useState<InvoiceSetup | null>(null);
  const [tiskarny, setTiskarny] = useState<TiskTiskarna[]>([]);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    Promise.all([api.invoices.setup(), api.tisk.tiskarny().catch(() => [] as TiskTiskarna[])])
      .then(([a, b]) => { setN(a); setTiskarny(b); })
      .catch(e => toast(e.message, 'error'));
  }, [toast]);

  const uloz = async (patch: Partial<InvoiceSetup>) => {
    if (!n) return;
    setN({ ...n, ...patch });
    try {
      const ulozene = await api.invoices.saveSetup(patch);
      if (ulozene) setN(ulozene);
    } catch (e: any) { toast(e.message, 'error'); }
  };

  if (!n) return null;
  /* Štítková tiskárna se pro faktury nehodí — v seznamu až na konci a označená */
  const a4 = [...tiskarny].sort((a, b) => Number(a.stitkova) - Number(b.stitkova));
  const vystup = n.vystup;

  return (
    <div className="overlay" onMouseDown={e => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="modal tk-modal tf-modal" role="dialog" aria-label="Tisk faktur">
        <div className="modal-head">
          <span className="modal-title"><Icon name="fileText" size={15} /> Tisk faktur</span>
          <span style={{ flex: 1 }} />
          <button className="icon-btn" onClick={onClose} aria-label="Zavřít"><Icon name="x" size={16} /></button>
        </div>
        <div className="modal-body">
          <p className="desc">Kam jdou faktury z tlačítka v Balení. Nezávisle na štítcích — štítky mají vlastní tiskárnu
            (ozubené kolečko → Tiskárna štítků).</p>
          <div className="tk-rezimy tf-vystup">
            {VYSTUP.map(r => (
              <button key={r.id} className={`tk-rezim ${vystup === r.id ? 'on' : ''}`}
                onClick={() => {
                  if (r.id === 'tiskarna' && !n.tiskarna && !a4.length) {
                    toast('Systém žádnou tiskárnu nezná — přidej ji v nastavení systému (Tiskárny) a otevři tohle okno znovu.', 'error');
                    return;
                  }
                  /* Bez vybrané tiskárny se nabídne výchozí běžná (ne štítková) */
                  void uloz(r.id === 'tiskarna' && !n.tiskarna
                    ? { vystup: r.id, tiskarna: (a4.find(t => t.vychozi && !t.stitkova) ?? a4.find(t => !t.stitkova) ?? a4[0]).nazev }
                    : { vystup: r.id });
                }}>
                <Icon name={r.ikona} size={16} />
                <b>{r.nazev}</b>
                <span>{r.popis}</span>
              </button>
            ))}
          </div>

          {vystup === 'tiskarna' && (
            <div className="tk-blok">
              <label className="field">
                <span>Tiskárna faktur</span>
                <select value={n.tiskarna} onChange={e => void uloz({ tiskarna: e.target.value })} aria-label="Tiskárna faktur">
                  {!n.tiskarna && <option value="">Vyber…</option>}
                  {a4.map(t => <option key={t.nazev} value={t.nazev}>{t.popis}{t.stitkova ? ' — štítková, na faktury se nehodí' : ''}{t.vychozi ? ' (výchozí)' : ''}</option>)}
                </select>
              </label>
              {tiskarny.find(t => t.nazev === n.tiskarna)?.stitkova && (
                <p className="desc tf-pozor">Tohle je tiskárna štítků — faktury (A4) na ní vyjedou zmenšené na štítek. Vyber běžnou tiskárnu.</p>
              )}
              <div className="tk-radek">
                <label className="field tf-kopie">
                  <span>Kopie</span>
                  <input type="number" min={1} max={9} value={n.kopie} onChange={e => void uloz({ kopie: Math.min(9, Math.max(1, Number(e.target.value) || 1)) })} />
                </label>
                <label className="check-row">
                  <input type="checkbox" checked={n.oboustranne} onChange={e => void uloz({ oboustranne: e.target.checked })} />
                  oboustranně (umí-li to tiskárna)
                </label>
              </div>
              <label className="check-row">
                <input type="checkbox" checked={n.ulozitKopii} onChange={e => void uloz({ ulozitKopii: e.target.checked })} />
                PDF s vytištěnými fakturami uložit i do Stažených (pro jistotu)
              </label>
              <div className="tk-radek">
                <button className="btn ghost" disabled={busy || !n.tiskarna} onClick={async () => {
                  setBusy(true);
                  try {
                    const r = await api.invoices.zkusebni();
                    toast(r.vytisknuto ? 'Zkušební stránka jde na tiskárnu — rámeček má být vidět celý.' : r.poznamka);
                  } catch (e: any) { toast(e.message, 'error'); } finally { setBusy(false); }
                }}>
                  {busy ? <span className="spinner-inline" /> : <Icon name="printer" size={13} />} Vytisknout zkušební stránku
                </button>
                {/Win/i.test(navigator.platform) && (
                  <span className="desc">Na Windows se PDF otevře k tisku — tichý tisk PDF tam bez dalšího programu nejde.</span>
                )}
              </div>
            </div>
          )}

          {vystup === 'pdf' && (
            <label className="check-row">
              <input type="checkbox" checked={n.openAfter} onChange={e => void uloz({ openAfter: e.target.checked })} />
              uložené PDF hned otevřít
            </label>
          )}
        </div>
      </div>
    </div>
  );
}
