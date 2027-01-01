import type { MessageFull, OrderCard } from '@shared/types';
import { api } from './api';

/**
 * Komu se odpovídá, když zprávu poslal e-shop.
 *
 * Potvrzení objednávky odchází z naší adresy (info@…) nebo od robota
 * e-shopu. Odpověď „odesílateli" by skončila u nás samých — patří
 * zákazníkovi z té objednávky.
 */
const ADRESA = /[\w.+-]+@[\w-]+(?:\.[\w-]+)+/g;
const ROBOT = /^(no-?reply|noreply|do-?not-?reply|mailer|robot|system)[@+.-]|@([\w-]+\.)*upgates\./i;

export const adresy = (text: string | null | undefined): string[] =>
  [...new Set((text ?? '').match(ADRESA)?.map(a => a.toLowerCase()) ?? [])];

const VEREJNE = /^(gmail|seznam|email|centrum|outlook|icloud|volny|post)\./;
const naseDomeny = (nase: string[]) => nase.map(a => a.split('@')[1]).filter(x => x && !VEREJNE.test(x));
const cilOdpovedi = (d: MessageFull) => adresy(d.replyTarget?.address || d.fromAddr)[0] ?? '';
/** Poslala to přímo naše schránka nebo robot e-shopu */
const jiste = (d: MessageFull, nase: string[]) => nase.includes(cilOdpovedi(d)) || ROBOT.test(cilOdpovedi(d));

/**
 * Zpráva, která je podle odesílatele od nás nebo od e-shopu. Jiná adresa na
 * naší doméně (obchod@…) je buď e-shop, nebo kolega — rozhodne až karta
 * objednávky. Přeposlaná zpráva je vždycky od kolegy.
 */
export function odNas(d: MessageFull, nase: string[]): boolean {
  if (jiste(d, nase)) return true;
  return naseDomeny(nase).includes(cilOdpovedi(d).split('@')[1]) && !/^\s*(re|fwd?|fw|odp|př)\s*:/i.test(d.subject ?? '');
}

/**
 * Adresa zákazníka, nebo prázdno. Od nejjistějšího: příjemce potvrzení,
 * karta objednávky, objednávka ve feedu, adresa v textu.
 */
export async function zakaznikZpravy(d: MessageFull, nase: string[], order?: OrderCard | null): Promise<string> {
  const domeny = naseDomeny(nase);
  const cizi = (a: string) => !nase.includes(a) && !ROBOT.test(a) && !domeny.includes(a.split('@')[1]);
  const prvni = (text: string | null | undefined) => adresy(text).find(cizi) ?? '';

  const primo = (jiste(d, nase) ? prvni(d.toAddr) : '') || prvni(order?.customerEmail);
  if (primo) return primo;
  const karta = order ?? await api.orders.card(d.id).catch(() => null);
  const zKarty = prvni(karta?.customerEmail);
  if (zKarty) return zKarty;
  if (!karta) return '';
  const veFeedu = karta.orderNumber ? await api.orders.byCode(karta.orderNumber).catch(() => null) : null;
  return prvni((veFeedu as { email?: string } | null)?.email) || prvni(d.bodyText) || prvni((d.bodyHtml ?? '').replace(/<[^>]+>/g, ' '));
}
