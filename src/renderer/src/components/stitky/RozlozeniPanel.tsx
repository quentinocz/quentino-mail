import { useState } from 'react';
import type { QrPoloha, Rozvrzeni, StitekRozlozeni, VelikostKlic } from '@shared/stitkyProduktu';
import { MERITKO_MAX, MERITKO_MIN, QR_POLOHY, VELIKOST_NAZVY, VYCHOZI_ROZLOZENI } from '@shared/stitkyProduktu';
import Icon from '../Icon';

/**
 * Ruční úpravy rozložení štítku (Patrik, 27. 12.: „přidej větší možnost
 * ovládání, například velikosti textu… pomohlo by, kdyby se QR zarovnalo
 * dolů a název mohl být po celé šířce").
 *
 * Výchozí je „automaticky": aplikace zkusí všechna rozložení a vybere to,
 * kde se vejde nejvíc a největším písmem. Tady se dá rozhodnout jinak —
 * kam s QR, zarovnání a velikost každého prvku proti automatice. Úpravy
 * patří ke štítku (uloží se s ním) a platí na všech rozměrech; zbytek
 * rozložení se pořád dopočítá sám.
 *
 * Zavřený panel je jeden řádek se shrnutím, ať tlačítko tisku zůstane
 * vidět; otevírá se klikem a pamatuje si to.
 */
export default function RozlozeniPanel({ rozlozeni, onChange, prvky, roz, volny = false, kruh = false }: {
  rozlozeni: StitekRozlozeni | undefined;
  onChange: (r: StitekRozlozeni) => void;
  /** Prvky, které na štítku jsou (jen u nich má smysl měnit velikost) */
  prvky: VelikostKlic[];
  /** Rozvržení v náhledu — co aplikace vybrala u „automaticky" */
  roz: Rozvrzeni | null;
  volny?: boolean;
  kruh?: boolean;
}) {
  const r = rozlozeni ?? VYCHOZI_ROZLOZENI;
  const [otevreno, setOtevreno] = useState(() => {
    try { return localStorage.getItem('stitkyRozlozeniOtevrene') === '1'; } catch { return false; }
  });
  const prepni = () => {
    setOtevreno(o => {
      try { localStorage.setItem('stitkyRozlozeniOtevrene', o ? '0' : '1'); } catch { /* jen pohodlí */ }
      return !o;
    });
  };
  const velikost = (k: VelikostKlic) => r.velikosti?.[k] ?? 1;
  const nastavVelikost = (k: VelikostKlic, v: number) => {
    const n = Math.round(Math.min(MERITKO_MAX, Math.max(MERITKO_MIN, v)) * 10) / 10;
    const velikosti = { ...r.velikosti };
    if (Math.abs(n - 1) < 0.001) delete velikosti[k]; else velikosti[k] = n;
    onChange({ ...r, velikosti });
  };
  const upraveno = r.qr !== 'auto' || r.zarovnani !== 'auto' || Object.keys(r.velikosti ?? {}).length > 0;

  const qrNazev = (id: QrPoloha | null | undefined) => QR_POLOHY.find(q => q.id === id)?.nazev.toLowerCase() ?? '';
  const shrnuti = [
    !volny && (roz?.qr ? `QR ${qrNazev(roz.qr)}${r.qr === 'auto' ? ' (automaticky)' : ''}` : prvky.includes('qr') ? 'QR se nevešel' : ''),
    r.zarovnani !== 'auto' ? (r.zarovnani === 'vlevo' ? 'text vlevo' : 'text na střed') : '',
    ...prvky.filter(k => velikost(k) !== 1).map(k => `${VELIKOST_NAZVY[k].toLowerCase()} ${Math.round(velikost(k) * 100)} %`)
  ].filter(Boolean).join(' · ') || 'vše automaticky';

  return (
    <div className={`sp-rozlozeni ${otevreno ? 'otevreno' : ''}`}>
      <button type="button" className="sp-rozlozeni-hlava" onClick={prepni} aria-expanded={otevreno}>
        <Icon name="sliders" size={13} />
        <b>Rozložení a velikost písma</b>
        <span className="sp-rozlozeni-shrnuti">{shrnuti}</span>
        <Icon name={otevreno ? 'chevUp' : 'chevDown'} size={12} />
      </button>
      {otevreno && (
        <div className="sp-rozlozeni-telo">
          {!volny && prvky.includes('qr') && (
            <div className="sp-rozlozeni-radek">
              <span className="sp-rozlozeni-popis">QR kód</span>
              <div className="sp-qr-volby" role="radiogroup" aria-label="Kam s QR kódem">
                {QR_POLOHY.map(q => {
                  const nejde = kruh && q.id !== 'auto' && q.id !== 'dole';
                  return (
                    <button key={q.id} type="button" role="radio" aria-checked={r.qr === q.id} disabled={nejde}
                      className={`sp-qr-volba ${r.qr === q.id ? 'on' : ''} ${q.id === 'auto' && roz?.qr ? 'auto-' + roz.qr : ''}`}
                      onClick={() => onChange({ ...r, qr: q.id })}
                      data-tip={nejde ? 'Na kulatém štítku je QR vždycky dole' : q.popis} aria-label={`QR: ${q.nazev}`}>
                      <SchemaQr poloha={q.id} vybrana={q.id === 'auto' ? roz?.qr ?? null : null} />
                      <span>{q.id === 'auto' ? 'Auto' : q.nazev}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}
          <div className="sp-rozlozeni-radek">
            <span className="sp-rozlozeni-popis">Zarovnání</span>
            <div className="sp-segment" role="radiogroup" aria-label="Zarovnání textu">
              {([['auto', 'Automaticky'], ['vlevo', 'Vlevo'], ['stred', 'Na střed']] as const).map(([id, nazev]) => (
                <button key={id} type="button" role="radio" aria-checked={r.zarovnani === id} className={r.zarovnani === id ? 'on' : ''}
                  disabled={kruh && id === 'vlevo'} onClick={() => onChange({ ...r, zarovnani: id })}>{nazev}</button>
              ))}
            </div>
          </div>
          <div className="sp-velikosti">
            <div className="sp-rozlozeni-popis">Velikost proti automatice</div>
            {prvky.map(k => {
              const v = velikost(k);
              return (
                <div key={k} className={`sp-velikost-radek ${v !== 1 ? 'zmeneno' : ''}`}>
                  <span>{volny && k === 'text' ? 'Hlavní text' : VELIKOST_NAZVY[k]}</span>
                  <span className="sp-pocet sp-velikost-krok">
                    <button type="button" aria-label={`Menší: ${VELIKOST_NAZVY[k]}`} disabled={v <= MERITKO_MIN + 0.001} onClick={() => nastavVelikost(k, v - 0.1)}>
                      <Icon name="minus" size={11} />
                    </button>
                    <output aria-label={`Velikost ${VELIKOST_NAZVY[k]}`}>{Math.round(v * 100)} %</output>
                    <button type="button" aria-label={`Větší: ${VELIKOST_NAZVY[k]}`} disabled={v >= MERITKO_MAX - 0.001} onClick={() => nastavVelikost(k, v + 0.1)}>
                      <Icon name="plus" size={11} />
                    </button>
                  </span>
                </div>
              );
            })}
          </div>
          <div className="sp-rozlozeni-pata">
            <span className="desc">Platí pro všechny rozměry a uloží se se štítkem. Co se pak nevejde, náhled řekne.</span>
            {upraveno && <button type="button" className="sp-odkaz" onClick={() => onChange({ ...VYCHOZI_ROZLOZENI, velikosti: {} })}>vše zpět na automatiku</button>}
          </div>
        </div>
      )}
    </div>
  );
}

/** Malé schéma štítku: kde je text a kde QR */
function SchemaQr({ poloha, vybrana }: { poloha: QrPoloha; vybrana: Exclude<QrPoloha, 'auto'> | null }) {
  const p = poloha === 'auto' ? vybrana : poloha;
  const cara = (x: number, y: number, w: number) => <rect x={x} y={y} width={w} height={1.6} rx={0.8} />;
  return (
    <svg viewBox="0 0 30 21" width={30} height={21} aria-hidden="true" className="sp-schema">
      <rect x={0.75} y={0.75} width={28.5} height={19.5} rx={2.5} className="ram" />
      <g className="text">
        {p === 'vpravo' && <>{cara(4, 5, 12)}{cara(4, 9, 10)}{cara(4, 13, 11)}</>}
        {(p === 'vpravoDole' || p === 'vlevoDole') && <>{cara(4, 4.5, 22)}{cara(4, 8, 18)}</>}
        {p === 'vpravoDole' && <>{cara(4, 12, 11)}{cara(4, 15.5, 9)}</>}
        {p === 'vlevoDole' && <>{cara(15, 12, 11)}{cara(15, 15.5, 9)}</>}
        {p === 'dole' && <>{cara(7, 4, 16)}{cara(9, 7.5, 12)}</>}
        {!p && <>{cara(4, 5, 22)}{cara(4, 9, 18)}{cara(4, 13, 20)}</>}
      </g>
      <g className="qr">
        {p === 'vpravo' && <rect x={18.5} y={5} width={8} height={11} rx={0.8} />}
        {p === 'vpravoDole' && <rect x={18} y={10.5} width={8} height={7.5} rx={0.8} />}
        {p === 'vlevoDole' && <rect x={4} y={10.5} width={8} height={7.5} rx={0.8} />}
        {p === 'dole' && <rect x={11} y={11} width={8} height={7} rx={0.8} />}
      </g>
      {poloha === 'auto' && <path d="M24.5 2.5 l0.8 1.6 1.6 0.8 -1.6 0.8 -0.8 1.6 -0.8 -1.6 -1.6 -0.8 1.6 -0.8 z" className="jiskra" />}
    </svg>
  );
}
