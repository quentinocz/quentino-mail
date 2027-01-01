/**
 * Soubor ze sdílené složky, který iCloud ještě nestáhl.
 *
 * Na disku je po něm jen zástupce `.jméno.icloud` a pod svým jménem
 * „neexistuje". Kdo by ho vzal jako chybějící, přepsal by společný soubor
 * svou prázdnou verzí — přesně to hrozí na čerstvě nastaveném telefonu.
 * Výpis složky si o stažení řekne; do té doby se na soubor nesahá.
 */
import fs from 'fs';
import path from 'path';

export function cekaNaICloud(soubor: string): boolean {
  try {
    if (fs.existsSync(soubor)) return false;
    const dir = path.dirname(soubor);
    const zastupce = path.join(dir, `.${path.basename(soubor)}.icloud`);
    if (!fs.existsSync(zastupce)) return false;
    try { fs.readdirSync(dir); } catch { /* stáhne si ho systém sám */ }
    return true;
  } catch { return false; }
}
