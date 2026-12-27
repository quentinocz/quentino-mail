import { useEffect, useState } from 'react';
import type { StitekVolnyUlozeny, StitkyNastaveni } from '@shared/types';
import type { StitekFormat, VelikostKlic, VolnyObsah } from '@shared/stitkyProduktu';
import { rozvrhni } from '@shared/stitkyProduktu';
import { api } from '../../api';
import Icon from '../Icon';
import NahledTisk from './NahledTisk';
import RozlozeniPanel from './RozlozeniPanel';
import { merkaPlatno } from '../../stitky/kresli';

/**
 * Volné štítky — jen text a logo („Děkujeme", „Veselé Vánoce"). Uložené
 * vlevo (dají se použít znovu), uprostřed text, vpravo náhled a tisk.
 */
export default function VolneTab({ nastaveni, formaty, formatId, onFormat, logo, onA4Dalsi, toast }: {
  nastaveni: StitkyNastaveni;
  formaty: StitekFormat[];
  formatId: string;
  onFormat: (id: string) => void;
  logo: { img: HTMLImageElement; pomer: number } | null;
  onA4Dalsi: (formatId: string, dalsi: number) => void;
  toast: (text: string, kind?: any) => void;
}) {
  const [seznam, setSeznam] = useState<StitekVolnyUlozeny[]>([]);
  const [id, setId] = useState<string | null>(null);
  const [nazev, setNazev] = useState('');
  const [obsah, setObsah] = useState<VolnyObsah>({ text: '', podtext: '', logo: true });
  const [pocet, setPocet] = useState(10);
  const [zmeneno, setZmeneno] = useState(false);

  const nacti = () => api.stitky2.volne().then(s => {
    setSeznam(s);
    if (!id && s[0]) vyber(s[0]);
  }).catch(() => {});
  useEffect(() => { void nacti(); }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const vyber = (v: StitekVolnyUlozeny | null) => {
    setId(v?.id ?? null);
    setNazev(v?.nazev ?? '');
    setObsah(v?.obsah ?? { text: '', podtext: '', logo: true });
    if (v?.format && formaty.some(f => f.id === v.format)) onFormat(v.format);
    setZmeneno(!v);
  };
  const uloz = async (): Promise<string> => {
    const s = await api.stitky2.ulozVolny({ id: id ?? undefined, nazev, obsah, format: formatId });
    setId(s.id);
    setNazev(s.nazev);
    setZmeneno(false);
    setSeznam(await api.stitky2.volne());
    return s.id;
  };
  const zmen = (patch: Partial<VolnyObsah>) => { setObsah(o => ({ ...o, ...patch })); setZmeneno(true); };

  return (
    <div className="sp-produkty sp-volne">
      <section className="sp-seznam">
        <div className="sp-krok"><span>1</span> Volné štítky</div>
        <button className="btn ghost sp-novy-volny" onClick={() => vyber(null)}><Icon name="plus" size={13} /> Nový volný štítek</button>
        <div className="sp-polozky">
          {seznam.map(v => (
            <div key={v.id} role="button" tabIndex={0} className={`sp-polozka ${v.id === id ? 'on' : ''}`}
              onClick={() => vyber(v)} onKeyDown={e => { if (e.key === 'Enter') vyber(v); }}>
              <div className="sp-polozka-hlava">
                <span className="sp-polozka-nazev">{v.nazev}</span>
                <button className="icon-btn sp-odebrat" aria-label={`Smazat ${v.nazev}`} onClick={async e => {
                  e.stopPropagation();
                  if (!window.confirm(`Smazat volný štítek „${v.nazev}"?`)) return;
                  await api.stitky2.smazVolny(v.id).catch(() => {});
                  if (v.id === id) vyber(null);
                  setSeznam(await api.stitky2.volne());
                }}><Icon name="trash" size={12} /></button>
              </div>
              <div className="sp-polozka-radek">
                <span className="desc">{[v.obsah.text, v.obsah.podtext].filter(Boolean).join(' · ')}</span>
                <span className="sp-flex" />
                {v.tisku > 0 && <span className="desc">{v.tisku}× tištěno</span>}
              </div>
            </div>
          ))}
        </div>
      </section>

      <section className="sp-obsah">
        <div className="sp-krok"><span>2</span> Text štítku</div>
        <div className="sp-editor">
          <label className="field">
            <span>Název (jen pro tebe, v seznamu)</span>
            <input value={nazev} onChange={e => { setNazev(e.target.value); setZmeneno(true); }} placeholder="např. Děkujeme — Vánoce 2026" />
          </label>
          <label className="field">
            <span>Hlavní text</span>
            <textarea rows={2} value={obsah.text} maxLength={200} onChange={e => zmen({ text: e.target.value })} placeholder="Děkujeme" />
          </label>
          <label className="field">
            <span>Menší text pod ním</span>
            <textarea rows={2} value={obsah.podtext} maxLength={200} onChange={e => zmen({ podtext: e.target.value })} placeholder="že jste nakoupili u nás" />
          </label>
          <div className="sp-auto">
            <label className="check-row"><input type="checkbox" checked={obsah.logo} onChange={e => zmen({ logo: e.target.checked })} /> logo e-shopu</label>
            <span className="sp-flex" />
            <label className="field sp-pocet-volne">
              <span>Kolik kusů</span>
              <input type="number" min={1} max={999} value={pocet} onChange={e => setPocet(Math.max(1, Math.min(999, Math.round(Number(e.target.value) || 1))))} />
            </label>
          </div>
          <div className="sp-obsah-ulozit">
            <button className="btn ghost" disabled={!zmeneno || !obsah.text.trim()} onClick={() => void uloz().then(() => toast('Volný štítek uložený.')).catch(e => toast(e.message, 'error'))}>
              <Icon name="save" size={13} /> {id ? 'Uložit změny' : 'Uložit'}
            </button>
          </div>
        </div>
      </section>

      <section className="sp-tisk-sloupec">
        <div className="sp-krok"><span>3</span> Náhled a tisk</div>
        <NahledTisk formaty={formaty} formatId={formatId} onFormat={onFormat} aktivni={0} a4Start={nastaveni.a4Start} toast={toast}
          polozky={obsah.text.trim() || obsah.podtext.trim() ? [{
            klic: id ?? 'novy', nazev: nazev || obsah.text, pocet, volnyId: id ?? undefined, volny: true,
            zdroje: { logo: obsah.logo ? logo?.img ?? null : null },
            rozvrzeni: f => rozvrhni(f, { volny: obsah, logoPomer: obsah.logo && logo ? logo.pomer : 0, merka: merkaPlatno })
          }] : []}
          onPripravit={async () => {
            const sid = zmeneno || !id ? await uloz() : id;
            return { [id ?? 'novy']: sid };
          }}
          onHotovo={dalsi => { if (dalsi) onA4Dalsi(formatId, dalsi); void nacti(); }}
          uprava={(roz, f) => (obsah.text.trim() || obsah.podtext.trim()) && (
            <RozlozeniPanel volny rozlozeni={obsah.rozlozeni} onChange={rozlozeni => zmen({ rozlozeni })} roz={roz} kruh={f.tvar === 'kruh'}
              prvky={([['logo', obsah.logo && !!logo], ['text', !!obsah.text.trim()], ['podtext', !!obsah.podtext.trim()]] as [VelikostKlic, boolean][])
                .filter(([, ano]) => ano).map(([k]) => k)} />
          )} />
      </section>
    </div>
  );
}
