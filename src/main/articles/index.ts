import { BrowserWindow, dialog } from 'electron';
import fs from 'fs';
import { getDb, getSetting } from '../db';
import { getUpgatesConfig } from '../upgates';
import { fillFileInput, openUrl, protectWindow } from '../formfile';
import { signIn, signInNote, keepSignedIn } from '../portallogin';
import { getArticleSettings, saveArticleSettings, defaultArticlePrompt, articleLangs,
  listArticles, getArticle, saveArticle, saveVersion, deleteArticle, rawXml, articleSummary,
  domainFor, ArticleSettings } from './store';
import { buildArticle, wrapTexts, ArticleVersionXml } from './xml';
import { obohat, kontrola, jsonLd, vyrazy, text as viditelnyText, SeoKontext, FaqPolozka, SeoBod } from './seo';
import type { ArticleDetail, ArticleLangRow } from './store';
import { importArticlesXml } from './importxml';
import { generateArticle, translateArticle, articleProgress, stopArticles, researchTerms,
  productsForArticle, GenerateInput } from './generate';
import { checkLinks, lastCheck, applyFix, applyAllFixes, dismissLink, testUrl, checkProgress, stopCheck, CheckOptions } from './check';
import { learnUrlMap, listUrlMap, rememberPair, deletePair, extractImages, extractLinks, decodeUrl,
  translateUrl, alternatesOf } from './urlmap';
import { callerWindow } from '../caller';
import { addKnowledgeFiles } from './knowledge';
import { startDir } from '../media';
import { zarazeniProImport } from './zarazeni';

/**
 * Články — vstupní bod pro zbytek aplikace.
 *
 * Modul je záměrně **jen na počítači**. Psaní a překlad článků je práce na
 * velké obrazovce se dvěma okny vedle sebe; na telefonu by z toho byl jen
 * zdroj překlepů.
 */

function emit(channel: string, payload: unknown) {
  for (const w of BrowserWindow.getAllWindows()) w.webContents.send(channel, payload);
}

export function overview() {
  return {
    settings: getArticleSettings(),
    summary: articleSummary(),
    running: articleProgress(),
    checking: checkProgress(),
    urlmap: listUrlMap().length
  };
}

/** Nahrání exportu článků z Upgates. */
export async function importFromFile() {
  const win = callerWindow();
  const res = await dialog.showOpenDialog(win!, {
    properties: ['openFile'],
    filters: [{ name: 'XML export článků z Upgates', extensions: ['xml'] }],
    defaultPath: startDir()
  });
  if (res.canceled || res.filePaths.length === 0) return null;
  const result = importArticlesXml(fs.readFileSync(res.filePaths[0], 'utf8'));
  emit('articles:changed', {});
  return { ...result, file: res.filePaths[0] };
}

/** Export vybraných článků do XML pro import zpět do Upgates. */
export async function exportToFile(input: { ids?: number[]; langs?: string[]; onlyReady?: boolean } = {}) {
  const d = getDb();
  const langs = input.langs?.length ? input.langs : articleLangs();
  const ids = input.ids?.length
    ? input.ids
    : (d.prepare(`SELECT id FROM art_articles${input.onlyReady === false ? '' : " WHERE status = 'ready'"}`)
        .all() as any[]).map(row => row.id);

  const blocks: string[] = [];
  let versions = 0;
  // Zařazení (blog + hlavní stránka) s kódy dohledanými z e-shopu — jednou pro celý export
  const zarazeni = zarazeniProImport(getArticleSettings().categories ?? []);

  for (const id of ids) {
    const article = getArticle(id);
    if (!article) continue;
    const usable = article.versions.filter(v => langs.includes(v.lang) && v.long);
    if (usable.length === 0) continue;

    const first = usable[0];
    /*
     * Do galerie článku jde **jen listingový obrázek**.
     *
     * Ostatní obrázky jsou v textu na svém místě — s popiskem, velikostí
     * a obtékáním, jak se do článku hodí. Kdyby se posílaly i do `<IMAGES>`,
     * e-shop je vysází ještě jednou do galerie pod článkem a čtenář uvidí
     * všechno dvakrát. Listingový je výjimka: ten se v textu neukazuje
     * vůbec a slouží jako náhled v seznamu článků.
     */
    const listing = article.brief.images.find(img => img.isListing && img.url)
      ?? article.brief.images.find(img => img.url);
    const fromText = extractImages(first.long)[0];
    const cover = (listing?.url || fromText || '').trim();
    const images = cover
      ? [{ url: cover, description: listing?.description || first.title, isListing: true }]
      : [];

    /*
     * Text pro e-shop: kotvy u nadpisů, `alt` a líné načítání obrázků,
     * případně obsah, a na konec strukturovaná data s adresou a datem,
     * které zná aplikace jistě (dřív si je vymýšlel model).
     */
    const s = getArticleSettings();
    const ready = usable.map(v => ({
      ...v,
      long: obohat(v.long, seoKontext(article, v, cover), s.structuredData !== false).html
    }));

    blocks.push(buildArticle(ready as ArticleVersionXml[], {
      articleId: article.articleId,
      images,
      categories: zarazeni.kategorie,
      createdAt: article.createdAt
    }));
    versions += usable.length;
  }

  if (blocks.length === 0) throw new Error('Není co exportovat — vyber článek, který má hotový text.');

  const win = callerWindow();
  const stamp = new Date().toISOString().slice(0, 10);
  const res = await dialog.showSaveDialog(win!, {
    defaultPath: `quentino-clanky-${stamp}.xml`,
    filters: [{ name: 'XML pro import do Upgates', extensions: ['xml'] }]
  });
  if (res.canceled || !res.filePath) return null;
  fs.writeFileSync(res.filePath, wrapTexts(blocks), 'utf8');

  /*
   * Import se otevře rovnou. Exportovat a pak v administraci hledat, který
   * ze stažených souborů je ten poslední, je krok navíc, který se dá udělat
   * za člověka — a zrovna u něj se dá snadno sáhnout po starém souboru.
   */
  let opened: { filled: boolean; note: string } | null = null;
  if (getArticleSettings().openImport !== false) {
    try {
      opened = await openArticleImport(res.filePath);
    } catch (e: any) {
      opened = { filled: false, note: `Import se nepodařilo otevřít: ${String(e?.message ?? e)}` };
    }
  }
  return {
    path: res.filePath, articles: blocks.length, versions, opened,
    /*
     * Kategorie bez kódu import nemusí spárovat (páruje podle kódu). Hlavní
     * stránku e-shop sám vyváží jen s názvem — jde tedy stejně, a rozhraní
     * řekne, ať se po importu zkontroluje.
     */
    bezKodu: zarazeni.bezKodu
  };
}

/* ---------- import zpátky do e-shopu ---------- */

let importWin: BrowserWindow | null = null;

/**
 * Adresa stránky s importem textů.
 *
 * Napevno zapsat nejde: v adrese je číslo serveru, na kterém e-shop běží
 * (`…s19.upgates.com`), a to má každý jiné. Bere se z nastavení článků,
 * jinak se složí z adresy administrace, kterou už aplikace zná kvůli
 * fakturám.
 */
export function articleImportUrl(): string {
  const saved = (getArticleSettings().importUrl ?? '').trim();
  if (saved) return saved;
  const home = (getSetting('invoiceAdminHome', '') ?? '').trim()
    || `${getUpgatesConfig().url.replace(/\/+$/, '')}/manager/`;
  const root = home.replace(/\/manager\/?$/, '').replace(/\/+$/, '');
  return `${root}/setup/export-import/default/guide/texts/`;
}

/**
 * Otevře import v administraci e-shopu a vloží do něj vyexportovaný soubor.
 *
 * Stejná cesta jako u dopravců: okno s vlastním trvalým sezením, přihlášení
 * se vyplní samo a soubor se vloží, jakmile se políčko objeví. **Odeslání
 * se nekliká** — import textů přepisuje články na webu a to je krok, který
 * patří člověku.
 */
export async function openArticleImport(file: string): Promise<{ filled: boolean; note: string }> {
  const win = importWin && !importWin.isDestroyed() ? importWin : new BrowserWindow({
    width: 1200, height: 860,
    title: 'Import článků do e-shopu',
    webPreferences: { partition: 'persist:upgates', sandbox: true }
  });
  importWin = win;
  win.on('closed', () => { importWin = null; });

  // Administrace umí zavřít okno sama — to se jí musí vzít
  protectWindow(win);
  keepSignedIn(win, 'upgates');
  await openUrl(win, articleImportUrl());
  win.show();
  win.focus();
  const login = signInNote('upgates', await signIn(win, 'upgates'));

  /*
   * Vodítko změřené přímo v administraci (23. 9. 2026): políčko na
   * stránce „Nový import — Texty" má id `frmguideForm-file`, je schované
   * (`class="none"`) a bere .xml a .zip. Bez vodítka by rozhodlo pořadí,
   * a to se s každou úpravou stránky může otočit.
   */
  const out = await fillFileInput(win, file, ['#frmguideForm-file', 'input[type=file]']);
  const note = out.filled
    ? 'Soubor je vložený. Zkontroluj nastavení importu a spusť ho.'
    : out.note;
  return { filled: out.filled, note: [login, note].filter(Boolean).join(' ') };
}

/* ---------- SEO a strukturovaná data ---------- */

/** Titulní obrázek článku — listingový ze zadání, jinak první v textu. */
function obalka(article: ArticleDetail): string {
  const listing = article.brief.images.find(img => img.isListing && img.url)
    ?? article.brief.images.find(img => img.url);
  const first = article.versions.find(v => v.long);
  return (listing?.url || (first ? extractImages(first.long)[0] : '') || '').trim();
}

/**
 * Odkazy na produkty v textu — pro `mentions` ve strukturovaných datech.
 * Název je text odkazu; když je produkt v zadání, vezme se jeho název z feedu.
 */
function produktyVTextu(article: ArticleDetail, v: ArticleLangRow) {
  const s = getArticleSettings();
  const zFeedu = (() => {
    try { return productsForArticle(article.brief.products, v.lang); } catch { return []; }
  })();
  const out: { nazev: string; url: string; obrazek?: string }[] = [];
  for (const m of v.long.matchAll(/<a\b[^>]*\bhref\s*=\s*["']([^"']+)["'][^>]*>([\s\S]*?)<\/a>/gi)) {
    const url = decodeUrl(m[1]);
    let path = '';
    try { path = new URL(url).pathname; } catch { path = url.startsWith('/') ? url : ''; }
    if (!path.startsWith(s.productPrefix) || out.some(p => p.url === url)) continue;
    const feed = zFeedu.find(p => p.url && decodeUrl(p.url) === url);
    const nazev = feed?.title || viditelnyText(m[2])
      || /\balt\s*=\s*["']([^"']+)["']/i.exec(m[2])?.[1] || '';
    if (nazev) out.push({ nazev, url, obrazek: feed?.image ?? undefined });
  }
  return out;
}

function seoKontext(article: ArticleDetail, v: ArticleLangRow, cover = obalka(article)): SeoKontext {
  const s = getArticleSettings();
  const domena = domainFor(v.lang, s);
  // Výrazy z rozboru jsou ve zdrojovém jazyce — jinde by klíčová slova lhala
  const terms = v.lang === article.sourceLang ? vyrazy(article.terms) : { hlavni: '', vedlejsi: [] };
  return {
    lang: v.lang,
    url: `${domena}${s.articlePrefix}${v.seo_url || v.slug}`,
    domena,
    nazev: v.title,
    popis: v.seo_desc || v.short,
    obalka: cover || undefined,
    vytvoreno: article.createdAt,
    zmeneno: v.updatedAt || article.updatedAt,
    klicovaSlova: [terms.hlavni, ...terms.vedlejsi].filter(Boolean).slice(0, 10),
    vydavatel: { nazev: s.publisherName || 'Quentino', logo: s.publisherLogo || undefined },
    autor: s.authorName?.trim()
      ? { jmeno: s.authorName.trim(), role: s.authorRole?.trim() || undefined, url: s.authorUrl?.trim() || undefined }
      : undefined,
    produkty: produktyVTextu(article, v),
    obsah: !!s.toc
  };
}

export interface SeoNahled {
  skore: number;
  body: SeoBod[];
  faq: FaqPolozka[];
  hlavni: string;
  snippet: { titulek: string; url: string; popis: string };
  /** Strukturovaná data, jak půjdou do e-shopu (naformátovaná ke čtení) */
  data: string;
}

/**
 * Kontrola SEO jedné jazykové verze — i s neuloženými úpravami z editoru.
 *
 * Ukazuje, jak bude článek vypadat ve výsledcích vyhledávání a co z něj
 * při exportu půjde do strukturovaných dat.
 */
export function seoNahled(id: number, lang: string, patch: Record<string, string> = {}): SeoNahled | null {
  const article = getArticle(id);
  const base = article?.versions.find(v => v.lang === lang);
  if (!article || !base) return null;
  const v = { ...base, ...patch } as ArticleLangRow;
  const s = getArticleSettings();
  const k = seoKontext(article, v);
  const hlavni = lang === article.sourceLang ? vyrazy(article.terms).hlavni : '';
  const vysledek = kontrola(v, {
    cilSlov: article.wordCount,
    hlavni,
    domeny: s.languages.map(l => l.domain),
    data: s.structuredData !== false,
    lang
  });
  let data = '';
  if (s.structuredData !== false) {
    const html = obohat(v.long, k, false).html;
    const script = jsonLd(html, k, vysledek.faq);
    try {
      data = JSON.stringify(JSON.parse(script.replace(/^<script[^>]*>|<\/script>$/g, '').replace(/<\\\//g, '</')), null, 2);
    } catch { data = script; }
  }
  return {
    ...vysledek,
    hlavni,
    snippet: { titulek: v.seo_title || v.title, url: k.url, popis: v.seo_desc || v.short },
    data
  };
}

/** Náhled článku bez ukládání — HTML se zobrazí v okně. */
export function preview(id: number, lang: string): { title: string; html: string; words: number } | null {
  const article = getArticle(id);
  const version = article?.versions.find(v => v.lang === lang);
  if (!article || !version) return null;
  return { title: version.title, html: version.long, words: version.words };
}

/** Odkazy v jednom článku — přehled, na co se v textu odkazuje. */
export function articleLinks(id: number, lang: string) {
  const article = getArticle(id);
  const version = article?.versions.find(v => v.lang === lang);
  if (!version) return [];
  return [...new Set(extractLinks(version.long))];
}

/**
 * Článek pro **ruční kontrolu** odkazů.
 *
 * Automatická kontrola umí říct, že adresa nevrací 200. Neumí říct, jestli
 * odkaz míří tam, kam podle textu mířit má — a to je to, co se pozná jedině
 * pohledem. Proto se článek vrací vykreslený, s každým odkazem očíslovaným a
 * obarveným podle posledního výsledku kontroly. V okně se to zobrazí tak, jak
 * to uvidí čtenář, a u každého odkazu je vidět, kam vede.
 *
 * Odkazy se otevírají v prohlížeči, ne v aplikaci — kliknutí je tím nejrychlejším
 * způsobem, jak si ověřit, že cíl opravdu existuje a je to ten správný produkt.
 */
export function articleReview(id: number, lang: string): {
  title: string;
  html: string;
  links: { index: number; url: string; text: string; kind: string; status: number | null;
    note: string; suggestion: string | null; unverified: boolean }[];
} | null {
  const article = getArticle(id);
  const version = article?.versions.find(v => v.lang === lang);
  if (!article || !version) return null;

  const checks = new Map(
    (lastCheck().filter(row => row.articleId === id && row.lang === lang))
      .map(row => [row.url, row])
  );

  const links: {
    index: number; url: string; text: string; kind: string; status: number | null;
    note: string; suggestion: string | null; unverified: boolean;
  }[] = [];

  // Odkazy se očíslují přímo v textu, aby šel seznam pod článkem a odkaz
  // v textu spojit pohledem
  let index = 0;
  const html = version.long.replace(
    /<a\b([^>]*?)\bhref\s*=\s*(["'])([^"']+)\2([^>]*)>([\s\S]*?)<\/a>/gi,
    (_match, before, quote, href, after, inner) => {
      index++;
      // V HTML je `&` zapsané jako `&amp;`; kontrola pracuje s adresou tak,
      // jak se posílá na síť, takže se musí porovnávat rozkódovaná
      const clean = decodeUrl(href);
      const found = checks.get(clean);
      const tone = !found ? 'ok' : found.unverified ? 'unknown' : 'bad';
      links.push({
        index,
        url: clean,
        text: String(inner).replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 80),
        kind: found?.kind ?? 'other',
        status: found?.status ?? null,
        note: found?.note ?? '',
        suggestion: found?.suggestion ?? null,
        unverified: !!found?.unverified
      });
      return `<a${before}href=${quote}${href}${quote}${after}`
        + ` data-link="${index}" data-tone="${tone}" target="_blank" rel="noreferrer">`
        + `${inner}<sup class="lnk">${index}</sup></a>`;
    }
  );

  return { title: version.title, html, links };
}

export function editVersion(id: number, lang: string, patch: Record<string, string>) {
  saveVersion(id, lang, { ...patch, state: 'manual' } as any);
  emit('articles:changed', { id });
  return getArticle(id);
}

export function learnLinks() {
  const result = learnUrlMap();
  emit('articles:changed', {});
  return result;
}

/**
 * Adresy téže stránky na ostatních trzích.
 *
 * Do článku se odkaz zadává česky a slovenská a anglická verze se má
 * dohledat sama — ručně opisovat tři adresy u každého odkazu je práce,
 * kterou aplikace umí udělat za člověka, protože mapu adres má.
 *
 * Vrací se i **jak** se adresa našla: `product`/`map` znamená, že ji
 * aplikace zná z dat, kdežto `domain` je jen vyměněná doména — tedy odhad,
 * který nemusí existovat. To se musí poznat, jinak by se do článku dostal
 * odkaz do prázdna.
 */
export async function linkUrls(url: string, fromLang?: string, probe = true) {
  const clean = decodeUrl(String(url ?? '').trim());
  const source = fromLang || getArticleSettings().sourceLang;
  const out: Record<string, { url: string; via: string; kind: string }> = {};
  if (!clean) return out;

  for (const lang of articleLangs()) {
    const resolved = translateUrl(clean, source, lang);
    out[lang] = { url: resolved.url, via: resolved.via, kind: resolved.kind };
  }

  /*
   * Co zbylo jen na odhadu (vyměněná doména), se zkusí zjistit **od
   * stránky samotné**: v hlavičce má přepínač jazyků a v něm odkaz na
   * tutéž stránku na ostatním trhu. Odhadovat `/ponozky` → `/socks` z ničeho
   * nejde, ale e-shop to ví. Stahuje se jen tehdy, když je co zjišťovat,
   * a výsledek se uloží do mapy, takže podruhé se nikam nechodí.
   */
  const missing = Object.entries(out).filter(([lang, one]) =>
    lang !== source && one.via === 'domain');
  if (probe && missing.length > 0 && /^https?:\/\//i.test(clean)) {
    const found = await alternatesOf(clean);
    for (const [lang] of missing) {
      if (found[lang]) out[lang] = { url: found[lang], via: 'page', kind: out[lang].kind };
    }
  }
  return out;
}

/**
 * Hotové články jako cíle odkazů — adresa v každém jazyce, kde článek text má.
 *
 * Články, které na sebe odkazují (tematické shluky), vyhledávače čtou jako
 * znak, že web téma opravdu pokrývá; čtenáři to dá další krok místo odchodu.
 */
export function articleLinkTargets(): { id: number; title: string; urls: Record<string, string> }[] {
  const s = getArticleSettings();
  const d = getDb();
  const rows = d.prepare('SELECT id, source_lang FROM art_articles ORDER BY updated_at DESC').all() as any[];
  const langs = d.prepare(
    "SELECT article_id, lang, title, seo_url, slug FROM art_langs WHERE long != '' AND (seo_url != '' OR slug != '')"
  ).all() as any[];
  return rows.map(row => {
    const mine = langs.filter(v => v.article_id === row.id);
    const urls: Record<string, string> = {};
    for (const v of mine) {
      const domena = domainFor(v.lang, s);
      if (domena) urls[v.lang] = `${domena}${s.articlePrefix}${v.seo_url || v.slug}`;
    }
    const title = mine.find(v => v.lang === row.source_lang)?.title || mine[0]?.title || '';
    return { id: row.id as number, title, urls };
  }).filter(one => one.title && Object.keys(one.urls).length);
}

export function saveUrlPair(fromLang: string, fromPath: string, toLang: string, toPath: string, kind: string) {
  rememberPair(fromLang, fromPath, toLang, toPath, kind as any, true);
  return listUrlMap();
}

export {
  uploadArticleFiles, learnFilesUrl, filesAdminUrl, filesUrlLearned, noteFileUrl,
  articleFilesFolder, saveArticleFilesFolder, articleFolders
} from './files';
export {
  listKnowledge, knowledgeText, addKnowledgeText, addKnowledgeArticle, addKnowledgeFiles,
  updateKnowledge, removeKnowledge, vyberZnalosti, KNOWLEDGE_EXTS
} from './knowledge';
export { articleCategories } from './kategorie';

/**
 * Výběr souborů se znalostmi (příručky). Co umí hlavní proces, uloží
 * rovnou; PDF vrátí oknu jako data — přečte ho pdf.js a pošle text zpátky.
 */
export async function pickKnowledgeFiles() {
  // Na Macu samostatně, ne jako list u okna — viz `media.pickMedia`
  const options: Electron.OpenDialogOptions = {
    properties: ['openFile', 'multiSelections'],
    filters: [{ name: 'Příručky a texty', extensions: ['pdf', 'docx', 'txt', 'md', 'markdown', 'html', 'htm', 'rtf', 'csv'] }],
    // Ne poslední složka (bývá to iCloud se synchronizací) — viz media.startDir
    defaultPath: startDir()
  };
  const win = callerWindow();
  const res = process.platform === 'darwin' || !win
    ? await dialog.showOpenDialog(options)
    : await dialog.showOpenDialog(win, options);
  if (res.canceled || res.filePaths.length === 0) return { added: [], pdf: [], errors: [] };
  return addKnowledgeFiles(res.filePaths);
}
export {
  getArticleSettings, saveArticleSettings, defaultArticlePrompt, articleLangs,
  listArticles, getArticle, saveArticle, deleteArticle, rawXml, articleSummary,
  generateArticle, translateArticle, articleProgress, stopArticles, researchTerms, productsForArticle,
  checkLinks, lastCheck, applyFix, applyAllFixes, dismissLink, testUrl, checkProgress, stopCheck,
  listUrlMap, deletePair, importArticlesXml
};
export type { ArticleSettings, GenerateInput, CheckOptions };
