import { jednou, sporne, SPORNE } from './jednou';
import { net, BrowserWindow, dialog, app } from 'electron';
import * as fs from 'fs';
import * as path from 'path';
import { getDb, getSetting, setSetting } from './db';
import { encrypt, decrypt } from './secure';
import type { PacketaSetup, PacketaResult, PacketaPacket, ShopOrderItem, TiskVysledek } from '../shared/types';
import { contentOf } from './ppl';
import { shortNote, approvedNotes } from './shipexport';
import { callerWindow } from './caller';
import { rozpoznej } from './dopravci';
import { PACKETA_SQL } from './pozdniTabulky';

/**
 * Zásilkovna (Packeta) přes API.
 *
 * Na rozdíl od PPL tady API veřejné je, takže se zásilka založí přímo
 * z aplikace a štítek se rovnou stáhne jako PDF. Protokol je starší, ale
 * přímočarý: **POST XML** na jednu adresu, kořenový prvek je název metody
 * a heslo se posílá uvnitř dokumentu.
 *
 *   <createPacket><apiPassword>…</apiPassword><packetAttributes>…</packetAttributes></createPacket>
 *   <packetsLabelsPdf><apiPassword>…</apiPassword><packetIds><id>…</id></packetIds>
 *     <format>A6 on A4</format><offset>0</offset></packetsLabelsPdf>
 *
 * Odpověď má vždycky `<status>ok|fault</status>`; u chyby je uvnitř `<fault>`
 * a `<string>` s vysvětlením, u chyb v datech ještě `<detail>` s tím, která
 * kolonka vadí. Tyhle věty se přenášejí do rozhraní slovo od slova — u cizí
 * služby je jejich vlastní hláška víc než naše domněnka.
 *
 * ## Výdejní místo
 *
 * Zásilkovna nechce adresu místa, ale **jeho číslo** (`addressId`). To je ve
 * feedu objednávek; kdyby v konkrétní objednávce chybělo, zásilka se
 * nezaloží a řekne se proč — hádat číslo podle názvu by znamenalo poslat
 * balík někam jinam.
 *
 * ## Co se nedělá
 *
 * Zásilka se zakládá, ale **neodesílá se podací list**. To je krok, po
 * kterém se u dopravce účtuje, a ten patří člověku.
 */

const ENDPOINT = 'https://www.zasilkovna.cz/api/rest';
const SETUP_KEY = 'packetaSetup';
const KEY_KEY = 'packetaPassword';

/**
 * Velikosti štítku, které Zásilkovna zná.
 *
 * Seznam je jejich, ne náš — proto se dá v nastavení přepsat vlastní
 * hodnotou. Když ho odmítnou, ukáže se jejich vlastní hláška, ve které
 * bývají povolené hodnoty vypsané.
 */
export const LABEL_FORMATS = [
  'A6 on A4', 'A6 on A6', 'A7 on A7', 'A7 on A4', 'A8 on A8', '105x35mm on A4'
];

export function packetaSetup(): PacketaSetup {
  let saved: Partial<PacketaSetup> = {};
  try { saved = JSON.parse(getSetting(SETUP_KEY, '') || '{}'); } catch { saved = {}; }
  return {
    hasPassword: !!getSetting(KEY_KEY, ''),
    eshop: saved.eshop ?? 'quentino.cz',
    carrier: saved.carrier ?? 'Zásilkovna|Zasilkovna|Packeta',
    labelFormat: saved.labelFormat ?? 'A6 on A4',
    /** Kolik štítků na archu se přeskočí — na načatém archu se tím netiskne do prázdna */
    labelOffset: Math.max(0, Number(saved.labelOffset) || 0),
    defaultWeight: Number(saved.defaultWeight) || 0.5,
    // Poznámka u zásilky; delší text jejich pole neunese
    noteLimit: Math.max(10, Number(saved.noteLimit) || 128)
  };
}

export function savePacketaSetup(next: Partial<PacketaSetup> & { password?: string }): PacketaSetup {
  if (next.password !== undefined) {
    setSetting(KEY_KEY, next.password ? encrypt(next.password) : '');
  }
  const { password, hasPassword, ...rest } = next as any;
  const merged = { ...packetaSetup(), ...rest };
  delete (merged as any).hasPassword;
  setSetting(SETUP_KEY, JSON.stringify(merged));
  return packetaSetup();
}

function password(): string {
  const raw = getSetting(KEY_KEY, '');
  if (!raw) throw new Error('Není vyplněné API heslo Zásilkovny (Nastavení → AI → Zásilkovna).');
  return decrypt(raw);
}

/* ---------- XML ---------- */

/** Do XML patří jen text; `&` a `<` v názvu výdejního místa by dokument rozbily. */
function esc(value: string | number): string {
  return String(value ?? '')
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function elems(fields: Record<string, string | number | undefined | null>): string {
  return Object.entries(fields)
    .filter(([, value]) => value !== undefined && value !== null && String(value) !== '')
    .map(([name, value]) => `<${name}>${esc(value as any)}</${name}>`)
    .join('');
}

/** Hodnota prvku kdekoli v dokumentu — odpovědi jsou mělké a bez jmenných prostorů. */
export function pick(xml: string, name: string): string {
  const match = xml.match(new RegExp(`<${name}[^>]*>([\\s\\S]*?)</${name}>`, 'i'));
  return match ? match[1].trim() : '';
}

/**
 * Chyba tak, jak ji řekla Zásilkovna.
 *
 * Skládá se z obecné věty a z rozpisu kolonek — právě ten druhý je to
 * užitečné („addressId: pobočka neexistuje"). Naše vlastní shrnutí by z toho
 * udělalo „nepovedlo se" a rozdíl mezi špatným místem a chybějícím telefonem
 * by zmizel.
 */
function faultOf(xml: string): string {
  const general = pick(xml, 'string') || pick(xml, 'fault') || 'Zásilkovna odpověď nevysvětlila.';
  /*
   * Dvojice „kolonka: co je s ní". Hledá se jedním vzorem, ne dvěma kroky:
   * rozpis je `<fault><name>…</name><fault>…</fault></fault>`, tedy prvek
   * uvnitř stejnojmenného prvku, a hledání „od fault do fault" se na téhle
   * vnořenosti utrhne uprostřed.
   */
  const details = [...xml.matchAll(/<name>([\s\S]*?)<\/name>\s*<fault>([\s\S]*?)<\/fault>/gi)]
    .map(one => `${one[1].trim()}: ${one[2].trim()}`)
    .filter(one => one.length > 2);
  return details.length ? `${general} (${details.join('; ')})` : general;
}

async function call(method: string, body: string): Promise<string> {
  const fetcher: typeof fetch = (net as any)?.fetch ?? fetch;
  const xml = `<?xml version="1.0" encoding="utf-8"?>\n<${method}>${body}</${method}>`;
  const res = await fetcher(ENDPOINT, {
    method: 'POST',
    headers: { 'Content-Type': 'text/xml; charset=utf-8' },
    body: xml,
    signal: AbortSignal.timeout(60_000)
  });
  const text = await res.text();
  if (!res.ok) throw new Error(`Zásilkovna odpověděla HTTP ${res.status}.`);
  if (/<status>\s*fault\s*<\/status>/i.test(text)) throw new Error(faultOf(text));
  return text;
}

/* ---------- zásilky ---------- */

/** Co už je založené — druhé založení téže objednávky by znamenalo dva balíky. */
function schema(): void {
  getDb().exec(PACKETA_SQL);
  /* Dopravce zásilky (na adresu, cizí výdejna) — jeho štítek se tiskne jinak */
  const sloupce = getDb().prepare('PRAGMA table_info(packeta_packets)').all() as any[];
  if (!sloupce.some(c => c.name === 'carrier_id')) getDb().exec("ALTER TABLE packeta_packets ADD COLUMN carrier_id TEXT NOT NULL DEFAULT ''");
}

export function packetsFor(codes: string[], zeSledovani = false): PacketaPacket[] {
  schema();
  if (codes.length === 0) return [];
  if (zeSledovani) {
    /*
     * Zásilky založené mimo aplikaci (modul e-shopu, klientská sekce):
     * číslo zásilky je ve sledovacím čísle objednávky — „Z 123 4567 890"
     * je zásilka 1234567890. Dopravce neznáme, štítek se zkusí jeho
     * a jinak Zásilkovny.
     */
    const zname = packetsFor(codes);
    const chybi = codes.filter(c => !zname.some(p => p.code === c));
    if (!chybi.length) return zname;
    const rows = getDb().prepare(`SELECT code, tracking FROM shop_orders WHERE code IN (${chybi.map(() => '?').join(',')})`).all(...chybi) as any[];
    for (const r of rows) {
      const m = /^Z?\s*((?:\d\s*){10})$/i.exec(String(r.tracking ?? '').trim());
      if (m) zname.push({ code: String(r.code), packetId: m[1].replace(/\s+/g, ''), barcode: String(r.tracking), at: '', carrierId: '?' });
    }
    return zname;
  }
  const marks = codes.map(() => '?').join(',');
  return (getDb().prepare(
    `SELECT code, packet_id, barcode, created_at, carrier_id FROM packeta_packets WHERE code IN (${marks})`
  ).all(...codes) as any[]).map(row => ({
    code: String(row.code), packetId: String(row.packet_id),
    barcode: String(row.barcode), at: String(row.created_at), carrierId: String(row.carrier_id ?? '')
  }));
}

function remember(code: string, packetId: string, barcode: string, carrierId = ''): void {
  schema();
  getDb().prepare(
    `INSERT INTO packeta_packets (code, packet_id, barcode, created_at, carrier_id) VALUES (?,?,?,?,?)
     ON CONFLICT(code) DO UPDATE SET packet_id = excluded.packet_id, barcode = excluded.barcode, carrier_id = excluded.carrier_id`
  ).run(code, packetId, barcode, new Date().toISOString(), carrierId);
  /* Sledovací číslo k objednávce (okno Sledování, import do Upgates) */
  void import('./sledovani').then(m => m.zaznamenej(code, 'zasilkovna', barcode || `Z${packetId}`, 'api')).catch(() => {});
}

/**
 * Stav zásilky (`packetStatus`): kód stavu, jeho anglický název (`codeText`)
 * a česká hláška (`statusText`). `null`, když Zásilkovna zásilku nezná.
 */
export async function stavZasilky(packetId: string): Promise<{ kod: number; kodText: string; text: string; kdy: string; dopravce: string } | null> {
  const id = String(packetId ?? '').replace(/\D/g, '');
  if (!id) return null;
  let answer = '';
  try {
    answer = await call('packetStatus', `<apiPassword>${esc(password())}</apiPassword><packetId>${esc(id)}</packetId>`);
  } catch (e: any) {
    if (/packetid|not found|neexist/i.test(String(e?.message ?? ''))) return null;
    throw e;
  }
  const result = pick(answer, 'result') || answer;
  const kod = Number(pick(result, 'statusCode'));
  return {
    kod: Number.isFinite(kod) ? kod : 0,
    kodText: pick(result, 'codeText'),
    text: pick(result, 'statusText'),
    kdy: pick(result, 'dateTime'),
    dopravce: pick(result, 'carrierName')
  };
}

/** Ulice a číslo domu („Dlouhá 12/3a" → „Dlouhá", „12/3a") */
export function rozdelUlici(text: string): { ulice: string; cislo: string } {
  const t = text.replace(/\s+/g, ' ').trim();
  const m = /^(.*\D)\s+(\d+[\w]*(?:\s*[/-]\s*\d*[\w]*)?)$/.exec(t);
  return m ? { ulice: m[1].trim(), cislo: m[2].replace(/\s+/g, '') } : { ulice: t, cislo: '' };
}

/** Váha v kilogramech; feed ji vede v gramech. */
function weightOf(order: any, setup: PacketaSetup): number | undefined {
  const grams = Number(order?.weight) || 0;
  if (grams > 0) return Math.round(grams) / 1000;
  return setup.defaultWeight || undefined;
}

function addressOf(raw: string | null): any {
  if (!raw) return null;
  try { return JSON.parse(raw); } catch { return null; }
}

/**
 * Založí zásilky k objednávkám.
 *
 * Jde se po jedné, ne najednou: API zakládá po jedné a hlavně — když jedna
 * objednávka spadne na chybějícím čísle výdejny, ostatní musí projít. Vrací
 * se obojí, co vzniklo i co ne a proč.
 */
/**
 * Text do poznámky zásilky.
 *
 * Zásilkovna má na tohle jedno pole a dlouhý text neunese. Pokyn zákazníka
 * jde první — když se něco useká, ať je to obsah, ne „nechte u sousedů".
 */
export function packetNote(customer: string, content: string, limit = 128): string {
  const parts = [shortNote(customer, limit), content].filter(Boolean);
  return shortNote(parts.join(' • '), limit);
}

export async function createPackets(
  codes: string[], notes: { code: string; text: string }[] = []
): Promise<PacketaResult> {
  const setup = packetaSetup();
  // Schvaluje se každá poznámka zvlášť — jedna může být pokyn kurýrovi, druhá vzkaz nám
  const allowed = approvedNotes(notes, setup.noteLimit);
  const pass = password();
  schema();

  const marks = codes.map(() => '?').join(',');
  const radky = codes.length === 0 ? [] : getDb().prepare(
    `SELECT code, market, name, email, phone, currency, total, shipment, payment, note,
            pickup_id, pickup_name, weight, items_json, billing_json, postal_json, updated_at, created_at
     FROM shop_orders WHERE code IN (${marks}) ORDER BY code`
  ).all(...codes) as any[];
  /* Tatáž objednávka ze dvou feedů = jedna zásilka */
  const orders = jednou(radky);
  const dvoji = sporne(radky);

  const done = new Map(packetsFor(codes).map(one => [one.code, one]));
  const created: PacketaPacket[] = [];
  const failed: { code: string; reason: string }[] = [];

  for (const order of orders) {
    const code = String(order.code ?? '');
    const shipment = String(order.shipment ?? '');
    /* Který dopravce a jak: ruční přiřazení v okně Dopravci, typ z Upgates, název */
    const pozn = rozpoznej(shipment);
    if (pozn.dopravce !== 'zasilkovna') {
      failed.push({ code, reason: `jiný dopravce (${shipment || 'neuvedený'})` });
      continue;
    }
    const zpusob = pozn.prirazeni?.zpusob ?? 'auto';
    const carrierId = String(pozn.prirazeni?.carrierId ?? '').trim();
    // Podruhé už ne — z jedné objednávky by byly dva balíky
    const already = done.get(code);
    if (already?.packetId) { created.push(already); continue; }
    if (dvoji.has(code)) { failed.push({ code, reason: SPORNE }); continue; }

    const where = addressOf(order.postal_json) ?? addressOf(order.billing_json);
    const name = String(where?.name ?? order.name ?? '').trim();
    const space = name.lastIndexOf(' ');
    const items: ShopOrderItem[] = (() => {
      try { return JSON.parse(order.items_json ?? '[]'); } catch { return []; }
    })();

    const cod = /dob[íi]rk|cash\s*on|nachnahme/i.test(String(order.payment ?? ''))
      ? Math.round((Number(order.total) || 0) * 100) / 100
      : 0;

    const pickup = String(order.pickup_id ?? '').trim();
    /*
     * Kam zásilka jede:
     *  - výdejní místo Zásilkovny: `addressId` = číslo místa z feedu,
     *  - na adresu: `addressId` = ID dopravce Zásilkovny (u zahraničí
     *    jiný dopravce pro každou zemi) a adresa příjemce,
     *  - výdejna cizího dopravce: `addressId` = ID dopravce
     *    a `carrierPickupPoint` = kód místa z feedu.
     * Bez čísla výdejny se zásilka nezaloží. Dohledat místo podle názvu
     * by šlo, ale spletený název znamená balík v jiném městě.
     */
    const kam: 'vydejna' | 'adresa' | 'vydejnaDopravce' = zpusob === 'auto'
      ? (pickup || String(order.pickup_name ?? '').trim() ? 'vydejna' : 'adresa')
      : zpusob;
    const toAddress = kam === 'adresa';
    if (kam !== 'adresa' && !pickup) {
      failed.push({ code, reason: order.pickup_name ? `výdejní místo „${order.pickup_name}" nemá ve feedu své číslo` : 'objednávka nemá číslo výdejního místa' });
      continue;
    }
    if ((kam === 'adresa' || kam === 'vydejnaDopravce') && !carrierId) {
      failed.push({ code, reason: `u dopravy „${shipment}" chybí dopravce Zásilkovny (ID) — doplň ho v okně Dopravci` });
      continue;
    }
    if (toAddress && !(where?.street && where?.city && where?.zip)) {
      failed.push({ code, reason: 'objednávka nemá úplnou doručovací adresu' });
      continue;
    }
    /* Číslo domu zvlášť — někteří dopravci ho tak chtějí; Zásilkovna si zbytek rozdělí sama */
    const ulice = toAddress ? rozdelUlici(String(where.street)) : null;

    const attributes = elems({
      number: code,
      name: space > 0 ? name.slice(0, space) : name,
      surname: space > 0 ? name.slice(space + 1) : '',
      company: where?.company ?? '',
      email: String(order.email ?? ''),
      phone: String(order.phone ?? ''),
      addressId: kam === 'vydejna' ? pickup : carrierId,
      carrierPickupPoint: kam === 'vydejnaDopravce' ? pickup : undefined,
      street: ulice ? ulice.ulice : undefined,
      houseNumber: ulice?.cislo || undefined,
      city: toAddress ? where.city : undefined,
      zip: toAddress ? String(where.zip).replace(/\s+/g, '') : undefined,
      currency: String(order.currency ?? 'CZK'),
      cod: cod || undefined,
      value: Math.round((Number(order.total) || 0) * 100) / 100,
      /*
       * Váha z feedu, ne paušál. E-shop ji počítá z položek a posílá
       * v gramech; paušál se použije, jen když ji feed nemá — u zásilky
       * s pěti kravatami by 0,5 kg neseděla.
       */
      weight: weightOf(order, setup),
      eshop: setup.eshop,
      /*
       * Poznámka u zásilky. Zásilkovna má jediné takové pole, takže se do
       * něj skládá obojí: napřed poznámka zákazníka (je to pokyn, podle
       * kterého se jedná), pak obsah zásilky. Delší text jejich pole
       * neunese, proto se to zkracuje.
       */
      note: packetNote(allowed.get(code) ?? '', contentOf(items), setup.noteLimit)
    });

    try {
      const answer = await call('createPacket',
        `<apiPassword>${esc(pass)}</apiPassword><packetAttributes>${attributes}</packetAttributes>`);
      const packetId = pick(answer, 'id');
      const barcode = pick(answer, 'barcode') || pick(answer, 'barcodeText');
      if (!packetId) throw new Error('Zásilkovna nevrátila číslo zásilky.');
      remember(code, packetId, barcode, kam === 'vydejna' ? '' : carrierId);
      created.push({ code, packetId, barcode, at: new Date().toISOString(), carrierId: kam === 'vydejna' ? '' : carrierId });
    } catch (e: any) {
      failed.push({ code, reason: String(e?.message ?? e) });
    }
  }

  return { created, failed, skipped: codes.length - orders.length };
}

/** Štítek jedné zásilky ve zvolené velikosti (A6, A7, A8 — jeden štítek na stránku) */
async function stitekZasilky(pass: string, packetId: string, velikost: string): Promise<Buffer> {
  const answer = await call('packetLabelPdf',
    `<apiPassword>${esc(pass)}</apiPassword><packetId>${esc(packetId)}</packetId>`
    + `<format>${esc(`${velikost} on ${velikost}`)}</format><offset>0</offset>`);
  const base64 = pick(answer, 'result');
  if (!base64) throw new Error('Zásilkovna štítek nevrátila.');
  const pdf = Buffer.from(base64.replace(/\s+/g, ''), 'base64');
  if (pdf.subarray(0, 4).toString('latin1') !== '%PDF') throw new Error('To, co přišlo místo štítku, není PDF.');
  return pdf;
}

/** Štítek cizího dopravce: nejdřív jeho číslo zásilky, pak jeho štítek (A6) */
async function stitekDopravce(pass: string, packetId: string): Promise<Buffer> {
  const cislo = pick(await call('packetCourierNumber',
    `<apiPassword>${esc(pass)}</apiPassword><packetId>${esc(packetId)}</packetId>`), 'result');
  if (!cislo) throw new Error('dopravce nevrátil číslo zásilky');
  const answer = await call('packetCourierLabelPdf',
    `<apiPassword>${esc(pass)}</apiPassword><packetId>${esc(packetId)}</packetId><courierNumber>${esc(cislo)}</courierNumber>`);
  const pdf = Buffer.from(pick(answer, 'result').replace(/\s+/g, ''), 'base64');
  if (pdf.subarray(0, 4).toString('latin1') !== '%PDF') throw new Error('štítek dopravce není PDF');
  return pdf;
}

/**
 * Štítky k založeným zásilkám — uložit k objednávkám a vytisknout.
 *
 * Štítky se berou po jednom (A6, A7 nebo A8 podle nastavení tiskárny) —
 * každý se uloží k objednávce a na arch A4 nebo na roli je skládá
 * aplikace sama, od prvního volného místa na načatém archu. Menší
 * štítek Zásilkovna u některých zásilek odmítne (dopravci mimo síť chtějí
 * od června 2023 jen A6) — u těch se vezme A6.
 */
export async function labelsPdf(codes: string[], volby: { start?: number; tisknout?: boolean } = {}):
  Promise<{ file: string | null; count: number; missing: string[]; printed: number; note: string; vysledek: TiskVysledek | null }> {
  const pass = password();
  const packets = packetsFor(codes, true).filter(one => one.packetId);
  const missing = codes.filter(code => !packets.some(one => one.code === code));
  if (packets.length === 0) return { file: null, count: 0, missing, printed: 0, note: '', vysledek: null };

  const tisk = await import('./tisk');
  const stitky = await import('./stitky');
  const velikost = tisk.nastaveni().dopravci.zasilkovna.velikost;
  const pdfs: Buffer[] = [];
  const hotove: string[] = [];
  const chyby: string[] = [];
  for (const one of packets) {
    try {
      let pdf: Buffer;
      /*
       * Zásilka přes cizího dopravce (na adresu, do zahraničí): štítek
       * toho dopravce, jinak by ho depo přelepovalo. Když ho dopravce
       * přes API nedává, vezme se štítek Zásilkovny A6.
       */
      const cizi = one.carrierId ? await stitekDopravce(pass, one.packetId).catch(() => null) : null;
      if (cizi) pdf = cizi;
      else try { pdf = await stitekZasilky(pass, one.packetId, one.carrierId ? 'A6' : velikost); } catch (e) {
        if (velikost === 'A6' || one.carrierId) throw e;
        pdf = await stitekZasilky(pass, one.packetId, 'A6');
      }
      stitky.ulozStitek(one.code, 'zasilkovna', pdf, { cislo: one.barcode, zdroj: 'api' });
      pdfs.push(pdf);
      hotove.push(one.code);
    } catch (e: any) {
      chyby.push(`${one.code}: ${e?.message ?? e}`);
    }
  }
  if (!pdfs.length) throw new Error(`Zásilkovna štítky nevrátila — ${chyby[0] ?? 'neznámý důvod'}`);
  if (volby.tisknout === false) return { file: null, count: hotove.length, missing, printed: 0, note: chyby.join(' · '), vysledek: null };
  const out = await tisk.vytiskni(await spojPdf(pdfs), `Zásilkovna ${hotove.length}×`, hotove, { dopravce: 'zasilkovna', start: volby.start, rozlozeni: '1' });
  const note = [out.poznamka, chyby.length ? `Bez štítku: ${chyby.join(' · ')}` : ''].filter(Boolean).join(' ');
  return { file: out.soubor, count: hotove.length, missing, printed: out.vytisknuto, note, vysledek: out };
}

/** Víc PDF do jednoho (stránky za sebou) */
export async function spojPdf(pdfs: Buffer[]): Promise<Buffer> {
  if (pdfs.length === 1) return pdfs[0];
  const { PDFDocument } = await import('pdf-lib');
  const out = await PDFDocument.create();
  for (const one of pdfs) {
    const doc = await PDFDocument.load(one, { ignoreEncryption: true });
    (await out.copyPages(doc, doc.getPageIndices())).forEach(p => out.addPage(p));
  }
  return Buffer.from(await out.save());
}

/**
 * Založit zásilky a vytisknout štítky v jednom — na pozadí.
 */
export async function sendAndPrint(codes: string[], notes: { code: string; text: string }[] = []):
  Promise<PacketaResult & { printed: number; file: string | null; note: string }> {
  const res = await createPackets(codes, notes);
  if (!res.created.length) return { ...res, printed: 0, file: null, note: '' };
  const labels = await labelsPdf(res.created.map(one => one.code));
  return { ...res, printed: labels.printed, file: labels.file, note: labels.note };
}

/** Ověření hesla — nejlevnější dotaz, jaký API má. */
export async function testPacketa(): Promise<string> {
  const pass = password();
  await call('senderGetReturnRouting', `<apiPassword>${esc(pass)}</apiPassword><senderLabel>${esc(packetaSetup().eshop)}</senderLabel>`);
  return 'Heslo platí a Zásilkovna odpovídá.';
}

export const __test = { packetNote, pick, faultOf, elems, esc, weightOf };
