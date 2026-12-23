/**
 * Naučený postup v administraci dopravce — podání a štítky bez API.
 *
 * Patrik (19. 12.): „nejde ty zásilky podávat bez API (PPL a pošta)? Jen
 * pomocí toho okna, kdyby aplikace věděla, kde kliknout… ideálně na
 * pozadí… stejně tak poté stáhnout/vytisknout štítky."
 *
 * ## Jak
 *
 * Aplikace se to **jednou naučí od člověka**: při podání otevře okno jako
 * dřív (přihlásí, vybere úlohu, vloží soubor), nahoře je proužek „Učím
 * se" a aplikace si zapisuje, kam se kliká — podat, přejít na zásilky,
 * vybrat, stáhnout štítky. Stažené PDF se štítky pozná sama. „Hotovo"
 * postup uloží.
 *
 * Příště jde totéž ve **skrytém okně**: přihlášení, soubor, kliknutí podle
 * naučeného postupu a štítky rovnou na tiskárnu. Prvek se hledá podle
 * více znaků najednou (id, jméno, text, cesta v dokumentu), takže drobná
 * změna stránky ho nerozhodí. Když se něco nenajde nebo stránka hlásí
 * chybu, okno se **ukáže** a člověk to dokončí — nic se nehádá.
 *
 * Captcha ani dvoufázové přihlášení se neobchází: když je portál chce,
 * okno se ukáže a zadá je člověk.
 */
import fs from 'fs';
import os from 'os';
import path from 'path';
import { BrowserWindow, dialog, session } from 'electron';
import { getSetting, setSetting } from './db';
import { keepSignedIn, signIn, signInNote, PortalId } from './portallogin';
import { fillFileInput, framesOf, insertFiles, openUrl, protectWindow, runJs } from './formfile';
import type { PostupCil, PostupKrok, PostupStav, PostupVysledek, TiskVysledek } from '../shared/types';

export type PostupPortal = 'ppl' | 'cposta';

const NAZEV: Record<PostupPortal, string> = { ppl: 'PPL', cposta: 'Balíkovna (Podání Online)' };

/**
 * Dva druhy naučeného postupu:
 *  - `podani` — import souboru, podání a (většinou) i štítky,
 *  - `stitky` — jen tisk štítků u zásilek, které už podané jsou
 *    (Patrik, 23. 12.: „potřebuji aby šlo tisknout i štítky u již
 *    podaných zásilek"). Když zvlášť naučený není, vezme se z podání:
 *    kroky od výběru zásilek v seznamu dál, na stránce, kde se vybíralo.
 */
export type PostupDruh = 'podani' | 'stitky';

interface Ulozeny {
  kroky: PostupKrok[]; nauceno: string; uspechu: number; naposled: string; chyba: string; vypnuto?: boolean;
  /** Tisk štítků: stránka, na které postup začíná (seznam zásilek) */
  startUrl?: string;
}

const klicPostupu = (portal: PostupPortal, druh: PostupDruh) => druh === 'podani' ? `postup:${portal}` : `postup:${portal}:stitky`;

function nacti(portal: PostupPortal, druh: PostupDruh = 'podani'): Ulozeny | null {
  try {
    const v = JSON.parse(getSetting(klicPostupu(portal, druh), '') || 'null');
    return v && Array.isArray(v.kroky) ? v : null;
  } catch { return null; }
}
function uloz(portal: PostupPortal, v: Ulozeny | null, druh: PostupDruh = 'podani') {
  setSetting(klicPostupu(portal, druh), v ? JSON.stringify(v) : '');
}

/** Postup pro tisk štítků bez podání: zvlášť naučený, nebo odvozený z podání */
function postupStitku(portal: PostupPortal): { v: Ulozeny; druh: PostupDruh; kroky: PostupKrok[]; startUrl: string } | null {
  const zvlast = nacti(portal, 'stitky');
  if (zvlast && !zvlast.vypnuto && zvlast.kroky.length) return { v: zvlast, druh: 'stitky', kroky: zvlast.kroky, startUrl: zvlast.startUrl ?? '' };
  const podani = nacti(portal, 'podani');
  const od = podani && !podani.vypnuto ? podani.kroky.findIndex(k => k.typ === 'zasilky' && k.url) : -1;
  if (podani && od >= 0) return { v: podani, druh: 'podani', kroky: podani.kroky.slice(od), startUrl: podani.kroky[od].url! };
  return null;
}

export function stav(portal: PostupPortal): PostupStav {
  const v = nacti(portal);
  const zvlast = nacti(portal, 'stitky');
  const ps = postupStitku(portal);
  return {
    portal, nauceno: !!v && !v.vypnuto && v.kroky.some(k => k.typ !== 'soubor'),
    kroku: v?.kroky.length ?? 0, kdy: v?.nauceno ?? '', uspechu: v?.uspechu ?? 0,
    naposled: v?.naposled ?? '', chyba: v?.chyba ?? '', stitky: !!v?.kroky.some(k => k.typ === 'stitky'),
    vypnuto: !!v?.vypnuto, kroky: (v?.kroky ?? []).map(k => k.popis),
    tiskStitku: zvlast && !zvlast.vypnuto && zvlast.kroky.length ? 'zvlast' : ps ? 'z-podani' : ''
  };
}

export function zapomen(portal: PostupPortal, druh: PostupDruh = 'podani'): PostupStav { uloz(portal, null, druh); return stav(portal); }
export function zapnout(portal: PostupPortal, on: boolean): PostupStav {
  const v = nacti(portal);
  if (v) uloz(portal, { ...v, vypnuto: !on });
  return stav(portal);
}

/* ---------- popis prvku a jeho hledání (běží ve stránce) ---------- */

/**
 * Popis prvku: čím víc znaků, tím jistěji se najde i po drobné změně.
 * Generovaná `id` (Angular, ASP.NET s čísly) se poznají a váží méně.
 */
const POPIS = `
  function __qCil(el) {
    var t = function (s) { return String(s || '').replace(/\\s+/g, ' ').trim().slice(0, 80); };
    var cesta = [];
    for (var n = el, i = 0; n && n.nodeType === 1 && i < 7; n = n.parentElement, i++) {
      var k = n.tagName.toLowerCase(), s = n, idx = 1;
      while ((s = s.previousElementSibling)) if (s.tagName === n.tagName) idx++;
      cesta.unshift(k + ':' + idx);
    }
    return {
      tag: el.tagName.toLowerCase(), id: el.id || '', name: el.getAttribute('name') || '',
      text: t(el.innerText || el.value || el.getAttribute('title') || ''),
      aria: t(el.getAttribute('aria-label') || el.getAttribute('title') || ''),
      typ: (el.getAttribute('type') || '').toLowerCase(),
      href: (el.getAttribute('href') || '').replace(/^https?:\\/\\/[^/]+/, '').slice(0, 120),
      cesta: cesta.join('>')
    };
  }
`;

/** Najde prvek podle popisu a vrátí ho (nebo null). Viditelné mají přednost. */
const NAJDI = `
  function __qNajdi(c) {
    var generovane = /\\d{3,}|^(mat|ng|cdk|mui|ember)[-_]|[-_][0-9a-f]{6,}$/i;
    var t = function (s) { return String(s || '').replace(/\\s+/g, ' ').trim().slice(0, 80); };
    var vse = [];
    var projdi = function (root, hloubka) {
      if (!root || hloubka > 6) return;
      try { vse.push.apply(vse, root.querySelectorAll(c.tag || '*')); } catch (e) {}
      var hosti = root.querySelectorAll ? root.querySelectorAll('*') : [];
      for (var i = 0; i < hosti.length; i++) if (hosti[i].shadowRoot) projdi(hosti[i].shadowRoot, hloubka + 1);
    };
    projdi(document, 0);
    var nejlepsi = null, body = 0;
    for (var i = 0; i < vse.length; i++) {
      var el = vse[i], b = 0;
      var r = el.getBoundingClientRect();
      var videt = r.width > 0 && r.height > 0;
      if (c.id && el.id === c.id) b += generovane.test(c.id) ? 4 : 12;
      if (c.name && el.getAttribute('name') === c.name) b += 6;
      var text = t(el.innerText || el.value || el.getAttribute('title') || '');
      /* Čísla v textu se mění („Vybrat (3)" → „Vybrat (5)") — porovná se i bez nich */
      var bezCisel = function (s) { return String(s).replace(/\\d+/g, '#'); };
      if (c.text && text === c.text) b += 7;
      else if (c.text && /\\d/.test(c.text) && bezCisel(text) === bezCisel(c.text)) b += 6;
      else if (c.text && c.text.length > 3 && text.indexOf(c.text) >= 0) b += 2;
      if (c.aria && t(el.getAttribute('aria-label') || el.getAttribute('title') || '') === c.aria) b += 4;
      if (c.href && (el.getAttribute('href') || '').replace(/^https?:\\/\\/[^/]+/, '').slice(0, 120) === c.href) b += 5;
      if (c.typ && (el.getAttribute('type') || '').toLowerCase() === c.typ) b += 1;
      if (c.cesta && __qCil(el).cesta === c.cesta) b += 5;
      if (videt) b += 2;
      if (b > body) { body = b; nejlepsi = el; }
    }
    return body >= 8 ? nejlepsi : null;
  }
`;

/* ---------- učení ---------- */

/**
 * Zapisovač ve stránce: kliknutí, výběr ze seznamu, vyplněný text, soubor.
 * Hesla se nezapisují nikdy. Zprávy jdou přes konzoli s předponou.
 */
const ZAPISOVAC = `
  (function () {
    if (window.__qZapis) return true;
    window.__qZapis = true;
    ${POPIS}
    var posli = function (k) { try { console.log('__QPOSTUP__' + JSON.stringify(k)); } catch (e) {} };
    var nase = function (el) { return el && el.closest && el.closest('#__qProuzek'); };
    var aktivni = 'button,a,input[type=submit],input[type=button],input[type=image],input[type=checkbox],input[type=radio],'
      + '[role=button],[role=menuitem],[role=tab],[role=option],[role=checkbox],label,summary,[onclick]';
    var posledniLabel = null, kdyLabel = 0;
    /*
     * Klikací prvek: tlačítko, odkaz, role… a když nic z toho, nejvyšší
     * prvek s kurzorem „ruka" — moderní administrace (Podání Online) mají
     * dlaždice a řádky jako obyčejné <div> s obsluhou kliknutí.
     */
    var klikaci = function (start) {
      var el = start && start.closest ? start.closest(aktivni) : null;
      if (el) return el;
      var best = null;
      for (var n = start, i = 0; n && n.nodeType === 1 && i < 8; n = n.parentElement, i++) {
        var cur = '';
        try { cur = getComputedStyle(n).cursor; } catch (x) { cur = ''; }
        if (cur === 'pointer') best = n; else if (best) break;
      }
      return best;
    };
    document.addEventListener('click', function (e) {
      var el = klikaci(e.target);
      if (!el || nase(el)) return;
      /* Klik na popisek klikne i na jeho zaškrtávátko — zapsat jen jednou */
      if (el.tagName === 'LABEL') { posledniLabel = el.control || el.querySelector('input'); kdyLabel = Date.now(); }
      else if (el === posledniLabel && Date.now() - kdyLabel < 400) return;
      var tag = el.tagName.toLowerCase(), typ = (el.getAttribute('type') || '').toLowerCase();
      if (tag === 'input' && (typ === 'file' || typ === 'text' || typ === 'password')) return;
      if (tag === 'label' && el.control && el.control.type === 'file') return;
      var c = __qCil(el);
      /*
       * Klik v řádku seznamu (zaškrtnutí zásilky): řádek se pošle celý —
       * aplikace z něj pozná, jestli patří podávané objednávce, a při
       * přehrání pak vybere řádky podle objednávek, ne podle pořadí.
       */
      var radek = null;
      var r = el.closest ? el.closest('tr,[role=row]') : null;
      if (r) {
        var tab = r.closest('table,[role=grid],[role=table],[role=treegrid]');
        var bunky = [].slice.call(r.children), bunka = -1;
        for (var b = 0; b < bunky.length; b++) if (bunky[b] === el || bunky[b].contains(el)) { bunka = b; break; }
        var jeCb = (tag === 'input' && typ === 'checkbox') || el.getAttribute('role') === 'checkbox'
          || (tag === 'label' && el.control && el.control.type === 'checkbox')
          || (!!(el.querySelector && el.querySelector('input[type=checkbox],[role=checkbox]')) && (el.innerText || '').trim().length < 3);
        radek = { text: (r.innerText || '').replace(/\\s+/g, ' ').trim().slice(0, 400), tabulka: tab ? __qCil(tab) : null, sloupec: bunka, prvek: jeCb ? 'checkbox' : 'bunka' };
      }
      posli({ typ: 'klik', cil: c, popis: 'Klik: ' + (c.text || c.aria || c.name || c.id || c.tag), radek: radek });
    }, true);
    document.addEventListener('change', function (e) {
      var el = e.target;
      if (!el || nase(el) || !el.tagName) return;
      var tag = el.tagName.toLowerCase(), typ = (el.getAttribute('type') || '').toLowerCase();
      if (tag === 'select') {
        var o = el.options[el.selectedIndex];
        posli({ typ: 'vyber', cil: __qCil(el), hodnota: o ? o.text.trim() : '', popis: 'Výběr: ' + (o ? o.text.trim() : '') });
      } else if (tag === 'input' && typ === 'file') {
        posli({ typ: 'soubor', cil: __qCil(el), popis: 'Vložení souboru' });
      } else if ((tag === 'input' && ['', 'text', 'number', 'date', 'email', 'tel', 'search'].indexOf(typ) >= 0) || tag === 'textarea') {
        if (/pass|heslo/i.test(el.name + el.id)) return;
        posli({ typ: 'text', cil: __qCil(el), hodnota: String(el.value || '').slice(0, 200), popis: 'Vyplnění: ' + (el.name || el.id || 'pole') });
      }
    }, true);
    return true;
  })()
`;

/**
 * Proužek „Quentino se učí" — dole uprostřed, ať nezakrývá hlavičku
 * administrace. Ukazuje, kolik kroků je zapsaných a který byl poslední;
 * „Vrátit krok" smaže omylem zapsané kliknutí.
 */
function prouzek(portal: PostupPortal, faze: 'prihlaseni' | 'uceni' = 'uceni', druh: PostupDruh = 'podani'): string {
  const text = faze === 'prihlaseni'
    ? `<b>Quentino se učí</b> — přihlašuji do ${NAZEV[portal]}…`
    : druh === 'stitky'
      ? `<b>Quentino se učí tisk štítků</b> — v seznamu zásilek ${NAZEV[portal]} zaškrtni ty, které tiskneš, vyber formát a stáhni štítky. Pak Hotovo.`
      : `<b>Quentino se učí</b> — podej zásilky ${NAZEV[portal]} jako obvykle a stáhni nebo vytiskni štítky. Pak klikni na Hotovo.`;
  return `
  (function () {
    if (window.top !== window.self) return true;
    var d = document.getElementById('__qProuzek');
    if (!d) {
      d = document.createElement('div');
      d.id = '__qProuzek';
      d.setAttribute('style', 'position:fixed;z-index:2147483647;left:50%;bottom:14px;transform:translateX(-50%);'
        + 'background:#5f3fe8;color:#fff;font:14px system-ui,sans-serif;padding:10px 14px;border-radius:12px;'
        + 'box-shadow:0 8px 30px rgba(0,0,0,.3);display:flex;gap:12px;align-items:center;max-width:94vw');
      d.innerHTML = '<span id="__qText"></span><span id="__qPocet" style="opacity:.85;font-size:12px;white-space:nowrap"></span>'
        + '<button id="__qZpet" style="background:transparent;color:#fff;border:1px solid #fff8;border-radius:8px;padding:6px 9px;cursor:pointer;white-space:nowrap">Vrátit krok</button>'
        + '<button id="__qHotovo" style="background:#fff;color:#5f3fe8;border:0;border-radius:8px;padding:7px 12px;font-weight:700;cursor:pointer">Hotovo</button>'
        + '<button id="__qZrusit" style="background:transparent;color:#fff;border:1px solid #fff8;border-radius:8px;padding:7px 10px;cursor:pointer">Zrušit</button>';
      (document.body || document.documentElement).appendChild(d);
      d.querySelector('#__qHotovo').onclick = function () { console.log('__QPOSTUP_HOTOVO__'); };
      d.querySelector('#__qZrusit').onclick = function () { console.log('__QPOSTUP_ZRUSIT__'); };
      d.querySelector('#__qZpet').onclick = function () { console.log('__QPOSTUP_ZPET__'); };
    }
    d.querySelector('#__qText').innerHTML = ${JSON.stringify(text)};
    if (window.__qPocet) d.querySelector('#__qPocet').textContent = window.__qPocet;
    return true;
  })()`;
}

/** Počet zapsaných kroků do proužku */
function pocetDoProuzku(kroky: PostupKrok[], stitku = 0): string {
  const posledni = kroky[kroky.length - 1];
  const n = kroky.length;
  /* Co aplikace pochopila: soubor, výběr zásilek, štítky */
  const zasilky = kroky.filter(k => k.typ === 'zasilky').reduce((a, k) => a + (k.pocet ?? 0), 0);
  const stav = [
    kroky.some(k => k.typ === 'soubor') ? 'soubor ✓' : 'soubor –',
    zasilky ? `zásilky ${zasilky} ✓` : '',
    stitku ? `štítky ✓ (${stitku} PDF)` : 'štítky –'
  ].filter(Boolean).join(' · ');
  const text = n ? `${stav} · ${n} ${n === 1 ? 'krok' : n < 5 ? 'kroky' : 'kroků'}, naposled: ${posledni.popis.slice(0, 36)}` : stav;
  return `(function(){ window.__qPocet = ${JSON.stringify(text)}; var e = document.getElementById('__qPocet'); if (e) e.textContent = window.__qPocet; return true; })()`;
}

let uci: { portal: PostupPortal; win: BrowserWindow; kroky: PostupKrok[]; konec: (ok: boolean) => void } | null = null;

/** Datum v kroku nahradí zástupcem — příště se vyplní dnešní */
function zDnesniho(hodnota: string): string {
  const d = new Date();
  const p = (n: number) => String(n).padStart(2, '0');
  const tvary = [`${p(d.getDate())}.${p(d.getMonth() + 1)}.${d.getFullYear()}`, `${d.getDate()}.${d.getMonth() + 1}.${d.getFullYear()}`,
    `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`];
  let out = hodnota;
  tvary.forEach((t, i) => { out = out.split(t).join(`{dnes${i}}`); });
  return out;
}
function naDnesni(hodnota: string): string {
  const d = new Date();
  const p = (n: number) => String(n).padStart(2, '0');
  return hodnota.replace('{dnes0}', `${p(d.getDate())}.${p(d.getMonth() + 1)}.${d.getFullYear()}`)
    .replace('{dnes1}', `${d.getDate()}.${d.getMonth() + 1}.${d.getFullYear()}`)
    .replace('{dnes2}', `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`);
}

/** Zpráva z konzole stránky (Electron 35+ posílá objekt, starší parametry) */
function zpravaKonzole(e: any, _level?: unknown, message?: string): string {
  return String(e?.message ?? message ?? '');
}

const DOPRAVCE: Record<PostupPortal, 'ppl' | 'balikovna'> = { ppl: 'ppl', cposta: 'balikovna' };

/** Podané zásilky si aplikace pamatuje — štítek se pak u nich stahuje bez nového podání */
async function zaznamenejPodani(portal: PostupPortal, kody: string[]) {
  try { (await import('./stitky')).zaznamenejPodani(kody, DOPRAVCE[portal], 'portál'); } catch { /* bez databáze */ }
}

/** Objednávky, které se podávají — podle nich se poznají jejich řádky v seznamu zásilek */
async function objednavkyPodani(kody: string[]) {
  try { return await (await import('./stitky')).objednavkyProStitek(kody); } catch { return []; }
}

/**
 * Sběr štítků: portál může poslat víc PDF (každá zásilka zvlášť, „jen
 * etiketa"). Spojí se do jedné dávky, ať se na arch skládají společně
 * a tisknou jedním tiskem — `hotovo()` počká na klid po posledním PDF.
 */
function sberStitku(zpracuj: (pdf: Buffer) => Promise<unknown>, klid = 3000) {
  const pdfs: Buffer[] = [];
  let posledni = 0;
  let casovac: NodeJS.Timeout | null = null;
  let beh: Promise<unknown> = Promise.resolve();
  const vyprazdni = () => {
    if (!pdfs.length) return beh;
    const davka = pdfs.splice(0);
    beh = beh.then(async () => zpracuj(await (await import('./stitky')).spojPdf(davka))).catch(() => {});
    return beh;
  };
  return {
    pridej(pdf: Buffer) {
      pdfs.push(pdf); posledni = Date.now();
      if (casovac) clearTimeout(casovac);
      casovac = setTimeout(() => { casovac = null; void vyprazdni(); }, klid);
    },
    get pocet() { return pdfs.length; },
    /** Počkat na klid po posledním PDF a zpracovat zbytek */
    async hotovo(): Promise<void> {
      while (posledni && Date.now() - posledni < klid) await new Promise(r => setTimeout(r, 300));
      if (casovac) { clearTimeout(casovac); casovac = null; }
      await vyprazdni();
      await beh;
    }
  };
}

/**
 * Štítky z administrace: uložit k objednávkám (podle textu na štítku)
 * a vytisknout tam, kam se štítky dopravce tisknou.
 */
async function stitkyZPortalu(portal: PostupPortal, pdf: Buffer, kody: string[], popis: string, tisknout = true): Promise<TiskVysledek> {
  const tisk = await import('./tisk');
  try {
    const stitky = await import('./stitky');
    await stitky.rozdelAUloz(pdf, kody, DOPRAVCE[portal]);
  } catch { /* paměť štítků není podmínka tisku */ }
  if (!tisknout) return { vytisknuto: 0, soubor: '', rezim: 'ulozeno', poznamka: '' };
  return tisk.vytiskni(pdf, popis, kody, { dopravce: DOPRAVCE[portal] });
}

/**
 * Učení: okno se otevře jako při ručním podání (přihlášení, úloha, soubor)
 * a zapisuje se, co člověk dělá dál. Vrací se po „Hotovo" nebo zavření.
 *
 * Proužek s počtem zapsaných kroků je vidět od začátku (i během
 * přihlašování). Zavření okna křížkem se zeptá, jestli zapsané uložit.
 */
export async function naucit(portal: PostupPortal, soubor: string, kody: string[] = [], druh: PostupDruh = 'podani', tisknout = true): Promise<PostupVysledek> {
  const cfg = PORTALY[portal];
  if (uci && !uci.win.isDestroyed()) { uci.win.show(); uci.win.focus(); throw new Error('Učení už běží — dokonči ho v otevřeném okně.'); }
  const seznamUrl = druh === 'stitky' ? await cfg.seznam() : '';
  const win = new BrowserWindow({
    width: 1240, height: 880, title: `Učení: ${NAZEV[portal]}${druh === 'stitky' ? ' — tisk štítků' : ''}`,
    webPreferences: { partition: `persist:${portal}`, sandbox: true }
  });
  const kroky: PostupKrok[] = [];
  let faze: 'prihlaseni' | 'uceni' = 'prihlaseni';
  let stitkuPdf = 0;
  const objednavky = await objednavkyPodani(kody);
  const { skore } = await import('./stitky');
  const ukazPocet = () => { if (!win.isDestroyed()) void runJs(win.webContents, pocetDoProuzku(kroky, stitkuPdf), 3000).catch(() => false); };
  /* Štítky z učení se rovnou uloží a vytisknou — jsou to ty skutečné (víc PDF = jedna dávka) */
  const sber = sberStitku(pdf => stitkyZPortalu(portal, pdf, kody, `${NAZEV[portal]} (učení)`, tisknout).catch(() => null), 4000);
  const stitky = zachytavej(portal, pdf => {
    stitkuPdf++;
    if (kroky[kroky.length - 1]?.typ !== 'stitky') kroky.push({ typ: 'stitky', popis: 'Stažení štítků (PDF)' });
    ukazPocet();
    sber.pridej(pdf);
  }, win);
  const vlozZapisovac = () => {
    if (win.isDestroyed()) return;
    if (faze === 'uceni') for (const f of framesOf(win)) void runJs(f, ZAPISOVAC, 3000).catch(() => false);
    void runJs(win.webContents, prouzek(portal, faze, druh), 3000).catch(() => false);
  };
  let rozhodnuto = false;
  const hotovo = new Promise<boolean>(resolve => {
    const konec = (ok: boolean) => { rozhodnuto = true; resolve(ok); };
    uci = { portal, win, kroky, konec };
    win.webContents.on('console-message', (e: any) => {
      const m = zpravaKonzole(e);
      if (m === '__QPOSTUP_HOTOVO__') { konec(true); return; }
      if (m === '__QPOSTUP_ZRUSIT__') { konec(false); return; }
      if (m === '__QPOSTUP_ZPET__') {
        /* Soubor a štítky vkládá a chytá aplikace — vrací se jen to, co udělal člověk */
        for (let i = kroky.length - 1; i >= 0; i--) if (kroky[i].typ !== 'soubor' && kroky[i].typ !== 'stitky') { kroky.splice(i, 1); break; }
        ukazPocet();
        return;
      }
      if (!m.startsWith('__QPOSTUP__') || faze !== 'uceni') return;
      try {
        const k = JSON.parse(m.slice('__QPOSTUP__'.length)) as PostupKrok;
        /*
         * Soubor do políčka vkládá vždycky aplikace (i při přehrání). Vložil-li
         * ho člověk ručně, zapíše se jen místo, kde se to stalo.
         */
        if (k.typ === 'soubor') {
          if (!kroky.some(x => x.typ === 'soubor')) kroky.push({ typ: 'soubor', popis: 'Vložení souboru' });
          ukazPocet();
          return;
        }
        /*
         * Zaškrtnutí zásilky v seznamu: řádek patří podávané objednávce →
         * krok „výběr zásilek". Při přehrání se pak vyberou řádky nových
         * objednávek, ne ty samé řádky jako dnes.
         */
        const radek = (k as any).radek as { text: string; tabulka: PostupCil | null; sloupec: number; prvek: 'checkbox' | 'bunka' } | null;
        delete (k as any).radek;
        /* Kde se to stalo — tisk štítků bez podání pak začne na té stránce */
        const url = win.webContents.getURL();
        if (/^https?:/i.test(url)) k.url = url;
        if (k.typ === 'klik' && radek && objednavky.some(o => skore(radek.text, o) >= 5)) {
          const minuly = kroky[kroky.length - 1];
          if (minuly?.typ === 'zasilky') {
            minuly.pocet = (minuly.pocet ?? 1) + 1;
            minuly.popis = `Výběr zásilek v seznamu (${minuly.pocet})`;
          } else {
            kroky.push({ typ: 'zasilky', tabulka: radek.tabulka, sloupec: radek.sloupec, prvek: radek.prvek, pocet: 1, popis: 'Výběr zásilek v seznamu (1)', url: k.url });
          }
          ukazPocet();
          return;
        }
        if (k.typ === 'text' && k.hodnota) k.hodnota = zDnesniho(k.hodnota);
        /* Dvojí změna téhož pole = jen ta poslední */
        const minuly = kroky[kroky.length - 1];
        if (minuly && (k.typ === 'text' || k.typ === 'vyber') && minuly.typ === k.typ && JSON.stringify(minuly.cil) === JSON.stringify(k.cil)) kroky.pop();
        kroky.push(k);
        ukazPocet();
      } catch { /* poškozená zpráva */ }
    });
    /*
     * Zavření křížkem: když už je něco zapsané, zeptat se — kdo podal
     * a stáhl štítky, obvykle okno prostě zavře a „Hotovo" přehlédne.
     */
    win.on('close', ev => {
      if (rozhodnuto || !kroky.some(k => k.typ === 'klik')) return;
      ev.preventDefault();
      void dialog.showMessageBox(win, {
        type: 'question', buttons: ['Uložit postup', 'Zahodit'], defaultId: 0, cancelId: 1,
        message: 'Uložit, co se aplikace naučila?',
        detail: `Zapsáno ${kroky.length} kroků${kroky.some(k => k.typ === 'stitky') ? ' včetně stažení štítků' : ' — štítky se ale nestáhly'}. `
          + 'Uložený postup příště poběží na pozadí.'
      }).then(r => { konec(r.response === 0); if (!win.isDestroyed()) win.destroy(); })
        .catch(() => { konec(false); if (!win.isDestroyed()) win.destroy(); });
    });
    win.on('closed', () => { if (!rozhodnuto) konec(false); });
  });
  keepSignedIn(win, portal as PortalId);
  /* Odkazy do nové karty jdou do téhož okna — jinak by se kroky v nich nezapsaly */
  win.webContents.on('did-finish-load', vlozZapisovac);
  win.webContents.on('did-frame-finish-load', vlozZapisovac);
  win.webContents.on('did-navigate-in-page', vlozZapisovac);
  /* Stránka se může přestavět (SPA) — proužek a zapisovač se doplní */
  const hlidka = setInterval(vlozZapisovac, 2000);
  win.show();

  try {
    /*
     * Začátek jako dřív: přihlášení (a u PPL uložená úloha). Soubor vloží
     * aplikace, jakmile se na stránce objeví políčko — i když se k němu
     * člověk teprve proklikává. Do postupu se to zapíše tam, kde se to stalo.
     */
    await (druh === 'stitky' ? cfg.startNa(win, seznamUrl) : cfg.start(win)).catch(() => ({ ok: false, note: '' }));
    /* Zapisovat se začne až teď — přihlášení a výběr úlohy dělá aplikace sama */
    faze = 'uceni';
    vlozZapisovac();
    ukazPocet();
    if (druh === 'podani') void cfg.soubor(win, soubor, 10 * 60_000).then(out => {
      if (out.filled && uci?.win === win && !kroky.some(x => x.typ === 'soubor')) { kroky.push({ typ: 'soubor', popis: 'Vložení souboru' }); ukazPocet(); }
    }).catch(() => {});

    const ok = await hotovo;
    stitky.konec();
    await sber.hotovo();
    uci = null;
    if (!win.isDestroyed()) { rozhodnuto = true; win.close(); }
    if (!ok) return { hotovo: false, poznamka: 'Učení zrušeno — nic se neuložilo.', stitku: 0 };
    const kliku = kroky.filter(k => k.typ === 'klik').length;
    if (!kliku && !kroky.some(k => k.typ === 'zasilky')) return { hotovo: false, poznamka: 'Nezapsal jsem žádné kliknutí — postup se neuložil. Zkus to znovu a klikej v okně (ne v proužku).', stitku: 0 };
    uloz(portal, {
      kroky, nauceno: new Date().toISOString(), uspechu: 0, naposled: '', chyba: '',
      ...(druh === 'stitky' ? { startUrl: kroky.find(k => k.url)?.url ?? seznamUrl } : {})
    }, druh);
    if (druh === 'podani') await zaznamenejPodani(portal, kody);
    return {
      hotovo: true, stitku: 0,
      poznamka: `Naučeno (${kroky.length} kroků${kroky.some(k => k.typ === 'zasilky') ? ', výběr zásilek podle objednávek' : ''}`
        + `${kroky.some(k => k.typ === 'stitky') ? ', se štítky' : ' — bez stažení štítků'}). Příště poběží na pozadí.`
    };
  } finally {
    clearInterval(hlidka);
  }
}

/** Doběhlo učení? (pro ukončení z aplikace) */
export function zrusUceni(): void { uci?.konec(false); }

/* ---------- zachytávání štítků (PDF) ---------- */

/**
 * Hlídá PDF, které portál pošle: stažený soubor, nová karta s PDF,
 * nebo PDF otevřené přímo v okně. `naPdf` dostane jeho obsah.
 */
function zachytavej(portal: PostupPortal, naPdf: (pdf: Buffer) => void | Promise<void>, win: BrowserWindow): { konec: () => void } {
  const ses = session.fromPartition(`persist:${portal}`);
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'quentino-stitky-'));
  /* Okna, která si stránka otevřela (tisk přes formulář do nové karty) — po stažení se zavřou */
  const deti = new Set<BrowserWindow>();
  const naStazeni = (_e: unknown, item: Electron.DownloadItem) => {
    const cil = path.join(dir, `${Date.now()}-${item.getFilename() || 'stitky.pdf'}`);
    item.setSavePath(cil);
    item.once('done', (_x, stav) => {
      if (stav !== 'completed') return;
      try {
        const buf = fs.readFileSync(cil);
        if (buf.subarray(0, 4).toString('latin1') === '%PDF') void naPdf(buf);
      } catch { /* soubor zmizel */ }
      setTimeout(() => { for (const d of deti) if (!d.isDestroyed()) d.destroy(); deti.clear(); }, 1500);
    });
  };
  ses.on('will-download', naStazeni);
  /*
   * PDF zobrazené ve stránce, v rámu nebo v nové kartě: odpověď se označí
   * jako příloha, takže ji prohlížeč místo zobrazení stáhne — a stažení se
   * chytí. Funguje i u PDF z odeslaného formuláře (POST), které by se
   * znovu stáhnout nedalo.
   */
  ses.webRequest.onHeadersReceived((det, cb) => {
    const hlavicky = { ...(det.responseHeaders ?? {}) };
    const typ = Object.entries(hlavicky).find(([k]) => k.toLowerCase() === 'content-type')?.[1]?.join(';') ?? '';
    const dispKlic = Object.keys(hlavicky).find(k => k.toLowerCase() === 'content-disposition');
    const priloha = /attachment/i.test(dispKlic ? hlavicky[dispKlic].join(';') : '');
    if (/application\/(pdf|x-pdf)/i.test(typ) && !priloha && (det.resourceType === 'mainFrame' || det.resourceType === 'subFrame')) {
      if (dispKlic) delete hlavicky[dispKlic];
      hlavicky['Content-Disposition'] = ['attachment; filename="stitky.pdf"'];
    }
    cb({ responseHeaders: hlavicky });
  });
  win.webContents.on('did-create-window', child => {
    deti.add(child);
    child.on('closed', () => deti.delete(child));
  });
  win.webContents.setWindowOpenHandler(({ url, postBody }) => {
    if (/^blob:|\.pdf(\?|$)/i.test(url) && !postBody) {
      win.webContents.downloadURL(url);
      return { action: 'deny' };
    }
    /*
     * Odkaz do nové karty se otevře v tomtéž okně: kroky v něm se tak
     * při učení zapíšou a při přehrání najdou (nové okno by zapisovač
     * ani přehrávání nevidělo). Formulář odeslaný do nové karty (POST)
     * dostane vlastní okno — jen tak dojde i s daty.
     */
    if (/^https?:/i.test(url) && !postBody) {
      setTimeout(() => { if (!win.isDestroyed()) void win.webContents.loadURL(url).catch(() => {}); }, 0);
      return { action: 'deny' };
    }
    return { action: 'allow', overrideBrowserWindowOptions: { show: win.isVisible(), webPreferences: { partition: `persist:${portal}`, sandbox: true } } };
  });
  return {
    konec: () => {
      ses.off('will-download', naStazeni);
      ses.webRequest.onHeadersReceived(null);
      setTimeout(() => fs.rm(dir, { recursive: true, force: true }, () => {}), 120_000);
    }
  };
}

/* ---------- přehrání na pozadí ---------- */

async function pockejNaKlid(win: BrowserWindow, ms = 30_000): Promise<void> {
  await new Promise(r => setTimeout(r, 700));
  const do_ = Date.now() + ms;
  let klid = 0;
  while (Date.now() < do_ && !win.isDestroyed()) {
    if (win.webContents.isLoading()) klid = 0; else klid++;
    if (klid >= 3) return;
    await new Promise(r => setTimeout(r, 300));
  }
}

/** Najde prvek ve kterémkoli rámu; vrátí rám, kde je (čeká až `ms`) */
async function najdi(win: BrowserWindow, cil: PostupCil, ms = 25_000) {
  const skript = `(function(){ ${POPIS} ${NAJDI} var el = __qNajdi(${JSON.stringify(cil)});
    if (!el) return false; el.setAttribute('data-quentino-krok', '1'); return true; })()`;
  const do_ = Date.now() + ms;
  while (Date.now() < do_ && !win.isDestroyed()) {
    for (const f of framesOf(win)) {
      if (f.detached) continue;
      if (await runJs<boolean>(f, skript, 5000).catch(() => false)) return f;
    }
    await new Promise(r => setTimeout(r, 600));
  }
  return null;
}

/**
 * Viditelné chybové hlášky na stránce (validace, „nepodařilo se").
 * Počítají se jen ty, které přibyly po kroku — prvek s „error" ve třídě,
 * který na stránce visí pořád (patička, nápověda), podání nezastaví.
 */
const CHYBA = `(function(){
  var sel = '[class*=error],[class*=Error],[class*=chyb],[class*=alert-danger],[class*=validation],[role=alert]';
  var out = [];
  document.querySelectorAll(sel).forEach(function (el) {
    var r = el.getBoundingClientRect(); var t = (el.innerText || '').replace(/\\s+/g, ' ').trim();
    if (r.width > 0 && r.height > 0 && t.length > 3 && t.length < 300 && !/^\\*$/.test(t)) out.push(t);
  });
  return out.slice(0, 6);
})()`;

/**
 * Klik při přehrání. Tlačítkům a odkazům stačí `click()`; dlaždice
 * a řádky psané jako <div> často poslouchají až stisk myši — dostanou
 * celou řadu událostí jako od opravdové myši.
 */
function klikSkript(tag: string): string {
  const nativni = /^(a|button|input|label|summary|select|option)$/i.test(tag);
  return `(function(){ var el = document.querySelector('[data-quentino-krok]'); el.removeAttribute('data-quentino-krok');
    el.scrollIntoView({ block: 'center' });
    ${nativni ? '' : `var r = el.getBoundingClientRect();
    var o = { bubbles: true, cancelable: true, view: window, clientX: r.left + r.width / 2, clientY: r.top + r.height / 2, button: 0 };
    try { el.dispatchEvent(new PointerEvent('pointerdown', o)); } catch (e) {}
    el.dispatchEvent(new MouseEvent('mousedown', o));
    if (el.focus) try { el.focus(); } catch (e) {}
    try { el.dispatchEvent(new PointerEvent('pointerup', o)); } catch (e) {}
    el.dispatchEvent(new MouseEvent('mouseup', o));`}
    el.click(); return true; })()`;
}

/** Tabulky a seznamy na stránce i s texty řádků (pro výběr zásilek) */
const RADKY = `(function(){
  var tabs = [].slice.call(document.querySelectorAll('table,[role=grid],[role=table],[role=treegrid]'));
  var out = [];
  tabs.forEach(function (t, ti) {
    var rows = [].slice.call(t.querySelectorAll('tr,[role=row]')).filter(function (r) { return r.closest('table,[role=grid],[role=table],[role=treegrid]') === t; });
    if (!rows.length) return;
    t.setAttribute('data-quentino-tab', String(ti));
    out.push({ t: ti, rows: rows.slice(0, 500).map(function (r) {
      var cb = r.querySelector('input[type=checkbox],[role=checkbox]');
      return { text: (r.innerText || '').replace(/\\s+/g, ' ').trim().slice(0, 400),
        on: !!cb && (cb.tagName === 'INPUT' ? cb.checked : cb.getAttribute('aria-checked') === 'true') };
    }) });
  });
  return out;
})()`;

function zaskrtniRadky(ti: number, idx: number[], sloupec: number, prvek: string): string {
  return `(function(){
    var t = document.querySelector('[data-quentino-tab="${ti}"]'); if (!t) return 0;
    var rows = [].slice.call(t.querySelectorAll('tr,[role=row]')).filter(function (r) { return r.closest('table,[role=grid],[role=table],[role=treegrid]') === t; });
    var n = 0;
    ${JSON.stringify(idx)}.forEach(function (i) {
      var r = rows[i]; if (!r) return;
      var bunky = [].slice.call(r.children);
      var bunka = (${sloupec} >= 0 && bunky[${sloupec}]) || r;
      var cb = bunka.querySelector('input[type=checkbox],[role=checkbox]') || r.querySelector('input[type=checkbox],[role=checkbox]');
      var el = ${JSON.stringify(prvek)} === 'checkbox' && cb ? cb : bunka;
      if (el === cb && (cb.tagName === 'INPUT' ? cb.checked : cb.getAttribute('aria-checked') === 'true')) { n++; return; }
      el.scrollIntoView({ block: 'center' });
      if (el !== cb) {
        var b = el.getBoundingClientRect();
        var o = { bubbles: true, cancelable: true, view: window, clientX: b.left + b.width / 2, clientY: b.top + b.height / 2, button: 0 };
        el.dispatchEvent(new MouseEvent('mousedown', o)); el.dispatchEvent(new MouseEvent('mouseup', o));
      }
      el.click();
      n++;
    });
    return n;
  })()`;
}

/**
 * Výběr zásilek v seznamu: řádky, které patří podávaným objednávkám
 * (číslo, jméno, PSČ), se zaškrtnou — ne ty, které se zaškrtly při
 * učení. Seznam se po podání může chvíli načítat, proto se čeká, až
 * se objeví všechny (nejvýš 45 s; pak se vezme, co je).
 */
async function vyberZasilky(win: BrowserWindow, k: PostupKrok, objednavky: { code: string; name: string; zip: string; street: string; city: string; phone: string }[]):
  Promise<{ ok: boolean; proc: string; pocet: number }> {
  if (!objednavky.length) return { ok: false, proc: 'nevím, které objednávky se podávají', pocet: 0 };
  const { prirad } = await import('./stitky');
  const chci = new Set(objednavky.map(o => o.code));
  const do_ = Date.now() + 45_000;
  type Volba = { ram: Electron.WebFrameMain; t: number; idx: number[]; kody: Set<string> };
  let nejlepsi = null as Volba | null;
  while (Date.now() < do_ && !win.isDestroyed()) {
    for (const f of framesOf(win)) {
      if (f.detached) continue;
      const tabulky = await runJs<{ t: number; rows: { text: string; on: boolean }[] }[]>(f, RADKY, 5000).catch(() => []);
      for (const tab of tabulky ?? []) {
        const komu = prirad(tab.rows, objednavky);
        const idx = komu.map((c, i) => (c ? i : -1)).filter(i => i >= 0);
        const kody = new Set(komu.filter((c): c is string => !!c));
        if (idx.length && (!nejlepsi || kody.size > nejlepsi.kody.size)) nejlepsi = { ram: f, t: tab.t, idx, kody };
      }
    }
    if (nejlepsi && nejlepsi.kody.size >= chci.size) break;
    await new Promise(r => setTimeout(r, 1500));
  }
  if (!nejlepsi) return { ok: false, proc: 'v seznamu zásilek nejsou řádky podávaných objednávek', pocet: 0 };
  const n = await runJs<number>(nejlepsi.ram, zaskrtniRadky(nejlepsi.t, nejlepsi.idx, k.sloupec ?? -1, k.prvek ?? 'checkbox'), 8000).catch(() => 0);
  if (!n) return { ok: false, proc: 'řádky zásilek se nepodařilo zaškrtnout', pocet: 0 };
  return { ok: true, proc: '', pocet: nejlepsi.kody.size };
}

/**
 * Podání podle naučeného postupu ve skrytém okně.
 *
 * `priprav` udělá začátek (přihlášení, úloha, soubor) — stejně jako
 * při ručním podání. Pak se přehrají naučená kliknutí; štítky, které
 * portál pošle, jdou rovnou na tiskárnu štítků.
 */
export async function podat(portal: PostupPortal, soubor: string, kody: string[]): Promise<PostupVysledek> {
  const v = nacti(portal);
  if (!v || v.vypnuto) throw new Error('Postup zatím není naučený.');
  return prehraj(portal, { druh: 'podani', v, kroky: v.kroky, soubor, kody, tisknout: true });
}

/**
 * Štítky k už podaným zásilkám z administrace — bez nového podání.
 *
 * Jede naučený postup tisku štítků (zvlášť naučený, nebo kroky podání od
 * výběru zásilek dál); když žádný není, okno se otevře na seznamu zásilek
 * a aplikace se to naučí. Štítky se uloží k objednávkám; `tisknout`
 * rozhodne, jestli se i hned tisknou (jinak jdou do zásobníku / paměti).
 */
export async function stitkyBezPodani(portal: PostupPortal, kody: string[], tisknout = true): Promise<PostupVysledek> {
  const ps = postupStitku(portal);
  if (!ps) return naucit(portal, '', kody, 'stitky', tisknout);
  return prehraj(portal, { druh: ps.druh, v: ps.v, kroky: ps.kroky, startUrl: ps.startUrl, kody, tisknout });
}

interface Prehrani {
  druh: PostupDruh; v: Ulozeny; kroky: PostupKrok[];
  /** Tisk štítků: začít na téhle stránce (jinak začátek podání) */
  startUrl?: string;
  /** Podání: soubor k vložení */
  soubor?: string;
  kody: string[];
  tisknout: boolean;
}

async function prehraj(portal: PostupPortal, o: Prehrani): Promise<PostupVysledek> {
  const cfg = PORTALY[portal];
  const { v, kody } = o;
  const soubor = o.soubor ?? '';
  /* Prvních pár běhů je okno vidět — ať je poznat, že to dělá, co má */
  const ukazat = v.uspechu < 2;
  const win = new BrowserWindow({
    width: 1240, height: 880, show: false, title: `${NAZEV[portal]} — podání`,
    webPreferences: { partition: `persist:${portal}`, sandbox: true, backgroundThrottling: false }
  });
  protectWindow(win);
  if (ukazat) win.showInactive();
  let stitku = 0;
  let prislo = 0;
  /* Víc PDF (každá zásilka zvlášť) = jedna dávka: uložit k objednávkám, složit, jeden tisk */
  const sber = sberStitku(pdf => stitkyZPortalu(portal, pdf, kody, `${NAZEV[portal]} ${kody.length}×`, o.tisknout)
    .then(r => { stitku += r.vytisknuto || 1; }));
  const zachyt = zachytavej(portal, pdf => { prislo++; sber.pridej(pdf); }, win);
  const objednavky = await objednavkyPodani(kody);
  keepSignedIn(win, portal as PortalId);
  /*
   * Tlačítko „Nahrát soubor", které otevírá systémový výběr souboru: ve
   * skrytém okně by dialog visel neviditelný. Výběr se proto zachytí a do
   * políčka jde rovnou soubor s podáním.
   */
  let vlozenoVyberem = false;
  const dbg = win.webContents.debugger;
  const chytejVyber = async () => { try {
    if (!dbg.isAttached()) dbg.attach('1.3');
    await dbg.sendCommand('Page.enable');
    await dbg.sendCommand('DOM.enable');
    await dbg.sendCommand('Page.setInterceptFileChooserDialog', { enabled: true });
    dbg.on('message', (_e, method, params: any) => {
      if (method !== 'Page.fileChooserOpened' || !params?.backendNodeId) return;
      void dbg.sendCommand('DOM.setFileInputFiles', { backendNodeId: params.backendNodeId, files: [soubor] })
        .then(() => { vlozenoVyberem = true; }).catch(() => {});
    });
  } catch { /* bez zachytávání — dialog by se ukázal s oknem */ } };
  /* Okno pro člověka (nebo konec): výběr souboru zase normálně */
  const pustVyber = () => {
    try { if (!win.isDestroyed() && dbg.isAttached()) dbg.detach(); } catch { /* okno se zavřelo */ }
  };

  const selhalo = async (krok: string, proc: string): Promise<PostupVysledek> => {
    zachyt.konec();
    pustVyber();
    uloz(portal, { ...v, naposled: new Date().toISOString(), chyba: `${krok}: ${proc}` }, o.druh);
    if (!win.isDestroyed()) { win.show(); win.focus(); }
    return { hotovo: false, stitku, poznamka: `${NAZEV[portal]}: ${proc} (${krok}). Okno je otevřené — dokonči to ručně, nebo postup nauč znovu.` };
  };

  try {
    const prip = await (o.startUrl ? cfg.startNa(win, o.startUrl) : cfg.start(win));
    if (!prip.ok) return await selhalo('přihlášení', prip.note || 'přihlášení neprošlo');
    await pockejNaKlid(win);
    /* Až po přihlášení: to si s oknem dělá svoje a výběr souboru v něm nebývá */
    if (soubor) await chytejVyber();
    /* Učení, kde soubor vložila aplikace hned na začátku a nic se k tomu neklikalo */
    let vlozeno = false;
    for (const [i, k] of o.kroky.entries()) {
      if (win.isDestroyed()) return { hotovo: false, stitku, poznamka: 'Okno se zavřelo.' };
      const nazev = `krok ${i + 1}, ${k.popis}`;
      /* Tisk štítků bez podání: soubor se nevkládá */
      if (k.typ === 'soubor' && !soubor) continue;
      if (k.typ === 'soubor' && !k.cil) {
        const out = await cfg.soubor(win, soubor, 45_000);
        if (!out.filled) return await selhalo(nazev, out.note || 'soubor se nepodařilo vložit');
        vlozeno = true;
        await pockejNaKlid(win);
        continue;
      }
      if (k.typ === 'stitky') {
        const do_ = Date.now() + 90_000;
        while (!prislo && Date.now() < do_) await new Promise(r => setTimeout(r, 500));
        if (!prislo) return await selhalo(nazev, 'štítky nepřišly');
        continue;
      }
      if (k.typ === 'zasilky') {
        const vybrano = await vyberZasilky(win, k, objednavky);
        if (!vybrano.ok) return await selhalo(nazev, vybrano.proc);
        await pockejNaKlid(win);
        continue;
      }
      if (!k.cil) continue;
      const ram = await najdi(win, k.cil);
      if (!ram) return await selhalo(nazev, 'prvek na stránce není');
      const predtim = new Set(await runJs<string[]>(win.webContents, CHYBA, 4000).catch(() => [] as string[]));
      const akce = k.typ === 'klik'
        ? klikSkript(k.cil.tag)
        : k.typ === 'vyber'
          ? `(function(){ var el = document.querySelector('[data-quentino-krok]'); el.removeAttribute('data-quentino-krok');
              var chci = ${JSON.stringify(k.hodnota ?? '')}.toLowerCase();
              for (var i = 0; i < el.options.length; i++) if (el.options[i].text.trim().toLowerCase() === chci) {
                if (el.selectedIndex !== i) { el.selectedIndex = i; el.dispatchEvent(new Event('change', { bubbles: true })); }
                return true; }
              return false; })()`
          : k.typ === 'text'
            ? `(function(){ var el = document.querySelector('[data-quentino-krok]'); el.removeAttribute('data-quentino-krok');
                var proto = el.tagName === 'TEXTAREA' ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
                Object.getOwnPropertyDescriptor(proto, 'value').set.call(el, ${JSON.stringify(naDnesni(k.hodnota ?? ''))});
                el.dispatchEvent(new Event('input', { bubbles: true })); el.dispatchEvent(new Event('change', { bubbles: true }));
                return true; })()`
            : `(function(){ var el = document.querySelector('[data-quentino-krok]'); el.removeAttribute('data-quentino-krok');
                el.setAttribute('data-quentino-file', '1'); return true; })()`;
      const ok = await runJs<boolean>(ram, akce, 8000).catch(() => false);
      if (!ok) return await selhalo(nazev, 'akce se nepovedla');
      if (k.typ === 'soubor') { await insertFiles(win, [soubor]).catch(() => {}); vlozeno = true; }
      await pockejNaKlid(win);
      const nove = (await runJs<string[]>(win.webContents, CHYBA, 4000).catch(() => [] as string[])).filter(t => !predtim.has(t));
      if (nove.length) return await selhalo(nazev, `stránka hlásí „${nove.slice(0, 2).join(' · ').slice(0, 160)}"`);
    }
    if (vlozenoVyberem) vlozeno = true;
    if (soubor && !vlozeno) return await selhalo('soubor', 'v naučeném postupu chybí vložení souboru — nauč ho znovu');
    /* Štítky mohou dorazit chvíli po posledním kliknutí — a po jednom */
    if (!o.kroky.some(k => k.typ === 'stitky')) await new Promise(r => setTimeout(r, 3000));
    await sber.hotovo();
    zachyt.konec();
    pustVyber();
    uloz(portal, { ...v, uspechu: v.uspechu + 1, naposled: new Date().toISOString(), chyba: '' }, o.druh);
    if (soubor) await zaznamenejPodani(portal, kody);
    if (!win.isDestroyed()) win.close();
    if (!soubor) {
      if (!prislo) return { hotovo: false, stitku: 0, poznamka: `${NAZEV[portal]}: štítky nepřišly — zkus tisk štítků naučit znovu.` };
      return { hotovo: true, stitku, poznamka: `${NAZEV[portal]}: štítky stažené${o.tisknout ? (stitku ? ' a tisknou se.' : '.') : ' a uložené.'}` };
    }
    return {
      hotovo: true, stitku,
      poznamka: `${NAZEV[portal]}: podáno ${kody.length} ${kody.length === 1 ? 'zásilka' : kody.length < 5 ? 'zásilky' : 'zásilek'}`
        + (stitku ? `, štítky se tisknou (${stitku}).` : '.')
    };
  } catch (e: any) {
    return selhalo('podání', String(e?.message ?? e));
  }
}

interface PortalCfg {
  /** Otevřít start a přihlásit (PPL i vybrat uloženou úlohu) */
  start: (win: BrowserWindow) => Promise<{ ok: boolean; note: string }>;
  /** Tisk štítků: otevřít stránku (seznam zásilek) a přihlásit */
  startNa: (win: BrowserWindow, url: string) => Promise<{ ok: boolean; note: string }>;
  /** Výchozí seznam zásilek, odkud se tisknou štítky */
  seznam: () => Promise<string>;
  /** Vložit soubor, až bude políčko na stránce */
  soubor: (win: BrowserWindow, soubor: string, ms: number) => Promise<{ filled: boolean; note: string }>;
}

/** Otevře stránku, přihlásí — a když přihlášení odskočilo jinam, otevře ji znovu */
async function otevriAPrihlas(win: BrowserWindow, portal: PostupPortal, url: string): Promise<{ ok: boolean; note: string }> {
  if (url) await openUrl(win, url);
  const res = await signIn(win, portal as PortalId);
  if (res === 'neprošlo') return { ok: false, note: signInNote(portal as PortalId, res) };
  await pockejNaKlid(win, 15_000);
  const ted = win.webContents.getURL().split('#')[0];
  if (url && ted !== url.split('#')[0]) { await openUrl(win, url); await pockejNaKlid(win, 15_000); }
  return { ok: true, note: '' };
}

const PORTALY: Record<PostupPortal, PortalCfg> = {
  ppl: {
    start: async win => {
      const ppl = await import('./ppl');
      const setup = ppl.pplSetup();
      if (!win.webContents.getURL().startsWith(setup.importUrl)) await openUrl(win, setup.importUrl);
      const res = await signIn(win, 'ppl');
      if (res === 'neprošlo') return { ok: false, note: signInNote('ppl', res) };
      await pockejNaKlid(win, 15_000);
      await ppl.pick(win, setup.mapping);
      return { ok: true, note: '' };
    },
    startNa: (win, url) => otevriAPrihlas(win, 'ppl', url),
    seznam: async () => (await import('./ppl')).pplSetup().labelsUrl,
    soubor: (win, soubor, ms) => fillFileInput(win, soubor, '#ctl00_contentPH_ctl00_fupload', ms)
  },
  cposta: {
    start: async win => {
      const bal = await import('./balikovna');
      const setup = bal.balikovnaSetup();
      await openUrl(win, setup.importUrl || setup.portalUrl);
      const res = await signIn(win, 'cposta');
      if (res === 'neprošlo') return { ok: false, note: signInNote('cposta', res) };
      return { ok: true, note: '' };
    },
    startNa: (win, url) => otevriAPrihlas(win, 'cposta', url),
    seznam: async () => (await import('./balikovna')).balikovnaSetup().portalUrl,
    soubor: async (win, soubor, ms) => {
      const out = await fillFileInput(win, soubor, '', ms);
      if (out.filled && out.url) {
        const bal = await import('./balikovna');
        if (out.url !== bal.balikovnaSetup().importUrl) bal.saveBalikovnaSetup({ importUrl: out.url });
      }
      return out;
    }
  }
};

export const __test = { zDnesniho, naDnesni, POPIS, NAJDI, ZAPISOVAC };
