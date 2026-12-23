/**
 * Který dopravce veze kterou objednávku.
 *
 * Patrik (23. 12.): „aplikace nepozná některé dopravce.. někteří zahraniční
 * jsou vlastně zásilkovna, někteří třeba balíkovo je zase ppl.. musí
 * poznat co je co".
 *
 * Název dopravy v e-shopu o dopravci často nic neříká („Doručení na adresu
 * – Slovensko" jede Zásilkovnou, „Balíkovo" je výdejní síť, kam vozí PPL).
 * Rozhoduje proto, v tomhle pořadí:
 *
 *  1. **ruční přiřazení** v okně Dopravci (u Zásilkovny i způsob: výdejní
 *     místo, na adresu přes jejího dopravce, výdejna cizího dopravce),
 *  2. **typ dopravy z Upgates** (API `shipments`: zasilkovna, ppl,
 *     balikovna…), když je API nastavené,
 *  3. **název** — vlastní vzor z nastavení dopravce a vestavěná slova
 *     (Zásilkovna, Packeta, Z-Box; PPL, Balíkovo; Balíkovna).
 *
 * Co se nepozná, se ukáže v okně Dopravci jako nepřiřazené — hádat
 * dopravce znamená poslat balík jinou firmou.
 */
import { getDb, getSetting, setSetting } from './db';
import type { DopravceId } from '../shared/tisk';
import type { DopravaPrirazeni, DopravaRadek, PacketaDopravce } from '../shared/types';

const KLIC = 'dopravaPrirazeni';
const UPGATES = 'upgatesDopravy';
const PACKETA = 'packetaDopravci';

/** Vestavěná slova v názvu dopravy */
export const VESTAVENE: { id: DopravceId; vzor: RegExp }[] = [
  { id: 'zasilkovna', vzor: /z[aá]silkovn|packeta|z-?box\b|zbox/i },
  { id: 'balikovna', vzor: /bal[ií]kovn/i },
  { id: 'ppl', vzor: /\bppl\b|bal[ií]kovo\b/i }
];

/** Typ dopravy v Upgates (ShipmentType) → dopravce v aplikaci */
const Z_UPGATES: Record<string, DopravceId> = { zasilkovna: 'zasilkovna', packeta: 'zasilkovna', ppl: 'ppl', balikovna: 'balikovna' };

export const klic = (nazev: string) => String(nazev ?? '').replace(/\s+/g, ' ').trim().toLowerCase();

function cti<T>(k: string, vychozi: T): T {
  try { const v = JSON.parse(getSetting(k, '') || 'null'); return v ?? vychozi; } catch { return vychozi; }
}

export function prirazeni(): Record<string, DopravaPrirazeni> {
  return cti<Record<string, DopravaPrirazeni>>(KLIC, {});
}

export function ulozPrirazeni(nazev: string, p: DopravaPrirazeni | null): Record<string, DopravaPrirazeni> {
  const m = prirazeni();
  if (p && ['zasilkovna', 'ppl', 'balikovna', 'jiny'].includes(p.dopravce)) {
    m[klic(nazev)] = {
      dopravce: p.dopravce,
      ...(p.dopravce === 'zasilkovna' ? {
        zpusob: (['auto', 'vydejna', 'adresa', 'vydejnaDopravce'] as const).includes(p.zpusob as any) ? p.zpusob : 'auto',
        carrierId: String(p.carrierId ?? '').replace(/\D+/g, ''),
        carrierNazev: String(p.carrierNazev ?? '').slice(0, 80)
      } : {})
    };
  } else delete m[klic(nazev)];
  setSetting(KLIC, JSON.stringify(m));
  return m;
}

/* ---------- Upgates: typ dopravy ---------- */

interface UpgatesDoprava { code: string; type: string; nazvy: string[] }

function upgatesDopravy(): { at: string; dopravy: UpgatesDoprava[] } {
  return cti(UPGATES, { at: '', dopravy: [] as UpgatesDoprava[] });
}

/** Typ dopravy z Upgates podle názvu (v kterémkoli jazyce) */
export function typZUpgates(nazev: string): string {
  const k = klic(nazev);
  const hit = upgatesDopravy().dopravy.find(d => d.nazvy.some(n => klic(n) === k));
  return hit?.type ?? '';
}

/**
 * Načte druhy dopravy z Upgates API (`GET /api/v2/shipments`) — typ
 * a názvy ve všech jazycích. Bez nastaveného API se nic neděje.
 */
export async function nactiZUpgates(): Promise<{ pocet: number; poznamka: string }> {
  const up = await import('./upgates');
  if (!up.upgatesConfigured()) return { pocet: 0, poznamka: 'Upgates API není nastavené — dopravci se poznají podle názvu.' };
  const dopravy: UpgatesDoprava[] = [];
  for (let strana = 1; strana <= 20; strana++) {
    const data = await up.upgatesFetch(`/api/v2/shipments?page=${strana}`);
    const list: any[] = Array.isArray(data?.shipments) ? data.shipments : Array.isArray(data) ? data : [];
    for (const s of list) {
      const nazvy = (Array.isArray(s?.descriptions) ? s.descriptions : []).map((d: any) => String(d?.name ?? '')).filter(Boolean);
      dopravy.push({ code: String(s?.code ?? ''), type: String(s?.type ?? ''), nazvy });
    }
    const stran = Number(data?.number_of_pages ?? data?.pages ?? 1) || 1;
    if (strana >= stran || !list.length) break;
  }
  setSetting(UPGATES, JSON.stringify({ at: new Date().toISOString(), dopravy }));
  return { pocet: dopravy.length, poznamka: `Z Upgates načteno ${dopravy.length} druhů dopravy.` };
}

/* ---------- rozpoznání ---------- */

/** Vlastní vzory z nastavení dopravců („Poznám podle názvu dopravy") */
function vlastniVzory(): { id: DopravceId; vzor: RegExp }[] {
  const out: { id: DopravceId; vzor: RegExp }[] = [];
  const pridej = (id: DopravceId, k: string) => {
    const v = cti<any>(k, {})?.carrier;
    if (typeof v === 'string' && v.trim()) { try { out.push({ id, vzor: new RegExp(v, 'i') }); } catch { /* neplatný vzor */ } }
  };
  pridej('zasilkovna', 'packetaSetup');
  pridej('balikovna', 'balikovnaSetup');
  pridej('ppl', 'pplSetup');
  return out;
}

/** Návrh bez ručního přiřazení: Upgates, pak název */
export function navrh(nazev: string): DopravaRadek['navrh'] {
  const typ = typZUpgates(nazev);
  if (typ && Z_UPGATES[typ]) return { dopravce: Z_UPGATES[typ], zdroj: 'upgates', typUpgates: typ };
  for (const r of [...vlastniVzory(), ...VESTAVENE]) if (r.vzor.test(nazev)) return { dopravce: r.id, zdroj: 'nazev', ...(typ ? { typUpgates: typ } : {}) };
  return { dopravce: null, zdroj: '', ...(typ ? { typUpgates: typ } : {}) };
}

/**
 * Dopravce podle názvu dopravy objednávky. `prirazeni` je ruční
 * nastavení (u Zásilkovny se z něj bere způsob a ID dopravce).
 */
export function rozpoznej(nazev: string): { dopravce: DopravceId | null; zdroj: 'rucne' | 'upgates' | 'nazev' | ''; prirazeni: DopravaPrirazeni | null } {
  const p = prirazeni()[klic(nazev)] ?? null;
  if (p) return { dopravce: p.dopravce === 'jiny' ? null : p.dopravce, zdroj: 'rucne', prirazeni: p };
  if (!String(nazev ?? '').trim()) return { dopravce: null, zdroj: '', prirazeni: null };
  const n = navrh(nazev);
  return { dopravce: n.dopravce, zdroj: n.zdroj, prirazeni: null };
}

export const dopravceDopravy = (nazev: string): DopravceId | null => rozpoznej(nazev).dopravce;

/** Dopravce objednávky podle jejího kódu */
export function dopravceObjednavky(code: string): DopravceId | null {
  const r = getDb().prepare('SELECT shipment FROM shop_orders WHERE code = ?').get(code) as any;
  return r ? dopravceDopravy(String(r.shipment ?? '')) : null;
}

/** Druhy dopravy z objednávek (za rok) i z Upgates — pro okno Dopravci */
export function seznam(): DopravaRadek[] {
  const od = new Date(Date.now() - 365 * 86_400_000).toISOString();
  let rows: any[] = [];
  try {
    rows = getDb().prepare(
      `SELECT shipment AS nazev, COUNT(*) AS pocet, SUM(CASE WHEN pickup_id <> '' THEN 1 ELSE 0 END) AS sMistem,
              GROUP_CONCAT(DISTINCT market) AS trhy
       FROM shop_orders WHERE shipment <> '' AND (created_at = '' OR created_at >= ?) GROUP BY shipment ORDER BY pocet DESC`
    ).all(od) as any[];
  } catch { rows = []; }
  const m = prirazeni();
  const out: DopravaRadek[] = rows.map(r => ({
    nazev: String(r.nazev), pocet: Number(r.pocet) || 0, sMistem: Number(r.sMistem) || 0,
    trhy: String(r.trhy ?? '').split(',').filter(Boolean),
    navrh: navrh(String(r.nazev)), prirazeni: m[klic(String(r.nazev))] ?? null
  }));
  /* Druhy dopravy z Upgates, které zatím žádná objednávka nemá */
  const videne = new Set(out.map(o => klic(o.nazev)));
  for (const d of upgatesDopravy().dopravy) {
    const nazev = d.nazvy[0];
    if (!nazev || d.nazvy.some(n => videne.has(klic(n)))) continue;
    videne.add(klic(nazev));
    out.push({ nazev, pocet: 0, sMistem: 0, trhy: [], navrh: navrh(nazev), prirazeni: m[klic(nazev)] ?? null });
  }
  return out;
}

/* ---------- dopravci v síti Zásilkovny ---------- */

/**
 * Seznam dopravců Zásilkovny (feed `carrier.json`): ID se u zásilky na
 * adresu posílá místo čísla výdejny. Klíč API je prvních 16 znaků API
 * hesla. Drží se den — mění se zřídka.
 */
export async function packetaDopravci(obnovit = false): Promise<PacketaDopravce[]> {
  const ulozene = cti<{ at: string; list: PacketaDopravce[] }>(PACKETA, { at: '', list: [] });
  if (!obnovit && ulozene.list.length && Date.now() - Date.parse(ulozene.at || '0') < 86_400_000) return ulozene.list;
  const { decrypt } = await import('./secure');
  const raw = getSetting('packetaPassword', '');
  if (!raw) throw new Error('Chybí API heslo Zásilkovny — bez něj seznam dopravců nejde načíst. ID dopravce se dá napsat i ručně.');
  const klicApi = decrypt(raw).slice(0, 16);
  const res = await fetch(`https://pickup-point.api.packeta.com/v5/${encodeURIComponent(klicApi)}/carrier.json?lang=cs`, { signal: AbortSignal.timeout(20_000) });
  if (!res.ok) throw new Error(`Seznam dopravců Zásilkovny nejde načíst (HTTP ${res.status}). ID dopravce se dá napsat i ručně.`);
  const data: any = await res.json();
  const pole: any[] = Array.isArray(data) ? data : Array.isArray(data?.carriers) ? data.carriers : [];
  const ano = (v: unknown) => v === true || v === 'true' || v === 1 || v === '1';
  const list: PacketaDopravce[] = pole.filter(c => c && c.id && (c.available === undefined || ano(c.available)))
    .map(c => ({ id: String(c.id), nazev: String(c.name ?? c.id), zeme: String(c.country ?? '').toUpperCase(), vydejny: ano(c.pickupPoints), stitekApi: ano(c.apiAllowed) }))
    .sort((a, b) => a.zeme.localeCompare(b.zeme) || a.nazev.localeCompare(b.nazev));
  setSetting(PACKETA, JSON.stringify({ at: new Date().toISOString(), list }));
  return list;
}

export const __test = { VESTAVENE, klic };
