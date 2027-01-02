/**
 * Převod obrázku na JPEG, který vezme Instagram.
 *
 * Na Macu to umí Electron. iPhone má vlastní podobu v
 * `src/telefon/nahrady/instagram/obraz.ts` — proto jsou obě funkce
 * asynchronní a pracují se soubory, ne s body v paměti.
 */
import fs from 'fs';
import { nativeImage } from 'electron';

/** Fotka (WebP z knihovny…) jako JPEG; `false`, když ji nejde přečíst. */
export async function doJpeg(soubor: string, cil: string): Promise<boolean> {
  const img = nativeImage.createFromPath(soubor);
  if (img.isEmpty()) return false;
  fs.writeFileSync(cil, img.toJPEG(92));
  return true;
}

/** Samolepka: PNG nejvýš 1000 bodů; `false`, když nemá průhledné pozadí. */
export async function doPng(soubor: string, cil: string): Promise<boolean> {
  let img = nativeImage.createFromPath(soubor);
  if (img.isEmpty()) throw new Error('Obrázek se nepodařilo přečíst.');
  const { width, height } = img.getSize();
  if (Math.max(width, height) > 1000) img = img.resize(width > height ? { width: 1000, quality: 'best' } : { height: 1000, quality: 'best' });
  fs.writeFileSync(cil, img.toPNG());
  const body = img.toBitmap();
  for (let i = 3; i < body.length; i += 4) if (body[i] < 250) return true;
  return false;
}

/** Obrázek od modelu jako JPEG; `pomer` (výška/šířka) ho ořízne ze středu na výšku. */
export async function ulozObrazek(data: Buffer, cil: string, pomer?: number): Promise<void> {
  const img = nativeImage.createFromBuffer(data);
  if (img.isEmpty()) { fs.writeFileSync(cil, data); return; }
  const { width, height } = img.getSize();
  const vyska = pomer ? Math.min(height, Math.round(width * pomer)) : height;
  const hotovy = vyska < height
    ? img.crop({ x: 0, y: Math.round((height - vyska) / 2), width, height: vyska })
    : img;
  fs.writeFileSync(cil, hotovy.toJPEG(92));
}
