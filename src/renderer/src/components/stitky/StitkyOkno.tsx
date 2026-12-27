import { useCallback, useEffect, useState } from 'react';
import type { StitkyNastaveni } from '@shared/types';
import type { StitekFormat } from '@shared/stitkyProduktu';
import { FORMATY } from '@shared/stitkyProduktu';
import { api } from '../../api';
import { useToast } from '../../toast';
import { inToolWindow } from '../../toolwindows';
import Icon from '../Icon';
import HelpButton from '../HelpPanel';
import ProduktyTab, { pripravPolozku, type Polozka } from './ProduktyTab';
import VolneTab from './VolneTab';
import UlozeneTab from './UlozeneTab';
import NastaveniTab from './NastaveniTab';
import { nactiObrazek } from '../../stitky/kresli';

type Zalozka = 'produkty' | 'volne' | 'ulozene' | 'nastaveni';

/**
 * Štítky produktů — samostatné okno (dřív záložka v katalogu).
 *
 * Patrik (26. 12.): termotiskárna i archy A4, výběr produktů s počty
 * (i podle zásob a z naskladnění), prací symboly, materiál, velikost,
 * vlastní text, „Vyrobeno v", logo a QR; uložené štítky u produktů;
 * volné štítky s textem a logem; vlastní rozměry s automatickým
 * rozložením.
 *
 * `otevrit`: „naskladneni:<id>" (z katalogu po naskladnění) nebo
 * „kody:A,B" — co se má rovnou načíst.
 */
export default function StitkyOkno({ otevrit, onClose }: { otevrit?: string | null; onClose: () => void }) {
  const okno = inToolWindow();
  const toast = useToast();
  const [zalozka, setZalozka] = useState<Zalozka>('produkty');
  const [nastaveni, setNastaveni] = useState<StitkyNastaveni | null>(null);
  const [formaty, setFormaty] = useState<StitekFormat[]>(FORMATY);
  const [formatId, setFormatId] = useState('t-40x30');
  const [formatVolne, setFormatVolne] = useState('t-50kruh');
  const [logo, setLogo] = useState<{ img: HTMLImageElement; pomer: number; cesta: string } | null>(null);
  const [polozky, setPolozky] = useState<Polozka[]>([]);
  const [vybrana, setVybrana] = useState('');

  const nastavLogo = useCallback(async (l: { data: string; pomer: number; cesta: string } | null) => {
    if (!l) { setLogo(null); return; }
    const img = await nactiObrazek(l.data);
    setLogo(img ? { img, pomer: l.pomer, cesta: l.cesta } : null);
  }, []);

  useEffect(() => {
    api.stitky2.nastaveni().then(n => { setNastaveni(n); setFormatId(n.formatId); }).catch(e => toast(e.message, 'error'));
    api.stitky2.formaty().then(f => { if (Array.isArray(f) && f.length) setFormaty(f); }).catch(() => {});
    api.stitky2.logo().then(nastavLogo).catch(() => {});
  }, [toast, nastavLogo]);

  /* Co otevřít rovnou: naskladnění, nebo kódy */
  const nactiArg = useCallback(async (arg: string) => {
    try {
      if (arg.startsWith('naskladneni:')) {
        const r = await api.stitky2.zNaskladneni(arg.slice('naskladneni:'.length));
        const nove: Polozka[] = [];
        for (const one of r) nove.push(await pripravPolozku(one.radek, one.pocet));
        setPolozky(nove);
        setVybrana(nove[0]?.radek.kod ?? '');
        setZalozka('produkty');
        if (nove.length) toast(`Načteno z naskladnění: ${nove.length} položek.`);
      } else if (arg.startsWith('kody:')) {
        const radky = await api.stitky2.radky(arg.slice(5).split(',').filter(Boolean));
        const nove: Polozka[] = [];
        for (const r of radky) nove.push(await pripravPolozku(r, 1));
        setPolozky(prev => [...prev, ...nove.filter(n => !prev.some(p => p.radek.kod === n.radek.kod))]);
        if (nove[0]) setVybrana(nove[0].radek.kod);
        setZalozka('produkty');
      }
    } catch (e: any) { toast(e.message, 'error'); }
  }, [toast]);
  useEffect(() => { if (otevrit) void nactiArg(otevrit); }, [otevrit, nactiArg]);

  const ulozNastaveni = useCallback((patch: Partial<StitkyNastaveni>) => {
    setNastaveni(n => (n ? { ...n, ...patch } : n));
    api.stitky2.ulozNastaveni(patch).then(setNastaveni).catch(e => toast(e.message, 'error'));
  }, [toast]);

  const zvolFormat = (id: string) => { setFormatId(id); ulozNastaveni({ formatId: id }); };
  const novaMoznost = (druh: 'materialy' | 'zeme', text: string) => {
    if (!nastaveni || nastaveni[druh].includes(text)) return;
    ulozNastaveni({ [druh]: [...nastaveni[druh], text] } as Partial<StitkyNastaveni>);
  };
  const a4Dalsi = (id: string, dalsi: number) => setNastaveni(n => (n ? { ...n, a4Start: { ...n.a4Start, [id]: dalsi } } : n));

  return (
    <div className="overlay" onMouseDown={e => { if (e.target === e.currentTarget && !okno) onClose(); }}>
      <div className="modal sp-modal">
        <div className="modal-head">
          <div className="modal-title"><Icon name="tag" size={15} /> Štítky produktů</div>
          <HelpButton topic="stitky" />
          <div className="kat-tabs sp-zalozky" role="tablist">
            {([['produkty', 'Štítky produktů'], ['volne', 'Volné štítky'], ['ulozene', 'Uložené'], ['nastaveni', 'Nastavení']] as [Zalozka, string][]).map(([id, nazev]) => (
              <button key={id} role="tab" aria-selected={zalozka === id} className={zalozka === id ? 'on' : ''} onClick={() => setZalozka(id)}>
                {nazev}{id === 'produkty' && polozky.length ? ` (${polozky.reduce((n, p) => n + p.pocet, 0)})` : ''}
              </button>
            ))}
          </div>
          <span style={{ flex: 1 }} />
          <button className="filter-chip" onClick={() => void api.tool.open('catalog').catch(() => {})} data-tip="Katalog a naskladnění">
            <Icon name="layers" size={12} /> Katalog
          </button>
          {!okno && <button className="icon-btn" onClick={onClose} aria-label="Zavřít"><Icon name="x" size={16} /></button>}
        </div>
        <div className="modal-body sp-body">
          {!nastaveni ? <div className="sp-prazdne"><span className="spinner-inline" /> Načítám…</div> : (
            <>
              {zalozka === 'produkty' && (
                <ProduktyTab polozky={polozky} setPolozky={setPolozky} vybrana={vybrana} setVybrana={setVybrana}
                  nastaveni={nastaveni} formaty={formaty} formatId={formatId} onFormat={zvolFormat} logo={logo}
                  onNovaMoznost={novaMoznost} onA4Dalsi={a4Dalsi} toast={toast} />
              )}
              {zalozka === 'volne' && (
                <VolneTab nastaveni={nastaveni} formaty={formaty} formatId={formatVolne} onFormat={setFormatVolne} logo={logo}
                  onA4Dalsi={a4Dalsi} toast={toast} />
              )}
              {zalozka === 'ulozene' && (
                <UlozeneTab toast={toast} onPouzit={async s => {
                  const [radek] = await api.stitky2.radky([s.kod]);
                  if (!radek) { toast('Produkt už v katalogu není.', 'error'); return; }
                  const p: Polozka = { radek, pocet: 1, obsah: s.obsah, stitekId: s.id, puvod: 'ulozeny', puvodText: `uložený štítek ${s.nazev}`, zmeneno: false,
                    ulozene: await api.stitky2.ulozene({ kod: s.kod }) };
                  setPolozky(prev => [...prev.filter(x => x.radek.kod !== s.kod), p]);
                  setVybrana(s.kod);
                  setZalozka('produkty');
                }} />
              )}
              {zalozka === 'nastaveni' && (
                <NastaveniTab nastaveni={nastaveni} onUloz={ulozNastaveni} formaty={formaty} onFormaty={setFormaty}
                  logo={logo} onLogo={l => void nastavLogo(l)} toast={toast} />
              )}
            </>
          )}
        </div>
      </div>
    </div>
  );
}
