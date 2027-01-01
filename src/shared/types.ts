// Sdílené typy mezi main a renderer procesem

export interface AccountConfig {
  id?: number;
  name: string;
  email: string;
  imapHost: string;
  imapPort: number;
  imapSecure: boolean;
  smtpHost: string;
  smtpPort: number;
  smtpSecure: boolean;
  username: string;
  /** Heslo — posílá se jen při vytváření/úpravě, nikdy zpět do UI */
  password?: string;
  signatureHtml: string;
  /** Strukturovaný podpis — má přednost před signatureHtml, lokalizuje se dle jazyka mailu */
  sigConfig?: SigConfig | null;
  /** Cesta k logu podpisu; vkládá se jako CID příloha (zobrazí se všem klientům) */
  logoPath?: string | null;
  color: string;
}

export interface AccountPublic {
  id: number;
  name: string;
  email: string;
  imapHost: string;
  imapPort: number;
  imapSecure: boolean;
  smtpHost: string;
  smtpPort: number;
  smtpSecure: boolean;
  username: string;
  signatureHtml: string;
  sigConfig: SigConfig | null;
  logoPath: string | null;
  color: string;
}

export type Category = 'orders' | 'people' | 'companies' | 'other';

export interface MessageHeader {
  id: number; // DB primary key
  accountId: number;
  folder: string;
  uid: number;
  messageId: string;
  subject: string;
  fromAddr: string;
  fromName: string;
  toAddr: string;
  date: string; // ISO
  snippet: string;
  seen: boolean;
  flagged: boolean;
  answered: boolean;
  hasAttachments: boolean;
  category: Category | null;
  summary: string | null;
  archived: boolean;
  threadKey: string;
  /** Velikost zprávy v bajtech (ze serveru) */
  size: number;
  /** Objednávka, ke které se zpráva vztahuje (odpověď zákazníka na potvrzení) */
  orderRef: OrderRef | null;
}

/** Zpráva v historii komunikace se zákazníkem */
export interface CustomerMessage {
  id: number;
  date: string;
  subject: string;
  snippet: string;
  /** true = od zákazníka, false = naše odpověď */
  incoming: boolean;
  /** Text zprávy bez citované části; null = tělo ještě není stažené */
  text: string | null;
  hasAttachments: boolean;
  seen: boolean;
  answered: boolean;
  /** Potvrzení objednávky z e-shopu */
  isOrderMail: boolean;
  /** Číslo objednávky z rejstříku, když se ke zprávě podařilo přiřadit */
  orderNumber?: string | null;
}

export interface CustomerOrder {
  orderNumber: string;
  /** Zpráva s potvrzením — z ní se načte karta objednávky */
  messageId: number;
  date: string;
}

/** Vše, co o zákazníkovi víme z pošty */
export interface CustomerContext {
  email: string;
  name: string;
  messages: CustomerMessage[];
  orders: CustomerOrder[];
}

/** Vazba příchozí zprávy na objednávku */
export interface OrderRef {
  orderNumber: string;
  /** ID zprávy s potvrzením objednávky — z ní se bere karta */
  orderMessageId: number | null;
  resolved: boolean;
}

export type MessageSort = 'date_desc' | 'date_asc' | 'size_desc' | 'size_asc' | 'from_az';

export interface ListFilters {
  unread?: boolean;
  flagged?: boolean;
  attachments?: boolean;
  /** Ve složce „K objednávkám" zobrazit i vyřízené a starší zprávy */
  orderAll?: boolean;
}

export interface AttachmentInfo {
  id: number;
  filename: string;
  mime: string;
  size: number;
  path: string;
  /** Content-ID pro inline obrázky v HTML těle */
  cid: string | null;
}

export interface MessageFull extends MessageHeader {
  cc: string;
  bodyHtml: string | null;
  bodyText: string | null;
  attachments: AttachmentInfo[];
  detectedLang: string | null;
  translationCz: string | null;
  /** Hlavička Reply-To, když ji odesílatel poslal */
  replyTo?: string;
  /**
   * Komu doopravdy odpovědět.
   *
   * U zpráv z formuláře na webu je v `From` adresa e-shopu, ne zákazníka —
   * odpověď by skončila u poskytovatele. Skutečný kontakt je v textu zprávy.
   */
  replyTarget?: {
    address: string;
    name: string;
    /** `reply-to` · `formulář` · `příjemce` (naše potvrzení zákazníkovi) · `odesílatel` — do popisku v rozhraní */
    source: string;
    /** Telefon, který zákazník do formuláře napsal */
    phone: string;
    /** Který formulář to byl */
    form: string;
  };
}

export interface FolderInfo {
  path: string;
  name: string;
  specialUse: string | null; // \Sent, \Trash, \Drafts, \Junk, \Archive
  unseen: number;
  total: number;
}

export interface ComposeDraft {
  accountId: number;
  to: string;
  cc: string;
  bcc: string;
  subject: string;
  html: string;
  attachmentPaths: string[];
  inReplyTo?: string;
  references?: string;
  /** ISO čas plánovaného odeslání; prázdné = hned */
  sendAt?: string | null;
  /** Přeložit před odesláním do tohoto jazyka (např. "en") */
  translateTo?: string | null;
  replyToDbId?: number | null;
  /** Inline obrázky (logo podpisu, fotka osoby) vložené přes CID */
  inlineImages?: { cid: string; path: string }[];
  /** Zobrazované jméno odesílatele (dle podepsané osoby a jazyka); prázdné = název účtu */
  fromName?: string | null;
}

export interface OutboxItem {
  id: number;
  accountId: number;
  toAddr: string;
  subject: string;
  sendAt: string;
  status: 'scheduled' | 'sending' | 'sent' | 'failed';
  error: string | null;
}

export interface Settings {
  anthropicApiKey?: string; // jen zápis; čtení vrací pouze boolean hasApiKey
  hasApiKey?: boolean;
  /** Uložená hesla a klíče nejdou rozšifrovat — typicky po přejmenování aplikace */
  secretsLocked?: boolean;
  brandPrompt: string;
  draftModel: string;
  fastModel: string;
  /** Model na rozbor v AI Přehledu — tam jde o uvažování, ne o formulaci */
  insightModel: string;
  autoSummarize: boolean;
  autoCategorize: boolean;
  autoTranslate: boolean;
  loadRemoteImages: boolean;
  categoryRules: CategoryRule[];
  /** Kategorie, které se mají automaticky shrnout AI hned při načtení ze serveru */
  autoSummarizeCategories: Category[];
  /** Kontaktní údaje firmy — AI je používá při návrzích odpovědí */
  contactInfo: string;
  /** URL produktového XML feedu (Upgates export) */
  productFeedUrl: string;
  /**
   * Rychlý feed jen se zásobami a cenami. Velký katalog se obnovuje jednou
   * denně, tenhle po dvou hodinách — proto se z něj berou skladová množství.
   */
  stockFeedUrl: string;
  /** Export kategorií e-shopu — strom pro zařazení nového produktu */
  categoryFeedUrl: string;
  /**
   * Kalibrace odkazu do administrace ve tvaru „cislo_objednavky:ID".
   * Adresa v administraci nese vnitřní ID, ne číslo objednávky; obě řady
   * rostou po jedné, takže z jedné známé dvojice se dopočítají ostatní.
   */
  adminOrderRef: string;
  /** Cesta k logu, které se sází na dárkové poukazy */
  voucherLogo: string;
  /** Výchozí osoba pro podpis nových mailů a odpovědí */
  defaultPersonId: number | null;
  /** Systémové upozornění při nové zprávě */
  notifyNewMail: boolean;
  /**
   * Upozornění na telefon přes ntfy.
   *
   * Push přímo do vlastní aplikace by znamenal placený účet u Applu, takže
   * notifikace doručuje aplikace ntfy — stačí POST na adresu s tajným názvem
   * tématu. Název tématu je zároveň heslo: kdo ho zná, čte i posílá.
   */
  notifyPhone: boolean;
  /** Adresa serveru ntfy; prázdné = veřejný ntfy.sh */
  notifyServer: string;
  /**
   * Název tématu. Chová se jako heslo — kdo ho zná, notifikace čte i posílá.
   * Ukládá se ale načisto, protože se musí dostat i do telefonu přes sdílenou
   * složku; šifrování klíčem konkrétního počítače by to znemožnilo.
   */
  notifyTopic: string;
  notifyPhoneMail: boolean;
  /** Nová objednávka zvlášť, s částkou, zbožím a dopravou; vypnuté = hlásí se jako běžná pošta */
  notifyPhoneOrder: boolean;
  notifyPhoneChat: boolean;
  /**
   * Jak upozorňovat na chat: jednou při příchodu zprávy (spoušť
   * v databázi), nebo opakovaně, dokud se neodpoví. Opakování hlídá
   * počítač — spoušť se spustí jen při nové zprávě.
   */
  notifyChatMode: 'once' | 'repeat';
  /** Po kolika minutách opakovat. */
  notifyChatEvery: number;
  /**
   * Upozornit i z telefonu, když si poštu najde sám na pozadí.
   *
   * Když zároveň běží počítač, může upozornění přijít dvakrát — jedno přes
   * ntfy z počítače, druhé rovnou z aplikace. Telefon nemá jak zjistit, že to
   * počítač už ohlásil, takže je to na přepínači, ne na hádání.
   */
  notifyPhoneLocal: boolean;
  /** Posílat upozornění i přes ntfy, když už chodí přímo do aplikace */
  hlidacNtfy: boolean;
  /** Adresa hlídače v Supabase a klíč pro telefon — do telefonu putují sdílenou složkou */
  hlidacUrl?: string;
  hlidacTelefon?: string;
  /** Vzhled aplikace */
  theme: 'light' | 'dark';
}

/** Stav hlídače v Supabase (nastavení → Telefon) */
export interface HlidacStav {
  zapnuto: boolean;
  projekt: string;
  ok: boolean;
  error: string;
  /** Kdy naposledy proběhla pravidelná kontrola */
  beh: string;
  ucty: { email: string; kontrola: string | null; chyba: string; hlida: boolean }[];
  telefony: { nazev: string; videno: string; prostredi: string }[];
  apns: { keyId: string; teamId: string } | null;
  ntfy: boolean;
  push: { kdy?: string; push?: number; telefonu?: number; ntfy?: boolean; chyba?: string } | null;
  /** V Supabase běží starší verze, než jakou nese aplikace */
  stary: boolean;
  /** Jen telefon: je tahle aplikace přihlášená k odběru? */
  telefon?: { povoleno: boolean; prihlaseno: boolean; chyba: string };
}

/** Na co se upozorňuje */
export type NotifyKind = 'mail' | 'order' | 'chat' | 'system';

/** Zadání dárkového poukazu */
export interface VoucherSpec {
  /** Kódy poukazů — pro každý vznikne samostatné PDF na stejnou hodnotu */
  codes: string[];
  value: string;
  /** `shipping` = poukaz na dopravu zdarma, hodnota se pak nezadává */
  unit: 'CZK' | 'EUR' | 'percent' | 'shipping';
  /** Platnost do (ISO datum); prázdné = bez uvedení */
  validUntil: string;
  lang: MailLang;
  /** Drobná poznámka dole na poukazu (např. minimální hodnota nákupu) */
  note: string;
}

/** Šablona dárkového poukazu — hodnota, platnost a zdroj kódů */
export interface VoucherTemplate {
  /** UUID, aby šlo šablony slučovat mezi zařízeními */
  id: string;
  /** Interní název, zákazník ho nikdy neuvidí */
  name: string;
  value: string;
  unit: VoucherSpec['unit'];
  validUntil: string;
  note: string;
  lang: MailLang;
  /**
   * `fixed` = pořád stejný kód, `unique` = odebírá se ze zásoby,
   * `upgates` = aplikace při vydání sama založí nový slevový kupón
   * v administraci Upgates a vezme si jeho kód
   */
  codeMode: 'fixed' | 'unique' | 'upgates';
  fixedCode: string;
  /** Nastavení kupónu zakládaného v Upgates (jen u `codeMode: 'upgates'`) */
  upgates?: UpgatesKuponNastaveni;
  codesTotal: number;
  codesFree: number;
  /** Kolik volných kódů má zamluvených tohle zařízení (zbytek si drží ostatní) */
  codesMine: number;
  /** Kolik kódů vydala dvě zařízení — mělo by být vždycky 0 */
  codesDup: number;
  updatedAt: string;
}

/** Jak se má založit slevový kupón v Upgates, když šablona kódy nemá v zásobě */
export interface UpgatesKuponNastaveni {
  /** Platnost v měsících od vydání; 0 = platí pevné datum ze šablony */
  mesicu: number;
  /** „Od hodnoty objednávky" — prázdné = bez omezení */
  minObjednavka: string;
  /** Kupón platí i na zboží v akci */
  vAkci: boolean;
  /** Vlastní začátek kódu (např. DARek-); prázdné = kód vygeneruje Upgates */
  predpona: string;
}

/** Jeden kód ze zásoby šablony */
export interface VoucherCode {
  code: string;
  usedAt: string | null;
  usedFor: string;
  /** Kdo kód vydal — prázdné u kódů vydaných starší verzí aplikace */
  usedBy: string;
  /** Kód si dopředu zamluvilo jiné zařízení, tohle po něm nesáhne */
  claimedElsewhere: boolean;
  /** Druhé vydání téhož kódu, pokud se na nějaké přišlo */
  duplicate: string;
}

/** Kód, který podle synchronizace vydala dvě zařízení naráz */
export interface VoucherClash {
  templateId: string;
  templateName: string;
  code: string;
  /** Vydání, které platí (dřívější) */
  used: string;
  usedFor: string;
  /** To druhé, „zařízení@čas“ */
  duplicate: string;
}

/** Objednávka z Upgates API (živá data e-shopu) */
export interface UpgatesOrder {
  orderNumber: string;
  status: string;
  creationTime: string;
  paidDate: string | null;
  deliveredDate: string | null;
  trackingCode: string | null;
  trackingUrl: string | null;
  total: number;
  currency: string;
  shipmentName: string;
  paymentName: string;
  products: string[];
  adminUrl: string | null;
}

/* ---------- objednávky z feedu e-shopu ---------- */

export interface ShopOrderItem {
  title: string;
  code: string;
  quantity: number;
  price: number;
  /**
   * Cena za kus s DPH, když ji export uvádí zvlášť. Bez ní se z `price`
   * nedá poznat, jestli je za kus, nebo za celý řádek — modul Reklamy si
   * to pak ověří proti celkové ceně objednávky.
   */
  unitPrice?: number;
}

/** Adresa z exportu objednávek */
export interface ShopAddress {
  /** Jméno příjemce; u firmy zůstává i tak, protože balík přebírá člověk */
  name: string;
  company: string;
  street: string;
  city: string;
  zip: string;
  /** Kód země, jak ho vede e-shop („CZ", „SK") */
  country: string;
  /** Kraj nebo stát — u nás bývá prázdné, u zahraničních zásilek ne */
  state: string;
}

export interface ShopOrder {
  code: string;
  /** cz | sk | en — čísla objednávek se mezi trhy opakují */
  market: string;
  status: string;
  paid: boolean;
  paidDate: string;
  resolved: boolean;
  invoice: string;
  createdAt: string;
  updatedAt: string;
  currency: string;
  total: number;
  tracking: string;
  customerId: string;
  name: string;
  email: string;
  /** Už v mezinárodním tvaru, takže na něj jde rovnou zavolat */
  phone: string;
  shipment: string;
  payment: string;
  /**
   * Poznámka zákazníka k objednávce („zvoňte na Nováka").
   *
   * Ve feedu je `CUSTOMER_NOTE`. Do vývozu dopravcům se dostane jen tehdy,
   * když se na to člověk podívá a schválí to — je to text od zákazníka
   * a jde na štítek, který uvidí kurýr.
   */
  note: string;
  /**
   * Výdejní místo.
   *
   * `pickupId` je číslo, kterým ho zná dopravce — bez něj se u Zásilkovny
   * zásilka založit nedá, protože jejich API chce číslo místa, ne adresu.
   * `pickupName` je jeho název; podle něj se místo pozná i tehdy, když
   * číslo ve feedu není.
   */
  pickupId: string;
  pickupName: string;
  /** Váha celé objednávky v gramech, jak ji spočítal e-shop */
  weight: number;
  /**
   * Kolik zákazník zaplatil za dopravu a za platbu (s DPH). `null` = feed
   * cenu neuvedl, což není totéž co doprava zdarma.
   */
  shipmentPrice?: number | null;
  paymentPrice?: number | null;
  items: ShopOrderItem[];
  /**
   * Fakturační a doručovací adresa.
   *
   * Doručovací nemusí být vyplněná — pak se doručuje na fakturační. U výdejních
   * míst je v ní adresa toho místa, ne zákazníka, což je při balení to, co se
   * čte.
   */
  billing: ShopAddress | null;
  postal: ShopAddress | null;
}

export interface OrderFeed {
  id: string;
  label: string;
  /** Obsahuje tajný klíč — ukládá se šifrovaně */
  url: string;
  market: string;
  everyMinutes: number;
  /** Feed jen s posledními 24 h — tahá se často, ale nepokrývá historii */
  recent: boolean;
  enabled: boolean;
}

/** Feed pro rozhraní: bez celé adresy, zato se stavem posledního stažení. */
export interface OrderFeedStatus {
  id: string;
  label: string;
  market: string;
  recent: boolean;
  enabled: boolean;
  everyMinutes: number;
  urlHint: string;
  orders: number;
  newest: string;
  lastSync: string;
  lastError: string;
}

/**
 * Projekt Supabase a jak dlouho je od něj ticho.
 *
 * Bezplatný tarif projekt po několika dnech bez jediného dotazu uspí.
 * Aplikace jich používá víc a můžou být i společné — proto se sledují podle
 * hostitele a `uses` říká, k čemu všemu ten který slouží.
 */
export interface SupabaseStatus {
  host: string;
  uses: string[];
  lastSeen: string;
  /** -1 = projekt se zatím neozval */
  idleDays: number;
  warn: boolean;
}

export interface OrderStats {
  total: number;
  withPhone: number;
  markets: { market: string; n: number }[];
}

/** Kontakt dohledaný k e-mailu nebo číslu objednávky. */
export interface OrderContact {
  phone: string;
  name: string;
  order: ShopOrder | null;
  orders: number;
  /** Podle čeho se to našlo — do rozhraní, ať je vidět, odkud číslo je */
  via: string;
}

export interface UpgatesConfig {
  url: string;
  login: string;
  hasKey: boolean;
}

/** Jedna položka objednávky vyčtená z potvrzovacího e-mailu */
export interface OrderCardItem {
  qty: number;
  /** Jednotka z mailu („ks", „pcs"…) */
  unit: string | null;
  title: string;
  code: string | null;
  /** Odkaz na produkt přímo z e-mailu */
  url: string | null;
  /** Cena za položku tak, jak je uvedená v mailu */
  price: string;
  availability: string | null;
  /** Varianty produktu z objednávky („Délka: 110cm") — při balení kritické */
  variants: string[];
  /** Obrázek z produktového feedu */
  image: string | null;
  feedUrl: string | null;
  feedPrice: string | null;
  /** Podařilo se položku spárovat s produktem ve feedu */
  matched: boolean;
}

export interface OrderAddress {
  name: string;
  company: string | null;
  lines: string[];
  country: string | null;
}

export type CarrierId = 'packeta' | 'ppl' | 'dpd' | 'cpost' | 'gls' | 'dhl' | 'wedo' | 'gopost';

/** Fáze cesty zásilky — kvůli barevnému rozlišení na první pohled */
export type ShipPhase = 'pending' | 'transit' | 'ready' | 'delivered' | 'problem' | 'unknown';

/** Poslední záznam z cesty zásilky u dopravce */
export interface ShipmentEvent {
  description: string;
  at: string;
  /** Souhrnná fáze, pokud ji dopravce uvádí („Zásilka je na cestě") */
  stage?: string;
  /** Zařazení hlášky pro barevné odlišení */
  phase?: ShipPhase;
}

/** Živá data ze stránky historie objednávky a od dopravce */
export interface OrderTracking {
  /** „page" = čteno ze stránky e-shopu, „api" = doplněno z Upgates API */
  source: 'page' | 'api';
  status: string | null;
  createdAt: string | null;
  paidDate: string | null;
  customerPhone: string | null;
  carrierId: CarrierId | null;
  carrierName: string | null;
  trackingCode: string | null;
  trackingUrl: string | null;
  shipment: ShipmentEvent | null;
  /** Proč se stav u dopravce nenačetl (null = v pořádku) */
  shipmentError: string | null;
}

/** Živý stav objednávky z Upgates API (jen když je API nastavené) */
export interface OrderLive {
  status: string | null;
  paid: boolean;
  paidDate: string | null;
  deliveredDate: string | null;
  trackingCode: string | null;
  trackingUrl: string | null;
  adminUrl: string | null;
}

/** Strukturovaný přehled objednávky z potvrzovacího e-mailu */
export interface OrderCard {
  orderNumber: string | null;
  lang: MailLang;
  placedAt: string | null;
  customerEmail: string | null;
  customerPhone: string | null;
  billing: OrderAddress | null;
  shipping: OrderAddress | null;
  items: OrderCardItem[];
  shipmentName: string | null;
  shipmentPrice: string | null;
  paymentName: string | null;
  paymentPrice: string | null;
  total: string | null;
  historyUrl: string | null;
  /** Odkaz do administrace e-shopu */
  adminUrl: string | null;
  /**
   * Odkud odkaz pochází: `api` = přesné ID z Upgates API, `offset` = dopočítané
   * z kalibrace (číslo objednávky vs. ID v administraci), `list` = jen přehled.
   */
  adminSource: 'api' | 'offset' | 'list' | null;
  live: OrderLive | null;
  /** Stav objednávky a zásilky ze stránky e-shopu / od dopravce */
  tracking: OrderTracking | null;
  /**
   * Poznámka zákazníka k objednávce.
   *
   * Při balení je to to nejdůležitější, co se dá přehlédnout: „pošlete až
   * po 20.“, „přidejte dárkové balení“. V potvrzovacím e-mailu nebývá,
   * takže se dotahuje z feedu podle čísla objednávky.
   */
  note?: string | null;
}

/** Objednávka v nástroji na balení */
export interface PackingOrder {
  /** ID zprávy v lokální databázi */
  messageId: number;
  /** Datum přijetí objednávky (ISO) */
  date: string;
  card: OrderCard;
  /** Indexy položek, které už jsou odškrtnuté celé */
  packed: number[];
  /**
   * Index položky → kolik kusů z ní už je v krabici.
   *
   * U „3 ks" nestačí zaškrtávátko: dokud se počítalo po položkách, nešlo
   * poznat, jestli v krabici leží jeden kus, nebo všechny tři.
   */
  counts: Record<string, number>;
  /** Objednávka označená jako zabalená */
  done: boolean;
  doneAt: string | null;
  /** Stav z feedu e-shopu — u starších objednávek to jediné aktuální */
  shop?: PackingShopState | null;
  /**
   * Odkud jsou podklady: `mail` = potvrzovací e-mail (má navíc adresu),
   * `feed` = objednávka z feedu e-shopu, ke které mail nemáme.
   */
  source?: 'mail' | 'feed';
}

/** Výsledek hledání objednávky podle čísla z faktury */
export type PackingLookup =
  | { ok: true; order: PackingOrder }
  | {
      ok: false;
      /** Kde to skončilo: číslo ve feedu není, nebo k němu nejsou položky */
      reason: 'noNumber' | 'notInFeed' | 'noItems';
      message: string;
    };

/** Stav odškrtání jedné objednávky */
export interface PackingState {
  packed: number[];
  counts: Record<string, number>;
  done: boolean;
  doneAt: string | null;
}

/** Výsledek načtení kódu při balení — co se odškrtlo a co ještě chybí */
export interface PackingHit {
  ok: boolean;
  /** Proč se nic nepřičetlo: kód není v objednávce, nebo už je vše odškrtnuté */
  reason?: 'empty' | 'noOrder' | 'notInOrder' | 'already';
  index?: number;
  code?: string | null;
  title?: string;
  /** Kolik kusů položky je v krabici po tomhle načtení */
  count?: number;
  qty?: number;
  /** Kolik kusů téže položky ještě chybí — kvůli upozornění */
  needMore?: number;
  message: string;
}

/**
 * Stav objednávky z feedu e-shopu.
 *
 * U starší objednávky je feed to jediné, co je aktuální — potvrzovací mail
 * říká, co si zákazník objednal, ale ne že je zásilka dávno doručená.
 */
export interface PackingShopState {
  /** Číslo objednávky, jak ho vede e-shop */
  code: string;
  /** Číslo faktury — na faktuře je jiné než číslo objednávky */
  invoice: string;
  status: string;
  /** Kdy se objednávka naposledy změnila (z feedu), pokud je to známo */
  at: string | null;
  /** Konečný stav: doručeno, storno, vráceno… */
  final: boolean;
}

export interface PackingScan {
  orders: PackingOrder[];
  /** Stavy nalezené v načtených objednávkách — nabídka filtru se staví z dat */
  statuses: string[];
  scannedAt: string;
}

export interface PackingProgress {
  done: number;
  total: number;
  /** Aktuálně zpracovávaná objednávka */
  label: string | null;
}

/** Shrnutí objednávky pro odznak v seznamu zpráv — bez položek a adres */
export interface OrderBadge {
  orderNumber: string | null;
  total: string | null;
  /** Stav objednávky, jak ho hlásí e-shop („Odeslána", „Vyřizuje se") */
  status: string | null;
  /** Zjednodušení stavu do barvy odznaku */
  tone: 'new' | 'paid' | 'sent' | 'done' | 'problem';
  carrierName: string | null;
  shipmentStage: string | null;
  /**
   * Doprava a platba ve zkratce — „Zásilkovna", „Dobírka".
   *
   * Na telefonu je to to jediné, co se na odznak vejde, a taky to jediné,
   * co se z něj ráno čte: jestli balík jde na výdejnu nebo domů a jestli je
   * zaplaceno, nebo se bude vybírat dobírka. Zkratky se dají doladit
   * v nastavení; bez toho platí odhad.
   */
  shipmentShort: string | null;
  paymentShort: string | null;
}

/**
 * Zkratky dopravy a platby dohledané rovnou podle čísla z předmětu.
 *
 * Celý odznak (`orders:badge`) se ptá e-shopu na stav a dopravce na zásilku
 * a než se vrátí, ukazuje řádek jen číslo s částkou z předmětu. Na telefonu
 * je to ale právě to, co se nahradit mělo — proto tahle krátká cesta: jeden
 * dotaz do databáze, žádná síť.
 */
/* ---------- AI Přehled ---------- */

/**
 * Tržba se nesčítá přes měny.
 *
 * E-shop prodává na víc trhů a součet korun s eury by nedal ani jedno.
 * Drží se proto částka ke každé měně zvlášť; převažující měna je první.
 */
export interface DigestMoney {
  currency: string;
  amount: number;
}

/** Souhrn za období — den, měsíc, srovnávané období */
export interface DigestTotals {
  orders: number;
  /** Stornované se nepočítají do tržby, ale je potřeba o nich vědět */
  cancelled: number;
  /** Nezaplacené (dobírka, nedoplacený převod) */
  unpaid: number;
  revenue: DigestMoney[];
  /** Kusů zboží celkem */
  items: number;
}

/** Řez daty — země, dopravce, platba */
export interface DigestSlice {
  key: string;
  label: string;
  orders: number;
  revenue: number;
  /**
   * Rozpad uvnitř řádku — u dopravce podle platby.
   *
   * „Zásilkovna 44×" je půl odpovědi; jestli se u ní platí kartou nebo
   * dobírkou, rozhoduje o penězích i o práci na výdejně. Ukazuje se po
   * najetí myší, aby to nezabralo místo těm, koho to nezajímá.
   */
  split?: { label: string; orders: number }[];
}

export interface DigestProduct {
  /** Kód **produktu**, ne varianty — 110 a 120 cm jsou tytéž šle */
  code: string;
  title: string;
  qty: number;
  orders: number;
  revenue: number;
  /**
   * Tržba je dopočítaná z ceníku.
   *
   * Feed u některých položek cenu nenese (dárek, sada, starší objednávka).
   * Vypsat u nich nulu vypadalo jako chyba, tak se vezme cena z katalogu —
   * ale musí být poznat, že je to odhad.
   */
  estimated: boolean;
  /**
   * Odkud se cena vzala.
   *
   * `feed` = z objednávky, `ceník` = z katalogu, `jinde` = z ceny, za kterou
   * se totéž prodalo v jiné objednávce, `jiná měna` = prodalo se, ale jen na
   * jiném trhu (částka je v `revenueAll`), `neznámá` = nedá se zjistit. Bez
   * tohohle se „0 Kč" u kapesníčku nedalo odlišit od skutečné nuly — a
   * v postřezích se z toho stalo tvrzení, že se zboží prodává zadarmo.
   */
  priceSource: 'feed' | 'ceník' | 'jinde' | 'jiná měna' | 'neznámá';
  /**
   * Tržba ve **všech** měnách, ve kterých se zboží prodalo.
   *
   * `revenue` je jen převažující měna — podle ní se řadí a kreslí pruhy.
   * Zboží, které jde hlavně do zahraničí, by v ní ale mělo nulu, a z nuly
   * se v postřezích stalo „prodává se zadarmo". Tady je vidět celá pravda:
   * 350 Kč + 14 €.
   */
  revenueAll: DigestMoney[];
  /** Obrázek z katalogu — v seznamu se zboží pozná dřív očima než čtením */
  image?: string | null;
  /** Kam se prodávalo — první tři země podle kusů */
  countries?: { key: string; label: string; qty: number }[];
  /** Kusů za předchozí stejně dlouhé období — z toho je vidět pohyb */
  prevQty?: number;
  /** Průměrná cena za kus v převažující měně; 0 = neznáme */
  unit?: number;
  /**
   * Věta, proč to tady je.
   *
   * Číslo bez výkladu se čte deset vteřin a stejně z něj nic nevyplyne.
   * Tahle věta se **počítá v kódu** z týchž čísel, co jsou vedle — není to
   * odhad od AI a dá se ověřit.
   */
  note?: string;
  /** Které varianty se pod produktem prodaly — 110 cm 4×, 120 cm 2× */
  variants: { label: string; qty: number }[];
}

/**
 * Jak se prodávají velikosti — **uvnitř kategorie**.
 *
 * Napříč celým e-shopem to nedávalo smysl: kšandy se měří v centimetrech
 * délky, kravaty v šířce, pásky v obvodu pasu. Sečíst je dohromady znamená
 * sečíst různé věci. Uvnitř kategorie je to naopak přesně ta otázka, která
 * rozhoduje o skladu: kterou délku kšand držet ve všech barvách.
 */
export interface DigestSizeGroup {
  /** Kategorie z katalogu — „Kšandy", „Pásky" */
  category: string;
  /** Kolik kusů z kategorie mělo vůbec velikost */
  qty: number;
  sizes: DigestSize[];
}

export interface DigestSize {
  label: string;
  qty: number;
  /** U kolika různých produktů se ta velikost objevila */
  products: number;
}

/** Měsíční souhrn pro dlouhodobý graf */
export interface DigestMonth {
  month: string;
  orders: number;
  cancelled: number;
  revenue: number;
  currency: string;
  items: number;
  customers: number;
  complete: boolean;
}

/**
 * Zasazení okna do delší historie.
 *
 * Bez tohohle je „113 objednávek" číslo bez váhy: v lednu je to hodně,
 * v prosinci málo. Sezóny se počítají z vlastních dat e-shopu, ne z kalendáře.
 */
export interface DigestHistory {
  months: DigestMonth[];
  /** Kolik měsíců feed pokrývá */
  coverage: number;
  /** Stejných 30 dní loni; null = data tak daleko nesahají */
  lastYear: { orders: number; revenue: number } | null;
  /** Kolik z uzavřených měsíců bylo slabších než současné okno */
  rank: { better: number; of: number } | null;
  /** Ta nejbližší; celý seznam je v `seasons` */
  season: DigestSeason | null;
  /**
   * Všechny sezóny na půl roku dopředu (nejvýš tři).
   *
   * Leden může být silnější než prosinec — kdo se chystá jen na tu
   * nejbližší, druhou vlnu prošvihne. `season` je první z nich.
   */
  seasons?: DigestSeason[];
  /**
   * Proč sezóna není.
   *
   * Prázdné místo je nejhorší odpověď — z ničeho se nepozná, jestli se
   * nepočítalo, nebo jestli fakt žádná sezóna nepřichází. Tohle se ukáže
   * vždycky, když `season` chybí.
   */
  seasonNote?: string;
}

/** Sezóna spočítaná z vlastních dat — i s tím, co se v ní prodávalo */
export interface DigestSeason {
  /** `YYYY-MM` měsíce, o kterém je řeč */
  month: string;
  label: string;
  /** „vánoční sezóna", „svatební sezóna" — jméno, ne výpočet */
  name: string;
  index: number;
  /** Vybočuje z průměru natolik, že je to sezóna? Karty jsou tři vždycky. */
  strong?: boolean;
  startBy: string;
  /** Za kolik dní začíná; 0 = už běží */
  inDays: number;
  text: string;
  basis: string;
  /** Co se v ní historicky prodávalo nejvíc — i s obrázkem z katalogu */
  products: { code: string; title: string; qty: number; image?: string | null }[];
  /** Příspěvky, které v tom období fungovaly — podklad pro chystanou kampaň */
  posts: DigestPost[];
}

/** Příspěvek na sítích — lajky a komentáře jsou vždy z Instagramu */
export interface DigestPost {
  at: string;
  caption: string;
  likes: number;
  comments: number;
  permalink: string;
  markets: number;
  marketLabels?: string[];
  /** „IG" nebo „IG + FB" */
  channels?: string;
  /** Placený dosah; `null` = Instagram to u tohohle napojení nehlásí */
  boosted?: boolean | null;
  /** O kolik % víc objednávek chodilo kolem vydání; null = nedá se spočítat */
  lift?: number | null;
  /** Proč je tenhle příspěvek v seznamu — počítáno z čísel vedle */
  why?: string;
}

/** Co se dělo na sociálních sítích — a jestli to bylo v dnech s objednávkami */
export interface DigestSocial {
  posts: number;
  likes: number;
  comments: number;
  best: DigestPost | null;
  daysWithPost: number;
  ordersWithPost: number;
  ordersWithout: number;
  prevPosts: number;
  /**
   * Nejúspěšnější příspěvky **z poslední doby** (půl roku).
   *
   * Hlavní pohled je na to, co funguje teď — podle toho se rozhoduje, co
   * postnout příští týden. Starší úspěchy jsou zvlášť v `bestOlder`.
   */
  bestEver: DigestPost[];
  /** Co fungovalo dávno — připomenutí, ne měřítko */
  bestOlder?: DigestPost[];
  /**
   * Čerstvé neplacené příspěvky, kterým by rozpočet mohl pomoct.
   *
   * Úspěch placeného příspěvku je koupený; přidávat rozpočet má smysl tam,
   * kde už něco zabralo samo. U každého je i to, jak se kolem vydání hnuly
   * objednávky — souvislost, ne důkaz.
   */
  candidates?: DigestPost[];
  /** Hlásí Instagram propagaci? Bez toho se placené od neplaceného nepozná */
  boostKnown?: boolean;
}

/** Řádek v seznamu starších přehledů */
export interface DigestArchiveRow {
  at: string;
  headline: string;
  orders: number | null;
  revenue: number | null;
  currency: string;
}

/** Nastavení napojení na Google Analytics přes Sequel */
export interface Ga4Config {
  enabled: boolean;
  /** Odkud čísla: Google napřímo (servisní účet z Reklam), nebo Sequel */
  provider?: 'google' | 'sequel';
  /** Číslo služby GA4 (u Googlu) */
  propertyId?: string;
  /** Vybrané služby (víc webů pod jedním účtem — čísla se sčítají) */
  propertyIds?: string[];
  /** E-mail servisního účtu — přidává se do GA4 jako uživatel */
  serviceEmail?: string;
  hasKey: boolean;
  endpoint: string;
  /**
   * Který zdroj v Sequelu se má ptát.
   *
   * Pod jedním klíčem jich bývá víc (GA4, databáze, HubSpot…) a dotaz bez
   * něj skončí hláškou „app_id is required". Jediný zdroj se doplní sám.
   */
  appId: string;
  /** Co se v Sequelu našlo — na výběr v nastavení */
  apps: { id: string; name: string }[];
  lastAt: string | null;
  lastError: string | null;
  ready: boolean;
}

/** Návštěvnost z Google Analytics (přes Sequel) */
export interface DigestGa4 {
  at: string;
  /** Který web ta čísla měří — zatím jen český, objednávky jsou ze všech trhů */
  scope?: string;
  window: { sessions: number | null; users: number | null; purchases: number | null; revenue: number | null };
  prevWindow: { sessions: number | null; users: number | null; purchases: number | null; revenue: number | null };
  sources: { name: string; sessions: number }[];
  conversion: number | null;
  prevConversion: number | null;
  text: string;
  error: string | null;
}

/** Jeden měsíc návštěvnosti — na graf dlouhodobého vývoje */
export interface Ga4Month {
  /** `YYYYMM` z GA4, převedené na `YYYY-MM` */
  month: string;
  sessions: number;
  users: number;
  purchases: number;
  revenue: number;
}

/** Kanál, stránka nebo zařízení — všechno má stejný tvar */
export interface Ga4Slice {
  name: string;
  sessions: number;
  users: number;
  purchases: number;
  revenue: number;
  /** Konverzní poměr v procentech; null = nedá se spočítat */
  conversion: number | null;
  /** Průměrná útrata na návštěvu — podle ní se pozná drahý kanál */
  perSession: number | null;
}

/**
 * Cesta k nákupu.
 *
 * GA4 umí spočítat, kolik návštěv skončilo košíkem, kolik pokladnou a kolik
 * nákupem. Tři čísla stačí na to, aby bylo vidět, kde se lidé ztrácejí —
 * a to je otázka, kterou samotná konverze nezodpoví.
 */
export interface Ga4Funnel {
  sessions: number;
  addToCarts: number;
  checkouts: number;
  purchases: number;
}

/**
 * Hlubší rozbor návštěvnosti.
 *
 * Denní snímek odpovídá na „kolik jich přišlo". Tohle odpovídá na „odkud,
 * kudy a co z toho bylo" — a dá se dívat až dva roky zpátky, protože
 * u sezónního zboží je roční pohled to jediné, co má smysl.
 */
export interface Ga4Deep {
  at: string;
  /** Za kolik dní zpátky se to počítalo */
  days: number;
  scope: string;
  /** Měsíční řada za celé období — na graf */
  months: Ga4Month[];
  /** Odkud lidé chodí (`sessionSourceMedium`) */
  channels: Ga4Slice[];
  /** Kde přistávají — nejčastější vstupní stránky */
  landings: Ga4Slice[];
  /** Které stránky se čtou nejvíc — články, kategorie, produkty */
  pages: Ga4Slice[];
  /** Mobil, počítač, tablet */
  devices: Ga4Slice[];
  /** Země návštěvníků — proti zemím objednávek je vidět, kde se neprodává */
  countries: Ga4Slice[];
  funnel: Ga4Funnel;
  error: string | null;
}

export interface DigestDay {
  /** YYYY-MM-DD */
  day: string;
  orders: number;
  revenue: number;
}

/**
 * Čísla přehledu. Počítají se z feedu objednávek při každém otevření —
 * je to jen několik dotazů do databáze, žádná AI a žádná síť.
 */
export interface DigestFacts {
  /** Převažující měna; v ní jsou hodnoty v grafech a v průměru */
  currency: string;
  today: DigestTotals;
  yesterday: DigestTotals;
  /**
   * Posledních 30 dní — hlavní okno přehledu.
   *
   * Kalendářní měsíc je na začátku měsíce k ničemu: druhého září se dvěma
   * dny srovnávanými proti dvěma dnům srpna vychází cokoli a AI z toho pak
   * píše nesmysly. Klouzavých třicet dní je stejně dlouhé pořád, takže se
   * z něj počítá zboží, země, doprava, platby i průměrná objednávka.
   */
  window: DigestTotals;
  /** Třicet dní před tím — s čím se okno srovnává */
  prevWindow: DigestTotals;
  /**
   * Kalendářní měsíc. Zůstává, protože „jak jsme na tom v září" je otázka,
   * kterou si člověk stejně klade — jen se z něj nedělají závěry.
   */
  month: DigestTotals;
  /** Stejný počet dní minulého měsíce — jinak by se 3. září srovnávalo s celým srpnem */
  prevMonth: DigestTotals;
  monthLabel: string;
  /** Kolikátý den měsíce to je — podle toho se pozná, že je měsíc krátký */
  monthDays: number;
  /** Posledních 30 kalendářních dnů na graf */
  days: DigestDay[];
  countries: DigestSlice[];
  shipments: DigestSlice[];
  payments: DigestSlice[];
  /** Nejprodávanější zboží za posledních 30 dní */
  products: DigestProduct[];
  /** Kolik objednávek z posledních 30 dní je od zákazníků, kteří u nás už nakoupili */
  returning: number;
  /** Průměrná objednávka za posledních 30 dní v převažující měně */
  average: number;
  /** Zjištění spočítaná v kódu — podklad pro postřehy i samostatná karta */
  signals: DigestSignal[];
  /** Stavy objednávek v okně — kolik čeká na platbu, kolik je vyřízených */
  statuses: DigestSlice[];
  /**
   * Nákupy, ne objednávky.
   *
   * Když zákazníkovi neprojde platba nebo si něco přikoupí, založí druhou
   * objednávku. Pro tržbu jsou to dvě, pro otázku „kolik lidí u nás nakoupilo"
   * jedna — proto se objednávky téhož e-mailu do dvou dnů slučují.
   */
  purchases: number;
  /** Kolik objednávek se do nákupů slilo (druhé pokusy, dokupy) */
  duplicates: number;
  /** Velikosti po kategoriích — délka kšand a šířka kravaty se nesčítají */
  sizes: DigestSizeGroup[];
  /** Dlouhodobý kontext — rok zpátky, loňské okno, sezóny */
  history: DigestHistory;
  /** Sociální sítě; null = Instagram v téhle instalaci není */
  social: DigestSocial | null;
  /** Kdy naposledy dorazil feed — ať se pozná, že čísla nejsou čerstvá */
  feedAt: string | null;
  /** Kolik objednávek feed vůbec zná (prázdný přehled se má umět vysvětlit) */
  known: number;
}

/**
 * Co čeká na vyřízení.
 *
 * Nestačí příznak „zodpovězeno" ze serveru: odpověď odeslaná odjinud ho
 * nenastaví a přehled pak dokola připomíná něco, co je dávno hotové. Bere
 * se proto celé vlákno — když v něm po zprávě něco odešlo, je vyřízeno.
 */
export interface DigestTask {
  kind: 'mail' | 'chat';
  /** ID zprávy nebo konverzace — přehled na ni umí rovnou skočit */
  id: string;
  who: string;
  subject: string;
  preview: string;
  at: string;
  /** Reklamace, nedoručená zásilka, naštvaný zákazník — nahoru a zvýraznit */
  urgent: boolean;
  /** Proč to tady je */
  reason: string;
}

/**
 * Signál — hotové zjištění spočítané **v kódu**, bez AI.
 *
 * Srovnávat dvě čísla umí kód líp než model: nespočítá se špatně a nikdy
 * si nic nepřimyslí. Signály jsou proto to, co se ukazuje jako fakt, a taky
 * to jediné, o co se smí opřít postřeh od AI.
 */
export interface DigestSignal {
  /** up = roste, down = klesá, watch = k pohlídání, info = jen údaj */
  kind: 'up' | 'down' | 'watch' | 'info';
  text: string;
  /** Čísla, ze kterých to plyne — v rozhraní pod větou, ať jde ověřit */
  basis: string;
}

/**
 * Jeden postřeh.
 *
 * `basis` není ozdoba: bez ní se nedá poznat, jestli za radou stojí čísla,
 * nebo jestli si model jen musel něco vymyslet. Právě proto se vypisuje —
 * tvrzení, pod kterým není konkrétní číslo, se pozná na první pohled.
 */
/**
 * Čeho se postřeh týká. Podle toho se v přehledu ukáže u té metriky, které
 * se týká — jinak stojí všechny postřehy v jednom seznamu a k číslu nahoře
 * si je musí každý přiřadit sám.
 */
export type DigestMetric = 'dnes' | 'okno' | 'prumer' | 'ceka' | 'navstevnost' | 'site' | 'udalosti';

export interface DigestNote {
  /** trend = co se děje s čísly, napad = návrh, pozor = riziko */
  kind: 'trend' | 'napad' | 'pozor';
  text: string;
  /** Čísla, ze kterých to plyne */
  basis: string | null;
  /** U návrhu: podle čeho se pozná, že zabral */
  check: string | null;
  /** U kterého čísla se má bod ukázat; null = jen v seznamu postřehů */
  metric?: DigestMetric | null;
}

/**
 * Postřehy od AI.
 *
 * Jediná část přehledu, která stojí peníze a čas, a proto se dělá nejvýš
 * jednou za 24 hodin. Předchozí postřehy i čísla, ze kterých vznikly, se
 * ukládají — AI tak vidí, co navrhla minule a jak to dopadlo.
 */
export interface DigestInsight {
  at: string;
  headline: string;
  notes: DigestNote[];
  /** Navázání na minulý přehled — co se z něj potvrdilo nebo nepotvrdilo */
  followUp: string | null;
  /**
   * Na co se podívat příště.
   *
   * Vlastní poznámka AI pro sebe: jde do zadání dalšího přehledu, takže si
   * může říct „zítra ověřím, jestli propad ve čtvrtek byl svátek" a druhý den
   * na to navázat. Je vidět i v okně, takže se dá přečíst i přepsat.
   */
  focus: string | null;
  /** Otázky, na které se podle AI vyplatí doptat — kliknutím se pošlou */
  questions: string[];
  model: string;
}

/**
 * Ručně zapsaná událost — akce, dovolená, inventura nebo cokoli, co čísla
 * vysvětluje. Bez ní se z propadu v datech nedá poznat důvod, a za rok si
 * ho nikdo nepamatuje.
 */
export type ShopEventKind = 'akce' | 'dovolena' | 'inventura' | 'jine';

export interface ShopEvent {
  id: number;
  kind: ShopEventKind;
  title: string;
  /** Den ve tvaru YYYY-MM-DD; u jednodenní události je `to` stejné */
  from: string;
  to: string;
  note: string;
  /**
   * Odkud událost je. `webtext` znamená, že vznikla z naplánované změny
   * textů na webu — akce se na webu ohlašuje, takže datum i obsah už někdo
   * jednou zapsal a psát totéž podruhé by nikdo nedělal.
   */
  source?: 'rucne' | 'webtext';
}

/** Událost i s tím, co se v jejích dnech dělo. */
export interface ShopEventImpact extends ShopEvent {
  days: number;
  /** Událost je teprve před námi — měřit není co */
  future: boolean;
  orders: number;
  revenue: number;
  currency: string;
  /** Objednávek na den v události */
  perDay: number;
  /** Objednávek na den v běžném provozu před ní; null, když není z čeho */
  basePerDay: number | null;
  deltaPct: number | null;
  /** Odhad rozdílu v penězích za celé období proti běžnému provozu */
  moneyDiff: number | null;
  posts: number;
  likes: number;
  comments: number;
}

/** Jedna otázka a odpověď v doptávání nad přehledem */
export interface DigestTurn {
  role: 'user' | 'ai';
  text: string;
}

/**
 * Souhrn rozdělané práce.
 *
 * Vypisovat každou objednávku a zprávu zvlášť nemá ráno smysl — jde o to,
 * jestli něco leží, ne který kus to je. Detail se dá rozbalit.
 */
export interface DigestPending {
  /** Objednávky, které ještě nikam neodešly (a nejsou stornované) */
  unshipped: number;
  /** Z nich ty, co čekají na zaplacení déle než tři dny */
  unpaidOld: number;
  /** Kolik dní čeká ta nejstarší neodeslaná */
  oldestDays: number | null;
  /** Zprávy bez odpovědi a z nich naléhavé */
  mails: number;
  urgentMails: number;
  /** Chaty, kde poslední slovo má zákazník */
  chats: number;
}

export interface DigestReport {
  facts: DigestFacts;
  /** Návštěvnost z GA4; null = není zapnutá */
  ga4: DigestGa4 | null;
  /** Souhrn — to se ukazuje; jednotlivé řádky jsou až pod rozbalením */
  pending: DigestPending;
  tasks: DigestTask[];
  insight: DigestInsight | null;
  /**
   * Postřehy jsou ze včerejška (nebo žádné) a dnešní se dají sestavit.
   *
   * Otevření okna samo nic negeneruje: čísla jsou z databáze hned, ale
   * postřehy stojí čas i peníze a člověk se často jen chce podívat na
   * včerejšek. Tohle říká oknu, že má nabídnout tlačítko.
   */
  insightStale: boolean;
  /** Kdy se postřehy smějí dělat znovu (do té doby se ukazují uložené) */
  nextInsightAt: string | null;
  /** Proč postřehy nejsou — chybí klíč, spadla síť, ještě se nedělaly */
  insightError: string | null;
  /** Chat se ptá po síti; když nevyjde, přehled kvůli tomu nepadá */
  chatError: string | null;
}

export interface CodeShorthand {
  /** Číslo objednávky ve feedu — u faktury je jiné než hledané číslo */
  code: string;
  shipmentShort: string | null;
  paymentShort: string | null;
}

/**
 * Slovník zkratek i s tím, z čeho se sestavil.
 *
 * Kdyby zůstal prázdný, `scope` je jediné, co řekne proč: jestli nejsou
 * stažené objednávky, nebo jestli stažené jsou, ale doprava v nich chybí.
 */
export interface ShorthandView {
  rows: ShorthandRow[];
  scope: { orders: number; withShipment: number; withPayment: number };
}

/**
 * Řádek slovníku — jeden **dopravce nebo způsob platby**, ne jeden název.
 *
 * Ve feedu není „Zásilkovna", ale konkrétní výdejna („PPL ParcelBox - ABOX
 * BRN Kounicova (Billa)"). Názvů jsou stovky, jeden na pobočku, a na odznaku
 * má stát „PPL", ať je to kterákoli — proto se slučují do rodin.
 */
export interface ShorthandRow {
  kind: 'shipment' | 'payment';
  /** Jméno rodiny — „PPL", „Zásilkovna", „Dobírka" */
  name: string;
  /** Zadaná zkratka; prázdné = platí jméno rodiny */
  short: string;
  guess: string;
  /** U kolika objednávek se rodina vyskytla */
  count: number;
  /** Kolik různých názvů do ní spadá — u dopravy desítky poboček */
  distinct: number;
  /** Pár názvů na ukázku, aby bylo vidět, co se slilo dohromady */
  samples: string[];
}

export interface KnowledgeDoc {
  id: number;
  title: string;
  content: string;
}

/** Jazykové mutace e-shopu (dle produktového feedu) */
export type MailLang = 'cz' | 'sk' | 'en';

/** Osoba pro podpis e-mailu (kulatá fotka, jméno, pozice a jméno odesílatele v každém jazyce) */
export interface Person {
  id: number;
  name: string;
  positions: Record<MailLang, string>;
  /** Zobrazované jméno odesílatele, např. „Petra z Quentino" / „Petra from Quentino" */
  displayNames: Record<MailLang, string>;
  photoPath: string | null;
}

export interface ContactHit {
  email: string;
  name: string;
}

/** Strukturovaný podpis značky — vše se generuje v jazyce e-mailu (CZ/SK/EN) */
export interface SigConfig {
  phone: string;
  names: Record<MailLang, string>;
  emails: Record<MailLang, string>;
  taglines: Record<MailLang, string>;
  webs: Record<MailLang, string>;
}

export interface ProductHit {
  code: string;
  image: string | null;
  title: Record<MailLang, string>;
  url: Record<MailLang, string>;
  price: Record<MailLang, string>;
  /** Hlavní kategorie z feedu (PRIMARY_YN=1); prázdné, pokud feed kategorie neposílá */
  category?: string;
  /** Všechny kategorie produktu */
  categories?: string[];
  manufacturer?: string;
  /** Text dostupnosti z e-shopu, např. „Skladem více než 20 ks" */
  availability?: string;
  /** Počet kusů skladem; null = feed hodnotu neposlal */
  stock?: number | null;
  /**
   * Varianty i se zásobou, rovnou u karty v seznamu.
   *
   * Souhrn na produktu sečítá všechny délky dohromady, takže „14 ks" nic
   * neříká o tom, jestli je na regálu ta jedna délka, která zrovna došla —
   * a kvůli tomu se dřív musela otevírat karta u každého produktu zvlášť.
   */
  variants?: ProductHitVariant[];
}

/** Varianta ve výpisu katalogu — jen to, co se vejde na kartu */
export interface ProductHitVariant {
  code: string;
  /** „Délka: 120cm" */
  label: string;
  stock: number | null;
}

/** Dotaz do katalogu pro prohlížeč produktů (stránkovaně) */
export interface ProductQuery {
  query?: string;
  category?: string;
  /** true = jen produkty se skladovou zásobou > 0 */
  inStockOnly?: boolean;
  sort?: 'title' | 'price' | 'stock';
  offset?: number;
  limit?: number;
  lang?: MailLang;
}

export interface ProductPage {
  items: ProductHit[];
  total: number;
  offset: number;
  limit: number;
}

/** Kategorie v katalogu i s počty produktů — pro filtr v prohlížeči */
export interface ProductFacets {
  categories: { name: string; count: number }[];
  total: number;
}

/** Jak se produkt vloží do těla e-mailu */
export type ProductCardStyle = 'card' | 'compact' | 'image';

export interface FeedStatus {
  url: string;
  count: number;
  lastSync: string | null;
  /**
   * Kolik variant katalog zná. Nula u neprázdného katalogu znamená, že se
   * feed stahoval starší verzí aplikace — varianty se tehdy neukládaly.
   */
  variants?: number;
}

export interface CategoryRule {
  field: 'from' | 'subject';
  contains: string;
  category: Category;
}

export interface AiReplyRequest {
  messageDbId: number;
  /** Krátká strohá poznámka od uživatele, ze které AI vytvoří plnou odpověď */
  note: string;
  /** Jazyk odpovědi; 'auto' = jazyk původní zprávy, jinak ISO kód (cs, sk, en…) */
  language: string;
}

export interface SyncState {
  accountId: number;
  syncing: boolean;
  error: string | null;
  lastSync: string | null;
}

export const CATEGORY_LABELS: Record<Category, string> = {
  orders: 'Objednávky',
  people: 'Lidé',
  companies: 'Firmy',
  other: 'Ostatní'
};

export const DEFAULT_BRAND_PROMPT = `Jsi asistent pro psaní e-mailů značky Quentino. Quentino je lovebrand – komunikace je vždy vřelá, pozitivní, lidská a vstřícná. Piš přátelsky, ale profesionálně. Zákazník se má po přečtení cítit dobře. Používej přirozenou češtinu (nebo jazyk konverzace), žádné fráze typu "S pozdravem tým podpory". Buď konkrétní a řeš věc zákazníka.

DŮLEŽITÝ KONTEXT: Quentino je internetový obchod (e-shop). Objednávky ZASÍLÁME přepravcem na adresu zákazníka – osobní vyzvednutí nenabízíme, pokud to ve vlákně není výslovně zmíněno. NIKDY si nevymýšlej fakta: termíny doručení, ceny, stavy objednávek, podmínky vracení apod. uváděj jen tehdy, když vyplývají z e-mailového vlákna nebo z poskytnutých firemních znalostí. Pokud informaci nemáš, formuluj odpověď obecně, nebo napiš, že věc ověříme a ozveme se.`;

/* ==================== Instagram ==================== */

export interface IgAccount {
  id: number;
  igUserId: string;
  username: string;
  /** Kód trhu, ke kterému účet patří (CS, EN, DE…) */
  lang: string;
  color: string;
  /** Zdrojový účet, ze kterého se čerpají příspěvky */
  isSource: boolean;
  tokenExpires: string | null;
  connectedAt: string;
  lastError: string | null;
  /** Facebook stránka, přes kterou účet publikuje */
  pageId: string;
  pageName: string;
  /** Zveřejnit stejný obsah i na té stránce */
  shareFb: boolean;
}

export interface IgMarket {
  lang: string;
  label: string;
  /** Čím se trh liší — jde přímo do promptu */
  note: string;
  /** Hashtagy, ze kterých může model vybírat */
  tags: string;
  color: string;
  enabled: boolean;
}

export interface IgBrand {
  context: string;
  loveOn: boolean;
  love: string;
  tones: string[];
  avoid: string;
  rules: string;
  /** Jak velkou volnost má model v emoji */
  emoji: 'none' | 'sparse' | 'free';
  /** Kolik variant popisku na trh model vytvoří */
  variants: number;
  /** Přibalit ke generování znalostní bázi z Nastavení */
  useKnowledge: boolean;
}

export interface IgConnection {
  hasAppId: boolean;
  hasAppSecret: boolean;
  appId: string;
  callbackUrl: string;
  storage: { url: string; bucket: string; hasKey: boolean };
  autoSync: boolean;
}

export interface IgOverview {
  accounts: IgAccount[];
  /** Kolik účtů má přístup platný míň než 10 dní */
  expiringSoon: number;
  markets: IgMarket[];
  brand: IgBrand;
  connection: IgConnection;
  storageReady: boolean;
  queued: number;
  failed: number;
  hasSource: boolean;
}

export interface IgSourcePost {
  id: number;
  igMediaId: string;
  mediaType: string;
  permalink: string;
  caption: string;
  postedAt: string;
  likeCount: number;
  commentCount: number;
  childCount: number;
  /** Trhy, kde už příspěvek vyšel */
  done: string[];
  /** Trhy, kde je rozepsaný nebo čeká ve frontě */
  pending: string[];
}

export interface IgMediaItem {
  id?: number;
  path: string;
  mime: string;
  isVideo: boolean;
  width?: number | null;
  height?: number | null;
  coverOffset?: number | null;
  /** `ig:<id>` u médií převzatých z vlastního účtu */
  sourceUrl?: string | null;
}

export interface IgCaption {
  id: number;
  lang: string;
  variants: string[];
  chosen: number;
  /** Text, který se opravdu odešle (vybraná varianta nebo ruční úprava) */
  text: string;
  status: 'draft' | 'approved' | 'published';
  edited: boolean;
}

/** Přání z telefonu: kdy a kam má příspěvek vydat Mac. */
export interface IgPrani { at: string; channels: string }
/** Odpověď Macu na přání (`instagram/vydani.ts`). */
export interface IgVydani { at: string; od: string; kdo: string; zarazeno?: boolean; chyba?: string }

export interface IgPost {
  id: number;
  kind: 'new' | 'source';
  sourcePostId: number | null;
  brief: string;
  mediaNote: string;
  createdAt: string;
  /**
   * Kdy má příspěvek podle plánu vyjít.
   *
   * Není to naplánovaná publikace — ta vzniká, až jsou hotová média
   * i text. Tohle je záměr, podle kterého se pozná, co je na tenhle
   * týden rozdělané a co se nestihlo.
   */
  planAt: string;
  /** Proč vznikl: nejprodávanější, opomíjené, sezóna, ze zákulisí */
  planKind: string;
  /** Krátký název do přehledu — v plánu i mezi rozdělanými */
  planTitle: string;
  /**
   * Odkud příspěvek pochází: `ai` z návrhu plánovače, `hand` od člověka,
   * `repost` z přepisu vlastního příspěvku. V jednom seznamu je potřeba
   * poznat, co vymyslela aplikace a co jsem psal sám.
   */
  origin: 'ai' | 'hand' | 'repost' | string;
  /** Nápad na fotku nebo video */
  planIdea: string;
  /** Ke kterému produktu se váže (kód z katalogu) */
  planCode: string;
  /**
   * Odsouhlasený k publikaci.
   *
   * Mezi „je to hotové" a „může to ven" je krok, který dělá hlava.
   * Naplánovaná publikace bez něj neodejde — a každá změna textu nebo
   * médií schválení shodí, aby se nedalo odsouhlasit prázdné a dopsat
   * cokoli.
   */
  approved: boolean;
  approvedAt: string;
  /** Naplánováno v telefonu, vydá Mac */
  vydat?: IgPrani | null;
  /** Jen v telefonu: co na to Mac */
  vydani?: IgVydani | null;
  media: IgMediaItem[];
  captions: IgCaption[];
  /** Trhy, pro které je vypálené vlastní video s titulky. */
  videoLangs?: string[];
  /** Má se reel objevit i v mřížce profilu? */
  reelFeed?: boolean;
  /** Klíč příspěvku společný všem zařízením */
  shareId?: string;
  /** Kolik fotek a videí má příspěvek na jiném zařízení (tady žádné) */
  mediaJinde?: number;
  sourceCaption?: string;
  sourcePermalink?: string;
  /** Zavřená připomínka `druh@termín` */
  alertSkryto?: string;
}

/** Fotka k produktu pro příspěvek — z knihovny, e-shopu nebo kabiny */
export interface IgProduktFotka {
  kod: string;
  zdroj: 'knihovna' | 'eshop' | 'kabina';
  /** Soubor na disku (knihovna, kabina) */
  soubor: string;
  /** Adresa na e-shopu (stáhne se, až když se vybere) */
  url: string;
  nazev: string;
  hlavni: boolean;
}

/** Skupina produktů pro příspěvek */
export type IgSkupina = 'vyber' | 'novinky' | 'bestsellery' | 'lezaky' | 'kategorie';

/** Výsledek kreslení obrázků k příspěvku */
export interface IgObrazekVysledek {
  soubory: string[];
  chyby: string[];
  /** Kolik stálo tohle kreslení ($) */
  utraceno: number;
  /** Útrata za tento měsíc a strop ($) */
  mesic: number;
  strop: number;
}

/** Výsledek hromadné akce nad příspěvky */
export interface IgHromadne {
  hotovo: number;
  chyby: string[];
}

/**
 * Co se má pohnout, aby plán nevyšel naprázdno.
 *
 * `media` — chybí fotky a termín je do tří dnů (fotit se musí stihnout).
 * `approve` — je hotovo, ale nikdo to neodsouhlasil, a termín je do dne.
 * `late` — termín už minul a příspěvek nevyšel.
 */
export interface IgAlert {
  postId: number;
  kind: 'media' | 'approve' | 'late';
  /** Kdy měl nebo má vyjít */
  at: string;
  title: string;
}

/**
 * Nastavení plánovače příspěvků.
 *
 * Kolik a kdy — zbytek si plánovač domyslí z prodejů. Dny v týdnu místo
 * „každý třetí den" schválně: lidé chodí na sítě jinak ve středu večer
 * a jinak v neděli ráno.
 */
export interface IgPlanSetup {
  /** Kolik příspěvků na měsíc */
  count: number;
  /** Ve které dny v týdnu (0 = neděle) */
  days: number[];
  /** V kolik hodin */
  hour: number;
  /** Kolik procent má být o tom, co se prodává; zbytek je opomíjené, sezóna, zákulisí */
  mixBest: number;
  /** Pro které trhy se budou psát texty */
  langs: string[];
  /** Co nesmí plánovač pominout — vlastní poznámka k měsíci */
  note: string;
}

/** Jeden navržený příspěvek, než se z něj stane rozdělaný. */
export interface IgPlanProposal {
  day: string;
  hour: number;
  kind: string;
  title: string;
  text: string;
  idea: string;
  code: string;
  tags: string[];
}

/** Příspěvek v plánu i s tím, co k němu ještě chybí. */
export interface IgPlanned {
  id: number;
  at: string;
  kind: string;
  title: string;
  idea: string;
  code: string;
  /** Kolik má médií a hotových textů — podle toho se pozná, co se nestíhá */
  media: number;
  texts: number;
  state: 'waiting' | 'ready' | 'scheduled' | 'published';
}

/** Naplánovaný příspěvek i s texty — schvalování na telefonu */
export interface IgKeSchvaleni extends IgPlanned {
  approved: boolean;
  /** Fotky jsou na jiném zařízení, tady jen náhled */
  jinde: boolean;
  /** Připomínka: chybí fotka, schválení, nebo měl už vyjít */
  alert: '' | IgAlert['kind'];
  /** Cesta k náhledu první fotky */
  nahled: string;
  texty: { lang: string; text: string }[];
}

/** Kam publikace míří: jen Instagram, jen Facebook stránka, nebo obojí. */
export type IgChannels = 'ig' | 'fb' | 'ig+fb';

export interface IgJob {
  id: number;
  captionId: number;
  postId: number;
  lang: string;
  username: string;
  color: string;
  state: 'scheduled' | 'publishing' | 'done' | 'failed';
  scheduledAt: string;
  finishedAt: string | null;
  permalink: string | null;
  error: string | null;
  /** Výsledek sdílení na Facebook stránku */
  fbPostId: string | null;
  fbError: string | null;
  channels: IgChannels;
  preview: string;
}

/* ==================== Chat ==================== */

export interface ChatConfig {
  /** Adresa Supabase projektu chatu */
  url: string;
  hasKey: boolean;
  /** Adresa nasazeného chatu (Vercel) — kvůli produktovým kartám */
  apiBase: string;
  ready: boolean;
  /** Kdo odpovídá — osoba ze stejného seznamu jako podpisy v poště */
  operatorPersonId: number | null;
  /** Kdy připojit podpis: jen k první odpovědi, ke každé, nebo nikdy */
  signMode: 'first' | 'always' | 'off';
  /** Co se píše za jméno — „Petra, Quentino" */
  signSuffix: string;
  /**
   * Kdy se naposledy povedlo projekt oťukat.
   *
   * Bezplatný tarif Supabase projekt po několika dnech bez jediného dotazu
   * uspí a chat na webu přestane fungovat. Aplikace ho drží vzhůru, ale jen
   * když sama běží — proto je to vidět v nastavení.
   */
  lastSeen: string;
  /** Kolik dní je projekt bez ozvání; -1 = zatím se neozval nikdy */
  idleDays: number;
}

export interface ChatOverview {
  config: ChatConfig;
  /** Nepřečtené zprávy celkem */
  unread: number;
  /** Kolik konverzací čeká na odpověď */
  waiting: number;
  persons: { id: number; name: string; short: string }[];
}

/**
 * Kdo čeká na odpověď. Nepřečtené zprávy to nejsou: zprávu lze přečíst
 * a nechat ji ležet — čeká ten rozhovor, kde poslední slovo má zákazník.
 */
export interface ChatWaiting {
  pocet: number;
  /** Jak dlouho čeká ten nejdéle čekající, v minutách. */
  minut: number;
  /** Pár jmen do bubliny; víc se jich tam stejně nevejde. */
  jmena: string[];
  /** Nejdéle čekající rozhovor — na ten vede odkaz z upozornění. */
  id: string;
}

export interface ChatConversation {
  id: string;
  sessionId: string;
  status: string;
  name: string | null;
  email: string | null;
  phone: string | null;
  /** cs | sk | en */
  locale: string;
  lastMessageAt: string;
  unread: number;
  channel: string;
  createdAt: string;
  /** Kdy zákazník zavřel widget */
  leftAt: string | null;
  /** Poslední zpráva je od nás — odpovězeno (i z Telegramu nebo webového adminu) */
  answered: boolean;
  /** Začátek poslední zprávy (telefon ji ukazuje v seznamu) */
  lastText?: string;
}

export interface ChatMessage {
  id: string;
  conversationId: string;
  sender: 'customer' | 'operator' | 'system' | string;
  content: string;
  contentType: string | null;
  createdAt: string;
  readAt: string | null;
}

export interface ChatProduct {
  id: string;
  name: string;
  price: string;
  imgUrl: string;
  url: string;
  domain: string;
}

/* ---------- Překlady produktů ---------- */

export type PtransState = 'missing' | 'same' | 'source' | 'ok' | 'stale' | 'manual';

export interface PtransLanguage {
  code: string;
  label: string;
  enabled: boolean;
}

export interface PtransSettings {
  sourceLang: string;
  languages: PtransLanguage[];
  fields: Record<string, boolean>;
  prompt: string;
  glossary: { source: string; targets: Record<string, string> }[];
  googleTitle: Record<string, string>;
  limits: {
    seoTitle: number; seoDesc: number;
    googleTitle: number;
    /** Kolik z titulku Google v inzerátu zobrazí — sem se cílí */
    googleTitleVisible: number;
    googleDesc: number;
  };
  model: string;
  concurrency: number;
  secondsPerUnit: number;
  /** Naměřená rychlost modelu (viz ptrans/activity.ts) */
  speed?: { wait: number; cps: number };
}

export interface PtransProduct {
  code: string;
  title: string;
  image: string | null;
  category: string;
  manufacturer: string;
  availability: string;
  /**
   * Kusy skladem z feedu; `null`, když je feed neuvádí.
   *
   * Ukazuje se při výběru produktů do článku: článek se píše na týdny
   * dopředu a odkazovat v něm na vyprodaný kus znamená posílat čtenáře na
   * stránku, kde si nic nekoupí.
   */
  stock: number | null;
  price: string;
  active: boolean;
  /** Z online feedu, nebo z ručně nahraného souboru */
  origin: 'feed' | 'file';
  /** Odkaz do e-shopu, ať jde produkt otevřít a podívat se, jak vypadá */
  url: string;
  /** Stav po jazycích — kolik polí čeká z celkového počtu */
  states: Record<string, { total: number; todo: number; worst: PtransState }>;
  /** Jazyky, kde je hotové úplně všechno */
  doneLangs: string[];
  /** Jazyky, kde ještě něco chybí */
  todoLangs: string[];
}

/* ---------- Google Nákupy a audit ---------- */

export type PtransGoogleField = 'google_title' | 'google_desc' | 'google_color' | 'google_gender'
  | 'google_age' | 'google_condition' | 'google_bundle' | 'google_identifier';

export interface PtransGoogleView {
  lang: string;
  fields: {
    field: PtransGoogleField;
    label: string;
    value: string;
    /** Co je právě teď ve feedu */
    feed: string;
    /** Co by aplikace zapsala */
    suggested: string;
    manual: boolean;
  }[];
  /** Proč vyšel set tak, jak vyšel */
  bundleReason: string;
  bundleLearned: boolean;
}

export interface PtransColorRule {
  source: string;
  base: string;
  hits: number;
  origin: 'feed' | 'rule' | 'manual';
  locked: boolean;
}

export interface PtransBaseColor {
  key: string;
  labels: Record<string, string>;
}

export interface PtransBundleRule {
  category: string;
  pattern: string;
  isBundle: boolean;
  hits: number;
  updatedAt: string | null;
}

export interface PtransAttributeRules {
  gender: { match: string; value: 'male' | 'female' | 'unisex' }[];
  age: { match: string; value: 'adult' | 'kids' | 'infant' | 'newborn' | 'toddler' }[];
  defaultGender: 'male' | 'female' | 'unisex';
  defaultAge: 'adult' | 'kids' | 'infant' | 'newborn' | 'toddler';
  condition: 'new' | 'refurbished' | 'used';
}

export type PtransSeverity = 'error' | 'warn' | 'info';

export interface PtransIssue {
  key: string;
  severity: PtransSeverity;
  message: string;
  field?: string;
  /** Aplikace to umí spravit sama */
  fixable?: boolean;
}

export interface PtransAudit {
  code: string;
  title: string;
  lang: string;
  score: number;
  issues: PtransIssue[];
}

export interface PtransAuditSummary {
  checked: number;
  averageScore: number;
  byLang: { lang: string; average: number; errors: number; warnings: number }[];
  top: { key: string; severity: PtransSeverity; message: string; count: number }[];
}

export interface PtransField {
  code: string;
  lang: string;
  field: string;
  /** Co je v feedu */
  value: string;
  /** Odpovídající zdrojový text */
  source: string;
  state: PtransState;
  /** Náš překlad, pokud existuje */
  translated: string | null;
  translatedAt: string | null;
  model: string;
  manual: boolean;
  /**
   * Co v textu přišlo z paměti odstavců, ne od modelu: `b` = pořadí
   * odstavce, `s` = text (celý odstavec nebo věta). Náhled to podbarví,
   * ať se to dá zkontrolovat.
   */
  reuseMarks?: { b: number; s: string }[];
}

/** Produkt, který se v běhu právě dokončil — seznam se podle toho obnoví. */
export interface PtransProductDone {
  code: string;
  title: string;
  ok: boolean;
  /** Kolik polí šlo z paměti */
  reused: number;
  memory?: number;
  /** Kolik vět či odstavců se dosadilo z paměti uvnitř polí */
  sentences?: number;
  /** Kolik vět šlo modelu podle vzoru podobné věty */
  patterned?: number;
  /** Co zůstalo nehotové — „sk:long" */
  failed?: string[];
}

export type PtransFieldStatus = 'pending' | 'memory' | 'waiting' | 'writing' | 'done' | 'failed';

/** Pole rozpracovaného produktu — co s ním zrovna je. */
export interface PtransFieldActivity {
  lang: string;
  field: string;
  status: PtransFieldStatus;
  /** Kolik znaků textu má model napsat a kolik už napsal */
  expected: number;
  written: number;
  preview?: string;
  /** Kolik odstavců či vět se vzalo z paměti */
  fromMemory?: number;
  /** Kolik vět šlo modelu podle vzoru podobné věty */
  patterned?: number;
}

/** Produkt, který se právě překládá, a na co se u něj čeká. */
export interface PtransProductActivity {
  code: string;
  title: string;
  phase: 'start' | 'source' | 'waiting' | 'writing' | 'retry' | 'limit' | 'saving';
  since: number;
  until?: number;
  note?: string;
  received: number;
  fields: PtransFieldActivity[];
}

export interface PtransEstimate {
  products: number;
  fields: number;
  /** Kolik polí se vezme celých z paměti, bez modelu */
  memory: number;
  /** Kolik znaků textu napíše model */
  chars: number;
  seconds: number;
  speed: { wait: number; cps: number };
  lanes: number;
}

export interface PtransProgress {
  running: boolean;
  done: number;
  total: number;
  failed: number;
  /** Odhad zbývajícího času podle naměřené rychlosti */
  etaSeconds: number | null;
  secondsPerUnit: number;
  label: string;
  errors: string[];
  /** Naplnění pruhu 0–1 — podle textu, který model opravdu napsal */
  bar: number;
  products?: { done: number; total: number };
  fields?: { done: number; total: number };
  /** Co se právě překládá */
  current?: PtransProductActivity[];
  /** Naměřená rychlost modelu: vteřiny do prvního slova, znaky za vteřinu */
  speed?: { wait: number; cps: number };
  lanes?: number;
}

export interface PtransOverview {
  settings: PtransSettings;
  feed: { syncedAt: string | null; products: number };
  langs: { lang: string; todo: number; total: number; byState: Record<string, number> }[];
  running: PtransProgress | null;
  /** Kolik odstínů se umí převést na základní barvu pro Google */
  colors: { shades: number; mapped: number; missing: string[] };
  googleRules: PtransAttributeRules;
}

/** Znalost naučená z hotových překladů — nebo ručně dopsaná. */
export type PtransMemoryKind = 'term' | 'pattern' | 'example';

export interface PtransMemoryEntry {
  id?: number;
  kind: PtransMemoryKind;
  lang: string;
  source: string;
  target: string;
  category: string;
  hits: number;
  confidence: number;
  origin: 'feed' | 'manual';
  locked: boolean;
  updatedAt?: string;
}

export interface PtransMemoryStat {
  lang: string;
  terms: number;
  patterns: number;
  examples: number;
  manual: number;
}

export interface PtransLearnResult {
  lang: string;
  pairs: number;
  terms: number;
  patterns: number;
  examples: number;
  /** Kolik vět, odstavců a celých textů zná paměť překladů */
  sentences?: number;
}

/** Paměť vět a odstavců po jazycích. */
export interface PtransSegmentStat {
  lang: string;
  sentences: number;
  paragraphs: number;
  texts: number;
}

export interface PtransPage {
  rows: PtransProduct[];
  total: number;
  todo: number;
}

export interface PtransQuery {
  search?: string;
  category?: string;
  manufacturer?: string;
  lang?: string;
  /** `messy` = produkty s balastem v HTML popisu (obal z chatu, prázdné `<div>`) */
  state?: PtransState | 'todo' | 'messy' | 'all';
  field?: string;
  onlyActive?: boolean;
  /** `file` = pracovat jen s tím, co bylo nahráno ze souboru */
  origin?: 'all' | 'feed' | 'file';
  /** Jen tyhle kódy — pro dotažení čerstvého stavu konkrétních produktů */
  codes?: string[];
  limit?: number;
  offset?: number;
  sort?: 'title' | 'todo' | 'code';
}

export interface PtransPattern {
  category: string;
  lang: string;
  /** Tvar názvu odvozený z hotových překladů, např. „Men's {…} tie" */
  pattern: string;
  samples: number;
  matching: number;
}

export interface PtransDeviation {
  code: string;
  title: string;
  translated: string;
  category: string;
  lang: string;
  pattern: string;
}

export interface PtransConsistency {
  patterns: PtransPattern[];
  deviations: PtransDeviation[];
}

/** Návrh, jak vybočující název srovnat. Nic se nepřepisuje bez potvrzení. */
export interface PtransFixProposal {
  code: string;
  lang: string;
  category: string;
  current: string;
  suggested: string;
  pattern: string;
  /** Čím se návrh liší — pořadí slov, velká písmena, jiný tvar */
  note: string;
}

/** Dvojice variant k porovnání — jedna otázka na kategorii, jazyk a druh textu. */
export interface PtransTrial {
  id: number;
  code: string;
  lang: string;
  field: string;
  category: string;
  variantA: string;
  variantB: string;
  chosen: string;
  createdAt: string;
  title?: string;
}

/** Tvar, který si uživatel pro kategorii vybral. */
export interface PtransStyle {
  lang: string;
  category: string;
  kind: string;
  example: string;
  rejected: string;
  hits: number;
  updatedAt: string;
}

/* ==================== Články ==================== */

export interface ArticleLanguage {
  code: string;
  label: string;
  enabled: boolean;
  /** Doména trhu — z ní se skládají odkazy v článku */
  domain: string;
}

export interface ArticleSettings {
  sourceLang: string;
  languages: ArticleLanguage[];
  prompt: string;
  wordCount: number;
  model: string;
  researchTerms: boolean;
  productPrefix: string;
  articlePrefix: string;
  /**
   * Stránka importu textů v administraci e-shopu.
   *
   * V adrese je číslo serveru, na kterém e-shop běží, takže se nedá zapsat
   * napevno; prázdné se složí z adresy administrace, kterou aplikace zná
   * kvůli fakturám.
   */
  importUrl: string;
  /** Otevřít import hned po exportu a vložit do něj soubor */
  openImport: boolean;
  /**
   * Kategorie, do kterých článek při importu patří.
   *
   * Bez nich se článek naimportuje „nikam" a zařazuje se v administraci
   * ručně u každého kusu.
   */
  categories: { code: string; name: string; primary: boolean }[];
  /** JSON-LD (článek, FAQ, drobečky) skládá aplikace při exportu */
  structuredData: boolean;
  /** Box „V kostce" se shrnutím pod úvodem */
  summaryBox: boolean;
  /** Obsah s odkazy na kapitoly u delších článků */
  toc: boolean;
  publisherName: string;
  publisherLogo: string;
  /** Autor článků (člověk) — do strukturovaných dat; prázdné = vydavatel */
  authorName?: string;
  /** Kdo autor je („majitel Quentino, šije motýlky od 2015") — i pro AI */
  authorRole?: string;
  /** Stránka o autorovi na e-shopu (nepovinné) */
  authorUrl?: string;
}

/** Složka ve správci souborů e-shopu — kam se nahrávají přílohy článků. */
export interface ArticleFolder {
  /** Číslo složky z adresy; `all` je kořen „Vše" */
  id: string;
  name: string;
}

/**
 * Jeden soubor nahraný k článku do souborů na e-shopu.
 *
 * `url` prázdná znamená, že soubor na e-shopu je, ale adresa se nezjistila —
 * `note` tehdy říká, co s tím. Tvářit se, že adresa je, a vložit do článku
 * odhad, by znamenalo prázdný rámeček na hotovém webu.
 */
export interface ArticleUpload {
  name: string;
  url: string;
  /** Kde leží převedený soubor na disku — kdyby se nahrání muselo opakovat */
  file: string;
  note: string;
}

/**
 * Popisek pod obrázkem nebo videem.
 *
 * `exact` = text se použije doslova a do dalších jazyků se jen přeloží;
 * `free` = AI ho smí upravit, aby navazoval na článek (smysl drží).
 */
export type ArticleCaptionMode = 'exact' | 'free';

/** Video v článku: spustí ho čtenář, nebo hraje samo dokola bez zvuku. */
export type ArticleVideoPlay = 'click' | 'loop';

export interface ArticleBrief {
  products: string[];
  productImages: Record<string, string>;
  includeProductImages: boolean;
  productLayout: 'block' | 'left' | 'right';
  productSize: 'small' | 'medium' | 'large';
  /**
   * `description` říká, co na obrázku je (pro AI a alt), `caption` je text
   * pod obrázkem. Prázdný popisek = AI ho napíše sama, nebo žádný.
   */
  images: { url: string; description: string; caption?: string; captionMode?: ArticleCaptionMode;
    size: 'auto' | 'small' | 'medium' | 'full'; layout: 'block' | 'left' | 'right'; isListing?: boolean }[];
  /**
   * Videa — soubor z CDN (webm/mp4), nebo YouTube.
   *
   * Vkládají se jako hotový kus HTML, ne jako pokyn modelu: `<iframe>` se
   * špatným poměrem stran rozbije stránku na telefonu a `<video>` bez
   * `controls` se nedá pustit.
   */
  videos: { url: string; description: string; caption?: string; captionMode?: ArticleCaptionMode;
    play?: ArticleVideoPlay; layout: 'block' | 'left' | 'right'; size: 'small' | 'medium' | 'large' }[];
  /** Odkazy v článku; `category` = kód kategorie, když odkaz přišel ze stromu kategorií */
  links: { name: string; urls: Record<string, string>; category?: string; article?: number }[];
  titleFixed: boolean;
  title: string;
  /**
   * Znalosti pro články (příručky, hotové články). `ids` null = všechny
   * zapnuté; jinak jen vybrané.
   */
  knowledge?: { use: boolean; ids: number[] | null };
  /**
   * Postřehy z vlastní praxe: co zákazníci nejčastěji řeší, co se osvědčilo,
   * jaké chyby vídáme. Vyhledávače i AI hledají v článku zkušenost z první
   * ruky — tohle je jediné místo, kde ji model může dostat.
   */
  experience?: string;
  /**
   * Vzhledy ve zkušební kabině složené z produktů článku (Patrik, 30. 12.).
   * Do článku se vloží karta s obrázkem modelu a tlačítkem, které vzhled
   * otevře v kabině na e-shopu. Jeden produkt může být ve více vzhledech.
   */
  looks?: ArticleLook[];
  /** Vložit vzhledy do článku (výchozí ano, když nějaké jsou) */
  includeLooks?: boolean;
}

/** Vzhled v kabině pro článek */
export interface ArticleLook {
  id: string;
  /** Jméno vzhledu (v kabině nejvýš 24 znaků) */
  nazev: string;
  /** Kódy produktů (z produktů článku) */
  kody: string[];
  /** Pro jaký model; `auto` = podle produktů */
  vek: 'auto' | 'dospely' | 'dite' | 'kojenec';
  /** Poznámka pro AI — k čemu se vzhled hodí („letní svatba venku") */
  popis?: string;
  /** Obrázek vzhledu na modelu nahraný na e-shop — platí pro tenhle zápis vzhledu (`text`) */
  obrazek?: { text: string; url: string };
}

/** Produkt článku z pohledu kabiny */
export interface ArticleLookProduct {
  kod: string;
  nazev: string;
  obrazek: string;
  /** Jde na model (nebo jako doplněk „navíc k vzhledu") */
  vKabine: boolean;
  /** Proč ne: není zařazený, čeká na kontrolu, vyprodaný… */
  duvod: string;
  /** Druh pro člověka („Motýlek", „Kšandy", „Manžetové knoflíčky") */
  druh: string;
  /** Místa na modelu, která zabere (kravata, ksandy…); doplněk mimo model = [] */
  mista: string[];
  /** Doplněk mimo model (manžetové knoflíčky…) */
  extra: boolean;
  /** Pro které modely; prázdné = pro všechny */
  veky: ('dospely' | 'dite' | 'kojenec')[];
  /** Zrovna není skladem (v kabině na e-shopu se neukáže) */
  vyprodano: boolean;
}

/** Kontrola vzhledu: pro jaký model, co se na model nevejde nebo nepatří */
export interface ArticleLookKontrola {
  vek: 'dospely' | 'dite' | 'kojenec';
  /** Dva kusy na stejném místě — na modelu bude jen první */
  kolize: { misto: string; kody: string[] }[];
  /** Kusy na jiný model (kabina je vynechá) */
  spatnyVek: string[];
  /** Kusy, které kabina nezná */
  mimoKabinu: string[];
  /** Vyprodané — v kabině na e-shopu se neukážou */
  vyprodane: string[];
}

export interface ArticleLookCheck { id: string; zapis: string; kontrola: ArticleLookKontrola }

/** Jeden zdroj znalostí pro psaní článků (bez celého textu). */
export interface ArticleKnowledge {
  id: number;
  /** `soubor` nahraný z počítače, `text` vložený ručně, `clanek` hotový článek z aplikace */
  kind: 'soubor' | 'text' | 'clanek';
  title: string;
  fileName: string;
  /** U `clanek`: číslo článku v aplikaci; text se bere pokaždé čerstvý */
  articleId: number | null;
  enabled: boolean;
  chars: number;
  /** Začátek textu, ať je poznat, co v souboru je */
  preview: string;
  createdAt: string;
  updatedAt: string;
}

/** Kategorie e-shopu pro odkaz z článku — s adresou v každém jazyce článku. */
export interface ArticleCategory {
  code: string;
  id: string;
  depth: number;
  path: string;
  name: string;
  type: string;
  holdsProducts: boolean;
  /** Plné adresy podle kódu jazyka článku (cz, sk, en…); chybějící jazyk tu není */
  urls: Record<string, string>;
}

export type ArticleVersionState = 'empty' | 'generated' | 'manual' | 'translated' | 'imported';

export interface ArticleVersion {
  lang: string;
  title: string;
  slug: string;
  short: string;
  long: string;
  seo_title: string;
  seo_desc: string;
  seo_url: string;
  state: ArticleVersionState;
  updatedAt: string | null;
  /** Viditelná slova — bez HTML značek */
  words: number;
}

export interface ArticleRow {
  id: number;
  articleId: string | null;
  topic: string;
  status: 'draft' | 'ready';
  sourceLang: string;
  wordCount: number;
  langs: string[];
  prompt: string;
  brief: ArticleBrief;
  terms: string;
  origin: 'new' | 'import';
  createdAt: string;
  updatedAt: string;
}

export interface ArticleListRow extends ArticleRow {
  /** Název v zdrojovém jazyce — v seznamu se ukazuje přednostně */
  title: string;
  versions: { lang: string; state: string; words: number }[];
}

export interface ArticleDetail extends ArticleRow {
  versions: ArticleVersion[];
}

export interface ArticleProgress {
  running: boolean;
  done: number;
  total: number;
  failed: number;
  label: string;
  chars: number;
  /**
   * Kolikátý průchod modelem běží a kolik jich bude.
   *
   * Psaní, úprava délky i překlady jsou jedna práce, jen v několika
   * krocích — bez tohohle to na ukazateli vypadalo, že se článek píše
   * podruhé od začátku.
   */
  step: number;
  steps: number;
  errors: string[];
}

export interface ArticleCheckProgress {
  running: boolean;
  done: number;
  total: number;
  broken: number;
  label: string;
}

/** SEO kontrola jedné jazykové verze článku a strukturovaná data pro export */
export interface ArticleSeo {
  skore: number;
  body: { uroven: 'ok' | 'tip' | 'pozor' | 'chyba'; text: string }[];
  faq: { otazka: string; odpoved: string }[];
  /** Hlavní vyhledávaný výraz z rozboru (jen zdrojový jazyk) */
  hlavni: string;
  snippet: { titulek: string; url: string; popis: string };
  /** JSON-LD, jak půjde do e-shopu (naformátovaný); prázdné = vypnuté */
  data: string;
}

export interface ArticleLinkCheck {
  id?: number;
  articleId: number;
  articleTitle: string;
  lang: string;
  url: string;
  kind: string;
  status: number | null;
  suggestion: string | null;
  note: string;
  /** Server neodpověděl — o odkazu nevíme nic, není to totéž co rozbitý */
  unverified?: boolean;
}

export interface ArticleUrlPair {
  fromLang: string;
  fromPath: string;
  toLang: string;
  toPath: string;
  kind: string;
  hits: number;
  locked: number;
  updatedAt: string | null;
}

export interface ArticleOverview {
  settings: ArticleSettings;
  summary: { total: number; drafts: number; byLang: { lang: string; n: number }[] };
  running: ArticleProgress | null;
  checking: ArticleCheckProgress | null;
  urlmap: number;
}

export interface ArticleProduct {
  code: string;
  title: string;
  url: string;
  image: string | null;
  /** Kusy skladem; `null`, když to feed neuvádí */
  stock: number | null;
  /** Dostupnost slovy, jak ji vede e-shop („Skladem", „Není skladem") */
  availability: string;
}

/* ---------- Úklid schránky na serveru ---------- */

/** Jedna zpráva, kterou by šlo stáhnout k sobě a uvolnit tím místo na serveru. */
export interface CleanupItem {
  folder: string;
  uid: number;
  subject: string;
  from: string;
  date: string;
  /** Velikost na serveru v bajtech — podle ní se řadí, co uvolní nejvíc */
  size: number;
  attachments: boolean;
}

export interface CleanupScan {
  /** Největší napřed; delší seznamy se ořezávají, `count` platí za všechny */
  items: CleanupItem[];
  count: number;
  bytes: number;
  folders: string[];
  /** Koš se neuklízí, ale vysypat ho je uvolnění zadarmo */
  trash: { folder: string; count: number } | null;
}

export interface CleanupProgress {
  phase: 'scan' | 'save' | 'delete' | 'done';
  folder?: string;
  done?: number;
  total?: number;
  subject?: string;
}

/* ---------- Katalog: varianty, sklad, čtečka ---------- */

/** Varianta produktu — vlastní kód, vlastní zásoba. */
export interface ProductVariant {
  code: string;
  productCode: string;
  /** „Délka: 120cm" — z parametrů, které variantu odlišují */
  label: string;
  ean: string;
  availability: string;
  stock: number | null;
  price: string;
  main: boolean;
}

export interface ProductDetail extends ProductHit {
  ean: string;
  /** Kdy dorazila zásoba z rychlého feedu (ne kdy se načetl katalog) */
  stockAt: string | null;
  variants: ProductVariant[];
}

/** Napovídání do naskladnění: produkt i s variantami, aby šlo vybrat konkrétní. */
export interface CatalogSuggestion {
  code: string;
  title: string;
  image: string | null;
  stock: number | null;
  price: string;
  variants: ProductVariant[];
}

/** Co se našlo pod načteným kódem — produkt, nebo konkrétní varianta. */
export interface ScanHit {
  code: string;
  productCode: string;
  title: string;
  label: string;
  image: string | null;
  stock: number | null;
  availability: string;
  isVariant: boolean;
}

/* ---------- Naskladnění (naskladnění) ---------- */

export interface StockinSession {
  id: string;
  title: string;
  note: string;
  /** Zařízení, na kterém naskladnění vznikla — u regálu se hodí vědět */
  device: string;
  state: 'open' | 'sent';
  createdAt: string;
  updatedAt: string;
  sentAt: string | null;
  /** Kolik různých položek a kolik kusů celkem */
  lines: number;
  pieces: number;
}

export interface StockinItem {
  code: string;
  productCode: string;
  title: string;
  label: string;
  qty: number;
  /** Zásoba v okamžiku načtení — podle ní se pozná, že se mezitím prodalo */
  stockBefore: number | null;
  addedAt: string;
  /** Fotka z katalogu — u regálu se zboží pozná dřív očima než čtením kódu */
  image?: string | null;
}

/** Řádek připravený k zápisu do e-shopu. */
export interface StockinPlanRow {
  code: string;
  title: string;
  label: string;
  qty: number;
  /** Vnitřní čísla z feedu — bez nich Upgates zápis nepřijme */
  productId: string;
  variantId: string;
  stockNow: number | null;
  stockBefore: number | null;
  /** Zásoba se od načtení změnila */
  moved: boolean;
}

/**
 * Řádek, který se do formuláře v administraci nedostal — a proč.
 *
 * Bez důvodu byla jediná zpětná vazba „3 se nepodařilo" a nedalo se poznat,
 * jestli chybí vnitřní číslo z feedu, nebo se nenašla varianta. Jsou to dvě
 * úplně jiné opravy: první se spraví stažením feedu, druhá ručním dodáním.
 */
export interface SkippedRow extends StockinPlanRow {
  reason: string;
}

/**
 * Nastavení pro štítkovou tiskárnu (role, ne archy).
 *
 * Rozměr je v milimetrech a rozlišení v dpi, protože právě tak to má
 * tiskárna napsané na krabici — přepočet na body si udělá aplikace.
 */
export interface RollLabel {
  widthMm: number;
  heightMm: number;
  /** 203 dpi je běžná, 300 dpi mívají dražší modely */
  dpi: 203 | 300;
  /** Velikost QR v milimetrech; zbytek štítku patří textu */
  qrMm: number;
  /** Výška písma pod kódem v milimetrech */
  textMm: number;
  /** Tisknout i název produktu */
  withTitle: boolean;
}

/** Do čeho se štítky vyvezou. */
export type LabelFormat = 'pdf' | 'zpl' | 'csv';

/**
 * Co se na štítek z role vejde a kam se to položí.
 *
 * Jeden výpočet pro rozhraní i pro sazbu — rozhraní ukazuje `qrMm` dopředu,
 * sazba používá souřadnice. Dvě kopie by se rozešly a text by přetekl.
 */
export interface ZplPlan {
  /** Zvětšení QR modulu; ZPL bere 1 až 10 */
  magnification: number;
  /** Jak velké QR z toho doopravdy vyjde */
  qrMm: number;
  qrDots: number;
  widthDots: number;
  heightDots: number;
  qrX: number;
  qrY: number;
  codeY: number;
  codeH: number;
  nameY: number;
  nameH: number;
  /** QR i s textem se do štítku nevešly a muselo se zmenšit */
  shrunk: boolean;
  /** Ani po zmenšení není QR na co číst */
  tooSmall: boolean;
}

/** Nastavení tisku štítků s kódem. */
export interface LabelLayout {
  /** Sloupců a řádků na stránku A4 */
  cols: number;
  rows: number;
  /** Okraje stránky v milimetrech */
  marginTop: number;
  marginSide: number;
  /** Vodorovná mezera mezi štítky v milimetrech */
  gap: number;
  /**
   * Svislá mezera. Chybí-li, platí `gap` — u archů, kde na sebe řady
   * navazují bez mezery, se ale musí dát nastavit zvlášť.
   */
  gapY?: number;
  /**
   * Tvar štítku. U kulatých se obsah musí vejít do kruhu, ne do políčka —
   * do rohů by se tisklo mimo štítek.
   */
  shape?: 'rect' | 'round';
  /**
   * Volný okraj uvnitř štítku v milimetrech.
   *
   * Rezerva na nepřesnost tisku: papír se do tiskárny nikdy nezavede na
   * desetinu milimetru přesně a u kulatých štítků se odchylka pozná hned.
   */
  safe?: number;
  /**
   * Posun celého archu v milimetrech — když konkrétní tiskárna tiskne
   * soustavně o kousek vedle, srovná se to tady místo přesouvání papíru.
   */
  offsetX?: number;
  offsetY?: number;
  /** Z jaké šablony rozvržení vzniklo (kvůli výběru v rozhraní) */
  template?: string;
  /** Velikost QR kódu v milimetrech */
  qr: number;
  /** Velikost textu pod kódem v bodech */
  fontSize: number;
  /** Tisknout i název produktu, ne jen kód */
  withTitle: boolean;
  /** Tenká linka kolem každého štítku — pomůcka při stříhání */
  cutLines: boolean;
}

/* ---------- živé propojení telefonu a počítače ---------- */

/** Stav spojení se Supabase Realtime */
export interface LiveStatus {
  enabled: boolean;
  channel: string;
  connected: boolean;
  error: string | null;
}

/**
 * Rozdělaná práce z druhého zařízení, nabídnutá proužkem dole.
 *
 * Nabídka, ne příkaz: data se uloží hned, ale okno se otevře, teprve když
 * na proužek někdo klepne. Vyskočit přes rozepsanou odpověď zákazníkovi jen
 * proto, že někdo u regálu pípnul čtečkou, by bylo horší než nic.
 */
export interface LiveOffer {
  /** `stockin:<id>` nebo `packing:<číslo objednávky>` */
  key: string;
  kind: 'stockin' | 'packing';
  /** Co otevřít: id naskladnění, u balení číslo objednávky */
  id: string;
  /** Odkud to přišlo, do hlášky */
  from: string;
  title: string;
  detail: string;
  at: string;
}

/* ---------- hromadné stažení faktur ---------- */

/** Objednávka, ke které se shání faktura. */
export interface InvoiceJob {
  code: string;
  market: string;
  invoice: string;
  name: string;
  /** Vnitřní ID v administraci — adresa faktury na něm může stát */
  adminId: number | null;
}

/** Faktura, která se nepovedla — s důvodem, ne jen s křížkem. */
export interface InvoiceOutcome {
  code: string;
  invoice: string;
  ok: boolean;
  pages: number;
  reason?: string;
}

export interface InvoiceRun {
  /** Kam se uložil sloučený PDF; null, když se neuložilo nic */
  file: string | null;
  ok: number;
  pages: number;
  failed: InvoiceOutcome[];
  /** Administrace odpověděla přihlašovací stránkou — je potřeba se přihlásit */
  needsLogin: boolean;
  /** Adresa faktury se ještě nenaučila */
  needsTemplate: boolean;
  /** Šly faktury rovnou na tiskárnu (nastavení Tisk faktur) */
  vytisknuto?: boolean;
  tiskarna?: string;
  poznamka?: string;
}

export interface InvoiceSetup {
  /** Naučená adresa se značkami {invoice}, {code}, {id} */
  template: string;
  /** Kde se otevírá administrace, když se adresa faktury učí */
  adminHome: string;
  /**
   * Jak se k faktuře jde.
   *
   * `template` = přímá adresa s dosazeným číslem. `detail` = adresa nese
   * i vnitřní číslo faktury, které se dopočítat nedá, takže se odkaz hledá
   * v detailu objednávky.
   */
  mode: 'template' | 'detail';
  /** Adresa detailu objednávky se značkou {id} nebo {code} */
  detailUrl: string;
  parallel: number;
  openAfter: boolean;
  /** Kam faktury: rovnou na tiskárnu (bez dialogu), nebo PDF k uložení */
  vystup: 'pdf' | 'tiskarna';
  /** Tiskárna faktur — klidně jiná než pro štítky */
  tiskarna: string;
  kopie: number;
  oboustranne: boolean;
  /** Při tisku uložit i PDF do Stažených */
  ulozitKopii: boolean;
}

/** Závěr k jednomu řádku rozboru návštěvnosti — nebo k celé sestavě. */
export interface Ga4Note {
  /** months | channels | landings | pages | devices | countries | funnel */
  where: string;
  /** Přesný název řádku; null = platí pro celou sestavu */
  row: string | null;
  kind: 'dobré' | 'slabé' | 'zvážit';
  text: string;
}

export interface Ga4Notes {
  at: string;
  /** Datum rozboru, ze kterého závěry vznikly */
  from: string;
  days: number;
  summary: string;
  notes: Ga4Note[];
  error: string | null;
}

/** Stránky do šířky — podklad pro statistiku článků. */
export interface Ga4Pages {
  at: string;
  days: number;
  scope: string;
  /** Návštěvy stránky (kdekoli v cestě) */
  pages: Ga4Slice[];
  /** Návštěvy, kde byla stránka tou první — u ní se počítá i nákup */
  landings: Ga4Slice[];
  months: { path: string; month: string; sessions: number; users: number }[];
  error: string | null;
}

/* ---------- statistika článků ---------- */

export interface ArticleStat {
  id: number;
  title: string;
  path: string;
  status: string;
  updatedAt: string;
  /** Kolikrát se článek otevřel — i lidmi, kteří přišli odjinud z webu */
  views: number;
  readers: number;
  /** Kolikrát byl článek tou první stránkou návštěvy */
  entries: number;
  /** Nákupy připsané těmhle vstupům */
  purchases: number;
  revenue: number;
  /** Našla se stránka v Analytics? */
  found: boolean;
}

export interface ArticleStatsView {
  at: string;
  days: number;
  scope: string;
  rows: ArticleStat[];
  views: number;
  entries: number;
  revenue: number;
  missing: number;
  error: string | null;
}

export interface ArticleStatDetail {
  stat: ArticleStat;
  months: { month: string; sessions: number; users: number }[];
  scope: string;
  days: number;
  /** Věta „co s tím" — spočítaná, ne od AI */
  note: string;
  error: string | null;
}

/* ---------- vývoz zásilek pro PPL ---------- */

export interface PplRow {
  /** Číslo objednávky, ze které řádek vznikl — do souboru nejde, ale hlásí se v přehledu */
  code: string;
  name: string;
  /** U výdejního místa jeho název, jinak firma příjemce */
  company: string;
  street: string;
  /** U výdejního místa i s kódem: „KM10439155 Chýnov" */
  city: string;
  zip: string;
  country: string;
  /** Kolik vybrat na dobírku; 0 u placených předem */
  cod: number;
  currency: string;
  variableSymbol: string;
  phone: string;
  email: string;
  /** 46 = výdejní místo, 14 = adresa */
  type: 46 | 14;
  total: number;
  /** Poznámka zákazníka, zkrácená na to, co se vejde na štítek */
  note: string;
  /** Obsah zásilky složený z položek — „2 kravaty, motýlek" */
  content: string;
}

export interface PplExport {
  file: string | null;
  rows: number;
  skipped: { code: string; reason: string }[];
  content: boolean;
  /** Kolik zásilek nese poznámku zákazníka */
  notes: number;
}

export interface PplSetup {
  /** Podle čeho se pozná, že objednávka jede PPL */
  carrier: string;
  /**
   * Kolik znaků poznámky se vejde na štítek.
   *
   * PPL delší text uřízne **uprostřed slova** — z „Prosím kurýra zavolat
   * před domem" zbylo na štítku „Prosím kurýra zavolat před dom". Zkracuje
   * se proto tady a na hranici slova; hodnota je nastavitelná, protože je
   * jejich a může se změnit.
   */
  noteLimit: number;
  /** Přidat sloupec s obsahem zásilky */
  content: boolean;
  importUrl: string;
  /** Seznam zásilek, odkud se tisknou štítky */
  labelsUrl: string;
  /** Název uložené úlohy v administraci PPL */
  mapping: string;
  /** Co se píše do kolonky `total`: cena zboží, nebo celá objednávka */
  value: 'goods' | 'order';
}

/* ---------- Zásilkovna (Packeta) ---------- */

export interface PacketaSetup {
  hasPassword: boolean;
  /** Označení e-shopu, pod kterým Zásilkovna vede zásilky */
  eshop: string;
  /** Podle čeho se pozná, že objednávka jede Zásilkovnou */
  carrier: string;
  labelFormat: string;
  /** Kolik štítků na archu přeskočit — načatý arch se tím dotiskne */
  labelOffset: number;
  defaultWeight: number;
  /** Kolik znaků poznámky Zásilkovna u zásilky unese */
  noteLimit: number;
}

export interface PacketaPacket {
  code: string;
  packetId: string;
  barcode: string;
  at: string;
  /** Dopravce v síti Zásilkovny (na adresu, cizí výdejna); '' = výdejna Zásilkovny */
  carrierId?: string;
}

export interface PacketaResult {
  created: PacketaPacket[];
  failed: { code: string; reason: string }[];
  /** Kolik objednávek se ve feedu vůbec nenašlo */
  skipped: number;
}

/* ---------- Balíkovna (Podání Online České pošty) ---------- */

export interface BalikovnaSetup {
  /** Podle čeho se pozná, že objednávka jede Balíkovnou */
  carrier: string;
  /**
   * Pořadí sloupců, čárkami.
   *
   * Podání Online si mapuje pole na čísla sloupců, takže tohle musí sedět
   * s konfigurací importu — a mění se to v nastavení, ne v kódu.
   */
  order: string;
  /** První řádek s názvy sloupců */
  header: boolean;
  /** Kód produktu České pošty („Typ zásilky") */
  type: string;
  /** Kódy doplňkových služeb, pokud je potřeba */
  services: string;
  portalUrl: string;
  /** Naučená adresa stránky s importem; prázdná, dokud se nenajde */
  importUrl: string;
  /** Co je v „Udané ceně": cena zboží, nebo celá objednávka */
  value: 'goods' | 'order';
  /** Kolik znaků poznámky se vejde na štítek */
  noteLimit: number;
  /**
   * Přidat do souboru poznámku zákazníka.
   *
   * Nastavuje se až u konkrétního vývozu, ne v nastavení: poznámka je text
   * od zákazníka a rozhodnutí, jestli ji dopravce má vidět, patří člověku,
   * který si ji přečetl.
   */
  note?: boolean;
}

export interface BalikovnaExport {
  file: string | null;
  rows: number;
  skipped: { code: string; reason: string }[];
  /** Kolik sloupců soubor má — proti konfiguraci v Podání Online */
  columns: number;
  /** Kolik zásilek nese poznámku zákazníka */
  notes: number;
}

/**
 * Poznámka zákazníka u jedné objednávky — podklad pro dotaz před vývozem.
 *
 * Ukazuje se celá i zkrácená: člověk má vidět, co zákazník napsal, ale na
 * štítek se vejde jen začátek.
 */
export interface OrderNote {
  code: string;
  name: string;
  note: string;
  /** Zkrácená podoba, tak jak by šla dopravci bez ručního přepsání */
  short: string;
}

/**
 * Poznámky k vývozu i s tím, kolik se jich vejde na štítek.
 *
 * Limit je vlastnost dopravce, ne poznámky — a rozhoduje o tom, jestli se
 * text dá poslat celý, nebo se musí přepsat.
 */
export interface OrderNotes {
  limit: number;
  notes: OrderNote[];
}

/** Schválená poznámka: číslo objednávky a text, který má jít dopravci. */
export interface ApprovedNote {
  code: string;
  text: string;
}

/* ---------- přihlášení do cizích administrací ---------- */

export interface PortalLogin {
  /** upgates | ppl | cposta */
  id: string;
  label: string;
  user: string;
  /** Heslo se ven neposílá — jen jestli je uložené */
  hasPassword: boolean;
  /** Vyplnit a rovnou odeslat, nebo jen předvyplnit */
  auto: boolean;
  /**
   * Třetí údaj, který některé administrace chtějí navíc.
   *
   * PPL se ptá na **identifikaci firmy** mezi jménem a heslem. Bez ní se
   * přihlásit nedá a aplikace do toho políčka dřív omylem psala jméno —
   * prostě proto, že hledala „nejbližší textové políčko nad heslem".
   * Prázdný popisek znamená, že portál nic takového nechce.
   */
  extra: string;
  extraLabel: string;
}

/** Co se povedlo naučit z jedné otevřené faktury. */
export interface InvoiceLearned {
  template: string;
  sample: string;
  kind: string;
  matched: string;
  mode: 'template' | 'detail';
  /** Adresa detailu objednávky, když se jede přes něj */
  detail: string;
}

/* ==================== Texty na webu ==================== */

/**
 * Naplánovaná náhrada textů na e-shopu.
 *
 * Skript v hlavičce e-shopu skládá texty o doručení sám podle kalendáře
 * a denní doby. Občas ale platí něco jiného, než co kalendář ví — dovolená,
 * výpadek dopravce, akce. Náhrada se proto plánuje dopředu, na minutu přesně,
 * a to, co se nenastaví, počítá skript dál po svém.
 */
export interface WebText {
  cz: string;
  sk: string;
  en: string;
}

/** Jeden odkaz v horní liště — text i cíl mají svou jazykovou verzi. */
export interface WebLink {
  text: WebText;
  href: WebText;
  /** Otevřít v nové záložce */
  blank: boolean;
}

/** Box u produktu — tři řádky o expedici, doručení a osobním odběru. */
export interface WebProductArea {
  on: boolean;
  /** Místo všech tří řádků jediný náhradní text */
  one: WebText;
  /** Řádek navíc nad boxem */
  above: WebText;
  /** Nadpis boxu; prázdné = původní */
  header: WebText;
  hideHeader: boolean;
  /**
   * Hodnoty tří řádků. Nahrazuje se **jen text za dvojtečkou** — popisek
   * („✅ Expedice:") zůstává, aby v boxu nezůstalo holé datum bez vysvětlení.
   */
  ship: WebText;
  delivery: WebText;
  pickup: WebText;
  /**
   * Datum, odkdy se expeduje („2026-09-21"), nepovinné.
   *
   * Řídí obojí najednou: doplní se do řádku o expedici a **z něj se počítá
   * i odhad doručení**. Bez něj se odhad počítá z dneška, takže by box mohl
   * na jednom řádku hlásit expedici za deset dní a na druhém doručení zítra.
   */
  shipFrom: string;
  /** Řádek neukazovat vůbec */
  hideShip: boolean;
  hideDelivery: boolean;
  hidePickup: boolean;
  /** Řádek navíc pod boxem */
  below: WebText;
}

/** Horní lišta s doručením — jeden text přes celou šířku. */
export interface WebBarArea {
  on: boolean;
  text: WebText;
}

/**
 * Lišta s odkazy.
 *
 * `add` přidá odkazy ke stávajícím (střídají se dokola), `replace` je
 * nahradí a `off` lištu na dobu platnosti schová.
 */
export interface WebLinksArea {
  on: boolean;
  mode: 'add' | 'replace' | 'off';
  items: WebLink[];
}

/** Bublina u tlačítka „Objednávka zavazující k platbě". */
export interface WebButtonArea {
  on: boolean;
  text: WebText;
}

/**
 * Akční box u produktu — mezi boxem o doručení a cenou s košíkem.
 *
 * Patrik (30. 11.): „samostatná sekce… na Black Friday, na doručení do
 * Vánoc, jiné dočasné akce a slevy… modulární box s textem, slevovým
 * kódem ke kopírování, odpočtem, barvou pozadí a okraje… mobile first".
 * Co se nevyplní, v boxu není; box žije jen po dobu platnosti změny.
 */
export interface WebPromoArea {
  on: boolean;
  /** Vzhled: předvolba a barvy (#rrggbb) */
  look: 'blackfriday' | 'vanoce' | 'sleva' | 'info' | 'vlastni';
  /**
   * Rozložení. Patrik (1. 12.): „zabírá to moc prostoru… šetřivé zobrazení".
   * plne = jako dosud; kompakt = nadpis se štítkem v řádku, kód a odpočet
   * vedle sebe, odpočet jedním řádkem; pruh = jen nadpis, kód a čas v pruhu.
   */
  layout: 'plne' | 'kompakt' | 'pruh';
  /** Zarovnání obsahu. Patrik (1. 12.): „vše je vlevo" — cena a košík pod boxem jsou na střed */
  align: 'left' | 'center';
  /**
   * Dekorace v pozadí: emoji (jedno i víc), průhlednost 0,05–0,8 a pohyb.
   * Patrik (1. 12.): „emoji do pozadí s možností nastavit průhlednost,
   * aby tam mohly být padající vločky".
   */
  deco: string;
  decoOpacity: number;
  decoMotion: 'static' | 'fall';
  bg: string;
  fg: string;
  accent: string;
  border: string;
  /** Emoji před nadpisem, nepovinné */
  icon: string;
  /** Malý štítek nad nadpisem („BLACK FRIDAY", „−20 %") */
  badge: WebText;
  title: WebText;
  /** Text; **tučné** jako jinde */
  text: WebText;
  /** Slevový kód ke zkopírování (na každém trhu může být jiný) */
  code: WebText;
  /** Odpočet: žádný, do konce změny, nebo do vlastního času */
  countdown: 'none' | 'end' | 'date';
  countTo: string;
  countToMs: number;
  /** Popisek odpočtu („Akce končí za") */
  countLabel: WebText;
  /** Odkaz pod textem („Všechny zlevněné kšandy →") */
  linkText: WebText;
  linkHref: WebText;
}

export interface WebPlan {
  id: string;
  /** Jak se změna jmenuje v seznamu — na web se to neposílá */
  name: string;
  /** Platnost od, místní čas v Praze: „2026-09-20T08:00" */
  from: string;
  to: string;
  /** Tytéž časy v milisekundách — podle nich se rozhoduje prohlížeč */
  fromMs: number;
  toMs: number;
  /** Dočasně vypnuto, aniž by se muselo mazat */
  off: boolean;
  product: WebProductArea;
  topbar: WebBarArea;
  links: WebLinksArea;
  button: WebButtonArea;
  promo: WebPromoArea;
}

/**
 * Garance doručení do Vánoc.
 *
 * Není to naplánovaná změna, ale nastavení: platí každý rok ve stejném
 * období a mění se u ní nanejvýš datum a znění („při objednání do 18.12.").
 * Proto se zadává dnem a měsícem, bez roku, a nemusí se každý listopad
 * zakládat znovu.
 */
export interface WebSeason {
  on: boolean;
  fromDay: number;
  fromMonth: number;
  toDay: number;
  toMonth: number;
  /** Prázdné = vestavěné znění */
  text: WebText;
}

/** Dopravce z košíku e-shopu — podle `data-shipment_id` ho pozná skript na webu */
export interface WebCarrier {
  /** `data-shipment_id` ze stránky dopravy (v Upgates společné pro všechny jazyky) */
  id: string;
  name: string;
  /** Logo ze stránky dopravy — jen pro náhled v aplikaci */
  logo: string;
  /** Země, na jejichž stránce košíku se dopravce našel (cz, sk…) */
  countries: string[];
  /** Typ z administrace (PPL, Zásilkovna…) — pro rozlišení stejně pojmenovaných */
  typ: string;
  /** Cena z administrace („99 CZK") — totéž */
  cena: string;
}

/**
 * Odznak u dopravce v košíku („🎄 Doručíme do Vánoc").
 *
 * Platí buď pořád, v termínu (od–do na minutu), nebo každý rok ve stejném
 * období (jako vánoční garance — nemusí se na ni každý listopad myslet).
 */
export interface WebBadge {
  id: string;
  /** Interní název — na web se neposílá */
  name: string;
  off: boolean;
  text: WebText;
  /** Drobný dovětek v odznaku („při objednání do 19. 12.") */
  note: WebText;
  look: 'vanoce' | 'zelena' | 'zlata' | 'modra' | 'cervena' | 'cerna' | 'vlastni';
  bg: string;
  fg: string;
  /** U kterých dopravců (`WebCarrier.id`) */
  carriers: string[];
  when: 'vzdy' | 'termin' | 'rocne';
  /** Termín: pražský čas yyyy-mm-ddThh:mm */
  from: string;
  to: string;
  fromMs: number;
  toMs: number;
  /** Každý rok: den a měsíc od–do (včetně) */
  fromDay: number;
  fromMonth: number;
  toDay: number;
  toMonth: number;
}

export interface WebTextsConfig {
  /** Adresa projektu Supabase, do jehož úložiště se plán ukládá */
  url: string;
  hasKey: boolean;
  bucket: string;
  path: string;
  /** Odkud plán čte web — z toho se skládá skript do hlavičky */
  publicUrl: string;
  /** Jak dlouho prohlížeči stačí uložená kopie plánu (sekundy) */
  ttl: number;
  ready: boolean;
}

/** Změna, která se s plánovanou překrývá. */
export interface WebClash {
  id: string;
  name: string;
  from: string;
  to: string;
  /** Dá se zkrátit tak, aby skončila těsně před novou změnou */
  shortenTo: string;
}

export interface WebTextsState {
  config: WebTextsConfig;
  plans: WebPlan[];
  /** Garance doručení do Vánoc — celoroční nastavení vedle plánu */
  season: WebSeason;
  /** Odznaky u dopravců v košíku */
  badges: WebBadge[];
  /** Dopravci, ze kterých se u odznaku vybírá */
  carriers: WebCarrier[];
  /** Kdy se plán naposledy povedlo vystavit na web */
  publishedAt: string;
  /** Je v aplikaci něco, co na webu ještě není */
  dirty: boolean;
  /** Co se nepovedlo — prázdné, když je vše v pořádku */
  error: string;
  /** Skript k vložení na konec <head> e-shopu, už s adresou plánu */
  script: string;
}

/* ==================== Bannery na hlavní stránce ==================== */

/**
 * Bannery na úvodní stránce e-shopu.
 *
 * ## Proč si je kreslíme sami
 *
 * Šablona Upgates umí karusel s obrázky a popisky. Znamená to ale, že každá
 * změna je práce v administraci, pro každý trh zvlášť (quentino.cz,
 * quentino.sk, wearquentino.com jsou tři samostatné e-shopy), bez možnosti
 * cokoli naplánovat dopředu a bez odpočtů. Vánoční akce, která má začít
 * v pátek v osm, se tak dá udělat jedině tak, že u toho někdo v pátek v osm
 * sedí — třikrát.
 *
 * Blok si proto kreslíme sami, ze stejného plánu ve veřejném úložišti, jaký
 * už používají texty o doručení. Původní karusel skript schová a na jeho
 * místo vloží vlastní mřížku.
 *
 * ## Proč sada, a ne jednotlivé bannery
 *
 * Bannery na úvodní stránce spolu vždycky souvisí: jsou to čtyři dlaždice
 * jedné kampaně. Plánovat je po jednom by znamenalo hlídat, aby se čtyři
 * časy potkaly — a první den akce by na stránce byly dva nové bannery
 * a dva staré. Plánuje se proto celá sada najednou.
 */

/** Rozvržení bannerů na velké obrazovce. */
export type BannerLayout =
  /** Čtyři sloupce vedle sebe */
  | 'quad'
  /** Jeden přes celou šířku */
  | 'wide';

/**
 * Tvar dlaždice.
 *
 * `auto` nechá rozhodnout rozvržení — čtyři sloupce na počítači jsou na
 * výšku, na telefonu čtverec. Čtverec je ale těsný: na dva řádky nadpisu,
 * popisek a tlačítko v něm nezbývá místo, a právě proto se tvar dá
 * přepsat.
 *
 * Platí pro celou sadu, ne pro jednu dlaždici: různě vysoké dlaždice
 * vedle sebe v jednom řádku vypadají jako chyba sazby.
 */
export type BannerRatio =
  | 'auto' | '1:1' | '4:5' | '3:4' | '2:3' | '4:3' | '16:9' | '2:1' | '3:1';

/** Rozvržení na telefonu. */
export type BannerPhone =
  /** Dva sloupce, dlaždice pod sebou */
  | 'grid'
  /** Jeden přes celou šířku */
  | 'wide'
  /**
   * Posuvník přes celou šířku, prstem do strany.
   *
   * Tohle je na telefonu nejlepší způsob, jak ukázat víc bannerů, aniž by
   * úvodní obrazovka měla dva metry: vidět je jeden, druhý vykukuje
   * a tečky pod ním říkají, kolik jich je. Jinak se čtyři dlaždice pod
   * sebou prorolují dřív, než si je kdo přečte.
   */
  | 'carousel';

/**
 * Podoba dlaždice — kde leží text vůči fotce.
 *
 * Není to ozdoba, ale rozhodnutí o čitelnosti: text **na** fotce potřebuje
 * ztmavení a snese jen pár slov, text **pod** fotkou unese odstavec a
 * vypadá klidněji. Proto jsou to varianty, ne jedna „správná" podoba.
 */
export type BannerCardStyle =
  /** Text na fotce, přes ztmavení (dosavadní podoba) */
  | 'overlay'
  /** Fotka nahoře, text pod ní na barvě */
  | 'under'
  /** Fotka a text vedle sebe; u širokého banneru a u highlights */
  | 'side'
  /** Text v rámečku uvnitř fotky — fotka zůstane vidět celá */
  | 'frame';

/**
 * Chytrý banner — co k němu skript sám dopočítá.
 *
 * `none` je obyčejný banner s fotkou a textem. Ostatní přidají něco, co se
 * mění s časem a co by se v administraci muselo přepisovat každý den.
 */
export type BannerSmartKind =
  /** Odpočet do konce akce */
  | 'none'
  | 'countdown'
  /** Slevový kód k zkopírování */
  | 'code'
  /** Garance doručení do Vánoc — odpočet dnů do poslední objednávky */
  | 'delivery';

/**
 * Pohyb uvnitř banneru. Vždy jen uvnitř jeho obdélníku, nikdy přes stránku.
 *
 * Všechno se vypíná systémovým „nechci pohyb" — na tom nastavení bývá
 * i úsporný režim, takže to není jen otázka přístupnosti.
 */
export type BannerEffect =
  | 'none'
  /** Emoji padají dolů */
  | 'snow'
  /** Emoji stoupají vzhůru jako bublinky */
  | 'rise'
  /** Konfety: padají a přitom se točí */
  | 'confetti'
  /** Přeleštění: světlo přejede jednou za čas přes dlaždici */
  | 'shine'
  /** Přeliv přes nadpis — jemnější než přeleštění celé dlaždice */
  | 'shimmer'
  /** Emoji v rohu se nadechne */
  | 'pulse'
  /** Emoji se zlehka houpe */
  | 'float'
  /** Fotka se pomalu přibližuje (Ken Burns) */
  | 'ken'
  /** Tlačítko zlehka září — tam, kde má člověk kliknout */
  | 'glow';

export interface BannerSmart {
  kind: BannerSmartKind;
  /**
   * Do kdy, pražský čas na hodinách („2026-12-18T12:00").
   *
   * U odpočtu je to jeho cíl, u garance doručení poslední okamžik, kdy se
   * dá objednat. Po vypršení banner odpočet schová a zbyde z něj obyčejná
   * dlaždice — mizet celý nesmí, jinak by v mřížce zůstala díra.
   */
  until: string;
  untilMs: number;
  /** Slevový kód, stejný ve všech jazycích — je to řetězec znaků, ne text */
  code: string;
  /** Emoji do rohu a zároveň to, co padá při efektu „sněžení" */
  emoji: string;
  effect: BannerEffect;
  /**
   * Podrobnosti efektu: kolik kusů padá, jak jsou velké a jak dlouho trvá
   * cesta shora dolů.
   *
   * Jedno nastavení pro všechny bannery nestačí: co je na širokém banneru
   * přes celou obrazovku sotva znát, je na čtvrtinové dlaždici chumelenice.
   */
  fxCount: number;
  fxSize: number;
  /** Vteřiny, za které emoji propadne dlaždicí; víc = pomaleji */
  fxSpeed: number;
}

/**
 * Písmo banneru.
 *
 * `shop` je výchozí a **žádné písmo nenastavuje**. Blok se kreslí uvnitř
 * stránky e-shopu, takže bez vlastního `font-family` zdědí to, čím je psaný
 * zbytek webu — a to je nejspolehlivější způsob, jak s ním ladit. Zároveň
 * se tím nic nestahuje navíc; každý další font je soubor k načtení na
 * úvodní stránce.
 */
export type BannerFont = 'shop' | 'inter' | 'jost' | 'playfair' | 'bebas';

/**
 * Podoba tlačítka.
 *
 * `shop` znamená „třída `.btn` ze šablony", tedy přesně to tlačítko, jaké
 * je na e-shopu všude jinde. Ostatní podoby jsou naše a hodí se, když má
 * banner ležet na tmavé fotce, kde by tlačítko webu zaniklo.
 */
export type BannerButton =
  /** Tlačítko ze šablony e-shopu — vypadá jako každé jiné na webu */
  | 'shop'
  /** Plné barvou písma dlaždice; na tmavé fotce nejvíc vidět */
  | 'fill'
  /** Jen rámeček, při najetí se vybarví */
  | 'outline'
  /** Plné v šalvějové zelené e-shopu, s černým písmem jako odznak v košíku */
  | 'green'
  /** Obrys v téže zelené; při najetí se vybarví */
  | 'greenline'
  /** Plné černé — na světlé fotce, kde bílé plné tlačítko zaniká */
  | 'dark'
  /** Průsvitné s rozostřením pozadí */
  | 'soft'
  /** Podtržený odkaz — když má mluvit fotka, ne tlačítko */
  | 'link';

/**
 * Vzhled, který se nastavuje **pro celou sadu naráz**.
 *
 * Zaoblení rohů, písmo nebo podoba tlačítka jsou vlastnosti řady dlaždic,
 * ne jedné: čtyři dlaždice vedle sebe, z nichž každá má jiné zaoblení,
 * vypadají jako čtyři cizí bannery slepené k sobě. Nastavovat je čtyřikrát
 * je navíc práce, při které se na jednu z nich zapomene.
 *
 * Výjimka se dělá zaškrtnutím u konkrétního banneru (`ownLook`) — teprve
 * pak si nese vlastní hodnoty. Fotka, barva pozadí a výřez jsou vždycky
 * jeho, ty se nesdílejí nikdy.
 */
export interface BannerSharedLook {
  /** Podoba dlaždice: text na fotce, pod fotkou, vedle ní, nebo v rámečku */
  style: BannerCardStyle;
  fg: string;
  overlay: number;
  align: 'left' | 'center' | 'right';
  pos: 'top' | 'middle' | 'bottom';
  font: BannerFont;
  titleWeight: number;
  titleSize: number;
  caps: boolean;
  textWeight: number;
  button: BannerButton;
  radius: number;
}

/** Vzhled jednoho banneru. */
export interface BannerLook {
  /** Podoba dlaždice: text na fotce, pod fotkou, vedle ní, nebo v rámečku */
  style: BannerCardStyle;
  /** Adresa fotky na pozadí; prázdné = jen barva */
  image: string;
  /**
   * Táž fotka zmenšená pro telefon a pro dlaždice ve čtveřici.
   *
   * Fotka banneru má 1800 bodů na šířku, protože ji potřebuje široký
   * banner na velkém monitoru. Telefon a čtvrtinová dlaždice z ní
   * ale ukážou sotva polovinu — a stahovat ji celou znamená platit daty
   * za body, které nikdo neuvidí. Prohlížeč si z dvojice vybere sám.
   * Prázdné znamená, že menší podoba není (fotka je sama malá, nebo
   * byla nahraná dřív).
   */
  imageSmall: string;
  /** Skutečná šířka obou podob v bodech — prohlížeč se podle ní rozhoduje. Nula = neznámá. */
  imageW: number;
  imageSmallW: number;
  /**
   * Video na pozadí (webm nebo mp4); prázdné = jen fotka.
   *
   * Hraje bez zvuku, ve smyčce a samo od sebe — jinak by ho prohlížeč na
   * telefonu vůbec nespustil. Fotka zůstává i s videem: slouží jako první
   * snímek, než se video stáhne, a jako náhrada tam, kde se přehrávat
   * nemá (úsporný režim, vypnuté animace v systému).
   */
  video: string;
  /**
   * Totéž video v druhém formátu (WebM vedle MP4). Prohlížeč, který ho
   * umí, si vezme to menší; ostatní hrají MP4. Prázdné = jen jeden formát.
   */
  videoAlt: string;
  /**
   * Na telefonu jen fotka. Video na mobilních datech stojí návštěvníka
   * megabajty a baterii kvůli pozadí, na kterém je stejně vidět půl dlaždice.
   */
  videoNoPhone: boolean;
  /** Barva pozadí pod fotkou i místo ní */
  bg: string;
  /** Barva textu */
  fg: string;
  /**
   * Ztmavení fotky pod textem, 0–100.
   *
   * Není to ozdoba: text na fotce je čitelný jen díky němu. Nula je proto
   * povolená jen u banneru bez fotky.
   */
  overlay: number;
  align: 'left' | 'center' | 'right';
  /** Svisle: nahoře, na střed, dole */
  pos: 'top' | 'middle' | 'bottom';
  /**
   * Který kus fotky zůstane vidět při ořezu („50% 50%").
   *
   * Dlaždice má pevný poměr stran, aby se stránka nehýbala, takže se fotka
   * vždycky ořízne. U fotky s obličejem nebo produktem nahoře by střed byl
   * špatně.
   */
  focus: string;
  /**
   * Výřez na telefonu, když má být jiný než na počítači. Dlaždice je tam
   * skoro čtverec, na počítači široký pruh — z téže fotky je vidět jiná
   * část a obličej, který na monitoru sedí, bývá na telefonu uříznutý.
   * Prázdné = stejný jako na počítači.
   */
  focusPhone: string;
  font: BannerFont;
  /**
   * Tučnost nadpisu, 300–900.
   *
   * Vlastní hodnota má smysl i u písma z e-shopu: nadpis banneru nese jinou
   * váhu než nadpis v katalogu a jedna tučnost pro obojí je vždycky
   * kompromis.
   */
  titleWeight: number;
  /** Velikost nadpisu v procentech proti výchozí, 70–150 */
  titleSize: number;
  /** Nadpis verzálkami a s prostrkáním — na krátká hesla, ne na věty */
  caps: boolean;
  textWeight: number;
  button: BannerButton;
  /** Zaoblení rohů dlaždice v bodech, 0–28 */
  radius: number;
}

/** Texty jednoho banneru — každý ve třech jazycích. */
export interface BannerCopy {
  /**
   * Řádek nad nadpisem, drobně a verzálkami („NOVINKA", „JEN DO NEDĚLE").
   *
   * Vypadá jako ozdoba, ale nese tu část sdělení, kterou nadpis nemá kam
   * dát — proč se na banner dívat zrovna teď. Bez něj musí naléhavost do
   * nadpisu a ten se prodlouží tak, že se v dlaždici zalomí na tři řádky.
   */
  kicker: WebText;
  title: WebText;
  text: WebText;
  /** Popisek tlačítka; prázdné = celá dlaždice je odkaz bez tlačítka */
  button: WebText;
  /**
   * Cíl odkazu.
   *
   * Vyplňuje se česká verze a slovenská i anglická se dopočítají z mapy
   * adres — tentýž překlad odkazů, jaký se používá u článků. Ručně přepsat
   * je jde, kdyby se produkt v jiném trhu jmenoval jinak.
   */
  href: WebText;
  /**
   * Popis fotky slovy — pro Google a pro čtečky obrazovky.
   *
   * Na webu není vidět. Google z něj pozná, co na fotce je (sám to
   * z obrázku hádá hůř), a podle něj fotku nabízí ve vyhledávání
   * obrázků. Prázdný popis nahradí nadpis banneru: je to slabší, ale
   * lepší než nic.
   */
  alt: WebText;
  /** Štítek v rohu dlaždice — „−20 %", „Novinka". Pár znaků, je vidět na první pohled. */
  badge: WebText;
}

export interface Banner {
  id: string;
  /** Jméno v seznamu; na web se neposílá */
  name: string;
  off: boolean;
  /**
   * Vlastní termín banneru uvnitř sady. Prázdné = celou dobu, co platí
   * sada. Je k tomu, aby se kvůli jedné dlaždici („doprava zdarma jen
   * tenhle víkend") nemusela zakládat celá druhá sada.
   */
  from: string;
  to: string;
  fromMs: number;
  toMs: number;
  /**
   * Tenhle banner se řídí sám, ne sadou.
   *
   * Nezaškrtnuto (a tak je to skoro vždycky) znamená, že se písmo,
   * tlačítko, zaoblení a zbytek berou ze sady — nastaví se jednou pro
   * všechny. Zaškrtnutí je vědomá výjimka pro jednu dlaždici.
   */
  ownLook: boolean;
  copy: BannerCopy;
  look: BannerLook;
  smart: BannerSmart;
}

export interface BannerSet {
  id: string;
  name: string;
  /** Platnost od–do, pražský čas na hodinách; prázdné = platí pořád */
  from: string;
  to: string;
  fromMs: number;
  toMs: number;
  off: boolean;
  layout: BannerLayout;
  phone: BannerPhone;
  /** Vzhled společný všem bannerům v sadě */
  look: BannerSharedLook;
  /** Tvar dlaždice na počítači a tabletu */
  ratio: BannerRatio;
  /**
   * Tvar na telefonu.
   *
   * `auto` znamená „jako na počítači, a když ani tam nic nevybral, tak
   * podle rozvržení" — kdo si zvolí dlaždice na výšku, chce je skoro
   * vždycky na výšku i na telefonu.
   */
  phoneRatio: BannerRatio;
  /**
   * Po kolika vteřinách se přetočí na další stránku bannerů; 0 = nerotovat.
   *
   * Rotuje se prolnutím, ne posunem: posun mění výšku obsahu a stránka pod
   * bannerem poskakuje.
   */
  rotate: number;
  /**
   * Posuvník se otáčí dokola.
   *
   * Bez toho se na poslední dlaždici přetočí zpátky na začátek a celá
   * sada proletí pod rukama zpátky — vypadá to jako chyba, ne jako
   * přechod. Platí jen tam, kde je posuvník; jinde nemá co dělat.
   */
  loop: boolean;
  banners: Banner[];
  /** Odkazy na oblíbené kategorie pod bannerem */
  links: BannerLinks;
  /** Bloky pod bannerem — na e-shopu „highlights" */
  highlights: BannerHighlights;
}

/**
 * Rozvržení bloků highlights.
 *
 * Jsou to čtyři velké dlaždice pod bannerem, které na e-shopu nesou
 * kampaně („Ženich & jeho parta", „Pro tátu a syna"). V šabloně se mění
 * jen přes administraci a jsou **na víc stránkách než na úvodní**, takže
 * se vyplatí je řídit odtud stejně jako bannery.
 */
export type HighlightLayout =
  /** Dva sloupce, dva řádky — jak to má e-shop dnes */
  | 'mozaika'
  /** Vedle sebe v jednom pruhu */
  | 'pruh'
  /** Přes celou šířku pod sebou, fotka a text střídavě vlevo a vpravo */
  | 'stridave'
  /** Posuvník prstem s tečkami */
  | 'carousel';

/**
 * Bloky pod bannerem.
 *
 * Model je schválně **týž jako u banneru**: dlaždice má texty ve třech
 * jazycích, vlastní nebo sdílený vzhled a smí mít i odpočet nebo efekt.
 * Kdyby to byl vlastní tvar, musely by se překlady, dohledávání odkazů
 * i efekty psát podruhé — a druhá kopie se vždycky rozejde s první.
 */
export interface BannerHighlights {
  on: boolean;
  /**
   * Kde se bloky ukážou.
   *
   * `home` jen na úvodní stránce, `all` všude, kde e-shop svou sekci
   * highlights má (kategorie, články). Na podstránkách je to jediný
   * způsob, jak tam dostat kampaň — banner tam vůbec není.
   */
  where: 'home' | 'all';
  layout: HighlightLayout;
  phone: HighlightLayout;
  ratio: BannerRatio;
  phoneRatio: BannerRatio;
  /** Vzhled společný všem blokům */
  look: BannerSharedLook;
  /** Po kolika vteřinách se posuvník přetočí; 0 = nerotovat */
  rotate: number;
  /** Posuvník se otáčí dokola, bez přetočení zpátky na začátek */
  loop: boolean;
  banners: Banner[];
}

/**
 * Jeden odkaz v pruhu pod bannerem.
 *
 * Banner prodává jednu věc; pruh pod ním říká, co všechno tu je. Je to
 * nejkratší cesta z úvodní stránky do kategorie a bez něj se zákazník
 * musí prokousat nabídkou v hlavičce.
 */
export interface BannerLink {
  id: string;
  /** Vlastní obrázek nebo ikonka; prázdné = vystačí emoji nebo samotný text */
  image: string;
  emoji: string;
  text: WebText;
  /** Jako u banneru: vyplní se česká adresa, zbytek se dohledá */
  href: WebText;
}

/** Pruh odkazů pod bannerem. */
export interface BannerLinks {
  on: boolean;
  /**
   * Podoba: kolečko s obrázkem, čtvercová dlaždička, nebo jen text.
   *
   * Kolečka jsou zvyk z mobilních aplikací a fungují u fotek produktu;
   * u kategorií bez fotky je čitelnější holý text, protože ten se
   * nemusí luštit.
   */
  shape: 'circle' | 'square' | 'text';
  items: BannerLink[];
}

/** Sada, která se s plánovanou pere o tentýž čas. */
export interface BannerClash {
  id: string;
  name: string;
  from: string;
  to: string;
  shortenTo: string;
}

/**
 * Odložené sady — šablony a zálohy v jednom.
 *
 * Sada se vystavením přepíše a starou verzi už nikdo nedá dohromady;
 * loňskou vánoční kampaň přitom stojí za to mít po ruce. Odložená sada
 * leží **jen v aplikaci**, na web se nevystavuje a do plánu se nepočítá.
 * Vytáhnout ji zpátky znamená udělat z ní novou sadu — s novými
 * identifikátory, aby se nepohádala s tou, ze které vznikla.
 */
export interface BannerTemplate {
  id: string;
  name: string;
  savedAt: string;
  /** Krátké shrnutí do seznamu: kolik bannerů, bloků a odkazů */
  note: string;
  set: BannerSet;
}


export interface BannersState {
  /** Úložiště je stejné jako u textů na webu — jeden klíč, jeden kbelík */
  config: WebTextsConfig;
  sets: BannerSet[];
  /**
   * Sada, která se zapeče přímo do skriptu v hlavičce e-shopu.
   *
   * Je to poslední záchrana: kdyby úložiště nebylo dostupné nebo se plán
   * nestihl načíst, vykreslí se tahle. Bez ní by na úvodní stránce zůstalo
   * prázdné místo, což je horší než starý banner.
   */
  fallbackId: string;
  publishedAt: string;
  dirty: boolean;
  error: string;
  /** Skript k vložení do hlavičky e-shopu, už se záložní sadou uvnitř */
  script: string;
  /** Kde se dá obrázek banneru nahrát — prázdné, když chybí klíč */
  uploadReady: boolean;
}

/* ==================== Konvertor médií ==================== */

/**
 * Nastavení převodu fotek a videí pro web.
 *
 * Fotky z foťáku mají šest tisíc pixelů a pět megabajtů; na stránku patří
 * zlomek. Parametry jsou v nastavení, protože „dobrá komprese" je u fotky
 * látky něco jiného než u snímku obrazovky.
 */
export interface MediaSetup {
  /** Kvalita WebP, 1–100 */
  quality: number;
  /**
   * Co s rozlišením:
   * `keep` beze změny, `max` zmenšit, aby se vešlo do mezí,
   * `exact` přesný rozměr, `percent` na procenta původní velikosti.
   */
  resize: 'keep' | 'max' | 'exact' | 'percent';
  maxWidth: number;
  maxHeight: number;
  exactWidth: number;
  exactHeight: number;
  percent: number;
  /** Menší obrázek nezvětšovat — z malé fotky se velká neudělá */
  keepSmaller: boolean;
  videoCodec: 'vp9' | 'vp8';
  /** Konstantní kvalita videa; nižší číslo = lepší obraz a větší soubor */
  videoCrf: number;
  /** Šířka videa v pixelech; 0 = zachovat */
  videoWidth: number;
  /** Zvuk v kb/s; 0 = bez zvuku */
  videoAudio: number;
  /** Kam se převedené soubory ukládají */
  outDir: string;
}

export interface MediaFile {
  path: string;
  name: string;
  size: number;
  kind: 'image' | 'video';
}

export interface MediaResult {
  file: string;
  name: string;
  /** Velikost před převodem a po něm — kvůli tomu se to dělá */
  before: number;
  after: number;
}

/** Ořez v poměrných hodnotách 0–1 — nezávisí na rozměru fotky. */
export interface MediaCrop {
  x: number;
  y: number;
  w: number;
  h: number;
}

/**
 * Hlídaná složka pro focení.
 *
 * Nafotí se deset motýlků nastejno, nasypou se do složky a aplikace z nich
 * udělá webové fotky sama — se stejným ořezem u všech. Ořez se nastaví
 * jednou podle první fotky; předpoklad je, že další jsou focené stejně,
 * a když ne, dá se přenastavit.
 *
 * Každá složka má vlastní nastavení: jiné focení = jiný ořez i jiná
 * velikost. Výsledky jdou do podsložky uvnitř, aby ležely u originálů
 * a nemíchaly se s nimi.
 */
export interface MediaWatch {
  id: string;
  path: string;
  enabled: boolean;
  /** Podsložka, kam se ukládají převedené fotky */
  subfolder: string;
  /** Ořez pro všechny fotky v téhle složce; `null` = neořezávat */
  crop: MediaCrop | null;
  quality: number;
  resize: 'keep' | 'max' | 'exact' | 'percent';
  maxWidth: number;
  maxHeight: number;
  exactWidth: number;
  exactHeight: number;
  percent: number;
  keepSmaller: boolean;
  /** Kolik fotek už složka zpracovala a kdy naposledy */
  done: number;
  lastAt: string;
}

/** Jedna zpracovaná fotka z hlídané složky — do výpisu, ať je vidět, že to jede. */
export interface MediaLogRow {
  at: string;
  folder: string;
  name: string;
  before: number;
  after: number;
  error: string;
}

/** Je v počítači ffmpeg, a kde. */
export interface MediaTool {
  ok: boolean;
  path: string;
  version: string;
  /** Co s tím, když není */
  note: string;
}

/* ---------- fotky produktů v konvertoru médií ---------- */

/**
 * Produkt v konvertoru médií — co má za fotky a jestli jsou ve WebP.
 *
 * `state` se počítá z adres obrázků ve feedu: v adrese je přípona souboru,
 * který na e-shopu leží, takže `.webp` u všech znamená hotovo. `convertedAt`
 * je proti tomu naše poznámka „právě nahráno" — feed se stahuje jednou
 * denně a bez ní by se čerstvě převedený produkt celý den tvářil, že hotový
 * není.
 */
export interface MediaImage {
  url: string;
  /** Přípona souboru na e-shopu, malými písmeny; prázdná, když ji adresa nemá */
  ext: string;
}

export interface MediaProduct {
  code: string;
  /** Vnitřní ID z feedu; bez něj se produkt v administraci nedá otevřít */
  productId: string;
  title: string;
  url: string;
  thumb: string | null;
  images: MediaImage[];
  /** Kolik z obrázků už je ve WebP */
  webp: number;
  /** `empty` = produkt nemá obrázky, není co převádět */
  state: 'webp' | 'mixed' | 'none' | 'empty';
  /** Kdy aplikace fotky nahrála, pokud to bylo za posledních 24 h */
  convertedAt: string;
}

export interface MediaProductQuery {
  query?: string;
  category?: string;
  /** `todo` = co ještě není ve WebP, `done` = hotové, jinak vše s obrázky */
  only?: 'todo' | 'done' | 'all';
  offset?: number;
  limit?: number;
}

export interface MediaProductPage {
  items: MediaProduct[];
  total: number;
  offset: number;
  limit: number;
}

/**
 * Nastavení převodu pro jeden produkt.
 *
 * Obecné nastavení konvertoru sedí na většinu fotek, ale ne na všechny:
 * fotka s jemnou strukturou látky potřebuje vyšší kvalitu než rovná plocha
 * a pozná se to jedině pohledem na výsledek. Uloží se proto u produktu —
 * kdyby platilo jen do zavření okna, druhý pokus o tentýž produkt by dopadl
 * jinak než ten první.
 */
export type MediaProductSetup = Pick<MediaSetup,
  'quality' | 'resize' | 'maxWidth' | 'maxHeight' | 'exactWidth' | 'exactHeight'
  | 'percent' | 'keepSmaller'>;

/** Výsledek nahrání fotek do administrace. */
export interface MediaUpload {
  opened: boolean;
  filled: boolean;
  note: string;
}

/* ---------- recenze zákazníků na e-shopu ---------- */

/** Texty jedné recenze v jednom jazyce. */
export interface ReviewText {
  /** Popisek pod fotkou; HTML, protože bývá s odkazem na produkt nebo kolekci */
  caption: string;
  /** Samotná recenze zákazníka — vkládá se jako text, ne HTML */
  review: string;
  /** Podpis zákazníka */
  name: string;
}

export interface Review {
  id: string;
  /** Adresa fotky na e-shopu (WebP) */
  image: string;
  width: number;
  height: number;
  /** Pořadí ve správě; na e-shopu se fotky stejně míchají náhodně */
  sort: number;
  active: boolean;
  langs: Record<string, ReviewText>;
  createdAt: string;
  updatedAt: string;
}

/** Kam se recenze vystavují a jestli je kam. */
export interface ReviewsConfig {
  url: string;
  hasKey: boolean;
  bucket: string;
  path: string;
  ready: boolean;
  publicUrl: string;
}

export interface ReviewsState {
  items: Review[];
  config: ReviewsConfig;
  /** Kdy se naposledy vystavilo; prázdné = nikdy */
  publishedAt: string;
  /** Je v aplikaci změna, která na webu ještě není? */
  dirty: boolean;
  error: string;
  /** Skript k vložení do hlavičky e-shopu */
  script: string;
}

/* ---------- nový produkt ---------- */

/** Texty produktu v jednom jazyce; klíče sedí s poli v XML feedu. */
export interface NewProductTexts {
  title: string;
  short: string;
  long: string;
  seo_title: string;
  seo_desc: string;
  seo_url: string;
  google_title: string;
  google_desc: string;
}

export interface NewProductImage {
  /** Soubor na disku, dokud se nenahraje na e-shop */
  path?: string;
  /** Adresa po nahrání — to je to, co jde do XML */
  url?: string;
  name: string;
  main: boolean;
  width?: number;
  height?: number;
}

export interface NewProductParam {
  name: string;
  value: string;
  /** Převzaté z předlohy — v seznamu se to rozlišuje */
  fromTemplate?: boolean;
}

/** Úryvek textu, který mluví konkrétně o předloze (barva, vzor, velikost). */
export interface NewProductSpecific {
  lang: string;
  field: string;
  text: string;
  why: string;
}

/** Co u rozdělaného produktu ještě chybí. `blocker` brání uložení. */
export interface NewProductGap {
  key: string;
  label: string;
  level: 'blocker' | 'warn';
}

export interface NewProductDraft {
  id: string;
  code: string;
  ean: string;
  manufacturer: string;
  templateCode: string;
  categories: string[];
  mainCategory: string;
  images: NewProductImage[];
  params: NewProductParam[];
  langs: Record<string, NewProductTexts>;
  google: Record<string, string>;
  /** Cena s DPH po jazycích; sklad se v XML schválně nevozí */
  prices: Record<string, string>;
  specifics: NewProductSpecific[];
  /** Otisk češtiny, ze které vznikl překlad pole (jazyk → pole → otisk) */
  zdroj?: Record<string, Record<string, string>>;
  state: 'draft' | 'exported';
  createdAt: string;
  updatedAt: string;
  exportedAt: string | null;
  gaps?: NewProductGap[];
  /** Produkt už je ve feedu (import proběhl) */
  naEshopu?: boolean;
}

/** Jedna kategorie e-shopu z exportu kategorií. */
export interface ShopCategoryItem {
  code: string;
  id: string;
  parentId: string;
  active: boolean;
  type: string;
  names: Record<string, string>;
  /** Jestli do ní vůbec patří zboží — stránky v menu se k zařazení nenabízejí */
  holdsProducts: boolean;
  depth: number;
  path: string;
}

export interface ShopCategoryTree {
  items: ShopCategoryItem[];
  at: string;
  source: string;
}

/**
 * Položka číselníku parametrů.
 *
 * Skládá se z feedu, takže obsahuje i hotové překlady — u nového produktu se
 * pak parametr jmenuje přesně jako u sousedních produktů a filtr v kategorii
 * se nerozpadne na „Barva" a „barva".
 */
export interface ParamEntry {
  key: string;
  /** U hodnoty: ke kterému parametru patří */
  nameKey: string;
  langs: Record<string, string>;
  hits: number;
}

export interface ParamDictionary {
  names: ParamEntry[];
  values: ParamEntry[];
}

export interface ParamLookup {
  name: Record<string, string>;
  value: Record<string, string>;
  knownName: boolean;
  knownValue: boolean;
}

/** Parametr navržený z popisu — čeká na potvrzení. */
export interface NewProductParamProposal {
  name: string;
  value: string;
  why: string;
  /** Zná takový parametr e-shop? Neznámý bývá překlep. */
  known: boolean;
}

/** Kurz koruny k euru z denního kurzovního lístku ČNB. */
export interface EurRate {
  rate: number;
  day: string;
  at: string;
}

export interface NewProductState {
  drafts: NewProductDraft[];
  langs: string[];
  sourceLang: string;
  categories: ShopCategoryTree | null;
  /** Měna podle jazyka, přečtená z feedu — hádat se nedá */
  currencies: Record<string, string>;
}

/** Navržená změna textu podle nového názvu. */
export interface NewProductChange {
  field: string;
  before: string;
  after: string;
  why: string;
}

export interface NewProductStep {
  step: string;
  done: number;
  total: number;
}

/* ---------- Focení ---------- */

/** Nalezený gphoto2 — stejný tvar jako `MediaTool` u ffmpegu. */
export type ShootTool = MediaTool;

export interface ShootCamera {
  model: string;
  /** `usb:001,004` — tímhle se tělo otevírá, model sám nestačí. */
  port: string;
}

export interface CameraChoice {
  index: number;
  value: string;
}

export interface CameraSetting {
  /** Cesta ve stromu gphoto2, např. `/main/imgsettings/iso`. */
  path: string;
  /** Poslední část cesty — podle ní se pozná, o co jde napříč značkami. */
  name: string;
  /** Popisek. U běžných voleb ho přepisuje český název z `HANDY`. */
  label: string;
  type: 'RADIO' | 'MENU' | 'TOGGLE' | 'RANGE' | 'TEXT' | 'DATE';
  readonly: boolean;
  value: string;
  choices: CameraChoice[];
  bottom?: number;
  top?: number;
  step?: number;
  group?: 'expozice' | 'barvy' | 'soubor' | 'ostření';
}

/** Tvar nakreslený přes živý náhled. Souřadnice jsou v podílu obrazu (0–1). */
export interface ShootOverlay {
  id: string;
  kind: 'line' | 'rect' | 'ellipse' | 'grid' | 'thirds' | 'cross';
  x: number;
  y: number;
  /** U čáry druhý bod, u obdélníku a elipsy šířka a výška. */
  x2: number;
  y2: number;
  color: string;
  width: number;
  /** U mřížky počet dílků. */
  cells?: number;
  label?: string;
}

export interface ShootGhost {
  /** Cesta k fotce, která se podkládá pod náhled. Prázdné = žádná. */
  file: string;
  /** Krytí v procentech. */
  opacity: number;
  /** Překlopit vodorovně — pro pravý a levý kus téhož zboží. */
  mirror: boolean;
}

/**
 * Ořez, který se použije na uložené kopie.
 *
 * Je to samostatná věc, ne jedno z vodítek: vodítka jsou čáry, podle
 * kterých se míří, kdežto ořez mění, co vyleze na disk. Splést je dohromady
 * by znamenalo, že smazání pomocné čáry změní hotové fotky.
 */
export interface ShootCrop {
  on: boolean;
  /** Zámek poměru stran: `1:1`, `4:5`, `3:2`, `4:3`, nebo prázdné = volně. */
  ratio: string;
  /** Rámeček v podílu obrazu (0–1). */
  x: number;
  y: number;
  w: number;
  h: number;
}

/** Jeden záběr v sérii — „Celek", „Detail vazby", „Rub". */
export interface ShootSlot {
  id: string;
  name: string;
}

export interface ShootFix {
  on: boolean;
  /** Barva vybraná v obraze jako „tohle je bílá", ve tvaru `r,g,b`. */
  white: string;
  exposure: number;
  contrast: number;
  saturation: number;
  temperature: number;
  /** Síla dočištění pozadí v procentech. */
  background: number;
  /** Od jaké světlosti se pozadí považuje za bílé (0–255). */
  backgroundLevel: number;
  preset: string;
  /** Ukazovat v náhledu přepálená místa. */
  zebra: boolean;
  /** Od jaké světlosti se bere jako přepal (0–255). */
  zebraLevel: number;
}

export interface Shoot {
  id: string;
  name: string;
  folder: string;
  camera: string;
  port: string;
  format: 'jpg' | 'raw' | 'raw+jpg';
  webp: boolean;
  webpQuality: number;
  overlay: ShootOverlay[];
  ghost: ShootGhost;
  /** Nastavení těla tak, jak bylo při focení — kvůli návratu k sérii. */
  settings: Record<string, string>;
  fix: ShootFix;
  crop: ShootCrop;
  /** Záběry, které se mají nafotit. Prázdné = volné focení bez seznamu. */
  plan: ShootSlot[];
  /** Focení, podle kterého se série opakuje — z něj se bere průsvitka. */
  reference: string;
  /**
   * Produkt, který se právě fotí (kód z katalogu). Nové snímky ho dostanou
   * a jmenují se podle něj (`PMKVB-01.jpg`). Prázdné = volné focení.
   */
  product: string;
  note: string;
  createdAt: string;
  updatedAt: string;
  photos: number;
}

export interface ShootPhoto {
  id: string;
  shootId: string;
  file: string;
  /** RAW vedle JPEGu, když tělo fotí obojí. */
  raw: string;
  /** Převedená kopie pro web. */
  webp: string;
  width: number;
  height: number;
  bytes: number;
  sort: number;
  /** Vybraná fotka — ta, co půjde na e-shop. */
  pick: boolean;
  /** Ke kterému záběru ze série patří. Prázdné = mimo seznam. */
  slot: string;
  /**
   * Ostrost z hran uvnitř ořezu. Samotné číslo nic neznamená — porovnává se
   * s ostatními v témže focení, protože závisí na obsahu, ne jen na zaostření.
   */
  sharp: number;
  /** Podíl přepálených míst v procentech. */
  clipped: number;
  /** Kód produktu z katalogu, ke kterému snímek patří. Prázdné = bez produktu. */
  product: string;
  createdAt: string;
}

/** Kdy se okno ptá na nové focení. Podrobnosti v `shared/foceni.ts`. */
export type ShootNoveFoceni = 'zeptat' | 'vzdy' | 'samo' | 'nikdy';

export interface ShootSettings {
  keepOnCamera: boolean;
  pattern: string;
  webp: boolean;
  webpQuality: number;
  lastFolder: string;
  /** `gphoto` = tělo na USB, `webcam` = fotoaparát v režimu webkamery. */
  backend: 'gphoto' | 'webcam';
  /** Model naposledy připojeného těla. Podle něj se příště připojí samo. */
  lastCamera: string;
  /**
   * Kdy se okno ptá na nové focení.
   *
   * Bez tohohle se pokračovalo v posledním focení napořád a fotky z úterý
   * končily ve stejné sérii jako ty z pondělí — stačilo zapomenout
   * kliknout na „Nové focení".
   */
  newDay: ShootNoveFoceni;
}

/** Připojená obrazovka, na kterou se dá poslat velký náhled. */
export interface ShootScreen {
  id: number;
  label: string;
  primary: boolean;
  width: number;
  height: number;
}

/**
 * Velká obrazovka u focení.
 *
 * `mode` říká, co je na **velké** obrazovce; v okně aplikace je vždy to
 * druhé, aby se obojí vidělo zároveň.
 */
export interface ShootSecond {
  open: boolean;
  displayId: number;
  /**
   * Co je na velké obrazovce.
   *
   * `live` živý náhled, `grid` mřížka nafoceného, `photo` jedna fotka přes
   * celou plochu. Poslední přibyla proto, že mřížka odpoví na otázku „mají
   * všechny kusy stejný výřez", ale ne na „je tahle ostrá" — na to je
   * potřeba jedna fotka velká, a u stolu se na ni kouká jinak než v okně.
   */
  mode: 'live' | 'grid' | 'photo';
  /**
   * Která fotka je velká. Prázdné = ta poslední vyfocená.
   *
   * Drží se jen za běhu (jako `webcam`): po restartu už fotka toho focení
   * nemusí existovat a velká obrazovka by čekala na obrázek, který nikdo
   * nepošle.
   */
  photoId: string;
  /** Velikost dlaždice v mřížce, v bodech. */
  tile: number;
  /**
   * Zařízení webkamery, ze kterého má velká obrazovka brát obraz.
   *
   * Proud z `getUserMedia` se mezi okny poslat nedá — je to živé spojení
   * s ovladačem, ne data. Velká obrazovka si ho proto otevře sama; tady
   * se předává jen to, které zařízení to je. Prázdné znamená, že se fotí
   * přes gphoto2 a snímky chodí událostí.
   */
  webcam: string;
  /**
   * Název zařízení, kdyby `deviceId` v druhém okně neplatilo.
   *
   * Chromium čísluje zařízení zvlášť pro každé okno, takže `deviceId`
   * z jednoho okna ve druhém skončí na `OverconstrainedError`. Název je
   * to jediné, co přes okno přenese — podle něj se zařízení dohledá.
   */
  webcamLabel: string;
}

export interface ShootState {
  tool: ShootTool;
  cameras: ShootCamera[];
  connected: boolean;
  camera: string;
  port: string;
  live: boolean;
  error: string;
  setup: ShootSettings;
  shoots: Shoot[];
}


/**
 * Stav aktualizace aplikace.
 *
 * Hlídá se vydání na GitHubu. Stahuje a rozbaluje si to **aplikace sama**,
 * protože karanténní značku (kvůli které se pak otevření potvrzuje
 * v Nastavení → Soukromí a zabezpečení) věší na soubor ten, kdo ho stáhl —
 * prohlížeč ano, Node ne.
 */
export interface UpdateState {
  /** Verze, která zrovna běží */
  current: string;
  /** Značka posledního vydání na GitHubu (`v5.1.2`), prázdné = zatím nezjištěno */
  latest: string;
  /** Popis vydání, zkrácený */
  notes: string;
  /** Odkaz na vydání — kdyby se automatická cesta nepovedla */
  url: string;
  /** Jméno souboru pro tenhle systém; prázdné = vydání ho nemá */
  asset: string;
  size: number;
  newer: boolean;
  checking: boolean;
  downloading: boolean;
  /** Kolik procent je staženo */
  progress: number;
  /** Cesta ke staženému souboru, když je připravený k nasazení */
  ready: string;
  error: string;
  checkedAt: string;
  /** Hlídat samo na pozadí */
  auto: boolean;
  /** `vlastnik/repozitar` na GitHubu */
  repo: string;
  /**
   * Dá se aktualizace vůbec nasadit? Ve vývojovém běhu ne — není co
   * vyměnit, `npm start` pouští zdrojáky.
   */
  canInstall: boolean;
}

/* ---------- zdroj objednávek ---------- */

/** Odkud objednávka přišla — kanál, do kterého se zdroj zařadí. */
export type ZdrojKanal =
  | 'google_ads' | 'google' | 'sklik' | 'seznam' | 'meta_ads' | 'meta'
  | 'srovnavac' | 'email' | 'odkaz' | 'primo' | 'jine';

export interface ZdrojStrucne {
  kanal: ZdrojKanal;
  /** Česky pro okno: „Google Ads", „Facebook (organicky)"… */
  nazev: string;
  kampan: string;
}

export interface ZdrojObjednavky extends ZdrojStrucne {
  /** Podrobnosti po řádcích: sestava, klíčové slovo, reklama, vstupní stránka, zařízení */
  detail: string[];
  /** Odkud o nás zákazník slyšel poprvé — jen když je jinde než poslední proklik */
  prvni: ZdrojStrucne | null;
  /** Kolik prokliků (zdrojů) bylo před nákupem */
  dotyku: number;
  /** Ze kterého měření: vlastní skript na e-shopu, Google Analytics, nebo oboje */
  odkud: 'mereni' | 'ga4' | 'oboje';
}

export interface ZdrojRadek {
  code: string;
  market: string;
  createdAt: string;
  total: number;
  currency: string;
  status: string;
  name: string;
  zdroj: ZdrojObjednavky | null;
}

export interface ZdrojeStav {
  ga4: { pripojeno: boolean; kdy: string | null; chyba: string | null; transakci: number };
  mereni: { nastaveno: boolean; kdy: string | null; chyba: string | null; zaznamu: number; posledni: string | null };
  googleAds: { pripojeno: boolean; kdy: string | null; chyba: string | null };
}

export interface ZdrojePrehled {
  radky: ZdrojRadek[];
  kanaly: { kanal: ZdrojKanal; nazev: string; pocet: number; trzba: Record<string, number> }[];
  /** Kolik objednávek zdroj nemá (a proč většinou: odmítnuté cookies, jiný trh bez měření) */
  bezZdroje: number;
  stav: ZdrojeStav;
}

export interface ZdrojeNastaveni {
  url: string;
  /** Veřejný (anon) klíč — je stejně ve skriptu na e-shopu */
  anonKey: string;
  /** Tajný klíč ke čtení záznamů je uložený (hodnota se do okna neposílá) */
  maTajny: boolean;
  /** Tajný klíč se vezme z úložiště médií (stejný projekt Supabase) */
  tajnyZUloziste: boolean;
  skript: string;
  sql: string;
}

/* ---------- Poukaz koupený v e-shopu (poukazObjednavky.ts) ---------- */

export interface PoukazPolozka {
  nazev: string;
  ks: number;
  hodnota: string;
  jednotka: VoucherSpec['unit'] | null;
  sablona: { id: string; nazev: string; volnych: number; jazyk: MailLang; presna: boolean; zUpgates?: boolean } | null;
}

export interface PoukazObjednavky {
  cislo: string;
  email: string;
  jmeno: string;
  jazyk: MailLang;
  polozky: PoukazPolozka[];
  /** true / false podle e-shopu, null = nevíme (feed ani API objednávku nemají) */
  zaplaceno: boolean | null;
  zaplacenoKdy: string;
  stav: string;
  /** Odkud je stav zaplacení: živé API, feed (s časem stažení), nebo nic */
  zdroj: 'api' | 'feed' | 'nic';
  feedKdy: string;
  feedChyba: string;
  /** Stopy, že poukaz k objednávce už odešel (nejnovější první) */
  uzOdeslano: PoukazOdeslany[];
}

/** Stopa, že poukaz už odešel — aby ho někdo neposlal podruhé */
export interface PoukazOdeslany {
  /** `objednavka` = kód vydaný k číslu objednávky (jisté), `email` = kód na e-mail zákazníka, `odeslana` = e-mail v Odeslané poště */
  jistota: 'objednavka' | 'email' | 'odeslana';
  kod: string;
  sablona: string;
  kdy: string;
  /** „tento počítač" / „jiné zařízení" / '' */
  kdo: string;
  /** Pro koho byl kód vydán, nebo předmět odeslaného e-mailu */
  popis: string;
}

export interface TextPoukazu { predmet: string; text: string }
export type TextyPoukazu = Record<MailLang, TextPoukazu>;


/* ==================== Modely AI (modely.ts) ==================== */

export type Poskytovatel = 'anthropic' | 'openai';

export interface ModelInfo {
  id: string;
  nazev: string;
  poskytovatel: Poskytovatel;
  /** ISO datum vydání (od poskytovatele), prázdné = nevíme */
  vydano: string;
}

export interface UlohaModelu {
  id: string;
  nazev: string;
  popis: string;
  poskytovatel: Poskytovatel;
  /** Nastavený model; prázdný = dědí `zdedi` */
  model: string;
  /** Úloha, ze které se model dědí, když je prázdný */
  zdedi?: string;
  /** Model, který se opravdu použije */
  pouzity: string;
  /** Novější model ze stejné řady, když nějaký vyšel */
  novejsi?: ModelInfo;
}

export interface StavModelu {
  ulohy: UlohaModelu[];
  dostupne: ModelInfo[];
  /** Kdy se naposledy ptalo poskytovatelů */
  zkontrolovano: string;
  chyba: string;
  /** Nově objevené modely, které člověk ještě nezavřel */
  nove: ModelInfo[];
}


/* ---------- Fotky produktů (knihovna po kódech, 19. 12.) ---------- */

/** Složka fotky u produktu: originál z focení → úprava → web → záloha z e-shopu */
export type FotkaRole = 'foceni' | 'upravene' | 'web' | 'eshop';

/**
 * Stav produktu v knihovně — co je s fotkami potřeba udělat.
 * `ceka-na-produkt` = fotky pro web jsou hotové, ale produkt ještě není na e-shopu.
 */
export type FotkyStav = 'bez-fotek' | 'jen-eshop' | 'k-uprave' | 'k-webu' | 'k-nahrani' | 'ceka-na-produkt' | 'hotovo';

export interface FotkaSoubor {
  nazev: string;
  soubor: string;
  role: FotkaRole;
  velikost: number;
  zmeneno: string;
  raw: boolean;
  /** Umí ji okno převést do WebP (JPEG, PNG, WebP) */
  prevoditelne: boolean;
  /** Jen web: titulní fotka */
  hlavni: boolean;
  /** Jen web: kdy se nahrála na e-shop; prázdné = ještě ne */
  nahrano: string;
  /** Jen web: ze které upravené fotky vznikla */
  zdroj: string;
  /** Jen upravené: WebP z ní ještě není, nebo je starší než úprava */
  kWebu?: boolean;
  /** Jen focení: k originálu ještě není úprava */
  kUprave?: boolean;
}

export interface FotkyProdukt {
  kod: string;
  nazev: string;
  /** Hlavní obrázek z feedu (adresa) */
  nahled: string;
  /** Soubor v knihovně pro náhled */
  nahledMistni: string;
  /** Produkt je ve feedu i s ID — dá se k němu nahrávat */
  naEshopu: boolean;
  /** Rozpracovaný v Novém produktu */
  rozpracovany: boolean;
  pocty: Record<FotkaRole, number>;
  /** Kolik fotek má produkt na e-shopu podle feedu */
  eshopFeed: number;
  kUprave: number;
  kWebu: number;
  kNahrani: number;
  stav: FotkyStav;
  zmeneno: string;
}

export interface FotkyPrehled {
  koren: string;
  polozky: FotkyProdukt[];
  celkem: number;
  /** Počty podle stavu (+ `prace` = všechno, co čeká na úpravu, web nebo nahrání) */
  souhrn: Record<string, number>;
}

export interface FotkyDetail {
  kod: string;
  nazev: string;
  nahled: string;
  naEshopu: boolean;
  rozpracovany: boolean;
  slozka: string;
  fotky: Record<FotkaRole, FotkaSoubor[]>;
  /** Adresy fotek, které má produkt teď na e-shopu */
  eshopFotky: string[];
}

export interface FotkyNastaveni {
  koren: string;
  /** Kořen je nastavený ručně (jinak sdílená složka aplikace) */
  vlastni: boolean;
  /** Sdílená složka synchronizace mezi zařízeními */
  sdilena: string;
  photoshop: string;
}

export interface FotkyZaloha {
  bezi: boolean;
  hotovo: number;
  celkem: number;
  stazeno: number;
  preskoceno: number;
  chyby: string[];
  bajtu: number;
  /** Kdy doběhla poslední celá záloha */
  posledni: string;
}

/* ---------- tisk štítků (19. 12.) ---------- */

export interface TiskTiskarna {
  nazev: string;
  popis: string;
  vychozi: boolean;
  /** Podle jména to vypadá na štítkovou tiskárnu */
  stitkova: boolean;
}

export interface TiskVysledek {
  vytisknuto: number;
  /** PDF (v archivu, nebo ve Stažených v režimu „jen PDF") */
  soubor: string;
  rezim: string;
  poznamka: string;
  /** Tisk na arch A4: druh archu, od kterého políčka, kde začne příští tisk, kolik listů */
  pozice?: { arch: string; od: number; dalsi: number; listu: number };
}

/* ---------- rozpoznání dopravců (23. 12.) ---------- */

/**
 * Jak se zásilka Zásilkovny zakládá: na její výdejní místo (číslo z feedu),
 * na adresu přes dopravce Zásilkovny (ID dopravce), nebo na výdejní místo
 * cizího dopravce v síti Zásilkovny (ID dopravce + kód místa z feedu).
 */
export type DopravaZpusob = 'auto' | 'vydejna' | 'adresa' | 'vydejnaDopravce';

/** Ruční přiřazení druhu dopravy z e-shopu k dopravci */
export interface DopravaPrirazeni {
  dopravce: 'zasilkovna' | 'ppl' | 'balikovna' | 'jiny';
  zpusob?: DopravaZpusob;
  /** Zásilkovna: ID dopravce (doručení na adresu nebo jeho výdejní místa) */
  carrierId?: string;
  carrierNazev?: string;
}

/** Druh dopravy v e-shopu — řádek v okně Dopravci */
export interface DopravaRadek {
  nazev: string;
  /** Kolik objednávek ji má (za poslední rok) */
  pocet: number;
  /** Kolik z nich má číslo výdejního místa */
  sMistem: number;
  trhy: string[];
  /** Co aplikace pozná sama: z Upgates (typ dopravy), podle názvu, nebo nic */
  navrh: { dopravce: 'zasilkovna' | 'ppl' | 'balikovna' | null; zdroj: 'upgates' | 'nazev' | ''; typUpgates?: string };
  prirazeni: DopravaPrirazeni | null;
}

/** Dopravce v síti Zásilkovny (feed carrier.json) */
export interface PacketaDopravce { id: string; nazev: string; zeme: string; vydejny: boolean; stitekApi: boolean }

/** Štítek v zásobníku — čeká na společný tisk */
export interface ZasobnikPolozka extends StitekObjednavky { pridano: string; jmeno: string }

/** Výsledek získání / tisku štítků k objednávkám */
export interface StitkyVysledek {
  /** Objednávky, jejichž štítek je v paměti (vytištěný, nebo v zásobníku) */
  hotove: string[];
  /** Podle aplikace ještě nepodané — rozhraní se zeptá, jestli podat */
  podat: { code: string; dopravce: 'zasilkovna' | 'ppl' | 'balikovna' }[];
  chybi: { code: string; proc: string }[];
  vytisknuto: number;
  zprava: string;
  vysledky: TiskVysledek[];
}

/** Štítek uložený u objednávky (23. 12.) */
export interface StitekObjednavky {
  code: string;
  dopravce: 'zasilkovna' | 'ppl' | 'balikovna';
  soubor: string;
  /** Číslo zásilky / čárový kód, když ho dopravce řekl */
  cislo: string;
  /** Odkud štítek je: api, portál, ruční */
  zdroj: string;
  kdy: string;
  /** Kdy se naposled vytiskl ('' = ještě ne) */
  vytisknuto: string;
}

/** Jedna tisková úloha v historii — dá se vytisknout znovu */
export interface TiskUloha {
  id: string;
  kdy: string;
  popis: string;
  kody: string[];
  soubor: string;
  stitku: number;
  rezim: string;
  chyba: string;
  /** Čí štítky — „Znovu" je pošle tam, kam napoprvé */
  dopravce?: 'zasilkovna' | 'ppl' | 'balikovna';
}

/* ---------- naučený postup v administraci dopravce (19. 12.) ---------- */

export interface PostupCil {
  tag: string; id: string; name: string; text: string; aria: string; typ: string; href: string; cesta: string;
}

export interface PostupKrok {
  typ: 'klik' | 'vyber' | 'text' | 'soubor' | 'stitky' | 'zasilky';
  cil?: PostupCil;
  hodnota?: string;
  popis: string;
  /**
   * `zasilky`: výběr řádků v seznamu zásilek. Při přehrání se nezaškrtávají
   * stejné řádky jako při učení, ale ty, které patří právě podávaným
   * objednávkám (číslo, jméno, PSČ v řádku).
   */
  tabulka?: PostupCil | null;
  sloupec?: number;
  prvek?: 'checkbox' | 'bunka';
  pocet?: number;
  /** Adresa stránky, kde se krok udělal — tisk štítků bez podání začíná tam */
  url?: string;
}

export interface PostupStav {
  portal: string;
  nauceno: boolean;
  kroku: number;
  kdy: string;
  uspechu: number;
  naposled: string;
  chyba: string;
  /** Postup končí stažením štítků */
  stitky: boolean;
  vypnuto: boolean;
  kroky: string[];
  /**
   * Tisk štítků u už podaných zásilek: naučený zvlášť, odvozený z podání
   * (kroky od výběru zásilek), nebo zatím nic — pak se naučí při prvním tisku.
   */
  tiskStitku: 'zvlast' | 'z-podani' | '';
}

export interface PostupVysledek {
  hotovo: boolean;
  poznamka: string;
  stitku: number;
}

/* ---------- PPL API (CPL) ---------- */

/** Kódy produktů PPL podle druhu zásilky */
export interface PplApiProdukty {
  adresa: string; adresaDobirka: string;
  vydejna: string; vydejnaDobirka: string;
  zahranici: string; zahraniciDobirka: string;
  zahraniciVydejna: string; zahraniciVydejnaDobirka: string;
}

export interface PplApiZasilka {
  code: string;
  shipmentNumber: string;
  batchId: string;
  labelUrl: string;
  at: string;
}

/** Výběr souborů z počítače (Nastavení → Sync → Výběr souborů) */
export interface VyberNastaveni {
  zacatek: 'plocha' | 'stazene' | 'obrazky' | 'dokumenty' | 'domov' | 'vlastni';
  cesta: string;
  rezim: 'samostatne' | 'panel';
  slozka: string;
  denik: string;
}

/**
 * Kde objednávka je na cestě z balírny — ikonky v seznamu Balení
 * (Patrik, 26. 12.): faktura, podání u dopravce, štítek, sledovací
 * číslo v e-shopu.
 */
/** Připravenost podání přes API (telefon: okno Podání přes API) */
export interface OdeslaniStav {
  dopravci: { id: 'zasilkovna' | 'ppl' | 'balikovna'; nazev: string; pripraveno: boolean; test: boolean }[];
  /** Je vybraná sdílená složka a synchronizace běží */
  slozka: boolean;
  trezor: 'odemceny' | 'zamceny' | 'nesedi' | 'neni';
}

export interface BaleniStav {
  code: string;
  dopravce: 'zasilkovna' | 'ppl' | 'balikovna' | null;
  /** Proč dopravce chybí: nic se nepodává (osobní odběr, jiný dopravce) / aplikace nepozná */
  bezDopravce: '' | 'nepodava' | 'nevi';
  podano: boolean;
  podanoKdy: string;
  /** Odkud se ví, že je podaná: API, administrace, štítek, e-shop */
  podanoJak: string;
  faktura: 'zadna' | 'nestazena' | 'stazena' | 'pdf' | 'vytistena';
  fakturaCislo: string;
  fakturaKdy: string;
  /** Tiskárna (vytištěná) nebo soubor (PDF) */
  fakturaKde: string;
  stitek: 'zadny' | 'stazeny' | 'zasobnik' | 'vytisteny';
  stitekKdy: string;
  /** Sledovací číslo, které aplikace zná ('' = zatím žádné) */
  cislo: string;
  /** Číslo už je u objednávky v e-shopu */
  vEshopu: boolean;
  /** Jak se tam dostalo: csv / api / eshop (bylo tam dřív) */
  vEshopuJak: string;
  vEshopuKdy: string;
  /** Kde zásilka je podle dopravce (okno Sledování) — null = aplikace ji nesleduje */
  sledovani: {
    cislo: string;
    dopravce: string;
    faze: ShipPhase;
    /** Poslední hláška dopravce */
    stav: string;
    stavKdy: string;
    kontrolaKdy: string;
    dorucenoKdy: string;
    chyba: string;
    /** Stránka sledování u dopravce */
    url: string;
  } | null;
}

/** Plán odeslání vybraných objednávek (Balení → Odeslat) */
export interface OdeslaniDopravce {
  id: 'zasilkovna' | 'ppl' | 'balikovna';
  nazev: string;
  /** api = na pozadí přes API, administrace = naučený postup, nelze = chybí přístup */
  zpusob: 'api' | 'administrace' | 'nelze';
  /** Jak (nebo proč ne) — věta pro nabídku */
  duvod: string;
  /** Všechny objednávky dopravce ve výběru */
  kody: string[];
  /** Ještě nepodané — ty se odešlou */
  kOdeslani: string[];
  /** Už podané — znovu se neposílají */
  podane: string[];
  /** Se štítkem v paměti */
  seStitkem: string[];
}

export interface OdeslaniPlan {
  dopravci: OdeslaniDopravce[];
  /** Objednávky, u kterých aplikace nepozná dopravce */
  bezDopravce: string[];
}

/** Sledovací číslo zásilky a její stav (okno Sledování v Balení) */
export interface SledovanaZasilka {
  code: string;
  cislo: string;
  dopravce: string;
  /** api / štítek / e-shop / ručně */
  zdroj: string;
  faze: ShipPhase;
  /** Poslední hláška dopravce */
  stav: string;
  stavKdy: string;
  kontrolaKdy: string;
  dorucenoKdy: string;
  chyba: string;
  /** Jak se číslo dostalo do Upgates: csv / api / eshop (už tam bylo); '' = ještě ne */
  upgatesZpusob: '' | 'csv' | 'api' | 'eshop';
  upgatesKdy: string;
  upgatesChyba: string;
  vytvoreno: string;
  jmeno: string;
  objednano: string;
  /** Číslo, které má objednávka v e-shopu (feed) */
  eshopCislo: string;
  /** Stránka sledování u dopravce */
  url: string;
}

export interface SledovaniNastaveni {
  /** Kontrolovat stav zásilek samo */
  kontrolovat: boolean;
  /** Po kolika hodinách se ptát znovu */
  hodin: number;
  /** Jak čísla do Upgates: import CSV v administraci, nebo API */
  upgates: 'csv' | 'api';
  /** Nová čísla poslat do Upgates samo */
  auto: boolean;
  /** Spolu s číslem změnit stav objednávky */
  menitStav: boolean;
  /** Název stavu v Upgates (CSV i API) */
  stav: string;
  /** ID stavu pro API (má přednost před názvem) */
  stavId: string;
  /** API: poslat zákazníkovi e-mail/SMS o změně stavu */
  emaily: boolean;
  /** CSV: import potvrdit sám (po prvním ověřeném) */
  potvrzovat: boolean;
  /** První import přes okno potvrdil člověk */
  overeno: boolean;
  /** Adresa průvodce importem objednávek (zapamatovaná) */
  importUrl: string;
}

export interface SledovaniPrehled {
  celkem: number;
  naCeste: number;
  kVyzvednuti: number;
  doruceno: number;
  problem: number;
  /** Čísla, která Upgates ještě nemá */
  doUpgates: number;
}

/** Balíkovna / Balík Do ruky přes API České pošty (B2B ZSKSService) */
export interface CpostApiNastaveni {
  zapnuto: boolean;
  maToken: boolean;
  maTajne: boolean;
  /** Testovací server b2b-test.postaonline.cz */
  test: boolean;
  /** ID CČK složky podavatele (nepovinné) */
  idContract: string;
  /** Technologické číslo podavatele (např. M04048) */
  customerId: string;
  /** PSČ podací pošty */
  postCode: string;
  odesilatel: { nazev: string; ulice: string; obec: string; psc: string; telefon: string; email: string };
  /** Účet, kam Česká pošta pošle dobírky */
  ucet: { predcisli: string; cislo: string; banka: string };
  /** Prefix zásilky do Balíkovny (NB) a na adresu (DR) */
  prefixVydejna: string;
  prefixAdresa: string;
  /** Doplňkové služby (kódy, „+" mezi nimi) */
  sluzby: string;
  /** Služba dobírky, přidá se u dobírkových */
  sluzbaDobirka: string;
  /** Formulář štítku (idForm); prázdné = výchozí České pošty */
  idForm: number | null;
  /** Vlastní adresa serveru (jen zkoušky) */
  adresa?: string;
}

export interface CpostApiZasilka {
  code: string;
  /** Číslo zásilky České pošty (sledovací číslo) */
  cislo: string;
  at: string;
  /** Upozornění z odpovědi (zásilka přijatá, ale s poznámkou) */
  upozorneni: string;
}

export interface CpostApiVysledek {
  created: CpostApiZasilka[];
  failed: { code: string; reason: string }[];
  printed: number;
  file: string | null;
  note: string;
}

export interface PplApiVysledek {
  created: PplApiZasilka[];
  failed: { code: string; reason: string }[];
  printed: number;
  file: string | null;
  note: string;
}

/* ---------- Štítky produktů (26. 12.) ---------- */

export interface StitkyNastaveni {
  /** Možnosti materiálu (stejné znění na všech štítcích) */
  materialy: string[];
  /** Možnosti „Vyrobeno v …" */
  zeme: string[];
  /** Co je v QR: odkaz na produkt (s variantou), nebo holý kód */
  qr: 'odkaz' | 'kod';
  /** Logo pro štítky ('' = z poukazů / podpisu) */
  logoCesta: string;
  vlastniFormaty: import('./stitkyProduktu').StitekFormat[];
  /** Naposledy použitý formát */
  formatId: string;
  /** Arch A4: od kterého políčka příště (načatý arch) */
  a4Start: Record<string, number>;
}

/** Produkt nebo varianta, na kterou se tiskne štítek */
export interface StitekProdukt {
  /** Kód varianty (nebo produktu bez variant) */
  kod: string;
  /** Kód produktu */
  produkt: string;
  nazev: string;
  /** „Délka: 120cm" */
  varianta: string;
  /** Velikost na štítek („120 cm") */
  velikost: string;
  sklad: number | null;
  obrazek: string | null;
  /** Kolik štítků je k němu uložených */
  ulozenych: number;
}

export interface StitekUlozeny {
  id: string;
  kod: string;
  produkt: string;
  nazev: string;
  obsah: import('./stitkyProduktu').StitekObsah;
  format: string;
  vytvoreno: string;
  upraveno: string;
  pouzito: string;
  tisku: number;
  produktNazev: string;
  varianta: string;
}

export interface StitekVolnyUlozeny {
  id: string;
  nazev: string;
  obsah: import('./stitkyProduktu').VolnyObsah;
  format: string;
  pouzito: string;
  tisku: number;
}

export interface StitkyNaskladneni {
  id: string;
  nazev: string;
  kdy: string;
  stav: string;
  polozek: number;
  kusu: number;
}

export interface StitkyTiskVysledek {
  vytisknuto: number;
  /** PDF ve Stažených ('' = šlo rovnou na tiskárnu) */
  soubor: string;
  poznamka: string;
  /** Arch A4: kde začne příští tisk, kolik listů */
  dalsi: number;
  listu: number;
}
