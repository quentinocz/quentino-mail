import { useCallback, useEffect, useMemo, useState } from 'react';
import type { SledovanaZasilka, SledovaniNastaveni, ShipPhase } from '@shared/types';
import { api } from '../api';
import Icon from './Icon';

/**
 * Sledování zásilek — sledovací čísla, kde zásilka je a jestli je číslo
 * v Upgates u objednávky.
 *
 * Patrik (25. 12.): „k zásilkám zajisti načtení sledovacích čísel… kontrolovat,
 * zda bylo již doručeno… import do Upgates k objednávkám, nejprve pomocí CSV,
 * výhledově i přes Upgates API". Čísla chodí sama (API dopravců, štítky,
 * e-shop); tady se dají opravit, zkontrolovat a poslat do Upgates.
 */
const DOPRAVCE: Record<string, string> = { zasilkovna: 'Zásilkovna', ppl: 'PPL', balikovna: 'Balíkovna' };
const FAZE: Record<ShipPhase, string> = {
  pending: 'čeká na předání', transit: 'na cestě', ready: 'k vyzvednutí', delivered: 'doručeno', problem: 'problém', unknown: 'zatím nevím'
};
const FILTRY: { id: string; nazev: string; test: (z: SledovanaZasilka) => boolean }[] = [
  { id: 'vse', nazev: 'Vše', test: () => true },
  { id: 'cesta', nazev: 'Na cestě', test: z => z.faze === 'transit' || z.faze === 'pending' || z.faze === 'unknown' },
  { id: 'ready', nazev: 'K vyzvednutí', test: z => z.faze === 'ready' },
  { id: 'doruceno', nazev: 'Doručeno', test: z => z.faze === 'delivered' },
  { id: 'problem', nazev: 'Problém', test: z => z.faze === 'problem' },
  { id: 'upgates', nazev: 'Chybí v Upgates', test: z => !z.upgatesZpusob }
];

const kdy = (iso: string) => {
  if (!iso) return '';
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? iso : d.toLocaleString('cs-CZ', { day: 'numeric', month: 'numeric', hour: '2-digit', minute: '2-digit' });
};

export default function SledovaniOkno({ toast, onClose }: {
  toast: (text: string, kind?: 'error' | 'info') => void;
  onClose: () => void;
}) {
  const [zalozka, setZalozka] = useState<'zasilky' | 'nastaveni'>('zasilky');
  const [zasilky, setZasilky] = useState<SledovanaZasilka[] | null>(null);
  const [n, setN] = useState<SledovaniNastaveni | null>(null);
  const [filtr, setFiltr] = useState('vse');
  const [hledat, setHledat] = useState('');
  const [vybrane, setVybrane] = useState<Set<string>>(new Set());
  const [busy, setBusy] = useState('');
  const [uprava, setUprava] = useState<{ code: string; cislo: string; nove: string } | null>(null);
  const [nove, setNove] = useState({ code: '', cislo: '' });

  const nacti = useCallback(() => {
    api.sledovani.seznam().then(setZasilky).catch(e => toast(String(e?.message ?? e), 'error'));
  }, [toast]);
  useEffect(() => {
    nacti();
    api.sledovani.nastaveni().then(setN).catch(() => {});
    const a = api.on('sledovani:zmena', () => nacti());
    const b = api.on('sledovani:upgates', (r: any) => { if (r?.poznamka) toast(String(r.poznamka), r.hotovo ? undefined : 'info'); nacti(); });
    return () => { a(); b(); };
  }, [nacti, toast]);

  const klic = (z: SledovanaZasilka) => `${z.code}|${z.cislo}`;
  const viditelne = useMemo(() => {
    const f = FILTRY.find(x => x.id === filtr) ?? FILTRY[0];
    const q = hledat.trim().toLowerCase();
    return (zasilky ?? []).filter(f.test).filter(z => !q
      || z.code.toLowerCase().includes(q) || z.cislo.toLowerCase().includes(q) || z.jmeno.toLowerCase().includes(q));
  }, [zasilky, filtr, hledat]);
  const pocty = useMemo(() => Object.fromEntries(FILTRY.map(f => [f.id, (zasilky ?? []).filter(f.test).length])), [zasilky]);
  const vyber = viditelne.filter(z => vybrane.has(klic(z)));

  const run = async (k: string, fn: () => Promise<void>) => {
    setBusy(k);
    try { await fn(); } catch (e: any) { toast(String(e?.message ?? e), 'error'); } finally { setBusy(''); }
  };

  const zkontrolovat = () => run('kontrola', async () => {
    const cil = vyber.length ? vyber : viditelne.filter(z => z.faze !== 'delivered');
    if (!cil.length) { toast('Není co kontrolovat — vše vybrané je doručené.', 'info'); return; }
    toast(`Zjišťuji stav ${cil.length} zásilek…`, 'info');
    const r = await api.sledovani.zkontroluj(cil.slice(0, 80).map(z => ({ code: z.code, cislo: z.cislo })));
    toast(`Zkontrolováno ${r.zkontrolovano}${r.doruceno ? `, nově doručeno ${r.doruceno}` : ''}${r.chyby ? `, ${r.chyby} se nepodařilo` : ''}.`);
    nacti();
  });

  const doUpgates = () => run('upgates', async () => {
    const kody = vyber.length ? [...new Set(vyber.map(z => z.code))] : undefined;
    const r = await api.sledovani.doUpgates(kody);
    toast(r.poznamka, r.hotovo || !r.pocet ? undefined : 'info');
    nacti();
  });

  const ulozitCsv = () => run('csv', async () => {
    const kody = vyber.length ? [...new Set(vyber.map(z => z.code))] : undefined;
    const r = await api.sledovani.csv(kody);
    if (r) toast(`Uloženo ${r.pocet} sledovacích čísel — ${r.soubor}`);
    else toast('Všechna sledovací čísla už v Upgates jsou.', 'info');
  });

  const ulozCislo = (code: string, cislo: string, puvodni = '') => run('cislo', async () => {
    await api.sledovani.nastavCislo(code.trim(), cislo.trim(), '', puvodni);
    setUprava(null);
    setNove({ code: '', cislo: '' });
    nacti();
  });

  const ulozN = (patch: Partial<SledovaniNastaveni>) => {
    if (!n) return;
    setN({ ...n, ...patch });
    void api.sledovani.ulozNastaveni(patch).then(setN).catch(e => toast(String(e?.message ?? e), 'error'));
  };
  const doUpgatesPocet = (zasilky ?? []).filter(z => !z.upgatesZpusob).length;

  return (
    <div className="overlay" onMouseDown={e => { if (e.target === e.currentTarget && !busy) onClose(); }}>
      <div className="modal sl-modal" role="dialog" aria-label="Sledování zásilek">
        <div className="modal-head">
          <span className="modal-title"><Icon name="truck" size={15} /> Sledování zásilek</span>
          <div className="tabs sl-tabs">
            <button className={`tab ${zalozka === 'zasilky' ? 'active' : ''}`} onClick={() => setZalozka('zasilky')}>Zásilky</button>
            <button className={`tab ${zalozka === 'nastaveni' ? 'active' : ''}`} onClick={() => setZalozka('nastaveni')}>Nastavení</button>
          </div>
          <span style={{ flex: 1 }} />
          <button className="icon-btn" onClick={onClose} aria-label="Zavřít"><Icon name="x" size={16} /></button>
        </div>

        {zalozka === 'zasilky' && (
          <div className="modal-body sl-body">
            <div className="sl-filtry">
              {FILTRY.map(f => (
                <button key={f.id} className={`filter-chip ${filtr === f.id ? 'on' : ''} sl-f-${f.id}`} onClick={() => setFiltr(f.id)}>
                  {f.nazev}{pocty[f.id] ? <span className="sl-n">{pocty[f.id]}</span> : null}
                </button>
              ))}
              <span style={{ flex: 1 }} />
              <input className="sl-hledat" value={hledat} placeholder="Hledat objednávku, číslo, jméno"
                onChange={e => setHledat(e.target.value)} />
            </div>

            {zasilky === null
              ? <p className="desc"><span className="spinner-inline" /> Načítám sledovací čísla…</p>
              : viditelne.length === 0
                ? <p className="desc sl-prazdno">{(zasilky ?? []).length
                  ? 'Tady nic není.'
                  : 'Zatím žádná sledovací čísla. Přibývají sama — při založení zásilky přes API, ze stažených štítků a z e-shopu; dole se dají přidat i ručně.'}</p>
                : (
                  <div className="sl-seznam">
                    <div className="sl-radek sl-hlava">
                      <input type="checkbox" aria-label="Vybrat vše" checked={vyber.length > 0 && vyber.length === viditelne.length}
                        onChange={e => setVybrane(e.target.checked ? new Set(viditelne.map(klic)) : new Set())} />
                      <span>Objednávka</span><span>Sledovací číslo</span><span>Kde je</span><span>Upgates</span><span />
                    </div>
                    {viditelne.map(z => (
                      <div key={klic(z)} className={`sl-radek sl-faze-${z.faze}`}>
                        <input type="checkbox" checked={vybrane.has(klic(z))} aria-label={`Vybrat ${z.code}`}
                          onChange={e => setVybrane(v => { const s = new Set(v); if (e.target.checked) s.add(klic(z)); else s.delete(klic(z)); return s; })} />
                        <span className="sl-obj"><b>{z.code}</b><small>{z.jmeno || '—'}</small></span>
                        <span className="sl-cislo">
                          {uprava && uprava.code === z.code && uprava.cislo === z.cislo
                            ? <span className="sl-uprava">
                                <input autoFocus value={uprava.nove} aria-label="Sledovací číslo"
                                  onChange={e => setUprava({ ...uprava, nove: e.target.value })}
                                  onKeyDown={e => { if (e.key === 'Enter') ulozCislo(z.code, uprava.nove, z.cislo); if (e.key === 'Escape') setUprava(null); }} />
                                <button className="icon-btn" aria-label="Uložit číslo" onClick={() => ulozCislo(z.code, uprava.nove, z.cislo)}><Icon name="check" size={13} /></button>
                              </span>
                            : <>
                                <span className={`sl-dopravce ${z.dopravce}`}>{DOPRAVCE[z.dopravce] ?? (z.dopravce || '?')}</span>
                                {z.url ? <a href={z.url} target="_blank" rel="noreferrer">{z.cislo}</a> : z.cislo}
                                <button className="icon-btn sl-edit" aria-label={`Upravit číslo ${z.code}`} data-tip="Opravit sledovací číslo"
                                  onClick={() => setUprava({ code: z.code, cislo: z.cislo, nove: z.cislo })}><Icon name="pen" size={11} /></button>
                              </>}
                          <small>{z.zdroj}{z.vytvoreno ? ` · ${kdy(z.vytvoreno)}` : ''}</small>
                        </span>
                        <span className="sl-stav">
                          <span className={`sl-faze ${z.faze}`}>{FAZE[z.faze] ?? z.faze}</span>
                          <small title={z.stav}>{z.chyba && !z.stav ? z.chyba : z.stav}{z.stavKdy ? ` · ${z.stavKdy}` : ''}</small>
                        </span>
                        <span className={`sl-upgates ${z.upgatesZpusob ? 'ok' : z.upgatesChyba ? 'chyba' : 'ceka'}`}
                          title={z.upgatesChyba || (z.upgatesKdy ? kdy(z.upgatesKdy) : '')}>
                          {z.upgatesZpusob === 'eshop' ? <><Icon name="check" size={11} /> v e-shopu</>
                            : z.upgatesZpusob ? <><Icon name="check" size={11} /> {z.upgatesZpusob.toUpperCase()}</>
                              : z.upgatesChyba ? 'chyba' : 'čeká'}
                        </span>
                        <button className="icon-btn" aria-label={`Zjistit stav ${z.code}`} data-tip="Zjistit stav teď" disabled={!!busy}
                          onClick={() => run('kontrola', async () => { await api.sledovani.zkontroluj([{ code: z.code, cislo: z.cislo }]); nacti(); })}>
                          <Icon name="refresh" size={12} />
                        </button>
                      </div>
                    ))}
                  </div>
                )}

            <div className="sl-pridat">
              <span className="desc">Přidat ručně:</span>
              <input value={nove.code} placeholder="Objednávka" onChange={e => setNove(v => ({ ...v, code: e.target.value }))} />
              <input value={nove.cislo} placeholder="Sledovací číslo" onChange={e => setNove(v => ({ ...v, cislo: e.target.value }))}
                onKeyDown={e => { if (e.key === 'Enter' && nove.code && nove.cislo) ulozCislo(nove.code, nove.cislo); }} />
              <button className="btn ghost" disabled={!nove.code.trim() || !nove.cislo.trim() || !!busy} onClick={() => ulozCislo(nove.code, nove.cislo)}>
                <Icon name="plus" size={12} /> Přidat
              </button>
            </div>

            <div className="sl-akce">
              <span className="desc">{vyber.length ? `Vybráno ${vyber.length}` : 'Bez výběru platí pro všechny zobrazené'}</span>
              <span style={{ flex: 1 }} />
              <button className="btn ghost" disabled={!!busy} onClick={zkontrolovat}>
                {busy === 'kontrola' ? <span className="spinner-inline" /> : <Icon name="refresh" size={13} />} Zjistit stav
              </button>
              <button className="btn ghost" disabled={!!busy || !doUpgatesPocet} onClick={ulozitCsv}
                data-tip="Uloží CSV pro ruční import objednávek v Upgates">
                <Icon name="download" size={13} /> CSV
              </button>
              <button className="btn primary" disabled={!!busy || !doUpgatesPocet} onClick={doUpgates}
                data-tip={n?.upgates === 'api' ? 'Zapíše sledovací čísla do objednávek přes Upgates API'
                  : 'Otevře import objednávek v administraci a vloží CSV se sledovacími čísly'}>
                {busy === 'upgates' ? <span className="spinner-inline" /> : <Icon name="upload" size={13} />}
                {' '}Do Upgates{doUpgatesPocet ? ` (${vyber.length ? new Set(vyber.filter(z => !z.upgatesZpusob).map(z => z.code)).size : doUpgatesPocet})` : ''}
              </button>
            </div>
          </div>
        )}

        {zalozka === 'nastaveni' && n && (
          <div className="modal-body sl-body sl-nastaveni">
            <div className="field">
              <label>Stav zásilek</label>
              <label className="check-row">
                <input type="checkbox" checked={n.kontrolovat} onChange={e => ulozN({ kontrolovat: e.target.checked })} />
                kontrolovat samo, jestli je doručeno — každých
                <input type="number" min={1} max={24} value={n.hodin} style={{ width: 56, margin: '0 6px' }}
                  onChange={e => ulozN({ hodin: Number(e.target.value) || 3 })} /> h
              </label>
              <div className="desc">Přes API dopravce, kde je (Zásilkovna, PPL, Česká pošta), jinak ze stránky sledování dopravce.
                Doručené se už nekontrolují, ostatní nejdéle 45 dní.</div>
            </div>

            <div className="field">
              <label>Sledovací čísla do Upgates</label>
              <div className="ig-seg">
                <button className={n.upgates === 'csv' ? 'active' : ''} onClick={() => ulozN({ upgates: 'csv' })}>Import CSV v administraci</button>
                <button className={n.upgates === 'api' ? 'active' : ''} onClick={() => ulozN({ upgates: 'api' })}>Upgates API</button>
              </div>
              <div className="desc">
                {n.upgates === 'csv'
                  ? <>Aplikace otevře Objednávky / Import, projde průvodce (CSV · aktualizovat · jednorázově) a vloží soubor.
                    {n.overeno ? ' První import je ověřený.' : ' Poprvé import potvrdíš ty — pak už to aplikace umí sama.'}</>
                  : <>Zapíše čísla rovnou do objednávek (nejvýš 100 naráz). Potřebuje API přístup s právem na objednávky
                    (Nastavení → AI → Upgates).</>}
              </div>
              {n.upgates === 'csv' && (
                <label className="check-row">
                  <input type="checkbox" checked={n.potvrzovat} onChange={e => ulozN({ potvrzovat: e.target.checked })} />
                  import potvrdit sám na pozadí (až po prvním ověřeném)
                </label>
              )}
              <label className="check-row">
                <input type="checkbox" checked={n.auto} onChange={e => ulozN({ auto: e.target.checked })} />
                nová čísla posílat do Upgates samo (pár minut po podání)
              </label>
            </div>

            <div className="field">
              <label>Co se v objednávce změní</label>
              <div className="ig-seg">
                <button className={!n.menitStav ? 'active' : ''} onClick={() => ulozN({ menitStav: false })}>Jen sledovací číslo</button>
                <button className={n.menitStav ? 'active' : ''} onClick={() => ulozN({ menitStav: true })}>Číslo + stav objednávky</button>
              </div>
              {n.menitStav && (
                <div className="field-grid">
                  <div className="field"><label>Stav v Upgates (název)</label>
                    <input value={n.stav} placeholder="např. Odeslaná" onChange={e => setN({ ...n, stav: e.target.value })}
                      onBlur={e => ulozN({ stav: e.target.value })} /></div>
                  <div className="field"><label>ID stavu (jen API, nepovinné)</label>
                    <input value={n.stavId} onChange={e => setN({ ...n, stavId: e.target.value })}
                      onBlur={e => ulozN({ stavId: e.target.value })} /></div>
                </div>
              )}
              {n.menitStav && (
                <label className="check-row">
                  <input type="checkbox" checked={n.emaily} disabled={n.upgates !== 'api'} onChange={e => ulozN({ emaily: e.target.checked })} />
                  poslat zákazníkovi e-mail a SMS o změně stavu {n.upgates !== 'api' ? '(nastavit jde jen u API — import CSV se řídí nastavením e-shopu)' : ''}
                </label>
              )}
            </div>

            <div className="field">
              <label>Adresa importu objednávek</label>
              <input value={n.importUrl} placeholder="zapamatuje se sama po prvním importu"
                onChange={e => setN({ ...n, importUrl: e.target.value })} onBlur={e => ulozN({ importUrl: e.target.value.trim() })} />
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
