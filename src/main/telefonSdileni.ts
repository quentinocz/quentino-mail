/**
 * Co si Mac a telefon předávají přes sdílenou složku navíc: sledované
 * zásilky a denní souhrn reklam.
 *
 * Soubor běží na obou stranách (na iPhonu v jádře `src/telefon`), proto
 * v něm nesmí být nic, co umí jen počítač.
 */
import fs from 'fs';
import path from 'path';
import { getDb, getSetting, setSetting } from './db';
import { deviceId, deviceLabel } from './device';

function cti(soubor: string): any {
  try { return JSON.parse(fs.readFileSync(soubor, 'utf8')); } catch { return null; }
}

/** Zápis přes dočasný soubor — druhé zařízení nesmí číst půlku. */
function pis(soubor: string, data: unknown): void {
  fs.mkdirSync(path.dirname(soubor), { recursive: true });
  const tmp = `${soubor}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(data), 'utf8');
  fs.renameSync(tmp, soubor);
}

/* ---------- zásilky ---------- */

const SMAZANE = 'sledovaniSmazane';
const DNI = 45;

/** Odebraná čísla. Bez nich by se vrátila ze zařízení, které o tom neví. */
function smazane(): Record<string, string> {
  try { return JSON.parse(getSetting(SMAZANE, '') || '{}'); } catch { return {}; }
}

export function zapamatujSmazani(code: string, cislo: string): void {
  setSetting(SMAZANE, JSON.stringify({ ...smazane(), [`${code}|${cislo}`]: new Date().toISOString() }));
}

const SLOUPCE = ['code', 'cislo', 'dopravce', 'zdroj', 'faze', 'stav', 'stav_kdy', 'kontrola_kdy', 'doruceno_kdy',
  'chyba', 'upgates_zpusob', 'upgates_kdy', 'upgates_chyba', 'vytvoreno'];

/**
 * Zásilky všech zařízení. Každé píše svůj soubor, ostatní jen čte.
 *
 * Stav se bere z toho zařízení, které se dopravce ptalo naposledy; údaj
 * o Upgates se nikdy nemaže. Vrací, kolik zásilek se změnilo.
 */
export function syncZasilky(dir: string): number {
  const d = getDb();
  if (!(d.prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'zasilky_sled'").get())) return 0;
  const slozka = path.join(dir, 'zasilky');
  const moje = `${deviceId().slice(0, 8)}.json`;
  const hranice = new Date(Date.now() - DNI * 86_400_000).toISOString();
  let zmen = 0;

  let jmena: string[] = [];
  try { jmena = fs.readdirSync(slozka).filter(j => /^[\w-]+\.json$/.test(j)); } catch { /* první běh */ }
  const pryc = smazane();
  const najdi = d.prepare('SELECT * FROM zasilky_sled WHERE code = ? AND cislo = ?');
  const cizi = jmena.filter(j => j !== moje).map(j => cti(path.join(slozka, j))).filter(Boolean);
  for (const one of cizi) {
    for (const [klic, kdy] of Object.entries(one.smazane ?? {})) if (!pryc[klic] || pryc[klic] < String(kdy)) pryc[klic] = String(kdy);
  }
  d.transaction(() => {
    for (const one of cizi) {
      for (const z of Array.isArray(one.zasilky) ? one.zasilky : []) {
        if (!z?.code || !z?.cislo || String(z.vytvoreno ?? '') < hranice) continue;
        if ((pryc[`${z.code}|${z.cislo}`] ?? '') > String(z.vytvoreno ?? '')) continue;
        const tady = najdi.get(z.code, z.cislo) as any;
        if (!tady) {
          d.prepare(`INSERT INTO zasilky_sled (${SLOUPCE.join(',')}) VALUES (${SLOUPCE.map(() => '?').join(',')})`)
            .run(...SLOUPCE.map(s => String(z[s] ?? '')));
          zmen++;
          continue;
        }
        if (String(z.kontrola_kdy ?? '') > String(tady.kontrola_kdy ?? '')) {
          d.prepare(`UPDATE zasilky_sled SET faze = ?, stav = ?, stav_kdy = ?, kontrola_kdy = ?, doruceno_kdy = ?, chyba = ?
            WHERE code = ? AND cislo = ?`)
            .run(z.faze ?? '', z.stav ?? '', z.stav_kdy ?? '', z.kontrola_kdy, z.doruceno_kdy ?? '', z.chyba ?? '', z.code, z.cislo);
          zmen++;
        }
        if (z.upgates_kdy && !tady.upgates_kdy) {
          d.prepare("UPDATE zasilky_sled SET upgates_zpusob = ?, upgates_kdy = ?, upgates_chyba = '' WHERE code = ? AND cislo = ?")
            .run(z.upgates_zpusob ?? '', z.upgates_kdy, z.code, z.cislo);
          zmen++;
        }
      }
    }
    // Odebraná jinde, a tady ještě od té doby nově nezapsaná
    for (const [klic, kdy] of Object.entries(pryc)) {
      const i = klic.lastIndexOf('|');
      zmen += Number(d.prepare('DELETE FROM zasilky_sled WHERE code = ? AND cislo = ? AND vytvoreno < ?')
        .run(klic.slice(0, i), klic.slice(i + 1), kdy).changes);
    }
  })();
  const cerstve = Object.fromEntries(Object.entries(pryc).filter(([, kdy]) => kdy >= hranice));
  if (JSON.stringify(cerstve) !== JSON.stringify(smazane())) setSetting(SMAZANE, JSON.stringify(cerstve));

  const obsah = {
    zasilky: d.prepare(`SELECT ${SLOUPCE.join(',')} FROM zasilky_sled WHERE vytvoreno >= ? ORDER BY code, cislo`).all(hranice),
    smazane: cerstve
  };
  const soubor = path.join(slozka, moje);
  const bylo = cti(soubor);
  if (JSON.stringify({ zasilky: bylo?.zasilky, smazane: bylo?.smazane }) !== JSON.stringify(obsah)) {
    pis(soubor, { zarizeni: deviceLabel(), ...obsah });
  }
  return zmen;
}

/* ---------- reklamy na jeden pohled ---------- */

export interface AdsPrehledTelefon {
  kdy: string;
  zarizeni: string;
  /** Přehledy podle počtu dní — stejná čísla, jaká ukazuje Mac */
  obdobi: Record<string, any>;
}

const souborReklam = (dir: string) => path.join(dir, 'reklamy', 'prehled.json');

/**
 * Souhrn reklam pro telefon počítá Mac: jen on má nákupní ceny a data
 * z reklamních systémů. Telefon čísla jen ukáže, takže se nemůžou lišit.
 */
export function vystavPrehledReklam(dir: string, spocti: (dni: number) => any, stariMs = 0): boolean {
  const bylo = cti(souborReklam(dir));
  if (stariMs && bylo?.kdy && Date.now() - Date.parse(bylo.kdy) < stariMs) return false;
  const obdobi: Record<string, any> = {};
  for (const dni of [7, 30, 90]) obdobi[String(dni)] = spocti(dni);
  pis(souborReklam(dir), { kdy: new Date().toISOString(), zarizeni: deviceLabel(), obdobi });
  return true;
}

export function prehledReklam(dir: string): AdsPrehledTelefon | null {
  return cti(souborReklam(dir));
}
