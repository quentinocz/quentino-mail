import { useEffect, useMemo, useState } from 'react';
import type { StitekUlozeny } from '@shared/types';
import { peceSvg } from '@shared/stitkyProduktu';
import { api } from '../../api';
import Icon from '../Icon';

const datum = (iso: string) => { const d = new Date(iso); return Number.isNaN(d.getTime()) ? '—' : d.toLocaleDateString('cs-CZ', { day: 'numeric', month: 'numeric', year: '2-digit' }); };

/**
 * Uložené štítky po produktech — co se kdy tisklo, s jakým obsahem.
 * „Tisknout" a „Upravit" je přenesou do Štítků produktů, „Smazat" je
 * odstraní (příště se k produktu nenabídnou).
 */
export default function UlozeneTab({ onPouzit, toast }: {
  /** Přenést štítek do seznamu k tisku (a otevřít ho) */
  onPouzit: (s: StitekUlozeny) => void;
  toast: (text: string, kind?: any) => void;
}) {
  const [hledat, setHledat] = useState('');
  const [seznam, setSeznam] = useState<StitekUlozeny[]>([]);
  const nacti = () => api.stitky2.ulozene({ hledat }).then(setSeznam).catch(() => {});
  useEffect(() => { const t = setTimeout(() => { void nacti(); }, 150); return () => clearTimeout(t); }, [hledat]); // eslint-disable-line react-hooks/exhaustive-deps

  const poProduktech = useMemo(() => {
    const m = new Map<string, StitekUlozeny[]>();
    for (const s of seznam) m.set(s.produkt, [...(m.get(s.produkt) ?? []), s]);
    return [...m.entries()];
  }, [seznam]);

  return (
    <div className="sp-ulozene">
      <div className="sp-ulozene-hlava">
        <div className="sp-hledat">
          <Icon name="search" size={14} />
          <input value={hledat} onChange={e => setHledat(e.target.value)} placeholder="Hledat podle produktu, kódu nebo názvu štítku…" aria-label="Hledat uložené štítky" />
        </div>
        <span className="desc">{seznam.length} uložených štítků · ukládají se samy při tisku</span>
      </div>
      {poProduktech.length === 0 && <div className="sp-prazdne">Zatím žádný uložený štítek. Vytiskni štítek v záložce Štítky produktů — uloží se k produktu sám.</div>}
      <div className="sp-ulozene-seznam">
        {poProduktech.map(([produkt, stitky]) => (
          <section key={produkt} className="sp-ulozene-produkt">
            <h4>{stitky[0].produktNazev || produkt} <span className="desc">{produkt}</span></h4>
            {stitky.map(s => (
              <div key={s.id} className="sp-ulozeny-radek">
                <div className="sp-ulozeny-info">
                  <div><b>{s.varianta ? s.varianta.replace(/^[^:]*:\s*/, '') : s.kod}</b> <span className="desc">· {s.nazev}</span></div>
                  <div className="sp-ulozeny-obsah">
                    {s.obsah.velikost && <span className="sp-znacka">{s.obsah.velikost}</span>}
                    {s.obsah.material.map(m => <span key={m} className="desc">{m}</span>)}
                    <span className="sp-ulozeny-pece">
                      {s.obsah.pece.map(id => <span key={id} className="sp-symbol-obr mini" dangerouslySetInnerHTML={{ __html: peceSvg(id, 1.8) }} />)}
                    </span>
                    {s.obsah.vyrobeno && <span className="desc">{s.obsah.vyrobeno}</span>}
                  </div>
                </div>
                <div className="sp-ulozeny-cas desc">
                  <span>upraveno {datum(s.upraveno)}</span>
                  <span>{s.tisku ? `${s.tisku}× tištěno · ${datum(s.pouzito)}` : 'zatím netištěno'}</span>
                </div>
                <div className="sp-ulozeny-akce">
                  <button className="btn ghost" onClick={() => onPouzit(s)} data-tip="Přidat do seznamu k tisku a otevřít v editoru"><Icon name="printer" size={12} /> Tisknout / upravit</button>
                  <button className="icon-btn" aria-label="Duplikovat" data-tip="Uložit kopii (třeba pro jinou edici)"
                    onClick={async () => {
                      await api.stitky2.uloz({ kod: s.kod, produkt: s.produkt, nazev: `${s.nazev} (kopie)`, obsah: s.obsah, format: s.format });
                      toast('Kopie uložená.');
                      void nacti();
                    }}><Icon name="copy" size={13} /></button>
                  <button className="icon-btn" aria-label="Smazat" data-tip="Smazat uložený štítek"
                    onClick={async () => {
                      if (!window.confirm(`Smazat štítek „${s.nazev}" u ${s.produktNazev || s.kod}?`)) return;
                      await api.stitky2.smaz(s.id);
                      toast('Štítek smazaný.');
                      void nacti();
                    }}><Icon name="trash" size={13} /></button>
                </div>
              </div>
            ))}
          </section>
        ))}
      </div>
    </div>
  );
}
