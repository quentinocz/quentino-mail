/**
 * Google Ads API — přihlášení a čtení statistik.
 *
 * ## Přístup
 *
 * Od 9. 9. 2026 Google nechce developer token: přístup patří projektu
 * v Google Cloudu, ze kterého je klient OAuth. Projekt potřebuje zapnuté
 * Google Ads API a úroveň přístupu aspoň Explorer (skutečné účty, 2 880
 * operací za 24 h). Modul jich za noc spotřebuje jednotky — tři dotazy
 * na kampaně a jeden na produkty, s listováním po 10 000 řádcích.
 *
 * Hlavička `developer-token` se posílá jen tehdy, když je vyplněná:
 * Google ji teď ignoruje a v některé příští verzi ji začne odmítat.
 *
 * ## Přihlášení
 *
 * Klient typu Desktop, přesměrování na 127.0.0.1 s náhodným portem a PKCE
 * — to je cesta, kterou Google doporučuje pro aplikace na počítači.
 * Vkládání kódu ručně (out-of-band) už Google nepodporuje. Rozsah
 * `adwords` neumí jen čtení; že modul ve fázi 1 nic nemění, hlídá kód
 * (v tomhle souboru není jediný zápis), a kdo chce jistotu, dá
 * přihlašovanému uživateli v Google Ads jen právo čtení.
 *
 * Refresh token se ukládá šifrovaně klíčenkou; mezi Macy ho přenáší
 * jen šifrovaný trezor, stejně jako ostatní hesla aplikace.
 */
import http from 'http';
import crypto from 'crypto';
import type { AddressInfo } from 'net';
import { getSetting, setSetting } from '../db';
import { encrypt, decrypt } from '../secure';
import type { AdsConfig, AdsGoogleCustomer, AdsOp } from '../../shared/ads';

const AUTH_URL = 'https://accounts.google.com/o/oauth2/v2/auth';
const TOKEN_URL = 'https://oauth2.googleapis.com/token';
const SCOPE = 'https://www.googleapis.com/auth/adwords';
const API = 'https://googleads.googleapis.com';

/* ---------- tajné údaje tohoto Macu ---------- */

const SECRET_KEY = 'adsGoogleSecret';
const REFRESH_KEY = 'adsGoogleRefresh';
const DEVTOKEN_KEY = 'adsGoogleDevToken';

function readSecret(key: string): string {
  const raw = getSetting(key, '') || '';
  if (!raw) return '';
  try { return decrypt(raw); } catch { return ''; }
}

function writeSecret(key: string, value: string): void {
  setSetting(key, value ? encrypt(value) : '');
}

const SERVICE_KEY = 'adsGoogleService';

export function googleSecrets(): { hasSecret: boolean; connected: boolean; service: string } {
  const service = serviceKey();
  return {
    hasSecret: !!readSecret(SECRET_KEY),
    connected: !!readSecret(REFRESH_KEY) || !!service,
    service: service?.client_email ?? ''
  };
}

/* ---------- servisní účet ---------- */

/*
 * Servisní účet místo přihlášení přes prohlížeč.
 *
 * Přihlášení přes OAuth chce mít aplikaci v Google Cloudu „In production",
 * a to Google podmiňuje vyplněním značky, domovské stránky a podmínek.
 * Ve stavu Testing přihlášení po sedmi dnech vyprší. Servisní účet nic
 * z toho nepotřebuje: v Google Ads se přidá jako uživatel (Správce →
 * Přístup a zabezpečení) a aplikace se prokazuje klíčem z JSON souboru.
 * Klíč nevyprší a není potřeba žádný prohlížeč.
 *
 * Klíč je tajný jako heslo — ukládá se šifrovaně klíčenkou tohoto Macu.
 * Na ostatní Macy ho přenese jen šifrovaný trezor (vault.ts), a to jen tam,
 * kde je zadané heslo trezoru.
 */
interface ServiceKey { client_email: string; private_key: string; private_key_id?: string }

function serviceKey(): ServiceKey | null {
  const raw = readSecret(SERVICE_KEY);
  if (!raw) return null;
  try {
    const key = JSON.parse(raw);
    return key?.client_email && key?.private_key ? key : null;
  } catch { return null; }
}

/** Uloží klíč servisního účtu z JSON souboru a vrátí jeho e-mail. */
export function saveServiceKey(json: string): string {
  let key: any;
  try { key = JSON.parse(json); } catch { throw new Error('Soubor není platný JSON.'); }
  if (key?.type !== 'service_account' || !key.client_email || !key.private_key) {
    throw new Error('Tohle není klíč servisního účtu (chybí type „service_account", client_email nebo private_key).');
  }
  // Zkusit podepsat hned — vadný klíč se má ozvat teď, ne v noci při stahování
  try {
    crypto.createSign('RSA-SHA256').update('test').sign(key.private_key);
  } catch {
    throw new Error('Soukromý klíč v souboru nejde použít — stáhni v Google Cloudu nový klíč (JSON).');
  }
  writeSecret(SERVICE_KEY, JSON.stringify({
    client_email: key.client_email, private_key: key.private_key, private_key_id: key.private_key_id ?? ''
  }));
  cachedToken = null;
  scopedTokens.clear();
  return key.client_email;
}

/** Podepsané prohlášení (JWT) pro výměnu za přístupový token. */
export function serviceAssertion(key: ServiceKey, now = Math.floor(Date.now() / 1000), scope = SCOPE): string {
  const enc = (obj: unknown) => base64url(Buffer.from(JSON.stringify(obj)));
  const header = enc({ alg: 'RS256', typ: 'JWT', ...(key.private_key_id ? { kid: key.private_key_id } : {}) });
  const claims = enc({ iss: key.client_email, scope, aud: TOKEN_URL, iat: now, exp: now + 3600 });
  const signature = base64url(crypto.createSign('RSA-SHA256').update(`${header}.${claims}`).sign(key.private_key));
  return `${header}.${claims}.${signature}`;
}

async function serviceToken(key: ServiceKey): Promise<string> {
  const res = await fetch(TOKEN_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
      assertion: serviceAssertion(key)
    }).toString()
  });
  const json: any = await res.json().catch(() => ({}));
  if (!res.ok || !json.access_token) {
    if (json.error === 'invalid_grant') {
      throw new Error('Google odmítl klíč servisního účtu — klíč byl v Google Cloudu smazaný nebo zakázaný. Nahraj nový.');
    }
    throw new Error(`Google nevydal přístupový token: ${json.error_description ?? json.error ?? res.status}`);
  }
  cachedToken = { token: json.access_token, until: Date.now() + (Number(json.expires_in) || 3000) * 1000 - 60_000 };
  return cachedToken.token;
}

/* ---------- týž servisní účet pro další služby Googlu (Analytics) ---------- */

/** E-mail servisního účtu — ten se přidává do Google Analytics jako uživatel. */
export function serviceEmail(): string {
  return serviceKey()?.client_email ?? '';
}

const scopedTokens = new Map<string, { token: string; until: number }>();

/**
 * Přístupový token servisního účtu pro jiný rozsah než Google Ads
 * (Analytics: čtení reportů, správa publik). Klíč je tentýž, který se
 * nahrál v Reklamách — druhý soubor ani druhé přihlášení netřeba.
 */
export async function serviceAccessToken(scope: string): Promise<string> {
  const hit = scopedTokens.get(scope);
  if (hit && hit.until > Date.now()) return hit.token;
  const key = serviceKey();
  if (!key) {
    throw new Error('Chybí klíč servisního účtu Google. Nahraj ho v Reklamách → Nastavení → Google '
      + '(týž klíč slouží pro Google Ads i Analytics).');
  }
  const res = await fetch(TOKEN_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer',
      assertion: serviceAssertion(key, Math.floor(Date.now() / 1000), scope)
    }).toString()
  });
  const json: any = await res.json().catch(() => ({}));
  if (!res.ok || !json.access_token) {
    if (json.error === 'invalid_grant') {
      throw new Error('Google odmítl klíč servisního účtu — klíč byl v Google Cloudu smazaný nebo zakázaný. Nahraj nový.');
    }
    throw new Error(`Google nevydal přístupový token: ${json.error_description ?? json.error ?? res.status}`);
  }
  scopedTokens.set(scope, { token: json.access_token, until: Date.now() + (Number(json.expires_in) || 3000) * 1000 - 60_000 });
  return json.access_token;
}

export function saveGoogleSecret(secret: string): void {
  writeSecret(SECRET_KEY, secret.trim());
}

export function saveDeveloperToken(token: string): void {
  writeSecret(DEVTOKEN_KEY, token.trim());
}

export function forgetGoogle(): void {
  writeSecret(REFRESH_KEY, '');
  writeSecret(SERVICE_KEY, '');
  cachedToken = null;
}

/* ---------- OAuth ---------- */

function base64url(buffer: Buffer): string {
  return buffer.toString('base64').replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

/** Adresa přihlášení; zvlášť kvůli zkoušce. */
export function authUrl(clientId: string, redirect: string, challenge: string, state: string): string {
  const params = new URLSearchParams({
    client_id: clientId,
    redirect_uri: redirect,
    response_type: 'code',
    scope: SCOPE,
    // offline + consent = Google vrátí refresh token i při opakovaném přihlášení
    access_type: 'offline',
    prompt: 'consent',
    code_challenge: challenge,
    code_challenge_method: 'S256',
    state
  });
  return `${AUTH_URL}?${params.toString()}`;
}

const PAGE_OK = `<!doctype html><meta charset="utf-8"><title>Quentino App</title>
<body style="font:16px -apple-system,sans-serif;padding:48px;text-align:center;color:#201d29">
<h2>Přihlášeno ✓</h2><p>Google Ads je připojený. Okno můžeš zavřít a vrátit se do aplikace.</p></body>`;
const PAGE_ERR = (msg: string) => `<!doctype html><meta charset="utf-8"><title>Quentino App</title>
<body style="font:16px -apple-system,sans-serif;padding:48px;text-align:center;color:#201d29">
<h2>Přihlášení se nepovedlo</h2><p>${msg.replace(/[<>&]/g, '')}</p></body>`;

/**
 * Přihlášení přes prohlížeč.
 *
 * Aplikace na chvíli poslouchá na náhodném portu na 127.0.0.1, otevře
 * prohlížeč s přihlášením a počká, až Google pošle kód zpátky. Po pěti
 * minutách to vzdá — zapomenutá karta prohlížeče nesmí držet port
 * otevřený navždy.
 */
export async function loginGoogle(
  clientId: string,
  openExternal: (url: string) => Promise<void> | void
): Promise<void> {
  const secret = readSecret(SECRET_KEY);
  if (!clientId.trim()) throw new Error('Chybí ID klienta OAuth z Google Cloudu.');
  if (!secret) throw new Error('Chybí tajný klíč klienta OAuth (client secret).');

  const verifier = base64url(crypto.randomBytes(48));
  const challenge = base64url(crypto.createHash('sha256').update(verifier).digest());
  const state = base64url(crypto.randomBytes(16));

  const code = await new Promise<{ code: string; redirect: string }>((resolve, reject) => {
    let redirect = '';
    const server = http.createServer((req, res) => {
      const url = new URL(req.url ?? '/', 'http://127.0.0.1');
      if (url.pathname !== '/') { res.writeHead(404); res.end(); return; }
      const got = url.searchParams.get('code');
      const error = url.searchParams.get('error');
      if (url.searchParams.get('state') !== state) {
        res.writeHead(400, { 'Content-Type': 'text/html; charset=utf-8' });
        res.end(PAGE_ERR('Odpověď nepatří k tomuhle přihlášení.'));
        return;
      }
      res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
      res.end(got ? PAGE_OK : PAGE_ERR(error ?? 'Google nevrátil kód.'));
      clearTimeout(timer);
      server.close();
      if (got) resolve({ code: got, redirect });
      else reject(new Error(error === 'access_denied' ? 'Přihlášení bylo zrušeno.' : `Google: ${error ?? 'bez kódu'}`));
    });
    const timer = setTimeout(() => {
      server.close();
      reject(new Error('Přihlášení nedoběhlo do pěti minut.'));
    }, 5 * 60_000);
    server.on('error', err => { clearTimeout(timer); reject(err); });
    server.listen(0, '127.0.0.1', () => {
      const port = (server.address() as AddressInfo).port;
      redirect = `http://127.0.0.1:${port}`;
      Promise.resolve(openExternal(authUrl(clientId.trim(), redirect, challenge, state)))
        .catch(err => { clearTimeout(timer); server.close(); reject(err); });
    });
  });

  const res = await fetch(TOKEN_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      client_id: clientId.trim(),
      client_secret: secret,
      code: code.code,
      code_verifier: verifier,
      grant_type: 'authorization_code',
      redirect_uri: code.redirect
    }).toString()
  });
  const json: any = await res.json().catch(() => ({}));
  if (!res.ok || !json.refresh_token) {
    throw new Error(`Google nevydal přístup: ${json.error_description ?? json.error ?? res.status}`);
  }
  writeSecret(REFRESH_KEY, json.refresh_token);
  cachedToken = json.access_token
    ? { token: json.access_token, until: Date.now() + (Number(json.expires_in) || 3000) * 1000 - 60_000 }
    : null;
}

let cachedToken: { token: string; until: number } | null = null;

async function accessToken(cfg: AdsConfig): Promise<string> {
  if (cachedToken && cachedToken.until > Date.now()) return cachedToken.token;
  const service = serviceKey();
  if (service) return serviceToken(service);
  const refresh = readSecret(REFRESH_KEY);
  const secret = readSecret(SECRET_KEY);
  if (!refresh) throw new Error('Tenhle Mac není přihlášený ke Google Ads.');
  const res = await fetch(TOKEN_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      client_id: cfg.google.clientId,
      client_secret: secret,
      refresh_token: refresh,
      grant_type: 'refresh_token'
    }).toString()
  });
  const json: any = await res.json().catch(() => ({}));
  if (!res.ok || !json.access_token) {
    /*
     * invalid_grant = token zneplatněný: odhlášení v účtu Google, změna
     * hesla, nebo (u aplikace ve stavu Testing) uplynulých 7 dní. Znovu
     * to nepomůže, je potřeba se přihlásit.
     */
    if (json.error === 'invalid_grant') {
      writeSecret(REFRESH_KEY, '');
      cachedToken = null;
      throw new Error('Přihlášení ke Google Ads vypršelo — přihlas se znovu v Nastavení. '
        + 'Pokud se to opakuje po týdnu, je aplikace v Google Cloudu ve stavu Testing; přepni ji na In production.');
    }
    throw new Error(`Google nevydal přístupový token: ${json.error_description ?? json.error ?? res.status}`);
  }
  cachedToken = { token: json.access_token, until: Date.now() + (Number(json.expires_in) || 3000) * 1000 - 60_000 };
  return cachedToken.token;
}

/* ---------- volání API ---------- */

/**
 * Srozumitelná chyba z odpovědi Google Ads.
 *
 * Google posílá kód chyby hluboko v `details`; bez něj člověk vidí jen
 * „PERMISSION_DENIED" a neví, jestli chybí přístup projektu, nebo práva
 * v účtu. Nejčastější případy mají vlastní větu.
 */
/** Kód chyby z odpovědi (USER_PERMISSION_DENIED…) — podle něj se dá zkusit jiná cesta */
export function errorCode(body: any): string {
  const err = Array.isArray(body) ? body[0]?.error : body?.error;
  const detail = err?.details?.[0]?.errors?.[0];
  return detail?.errorCode ? String(Object.values(detail.errorCode)[0] ?? '') : '';
}

/** Chyba Google Ads i s kódem, aby šla poznat od ostatních */
function fail(status: number, json: any): Error {
  return Object.assign(new Error(explainError(status, json)), { code: errorCode(json) });
}

export function explainError(status: number, body: any): string {
  const err = Array.isArray(body) ? body[0]?.error : body?.error;
  const detail = err?.details?.[0]?.errors?.[0];
  const code = errorCode(body);
  const message = detail?.message ?? err?.message ?? `HTTP ${status}`;
  switch (code) {
    case 'CLOUD_PROJECT_NOT_APPROVED_FOR_PRODUCTION':
    case 'DEVELOPER_TOKEN_NOT_APPROVED':
      return 'Projekt v Google Cloudu ještě nemá přístup ke skutečným účtům. V Cloud Console → Google Ads API '
        + '→ Overview požádej o úroveň Explorer; do té doby jdou číst jen testovací účty.';
    case 'USER_PERMISSION_DENIED':
      return 'K účtu není přístup. Servisní účet (jeho e-mail) musí být v tom účtu Google Ads přidaný jako uživatel — '
        + 'nebo v manažerském účtu (MCC), pod kterým účet je; ten aplikace najde sama. Číslo MCC jde vyplnit i ručně '
        + 'u účtu v Nastavení → Účty a trhy.';
    case 'CUSTOMER_NOT_ENABLED':
      return 'Účet Google Ads není aktivní (zrušený nebo nedokončené nastavení).';
    case 'RESOURCE_EXHAUSTED':
    case 'RESOURCE_TEMPORARILY_EXHAUSTED':
      return 'Došel denní limit dotazů projektu. Zkusí se to znovu při dalším běhu.';
    default:
      if (status === 404) return `Verze API nebo účet nenalezeny (${message}). Zkontroluj verzi API v Nastavení.`;
      if (status === 401) return 'Google odmítl přihlášení — přihlas se znovu v Nastavení.';
      return `Google Ads: ${code ? `${code} — ` : ''}${message}`;
  }
}

/**
 * Přes který manažerský účet (MCC) se k účtu chodí. Každý účet může mít
 * vlastní: Patrik (22. 11.) měl český účet přímo a slovenský pod MCC —
 * jedno společné číslo by jeden z nich vždycky odřízlo.
 */
function loginFor(cfg: AdsConfig, customerId: string): string {
  const id = String(customerId ?? '').replace(/\D/g, '');
  const own = cfg.google.accounts.find(a => a.id === id)?.login ?? '';
  return String(own || cfg.google.loginCustomerId || '').replace(/\D/g, '');
}

function headers(cfg: AdsConfig, token: string, customerId = '', loginOverride?: string): Record<string, string> {
  const out: Record<string, string> = {
    Authorization: `Bearer ${token}`,
    'Content-Type': 'application/json'
  };
  const login = loginOverride !== undefined ? loginOverride.replace(/\D/g, '') : loginFor(cfg, customerId);
  if (login) out['login-customer-id'] = login;
  const dev = readSecret(DEVTOKEN_KEY);
  if (dev) out['developer-token'] = dev;
  return out;
}

/** Dotaz GAQL s listováním po stránkách. */
export async function gaql(
  cfg: AdsConfig, query: string, customerId = cfg.google.accounts[0]?.id ?? cfg.google.customerId, loginOverride?: string
): Promise<any[]> {
  const id = customerId.replace(/\D/g, '');
  if (!id) throw new Error('Není vybraný účet Google Ads.');
  const token = await accessToken(cfg);
  const url = `${API}/${cfg.google.apiVersion}/customers/${id}/googleAds:search`;
  const rows: any[] = [];
  let pageToken = '';
  for (let page = 0; page < 50; page++) {
    const res = await fetch(url, {
      method: 'POST',
      headers: headers(cfg, token, id, loginOverride),
      body: JSON.stringify(pageToken ? { query, pageToken } : { query })
    });
    const json: any = await res.json().catch(() => ({}));
    if (!res.ok) throw fail(res.status, json);
    rows.push(...(json.results ?? []));
    pageToken = json.nextPageToken ?? '';
    if (!pageToken) break;
  }
  return rows;
}

/** Účty, ke kterým má přihlášený uživatel přístup. */
export async function listCustomers(cfg: AdsConfig): Promise<AdsGoogleCustomer[]> {
  const token = await accessToken(cfg);
  const res = await fetch(`${API}/${cfg.google.apiVersion}/customers:listAccessibleCustomers`, {
    headers: headers(cfg, token, '', '')
  });
  const json: any = await res.json().catch(() => ({}));
  if (!res.ok) throw fail(res.status, json);
  const ids: string[] = (json.resourceNames ?? []).map((name: string) => name.split('/')[1]).filter(Boolean);
  const out: AdsGoogleCustomer[] = [];
  for (const id of ids.slice(0, 20)) {
    try {
      // Účty z listAccessibleCustomers jsou přístupné přímo — bez MCC v hlavičce
      const rows = await gaql(cfg, 'SELECT customer.id, customer.descriptive_name, customer.currency_code, '
        + 'customer.manager FROM customer LIMIT 1', id, '');
      const c = rows[0]?.customer ?? {};
      out.push({ id, name: c.descriptiveName ?? '', currency: c.currencyCode ?? '', manager: !!c.manager });
    } catch {
      // K účtu je přístup jen přes manažera — ukáže se aspoň číslo
      out.push({ id, name: '', currency: '', manager: false });
    }
  }
  return out;
}

/**
 * Najde manažerský účet, přes který je k účtu přístup: zkusí každý
 * přímo přístupný účet jako login-customer-id. Vrací jeho číslo, nebo
 * prázdné (pak opravdu chybí přístup a musí se přidat servisní účet).
 */
export async function findManager(cfg: AdsConfig, customerId: string): Promise<string> {
  const target = customerId.replace(/\D/g, '');
  const token = await accessToken(cfg);
  const res = await fetch(`${API}/${cfg.google.apiVersion}/customers:listAccessibleCustomers`, {
    headers: headers(cfg, token, '', '')
  });
  const json: any = await res.json().catch(() => ({}));
  if (!res.ok) return '';
  const ids: string[] = (json.resourceNames ?? []).map((name: string) => name.split('/')[1]).filter((id: string) => id && id !== target);
  for (const id of ids.slice(0, 20)) {
    try {
      await gaql(cfg, 'SELECT customer.id FROM customer LIMIT 1', target, id);
      return id;
    } catch { /* tenhle manažer to není */ }
  }
  return '';
}

/* ---------- převod odpovědí ---------- */

/** Google posílá int64 jako text a peníze v milióntinách */
const num = (value: unknown) => Number(value ?? 0) || 0;
const micros = (value: unknown) => num(value) / 1_000_000;

export interface CampaignInfo {
  id: string;
  name: string;
  type: string;
  status: string;
  budget: number | null;
  bidding: string;
  targetRoas: number | null;
  /** Číslo rozpočtu (z resourceName) — rozpočet se mění zvlášť od kampaně */
  budgetId?: string;
  /** Sdílený rozpočet: změna by se týkala i jiných kampaní, proto se na něj nesahá */
  budgetShared?: boolean;
  /** Kampaň brzdí rozpočet (primary_status_reasons obsahuje BUDGET_CONSTRAINED) */
  limited?: boolean;
}

export interface DayRow {
  date: string;
  id: string;
  cost: number;
  clicks: number;
  impressions: number;
  conversions: number;
  value: number;
}

export const CAMPAIGNS_QUERY = 'SELECT campaign.id, campaign.name, campaign.status, '
  + 'campaign.advertising_channel_type, campaign.bidding_strategy_type, '
  + 'campaign.maximize_conversion_value.target_roas, campaign.target_roas.target_roas, '
  + 'campaign.campaign_budget, campaign.primary_status_reasons, campaign_budget.explicitly_shared, '
  + "campaign_budget.amount_micros FROM campaign WHERE campaign.status != 'REMOVED'";

export function campaignDaysQuery(from: string, to: string): string {
  return 'SELECT campaign.id, segments.date, metrics.cost_micros, metrics.clicks, metrics.impressions, '
    + 'metrics.conversions, metrics.conversions_value FROM campaign '
    + `WHERE segments.date BETWEEN '${from}' AND '${to}' AND metrics.impressions > 0`;
}

/**
 * Výkon po produktech. `shopping_performance_view` pokrývá Nákupy
 * i produktovou část Performance Max — to je to, co se dá řídit
 * segmenty ve feedu.
 */
export function productDaysQuery(from: string, to: string): string {
  return 'SELECT segments.date, segments.product_item_id, metrics.cost_micros, metrics.clicks, '
    + 'metrics.impressions, metrics.conversions, metrics.conversions_value FROM shopping_performance_view '
    + `WHERE segments.date BETWEEN '${from}' AND '${to}' AND metrics.impressions > 0`;
}

export function parseCampaigns(rows: any[]): CampaignInfo[] {
  return rows.map(row => {
    const c = row.campaign ?? {};
    const roas = c.maximizeConversionValue?.targetRoas ?? c.targetRoas?.targetRoas;
    const budget = row.campaignBudget?.amountMicros;
    return {
      id: String(c.id ?? ''),
      name: c.name ?? '',
      type: c.advertisingChannelType ?? '',
      status: c.status ?? '',
      budget: budget != null ? micros(budget) : null,
      bidding: c.biddingStrategyType ?? '',
      targetRoas: roas != null && num(roas) > 0 ? num(roas) : null,
      budgetId: String(c.campaignBudget ?? '').split('/').pop() ?? '',
      budgetShared: !!row.campaignBudget?.explicitlyShared,
      limited: Array.isArray(c.primaryStatusReasons) && c.primaryStatusReasons.includes('BUDGET_CONSTRAINED')
    };
  }).filter(one => one.id);
}

/* ---------- hledané dotazy ---------- */

export function searchTermsQuery(from: string, to: string): string {
  return 'SELECT campaign.id, search_term_view.search_term, metrics.clicks, metrics.impressions, '
    + 'metrics.cost_micros, metrics.conversions, metrics.conversions_value FROM search_term_view '
    + `WHERE segments.date BETWEEN '${from}' AND '${to}' AND metrics.clicks > 0`;
}

export interface TermRow {
  campaignId: string;
  term: string;
  clicks: number;
  impressions: number;
  cost: number;
  conversions: number;
  value: number;
}

/** Dotazy sečtené po kampani — Google je vrací po sestavách. */
export function parseSearchTerms(rows: any[]): TermRow[] {
  const map = new Map<string, TermRow>();
  for (const row of rows) {
    const campaignId = String(row.campaign?.id ?? '');
    const term = String(row.searchTermView?.searchTerm ?? '').trim().toLowerCase();
    if (!campaignId || !term) continue;
    const key = `${campaignId}|${term}`;
    const one = map.get(key) ?? { campaignId, term, clicks: 0, impressions: 0, cost: 0, conversions: 0, value: 0 };
    one.clicks += num(row.metrics?.clicks);
    one.impressions += num(row.metrics?.impressions);
    one.cost += micros(row.metrics?.costMicros);
    one.conversions += num(row.metrics?.conversions);
    one.value += num(row.metrics?.conversionsValue);
    map.set(key, one);
  }
  return [...map.values()];
}

/* ---------- zápis do účtu ---------- */

/**
 * Operace pro Google Ads z jedné změny modulu.
 *
 * Peníze jdou v milióntinách měny účtu; rozpočet se zaokrouhlí na celé
 * koruny, protože Google chce částku v násobcích nejmenší jednotky měny.
 * `rate` přepočítá koruny na měnu účtu (u korunového účtu 1).
 */
export function buildMutation(customerId: string, op: AdsOp, rate = 1):
  { service: 'campaignBudgets' | 'campaigns' | 'campaignCriteria'; operation: any } | null {
  const cid = customerId.replace(/\D/g, '');
  switch (op.kind) {
    case 'budget':
      return {
        service: 'campaignBudgets',
        operation: {
          update: {
            resourceName: `customers/${cid}/campaignBudgets/${op.budgetId}`,
            amountMicros: String(Math.round(op.to / rate) * 1_000_000)
          },
          updateMask: 'amount_micros'
        }
      };
    case 'troas': {
      const value = Math.round(op.to * 100) / 100;
      const resourceName = `customers/${cid}/campaigns/${op.campaignId}`;
      /*
       * Nula = cíl zrušit (vrácení návrhu „nastavit cílové ROAS"). Pole se
       * jmenuje v masce a v objektu chybí — tak Google pole vyprázdní.
       */
      if (value <= 0 && op.field === 'maximize_conversion_value') {
        return { service: 'campaigns', operation: { update: { resourceName, maximizeConversionValue: {} }, updateMask: 'maximize_conversion_value.target_roas' } };
      }
      return op.field === 'target_roas'
        ? { service: 'campaigns', operation: { update: { resourceName, targetRoas: { targetRoas: value } }, updateMask: 'target_roas.target_roas' } }
        : { service: 'campaigns', operation: { update: { resourceName, maximizeConversionValue: { targetRoas: value } }, updateMask: 'maximize_conversion_value.target_roas' } };
    }
    case 'negative':
      return {
        service: 'campaignCriteria',
        operation: {
          create: {
            campaign: `customers/${cid}/campaigns/${op.campaignId}`,
            negative: true,
            keyword: { text: op.text, matchType: op.match }
          }
        }
      };
    case 'negative-remove':
      return { service: 'campaignCriteria', operation: { remove: op.resource } };
    case 'status':
      return {
        service: 'campaigns',
        operation: { update: { resourceName: `customers/${cid}/campaigns/${op.campaignId}`, status: op.to }, updateMask: 'status' }
      };
    default:
      // Vyřazení produktů jde přes doplňkový feed, ne přes API
      return null;
  }
}

/**
 * Zápis do účtu.
 *
 * Nejdřív se pošle „naoko" (`validateOnly`): Google ověří, že by změna
 * prošla, ale nic neprovede. Teprve když projde, pošle se doopravdy.
 * Bez toho by se u návrhu se třemi operacemi mohla provést jedna a dvě
 * spadnout — a účet by zůstal napůl změněný.
 *
 * U vylučujících slov je zapnuté `partialFailure`: slovo, které už
 * v kampani je, Google odmítne jako duplikát, a kvůli tomu nemají
 * propadnout ostatní.
 */
export async function mutate(
  cfg: AdsConfig,
  service: 'campaignBudgets' | 'campaigns' | 'campaignCriteria',
  operations: any[],
  validateOnly: boolean,
  customerId: string
): Promise<{ resources: string[]; partial: string }> {
  const id = customerId.replace(/\D/g, '');
  if (!id) throw new Error('Není jasné, do kterého účtu Google Ads se má zapsat.');
  const token = await accessToken(cfg);
  const res = await fetch(`${API}/${cfg.google.apiVersion}/customers/${id}/${service}:mutate`, {
    method: 'POST',
    headers: headers(cfg, token, id),
    body: JSON.stringify({ operations, validateOnly, partialFailure: service === 'campaignCriteria' })
  });
  const json: any = await res.json().catch(() => ({}));
  if (!res.ok) throw fail(res.status, json);
  return {
    resources: (json.results ?? []).map((one: any) => String(one?.resourceName ?? '')),
    partial: json.partialFailureError?.message ?? ''
  };
}

/* ---------- nová kampaň Nákupy pro segment ---------- */

/** Geocíle Googlu podle trhu (Česko, Slovensko); .com bez omezení */
export const GEO_OF_MARKET: Record<string, number[]> = { cz: [2203], sk: [2703], en: [] };

type CreateOp = Extract<AdsOp, { kind: 'campaign-create' }>;

/**
 * Operace pro GoogleAdsService.Mutate: rozpočet, kampaň (pozastavená),
 * cílení na zemi, sestava, reklama na produkt a strom skupin produktů
 * „custom_label_0 = segment, ostatní vyloučit". Všechno s dočasnými
 * zápornými ID v jednom požadavku — buď vznikne celé, nebo nic, a v účtu
 * nezůstane půlka kampaně.
 *
 * Kampaň vzniká **pozastavená**: Patrik ji před spuštěním uvidí v Google
 * Ads (náhled produktů, rozpočet, cíl) a zapne ji sám. Proto i vrácení
 * je bezpečné — pozastavená kampaň nic neutratila.
 */
export function shoppingCampaignOps(customerId: string, op: CreateOp, rate = 1): any[] {
  const cid = customerId.replace(/\D/g, '');
  const budget = `customers/${cid}/campaignBudgets/-1`;
  const campaign = `customers/${cid}/campaigns/-2`;
  const adGroup = `customers/${cid}/adGroups/-3`;
  const root = `customers/${cid}/adGroupCriteria/-3~-4`;
  const micros = (kc: number) => String(Math.max(1, Math.round(kc / rate)) * 1_000_000);
  const shopping: any = { merchantId: op.merchantId, campaignPriority: 0, enableLocal: false };
  if (op.feedLabel) shopping.feedLabel = op.feedLabel;
  return [
    { campaignBudgetOperation: { create: {
      resourceName: budget, name: `${op.name} – rozpočet`, amountMicros: micros(op.budget),
      deliveryMethod: 'STANDARD', explicitlyShared: false
    } } },
    { campaignOperation: { create: {
      resourceName: campaign, name: op.name, status: 'PAUSED', advertisingChannelType: 'SHOPPING',
      campaignBudget: budget, shoppingSetting: shopping,
      targetRoas: { targetRoas: Math.round(op.troas * 100) / 100 },
      networkSettings: { targetGoogleSearch: true, targetSearchNetwork: false, targetContentNetwork: false },
      // EU: povinné prohlášení u nové kampaně (bez něj FieldError.REQUIRED)
      containsEuPoliticalAdvertising: 'DOES_NOT_CONTAIN_EU_POLITICAL_ADVERTISING'
    } } },
    ...op.geo.map(id => ({ campaignCriterionOperation: { create: {
      campaign, location: { geoTargetConstant: `geoTargetConstants/${id}` }
    } } })),
    { adGroupOperation: { create: {
      resourceName: adGroup, name: `${op.segment} – produkty`, campaign, type: 'SHOPPING_PRODUCT_ADS', status: 'ENABLED',
      cpcBidMicros: micros(10)
    } } },
    { adGroupAdOperation: { create: { adGroup, status: 'ENABLED', ad: { shoppingProductAd: {} } } } },
    { adGroupCriterionOperation: { create: {
      resourceName: root, adGroup, status: 'ENABLED', listingGroup: { type: 'SUBDIVISION' }
    } } },
    { adGroupCriterionOperation: { create: {
      adGroup, status: 'ENABLED', cpcBidMicros: micros(10),
      listingGroup: { type: 'UNIT', parentAdGroupCriterion: root,
        caseValue: { productCustomAttribute: { index: op.labelIndex ?? 'INDEX0', value: op.segment } } }
    } } },
    // „Ostatní" (stejný druh dělení, bez hodnoty) — povinné, tady vyloučené
    { adGroupCriterionOperation: { create: {
      adGroup, status: 'ENABLED', negative: true,
      listingGroup: { type: 'UNIT', parentAdGroupCriterion: root,
        caseValue: { productCustomAttribute: { index: op.labelIndex ?? 'INDEX0' } } }
    } } }
  ];
}

/**
 * Jedno volání GoogleAdsService.Mutate (víc druhů operací s dočasnými ID).
 * Vrací odpovědi po operacích v pořadí, v jakém šly.
 */
export async function mutateAll(cfg: AdsConfig, customerId: string, mutateOperations: any[], validateOnly: boolean): Promise<any[]> {
  const id = customerId.replace(/\D/g, '');
  if (!id) throw new Error('Není jasné, do kterého účtu Google Ads se má zapsat.');
  const token = await accessToken(cfg);
  const res = await fetch(`${API}/${cfg.google.apiVersion}/customers/${id}/googleAds:mutate`, {
    method: 'POST',
    headers: headers(cfg, token, id),
    body: JSON.stringify({ mutateOperations, validateOnly, partialFailure: false })
  });
  const json: any = await res.json().catch(() => ({}));
  if (!res.ok) throw fail(res.status, json);
  return Array.isArray(json.mutateOperationResponses) ? json.mutateOperationResponses : [];
}

/** Jazyk reklam podle trhu (konstanty Googlu): čeština, slovenština, angličtina */
export const LANGUAGE_OF_MARKET: Record<string, number> = { cz: 1021, sk: 1033, en: 1000 };

export interface SearchCreate {
  name: string; budget: number; troas: number; geo: number[]; language: number;
  keywords: { text: string; match: 'EXACT' | 'PHRASE' | 'BROAD' }[];
  negatives: string[]; headlines: string[]; descriptions: string[]; finalUrl: string;
}

/**
 * Nová kampaň ve Vyhledávání: rozpočet, kampaň (pozastavená, nabízení na
 * maximum hodnoty konverzí, volitelně s cílovým ROAS), země a jazyk,
 * vylučující slova, jedna sestava s klíčovými slovy a responzivní reklamou.
 * Vše v jednom požadavku s dočasnými ID — vznikne celé, nebo nic.
 */
export function searchCampaignOps(customerId: string, op: SearchCreate, rate = 1): any[] {
  const cid = customerId.replace(/\D/g, '');
  const budget = `customers/${cid}/campaignBudgets/-1`;
  const campaign = `customers/${cid}/campaigns/-2`;
  const adGroup = `customers/${cid}/adGroups/-3`;
  const micros = (kc: number) => String(Math.max(1, Math.round(kc / rate)) * 1_000_000);
  return [
    { campaignBudgetOperation: { create: {
      resourceName: budget, name: `${op.name} – rozpočet`, amountMicros: micros(op.budget), deliveryMethod: 'STANDARD', explicitlyShared: false
    } } },
    { campaignOperation: { create: {
      resourceName: campaign, name: op.name, status: 'PAUSED', advertisingChannelType: 'SEARCH', campaignBudget: budget,
      maximizeConversionValue: op.troas > 0 ? { targetRoas: Math.round(op.troas * 100) / 100 } : {},
      networkSettings: { targetGoogleSearch: true, targetSearchNetwork: false, targetContentNetwork: false, targetPartnerSearchNetwork: false },
      containsEuPoliticalAdvertising: 'DOES_NOT_CONTAIN_EU_POLITICAL_ADVERTISING'
    } } },
    ...op.geo.map(id => ({ campaignCriterionOperation: { create: { campaign, location: { geoTargetConstant: `geoTargetConstants/${id}` } } } })),
    ...(op.language ? [{ campaignCriterionOperation: { create: { campaign, language: { languageConstant: `languageConstants/${op.language}` } } } }] : []),
    ...op.negatives.map(text => ({ campaignCriterionOperation: { create: { campaign, negative: true, keyword: { text, matchType: 'PHRASE' } } } })),
    { adGroupOperation: { create: { resourceName: adGroup, name: `${op.name} – sestava`, campaign, type: 'SEARCH_STANDARD', status: 'ENABLED' } } },
    ...op.keywords.map(k => ({ adGroupCriterionOperation: { create: { adGroup, status: 'ENABLED', keyword: { text: k.text, matchType: k.match } } } })),
    { adGroupAdOperation: { create: { adGroup, status: 'ENABLED', ad: {
      finalUrls: [op.finalUrl],
      responsiveSearchAd: { headlines: op.headlines.map(text => ({ text })), descriptions: op.descriptions.map(text => ({ text })) }
    } } } }
  ];
}

/** Vytvoří kampaň (nebo jen ověří, s validateOnly). Vrací ID kampaně a rozpočtu. */
export async function createShoppingCampaign(cfg: AdsConfig, customerId: string, op: CreateOp, validateOnly: boolean, rate = 1):
  Promise<{ campaignId: string; budgetId: string }> {
  const id = customerId.replace(/\D/g, '');
  const token = await accessToken(cfg);
  const res = await fetch(`${API}/${cfg.google.apiVersion}/customers/${id}/googleAds:mutate`, {
    method: 'POST',
    headers: headers(cfg, token, id),
    body: JSON.stringify({ mutateOperations: shoppingCampaignOps(id, op, rate), validateOnly, partialFailure: false })
  });
  const json: any = await res.json().catch(() => ({}));
  if (!res.ok) throw fail(res.status, json);
  const results: any[] = Array.isArray(json.mutateOperationResponses) ? json.mutateOperationResponses : [];
  const last = (name: string | undefined) => String(name ?? '').split('/').pop() ?? '';
  return {
    budgetId: last(results.find(r => r.campaignBudgetResult)?.campaignBudgetResult?.resourceName),
    campaignId: last(results.find(r => r.campaignResult)?.campaignResult?.resourceName)
  };
}

/** Kampaň se stejným názvem (kromě odstraněných) — dvakrát stejnou nezakládat */
export async function campaignNamed(cfg: AdsConfig, customerId: string, name: string): Promise<string> {
  const safe = name.replace(/\\/g, '').replace(/'/g, "\\'");
  const rows = await gaql(cfg, `SELECT campaign.id FROM campaign WHERE campaign.name = '${safe}' AND campaign.status != 'REMOVED'`, customerId);
  return String(rows[0]?.campaign?.id ?? '');
}

/** Odstraní kampaň a pak její rozpočet (vrácení nové kampaně) */
export async function removeCampaign(cfg: AdsConfig, customerId: string, campaignId: string, budgetId: string): Promise<void> {
  const cid = customerId.replace(/\D/g, '');
  await mutate(cfg, 'campaigns', [{ remove: `customers/${cid}/campaigns/${campaignId}` }], false, cid);
  if (budgetId) {
    // Rozpočet bez kampaně nic nestojí; když ho Google nechce smazat hned, nevadí
    try { await mutate(cfg, 'campaignBudgets', [{ remove: `customers/${cid}/campaignBudgets/${budgetId}` }], false, cid); }
    catch { /* zůstane prázdný rozpočet */ }
  }
}

/** Aktuální rozpočet a cíl kampaně — kontrola před zápisem. */
export async function readCampaignNow(cfg: AdsConfig, campaignId: string, customerId: string):
  Promise<{ budget: number | null; targetRoas: number | null; status: string }> {
  const rows = await gaql(cfg, 'SELECT campaign.id, campaign.status, campaign.maximize_conversion_value.target_roas, '
    + 'campaign.target_roas.target_roas, campaign_budget.amount_micros FROM campaign '
    + `WHERE campaign.id = ${campaignId.replace(/\D/g, '')}`, customerId);
  const parsed = parseCampaigns(rows)[0];
  return { budget: parsed?.budget ?? null, targetRoas: parsed?.targetRoas ?? null, status: String(rows[0]?.campaign?.status ?? '') };
}

export function parseCampaignDays(rows: any[]): DayRow[] {
  return rows.map(row => ({
    date: row.segments?.date ?? '',
    id: String(row.campaign?.id ?? ''),
    cost: micros(row.metrics?.costMicros),
    clicks: num(row.metrics?.clicks),
    impressions: num(row.metrics?.impressions),
    conversions: num(row.metrics?.conversions),
    value: num(row.metrics?.conversionsValue)
  })).filter(one => one.date && one.id);
}

/**
 * Produkty sečtené přes kampaně. Jeden produkt může běžet v PMax
 * i v Nákupech zároveň a segment se dívá na produkt, ne na kampaň.
 * ID je malými písmeny, protože tak ho Google v přehledech vrací.
 */
export function parseProductDays(rows: any[]): DayRow[] {
  const map = new Map<string, DayRow>();
  for (const row of rows) {
    const date = row.segments?.date ?? '';
    const id = String(row.segments?.productItemId ?? '').trim().toLowerCase();
    if (!date || !id) continue;
    const key = `${date}|${id}`;
    const one = map.get(key) ?? { date, id, cost: 0, clicks: 0, impressions: 0, conversions: 0, value: 0 };
    one.cost += micros(row.metrics?.costMicros);
    one.clicks += num(row.metrics?.clicks);
    one.impressions += num(row.metrics?.impressions);
    one.conversions += num(row.metrics?.conversions);
    one.value += num(row.metrics?.conversionsValue);
    map.set(key, one);
  }
  return [...map.values()];
}
