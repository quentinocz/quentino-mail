import { cekej } from './most';
import { odkaz, type ZjistenyStav } from '../main/sledovani';

const DOPRAVCE: Record<string, string> = { zasilkovna: 'packeta', ppl: 'ppl', balikovna: 'cpost' };

/**
 * Stav zásilky na telefonu: stránka dopravce, čtená týmž kódem jako u karty
 * objednávky (OrderTrack.swift). Rozhraní dopravců s hesly nechává na Macu.
 */
export async function stavDopravce(dopravce: string, cislo: string): Promise<ZjistenyStav | null> {
  const id = DOPRAVCE[dopravce];
  if (!id) return null;
  const r = await cekej('zasilka', id, cislo, odkaz(dopravce, cislo));
  return r ? { faze: r.phase || 'unknown', text: [r.stage, r.description].filter(Boolean).join(' — '), kdy: String(r.at ?? ''), zdroj: 'web' } : null;
}
