/**
 * Databáze telefonu v podobě, na jakou je zvyklý kód z Macu
 * (`better-sqlite3`). Leží nad stejným souborem, se kterým pracuje Swift.
 *
 * Tajné hodnoty nastavení nejsou v tabulce, ale v klíčence. Navenek se
 * tváří jako zašifrované (`raw:`), takže kód z Macu nic nepozná.
 */
import { h, rozbal } from '../most';
import { igSchema, igAlters } from '../../main/instagram/schema';
import { ZK_SCHEMA, ZK_ALTERS } from '../../main/zkusebna/schema';
import { SCHEMA as ptransSchema, ALTERS as ptransAlters } from '../../main/ptrans/schema';
import { SCHEMA as artSchema, ALTERS as artAlters } from '../../main/articles/schema';
import { SCHEMA as adsSchema, ALTERS as adsAlters } from '../../main/ads/schema';
import { SCHEMA as reviewsSchema } from '../../main/reviews/store';
import { POZDNI } from '../../main/pozdniTabulky';

/** `@jmeno` → `?` v pořadí výskytu; texty v uvozovkách se nechají být */
function pojmenovane(sql: string): { sql: string; jmena: string[] } {
  const jmena: string[] = [];
  const out = sql.replace(/'(?:[^']|'')*'|"[^"]*"|--[^\n]*|[@:$]([A-Za-z_]\w*)/g, (cele, jmeno) => {
    if (!jmeno) return cele;
    jmena.push(jmeno);
    return '?';
  });
  return { sql: out, jmena };
}

const hodnota = (v: any) => {
  if (v === undefined || v === null) return null;
  if (typeof v === 'boolean') return v ? 1 : 0;
  if (typeof v === 'bigint') return Number(v);
  return v;
};

function prepare(text: string) {
  const { sql, jmena } = pojmenovane(text);
  const params = (args: any[]) => {
    if (jmena.length && args.length === 1 && args[0] && typeof args[0] === 'object' && !Array.isArray(args[0])) {
      return JSON.stringify(jmena.map(j => hodnota(args[0][j])));
    }
    return JSON.stringify((args.length === 1 && Array.isArray(args[0]) ? args[0] : args).map(hodnota));
  };
  const vse = (...a: any[]) => rozbal(h.sqlAll(sql, params(a))) as any[];
  return {
    all: vse,
    get: (...a: any[]) => vse(...a)[0],
    iterate: (...a: any[]) => vse(...a)[Symbol.iterator](),
    run: (...a: any[]) => {
      const r = rozbal(h.sqlRun(sql, params(a)));
      return { changes: r.changes as number, lastInsertRowid: r.lastId as number };
    }
  };
}

let hloubka = 0;
const db = {
  prepare,
  exec(sql: string) { if (!h.sqlExec(sql)) throw new Error('Příkaz databáze selhal.'); return db; },
  pragma() { return []; },
  transaction(fn: (...a: any[]) => any) {
    return (...a: any[]) => {
      // Vnořená (nebo ta, kterou má zrovna otevřenou Swift) jede v té vnější
      const moje = hloubka === 0 && h.sqlExec('BEGIN IMMEDIATE');
      hloubka++;
      try {
        const r = fn(...a);
        if (moje) h.sqlExec('COMMIT');
        return r;
      } catch (e) {
        if (moje) h.sqlExec('ROLLBACK');
        throw e;
      } finally { hloubka--; }
    };
  }
};

/**
 * Tabulky z Macu se na telefonu zakládají všechny, i ty, které sám
 * nepoužívá: jinak by o články a překlady přišla záloha, která jde
 * z Macu přes telefon zase na Mac.
 */
function zaloz(): void {
  const podoba = (text: string) => { let x = 5381; for (let i = 0; i < text.length; i++) x = ((x * 33) ^ text.charCodeAt(i)) >>> 0; return String(x); };
  const schemata = [igSchema, ZK_SCHEMA, ptransSchema, artSchema, adsSchema, reviewsSchema, POZDNI.tabulky];
  const sloupce = [...igAlters, ...ZK_ALTERS, ...ptransAlters, ...artAlters, ...adsAlters, ...POZDNI.sloupce];
  const ted = podoba(schemata.join('') + sloupce.join(''));
  if (getSetting('jadroSchema', '') === ted) return;
  for (const s of schemata) h.sqlExec(s);
  for (const s of sloupce) h.sqlExec(s); // „sloupec už existuje" je v pořádku
  // Podruhé: rejstřík nad sloupcem, který vznikl až teď, napoprvé schéma zastavil
  for (const s of schemata) h.sqlExec(s);
  setSetting('jadroSchema', ted);
}

let pripraveno = false;
export function getDb(): any {
  if (!pripraveno) { pripraveno = true; zaloz(); }
  return db;
}

const b64 = (s: string) => Buffer.from(s, 'utf8').toString('base64');
/** V klíčence leží i hesla ke schránkám; ta do nastavení nepatří */
const jeNastaveni = (klic: string) => !/^(mail-pass-|ig-token-)/.test(klic);

export function getSetting(key: string, fallback: string | null = null): string | null {
  // Cesta ke sdílené složce platí jen s oprávněním, které drží Swift
  if (key === 'syncFolder') return h.slozka() || fallback;
  const row = prepare('SELECT value FROM settings WHERE key = ?').get(key) as any;
  if (row && row.value) return row.value;
  const tajna = h.tajneCti(key);
  if (tajna) return 'raw:' + b64(tajna);
  return row ? row.value : fallback;
}

export function setSetting(key: string, value: string): void {
  const v = String(value ?? '');
  if (v.startsWith('raw:')) {
    h.tajneUloz(key, Buffer.from(v.slice(4), 'base64').toString('utf8'));
    prepare('DELETE FROM settings WHERE key = ?').run(key);
    return;
  }
  // „Odebrat klíč": prázdná hodnota ho musí smazat i z klíčenky
  if (!v && h.tajneCti(key)) h.tajneUloz(key, '');
  prepare('INSERT INTO settings(key, value) VALUES(?,?) ON CONFLICT(key) DO UPDATE SET value = excluded.value').run(key, v);
}

export function vsechnaNastaveni(): { key: string; value: string }[] {
  const tajne = (JSON.parse(h.tajneKlice()) as string[]).filter(jeNastaveni);
  const rows = (prepare('SELECT key, value FROM settings').all() as { key: string; value: string }[])
    .filter(r => !tajne.includes(r.key));
  for (const key of tajne) {
    const v = h.tajneCti(key);
    if (v) rows.push({ key, value: 'raw:' + b64(v) });
  }
  return rows;
}
