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
import { BrowserWindow, session } from 'electron';
import { getSetting, setSetting } from './db';
import { keepSignedIn, signIn, signInNote, PortalId } from './portallogin';
import { fillFileInput, framesOf, insertFiles, openUrl, protectWindow, runJs } from './formfile';
import type { PostupCil, PostupKrok, PostupStav, PostupVysledek } from '../shared/types';

export type PostupPortal = 'ppl' | 'cposta';

const NAZEV: Record<PostupPortal, string> = { ppl: 'PPL', cposta: 'Balíkovna (Podání Online)' };

interface Ulozeny { kroky: PostupKrok[]; nauceno: string; uspechu: number; naposled: string; chyba: string; vypnuto?: boolean }

function nacti(portal: PostupPortal): Ulozeny | null {
  try {
    const v = JSON.parse(getSetting(`postup:${portal}`, '') || 'null');
    return v && Array.isArray(v.kroky) ? v : null;
  } catch { return null; }
}
function uloz(portal: PostupPortal, v: Ulozeny | null) {
  setSetting(`postup:${portal}`, v ? JSON.stringify(v) : '');
}

export function stav(portal: PostupPortal): PostupStav {
  const v = nacti(portal);
  return {
    portal, nauceno: !!v && !v.vypnuto && v.kroky.some(k => k.typ !== 'soubor'),
    kroku: v?.kroky.length ?? 0, kdy: v?.nauceno ?? '', uspechu: v?.uspechu ?? 0,
    naposled: v?.naposled ?? '', chyba: v?.chyba ?? '', stitky: !!v?.kroky.some(k => k.typ === 'stitky'),
    vypnuto: !!v?.vypnuto, kroky: (v?.kroky ?? []).map(k => k.popis)
  };
}

export function zapomen(portal: PostupPortal): PostupStav { uloz(portal, null); return stav(portal); }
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
      if (c.text && text === c.text) b += 7; else if (c.text && c.text.length > 3 && text.indexOf(c.text) >= 0) b += 2;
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
    document.addEventListener('click', function (e) {
      var el = e.target && e.target.closest ? e.target.closest(aktivni) : null;
      if (!el || nase(el)) return;
      /* Klik na popisek klikne i na jeho zaškrtávátko — zapsat jen jednou */
      if (el.tagName === 'LABEL') { posledniLabel = el.control || el.querySelector('input'); kdyLabel = Date.now(); }
      else if (el === posledniLabel && Date.now() - kdyLabel < 400) return;
      var tag = el.tagName.toLowerCase(), typ = (el.getAttribute('type') || '').toLowerCase();
      if (tag === 'input' && (typ === 'file' || typ === 'text' || typ === 'password')) return;
      if (tag === 'label' && el.control && el.control.type === 'file') return;
      var c = __qCil(el);
      posli({ typ: 'klik', cil: c, popis: 'Klik: ' + (c.text || c.aria || c.name || c.id || c.tag) });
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

function prouzek(portal: PostupPortal): string {
  return `
  (function () {
    if (window.top !== window.self || document.getElementById('__qProuzek')) return true;
    var d = document.createElement('div');
    d.id = '__qProuzek';
    d.setAttribute('style', 'position:fixed;z-index:2147483647;left:50%;top:10px;transform:translateX(-50%);'
      + 'background:#5f3fe8;color:#fff;font:14px system-ui,sans-serif;padding:10px 14px;border-radius:12px;'
      + 'box-shadow:0 8px 30px rgba(0,0,0,.3);display:flex;gap:12px;align-items:center;max-width:92vw');
    d.innerHTML = '<span><b>Quentino se učí</b> — podej zásilky ${NAZEV[portal]} jako obvykle a stáhni nebo vytiskni štítky. '
      + 'Až budeš hotový, klikni na Hotovo.</span>'
      + '<button id="__qHotovo" style="background:#fff;color:#5f3fe8;border:0;border-radius:8px;padding:7px 12px;font-weight:700;cursor:pointer">Hotovo</button>'
      + '<button id="__qZrusit" style="background:transparent;color:#fff;border:1px solid #fff8;border-radius:8px;padding:7px 10px;cursor:pointer">Zrušit</button>';
    document.documentElement.appendChild(d);
    d.querySelector('#__qHotovo').onclick = function () { console.log('__QPOSTUP_HOTOVO__'); };
    d.querySelector('#__qZrusit').onclick = function () { console.log('__QPOSTUP_ZRUSIT__'); };
    return true;
  })()`;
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

/**
 * Učení: okno se otevře jako při ručním podání (přihlášení, úloha, soubor)
 * a zapisuje se, co člověk dělá dál. Vrací se po „Hotovo" nebo zavření.
 */
export async function naucit(portal: PostupPortal, soubor: string): Promise<PostupVysledek> {
  const cfg = PORTALY[portal];
  if (uci && !uci.win.isDestroyed()) { uci.win.show(); uci.win.focus(); throw new Error('Učení už běží — dokonči ho v otevřeném okně.'); }
  const win = new BrowserWindow({
    width: 1240, height: 880, title: `Učení: ${NAZEV[portal]}`,
    webPreferences: { partition: `persist:${portal}`, sandbox: true }
  });
  const kroky: PostupKrok[] = [];
  const stitky = zachytavej(portal, async pdf => {
    if (kroky[kroky.length - 1]?.typ !== 'stitky') kroky.push({ typ: 'stitky', popis: 'Stažení štítků (PDF)' });
    /* Štítky z učení se rovnou vytisknou — jsou to ty skutečné */
    try { const t = await import('./tisk'); await t.vytiskni(pdf, `${NAZEV[portal]} (učení)`); } catch { /* tisk není podmínka učení */ }
  }, win);
  const vlozZapisovac = () => {
    for (const f of framesOf(win)) void runJs(f, ZAPISOVAC, 3000).catch(() => false);
    void runJs(win.webContents, prouzek(portal), 3000).catch(() => false);
  };
  const hotovo = new Promise<boolean>(resolve => {
    uci = { portal, win, kroky, konec: resolve };
    win.webContents.on('console-message', (e: any) => {
      const m = zpravaKonzole(e);
      if (m === '__QPOSTUP_HOTOVO__') { resolve(true); return; }
      if (m === '__QPOSTUP_ZRUSIT__') { resolve(false); return; }
      if (!m.startsWith('__QPOSTUP__')) return;
      try {
        const k = JSON.parse(m.slice('__QPOSTUP__'.length)) as PostupKrok;
        /*
         * Soubor do políčka vkládá vždycky aplikace (i při přehrání). Vložil-li
         * ho člověk ručně, zapíše se jen místo, kde se to stalo.
         */
        if (k.typ === 'soubor') {
          if (!kroky.some(x => x.typ === 'soubor')) kroky.push({ typ: 'soubor', popis: 'Vložení souboru' });
          return;
        }
        if (k.typ === 'text' && k.hodnota) k.hodnota = zDnesniho(k.hodnota);
        /* Dvojí změna téhož pole = jen ta poslední */
        const minuly = kroky[kroky.length - 1];
        if (minuly && (k.typ === 'text' || k.typ === 'vyber') && minuly.typ === k.typ && JSON.stringify(minuly.cil) === JSON.stringify(k.cil)) kroky.pop();
        kroky.push(k);
      } catch { /* poškozená zpráva */ }
    });
    win.on('closed', () => resolve(false));
  });
  keepSignedIn(win, portal as PortalId);
  win.show();

  /*
   * Začátek jako dřív: přihlášení (a u PPL uložená úloha). Soubor vloží
   * aplikace, jakmile se na stránce objeví políčko — i když se k němu
   * člověk teprve proklikává. Do postupu se to zapíše tam, kde se to stalo.
   */
  await cfg.start(win).catch(() => ({ ok: false, note: '' }));
  /* Zapisovat se začne až teď — přihlášení a výběr úlohy dělá aplikace sama */
  win.webContents.on('did-finish-load', vlozZapisovac);
  win.webContents.on('did-frame-finish-load', vlozZapisovac);
  vlozZapisovac();
  void cfg.soubor(win, soubor, 10 * 60_000).then(out => {
    if (out.filled && uci?.win === win && !kroky.some(x => x.typ === 'soubor')) kroky.push({ typ: 'soubor', popis: 'Vložení souboru' });
  }).catch(() => {});

  const ok = await hotovo;
  stitky.konec();
  uci = null;
  if (!win.isDestroyed()) win.close();
  if (!ok) return { hotovo: false, poznamka: 'Učení zrušeno — nic se neuložilo.', stitku: 0 };
  const kliku = kroky.filter(k => k.typ === 'klik').length;
  if (!kliku) return { hotovo: false, poznamka: 'Nezapsal jsem žádné kliknutí — postup se neuložil.', stitku: 0 };
  const cisto = kroky;
  uloz(portal, { kroky: cisto, nauceno: new Date().toISOString(), uspechu: 0, naposled: '', chyba: '' });
  return {
    hotovo: true, stitku: 0,
    poznamka: `Naučeno (${cisto.length} kroků${cisto.some(k => k.typ === 'stitky') ? ', se štítky' : ''}). Příště poběží na pozadí.`
  };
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
  const naStazeni = (_e: unknown, item: Electron.DownloadItem) => {
    const cil = path.join(dir, `${Date.now()}-${item.getFilename() || 'stitky.pdf'}`);
    item.setSavePath(cil);
    item.once('done', (_x, stav) => {
      if (stav !== 'completed') return;
      try {
        const buf = fs.readFileSync(cil);
        if (buf.subarray(0, 4).toString('latin1') === '%PDF') void naPdf(buf);
      } catch { /* soubor zmizel */ }
    });
  };
  ses.on('will-download', naStazeni);
  /* PDF ve stránce nebo v nové kartě: stáhnout ho tou samou adresou (se sezením) */
  const pdfAdresy = new Set<string>();
  ses.webRequest.onHeadersReceived((det, cb) => {
    const typ = Object.entries(det.responseHeaders ?? {}).find(([k]) => k.toLowerCase() === 'content-type')?.[1]?.join(';') ?? '';
    const priloha = /attachment/i.test(Object.entries(det.responseHeaders ?? {}).find(([k]) => k.toLowerCase() === 'content-disposition')?.[1]?.join(';') ?? '');
    /* Příloha se stáhne sama (will-download); tohle je jen PDF zobrazené ve stránce */
    if (/application\/pdf/i.test(typ) && !priloha && (det.resourceType === 'mainFrame' || det.resourceType === 'subFrame') && det.method === 'GET'
      && !pdfAdresy.has(det.url)) {
      pdfAdresy.add(det.url);
      setTimeout(() => { if (!win.isDestroyed()) win.webContents.downloadURL(det.url); }, 50);
    }
    cb({ responseHeaders: det.responseHeaders });
  });
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (/^blob:|\.pdf(\?|$)/i.test(url)) {
      win.webContents.downloadURL(url);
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

/** Viditelná chybová hláška na stránce (validace, „nepodařilo se") */
const CHYBA = `(function(){
  var sel = '[class*=error],[class*=Error],[class*=chyb],[class*=alert-danger],[class*=validation],[role=alert]';
  var out = [];
  document.querySelectorAll(sel).forEach(function (el) {
    var r = el.getBoundingClientRect(); var t = (el.innerText || '').replace(/\\s+/g, ' ').trim();
    if (r.width > 0 && r.height > 0 && t.length > 3 && t.length < 300 && !/^\\*$/.test(t)) out.push(t);
  });
  return out.slice(0, 3).join(' · ');
})()`;

/**
 * Podání podle naučeného postupu ve skrytém okně.
 *
 * `priprav` udělá začátek (přihlášení, úloha, soubor) — stejně jako
 * při ručním podání. Pak se přehrají naučená kliknutí; štítky, které
 * portál pošle, jdou rovnou na tiskárnu štítků.
 */
export async function podat(portal: PostupPortal, soubor: string, kody: string[]): Promise<PostupVysledek> {
  const cfg = PORTALY[portal];
  const v = nacti(portal);
  if (!v || v.vypnuto) throw new Error('Postup zatím není naučený.');
  /* Prvních pár běhů je okno vidět — ať je poznat, že to dělá, co má */
  const ukazat = v.uspechu < 2;
  const win = new BrowserWindow({
    width: 1240, height: 880, show: false, title: `${NAZEV[portal]} — podání`,
    webPreferences: { partition: `persist:${portal}`, sandbox: true, backgroundThrottling: false }
  });
  protectWindow(win);
  if (ukazat) win.showInactive();
  let stitku = 0;
  const tisky: Promise<unknown>[] = [];
  const zachyt = zachytavej(portal, pdf => {
    tisky.push(import('./tisk').then(t => t.vytiskni(pdf, `${NAZEV[portal]} ${kody.length}×`, kody)).then(r => { stitku += r.vytisknuto || 1; }));
  }, win);
  keepSignedIn(win, portal as PortalId);

  const selhalo = async (krok: string, proc: string): Promise<PostupVysledek> => {
    zachyt.konec();
    uloz(portal, { ...v, naposled: new Date().toISOString(), chyba: `${krok}: ${proc}` });
    if (!win.isDestroyed()) { win.show(); win.focus(); }
    return { hotovo: false, stitku, poznamka: `${NAZEV[portal]}: ${proc} (${krok}). Okno je otevřené — dokonči to ručně, nebo postup nauč znovu.` };
  };

  try {
    const prip = await cfg.start(win);
    if (!prip.ok) return await selhalo('přihlášení', prip.note || 'přihlášení neprošlo');
    await pockejNaKlid(win);
    /* Učení, kde soubor vložila aplikace hned na začátku a nic se k tomu neklikalo */
    let vlozeno = false;
    for (const [i, k] of v.kroky.entries()) {
      if (win.isDestroyed()) return { hotovo: false, stitku, poznamka: 'Okno se zavřelo.' };
      const nazev = `krok ${i + 1}, ${k.popis}`;
      if (k.typ === 'soubor' && !k.cil) {
        const out = await cfg.soubor(win, soubor, 45_000);
        if (!out.filled) return await selhalo(nazev, out.note || 'soubor se nepodařilo vložit');
        vlozeno = true;
        await pockejNaKlid(win);
        continue;
      }
      if (k.typ === 'stitky') {
        const do_ = Date.now() + 90_000;
        while (!tisky.length && Date.now() < do_) await new Promise(r => setTimeout(r, 500));
        if (!tisky.length) return await selhalo(nazev, 'štítky nepřišly');
        continue;
      }
      if (!k.cil) continue;
      const ram = await najdi(win, k.cil);
      if (!ram) return await selhalo(nazev, 'prvek na stránce není');
      const akce = k.typ === 'klik'
        ? `(function(){ var el = document.querySelector('[data-quentino-krok]'); el.removeAttribute('data-quentino-krok');
            el.scrollIntoView({ block: 'center' }); el.click(); return true; })()`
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
      const chyba = await runJs<string>(win.webContents, CHYBA, 4000).catch(() => '');
      if (chyba) return await selhalo(nazev, `stránka hlásí „${chyba.slice(0, 160)}"`);
    }
    if (!vlozeno) return await selhalo('soubor', 'v naučeném postupu chybí vložení souboru — nauč ho znovu');
    /* Štítky mohou dorazit chvíli po posledním kliknutí */
    if (v.kroky.some(k => k.typ === 'stitky')) await Promise.allSettled(tisky);
    else await new Promise(r => setTimeout(r, 3000));
    await Promise.allSettled(tisky);
    zachyt.konec();
    uloz(portal, { ...v, uspechu: v.uspechu + 1, naposled: new Date().toISOString(), chyba: '' });
    if (!win.isDestroyed()) win.close();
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
  /** Vložit soubor, až bude políčko na stránce */
  soubor: (win: BrowserWindow, soubor: string, ms: number) => Promise<{ filled: boolean; note: string }>;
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
