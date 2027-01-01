import { useCallback, useEffect, useState } from 'react';
import type { InvoiceSetup, TiskTiskarna, TiskUloha } from '@shared/types';
import type { ArchId, DopravceId, TiskDopravce, TiskNastaveni } from '@shared/tisk';
import { ARCHY, DOPRAVCI } from '@shared/tisk';
import { api } from '../api';
import { useToast } from '../toast';
import Icon from './Icon';
import { ArchMapa } from './ArchVolba';

/**
 * Tisk z telefonu: tiskárny, faktury a štítky na jedné obrazovce.
 *
 * Na Macu jsou to dvě okna a seznam tiskáren dodá systém. iPhone seznam
 * nevydá — tiskárna se jednou vybere (AirPrint) a aplikace si ji pamatuje,
 * pak se tiskne bez dialogu. Volby jsou stejné jako na Macu, jen platí
 * zvlášť pro telefon: dopravci a archy se napoprvé převezmou odtamtud.
 */
const PRIDAT = '+';
const PTAT = '';

function VyberTiskarny({ nazev, hodnota, tiskarny, onVyber, onPridat }: {
  nazev: string; hodnota: string; tiskarny: TiskTiskarna[];
  onVyber: (url: string) => void; onPridat: () => Promise<string | null>;
}) {
  return (
    <label className="ns-radek ns-volba">
      <span className="ns-text">{nazev}</span>
      <select value={hodnota} onChange={async e => {
        if (e.target.value !== PRIDAT) { onVyber(e.target.value); return; }
        const nova = await onPridat();
        if (nova) onVyber(nova);
      }}>
        <option value={PTAT}>Ptát se pokaždé</option>
        {tiskarny.map(t => <option key={t.nazev} value={t.nazev}>{t.popis}</option>)}
        <option value={PRIDAT}>Přidat tiskárnu…</option>
      </select>
    </label>
  );
}

function Cislo({ nazev, hodnota, krok = 1, min, max, jednotka, onZmena }: {
  nazev: string; hodnota: number; krok?: number; min?: number; max?: number; jednotka?: string; onZmena: (n: number) => void;
}) {
  const [text, setText] = useState(String(hodnota));
  useEffect(() => { setText(String(hodnota)); }, [hodnota]);
  return (
    <label className="ns-radek ns-volba">
      <span className="ns-text">{nazev}</span>
      <input inputMode="decimal" value={text} onChange={e => setText(e.target.value)}
        onBlur={() => {
          const n = Number(text.replace(',', '.'));
          if (!text.trim() || Number.isNaN(n)) { setText(String(hodnota)); return; }
          onZmena(Math.min(max ?? Infinity, Math.max(min ?? -Infinity, Math.round(n / krok) * krok)));
        }} />
      {jednotka && <span className="ns-jednotka">{jednotka}</span>}
    </label>
  );
}

export default function TiskTelefonu() {
  const toast = useToast();
  const [n, setN] = useState<TiskNastaveni | null>(null);
  const [inv, setInv] = useState<InvoiceSetup | null>(null);
  const [tiskarny, setTiskarny] = useState<TiskTiskarna[]>([]);
  const [historie, setHistorie] = useState<TiskUloha[]>([]);
  const [ble, setBle] = useState<{ id: string; nazev: string }[] | null>(null);
  const [busy, setBusy] = useState('');
  const [chyba, setChyba] = useState('');

  const nacti = useCallback(async () => {
    try {
      const [a, b, c, d] = await Promise.all([api.tisk.nastaveni(), api.invoices.setup(), api.tisk.tiskarny(), api.tisk.historie()]);
      setN(a); setInv(b); setTiskarny(c); setHistorie(d); setChyba('');
    } catch (e: any) { setChyba(e.message); }
  }, []);
  useEffect(() => { void nacti(); }, [nacti]);
  useEffect(() => api.on('tisk:bleZarizeni', (p: any) => setBle(Array.isArray(p) ? p : p?.zarizeni ?? [])), []);
  /* Odchod z obrazovky hledání ukončí — jinak by běželo dál */
  useEffect(() => () => { void api.tisk.bleVyber('').catch(() => {}); }, []);

  const uloz = async (patch: Partial<TiskNastaveni>) => {
    try { setN(await api.tisk.ulozNastaveni(patch)); } catch (e: any) { toast(e.message, 'error'); }
  };
  const ulozInv = async (patch: Partial<InvoiceSetup>) => {
    try { setInv(await api.invoices.saveSetup(patch)); } catch (e: any) { toast(e.message, 'error'); }
  };
  const run = async (co: string, prace: () => Promise<void>) => {
    if (busy) return;
    setBusy(co);
    try { await prace(); } catch (e: any) { toast(e.message, 'error'); } finally { setBusy(''); }
  };
  const pridat = async (): Promise<string | null> => {
    try {
      const r = await api.tisk.vyberTiskarnu();
      setTiskarny(await api.tisk.tiskarny());
      return r?.vybrana ?? null;
    } catch (e: any) { toast(e.message, 'error'); return null; }
  };

  if (chyba) return <div className="desc">{chyba}</div>;
  if (!n || !inv) return <div className="desc"><span className="spinner-inline" /> Načítám…</div>;

  const termo = DOPRAVCI.some(d => n.dopravci[d.id].kam === 'termo');
  const archy = [...new Set(DOPRAVCI.filter(d => n.dopravci[d.id].kam === 'a4').map(d => n.dopravci[d.id].arch))];
  const zmenDopravce = (id: DopravceId, patch: Partial<TiskDopravce>) =>
    uloz({ dopravci: { ...n.dopravci, [id]: { ...n.dopravci[id], ...patch } } as Record<DopravceId, TiskDopravce> });
  const tlacitko = (co: string, text: string, prace: () => Promise<void>, zakazano = false) => (
    <button className="ns-radek ns-akce" disabled={!!busy || zakazano} onClick={() => void run(co, prace)}>
      <span className="ns-ikona">{busy === co ? <span className="spinner-inline" /> : <Icon name="printer" size={17} />}</span>
      <span className="ns-text">{text}</span>
    </button>
  );

  return (
    <>
      <div className="ns-nadpis">Faktury</div>
      <div className="ns-blok">
        <label className="ns-radek ns-volba">
          <span className="ns-text">Co s fakturami</span>
          <select value={inv.vystup} onChange={e => void ulozInv({ vystup: e.target.value as InvoiceSetup['vystup'] })}>
            <option value="tiskarna">Vytisknout</option>
            <option value="pdf">Poslat jako PDF</option>
          </select>
        </label>
        {inv.vystup === 'tiskarna' && (
          <>
            <VyberTiskarny nazev="Tiskárna" hodnota={inv.tiskarna} tiskarny={tiskarny}
              onVyber={t => void ulozInv({ tiskarna: t })} onPridat={pridat} />
            <Cislo nazev="Kopie" hodnota={inv.kopie} min={1} max={9} onZmena={k => void ulozInv({ kopie: k })} />
            <label className="ns-radek ns-volba">
              <span className="ns-text">Oboustranně</span>
              <input type="checkbox" checked={inv.oboustranne} onChange={e => void ulozInv({ oboustranne: e.target.checked })} />
            </label>
            {tlacitko('inv', 'Vytisknout zkušební stránku', async () => {
              const r = await api.invoices.zkusebni();
              toast(r.vytisknuto ? 'Zkušební stránka jde na tiskárnu.' : r.poznamka, r.vytisknuto ? undefined : 'info');
            })}
          </>
        )}
      </div>

      <div className="ns-nadpis">Štítky podle dopravce</div>
      <div className="ns-blok">
        {DOPRAVCI.map(d => {
          const c = n.dopravci[d.id];
          const hodnota = c.kam === 'a4' ? `a4:${c.arch}` : c.kam;
          return (
            <div key={d.id}>
              <label className="ns-radek ns-volba">
                <span className="ns-text">{d.nazev}</span>
                <select value={hodnota} onChange={e => {
                  const [kam, arch] = e.target.value.split(':');
                  void zmenDopravce(d.id, { kam: kam as TiskDopravce['kam'], ...(arch ? { arch: arch as ArchId } : {}) });
                }}>
                  <option value="termo">Termotiskárna</option>
                  {ARCHY.map(a => <option key={a.id} value={`a4:${a.id}`}>Arch A4 — {a.nazev}</option>)}
                  <option value="pdf">Jen PDF</option>
                </select>
              </label>
              {d.id === 'zasilkovna' ? (
                <label className="ns-radek ns-volba ns-pod">
                  <span className="ns-text">Velikost štítku</span>
                  <select value={c.velikost} onChange={e => void zmenDopravce(d.id, { velikost: e.target.value as TiskDopravce['velikost'] })}>
                    <option value="A6">A6 · 105 × 148 mm</option>
                    <option value="A7">A7 · 105 × 74 mm</option>
                    <option value="A8">A8 · 50 × 74 mm</option>
                  </select>
                </label>
              ) : null}
            </div>
          );
        })}
        <label className="ns-radek ns-volba">
          <span className="ns-text">Po podání zásilky</span>
          <select value={n.poStazeni} onChange={e => void uloz({ poStazeni: e.target.value as TiskNastaveni['poStazeni'] })}>
            <option value="tisk">Tisknout hned</option>
            <option value="zasobnik">Do zásobníku</option>
          </select>
        </label>
      </div>

      {termo && (
        <>
          <div className="ns-nadpis">Termotiskárna</div>
          <div className="ns-blok">
            <label className="ns-radek ns-volba">
              <span className="ns-text">Připojení</span>
              <select value={n.rezim === 'serial' ? 'bluetooth' : n.rezim} onChange={e => void uloz({ rezim: e.target.value as TiskNastaveni['rezim'] })}>
                <option value="bluetooth">Bluetooth</option>
                <option value="system">Wi-Fi (AirPrint)</option>
                <option value="pdf">Jen PDF</option>
              </select>
            </label>
            {n.rezim === 'system' && (
              <VyberTiskarny nazev="Tiskárna" hodnota={n.tiskarna} tiskarny={tiskarny}
                onVyber={t => void uloz({ tiskarna: t })} onPridat={pridat} />
            )}
            {n.rezim === 'bluetooth' && !ble && (
              <button className="ns-radek" onClick={() => void run('ble', async () => {
                setBle([]);
                try {
                  const out = await api.tisk.bleHledej();
                  if (out) { toast(`Připojeno: ${out.nazev || 'tiskárna'}`); await nacti(); }
                } finally { setBle(null); }
              })}>
                <span className="ns-text">{n.bleNazev || n.bleId ? (n.bleNazev || 'Tiskárna') : 'Najít tiskárnu'}
                  <small>{n.bleNazev || n.bleId ? 'Klepnutím vybereš jinou' : 'Zapni ji a měj ji poblíž'}</small></span>
                <Icon name="search" size={16} />
              </button>
            )}
            {ble && (
              <>
                {ble.length === 0 && <div className="ns-radek"><span className="ns-text"><span><span className="spinner-inline" /> Hledám zařízení v okolí…</span></span></div>}
                {ble.map(d => (
                  <button key={d.id} className="ns-radek" onClick={() => void api.tisk.bleVyber(d.id)}>
                    <span className="ns-ikona"><Icon name="printer" size={17} /></span>
                    <span className="ns-text">{d.nazev}</span>
                  </button>
                ))}
                <button className="ns-radek ns-akce" onClick={() => void api.tisk.bleVyber('')}><span className="ns-text">Zrušit hledání</span></button>
              </>
            )}
            {n.rezim !== 'pdf' && (
              <>
                <Cislo nazev="Šířka štítku" hodnota={n.sirka} min={20} max={120} jednotka="mm" onZmena={v => void uloz({ sirka: v })} />
                <Cislo nazev="Výška štítku" hodnota={n.vyska} min={20} max={300} jednotka="mm" onZmena={v => void uloz({ vyska: v })} />
                {n.rezim !== 'system' && (
                  <>
                    <label className="ns-radek ns-volba">
                      <span className="ns-text">Rozlišení</span>
                      <select value={n.dpi} onChange={e => void uloz({ dpi: Number(e.target.value) })}>
                        <option value={300}>300 dpi (Y428)</option>
                        <option value={203}>203 dpi</option>
                      </select>
                    </label>
                    <Cislo nazev="Sytost (0–15)" hodnota={n.sytost} min={0} max={15} onZmena={v => void uloz({ sytost: v })} />
                    <label className="ns-radek ns-volba">
                      <span className="ns-text">Obrátit barvy<small>Když štítek vyjede s černým podkladem</small></span>
                      <input type="checkbox" checked={n.obratit} onChange={e => void uloz({ obratit: e.target.checked })} />
                    </label>
                  </>
                )}
                {tlacitko('test', 'Vytisknout zkušební štítek', async () => {
                  const r = await api.tisk.zkusebni();
                  toast(r.vytisknuto ? 'Zkušební štítek se tiskne.' : r.poznamka, r.vytisknuto ? undefined : 'info');
                }, n.rezim === 'bluetooth' && !n.bleId && !n.bleNazev)}
              </>
            )}
          </div>
        </>
      )}

      {archy.length > 0 && (
        <>
          <div className="ns-nadpis">Archy A4 se štítky</div>
          <div className="ns-blok">
            <VyberTiskarny nazev="Tiskárna" hodnota={n.a4Tiskarna} tiskarny={tiskarny}
              onVyber={t => void uloz({ a4Tiskarna: t })} onPridat={pridat} />
            {archy.map(arch => (
              <div key={arch} className="ns-radek ns-arch">
                <ArchMapa arch={arch} start={n.archStart[arch] ?? 1} maly onVyber={async p => { setN(await api.tisk.nastavStart(arch, p)); }} />
                <span className="ns-text">Arch {ARCHY.find(a => a.id === arch)?.nazev}
                  <small>{(n.archStart[arch] ?? 1) > 1 ? `Volný od políčka ${n.archStart[arch]}` : 'Začíná se na novém archu'} — klepni na první volné políčko, když to nesedí.</small></span>
              </div>
            ))}
            <Cislo nazev="Posun doprava" hodnota={n.a4PosunX} krok={0.5} min={-20} max={20} jednotka="mm" onZmena={v => void uloz({ a4PosunX: v })} />
            <Cislo nazev="Posun dolů" hodnota={n.a4PosunY} krok={0.5} min={-20} max={20} jednotka="mm" onZmena={v => void uloz({ a4PosunY: v })} />
            {archy.map(arch => <div key={arch}>{tlacitko(`arch-${arch}`, `Zkušební arch ${ARCHY.find(a => a.id === arch)?.nazev}`, async () => {
              const r = await api.tisk.zkusebniArch(arch);
              toast(r.vytisknuto ? 'Zkušební arch se tiskne — přilož ho k archu se štítky proti světlu.' : r.poznamka, r.vytisknuto ? undefined : 'info');
            })}</div>)}
          </div>
        </>
      )}

      {tiskarny.length > 0 && (
        <>
          <div className="ns-nadpis">Uložené tiskárny</div>
          <div className="ns-blok">
            {tiskarny.map(t => (
              <div key={t.nazev} className="ns-radek">
                <span className="ns-ikona"><Icon name="printer" size={17} /></span>
                <span className="ns-text">{t.popis}</span>
                <button className="icon-btn" aria-label={`Odebrat ${t.popis}`} onClick={() => void run('zapomen', async () => {
                  await api.tisk.zapomenTiskarnu(t.nazev);
                  /* Kde byla vybraná, tam se aplikace zase začne ptát */
                  if (inv.tiskarna === t.nazev) await ulozInv({ tiskarna: '' });
                  if (n.tiskarna === t.nazev || n.a4Tiskarna === t.nazev) {
                    await uloz({ ...(n.tiskarna === t.nazev ? { tiskarna: '' } : {}), ...(n.a4Tiskarna === t.nazev ? { a4Tiskarna: '' } : {}) });
                  }
                  await nacti();
                })}><Icon name="x" size={16} /></button>
              </div>
            ))}
          </div>
        </>
      )}

      {historie.length > 0 && (
        <>
          <div className="ns-nadpis">Poslední tisky štítků</div>
          <div className="ns-blok">
            {historie.slice(0, 6).map(u => (
              <div key={u.id} className="ns-radek">
                <span className="ns-text">{u.popis}{u.stitku ? ` · ${u.stitku} ks` : ''}
                  <small>{new Date(u.kdy).toLocaleString('cs-CZ', { day: 'numeric', month: 'numeric', hour: '2-digit', minute: '2-digit' })}{u.chyba ? ` · ${u.chyba}` : ''}</small></span>
                <button className="btn ghost" disabled={!!busy} onClick={() => void run(u.id, async () => {
                  const r = await api.tisk.znovu(u.id);
                  toast(r.vytisknuto ? `Tisknu znovu ${r.vytisknuto} ks.` : r.poznamka, r.vytisknuto ? undefined : 'info');
                })}>{busy === u.id ? <span className="spinner-inline" /> : 'Znovu'}</button>
              </div>
            ))}
          </div>
        </>
      )}
      <div className="desc">Nastavení platí jen pro telefon, Mac má svoje. Štítky PPL a Balíkovny bez API podává Mac —
        do telefonu přijdou přes sdílenou složku a vytisknout jdou i odsud.</div>
    </>
  );
}

/** Totéž jako okno — z Balení, kde se nastavení otevírá nad objednávkami */
export function TiskTelefonuOkno({ onClose }: { onClose: () => void }) {
  return (
    <div className="overlay">
      <div className="modal" role="dialog" aria-label="Tisk">
        <div className="modal-head">
          <span className="modal-title">Tisk</span>
          <span style={{ flex: 1 }} />
          <button className="icon-btn" onClick={onClose} aria-label="Zavřít"><Icon name="x" size={16} /></button>
        </div>
        <div className="modal-body ns-menu"><TiskTelefonu /></div>
      </div>
    </div>
  );
}
