import path from 'path';
import * as electron from 'electron';

/**
 * Obrázek do e-mailu (logo v podpisu, fotka osoby) jako PNG rozumné velikosti.
 *
 * Patrik, 14. 12.: „v mailu se špatně v podpisu posílá logo". V aplikaci
 * se podpis zobrazuje Chromiem, které umí SVG, WebP i HEIC — v náhledu
 * tedy logo vypadalo dobře. Gmail, Outlook i většina telefonů ale SVG
 * (a často ani WebP/HEIC) v e-mailu nevykreslí a místo loga ukážou jen
 * popisek obrázku: „Quentino". Před odesláním se proto takový obrázek
 * převede na PNG, a zbytečně velký (fotka z telefonu) se zmenší.
 */

/** Přípony, které poštovní programy spolehlivě zobrazí */
const BEZPECNE = new Set(['.png', '.jpg', '.jpeg', '.gif']);
/** Nad touhle velikostí se zmenšuje i bezpečný formát */
const MAX_BAJTU = 300_000;

export function potrebujePrevod(soubor: string, velikost: number): boolean {
  return !BEZPECNE.has(path.extname(soubor).toLowerCase()) || velikost > MAX_BAJTU;
}

function mimePodle(soubor: string): string {
  const ext = path.extname(soubor).toLowerCase();
  return ext === '.svg' ? 'image/svg+xml' : ext === '.webp' ? 'image/webp' : ext === '.heic' ? 'image/heic'
    : ext === '.jpg' || ext === '.jpeg' ? 'image/jpeg' : ext === '.gif' ? 'image/gif' : ext === '.avif' ? 'image/avif' : 'image/png';
}

type Prevodnik = (data: Buffer, mime: string, sirka: number) => Promise<Buffer | null>;
let podstrceny: Prevodnik | null = null;
/** Pro testy: převod bez Electronu. */
export function nastavPrevodnik(p: Prevodnik | null): void { podstrceny = p; }

let okno: electron.BrowserWindow | null = null;

async function chromium(data: Buffer, mime: string, sirka: number): Promise<Buffer | null> {
  if (typeof (electron as { BrowserWindow?: unknown }).BrowserWindow !== 'function') return null;
  if (!okno || okno.isDestroyed()) {
    okno = new electron.BrowserWindow({ show: false, width: 64, height: 64, webPreferences: { sandbox: true } });
    await okno.loadURL('data:text/html;charset=utf-8,<meta charset="utf-8">');
  }
  const url = `data:${mime};base64,${data.toString('base64')}`;
  const b64: string = await okno.webContents.executeJavaScript(`(async () => {
    const img = new Image();
    img.src = ${JSON.stringify(url)};
    try { await img.decode(); } catch { return ''; }
    let w = img.naturalWidth || ${sirka}; let h = img.naturalHeight || Math.round(${sirka} / 2);
    const k = Math.min(1, ${sirka} / w);
    w = Math.max(1, Math.round(w * k)); h = Math.max(1, Math.round(h * k));
    const c = document.createElement('canvas'); c.width = w; c.height = h;
    c.getContext('2d').drawImage(img, 0, 0, w, h);
    return c.toDataURL('image/png').split(',')[1] || '';
  })()`);
  return b64 ? Buffer.from(b64, 'base64') : null;
}

/**
 * Data obrázku pro e-mail: PNG, nejvýš `sirka` bodů široký. Když převod
 * nejde (bez Electronu, nečitelný soubor), vrátí se původní data.
 */
export async function proMail(data: Buffer, soubor: string, sirka: number): Promise<{ data: Buffer; nazev: string; typ: string }> {
  const nazev = path.basename(soubor);
  if (!potrebujePrevod(soubor, data.length)) return { data, nazev, typ: mimePodle(soubor) };
  try {
    const png = await (podstrceny ?? chromium)(data, mimePodle(soubor), sirka);
    if (png && png.length > 0) return { data: png, nazev: nazev.replace(/\.[^.]+$/, '') + '.png', typ: 'image/png' };
  } catch { /* zůstane původní */ }
  return { data, nazev, typ: mimePodle(soubor) };
}
