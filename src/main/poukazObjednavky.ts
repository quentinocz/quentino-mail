import { getDb, getSetting, setSetting } from './db';
import { buildOrderCard } from './ordercard';
import { getOrderFeeds, refreshFeed } from './orderfeed';
import { upgatesConfigured, orderLive } from './upgates';
import { listTemplates, specFromTemplate } from './vouchers';
import { vydejKod, vratKod } from './vydaniPoukazu';
import { createVouchers, formatValue } from './voucher';
import type { MailLang, OrderCard, VoucherSpec, VoucherTemplate, PoukazPolozka, PoukazObjednavky, PoukazOdeslany, TextyPoukazu } from '../shared/types';
import { deviceId } from './device';
import { syncVouchersNow, syncVouchersCloud } from './appsync';

/**
 * Dárkový poukaz zakoupený v e-shopu → e-mail s poukazem na jedno kliknutí.
 *
 * Patrik, 15. 12.: „aplikace by mohla automaticky poznat, jaký typ/hodnotu
 * poukazu zákazník koupil, a na jedno kliknutí nabídnout vytvořit mail
 * s poukazem ze správné šablony… a upozornit, pokud ve feedu není
 * objednávka zatím v zaplaceném stavu, použít ten feed, co se častěji
 * obnovuje".
 *
 *  1. Z potvrzení objednávky (a z feedu, když mail položky nemá) se vyberou
 *     položky, které jsou poukaz — podle názvu a kódu produktu.
 *  2. Hodnota a měna se čtou z názvu („Dárkový poukaz 1 000 Kč"), jinak
 *     z ceny položky. K nim se najde šablona se stejnou hodnotou, měnou
 *     a jazykem (jazyk podle e-shopu, kde zákazník nakoupil).
 *  3. Zaplacení: nejdřív živě z Upgates API, je-li nastavené; jinak
 *     z feedu s posledními 24 h, který se před dotazem obnoví (obnovuje se
 *     po pár minutách, celý export jen jednou denně).
 *  4. „Připravit e-mail" vezme z každé šablony tolik kódů, kolik kusů
 *     zákazník koupil, vysází PDF a předvyplní text z nastavení.
 */

/** Položka objednávky, která je dárkový poukaz */
export function jePoukaz(nazev: string, kod = '', cena = ''): boolean {
  const t = `${nazev} ${kod}`.toLowerCase();
  /* Uplatněný poukaz nebo sleva v objednávce není koupený poukaz (záporná cena, „sleva", „kupón") */
  if (/-\s*\d/.test(cena) || /sleva|zľava|discount|kup[oó]n|uplatn|coupon/.test(t)) return false;
  return /poukaz|poukáž|voucher|gift ?card|dárkov[áa] karta|giftcard/.test(t);
}

/** Hodnota a měna z názvu („Dárkový poukaz 1 000 Kč", „Gift card €50", „50 EUR"). */
export function hodnotaZNazvu(nazev: string): { hodnota: string; jednotka: VoucherSpec['unit'] } | null {
  const t = nazev.replace(/ /g, ' ');
  const pred = t.match(/(€|eur)\s*(\d[\d\s.,]*)/i);
  const za = t.match(/(\d[\d\s.,]*)\s*(kč|czk|€|eur|%)/i);
  const cislo = (s: string) => String(Math.round(Number(s.replace(/\s/g, '').replace(/[.,](?=\d{3}\b)/g, '').replace(',', '.'))));
  if (za) {
    const j = za[2].toLowerCase();
    return { hodnota: cislo(za[1]), jednotka: j === '%' ? 'percent' : j === 'kč' || j === 'czk' ? 'CZK' : 'EUR' };
  }
  if (pred) return { hodnota: cislo(pred[2]), jednotka: 'EUR' };
  return null;
}

/** Hodnota z ceny („1 000 Kč", „50,00 €") — když ji název neříká. */
function hodnotaZCeny(cena: string, ks: number, jazyk: MailLang): { hodnota: string; jednotka: VoucherSpec['unit'] } | null {
  const h = hodnotaZNazvu(cena);
  if (h) {
    const n = Number(h.hodnota);
    return { hodnota: String(Math.round(ks > 1 && n > 0 ? n / ks : n)), jednotka: h.jednotka };
  }
  const n = Number(cena.replace(/[^\d,.-]/g, '').replace(',', '.'));
  if (!(n > 0)) return null;
  return { hodnota: String(Math.round(ks > 1 ? n / ks : n)), jednotka: jazyk === 'cz' ? 'CZK' : 'EUR' };
}

/** Nejlepší šablona: stejná hodnota a měna, přednostně stejný jazyk a s volnými kódy. */
export function najdiSablonu(sablony: VoucherTemplate[], hodnota: string, jednotka: VoucherSpec['unit'], jazyk: MailLang): PoukazPolozka['sablona'] {
  const stejne = sablony.filter(t => t.unit === jednotka && Number(t.value) === Number(hodnota));
  if (!stejne.length) return null;
  const skore = (t: VoucherTemplate) =>
    (t.lang === jazyk ? 0 : 10) + (t.codeMode === 'unique' && t.codesFree === 0 ? 5 : 0);
  const t = [...stejne].sort((a, b) => skore(a) - skore(b))[0];
  return { id: t.id, nazev: t.name, volnych: t.codeMode === 'unique' ? t.codesFree : -1, jazyk: t.lang, presna: t.lang === jazyk, zUpgates: t.codeMode === 'upgates' };
}

/** Rychlý feed (posledních 24 h) trhu obnovit, když je starší než minuta. */
async function obnovRychlyFeed(trh: string): Promise<{ kdy: string; chyba: string }> {
  const feedy = getOrderFeeds().filter(f => f.enabled && f.market === trh);
  /* Ten, co se obnovuje nejčastěji — obvykle „posledních 24 h" */
  const rychly = [...feedy].sort((a, b) => (Number(b.recent) - Number(a.recent)) || (a.everyMinutes - b.everyMinutes))[0];
  if (!rychly) return { kdy: '', chyba: '' };
  const posledni = getSetting(`orderFeedSync:${rychly.id}`, '') || '';
  if (!posledni || Date.now() - Date.parse(posledni) > 60_000) {
    try { await refreshFeed(rychly.id); } catch { /* chyba je v nastavení feedu */ }
  }
  return { kdy: getSetting(`orderFeedSync:${rychly.id}`, '') || '', chyba: getSetting(`orderFeedError:${rychly.id}`, '') || '' };
}

function radekFeedu(cislo: string, trh: string): any {
  const c = cislo.trim().replace(/^#/, '');
  return getDb().prepare(
    'SELECT * FROM shop_orders WHERE (code = ? OR code = ?) ORDER BY (market = ?) DESC, created_at DESC LIMIT 1'
  ).get(c, c.replace(/^0+/, ''), trh) as any;
}

export async function poukazyObjednavky(dbId: number): Promise<PoukazObjednavky | null> {
  const card: OrderCard | null = await buildOrderCard(dbId, false);
  if (!card || !card.orderNumber) return null;
  const jazyk = card.lang;
  const trh = jazyk;
  /* Feed se obnovuje (síť) až když je jasné, že objednávka poukaz obsahuje — tohle běží u každého potvrzení */
  let radek = radekFeedu(card.orderNumber, trh);

  /* Položky: z mailu, a když v něm poukaz není, z feedu */
  let polozky = card.items.filter(it => jePoukaz(it.title, it.code ?? '', it.price ?? '')).map(it => ({ nazev: it.title, ks: it.qty || 1, cena: it.price }));
  if (!polozky.length && radek?.items_json) {
    try {
      const items = JSON.parse(radek.items_json) as { title: string; code: string; quantity: number; price: number; unitPrice?: number }[];
      polozky = items.filter(it => jePoukaz(it.title, it.code, String(it.price))).map(it => ({
        nazev: it.title, ks: it.quantity || 1,
        cena: String(it.unitPrice ?? (it.quantity > 1 ? it.price / it.quantity : it.price))
      }));
    } catch { /* rozbitý řádek */ }
  }
  if (!polozky.length) return null;
  const feed = await obnovRychlyFeed(trh);
  radek = radekFeedu(card.orderNumber, trh) ?? radek;

  const sablony = listTemplates();
  const vysledek: PoukazPolozka[] = polozky.map(p => {
    const h = hodnotaZNazvu(p.nazev) ?? hodnotaZCeny(p.cena, p.ks, jazyk);
    return {
      nazev: p.nazev, ks: p.ks,
      hodnota: h?.hodnota ?? '', jednotka: h?.jednotka ?? null,
      sablona: h ? najdiSablonu(sablony, h.hodnota, h.jednotka, jazyk) : null
    };
  });

  /* Zaplacení: živé API má přednost, pak rychlý feed */
  let zaplaceno: boolean | null = null; let zaplacenoKdy = ''; let stav = ''; let zdroj: PoukazObjednavky['zdroj'] = 'nic';
  if (upgatesConfigured()) {
    try {
      const live = await orderLive(card.orderNumber, card.customerEmail);
      if (live) { zaplaceno = live.paid; zaplacenoKdy = live.paidDate ?? ''; stav = live.status ?? ''; zdroj = 'api'; }
    } catch { /* API není dostupné — zůstane feed */ }
  }
  if (zdroj === 'nic' && radek) {
    zaplaceno = radek.paid === 1; zaplacenoKdy = radek.paid_date ?? ''; stav = radek.status ?? ''; zdroj = 'feed';
  }
  const jmeno = (card.billing?.name ?? radek?.name ?? '').trim();
  const email = card.customerEmail ?? radek?.email ?? '';
  return {
    cislo: card.orderNumber, email, jmeno, jazyk,
    polozky: vysledek, zaplaceno, zaplacenoKdy, stav, zdroj, feedKdy: feed.kdy, feedChyba: feed.chyba,
    uzOdeslano: uzOdeslano(card.orderNumber, email, card.placedAt ?? radek?.created_at ?? '')
  };
}

/* ---------- hlídání, aby poukaz neodešel dvakrát ---------- */

/**
 * Patrik, 15. 12.: „ještě hlídání, zda už se poukaz odeslal, aby někdo
 * neposlal poukaz další".
 *
 * Tři stopy, od nejjistější:
 *  1. **Kód vydaný k číslu objednávky** — „Připravit e-mail s poukazem"
 *     zapisuje ke kódu „e-mail · obj. číslo". Kódy se synchronizují mezi
 *     všemi zařízeními (složka, Supabase, rychlý posel), takže to vidí každé.
 *  2. **Kód vydaný na e-mail zákazníka** po datu objednávky — poukaz
 *     poslaný ručně přes dialog Dárkový poukaz (bez čísla objednávky).
 *  3. **E-mail v Odeslané poště** zákazníkovi s „poukaz/voucher/gift"
 *     v předmětu po datu objednávky — odeslaná pošta je na serveru,
 *     tedy společná všem zařízením se stejným účtem.
 */
export function uzOdeslano(cislo: string, email: string, od: string): PoukazOdeslany[] {
  const d = getDb();
  const out: PoukazOdeslany[] = [];
  const me = deviceId();
  const sablony = new Map((d.prepare('SELECT id, name FROM voucher_templates').all() as { id: string; name: string }[]).map(t => [t.id, t.name]));
  const cisla = [...new Set([cislo, cislo.replace(/^0+/, '')])].filter(Boolean);
  const radky = d.prepare('SELECT template_id, code, used_at, used_for, used_by FROM voucher_codes WHERE used_at IS NOT NULL').all() as any[];
  const odKdy = od && !Number.isNaN(Date.parse(od)) ? new Date(Date.parse(od) - 3_600_000).toISOString() : '';
  const em = email.trim().toLowerCase();
  for (const r of radky) {
    const pro = String(r.used_for ?? '');
    const kdo = !r.used_by ? '' : r.used_by === me ? 'tento počítač' : 'jiné zařízení';
    if (cisla.some(c => { const cis = c.replace(/[^0-9a-z-]/gi, ''); return !!cis && new RegExp(`obj\\.\\s*0*${cis.replace(/^0+/, '')}(?![0-9])`, 'i').test(pro); })) {
      out.push({ jistota: 'objednavka', kod: r.code, sablona: sablony.get(r.template_id) ?? (r.template_id === '_vlastni' ? 'Vlastní poukaz' : ''), kdy: r.used_at, kdo, popis: pro });
    } else if (em && pro.toLowerCase().includes(em) && (!odKdy || r.used_at >= odKdy)) {
      out.push({ jistota: 'email', kod: r.code, sablona: sablony.get(r.template_id) ?? (r.template_id === '_vlastni' ? 'Vlastní poukaz' : ''), kdy: r.used_at, kdo, popis: pro });
    }
  }
  if (em) {
    try {
      const zpravy = d.prepare(
        `SELECT subject, date, folder FROM messages
         WHERE lower(to_addr) LIKE ? AND (lower(folder) LIKE '%sent%' OR lower(folder) LIKE '%odeslan%')
           AND (lower(subject) LIKE '%poukaz%' OR lower(subject) LIKE '%voucher%' OR lower(subject) LIKE '%gift%')
           ${odKdy ? 'AND date >= ?' : ''}
         ORDER BY date DESC LIMIT 5`
      ).all(...([`%${em}%`, ...(odKdy ? [odKdy] : [])] as any[])) as { subject: string; date: string }[];
      for (const z of zpravy) out.push({ jistota: 'odeslana', kod: '', sablona: '', kdy: z.date, kdo: '', popis: z.subject });
    } catch { /* bez tabulky zpráv (testy) */ }
  }
  return out.sort((a, b) => (a.kdy < b.kdy ? 1 : -1));
}

/* ---------- text e-mailu ---------- */

export const VYCHOZI_TEXTY: TextyPoukazu = {
  cz: {
    predmet: 'Váš dárkový poukaz k objednávce {cislo}',
    text: 'Dobrý den{jmeno_carka},\n\nděkujeme za nákup. V příloze posíláme dárkový poukaz v hodnotě {hodnota}. Kód poukazu: {kody}\nPoukaz platí do {platnost}.\n\nAť udělá radost!'
  },
  sk: {
    predmet: 'Váš darčekový poukaz k objednávke {cislo}',
    text: 'Dobrý deň{jmeno_carka},\n\nďakujeme za nákup. V prílohe posielame darčekový poukaz v hodnote {hodnota}. Kód poukazu: {kody}\nPoukaz platí do {platnost}.\n\nNech urobí radosť!'
  },
  en: {
    predmet: 'Your gift card for order {cislo}',
    text: 'Hello{jmeno_carka},\n\nthank you for your order. Please find your gift card worth {hodnota} attached. Gift card code: {kody}\nValid until {platnost}.\n\nEnjoy!'
  }
};

export function textyPoukazu(): TextyPoukazu {
  try {
    const ulozene = JSON.parse(getSetting('voucherMailTexts', '') || '{}') as Partial<TextyPoukazu>;
    return {
      cz: { ...VYCHOZI_TEXTY.cz, ...(ulozene.cz ?? {}) },
      sk: { ...VYCHOZI_TEXTY.sk, ...(ulozene.sk ?? {}) },
      en: { ...VYCHOZI_TEXTY.en, ...(ulozene.en ?? {}) }
    };
  } catch {
    return VYCHOZI_TEXTY;
  }
}

export function ulozTextyPoukazu(t: TextyPoukazu): TextyPoukazu {
  setSetting('voucherMailTexts', JSON.stringify(t));
  return textyPoukazu();
}

/** Doplnění zástupných značek: {jmeno} {jmeno_carka} {cislo} {hodnota} {kody} {platnost} */
export function doplnText(sablona: string, data: Record<string, string>): string {
  return sablona.replace(/\{(\w+)\}/g, (cele, klic: string) => (klic in data ? data[klic] : cele));
}

function datum(iso: string, jazyk: MailLang): string {
  if (!iso) return jazyk === 'en' ? 'no expiry' : jazyk === 'sk' ? 'bez obmedzenia' : 'bez omezení';
  const d = new Date(iso);
  return Number.isNaN(d.getTime()) ? iso : d.toLocaleDateString(jazyk === 'en' ? 'en-GB' : jazyk === 'sk' ? 'sk-SK' : 'cs-CZ');
}

/**
 * Vydá kódy (tolik, kolik kusů zákazník koupil), vysází PDF a vrátí
 * předvyplněný e-mail. Když se sazba nepovede, kódy se vrátí do zásoby.
 */
export async function pripravMailSPoukazem(dbId: number, volby: { sablony?: Record<number, string>; presto?: boolean } = {}): Promise<{
  to: string; subject: string; body: string; files: string[]; kody: string[]; jazyk: MailLang;
  vydane: { sablona: string; kod: string }[];
}> {
  /* Nejdřív srovnat poukazy s ostatními zařízeními — kolega mohl poukaz vydat před chvílí */
  try { syncVouchersNow(); await syncVouchersCloud(); } catch { /* bez sítě se rozhodne podle toho, co víme */ }
  const info = await poukazyObjednavky(dbId);
  if (!info) throw new Error('V objednávce jsem dárkový poukaz nenašel.');
  const jiste = info.uzOdeslano.filter(u => u.jistota === 'objednavka');
  if (jiste.length && !volby.presto) {
    throw new Error(`UZ_VYDANO: Poukaz k objednávce ${info.cislo} už je vydaný (${jiste.map(u => u.kod).join(', ')}). Další se nevydal.`);
  }
  const vydane: { sablona: string; kod: string }[] = [];
  const files: string[] = [];
  const hodnoty: string[] = [];
  let platnost = '';
  try {
    for (let i = 0; i < info.polozky.length; i++) {
      const p = info.polozky[i];
      const id = volby.sablony?.[i] ?? p.sablona?.id;
      if (!id) throw new Error(`Pro „${p.nazev}" není šablona se stejnou hodnotou — vyber ji ručně nebo ji založ v Poukazech.`);
      for (let k = 0; k < Math.max(1, p.ks); k++) {
        const { code, platnost: plat } = await vydejKod(id, `${info.email} · obj. ${info.cislo}`);
        vydane.push({ sablona: id, kod: code });
        const spec = specFromTemplate(id, code, plat);
        files.push(...await createVouchers(spec));
        hodnoty.push(formatValue(spec));
        platnost = platnost || spec.validUntil;
      }
    }
  } catch (e) {
    for (const v of vydane) { try { await vratKod(v.sablona, v.kod); } catch { /* už vrácený */ } }
    throw e;
  }
  const t = textyPoukazu()[info.jazyk] ?? VYCHOZI_TEXTY.cz;
  const krestni = info.jmeno.split(/\s+/)[0] ?? '';
  const data: Record<string, string> = {
    jmeno: info.jmeno, krestni, jmeno_carka: info.jmeno ? `, ${info.jmeno}` : '',
    cislo: info.cislo, hodnota: [...new Set(hodnoty)].join(', '),
    kody: vydane.map(v => v.kod).join(', '), platnost: datum(platnost, info.jazyk)
  };
  return {
    to: info.email, subject: doplnText(t.predmet, data), body: doplnText(t.text, data),
    files, kody: vydane.map(v => v.kod), jazyk: info.jazyk, vydane
  };
}
