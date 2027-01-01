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
import { app } from 'electron';
import { deviceId, deviceLabel } from './device';
import { PACKETA_SQL, STITKY_SQL } from './pozdniTabulky';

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

/* ---------- štítky, faktury a podané zásilky ---------- */

const DNI_DOKLADU = 21;
const jmenoSouboru = (code: string) => code.replace(/[^\w.-]+/g, '_').slice(0, 60) || 'objednavka';
const maTabulku = (t: string) => !!getDb().prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name = ?").get(t);

/** Kde si moduly dopravců pamatují zásilky založené přes API */
const ZASILKY_API: Record<string, string> = { ppl: 'pplApiZasilky', balikovna: 'cpostApiZasilky' };

/** Zásilka založená na jiném zařízení: se svým číslem, ať jde stáhnout štítek a nezaloží se znovu */
function prevezmiZasilku(code: string, dopravce: string, z: any): number {
  if (dopravce === 'zasilkovna') {
    getDb().exec(PACKETA_SQL);
    return Number(getDb().prepare('INSERT OR IGNORE INTO packeta_packets (code, packet_id, barcode, created_at, carrier_id) VALUES (?,?,?,?,?)')
      .run(code, String(z.packet_id ?? ''), String(z.barcode ?? ''), new Date().toISOString(), String(z.carrier_id ?? '')).changes);
  }
  const klic = ZASILKY_API[dopravce];
  if (!klic) return 0;
  let v: Record<string, any> = {};
  try { v = JSON.parse(getSetting(klic, '') || '{}'); } catch { /* nic */ }
  if (v[code]) return 0;
  setSetting(klic, JSON.stringify({ ...v, [code]: z }));
  return 1;
}

/**
 * Srovnat podané zásilky hned — před podáním (nepodal je už někdo jiný?)
 * a po něm (ať to ostatní vědí). Nečeká se na běžnou synchronizaci.
 */
export function srovnejDoklady(): void {
  const dir = getSetting('syncEnabled', '0') === '1' ? (getSetting('syncFolder', '') || '').trim() : '';
  if (!dir) return;
  try { syncDoklady(dir); } catch { /* složka není po ruce — podat jde i tak */ }
}

/**
 * Štítky a podané zásilky mezi zařízeními.
 *
 * Kdo zásilku podal, musí o tom říct ostatním: jinak by ji telefon založil
 * u dopravce podruhé. Štítek jede s ní jako PDF, takže se dá vytisknout
 * kdekoli — i ten z administrace PPL, kam telefon nechodí.
 *
 * Každé zařízení píše svůj seznam, soubory štítků jsou společné.
 */
export function syncDoklady(dir: string): number {
  const d = getDb();
  // Tabulky zakládá modul štítků; tady můžou chybět, když se ještě netisklo
  d.exec(STITKY_SQL);
  const slozka = path.join(dir, 'stitky');
  const moje = `${deviceId().slice(0, 8)}.json`;
  const hranice = new Date(Date.now() - DNI_DOKLADU * 86_400_000).toISOString();
  let soubory: string[] = [];
  try { soubory = fs.readdirSync(slozka); } catch { /* první běh */ }
  let zmen = 0;

  /* Co podali a stáhli ostatní */
  const lokalni = path.join(app.getPath('userData'), 'stitky', 'objednavky');
  for (const j of soubory.filter(x => /^[\w-]+\.json$/.test(x) && x !== moje)) {
    const one = cti(path.join(slozka, j));
    for (const p of Array.isArray(one?.podani) ? one.podani : []) {
      if (!p?.code || String(p.kdy ?? '') < hranice) continue;
      zmen += Number(d.prepare('INSERT OR IGNORE INTO podani_obj (code, dopravce, zpusob, kdy) VALUES (?,?,?,?)')
        .run(String(p.code), String(p.dopravce ?? ''), String(p.zpusob || 'jiné zařízení'), String(p.kdy)).changes);
      if (p.zasilka) zmen += prevezmiZasilku(String(p.code), String(p.dopravce), p.zasilka);
    }
    for (const s of Array.isArray(one?.stitky) ? one.stitky : []) {
      if (!s?.code || String(s.kdy ?? '') < hranice) continue;
      const pdf = `${jmenoSouboru(String(s.code))}.pdf`;
      const tady = d.prepare('SELECT soubor, kdy, vytisknuto FROM stitky_obj WHERE code = ?').get(String(s.code)) as any;
      if (tady && fs.existsSync(String(tady.soubor)) && String(tady.kdy) >= String(s.kdy)) {
        if (String(s.vytisknuto ?? '') > String(tady.vytisknuto ?? '') && String(tady.kdy) === String(s.kdy)) {
          d.prepare('UPDATE stitky_obj SET vytisknuto = ? WHERE code = ?').run(String(s.vytisknuto), String(s.code));
          zmen++;
        }
        continue;
      }
      if (!soubory.includes(pdf)) continue;
      try {
        fs.mkdirSync(lokalni, { recursive: true });
        fs.copyFileSync(path.join(slozka, pdf), path.join(lokalni, pdf));
      } catch { continue; }
      d.prepare(`INSERT INTO stitky_obj (code, dopravce, soubor, cislo, zdroj, kdy, vytisknuto) VALUES (?,?,?,?,?,?,?)
        ON CONFLICT(code) DO UPDATE SET dopravce = excluded.dopravce, soubor = excluded.soubor, cislo = excluded.cislo,
          zdroj = excluded.zdroj, kdy = excluded.kdy, vytisknuto = excluded.vytisknuto`)
        .run(String(s.code), String(s.dopravce ?? ''), path.join(lokalni, pdf), String(s.cislo ?? ''), String(s.zdroj ?? ''), String(s.kdy), String(s.vytisknuto ?? ''));
      zmen++;
    }
  }

  /* Co vím já: štítky, ručně zapsaná podání i zásilky z API dopravců */
  const stitky = d.prepare('SELECT code, dopravce, soubor, cislo, zdroj, kdy, vytisknuto FROM stitky_obj WHERE kdy >= ? ORDER BY code').all(hranice) as any[];
  const podani = new Map<string, { code: string; dopravce: string; zpusob: string; kdy: string; zasilka?: any }>();
  for (const r of d.prepare('SELECT code, dopravce, zpusob, kdy FROM podani_obj WHERE kdy >= ?').all(hranice) as any[]) podani.set(String(r.code), r);
  if (maTabulku('packeta_packets')) {
    for (const r of d.prepare("SELECT * FROM packeta_packets WHERE packet_id <> '' AND created_at >= ?").all(hranice.slice(0, 10)) as any[]) {
      podani.set(String(r.code), { code: String(r.code), dopravce: 'zasilkovna', zpusob: 'API', kdy: String(r.created_at),
        zasilka: { packet_id: r.packet_id, barcode: r.barcode, carrier_id: r.carrier_id ?? '' } });
    }
  }
  for (const [dopravce, klic] of Object.entries(ZASILKY_API)) {
    let v: Record<string, any> = {};
    try { v = JSON.parse(getSetting(klic, '') || '{}'); } catch { /* nic */ }
    for (const [code, z] of Object.entries(v)) if (String(z?.at ?? '') >= hranice) podani.set(code, { code, dopravce, zpusob: 'API', kdy: String(z.at), zasilka: z });
  }
  const bylo = cti(path.join(slozka, moje));
  for (const s of stitky) {
    const pdf = `${jmenoSouboru(String(s.code))}.pdf`;
    const poslany = (bylo?.stitky ?? []).find((x: any) => x.code === s.code);
    if (soubory.includes(pdf) && (poslany ? poslany.kdy === s.kdy : true)) continue;
    try { fs.mkdirSync(slozka, { recursive: true }); fs.copyFileSync(String(s.soubor), path.join(slozka, pdf)); } catch { /* štítek už není */ }
  }
  const obsah = {
    podani: [...podani.values()].sort((a, b) => (a.code < b.code ? -1 : 1)),
    stitky: stitky.map(({ soubor: _s, ...r }) => r)
  };
  if (JSON.stringify({ podani: bylo?.podani, stitky: bylo?.stitky }) !== JSON.stringify(obsah)) {
    pis(path.join(slozka, moje), { zarizeni: deviceLabel(), ...obsah });
  }
  return zmen;
}

/**
 * Faktury, které Mac stáhl z administrace, pro tisk z telefonu. Telefon se
 * tak nemusí do administrace hlásit vůbec.
 */
export function vystavFaktury(dir: string): number {
  const odkud = path.join(app.getPath('userData'), 'faktury');
  const kam = path.join(dir, 'faktury');
  const hranice = Date.now() - DNI_DOKLADU * 86_400_000;
  let mam: string[] = [];
  let tam: string[] = [];
  try { mam = fs.readdirSync(odkud).filter(j => j.endsWith('.pdf')); } catch { return 0; }
  try { tam = fs.readdirSync(kam); } catch { fs.mkdirSync(kam, { recursive: true }); }
  let n = 0;
  for (const j of mam) {
    if (tam.includes(j) || fs.statSync(path.join(odkud, j)).mtimeMs < hranice) continue;
    try { fs.copyFileSync(path.join(odkud, j), path.join(kam, j)); n++; } catch { /* zkusí se příště */ }
  }
  /* Starší doklady ze sdílené složky pryč */
  for (const s of [kam, path.join(dir, 'stitky')]) {
    try {
      for (const j of fs.readdirSync(s)) if (j.endsWith('.pdf') && fs.statSync(path.join(s, j)).mtimeMs < hranice) fs.unlinkSync(path.join(s, j));
    } catch { /* úklid není podmínka */ }
  }
  return n;
}

/* ---------- reklamy na jeden pohled ---------- */

export interface AdsPrehledTelefon {
  kdy: string;
  zarizeni: string;
  /** Přehledy podle počtu dní — stejná čísla, jaká ukazuje Mac */
  obdobi: Record<string, any>;
  /** Podklady a signály pro AI přehled — telefon reklamní data nemá */
  proAi?: string;
  signaly?: { kind: string; text: string; basis: string }[];
}

const souborReklam = (dir: string) => path.join(dir, 'reklamy', 'prehled.json');

/**
 * Souhrn reklam pro telefon počítá Mac: jen on má nákupní ceny a data
 * z reklamních systémů. Telefon čísla jen ukáže, takže se nemůžou lišit.
 */
/** Má se souhrn přepočítat? Ve starší verzi chybí podklady pro AI. */
export function prehledReklamStary(dir: string, stariMs: number): boolean {
  const bylo = cti(souborReklam(dir));
  return !(bylo?.kdy && 'signaly' in bylo && Date.now() - Date.parse(bylo.kdy) < stariMs);
}

export function vystavPrehledReklam(dir: string, spocti: (dni: number) => any, stariMs = 0, navic: Pick<AdsPrehledTelefon, 'proAi' | 'signaly'> = {}): boolean {
  if (stariMs && !prehledReklamStary(dir, stariMs)) return false;
  const obdobi: Record<string, any> = {};
  for (const dni of [7, 30, 90]) obdobi[String(dni)] = spocti(dni);
  pis(souborReklam(dir), { kdy: new Date().toISOString(), zarizeni: deviceLabel(), obdobi, proAi: navic.proAi ?? '', signaly: navic.signaly ?? [] });
  return true;
}

export function prehledReklam(dir: string): AdsPrehledTelefon | null {
  return cti(souborReklam(dir));
}
