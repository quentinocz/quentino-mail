/**
 * Typy modulu Reklamy, společné pro hlavní proces i okno.
 *
 * Všechny částky jsou v Kč bez DPH, pokud u pole nestojí jinak. Reklamní
 * systémy účtují bez DPH a marže se z ceny s DPH počítat nedá — míchat to
 * dohromady by u každého čísla vyrobilo chybu o pětinu.
 */

export type AdsSystem = 'google' | 'sklik' | 'meta';

/** Jak moc smí modul měnit kampaně sám. Ve fázi 1 jen čte. */
export type AdsAutonomy = 'suggest' | 'guarded' | 'full';

export interface AdsAutopilotConfig {
  /** Druhy návrhů, které smí použít sám */
  kinds: AdsProposalKind[];
  /** Nejvýš tolik změn za jednu noc */
  maxPerNight: number;
  /** Jen návrhy s aspoň takovou jistotou (1–4 tečky) */
  minConfidence: number;
  /** Kroky sezónních plánů smí použít ve svůj den */
  seasonPlans: boolean;
  /** Zabrzděný autopilot (po sérii nevydařených změn) — kdy a proč */
  pausedAt: string;
  pausedReason: string;
}

/** Stav autopilota pro okno — počítá se z historie změn */
export interface AdsAutopilotState {
  /** Odemčený: 4 týdny návrhů, aspoň 10 vyhodnocených změn, ≥ 70 % vyšlo */
  eligible: boolean;
  /** Co ještě chybí k odemčení (prázdné = nic) */
  missing: string[];
  daysOfProposals: number;
  evaluated: number;
  better: number;
  /** Zapnutý a běží (zapnutý, odemčený a nezabrzděný) */
  active: boolean;
  /** Poslední noc: kolik a co udělal */
  lastRun: { at: string; applied: string[] } | null;
}

/** Účet Google Ads a trh, ke kterému patří */
export interface AdsAccount {
  /** Číslo účtu bez pomlček */
  id: string;
  /** Manažerský účet (MCC), přes který se k účtu chodí; prázdné = přímo (nebo společné z Pokročilého) */
  login?: string;
  name: string;
  /** Měna účtu (CZK, EUR…) — částky se přepočítají na koruny */
  currency: string;
  /** cz | sk | en — podle trhu se páruje s objednávkami a počítá DPH */
  market: string;
  enabled: boolean;
}

export const MARKET_LABELS: Record<string, string> = { cz: 'CZ', sk: 'SK', en: '.com' };

/**
 * Trh účtu podle názvu a měny — jen výchozí odhad, v Nastavení jde změnit.
 * Název má přednost: anglický web může účtovat taky v eurech.
 */
export function guessMarket(name: string, currency: string): string {
  const n = (name ?? '').toLowerCase();
  if (/\.com|\ben\b|english|international|wearquentino|world|global/.test(n)) return 'en';
  if (/\.sk|\bsk\b|slovens|slovak/.test(n)) return 'sk';
  if (/\.cz|\bcz\b|česk|cesk/.test(n)) return 'cz';
  return /eur/i.test(currency ?? '') ? 'sk' : 'cz';
}

/** Náklad na dopravu podle způsobu doručení — kolik to stojí nás, ne zákazníka. */
export interface AdsShipCost {
  /** Název dopravy tak, jak je v objednávce („Zásilkovna Z-Box") */
  name: string;
  /** Kč bez DPH za jednu objednávku */
  cost: number;
  /** Odhad aplikace, který ještě nikdo nepotvrdil */
  guessed: boolean;
}

/**
 * Nastavení modulu, které platí na všech Macích.
 *
 * Putuje sdílenou složkou (novější vyhrává). Hesla a přihlášení k Googlu
 * v něm nejsou — ta zůstávají v klíčence každého Macu zvlášť.
 */
export interface AdsConfig {
  /**
   * Kolik z obratu bez DPH má zbýt jako zisk po reklamě (0,5 = 50 %).
   * Z toho a z marže se odvozuje cílové PNO: PNO = marže − tenhle podíl.
   */
  targetProfitShare: number;
  /** Hodnota konverze, kterou měření posílá do reklam, je s DPH */
  convValueWithVat: boolean;
  /** DPH v procentech podle trhu */
  vat: Record<string, number>;
  /** Kurz eura pro objednávky ze .sk a .com */
  eurRate: number;
  /** Trhy, které modul řídí (začíná se českým) */
  markets: string[];
  /** Náklad dopravy podle způsobu; co tu není, bere `defaultShipCost` */
  shipping: AdsShipCost[];
  defaultShipCost: number;
  /** Marže pro produkty bez nákupní ceny, když ji nejde odhadnout z kategorie */
  fallbackMargin: number;
  /** 'suggest' = jen návrhy, 'guarded' = autopilot v mezích (jde zapnout až po odemčení) */
  autonomy: AdsAutonomy;
  /** Pojistky pro návrhy i autopilota */
  guards: AdsGuards;
  /**
   * Meta (Facebook a Instagram reklamy). Jeden reklamní účet, patří jednomu
   * trhu; token systémového uživatele je v klíčence (a v trezoru).
   */
  meta: {
    enabled: boolean;
    /** act_… */
    accountId: string;
    name: string;
    currency: string;
    market: string;
    /** Pixel (sada dat) — pro publika a nákupní kampaně; prázdné = dohledá se */
    pixelId?: string;
    /** Facebooková stránka, za kterou reklamy běží; prázdné = dohledá se */
    pageId?: string;
  };
  /** Co smí autopilot sám (sdílené mezi Macy, včetně zabrzdění) */
  autopilot: AdsAutopilotConfig;
  /**
   * Sklik (Seznam). Jen český trh, účet v korunách. Token je v klíčence
   * (a v trezoru), tady jen to, co tajné není.
   */
  sklik: {
    enabled: boolean;
    /** Číslo spravovaného účtu, když se přes token chodí do cizího; prázdné = vlastní */
    userId: string;
    name: string;
  };
  google: {
    /**
     * Účty Google Ads — každý patří jednomu trhu (CZ, SK, .com). Modul
     * stahuje ze všech zapnutých a do každého zapisuje zvlášť.
     */
    accounts: AdsAccount[];
    /** Starší podoba s jediným účtem — převede se do `accounts` */
    customerId: string;
    customerName: string;
    /** Manažerský účet (MCC), přes který se k účtu chodí; prázdné = přímo */
    loginCustomerId: string;
    /** ID klienta OAuth z Google Cloudu (typ Desktop) */
    clientId: string;
    /** Verze API, např. v26 */
    apiVersion: string;
    currency: string;
    /** ID účtu Merchant Center — potřeba pro nové kampaně Nákupy */
    merchantId: string;
    /** Štítek feedu (feed label) po trzích, např. { cz: 'CZ' }; prázdné = produkty ze všech feedů */
    feedLabels: Record<string, string>;
  };
  /** Náhodná část adresy doplňkového feedu se segmenty */
  feedToken: string;
  updatedAt: string;
}

/**
 * Pojistky. Malé kroky a dost dat: chytré nabízení Googlu se po každé
 * změně týden učí a skok o polovinu rozpočtu ho rozhodí víc, než pomůže.
 */
export interface AdsGuards {
  /** Nejvyšší změna rozpočtu jedním návrhem (0,2 = ±20 %) */
  maxBudgetStep: number;
  /** Nejvyšší změna cílového ROAS jedním návrhem (0,15 = ±15 %) */
  maxRoasStep: number;
  /** Kolik dní se kampaň po změně nechá být */
  cooldownDays: number;
  /** Kolik konverzí za 30 dní musí kampaň mít, aby se jí měnil cíl nebo rozpočet */
  minConversions: number;
  /** Strop útraty za měsíc ve všech systémech, Kč bez DPH; 0 = bez stropu */
  monthlyBudget: number;
}

/**
 * Jedna operace v účtu — vždy v absolutních hodnotách („z 900 na 1 080"),
 * aby se dala zkontrolovat proti skutečnosti a provést bezpečně dvakrát.
 */
export type AdsOp =
  | { kind: 'budget'; campaignId: string; budgetId: string; from: number; to: number; account?: string }
  | { kind: 'troas'; campaignId: string; field: 'maximize_conversion_value' | 'target_roas'; from: number | null; to: number; account?: string }
  | { kind: 'negative'; campaignId: string; text: string; match: 'PHRASE' | 'EXACT'; cost: number; clicks: number; account?: string }
  | { kind: 'negative-remove'; campaignId: string; resource: string; text: string; account?: string }
  | { kind: 'exclude'; codes: string[]; days: number }
  | { kind: 'exclude-remove'; codes: string[] }
  /** Nová kampaň Nákupy jen pro jeden segment (custom_label_0) — vzniká pozastavená */
  | {
    kind: 'campaign-create'; account: string; market: string; name: string; budget: number; troas: number;
    segment: string; merchantId: string; feedLabel: string; geo: number[];
    /** Podle kterého štítku se produkty vybírají (výchozí INDEX0 = segment; plány kampaní INDEX3) */
    labelIndex?: 'INDEX0' | 'INDEX3';
  }
  /** Pozastavit / zapnout kampaň (Google, Sklik, Meta) */
  | { kind: 'status'; campaignId: string; from: 'ENABLED' | 'PAUSED'; to: 'ENABLED' | 'PAUSED'; account?: string }
  /** Vrácení nové kampaně: odstranit ji i s jejím rozpočtem */
  | { kind: 'campaign-remove'; account: string; campaignId: string; budgetId: string; name: string };

export type AdsProposalKind = 'budget-up' | 'budget-down' | 'roas-up' | 'roas-down' | 'roas-set' | 'negatives' | 'exclude'
  | 'campaign-new' | 'campaign-pause' | 'campaign-enable';

export type AdsProposalStatus = 'open' | 'approved' | 'applied' | 'dismissed' | 'snoozed' | 'never' | 'failed' | 'stale';

export interface AdsProposal {
  id: string;
  fingerprint: string;
  /** Trh, kterého se návrh týká ('' = celý e-shop, např. vyřazení ve feedu) */
  market?: string;
  kind: AdsProposalKind;
  system: AdsSystem;
  targetId: string;
  targetName: string;
  title: string;
  /** Co to znamená, polopaticky — bez zkratek */
  plain?: string;
  /** Proč — čísla, ze kterých návrh vychází */
  why: string;
  /** Odhad změny zisku po reklamě za 30 dní, Kč */
  impact: number;
  /** 1 = málo dat, 4 = hodně dat */
  confidence: number;
  ops: AdsOp[];
  status: AdsProposalStatus;
  snoozeUntil: string;
  error: string;
  createdAt: string;
  updatedAt: string;
  decidedBy: string;
}

export interface AdsChange {
  id: string;
  proposalId: string;
  revertOf: string;
  kind: string;
  system: AdsSystem;
  targetId: string;
  targetName: string;
  title: string;
  ops: AdsOp[];
  undo: AdsOp[];
  at: string;
  device: string;
  /** Dopočítává se při čtení */
  revertedAt?: string;
  /** Vyhodnocení po 14 dnech: zisk kampaně za den před a po změně */
  evaluation?: { before: number; after: number; days: number; verdict: 'better' | 'worse' | 'same' | 'pending' };
}

export interface AdsProposals {
  open: AdsProposal[];
  /** Schválené na jiném Macu, čekají na Mac přihlášený ke Googlu */
  waiting: AdsProposal[];
  /** Naplánované kroky z poradce (odložené do dne, kdy mají platit) */
  planned: AdsProposal[];
  decided: AdsProposal[];
  changes: AdsChange[];
  /** Kolik dní dat z reklam je k dispozici — návrhy chtějí aspoň 14 */
  dataDays: number;
  /** Úspěšnost dřívějších odhadů (vyšlo / vyhodnocené) */
  track: { evaluated: number; better: number };
  generatedAt: string;
  /** Produkty, které právě reklama vynechává (doplňkový feed) */
  excluded: { code: string; until: string }[];
}

/** Událost v sezónním kalendáři (Valentýn, Vánoce…) */
export interface AdsSeasonEvent {
  /** Událost a rok, např. vanoce-2026 */
  id: string;
  name: string;
  /** Odkdy přidávat, vrchol, dokdy (poslední den, kdy se vyplatí) */
  start: string;
  peak: string;
  end: string;
  note: string;
  /** Kolikrát víc se v období prodává než v průměrném týdnu */
  uplift: number;
  /** Navýšení je z vlastních objednávek (jinak odhad) */
  fromHistory: boolean;
  /** Kolik kroků plánu je naplánovaných nebo čeká */
  planned: number;
  /** Událost už běží */
  running: boolean;
}

export interface AdsSeasons {
  today: string;
  /** Sezónní index po týdnech roku (53 hodnot; 1 = průměrný týden) */
  index: (number | null)[];
  /** Index hlavních kategorií — kšandy mají jinou sezónu než ponožky */
  categories: { name: string; index: (number | null)[] }[];
  /** Kolik týdnů historie za indexem stojí a z kterých let */
  weeks: number;
  years: number[];
  events: AdsSeasonEvent[];
}

export interface AdsSeasonPlan {
  eventId: string;
  /** Navýšení rozpočtů ve vrcholu (1,4 = o 40 %) */
  uplift: number;
  steps: { date: string; title: string; plain: string; system: AdsSystem; kind: AdsProposalKind }[];
  notes: string[];
  /** Při uložení: kolik kroků se zapsalo do Návrhů */
  saved: number;
}

/** Zjištění v reportu — věta a čísla, ze kterých plyne */
export interface AdsFinding {
  kind: 'up' | 'down' | 'watch' | 'info';
  text: string;
  basis: string;
}

/** Report za týden nebo měsíc (uzavřené období) */
export interface AdsReport {
  kind: 'week' | 'month';
  /** 0 = poslední uzavřené období, 1 = to před ním… */
  offset: number;
  /** „Týden 17.–23. 11. 2026", „Listopad 2026" */
  label: string;
  from: string;
  to: string;
  prevFrom: string;
  prevTo: string;
  market: string;
  overview: AdsOverview;
  /** Požadovaný podíl zisku po reklamě na obratu */
  target: number;
  best: AdsCampaignRow[];
  worst: AdsCampaignRow[];
  stars: AdsProductRow[];
  eaters: AdsProductRow[];
  /** Změny v účtech během období (s vyhodnocením, když už je) */
  changes: { at: string; title: string; device: string; verdict: string; reverted: boolean }[];
  stats: { applied: number; autopilot: number; dismissed: number; open: number };
  findings: AdsFinding[];
  /** Shrnutí od poradce, když už se o něj někdo řekl (uložené u reportu) */
  summary: string;
  /** Příběh nahoře: jak období dopadlo, proč a co dál (z pravidel) */
  story: AdsReportStory;
  /** Předchozí období po dnech — do grafu proti tomuto */
  prevDaily: AdsDay[];
  /** Všechny kampaně s útratou: zisk proti předchozímu období a průběh po dnech */
  all: AdsReportCampaign[];
}

export interface AdsReportStory {
  tone: 'good' | 'mixed' | 'bad';
  headline: string;
  why: string[];
  next: string[];
}

export interface AdsReportCampaign extends AdsCampaignRow {
  prevProfit: number | null;
  prevCost: number;
  series: { date: string; cost: number; value: number }[];
}

/** Jedna zpráva v rozhovoru s poradcem */
export interface AdsChatTurn {
  role: 'user' | 'assistant';
  text: string;
  /** U odpovědi: návrhy, které z ní vznikly */
  proposals?: AdsProposal[];
  /** U odpovědi: kroky, které neprošly pravidly, a proč */
  notes?: string[];
  /** U odpovědi: co si poradce dohledal (pro „Podívané do dat") */
  steps?: string[];
  /** U odpovědi: plány kampaní, které z ní vznikly (ID) */
  plans?: string[];
  at?: string;
}

export interface AdsMetaAccount { id: string; name: string; currency: string; active: boolean }

/** Rozhovor s poradcem (uložený, sdílený mezi Macy) */
export interface AdsChat {
  id: string;
  title: string;
  turns: AdsChatTurn[];
  createdAt: string;
  updatedAt: string;
}

export interface AdsChatSummary { id: string; title: string; updatedAt: string; turns: number }

export interface AdsChatReply {
  /** Rozhovor po odpovědi (i s otázkou) */
  chat?: AdsChat;
  answer: string;
  proposals: AdsProposal[];
  notes: string[];
  /** Plány kampaní z odpovědi */
  plans?: AdsCampaignPlan[];
}

/** Stav připojení a posledního běhu — mění se na každém Macu jinak. */
export interface AdsStatus {
  config: AdsConfig;
  autopilot: AdsAutopilotState;
  google: {
    /** Má tenhle Mac přihlášení (refresh token) */
    connected: boolean;
    hasSecret: boolean;
    /** E-mail servisního účtu, když se tenhle Mac prokazuje klíčem; jinak prázdné */
    service: string;
    /** Chyby posledního stažení po účtech (účet → text) */
    accountErrors: Record<string, string>;
    account: string;
    lastFetch: string;
    lastError: string;
  };
  sklik: {
    /** Je na tomhle Macu uložený API token */
    hasToken: boolean;
    lastFetch: string;
    lastError: string;
  };
  meta: {
    hasToken: boolean;
    lastFetch: string;
    lastError: string;
  };
  /** Poslední noční běh — z kteréhokoli Macu */
  lastRun: { day: string; device: string; finishedAt: string; result: string; error: string } | null;
  /** Data jsou ve sdílené složce, takže je uvidí i Mac bez přihlášení */
  shared: boolean;
  feedUrl: string;
  feedPublishedAt: string;
  /** Kolik produktů má nákupní cenu — bez ní je marže jen odhad */
  purchase: { withPrice: number; total: number };
}

/** Jedno číslo s porovnáním proti předchozímu období */
export interface AdsKpi {
  value: number;
  prev: number;
}

export interface AdsSystemTile {
  system: AdsSystem;
  connected: boolean;
  cost: number;
  /** Hodnota konverzí bez DPH */
  value: number;
  conversions: number;
  /** Odhad zisku z konverzí: hodnota × marže − náklady */
  profit: number;
  /** Náklady / hodnota konverzí, v procentech */
  pno: number | null;
  targetPno: number | null;
  daily: { date: string; cost: number; value: number }[];
}

/** Upozornění, které má být vidět dřív než čísla */
export interface AdsAlert {
  level: 'warn' | 'bad' | 'info';
  title: string;
  text: string;
}

export interface AdsDay {
  date: string;
  orders: number;
  revenue: number;
  profit: number;
  cost: number;
  conversions: number;
}

export interface AdsOverview {
  from: string;
  to: string;
  days: number;
  /** Trh, za který jsou čísla ('all' = všechny sledované) */
  market: string;
  /** Rozpad po trzích — u 'all', aby bylo vidět, který trh táhne */
  markets: { market: string; revenue: number; cost: number; profitAfterAds: number; pno: number | null; targetPno: number | null }[];
  /** Zisk z objednávek (marže + doprava) minus všechny náklady na reklamu */
  profitAfterAds: AdsKpi;
  /** Obrat bez DPH ze všech objednávek ve sledovaných trzích */
  revenue: AdsKpi;
  cost: AdsKpi;
  orders: AdsKpi;
  /** Podíl zisku po reklamě na obratu (0,52 = 52 %) */
  profitShare: number | null;
  /** Náklady na reklamu / obrat bez DPH — PNO celého e-shopu */
  shopPno: number | null;
  /** Hrubá marže objednávek po dopravě (bez reklamy) */
  margin: number | null;
  /** Cílové PNO z marže a požadovaného podílu zisku */
  targetPno: number | null;
  systems: AdsSystemTile[];
  daily: AdsDay[];
  alerts: AdsAlert[];
  /** Kolik objednávek mělo položku bez nákupní ceny (marže odhadnutá) */
  estimatedOrders: number;
}

export interface AdsCampaignRow {
  system: AdsSystem;
  /** Účet a trh kampaně */
  account: string;
  market: string;
  id: string;
  name: string;
  type: string;
  status: string;
  budget: number | null;
  bidding: string;
  targetRoas: number | null;
  cost: number;
  clicks: number;
  conversions: number;
  value: number;
  profit: number;
  pno: number | null;
  targetPno: number | null;
}

export type AdsSegment = 'hvezdy' | 'pracanti' | 'zrouti' | 'spici' | 'novinky' | 'doprodej' | 'vyprodano';

export const SEGMENT_LABELS: Record<AdsSegment, string> = {
  hvezdy: 'Hvězdy',
  pracanti: 'Pracanti',
  zrouti: 'Žrouti',
  spici: 'Spící',
  novinky: 'Novinky',
  doprodej: 'Doprodej',
  vyprodano: 'Vyprodáno'
};

export interface AdsProductRow {
  code: string;
  title: string;
  image: string | null;
  category: string;
  segment: AdsSegment;
  /** Proč zrovna tenhle segment — věta do bubliny */
  why: string;
  /** Marže z ceny bez DPH; `estimated` = nákupní cena chybí */
  margin: number | null;
  marginEstimated: boolean;
  stock: number | null;
  cost: number;
  clicks: number;
  impressions: number;
  conversions: number;
  value: number;
  /** Hodnota × marže − náklady */
  profit: number;
  pno: number | null;
  /** Bod zlomu = marže; nad ním produkt na reklamě prodělává */
  breakEven: number | null;
  targetPno: number | null;
  /** Prodáno kusů ve všech objednávkách (nejen z reklam) */
  sold: number;
}

export interface AdsProducts {
  from: string;
  to: string;
  rows: AdsProductRow[];
  counts: Record<AdsSegment, number>;
  /** Produkty z reklam, které se nepodařilo spárovat s katalogem */
  unmatched: { itemId: string; cost: number }[];
}

export interface AdsShipMethod {
  name: string;
  orders: number;
  /** Průměr, který zaplatil zákazník, bez DPH */
  paidAvg: number;
  cost: number;
  guessed: boolean;
}

export interface AdsGoogleCustomer {
  id: string;
  name: string;
  currency: string;
  manager: boolean;
}

export const DEFAULT_ADS_CONFIG: AdsConfig = {
  targetProfitShare: 0.5,
  convValueWithVat: true,
  vat: { cz: 21, sk: 23, en: 21 },
  eurRate: 25,
  markets: ['cz'],
  shipping: [],
  defaultShipCost: 79,
  fallbackMargin: 0.6,
  autonomy: 'suggest',
  guards: { maxBudgetStep: 0.2, maxRoasStep: 0.15, cooldownDays: 7, minConversions: 20, monthlyBudget: 0 },
  sklik: { enabled: false, userId: '', name: 'Sklik' },
  meta: { enabled: false, accountId: '', name: 'Meta', currency: 'CZK', market: 'cz' },
  autopilot: {
    kinds: ['budget-up', 'budget-down', 'negatives', 'exclude'], maxPerNight: 3, minConfidence: 2,
    seasonPlans: true, pausedAt: '', pausedReason: ''
  },
  google: {
    accounts: [],
    customerId: '',
    customerName: '',
    loginCustomerId: '',
    clientId: '',
    apiVersion: 'v26',
    currency: 'CZK',
    merchantId: '',
    feedLabels: {}
  },
  feedToken: '',
  updatedAt: ''
};

/* ---------- plán kampaní (poradce → schválení → provedení) ---------- */

/**
 * Patrik (2. 12.): „do poradce napíše uživatel, aby vymyslel kampaň na
 * Vánoce, případně vybral produkty nebo kategorie, a poradce sám promyslí,
 * sestaví sadu kampaní napříč Google/Sklik/Meta a vše vhodně nastaví,
 * případně doporučí úpravy oproti původní představě a vysvětlí proč…
 * uživatel to schválí a aplikace zařídí vše potřebné."
 */
export type AdsPlanCampaignType = 'shopping' | 'search' | 'meta-sales' | 'meta-remarketing' | 'sklik-search';
export type AdsPlanItemStatus = 'planned' | 'ready' | 'running' | 'ended' | 'failed' | 'skipped';

export interface AdsPlanCampaign {
  key: string;
  system: AdsSystem;
  type: AdsPlanCampaignType;
  name: string;
  market: string;
  /** Kč bez DPH za den */
  budgetDay: number;
  /** Cílové ROAS (násobek; 0 = bez cíle, nabízení na maximum hodnoty) */
  troas: number;
  /** K čemu kampaň v plánu je („hlavní prodej", „připomenutí košíku"…) */
  role: string;
  why: string;
  /** Vyhledávání: klíčová slova, vylučující slova, texty a cílová stránka */
  keywords: { text: string; match: 'EXACT' | 'PHRASE' | 'BROAD' }[];
  negatives: string[];
  headlines: string[];
  descriptions: string[];
  finalUrl: string;
  /** Meta: text nad reklamou; publikum (klíč z `audiences`) */
  primaryText: string;
  audience: string;
  /** Jde v tomhle nastavení založit automaticky (systém připojený, typ podporovaný) */
  supported: boolean;
  /** Proč nejde (nebo co se musí doplnit) */
  note: string;
  status: AdsPlanItemStatus;
  externalId: string;
  /** Pomocná ID pro vrácení (rozpočet Googlu, sada reklam Mety) */
  extra: Record<string, string>;
  error: string;
}

export type AdsAudienceKind = 'cart' | 'viewers' | 'visitors' | 'buyers' | 'lookalike';

export interface AdsPlanAudience {
  key: string;
  /** ga4 = publikum v Google Analytics (samo se sdílí do Google Ads), meta, sklik */
  system: 'ga4' | 'meta' | 'sklik';
  kind: AdsAudienceKind;
  name: string;
  days: number;
  why: string;
  supported: boolean;
  note: string;
  status: AdsPlanItemStatus;
  externalId: string;
  error: string;
}

export interface AdsPlanStep { at: string; title: string; ok: boolean; detail: string }

export interface AdsCampaignPlan {
  id: string;
  chatId: string;
  createdAt: string;
  updatedAt: string;
  status: 'draft' | 'preparing' | 'ready' | 'running' | 'done' | 'partial' | 'failed' | 'dismissed' | 'cancelled';
  name: string;
  /** Zadání uživatele, jak ho napsal */
  brief: string;
  /** 2–3 věty: co plán dělá a proč */
  summary: string;
  start: string;
  end: string;
  market: string;
  /** Výběr produktů a štítek, pod kterým jde do feedu (custom_label_3) */
  products: {
    label: string;
    codes: string[];
    categories: string[];
    count: number;
    sample: { code: string; title: string; image: string }[];
    /** Výkon vybraných produktů v reklamách za posledních 90 dní */
    history: { cost: number; value: number; roas: number | null; orders: number };
  };
  campaigns: AdsPlanCampaign[];
  audiences: AdsPlanAudience[];
  /** Co poradce oproti zadání změnil a proč */
  changes: { from: string; to: string; why: string }[];
  risks: string[];
  /** Odhad za celé období (Kč bez DPH): od poradce a kontrola z dat */
  forecast: { cost: number; revenue: number; profit: number; orders: number; basis: string };
  /** Zapnout kampaně automaticky v den startu a vypnout po konci */
  autoStart: boolean;
  steps: AdsPlanStep[];
}

/** Publikum v systému — co je a co chybí (okno Publika) */
export interface AdsAudienceState {
  system: 'ga4' | 'meta' | 'sklik';
  kind: AdsAudienceKind;
  name: string;
  days: number;
  why: string;
  connected: boolean;
  exists: boolean;
  externalId: string;
  error: string;
}

/** Souhrn pro telefon — čísla spočítaná na Macu a návrhy k rozhodnutí */
export interface AdsTelefon {
  sdileni: boolean;
  prehled: { kdy: string; zarizeni: string; obdobi: Record<string, AdsOverview> } | null;
  navrhy: AdsProposal[];
  cekaji: AdsProposal[];
}
