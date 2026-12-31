import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import { execFile, spawn } from 'child_process';
import { app, BrowserWindow, nativeImage, Notification, shell } from 'electron';
import { getDb, getSetting, setSetting } from '../db';
import { getSyncConfig } from '../appsync';
import { uploadProductImages, productIdOf } from '../mediashop';
import type {
  FotkaRole, FotkaSoubor, FotkyProdukt, FotkyPrehled, FotkyDetail, FotkyStav, FotkyNastaveni, FotkyZaloha
} from '../../shared/types';

/**
 * Fotky produktů — knihovna po kódech.
 *
 * Patrik (19. 12.): „reálně nikdy nepůjde fotka přímo k produktu, nejprve
 * ji vždy upravujeme ve Photoshopu". Fotka tak projde čtyřmi místy
 * a každé má u produktu vlastní složku:
 *
 *   foceni/    originály z focení (RAW i JPEG) — focení je sem ukládá samo,
 *   upravene/  export z Photoshopu (JPEG, PNG),
 *   web/       WebP pro e-shop, jméno podle názvu produktu (SEO),
 *   eshop/     záloha toho, co je na e-shopu, v plné kvalitě.
 *
 * Zdroj pravdy jsou **soubory**, ne databáze. Knihovna leží na iCloudu
 * (Patrikovo přání) a stejný stav musí vidět i druhý počítač; co aplikace
 * k fotkám ví navíc (pořadí, titulní, kdy se co nahrálo), je v malém
 * souboru `.fotky.json` přímo ve složce produktu a cestuje s ní.
 *
 * Funguje i pro produkty, které ještě na e-shopu nejsou: složka se jmenuje
 * podle kódu a nahrání počká, až se kód objeví ve feedu.
 */

export const ROLE: FotkaRole[] = ['foceni', 'upravene', 'web', 'eshop'];
const OBRAZEK = /\.(jpe?g|png|webp|tiff?|heic|psd|gif|cr2|cr3|nef|arw|dng|raf|orf|rw2|pef)$/i;
const RAW = /\.(cr2|cr3|nef|arw|dng|raf|orf|rw2|pef)$/i;
/** Co Chromium umí otevřít a převést do WebP */
const PREVODITELNE = /\.(jpe?g|png|webp|gif)$/i;

function emit(channel: string, payload: unknown) {
  for (const w of BrowserWindow.getAllWindows()) w.webContents.send(channel, payload);
}

/* ---------- kořen knihovny ---------- */

/**
 * Kořen knihovny.
 *
 * Výchozí je podsložka sdílené složky aplikace (synchronizace mezi
 * zařízeními — typicky iCloud), aby knihovnu viděly oba počítače bez
 * dalšího nastavování. Bez sdílené složky Obrázky uživatele.
 */
export function koren(): string {
  const vlastni = (getSetting('fotkyKoren', '') ?? '').trim();
  if (vlastni) return vlastni;
  const sdilena = getSyncConfig().folder;
  if (sdilena) return path.join(sdilena, 'Fotky produktů');
  return path.join(app.getPath('pictures'), 'Quentino fotky produktů');
}

export function nastaveni(): FotkyNastaveni {
  return {
    koren: koren(),
    vlastni: !!(getSetting('fotkyKoren', '') ?? '').trim(),
    sdilena: getSyncConfig().folder ?? '',
    photoshop: photoshopCesta()
  };
}

export function ulozNastaveni(patch: Partial<{ koren: string; photoshop: string }>): FotkyNastaveni {
  if (patch.koren !== undefined) setSetting('fotkyKoren', String(patch.koren ?? '').trim());
  if (patch.photoshop !== undefined) setSetting('fotkyPhotoshop', String(patch.photoshop ?? '').trim());
  hlidac?.close();
  hlidac = null;
  return nastaveni();
}

/** Kód do jména složky — tak, jak ho zná katalog, jen bez znaků, které disk nesnese. */
export function slozkaKodu(kod: string): string {
  return String(kod ?? '').trim().replace(/[\\/:*?"<>|]+/g, '_');
}

export function slozka(kod: string, role?: FotkaRole, vytvorit = false): string {
  const dir = role ? path.join(koren(), slozkaKodu(kod), role) : path.join(koren(), slozkaKodu(kod));
  if (vytvorit) fs.mkdirSync(dir, { recursive: true });
  return dir;
}

/* ---------- metadata ve složce produktu ---------- */

interface Meta {
  /** Pořadí fotek pro web (jména souborů ve `web/`) */
  poradi: string[];
  hlavni: string;
  /** U fotky pro web: z které upravené vznikla a kdy se nahrála */
  web: Record<string, { zdroj: string; nahrano?: string }>;
}

function cteniMeta(kod: string): Meta {
  try {
    const raw = JSON.parse(fs.readFileSync(path.join(slozka(kod), '.fotky.json'), 'utf8'));
    return { poradi: raw.poradi ?? [], hlavni: raw.hlavni ?? '', web: raw.web ?? {} };
  } catch {
    return { poradi: [], hlavni: '', web: {} };
  }
}

function zapisMeta(kod: string, meta: Meta): void {
  fs.mkdirSync(slozka(kod), { recursive: true });
  fs.writeFileSync(path.join(slozka(kod), '.fotky.json'), JSON.stringify(meta, null, 2));
}

/* ---------- čtení složek ---------- */

function soubory(dir: string): { nazev: string; soubor: string; velikost: number; zmeneno: number }[] {
  let jmena: string[] = [];
  try { jmena = fs.readdirSync(dir); } catch { return []; }
  const out: { nazev: string; soubor: string; velikost: number; zmeneno: number }[] = [];
  for (const nazev of jmena) {
    if (nazev.startsWith('.') || !OBRAZEK.test(nazev)) continue;
    const soubor = path.join(dir, nazev);
    try {
      const st = fs.statSync(soubor);
      if (st.isFile()) out.push({ nazev, soubor, velikost: st.size, zmeneno: st.mtimeMs });
    } catch { /* mezitím smazáno */ }
  }
  return out.sort((a, b) => a.nazev.localeCompare(b.nazev, 'cs', { numeric: true }));
}

/** Základ jména bez přípony — k párování originálu s úpravou. */
function zaklad(nazev: string): string {
  return nazev.replace(/\.[^.]+$/, '').toLowerCase();
}

export function detail(kod: string): FotkyDetail {
  const meta = cteniMeta(kod);
  const role = {} as Record<FotkaRole, FotkaSoubor[]>;
  for (const r of ROLE) {
    role[r] = soubory(slozka(kod, r)).map(one => ({
      ...one,
      zmeneno: new Date(one.zmeneno).toISOString(),
      role: r,
      raw: RAW.test(one.nazev),
      prevoditelne: PREVODITELNE.test(one.nazev),
      hlavni: r === 'web' && meta.hlavni === one.nazev,
      nahrano: r === 'web' ? (meta.web[one.nazev]?.nahrano ?? '') : '',
      zdroj: r === 'web' ? (meta.web[one.nazev]?.zdroj ?? '') : ''
    }));
  }
  /* Web podle uloženého pořadí, co v něm není, na konec */
  const poradi = meta.poradi;
  role.web.sort((a, b) => {
    const ia = poradi.indexOf(a.nazev); const ib = poradi.indexOf(b.nazev);
    return (ia < 0 ? 1e6 : ia) - (ib < 0 ? 1e6 : ib) || a.nazev.localeCompare(b.nazev, 'cs', { numeric: true });
  });
  /* Upravená fotka, ze které ještě není WebP, nebo je od převodu změněná */
  const webZdroje = new Map(role.web.map(w => [w.zdroj, w]));
  for (const u of role.upravene) {
    const w = webZdroje.get(u.nazev);
    u.kWebu = u.prevoditelne && (!w || new Date(w.zmeneno).getTime() + 1000 < new Date(u.zmeneno).getTime());
  }
  /* Originál bez úpravy (stejný základ jména v upravených) */
  const upraveneZaklady = new Set(role.upravene.map(u => zaklad(u.nazev)));
  for (const f of role.foceni) f.kUprave = !upraveneZaklady.has(zaklad(f.nazev));
  const produkt = produktInfo(kod);
  return { ...produkt, kod, slozka: slozka(kod), fotky: role, eshopFotky: obrazkyZFeedu(kod) };
}

/* ---------- produkty ---------- */

function obrazkyZFeedu(kod: string): string[] {
  const row = getDb().prepare('SELECT images, image FROM products WHERE code = ?').get(kod) as any;
  if (!row) return [];
  const all = String(row.images ?? '').split('\n').filter(Boolean);
  return all.length ? all : row.image ? [String(row.image)] : [];
}

/** Rozpracované nové produkty (ještě nejsou ve feedu) — kód → název */
function rozpracovane(): Map<string, string> {
  const out = new Map<string, string>();
  try {
    const rows = getDb().prepare("SELECT code, data FROM ptrans_drafts WHERE code != ''").all() as any[];
    for (const r of rows) {
      let nazev = '';
      try { nazev = JSON.parse(r.data || '{}')?.langs?.cz?.title ?? ''; } catch { /* bez názvu */ }
      out.set(String(r.code).trim(), nazev);
    }
  } catch { /* tabulka překladů ještě není */ }
  return out;
}

function produktInfo(kod: string): { nazev: string; nahled: string; naEshopu: boolean; rozpracovany: boolean } {
  const row = getDb().prepare('SELECT title_cz, image FROM products WHERE code = ?').get(kod) as any;
  const draft = rozpracovane().get(kod);
  return {
    nazev: row?.title_cz || draft || '',
    nahled: row?.image || '',
    naEshopu: !!row && !!productIdOf(kod),
    rozpracovany: draft !== undefined
  };
}

function stavZ(d: { pocty: Record<FotkaRole, number>; kUprave: number; kWebu: number; kNahrani: number; naEshopu: boolean; eshopFeed: number }): FotkyStav {
  const mistni = d.pocty.foceni + d.pocty.upravene + d.pocty.web;
  if (!mistni) return d.eshopFeed ? 'jen-eshop' : 'bez-fotek';
  if (d.kNahrani) return d.naEshopu ? 'k-nahrani' : 'ceka-na-produkt';
  if (d.kWebu) return 'k-webu';
  if (d.kUprave && !d.pocty.web) return 'k-uprave';
  return 'hotovo';
}

/**
 * Přehled pro seznam vlevo.
 *
 * Projdou se jen složky, které v knihovně jsou (to je to rychlé), a k nim
 * katalog a rozpracované produkty — u nich jen to, co je v databázi.
 */
export function prehled(q: { hledat?: string; filtr?: string } = {}): FotkyPrehled {
  spustHlidani();
  const root = koren();
  let slozky: string[] = [];
  try { slozky = fs.readdirSync(root).filter(n => !n.startsWith('.') && fs.statSync(path.join(root, n)).isDirectory()); } catch { /* knihovna ještě není */ }

  const katalog = getDb().prepare('SELECT code, title_cz, image, images, product_id FROM products').all() as any[];
  const podleKodu = new Map(katalog.map(r => [String(r.code), r]));
  const drafty = rozpracovane();
  const kody = new Set<string>([...slozky, ...drafty.keys()]);
  const filtr = q.filtr || 'prace';
  /* Katalog celý jen u filtrů, které ho potřebují — jinak by seznam měl 1 200 řádků „bez fotek" */
  if (filtr === 'vse' || filtr === 'bez-fotek' || filtr === 'jen-eshop' || q.hledat) for (const r of katalog) kody.add(String(r.code));

  const polozky: FotkyProdukt[] = [];
  for (const kod of kody) {
    const r = podleKodu.get(kod);
    const meta = slozky.includes(kod) ? cteniMeta(kod) : null;
    const pocty = { foceni: 0, upravene: 0, web: 0, eshop: 0 } as Record<FotkaRole, number>;
    let kUprave = 0; let kWebu = 0; let kNahrani = 0; let zmeneno = 0; let nahledMistni = '';
    if (meta) {
      const s = {} as Record<FotkaRole, ReturnType<typeof soubory>>;
      for (const role of ROLE) { s[role] = soubory(slozka(kod, role)); pocty[role] = s[role].length; }
      const zaklady = new Set(s.upravene.map(u => zaklad(u.nazev)));
      kUprave = s.foceni.filter(f => !zaklady.has(zaklad(f.nazev))).length;
      const webPodleZdroje = new Map(s.web.map(w => [meta.web[w.nazev]?.zdroj ?? '', w]));
      kWebu = s.upravene.filter(u => PREVODITELNE.test(u.nazev) && (!webPodleZdroje.get(u.nazev) || webPodleZdroje.get(u.nazev)!.zmeneno + 1000 < u.zmeneno)).length;
      kNahrani = s.web.filter(w => !meta.web[w.nazev]?.nahrano).length;
      for (const role of ROLE) for (const one of s[role]) zmeneno = Math.max(zmeneno, one.zmeneno);
      const nahled = s.web[0] ?? s.upravene[0] ?? s.foceni.find(f => !RAW.test(f.nazev)) ?? s.eshop[0];
      nahledMistni = nahled?.soubor ?? '';
    }
    const feed = r ? (String(r.images ?? '').split('\n').filter(Boolean).length || (r.image ? 1 : 0)) : 0;
    const naEshopu = !!r && !!r.product_id;
    const stav = stavZ({ pocty, kUprave, kWebu, kNahrani, naEshopu, eshopFeed: feed });
    polozky.push({
      kod,
      nazev: r?.title_cz || drafty.get(kod) || '',
      nahled: r?.image || '',
      nahledMistni,
      naEshopu,
      rozpracovany: drafty.has(kod),
      pocty,
      eshopFeed: feed,
      kUprave, kWebu, kNahrani,
      stav,
      zmeneno: zmeneno ? new Date(zmeneno).toISOString() : ''
    });
  }

  const hledat = (q.hledat ?? '').trim().toLowerCase();
  const pasuje = (p: FotkyProdukt) => !hledat || p.kod.toLowerCase().includes(hledat) || p.nazev.toLowerCase().includes(hledat);
  const prace: FotkyStav[] = ['k-uprave', 'k-webu', 'k-nahrani', 'ceka-na-produkt'];
  const vybrane = polozky.filter(p => pasuje(p) && (
    filtr === 'vse' ? true
      : filtr === 'prace' ? prace.includes(p.stav)
        : filtr === 'knihovna' ? (p.pocty.foceni + p.pocty.upravene + p.pocty.web + p.pocty.eshop) > 0
          : p.stav === filtr));
  /* Práce nahoru (podle toho, co se naposledy hýbalo), pak podle kódu */
  vybrane.sort((a, b) => (b.zmeneno || '').localeCompare(a.zmeneno || '') || a.kod.localeCompare(b.kod, 'cs', { numeric: true }));

  const souhrn = {} as Record<string, number>;
  for (const p of polozky) souhrn[p.stav] = (souhrn[p.stav] ?? 0) + 1;
  souhrn.prace = polozky.filter(p => prace.includes(p.stav)).length;
  return { koren: root, polozky: vybrane.slice(0, 400), celkem: vybrane.length, souhrn };
}

/* ---------- náhledy ---------- */

const nahledy = new Map<string, string>();

/**
 * Náhled souboru jako data URL.
 *
 * Fotky z foťáku mají desítky megabajtů a RAW okno vůbec neotevře. Náhled
 * dělá systém (na Macu Quick Look umí RAW i PSD) a ukládá se na disk, ať se
 * u dvaceti produktů nepočítá pokaždé znovu.
 */
export async function nahled(soubor: string, sirka = 320): Promise<string> {
  let st: fs.Stats;
  try { st = fs.statSync(soubor); } catch { return ''; }
  const klic = crypto.createHash('sha1').update(`${soubor}|${st.mtimeMs}|${st.size}|${sirka}`).digest('hex');
  const v = nahledy.get(klic);
  if (v) return v;
  const dir = path.join(app.getPath('userData'), 'fotky-nahledy');
  const cache = path.join(dir, `${klic}.jpg`);
  try {
    if (fs.existsSync(cache)) {
      const url = `data:image/jpeg;base64,${fs.readFileSync(cache).toString('base64')}`;
      nahledy.set(klic, url);
      return url;
    }
  } catch { /* spočítá se znovu */ }
  let img: Electron.NativeImage | null = null;
  try {
    if (process.platform === 'darwin' || process.platform === 'win32') {
      img = await nativeImage.createThumbnailFromPath(soubor, { width: sirka, height: sirka });
    }
  } catch { img = null; }
  if (!img || img.isEmpty()) {
    try { img = nativeImage.createFromPath(soubor); } catch { img = null; }
    if (img && !img.isEmpty()) img = img.resize({ width: Math.min(sirka, img.getSize().width) });
  }
  if (!img || img.isEmpty()) return '';
  const jpg = img.toJPEG(82);
  try { fs.mkdirSync(dir, { recursive: true }); fs.writeFileSync(cache, jpg); } catch { /* jen bez mezipaměti */ }
  const url = `data:image/jpeg;base64,${jpg.toString('base64')}`;
  nahledy.set(klic, url);
  if (nahledy.size > 600) nahledy.delete(nahledy.keys().next().value!);
  return url;
}

/** Celý soubor (pro převod do WebP a velký náhled) — jen z knihovny. */
export function precti(soubor: string): Uint8Array {
  hlidejCestu(soubor);
  return new Uint8Array(fs.readFileSync(soubor));
}

function hlidejCestu(soubor: string): void {
  const rel = path.relative(koren(), path.resolve(soubor));
  if (rel.startsWith('..') || path.isAbsolute(rel)) throw new Error('Soubor není v knihovně fotek.');
}

/* ---------- Photoshop ---------- */

let photoshopNalezeny: string | null = null;

/**
 * Cesta k Photoshopu.
 *
 * Nastavená ručně má přednost. Jinak se na Macu hledá podle identifikátoru
 * aplikace (Spotlight najde i „Adobe Photoshop 2026" v podsložce), na
 * Windows v obvyklých složkách. Výsledek se pamatuje do restartu.
 */
export function photoshopCesta(): string {
  const rucne = (getSetting('fotkyPhotoshop', '') ?? '').trim();
  if (rucne) return rucne;
  return photoshopNalezeny ?? '';
}

export async function najdiPhotoshop(): Promise<string> {
  if (photoshopCesta()) return photoshopCesta();
  if (process.platform === 'darwin') {
    const out = await new Promise<string>(resolve => execFile('mdfind', ["kMDItemCFBundleIdentifier == 'com.adobe.Photoshop'"], (e, so) => resolve(e ? '' : String(so))));
    const appky = out.split('\n').map(s => s.trim()).filter(s => s.endsWith('.app')).sort();
    photoshopNalezeny = appky.pop() ?? '';
  } else if (process.platform === 'win32') {
    const zaklad = 'C:\\Program Files\\Adobe';
    try {
      const dir = fs.readdirSync(zaklad).filter(n => /photoshop/i.test(n)).sort().pop();
      const exe = dir ? path.join(zaklad, dir, 'Photoshop.exe') : '';
      photoshopNalezeny = exe && fs.existsSync(exe) ? exe : '';
    } catch { photoshopNalezeny = ''; }
  } else photoshopNalezeny = '';
  return photoshopNalezeny ?? '';
}

/**
 * Otevře fotky ve Photoshopu.
 *
 * JPEG nebo PNG z focení se nejdřív zkopíruje do `upravene/` a otevře se
 * kopie — originál zůstane netknutý a úprava je hned tam, kde ji knihovna
 * hledá; v Photoshopu pak stačí Cmd+S. RAW se otevře rovnou (Camera Raw);
 * export z něj patří do `upravene/` (cestu nabídne tlačítko „Složka").
 */
export async function upravit(kod: string, nazvy: { role: FotkaRole; nazev: string }[]): Promise<{ otevreno: number; poznamka: string }> {
  const cesty: string[] = [];
  for (const one of nazvy) {
    const zdroj = path.join(slozka(kod, one.role), one.nazev);
    if (!fs.existsSync(zdroj)) continue;
    if (one.role === 'foceni' && !RAW.test(one.nazev)) {
      const cil = path.join(slozka(kod, 'upravene', true), one.nazev);
      if (!fs.existsSync(cil)) fs.copyFileSync(zdroj, cil);
      cesty.push(cil);
    } else cesty.push(zdroj);
  }
  if (!cesty.length) return { otevreno: 0, poznamka: 'Žádná z vybraných fotek nebyla k nalezení.' };
  fs.mkdirSync(slozka(kod, 'upravene'), { recursive: true });
  const ps = await najdiPhotoshop();
  if (ps && process.platform === 'darwin') {
    await new Promise<void>((resolve, reject) => execFile('open', ['-a', ps, ...cesty], e => (e ? reject(e) : resolve())));
  } else if (ps && process.platform === 'win32') {
    spawn(ps, cesty, { detached: true, stdio: 'ignore' }).unref();
  } else {
    for (const one of cesty) await shell.openPath(one);
  }
  const rawu = nazvy.filter(n => RAW.test(n.nazev)).length;
  return {
    otevreno: cesty.length,
    poznamka: [
      ps ? `Otevřeno v ${path.basename(ps).replace(/\.app$/, '')}.` : 'Photoshop jsem nenašel, otevřelo se ve výchozí aplikaci — cestu nastavíš v Nastavení.',
      rawu ? 'Úpravu z RAW exportuj jako JPEG nebo PNG do složky „upravene" produktu.' : 'Ulož (Cmd+S) — úprava se tu objeví sama.'
    ].join(' ')
  };
}

/* ---------- web ---------- */

function bezDiakritiky(text: string): string {
  return String(text ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '')
    .toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '');
}

/**
 * Jméno fotky pro e-shop — s názvem produktu kvůli vyhledávání obrázků
 * (Patrik, 19. 12.): `bordo-pansky-motylek-s-puntiky-pmkv92-01.webp`.
 */
export function jmenoProWeb(nazev: string, kod: string, cislo: number): string {
  const slova = bezDiakritiky(nazev).split('-').filter(Boolean);
  let zaklad = '';
  for (const s of slova) { if ((zaklad + '-' + s).length > 60) break; zaklad = zaklad ? `${zaklad}-${s}` : s; }
  const k = bezDiakritiky(kod);
  return `${zaklad ? `${zaklad}-` : ''}${k}-${String(cislo).padStart(2, '0')}.webp`;
}

/**
 * Uloží WebP vzniklé v okně (převod dělá Chromium) do `web/`.
 *
 * Ze stejné upravené fotky se přepíše tentýž soubor — druhý převod tak
 * nevyrobí druhou fotku na e-shop. Změněná fotka ztratí příznak „nahráno".
 */
export function zapisWeb(kod: string, zdroj: string, bytes: Uint8Array): FotkyDetail {
  const meta = cteniMeta(kod);
  const dir = slozka(kod, 'web', true);
  let nazev = Object.entries(meta.web).find(([n, v]) => v.zdroj === zdroj && fs.existsSync(path.join(dir, n)))?.[0];
  if (!nazev) {
    const info = produktInfo(kod);
    const pouzite = new Set(soubory(dir).map(s => s.nazev));
    let n = 1;
    do { nazev = jmenoProWeb(info.nazev || kod, kod, n++); } while (pouzite.has(nazev));
    meta.poradi.push(nazev);
  }
  fs.writeFileSync(path.join(dir, nazev), bytes);
  meta.web[nazev] = { zdroj };
  if (!meta.hlavni) meta.hlavni = nazev;
  zapisMeta(kod, meta);
  emit('fotky:zmena', { kody: [kod] });
  return detail(kod);
}

export function poradiWebu(kod: string, poradi: string[], hlavni?: string): FotkyDetail {
  const meta = cteniMeta(kod);
  meta.poradi = poradi;
  if (hlavni !== undefined) meta.hlavni = hlavni;
  zapisMeta(kod, meta);
  return detail(kod);
}

/**
 * Nahraje fotky z `web/` k produktu v administraci (titulní první).
 *
 * Produkt, který ještě na e-shopu není, se nenahrává — fotky počkají
 * a aplikace se ozve, až se kód objeví ve feedu.
 */
export async function nahrat(kod: string, nazvy?: string[]): Promise<{ filled: boolean; note: string; detail: FotkyDetail }> {
  const d = detail(kod);
  if (!d.naEshopu) {
    return { filled: false, note: `${kod} na e-shopu ještě není. Fotky jsou připravené a nahrají se, až se produkt objeví ve feedu.`, detail: d };
  }
  let vybrane = d.fotky.web.filter(w => !nazvy || nazvy.includes(w.nazev));
  vybrane = [...vybrane.filter(w => w.hlavni), ...vybrane.filter(w => !w.hlavni)];
  if (!vybrane.length) return { filled: false, note: 'Ve složce pro web nic není — nejdřív převeď upravené fotky.', detail: d };
  const out = await uploadProductImages(kod, vybrane.map(w => w.soubor));
  if (out.filled) {
    const meta = cteniMeta(kod);
    const ted = new Date().toISOString();
    for (const w of vybrane) meta.web[w.nazev] = { ...(meta.web[w.nazev] ?? { zdroj: w.zdroj }), nahrano: ted };
    zapisMeta(kod, meta);
  }
  return { filled: out.filled, note: out.note, detail: detail(kod) };
}

/** Označit fotky jako nahrané ručně (nahrál je někdo v administraci sám) */
export function oznacNahrane(kod: string, nazvy: string[], nahrano: boolean): FotkyDetail {
  const meta = cteniMeta(kod);
  const ted = new Date().toISOString();
  for (const n of nazvy) {
    const v = meta.web[n] ?? { zdroj: '' };
    meta.web[n] = nahrano ? { ...v, nahrano: ted } : { zdroj: v.zdroj };
  }
  zapisMeta(kod, meta);
  return detail(kod);
}

/* ---------- soubory ---------- */

export async function vyhodit(kod: string, role: FotkaRole, nazvy: string[]): Promise<FotkyDetail> {
  for (const n of nazvy) {
    const f = path.join(slozka(kod, role), n);
    if (fs.existsSync(f)) await shell.trashItem(f);
  }
  if (role === 'web') {
    const meta = cteniMeta(kod);
    for (const n of nazvy) { delete meta.web[n]; meta.poradi = meta.poradi.filter(p => p !== n); if (meta.hlavni === n) meta.hlavni = ''; }
    zapisMeta(kod, meta);
  }
  return detail(kod);
}

/** Přidat soubory z počítače (přetažením) do role produktu — kopie, ne přesun */
export function pridat(kod: string, role: FotkaRole, cesty: string[]): FotkyDetail {
  const dir = slozka(kod, role, true);
  for (const c of cesty) {
    if (!OBRAZEK.test(c) || !fs.existsSync(c)) continue;
    let cil = path.join(dir, path.basename(c));
    for (let i = 2; fs.existsSync(cil); i++) cil = path.join(dir, path.basename(c).replace(/(\.[^.]+)$/, `-${i}$1`));
    fs.copyFileSync(c, cil);
  }
  return detail(kod);
}

/** Kam telefon odkládá fotky produktů (podsložka sdílené složky) */
export const Z_TELEFONU = 'fotky-z-telefonu';

/**
 * Převezme fotky vyfocené telefonem do knihovny (originály z focení).
 *
 * Telefon neví, kde knihovna leží — na Macu si ji jde přesunout jinam —
 * proto fotku jen odloží do `fotky-z-telefonu/<kód>/` a sem ji uklidí Mac.
 * Co iCloud ještě nestáhl, si řekne o stažení a převezme se příště.
 */
export function prevezmiZTelefonu(sdilena: string): number {
  const odkud = path.join(sdilena, Z_TELEFONU);
  let kody: string[] = [];
  try { kody = fs.readdirSync(odkud).filter(k => !k.startsWith('.')); } catch { return 0; }
  let hotovo = 0;
  for (const kod of kody) {
    const dir = path.join(odkud, kod);
    let jmena: string[] = [];
    try { jmena = fs.readdirSync(dir); } catch { continue; }
    for (const jmeno of jmena) {
      const ceka = jmeno.match(/^\.(.+)\.icloud$/);
      if (ceka) {
        execFile('brctl', ['download', path.join(dir, ceka[1])], () => { /* přijde příště */ });
        continue;
      }
      if (jmeno.startsWith('.') || !OBRAZEK.test(jmeno)) continue;
      try {
        const cil = path.join(slozka(kod, 'foceni', true), jmeno);
        // Kopie a teprve potom smazání: knihovna může být na jiném disku
        if (!fs.existsSync(cil)) fs.copyFileSync(path.join(dir, jmeno), cil);
        fs.unlinkSync(path.join(dir, jmeno));
        hotovo++;
      } catch { /* příště */ }
    }
    try { if (fs.readdirSync(dir).filter(j => j !== '.DS_Store').length === 0) fs.rmSync(dir, { recursive: true, force: true }); } catch { /* příště */ }
  }
  if (hotovo) emit('fotky:zmena', { kody });
  return hotovo;
}

export function ukazat(kod: string, role?: FotkaRole): void {
  const dir = slozka(kod, role, true);
  void shell.openPath(dir);
}

export function ukazatSoubor(soubor: string): void {
  hlidejCestu(soubor);
  shell.showItemInFolder(soubor);
}

/* ---------- hlídání změn (Photoshop ukládá) ---------- */

let hlidac: fs.FSWatcher | null = null;
let cekajici = new Set<string>();
let casovac: NodeJS.Timeout | null = null;

/**
 * Hlídá knihovnu. Uložení v Photoshopu se tak objeví v okně samo, bez
 * obnovování. Rekurzivní hlídání umí macOS i Windows nativně.
 */
export function spustHlidani(): void {
  if (hlidac) return;
  const root = koren();
  try {
    fs.mkdirSync(root, { recursive: true });
    hlidac = fs.watch(root, { recursive: true }, (_ev, jmeno) => {
      const kod = String(jmeno ?? '').split(/[\\/]/)[0];
      if (!kod || kod.startsWith('.')) return;
      cekajici.add(kod);
      if (casovac) clearTimeout(casovac);
      casovac = setTimeout(() => {
        const kody = [...cekajici];
        cekajici = new Set();
        emit('fotky:zmena', { kody });
      }, 900);
    });
    hlidac.on('error', () => { hlidac?.close(); hlidac = null; });
  } catch { hlidac = null; }
}

/* ---------- produkty, které se objevily ve feedu ---------- */

/**
 * Po obnovení feedu: produkty, které mají fotky pro web nenahrané a teď
 * už na e-shopu jsou. Volá se z obnovení katalogu.
 */
export function cekajiciNaNahrani(): { kod: string; fotek: number }[] {
  const root = koren();
  let slozky: string[] = [];
  try { slozky = fs.readdirSync(root).filter(n => !n.startsWith('.')); } catch { return []; }
  const out: { kod: string; fotek: number }[] = [];
  for (const kod of slozky) {
    const web = soubory(path.join(root, kod, 'web'));
    if (!web.length || !productIdOf(kod)) continue;
    const meta = cteniMeta(kod);
    const nenahrane = web.filter(w => !meta.web[w.nazev]?.nahrano).length;
    if (nenahrane) out.push({ kod, fotek: nenahrane });
  }
  return out;
}

/**
 * Ohlásí produkty, které se objevily ve feedu a mají připravené fotky.
 * Každý kód jen jednou — podruhé až tehdy, když přibudou další fotky.
 */
export function ohlasPripravene(): { kod: string; fotek: number }[] {
  let ohlasene: Record<string, number> = {};
  try { ohlasene = JSON.parse(getSetting('fotkyOhlasene', '{}') ?? '{}'); } catch { ohlasene = {}; }
  const nove = cekajiciNaNahrani().filter(c => ohlasene[c.kod] !== c.fotek);
  if (!nove.length) return [];
  for (const c of nove) ohlasene[c.kod] = c.fotek;
  setSetting('fotkyOhlasene', JSON.stringify(ohlasene));
  emit('fotky:pripraveno', nove);
  const text = nove.length === 1
    ? `${nove[0].kod} je na e-shopu — ${nove[0].fotek} ${nove[0].fotek === 1 ? 'fotka je připravená' : 'fotek je připravených'} k nahrání.`
    : `${nove.map(c => c.kod).join(', ')} jsou na e-shopu a mají připravené fotky.`;
  try { if (Notification.isSupported()) new Notification({ title: 'Fotky produktů', body: text }).show(); } catch { /* bez notifikace */ }
  return nove;
}

/* ---------- záloha z e-shopu ---------- */

let zaloha: FotkyZaloha = { bezi: false, hotovo: 0, celkem: 0, stazeno: 0, preskoceno: 0, chyby: [], bajtu: 0, posledni: getSetting('fotkyZalohaKdy', '') ?? '' };
let zastavit = false;

export function stavZalohy(): FotkyZaloha {
  return zaloha;
}

export function zastavZalohu(): void {
  zastavit = true;
}

/**
 * Stáhne fotky všech produktů z e-shopu do `eshop/`.
 *
 * Po jedné, s pauzou — je to vlastní e-shop. Soubor, který už ve složce je
 * se stejnou velikostí, se nestahuje znovu, takže další běh dožene jen
 * nové a změněné. Nic se nemaže: fotka smazaná na e-shopu v záloze zůstane.
 */
export async function zalohovat(kody?: string[]): Promise<FotkyZaloha> {
  if (zaloha.bezi) return zaloha;
  zastavit = false;
  const katalog = getDb().prepare('SELECT code, image, images FROM products').all() as any[];
  const vyber = katalog.filter(r => !kody?.length || kody.includes(String(r.code)));
  zaloha = { bezi: true, hotovo: 0, celkem: vyber.length, stazeno: 0, preskoceno: 0, chyby: [], bajtu: 0, posledni: zaloha.posledni };
  emit('fotky:zaloha', zaloha);
  try {
    for (const r of vyber) {
      if (zastavit) break;
      const kod = String(r.code);
      const urls = String(r.images ?? '').split('\n').filter(Boolean);
      if (!urls.length && r.image) urls.push(String(r.image));
      if (urls.length) {
        const dir = slozka(kod, 'eshop', true);
        for (let i = 0; i < urls.length; i++) {
          if (zastavit) break;
          const url = urls[i];
          const jmeno = `${String(i + 1).padStart(2, '0')}-${decodeURIComponent(url.split('?')[0].split('/').pop() ?? '').replace(/[^\w.-]+/g, '-') || 'fotka.jpg'}`;
          const cil = path.join(dir, jmeno);
          try {
            const head = await fetch(url, { method: 'HEAD' }).catch(() => null);
            const delka = Number(head?.headers.get('content-length') ?? 0);
            if (fs.existsSync(cil) && delka && fs.statSync(cil).size === delka) { zaloha.preskoceno += 1; continue; }
            const res = await fetch(url);
            if (!res.ok) throw new Error(`HTTP ${res.status}`);
            const buf = Buffer.from(await res.arrayBuffer());
            fs.writeFileSync(cil, buf);
            zaloha.stazeno += 1;
            zaloha.bajtu += buf.length;
            await new Promise(ok => setTimeout(ok, 150));
          } catch (e: any) {
            if (zaloha.chyby.length < 30) zaloha.chyby.push(`${kod}: ${String(e?.message ?? e)}`);
          }
        }
      }
      zaloha.hotovo += 1;
      if (zaloha.hotovo % 5 === 0) emit('fotky:zaloha', zaloha);
    }
  } finally {
    const ted = new Date().toISOString();
    if (!zastavit) setSetting('fotkyZalohaKdy', ted);
    zaloha = { ...zaloha, bezi: false, posledni: zastavit ? zaloha.posledni : ted };
    emit('fotky:zaloha', zaloha);
    emit('fotky:zmena', { kody: [] });
  }
  return zaloha;
}

/** Kolik místa knihovna zabírá — po rolích */
export function misto(): Record<FotkaRole, number> & { celkem: number } {
  const out = { foceni: 0, upravene: 0, web: 0, eshop: 0, celkem: 0 };
  const root = koren();
  let slozky: string[] = [];
  try { slozky = fs.readdirSync(root).filter(n => !n.startsWith('.')); } catch { return out; }
  for (const kod of slozky) for (const r of ROLE) for (const s of soubory(path.join(root, kod, r))) { out[r] += s.velikost; out.celkem += s.velikost; }
  return out;
}

/** Týdenní záloha na pozadí — zavolá plánovač */
export function zalohaNaRade(ted = Date.now()): boolean {
  const kdy = Date.parse(getSetting('fotkyZalohaKdy', '') ?? '') || 0;
  return getSetting('fotkyZalohaAuto', '0') === '1' && ted - kdy > 7 * 86_400_000;
}

export function nastavAutoZalohu(zapnuto: boolean): void {
  setSetting('fotkyZalohaAuto', zapnuto ? '1' : '0');
}

export function autoZaloha(): boolean {
  return getSetting('fotkyZalohaAuto', '0') === '1';
}

export const __test = { jmenoProWeb, stavZ, slozkaKodu, zaklad };
