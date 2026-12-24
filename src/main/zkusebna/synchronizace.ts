import { sOpakovanim, supabaseFetch } from '../uloziste';
import fs from 'fs';
import path from 'path';
import zlib from 'zlib';
import crypto from 'crypto';
import { getDb, getSetting, setSetting } from '../db';
import { webStorage } from '../webtexts';
import { deviceId, deviceName } from '../device';
import { zkDir } from './store';
import { seznamKbeliku } from '../kabina/vystav';

/**
 * Synchronizace kabiny mezi počítači přes Supabase.
 *
 * Patrik (7. 12.): „načte se to do jiného počítače, když aplikaci spustím
 * na jiném, aby se dalo synchronizovaně pracovat na kabině odkudkoliv?"
 * Dřív ne: nastavení a klíče jely přes trezor, ale kabina sama (postavy,
 * šablony, kresby výrobků, schválení, poznámky) ležela jen v databázi
 * a ve složce jednoho Macu.
 *
 * ## Kam
 *
 * Do **soukromého** kbelíku `kabina-prace` v tomtéž projektu Supabase,
 * kam se kabina vystavuje (servisní klíč je na každém Macu přes trezor).
 * Na web nic z toho nejde — vystavení zůstává zvlášť.
 *
 *  * `stav.json.gz` — řádky tabulek kabiny a seznam souborů s otisky,
 *  * `kdy.json` — kdy a odkud se stav naposledy zapsal (malé, čte se často),
 *  * `soubory/ab/abcdef…` — obrázky podle otisku obsahu; stejný obrázek
 *    je tam jednou, ať ho má kolik chce řádků.
 *  * `obsah/ab/abcdef…` — dlouhé hodnoty z řádků (látky jako `data:`
 *    obrázky, přípravy AI). V řádku zůstane jen odkaz `@obsah/<otisk>`.
 *    Patrik (20. 12.): „Nahrání stav.json.gz se nepovedlo: 413 Payload too
 *    large" — se vzorky látek všech 1225 výrobků byl stav přes limit
 *    úložiště na jeden soubor (50 MB).
 *
 * ## Jak se slučuje
 *
 * Každý Mac si pamatuje, jak stav vypadal po poslední synchronizaci
 * („základ"). Řádek nebo soubor, který se od základu změnil jen na
 * jedné straně, se vezme z ní. Změnil-li se na obou, vyhraje novější
 * podle sloupce `kdy` (u souborů podle času změny); bez času vyhraje
 * stav z úložiště — oba Macy tak dojdou ke stejnému výsledku. Smazání
 * na jedné straně se přenese, jen když druhá strana řádek mezitím neměnila.
 *
 * Mezipaměti, které jde kdykoli stáhnout znovu (fotky z e-shopu, WebP
 * pro web), se nesynchronizují.
 */

export const KBELIK = 'kabina-prace';
const VERZE = 2;
/* Verze 1 měla dlouhé hodnoty přímo v řádcích — přečte se a převede */
const CTENE_VERZE = new Set([1, 2]);
/** Od kolika znaků jde hodnota řádku do vlastního souboru */
const DLOUHA = 4096;
const ODKAZ = '@obsah/';
const ODKAZY_V_JSONU = /"@obsah\/([0-9a-f]{40})"/g;
/** Obsah dlouhých hodnot podle otisku — z místní databáze, z úložiště verze 1 a stažený */
const obsahy = new Map<string, string>();
const otisk = (text: string) => crypto.createHash('sha1').update(text).digest('hex');

/** Tabulky kabiny a jejich klíče */
export const TABULKY: Record<string, string[]> = {
  zk_postavy: ['id'],
  zk_vrstvy: ['postava', 'typ', 'varianta'],
  zk_kroky: ['postava', 'poradi'],
  zk_produkty: ['kod'],
  zk_vykresleni: ['kod', 'dil', 'postava'],
  zk_poznamky: ['kod'],
  zk_zpusob: ['kod', 'dil'],
  zk_kontrola: ['kod'],
  zk_vzhledy: ['id']
};

/** Složky v datech kabiny, které jsou jen mezipaměť */
const BEZ_SYNCHRONIZACE = new Set(['fotky', 'webp']);
const ZAKLAD = '.sync-zaklad.json';
const OTISKY = '.sync-otisky.json';

export interface ZkSoubor { sha: string; kdy: number }
export interface ZkStav {
  verze: number;
  kdy: string;
  zarizeni: string;
  nazev: string;
  /** klíč řádku → JSON řádku (cesty relativně k datům kabiny) */
  radky: Record<string, string>;
  /** relativní cesta → otisk a čas změny */
  soubory: Record<string, ZkSoubor>;
}

export interface ZkSyncVysledek {
  kdy: string;
  stazeno: number;
  odeslano: number;
  souboruStazeno: number;
  souboruOdeslano: number;
  /** Na druhé straně se nic nezměnilo a tady taky ne */
  bezZmen: boolean;
}

/* ----------------------------------------------------------- slučování */

const jeStejne = <T>(a: T | undefined, b: T | undefined, stejne: (x: T, y: T) => boolean) =>
  a === undefined ? b === undefined : b !== undefined && stejne(a, b);

/**
 * Trojcestné sloučení: místní, vzdálené, základ → výsledek. `novejsi`
 * rozhodne, když se změnilo obojí (true = místní); bez rozhodnutí
 * vyhraje vzdálené. Smazání proti změně: změna vyhraje.
 */
export function slouc<T>(
  mistni: Record<string, T>, vzdalene: Record<string, T>, zaklad: Record<string, T>,
  stejne: (a: T, b: T) => boolean, novejsi: (m: T, v: T) => boolean | null
): Record<string, T> {
  const out: Record<string, T> = {};
  const klice = new Set([...Object.keys(mistni), ...Object.keys(vzdalene), ...Object.keys(zaklad)]);
  for (const k of klice) {
    const l = mistni[k]; const r = vzdalene[k]; const b = zaklad[k];
    let v: T | undefined;
    if (jeStejne(l, r, stejne)) v = l;
    else if (jeStejne(l, b, stejne)) v = r;
    else if (jeStejne(r, b, stejne)) v = l;
    else if (l === undefined) v = r;
    else if (r === undefined) v = l;
    else v = novejsi(l, r) === true ? l : r;
    if (v !== undefined) out[k] = v;
  }
  return out;
}

const kdyRadku = (json: string): string => {
  try { return String((JSON.parse(json) as { kdy?: unknown }).kdy ?? ''); } catch { return ''; }
};

export function sloucStav(mistni: ZkStav, vzdalene: ZkStav, zaklad: ZkStav): Pick<ZkStav, 'radky' | 'soubory'> {
  return {
    radky: slouc(mistni.radky, vzdalene.radky, zaklad.radky, (a, b) => a === b, (m, v) => {
      const a = kdyRadku(m); const b = kdyRadku(v);
      return a && b && a !== b ? a > b : null;
    }),
    soubory: slouc(mistni.soubory, vzdalene.soubory, zaklad.soubory, (a, b) => a.sha === b.sha,
      (m, v) => m.kdy !== v.kdy ? m.kdy > v.kdy : null)
  };
}

/* ------------------------------------------------------- místní stav */

const PREDPONA = '@zk/';

function relativne(hodnota: unknown, koren: string): unknown {
  if (typeof hodnota !== 'string' || !hodnota.startsWith(koren + path.sep)) return hodnota;
  return PREDPONA + hodnota.slice(koren.length + 1).split(path.sep).join('/');
}

function absolutne(hodnota: unknown, koren: string): unknown {
  if (typeof hodnota === 'string' && hodnota.startsWith(ODKAZ)) {
    const v = obsahy.get(hodnota.slice(ODKAZ.length));
    if (v === undefined) throw new Error('V úložišti chybí část dat kabiny — synchronizujte znovu z druhého počítače.');
    return v;
  }
  if (typeof hodnota !== 'string' || !hodnota.startsWith(PREDPONA)) return hodnota;
  return path.join(koren, ...hodnota.slice(PREDPONA.length).split('/'));
}

function klicRadku(tabulka: string, radek: Record<string, unknown>): string {
  return [tabulka, ...TABULKY[tabulka].map(one => String(radek[one]))].join('|');
}

function jsonRadku(radek: Record<string, unknown>, koren: string): string {
  const out: Record<string, unknown> = {};
  for (const k of Object.keys(radek).sort()) out[k] = naOdkaz(relativne(radek[k], koren));
  return JSON.stringify(out);
}

function naOdkaz(hodnota: unknown): unknown {
  if (typeof hodnota !== 'string' || hodnota.length <= DLOUHA) return hodnota;
  const sha = otisk(hodnota);
  obsahy.set(sha, hodnota);
  return ODKAZ + sha;
}

/** Řádky se starší verze (dlouhé hodnoty přímo v řádku) převede na odkazy */
function radkyNaOdkazy(radky: Record<string, string>): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [k, json] of Object.entries(radky)) {
    if (json.length <= DLOUHA) { out[k] = json; continue; }
    try {
      const r = JSON.parse(json) as Record<string, unknown>;
      const o: Record<string, unknown> = {};
      for (const kl of Object.keys(r).sort()) o[kl] = naOdkaz(r[kl]);
      out[k] = JSON.stringify(o);
    } catch { out[k] = json; }
  }
  return out;
}

/** Otisky dlouhých hodnot, na které řádky odkazují */
function odkazy(radky: Record<string, string | undefined>): Set<string> {
  const out = new Set<string>();
  for (const json of Object.values(radky)) {
    if (!json || !json.includes(ODKAZ)) continue;
    for (const m of json.matchAll(ODKAZY_V_JSONU)) out.add(m[1]);
  }
  return out;
}

function nactiRadky(koren: string): Record<string, string> {
  const out: Record<string, string> = {};
  for (const tabulka of Object.keys(TABULKY)) {
    let rows: Record<string, unknown>[] = [];
    try { rows = getDb().prepare(`SELECT * FROM ${tabulka}`).all() as Record<string, unknown>[]; } catch { continue; }
    for (const r of rows) out[klicRadku(tabulka, r)] = jsonRadku(r, koren);
  }
  return out;
}

/** Otisky souborů podle velikosti a času změny — přepočítá se jen změněné */
function nactiOtisky(koren: string): Record<string, { sha: string; velikost: number; kdy: number }> {
  try { return JSON.parse(fs.readFileSync(path.join(koren, OTISKY), 'utf8')) ?? {}; } catch { return {}; }
}

function nactiSoubory(koren: string): Record<string, ZkSoubor> {
  const cache = nactiOtisky(koren);
  const nova: typeof cache = {};
  const out: Record<string, ZkSoubor> = {};
  const projdi = (slozka: string, rel: string) => {
    let polozky: fs.Dirent[] = [];
    try { polozky = fs.readdirSync(slozka, { withFileTypes: true }); } catch { return; }
    for (const one of polozky) {
      if (one.name.startsWith('.') || one.name.endsWith('.tmp')) continue;
      const r = rel ? `${rel}/${one.name}` : one.name;
      const cela = path.join(slozka, one.name);
      if (one.isDirectory()) {
        if (!rel && BEZ_SYNCHRONIZACE.has(one.name)) continue;
        projdi(cela, r);
        continue;
      }
      if (!one.isFile() || !rel) continue;
      let st: fs.Stats;
      try { st = fs.statSync(cela); } catch { continue; }
      const kdy = Math.round(st.mtimeMs);
      const c = cache[r];
      let sha = c && c.velikost === st.size && c.kdy === kdy ? c.sha : '';
      if (!sha) {
        try { sha = crypto.createHash('sha1').update(fs.readFileSync(cela)).digest('hex'); } catch { continue; }
      }
      nova[r] = { sha, velikost: st.size, kdy };
      out[r] = { sha, kdy };
    }
  };
  projdi(koren, '');
  try { fs.writeFileSync(path.join(koren, OTISKY), JSON.stringify(nova)); } catch { /* jen zrychlení */ }
  return out;
}

export function mistniStav(): ZkStav {
  const koren = zkDir();
  return {
    verze: VERZE, kdy: new Date().toISOString(), zarizeni: deviceId(), nazev: deviceName(),
    radky: nactiRadky(koren), soubory: nactiSoubory(koren)
  };
}

const prazdny = (): ZkStav => ({ verze: VERZE, kdy: '', zarizeni: '', nazev: '', radky: {}, soubory: {} });

function nactiZaklad(): ZkStav {
  try {
    const z = JSON.parse(fs.readFileSync(path.join(zkDir(), ZAKLAD), 'utf8')) as ZkStav;
    if (!z || !z.radky || !z.soubory) return prazdny();
    return z.verze === VERZE ? z : { ...z, verze: VERZE, radky: radkyNaOdkazy(z.radky) };
  } catch { return prazdny(); }
}

function ulozZaklad(z: ZkStav): void {
  const cil = path.join(zkDir(), ZAKLAD);
  fs.writeFileSync(cil + '.tmp', JSON.stringify(z));
  fs.renameSync(cil + '.tmp', cil);
}

/* ------------------------------------------------------------ úložiště */

function hlavicky(typ?: string): Record<string, string> {
  const s = webStorage();
  return { apikey: s.key, Authorization: `Bearer ${s.key}`, ...(typ ? { 'Content-Type': typ } : {}) };
}

const adresa = (cesta: string) => `${webStorage().url}/storage/v1/object/${KBELIK}/${cesta.split('/').map(encodeURIComponent).join('/')}`;

async function zalozKbelik(): Promise<void> {
  const res = await fetch(`${webStorage().url}/storage/v1/bucket`, {
    method: 'POST', headers: hlavicky('application/json'),
    body: JSON.stringify({ id: KBELIK, name: KBELIK, public: false })
  });
  if (!res.ok && res.status !== 409) {
    const text = await res.text();
    if (!/already exists|duplicate/i.test(text)) throw new Error(`Úložiště pro synchronizaci nejde založit: ${res.status} ${text.slice(0, 160)}`);
  }
}

async function stahni(cesta: string): Promise<Buffer | null> {
  const res = await sOpakovanim(() => supabaseFetch(`${adresa(cesta)}?t=${Date.now()}`, { headers: hlavicky() }));
  if (res.status === 404 || res.status === 400) return null;
  if (!res.ok) throw new Error(`Stažení ${cesta} se nepovedlo: ${res.status} ${(await res.text()).slice(0, 160)}`);
  return Buffer.from(await res.arrayBuffer());
}

async function nahraj(cesta: string, data: Buffer, typ: string): Promise<void> {
  const poslat = () => supabaseFetch(adresa(cesta), {
    method: 'POST', headers: { ...hlavicky(typ), 'x-upsert': 'true', 'cache-control': 'no-cache' }, body: new Uint8Array(data)
  });
  let res = await sOpakovanim(poslat);
  if (res.status === 400 || res.status === 404) {
    const text = await res.text();
    if (!/bucket/i.test(text)) throw new Error(`Nahrání ${cesta} se nepovedlo: ${res.status} ${text.slice(0, 160)}`);
    await zalozKbelik();
    res = await sOpakovanim(poslat);
  }
  if (!res.ok) throw new Error(`Nahrání ${cesta} se nepovedlo: ${res.status} ${(await res.text()).slice(0, 160)}`);
}

const cestaSouboru = (sha: string) => `soubory/${sha.slice(0, 2)}/${sha}`;
const cestaObsahu = (sha: string) => `obsah/${sha.slice(0, 2)}/${sha}`;

interface Razitko { kdy: string; zarizeni: string; nazev: string }

async function razitko(): Promise<Razitko | null> {
  const b = await stahni('kdy.json');
  if (!b) return null;
  try { return JSON.parse(b.toString('utf8')); } catch { return null; }
}

async function vzdalenyStav(): Promise<ZkStav> {
  const b = await stahni('stav.json.gz');
  if (!b) return prazdny();
  const z = JSON.parse(zlib.gunzipSync(b).toString('utf8')) as ZkStav;
  if (!z || !CTENE_VERZE.has(z.verze)) throw new Error('Kabina v úložišti je z jiné verze aplikace — aktualizujte aplikaci na všech počítačích.');
  return z;
}

/* -------------------------------------------------------------- použití */

function zapisSoubor(cil: string, data: Buffer, kdy: number): void {
  fs.mkdirSync(path.dirname(cil), { recursive: true });
  fs.writeFileSync(cil + '.tmp', data);
  fs.renameSync(cil + '.tmp', cil);
  /* Čas změny jako na druhém Macu — jinak by se soubor příště vydával za místní změnu */
  try { const t = new Date(kdy); fs.utimesSync(cil, t, t); } catch { /* nevadí */ }
}

function sloupce(tabulka: string): Set<string> {
  try {
    return new Set((getDb().prepare(`PRAGMA table_info(${tabulka})`).all() as { name: string }[]).map(one => one.name));
  } catch { return new Set(); }
}

/** Zapíše do databáze řádky, které se sloučením změnily. Řádek změněný mezitím (kreslí se) se nechá na příště. */
function zapisRadky(pred: Record<string, string>, po: Record<string, string>, koren: string): number {
  const db = getDb();
  const sl: Record<string, Set<string>> = {};
  for (const t of Object.keys(TABULKY)) sl[t] = sloupce(t);
  let zmen = 0;
  const klice = new Set([...Object.keys(pred), ...Object.keys(po)]);
  const proved = db.transaction(() => {
    for (const k of klice) {
      if (pred[k] === po[k]) continue;
      const [tabulka, ...pk] = k.split('|');
      const pkSloupce = TABULKY[tabulka];
      if (!pkSloupce || pk.length !== pkSloupce.length) continue;
      const kde = pkSloupce.map(one => `${one} = ?`).join(' AND ');
      const ted = db.prepare(`SELECT * FROM ${tabulka} WHERE ${kde}`).get(...pk) as Record<string, unknown> | undefined;
      const tedJson = ted ? jsonRadku(ted, koren) : undefined;
      if (tedJson !== pred[k]) continue;
      if (po[k] === undefined) {
        db.prepare(`DELETE FROM ${tabulka} WHERE ${kde}`).run(...pk);
      } else {
        const radek = JSON.parse(po[k]) as Record<string, unknown>;
        const nazvy = Object.keys(radek).filter(one => sl[tabulka].has(one));
        db.prepare(`INSERT OR REPLACE INTO ${tabulka} (${nazvy.join(', ')}) VALUES (${nazvy.map(() => '?').join(', ')})`)
          .run(...nazvy.map(one => absolutne(radek[one], koren) as string | number | null));
      }
      zmen += 1;
    }
  });
  proved();
  return zmen;
}

/** Stejné řádky a soubory se stejným obsahem (na pořadí a časech nezáleží) */
export function stejneStavy(a: Pick<ZkStav, 'radky' | 'soubory'>, b: Pick<ZkStav, 'radky' | 'soubory'>): boolean {
  const ra = Object.keys(a.radky); const sa = Object.keys(a.soubory);
  if (ra.length !== Object.keys(b.radky).length || sa.length !== Object.keys(b.soubory).length) return false;
  return ra.every(k => a.radky[k] === b.radky[k]) && sa.every(k => b.soubory[k]?.sha === a.soubory[k].sha);
}

/**
 * Obrázky v úložišti, na které stav už neodkazuje (překreslené výrobky),
 * se smažou — nejvýš jednou denně a jen starší než den (druhý Mac je
 * mohl zrovna nahrát pro stav, který ještě nezapsal).
 */
async function uklidUloziste(stav: Pick<ZkStav, 'soubory' | 'radky'>): Promise<number> {
  const posledni = Date.parse(getSetting('zkSyncUklid', '') || '') || 0;
  if (Date.now() - posledni < 24 * 3600 * 1000) return 0;
  const chtene = new Set([
    ...Object.values(stav.soubory).map(one => cestaSouboru(one.sha)),
    ...[...odkazy(stav.radky)].map(cestaObsahu)
  ]);
  const vse = [...await seznamKbeliku('soubory/', KBELIK), ...await seznamKbeliku('obsah/', KBELIK)];
  const pryc = vse.filter(one => !chtene.has(one.cesta) && Date.now() - one.kdy > 24 * 3600 * 1000).map(one => one.cesta);
  for (let i = 0; i < pryc.length; i += 500) {
    const res = await fetch(`${webStorage().url}/storage/v1/object/${KBELIK}`, {
      method: 'DELETE', headers: hlavicky('application/json'), body: JSON.stringify({ prefixes: pryc.slice(i, i + 500) })
    });
    if (!res.ok) throw new Error(`Úklid úložiště synchronizace se nepovedl: ${res.status}`);
  }
  setSetting('zkSyncUklid', new Date().toISOString());
  return pryc.length;
}

/** Po šesti najednou — poprvé se posílají látky všech výrobků (stovky souborů) */
async function poSesti<T>(polozky: T[], udelej: (one: T) => Promise<void>): Promise<void> {
  let i = 0;
  const pracovnik = async () => { while (i < polozky.length) await udelej(polozky[i++]); };
  await Promise.all(Array.from({ length: Math.min(6, polozky.length) }, pracovnik));
}

let bezi: Promise<ZkSyncVysledek> | null = null;

/** Synchronizuje kabinu s úložištěm. Souběžné volání počká na běžící. */
export function synchronizuj(hlas?: (co: string) => void): Promise<ZkSyncVysledek> {
  if (bezi) return bezi;
  bezi = (async () => {
    try {
      let posledni: ZkSyncVysledek | null = null;
      for (let pokus = 0; pokus < 3; pokus++) {
        posledni = await jedenBeh(hlas ?? (() => undefined));
        if (posledni) return posledni;
      }
      throw new Error('Synchronizace se třikrát srazila s druhým počítačem — zkuste to za chvíli.');
    } finally { bezi = null; }
  })();
  return bezi;
}

/** Jeden průchod; null = mezitím zapsal jiný Mac, zkusit znovu. */
async function jedenBeh(hlas: (co: string) => void): Promise<ZkSyncVysledek | null> {
  const s = webStorage();
  if (!s.url || !s.key) throw new Error('Synchronizace kabiny potřebuje adresu Supabase a servisní klíč (Texty na webu).');
  const koren = zkDir();
  hlas('Porovnávám');
  obsahy.clear();
  const zakladSurovy = (() => { try { return JSON.parse(fs.readFileSync(path.join(koren, ZAKLAD), 'utf8')) as ZkStav; } catch { return null; } })();
  const zaklad = nactiZaklad();
  const mistni = mistniStav();
  const rz = await razitko();
  /* Úložiště se od poslední synchronizace nezměnilo: vzdálený stav = základ, nic se nestahuje */
  const vzdaleneBeze = !!rz && rz.kdy === zaklad.kdy;
  const mistneBeze = stejneStavy(mistni, zaklad);
  if (vzdaleneBeze && mistneBeze) {
    return { kdy: zaklad.kdy, stazeno: 0, odeslano: 0, souboruStazeno: 0, souboruOdeslano: 0, bezZmen: true };
  }
  hlas('Stahuji stav z úložiště');
  const zakladV2 = zakladSurovy?.verze === VERZE;
  const stazeny = vzdaleneBeze ? null : rz ? await vzdalenyStav() : prazdny();
  /* Úložiště je ještě ve verzi 1 (dlouhé hodnoty v řádcích) — zapíše se znovu po novu */
  const vzdaleneV1 = stazeny ? stazeny.verze !== VERZE && Object.keys(stazeny.radky).length > 0 : !zakladV2;
  /* Dlouhé hodnoty, které už v úložišti jsou: odkazy ze stavu verze 2 a ze základu verze 2 (ten se zapsal až po nahrání) */
  const vUlozistiObsah = new Set([
    ...(stazeny && stazeny.verze === VERZE ? odkazy(stazeny.radky) : []),
    ...(zakladV2 ? odkazy(zaklad.radky) : [])
  ]);
  const vzdalene = !stazeny ? zaklad : stazeny.verze === VERZE ? stazeny : { ...stazeny, verze: VERZE, radky: radkyNaOdkazy(stazeny.radky) };
  const m = sloucStav(mistni, vzdalene, zaklad);

  /* Dlouhé hodnoty řádků, které se tady zapíšou a nejsou tu */
  const chybi = new Set<string>();
  for (const [k, json] of Object.entries(m.radky)) {
    if (json === mistni.radky[k]) continue;
    for (const sha of odkazy({ k: json })) if (!obsahy.has(sha)) chybi.add(sha);
  }
  let obsahu = 0;
  await poSesti([...chybi], async sha => {
    const data = await stahni(cestaObsahu(sha));
    if (!data) throw new Error('V úložišti chybí část dat kabiny (látka výrobku) — synchronizujte znovu z počítače, kde vznikla.');
    obsahy.set(sha, data.toString('utf8'));
    hlas(`Stahuji látky (${++obsahu} z ${chybi.size})`);
  });

  /* Soubory z druhého Macu */
  const stahnout = Object.entries(m.soubory).filter(([k, v]) => mistni.soubory[k]?.sha !== v.sha);
  let souboruStazeno = 0;
  for (const [rel, v] of stahnout) {
    hlas(`Stahuji obrázky (${souboruStazeno + 1} z ${stahnout.length})`);
    const data = await stahni(cestaSouboru(v.sha));
    if (!data) throw new Error(`V úložišti chybí obrázek ${rel} — synchronizujte znovu z počítače, kde vznikl.`);
    zapisSoubor(path.join(koren, ...rel.split('/')), data, v.kdy);
    souboruStazeno += 1;
  }
  for (const rel of Object.keys(mistni.soubory)) {
    if (m.soubory[rel]) continue;
    try { fs.unlinkSync(path.join(koren, ...rel.split('/'))); } catch { /* už není */ }
  }
  const stazeno = zapisRadky(mistni.radky, m.radky, koren);

  /* Co je nového tady, jde do úložiště */
  const vUlozisti = new Set([...Object.values(vzdalene.soubory), ...Object.values(zaklad.soubory)].map(one => one.sha));
  const odeslat = Object.entries(m.soubory).filter(([, v]) => !vUlozisti.has(v.sha));
  const odeslanoSha = new Set<string>();
  for (const [rel, v] of odeslat) {
    if (odeslanoSha.has(v.sha)) continue;
    hlas(`Odesílám obrázky (${odeslanoSha.size + 1} z ${odeslat.length})`);
    let data: Buffer;
    try { data = fs.readFileSync(path.join(koren, ...rel.split('/'))); } catch { continue; }
    await nahraj(cestaSouboru(v.sha), data, 'application/octet-stream');
    odeslanoSha.add(v.sha);
  }
  /* Dlouhé hodnoty, které v úložišti ještě nejsou */
  const novyObsah = [...odkazy(m.radky)].filter(sha => !vUlozistiObsah.has(sha));
  let obsahuOdeslano = 0;
  await poSesti(novyObsah, async sha => {
    const text = obsahy.get(sha);
    if (text === undefined) return;
    await nahraj(cestaObsahu(sha), Buffer.from(text, 'utf8'), 'application/octet-stream');
    hlas(`Odesílám látky (${++obsahuOdeslano} z ${novyObsah.length})`);
  });
  const zmenaProUloziste = vzdaleneV1 || !stejneStavy(m, vzdalene);
  let odeslano = 0;
  let kdy = rz?.kdy ?? '';
  if (zmenaProUloziste) {
    /* Mezitím zapsal jiný Mac? Pak znovu od začátku (stažené už sedí, příště se jen porovná). */
    const znovu = await razitko();
    if ((znovu?.kdy ?? '') !== (rz?.kdy ?? '')) {
      /* Ze stavu verze 1 odkazy na dlouhé hodnoty v úložišti ještě nejsou — základ se tak neoznačí */
      ulozZaklad({ ...vzdalene, verze: vzdaleneV1 ? 1 : VERZE, radky: { ...vzdalene.radky }, soubory: { ...vzdalene.soubory } });
      return null;
    }
    hlas('Zapisuji stav do úložiště');
    kdy = new Date().toISOString();
    const stav: ZkStav = { verze: VERZE, kdy, zarizeni: deviceId(), nazev: deviceName(), radky: m.radky, soubory: m.soubory };
    await nahraj('stav.json.gz', zlib.gzipSync(Buffer.from(JSON.stringify(stav))), 'application/gzip');
    await nahraj('kdy.json', Buffer.from(JSON.stringify({ kdy, zarizeni: stav.zarizeni, nazev: stav.nazev })), 'application/json');
    for (const k of new Set([...Object.keys(m.radky), ...Object.keys(vzdalene.radky)])) if (m.radky[k] !== vzdalene.radky[k]) odeslano += 1;
  }
  ulozZaklad({ verze: VERZE, kdy, zarizeni: deviceId(), nazev: deviceName(), radky: m.radky, soubory: m.soubory });
  setSetting('zkSyncKdy', new Date().toISOString());
  try { await uklidUloziste(m); } catch { /* úklid počká na příště */ }
  return { kdy, stazeno, odeslano, souboruStazeno, souboruOdeslano: odeslanoSha.size, bezZmen: false };
}

/* ------------------------------------------------------------ zapnutí */

export function syncZapnuta(): boolean {
  return getSetting('zkSyncZapnuto', '0') === '1';
}

export function syncStav(): { zapnuto: boolean; kdy: string; pripraveno: boolean; chyba: string } {
  const s = webStorage();
  return {
    zapnuto: syncZapnuta(),
    kdy: getSetting('zkSyncKdy', '') ?? '',
    pripraveno: !!(s.url && s.key),
    chyba: getSetting('zkSyncChyba', '') ?? ''
  };
}

export function zapniSync(zapnout: boolean): void {
  setSetting('zkSyncZapnuto', zapnout ? '1' : '0');
}

/** Soukromý kbelík pro další synchronizace (poukazy) — stejné stahování a nahrávání. */
export { stahni as stahniZPrace, nahraj as nahrajDoPrace };
