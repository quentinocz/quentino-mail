/**
 * Odznaky u dopravců v košíku e-shopu.
 *
 * Patrik (18. 12.): „přidat nějaký badge k jednotlivým dopravcům, například
 * garance doručení do Vánoc… možnost vytvořit více různých badge a nastavit,
 * u kterých dopravců zobrazovat".
 *
 * Odznaky jedou stejnou cestou jako ostatní Texty na webu: aplikace je
 * vystaví do veřejného souboru s plánem a skript v hlavičce e-shopu je na
 * stránce dopravy (/shipment) vloží pod název dopravce. Rozhoduje se
 * v prohlížeči, takže aplikace nemusí běžet, když má odznak začít nebo
 * skončit.
 *
 * ## Odkud se bere seznam dopravců
 *
 * Upgates ho veřejně nevydává. Dopravce na stránce dopravy ale nese
 * `data-shipment_id` — číslo dopravy v administraci, stejné ve všech
 * jazycích. Seznam se proto čte z HTML té stránky: vestavěný je z české
 * stránky (18. 12.) a další země se přidají vložením jejich stránky.
 * Podle čísla se odznak na webu najde spolehlivě i tam, kde se dopravce
 * jmenuje jinak („Zásilkovna Výdajné miesto").
 */
import crypto from 'crypto';
import { getSetting, setSetting } from './db';
import { czMs } from './webtexts';
import { BADGE_LOOKS } from '../shared/webbadges';
import type { WebBadge, WebCarrier, WebText } from '../shared/types';

/**
 * Dopravy z administrace (Nastavení → Doprava, 18. 12. 2026). Země `cz` mají
 * ty, které byly na české stránce košíku. Aktuální seznam se dá kdykoli
 * načíst znovu tlačítkem v aplikaci.
 */
export const VESTAVENI_DOPRAVCI: WebCarrier[] = [
  { id: '1', name: 'Individuální doprava', typ: 'Individuální', cena: '0 CZK', countries: [],
    logo: '' },
  { id: '9', name: 'Česká pošta - Balík do ruky', typ: 'Česká pošta', cena: '0 CZK', countries: [],
    logo: '' },
  { id: '10', name: 'Česká pošta - Balík na poštu', typ: 'Česká pošta', cena: '0 CZK', countries: [],
    logo: '' },
  { id: '2', name: 'PPL', typ: 'Vlastní', cena: '99 CZK', countries: ['cz'],
    logo: 'https://quentino.s19.cdn-upgates.com/1/1680fbfb945966-ppl.svg' },
  { id: '21', name: 'PPL Parcelshop', typ: 'PPL', cena: '69 CZK', countries: ['cz'],
    logo: 'https://quentino.s19.cdn-upgates.com/1/1680fbfb945966-ppl.svg' },
  { id: '25', name: 'PPL ParcelBox', typ: 'PPL', cena: '69 CZK', countries: ['cz'],
    logo: 'https://quentino.s19.cdn-upgates.com/1/1680fbfb945966-ppl.svg' },
  { id: '44', name: 'PPL / DHL International', typ: 'Vlastní', cena: '220 CZK', countries: [],
    logo: 'https://quentino.s19.cdn-upgates.com/1/1680fbfb945966-ppl.svg' },
  { id: '45', name: 'PPL / DHL International', typ: 'Vlastní', cena: '250 CZK', countries: [],
    logo: 'https://quentino.s19.cdn-upgates.com/1/1680fbfb945966-ppl.svg' },
  { id: '46', name: 'PPL / DHL International', typ: 'Vlastní', cena: '280 CZK', countries: [],
    logo: 'https://quentino.s19.cdn-upgates.com/1/1680fbfb945966-ppl.svg' },
  { id: '47', name: 'PPL / DHL ParcelShop & ParcelBox', typ: 'PPL', cena: '200 CZK', countries: [],
    logo: 'https://quentino.s19.cdn-upgates.com/1/1680fbfb945966-ppl.svg' },
  { id: '48', name: 'PPL / DHL ParcelShop & ParcelBox', typ: 'PPL', cena: '180 CZK', countries: [],
    logo: 'https://quentino.s19.cdn-upgates.com/1/1680fbfb945966-ppl.svg' },
  { id: '22', name: 'Balíkovo', typ: 'PPL', cena: '130 CZK', countries: [],
    logo: 'https://quentino.s19.cdn-upgates.com/_cache/e/4/e4907c18aed5665e82391bada63e62d4-sps-balikovo-logo-horizontal-2-2.png' },
  { id: '16', name: 'Zásilkovna Výdejní místo', typ: 'Zásilkovna', cena: '99 CZK', countries: ['cz'],
    logo: 'https://quentino.s19.cdn-upgates.com/f/f680fbef6d8b19-red-zasilkovna.svg' },
  { id: '17', name: 'Zásilkovna Z-Box', typ: 'Zásilkovna', cena: '99 CZK', countries: ['cz'],
    logo: 'https://quentino.s19.cdn-upgates.com/f/f680fbef6d8b19-red-zasilkovna.svg' },
  { id: '19', name: 'Packeta', typ: 'Zásilkovna', cena: '129 CZK', countries: [],
    logo: 'https://quentino.s19.cdn-upgates.com/b/b680fbf46225fc-red-packeta.svg' },
  { id: '20', name: 'Packeta Z-Box', typ: 'Zásilkovna', cena: '129 CZK', countries: [],
    logo: 'https://quentino.s19.cdn-upgates.com/b/b680fbf46225fc-red-packeta.svg' },
  { id: '11', name: 'Balíkovna', typ: 'Balíkovna', cena: '79 CZK', countries: ['cz'],
    logo: 'https://quentino.s19.cdn-upgates.com/_cache/4/a/4aedb570544b1be7268b75f4fcc1cdf7-balikovna-rgb.png' },
  { id: '27', name: 'Hermes PaketShop (Packeta)', typ: 'Zásilkovna', cena: '149 CZK', countries: [],
    logo: 'https://quentino.s19.cdn-upgates.com/_cache/2/3/2303290f2b270256ecf3659c6314be68-hermes-group-logo.png' },
  { id: '31', name: 'Hermes Lieferung nach Hause (Packeta)', typ: 'Zásilkovna', cena: '169 CZK', countries: [],
    logo: 'https://quentino.s19.cdn-upgates.com/_cache/2/3/2303290f2b270256ecf3659c6314be68-hermes-group-logo.png' },
  { id: '52', name: 'An Post (Packeta)', typ: 'Zásilkovna', cena: '400 CZK', countries: [],
    logo: 'https://quentino.s19.cdn-upgates.com/g/g6ade357c6cec3-an-post-logo.svg' },
  { id: '53', name: 'FedEX Priority', typ: 'Zásilkovna', cena: '690 CZK', countries: [],
    logo: 'https://quentino.s19.cdn-upgates.com/_cache/1/2/12957d5f7b5fd081ed3b821a4b67a7b9-fedex-logo.png' },
  { id: '32', name: 'FoxPost Box', typ: 'Zásilkovna', cena: '99 CZK', countries: [],
    logo: 'https://quentino.s19.cdn-upgates.com/_cache/b/3/b3e968d8688e9084d122868ff6c5bf22-images.png' },
  { id: '51', name: 'PPL / DHL ParcelShop & ParcelBox', typ: 'PPL', cena: '199 CZK', countries: [],
    logo: 'https://quentino.s19.cdn-upgates.com/1/1680fbfb945966-ppl.svg' },
  { id: '33', name: 'DPD', typ: 'Zásilkovna', cena: '199 CZK', countries: [],
    logo: 'https://quentino.s19.cdn-upgates.com/_cache/9/9/991ef215bfb467a03c6b28f4de77fecc-dpd-logo-2015-svg.png' },
  { id: '34', name: 'Bartolini Box', typ: 'Zásilkovna', cena: '219 CZK', countries: [],
    logo: 'https://quentino.s19.cdn-upgates.com/o/o68cd7ddca188c-zasilkovna.svg' },
  { id: '35', name: 'Mondial Relay Box', typ: 'Zásilkovna', cena: '219 CZK', countries: [],
    logo: 'https://quentino.s19.cdn-upgates.com/_cache/3/0/306dfa359c6652a1278f89028e0fd365-mondial-relay-logo.png' },
  { id: '36', name: 'Speedy Box', typ: 'Zásilkovna', cena: '159 CZK', countries: [],
    logo: 'https://quentino.s19.cdn-upgates.com/o/o68cd7ddca188c-zasilkovna.svg' },
  { id: '37', name: 'Z-Box', typ: 'Zásilkovna', cena: '99 CZK', countries: [],
    logo: 'https://quentino.s19.cdn-upgates.com/o/o68cd7ddca188c-zasilkovna.svg' },
  { id: '41', name: 'Doručení poukazu emailem', typ: 'Vlastní', cena: '0 CZK', countries: [],
    logo: '' },
  { id: '43', name: 'Osobní odběr - Lipová 656, Markvartovice 747 14', typ: 'Vlastní', cena: '0 CZK', countries: ['cz'],
    logo: '' },
  { id: '38', name: 'InPost Paczkomaty Box / Poczta Polska', typ: 'Zásilkovna', cena: '169 CZK', countries: [],
    logo: 'https://quentino.s19.cdn-upgates.com/o/o68cd7ddca188c-zasilkovna.svg' }
];

const LOCAL = /^(\d{4})-(\d{2})-(\d{2})[T ](\d{2}):(\d{2})/;
const HEX = /^#[0-9a-f]{6}$/i;

function text(value: any): WebText {
  if (typeof value === 'string') return { cz: value.trim(), sk: '', en: '' };
  return {
    cz: String(value?.cz ?? '').trim().slice(0, 160),
    sk: String(value?.sk ?? '').trim().slice(0, 160),
    en: String(value?.en ?? '').trim().slice(0, 160)
  };
}
const filled = (t: WebText) => !!(t.cz || t.sk || t.en);
const cislo = (v: any, z: number, max: number) => {
  const n = Math.round(Number(v));
  return Number.isFinite(n) && n >= 1 && n <= max ? n : z;
};

/* ---------- dopravci ---------- */

function carrier(value: any): WebCarrier | null {
  const id = String(value?.id ?? '').replace(/[^0-9a-z_-]/gi, '').slice(0, 20);
  const name = String(value?.name ?? '').replace(/\s+/g, ' ').trim().slice(0, 120);
  if (!id || !name) return null;
  const logo = String(value?.logo ?? '').trim();
  return {
    id, name,
    logo: /^https:\/\//.test(logo) ? logo.slice(0, 400) : '',
    typ: String(value?.typ ?? '').replace(/\s+/g, ' ').trim().slice(0, 40),
    cena: String(value?.cena ?? '').replace(/\s+/g, ' ').trim().slice(0, 30),
    countries: [...new Set((Array.isArray(value?.countries) ? value.countries : [])
      .map((c: any) => String(c).toLowerCase().replace(/[^a-z]/g, '').slice(0, 3)).filter(Boolean))] as string[]
  };
}

export function listCarriers(): WebCarrier[] {
  const raw = getSetting('webCarriers', '')!;
  if (!raw) return VESTAVENI_DOPRAVCI.map(c => ({ ...c, countries: [...c.countries] }));
  try {
    const parsed = JSON.parse(raw);
    return (Array.isArray(parsed) ? parsed : []).map(carrier).filter(Boolean) as WebCarrier[];
  } catch {
    return VESTAVENI_DOPRAVCI.map(c => ({ ...c }));
  }
}

export function saveCarriers(list: any[]): WebCarrier[] {
  const seen = new Set<string>();
  const out: WebCarrier[] = [];
  for (const one of Array.isArray(list) ? list : []) {
    const c = carrier(one);
    if (!c || seen.has(c.id)) continue;
    seen.add(c.id);
    out.push(c);
  }
  setSetting('webCarriers', JSON.stringify(out));
  return out;
}

const entity = (t: string) => t
  .replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#0?39;/g, "'")
  .replace(/&lt;/g, '<').replace(/&gt;/g, '>');

/**
 * Dopravci z HTML stránky dopravy (zkopírované z prohlížeče).
 *
 * Každý řádek má zaškrtávátko s `data-shipment_id`, popisek `<label for>`
 * se jménem a obrázek s logem. Hledá se po řádcích tabulky, aby se logo
 * jednoho dopravce nepřipsalo sousedovi.
 */
export function carriersFromHtml(html: string): WebCarrier[] {
  const src = String(html ?? '');
  const admin = carriersFromAdmin(src);
  if (admin.length) return admin;
  const out: WebCarrier[] = [];
  const rows = src.split(/<tr\b/i).slice(1);
  for (const row of rows) {
    const tick = /<input\b[^>]*\bdata-shipment_id="([^"]+)"[^>]*>/i.exec(row);
    if (!tick) continue;
    const id = tick[1];
    const inputId = /\bid="([^"]+)"/i.exec(tick[0])?.[1] ?? '';
    const country = /\bdata-selected_country_id="([^"]+)"/i.exec(tick[0])?.[1] ?? '';
    const labelRe = new RegExp(`<label\\b[^>]*for="${inputId.replace(/[^\w-]/g, '')}"[^>]*>([\\s\\S]*?)</label>`, 'gi');
    let name = '';
    for (const m of row.matchAll(labelRe)) {
      const t = entity(m[1].replace(/<[^>]+>/g, '')).replace(/\s+/g, ' ').trim();
      if (t) { name = t; break; }
    }
    if (!name) name = entity(/\balt="([^"]+)"/i.exec(row)?.[1] ?? '').trim();
    const logo = /<img\b[^>]*\bsrc="(https:\/\/[^"]+)"/i.exec(row)?.[1] ?? '';
    const c = carrier({ id, name, logo, countries: country ? [country] : [] });
    if (c && !out.some(x => x.id === c.id)) out.push(c);
  }
  return out;
}

/**
 * Dopravy z tabulky v administraci (/setup/shop/shipment/). Řádek má
 * `data-row_id` = číslo dopravy (totéž, co `data-shipment_id` v košíku)
 * a odkaz na úpravu `edit-shipment/N/` — podle něj se odliší od jiných
 * tabulek na stránce (skupiny doprav).
 */
export function carriersFromAdmin(html: string): WebCarrier[] {
  const out: WebCarrier[] = [];
  for (const row of String(html ?? '').split(/<tr\b[^>]*\bdata-row_id="/i).slice(1)) {
    const id = row.split('"')[0];
    if (!/^\d+$/.test(id) || !row.includes(`edit-shipment/${id}/`)) continue;
    const col = (c: string) => {
      const m = new RegExp(`<td class="[^"]*\\bcol-${c}\\b[^"]*">([\\s\\S]*?)</td>`, 'i').exec(row);
      return m ? entity(m[1].replace(/<[^>]+>/g, '')).replace(/\s+/g, ' ').trim() : '';
    };
    const logo = /col-image_id[^>]*>\s*<div>\s*<img\b[^>]*\bsrc="(https:\/\/[^"]+)"/i.exec(row)?.[1] ?? '';
    const c = carrier({ id, name: col('name'), logo, typ: col('type'), cena: col('price'), countries: [] });
    if (c && !out.some(x => x.id === c.id)) out.push(c);
  }
  return out;
}

/**
 * Přidá dopravce z vložené stránky k seznamu. Známé číslo si nechá jméno
 * (mohlo se v aplikaci přejmenovat), jen se mu doplní země.
 */
export function mergeCarriersFromHtml(html: string): { carriers: WebCarrier[]; added: number; found: number } {
  const found = carriersFromHtml(html);
  if (!found.length) throw new Error('Ve stránce jsem žádné dopravce nenašel — vlož stránku Nastavení → Doprava z administrace, nebo krok 2 košíku.');
  const list = listCarriers();
  let added = 0;
  for (const c of found) {
    const known = list.find(x => x.id === c.id);
    if (known) {
      known.countries = [...new Set([...known.countries, ...c.countries])];
      if (c.logo) known.logo = c.logo;
      if (c.typ) known.typ = c.typ;
      if (c.cena) known.cena = c.cena;
    } else {
      list.push(c);
      added++;
    }
  }
  return { carriers: saveCarriers(list), added, found: found.length };
}

/* ---------- odznaky ---------- */

export function normalizeBadge(value: any): WebBadge {
  const look = value?.look in BADGE_LOOKS || value?.look === 'vlastni' ? value.look : 'vanoce';
  const zaklad = BADGE_LOOKS[look === 'vlastni' ? 'vanoce' : look as keyof typeof BADGE_LOOKS];
  const barva = (v: any, z: string) => (HEX.test(String(v ?? '')) ? String(v).toLowerCase() : z);
  const when = value?.when === 'termin' || value?.when === 'rocne' ? value.when : 'vzdy';
  const from = String(value?.from ?? '').trim();
  const to = String(value?.to ?? '').trim();
  return {
    id: String(value?.id ?? '') || crypto.randomUUID(),
    name: String(value?.name ?? '').trim().slice(0, 80),
    off: !!value?.off,
    text: text(value?.text),
    note: text(value?.note),
    look,
    bg: look === 'vlastni' ? barva(value?.bg, zaklad.bg) : zaklad.bg,
    fg: look === 'vlastni' ? barva(value?.fg, zaklad.fg) : zaklad.fg,
    carriers: [...new Set((Array.isArray(value?.carriers) ? value.carriers : []).map((c: any) => String(c)).filter(Boolean))] as string[],
    when,
    from: LOCAL.test(from) ? from.slice(0, 16) : '',
    to: LOCAL.test(to) ? to.slice(0, 16) : '',
    fromMs: LOCAL.test(from) ? czMs(from) : 0,
    // Konec je včetně své minuty, stejně jako u změn v plánu
    toMs: LOCAL.test(to) ? czMs(to, true) : 0,
    fromDay: cislo(value?.fromDay, 1, 31),
    fromMonth: cislo(value?.fromMonth, 12, 12),
    toDay: cislo(value?.toDay, 18, 31),
    toMonth: cislo(value?.toMonth, 12, 12)
  };
}

export function validateBadge(b: WebBadge): string {
  if (!filled(b.text)) return 'Odznak nemá text.';
  if (!b.carriers.length) return 'Vyber aspoň jednoho dopravce, u kterého se má odznak ukázat.';
  if (b.when === 'termin') {
    if (!b.from || !b.to) return 'U termínu vyplň začátek i konec.';
    if (!(b.toMs > b.fromMs)) return 'Konec musí být po začátku.';
  }
  return '';
}

export function listBadges(): WebBadge[] {
  const raw = getSetting('webTextsBadges', '')!;
  if (!raw) return [];
  try {
    const parsed = JSON.parse(raw);
    return (Array.isArray(parsed) ? parsed : []).map(normalizeBadge);
  } catch {
    return [];
  }
}

export function writeBadges(list: WebBadge[]): void {
  setSetting('webTextsBadges', JSON.stringify(list));
}

/** Termínový odznak, který skončil před víc než 60 dny, se v seznamu jen plete. */
export function pruneBadges(list: WebBadge[]): WebBadge[] {
  const limit = Date.now() - 60 * 86_400_000;
  return list.filter(b => b.when !== 'termin' || !b.toMs || b.toMs > limit);
}

/** Co z odznaků jde na web — jen zapnuté, vyplněné a ne prošlé. */
export function badgesForWeb(list: WebBadge[] = listBadges(), now = Date.now()): any[] {
  return list
    .filter(b => !b.off && !validateBadge(b) && !(b.when === 'termin' && b.toMs < now))
    .map(b => {
      const row: any = { id: b.id, text: b.text, bg: b.bg, fg: b.fg, carriers: b.carriers, when: b.when };
      if (filled(b.note)) row.note = b.note;
      if (b.look !== 'vlastni') row.look = b.look;
      if (b.when === 'termin') { row.fromMs = b.fromMs; row.toMs = b.toMs; }
      if (b.when === 'rocne') Object.assign(row, { fromDay: b.fromDay, fromMonth: b.fromMonth, toDay: b.toDay, toMonth: b.toMonth });
      return row;
    });
}

/**
 * Odznaky natažené z webu. Ve vystaveném souboru nejsou názvy ani vypnuté
 * odznaky — ty zůstanou z aplikace; ostatní se vezmou z webu (mohl je
 * vystavit druhý počítač).
 */
export function mergeBadgesFromWeb(rows: any[]): void {
  const mine = new Map(listBadges().map(b => [b.id, b]));
  const merged: WebBadge[] = [];
  const zWebu = new Set<string>();
  for (const row of Array.isArray(rows) ? rows : []) {
    if (!row?.id) continue;
    const m = mine.get(String(row.id));
    zWebu.add(String(row.id));
    merged.push(normalizeBadge({
      ...row,
      name: m?.name ?? '',
      look: row.look ?? 'vlastni',
      off: false,
      from: row.when === 'termin' && Number(row.fromMs) ? czLocalSafe(Number(row.fromMs)) : '',
      to: row.when === 'termin' && Number(row.toMs) ? czLocalSafe(Number(row.toMs)) : ''
    }));
  }
  // Vypnuté a ty, co ještě nebyly venku (např. prošlé), zůstávají z aplikace
  for (const b of mine.values()) if (!zWebu.has(b.id) && badgesForWeb([b]).length === 0) merged.push(b);
  writeBadges(pruneBadges(merged));
}

/** Pražský čas na minutu — opsaný z webtexts, aby se moduly nenačítaly kruhem při startu. */
function czLocalSafe(ms: number): string {
  const f = new Intl.DateTimeFormat('cs-CZ', {
    timeZone: 'Europe/Prague', year: 'numeric', month: '2-digit', day: '2-digit',
    hour: '2-digit', minute: '2-digit', hour12: false
  }).formatToParts(new Date(ms));
  const o: Record<string, string> = {};
  for (const p of f) if (p.type !== 'literal') o[p.type] = p.value;
  return `${o.year}-${o.month}-${o.day}T${o.hour === '24' ? '00' : o.hour}:${o.minute}`;
}
