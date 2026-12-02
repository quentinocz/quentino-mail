/**
 * Plány kampaní — poradce navrhne celou sadu kampaní, člověk ji schválí
 * jedním klikem a aplikace ji připraví ve všech systémech.
 *
 * Patrik (2. 12.): „do poradce napíše uživatel, aby vymyslel kampaň na
 * Vánoce, případně vybral konkrétní produkty nebo kategorie, a poradce
 * sám promyslí, sestaví sadu kampaní napříč Google/Sklik/Meta a vše
 * vhodně nastaví, případně doporučí úpravy oproti původní představě
 * a vysvětlí proč… uživatel to pak schválí a aplikace zařídí vše potřebné."
 *
 * ## Jak to běží
 *
 *  1. **Návrh** (poradce, nástroj `navrhnout_plan_kampani`): produkty,
 *     období, kampaně po systémech s rozpočty a texty, publika, úpravy
 *     oproti zadání. `normalizuj` ho zkontroluje proti tomu, co je
 *     připojené a co systémy dovolí (délky textů, minimální rozpočty,
 *     měsíční strop), a spočítá kontrolní odhad z dat.
 *  2. **Schválení** — celý plán najednou (jednotlivé kampaně jde vypnout).
 *  3. **Příprava** (`priprav`): štítek produktů do doplňkového feedu
 *     (custom_label_3 = štítek plánu), publika, kampaně — všechny
 *     **pozastavené**. Google se nejdřív zkouší naoko (validateOnly).
 *  4. **Start a konec** (`tik`, každých deset minut z nočního běhu):
 *     v den startu se kampaně zapnou, po konci vypnou a štítek z feedu
 *     zmizí. Sklik a Meta mají konec nastavený i u sebe — kdyby Mac
 *     zrovna neběžel, zastaví se samy.
 *
 * Nic neutratí peníze bez schválení: návrh je jen návrh, připravené
 * kampaně stojí, dokud nepřijde den startu schváleného plánu.
 */
import crypto from 'crypto';
import { getDb } from '../db';
import type {
  AdsAudienceKind, AdsCampaignPlan, AdsConfig, AdsPlanAudience, AdsPlanCampaign, AdsPlanCampaignType, AdsSystem
} from '../../shared/ads';
import * as google from './google';
import * as meta from './meta';
import * as sklik from './sklik';
import * as aud from './audiences';
import { activeAccounts } from './store';

/* ---------- úložiště ---------- */

export function vsechny(): AdsCampaignPlan[] {
  return (getDb().prepare('SELECT data FROM ads_plans ORDER BY updated_at DESC LIMIT 200').all() as any[])
    .map(r => { try { return JSON.parse(r.data) as AdsCampaignPlan; } catch { return null; } })
    .filter((p): p is AdsCampaignPlan => !!p);
}

export function nacti(id: string): AdsCampaignPlan | null {
  const row = getDb().prepare('SELECT data FROM ads_plans WHERE id = ?').get(id) as any;
  if (!row) return null;
  try { return JSON.parse(row.data); } catch { return null; }
}

export function uloz(plan: AdsCampaignPlan): AdsCampaignPlan {
  plan.updatedAt = new Date().toISOString();
  getDb().prepare('INSERT OR REPLACE INTO ads_plans (id, data, updated_at) VALUES (?, ?, ?)').run(plan.id, JSON.stringify(plan), plan.updatedAt);
  return plan;
}

/* ---------- pomocné ---------- */

const den = (d = new Date()) => {
  const p = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
};
const platneDatum = (v: unknown) => /^\d{4}-\d{2}-\d{2}$/.test(String(v ?? '')) ? String(v) : '';
const dnuMezi = (od: string, d: string) => Math.max(1, Math.round((Date.parse(`${d}T12:00:00`) - Date.parse(`${od}T12:00:00`)) / 86_400_000) + 1);
const kc = (n: number) => `${Math.round(n).toLocaleString('cs-CZ')} Kč`;

/** Štítek pro feed: malá písmena bez diakritiky, pomlčky („Vánoce 2026" → vanoce-2026) */
export function stitek(nazev: string): string {
  return String(nazev ?? '').normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase()
    .replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60) || 'plan';
}

/** Text zkrácený na hranici slova (limity systémů: nadpis 30, popis 90 znaků). */
export function zkrat(text: string, max: number): string {
  const t = String(text ?? '').replace(/\s+/g, ' ').trim();
  if (t.length <= max) return t;
  const cut = t.slice(0, max + 1);
  const i = cut.lastIndexOf(' ');
  return (i > max * 0.6 ? cut.slice(0, i) : t.slice(0, max)).replace(/[\s,;:–-]+$/, '');
}

const TYPY: Record<string, { system: AdsSystem; type: AdsPlanCampaignType }> = {
  'google-shopping': { system: 'google', type: 'shopping' }, 'google-nakupy': { system: 'google', type: 'shopping' },
  'google-search': { system: 'google', type: 'search' }, 'google-vyhledavani': { system: 'google', type: 'search' },
  'meta-sales': { system: 'meta', type: 'meta-sales' }, 'meta-prodej': { system: 'meta', type: 'meta-sales' },
  'meta-remarketing': { system: 'meta', type: 'meta-remarketing' },
  'sklik-search': { system: 'sklik', type: 'sklik-search' }, 'sklik-vyhledavani': { system: 'sklik', type: 'sklik-search' }
};

/** Nejmenší denní rozpočty, které systémy vezmou (Kč) */
const MIN_ROZPOCET: Record<string, number> = { google: 20, sklik: 100, meta: 30 };

interface KatalogRadek { code: string; title: string; url: string; image: string; category: string; stock: number | null; price: number | null }

function katalog(): KatalogRadek[] {
  return (getDb().prepare('SELECT code, title_cz, url_cz, image, category, categories, stock, price_num FROM products').all() as any[])
    .map(r => ({
      code: String(r.code), title: String(r.title_cz ?? ''), url: String(r.url_cz ?? ''), image: String(r.image ?? ''),
      category: `${r.category ?? ''} ${r.categories ?? ''}`.trim(), stock: r.stock ?? null, price: r.price_num ?? null
    }));
}

export interface PlanData {
  /** Výkon produktů v reklamách za 90 dní (z ads.products) */
  produkty: { code: string; cost: number; value: number; conversions: number }[];
  /** Průměrné ROAS účtu a marže e-shopu, průměrná objednávka */
  roasUctu: number | null;
  marze: number;
  objednavka: number;
  zivych: { google: boolean; sklik: boolean; meta: boolean; ga4: boolean };
}

/* ---------- návrh od poradce → plán ---------- */

/**
 * Plán z nástroje poradce — s kontrolami. Co nejde (nepřipojený systém,
 * chybějící Merchant Center, krátký text), se v plánu označí a vysvětlí;
 * vrací se i poznámky pro model, aby je mohl v odpovědi zmínit.
 */
export function normalizuj(input: any, cfg: AdsConfig, data: PlanData, chatId = '', brief = ''): { plan: AdsCampaignPlan; poznamky: string[] } {
  const i = input && typeof input === 'object' ? input : {};
  const poznamky: string[] = [];
  const dnes = den();
  let start = platneDatum(i.od) || dnes;
  if (start < dnes) { poznamky.push(`Začátek ${start} je v minulosti — posunut na dnešek.`); start = dnes; }
  let end = platneDatum(i.do);
  if (!end || end < start) { end = den(new Date(Date.parse(`${start}T12:00:00`) + 27 * 86_400_000)); poznamky.push(`Konec chyběl nebo byl před začátkem — nastaven na ${end}.`); }
  if (dnuMezi(start, end) > 120) { end = den(new Date(Date.parse(`${start}T12:00:00`) + 119 * 86_400_000)); poznamky.push('Plán je nejvýš na 120 dní — konec zkrácen.'); }
  const dnu = dnuMezi(start, end);
  const trh = ['cz', 'sk', 'en'].includes(i.trh) ? i.trh : 'cz';
  const nazev = String(i.nazev ?? 'Kampaň').trim().slice(0, 80) || 'Kampaň';

  /* Produkty: kódy, kategorie (část názvu), nebo všechno skladem */
  const vse = katalog();
  const kody = new Set((Array.isArray(i.produkty?.kody) ? i.produkty.kody : []).map((c: unknown) => String(c).trim()).filter(Boolean));
  const kategorie: string[] = (Array.isArray(i.produkty?.kategorie) ? i.produkty.kategorie : []).map((c: unknown) => String(c).trim()).filter(Boolean);
  let vybrane = vse.filter(p => kody.has(p.code)
    || kategorie.some(k => p.category.toLowerCase().includes(k.toLowerCase())));
  if (!kody.size && !kategorie.length) vybrane = vse;
  const neznameKody = [...kody].filter(c => !vse.some(p => p.code === c));
  if (neznameKody.length) poznamky.push(`Kódy ${neznameKody.slice(0, 8).join(', ')} v katalogu nejsou — vynechány.`);
  const vyprodane = vybrane.filter(p => p.stock != null && p.stock <= 0).length;
  vybrane = vybrane.filter(p => p.stock == null || p.stock > 0);
  if (vyprodane) poznamky.push(`${vyprodane} vybraných produktů není skladem — do plánu nejdou.`);
  const vykon = new Map(data.produkty.map(p => [p.code, p]));
  const hist = vybrane.reduce((a, p) => {
    const v = vykon.get(p.code);
    if (v) { a.cost += v.cost; a.value += v.value; a.orders += v.conversions; }
    return a;
  }, { cost: 0, value: 0, orders: 0 });

  /* Kampaně */
  const pouzite = new Set<string>();
  const kampane: AdsPlanCampaign[] = (Array.isArray(i.kampane) ? i.kampane : []).slice(0, 12).map((k: any, n: number) => {
    const klic = `${String(k?.system ?? '').toLowerCase()}-${String(k?.typ ?? '').toLowerCase()}`;
    const typ = TYPY[klic] ?? TYPY[String(k?.typ ?? '').toLowerCase()] ?? null;
    const system: AdsSystem = typ?.system ?? (['google', 'sklik', 'meta'].includes(k?.system) ? k.system : 'google');
    const type: AdsPlanCampaignType = typ?.type ?? 'search';
    let note = '';
    let supported = !!typ;
    if (!typ) note = `Typ „${k?.typ ?? '?'}" aplikace zakládat neumí — Nákupy, Vyhledávání (Google, Sklik) a prodejní kampaně Mety ano.`;
    const budgetDay = Math.max(MIN_ROZPOCET[system] ?? 20, Math.round(Number(k?.rozpocet_den) || 0));
    if ((Number(k?.rozpocet_den) || 0) < (MIN_ROZPOCET[system] ?? 20)) poznamky.push(`${k?.nazev ?? 'Kampaň'}: rozpočet zvednut na minimum ${MIN_ROZPOCET[system]} Kč/den.`);
    const nadpisy = (Array.isArray(k?.nadpisy) ? k.nadpisy : []).map((t: unknown) => zkrat(String(t), 30)).filter((t: string) => t.length >= 3);
    const popisky = (Array.isArray(k?.popisky) ? k.popisky : []).map((t: unknown) => zkrat(String(t), 90)).filter((t: string) => t.length >= 10);
    const slova = (Array.isArray(k?.klicova_slova) ? k.klicova_slova : []).slice(0, 60).map((w: any) => {
      const text = String(typeof w === 'string' ? w : w?.text ?? '').toLowerCase().replace(/[^\p{L}\p{N} ]+/gu, ' ').replace(/\s+/g, ' ').trim().slice(0, 80);
      const m = String(typeof w === 'string' ? 'PHRASE' : w?.shoda ?? w?.match ?? 'PHRASE').toUpperCase();
      return { text, match: (m === 'EXACT' || m === 'BROAD' ? m : 'PHRASE') as 'EXACT' | 'PHRASE' | 'BROAD' };
    }).filter((w: { text: string }) => w.text.length >= 2);
    if (supported && (type === 'search' || type === 'sklik-search')) {
      const minNadpisu = type === 'search' ? 3 : 2;
      if (nadpisy.length < minNadpisu || popisky.length < (type === 'search' ? 2 : 1) || !slova.length) {
        supported = false;
        note = `Vyhledávání potřebuje aspoň ${minNadpisu} nadpisy (do 30 znaků), ${type === 'search' ? 2 : 1} popisky (do 90) a klíčová slova.`;
      }
    }
    const nazevK = zkrat(String(k?.nazev ?? `${nazev} – ${system}`), 100);
    let jmeno = `${nazevK}`;
    for (let x = 2; pouzite.has(`${system}|${jmeno}`); x++) jmeno = `${nazevK} ${x}`;
    pouzite.add(`${system}|${jmeno}`);
    return {
      key: `k${n + 1}`, system, type, name: jmeno, market: ['cz', 'sk', 'en'].includes(k?.trh) ? k.trh : trh,
      budgetDay, troas: Math.max(0, Math.min(30, Number(k?.troas) || 0)),
      role: String(k?.role ?? '').slice(0, 60), why: String(k?.proc ?? '').slice(0, 400),
      keywords: slova.slice(0, 50), negatives: (Array.isArray(k?.vylucujici) ? k.vylucujici : []).map((t: unknown) => String(t).trim().toLowerCase().slice(0, 80)).filter(Boolean).slice(0, 50),
      headlines: nadpisy.slice(0, 15), descriptions: popisky.slice(0, 4),
      finalUrl: /^https:\/\//.test(String(k?.url ?? '')) ? String(k.url) : 'https://www.quentino.cz/',
      primaryText: String(k?.text ?? '').trim().slice(0, 500), audience: String(k?.publikum ?? ''),
      supported, note, status: 'planned', externalId: '', extra: {}, error: ''
    };
  });

  /* Co jde opravdu založit podle připojených systémů */
  for (const k of kampane) {
    if (!k.supported) continue;
    if (k.system === 'google' && !activeAccounts(cfg).some(a => a.market === k.market)) {
      k.supported = false; k.note = `Pro trh ${k.market.toUpperCase()} není zapnutý účet Google Ads.`;
    } else if (k.system === 'google' && k.type === 'shopping' && !cfg.google.merchantId) {
      k.supported = false; k.note = 'Chybí ID Merchant Center (Reklamy → Nastavení → Google → Pokročilé).';
    } else if (k.system === 'sklik' && !cfg.sklik.enabled) {
      k.supported = false; k.note = 'Sklik není připojený (Reklamy → Nastavení).';
    } else if (k.system === 'meta' && !(cfg.meta.enabled && cfg.meta.accountId)) {
      k.supported = false; k.note = 'Meta není připojená (Reklamy → Nastavení).';
    } else if (k.system === 'meta' && vybrane.filter(p => p.image && p.url).length < 2) {
      k.supported = false; k.note = 'Na reklamu Mety jsou potřeba aspoň 2 produkty s fotkou a adresou.';
    }
  }

  /* Publika */
  const publika: AdsPlanAudience[] = (Array.isArray(i.publika) ? i.publika : []).slice(0, 10).map((a: any, n: number) => {
    const system = (['ga4', 'meta', 'sklik'].includes(a?.system) ? a.system : 'ga4') as 'ga4' | 'meta' | 'sklik';
    const kind = (['cart', 'viewers', 'visitors', 'buyers', 'lookalike'].includes(a?.druh) ? a.druh : 'cart') as AdsAudienceKind;
    const def = aud.STANDARD.find(d => d.kind === kind)!;
    const days = kind === 'lookalike' ? 0 : Math.max(1, Math.min(system === 'meta' ? 180 : 540, Math.round(Number(a?.dny) || def.days)));
    const umi = aud.UMI[system].includes(kind);
    const zive = system === 'ga4' ? data.zivych.ga4 : system === 'meta' ? data.zivych.meta : data.zivych.sklik;
    return {
      key: String(a?.klic ?? `p${n + 1}`), system, kind, name: aud.jmeno({ name: def.name, days }), days,
      why: String(a?.proc ?? def.why).slice(0, 300),
      supported: umi && zive, note: !umi ? 'Tenhle systém takové publikum neumí.' : !zive ? 'Systém není připojený.' : '',
      status: 'planned', externalId: '', error: ''
    };
  });

  /* Kontrolní odhad z dat: ROAS vybraných produktů (nebo účtu) × rozpočet */
  const naklady = kampane.filter(k => k.supported).reduce((a, k) => a + k.budgetDay * dnu, 0);
  const roas = hist.cost >= 500 && hist.value > 0 ? hist.value / hist.cost : data.roasUctu;
  const obrat = roas ? naklady * roas : 0;
  const odhadPoradce = i.odhad && typeof i.odhad === 'object' ? i.odhad : null;
  const forecast = {
    cost: Math.round(naklady),
    revenue: Math.round(Number(odhadPoradce?.obrat) || obrat),
    profit: Math.round(Number(odhadPoradce?.zisk) || (obrat * data.marze - naklady)),
    orders: Math.round(Number(odhadPoradce?.objednavky) || (data.objednavka ? obrat / data.objednavka : 0)),
    basis: roas
      ? `Kontrola z dat: ROAS ${hist.cost >= 500 ? 'vybraných produktů' : 'účtu'} ${roas.toFixed(1)}× (posledních 90 dní) × náklady ${kc(naklady)} → obrat ~${kc(obrat)}, zisk po reklamě ~${kc(obrat * data.marze - naklady)}.`
      : 'Na kontrolní odhad zatím nejsou data z reklam.'
  };

  /* Měsíční strop */
  const strop = cfg.guards.monthlyBudget;
  const naDen = kampane.filter(k => k.supported).reduce((a, k) => a + k.budgetDay, 0);
  const rizika = (Array.isArray(i.rizika) ? i.rizika : []).map((t: unknown) => String(t).slice(0, 240)).filter(Boolean).slice(0, 6);
  if (strop > 0 && naDen * 30 > strop) {
    rizika.push(`Plán sám utratí ~${kc(naDen * 30)} za 30 dní — víc než měsíční strop ${kc(strop)} v pojistkách.`);
  }

  const plan: AdsCampaignPlan = {
    id: `plan-${crypto.randomUUID()}`, chatId, createdAt: new Date().toISOString(), updatedAt: '',
    status: 'draft', name: nazev, brief: String(brief || i.zadani || '').slice(0, 1000),
    summary: String(i.shrnuti ?? '').slice(0, 800), start, end, market: trh,
    products: {
      label: stitek(/\b20\d\d\b/.test(nazev) ? nazev : `${nazev}-${start.slice(0, 4)}`),
      codes: vybrane.map(p => p.code).slice(0, 2000),
      categories: kategorie,
      count: vybrane.length,
      sample: vybrane.filter(p => p.image).sort((a, b) => (vykon.get(b.code)?.value ?? 0) - (vykon.get(a.code)?.value ?? 0))
        .slice(0, 10).map(p => ({ code: p.code, title: p.title, image: p.image })),
      history: { cost: Math.round(hist.cost), value: Math.round(hist.value), roas: hist.cost > 0 ? Math.round((hist.value / hist.cost) * 10) / 10 : null, orders: Math.round(hist.orders) }
    },
    campaigns: kampane,
    audiences: publika,
    changes: (Array.isArray(i.upravy) ? i.upravy : []).slice(0, 8).map((u: any) => ({
      from: String(u?.puvodne ?? '').slice(0, 200), to: String(u?.navrh ?? '').slice(0, 200), why: String(u?.proc ?? '').slice(0, 400)
    })).filter((u: { to: string }) => u.to),
    risks: rizika,
    forecast,
    autoStart: i.automaticky_spustit !== false,
    steps: []
  };
  if (!vybrane.length) poznamky.push('Výběr produktů je prázdný — upřesni kódy nebo kategorie.');
  for (const k of kampane.filter(x => !x.supported)) poznamky.push(`${k.name}: ${k.note}`);
  return { plan, poznamky };
}

/* ---------- příprava v účtech ---------- */

/** Kódy produktů ve štítku plánů, které právě platí (pro doplňkový feed) */
export function stitkyProduktu(dnes = den()): Map<string, string> {
  const out = new Map<string, string>();
  for (const p of vsechny().sort((a, b) => (a.createdAt < b.createdAt ? -1 : 1))) {
    if (!['preparing', 'ready', 'running', 'partial'].includes(p.status) || p.end < dnes) continue;
    for (const code of p.products.codes) out.set(code, p.products.label);
  }
  return out;
}

export interface Akce {
  /** Vystavit doplňkový feed (štítky plánů) */
  vystavFeed: () => Promise<unknown>;
  /** Kurz měny účtu (Kč za jednotku) */
  kurz: (system: AdsSystem, ucet: string) => number;
  /** Produkty s obrázkem a adresou pro reklamu Mety */
  produktyProMetu: (codes: string[]) => { title: string; url: string; image: string; price: number | null }[];
}

const krok = (plan: AdsCampaignPlan, title: string, ok: boolean, detail = '') => {
  plan.steps.push({ at: new Date().toISOString(), title, ok, detail: detail.slice(0, 400) });
};

async function zalozGoogle(cfg: AdsConfig, plan: AdsCampaignPlan, k: AdsPlanCampaign, akce: Akce): Promise<void> {
  const ucet = activeAccounts(cfg).find(a => a.market === k.market);
  if (!ucet) throw new Error(`Pro trh ${k.market} není zapnutý účet Google Ads.`);
  const existujici = await google.campaignNamed(cfg, ucet.id, k.name);
  if (existujici) { k.externalId = existujici; k.extra.account = ucet.id; return; }
  const rate = akce.kurz('google', ucet.id);
  let ops: any[];
  if (k.type === 'shopping') {
    ops = google.shoppingCampaignOps(ucet.id, {
      kind: 'campaign-create', account: ucet.id, market: k.market, name: k.name, budget: k.budgetDay, troas: k.troas || 4,
      segment: plan.products.label, labelIndex: 'INDEX3', merchantId: cfg.google.merchantId,
      feedLabel: cfg.google.feedLabels[k.market] ?? '', geo: google.GEO_OF_MARKET[k.market] ?? []
    }, rate);
  } else {
    ops = google.searchCampaignOps(ucet.id, {
      name: k.name, budget: k.budgetDay, troas: k.troas, geo: google.GEO_OF_MARKET[k.market] ?? [],
      language: google.LANGUAGE_OF_MARKET[k.market] ?? 0, keywords: k.keywords, negatives: k.negatives,
      headlines: k.headlines, descriptions: k.descriptions, finalUrl: k.finalUrl
    }, rate);
  }
  await google.mutateAll(cfg, ucet.id, ops, true);
  const res = await google.mutateAll(cfg, ucet.id, ops, false);
  const posledni = (n: string | undefined) => String(n ?? '').split('/').pop() ?? '';
  k.externalId = posledni(res.find(r => r.campaignResult)?.campaignResult?.resourceName);
  k.extra = { account: ucet.id, budgetId: posledni(res.find(r => r.campaignBudgetResult)?.campaignBudgetResult?.resourceName) };
}

/** Sklik: kampaň ve vyhledávání (pozastavená, s koncem), sestava, slova, textová reklama. */
export function sklikZadani(k: AdsPlanCampaign, start: string, end: string) {
  return {
    kampan: {
      name: k.name, dayBudget: Math.round(k.budgetDay) * 100, type: 'fulltext', status: 'suspend',
      startDate: start, endDate: end,
      ...(k.negatives.length ? { negativeKeywords: k.negatives.map(name => ({ name, matchType: 'negativePhrase' })) } : {})
    },
    sestava: { name: `${k.name} – sestava`, cpc: 800, status: 'active' },
    slova: k.keywords.map(w => ({ name: w.text, matchType: w.match === 'EXACT' ? 'exact' : w.match === 'BROAD' ? 'broad' : 'phrase' })),
    reklama: {
      adType: 'eta', headline1: k.headlines[0], headline2: k.headlines[1] ?? k.headlines[0],
      ...(k.headlines[2] ? { headline3: k.headlines[2] } : {}),
      description: k.descriptions[0], ...(k.descriptions[1] ? { description2: k.descriptions[1] } : {}),
      finalUrl: k.finalUrl, status: 'active'
    }
  };
}

async function zalozSklik(cfg: AdsConfig, plan: AdsCampaignPlan, k: AdsPlanCampaign): Promise<void> {
  const z = sklikZadani(k, plan.start, plan.end);
  const u = await sklik.user(cfg.sklik.userId);
  const c = await sklik.call('campaigns.create', [u, [z.kampan]]);
  const campaignId = Number(c?.campaignIds?.[0]);
  if (!campaignId) throw new Error('Sklik nevrátil číslo nové kampaně.');
  k.externalId = String(campaignId);
  const g = await sklik.call('groups.create', [u, [{ ...z.sestava, campaignId }]]);
  const groupId = Number(g?.groupIds?.[0]);
  if (!groupId) throw new Error('Sklik nevrátil číslo sestavy.');
  k.extra = { groupId: String(groupId) };
  await sklik.call('keywords.create', [u, z.slova.map(w => ({ ...w, groupId }))]);
  await sklik.call('ads.create', [u, [{ ...z.reklama, groupId }]]);
}

/** Meta: kampaň (pozastavená, rozpočet na kampani), sada reklam s koncem, karusel vybraných produktů. */
export function metaZadani(cfg: AdsConfig, plan: AdsCampaignPlan, k: AdsPlanCampaign, pixelId: string, pageId: string,
  produkty: { title: string; url: string; image: string }[], publika: { include: string[]; exclude: string[] }, kurz: number) {
  const country = k.market === 'sk' ? 'SK' : 'CZ';
  const targeting: any = { geo_locations: { countries: [country] }, age_min: 18 };
  if (publika.include.length) targeting.custom_audiences = publika.include.map(id => ({ id }));
  if (publika.exclude.length) targeting.excluded_custom_audiences = publika.exclude.map(id => ({ id }));
  targeting.targeting_automation = { advantage_audience: publika.include.length ? 0 : 1 };
  const minor = (kcDen: number) => String(Math.max(100, Math.round((kcDen / (kurz || 1)) * 100)));
  return {
    kampan: {
      name: k.name, objective: 'OUTCOME_SALES', status: 'PAUSED', special_ad_categories: '[]',
      buying_type: 'AUCTION', daily_budget: minor(k.budgetDay), bid_strategy: 'LOWEST_COST_WITHOUT_CAP'
    },
    sada: {
      name: `${k.name} – publikum`, status: 'ACTIVE', billing_event: 'IMPRESSIONS', optimization_goal: 'OFFSITE_CONVERSIONS',
      promoted_object: JSON.stringify({ pixel_id: pixelId, custom_event_type: 'PURCHASE' }),
      targeting: JSON.stringify(targeting),
      start_time: `${plan.start}T00:00:00+0100`, end_time: `${plan.end}T23:59:00+0100`
    },
    kreativa: {
      name: `${k.name} – karusel`,
      object_story_spec: JSON.stringify({
        page_id: pageId,
        link_data: {
          link: k.finalUrl, message: k.primaryText || plan.summary.slice(0, 200) || plan.name,
          child_attachments: produkty.slice(0, 10).map(p => ({ link: p.url, picture: p.image, name: zkrat(p.title, 40) })),
          multi_share_optimized: true, multi_share_end_card: false, call_to_action: { type: 'SHOP_NOW' }
        }
      })
    },
    reklama: { name: `${k.name} – reklama`, status: 'ACTIVE' }
  };
}

async function zalozMeta(cfg: AdsConfig, plan: AdsCampaignPlan, k: AdsPlanCampaign, akce: Akce): Promise<void> {
  const { pixelId, pageId } = await aud.metaPixelAStranka(cfg);
  if (!pixelId) throw new Error('Meta: v účtu není pixel (sada dat) — nákupní kampaň bez něj nejde.');
  if (!pageId) throw new Error('Meta: k účtu není přiřazená facebooková stránka — přidej ji systémovému uživateli v Business Manageru.');
  const produkty = akce.produktyProMetu(plan.products.codes).slice(0, 10);
  if (produkty.length < 2) throw new Error('Meta: na karusel jsou potřeba aspoň 2 produkty s fotkou a adresou.');
  const ref = plan.audiences.find(a => a.key === k.audience && a.system === 'meta' && a.externalId);
  const kupujici = plan.audiences.find(a => a.system === 'meta' && a.kind === 'buyers' && a.externalId);
  const publika = {
    include: ref ? [ref.externalId] : [],
    exclude: k.type === 'meta-sales' && kupujici && !ref ? [kupujici.externalId] : []
  };
  const z = metaZadani(cfg, plan, k, pixelId, pageId, produkty, publika, akce.kurz('meta', 'meta'));
  const c = await meta.graph(`${cfg.meta.accountId}/campaigns`, z.kampan, 'POST');
  k.externalId = String(c?.id ?? '');
  if (!k.externalId) throw new Error('Meta nevrátila číslo kampaně.');
  const s = await meta.graph(`${cfg.meta.accountId}/adsets`, { ...z.sada, campaign_id: k.externalId }, 'POST');
  const cr = await meta.graph(`${cfg.meta.accountId}/adcreatives`, z.kreativa, 'POST');
  const ad = await meta.graph(`${cfg.meta.accountId}/ads`, { ...z.reklama, adset_id: String(s?.id ?? ''), creative: JSON.stringify({ creative_id: String(cr?.id ?? '') }) }, 'POST');
  k.extra = { adsetId: String(s?.id ?? ''), creativeId: String(cr?.id ?? ''), adId: String(ad?.id ?? '') };
}

/**
 * Připraví schválený plán: štítek do feedu, publika, kampaně (pozastavené).
 * Každý krok se zapíše; chyba jedné kampaně nezastaví ostatní.
 */
export async function priprav(cfg: AdsConfig, id: string, akce: Akce, emit: (p: AdsCampaignPlan) => void = () => {}): Promise<AdsCampaignPlan> {
  const plan = nacti(id);
  if (!plan) throw new Error('Plán se nenašel.');
  if (!['draft', 'failed', 'partial'].includes(plan.status)) throw new Error('Plán už je připravený nebo zrušený.');
  plan.status = 'preparing';
  uloz(plan); emit(plan);

  try { await akce.vystavFeed(); krok(plan, `Štítek „${plan.products.label}" u ${plan.products.count} produktů ve feedu`, true); } catch (e: any) {
    krok(plan, 'Štítek produktů ve feedu', false, `${String(e?.message ?? e)} — Nákupy uvidí produkty až po vystavení feedu.`);
  }
  uloz(plan); emit(plan);

  for (const a of plan.audiences) {
    if (!a.supported || a.status === 'ready') continue;
    try {
      a.externalId = await aud.zajisti(cfg, a.system, a.kind, a.days);
      a.status = 'ready'; a.error = '';
      krok(plan, `Publikum ${a.name} (${a.system === 'ga4' ? 'Google Analytics → Google Ads' : a.system === 'meta' ? 'Meta' : 'Sklik'})`, true);
    } catch (e: any) {
      a.status = 'failed'; a.error = String(e?.message ?? e);
      krok(plan, `Publikum ${a.name}`, false, a.error);
    }
    uloz(plan); emit(plan);
  }

  for (const k of plan.campaigns) {
    if (!k.supported || k.status === 'ready' || k.status === 'skipped') continue;
    try {
      if (k.system === 'google') await zalozGoogle(cfg, plan, k, akce);
      else if (k.system === 'sklik') await zalozSklik(cfg, plan, k);
      else await zalozMeta(cfg, plan, k, akce);
      k.status = 'ready'; k.error = '';
      krok(plan, `Kampaň ${k.name} připravena (pozastavená)`, true);
    } catch (e: any) {
      k.status = 'failed'; k.error = String(e?.message ?? e);
      krok(plan, `Kampaň ${k.name}`, false, k.error);
    }
    uloz(plan); emit(plan);
  }

  const kampane = plan.campaigns.filter(k => k.supported && k.status !== 'skipped');
  const hotove = kampane.filter(k => k.status === 'ready');
  const publikaChyba = plan.audiences.some(a => a.status === 'failed');
  plan.status = !kampane.length ? (publikaChyba ? 'partial' : 'done')
    : !hotove.length ? 'failed' : hotove.length < kampane.length || publikaChyba ? 'partial' : 'ready';
  uloz(plan); emit(plan);
  return plan;
}

/* ---------- start, konec, zrušení ---------- */

async function nastavStav(cfg: AdsConfig, k: AdsPlanCampaign, to: 'ENABLED' | 'PAUSED'): Promise<void> {
  if (!k.externalId) return;
  if (k.system === 'google') {
    const ucet = k.extra.account || activeAccounts(cfg).find(a => a.market === k.market)?.id || '';
    const m = google.buildMutation(ucet, { kind: 'status', campaignId: k.externalId, from: to === 'ENABLED' ? 'PAUSED' : 'ENABLED', to, account: ucet });
    if (m) await google.mutate(cfg, m.service, [m.operation], false, ucet);
  } else if (k.system === 'sklik') {
    await sklik.sklikSetStatus(k.externalId, to, cfg.sklik.userId);
  } else {
    await meta.metaSetStatus(k.externalId, to);
  }
}

/**
 * Den startu a konce. Volá se z nočního běhu každých deset minut; dělá
 * něco jen tehdy, když je co. Vrací počet změněných plánů.
 */
export async function tik(cfg: AdsConfig, akce: Pick<Akce, 'vystavFeed'>, dnes = den()): Promise<number> {
  let zmen = 0;
  for (const plan of vsechny()) {
    const spustit = plan.autoStart && ['ready', 'partial'].includes(plan.status) && plan.start <= dnes && plan.end >= dnes;
    const skoncit = ['ready', 'partial', 'running'].includes(plan.status) && plan.end < dnes;
    if (!spustit && !skoncit) continue;
    for (const k of plan.campaigns.filter(x => x.externalId && (spustit ? x.status === 'ready' : x.status === 'ready' || x.status === 'running'))) {
      try {
        await nastavStav(cfg, k, spustit ? 'ENABLED' : 'PAUSED');
        k.status = spustit ? 'running' : 'ended';
        krok(plan, `${spustit ? 'Zapnuto' : 'Vypnuto po konci'}: ${k.name}`, true);
      } catch (e: any) {
        k.error = String(e?.message ?? e);
        krok(plan, `${spustit ? 'Zapnutí' : 'Vypnutí'} ${k.name}`, false, k.error);
      }
    }
    plan.status = spustit ? 'running' : 'done';
    uloz(plan);
    zmen += 1;
    if (skoncit) { try { await akce.vystavFeed(); } catch { /* feed příště */ } }
  }
  return zmen;
}

/** Zrušit plán: připravené a běžící kampaně pozastavit, štítek z feedu pryč. */
export async function zrus(cfg: AdsConfig, id: string, akce: Pick<Akce, 'vystavFeed'>): Promise<AdsCampaignPlan> {
  const plan = nacti(id);
  if (!plan) throw new Error('Plán se nenašel.');
  if (plan.status === 'draft') { plan.status = 'dismissed'; return uloz(plan); }
  for (const k of plan.campaigns.filter(x => x.externalId && (x.status === 'ready' || x.status === 'running'))) {
    try { await nastavStav(cfg, k, 'PAUSED'); k.status = 'ended'; krok(plan, `Pozastaveno: ${k.name}`, true); } catch (e: any) {
      k.error = String(e?.message ?? e); krok(plan, `Pozastavení ${k.name}`, false, k.error);
    }
  }
  plan.status = 'cancelled';
  uloz(plan);
  try { await akce.vystavFeed(); } catch { /* feed příště */ }
  return plan;
}

/** Úprava návrhu před schválením: rozpočet kampaně, vynechat kampaň/publikum, termín, automatický start. */
export function uprav(id: string, patch: {
  start?: string; end?: string; autoStart?: boolean;
  campaigns?: { key: string; budgetDay?: number; skip?: boolean }[];
  audiences?: { key: string; skip?: boolean }[];
}): AdsCampaignPlan {
  const plan = nacti(id);
  if (!plan) throw new Error('Plán se nenašel.');
  if (plan.status !== 'draft') throw new Error('Upravit jde jen plán, který ještě není schválený.');
  if (patch.start && platneDatum(patch.start) && patch.start >= den()) plan.start = patch.start;
  if (patch.end && platneDatum(patch.end) && patch.end >= plan.start) plan.end = patch.end;
  if (typeof patch.autoStart === 'boolean') plan.autoStart = patch.autoStart;
  for (const c of patch.campaigns ?? []) {
    const k = plan.campaigns.find(x => x.key === c.key);
    if (!k) continue;
    if (typeof c.budgetDay === 'number' && Number.isFinite(c.budgetDay)) k.budgetDay = Math.max(MIN_ROZPOCET[k.system] ?? 20, Math.round(c.budgetDay));
    if (typeof c.skip === 'boolean') k.status = c.skip ? 'skipped' : 'planned';
  }
  for (const a of patch.audiences ?? []) {
    const x = plan.audiences.find(y => y.key === a.key);
    if (x && typeof a.skip === 'boolean') x.status = a.skip ? 'skipped' : 'planned';
  }
  const dnu = dnuMezi(plan.start, plan.end);
  const pred = plan.forecast.cost;
  plan.forecast.cost = Math.round(plan.campaigns.filter(k => k.supported && k.status !== 'skipped').reduce((a, k) => a + k.budgetDay * dnu, 0));
  /* Obrat a objednávky s rozpočtem úměrně; zisk = marže z obratu − náklady (marže z původního odhadu) */
  if (pred > 0 && plan.forecast.cost !== pred) {
    const pomer = plan.forecast.cost / pred;
    const marze = plan.forecast.revenue > 0 ? (plan.forecast.profit + pred) / plan.forecast.revenue : 0;
    plan.forecast.revenue = Math.round(plan.forecast.revenue * pomer);
    plan.forecast.orders = Math.round(plan.forecast.orders * pomer);
    plan.forecast.profit = Math.round(plan.forecast.revenue * marze - plan.forecast.cost);
  }
  return uloz(plan);
}

export const __test = { katalog };
