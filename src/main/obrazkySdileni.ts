/**
 * Obrázky podpisu na všech zařízeních: fotky osob, loga účtů, logo na poukazu.
 *
 * Patrik (1. 1. 2027): „asi se ani nesynchronizují fotky osob u podpisu…
 * a logo?" Logo účtu se nepřenášelo vůbec (trezor nese jen text podpisu),
 * u loga poukazu se posílala cesta, která jinde neplatí, a fotka osoby se
 * ztratila, kdykoli ji iCloud ještě neměl staženou.
 *
 * Ve sdílené složce je `obrazky.json` (co je aktuální) a samotné obrázky
 * v `media/`, pojmenované podle obsahu. Chybějící soubor **nikdy neznamená
 * smazání** — to platí jen tehdy, když obrázek někdo opravdu odebral.
 */
import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import { app } from 'electron';
import { getDb, getSetting, setSetting } from './db';

const PAMET = 'obrazkySdilene';
const SMAZANE = 'obrazkySmazane';

interface Vzdaleny { otisk: string; soubor: string; kdy: string }
interface Pamet { otisk: string; kdy: string; velikost?: number; zmeneno?: number }
interface Misto { klic: string; slozka: string; cesta: string; uloz: (cesta: string | null) => void }

const json = (t: string | null | undefined, jinak: any) => { try { return JSON.parse(t || '') ?? jinak; } catch { return jinak; } };
const je = (c: string) => { try { return !!c && fs.existsSync(c); } catch { return false; } };

export const klicOsoby = (jmeno: string) => `osoba:${jmeno}`;
export const klicUctu = (email: string) => `ucet:${email.toLowerCase()}`;

/** Uživatel obrázek odebral — jen tohle se ostatním pošle jako smazání */
export function obrazekOdebran(klic: string): void {
  setSetting(SMAZANE, JSON.stringify({ ...json(getSetting(SMAZANE, ''), {}), [klic]: new Date().toISOString() }));
}

function mista(): Misto[] {
  const d = getDb();
  return [
    ...(d.prepare('SELECT id, name, photo_path AS cesta FROM persons').all() as any[]).map(r => ({
      klic: klicOsoby(r.name), slozka: 'persons', cesta: r.cesta ?? '',
      uloz: (c: string | null) => { d.prepare('UPDATE persons SET photo_path = ? WHERE id = ?').run(c, r.id); }
    })),
    ...(d.prepare('SELECT id, email, signature_logo AS cesta FROM accounts').all() as any[]).map(r => ({
      klic: klicUctu(r.email), slozka: 'logos', cesta: r.cesta ?? '',
      uloz: (c: string | null) => { d.prepare('UPDATE accounts SET signature_logo = ? WHERE id = ?').run(c, r.id); }
    })),
    { klic: 'poukaz', slozka: 'vouchers', cesta: getSetting('voucherLogo', '') ?? '', uloz: (c: string | null) => setSetting('voucherLogo', c ?? '') }
  ];
}

/** Vrací, kolik obrázků se tady změnilo (aby se okno překreslilo) */
export function srovnejObrazky(dir: string): number {
  const media = path.join(dir, 'media');
  const soubor = path.join(dir, 'obrazky.json');
  let vzdalene: Record<string, Vzdaleny> = {};
  if (je(soubor)) {
    // Rozečtený nebo ještě nestažený soubor se nesmí přepsat prázdnem
    try { vzdalene = JSON.parse(fs.readFileSync(soubor, 'utf8')).polozky ?? {}; } catch { return 0; }
  } else {
    // Jen zástupce z iCloudu: výpis si o soubor řekne, srovná se příště
    try { if (fs.readdirSync(dir).includes('.obrazky.json.icloud')) return 0; } catch { return 0; }
  }
  const pamet: Record<string, Pamet> = json(getSetting(PAMET, ''), {});
  const smazane: Record<string, string> = json(getSetting(SMAZANE, ''), {});
  const puvodniPamet = JSON.stringify(pamet);
  let odeslat = false;
  let zmen = 0;

  for (const m of mista()) {
    const vz = vzdalene[m.klic];
    const pam = pamet[m.klic];
    if (smazane[m.klic]) {
      const kdy = smazane[m.klic];
      if (!je(m.cesta) && (!vz || kdy > vz.kdy)) {
        vzdalene[m.klic] = { otisk: '', soubor: '', kdy }; pamet[m.klic] = { otisk: '', kdy }; odeslat = true;
        continue;
      }
    }

    let otisk = '';
    let stav: { size: number; mtimeMs: number } | null = null;
    let data: Buffer | null = null;
    if (je(m.cesta)) {
      try {
        stav = fs.statSync(m.cesta);
        if (pam?.otisk && pam.velikost === stav!.size && pam.zmeneno === Math.round(stav!.mtimeMs)) otisk = pam.otisk;
        else { data = fs.readFileSync(m.cesta); otisk = crypto.createHash('md5').update(data).digest('hex').slice(0, 16); }
      } catch { otisk = ''; }
    }
    const zapamatuj = (o: string, kdy: string) => { pamet[m.klic] = { otisk: o, kdy, velikost: stav?.size, zmeneno: stav ? Math.round(stav.mtimeMs) : undefined }; };

    if (otisk && vz?.otisk === otisk) { zapamatuj(otisk, vz.kdy); continue; }
    if (otisk && (!vz || (pam && pam.otisk !== otisk))) {
      // Nový nebo tady vyměněný obrázek
      const jmeno = `obrazek-${otisk}${(path.extname(m.cesta) || '.png').toLowerCase()}`;
      const cil = path.join(media, jmeno);
      try {
        if (!je(cil)) { fs.mkdirSync(media, { recursive: true }); fs.writeFileSync(cil, data ?? fs.readFileSync(m.cesta)); }
      } catch { continue; }
      const kdy = new Date().toISOString();
      vzdalene[m.klic] = { otisk, soubor: jmeno, kdy }; zapamatuj(otisk, kdy); odeslat = true;
      continue;
    }
    if (!vz) continue;
    if (!vz.soubor) {
      // Jinde ho odebrali
      if (otisk) { m.uloz(null); zmen++; }
      stav = null; zapamatuj('', vz.kdy);
      continue;
    }
    // Tady chybí nebo je starší → vzít ze složky (co iCloud nemá, přijde příště)
    try {
      const zdroj = path.join(media, path.basename(vz.soubor));
      if (!je(zdroj)) { try { fs.readdirSync(media); } catch { /* složka ještě není */ } continue; }
      const kam = path.join(app.getPath('userData'), m.slozka, path.basename(vz.soubor));
      if (!je(kam)) { fs.mkdirSync(path.dirname(kam), { recursive: true }); fs.writeFileSync(kam, fs.readFileSync(zdroj)); }
      m.uloz(kam); zmen++;
      stav = fs.statSync(kam); zapamatuj(vz.otisk, vz.kdy);
    } catch { /* příště */ }
  }

  if (odeslat) {
    fs.writeFileSync(`${soubor}.tmp`, JSON.stringify({ app: 'quentino-obrazky', polozky: vzdalene }));
    fs.renameSync(`${soubor}.tmp`, soubor);
  }
  if (JSON.stringify(pamet) !== puvodniPamet) setSetting(PAMET, JSON.stringify(pamet));
  if (Object.keys(smazane).length) setSetting(SMAZANE, '');
  return zmen;
}
