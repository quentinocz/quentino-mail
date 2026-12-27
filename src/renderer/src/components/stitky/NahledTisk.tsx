import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import type { Rozvrzeni, StitekFormat } from '@shared/stitkyProduktu';
import { policekNaArchu } from '@shared/stitkyProduktu';
import { api } from '../../api';
import Icon from '../Icon';
import { kresliStitek, pngStitku, type Zdroje } from '../../stitky/kresli';

/** Jedna položka k tisku: jak se rozvrhne, kolikrát, co se má po tisku označit */
export interface TiskPolozka {
  klic: string;
  nazev: string;
  pocet: number;
  rozvrzeni: (f: StitekFormat) => Rozvrzeni;
  zdroje: Zdroje;
  /** Uložený štítek produktu / volný štítek (po tisku se mu zapíše použití) */
  stitekId?: string;
  volnyId?: string;
  /** Volný štítek (jen text a logo) — použití se zapíše k volným */
  volny?: boolean;
}

const sklonuj = (n: number, a: string, b: string, c: string) => `${n} ${n === 1 ? a : n >= 2 && n <= 4 ? b : c}`;

/**
 * Náhled vybraného štítku ve skutečných proporcích, výběr formátu, arch
 * A4 (odkud je volný) a tisk. Stejný panel pro štítky produktů i volné.
 */
export default function NahledTisk({ formaty, formatId, onFormat, polozky, aktivni, a4Start, onPripravit, onHotovo, toast, uprava }: {
  formaty: StitekFormat[];
  formatId: string;
  onFormat: (id: string) => void;
  polozky: TiskPolozka[];
  /** Kterou položku ukázat v náhledu */
  aktivni: number;
  a4Start: Record<string, number>;
  /** Před tiskem (uložit štítky k produktům) — vrátí id uložených štítků podle klíče */
  onPripravit?: () => Promise<Record<string, string>>;
  onHotovo: (a4Dalsi?: number) => void;
  toast: (text: string, kind?: any) => void;
  /** Ruční úpravy rozložení pod náhledem (dostanou rozvržení, které je vidět) */
  uprava?: (roz: Rozvrzeni | null, f: StitekFormat) => ReactNode;
}) {
  const f = formaty.find(x => x.id === formatId) ?? formaty[0];
  const platno = useRef<HTMLCanvasElement>(null);
  const [busy, setBusy] = useState('');
  const [start, setStart] = useState(1);
  useEffect(() => { setStart(Math.max(1, a4Start[f.id] ?? 1)); }, [f.id, a4Start]);

  const celkem = polozky.reduce((n, p) => n + Math.max(0, p.pocet), 0);
  const p = polozky[Math.min(aktivni, polozky.length - 1)] ?? null;
  const roz = useMemo(() => (p ? p.rozvrzeni(f) : null), [p, f]);

  /* Náhled: štítek v boxu 300 × 260 px, ostře i na Retině */
  const box = { w: 300, h: 250 };
  const meritko = Math.min(box.w / f.sirka, box.h / f.vyska);
  useEffect(() => {
    const c = platno.current;
    if (!c || !roz || !p) return;
    const dpr = window.devicePixelRatio || 1;
    c.width = Math.round(f.sirka * meritko * dpr);
    c.height = Math.round(f.vyska * meritko * dpr);
    const ctx = c.getContext('2d');
    if (ctx) kresliStitek(ctx, f, roz, meritko * dpr, p.zdroje, { nahled: true });
  }, [roz, p, f, meritko]);

  const termo = formaty.filter(x => x.druh === 'termo');
  const a4 = formaty.filter(x => x.druh === 'a4');
  const naArch = policekNaArchu(f);

  const tiskni = async (jenPdf: boolean) => {
    if (!celkem) return;
    setBusy(jenPdf ? 'pdf' : 'tisk');
    try {
      const ids = onPripravit ? await onPripravit() : {};
      const kusy: { png: string; pocet: number }[] = [];
      const pouzite: Record<string, number> = {};
      const volne: Record<string, number> = {};
      for (const one of polozky) {
        if (one.pocet <= 0) continue;
        kusy.push({ png: pngStitku(f, one.rozvrzeni(f), one.zdroje), pocet: one.pocet });
        const sid = ids[one.klic] ?? (one.volny ? one.volnyId : one.stitekId);
        const kam = one.volny ? volne : pouzite;
        if (sid) kam[sid] = (kam[sid] ?? 0) + one.pocet;
      }
      const r = await api.stitky2.tiskni({ formatId: f.id, kusy, start: f.druh === 'a4' ? start : undefined, jenPdf, pouzite, volne,
        popis: `Štítky ${f.nazev} ${celkem}×` });
      toast(r.vytisknuto
        ? `Tisknu ${sklonuj(r.vytisknuto, 'štítek', 'štítky', 'štítků')}${r.listu ? ` (${sklonuj(r.listu, 'list', 'listy', 'listů')} A4)` : ''}.`
        : r.poznamka || 'Hotovo.');
      if (f.druh === 'a4') setStart(r.dalsi || 1);
      onHotovo(r.dalsi);
    } catch (e: any) { toast(e.message, 'error'); } finally { setBusy(''); }
  };

  return (
    <aside className="sp-nahled">
      <label className="field sp-format">
        <span>Formát štítku</span>
        <select value={f.id} onChange={e => onFormat(e.target.value)} aria-label="Formát štítku">
          <optgroup label="Termotiskárna (role)">
            {termo.map(x => <option key={x.id} value={x.id}>{x.nazev}{x.tvar === 'kruh' ? ' ◯' : ''}{x.vlastni ? ' — vlastní' : ''}</option>)}
          </optgroup>
          <optgroup label="Arch A4 (běžná tiskárna)">
            {a4.map(x => <option key={x.id} value={x.id}>{x.nazev}{x.popis ? ` · ${x.popis}` : ''}{x.vlastni ? ' — vlastní' : ''}</option>)}
          </optgroup>
        </select>
      </label>

      <div className="sp-platno-box" style={{ height: box.h + 24 }}>
        {p && roz ? (
          <canvas ref={platno} className={`sp-platno ${f.tvar === 'kruh' ? 'kruh' : ''}`}
            style={{ width: f.sirka * meritko, height: f.vyska * meritko }}
            aria-label={`Náhled štítku ${p.nazev}`} />
        ) : <div className="sp-prazdne">Vyber, co tisknout — tady se ukáže, jak štítek vypadá.</div>}
      </div>
      <div className="sp-rozmer">
        {f.sirka.toString().replace('.', ',')} × {f.vyska.toString().replace('.', ',')} mm{f.tvar === 'kruh' ? ', kulatý' : ''}
        {p ? ` · ${p.nazev}` : ''}
      </div>
      {roz && roz.vynechano.length > 0 && (
        <div className="sp-varovani" role="status">
          <Icon name="alert" size={12} />
          <span>Na tenhle rozměr se nevešlo: <b>{roz.vynechano.join(', ')}</b>. Zvol větší štítek, zmenši písmo v Rozložení, nebo obsah zkrať.</span>
        </div>
      )}
      {roz && roz.zkraceno.length > 0 && (
        <div className="sp-varovani" role="status">
          <Icon name="alert" size={12} />
          <span>Zkrácené (…): <b>{roz.zkraceno.join(', ')}</b>. Zmenši jeho písmo v Rozložení, přesuň QR, nebo zvol větší štítek.</span>
        </div>
      )}
      {uprava?.(roz, f)}

      {f.druh === 'a4' && f.a4 && (
        <div className="sp-arch">
          <div className="sp-arch-hlava">
            <span>Arch začíná od políčka <b>{start}</b></span>
            {start > 1 && <button className="sp-odkaz" onClick={() => setStart(1)}>nový arch</button>}
          </div>
          <div className="sp-arch-mapa" style={{ gridTemplateColumns: `repeat(${f.a4.sloupcu}, 1fr)`, aspectRatio: '210 / 297' }}
            role="group" aria-label="Arch A4 — klikni, odkud je volný">
            {Array.from({ length: naArch }, (_, i) => i + 1).map(i => {
              const pouzite = i < start;
              const novy = i >= start && i < start + celkem;
              return (
                <button key={i} type="button" className={`sp-pole ${pouzite ? 'pouzite' : ''} ${novy ? 'novy' : ''}`}
                  onClick={() => setStart(i)} aria-label={`Políčko ${i}${pouzite ? ' — použité' : ''}`}
                  data-tip={`Volné od políčka ${i}`} />
              );
            })}
          </div>
          {start - 1 + celkem > naArch && (
            <div className="sp-arch-dalsi">+ {sklonuj(Math.ceil((start - 1 + celkem) / naArch) - 1, 'další list', 'další listy', 'dalších listů')}</div>
          )}
        </div>
      )}

      <div className="sp-tisk">
        <button className="btn primary sp-tisk-hlavni" disabled={!celkem || !!busy} onClick={() => void tiskni(false)}
          data-tip={f.druh === 'termo' ? 'Na termotiskárnu (Tiskárna štítků), v rozměru tohoto formátu' : 'Na tiskárnu A4 od vybraného políčka (Tiskárna štítků → A4)'}>
          {busy === 'tisk' ? <span className="spinner-inline" /> : <Icon name="printer" size={14} />}
          {celkem ? `Vytisknout ${sklonuj(celkem, 'štítek', 'štítky', 'štítků')}` : 'Není co tisknout'}
        </button>
        <button className="btn ghost" disabled={!celkem || !!busy} onClick={() => void tiskni(true)} data-tip="Uložit jako PDF do Stažených (bez tisku)">
          {busy === 'pdf' ? <span className="spinner-inline" /> : <Icon name="download" size={13} />} PDF
        </button>
      </div>
    </aside>
  );
}
