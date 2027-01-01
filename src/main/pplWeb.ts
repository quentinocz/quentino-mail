/**
 * Stav zásilky PPL z webu ppl.cz — když API nemáme nebo neodpoví.
 *
 * Patrik (1. 1. 2027): „pokud nepůjde api, mělo by se načíst po staru přímo
 * ze stránky sledování. hlavně ppl nefunguje."
 *
 * Nefungovalo proto, že PPL web předělalo: adresa `/vyhledat-zasilku` dnes
 * přesměruje na titulní stránku, kde výpis není. Číslo se musí vyhledat
 * v políčku a výsledek přijde až potom.
 *
 * Skript běží ve skrytém okně (na Macu i na telefonu tentýž). Jeden krok
 * číslo vyhledá a další čekají na výsledek. Nespoléhá na vzhled stránky: bere
 * jen to, co **přibylo** po hledání, a vedle textu i data, která si stránka
 * k tomu číslu stáhla.
 */
import { spustNaStrance } from './render';
import { phaseByRules } from './shipphase';
import type { ShipPhase } from '../shared/types';

export const adresaPpl = (cislo: string) => `https://www.ppl.cz/?form=track-and-trace&shipmentId=${encodeURIComponent(cislo)}`;

/** Co skript vrátí, když má hotovo */
export interface OdpovedPpl { radky: string[]; data: string[]; nenalezeno: boolean }

/**
 * Jeden krok. Volá se opakovaně, dokud nevrátí neprázdný text (JSON). Při
 * přechodu na jinou stránku začne od začátku — proto se napřed dívá, jestli
 * výsledek už není vidět.
 */
export function skriptPpl(cislo: string): string {
  return `(() => {
  const C = ${JSON.stringify(cislo)};
  const W = window;
  const DATUM = /\\d{1,2}\\.\\s?\\d{1,2}\\.|\\d{1,2}\\.\\s?(led|úno|bře|dub|kvě|čer|srp|zář|říj|lis|pro)|\\d{4}-\\d\\d-\\d\\d/i;
  const NENI = /nepoda[řr]ilo naj[íi]t|nebyla? nalezen|nenalezen|neexistuje|zkontrolujte [čc][íi]slo/i;
  const texty = (koren, out) => {
    if (koren.innerText) out.push(koren.innerText);
    for (const el of koren.querySelectorAll ? koren.querySelectorAll('*') : []) if (el.shadowRoot) for (const d of el.shadowRoot.children) texty(d, out);
    return out;
  };
  const radky = () => document.body ? texty(document.body, []).join('\\n').split('\\n').map(r => r.replace(/\\s+/g, ' ').trim()).filter(Boolean) : [];
  let s = W.__qPpl;
  if (!s) {
    s = W.__qPpl = { od: Date.now(), data: [], pokus: 0, pred: null, hit: 0 };
    const sber = (url, text) => { try { if (text && text.length < 400000 && (String(url).includes(C) || text.includes(C)) && /^\\s*[\\[{]/.test(text)) s.data.push(text); } catch (e) {} };
    try {
      const f = W.fetch;
      if (f) W.fetch = function (u, o) {
        const p = f.apply(this, arguments);
        p.then(r => r.clone().text().then(t => sber(((u && u.url) || u) + ' ' + ((o && typeof o.body === 'string' && o.body) || ''), t))).catch(() => {});
        return p;
      };
      const X = W.XMLHttpRequest.prototype, op = X.open, se = X.send;
      X.open = function (m, u) { this.__qUrl = String(u); return op.apply(this, arguments); };
      X.send = function (b) {
        this.addEventListener('load', () => { try { sber(this.__qUrl + ' ' + (typeof b === 'string' ? b : ''), typeof this.response === 'string' ? this.response : JSON.stringify(this.response)); } catch (e) {} });
        return se.apply(this, arguments);
      };
      W.open = u => { if (u) location.href = u; return null; };
    } catch (e) {}
  }
  const ted = Date.now();
  const vse = radky();
  if (!vse.length) return '';
  const pred = s.pred ? new Set(s.pred) : null;
  const nove = pred ? vse.filter(r => !pred.has(r)) : vse;
  const hotovo = nenalezeno => JSON.stringify({ radky: nove.slice(0, 400), data: s.data.slice(-6), nenalezeno });
  const videt = s.data.some(d => DATUM.test(d)) || (nove.some(r => DATUM.test(r)) && (pred || vse.some(r => r.replace(/\\s/g, '').includes(C))));
  if (videt) { if (!s.hit) s.hit = ted; if (ted - s.hit > 1200) return hotovo(false); return ''; }
  if (pred && nove.some(r => NENI.test(r))) return hotovo(true);
  /* Výsledek bez data (jen „Doručeno") — až když se dlouho nic dalšího neděje */
  if (pred && nove.length && s.kdy && ted - s.kdy > 7000) return hotovo(false);
  if (ted - s.od < 1500 || s.pokus >= 3 || (s.kdy && ted - s.kdy < 5000)) return '';

  const je = el => { const r = el.getBoundingClientRect(); return r.width > 20 && r.height > 8; };
  const popis = el => [el.placeholder, el.getAttribute('aria-label'), el.name, el.id, ...(el.labels ? [...el.labels].map(l => l.textContent) : [])].join(' ');
  const pole = [...document.querySelectorAll('input')].filter(el => !/hidden|checkbox|radio|submit|button/.test(el.type) && /z[áa]silk|shipment|smartpin|track/i.test(popis(el)));
  const vstup = pole.find(je) || pole[0];
  if (!vstup) return '';
  s.pred = vse; s.kdy = ted; s.pokus++;
  vstup.focus();
  Object.getOwnPropertyDescriptor(W.HTMLInputElement.prototype, 'value').set.call(vstup, C);
  vstup.dispatchEvent(new Event('input', { bubbles: true }));
  vstup.dispatchEvent(new Event('change', { bubbles: true }));
  const posli = () => {
    let obal = vstup.parentElement, tl = null;
    for (let i = 0; obal && i < 6 && !tl; i++, obal = obal.parentElement) tl = [...obal.querySelectorAll('button, input[type=submit]')].find(b => /vyhled|hledat|sledovat/i.test((b.textContent || '') + ' ' + (b.value || '') + ' ' + (b.getAttribute('aria-label') || '')));
    if (tl && s.pokus % 2) { tl.click(); return; }
    for (const t of ['keydown', 'keypress', 'keyup']) vstup.dispatchEvent(new KeyboardEvent(t, { key: 'Enter', code: 'Enter', keyCode: 13, which: 13, bubbles: true, cancelable: true }));
    if (vstup.form && vstup.form.requestSubmit) { try { vstup.form.requestSubmit(); } catch (e) {} }
  };
  setTimeout(posli, 150);
  return '';
})()`;
}

/* ---------- vyhodnocení ---------- */

const MESICE = ['led', 'úno', 'bře', 'dub', 'kvě', 'čer', 'čec', 'srp', 'zář', 'říj', 'lis', 'pro'];

/** Datum v podobách, jaké weby píšou; bez roku se bere nejbližší minulý */
export function datum(text: string, ted = Date.now()): number | null {
  const iso = /(\d{4})-(\d\d)-(\d\d)(?:[T ](\d\d):(\d\d)(?::\d\d(?:\.\d+)?)?(Z|[+-]\d\d:?\d\d)?)?/.exec(text);
  if (iso) {
    const t = iso[6] ? Date.parse(iso[0].replace(' ', 'T')) : new Date(+iso[1], +iso[2] - 1, +iso[3], +(iso[4] ?? 0), +(iso[5] ?? 0)).getTime();
    return Number.isFinite(t) ? t : null;
  }
  const m = /(\d{1,2})\.\s?(?:(\d{1,2})\.|([a-záčďéěíňóřšťúůýž]{3,}))\s?(\d{4})?(?:\D{1,6}(\d{1,2})[:.](\d{2})(?!\d))?/i.exec(text);
  if (!m) return null;
  let mesic = m[2] ? +m[2] : 0;
  if (!mesic) {
    const j = m[3].toLowerCase();
    mesic = j.startsWith('červenec') || j.startsWith('července') ? 7 : j.startsWith('čer') ? 6 : MESICE.findIndex(x => j.startsWith(x)) + 1;
  }
  if (mesic < 1 || mesic > 12 || +m[1] < 1 || +m[1] > 31) return null;
  const rok = m[4] ? +m[4] : new Date(ted).getFullYear();
  let t = new Date(rok, mesic - 1, +m[1], +(m[5] ?? 0), +(m[6] ?? 0)).getTime();
  // 30. 12. přečtené 1. ledna je loni
  if (!m[4] && t - ted > 30 * 86_400_000) t = new Date(rok - 1, mesic - 1, +m[1], +(m[5] ?? 0), +(m[6] ?? 0)).getTime();
  return Number.isFinite(t) ? t : null;
}

/** Plán není událost: „předpokládané doručení zítra" nesmí vypadat jako doručeno */
const PLAN = /p[řr]edpokl|pl[áa]nov|o[čc]ek[áa]v|odhad|nejpozd|do kdy|ulo[žz]en[oa]? do|expect|estimat|planned/i;
/** Ovládání stránky, ne hláška */
const OVLADANI = /^(zm[ěe]nit|vr[áa]tit|poslat|vyhledat|zobrazit|sd[íi]let|sledovat|reklamovat|nastavit|st[áa]hnout|zav[řr][íi]t|kop[íi]rovat|datum|stav|[čc]as|historie|detail|v[íi]ce|m[ée]n[ěe])\b/i;
const jeHlaska = (r: string) => r.length >= 4 && r.length <= 200 && /\p{L}{3,}/u.test(r) && !PLAN.test(r) && !OVLADANI.test(r);

interface Udalost { kdy: number; text: string }

function zDat(data: string[], ted: number): Udalost[] {
  const out: Udalost[] = [];
  const projdi = (x: any, hloubka: number) => {
    if (!x || typeof x !== 'object' || hloubka > 12) return;
    if (Array.isArray(x)) { x.forEach(y => projdi(y, hloubka + 1)); return; }
    let kdy: number | null = null; let text = '';
    for (const [k, v] of Object.entries(x)) {
      if (typeof v === 'string') {
        if (PLAN.test(k)) continue;
        if (kdy === null && /dat|time|when|cas|kdy|at$/i.test(k)) kdy = datum(v, ted);
        // Přednost má text pro lidi před kódem stavu
        if (/name|desc|text|title|label|status|state|event|message|stav|popis/i.test(k) && jeHlaska(v) && datum(v, ted) === null
          && (!text || (/\s/.test(v) && !/\s/.test(text)))) text = v;
      } else projdi(v, hloubka + 1);
    }
    if (kdy !== null && text) out.push({ kdy, text });
  };
  for (const d of data) { try { projdi(JSON.parse(d), 0); } catch { /* není JSON */ } }
  return out;
}

function zRadku(radky: string[], ted: number): Udalost[] {
  const out: Udalost[] = [];
  const cas = (r: string | undefined) => /^(\d{1,2})[:.](\d{2})(?::\d{2})?( h(od)?\.?)?$/.exec(r ?? '');
  for (let i = 0; i < radky.length; i++) {
    const r = radky[i];
    let kdy = datum(r, ted);
    if (kdy === null || PLAN.test(r) || PLAN.test(radky[i - 1] ?? '')) continue;
    // Čas bývá na vlastním řádku hned pod datem
    const c = cas(radky[i + 1]); let za = i + 1;
    if (c) { kdy = new Date(kdy).setHours(+c[1], +c[2]); za = i + 2; }
    const zbytek = r.replace(/\d{1,2}\.\s?(\d{1,2}\.|\p{L}+)\s?(\d{4})?|\d{1,2}[:.]\d{2}(:\d{2})?/gu, ' ').replace(/^[\s,|–-]+|[\s,|–-]+$/g, '').replace(/\s+/g, ' ');
    const moznosti = [zbytek, radky[za], radky[i - 1], cas(radky[i - 1]) ? radky[i - 2] : ''].filter(x => x && jeHlaska(x) && datum(x, ted) === null) as string[];
    const text = moznosti.find(x => phaseByRules(x)) ?? moznosti[0];
    if (text) out.push({ kdy, text });
  }
  return out;
}

export interface StavPpl { faze: ShipPhase; text: string; kdy: string }

/** Nejnovější událost; `null` = stránka nic čitelného neukázala */
export function vyhodnotPpl(o: OdpovedPpl, ted = Date.now()): StavPpl | null {
  const nalezene = [...zDat(o.data ?? [], ted), ...zRadku(o.radky ?? [], ted)].filter(u => u.kdy <= ted + 3_600_000);
  // Hlášky, kterým pravidla rozumějí, mají přednost; neznámou zařadí shipphase
  const zname = nalezene.filter(u => phaseByRules(u.text));
  const vse = zname.length ? zname : nalezene;
  if (vse.length) {
    const nej = vse.reduce((a, b) => (b.kdy > a.kdy || (b.kdy === a.kdy && phaseByRules(b.text) === 'delivered') ? b : a));
    return { faze: phaseByRules(nej.text) ?? 'unknown', text: nej.text, kdy: new Date(nej.kdy).toISOString() };
  }
  // Jen souhrn bez data: bere se krátká věta, která sama mluví o zásilce
  const souhrn = (o.radky ?? []).find(r => r.length < 90 && jeHlaska(r)
    && /(z[áa]silka|bal[íi]k)\b.*\b(je|byla?|[čc]ek[áa])\b|^(doru[čc]en[oaáý]?|na cest[ěe]|v p[řr]eprav[ěe]|p[řr]ipraven[oaáý]? k vyzvednut[íi]|vyzvednut[oaáý]?)$/iu.test(r) && phaseByRules(r));
  return souhrn ? { faze: phaseByRules(souhrn)!, text: souhrn, kdy: '' } : null;
}

export async function stavPplZWebu(cislo: string): Promise<StavPpl | null> {
  const raw = await spustNaStrance(adresaPpl(cislo), skriptPpl(cislo), 30_000);
  if (!raw) return null;
  const o = JSON.parse(raw) as OdpovedPpl;
  const s = vyhodnotPpl(o);
  if (!s && o.nenalezeno) throw new Error('PPL tohle číslo zatím nezná');
  return s;
}
