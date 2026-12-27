import { useState } from 'react';
import type { StitekObsah } from '@shared/stitkyProduktu';
import { PECE, SKUPINY_PECE, peceId, peceSvg } from '@shared/stitkyProduktu';
import Icon from '../Icon';

/**
 * Obsah štítku produktu — pole v pořadí, v jakém je člověk vyplňuje:
 * co to je (název, velikost), z čeho (materiál), jak o to pečovat
 * (prací symboly), odkud (Vyrobeno v), něco navíc (text) a co přidat
 * automaticky (logo, QR, kód).
 *
 * Materiál a „Vyrobeno v" se vybírají ze seznamu v Nastavení — ať je na
 * všech štítcích stejné znění („100 % hedvábí", ne jednou „hedvábí 100%").
 * Nová možnost se dá přidat rovnou odsud a uloží se do seznamu.
 */
export default function ObsahEditor({ obsah, onChange, materialy, zeme, onNovaMoznost, puvodniVelikost, puvodniNazev }: {
  obsah: StitekObsah;
  onChange: (patch: Partial<StitekObsah>) => void;
  materialy: string[];
  zeme: string[];
  onNovaMoznost: (druh: 'materialy' | 'zeme', text: string) => void;
  /** Z varianty / produktu — pro „vrátit" u ručně přepsaného */
  puvodniVelikost?: string;
  puvodniNazev?: string;
}) {
  const [novyMaterial, setNovyMaterial] = useState('');
  const [novaZeme, setNovaZeme] = useState('');
  const zvolenePece = new Set(obsah.pece);

  const prepniPeci = (id: string) => {
    const sym = peceId(id);
    if (!sym) return;
    /* Z každé skupiny jeden symbol; klik na zvolený ho zruší */
    const bezSkupiny = obsah.pece.filter(x => peceId(x)?.skupina !== sym.skupina);
    onChange({ pece: zvolenePece.has(id) ? bezSkupiny : [...bezSkupiny, id] });
  };
  const prepniMaterial = (m: string) => onChange({
    material: obsah.material.includes(m) ? obsah.material.filter(x => x !== m) : [...obsah.material, m]
  });
  const pridatMaterial = () => {
    const t = novyMaterial.trim();
    if (!t) return;
    onNovaMoznost('materialy', t);
    if (!obsah.material.includes(t)) onChange({ material: [...obsah.material, t] });
    setNovyMaterial('');
  };
  const pridatZemi = () => {
    const t = novaZeme.trim();
    if (!t) return;
    onNovaMoznost('zeme', t);
    onChange({ vyrobeno: t });
    setNovaZeme('');
  };

  return (
    <div className="sp-editor">
      <div className="sp-dvojice">
        <label className="field sp-pole-nazev">
          <span>
            Název na štítku
            <label className="sp-prepinac" data-tip="Ukázat název na štítku">
              <input type="checkbox" checked={obsah.zobrazNazev} onChange={e => onChange({ zobrazNazev: e.target.checked })} /> zobrazit
            </label>
          </span>
          <input value={obsah.nazev} disabled={!obsah.zobrazNazev} maxLength={120}
            onChange={e => onChange({ nazev: e.target.value })} placeholder="Název produktu" />
          {puvodniNazev && obsah.nazev !== puvodniNazev && obsah.zobrazNazev && (
            <button className="sp-odkaz" onClick={() => onChange({ nazev: puvodniNazev })}>vrátit název z e-shopu</button>
          )}
        </label>
        <label className="field sp-pole-velikost">
          <span>Velikost / varianta</span>
          <input value={obsah.velikost} maxLength={40} onChange={e => onChange({ velikost: e.target.value })} placeholder="např. 150 cm, M" />
          {puvodniVelikost !== undefined && obsah.velikost !== puvodniVelikost && (
            <button className="sp-odkaz" onClick={() => onChange({ velikost: puvodniVelikost })}>
              {puvodniVelikost ? `podle varianty: ${puvodniVelikost}` : 'bez velikosti'}
            </button>
          )}
        </label>
      </div>

      <section className="sp-sekce">
        <div className="sp-sekce-hlava"><b>Materiál</b><span className="desc">vyber jeden nebo víc — znění je ze seznamu, ať je všude stejné</span></div>
        <div className="sp-cipy">
          {materialy.map(m => (
            <button key={m} type="button" className={`sp-cip ${obsah.material.includes(m) ? 'on' : ''}`} aria-pressed={obsah.material.includes(m)}
              onClick={() => prepniMaterial(m)}>
              {obsah.material.includes(m) && <Icon name="check" size={11} />} {m}
            </button>
          ))}
          {obsah.material.filter(m => !materialy.includes(m)).map(m => (
            <button key={m} type="button" className="sp-cip on" onClick={() => prepniMaterial(m)}><Icon name="check" size={11} /> {m}</button>
          ))}
          <span className="sp-novy">
            <input value={novyMaterial} onChange={e => setNovyMaterial(e.target.value)} placeholder="+ jiný materiál"
              onKeyDown={e => { if (e.key === 'Enter') pridatMaterial(); }} aria-label="Nový materiál" />
            {novyMaterial.trim() && <button className="sp-odkaz" onClick={pridatMaterial}>přidat</button>}
          </span>
        </div>
      </section>

      <section className="sp-sekce">
        <div className="sp-sekce-hlava"><b>Praní a péče</b><span className="desc">na štítku jen symboly; z každé skupiny jeden, klikem na zvolený se zruší</span></div>
        <div className="sp-pece">
          {SKUPINY_PECE.map(sk => {
            const zvoleny = PECE.find(p => p.skupina === sk.id && zvolenePece.has(p.id));
            return (
              <div key={sk.id} className="sp-pece-skupina">
                <div className="sp-pece-nazev">{sk.nazev}{zvoleny && <span className="desc"> — {zvoleny.popis}</span>}</div>
                <div className="sp-pece-volby">
                  {PECE.filter(p => p.skupina === sk.id).map(p => (
                    <button key={p.id} type="button" className={`sp-symbol ${zvolenePece.has(p.id) ? 'on' : ''}`} aria-pressed={zvolenePece.has(p.id)}
                      onClick={() => prepniPeci(p.id)} data-tip={`${p.nazev} — ${p.popis}`} aria-label={p.nazev}>
                      <span className="sp-symbol-obr" dangerouslySetInnerHTML={{ __html: peceSvg(p.id, 1.7) }} />
                      <span className="sp-symbol-text">{p.nazev}</span>
                    </button>
                  ))}
                </div>
              </div>
            );
          })}
        </div>
      </section>

      <div className="sp-dvojice">
        <label className="field">
          <span>Vyrobeno v</span>
          <select value={zeme.includes(obsah.vyrobeno) || !obsah.vyrobeno ? obsah.vyrobeno : '__vlastni'} aria-label="Vyrobeno v"
            onChange={e => { if (e.target.value !== '__vlastni') onChange({ vyrobeno: e.target.value }); }}>
            <option value="">— neuvádět —</option>
            {zeme.map(z => <option key={z} value={z}>{z}</option>)}
            {obsah.vyrobeno && !zeme.includes(obsah.vyrobeno) && <option value="__vlastni">{obsah.vyrobeno}</option>}
          </select>
          <span className="sp-novy">
            <input value={novaZeme} onChange={e => setNovaZeme(e.target.value)} placeholder="+ jiná možnost (např. Vyrobeno v Itálii)"
              onKeyDown={e => { if (e.key === 'Enter') pridatZemi(); }} aria-label="Nová možnost Vyrobeno v" />
            {novaZeme.trim() && <button className="sp-odkaz" onClick={pridatZemi}>přidat</button>}
          </span>
        </label>
        <label className="field">
          <span>Vlastní text</span>
          <textarea rows={2} value={obsah.text} maxLength={400} onChange={e => onChange({ text: e.target.value })}
            placeholder="např. Ručně šito v Brně · Limitovaná edice" />
        </label>
      </div>

      <div className="sp-auto">
        <span className="desc">Na štítek automaticky:</span>
        <label className="check-row"><input type="checkbox" checked={obsah.logo} onChange={e => onChange({ logo: e.target.checked })} /> logo e-shopu</label>
        <label className="check-row"><input type="checkbox" checked={obsah.qr} onChange={e => onChange({ qr: e.target.checked })} /> QR kód produktu</label>
        <label className="check-row"><input type="checkbox" checked={obsah.kod} onChange={e => onChange({ kod: e.target.checked })} /> kód varianty</label>
      </div>
    </div>
  );
}
