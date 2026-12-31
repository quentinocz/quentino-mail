import { useCallback, useEffect, useState } from 'react';
import type { IgKeSchvaleni } from '@shared/types';
import { api } from '../../api';
import Icon from '../Icon';
import Obrazovka, { Nacitam, usePrace } from './Obrazovka';

/**
 * Naplánované příspěvky k přečtení a schválení.
 *
 * Plán vzniká na Macu, ale přečíst texty a říct „ano" jde odkudkoli. Fotky
 * se mezi zařízeními nepřenášejí celé — Mac k příspěvku posílá náhled
 * a počet, takže je vidět, co se schvaluje i komu fotka opravdu chybí.
 */
function termin(at: string): string {
  const d = new Date(at.replace(' ', 'T'));
  if (Number.isNaN(d.getTime())) return at;
  const pulnoc = new Date(); pulnoc.setHours(0, 0, 0, 0);
  const dny = Math.floor((d.getTime() - pulnoc.getTime()) / 86_400_000);
  const cas = d.toLocaleTimeString('cs-CZ', { hour: '2-digit', minute: '2-digit' });
  if (dny === 0) return `dnes ${cas}`;
  if (dny === 1) return `zítra ${cas}`;
  return `${d.toLocaleDateString('cs-CZ', { weekday: 'short', day: 'numeric', month: 'numeric' })} ${cas}`;
}

function Nahled({ soubor }: { soubor: string }) {
  const [src, setSrc] = useState<string | null>(null);
  useEffect(() => {
    let zije = true;
    if (soubor) api.ig.preview(soubor).then(v => { if (zije) setSrc(v); }).catch(() => {});
    return () => { zije = false; };
  }, [soubor]);
  return src ? <img className="tn-foto" src={src} alt="" /> : null;
}

export default function SchvaleniTelefon({ onClose, onSite }: { onClose: () => void; onSite: () => void }) {
  const { busy, run, toast } = usePrace();
  const [posty, setPosty] = useState<IgKeSchvaleni[] | null>(null);
  const [jazyk, setJazyk] = useState<Record<number, string>>({});

  const nacti = useCallback(() => {
    api.ig.keSchvaleni().then(setPosty).catch(e => { setPosty([]); toast(String(e?.message ?? e), 'error'); });
  }, [toast]);
  useEffect(() => { nacti(); return api.on('ig:changed', nacti); }, [nacti]);

  const schval = (p: IgKeSchvaleni, ano: boolean) => run(`s-${p.id}`, async () => {
    await api.ig.approve(p.id, ano);
    toast(ano ? 'Schváleno.' : 'Schválení zrušeno.');
    nacti();
  });
  const cekaji = (posty ?? []).filter(p => !p.approved);

  return (
    <Obrazovka nazev="Příspěvky ke schválení" onClose={onClose}>
      {posty === null ? <Nacitam text="Načítám plán…" /> : !posty.length ? (
        <div className="empty-state"><div className="big">🗓</div>
          <p>V plánu nic není.</p><p className="desc">Příspěvky naplánované na Macu se tu objeví po synchronizaci.</p></div>
      ) : (
        <>
          <p className="desc">{cekaji.length ? `Čeká na schválení: ${cekaji.length}` : 'Všechno je schválené.'}</p>
          <ul className="tn-seznam">
            {[...cekaji, ...posty.filter(p => p.approved)].map(p => {
              const lang = jazyk[p.id] ?? p.texty[0]?.lang;
              const text = p.texty.find(t => t.lang === lang)?.text ?? '';
              const chybi = !p.media;
              return (
                <li key={p.id} className={`tn-karta ${p.alert ? 'pozor' : ''}`}>
                  <div className="tn-radek">
                    <b>{p.title || 'Příspěvek'}</b>
                    <span className={`tn-stitek ${p.approved ? 'delivered' : p.alert === 'late' ? 'problem' : ''}`}>{p.approved ? 'schváleno' : termin(p.at)}</span>
                  </div>
                  {p.approved && <small className="desc">vyjde {termin(p.at)}</small>}
                  {chybi && <div className="tn-proc"><Icon name="image" size={13} /> chybí fotka nebo video</div>}
                  <Nahled soubor={p.nahled} />
                  {!chybi && !p.nahled && <small className="desc">{p.jinde ? `${p.media}× fotka nebo video na Macu` : `${p.media}× fotka nebo video`}</small>}
                  {p.texty.length > 1 && (
                    <div className="lang-switch">
                      {p.texty.map(t => (
                        <button key={t.lang} className={`lang-btn ${t.lang === lang ? 'active' : ''}`} onClick={() => setJazyk(j => ({ ...j, [p.id]: t.lang }))}>{t.lang}</button>
                      ))}
                    </div>
                  )}
                  {text ? <p className="tn-text">{text}</p> : <div className="tn-proc">chybí text</div>}
                  <div className="tn-akce">
                    {p.approved
                      ? <button className="btn ghost" disabled={!!busy} onClick={() => void schval(p, false)}>Zrušit schválení</button>
                      : <button className="btn primary" disabled={!!busy || chybi || !p.texty.length} onClick={() => void schval(p, true)}>
                          {busy === `s-${p.id}` ? <span className="spinner-inline" /> : <Icon name="check" size={14} />} Schválit
                        </button>}
                    <button className="btn ghost" onClick={onSite}>{chybi ? 'Přidat fotku' : 'Upravit'}</button>
                  </div>
                </li>
              );
            })}
          </ul>
        </>
      )}
    </Obrazovka>
  );
}
