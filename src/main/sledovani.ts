/**
 * Sledovací čísla zásilek — odkud se vzala, kde zásilka je a jestli je
 * číslo už v Upgates u objednávky.
 *
 * Patrik (25. 12.): „k zásilkám zajisti načtení sledovacích čísel, ty by
 * jednak mohla aplikace sama kontrolovat, zda bylo již doručeno (pokud stav
 * nejde načíst přes API), druhak pak připravíme pro import do Upgates
 * k objednávkám… nejprve jen pomocí CSV, výhledově i přes Upgates API".
 *
 * Odkud čísla chodí:
 *  - Zásilkovna API (čárový kód „Z…" při založení),
 *  - PPL API (číslo zásilky z dávky), Česká pošta API (parcelCode),
 *  - štítky stažené z administrace (číslo se přečte z textu štítku),
 *  - objednávka v e-shopu (`TRACING_CODE` z feedu) — to už v Upgates je,
 *  - ručně v okně Sledování.
 *
 * Stav: přes API dopravce, kde je (Zásilkovna `packetStatus`, PPL
 * `GET /shipment`, Česká pošta `parcelStatuses`), jinak ze stránky
 * sledování dopravce (stejně jako u karty objednávky v poště). Hláška se
 * zařadí do fáze (na cestě / k vyzvednutí / doručeno / problém).
 */
import { BrowserWindow } from 'electron';
import { getDb, getSetting, setSetting } from './db';
import { toCp1250 } from './ppl';
import { adresaPpl } from './pplWeb';
import { zapamatujSmazani } from './telefonSdileni';
import type { ShipPhase, SledovanaZasilka, SledovaniNastaveni, SledovaniPrehled, CarrierId } from '../shared/types';
import type { DopravceId } from '../shared/tisk';

const NASTAVENI = 'sledovaniNastaveni';

export function nastaveni(): SledovaniNastaveni {
  let v: any = {};
  try { v = JSON.parse(getSetting(NASTAVENI, '') || '{}'); } catch { v = {}; }
  return {
    kontrolovat: v.kontrolovat !== false,
    hodin: Math.min(24, Math.max(1, Number(v.hodin) || 3)),
    upgates: v.upgates === 'api' ? 'api' : 'csv',
    auto: !!v.auto,
    menitStav: !!v.menitStav,
    stav: String(v.stav ?? '').trim(),
    stavId: String(v.stavId ?? '').trim(),
    emaily: v.emaily !== false,
    potvrzovat: v.potvrzovat !== false,
    overeno: !!v.overeno,
    importUrl: String(v.importUrl ?? '').trim()
  };
}

export function ulozNastaveni(patch: Partial<SledovaniNastaveni>): SledovaniNastaveni {
  const n = { ...nastaveni(), ...patch };
  setSetting(NASTAVENI, JSON.stringify(n));
  return nastaveni();
}

/* ---------- registr ---------- */

let pripraveno = false;
function schema(): void {
  if (pripraveno) return;
  getDb().exec(`
    CREATE TABLE IF NOT EXISTS zasilky_sled (
      code TEXT NOT NULL,
      cislo TEXT NOT NULL,
      dopravce TEXT NOT NULL DEFAULT '',
      zdroj TEXT NOT NULL DEFAULT '',
      faze TEXT NOT NULL DEFAULT '',
      stav TEXT NOT NULL DEFAULT '',
      stav_kdy TEXT NOT NULL DEFAULT '',
      kontrola_kdy TEXT NOT NULL DEFAULT '',
      doruceno_kdy TEXT NOT NULL DEFAULT '',
      chyba TEXT NOT NULL DEFAULT '',
      upgates_zpusob TEXT NOT NULL DEFAULT '',
      upgates_kdy TEXT NOT NULL DEFAULT '',
      upgates_chyba TEXT NOT NULL DEFAULT '',
      vytvoreno TEXT NOT NULL DEFAULT '',
      PRIMARY KEY (code, cislo)
    );
  `);
  pripraveno = true;
}

/** Zkoušky: znovu ověřit tabulku (nová databáze) */
export function __reset(): void { pripraveno = false; }

/** Číslo bez mezer a velkými písmeny („Z 123 4567 890" → „Z1234567890") */
export function normalizuj(cislo: string): string {
  return String(cislo ?? '').replace(/\s+/g, '').toUpperCase();
}

/** Dopravce podle tvaru čísla — když jiný údaj chybí */
export function dopravcePodleCisla(cislo: string): DopravceId | null {
  const c = normalizuj(cislo);
  if (/^Z\d{10}$/.test(c)) return 'zasilkovna';
  if (/^\d{11}$/.test(c)) return 'ppl';
  if (/^[A-Z]{2}\d{9,10}[A-Z]{1,2}$/.test(c)) return 'balikovna';
  return null;
}

/**
 * Sledovací číslo ze štítku (text z PDF). Hledá se tvar, který má daný
 * dopravce; u čísel, která se na štítku opakují (čárový kód + text), se
 * bere to, které je tam nejčastěji.
 */
export function cisloZeStitku(text: string, dopravce: DopravceId): string {
  const t = String(text ?? '');
  const kandidati: string[] = [];
  if (dopravce === 'zasilkovna') {
    for (const m of t.matchAll(/\bZ\s?(\d{3})\s?(\d{4})\s?(\d{3})\b/g)) kandidati.push(`Z${m[1]}${m[2]}${m[3]}`);
  } else if (dopravce === 'ppl') {
    for (const m of t.matchAll(/(?<![\d+])(\d(?:\s?\d){10})(?!\s?\d)/g)) {
      const c = m[1].replace(/\s+/g, '');
      /* Telefon s předvolbou (420…) a PSČ+číslo nejsou číslo zásilky */
      if (!/^420/.test(c)) kandidati.push(c);
    }
  } else {
    for (const m of t.matchAll(/\b([A-Z]{2})\s?((?:\d\s?){9,10})([A-Z]{1,2})\b/g)) kandidati.push(`${m[1]}${m[2].replace(/\s+/g, '')}${m[3]}`);
  }
  if (!kandidati.length) return '';
  const pocty = new Map<string, number>();
  kandidati.forEach(k => pocty.set(k, (pocty.get(k) ?? 0) + 1));
  return [...pocty.entries()].sort((a, b) => b[1] - a[1])[0][0];
}

function oznam(): void {
  try { for (const w of BrowserWindow.getAllWindows()) if (!w.isDestroyed()) w.webContents.send('sledovani:zmena', null); } catch { /* bez oken */ }
}

function vEshopu(code: string): string {
  try {
    const r = getDb().prepare("SELECT tracking FROM shop_orders WHERE code = ? AND tracking <> '' ORDER BY updated_at DESC LIMIT 1").get(code) as any;
    return r ? normalizuj(String(r.tracking)) : '';
  } catch { return ''; }
}

/**
 * Zapíše sledovací číslo k objednávce. Číslo, které už e-shop u objednávky
 * má, se do Upgates znovu neposílá.
 */
export function zaznamenej(code: string, dopravce: string, cislo: string, zdroj: string): boolean {
  const c = normalizuj(cislo);
  if (!code || !c || c.length < 6) return false;
  schema();
  const ted = new Date().toISOString();
  const d = dopravce || dopravcePodleCisla(c) || '';
  const eshop = vEshopu(code) === c;
  const novy = !getDb().prepare('SELECT 1 FROM zasilky_sled WHERE code = ? AND cislo = ?').get(code, c);
  getDb().prepare(
    `INSERT INTO zasilky_sled (code, cislo, dopravce, zdroj, vytvoreno, upgates_zpusob, upgates_kdy)
     VALUES (?,?,?,?,?,?,?)
     ON CONFLICT(code, cislo) DO UPDATE SET
       dopravce = CASE WHEN zasilky_sled.dopravce = '' THEN excluded.dopravce ELSE zasilky_sled.dopravce END,
       upgates_zpusob = CASE WHEN excluded.upgates_zpusob <> '' AND zasilky_sled.upgates_zpusob = '' THEN excluded.upgates_zpusob ELSE zasilky_sled.upgates_zpusob END,
       upgates_kdy = CASE WHEN excluded.upgates_kdy <> '' AND zasilky_sled.upgates_kdy = '' THEN excluded.upgates_kdy ELSE zasilky_sled.upgates_kdy END`
  ).run(code, c, d, zdroj, ted, eshop ? 'eshop' : '', eshop ? ted : '');
  if (novy) {
    oznam();
    if (!eshop) naplanujExport();
  }
  return novy;
}

/** Ruční oprava čísla (okno Sledování) — staré číslo objednávky se nahradí */
export function nastavRucne(code: string, cislo: string, dopravce = '', puvodni = ''): SledovanaZasilka[] {
  schema();
  const c = normalizuj(cislo);
  const stary = puvodni ? getDb().prepare('SELECT dopravce FROM zasilky_sled WHERE code = ? AND cislo = ?').get(code, normalizuj(puvodni)) as any : null;
  /* Oprava: špatně přečtené číslo pryč, nové na jeho místo (dopravce zůstává) */
  if (puvodni && normalizuj(puvodni) !== c) {
    getDb().prepare('DELETE FROM zasilky_sled WHERE code = ? AND cislo = ?').run(code, normalizuj(puvodni));
    zapamatujSmazani(code, normalizuj(puvodni));
  }
  if (c) zaznamenej(code, dopravce || String(stary?.dopravce ?? ''), c, 'ručně');
  oznam();
  return seznam({ kody: [code] });
}

export function odeber(code: string, cislo: string): void {
  schema();
  getDb().prepare('DELETE FROM zasilky_sled WHERE code = ? AND cislo = ?').run(code, normalizuj(cislo));
  zapamatujSmazani(code, normalizuj(cislo));
  oznam();
}

/**
 * Posbírá čísla ze všech míst, kde je aplikace má (API dopravců, štítky,
 * feed e-shopu). Vrací, kolik přibylo.
 */
export function nactiCisla(): number {
  schema();
  let nove = 0;
  const db = getDb();
  const zkus = (fn: () => void) => { try { fn(); } catch { /* zdroj chybí (tabulka ještě není) */ } };
  zkus(() => {
    for (const r of db.prepare("SELECT code, packet_id, barcode FROM packeta_packets WHERE packet_id <> ''").all() as any[]) {
      const c = String(r.barcode || '').trim() || `Z${r.packet_id}`;
      if (zaznamenej(String(r.code), 'zasilkovna', c, 'api')) nove++;
    }
  });
  zkus(() => {
    const ppl = JSON.parse(getSetting('pplApiZasilky', '{}') || '{}');
    for (const z of Object.values<any>(ppl)) if (z?.shipmentNumber && zaznamenej(String(z.code), 'ppl', String(z.shipmentNumber), 'api')) nove++;
  });
  zkus(() => {
    const cp = JSON.parse(getSetting('cpostApiZasilky', '{}') || '{}');
    for (const z of Object.values<any>(cp)) if (z?.cislo && zaznamenej(String(z.code), 'balikovna', String(z.cislo), 'api')) nove++;
  });
  zkus(() => {
    for (const r of db.prepare("SELECT code, dopravce, cislo FROM stitky_obj WHERE cislo <> ''").all() as any[]) {
      if (zaznamenej(String(r.code), String(r.dopravce), String(r.cislo), 'štítek')) nove++;
    }
  });
  /* Čísla, která e-shop už má (podané jinak) — jen ke sledování stavu */
  zkus(() => {
    const od = new Date(Date.now() - 60 * 86_400_000).toISOString().slice(0, 10);
    for (const r of db.prepare("SELECT code, tracking FROM shop_orders WHERE tracking <> '' AND created_at >= ?").all(od) as any[]) {
      if (zaznamenej(String(r.code), '', String(r.tracking), 'e-shop')) nove++;
    }
  });
  /* Číslo, které se mezitím objevilo i ve feedu → Upgates ho má (import prošel) */
  zkus(() => {
    for (const r of db.prepare("SELECT code, cislo, upgates_zpusob FROM zasilky_sled WHERE upgates_kdy = '' OR upgates_zpusob IN ('csv', 'api')").all() as any[]) {
      if (vEshopu(String(r.code)) === String(r.cislo)) {
        db.prepare("UPDATE zasilky_sled SET upgates_zpusob = CASE WHEN upgates_zpusob = '' THEN 'eshop' ELSE upgates_zpusob END, upgates_kdy = CASE WHEN upgates_kdy = '' THEN ? ELSE upgates_kdy END, upgates_chyba = '' WHERE code = ? AND cislo = ?")
          .run(new Date().toISOString(), r.code, r.cislo);
      }
    }
  });
  if (nove) oznam();
  return nove;
}

function radek(r: any): SledovanaZasilka {
  return {
    code: String(r.code), cislo: String(r.cislo), dopravce: String(r.dopravce ?? ''), zdroj: String(r.zdroj ?? ''),
    faze: (String(r.faze || '') || 'unknown') as ShipPhase, stav: String(r.stav ?? ''), stavKdy: String(r.stav_kdy ?? ''),
    kontrolaKdy: String(r.kontrola_kdy ?? ''), dorucenoKdy: String(r.doruceno_kdy ?? ''), chyba: String(r.chyba ?? ''),
    upgatesZpusob: String(r.upgates_zpusob ?? '') as SledovanaZasilka['upgatesZpusob'], upgatesKdy: String(r.upgates_kdy ?? ''),
    upgatesChyba: String(r.upgates_chyba ?? ''), vytvoreno: String(r.vytvoreno ?? ''),
    jmeno: String(r.name ?? ''), objednano: String(r.created_at ?? ''), eshopCislo: r.tracking ? normalizuj(String(r.tracking)) : '',
    url: odkaz(String(r.dopravce ?? ''), String(r.cislo))
  };
}

export function seznam(volby: { dni?: number; kody?: string[] } = {}): SledovanaZasilka[] {
  schema();
  const od = new Date(Date.now() - (volby.dni ?? 45) * 86_400_000).toISOString();
  const kody = volby.kody?.filter(Boolean) ?? [];
  const kde = kody.length ? `z.code IN (${kody.map(() => '?').join(',')})` : 'z.vytvoreno >= ?';
  const rows = getDb().prepare(
    `SELECT z.*, o.name, o.created_at, o.tracking FROM zasilky_sled z
     LEFT JOIN shop_orders o ON o.code = z.code AND o.rowid = (SELECT rowid FROM shop_orders WHERE code = z.code LIMIT 1)
     WHERE ${kde} ORDER BY z.vytvoreno DESC LIMIT 600`
  ).all(...(kody.length ? kody : [od])) as any[];
  return rows.map(radek);
}

/** Souhrn pro lištu Balení */
export function prehled(): SledovaniPrehled {
  const vse = seznam();
  return {
    celkem: vse.length,
    naCeste: vse.filter(z => z.faze === 'transit' || z.faze === 'pending' || z.faze === 'unknown').length,
    kVyzvednuti: vse.filter(z => z.faze === 'ready').length,
    doruceno: vse.filter(z => z.faze === 'delivered').length,
    problem: vse.filter(z => z.faze === 'problem').length,
    doUpgates: kExportu().length
  };
}

/* ---------- stav zásilky ---------- */

const CARRIER: Record<string, CarrierId> = { zasilkovna: 'packeta', ppl: 'ppl', balikovna: 'cpost' };

/** Odkaz na stránku sledování dopravce */
export function odkaz(dopravce: string, cislo: string): string {
  const c = encodeURIComponent(normalizuj(cislo));
  if (dopravce === 'zasilkovna') return `https://tracking.packeta.com/cs/tracking/search?id=${c}`;
  if (dopravce === 'ppl') return adresaPpl(normalizuj(cislo));
  if (dopravce === 'balikovna') return `https://www.postaonline.cz/trackandtrace/-/zasilka/cislo?parcelNumbers=${c}`;
  return '';
}

/** Zásilkovna: kód stavu → fáze (codeText je anglicky, statusText česky) */
export function fazePacketa(kod: number, codeText = ''): ShipPhase | null {
  const t = codeText.toLowerCase();
  if (kod === 7 || /^delivered/.test(t)) return 'delivered';
  if (kod === 5 || /ready for pickup/.test(t)) return 'ready';
  if ([9, 10, 11, 17].includes(kod) || /returned|cancel|rejected|posted back/.test(t)) return 'problem';
  if (kod === 1 || /received data/.test(t)) return 'pending';
  if ([2, 3, 4, 6, 12, 14, 15, 16].includes(kod)) return 'transit';
  return null;
}

export interface ZjistenyStav { faze: ShipPhase; text: string; kdy: string; zdroj: 'api' | 'web' }

async function zaradit(text: string): Promise<ShipPhase> {
  try { return await (await import('./shipphase')).classifyShipment(text); } catch { return 'unknown'; }
}

/** Ze stránky sledování dopravce (bez API) */
async function zeStranky(dopravce: string, cislo: string): Promise<ZjistenyStav | null> {
  if (dopravce === 'ppl') {
    const s = await (await import('./pplWeb')).stavPplZWebu(normalizuj(cislo));
    return s ? { ...s, faze: s.faze === 'unknown' ? await zaradit(s.text) : s.faze, zdroj: 'web' } : null;
  }
  const id = CARRIER[dopravce];
  if (!id) return null;
  const ot = await import('./ordertrack');
  const url = odkaz(dopravce, cislo);
  // Nejdřív prosté stažení, a když na stránce nic není, i s JavaScriptem
  const ev = await ot.readShipmentStatus(id, normalizuj(cislo), url, false, true)
    ?? await ot.readShipmentStatus(id, normalizuj(cislo), url, true, true);
  if (!ev) return null;
  return { faze: ev.phase ?? await zaradit(`${ev.stage ?? ''} ${ev.description}`), text: [ev.stage, ev.description].filter(Boolean).join(' — '), kdy: ev.at, zdroj: 'web' };
}

/** Stav z API dopravce; `null` = API není, nezná ho nebo nic neřeklo */
async function zApi(dopravce: string, c: string): Promise<ZjistenyStav | null> {
  if (dopravce === 'zasilkovna') {
    const packeta = await import('./packeta');
    if (!packeta.packetaSetup().hasPassword) return null;
    const s = await packeta.stavZasilky(c.replace(/^Z/, ''));
    return s ? { faze: fazePacketa(s.kod, s.kodText) ?? await zaradit(s.text), text: s.text || s.kodText, kdy: s.kdy, zdroj: 'api' } : null;
  }
  if (dopravce === 'ppl') {
    const pplapi = await import('./pplapi');
    // Zkušební prostředí skutečné zásilky nezná
    if (!pplapi.pripraveno() || pplapi.nastaveni().test) return null;
    const [s] = await pplapi.sledovani([c]);
    return s && (s.text || s.stav) ? { faze: s.faze ?? await zaradit(`${s.stav} ${s.text}`), text: s.text || s.stav, kdy: s.kdy, zdroj: 'api' } : null;
  }
  if (dopravce === 'balikovna') {
    const cp = await import('./cpostapi');
    if (!cp.pripraveno() || cp.nastaveni().test) return null;
    const s = await cp.stavZasilky(c);
    return s ? { faze: await zaradit(s.text), text: s.text, kdy: s.kdy, zdroj: 'api' } : null;
  }
  return null;
}

/**
 * Stav jedné zásilky: API dopravce, a když není, spadne, mlčí nebo vrátí
 * něco, z čeho stav nejde poznat, tak stránka sledování.
 */
export async function zjistiStav(dopravce: string, cislo: string): Promise<ZjistenyStav | null> {
  const c = normalizuj(cislo);
  const api = await zApi(dopravce, c).catch(() => null);
  if (api && api.faze !== 'unknown') return api;
  try {
    return await zeStranky(dopravce, c) ?? api;
  } catch (e) {
    if (api) return api;
    throw e;
  }
}

/** Jak dlouho nechat zásilku být, než se zeptá znovu */
function interval(faze: string, hodin: number): number {
  if (faze === 'ready') return Math.max(hodin, 6) * 3600_000;
  if (faze === 'problem') return 12 * 3600_000;
  return hodin * 3600_000;
}

let bezi = false;

/**
 * Zkontroluje stav zásilek. Bez výběru jen ty, na které je čas: nedoručené
 * z posledních 45 dní, nejvýš `limit` naráz.
 */
export async function zkontroluj(vyber?: { code: string; cislo: string }[], limit = 40,
                                 zjisti: typeof zjistiStav = zjistiStav): Promise<{ zkontrolovano: number; doruceno: number; chyby: number }> {
  if (bezi && !vyber) return { zkontrolovano: 0, doruceno: 0, chyby: 0 };
  schema();
  bezi = true;
  let zkontrolovano = 0; let doruceno = 0; let chyby = 0;
  try {
    const n = nastaveni();
    const ted = Date.now();
    let fronta: any[];
    if (vyber?.length) {
      /* Číslo, které aplikace zná odjinud (štítek, e-shop) a ještě ho nesleduje, se nejdřív zapíše */
      fronta = vyber.map(v => {
        const najdi = () => getDb().prepare('SELECT * FROM zasilky_sled WHERE code = ? AND cislo = ?').get(v.code, normalizuj(v.cislo));
        if (!najdi() && normalizuj(v.cislo)) zaznamenej(v.code, dopravcePodleCisla(v.cislo) ?? '', v.cislo, 'štítek');
        return najdi();
      }).filter(Boolean);
    } else {
      const od = new Date(ted - 45 * 86_400_000).toISOString();
      fronta = (getDb().prepare("SELECT * FROM zasilky_sled WHERE faze <> 'delivered' AND vytvoreno >= ? AND dopravce <> '' ORDER BY kontrola_kdy ASC").all(od) as any[])
        .filter(r => !r.kontrola_kdy || ted - Date.parse(r.kontrola_kdy) >= interval(r.faze, n.hodin))
        .slice(0, limit);
    }
    for (const r of fronta) {
      const kdy = new Date().toISOString();
      try {
        const s = await zjisti(String(r.dopravce), String(r.cislo));
        zkontrolovano++;
        if (!s) {
          getDb().prepare("UPDATE zasilky_sled SET kontrola_kdy = ?, chyba = 'stav se nepodařilo zjistit' WHERE code = ? AND cislo = ?").run(kdy, r.code, r.cislo);
          continue;
        }
        const dorucenoTed = s.faze === 'delivered' && r.faze !== 'delivered';
        if (dorucenoTed) doruceno++;
        getDb().prepare(
          `UPDATE zasilky_sled SET faze = ?, stav = ?, stav_kdy = ?, kontrola_kdy = ?, chyba = '',
             doruceno_kdy = CASE WHEN ? = 'delivered' AND doruceno_kdy = '' THEN ? ELSE doruceno_kdy END
           WHERE code = ? AND cislo = ?`
        ).run(s.faze, s.text.slice(0, 300), s.kdy, kdy, s.faze, s.kdy || kdy, r.code, r.cislo);
      } catch (e: any) {
        chyby++;
        getDb().prepare('UPDATE zasilky_sled SET kontrola_kdy = ?, chyba = ? WHERE code = ? AND cislo = ?')
          .run(kdy, String(e?.message ?? e).slice(0, 200), r.code, r.cislo);
      }
    }
  } finally {
    bezi = false;
  }
  if (zkontrolovano || chyby) oznam();
  return { zkontrolovano, doruceno, chyby };
}

/* ---------- do Upgates ---------- */

/** Objednávky, jejichž číslo Upgates ještě nemá (nejnovější číslo každé objednávky) */
export function kExportu(kody?: string[]): { code: string; cislo: string }[] {
  schema();
  const rows = getDb().prepare(
    `SELECT code, cislo, upgates_zpusob, vytvoreno FROM zasilky_sled ORDER BY vytvoreno DESC`
  ).all() as any[];
  const posledni = new Map<string, any>();
  for (const r of rows) if (!posledni.has(r.code)) posledni.set(r.code, r);
  return [...posledni.values()]
    .filter(r => !r.upgates_zpusob && (!kody || kody.includes(r.code)) && vEshopu(r.code) !== r.cislo)
    .map(r => ({ code: String(r.code), cislo: String(r.cislo) }));
}

/** CSV pro import objednávek v Upgates (jen aktualizace, Windows-1250) */
export function upgatesCsv(radky: { code: string; cislo: string }[], stav = ''): Buffer {
  const pole = (s: string) => /[",\r\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  const hlava = ['[ORDER_NUMBER]', '[TRACKING_NUMBER]', ...(stav ? ['[ORDER_STATUS]'] : [])];
  const lines = [hlava.join(','), ...radky.map(r => [r.code, r.cislo, ...(stav ? [stav] : [])].map(pole).join(','))];
  return toCp1250(lines.join('\r\n') + '\r\n');
}

function oznacExport(radky: { code: string; cislo: string }[], zpusob: 'csv' | 'api', chyba = ''): void {
  const ted = new Date().toISOString();
  const st = getDb().prepare('UPDATE zasilky_sled SET upgates_zpusob = ?, upgates_kdy = ?, upgates_chyba = ? WHERE code = ? AND cislo = ?');
  for (const r of radky) st.run(chyba ? '' : zpusob, chyba ? '' : ted, chyba, r.code, r.cislo);
  oznam();
}

/** Přes Upgates API (`PUT /api/v2/orders`, nejvýš 100 objednávek naráz) */
export async function doUpgatesApi(kody?: string[]): Promise<{ odeslano: number; chyby: { code: string; proc: string }[] }> {
  const n = nastaveni();
  const radky = kExportu(kody);
  const chyby: { code: string; proc: string }[] = [];
  let odeslano = 0;
  if (!radky.length) return { odeslano, chyby };
  const { upgatesSend } = await import('./upgates');
  for (let i = 0; i < radky.length; i += 100) {
    const davka = radky.slice(i, i + 100);
    const stavId = Number(n.stavId);
    const orders = davka.map(r => ({
      order_number: r.code,
      tracking_code: r.cislo,
      ...(n.menitStav && Number.isFinite(stavId) && n.stavId ? { status_id: stavId } : n.menitStav && n.stav ? { status: n.stav } : {})
    }));
    const odpoved = await upgatesSend('PUT', '/api/v2/orders', {
      orders, send_emails_yn: n.menitStav ? n.emaily : false, send_sms_yn: n.menitStav ? n.emaily : false
    });
    const vysledky: any[] = Array.isArray(odpoved?.orders) ? odpoved.orders : odpoved?.orders ? [odpoved.orders] : [];
    for (const r of davka) {
      const v = vysledky.find(x => String(x?.order_number ?? '').replace(/^0+/, '') === r.code.replace(/^0+/, ''));
      const zpravy = (Array.isArray(v?.messages) ? v.messages : []).map((m: any) => String(m?.message ?? '')).filter(Boolean);
      if (v?.updated_yn === true || v?.updated_yn === 1) { oznacExport([r], 'api'); odeslano++; }
      else {
        const proc = zpravy.join('; ') || (v ? 'Upgates objednávku neaktualizoval' : 'Upgates o objednávce nic nevrátil');
        chyby.push({ code: r.code, proc });
        oznacExport([r], 'api', proc);
      }
    }
  }
  return { odeslano, chyby };
}

/**
 * Přes import v administraci (CSV). Napoprvé se okno ukáže a import
 * potvrdí člověk; potom (je-li zapnuto) ho aplikace potvrdí sama na pozadí.
 */
export async function doUpgatesCsv(kody?: string[]): Promise<{ hotovo: boolean; soubor: string; pocet: number; poznamka: string }> {
  const n = nastaveni();
  const radky = kExportu(kody);
  if (!radky.length) return { hotovo: true, soubor: '', pocet: 0, poznamka: 'Všechna sledovací čísla už v Upgates jsou.' };
  const { app } = await import('electron');
  const fs = await import('fs');
  const path = await import('path');
  const stamp = new Date().toISOString().slice(0, 16).replace(/[-:T]/g, '');
  const soubor = path.join(app.getPath('temp'), `upgates-sledovaci-cisla-${stamp}.csv`);
  fs.writeFileSync(soubor, upgatesCsv(radky, n.menitStav ? n.stav : ''));
  const imp = await import('./upgatesImport');
  const sloupce = ['tracking', ...(n.menitStav && n.stav ? ['status'] : [])];
  const r = await imp.importObjednavek(soubor, {
    auto: n.potvrzovat && n.overeno,
    sloupce,
    poPotvrzeni: () => {
      oznacExport(radky, 'csv');
      if (!nastaveni().overeno) ulozNastaveni({ overeno: true });
    }
  });
  return { hotovo: r.potvrzeno, soubor, pocet: radky.length, poznamka: r.poznamka };
}

/** Podle nastavení: API, nebo CSV přes okno */
export async function doUpgates(kody?: string[]): Promise<{ zpusob: 'api' | 'csv'; pocet: number; hotovo: boolean; poznamka: string }> {
  const n = nastaveni();
  if (n.upgates === 'api') {
    const r = await doUpgatesApi(kody);
    return {
      zpusob: 'api', pocet: r.odeslano, hotovo: !r.chyby.length,
      poznamka: r.odeslano || r.chyby.length
        ? `Upgates: ${r.odeslano} sledovacích čísel uloženo${r.chyby.length ? `, ${r.chyby.length} ne (${r.chyby[0].code}: ${r.chyby[0].proc})` : ''}.`
        : 'Všechna sledovací čísla už v Upgates jsou.'
    };
  }
  const r = await doUpgatesCsv(kody);
  return { zpusob: 'csv', pocet: r.pocet, hotovo: r.hotovo, poznamka: r.poznamka };
}

/* Nová čísla → do Upgates samo (když je zapnuto), s odkladem, ať se dávka sejde */
let odklad: NodeJS.Timeout | null = null;
function naplanujExport(): void {
  const n = nastaveni();
  if (!n.auto) return;
  /* CSV na pozadí jen po prvním ověřeném importu — jinak by se okno otvíralo samo */
  if (n.upgates === 'csv' && !(n.potvrzovat && n.overeno)) return;
  if (odklad) clearTimeout(odklad);
  odklad = setTimeout(() => {
    odklad = null;
    void doUpgates().then(r => {
      if (r.pocet) for (const w of BrowserWindow.getAllWindows()) if (!w.isDestroyed()) w.webContents.send('sledovani:upgates', r);
    }).catch(() => {});
  }, 3 * 60_000);
}

/** Plánovač: čísla každých 10 minut, stavy podle nastavení */
export function hlidej(): void {
  const kolo = () => {
    try { nactiCisla(); } catch { /* příště */ }
    if (nastaveni().kontrolovat) void zkontroluj().catch(() => {});
  };
  setTimeout(kolo, 3 * 60_000);
  setInterval(() => { try { nactiCisla(); } catch { /* příště */ } }, 10 * 60_000);
  setInterval(() => { if (nastaveni().kontrolovat) void zkontroluj().catch(() => {}); }, 30 * 60_000);
}

export const __test = { interval };
