/**
 * Galerie ke střihu: samolepky, hudba a videa na začátek nebo na konec.
 *
 * Nahraje se jednou a pak se jen vybírá, ať se stříhá na Macu nebo v telefonu.
 * Soubory proto jdou sdílenou složkou `igposts/galerie`. Každá položka tam má
 * vlastní popis `<id>.json` — jeden společný seznam by si dvě zařízení
 * navzájem přepisovala a co přidal druhý, by zmizelo.
 *
 * Smazaná položka zmizí z nabídky, ale soubor v zařízení zůstane: rozdělané
 * video ho může ještě používat.
 */
import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import { app } from 'electron';
import { getSetting, setSetting } from '../db';
import type { VidGalerie, VidGalerieDruh } from '../../shared/videoedit';

const KLIC = 'igVideoGalerie';
const STARE_ZNELKY = 'igVideoZnelky';
const NEJVIC = 400 * 1024 * 1024;

const velikost = (soubor: string) => { try { return fs.statSync(soubor).size; } catch { return 0; } };

function slozka(): string {
  const dir = path.join(app.getPath('userData'), 'vidgalerie');
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}

function seznam(klic: string): any[] {
  try {
    const list = JSON.parse(getSetting(klic, '[]') ?? '[]');
    return Array.isArray(list) ? list.filter(z => z?.id) : [];
  } catch { return []; }
}

const uloz = (list: VidGalerie[]) => setSetting(KLIC, JSON.stringify(list));

/** Všechno včetně smazaných; při prvním čtení převezme znělky ze starších verzí. */
function vse(): VidGalerie[] {
  const list = seznam(KLIC) as VidGalerie[];
  const stare = seznam(STARE_ZNELKY);
  if (!stare.length) return list;
  for (const z of stare) {
    if (!velikost(z.soubor) || list.some(x => x.id === z.id)) continue;
    try { list.push(nova('video', z.soubor, { id: String(z.id), nazev: z.nazev, delka: z.delka, kam: z.kam })); } catch { /* soubor už není */ }
  }
  uloz(list);
  setSetting(STARE_ZNELKY, '[]');
  return list;
}

function nova(druh: VidGalerieDruh, soubor: string, info: Partial<VidGalerie>): VidGalerie {
  const id = info.id || crypto.randomUUID();
  const cil = path.join(slozka(), id + path.extname(soubor).toLowerCase());
  fs.copyFileSync(soubor, cil);
  return {
    id, druh, soubor: cil, delka: info.delka || 0, kam: info.kam ?? 'kamkoli', zmeneno: new Date().toISOString(),
    nazev: info.nazev || path.basename(soubor, path.extname(soubor)).replace(/[_-]+/g, ' ').trim()
  };
}

export function galerie(druh?: VidGalerieDruh): VidGalerie[] {
  return vse().filter(z => !z.smazano && (!druh || z.druh === druh));
}

export function pridejDoGalerie(druh: VidGalerieDruh, soubor: string, info: Partial<VidGalerie> = {}): VidGalerie {
  const list = vse();
  const z = nova(druh, soubor, info);
  uloz([...list, z]);
  return z;
}

export function upravGalerii(id: string, patch: Partial<VidGalerie>): void {
  const { nazev, kam, smazano } = patch;
  uloz(vse().map(z => (z.id === id
    ? { ...z, nazev: nazev ?? z.nazev, kam: kam ?? z.kam, smazano: smazano ?? z.smazano, zmeneno: new Date().toISOString() }
    : z)));
}

/** Obrázek samolepky pro plátno — i smazané, dokud ji nějaké video používá. */
export function obrazekGalerie(id: string): string {
  const z = vse().find(x => x.id === id && x.druh === 'nalepka');
  return z && velikost(z.soubor) ? `data:image/png;base64,${Buffer.from(fs.readFileSync(z.soubor)).toString('base64')}` : '';
}

/** Srovná galerii se sdílenou složkou. Vrací, kolik položek se tu změnilo. */
export function srovnejGalerii(dir: string): number {
  const tam = path.join(dir, 'igposts', 'galerie');
  fs.mkdirSync(tam, { recursive: true });
  const list = vse();
  const cizi = new Map<string, any>();
  for (const j of fs.readdirSync(tam)) {
    if (!/^[\w-]+\.json$/.test(j)) continue;
    try { const z = JSON.parse(fs.readFileSync(path.join(tam, j), 'utf8')); if (`${z.id}.json` === j) cizi.set(z.id, z); } catch { /* nedoputovalo */ }
  }
  let zmen = 0;

  for (const [id, z] of cizi) {
    const i = list.findIndex(x => x.id === id);
    if (i >= 0 && list[i].zmeneno >= z.zmeneno) continue;
    const popis = { nazev: String(z.nazev ?? ''), kam: z.kam, delka: Number(z.delka) || 0, smazano: !!z.smazano, zmeneno: String(z.zmeneno) };
    if (i >= 0) { list[i] = { ...list[i], ...popis }; zmen++; continue; }
    if (z.smazano || !['nalepka', 'hudba', 'video'].includes(z.druh) || !/^\.[a-z0-9]{2,5}$/.test(z.pripona)) continue;
    const zdroj = path.join(tam, id + z.pripona);
    // Popis bývá ve složce dřív než soubor; převezme se, až je celý
    if (!velikost(zdroj) || velikost(zdroj) !== z.velikost) continue;
    const cil = path.join(slozka(), id + z.pripona);
    fs.copyFileSync(zdroj, cil);
    list.push({ id, druh: z.druh, soubor: cil, ...popis });
    zmen++;
  }
  if (zmen) uloz(list);

  for (const z of list) {
    const jiny = cizi.get(z.id);
    if (jiny && jiny.zmeneno >= z.zmeneno) continue;
    const pripona = path.extname(z.soubor);
    const soubor = path.join(tam, z.id + pripona);
    const kolik = velikost(z.soubor);
    if (z.smazano) { try { fs.unlinkSync(soubor); } catch { /* nikdy tam nebyl */ } } else {
      if (!kolik || kolik > NEJVIC) continue;
      if (velikost(soubor) !== kolik) { fs.copyFileSync(z.soubor, `${soubor}.cast`); fs.renameSync(`${soubor}.cast`, soubor); }
    }
    const { soubor: _cesta, ...popis } = z;
    void _cesta;
    const json = path.join(tam, `${z.id}.json`);
    fs.writeFileSync(`${json}.cast`, JSON.stringify({ ...popis, pripona, velikost: kolik }));
    fs.renameSync(`${json}.cast`, json);
  }
  return zmen;
}
