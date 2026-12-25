import { sOpakovanim, srozumitelne, jePrechodna, ChvilkovaChyba, supabaseFetch, STARE_PRI_VYPADKU } from './uloziste';
import { BrowserWindow } from 'electron';
import crypto from 'crypto';
import { getSetting, setSetting } from './db';
import { ask } from './ai';
import { getSettings } from './settings';
import { encrypt, decrypt } from './secure';
import { headScript } from './webscript';
import { PROMO_LOOKS, type PromoLook } from '../shared/webpromo';
import { eventFromPlan, dropEventOfPlan } from './events';
import {
  listBadges, writeBadges, normalizeBadge, validateBadge, pruneBadges, badgesForWeb, mergeBadgesFromWeb,
  listCarriers, saveCarriers, mergeCarriersFromHtml
} from './webbadges';
import type {
  WebText, WebPlan, WebProductArea, WebBarArea, WebLinksArea, WebButtonArea, WebPromoArea,
  WebSeason, WebTextsConfig, WebTextsState, WebClash
} from '../shared/types';

/**
 * Naplánované náhrady textů na e-shopu.
 *
 * ## Co se řeší
 *
 * Skript v hlavičce e-shopu si texty o doručení počítá sám — podle dne
 * v týdnu, hodiny, svátků a Vánoc. Devětkrát z deseti to stačí. Zbývá
 * desátý případ: dovolená, výpadek dopravce, akce na pár dní. Do šablony
 * e-shopu se sáhnout nedá, takže jediné místo, kde se to dá změnit, je
 * ten skript — a přepisovat ho pokaždé znamená vydat novou verzi webu.
 *
 * ## Jak je to udělané a proč zrovna takhle
 *
 * Aplikace vystaví **celý plán**, tedy i okna, která začnou příští týden.
 * Každé okno má počátek a konec v milisekundách. Prohlížeč si sám vybere,
 * co zrovna platí. Z toho plynou dvě věci, které byly zadané:
 *
 *  - **Aplikace nemusí běžet**, když má náhrada začít nebo skončit. Rozhodne
 *    prohlížeč nad plánem, který mohl být vydaný před týdnem.
 *  - **Nezatěžuje se úložiště.** Plán se stáhne jednou za pět minut a leží
 *    v prohlížeči; kdo si prohlédne deset produktů, stáhne ho jednou.
 *
 * Plán je **obyčejný soubor JSON ve veřejném kbelíku Supabase Storage**, ne
 * tabulka. Čte se přes CDN, takže se tím nebudí databáze a není co
 * zabezpečovat pravidly přístupu — v souboru je jen to, co stejně bude
 * vidět na webu. Zapisuje do něj jedině aplikace, servisním klíčem, který
 * zůstává zašifrovaný v počítači.
 *
 * ## Kde je pravda
 *
 * **Ve vystaveném souboru.** Aplikace si drží kopii, aby šlo plán prohlížet
 * i bez sítě, ale při otevření modulu se ptá úložiště. Jinak by se na dvou
 * počítačích rozešly dva různé plány a jeden by druhý přepsal.
 */

const DEFAULT_BUCKET = 'web';
const DEFAULT_PATH = 'quentino-texty.json';
const DEFAULT_TTL = 300;
/** Změny, které skončily před víc než dvěma měsíci, se samy uklidí. */
const KEEP_DAYS = 60;

const TZ = 'Europe/Prague';

/* ---------- čas ---------- */

/**
 * Posun pražského času proti UTC v daném okamžiku.
 *
 * Napevno napsat +1 nebo +2 nejde: mezi březnem a říjnem platí letní čas
 * a plán se dělá i přes ten přechod. Zjišťuje se proto z kalendáře — co
 * ukazují hodiny v Praze v ten konkrétní okamžik.
 */
function offsetAt(ms: number): number {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false
  }).formatToParts(new Date(ms));
  const o: Record<string, string> = {};
  for (const p of parts) if (p.type !== 'literal') o[p.type] = p.value;
  const hour = Number(o.hour) === 24 ? 0 : Number(o.hour);
  const asUtc = Date.UTC(Number(o.year), Number(o.month) - 1, Number(o.day), hour, Number(o.minute), Number(o.second));
  return asUtc - ms;
}

const LOCAL = /^(\d{4})-(\d{2})-(\d{2})[T ](\d{2}):(\d{2})/;

/**
 * Z pražského času na hodinách udělá okamžik.
 *
 * Počítá se nadvakrát: první odhad může spadnout do jiného pásma než
 * výsledek (přesně v noci, kdy se čas přehazuje), druhé kolo to srovná.
 */
export function czMs(local: string, endOfMinute = false): number {
  const m = LOCAL.exec(String(local || '').trim());
  if (!m) return NaN;
  const guess = Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5]);
  let ms = guess - offsetAt(guess);
  ms = guess - offsetAt(ms);
  return endOfMinute ? ms + 59_999 : ms;
}

/** Zpátky: z okamžiku pražský čas na hodinách, „2026-09-20T08:00". */
export function czLocal(ms: number): string {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: TZ, year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', hour12: false
  }).formatToParts(new Date(ms));
  const o: Record<string, string> = {};
  for (const p of parts) if (p.type !== 'literal') o[p.type] = p.value;
  const hour = String(Number(o.hour) === 24 ? 0 : Number(o.hour)).padStart(2, '0');
  return `${o.year}-${o.month}-${o.day}T${hour}:${o.minute}`;
}

/** Posun o minuty v pražském čase — počítá se přes okamžik, ne po znacích. */
export function shiftMinutes(local: string, minutes: number): string {
  const ms = czMs(local);
  return Number.isFinite(ms) ? czLocal(ms + minutes * 60_000) : local;
}

/* ---------- nastavení ---------- */

interface Secrets { url: string; key: string; bucket: string; path: string; ttl: number }

function secrets(): Secrets {
  const raw = getSetting('webTextsKey', '')!;
  let key = '';
  if (raw) { try { key = decrypt(raw); } catch { key = ''; } }
  return {
    // Bez vlastní adresy se použije projekt chatu — bývá to tentýž
    url: (getSetting('webTextsUrl', '')! || getSetting('chatSupabaseUrl', '')! || '').replace(/\/+$/, ''),
    key,
    bucket: getSetting('webTextsBucket', DEFAULT_BUCKET)! || DEFAULT_BUCKET,
    path: getSetting('webTextsPath', DEFAULT_PATH)! || DEFAULT_PATH,
    ttl: Number(getSetting('webTextsTtl', String(DEFAULT_TTL))) || DEFAULT_TTL
  };
}

/**
 * Úložiště pro zbytek webu — bannery ukládají do téhož kbelíku.
 *
 * Dvě samostatná nastavení by znamenala dvakrát zadat adresu projektu
 * a dvakrát servisní klíč, a hlavně možnost mít je rozdílné: pak by se
 * texty vystavovaly jinam než bannery a jedno z toho by na webu tiše
 * chybělo.
 */
export function webStorage(): { url: string; key: string; bucket: string } {
  const s = secrets();
  return { url: s.url, key: s.key, bucket: s.bucket };
}

function publicUrl(s: Secrets): string {
  const own = (getSetting('webTextsPublicUrl', '')! || '').trim();
  if (own) return own;
  if (!s.url) return '';
  const path = s.path.split('/').map(encodeURIComponent).join('/');
  return `${s.url}/storage/v1/object/public/${encodeURIComponent(s.bucket)}/${path}`;
}

export function webTextsConfig(): WebTextsConfig {
  const s = secrets();
  return {
    url: s.url,
    hasKey: !!s.key,
    bucket: s.bucket,
    path: s.path,
    publicUrl: publicUrl(s),
    ttl: s.ttl,
    ready: !!(s.url && s.key)
  };
}

export function saveWebTextsConfig(next: Partial<WebTextsConfig> & { key?: string }): WebTextsConfig {
  if (next.url !== undefined) setSetting('webTextsUrl', next.url.trim().replace(/\/+$/, ''));
  if (next.key !== undefined) setSetting('webTextsKey', next.key.trim() ? encrypt(next.key.trim()) : '');
  if (next.bucket !== undefined) setSetting('webTextsBucket', next.bucket.trim() || DEFAULT_BUCKET);
  if (next.path !== undefined) setSetting('webTextsPath', next.path.trim().replace(/^\/+/, '') || DEFAULT_PATH);
  if (next.publicUrl !== undefined) setSetting('webTextsPublicUrl', next.publicUrl.trim());
  if (next.ttl !== undefined) {
    /*
     * Pět vteřin je na zkoušení, ne na provoz: při něm si prohlížeč sáhne
     * pro plán po každé druhé stránce. V provozu patří pět minut a víc —
     * začátku ani konce naplánované změny se to stejně netýká, ty si
     * prohlížeč spočítá i z hodinu staré kopie.
     */
    const ttl = Math.max(5, Math.min(3600, Math.round(next.ttl) || DEFAULT_TTL));
    setSetting('webTextsTtl', String(ttl));
  }
  return webTextsConfig();
}

/* ---------- tvar změny ---------- */

function text(value: any): WebText {
  if (typeof value === 'string') return { cz: value, sk: '', en: '' };
  return {
    cz: String(value?.cz ?? '').trim(),
    sk: String(value?.sk ?? '').trim(),
    en: String(value?.en ?? '').trim()
  };
}

const filled = (t: WebText) => !!(t.cz || t.sk || t.en);

function product(value: any): WebProductArea {
  return {
    on: !!value?.on,
    one: text(value?.one), above: text(value?.above),
    header: text(value?.header), hideHeader: !!value?.hideHeader,
    ship: text(value?.ship), delivery: text(value?.delivery), pickup: text(value?.pickup),
    shipFrom: /^\d{4}-\d{2}-\d{2}$/.test(String(value?.shipFrom ?? '')) ? String(value.shipFrom) : '',
    hideShip: !!value?.hideShip, hideDelivery: !!value?.hideDelivery, hidePickup: !!value?.hidePickup,
    below: text(value?.below)
  };
}

function bar(value: any): WebBarArea {
  return { on: !!value?.on, text: text(value?.text) };
}

function links(value: any): WebLinksArea {
  const mode = value?.mode === 'replace' || value?.mode === 'off' ? value.mode : 'add';
  const items = Array.isArray(value?.items) ? value.items : [];
  return {
    on: !!value?.on,
    mode,
    items: items.slice(0, 8).map((one: any) => ({
      text: text(one?.text), href: text(one?.href), blank: !!one?.blank
    }))
  };
}

const HEX = /^#[0-9a-f]{6}$/i;
function promo(value: any): WebPromoArea {
  const look = ['blackfriday', 'vanoce', 'sleva', 'info', 'vlastni'].includes(value?.look) ? value.look : 'sleva';
  const zaklad = PROMO_LOOKS[look === 'vlastni' ? 'sleva' : look as PromoLook];
  const barva = (v: any, z: string) => (HEX.test(String(v ?? '')) ? String(v).toLowerCase() : z);
  const countTo = String(value?.countTo ?? '').trim();
  const countdown = value?.countdown === 'end' || value?.countdown === 'date' ? value.countdown : 'none';
  return {
    on: !!value?.on,
    look,
    layout: value?.layout === 'kompakt' || value?.layout === 'pruh' ? value.layout : 'plne',
    align: value?.align === 'left' ? 'left' : 'center',
    deco: String(value?.deco ?? '').replace(/[<>"'&]/g, '').trim().slice(0, 24),
    decoOpacity: Math.max(0.05, Math.min(0.8, Number.isFinite(Number(value?.decoOpacity)) ? Number(value.decoOpacity) : 0.25)),
    decoMotion: value?.decoMotion === 'fall' ? 'fall' : 'static',
    bg: barva(value?.bg, zaklad.bg),
    fg: barva(value?.fg, zaklad.fg),
    accent: barva(value?.accent, zaklad.accent),
    border: barva(value?.border, zaklad.border),
    icon: String(value?.icon ?? '').trim().slice(0, 8),
    badge: text(value?.badge),
    title: text(value?.title),
    text: text(value?.text),
    code: text(value?.code),
    countdown,
    countTo: countdown === 'date' && LOCAL.test(countTo) ? countTo : '',
    countToMs: countdown === 'date' && LOCAL.test(countTo) ? czMs(countTo, true) : 0,
    countLabel: text(value?.countLabel),
    linkText: text(value?.linkText),
    linkHref: text(value?.linkHref)
  };
}

/* ---------- překlad do slovenštiny a angličtiny ---------- */

/**
 * Zadání pro model.
 *
 * Texty jsou krátké a zákazník je vidí v hlavičce webu — na délce a tónu
 * záleží víc než na doslovnosti. Emoji a značky tučného písma se musí vrátit
 * na svém místě: jsou součástí sazby, ne obsahu, a kdyby je model „přeložil",
 * rozpadl by se řádek v boxu.
 */
const TRANSLATE_SYSTEM = [
  'Překládáš krátké texty z českého e-shopu s pánskou módou (kšandy, motýlky, kravaty, ponožky).',
  'Jsou to věty o expedici a doručení, které zákazník vidí v hlavičce webu nebo u produktu.',
  '',
  'Pravidla:',
  '- Přelož z češtiny do slovenštiny (sk) a angličtiny (en).',
  '- Emoji zachovej beze změny a na stejném místě ve větě.',
  '- Dvojice hvězdiček (**takhle**) je značka pro tučné písmo — nech ji kolem odpovídajícího slova.',
  '- Adresy, názvy a čísla nech tak, jak jsou. České datum (21.9.) v angličtině přepiš na Sep 21.',
  '- Angličtina je pro zahraniční zákazníky českého e-shopu: adresa i provozovna zůstávají české.',
  '- Tón krátký a věcný, přibližně stejná délka jako originál. Žádné vysvětlivky navíc.',
  '- Prázdný řetězec vrať jako prázdný řetězec.',
  '',
  'Vrať POUZE pole JSON stejné délky jako vstup, každý prvek {"sk": "...", "en": "..."}.'
].join('\n');

/**
 * Přeloží několik textů najednou.
 *
 * Jedním dotazem, ne po jednom: texty v jedné změně spolu souvisí (expedice,
 * doručení, osobní odběr) a když je model vidí pohromadě, drží v nich stejný
 * tón i stejná slova. Po jednom by z toho byly tři nezávislé překlady.
 */
export async function translateWeb(texts: string[]): Promise<{ sk: string; en: string }[]> {
  const source = (texts ?? []).map(one => String(one ?? '').trim());
  const out = source.map(() => ({ sk: '', en: '' }));
  // Prázdné dovnitř, prázdné ven — modelu se vůbec neposílají
  const plne = source.map((one, i) => i).filter(i => source[i]);
  if (plne.length === 0) return out;

  /*
   * Dávky podle délky: celá sada bannerů s bloky a odkazy je i sto textů
   * a odpověď ve dvou jazycích by se do jednoho stropu nevešla. Texty
   * jedné dávky spolu dál drží tón (jdou za sebou, jak byly).
   */
  const davky: number[][] = [];
  let ted: number[] = [];
  let znaku = 0;
  for (const i of plne) {
    if (ted.length && (znaku + source[i].length > DAVKA_ZNAKU || ted.length >= DAVKA_KUSU)) {
      davky.push(ted); ted = []; znaku = 0;
    }
    ted.push(i); znaku += source[i].length;
  }
  if (ted.length) davky.push(ted);

  for (const davka of davky) {
    const hotovo = await prelozDavku(davka.map(i => source[i]));
    davka.forEach((i, k) => { out[i] = hotovo[k]; });
  }
  return out;
}

const DAVKA_ZNAKU = 1800;
const DAVKA_KUSU = 30;

/** Useknutá odpověď → dávka se rozpůlí (až po jeden text) */
async function prelozDavku(texty: string[]): Promise<{ sk: string; en: string }[]> {
  try {
    return await jednaDavka(texty);
  } catch (e: any) {
    if (!e?.truncated || texty.length < 2) throw e;
    const pul = Math.ceil(texty.length / 2);
    return [...await prelozDavku(texty.slice(0, pul)), ...await prelozDavku(texty.slice(pul))];
  }
}

async function jednaDavka(source: string[]): Promise<{ sk: string; en: string }[]> {
  const znaku = source.reduce((n, one) => n + one.length, 0);
  // Dva jazyky + JSON: zhruba 1,5 tokenu na znak originálu, s rezervou
  const strop = Math.min(8000, Math.max(2000, 800 + Math.ceil(znaku * 1.5)));
  const raw = await ask(getSettings().draftModel, TRANSLATE_SYSTEM, JSON.stringify(source), strop);
  // Model odpověď občas zabalí do bloku s kódem — jinak by se JSON nedal načíst
  const clean = raw.trim().replace(/^```(?:json)?/i, '').replace(/```$/, '').trim();

  let parsed: any = null;
  try {
    parsed = JSON.parse(clean);
  } catch {
    throw new Error('Překlad se nepovedl přečíst — zkus to ještě jednou.');
  }
  if (!Array.isArray(parsed) || parsed.length !== source.length) {
    throw new Error(`Překlad se vrátil v jiném tvaru (${Array.isArray(parsed) ? parsed.length : '?'} `
      + `místo ${source.length}) — zkus to ještě jednou.`);
  }
  return source.map((one, i) => ({
    sk: String(parsed[i]?.sk ?? '').trim(),
    en: String(parsed[i]?.en ?? '').trim()
  }));
}

/* ---------- vánoční garance ---------- */

/**
 * Garance doručení do Vánoc.
 *
 * Do plánu nepatří: neplatí od–do jednou, ale každý rok ve stejném období.
 * Kdyby se dělala jako naplánovaná změna, muselo by se na ni každý listopad
 * myslet znovu — a rok, kdy se zapomene, by e-shop mlčel zrovna v prosinci.
 */
const day = (value: any, fallback: number, max: number) => {
  const n = Math.round(Number(value));
  return Number.isFinite(n) && n >= 1 && n <= max ? n : fallback;
};

export function season(value?: any): WebSeason {
  const raw = value ?? (() => {
    const stored = getSetting('webTextsSeason', '')!;
    try { return stored ? JSON.parse(stored) : null; } catch { return null; }
  })();
  return {
    // Bez uloženého nastavení platí to, co bylo napevno ve skriptu
    on: raw ? !!raw.on : true,
    fromDay: day(raw?.fromDay, 1, 31),
    fromMonth: day(raw?.fromMonth, 12, 12),
    toDay: day(raw?.toDay, 18, 31),
    toMonth: day(raw?.toMonth, 12, 12),
    text: text(raw?.text)
  };
}

export async function saveWebSeason(value: any): Promise<WebTextsState> {
  setSetting('webTextsSeason', JSON.stringify(season(value)));
  setSetting('webTextsDirty', '1');
  return publishSafely();
}

/** Doplní chybějící části a spočítá časy — ať přijde plán odkudkoli. */
export function normalize(value: any): WebPlan {
  const from = String(value?.from ?? '').trim();
  const to = String(value?.to ?? '').trim();
  return {
    id: String(value?.id ?? '') || crypto.randomUUID(),
    name: String(value?.name ?? '').trim(),
    from, to,
    fromMs: czMs(from),
    // Konec je včetně své minuty: „do 18:00" znamená, že v 18:00 to ještě platí
    toMs: czMs(to, true),
    off: !!value?.off,
    product: product(value?.product),
    topbar: bar(value?.topbar),
    links: links(value?.links),
    button: bar(value?.button) as WebButtonArea,
    promo: promo(value?.promo)
  };
}

/** Nastavuje ta změna vůbec něco? Prázdná změna by na webu nebyla poznat. */
export function hasContent(plan: WebPlan): boolean {
  const p = plan.product;
  const productSet = p.on && (filled(p.one) || filled(p.above) || filled(p.header) || p.hideHeader
    || filled(p.ship) || filled(p.delivery) || filled(p.pickup) || !!p.shipFrom
    || p.hideShip || p.hideDelivery || p.hidePickup || filled(p.below));
  const linksSet = plan.links.on
    && (plan.links.mode === 'off' || plan.links.items.some(one => filled(one.text)));
  const pr = plan.promo;
  const promoSet = pr.on && (filled(pr.title) || filled(pr.text) || filled(pr.code) || filled(pr.badge));
  return !!(productSet || (plan.topbar.on && filled(plan.topbar.text)) || linksSet
    || (plan.button.on && filled(plan.button.text)) || promoSet);
}

export function validate(plan: WebPlan): string {
  if (!LOCAL.test(plan.from)) return 'Chybí platnost od.';
  if (!LOCAL.test(plan.to)) return 'Chybí platnost do.';
  if (!(plan.toMs > plan.fromMs)) return 'Konec platnosti musí být po jejím začátku.';
  if (!hasContent(plan)) return 'Změna nic nenastavuje — vyplň aspoň jeden text.';
  if (plan.promo.on && plan.promo.countdown === 'date' && !plan.promo.countToMs) return 'Akční box: chybí čas, do kdy se odpočítává.';
  return '';
}

/* ---------- překryvy ---------- */

const overlap = (a: WebPlan, b: WebPlan) => a.fromMs <= b.toMs && b.fromMs <= a.toMs;

/**
 * Změny, které se s tou plánovanou perou o tentýž čas.
 *
 * Překryv sám o sobě není chyba — prohlížeč si vybere tu, která začala
 * později. Jenže to je pravidlo, které nikdo nevidí, a výsledek pak
 * překvapí. Proto se to ukáže dřív, než se změna uloží, a u těch, které
 * začínají dřív, se rovnou nabídne zkrácení konce.
 */
export function clashes(plan: WebPlan, all: WebPlan[] = listPlans()): WebClash[] {
  return all
    .filter(one => one.id !== plan.id && !one.off && overlap(one, plan))
    .map(one => ({
      id: one.id,
      name: one.name || 'beze jména',
      from: one.from,
      to: one.to,
      // Zkrátit jde jen tu, která začala dřív — u pozdější by konec nepomohl
      shortenTo: one.fromMs < plan.fromMs ? shiftMinutes(plan.from, -1) : ''
    }));
}

/* ---------- seznam ---------- */

function readPlans(): WebPlan[] {
  const raw = getSetting('webTextsPlans', '')!;
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.map(normalize) : [];
  } catch {
    return [];
  }
}

function writePlans(plans: WebPlan[]): void {
  setSetting('webTextsPlans', JSON.stringify(plans));
}

export function listPlans(): WebPlan[] {
  return readPlans().sort((a, b) => a.fromMs - b.fromMs || a.name.localeCompare(b.name, 'cs'));
}

/** Změny, které skončily před dávnem, se v seznamu jen pletou. */
function prune(plans: WebPlan[]): WebPlan[] {
  const limit = Date.now() - KEEP_DAYS * 86_400_000;
  return plans.filter(one => !Number.isFinite(one.toMs) || one.toMs > limit);
}

/* ---------- soubor pro web ---------- */

/**
 * Co se posílá na web.
 *
 * Jen to, co prohlížeč potřebuje: časy a vyplněné oblasti. Název změny ani
 * vypnuté oblasti tam nemají co dělat — soubor je veřejný a čím je menší,
 * tím rychleji se stáhne.
 */
export function payload(plans: WebPlan[] = listPlans(), xmas: WebSeason = season()): string {
  const out = plans
    .filter(one => !one.off && hasContent(one) && Number.isFinite(one.fromMs) && Number.isFinite(one.toMs))
    .map(one => {
      const row: any = { id: one.id, fromMs: one.fromMs, toMs: one.toMs };
      if (one.product.on) row.product = { ...one.product };
      if (one.topbar.on && filled(one.topbar.text)) row.topbar = { on: true, text: one.topbar.text };
      if (one.links.on) row.links = { on: true, mode: one.links.mode, items: one.links.items };
      if (one.button.on && filled(one.button.text)) row.button = { on: true, text: one.button.text };
      if (one.promo.on) {
        /* Vzhled zůstává v souboru — při natažení z webu se podle něj pozná předvolba */
        const { countTo: _c, ...pr } = one.promo;
        /* Odpočet do konce změny = do jejího konce; prohlížeč dostane rovnou čas */
        row.promo = { ...pr, countToMs: pr.countdown === 'end' ? one.toMs : pr.countdown === 'date' ? pr.countToMs : 0 };
      }
      return row;
    });
  /*
   * Odznaky u dopravců jdou vedle plánu — mají vlastní platnost (pořád,
   * termín, každý rok). Seznam dopravců (číslo → jméno) je tam kvůli
   * druhému počítači, aby u odznaku viděl jména, ne holá čísla.
   */
  const badges = badgesForWeb();
  const extra: any = {};
  if (badges.length) {
    extra.badges = badges;
    extra.carriers = listCarriers().map(c => ({ id: c.id, name: c.name, logo: c.logo, countries: c.countries }));
  }
  return JSON.stringify({ v: 1, updatedAt: new Date().toISOString(), xmas, plans: out, ...extra });
}

function objectUrl(s: Secrets): string {
  const path = s.path.split('/').map(encodeURIComponent).join('/');
  return `${s.url}/storage/v1/object/${encodeURIComponent(s.bucket)}/${path}`;
}

async function createBucket(s: Secrets): Promise<void> {
  const res = await supabaseFetch(`${s.url}/storage/v1/bucket`, {
    method: 'POST',
    headers: { apikey: s.key, Authorization: `Bearer ${s.key}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({ id: s.bucket, name: s.bucket, public: true })
  });
  // 409 = kbelík už existuje, což je přesně to, co jsme chtěli
  if (!res.ok && res.status !== 409) {
    throw new Error(`Kbelík ${s.bucket} nejde založit: ${res.status} ${(await res.text()).slice(0, 160)}`);
  }
}

/**
 * Vystavení plánu.
 *
 * Kbelík se v případě potřeby založí sám — jinak by se muselo začínat
 * klikáním v Supabase a první publikování by skončilo hláškou „Bucket not
 * found", které nikdo nerozumí.
 */
export async function publish(): Promise<string> {
  const s = secrets();
  if (!s.url) throw new Error('Chybí adresa projektu Supabase.');
  if (!s.key) throw new Error('Chybí servisní klíč (service_role) — bez něj se do úložiště zapsat nedá.');

  const body = payload();
  const send = () => supabaseFetch(objectUrl(s), {
    method: 'POST',
    headers: {
      apikey: s.key,
      Authorization: `Bearer ${s.key}`,
      'Content-Type': 'application/json; charset=utf-8',
      // Prohlížeč si plán stejně drží v paměti; CDN ho může držet minutu
      'cache-control': `max-age=60, ${STARE_PRI_VYPADKU}`,
      'x-upsert': 'true'
    },
    body
  });

  /* Chvilkové chyby úložiště (544 DatabaseTimeout, 503, výpadek sítě) se zkusí znovu */
  const zkus = async () => {
    try { return await sOpakovanim(send); } catch (e: any) {
      if (e instanceof ChvilkovaChyba) throw e;
      throw new ChvilkovaChyba(`Plán se nepodařilo vystavit: síť neodpovídá (${e?.message ?? e}). Za chvíli to zkusím znovu sám.`);
    }
  };
  let res = await zkus();
  if (res.status === 400 || res.status === 404) {
    const text = await res.text();
    if (/bucket/i.test(text) && !/DatabaseTimeout/i.test(text)) {
      await createBucket(s);
      res = await zkus();
    } else {
      const zprava = srozumitelne('Plán se nepodařilo vystavit', res.status, text);
      throw jePrechodna(res.status, text) ? new ChvilkovaChyba(zprava) : new Error(zprava);
    }
  }
  if (!res.ok) {
    const text = await res.text();
    const zprava = srozumitelne('Plán se nepodařilo vystavit', res.status, text);
    throw jePrechodna(res.status, text) ? new ChvilkovaChyba(zprava) : new Error(zprava);
  }

  const at = new Date().toISOString();
  setSetting('webTextsPublishedAt', at);
  setSetting('webTextsDirty', '0');
  setSetting('webTextsError', '');
  return at;
}

/**
 * Stažení vystaveného plánu.
 *
 * Pravda je na webu, ne v tomhle počítači — jinak by dva počítače měly
 * každý svůj plán a ten, kdo publikoval později, by tomu druhému změny
 * smazal. Rozdělaná změna (ještě nevystavená) má přednost, aby se
 * o rozepsanou práci nepřišlo.
 */
export async function pull(): Promise<string> {
  const s = secrets();
  const url = publicUrl(s);
  if (!url) return 'Chybí adresa plánu.';
  if (getSetting('webTextsDirty', '0') === '1') {
    return 'V aplikaci je změna, která ještě není na webu — nejdřív ji vystav, pak se natáhne stav z webu.';
  }
  const res = await supabaseFetch(`${url}${url.includes('?') ? '&' : '?'}t=${Date.now()}`, { cache: 'no-store' as any });
  // Soubor ještě není — první publikování ho založí, není to chyba
  if (res.status === 404 || res.status === 400) return '';
  if (!res.ok) throw new Error(`Plán se nepodařilo načíst: ${res.status}`);

  const data = await res.json() as any;
  if (!data || !Array.isArray(data.plans)) return '';

  /*
   * Ve vystaveném souboru nejsou názvy změn ani vypnuté oblasti — jsou
   * jen v aplikaci. Slučuje se proto podle identifikátoru: co se pozná,
   * si název ponechá.
   */
  if (data.xmas) setSetting('webTextsSeason', JSON.stringify(season(data.xmas)));
  mergeBadgesFromWeb(Array.isArray(data.badges) ? data.badges : []);
  if (Array.isArray(data.carriers) && data.carriers.length) {
    const mine = listCarriers();
    const ids = new Set(mine.map(c => c.id));
    saveCarriers([...mine, ...data.carriers.filter((c: any) => !ids.has(String(c?.id)))]);
  }

  const known = new Map(readPlans().map(one => [one.id, one]));
  /*
   * Patrik (4. 12.): akční box se uložil a ukázal na webu, ale po znovu-
   * otevření byl v aplikaci prázdný a další uložení ho smazalo — při
   * natažení z webu se oblast `promo` vůbec nepřebírala. Teď se bere
   * každá oblast: vystavená z webu, a co na webu není (vypnutá oblast
   * s rozepsaným textem), zůstane z aplikace.
   */
  const oblast = (z: any, mam: any) => (z ? { ...(mam ?? {}), ...z, on: true } : mam ? { ...mam, on: false } : undefined);
  const merged = data.plans.map((row: any) => {
    const mine = known.get(String(row.id));
    const promoZWebu = row.promo ? {
      ...row.promo,
      look: row.promo.look ?? mine?.promo.look ?? 'vlastni',
      countTo: row.promo.countdown === 'date' && Number(row.promo.countToMs) ? czLocal(Number(row.promo.countToMs)) : ''
    } : null;
    const plan = normalize({
      id: row.id,
      name: mine?.name ?? '',
      from: czLocal(Number(row.fromMs)),
      to: czLocal(Number(row.toMs)),
      product: oblast(row.product, mine?.product),
      topbar: oblast(row.topbar, mine?.topbar),
      links: oblast(row.links, mine?.links),
      button: oblast(row.button, mine?.button),
      promo: oblast(promoZWebu, mine?.promo)
    });
    return plan;
  });
  // Vypnuté změny se nevystavují, ale v aplikaci mají zůstat
  for (const one of known.values()) if (one.off) merged.push(one);
  writePlans(prune(merged));
  return '';
}

/* ---------- co dělá rozhraní ---------- */

function state(error = ''): WebTextsState {
  const config = webTextsConfig();
  return {
    config,
    plans: listPlans(),
    season: season(),
    badges: listBadges(),
    carriers: listCarriers(),
    publishedAt: getSetting('webTextsPublishedAt', '')!,
    dirty: getSetting('webTextsDirty', '0') === '1',
    error: error || getSetting('webTextsError', '')!,
    script: headScript({ url: config.publicUrl, ttl: config.ttl })
  };
}

export function webTextsState(): WebTextsState {
  return state();
}

/** Otevření modulu: podívat se, co je vystavené, a teprve pak to ukázat. */
export async function loadWebTexts(): Promise<WebTextsState> {
  let error = '';
  try {
    error = await pull();
  } catch (e: any) {
    error = `Stav z webu se nepodařilo načíst (${String(e?.message ?? e)}). Ukazuje se poslední známý plán.`;
  }
  return state(error);
}

/**
 * Uložení změny.
 *
 * Ukládá se a hned vystavuje — kdyby se to rozdělilo, zůstala by v aplikaci
 * změna, o které si člověk myslí, že platí, a na webu by nebyla. Když
 * vystavení selže, změna se uloží stejně a modul to řekne nahlas.
 */
export async function saveWebPlan(value: any): Promise<WebTextsState> {
  const plan = normalize(value);
  const bad = validate(plan);
  if (bad) throw new Error(bad);

  const plans = readPlans().filter(one => one.id !== plan.id);
  plans.push(plan);
  writePlans(prune(plans));
  setSetting('webTextsDirty', '1');

  /*
   * Z plánované změny se založí událost do přehledu — akce se na webu
   * ohlašuje, takže datum i obsah už tady jsou a psát totéž podruhé do
   * událostí by nikdo nedělal. Nečeká se na to: rozhoduje o tom model a
   * uložení textu kvůli tomu nesmí trvat déle ani spadnout.
   */
  void eventFromPlan(plan).catch(() => { /* událost je doplněk, ne podmínka */ });

  return publishSafely();
}

export async function deleteWebPlan(id: string): Promise<WebTextsState> {
  writePlans(readPlans().filter(one => one.id !== String(id)));
  setSetting('webTextsDirty', '1');
  // Zrušená změna si odnese i svoji událost, jinak by v přehledu zůstala viset
  try { dropEventOfPlan(String(id)); } catch { /* událost je doplněk */ }
  return publishSafely();
}

/** Vypnutí bez mazání — na dovolenou, která se nakonec nekonala. */
export async function toggleWebPlan(id: string, off: boolean): Promise<WebTextsState> {
  writePlans(readPlans().map(one => (one.id === String(id) ? { ...one, off: !!off } : one)));
  setSetting('webTextsDirty', '1');
  return publishSafely();
}

/**
 * Zkrácení dřívějších změn tak, aby skončily minutu před tou novou.
 *
 * Kdyby zkrácení nechalo okno prázdné (nová změna začíná dřív než ta stará),
 * změna se vypne — smazat ji je rozhodnutí, které má udělat člověk.
 */
export async function shortenWebPlans(id: string, ids: string[]): Promise<WebTextsState> {
  const plans = readPlans();
  const target = plans.find(one => one.id === String(id));
  if (!target) throw new Error('Změna, kvůli které se má zkracovat, v seznamu není.');
  const wanted = new Set((ids ?? []).map(String));

  writePlans(plans.map(one => {
    if (!wanted.has(one.id) || one.id === target.id) return one;
    const to = shiftMinutes(target.from, -1);
    const toMs = czMs(to, true);
    if (!(toMs > one.fromMs)) return { ...one, off: true };
    return { ...one, to, toMs };
  }));
  setSetting('webTextsDirty', '1');
  return publishSafely();
}

/* ---------- odznaky u dopravců ---------- */

export async function saveWebBadge(value: any): Promise<WebTextsState> {
  const badge = normalizeBadge(value);
  const bad = validateBadge(badge);
  if (bad) throw new Error(bad);
  writeBadges(pruneBadges([...listBadges().filter(b => b.id !== badge.id), badge]));
  setSetting('webTextsDirty', '1');
  return publishSafely();
}

export async function deleteWebBadge(id: string): Promise<WebTextsState> {
  writeBadges(listBadges().filter(b => b.id !== String(id)));
  setSetting('webTextsDirty', '1');
  return publishSafely();
}

export async function toggleWebBadge(id: string, off: boolean): Promise<WebTextsState> {
  writeBadges(listBadges().map(b => (b.id === String(id) ? { ...b, off: !!off } : b)));
  setSetting('webTextsDirty', '1');
  return publishSafely();
}

/** Seznam dopravců se ukládá jen v aplikaci; na web jde s odznaky při dalším vystavení. */
export function saveWebCarriers(list: any[]): WebTextsState {
  saveCarriers(list);
  return state();
}

export function carriersFromPage(html: string): { state: WebTextsState; added: number; found: number } {
  const res = mergeCarriersFromHtml(html);
  return { state: state(), added: res.added, found: res.found };
}

/**
 * Seznam doprav přímo z administrace (Nastavení → Doprava) — skryté okno
 * se stejným přihlášením jako u kupónů. Upgates seznam veřejně nevydává.
 */
export async function carriersFromAdmin(): Promise<{ state: WebTextsState; added: number; found: number }> {
  // Načítá se až tady: okno administrace táhne Electron a půl aplikace
  const { stranka } = await import('./kuponUpgates');
  const html = await stranka('/setup/shop/shipment/', 'Dopravy v Upgates');
  const res = mergeCarriersFromHtml(html);
  return { state: state(), added: res.added, found: res.found };
}

export function webClashes(value: any): WebClash[] {
  return clashes(normalize(value));
}

/*
 * Chvilková chyba úložiště (544, 503, síť): plán se zkusí vystavit znovu
 * na pozadí — za minutu, dvě, pět… Rozhraní se o výsledku dozví událostí
 * a hláška zmizí sama. Člověk nemusí nic dělat ani hlídat.
 */
let opakovani: NodeJS.Timeout | null = null;
let pokusuNaPozadi = 0;
const ZA_S = [60, 120, 300, 600, 900, 1800];

function oznamZmenu() {
  try {
    for (const w of BrowserWindow.getAllWindows()) if (!w.isDestroyed()) w.webContents.send('webtexts:changed', null);
  } catch { /* bez oken */ }
}

function naplanujOpakovani() {
  if (opakovani || pokusuNaPozadi >= ZA_S.length) return;
  opakovani = setTimeout(() => {
    opakovani = null;
    pokusuNaPozadi++;
    /* Mezitím vystaveno ručně — není co opakovat */
    if (getSetting('webTextsDirty', '0') !== '1' && !getSetting('webTextsError', '')) return;
    void publishSafely().then(oznamZmenu);
  }, ZA_S[pokusuNaPozadi] * 1000);
}

async function publishSafely(): Promise<WebTextsState> {
  try {
    await publish();
    pokusuNaPozadi = 0;
    if (opakovani) { clearTimeout(opakovani); opakovani = null; }
    return state();
  } catch (e: any) {
    const message = String(e?.message ?? e);
    setSetting('webTextsError', message);
    if (e instanceof ChvilkovaChyba) naplanujOpakovani();
    return state(message);
  }
}

/** Ruční pokus znovu — po opravě klíče nebo když byla síť pryč. */
export async function publishWebTexts(): Promise<WebTextsState> {
  pokusuNaPozadi = 0;
  return publishSafely();
}

export const __test = {
  normalize, validate, clashes, payload, hasContent, czMs, czLocal, shiftMinutes, prune, season
};
