import { useEffect, useState } from 'react';
import type { VyberNastaveni } from '@shared/types';
import { api } from '../api';
import { useToast } from '../toast';
import Icon from './Icon';

/**
 * Výběr souborů z počítače — kde začne a kudy se otevírá.
 *
 * Patrik (26. 12.): „nestačilo by nastavit globálně, aby aplikace otevírala
 * picker třeba na plochu?" Výběr se zasekával podle toho, kde začínal;
 * teď začíná vždycky ve složce odsud (výchozí Plocha) a nic se nepamatuje.
 */
const ZACATKY: { id: VyberNastaveni['zacatek']; nazev: string }[] = [
  { id: 'plocha', nazev: 'Plocha' },
  { id: 'stazene', nazev: 'Stažené' },
  { id: 'obrazky', nazev: 'Obrázky' },
  { id: 'dokumenty', nazev: 'Dokumenty' },
  { id: 'domov', nazev: 'Domovská složka' },
  { id: 'vlastni', nazev: 'Vlastní složka…' }
];

export default function VyberSouboruNastaveni() {
  const toast = useToast();
  const [n, setN] = useState<VyberNastaveni | null>(null);
  const [zkousim, setZkousim] = useState(false);
  useEffect(() => { api.media.vyberNastaveni().then(setN).catch(() => {}); }, []);
  if (!n) return null;

  const uloz = async (patch: Partial<VyberNastaveni>) => {
    try {
      const out = await api.media.ulozVyberNastaveni(patch);
      if (out) setN(out);
    } catch (e: any) { toast(e.message, 'error'); }
  };

  return (
    <div className="vs-karta">
      <p className="desc">
        Kde se otevře okno pro výběr souboru (Nahrát z počítače, Vyměnit fotku, Přiložit…). Začíná vždycky tady —
        pomalá složka v iCloudu nebo na sdíleném disku ho tak nezasekne.
      </p>
      <div className="vs-radek">
        <label className="field vs-pole">
          <span>Začít ve složce</span>
          <select value={n.zacatek} aria-label="Kde výběr souboru začne"
            onChange={e => {
              const z = e.target.value as VyberNastaveni['zacatek'];
              if (z === 'vlastni') { api.media.vyberZacatek().then(out => out && setN(out)).catch(err => toast(err.message, 'error')); return; }
              void uloz({ zacatek: z });
            }}>
            {ZACATKY.map(z => <option key={z.id} value={z.id}>{z.nazev}</option>)}
          </select>
        </label>
        <span className="vs-cesta" data-tip={n.slozka}>{n.slozka}</span>
      </div>
      <label className="check-row">
        <input type="checkbox" checked={n.rezim === 'samostatne'}
          onChange={e => void uloz({ rezim: e.target.checked ? 'samostatne' : 'panel' })} />
        Otevírat výběr samostatně (doporučeno) — když se zasekne, aplikace běží dál
      </label>
      <div className="vs-radek">
        <button className="btn ghost" disabled={zkousim} onClick={async () => {
          setZkousim(true);
          try {
            const r = await api.media.zkusVyber();
            toast(`Výběr (${r.zpusob}) odpověděl za ${String(r.sekund).replace('.', ',')} s: ${r.vysledek}.`);
          } catch (e: any) { toast(e.message, 'error'); } finally { setZkousim(false); }
        }}>
          {zkousim ? <span className="spinner-inline" /> : <Icon name="folder" size={13} />} Vyzkoušet výběr
        </button>
        <button className="btn ghost" onClick={() => { api.media.vyberDenik().catch(() => {}); }}
          data-tip="Deník výběrů: kudy se výběr otevřel, jak dlouho trval, kde se aplikace zasekla">
          <Icon name="list" size={13} /> Deník výběrů
        </button>
      </div>
    </div>
  );
}
