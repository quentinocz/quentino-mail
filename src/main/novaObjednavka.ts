/**
 * Upozornění na novou objednávku.
 *
 * Potvrzení objednávky je běžný e-mail z našeho e-shopu, takže se dřív hlásilo
 * jako „Quentino: Potvrzení objednávky č. …". To podstatné — kolik, co a jak
 * to poslat — bylo až po otevření. Tady se pozná a přeloží do čtyř řádků.
 *
 * Soubor je bez Electronu a bez databáze, ať se dá zkoušet samostatně.
 */
import type { OrderCard } from '../shared/types';

const ORDER_SUBJECT = /(objedn[áa]v|order\b|bestellung)/i;
const SUBJECT_NUMBER = /(?:č\.|c\.|no\.|nr\.|#|číslo|number)\s*:?\s*(\d{3,})/i;
/** Odpověď nebo přeposlání nese v předmětu totéž číslo, ale nová objednávka to není. */
const REPLY = /^\s*(re|fwd?|fw|odp|aw|wg|vs)\s*(\[\d+\])?\s*:/i;
/** Další zprávy k téže objednávce: odesláno, zaplaceno, storno, faktura… */
const STATUS = /(odesl[aá]n|expedov|storn|zru[šs]en|zaplacen|uhrazen|faktur|dobropis|zm[eě]na stavu|vyzvednut|doru[čc]en|shipped|dispatched|cancel|invoice|refund|status)/i;

/** Číslo nové objednávky z předmětu, nebo `null`, když o novou objednávku nejde. */
export function cisloNoveObjednavky(subject: string | null | undefined): string | null {
  const s = subject ?? '';
  if (REPLY.test(s) || !ORDER_SUBJECT.test(s) || STATUS.test(s)) return null;
  return SUBJECT_NUMBER.exec(s)?.[1] ?? null;
}

/** Částka z předmětu — záloha, když se tělo zprávy nestihne stáhnout. */
export function castkaZPredmetu(subject: string | null | undefined): string | null {
  const m = (subject ?? '').match(/(\d[\d\s\u00a0.,]*\s*(?:kč|czk|€|eur))/i);
  return m ? m[1].replace(/\s+/g, ' ').trim() : null;
}

function zkrat(text: string, max: number): string {
  const t = text.replace(/\s+/g, ' ').trim();
  return t.length <= max ? t : `${t.slice(0, max - 1).trimEnd()}…`;
}

/** „Jana Nováková" → „Jana N." — přes cizí server celé jméno jít nemusí. */
export function kratkeJmeno(name: string | null | undefined): string {
  const casti = (name ?? '').trim().split(/\s+/).filter(Boolean);
  if (casti.length === 0) return '';
  if (casti.length === 1) return casti[0];
  return `${casti[0]} ${casti[casti.length - 1][0].toUpperCase()}.`;
}

export interface Hlaska { title: string; message: string }

type Podklad = Pick<OrderCard, 'orderNumber' | 'lang' | 'items' | 'total' | 'shipmentName' | 'paymentName' | 'billing' | 'shipping'>;

/**
 * Titulek a text upozornění. Pořadí řádků je podle toho, co je potřeba vidět
 * bez rozbalení: částka v titulku, pak zboží, doprava s platbou a nakonec kdo.
 *
 * Adresa, telefon ani e-mail se sem **nesmí** dostat — text jde přes ntfy.
 */
export function objednavkaHlaska(cislo: string, card: Podklad | null, castka: string | null = null): Hlaska {
  const celkem = card?.total || castka;
  const title = celkem ? `Nová objednávka · ${celkem}` : 'Nová objednávka';
  const radky: string[] = [];

  const items = card?.items ?? [];
  // Tři položky se vejdou; u čtyř a víc by zbytek vytlačil dopravu a platbu
  const ukazat = items.length > 3 ? 2 : items.length;
  for (const it of items.slice(0, ukazat)) radky.push(`${it.qty}× ${zkrat(it.title, 48)}`);
  const zbyva = items.length - ukazat;
  if (zbyva > 0) radky.push(`+ ${zbyva} další ${zbyva < 5 ? 'položky' : 'položek'}`);

  const jak = [card?.shipmentName, card?.paymentName].filter(Boolean).map(s => zkrat(s as string, 30));
  if (jak.length) radky.push(jak.join(' · '));

  const kdo = kratkeJmeno(card?.billing?.name || card?.shipping?.name);
  const trh = card && card.lang !== 'cz' ? card.lang.toUpperCase() : '';
  radky.push([kdo, `č. ${cislo}`, trh].filter(Boolean).join(' · '));

  return { title, message: radky.join('\n') };
}

/** Po delší pauze (počítač spal) se objednávky shrnou — deset pípnutí naráz nikdo nečte. */
export function shrnutiObjednavek(rows: { cislo: string; castka: string | null }[]): Hlaska {
  return {
    title: `${rows.length} ${rows.length < 5 ? 'nové objednávky' : 'nových objednávek'}`,
    message: rows.map(r => `č. ${r.cislo}${r.castka ? ` · ${r.castka}` : ''}`).join('\n').slice(0, 400)
  };
}
