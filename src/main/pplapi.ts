/**
 * PPL přes API (CPL, „myAPI2") — zásilky a štítky bez administrace.
 *
 * Patrik (19. 12.): „připravíš to i na API?" Dokumentace:
 * https://ppl-cpl-api.apidog.io — REST, OAuth2 client credentials (scope
 * `myapi2`), token platí 30 minut a má se držet celou dobu (nejvýš 12
 * tokenů za minutu). Zásilky se zakládají dávkou (`POST /shipment/batch`,
 * číslo dávky přijde v hlavičce `Location`), stav se čte z
 * `GET /shipment/batch/{id}` a po „Complete" jsou v odpovědi adresy štítků.
 *
 * Co z dokumentace nevyplývá s jistotou (seznam kódů produktů, tvar těla
 * štítku), je udělané tak, aby se to přizpůsobilo: kódy produktů se dají
 * vybrat ze seznamu, který vrátí jejich `GET /codelist/product`, a štítek
 * se pozná podle obsahu (PDF, nebo PDF v base64).
 *
 * API přijímá jen znaky bez diakritiky — texty se proto převádějí.
 */
import { getSetting, setSetting } from './db';
import { encrypt, decrypt } from './secure';
import { shipOrders, shortNote, approvedNotes, ShipOrder } from './shipexport';
import { contentOf, pplSetup } from './ppl';
import type { PplApiProdukty, PplApiVysledek, PplApiZasilka } from '../shared/types';

const KLIC = 'pplApi';
const TAJNE = 'pplApiSecret';
const ZASILKY = 'pplApiZasilky';

export interface PplApiNastaveni {
  zapnuto: boolean;
  clientId: string;
  maTajne: boolean;
  /** Testovací prostředí (api-dev) */
  test: boolean;
  /** Kódy produktů podle druhu zásilky */
  produkty: PplApiProdukty;
  /** Vlastní adresa API (jen zkoušky) */
  adresa?: string;
}

/**
 * Výchozí kódy produktů PPL (Parcel CZ Private, Parcel Smart na výdejní
 * místo, Parcel Connect do zahraničí; variantu s dobírkou má každý zvlášť).
 * Dokumentace je nevypisuje — v nastavení se dají vybrat ze seznamu, který
 * vrátí API, a tlačítko „Vyzkoušet" řekne, jestli tam jsou.
 */
export const VYCHOZI_PRODUKTY: PplApiProdukty = {
  adresa: 'PRIV', adresaDobirka: 'PRID',
  vydejna: 'SMAR', vydejnaDobirka: 'SMAD',
  zahranici: 'CONN', zahraniciDobirka: 'COND',
  zahraniciVydejna: 'SMEU', zahraniciVydejnaDobirka: 'SMED'
};

export function nastaveni(): PplApiNastaveni {
  let v: any = {};
  try { v = JSON.parse(getSetting(KLIC, '') || '{}'); } catch { v = {}; }
  return {
    zapnuto: !v.vypnuto && !!v.clientId,
    clientId: String(v.clientId ?? ''),
    maTajne: !!getSetting(TAJNE, ''),
    test: !!v.test,
    produkty: { ...VYCHOZI_PRODUKTY, ...(v.produkty ?? {}) },
    ...(v.adresa ? { adresa: String(v.adresa) } : {})
  };
}

export function ulozNastaveni(patch: Partial<PplApiNastaveni> & { tajne?: string }): PplApiNastaveni {
  const ted = nastaveni();
  const { tajne, maTajne: _m, ...zbytek } = patch ?? {};
  const dalsi = { ...ted, ...zbytek, produkty: { ...ted.produkty, ...(zbytek.produkty ?? {}) } };
  /* Vypnuté jen tehdy, když to člověk vypne — vyplněním údajů se API zapne */
  const vypnuto = patch?.zapnuto === false ? true : patch?.zapnuto === true ? false : ulozenoVypnuto();
  setSetting(KLIC, JSON.stringify({
    vypnuto, clientId: dalsi.clientId.trim(), test: dalsi.test, produkty: dalsi.produkty,
    ...(dalsi.adresa ? { adresa: dalsi.adresa } : {})
  }));
  if (tajne !== undefined) setSetting(TAJNE, tajne ? encrypt(tajne.trim()) : '');
  token = null;
  return nastaveni();
}

function ulozenoVypnuto(): boolean {
  try { return !!JSON.parse(getSetting(KLIC, '') || '{}').vypnuto; } catch { return false; }
}

/** Je API připravené k použití? */
export function pripraveno(): boolean {
  const n = nastaveni();
  return n.zapnuto && !!n.clientId && n.maTajne;
}

function zaklad(n = nastaveni()): string {
  if (n.adresa) return n.adresa.replace(/\/$/, '');
  return n.test ? 'https://api-dev.dhl.com/ecs/ppl/myapi2' : 'https://api.dhl.com/ecs/ppl/myapi2';
}

/* ---------- token ---------- */

let token: { hodnota: string; do: number; zaklad: string } | null = null;

async function ziskejToken(): Promise<string> {
  const n = nastaveni();
  const base = zaklad(n);
  if (token && token.zaklad === base && token.do > Date.now() + 60_000) return token.hodnota;
  const tajne = getSetting(TAJNE, '');
  if (!n.clientId || !tajne) throw new Error('PPL API: chybí Client ID nebo Client Secret (Nastavení → Doprava a doklady).');
  const telo = new URLSearchParams({
    grant_type: 'client_credentials', client_id: n.clientId, client_secret: decrypt(tajne), scope: 'myapi2'
  });
  const res = await fetch(`${base}/login/getAccessToken`, {
    method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: telo.toString(),
    signal: AbortSignal.timeout(30_000)
  });
  const text = await res.text();
  if (!res.ok) throw new Error(`PPL API nepustilo přihlášení (${res.status}): ${chyba(text)}`);
  let j: any = {};
  try { j = JSON.parse(text); } catch { /* níž */ }
  if (!j.access_token) throw new Error('PPL API nevrátilo token.');
  token = { hodnota: j.access_token, do: Date.now() + (Number(j.expires_in) || 1800) * 1000, zaklad: base };
  return token.hodnota;
}

/** Text chyby z odpovědi (ProblemDetails i prostý text) */
function chyba(text: string): string {
  try {
    const j = JSON.parse(text);
    const pole = j?.errors && typeof j.errors === 'object'
      ? Object.entries(j.errors).map(([k, v]) => `${k}: ${Array.isArray(v) ? v.join(', ') : v}`).join('; ')
      : '';
    return [j?.title || j?.message || j?.error_description || j?.error || '', pole].filter(Boolean).join(' — ').slice(0, 400) || text.slice(0, 300);
  } catch {
    return text.slice(0, 300);
  }
}

async function volej(cesta: string, init: RequestInit = {}, pokus = 0): Promise<Response> {
  const t = await ziskejToken();
  const res = await fetch(/^https?:/.test(cesta) ? cesta : `${zaklad()}${cesta}`, {
    ...init,
    headers: { ...(init.headers ?? {}), authorization: `Bearer ${t}`, accept: 'application/json, application/pdf, */*' },
    signal: AbortSignal.timeout(60_000)
  });
  /* Prošlý token: jednou znovu s novým */
  if (res.status === 401 && pokus === 0) { token = null; return volej(cesta, init, 1); }
  return res;
}

/* ---------- zásilky ---------- */

/** Bez diakritiky a jen tisknutelné znaky — API jiné nebere */
export function latinka(text: string, max = 0): string {
  const s = String(text ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .replace(/[„“”"]/g, '"').replace(/[‚‘’]/g, "'").replace(/[–—]/g, '-')
    .replace(/[^\x20-\x7e]/g, ' ').replace(/\s+/g, ' ').trim();
  return max ? s.slice(0, max) : s;
}

const VYDEJNA = /^KM\d+$/i;

/** Jaký produkt PPL pro objednávku */
export function produktPro(o: Pick<ShipOrder, 'country' | 'pickupId' | 'shipment' | 'cod'>, p: PplApiProdukty): string {
  const doma = !o.country || /^cz$/i.test(o.country);
  const vydejna = VYDEJNA.test(String(o.pickupId ?? '').trim()) || /parcelshop|parcelbox|abox|alzabox|v[ýy]dejn|bal[ií]kovo\b/i.test(o.shipment ?? '');
  const dobirka = (o.cod ?? 0) > 0;
  if (doma) return vydejna ? (dobirka ? p.vydejnaDobirka : p.vydejna) : (dobirka ? p.adresaDobirka : p.adresa);
  return vydejna ? (dobirka ? p.zahraniciVydejnaDobirka : p.zahraniciVydejna) : (dobirka ? p.zahraniciDobirka : p.zahranici);
}

/** Zásilka pro `POST /shipment/batch` z objednávky */
export function zasilka(o: ShipOrder, p: PplApiProdukty, poznamka: string): any {
  const kod = String(o.pickupId ?? '').trim();
  const vydejna = VYDEJNA.test(kod);
  const vs = o.code.replace(/\D/g, '').replace(/^0+/, '').slice(0, 10);
  const obsah = contentOf(o.items);
  const z: any = {
    productType: produktPro(o, p),
    referenceId: latinka(o.code, 40),
    note: latinka([poznamka, obsah].filter(Boolean).join(' | '), 300) || undefined,
    recipient: {
      name: latinka(o.name, 50),
      name2: latinka(o.company, 50) || undefined,
      street: latinka(o.street, 60),
      city: latinka(o.city, 50),
      zipCode: String(o.zip ?? '').replace(/\s+/g, ''),
      country: (o.country || 'CZ').toUpperCase().slice(0, 2),
      phone: String(o.phone ?? '').replace(/[^\d+]/g, '') || undefined,
      email: String(o.email ?? '').trim() || undefined
    }
  };
  if (vydejna) z.specificDelivery = { parcelShopCode: kod.toUpperCase() };
  if ((o.cod ?? 0) > 0) {
    z.cashOnDelivery = { codCurrency: (o.currency || 'CZK').toUpperCase(), codPrice: Math.round(o.cod * 100) / 100, codVarSym: vs || undefined };
  }
  if ((o.weight ?? 0) > 0) {
    z.shipmentSet = { numberOfShipments: 1, shipmentSetItems: [{ weighedShipmentInfo: { weight: Math.round((o.weight / 1000) * 100) / 100 } }] };
  }
  return JSON.parse(JSON.stringify(z));
}

/** Založené zásilky — ať se z jedné objednávky nezaloží dvě */
function zalozene(): Record<string, PplApiZasilka> {
  try { return JSON.parse(getSetting(ZASILKY, '{}') || '{}'); } catch { return {}; }
}
function zapamatuj(z: PplApiZasilka) {
  if (z.shipmentNumber) void import('./sledovani').then(m => m.zaznamenej(z.code, 'ppl', z.shipmentNumber, 'api')).catch(() => {});
  const vse = zalozene();
  vse[z.code] = z;
  /* Stačí posledních pár set */
  const serazene = Object.values(vse).sort((a, b) => b.at.localeCompare(a.at)).slice(0, 600);
  setSetting(ZASILKY, JSON.stringify(Object.fromEntries(serazene.map(x => [x.code, x]))));
}
export function zasilkyPro(kody: string[]): PplApiZasilka[] {
  const vse = zalozene();
  return kody.map(k => vse[k]).filter((z): z is PplApiZasilka => !!z);
}

const pauza = (ms: number) => new Promise(r => setTimeout(r, ms));

/** Obsah štítku: PDF přímo, nebo PDF v base64 (případně uvnitř JSONu) */
export function naPdf(buf: Buffer): Buffer | null {
  if (buf.subarray(0, 4).toString('latin1') === '%PDF') return buf;
  const text = buf.toString('utf8').trim();
  const zkus = (s: unknown): Buffer | null => {
    if (typeof s !== 'string') return null;
    const b = Buffer.from(s.replace(/^data:application\/pdf;base64,/, '').replace(/\s+/g, ''), 'base64');
    return b.subarray(0, 4).toString('latin1') === '%PDF' ? b : null;
  };
  try {
    const j = JSON.parse(text);
    return zkus(j) ?? zkus(j?.data) ?? zkus(j?.label) ?? zkus(j?.content) ?? null;
  } catch {
    return zkus(text);
  }
}

async function stahniStitek(url: string): Promise<Buffer> {
  const res = await volej(url);
  const buf = Buffer.from(await res.arrayBuffer());
  if (!res.ok) throw new Error(`štítek se nepodařilo stáhnout (${res.status}): ${chyba(buf.toString('utf8'))}`);
  const pdf = naPdf(buf);
  if (!pdf) throw new Error('štítek nepřišel jako PDF');
  return pdf;
}

/** Více PDF do jednoho */
async function spoj(pdfs: Buffer[]): Promise<Buffer> {
  if (pdfs.length === 1) return pdfs[0];
  const { PDFDocument } = await import('pdf-lib');
  const out = await PDFDocument.create();
  for (const one of pdfs) {
    const doc = await PDFDocument.load(one);
    const stranky = await out.copyPages(doc, doc.getPageIndices());
    stranky.forEach(s => out.addPage(s));
  }
  return Buffer.from(await out.save());
}

/**
 * Založí zásilky PPL a vytiskne štítky — celé na pozadí.
 *
 * `tiskni` je tisk štítků (v aplikaci tiskárna štítků; ve zkoušce náhrada).
 */
export async function odeslat(
  kody: string[], poznamky: { code: string; text: string }[] = [],
  tiskni?: (pdf: Buffer, popis: string, kody: string[]) => Promise<{ vytisknuto: number; soubor: string; poznamka: string }>,
  volby: { start?: number; ulozit?: (code: string, pdf: Buffer, cislo: string) => void } = {}
): Promise<PplApiVysledek> {
  const n = nastaveni();
  const setup = pplSetup();
  const povolene = approvedNotes(poznamky, setup.noteLimit);
  const { rows: objednavky, skipped } = shipOrders(kody, 'ppl');
  const uz = new Map(zasilkyPro(objednavky.map(o => o.code)).map(z => [z.code, z]));
  const nove = objednavky.filter(o => !uz.has(o.code));
  const created: PplApiZasilka[] = [...uz.values()];
  const failed: { code: string; reason: string }[] = skipped.map(s => ({ code: s.code, reason: s.reason }));

  let batchId = '';
  let polozky: any[] = [];
  /* Celý arch štítků dávky (když ho API nabídne) */
  let arch = '';
  if (nove.length) {
    const telo = {
      labelSettings: {
        format: 'Pdf', dpi: 300,
        completeLabelSettings: { isCompleteLabelRequested: true, pageSize: 'Default', position: 1 }
      },
      shipments: nove.map(o => zasilka(o, n.produkty, shortNote(povolene.get(o.code) ?? '', setup.noteLimit)))
    };
    const res = await volej('/shipment/batch', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(telo) });
    const text = await res.text();
    if (!res.ok) {
      /* Chyba u konkrétní zásilky: shipments[1].ProductType → objednávka */
      const zprava = chyba(text);
      const m = /shipments\[(\d+)\]/i.exec(zprava);
      const kde = m ? ` (objednávka ${nove[Number(m[1])]?.code ?? '?'})` : '';
      throw new Error(`PPL API zásilky nepřijalo${kde}: ${zprava}`);
    }
    const location = res.headers.get('location') ?? '';
    batchId = location.split('/').filter(Boolean).pop() ?? '';
    if (!batchId) throw new Error('PPL API nevrátilo číslo dávky.');

    /* Stav dávky: čeká se, dokud něco „InProcess" (nejvýš dvě minuty) */
    const do_ = Date.now() + 120_000;
    let stav: any = null;
    while (Date.now() < do_) {
      await pauza(1500);
      const r = await volej(`/shipment/batch/${batchId}`);
      const t = await r.text();
      if (!r.ok) throw new Error(`PPL API: stav dávky (${r.status}) ${chyba(t)}`);
      try { stav = JSON.parse(t); } catch { stav = null; }
      polozky = Array.isArray(stav?.items) ? stav.items : [];
      if (polozky.length && !polozky.some(i => /inprocess|pending|new/i.test(String(i.importState ?? '')))) break;
    }
    if (!polozky.length) throw new Error('PPL API dávku nezpracovalo včas — zkus štítky stáhnout za chvíli znovu.');
    const ted = new Date().toISOString();
    for (const it of polozky) {
      const o = nove.find(x => latinka(x.code, 40) === String(it.referenceId ?? ''));
      const code = o?.code ?? String(it.referenceId ?? '');
      if (/complete/i.test(String(it.importState ?? ''))) {
        const z: PplApiZasilka = { code, shipmentNumber: String(it.shipmentNumber ?? ''), batchId, labelUrl: String(it.labelUrl ?? ''), at: ted };
        zapamatuj(z);
        created.push(z);
      } else {
        const proc = it.errorMessage || it.errorCode || it.message || JSON.stringify(it).slice(0, 200);
        failed.push({ code, reason: `${it.importState}: ${proc}` });
      }
    }
    arch = Array.isArray(stav?.completeLabel?.labelUrls) ? String(stav.completeLabel.labelUrls[0] ?? '') : '';
  }

  /*
   * Štítky po zásilkách: každý se uloží k objednávce (tisk u objednávky
   * ho pak nestahuje znovu) a na roli nebo arch je skládá aplikace.
   * Celý arch dávky jen jako záloha, když štítek zásilky nejde stáhnout.
   */
  const pdfs: Buffer[] = [];
  const kodyStitku: string[] = [];
  const chybyStitku: string[] = [];
  const ulozit = volby.ulozit ?? ((code: string, pdf: Buffer, cislo: string) => {
    void import('./stitky').then(m => m.ulozStitek(code, 'ppl', pdf, { cislo, zdroj: 'api' })).catch(() => {});
  });
  for (const z of created) {
    const url = z.labelUrl || (z.batchId ? `/shipment/batch/${z.batchId}/label?pageSize=Default&position=1&limit=200&offset=0` : '');
    if (!url) continue;
    try {
      const pdf = await stahniStitek(url);
      pdfs.push(pdf);
      kodyStitku.push(z.code);
      try { ulozit(z.code, pdf, z.shipmentNumber); } catch { /* paměť štítků není podmínka tisku */ }
    } catch (e: any) { chybyStitku.push(`${z.code}: ${e.message}`); }
  }
  const nove2 = created.filter(z => z.batchId === batchId && batchId);
  if (!pdfs.length && arch && nove2.length) {
    try { pdfs.push(await stahniStitek(arch)); kodyStitku.push(...nove2.map(z => z.code)); } catch (e: any) { chybyStitku.push(String(e.message)); }
  }
  let printed = 0; let file: string | null = null; let note = chybyStitku.length ? `Štítky: ${chybyStitku[0]}` : '';
  if (pdfs.length) {
    const pdf = await spoj(pdfs);
    const tisk = tiskni ?? (async (p: Buffer, popis: string, k: string[]) => (await import('./tisk')).vytiskni(p, popis, k, { dopravce: 'ppl', start: volby.start }));
    const out = await tisk(pdf, `PPL ${kodyStitku.length}×`, kodyStitku);
    printed = out.vytisknuto; file = out.soubor; note = [out.poznamka, note].filter(Boolean).join(' ');
  }
  return { created, failed, printed, file, note };
}

/**
 * Stav zásilek (`GET /shipment?ShipmentNumbers=…`, po 50). Bere se
 * `shipmentState` a poslední událost z `trackAndTrace` (`lastEventName`,
 * `lastEventDate`); doručení pozná i ze stavu, kde je „Delivered".
 */
export async function sledovani(cisla: string[]): Promise<{ cislo: string; stav: string; text: string; kdy: string; faze: 'delivered' | 'ready' | 'problem' | null }[]> {
  const out: { cislo: string; stav: string; text: string; kdy: string; faze: 'delivered' | 'ready' | 'problem' | null }[] = [];
  for (let i = 0; i < cisla.length; i += 50) {
    const davka = cisla.slice(i, i + 50);
    const q = [...davka.map(c => `ShipmentNumbers=${encodeURIComponent(c)}`), `Limit=${davka.length}`, 'Offset=0'].join('&');
    const res = await volej(`/shipment?${q}`);
    const text = await res.text();
    if (res.status === 404) { davka.forEach(c => out.push({ cislo: c, stav: '', text: '', kdy: '', faze: null })); continue; }
    if (!res.ok) throw new Error(`PPL API: stav zásilek (${res.status}) ${chyba(text)}`);
    let pole: any[] = [];
    try { const j = JSON.parse(text); pole = Array.isArray(j) ? j : Array.isArray(j?.items) ? j.items : []; } catch { pole = []; }
    for (const c of davka) {
      const z = pole.find(x => String(x?.shipmentNumber ?? '') === c);
      const tt = z?.trackAndTrace ?? {};
      const udalosti: any[] = Array.isArray(tt.events) ? tt.events : [];
      const posledni = udalosti.length ? udalosti[udalosti.length - 1] : null;
      const stav = String(z?.shipmentState ?? '');
      const text2 = String(tt.lastEventName ?? posledni?.name ?? '').trim();
      const faze = /deliver(ed)?$|^delivered/i.test(stav) ? 'delivered'
        : /pickup|parcelshop|accesspoint/i.test(stav) && /ready|stored|deliveredto/i.test(stav) ? 'ready'
          : /return|cancel|notdeliver|undeliver/i.test(stav) ? 'problem' : null;
      out.push({ cislo: c, stav: stav === 'None' ? '' : stav, text: text2, kdy: String(tt.lastEventDate ?? posledni?.eventDate ?? ''), faze });
    }
  }
  return out;
}

/** Ověření přístupu: token a seznam produktů (z něj se vybírají kódy) */
export async function vyzkouset(): Promise<{ produkty: { code: string; name: string }[]; chybi: string[]; poznamka: string }> {
  const res = await volej('/codelist/product?Limit=200&Offset=0');
  const text = await res.text();
  if (!res.ok) throw new Error(`PPL API (${res.status}): ${chyba(text)}`);
  let seznam: any[] = [];
  try { const j = JSON.parse(text); seznam = Array.isArray(j) ? j : (j?.items ?? []); } catch { seznam = []; }
  const produkty = seznam.map(p => ({ code: String(p.code ?? ''), name: String(p.name ?? '') })).filter(p => p.code);
  const pouzite = Object.values(nastaveni().produkty);
  const chybi = produkty.length ? [...new Set(pouzite.filter(k => k && !produkty.some(p => p.code === k)))] : [];
  return {
    produkty, chybi,
    poznamka: `Přihlášení prošlo, PPL zná ${produkty.length} produktů.`
      + (chybi.length ? ` Nastavené kódy ${chybi.join(', ')} mezi nimi nejsou — vyber správné.` : '')
  };
}

export const __test = { latinka, produktPro, zasilka, naPdf, VYCHOZI_PRODUKTY };
