import { useEffect, useRef, useState } from 'react';
import type { StitkyNastaveni } from '@shared/types';
import type { StitekFormat } from '@shared/stitkyProduktu';
import { FORMATY, PRAZDNY_OBSAH, normalizujFormat, rozvrhni } from '@shared/stitkyProduktu';
import { api } from '../../api';
import Icon from '../Icon';
import { kresliStitek, merkaPlatno } from '../../stitky/kresli';

/** Ukázkový obsah pro náhled formátu */
const UKAZKA = { ...PRAZDNY_OBSAH, nazev: 'Hedvábná kravata modrá', velikost: '150 cm', material: ['100 % hedvábí'],
  pece: ['prani-rucni', 'beleni-ne', 'buben-ne', 'zehleni-1', 'cisteni-p'], vyrobeno: 'Vyrobeno v Česku' };

/** Malý náhled formátu s ukázkovým štítkem (automatické rozložení) */
export function UkazkaFormatu({ f, logo, sirka = 150 }: { f: StitekFormat; logo: { img: HTMLImageElement; pomer: number } | null; sirka?: number }) {
  const c = useRef<HTMLCanvasElement>(null);
  const meritko = Math.min(sirka / f.sirka, 120 / f.vyska);
  useEffect(() => {
    if (!c.current) return;
    const dpr = window.devicePixelRatio || 1;
    c.current.width = Math.round(f.sirka * meritko * dpr);
    c.current.height = Math.round(f.vyska * meritko * dpr);
    const roz = rozvrhni(f, { obsah: UKAZKA, kod: 'KRAV-150', logoPomer: logo?.pomer ?? 0, merka: merkaPlatno });
    const ctx = c.current.getContext('2d');
    if (ctx) kresliStitek(ctx, f, roz, meritko * dpr, { logo: logo?.img ?? null, qrText: 'https://www.quentino.cz/ukazka#v=KRAV-150' }, { nahled: true });
  }, [f, logo, meritko]);
  return <canvas ref={c} className={`sp-platno mini ${f.tvar === 'kruh' ? 'kruh' : ''}`} style={{ width: f.sirka * meritko, height: f.vyska * meritko }} />;
}

/**
 * Nastavení štítků: seznamy materiálů a „Vyrobeno v" (stejné znění všude),
 * co je v QR kódu, logo a vlastní rozměry štítků.
 */
export default function NastaveniTab({ nastaveni, onUloz, formaty, onFormaty, logo, onLogo, toast }: {
  nastaveni: StitkyNastaveni;
  onUloz: (patch: Partial<StitkyNastaveni>) => void;
  formaty: StitekFormat[];
  onFormaty: (f: StitekFormat[]) => void;
  logo: { img: HTMLImageElement; pomer: number; cesta: string } | null;
  onLogo: (l: { data: string; pomer: number; cesta: string } | null) => void;
  toast: (text: string, kind?: any) => void;
}) {
  const [novy, setNovy] = useState<{ materialy: string; zeme: string }>({ materialy: '', zeme: '' });
  const [formular, setFormular] = useState<Partial<StitekFormat> | null>(null);

  const seznam = (druh: 'materialy' | 'zeme', nadpis: string, popis: string, placeholder: string) => {
    const polozky = nastaveni[druh];
    const pridat = () => {
      const t = novy[druh].trim();
      if (!t || polozky.includes(t)) return;
      onUloz({ [druh]: [...polozky, t] } as Partial<StitkyNastaveni>);
      setNovy(n => ({ ...n, [druh]: '' }));
    };
    return (
      <section className="sp-nast-sekce">
        <h4>{nadpis}</h4>
        <p className="desc">{popis}</p>
        <div className="sp-nast-seznam">
          {polozky.map((m, i) => (
            <div key={m} className="sp-nast-polozka">
              <span>{m}</span>
              <span className="sp-flex" />
              <button className="icon-btn" disabled={i === 0} aria-label="Výš" onClick={() => {
                const x = [...polozky]; [x[i - 1], x[i]] = [x[i], x[i - 1]]; onUloz({ [druh]: x } as Partial<StitkyNastaveni>);
              }}><Icon name="chevUp" size={12} /></button>
              <button className="icon-btn" aria-label={`Odebrat ${m}`} onClick={() => onUloz({ [druh]: polozky.filter(x => x !== m) } as Partial<StitkyNastaveni>)}>
                <Icon name="x" size={12} />
              </button>
            </div>
          ))}
          <div className="sp-nast-polozka novy">
            <input value={novy[druh]} placeholder={placeholder} onChange={e => setNovy(n => ({ ...n, [druh]: e.target.value }))}
              onKeyDown={e => { if (e.key === 'Enter') pridat(); }} aria-label={`Nová položka: ${nadpis}`} />
            <button className="btn ghost" disabled={!novy[druh].trim()} onClick={pridat}><Icon name="plus" size={12} /> Přidat</button>
          </div>
        </div>
      </section>
    );
  };

  const vlastni = formaty.filter(f => f.vlastni);
  const nahledFormulare = formular ? normalizujFormat(formular) : null;

  return (
    <div className="sp-nastaveni">
      <div className="sp-nast-sloupec">
        {seznam('materialy', 'Materiály', 'Na štítku přesně v tomhle znění — ať je „100 % hedvábí" všude stejně.', 'např. 80 % vlna, 20 % kašmír')}
        {seznam('zeme', 'Vyrobeno v', 'Hotové věty, jak budou na štítku (česky i jinak).', 'např. Vyrobeno v Itálii')}
      </div>
      <div className="sp-nast-sloupec">
        <section className="sp-nast-sekce">
          <h4>QR kód na štítku</h4>
          <label className="check-row"><input type="radio" name="qr" checked={nastaveni.qr === 'odkaz'} onChange={() => onUloz({ qr: 'odkaz' })} />
            Odkaz na produkt v e-shopu <span className="desc">— zákazník si ho otevře v telefonu; čtečka v aplikaci z něj pozná i variantu</span></label>
          <label className="check-row"><input type="radio" name="qr" checked={nastaveni.qr === 'kod'} onChange={() => onUloz({ qr: 'kod' })} />
            Jen kód varianty <span className="desc">— menší a hustší QR, jen pro sklad</span></label>
        </section>
        <section className="sp-nast-sekce">
          <h4>Logo</h4>
          <div className="sp-nast-logo">
            {logo ? <img src={logo.img.src} alt="Logo e-shopu" /> : <span className="desc">Logo zatím není — vyber soubor (PNG, SVG).</span>}
            <div className="sp-nast-logo-akce">
              <button className="btn ghost" onClick={async () => {
                try { const l = await api.stitky2.vybratLogo(); if (l) { onLogo(l); toast('Logo pro štítky nastavené.'); } } catch (e: any) { toast(e.message, 'error'); }
              }}><Icon name="image" size={13} /> Vybrat logo…</button>
              {nastaveni.logoCesta && (
                <button className="sp-odkaz" onClick={async () => { onUloz({ logoCesta: '' }); onLogo(await api.stitky2.logo()); }}>použít logo z poukazů / podpisu</button>
              )}
              <span className="desc">Na termotiskárnu jde logo černobíle; nejlépe vypadá tmavé logo na průhledném pozadí.</span>
            </div>
          </div>
        </section>
        <section className="sp-nast-sekce">
          <h4>Rozměry štítků</h4>
          <p className="desc">Vestavěné rozměry a vlastní. Prvky se na každém rozměru rozloží samy — co se nevejde, aplikace řekne.</p>
          <div className="sp-formaty">
            {[...FORMATY, ...vlastni].map(f => (
              <div key={f.id} className="sp-format-karta">
                <UkazkaFormatu f={f} logo={logo} sirka={110} />
                <div className="sp-format-popis">
                  <b>{f.nazev}</b>
                  <span className="desc">{f.druh === 'termo' ? 'termotiskárna' : `arch A4, ${f.a4!.sloupcu} × ${f.a4!.radku}`}{f.popis ? ` · ${f.popis}` : ''}</span>
                  {f.vlastni && (
                    <span className="sp-format-akce">
                      <button className="sp-odkaz" onClick={() => setFormular(f)}>upravit</button>
                      <button className="sp-odkaz" onClick={async () => {
                        if (!window.confirm(`Smazat rozměr „${f.nazev}"?`)) return;
                        onFormaty(await api.stitky2.smazFormat(f.id));
                      }}>smazat</button>
                    </span>
                  )}
                </div>
              </div>
            ))}
          </div>
          {!formular ? (
            <button className="btn ghost" onClick={() => setFormular({ druh: 'termo', sirka: 60, vyska: 40, tvar: 'obdelnik' })}>
              <Icon name="plus" size={13} /> Vlastní rozměr
            </button>
          ) : (
            <div className="sp-format-formular">
              <div className="sp-dvojice">
                <label className="field"><span>Název</span>
                  <input value={formular.nazev ?? ''} placeholder="např. Visačka 60 × 40" onChange={e => setFormular(f => ({ ...f, nazev: e.target.value }))} /></label>
                <label className="field"><span>Kam se tiskne</span>
                  <select value={formular.druh} onChange={e => setFormular(f => ({ ...f, druh: e.target.value as 'termo' | 'a4' }))}>
                    <option value="termo">Termotiskárna (role)</option>
                    <option value="a4">Arch A4</option>
                  </select></label>
              </div>
              <div className="sp-ctverice">
                <label className="field"><span>Šířka (mm)</span><input type="number" step="0.1" value={formular.sirka ?? ''} onChange={e => setFormular(f => ({ ...f, sirka: Number(e.target.value) }))} /></label>
                <label className="field"><span>Výška (mm)</span><input type="number" step="0.1" value={formular.vyska ?? ''} onChange={e => setFormular(f => ({ ...f, vyska: Number(e.target.value) }))} /></label>
                <label className="field"><span>Tvar</span>
                  <select value={formular.tvar} onChange={e => setFormular(f => ({ ...f, tvar: e.target.value as 'obdelnik' | 'kruh' }))}>
                    <option value="obdelnik">obdélník</option><option value="kruh">kruh</option>
                  </select></label>
              </div>
              {formular.druh === 'a4' && (
                <div className="sp-ctverice">
                  <label className="field"><span>Sloupců</span><input type="number" min={1} value={formular.a4?.sloupcu ?? ''} placeholder="auto"
                    onChange={e => setFormular(f => ({ ...f, a4: { ...(f?.a4 ?? {} as any), sloupcu: Number(e.target.value) } }))} /></label>
                  <label className="field"><span>Řádků</span><input type="number" min={1} value={formular.a4?.radku ?? ''} placeholder="auto"
                    onChange={e => setFormular(f => ({ ...f, a4: { ...(f?.a4 ?? {} as any), radku: Number(e.target.value) } }))} /></label>
                  <label className="field"><span>Okraj vlevo / nahoře</span>
                    <span className="sp-dvoje-cislo">
                      <input type="number" step="0.1" value={formular.a4?.okrajX ?? ''} placeholder="na střed" onChange={e => setFormular(f => ({ ...f, a4: { ...(f?.a4 ?? {} as any), okrajX: e.target.value === '' ? undefined : Number(e.target.value) } }))} />
                      <input type="number" step="0.1" value={formular.a4?.okrajY ?? ''} placeholder="na střed" onChange={e => setFormular(f => ({ ...f, a4: { ...(f?.a4 ?? {} as any), okrajY: e.target.value === '' ? undefined : Number(e.target.value) } }))} />
                    </span></label>
                  <label className="field"><span>Mezera vodorovně / svisle</span>
                    <span className="sp-dvoje-cislo">
                      <input type="number" step="0.1" value={formular.a4?.mezeraX ?? ''} placeholder="0" onChange={e => setFormular(f => ({ ...f, a4: { ...(f?.a4 ?? {} as any), mezeraX: Number(e.target.value) } }))} />
                      <input type="number" step="0.1" value={formular.a4?.mezeraY ?? ''} placeholder="0" onChange={e => setFormular(f => ({ ...f, a4: { ...(f?.a4 ?? {} as any), mezeraY: Number(e.target.value) } }))} />
                    </span></label>
                </div>
              )}
              {nahledFormulare && (
                <div className="sp-format-nahled">
                  <UkazkaFormatu f={nahledFormulare} logo={logo} sirka={180} />
                  <span className="desc">{nahledFormulare.nazev}{nahledFormulare.a4 ? ` · ${nahledFormulare.a4.sloupcu} × ${nahledFormulare.a4.radku} na A4, okraj ${nahledFormulare.a4.okrajX.toFixed(1)} / ${nahledFormulare.a4.okrajY.toFixed(1)} mm` : ''}</span>
                </div>
              )}
              <div className="sp-obsah-ulozit">
                <button className="btn primary" onClick={async () => {
                  try { onFormaty(await api.stitky2.ulozFormat(formular)); setFormular(null); toast('Rozměr uložený.'); } catch (e: any) { toast(e.message, 'error'); }
                }}>Uložit rozměr</button>
                <button className="btn ghost" onClick={() => setFormular(null)}>Zrušit</button>
              </div>
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
