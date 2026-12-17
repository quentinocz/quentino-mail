/**
 * Vydání kódu poukazu bez ohledu na to, odkud kód pochází.
 *
 *  - pevný kód / zásoba kódů → `takeCode` (okamžitě, z místní databáze),
 *  - šablona „Vytvořit v Upgates" → šablona je jen předvyplněné nastavení:
 *    aplikace založí nový slevový kupón v administraci a vezme si jeho kód.
 *
 * Kód z Upgates se zapíše i do `voucher_codes` jako vydaný. Díky tomu dál
 * funguje hlídání „poukaz k téhle objednávce už odešel" i synchronizace
 * mezi zařízeními — druhý počítač uvidí, že kupón už je venku.
 */
import { getDb } from './db';
import { deviceId } from './device';
import { touchState } from './settings';
import { takeCode, releaseCode, upgatesNastaveni, platnostSablony } from './vouchers';
import { vytvorKupon, smazKupon, novaZnacka, kodSPredponou, type ParametryKuponu } from './kuponUpgates';

export interface VydanyKod {
  code: string;
  remaining: number;
  /** Platnost, pokud se počítala při vydání (kupón z Upgates) */
  platnost?: string;
}

function sablona(id: string): any {
  const t = getDb().prepare('SELECT * FROM voucher_templates WHERE id = ?').get(id) as any;
  if (!t) throw new Error('Šablona nenalezena.');
  return t;
}

const cislo = (s: unknown): number => Number(String(s ?? '').replace(/\s/g, '').replace(',', '.').replace(/[^0-9.]/g, ''));

/** Zadání kupónu — ze šablony, nebo ručně z „Vlastního poukazu". */
export interface ZadaniKuponu {
  /** Název do interní poznámky (šablona / „Vlastní poukaz") */
  nazev: string;
  value: string;
  unit: string;
  /** ISO datum; prázdné = bez konce */
  platnostDo: string;
  minObjednavka: string;
  vAkci: boolean;
  predpona: string;
}

/** Parametry kupónu — přesně to, co se vyplní do formuláře v Upgates. */
export function parametryZadani(z: ZadaniKuponu, forWhom: string, znacka: string, dnes = new Date()): ParametryKuponu {
  const unit = String(z.unit ?? 'CZK');
  const typ: ParametryKuponu['typ'] = unit === 'percent' ? 'percentage' : unit === 'shipping' ? 'payment_shipment' : 'price';
  const hodnota = typ === 'payment_shipment' ? 0 : cislo(z.value);
  if (typ !== 'payment_shipment' && !(hodnota > 0)) throw new Error(`„${z.nazev}" nemá platnou hodnotu.`);
  if (typ === 'percentage' && hodnota > 100) throw new Error(`„${z.nazev}": sleva přes 100 % nejde.`);
  const p = (x: number) => String(x).padStart(2, '0');
  const min = z.minObjednavka ? cislo(z.minObjednavka) : NaN;
  return {
    typ,
    hodnota,
    mena: unit === 'EUR' ? 'EUR' : 'CZK',
    platnostOd: `${dnes.getFullYear()}-${p(dnes.getMonth() + 1)}-${p(dnes.getDate())}`,
    platnostDo: /^\d{4}-\d{2}-\d{2}$/.test(z.platnostDo ?? '') ? z.platnostDo : '',
    odHodnoty: Number.isFinite(min) && min > 0 ? min : null,
    vAkci: !!z.vAkci,
    poznamka: `Dárkový poukaz${forWhom ? ` · ${forWhom}` : ''} · ${z.nazev} · Quentino App ${znacka}`.slice(0, 500),
    kod: kodSPredponou(String(z.predpona ?? '').replace(/[^A-Za-z0-9_-]/g, '').slice(0, 20))
  };
}

/** Parametry kupónu ze šablony. */
export function parametryZeSablony(t: any, forWhom: string, znacka: string, dnes = new Date()): ParametryKuponu {
  const n = upgatesNastaveni(t.fixed_code);
  return parametryZadani({
    nazev: t.name, value: t.value, unit: t.unit, platnostDo: platnostSablony(t, dnes),
    minObjednavka: n.minObjednavka, vAkci: n.vAkci, predpona: n.predpona
  }, forWhom, znacka, dnes);
}

/**
 * Kódy vlastních poukazů nemají šablonu. Zapisují se pod tímhle
 * označením, aby je viděla kontrola „už odesláno" i ostatní zařízení.
 */
export const VLASTNI = '_vlastni';

function zapisVydany(templateId: string, kod: string, forWhom: string): void {
  const now = new Date().toISOString();
  const me = deviceId();
  getDb().prepare(
    `INSERT OR IGNORE INTO voucher_codes (template_id, code, used_at, used_for, used_by, claimed_by, claimed_at)
     VALUES (?,?,?,?,?,?,?)`
  ).run(templateId, kod, now, forWhom.slice(0, 200), me, me, now);
  touchState();
}

/**
 * Vlastní poukaz s kódem z Upgates: založí `pocet` kupónů se stejným
 * nastavením. Když jeden selže, už založené se smažou — buď všechny, nebo nic.
 */
export async function vydejVlastni(z: Omit<ZadaniKuponu, 'nazev'>, pocet: number, forWhom = ''): Promise<string[]> {
  const n = Math.max(1, Math.min(20, Math.round(Number(pocet) || 1)));
  const zadani: ZadaniKuponu = { ...z, nazev: 'Vlastní poukaz' };
  parametryZadani(zadani, forWhom, '#'); // chybné zadání se ohlásí dřív, než se otevře administrace
  const kody: string[] = [];
  try {
    for (let i = 0; i < n; i++) {
      const znacka = novaZnacka();
      const { kod } = await vytvorKupon(parametryZadani(zadani, forWhom, znacka), znacka);
      kody.push(kod);
      zapisVydany(VLASTNI, kod, forWhom);
    }
  } catch (e) {
    for (const kod of kody) { try { await vratKod(VLASTNI, kod); } catch { /* zkusí se ručně */ } }
    throw e;
  }
  return kody;
}

export async function vydejKod(templateId: string, forWhom = ''): Promise<VydanyKod> {
  const t = sablona(templateId);
  if (t.code_mode !== 'upgates') return takeCode(templateId, forWhom);

  const znacka = novaZnacka();
  const par = parametryZeSablony(t, forWhom, znacka);
  const { kod } = await vytvorKupon(par, znacka);
  zapisVydany(templateId, kod, forWhom);
  return { code: kod, remaining: -1, platnost: par.platnostDo };
}

/**
 * Vrácení kódu, když e-mail nakonec neodešel. Kupón z Upgates se
 * v administraci smaže — jinak by tam zůstal platný kód, který nikdo nemá.
 */
export async function vratKod(templateId: string, code: string): Promise<void> {
  const t = getDb().prepare('SELECT code_mode FROM voucher_templates WHERE id = ?').get(templateId) as any;
  if (templateId !== VLASTNI && t?.code_mode !== 'upgates') { releaseCode(templateId, code); return; }
  await smazKupon(code);
  getDb().prepare('DELETE FROM voucher_codes WHERE template_id = ? AND code = ?').run(templateId, code);
  touchState();
}
