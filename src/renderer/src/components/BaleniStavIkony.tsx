import { useState } from 'react';
import type { BaleniStav } from '@shared/types';
import { api } from '../api';
import Icon from './Icon';

/**
 * Čtyři ikonky u objednávky v Balení — kde je objednávka na cestě z balírny.
 *
 * Patrik (26. 12.): „ikonky, které budou znázorňovat, zda byla/nebyla již
 * podána k dopravci, nestažena/stažena/vytištěna faktura, nevytištěn/
 * vytištěn štítek, v e-shopu je/není sledovací číslo… aby na první pohled
 * bylo jasné, co znázorňují".
 *
 * Pořadí je stejné jako tlačítka v liště (Faktury → Podat → Štítky →
 * Sledování) a ikony taky: dokument, nákladák (dopravce), čárový kód
 * (štítek), krabice (zásilka, kterou zákazník sleduje). Patrik (26. 12.):
 * „štítek dává větší smysl jako čárový kód… dopravce nějaký nákladák
 * a sledování zásilky zase nějaká krabice". Barva
 * říká stav, stejně u všech čtyř: přerušovaný rámeček = ještě ne, modrá =
 * stažené, čeká na tisk, fialová = v zásobníku, zelená s fajfkou = hotovo,
 * oranžová s vykřičníkem = chybí, je potřeba něco udělat. Bublina u každé
 * ikonky řekne totéž slovy, s časem a číslem.
 */
export type StavTon = 'ne' | 'pripraveno' | 'zasobnik' | 'hotovo' | 'pozor' | 'netyka';

export interface StavIkona {
  klic: 'faktura' | 'podano' | 'stitek' | 'eshop';
  ikona: string;
  ton: StavTon;
  text: string;
}

export const DRUHY: { klic: StavIkona['klic']; ikona: string; nazev: string }[] = [
  { klic: 'faktura', ikona: 'fileText', nazev: 'Faktura' },
  { klic: 'podano', ikona: 'truck', nazev: 'Podáno dopravci' },
  { klic: 'stitek', ikona: 'barcode', nazev: 'Štítek' },
  { klic: 'eshop', ikona: 'package', nazev: 'Sledování v e-shopu' }
];

export const TONY: { ton: StavTon; nazev: string; tip: string }[] = [
  { ton: 'ne', nazev: 'ještě ne', tip: 'Přerušovaný rámeček: tenhle krok ještě neproběhl' },
  { ton: 'pripraveno', nazev: 'staženo', tip: 'Modrá: faktura nebo štítek je stažený, ještě nevytištěný' },
  { ton: 'zasobnik', nazev: 'v zásobníku', tip: 'Fialová: štítek čeká v zásobníku na společný tisk' },
  { ton: 'hotovo', nazev: 'hotovo', tip: 'Zelená s fajfkou: hotovo (vytištěno, podáno, číslo je v e-shopu)' },
  { ton: 'pozor', nazev: 'chybí', tip: 'Oranžová s vykřičníkem: tady něco chybí — v bublině je co' }
];

const DOPRAVCE: Record<string, string> = { zasilkovna: 'Zásilkovny', ppl: 'PPL', balikovna: 'Balíkovny' };
const kdy = (iso: string) => {
  if (!iso) return '';
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? '' : d.toLocaleString('cs-CZ', { day: 'numeric', month: 'numeric', hour: '2-digit', minute: '2-digit' });
};
const s = (x: string) => (x ? ` ${x}` : '');
const JAK_ESHOP: Record<string, string> = { csv: 'zapsané importem CSV', api: 'zapsané přes API Upgates', eshop: 'bylo tam už z e-shopu' };

/** Ze stavu objednávky čtyři ikonky s barvou a popiskem */
export function ikonyStavu(st: BaleniStav | undefined): StavIkona[] {
  if (!st) return DRUHY.map(d => ({ klic: d.klic, ikona: d.ikona, ton: 'netyka' as const, text: `${d.nazev}: načítám…` }));
  const u = st.dopravce ? ` u ${DOPRAVCE[st.dopravce] ?? st.dopravce}` : '';
  const nepodava = st.bezDopravce === 'nepodava' && !st.podano;

  const faktura: StavIkona = { klic: 'faktura', ikona: 'fileText', ...({
    zadna: { ton: 'ne' as const, text: 'Faktura: ještě není vystavená' },
    nestazena: { ton: 'ne' as const, text: `Faktura${s(st.fakturaCislo)}: ještě nestažená` },
    stazena: { ton: 'pripraveno' as const, text: `Faktura${s(st.fakturaCislo)}: stažená, ještě nevytištěná` },
    pdf: { ton: 'pripraveno' as const, text: `Faktura${s(st.fakturaCislo)}: uložená do PDF${s(kdy(st.fakturaKdy))} — jestli se z PDF vytiskla, aplikace neví` },
    vytistena: { ton: 'hotovo' as const, text: `Faktura${s(st.fakturaCislo)}: vytištěná${s(kdy(st.fakturaKdy))}${st.fakturaKde ? ` na ${st.fakturaKde}` : ''}` }
  }[st.faktura]) };

  const podano: StavIkona = { klic: 'podano', ikona: 'truck', ...(
    st.podano ? { ton: 'hotovo' as const, text: `Podáno${u}${s(kdy(st.podanoKdy))}${st.podanoJak ? ` — ${st.podanoJak}` : ''}` }
      : nepodava ? { ton: 'netyka' as const, text: 'Podání: tahle doprava se dopravci nepodává (osobní odběr nebo jiný dopravce)' }
        : st.bezDopravce === 'nevi' ? { ton: 'pozor' as const, text: 'Podání: aplikace nepozná dopravce — přiřaď druh dopravy (ozubené kolečko → Dopravci)' }
          : { ton: 'ne' as const, text: `Podání: ještě nepodaná${u}` }) };

  const stitek: StavIkona = { klic: 'stitek', ikona: 'barcode', ...(
    st.stitek === 'vytisteny' ? { ton: 'hotovo' as const, text: `Štítek: vytištěný${s(kdy(st.stitekKdy))}` }
      : st.stitek === 'zasobnik' ? { ton: 'zasobnik' as const, text: 'Štítek: stažený, čeká v zásobníku na společný tisk' }
        : st.stitek === 'stazeny' ? { ton: 'pripraveno' as const, text: `Štítek: stažený${s(kdy(st.stitekKdy))}, ještě nevytištěný` }
          : nepodava ? { ton: 'netyka' as const, text: 'Štítek: netýká se (zásilka se nepodává)' }
            : st.podano ? { ton: 'ne' as const, text: 'Štítek: aplikace ho zatím nemá — Vytisknout štítky ho stáhne od dopravce' }
              : { ton: 'ne' as const, text: 'Štítek: zatím žádný — vznikne při podání' }) };

  const eshop: StavIkona = { klic: 'eshop', ikona: 'package', ...(
    st.vEshopu ? { ton: 'hotovo' as const, text: `Sledovací číslo${s(st.cislo)} je v e-shopu (${JAK_ESHOP[st.vEshopuJak] ?? 'zapsané'}${st.vEshopuKdy ? ` ${kdy(st.vEshopuKdy)}` : ''})` }
      : st.cislo ? { ton: 'pozor' as const, text: `Sledovací číslo ${st.cislo} ještě není v e-shopu — Sledování → Do Upgates` }
        : nepodava ? { ton: 'netyka' as const, text: 'Sledovací číslo: netýká se (zásilka se nepodává)' }
          : st.podano ? { ton: 'ne' as const, text: 'Sledovací číslo: aplikace ho zatím nezná (doplní se ze štítku nebo od dopravce)' }
            : { ton: 'ne' as const, text: 'Sledovací číslo: zatím žádné — vznikne při podání' }) };

  return [faktura, podano, stitek, eshop];
}

export function StavZnak({ ton, ikona, size = 12, tip }: { ton: StavTon; ikona: string; size?: number; tip?: string }) {
  return (
    <span className={`pk-stav ${ton}`} data-tip={tip} aria-label={tip} role={tip ? 'img' : undefined}>
      <Icon name={ikona} size={size} />
      {ton === 'hotovo' && <span className="pk-stav-znak"><Icon name="check" size={7} /></span>}
      {ton === 'pozor' && <span className="pk-stav-znak pozor">!</span>}
    </span>
  );
}

/** Ikonky jedné objednávky (v pravé části řádku) */
export default function BaleniStavIkony({ stav }: { stav: BaleniStav | undefined }) {
  return (
    <span className="pk-stavy">
      {ikonyStavu(stav).map(i => <StavZnak key={i.klic} ton={i.ton} ikona={i.ikona} tip={i.text} />)}
    </span>
  );
}

/** Legenda nad seznamem: co je která ikonka a co znamená barva */
export function LegendaStavu({ onSkryt }: { onSkryt: () => void }) {
  return (
    <div className="pk-legenda" aria-label="Legenda ikonek u objednávek">
      <div className="pk-legenda-radek">
        {DRUHY.map(d => (
          <span key={d.klic} className="pk-legenda-i"><Icon name={d.ikona} size={12} /> {d.nazev}</span>
        ))}
        <button className="pk-legenda-skryt" onClick={onSkryt} aria-label="Skrýt legendu"
          data-tip="Skrýt legendu — co ikonka znamená, řekne i bublina po najetí myší">
          <Icon name="x" size={11} />
        </button>
      </div>
      <div className="pk-legenda-radek">
        {TONY.map(t => (
          <span key={t.ton} className="pk-legenda-i" data-tip={t.tip}>
            <span className={`pk-stav mini ${t.ton}`}>
              {t.ton === 'hotovo' && <span className="pk-stav-znak"><Icon name="check" size={6} /></span>}
              {t.ton === 'pozor' && <span className="pk-stav-znak pozor">!</span>}
            </span>
            {t.nazev}
          </span>
        ))}
      </div>
    </div>
  );
}

/* ---------- Stav objednávky na první pohled (štítek vpravo nahoře v kartě) ---------- */

/**
 * Patrik (26. 12.): „zamysli se nad celou kartou objednávky… ať jde lépe na
 * první pohled vidět i stav objednávky, zda je doručena atp."
 *
 * Jedno slovo vpravo nahoře v kartě, barvou podle toho, co se s objednávkou
 * má dít: fialová = práce (zabalit), oranžová = čeká se na někoho
 * (platba, vyzvednutí), zelená = připraveno, modrá = jede, šedá s fajfkou =
 * hotovo, červená = problém / storno. U odeslaných rozhoduje dopravce
 * (sledování), ne e-shop — ten se dozví o doručení pozdě nebo vůbec.
 */
export type TonKarty = 'todo' | 'unpaid' | 'packed' | 'pending' | 'transit' | 'ready' | 'delivered' | 'problem' | 'canceled';
export interface StavKarty { ton: TonKarty; text: string; ikona: string; tip: string }

const denMesic = (iso: string) => {
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? '' : `${d.getDate()}. ${d.getMonth() + 1}.`;
};

export function stavKarty(
  faze: 'unpaid' | 'todo' | 'packed' | 'sent' | 'delivered' | 'canceled',
  st: BaleniStav | undefined,
  kusy: { hotovo: number; celkem: number },
  eshopStav: string | null
): StavKarty {
  const sled = st?.sledovani ?? null;
  const zEshopu = eshopStav ? ` · v e-shopu „${eshopStav}"` : '';
  const zDopravce = sled?.stav ? ` · dopravce: ${sled.stav}${sled.stavKdy ? ` (${kdy(sled.stavKdy)})` : ''}` : '';
  if (faze === 'canceled') return { ton: 'canceled', text: 'Storno', ikona: 'ban', tip: `Zrušená, vrácená nebo reklamovaná${zEshopu}` };
  if (faze === 'unpaid') return { ton: 'unpaid', text: 'Čeká na platbu', ikona: 'clock', tip: `Nezaplacená — nebalit, dokud peníze nedorazí${zEshopu}` };
  if (faze === 'todo') {
    if (sled && sled.faze !== 'unknown' && sled.faze !== 'pending') {
      /* E-shop ještě neví, ale dopravce už zásilku veze */
      return stavZeSledovani(sled, zEshopu);
    }
    return kusy.hotovo > 0
      ? { ton: 'todo', text: `Balí se ${kusy.hotovo}/${kusy.celkem}`, ikona: 'package', tip: `Rozbalená práce: ${kusy.hotovo} z ${kusy.celkem} ks v krabici${zEshopu}` }
      : { ton: 'todo', text: 'K zabalení', ikona: 'package', tip: `Zaplacená, čeká na zabalení${zEshopu}` };
  }
  if (faze === 'packed') {
    if (sled && sled.faze !== 'unknown') return stavZeSledovani(sled, zEshopu);
    return st?.podano
      ? { ton: 'packed', text: 'Zabaleno, podáno', ikona: 'check', tip: `Zabalená a podaná u dopravce — čeká na předání${zEshopu}` }
      : { ton: 'packed', text: 'Zabaleno', ikona: 'check', tip: `Zabalená, ještě nepodaná u dopravce${zEshopu}` };
  }
  if (sled && sled.faze !== 'unknown') return stavZeSledovani(sled, zEshopu);
  if (faze === 'delivered') return { ton: 'delivered', text: 'Doručeno', ikona: 'check', tip: `Doručená nebo vyzvednutá${zEshopu}${zDopravce}` };
  return { ton: 'transit', text: 'Odesláno', ikona: 'truck', tip: `Předaná dopravci; kde je teď, aplikace zatím neví${zEshopu}` };
}

function stavZeSledovani(sled: NonNullable<BaleniStav['sledovani']>, zEshopu: string): StavKarty {
  const hlaska = sled.stav ? `Dopravce: ${sled.stav}${sled.stavKdy ? ` (${kdy(sled.stavKdy)})` : ''}` : 'Podle sledování zásilky';
  switch (sled.faze) {
    case 'delivered': {
      const d = denMesic(sled.dorucenoKdy || sled.stavKdy);
      return { ton: 'delivered', text: d ? `Doručeno ${d}` : 'Doručeno', ikona: 'check', tip: `${hlaska}${zEshopu}` };
    }
    case 'ready': return { ton: 'ready', text: 'K vyzvednutí', ikona: 'pin', tip: `Čeká na výdejním místě — ${hlaska}${zEshopu}` };
    case 'transit': return { ton: 'transit', text: 'Na cestě', ikona: 'truck', tip: `${hlaska}${zEshopu}` };
    case 'problem': return { ton: 'problem', text: 'Problém', ikona: 'alert', tip: `${hlaska}${zEshopu}` };
    case 'pending': return { ton: 'pending', text: 'Podáno', ikona: 'truck', tip: `Podaná, dopravce ji ještě nepřevzal — ${hlaska}${zEshopu}` };
    default: return { ton: 'transit', text: 'Odesláno', ikona: 'truck', tip: `${hlaska}${zEshopu}` };
  }
}

/** Krátký řádek ze sledování do karty („Předáno k doručení · dnes 9:12") */
export function radekSledovani(st: BaleniStav | undefined): string {
  const sled = st?.sledovani;
  if (!sled) return st?.podano ? (st.cislo ? `Zásilka ${st.cislo}` : 'Podaná — číslo zatím není') : '';
  if (sled.stav) return `${sled.stav}${sled.stavKdy ? ` · ${kdy(sled.stavKdy)}` : ''}`;
  return `Zásilka ${sled.cislo} · stav ještě nezjištěn`;
}

const NAZEV_FAZE: Record<string, string> = {
  pending: 'Podáno, čeká na převzetí', transit: 'Na cestě', ready: 'Čeká na vyzvednutí',
  delivered: 'Doručeno', problem: 'Problém', unknown: 'Stav zatím nezjištěn'
};
const DOPRAVCE_NAZEV: Record<string, string> = { zasilkovna: 'Zásilkovna', ppl: 'PPL', balikovna: 'Balíkovna' };

/**
 * Sledování zásilky v kartě i v detailu: kde zásilka je, poslední hláška
 * dopravce, odkaz na sledování, „Zjistit teď" a zápis čísla do e-shopu.
 */
export function SledovaniInfo({ code, stav, onZmena, onOtevritSledovani, toast }: {
  code: string;
  stav: BaleniStav | undefined;
  onZmena: () => void;
  onOtevritSledovani: () => void;
  toast: (text: string, kind?: any) => void;
}) {
  const [busy, setBusy] = useState('');
  const sled = stav?.sledovani ?? null;
  const cislo = sled?.cislo || stav?.cislo || '';
  const run = async (klic: string, fn: () => Promise<void>) => {
    setBusy(klic);
    try { await fn(); } catch (e: any) { toast(e.message, 'error'); } finally { setBusy(''); onZmena(); }
  };
  if (!stav) return <div className="sl-info"><span className="desc">Načítám…</span></div>;
  if (!cislo) {
    return (
      <div className="sl-info" onClick={e => e.stopPropagation()}>
        <span className="desc">{stav.podano
          ? 'Zásilka je podaná, ale sledovací číslo aplikace zatím nezná — doplní se ze štítku nebo od dopravce.'
          : stav.bezDopravce === 'nepodava' ? 'Tahle doprava se dopravci nepodává — sledování není.' : 'Sledovací číslo vznikne při podání zásilky.'}</span>
        {stav.podano && <button className="btn ghost sl-info-btn" onClick={onOtevritSledovani}><Icon name="package" size={12} /> Sledování…</button>}
      </div>
    );
  }
  const faze = sled?.faze ?? 'unknown';
  return (
    <div className="sl-info" onClick={e => e.stopPropagation()}>
      <div className="sl-info-hlava">
        <span className={`sl-info-faze ${faze}`}>{NAZEV_FAZE[faze] ?? faze}</span>
        <span className="sl-info-cislo" data-tip="Sledovací číslo — klikni a zkopíruje se"
          onClick={() => { void navigator.clipboard?.writeText(cislo.replace(/\s+/g, '')); toast('Sledovací číslo zkopírováno.'); }}>
          {DOPRAVCE_NAZEV[sled?.dopravce ?? stav.dopravce ?? ''] ?? ''} <b>{cislo}</b>
        </span>
      </div>
      {sled?.stav
        ? <div className="sl-info-hlaska">{sled.stav}{sled.stavKdy && <span> · {kdy(sled.stavKdy)}</span>}</div>
        : <div className="sl-info-hlaska desc">{sled?.chyba ? `Stav se nepodařilo zjistit: ${sled.chyba}` : 'Stav u dopravce zatím nezjištěn.'}</div>}
      <div className="sl-info-radek">
        <span className="desc">{sled?.kontrolaKdy ? `zkontrolováno ${kdy(sled.kontrolaKdy)}` : 'zatím nekontrolováno'}</span>
        <span style={{ flex: 1 }} />
        <button className="btn ghost sl-info-btn" disabled={!!busy}
          onClick={() => void run('zjistit', async () => {
            const r = await api.sledovani.zkontroluj([{ code, cislo }]);
            toast(r.chyby ? 'Stav se u dopravce nepodařilo zjistit.' : r.doruceno ? 'Doručeno.' : 'Stav zásilky obnoven.', r.chyby ? 'error' : undefined);
          })}>
          {busy === 'zjistit' ? <span className="spinner-inline" /> : <Icon name="refresh" size={12} />} Zjistit teď
        </button>
        {sled?.url && (
          <button className="btn ghost sl-info-btn" onClick={() => void api.shell.openUrl(sled.url)} data-tip="Stránka sledování u dopravce">
            <Icon name="globe" size={12} /> U dopravce
          </button>
        )}
      </div>
      <div className="sl-info-radek">
        {stav.vEshopu
          ? <span className="sl-info-ok"><Icon name="check" size={11} /> Číslo je u objednávky v e-shopu — zákazník ho uvidí</span>
          : <>
              <span className="sl-info-chybi"><Icon name="alert" size={11} /> V e-shopu číslo chybí</span>
              <span style={{ flex: 1 }} />
              <button className="btn ghost sl-info-btn" disabled={!!busy}
                onClick={() => void run('upgates', async () => {
                  const r = await api.sledovani.doUpgates([code]);
                  toast(r.poznamka || (r.hotovo ? 'Zapsáno do Upgates.' : 'Import do Upgates připraven.'));
                })}>
                {busy === 'upgates' ? <span className="spinner-inline" /> : <Icon name="upload" size={12} />} Zapsat do e-shopu
              </button>
            </>}
      </div>
    </div>
  );
}
