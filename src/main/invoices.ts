import { BrowserWindow, session, dialog, app, shell } from 'electron';
import * as fs from 'fs';
import { execFile } from 'child_process';
import * as path from 'path';
import { PDFDocument } from 'pdf-lib';
import { getDb, getSetting, setSetting } from './db';
import { getUpgatesConfig } from './upgates';
import { adminOrderId } from './ordercard';
import { openUrl } from './formfile';
import { signIn, keepSignedIn } from './portallogin';
import type { InvoiceJob, InvoiceOutcome, InvoiceRun, InvoiceSetup, InvoiceLearned } from '../shared/types';
import { callerWindow } from './caller';
import { telefon } from './tiskTelefon';

/**
 * Hromadné stažení faktur z administrace — bez API.
 *
 * Proč stahovat, a ne generovat. Fakturu vystavuje e-shop a je to účetní
 * doklad: číslo, kurz, rekapitulace DPH, QR platba. Kdyby ji aplikace
 * kreslila podle šablon sama, vznikl by druhý zdroj pravdy, který se dřív
 * nebo později rozejde s tím, co má zákazník v mailu a účetní v systému —
 * a poznalo by se to až na kontrole. Stažený PDF je tentýž soubor, jaký
 * odešel zákazníkovi.
 *
 * Proč přes okno administrace a ne přes API. API na faktury má vlastní
 * oprávnění, které tenhle klíč nemusí mít, a hlavně: do administrace se
 * člověk stejně hlásí kvůli naskladnění. Sezení `persist:upgates` je tedy
 * už přihlášené a stahování z něj je jen to, co by dělal ručním klikáním —
 * jen paralelně a bez pěti set kliknutí.
 *
 * Proč se adresa faktury učí a není napsaná v kódu. Nikdo tu adresu nezná
 * dopředu: liší se verzí administrace a v čase se mění. Napevno zadaná by
 * jednou přestala platit a chyba by vypadala jako „faktury nejdou stáhnout".
 * Proto se jednou naučí z toho, jak fakturu otevře sám uživatel, a pak se
 * jen dosazuje číslo. Když se rozbije, naučí se znovu — jedno kliknutí.
 */

const PARTITION = 'persist:upgates';
const TPL_KEY = 'invoiceUrlTemplate';
const PAR_KEY = 'invoiceParallel';
const OPEN_KEY = 'invoiceOpenAfter';
/** Kde se otevírá administrace, když se učí adresa faktury */
const HOME_KEY = 'invoiceAdminHome';
/** Jak se k faktuře jde: přímou adresou, nebo přes detail objednávky */
const MODE_KEY = 'invoiceMode';
/** Adresa detailu objednávky se značkou {id} nebo {code} */
const DETAIL_KEY = 'invoiceDetailUrl';
/* Tisk faktur (Patrik, 26. 12.): rovnou na tiskárnu, jinou než pro štítky */
const TISK_KEY = `invoicePrint${telefon?.pripona ?? ''}`;

/* ---------- co se naposledy dělo ---------- */

/**
 * Zápisník pokusů.
 *
 * U Sequelu se ukázalo, že jediná použitelná zpětná vazba u cizího systému
 * je přesný výpis toho, co se zkusilo a co odpovědělo. Bez něj je hlášení
 * „nepovedlo se" slepá ulička; s ním stačí jedno kolo na opravu.
 */
let lastDetail: string[] = [];
function note(line: string): void {
  lastDetail.push(line);
  if (lastDetail.length > 200) lastDetail.shift();
}
export function invoicesLastDetail(): string {
  return lastDetail.join('\n');
}

function emit(channel: string, payload: unknown): void {
  for (const w of BrowserWindow.getAllWindows()) w.webContents.send(channel, payload);
}

/* ---------- nastavení ---------- */

export function invoiceSetup(): InvoiceSetup {
  return {
    template: getSetting(TPL_KEY, '')!,
    adminHome: adminHome(),
    mode: getSetting(MODE_KEY, 'template') === 'detail' ? 'detail' : 'template',
    detailUrl: getSetting(DETAIL_KEY, '')!,
    parallel: Math.min(8, Math.max(1, Number(getSetting(PAR_KEY, '4')) || 4)),
    openAfter: getSetting(OPEN_KEY, '1') !== '0',
    ...tiskFaktur()
  };
}

/** Kam faktury: na tiskárnu (bez dialogu), nebo PDF k uložení */
function tiskFaktur(): Pick<InvoiceSetup, 'vystup' | 'tiskarna' | 'kopie' | 'oboustranne' | 'ulozitKopii'> {
  let v: any = {};
  try { v = JSON.parse(getSetting(TISK_KEY, '') || '{}'); } catch { v = {}; }
  return {
    /* Telefon tiskne i bez vybrané tiskárny (ukáže tiskový dialog) — výchozí je tisk */
    vystup: telefon ? (v.vystup === 'pdf' ? 'pdf' : 'tiskarna') : v.vystup === 'tiskarna' && v.tiskarna ? 'tiskarna' : 'pdf',
    tiskarna: String(v.tiskarna ?? ''),
    kopie: Math.min(9, Math.max(1, Number(v.kopie) || 1)),
    oboustranne: !!v.oboustranne,
    ulozitKopii: v.ulozitKopii !== false
  };
}

export function saveInvoiceSetup(next: Partial<InvoiceSetup>): InvoiceSetup {
  if (next.template !== undefined) setSetting(TPL_KEY, next.template.trim());
  if (next.adminHome !== undefined) setSetting(HOME_KEY, next.adminHome.trim());
  if (next.mode !== undefined) setSetting(MODE_KEY, next.mode === 'detail' ? 'detail' : 'template');
  if (next.detailUrl !== undefined) setSetting(DETAIL_KEY, next.detailUrl.trim());
  if (next.parallel !== undefined) setSetting(PAR_KEY, String(Math.min(8, Math.max(1, next.parallel))));
  if (next.openAfter !== undefined) setSetting(OPEN_KEY, next.openAfter ? '1' : '0');
  if (next.vystup !== undefined || next.tiskarna !== undefined || next.kopie !== undefined
    || next.oboustranne !== undefined || next.ulozitKopii !== undefined) {
    let v: any = {};
    try { v = JSON.parse(getSetting(TISK_KEY, '') || '{}'); } catch { v = {}; }
    for (const k of ['vystup', 'tiskarna', 'kopie', 'oboustranne', 'ulozitKopii'] as const) {
      if (next[k] !== undefined) v[k] = next[k];
    }
    setSetting(TISK_KEY, JSON.stringify(v));
  }
  return invoiceSetup();
}

/* ---------- adresa faktury ---------- */

/**
 * Dosazení do naučené adresy.
 *
 * Zástupné značky jsou tři, protože administrace používá tři různá čísla a
 * dopředu se neví které: číslo faktury, číslo objednávky a vnitřní ID
 * záznamu. Který z nich je v adrese, se pozná při učení.
 */
export function fillTemplate(template: string, job: InvoiceJob): string | null {
  const id = job.adminId ?? null;
  if (template.includes('{id}') && !id) return null;
  if (template.includes('{invoice}') && !job.invoice) return null;
  return template
    .replace(/\{invoice\}/g, encodeURIComponent(job.invoice))
    .replace(/\{invoiceDigits\}/g, job.invoice.replace(/\D/g, ''))
    .replace(/\{code\}/g, encodeURIComponent(job.code))
    .replace(/\{codeDigits\}/g, job.code.replace(/\D/g, ''))
    .replace(/\{id\}/g, String(id ?? ''));
}

/**
 * Z jedné otevřené faktury udělá vzor.
 *
 * V adrese se najdou všechna delší čísla a zkusí se, jestli některé z nich
 * není číslo faktury, číslo objednávky nebo ID záznamu některé ze známých
 * objednávek. To, které sedne, se nahradí značkou. Hádat podle pozice v
 * adrese by nešlo: `/invoice/default/12345/` a `?invoice_id=12345` vypadají
 * úplně jinak, ale číslo je v obou stejné.
 */
export function templateFrom(url: string, known: InvoiceJob[]):
  { template: string; matched: InvoiceJob | null; kind: string; leftovers: string[] } | null {
  /*
   * Adresa se vykládá **proti jedné objednávce**, ne proti všem najednou.
   *
   * Čísla faktur a čísla objednávek se u Quentina překrývají (objednávka
   * 023728 má fakturu 023722, a 023722 je zároveň číslo jiné objednávky).
   * Když se každé číslo hledalo zvlášť napříč všemi objednávkami, vyšlo
   * z adresy
   *   /orders/edit-order/preview/1185/?template_id=invoice&invoice_number=023722
   * mapování `invoice_number={code}` — číslo faktury se vyložilo jako číslo
   * *cizí* objednávky. Do parametru se pak dosazovalo číslo objednávky
   * a e-shop vytiskl fakturu někoho jiného.
   *
   * Proto se zkouší objednávka po objednávce a vybere se ta, která vysvětlí
   * nejvíc čísel v adrese. U vítěze je pak jasné, co které číslo znamená.
   */
  const best = known
    .map(job => ({ job, ...mapUrl(url, job) }))
    .filter(one => one.hits > 0)
    .sort((a, b) => b.hits - a.hits || a.leftovers.length - b.leftovers.length)[0];

  if (!best) return null;
  return {
    template: best.template,
    matched: best.job,
    kind: best.kinds.join(' + '),
    leftovers: best.leftovers
  };
}

/**
 * Co v adrese znamenají čísla jedné objednávky.
 *
 * Rozhoduje i **název parametru**: `invoice_number=023722` je číslo faktury,
 * i kdyby se náhodou rovnalo číslu objednávky. Bez toho by se u e-shopu,
 * kde obě řady čísel leží blízko sebe, dosadilo špatné číslo a vytiskla by
 * se cizí faktura.
 */
function mapUrl(url: string, job: InvoiceJob):
  { template: string; hits: number; kinds: string[]; leftovers: string[] } {
  let tail = url;
  let head = '';
  try {
    const parsed = new URL(url);
    head = `${parsed.protocol}//${parsed.host}`;
    tail = `${parsed.pathname}${parsed.search}`;
  } catch { /* není-li to adresa, projde se celá */ }

  const invoice = job.invoice.replace(/\D/g, '').replace(/^0+/, '');
  const code = job.code.replace(/\D/g, '').replace(/^0+/, '');
  const id = job.adminId ? String(job.adminId) : '';

  const kinds: string[] = [];
  const leftovers: string[] = [];
  let hits = 0;

  /*
   * Prochází se celý zbytek adresy najednou i s tím, co číslu předchází —
   * z toho se pozná, jestli jde o `invoice_number=` nebo o kus cesty.
   */
  const template = head + tail.replace(/(\w*)(=|\/)(\d{2,})/g, (whole, key: string, sep: string, raw: string) => {
    const bare = raw.replace(/^0+/, '');
    const hint = key.toLowerCase();
    const wants = /invoice|faktur/.test(hint) ? 'invoice'
      : /order|objednav/.test(hint) ? 'code'
        : '';

    let mark = '';
    if (wants === 'invoice' && invoice && bare === invoice) { mark = '{invoice}'; kinds.push('číslo faktury'); }
    else if (wants === 'code' && code && bare === code) { mark = '{code}'; kinds.push('číslo objednávky'); }
    else if (invoice && bare === invoice) { mark = '{invoice}'; kinds.push('číslo faktury'); }
    else if (id && bare === id) { mark = '{id}'; kinds.push('ID záznamu v administraci'); }
    else if (code && bare === code) { mark = '{code}'; kinds.push('číslo objednávky'); }

    if (!mark) {
      if (raw.length >= 3) leftovers.push(raw);
      return whole;
    }
    hits++;
    return `${key}${sep}${mark}`;
  });

  return { template, hits, kinds, leftovers };
}

/** Nahradí jen ten jeden výskyt čísla, ne všechna stejná čísla v adrese. */
function swap(url: string, needle: string, mark: string): string {
  const at = url.indexOf(needle);
  return at < 0 ? url : url.slice(0, at) + mark + url.slice(at + needle.length);
}

/* ---------- objednávky ke stažení ---------- */

/** Řádky z feedu — číslo faktury má jen ta objednávka, u které už byla vystavená. */
export function jobsFor(codes: string[]): InvoiceJob[] {
  if (codes.length === 0) return [];
  const d = getDb();
  const marks = codes.map(() => '?').join(',');
  const rows = d.prepare(
    `SELECT code, market, invoice, created_at, name FROM shop_orders WHERE code IN (${marks}) ORDER BY invoice, code`
  ).all(...codes) as any[];
  /*
   * Jedna objednávka = jedna faktura (Patrik, 27. 12.: „některé faktury
   * (asi SK) vkládá do PDF dvakrát za sebou"). Tabulka objednávek má klíč
   * kód + trh a slovenská objednávka bývá ve feedu CZ i SK — dva řádky,
   * dvě stažení, dvě kopie v PDF. Bere se jeden řádek na kód (ten
   * s fakturou).
   */
  const podleKodu = new Map<string, InvoiceJob>();
  for (const row of rows) {
    const job: InvoiceJob = {
      code: String(row.code ?? ''),
      market: String(row.market ?? 'cz'),
      invoice: String(row.invoice ?? ''),
      name: String(row.name ?? ''),
      adminId: adminOrderId(String(row.code ?? ''))
    };
    const byl = podleKodu.get(job.code);
    if (!byl || (!byl.invoice && job.invoice)) podleKodu.set(job.code, job);
  }
  return [...podleKodu.values()];
}

/** Objednávky za období — podklad pro „stáhni faktury za poslední týden". */
export function jobsSince(days: number): InvoiceJob[] {
  const since = new Date(Date.now() - Math.max(1, days) * 86_400_000).toISOString().slice(0, 10);
  const rows = getDb().prepare(
    "SELECT code FROM shop_orders WHERE created_at >= ? AND invoice <> '' ORDER BY created_at"
  ).all(since) as any[];
  return jobsFor(rows.map(row => String(row.code)));
}

/* ---------- stahování ---------- */

export interface Fetched { status: number; type: string; body: Buffer }

/**
 * Stažení jedné adresy přihlášeným sezením.
 *
 * Sezení je to samé, ve kterém je otevřená administrace, takže se posílají
 * její přihlašovací cookies. `session.fetch` navíc jde přes síťovou vrstvu
 * prohlížeče — Node má jinou TLS stopu a ochrana proti robotům na ni umí
 * odpovědět 403, což tenhle projekt už jednou stálo půl dne.
 */
let fetcher: ((url: string) => Promise<Fetched>) | null = null;

async function grab(url: string): Promise<Fetched> {
  if (fetcher) return fetcher(url);
  if (telefon) return telefon.stahni(url);
  const ses = session.fromPartition(PARTITION);
  const res = await ses.fetch(url, { redirect: 'follow' });
  const body = Buffer.from(await res.arrayBuffer());
  return { status: res.status, type: String(res.headers.get('content-type') ?? ''), body };
}

/* ---------- stažení „jako kliknutí" (skryté okno administrace) ---------- */

/**
 * Patrik (27. 12.): „Faktury se nestáhly: odpověď není PDF (text/html,
 * 32 B: <div class="window-popup"></div>)".
 *
 * Administrace pozná, jak se na adresu přišlo. Při učení člověk fakturu
 * otevřel kliknutím — prohlížeč poslal navigaci (`Sec-Fetch-Mode:
 * navigate`, `Sec-Fetch-Dest: document`, Referer z administrace) a přišel
 * PDF. `session.fetch` z aplikace ale jde jako `no-cors` / `empty` bez
 * Refereru, a na takový dotaz administrace vrátí jen prázdnou skořápku
 * vyskakovacího okna. Stejná adresa, jiná odpověď.
 *
 * Proto se faktura v takovém případě stáhne ve skrytém okně téhož
 * přihlášeného sezení: okno stojí na administraci a na fakturu přejde
 * jako po kliknutí. Odpověď se přečte přes protokol DevTools (Fetch) —
 * celé tělo, ať je to PDF, přihlašovací stránka nebo cokoli jiného —
 * a navigace se pak zruší, takže se nic nevykresluje ani neukládá.
 * Když to jednou pomůže, jde se tudy rovnou (nastavení `invoiceGrab`).
 */
const GRAB_KEY = 'invoiceGrab';
let oknoGrab: ((url: string) => Promise<Fetched>) | null = null;

interface OknoFaktur { win: BrowserWindow; volne: boolean; pripraveno: Promise<void> }
const oknaFaktur: OknoFaktur[] = [];
const cekaNaOkno: ((o: OknoFaktur) => void)[] = [];
let zavritOkna: ReturnType<typeof setTimeout> | null = null;

function noveOknoFaktur(): OknoFaktur {
  const win = new BrowserWindow({
    show: false, width: 1000, height: 760,
    webPreferences: { partition: PARTITION, sandbox: true }
  });
  const o: OknoFaktur = { win, volne: false, pripraveno: Promise.resolve() };
  /* Stránka administrace, ze které se na fakturu „klikne" (Referer, same-origin) */
  o.pripraveno = win.loadURL(adminHome()).then(() => undefined, () => undefined);
  win.on('closed', () => {
    const i = oknaFaktur.indexOf(o);
    if (i >= 0) oknaFaktur.splice(i, 1);
  });
  return o;
}

async function pujcOkno(): Promise<OknoFaktur> {
  if (zavritOkna) { clearTimeout(zavritOkna); zavritOkna = null; }
  const volne = oknaFaktur.find(o => o.volne && !o.win.isDestroyed());
  if (volne) { volne.volne = false; return volne; }
  if (oknaFaktur.length < Math.min(3, invoiceSetup().parallel)) {
    const o = noveOknoFaktur();
    oknaFaktur.push(o);
    return o;
  }
  return await new Promise(resolve => cekaNaOkno.push(resolve));
}

function vratOkno(o: OknoFaktur): void {
  if (o.win.isDestroyed()) return;
  const dalsi = cekaNaOkno.shift();
  if (dalsi) { dalsi(o); return; }
  o.volne = true;
  if (zavritOkna) clearTimeout(zavritOkna);
  /* Po minutě bez faktury se okna zavřou */
  zavritOkna = setTimeout(() => {
    for (const one of [...oknaFaktur]) if (one.volne && !one.win.isDestroyed()) one.win.destroy();
    zavritOkna = null;
  }, 60_000);
}

async function grabOknem(url: string): Promise<Fetched> {
  if (oknoGrab) return oknoGrab(url);
  let o: OknoFaktur | null = null;
  try {
    o = await pujcOkno();
    await o.pripraveno;
    return await precistNavigaci(o.win, url);
  } catch (error) {
    return { status: 0, type: '', body: Buffer.from(`okno administrace: ${String((error as Error).message)}`) };
  } finally {
    if (o) vratOkno(o);
  }
}

/** Přejde v okně na adresu jako po kliknutí a vrátí odpověď (bez vykreslení) */
async function precistNavigaci(win: BrowserWindow, url: string): Promise<Fetched> {
  const dbg = win.webContents.debugger;
  if (!dbg.isAttached()) dbg.attach('1.3');
  await dbg.sendCommand('Fetch.enable', { patterns: [{ urlPattern: '*', resourceType: 'Document', requestStage: 'Response' }] });
  try {
    return await new Promise<Fetched>((resolve) => {
      let hotovo = false;
      const konec = (f: Fetched) => {
        if (hotovo) return;
        hotovo = true;
        clearTimeout(casovac);
        dbg.removeListener('message', zprava);
        resolve(f);
      };
      const casovac = setTimeout(() => konec({ status: 0, type: '', body: Buffer.from('administrace fakturu do 30 s nevydala') }), 30_000);
      const zprava = async (_e: unknown, metoda: string, p: any) => {
        if (metoda !== 'Fetch.requestPaused') return;
        const status = Number(p.responseStatusCode ?? 0);
        /* Přesměrování nechat proběhnout — rozhoduje až konečná odpověď */
        if (status >= 300 && status < 400) {
          await dbg.sendCommand('Fetch.continueRequest', { requestId: p.requestId }).catch(() => {});
          return;
        }
        const typ = String((p.responseHeaders ?? []).find((h: any) => String(h.name).toLowerCase() === 'content-type')?.value ?? '');
        let body = Buffer.alloc(0);
        try {
          const t = await dbg.sendCommand('Fetch.getResponseBody', { requestId: p.requestId });
          body = Buffer.from(t.body ?? '', t.base64Encoded ? 'base64' : 'utf8');
        } catch { /* bez těla — rozhodne whyNot podle stavu */ }
        /* Navigace se zruší: okno zůstane na administraci pro další fakturu */
        await dbg.sendCommand('Fetch.failRequest', { requestId: p.requestId, errorReason: 'Aborted' }).catch(() => {});
        konec({ status, type: typ, body });
      };
      dbg.on('message', zprava);
      win.webContents.executeJavaScript(`location.href = ${JSON.stringify(url)}`).catch(() => {
        void win.webContents.loadURL(url, { httpReferrer: adminHome() }).catch(() => {});
      });
    });
  } finally {
    await dbg.sendCommand('Fetch.disable').catch(() => {});
  }
}

/**
 * Prázdná skořápka místo stránky: pár set bajtů HTML bez `<html>`/`<body>`
 * (`<div class="window-popup"></div>`) — odpověď pro dotaz, který
 * administrace nebrala jako otevření stránky.
 */
function jeSkorapka(one: Fetched): boolean {
  if (isPdf(one) || one.status >= 400 || one.status === 0) return false;
  if (one.body.length > 4096 || !/html|text|^$/.test(one.type)) return false;
  const text = one.body.toString('utf8');
  return !/<html|<body|<input[^>]+type=["']?password/i.test(text);
}

/**
 * Stažení faktury (nebo detailu objednávky): nejdřív obyčejně, a když
 * administrace pošle jen skořápku, jako kliknutí ve skrytém okně.
 */
async function ziskej(url: string): Promise<Fetched> {
  if (telefon) return grab(url);
  if (getSetting(GRAB_KEY, '') === 'okno') return grabOknem(url);
  const prvni = await grab(url);
  if (!jeSkorapka(prvni)) return prvni;
  note(`   obyčejný dotaz vrátil jen skořápku (${prvni.body.length} B) — zkouším jako kliknutí v okně administrace`);
  const druhy = await grabOknem(url);
  note(`   okno → ${druhy.status} ${druhy.type} ${druhy.body.length} B`);
  if (isPdf(druhy) || (!jeSkorapka(druhy) && druhy.status > 0 && druhy.status < 400)) {
    /* Pomohlo to: příště rovnou oknem (do dalšího učení adresy) */
    if (isPdf(druhy)) setSetting(GRAB_KEY, 'okno');
    return druhy;
  }
  return druhy.status ? druhy : prvni;
}

/** PDF se pozná podle prvních čtyř bajtů, ne podle hlavičky — ta umí lhát. */
function isPdf(one: Fetched): boolean {
  return one.body.length > 4 && one.body.subarray(0, 4).toString('latin1') === '%PDF';
}

/** Proč to nebyl PDF — přihlášení a chyba serveru se řeší úplně jinak. */
function whyNot(one: Fetched): string {
  const head = one.body.subarray(0, 400).toString('utf8').toLowerCase();
  if (one.status === 401 || one.status === 403) return 'administrace odmítla přístup (nepřihlášeno)';
  if (/<input[^>]+type=["']?password|přihlá|prihla|login/.test(head)) return 'místo faktury přišla přihlašovací stránka';
  if (one.status >= 500) return `administrace vrátila chybu ${one.status}`;
  if (one.status === 404) return 'na téhle adrese faktura není (404)';
  if (one.status >= 400) return `HTTP ${one.status}`;
  /*
   * Patrik (26. 12.): „Faktury se nestáhly: odpověď není PDF (text/html,
   * 32 B)". Pár bajtů HTML místo faktury je přesměrování skriptem — po
   * vypršení přihlášení administrace nepošle přihlašovací stránku, ale jen
   * `<script>…location…</script>` (nebo prázdnou stránku). Je to tedy
   * nepřihlášení: otevře se přihlášení a pak se to zkusí znovu.
   */
  const ukazka = one.body.subarray(0, 160).toString('utf8').replace(/\s+/g, ' ').trim();
  if (/window-popup/i.test(ukazka) && one.body.length < 4096) {
    return 'administrace místo faktury poslala jen prázdné vyskakovací okno (window-popup) — adresa faktury se nejspíš změnila';
  }
  if (one.body.length < 2048 && /html|text|^$/.test(one.type)
    && (!ukazka || /location|window\.|<script|http-equiv=["']?refresh|redirect/i.test(ukazka))) {
    return `nepřihlášeno — místo faktury přišlo přesměrování${ukazka ? ` („${ukazka.slice(0, 80)}")` : ' (prázdná stránka)'}`;
  }
  return `odpověď není PDF (${one.type || 'bez typu'}, ${one.body.length} B${ukazka && one.body.length < 2048 ? `: „${ukazka.slice(0, 80)}"` : ''})`;
}

/**
 * Paralelní fronta.
 *
 * Faktur bývá i sto a jedna po druhé je několik minut čekání. Paralelně jich
 * běží jen pár — administrace je cizí server a zahltit ho znamená dostat 429
 * nebo se rovnou odhlásit. Čtyři najednou je kompromis, který se dá v
 * nastavení posunout.
 */
async function pool<T, R>(items: T[], limit: number, work: (item: T, index: number) => Promise<R>): Promise<R[]> {
  const out: R[] = new Array(items.length);
  let next = 0;
  const runners = Array.from({ length: Math.min(limit, items.length) }, async () => {
    for (;;) {
      const index = next++;
      if (index >= items.length) return;
      out[index] = await work(items[index], index);
    }
  });
  await Promise.all(runners);
  return out;
}

/**
 * Sloučení do jednoho souboru k tisku.
 *
 * Sto samostatných PDF znamená sto otevření a sto tisků. Jeden soubor se
 * vytiskne jednou. Stránky se kopírují tak, jak jsou — včetně rozměru —
 * takže výsledek vypadá stejně jako jednotlivé faktury.
 */
export async function mergePdfs(parts: { name: string; body: Buffer }[]):
  Promise<{ pdf: Buffer; pages: number; bad: { name: string; reason: string }[] }> {
  const merged = await PDFDocument.create();
  merged.setTitle('Faktury Quentino');
  const bad: { name: string; reason: string }[] = [];
  for (const part of parts) {
    try {
      // Některé faktury mají v sobě podpisové pole; `ignoreEncryption` jen
      // říká, ať se kvůli němu nezastaví celá dávka.
      const one = await PDFDocument.load(part.body, { ignoreEncryption: true });
      const pages = await merged.copyPages(one, one.getPageIndices());
      for (const page of pages) merged.addPage(page);
    } catch (error) {
      bad.push({ name: part.name, reason: (error as Error).message });
    }
  }
  const bytes = await merged.save();
  return { pdf: Buffer.from(bytes), pages: merged.getPageCount(), bad };
}

/**
 * Hlavní cesta: z čísel objednávek jeden PDF k tisku.
 *
 * Kroky jdou schválně v tomhle pořadí: nejdřív se ověří jedna faktura, a až
 * když projde, spustí se zbytek. Když je člověk odhlášený, pozná se to na
 * první, ne po sto marných pokusech.
 */
/**
 * Faktury na tiskárnu: A4, přizpůsobit stránce, kopie, oboustranně.
 * Mac a Linux tisknou tiše přes CUPS (`lp`); Windows tichý tisk PDF bez
 * cizího programu neumí — PDF se otevře k tisku.
 */
export async function tiskniPdf(pdf: Buffer, nazev: string, t = tiskFaktur()): Promise<{ vytisknuto: boolean; poznamka: string }> {
  if (telefon) {
    const ano = await telefon.tiskniPdf(pdf, { tiskarna: t.tiskarna, kopie: t.kopie, oboustranne: t.oboustranne, nazev });
    return { vytisknuto: ano, poznamka: ano ? '' : 'Tisk zrušen.' };
  }
  const tmp = path.join(app.getPath('temp'), `${nazev}-${Date.now()}.pdf`);
  fs.writeFileSync(tmp, pdf);
  if (process.platform === 'win32') {
    await shell.openPath(tmp);
    return { vytisknuto: false, poznamka: 'Na Windows se PDF otevře — vytiskni ho z prohlížeče PDF.' };
  }
  try {
    await spustTisk(['-d', t.tiskarna, '-n', String(t.kopie), '-o', 'media=A4', '-o', 'fit-to-page',
      '-o', `sides=${t.oboustranne ? 'two-sided-long-edge' : 'one-sided'}`, '-t', nazev, tmp]);
    return { vytisknuto: true, poznamka: '' };
  } finally {
    setTimeout(() => fs.rm(tmp, () => {}), 120_000);
  }
}

let spustTisk = lp;
function lp(args: string[]): Promise<void> {
  return new Promise((resolve, reject) => {
    execFile('lp', args, (err, _out, stderr) => {
      if (err) reject(new Error(`Tiskárna faktur: ${String(stderr || err.message).trim()}`));
      else resolve();
    });
  });
}

/** Zkušební stránka na tiskárnu faktur — ověří tiskárnu, okraje a oboustranný tisk */
export async function zkusebniFaktura(): Promise<{ vytisknuto: boolean; poznamka: string }> {
  const t = tiskFaktur();
  if (!t.tiskarna && !telefon) throw new Error('Není vybraná tiskárna faktur.');
  const { StandardFonts, rgb } = await import('pdf-lib');
  const doc = await PDFDocument.create();
  const font = await doc.embedFont(StandardFonts.Helvetica);
  for (let i = 1; i <= (t.oboustranne ? 2 : 1); i++) {
    const page = doc.addPage([595.28, 841.89]);
    page.drawRectangle({ x: 28, y: 28, width: 539.28, height: 785.89, borderColor: rgb(0.3, 0.3, 0.3), borderWidth: 1 });
    page.drawText(`Quentino App - zkusebni stranka faktur (${i}/${t.oboustranne ? 2 : 1})`, { x: 56, y: 780, size: 16, font });
    page.drawText(`Tiskarna: ${t.tiskarna.replace(/[^\x20-\x7e]/g, '?')}`, { x: 56, y: 752, size: 11, font });
    page.drawText(`Kopie: ${t.kopie} - oboustranne: ${t.oboustranne ? 'ano' : 'ne'}`, { x: 56, y: 734, size: 11, font });
    page.drawText('Ramecek je 1 cm od okraje papiru - musi byt videt cely.', { x: 56, y: 700, size: 11, font });
  }
  return tiskniPdf(Buffer.from(await doc.save()), 'quentino-zkusebni-faktura', { ...t, kopie: 1 });
}

export async function downloadInvoices(codes: string[], volby: { vystup?: 'pdf' | 'tiskarna' } = {}): Promise<InvoiceRun> {
  lastDetail = [];
  // O tisk si člověk řekl — i to, co se na pozadí nepovedlo, se zkusí znovu
  skipUntilRestart.clear();
  const setup = invoiceSetup();
  const jobs = jobsFor(codes).filter(job => job.invoice || job.adminId);
  const empty: InvoiceRun = { file: null, ok: 0, pages: 0, failed: [], needsLogin: false, needsTemplate: false };

  if (jobs.length === 0) throw new Error('K vybraným objednávkám není ve feedu žádná faktura.');
  if (!setup.template) return { ...empty, needsTemplate: true };

  /*
   * Adresa se shání až tady, protože v režimu „přes detail" je to dotaz do
   * administrace. Z meziskladu se bere přednostně, takže u stažených faktur
   * se detail neotvírá vůbec.
   */
  const failed: InvoiceOutcome[] = [];
  const ready: { job: InvoiceJob; url: string }[] = [];
  const cached: { job: InvoiceJob; body: Buffer }[] = [];

  for (const job of jobs) {
    const have = fromCache(job);
    if (have) { cached.push({ job, body: have }); continue; }
    const found = await urlFor(job, setup);
    if (found.url) ready.push({ job, url: found.url });
    else if (found.reason === 'nepřihlášeno') return { ...empty, failed, needsLogin: true };
    else failed.push({ code: job.code, invoice: job.invoice, ok: false, pages: 0, reason: found.reason });
  }
  if (ready.length === 0 && cached.length === 0) return { ...empty, failed };

  /*
   * Nejdřív mezisklad. Faktury se stahují na pozadí už při procházení
   * objednávek, takže při tisku jich většina bývá po ruce a čeká se jen na
   * ty zbylé — což je celý smysl toho stahování dopředu.
   */
  const parts: { name: string; body: Buffer; code: string }[] = cached
    .map(one => ({ name: one.job.invoice || one.job.code, body: one.body, code: one.job.code }));
  const todo = ready;
  note(`z meziskladu ${parts.length}, stáhnout ${todo.length}`);

  if (todo.length > 0) {
    // Zkouška na první chybějící faktuře: přihlášení se řeší jednou, ne stokrát
    const first = await ziskej(todo[0].url).catch(error => ({ status: 0, type: '', body: Buffer.from(String((error as Error).message)) }));
    note(`1. ${todo[0].url} → ${first.status} ${first.type} ${first.body.length} B`);
    if (!isPdf(first)) {
      const reason = whyNot(first);
      note(`   ${reason}`);
      const login = /nepřihlášeno|přihlašovací/.test(reason);
      /*
       * Ani jako kliknutí v okně nepřišla faktura, jen skořápka okna: adresa
       * vede na okno administrace, ne na PDF. Naučit znovu.
       */
      if (/window-popup/.test(reason)) {
        failed.push({ code: todo[0].job.code, invoice: todo[0].job.invoice, ok: false, pages: 0,
          reason: 'administrace na naučené adrese posílá jen prázdné okno, ne fakturu — adresa se změnila, je potřeba ji naučit znovu' });
        return { ...empty, failed, needsTemplate: true };
      }
      /*
       * Přesměrování i těsně po přihlášení = nejde o přihlášení, ale o adresu:
       * administrace ji změnila. Místo dalšího okna s přihlášením se adresa
       * faktury naučí znovu (jinak by se přihlašovalo dokola).
       */
      if (login && /přesměrování/.test(reason) && Date.now() - posledniPrihlaseni < 15 * 60_000) {
        failed.push({ code: todo[0].job.code, invoice: todo[0].job.invoice, ok: false, pages: 0,
          reason: 'ani po přihlášení nepřišla faktura, jen přesměrování — adresa faktury se nejspíš změnila, je potřeba ji naučit znovu' });
        return { ...empty, failed, needsTemplate: true };
      }
      if (login) return { ...empty, failed, needsLogin: true };
      failed.push({ code: todo[0].job.code, invoice: todo[0].job.invoice, ok: false, pages: 0, reason });
    } else {
      parts.push({ name: todo[0].job.invoice || todo[0].job.code, body: first.body, code: todo[0].job.code });
      toCache(todo[0].job, first.body);
    }

    let done = 1;
    emit('invoices:progress', { done, total: todo.length, code: todo[0].job.code });

    const got = await pool(todo.slice(1), setup.parallel, async one => {
      let out: Fetched;
      try {
        out = await ziskej(one.url);
      } catch (error) {
        out = { status: 0, type: '', body: Buffer.from(String((error as Error).message)) };
      }
      done++;
      emit('invoices:progress', { done, total: todo.length, code: one.job.code });
      return { one, out };
    });

    for (const { one, out } of got) {
      if (isPdf(out)) {
        parts.push({ name: one.job.invoice || one.job.code, body: out.body, code: one.job.code });
        toCache(one.job, out.body);
      } else {
        const reason = whyNot(out);
        note(`× ${one.url} → ${out.status} ${out.type} · ${reason}`);
        failed.push({ code: one.job.code, invoice: one.job.invoice, ok: false, pages: 0, reason });
      }
    }
  }

  if (parts.length === 0) return { ...empty, failed };

  /* Pojistka: tatáž faktura (číslo) jen jednou, i kdyby přišla dvakrát */
  for (let i = parts.length - 1; i >= 0; i--) {
    if (parts.findIndex(p => p.name === parts[i].name) !== i) parts.splice(i, 1);
  }

  // Pořadí podle čísla faktury: v šanonu i na tiskárně jdou za sebou
  parts.sort((a, b) => a.name.localeCompare(b.name, 'cs', { numeric: true }));

  const merged = await mergePdfs(parts);
  for (const one of merged.bad) {
    failed.push({ code: one.name, invoice: one.name, ok: false, pages: 0, reason: `soubor se nedal otevřít: ${one.reason}` });
  }
  note(`sloučeno ${parts.length - merged.bad.length} faktur, ${merged.pages} stran`);

  const stamp = new Date().toISOString().slice(0, 10);
  const ok = parts.length - merged.bad.length;
  const okKody = parts.filter(p => !merged.bad.some(b => b.name === p.name)).map(p => p.code);

  /* Rovnou na tiskárnu faktur (bez dialogu); kopie PDF do Stažených, je-li zapnutá */
  const vystup = volby.vystup ?? setup.vystup;
  if (vystup === 'tiskarna' && (setup.tiskarna || telefon)) {
    let file: string | null = null;
    if (setup.ulozitKopii && !telefon) {
      const cas = new Date().toTimeString().slice(0, 5).replace(':', '');
      file = path.join(app.getPath('downloads'), `faktury-${stamp}-${cas}.pdf`);
      fs.writeFileSync(file, merged.pdf);
    }
    const t = await tiskniPdf(merged.pdf, `faktury-${stamp}`, setup);
    // Zrušený dialog na telefonu: nic se nevytisklo ani neuložilo
    if (telefon && !t.vytisknuto) return { ...empty, ok, pages: merged.pages, failed, poznamka: t.poznamka };
    zapisFaktury(okKody, t.vytisknuto ? 'tisk' : 'pdf', t.vytisknuto ? (telefon ? 'iPhone' : setup.tiskarna) : (file ?? 'otevřeno k tisku'));
    return {
      file, ok, pages: merged.pages, failed, needsLogin: false, needsTemplate: false,
      vytisknuto: t.vytisknuto, tiskarna: telefon ? '' : setup.tiskarna, poznamka: t.poznamka
    };
  }

  if (telefon) {
    const ano = await telefon.sdilej(merged.pdf, `faktury-${stamp}`);
    if (ano) zapisFaktury(okKody, 'pdf', 'telefon');
    return { ...empty, ok, pages: merged.pages, failed, poznamka: ano ? `Faktury v PDF: ${ok}, stran ${merged.pages}.` : 'Uložení zrušeno.' };
  }

  const res = await dialog.showSaveDialog(callerWindow()!, {
    defaultPath: path.join(app.getPath('downloads'), `faktury-${stamp}.pdf`),
    filters: [{ name: 'PDF', extensions: ['pdf'] }]
  });
  if (res.canceled || !res.filePath) return { ...empty, failed };
  fs.writeFileSync(res.filePath, merged.pdf);
  zapisFaktury(okKody, 'pdf', res.filePath);
  if (setup.openAfter) void shell.openPath(res.filePath);

  return {
    file: res.filePath,
    ok,
    pages: merged.pages,
    failed,
    needsLogin: false,
    needsTemplate: false
  };
}

/**
 * Číslo v adrese, které k téhle objednávce nepatří.
 *
 * Dívá se jen na cestu a parametry, ne na doménu — v `s19.upgates.com` je
 * číslo taky a nic neznamená. Krátká čísla se přeskakují (verze API, port);
 * jde o čísla dokladů, a ta mají aspoň tři místa.
 */
export function strangeNumber(url: string, job: InvoiceJob): string {
  let tail = url;
  try {
    const parsed = new URL(url);
    tail = `${parsed.pathname}${parsed.search}`;
  } catch { /* není-li to adresa, projde se celá */ }

  const mine = new Set([
    job.invoice, job.invoice.replace(/^0+/, ''),
    job.code, job.code.replace(/^0+/, ''),
    job.adminId ? String(job.adminId) : ''
  ].filter(Boolean));

  for (const raw of tail.match(/\d{3,}/g) ?? []) {
    if (!mine.has(raw) && !mine.has(raw.replace(/^0+/, ''))) return raw;
  }
  return '';
}

/**
 * Odkaz na fakturu v detailu objednávky.
 *
 * Používá se, když adresa faktury nese vnitřní číslo faktury, které se
 * dopočítat nedá (`?invoice_id=1446`). Detail objednávky ten odkaz obsahuje
 * — a je to odkaz **na tuhle** fakturu, takže se nemůže splést s cizí.
 *
 * Hledá se `view-invoice` nebo `invoice_id`; teprve když ani jedno na
 * stránce není, zkusí se cokoli, co vypadá jako faktura. Pořadí je od
 * nejjistějšího k nejmlhavějšímu, protože splést odkaz znamená stáhnout
 * cizí doklad.
 */
export function invoiceHref(html: string, base: string): string {
  const hrefs = [...html.matchAll(/href\s*=\s*["']([^"']+)["']/gi)].map(one => one[1]);
  const pick = hrefs.find(one => /view-invoice|invoice_id/i.test(one))
    ?? hrefs.find(one => /faktur|invoice/i.test(one) && /pdf|print|tisk|view/i.test(one));
  if (!pick) return '';
  const clean = pick.replace(/&amp;/g, '&');
  try {
    return new URL(clean, base).toString();
  } catch {
    return '';
  }
}

/**
 * Adresa faktury pro jednu objednávku.
 *
 * Buď se dosadí do naučeného vzoru, nebo — když vzor nese cizí číslo — se
 * otevře detail objednávky a odkaz se přečte z něj. Ta druhá cesta stojí
 * jeden dotaz navíc, zato nemůže sáhnout na cizí fakturu.
 */
async function urlFor(job: InvoiceJob, setup: InvoiceSetup): Promise<{ url: string; reason: string }> {
  if (setup.mode !== 'detail') {
    const url = fillTemplate(setup.template, job);
    if (!url) return { url: '', reason: 'chybí číslo, které naučená adresa potřebuje' };
    /*
     * Pojistka proti stažení cizí faktury.
     *
     * Když v adrese zůstane číslo, které k téhle objednávce nepatří —
     * typicky `?invoice_id=1446` z faktury, na které se vzor učil —,
     * přišla by ke všem objednávkám tatáž faktura. Přesně to se stalo:
     * u objednávky 023853 se stáhla faktura 023855. Radši nic než cizí
     * doklad.
     */
    const foreign = strangeNumber(url, job);
    if (foreign) {
      return {
        url: '',
        reason: `naučená adresa nese cizí číslo (${foreign}) — nauč ji znovu, `
          + 'aplikace pak fakturu najde v detailu objednávky'
      };
    }
    return { url, reason: '' };
  }

  const detail = setup.detailUrl ? fillTemplate(setup.detailUrl, job) : '';
  if (!detail) return { url: '', reason: 'není naučená adresa detailu objednávky' };

  let page: Fetched;
  try {
    page = await ziskej(detail);
  } catch (error) {
    return { url: '', reason: `detail objednávky se nenačetl: ${String((error as Error).message)}` };
  }
  const html = page.body.toString('utf8');
  if (/<input[^>]+type=["']?password/i.test(html)) return { url: '', reason: 'nepřihlášeno' };

  const href = invoiceHref(html, detail);
  note(`detail ${detail} → ${href || 'bez odkazu na fakturu'}`);
  return href
    ? { url: href, reason: '' }
    : { url: '', reason: 'v detailu objednávky není odkaz na fakturu (možná není vystavená)' };
}

/* ---------- zásoba stažených faktur ---------- */

/**
 * Faktury stažené dopředu.
 *
 * Tisk faktur přijde ve chvíli, kdy člověk stojí u tiskárny a chce balit —
 * a tam je čekání na sto stažení nejhorší. Proto se faktury stahují na
 * pozadí už při procházení objednávek: jedna po druhé, pomalu, a když je
 * potřeba tisknout, je většina z nich na disku.
 *
 * Uloženo je to v datech aplikace, ne v Downloads: je to mezisklad, ne
 * výsledek. Starší než měsíc se maže — faktura z loňska se tiskne jednou
 * a držet ji tu není proč.
 */
function cacheDir(): string {
  const dir = path.join(app.getPath('userData'), 'faktury');
  fs.mkdirSync(dir, { recursive: true });
  return dir;
}

/* ---------- co se s fakturou stalo (ikonky u objednávek v Balení) ---------- */

let fakturyObj = false;
function schemaFaktur(): void {
  if (fakturyObj) return;
  getDb().exec(`CREATE TABLE IF NOT EXISTS faktury_obj (
    code TEXT PRIMARY KEY,
    vytisknuto TEXT NOT NULL DEFAULT '',
    tiskarna TEXT NOT NULL DEFAULT '',
    ulozeno TEXT NOT NULL DEFAULT '',
    soubor TEXT NOT NULL DEFAULT ''
  )`);
  fakturyObj = true;
}

/** Zapamatovat, že faktury šly na tiskárnu, nebo do PDF */
function zapisFaktury(kody: string[], jak: 'tisk' | 'pdf', kam: string): void {
  try {
    schemaFaktur();
    const ted = new Date().toISOString();
    const st = jak === 'tisk'
      ? getDb().prepare(`INSERT INTO faktury_obj (code, vytisknuto, tiskarna) VALUES (?, ?, ?)
          ON CONFLICT(code) DO UPDATE SET vytisknuto = excluded.vytisknuto, tiskarna = excluded.tiskarna`)
      : getDb().prepare(`INSERT INTO faktury_obj (code, ulozeno, soubor) VALUES (?, ?, ?)
          ON CONFLICT(code) DO UPDATE SET ulozeno = excluded.ulozeno, soubor = excluded.soubor`);
    for (const k of kody) st.run(k, ted, kam);
  } catch { /* stav je doplněk, tisk kvůli němu nesmí spadnout */ }
}

/**
 * Stav faktury u objednávek: není vystavená / nestažená / stažená /
 * uložená do PDF / vytištěná. Vytištěná = šla z aplikace rovnou na
 * tiskárnu; co se tiskne z uloženého PDF, aplikace nevidí.
 */
export function stavFaktur(codes: string[]): Record<string, { cislo: string; stav: 'zadna' | 'nestazena' | 'stazena' | 'pdf' | 'vytistena'; kdy: string; kde: string }> {
  const out: Record<string, { cislo: string; stav: 'zadna' | 'nestazena' | 'stazena' | 'pdf' | 'vytistena'; kdy: string; kde: string }> = {};
  if (!codes.length) return out;
  schemaFaktur();
  const zaznam = new Map<string, any>();
  for (let i = 0; i < codes.length; i += 400) {
    const kus = codes.slice(i, i + 400);
    for (const r of getDb().prepare(`SELECT * FROM faktury_obj WHERE code IN (${kus.map(() => '?').join(',')})`).all(...kus) as any[]) zaznam.set(String(r.code), r);
  }
  for (const job of jobsFor(codes)) {
    if (out[job.code]?.cislo) continue;
    const z = zaznam.get(job.code);
    if (!job.invoice) { out[job.code] = { cislo: '', stav: 'zadna', kdy: '', kde: '' }; continue; }
    if (z?.vytisknuto && (!z.ulozeno || z.vytisknuto >= z.ulozeno)) {
      out[job.code] = { cislo: job.invoice, stav: 'vytistena', kdy: String(z.vytisknuto), kde: String(z.tiskarna) };
    } else if (z?.ulozeno) {
      out[job.code] = { cislo: job.invoice, stav: 'pdf', kdy: String(z.ulozeno), kde: String(z.soubor) };
    } else {
      out[job.code] = { cislo: job.invoice, stav: fs.existsSync(cacheFile(job)) ? 'stazena' : 'nestazena', kdy: '', kde: '' };
    }
  }
  return out;
}

/** Název souboru z čísla faktury — bez lomítek a diakritiky, ať projde všude. */
function cacheFile(job: InvoiceJob): string {
  const name = (job.invoice || job.code).replace(/[^\w-]/g, '_');
  return path.join(cacheDir(), `${name}.pdf`);
}

function fromCache(job: InvoiceJob): Buffer | null {
  try {
    const file = cacheFile(job);
    if (!fs.existsSync(file)) return telefon?.zeSdilene('faktury', path.basename(file, '.pdf')) ?? null;
    const body = fs.readFileSync(file);
    // Poškozený soubor v meziskladu by tiše zkazil celý tisk
    return body.length > 4 && body.subarray(0, 4).toString('latin1') === '%PDF' ? body : null;
  } catch {
    return null;
  }
}

function toCache(job: InvoiceJob, body: Buffer): void {
  try { fs.writeFileSync(cacheFile(job), body); } catch { /* mezisklad je doplněk */ }
}

/** Úklid: co je starší než měsíc, se už tisknout nebude. */
function sweepCache(): void {
  try {
    const dir = cacheDir();
    const old = Date.now() - 30 * 86_400_000;
    for (const name of fs.readdirSync(dir)) {
      const file = path.join(dir, name);
      if (fs.statSync(file).mtimeMs < old) fs.rmSync(file, { force: true });
    }
  } catch { /* úklid nesmí nic zastavit */ }
}

let prefetching = false;
/**
 * Faktury, které v tomhle běhu aplikace nešly stáhnout.
 *
 * Bez tohohle seznamu by se objednávka bez faktury zkoušela znovu při
 * každém načtení seznamu — a to je dotaz do cizí administrace zadarmo.
 * Při tisku se zkouší znovu: tam si o to člověk řekl.
 */
const skipUntilRestart = new Set<string>();

/**
 * Stažení dopředu, na pozadí.
 *
 * Tři pravidla, každé kvůli tomu, že se sahá do cizí administrace:
 *
 *  - **jen to, co chybí** — stažené faktury se znovu netahají,
 *  - **po jedné** — na pozadí není kam spěchat a zahltit administraci při
 *    běžné práci by bylo horší než pomalý tisk,
 *  - **odhlášení to zastaví, chybějící faktura ne** — když administrace
 *    chce přihlásit, je dalších sto dotazů zbytečných; ale objednávka, ke
 *    které faktura vystavená není, je běžná věc a zbytek dávky kvůli ní
 *    stát nemá.
 */
export async function prefetchInvoices(codes: string[]): Promise<{ ready: number; fetched: number; stopped: string | null }> {
  const setup = invoiceSetup();
  if (!setup.template || prefetching) return { ready: 0, fetched: 0, stopped: null };

  const jobs = jobsFor(codes).filter(job => job.invoice || job.adminId);
  const missing = jobs.filter(job => !fromCache(job) && !skipUntilRestart.has(job.code));
  const ready = jobs.filter(job => !!fromCache(job)).length;
  if (missing.length === 0) return { ready, fetched: 0, stopped: null };

  prefetching = true;
  let fetched = 0;
  let stopped: string | null = null;
  try {
    sweepCache();
    for (const job of missing) {
      const found = await urlFor(job, setup);
      if (found.reason === 'nepřihlášeno') { stopped = found.reason; break; }
      const url = found.url;
      if (!url) { skipUntilRestart.add(job.code); continue; }
      let out: Fetched;
      try {
        out = await ziskej(url);
      } catch (error) {
        stopped = String((error as Error).message);
        break;
      }
      if (!isPdf(out)) {
        const reason = whyNot(out);
        // Odhlášení platí pro všechny; chybějící faktura jen pro tuhle jednu
        if (/nepřihlášeno|přihlašovací|window-popup/.test(reason)) { stopped = reason; break; }
        skipUntilRestart.add(job.code);
        note(`× ${url} → ${reason}`);
        continue;
      }
      toCache(job, out.body);
      fetched++;
      emit('invoices:ready', { ready: ready + fetched, total: jobs.length });
      // Malá pauza mezi dotazy: na pozadí se nespěchá a administrace to pozná
      await new Promise(resolve => setTimeout(resolve, 250));
    }
  } finally {
    prefetching = false;
  }
  if (stopped) note(`stahování dopředu zastaveno: ${stopped}`);
  return { ready: ready + fetched, fetched, stopped };
}

/**
 * Vyhodí stažené faktury a stáhne je příště znovu.
 *
 * Potřeba to je pokaždé, když se opraví adresa: v meziskladu leží soubory
 * stažené tou starou, špatnou — a protože se z něj bere přednostně, tiskly
 * by se dál. Bez čísel vyhodí všechno, s čísly jen ty vybrané.
 */
export function forgetInvoices(codes: string[] = []): { removed: number } {
  let removed = 0;
  try {
    if (codes.length === 0) {
      const dir = cacheDir();
      for (const name of fs.readdirSync(dir)) {
        if (!name.endsWith('.pdf')) continue;
        fs.rmSync(path.join(dir, name), { force: true });
        removed++;
      }
    } else {
      for (const job of jobsFor(codes)) {
        const file = cacheFile(job);
        if (fs.existsSync(file)) { fs.rmSync(file, { force: true }); removed++; }
      }
    }
  } catch { /* mezisklad je doplněk — když se nesmaže, nic se neděje */ }
  // Objednávky, které se dřív nepovedly, dostanou další pokus
  skipUntilRestart.clear();
  return { removed };
}

/** Kolik z těch objednávek už má fakturu po ruce — rozhraní to říká u tlačítka. */
export function invoicesReady(codes: string[]): { ready: number; total: number } {
  const jobs = jobsFor(codes).filter(job => job.invoice || job.adminId);
  return { ready: jobs.filter(job => !!fromCache(job)).length, total: jobs.length };
}

/**
 * Kde se administrace otevírá.
 *
 * Ne na hádané cestě: `/manager/orders/` vrátilo 404, protože Upgates má
 * seznam objednávek jinde a názvy stránek se mezi verzemi liší. Kořen
 * administrace existuje vždycky a zbytek je jedno kliknutí — učení stejně
 * čeká na to, až se otevře **jakákoli** faktura.
 */
function adminHome(): string {
  const saved = (getSetting(HOME_KEY, '') ?? '').trim();
  if (saved) return saved;
  const cfg = getUpgatesConfig();
  return `${cfg.url.replace(/\/+$/, '')}/manager/`;
}

/* ---------- učení adresy ---------- */

let learning: BrowserWindow | null = null;

/**
 * Naučení adresy faktury z jednoho otevření.
 *
 * Aplikace se nesnaží uhodnout, kde v administraci faktura je. Otevře okno,
 * uživatel v něm fakturu otevře tak, jak je zvyklý, a aplikace si všimne
 * odpovědi, která je PDF. Z její adresy pak udělá vzor. Je to jediný postup,
 * který přežije změnu administrace: kdyby se odkaz přesunul, naučí se znovu.
 */
export async function learnInvoiceUrl(timeoutMs = 5 * 60_000):
  Promise<InvoiceLearned | { error: string }> {
  lastDetail = [];
  if (telefon) return { error: 'Adresu faktury nauč na Macu (Balení → Faktury) — do telefonu se přenese se sdíleným nastavením.' };
  const cfg = getUpgatesConfig();
  if (!cfg.url) return { error: 'Není vyplněná adresa administrace (Nastavení → AI → Upgates).' };

  // Porovnává se s objednávkami z posledního půl roku — starší faktura se
  // otevírá málokdy a dlouhý seznam by jen zpomalil hledání shody.
  const known = jobsSince(180);
  if (known.length === 0) return { error: 'Ve feedu nejsou žádné objednávky s fakturou, není podle čeho adresu poznat.' };

  const ses = session.fromPartition(PARTITION);
  const win = learning && !learning.isDestroyed() ? learning : new BrowserWindow({
    width: 1200, height: 860,
    title: 'Otevři jednu fakturu — adresu si zapamatuju',
    webPreferences: { partition: PARTITION, sandbox: true }
  });
  learning = win;
  win.on('closed', () => { learning = null; });
  keepSignedIn(win, 'upgates');
  await openUrl(win, adminHome());
  win.show();
  win.focus();
  // Když sezení vypršelo, přihlásí se samo — jinak by tu byl jen formulář
  await signIn(win, 'upgates');

  return await new Promise(resolve => {
    let settled = false;
    const finish = (out: InvoiceLearned | { error: string }) => {
      if (settled) return;
      settled = true;
      clearTimeout(timer);
      try { ses.webRequest.onCompleted(null); } catch { /* posluchač už být nemusí */ }
      if (!win.isDestroyed()) win.close();
      resolve(out);
    };

    const timer = setTimeout(
      () => finish({ error: 'Za pět minut se žádná faktura neotevřela. Zkus to znovu a otevři jednu fakturu v PDF.' }),
      timeoutMs
    );
    if (typeof win.once === 'function') {
      win.once('closed', () => finish({ error: 'Okno se zavřelo dřív, než se nějaká faktura otevřela.' }));
    }

    /*
     * Stránka, ze které se faktura otevřela. Je to detail objednávky
     * a právě v něm je odkaz na fakturu i s jejím vnitřním číslem —
     * když se adresa faktury sama dosadit nedá, hledá se odkaz tady.
     */
    let lastPage = '';
    if (typeof win.webContents.on === 'function') {
      win.webContents.on('did-navigate', (_e: unknown, url: string) => { lastPage = url; });
      win.webContents.on('did-navigate-in-page', (_e: unknown, url: string) => { lastPage = url; });
    }

    ses.webRequest.onCompleted({ urls: ['<all_urls>'] }, (details: any) => {
      const type = String(
        Object.entries(details.responseHeaders ?? {})
          .find(([key]) => key.toLowerCase() === 'content-type')?.[1] ?? ''
      );
      if (!/pdf/i.test(type)) return;
      note(`${details.method} ${details.url} → ${details.statusCode} ${type}`);

      /*
       * Zapamatovat se dá jen adresa, kterou umí aplikace zopakovat. POST
       * s formulářem a jednorázovým tokenem zopakovat nejde — pak to radši
       * řekneme rovnou, než aby se stahování tvářilo, že bude fungovat.
       */
      if (String(details.method ?? 'GET').toUpperCase() !== 'GET') {
        finish({ error: `Administrace fakturu posílá jako ${details.method}, ne prostým odkazem — hromadné stažení takhle nepůjde.` });
        return;
      }

      const guess = templateFrom(String(details.url ?? ''), known);
      if (!guess) {
        finish({ error: `V adrese ${details.url} není žádné číslo, které by šlo spojit s objednávkou. Pošli tenhle výpis dál.` });
        return;
      }
      setSetting(TPL_KEY, guess.template);
      /* Nová adresa: jak se na ni chodí, se zjistí znovu */
      setSetting(GRAB_KEY, '');

      /*
       * Zbylá čísla v adrese.
       *
       * `…/view-invoice/1185/?invoice_id=1446` nese dvě čísla: první je
       * objednávka, druhé vnitřní číslo faktury, které se z ničeho
       * dopočítat nedá. S takovou adresou se stahovat **nesmí** — dosadilo
       * by se číslo objednávky a `invoice_id` by zůstalo cizí, takže by ke
       * každé objednávce přišla jedna a tatáž faktura. Přepne se proto na
       * druhý způsob: odkaz se u každé objednávky najde v jejím detailu.
       */
      const page = String(lastPage || '');
      const detail = page ? templateFrom(page, known) : null;
      const viaDetail = guess.leftovers.length > 0;
      setSetting(MODE_KEY, viaDetail ? 'detail' : 'template');
      if (detail && detail.leftovers.length === 0) setSetting(DETAIL_KEY, detail.template);

      note(`vzor: ${guess.template}`);
      if (viaDetail) note(`v adrese zbyla cizí čísla: ${guess.leftovers.join(', ')} — jede se přes detail objednávky`);
      if (detail) note(`detail objednávky: ${detail.template}`);

      finish({
        template: guess.template,
        sample: String(details.url),
        kind: guess.kind,
        matched: guess.matched?.invoice || guess.matched?.code || '',
        mode: viaDetail ? 'detail' : 'template',
        detail: (detail && detail.leftovers.length === 0 ? detail.template : '') || ''
      });
    });
  });
}

/** Přihlášení do administrace — otevře okno a nechá to na člověku. */
/** Kdy se naposledy otevřelo přihlášení do administrace (viz downloadInvoices) */
let posledniPrihlaseni = 0;

export async function openAdminLogin(): Promise<boolean> {
  posledniPrihlaseni = Date.now();
  const cfg = getUpgatesConfig();
  if (!cfg.url) throw new Error('Není vyplněná adresa administrace (Nastavení → AI → Upgates).');
  const win = new BrowserWindow({
    width: 1100, height: 800,
    title: 'Přihlášení do administrace',
    webPreferences: { partition: PARTITION, sandbox: true }
  });
  keepSignedIn(win, 'upgates');
  await openUrl(win, adminHome());
  win.show();
  await signIn(win, 'upgates');
  return true;
}

export const __test = {
  fillTemplate, templateFrom, mergePdfs, pool, isPdf, whyNot, strangeNumber,
  setFetch: (fn: ((url: string) => Promise<Fetched>) | null) => { fetcher = fn; },
  /** Místo skrytého okna administrace */
  setOkno: (fn: ((url: string) => Promise<Fetched>) | null) => { oknoGrab = fn; },
  jeSkorapka,
  grabOknem,
  /** Jako by se právě otevřelo přihlášení do administrace */
  prihlaseno: () => { posledniPrihlaseni = Date.now(); },
  /** Místo `lp` — zkouška nesmí nic poslat na skutečnou tiskárnu */
  setLp: (fn: ((args: string[]) => Promise<void>) | null) => { spustTisk = fn ?? lp; }
};
