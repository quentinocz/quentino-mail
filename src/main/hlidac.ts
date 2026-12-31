/**
 * Hlídač v Supabase — strana aplikace.
 *
 * Sama aplikace v telefonu poštu hlídat nemůže (iOS ji uspí) a Mac bývá
 * vypnutý. Hlídá proto funkce v Supabase (`supabase/hlidac`), stejně jako to
 * mají na svých serverech Outlook nebo Spark. Mac zůstává jako záloha: vlastní
 * nálezy hlásí přes hlídače, takže se nic neohlásí dvakrát, a když hlídač
 * neodpovídá, pošle je sám přes ntfy.
 *
 * Klíče: `hlidacKlic` je hlavní, má ho jen Mac (šifrovaně, mezi Macy přes
 * trezor) a funkce. Telefon dostane odvozený, se kterým se umí jen přihlásit
 * k odběru. Hesla ke schránkám leží v databázi zašifrovaná hlavním klíčem.
 */
import crypto from 'crypto';
import { getSetting, setSetting } from './db';
import { decrypt, encrypt } from './secure';
import { getAccountWithPassword, listAccounts } from './accounts';
import { shopHosts } from './ordercard';
import { getSettings } from './settings';
import { hlidacSql, HLIDAC_SQL_PRYC } from './hlidacSql';
import { HLIDAC_KOD } from './hlidacKod';
import type { HlidacStav, NotifyKind } from '../shared/types';

const BUNDLE_ID = 'cz.quentino.app';
const API = 'https://api.supabase.com/v1';

const projekt = () => (getSetting('chatSupabaseUrl', '') || '').trim().replace(/\/+$/, '');
const klic = () => { const k = getSetting('hlidacKlic', '') || ''; try { return k ? decrypt(k) : ''; } catch { return ''; } };
export const odvozeny = (hlavni: string, ucel: string) => crypto.createHmac('sha256', hlavni).update(ucel).digest('hex');
export const hlidacZapnuty = () => getSetting('hlidacZapnuto', '0') === '1' && !!klic() && !!getSetting('hlidacUrl', '');

function zalozKlic(): string {
  let k = klic();
  if (!k) { k = crypto.randomBytes(32).toString('hex'); setSetting('hlidacKlic', encrypt(k)); }
  return k;
}

async function volej(akce: string, data: Record<string, unknown> = {}, limit = 15_000): Promise<any> {
  const res = await fetch(getSetting('hlidacUrl', '') || '', {
    method: 'POST', headers: { 'Content-Type': 'application/json', 'x-hlidac': klic() },
    body: JSON.stringify({ akce, ...data }), signal: AbortSignal.timeout(limit)
  });
  const t = await res.text();
  let out: any = null;
  try { out = JSON.parse(t); } catch { /* chybová stránka */ }
  if (!res.ok || !out) throw new Error(out?.error || out?.message || `Hlídač odpověděl ${res.status}`);
  return out;
}

export interface Udalost { druh: NotifyKind; titulek: string; text: string; odkaz?: string; klic?: string }

/** Předá nález hlídači. `false` = nepovedlo se a má se poslat postaru. */
export async function ohlas(udalosti: Udalost[]): Promise<boolean> {
  if (!hlidacZapnuty()) return false;
  try { return !!(await volej('ohlas', { udalosti }, 20_000)).ok; } catch { return false; }
}

/* ---------- co hlídač potřebuje vědět ---------- */

/** Schránky, heslo se přidává jen do otisku a do samotného odeslání. */
function ucty() {
  return listAccounts().flatMap(a => {
    const s = getAccountWithPassword(a.id);
    return s?.password ? [{ email: s.email, host: s.imapHost, port: s.imapPort, tls: s.imapSecure, user: s.username, heslo: s.password }] : [];
  });
}

function obecneHodnoty() {
  const s = getSettings();
  return {
    ntfyServer: s.notifyServer, ntfyTopic: s.notifyTopic, ntfy: s.hlidacNtfy,
    posta: s.notifyPhone && s.notifyPhoneMail, objednavky: s.notifyPhone && s.notifyPhoneOrder, chat: s.notifyPhone && s.notifyPhoneChat,
    domeny: shopHosts()
  };
}

const otisk = (x: unknown) => crypto.createHash('sha256').update(JSON.stringify(x)).digest('hex');

/** Pošle hlídači, co se od minula změnilo. Prázdný seznam schránek se neposílá — smazal by je. */
export async function srovnej(vse = false): Promise<void> {
  if (!hlidacZapnuty()) return;
  const o = obecneHodnoty();
  if (vse || getSetting('hlidacOtisk:obecne', '') !== otisk(o)) {
    await volej('obecne', { hodnoty: o });
    setSetting('hlidacOtisk:obecne', otisk(o));
  }
  const u = ucty();
  /*
   * Schránka se zamčeným heslem (klíčenka) se nesmí tvářit jako smazaná.
   * Posílá se jen úplný seznam.
   */
  if (!u.length || u.length !== listAccounts().length) return;
  if (vse || getSetting('hlidacOtisk:ucty', '') !== otisk(u)) {
    await volej('ucty', { ucty: u }, 60_000);
    setSetting('hlidacOtisk:ucty', otisk(u));
  }
}

let odklad: NodeJS.Timeout | null = null;
/** Po uložení nastavení nebo účtu; s odkladem, ať psaní do pole není deset dotazů. */
export function srovnejBrzy(): void {
  if (!hlidacZapnuty()) return;
  if (odklad) clearTimeout(odklad);
  odklad = setTimeout(() => { void srovnej().catch(() => { /* zkusí se v pravidelném kole */ }); }, 2500);
}

/* ---------- zapnutí ---------- */

const adresa = () => {
  const p = projekt();
  if (!/^https:\/\/[a-z0-9]{20}\.supabase\.co$/.test(p)) throw new Error('Nejdřív vyplň adresu Supabase projektu v Nastavení chatu.');
  return { ref: p.slice(8, 28), url: `${p}/functions/v1/hlidac` };
};

export function podklady(): { sql: string; kod: string; klic: string; url: string; ref: string } {
  const { ref, url } = adresa();
  const k = zalozKlic();
  return { sql: hlidacSql(url, odvozeny(k, 'cron')), kod: HLIDAC_KOD, klic: k, url, ref };
}

const pauza = (ms: number) => new Promise(done => setTimeout(done, ms));

/** Funkce i tajemství se po nahrání rozbíhají pár vteřin. */
async function propojeni(pokusu: number, cekat = 3000): Promise<HlidacStav> {
  const { url } = adresa();
  const k = zalozKlic();
  const pred = [getSetting('hlidacUrl', '') || '', getSetting('hlidacZapnuto', '0') || '0'];
  setSetting('hlidacUrl', url);
  let posledni = '';
  for (let i = 0; i < pokusu; i++) {
    if (i) await pauza(cekat);
    try {
      await volej('stav');
      setSetting('hlidacZapnuto', '1');
      setSetting('hlidacTelefon', odvozeny(k, 'telefon'));
      setSetting('stateStamp', new Date().toISOString());
      await srovnej(true);
      return stav();
    } catch (e: any) { posledni = String(e?.message ?? e); }
  }
  setSetting('hlidacUrl', pred[0]);
  setSetting('hlidacZapnuto', pred[1]);
  throw new Error(`Hlídač se neozval: ${posledni}`);
}

export const propoj = () => propojeni(2);

async function sprava(token: string, cesta: string, init: { method?: string; json?: unknown; form?: FormData }): Promise<any> {
  const res = await fetch(`${API}${cesta}`, {
    method: init.method ?? 'POST', signal: AbortSignal.timeout(90_000),
    headers: { Authorization: `Bearer ${token}`, ...(init.json ? { 'Content-Type': 'application/json' } : {}) },
    body: init.json ? JSON.stringify(init.json) : init.form
  });
  const t = await res.text();
  if (res.ok) { try { return JSON.parse(t); } catch { return t; } }
  if (res.status === 401) throw new Error('Supabase token neplatí — vytvoř nový.');
  if (res.status === 403) throw new Error('Token nemá k tomuhle projektu práva.');
  let zprava = t;
  try { zprava = JSON.parse(t).message ?? t; } catch { /* text */ }
  throw new Error(`Supabase ${res.status}: ${String(zprava).slice(0, 240)}`);
}

/**
 * Nasadí hlídače jedním klepnutím přes správu Supabase. Osobní token se
 * použije jen tady a nikam se neukládá — uživatel ho pak může smazat.
 */
export async function nainstaluj(token: string, krok: (text: string) => void = () => {}): Promise<HlidacStav> {
  const t = token.trim();
  if (!t) throw new Error('Vlož token ze Supabase.');
  const p = podklady();
  krok('Ukládám tajemství…');
  await sprava(t, `/projects/${p.ref}/secrets`, { json: [{ name: 'HLIDAC_KLIC', value: p.klic }] });
  krok('Nahrávám funkci…');
  const form = new FormData();
  form.append('metadata', JSON.stringify({ name: 'hlidac', entrypoint_path: 'index.ts', verify_jwt: false }));
  form.append('file', new Blob([p.kod], { type: 'application/typescript' }), 'index.ts');
  await sprava(t, `/projects/${p.ref}/functions/deploy?slug=hlidac`, { form });
  krok('Zakládám tabulky a plánovač…');
  await sprava(t, `/projects/${p.ref}/database/query`, { json: { query: p.sql } });
  krok('Čekám, až se rozběhne…');
  return propojeni(12);
}

/** Jen hlídač; tabulky v Supabase uklidí `HLIDAC_SQL_PRYC`. */
export function vypni(): { sql: string } {
  setSetting('hlidacZapnuto', '0');
  setSetting('stateStamp', new Date().toISOString());
  return { sql: HLIDAC_SQL_PRYC };
}

/* ---------- stav a zkoušky ---------- */

export async function stav(): Promise<HlidacStav> {
  const zaklad: HlidacStav = { zapnuto: hlidacZapnuty(), projekt: projekt(), ok: false, error: '', beh: '', ucty: [], telefony: [], apns: null, ntfy: false, push: null, stary: false };
  if (!zaklad.zapnuto) return zaklad;
  try {
    const s = await volej('stav');
    const verze = Number(/VERZE = (\d+)/.exec(HLIDAC_KOD)?.[1] ?? 0);
    return { ...zaklad, ok: true, beh: s.beh, ucty: s.ucty, telefony: s.telefony, apns: s.apns, ntfy: s.ntfy, push: s.push, stary: Number(s.verze) < verze };
  } catch (e: any) { return { ...zaklad, error: String(e?.message ?? e) }; }
}

export const zkusPush = () => volej('test', {}, 30_000) as Promise<{ ok: boolean; push: number; ntfy: boolean; chyba: string }>;

export async function ulozApns(p: { p8: string; keyId: string; teamId: string }): Promise<HlidacStav> {
  if (!/^[A-Z0-9]{10}$/.test(p.keyId.trim())) throw new Error('Key ID má deset znaků — je v názvu souboru AuthKey_XXXXXXXXXX.p8.');
  if (!/^[A-Z0-9]{10}$/.test(p.teamId.trim())) throw new Error('Team ID má deset znaků — najdeš ho na developer.apple.com → Membership details.');
  await volej('apns', { ...p, bundleId: BUNDLE_ID });
  return stav();
}
