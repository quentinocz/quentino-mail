import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import * as electron from 'electron';

/**
 * Převod obrázků kabiny z PNG do WebP pro vystavení na web.
 *
 * Patrik (7. 12.): „nebylo by efektivnější webp?" Bylo. Změřeno na
 * vrstvách a kresbách kabiny při kvalitě 0,9: WebP má 9–15 % velikosti
 * PNG, průhlednost zůstane beze ztráty (průhlednost je ve WebP vždy
 * bezeztrátová) a barvy se liší v průměru o 1 z 255. Zákazník na mobilu
 * tak stahuje zhruba sedmkrát méně dat.
 *
 * ## Čím se kóduje
 *
 * Chromiem, které je v aplikaci tak jako tak (skryté okno, OffscreenCanvas
 * → `image/webp`). Žádná nativní knihovna navíc, která by se musela
 * překládat zvlášť pro Mac a Windows.
 *
 * ## Mezipaměť
 *
 * Převod jedné vrstvy trvá desítky milisekund a vystavení jich má
 * tisíce. Výsledek se proto ukládá podle otisku PNG do složky `webp`
 * vedle dat kabiny; při dalším vystavení se převádí jen to nové.
 */

export const WEBP_KVALITA = 0.9;

type Koder = (png: Buffer, kvalita: number) => Promise<Buffer | null>;

let podstrceny: Koder | null = null;
/** Pro testy: kodér bez Electronu (null = výchozí přes Chromium). */
export function nastavKoder(k: Koder | null): void {
  podstrceny = k;
}

let okno: electron.BrowserWindow | null = null;
let zavritPo: ReturnType<typeof setTimeout> | null = null;

/** Jde vůbec kódovat? Mimo Electron (testy) jen s podstrčeným kodérem. */
export function webpDostupne(): boolean {
  if (podstrceny) return true;
  return typeof (electron as { BrowserWindow?: unknown }).BrowserWindow === 'function';
}

async function chromium(png: Buffer, kvalita: number): Promise<Buffer | null> {
  if (!okno || okno.isDestroyed()) {
    okno = new electron.BrowserWindow({ show: false, width: 64, height: 64, webPreferences: { sandbox: true } });
    await okno.loadURL('data:text/html;charset=utf-8,<meta charset="utf-8">');
  }
  /* Okno se zavře minutu po posledním převodu */
  if (zavritPo) clearTimeout(zavritPo);
  zavritPo = setTimeout(() => { try { okno?.destroy(); } catch { /* už je pryč */ } okno = null; }, 60_000);
  const b64: string = await okno.webContents.executeJavaScript(`(async () => {
    const bin = Uint8Array.from(atob(${JSON.stringify(png.toString('base64'))}), c => c.charCodeAt(0));
    const bmp = await createImageBitmap(new Blob([bin], { type: 'image/png' }), { premultiplyAlpha: 'none', colorSpaceConversion: 'none' });
    const c = new OffscreenCanvas(bmp.width, bmp.height);
    c.getContext('2d').drawImage(bmp, 0, 0);
    const blob = await c.convertToBlob({ type: 'image/webp', quality: ${kvalita} });
    if (blob.type !== 'image/webp') return '';
    const buf = new Uint8Array(await blob.arrayBuffer());
    let s = '';
    for (let i = 0; i < buf.length; i += 0x8000) s += String.fromCharCode.apply(null, buf.subarray(i, i + 0x8000));
    return btoa(s);
  })()`);
  return b64 ? Buffer.from(b64, 'base64') : null;
}

const sha1 = (b: Buffer) => crypto.createHash('sha1').update(b).digest('hex');

/** Je to opravdu WebP (RIFF….WEBP)? */
export function jeWebp(b: Buffer): boolean {
  return b.length > 12 && b.toString('latin1', 0, 4) === 'RIFF' && b.toString('latin1', 8, 12) === 'WEBP';
}

/**
 * PNG → WebP s mezipamětí ve složce `slozka`. Null, když převod nejde
 * (pak se nahraje PNG — prohlížeč pozná obrázek podle obsahu, ne podle přípony).
 */
export async function naWebp(png: Buffer, slozka: string, kvalita = WEBP_KVALITA): Promise<Buffer | null> {
  if (!webpDostupne()) return null;
  const soubor = path.join(slozka, `${sha1(png)}-${Math.round(kvalita * 100)}.webp`);
  try {
    const ulozeny = fs.readFileSync(soubor);
    if (jeWebp(ulozeny)) return ulozeny;
  } catch { /* v mezipaměti není */ }
  let out: Buffer | null = null;
  try { out = await (podstrceny ?? chromium)(png, kvalita); } catch { out = null; }
  if (!out || !jeWebp(out)) return null;
  try {
    fs.mkdirSync(slozka, { recursive: true });
    fs.writeFileSync(soubor, out);
  } catch { /* mezipaměť je jen zrychlení */ }
  return out;
}

/** Z mezipaměti pryč, co se při tomhle vystavení nepoužilo. */
export function uklidMezipameti(slozka: string, pouzite: Set<string>): number {
  let smazano = 0;
  let jmena: string[] = [];
  try { jmena = fs.readdirSync(slozka); } catch { return 0; }
  for (const jmeno of jmena) {
    if (!jmeno.endsWith('.webp') || pouzite.has(jmeno)) continue;
    try { fs.unlinkSync(path.join(slozka, jmeno)); smazano += 1; } catch { /* nevadí */ }
  }
  return smazano;
}

/** Jméno souboru v mezipaměti pro dané PNG (kvůli úklidu). */
export function jmenoVMezipameti(png: Buffer, kvalita = WEBP_KVALITA): string {
  return `${sha1(png)}-${Math.round(kvalita * 100)}.webp`;
}
