import { useEffect, useState } from 'react';
import type { CatalogSuggestion } from '@shared/types';
import { api } from '../../api';
import Icon from '../Icon';
import Obrazovka, { usePrace } from './Obrazovka';

/**
 * Fotka produktu rovnou z telefonu.
 *
 * Kód ze štítku (nebo hledání), spoušť, hotovo — snímek si převezme
 * knihovna Fotky produktů na Macu mezi originály z focení. Bez signálu
 * počká v telefonu a odejde s příští synchronizací.
 */
export default function FotkaTelefon({ onClose }: { onClose: () => void }) {
  const { busy, run, toast } = usePrace();
  const [produkt, setProdukt] = useState<{ code: string; title: string } | null>(null);
  const [hledat, setHledat] = useState('');
  const [nabidka, setNabidka] = useState<CatalogSuggestion[]>([]);
  const [pridano, setPridano] = useState(0);
  const [stav, setStav] = useState<{ ceka: number; sdileni: boolean } | null>(null);

  useEffect(() => { api.fotky.telefonStav().then(setStav).catch(() => {}); }, []);
  useEffect(() => {
    if (hledat.trim().length < 2) { setNabidka([]); return; }
    const t = setTimeout(() => { api.catalog.suggest(hledat.trim(), 12).then(setNabidka).catch(() => setNabidka([])); }, 200);
    return () => clearTimeout(t);
  }, [hledat]);

  const vyber = (p: { code: string; title: string }) => { setProdukt(p); setPridano(0); setHledat(''); };

  useEffect(() => api.on('scan:code', async (payload: any) => {
    const text = String(payload?.text ?? '').trim();
    const hit = text ? await api.catalog.scan(text).catch(() => null) : null;
    if (!hit) { api.scan.feedback(`Kód ${text} v katalogu není`, false).catch(() => {}); return; }
    // Fotka patří k produktu, ne k délce nebo velikosti
    vyber({ code: hit.productCode || hit.code, title: hit.title });
    await api.scan.stop().catch(() => {});
  }), []);
  useEffect(() => () => { api.scan.stop().catch(() => {}); }, []);

  const skenuj = () => run('sken', async () => { await api.scan.start({ panel: false, qty: false }); });
  const pridej = (odkud: 'fotak' | 'knihovna') => run(odkud, async () => {
    if (!produkt) return;
    const r = await api.fotky.zTelefonu(produkt.code, odkud);
    setStav(s => ({ sdileni: s?.sdileni ?? true, ceka: r.ceka }));
    if (r.pridano) { setPridano(n => n + r.pridano); toast(r.pridano === 1 ? 'Fotka uložená.' : `Uloženo ${r.pridano} fotek.`); }
  });

  return (
    <Obrazovka nazev="Vyfotit produkt" onClose={onClose}>
      {stav && !stav.sdileni && (
        <div className="tn-proc">Není vybraná sdílená složka — fotky počkají v telefonu. Nastavíš ji v Nastavení → Synchronizace.</div>
      )}
      {!produkt ? (
        <>
          <button className="btn primary tn-velke" disabled={!!busy} onClick={() => void skenuj()}><Icon name="camera" size={17} /> Naskenovat kód</button>
          <input className="tn-hledat" value={hledat} onChange={e => setHledat(e.target.value)} placeholder="nebo najdi podle názvu či kódu" />
          <ul className="tn-seznam">
            {nabidka.map(p => (
              <li key={p.code}>
                <button className="tn-karta tn-volba" onClick={() => vyber(p)}>
                  {p.image ? <img src={p.image} alt="" /> : <span className="tn-bez"><Icon name="image" size={16} /></span>}
                  <span><b>{p.title}</b><small className="desc">{p.code}</small></span>
                </button>
              </li>
            ))}
          </ul>
        </>
      ) : (
        <>
          <div className="tn-karta">
            <b>{produkt.title}</b>
            <small className="desc">{produkt.code}{pridano ? ` · přidáno ${pridano}` : ''}</small>
          </div>
          <button className="btn primary tn-velke" disabled={!!busy} onClick={() => void pridej('fotak')}>
            {busy === 'fotak' ? <span className="spinner-inline" /> : <Icon name="camera" size={17} />} {pridano ? 'Další fotka' : 'Vyfotit'}
          </button>
          <button className="btn ghost tn-velke" disabled={!!busy} onClick={() => void pridej('knihovna')}><Icon name="image" size={16} /> Vybrat z fotek</button>
          <button className="btn ghost tn-velke" disabled={!!busy} onClick={() => setProdukt(null)}>Jiný produkt</button>
        </>
      )}
      <p className="desc">
        {stav?.ceka ? `${stav.ceka}× fotka čeká na odeslání do sdílené složky.` : 'Na Macu fotky najdeš ve Fotkách produktů, ve složce Focení.'}
      </p>
    </Obrazovka>
  );
}
