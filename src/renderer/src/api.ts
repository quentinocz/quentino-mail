import type {
  HlidacStav,
  AccountConfig, AccountPublic, FolderInfo, MessageHeader, MessageFull,
  ComposeDraft, OutboxItem, Settings, AiReplyRequest, KnowledgeDoc, Person, ProductHit, FeedStatus, ContactHit,
  ProductQuery, ProductPage, ProductFacets,
  UpgatesOrder, UpgatesConfig, OrderCard, OrderBadge, CodeShorthand, DigestReport, DigestTurn, DigestFacts, DigestInsight, DigestArchiveRow, Ga4Config, Ga4Deep, Ga4Notes, Ga4Note, OrderTracking, PackingScan, PackingState, PackingHit, PackingLookup, CustomerContext, VoucherSpec,
  VoucherTemplate,
  VoucherClash, VoucherCode,
  IgOverview, IgMarket, IgBrand, IgSourcePost, IgPost, IgJob, IgChannels,
  IgPlanSetup, IgPlanProposal, IgPlanned, IgAlert, IgKeSchvaleni, IgHromadne, TiskTiskarna, TiskVysledek, TiskUloha, StitekObjednavky, StitkyVysledek, ZasobnikPolozka, DopravaRadek, DopravaPrirazeni, PacketaDopravce, PostupStav, PostupVysledek, PplApiProdukty, PplApiVysledek, CpostApiNastaveni, CpostApiVysledek, SledovanaZasilka, SledovaniNastaveni, SledovaniPrehled, OdeslaniPlan, OdeslaniStav, IgProduktFotka, IgSkupina, IgObrazekVysledek,
  ChatOverview, ChatConfig, ChatConversation, ChatWaiting, ChatMessage, ChatProduct,
  PtransOverview, PtransSettings, PtransQuery, PtransPage, PtransField, PtransProgress, PtransEstimate, PtransConsistency,
  PtransFixProposal, PtransTrial, PtransStyle,
  OrderFeed, OrderFeedStatus, OrderContact, OrderStats, ShopOrder, SupabaseStatus,
  PtransMemoryEntry, PtransMemoryKind, PtransMemoryStat, PtransLearnResult, PtransSegmentStat,
  PtransGoogleView, PtransColorRule, PtransBaseColor, PtransBundleRule, PtransAttributeRules,
  PtransAudit, PtransAuditSummary,
  ArticleOverview, ArticleSettings, ArticleListRow, ArticleDetail, ArticleBrief, ArticleProgress,
  ArticleCheckProgress, ArticleLinkCheck, ArticleSeo, ArticleUrlPair, ArticleProduct, ArticleLook, ArticleLookProduct, ArticleLookCheck, ArticleStatsView, ArticleStatDetail,
  ArticleUpload, ArticleFolder, ArticleKnowledge, ArticleCategory,
  Review, ReviewsState, ReviewsConfig,
  NewProductState, NewProductDraft, NewProductSpecific, NewProductChange, NewProductGap,
  ParamDictionary, ParamLookup, NewProductParamProposal, EurRate,
  ShopCategoryTree,
  Shoot, ShootPhoto, ShootState, ShootSettings, ShootCamera, CameraSetting,
  ShootSecond, ShootScreen,
  CleanupItem, CleanupScan,
  ProductDetail, ScanHit, CatalogSuggestion, StockinSession, StockinItem, StockinPlanRow, SkippedRow, LabelLayout,
  RollLabel, ZplPlan, LiveStatus, LiveOffer, ShorthandRow, ShorthandView,
  InvoiceSetup, BaleniStav, VyberNastaveni, StitkyNastaveni, StitekProdukt, StitekUlozeny, StitekVolnyUlozeny, StitkyNaskladneni, StitkyTiskVysledek, InvoiceJob, InvoiceRun, PplSetup, PplRow, PplExport,
  PacketaSetup, PacketaPacket, PacketaResult, BalikovnaSetup, BalikovnaExport, PortalLogin, OrderNote, OrderNotes, ApprovedNote,
  WebPlan, WebClash, WebSeason, WebTextsConfig, WebTextsState, WebBadge, WebCarrier, StavModelu,
  BannerSet, BannerClash, BannersState, BannerTemplate,
  MediaSetup, MediaFile, MediaResult, MediaTool, MediaWatch, MediaLogRow,
  MediaProductQuery, MediaProductPage, MediaProductSetup, MediaUpload,
  FotkaRole, FotkyPrehled, FotkyDetail, FotkyNastaveni, FotkyZaloha,
  UpdateState, ZdrojePrehled, ZdrojObjednavky, ZdrojeStav, ZdrojeNastaveni
} from '@shared/types';
import type { StitekFormat, StitekObsah, VolnyObsah } from '@shared/stitkyProduktu';
import type { ArchId, DopravceId, TiskNastaveni } from '@shared/tisk';

/** Nastavení PPL API (tajný klíč se do okna neposílá) */
export interface PplApiNastaveni {
  zapnuto: boolean; clientId: string; maTajne: boolean; test: boolean; produkty: PplApiProdukty;
}
import type {
  AdsStatus, AdsTelefon, AdsOverview, AdsCampaignRow, AdsProducts, AdsShipMethod, AdsConfig, AdsGoogleCustomer, AdsChatTurn, AdsChatReply, AdsChat, AdsChatSummary, AdsSeasons, AdsSeasonPlan, AdsMetaAccount, AdsReport,
  AdsCampaignPlan, AdsAudienceKind, AdsAudienceState,
  AdsProposals, AdsProposal, AdsChange
} from '@shared/ads';
import type { ToolWindowId } from '@shared/windows';
import type { VidGalerie, VidProjekt, VidZnelka } from '@shared/videoedit';
import type {
  ZkFrontaRadek, ZkKrokProOkno, ZkNahled, ZkNastaveni, ZkPrehled, ZkProduktRadek,
  ZkVrstvaProOkno, ZkVrstvaTyp, ZkZkouskaModelu, ZkKotvy, ZkVykresleniProOkno, ZkZivaVrstva, ZkOrezCara,
  KabinaProdej, KabinaProdejStav
} from '@shared/zkusebna';

/** Co se dá o souboru zjistit z ffmpegu — délka, rozměry, zvuková stopa. */
export interface VidPopis {
  soubor: string;
  delka: number;
  sirka: number;
  vyska: number;
  zvuk: boolean;
}
import type { ShopEvent, ShopEventImpact, PoukazObjednavky, TextyPoukazu, MailLang as MailLangP } from '@shared/types';

/** Jeden řádek podkladu pro štítky — kód, popis a kolikrát se vytiskne */
export interface LabelItemRow {
  code: string;
  title: string;
  label: string;
  count: number;
}

declare global {
  interface Window {
    api: {
      invoke: (channel: string, ...args: any[]) => Promise<{ ok: boolean; data?: any; error?: string }>;
      on: (channel: string, cb: (payload: any) => void) => () => void;
      pathFor?: (file: File) => string;
    };
  }
}

async function call<T>(channel: string, ...args: any[]): Promise<T> {
  const res = await window.api.invoke(channel, ...args);
  if (!res.ok) throw new Error(res.error ?? 'Neznámá chyba');
  return res.data as T;
}

export const api = {
  accounts: {
    list: () => call<AccountPublic[]>('accounts:list'),
    save: (cfg: AccountConfig) => call<AccountPublic>('accounts:save', cfg),
    delete: (id: number) => call<void>('accounts:delete', id),
    test: (cfg: any) => call<boolean>('accounts:test', cfg)
  },
  folders: {
    list: (accountId: number, refresh = false) => call<FolderInfo[]>('folders:list', accountId, refresh)
  },
  sync: {
    folder: (accountId: number, folder: string) => call<void>('sync:folder', accountId, folder),
    all: () => call<void>('sync:all')
  },
  messages: {
    list: (accountId: number, folder: string, opts: any = {}) =>
      call<MessageHeader[]>('messages:list', accountId, folder, opts),
    get: (dbId: number) => call<MessageFull>('messages:get', dbId),
    thread: (dbId: number) => call<MessageHeader[]>('messages:thread', dbId),
    setFlag: (dbId: number, flag: 'seen' | 'flagged', value: boolean) =>
      call<void>('messages:setFlag', dbId, flag, value),
    delete: (dbId: number) => call<void>('messages:delete', dbId),
    move: (dbId: number, folder: string) => call<void>('messages:move', dbId, folder),
    archive: (dbId: number) => call<string>('messages:archive', dbId),
    categorize: (accountId: number, folder: string) => call<void>('messages:categorize', accountId, folder),
    bulkFlag: (ids: number[], flag: 'seen' | 'flagged', value: boolean) => call<void>('messages:bulkFlag', ids, flag, value),
    bulkDelete: (ids: number[]) => call<void>('messages:bulkDelete', ids),
    bulkArchive: (ids: number[], deleteAfter: boolean) => call<{ archivovano: number; smazano: number; nesmazano: number; duvod: string | null }>('messages:bulkArchive', ids, deleteAfter)
  },
  trash: {
    empty: (accountId: number) => call<number>('trash:empty', accountId)
  },
  send: {
    now: (draft: ComposeDraft) => call<void>('send:now', draft),
    schedule: (draft: ComposeDraft) => call<number>('send:schedule', draft)
  },
  outbox: {
    list: () => call<OutboxItem[]>('outbox:list'),
    cancel: (id: number) => call<void>('outbox:cancel', id),
    processNow: () => call<void>('outbox:processNow')
  },
  settings: {
    get: () => call<Settings>('settings:get'),
    save: (s: Partial<Settings>) => call<void>('settings:save', s),
    /* Kde jsou uložená hesla: systémová klíčenka, nebo klíč v datech aplikace */
    secureMode: () => call<{ mode: 'keychain' | 'local'; keychain: boolean }>('secure:mode'),
    setSecureMode: (mode: 'keychain' | 'local') =>
      call<{ mode: 'keychain' | 'local'; changed: number }>('secure:setMode', mode)
  },
  contacts: {
    search: (q: string) => call<ContactHit[]>('contacts:search', q)
  },
  products: {
    search: (q: string) => call<ProductHit[]>('products:search', q),
    /** Stránkované procházení katalogu (hledání, kategorie, řazení) */
    list: (q: ProductQuery) => call<ProductPage>('products:list', q),
    /** Kategorie s počty produktů pro filtr */
    facets: () => call<ProductFacets>('products:facets'),
    refresh: () => call<FeedStatus>('products:refresh'),
    status: () => call<FeedStatus>('products:status')
  },
  /** Verze běžící aplikace */
  app: {
    version: () => call<{ version: string; platform: string; electron: string }>('app:version')
  },

  /**
   * Aktualizace aplikace — jen na počítači.
   *
   * Telefon se aktualizuje přes TestFlight a App Store, tam by tlačítko
   * nemělo co dělat.
   */
  update: {
    state: () => call<UpdateState>('update:state'),
    check: () => call<UpdateState>('update:check'),
    download: () => call<UpdateState>('update:download'),
    install: () => call<UpdateState>('update:install'),
    skip: (version: string) => call<UpdateState>('update:skip', version),
    auto: (on: boolean) => call<UpdateState>('update:auto', on),
    repo: (value: string, token?: string) => call<UpdateState>('update:repo', value, token)
  },

  /** Překlady produktů — jen na počítači */
  ptrans: {
    overview: () => call<PtransOverview>('ptrans:overview'),
    saveSettings: (patch: Partial<PtransSettings>) => call<PtransSettings>('ptrans:saveSettings', patch),
    refresh: () => call<{ products: number; fields: number; removed: number; at: string }>('ptrans:refresh'),
    list: (query: PtransQuery) => call<PtransPage>('ptrans:list', query),
    /** Kódy všech produktů podle filtru — pro „vybrat vše" napříč stránkami */
    codes: (query: PtransQuery) => call<string[]>('ptrans:codes', query),
    fields: (code: string, langs?: string[]) => call<PtransField[]>('ptrans:fields', code, langs),
    edit: (code: string, lang: string, field: string, value: string) =>
      call<boolean>('ptrans:edit', code, lang, field, value),
    retranslate: (code: string, lang: string, field: string) =>
      call<string>('ptrans:retranslate', code, lang, field),
    /** Kolik polí by se přeložilo — pro odhad před spuštěním */
    plan: (codes: string[], langs: string[], options: { force?: boolean; fields?: string[] } = {}) =>
      call<number>('ptrans:plan', codes, langs, options),
    /** Odhad před spuštěním: kolik polí, kolik z paměti, kolik textu napíše model a jak dlouho */
    estimate: (codes: string[], langs: string[], options: { force?: boolean } = {}) =>
      call<PtransEstimate>('ptrans:estimate', codes, langs, options),
    /**
     * `fillSource` doplní před překladem texty, které chybí ve zdrojovém
     * jazyce — přeložit se dá jen to, co existuje.
     */
    run: (input: {
      codes: string[]; langs?: string[]; fields?: string[]; force?: boolean;
      fillSource?: boolean; sourceFields?: string[]; forceSource?: boolean;
    }) =>
      call<{
        done: number; failed: number; seconds: number; errors: string[];
        /** Pole, která se nepřeložila, protože chybí české znění */
        noSource: number; noSourceFields: string[];
        /** Kolik popisů se cestou uklidilo od balastu v HTML */
        tidied: number;
        /** Co po běhu opravdu zbylo nehotové — „PSSK120SZ3 (EN)" */
        stuck: string[];
        /** Kolik polí mělo český text, o kterém cílové jazyky nevěděly */
        aligned: number;
        /** Kolik polí se přeložilo z paměti odstavců, bez modelu */
        reused: number;
      }>('ptrans:run', input),
    stop: () => call<boolean>('ptrans:stop'),
    progress: () => call<PtransProgress | null>('ptrans:progress'),
    googleTitles: (codes: string[], langs?: string[]) =>
      call<{ written: number; skipped: number }>('ptrans:googleTitles', codes, langs),
    templatePreview: (template: string, code: string, lang: string) =>
      call<string>('ptrans:templatePreview', template, code, lang),
    generateSeo: (code: string, lang: string, kind: 'seo_title' | 'seo_desc' | 'google_desc') =>
      call<string>('ptrans:generateSeo', code, lang, kind),
    seoUrl: (code: string, lang: string) => call<string>('ptrans:seoUrl', code, lang),
    /** Co se doplní do přesměrování, když se adresa změní */
    redirectPreview: (code: string, lang: string, slug: string) =>
      call<{ oldPath: string; list: string[] }>('ptrans:redirectPreview', code, lang, slug),
    exportPreview: (options: { langs?: string[]; codes?: string[]; state?: 'translated' | 'current' } = {}) =>
      call<{ products: number; fields: number }>('ptrans:exportPreview', options),
    /**
     * `state: 'current'` vezme vybrané produkty tak, jak jsou teď — překlad,
     * kde je, a hodnotu z feedu, kde není. Výchozí `translated` bere jen to,
     * co aplikace sama vyrobila.
     */
    export: (options: {
      langs?: string[]; codes?: string[]; mode?: 'slim' | 'full'; fields?: string[];
      includeSource?: boolean; state?: 'translated' | 'current';
    } = {}) =>
      call<{ path: string; products: number; fields: number; missed?: number;
        kept?: number; keptList?: string[]; skippedNew?: string[]; columns?: string[] } | null>('ptrans:export', options),
    /** Totéž, ale rovnou do průvodce importem v administraci — bez ukládání na disk */
    exportToAdmin: (options: {
      langs?: string[]; codes?: string[]; mode?: 'slim' | 'full'; fields?: string[];
      includeSource?: boolean; state?: 'translated' | 'current';
    } = {}) =>
      call<{ filled: boolean; note: string; products: number; fields: number; missed?: number;
        kept?: number; keptList?: string[]; skippedNew?: string[]; columns?: string[] }>(
        'ptrans:exportToAdmin', options),
    /** Přidá produkty z ručně vybraného XML (novinky, které ještě nejsou ve feedu) */
    importFile: () => call<{ products: number; fields: number; paired: number; file: string } | null>('ptrans:importFile'),
    consistency: (lang: string) => call<PtransConsistency>('ptrans:consistency', lang),
    suggestPattern: (category: string, lang: string) => call<string>('ptrans:suggestPattern', category, lang),
    /** Návrh, jak vybočující název srovnat. Vrací null, když není co měnit. */
    proposeFix: (code: string, lang: string) =>
      call<PtransFixProposal | null>('ptrans:proposeFix', code, lang),
    acceptFix: (code: string, lang: string, value: string) =>
      call<boolean>('ptrans:acceptFix', code, lang, value),
    /** Dvojice variant, o kterých se ještě nerozhodlo, a už vybrané tvary */
    trials: (lang?: string) =>
      call<{ trials: PtransTrial[]; open: number; styles: PtransStyle[] }>('ptrans:trials', lang),
    chooseVariant: (id: number, pick: 'a' | 'b') =>
      call<{ trial: PtransTrial | null; affected: string[]; category: string; lang: string }>(
        'ptrans:chooseVariant', id, pick),
    dropTrial: (id: number) => call<boolean>('ptrans:dropTrial', id),
    dropStyle: (lang: string, category: string, kind: string) =>
      call<boolean>('ptrans:dropStyle', lang, category, kind),
    /** Paměť překladů — co se aplikace naučila z hotových jazykových mutací */
    memory: (filter: { lang?: string; kind?: PtransMemoryKind; search?: string } = {}) =>
      call<{ entries: PtransMemoryEntry[]; stats: PtransMemoryStat[]; segments: PtransSegmentStat[] }>('ptrans:memory', filter),
    learn: (langs?: string[]) => call<PtransLearnResult[]>('ptrans:learn', langs),
    saveMemory: (entry: PtransMemoryEntry) => call<PtransMemoryEntry[]>('ptrans:saveMemory', entry),
    deleteMemory: (id: number) => call<boolean>('ptrans:deleteMemory', id),

    /** Stáhne feed a vezme z něj jen produkty, které aplikace ještě nezná */
    refreshNew: () => call<{ products: number; fields: number; removed: number; at: string }>('ptrans:refreshNew'),
    /** Zahodí, co aplikace vymyslela, a nechá platit stav z e-shopu */
    revert: (codes: string[], keepManual = false) =>
      call<{ fields: number; products: number }>('ptrans:revert', codes, keepManual),

    /** Atributy pro Google Nákupy u jednoho produktu, po jazycích */
    google: (code: string, langs?: string[]) => call<PtransGoogleView[]>('ptrans:google', code, langs),
    /** Nechá model napsat titulek nebo popis pro Google */
    googleWrite: (code: string, lang: string, kind: 'google_title' | 'google_desc') =>
      call<string>('ptrans:googleWrite', code, lang, kind),
    /** Zapíše číselníky (barva, pohlaví, věk, stav, set) vybraným produktům */
    googleFill: (codes: string[], langs?: string[], force = false) =>
      call<{ written: number; skipped: number }>('ptrans:googleFill', codes, langs, force),
    googleRules: () => call<PtransAttributeRules>('ptrans:googleRules'),
    saveGoogleRules: (patch: Partial<PtransAttributeRules>) =>
      call<PtransAttributeRules>('ptrans:saveGoogleRules', patch),

    colors: (search?: string) =>
      call<{ rules: PtransColorRule[]; base: PtransBaseColor[] }>('ptrans:colors', search),
    learnColors: () =>
      call<{ products: number; learned: number; unknown: string[] }>('ptrans:learnColors'),
    saveColor: (source: string, base: string) => call<PtransColorRule[]>('ptrans:saveColor', source, base),
    deleteColor: (source: string) => call<boolean>('ptrans:deleteColor', source),

    bundles: () => call<{
      rules: PtransBundleRule[];
      preview: { total: number; bundles: number; samples: { code: string; title: string; reason: string }[] };
    }>('ptrans:bundles'),
    /** Otočí rozhodnutí o setu — a naučí se z toho pravidlo */
    markBundle: (code: string, isBundle: boolean, langs?: string[]) =>
      call<PtransBundleRule | null>('ptrans:markBundle', code, isBundle, langs),
    deleteBundleRule: (category: string, pattern: string) =>
      call<boolean>('ptrans:deleteBundleRule', category, pattern),

    /** Audit kvality feedu — co brání dohledatelnosti produktů */
    audit: (options: { codes?: string[]; langs?: string[]; includeInactive?: boolean } = {}) =>
      call<PtransAuditSummary>('ptrans:audit', options),
    auditOf: (code: string, langs?: string[]) => call<PtransAudit[]>('ptrans:auditOf', code, langs),
    worst: (lang: string, limit = 60) =>
      call<{ code: string; title: string; score: number; errors: number }[]>('ptrans:worst', lang, limit),
    /** Souhrn z posledního auditu, bez nového počítání */
    auditSummary: () => call<(PtransAuditSummary & { checkedAt: string | null }) | null>('ptrans:auditSummary'),
    /** Kolik zdrojových textů u výběru chybí — po polích */
    sourceGaps: (codes: string[]) => call<{
      /** `translated: false` = pole se doplní, ale do trhů se nepřenese */
      fields: { field: string; label: string; missing: number; translated: boolean }[];
      total: number;
      sourceLang: string;
    }>('ptrans:sourceGaps', codes),
    /** Doplnit zdrojové texty bez překladu */
    fillSource: (options: { codes: string[]; fields?: string[]; force?: boolean }) =>
      call<{ done: number; failed: number; errors: string[] }>('ptrans:fillSource', options),
    /** Spraví vady, které audit označil jako opravitelné */
    fixIssues: (code: string, lang: string, keys?: string[]) =>
      call<{ fixed: string[]; skipped: string[] }>('ptrans:fixIssues', code, lang, keys),
    /**
     * Úklid HTML popisů — ve všech jazycích včetně zdrojového, bez modelu.
     * Text zůstane stejný, ubude jen kód, který do popisu nepatří.
     */
    tidy: (codes: string[]) =>
      call<{ products: number; fields: number; saved: number }>('ptrans:tidy', codes),
    tidyPreview: (code: string) =>
      call<{ lang: string; field: string; saved: number }[]>('ptrans:tidyPreview', code)
  },
  /** Články pro e-shop — psaní, překlad a kontrola odkazů. Jen na počítači. */
  articles: {
    overview: () => call<ArticleOverview>('articles:overview'),
    saveSettings: (patch: Partial<ArticleSettings>) => call<ArticleSettings>('articles:saveSettings', patch),
    defaultPrompt: () => call<string>('articles:defaultPrompt'),
    list: (filter: { search?: string; status?: string } = {}) => call<ArticleListRow[]>('articles:list', filter),
    /** Jak si články vedou — návštěvy, vstupy a objednávky z nich */
    stats: (days = 365) => call<ArticleStatsView | null>('articles:stats', days),
    stat: (id: number, days = 365) => call<ArticleStatDetail | null>('articles:stat', id, days),
    get: (id: number) => call<ArticleDetail | null>('articles:get', id),
    save: (input: Record<string, unknown>) => call<number>('articles:save', input),
    delete: (id: number) => call<boolean>('articles:delete', id),
    editVersion: (id: number, lang: string, patch: Record<string, string>) =>
      call<ArticleDetail | null>('articles:editVersion', id, lang, patch),
    generate: (input: {
      articleId?: number; topic: string; title?: string; titleFixed?: boolean; langs: string[];
      wordCount?: number; brief?: Partial<ArticleBrief>; prompt?: string; force?: boolean;
      /** `translate` = napsat zdrojový a přeložit 1:1, `each` = každý jazyk zvlášť */
      mode?: 'each' | 'translate';
    }) => call<{ id: number; langs: string[]; errors: string[] }>('articles:generate', input),
    translate: (id: number, langs: string[], force = false) =>
      call<{ langs: string[]; unresolved: { lang: string; url: string }[]; errors: string[] }>(
        'articles:translate', id, langs, force),
    progress: () => call<ArticleProgress | null>('articles:progress'),
    stop: () => call<boolean>('articles:stop'),
    terms: (topic: string, lang: string, title = '') => call<string>('articles:terms', topic, lang, title),
    products: (codes: string[], lang: string) => call<ArticleProduct[]>('articles:products', codes, lang),
    /* Vzhledy z kabiny */
    lookProducts: (codes: string[]) => call<ArticleLookProduct[]>('articles:lookProducts', codes),
    looksSuggest: (codes: string[]) => call<ArticleLook[]>('articles:looksSuggest', codes),
    looksCheck: (looks: ArticleLook[]) => call<ArticleLookCheck[]>('articles:looksCheck', looks),
    lookImage: (look: ArticleLook) => call<{ zapis: string; data: string }>('articles:lookImage', look),
    lookPreview: (look: ArticleLook) => call<{ url: string; zapis: string }>('articles:lookPreview', look),
    preview: (id: number, lang: string) =>
      call<{ title: string; html: string; words: number } | null>('articles:preview', id, lang),
    /** SEO kontrola verze (i s neuloženými úpravami) a strukturovaná data pro export */
    seo: (id: number, lang: string, patch: Record<string, string> = {}) =>
      call<ArticleSeo | null>('articles:seo', id, lang, patch),
    links: (id: number, lang: string) => call<string[]>('articles:links', id, lang),
    /** Článek vykreslený s očíslovanými odkazy — pro ruční kontrolu pohledem */
    review: (id: number, lang: string) => call<{
      title: string; html: string;
      links: { index: number; url: string; text: string; kind: string; status: number | null;
        note: string; suggestion: string | null; unverified: boolean }[];
    } | null>('articles:review', id, lang),
    /** Vyzkoušet jedinou adresu a vidět syrový výsledek — na ladění */
    testUrl: (url: string) => call<{ status: number | null; verdict: 'ok' | 'broken' | 'unknown'; note: string }>(
      'articles:testUrl', url),
    /** Vyřadit odkaz ze seznamu vad — text článku zůstane beze změny */
    dismissLink: (id: number, lang: string, url: string) =>
      call<boolean>('articles:dismissLink', id, lang, url),
    import: () => call<{ articles: number; updated: number; versions: number;
      learned: { articles: number; pairs: number; skipped: number }; file: string } | null>('articles:import'),
    export: (input: { ids?: number[]; langs?: string[]; onlyReady?: boolean } = {}) =>
      call<{
        path: string; articles: number; versions: number;
        /** Import v administraci se otevře rovnou po exportu */
        opened: { filled: boolean; note: string } | null;
        /** Kategorie, ke kterým se nenašel kód (import páruje podle kódu) */
        bezKodu?: string[];
      } | null>('articles:export', input),
    check: (options: { articleIds?: number[]; langs?: string[]; images?: boolean;
      concurrency?: number; spacingMs?: number } = {}) =>
      call<ArticleLinkCheck[]>('articles:check', options),
    lastCheck: () => call<ArticleLinkCheck[]>('articles:lastCheck'),
    checkProgress: () => call<ArticleCheckProgress | null>('articles:checkProgress'),
    stopCheck: () => call<boolean>('articles:stopCheck'),
    fix: (id: number, lang: string, from: string, to: string) =>
      call<number>('articles:fix', id, lang, from, to),
    fixAll: (ids?: number[]) => call<number>('articles:fixAll', ids),
    /**
     * Adresy téže stránky na ostatních trzích, dohledané z české.
     *
     * `via` říká, odkud se adresa vzala: `product`/`map` je z dat,
     * `domain` je jen vyměněná doména — tedy odhad, který nemusí existovat.
     */
    linkUrls: (url: string, fromLang?: string) =>
      call<Record<string, { url: string; via: string; kind: string }>>(
        'articles:linkUrls', url, fromLang),
    urlmap: (filter: { fromLang?: string; toLang?: string; kind?: string; search?: string } = {}) =>
      call<ArticleUrlPair[]>('articles:urlmap', filter),
    learnLinks: () => call<{ articles: number; pairs: number; skipped: number }>('articles:learnLinks'),
    saveUrlPair: (fromLang: string, fromPath: string, toLang: string, toPath: string, kind = 'other') =>
      call<ArticleUrlPair[]>('articles:saveUrlPair', fromLang, fromPath, toLang, toPath, kind),
    deleteUrlPair: (fromLang: string, fromPath: string, toLang: string) =>
      call<boolean>('articles:deleteUrlPair', fromLang, fromPath, toLang),

    /**
     * Fotky a videa k článku.
     *
     * Převod dělá okno (kodér WebP je v Chromiu, video ffmpeg), tady se
     * hotové soubory nahrají do správce souborů na e-shopu a zpátky přijde
     * adresa, kterou článek potřebuje k odkazu.
     */
    uploadFiles: (files: string[]) => call<ArticleUpload[]>('articles:uploadFiles', files),
    filesUrl: () => call<{ url: string; learned: boolean; folder: string; folders: ArticleFolder[] }>(
      'articles:filesUrl'),
    filesFolder: (id: string) => call<string>('articles:filesFolder', id),
    learnFilesUrl: () => call<{ url: string; note: string }>('articles:learnFilesUrl'),
    /** Ruční doplnění adresy, kterou se nepodařilo přečíst; ověří se dotazem */
    noteFileUrl: (name: string, url: string) =>
      call<{ ok: boolean; note: string }>('articles:noteFileUrl', name, url),
    /** Strom kategorií e-shopu s adresami v jazycích článků (pro odkazy z článku) */
    categories: (refresh = false) =>
      call<{ items: ArticleCategory[]; at: string; pozor: string }>('articles:categories', refresh),
    /** Hotové články s adresou v každém jazyce — odkazy mezi články */
    linkTargets: () => call<{ id: number; title: string; urls: Record<string, string> }[]>('articles:linkTargets'),
    /** Znalosti pro články — příručky, vložené texty a hotové články */
    knowledge: {
      list: () => call<ArticleKnowledge[]>('articles:knowledge'),
      text: (id: number) => call<string>('articles:knowledgeText', id),
      /** Výběr souborů; PDF se vrátí jako data a přečte ho okno (pdf.js) */
      pick: () => call<{ added: ArticleKnowledge[]; pdf: { name: string; data: string }[]; errors: string[] }>(
        'articles:knowledgePick'),
      add: (input: { title: string; content: string; kind?: 'soubor' | 'text'; fileName?: string }) =>
        call<ArticleKnowledge>('articles:knowledgeAdd', input),
      addArticle: (articleId: number) => call<ArticleKnowledge>('articles:knowledgeArticle', articleId),
      update: (id: number, patch: { title?: string; enabled?: boolean; content?: string }) =>
        call<ArticleKnowledge>('articles:knowledgeUpdate', id, patch),
      remove: (id: number) => call<boolean>('articles:knowledgeRemove', id)
    }
  },
  /**
   * Recenze zákazníků na e-shopu.
   *
   * Pravda o obsahu je v aplikaci, na webu je výkladní skříň: `publish`
   * vystaví soubor do Supabase, odkud si ho zeď na e-shopu stáhne.
   */
  reviews: {
    state: () => call<ReviewsState>('reviews:state'),
    save: (review: Partial<Review>) => call<ReviewsState>('reviews:save', review),
    remove: (id: string) => call<ReviewsState>('reviews:delete', id),
    move: (id: string, dir: -1 | 1) => call<ReviewsState>('reviews:move', id, dir),
    publish: () => call<ReviewsState>('reviews:publish'),
    /** Stav z webu — takhle se k recenzím dostane druhý počítač */
    pull: () => call<{ note: string; state: ReviewsState }>('reviews:pull'),
    /** Překlad do SK a EN i s dosazením správných adres odkazů */
    translate: (id: string) =>
      call<{ id: string; langs: string[]; unresolved: string[] }>('reviews:translate', id),
    path: (path: string) => call<ReviewsConfig>('reviews:path', path),
    nextSort: () => call<number>('reviews:nextSort'),
    /** Jen telefon: vyfotí nebo vybere fotku a nahraje ji do úložiště webu */
    pridejFotku: (odkud: 'fotak' | 'knihovna') =>
      call<{ image: string; width: number; height: number } | null>('reviews:pridejFotku', odkud),
    /** Převzetí recenzí z původního ručně psaného skriptu */
    importLegacy: (text: string) =>
      call<{ added: number; skipped: number; state: ReviewsState }>('reviews:import', text)
  },

  /**
   * Nový produkt.
   *
   * Rozdělaný produkt žije v databázi, ne v okně — vyplnit ho je práce na
   * dvacet minut a zavřít okno omylem se dá za vteřinu. Proto se ukládá po
   * každé změně a posílá se jen výřez, ne celý produkt.
   */
  newProduct: {
    state: () => call<NewProductState>('np:state'),
    categories: (refresh = false) => call<ShopCategoryTree>('np:categories', refresh),
    create: () => call<NewProductDraft>('np:create'),
    save: (id: string, patch: Partial<NewProductDraft>) =>
      call<NewProductDraft>('np:save', id, patch),
    remove: (id: string) => call<boolean>('np:delete', id),
    /** Další volný kód v řadě podle předlohy (PMKV97 → PMKV98) */
    nextCode: (template: string) => call<string>('np:nextCode', template),
    /** Série barevných variant: řádek = nový rozpracovaný produkt s jiným kódem a nahrazeným slovem */
    series: (id: string, rows: { code: string; z: string; na: string }[]) => call<NewProductDraft[]>('np:series', id, rows),
    /** Kontrola, že kód není v e-shopu — import se stejným kódem přepíše starý produkt */
    checkCode: (code: string, draftId = '') =>
      call<{ taken: boolean; title: string }>('np:checkCode', code, draftId),
    /** Číselník parametrů posbíraný z feedu — názvy i hodnoty ve všech jazycích */
    params: (name?: string) => call<ParamDictionary>('np:params', name ?? ''),
    relearnParams: () => call<{ names: number; values: number }>('np:relearnParams'),
    checkParam: (name: string, value: string) => call<ParamLookup>('np:checkParam', name, value),
    /** Návrh parametrů z popisu — vrací se k potvrzení, nic se nezapisuje */
    proposeParams: (id: string) => call<NewProductParamProposal[]>('np:proposeParams', id),
    /** Kurz z ČNB — pro přibližnou cenu v eurech */
    rate: (force = false) => call<EurRate | null>('np:rate', force),
    /** Natažení textů z jiného produktu i s vyznačením toho, co je na něm specifické */
    template: (id: string, code: string) =>
      call<{ draft: NewProductDraft; specifics: NewProductSpecific[]; note: string }>('np:template', id, code),
    specifics: (id: string, lang: string) => call<NewProductSpecific[]>('np:specifics', id, lang),
    /** Přepis označené části textu podle zbytku */
    rewrite: (options: { before: string; selection: string; after: string; instruction?: string }) =>
      call<string>('np:rewrite', options),
    titleProposal: (id: string, lang: string) => call<NewProductChange[]>('np:titleProposal', id, lang),
    toCatalog: (id: string) => call<{ code: string; draft: NewProductDraft }>('np:toCatalog', id),
    /** Dopsání SEO a textů pro Google a překlad do ostatních jazyků */
    complete: (code: string) =>
      call<{ errors: string[]; draft: NewProductDraft | null }>('np:complete', code),
    exportXml: (code: string) => call<{ xml: string; products: number; fields: number }>('np:exportXml', code),
    /** Otevře import v administraci a vloží soubor; spuštění importu zůstává na člověku */
    openImport: (code: string) => call<{ filled: boolean; note: string; file: string }>('np:openImport', code)
  },

  persons: {
    list: () => call<Person[]>('persons:list'),
    save: (p: {
      id?: number; name: string;
      positions: { cz: string; sk: string; en: string };
      displayNames?: { cz: string; sk: string; en: string };
      photoPath?: string | null;
    }) => call<Person[]>('persons:save', p),
    delete: (id: number) => call<Person[]>('persons:delete', id)
  },
  config: {
    /** Kompletní záloha (účty s hesly, API klíče, obrázky); heslo ji zamkne */
    export: (passphrase?: string) => call<string | null>('config:export', passphrase ?? ''),
    import: () => call<{ message?: string; needPassphrase?: boolean } | null>('config:import'),
    /** Dokončí import zálohy zamčené heslem */
    importUnlock: (passphrase: string) => call<{ message: string }>('config:importUnlock', passphrase)
  },
  knowledge: {
    list: () => call<KnowledgeDoc[]>('knowledge:list'),
    save: (doc: { id?: number; title: string; content: string }) => call<KnowledgeDoc[]>('knowledge:save', doc),
    delete: (id: number) => call<KnowledgeDoc[]>('knowledge:delete', id),
    importFile: () => call<{ title: string; content: string } | null>('knowledge:importFile')
  },
  ai: {
    summarize: (dbId: number) => call<string>('ai:summarize', dbId),
    reply: (req: AiReplyRequest) => call<string>('ai:reply', req),
    improve: (text: string, mode: 'improve' | 'grammar') => call<string>('ai:improve', text, mode),
    translateIncoming: (dbId: number) => call<{ lang: string; translation: string }>('ai:translateIncoming', dbId),
    translateText: (text: string, lang: string) => call<string>('ai:translateText', text, lang),
    usage: () => call<{ month: string; calls: number; inputTokens: number; outputTokens: number; estUsd: number }>('ai:usage'),
    /*
     * AI Přehled. Čísla se počítají pokaždé, postřehy od AI nejvýš jednou
     * za 24 hodin — `force` je tlačítko „Přegenerovat".
     */
    digest: (force = false) => call<DigestReport>('digest:get', force),
    /**
     * Jen čísla za zvolené období — bez AI a bez chatu.
     *
     * Přepínač 30 dní / 3 měsíce / … si tím přepočítá dlaždice a grafy,
     * aniž by to stálo volání modelu.
     */
    digestFacts: (days: number) => call<DigestFacts>('digest:facts', days),
    /** Doptání nad týmiž čísly, která jsou v přehledu vidět */
    digestAsk: (question: string, history: DigestTurn[] = []) =>
      call<string>('digest:ask', question, history),
    /** Starší přehledy — postřeh se nedá spočítat znovu, drží se půl roku */
    digestArchive: (limit = 200) => call<DigestArchiveRow[]>('digest:archive', limit),
    digestOld: (at: string) => call<{ at: string; facts: DigestFacts; insight: DigestInsight } | null>('digest:old', at),
    /** Uloží přehled do PDF (jen na počítači); vrací cestu nebo null při zrušení */
    digestPdf: (at?: string) => call<string | null>('digest:pdf', at)
  },
  ga4: {
    /** Napojení na Google Analytics přes Sequel */
    get: () => call<Ga4Config>('ga4:get'),
    save: (p: { enabled?: boolean; key?: string; endpoint?: string; appId?: string; provider?: 'google' | 'sequel'; propertyId?: string }) => call<Ga4Config>('ga4:save', p),
    test: () => call<string>('ga4:test'),
    /** Které zdroje jsou v Sequelu napojené — u dotazu se musí vybrat */
    apps: () => call<{ id: string; name: string }[]>('ga4:apps'),
    /** Co server nabízí za nástroje — když se automatika netrefí */
    diagnostics: () => call<string>('ga4:diagnostics'),
    /** Celá poslední odpověď Sequelu — v bublině se ukáže jen shrnutí */
    detail: () => call<string>('ga4:detail'),
    /** Hlubší rozbor návštěvnosti — kanály, stránky, cesta k nákupu */
    deep: (days = 365, force = false) => call<Ga4Deep | null>('ga4:deep', days, force),
    /** Závěry k číslům — doběhnou po tabulce, protože jdou přes AI */
    notes: (days = 365, force = false) => call<Ga4Notes | null>('ga4:notes', days, force)
  },
  upgates: {
    config: () => call<UpgatesConfig>('upgates:config'),
    saveConfig: (cfg: { url?: string; login?: string; apiKey?: string }) => call<UpgatesConfig>('upgates:saveConfig', cfg),
    test: () => call<string>('upgates:test'),
    orders: (email: string) => call<UpgatesOrder[]>('upgates:orders', email)
  },
  /**
   * Projekty Supabase — chat a úložiště médií pro Instagram.
   *
   * Bezplatný tarif je po pár dnech ticha uspí, takže je vidět, kdy se
   * který naposledy ozval, a jde na ně sáhnout ručně.
   */

  /**
   * Živé propojení telefonu a počítače.
   *
   * Sdílená složka zůstává tím, co platí; tohle je rychlý posel, aby se
   * naskladnění z regálu neobjevilo na počítači až za dvě minuty.
   */
  /** Slovník zkratek pro dopravu a platbu — co se vejde na odznak v seznamu */
  shorthand: {
    list: () => call<ShorthandView>('shorthand:list'),
    save: (kind: 'shipment' | 'payment', name: string, short: string) =>
      call<ShorthandView>('shorthand:save', kind, name, short)
  },

  live: {
    status: () => call<LiveStatus>('live:status'),
    save: (patch: { channel?: string; enabled?: boolean }) => call<LiveStatus>('live:save', patch),
    newChannel: () => call<string>('live:newChannel'),
    offers: () => call<LiveOffer[]>('live:offers'),
    dismiss: (key: string) => call<LiveOffer[]>('live:dismiss', key),
    /** „Tohle mám otevřené" — dokud to platí, nabídky se u toho druhu nedělají */
    watch: (kind: 'stockin' | 'packing', on: boolean) => call<boolean>('live:watch', kind, on)
  },
  supabase: {
    status: () => call<SupabaseStatus[]>('supabase:status'),
    ping: () => call<{
      result: { host: string; uses: string[]; ok: boolean; error?: string }[];
      status: SupabaseStatus[];
    }>('supabase:ping'),
    /** Projekty, které právě hlásí výpadek (522, 544…) a od kdy */
    vypadky: () => call<{ host: string; od: string; minut: number; ohlaseno: boolean; restart: string }[]>('supabase:vypadky'),
    /** Denní záloha dat ze Supabase; `ihned` ji udělá hned */
    zaloha: (ihned?: boolean) => call<{
      soubor: string; slozka: string; kdy?: string; tabulky: Record<string, number | string>; preskoceno?: string;
    }>('supabase:zaloha', ihned)
  },

  orders: {
    /* --- feed objednávek z e-shopu: má úplná data včetně telefonu --- */
    feeds: () => call<{ feeds: OrderFeedStatus[]; stats: OrderStats }>('orderfeed:list'),
    saveFeeds: (feeds: OrderFeed[]) =>
      call<{ feeds: OrderFeedStatus[]; stats: OrderStats }>('orderfeed:save', feeds),
    /** Bez `id` se stáhnou všechny najednou */
    refreshFeeds: (id?: string) => call<{
      result: { feed: string; orders: number; error?: string }[];
      feeds: OrderFeedStatus[]; stats: OrderStats;
    }>('orderfeed:refresh', id),
    /** Telefon a jméno podle e-mailu, čísla objednávky nebo textu zprávy */
    contact: (input: { email?: string; orderCode?: string; text?: string }) =>
      call<OrderContact>('orderfeed:contact', input),
    byEmail: (email: string, limit?: number) => call<ShopOrder[]>('orderfeed:byEmail', email, limit),
    byCode: (code: string) => call<ShopOrder | null>('orderfeed:byCode', code),

    /* --- objednávka vyčtená z potvrzovacího e-mailu --- */
    /** Přehled objednávky vyčtený z potvrzovacího e-mailu (null = není objednávka) */
    card: (dbId: number, withLive = true) => call<OrderCard | null>('orders:card', dbId, withLive),
    /** Jen číslo, částka a stav — pro odznak v seznamu zpráv */
    badge: (dbId: number) => call<OrderBadge | null>('orders:badge', dbId),
    /**
     * Zkratky dopravy a platby rovnou k číslům z předmětů.
     *
     * Odznak sám čeká na e-shop i na dopravce; tohle je jen dotaz do
     * databáze, takže na telefonu naskočí doprava s platbou hned a nekouká
     * se do té doby na číslo s cenou.
     */
    shorts: (codes: string[]) => call<Record<string, CodeShorthand>>('orders:shorts', codes),
    /** Znovu načte stav ze stránky e-shopu i od dopravce (obejde cache) */
    refresh: (dbId: number) => call<OrderCard | null>('orders:refresh', dbId),
    /** Dotáhne stav zásilky u dopravců, kteří ho vypisují až JavaScriptem */
    shipment: (dbId: number, force = false) => call<OrderTracking | null>('orders:shipment', dbId, force)
  },
  voucher: {
    /** Vytvoří PDF poukazy (jeden na každý kód) a vrátí cesty k souborům */
    create: (spec: VoucherSpec) => call<string[]>('voucher:create', spec)
  },
  /** Šablony poukazů — hodnota, platnost a zásoba kódů; synchronizují se mezi zařízeními */
  vouchers: {
    list: () => call<VoucherTemplate[]>('vouchers:list'),
    save: (t: Partial<VoucherTemplate> & { name: string }) => call<VoucherTemplate[]>('vouchers:save', t),
    delete: (id: string) => call<VoucherTemplate[]>('vouchers:delete', id),
    addCodes: (id: string, raw: string) => call<{ added: number; skipped: number }>('vouchers:addCodes', id, raw),
    codes: (id: string) => call<VoucherCode[]>('vouchers:codes', id),
    deleteCode: (id: string, code: string) => call<VoucherCode[]>('vouchers:deleteCode', id, code),
    /** Vrátí kód zpátky do zásoby (když se e-mail neodeslal) */
    release: (id: string, code: string) => call<void>('vouchers:release', id, code),
    /** Odebere kód a vysází z něj PDF poukaz do přílohy */
    use: (id: string, forWhom: string) =>
      call<{ code: string; remaining: number; files: string[]; vydane: { sablona: string; kod: string }[] }>('vouchers:use', id, forWhom),
    /** Vlastní poukaz: kódy založí aplikace v administraci Upgates */
    useCustom: (spec: Omit<VoucherSpec, 'codes'>, volby: { minObjednavka: string; vAkci: boolean; predpona: string }, pocet: number, forWhom: string) =>
      call<{ codes: string[]; files: string[]; vydane: { sablona: string; kod: string }[] }>('vouchers:useCustom', spec, volby, pocet, forWhom),
    /** Sladí poukazy se sdílenou složkou hned, bez čekání na další kolo */
    sync: () => call<VoucherTemplate[]>('vouchers:sync'),
    /** Kódy, které vydala dvě zařízení naráz — normálně prázdné pole */
    clashes: () => call<VoucherClash[]>('vouchers:clashes'),
    /** „Vyřešeno" — hláška o kolizi může zmizet */
    clearClash: (id: string, code: string) => call<VoucherClash[]>('vouchers:clearClash', id, code),
    /** Poukaz koupený v objednávce: položky, odpovídající šablony a stav zaplacení (null = žádný poukaz) */
    forOrder: (dbId: number) => call<PoukazObjednavky | null>('vouchers:forOrder', dbId),
    /** Vydá kódy, vysází PDF a vrátí předvyplněný e-mail */
    mailForOrder: (dbId: number, volby?: { sablony?: Record<number, string>; presto?: boolean }) =>
      call<{ to: string; subject: string; body: string; files: string[]; kody: string[]; jazyk: MailLangP; vydane: { sablona: string; kod: string }[] }>('vouchers:mailForOrder', dbId, volby),
    /** Text e-mailu s poukazem pro každý jazyk ({jmeno}, {cislo}, {hodnota}, {kody}, {platnost}) */
    mailTexts: () => call<TextyPoukazu>('vouchers:mailTexts'),
    saveMailTexts: (t: TextyPoukazu) => call<TextyPoukazu>('vouchers:saveMailTexts', t)
  },
  ship: {
    /** Ruční oprava zařazení hlášky dopravce; aplikace si ji zapamatuje */
    relearn: (text: string, phase: string) => call<void>('ship:relearn', text, phase),
    /**
     * Poznámky zákazníka u vybraných objednávek.
     *
     * Ptá se na ně modul balení, než pošle cokoli dopravci — poznámka je
     * text od zákazníka a končí na štítku, který uvidí kurýr. `carrier` je
     * „ppl", „balikovna" nebo „packeta"; vzor dopravce zná nastavení.
     */
    notes: (codes: string[], carrier = '') => call<OrderNotes>('ship:notes', codes, carrier)
  },
  customer: {
    /** Historie komunikace a objednávky podle e-mailu */
    context: (email: string) => call<CustomerContext>('customer:context', email),
    /** Konverzace i s texty zpráv, které už jsou stažené */
    conversation: (email: string) => call<CustomerContext>('customer:conversation', email),
    /** Text jedné zprávy bez citací (stáhne tělo, pokud chybí) */
    messageText: (dbId: number) => call<string>('customer:messageText', dbId)
  },
  orderLinks: {
    /** Přeindexuje objednávky a jejich vazby na příchozí poštu */
    refresh: () => call<{ orders: number; links: number }>('orderlinks:refresh'),
    pending: (accountId: number | null) => call<number>('orderlinks:pending', accountId),
    resolve: (dbId: number, value: boolean) => call<void>('orderlinks:resolve', dbId, value)
  },
  packing: {
    /** Projde objednávkové maily za posledních `days` dní */
    scan: (days: number, force = false) => call<PackingScan>('packing:scan', days, force),
    setItem: (dbId: number, index: number, value: boolean) =>
      call<PackingState>('packing:setItem', dbId, index, value),
    /** Kolik kusů položky už je v krabici — u „3 ks" se odškrtává po jednom */
    setCount: (dbId: number, index: number, count: number) =>
      call<PackingState>('packing:setCount', dbId, index, count),
    /** Načtený kód přiřadí k položce objednávky a přidá jeden kus */
    scanItem: (dbId: number, code: string) => call<PackingHit>('packing:scanItem', dbId, code),
    /**
     * Objednávka podle načteného čísla — i taková, která je dávno mimo seznam
     * k balení. Faktura a objednávka mají různá čísla, překlad jde přes feed.
     */
    /**
     * Načtené číslo je vždycky číslo faktury — QR na dokladu jiné nenese.
     * `as: 'code'` je jen pro ruční pole, kam se dá opsat číslo objednávky
     * z e-shopu; obě čísla se schválně nemíchají.
     */
    openOrder: (code: string, as: 'invoice' | 'code' = 'invoice') =>
      call<PackingLookup>('packing:openOrder', code, as),
    /**
     * Zpráva s potvrzením objednávky. Hledá se až na klepnutí — pro celý
     * seznam předem by to znamenalo průchod schránkou u každé objednávky.
     */
    mailFor: (orderNumber: string) => call<number | null>('packing:mailFor', orderNumber),
    /** „Právě balím tohle" — druhé zařízení to má vědět hned po otevření */
    working: (dbId: number) => call<boolean>('packing:working', dbId),
    setDone: (dbId: number, value: boolean) => call<void>('packing:setDone', dbId, value),
    reset: (dbId: number) => call<void>('packing:reset', dbId)
  },
  pdf: {
    export: (fileName: string, html: string) => call<string | null>('messages:exportPdf', fileName, html)
  },
  /** Katalog produktů — varianty, zásoby, štítky. */
  catalog: {
    detail: (code: string) => call<ProductDetail | null>('catalog:detail', code),
    /** Co se skrývá pod načteným kódem (EAN, kód produktu i varianty, QR). */
    scan: (raw: string) => call<ScanHit | null>('catalog:scan', raw),
    /** Napovídání do naskladnění podle názvu i kódu — i s variantami produktu. */
    suggest: (query: string, limit = 8) => call<CatalogSuggestion[]>('catalog:suggest', query, limit),
    refreshStock: () => call<{ products: number; variants: number; at: string }>('catalog:refreshStock'),
    stockAt: () => call<string | null>('catalog:stockAt'),
    /** Kódy všech produktů podle filtru — pro „vybrat vše" napříč stránkami */
    codes: (query: ProductQuery) => call<string[]>('catalog:codes', query)
  },

  /** Naskladnění — naskladnění zboží. */
  stockin: {
    list: () => call<StockinSession[]>('stockin:list'),
    create: (title?: string) => call<StockinSession>('stockin:create', title),
    open: (id: string) => call<{ session: StockinSession | null; items: StockinItem[] }>('stockin:open', id),
    /** „Právě dělám tohle" — druhé zařízení to má vědět hned po otevření */
    working: (id: string) => call<boolean>('stockin:working', id),
    scan: (id: string, raw: string, qty = 1) =>
      call<{ added: boolean; item?: StockinItem; unknown?: string }>('stockin:scan', id, raw, qty),
    qty: (id: string, code: string, qty: number) => call<boolean>('stockin:qty', id, code, qty),
    rename: (id: string, title: string, note?: string) => call<boolean>('stockin:rename', id, title, note),
    remove: (id: string) => call<boolean>('stockin:delete', id),
    plan: (id: string) => call<StockinPlanRow[]>('stockin:plan', id),
    /** Otevře okno administrace a nasype do něj položky. Uložení tiskne člověk. */
    sendWindow: (id: string) =>
      call<{ added: number; skipped: SkippedRow[]; needsLogin: boolean }>('stockin:sendWindow', id),
    sendApi: (id: string) =>
      call<{ written: number; failed: { code: string; error: string }[] }>('stockin:sendApi', id),
    apiCheck: () => call<{ can: boolean; detail: string }>('stockin:apiCheck'),
    confirm: (id: string) => call<boolean>('stockin:confirm', id)
  },

  /**
   * Faktury hromadně.
   *
   * Faktury se z administrace stahují, ne kreslí: je to tentýž doklad, jaký
   * dostal zákazník. Adresa se jednou naučí z toho, jak fakturu otevře
   * uživatel, a pak se do ní jen dosazuje číslo.
   */
  invoices: {
    setup: () => call<InvoiceSetup>('invoices:setup'),
    saveSetup: (next: Partial<InvoiceSetup>) => call<InvoiceSetup>('invoices:saveSetup', next),
    /** Otevře okno administrace a počká, až v něm člověk otevře jednu fakturu */
    learn: () => call<{ template: string; sample: string; kind: string; matched: string } | { error: string }>('invoices:learn'),
    login: () => call<boolean>('invoices:login'),
    since: (days: number) => call<InvoiceJob[]>('invoices:since', days),
    /** Stáhne faktury k daným objednávkám a uloží je jako jeden PDF k tisku */
    download: (codes: string[], vystup?: 'pdf' | 'tiskarna') => call<InvoiceRun>('invoices:download', codes, vystup),
    /** Zkušební stránka na tiskárnu faktur */
    zkusebni: () => call<{ vytisknuto: boolean; poznamka: string }>('invoices:zkusebni'),
    detail: () => call<string>('invoices:detail'),
    /** Stáhne chybějící faktury na pozadí, ať je tisk okamžitý */
    prefetch: (codes: string[]) =>
      call<{ ready: number; fetched: number; stopped: string | null }>('invoices:prefetch', codes),
    /** Kolik z nich už je po ruce */
    ready: (codes: string[]) => call<{ ready: number; total: number }>('invoices:ready', codes),
    /** Vyhodí stažené faktury — po opravě adresy se musí stáhnout znovu */
    forget: (codes: string[] = []) => call<{ removed: number }>('invoices:forget', codes)
  },
  /** Štítky produktů (samostatné okno, 26. 12.) */
  stitky2: {
    nastaveni: () => call<StitkyNastaveni>('stitky2:nastaveni'),
    ulozNastaveni: (patch: Partial<StitkyNastaveni>) => call<StitkyNastaveni>('stitky2:ulozNastaveni', patch),
    formaty: () => call<StitekFormat[]>('stitky2:formaty'),
    ulozFormat: (f: Partial<StitekFormat>) => call<StitekFormat[]>('stitky2:ulozFormat', f),
    smazFormat: (id: string) => call<StitekFormat[]>('stitky2:smazFormat', id),
    hledej: (q: string) => call<StitekProdukt[]>('stitky2:hledej', q),
    radky: (kody: string[]) => call<StitekProdukt[]>('stitky2:radky', kody),
    naskladneni: () => call<StitkyNaskladneni[]>('stitky2:naskladneni'),
    zNaskladneni: (id: string) => call<{ radek: StitekProdukt; pocet: number }[]>('stitky2:zNaskladneni', id),
    ulozene: (filtr: { kod?: string; produkt?: string; hledat?: string } = {}) => call<StitekUlozeny[]>('stitky2:ulozene', filtr),
    uloz: (v: { id?: string; kod: string; produkt?: string; nazev?: string; obsah: StitekObsah; format?: string }) => call<StitekUlozeny>('stitky2:uloz', v),
    smaz: (id: string) => call<boolean>('stitky2:smaz', id),
    volne: () => call<StitekVolnyUlozeny[]>('stitky2:volne'),
    ulozVolny: (v: { id?: string; nazev?: string; obsah: VolnyObsah; format?: string }) => call<StitekVolnyUlozeny>('stitky2:ulozVolny', v),
    smazVolny: (id: string) => call<boolean>('stitky2:smazVolny', id),
    qr: (kody: string[]) => call<Record<string, string>>('stitky2:qr', kody),
    logo: () => call<{ data: string; pomer: number; cesta: string } | null>('stitky2:logo'),
    vybratLogo: () => call<{ data: string; pomer: number; cesta: string } | null>('stitky2:vybratLogo'),
    tiskni: (v: { formatId: string; obrazky?: string[]; kusy?: { png: string; pocet: number }[]; start?: number; jenPdf?: boolean; popis?: string; pouzite?: Record<string, number>; volne?: Record<string, number> }) =>
      call<StitkyTiskVysledek>('stitky2:tiskni', v)
  },
  baleni: {
    /** Ikonky u objednávek: faktura, podání, štítek, sledovací číslo v e-shopu */
    stavy: (codes: string[]) => call<Record<string, BaleniStav>>('baleni:stavy', codes)
  },

  /**
   * Zásilky pro PPL.
   *
   * PPL nemá volné API — přístup schvalují. Cesta, která funguje hned, je
   * soubor CSV nahraný do klientské administrace; aplikace ho sestaví přesně
   * v podobě, na jakou je tam nastavená uložená úloha.
   */
  ppl: {
    setup: () => call<PplSetup>('ppl:setup'),
    saveSetup: (next: Partial<PplSetup>) => call<PplSetup>('ppl:saveSetup', next),
    /** Náhled — co se vyveze a co se vynechá a proč */
    rows: (codes: string[]) =>
      call<{ rows: PplRow[]; skipped: { code: string; reason: string }[] }>('ppl:rows', codes),
    /** `notes` = schválené poznámky i s textem, který má jít dopravci */
    export: (codes: string[], notes: ApprovedNote[] = [], ask = true) => call<PplExport>('ppl:export', codes, notes, ask),
    /** PPL API (CPL): nastavení, ověření, založení zásilek a tisk štítků na pozadí */
    apiNastaveni: () => call<PplApiNastaveni>('ppl:apiNastaveni'),
    apiUloz: (patch: Partial<PplApiNastaveni> & { tajne?: string }) => call<PplApiNastaveni>('ppl:apiUloz', patch),
    apiVyzkouset: () => call<{ produkty: { code: string; name: string }[]; chybi: string[]; poznamka: string }>('ppl:apiVyzkouset'),
    apiOdeslat: (codes: string[], notes: ApprovedNote[] = [], start?: number) => call<PplApiVysledek>('ppl:apiOdeslat', codes, notes, start),
    /** Otevře import v administraci PPL i se souborem; odeslání zůstává na člověku */
    openImport: (file: string) => call<{ filled: boolean; note: string }>('ppl:import', file),
    /** Otevře seznam zásilek v administraci PPL, odkud se tisknou štítky */
    openLabels: () => call<boolean>('ppl:labels')
  },

  /**
   * Zásilkovna.
   *
   * Tady API veřejné je, takže se zásilka založí přímo z aplikace a štítek
   * přijde jako hotový PDF arch. Podací list se neodesílá — to je krok, po
   * kterém se u dopravce účtuje.
   */
  packeta: {
    setup: () => call<PacketaSetup>('packeta:setup'),
    saveSetup: (next: Partial<PacketaSetup> & { password?: string }) =>
      call<PacketaSetup>('packeta:saveSetup', next),
    test: () => call<string>('packeta:test'),
    packets: (codes: string[]) => call<PacketaPacket[]>('packeta:packets', codes),
    create: (codes: string[], notes: ApprovedNote[] = []) =>
      call<PacketaResult>('packeta:create', codes, notes),
    labels: (codes: string[], volby: { start?: number } = {}) =>
      call<{ file: string | null; count: number; missing: string[]; printed: number; note: string; vysledek: TiskVysledek | null }>('packeta:labels', codes, volby),
    formats: () => call<string[]>('packeta:formats'),
    /** Založit zásilky a vytisknout štítky v jednom (na pozadí) */
    sendPrint: (codes: string[], notes: ApprovedNote[] = []) =>
      call<PacketaResult & { printed: number; file: string | null; note: string }>('packeta:sendPrint', codes, notes)
  },
  /** Naučený postup v administraci PPL / Podání Online — podání a štítky na pozadí */
  postup: {
    stav: (portal: 'ppl' | 'cposta') => call<PostupStav>('postup:stav', portal),
    naucit: (portal: 'ppl' | 'cposta', file: string, codes: string[] = []) => call<PostupVysledek>('postup:naucit', portal, file, codes),
    podat: (portal: 'ppl' | 'cposta', file: string, codes: string[]) => call<PostupVysledek>('postup:podat', portal, file, codes),
    zapomen: (portal: 'ppl' | 'cposta', druh: 'podani' | 'stitky' = 'podani') => call<PostupStav>('postup:zapomen', portal, druh),
    zapnout: (portal: 'ppl' | 'cposta', on: boolean) => call<PostupStav>('postup:zapnout', portal, on)
  },
  /** Tiskárna štítků — systémová, Bluetooth, sériový port */
  tisk: {
    nastaveni: () => call<TiskNastaveni>('tisk:nastaveni'),
    ulozNastaveni: (patch: Partial<TiskNastaveni>) => call<TiskNastaveni>('tisk:ulozNastaveni', patch),
    tiskarny: () => call<TiskTiskarna[]>('tisk:tiskarny'),
    porty: () => call<string[]>('tisk:porty'),
    zkusebni: () => call<TiskVysledek>('tisk:zkusebni'),
    bleHledej: () => call<{ id: string; nazev: string; sluzba: string } | null>('tisk:bleHledej'),
    bleVyber: (id: string) => call<void>('tisk:bleVyber', id),
    historie: () => call<TiskUloha[]>('tisk:historie'),
    znovu: (id: string, start?: number) => call<TiskVysledek>('tisk:znovu', id, start),
    ukaz: (id: string) => call<void>('tisk:ukaz', id),
    /** Zkušební arch A4 — obrysy políček na obyčejný papír, kalibrace posunu */
    zkusebniArch: (arch: ArchId) => call<TiskVysledek>('tisk:zkusebniArch', arch),
    /** Kde na načatém archu začíná volné místo */
    nastavStart: (arch: ArchId, start: number) => call<TiskNastaveni>('tisk:nastavStart', arch, start),
    /** Jen telefon: výběr tiskárny AirPrint a zapomenutí uložené */
    vyberTiskarnu: () => call<{ vybrana: string } | null>('tisk:vyberTiskarnu'),
    zapomenTiskarnu: (url: string) => call<unknown>('tisk:zapomenTiskarnu', url)
  },

  /** Rozpoznání dopravců (23. 12.): druh dopravy z e-shopu → dopravce */
  dopravci: {
    seznam: () => call<DopravaRadek[]>('dopravci:seznam'),
    uloz: (nazev: string, p: DopravaPrirazeni | null) => call<DopravaRadek[]>('dopravci:uloz', nazev, p),
    upgates: () => call<{ pocet: number; poznamka: string; seznam: DopravaRadek[] }>('dopravci:upgates'),
    packeta: (obnovit = false) => call<PacketaDopravce[]>('dopravci:packeta', obnovit)
  },

  /** Štítky uložené u objednávek (23. 12.) */
  stitky: {
    stav: (codes: string[]) => call<Record<string, StitekObjednavky>>('stitky:stav', codes),
    /** Tisk štítku objednávky; `potreba: 'podani'` = bez API, je třeba podat přes administraci */
    /**
     * Štítky k objednávkám hned na tiskárnu. Co podle aplikace ještě není
     * podané, vrátí v `podat` — rozhraní se zeptá (`podat: true` založí,
     * `podano: true` = už podané, stáhnout z administrace).
     */
    tiskni: (codes: string[], volby: { start?: number; podat?: boolean; podano?: boolean; poznamky?: ApprovedNote[] } = {}) =>
      call<StitkyVysledek>('stitky:tiskni', codes, volby),
    /** Štítky do zásobníku (stáhnou se, vytisknou později najednou) */
    doZasobniku: (codes: string[], volby: { podat?: boolean; podano?: boolean; poznamky?: ApprovedNote[] } = {}) =>
      call<StitkyVysledek>('stitky:doZasobniku', codes, volby),
    zasobnik: () => call<ZasobnikPolozka[]>('stitky:zasobnik'),
    zeZasobniku: (codes: string[]) => call<ZasobnikPolozka[]>('stitky:zeZasobniku', codes),
    vyprazdni: () => call<ZasobnikPolozka[]>('stitky:vyprazdni'),
    tiskniZasobnik: (volby: { start?: number; kody?: string[] } = {}) => call<StitkyVysledek>('stitky:tiskniZasobnik', volby),
    ukaz: (code: string) => call<void>('stitky:ukaz', code),
    dopravce: (code: string) => call<DopravceId | null>('stitky:dopravce', code)
  },

  /**
   * Balíkovna přes Podání Online České pošty.
   *
   * Podání Online nemá pevný formát souboru: v konfiguraci importu se ke
   * každému poli napíše, ve kterém sloupci ho hledat. Pořadí sloupců je
   * proto v nastavení, ne v kódu.
   */
  balikovna: {
    setup: () => call<BalikovnaSetup>('balikovna:setup'),
    saveSetup: (next: Partial<BalikovnaSetup>) => call<BalikovnaSetup>('balikovna:saveSetup', next),
    /** Pole, která umí aplikace do souboru dát — pro nastavení pořadí */
    fields: () => call<{ key: string; label: string; hint: string }[]>('balikovna:fields'),
    rows: (codes: string[]) =>
      call<{ rows: any[]; skipped: { code: string; reason: string }[] }>('balikovna:rows', codes),
    export: (codes: string[], notes: ApprovedNote[] = [], ask = true) =>
      call<BalikovnaExport>('balikovna:export', codes, notes, ask),
    /** Otevře Podání Online; nahrání a odeslání zůstává na člověku */
    open: () => call<boolean>('balikovna:open'),
    /** Otevře import a vloží do něj soubor, jakmile se políčko objeví */
    openImport: (file: string) => call<{ filled: boolean; note: string }>('balikovna:import', file),
    /** API České pošty (B2B): zásilky a štítky na pozadí */
    apiNastaveni: () => call<CpostApiNastaveni>('balikovna:apiNastaveni'),
    apiUloz: (patch: Partial<CpostApiNastaveni> & { token?: string; tajne?: string }) => call<CpostApiNastaveni>('balikovna:apiUloz', patch),
    apiVyzkouset: () => call<string>('balikovna:apiVyzkouset'),
    apiOdeslat: (codes: string[], notes: ApprovedNote[] = [], start?: number) => call<CpostApiVysledek>('balikovna:apiOdeslat', codes, notes, start)
  },

  /** Odeslání vybraných objednávek: podle dopravce, způsob, co už je podané */
  odeslani: {
    plan: (codes: string[]) => call<OdeslaniPlan>('odeslani:plan', codes),
    stav: () => call<OdeslaniStav>('odeslani:stav')
  },

  /** Sledovací čísla zásilek, jejich stav a import do Upgates */
  sledovani: {
    seznam: (dni = 45) => call<SledovanaZasilka[]>('sledovani:seznam', dni),
    prehled: () => call<SledovaniPrehled>('sledovani:prehled'),
    nastaveni: () => call<SledovaniNastaveni>('sledovani:nastaveni'),
    ulozNastaveni: (patch: Partial<SledovaniNastaveni>) => call<SledovaniNastaveni>('sledovani:ulozNastaveni', patch),
    zkontroluj: (vyber?: { code: string; cislo: string }[]) =>
      call<{ zkontrolovano: number; doruceno: number; chyby: number }>('sledovani:zkontroluj', vyber),
    nastavCislo: (code: string, cislo: string, dopravce = '', puvodni = '') => call<SledovanaZasilka[]>('sledovani:nastavCislo', code, cislo, dopravce, puvodni),
    odeber: (code: string, cislo: string) => call<boolean>('sledovani:odeber', code, cislo),
    doUpgates: (kody?: string[]) => call<{ zpusob: 'api' | 'csv'; pocet: number; hotovo: boolean; poznamka: string }>('sledovani:doUpgates', kody),
    csv: (kody?: string[]) => call<{ soubor: string; pocet: number } | null>('sledovani:csv', kody)
  },

  /**
   * Konvertor médií.
   *
   * Obrázky převádí samo okno aplikace — Chromium má v sobě kodér WebP,
   * takže stačí plátno a `toBlob`. Hlavní proces jen čte a píše soubory
   * a u videa spouští ffmpeg.
   */
  /** Fotky produktů — knihovna po kódech (focení → Photoshop → web → e-shop) */
  fotky: {
    /** Jen telefon: fotka k produktu do sdílené složky, odkud si ji vezme knihovna */
    zTelefonu: (kod: string, odkud: 'fotak' | 'knihovna') => call<{ pridano: number; ceka: number }>('fotky:telefon', kod, odkud),
    telefonStav: () => call<{ ceka: number; sdileni: boolean }>('fotky:telefonStav'),
    prehled: (q: { hledat?: string; filtr?: string } = {}) => call<FotkyPrehled>('fotky:prehled', q),
    detail: (kod: string) => call<FotkyDetail>('fotky:detail', kod),
    nahled: (soubor: string, sirka = 320) => call<string>('fotky:nahled', soubor, sirka),
    precti: (soubor: string) => call<Uint8Array>('fotky:precti', soubor),
    upravit: (kod: string, nazvy: { role: FotkaRole; nazev: string }[]) =>
      call<{ otevreno: number; poznamka: string }>('fotky:upravit', kod, nazvy),
    zapisWeb: (kod: string, zdroj: string, bytes: Uint8Array) => call<FotkyDetail>('fotky:zapisWeb', kod, zdroj, bytes),
    poradi: (kod: string, poradi: string[], hlavni?: string) => call<FotkyDetail>('fotky:poradi', kod, poradi, hlavni),
    nahrat: (kod: string, nazvy?: string[]) =>
      call<{ filled: boolean; note: string; detail: FotkyDetail }>('fotky:nahrat', kod, nazvy),
    oznacNahrane: (kod: string, nazvy: string[], nahrano: boolean) =>
      call<FotkyDetail>('fotky:oznacNahrane', kod, nazvy, nahrano),
    vyhodit: (kod: string, role: FotkaRole, nazvy: string[]) => call<FotkyDetail>('fotky:vyhodit', kod, role, nazvy),
    pridat: (kod: string, role: FotkaRole, cesty: string[]) => call<FotkyDetail>('fotky:pridat', kod, role, cesty),
    ukazat: (kod: string, role?: FotkaRole) => call<boolean>('fotky:ukazat', kod, role),
    ukazatSoubor: (soubor: string) => call<boolean>('fotky:ukazatSoubor', soubor),
    nastaveni: () => call<FotkyNastaveni>('fotky:nastaveni'),
    ulozNastaveni: (patch: Partial<{ koren: string; photoshop: string }>) => call<FotkyNastaveni>('fotky:ulozNastaveni', patch),
    vybratKoren: () => call<FotkyNastaveni>('fotky:vybratKoren'),
    vybratSoubory: () => call<string[]>('fotky:vybratSoubory'),
    photoshop: () => call<string>('fotky:photoshop'),
    zaloha: (kody?: string[]) => call<FotkyZaloha>('fotky:zaloha', kody),
    stavZalohy: () => call<FotkyZaloha>('fotky:stavZalohy'),
    zastavZalohu: () => call<boolean>('fotky:zastavZalohu'),
    misto: () => call<Record<FotkaRole, number> & { celkem: number }>('fotky:misto'),
    autoZaloha: (zapnuto?: boolean) => call<boolean>('fotky:autoZaloha', zapnuto)
  },
  media: {
    setup: () => call<MediaSetup>('media:setup'),
    saveSetup: (patch: Partial<MediaSetup>) => call<MediaSetup>('media:saveSetup', patch),
    pick: (kind?: 'image' | 'video') => call<MediaFile[]>('media:pick', kind),
    /** Systémový výběr souborů s obsahem (místo <input type="file">, viz vyberSoubory.ts) */
    vyber: (volby: { accept?: string; multiple?: boolean; nazev?: string }) =>
      call<{ name: string; path: string; type: string; data: Uint8Array }[]>('soubory:vyber', volby),
    /** Výběr souborů: kde začne, kudy se otevírá (Nastavení → Sync) */
    vyberNastaveni: () => call<VyberNastaveni>('soubory:nastaveni'),
    ulozVyberNastaveni: (patch: Partial<VyberNastaveni>) => call<VyberNastaveni>('soubory:ulozNastaveni', patch),
    vyberZacatek: () => call<VyberNastaveni>('soubory:zacatek'),
    zkusVyber: () => call<{ vysledek: string; sekund: number; zpusob: string }>('soubory:zkusit'),
    vyberDenik: () => call<string>('soubory:denik'),
    /** Přetažené soubory — z okna přijdou jen cesty */
    add: (paths: string[]) => call<MediaFile[]>('media:add', paths),
    read: (file: string) => call<Uint8Array>('media:read', file),
    write: (name: string, bytes: Uint8Array) =>
      call<{ file: string; size: number }>('media:write', name, bytes),
    outDir: () => call<string>('media:outDir'),
    reveal: (file: string) => call<boolean>('media:reveal', file),
    /** Je v počítači ffmpeg; bez něj se video převést nedá */
    ffmpeg: () => call<MediaTool>('media:ffmpeg'),
    ffmpegPath: (value: string) => call<string>('media:ffmpegPath', value),
    video: (file: string) => call<MediaResult>('media:video', file),
    stop: () => call<boolean>('media:stop'),

    /**
     * Hlídané složky pro focení.
     *
     * Hlavní proces složku hlídá a hlásí novou fotku událostí
     * `media:incoming`; převod dělá okno, protože kodér WebP je v Chromiu.
     */
    watches: () => call<MediaWatch[]>('media:watches'),
    watchAdd: () => call<MediaWatch[]>('media:watchAdd'),
    watchSave: (id: string, patch: Partial<MediaWatch>) =>
      call<MediaWatch[]>('media:watchSave', id, patch),
    watchRemove: (id: string) => call<MediaWatch[]>('media:watchRemove', id),
    /** Nejnovější fotka ve složce — podle ní se nastavuje ořez pro celou dávku */
    watchNewest: (dir: string) => call<MediaFile | null>('media:watchNewest', dir),
    watchLog: () => call<MediaLogRow[]>('media:watchLog'),
    watchNote: (row: MediaLogRow) => call<MediaLogRow[]>('media:watchNote', row),
    writeBeside: (source: string, subfolder: string, bytes: Uint8Array) =>
      call<{ file: string; size: number; skipped: boolean }>(
        'media:writeBeside', source, subfolder, bytes),

    /**
     * Fotky produktů z e-shopu.
     *
     * Stažení originálů a nahrání do administrace dělá hlavní proces;
     * převod do WebP okno, protože kodér je v Chromiu. Proto je to na tři
     * kroky — `productFetch`, převod, `productSave` — a ne jedno volání.
     */
    products: (q: MediaProductQuery) => call<MediaProductPage>('media:products', q),
    productStats: () =>
      call<{ total: number; webp: number; todo: number; empty: number }>('media:productStats'),
    /** `urls` vybírá jen některé fotky; hlavní proces je ověří proti feedu */
    productFetch: (code: string, urls: string[]) =>
      call<{ files: MediaFile[]; urls: string[]; skipped: string[]; dir: string }>(
        'media:productFetch', code, urls),
    productSave: (code: string, name: string, bytes: Uint8Array) =>
      call<{ file: string; size: number }>('media:productSave', code, name, bytes),
    productUpload: (code: string, files: string[]) =>
      call<MediaUpload>('media:productUpload', code, files),
    productReveal: (code: string) => call<boolean>('media:productReveal', code),
    /**
     * Vlastní nastavení převodu u jednoho produktu.
     *
     * `null` znamená „platí obecné". Je to jiný stav než uložené nastavení,
     * které se obecnému náhodou rovná — u toho druhého by se změna obecného
     * nastavení tiše neprojevila.
     */
    productSetup: (code: string) => call<MediaProductSetup | null>('media:productSetup', code),
    productSetupSave: (code: string, value: MediaProductSetup | null) =>
      call<MediaProductSetup | null>('media:productSetupSave', code, value)
  },

  /**
   * Naplánované náhrady textů na e-shopu.
   *
   * Každý zásah plán rovnou vystaví na web — kdyby se to rozdělilo na
   * „ulož" a „publikuj", byla by v aplikaci změna, o které si člověk myslí,
   * že platí, a na webu by nebyla.
   */
  /** Modely AI pro jednotlivé úlohy a hlídání novějších verzí */
  modely: {
    stav: () => call<StavModelu>('modely:stav'),
    nastav: (uloha: string, model: string) => call<StavModelu>('modely:nastav', uloha, model),
    zkontroluj: () => call<StavModelu>('modely:zkontroluj'),
    odloz: (uloha: string, model: string) => call<StavModelu>('modely:odloz', uloha, model),
    videno: () => call<StavModelu>('modely:videno')
  },
  webtexts: {
    state: () => call<WebTextsState>('webtexts:state'),
    /** Při otevření modulu: natáhnout, co je opravdu na webu */
    load: () => call<WebTextsState>('webtexts:load'),
    save: (plan: Partial<WebPlan>) => call<WebTextsState>('webtexts:save', plan),
    remove: (id: string) => call<WebTextsState>('webtexts:delete', id),
    toggle: (id: string, off: boolean) => call<WebTextsState>('webtexts:toggle', id, off),
    clashes: (plan: Partial<WebPlan>) => call<WebClash[]>('webtexts:clashes', plan),
    /** Zkrátí konec dřívějších změn na minutu před začátkem té nové */
    shorten: (id: string, ids: string[]) => call<WebTextsState>('webtexts:shorten', id, ids),
    /**
     * Překlad rozepsaných českých textů do slovenštiny a angličtiny.
     *
     * Posílají se všechny naráz, aby v nich model držel stejný tón a stejná
     * slova — po jednom by z toho byly nezávislé překlady.
     */
    translate: (texts: string[]) => call<{ sk: string; en: string }[]>('webtexts:translate', texts),
    /** Slovenská a anglická adresa k české stránce; `via` = odkud se vzala */
    href: (cz: string) => call<{ sk: string; en: string; skVia: string; enVia: string }>('webtexts:href', cz),
    /** Garance doručení do Vánoc — platí každý rok, proto stojí mimo plán */
    season: (next: Partial<WebSeason>) => call<WebTextsState>('webtexts:season', next),
    /** Odznaky u dopravců v košíku */
    saveBadge: (badge: Partial<WebBadge>) => call<WebTextsState>('webtexts:saveBadge', badge),
    deleteBadge: (id: string) => call<WebTextsState>('webtexts:deleteBadge', id),
    toggleBadge: (id: string, off: boolean) => call<WebTextsState>('webtexts:toggleBadge', id, off),
    saveCarriers: (list: WebCarrier[]) => call<WebTextsState>('webtexts:carriers', list),
    carriersFromPage: (html: string) =>
      call<{ state: WebTextsState; added: number; found: number }>('webtexts:carriersFromPage', html),
    carriersFromAdmin: () =>
      call<{ state: WebTextsState; added: number; found: number }>('webtexts:carriersFromAdmin'),
    publish: () => call<WebTextsState>('webtexts:publish'),
    config: (next: Partial<WebTextsConfig> & { key?: string }) =>
      call<WebTextsConfig>('webtexts:config', next)
  },

  /**
   * Zkušební kabina — jak produkty vypadají na modelu.
   *
   * Generování vrstev stojí peníze, proto jsou tři oddělené cesty:
   * jedna vrstva, celá postava, a zástupná kresba zadarmo. Náhled
   * nekreslí okno, ale **tentýž skript**, který běží na e-shopu.
   */
  zk: {
    prehled: () => call<ZkPrehled>('zk:prehled'),
    vrstvy: (postava: string) => call<ZkVrstvaProOkno[]>('zk:vrstvy', postava),
    kroky: (postava: string) => call<ZkKrokProOkno[]>('zk:kroky', postava),
    generujPostavu: (postava: string) => call<unknown>('zk:generuj-postavu', postava),
    generujVrstvu: (postava: string, typ: ZkVrstvaTyp, varianta: string) =>
      call<ZkVrstvaProOkno>('zk:generuj-vrstvu', postava, typ, varianta),
    generujVse: (postava: string, jenChybejici: boolean, rozsah: 'zakladni' | 'vse' = 'zakladni') =>
      call<{ hotovo: number; nesedi: number; potize: string[] }>('zk:generuj-vse', postava, jenChybejici, rozsah),
    ukazka: (postava: string) => call<{ hotovo: number; nesedi: string[] }>('zk:ukazka', postava),
    ukazkaVse: () => call<{ hotovo: number; nesedi: string[] }>('zk:ukazka-vse'),
    schval: (postava: string, typ: ZkVrstvaTyp, varianta: string, ano: boolean) =>
      call<void>('zk:schval', postava, typ, varianta, ano),
    zadani: (klic: string, text: string) => call<void>('zk:zadani', klic, text),
    zadaniZpet: (klic: string) => call<void>('zk:zadani-zpet', klic),
    nastaveni: () => call<ZkNastaveni>('zk:nastaveni'),
    nastav: (co: Partial<{
      klic: string; model: string; strop: number; kvalita: string; maska: boolean; kontrolaAi: boolean;
      kategorie: Record<string, Record<string, string>>; ksandyDil: number;
      vyber: { detail?: string[]; karta?: string[]; kartaObrazek?: string[]; souvisejici?: string[] };
    }>) => call<void>('zk:nastav', co),
    kontakt: (co: { text: string; telefon: string; mail: string }) => call<void>('zk:kontakt', co),
    katalog: (sAi: boolean, sBarvami: boolean) =>
      call<{ zarazeno: number; obarveno: number; nezarazeno: number; rozpoznano: number; chybaRozpoznani: string }>('zk:katalog', sAi, sBarvami),
    /** AI pozná, co je na fotkách produktu, a vezme látku každého kusu (průběh: „zk:katalog-krok"). */
    rozpoznej: (kod: string) =>
      call<{ kod: string; kusu: number; poznamky: string[]; kontrola: string }>('zk:rozpoznej', kod),
    /** ZIP s podklady k revizi (vrstvy, body, vzorky, spustitelná kabina) — null = zrušeno. */
    revizeExport: (moznosti: { postavy: string[]; fotky: boolean }) =>
      call<{ soubor: string; souboru: number; megabajtu: number } | null>('zk:revize-export', moznosti),
    revizeImport: () =>
      call<{ vrstev: number; vzorku: number; produktu: number; kotev: number; preskoceno: string[] } | null>('zk:revize-import'),
    /** Produkty vykreslené na modelu (AI podle fotky, šablona jako vodítko). */
    vykresleni: () => call<ZkVykresleniProOkno[]>('zk:vykresleni'),
    vykresleniOdhad: (rozsah: 'chybi' | 'vse') => call<{ kusu: number; usd: number; zdarma?: number }>('zk:vykresleni-odhad', rozsah),
    vykresli: (rozsah: 'chybi' | 'vse', kody?: string[], bezAi = false) =>
      call<{ hotovo: number; nesedi: number; chyb: number; posledniChyba: string; preskoceno?: number; overeno?: number; neoverena?: number }>('zk:vykresli', rozsah, kody ?? [], bezAi),
    vykresleniStav: (kod: string, cast: number, postava: string, stav: 'schvaleno' | 'zamitnuto' | 'hotovo') =>
      call<void>('zk:vykresleni-stav', kod, cast, postava, stav),
    /** Šablona dokreslená AI realisticky — jednou za postavu, látka dál z fotky. */
    realisticka: (postava: string, typ: string, varianta: string) =>
      call<{ ok: boolean; potiz: string; nahled: string }>('zk:realisticka', postava, typ, varianta),
    realistickaNavrh: (postava: string, typ: string, varianta: string, co: 'pouzij' | 'zahod') =>
      call<void>('zk:realisticka-navrh', postava, typ, varianta, co),
    realistickeOdhad: (postava?: string) => call<{ kusu: number; usd: number }>('zk:realisticke-odhad', postava ?? ''),
    realistickeVse: (postava?: string) =>
      call<{ hotovo: number; navrhu: number; chyb: number; posledniChyba: string }>('zk:realisticke-vse', postava ?? ''),
    rozpoznejVse: (rozsah: 'nove' | 'sady' | 'vse', kody?: string[]) =>
      call<{ hotovo: number; chyb: number; posledniChyba: string }>('zk:rozpoznej-vse', rozsah, kody ?? []),
    /** Kolik produktů ještě nemá AI přípravu (rozpoznání s měřením vzoru). */
    kPriprave: () => call<number>('zk:k-priprave'),
    /** Fronta ke schválení: celý katalog, jen to podstatné na seznam. */
    fronta: () => call<ZkFrontaRadek[]>('zk:fronta'),
    /** Schválit / zrušit schválení / zamítnout produkt i všechny jeho kresby. */
    schvalProdukt: (kod: string, co: 'schvalit' | 'zrusit' | 'zamitnout') => call<void>('zk:schval-produkt', kod, co),
    /** Kolik kusů kreslit naráz (bez hodnoty jen přečte). */
    soubezne: (n?: number) => call<number>('zk:soubezne', n),
    produktDetail: (kod: string) => call<ZkProduktRadek | null>('zk:produkt-detail', kod),
    poznamka: (kod: string, text: string) => call<string>('zk:poznamka', kod, text),
    /** Jak se výrobek kreslí ('' = automaticky). */
    zpusob: (kod: string, z: string) => call<string>('zk:zpusob', kod, z),
    /** Do kabiny jen schválené produkty (bez hodnoty jen přečte). */
    jenSchvalene: (hodnota?: boolean) => call<boolean>('zk:jen-schvalene', hodnota),
    /** Produkt na modelu, jak ho uvidí zákazník — pro schvalování. */
    nahledProduktu: (kod: string, postava?: string, vyska?: number) =>
      call<{ obraz: string; postava: string; vykresleno: boolean }>('zk:nahled-produktu', kod, postava ?? '', vyska ?? 0),
    produkty: (limit?: number) => call<ZkProduktRadek[]>('zk:produkty', limit ?? 300),
    produkt: (kod: string, co: Partial<{ typ: ZkVrstvaTyp | ''; varianta: string; hex: string; schvaleno: boolean; meritko: number }>) =>
      call<void>('zk:produkt', kod, co),
    /** Látka z nahrané fotky — `cast` −1 je hlavní kus, jinak kus sady. */
    /** Fotka pro kabinu (vzor, detail), kterou nahrál člověk — vrací všechny vlastní fotky výrobku. */
    /** Schválenou kresbu výrobku přizpůsobit nové šabloně (bez kreslení). */
    prizpusobit: (kod: string) => call<number>('zk:prizpusobit', kod),
    /** Všem schváleným kresbám ze starší šablony přizpůsobí kresbu (nic se nekreslí). */
    prizpusobitVse: () => call<{ produktu: number; kreseb: number }>('zk:prizpusobit-vse'),
    /** Pro koho výrobek je: dospely, dite, kojenec, dite+kojenec, dospely+dite; '' = automaticky. */
    veky: (kod: string, volba: string) => call<string>('zk:veky', kod, volba),
    /** Prodej z kabiny: sleva za kusy, doprava zdarma, vzhled e-mailem a připomínky. */
    prodej: () => call<KabinaProdejStav>('zk:prodej'),
    prodejUloz: (co: Partial<KabinaProdej>) => call<KabinaProdej>('zk:prodej-uloz', co),
    prodejResend: (klic: string) => call<KabinaProdejStav>('zk:prodej-resend', klic),
    prodejSupabase: (co: { url?: string; anonKey?: string; tajny?: string }) => call<KabinaProdejStav>('zk:prodej-supabase', co),
    prodejZpracuj: () => call<{ odeslano: number; chyba: string | null; stav: KabinaProdejStav }>('zk:prodej-zpracuj'),
    prodejTest: (komu: string, krok: number, jazyk: string) => call<void>('zk:prodej-test', komu, krok, jazyk),
    fotkaPridat: (kod: string, data: string) => call<{ id: string; obraz: string }[]>('zk:fotka-pridat', kod, data),
    fotkaSmazat: (kod: string, id: string) => call<{ id: string; obraz: string }[]>('zk:fotka-smazat', kod, id),
    /** Kontrola AI u vykreslených výrobků bez nového kreslení (prázdné = všechny bez platné kontroly). */
    kontrolaAi: (kody?: string[]) =>
      call<{ overeno: number; neoverena: number; chyb: number; posledniChyba: string }>('zk:kontrola-ai', kody ?? []),
    latka: (kod: string, cast: number, data: string) =>
      call<{ hex: string; vzorek: string }>('zk:latka', kod, cast, data),
    nahled: () => call<ZkNahled>('zk:nahled'),
    vzhledy: () => call<{ id: string; nazev: string; text: string; kdy: string }[]>('zk:vzhledy'),
    vzhledUloz: (id: string, nazev: string, text: string) => call<void>('zk:vzhled-uloz', id, nazev, text),
    vzhledSmaz: (id: string) => call<void>('zk:vzhled-smaz', id),
    /* Vystavení trvá minuty — okno mezitím poslouchá „zk:vystav-krok" */
    vystav: () => call<{
      kdy: string; skript: string; zdroj: string; zavadec: string;
      nahranych: number; preskocenych: number; megabajtu: number;
      webp: boolean; smazanych: number; uklidChyba?: string;
    }>('zk:vystav'),
    zavadec: () => call<{ kod: string; skript: string; kdy: string }>('zk:zavadec'),
    /** Synchronizace kabiny s ostatními počítači; průběh chodí jako „zk:sync-krok", konec „zk:synchronizovano" */
    sync: () => call<{
      kdy: string; stazeno: number; odeslano: number; souboruStazeno: number; souboruOdeslano: number; bezZmen: boolean;
    } | null>('zk:sync'),
    syncStav: () => call<{ zapnuto: boolean; kdy: string; pripraveno: boolean; chyba: string }>('zk:sync-stav'),
    syncZapni: (zapnout: boolean) => call<{ zapnuto: boolean; kdy: string; pripraveno: boolean; chyba: string }>('zk:sync-zapni', zapnout),
    /** Jeden levný obrázek (kolem centu) na ověření klíče, modelu a průhlednosti */
    zkouska: () => call<ZkZkouskaModelu>('zk:zkouska'),
    /** Body pro šablony zboží a náhled, na kterém se dají posunout */
    kotvy: (postava: string, velky = false) => call<ZkKotvy | null>('zk:kotvy', postava, velky),
    kotvyUloz: (postava: string, rucne: {
      limec?: [number, number]; pas?: number; kapsa?: [number, number]; ramena?: number; spony?: number;
    } | null, velky = false) => call<ZkKotvy | null>('zk:kotvy-uloz', postava, rucne, velky),
    /** Doplňky nakreslené s body z tahu (nic se neukládá) — živý náhled v editoru bodů. */
    kotvyZive: (postava: string, docasne: {
      limec?: [number, number]; pas?: number; kapsa?: [number, number]; ramena?: number; spony?: number;
    }, velky = false) => call<ZkZivaVrstva[]>('zk:kotvy-zive', postava, docasne, velky),
    /** Výrobek, jak je nakreslený na postavě — v editoru bodů místo šablony. */
    kotvyVyrobek: (postava: string, kod: string, velky = false) => call<ZkZivaVrstva[]>('zk:kotvy-vyrobek', postava, kod, velky),
    /** Čára ořezu kapesníčku pod klopou (díly postavy), null = bez ořezu. */
    orezKapesnicku: (postava: string, cara: ZkOrezCara | null) => call<ZkOrezCara | null>('zk:orez-kapesnicku', postava, cara)
  },

  /**
   * Bannery na úvodní stránce.
   *
   * Stejné uspořádání jako u textů na webu a ze stejného důvodu: každý
   * zásah sadu rovnou vystaví, aby v aplikaci nezůstalo něco, o čem si
   * člověk myslí, že na e-shopu visí.
   */
  banners: {
    state: () => call<BannersState>('banners:state'),
    load: () => call<BannersState>('banners:load'),
    save: (set: Partial<BannerSet>) => call<BannersState>('banners:save', set),
    remove: (id: string) => call<BannersState>('banners:delete', id),
    /** Kopie celé sady i s dlaždicemi a odkazy; zakládá se vypnutá */
    copy: (id: string) => call<BannersState>('banners:copy', id),
    toggle: (id: string, off: boolean) => call<BannersState>('banners:toggle', id, off),
    clashes: (set: Partial<BannerSet>) => call<BannerClash[]>('banners:clashes', set),
    shorten: (id: string, ids: string[]) => call<BannersState>('banners:shorten', id, ids),
    /** Doplní slovenštinu a angličtinu do celé sady naráz, texty i odkazy */
    /** `ids` = jen tyhle bannery (`links` = odkazy); `onlyEmpty` = jen prázdná políčka */
    translate: (set: Partial<BannerSet>, scope: { ids?: string[]; onlyEmpty?: boolean } = {}) =>
      call<BannerSet>('banners:translate', set, scope),
    /** Kam povede český odkaz v ostatních trzích — hned při psaní */
    href: (cz: string) =>
      call<{ sk: string; en: string; skVia: string; enVia: string }>('banners:href', cz),
    /** Která sada se zapeče do skriptu jako záloha pro výpadek úložiště */
    fallback: (id: string) => call<BannersState>('banners:fallback', id),
    /** Hotové WebP bajty do úložiště; vrací veřejnou adresu fotky */
    upload: (name: string, bytes: number[]) => call<string>('banners:upload', name, bytes),
    /** Zobrazení a prokliky bannerů z Google Analytics; `null`, když Analytics není napojené. */
    stats: (days = 28, force = false) => call<{
      at: string; days: number; error: string | null;
      rows: { id: string; name: string; views: number; clicks: number; ctr: number | null }[];
    } | null>('banners:stats', days, force),
    /** Video k banneru (webm/mp4) na e-shop tak, jak je — nepřevádí se */
    /*
     * Bajty jdou jako Uint8Array, ne jako pole čísel: záběr z telefonu má
     * desítky megabajtů a pole čísel z něj by v paměti zabralo osminásobek.
     */
    uploadVideo: (name: string, bytes: Uint8Array) => call<{
      video: string; videoAlt: string; poster: number[] | null; note: string;
    }>('banners:video', name, bytes),
    /** Návrhy jednoduché černé ikonky podle názvu odkazu; vybírá se z variant */
    icons: (label: string, hint: string) =>
      call<{ url: string; note: string }[]>('banners:icon', label, hint),
    /**
     * Adresa stránky s náhledem — tentýž skript, jaký poběží na webu.
     *
     * Vrací se adresa, ne HTML: kód vložený přímo ve stránce okno aplikace
     * spustit nesmí a náhled by zůstal prázdný.
     */
    preview: (set: Partial<BannerSet>, lang: string) =>
      call<string>('banners:preview', set, lang),
    publish: () => call<BannersState>('banners:publish'),
    /**
     * Odložené sady — šablona i záloha v jednom.
     *
     * Sada se vystavením přepíše a stará verze je pryč; loňská vánoční
     * kampaň se přitom příští rok hodí. Odložená sada leží jen v aplikaci
     * a na web se nevystavuje.
     */
    templates: () => call<BannerTemplate[]>('banners:templates'),
    saveTemplate: (set: Partial<BannerSet>, name: string) =>
      call<BannerTemplate[]>('banners:template-save', set, name),
    dropTemplate: (id: string) => call<BannerTemplate[]>('banners:template-drop', id),
    useTemplate: (id: string) => call<BannersState>('banners:template-use', id),
    exportTemplates: () => call<string>('banners:template-export'),
    importTemplates: (text: string) => call<BannerTemplate[]>('banners:template-import', text)
  },

  /**
   * Přihlášení do cizích administrací.
   *
   * Heslo se ukládá zašifrované systémovým trezorem a ven se neposílá —
   * rozhraní se dozví jen to, že uložené je.
   */
  logins: {
    list: () => call<PortalLogin[]>('logins:list'),
    /** `extra` je třetí údaj, který chce jen některá administrace (PPL: identifikace firmy) */
    save: (id: string, next: { user?: string; password?: string; auto?: boolean; extra?: string }) =>
      call<PortalLogin[]>('logins:save', id, next)
  },

  /**
   * Čtečka kódů fotoaparátem — jen v aplikaci na telefonu.
   *
   * Hledáček zůstane otevřený a kódy chodí po jednom událostí `scan:code`;
   * rozhraní na každý odpoví krátkou větou, která se ukáže přímo v hledáčku.
   */
  scan: {
    available: () => call<boolean>('scan:available'),
    /**
     * `panel` otevře menší hledáček přilepený nahoru, aby pod ním zůstal
     * vidět seznam — při balení se odškrtává proti němu. Vrací, kolik bodů
     * shora hledáček zabírá, ať si rozhraní udělá místo.
     */
    start: (opts?: { panel?: boolean; qty?: boolean }) =>
      call<{ panel: number }>('scan:start', opts ?? {}),
    stop: () => call<boolean>('scan:stop'),
    feedback: (text: string, ok = true) => call<boolean>('scan:feedback', text, ok),
    /** Kolik kusů přidá další načtení — číslo v počítadle hledáčku. */
    count: (n: number) => call<boolean>('scan:count', n)
  },

  /**
   * Upozornění na telefon přes ntfy. Push přímo do vlastní aplikace by
   * znamenal placený účet u Applu, tohle je zdarma a bez registrace.
   */
  /** Hlídač pošty a chatu v Supabase (src/main/hlidac.ts) */
  hlidac: {
    stav: () => call<HlidacStav>('hlidac:stav'),
    nainstaluj: (token: string) => call<HlidacStav>('hlidac:nainstaluj', token),
    podklady: () => call<{ sql: string; kod: string; klic: string; url: string; ref: string }>('hlidac:podklady'),
    propoj: () => call<HlidacStav>('hlidac:propoj'),
    apns: (p: { p8: string; keyId: string; teamId: string }) => call<HlidacStav>('hlidac:apns', p),
    vypni: () => call<{ sql: string }>('hlidac:vypni'),
    test: () => call<{ ok: boolean; push: number; ntfy: boolean; chyba: string }>('hlidac:test')
  },

  notify: {
    /** Nový náhodný název tématu — je zároveň heslo, tak ať se nedá uhodnout */
    topic: () => call<string>('notify:topic'),
    test: (server: string, topic: string) =>
      call<{ ok: boolean; error?: string }>('notify:test', server, topic),
    /** SQL k vložení do Supabase, aby chat upozorňoval sám od sebe */
    chatSql: (server: string, topic: string) => call<string>('notify:chatSql', server, topic)
  },

  quota: {
    get: (accountId: number) => call<{ used: number; limit: number } | null>('quota:get', accountId),
    /**
     * Úklid schránky: najde na serveru staré velké zprávy. Nic nemaže —
     * jen řekne, co by šlo uvolnit.
     */
    scan: (accountId: number, olderThanDays: number, minSizeKb: number) =>
      call<CleanupScan>('mail:cleanupScan', accountId, olderThanDays, minSizeKb),
    /** Stáhne vybrané zprávy k sobě a teprve pak je smaže ze serveru. */
    clean: (accountId: number, items: CleanupItem[]) =>
      call<{ done: number; failed: number; freed: number; errors: string[] }>(
        'mail:cleanupRun', accountId, items)
  },
  shell: {
    openUrl: (url: string) => call<void>('shell:openUrl', url)
  },
  appsync: {
    get: () => call<{ folder: string | null; enabled: boolean; lastRun: string | null; lastResult: string | null }>('appsync:get'),
    save: (cfg: { folder?: string | null; enabled?: boolean }) =>
      call<{ folder: string | null; enabled: boolean; lastRun: string | null; lastResult: string | null }>('appsync:save', cfg),
    run: () => call<string>('appsync:run'),
    pickFolder: () => call<string | null>('appsync:pickFolder')
  },
  files: {
    openAttachment: (p: string) => call<void>('files:openAttachment', p),
    showInFolder: (p: string) => call<void>('files:showInFolder', p),
    pickAttachments: () => call<string[]>('files:pickAttachments'),
    pickImage: () => call<string | null>('files:pickImage'),
    readAsDataUrl: (p: string) => call<string>('files:readAsDataUrl', p),
    saveTempImage: (name: string, base64: string) => call<string>('files:saveTempImage', name, base64)
  },
  stats: {
    categories: (accountId: number) =>
      call<Record<string, { cnt: number; unseen: number }>>('stats:categories', accountId)
  },
  /** Instagram — vícejazyčné publikování */
  ig: {
    overview: () => call<IgOverview>('ig:overview'),
    saveConnection: (p: {
      appId?: string; appSecret?: string; storageUrl?: string; storageBucket?: string;
      storageKey?: string; callbackUrl?: string; autoSync?: boolean;
    }) => call<IgOverview>('ig:saveConnection', p),
    /** Nahraje návratovou stránku do úložiště a vrátí její adresu pro Meta aplikaci */
    installCallback: () => call<string>('ig:installCallback'),
    testStorage: () => call<string>('ig:testStorage'),

    connect: (lang: string) => call<string>('ig:connect', lang),
    /** Přidá účet pro trh; `needsLogin` = je potřeba projít přihlášením v prohlížeči */
    addMarket: (lang: string) => call<{
      saved?: any;
      pick?: { igUserId: string; username: string; pageName: string }[];
      needsLogin?: boolean;
    }>('ig:addMarket', lang),
    connectToken: (lang: string, token: string) =>
      call<{ saved?: any; pick?: { igUserId: string; username: string; pageName: string }[] }>('ig:connectToken', lang, token),
    /** Dokončení přihlášení z adresy zkopírované z prohlížeče */
    pasteCallback: (url: string) =>
      call<{ saved?: any; pick?: { igUserId: string; username: string; pageName: string }[] }>('ig:pasteCallback', url),
    finishConnect: (igUserId: string) => call<any>('ig:finishConnect', igUserId),
    disconnect: (id: number) => call<void>('ig:disconnect', id),
    setSource: (id: number) => call<void>('ig:setSource', id),
    /** Zveřejňovat obsah i na Facebook stránce daného účtu */
    setShareFb: (id: number, value: boolean) => call<void>('ig:setShareFb', id, value),
    limit: (id: number) => call<{ used: number; cap: number } | null>('ig:limit', id),

    markets: () => call<IgMarket[]>('ig:markets'),
    saveMarket: (m: IgMarket) => call<IgMarket[]>('ig:saveMarket', m),
    deleteMarket: (lang: string) => call<IgMarket[]>('ig:deleteMarket', lang),
    brand: () => call<IgBrand>('ig:brand'),
    saveBrand: (b: Partial<IgBrand>) => call<IgBrand>('ig:saveBrand', b),

    feed: (limit = 60, offset = 0) => call<IgSourcePost[]>('ig:feed', limit, offset),
    sync: (full = false) => call<number>('ig:sync', full),
    /** Náhled příspěvku (stažený z Instagramu a uložený na disk) */
    thumb: (sourcePostId: number) => call<string | null>('ig:thumb', sourcePostId),
    createFromSource: (sourcePostId: number) => call<IgPost>('ig:createFromSource', sourcePostId),

    pickMedia: () => call<string[]>('ig:pickMedia'),
    preview: (file: string) => call<string | null>('ig:preview', file),
    createDraft: (files: string[], brief: string, mediaNote: string) =>
      call<IgPost>('ig:createDraft', files, brief, mediaNote),
    updateDraft: (postId: number, patch: { brief?: string; mediaNote?: string; files?: string[] }) =>
      call<IgPost>('ig:updateDraft', postId, patch),
    post: (id: number) => call<IgPost | null>('ig:post', id),
    drafts: () => call<IgPost[]>('ig:drafts'),
    deletePost: (id: number) => call<void>('ig:deletePost', id),
    warnings: (postId: number) => call<string[]>('ig:warnings', postId),

    generate: (postId: number, langs: string[]) => call<IgPost>('ig:generate', postId, langs),
    /** Prázdné popisky k ručnímu napsání */
    blankCaptions: (postId: number, langs: string[]) => call<IgPost>('ig:blankCaptions', postId, langs),
    chooseVariant: (captionId: number, index: number) => call<void>('ig:chooseVariant', captionId, index),
    editCaption: (captionId: number, text: string) => call<void>('ig:editCaption', captionId, text),
    publish: (captionId: number, at?: string | null, channels?: IgChannels) =>
      call<number>('ig:publish', captionId, at ?? null, channels),
    publishPost: (postId: number, at?: string | null, force = false, channels?: IgChannels) =>
      call<{ queued: number; skipped: string[] }>('ig:publishPost', postId, at ?? null, force, channels),
    /** Zkusí znovu jen sdílení na Facebook stránku */
    retryFacebook: (jobId: number) => call<void>('ig:retryFacebook', jobId),
    /** Zahodí uložený přístup a otevře přihlášení znovu (kvůli novým oprávněním) */
    relogin: (lang: string) => call<string>('ig:relogin', lang),

    /**
     * Plánovač příspěvků na měsíc.
     *
     * Návrh se vrací, **neukládá**: dá se přečíst, přehodit a vyhodit,
     * a teprve pak se z něj stanou rozdělané příspěvky.
     */
    planSetup: () => call<IgPlanSetup>('ig:planSetup'),
    savePlanSetup: (value: IgPlanSetup) => call<IgPlanSetup>('ig:savePlanSetup', value),
    planPropose: () => call<IgPlanProposal[]>('ig:planPropose'),
    planAccept: (items: IgPlanProposal[]) => call<number>('ig:planAccept', items),
    planned: (from: string, to: string) => call<IgPlanned[]>('ig:planned', from, to),
    planMove: (id: number, at: string) => call<void>('ig:planMove', id, at),
    /* Jeden příspěvek na teď — prázdné přání znamená „vyber téma sám" */
    proposeOne: (wish: string) => call<IgPlanProposal>('ig:proposeOne', wish),
    /* Návrh na teď se rovnou založí jako rozdělaný příspěvek — vrací jeho id */
    acceptOne: (item: IgPlanProposal) => call<number>('ig:acceptOne', item),
    /* Tažení v seznamu rozdělaných prohodí dva termíny */
    planSwap: (a: number, b: number) => call<void>('ig:planSwap', a, b),
    approve: (id: number, on: boolean) => call<IgPost | null>('ig:approve', id, on),
    alerts: () => call<IgAlert[]>('ig:alerts'),
    /** Jen telefon: plán i s texty a náhledy ke schválení */
    keSchvaleni: () => call<IgKeSchvaleni[]>('ig:keSchvaleni'),
    skrytAlerty: (items: { postId: number; kind: string; at: string }[]) => call<void>('ig:skrytAlerty', items),
    hromadne: (ids: number[], akce: 'preplanovat' | 'posunout' | 'schvalit' | 'vyslo' | 'smazat', arg?: { at?: string; dny?: number }) =>
      call<IgHromadne>('ig:hromadne', ids, akce, arg ?? {}),
    doplnTexty: (ids: number[]) => call<IgHromadne>('ig:doplnTexty', ids),
    volneTerminy: (kolik: number) => call<string[]>('ig:volneTerminy', kolik),
    /** Fotky k produktům: knihovna, e-shop, kabina */
    produktFotky: (kody: string[]) => call<IgProduktFotka[]>('ig:produktFotky', kody),
    /** Vybrané fotky jako soubory pro příspěvek (JPEG/PNG) */
    pripravFotky: (polozky: IgProduktFotka[]) => call<string[]>('ig:pripravFotky', polozky),
    /** Navrhne a založí příspěvek o produktu nebo skupině; vrací číslo příspěvku */
    zProduktu: (q: { kody?: string[]; skupina?: IgSkupina; kategorie?: string; prani?: string }) => call<number>('ig:zProduktu', q),
    vytvorObrazky: (q: { postId?: number | null; fotky: IgProduktFotka[]; zadani?: string; pocet?: number; format?: string }) =>
      call<IgObrazekVysledek>('ig:vytvorObrazky', q),
    obrazkyStav: () => call<{ usd: number; strop: number; kusu: number; cena: number; klic: boolean }>('ig:obrazkyStav'),
    obrazkyStrop: (usd: number) => call<{ usd: number; strop: number; kusu: number; cena: number; klic: boolean }>('ig:obrazkyStrop', usd),

    jobs: () => call<IgJob[]>('ig:jobs'),
    cancelJob: (id: number) => call<void>('ig:cancelJob', id),
    retryJob: (id: number) => call<void>('ig:retryJob', id),
    runQueue: () => call<void>('ig:runQueue'),
    refreshTokens: () => call<{ refreshed: number; failed: string[] }>('ig:refreshTokens'),

    /* Střih videa s titulky */
    video: (postId: number) => call<VidProjekt>('ig:video', postId),
    videoSave: (p: VidProjekt) => call<VidProjekt>('ig:videoSave', p),
    /** Odkud: jen na telefonu (kamera, nebo knihovna); Mac otevře výběr souboru */
    videoPick: (odkud?: 'kamera' | 'knihovna') => call<VidPopis[]>('ig:videoPick', odkud),
    /** Jen telefon: snímky do pásku bere systém, prohlížeč v něm skrytému videu obraz nedá */
    videoSnimky: (soubor: string, casy: number[], sirka?: number) => call<string[]>('ig:videoSnimky', soubor, casy, sirka),
    /** Jen telefon: mluvené slovo nahrává systém */
    hlasStart: () => call<void>('ig:hlasStart'),
    hlasStop: () => call<VidPopis | null>('ig:hlasStop'),
    /** Jen telefon: fotka do příspěvku z fotoaparátu, nebo z knihovny */
    /** Jen telefon: vydá Mac v daný čas; prázdné `at` naplánování zruší */
    naplanuj: (id: number, at: string, channels?: IgChannels) => call<IgPost>('ig:naplanuj', id, at, channels),
    vyfot: (odkud: 'fotak' | 'knihovna') => call<string[]>('ig:vyfot', odkud),
    videoPickAudio: () => call<VidPopis | null>('ig:videoPickAudio'),
    videoProbe: (soubor: string) => call<VidPopis>('ig:videoProbe', soubor),
    /** Adresa, pod kterou si `<video>` soubor přečte (vlastní protokol). */
    videoUrl: (soubor: string) => call<string>('ig:videoUrl', soubor),
    videoRecord: (postId: number, lang: string, bytes: Uint8Array, pripona = 'webm') =>
      call<VidPopis | null>('ig:videoRecord', postId, lang, Array.from(bytes), pripona),
    videoTranslate: (postId: number, langs: string[]) =>
      call<VidProjekt>('ig:videoTranslate', postId, langs),
    videoRender: (postId: number, lang: string, obrazky: { id: string; png: string }[]) =>
      call<VidProjekt>('ig:videoRender', postId, lang, obrazky),
    videoStop: () => call<void>('ig:videoStop'),
    videoFeed: (postId: number, on: boolean) => call<VidProjekt>('ig:videoFeed', postId, on),

    /* Hotová videa k sobě na disk — bez publikování */
    videoExport: (postId: number, lang: string) => call<string>('ig:videoExport', postId, lang),
    videoExportAll: (postId: number, langs?: string[]) =>
      call<string[]>('ig:videoExportAll', postId, langs),
    videoReveal: (postId: number, lang: string) => call<boolean>('ig:videoReveal', postId, lang),
    /** Založí příspěvek pro střih, aby se do editoru dalo vejít rovnou. */
    videoNew: () => call<number>('ig:videoNew'),

    /* Písma pro titulky — ze systému i vlastní nahraná */
    fonts: () => call<{ nazev: string; soubor: string; vlastni?: boolean }[]>('ig:fonts'),
    fontAdd: () => call<{ nazev: string; soubor: string; vlastni?: boolean }[]>('ig:fontAdd'),
    fontUrl: (soubor: string) => call<string>('ig:fontUrl', soubor),

    /* Znělky — videa na začátek a na konec, nahraná jen jednou */
    galerie: () => call<VidGalerie[]>('ig:galerie'),
    galeriePridej: (druh: 'nalepka' | 'hudba') => call<{ galerie: VidGalerie[]; potiz: string }>('ig:galeriePridej', druh),
    galerieUprav: (id: string, patch: { nazev?: string; smazano?: boolean }) => call<VidGalerie[]>('ig:galerieUprav', id, patch),
    galerieObrazek: (id: string) => call<string>('ig:galerieObrazek', id),
    /** Jen telefon: hotový zvuk k náhledu, prohlížeč v iOS neumí měnit hlasitost */
    videoMix: (p: VidProjekt, lang: string) => call<string>('ig:videoMix', p, lang),
    stings: () => call<VidZnelka[]>('ig:stings'),
    stingAdd: (kam: 'zacatek' | 'konec' | 'kamkoli' = 'kamkoli') => call<VidZnelka[]>('ig:stingAdd', kam),
    stingSave: (id: string, patch: Partial<VidZnelka>) => call<VidZnelka[]>('ig:stingSave', id, patch),
    stingRemove: (id: string) => call<VidZnelka[]>('ig:stingRemove', id)
  },
  /** Chat na e-shopu (widget quentino.cz/.sk/.com) */
  chat: {
    overview: () => call<ChatOverview>('chat:overview'),
    saveConfig: (p: Partial<ChatConfig> & { anonKey?: string }) => call<ChatConfig>('chat:saveConfig', p),
    test: () => call<string>('chat:test'),

    conversations: (onlyOpen = true) => call<ChatConversation[]>('chat:conversations', onlyOpen),
    /** Kdo čeká na odpověď — pro bublinu u tlačítka chatu a pruh na telefonu. */
    waiting: () => call<ChatWaiting>('chat:waiting'),
    messages: (id: string) => call<ChatMessage[]>('chat:messages', id),
    /** `personId` 0 = tuhle zprávu nepodepisovat, undefined = podle nastavení */
    send: (id: string, text: string, personId?: number | null) =>
      call<ChatMessage[]>('chat:send', id, text, personId),
    /** Nahraje obrázek tam, kam ho nahrává widget, a pošle ho do konverzace */
    sendImage: (id: string, file: string) => call<ChatMessage[]>('chat:sendImage', id, file),
    markRead: (id: string) => call<void>('chat:markRead', id),
    setStatus: (id: string, status: 'open' | 'closed') => call<void>('chat:setStatus', id, status),

    /** Produktové karty k adresám ve zprávě */
    cards: (text: string) => call<ChatProduct[]>('chat:cards', text),
    searchProducts: (q: string) => call<ChatProduct[]>('chat:searchProducts', q),
    productInDomain: (id: string, domain: 'cz' | 'sk' | 'en') =>
      call<ChatProduct | null>('chat:productInDomain', id, domain),

    /** Návrh odpovědi podle průběhu konverzace a znalostní báze */
    suggest: (id: string, note = '') => call<string>('chat:suggest', id, note)
  },
  /**
   * Focení — fotoaparát na USB, živý náhled a uložené série.
   *
   * Náhled nechodí odsud: snímky posílá hlavní proces sám událostí
   * `shoot:frame`, protože se jich za vteřinu posílá patnáct a čekat na
   * odpověď na každý dotaz by náhled zpomalilo na polovinu.
   */
  shoot: {
    state: () => call<ShootState>('shoot:state'),
    setup: (patch: Partial<ShootSettings>) => call<ShootSettings>('shoot:setup', patch),
    scan: () => call<ShootCamera[]>('shoot:scan'),
    connect: (port: string, model: string) => call<ShootState>('shoot:connect', port, model),
    /** Najde tělo a známé rovnou připojí i s náhledem */
    auto: () => call<ShootState>('shoot:auto'),
    disconnect: () => call<ShootState>('shoot:disconnect'),
    /** Spojení spadlo uprostřed focení — navázat znovu bez proklikávání */
    reconnect: () => call<ShootState>('shoot:reconnect'),
    /** Posledních pár příkazů i s odpovědí; k poslání, když se něco pokazí */
    log: () => call<{ at: string; command: string; ok: boolean; error: string; text: string }[]>('shoot:log'),
    gphotoPath: (value: string) => call<string>('shoot:gphotoPath', value),
    live: (on: boolean) => call<boolean>('shoot:live', on),

    /** Běžné volby i s hodnotami; `rest` jsou jen cesty, dočtou se na vyžádání */
    /** `force` přečte nastavení z těla znovu; bez něj se vrátí to už načtené */
    settings: (force = false) =>
      call<{ handy: CameraSetting[]; rest: string[]; error: string }>('shoot:settings', force),
    setting: (path: string) => call<CameraSetting | null>('shoot:setting', path),
    setSetting: (path: string, value: string) =>
      call<{ ok: boolean; error: string; setting: CameraSetting | null }>('shoot:setSetting', path, value),
    focus: () => call<{ ok: boolean; error: string }>('shoot:focus'),
    capture: (id: string) =>
      call<{ ok: boolean; error: string; photo: ShootPhoto | null }>('shoot:capture', id),

    shoots: () => call<Shoot[]>('shoot:shoots'),
    shoot: (id: string) => call<Shoot | null>('shoot:shoot', id),
    create: (name: string, folder: string) => call<Shoot>('shoot:new', name, folder),
    save: (id: string, patch: Partial<Shoot>) => call<Shoot | null>('shoot:save', id, patch),
    deleteShoot: (id: string) => call<boolean>('shoot:deleteShoot', id),

    photos: (id: string) => call<ShootPhoto[]>('shoot:photos', id),
    savePhoto: (id: string, patch: Partial<ShootPhoto>) =>
      call<ShootPhoto | null>('shoot:savePhoto', id, patch),
    dropPhoto: (id: string, alsoFile = true) => call<boolean>('shoot:dropPhoto', id, alsoFile),
    /** Snímek vyrobený v okně — z webkamery nebo převedená kopie k `beside` */
    bytes: (id: string, ext: string, bytes: Uint8Array, beside = '') =>
      call<{ ok: boolean; error: string; photo: ShootPhoto | null; file: string }>(
        'shoot:bytes', id, ext, bytes, beside),
    read: (file: string) => call<Uint8Array | null>('shoot:read', file),
    /** Obsah, který okno umí vykreslit — u RAW vnořený JPEG z fotoaparátu */
    view: (file: string) => call<Uint8Array | null>('shoot:view', file),
    folder: (id: string) => call<string>('shoot:folder', id),
    ghost: () => call<string>('shoot:ghost'),
    reveal: (file: string) => call<boolean>('shoot:reveal', file),
    openFolder: (id: string) => call<boolean>('shoot:openFolder', id),

    /** Focení má vlastní okno, aby se u něj dala vyřizovat pošta */
    window: () => call<boolean>('shoot:window'),
    windowOpen: () => call<boolean>('shoot:windowOpen'),
    closeWindow: () => call<boolean>('shoot:closeWindow'),

    /**
     * Velká obrazovka u stolu s fotoaparátem.
     *
     * `mode` říká, co je na **ní**; v okně aplikace je vždy to druhé.
     * Bez druhého monitoru se nic z toho nepoužívá a okno zůstává celé.
     */
    screens: () => call<ShootScreen[]>('shoot:screens'),
    secondState: () => call<ShootSecond>('shoot:secondState'),
    openSecond: (displayId: number, mode: ShootSecond['mode']) =>
      call<ShootSecond>('shoot:openSecond', displayId, mode),
    closeSecond: () => call<ShootSecond>('shoot:closeSecond'),
    setSecond: (patch: Partial<ShootSecond>) => call<ShootSecond>('shoot:setSecond', patch),

    /** Které focení je otevřené — sdílí se mezi okny */
    current: (id?: string) => call<string>('shoot:current', id)
  },

  /**
   * Události, které vysvětlují čísla — akce, dovolená, inventura. Vrací se
   * i s dopadem spočítaným z feedu.
   */
  events: {
    list: (currency = 'CZK') => call<ShopEventImpact[]>('events:list', currency),
    save: (patch: Partial<ShopEvent>, currency = 'CZK') =>
      call<ShopEventImpact[]>('events:save', patch, currency),
    delete: (id: number, currency = 'CZK') => call<ShopEventImpact[]>('events:delete', id, currency)
  },

  /**
   * Okna nástrojů. Každá funkce z nabídky se otevírá ve vlastním okně, aby
   * se vedle ní dalo dál pracovat s poštou.
   */
  /** Trezor: sdílení nastavení, hesel a klíčů mezi Macy (šifrovaně) */
  vault: {
    status: () => call<{ unlocked: boolean; exists: boolean; mismatch: boolean; lastAt: string; lastResult: string;
      counts: { plain: number; secret: number } }>('vault:status'),
    set: (pass: string) => call<any>('vault:set', pass),
    forget: () => call<any>('vault:forget'),
    /** Heslo trezoru uložené na tomhle Macu (prázdné, když tu není) */
    reveal: () => call<string>('vault:reveal')
  },

  /**
   * Reklamy. Ve fázi 1 jen čtení: data z Google Ads, zisk z objednávek,
   * segmenty produktů a doplňkový feed se segmenty.
   */
  /** Zdroj objednávek — odkud přišel zákazník, který nakoupil. */
  zdroje: {
    prehled: (days: number, market = 'all') => call<ZdrojePrehled>('zdroje:prehled', days, market),
    objednavka: (code: string, market = 'cz') => call<ZdrojObjednavky | null>('zdroje:objednavka', code, market),
    obnov: () => call<ZdrojeStav>('zdroje:obnov'),
    nastaveni: () => call<ZdrojeNastaveni>('zdroje:nastaveni'),
    uloz: (co: { url?: string; anonKey?: string; tajny?: string }) => call<ZdrojeNastaveni>('zdroje:uloz', co),
    over: () => call<string>('zdroje:over')
  },
  ads: {
    status: () => call<AdsStatus>('ads:status'),
    /** Jen telefon: souhrn z Macu a návrhy; rozhodnutí vrací čerstvý stav */
    telefon: () => call<AdsTelefon>('ads:telefon'),
    decideTelefon: (id: string, co: 'approve' | 'dismiss' | 'snooze') => call<AdsTelefon>('ads:decide', id, co),
    /** `market`: 'all' = všechny trhy dohromady, jinak cz / sk / en */
    overview: (days: number, market = 'all') => call<AdsOverview>('ads:overview', days, market),
    campaigns: (days: number, market = 'all') => call<AdsCampaignRow[]>('ads:campaigns', days, market),
    products: (days: number, market = 'all') => call<AdsProducts>('ads:products', days, market),
    ship: () => call<AdsShipMethod[]>('ads:ship'),
    config: (patch: Partial<AdsConfig>) => call<AdsStatus>('ads:config', patch),
    /** Otevře prohlížeč s přihlášením Google; tajný klíč se uloží jen v tomhle Macu */
    connect: (clientId: string, secret?: string) => call<AdsStatus>('ads:connect', clientId, secret),
    disconnect: () => call<AdsStatus>('ads:disconnect'),
    /** Klíč servisního účtu (obsah JSON souboru) — uloží se jen v tomhle Macu */
    service: (json: string) => call<AdsStatus>('ads:service', json),
    customers: () => call<AdsGoogleCustomer[]>('ads:customers'),
    /** Uloží API token Skliku a vyzkouší ho (špatný se neuloží); prázdný token = nechat stávající */
    sklik: (token: string, userId: string) => call<{ status: AdsStatus; message: string }>('ads:sklik', token, userId),
    sklikOff: () => call<AdsStatus>('ads:sklikOff'),
    /** Uloží token Meta (prázdný = nechat stávající) a vrátí reklamní účty, ke kterým má přístup */
    metaConnect: (token: string) => call<AdsMetaAccount[]>('ads:metaConnect', token),
    metaUse: (account: AdsMetaAccount, market: string) => call<{ status: AdsStatus; message: string }>('ads:metaUse', account, market),
    metaOff: () => call<AdsStatus>('ads:metaOff'),
    /** Report za uzavřený týden/měsíc; offset 0 = poslední uzavřené období */
    report: (kind: 'week' | 'month', offset = 0, market = 'all') => call<AdsReport>('ads:report', kind, offset, market),
    reportSummary: (kind: 'week' | 'month', offset = 0, market = 'all') => call<string>('ads:reportSummary', kind, offset, market),
    /** Uloží report do PDF (dialog); vrací cestu nebo null */
    reportPdf: (kind: 'week' | 'month', offset = 0, market = 'all') => call<string | null>('ads:reportPdf', kind, offset, market),
    /** Návrh nové kampaně Nákupy pro hvězdy trhu (vznikne pozastavená až po Použít) */
    newCampaign: (market: string) => call<AdsProposal>('ads:newCampaign', market),
    /** Pustit zabrzděného autopilota znovu */
    autopilotResume: () => call<AdsStatus>('ads:autopilotResume'),
    seasons: (market = 'all') => call<AdsSeasons>('ads:seasons', market),
    /** Plán rozpočtů na sezónní událost: bez `save` náhled, se `save` uloží kroky do Návrhů */
    seasonPlan: (eventId: string, save = false, market = 'all') => call<AdsSeasonPlan>('ads:seasonPlan', eventId, save, market),
    seasonDrop: (eventId: string) => call<number>('ads:seasonDrop', eventId),
    /** Poradce: odpověď a návrhy, které z ní vznikly (nic se neprovádí samo) */
    ask: (chatId: string | null, question: string, market = 'all') =>
      call<AdsChatReply>('ads:ask', chatId, question, market),
    chats: () => call<AdsChatSummary[]>('ads:chats'),
    chat: (id: string) => call<AdsChat | null>('ads:chat', id),
    chatDelete: (id: string) => call<AdsChatSummary[]>('ads:chatDelete', id),
    chatRename: (id: string, title: string) => call<AdsChatSummary[]>('ads:chatRename', id, title),
    fetch: (days?: number) => call<string>('ads:fetch', days),
    publishFeed: () => call<string>('ads:feed'),
    proposals: () => call<AdsProposals>('ads:proposals'),
    /** Přepočítat návrhy z aktuálních dat; vrací počet nových */
    engine: () => call<number>('ads:engine'),
    /** Provede návrh v účtu (na Macu bez přihlášení ho jen schválí) */
    apply: (id: string) => call<AdsProposal>('ads:apply', id),
    decide: (id: string, decision: 'approve' | 'dismiss' | 'snooze' | 'never' | 'reopen') =>
      call<AdsProposal>('ads:decide', id, decision),
    revert: (id: string) => call<AdsChange>('ads:revert', id),
    /** Plány kampaní z poradce: seznam, detail, schválit (připraví vše), upravit, zrušit */
    plans: () => call<AdsCampaignPlan[]>('ads:plans'),
    plan: (id: string) => call<AdsCampaignPlan | null>('ads:plan', id),
    planApprove: (id: string) => call<AdsCampaignPlan>('ads:planApprove', id),
    planUpdate: (id: string, patch: { start?: string; end?: string; autoStart?: boolean; campaigns?: { key: string; budgetDay?: number; skip?: boolean }[]; audiences?: { key: string; skip?: boolean }[] }) =>
      call<AdsCampaignPlan>('ads:planUpdate', id, patch),
    planCancel: (id: string) => call<AdsCampaignPlan>('ads:planCancel', id),
    /** Remarketingová publika po systémech (co je a co chybí) a založení jednoho */
    audiences: () => call<AdsAudienceState[]>('ads:audiences'),
    audienceCreate: (system: 'ga4' | 'meta' | 'sklik', kind: AdsAudienceKind) => call<string>('ads:audienceCreate', system, kind),
    /** Mergado (produktové feedy): nastavení, připojení tokenem, stav projektů */
    mergado: () => call<{ shopId: string; projects: { id: string; name: string; url: string }[]; hasToken: boolean; lastError: string }>('ads:mergado'),
    mergadoConnect: (token: string, shopId: string) => call<{ shops: { id: string; name: string }[]; message: string }>('ads:mergadoConnect', token, shopId),
    mergadoProjects: () => call<{ id: string; name: string; url: string; produktu: number | null; skrytych: number | null; zmenaDat: string; synchronizace: string; testovaci: boolean; vypnuty: boolean; chyba: string }[]>('ads:mergadoProjects')
  },

  tool: {
    /** `arg` je, na co se má okno rovnou podívat — objednávka, naskladnění */
    open: (id: ToolWindowId, arg = '') => call<boolean>('tool:open', id, arg),
    close: (id: ToolWindowId) => call<boolean>('tool:close', id),
    isOpen: (id: ToolWindowId) => call<boolean>('tool:open?', id),
    /** Které nástroje mají otevřené okno — kvůli zvýraznění v nabídce */
    list: () => call<ToolWindowId[]>('tool:list'),
    /** Přečte se jednou, při otevření okna */
    arg: (id: ToolWindowId) => call<string>('tool:arg', id),
    /** Skok do pošty nebo chatu v hlavním okně */
    goto: (kind: 'message' | 'chat' | 'mail' | 'settings', id: string | number = '') =>
      call<boolean>('tool:goto', kind, String(id))
  },

  on: (channel: string, cb: (payload: any) => void) => window.api.on(channel, cb),

  /** Cesty k souborům přetaženým do okna (jen na počítači) */
  cestySouboru: (files: FileList | File[]): string[] => [...files]
    .map(f => window.api.pathFor?.(f) || (f as any).path || '')
    .filter(Boolean)
};
