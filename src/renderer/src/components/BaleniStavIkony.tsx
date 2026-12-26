import type { BaleniStav } from '@shared/types';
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
