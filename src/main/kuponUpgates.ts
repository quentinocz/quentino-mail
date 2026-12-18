/**
 * Slevový kupón založený přímo v administraci Upgates — bez API.
 *
 * Místo zásoby kódů, kterou je potřeba předem vygenerovat v e-shopu a vložit
 * do aplikace, si aplikace při vydání poukazu otevře (skrytě) administraci,
 * založí nový kupón s parametry ze šablony a jeho kód dá na poukaz.
 *
 * ── Jak to probíhá ──────────────────────────────────────────────────────
 *
 *  1. Skryté okno s trvalým sezením `persist:upgates` — stejné jako
 *     u naskladnění, takže kdo je tam přihlášený, je přihlášený i tady.
 *     Uložené heslo se vyplní samo; když chybí nebo neprojde, okno se
 *     ukáže a počká, až se člověk přihlásí.
 *  2. Ze seznamu kupónů se otevře „nový" (tlačítko na stránce, jinak přímá
 *     adresa formuláře).
 *  3. Vyplní se formulář: aktivní, jeden kód, typ (cena / procento /
 *     doprava a platba), hodnota, měna, platnost od–do, minimální hodnota
 *     objednávky, zboží v akci a interní poznámka se značkou.
 *  4. Uloží se a **ověří**: znovu se otevře formulář toho kupónu a musí
 *     v něm být náš kód, naše hodnota i značka z poznámky. Bez toho by se
 *     zákazníkovi mohl poslat kód, který v e-shopu neexistuje.
 *
 * Když cokoli z toho selže, poukaz se nevydá a hláška řekne proč — kód,
 * který v e-shopu nefunguje, je horší než žádný.
 */
import { BrowserWindow } from 'electron';
import crypto from 'crypto';
import { getDb, getSetting } from './db';
import { openUrl } from './formfile';
import { signIn, keepSignedIn } from './portallogin';
import { adminBase } from './ordercard';

const SEZNAM = '/setup/shop/discount-voucher/';
const FORMULAR = '#frm-voucherForm-voucherForm';

export interface ParametryKuponu {
  typ: 'price' | 'percentage' | 'payment_shipment';
  hodnota: number;
  mena: 'CZK' | 'EUR';
  /** ISO datum (yyyy-mm-dd) */
  platnostOd: string;
  /** ISO datum; prázdné = bez konce */
  platnostDo: string;
  /** „Od hodnoty objednávky"; null = bez omezení */
  odHodnoty: number | null;
  vAkci: boolean;
  /** Interní poznámka v administraci */
  poznamka: string;
  /** Vlastní kód; prázdné = nechá se kód, který formulář předvyplnil */
  kod: string;
}

export interface VytvorenyKupon {
  kod: string;
  /** `discount_voucher_id` v administraci — podle něj se kupón dá smazat */
  id: string;
}

/* ---------- skripty do stránky ---------- */

/**
 * Najde na seznamu kupónů tlačítko „nový". Přesná podoba není zaručená,
 * proto se boduje: odkaz do kupónů, slovo „Nový/Přidat", ikona plus.
 * Odkazy na existující kupón a mazání se vylučují.
 */
export function skriptNajdiNovy(): string {
  return `(() => {
    const kandidati = [...document.querySelectorAll('a, button')]
      .filter(x => !x.closest('#ImagePickerDialogTemplate, .Dialog, .modal-iframe'));
    const body = x => {
      const h = x.getAttribute('href') || '';
      const t = ((x.textContent || '') + ' ' + (x.getAttribute('title') || '')).trim();
      let s = 0;
      if (/discount_voucher_id=\\d/.test(h)) return -99;
      if (/do=delete|logout|changeTheme/i.test(h)) return -99;
      if (/discount-voucher/.test(h)) s += 2;
      else if (h && h !== '#' && !h.startsWith('javascript')) return -99;
      if (/discount-voucher\\/(edit|new|add|create)/i.test(h) || /[?&]do=(new|add|create)/i.test(h)) s += 3;
      if (/^\\s*(\\+\\s*)?(nový|nova|přidat|vytvořit)/i.test(t)) s += 2;
      if (x.querySelector('.fa-plus') || /btns?-?add/i.test(x.className || '')) s += 1;
      return s;
    };
    let nej = null, nejBody = 0;
    for (const x of kandidati) {
      const b = body(x);
      if (b > nejBody) { nej = x; nejBody = b; }
    }
    if (!nej || nejBody < 3) return { href: '', klik: false };
    const h = nej.getAttribute('href') || '';
    if (h && h !== '#' && !h.startsWith('javascript')) return { href: new URL(h, location.href).href, klik: false };
    nej.setAttribute('data-quentino-novy', '1');
    return { href: '', klik: true };
  })()`;
}

/** Stav stránky: přihlášení, seznam, formulář kupónu. */
export const SKRIPT_STAV = `(() => ({
  heslo: !!document.querySelector('input[type=password]'),
  cesta: location.pathname + location.search,
  formular: !!document.querySelector('${FORMULAR}'),
  nacteno: document.readyState === 'complete'
}))()`;

/**
 * Vyplní formulář nového kupónu. Vrací `{ id, kod }` nebo `{ chyba }`.
 *
 * Hodnoty se nastavují přes nativní setter a s událostmi `input`/`change`
 * — stránka podle nich přepíná viditelná pole (cena × procento) a měnu.
 */
export function skriptVyplneni(p: ParametryKuponu): string {
  return `(() => {
    const P = ${JSON.stringify(p)};
    const f = document.querySelector('${FORMULAR}');
    if (!f) return { chyba: 'Na stránce není formulář kupónu.' };
    const m = (f.getAttribute('action') || '').match(/discount_voucher_id=(\\d+)/);
    const id = m ? m[1] : '';
    const el = n => f.querySelector('[name="' + n + '"]');
    for (const n of ['voucher_code', 'price', 'note', 'date_to', 'currency_id']) {
      if (!el(n)) return { chyba: 'Formulář kupónu se změnil — chybí pole ' + n + '.' };
    }
    /* Pojistka: přepsat se smí jen čerstvý kupón, nikdy existující */
    const novy = /nov[ýy] kup[óo]n/i.test(document.title) || (!el('price').value && !el('note').value);
    if (!novy) return { chyba: 'Stránka neukazuje nový kupón — nic jsem nepřepsal.' };

    const nastav = (input, v) => {
      if (!input) return;
      const proto = input.tagName === 'TEXTAREA' ? HTMLTextAreaElement.prototype
        : input.tagName === 'SELECT' ? HTMLSelectElement.prototype : HTMLInputElement.prototype;
      Object.getOwnPropertyDescriptor(proto, 'value').set.call(input, String(v));
      input.dispatchEvent(new Event('input', { bubbles: true }));
      input.dispatchEvent(new Event('change', { bubbles: true }));
    };
    const zaskrtni = (input, ano) => {
      if (!input || input.checked === ano) return;
      input.click();
      if (input.checked !== ano) {
        input.checked = ano;
        input.dispatchEvent(new Event('change', { bubbles: true }));
      }
    };

    zaskrtni(el('active_yn'), true);
    if (el('code_count')) nastav(el('code_count'), 'single');
    let kod = (P.kod || el('voucher_code').value || '').trim();
    if (!kod) {
      const abc = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
      kod = Array.from(crypto.getRandomValues(new Uint8Array(10)), b => abc[b % abc.length]).join('');
    }
    nastav(el('voucher_code'), kod);
    zaskrtni(el('global_yn'), false);

    const typ = f.querySelector('input[name="type"][value="' + P.typ + '"]');
    if (!typ) return { chyba: 'Formulář nenabízí typ kupónu ' + P.typ + '.' };
    typ.click();
    if (!typ.checked) { typ.checked = true; typ.dispatchEvent(new Event('change', { bubbles: true })); }

    const mena = el('currency_id');
    if ([...mena.options].some(o => o.value === P.mena)) nastav(mena, P.mena);
    else if (P.typ === 'price') return { chyba: 'Administrace nezná měnu ' + P.mena + '.' };

    if (P.typ === 'price') nastav(el('price'), P.hodnota);
    if (P.typ === 'percentage') {
      if (!el('percentage')) return { chyba: 'Formulář kupónu se změnil — chybí pole percentage.' };
      nastav(el('percentage'), P.hodnota);
    }
    nastav(el('note'), P.poznamka);
    if (el('date_from')) nastav(el('date_from'), P.platnostOd);
    nastav(el('date_to'), P.platnostDo);
    if (el('used_from')) nastav(el('used_from'), P.odHodnoty == null ? '' : P.odHodnoty);
    zaskrtni(el('for_products_in_action_yn'), !!P.vAkci);
    return { id, kod };
  })()`;
}

/**
 * Odeslání formuláře. `alert` se přesměruje do proměnné — v neviditelném
 * okně by nativní dialog zastavil stránku a nikdo by ho nezavřel.
 */
export const SKRIPT_ULOZ = `(() => {
  window.__qmChyba = '';
  window.alert = m => { window.__qmChyba += String(m) + ' '; };
  window.__qmPred = 1;
  const f = document.querySelector('${FORMULAR}');
  if (!f) return '';
  for (const n of ['fast_buttons__save_and_new', 'fast_buttons__save_and_back']) {
    const h = f.querySelector('[name="' + n + '"]');
    if (h) h.value = '0';
  }
  const b = document.querySelector('#frmvoucherForm-voucherForm-save') || f.querySelector('[type=submit][name=save]');
  if (b) { b.click(); return 'klik'; }
  if (f.requestSubmit) { f.requestSubmit(); return 'submit'; }
  return '';
})()`;

/** Chybové hlášky, které stránka po neúspěšném uložení ukáže. */
export const SKRIPT_CHYBY = `(() => {
  const t = [...document.querySelectorAll('.alert-danger, .flash-error, .flash.error, ul.error li, .form-error, .invalid-feedback, .has-error .help-block, .error-message')]
    .filter(x => x.offsetParent !== null || getComputedStyle(x).position === 'fixed')
    .map(x => (x.textContent || '').trim()).filter(Boolean);
  return [window.__qmChyba || '', ...t].join(' ').replace(/\\s+/g, ' ').trim().slice(0, 300);
})()`;

/** Co je v uloženém kupónu — pro ověření, že se opravdu uložil. */
export const SKRIPT_KONTROLA = `(() => {
  const f = document.querySelector('${FORMULAR}');
  if (!f) return null;
  const v = n => { const e = f.querySelector('[name="' + n + '"]'); return e ? String(e.value || '') : ''; };
  const typ = f.querySelector('input[name="type"]:checked');
  const aktivni = f.querySelector('[name="active_yn"]');
  return {
    kod: v('voucher_code'), cena: v('price'), procento: v('percentage'), poznamka: v('note'),
    mena: v('currency_id'), platnostDo: v('date_to'), typ: typ ? typ.value : '',
    aktivni: aktivni ? !!aktivni.checked : true
  };
})()`;

/** Souhlasí uložený kupón s tím, co se zakládalo? Vrací popis rozdílu, nebo ''. */
export function rozdilKuponu(p: ParametryKuponu, znacka: string, k: any): string {
  if (!k) return 'formulář kupónu se nenačetl';
  const cislo = (s: string) => Number(String(s).replace(',', '.'));
  if (!String(k.poznamka ?? '').includes(znacka)) return 'kupón se neuložil';
  if (p.kod && k.kod !== p.kod) return `kód je ${k.kod}, ne ${p.kod}`;
  if (k.typ && k.typ !== p.typ) return `typ je ${k.typ}`;
  if (p.typ === 'price' && Math.abs(cislo(k.cena) - p.hodnota) > 0.001) return `hodnota je ${k.cena}`;
  if (p.typ === 'percentage' && Math.abs(cislo(k.procento) - p.hodnota) > 0.001) return `procento je ${k.procento}`;
  if (p.typ === 'price' && k.mena && k.mena !== p.mena) return `měna je ${k.mena}`;
  if (p.platnostDo && k.platnostDo && k.platnostDo !== p.platnostDo) return `platnost do ${k.platnostDo}`;
  if (k.aktivni === false) return 'kupón není aktivní';
  if (!k.kod) return 'kupón nemá kód';
  return '';
}

/* ---------- okno ---------- */

async function runIn(win: BrowserWindow, code: string, timeoutMs = 10_000): Promise<any> {
  if (win.isDestroyed()) return null;
  let timer: NodeJS.Timeout | undefined;
  try {
    return await Promise.race([
      win.webContents.executeJavaScript(code, true).catch(() => null),
      new Promise<null>(resolve => { timer = setTimeout(() => resolve(null), timeoutMs); })
    ]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

const pauza = (ms: number) => new Promise(resolve => setTimeout(resolve, ms));

function zakladAdmin(): string {
  const base = (getSetting('upgatesUrl', '') || adminBase() || '').replace(/\/+$/, '');
  if (!base) throw new Error('Není známá adresa administrace Upgates (Nastavení → Upgates).');
  return base;
}

function noveOkno(titulek = 'Slevový kupón v Upgates'): BrowserWindow {
  const win = new BrowserWindow({
    show: false,
    width: 1200,
    height: 900,
    title: titulek,
    webPreferences: { partition: 'persist:upgates', sandbox: true }
  });
  // Rozepsaný formulář umí odchod zablokovat dotazem — tady se odchází vždycky
  win.webContents.on('will-prevent-unload', e => e.preventDefault());
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  return win;
}

/**
 * Dostane okno na seznam kupónů. Když je potřeba přihlásit se ručně, okno
 * se ukáže a čeká se (nejvýš pět minut).
 */
async function naSeznam(win: BrowserWindow, base: string, SEZNAM = '/setup/shop/discount-voucher/'): Promise<void> {
  await openUrl(win, base + SEZNAM);
  await signIn(win, 'upgates');
  const konec = Date.now() + 5 * 60_000;
  let znovu = 0;
  while (Date.now() < konec) {
    if (win.isDestroyed()) throw new Error('Okno administrace se zavřelo — kupón se nezaložil.');
    const s = await runIn(win, SKRIPT_STAV, 6_000);
    if (s && !s.heslo && String(s.cesta).startsWith(SEZNAM) && s.nacteno) return;
    if (s?.heslo) {
      if (!win.isVisible()) {
        win.setTitle('Přihlas se do Upgates — pak se kupón založí sám');
        win.show();
        win.focus();
      }
    } else if (s && s.nacteno && !win.webContents.isLoading() && !String(s.cesta).startsWith(SEZNAM)) {
      // Po přihlášení administrace skočí na nástěnku — zpátky na kupóny
      if (++znovu > 4) throw new Error(`Administrace neotevřela seznam kupónů (skončila na ${s.cesta}).`);
      await openUrl(win, base + SEZNAM);
    }
    await pauza(800);
  }
  throw new Error('Nepodařilo se přihlásit do administrace Upgates.');
}

async function cekejNaFormular(win: BrowserWindow, ms = 20_000): Promise<boolean> {
  const konec = Date.now() + ms;
  while (Date.now() < konec) {
    if (win.isDestroyed()) return false;
    const s = await runIn(win, SKRIPT_STAV, 5_000);
    if (s?.formular && s.nacteno) return true;
    await pauza(500);
  }
  return false;
}

async function otevriNovy(win: BrowserWindow, base: string): Promise<void> {
  const novy = await runIn(win, skriptNajdiNovy(), 6_000);
  if (novy?.href) await openUrl(win, novy.href);
  else if (novy?.klik) await runIn(win, "document.querySelector('[data-quentino-novy]')?.click(); 1", 5_000);
  if (await cekejNaFormular(win, novy?.href || novy?.klik ? 20_000 : 1_000)) return;
  // Tlačítko se nenašlo nebo nevedlo na formulář — přímá adresa nového kupónu
  await openUrl(win, base + SEZNAM + 'edit/');
  if (await cekejNaFormular(win)) return;
  throw new Error('V administraci se nepodařilo otevřít formulář nového kupónu.');
}

/** Odešle formulář a počká na novou stránku. Vrací chybu, nebo ''. */
async function uloz(win: BrowserWindow): Promise<string> {
  const jak = await runIn(win, SKRIPT_ULOZ, 6_000);
  if (!jak) return 'tlačítko Uložit se nenašlo';
  const konec = Date.now() + 30_000;
  while (Date.now() < konec) {
    await pauza(600);
    if (win.isDestroyed()) return 'okno se zavřelo';
    const stejna = await runIn(win, 'window.__qmPred === 1', 4_000);
    if (stejna === true) {
      // Pořád ta samá stránka: buď se ještě odesílá, nebo validace odeslání zastavila
      if (!win.webContents.isLoading() && Date.now() > konec - 22_000) {
        const chyba = await runIn(win, SKRIPT_CHYBY, 4_000);
        if (chyba) return chyba;
      }
      continue;
    }
    const s = await runIn(win, SKRIPT_STAV, 5_000);
    if (s?.nacteno) {
      const chyba = s.formular ? await runIn(win, SKRIPT_CHYBY, 4_000) : '';
      return chyba || '';
    }
  }
  return 'uložení nedoběhlo';
}

/* ---------- veřejné funkce ---------- */

let fronta: Promise<unknown> = Promise.resolve();
/** Kupóny se zakládají jeden po druhém — jedno okno, jedno sezení. */
function poRade<T>(prace: () => Promise<T>): Promise<T> {
  const dalsi = fronta.then(prace, prace);
  fronta = dalsi.catch(() => undefined);
  return dalsi;
}

/** Interní značka do poznámky — podle ní se pozná, že se uložil právě tenhle kupón. */
export function novaZnacka(): string {
  return `#qa${crypto.randomBytes(4).toString('hex')}`;
}

/** Kód s vlastní předponou: předpona + 8 snadno čitelných znaků. */
export function kodSPredponou(predpona: string): string {
  if (!predpona) return '';
  const abc = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  return predpona + Array.from(crypto.randomBytes(8), b => abc[b % abc.length]).join('');
}

/**
 * Založí kupón v administraci Upgates a vrátí jeho kód. Hází, když se
 * kupón nepodařilo založit nebo ověřit.
 */
export function vytvorKupon(p: ParametryKuponu, znacka: string): Promise<VytvorenyKupon> {
  return poRade(async () => {
    const base = zakladAdmin();
    const win = noveOkno();
    keepSignedIn(win, 'upgates');
    let id = '';
    try {
      await naSeznam(win, base);
      await otevriNovy(win, base);
      const v = await runIn(win, skriptVyplneni(p), 8_000);
      if (!v || v.chyba) throw new Error(v?.chyba || 'Formulář kupónu se nepodařilo vyplnit.');
      id = String(v.id || '');
      const kod = String(v.kod);
      const chyba = await uloz(win);
      if (chyba) throw new Error(`Upgates kupón neuložil: ${chyba}`);

      // Ověření na čerstvě načteném formuláři uloženého kupónu
      if (!id) {
        const s = await runIn(win, SKRIPT_STAV, 5_000);
        id = String(s?.cesta ?? '').match(/discount_voucher_id=(\d+)/)?.[1] ?? '';
      }
      if (!id) throw new Error('Kupón se uložil, ale nepoznal jsem jeho číslo — zkontroluj ho v administraci.');
      await openUrl(win, `${base}${SEZNAM}edit/?discount_voucher_id=${id}`);
      await cekejNaFormular(win, 15_000);
      const k = await runIn(win, SKRIPT_KONTROLA, 6_000);
      const rozdil = rozdilKuponu({ ...p, kod }, znacka, k);
      if (rozdil) throw new Error(`Kupón v Upgates nesedí (${rozdil}) — poukaz jsem nevydal.`);
      zapisKupon(kod, id);
      return { kod, id };
    } catch (e) {
      // Rozdělaný kupón s naší značkou se uklidí, ať v e-shopu nevisí
      if (id) { try { await smazVOkne(win, base, id); } catch { /* nevadí */ } }
      throw e;
    } finally {
      if (!win.isDestroyed()) win.destroy();
    }
  });
}

async function smazVOkne(win: BrowserWindow, base: string, id: string): Promise<void> {
  await openUrl(win, `${base}${SEZNAM}?discount_voucher_id=${encodeURIComponent(id)}&do=deleteVoucher`);
}

/** Smaže kupón — když se e-mail s poukazem nakonec neodeslal. */
export function smazKupon(kod: string): Promise<boolean> {
  const id = idKuponu(kod);
  if (!id) return Promise.resolve(false);
  return poRade(async () => {
    const base = zakladAdmin();
    const win = noveOkno();
    keepSignedIn(win, 'upgates');
    try {
      await naSeznam(win, base);
      await smazVOkne(win, base, id);
      getDb().prepare('DELETE FROM upgates_kupony WHERE code = ?').run(kod);
      return true;
    } finally {
      if (!win.isDestroyed()) win.destroy();
    }
  });
}

/* ---------- místní evidence: kód → číslo kupónu v administraci ---------- */

function tabulka(): void {
  getDb().exec(`CREATE TABLE IF NOT EXISTS upgates_kupony (
    code TEXT PRIMARY KEY,
    upgates_id TEXT NOT NULL,
    created_at TEXT NOT NULL DEFAULT (datetime('now'))
  )`);
}

function zapisKupon(kod: string, id: string): void {
  tabulka();
  getDb().prepare('INSERT OR REPLACE INTO upgates_kupony (code, upgates_id) VALUES (?, ?)').run(kod, id);
}

export function idKuponu(kod: string): string {
  tabulka();
  return ((getDb().prepare('SELECT upgates_id FROM upgates_kupony WHERE code = ?').get(kod) as any)?.upgates_id) ?? '';
}

/**
 * HTML stránky z administrace — skryté okno se stejným přihlášením jako
 * u kupónů (uložené heslo, jinak se okno ukáže a počká). Používá se tam,
 * kde Upgates data veřejně nevydává (seznam doprav pro odznaky v košíku).
 */
export function stranka(cesta: string, titulek: string): Promise<string> {
  return poRade(async () => {
    const base = zakladAdmin();
    const win = noveOkno(titulek);
    keepSignedIn(win, 'upgates');
    try {
      await naSeznam(win, base, cesta);
      // Tabulky v administraci se dokreslují chvilku po načtení
      await pauza(800);
      const html = await runIn(win, 'document.documentElement.outerHTML', 10_000);
      if (typeof html !== 'string' || !html) throw new Error('Stránka administrace se nenačetla.');
      return html;
    } finally {
      if (!win.isDestroyed()) win.destroy();
    }
  });
}
