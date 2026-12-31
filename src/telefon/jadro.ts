/**
 * Společné jádro: kód z Macu, který běží i na iPhonu.
 *
 * Dřív měl telefon každou funkci přepsanou do Swiftu a rozcházelo se to —
 * poukazy z objednávky uměl jen Mac, záloha z telefonu nenesla klíče.
 * Tady běží přímo soubory z `src/main`; vyměněné je jen to, co je pod
 * nimi (databáze, klíčenka, soubory, okno prohlížeče) — viz `nahrady/`.
 *
 * Sestavuje `scripts/telefon-bundle.mjs` do `jadro.js`, spouští ho
 * `ios/QuentinoApp/Services/Jadro.swift`, zkouší `tools/telefon-test.cjs`.
 */
import './zaklad';
import fs from 'fs';
import path from 'path';
import { h, cekej } from './most';
import { getDb, getSetting, setSetting } from './nahrady/db';
import { getSyncConfig } from './nahrady/appsync';
import { exportConfig, importConfig } from '../main/settings';
import { syncVault, vaultStatus, setVaultPassphrase, forgetVaultPassphrase, revealVaultPassphrase } from '../main/vault';
import { specFromTemplate, listTemplates } from '../main/vouchers';
import { vydejKod, vydejVlastni, vratKod, VLASTNI } from '../main/vydaniPoukazu';
import { poukazyObjednavky, pripravMailSPoukazem, textyPoukazu, ulozTextyPoukazu } from '../main/poukazObjednavky';
import { createVouchers } from './nahrady/voucher';
import * as sledovani from '../main/sledovani';
import { syncZasilky, prehledReklam } from '../main/telefonSdileni';
import * as reviews from '../main/reviews';
import * as ig from '../main/instagram';
import * as igStore from '../main/instagram/store';
import { plannedPosts } from '../main/instagram/planner';
import * as navrhy from '../main/ads/proposals';
import { stavDopravce } from './zasilky';
import { potrebujeZavolat } from '../shared/zasilky';

const jeZapnuta = () => { const c = getSyncConfig(); return c.enabled && c.folder ? c.folder : ''; };
const zmenaPoukazu = () => { void cekej('poukazyBrzy').catch(() => {}); };


function syncIgPosts(dir: string): number {
  const soubor = path.join(dir, 'igposts.json');
  let cizi: any = null;
  try { cizi = JSON.parse(fs.readFileSync(soubor, 'utf8')); } catch { /* první běh */ }
  const posts = Array.isArray(cizi?.posts) ? cizi.posts : [];
  const zmen = igStore.applyPostsShare(posts);
  igStore.pruneDeleted();
  const moje = igStore.postsForShare();
  const razitko = (l: any[]) => l.reduce((m: string, x: any) => (String(x?.updatedAt ?? '') > m ? String(x.updatedAt) : m), '');
  if (moje.length && (moje.length !== posts.length || razitko(moje) > razitko(posts))) {
    fs.writeFileSync(soubor, JSON.stringify({ posts: moje }));
  }
  return zmen;
}

/**
 * Část synchronizace, kterou dělá jádro; volá ji `AppSync.run()` po své.
 * Každý kus zvlášť — chyba v jednom nesmí zastavit ostatní.
 */
function sync(): string[] {
  const dir = jeZapnuta();
  if (!dir) return [];
  const zpravy: string[] = [];
  const zkus = (co: string, prace: () => string | void) => {
    try { const z = prace(); if (z) zpravy.push(z); } catch (e: any) { zpravy.push(`${co}: ${e?.message ?? e}`); }
  };
  zkus('nastavení', () => {
    const z = syncVault();
    if (z) h.udalost('folders:changed', '{}');
    return z;
  });
  zkus('příspěvky', () => { if (syncIgPosts(dir)) h.udalost('ig:changed', '{}'); });
  zkus('zásilky', () => { sledovani.nactiCisla(); if (syncZasilky(dir)) h.udalost('sledovani:zmena', '{}'); });
  zkus('reklamy', () => { if (navrhy.shareProposals()) h.udalost('ads:changed', '{}'); });
  return zpravy;
}

let brzy: any = null;
const syncBrzy = () => { clearTimeout(brzy); brzy = setTimeout(() => sync(), 1500); };

/* ---------- příspěvky ke schválení ---------- */

function nahledPrispevku(shareId: string): string {
  const dir = jeZapnuta();
  if (!dir || !shareId) return '';
  const slozka = path.join(dir, 'igposts');
  let jmena: string[] = [];
  try { jmena = fs.readdirSync(slozka); } catch { return ''; }
  const j = jmena.find(x => x.startsWith(`${shareId}_`) && x.endsWith('.jpg'));
  return j ? path.join(slozka, j) : '';
}

const den = (posun: number) => new Date(Date.now() + posun * 86_400_000).toISOString().slice(0, 10);

/** Naplánované příspěvky i s texty — na telefonu se schvalují z jednoho místa */
function keSchvaleni() {
  const alerty = new Map(ig.planAlerts().map(a => [a.postId, a.kind]));
  return plannedPosts(den(-3), den(45)).filter(p => p.state !== 'published').map(p => {
    const post = igStore.getPost(p.id)!;
    const obraz = post.media.find(m => !m.isVideo && m.path);
    return {
      ...p,
      media: post.media.length || post.mediaJinde || 0,
      jinde: !!post.mediaJinde,
      approved: post.approved,
      alert: alerty.get(p.id) ?? '',
      nahled: obraz?.path || nahledPrispevku(post.shareId ?? ''),
      texty: post.captions.filter(c => (c.text ?? '').trim()).map(c => ({ lang: c.lang, text: c.text }))
    };
  });
}

/* ---------- na co upozornit ---------- */

const OHLASENO = 'telefonOhlaseno';

/**
 * Příspěvky, kterým něco chybí, a zásilky, kvůli kterým je potřeba zavolat.
 *
 * Každá věc se ohlásí jednou. Víc zásilek naráz je jedno upozornění —
 * po zapnutí synchronizace by jich jinak přišlo deset za sebou.
 */
function pripominky(): { klic: string; titulek: string; text: string; nastroj: string }[] {
  let bylo: Record<string, number> = {};
  try { bylo = JSON.parse(getSetting(OHLASENO, '') || '{}'); } catch { /* od začátku */ }
  const ted = Date.now();
  const out: ReturnType<typeof pripominky> = [];
  const nove = (klic: string) => { const je = klic in bylo; bylo[klic] = ted; return !je; };

  for (const a of ig.planAlerts()) {
    if (a.kind === 'late' || !nove(`ig|${a.postId}|${a.kind}|${a.at}`)) continue;
    const kdy = new Date(a.at.replace(' ', 'T')).toLocaleString('cs-CZ', { day: 'numeric', month: 'numeric', hour: '2-digit', minute: '2-digit' });
    out.push({
      klic: `ig-${a.postId}`, nastroj: 'schvaleni', text: a.title,
      titulek: a.kind === 'media' ? `Chybí fotka — vyjde ${kdy}` : `Čeká na schválení — vyjde ${kdy}`
    });
  }
  const volat = sledovani.seznam().filter(z => potrebujeZavolat(z) && nove(`z|${z.code}|${z.faze}`));
  if (volat.length === 1) {
    out.push({ klic: `z-${volat[0].code}`, nastroj: 'zasilky', titulek: `Zásilka ${potrebujeZavolat(volat[0])}`, text: `${volat[0].jmeno || 'Zákazník'} · objednávka ${volat[0].code}` });
  } else if (volat.length) {
    out.push({
      klic: `z-${ted}`, nastroj: 'zasilky', titulek: `${volat.length} ${volat.length < 5 ? 'zásilky potřebují' : 'zásilek potřebuje'} zavolat`,
      text: volat.slice(0, 4).map(z => `${z.jmeno || z.code}: ${potrebujeZavolat(z)}`).join('\n')
    });
  }
  // Paměť na dva měsíce; déle se žádná zásilka ani příspěvek nedrží
  setSetting(OHLASENO, JSON.stringify(Object.fromEntries(Object.entries(bylo).filter(([, t]) => ted - t < 60 * 86_400_000))));
  return out;
}

/* ---------- reklamy na jeden pohled ---------- */

function reklamy() {
  const dir = jeZapnuta();
  if (dir) { try { navrhy.shareProposals(); } catch { /* ukáže se, co je tady */ } }
  const p = dir ? prehledReklam(dir) : null;
  const rows = navrhy.proposalsView({} as any);
  return { sdileni: !!dir, prehled: p, navrhy: rows.open, cekaji: rows.waiting };
}

/* ---------- kanály ---------- */

type Kanal = (...a: any[]) => any;
const kanaly: Record<string, Kanal> = {
  'jadro:sync': sync,
  'jadro:pripominky': pripominky,
  'jadro:priprav': () => { getDb(); return true; },
  'config:exportData': (heslo?: string) => exportConfig(heslo || undefined),
  'config:importData': (data: any, heslo?: string) => importConfig(data, heslo || undefined),

  'vault:status': vaultStatus,
  'vault:set': (pass: string) => setVaultPassphrase(String(pass ?? '')),
  'vault:forget': forgetVaultPassphrase,
  'vault:reveal': revealVaultPassphrase,

  'vouchers:forOrder': (dbId: number) => poukazyObjednavky(Number(dbId)),
  'vouchers:mailForOrder': async (dbId: number, volby?: any) => {
    const r = await pripravMailSPoukazem(Number(dbId), volby ?? {});
    zmenaPoukazu();
    return r;
  },
  'vouchers:mailTexts': textyPoukazu,
  'vouchers:saveMailTexts': (t: any) => ulozTextyPoukazu(t),
  'vouchers:use': async (id: string, proKoho?: string) => {
    const { code, remaining, platnost } = await vydejKod(String(id), String(proKoho ?? ''));
    try {
      const files = await createVouchers(specFromTemplate(id, code, platnost));
      const vratny = remaining >= 0 || platnost !== undefined;
      return { code, remaining, files, vydane: vratny ? [{ sablona: id, kod: code }] : [] };
    } catch (e) {
      await vratKod(id, code).catch(() => {});
      throw e;
    } finally { zmenaPoukazu(); }
  },
  'vouchers:useCustom': async (spec: any, volby: any, pocet: number, proKoho?: string) => {
    const kody = await vydejVlastni({
      value: String(spec?.value ?? ''), unit: String(spec?.unit ?? 'CZK'), platnostDo: String(spec?.validUntil ?? ''),
      minObjednavka: String(volby?.minObjednavka ?? ''), vAkci: volby?.vAkci === true, predpona: String(volby?.predpona ?? '')
    }, pocet, String(proKoho ?? ''));
    try {
      const files = await createVouchers({ ...spec, codes: kody });
      return { codes: kody, files, vydane: kody.map(kod => ({ sablona: VLASTNI, kod })) };
    } catch (e) {
      for (const kod of kody) await vratKod(VLASTNI, kod).catch(() => {});
      throw e;
    } finally { zmenaPoukazu(); }
  },
  'vouchers:release': async (id: string, code: string) => { await vratKod(String(id), String(code)); zmenaPoukazu(); return true; },
  'vouchers:listAll': listTemplates,

  'sledovani:seznam': (dni?: number) => { sledovani.nactiCisla(); return sledovani.seznam({ dni: Number(dni) || 45 }); },
  'sledovani:prehled': () => sledovani.prehled(),
  'sledovani:zkontroluj': async (vyber?: any[]) => {
    const r = await sledovani.zkontroluj(Array.isArray(vyber) && vyber.length ? vyber : undefined, 25, stavDopravce);
    syncBrzy();
    return r;
  },
  'sledovani:nastavCislo': (code: string, cislo: string, dopravce?: string, puvodni?: string) => {
    const r = sledovani.nastavRucne(String(code ?? ''), String(cislo ?? ''), String(dopravce ?? ''), String(puvodni ?? ''));
    syncBrzy();
    return r;
  },
  'sledovani:odeber': (code: string, cislo: string) => { sledovani.odeber(String(code), String(cislo)); syncBrzy(); return true; },

  'reviews:state': reviews.reviewsState,
  'reviews:save': (r: any) => { reviews.saveReview(r ?? {}); return reviews.reviewsState(); },
  'reviews:delete': (id: string) => { reviews.deleteReview(id); return reviews.reviewsState(); },
  'reviews:move': (id: string, kam: number) => { reviews.moveReview(id, kam < 0 ? -1 : 1); return reviews.reviewsState(); },
  'reviews:publish': async () => { await reviews.publishReviews(); return reviews.reviewsState(); },
  'reviews:pull': async () => ({ note: await reviews.pullReviews(), state: reviews.reviewsState() }),
  'reviews:translate': (id: string) => reviews.translateReview(id),
  'reviews:path': (p: string) => reviews.saveReviewsPath(p ?? ''),
  'reviews:nextSort': reviews.nextSort,
  'reviews:nahrajFotku': (soubor: string) => reviews.nahrajFotku(fs.readFileSync(soubor) as any),

  'ig:planned': (od: string, doDne: string) => plannedPosts(String(od ?? ''), String(doDne ?? '')),
  'ig:keSchvaleni': keSchvaleni,
  'ig:alerts': () => ig.planAlerts(),
  'ig:skrytAlerty': (items: any[]) => ig.skrytAlerty(Array.isArray(items) ? items : []),
  'ig:approve': (id: number, on: boolean) => { const r = ig.approvePost(Number(id), !!on); syncBrzy(); return r; },
  'ig:planMove': (id: number, at: string) => { const r = ig.movePlan(Number(id), String(at ?? '')); syncBrzy(); return r; },
  'ig:hromadne': async (ids: number[], akce: string, arg: any) => { const r = await ig.hromadne(ids ?? [], String(akce ?? ''), arg ?? {}); syncBrzy(); return r; },

  'ads:telefon': reklamy,
  'ads:decide': (id: string, co: string) => {
    if (!['approve', 'dismiss', 'snooze', 'never', 'reopen'].includes(co)) throw new Error('Neznámé rozhodnutí.');
    navrhy.decide(String(id), co as any);
    return reklamy();
  }
};

(globalThis as any).__zavolej = (id: number, kanal: string, args: string) => {
  const hotovo = (v: any) => h.vysledek(id, JSON.stringify(v));
  const chyba = (e: any) => hotovo({ chyba: String(e?.message ?? e ?? 'Neznámá chyba') });
  try {
    const fn = kanaly[kanal];
    if (!fn) { hotovo({ chyba: `Jádro kanál ${kanal} nezná.` }); return; }
    const v = fn(...JSON.parse(args));
    if (v && typeof v.then === 'function') v.then((data: any) => hotovo({ data: data ?? null }), chyba);
    else hotovo({ data: v ?? null });
  } catch (e) { chyba(e); }
};
(globalThis as any).__kanaly = () => JSON.stringify(Object.keys(kanaly));
