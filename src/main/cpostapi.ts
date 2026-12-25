/**
 * Balíkovna a Balík Do ruky přes API České pošty (B2B „nAPI").
 *
 * Patrik (25. 12.): „připrav to komplet na API jak pro packeta, tak PPL
 * i balíkovnu". Specifikace B2B-ZSKSService 1.0.1 (od Patrika, staženo
 * z postaonline.cz/dokumentaceapi/b2b):
 *
 *  - `POST {server}/restservices/ZSKSService/v1/cz/parcels` — data jedné
 *    zásilky (adresát + kusy) → číslo zásilky (`parcelCode`) a adresní
 *    štítek (`responsePrintParams.file`, base64),
 *  - servery: produkce `https://b2b.postaonline.cz:444`, test
 *    `https://b2b-test.postaonline.cz:444`,
 *  - podpis: hlavičky `Api-Token`, `Authorization-Timestamp` (UTC unix,
 *    nejvýš 60 s staré), `Authorization-Content-SHA256` (SHA256 těla,
 *    hex — 64 znaků) a `Authorization: CP-HMAC-SHA256 nonce="…",
 *    signature="…"`, kde signature = Base64(HMAC-SHA256(
 *    "{content-SHA256};{timestamp};{nonce}", secretKey)), u požadavku bez
 *    těla "{;timestamp;nonce}". Nonce je UUIDv4.
 *
 * Co specifikace nechává otevřené (u `idForm` stojí „TODO"), je
 * v nastavení: formulář štítku, služby, prefix. Klíč „ve formátu Base64"
 * se zkusí nejdřív jako text a při odmítnutí (401) dekódovaný — co projde,
 * si aplikace pamatuje. Ostré podání je nevratné a účtuje se: nejdřív
 * testovací server.
 */
import crypto from 'crypto';
import fs from 'fs';
import { getSetting, setSetting } from './db';
import { encrypt, decrypt } from './secure';
import { shipOrders, shortNote, approvedNotes, splitStreet, ShipOrder } from './shipexport';
import { balikovnaSetup } from './balikovna';
import { contentOf } from './ppl';
import type { CpostApiNastaveni, CpostApiVysledek, CpostApiZasilka } from '../shared/types';

const KLIC = 'cpostApi';
const TAJNE = 'cpostApiSecret';
const TOKEN = 'cpostApiToken';
const ZASILKY = 'cpostApiZasilky';

const SERVER = { ostry: 'https://b2b.postaonline.cz:444', test: 'https://b2b-test.postaonline.cz:444' };

export function nastaveni(): CpostApiNastaveni {
  let v: any = {};
  try { v = JSON.parse(getSetting(KLIC, '') || '{}'); } catch { v = {}; }
  const s = (x: any) => String(x ?? '').trim();
  return {
    zapnuto: !v.vypnuto && !!getSetting(TOKEN, '') && !!getSetting(TAJNE, ''),
    maToken: !!getSetting(TOKEN, ''),
    maTajne: !!getSetting(TAJNE, ''),
    test: v.test !== false,
    idContract: s(v.idContract),
    customerId: s(v.customerId),
    postCode: s(v.postCode).replace(/\s+/g, ''),
    odesilatel: {
      nazev: s(v.odesilatel?.nazev), ulice: s(v.odesilatel?.ulice), obec: s(v.odesilatel?.obec),
      psc: s(v.odesilatel?.psc).replace(/\s+/g, ''), telefon: s(v.odesilatel?.telefon), email: s(v.odesilatel?.email)
    },
    ucet: { predcisli: s(v.ucet?.predcisli), cislo: s(v.ucet?.cislo), banka: s(v.ucet?.banka) },
    prefixVydejna: s(v.prefixVydejna) || 'NB',
    prefixAdresa: s(v.prefixAdresa) || 'DR',
    sluzby: s(v.sluzby ?? balikovnaSetup().services),
    sluzbaDobirka: s(v.sluzbaDobirka) || '41',
    idForm: Number.isFinite(Number(v.idForm)) && String(v.idForm ?? '') !== '' ? Number(v.idForm) : null,
    adresa: s(v.adresa) || undefined
  };
}

export function ulozNastaveni(patch: Partial<CpostApiNastaveni> & { token?: string; tajne?: string; vypnuto?: boolean }): CpostApiNastaveni {
  let v: any = {};
  try { v = JSON.parse(getSetting(KLIC, '') || '{}'); } catch { v = {}; }
  const { token, tajne, zapnuto, maToken, maTajne, ...zbytek } = patch as any;
  if (token !== undefined) setSetting(TOKEN, token.trim() ? encrypt(token.trim()) : '');
  if (tajne !== undefined) setSetting(TAJNE, tajne.trim() ? encrypt(tajne.trim()) : '');
  if (zapnuto !== undefined) v.vypnuto = !zapnuto;
  setSetting(KLIC, JSON.stringify({ ...v, ...zbytek }));
  return nastaveni();
}

export function pripraveno(): boolean {
  return nastaveni().zapnuto;
}

function zaklad(n = nastaveni()): string {
  return (n.adresa || (n.test ? SERVER.test : SERVER.ostry)).replace(/\/+$/, '');
}

/* ---------- podpis ---------- */

/** Klíč jako text, nebo dekódovaný z Base64 — co projde, to se zapamatuje */
type Klic = 'text' | 'base64';
function zpusobKlice(): Klic {
  return getSetting('cpostApiKlic', '') === 'base64' ? 'base64' : 'text';
}

/** Hlavičky podpisu pro dané tělo (prázdné tělo = GET) */
export function podpis(telo: string, token: string, tajne: string, klic: Klic = 'text',
                       ted = Math.floor(Date.now() / 1000), nonce: string = crypto.randomUUID()): Record<string, string> {
  const hash = telo ? crypto.createHash('sha256').update(telo, 'utf8').digest('hex') : '';
  const k = klic === 'base64' ? Buffer.from(tajne, 'base64') : Buffer.from(tajne, 'utf8');
  const signature = crypto.createHmac('sha256', k).update(`${hash};${ted};${nonce}`, 'utf8').digest('base64');
  const h: Record<string, string> = {
    'Api-Token': token,
    'Authorization-Timestamp': String(ted),
    Authorization: `CP-HMAC-SHA256 nonce="${nonce}", signature="${signature}"`
  };
  if (telo) h['Authorization-Content-SHA256'] = hash;
  return h;
}

function chyba(text: string, status: number): string {
  try {
    const j = JSON.parse(text);
    const pole = Array.isArray(j) ? j : [j];
    const zpravy = pole.map((e: any) => [e?.message, e?.moreInfo].filter(Boolean).join(' — ')).filter(Boolean);
    if (zpravy.length) return zpravy.join('; ').slice(0, 400);
  } catch { /* není JSON */ }
  return `HTTP ${status}${text ? `: ${text.slice(0, 200)}` : ''}`;
}

/** Volání API s podpisem; `sluzba` = ZSKSService (podání) / ZSKService (stavy) */
export async function volej(sluzba: 'ZSKSService' | 'ZSKService', cesta: string,
                            init: { method?: string; body?: string; query?: string } = {}): Promise<{ status: number; text: string }> {
  const n = nastaveni();
  const token = getSetting(TOKEN, '') ? decrypt(getSetting(TOKEN, '')!) : '';
  const tajne = getSetting(TAJNE, '') ? decrypt(getSetting(TAJNE, '')!) : '';
  if (!token || !tajne) throw new Error('Chybí Api-Token nebo secretKey České pošty (Nastavení → Doprava a doklady → Balíkovna — API).');
  const url = `${zaklad(n)}/restservices/${sluzba}/v1${cesta}${init.query ? `?${init.query}` : ''}`;
  const telo = init.body ?? '';
  const posli = async (klic: Klic) => {
    const res = await fetch(url, {
      method: init.method ?? (telo ? 'POST' : 'GET'),
      headers: { ...podpis(telo, token, tajne, klic), ...(telo ? { 'Content-Type': 'application/json' } : {}), Accept: 'application/json' },
      body: telo || undefined,
      signal: AbortSignal.timeout(60_000)
    });
    return { status: res.status, text: await res.text() };
  };
  const prvni = zpusobKlice();
  let out = await posli(prvni);
  if (out.status === 401) {
    /* Klíč „ve formátu Base64": zkusit i druhý výklad, a když projde, pamatovat si ho */
    const druhy: Klic = prvni === 'text' ? 'base64' : 'text';
    const zkus = await posli(druhy);
    if (zkus.status !== 401) { setSetting('cpostApiKlic', druhy); out = zkus; }
  }
  return out;
}

/* ---------- zásilky ---------- */

function zalozene(): Record<string, CpostApiZasilka> {
  try { return JSON.parse(getSetting(ZASILKY, '{}') || '{}'); } catch { return {}; }
}
function zapamatuj(z: CpostApiZasilka) {
  const vse = zalozene();
  vse[z.code] = z;
  const serazene = Object.values(vse).sort((a, b) => b.at.localeCompare(a.at)).slice(0, 800);
  setSetting(ZASILKY, JSON.stringify(Object.fromEntries(serazene.map(x => [x.code, x]))));
}
export function zasilkyPro(kody: string[]): CpostApiZasilka[] {
  const vse = zalozene();
  return kody.map(k => vse[k]).filter((z): z is CpostApiZasilka => !!z);
}

/** Výdejní místo (Balíkovna) — podle ID z feedu nebo názvu dopravy */
export function doVydejny(o: Pick<ShipOrder, 'pickupId' | 'shipment'>): boolean {
  return !!String(o.pickupId ?? '').trim() || /bal[íi]kovn|na\s*po[šs]t|do\s*bal[íi]kovny/i.test(o.shipment ?? '');
}

const cislo = (x: string) => String(x ?? '').replace(/\D/g, '');

/** Tělo `POST /cz/parcels` pro jednu objednávku */
export function teloZasilky(o: ShipOrder, n: CpostApiNastaveni, poznamka: string): any {
  const vydejna = doVydejny(o);
  const full = o.name.trim();
  const mezera = full.lastIndexOf(' ');
  const ulice = splitStreet(o.street);
  const vs = Number(o.code.replace(/\D/g, '').replace(/^0+/, '').slice(0, 10)) || undefined;
  const sluzby = n.sluzby.split(/[+,;\s]+/).map(s => s.trim()).filter(Boolean);
  if (o.cod > 0 && n.sluzbaDobirka && !sluzby.includes(n.sluzbaDobirka)) sluzby.push(n.sluzbaDobirka);
  /*
   * Balíkovna: místo je určené svým číslem (Podání Online ho bere v PSČ).
   * Číslo z feedu (BRANCH_ID) má přednost, jinak PSČ z adresy místa.
   */
  const psc = vydejna && /^\d{5,6}$/.test(String(o.pickupId ?? '').trim())
    ? String(o.pickupId).trim() : String(o.zip ?? '').replace(/\s+/g, '');
  const telo: any = {
    printParams: {
      ...(n.idForm !== null ? { idForm: n.idForm } : {}),
      shiftHorizontal: 0, shiftVertical: 0, position: 1
    },
    parcelHeader: {
      customerId: n.customerId || undefined,
      postCode: n.postCode || undefined,
      sender: {
        companyName: n.odesilatel.nazev || 'Quentino',
        address: {
          ...ulicePro(n.odesilatel.ulice),
          city: n.odesilatel.obec || undefined,
          zipCode: n.odesilatel.psc || undefined
        },
        contacts: { mobileNumber: cislo(n.odesilatel.telefon).slice(-9) || undefined, emailAddress: n.odesilatel.email || undefined }
      },
      ...(o.cod > 0 ? {
        cashOnDeliveryRecipient: {
          companyName: n.odesilatel.nazev || 'Quentino',
          bankAccount: { prefixAccount: n.ucet.predcisli || undefined, account: n.ucet.cislo, bank: n.ucet.banka }
        }
      } : {})
    },
    parcelData: {
      parcelAddress: {
        recordID: o.code,
        firstName: mezera > 0 ? full.slice(0, mezera) : undefined,
        surname: mezera > 0 ? full.slice(mezera + 1) : full,
        /* U výdejny je v „firmě" název místa — adresátem je člověk */
        companyName: !vydejna && o.company ? o.company : undefined,
        subject: 'F',
        address: {
          street: ulice.street || undefined,
          houseNumber: ulice.house || undefined,
          sequenceNumber: ulice.orient || undefined,
          city: o.city || (vydejna ? 'Balíkovna' : undefined),
          zipCode: psc
        },
        contacts: { mobileNumber: cislo(o.phone).slice(-9) || undefined, emailAddress: o.email || undefined }
      },
      parcelParams: [{
        recordID: o.code,
        prefixParcelCode: vydejna ? n.prefixVydejna : n.prefixAdresa,
        weight: o.weight > 0 ? Math.round(o.weight) / 1000 : undefined,
        amount: o.cod > 0 ? Math.round(o.cod * 100) / 100 : undefined,
        currency: o.cod > 0 ? (o.currency || 'CZK').toUpperCase() : undefined,
        vsVoucher: o.cod > 0 ? vs : undefined,
        vsParcel: vs,
        notePrint: [poznamka, contentOf(o.items)].filter(Boolean).join(' | ').slice(0, 50) || undefined,
        services: sluzby.length ? sluzby.map(service => ({ service })) : undefined
      }]
    }
  };
  return JSON.parse(JSON.stringify(telo));
}

function ulicePro(text: string): { street?: string; houseNumber?: string; sequenceNumber?: string } {
  const u = splitStreet(text);
  return { street: u.street || undefined, houseNumber: u.house || undefined, sequenceNumber: u.orient || undefined };
}

/** Co v nastavení chybí, aby šlo podávat */
export function coChybi(n = nastaveni(), sDobirkou = false): string[] {
  const out: string[] = [];
  if (!n.maToken) out.push('Api-Token');
  if (!n.maTajne) out.push('secretKey');
  if (!n.customerId) out.push('technologické číslo (customerId)');
  if (!n.postCode) out.push('PSČ podací pošty');
  if (!n.odesilatel.nazev) out.push('odesílatel');
  if (sDobirkou && (!n.ucet.cislo || !n.ucet.banka)) out.push('účet pro dobírky');
  return out;
}

/** Odpověď `/cz/parcels` → číslo zásilky, štítek, chyby */
export function rozeberOdpoved(text: string): { cislo: string; pdf: Buffer | null; chyby: string[]; kod: number | null } {
  let j: any = null;
  try { j = JSON.parse(text); } catch { return { cislo: '', pdf: null, chyby: ['odpověď není JSON'], kod: null }; }
  const hlava = j?.responseHeader;
  const data = Array.isArray(hlava?.resultParcelData) ? hlava.resultParcelData : [];
  const cislo = String(data.find((d: any) => d?.parcelCode)?.parcelCode ?? '').trim();
  const chyby: string[] = [];
  const kod = Number.isFinite(Number(hlava?.resultHeader?.responseCode)) ? Number(hlava.resultHeader.responseCode) : null;
  const text0 = String(hlava?.resultHeader?.responseText ?? '').trim();
  for (const d of data) {
    for (const r of (Array.isArray(d?.resultData) ? d.resultData : [])) {
      const t = String(r?.responseText ?? '').trim();
      if (t && !/^ok$/i.test(t)) chyby.push(`${r?.responseCode ?? ''} ${t}`.trim());
    }
  }
  if (!cislo && text0 && !/^ok$/i.test(text0)) chyby.unshift(text0);
  const soubor = String(j?.responsePrintParams?.file ?? '').replace(/\s+/g, '');
  const pdf = soubor ? Buffer.from(soubor, 'base64') : null;
  return { cislo, pdf: pdf && pdf.subarray(0, 4).toString('latin1') === '%PDF' ? pdf : null, chyby, kod };
}

/**
 * Založí zásilky (jedna objednávka = jeden požadavek) a vytiskne štítky.
 * Založená zásilka se znovu nezakládá — jen se dotiskne uložený štítek.
 */
export async function odeslat(
  kody: string[], poznamky: { code: string; text: string }[] = [],
  tiskni?: (pdf: Buffer, popis: string, kody: string[]) => Promise<{ vytisknuto: number; soubor: string; poznamka: string }>,
  volby: { start?: number; ulozit?: (code: string, pdf: Buffer, cislo: string) => void } = {}
): Promise<CpostApiVysledek> {
  const n = nastaveni();
  const setup = balikovnaSetup();
  const povolene = approvedNotes(poznamky, setup.noteLimit);
  const { rows: objednavky, skipped } = shipOrders(kody, 'balikovna');
  const uz = new Map(zasilkyPro(objednavky.map(o => o.code)).map(z => [z.code, z]));
  const created: CpostApiZasilka[] = [...uz.values()];
  const failed: { code: string; reason: string }[] = skipped.map(s => ({ code: s.code, reason: s.reason }));
  const pdfs: Buffer[] = [];
  const kodyStitku: string[] = [];
  const ulozit = volby.ulozit ?? ((code: string, pdf: Buffer, c: string) => {
    void import('./stitky').then(m => m.ulozStitek(code, 'balikovna', pdf, { cislo: c, zdroj: 'api' })).catch(() => {});
  });

  for (const o of objednavky.filter(x => !uz.has(x.code))) {
    const chybi = coChybi(n, o.cod > 0);
    if (chybi.length) { failed.push({ code: o.code, reason: `v nastavení chybí: ${chybi.join(', ')}` }); continue; }
    try {
      const telo = JSON.stringify(teloZasilky(o, n, shortNote(povolene.get(o.code) ?? '', 50)));
      const r = await volej('ZSKSService', '/cz/parcels', { body: telo, query: n.idContract ? `idContract=${encodeURIComponent(n.idContract)}` : '' });
      if (r.status < 200 || r.status >= 300) { failed.push({ code: o.code, reason: `Česká pošta: ${chyba(r.text, r.status)}` }); continue; }
      const out = rozeberOdpoved(r.text);
      if (!out.cislo) { failed.push({ code: o.code, reason: `Česká pošta zásilku nepřijala: ${out.chyby.join('; ') || 'bez čísla zásilky'}` }); continue; }
      const z: CpostApiZasilka = { code: o.code, cislo: out.cislo, at: new Date().toISOString(), upozorneni: out.chyby.join('; ') };
      zapamatuj(z);
      created.push(z);
      void import('./sledovani').then(m => m.zaznamenej(o.code, 'balikovna', out.cislo, 'api')).catch(() => {});
      if (out.pdf) {
        pdfs.push(out.pdf);
        kodyStitku.push(o.code);
        try { ulozit(o.code, out.pdf, out.cislo); } catch { /* paměť štítků není podmínka tisku */ }
      }
    } catch (e: any) {
      failed.push({ code: o.code, reason: String(e?.message ?? e) });
    }
  }

  /* Dřív založené: štítek z paměti */
  for (const z of uz.values()) {
    try {
      const s = (await import('./stitky')).stitekPro(z.code);
      if (s) { pdfs.push(fs.readFileSync(s.soubor)); kodyStitku.push(z.code); }
    } catch { /* bez štítku */ }
  }

  let printed = 0; let file: string | null = null; let note = '';
  if (pdfs.length) {
    const { spojPdf } = await import('./packeta');
    const pdf = await spojPdf(pdfs);
    const tisk = tiskni ?? (async (p: Buffer, popis: string, k: string[]) =>
      (await import('./tisk')).vytiskni(p, popis, k, { dopravce: 'balikovna', start: volby.start }));
    const out = await tisk(pdf, `Balíkovna ${kodyStitku.length}×`, kodyStitku);
    printed = out.vytisknuto; file = out.soubor; note = out.poznamka;
  }
  return { created, failed, printed, file, note };
}

/**
 * Stav zásilky (B2B-ZSKService `GET /parcelStatuses/current/idParcel/{id}`).
 * Tvar odpovědi specifikace podání nepopisuje — bere se první srozumitelný
 * text (název stavu, důvod) a zařadí se stejně jako hláška ze stránky.
 */
export async function stavZasilky(idParcel: string): Promise<{ text: string; kdy: string } | null> {
  const r = await volej('ZSKService', `/parcelStatuses/current/idParcel/${encodeURIComponent(idParcel)}`);
  if (r.status === 404) return null;
  if (r.status < 200 || r.status >= 300) throw new Error(`Česká pošta: ${chyba(r.text, r.status)}`);
  let j: any = null;
  try { j = JSON.parse(r.text); } catch { return null; }
  return textStavu(j);
}

/** Z libovolně zanořené odpovědi stavu vytáhne název stavu a čas */
export function textStavu(j: any): { text: string; kdy: string } | null {
  const texty: string[] = [];
  let kdy = '';
  const projdi = (x: any, klic = '') => {
    if (x == null) return;
    if (Array.isArray(x)) { x.forEach(y => projdi(y, klic)); return; }
    if (typeof x === 'object') { for (const [k, v] of Object.entries(x)) projdi(v, k); return; }
    const s = String(x).trim();
    if (!s) return;
    if (/date|time|datum|cas/i.test(klic) && !kdy && /\d{4}-\d{2}-\d{2}|\d{1,2}\.\d{1,2}\.\d{4}/.test(s)) kdy = s;
    else if (/name|text|description|popis|nazev|reason|status/i.test(klic) && /[a-zá-ž]{3}/i.test(s) && !/^\d+$/.test(s)) texty.push(s);
  };
  projdi(j);
  const text = [...new Set(texty)].slice(0, 2).join(' — ');
  return text ? { text, kdy } : null;
}

/** Ověření přístupu: podepsaný dotaz na stav neexistující zásilky (401 = špatný klíč) */
export async function vyzkouset(): Promise<string> {
  const r = await volej('ZSKService', '/parcelStatuses/current/idParcel/DR0000000000X');
  if (r.status === 401 || r.status === 403) throw new Error(`Česká pošta přístup odmítla: ${chyba(r.text, r.status)}`);
  const chybi = coChybi();
  return `Přihlášení funguje (${nastaveni().test ? 'testovací server' : 'ostrý server'}).`
    + (chybi.length ? ` Pro podání ještě doplň: ${chybi.join(', ')}.` : '');
}

export const __test = { podpis, teloZasilky, rozeberOdpoved, textStavu, doVydejny };
