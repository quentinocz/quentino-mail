/**
 * Import sledovacích čísel do objednávek přes administraci Upgates (CSV).
 *
 * Patrik (25. 12.): „…nejprve jen pomocí CSV… zase by se mohlo importovat
 * na pozadí otevřením okna k importu objednávek". Rozhodnutí: první import
 * potvrdí člověk ve viditelném okně, potom (je-li zapnuto) ho aplikace
 * potvrdí sama na pozadí.
 *
 * Postup v administraci (upgates.cz/a/import-dat-do-e-shopu): Objednávky /
 * Import → průvodce importem (jaká data → jak importovat → jak často →
 * soubor) → „Vytvořit import" → okno s nastavením zpracování → uložit.
 * Import objednávek umí jen aktualizaci existujících (docs.upgates.com,
 * CSV objednávky). Prázdná hodnota v CSV údaj smaže — soubor proto nese jen
 * číslo objednávky, sledovací číslo (a stav, je-li zapnutý).
 *
 * Co se na skutečné administraci objednávek ověřit nedalo (hodnoty karet
 * průvodce, názvy sloupců v nastavení), se hledá podle textu a tvaru, ne
 * napevno — a když se něco nenajde, okno se ukáže a dokončí se ručně.
 */
import { BrowserWindow } from 'electron';
import { getSetting } from './db';
import { getUpgatesConfig } from './upgates';
import { fillFileInput, openUrl, protectWindow } from './formfile';
import { signIn, signInNote, keepSignedIn } from './portallogin';
import { FILE_TAKEN } from './ptrans/newproduct/guide';

/** Adresa průvodce importem objednávek (zapamatovaná, jinak složená z administrace) */
export function importUrl(): string {
  let ulozena = '';
  try { ulozena = String(JSON.parse(getSetting('sledovaniNastaveni', '') || '{}')?.importUrl ?? '').trim(); } catch { ulozena = ''; }
  if (ulozena && /\/setup\/export-import\/|\/import/i.test(ulozena)) return ulozena;
  const home = (getSetting('invoiceAdminHome', '') ?? '').trim()
    || `${getUpgatesConfig().url.replace(/\/+$/, '')}/manager/`;
  const root = home.replace(/\/manager\/?$/, '').replace(/\/+$/, '');
  return `${root}/setup/export-import/default/guide/orders/`;
}

/**
 * Proklikání průvodce: formát CSV, „aktualizovat", jednorázově.
 * Karty se hledají podle `data-value` i podle textu — u objednávek hodnoty
 * karet ověřené nejsou.
 */
export const GUIDE_SCRIPT = `
  (function () {
    function karta(wrap, presne, test) {
      var box = document.querySelector(wrap);
      if (!box) return null;
      var items = [].slice.call(box.querySelectorAll('.Item'));
      for (var i = 0; i < items.length; i++) {
        if (presne.indexOf((items[i].getAttribute('data-value') || '').toLowerCase()) >= 0) return items[i];
      }
      for (var j = 0; j < items.length; j++) {
        var t = ((items[j].getAttribute('data-value') || '') + ' ' + (items[j].textContent || '')).toLowerCase();
        if (test(t)) return items[j];
      }
      return null;
    }
    function klik(el) { if (!el) return false; el.click(); return true; }
    var out = { type: false, processing: false, repetition: false, fileStep: false };
    out.type = klik(karta('#import_type', ['general-csv', 'csv'], function (t) { return /csv/.test(t); }));
    if (out.type) {
      out.processing = klik(karta('#data_processing', ['update'], function (t) {
        return /aktualiz|update/.test(t) && !/nov|insert|vytvo/.test(t);
      }));
      out.repetition = klik(karta('#repetition_type', ['once'], function (t) { return /jednor|once/.test(t); }));
    }
    var file = document.querySelector('#frmguideForm-file');
    var step = file && file.closest('fieldset');
    out.fileStep = !!(step && step.offsetParent !== null);
    return out;
  })()
`;

/**
 * Okno „nastavení importu" po „Vytvořit import": u sloupců, které soubor
 * nese (`sloupce` = části názvů, např. tracking, status), „Úprava", u všech
 * ostatních „Nezpracovávat"; nové nezakládat, chybějící neoznačovat.
 * S `ulozit` formulář i odešle. Vrací null, dokud okno na stránce není.
 */
export function settingsScript(sloupce: string[], ulozit: boolean): string {
  return `
    (function () {
      var form = document.querySelector('#frm-editImportForm');
      if (!form) return null;
      if (form.getAttribute('data-quentino') === '1') return { again: true };
      var keep = ${JSON.stringify(sloupce.map(s => s.toLowerCase()))};
      function radio(name, value) {
        var el = form.querySelector('input[type=radio][name="' + name + '"][value="' + value + '"]');
        if (!el) return false;
        if (!el.checked) {
          el.checked = true;
          el.dispatchEvent(new Event('click', { bubbles: true }));
          el.dispatchEvent(new Event('change', { bubbles: true }));
        }
        return true;
      }
      var names = {};
      form.querySelectorAll('input[type=radio][name^="columns-"]').forEach(function (el) { names[el.name] = true; });
      var update = [], off = [];
      Object.keys(names).forEach(function (name) {
        var col = name.slice('columns-'.length).toLowerCase();
        var drzet = keep.some(function (k) { return col.indexOf(k) >= 0; });
        if (drzet) { if (radio(name, 'update')) update.push(col); }
        else if (radio(name, 'notProcess')) off.push(col);
      });
      var general = {
        insert: radio('settings[insert_yn]', '0'),
        update: radio('settings[update_yn]', '1'),
        missing: radio('settings[mark_missing_yn]', '0')
      };
      form.setAttribute('data-quentino', '1');
      var note = document.createElement('div');
      note.className = 'alert alert-info';
      note.textContent = 'Quentino App: „Úprava" jen u ' + (update.join(', ') || '—') + ', ostatních ' + off.length
        + ' je „Nezpracovávat". Nové objednávky se nezakládají, chybějící se neoznačují.';
      form.insertBefore(note, form.firstChild);
      var odeslano = false;
      if (${ulozit ? 'true' : 'false'} && update.length) {
        var btn = form.querySelector('button[type=submit], input[type=submit], [id*="save"], [name*="save"]');
        if (btn) { btn.click(); odeslano = true; }
      }
      return { update: update, off: off.length, general: general, odeslano: odeslano, sloupcu: Object.keys(names).length };
    })()
  `;
}

let okno: BrowserWindow | null = null;
const pauza = (ms: number) => new Promise(r => setTimeout(r, ms));

async function js<T>(win: BrowserWindow, kod: string): Promise<T | null> {
  if (win.isDestroyed()) return null;
  return win.webContents.executeJavaScript(kod, true).catch(() => null) as Promise<T | null>;
}

async function cekejNaPruvodce(win: BrowserWindow, ms: number): Promise<boolean> {
  const konec = Date.now() + ms;
  while (Date.now() < konec) {
    if (win.isDestroyed()) return false;
    if (await js<boolean>(win, `!!document.querySelector('#import_type .Item')`)) return true;
    await pauza(500);
  }
  return false;
}

/**
 * Hlídá okno nastavení a jeho odeslání. Odeslání = formulář zmizel (stránka
 * šla dál). Do té doby se nic neoznačuje jako hotové.
 */
async function hlidejNastaveni(win: BrowserWindow, sloupce: string[], ulozit: boolean, ms: number): Promise<{ nastaveno: boolean; odeslano: boolean }> {
  const konec = Date.now() + ms;
  let nastaveno = false;
  while (Date.now() < konec) {
    if (win.isDestroyed()) return { nastaveno, odeslano: false };
    const out = await js<any>(win, settingsScript(sloupce, ulozit));
    if (out && !out.again) {
      nastaveno = true;
      if (ulozit && !out.odeslano) return { nastaveno, odeslano: false };
    }
    if (nastaveno && out === null) return { nastaveno, odeslano: true };
    /*
     * Bez okna nastavení: import vznikl, když stránka opustila průvodce
     * (seznam importů). Dokud je na ní průvodce, nic se nepotvrdilo.
     */
    if (!nastaveno && !win.isDestroyed()) {
      const url = win.webContents.getURL();
      const vPruvodci = /\/guide\//.test(url) || !!(await js<boolean>(win, `!!document.querySelector('#import_type, #frmguideForm-file')`));
      if (url && !vPruvodci && /import/i.test(url)) return { nastaveno, odeslano: true };
    }
    await pauza(1500);
  }
  return { nastaveno, odeslano: false };
}

/**
 * Otevře import objednávek, vloží soubor a (s `auto`) import sám potvrdí.
 * `poPotvrzeni` se zavolá, až je import opravdu odeslaný — i když ho
 * potvrdí člověk (tím se zároveň ověří první import).
 */
export async function importObjednavek(soubor: string, volby: { auto: boolean; sloupce: string[]; poPotvrzeni: () => void }):
  Promise<{ potvrzeno: boolean; poznamka: string }> {
  const win = okno && !okno.isDestroyed() ? okno : new BrowserWindow({
    width: 1200, height: 860, show: false,
    title: 'Import sledovacích čísel do e-shopu',
    webPreferences: { partition: 'persist:upgates', sandbox: true }
  });
  okno = win;
  win.on('closed', () => { okno = null; });
  protectWindow(win);
  keepSignedIn(win, 'upgates');
  const ukaz = () => { if (!win.isDestroyed()) { win.show(); win.focus(); } };
  if (!volby.auto) ukaz();
  await openUrl(win, importUrl());
  const prihlaseni = signIn(win, 'upgates');
  prihlaseni.catch(() => 'bez formuláře' as const);

  const pruvodce = await cekejNaPruvodce(win, 90_000)
    ? await js<{ type: boolean; processing: boolean; repetition: boolean; fileStep: boolean }>(win, GUIDE_SCRIPT)
    : null;
  if (!pruvodce?.fileStep) {
    ukaz();
    const login = signInNote('upgates', await prihlaseni.catch(() => 'bez formuláře' as const));
    return {
      potvrzeno: false,
      poznamka: [login, 'Průvodce importem objednávek se nepodařilo proklikat. V okně vyber Objednávky / Import → Nový, '
        + 'formát CSV, „aktualizovat" a „Jednorázově"; soubor je v ' + soubor + '.'].filter(Boolean).join(' ')
    };
  }

  const vlozeni = await fillFileInput(win, soubor, ['#frmguideForm-file', 'input[type=file]']);
  const prijat = vlozeni.filled
    ? await js<{ name: string; saveShown: boolean }>(win, FILE_TAKEN) ?? { name: '', saveShown: false }
    : { name: '', saveShown: false };
  if (vlozeni.filled && vlozeni.url && /\/setup\/export-import\//.test(vlozeni.url)) {
    void import('./sledovani').then(m => m.ulozNastaveni({ importUrl: vlozeni.url })).catch(() => {});
  }
  if (!prijat.saveShown && !prijat.name) {
    ukaz();
    return { potvrzeno: false, poznamka: vlozeni.filled ? 'Soubor jsem vložil, ale stránka ho nepotvrdila — zkontroluj poslední krok průvodce.' : vlozeni.note };
  }

  if (volby.auto) {
    /* Na pozadí: „Vytvořit import", pak nastavení zpracování a uložit */
    await js(win, `(function () { var b = document.querySelector('#frmguideForm-save'); if (b) b.click(); return !!b; })()`);
    const h = await hlidejNastaveni(win, volby.sloupce, true, 120_000);
    if (h.odeslano) {
      volby.poPotvrzeni();
      setTimeout(() => { if (!win.isDestroyed()) win.close(); }, 4000);
      return { potvrzeno: true, poznamka: 'Import sledovacích čísel je v Upgates založený — e-shop ho zpracuje do pár minut.' };
    }
    ukaz();
    return { potvrzeno: false, poznamka: 'Import jsem připravil, ale nastavení se nepodařilo potvrdit samo — dokonči ho v okně (Uložit).' };
  }

  /* Poprvé (nebo bez potvrzování): člověk klikne, aplikace nastaví a hlídá odeslání */
  void hlidejNastaveni(win, volby.sloupce, false, 20 * 60_000).then(h => { if (h.odeslano) volby.poPotvrzeni(); }).catch(() => {});
  return {
    potvrzeno: false,
    poznamka: 'Soubor je vložený (CSV · aktualizovat · jednorázově). Zkontroluj ho a dej „Vytvořit import"; '
      + 'v dalším okně nechám „Úprava" jen u sledovacího čísla' + (volby.sloupce.includes('status') ? ' a stavu' : '')
      + ' — „Uložit" je na tobě. Po prvním potvrzeném importu to příště udělám sám na pozadí.'
  };
}

export const __test = { GUIDE_SCRIPT, settingsScript };
