/**
 * Denní záloha dat, která žijí jen v Supabase.
 *
 * Texty, bannery i kabina se dají z aplikace kdykoli vystavit znovu — jejich
 * originál je v ní. Tohle ne: konverzace z chatu, zdroje objednávek
 * a zájemci z kabiny vznikají na webu a jinou kopii nemají. Kdyby projekt
 * o data přišel (nebo ho bylo potřeba založit znovu), je tady poslední
 * stav ze dne.
 *
 * Kam: do sdílené složky synchronizace (`Supabase-zalohy/`), takže je záloha
 * i mimo počítač a ze dvou Maců vznikne za den jen jedna. Bez sdílené složky
 * do složky aplikace. Drží se posledních 14 dní.
 */
import fs from 'fs';
import path from 'path';
import zlib from 'zlib';
import { app } from 'electron';
import { getSetting, setSetting } from './db';
import { supabaseFetch, SupabaseNedostupne } from './uloziste';

export const DRZET_DNI = 14;
const STRANKA = 1000;
/** Strop na tabulku — chat o statisících zprávách by zálohu nafoukl a zdržel */
const NEJVIC_RADKU = 50_000;

export interface ZdrojZalohy { url: string; key: string; tabulky: { jmeno: string; razeni: string }[] }

/** Co a odkud se zálohuje (podle toho, co je v aplikaci nastavené) */
export async function zdroje(): Promise<ZdrojZalohy[]> {
  const out: ZdrojZalohy[] = [];
  const { getSecrets } = await import('./chat/config');
  const chat = getSecrets();
  if (chat.url && chat.anonKey) {
    out.push({ url: chat.url, key: chat.anonKey, tabulky: [
      { jmeno: 'conversations', razeni: 'created_at.asc' },
      { jmeno: 'messages', razeni: 'created_at.asc' },
      { jmeno: 'chat_settings', razeni: '' }
    ] });
  }
  const { pripojeni } = await import('./zdroje');
  const { TABULKA_ZDROJU } = await import('./zdrojeskript');
  const { TABULKA_ZAJEMCU, TABULKA_ODHLASENI } = await import('./kabina/prodej');
  const p = pripojeni();
  if (p.url && p.tajny) {
    out.push({ url: p.url, key: p.tajny, tabulky: [
      { jmeno: TABULKA_ZDROJU, razeni: 'id.asc' },
      { jmeno: TABULKA_ZAJEMCU, razeni: 'vytvoreno.asc' },
      { jmeno: TABULKA_ODHLASENI, razeni: 'id.asc' }
    ] });
  }
  return out;
}

async function stahniTabulku(url: string, key: string, jmeno: string, razeni: string): Promise<any[]> {
  const radky: any[] = [];
  for (let od = 0; od < NEJVIC_RADKU; od += STRANKA) {
    const res = await supabaseFetch(
      `${url.replace(/\/+$/, '')}/rest/v1/${jmeno}?select=*${razeni ? `&order=${razeni}` : ''}`,
      { headers: { apikey: key, Authorization: `Bearer ${key}`, Range: `${od}-${od + STRANKA - 1}`, 'Range-Unit': 'items' } }
    );
    const text = await res.text();
    if (!res.ok && res.status !== 206) throw new Error(`${res.status} ${text.slice(0, 160)}`);
    const cast = text ? JSON.parse(text) : [];
    if (!Array.isArray(cast)) throw new Error('nečekaná odpověď');
    radky.push(...cast);
    if (cast.length < STRANKA) break;
  }
  return radky;
}

export function slozkaZaloh(): string {
  const sdilena = getSetting('syncFolder', '') || '';
  if (sdilena && fs.existsSync(sdilena)) return path.join(sdilena, 'Supabase-zalohy');
  return path.join(app.getPath('userData'), 'supabase-zalohy');
}

export interface VysledekZalohy {
  soubor: string; tabulky: Record<string, number | string>; preskoceno?: string;
}

/**
 * Jedna záloha. `ihned` ji udělá i tehdy, když už dnešní existuje.
 * Tabulka, ke které klíč nemá přístup (třeba `chat_settings` pro anon),
 * zálohu nezastaví — v souboru je u ní důvod.
 */
export async function zalohuj(ihned = false, dnes = new Date()): Promise<VysledekZalohy> {
  const den = dnes.toISOString().slice(0, 10);
  const dir = slozkaZaloh();
  const soubor = path.join(dir, `supabase-${den}.json.gz`);
  // Druhý Mac ji už udělal (iCloud ji může mít jen jako zástupce `.….icloud`)
  const uzJe = fs.existsSync(soubor) || fs.existsSync(path.join(dir, `.${path.basename(soubor)}.icloud`));
  if (!ihned && uzJe) return { soubor, tabulky: {}, preskoceno: 'dnešní už je' };

  const seznam = await zdroje();
  if (!seznam.length) return { soubor: '', tabulky: {}, preskoceno: 'Supabase není nastavené' };

  const data: Record<string, unknown> = { vytvoreno: dnes.toISOString(), verze: 1 };
  const prehled: Record<string, number | string> = {};
  let neco = false;
  for (const z of seznam) {
    const host = z.url.replace(/^https?:\/\//, '').replace(/\/.*$/, '');
    for (const t of z.tabulky) {
      const klic = `${host}/${t.jmeno}`;
      try {
        const radky = await stahniTabulku(z.url, z.key, t.jmeno, t.razeni);
        data[klic] = radky;
        prehled[klic] = radky.length;
        neco = true;
      } catch (e: any) {
        // Projekt leží → zkusí se příště celé, polovičatá záloha by přepsala nic
        if (e instanceof SupabaseNedostupne) throw e;
        prehled[klic] = `nezálohováno: ${e?.message ?? e}`;
      }
    }
  }
  if (!neco) throw new Error(`Záloha Supabase: nic se nestáhlo (${Object.values(prehled).join('; ')})`);
  data.prehled = prehled;

  fs.mkdirSync(dir, { recursive: true });
  const docasny = `${soubor}.${process.pid}.tmp`;
  fs.writeFileSync(docasny, zlib.gzipSync(Buffer.from(JSON.stringify(data))));
  fs.renameSync(docasny, soubor);
  uklid(dir);
  setSetting('supabaseZalohaKdy', dnes.toISOString());
  return { soubor, tabulky: prehled };
}

/** Starší než 14 dní pryč — jen vlastní soubory zálohy, nic jiného ve složce */
export function uklid(dir: string): void {
  let soubory: string[] = [];
  try { soubory = fs.readdirSync(dir).filter(f => /^supabase-\d{4}-\d{2}-\d{2}[^/]*\.json\.gz$/.test(f)); } catch { return; }
  // Podle dne, ne podle počtu: kopie z druhého Macu („… 2.json.gz") den nenavyšuje
  const dny = [...new Set(soubory.map(f => f.slice(9, 19)))].sort();
  const drzet = new Set(dny.slice(-DRZET_DNI));
  for (const f of soubory) {
    if (drzet.has(f.slice(9, 19))) continue;
    try { fs.unlinkSync(path.join(dir, f)); } catch { /* příště */ }
  }
}

/** Plánovač: jednou za den, mimo start aplikace (ať se nepere s ostatním) */
export function hlidej(): void {
  const kolo = () => { void zalohuj().catch(() => { /* zkusí se za hodinu */ }); };
  setTimeout(kolo, 10 * 60_000);
  setInterval(kolo, 60 * 60_000);
}
