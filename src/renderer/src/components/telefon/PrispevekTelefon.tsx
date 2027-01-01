import { useCallback, useEffect, useRef, useState } from 'react';
import type { IgChannels, IgOverview, IgPost } from '@shared/types';
import { api } from '../../api';
import Icon from '../Icon';
import { Sheet } from '../Sheet';
import { ProduktMedia } from '../instagram/IgProdukty';
import { captionStats, useFilePreview } from '../instagram/IgShared';
import Obrazovka, { Nacitam, usePrace } from './Obrazovka';
import { NahledPrispevku, Volba } from './PlanTelefon';
import { faze, jeTermin, kdy, maMedia, minul, nazevPrispevku, trhyPrispevku } from './prispevekStav';

/**
 * Jeden příspěvek na telefonu, po krocích: obrázek → text → termín → vydat.
 *
 * Všechno je pod sebou na jedné stránce, hotový krok má fajfku a dole je
 * pořád jedno velké tlačítko s tím, co je na řadě.
 */

interface Props {
  overview: IgOverview;
  postId: number | null;
  onPostId: (id: number | null) => void;
  onBack: () => void;
  onVideo: (id: number) => void;
}

/** `2027-01-05 18:00` ↔ hodnota políčka `datetime-local` */
const doPole = (at: string) => at.slice(0, 16).replace(' ', 'T');
const zPole = (v: string) => v.replace('T', ' ');

export default function PrispevekTelefon({ overview, postId, onPostId, onBack, onVideo }: Props) {
  const { busy, run, toast } = usePrace();
  const [p, setP] = useState<IgPost | null>(null);
  const [zadani, setZadani] = useState('');
  const [jazyk, setJazyk] = useState('');
  const [texty, setTexty] = useState<Record<number, string>>({});
  const [trhy, setTrhy] = useState<string[] | null>(null);
  const [fotka, setFotka] = useState<string | null>(null);
  const [okno, setOkno] = useState<'' | 'produkt' | 'termin' | 'vic'>('');
  const [volne, setVolne] = useState<string[]>([]);
  const [kam, setKam] = useState<IgChannels>(() => (overview.accounts.some(a => a.shareFb && a.pageId) ? 'ig+fb' : 'ig'));
  const [varovani, setVarovani] = useState<string[]>([]);
  const mista = useRef<Record<string, HTMLElement | null>>({});

  const mozne = trhyPrispevku(overview);
  const vybraneTrhy = trhy ?? (p?.captions.length ? p.captions.map(c => c.lang) : mozne.map(m => m.lang));

  /* Rozepsané se načtením nesmí přepsat — synchronizace chodí, i když se píše */
  const nacti = useCallback(async (id: number) => {
    const x = await api.ig.post(id);
    if (!x) { onPostId(null); onBack(); return; }
    setP(x);
    setZadani(z => z || x.brief);
    setVarovani(await api.ig.warnings(id).catch(() => []));
  }, [onPostId, onBack]);
  useEffect(() => {
    if (postId == null) return;
    nacti(postId).catch(e => toast(String(e?.message ?? e), 'error'));
    return api.on('ig:changed', () => { void nacti(postId).catch(() => {}); });
  }, [postId, nacti, toast]);

  const existuje = async (): Promise<IgPost> => {
    if (p) return p;
    const novy = await api.ig.createDraft([], zadani, '');
    onPostId(novy.id); setP(novy);
    return novy;
  };
  const ulozZadani = async () => {
    if (!p && !zadani.trim()) return;
    const x = await existuje();
    if (x.brief !== zadani) setP(await api.ig.updateDraft(x.id, { brief: zadani }));
  };
  const soubory = (p?.media ?? []).filter(m => m.path).map(m => m.path);
  const nastavSoubory = async (files: string[]) => {
    const x = await existuje();
    setP(await api.ig.updateDraft(x.id, { files: files.slice(0, 10) }));
    setVarovani(await api.ig.warnings(x.id).catch(() => []));
  };
  const pridejFotky = (odkud: 'fotak' | 'knihovna') => run(odkud, async () => {
    const nove = await api.ig.vyfot(odkud);
    if (nove.length) await nastavSoubory([...soubory, ...nove]);
  });

  const ulozText = async (id: number) => {
    const v = texty[id];
    const c = p?.captions.find(x => x.id === id);
    if (v === undefined || !c || c.text === v) return;
    await api.ig.editCaption(id, v);
    setTexty(({ [id]: _pryc, ...t }) => { void _pryc; return t; });
    await nacti(p!.id);
  };
  const napis = () => run('text', async () => {
    if (!vybraneTrhy.length) throw new Error('Vyber aspoň jeden jazyk.');
    await ulozZadani();
    const x = await existuje();
    if (!zadani.trim() && x.kind !== 'source') throw new Error('Napiš nahoře pár slov, o čem příspěvek je.');
    setP(await api.ig.generate(x.id, vybraneTrhy));
    setTexty({});
    toast('Texty jsou hotové. Přečti si je, než příspěvek schválíš.');
  });
  const napisSam = () => run('sam', async () => {
    await ulozZadani();
    setP(await api.ig.blankCaptions((await existuje()).id, vybraneTrhy));
  });

  const termin = (at: string) => run('termin', async () => {
    const x = await existuje();
    await api.ig.planMove(x.id, at);
    setOkno(''); await nacti(x.id);
  });
  const schval = (ano: boolean) => run('schvalit', async () => {
    for (const id of Object.keys(texty)) await ulozText(Number(id));
    await api.ig.approve(p!.id, ano);
    await nacti(p!.id);
  });
  const naplanuj = (at: string) => run('vydat', async () => {
    setP(await api.ig.naplanuj(p!.id, at, kam));
    if (at) toast(`Naplánováno: ${kdy(at)}.`);
    await nacti(p!.id);
  });
  const vydejHned = () => run('hned', async () => {
    if (!window.confirm(`Zveřejnit teď hned (${p!.captions.map(c => c.lang).join(', ')})?`)) return;
    if (p!.vydat) await api.ig.naplanuj(p!.id, '', kam);
    const r = await api.ig.publishPost(p!.id, null, false, kam);
    toast(r.skipped.length ? r.skipped.join(' · ') : 'Odesílá se. Nech aplikaci chvilku otevřenou.', r.skipped.length ? 'error' : undefined);
    await nacti(p!.id);
  });

  const k = p ? faze(p, overview) : 'foto';
  const popisek = p?.captions.find(c => c.lang === jazyk) ?? p?.captions[0] ?? null;
  const text = popisek ? texty[popisek.id] ?? popisek.text : '';
  const pocty = captionStats(text);
  const zdroj = p?.kind === 'source';
  const vyslo = !!p?.captions.length && p.captions.every(c => c.status === 'published');
  const jdi = (krok: string) => mista.current[krok]?.scrollIntoView({ behavior: 'smooth', block: 'start' });

  const dalsi: Record<string, { nazev: string; co: () => void }> = {
    foto: { nazev: 'Vyfotit', co: () => void pridejFotky('fotak') },
    text: p?.captions.length ? { nazev: 'Dopsat text', co: () => jdi('text') } : { nazev: 'Napsat text', co: () => (zadani.trim() || zdroj ? void napis() : jdi('text')) },
    // Nejdřív k textům; schválit jde až pod nimi
    schvalit: { nazev: 'Přečíst a schválit', co: () => jdi('vydat') },
    vydat: p && jeTermin(p.planAt) && !minul(p.planAt)
      ? { nazev: `Naplánovat na ${kdy(p.planAt)}`, co: () => void naplanuj(p.planAt) }
      : { nazev: 'Vybrat, kdy vyjde', co: () => otevriTermin() }
  };
  const otevriTermin = () => { setOkno('termin'); api.ig.volneTerminy(4).then(setVolne).catch(() => setVolne([])); };

  if (postId != null && !p) return <div className="pt"><Nacitam text="Otevírám…" /></div>;

  const Krok = (id: string, cislo: number, nazev: string, hotovo: boolean, obsah: JSX.Element) => (
    <section className={`pd-krok ${hotovo ? 'hotovo' : ''}`} ref={el => { mista.current[id] = el; }}>
      <h3><span>{hotovo ? <Icon name="check" size={14} /> : cislo}</span>{nazev}</h3>
      {obsah}
    </section>
  );

  return (
    <div className="pd">
      <div className="pd-hlava">
        <button className="btn ghost" onClick={onBack}><Icon name="chevLeft" size={16} /> Zpět</button>
        <b>{p ? nazevPrispevku(p) : 'Nový příspěvek'}</b>
        {p && <button className="icon-btn" onClick={() => setOkno('vic')} aria-label="Další možnosti"><Icon name="dots" size={18} /></button>}
      </div>

      <div className="pd-telo">
        {vyslo && <div className="pd-info ok"><Icon name="check" size={15} /> Tenhle příspěvek už vyšel.</div>}

        {Krok('foto', 1, zdroj ? 'Obrázek z původního příspěvku' : 'Fotka nebo video', !!p && maMedia(p), zdroj ? (
          <div className="pd-zdroj"><NahledPrispevku p={p!} /><p className="desc">Obrázky se přebírají z Instagramu, není potřeba nic přidávat.</p></div>
        ) : (
          <>
            {p?.planIdea && !soubory.length && <div className="pd-napad"><b>Nápad na fotku</b>{p.planIdea}</div>}
            {soubory.length > 0 && (
              <div className="pd-fotky">{soubory.map((s, i) => <Fotka key={s} soubor={s} poradi={soubory.length > 1 ? i + 1 : 0} onClick={() => setFotka(s)} />)}</div>
            )}
            {!!p?.mediaJinde && <div className="pd-info"><Icon name="refresh" size={15} /> {p.mediaJinde}× fotka nebo video je na Macu. Za chvíli se sem stáhne sama.</div>}
            {(p?.videoLangs ?? []).length > 0 && <div className="pd-info ok"><Icon name="play" size={15} /> Hotové video pro: {p!.videoLangs!.join(', ')}</div>}
            <div className="pd-dve">
              <button className="btn primary tn-velke" disabled={!!busy} onClick={() => void pridejFotky('fotak')}><Icon name="camera" size={18} /> {soubory.length ? 'Další fotka' : 'Vyfotit'}</button>
              <button className="btn tn-velke" disabled={!!busy} onClick={() => void pridejFotky('knihovna')}>{busy === 'knihovna' ? <span className="spinner-inline" /> : <Icon name="image" size={17} />} Z telefonu</button>
            </div>
            <div className="pd-dve">
              <button className="btn ghost" onClick={() => setOkno('produkt')}><Icon name="bag" size={15} /> Z e-shopu a AI</button>
              <button className="btn ghost" onClick={() => void run('video', async () => { await ulozZadani(); onVideo((await existuje()).id); })}><Icon name="play" size={15} /> Video s titulky</button>
            </div>
            {soubory.length > 1 && <p className="desc">Klepnutím na fotku ji posuneš nebo odebereš. První se ukáže jako hlavní.</p>}
            {varovani.map(v => <div key={v} className="tn-proc">{v}</div>)}
          </>
        ))}

        {Krok('text', 2, 'Text', !!p?.captions.length && p.captions.every(c => c.text.trim()), (
          <>
            {zdroj ? <div className="pd-napad"><b>Původní text</b>{p!.sourceCaption || 'Původní příspěvek text nemá.'}</div> : (
              <label className="pd-pole">O čem příspěvek je
                <textarea rows={3} value={zadani} onChange={e => setZadani(e.target.value)} onBlur={() => void run('', ulozZadani)}
                  placeholder="Stačí pár slov: nové vínové motýlky, hodí se na ples…" />
              </label>
            )}
            {mozne.length > 1 && (
              <div className="pd-trhy"><span className="pt-popisek">Jazyky</span>
                <div>{mozne.map(m => {
                  const on = vybraneTrhy.includes(m.lang);
                  return <button key={m.lang} className={on ? 'on' : ''} aria-pressed={on} onClick={() => setTrhy(on ? vybraneTrhy.filter(l => l !== m.lang) : [...vybraneTrhy, m.lang])}>{m.label}</button>;
                })}</div>
              </div>
            )}
            {!p?.captions.length ? (
              <>
                <button className="btn primary tn-velke" disabled={!!busy} onClick={() => void napis()}>
                  {busy === 'text' ? <><span className="spinner-inline" /> Píšu texty…</> : <><Icon name="sparkles" size={16} /> Napsat text za mě</>}
                </button>
                <button className="btn ghost" disabled={!!busy} onClick={() => void napisSam()}>Napíšu si ho ručně</button>
              </>
            ) : popisek && (
              <>
                {p.captions.length > 1 && (
                  <div className="lang-switch">{p.captions.map(c => (
                    <button key={c.id} className={`lang-btn ${c.id === popisek.id ? 'active' : ''}`} onClick={() => setJazyk(c.lang)}>{c.lang}{!c.text.trim() && ' ⚠'}</button>
                  ))}</div>
                )}
                <textarea className="pd-text" rows={9} value={text} onChange={e => setTexty(t => ({ ...t, [popisek.id]: e.target.value }))}
                  onBlur={() => void run('', () => ulozText(popisek.id))} placeholder="Sem napiš text" aria-label={`Text ${popisek.lang}`} />
                <div className="pd-pod">
                  <span className={pocty.over ? 'ig-over' : 'desc'}>{pocty.chars} z 2200 znaků</span>
                  {popisek.variants.length > 1 && popisek.variants.map((_, i) => (
                    <button key={i} className={`lang-btn ${i === popisek.chosen && !popisek.edited ? 'active' : ''}`}
                      onClick={() => void run('var', async () => { await api.ig.chooseVariant(popisek.id, i); setTexty({}); await nacti(p.id); })}>{i + 1}. návrh</button>
                  ))}
                </div>
                <button className="btn ghost" disabled={!!busy} onClick={() => void napis()}>{busy === 'text' ? <><span className="spinner-inline" /> Píšu…</> : <><Icon name="sparkles" size={14} /> Napsat znovu a jinak</>}</button>
              </>
            )}
          </>
        ))}

        {Krok('termin', 3, 'Kdy vyjde', !!p && jeTermin(p.planAt) && !minul(p.planAt), (
          <button className="pd-termin" onClick={otevriTermin}>
            <Icon name="calendar" size={18} /><b>{p ? kdy(p.planAt) : 'bez termínu'}</b>
            {p && minul(p.planAt) && !vyslo && <span className="tn-stitek problem">termín minul</span>}<span>Změnit</span>
          </button>
        ))}

        {Krok('vydat', 4, 'Schválit a vydat', k === 'ceka' || vyslo, !p || k === 'foto' || k === 'text' ? (
          <p className="desc">Až bude hotová fotka a text, schválíš to tady.</p>
        ) : (
          <>
            {!p.approved ? (
              <>
                <p className="desc">Přečti si texty ve všech jazycích. Schválením říkáš, že to takhle smí ven.</p>
                <button className="btn primary tn-velke" disabled={!!busy} onClick={() => void schval(true)}><Icon name="check" size={17} /> Schválit</button>
              </>
            ) : (
              <>
                <div className="pd-info ok"><Icon name="check" size={15} /> Schváleno. Když něco změníš, bude potřeba schválit znovu.</div>
                {overview.accounts.some(a => a.pageId) && !p.vydat && (
                  <div className="lang-switch">{([['ig', 'Instagram'], ['ig+fb', 'Instagram i Facebook'], ['fb', 'Jen Facebook']] as const).map(([id, n]) => (
                    <button key={id} className={`lang-btn ${kam === id ? 'active' : ''}`} onClick={() => setKam(id)}>{n}</button>
                  ))}</div>
                )}
                {p.vydat ? (
                  <>
                    <div className={`pd-info ${p.vydani?.chyba ? 'chyba' : 'ok'}`}><Icon name={p.vydani?.chyba ? 'alert' : 'clock'} size={15} />
                      <span><b>Vyjde {kdy(p.vydat.at)}.</b> {p.vydani?.chyba
                        ? `Mac hlásí: ${p.vydani.chyba}`
                        : p.vydani?.zarazeno ? `Vydá ho ${p.vydani.kdo || 'Mac'}, telefon může být vypnutý.`
                          : 'Čeká, až si ho převezme Mac — ten musí být v tu dobu zapnutý.'}</span></div>
                    <button className="btn ghost" disabled={!!busy} onClick={() => void naplanuj('')}>Zrušit naplánování</button>
                  </>
                ) : jeTermin(p.planAt) && !minul(p.planAt) ? (
                  <button className="btn primary tn-velke" disabled={!!busy || !!p.mediaJinde} onClick={() => void naplanuj(p.planAt)}><Icon name="clock" size={17} /> Naplánovat na {kdy(p.planAt)}</button>
                ) : (
                  <button className="btn primary tn-velke" onClick={otevriTermin}><Icon name="clock" size={17} /> Vybrat, kdy vyjde</button>
                )}
                {!vyslo && <button className="btn" disabled={!!busy || !!p.mediaJinde || !overview.accounts.length} onClick={() => void vydejHned()}>{busy === 'hned' ? <span className="spinner-inline" /> : <Icon name="send" size={15} />} Zveřejnit hned</button>}
                {!overview.accounts.length && <div className="tn-proc">Není připojený žádný účet na Instagramu — připojíš ho pod třemi tečkami nahoře.</div>}
                <button className="btn ghost" disabled={!!busy} onClick={() => void schval(false)}>Zrušit schválení</button>
              </>
            )}
          </>
        ))}
      </div>

      {dalsi[k] && !vyslo && (
        <div className="pd-paticka">
          <button className="btn primary tn-velke" disabled={!!busy} onClick={dalsi[k].co}>
            {busy ? <span className="spinner-inline" /> : null} {dalsi[k].nazev} <Icon name="chevRight" size={16} />
          </button>
        </div>
      )}

      {fotka && (
        <Sheet title="Fotka" onClose={() => setFotka(null)}>
          <div className="pt-volby">
            {soubory.indexOf(fotka) > 0 && <Volba ikona="star" nazev="Dát jako první" onClick={() => { setFotka(null); void run('f', () => nastavSoubory([fotka, ...soubory.filter(x => x !== fotka)])); }} />}
            {soubory.indexOf(fotka) > 0 && <Volba ikona="chevLeft" nazev="Posunout dopředu" onClick={() => { const i = soubory.indexOf(fotka); const n = [...soubory]; [n[i - 1], n[i]] = [n[i], n[i - 1]]; void run('f', () => nastavSoubory(n)); }} />}
            {soubory.indexOf(fotka) < soubory.length - 1 && <Volba ikona="chevRight" nazev="Posunout dozadu" onClick={() => { const i = soubory.indexOf(fotka); const n = [...soubory]; [n[i + 1], n[i]] = [n[i], n[i + 1]]; void run('f', () => nastavSoubory(n)); }} />}
            <Volba ikona="trash" nazev="Odebrat z příspěvku" popis="Ve Fotkách v telefonu zůstane" onClick={() => { setFotka(null); void run('f', () => nastavSoubory(soubory.filter(x => x !== fotka))); }} />
          </div>
        </Sheet>
      )}
      {okno === 'produkt' && (
        <Obrazovka nazev="Fotky z e-shopu a od AI" onClose={() => setOkno('')}>
          <ProduktMedia postId={p?.id ?? null} planCode={p?.planCode ?? ''} zadani={zadani} onPridat={async nove => { await nastavSoubory([...soubory, ...nove.filter(n => !soubory.includes(n))]); }} />
        </Obrazovka>
      )}
      {okno === 'termin' && (
        <Sheet title="Kdy má vyjít" onClose={() => setOkno('')}>
          <div className="pt-form">
            {volne.length > 0 && <div><span className="pt-popisek">Nejbližší volné dny</span>
              <div className="pd-volne">{volne.map(v => <button key={v} className="btn" disabled={!!busy} onClick={() => void termin(v)}>{kdy(v)}</button>)}</div></div>}
            <Vlastni vychozi={p?.planAt ?? ''} busy={!!busy} onUloz={v => void termin(v)} />
            {p && jeTermin(p.planAt) && <button className="btn ghost" disabled={!!busy} onClick={() => void termin('')}>Bez termínu</button>}
          </div>
        </Sheet>
      )}
      {okno === 'vic' && p && (
        <Sheet title={nazevPrispevku(p)} onClose={() => setOkno('')}>
          <div className="pt-volby">
            <Volba ikona="check" nazev="Už to vyšlo jinak" popis="Zveřejněno ručně — z plánu zmizí" onClick={() => void run('vyslo', async () => { await api.ig.hromadne([p.id], 'vyslo'); onBack(); })} />
            <Volba ikona="trash" nazev="Smazat příspěvek" onClick={() => void run('smazat', async () => {
              if (!window.confirm('Opravdu smazat? I s textem a fotkami.')) return;
              await api.ig.deletePost(p.id); onBack();
            })} />
          </div>
        </Sheet>
      )}
    </div>
  );
}

function Vlastni({ vychozi, busy, onUloz }: { vychozi: string; busy: boolean; onUloz: (v: string) => void }) {
  const [v, setV] = useState(doPole(vychozi));
  return (
    <label className="pd-pole">Jiný den a hodina
      <input type="datetime-local" value={v} onChange={e => setV(e.target.value)} />
      <button className="btn primary tn-velke" disabled={busy || !v} onClick={e => { e.preventDefault(); onUloz(zPole(v)); }}>Použít</button>
    </label>
  );
}

function Fotka({ soubor, poradi, onClick }: { soubor: string; poradi: number; onClick: () => void }) {
  const src = useFilePreview(soubor);
  return (
    <button className="pd-fotka" onClick={onClick} aria-label="Upravit fotku">
      {src ? <img src={src} alt="" /> : <Icon name={/\.(mp4|mov|m4v)$/i.test(soubor) ? 'play' : 'image'} size={22} />}
      {poradi > 0 && <em>{poradi}</em>}
    </button>
  );
}
