import { supabaseFetch } from '../uloziste';
import { getSetting, setSetting } from '../db';
import { encrypt, decrypt } from '../secure';
import { pripojeni } from '../zdroje';
import { ordersSince } from '../orderfeed';
import { nahraj } from './vystav';
import type {
  KabinaKrok, KabinaProdej, KabinaProdejStav, KabinaStupen, KabinaTexty, KabinaTrh, KabinaZajemce
} from '../../shared/zkusebna';

/**
 * Prodej z kabiny — sleva za víc kusů, doprava zdarma a vzhled e-mailem.
 *
 * Patrik (5. 12.): „zakomponuj možnost si vzhledy poslat mailem, kdy
 * aplikace bude sbírat adresy a poté by posílala připomenutí k nákupu …
 * nabídka nějakých kupónů, když člověk vloží na model a koupí ještě něco
 * dalšího … možnost toto vše detailně nastavit v aplikaci, slevové kódy
 * bych vytvořil v Upgates a vložil do aplikace". Posílá se přes Resend.
 *
 * ## Jak to teče
 *
 *  1. Kabina na e-shopu zapíše do Supabase řádek „pošlete mi vzhled"
 *     (e-mail, souhlas s připomínkami, kusy, odkaz na vzhled, obrázek).
 *     Veřejný klíč smí do tabulky jen vkládat — číst ji nemůže nikdo
 *     kromě aplikace s tajným klíčem. Stejný vzor jako měření zdrojů.
 *  2. Aplikace každé dvě minuty vezme nové řádky, obrázek nahraje do
 *     veřejného úložiště (do e-mailu se nevkládá jako příloha) a pošle
 *     e-mail se vzhledem.
 *  3. Kdo zaškrtl připomínky, dostane podle nastavení další e-maily —
 *     jen mezi danými hodinami, a jen dokud nenakoupil a neodhlásil se.
 *     Nákup se pozná podle e-mailu v objednávkách z feedu.
 *
 * ## Proč stav v Supabase, ne v aplikaci
 *
 * Aplikace běží na několika počítačích. Kdyby si každý pamatoval, komu
 * co poslal, poslaly by dva počítače tentýž e-mail dvakrát. Krok se
 * proto zabírá podmíněným zápisem přímo v tabulce („jen když je krok
 * pořád 0") — kdo zápis vyhraje, ten posílá, druhý řádek přeskočí.
 *
 * ## Co je poctivé a co ne
 *
 * Bez zaškrtnutí odejde jen jeden e-mail, ten, o který zákazník sám
 * požádal. Připomínky mají v každém e-mailu odkaz na odhlášení a hlavičku
 * List-Unsubscribe. Žádné vymyšlené odpočty ani „poslední kusy".
 */

export const TABULKA_ZAJEMCU = 'quentino_kabina_zajemci';
export const TABULKA_ODHLASENI = 'quentino_kabina_odhlaseni';

export const PRODEJ_SQL = `create table if not exists public.${TABULKA_ZAJEMCU} (
  id uuid primary key,
  vytvoreno timestamptz not null default now(),
  email text not null check (char_length(email) between 3 and 200),
  souhlas boolean not null default false,
  jazyk text not null default 'cz' check (char_length(jazyk) <= 5),
  web text not null default '' check (char_length(web) <= 80),
  odkaz text not null default '' check (char_length(odkaz) <= 4000),
  produkty jsonb not null default '[]'::jsonb check (pg_column_size(produkty) < 24000),
  suma numeric not null default 0,
  mena text not null default '' check (char_length(mena) <= 8),
  obrazek text not null default '' check (char_length(obrazek) <= 700000),
  krok int not null default 0,
  krok_kdy timestamptz,
  chyby int not null default 0,
  chyba text not null default '',
  obrazek_url text not null default '',
  odhlaseno boolean not null default false,
  nahrazeno boolean not null default false,
  nakoupeno text not null default '',
  nakup_suma numeric not null default 0,
  nakup_kdy timestamptz,
  kupon text not null default ''
);
create index if not exists ${TABULKA_ZAJEMCU}_vytvoreno on public.${TABULKA_ZAJEMCU} (vytvoreno);
create index if not exists ${TABULKA_ZAJEMCU}_email on public.${TABULKA_ZAJEMCU} (email);
alter table public.${TABULKA_ZAJEMCU} enable row level security;
drop policy if exists "kabina vklada" on public.${TABULKA_ZAJEMCU};
create policy "kabina vklada" on public.${TABULKA_ZAJEMCU} for insert to anon
  with check (krok = 0 and chyby = 0 and odhlaseno = false and nahrazeno = false
    and nakoupeno = '' and obrazek_url = '' and kupon = '');
grant insert on public.${TABULKA_ZAJEMCU} to anon;
create table if not exists public.${TABULKA_ODHLASENI} (
  id bigint generated always as identity primary key,
  zajemce uuid not null,
  kdy timestamptz not null default now()
);
alter table public.${TABULKA_ODHLASENI} enable row level security;
drop policy if exists "kabina odhlasuje" on public.${TABULKA_ODHLASENI};
create policy "kabina odhlasuje" on public.${TABULKA_ODHLASENI} for insert to anon with check (true);
grant insert on public.${TABULKA_ODHLASENI} to anon;`;

/* ------------------------------------------------------------ nastavení */

const KLIC = 'kabinaProdej';
const KLIC_RESEND = 'kabinaResend';
const KLIC_BEH = 'kabinaProdejBeh';
const KLIC_KURZOR = 'kabinaOdhlaseniKurzor';
const TRHY: KabinaTrh[] = ['cz', 'sk', 'en'];

const tx = (cz: string, sk: string, en: string): KabinaTexty => ({ cz, sk, en });

export function vychoziProdej(): KabinaProdej {
  return {
    stupne: [],
    ukazatSlevu: 'blizko',
    blizko: 30,
    doprava: { cz: 0, sk: 0, en: 0 },
    email: {
      zapnuto: false,
      odesilatel: '',
      odpovedet: '',
      souhlas: tx('Souhlasím se zasíláním e-mailů', 'Súhlasím so zasielaním e-mailov', 'I agree to receive emails'),
      podminky: tx('', '', ''),
      podminkyText: tx('podmínky', 'podmienky', 'terms'),
      souhlasPovinny: false,
      souhlasChyba: tx(
        'Pro zaslání vzhledu potřebujeme váš souhlas.',
        'Na zaslanie vzhľadu potrebujeme váš súhlas.',
        'We need your consent to send the look.'
      ),
      pobidka: tx('', '', ''),
      uvod: {
        predmet: tx('Váš vzhled ze zkušební kabiny', 'Váš vzhľad zo skúšobnej kabínky', 'Your look from the fitting room'),
        text: tx(
          'Tady je vzhled, který jste si složil(a) v naší zkušební kabině. Odkazem ho kdykoli otevřete a jedním klepnutím vložíte do košíku.',
          'Tu je vzhľad, ktorý ste si poskladali v našej skúšobnej kabínke. Odkazom ho kedykoľvek otvoríte a jedným ťuknutím vložíte do košíka.',
          'Here is the look you put together in our fitting room. The link opens it any time — one tap puts it in your cart.'
        )
      },
      kroky: [
        {
          zapnuto: true, poHodinach: 24,
          predmet: tx('Váš vzhled na vás pořád čeká', 'Váš vzhľad na vás stále čaká', 'Your look is still waiting'),
          text: tx(
            'Uložili jste si vzhled ze zkušební kabiny. Kdybyste váhal(a) s barvou nebo velikostí, odpovězte na tento e-mail — rádi poradíme.',
            'Uložili ste si vzhľad zo skúšobnej kabínky. Ak váhate s farbou alebo veľkosťou, odpovedzte na tento e-mail — radi poradíme.',
            'You saved a look in our fitting room. If you are unsure about the colour or size, just reply to this email — we are happy to help.'
          ),
          kupon: { kod: tx('', '', ''), zasoba: tx('', '', ''), sleva: tx('', '', '') }
        },
        {
          zapnuto: false, poHodinach: 72,
          predmet: tx('{sleva} na váš vzhled', '{sleva} na váš vzhľad', '{sleva} on your look'),
          text: tx(
            'Ještě jste se nerozhodl(a)? Na vzhled ze zkušební kabiny máte {sleva}. Stačí v košíku zadat kód.',
            'Ešte ste sa nerozhodli? Na vzhľad zo skúšobnej kabínky máte {sleva}. Stačí v košíku zadať kód.',
            'Still deciding? You get {sleva} on your fitting-room look. Just enter the code in your cart.'
          ),
          kupon: { kod: tx('', '', ''), zasoba: tx('', '', ''), sleva: tx('slevu 10 %', 'zľavu 10 %', '10% off') }
        }
      ],
      zaHodinu: 60,
      od: 8,
      do: 20
    }
  };
}

const text = (v: unknown, max = 2000) => String(v ?? '').slice(0, max);
const texty = (v: any, zaklad: KabinaTexty, max = 2000): KabinaTexty => ({
  cz: v && v.cz !== undefined ? text(v.cz, max) : zaklad.cz,
  sk: v && v.sk !== undefined ? text(v.sk, max) : zaklad.sk,
  en: v && v.en !== undefined ? text(v.en, max) : zaklad.en
});
/** Kód pro každý jazyk; starší nastavení mělo jeden společný (řetězec) — platí pak pro všechny. */
const kodyTrhu = (v: any, max: number, orezat = true): KabinaTexty => {
  const t = (x: unknown) => (orezat ? text(x, max).trim() : text(x, max));
  if (typeof v === 'string') return { cz: t(v), sk: t(v), en: t(v) };
  return { cz: t(v?.cz), sk: t(v?.sk), en: t(v?.en) };
};
const cislo = (v: unknown, min: number, max: number, zaklad: number) => {
  const n = Number(v);
  return Number.isFinite(n) ? Math.max(min, Math.min(max, n)) : zaklad;
};

/** Uložené nastavení doplněné o výchozí hodnoty — i po přidání nové volby v nové verzi. */
export function nastaveniProdeje(): KabinaProdej {
  const z = vychoziProdej();
  let u: any = {};
  try { u = JSON.parse(getSetting(KLIC, '{}') || '{}') || {}; } catch { u = {}; }
  const e = u.email ?? {};
  const prazdny = tx('', '', '');
  return {
    stupne: (Array.isArray(u.stupne) ? u.stupne : []).slice(0, 6).map((s: any): KabinaStupen => {
      const od = {
        cz: Math.round(cislo(s?.od?.cz, 0, 1e6, 0)), sk: Math.round(cislo(s?.od?.sk, 0, 1e5, 0)), en: Math.round(cislo(s?.od?.en, 0, 1e5, 0))
      };
      const podleCastky = od.cz > 0 || od.sk > 0 || od.en > 0;
      return {
        od,
        /* Starší stupeň „od N kusů" platí, dokud se mu nezadá částka */
        kusu: podleCastky ? 0 : Math.round(cislo(s?.kusu, 0, 50, 0)),
        sleva: texty(s?.sleva, prazdny, 120),
        kod: kodyTrhu(s?.kod, 60)
      };
    }),
    ukazatSlevu: u.ukazatSlevu === 'odchod' || u.ukazatSlevu === 'vzdy' ? u.ukazatSlevu : 'blizko',
    blizko: Math.round(cislo(u.blizko, 5, 90, 30)),
    doprava: {
      cz: cislo(u.doprava?.cz, 0, 1e6, 0), sk: cislo(u.doprava?.sk, 0, 1e5, 0), en: cislo(u.doprava?.en, 0, 1e5, 0)
    },
    email: {
      zapnuto: e.zapnuto === true,
      odesilatel: text(e.odesilatel ?? z.email.odesilatel, 200),
      odpovedet: text(e.odpovedet ?? z.email.odpovedet, 200),
      souhlas: texty(e.souhlas, z.email.souhlas, 300),
      podminky: texty(e.podminky, z.email.podminky, 400),
      podminkyText: texty(e.podminkyText, z.email.podminkyText, 60),
      souhlasPovinny: e.souhlasPovinny === true,
      souhlasChyba: texty(e.souhlasChyba, z.email.souhlasChyba, 200),
      pobidka: texty(e.pobidka, z.email.pobidka, 200),
      uvod: {
        predmet: texty(e.uvod?.predmet, z.email.uvod.predmet, 200),
        text: texty(e.uvod?.text, z.email.uvod.text)
      },
      kroky: (Array.isArray(e.kroky) ? e.kroky : z.email.kroky).slice(0, 5).map((k: any, i: number): KabinaKrok => {
        const zk = z.email.kroky[i] ?? z.email.kroky[z.email.kroky.length - 1];
        return {
          zapnuto: k?.zapnuto !== false,
          poHodinach: Math.round(cislo(k?.poHodinach, 1, 24 * 60, zk.poHodinach)),
          predmet: texty(k?.predmet, zk.predmet, 200),
          text: texty(k?.text, zk.text),
          kupon: {
            kod: kodyTrhu(k?.kupon?.kod, 60),
            zasoba: kodyTrhu(k?.kupon?.zasoba, 200_000, false),
            sleva: texty(k?.kupon?.sleva, prazdny, 120)
          }
        };
      }),
      zaHodinu: Math.round(cislo(e.zaHodinu, 1, 1000, z.email.zaHodinu)),
      od: Math.round(cislo(e.od, 0, 23, z.email.od)),
      do: Math.round(cislo(e.do, 1, 24, z.email.do))
    }
  };
}

export function ulozProdej(co: Partial<KabinaProdej>): KabinaProdej {
  const ted = nastaveniProdeje();
  const nove = { ...ted, ...co, email: { ...ted.email, ...(co.email ?? {}) } };
  setSetting(KLIC, JSON.stringify(nove));
  return nastaveniProdeje();
}

export function ulozResend(klic: string): void {
  setSetting(KLIC_RESEND, klic.trim() ? encrypt(klic.trim()) : '');
}

function resendKlic(): string {
  const k = getSetting(KLIC_RESEND, '') || '';
  return k ? decrypt(k) || '' : '';
}

/**
 * Co z nastavení jde do dat kabiny na e-shopu. Jen veřejné věci: kódy
 * slev (ty zákazník stejně uvidí), částky, texty a veřejný klíč, který
 * smí do tabulky jen vkládat.
 */
export function prodejProKabinu(): {
  stupne: KabinaStupen[]; doprava: Record<KabinaTrh, number>; ukazatSlevu: KabinaProdej['ukazatSlevu']; blizko: number;
  email?: {
    url: string; klic: string; tabulka: string; odhlaseni: string; souhlas: KabinaTexty; pobidka: KabinaTexty;
    podminky: KabinaTexty; podminkyText: KabinaTexty; souhlasPovinny: boolean; souhlasChyba: KabinaTexty;
  };
} {
  const n = nastaveniProdeje();
  const p = pripojeni();
  /* Kód je nepovinný: sleva od hodnoty objednávky se v Upgates umí odečíst sama */
  const stupne = n.stupne.filter(s => TRHY.some(t => s.sleva[t] && (s.od[t] > 0 || s.kusu > 0)));
  const out: ReturnType<typeof prodejProKabinu> = { stupne, doprava: n.doprava, ukazatSlevu: n.ukazatSlevu, blizko: n.blizko };
  if (n.email.zapnuto && p.url && p.anon) {
    out.email = {
      url: p.url, klic: p.anon, tabulka: TABULKA_ZAJEMCU, odhlaseni: TABULKA_ODHLASENI,
      souhlas: n.email.souhlas, pobidka: n.email.pobidka, podminky: n.email.podminky,
      podminkyText: n.email.podminkyText, souhlasPovinny: n.email.souhlasPovinny, souhlasChyba: n.email.souhlasChyba
    };
  }
  return out;
}

/* ------------------------------------------------------------- Supabase */

async function sb(cesta: string, init: RequestInit = {}): Promise<any> {
  const p = pripojeni();
  if (!p.url || !p.tajny) throw new Error('Chybí adresa Supabase nebo tajný klíč (Reklamy → Zdroj objednávek, nebo úložiště médií).');
  const res = await supabaseFetch(`${p.url}/rest/v1/${cesta}`, {
    ...init,
    headers: {
      apikey: p.tajny, Authorization: `Bearer ${p.tajny}`, 'Content-Type': 'application/json',
      ...(init.headers as Record<string, string> ?? {})
    }
  });
  const telo: any = res.status === 204 ? null : await res.json().catch(() => null);
  if (res.status === 404 || /does not exist|relation|schema cache/i.test(String(telo?.message ?? ''))) {
    throw new Error(`Tabulka ${TABULKA_ZAJEMCU} v Supabase není — spusť jednou SQL z nastavení prodeje.`);
  }
  if (res.status === 401 || res.status === 403) throw new Error('Supabase odmítlo klíč — je potřeba tajný (service_role) klíč.');
  if (!res.ok) throw new Error(`Supabase: HTTP ${res.status} ${String(telo?.message ?? '').slice(0, 160)}`);
  return telo;
}

/** Podmíněná změna řádku — vrátí ho, jen když podmínka ještě platila (tedy zápis vyhrál tenhle počítač). */
async function zaber(id: string, podminka: string, zmena: Record<string, unknown>): Promise<any | null> {
  const r = await sb(`${TABULKA_ZAJEMCU}?id=eq.${encodeURIComponent(id)}&${podminka}`, {
    method: 'PATCH', headers: { Prefer: 'return=representation' }, body: JSON.stringify(zmena)
  });
  return Array.isArray(r) && r.length ? r[0] : null;
}

async function zmen(filtr: string, zmena: Record<string, unknown>): Promise<void> {
  await sb(`${TABULKA_ZAJEMCU}?${filtr}`, { method: 'PATCH', headers: { Prefer: 'return=minimal' }, body: JSON.stringify(zmena) });
}

/* --------------------------------------------------------------- e-mail */

interface Radek {
  id: string; vytvoreno: string; email: string; souhlas: boolean; jazyk: string; web: string;
  odkaz: string; produkty: any[]; suma: number; mena: string; obrazek?: string; obrazek_url: string;
  krok: number; krok_kdy: string | null; chyby: number; chyba: string; odhlaseno: boolean;
  nahrazeno: boolean; nakoupeno: string; nakup_suma: number; kupon: string;
}

const SLOVA: Record<KabinaTrh, Record<string, string>> = {
  cz: {
    otevrit: 'Otevřít vzhled a vložit do košíku', celkem: 'Celkem', ks: 'ks', kod: 'Slevový kód',
    kodRada: 'Zadejte ho v košíku.', stupen: 'Za {kusu} a více kusů máte {sleva} — v košíku zadejte kód',
    stupenCastka: 'Váš vzhled je nad {castka} — máte {sleva}', stupenKod: 'v košíku zadejte kód', stupenSama: 'Sleva se v košíku odečte sama.',
    pata: 'Tento e-mail jste si poslal(a) ze zkušební kabiny na {web}.',
    odhlasit: 'Nechci další připomínky', poradime: 'Odpovězte na tento e-mail, rádi poradíme.'
  },
  sk: {
    otevrit: 'Otvoriť vzhľad a vložiť do košíka', celkem: 'Spolu', ks: 'ks', kod: 'Zľavový kód',
    kodRada: 'Zadajte ho v košíku.', stupen: 'Za {kusu} a viac kusov máte {sleva} — v košíku zadajte kód',
    stupenCastka: 'Váš vzhľad je nad {castka} — máte {sleva}', stupenKod: 'v košíku zadajte kód', stupenSama: 'Zľava sa v košíku odpočíta sama.',
    pata: 'Tento e-mail ste si poslali zo skúšobnej kabínky na {web}.',
    odhlasit: 'Nechcem ďalšie pripomienky', poradime: 'Odpovedzte na tento e-mail, radi poradíme.'
  },
  en: {
    otevrit: 'Open the look and add it to your cart', celkem: 'Total', ks: 'pcs', kod: 'Discount code',
    kodRada: 'Enter it in your cart.', stupen: 'With {kusu} or more items you get {sleva} — enter the code in your cart',
    stupenCastka: 'Your look is over {castka} — you get {sleva}', stupenKod: 'enter the code in your cart', stupenSama: 'The discount is applied in your cart automatically.',
    pata: 'You sent yourself this email from the fitting room on {web}.',
    odhlasit: 'No more reminders', poradime: 'Just reply to this email, we are happy to help.'
  }
};

const esc = (s: unknown) => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]!));

function trhZ(jazyk: string): KabinaTrh {
  return jazyk === 'sk' || jazyk === 'en' ? jazyk : 'cz';
}

function sUtm(odkaz: string, kampan: string): string {
  if (!/^https?:\/\//i.test(odkaz)) return odkaz;
  const spojka = odkaz.includes('?') ? '&' : '?';
  return `${odkaz}${spojka}utm_source=kabina&utm_medium=email&utm_campaign=${encodeURIComponent(kampan)}`;
}

function castka(n: number, mena: string, trh: KabinaTrh): string {
  const misto = trh === 'en' ? 'en-GB' : trh === 'sk' ? 'sk-SK' : 'cs-CZ';
  return `${new Intl.NumberFormat(misto).format(Math.round(n))} ${mena || (trh === 'cz' ? 'Kč' : '€')}`;
}

export interface Zprava { predmet: string; html: string; text: string; odhlasit: string }

/** Sestaví e-mail — hlavní vzhled (krok 0) nebo připomínku. */
export function sestavEmail(r: Radek, krok: { predmet: string; text: string; kupon?: { kod: string; sleva: string } | null },
  nastaveni: KabinaProdej, kampan: string): Zprava {
  const trh = trhZ(r.jazyk);
  const s = SLOVA[trh];
  const web = String(r.web || 'quentino.cz').replace(/^www\./, '');
  const odhlasit = `https://${r.web || 'www.quentino.cz'}/?kabina_odhlasit=${encodeURIComponent(r.id)}`;
  const odkaz = sUtm(r.odkaz, kampan);
  const kusy = (Array.isArray(r.produkty) ? r.produkty : []).slice(0, 12);
  const kusu = kusy.reduce((a, p) => a + (Number(p?.pocet) || 1), 0);
  const nahrad = (t: string) => t
    .split('{sleva}').join(krok.kupon?.sleva || '')
    .split('{kod}').join(krok.kupon?.kod || '');
  const predmet = nahrad(krok.predmet).trim();
  const uvod = nahrad(krok.text).trim();

  /* Sleva, na kterou vzhled dosáhl (hodnotou, u starších stupňů počtem kusů) — připomene se i s kódem */
  const suma = Number(r.suma) || 0;
  const stupen = nastaveni.stupne
    .filter(st => st.sleva[trh] && (st.od?.[trh] > 0 ? st.od[trh] <= suma : st.kusu > 0 && st.kusu <= kusu))
    .sort((a, b) => (b.od?.[trh] || 0) - (a.od?.[trh] || 0) || b.kusu - a.kusu)[0];

  const radky = kusy.map(p => `
    <tr>
      <td style="padding:8px 0;width:64px;vertical-align:top">${p?.obrazek ? `<img src="${esc(p.obrazek)}" width="56" height="56" alt="" style="display:block;width:56px;height:56px;object-fit:cover;border-radius:8px;background:#f4f4f5">` : ''}</td>
      <td style="padding:8px 0 8px 10px;vertical-align:top;font-size:14px;line-height:1.4;color:#18181b">
        <a href="${esc(sUtm(String(p?.url || ''), kampan))}" style="color:#18181b;text-decoration:none;font-weight:600">${esc(p?.nazev)}</a>
        <div style="color:#71717a;font-size:13px">${esc(p?.cena)}${Number(p?.pocet) > 1 ? ` · ${Number(p.pocet)} ${s.ks}` : ''}</div>
      </td>
    </tr>`).join('');

  const boxKodu = (nadpis: string, kod: string, rada: string) => `
    <tr><td style="padding:14px 0 4px">
      <div style="border:1px dashed #16a34a;background:#f0fdf4;border-radius:12px;padding:12px 14px;font-size:14px;color:#166534;line-height:1.45">
        ${esc(nadpis)}${kod ? `<br><b style="font-size:18px;letter-spacing:.04em">${esc(kod)}</b>` : ''}${rada ? `<br><span style="font-size:13px">${esc(rada)}</span>` : ''}
      </div>
    </td></tr>`;

  const kupon = krok.kupon && krok.kupon.kod
    ? boxKodu(`${s.kod}${krok.kupon.sleva ? ` — ${krok.kupon.sleva}` : ''}`, krok.kupon.kod, s.kodRada) : '';
  const kodStupne = !kupon && stupen
    ? (stupen.od?.[trh] > 0
      ? boxKodu(s.stupenCastka.replace('{castka}', castka(stupen.od[trh], r.mena, trh)).replace('{sleva}', stupen.sleva[trh])
        + (stupen.kod[trh] ? ` — ${s.stupenKod}` : ''), stupen.kod[trh], stupen.kod[trh] ? '' : s.stupenSama)
      : stupen.kod[trh] ? boxKodu(s.stupen.replace('{kusu}', String(stupen.kusu)).replace('{sleva}', stupen.sleva[trh]), stupen.kod[trh], '') : '')
    : '';
  const obrazek = r.obrazek_url
    ? `<tr><td style="padding:6px 0 10px" align="center"><a href="${esc(odkaz)}"><img src="${esc(r.obrazek_url)}" width="280" alt="" style="display:block;width:280px;max-width:100%;height:auto;border-radius:14px;background:#f4f4f5"></a></td></tr>` : '';
  const pataOdhlaseni = r.souhlas
    ? ` <a href="${esc(odhlasit)}" style="color:#71717a">${esc(s.odhlasit)}</a>` : '';

  const html = `<!doctype html><html lang="${trh === 'cz' ? 'cs' : trh}"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${esc(predmet)}</title></head>
<body style="margin:0;padding:0;background:#f4f4f5;font-family:-apple-system,Segoe UI,Roboto,Helvetica,Arial,sans-serif">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f4f4f5;padding:24px 12px"><tr><td align="center">
<table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:520px;background:#ffffff;border-radius:16px;padding:24px 22px">
  <tr><td style="font-size:13px;letter-spacing:.12em;text-transform:uppercase;color:#71717a;padding-bottom:8px">Quentino</td></tr>
  <tr><td style="font-size:22px;font-weight:700;color:#18181b;line-height:1.25;padding-bottom:10px">${esc(predmet)}</td></tr>
  <tr><td style="font-size:15px;line-height:1.55;color:#3f3f46;padding-bottom:12px">${esc(uvod).replace(/\n/g, '<br>')}</td></tr>
  ${obrazek}
  <tr><td><table role="presentation" width="100%" cellpadding="0" cellspacing="0">${radky}</table></td></tr>
  <tr><td style="padding:10px 0 0;border-top:1px solid #f0f0f2;font-size:15px;color:#18181b"><b>${esc(s.celkem)}: ${esc(castka(Number(r.suma) || 0, r.mena, trh))}</b></td></tr>
  ${kupon}${kodStupne}
  <tr><td style="padding:18px 0 6px" align="center">
    <a href="${esc(odkaz)}" style="display:inline-block;background:#18181b;color:#ffffff;text-decoration:none;font-weight:600;font-size:15px;padding:14px 22px;border-radius:12px">${esc(s.otevrit)}</a>
  </td></tr>
  <tr><td style="padding-top:8px;font-size:13px;color:#71717a;line-height:1.5" align="center">${esc(s.poradime)}</td></tr>
</table>
<p style="max-width:520px;font-size:12px;line-height:1.5;color:#71717a;margin:14px auto 0;text-align:center">${esc(s.pata.replace('{web}', web))}${pataOdhlaseni}</p>
</td></tr></table></body></html>`;

  const txt = [
    predmet, '', uvod, '',
    ...kusy.map(p => `• ${p?.nazev ?? ''} — ${p?.cena ?? ''}${Number(p?.pocet) > 1 ? ` × ${Number(p.pocet)}` : ''}`),
    `${s.celkem}: ${castka(Number(r.suma) || 0, r.mena, trh)}`,
    krok.kupon?.kod ? `\n${s.kod}: ${krok.kupon.kod} (${s.kodRada})` : stupen ? `\n${stupen.kod[trh] ? `${stupen.kod[trh]} — ` : ''}${stupen.sleva[trh]}${stupen.kod[trh] ? '' : ` (${s.stupenSama})`}` : '',
    '', `${s.otevrit}: ${odkaz}`, '', s.poradime,
    r.souhlas ? `\n${s.odhlasit}: ${odhlasit}` : ''
  ].join('\n');
  return { predmet, html, text: txt, odhlasit };
}

type Posli = (z: { komu: string; predmet: string; html: string; text: string; odhlasit: string; idem: string }) => Promise<void>;

async function resend(z: { komu: string; predmet: string; html: string; text: string; odhlasit: string; idem: string }): Promise<void> {
  const n = nastaveniProdeje();
  const klic = resendKlic();
  if (!klic) throw new Error('Chybí klíč k Resendu.');
  if (!n.email.odesilatel) throw new Error('Chybí odesílatel (např. Quentino <kabina@quentino.cz>).');
  const res = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { Authorization: `Bearer ${klic}`, 'Content-Type': 'application/json', 'Idempotency-Key': z.idem.slice(0, 250) },
    body: JSON.stringify({
      from: n.email.odesilatel,
      to: [z.komu],
      reply_to: n.email.odpovedet || undefined,
      subject: z.predmet,
      html: z.html,
      text: z.text,
      headers: z.odhlasit ? { 'List-Unsubscribe': `<${z.odhlasit}>` } : undefined
    })
  });
  if (!res.ok) {
    const telo: any = await res.json().catch(() => null);
    throw new Error(`Resend: ${res.status} ${String(telo?.message ?? telo?.name ?? '').slice(0, 200)}`);
  }
}

let posilac: Posli = resend;
/** Testy podstrčí vlastní odesílání. */
export function nastavPosilani(f: Posli | null): void { posilac = f ?? resend; }

/* ------------------------------------------------------------ zpracování */

function vHodinach(n: KabinaProdej, ted: Date): boolean {
  const h = ted.getHours();
  return n.email.od < n.email.do ? h >= n.email.od && h < n.email.do : h >= n.email.od || h < n.email.do;
}

/** Kód pro připomínku v jazyce zákazníka: společný, nebo volný ze zásoby. */
async function kodProKrok(k: KabinaKrok, trh: KabinaTrh): Promise<string> {
  const zasoba = k.kupon.zasoba[trh].split(/[\s,;]+/).map(one => one.trim()).filter(Boolean);
  if (!zasoba.length) return k.kupon.kod[trh];
  const pouzite = await sb(`${TABULKA_ZAJEMCU}?select=kupon&kupon=neq.&limit=10000`) as { kupon: string }[];
  const vzate = new Set(pouzite.map(one => one.kupon));
  const volne = zasoba.filter(one => !vzate.has(one));
  if (!volne.length) return k.kupon.kod[trh];
  /* Náhodně z volných — dva počítače najednou tak skoro nikdy nesáhnou po stejném */
  return volne[Math.floor(Math.random() * Math.min(volne.length, 20))];
}

async function nahrajObrazek(r: Radek): Promise<string> {
  if (r.obrazek_url) return r.obrazek_url;
  const m = /^data:image\/(jpeg|png|webp);base64,(.+)$/.exec(String(r.obrazek || ''));
  if (!m) return '';
  try {
    const data = Buffer.from(m[2], 'base64');
    if (data.length < 500 || data.length > 600_000) return '';
    const pripona = m[1] === 'jpeg' ? 'jpg' : m[1];
    return await nahraj(`kabina/vzhledy/${r.id}.${pripona}`, new Uint8Array(data), `image/${m[1]}`, 'public, max-age=31536000, immutable');
  } catch {
    return '';
  }
}

function stavBehu(): { kdy: string | null; chyba: string | null; odeslano: number } {
  try { return JSON.parse(getSetting(KLIC_BEH, '') || 'null') ?? { kdy: null, chyba: null, odeslano: 0 }; }
  catch { return { kdy: null, chyba: null, odeslano: 0 }; }
}

let bezi = false;

/**
 * Jedno kolo: odhlášení, nákupy, nové vzhledy, připomínky. Volá se
 * z plánovače každé dvě minuty a z tlačítka v aplikaci.
 */
export async function zpracuj(ted = new Date()): Promise<{ odeslano: number; chyba: string | null }> {
  const n = nastaveniProdeje();
  if (!n.email.zapnuto || bezi) return { odeslano: 0, chyba: null };
  const p = pripojeni();
  if (!p.url || !p.tajny || !resendKlic()) return { odeslano: 0, chyba: null };
  bezi = true;
  let odeslano = 0;
  let chyba: string | null = null;
  try {
    await odhlaseni();
    await nakupy();

    /* Strop za hodinu — kdyby někdo formulář zneužil k rozesílání */
    const hodina = new Date(ted.getTime() - 3600_000).toISOString();
    const posledni = await sb(`${TABULKA_ZAJEMCU}?select=id&krok_kdy=gte.${encodeURIComponent(hodina)}&limit=2000`) as any[];
    let zbyva = Math.max(0, n.email.zaHodinu - posledni.length);

    /* 1) Nové vzhledy — odejdou hned, bez ohledu na hodinu (zákazník o ně právě požádal) */
    const nove = await sb(`${TABULKA_ZAJEMCU}?krok=eq.0&order=vytvoreno.asc&limit=25&select=*`) as Radek[];
    for (const r of nove) {
      if (zbyva <= 0) break;
      /* Stejná adresa víckrát za den: pojistka proti zahlcení cizí schránky */
      const den = new Date(ted.getTime() - 86_400_000).toISOString();
      const dnes = await sb(`${TABULKA_ZAJEMCU}?select=id&email=eq.${encodeURIComponent(r.email)}&krok=gte.1&krok_kdy=gte.${encodeURIComponent(den)}&limit=10`) as any[];
      if (dnes.length >= 5) {
        await zaber(r.id, 'krok=eq.0', { krok: -2, krok_kdy: ted.toISOString(), chyba: 'Víc než 5 vzhledů za den na jednu adresu — neodesláno.' });
        continue;
      }
      const moje = await zaber(r.id, 'krok=eq.0', { krok: 1, krok_kdy: ted.toISOString() }) as Radek | null;
      if (!moje) continue;
      try {
        const url = await nahrajObrazek(moje);
        const s = { ...moje, obrazek_url: url };
        const trh = trhZ(moje.jazyk);
        const z = sestavEmail(s, { predmet: n.email.uvod.predmet[trh], text: n.email.uvod.text[trh] }, n, 'vzhled');
        await posilac({ komu: moje.email, predmet: z.predmet, html: z.html, text: z.text, odhlasit: moje.souhlas ? z.odhlasit : '', idem: `qkb-${moje.id}-1` });
        await zmen(`id=eq.${moje.id}`, { obrazek_url: url, obrazek: '', chyba: '' });
        /* Starší vzhledy téže adresy už připomínky nedostanou — jen ten nejnovější */
        if (moje.souhlas) {
          await zmen(`email=eq.${encodeURIComponent(moje.email)}&id=neq.${moje.id}&nahrazeno=is.false`, { nahrazeno: true });
        }
        odeslano += 1; zbyva -= 1;
      } catch (e: any) {
        const chybaText = String(e?.message ?? e).slice(0, 300);
        const chyby = (moje.chyby || 0) + 1;
        await zmen(`id=eq.${moje.id}`, { krok: chyby >= 5 ? -1 : 0, chyby, chyba: chybaText }).catch(() => {});
        chyba = chybaText;
      }
    }

    /* 2) Připomínky — jen se souhlasem, jen v denních hodinách */
    if (vHodinach(n, ted) && n.email.kroky.some(k => k.zapnuto)) {
      const max = n.email.kroky.length + 1;
      const cekaji = await sb(`${TABULKA_ZAJEMCU}?souhlas=is.true&odhlaseno=is.false&nahrazeno=is.false&nakoupeno=eq.&krok=gte.1&krok=lt.${max}&order=vytvoreno.asc&limit=200&select=id,vytvoreno,email,souhlas,jazyk,web,odkaz,produkty,suma,mena,obrazek_url,krok,krok_kdy,chyby,chyba,odhlaseno,nahrazeno,nakoupeno,nakup_suma,kupon`) as Radek[];
      for (const r of cekaji) {
        if (zbyva <= 0) break;
        /* Další zapnutý krok — vypnuté se přeskočí */
        let i = r.krok - 1;
        while (i < n.email.kroky.length && !n.email.kroky[i].zapnuto) i += 1;
        if (i >= n.email.kroky.length) continue;
        const k = n.email.kroky[i];
        const kdy = new Date(r.vytvoreno).getTime() + k.poHodinach * 3600_000;
        if (ted.getTime() < kdy) continue;
        const moje = await zaber(r.id, `krok=eq.${r.krok}`, { krok: i + 2, krok_kdy: ted.toISOString() }) as Radek | null;
        if (!moje) continue;
        try {
          const trh = trhZ(moje.jazyk);
          const kod = k.kupon.kod[trh] || k.kupon.zasoba[trh].trim() ? (moje.kupon || await kodProKrok(k, trh)) : '';
          const z = sestavEmail(moje, {
            predmet: k.predmet[trh], text: k.text[trh],
            kupon: kod ? { kod, sleva: k.kupon.sleva[trh] } : null
          }, n, `pripominka-${i + 1}`);
          await posilac({ komu: moje.email, predmet: z.predmet, html: z.html, text: z.text, odhlasit: z.odhlasit, idem: `qkb-${moje.id}-${i + 2}` });
          if (kod && kod !== moje.kupon) await zmen(`id=eq.${moje.id}`, { kupon: kod });
          odeslano += 1; zbyva -= 1;
        } catch (e: any) {
          const chybaText = String(e?.message ?? e).slice(0, 300);
          const chyby = (moje.chyby || 0) + 1;
          await zmen(`id=eq.${moje.id}`, { krok: chyby >= 5 ? -1 : r.krok, chyby, chyba: chybaText }).catch(() => {});
          chyba = chybaText;
        }
      }
    }
  } catch (e: any) {
    chyba = String(e?.message ?? e).slice(0, 300);
  } finally {
    bezi = false;
  }
  const minule = stavBehu();
  setSetting(KLIC_BEH, JSON.stringify({ kdy: ted.toISOString(), chyba, odeslano: (minule.odeslano || 0) + odeslano }));
  return { odeslano, chyba };
}

/** Odkazy „nechci další připomínky" — označí zájemce i všechny jeho další vzhledy. */
async function odhlaseni(): Promise<void> {
  const kurzor = Number(getSetting(KLIC_KURZOR, '0')) || 0;
  const nove = await sb(`${TABULKA_ODHLASENI}?id=gt.${kurzor}&order=id.asc&limit=200&select=id,zajemce`) as { id: number; zajemce: string }[];
  if (!nove.length) return;
  const ids = [...new Set(nove.map(one => one.zajemce))];
  const radky = await sb(`${TABULKA_ZAJEMCU}?select=email&id=in.(${ids.map(encodeURIComponent).join(',')})`) as { email: string }[];
  const emaily = [...new Set(radky.map(one => one.email))];
  if (emaily.length) {
    await zmen(`email=in.(${emaily.map(e => `"${encodeURIComponent(e.replace(/"/g, ''))}"`).join(',')})`, { odhlaseno: true });
  }
  setSetting(KLIC_KURZOR, String(nove[nove.length - 1].id));
}

/** Nákup podle e-mailu v objednávkách: připomínky skončí a do přehledu se zapíše tržba. */
async function nakupy(): Promise<void> {
  const od = new Date(Date.now() - 35 * 86_400_000).toISOString();
  const otevrene = await sb(`${TABULKA_ZAJEMCU}?select=id,email,vytvoreno&nakoupeno=eq.&krok=gte.1&vytvoreno=gte.${encodeURIComponent(od)}&limit=1000`) as { id: string; email: string; vytvoreno: string }[];
  if (!otevrene.length) return;
  const objednavky = ordersSince(36, 3000);
  const podleMailu = new Map<string, typeof objednavky>();
  for (const o of objednavky) {
    const m = String(o.email || '').trim().toLowerCase();
    if (!m) continue;
    if (!podleMailu.has(m)) podleMailu.set(m, []);
    podleMailu.get(m)!.push(o);
  }
  for (const z of otevrene) {
    const kandidati = (podleMailu.get(z.email.trim().toLowerCase()) ?? [])
      .filter(o => new Date(o.createdAt).getTime() >= new Date(z.vytvoreno).getTime() - 60_000)
      .sort((a, b) => a.createdAt.localeCompare(b.createdAt));
    const o = kandidati[0];
    if (!o) continue;
    await zmen(`id=eq.${z.id}`, { nakoupeno: o.code, nakup_suma: Number(o.total) || 0, nakup_kdy: new Date(o.createdAt).toISOString() });
  }
}

/* ---------------------------------------------------------------- přehled */

export async function stav(): Promise<KabinaProdejStav> {
  const p = pripojeni();
  const out: KabinaProdejStav = {
    nastaveni: nastaveniProdeje(),
    maResend: !!resendKlic(),
    supabase: { url: p.url, anon: !!p.anon, tajny: !!p.tajny },
    sql: PRODEJ_SQL,
    beh: stavBehu(),
    souhrn: { vzhledu: 0, souhlas: 0, pripominek: 0, nakoupilo: 0, trzba: {}, odhlaseno: 0 },
    zajemci: []
  };
  if (!p.url || !p.tajny) return out;
  try {
    const radky = await sb(`${TABULKA_ZAJEMCU}?select=id,vytvoreno,email,souhlas,jazyk,produkty,suma,mena,krok,chyba,odhlaseno,nakoupeno,nakup_suma,kupon,obrazek_url&order=vytvoreno.desc&limit=1000`) as Radek[];
    for (const r of radky) {
      if (r.krok >= 1) out.souhrn.vzhledu += 1;
      if (r.souhlas) out.souhrn.souhlas += 1;
      if (r.krok >= 2) out.souhrn.pripominek += r.krok - 1;
      if (r.odhlaseno) out.souhrn.odhlaseno += 1;
      if (r.nakoupeno) {
        out.souhrn.nakoupilo += 1;
        const mena = r.mena || 'Kč';
        out.souhrn.trzba[mena] = (out.souhrn.trzba[mena] ?? 0) + (Number(r.nakup_suma) || 0);
      }
    }
    out.zajemci = radky.slice(0, 100).map((r): KabinaZajemce => ({
      id: r.id, vytvoreno: r.vytvoreno, email: r.email, souhlas: r.souhlas, jazyk: r.jazyk,
      kusu: (Array.isArray(r.produkty) ? r.produkty : []).reduce((a: number, one: any) => a + (Number(one?.pocet) || 1), 0),
      suma: Number(r.suma) || 0, mena: r.mena, krok: r.krok, chyba: r.chyba, odhlaseno: r.odhlaseno,
      nakoupeno: r.nakoupeno, nakupSuma: Number(r.nakup_suma) || 0, kupon: r.kupon, obrazek: r.obrazek_url
    }));
  } catch (e: any) {
    out.beh = { ...out.beh, chyba: String(e?.message ?? e).slice(0, 300) };
  }
  return out;
}

/** Zkušební e-mail na zadanou adresu — s ukázkovým vzhledem, nic se nezapisuje. */
export async function posliZkusebni(komu: string, krok: number, jazyk: KabinaTrh = 'cz'): Promise<void> {
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(komu)) throw new Error('Zadej platnou e-mailovou adresu.');
  const n = nastaveniProdeje();
  const r: Radek = {
    id: '00000000-0000-4000-a000-000000000000', vytvoreno: new Date().toISOString(), email: komu, souhlas: true,
    jazyk, web: jazyk === 'sk' ? 'www.quentino.sk' : jazyk === 'en' ? 'www.wearquentino.com' : 'www.quentino.cz',
    odkaz: 'https://www.quentino.cz/?kabina=', produkty: [
      { nazev: 'Motýlek ukázkový', cena: '490 Kč', pocet: 1, url: 'https://www.quentino.cz/' },
      { nazev: 'Kšandy ukázkové', cena: '890 Kč', pocet: 1, url: 'https://www.quentino.cz/' }
    ], suma: 1380, mena: jazyk === 'cz' ? 'Kč' : '€', obrazek_url: '', krok: 0, krok_kdy: null, chyby: 0, chyba: '',
    odhlaseno: false, nahrazeno: false, nakoupeno: '', nakup_suma: 0, kupon: ''
  };
  const k = krok > 0 ? n.email.kroky[krok - 1] : null;
  const z = k
    ? sestavEmail(r, { predmet: k.predmet[jazyk], text: k.text[jazyk], kupon: (k.kupon.kod[jazyk] || k.kupon.zasoba[jazyk].trim()) ? { kod: k.kupon.kod[jazyk] || k.kupon.zasoba[jazyk].split(/[\s,;]+/).filter(Boolean)[0] || '', sleva: k.kupon.sleva[jazyk] } : null }, n, 'test')
    : sestavEmail(r, { predmet: n.email.uvod.predmet[jazyk], text: n.email.uvod.text[jazyk] }, n, 'test');
  await posilac({ komu, predmet: `[Zkouška] ${z.predmet}`, html: z.html, text: z.text, odhlasit: '', idem: `qkb-test-${Date.now()}` });
}

export const __test = { vHodinach, sUtm, trhZ };
