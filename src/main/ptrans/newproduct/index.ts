import { BrowserWindow } from 'electron';
import fs from 'fs';
import path from 'path';
import os from 'os';
import { getDb, getSetting, setSetting } from '../../db';
import { fillFileInput, openUrl } from '../../formfile';
import { keepSignedIn, signIn, signInNote } from '../../portallogin';
import { getUpgatesConfig } from '../../upgates';
import { getPtransSettings, targetLangs, ingestFile, fieldValue, saveTranslation } from '../store';
import { fillSourceOne, SOURCE_FIELDS } from '../source';
import { applyAttributes } from '../google';
import { translateOne } from '../translate';
import { buildExport } from '../exportxml';
import { paramKey } from '../xml';
import { categoryTree, refreshCategories, CategoryTree } from '../categories';
import { DraftProduct, DraftGap, draftGaps, listDrafts, getDraft,
  newDraft, saveDraft, deleteDraft, emptyTexts, otisk } from './draft';
import { loadTemplate, findSpecifics, codeTaken, Specific } from './template';
import { rewriteSelection, proposeByTitle, TextChange } from './rewrite';
import { buildProductXml } from './build';
import { swapLinks } from './links';
import { eurRate, EurRate } from './rate';
import { runGuide, FILE_TAKEN, watchImportSettings } from './guide';
import { learnParams, paramNames, paramValues, lookupParam, resolveParams, suggestParams,
  ParamEntry, ParamProposal } from './params';

/**
 * Nový produkt — od prázdného formuláře po XML pro import.
 *
 * Postup má čtyři kroky a každý se dá zopakovat zvlášť:
 *
 *  1. **vyplnění** češtiny (rozdělaný produkt žije v `ptrans_drafts`),
 *  2. **uložení do katalogu** — z rozdělaného produktu se poskládá blok XML
 *     ve tvaru feedu a vloží se do `ptrans_products` jako produkt s původem
 *     „file"; od té chvíle na něj platí všechno ostatní, co aplikace umí,
 *  3. **doplnění** SEO, textů pro Google a překladů do SK a EN — přesně
 *     stejnou cestou jako u produktů z feedu, ne zvláštní větví,
 *  4. **export** a vložení do importu v administraci.
 *
 * Ten druhý krok je jádro celého návrhu. Kdyby si nový produkt vedl vlastní
 * překlady, byla by v aplikaci druhá sada pravidel pro totéž — a rozešla by
 * se s tou první při první opravě.
 */

function emit(payload: unknown) {
  for (const w of BrowserWindow.getAllWindows()) w.webContents.send('ptrans:changed', payload);
}

function langsOf(): string[] {
  const s = getPtransSettings();
  return [s.sourceLang, ...targetLangs(s)];
}

export interface NewProductState {
  drafts: (DraftProduct & { gaps: DraftGap[] })[];
  langs: string[];
  sourceLang: string;
  categories: CategoryTree | null;
  /** Měna, ve které e-shop v daném jazyce prodává — čte se z feedu */
  currencies: Record<string, string>;
}

/**
 * Měny podle jazyka.
 *
 * Nedá se hádat. Česky se prodává v korunách, slovensky v eurech — ale
 * anglicky to může být euro stejně jako libra, a napsat cenu v jiné měně,
 * než e-shop čeká, znamená prodávat pětadvacetkrát levněji. Bere se proto
 * z feedu: co je u produktů, to platí.
 */
export function feedCurrencies(): Record<string, string> {
  const rows = getDb().prepare(
    'SELECT raw_xml FROM ptrans_products LIMIT 40'
  ).all() as { raw_xml: string }[];
  const out: Record<string, string> = {};
  for (const row of rows) {
    const re = /<PRICE language="([^"]+)"[^>]*>([\s\S]*?)<\/PRICE>/g;
    let m: RegExpExecArray | null;
    while ((m = re.exec(row.raw_xml))) {
      const currency = /<CURRENCY>([\s\S]*?)<\/CURRENCY>/.exec(m[2])?.[1]?.trim();
      if (currency && !out[m[1]]) out[m[1]] = currency;
    }
  }
  return out;
}

export function newProductState(): NewProductState {
  const langs = langsOf();
  const s = getPtransSettings();
  let categories: CategoryTree | null = null;
  // Strom se sem bere z uložené kopie; stahovat ho při každém otevření okna
  // by znamenalo čekat na síť kvůli něčemu, co se mění párkrát do roka
  try { categories = require('../categories').storedTree(s.sourceLang); } catch { categories = null; }
  return {
    drafts: listDrafts().map(one => ({ ...one, gaps: [...draftGaps(one, langs), ...kontroly(one)], naEshopu: naEshopu(one.code) })),
    langs,
    sourceLang: s.sourceLang,
    categories,
    currencies: feedCurrencies()
  };
}

/**
 * Číselník parametrů.
 *
 * Skládá se z feedu, takže hned po stažení katalogu je čerstvý. Znovu se dá
 * načíst ručně — třeba když se parametr v e-shopu právě přejmenoval.
 */
export function paramDictionary(name?: string): { names: ParamEntry[]; values: ParamEntry[] } {
  return { names: paramNames(), values: paramValues(name ?? '') };
}

export function relearnParams(): { names: number; values: number } {
  return learnParams(getPtransSettings().sourceLang);
}

/** Kurz koruny k euru z ČNB — pro přibližnou cenu u nového produktu. */
export async function rateEur(force = false): Promise<EurRate | null> {
  return eurRate(force);
}

export function checkParam(name: string, value: string) {
  return lookupParam(name, value);
}

/** Návrh parametrů z popisu — vrací se k potvrzení, nezapisuje se. */
export async function proposeParams(id: string, signal?: AbortSignal): Promise<ParamProposal[]> {
  const draft = getDraft(id);
  if (!draft) throw new Error('Rozdělaný produkt už neexistuje.');
  const texts = draft.langs[getPtransSettings().sourceLang] ?? emptyTexts();
  return suggestParams({
    title: texts.title,
    text: `${plainText(texts.short)}\n${plainText(texts.long)}`,
    existing: draft.params,
    signal
  });
}

/** Holý text z HTML — model nemá co dělat se značkami. */
function plainText(html: string): string {
  return (html ?? '').replace(/<[^>]*>/g, ' ').replace(/&nbsp;/g, ' ').replace(/\s+/g, ' ').trim();
}

export async function loadCategories(refresh = false): Promise<CategoryTree> {
  const lang = getPtransSettings().sourceLang;
  return refresh ? await refreshCategories(lang) : await categoryTree(lang);
}

export function createDraft(): DraftProduct {
  const draft = newDraft();
  /*
   * Značka se předvyplní tou, kterou má většina produktů ve feedu. U e-shopu
   * s vlastní značkou je to pokaždé totéž políčko — a prázdné se zapomínalo.
   */
  const brand = (getDb().prepare(
    `SELECT manufacturer FROM ptrans_products WHERE manufacturer != ''
     GROUP BY manufacturer ORDER BY COUNT(*) DESC LIMIT 1`
  ).get() as { manufacturer: string } | undefined)?.manufacturer ?? '';
  const next = brand ? saveDraft(draft.id, { manufacturer: brand }) : draft;
  emit({});
  return next;
}

export function updateDraft(id: string, patch: Partial<DraftProduct>):
  DraftProduct & { gaps: DraftGap[] } {
  /*
   * Ručně opravený překlad je zkontrolovaný: otisk se posune na dnešní
   * češtinu, jinak by pole svítilo jako zastaralé i po opravě.
   */
  if (patch.langs) {
    const current = getDraft(id);
    const src = getPtransSettings().sourceLang;
    if (current) {
      const zdroj = { ...(current.zdroj ?? {}) };
      for (const [lang, texts] of Object.entries(patch.langs)) {
        if (lang === src) continue;
        const z = { ...(zdroj[lang] ?? {}) };
        for (const field of Object.keys(texts ?? {})) z[field] = otisk((current.langs[src] as any)?.[field] ?? '');
        zdroj[lang] = z;
      }
      patch = { ...patch, zdroj };
    }
  }
  const next = saveDraft(id, patch);
  return { ...next, gaps: [...draftGaps(next, langsOf()), ...kontroly(next)] };
}

/** Produkt je ve feedu i s ID — import proběhl a e-shop ho vydává */
export function naEshopu(code: string): boolean {
  if (!code.trim()) return false;
  try {
    const row = getDb().prepare('SELECT product_id FROM products WHERE code = ?').get(code.trim()) as any;
    return !!row?.product_id;
  } catch { return false; }
}

/** Text bez HTML, na porovnání s předlohou */
function holyText(html: string): string {
  return String(html ?? '').replace(/<[^>]+>/g, ' ').replace(/&[a-z#0-9]+;/gi, ' ').replace(/\s+/g, ' ').trim().toLowerCase();
}

/** Podíl společných slovních trojic — 1 = stejný text */
export function podobnost(a: string, b: string): number {
  const trojice = (t: string) => {
    const w = holyText(t).split(' ').filter(Boolean);
    const out = new Set<string>();
    for (let i = 0; i + 2 < w.length; i++) out.add(`${w[i]} ${w[i + 1]} ${w[i + 2]}`);
    return out;
  };
  const A = trojice(a); const B = trojice(b);
  if (A.size < 8 || B.size < 8) return 0;
  let spolu = 0;
  for (const x of A) if (B.has(x)) spolu += 1;
  return spolu / Math.min(A.size, B.size);
}

/**
 * Kontroly navíc — chyby, které se dřív poznaly až na e-shopu.
 *
 *  - text zůstal skoro stejný jako u předlohy (zapomenutý přepis),
 *  - v textu zůstalo to, co je specifické pro předlohu (barva, vzor),
 *  - fotky jsou v knihovně fotek, ale v produktu ne.
 */
export function kontroly(draft: DraftProduct): DraftGap[] {
  const out: DraftGap[] = [];
  const cz = draft.langs.cz ?? emptyTexts();
  if (draft.templateCode && cz.long.trim()) {
    const vzor = fieldValue(draft.templateCode, 'cz', 'long');
    if (vzor && podobnost(cz.long, vzor) > 0.8) {
      out.push({ key: 'template-same', label: `Dlouhý popis je skoro stejný jako u ${draft.templateCode} — přepsat?`, level: 'warn' });
    }
  }
  const zbyle = draft.specifics.filter(one => one.lang === 'cz' && one.text.trim().length > 2
    && String((cz as any)[one.field] ?? '').toLowerCase().includes(one.text.trim().toLowerCase()));
  if (zbyle.length) {
    out.push({ key: 'template-left', label: `Z předlohy zůstalo: ${[...new Set(zbyle.map(z => `„${z.text.trim()}"`))].slice(0, 3).join(', ')}`, level: 'warn' });
  }
  if (draft.code.trim() && draft.images.length === 0) {
    try {
      const knihovna = require('../../fotky');
      const web = knihovna.detail(draft.code.trim()).fotky.web.length;
      if (web) out.push({ key: 'library', label: `V knihovně fotek je ${web} ${web === 1 ? 'fotka' : web < 5 ? 'fotky' : 'fotek'} pro web — použít`, level: 'warn' });
    } catch { /* knihovna nedostupná */ }
  }
  return out;
}

/**
 * Další volný kód v řadě podle předlohy: PMKV97 → PMKV98.
 * Hledá se v katalogu i v rozpracovaných, aby dva rozdělané produkty
 * nedostaly stejný kód.
 */
export function nextCode(template: string): string {
  const m = /^(.*?)(\d+)$/.exec(String(template ?? '').trim());
  if (!m) return '';
  const [, prefix, digits] = m;
  const re = new RegExp(`^${prefix.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(\\d+)$`, 'i');
  let max = Number(digits);
  const kody = [
    ...(getDb().prepare('SELECT code FROM ptrans_products').all() as any[]).map(r => String(r.code)),
    ...listDrafts().map(d => d.code)
  ];
  try { kody.push(...(getDb().prepare('SELECT code FROM products').all() as any[]).map(r => String(r.code))); } catch { /* bez katalogu */ }
  for (const k of kody) {
    const x = re.exec(k.trim());
    if (x) max = Math.max(max, Number(x[1]));
  }
  return `${prefix}${String(max + 1).padStart(digits.length, '0')}`;
}

/**
 * Série barevných variant z jednoho rozpracovaného produktu.
 *
 * Patrik (19. 12.): „to se bude hodit". Každý řádek dá nový rozpracovaný
 * produkt: stejné kategorie, parametry, ceny a české texty, jen s vlastním
 * kódem a s nahrazeným slovem (barvou) v textech i parametrech. Překlady
 * se nekopírují — vzniknou z nové češtiny. Fotky si každý najde podle kódu
 * v knihovně.
 */
export function createSeries(id: string, rows: { code: string; z: string; na: string }[]):
  (DraftProduct & { gaps: DraftGap[] })[] {
  const base = getDraft(id);
  if (!base) throw new Error('Předloha série už neexistuje.');
  const out: (DraftProduct & { gaps: DraftGap[] })[] = [];
  const nahrad = (text: string, z: string, na: string) => {
    if (!z.trim() || !text) return text;
    const re = new RegExp(z.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'gi');
    return text.replace(re, m => (m[0] === m[0].toUpperCase() && m[0] !== m[0].toLowerCase()
      ? na.charAt(0).toUpperCase() + na.slice(1) : na));
  };
  for (const row of rows) {
    const code = row.code.trim();
    if (!code) continue;
    if (codeTaken(code).taken || listDrafts().some(d => d.code === code)) throw new Error(`Kód ${code} už je obsazený.`);
    const cz = { ...(base.langs.cz ?? emptyTexts()) } as any;
    for (const field of Object.keys(emptyTexts())) cz[field] = field === 'seo_url' ? '' : nahrad(cz[field], row.z, row.na);
    const fresh = newDraft();
    const next = saveDraft(fresh.id, {
      code, ean: '', manufacturer: base.manufacturer, templateCode: base.code || base.templateCode,
      categories: [...base.categories], mainCategory: base.mainCategory,
      images: [], params: base.params.map(p => ({ ...p, value: nahrad(p.value, row.z, row.na) })),
      langs: { cz }, google: { ...base.google }, prices: { ...base.prices }, specifics: [], zdroj: {}
    });
    out.push({ ...next, gaps: draftGaps(next, langsOf()) });
  }
  emit({});
  return out;
}

export function removeDraft(id: string): void {
  deleteDraft(id);
  emit({});
}

/**
 * Je kód volný? `draftId` je rozdělaný produkt, který se na kód ptá —
 * jeho vlastní, už uložený produkt se za kolizi nepočítá.
 */
export function checkCode(code: string, draftId = '') {
  const own = draftId ? getDraft(draftId) : null;
  return codeTaken(code, own?.state === 'exported' ? own.code : '');
}

/* ---------- předloha ---------- */

export interface TemplateResult {
  draft: DraftProduct & { gaps: DraftGap[] };
  specifics: Specific[];
  note: string;
}

/**
 * Natáhne texty z jiného produktu a nechá vyznačit, co je na něm specifické.
 *
 * Hledání specifik se dělá **hned**, ne až na vyžádání: kdo si natáhne cizí
 * popis, přečte si ho v té chvíli — a právě v té chvíli potřebuje vidět, čeho
 * se musí dotknout.
 */
export async function useTemplate(id: string, code: string, signal?: AbortSignal):
  Promise<TemplateResult> {
  const draft = getDraft(id);
  if (!draft) throw new Error('Rozdělaný produkt už neexistuje.');
  const langs = langsOf();
  const loaded = loadTemplate(code, langs);

  let specifics: Specific[] = [];
  let note = '';
  try {
    specifics = await findSpecifics(loaded.langs[getPtransSettings().sourceLang] ?? emptyTexts(),
      getPtransSettings().sourceLang, signal);
  } catch (e: any) {
    // Zvýraznění je pomoc, ne podmínka — když model neodpoví, texty se
    // natáhnou stejně a jen se to řekne
    note = `Texty se natáhly, ale zvýraznit specifika se nepovedlo: ${e.message}`;
  }

  const next = saveDraft(id, {
    templateCode: code,
    langs: loaded.langs,
    params: loaded.params,
    categories: loaded.categories,
    mainCategory: loaded.mainCategory,
    manufacturer: loaded.manufacturer,
    google: loaded.google,
    specifics
  });
  emit({});
  return { draft: { ...next, gaps: draftGaps(next, langs) }, specifics, note };
}

export async function markSpecifics(id: string, lang: string, signal?: AbortSignal):
  Promise<Specific[]> {
  const draft = getDraft(id);
  if (!draft) throw new Error('Rozdělaný produkt už neexistuje.');
  const specifics = await findSpecifics(draft.langs[lang] ?? emptyTexts(), lang, signal);
  saveDraft(id, { specifics });
  return specifics;
}

/* ---------- přepisy textu ---------- */

export async function rewritePart(options: {
  before: string; selection: string; after: string; instruction?: string;
}, signal?: AbortSignal): Promise<string> {
  return rewriteSelection({ ...options, signal });
}

export async function titleProposal(id: string, lang: string, signal?: AbortSignal):
  Promise<TextChange[]> {
  const draft = getDraft(id);
  if (!draft) throw new Error('Rozdělaný produkt už neexistuje.');
  const texts = draft.langs[lang] ?? emptyTexts();
  const oldTitle = draft.templateCode ? fieldValue(draft.templateCode, lang, 'title') : '';
  if (!oldTitle) throw new Error('Návrh podle názvu se dá udělat jen u produktu z předlohy.');
  return proposeByTitle({
    oldTitle,
    newTitle: texts.title,
    fields: [
      { field: 'short', value: texts.short },
      { field: 'long', value: texts.long }
    ],
    signal
  });
}

/* ---------- uložení do katalogu a doplnění ---------- */

/**
 * Vloží rozdělaný produkt do katalogu překladů.
 *
 * Kontrola duplicity se dělá **až tady, znovu**. V poli u kódu se hlásí hned
 * při psaní, jenže mezi napsáním a uložením se dá stáhnout feed — a kdyby se
 * kód mezitím objevil, import by předlohu potichu přepsal.
 */
export function saveToCatalog(id: string):
  { code: string; draft: DraftProduct & { gaps: DraftGap[] } } {
  const draft = getDraft(id);
  if (!draft) throw new Error('Rozdělaný produkt už neexistuje.');
  const langs = langsOf();
  const gaps = draftGaps(draft, langs);
  const blockers = gaps.filter(one => one.level === 'blocker');
  if (blockers.length) {
    throw new Error(`Ještě chybí: ${blockers.map(one => one.label).join(', ')}.`);
  }
  const clash = codeTaken(draft.code, draft.state === 'exported' ? draft.code : '');
  if (clash.taken) {
    throw new Error(`Kód ${draft.code} už v e-shopu má „${clash.title}". Import by ho přepsal — zvol jiný.`);
  }
  const s = getPtransSettings();
  /*
   * Parametry jdou do XML rovnou ve všech jazycích, pokud je číselník zná.
   * Nechat je přeložit modelem by znamenalo dostat u každého nového produktu
   * trochu jiné znění — a filtrování v kategorii se skládá podle znění, ne
   * podle významu.
   */
  const resolved = resolveParams(draft.params, langs);
  /*
   * Ceny jen v měně zdrojového jazyka — eura počítá e-shop z korun sám
   * (Patrik, 19. 12.). Ruční eurová cena z dřívějška by výpočet přebila.
   */
  const meny = feedCurrencies();
  const prices = Object.fromEntries(Object.entries(draft.prices)
    .filter(([lang]) => lang === s.sourceLang || (meny[lang] && meny[lang] === meny[s.sourceLang])));
  const xml = buildProductXml({ ...draft, prices }, {
    langs, sourceLang: s.sourceLang,
    params: resolved
  });
  ingestFile(xml);

  // Parametry se ukládají i jako pole, aby je uměl přeložit běžný překlad
  draft.params.forEach((one, index) => {
    saveTranslation(draft.code, s.sourceLang, paramKey(index, 'name'), one.name, '', true);
    saveTranslation(draft.code, s.sourceLang, paramKey(index, 'value'), one.value, '', true);
    for (const lang of langs) {
      if (lang === s.sourceLang) continue;
      const known = resolved[lang]?.[index];
      if (known?.name) saveTranslation(draft.code, lang, paramKey(index, 'name'), known.name, '', true);
      if (known?.value) saveTranslation(draft.code, lang, paramKey(index, 'value'), known.value, '', true);
    }
  });
  const next = saveDraft(id, { state: 'exported' });
  emit({});
  /*
   * Vrací se celý produkt, ne jen kód. Rozhraní si rozdělaný produkt drží
   * v místní kopii a bez téhle odpovědi by v ní zůstalo „ještě neuloženo" —
   * tlačítka na doplnění textů a na import by zůstala šedá, dokud se okno
   * nezavře a neotevře znovu.
   */
  return { code: draft.code, draft: { ...next, gaps: draftGaps(next, langs) } };
}

export interface CompleteStep {
  step: string;
  done: number;
  total: number;
}

/**
 * Doplní SEO, texty pro Google a překlady.
 *
 * Běží to po jednom a hlásí se, kde zrovna je — trvá to desítky vteřin a bez
 * hlášení to vypadá, že se aplikace zasekla.
 */
export async function completeProduct(code: string, onStep?: (s: CompleteStep) => void,
                                      signal?: AbortSignal):
  Promise<{ errors: string[]; draft: (DraftProduct & { gaps: DraftGap[] }) | null }> {
  const s = getPtransSettings();
  const targets = targetLangs(s);
  const errors: string[] = [];
  const total = SOURCE_FIELDS.length + 1 + targets.length;
  let done = 0;
  const step = (text: string) => onStep?.({ step: text, done, total });

  for (const field of SOURCE_FIELDS) {
    step(`Dopisuju ${field}`);
    const out = await fillSourceOne(code, field, signal);
    if (out.error) errors.push(out.error);
    done++;
  }
  step('Doplňuju atributy pro Google');
  applyAttributes([code], [s.sourceLang, ...targets], false);
  done++;

  for (const lang of targets) {
    step(`Překládám do ${lang.toUpperCase()}`);
    const out = await translateOne({ code, lang }, signal);
    // Hláška z překladu už kód i jazyk obsahuje — druhý prefix z ní dělal
    // „en: KR001 (en): …"
    if (out.error) errors.push(out.error);
    /*
     * Odkazy se dosazují po překladu, ne během něj. Model nechá v textu český
     * odkaz, nebo si vymění doménu po svém — obojí posílá zákazníka na cizí
     * trh. Správnou adresu zná e-shop; co se nenajde, se vypíše, ať se to dá
     * doplnit ručně.
     */
    try {
      const swap = await swapLinks(code, lang, s.sourceLang);
      for (const one of swap.unresolved) errors.push(`odkaz bez adresy: ${one}`);
    } catch (e: any) {
      errors.push(`${lang}: odkazy se nepodařilo dosadit (${e?.message ?? e})`);
    }
    done++;
  }
  step('Hotovo');
  /*
   * Dopsané texty se načtou zpátky do rozdělaného produktu.
   *
   * Doplňování zapisuje do katalogu (`ptrans_fields`), kdežto rozhraní ukazuje
   * rozdělaný produkt. Bez tohohle kroku doběhlo doplnění i překlad, ale na
   * obrazovce se nezměnilo nic — vypadalo to, že tlačítko nic nedělá.
   */
  const draft = readBack(code);
  emit({});
  return { errors, draft };
}

/** Přepíše do rozdělaného produktu to, co je po doplnění v katalogu. */
export function readBack(code: string): (DraftProduct & { gaps: DraftGap[] }) | null {
  const draft = draftByCode(code);
  if (!draft) return null;
  const langs = langsOf();
  const next: Record<string, any> = {};
  const google: Record<string, string> = { ...draft.google };
  for (const lang of langs) {
    const texts: Record<string, string> = { ...(draft.langs[lang] ?? emptyTexts()) };
    for (const field of Object.keys(emptyTexts())) {
      const value = fieldValue(code, lang, field);
      if (value) texts[field] = value;
    }
    next[lang] = texts;
  }
  for (const field of ['google_color', 'google_gender', 'google_age',
    'google_condition', 'google_bundle', 'google_identifier']) {
    const value = fieldValue(code, getPtransSettings().sourceLang, field);
    if (value) google[field] = value;
  }
  /* U každého přeloženého pole se zapamatuje, z jaké češtiny vzniklo */
  const zdroj: Record<string, Record<string, string>> = { ...(draft.zdroj ?? {}) };
  const src = next[getPtransSettings().sourceLang] ?? {};
  for (const lang of langs) {
    if (lang === getPtransSettings().sourceLang) continue;
    const z: Record<string, string> = { ...(zdroj[lang] ?? {}) };
    for (const field of Object.keys(emptyTexts())) {
      if (next[lang]?.[field] && next[lang][field] !== (draft.langs[lang] as any)?.[field]) z[field] = otisk(src[field] ?? '');
      else if (next[lang]?.[field] && !z[field]) z[field] = otisk(src[field] ?? '');
    }
    zdroj[lang] = z;
  }
  const saved = saveDraft(draft.id, { langs: next, google, zdroj });
  return { ...saved, gaps: draftGaps(saved, langs) };
}

/* ---------- export ---------- */

/**
 * XML pro import.
 *
 * Bere se `state: 'current'` a plný tvar produktu: nový produkt nemá v e-shopu
 * co doplnit, takže musí jít ven celý — na rozdíl od opravy překladu, kde se
 * schválně posílá jen to, co se změnilo.
 */
export function exportXml(code: string): { xml: string; products: number; fields: number } {
  const out = buildExport({ codes: [code], state: 'current', mode: 'full', includeSource: true });
  if (out.products === 0) throw new Error('Produkt v katalogu není — ulož ho nejdřív do katalogu.');
  return { xml: out.xml, products: out.products, fields: out.fields };
}

/** Uloží XML do dočasného souboru, aby se dal vložit do formuláře v administraci. */
export function exportToTemp(code: string): string {
  const { xml } = exportXml(code);
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'quentino-import-'));
  const file = path.join(dir, `${code.replace(/[^\w.-]/g, '_')}.xml`);
  fs.writeFileSync(file, xml, 'utf8');
  return file;
}

export function draftByCode(code: string): DraftProduct | null {
  return listDrafts().find(one => one.code === code) ?? null;
}

export { getDraft, listDrafts, draftGaps };
export type { DraftProduct, DraftGap, Specific, TextChange, ParamProposal };

/* ---------- vložení do administrace ---------- */

const IMPORT_URL_KEY = 'ptrans.importUrl';

/**
 * Adresa stránky s importem produktů.
 *
 * Napevno zapsat nejde: v adrese je číslo serveru, na kterém e-shop běží
 * (`…s19.upgates.com`), a to má každý jiné. Skládá se z adresy administrace,
 * kterou aplikace zná kvůli fakturám, a zapamatuje se ta, na které se
 * políčko na soubor opravdu našlo.
 */
/** Adresa průvodce importem musí být adresa průvodce, ne kdeco. */
function looksLikeGuide(url: string): boolean {
  return /\/setup\/export-import\//.test(url);
}

export function productImportUrl(): string {
  const saved = (getSetting(IMPORT_URL_KEY, '') ?? '').trim();
  /*
   * Zapamatovaná adresa se bere jen tehdy, když to opravdu je průvodce
   * importem. Starší verze si pamatovala adresu, na které našla políčko na
   * soubor — a to bývala i přihlašovací stránka. Podruhé se pak okno otevřelo
   * na ní, průvodce se nikdy neobjevil a vypadalo to, že vkládání nefunguje.
   */
  if (saved && looksLikeGuide(saved)) return saved;
  const home = (getSetting('invoiceAdminHome', '') ?? '').trim()
    || `${getUpgatesConfig().url.replace(/\/+$/, '')}/manager/`;
  const root = home.replace(/\/manager\/?$/, '').replace(/\/+$/, '');
  return `${root}/setup/export-import/default/guide/products/`;
}

let importWin: BrowserWindow | null = null;

/**
 * Otevře import v administraci a vloží do něj soubor s novým produktem.
 *
 * **Import se nespouští.** Založení produktu je zásah do e-shopu, který
 * aplikace nemá jak vzít zpět — stejné pravidlo jako u nahrávání fotek
 * a u podání zásilek: poslední kliknutí patří člověku.
 */
export async function openProductImport(code: string):
  Promise<{ filled: boolean; note: string; file: string }> {
  return openImportFile(exportToTemp(code), code);
}

/**
 * Otevře import v administraci a vloží do něj daný soubor.
 *
 * `code` slouží jen k odvození, jestli jde o nový produkt nebo opravu —
 * prázdný znamená „víc produktů", a to je vždycky oprava.
 */
export async function openImportFile(file: string, code = '', columns: string[] = []):
  Promise<{ filled: boolean; note: string; file: string }> {
  const win = importWin && !importWin.isDestroyed() ? importWin : new BrowserWindow({
    width: 1200, height: 860,
    title: code ? `Import produktu ${code} do e-shopu` : 'Import do e-shopu',
    webPreferences: { partition: 'persist:upgates', sandbox: true }
  });
  importWin = win;
  win.on('closed', () => { importWin = null; });

  keepSignedIn(win, 'upgates');
  await openUrl(win, productImportUrl());
  win.show();
  win.focus();
  /*
   * Přihlášení a čekání na průvodce běží **vedle sebe**.
   *
   * Dřív se čekalo, až přihlášení dopoví, a teprve pak se hledal průvodce.
   * Kdo byl přihlášený, čekal půl minuty na formulář, který se nikdy
   * neobjeví — a vypadalo to, že se aplikace zasekla. Takhle se u
   * přihlášeného jede rovnou a u nepřihlášeného se průvodce dočká hned po
   * přihlášení.
   */
  const signing = signIn(win, 'upgates');
  signing.catch(() => 'bez formuláře' as const);

  /*
   * Průvodce se proklikne sám: formát Upgates XML → jak importovat →
   * jednorázově. Poslední tlačítko „Vytvořit import" zůstává na člověku.
   *
   * Jak importovat se odvodí od toho, jestli e-shop produkt už má. Když ho
   * feed uvádí, je to oprava a musí se zvolit „aktualizovat stávající" —
   * „pouze nové položky" by soubor tiše přeskočil a vypadalo by to, že se
   * import nepovedl. Když ho feed neuvádí, platí opak: „pouze nové" nemůže
   * přepsat cizí produkt.
   */
  const known = code ? getDb().prepare(
    'SELECT origin FROM ptrans_products WHERE LOWER(code) = LOWER(?)'
  ).get(code) as { origin: string } | undefined : undefined;
  const processing = !code || known?.origin === 'feed' ? 'update' : 'insert';
  const guide = await runGuide(win, processing, 90_000);
  if (!guide?.fileStep) {
    // Až tady má smysl ptát se, jak dopadlo přihlášení: když se průvodce
    // ukázal, je zjevně v pořádku, ať vrátilo cokoli
    const login = signInNote('upgates', await signing.catch(() => 'bez formuláře' as const));
    /*
     * Průvodce se prokliknout nepodařilo (stránka se změnila, nebo se
     * nenačetla). Radši se to řekne, než aby se soubor vložil do prvního
     * políčka, které se na stránce najde — takové políčko tam bývá skryté
     * i ve chvíli, kdy je na obrazovce pořád výběr typu importu.
     */
    return {
      filled: false, file,
      note: [login, 'Průvodce importem se nepodařilo proklikat. Vyber „Upgates – XML", '
        + 'způsob importu a „Jednorázově"; políčko na soubor je pak v posledním kroku.']
        .filter(Boolean).join(' ')
    };
  }

  const out = await fillFileInput(win, file, ['#frmguideForm-file', 'input[type=file]']);
  /*
   * Že soubor stránka opravdu vzala, se pozná z ní samotné: vypíše jméno
   * a odkryje „Vytvořit import". Bez téhle kontroly se hlásilo „vloženo"
   * i tehdy, když se trefilo cizí skryté políčko.
   */
  const taken = out.filled
    ? await win.webContents.executeJavaScript(FILE_TAKEN, true)
      .catch(() => ({ name: '', saveShown: false })) as { name: string; saveShown: boolean }
    : { name: '', saveShown: false };

  if (out.filled && out.url && looksLikeGuide(out.url)) setSetting(IMPORT_URL_KEY, out.url);

  /*
   * Po „Vytvořit import" přijde okno s nastavením, kde je „Úprava" u všeho.
   * U opravy překladů (`columns`) se přepne na „Nezpracovávat" vše, co soubor
   * nenese — hlídá se na pozadí, protože okno přijde až po kliknutí člověka.
   */
  const watching = (taken.saveShown || taken.name) && columns.length > 0;
  if (watching) void watchImportSettings(win, columns).catch(() => null);

  const note = taken.saveShown || taken.name
    ? `Nastaveno: Upgates XML · ${processing === 'update' ? 'aktualizovat stávající' : 'pouze nové položky'}`
      + ' · jednorázově, soubor vložený. Zkontroluj to a dej „Vytvořit import" — '
      + 'spouštět ho za tebe nebudu.'
      + (watching ? ' V dalším okně nechám „Úprava" jen u toho, co soubor nese, a zbytek přepnu'
        + ' na „Nezpracovávat"; „Uložit" je zase na tobě.' : '')
    : (out.filled
      ? 'Soubor jsem vložil, ale stránka ho nepotvrdila — zkontroluj poslední krok průvodce.'
      : out.note);
  return { filled: !!(taken.saveShown || taken.name), note, file };
}
