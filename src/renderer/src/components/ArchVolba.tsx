import { useState } from 'react';
import { archPodleId, pocetPolicek, rozvrhni } from '@shared/tisk';
import type { ArchId } from '@shared/tisk';
import Icon from './Icon';

/**
 * Arch A4 se štítky v malém — klik na políčko řekne, odkud je arch volný.
 *
 * Políčka před vybraným jsou „použitá" (šrafovaná), kam přijdou nové
 * štítky, je zvýrazněné. Patrik (23. 12.): „aby se dalo tisknout i na
 * třeba z poloviny použitý papír se štítky".
 */
export function ArchMapa({ arch, start, pocet = 0, onVyber, maly }: {
  arch: ArchId; start: number; pocet?: number; onVyber?: (start: number) => void; maly?: boolean;
}) {
  const a = archPodleId(arch);
  const n = pocetPolicek(a);
  const { mista } = rozvrhni(pocet, a, start);
  const naPrvnim = new Set(mista.filter(m => m.list === 0).map(m => m.policko));
  const dalsiListy = mista.length ? mista[mista.length - 1].list : 0;
  return (
    <div className={`arch-mapa ${maly ? 'maly' : ''}`}>
      <div className="arch-list" style={{ gridTemplateColumns: `repeat(${a.sloupcu}, 1fr)`, gridTemplateRows: `repeat(${a.radku}, 1fr)` }}
        role="group" aria-label={`Arch ${a.nazev}`}>
        {Array.from({ length: n }, (_, i) => i + 1).map(p => {
          const pouzite = p < start;
          const novy = naPrvnim.has(p);
          return (
            <button key={p} type="button" disabled={!onVyber}
              className={`arch-pole ${pouzite ? 'pouzite' : ''} ${novy ? 'novy' : ''} ${p === start ? 'start' : ''}`}
              onClick={() => onVyber?.(p)}
              aria-label={pouzite ? `Políčko ${p} — použité` : `Políčko ${p} — volné${novy ? ', sem přijde štítek' : ''}`}
              data-tip={onVyber ? `Volné od políčka ${p}` : undefined}>
              {novy ? <Icon name="printer" size={maly ? 10 : 14} /> : <span>{p}</span>}
            </button>
          );
        })}
      </div>
      {dalsiListy > 0 && <div className="arch-dalsi">+ {dalsiListy} {dalsiListy === 1 ? 'další list' : dalsiListy < 5 ? 'další listy' : 'dalších listů'}</div>}
    </div>
  );
}

/**
 * Výběr místa na archu před tiskem. Ukazuje se jen tehdy, když je arch
 * podle paměti načatý — na celý nový arch se tiskne rovnou, bez ptaní.
 */
export default function ArchVolba({ arch, start, pocet, titulek, onTisk, onClose }: {
  arch: ArchId; start: number; pocet: number; titulek: string;
  onTisk: (start: number) => void; onClose: () => void;
}) {
  const [od, setOd] = useState(start);
  const a = archPodleId(arch);
  return (
    <div className="overlay" onMouseDown={e => { if (e.target === e.currentTarget) onClose(); }}>
      <div className="modal arch-volba" role="dialog" aria-label="Kam na arch tisknout">
        <div className="modal-head">
          <span className="modal-title"><Icon name="printer" size={15} /> {titulek}</span>
          <span style={{ flex: 1 }} />
          <button className="icon-btn" onClick={onClose} aria-label="Zavřít"><Icon name="x" size={16} /></button>
        </div>
        <div className="modal-body">
          <p className="desc">Arch {a.nazev} ({a.popis}). Klikni na <b>první volné</b> políčko na archu, který je v tiskárně.</p>
          <ArchMapa arch={arch} start={od} pocet={pocet} onVyber={setOd} />
          <div className="arch-akce">
            <button className="btn ghost" onClick={() => setOd(1)} disabled={od === 1}>Celý nový arch</button>
            <span style={{ flex: 1 }} />
            <button className="btn primary" autoFocus onClick={() => onTisk(od)}>
              <Icon name="printer" size={14} /> Tisknout {pocet === 1 ? 'štítek' : `${pocet} ${pocet < 5 ? 'štítky' : 'štítků'}`}
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}
