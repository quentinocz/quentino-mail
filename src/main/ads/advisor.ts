/**
 * Poradce s nástroji — sám si dohledá data a navrhne změny.
 *
 * ## Proč takhle (a ne jedno shrnutí v promptu)
 *
 * První verze dostávala pevné shrnutí za 30 dní a odpovídala jedním JSON
 * objektem. Dvě potíže: na „jak dopadl říjen" nebo „co hledají lidé, kteří
 * kliknou na kšandy" data neměla, a JSON s českými uvozovkami uvnitř textu
 * se rozbíjel — Patrik (22. 11.) dostal na obrazovku syrový JSON.
 *
 * Teď má model **nástroje**: přehled za libovolné období, kampaně, jednu
 * kampaň po dnech, produkty s filtry, hledané dotazy, objednávky, sezóny,
 * návrhy a změny, nastavení. Sám si řekne, co potřebuje, a odpověď píše
 * jako obyčejný text. Změny jdou přes nástroj `navrhnout_zmeny` — z kroků
 * vzniknou běžné návrhy přes stejné pojistky jako u enginu (chat.draftsFrom);
 * co neprojde, se vrátí modelu i člověku s důvodem. Nic se neprovede samo.
 *
 * Rozhovory se ukládají (chats.ts) a sdílejí mezi Macy.
 */
import { BrowserWindow } from 'electron';
import { client, recordUsage } from '../ai';
import { getSettings } from '../settings';
import { getDb } from '../db';
import type { AdsCampaignPlan, AdsChatReply, AdsChatTurn, AdsProposal } from '../../shared/ads';
import * as plansMod from './plans';
import * as ga4 from '../ga4';
import * as gdata from '../ga4data';
import * as mergado from './mergado';
import * as google from './google';
import { activeAccounts } from './store';
import { MARKET_LABELS } from '../../shared/ads';
import * as ads from './index';
import * as chat from './chat';
import * as chats from './chats';
import * as prop from './proposals';
import { getAdsConfig, accountInfo, accountCzk } from './store';

/* ---------- nástroje ---------- */

const PERIOD = {
  dni: { type: 'number', description: 'Posledních N dní končících včerejškem (výchozí 30). Nepoužívej s od/do.' },
  od: { type: 'string', description: 'Začátek období YYYY-MM-DD (s „do")' },
  do: { type: 'string', description: 'Konec období YYYY-MM-DD (s „od")' },
  trh: { type: 'string', enum: ['all', 'cz', 'sk', 'en'], description: 'Trh; all = všechny (výchozí trh rozhovoru)' }
};

export const TOOLS = [
  {
    name: 'prehled',
    description: 'Souhrn za období proti stejně dlouhému předchozímu: zisk po reklamě, obrat, náklady, objednávky, PNO, '
      + 'systémy (Google, Sklik, Meta), trhy, upozornění a zisk/náklady po dnech.',
    input_schema: { type: 'object', properties: { ...PERIOD } }
  },
  {
    name: 'kampane',
    description: 'Všechny kampaně za období: systém, trh, typ, stav, denní rozpočet (a jestli je sdílený / omezený rozpočtem), '
      + 'nabízení a cílové ROAS, útrata, konverze, hodnota, zisk, PNO a cílové PNO. ID kampaní potřebuješ pro návrhy.',
    input_schema: { type: 'object', properties: { ...PERIOD, system: { type: 'string', enum: ['google', 'sklik', 'meta'] } } }
  },
  {
    name: 'kampan_po_dnech',
    description: 'Jedna kampaň den po dni (náklady, kliky, konverze, hodnota) — na trend a výkyvy.',
    input_schema: {
      type: 'object', required: ['system', 'kampan_id'],
      properties: { system: { type: 'string', enum: ['google', 'sklik', 'meta'] }, kampan_id: { type: 'string' }, ...PERIOD }
    }
  },
  {
    name: 'produkty',
    description: 'Produkty v reklamách (Google Nákupy/PMax): segment (hvezdy, pracanti, zrouti, spici, novinky, doprodej, '
      + 'vyprodano), marže, útrata, konverze, hodnota, zisk, PNO, sklad, prodáno kusů. Filtry a řazení.',
    input_schema: {
      type: 'object',
      properties: {
        dni: PERIOD.dni, trh: PERIOD.trh,
        segment: { type: 'string' }, kategorie: { type: 'string', description: 'Část názvu kategorie' },
        hledat: { type: 'string', description: 'Část názvu nebo kódu produktu' },
        razeni: { type: 'string', enum: ['naklady', 'zisk', 'ztrata', 'prodeje'] },
        limit: { type: 'number', description: 'Výchozí 25, nejvýš 80' }
      }
    }
  },
  {
    name: 'hledane_dotazy',
    description: 'Co lidé hledali, než klikli na reklamu (Google, posledních 30 dní): kliky, náklady, konverze. '
      + 'Podklad pro vylučující slova a nová klíčová slova.',
    input_schema: {
      type: 'object',
      properties: {
        kampan_id: { type: 'string' }, jen_bez_prodeje: { type: 'boolean' },
        hledat: { type: 'string', description: 'Část dotazu' }, limit: { type: 'number', description: 'Výchozí 40, nejvýš 150' }
      }
    }
  },
  {
    name: 'objednavky',
    description: 'Objednávky e-shopu v období (všechny, nejen z reklam): počet, obrat a zisk před reklamou, po trzích, '
      + 'po týdnech a nejprodávanější produkty.',
    input_schema: { type: 'object', properties: { ...PERIOD } }
  },
  {
    name: 'sezony',
    description: 'Nejbližší sezónní události (plesy, Valentýn, svatby, Den otců, Black Friday, Vánoce) s odhadem, '
      + 'kolikrát víc se v nich prodává, a kolik kroků plánu už je naplánovaných.',
    input_schema: { type: 'object', properties: {} }
  },
  {
    name: 'navrhy_a_zmeny',
    description: 'Otevřené a naplánované návrhy, posledních 30 změn v účtech s vyhodnocením (vyšlo / nevyšlo) a stav autopilota.',
    input_schema: { type: 'object', properties: {} }
  },
  {
    name: 'nastaveni',
    description: 'Cíl zisku, pojistky (max. krok rozpočtu a ROAS, klid po změně, měsíční strop), připojené účty a trhy.',
    input_schema: { type: 'object', properties: {} }
  },
  {
    name: 'navrhnout_zmeny',
    description: 'Vytvoří NÁVRHY změn ke schválení (nic se neprovede samo). Každý krok projde pojistkami; co neprojde, '
      + 'vrátí se s důvodem. Typy kroků: '
      + 'budget {system, campaignId, to (Kč/den)}, '
      + 'troas {campaignId, to (násobek, 6.5 = 650 %)} jen Google, '
      + 'negative {campaignId, words[]} jen Google, '
      + 'exclude {codes[], days} vyřadit produkty z reklam, '
      + 'pause / enable {system, campaignId}. '
      + 'Volitelně date (YYYY-MM-DD) = krok platí od toho dne (plán), a vždy reason = 1–2 věty pro laika.',
    input_schema: {
      type: 'object', required: ['kroky'],
      properties: {
        kroky: {
          type: 'array',
          items: {
            type: 'object', required: ['type', 'reason'],
            properties: {
              type: { type: 'string', enum: ['budget', 'troas', 'negative', 'exclude', 'pause', 'enable'] },
              system: { type: 'string', enum: ['google', 'sklik', 'meta'] },
              campaignId: { type: 'string' }, to: { type: 'number' },
              words: { type: 'array', items: { type: 'string' } },
              codes: { type: 'array', items: { type: 'string' } },
              days: { type: 'number' }, date: { type: 'string' }, reason: { type: 'string' }
            }
          }
        }
      }
    }
  },
  {
    name: 'katalog_produktu',
    description: 'Hledá v CELÉM katalogu e-shopu (i produkty, které v reklamách nebyly): kód, název, kategorie, cena, sklad '
      + 'a výkon v reklamách za 90 dní, je-li. Na výběr produktů do kampaně (např. dárky na Vánoce).',
    input_schema: {
      type: 'object',
      properties: {
        hledat: { type: 'string', description: 'Část názvu nebo kódu' }, kategorie: { type: 'string', description: 'Část kategorie' },
        jen_skladem: { type: 'boolean' }, limit: { type: 'number', description: 'Výchozí 40, nejvýš 150' },
        souhrn_kategorii: { type: 'boolean', description: 'Místo produktů vrátí kategorie s počty, skladem a výkonem' }
      }
    }
  },
  {
    name: 'analytics',
    description: 'Vlastní report z Google Analytics 4 (všechny kanály, i neplacené): rozměry a metriky GA4 Data API, období, filtr. '
      + 'Např. rozmery [sessionDefaultChannelGroup], metriky [sessions, ecommercePurchases, totalRevenue]; nebo itemName × itemRevenue; '
      + 'nebo landingPage, deviceCategory, date. Na srovnání kanálů, sezónnosti, výkonu produktů mimo reklamy.',
    input_schema: {
      type: 'object', required: ['rozmery', 'metriky'],
      properties: {
        rozmery: { type: 'array', items: { type: 'string' } }, metriky: { type: 'array', items: { type: 'string' } },
        od: PERIOD.od, do: PERIOD.do, dni: PERIOD.dni,
        filtr: { type: 'object', properties: { rozmer: { type: 'string' }, obsahuje: { type: 'string' } } },
        razeni: { type: 'string', description: 'Metrika, podle které řadit sestupně' }, limit: { type: 'number', description: 'Výchozí 50, nejvýš 500' },
        sluzba: { type: 'string', description: 'Jen jedna služba (číslo) — např. jen slovenský web; bez toho všechny dohromady' },
        po_sluzbach: { type: 'boolean', description: 'Řádky zvlášť po službách (web CZ / SK / COM) se sloupcem sluzba' }
      }
    }
  },
  {
    name: 'google_diagnostika',
    description: 'Hloubková kontrola Google Ads jako PPC specialista (posledních 30 dní): podíl zobrazení u Vyhledávání a Nákupů '
      + '(kolik zobrazení se ztratilo kvůli rozpočtu a kvůli pořadí/nabídce), výkon podle zařízení a měřené konverzní akce '
      + '(jestli se nákup měří jako hlavní konverze). Na odhalení, kde kampaně narážejí na strop a kde je chyba v měření.',
    input_schema: { type: 'object', properties: { trh: PERIOD.trh } }
  },
  {
    name: 'mergado',
    description: 'Produktové feedy v Mergadu: přehled projektů (výstupy pro Google, Heureku, Zboží…) s počtem produktů a skrytých, '
      + 'nebo hledání produktů v jednom projektu dotazem MQL (např. PRICE_VAT < 300, AVAILABILITY = \'out of stock\', '
      + 'PRODUCTNAME ~ \'kšandy\') s vybranými hodnotami (ITEM_ID, PRODUCTNAME, PRICE_VAT, AVAILABILITY, CATEGORYTEXT…). '
      + 'Na kontrolu, jestli produkty z kampaně ve feedu jsou a nejsou skryté.',
    input_schema: {
      type: 'object',
      properties: {
        projekt: { type: 'string', description: 'ID projektu; bez něj přehled všech projektů' },
        mql: { type: 'string' }, hodnoty: { type: 'array', items: { type: 'string' } },
        jen_skryte: { type: 'boolean' }, limit: { type: 'number', description: 'Výchozí 30, nejvýš 200' }
      }
    }
  },
  {
    name: 'publika',
    description: 'Remarketingová publika v Google Analytics (sdílí se do Google Ads), na Metě a ve Skliku: která existují a která chybí '
      + '(košík bez nákupu, prohlížeči produktů, návštěvníci, zákazníci, podobní zákazníkům).',
    input_schema: { type: 'object', properties: {} }
  },
  {
    name: 'navrhnout_plan_kampani',
    description: 'Sestaví PLÁN KAMPANÍ ke schválení — sadu kampaní napříč Google/Sklik/Meta pro jednu akci (Vánoce, Black Friday, '
      + 'novou kolekci, výprodej…). Uživatel ho uvidí jako přehlednou kartu, schválí jedním klikem a aplikace pak sama: označí '
      + 'produkty ve feedu, založí publika a kampaně (pozastavené), v den startu je zapne a po konci vypne. '
      + 'Typy kampaní, které umí aplikace založit: google/nakupy (Nákupy s vybranými produkty; tROAS), google/vyhledavani '
      + '(klíčová slova, 3–15 nadpisů do 30 znaků, 2–4 popisky do 90, url), sklik/vyhledavani (klíčová slova, 2–3 nadpisy do 30, '
      + '1–2 popisky do 90, url), meta/prodej (nákupní kampaň s karuselem vybraných produktů; text; volitelně publikum) a '
      + 'meta/remarketing (totéž na publikum z plánu, např. košík bez nákupu). Publika: system ga4|meta|sklik, druh '
      + 'cart|viewers|visitors|buyers|lookalike. Rozpočty Kč/den bez DPH. Do „upravy" napiš, co jsi oproti zadání změnil a proč.',
    input_schema: {
      type: 'object', required: ['nazev', 'od', 'do', 'kampane', 'shrnuti'],
      properties: {
        nazev: { type: 'string', description: 'Krátký název akce, např. „Vánoce 2026"' },
        zadani: { type: 'string', description: 'Zadání uživatele vlastními slovy' },
        shrnuti: { type: 'string', description: '2–3 věty pro laika: co plán dělá a proč takhle' },
        od: { type: 'string', description: 'YYYY-MM-DD' }, do: { type: 'string', description: 'YYYY-MM-DD' },
        trh: { type: 'string', enum: ['cz', 'sk', 'en'] },
        produkty: { type: 'object', properties: {
          kody: { type: 'array', items: { type: 'string' } }, kategorie: { type: 'array', items: { type: 'string' }, description: 'Části názvů kategorií' }
        } },
        kampane: {
          type: 'array',
          items: {
            type: 'object', required: ['system', 'typ', 'nazev', 'rozpocet_den', 'proc'],
            properties: {
              system: { type: 'string', enum: ['google', 'sklik', 'meta'] },
              typ: { type: 'string', enum: ['nakupy', 'vyhledavani', 'prodej', 'remarketing'] },
              nazev: { type: 'string' }, rozpocet_den: { type: 'number' }, troas: { type: 'number', description: 'Cílové ROAS jako násobek (5 = 500 %); 0 = bez cíle' },
              role: { type: 'string', description: 'K čemu kampaň v plánu je, 2–4 slova' }, proc: { type: 'string', description: 'Proč tahle kampaň a tenhle rozpočet (1–2 věty s čísly z dat)' },
              klicova_slova: { type: 'array', items: { type: 'object', properties: { text: { type: 'string' }, shoda: { type: 'string', enum: ['EXACT', 'PHRASE', 'BROAD'] } } } },
              vylucujici: { type: 'array', items: { type: 'string' } },
              nadpisy: { type: 'array', items: { type: 'string' } }, popisky: { type: 'array', items: { type: 'string' } },
              url: { type: 'string' }, text: { type: 'string', description: 'Meta: hlavní text reklamy' },
              publikum: { type: 'string', description: 'Meta: klíč publika z „publika" (pro remarketing)' }
            }
          }
        },
        publika: {
          type: 'array',
          items: { type: 'object', properties: {
            klic: { type: 'string' }, system: { type: 'string', enum: ['ga4', 'meta', 'sklik'] },
            druh: { type: 'string', enum: ['cart', 'viewers', 'visitors', 'buyers', 'lookalike'] }, dny: { type: 'number' }, proc: { type: 'string' }
          } }
        },
        upravy: { type: 'array', items: { type: 'object', properties: { puvodne: { type: 'string' }, navrh: { type: 'string' }, proc: { type: 'string' } } } },
        rizika: { type: 'array', items: { type: 'string' } },
        odhad: { type: 'object', properties: { naklady: { type: 'number' }, obrat: { type: 'number' }, zisk: { type: 'number' }, objednavky: { type: 'number' } } },
        automaticky_spustit: { type: 'boolean', description: 'Zapnout kampaně v den startu samo (výchozí ano)' }
      }
    }
  }
];

/** Co nástroj dělá — popisek pro okno („Dívám se na kampaně…") */
const STEP_LABEL: Record<string, string> = {
  prehled: 'Přehled období', kampane: 'Kampaně', kampan_po_dnech: 'Kampaň po dnech', produkty: 'Produkty',
  hledane_dotazy: 'Hledané dotazy', objednavky: 'Objednávky', sezony: 'Sezóny', navrhy_a_zmeny: 'Návrhy a změny',
  nastaveni: 'Nastavení', navrhnout_zmeny: 'Návrhy změn', katalog_produktu: 'Katalog', analytics: 'Google Analytics',
  publika: 'Publika', navrhnout_plan_kampani: 'Plán kampaní', google_diagnostika: 'Diagnostika Google Ads', mergado: 'Feedy v Mergadu'
};

const r0 = (n: number | null | undefined) => (n == null ? null : Math.round(n));
const r3 = (n: number | null | undefined) => (n == null ? null : Math.round(n * 1000) / 1000);

export interface ToolRun {
  proposals: AdsProposal[]; notes: string[]; question: string; scope: string; ctx?: chat.ChatContext;
  plans?: AdsCampaignPlan[]; chatId?: string;
}

/** Provede nástroj a vrátí data pro model (JSON, zkrácený) */
export async function runTool(name: string, input: any, run: ToolRun): Promise<unknown> {
  const i = input && typeof input === 'object' ? input : {};
  const trh = ['all', 'cz', 'sk', 'en'].includes(i.trh) ? i.trh : run.scope;
  const range = ads.rangeOf(i.dni, i.od, i.do);
  switch (name) {
    case 'prehled': {
      const o = ads.overview(30, trh, range);
      return {
        obdobi: { od: range.from, do: range.to, predchozi: `${range.prevFrom} až ${range.prevTo}` }, trh,
        ziskPoReklame: [r0(o.profitAfterAds.value), r0(o.profitAfterAds.prev)], obrat: [r0(o.revenue.value), r0(o.revenue.prev)],
        naklady: [r0(o.cost.value), r0(o.cost.prev)], objednavky: [o.orders.value, o.orders.prev],
        vysvetleni: 'dvojice = [toto období, předchozí]; Kč bez DPH',
        podilZiskuZObratu: r3(o.profitShare), cilPodilu: getAdsConfig().targetProfitShare, pnoEshopu: r3(o.shopPno),
        marze: r3(o.margin), cilovePno: r3(o.targetPno),
        systemy: o.systems.filter(s => s.connected).map(s => ({ system: s.system, naklady: r0(s.cost), hodnota: r0(s.value),
          konverze: Math.round(s.conversions), ziskZKonverzi: r0(s.profit), pno: r3(s.pno) })),
        trhy: o.markets.map(m => ({ trh: m.market, obrat: r0(m.revenue), naklady: r0(m.cost), ziskPoReklame: r0(m.profitAfterAds), pno: r3(m.pno), cilovePno: r3(m.targetPno) })),
        upozorneni: o.alerts.map(a => `${a.level}: ${a.title}`),
        poDnech: o.daily.map(d => [d.date, r0(d.profit), r0(d.cost), d.orders])
      };
    }
    case 'kampane': {
      const meta = new Map((getDb().prepare('SELECT system, id, budget_shared, limited, budget_id FROM ads_campaigns').all() as any[])
        .map(r => [`${r.system}|${r.id}`, r]));
      return ads.campaigns(30, trh, range).filter(c => !i.system || c.system === i.system).map(c => {
        const m = meta.get(`${c.system}|${c.id}`);
        return {
          system: c.system, id: c.id, nazev: c.name, trh: c.market, typ: c.type, stav: c.status, rozpocetDen: r0(c.budget),
          sdilenyRozpocet: !!m?.budget_shared, omezenoRozpoctem: !!m?.limited, rozpocetNaKampani: !!m?.budget_id,
          nabizeni: c.bidding, cilRoas: c.targetRoas, naklady: r0(c.cost), kliky: c.clicks, konverze: Math.round(c.conversions * 10) / 10,
          hodnota: r0(c.value), zisk: r0(c.profit), pno: r3(c.pno), cilovePno: r3(c.targetPno)
        };
      });
    }
    case 'kampan_po_dnech':
      return { od: range.from, do: range.to, dny: ads.campaignDaily(String(i.system ?? 'google'), String(i.kampan_id ?? ''), range) };
    case 'produkty': {
      let rows = ads.products(Math.round(i.dni ?? 30) || 30, trh).rows;
      if (i.segment) rows = rows.filter(p => p.segment === i.segment);
      if (i.kategorie) rows = rows.filter(p => p.category.toLowerCase().includes(String(i.kategorie).toLowerCase()));
      if (i.hledat) {
        const q = String(i.hledat).toLowerCase();
        rows = rows.filter(p => p.title.toLowerCase().includes(q) || p.code.toLowerCase().includes(q));
      }
      const sorter: Record<string, (a: any, b: any) => number> = {
        naklady: (a, b) => b.cost - a.cost, zisk: (a, b) => b.profit - a.profit,
        ztrata: (a, b) => a.profit - b.profit, prodeje: (a, b) => b.sold - a.sold
      };
      rows = [...rows].sort(sorter[i.razeni] ?? sorter.naklady);
      const limit = Math.min(80, Math.max(1, Math.round(i.limit ?? 25)));
      return {
        celkem: rows.length,
        produkty: rows.slice(0, limit).map(p => ({
          kod: p.code, nazev: p.title, kategorie: p.category, segment: p.segment, marze: r3(p.margin), naklady: r0(p.cost),
          konverze: Math.round(p.conversions * 10) / 10, hodnota: r0(p.value), zisk: r0(p.profit), pno: r3(p.pno), sklad: p.stock, prodanoKusu: p.sold
        }))
      };
    }
    case 'hledane_dotazy': {
      const cfg = getAdsConfig();
      let rows = (getDb().prepare(
        "SELECT t.campaign_id, t.term, t.clicks, t.cost, t.conversions, t.value, t.account, c.name FROM ads_search_terms t "
        + "LEFT JOIN ads_campaigns c ON c.system = t.system AND c.id = t.campaign_id WHERE t.system = 'google'"
      ).all() as any[]);
      if (i.kampan_id) rows = rows.filter(r => String(r.campaign_id) === String(i.kampan_id));
      if (i.jen_bez_prodeje) rows = rows.filter(r => !(Number(r.conversions) > 0));
      if (i.hledat) rows = rows.filter(r => String(r.term).toLowerCase().includes(String(i.hledat).toLowerCase()));
      rows.sort((a, b) => Number(b.cost) - Number(a.cost));
      const limit = Math.min(150, Math.max(1, Math.round(i.limit ?? 40)));
      return {
        celkem: rows.length, obdobi: 'posledních 30 dní',
        dotazy: rows.slice(0, limit).map(r => ({
          dotaz: r.term, kampan: r.name ?? r.campaign_id, kampanId: String(r.campaign_id), kliky: r.clicks,
          naklady: r0(accountCzk(cfg, accountInfo(cfg, r.account), Number(r.cost) || 0)), konverze: Math.round(Number(r.conversions) * 10) / 10
        }))
      };
    }
    case 'objednavky':
      return ads.ordersSummary(range, trh);
    case 'sezony':
      return ads.seasons(trh).events.map(e => ({ id: e.id, udalost: e.name, od: e.start, vrchol: e.peak, do: e.end,
        prodejeProtiPrumernemuTydnu: e.uplift, zHistorie: e.fromHistory, naplanovanoKroku: e.planned, poznamka: e.note }));
    case 'navrhy_a_zmeny': {
      const v = ads.proposals();
      return {
        otevrene: v.open.map(p => ({ nazev: p.title, druh: p.kind, odhadKc30dni: p.impact })),
        naplanovane: v.planned.map(p => ({ den: p.snoozeUntil, nazev: p.title })),
        zmeny: v.changes.slice(0, 30).map(c => ({ kdy: c.at.slice(0, 10), co: c.title, kdo: c.device,
          vysledek: c.revertedAt ? 'vráceno' : c.evaluation?.verdict ?? '' })),
        uspesnost: v.track, autopilot: ads.autopilotState(v)
      };
    }
    case 'nastaveni': {
      const cfg = getAdsConfig();
      return {
        cilZiskuPoReklameZObratu: cfg.targetProfitShare, trhy: cfg.markets.map(m => MARKET_LABELS[m] ?? m),
        pojistky: cfg.guards, samostatnost: cfg.autonomy,
        ucty: [
          ...cfg.google.accounts.filter(a => a.enabled).map(a => ({ system: 'google', nazev: a.name, trh: a.market, mena: a.currency })),
          ...(cfg.sklik.enabled ? [{ system: 'sklik', nazev: cfg.sklik.name, trh: 'cz', mena: 'CZK' }] : []),
          ...(cfg.meta.enabled ? [{ system: 'meta', nazev: cfg.meta.name, trh: cfg.meta.market, mena: cfg.meta.currency }] : [])
        ]
      };
    }
    case 'navrhnout_zmeny': {
      run.ctx = run.ctx ?? ads.chatContext(run.scope);
      const steps = Array.isArray(i.kroky) ? i.kroky : [];
      const { drafts, notes } = chat.draftsFrom(steps, run.ctx, run.question);
      const saved = prop.saveChat(drafts);
      run.proposals.push(...saved);
      run.notes.push(...notes);
      return {
        vytvoreneNavrhy: saved.map(p => ({ nazev: p.title, od: p.snoozeUntil || 'hned' })),
        neproslo: notes,
        pozn: 'Návrhy čekají na schválení v záložce Návrhy (s datem v Naplánovaných). Nic se zatím nezměnilo.'
      };
    }
    case 'katalog_produktu': {
      const perf = new Map(ads.products(90, 'all').rows.map(p => [p.code, p]));
      let rows = (getDb().prepare('SELECT code, title_cz, category, stock, price_num FROM products').all() as any[]);
      if (i.hledat) { const q = String(i.hledat).toLowerCase(); rows = rows.filter(r => String(r.title_cz).toLowerCase().includes(q) || String(r.code).toLowerCase().includes(q)); }
      if (i.kategorie) { const q = String(i.kategorie).toLowerCase(); rows = rows.filter(r => String(r.category).toLowerCase().includes(q)); }
      if (i.jen_skladem) rows = rows.filter(r => r.stock == null || r.stock > 0);
      if (i.souhrn_kategorii) {
        const mapa = new Map<string, { kategorie: string; produktu: number; skladem: number; naklady90: number; hodnota90: number }>();
        for (const r of rows) {
          const k = String(r.category || '—');
          const m = mapa.get(k) ?? { kategorie: k, produktu: 0, skladem: 0, naklady90: 0, hodnota90: 0 };
          m.produktu += 1; if (r.stock == null || r.stock > 0) m.skladem += 1;
          const p = perf.get(String(r.code)); if (p) { m.naklady90 += p.cost; m.hodnota90 += p.value; }
          mapa.set(k, m);
        }
        return { kategorie: [...mapa.values()].sort((a, b) => b.hodnota90 - a.hodnota90).slice(0, 80)
          .map(m => ({ ...m, naklady90: r0(m.naklady90), hodnota90: r0(m.hodnota90), roas: m.naklady90 > 0 ? r3(m.hodnota90 / m.naklady90) : null })) };
      }
      rows.sort((a, b) => (perf.get(String(b.code))?.value ?? 0) - (perf.get(String(a.code))?.value ?? 0));
      const limit = Math.min(150, Math.max(1, Math.round(i.limit ?? 40)));
      return {
        celkem: rows.length,
        produkty: rows.slice(0, limit).map(r => {
          const p = perf.get(String(r.code));
          return { kod: r.code, nazev: r.title_cz, kategorie: r.category, cena: r.price_num, sklad: r.stock,
            reklama90: p ? { naklady: r0(p.cost), hodnota: r0(p.value), konverze: Math.round(p.conversions * 10) / 10, segment: p.segment } : null };
        })
      };
    }
    case 'analytics': {
      const cfg = ga4.getGa4Config();
      if (!cfg.ready) return { chyba: 'Google Analytics není napojené (Nastavení → AI přehled → Google Analytics).' };
      if (cfg.provider !== 'google') return { chyba: 'Vlastní reporty jdou jen s Google Analytics napřímo (ne přes Sequel).' };
      const rozmery = (Array.isArray(i.rozmery) ? i.rozmery : []).map(String).slice(0, 9);
      const metriky = (Array.isArray(i.metriky) ? i.metriky : []).map(String).slice(0, 10);
      if (!metriky.length) return { chyba: 'Chybí metriky.' };
      const ids = i.sluzba ? cfg.propertyIds.filter(id => id === String(i.sluzba).replace(/\D/g, '')) : cfg.propertyIds;
      const { tables } = await gdata.spustReportyVse(ids.length ? ids : cfg.propertyIds, [{
        id: 'poradce',
        input: {
          startDate: range.from, endDate: range.to, dimensions: rozmery, metrics: metriky,
          limit: Math.min(500, Math.max(1, Math.round(i.limit ?? 50))),
          orderBy: [{ metric: String(i.razeni && metriky.includes(i.razeni) ? i.razeni : metriky[0]), desc: true }],
          filter: i.filtr?.rozmer && i.filtr?.obsahuje ? { dimension: String(i.filtr.rozmer), match: 'CONTAINS', value: String(i.filtr.obsahuje) } : null
        }
      }], !!i.po_sluzbach);
      return { obdobi: { od: range.from, do: range.to }, sluzba: ga4.ga4Scope(), sluzby: cfg.apps.filter(a => cfg.propertyIds.includes(a.id)), radky: tables[0] ?? [] };
    }
    case 'google_diagnostika': {
      const cfg = getAdsConfig();
      const ucty = activeAccounts(cfg).filter(a => trh === 'all' || a.market === trh);
      if (!ucty.length) return { chyba: 'Žádný zapnutý účet Google Ads.' };
      const out: any[] = [];
      for (const a of ucty) {
        const ucet: any = { ucet: a.name, trh: a.market };
        const pct = (v: unknown) => (v == null || v === '' ? null : Math.round(Number(v) * 1000) / 10);
        try {
          const rows = await google.gaql(cfg, 'SELECT campaign.id, campaign.name, campaign.advertising_channel_type, metrics.search_impression_share, '
            + 'metrics.search_budget_lost_impression_share, metrics.search_rank_lost_impression_share, metrics.cost_micros, metrics.conversions_value '
            + "FROM campaign WHERE segments.date DURING LAST_30_DAYS AND campaign.status = 'ENABLED' "
            + "AND campaign.advertising_channel_type IN ('SEARCH', 'SHOPPING')", a.id);
          ucet.podilZobrazeni = rows.map(r => ({
            kampan: r.campaign?.name, id: String(r.campaign?.id ?? ''), typ: r.campaign?.advertisingChannelType,
            podilZobrazeniPct: pct(r.metrics?.searchImpressionShare), ztrataRozpoctemPct: pct(r.metrics?.searchBudgetLostImpressionShare),
            ztrataPoradimPct: pct(r.metrics?.searchRankLostImpressionShare), naklady: r0(Number(r.metrics?.costMicros ?? 0) / 1e6),
            hodnota: r0(Number(r.metrics?.conversionsValue ?? 0))
          })).filter(r => r.naklady);
        } catch (e: any) { ucet.podilZobrazeni = { chyba: String(e?.message ?? e) }; }
        try {
          const rows = await google.gaql(cfg, 'SELECT segments.device, metrics.cost_micros, metrics.clicks, metrics.conversions, metrics.conversions_value '
            + 'FROM customer WHERE segments.date DURING LAST_30_DAYS', a.id);
          ucet.zarizeni = rows.map(r => ({ zarizeni: r.segments?.device, naklady: r0(Number(r.metrics?.costMicros ?? 0) / 1e6), kliky: Number(r.metrics?.clicks ?? 0),
            konverze: Math.round(Number(r.metrics?.conversions ?? 0) * 10) / 10, hodnota: r0(Number(r.metrics?.conversionsValue ?? 0)) }));
        } catch (e: any) { ucet.zarizeni = { chyba: String(e?.message ?? e) }; }
        try {
          const rows = await google.gaql(cfg, 'SELECT conversion_action.name, conversion_action.category, conversion_action.status, '
            + "conversion_action.primary_for_goal, conversion_action.type FROM conversion_action WHERE conversion_action.status = 'ENABLED'", a.id);
          ucet.konverzniAkce = rows.map(r => ({ nazev: r.conversionAction?.name, kategorie: r.conversionAction?.category,
            hlavni: r.conversionAction?.primaryForGoal, zdroj: r.conversionAction?.type }));
        } catch (e: any) { ucet.konverzniAkce = { chyba: String(e?.message ?? e) }; }
        out.push(ucet);
      }
      return { obdobi: 'posledních 30 dní', ucty: out, pozn: 'Ztráta rozpočtem = kampaň by se ukazovala víc, kdyby měla vyšší rozpočet; ztráta pořadím = nízká nabídka nebo kvalita.' };
    }
    case 'mergado': {
      const cfg = mergado.mergadoConfig();
      if (!cfg.hasToken) return { chyba: 'Mergado není připojené (Reklamy → Nastavení → Mergado).' };
      if (!i.projekt) return { projekty: await mergado.prehled() };
      return mergado.produkty(String(i.projekt), String(i.mql ?? ''), Array.isArray(i.hodnoty) && i.hodnoty.length ? i.hodnoty.map(String) : ['ITEM_ID', 'PRODUCTNAME', 'PRICE_VAT', 'AVAILABILITY'],
        Math.round(i.limit ?? 30), i.jen_skryte ? true : undefined);
    }
    case 'publika': {
      const list = await ads.audiencesOverview();
      return list.map(a => ({ system: a.system, druh: a.kind, nazev: a.name, dny: a.days, pripojeno: a.connected, existuje: a.exists, chyba: a.error || undefined }));
    }
    case 'navrhnout_plan_kampani': {
      const { plan, poznamky } = plansMod.normalizuj(i, getAdsConfig(), ads.planData(), run.chatId ?? '', run.question);
      /* Nový plán v tomtéž rozhovoru nahrazuje dřívější neschválený návrh */
      for (const stary of plansMod.vsechny().filter(p => p.chatId && p.chatId === run.chatId && p.status === 'draft')) {
        stary.status = 'dismissed'; plansMod.uloz(stary);
      }
      plansMod.uloz(plan);
      run.plans = [...(run.plans ?? []), plan];
      return {
        planId: plan.id, nazev: plan.name, obdobi: `${plan.start} až ${plan.end}`, produktu: plan.products.count,
        vykonProduktu90dni: plan.products.history,
        kampane: plan.campaigns.map(k => ({ nazev: k.name, system: k.system, rozpocetDen: k.budgetDay, lzeZalozit: k.supported, pozn: k.note || undefined })),
        publika: plan.audiences.map(a => ({ nazev: a.name, system: a.system, lzeZalozit: a.supported, pozn: a.note || undefined })),
        kontrolniOdhad: plan.forecast, poznamky,
        pozn: 'Plán je uložený jako návrh — uživatel ho vidí jako kartu pod odpovědí a schvaluje ho tam. Nic se zatím nezměnilo.'
      };
    }
    default:
      return { chyba: `Neznámý nástroj ${name}` };
  }
}

/* ---------- rozhovor ---------- */

function systemPrompt(scope: string): string {
  const cfg = getAdsConfig();
  return `Jsi zkušený PPC poradce e-shopu Quentino (pánské doplňky: kšandy, motýlky, kravaty, ponožky, manžetové knoflíčky).
Mluvíš česky, srozumitelně pro majitele, který není PPC specialista; zkratky (PNO, ROAS, CPC) při prvním použití vysvětli.

Cíl e-shopu: zisk po reklamě aspoň ${Math.round(cfg.targetProfitShare * 100)} % z obratu bez DPH. Řídíš se ziskem, ne obratem.
Zisk po reklamě = marže z objednávek + doprava − náklady na dopravu − náklady na reklamu. Částky jsou v Kč bez DPH.
Dnes je ${new Date().toISOString().slice(0, 10)}. Trh rozhovoru: ${scope === 'all' ? 'všechny trhy' : MARKET_LABELS[scope] ?? scope}.

Jak pracuješ:
- Než odpovíš, dohledej si data nástroji (klidně víc najednou). Nic si nevymýšlej; když data chybí, řekni co.
- Když chce uživatel něco změnit nebo naplánovat, použij navrhnout_zmeny. Vzniknou návrhy ke schválení — nikdy netvrď,
  že je něco změněné. Velkou změnu rozlož do víc kroků s datem (pojistky dovolí jen malý krok najednou).
- Když chce uživatel kampaň na akci nebo sezónu (Vánoce, Black Friday, kolekce, výprodej), sestav PLÁN KAMPANÍ nástrojem
  navrhnout_plan_kampani — jako zkušený PPC specialista:
  1. Nejdřív data: sezony (kdy začít, vrchol), katalog_produktu / produkty (co prodává, co je skladem, marže),
     kampane a prehled (ROAS a zisk po systémech), publika, případně analytics (kanály a produkty mimo reklamy),
     google_diagnostika (kde kampaně ztrácí zobrazení kvůli rozpočtu — tam přidané peníze vydělají nejvíc; jestli se
     měří nákupy) a mergado (jsou vybrané produkty ve feedu a nejsou skryté?).
  2. Struktura: Nákupy Googlu na vybrané produkty jako hlavní prodej; Vyhledávání na nákupní a dárkové dotazy s jasným
     záměrem (fráze a přesná shoda, vylučující slova jako „zdarma", „bazar", „návod"); Sklik na český trh, kde dává smysl;
     Meta prodej na nové lidi (široké cílení nebo podobní zákazníkům) a Meta remarketing na košík bez nákupu.
     Zákazníky z akvizice vyluč publikem. Méně silných kampaní je lepší než mnoho slabých.
  3. Rozpočty podle dat: víc tam, kde je ROAS/zisk; nový systém bez dat začni opatrně. Hlídej měsíční strop z nastaveni.
     cílové ROAS odvoď z marže (zisk musí zůstat). Termín: start 2–3 týdny před vrcholem, konec v poslední den,
     kdy zboží ještě dorazí včas.
  4. Texty česky, konkrétně (produkt, výhoda, doprava, termín), v limitu znaků. Žádné nepravdy o slevách.
  5. Co měníš oproti zadání (jiný rozpočet, jiné produkty, jiný termín, systém navíc nebo méně), napiš do „upravy" s důvodem
     z dat — a v odpovědi to vysvětli.
  V odpovědi pak krátce shrň plán a řekni, že ho uživatel najde jako kartu pod odpovědí ke schválení.
- Jednotlivé změny existujících kampaní dál přes navrhnout_zmeny.

Jak píšeš odpověď (obyčejný text, ne JSON):
- Začni jednou dvěma větami s hlavním závěrem. Pak podrobnosti.
- Smíš použít jen: odstavce, odrážky „- ", číslovaný seznam „1. ", nadpis „### " a **tučně**. Žádné tabulky ani HTML.
- U čísel řekni, za jaké období jsou. Buď stručný: radši 3 silné body než 10 slabých.
- Když jsi vytvořil návrhy, na konci napiš jednou větou, kde je najde.`;
}

function emitStep(chatId: string, step: string): void {
  for (const w of BrowserWindow.getAllWindows()) {
    try { w.webContents.send('ads:advisor', { chatId, step }); } catch { /* okno se zavírá */ }
  }
}

async function create(body: any): Promise<any> {
  let last: any = null;
  for (let attempt = 0; attempt < 4; attempt++) {
    try {
      return await client().messages.create(body);
    } catch (e: any) {
      last = e;
      const status = e?.status ?? e?.response?.status;
      if (!(status === 429 || status === 529 || (status >= 500 && status < 600) || /overloaded/i.test(String(e?.message)))) throw e;
      await new Promise(r => setTimeout(r, 2000 * (attempt + 1) ** 2));
    }
  }
  throw last;
}

/** Předchozí tahy jako text pro model (návrhy z nich jednou větou) */
function historyMessages(turns: AdsChatTurn[]): { role: 'user' | 'assistant'; content: string }[] {
  const out: { role: 'user' | 'assistant'; content: string }[] = [];
  for (const t of turns.slice(-12)) {
    let text = t.role === 'assistant' && t.proposals?.length
      ? `${t.text}\n\n(Vytvořené návrhy: ${t.proposals.map(p => p.title).join('; ')})`
      : t.text;
    if (t.role === 'assistant' && t.plans?.length) {
      const popis = t.plans.map(id => plansMod.nacti(id)).filter(Boolean)
        .map(p => `${p!.name} (${p!.start}–${p!.end}, stav ${p!.status}, kampaně: ${p!.campaigns.map(k => `${k.name} ${k.budgetDay} Kč/den`).join(', ')})`);
      if (popis.length) text += `\n\n(Plán kampaní: ${popis.join('; ')} — změnu plánu udělej novým plánem.)`;
    }
    // API chce střídání rolí — dvě stejné po sobě se spojí
    const prev = out[out.length - 1];
    if (prev && prev.role === t.role) prev.content += `\n\n${text}`;
    else out.push({ role: t.role, content: text.slice(0, 6000) });
  }
  if (out[0]?.role === 'assistant') out.shift();
  return out;
}

/**
 * Otázka v rozhovoru. Smyčka: model si říká o nástroje, dostane výsledky,
 * nakonec napíše odpověď. Nejvýš 10 kol, pak musí odpovědět s tím, co má.
 */
export async function ask(chatId: string | null, question: string, scope = 'all'): Promise<AdsChatReply> {
  const q = String(question ?? '').trim();
  if (!q) throw new Error('Napiš otázku.');
  const conv = chats.startChat(chatId, q);
  const s = getSettings();
  const model = s.insightModel || s.draftModel;
  const messages: any[] = [...historyMessages(conv.turns), { role: 'user', content: q }];
  const run: ToolRun = { proposals: [], notes: [], question: q, scope, plans: [], chatId: conv.id };
  const steps: string[] = [];
  let answer = '';
  for (let round = 0; round < 14; round++) {
    const last = round === 13;
    const res = await create({
      model, max_tokens: 8000, system: systemPrompt(scope), tools: TOOLS, messages,
      ...(last ? { tool_choice: { type: 'none' } } : {})
    });
    recordUsage(model, res.usage as any);
    const uses = (res.content ?? []).filter((b: any) => b.type === 'tool_use');
    if (res.stop_reason !== 'tool_use' || !uses.length) {
      answer = (res.content ?? []).filter((b: any) => b.type === 'text').map((b: any) => b.text).join('\n').trim();
      break;
    }
    messages.push({ role: 'assistant', content: res.content });
    const results: any[] = [];
    for (const u of uses) {
      const label = STEP_LABEL[u.name] ?? u.name;
      steps.push(label);
      emitStep(conv.id, label);
      let out: unknown;
      try { out = await runTool(u.name, u.input, run); } catch (err: any) { out = { chyba: String(err?.message ?? err) }; }
      let text = JSON.stringify(out);
      if (text.length > 24_000) text = `${text.slice(0, 24_000)}… (zkráceno — zužte dotaz filtrem nebo limitem)`;
      results.push({ type: 'tool_result', tool_use_id: u.id, content: text });
    }
    messages.push({ role: 'user', content: results });
  }
  if (!answer) answer = 'Odpověď nepřišla — zkus otázku položit jinak.';
  const at = new Date().toISOString();
  const turns: AdsChatTurn[] = [
    ...conv.turns,
    { role: 'user', text: q, at },
    { role: 'assistant', text: answer, proposals: run.proposals, notes: run.notes, steps: [...new Set(steps)],
      ...(run.plans?.length ? { plans: run.plans.map(p => p.id) } : {}), at }
  ];
  const saved = chats.saveChat(conv, turns);
  if (run.proposals.length) {
    for (const w of BrowserWindow.getAllWindows()) { try { w.webContents.send('ads:changed', { proposals: run.proposals.length }); } catch { /* */ } }
  }
  if (run.plans?.length) {
    for (const w of BrowserWindow.getAllWindows()) { try { w.webContents.send('ads:changed', { plans: true }); } catch { /* */ } }
  }
  return { chat: saved, answer, proposals: run.proposals, notes: run.notes, plans: run.plans ?? [] };
}
