/**
 * Reklamy do AI přehledu.
 *
 * Patrik (1. 1. 2027): „AI přehled využívá všechny možnosti, zejména to, co
 * jsme vše napojili na reklamy?" Nevyužíval — dostával jen tři věty za týden.
 * Tady se pro něj skládá všechno, co Reklamy vědí: zisk po reklamě, systémy,
 * kampaně, produkty, odkud přišly objednávky, návrhy, plány, změny a jejich
 * výsledek, sezóny a stav feedů v Mergadu.
 *
 * Čísla jsou stejná jako v okně Reklamy, nic se tu nepočítá jinak. Každá část
 * je zvlášť pojištěná: když jedna chybí, zbytek do přehledu jde.
 */
import { getSetting, setSetting } from '../db';
import * as ads from './index';
import { report } from './report';
import { localDay, shiftDay } from './economics';
import type { AdsKpi, AdsProductRow } from '../../shared/ads';

const SYSTEMY: Record<string, string> = { google: 'Google Ads', sklik: 'Sklik', meta: 'Meta (Facebook a Instagram)' };
const STAVY: Record<string, string> = { draft: 'návrh čeká na schválení', preparing: 'připravuje se', ready: 'připravený', running: 'běží', partial: 'připravený jen zčásti', failed: 'nepovedl se' };
const VERDIKTY: Record<string, string> = { better: 'po změně vyšší zisk', worse: 'po změně nižší zisk', same: 'beze změny' };
const kc = (n: number) => `${Math.round(n)} Kč`;
const proc = (n: number | null | undefined) => (n == null ? '?' : `${Math.round(n * 1000) / 10} %`);
const proti = (k: AdsKpi) => `${kc(k.value)} (předtím ${kc(k.prev)})`;
const cast = (co: () => string): string => { try { return co(); } catch { return ''; } };

/** Mergado se ptá ven, takže nejvýš jednou za den a nejdéle osm vteřin */
async function mergado(): Promise<string> {
  const KLIC = 'adsMergadoProAi';
  try {
    const m = require('./mergado');
    const cfg = m.mergadoConfig();
    if (!cfg.hasToken || !cfg.projects.length) return '';
    const bylo = JSON.parse(getSetting(KLIC, '') || 'null');
    if (bylo?.den === localDay()) return bylo.text;
    const p: any[] | null = await Promise.race([m.prehled(), new Promise<null>(r => setTimeout(() => r(null), 8000))]);
    if (!p) return '';
    const text = p.filter(x => !x.vypnuty).slice(0, 10).map(x =>
      x.chyba ? `${x.name}: nejde přečíst` : `${x.name}: ${x.produktu ?? '?'} produktů, z toho ${x.skrytych ?? '?'} skrytých`).join('; ');
    setSetting(KLIC, JSON.stringify({ den: localDay(), text }));
    return text;
  } catch { return ''; }
}

const produkt = (p: AdsProductRow) =>
  `${p.title} [${p.code}]: reklama ${kc(p.cost)}, zisk po ní ${kc(p.profit)}, prodáno celkem ${p.sold} ks, skladem ${p.stock ?? '?'}`;

export async function reklamyProAi(): Promise<string> {
  const o = ads.overview(30, 'all');
  if (!o.cost.value && !o.cost.prev) return '';
  const st = ads.status();
  const dnes = localDay();
  const radky: string[] = [];

  radky.push(cast(() => `Posledních 30 dní (${o.from} až ${o.to}, bez DPH, proti předchozím 30 dnům): útrata za reklamu ${proti(o.cost)}, obrat ${proti(o.revenue)}, objednávek ${o.orders.value} (předtím ${o.orders.prev}), zisk po reklamě ${proti(o.profitAfterAds)}.`
    + ` Ze sta korun obratu zbyde ${proc(o.profitShare)}, cíl je ${proc(st.config.targetProfitShare)}; na reklamu z obratu padne ${proc(o.shopPno)}, únosné je ${proc(o.targetPno)}.`
    + (o.estimatedOrders ? ` U ${o.estimatedOrders} objednávek chybí nákupní cena, zisk je u nich odhad.` : '')));

  radky.push(cast(() => {
    const r = report('week', 0);
    return `Poslední uzavřený týden (${r.label}): ${r.story.headline} ${r.story.why.join(' ')}`;
  }));

  radky.push(cast(() => `Trhy: ${o.markets.map(m => `${m.market.toUpperCase()} obrat ${kc(m.revenue)}, reklama ${kc(m.cost)}, zisk po reklamě ${kc(m.profitAfterAds)}`).join('; ')}.`));

  radky.push(cast(() => {
    const s = o.systems.filter(x => x.connected || x.cost > 0);
    return s.length ? `Systémy (hodnota je to, co si systém připisuje sám): ${s.map(x =>
      `${SYSTEMY[x.system] ?? x.system} útrata ${kc(x.cost)}, hodnota ${kc(x.value)}, nákupů ${Math.round(x.conversions)}, odhad zisku ${kc(x.profit)}`).join('; ')}.` : '';
  }));

  /* Stará data a chyby připojení — aby z nich model nedělal závěry */
  radky.push(cast(() => {
    const vada = (['google', 'sklik', 'meta'] as const).flatMap(s => {
      const x = st[s]; const jede = o.systems.some(y => y.system === s && (y.connected || y.cost > 0));
      if (!jede) return [];
      if (x.lastError) return [`${SYSTEMY[s]} hlásí chybu: ${String(x.lastError).slice(0, 140)}`];
      if (x.lastFetch && x.lastFetch.slice(0, 10) < shiftDay(dnes, -3)) return [`${SYSTEMY[s]} má data naposledy z ${x.lastFetch.slice(0, 10)}`];
      return [];
    });
    return vada.length ? `POZOR na data: ${vada.join('; ')}.` : '';
  }));

  radky.push(cast(() => {
    const omezene = new Set([...ads.chatContext('all').meta].filter(([, v]) => v.limited).map(([k]) => k));
    const k = ads.campaigns(30, 'all').filter(c => c.cost > 0).sort((a, b) => b.cost - a.cost);
    // Nejdražší, a k nim nejztrátovější, i kdyby byly malé
    const vyber = [...new Set([...k.slice(0, 10), ...[...k].sort((a, b) => a.profit - b.profit).filter(c => c.profit < 0).slice(0, 5)])];
    return vyber.length ? `Kampaně za 30 dní:\n${vyber.map(c =>
      `- ${c.name} (${SYSTEMY[c.system] ?? c.system}, ${c.market.toUpperCase()}${c.status === 'PAUSED' ? ', pozastavená' : ''}): útrata ${kc(c.cost)}, hodnota ${kc(c.value)}, odhad zisku ${kc(c.profit)}`
      + `${c.budget != null ? `, rozpočet ${kc(c.budget)} na den` : ''}${omezene.has(`${c.system}|${c.id}`) ? ', rozpočet jí nestačí' : ''}`).join('\n')}` : '';
  }));

  radky.push(cast(() => {
    const p = ads.products(30, 'all').rows;
    const kus = (nadpis: string, list: AdsProductRow[]) => (list.length ? `${nadpis}:\n${list.slice(0, 6).map(x => `- ${produkt(x)}`).join('\n')}` : '');
    return [
      kus('Produkty, které z reklamy nejvíc vydělávají', p.filter(x => x.profit > 0 && x.cost > 0).sort((a, b) => b.profit - a.profit)),
      kus('Produkty, na kterých reklama prodělává', p.filter(x => x.profit < 0).sort((a, b) => a.profit - b.profit)),
      kus('Vyprodané, ale reklama na ně stála peníze', p.filter(x => x.stock === 0 && x.cost > 20).sort((a, b) => b.cost - a.cost)),
      kus('Prodávají se skoro bez reklamy', p.filter(x => x.sold >= 3 && x.cost < 10 && (x.stock ?? 1) > 0).sort((a, b) => b.sold - a.sold))
    ].filter(Boolean).join('\n');
  }));

  radky.push(cast(() => {
    const z = require('../zdroje').prehled(30);
    if (!z.kanaly.length) return '';
    return `Odkud přišly objednávky za 30 dní (spárované jednotlivě): ${z.kanaly.slice(0, 9).map((k: any) =>
      `${k.nazev} ${k.pocet}× (${Object.entries(k.trzba).map(([m, c]) => `${Math.round(Number(c))} ${m}`).join(' + ')})`).join('; ')}; zdroj neznámý u ${z.bezZdroje}.`;
  }));

  radky.push(cast(() => {
    const v = ads.proposals();
    const zmeny = v.changes.filter(c => !c.revertOf && c.at.slice(0, 10) >= shiftDay(dnes, -45)).slice(0, 8);
    return [
      v.open.length ? `Návrhy čekající na schválení (${v.open.length}): ${v.open.slice(0, 8).map(x => x.title).join('; ')}.` : '',
      zmeny.length ? `Provedené změny: ${zmeny.map(c => `${c.at.slice(0, 10)} ${c.title}${c.revertedAt ? ' (vráceno)' : VERDIKTY[c.evaluation?.verdict ?? ''] ? ` (${VERDIKTY[c.evaluation!.verdict]})` : ' (ještě nevyhodnoceno)'}`).join('; ')}.` : ''
    ].filter(Boolean).join('\n');
  }));

  radky.push(cast(() => {
    const p = ads.plansList().filter(x => STAVY[x.status]);
    return p.length ? `Plány kampaní: ${p.slice(0, 5).map(x => `${x.name} (${x.start} až ${x.end}, ${STAVY[x.status]})`).join('; ')}.` : '';
  }));

  radky.push(cast(() => {
    const e = ads.seasons('all').events.filter(x => x.end >= dnes && x.start <= shiftDay(dnes, 45)).slice(0, 4);
    return e.length ? `Sezóny: ${e.map(x => `${x.name} (přidávat od ${x.start}, vrchol ${x.peak}, prodeje ${Math.round(x.uplift * 10) / 10}× proti běžnému týdnu${x.fromHistory ? '' : ', odhad'}${x.planned ? ', plán už je' : ''})`).join('; ')}.` : '';
  }));

  radky.push(cast(() => {
    const a = o.alerts.filter(x => x.level !== 'info').slice(0, 5);
    return a.length ? `Upozornění v Reklamách: ${a.map(x => `${x.title} — ${x.text.slice(0, 160)}`).join('; ')}` : '';
  }));

  const m = await mergado();
  if (m) radky.push(`Feedy v Mergadu: ${m}.`);
  return radky.filter(Boolean).join('\n');
}
