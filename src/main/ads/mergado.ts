/**
 * Mergado — správa produktových feedů (Google, Heureka, Zboží…).
 *
 * Patrik (2. 12.): „využíváme i Mergado, které by mělo mít API… vhodně
 * integrovat s maximálním využitím potenciálu". Feed je pro Nákupy totéž
 * co texty pro Vyhledávání: co ve feedu chybí nebo je skryté, to reklama
 * neukáže. Poradce proto vidí do Mergada — kolik produktů je v kterém
 * výstupu, kolik je skrytých a proč, a umí v produktech hledat dotazem
 * MQL (např. „PRICE_VAT < 300", „AVAILABILITY = 'out of stock'").
 *
 * Přihlášení: osobní přístupový token (PAT) z Mergada (profil → API a
 * přístupy → Vytvořit token, oprávnění pro e-shopy a projekty ke čtení).
 * Posílá se jako `Authorization: Bearer`. Verze API je připíchnutá
 * hlavičkou, aby se odpovědi nezměnily pod rukama.
 *
 * Zatím jen čtení. Zápis pravidel (štítky produktů, skrývání) přijde,
 * až se na skutečném účtu ověří tvar odpovědí — Mergado ho veřejně
 * celý nepopisuje a chybné pravidlo by rozbilo feed všem kanálům.
 */
import { getSetting, setSetting } from '../db';
import { encrypt, decrypt } from '../secure';

const API = 'https://api.mergado.com';
const VERZE = '2026-10-02';
const TOKEN_KEY = 'adsMergadoToken';

export interface MergadoConfig { shopId: string; projects: { id: string; name: string; url: string }[]; hasToken: boolean; lastError: string }

export function mergadoToken(): string {
  const raw = getSetting(TOKEN_KEY, '') || '';
  if (!raw) return '';
  try { return decrypt(raw); } catch { return ''; }
}

export function mergadoConfig(): MergadoConfig {
  let projects: MergadoConfig['projects'] = [];
  try { projects = JSON.parse(getSetting('adsMergadoProjects', '[]') || '[]'); } catch { projects = []; }
  return { shopId: getSetting('adsMergadoShop', '') || '', projects: Array.isArray(projects) ? projects : [], hasToken: !!mergadoToken(),
    lastError: getSetting('adsMergadoError', '') || '' };
}

type Fetch = (url: string, init: RequestInit) => Promise<Response>;
let fetcher: Fetch | null = null;
/** Jen pro zkoušky. */
export function nastavFetch(fn: Fetch | null): void { fetcher = fn; }

export function vysvetli(status: number, body: any): string {
  const msg = String(body?.message ?? body?.detail ?? body?.error ?? body?.errors?.[0]?.message ?? '').slice(0, 200);
  if (status === 401) return 'Mergado token nepřijal — vytvoř nový (profil → API a přístupy) a vlož ho v Reklamy → Nastavení → Mergado.';
  if (status === 403) return `Mergado: token nemá oprávnění${msg ? ` (${msg})` : ''} — při vytváření tokenu zaškrtni čtení e-shopů a projektů.`;
  if (status === 404) return `Mergado: nenalezeno${msg ? ` (${msg})` : ''} — zkontroluj číslo e-shopu.`;
  if (status === 429) return 'Mergado: příliš mnoho dotazů — zkus to za chvíli.';
  return `Mergado: ${status}${msg ? ` ${msg}` : ''}`;
}

async function zavolej(path: string, params: Record<string, string> = {}): Promise<any> {
  const token = mergadoToken();
  if (!token) throw new Error('Chybí Mergado token (Reklamy → Nastavení → Mergado).');
  const url = new URL(`${API}/${path.replace(/^\//, '')}`);
  for (const [k, v] of Object.entries(params)) url.searchParams.set(k, v);
  const res = await (fetcher ?? fetch)(url.toString(), {
    headers: { Authorization: `Bearer ${token}`, Accept: 'application/json', 'use-mergado-api-version': VERZE }
  });
  const text = await res.text();
  let json: any = null;
  try { json = text ? JSON.parse(text) : null; } catch { json = null; }
  if (!res.ok) throw Object.assign(new Error(vysvetli(res.status, json)), { status: res.status });
  return json;
}

const seznam = (json: any): any[] => (Array.isArray(json) ? json : Array.isArray(json?.data) ? json.data : []);

/** Uloží token a zkusí, co je vidět: uživatel, jeho e-shopy (když API dovolí), projekty. */
export async function pripoj(token: string, shopId = ''): Promise<{ shops: { id: string; name: string }[]; message: string }> {
  /* „__keep__" = token se nemění, jen se znovu načtou e-shopy a projekty */
  if (token !== '__keep__') setSetting(TOKEN_KEY, token.trim() ? encrypt(token.trim()) : '');
  if (!token.trim()) { setSetting('adsMergadoProjects', '[]'); setSetting('adsMergadoShop', ''); return { shops: [], message: 'Mergado odpojené.' }; }
  let shops: { id: string; name: string }[] = [];
  try {
    const me = await zavolej('me/');
    const userId = String(me?.id ?? me?.data?.id ?? '');
    if (userId) {
      const s = await zavolej(`users/${userId}/shops/`, { limit: '100' });
      shops = seznam(s).map((one: any) => ({ id: String(one?.id ?? ''), name: String(one?.name ?? one?.url ?? one?.id ?? '') })).filter(one => one.id);
    }
  } catch { /* seznam e-shopů nemusí token dovolit — číslo jde zadat ručně */ }
  const shop = shopId.replace(/\D/g, '') || (shops.length === 1 ? shops[0].id : '');
  if (shop) setSetting('adsMergadoShop', shop);
  let message = shops.length ? `Token funguje, e-shopů: ${shops.length}.` : 'Token uložen.';
  if (shop) {
    const projekty = await nactiProjekty();
    message += ` Projektů (výstupů feedu): ${projekty.length}.`;
  } else if (!shops.length) {
    message += ' Doplň číslo e-shopu (je v adrese v Mergadu: app.mergado.com/shops/ČÍSLO/…).';
  }
  setSetting('adsMergadoError', '');
  return { shops, message };
}

/** Projekty (výstupy feedu) vybraného e-shopu. */
export async function nactiProjekty(): Promise<MergadoConfig['projects']> {
  const shop = getSetting('adsMergadoShop', '') || '';
  if (!shop) throw new Error('Vyber nebo zadej e-shop v Mergadu.');
  const json = await zavolej(`shops/${shop}/projects/`, { limit: '100' });
  const list = seznam(json).map((p: any) => ({ id: String(p?.id ?? ''), name: String(p?.name ?? p?.id ?? ''), url: String(p?.url ?? '') })).filter(p => p.id);
  setSetting('adsMergadoProjects', JSON.stringify(list));
  return list;
}

export interface MergadoProjekt {
  id: string; name: string; url: string;
  produktu: number | null; skrytych: number | null;
  zmenaDat: string; synchronizace: string; testovaci: boolean; vypnuty: boolean;
  chyba: string;
}

/** Stav projektů: kolik produktů, kolik skrytých, kdy naposledy prošla data. */
export async function prehled(): Promise<MergadoProjekt[]> {
  const cfg = mergadoConfig();
  const out: MergadoProjekt[] = [];
  for (const p of cfg.projects) {
    const one: MergadoProjekt = { id: p.id, name: p.name, url: p.url, produktu: null, skrytych: null, zmenaDat: '', synchronizace: '', testovaci: false, vypnuty: false, chyba: '' };
    try {
      const d = await zavolej(`projects/${p.id}/`);
      one.zmenaDat = String(d?.data_changed_at ?? ''); one.synchronizace = String(d?.data_synced_at ?? '');
      one.testovaci = !!d?.in_testing_mode; one.vypnuty = !!d?.turned_off;
      const vse = await zavolej(`projects/${p.id}/products/`, { limit: '1', fields: 'id' });
      one.produktu = Number(vse?.total_results ?? NaN);
      const skryte = await zavolej(`projects/${p.id}/products/`, { limit: '1', fields: 'id', is_hidden: 'true' });
      one.skrytych = Number(skryte?.total_results ?? NaN);
      if (!Number.isFinite(one.produktu)) one.produktu = null;
      if (!Number.isFinite(one.skrytych)) one.skrytych = null;
    } catch (e: any) { one.chyba = String(e?.message ?? e); }
    out.push(one);
  }
  return out;
}

/**
 * Produkty projektu podle dotazu MQL — vrací vybrané hodnoty (ITEM_ID,
 * PRODUCTNAME, PRICE_VAT…). Mergado dotaz vyhodnotí samo.
 */
export async function produkty(projectId: string, mql: string, hodnoty: string[], limit = 50, skryte?: boolean): Promise<{ celkem: number | null; radky: Record<string, unknown>[] }> {
  const params: Record<string, string> = { limit: String(Math.max(1, Math.min(200, limit))), fields: 'id,extracted_values,is_hidden' };
  if (mql.trim()) params.mql = mql.trim();
  if (hodnoty.length) params.values_to_extract = JSON.stringify(hodnoty.slice(0, 12));
  if (typeof skryte === 'boolean') params.is_hidden = String(skryte);
  const json = await zavolej(`projects/${projectId}/products/`, params);
  return {
    celkem: Number.isFinite(Number(json?.total_results)) ? Number(json.total_results) : null,
    radky: seznam(json).map((one: any) => ({ id: one?.id, skryty: one?.is_hidden, ...(one?.extracted_values ?? {}) }))
  };
}
