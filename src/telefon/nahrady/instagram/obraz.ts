/** Převod obrázků na JPEG — na telefonu ho dělá systém (`Fotak.swift`). */
import { cekej } from '../../most';

export const doJpeg = (soubor: string, cil: string): Promise<boolean> =>
  cekej('obrazUprav', { soubor, cil }).then(() => true, () => false);

export const ulozObrazek = async (data: Buffer, cil: string, pomer?: number): Promise<void> => {
  await cekej('obrazUprav', { data: data.toString('base64'), cil, pomer: pomer ?? 0 });
};

/** Zmenšování samolepek umí Mac; telefon bere PNG, jak je (viz `ig:galeriePridej`). */
export async function doPng(): Promise<boolean> { throw new Error('Jen na počítači.'); }
