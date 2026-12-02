/**
 * Google Analytics 4 napřímo — Data API (reporty) a Admin API (seznam služeb).
 *
 * Patrik (2. 12.): „předělat závislost na Sequelu, aby se využívalo API
 * od Google". Přihlášení je stejný **servisní účet** jako u Google Ads:
 * klíč se nahrává jednou v Reklamách a jeho e-mail se v Google Analytics
 * přidá jako uživatel (Správce → Správa přístupu ke službě → Čtenář;
 * pro zakládání publik Editor nebo Marketér). Žádný prostředník, žádné
 * překládání čísel do řeči a zpátky, a Google za Data API nic neúčtuje
 * (služba má denní kvótu tokenů, kterou pár reportů denně nevyčerpá).
 *
 * Reporty se popisují stejně jako dřív pro Sequel — `{ startDate,
 * endDate, dimensions, metrics, limit, orderBy }` — a vrací se jako
 * řádky-objekty `{ sessionSourceMedium: 'google / cpc', sessions: '120' }`.
 * Zbytek modulu ga4.ts tak zůstal, jak byl.
 */
import { serviceAccessToken, serviceEmail as emailZKlice } from './ads/google';

export const SCOPE_READ = 'https://www.googleapis.com/auth/analytics.readonly';
export const SCOPE_EDIT = 'https://www.googleapis.com/auth/analytics.edit';
const DATA_API = 'https://analyticsdata.googleapis.com/v1beta';
const ADMIN_API = 'https://analyticsadmin.googleapis.com';

/** Jeden report tak, jak ho skládá ga4.ts. */
export interface Ga4Call {
  id: string;
  input: {
    startDate: string;
    endDate: string;
    dimensions: string[];
    metrics: string[];
    limit?: number;
    orderBy?: { metric?: string; dimension?: string; desc?: boolean }[];
    /** Filtr na rozměr: přesná hodnota, začátek nebo obsahuje */
    filter?: { dimension: string; match: 'EXACT' | 'BEGINS_WITH' | 'CONTAINS' | 'FULL_REGEXP'; value: string } | null;
  };
}

type Fetch = (url: string, init: RequestInit) => Promise<Response>;
let fetcher: Fetch | null = null;
/** Jen pro zkoušky: podstrčené volání ven. */
export function nastavFetch(fn: Fetch | null): void { fetcher = fn; }

/**
 * Volání přes síťovou vrstvu Electronu (systémové proxy, DNS jako
 * prohlížeč); mimo Electron obyčejný fetch.
 */
async function httpFetch(url: string, init: RequestInit): Promise<Response> {
  if (fetcher) return fetcher(url, init);
  try {
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    const { net } = require('electron');
    if (net?.fetch) return await net.fetch(url, init as any);
  } catch { /* mimo Electron */ }
  return fetch(url, init);
}

let tokenFn: (scope: string) => Promise<string> = serviceAccessToken;
let emailFn: () => string = emailZKlice;
/** Jen pro zkoušky: podstrčený token a e-mail servisního účtu. */
export function nastavToken(fn: ((scope: string) => Promise<string>) | null, email?: string): void {
  tokenFn = fn ?? serviceAccessToken;
  emailFn = fn && email !== undefined ? () => email : emailZKlice;
}

/** E-mail servisního účtu (ten se přidává do GA4 jako uživatel). */
export function serviceEmail(): string { return emailFn(); }

/** Číslo služby GA4 bez předpony („properties/123" i „123" → „123"). */
export function cisloSluzby(value: string): string {
  return String(value ?? '').replace(/^properties\//, '').replace(/\D/g, '');
}

/**
 * Chyba Googlu česky a s radou, co udělat. Nejčastější jsou tři:
 * služba nemá servisní účet mezi uživateli, v Google Cloudu není zapnuté
 * API, a jméno metriky/rozměru, které GA4 nezná.
 */
export function vysvetliChybu(status: number, body: any, api: 'data' | 'admin' = 'data'): string {
  const err = body?.error ?? {};
  const message = String(err.message ?? `HTTP ${status}`);
  const reason = String(err.details?.find((one: any) => one?.reason)?.reason ?? err.status ?? '');
  const email = serviceEmail();
  if (/SERVICE_DISABLED|has not been used in project|is disabled/i.test(`${reason} ${message}`)) {
    const nazev = api === 'admin' ? 'Google Analytics Admin API' : 'Google Analytics Data API';
    const odkaz = message.match(/https:\/\/console\.developers\.google\.com\/[^\s"]+/)?.[0];
    return `V Google Cloudu není zapnuté ${nazev}. Zapni ho v projektu servisního účtu`
      + (odkaz ? ` (${odkaz})` : ' (APIs & Services → Library)') + ' a za pár minut to zkus znovu.';
  }
  if (status === 403 || /PERMISSION_DENIED|sufficient permissions/i.test(`${reason} ${message}`)) {
    return `Servisní účet${email ? ` ${email}` : ''} nemá přístup ke službě Google Analytics. `
      + 'V GA4: Správce → Správa přístupu ke službě → + → přidej ten e-mail jako Čtenáře '
      + '(pro zakládání publik jako Editora).';
  }
  if (status === 404) return `Služba Google Analytics nenalezena — zkontroluj číslo služby v nastavení. (${message.slice(0, 160)})`;
  if (status === 400) return `Google Analytics report odmítl: ${message.slice(0, 240)}`;
  if (status === 429 || /RESOURCE_EXHAUSTED/.test(reason)) return 'Google Analytics: vyčerpaná kvóta dotazů — zkus to za hodinu.';
  return `Google Analytics: ${message.slice(0, 240)}`;
}

async function zavolej(url: string, init: { method?: string; body?: unknown; scope?: string }, api: 'data' | 'admin'): Promise<any> {
  const token = await tokenFn(init.scope ?? SCOPE_READ);
  const send = () => httpFetch(url, {
    method: init.method ?? (init.body !== undefined ? 'POST' : 'GET'),
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    ...(init.body !== undefined ? { body: JSON.stringify(init.body) } : {}),
    signal: AbortSignal.timeout(90_000)
  });
  let res: Response;
  try { res = await send(); } catch {
    try { res = await send(); } catch (e: any) {
      throw new Error(`Nepodařilo se spojit s Google Analytics: ${String(e?.cause?.message ?? e?.message ?? e).slice(0, 120)}`);
    }
  }
  const text = await res.text();
  let json: any = null;
  try { json = text ? JSON.parse(text) : null; } catch { json = null; }
  if (!res.ok) throw Object.assign(new Error(vysvetliChybu(res.status, json, api)), { status: res.status });
  return json;
}

/** Popis reportu pro Google. */
export function pozadavek(input: Ga4Call['input']): any {
  const out: any = {
    dateRanges: [{ startDate: input.startDate, endDate: input.endDate }],
    dimensions: input.dimensions.map(name => ({ name })),
    metrics: input.metrics.map(name => ({ name })),
    limit: String(Math.max(1, Math.min(250_000, Math.round(input.limit ?? 10_000)))),
    keepEmptyRows: false
  };
  if (input.orderBy?.length) {
    out.orderBys = input.orderBy.map(one => (one.metric
      ? { metric: { metricName: one.metric }, desc: !!one.desc }
      : { dimension: { dimensionName: one.dimension }, desc: !!one.desc }));
  }
  if (input.filter) {
    out.dimensionFilter = {
      filter: { fieldName: input.filter.dimension, stringFilter: { matchType: input.filter.match, value: input.filter.value, caseSensitive: false } }
    };
  }
  return out;
}

/** Odpověď Googlu → řádky-objekty se jmény sloupců. */
export function radkyZReportu(report: any): Record<string, string>[] {
  const dims: string[] = (report?.dimensionHeaders ?? []).map((one: any) => String(one?.name ?? ''));
  const mets: string[] = (report?.metricHeaders ?? []).map((one: any) => String(one?.name ?? ''));
  return (report?.rows ?? []).map((row: any) => {
    const out: Record<string, string> = {};
    dims.forEach((name, i) => { out[name] = String(row?.dimensionValues?.[i]?.value ?? ''); });
    mets.forEach((name, i) => { out[name] = String(row?.metricValues?.[i]?.value ?? ''); });
    return out;
  });
}

/**
 * Spustí reporty — po pěti v jednom volání (víc Google v dávce nebere).
 * Vrací tabulky ve stejném pořadí jako `calls`.
 */
export async function spustReporty(propertyId: string, calls: Ga4Call[]): Promise<{ tables: Record<string, string>[][]; detail: string }> {
  const id = cisloSluzby(propertyId);
  if (!id) throw new Error('Chybí číslo služby Google Analytics (Nastavení → AI přehled → Google Analytics).');
  const tables: Record<string, string>[][] = [];
  const detail: string[] = [];
  for (let i = 0; i < calls.length; i += 5) {
    const davka = calls.slice(i, i + 5);
    const json = await zavolej(`${DATA_API}/properties/${id}:batchRunReports`, { body: { requests: davka.map(one => pozadavek(one.input)) } }, 'data');
    const reports: any[] = json?.reports ?? [];
    davka.forEach((call, k) => {
      const rows = radkyZReportu(reports[k]);
      tables.push(rows);
      detail.push(`${call.id}: ${rows.length} řádků (${call.input.dimensions.join(', ')} × ${call.input.metrics.join(', ')})`);
    });
  }
  return { tables, detail: detail.join('\n') };
}

/** Služby GA4, ke kterým servisní účet vidí (Admin API, accountSummaries). */
export async function sluzby(): Promise<{ id: string; name: string }[]> {
  const out: { id: string; name: string }[] = [];
  let pageToken = '';
  for (let page = 0; page < 10; page++) {
    const json = await zavolej(`${ADMIN_API}/v1beta/accountSummaries?pageSize=200${pageToken ? `&pageToken=${encodeURIComponent(pageToken)}` : ''}`, {}, 'admin');
    for (const acc of json?.accountSummaries ?? []) {
      for (const prop of acc?.propertySummaries ?? []) {
        const id = cisloSluzby(prop?.property ?? '');
        if (id) out.push({ id, name: `${prop?.displayName ?? id} (${acc?.displayName ?? 'účet'})` });
      }
    }
    pageToken = json?.nextPageToken ?? '';
    if (!pageToken) break;
  }
  return out;
}

/** Volání Admin API (publika) — pro ga4admin; rozsah se dá zvolit. */
export async function admin(path: string, init: { method?: string; body?: unknown; scope?: string } = {}): Promise<any> {
  return zavolej(`${ADMIN_API}/${path.replace(/^\//, '')}`, init, 'admin');
}


/** Vybrané služby GA4 (víc webů pod jedním účtem: CZ, SK, COM). Starší nastavení = jedna. */
export function vybraneSluzby(get: (k: string) => string): string[] {
  let ids: string[] = [];
  try { ids = JSON.parse(get('ga4PropertyIds') || '[]'); } catch { ids = []; }
  ids = (Array.isArray(ids) ? ids : []).map(cisloSluzby).filter(Boolean);
  if (!ids.length) { const one = cisloSluzby(get('ga4PropertyId') || ''); if (one) ids = [one]; }
  return [...new Set(ids)];
}

/**
 * Sloučí tabulky z víc služeb: řádky se stejnými rozměry se sečtou
 * (návštěvy CZ + SK + COM), pak se znovu seřadí a zkrátí podle zadání.
 */
export function slouc(call: Ga4Call, tabulky: Record<string, string>[][]): Record<string, string>[] {
  if (tabulky.length === 1) return tabulky[0];
  const dims = call.input.dimensions; const mets = call.input.metrics;
  const mapa = new Map<string, Record<string, string>>();
  for (const t of tabulky) {
    for (const row of t) {
      const klic = dims.map(d => row[d] ?? '').join('\u0001');
      const cil = mapa.get(klic);
      if (!cil) { mapa.set(klic, { ...row }); continue; }
      for (const m of mets) cil[m] = String((Number(cil[m]) || 0) + (Number(row[m]) || 0));
    }
  }
  let out = [...mapa.values()];
  const o = call.input.orderBy?.[0];
  if (o?.metric) out.sort((a, b) => ((Number(b[o.metric!]) || 0) - (Number(a[o.metric!]) || 0)) * (o.desc ? 1 : -1));
  if (call.input.limit) out = out.slice(0, call.input.limit);
  return out;
}

/** Reporty ze všech vybraných služeb, sloučené (nebo označené službou, když `oznacit`). */
export async function spustReportyVse(ids: string[], calls: Ga4Call[], oznacit = false): Promise<{ tables: Record<string, string>[][]; detail: string }> {
  if (!ids.length) throw new Error('Není vybraná žádná služba Google Analytics (Nastavení → AI přehled).');
  const vysledky: { id: string; tables: Record<string, string>[][]; detail: string }[] = [];
  for (const id of ids) vysledky.push({ id, ...(await spustReporty(id, calls)) });
  const tables = calls.map((call, i) => oznacit
    ? vysledky.flatMap(v => (v.tables[i] ?? []).map(row => ({ ...row, sluzba: v.id })))
    : slouc(call, vysledky.map(v => v.tables[i] ?? [])));
  return { tables, detail: vysledky.map(v => `služba ${v.id}:\n${v.detail}`).join('\n') };
}
