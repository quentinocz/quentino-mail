import Anthropic from '@anthropic-ai/sdk';
import { BrowserWindow } from 'electron';
import { getDb } from './db';
import { getSettings, getApiKey, listKnowledge } from './settings';
import { getAccountWithPassword } from './accounts';
import { ordersContextForAi } from './upgates';
import { AiReplyRequest, Category } from '../shared/types';

function emit(channel: string, payload: unknown) {
  for (const w of BrowserWindow.getAllWindows()) w.webContents.send(channel, payload);
}

let cached: { key: string; api: Anthropic } | null = null;

export function client(): Anthropic {
  const key = getApiKey();
  if (!key) throw new Error('Není nastaven Anthropic API klíč (Nastavení → AI)');
  // Klient se drží: nový pro každé volání znamená nové spojení a u dávky
  // o tisíci produktech je to tisíc zbytečných TLS handshaků
  if (!cached || cached.key !== key) {
    cached = { key, api: new Anthropic({ apiKey: key, maxRetries: 0 }) };
  }
  return cached.api;
}

/**
 * Kdy má smysl to zkusit znovu.
 *
 * Rozdíl je zásadní: přetížený server nebo vyčerpaný limit se za chvíli
 * spraví sám, kdežto špatný klíč nebo neznámý model se opakováním nespraví
 * nikdy a jen by se čekalo.
 */
function retryable(error: any): boolean {
  const status = error?.status ?? error?.response?.status;
  if (status === 408 || status === 409 || status === 429) return true;
  if (typeof status === 'number' && status >= 500) return true;
  // Spadlé spojení nemá stavový kód
  const text = String(error?.message ?? error);
  return /overloaded|timeout|ETIMEDOUT|ECONNRESET|ECONNREFUSED|EPIPE|socket hang up|fetch failed|network/i.test(text);
}

/** Jak dlouho počkat: nejraději podle serveru, jinak se zdvojnásobuje. */
function waitFor(error: any, attempt: number): number {
  const header = error?.headers?.['retry-after'] ?? error?.response?.headers?.get?.('retry-after');
  const told = Number(header);
  if (Number.isFinite(told) && told > 0) return Math.min(told * 1000, 60_000);
  // Náhodný rozptyl schválně: bez něj se všechna souběžná volání probudí
  // naráz a server dostane přesně tutéž vlnu, která ho zahltila
  const base = Math.min(1000 * 2 ** attempt, 30_000);
  return base + Math.random() * base * 0.3;
}

/** Signál pro dávkové běhy: „server hlásí, že je toho na něj moc". */
let lastLimit = 0;
export function rateLimitedRecently(withinMs = 20_000): boolean {
  return Date.now() - lastLimit < withinMs;
}

/** Lokální evidence spotřeby tokenů (Anthropic nezveřejňuje zůstatek kreditu přes API). */
export function recordUsage(model: string, usage: { input_tokens?: number; output_tokens?: number } | undefined) {
  try {
    const month = new Date().toISOString().slice(0, 7);
    getDb().prepare(
      `INSERT INTO ai_usage (month, model, input_tokens, output_tokens, calls) VALUES (?,?,?,?,1)
       ON CONFLICT(month, model) DO UPDATE SET
         input_tokens = input_tokens + excluded.input_tokens,
         output_tokens = output_tokens + excluded.output_tokens,
         calls = calls + 1`
    ).run(month, model, usage?.input_tokens ?? 0, usage?.output_tokens ?? 0);
  } catch { /* evidence nesmí shodit AI funkce */ }
}

/** Orientační ceník USD za 1M tokenů (vstup/výstup) podle rodiny modelu. */
const PRICE_PER_MTOK: [RegExp, number, number][] = [
  [/haiku/i, 1, 5],
  [/sonnet/i, 3, 15],
  [/opus/i, 15, 75]
];

export function getAiUsage(): { month: string; calls: number; inputTokens: number; outputTokens: number; estUsd: number } {
  const month = new Date().toISOString().slice(0, 7);
  const rows = getDb().prepare('SELECT model, input_tokens, output_tokens, calls FROM ai_usage WHERE month = ?').all(month) as any[];
  let calls = 0, inputTokens = 0, outputTokens = 0, estUsd = 0;
  for (const r of rows) {
    calls += r.calls;
    inputTokens += r.input_tokens;
    outputTokens += r.output_tokens;
    const price = PRICE_PER_MTOK.find(([re]) => re.test(r.model)) ?? [null, 3, 15];
    estUsd += (r.input_tokens / 1e6) * (price[1] as number) + (r.output_tokens / 1e6) * (price[2] as number);
  }
  return { month, calls, inputTokens, outputTokens, estUsd: Math.round(estUsd * 100) / 100 };
}

/**
 * `signal` je tu kvůli zastavení.
 *
 * Zastavit dávkovou práci znamenalo jen přestat brát další položky — ta
 * rozepsaná ale doběhla, a když se zrovna psal dlouhý text, trvalo to
 * i desítky vteřin. Tlačítko „Zastavit" pak vypadalo, jako by nefungovalo.
 * Se signálem se rozběhnuté volání přeruší rovnou.
 */
export interface AskOptions {
  signal?: AbortSignal;
  /** Kolik pokusů celkem, než se to vzdá (výchozí 5) */
  attempts?: number;
  /**
   * Text odpovědi, jak přibývá — pro živý náhled.
   *
   * S ním se ptá proudem vždycky. Dostává **celý dosavadní text**, ne jen
   * přírůstek: při opakování po chybě začíná odpověď znovu od začátku
   * a náhled se tím sám srovná.
   */
  onText?: (soFar: string) => void;
  /**
   * Čeká se před dalším pokusem — kolik a proč. Ať je v rozhraní vidět
   * odpočet „API je přetížené, znovu za 8 s", ne zamrzlý stav.
   */
  onWait?: (ms: number, reason: string) => void;
}

/** Čekání, které jde přerušit — jinak by „Zastavit" muselo počkat na odklad. */
function sleep(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) return reject(new Error('Zastaveno'));
    const timer = setTimeout(() => { signal?.removeEventListener('abort', onAbort); resolve(); }, ms);
    function onAbort() { clearTimeout(timer); reject(new Error('Zastaveno')); }
    signal?.addEventListener('abort', onAbort, { once: true });
  });
}

/* ---------- přemýšlení modelů řady 5 ---------- */

/**
 * Modely od řady 5 si před odpovědí samy „rozmýšlejí" (adaptive thinking
 * je u nich zapnuté, i když dotaz nic neříká) a **to rozmýšlení se počítá
 * do `max_tokens`**. Volání psaná pro řadu 4 mají stropy na míru odpovědi
 * (překlad 2000, chat 600…) — rozmýšlení je vyčerpalo dřív, než model
 * napsal první znak, a vrátilo se „Odpověď se nevešla do limitu" i u
 * překladu jediného banneru (Patrik, 25. 12.).
 *
 *  - `vypnout`: Sonnet 5, Opus 5 a Haiku 5.5 rozmýšlení vypnout umí
 *    (`thinking: { type: 'disabled' }`) — chovají se jako řada 4,
 *  - `malo`: novější (Sonnet/Opus 5.5+, Fable, Mythos) ho vypnout nedovolí;
 *    ubere se mu úsilí (`output_config.effort`) a strop dostane rezervu,
 *  - `nic`: řada 4 a starší bez rozmýšlení, posílá se to, co dřív.
 *
 * Kdyby API odmítlo (400), aplikace se to naučí a zkusí to bez toho.
 */
export type Premysleni = 'nic' | 'vypnout' | 'malo';
const naucene = new Map<string, Premysleni>();

export function premysleniModelu(model: string): Premysleni {
  const known = naucene.get(model);
  if (known) return known;
  const m = /^claude-(fable|mythos|opus|sonnet|haiku)-(\d+)(?:-(\d+))?/i.exec(String(model ?? '').trim());
  if (!m) return 'nic';
  const rada = m[1].toLowerCase();
  const major = Number(m[2]);
  // „-20251001" za názvem je datum, ne verze
  const minor = m[3] && m[3].length <= 2 ? Number(m[3]) : 0;
  if (rada === 'fable' || rada === 'mythos') return 'malo';
  if (major < 5) return 'nic';
  if (major === 5 && minor === 0 && (rada === 'sonnet' || rada === 'opus')) return 'vypnout';
  if (rada === 'haiku' && major === 5 && minor === 5) return 'vypnout';
  return 'malo';
}

/** Rezerva stropu pro rozmýšlení, které vypnout nejde */
const REZERVA_NA_PREMYSLENI = 4000;

/**
 * Tělo dotazu s nastavením rozmýšlení podle modelu. Volající, který
 * rozmýšlení chce (`thinking` už v těle má), se nechá být.
 */
export function sPremyslenim<T extends { model: string; max_tokens: number }>(body: T): T {
  const b: any = { ...body };
  if (b.thinking || b.output_config) return b;
  const rezim = premysleniModelu(b.model);
  if (rezim === 'vypnout') b.thinking = { type: 'disabled' };
  if (rezim === 'malo') {
    b.output_config = { effort: b.max_tokens <= 4096 ? 'low' : 'medium' };
    b.max_tokens = b.max_tokens + REZERVA_NA_PREMYSLENI;
  }
  return b;
}

/**
 * API odmítlo nastavení rozmýšlení → zapamatovat a vrátit tělo bez něj.
 * `null` = chyba nebyla o rozmýšlení.
 */
export function bezOdmitnuteho<T extends { model: string; max_tokens: number }>(body: T, puvodni: T, e: any): T | null {
  const status = e?.status ?? e?.response?.status;
  const text = String(e?.message ?? '');
  if (status !== 400) return null;
  const b: any = body;
  if (b.thinking?.type === 'disabled' && /thinking/i.test(text)) {
    naucene.set(b.model, 'malo');
    return sPremyslenim(puvodni);
  }
  if (b.output_config && /output_config|effort/i.test(text)) {
    naucene.set(b.model, 'nic');
    return { ...puvodni };
  }
  return null;
}

/** Zkoušky: zapomenout naučené */
export function __zapomenPremysleni(): void { naucene.clear(); }

/**
 * `messages.create` s nastavením rozmýšlení (a poučením z odmítnutí).
 * Pro místa, která volají API sama, ne přes `ask`.
 */
export async function vytvor(body: Anthropic.MessageCreateParamsNonStreaming,
                             opts?: Anthropic.RequestOptions): Promise<Anthropic.Message> {
  let telo: any = sPremyslenim(body);
  for (let i = 0; i < 3; i++) {
    try {
      return await client().messages.create(telo, opts);
    } catch (e: any) {
      const jine = bezOdmitnuteho(telo, body as any, e);
      if (!jine) throw e;
      telo = jine;
    }
  }
  return client().messages.create(telo, opts);
}

/** Od jakého stropu odpovědi se ptá proudem (viz `ask`). */
const STREAM_FROM = 8192;

export async function ask(model: string, system: string, user: string, maxTokens = 1024,
                          options: AskOptions = {}): Promise<string> {
  // Pozn.: `temperature` novější Claude modely již nepodporují — přesnost řešíme
  // instrukcemi v promptu a korekturním průchodem.
  /*
   * Opakování řešíme sami, ne knihovnou.
   *
   * Knihovna to sice umí, ale mlčky a jen dvakrát — u dávky o tisíci
   * produktech se pak na jednom z nich prostě nepovede a nikdo se nedozví
   * proč. Tady se dá počkat déle, poslechnout `retry-after` od serveru
   * a hlavně dát vědět zbytku aplikace, že je server přetížený, aby ubrala
   * plyn místo přilévání dalších souběžných dotazů.
   */
  const attempts = options.attempts ?? 5;
  let last: any = null;
  /*
   * Strop odpovědi se umí sám snížit.
   *
   * Kolik tokenů model unese, se liší podle jeho verze — novější zvládnou
   * desítky tisíc, starší osm. Ptát se dopředu nejde, tak se řekne, kolik je
   * potřeba, a když to model odmítne, zkusí se to s polovinou. Lepší než
   * všem paušálně ubrat kvůli nejstaršímu modelu.
   */
  let ceiling = maxTokens;
  /* Rozmýšlení podle modelu (viz `sPremyslenim`); odmítnuté se nepočítá jako pokus */
  let premysleniZnovu = 2;
  let rozmyslelSe = 0;
  for (let attempt = 0; attempt < attempts; attempt++) {
    const puvodni = { model, max_tokens: ceiling, system, messages: [{ role: 'user' as const, content: user }] };
    const body: any = sPremyslenim(puvodni);
    try {
      /*
       * Dlouhá odpověď jde proudem.
       *
       * Knihovna odmítne obyčejný dotaz, u kterého by odpověď mohla trvat
       * přes deset minut — počítá to jen ze stropu, a hranice vychází zhruba
       * na 21 tisíc tokenů. Překlad dlouhého popisu (a hlavně jeho opakování
       * se zdvojeným stropem po useknuté odpovědi) přes ni šel, a místo
       * překladu skončil hláškou „Streaming is strongly recommended", kterou
       * nikdo nečekal a opakování nespravilo. Proudem to omezení neplatí a
       * spojení se cestou nepřeruší jako dlouho mlčící dotaz.
       */
      let res;
      if (body.max_tokens > STREAM_FROM || options.onText) {
        const stream = client().messages.stream(body, { signal: options.signal });
        if (options.onText) {
          let soFar = '';
          const notify = options.onText;
          stream.on('text', delta => {
            soFar += delta;
            try { notify(soFar); } catch { /* náhled nesmí shodit překlad */ }
          });
        }
        res = await stream.finalMessage();
      } else {
        res = await client().messages.create(body, { signal: options.signal });
      }
      recordUsage(model, res.usage as any);
      const block = res.content.find(b => b.type === 'text');
      const text = block && block.type === 'text' ? block.text.trim() : '';
      /*
       * Useknutá odpověď se pozná a řekne.
       *
       * Když model narazí na strop, vrátí se text bez konce — u JSON je to
       * rozbitá odpověď a chyba pak vypadá jako „model nevrátil JSON". Volající
       * z toho takhle pozná, že nemá opakovat totéž, ale rozdělit práci na
       * menší kusy.
       */
      /*
       * Strop vyčerpalo rozmýšlení a text skoro žádný: menší dávka by
       * nepomohla — zkusí se to s dvojnásobným stropem (nejvýš dvakrát).
       */
      if (res.stop_reason === 'max_tokens' && text.length < 40 && rozmyslelSe < 2 && ceiling < 32_000) {
        rozmyslelSe++;
        ceiling = Math.min(32_000, ceiling * 2 + REZERVA_NA_PREMYSLENI);
        attempt--;
        continue;
      }
      if (res.stop_reason === 'max_tokens') {
        const cut: any = new Error('Odpověď se nevešla do limitu — je potřeba menší dávka.');
        cut.truncated = true;
        cut.partial = text;
        throw cut;
      }
      return text;
    } catch (e: any) {
      last = e;
      // Zastavení uživatelem není chyba serveru — z toho se nezotavuje
      if (e?.name === 'AbortError' || options.signal?.aborted) throw e;
      // Useknutá odpověď se opakováním téhož nespraví — musí se zmenšit dávka
      if (e?.truncated) throw e;
      // Model nastavení rozmýšlení nebere — naučí se to a zkusí hned znovu
      if (premysleniZnovu > 0 && bezOdmitnuteho(body, puvodni, e)) {
        premysleniZnovu--;
        attempt--;
        continue;
      }
      // Model na tak velkou odpověď nestačí: zkusí se s polovinou
      const status = e?.status ?? e?.response?.status;
      if (status === 400 && /max_tokens/i.test(String(e?.message ?? '')) && ceiling > 4096) {
        ceiling = Math.max(4096, Math.floor(ceiling / 2));
        continue;
      }
      if (!retryable(e) || attempt === attempts - 1) throw e;
      if (status === 429 || status === 529) lastLimit = Date.now();
      const pause = waitFor(e, attempt);
      try {
        options.onWait?.(pause, status === 429 ? 'limit API'
          : status === 529 || /overloaded/i.test(String(e?.message ?? '')) ? 'API je přetížené' : 'výpadek spojení');
      } catch { /* jen hlášení */ }
      await sleep(pause, options.signal);
    }
  }
  throw last;
}

/**
 * Dlouhá odpověď (článek) — streamem.
 *
 * Jednorázové volání se u desetitisíců tokenů rozbíjí o časové limity a
 * nedá se u něj ukázat, že se něco děje. Stream řeší obojí: `onChunk` dostane
 * text průběžně a hlídač pozná, že spojení usnulo, dřív než vyprší celé volání.
 *
 * Když model narazí na strop tokenů uprostřed textu, pokračuje se druhým
 * voláním s tím, co už napsal — jinak by z dlouhého článku zbyla polovina.
 */
export async function askLong(
  model: string,
  system: string,
  user: string,
  options: {
    maxTokens?: number;
    onChunk?: (text: string, total: number) => void;
    endMark?: string;
    signal?: AbortSignal;
  } = {}
): Promise<string> {
  const maxTokens = options.maxTokens ?? 16000;
  const c = client();

  const once = async (messages: any[]): Promise<{ text: string; stop: string }> => {
    let text = '';
    let lastAt = Date.now();
    /*
     * Hlídač mrtvého spojení.
     *
     * Čas se počítá od **jakékoli události**, ne jen od textu: server
     * posílá i ping a začátky bloků a u dlouhého zadání chvíli trvá,
     * než se rozmyslí. Dokud se měřilo jen od textu, utnul se návrh
     * měsíce hned na začátku — zvenku to vypadalo, že se nestalo nic
     * a pak vyskočilo anglické „Request was aborted.".
     *
     * Na první znak se proto čeká dýl než mezi znaky: rozmýšlení je
     * ticho, ale spojení je živé.
     */
    let prvni = true;
    let utnuto = false;
    const stream = c.messages.stream({ model, max_tokens: maxTokens, system, messages },
      { signal: options.signal });
    const watchdog = setInterval(() => {
      const ticho = Date.now() - lastAt;
      if (ticho > (prvni ? 180_000 : 60_000)) {
        utnuto = true;
        clearInterval(watchdog);
        stream.abort();
      }
    }, 5_000);
    // Zastavení musí zabrat hned, i uprostřed dlouhého textu
    const abortNow = () => stream.abort();
    options.signal?.addEventListener('abort', abortNow, { once: true });
    try {
      for await (const chunk of stream) {
        // Každá událost znamená, že spojení žije — i ping mezi bloky
        lastAt = Date.now();
        if (chunk.type === 'content_block_delta' && (chunk as any).delta?.type === 'text_delta') {
          prvni = false;
          text += (chunk as any).delta.text;
          options.onChunk?.(text, text.length);
        }
      }
    } catch (e: any) {
      /*
       * Utnuté spojení se má přiznat česky a hlavně **s tím, co už
       * přišlo** — u návrhu měsíce je půlka příspěvků pořád lepší než
       * nic. Zastavení uživatelem je něco jiného a jde dál tak, jak je.
       */
      if (utnuto) {
        const nic: any = new Error(text
          ? 'Spojení s modelem se přerušilo uprostřed odpovědi — použilo se, co stihl poslat.'
          : 'Model neodpověděl ani po třech minutách. Zkus to prosím znovu.');
        nic.stalled = true;
        nic.partial = text;
        throw nic;
      }
      throw e;
    } finally {
      clearInterval(watchdog);
      options.signal?.removeEventListener('abort', abortNow);
    }
    const final = await stream.finalMessage().catch(() => null);
    if (final) recordUsage(model, final.usage as any);
    return { text, stop: final?.stop_reason ?? 'unknown' };
  };

  let { text, stop } = await once([{ role: 'user', content: user }]);
  const end = options.endMark;
  if (stop === 'max_tokens' && (!end || !text.includes(end))) {
    const cont = await once([
      { role: 'user', content: user },
      { role: 'assistant', content: text },
      { role: 'user', content: `Pokračuj přesně od místa, kde jsi skončil. Nic neopakuj${end ? `; dokončení musí obsahovat ${end}` : ''}.` }
    ]);
    text += cont.text;
  }
  return text;
}

/** Druhé kolo: korektura gramatiky, diakritiky, skloňování a plynulosti. */
async function proofread(model: string, text: string): Promise<string> {
  try {
    const fixed = await ask(
      model,
      'Jsi pečlivý korektor e-mailů. Oprav v textu gramatické chyby, překlepy, diakritiku, skloňování, shodu podmětu s přísudkem a neobratné či nesmyslné formulace. Zachovej jazyk, obsah, tón i délku textu. Nic nepřidávej ani neubírej. Vrať POUZE opravený text.',
      text,
      1500
    );
    return fixed || text;
  } catch {
    return text;
  }
}

function stripHtml(html: string): string {
  return html
    .replace(/<style[\s\S]*?<\/style>/gi, '')
    .replace(/<script[\s\S]*?<\/script>/gi, '')
    .replace(/<br\s*\/?>(?=.)/gi, '\n')
    .replace(/<\/(p|div|li|tr|h[1-6])>/gi, '\n')
    .replace(/<[^>]+>/g, '')
    .replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

function messageText(row: any, maxLen = 6000): string {
  const t = row.body_text || (row.body_html ? stripHtml(row.body_html) : '') || row.snippet || '';
  return t.slice(0, maxLen);
}

/* ---------- Shrnutí ---------- */

/**
 * Krátká klasifikace do jedné z nabídnutých hodnot. Používá rychlý model
 * a odpověď se omezí na pár tokenů — je to nejlevnější druh dotazu.
 */
export async function classifyText(system: string, user: string, options: string[]): Promise<string> {
  const s = getSettings();
  const answer = await ask(
    s.fastModel,
    `${system} Odpověz výhradně jedním slovem z této nabídky: ${options.join(', ')}.`,
    user,
    12
  );
  return answer.trim().replace(/[^a-z]/gi, '').toLowerCase();
}

export async function summarize(dbId: number): Promise<string> {
  const d = getDb();
  const row = d.prepare('SELECT * FROM messages WHERE id = ?').get(dbId) as any;
  if (!row) throw new Error('Zpráva nenalezena');
  if (row.summary) return row.summary;
  const s = getSettings();
  const text = messageText(row, 4000);
  const summary = await ask(
    s.fastModel,
    'Shrň e-mail do jedné krátké české věty (max 15 slov). Vystihni, co odesílatel chce nebo sděluje. Odpověz jen tou větou, nic víc.',
    `Od: ${row.from_name} <${row.from_addr}>\nPředmět: ${row.subject}\n\n${text}`,
    100
  );
  d.prepare('UPDATE messages SET summary = ? WHERE id = ?').run(summary, dbId);
  emit('messages:changed', { accountId: row.account_id, folder: row.folder });
  return summary;
}

/* ---------- Kategorizace ---------- */

const VALID_CATEGORIES: Category[] = ['orders', 'people', 'companies', 'other'];

export async function categorizeUncategorized(accountId: number, folder: string, limit = 20): Promise<void> {
  const d = getDb();
  const s = getSettings();
  const rows = d.prepare(
    'SELECT id, subject, from_addr, from_name, snippet FROM messages WHERE account_id = ? AND folder = ? AND category IS NULL ORDER BY date DESC LIMIT ?'
  ).all(accountId, folder, limit) as any[];
  if (rows.length === 0) return;

  const upd = d.prepare('UPDATE messages SET category = ? WHERE id = ?');

  // 1) Pravidla (rychlá, zdarma)
  const remaining: any[] = [];
  for (const r of rows) {
    const rule = s.categoryRules.find(cr => {
      const hay = (cr.field === 'from' ? `${r.from_addr} ${r.from_name}` : r.subject).toLowerCase();
      return hay.includes(cr.contains.toLowerCase());
    });
    if (rule) upd.run(rule.category, r.id);
    else remaining.push(r);
  }

  // 2) AI klasifikace zbytku (dávkově)
  if (remaining.length > 0 && getApiKey()) {
    const listing = remaining
      .map((r, i) => `${i + 1}. Od: ${r.from_name} <${r.from_addr}> | Předmět: ${r.subject} | Úryvek: ${r.snippet.slice(0, 100)}`)
      .join('\n');
    try {
      const out = await ask(
        s.fastModel,
        `Třídíš příchozí e-maily e-shopu Quentino do kategorií:
- orders: nové objednávky, potvrzení objednávek, platby, doprava objednávek
- people: zprávy od koncových zákazníků / fyzických osob (dotazy, reklamace, poděkování)
- companies: firemní komunikace (dodavatelé, faktury, B2B nabídky, úřady, služby)
- other: newslettery, spam, automatické notifikace, vše ostatní
Odpověz POUZE řádky ve tvaru "číslo: kategorie", nic jiného.`,
        listing,
        1000
      );
      for (const line of out.split('\n')) {
        const m = line.match(/^(\d+)\s*[:.]\s*(orders|people|companies|other)/i);
        if (!m) continue;
        const idx = parseInt(m[1], 10) - 1;
        const cat = m[2].toLowerCase() as Category;
        if (remaining[idx] && VALID_CATEGORIES.includes(cat)) upd.run(cat, remaining[idx].id);
      }
    } catch {
      /* bez API klíče / chyba sítě — zkusí se příště */
    }
  }
  emit('messages:changed', { accountId, folder });
}

/* ---------- Automatické zpracování po synchronizaci ---------- */

export async function autoProcessNewMessages(
  accountId: number,
  folder: string,
  fetchFull?: (dbId: number) => Promise<unknown>
): Promise<void> {
  const s = getSettings();
  if (folder.toUpperCase() !== 'INBOX') return;
  if (s.autoCategorize) {
    await categorizeUncategorized(accountId, folder).catch(() => {});
  }
  if (!getApiKey()) return;
  const d = getDb();

  // Když je vybraná konkrétní kategorie, platí jen ta — obecné shrnutí by
  // jinak stejně shrnulo všechno, včetně objednávek, které uživatel nechtěl
  const onlyChosen = s.autoSummarizeCategories.length > 0;

  // Obecné auto-shrnutí nepřečtených (pouze již stažená těla)
  if (s.autoSummarize && !onlyChosen) {
    const rows = d.prepare(
      'SELECT id FROM messages WHERE account_id = ? AND folder = ? AND seen = 0 AND summary IS NULL AND fetched_full = 1 ORDER BY date DESC LIMIT 5'
    ).all(accountId, folder) as any[];
    for (const r of rows) await summarize(r.id).catch(() => {});
  }

  // Shrnutí dle zvolených kategorií — stáhne tělo ze serveru, pokud chybí.
  // Zprávy bez kategorie se neshrnují: `IN (…)` je s NULL nespáruje.
  if (onlyChosen && fetchFull) {
    const placeholders = s.autoSummarizeCategories.map(() => '?').join(',');
    const rows = d.prepare(
      `SELECT id, fetched_full FROM messages
       WHERE account_id = ? AND folder = ? AND summary IS NULL AND category IN (${placeholders})
       ORDER BY date DESC LIMIT 8`
    ).all(accountId, folder, ...s.autoSummarizeCategories) as any[];
    for (const r of rows) {
      if (!r.fetched_full) await fetchFull(r.id).catch(() => {});
      await summarize(r.id).catch(() => {});
    }
  }
}

/* ---------- Generování odpovědi ---------- */

function threadContext(dbId: number): { context: string; row: any } {
  const d = getDb();
  const row = d.prepare('SELECT * FROM messages WHERE id = ?').get(dbId) as any;
  if (!row) throw new Error('Zpráva nenalezena');
  const thread = d.prepare(
    'SELECT * FROM messages WHERE account_id = ? AND thread_key = ? ORDER BY date ASC LIMIT 10'
  ).all(row.account_id, row.thread_key) as any[];
  const msgs = thread.length > 0 ? thread : [row];
  const context = msgs
    .map(m => `--- ${m.date} | Od: ${m.from_name} <${m.from_addr}>\nPředmět: ${m.subject}\n${messageText(m, 2500)}`)
    .join('\n\n');
  return { context, row };
}

/** Znalostní báze: kontaktní údaje + nahrané dokumenty (podmínky, reklamační řád…). */
function buildKnowledgeBlock(): string {
  const s = getSettings();
  let out = '';
  if (s.contactInfo.trim()) {
    out += `## Kontaktní údaje firmy\n${s.contactInfo.trim()}\n\n`;
  }
  for (const doc of listKnowledge()) {
    out += `## ${doc.title}\n${doc.content.slice(0, 2500)}\n\n`;
    if (out.length > 9000) break;
  }
  return out.slice(0, 10000);
}

/** Poslední odeslané odpovědi (nejdřív stejnému adresátovi) — vzor stylu a obvyklých řešení. */
function previousReplies(accountId: number, theirAddr: string): string {
  const acc = getAccountWithPassword(accountId);
  if (!acc) return '';
  const rows = getDb().prepare(
    `SELECT subject, body_text FROM messages
     WHERE account_id = ? AND from_addr = ? AND body_text IS NOT NULL AND body_text != ''
     ORDER BY CASE WHEN to_addr LIKE ? THEN 0 ELSE 1 END, date DESC LIMIT 3`
  ).all(accountId, acc.email, `%${theirAddr}%`) as any[];
  if (rows.length === 0) return '';
  return rows
    .map(r => `Předmět: ${r.subject}\n${String(r.body_text).slice(0, 800)}`)
    .join('\n---\n');
}

export async function generateReply(req: AiReplyRequest): Promise<string> {
  const s = getSettings();
  const { context, row } = threadContext(req.messageDbId);
  const langInstr =
    req.language === 'cs'
      ? 'Odpověď napiš česky.'
      : req.language === 'auto'
        ? 'Odpověď napiš ve stejném jazyce, v jakém je poslední příchozí zpráva.'
        : `Odpověď napiš v jazyce s ISO kódem "${req.language}".`;

  const knowledge = buildKnowledgeBlock();
  const examples = previousReplies(row.account_id, row.from_addr);
  const orders = await ordersContextForAi(row.from_addr);

  const system = `${s.brandPrompt}

${orders ? `# Objednávky tohoto zákazníka (ŽIVÁ data z e-shopu Upgates — stav, tracking a částky z nich můžeš uvádět jako fakta):\n${orders}\n\n` : ''}${knowledge ? `# Firemní znalosti (jediný zdroj faktů o podmínkách, kontaktech a procesech):\n${knowledge}\n` : ''}${examples ? `# Ukázky našich dřívějších odpovědí (drž se jejich stylu a obvyklých řešení):\n${examples}\n` : ''}
Tvůj úkol: na základě e-mailového vlákna${req.note ? ' a stručné poznámky uživatele' : ''} napiš kompletní, zdvořilou odpověď v celých větách a se správnou strukturou (oslovení, tělo, závěr). ${langInstr}
Pravidla: Nepiš předmět. Nepřidávej podpis (doplní se automaticky). Nepoužívej zástupné texty v hranatých závorkách. Fakta (doprava, termíny, ceny, podmínky) čerpej výhradně z vlákna a firemních znalostí — nic si nedomýšlej. Odpověz POUZE textem e-mailu.`;

  const draft = await ask(
    s.draftModel,
    system,
    `E-mailové vlákno:\n${context}\n\nPoznámka uživatele (co má odpověď sdělit): ${req.note || 'Vhodně a vstřícně odpověz na poslední zprávu; využij firemní znalosti, pokud jsou relevantní.'}`,
    1500
  );
  // Korekturní průchod výrazně snižuje gramatické a sémantické chyby
  return proofread(s.draftModel, draft);
}

/* ---------- Vylepšení / gramatika ---------- */

export async function improveText(text: string, mode: 'improve' | 'grammar'): Promise<string> {
  const s = getSettings();
  const system =
    mode === 'grammar'
      ? 'Oprav v textu e-mailu gramatiku, překlepy, diakritiku a interpunkci. Nic jiného neměň — zachovej styl, obsah i délku. Vrať POUZE opravený text.'
      : `${s.brandPrompt}\n\nVylepši následující text e-mailu: uhlazenější formulace, správná struktura, zdvořilý a pozitivní tón odpovídající značce. Zachovej jazyk originálu a veškerá fakta. Vrať POUZE vylepšený text e-mailu, bez komentářů.`;
  const out = await ask(s.draftModel, system, text, 1500);
  return mode === 'grammar' ? out : proofread(s.draftModel, out);
}

/* ---------- Překlady ---------- */

export async function translateIncoming(dbId: number): Promise<{ lang: string; translation: string }> {
  const d = getDb();
  const row = d.prepare('SELECT * FROM messages WHERE id = ?').get(dbId) as any;
  if (!row) throw new Error('Zpráva nenalezena');
  if (row.translation_cz && row.detected_lang) {
    return { lang: row.detected_lang, translation: row.translation_cz };
  }
  const s = getSettings();
  const text = messageText(row, 5000);
  const out = await ask(
    s.fastModel,
    `Na prvním řádku vrať ISO 639-1 kód jazyka textu (např. "en", "de", "cs").
Pokud je text česky nebo slovensky, na druhý řádek napiš jen "SKIP".
Jinak od druhého řádku dál napiš věrný český překlad celého textu. Žádné komentáře.`,
    `Předmět: ${row.subject}\n\n${text}`,
    2000
  );
  const nl = out.indexOf('\n');
  const lang = (nl === -1 ? out : out.slice(0, nl)).trim().toLowerCase().slice(0, 5);
  const rest = nl === -1 ? '' : out.slice(nl + 1).trim();
  const translation = rest === 'SKIP' ? '' : rest;
  d.prepare('UPDATE messages SET detected_lang = ?, translation_cz = ? WHERE id = ?').run(lang, translation, dbId);
  return { lang, translation };
}

export async function translateHtml(html: string, targetLang: string): Promise<string> {
  const s = getSettings();
  return ask(
    s.draftModel,
    `Přelož text e-mailu do jazyka s ISO kódem "${targetLang}". Vstup může obsahovat jednoduché HTML značky — zachovej je beze změny, přelož pouze text. Vrať POUZE přeložený obsah.`,
    html,
    2500
  );
}

export async function translateText(text: string, targetLang: string): Promise<string> {
  const s = getSettings();
  return ask(
    s.draftModel,
    `Přelož následující text e-mailu do jazyka s ISO kódem "${targetLang}". Zachovej strukturu odstavců. Vrať POUZE překlad.`,
    text,
    2500
  );
}
