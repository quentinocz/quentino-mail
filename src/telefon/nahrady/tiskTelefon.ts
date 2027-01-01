import fs from 'fs';
import path from 'path';
import { cekej } from '../most';
import { getSetting, setSetting } from './db';
import { getSyncConfig } from './appsync';
import { BLE_SLUZBY } from '../../shared/tisk';
import type { TiskTelefon } from '../../main/tiskTelefon';

const KLIC = 'tiskarnyTelefonu';

interface Znama { nazev: string; popis: string; stitkova: boolean }
/** iOS seznam tiskáren nevydá — pamatují se ty, které člověk jednou vybral */
export function zname(): Znama[] {
  try { const v = JSON.parse(getSetting(KLIC, '') || '[]'); return Array.isArray(v) ? v : []; } catch { return []; }
}

const STITKOVA = /y428|vevor|label|štít|stitk|thermal|zebra|4x6|tsc|xprinter|munbyn|rollo|jadens/i;

/** Systémový výběr AirPrint tiskárny; vrací celý seznam známých a vybranou */
export async function vyberTiskarnu(): Promise<{ vybrana: string; tiskarny: Znama[] } | null> {
  const t = await cekej<{ url: string; nazev: string } | null>('vyberTiskarnu');
  if (!t?.url) return null;
  const list = [{ nazev: t.url, popis: t.nazev || 'Tiskárna', stitkova: STITKOVA.test(t.nazev) }, ...zname().filter(x => x.nazev !== t.url)].slice(0, 12);
  setSetting(KLIC, JSON.stringify(list));
  return { vybrana: t.url, tiskarny: list };
}

export function zapomenTiskarnu(url: string): Znama[] {
  const list = zname().filter(x => x.nazev !== url);
  setSetting(KLIC, JSON.stringify(list));
  return list;
}

const slozka = () => { const c = getSyncConfig(); return c.enabled && c.folder ? c.folder : ''; };

export const telefon: TiskTelefon = {
  pripona: '@ios',
  zavolej: (fn, ...args) => fn === 'bleTiskni' ? cekej('bleTiskni', ...args) : cekej<string>('vykresli', fn, JSON.stringify(args)).then(t => JSON.parse(t)),
  tiskarny: () => zname().map(t => ({ ...t, vychozi: false })),
  tiskniPdf: (pdf, o) => cekej('tiskPdf', { pdf: pdf.toString('base64'), ...o }),
  sdilej: (pdf, nazev) => cekej('sdilejPdf', { pdf: pdf.toString('base64'), nazev }),
  bleHledej: () => cekej('bleHledej', BLE_SLUZBY),
  bleVyber: id => { void cekej('bleVyber', id).catch(() => {}); },
  stahni: async url => {
    const r = await cekej<{ status: number; typ: string; telo: string }>('stahniOknem', url);
    const body = Buffer.from(r.telo, 'base64');
    // Přihlašovací stránka: formulář bývá hluboko, tohle se pozná hned na začátku
    const prihlaseni = !/pdf/i.test(r.typ) && /<input[^>]+type=["']?password/i.test(body.toString('utf8'));
    return { status: r.status, type: r.typ, body: prihlaseni ? Buffer.concat([Buffer.from('<!-- login -->'), body]) : body };
  },
  zeSdilene: (druh, jmeno) => {
    const dir = slozka();
    if (!dir) return null;
    try {
      // Výpis zároveň řekne iCloudu, ať nestažený soubor stáhne
      if (!fs.readdirSync(path.join(dir, druh)).includes(`${jmeno}.pdf`)) return null;
      const b = fs.readFileSync(path.join(dir, druh, `${jmeno}.pdf`)) as Buffer;
      return b.subarray(0, 4).toString('latin1') === '%PDF' ? b : null;
    } catch { return null; }
  }
};
