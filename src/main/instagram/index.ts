/**
 * Vnější rozhraní instagramového modulu — všechno, co volá `ipc.ts`.
 * Ostatní soubory ve složce zůstávají vnitřní.
 */
import fs from 'fs';
import path from 'path';
import { app, BrowserWindow } from 'electron';
import { getDb, setSetting } from '../db';
import * as store from './store';
import * as graph from './graph';
import * as media from './media';
import * as captions from './captions';
import * as publisher from './publish';
import * as oauth from './oauth';
import type { IgOverview, IgMediaItem, IgPost, IgChannels, IgAlert, IgHromadne } from '../../shared/types';
import { planSetup, planDays } from './planner';

export { store, media, publisher, oauth };
export const connect = oauth.startConnect;
export const finishConnect = oauth.finishConnect;
export const connectWithToken = oauth.connectWithToken;
export const handleCallbackUrl = oauth.handleCallbackUrl;
export const syncSource = publisher.syncSource;

/**
 * Přidání účtu pro daný trh. Když aplikace drží platný přístup z minulého
 * přihlášení, použije ho; jinak řekne rozhraní, že se má otevřít prohlížeč.
 */
export async function addMarket(lang: string): Promise<
  { saved?: unknown; pick?: unknown[]; needsLogin?: boolean }
> {
  const result = await oauth.connectFromSaved(lang);
  return result ?? { needsLogin: true };
}
export const refreshTokens = publisher.refreshTokens;
export const processQueue = publisher.processQueue;

function emit(payload: unknown = {}) {
  for (const w of BrowserWindow.getAllWindows()) w.webContents.send('ig:changed', payload);
}

/* ---------- Přehled pro rozhraní ---------- */

export function overview(): IgOverview {
  const accounts = store.listAccounts();
  const jobs = store.listJobs(20);
  // Kolik účtů má přístup na spadnutí — automatická obnova běží, ale když
  // aplikace dlouho nepoběží nebo Meta obnovu odmítne, má to být vidět
  const soon = Date.now() + 10 * 864e5;
  return {
    accounts,
    expiringSoon: accounts.filter(a => a.tokenExpires && new Date(a.tokenExpires).getTime() < soon).length,
    markets: store.listMarkets(),
    brand: store.getBrand(),
    connection: store.connectionState(),
    storageReady: media.storageConfigured(),
    queued: jobs.filter(j => j.state === 'scheduled' || j.state === 'publishing').length,
    failed: jobs.filter(j => j.state === 'failed').length,
    hasSource: !!store.sourceAccount()
  };
}

export function saveConnection(p: Partial<store.IgSecrets> & { autoSync?: boolean }): IgOverview {
  store.saveSecrets(p);
  if (p.autoSync !== undefined) setSetting('igAutoSync', p.autoSync ? '1' : '0');
  return overview();
}

export async function installCallbackPage(): Promise<string> {
  const url = await media.installCallbackPage();
  store.saveSecrets({ callbackUrl: url });
  return url;
}

export async function testStorage(): Promise<string> {
  return media.testStorage();
}

export async function accountLimit(accountId: number): Promise<{ used: number; cap: number } | null> {
  const account = store.listAccounts().find(a => a.id === accountId);
  if (!account) return null;
  return graph.publishingLimit(account.igUserId, store.tokenFor(account.id));
}

/* ---------- Náhledy ---------- */

const thumbDir = () => path.join(app.getPath('userData'), 'ig-thumbs');

/**
 * Náhled příspěvku ze zdrojového účtu. Odkazy na Instagram CDN vyprší, proto
 * se první stažený náhled uloží na disk a pak už se bere odtamtud.
 */
export async function thumb(sourcePostId: number): Promise<string | null> {
  const row = store.sourcePost(sourcePostId);
  if (!row) return null;

  const dir = thumbDir();
  const file = path.join(dir, `${row.ig_media_id}.jpg`);
  if (fs.existsSync(file)) {
    return `data:image/jpeg;base64,${fs.readFileSync(file).toString('base64')}`;
  }

  const source = store.sourceAccount();
  if (!source) return null;
  try {
    const info = await graph.mediaUrls(row.ig_media_id, store.tokenFor(source.id));
    const url = info.thumbnail_url
      ?? info.media_url
      ?? info.children?.data?.[0]?.thumbnail_url
      ?? info.children?.data?.[0]?.media_url;
    if (!url) return null;
    const buf = await media.download(url);
    fs.mkdirSync(dir, { recursive: true });
    fs.writeFileSync(file, buf);
    return `data:image/jpeg;base64,${buf.toString('base64')}`;
  } catch {
    return null;
  }
}

/** Náhled lokálního souboru vybraného do nového příspěvku. */
export function preview(file: string): string | null {
  try {
    if (media.isVideoFile(file)) return null;
    const buf = media.readFile(file);
    if (buf.length > 12 * 1024 * 1024) return null;
    return `data:${media.mimeFor(file)};base64,${buf.toString('base64')}`;
  } catch {
    return null;
  }
}

/* ---------- Příspěvky ---------- */

export function feed(limit = 60, offset = 0) {
  return store.listSourcePosts(limit, offset);
}

export function getPost(id: number): IgPost | null {
  return store.getPost(id);
}

/**
 * Všechno, co čeká na práci — plán i rozdělané v jednom.
 *
 * Dřív to byly dva seznamy ve dvou položkách menu a rozdíl mezi nimi
 * nedával smysl ani mně: „plán" byly příspěvky s termínem, ale bez textů
 * (ty vznikají až generováním), „rozdělané" ty, co už nějaký text měly.
 * Jenže je to jedna a tatáž práce a totéž zboží — jen v jiné fázi.
 * Dva seznamy znamenaly dvě místa, kde hledat, a příspěvek mezi nimi
 * beze slova přeskakoval, jakmile se vygeneroval text.
 *
 * Řadí se podle termínu (nejbližší nahoře), co termín nemá, jde na
 * konec — to se dodělává, až zbude čas.
 */
export function listDrafts(): IgPost[] {
  const rows = getDb().prepare(
    `SELECT p.id FROM ig_posts p
     WHERE p.archived = 0
       AND NOT EXISTS (
         SELECT 1 FROM ig_captions c WHERE c.post_id = p.id AND c.status = 'published'
       )
     ORDER BY CASE WHEN p.plan_at = '' THEN 1 ELSE 0 END, p.plan_at, p.created_at DESC
     LIMIT 80`
  ).all() as any[];
  return rows.map(r => store.getPost(r.id)).filter((p): p is IgPost => !!p);
}

/** Nový příspěvek ze souborů na disku. */
export function createDraft(files: string[], brief: string, mediaNote: string): IgPost {
  const postId = store.createPost({ kind: 'new', brief, mediaNote });
  store.setPostMedia(postId, filesToMedia(files));
  emit();
  return store.getPost(postId)!;
}

export function updateDraft(postId: number, p: { brief?: string; mediaNote?: string; files?: string[] }): IgPost {
  store.updatePost(postId, p);
  if (p.files) store.setPostMedia(postId, filesToMedia(p.files));
  // Změna zadání nebo fotek znamená, že odsouhlasené už neplatí
  store.unapprove(postId);
  return store.getPost(postId)!;
}

function filesToMedia(files: string[]): IgMediaItem[] {
  return files.map(f => {
    const mime = media.mimeFor(f);
    const isVideo = mime.startsWith('video/');
    let width: number | null = null;
    let height: number | null = null;
    if (!isVideo) {
      try {
        const size = media.imageSize(media.readFile(f));
        if (size) { width = size.width; height = size.height; }
      } catch { /* rozměry jsou jen pro upozornění */ }
    }
    return { path: f, mime, isVideo, width, height };
  });
}

/** Upozornění na poměr stran a formáty — ukazuje se v rozhraní před publikací. */
export function mediaWarnings(postId: number): string[] {
  const out: string[] = [];
  for (const m of store.allPostMedia(postId)) {
    const name = path.basename(m.path || 'médium');
    if (m.width && m.height) {
      const w = media.aspectWarning(m.width, m.height);
      if (w) out.push(`${name}: ${w}`);
    }
    if (!m.is_video && m.mime && !['image/jpeg', 'image/png'].includes(m.mime)) {
      out.push(`${name}: Instagram spolehlivě bere jen JPEG a PNG.`);
    }
  }
  return out;
}

/** Příspěvek převzatý z vlastního účtu — média zůstávají na Instagramu. */
export function createFromSource(sourcePostId: number): IgPost {
  const row = store.sourcePost(sourcePostId);
  if (!row) throw new Error('Původní příspěvek nenalezen.');

  const existing = getDb().prepare(
    'SELECT id FROM ig_posts WHERE source_post_id = ? ORDER BY id DESC LIMIT 1'
  ).get(sourcePostId) as any;
  if (existing) return store.getPost(existing.id)!;

  let children: any[] = [];
  try { children = JSON.parse(row.children_json || '[]'); } catch { /* bez karuselu */ }

  const items: IgMediaItem[] = children.length
    ? children.map((c: any) => ({
        path: '', mime: '', isVideo: c.media_type === 'VIDEO',
        sourceUrl: `ig:${c.id}`
      }))
    : [{ path: '', mime: '', isVideo: row.media_type === 'VIDEO' || row.media_type === 'REELS', sourceUrl: `ig:${row.ig_media_id}` }];

  const postId = store.createPost({ kind: 'source', sourcePostId, brief: '' });
  store.setPostMedia(postId, items);
  emit();
  return store.getPost(postId)!;
}

/**
 * Co se má pohnout, aby plán nevyšel naprázdno.
 *
 * Plán sám nic nepublikuje: příspěvek potřebuje fotky, text a schválení.
 * Bez připomínky se na to přijde až ve chvíli, kdy měl vyjít — a to je
 * pozdě, protože fotky se nenafotí za hodinu. Hlídají se proto tři věci
 * a **každá s vlastním předstihem**: chybějící média tři dny dopředu
 * (fotit se musí stihnout), chybějící schválení den dopředu (přečíst se
 * to dá večer) a co už mělo vyjít a nevyšlo.
 */
export function planAlerts(now = new Date()): IgAlert[] {
  const den = 86_400_000;
  const drafts = listDrafts();
  const out: IgAlert[] = [];
  for (const one of drafts) {
    if (!one.planAt) continue;
    const kdy = new Date(one.planAt.replace(' ', 'T')).getTime();
    if (!Number.isFinite(kdy)) continue;
    const zbyva = kdy - now.getTime();
    const vyslo = one.captions.some(c => c.status === 'published');
    if (vyslo) continue;
    const nazev = (one.planTitle || one.brief || one.planIdea || 'Příspěvek').split('\n')[0].slice(0, 70);
    let kind: IgAlert['kind'] | null = null;
    if (zbyva < 0) {
      /*
       * Propadlý (termín minul před víc než třemi dny) se už nepřipomíná —
       * je v Příspěvcích ve skupině „Propadlé", kde se dá přeplánovat,
       * označit jako vyšlý jinak nebo zahodit. Proužek se starým
       * příspěvkem dřív vyskakoval pořád dokola.
       */
      if (-zbyva > PROPADLE_DNY * den) continue;
      kind = 'late';
    } else if (one.media.length === 0 && !one.mediaJinde && !(one.videoLangs ?? []).length && zbyva <= 3 * den) {
      kind = 'media';
    } else if (!one.approved && zbyva <= den) {
      kind = 'approve';
    }
    if (!kind) continue;
    if (one.alertSkryto === klicAlertu(kind, one.planAt)) continue;
    out.push({ postId: one.id, kind, at: one.planAt, title: nazev });
  }
  /* Nejnaléhavější napřed — to, co už mělo vyjít, a pak podle termínu */
  const vaha = { late: 0, media: 1, approve: 2 } as Record<string, number>;
  return out.sort((a, b) => (vaha[a.kind] - vaha[b.kind]) || a.at.localeCompare(b.at));
}

/** Po kolika dnech po termínu se nevyšlý příspěvek přestane připomínat */
export const PROPADLE_DNY = 3;

function klicAlertu(kind: string, at: string): string {
  return `${kind}@${at}`;
}

/** Zavře připomínky — každou jen pro její druh a termín. */
export function skrytAlerty(items: { postId: number; kind: string; at: string }[]): void {
  for (const one of items ?? []) {
    if (!one?.postId) continue;
    store.skrytAlert(Number(one.postId), klicAlertu(String(one.kind), String(one.at ?? '')));
  }
  emit();
}

/* ---------- hromadné akce ---------- */

/**
 * Nejbližší volné termíny podle nastavení plánu (dny v týdnu a hodina),
 * na které ještě nic naplánováno není.
 */
export function volneTerminy(kolik: number, now = new Date()): string[] {
  const setup = planSetup();
  const obsazeno = new Set(listDrafts().map(p => p.planAt.slice(0, 10)).filter(Boolean));
  const dny = [...new Set(planDays({ ...setup, count: 60 }, now))].sort();
  const hodina = String(setup.hour ?? 18).padStart(2, '0');
  const out: string[] = [];
  for (const d of dny) {
    if (out.length >= kolik) break;
    if (obsazeno.has(d)) continue;
    out.push(`${d} ${hodina}:00`);
  }
  /* Plán je plný — zbytek se přidá za poslední termín po dnech */
  while (out.length < kolik) {
    const posledni = out[out.length - 1] ?? `${dny[dny.length - 1] ?? now.toISOString().slice(0, 10)} ${hodina}:00`;
    const dalsi = new Date(posledni.slice(0, 10) + 'T12:00:00');
    dalsi.setDate(dalsi.getDate() + 1);
    out.push(`${dalsi.toISOString().slice(0, 10)} ${hodina}:00`);
  }
  return out;
}

/**
 * Hromadná akce nad vybranými příspěvky.
 *
 *  - `preplanovat` — na nejbližší volné termíny podle plánu (nebo na `at`),
 *  - `posunout` — o `dny` dní (týden dopředu je nejčastější),
 *  - `schvalit` — co jde schválit (má fotky a text), ostatní se vyjmenuje,
 *  - `vyslo` — vyšlo jinak (ručně v aplikaci sítě); z práce zmizí,
 *  - `smazat`.
 */
export function hromadne(ids: number[], akce: string, arg: { at?: string; dny?: number } = {}): IgHromadne {
  const list = [...new Set((ids ?? []).map(Number).filter(Boolean))];
  const chyby: string[] = [];
  let hotovo = 0;
  const posts = list.map(id => store.getPost(id)).filter((p): p is IgPost => !!p);
  const nazev = (p: IgPost) => (p.planTitle || p.brief || p.planIdea || `#${p.id}`).split('\n')[0].slice(0, 40);
  if (akce === 'preplanovat') {
    const terminy = arg.at ? posts.map(() => String(arg.at)) : volneTerminy(posts.length);
    posts.forEach((p, i) => { store.setPlanAt(p.id, terminy[i]); hotovo++; });
  } else if (akce === 'posunout') {
    const dny = Number(arg.dny) || 7;
    for (const p of posts) {
      if (!p.planAt) { chyby.push(`${nazev(p)}: nemá termín`); continue; }
      const d = new Date(p.planAt.replace(' ', 'T'));
      d.setDate(d.getDate() + dny);
      const pad = (n: number) => String(n).padStart(2, '0');
      store.setPlanAt(p.id, `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${p.planAt.slice(11, 16) || '18:00'}`);
      hotovo++;
    }
  } else if (akce === 'schvalit') {
    for (const p of posts) {
      if (p.approved) continue;
      if (!p.media.length && !p.mediaJinde && !(p.videoLangs ?? []).length) { chyby.push(`${nazev(p)}: chybí fotka`); continue; }
      if (p.captions.every(c => !c.text.trim())) { chyby.push(`${nazev(p)}: chybí text`); continue; }
      store.setApproved(p.id, true);
      hotovo++;
    }
  } else if (akce === 'vyslo' || akce === 'smazat') {
    for (const p of posts) { store.deletePost(p.id); hotovo++; }
  } else {
    throw new Error(`Neznámá akce: ${akce}`);
  }
  emit();
  return { hotovo, chyby };
}

/**
 * Doplní texty jedním kliknutím.
 *
 * Pro každý vybraný příspěvek vygeneruje texty **jen pro trhy, kde text
 * chybí** — co už je napsané nebo ručně upravené, zůstane. Postup se hlásí
 * po příspěvcích (`ig:doplnKrok`), ať je vidět, že to jede.
 */
export async function doplnTexty(ids: number[]): Promise<IgHromadne> {
  const trhy = store.listMarkets().filter(m => m.enabled).map(m => m.lang);
  if (!trhy.length) throw new Error('Žádný trh není zapnutý — zapni ho v Účtech.');
  const list = [...new Set((ids ?? []).map(Number).filter(Boolean))];
  const chyby: string[] = [];
  let hotovo = 0;
  for (let i = 0; i < list.length; i++) {
    const p = store.getPost(list[i]);
    if (!p) continue;
    const chybi = trhy.filter(l => !p.captions.some(c => c.lang === l && c.text.trim()));
    krok({ hotovo: i, celkem: list.length, nazev: p.planTitle || p.planIdea || '' });
    if (!chybi.length) continue;
    if (!p.brief.trim() && !p.planIdea.trim() && p.kind !== 'source') {
      chyby.push(`${p.planTitle || `#${p.id}`}: nemá zadání`);
      continue;
    }
    try {
      if (!p.brief.trim() && p.planIdea.trim()) store.updatePost(p.id, { brief: [p.planTitle, p.planIdea].filter(Boolean).join('\n\n') });
      await generate(p.id, chybi);
      hotovo++;
    } catch (e: any) {
      chyby.push(`${p.planTitle || `#${p.id}`}: ${e?.message ?? e}`);
    }
  }
  krok({ hotovo: list.length, celkem: list.length, nazev: '' });
  emit();
  return { hotovo, chyby };
}

function krok(payload: unknown) {
  for (const w of BrowserWindow.getAllWindows()) w.webContents.send('ig:doplnKrok', payload);
}

/**
 * Přehození dvou termínů v plánu.
 *
 * Tažením se v seznamu mění pořadí — a pořadí v plánu je termín. Místo
 * posouvání všech mezi tím se prohodí jen dva: kdo si přetáhne příspěvek
 * na čtvrtek, chce ho ve čtvrtek, ne posunout celý zbytek měsíce o den.
 */
export function swapPlan(aId: number, bId: number): void {
  const a = store.getPost(aId);
  const b = store.getPost(bId);
  if (!a || !b) throw new Error('Příspěvek nenalezen.');
  store.setPlanAt(aId, b.planAt);
  store.setPlanAt(bId, a.planAt);
  emit();
}

/** Odsouhlasení k publikaci — bez média nejde odsouhlasit nic. */
export function approvePost(id: number, on: boolean): IgPost | null {
  const post = store.getPost(id);
  if (!post) throw new Error('Příspěvek nenalezen.');
  if (on && post.media.length === 0 && !post.mediaJinde && !(post.videoLangs ?? []).length) {
    throw new Error('Bez fotky nebo videa nejde příspěvek odsouhlasit — síť ho nepřijme.');
  }
  if (on && post.captions.every(c => !c.text.trim())) {
    throw new Error('Příspěvek nemá text ani na jednom trhu.');
  }
  store.setApproved(id, on);
  emit();
  return store.getPost(id);
}

export function deletePost(id: number): void {
  store.deletePost(id);
  emit();
}

/* ---------- Generování ---------- */

/** Obrázky pro model: z disku, nebo stažené z Instagramu u převzatých příspěvků. */
async function imagesForModel(post: IgPost): Promise<{ mime: string; b64: string }[]> {
  const out: { mime: string; b64: string }[] = [];
  const source = store.sourceAccount();

  for (const m of post.media.slice(0, 3)) {
    if (m.isVideo) continue;
    try {
      if (m.path) {
        const buf = media.readFile(m.path);
        if (buf.length > 4.5 * 1024 * 1024) continue; // model má na obrázek limit
        out.push({ mime: m.mime, b64: buf.toString('base64') });
      } else if (m.sourceUrl && source) {
        const info = await graph.mediaUrls(String(m.sourceUrl).replace(/^ig:/, ''), store.tokenFor(source.id));
        const url = info.media_url ?? info.thumbnail_url;
        if (!url) continue;
        const buf = await media.download(url);
        if (buf.length > 4.5 * 1024 * 1024) continue;
        out.push({ mime: 'image/jpeg', b64: buf.toString('base64') });
      }
    } catch { /* obrázek navíc není podmínka */ }
  }
  return out;
}

export async function generate(postId: number, langs: string[]): Promise<IgPost> {
  const post = store.getPost(postId);
  if (!post) throw new Error('Příspěvek nenalezen.');

  const mode: 'brief' | 'source' = post.kind === 'source' ? 'source' : 'brief';
  const result = await captions.generate({
    mode,
    brief: post.brief,
    source: post.sourceCaption ?? '',
    mediaNote: post.mediaNote ?? '',
    langs,
    variants: store.getBrand().variants,
    images: await imagesForModel(post)
  });

  store.saveCaptions(postId, result.captions);
  store.unapprove(postId);
  store.touchPost(postId);
  emit();
  return store.getPost(postId)!;
}

/**
 * Připraví prázdné popisky, aby se daly napsat ručně. Generování se tím
 * nevylučuje — kdo si to rozmyslí, dá později Vygenerovat texty a přepíše to.
 */
export function blankCaptions(postId: number, langs: string[]): IgPost {
  if (langs.length === 0) throw new Error('Vyber aspoň jeden trh.');
  const post = store.getPost(postId);
  if (!post) throw new Error('Příspěvek nenalezen.');
  const fresh = langs.filter(l => !post.captions.some(c => c.lang === l));
  if (fresh.length === 0) return post;
  store.saveCaptions(postId, fresh.map(lang => ({ lang, variants: [''] })));
  emit();
  return store.getPost(postId)!;
}

/*
 * Každá změna obsahu shodí schválení.
 *
 * Odsouhlasí se to, co je na obrazovce — ne příspěvek jako přihrádka.
 * Kdyby schválení přežilo přepsání textu nebo výměnu fotek, dalo by se
 * odsouhlasit prázdné a dopsat cokoli, a naplánovaná publikace by to
 * poslala ven bez jediného pohledu.
 */
function zrusSchvaleni(captionId: number): void {
  const row = store.captionRow(captionId);
  if (!row?.post_id) return;
  store.unapprove(Number(row.post_id));
  // Razítko i u neschváleného — jinak by se oprava textu na druhé zařízení nedostala
  store.touchPost(Number(row.post_id));
}

export function chooseVariant(captionId: number, index: number): void {
  store.updateCaption(captionId, { chosen: index });
  zrusSchvaleni(captionId);
}

export function editCaption(captionId: number, text: string): void {
  store.updateCaption(captionId, { edited: text });
  zrusSchvaleni(captionId);
}

/* ---------- Publikace ---------- */

export function publishCaption(captionId: number, at?: string | null, channels?: IgChannels): number {
  return publisher.schedule(captionId, at, channels);
}

/**
 * Zařadí popisky příspěvku k publikaci. `force` pošle i ty, které už vyšly —
 * hodí se, když se má stejný příspěvek zopakovat (třeba po přepsání textu).
 */
export function publishPost(
  postId: number,
  at?: string | null,
  force = false,
  channels?: IgChannels
): { queued: number; skipped: string[] } {
  const post = store.getPost(postId);
  if (!post) throw new Error('Příspěvek nenalezen.');
  /*
   * Bez fotky se nepublikuje.
   *
   * Instagram příspěvek bez média nepřijme a naplánovaná publikace by
   * v noci tiše selhala — ráno by v profilu chyběl příspěvek a ve frontě
   * by byla chyba, kterou nikdo nečte. Lepší je nepustit to hned.
   */
  if (post.media.length === 0 && (post.videoLangs ?? []).length === 0) {
    throw new Error('Příspěvek nemá ani jednu fotku nebo video — bez média ho síť nepřijme.');
  }
  const skipped: string[] = [];
  let queued = 0;
  const alreadyOut = post.captions.filter(c => c.status === 'published').length;
  if (!force && alreadyOut === post.captions.length && alreadyOut > 0) {
    throw new Error('Příspěvek už vyšel na všech vybraných trzích. Zaškrtni „publikovat znovu", pokud ho chceš zopakovat.');
  }
  for (const c of post.captions) {
    if (!force && c.status === 'published') continue;
    /*
     * Trh bez médií se zastaví tady, ne až ve frontě v noci. Stává se to
     * u videa s titulky: vykreslí se pro tři trhy z pěti a na zbylé dva
     * není co zveřejnit, protože společné fotky u takového příspěvku
     * nejsou. Hláška u trhu je srozumitelnější než „Příspěvek nemá
     * žádná média" u položky fronty.
     */
    if (store.postMedia(postId, c.lang).length === 0) {
      skipped.push(`${c.lang}: chybí médium — vykresli pro tenhle trh video, nebo přidej fotku pro všechny trhy.`);
      continue;
    }
    try {
      publisher.schedule(c.id, at, channels);
      queued++;
    } catch (e: any) {
      skipped.push(`${c.lang}: ${e.message}`);
    }
  }
  if (queued === 0 && skipped.length) throw new Error(skipped.join('\n'));
  return { queued, skipped };
}

export const jobs = () => store.listJobs();
export const retryFacebook = (jobId: number) => publisher.retryFacebook(jobId);
export const cancelJob = (id: number) => { store.cancelJob(id); emit(); };
export const retryJob = (id: number) => { store.retryJob(id); emit(); setTimeout(() => publisher.processQueue().catch(() => {}), 200); };

/* ---------- Účty a trhy ---------- */

/* ---------- plánovač ---------- */

export { planSetup, savePlanSetup, proposeMonth, proposeOne, acceptPlan, acceptOne,
  plannedPosts } from './planner';

/* ---------- střih videa s titulky ---------- */

export {
  projekt as videoProjekt, saveProjekt as saveVideoProjekt, pickKlipy, pickZvuk,
  popis as videoPopis, saveNahravka, prelozTitulky, vykresli as vykresliVideo,
  stopRender as stopVideoRender, znelky, addZnelka, saveZnelka, removeZnelka,
  setDoMrizky, povolProjekt, povol as povolSoubor, nahledVidea,
  ulozVideo, ulozVidea, ukazVideo, novyVideoPrispevek,
  pisma, addPismo, pismoSoubor, addDoGalerie, zvukNahledu
} from './videoedit';
export { galerie, pridejDoGalerie, upravGalerii, obrazekGalerie } from './galerie';

/** Přesun příspěvku v plánu na jiný den — plán se v praxi mění pořád. */
export function movePlan(id: number, at: string): void {
  store.setPlanAt(id, at);
  emit();
}

export function disconnect(id: number): void {
  store.deleteAccount(id);
  emit();
}

export function setShareFb(id: number, value: boolean): void {
  store.setShareFb(id, value);
  emit();
}

export function setSource(id: number): void {
  store.setSourceAccount(id);
  emit();
}

export const markets = () => store.listMarkets();
export const saveMarket = (m: any) => store.saveMarket(m);
export const deleteMarket = (lang: string) => store.deleteMarket(lang);
export const brand = () => store.getBrand();
export const saveBrand = (b: any) => store.saveBrand(b);
