/**
 * Publika — kdo už na e-shopu byl, co si prohlížel, co nechal v košíku.
 *
 * Patrik (2. 12.): „aby aplikace uměla sama vytvářet a nastavovat publika".
 * Remarketing je u e-shopu s doplňky nejlevnější prodej: člověk, který
 * nechal kšandy v košíku, je mnohem blíž nákupu než kdokoli nový. Aplikace
 * proto zná sadu publik, která má mít každý e-shop, ukáže, co v kterém
 * systému chybí, a na schválení je založí:
 *
 *  - **Google Analytics 4** (Admin API) — publikum z GA4 se samo sdílí do
 *    propojeného Google Ads, takže stačí založit jednou a funguje pro
 *    Nákupy, Vyhledávání i PMax. Pracuje s událostmi e-shopu (add_to_cart,
 *    purchase), což je přesnější než adresy stránek.
 *  - **Meta** — vlastní publika z pixelu (stejné události) a podobná
 *    publika (lookalike) ze zákazníků.
 *  - **Sklik** — retargetingové seznamy podle adres (Sklik události nezná).
 *
 * Publika se poznají podle jména („Quentino · Košík bez nákupu 30 d") —
 * když už v účtu jsou, nezakládají se znovu.
 */
import { getSetting, setSetting } from '../db';
import type { AdsAudienceKind, AdsConfig } from '../../shared/ads';
import * as gdata from '../ga4data';
import * as meta from './meta';
import * as sklik from './sklik';

export const PREFIX = 'Quentino · ';

export interface AudienceDef { kind: AdsAudienceKind; name: string; days: number; why: string }

/** Sada, kterou má mít každý e-shop — od nejcennějšího. */
export const STANDARD: AudienceDef[] = [
  { kind: 'cart', name: 'Košík bez nákupu', days: 30, why: 'Vložili zboží do košíku a nenakoupili — nejblíž nákupu, remarketing se tu vrací nejvíc.' },
  { kind: 'viewers', name: 'Prohlíželi produkty', days: 14, why: 'Dívali se na konkrétní produkty, ale nekoupili — připomenout přesně to zboží.' },
  { kind: 'visitors', name: 'Návštěvníci webu', days: 90, why: 'Všichni, kdo e-shop znají — širší připomenutí, např. před Vánoci.' },
  { kind: 'buyers', name: 'Zákazníci', days: 540, why: 'Už nakoupili — vyloučit z akvizice (neplatit za ty, kdo koupí i tak) a oslovit s doplňky.' },
  { kind: 'lookalike', name: 'Podobní zákazníkům 1 %', days: 0, why: 'Noví lidé podobní zákazníkům — nejlepší studené publikum na Metě.' }
];

/** Které druhy umí který systém. */
export const UMI: Record<'ga4' | 'meta' | 'sklik', AdsAudienceKind[]> = {
  ga4: ['cart', 'viewers', 'visitors', 'buyers'],
  meta: ['cart', 'viewers', 'visitors', 'buyers', 'lookalike'],
  sklik: ['cart', 'visitors']
};

export function jmeno(def: { name: string; days: number }): string {
  return `${PREFIX}${def.name}${def.days ? ` ${def.days} d` : ''}`;
}

/* ---------- GA4 ---------- */

const udalost = (eventName: string) => ({ eventFilter: { eventName } });
const klauzule = (clauseType: 'INCLUDE' | 'EXCLUDE', ...udalosti: string[]) => ({
  clauseType,
  simpleFilter: {
    scope: 'AUDIENCE_FILTER_SCOPE_ACROSS_ALL_SESSIONS',
    filterExpression: { andGroup: { filterExpressions: [{ orGroup: { filterExpressions: udalosti.map(udalost) } }] } }
  }
});

/** Tělo publika pro GA4 Admin API (v1alpha `properties/{id}/audiences`). */
export function ga4Telo(def: AudienceDef): any {
  const dny = Math.max(1, Math.min(540, def.days || 30));
  const zaklad = { displayName: jmeno(def), description: def.why.slice(0, 1000), membershipDurationDays: dny };
  switch (def.kind) {
    case 'cart': return { ...zaklad, exclusionDurationMode: 'EXCLUDE_TEMPORARILY', filterClauses: [klauzule('INCLUDE', 'add_to_cart'), klauzule('EXCLUDE', 'purchase')] };
    case 'viewers': return { ...zaklad, exclusionDurationMode: 'EXCLUDE_TEMPORARILY', filterClauses: [klauzule('INCLUDE', 'view_item'), klauzule('EXCLUDE', 'purchase')] };
    case 'visitors': return { ...zaklad, filterClauses: [klauzule('INCLUDE', 'page_view')] };
    case 'buyers': return { ...zaklad, filterClauses: [klauzule('INCLUDE', 'purchase')] };
    default: return null;
  }
}

async function ga4Seznam(propertyId: string): Promise<{ id: string; name: string }[]> {
  const json = await gdata.admin(`v1alpha/properties/${gdata.cisloSluzby(propertyId)}/audiences?pageSize=200`, { scope: gdata.SCOPE_READ });
  return (json?.audiences ?? []).map((one: any) => ({ id: String(one?.name ?? ''), name: String(one?.displayName ?? '') }));
}

/** Publika, která jsou ve všech vybraných službách (jinak se ukážou jako chybějící). */
async function ga4VeVsech(): Promise<{ id: string; name: string }[]> {
  const ids = gdata.vybraneSluzby(k => getSetting(k, '') || '');
  const seznamy = await Promise.all(ids.map(id => ga4Seznam(id)));
  if (!seznamy.length) return [];
  return seznamy[0].filter(a => seznamy.every(l => l.some(b => b.name === a.name)));
}

async function ga4Zaloz(propertyId: string, def: AudienceDef): Promise<string> {
  const body = ga4Telo(def);
  if (!body) throw new Error('Tohle publikum v Google Analytics založit nejde.');
  const json = await gdata.admin(`v1alpha/properties/${gdata.cisloSluzby(propertyId)}/audiences`, { body, scope: gdata.SCOPE_EDIT });
  return String(json?.name ?? '');
}

/* ---------- Meta ---------- */

/** Pixel a stránka Mety: z nastavení, jinak první z účtu. */
export async function metaPixelAStranka(cfg: AdsConfig): Promise<{ pixelId: string; pageId: string }> {
  let pixelId = cfg.meta.pixelId ?? '';
  let pageId = cfg.meta.pageId ?? '';
  if (!pixelId) {
    const list = await meta.all(`${cfg.meta.accountId}/adspixels`, { fields: 'id,name' });
    pixelId = String(list[0]?.id ?? '');
  }
  if (!pageId) {
    try {
      const list = await meta.all(`${cfg.meta.accountId}/promote_pages`, { fields: 'id,name' });
      pageId = String(list[0]?.id ?? '');
    } catch { pageId = ''; }
  }
  return { pixelId, pageId };
}

const pravidlo = (pixelId: string, dny: number, filtr: any) => ({
  event_sources: [{ id: pixelId, type: 'pixel' }],
  retention_seconds: Math.max(1, Math.min(180, dny)) * 86_400,
  filter: filtr
});
const naUdalost = (value: string) => ({ operator: 'and', filters: [{ field: 'event', operator: 'eq', value }] });

/** Pravidlo publika z pixelu (Meta, `customaudiences`). */
export function metaPravidlo(def: AudienceDef, pixelId: string): any {
  const dny = Math.min(180, def.days || 30);
  const nakup = { operator: 'or', rules: [pravidlo(pixelId, dny, naUdalost('Purchase'))] };
  switch (def.kind) {
    case 'cart': return { inclusions: { operator: 'or', rules: [pravidlo(pixelId, dny, naUdalost('AddToCart'))] }, exclusions: nakup };
    case 'viewers': return { inclusions: { operator: 'or', rules: [pravidlo(pixelId, dny, naUdalost('ViewContent'))] }, exclusions: nakup };
    case 'visitors': return { inclusions: { operator: 'or', rules: [pravidlo(pixelId, dny, { operator: 'and', filters: [{ field: 'url', operator: 'i_contains', value: 'quentino' }] })] } };
    case 'buyers': return { inclusions: nakup };
    default: return null;
  }
}

async function metaSeznam(cfg: AdsConfig): Promise<{ id: string; name: string }[]> {
  const list = await meta.all(`${cfg.meta.accountId}/customaudiences`, { fields: 'id,name', limit: '200' });
  return list.map((one: any) => ({ id: String(one?.id ?? ''), name: String(one?.name ?? '') }));
}

async function metaZaloz(cfg: AdsConfig, def: AudienceDef, existujici: { id: string; name: string }[]): Promise<string> {
  if (def.kind === 'lookalike') {
    /* Podobné publikum potřebuje zdroj: zákazníky (aspoň 100 lidí) */
    const buyers = STANDARD.find(one => one.kind === 'buyers')!;
    let zdroj = existujici.find(one => one.name === jmeno({ ...buyers, days: 180 }))?.id ?? '';
    if (!zdroj) zdroj = await metaZaloz(cfg, { ...buyers, days: 180 }, existujici);
    const country = cfg.meta.market === 'sk' ? 'SK' : 'CZ';
    const json = await meta.graph(`${cfg.meta.accountId}/customaudiences`, {
      name: jmeno(def), subtype: 'LOOKALIKE', origin_audience_id: zdroj,
      lookalike_spec: JSON.stringify({ type: 'similarity', ratio: 0.01, country })
    }, 'POST');
    return String(json?.id ?? '');
  }
  const { pixelId } = await metaPixelAStranka(cfg);
  if (!pixelId) throw new Error('Meta: v účtu není pixel (sada dat) — bez něj publika z webu nejdou.');
  const rule = metaPravidlo(def, pixelId);
  if (!rule) throw new Error('Tohle publikum na Metě založit nejde.');
  const json = await meta.graph(`${cfg.meta.accountId}/customaudiences`, {
    name: jmeno({ ...def, days: Math.min(180, def.days) }), rule: JSON.stringify(rule), prefill: 'true',
    description: def.why.slice(0, 200)
  }, 'POST');
  return String(json?.id ?? '');
}

/* ---------- Sklik ---------- */

/** Podmínka seznamu podle adresy (Sklik): košík je na Upgates /kosik. */
export function sklikTelo(def: AudienceDef): any {
  const attributes = { name: jmeno(def), membership: Math.max(1, Math.min(540, def.days || 30)), useHistoricData: true, takeAllUsers: def.kind === 'visitors' };
  if (def.kind === 'visitors') return { attributes };
  if (def.kind === 'cart') return { attributes, conditionGroups: [{ conditions: [{ type: 'contains', value: '/kosik' }] }] };
  return null;
}

async function sklikSeznam(cfg: AdsConfig): Promise<{ id: string; name: string }[]> {
  const u = await sklik.user(cfg.sklik.userId);
  const json = await sklik.call('retargeting.lists.list', [u]);
  return (json?.lists ?? []).map((one: any) => ({ id: String(one?.listId ?? one?.id ?? ''), name: String(one?.attributes?.name ?? one?.name ?? '') }));
}

async function sklikZaloz(cfg: AdsConfig, def: AudienceDef): Promise<string> {
  const body = sklikTelo(def);
  if (!body) throw new Error('Tohle publikum Sklik neumí (jen adresy stránek).');
  const u = await sklik.user(cfg.sklik.userId);
  const json = await sklik.call('retargeting.lists.create', [u, [body]]);
  return String(json?.listIds?.[0] ?? '');
}

/* ---------- přehled a zakládání ---------- */

export type AudienceState = import('../../shared/ads').AdsAudienceState;

/** Je systém připojený? (GA4: služba a servisní účet; Meta: účet; Sklik: zapnutý) */
export function pripojeno(cfg: AdsConfig, system: 'ga4' | 'meta' | 'sklik'): boolean {
  if (system === 'ga4') return gdata.vybraneSluzby(k => getSetting(k, '') || '').length > 0 && !!gdata.serviceEmail();
  if (system === 'meta') return cfg.meta.enabled && !!cfg.meta.accountId;
  return cfg.sklik.enabled;
}

function definice(system: 'ga4' | 'meta' | 'sklik', kind: AdsAudienceKind, days?: number): AudienceDef {
  const zaklad = STANDARD.find(one => one.kind === kind)!;
  let d = days ?? zaklad.days;
  if (system === 'meta' && kind !== 'lookalike') d = Math.min(180, d);
  if (kind === 'lookalike') d = 0;
  return { ...zaklad, days: d };
}

/** Co v kterém systému je a co chybí. Seznamy se čtou z účtů (chyba = jen u systému). */
export async function prehled(cfg: AdsConfig): Promise<AudienceState[]> {
  const out: AudienceState[] = [];
  for (const system of ['ga4', 'meta', 'sklik'] as const) {
    const connected = pripojeno(cfg, system);
    let list: { id: string; name: string }[] = [];
    let error = '';
    if (connected) {
      try {
        list = system === 'ga4' ? await ga4VeVsech()
          : system === 'meta' ? await metaSeznam(cfg) : await sklikSeznam(cfg);
      } catch (e: any) { error = String(e?.message ?? e); }
    }
    for (const kind of UMI[system]) {
      const def = definice(system, kind);
      const hit = list.find(one => one.name === jmeno(def));
      out.push({ system, kind, name: jmeno(def), days: def.days, why: def.why, connected, exists: !!hit, externalId: hit?.id ?? '', error });
    }
  }
  setSetting('adsAudiencesAt', new Date().toISOString());
  return out;
}

/** Založí publikum, když ještě není (podle jména). Vrací ID v systému. */
export async function zajisti(cfg: AdsConfig, system: 'ga4' | 'meta' | 'sklik', kind: AdsAudienceKind, days?: number): Promise<string> {
  if (!pripojeno(cfg, system)) throw new Error(system === 'ga4' ? 'Google Analytics není napojené (Nastavení → AI přehled).' : `${system === 'meta' ? 'Meta' : 'Sklik'} není připojený.`);
  if (!UMI[system].includes(kind)) throw new Error('Tohle publikum v tomhle systému nejde.');
  const def = definice(system, kind, days);
  if (system === 'ga4') {
    /* Každá vybraná služba (web CZ, SK, COM) dostane publikum zvlášť — sdílí se do svého Google Ads */
    let prvni = '';
    for (const property of gdata.vybraneSluzby(k => getSetting(k, '') || '')) {
      const hit = (await ga4Seznam(property)).find(one => one.name === jmeno(def));
      const id = hit?.id || await ga4Zaloz(property, def);
      prvni = prvni || id;
    }
    return prvni;
  }
  if (system === 'meta') {
    const list = await metaSeznam(cfg);
    const hit = list.find(one => one.name === jmeno(def));
    return hit?.id || metaZaloz(cfg, def, list);
  }
  const hit = (await sklikSeznam(cfg)).find(one => one.name === jmeno(def));
  return hit?.id || sklikZaloz(cfg, def);
}
