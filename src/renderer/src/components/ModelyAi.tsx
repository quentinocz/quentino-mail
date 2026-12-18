import { useEffect, useState } from 'react';
import type { ModelInfo, StavModelu, UlohaModelu } from '@shared/types';
import { api } from '../api';
import { useToast } from '../toast';
import Icon from './Icon';

/**
 * Modely AI pro jednotlivé úlohy (Nastavení → AI).
 *
 * Patrik (18. 12.): „v celé aplikaci by mělo jít přenastavit, které modely
 * použít, a hlídat vydání nových verzí a nabídnout je začít používat".
 * Seznam modelů je přímo od poskytovatelů (s klíči, které aplikace má),
 * novější model ze stejné řady se u úlohy nabídne k přepnutí. Nic se
 * nepřepíná samo.
 */
function datum(iso: string): string {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? '' : d.toLocaleDateString('cs-CZ', { day: 'numeric', month: 'numeric', year: 'numeric' });
}

function Uloha({ u, dostupne, ulohy, onZmena, onOdloz }: {
  u: UlohaModelu;
  dostupne: ModelInfo[];
  ulohy: UlohaModelu[];
  onZmena: (model: string) => void;
  onOdloz: (model: string) => void;
}) {
  const moje = dostupne.filter(m => m.poskytovatel === u.poskytovatel)
    .sort((a, b) => (b.vydano || '').localeCompare(a.vydano || '') || a.id.localeCompare(b.id));
  const vlastni = !!u.model && !moje.some(m => m.id === u.model);
  const [rucne, setRucne] = useState(vlastni);
  const [text, setText] = useState(u.model);
  useEffect(() => { setText(u.model); setRucne(!!u.model && !moje.some(m => m.id === u.model)); }, [u.model, moje.length]);
  const rodic = u.zdedi ? ulohy.find(one => one.id === u.zdedi) : undefined;
  return (
    <div className={`modely-uloha${u.novejsi ? ' ma-novy' : ''}`}>
      <div className="modely-uloha-hlava">
        <b>{u.nazev}</b>
        <span className="desc">{u.popis}</span>
      </div>
      <div className="modely-uloha-volba">
        {!rucne ? (
          <select value={u.model} onChange={e => {
            if (e.target.value === '__vlastni') { setRucne(true); return; }
            onZmena(e.target.value);
          }}>
            {u.zdedi && <option value="">Jako {rodic?.nazev.toLowerCase() ?? 'výchozí'} ({rodic?.pouzity || '—'})</option>}
            {!moje.length && u.model && <option value={u.model}>{u.model}</option>}
            {moje.map(m => (
              <option key={m.id} value={m.id}>{m.nazev}{m.nazev !== m.id ? ` — ${m.id}` : ''}{m.vydano ? ` (${datum(m.vydano)})` : ''}</option>
            ))}
            <option value="__vlastni">Zadat jméno ručně…</option>
          </select>
        ) : (
          <div className="modely-rucne">
            <input value={text} placeholder={u.zdedi ? 'prázdné = jako psaní' : 'např. claude-sonnet-5'} onChange={e => setText(e.target.value)}
              onKeyDown={e => { if (e.key === 'Enter') onZmena(text.trim()); }} />
            <button className="btn ghost" onClick={() => onZmena(text.trim())} disabled={text.trim() === u.model}>Uložit</button>
            {moje.length > 0 && <button className="linkish" onClick={() => setRucne(false)}>ze seznamu</button>}
          </div>
        )}
        {u.novejsi && (
          <div className="modely-novy" role="status">
            <Icon name="sparkles" size={13} />
            <span>Vyšel novější model <b>{u.novejsi.nazev}</b>{u.novejsi.vydano ? ` (${datum(u.novejsi.vydano)})` : ''}.</span>
            <button className="btn primary" onClick={() => onZmena(u.novejsi!.id)}>Používat</button>
            <button className="btn ghost" onClick={() => onOdloz(u.novejsi!.id)}>Teď ne</button>
          </div>
        )}
      </div>
    </div>
  );
}

/**
 * `jen` = ukázat jen vybrané úlohy (např. v nastavení článků jen „Články"),
 * `kompaktni` = bez hlavičky se stavem seznamu.
 */
export default function ModelyAi({ jen, kompaktni }: { jen?: string[]; kompaktni?: boolean } = {}) {
  const toast = useToast();
  const [stav, setStav] = useState<StavModelu | null>(null);
  const [kontroluji, setKontroluji] = useState(false);

  const zkontroluj = async (tise = false) => {
    setKontroluji(true);
    try {
      const s = await api.modely.zkontroluj();
      setStav(s);
      if (!tise) toast(s.chyba ? `Seznam modelů: ${s.chyba}` : 'Seznam modelů je aktuální.', s.chyba ? 'error' : 'info');
    } catch (e: any) { if (!tise) toast(e.message, 'error'); }
    setKontroluji(false);
  };

  useEffect(() => {
    api.modely.stav().then(s => {
      if (!s) return;
      setStav(s);
      /* Seznam starší než den (nebo žádný) se obnoví sám při otevření */
      const kdy = Date.parse(s.zkontrolovano || '') || 0;
      if (Date.now() - kdy > 24 * 3600_000) void zkontroluj(true);
    }).catch((e: any) => toast(e.message, 'error'));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const zmen = async (uloha: string, model: string) => {
    try {
      setStav(await api.modely.nastav(uloha, model));
      toast(model ? `Úloha teď používá ${model}.` : 'Úloha používá model pro psaní.', 'info');
    } catch (e: any) { toast(e.message, 'error'); }
  };

  if (!stav) return <div className="desc"><span className="spin" /> Načítám modely…</div>;
  if (kompaktni) {
    return (
      <div className="modely kompaktni">
        {stav.ulohy.filter(u => !jen || jen.includes(u.id)).map(u => (
          <Uloha key={u.id} u={u} dostupne={stav.dostupne} ulohy={stav.ulohy}
            onZmena={m => void zmen(u.id, m)}
            onOdloz={async m => setStav(await api.modely.odloz(u.id, m))} />
        ))}
      </div>
    );
  }
  return (
    <div className="modely">
      <div className="modely-hlava">
        <span className="desc">
          {stav.zkontrolovano ? `Seznam od poskytovatelů ${new Date(stav.zkontrolovano).toLocaleString('cs-CZ')}` : 'Seznam modelů ještě nebyl načtený.'}
          {' '}Aplikace ho kontroluje jednou denně a novější verzi nabídne u úlohy.
        </span>
        <button className="btn ghost" onClick={() => void zkontroluj()} disabled={kontroluji}>
          {kontroluji ? <span className="spin" /> : <Icon name="refresh" size={13} />} Zkontrolovat nové
        </button>
      </div>
      {stav.chyba && <div className="desc modely-chyba"><Icon name="alert" size={12} /> {stav.chyba}</div>}
      {stav.nove.length > 0 && (
        <div className="modely-novinky">
          <b>Nové modely u poskytovatelů:</b> {stav.nove.map(m => m.nazev).join(', ')}
          <button className="linkish" onClick={async () => setStav(await api.modely.videno())}>beru na vědomí</button>
        </div>
      )}
      {stav.ulohy.filter(u => !jen || jen.includes(u.id)).map(u => (
        <Uloha key={u.id} u={u} dostupne={stav.dostupne} ulohy={stav.ulohy}
          onZmena={m => void zmen(u.id, m)}
          onOdloz={async m => setStav(await api.modely.odloz(u.id, m))} />
      ))}
    </div>
  );
}
