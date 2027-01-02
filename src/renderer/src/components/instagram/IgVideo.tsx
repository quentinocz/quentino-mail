import { useState } from 'react';
import type { IgOverview } from '@shared/types';
import type { VidPrechod, VidStyl, VidPozice, VidPomer, VidBarva, VidZarovnani } from '@shared/videoedit';
import {
  osa, textTitulku, potize, cas, vyrez, doladeni, PRECHODY, STYLY, POZICE, POMERY, BARVY, ZAROVNANI, FORMATY,
  formatDef
} from '@shared/videoedit';
import { api } from '../../api';
import Icon from '../Icon';
import { useStrih } from './useStrih';
import { HudbaPanel, KonecPanel, UpravaNalepky, VyberNalepky } from './VidDoplnky';
import { NaObraze, useVelke } from '../telefon/VideoVelke';

/**
 * Střih krátkého videa s titulky pro každý trh.
 *
 * ## Jak je obrazovka poskládaná a proč
 *
 * Pět kroků pod sebou, každý s číslem: **záběry → titulky → zvuk trhu → hudba
 * → vykreslení**. Nic není schované v druhé záložce. Dřívější okno bannerů
 * mělo nahrávání fotek až za druhým proklikem a nikdo ho nenašel; tady je
 * navíc každý krok závislý na předchozím, takže pořadí shora dolů je
 * zároveň postup práce.
 *
 * ## Náhled je ten výsledek, ne obrázek výsledku
 *
 * Titulek v náhledu kreslí **tentýž kód**, který pak vypaluje ffmpeg
 * (`videokresba.ts`), jen na menším plátně. Není to tedy přibližná
 * představa: co je vidět v okně, bude i ve videu. Bez toho by se ladění
 * titulků dělalo naslepo a poznalo by se až v hotovém reelu.
 *
 * ## Co se sdílí a co je zvlášť
 *
 * **Časy titulků jsou pro všechny trhy stejné, texty jiné.** To je
 * podstata celé úspory: časová osa se naladí jednou a pro další trhy
 * se jen přeloží slova. Zvuk a výjimečně i záběry si trh může mít
 * vlastní — ale nemusí, a proto se to nabízí až jako možnost, ne jako
 * další povinné pole.
 */

interface Props {
  overview: IgOverview;
  postId: number | null;
  onBack: () => void;
}

export default function IgVideo({ overview, postId, onBack }: Props) {
  const s = useStrih({ overview, postId });
  const v = useVelke(s, true);
  const [nalepky, setNalepky] = useState(false);
  const {
    p, uloz, trhy, lang, setLang, klipy, vlastniKlipy, rozvrzeni, delka, zvuk, vybrany, setVybrany,
    vybranyKlip, rezim, setRezim, doZaberu, kde, kdeZdroj, skoc, skocVeZdroji, hraje, prehraj,
    prehrajVystrizek, vidA, vidB, zavoj, platno, obal, hlavni, velikostNahledu, setVelikostNahledu,
    pridejKlipy, smazKlip, upravKlip, rez, spolecneKlipy, vlastniKlipyTrhu, tahany, nad, setNad, pust,
    strihRef, strih, zacniStrih, behemStrihu, konecStrihu, snimky, zdrojSnimky, koncovky, snimekV, najeto,
    setNajeto, znelky, setZnelky, znelkyOtevrene, setZnelkyOtevrene, pridejZnelku, prechodMenu,
    setPrechodMenu, pridejTitulek, upravTitulek, textTitulku2, naTitulek, smazTitulek, podrobne, setPodrobne,
    osaRef, zacniTah, behemTahu, konecTahu, pisma, nactiPismo, nahrajPismo, zapisZvuk, vyberZvuk, nahrava,
    zacniNahravat, dokonciNahravani, ffmpeg, prubeh, pracuje, proTrhy, setProTrhy, neprelozene, prelozit,
    vykreslit, ulozNaDisk, ulozVse, nastavFormat, nastavMrizku
  } = s;


  if (!postId) {
    return (
      <div className="ig-pane">
        <p className="desc">Střih videa se otevírá u konkrétního příspěvku.</p>
        <button className="btn ghost" onClick={onBack}>Zpět</button>
      </div>
    );
  }
  if (!p) return <div className="ig-pane"><p className="desc">Načítám…</p></div>;

  const chyby = potize(p, proTrhy.length ? proTrhy : [p.zdroj]);
  /** Spoj, jehož přechod se zrovna nastavuje — panel pod pásem. */
  const spoj = klipy.find(k => k.id === prechodMenu) ?? null;
  const naSekundu = (s: number) => `${(s / Math.max(0.5, delka)) * 100}%`;
  /*
   * Po kolika sekundách značit. U krátkého videa po jedné, u delšího
   * řidčeji — jinak by se čísla slila do šedé kaše.
   */
  const krokZnacek = delka <= 8 ? 1 : delka <= 20 ? 2 : delka <= 45 ? 5 : 10;
  const znacky = Array.from({ length: Math.floor(delka / krokZnacek) + 1 }, (_x, i) => i * krokZnacek);
  const hotovoKolik = Object.keys(p.hotovo ?? {}).length;

  return (
    <div className="ig-pane qv">
      <div className="qv-top">
        <button className="btn ghost" onClick={onBack}><Icon name="chevLeft" size={15} /> Zpět na příspěvek</button>
        <div className="qv-top-t">
          <h2>Video s titulky</h2>
          <span className="desc">
            {klipy.length
              ? `${klipy.length} ${klipy.length === 1 ? 'záběr' : klipy.length < 5 ? 'záběry' : 'záběrů'} · ${cas(delka)} · ${p.titulky.length} ${p.titulky.length === 1 ? 'titulek' : 'titulky'}`
              : 'Začni tím, že přidáš video.'}
          </span>
        </div>
        <button className="btn primary" disabled={!!pracuje || !ffmpeg?.ok || chyby.length > 0} onClick={vykreslit}>
          {pracuje ? pracuje : `Vykreslit pro ${proTrhy.length} trh${proTrhy.length === 1 ? '' : 'y'}`}
        </button>
      </div>

      {ffmpeg && !ffmpeg.ok && (
        <div className="warn-box">
          <b>Bez ffmpegu se video nevykreslí.</b>
          <span>{ffmpeg.note}</span>
        </div>
      )}

      {/*
        * Náhled zůstává u kraje a drží se při rolování.
        *
        * Dřív stál v řadě s časovou osou nahoře: při práci s titulky
        * ve spodní části obrazovky nebyl vidět, takže se po každé změně
        * muselo rolovat nahoru a zpátky. Ladit titulek naslepo je přitom
        * to poslední, co má tahle obrazovka dovolit.
        */}
      <div className={`qv-telo vel-${velikostNahledu}`}>
        <div className="qv-rail">
        <div className="qv-prehravac">
          {/*
            * Dva obrazy nad sebou. Přechod je chvíle, kdy jsou vidět oba
            * záběry naráz — s jedním přehrávačem se ukázat nedá, a právě
            * proto se dřív v náhledu žádný přechod neobjevil.
            */}
          <div className={`qv-obal pomer-${p.pomer.replace(':', '-')} vel-${velikostNahledu}`} ref={obal}
            onClick={rezim === 'zaber' ? () => void prehraj() : undefined}>
            <video ref={vidA} playsInline preload="auto" />
            <video ref={vidB} playsInline preload="auto" style={{ opacity: 0 }} />
            {/* Závoj pro přechod přes černou nebo bílou */}
            <div ref={zavoj} className="qv-zavoj" style={{ opacity: 0 }} />
            <canvas ref={platno} className="qv-titulky" />
            {rezim === 'osa' && klipy.length > 0 && <NaObraze s={s} v={v} />}
            {!hraje && (
              <div className="qv-play"><Icon name="play" size={26} /></div>
            )}
            {rezim === 'zaber' && vybranyKlip && (
              <div className="qv-stitek">Zdroj záběru {klipy.indexOf(vybranyKlip) + 1}</div>
            )}
          </div>
          <div className="qv-ovladani">
            <button className="icon-btn" onClick={() => void prehraj()} title={hraje ? 'Pauza' : 'Přehrát'}>
              <Icon name={hraje ? 'pause' : 'play'} size={16} />
            </button>
            {/*
              * Údaj času říká, čeho se týká. Dřív tu stál čas výsledného
              * videa i ve chvíli, kdy se zkracoval záběr v jeho vlastním
              * čase — a nedalo se poznat, k čemu se „tady" vztahuje.
              */}
            {rezim === 'zaber' && vybranyKlip ? (
              <span className="qv-cas">
                {cas(kdeZdroj)} / {cas(vybranyKlip.zdrojDelka)} <em>ve zdroji</em>
              </span>
            ) : (
              <span className="qv-cas">{cas(kde)} / {cas(delka)} <em>ve videu</em></span>
            )}
            {rezim === 'zaber' && (
              <button className="btn ghost" onClick={() => { setVybrany(null); setRezim('osa'); void skoc(kde); }}>
                Zpět na celé video
              </button>
            )}
            <div className="qv-zvetseni">
              <span className="desc">Náhled</span>
              {(['s', 'm', 'l'] as const).map(v => (
                <button key={v} className={velikostNahledu === v ? 'on' : ''}
                  title={v === 's' ? 'Malý náhled' : v === 'm' ? 'Střední náhled' : 'Velký náhled'}
                  onClick={() => setVelikostNahledu(v)}>
                  {v === 's' ? 'S' : v === 'm' ? 'M' : 'L'}
                </button>
              ))}
            </div>
            <div className="qv-pomery">
              {(Object.keys(POMERY) as VidPomer[]).map(pom => (
                <button key={pom} className={p.pomer === pom ? 'on' : ''} title={POMERY[pom].popis}
                  onClick={() => uloz({ ...p, pomer: pom })}>{POMERY[pom].nazev}</button>
              ))}
            </div>
          </div>
          <p className="desc qv-poznamka">
            {rezim === 'zaber'
              ? 'Náhled ukazuje celý zdrojový soubor. Co z něj zůstane, vybereš úchyty pod ním.'
              : 'Titulky i přechody vidíš tak, jak se vypálí — kreslí a prolíná je náhled stejně jako výsledek.'}
          </p>
        </div>
        </div>

        <div className="qv-kroky">

      {/* ---------- 1 ZÁBĚRY ---------- */}
      <section className="qv-krok">
        <header>
          <span className="qv-cislo">1</span>
          <div>
            <h3>Záběry</h3>
            <p className="desc">
              Postupně za sebou. Táhnutím se přehodí pořadí, kliknutím na spoj se
              nastaví přechod.
            </p>
          </div>
          <div className="qv-akce">
            <button className="btn ghost" onClick={() => void pridejKlipy()}><Icon name="plus" size={14} /> Video</button>
            <button className="btn ghost" onClick={() => setZnelkyOtevrene(v => !v)}>Začátek a konec</button>
          </div>
        </header>

        {znelkyOtevrene && (
          <div className="qv-znelky">
            <KonecPanel s={s} />
            <p className="desc">
              Videa, která se opakují u každého příspěvku — logo na začátek, odkaz na
              e-shop na konec. Nahrají se jednou a pak se jen vkládají.
            </p>
            {znelky.length === 0 && <p className="desc">Zatím žádná znělka.</p>}
            {znelky.map(z => (
              <div className="qv-znelka" key={z.id}>
                <input
                  value={z.nazev}
                  onChange={e => setZnelky(znelky.map(x => (x.id === z.id ? { ...x, nazev: e.target.value } : x)))}
                  onBlur={e => api.ig.stingSave(z.id, { nazev: e.target.value }).then(setZnelky)} />
                <span className="desc">{cas(z.delka)}</span>
                <button className="btn ghost" onClick={() => pridejZnelku(z, 'zacatek')}>Na začátek</button>
                <button className="btn ghost" onClick={() => pridejZnelku(z, 'konec')}>Na konec</button>
                <button className="icon-btn danger" title="Odebrat znělku"
                  onClick={() => api.ig.stingRemove(z.id).then(setZnelky)}>
                  <Icon name="trash" size={14} />
                </button>
              </div>
            ))}
            <button className="btn ghost" onClick={() => api.ig.stingAdd('kamkoli').then(setZnelky)}>
              <Icon name="plus" size={14} /> Nahrát znělku
            </button>
          </div>
        )}

        {lang !== p.zdroj && (
          <div className="qv-vlastni">
            {vlastniKlipy ? (
              <>
                <span><b>{lang}</b> má vlastní záběry. Titulky zůstávají společné.</span>
                <button className="btn ghost" onClick={spolecneKlipy}>Vrátit společné</button>
              </>
            ) : (
              <>
                <span>Záběry jsou společné pro všechny trhy.</span>
                <button className="btn ghost" onClick={vlastniKlipyTrhu}>Jiné video pro {lang}</button>
              </>
            )}
          </div>
        )}

        <div className="qv-pas">
          {klipy.length === 0 && (
            <button className="qv-prazdno" onClick={() => void pridejKlipy()}>
              <Icon name="plus" size={20} />
              <b>Přidat video</b>
              <span>Jedno delší, nebo několik kratších za sebou.</span>
            </button>
          )}
          {klipy.map((k, i) => (
            <div className="qv-spoj-a-klip" key={k.id}>
              {i > 0 && (
                <div className="qv-spoj">
                  {/*
                    * Jen přepínač výběru. Vyskakovací nabídka tu dřív visela
                    * uvnitř pásu, a protože se pás při více záběrech posouvá,
                    * ořízl ji — při třech a víc záběrech se po klepnutí na
                    * spoj nestalo nic viditelného. Volby jsou proto v panelu
                    * pod pásem, kde je na ně místo.
                    */}
                  <button
                    className={`qv-prechod ${k.prechod === 'zadny' ? '' : 'on'} ${prechodMenu === k.id ? 'vybrany' : ''}`}
                    title={PRECHODY[k.prechod].popis}
                    onClick={() => {
                      setPrechodMenu(prechodMenu === k.id ? null : k.id);
                      setVybrany(null);
                    }}>
                    {k.prechod === 'zadny' ? '✂' : '◑'}
                    <em>{PRECHODY[k.prechod].nazev}</em>
                  </button>
                </div>
              )}
              <div
                className={`qv-klip ${vybrany === k.id ? 'on' : ''} ${nad === k.id ? 'over' : ''} ${k.znelka ? 'znelka' : ''}`}
                draggable
                onDragStart={() => { tahany.current = k.id; }}
                onDragOver={e => { e.preventDefault(); setNad(k.id); }}
                onDragLeave={() => setNad(n => (n === k.id ? null : n))}
                onDrop={e => { e.preventDefault(); pust(k.id); }}
                onClick={() => {
                  setVybrany(k.id);
                  setPrechodMenu(null);
                  // Výběr záběru = práce s jeho zdrojem, ne s celou osou
                  void doZaberu(k);
                }}>
                {/*
                  * Pořadí, značka a koš mají vlastní řádek. Dřív stálo číslo
                  * i koš nad textem napevno a dlouhý název souboru se s nimi
                  * překrýval — a názvy z telefonu dlouhé bývají.
                  */}
                <div className="qv-klip-hlava">
                  <span className="qv-klip-c">{i + 1}</span>
                  {k.znelka && <em className="qv-znacka">znělka</em>}
                  <button className="icon-btn danger" title="Odebrat záběr"
                    onClick={e => { e.stopPropagation(); smazKlip(k.id); }}>
                    <Icon name="trash" size={13} />
                  </button>
                </div>
                <b title={souborNazev(k.soubor)}>{souborNazev(k.soubor)}</b>
                <span className="desc">{cas(k.do - k.od)}</span>
              </div>
            </div>
          ))}
        </div>

        {spoj && (
          <div className="qv-strih">
            <div className="qv-strih-hlava">
              <b>Přechod mezi {klipy.indexOf(spoj)} a {klipy.indexOf(spoj) + 1}</b>
              <span className="desc">{PRECHODY[spoj.prechod].popis}</span>
              <button className="btn ghost" onClick={() => setPrechodMenu(null)}>Hotovo</button>
            </div>
            <div className="qv-prechody">
              {(Object.keys(PRECHODY) as VidPrechod[]).map(druh => (
                <button key={druh} className={`qv-prechod-volba ${spoj.prechod === druh ? 'on' : ''}`}
                  onClick={() => upravKlip(spoj.id, { prechod: druh })}>
                  <b>{PRECHODY[druh].nazev}</b>
                  <span>{PRECHODY[druh].popis}</span>
                </button>
              ))}
            </div>
            {spoj.prechod !== 'zadny' && (
              <label className="qv-prechod-delka">
                <span>Délka přechodu <b>{spoj.prechodDelka.toFixed(1)} s</b> — o tolik bude video kratší</span>
                <input type="range" min={0.2} max={2} step={0.1} value={spoj.prechodDelka}
                  onChange={e => upravKlip(spoj.id, { prechodDelka: Number(e.target.value) })} />
              </label>
            )}
          </div>
        )}

        {vybranyKlip && !spoj && (
          <div className="qv-strih">
            <div className="qv-strih-hlava">
              <b>Záběr {klipy.indexOf(vybranyKlip) + 1}</b>
              <span className="desc">
                Ze zdroje dlouhého {cas(vybranyKlip.zdrojDelka)} zůstane{' '}
                <b>{cas(vybranyKlip.do - vybranyKlip.od)}</b>
                {' '}({cas(vybranyKlip.od)} – {cas(vybranyKlip.do)})
              </span>
              <label className="qv-ticho"><input type="checkbox" checked={!!vybranyKlip.ticho} onChange={e => upravKlip(vybranyKlip.id, { ticho: e.target.checked })} /> Ztlumit záběr</label>
              <button className="btn ghost" onClick={() => void prehrajVystrizek(vybranyKlip)}>
                <Icon name="play" size={13} /> Přehrát výstřižek
              </button>
            </div>

            {/*
              * Celý zdroj v jednom pásu: co se vyhodí, je ztlumené, co
              * zůstane, je světlé a ohraničené úchyty. Dva nezávislé
              * posuvníky se nedaly přečíst — nebylo z nich poznat, který
              * kus videa vlastně projde.
              */}
            <div className="qv-vystrizek" ref={strihRef}
              onPointerMove={behemStrihu} onPointerUp={konecStrihu} onPointerLeave={konecStrihu}
              onClick={e => {
                if (strih.current) return;
                const r = (e.currentTarget as HTMLElement).getBoundingClientRect();
                const kdy = ((e.clientX - r.left) / r.width) * Math.max(0.1, vybranyKlip.zdrojDelka);
                skocVeZdroji(kdy);
              }}>
              {(zdrojSnimky[vybranyKlip.id] ?? []).length > 0 && (
                <div className="qv-snimky qv-snimky-zdroj" aria-hidden="true">
                  {zdrojSnimky[vybranyKlip.id].map((src, j) => <img key={j} src={src} alt="" />)}
                </div>
              )}
              {/* Zahozené části — ztlumené, ať je vidět, co se nepoužije */}
              <div className="qv-vystrizek-mimo"
                style={{ left: 0, width: `${(vybranyKlip.od / Math.max(0.1, vybranyKlip.zdrojDelka)) * 100}%` }} />
              <div className="qv-vystrizek-mimo"
                style={{ left: `${(vybranyKlip.do / Math.max(0.1, vybranyKlip.zdrojDelka)) * 100}%`, right: 0 }} />
              <div className="qv-vystrizek-vybrano"
                style={{
                  left: `${(vybranyKlip.od / Math.max(0.1, vybranyKlip.zdrojDelka)) * 100}%`,
                  width: `${((vybranyKlip.do - vybranyKlip.od) / Math.max(0.1, vybranyKlip.zdrojDelka)) * 100}%`
                }} />
              {rezim === 'zaber' && (
                <div className="qv-hlava qv-hlava-zdroj"
                  style={{ left: `${(kdeZdroj / Math.max(0.1, vybranyKlip.zdrojDelka)) * 100}%` }} />
              )}
              <button className="qv-vystrizek-uchop" title="Začátek záběru"
                style={{ left: `${(vybranyKlip.od / Math.max(0.1, vybranyKlip.zdrojDelka)) * 100}%` }}
                onPointerDown={e => zacniStrih(e, 'od')} />
              <button className="qv-vystrizek-uchop" title="Konec záběru"
                style={{ left: `${(vybranyKlip.do / Math.max(0.1, vybranyKlip.zdrojDelka)) * 100}%` }}
                onPointerDown={e => zacniStrih(e, 'do')} />
            </div>
            <div className="qv-vystrizek-popis">
              <span>0:00,0</span>
              <span>{cas(vybranyKlip.zdrojDelka)}</span>
            </div>

            {/*
              * Snímek v místě střihu. Posouvat úchyt podle čísel znamená
              * hádat, čím záběr začne a skončí — tady je to vidět, a je
              * u toho tlačítko, které hranici nastaví podle přehrávače.
              */}
            <div className="qv-konce">
              <div className="qv-konec-snimek">
                <span className="qv-konec-popis">Začíná na {cas(vybranyKlip.od)}</span>
                {koncovky[`${vybranyKlip.id}:od`]
                  ? <img src={koncovky[`${vybranyKlip.id}:od`]} alt="" />
                  : <div className="qv-konec-prazdno">načítám snímek…</div>}
                <button className="btn ghost" onClick={() => rez('od')}>Začátek tady</button>
              </div>
              <div className="qv-konec-snimek">
                <span className="qv-konec-popis">Končí na {cas(vybranyKlip.do)}</span>
                {koncovky[`${vybranyKlip.id}:do`]
                  ? <img src={koncovky[`${vybranyKlip.id}:do`]} alt="" />
                  : <div className="qv-konec-prazdno">načítám snímek…</div>}
                <button className="btn ghost" onClick={() => rez('do')}>Konec tady</button>
              </div>
              <div className="qv-konec-snimek qv-konec-rozdelit">
                <span className="qv-konec-popis">Rozdělit v {cas(kdeZdroj)}</span>
                {koncovky[`${vybranyKlip.id}:ted`]
                  ? <img src={koncovky[`${vybranyKlip.id}:ted`]} alt="" />
                  : <div className="qv-konec-prazdno">posuň náhled</div>}
                <button className="btn ghost" onClick={() => rez('rozdelit')}>Rozdělit tady</button>
              </div>
            </div>

            {/*
              * Výřez. Natáčí se na šířku, publikuje na výšku — automatický
              * ořez ze středu trefí půlku kravaty a kus zdi. Náhled ukazuje
              * přesně to, co se vypálí, takže se dá zarovnat okem.
              */}
            <div className="qv-vyrez">
              <label>
                Přiblížení <b>{vyrez(vybranyKlip).zoom.toFixed(2)}×</b>
                <input type="range" min={1} max={3} step={0.05} value={vyrez(vybranyKlip).zoom}
                  onChange={e => upravKlip(vybranyKlip.id, { zoom: Number(e.target.value) })} />
              </label>
              <label>
                Posun vodorovně
                <input type="range" min={-1} max={1} step={0.02} value={vyrez(vybranyKlip).x}
                  disabled={vyrez(vybranyKlip).zoom <= 1}
                  onChange={e => upravKlip(vybranyKlip.id, { posunX: Number(e.target.value) })} />
              </label>
              <label>
                Posun svisle
                <input type="range" min={-1} max={1} step={0.02} value={vyrez(vybranyKlip).y}
                  disabled={vyrez(vybranyKlip).zoom <= 1}
                  onChange={e => upravKlip(vybranyKlip.id, { posunY: Number(e.target.value) })} />
              </label>
              <button className="btn ghost"
                onClick={() => upravKlip(vybranyKlip.id, { zoom: 1, posunX: 0, posunY: 0 })}>
                Celý záběr
              </button>
            </div>
          </div>
        )}
      </section>

      {/* ---------- 2 TITULKY ---------- */}
      <section className="qv-krok">
        <header>
          <span className="qv-cislo">2</span>
          <div>
            <h3>Titulky a samolepky</h3>
            <p className="desc">
              Časy jsou pro všechny trhy stejné, text jiný. Nastav je jednou
              v {jazykNazev(trhy, p.zdroj)} a zbytek nech přeložit.
            </p>
          </div>
        </header>

        <div className="qv-osa-box">
          <div className="qv-osa-hlava">
            <b>Časová osa</b>
            <span className="desc">Klepnutím do osy se náhled přesune, tlačítkem vznikne titulek v tom místě.</span>
            <button className="btn ghost" onClick={() => pridejTitulek()} disabled={klipy.length === 0}>
              <Icon name="plus" size={14} /> Titulek tady
            </button>
            <button className="btn ghost" onClick={() => setNalepky(!nalepky)} disabled={klipy.length === 0}>
              <Icon name="plus" size={14} /> Samolepka
            </button>
          </div>

          {nalepky && <div className="qv-znelky"><VyberNalepky s={s} onVybrano={n => { setNalepky(false); setPodrobne(n.id); naTitulek(n); }} /></div>}
          {/*
            * Měřítko nad osou. Bez něj byla osa jen dva pruhy beze jmen
            * a bez čísel — nedalo se z ní odhadnout, v které sekundě co
            * je, a tím pádem ani kam titulek patří.
            */}
          <div className="qv-osa-ramec">
            <div className="qv-osa-jmena">
              <span>Záběry</span>
              <span>Titulky</span>
              {!!p.nalepky?.length && <span>Samolepky</span>}
            </div>

            <div className="qv-osa-plocha">
              <div className="qv-stupnice">
                {znacky.map(z => (
                  <i key={z} style={{ left: naSekundu(z) }}><em>{cas(z)}</em></i>
                ))}
              </div>

              <div className="qv-osa" ref={osaRef}
                onPointerMove={e => {
                  behemTahu(e);
                  const box = osaRef.current;
                  if (!box) return;
                  const r = box.getBoundingClientRect();
                  const podil = Math.max(0, Math.min(1, (e.clientX - r.left) / r.width));
                  setNajeto({ cas: podil * delka, podil });
                }}
                onPointerLeave={() => setNajeto(null)}
                onPointerUp={konecTahu}
                onClick={e => {
                  const box = osaRef.current;
                  if (!box) return;
                  const r = box.getBoundingClientRect();
                  setRezim('osa');
                  setVybrany(null);
                  void skoc(((e.clientX - r.left) / r.width) * delka);
                }}>
                <div className="qv-vrstva qv-vrstva-klipy">
                  {klipy.map((k, i) => (
                    <div key={k.id}
                      className={`qv-blok ${vybrany === k.id ? 'on' : ''} ${k.znelka ? 'znelka' : ''}`}
                      style={{ left: naSekundu(rozvrzeni.místa[i].start), width: naSekundu(rozvrzeni.místa[i].delka) }}
                      title={`${souborNazev(k.soubor)} · ${cas(rozvrzeni.místa[i].delka)}`}>
                      {(snimky[k.id] ?? []).length > 0 && (
                        <div className="qv-snimky" aria-hidden="true">
                          {snimky[k.id].map((src, j) => <img key={j} src={src} alt="" />)}
                        </div>
                      )}
                      <span className="qv-blok-popis">
                        {i + 1}
                        {k.znelka ? ' · znělka' : ''}
                      </span>
                      {/* Překryv přechodu — proto je video kratší než součet záběrů */}
                      {rozvrzeni.místa[i].prechod > 0 && (
                        <em className="qv-prolnuti" style={{ width: naSekundu(rozvrzeni.místa[i].prechod) }}>
                          <b>{PRECHODY[k.prechod].nazev}</b>
                        </em>
                      )}
                    </div>
                  ))}
                </div>
                <div className="qv-vrstva qv-vrstva-titulky">
                  {p.titulky.map(t => (
                    <div key={t.id}
                      className={`qv-tit ${t.pozice} ${podrobne === t.id ? 'on' : ''}`}
                      style={{ left: naSekundu(t.od), width: naSekundu(Math.max(0.3, t.do - t.od)) }}
                      onPointerDown={e => zacniTah(e, t, 'celý')}
                      onClick={e => {
                        e.stopPropagation();
                        setPodrobne(t.id);
                        naTitulek(t);
                      }}
                      title={`${textTitulku(t, lang, p.zdroj) || 'bez textu'} · ${cas(t.od)}–${cas(t.do)}`}>
                      <i className="qv-uchop od" onPointerDown={e => zacniTah(e, t, 'od')} />
                      <span>{textTitulku(t, lang, p.zdroj) || '—'}</span>
                      <i className="qv-uchop do" onPointerDown={e => zacniTah(e, t, 'do')} />
                    </div>
                  ))}
                  {p.titulky.length === 0 && (
                    <span className="qv-osa-prazdno">Zatím žádný titulek — klepni do osy a přidej ho tlačítkem výš.</span>
                  )}
                </div>
                {!!p.nalepky?.length && (
                  <div className="qv-vrstva qv-vrstva-nalepky">
                    {p.nalepky.map(n => (
                      <div key={n.id} className={`qv-tit ${podrobne === n.id ? 'on' : ''}`} style={{ left: naSekundu(n.od), width: naSekundu(Math.max(0.3, n.do - n.od)) }}
                        onPointerDown={e => zacniTah(e, n, 'celý')} onClick={e => { e.stopPropagation(); setPodrobne(n.id); naTitulek(n); }} title={`${cas(n.od)}–${cas(n.do)}`}>
                        <i className="qv-uchop od" onPointerDown={e => zacniTah(e, n, 'od')} />
                        <span>{n.emoji ?? (n.obrazek && s.obrazky[n.obrazek] ? <img src={s.obrazky[n.obrazek].src} alt="" /> : '▣')}</span>
                        <i className="qv-uchop do" onPointerDown={e => zacniTah(e, n, 'do')} />
                      </div>
                    ))}
                  </div>
                )}
                {/*
                  * Snímek pod kurzorem. Hledat místo klikáním znamená
                  * pokaždé přeskočit přehrávač a ztratit, kde se zrovna
                  * bylo — takhle je vidět, co v tom místě je, ještě než
                  * se klepne.
                  */}
                {najeto && klipy.length > 0 && (
                  <div className="qv-najeto" style={{ left: `${najeto.podil * 100}%` }}>
                    {snimekV(najeto.cas)
                      ? <img src={snimekV(najeto.cas)} alt="" />
                      : <div className="qv-najeto-prazdno" />}
                    <b>{cas(najeto.cas)}</b>
                  </div>
                )}
                {/* Hlava s časem: kde přesně náhled stojí */}
                <div className="qv-hlava" style={{ left: naSekundu(kde) }}>
                  <b>{cas(kde)}</b>
                </div>
              </div>
            </div>
          </div>
        </div>

        {v.nalepka && (
          <div className="qv-nalepka">
            <b>Samolepka {v.nalepka.emoji ?? ''}</b><span className="desc">Myší ji na videu posuneš, tahem za kraje v ose změníš čas.</span>
            <UpravaNalepky s={s} n={v.nalepka} />
            <button className="btn ghost danger" onClick={() => v.smaz(v.nalepka!)}><Icon name="trash" size={14} /> Smazat samolepku</button>
          </div>
        )}
        {/*
          * Jazyk se přepíná velkým, ne záložkou mezi ostatními. Je to
          * nejčastější úkon celé obrazovky a zároveň jediné místo, kde
          * se dá splést trh — text napsaný do špatného jazyka se pozná
          * až na hotovém videu.
          */}
        <div className="qv-jazyky">
          {trhy.map(t => {
            const kolik = p.titulky.filter(x => textTitulku(x, t.lang, '').trim()).length;
            const hotovo = p.titulky.length > 0 && kolik === p.titulky.length;
            return (
              <button key={t.lang}
                className={`qv-jazyk ${lang === t.lang ? 'on' : ''} ${hotovo ? 'hotovo' : ''}`}
                style={{ '--trh': t.color } as React.CSSProperties}
                onClick={() => setLang(t.lang)}>
                <b>{t.lang}</b>
                <span>{t.label || t.lang}</span>
                {t.lang === p.zdroj
                  ? <em className="qv-jazyk-zdroj">zdroj</em>
                  : <em className={hotovo ? 'ok' : ''}>{kolik} / {p.titulky.length}</em>}
              </button>
            );
          })}
        </div>

        {/*
          * Překlad se nabízí tam, kde chybí — ne v hlavičce kroku. Tlačítko
          * „přeložit" dává smysl ve chvíli, kdy se člověk přepne na trh
          * a vidí prázdná pole; nahoře u nadpisu ho hledal jinde.
          */}
        {p.titulky.length > 0 && (() => {
          const chybi = p.titulky.filter(x => !textTitulku(x, lang, '').trim()).length;
          if (lang === p.zdroj) {
            return neprelozene.length > 0 ? (
              <div className="qv-jazyk-stav">
                <span>
                  Zdrojový jazyk. Nepřeložené trhy: <b>{neprelozene.join(', ')}</b>
                </span>
                <button className="btn primary" disabled={!!pracuje}
                  onClick={() => void prelozit(neprelozene)}>
                  Přeložit do ostatních trhů
                </button>
              </div>
            ) : (
              <div className="qv-jazyk-stav ok">
                <span>Zdrojový jazyk. Všechny trhy mají titulky přeložené.</span>
              </div>
            );
          }
          return chybi > 0 ? (
            <div className="qv-jazyk-stav">
              <span>
                V trhu <b>{lang}</b> {chybi === p.titulky.length ? 'zatím nejsou titulky' : `chybí ${chybi} z ${p.titulky.length} titulků`}
                {' '}— vypálí se místo nich {p.zdroj}.
              </span>
              <button className="btn primary" disabled={!!pracuje} onClick={() => void prelozit([lang])}>
                Přeložit do {lang}
              </button>
              {neprelozene.length > 1 && (
                <button className="btn ghost" disabled={!!pracuje}
                  onClick={() => void prelozit(neprelozene)}>
                  Přeložit všechny trhy
                </button>
              )}
            </div>
          ) : (
            <div className="qv-jazyk-stav ok">
              <span>Trh <b>{lang}</b> má přeložené všechny titulky.</span>
            </div>
          );
        })()}

        {p.titulky.length === 0 && (
          <p className="desc">
            Žádný titulek. Přidej ho tlačítkem u časové osy — objeví se v místě, kde
            stojí přehrávač.
          </p>
        )}

        {/*
          * Písmo pro celý projekt. Styl určuje tloušťku, obtah a umístění,
          * písmo je na tom nezávislé — firemní písmo se často liší od
          * toho, co má aplikace, a nahrát ho jde rovnou odsud.
          */}
        <div className="qv-pismo">
          <label>
            Písmo titulků
            <select value={p.pismo || ''}
              onChange={e => { uloz({ ...p, pismo: e.target.value }); void nactiPismo(e.target.value); }}>
              <option value="">Montserrat (písmo aplikace)</option>
              {pisma.map(f => (
                <option key={f.soubor} value={f.nazev}>{f.nazev}{f.vlastni ? ' (vlastní)' : ''}</option>
              ))}
            </select>
          </label>
          <button className="btn ghost" onClick={() => void nahrajPismo()}>Nahrát vlastní písmo</button>
          <span className="desc">
            {pisma.length ? `Z počítače: ${pisma.length} písem.` : 'Písma z počítače se načítají…'}
          </span>
        </div>

        <div className="qv-titulky-list">
          {[...p.titulky].sort((a, b) => a.od - b.od).map((t, i) => {
            const text = t.texty?.[lang] ?? '';
            const zeZdroje = !text.trim() && !!textTitulku(t, lang, p.zdroj);
            return (
              /*
                * Klepnutí kamkoli na řádek přesune náhled na ten titulek.
                * Jinak se text psal naslepo: v náhledu stál jiný okamžik
                * videa a jak titulek vypadá, se poznalo až po vykreslení.
                */
              <div className={`qv-tit-radek ${rezim === 'osa' && kde >= t.od && kde <= t.do ? 'nyni' : ''}`} key={t.id}
                onPointerDown={() => naTitulek(t)}>
                <span className="qv-tit-c">{i + 1}</span>
                <div className="qv-tit-cas">
                  <input type="number" step={0.1} min={0} max={delka} value={round1(t.od)}
                    onChange={e => upravTitulek(t.id, { od: Math.min(Number(e.target.value), t.do - 0.2) })} />
                  <em>→</em>
                  <input type="number" step={0.1} min={0} max={delka} value={round1(t.do)}
                    onChange={e => upravTitulek(t.id, { do: Math.max(Number(e.target.value), t.od + 0.2) })} />
                </div>
                <div className="qv-tit-text">
                  <textarea
                    rows={2}
                    value={text}
                    placeholder={zeZdroje ? `Nepřeloženo — použije se ${p.zdroj}` : 'Text titulku, klidně s emoji'}
                    onFocus={() => naTitulek(t)}
                    onChange={e => textTitulku2(t, e.target.value)} />
                  {zeZdroje && <em className="qv-tit-zdroj">Vypálí se {p.zdroj}: „{textTitulku(t, lang, p.zdroj)}"</em>}
                </div>
                <div className="qv-tit-vzhled">
                  <select value={t.styl} onChange={e => upravTitulek(t.id, { styl: e.target.value as VidStyl })}
                    title={STYLY[t.styl].popis}>
                    {(Object.keys(STYLY) as VidStyl[]).map(s => (
                      <option key={s} value={s}>{STYLY[s].nazev}</option>
                    ))}
                  </select>
                  <select value={t.pozice} onChange={e => upravTitulek(t.id, { pozice: e.target.value as VidPozice })}>
                    {(Object.keys(POZICE) as VidPozice[]).map(s => (
                      <option key={s} value={s}>{POZICE[s]}</option>
                    ))}
                  </select>
                </div>
                <div className="qv-tit-btns">
                  <button className="icon-btn" title="Přeskočit na titulek" onClick={() => void skoc(t.od)}>
                    <Icon name="play" size={13} />
                  </button>
                  {/*
                    * Podrobnosti jsou schované, ale na jedno klepnutí.
                    * Styl dává společný vzhled; tohle je výjimka pro jeden
                    * titulek — delší věta, světlý záběr, posun nad ovládání
                    * přehrávače. Mít to rozbalené u všech by z deseti řádků
                    * udělalo nepřehlednou zeď.
                    */}
                  <button className={`icon-btn ${podrobne === t.id ? 'on' : ''}`} title="Víc možností"
                    onClick={() => setPodrobne(podrobne === t.id ? null : t.id)}>
                    <Icon name="sliders" size={13} />
                  </button>
                  <button className="icon-btn danger" title="Smazat titulek" onClick={() => smazTitulek(t.id)}>
                    <Icon name="trash" size={13} />
                  </button>
                </div>

                {podrobne === t.id && (
                  <div className="qv-tit-vic">
                    <label>
                      Velikost <b>{Math.round(doladeni(t).velikost * 100)} %</b>
                      <input type="range" min={0.7} max={1.5} step={0.05} value={doladeni(t).velikost}
                        onChange={e => upravTitulek(t.id, { velikost: Number(e.target.value) })} />
                    </label>
                    <label>
                      Svislé doladění <b>{doladeni(t).posunY === 0 ? 'žádné' : `${Math.round(doladeni(t).posunY * 100)} %`}</b>
                      <input type="range" min={-0.25} max={0.25} step={0.01} value={doladeni(t).posunY}
                        onChange={e => upravTitulek(t.id, { posunY: Number(e.target.value) })} />
                    </label>
                    <label>
                      Barva
                      <select value={doladeni(t).barva}
                        onChange={e => upravTitulek(t.id, { barva: e.target.value as VidBarva })}>
                        {(Object.keys(BARVY) as VidBarva[]).map(b => (
                          <option key={b} value={b}>{BARVY[b].nazev}</option>
                        ))}
                      </select>
                    </label>
                    <label>
                      Vodorovné doladění <b>{doladeni(t).posunX === 0 ? 'žádné' : `${Math.round(doladeni(t).posunX * 100)} %`}</b>
                      <input type="range" min={-0.4} max={0.4} step={0.01} value={doladeni(t).posunX}
                        onChange={e => upravTitulek(t.id, { posunX: Number(e.target.value) })} />
                    </label>
                    <label>
                      Zarovnání
                      <select value={doladeni(t).zarovnani}
                        onChange={e => upravTitulek(t.id, { zarovnani: e.target.value as VidZarovnani })}>
                        {(Object.keys(ZAROVNANI) as VidZarovnani[]).map(z => (
                          <option key={z} value={z}>{ZAROVNANI[z]}</option>
                        ))}
                      </select>
                    </label>
                    <label>
                      Písmo jen pro tenhle titulek
                      <select value={t.pismo || ''}
                        onChange={e => {
                          upravTitulek(t.id, { pismo: e.target.value });
                          void nactiPismo(e.target.value);
                        }}>
                        <option value="">Jako celý projekt</option>
                        {pisma.map(f => (
                          <option key={f.soubor} value={f.nazev}>{f.nazev}{f.vlastni ? ' (vlastní)' : ''}</option>
                        ))}
                      </select>
                    </label>
                    <button className="btn ghost" onClick={() => upravTitulek(t.id,
                      { velikost: 1, posunY: 0, posunX: 0, barva: 'auto', zarovnani: 'stred', pismo: '' })}>
                      Zpět podle stylu
                    </button>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </section>

      {/* ---------- 3 ZVUK ---------- */}
      <section className="qv-krok">
        <header>
          <span className="qv-cislo">3</span>
          <div>
            <h3>Zvuk pro {lang}</h3>
            <p className="desc">
              Každý trh může mít vlastní — třeba mluvené slovo ve svém jazyce.
              Bez nastavení se použije zvuk z videa.
            </p>
          </div>
        </header>

        <div className="qv-zvuk">
          <div className="qv-volby">
            {([['original', 'Zvuk z videa'], ['soubor', 'Namluvený nebo vlastní'], ['ticho', 'Ztlumit video']] as const).map(([druh, label]) => (
              <button key={druh} className={`qv-volba ${zvuk.druh === druh ? 'on' : ''}`}
                onClick={() => zapisZvuk({ druh })}>{label}</button>
            ))}
          </div>

          {zvuk.druh === 'soubor' && (
            <div className="qv-zvuk-detail">
              <div className="qv-zvuk-rada">
                <button className="btn ghost" onClick={vyberZvuk}>Vybrat soubor</button>
                {nahrava
                  ? <button className="btn danger" onClick={dokonciNahravani}>● Zastavit nahrávání</button>
                  : <button className="btn ghost" onClick={zacniNahravat}>Nahrát mikrofonem</button>}
                {zvuk.soubor && <span className="desc">{souborNazev(zvuk.soubor)}</span>}
              </div>
              {zvuk.soubor && (
                <>
                  <label>
                    Od <b>{cas(zvuk.od ?? 0)}</b>
                    <input type="range" min={0} max={Math.max(1, zvuk.zdrojDelka ?? delka)} step={0.1}
                      value={zvuk.od ?? 0}
                      onChange={e => zapisZvuk({ od: Math.min(Number(e.target.value), (zvuk.do ?? delka) - 0.5) })} />
                  </label>
                  <label>
                    Do <b>{cas(zvuk.do ?? delka)}</b>
                    <input type="range" min={0} max={Math.max(1, zvuk.zdrojDelka ?? delka)} step={0.1}
                      value={zvuk.do ?? delka}
                      onChange={e => zapisZvuk({ do: Math.max(Number(e.target.value), (zvuk.od ?? 0) + 0.5) })} />
                  </label>
                  <label>
                    Hlasitost <b>{Math.round((zvuk.hlasitost ?? 1) * 100)} %</b>
                    <input type="range" min={0} max={1.5} step={0.05} value={zvuk.hlasitost ?? 1}
                      onChange={e => zapisZvuk({ hlasitost: Number(e.target.value) })} />
                  </label>
                  <p className="desc">
                    Vybraný úsek je {cas(Math.max(0, (zvuk.do ?? delka) - (zvuk.od ?? 0)))}, video {cas(delka)}.
                    {(zvuk.do ?? delka) - (zvuk.od ?? 0) < delka - 0.2
                      ? ' Zbytek videa doběhne v tichu.'
                      : ' Přesah se ustřihne a na konci zvuk doznívá.'}
                  </p>
                </>
              )}
            </div>
          )}
        </div>
      </section>

      {/* ---------- 4 HUDBA ---------- */}
      <section className="qv-krok">
        <header><span className="qv-cislo">4</span><div><h3>Hudba a hlasitost</h3><p className="desc">Hudba hraje pod celým videem ve všech trzích. Poměr si poslechneš v náhledu.</p></div></header>
        <HudbaPanel s={s} />
      </section>

      {/* ---------- 5 VYKRESLENÍ ---------- */}
      <section className="qv-krok">
        <header>
          <span className="qv-cislo">5</span>
          <div>
            <h3>Vykreslení a publikace</h3>
            <p className="desc">
              Pro každý vybraný trh vznikne vlastní soubor s jeho titulky a přiloží
              se k příspěvku. Publikace se pak spouští v příspěvku jako u fotek.
            </p>
          </div>
        </header>

        <div className="qv-trhy">
          {trhy.map(t => {
            const zaskrtnuto = proTrhy.includes(t.lang);
            const hotovo = p.hotovo?.[t.lang];
            const kolikTextu = p.titulky.filter(x => textTitulku(x, t.lang, '').trim()).length;
            return (
              <label key={t.lang} className={`qv-trh ${zaskrtnuto ? 'on' : ''}`}>
                <input type="checkbox" checked={zaskrtnuto}
                  onChange={e => setProTrhy(e.target.checked
                    ? [...proTrhy, t.lang]
                    : proTrhy.filter(x => x !== t.lang))} />
                <b>{t.lang}</b>
                <span className="desc">
                  {kolikTextu === 0 && p.titulky.length > 0
                    ? `bez překladu — vypálí se ${p.zdroj}`
                    : `${kolikTextu} z ${p.titulky.length} titulků`}
                </span>
                {prubeh[t.lang] != null && prubeh[t.lang] < 100 && (
                  <div className="qv-pruh"><i style={{ width: `${prubeh[t.lang]}%` }} /></div>
                )}
                {hotovo && (
                  <div className="qv-hotovo-radek">
                    <em className="qv-hotovo">hotovo {cas(hotovo.delka)}</em>
                    {/* Klepnutí na uložení nesmí přehodit zaškrtnutí trhu */}
                    <button className="btn ghost" title="Uložit video do počítače"
                      onClick={e => { e.preventDefault(); e.stopPropagation(); void ulozNaDisk(t.lang); }}>
                      Uložit
                    </button>
                    <button className="icon-btn" title="Ukázat ve složce"
                      onClick={e => {
                        e.preventDefault(); e.stopPropagation();
                        if (postId) api.ig.videoReveal(postId, t.lang);
                      }}>
                      <Icon name="folder" size={13} />
                    </button>
                  </div>
                )}
              </label>
            );
          })}
        </div>

        <label className="qv-mrizka">
          <input type="checkbox" checked={p.doMrizky !== false}
            onChange={e => nastavMrizku(e.target.checked)} />
          <span>
            <b>Objevit se i v mřížce profilu</b>
            {/* Jedno video Instagram publikuje vždycky jako reel — v mřížce se
                ukáže, jen když se to řekne. Tvářit se, že jde vybrat mezi
                „příspěvkem" a „reelem", by bylo zavádějící. */}
            <em>Video se publikuje jako reel. Bez zaškrtnutí zůstane jen v reelech, ne v mřížce.</em>
          </span>
        </label>

        {/*
          * Formát výstupu. Není to kosmetika: na Instagram projde
          * spolehlivě jen H.264 v MP4, kdežto na web je WebM poloviční
          * a HEVC udělá z téhož videa menší soubor, který ale starší
          * zařízení nepřehrají. Proto je u každé volby napsané, kam se
          * hodí, a u těch mimo Instagram i varování.
          */}
        <div className="qv-format">
          <b>Formát výstupu</b>
          <div className="qv-format-volby">
            {FORMATY.map(f => (
              <button key={f.id} className={formatDef(p.format).id === f.id ? 'on' : ''}
                title={f.popis}
                onClick={() => nastavFormat(f.id)}>
                {f.nazev}
              </button>
            ))}
          </div>
          <em className="desc">
            {formatDef(p.format).popis}
            {!formatDef(p.format).proInstagram && ' Na Instagram tohle neposílej — převede si to sám a hůř.'}
          </em>
        </div>

        {chyby.length > 0 && (
          <div className="warn-box">
            <b>Než se dá vykreslit:</b>
            {chyby.slice(0, 4).map((ch, i) => <span key={i}>{ch}</span>)}
          </div>
        )}

        <div className="qv-konec">
          <button className="btn primary" disabled={!!pracuje || !ffmpeg?.ok || chyby.length > 0} onClick={vykreslit}>
            {pracuje || 'Vykreslit videa'}
          </button>
          {pracuje && <button className="btn ghost" onClick={() => api.ig.videoStop()}>Zastavit</button>}
          {/*
            * Uložení do počítače je rovnocenná cesta ven, ne drobnost
            * schovaná u jednoho trhu: hotová videa se často jen stahují
            * a publikují se jindy nebo jinde.
            */}
          {hotovoKolik > 0 && (
            <button className="btn ghost" onClick={ulozVse}>
              <Icon name="download" size={14} /> Uložit {hotovoKolik === 1 ? 'video' : 'videa'} do počítače
            </button>
          )}
          {hotovoKolik > 0 && (
            <button className="btn ghost" onClick={onBack}>
              Zpět na příspěvek — {hotovoKolik} {hotovoKolik === 1 ? 'video je' : 'videa jsou'} přiložená
            </button>
          )}
        </div>
      </section>
        </div>
      </div>
    </div>
  );
}

function souborNazev(cesta: string): string {
  return (cesta || '').split(/[\\/]/).pop() || 'video';
}

function round1(v: number): number {
  return Math.round(v * 10) / 10;
}

function jazykNazev(trhy: { lang: string; label?: string }[], lang: string): string {
  return trhy.find(t => t.lang === lang)?.label || lang;
}
