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

/** Parametry kupónu ze šablony — přesně to, co se vyplní do formuláře v Upgates. */
export function parametryZeSablony(t: any, forWhom: string, znacka: string, dnes = new Date()): ParametryKuponu {
  const n = upgatesNastaveni(t.fixed_code);
  const unit = String(t.unit ?? 'CZK');
  const typ: ParametryKuponu['typ'] = unit === 'percent' ? 'percentage' : unit === 'shipping' ? 'payment_shipment' : 'price';
  const hodnota = typ === 'payment_shipment' ? 0 : cislo(t.value);
  if (typ !== 'payment_shipment' && !(hodnota > 0)) throw new Error(`Šablona „${t.name}" nemá platnou hodnotu.`);
  if (typ === 'percentage' && hodnota > 100) throw new Error(`Šablona „${t.name}": sleva přes 100 % nejde.`);
  const p = (x: number) => String(x).padStart(2, '0');
  const min = n.minObjednavka ? cislo(n.minObjednavka) : NaN;
  return {
    typ,
    hodnota,
    mena: unit === 'EUR' ? 'EUR' : 'CZK',
    platnostOd: `${dnes.getFullYear()}-${p(dnes.getMonth() + 1)}-${p(dnes.getDate())}`,
    platnostDo: /^\d{4}-\d{2}-\d{2}$/.test(platnostSablony(t, dnes)) ? platnostSablony(t, dnes) : '',
    odHodnoty: Number.isFinite(min) && min > 0 ? min : null,
    vAkci: n.vAkci,
    poznamka: `Dárkový poukaz${forWhom ? ` · ${forWhom}` : ''} · ${t.name} · Quentino App ${znacka}`.slice(0, 500),
    kod: kodSPredponou(n.predpona)
  };
}

export async function vydejKod(templateId: string, forWhom = ''): Promise<VydanyKod> {
  const t = sablona(templateId);
  if (t.code_mode !== 'upgates') return takeCode(templateId, forWhom);

  const znacka = novaZnacka();
  const par = parametryZeSablony(t, forWhom, znacka);
  const { kod } = await vytvorKupon(par, znacka);
  const now = new Date().toISOString();
  const me = deviceId();
  getDb().prepare(
    `INSERT OR IGNORE INTO voucher_codes (template_id, code, used_at, used_for, used_by, claimed_by, claimed_at)
     VALUES (?,?,?,?,?,?,?)`
  ).run(templateId, kod, now, forWhom.slice(0, 200), me, me, now);
  touchState();
  return { code: kod, remaining: -1, platnost: par.platnostDo };
}

/**
 * Vrácení kódu, když e-mail nakonec neodešel. Kupón z Upgates se
 * v administraci smaže — jinak by tam zůstal platný kód, který nikdo nemá.
 */
export async function vratKod(templateId: string, code: string): Promise<void> {
  const t = getDb().prepare('SELECT code_mode FROM voucher_templates WHERE id = ?').get(templateId) as any;
  if (t?.code_mode !== 'upgates') { releaseCode(templateId, code); return; }
  await smazKupon(code);
  getDb().prepare('DELETE FROM voucher_codes WHERE template_id = ? AND code = ?').run(templateId, code);
  touchState();
}
