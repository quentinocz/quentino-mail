import crypto from 'crypto';
import path from 'path';
import { getDb, getSetting, setSetting } from '../db';
import { encrypt, decrypt } from '../secure';
import { deviceId } from '../device';
import { DEFAULT_MARKETS } from './schema';
import type {
  IgPrani,
  IgAccount, IgBrand, IgMarket, IgPost, IgCaption, IgMediaItem, IgSourcePost, IgJob, IgConnection, IgChannels
} from '../../shared/types';

/* ---------- Připojení (Meta aplikace + úložiště médií) ---------- */

export interface IgSecrets {
  appId: string;
  appSecret: string;
  storageUrl: string;
  storageBucket: string;
  storageKey: string;
  callbackUrl: string;
}

export function getSecrets(): IgSecrets {
  const enc = getSetting('igAppSecret', '')!;
  const skey = getSetting('igStorageKey', '')!;
  return {
    appId: getSetting('igAppId', '')!,
    appSecret: enc ? decrypt(enc) : '',
    storageUrl: (getSetting('igStorageUrl', '')! || '').replace(/\/+$/, ''),
    storageBucket: getSetting('igStorageBucket', 'instagram')!,
    storageKey: skey ? decrypt(skey) : '',
    callbackUrl: getSetting('igCallbackUrl', '')!
  };
}

export function saveSecrets(p: Partial<IgSecrets>): void {
  if (p.appId !== undefined) setSetting('igAppId', p.appId.trim());
  if (p.appSecret !== undefined) setSetting('igAppSecret', p.appSecret ? encrypt(p.appSecret.trim()) : '');
  if (p.storageUrl !== undefined) setSetting('igStorageUrl', p.storageUrl.trim().replace(/\/+$/, ''));
  if (p.storageBucket !== undefined) setSetting('igStorageBucket', p.storageBucket.trim() || 'instagram');
  if (p.storageKey !== undefined) setSetting('igStorageKey', p.storageKey ? encrypt(p.storageKey.trim()) : '');
  if (p.callbackUrl !== undefined) setSetting('igCallbackUrl', p.callbackUrl.trim());
}

export function connectionState(): IgConnection {
  const s = getSecrets();
  return {
    hasAppId: !!s.appId,
    hasAppSecret: !!s.appSecret,
    appId: s.appId,
    callbackUrl: s.callbackUrl,
    storage: { url: s.storageUrl, bucket: s.storageBucket, hasKey: !!s.storageKey },
    autoSync: getSetting('igAutoSync', '1') === '1'
  };
}

/* ---------- Uživatelský přístup ---------- */

/**
 * Dlouhodobý uživatelský token z přihlášení. Tokeny jednotlivých účtů jsou
 * tokeny *stránek* a jimi se seznam stránek načíst nedá — proto se uchovává
 * i ten uživatelský. Díky němu se další trh přidá jedním kliknutím, bez
 * dalšího přihlašování.
 */
export function setUserToken(token: string, expires: string): void {
  setSetting('igUserToken', encrypt(token));
  setSetting('igUserTokenExp', expires);
}

export function getUserToken(): string | null {
  const raw = getSetting('igUserToken', '')!;
  if (!raw) return null;
  const exp = getSetting('igUserTokenExp', '');
  if (exp && new Date(exp) < new Date()) return null;
  try {
    return decrypt(raw);
  } catch {
    return null;
  }
}

export function clearUserToken(): void {
  setSetting('igUserToken', '');
  setSetting('igUserTokenExp', '');
}

/* ---------- Účty ---------- */

function rowToAccount(r: any): IgAccount {
  return {
    id: r.id,
    igUserId: r.ig_user_id,
    username: r.username,
    lang: r.lang,
    color: r.color,
    isSource: !!r.is_source,
    tokenExpires: r.token_expires,
    connectedAt: r.connected_at,
    lastError: r.last_error ?? null,
    pageId: r.page_id ?? '',
    pageName: r.page_name ?? '',
    shareFb: !!r.share_fb
  };
}

export function listAccounts(): IgAccount[] {
  const rows = getDb().prepare('SELECT * FROM ig_accounts ORDER BY is_source DESC, lang').all() as any[];
  return rows.map(rowToAccount);
}

export function sourceAccount(): IgAccount | null {
  const r = getDb().prepare('SELECT * FROM ig_accounts WHERE is_source = 1 LIMIT 1').get() as any;
  return r ? rowToAccount(r) : null;
}

export function accountForLang(lang: string): IgAccount | null {
  const r = getDb().prepare('SELECT * FROM ig_accounts WHERE lang = ? LIMIT 1').get(lang) as any;
  return r ? rowToAccount(r) : null;
}

export function saveAccountToken(a: {
  igUserId: string; username: string; lang: string; token: string; expires: string;
  isSource?: boolean; pageId?: string; pageName?: string;
}): IgAccount {
  const d = getDb();
  const market = listMarkets().find(m => m.lang === a.lang);
  const color = market?.color ?? '#7c5cff';
  // Když se už připojený účet připojuje znovu, příznak zdroje si drží
  const existing = d.prepare('SELECT is_source FROM ig_accounts WHERE ig_user_id = ?').get(a.igUserId) as any;
  const isSource = existing ? !!existing.is_source : (a.isSource ?? a.lang === 'CS');
  // share_fb se ve výčtu úmyslně není — volba uživatele přežije opětovné připojení
  d.prepare(
    `INSERT INTO ig_accounts (ig_user_id, username, lang, color, is_source, token_enc, token_expires, connected_at, last_error, page_id, page_name)
     VALUES (?,?,?,?,?,?,?,datetime('now'),NULL,?,?)
     ON CONFLICT(ig_user_id) DO UPDATE SET
       username = excluded.username, lang = excluded.lang, color = excluded.color,
       is_source = excluded.is_source, token_enc = excluded.token_enc,
       token_expires = excluded.token_expires, connected_at = datetime('now'), last_error = NULL,
       page_id = excluded.page_id, page_name = excluded.page_name`
  ).run(
    a.igUserId, a.username, a.lang, color, isSource ? 1 : 0, encrypt(a.token), a.expires,
    a.pageId ?? '', a.pageName ?? ''
  );
  // Zdrojový účet může být jen jeden
  if (isSource) d.prepare('UPDATE ig_accounts SET is_source = 0 WHERE ig_user_id != ?').run(a.igUserId);
  return accountForLang(a.lang)!;
}

export function tokenFor(accountId: number): string {
  const r = getDb().prepare('SELECT token_enc, token_expires FROM ig_accounts WHERE id = ?').get(accountId) as any;
  if (!r || !r.token_enc) throw new Error('Účet nemá platný přístup — připoj ho znovu.');
  if (r.token_expires && new Date(r.token_expires) < new Date()) {
    throw new Error('Přístup k účtu vypršel — připoj ho znovu.');
  }
  return decrypt(r.token_enc);
}

export function setAccountToken(accountId: number, token: string, expires: string): void {
  getDb().prepare('UPDATE ig_accounts SET token_enc = ?, token_expires = ?, last_error = NULL WHERE id = ?')
    .run(encrypt(token), expires, accountId);
}

export function setAccountError(accountId: number, message: string | null): void {
  getDb().prepare('UPDATE ig_accounts SET last_error = ? WHERE id = ?').run(message, accountId);
}

export function setShareFb(id: number, value: boolean): void {
  getDb().prepare('UPDATE ig_accounts SET share_fb = ? WHERE id = ?').run(value ? 1 : 0, id);
}

export function deleteAccount(id: number): void {
  getDb().prepare('DELETE FROM ig_accounts WHERE id = ?').run(id);
}

export function setSourceAccount(id: number): void {
  const d = getDb();
  d.prepare('UPDATE ig_accounts SET is_source = 0').run();
  d.prepare('UPDATE ig_accounts SET is_source = 1 WHERE id = ?').run(id);
}

/* ---------- Trhy ---------- */

export function listMarkets(): IgMarket[] {
  const d = getDb();
  const count = (d.prepare('SELECT COUNT(*) AS c FROM ig_markets').get() as any).c as number;
  if (count === 0) {
    const ins = d.prepare('INSERT INTO ig_markets (lang, label, note, tags, color, enabled, ord) VALUES (?,?,?,?,?,?,?)');
    DEFAULT_MARKETS.forEach((m, i) => ins.run(m.lang, m.label, m.note, m.tags, m.color, 1, i));
  }
  const rows = d.prepare('SELECT * FROM ig_markets ORDER BY ord, lang').all() as any[];
  return rows.map(r => ({
    lang: r.lang, label: r.label, note: r.note, tags: r.tags, color: r.color, enabled: !!r.enabled
  }));
}

export function saveMarket(m: IgMarket): IgMarket[] {
  const d = getDb();
  d.prepare(
    `INSERT INTO ig_markets (lang, label, note, tags, color, enabled, ord)
     VALUES (?,?,?,?,?,?,(SELECT COALESCE(MAX(ord)+1,0) FROM ig_markets))
     ON CONFLICT(lang) DO UPDATE SET label = excluded.label, note = excluded.note,
       tags = excluded.tags, color = excluded.color, enabled = excluded.enabled`
  ).run(m.lang.toUpperCase(), m.label, m.note, m.tags, m.color, m.enabled ? 1 : 0);
  return listMarkets();
}

export function deleteMarket(lang: string): IgMarket[] {
  getDb().prepare('DELETE FROM ig_markets WHERE lang = ?').run(lang);
  return listMarkets();
}

/* ---------- Profil značky ---------- */

const DEFAULT_BRAND: IgBrand = {
  context: 'Quentino — český výrobce a prodejce. Doplň, čím se značka zabývá, pro koho tvoří a čím se liší.',
  loveOn: false,
  love: '',
  tones: ['přátelský', 'věcný', 'bez patosu'],
  avoid: 'Superlativy bez obsahu, klišé typu „nenechte si ujít", vykřičníky na konci každé věty, emoji v každé větě.',
  rules: 'Bez nabubřelých frází. Konkrétní detail místo obecného chvalozpěvu. Hashtagy až na konec, oddělené prázdným řádkem.',
  emoji: 'sparse',
  variants: 2,
  useKnowledge: false
};

export function getBrand(): IgBrand {
  const raw = getSetting('igBrand', '');
  if (!raw) return { ...DEFAULT_BRAND };
  try {
    return { ...DEFAULT_BRAND, ...JSON.parse(raw) };
  } catch {
    return { ...DEFAULT_BRAND };
  }
}

export function saveBrand(b: Partial<IgBrand>): IgBrand {
  const next = { ...getBrand(), ...b };
  next.variants = Math.min(4, Math.max(1, Math.round(next.variants || 1)));
  setSetting('igBrand', JSON.stringify(next));
  return next;
}

/* ---------- Zdrojové příspěvky ---------- */

export function upsertSourcePosts(items: any[]): number {
  const d = getDb();
  const stmt = d.prepare(
    `INSERT INTO ig_source_posts (ig_media_id, media_type, permalink, caption, posted_at, like_count, comment_count, children_json, boosted)
     VALUES (?,?,?,?,?,?,?,?,?)
     ON CONFLICT(ig_media_id) DO UPDATE SET
       caption = excluded.caption, like_count = excluded.like_count,
       comment_count = excluded.comment_count, children_json = excluded.children_json,
       boosted = COALESCE(excluded.boosted, ig_source_posts.boosted)`
  );
  const tx = d.transaction((rows: any[]) => {
    for (const m of rows) {
      /*
       * Propagace: `null` znamená **nevíme** — starší napojení ji nehlásí
       * a „nevíme" se nesmí tvářit jako „ne". Když ji Instagram pošle,
       * bere se prázdný seznam jako „neplacené".
       */
      const boosted = m.boost_ads_list === undefined
        ? null
        : ((m.boost_ads_list?.data?.length ?? 0) > 0 ? 1 : 0);
      stmt.run(
        m.id, m.media_type ?? 'IMAGE', m.permalink ?? '', m.caption ?? '', m.timestamp ?? '',
        m.like_count ?? 0, m.comments_count ?? 0, JSON.stringify(m.children?.data ?? []), boosted
      );
    }
  });
  tx(items);
  return items.length;
}

export function newestSourceDate(): string | null {
  const r = getDb().prepare('SELECT posted_at FROM ig_source_posts ORDER BY posted_at DESC LIMIT 1').get() as any;
  return r?.posted_at ?? null;
}

/** Feed pro rozhraní i s tím, které trhy už příspěvek dostaly. */
export function listSourcePosts(limit = 120, offset = 0): IgSourcePost[] {
  const d = getDb();
  const rows = d.prepare(
    'SELECT * FROM ig_source_posts ORDER BY posted_at DESC LIMIT ? OFFSET ?'
  ).all(limit, offset) as any[];
  if (rows.length === 0) return [];

  const states = d.prepare(
    `SELECT p.source_post_id AS sid, c.lang AS lang, c.status AS status,
            (SELECT state FROM ig_jobs j WHERE j.caption_id = c.id ORDER BY j.id DESC LIMIT 1) AS job
     FROM ig_posts p JOIN ig_captions c ON c.post_id = p.id
     WHERE p.source_post_id IS NOT NULL`
  ).all() as any[];

  const byPost = new Map<number, { done: string[]; pending: string[] }>();
  for (const s of states) {
    const entry = byPost.get(s.sid) ?? { done: [], pending: [] };
    if (s.status === 'published' || s.job === 'done') entry.done.push(s.lang);
    else entry.pending.push(s.lang);
    byPost.set(s.sid, entry);
  }

  /*
   * Co vyšlo z jiného zařízení.
   *
   * Rozepsané popisky a odeslané práce popisují jen tohle zařízení. Když se
   * reels publikoval z počítače, telefon by o tom nevěděl a nabízel by ho
   * k publikaci znovu. `ig_published` je záznam o skutečnosti venku a
   * synchronizuje se mezi zařízeními.
   */
  const published = d.prepare(
    `SELECT s.id AS sid, pub.lang AS lang FROM ig_published pub
     JOIN ig_source_posts s ON s.ig_media_id = pub.source_media_id`
  ).all() as { sid: number; lang: string }[];
  for (const row of published) {
    const entry = byPost.get(row.sid) ?? { done: [], pending: [] };
    if (!entry.done.includes(row.lang)) entry.done.push(row.lang);
    // Trh, který už vyšel, není rozpracovaný
    entry.pending = entry.pending.filter(lang => lang !== row.lang);
    byPost.set(row.sid, entry);
  }

  return rows.map(r => ({
    id: r.id,
    igMediaId: r.ig_media_id,
    mediaType: r.media_type,
    permalink: r.permalink,
    caption: r.caption,
    postedAt: r.posted_at,
    likeCount: r.like_count,
    commentCount: r.comment_count,
    childCount: (() => { try { return JSON.parse(r.children_json || '[]').length; } catch { return 0; } })(),
    done: byPost.get(r.id)?.done ?? [],
    pending: byPost.get(r.id)?.pending ?? []
  }));
}

export function sourcePost(id: number): any {
  return getDb().prepare('SELECT * FROM ig_source_posts WHERE id = ?').get(id) as any;
}

/* ---------- Příspěvky, média, popisky ---------- */

export function createPost(p: {
  kind: 'new' | 'source'; sourcePostId?: number | null; brief?: string; mediaNote?: string;
  planAt?: string; planKind?: string; planTitle?: string; planIdea?: string; planCode?: string;
  origin?: string; shareId?: string;
}): number {
  const r = getDb().prepare(
    `INSERT INTO ig_posts (kind, source_post_id, brief, media_note, plan_at, plan_kind,
       plan_title, plan_idea, plan_code, origin
       , share_id, updated_at)
     VALUES (?,?,?,?,?,?,?,?,?,?,?,?)`
  ).run(p.kind, p.sourcePostId ?? null, p.brief ?? '', p.mediaNote ?? '',
    p.planAt ?? '', p.planKind ?? '', p.planTitle ?? '', p.planIdea ?? '', p.planCode ?? '',
    p.origin ?? (p.kind === 'source' ? 'repost' : 'hand'),
    /* Klíč pro sdílení mezi zařízeními — číslo řádku je všude jiné */
    p.shareId || crypto.randomUUID(),
    new Date().toISOString());
  return Number(r.lastInsertRowid);
}

/**
 * Příspěvky, které mají v plánu datum.
 *
 * Od rozdělaných se liší tím, že **ještě nemusí mít nic hotového** — je to
 * záměr („ve čtvrtek večer o kravatách"), ne rozepsaný příspěvek. Právě
 * proto se vypisují zvlášť: v plánu je vidět, co se blíží a co se
 * nestihlo, kdežto mezi rozdělanými by prázdný příspěvek jen překážel.
 */
export function listPlanned(fromDay: string, toDay: string): any[] {
  return getDb().prepare(
    `SELECT id, plan_at, plan_kind, plan_title, plan_idea, plan_code, brief, media_note, archived
     FROM ig_posts
     WHERE plan_at != '' AND plan_at >= ? AND plan_at <= ? AND archived = 0
     ORDER BY plan_at`
  ).all(fromDay, toDay) as any[];
}

/**
 * Razítko poslední změny.
 *
 * Podle něj se při slučování mezi zařízeními pozná, čí verze je novější.
 * Volá se ze všeho, co s příspěvkem hne — bez toho by druhé zařízení
 * přepsalo práci tím, co mělo uložené dýl.
 */
export function touchPost(id: number): void {
  getDb().prepare("UPDATE ig_posts SET updated_at = ? WHERE id = ?")
    .run(new Date().toISOString(), id);
}

/**
 * Zavřená připomínka u příspěvku. Pamatuje se **druh a termín**: když se
 * příspěvek přeplánuje nebo mu začne chybět něco jiného, připomínka se
 * vrátí. Dřív se zavřený proužek vracel při každé změně kdekoli v plánu.
 */
export function skrytAlert(id: number, klic: string): void {
  getDb().prepare('UPDATE ig_posts SET alert_skryto = ? WHERE id = ?').run(klic, id);
}

/** Přesun příspěvku na jiný den — plán se v praxi mění pořád. */
export function setPlanAt(id: number, at: string): void {
  getDb().prepare('UPDATE ig_posts SET plan_at = ? WHERE id = ?').run(at, id);
  // Naplánované v telefonu se posune s termínem, jinak by vyšlo v ten původní
  const vydat = getPost(id)?.vydat;
  if (vydat) setVydat(id, at ? { ...vydat, at } : null);
  touchPost(id);
}

/** Kdy a kam má příspěvek vydat Mac; `null` přání ruší. */
export function setVydat(id: number, v: IgPrani | null): void {
  getDb().prepare('UPDATE ig_posts SET vydat = ? WHERE id = ?').run(v ? JSON.stringify(v) : '', id);
  touchPost(id);
}

/** Položky fronty, které ještě neodešly. */
export function cekajiciVydani(shareId: string): { id: number }[] {
  return getDb().prepare(
    `SELECT j.id FROM ig_jobs j JOIN ig_captions c ON c.id = j.caption_id JOIN ig_posts p ON p.id = c.post_id
     WHERE p.share_id = ? AND j.state = 'scheduled'`
  ).all(shareId) as { id: number }[];
}

/** Proč poslední pokus o vydání nevyšel; prázdno, když vyšel nebo teprve čeká. */
export function chybaVydani(postId: number): string {
  const r = getDb().prepare(
    `SELECT j.state, j.error FROM ig_jobs j JOIN ig_captions c ON c.id = j.caption_id
     WHERE c.post_id = ? ORDER BY CASE j.state WHEN 'failed' THEN 0 ELSE 1 END, j.id DESC LIMIT 1`
  ).get(postId) as any;
  return r?.state === 'failed' ? String(r.error ?? 'Vydání se nepovedlo.') : '';
}

/** Co už v tom měsíci naplánováno je — ať se návrh neudělá dvakrát. */
export function plannedCount(fromDay: string, toDay: string): number {
  const row = getDb().prepare(
    "SELECT COUNT(*) AS n FROM ig_posts WHERE plan_at != '' AND plan_at >= ? AND plan_at <= ? AND archived = 0"
  ).get(fromDay, toDay) as any;
  return Number(row?.n ?? 0);
}

export function updatePost(id: number, p: { brief?: string; mediaNote?: string }): void {
  if (p.brief !== undefined) getDb().prepare('UPDATE ig_posts SET brief = ? WHERE id = ?').run(p.brief, id);
  if (p.mediaNote !== undefined) getDb().prepare('UPDATE ig_posts SET media_note = ? WHERE id = ?').run(p.mediaNote, id);
  touchPost(id);
}

/**
 * Média příspěvku. `lang` je prázdné u toho, co jde na všechny trhy,
 * a vyplněné u videa s titulky vypálenými v jednom jazyce.
 *
 * Přepisuje se **jen sada daného jazyka**: vykreslení videa pro němčinu
 * nesmí smazat fotky společné pro všechny ani hotové video pro polštinu.
 */
export function setPostMedia(postId: number, media: IgMediaItem[], lang = ''): void {
  const d = getDb();
  const tx = d.transaction(() => {
    d.prepare('DELETE FROM ig_post_media WHERE post_id = ? AND lang = ?').run(postId, lang);
    const ins = d.prepare(
      `INSERT INTO ig_post_media (post_id, position, path, mime, is_video, width, height, cover_offset, source_url, lang)
       VALUES (?,?,?,?,?,?,?,?,?,?)`
    );
    media.forEach((m, i) => ins.run(
      postId, i, m.path ?? '', m.mime ?? '', m.isVideo ? 1 : 0,
      m.width ?? null, m.height ?? null, m.coverOffset ?? null, m.sourceUrl ?? null, lang
    ));
    // Od teď platí, co je tady; počet z jiného zařízení už nic neříká
    d.prepare("UPDATE ig_posts SET media_jinde = 0, media_sdilena = '' WHERE id = ?").run(postId);
    touchPost(postId);
  });
  tx();
}

/**
 * Média pro publikaci na daný trh.
 *
 * Trh má přednost před společnými: kde je vypálené video pro němčinu,
 * publikuje se ono, a fotky určené všem se použijí jen tam, kde vlastní
 * video není. Bez toho by se na všech trzích zveřejnil tentýž soubor
 * s českými titulky.
 */
export function postMedia(postId: number, lang = ''): any[] {
  const d = getDb();
  if (lang) {
    const vlastni = d.prepare(
      'SELECT * FROM ig_post_media WHERE post_id = ? AND lang = ? ORDER BY position'
    ).all(postId, lang) as any[];
    if (vlastni.length > 0) return vlastni;
  }
  return d.prepare(
    "SELECT * FROM ig_post_media WHERE post_id = ? AND lang = '' ORDER BY position"
  ).all(postId) as any[];
}

/** Všechna média příspěvku bez ohledu na trh — pro úklid a pro přehled. */
export function allPostMedia(postId: number): any[] {
  return getDb().prepare(
    'SELECT * FROM ig_post_media WHERE post_id = ? ORDER BY lang, position'
  ).all(postId) as any[];
}

/** Jazyky, pro které je vypálené vlastní video. */
export function mediaLangs(postId: number): string[] {
  return (getDb().prepare(
    "SELECT DISTINCT lang FROM ig_post_media WHERE post_id = ? AND lang <> ''"
  ).all(postId) as any[]).map(r => String(r.lang));
}

/** Má se reel objevit i v mřížce profilu? */
export function setPostFeed(postId: number, on: boolean): void {
  getDb().prepare('UPDATE ig_posts SET reel_feed = ? WHERE id = ?').run(on ? 1 : 0, postId);
  touchPost(postId);
}

export function postFeed(postId: number): boolean {
  const row = getDb().prepare('SELECT reel_feed FROM ig_posts WHERE id = ?').get(postId) as any;
  return row ? !!row.reel_feed : true;
}

export function setMediaPublicUrl(mediaId: number, url: string | null, key: string | null): void {
  getDb().prepare('UPDATE ig_post_media SET public_url = ?, storage_key = ? WHERE id = ?').run(url, key, mediaId);
}

export function saveCaptions(postId: number, captions: { lang: string; variants: string[] }[]): void {
  const d = getDb();
  const stmt = d.prepare(
    `INSERT INTO ig_captions (post_id, lang, variants_json, chosen, status, updated_at)
     VALUES (?,?,?,0,'draft',datetime('now'))
     ON CONFLICT(post_id, lang) DO UPDATE SET
       variants_json = excluded.variants_json, chosen = 0, edited = NULL,
       status = 'draft', updated_at = datetime('now')
     WHERE ig_captions.status != 'published'`
  );
  const tx = d.transaction(() => {
    for (const c of captions) stmt.run(postId, c.lang, JSON.stringify(c.variants));
  });
  tx();
}

export function updateCaption(id: number, p: { chosen?: number; edited?: string | null; status?: string }): void {
  const d = getDb();
  if (p.chosen !== undefined) d.prepare('UPDATE ig_captions SET chosen = ?, edited = NULL, updated_at = datetime(\'now\') WHERE id = ?').run(p.chosen, id);
  if (p.edited !== undefined) d.prepare('UPDATE ig_captions SET edited = ?, updated_at = datetime(\'now\') WHERE id = ?').run(p.edited, id);
  if (p.status !== undefined) d.prepare('UPDATE ig_captions SET status = ? WHERE id = ?').run(p.status, id);
}

export function captionText(row: any): string {
  if (row.edited != null && String(row.edited).trim() !== '') return String(row.edited);
  try {
    const v = JSON.parse(row.variants_json || '[]');
    return v[row.chosen] ?? v[0] ?? '';
  } catch {
    return '';
  }
}

function rowToCaption(r: any): IgCaption {
  let variants: string[] = [];
  try { variants = JSON.parse(r.variants_json || '[]'); } catch { /* prázdné */ }
  return {
    id: r.id, lang: r.lang, variants, chosen: r.chosen,
    text: captionText(r), status: r.status, edited: r.edited != null && String(r.edited).trim() !== ''
  };
}

export function getPost(id: number): IgPost | null {
  const d = getDb();
  const p = d.prepare('SELECT * FROM ig_posts WHERE id = ?').get(id) as any;
  if (!p) return null;
  const media = postMedia(id).map(m => ({
    id: m.id, path: m.path, mime: m.mime, isVideo: !!m.is_video,
    width: m.width, height: m.height, coverOffset: m.cover_offset, sourceUrl: m.source_url
  }));
  const caps = (d.prepare('SELECT * FROM ig_captions WHERE post_id = ? ORDER BY lang').all(id) as any[]).map(rowToCaption);
  const src = p.source_post_id ? sourcePost(p.source_post_id) : null;
  return {
    id: p.id, kind: p.kind, sourcePostId: p.source_post_id, brief: p.brief, mediaNote: p.media_note,
    createdAt: p.created_at, media, captions: caps,
    planAt: p.plan_at ?? '', planKind: p.plan_kind ?? '',
    planTitle: p.plan_title ?? '', planIdea: p.plan_idea ?? '', planCode: p.plan_code ?? '',
    origin: String(p.origin ?? '') || (p.kind === 'source' ? 'repost' : 'hand'),
    approved: !!p.approved, approvedAt: p.approved_at ?? '',
    vydat: p.vydat ? JSON.parse(p.vydat) : null,
    // Trhy, pro které je vypálené vlastní video s titulky. V rozhraní se
    // podle toho pozná, že příspěvek má média i tam, kde společná nejsou.
    videoLangs: mediaLangs(id),
    reelFeed: p.reel_feed == null ? true : !!p.reel_feed,
    shareId: String(p.share_id ?? ''),
    // Fotky jsou na jiném zařízení: tady je nevidíme, ale chybějící to není
    mediaJinde: media.length ? 0 : Number(p.media_jinde) || 0,
    alertSkryto: String(p.alert_skryto ?? ''),
    sourceCaption: src?.caption ?? '', sourcePermalink: src?.permalink ?? ''
  };
}

/**
 * Odsouhlasení příspěvku k publikaci.
 *
 * Schvaluje se **celý příspěvek**, ne jednotlivé trhy: text vzniká
 * překladem z jednoho zadání a číst ho pětkrát zvlášť nikdo nebude.
 * Každá změna média nebo textu schválení shodí — jinak by se dalo
 * odsouhlasit prázdné a dopsat cokoli.
 */
export function setApproved(id: number, on: boolean): void {
  getDb().prepare('UPDATE ig_posts SET approved = ?, approved_at = ? WHERE id = ?')
    .run(on ? 1 : 0, on ? new Date().toISOString() : '', id);
  touchPost(id);
}

/** Zruší schválení — volá se po každé změně obsahu příspěvku. */
export function unapprove(id: number): void {
  const r = getDb().prepare("UPDATE ig_posts SET approved = 0, approved_at = '' WHERE id = ? AND approved = 1")
    .run(id);
  if (Number(r.changes) > 0) touchPost(id);
}

/**
 * Smazání příspěvku.
 *
 * Řádek zůstává jako **škrtnutý**, nemaže se. Kdyby zmizel úplně, vrátil
 * by se při nejbližším sdílení z druhého zařízení, které o smazání neví —
 * a člověk by mazal pořád dokola to samé. Z výpisů je pryč hned, protože
 * ty se ptají na `archived = 0`; média se smažou, ta zabírají místo.
 */
export function deletePost(id: number): void {
  const d = getDb();
  const tx = d.transaction(() => {
    d.prepare('DELETE FROM ig_post_media WHERE post_id = ?').run(id);
    d.prepare("UPDATE ig_posts SET archived = 1, updated_at = ? WHERE id = ?")
      .run(new Date().toISOString(), id);
  });
  tx();
}

/** Úklid: škrtnuté příspěvky starší než čtvrt roku už nikdo nevzkřísí. */
export function pruneDeleted(days = 90): void {
  const hranice = new Date(Date.now() - days * 86_400_000).toISOString();
  getDb().prepare('DELETE FROM ig_posts WHERE archived = 1 AND updated_at < ?').run(hranice);
}

/**
 * Plánované a rozdělané příspěvky pro sdílení mezi zařízeními.
 *
 * Posílá se záměr, texty a **seznam** médií; fotky a videa samotná veze
 * `mediaSdileni.ts` (cesta na disku je jinde bezcenná). Škrtnuté jedou s sebou, jinak by se vrátily odtud, kde o smazání nikdo neví.
 */
export function postsForShare(days = 90): any[] {
  const d = getDb();
  const hranice = new Date(Date.now() - days * 86_400_000).toISOString();
  const rows = d.prepare(
    `SELECT * FROM ig_posts
     WHERE share_id != '' AND (updated_at >= ? OR plan_at >= ?)
     ORDER BY updated_at DESC LIMIT 400`
  ).all(hranice, hranice.slice(0, 10)) as any[];
  const texty = d.prepare('SELECT lang, variants_json, chosen, edited, status FROM ig_captions WHERE post_id = ?');
  const pocet = d.prepare('SELECT COUNT(*) AS n FROM ig_post_media WHERE post_id = ?');
  return rows.map(r => ({
    shareId: r.share_id,
    updatedAt: r.updated_at,
    archived: r.archived ? 1 : 0,
    kind: r.kind,
    brief: r.brief,
    mediaNote: r.media_note,
    planAt: r.plan_at,
    planKind: r.plan_kind,
    planTitle: r.plan_title,
    planIdea: r.plan_idea,
    planCode: r.plan_code,
    origin: r.origin,
    approved: r.approved ? 1 : 0,
    reelFeed: r.reel_feed == null || r.reel_feed ? 1 : 0,
    vydat: r.vydat || '',
    // Jen počet, ať druhé zařízení nehlásí „chybí fotky"
    media: Number((pocet.get(r.id) as any)?.n) || Number(r.media_jinde) || 0,
    /* Která média k příspěvku patří; samotné soubory vozí mediaSdileni.ts */
    soubory: r.kind === 'source' ? undefined : souboryProSdileni(r),
    captions: (texty.all(r.id) as any[]).map(c => ({
      lang: c.lang, variants: c.variants_json, chosen: c.chosen, edited: c.edited, status: c.status
    }))
  }));
}

export interface SdileneMedium {
  jmeno: string; lang: string; mime: string; isVideo: boolean;
  width: number | null; height: number | null; coverOffset: number | null;
}

/** Složka s médii převzatými z jiného zařízení — soubor si v ní drží společné jméno. */
export const SLOZKA_PREVZATYCH = 'ig-sdilena';

/**
 * Jméno média ve sdílené složce. Na obou zařízeních musí vyjít stejně,
 * jinak by si fotky posílala pořád dokola: převzatý soubor si nechává
 * jméno, které dostal; vlastní ho má odvozené ze jména na disku (celá
 * cesta se na iPhonu po každé aktualizaci mění).
 */
export function sdileneJmeno(shareId: string, cesta: string): string {
  const jmeno = path.basename(cesta);
  const slozka = path.basename(path.dirname(cesta));
  if (slozka === SLOZKA_PREVZATYCH) return jmeno;
  const otisk = crypto.createHash('sha1').update(`${deviceId()}|${slozka}|${jmeno}`).digest('hex').slice(0, 12);
  return `${shareId}_${otisk}${path.extname(jmeno).toLowerCase()}`;
}

/** Média, která tady opravdu jsou, pod společnými jmény. */
export function mistniSoubory(postId: number, shareId: string): (SdileneMedium & { path: string })[] {
  return allPostMedia(postId).filter(m => m.path).map(m => ({
    path: m.path, jmeno: sdileneJmeno(shareId, m.path), lang: m.lang ?? '', mime: m.mime ?? '', isVideo: !!m.is_video,
    width: m.width ?? null, height: m.height ?? null, coverOffset: m.cover_offset ?? null
  }));
}

function souboryProSdileni(r: any): SdileneMedium[] | undefined {
  /* Co ještě nedorazilo, se posílá dál beze změny — jinak by úprava textu fotky shodila */
  if (r.media_sdilena) { try { return JSON.parse(r.media_sdilena); } catch { /* níž */ } }
  const moje = mistniSoubory(r.id, r.share_id).map(({ path: _p, ...m }) => m);
  /* Jsou jinde a nevíme které: starší verze o souborech neříká */
  if (!moje.length && Number(r.media_jinde)) return undefined;
  return moje;
}

/** Příspěvky, jejichž média mají teprve přijít. */
export function cekaNaMedia(): { id: number; shareId: string; soubory: SdileneMedium[] }[] {
  const rows = getDb().prepare("SELECT id, share_id, media_sdilena FROM ig_posts WHERE media_sdilena != '' AND archived = 0").all() as any[];
  return rows.map(r => {
    let soubory: SdileneMedium[] = [];
    try { soubory = JSON.parse(r.media_sdilena); } catch { /* nečitelné se přeskočí */ }
    return { id: r.id, shareId: r.share_id, soubory };
  }).filter(x => x.soubory.length);
}

/** Převzatá média nahradí dosavadní. Schválení ani razítko se nemění — obsah je týž. */
export function prijmiMedia(postId: number, soubory: (SdileneMedium & { path: string })[]): void {
  const d = getDb();
  d.transaction(() => {
    d.prepare('DELETE FROM ig_post_media WHERE post_id = ?').run(postId);
    const ins = d.prepare(
      `INSERT INTO ig_post_media (post_id, position, path, mime, is_video, width, height, cover_offset, source_url, lang)
       VALUES (?,?,?,?,?,?,?,?,NULL,?)`);
    const poradi: Record<string, number> = {};
    for (const m of soubory) {
      poradi[m.lang] = (poradi[m.lang] ?? -1) + 1;
      ins.run(postId, poradi[m.lang], m.path, m.mime, m.isVideo ? 1 : 0, m.width, m.height, m.coverOffset, m.lang);
    }
    d.prepare("UPDATE ig_posts SET media_sdilena = '', media_jinde = 0 WHERE id = ?").run(postId);
  })();
}

/** Příspěvky, na kterých se ještě pracuje — jejich média mají být ve sdílené složce. */
export function proSdileniMedii(): { id: number; shareId: string }[] {
  return (getDb().prepare(
    `SELECT p.id, p.share_id AS shareId FROM ig_posts p
     WHERE p.share_id != '' AND p.archived = 0 AND p.kind != 'source' AND p.updated_at >= ?
       AND NOT EXISTS (SELECT 1 FROM ig_captions c WHERE c.post_id = p.id AND c.status = 'published')`
  ).all(new Date(Date.now() - 90 * 86_400_000).toISOString()) as any[]);
}

/**
 * Přijetí sdílených příspěvků. Vrací, kolik se jich změnilo.
 *
 * Novější razítko vyhrává. Má-li příspěvek jiná média, poznamená se, která
 * sem mají dorazit; texty se přepisují jen tehdy, když ta
 * druhá strana opravdu něco má.
 */
export function applyPostsShare(list: any[]): number {
  if (!Array.isArray(list) || list.length === 0) return 0;
  const d = getDb();
  let zmen = 0;
  const najdi = d.prepare('SELECT id, updated_at FROM ig_posts WHERE share_id = ?');
  const tx = d.transaction(() => {
    for (const one of list) {
      const klic = String(one?.shareId ?? '');
      if (!klic) continue;
      const kdy = String(one?.updatedAt ?? '');
      const mine = najdi.get(klic) as any;
      if (mine && String(mine.updated_at ?? '') >= kdy) continue;
      let id = mine?.id as number | undefined;
      if (!id) {
        // Škrtnutý příspěvek, který tady nikdy nebyl, se zakládat nemusí
        if (one?.archived) continue;
        id = createPost({
          kind: one?.kind === 'source' ? 'source' : 'new',
          brief: String(one?.brief ?? ''),
          mediaNote: String(one?.mediaNote ?? ''),
          planAt: String(one?.planAt ?? ''),
          planKind: String(one?.planKind ?? ''),
          planTitle: String(one?.planTitle ?? ''),
          planIdea: String(one?.planIdea ?? ''),
          planCode: String(one?.planCode ?? ''),
          origin: String(one?.origin ?? ''),
          shareId: klic
        });
      } else {
        d.prepare(
          `UPDATE ig_posts SET brief = ?, media_note = ?, plan_at = ?, plan_kind = ?,
             plan_title = ?, plan_idea = ?, plan_code = ?, origin = ?, approved = ?, archived = ?
           WHERE id = ?`
        ).run(String(one?.brief ?? ''), String(one?.mediaNote ?? ''), String(one?.planAt ?? ''),
          String(one?.planKind ?? ''), String(one?.planTitle ?? ''), String(one?.planIdea ?? ''),
          String(one?.planCode ?? ''), String(one?.origin ?? ''),
          one?.approved ? 1 : 0, one?.archived ? 1 : 0, id);
      }
      /*
       * Texty se přepisují po trzích a jen neprázdné. Prázdný text
       * z druhého zařízení by přemazal hotový překlad, který se tam
       * ještě nestihl objevit.
       */
      for (const c of (Array.isArray(one?.captions) ? one.captions : [])) {
        const lang = String(c?.lang ?? '').toUpperCase();
        if (!lang) continue;
        const varianty = String(c?.variants ?? '[]');
        const edited = c?.edited == null ? null : String(c.edited);
        const maText = edited?.trim() || varianty.replace(/[[\]"\s,]/g, '');
        if (!maText) continue;
        d.prepare(
          `INSERT INTO ig_captions (post_id, lang, variants_json, chosen, edited, status, updated_at)
           VALUES (?,?,?,?,?,?,datetime('now'))
           ON CONFLICT(post_id, lang) DO UPDATE SET
             variants_json = excluded.variants_json,
             chosen = excluded.chosen,
             edited = excluded.edited,
             status = CASE WHEN ig_captions.status = 'published'
                           THEN ig_captions.status ELSE excluded.status END,
             updated_at = datetime('now')`
        ).run(id, lang, varianty, Number(c?.chosen) || 0, edited, String(c?.status ?? 'draft'));
      }
      // Schválení i u právě založeného — jinak by se odsouhlasený příspěvek ptal znovu
      d.prepare('UPDATE ig_posts SET updated_at = ?, approved = ?, media_jinde = ? WHERE id = ?')
        .run(kdy, one?.approved ? 1 : 0, Number(one?.media) || 0, id);
      if (typeof one?.vydat === 'string') d.prepare('UPDATE ig_posts SET vydat = ? WHERE id = ?').run(one.vydat, id);
      if (one?.reelFeed !== undefined) d.prepare('UPDATE ig_posts SET reel_feed = ? WHERE id = ?').run(one.reelFeed ? 1 : 0, id);
      if (Array.isArray(one?.soubory) && one?.kind !== 'source') {
        const jmena = (l: any[]) => JSON.stringify(l.map(m => [m.lang ?? '', m.jmeno]));
        const jinak = jmena(one.soubory) !== jmena(mistniSoubory(id, klic));
        if (jinak && !one.soubory.length && !Number(one?.media)) d.prepare('DELETE FROM ig_post_media WHERE post_id = ?').run(id);
        d.prepare('UPDATE ig_posts SET media_sdilena = ? WHERE id = ?')
          .run(jinak && one.soubory.length ? JSON.stringify(one.soubory) : '', id);
      }
      zmen++;
    }
  });
  tx();
  return zmen;
}

export function captionRow(id: number): any {
  return getDb().prepare('SELECT * FROM ig_captions WHERE id = ?').get(id) as any;
}

/* ---------- Fronta publikací ---------- */

export function enqueue(captionId: number, accountId: number, at: string, channels: IgChannels): number {
  const r = getDb().prepare(
    `INSERT INTO ig_jobs (caption_id, account_id, state, scheduled_at, channels) VALUES (?,?,'scheduled',?,?)`
  ).run(captionId, accountId, at, channels);
  return Number(r.lastInsertRowid);
}

export function dueJobs(limit = 3): any[] {
  return getDb().prepare(
    `SELECT * FROM ig_jobs WHERE state = 'scheduled' AND scheduled_at <= ? ORDER BY scheduled_at LIMIT ?`
  ).all(new Date().toISOString(), limit) as any[];
}

export function setJobState(id: number, patch: Record<string, unknown>): void {
  const keys = Object.keys(patch);
  if (keys.length === 0) return;
  const sql = `UPDATE ig_jobs SET ${keys.map(k => `${k} = ?`).join(', ')} WHERE id = ?`;
  getDb().prepare(sql).run(...keys.map(k => patch[k] as any), id);
}

/* ---------- co už na kterém trhu vyšlo ---------- */

/**
 * Poznamená, že příspěvek na daném trhu vyšel.
 *
 * Ukládá se pod Instagramovým id **zdrojového** příspěvku, protože to je
 * jediné číslo, které mají všechna zařízení stejné. První zápis vyhrává:
 * publikace se nedá vzít zpět, takže pozdější pokus jen doplní odkaz, když
 * ho dřívější záznam neměl.
 */
export function recordPublished(entry: {
  sourceMediaId: string; lang: string; at?: string; permalink?: string; igMediaId?: string;
}): void {
  if (!entry.sourceMediaId || !entry.lang) return;
  getDb().prepare(
    `INSERT INTO ig_published (source_media_id, lang, at, permalink, ig_media_id)
     VALUES (?,?,?,?,?)
     ON CONFLICT(source_media_id, lang) DO UPDATE SET
       at = CASE WHEN ig_published.at = '' OR excluded.at < ig_published.at
                 THEN excluded.at ELSE ig_published.at END,
       permalink = CASE WHEN ig_published.permalink = ''
                        THEN excluded.permalink ELSE ig_published.permalink END,
       ig_media_id = CASE WHEN ig_published.ig_media_id = ''
                          THEN excluded.ig_media_id ELSE ig_published.ig_media_id END`
  ).run(entry.sourceMediaId, entry.lang.toUpperCase(),
    entry.at ?? new Date().toISOString(), entry.permalink ?? '', entry.igMediaId ?? '');
}

/** Zdrojový příspěvek, ke kterému patří popisek — pro zápis do `ig_published`. */
export function sourceMediaIdForCaption(captionId: number): string {
  const row = getDb().prepare(
    `SELECT s.ig_media_id AS mid FROM ig_captions c
     JOIN ig_posts p ON p.id = c.post_id
     JOIN ig_source_posts s ON s.id = p.source_post_id
     WHERE c.id = ?`
  ).get(captionId) as any;
  return row?.mid ?? '';
}

export interface PublishedRow {
  sourceMediaId: string;
  lang: string;
  at: string;
  permalink: string;
  igMediaId: string;
}

export function listPublished(): PublishedRow[] {
  return (getDb().prepare('SELECT * FROM ig_published').all() as any[]).map(row => ({
    sourceMediaId: row.source_media_id,
    lang: row.lang,
    at: row.at ?? '',
    permalink: row.permalink ?? '',
    igMediaId: row.ig_media_id ?? ''
  }));
}

export function listJobs(limit = 80): IgJob[] {
  const rows = getDb().prepare(
    `SELECT j.*, c.lang AS lang, c.post_id AS post_id, c.variants_json, c.chosen, c.edited,
            a.username AS username, a.color AS color
     FROM ig_jobs j
     JOIN ig_captions c ON c.id = j.caption_id
     JOIN ig_accounts a ON a.id = j.account_id
     ORDER BY CASE j.state WHEN 'publishing' THEN 0 WHEN 'scheduled' THEN 1 ELSE 2 END,
              j.scheduled_at DESC LIMIT ?`
  ).all(limit) as any[];
  return rows.map(r => ({
    id: r.id,
    captionId: r.caption_id,
    postId: r.post_id,
    lang: r.lang,
    username: r.username,
    color: r.color,
    state: r.state,
    scheduledAt: r.scheduled_at,
    finishedAt: r.finished_at,
    permalink: r.permalink,
    error: r.error,
    fbPostId: r.fb_post_id ?? null,
    fbError: r.fb_error ?? null,
    channels: (r.channels ?? 'ig') as IgChannels,
    preview: captionText(r).slice(0, 160)
  }));
}

export function cancelJob(id: number): void {
  getDb().prepare(`DELETE FROM ig_jobs WHERE id = ? AND state IN ('scheduled','failed')`).run(id);
}

export function retryJob(id: number): void {
  getDb().prepare(
    `UPDATE ig_jobs SET state = 'scheduled', error = NULL, scheduled_at = ? WHERE id = ? AND state = 'failed'`
  ).run(new Date().toISOString(), id);
}
