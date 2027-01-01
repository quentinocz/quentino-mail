/**
 * Fotky a videa k příspěvkům mezi Macem a telefonem.
 *
 * Plán se sdílel odjakživa, soubory ne: co se vyfotilo telefonem, na Macu
 * nebylo, a kdo chtěl příspěvek z telefonu vydat, neměl k tomu fotky
 * z Macu. Soubory proto jedou složkou `igposts/media` a seznam, které ke
 * kterému příspěvku patří, je v `igposts.json` (viz `store.postsForShare`).
 *
 * Převzatý soubor se zkopíruje k sobě — sdílená složka se po vydání
 * uklízí a příspěvek nesmí přijít o fotku uprostřed publikace.
 */
import fs from 'fs';
import path from 'path';
import { app } from 'electron';
import * as store from './store';

/** Víc nemá smysl posílat přes iCloud; takové video se vydá tam, kde vzniklo. */
const NEJVIC = 400 * 1024 * 1024;
const UKLID_PO = 7 * 86_400_000;

const velikost = (soubor: string) => { try { return fs.statSync(soubor).size; } catch { return 0; } };

/** Vrací, kolik příspěvků právě dostalo svoje fotky nebo videa. */
export function srovnejMedia(dir: string): number {
  const slozka = path.join(dir, 'igposts', 'media');
  fs.mkdirSync(slozka, { recursive: true });
  const tam = new Set(fs.readdirSync(slozka));
  const patri = new Set<string>();

  /* Ven: co je tady a ve složce ještě není */
  for (const p of store.proSdileniMedii()) {
    for (const m of store.mistniSoubory(p.id, p.shareId)) {
      patri.add(m.jmeno);
      const kolik = velikost(m.path);
      if (tam.has(m.jmeno) || !kolik || kolik > NEJVIC) continue;
      /* Nejdřív pod jiným jménem: nedokopírovaný soubor by si druhé zařízení vzalo */
      const docasny = path.join(slozka, `${m.jmeno}.cast`);
      fs.copyFileSync(m.path, docasny);
      fs.renameSync(docasny, path.join(slozka, m.jmeno));
      tam.add(m.jmeno);
    }
  }

  /* Dovnitř: až když dorazily všechny, po jedné by se karusel přerovnával */
  const kam = path.join(app.getPath('userData'), store.SLOZKA_PREVZATYCH);
  let prevzato = 0;
  for (const p of store.cekaNaMedia()) {
    for (const m of p.soubory) patri.add(m.jmeno);
    const bezpecna = p.soubory.every(m => path.basename(m.jmeno) === m.jmeno && !m.jmeno.startsWith('.'));
    if (!bezpecna || !p.soubory.every(m => tam.has(m.jmeno) && velikost(path.join(slozka, m.jmeno)) > 0)) continue;
    fs.mkdirSync(kam, { recursive: true });
    store.prijmiMedia(p.id, p.soubory.map(m => {
      const cil = path.join(kam, m.jmeno);
      if (!velikost(cil)) fs.copyFileSync(path.join(slozka, m.jmeno), cil);
      return { ...m, path: cil };
    }));
    prevzato++;
  }

  /* Úklid vydaných a smazaných; týden rezervy, než se o novém dozví všichni */
  for (const jmeno of tam) {
    if (patri.has(jmeno)) continue;
    try {
      const s = path.join(slozka, jmeno);
      if (Date.now() - fs.statSync(s).mtimeMs > UKLID_PO) fs.unlinkSync(s);
    } catch { /* příště */ }
  }
  return prevzato;
}
