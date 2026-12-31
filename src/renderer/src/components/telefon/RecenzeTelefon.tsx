import { useEffect, useState } from 'react';
import type { Review, ReviewText, ReviewsState } from '@shared/types';
import { api } from '../../api';
import Icon from '../Icon';
import Obrazovka, { Nacitam, usePrace } from './Obrazovka';

/**
 * Recenze z telefonu: fotka, co zákazník napsal, podpis — a na web.
 *
 * Překlad a zveřejnění udělá jedno tlačítko. Popisky s odkazy na produkty
 * jsou HTML a upravují se na Macu; tady by se odkaz při psaní rozbil.
 */
const prazdny = (): ReviewText => ({ caption: '', review: '', name: '' });
const jeHtml = (s: string) => /<[a-z]/i.test(s);
const holy = (s: string) => s.replace(/<[^>]*>/g, '').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').trim();

export default function RecenzeTelefon({ onClose }: { onClose: () => void }) {
  const { busy, run, toast } = usePrace();
  const [stav, setStav] = useState<ReviewsState | null>(null);
  const [edit, setEdit] = useState<Partial<Review> | null>(null);

  useEffect(() => {
    api.reviews.state().then(async s => {
      setStav(s);
      // Co je na webu, ale v telefonu ještě ne — jen když tu není nic rozdělaného
      if (s.config.ready && !s.dirty) setStav((await api.reviews.pull()).state);
    }).catch(e => toast(String(e?.message ?? e), 'error'));
  }, [toast]);

  const cz = edit?.langs?.cz ?? prazdny();
  const zmen = (patch: Partial<ReviewText>) => setEdit(r => (r ? { ...r, langs: { ...(r.langs ?? {}), cz: { ...(r.langs?.cz ?? prazdny()), ...patch } } } : r));

  const foto = (odkud: 'fotak' | 'knihovna') => run(odkud, async () => {
    const f = await api.reviews.pridejFotku(odkud);
    if (f) setEdit(r => ({ ...(r ?? { active: true, langs: { cz: prazdny() } }), ...f }));
  });
  const uloz = async (): Promise<string> => {
    const novy = !edit?.id;
    const pred = new Set((stav?.items ?? []).map(r => r.id));
    const s = await api.reviews.save({ ...edit, ...(novy ? { sort: await api.reviews.nextSort(), active: true } : {}) });
    setStav(s);
    return edit?.id ?? s.items.find(r => !pred.has(r.id))?.id ?? '';
  };
  const zverejnit = () => run('web', async () => {
    const id = await uloz();
    let poznamka = '';
    if (id && (cz.review || cz.caption)) {
      try {
        const t = await api.reviews.translate(id);
        if (t.unresolved.length) poznamka = ' U některých odkazů chybí adresa v cizím jazyce — zkontroluj je na Macu.';
      } catch (e: any) { poznamka = ` Překlad se nepovedl (${e?.message ?? e}), na webu je zatím jen čeština.`; }
    }
    setStav(await api.reviews.publish());
    setEdit(null);
    toast(`Recenze je na webu.${poznamka}`);
  });

  if (edit) {
    const hotovo = !!edit.image && !!(cz.review.trim() ? cz.name.trim() : cz.caption.trim());
    return (
      <Obrazovka nazev={edit.id ? 'Upravit recenzi' : 'Nová recenze'} onClose={() => setEdit(null)}>
        {edit.image ? <img className="tn-foto" src={edit.image} alt="" /> : null}
        <div className="tn-akce">
          <button className={`btn ${edit.image ? 'ghost' : 'primary'}`} disabled={!!busy} onClick={() => void foto('knihovna')}>
            {busy === 'knihovna' ? <span className="spinner-inline" /> : <Icon name="image" size={14} />} {edit.image ? 'Jiná fotka' : 'Vybrat fotku'}
          </button>
          <button className="btn ghost" disabled={!!busy} onClick={() => void foto('fotak')}><Icon name="camera" size={14} /> Vyfotit</button>
        </div>
        <div className="field"><label>Co zákazník napsal</label>
          <textarea rows={5} value={cz.review} onChange={e => zmen({ review: e.target.value })} /></div>
        <div className="field"><label>Podpis</label>
          <input value={cz.name} onChange={e => zmen({ name: e.target.value })} placeholder="Jana z Ostravy" /></div>
        <div className="field"><label>Popisek pod fotkou</label>
          {jeHtml(cz.caption)
            ? <p className="desc">{holy(cz.caption)}<br />Popisek má odkaz, upravuje se na Macu.</p>
            : <input value={cz.caption} onChange={e => zmen({ caption: e.target.value })} placeholder="Kšandy ze svatby v Beskydech" />}</div>
        {!hotovo && <p className="desc">{!edit.image ? 'Chybí fotka.' : cz.review.trim() ? 'Recenze se ukáže jen s podpisem.' : 'Vyplň recenzi, nebo aspoň popisek.'}</p>}
        <button className="btn primary tn-velke" disabled={!!busy || !hotovo || !stav?.config.ready} onClick={() => void zverejnit()}>
          {busy === 'web' ? <><span className="spinner-inline" /> Překládám a zveřejňuji…</> : 'Přeložit a zveřejnit'}
        </button>
        <button className="btn ghost tn-velke" disabled={!!busy || !edit.image} onClick={() => void run('uloz', async () => { await uloz(); setEdit(null); toast('Uloženo, na webu zatím není.'); })}>
          Jen uložit
        </button>
      </Obrazovka>
    );
  }

  return (
    <Obrazovka nazev="Recenze" onClose={onClose}>
      {!stav ? <Nacitam text="Načítám recenze…" /> : (
        <>
          {!stav.config.ready && <div className="tn-proc">Chybí klíč k úložišti webu. Odemkni v Nastavení → Synchronizace trezor stejným heslem jako na Macu.</div>}
          <button className="btn primary tn-velke" disabled={!stav.config.ready} onClick={() => setEdit({ active: true, langs: { cz: prazdny() } })}>
            <Icon name="star" size={16} /> Přidat recenzi
          </button>
          {stav.dirty && stav.config.ready && (
            <button className="btn ghost tn-velke" disabled={!!busy} onClick={() => void run('web', async () => { setStav(await api.reviews.publish()); toast('Změny jsou na webu.'); })}>
              {busy === 'web' ? <span className="spinner-inline" /> : null} Zveřejnit uložené změny
            </button>
          )}
          <ul className="tn-seznam">
            {stav.items.map(r => (
              <li key={r.id}>
                <button className="tn-karta tn-volba" onClick={() => setEdit(r)}>
                  {r.image ? <img src={r.image} alt="" loading="lazy" /> : <span className="tn-bez"><Icon name="image" size={16} /></span>}
                  <span><b>{r.langs.cz?.name || 'Bez podpisu'}</b><small className="desc tn-dva">{r.langs.cz?.review || holy(r.langs.cz?.caption ?? '')}</small></span>
                  {!r.active && <span className="tn-stitek">skrytá</span>}
                </button>
              </li>
            ))}
          </ul>
        </>
      )}
    </Obrazovka>
  );
}
